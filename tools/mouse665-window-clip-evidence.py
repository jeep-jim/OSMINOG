"""Independent geometry of an unchanged, passively observed AppKit root mask."""
import math

SOURCE = 'AppKit CALayer window clip'
IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]


def need(value, message):
    if not value: raise ValueError('native window clipping: ' + message)


def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def same(value, expected):
    if type(value) is not type(expected): return False
    if type(expected) is dict:
        return value.keys() == expected.keys() and all(same(value[key], item) for key, item in expected.items())
    if type(expected) is list:
        return len(value) == len(expected) and all(same(a, b) for a, b in zip(value, expected))
    return value == expected


def rectangle(value):
    need(type(value) is dict and set(value) == {'x', 'y', 'width', 'height'}
         and all(number(v) for v in value.values()) and value['width'] > 0 and value['height'] > 0, 'finite complete rectangle required')
    return value


def snapshot(value, pid, content, display, start, end):
    need(type(pid) is int and pid > 0 and type(display) is dict and type(display.get('id')) is int
         and number(display.get('scaleFactor')), 'exact current process and display context required')
    rectangle(content); rectangle(display.get('bounds'))
    need(type(value) is dict and type(value.get('schema')) is int and value['schema'] == 1 and value.get('source') == SOURCE,
         'actual AppKit root observation required')
    need(type(value.get('pid')) is int and value['pid'] == pid and type(value.get('windowNumber')) is int and value['windowNumber'] > 0,
         'exact current process and native window required')
    need(number(value.get('observedAt')) and start <= value['observedAt'] <= end + 1, 'observation is outside original acquisition')
    need(all(value.get(key) is True for key in ('visible', 'appActive', 'keyWindow', 'masksToBounds'))
         and all(value.get(key) is False for key in ('miniaturized', 'layerHidden', 'hasAdditionalMask'))
         and all(type(value.get(key)) is bool for key in ('fullscreen', 'rootFlipped', 'layerGeometryFlipped')), 'visible unchanged owning layer required')
    need(type(value.get('displayId')) is int and value['displayId'] == display['id']
         and rectangle(value.get('contentBounds')) == content and rectangle(value.get('displayBounds')) == display['bounds'],
         'actual native display/content bounds differ from original OS PNG mapping')
    scale = value.get('backingScaleFactor')
    need(number(scale) and 0 < scale <= 4 and scale == display['scaleFactor']
         and number(value.get('layerContentsScale')) and value['layerContentsScale'] == scale, 'native backing/layer/display scale differs')
    need(number(value.get('cornerRadius')) and value['cornerRadius'] == (0 if value['fullscreen'] else 12)
         and value.get('cornerCurve') == 'circular' and type(value.get('maskedCorners')) is int and value['maskedCorners'] == 15,
         'only actual supported Mouse root clipping is accepted')
    need(all(number(value.get(key)) and value[key] == expected for key, expected in
             (('layerOpacity', 1), ('layerAnchorPointZ', 0), ('layerZPosition', 0)))
         and type(value.get('animationCount')) is int and value['animationCount'] == 0, 'root mask is moving, transparent or unsupported')
    for field in ('transform', 'sublayerTransform'):
        need(type(value.get(field)) is list and len(value[field]) == 16 and all(number(n) for n in value[field])
             and value[field] == IDENTITY, 'transformed root mask is unsupported')
    bounds = {'x': 0, 'y': 0, 'width': content['width'], 'height': content['height']}
    need(min(bounds['width'], bounds['height']) >= value['cornerRadius'] * 2, 'overlapping root corners are unsupported')
    need(all(rectangle(value.get(field)) == bounds for field in ('rootInContent', 'rootBounds', 'layerBounds')),
         'root/layer mask does not cover the same actual content rectangle')
    frame = rectangle(value.get('rootFrame'))
    need(rectangle(value.get('layerFrame')) == frame and frame['width'] == bounds['width'] and frame['height'] == bounds['height'],
         'root layer frame differs from its observed native view')
    anchor, position = value.get('layerAnchorPoint'), value.get('layerPosition')
    need(type(anchor) is dict and type(position) is dict and set(anchor) == set(position) == {'x', 'y'}
         and all(number(n) and 0 <= n <= 1 for n in anchor.values()) and all(number(n) for n in position.values())
         and all(position[axis] == frame[axis] + anchor[axis] * bounds[extent] for axis, extent in (('x', 'width'), ('y', 'height'))),
         'native layer anchor/position is inconsistent with the clipping frame')
    y = 0 if value['rootFlipped'] else bounds['height']; dy = 1 if value['rootFlipped'] else -1
    mapping = {'origin': {'x': 0, 'y': y}, 'unitX': {'x': 1, 'y': y}, 'unitY': {'x': 0, 'y': y + dy}}
    observed = value.get('rootToContent')
    need(type(observed) is dict and set(observed) == set(mapping)
         and all(type(p) is dict and set(p) == {'x', 'y'} and all(number(n) for n in p.values()) for p in observed.values())
         and observed == mapping, 'actual root-to-content transform is not an axis-aligned unit mapping')
    return {'schema': 'mouse665-native-window-clip/v1', 'source': SOURCE, 'pid': pid, 'windowNumber': value['windowNumber'],
            'bounds': bounds, 'radius': value['cornerRadius'], 'backingScaleFactor': scale}


def geometry(pair, pid, content, display):
    need(type(pair) is dict and all(number(pair.get(key)) for key in
         ('startedAt', 'acquisitionStartedAt', 'acquisitionCompletedAt', 'completedAt')), 'complete native acquisition interval required')
    start, acquired, complete, end = (pair[key] for key in ('startedAt', 'acquisitionStartedAt', 'acquisitionCompletedAt', 'completedAt'))
    need(start <= acquired <= complete <= end, 'native acquisition chronology differs')
    first, last = (snapshot(pair.get(key), pid, content, display, start, end) for key in ('before', 'after'))
    before, after = pair['before'], pair['after']
    need(before['observedAt'] <= acquired + 1 and complete <= after['observedAt'] + 1 and before['observedAt'] <= after['observedAt'],
         'native mask was not observed around the original frame')
    need(same(first, last) and same({k: v for k, v in before.items() if k != 'observedAt'},
                                  {k: v for k, v in after.items() if k != 'observedAt'}), 'native root clipping changed before its PNG completed')
    return first


def inside(clip, box):
    """A complete pixel footprint must fit inside the observed circular mask."""
    width, height, radius = clip['bounds']['width'], clip['bounds']['height'], clip['radius']
    for x in (box['x'], box['x'] + box['width']):
        for y in (box['y'], box['y'] + box['height']):
            if not (0 <= x <= width and 0 <= y <= height): return False
            if not radius: continue
            dx, dy = max(radius - x, x - (width - radius), 0), max(radius - y, y - (height - radius), 0)
            if dx and dy and dx * dx + dy * dy > radius * radius: return False
    return True


def fully_visible(clip, x, y, sx, sy, actual, mapping):
    return inside(clip, {'x': x / sx, 'y': y / sy, 'width': 1 / sx, 'height': 1 / sy}) and inside(clip, {
        'x': (actual[0] - mapping['originX']) / mapping['scaleX'], 'y': (actual[1] - mapping['originY']) / mapping['scaleY'],
        'width': 1 / mapping['scaleX'], 'height': 1 / mapping['scaleY']})
