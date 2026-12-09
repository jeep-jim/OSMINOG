"""Independent current-page paint proof for the sidebar's translucent pixels.

The before-open OS PNG and both current guest PNGs are original readbacks. No
fixture colour is substituted for them. All opaque shell pixels keep the
existing fullscreen reader and its tolerance; this module only supplies the
observed source-over background for pixels that actually have shell alpha.
"""
from __future__ import annotations
import importlib.util
import math
from pathlib import Path
import re


def load(name):
    spec = importlib.util.spec_from_file_location('sidebar65_' + name.replace('-', '_'), Path(__file__).with_name(name))
    value = importlib.util.module_from_spec(spec); spec.loader.exec_module(value); return value


E, P, C = load('mouse665-owner-evidence.py'), load('mouse-631-acceptance.py'), load('mouse665-window-clip-evidence.py')
need, number, same = E.need, E.number, C.same
SCHEMA, ENCODING = 'mouse665-sidebar-underlay/v1', 'BGRA8-premultiplied'
_PREMULTIPLY = tuple(bytes((channel * alpha + 127) // 255 for channel in range(256)) for alpha in range(256))


def integer(value, minimum=0):
    return type(value) is int and value >= minimum


def rectangle(value):
    need(type(value) is dict and set(value) == {'x', 'y', 'width', 'height'} and E.finite_rectangle(value), 'current underlay rectangle is invalid')
    return value


def contains(outer, inner):
    rectangle(outer); rectangle(inner)
    return all(inner[axis] >= outer[axis] and inner[axis] + inner[size] <= outer[axis] + outer[size] for axis, size in (('x', 'width'), ('y', 'height')))


def leaves(tree, depth=0):
    need(type(tree) is dict and depth < 12, 'bounded current underlay room tree required')
    if 'id' in tree:
        need(set(tree) == {'id'} and type(tree['id']) is str and re.fullmatch(r'p[0-9]{1,8}', tree['id']), 'invalid current native pane')
        return [tree['id']]
    need(set(tree) == {'axis', 'ratio', 'a', 'b'} and tree['axis'] in ('x', 'y') and number(tree['ratio']) and .08 <= tree['ratio'] <= .92, 'invalid current native split')
    return leaves(tree['a'], depth + 1) + leaves(tree['b'], depth + 1)


def effects(value):
    need(type(value) is dict and all(value.get(key) == expected for key, expected in (
        ('opacity', '1'), ('transform', 'none'), ('filter', 'none'), ('backdropFilter', 'none'),
        ('mixBlendMode', 'normal'), ('animationName', 'none')))
        and type(value.get('transitionDuration')) is str and all(v.strip() == '0s' for v in value['transitionDuration'].split(','))
        and type(value.get('animations')) is int and value['animations'] == 0, 'current corner or ancestor paint is animated, transformed or translucent')


def document(page):
    need(type(page) is dict and type(page.get('tabId')) is str and page['tabId']
         and all(integer(page.get(key), 1) for key in ('index', 'webContentsId', 'rendererPid'))
         and type(page.get('desk')) is str and page['desk'] and integer(page.get('navigationEpoch'))
         and number(page.get('zoom')) and page['zoom'] == 1, 'exact current guest process/document identifiers required')
    d, n = page.get('document'), page.get('native')
    need(type(d) is dict and type(n) is dict and type(page.get('url')) is str and page['url'] == d.get('url')
         and type(d.get('index')) is int and d['index'] == page['index'] and type(d.get('identity')) is str and d['identity']
         and number(d.get('timeOrigin')) and d['timeOrigin'] > 0 and number(d.get('scrollX')) and number(d.get('scrollY')),
         'actual current live guest document required')
    b, v, parent = rectangle(n.get('actualBounds')), rectangle(n.get('viewBounds')), n.get('parentBounds')
    need(all(type(value) is int for value in b.values()), 'native page bounds must remain actual integral view coordinates')
    if parent is not None: rectangle(parent)
    actual = {'x': v['x'] + (parent['x'] if parent else 0), 'y': v['y'] + (parent['y'] if parent else 0), 'width': v['width'], 'height': v['height']}
    need(same(actual, b) and same(b, n.get('bounds')) and same(d.get('viewport'), {'width': b['width'], 'height': b['height']})
         and type(n.get('webContentsId')) is int and type(n.get('index')) is int
         and all(n.get(key) == page[key] for key in ('tabId', 'index', 'desk', 'webContentsId'))
         and all(n.get(key) is True for key in ('visible', 'parentVisible', 'cachedVisible', 'attached')), 'current native view hierarchy or guest viewport differs')
    geometry = page.get('captureGeometry', {})
    need(type(geometry) is dict and type(geometry.get('roundBottom')) is int and geometry['roundBottom'] in (0, 12)
         and same(rectangle(geometry.get('clip')), parent or b), 'current page clipping differs from its actual native view hierarchy')
    corners = d.get('corners')
    need(type(corners) is list and len(corners) == 4, 'four actual static fixture corners required')
    for index, corner in enumerate(corners):
        need(type(corner) is dict and type(corner.get('index')) is int and corner['index'] == index
             and same(rectangle(corner.get('bounds')), {'x': b['width'] - 96 if index % 2 else 0, 'y': b['height'] - 56 if index >= 2 else 0, 'width': 96, 'height': 56}),
             'current fixture corner geometry differs')
        color = corner.get('backgroundColor')
        need(type(color) is str and re.fullmatch(r'rgb\(\d+, \d+, \d+\)', color)
             and all(0 <= int(channel) <= 255 for channel in re.findall(r'\d+', color))
             and all(corner.get(key) == expected for key, expected in (
                 ('backgroundImage', 'none'), ('position', 'fixed'), ('display', 'block'), ('visibility', 'visible'), ('zIndex', '20'), ('borderRadius', '0px'))),
             'current fixture corner is not the observed opaque static paint')
        effects(corner.get('effects'))
        need(type(corner.get('ancestors')) is list and len(corner['ancestors']) == 3, 'actual corner ancestor chain differs')
        for ancestor in corner['ancestors']: effects(ancestor)


def snapshot(value, panel_open, pid, window_number):
    need(type(value) is dict and value.get('schema') == SCHEMA and integer(value.get('pid'), 1) and value['pid'] == pid
         and integer(value.get('windowNumber'), 1) and value['windowNumber'] == window_number
         and number(value.get('observedAt')) and value.get('nativeFullscreen') is False
         and same(value.get('panel'), {'open': panel_open, 'hidden': not panel_open}), 'current native owner/panel snapshot differs')
    content = rectangle(value.get('contentBounds')); rectangle(value.get('windowBounds'))
    room = value.get('room', {})
    need(type(room) is dict and type(room.get('desktopId')) is str and room['desktopId']
         and room.get('classicTabId') == room.get('focusPane') == '' and room.get('focusAI') is False and room.get('switching') is False,
         'underlay must remain the current ordinary 12-pane room')
    panes = leaves(room.get('tree')); slots = room.get('slots'); pages = value.get('pages')
    need(len(panes) == len(set(panes)) == 12 and type(slots) is dict and set(slots) == set(panes)
         and type(pages) is list and len(pages) == 12 and all(type(p) is dict for p in pages)
         and [p.get('tabId') for p in pages] == [slots[pane] for pane in panes], 'all 12 current native page owners are required')
    for page in pages:
        document(page)
        need(page['desk'] == room['desktopId'] and contains({'x': 0, 'y': 0, 'width': content['width'], 'height': content['height']}, page['native']['actualBounds']), 'current native page is outside its actual room')
    need(len({p['tabId'] for p in pages}) == len({p['webContentsId'] for p in pages}) == len({p['index'] for p in pages}) == 12
         and same(value.get('visibleTabIds'), sorted(p['tabId'] for p in pages)), 'all and only the 12 current owned native views must be visible')
    return value


def unchanged(before, after):
    need(type(before) is dict and type(after) is dict, 'current native snapshots missing')
    for value in (before, after):
        panel = value.get('panel', {})
        need(type(panel.get('open')) is bool, 'exact panel visibility required')
        snapshot(value, panel['open'], before.get('pid'), before.get('windowNumber'))
    need(same({**after, 'observedAt': 0, 'panel': None}, {**before, 'observedAt': 0, 'panel': None}),
         'underlying live document, owner, geometry or static paint changed')


def sample_owner(value, x, y, scale):
    need(integer(x) and integer(y) and number(scale) and 0 < scale <= 4, 'exact underlay pixel coordinate required')
    css = {'x': x / scale, 'y': y / scale, 'width': 1 / scale, 'height': 1 / scale}
    pages = [page for page in value['pages'] if contains(page['native']['actualBounds'], css) and contains(page['captureGeometry']['clip'], css)]
    need(len(pages) == 1, 'alpha pixel does not have exactly one current native page owner')
    page = pages[0]; bounds = page['native']['actualBounds']; local = {**css, 'x': css['x'] - bounds['x'], 'y': css['y'] - bounds['y']}
    corners = [c for c in page['document']['corners'] if contains(c['bounds'], local)]
    need(len(corners) == 1 and all(float(bounds[key] * scale).is_integer() for key in ('x', 'y')),
         'alpha pixel is not completely owned by an observed static fixture corner')
    return {'tabId': page['tabId'], 'index': page['index'], 'webContentsId': page['webContentsId'], 'rendererPid': page['rendererPid'],
            'corner': corners[0]['index'], 'x': x - int(bounds['x'] * scale), 'y': y - int(bounds['y'] * scale)}


def premultiply(rgba):
    need(type(rgba) is list and len(rgba) == 4 and all(type(v) is int and 0 <= v <= 255 for v in rgba), 'exact PNG RGBA channels required')
    return [math.floor(c * rgba[3] / 255 + .5) for c in rgba[:3]] + [rgba[3]]


def source_over(foreground, background):
    need(type(foreground) is list and len(foreground) == 4 and all(type(v) is int and 0 <= v <= 255 for v in foreground)
         and max(foreground[:3]) <= foreground[3] and type(background) is list and len(background) == 4
         and all(type(v) is int and 0 <= v <= 255 for v in background) and background[3] == 255,
         'exact premultiplied foreground and opaque observed background required')
    return [math.floor(foreground[i] + background[i] * (255 - foreground[3]) / 255 + .5) for i in range(3)] + [255]


def bitmap_sha(image):
    result = bytearray(image['width'] * image['height'] * 4)
    pixels, channels = image['pixels'], image['channels']
    for i, offset in enumerate(range(0, len(pixels), channels)):
        alpha = pixels[offset + 3] if channels == 4 else 255; table = _PREMULTIPLY[alpha]
        result[i * 4:i * 4 + 4] = bytes((table[pixels[offset + 2]], table[pixels[offset + 1]], table[pixels[offset]], alpha))
    return E.sha(result)


def png(directory, row, filename, size):
    need(row.get('filename') == filename and re.fullmatch(r'mouse665-fullscreen-[a-z0-9-]+\.png', filename), 'exact original underlay PNG name required')
    raw = E.regular(directory, filename, 16 * 1024**2).read_bytes()
    need(E.hash_value(row.get('sha256')) and E.sha(raw) == row['sha256'], 'original current underlay PNG hash differs')
    result = P.decode_png(raw)
    need(same({key: result[key] for key in ('width', 'height')}, size) and row.get('encoding') == ENCODING
         and E.hash_value(row.get('bitmapSha256')) and bitmap_sha(result) == row['bitmapSha256'], 'original PNG dimensions, channel order or premultiplied bitmap encoding differs')
    return result


def original_image(directory, original, capture, clip):
    need(type(original) is dict and original.get('schema') == SCHEMA and type(original.get('pid')) is int and original['pid'] == capture['pid']
         and original.get('source') == 'globalCapture.acquire(display)' and original.get('kind') == 'screen'
         and original.get('backend') in ('ScreenCaptureKit', 'desktopCapturer'), 'actual pre-open owned OS underlay required')
    for key in ('contentBounds', 'mapping', 'cropPixels', 'pixelSize', 'screenPixelSize'):
        need(same(original.get(key), capture.get(key)), 'pre-open native underlay belongs to a different content plane')
    need(same(original.get('display'), {key: capture['display'][key] for key in ('id', 'bounds', 'scaleFactor')}), 'underlay belongs to another actual display')
    need(same(C.geometry(original.get('windowClip'), capture['pid'], capture['contentBounds'], capture['display']), clip), 'underlay native clipping geometry changed')
    frame = png(directory, original, 'mouse665-fullscreen-sidebar-underlay.png', capture['pixelSize'])
    need(original.get('displayFilename') == 'mouse665-fullscreen-sidebar-underlay-display.png', 'full pre-open OS display is required')
    raw = E.regular(directory, original['displayFilename'], 16 * 1024**2).read_bytes()
    need(E.sha(raw) == original.get('displaySha256'), 'pre-open full display bytes differ')
    full = P.decode_png(raw)
    need(same({key: full[key] for key in ('width', 'height')}, original['screenPixelSize']), 'pre-open original display dimensions differ')
    display = capture['display']['bounds']; mapping = capture['mapping']
    need(full['width'] / display['width'] == mapping['scaleX'] == full['height'] / display['height'] == mapping['scaleY'] == clip['backingScaleFactor'], 'pre-open original pixel scale differs')
    E.capture_geometry({**original, 'width': frame['width'], 'height': frame['height']}); crop = original['cropPixels']
    for y in range(frame['height']):
        if frame['channels'] == full['channels']:
            channels = frame['channels']; start = ((y + crop['y']) * full['width'] + crop['x']) * channels
            need(frame['pixels'][y * frame['width'] * channels:(y + 1) * frame['width'] * channels] == full['pixels'][start:start + frame['width'] * channels], 'pre-open native PNG is not the complete original display crop')
        else:
            for x in range(frame['width']): need(P.pixel(frame, x, y) == P.pixel(full, x + crop['x'], y + crop['y']), 'pre-open native PNG differs from original display')
    before, after = original.get('before'), original.get('after')
    snapshot(before, False, capture['pid'], clip['windowNumber']); snapshot(after, False, capture['pid'], clip['windowNumber']); unchanged(before, after)
    need(all(number(original.get(key)) for key in ('startedAt', 'completedAt'))
         and original['startedAt'] <= before['observedAt'] <= original['windowClip']['startedAt']
         <= original['windowClip']['completedAt'] <= after['observedAt'] <= original['completedAt']
         and same(before['contentBounds'], capture['contentBounds']), 'pre-open current-owner snapshots do not surround the original OS acquisition')
    return frame


def guest_phase(directory, value, phase, sequence, original, clip, selected):
    need(type(value) is dict and value.get('phase') == phase and type(value.get('sequence')) is int and value['sequence'] == sequence
         and number(value.get('startedAt')) and number(value.get('completedAt')), 'actual bounded guest-paint phase required')
    before, after = value.get('before'), value.get('after')
    snapshot(before, True, original['pid'], clip['windowNumber']); snapshot(after, True, original['pid'], clip['windowNumber'])
    unchanged(original['before'], before); unchanged(before, after)
    need(original['completedAt'] <= value['startedAt'] <= before['observedAt'] <= after['observedAt'] <= value['completedAt'], 'current guest snapshots do not surround their paint readbacks')
    images = value.get('images')
    need(type(images) is list and len(images) == len(selected) == 2 and all(type(row) is dict and type(row.get('page')) is dict for row in images)
         and sorted(row['page'].get('tabId') for row in images) == sorted(selected), 'both actual corner-owning guest PNGs required')
    result = {}
    for row in images:
        page = row['page']; current = next(p for p in before['pages'] if p['tabId'] == page['tabId']); bounds = page['native']['actualBounds']
        need(same(page, current) and row.get('source') == 'capturePage'
             and number(row.get('startedAt')) and number(row.get('completedAt'))
             and before['observedAt'] <= row['startedAt'] <= row['completedAt'] <= after['observedAt'], 'guest PNG belongs to a changed owner or another readback interval')
        size = {key: int(bounds[key] * clip['backingScaleFactor']) for key in ('width', 'height')}
        need(same({key: row.get(key) for key in ('width', 'height')}, size), 'guest PNG actual native dimensions differ')
        name = 'mouse665-fullscreen-sidebar-underlay-attempt-' + str(sequence) + '-page-' + str(page['index']) + '-' + phase + '.png'
        result[page['tabId']] = (page, png(directory, row, name, size))
    return result


def verify(directory, capture, reference, clip):
    proof = capture.get('underlay')
    need(type(proof) is dict and proof.get('schema') == SCHEMA and proof.get('encoding') == ENCODING, 'current sidebar alpha pixels require original native and guest paint proof')
    original = proof.get('original'); underlay = original_image(directory, original, capture, clip)
    need(proof.get('referenceBitmapSha256') == bitmap_sha(reference), 'alpha composition did not use the original premultiplied shell bitmap')
    scale, mapping = clip['backingScaleFactor'], capture['mapping']; samples = []
    need(mapping['originX'] == mapping['originY'] == 0, 'current guest paint requires the same unshifted native pixel lattice')
    region = rectangle(capture['shell']['regions'][0]['bounds']); trim = min(1, region['width'] / 4, region['height'] / 4)
    for y in range(math.ceil((region['y'] + trim) * scale), math.floor((region['y'] + region['height'] - trim) * scale)):
        for x in range(math.ceil((region['x'] + trim) * scale), math.floor((region['x'] + region['width'] - trim) * scale)):
            if P.pixel(reference, x, y)[3] == 255: continue
            actual = tuple(math.floor(mapping['origin' + axis] + (value + .5) / scale * mapping['scale' + axis]) for axis, value in (('X', x), ('Y', y)))
            need(C.fully_visible(clip, x, y, scale, scale, actual, mapping), 'sidebar proof may not discard a partially clipped alpha pixel')
            samples.append({'x': x, 'y': y, 'actual': {'x': actual[0], 'y': actual[1]}, 'owner': sample_owner(original['before'], x, y, scale)})
    need(0 < len(samples) <= 4096 and same(proof.get('samples'), samples), 'omitted, added or reassigned current alpha ownership sample')
    selected = {sample['owner']['tabId'] for sample in samples}; sequence = capture['attempts'][-1]['sequence']
    before = guest_phase(directory, proof.get('before'), 'before', sequence, original, clip, selected)
    after = guest_phase(directory, proof.get('after'), 'after', sequence, original, clip, selected)
    need(proof['before']['completedAt'] <= capture['windowClip']['acquisitionStartedAt']
         <= capture['windowClip']['acquisitionCompletedAt'] <= proof['after']['startedAt'], 'actual current guest paint does not surround the native candidate acquisition')
    result = {}
    for sample in samples:
        owner = sample['owner']; page, first = before[owner['tabId']]; last_page, last = after[owner['tabId']]
        need(same(page, last_page), 'current guest owner changed across actual OS acquisition')
        a, b = P.pixel(first, owner['x'], owner['y']), P.pixel(last, owner['x'], owner['y'])
        pixel = P.pixel(underlay, sample['actual']['x'], sample['actual']['y'])
        color = [int(v) for v in re.findall(r'\d+', page['document']['corners'][owner['corner']]['backgroundColor'])] + [255]
        need(a == b == color and P.close_rgba(a, pixel, 2), 'original current guest paint differs from the before-open native pixel or its observed static corner')
        result[(sample['x'], sample['y'])] = source_over(premultiply(P.pixel(reference, sample['x'], sample['y'])), pixel)
    need(same(capture['shell']['match'].get('composition'), {'schema': SCHEMA, 'encoding': ENCODING, 'pixels': len(samples), 'underlaySha256': original['sha256']}), 'reported composition differs from every independently mapped alpha pixel')
    return result


def bind_fullscreen(row, capture):
    """Bind the extra proof to this same fixture run and actual native open."""
    proof = capture.get('underlay', {}); original = proof.get('original', {})
    sidebar, tabs = row.get('sidebar', {}), row.get('tabs', {})
    need(same(original, sidebar.get('underlay')), 'original underlay is not the one retained before the actual sidebar open')
    before = original.get('before', {}); room = before.get('room', {})
    need(same({key: room.get(key) for key in ('tree', 'slots')}, tabs.get('drag', {}).get('placed'))
         and room.get('desktopId') == row.get('fixtureRoom'), 'underlay is not the actual current 12-pane placement after native drag')
    identities = tabs.get('identitiesBefore', [])
    for page in before.get('pages', []):
        need(page.get('url') == row.get('fixtureOrigin', '') + '/page/' + str(page.get('index')) + '/'
             and any(all(page.get(key) == identity.get(other) for key, other in (
                 ('tabId', 'id'), ('webContentsId', 'webContentsId'), ('url', 'url'), ('navigationEpoch', 'navigationEpoch'))) for identity in identities),
             'current underlying page is foreign, replaced or reloaded')
    need(number(original.get('startedAt')) and number(original.get('completedAt')) and number(sidebar.get('openInput', {}).get('at'))
         and row['startedAt'] <= original['startedAt'] <= original['completedAt'] <= sidebar['openInput']['at']
         <= proof.get('before', {}).get('startedAt', -1) <= proof.get('after', {}).get('completedAt', float('inf')) <= row['completedAt'],
         'current underlay proof is outside the actual owner/open/acquisition interval')
