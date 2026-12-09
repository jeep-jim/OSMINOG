#!/usr/bin/env python3
"""Re-read Mac65 Fullscreen API, room header and full-frame preview evidence.

All native pixels come from archived OS display bytes. The separately archived
shell readback is compared to those pixels; a producer PASS flag is not a pixel
or process witness. Owned fixture pages do not claim a live Figma account test.
"""
from __future__ import annotations
import importlib.util
import math
from pathlib import Path
import re


def load(name):
    spec = importlib.util.spec_from_file_location('mouse665_fullscreen_' + name.replace('-', '_').replace('.', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module


E = load('mouse665-owner-evidence.py')
P = load('mouse-631-acceptance.py')
C = load('mouse665-window-clip-evidence.py')
U = load('mouse665-sidebar-underlay-evidence.py')
need, read, regular, number = E.need, E.read, E.regular, E.number
CASES = ('website', 'video-escape', 'design-in-window-fullscreen', 'design-in-pane-fullscreen')
CORNERS = ((213, 47, 71), (42, 146, 81), (47, 103, 209), (225, 158, 38))


def rectangle(value):
    need(E.finite_rectangle(value), 'actual finite fullscreen rectangle required')
    for axis, extent, edge in (('x', 'width', 'right'), ('y', 'height', 'bottom')):
        if edge in value:
            need(number(value[edge]) and abs(value[edge] - value[axis] - value[extent]) < .01, 'DOM rectangle edge disagrees with its extent')
    return value


def inside(inner, outer, tolerance=.5):
    rectangle(inner); rectangle(outer)
    return all(inner[axis] >= outer[axis] - tolerance and inner[axis] + inner[extent] <= outer[axis] + outer[extent] + tolerance
               for axis, extent in (('x', 'width'), ('y', 'height')))


def image(directory, filename, expected_hash, size=None):
    need(re.fullmatch(r'mouse665-fullscreen-[a-z0-9-]+\.png', filename or ''), 'owned fullscreen PNG name required')
    raw = regular(directory, filename, 16 * 1024**2).read_bytes()
    need(E.sha(raw) == expected_hash, 'fullscreen PNG bytes differ from the original capture')
    result = P.decode_png(raw)
    if size is not None:
        need({key: result[key] for key in ('width', 'height')} == size, 'fullscreen PNG dimensions differ')
    return result


def point(mapping, css):
    need(isinstance(css, dict) and all(number(css.get(key)) for key in ('x', 'y')), 'actual finite CSS pixel point required')
    return tuple(math.floor(mapping['origin' + axis] + css[key] * mapping['scale' + axis]) for key, axis in (('x', 'X'), ('y', 'Y')))


def shell_pixels(directory, capture, native, label, clip):
    shell = capture.get('shell', {})
    need(shell.get('filename') == capture['filename'][:-4] + '-shell.png'
         and shell.get('source') == 'capturePage', 'current actual shell readback required')
    reference = image(directory, shell['filename'], shell.get('sha256'))
    content, mapping = capture['contentBounds'], capture['mapping']
    sx, sy = reference['width'] / content['width'], reference['height'] / content['height']
    need(all(scale == clip['backingScaleFactor'] for scale in (sx, sy, mapping['scaleX'], mapping['scaleY'])),
         'window clipping requires the original full-resolution shell and display pixels')
    regions, background = shell.get('regions'), shell.get('background', {})
    need(isinstance(regions, list) and len(regions) == 1 and regions[0].get('label') == label,
         'native shell must include the actual complete header or sidebar')
    region = rectangle(regions[0].get('bounds'))
    need(region['width'] >= (300 if label == '.toolbar' else 180) and region['height'] >= (20 if label == '.toolbar' else 200),
         'shell comparison covers only a trivial patch')
    colors = background.get('rgb')
    need(isinstance(colors, list) and len(colors) == 3 and all(type(channel) is int and 0 <= channel <= 255 for channel in colors),
         'actual opaque theme color required')
    def scan(box, inset=0):
        box = rectangle(box)
        need(inside(box, {'x': 0, 'y': 0, 'width': content['width'], 'height': content['height']}, .01), 'shell reference outside native viewport')
        trim = min(inset, box['width'] / 4, box['height'] / 4)
        left, top = math.ceil((box['x'] + trim) * sx), math.ceil((box['y'] + trim) * sy)
        right, bottom = math.floor((box['x'] + box['width'] - trim) * sx), math.floor((box['y'] + box['height'] - trim) * sy)
        need(left < right and top < bottom, 'shell comparison has no real pixels')
        for y in range(top, bottom):
            for x in range(left, right):
                actual = point(mapping, {'x': (x + .5) / sx, 'y': (y + .5) / sy})
                yield P.pixel(reference, x, y), P.pixel(native, *actual), C.fully_visible(clip, x, y, sx, sy, actual, mapping), (x, y)
    total, solid = 0, 0
    for expected, actual, visible, _point in scan(background.get('bounds')):
        need(visible, 'opaque current theme witness intersects the native clipped edge')
        total += 1
        if P.close_rgba(expected, colors + [255], 2):
            solid += 1; need(P.close_rgba(actual, colors + [255], 2), 'native display does not show the current theme')
    foreground = background.get('paint') == 'foreground'
    if foreground:
        need(background.get('source') == 'computed opaque settings heading' and background.get('selector') == '#settings-dialog > header strong', 'invalid foreground theme witness')
    need(solid >= max(16, math.ceil(total / (16 if foreground else 4))), 'current shell has not actually painted the theme')
    composition = U.verify(directory, capture, reference, clip) if label == '#room-tabs-panel' else {}
    if label != '#room-tabs-panel':
        need('underlay' not in capture and 'composition' not in shell.get('match', {}), 'current guest composition is limited to the sidebar alpha pixels')
    seen_expected, seen_actual = set(), set(); compared = clipped = 0
    for expected, actual, visible, coordinate in scan(region, 1):
        if not visible:
            clipped += 1; continue
        compared += 1
        target = composition[coordinate] if coordinate in composition else expected
        need(P.close_rgba(target, actual, 2), 'actual OS pixels do not contain the current header/sidebar content')
        if len(seen_expected) < 3: seen_expected.add(tuple(expected))
        if len(seen_actual) < 3: seen_actual.add(tuple(actual))
    need(len(seen_expected) == len(seen_actual) == 3, 'native header/sidebar is a blank rectangle')
    match = shell.get('match', {})
    need(C.same(match.get('windowClip'), clip), 'reported clipping differs from the actual unchanged owning native mask')
    need(match.get('accepted') is True and match.get('reasons') == [] and match.get('tolerance') == 2
         and match.get('theme', {}).get('referencePixels') == solid and match['theme'].get('mismatched') == 0
         and match['theme'].get('minimum') == max(16, math.ceil(total / (16 if foreground else 4))), 'reported theme result differs from independently decoded pixels')
    observed = match.get('regions', [])
    need(len(observed) == 1 and observed[0].get('label') == label and observed[0].get('bounds') == region
         and type(observed[0].get('compared')) is int and observed[0]['compared'] == compared
         and type(observed[0].get('clipped')) is int and observed[0]['clipped'] == clipped
         and type(observed[0].get('mismatched')) is int and observed[0]['mismatched'] == 0
         and observed[0].get('referenceColors') == observed[0].get('nativeColors') == 3,
         'reported shell result differs from independently decoded pixels')
    return match


def verify_capture(directory, row, pid, name, expected=None, shell_label=None, preview=None):
    need(row.get('filename') == 'mouse665-fullscreen-' + name + '.png' and row.get('pid') == pid
         and row.get('source') == 'globalCapture.acquire(display)' and row.get('kind') == 'screen'
         and row.get('backend') in ('ScreenCaptureKit', 'desktopCapturer'), 'actual installed fullscreen OS capture required')
    native = image(directory, row['filename'], row.get('sha256'), row.get('pixelSize'))
    need(row.get('displayFilename') == row['filename'][:-4] + '-display.png', 'full display PNG missing')
    full = image(directory, row['displayFilename'], row.get('displaySha256'), row.get('screenPixelSize'))
    display, content = rectangle(row.get('display', {}).get('bounds')), rectangle(row.get('contentBounds'))
    clip = C.geometry(row.get('windowClip'), pid, content, row['display'])
    mapping = row.get('mapping', {})
    need(mapping.get('scaleX') == full['width'] / display['width'] and mapping.get('scaleY') == full['height'] / display['height'], 'native display scale differs from actual PNG dimensions')
    need(mapping['scaleX'] == mapping['scaleY'] == clip['backingScaleFactor'], 'actual original OS pixel scale differs from the observed native mask')
    E.capture_geometry({**row, 'width': native['width'], 'height': native['height']})
    crop = row['cropPixels']
    # The whole archived crop must be the exact OS display region, including
    # edges between independently chosen probes. This uses raw decoded bytes.
    if native['channels'] == full['channels']:
        channels = native['channels']
        for y in range(native['height']):
            start = ((y + crop['y']) * full['width'] + crop['x']) * channels
            need(native['pixels'][y * native['width'] * channels:(y + 1) * native['width'] * channels]
                 == full['pixels'][start:start + native['width'] * channels], 'native PNG is not the complete unscaled display crop')
    else:
        for y in range(native['height']):
            for x in range(native['width']):
                need(P.pixel(native, x, y) == P.pixel(full, x + crop['x'], y + crop['y']), 'native PNG differs from full display crop')
    probes = row.get('probes')
    need(isinstance(probes, list), 'native fullscreen probes required')
    if expected is not None:
        need(clip['radius'] == 0 and row['windowClip']['before']['fullscreen'] is True,
             'native fullscreen must retain the actual zero-radius root without clipping any pixel')
        positions = ((3, 3), (content['width'] / 2, 3), (content['width'] - 4, 3), (3, content['height'] / 2),
                     (content['width'] - 4, content['height'] / 2), (3, content['height'] - 4),
                     (content['width'] / 2, content['height'] - 4), (content['width'] - 4, content['height'] - 4))
        need(len(probes) == 8 and [probe.get('cssPoint') for probe in probes] == [{'x': x, 'y': y} for x, y in positions], 'all four edges and four corners require independent fullscreen probes')
        need(all(probe.get('expectedRGB') == list(expected) for probe in probes), 'fullscreen page marker colors were changed')
    elif preview is not None:
        need(len(probes) == 4 and [probe.get('label') for probe in probes] == ['preview corner ' + str(index) for index in range(4)], 'full-frame preview requires all four original corners')
        fitted = preview['fitted']
        for index, (probe, fractions) in enumerate(zip(probes, ((.03, .03), (.97, .03), (.03, .97), (.97, .97)))):
            need(probe.get('cssPoint') == {'x': fitted['x'] + fitted['width'] * fractions[0], 'y': fitted['y'] + fitted['height'] * fractions[1]}
                 and len(probe.get('expectedRGB', [])) == 3 and all(type(channel) is int and abs(channel - CORNERS[index][offset]) <= 3 for offset, channel in enumerate(probe['expectedRGB'])),
                 'preview corner coordinates or original JPEG corner colors differ')
    else:
        need(probes == [], 'header-only native capture may not substitute unrelated pixel probes')
    for probe in probes:
        x, y = point(mapping, probe.get('cssPoint'))
        actual = P.pixel(native, x, y)
        need(probe.get('x') == x and probe.get('y') == y and probe.get('tolerance') == 3 and probe.get('actualRGBA') == actual
             and P.close_rgba(actual, probe['expectedRGB'] + [255], 3), 'actual native pixels fail the fullscreen/full-frame preview witness')
    attempts = row.get('attempts')
    need(isinstance(attempts, list) and 1 <= len(attempts) <= 10 and attempts[-1].get('accepted') is True, 'native display acquisition did not complete within its bounded attempts')
    previous = -1
    for index, attempt in enumerate(attempts):
        need(attempt.get('sequence') == index + 1 and number(attempt.get('elapsedMs')) and previous <= attempt['elapsedMs'] <= 12000, 'native display acquisition chronology differs')
        previous = attempt['elapsedMs']
        observed_clip = C.geometry(attempt.get('windowClip'), pid, content, row['display'])
        need(C.same(observed_clip, clip), 'native frame retries changed their owning clipping geometry')
        if index:
            need(attempts[index - 1]['windowClip']['completedAt'] <= attempt['windowClip']['startedAt'],
                 'native frame retry clipping intervals overlap or move backwards')
    need(C.same(row['windowClip'], attempts[-1].get('windowClip')), 'final native PNG and its exact mask observations differ')
    if shell_label:
        match = shell_pixels(directory, row, native, shell_label, clip)
        need(C.same(attempts[-1].get('match'), match), 'last captured OS frame and shell comparison differ')
    else:
        need(row.get('shell') is None and attempts[-1].get('match') is None and 'underlay' not in row, 'fullscreen must be observed as the page alone')
    parking = row.get('parking', {})
    need(parking.get('result', {}).get('postAccess') is True and parking['result'].get('warpResult') == 0
         and all(number(parking.get('point', {}).get(key)) and number(parking.get('actual', {}).get(key))
                 and abs(parking['point'][key] - parking['actual'][key]) <= 1 for key in ('x', 'y')), 'native pointer did not reach its neutral capture location')
    return native


def page_identities(before, after):
    need(isinstance(before, list) and isinstance(after, list) and len(before) == len(after) == 4
         and len({page.get('webContentsId') for page in before}) == 4, 'four distinct retained native documents required')
    for old, new in zip(before, after): P.verify_identity(old, new)


def native_views(values, pages):
    need(isinstance(values, list) and len(values) == 4 and {row.get('tabId') for row in values} == {page['id'] for page in pages}, 'four actual native view owners required')
    for row in values:
        page = next(page for page in pages if page['id'] == row['tabId'])
        need(all(row.get(key) == page.get(key) for key in ('index', 'desk', 'webContentsId')), 'native view changed its actual document owner')
        view, parent = rectangle(row.get('viewBounds')), row.get('parentBounds')
        if parent is not None: rectangle(parent)
        actual = {'x': view['x'] + (parent['x'] if parent else 0), 'y': view['y'] + (parent['y'] if parent else 0), 'width': view['width'], 'height': view['height']}
        need(actual == row.get('actualBounds') == row.get('bounds') and type(row.get('attached')) is bool
             and all(type(row.get(key)) is bool for key in ('visible', 'parentVisible', 'cachedVisible')), 'native view hierarchy or visibility differs')


def escape_delivery(case, pid):
    value, events = case.get('exitInput', {}), case.get('after', {}).get('events', [])
    tab, wc = case.get('tabId'), case.get('webContentsId')
    need(value.get('action') == 'key' and value.get('key') == 'ESC' and value.get('source') == 'CGEvent'
         and value.get('pid') == pid and value.get('posted') is True and value.get('tabId') == tab
         and value.get('webContentsId') == wc and number(value.get('at')) and number(value.get('observedAt')),
         'actual owning native Escape post required')
    leaves = [event for event in events if event.get('event') == 'leave-html-full-screen'
              and event.get('tabId') == tab and event.get('webContentsId') == wc
              and number(event.get('at')) and event['at'] >= value['at']]
    need(len(leaves) == 1, 'native Escape must precede exactly one actual owning HTML fullscreen exit')
    trace = value.get('nativeKey', {})
    need(trace.get('source') == 'NSEvent local monitor' and trace.get('pid') == pid and trace.get('stopped') is True
         and type(trace.get('windowNumber')) is int and trace['windowNumber'] > 0
         and type(trace.get('token')) is int and trace['token'] > 0
         and all(number(trace.get(key)) for key in ('startedAt', 'observedAt'))
         and trace['startedAt'] <= value['at'] + 1 <= trace['observedAt'] + 1
         and trace['observedAt'] <= value['observedAt'] + 1,
         'bounded stopped AppKit Escape observer for the installed process required')
    posts, observed = trace.get('posts'), trace.get('events')
    need(isinstance(posts, list) and isinstance(observed, list) and len(posts) == len(observed) == 2,
         'one original native Escape pair and its two actual AppKit deliveries required')
    for index, (post, event) in enumerate(zip(posts, observed)):
        kind = 10 + index
        need(all(type(post.get(key)) is int and type(event.get(key)) is int
                 for key in ('type', 'keyCode', 'token', 'flags'))
             and all(type(event.get(key)) is int for key in ('quartzType', 'windowNumber'))
             and post.get('type') == event.get('type') == event.get('quartzType') == kind
             and post.get('keyCode') == event.get('keyCode') == 53
             and post.get('token') == event.get('token') == trace['token']
             and post.get('flags') == event.get('flags') == 0
             and event.get('windowNumber') == trace['windowNumber']
             and all(event.get(key) is True for key in ('matchesMouseWindow', 'quartzAvailable'))
             and event.get('isRepeat') is False
             and number(post.get('at')) and number(event.get('at')) and number(event.get('timestamp'))
             and value['at'] <= post['at'] <= event['at'] <= trace['observedAt'],
             'Escape delivery is foreign, duplicated, modified, synthetic-only or out of order')
        if index == 0:
            need(all(event.get(key) is True for key in ('matchesFirstResponder', 'appActive', 'keyWindow'))
                 and event['at'] <= leaves[0]['at'] + 1,
                 'original Escape keyDown did not reach the already focused Mouse responder before fullscreen exit')
        else:
            need(event['timestamp'] >= observed[0]['timestamp'] and event['at'] >= observed[0]['at'],
                 'Escape release predates its keyDown')
    need(any(event.get('event') == 'before-input-event' and event.get('type') == 'keyUp'
             and event.get('key') == 'Escape' and event.get('tabId') == tab and event.get('webContentsId') == wc
             and number(event.get('at')) and value['at'] <= event['at'] <= value['observedAt'] + 1000 for event in events),
         'original native Escape release did not reach the owning WebContents')


def inputs(row):
    values = row.get('nativeInputs')
    need(isinstance(values, list) and 12 <= len(values) <= 40, 'actual fullscreen/header/sidebar input ledger required')
    previous = row['startedAt']
    for value in values:
        need(value.get('pid') == row['pid'] and value.get('source') == 'CGEvent' and value.get('posted') is True
             and type(value.get('webContentsId')) is int and value['webContentsId'] > 0 and number(value.get('at'))
             and previous <= value['at'] <= row['completedAt'], 'native fullscreen input belongs to another process or interval')
        if value.get('action') == 'click':
            need(number(value.get('zoom')) and 0 < value['zoom'] <= 5 and number(value.get('observedAt'))
                 and value['at'] <= value['observedAt'] <= row['completedAt'], 'native fullscreen click lacks actual observation')
            content, offset = rectangle(value.get('contentBounds')), value.get('viewOffset', {})
            for axis in ('x', 'y'):
                local = value.get('clientPoint', {}).get(axis)
                need(number(local) and local >= 0 and number(offset.get(axis)) and type(value.get('point', {}).get(axis)) is int
                     and value['point'][axis] == math.floor(content[axis] + offset[axis] + local * value['zoom'] + .5), 'posted fullscreen click does not map to the owned native view')
            clicks = [event for event in value.get('events', []) if event.get('type') == 'click']
            need(len(clicks) == 1 and clicks[0].get('trusted') is True and clicks[0].get('matches') is True
                 and clicks[0].get('selector') == value.get('selector') and value['at'] <= clicks[0].get('at', 0) <= value['observedAt']
                 and all(number(clicks[0].get(axis)) and abs(clicks[0][axis] - value['clientPoint'][axis]) <= 2 for axis in ('x', 'y')), 'native fullscreen click did not reach its owned DOM control')
            previous = value['observedAt']
        else:
            need(value.get('action') == 'key' and value.get('key') in ('ESC', 'END'), 'unexpected native fullscreen key action')
            previous = value['at']
    return values


def header(value, count, single=True):
    tabs = value.get('tabs')
    need(isinstance(tabs, list) and len(tabs) == count and len({tab.get('id') for tab in tabs}) == count
         and all(isinstance(tab.get('id'), str) and tab['id'] for tab in tabs) and value.get('single') == str(single).lower(), 'single header must contain every actual room tab exactly once')
    bounds = rectangle(value.get('bounds'))
    need(all(number(value.get(key)) and value[key] >= 0 for key in ('scrollWidth', 'clientWidth', 'scrollLeft')), 'actual header scroll geometry required')
    if single:
        for tab in tabs:
            box = rectangle(tab.get('bounds'))
            need(box['width'] >= 27.5 and tab.get('iconDisplay') != 'none', 'compressed tab lost its real favicon or minimum hit width')
        active = [tab for tab in tabs if tab.get('active') is True]
        need(len(active) == 1 and inside(active[0]['bounds'], bounds), 'new/selected tab was not automatically exposed within the header')
        need([tab.get('group') for tab in tabs[:12]] == ['placed'] * 12 and all(tab.get('group') == 'outside' for tab in tabs[12:]), 'room tabs must precede outside tabs')
        paint = value.get('paint', {})
        need(paint.get('activeBaseRGBA') == paint.get('inactiveRGBA') and isinstance(paint.get('inactiveRGBA'), list)
             and len(paint['inactiveRGBA']) == 4 and all(type(channel) is int and 0 <= channel <= 255 for channel in paint['inactiveRGBA'])
             and re.search(r'\b50%', paint.get('activeBackground', '')), 'active tab must reuse neighbor paint and begin its fade at the midpoint')
    plus = value.get('newTab', {}); button = rectangle(plus.get('bounds'))
    need(type(plus.get('count')) is int and plus['count'] == 1 and plus.get('action') == 'new-tab' and isinstance(plus.get('label'), str) and plus['label']
         and plus.get('hit') is True and button['width'] >= 27.5 and inside(button, bounds)
         and plus.get('order') == [tab['id'] for tab in tabs[:12]] + ['+'] + [tab['id'] for tab in tabs[12:]], 'the one existing + must remain a reachable boundary between room and outside tabs')
    need(number(plus.get('gap')) and 0 <= plus['gap'] <= 4, 'ordinary header gap required')
    if len(tabs) > 12:
        need(abs(tabs[12]['bounds']['x'] - tabs[11]['bounds']['right'] - button['width'] - 2 * plus['gap']) < .6, 'only + and ordinary tab gaps may separate the groups')
    for tab in tabs:
        if tab.get('active'):
            need(tab['bounds']['right'] <= button['x'] + .5 or tab['bounds']['x'] >= button['right'] - .5, 'the boundary + covers the selected tab')
    return tabs


def drawer_controls(value, row_ids):
    need(type(value) is dict and value.get('source') == 'getComputedStyle'
         and value.get('selector') == '#room-tabs-panel :is(button,select)'
         and type(value.get('webkitBackdropFilterSupported')) is bool,
         'actual computed styles of every room drawer control required')
    need(type(row_ids) is list and all(type(row_id) is str and row_id for row_id in row_ids)
         and len(set(row_ids)) == len(row_ids), 'distinct actual room card identities required')
    expected = [('', 'view-list'), ('', 'view-grid'), ('', 'drawer-close')]
    expected += [(row_id, kind) for row_id in row_ids for kind in ('open', 'place', 'close')]
    items = value.get('items')
    need(type(items) is list and len(items) == len(expected), 'every header and card control must be observed')
    for index, (item, identity) in enumerate(zip(items, expected)):
        need(type(item) is dict and set(item) == {'index', 'tagName', 'id', 'rowId', 'kind', 'bounds', 'backdropFilter', 'webkitBackdropFilter'}
             and type(item.get('index')) is int and item['index'] == index and item.get('tagName') == 'BUTTON'
             and (item.get('rowId'), item.get('kind')) == identity
             and item.get('id') == ('room-tabs-close' if identity[1] == 'drawer-close' else ''),
             'room drawer control identity or complete DOM order differs')
        need(item.get('backdropFilter') == 'none'
             and item.get('webkitBackdropFilter') == ('none' if value['webkitBackdropFilterSupported'] else ''),
             'opaque room drawer controls must not sample the live-page backdrop')
        box = rectangle(item.get('bounds'))
        need(set(box) == {'x', 'y', 'width', 'height', 'right', 'bottom'}
             and box['right'] == box['x'] + box['width'] and box['bottom'] == box['y'] + box['height'],
             'exact actual drawer control bounds required')
    return items


def drawer(value):
    surface = value.get('surface')
    need(type(surface) is dict and surface.get('source') == 'getComputedStyle'
         and surface.get('selector') == '#room-tabs-panel' and surface.get('tagName') == 'DIALOG',
         'actual computed room drawer surface required')
    color = re.fullmatch(r'rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)', surface.get('backgroundColor', '')) if type(surface.get('backgroundColor')) is str else None
    need(color is not None and all(int(channel) <= 255 for channel in color.groups())
         and surface.get('backgroundImage') == 'none' and type(surface.get('opacity')) is str
         and re.fullmatch(r'(?:0(?:\.\d+)?|1(?:\.0+)?)', surface['opacity']) is not None
         and surface.get('backdropFilter') == 'none'
         and type(surface.get('webkitBackdropFilterSupported')) is bool
         and surface.get('webkitBackdropFilter') == ('none' if surface['webkitBackdropFilterSupported'] else ''),
         'opaque room drawer must not sample the live-page backdrop')
    box = rectangle(value.get('bounds')); rows = value.get('rows')
    need(value.get('open') is True and isinstance(rows, list) and len(rows) > 10
         and len({row.get('id') for row in rows}) == len(rows) and value.get('overflowY') in ('auto', 'scroll')
         and all(number(value.get(key)) and value[key] >= 0 for key in ('scrollHeight', 'clientHeight', 'scrollWidth', 'clientWidth', 'scrollTop'))
         and value['scrollHeight'] > value['clientHeight'] and value['scrollWidth'] <= value['clientWidth'] + 1, 'outside sidebar needs a vertical scrollport without horizontal clipping')
    for row in rows:
        for name in ('actions', 'close'):
            need(inside(row.get(name), row.get('card')), 'sidebar actions or close control are clipped by their card')
        need(row['close']['width'] >= 28 and row['close']['height'] >= 28, 'sidebar close target is too small')
    items = drawer_controls(value.get('controls'), [row['id'] for row in rows])
    need(value['controls']['webkitBackdropFilterSupported'] is surface['webkitBackdropFilterSupported'],
         'drawer and control CSS feature support must agree')
    by_id = {row['id']: row for row in rows}
    for item in items:
        if item['rowId']:
            row = by_id[item['rowId']]
            need(inside(item['bounds'], row['card']), 'drawer control is outside its actual card')
            if item['kind'] == 'close':
                need(item['bounds'] == row['close'], 'control and card close bounds disagree')
    return box, rows


def simple_identities(values):
    need(isinstance(values, list) and len({row.get('id') for row in values}) == len(values)
         and len({row.get('webContentsId') for row in values}) == len(values), 'actual native page identities must be distinct')
    for row in values:
        need(set(row) == {'id', 'webContentsId', 'url', 'navigationEpoch'} and isinstance(row['id'], str) and row['id']
             and type(row['webContentsId']) is int and row['webContentsId'] > 0 and isinstance(row['url'], str)
             and type(row['navigationEpoch']) is int and row['navigationEpoch'] >= 0, 'complete actual native page identity required')
    return values


def jpeg_dimensions(raw):
    need(4 <= len(raw) <= 512 * 1024 and raw[:2] == b'\xff\xd8' and raw[-2:] == b'\xff\xd9', 'complete bounded high-quality preview JPEG required')
    offset = 2
    while offset + 4 <= len(raw):
        need(raw[offset] == 255, 'malformed preview JPEG marker')
        while offset < len(raw) and raw[offset] == 255: offset += 1
        marker = raw[offset]; offset += 1
        if marker in (0xd8, 0xd9) or 0xd0 <= marker <= 0xd7: continue
        length = int.from_bytes(raw[offset:offset + 2], 'big')
        need(length >= 2 and offset + length <= len(raw), 'truncated preview JPEG segment')
        if marker in (0xc0, 0xc1, 0xc2):
            height, width = int.from_bytes(raw[offset + 3:offset + 5], 'big'), int.from_bytes(raw[offset + 5:offset + 7], 'big')
            need(raw[offset + 2] == 8 and 1 <= width <= 800 and 1 <= height <= 800, 'preview JPEG dimensions exceed release65 limits')
            return width, height
        need(marker != 0xda, 'preview JPEG has no frame header'); offset += length
    raise ValueError('preview JPEG has no dimensions')


def verify(directory, summary, owner, account):
    row = read(directory, 'mouse665-fullscreen.json'); E.binding(row, summary)
    need(row.get('schema') == 1 and row.get('version') == '6.0.65' and row.get('mode') == 'write' and row.get('passed') is True
         and row.get('actualInstalled') is True and row.get('platform') == 'darwin' and row.get('arch') == 'arm64'
         and row.get('pid') == owner['pid'] and owner.get('checks', {}).get('fullscreen') == row
         and number(row.get('startedAt')) and number(row.get('completedAt'))
         and owner['startedAt'] <= row['startedAt'] < row['completedAt'] <= owner['completedAt'], 'installed fullscreen raw receipt differs from owner integration')
    ledger = inputs(row)
    cases, captures = row.get('cases'), row.get('captures')
    need(isinstance(cases, list) and [case.get('name') for case in cases] == list(CASES), 'all four native Fullscreen API transitions required')
    need(isinstance(captures, list) and len(captures) == 8 and len({shot.get('filename') for shot in captures}) == 8, 'exact fullscreen/header/sidebar OS screenshot cases required')
    window_numbers = set()
    for shot in captures:
        clip = C.geometry(shot.get('windowClip'), row['pid'], shot.get('contentBounds'), shot.get('display'))
        window_numbers.add(clip['windowNumber'])
        need(type(shot.get('attempts')) is list and shot['attempts']
             and all(row['startedAt'] <= attempt.get('windowClip', {}).get('startedAt', -1)
                     <= attempt.get('windowClip', {}).get('completedAt', -1) <= row['completedAt'] for attempt in shot['attempts']),
             'native clipping observation lies outside the installed fullscreen owner interval')
    need(len(window_numbers) == 1, 'native screenshots changed the actual owning NSWindow')
    need(all(case.get('exitInput', {}).get('nativeKey', {}).get('windowNumber') in window_numbers for case in (cases[1], cases[3])),
         'native screenshot mask belongs to another window than the real Escape deliveries')
    shot_map = {shot['filename']: shot for shot in captures}
    initial = row.get('initialPages'); page_identities(initial, initial)
    need([page['index'] for page in initial] == [1, 2, 3, 4] and all(page['desk'] == row.get('fixtureRoom') for page in initial), 'independent local fullscreen room and four documents required')
    for index, case in enumerate(cases):
        before, full, after = (case.get(name, {}) for name in ('before', 'full', 'after'))
        page_identities(initial, before.get('pages')); page_identities(before['pages'], full.get('pages')); page_identities(before['pages'], after.get('pages'))
        for snapshot in (before, full, after): native_views(snapshot.get('native'), before['pages'])
        owner_page = initial[index]
        element = 'site-surface' if index == 0 else 'owned-video' if index == 1 else 'design-surface'
        need(case.get('tabId') == owner_page['id'] and case.get('webContentsId') == owner_page['webContentsId'] and case.get('element') == element and case.get('passed') is True, 'fullscreen case migrated to another document')
        need(before.get('nativeFullscreen') is (index >= 2) and after.get('nativeFullscreen') == before['nativeFullscreen']
             and before.get('paneFocus') is (index == 3) and after.get('paneFocus') == before['paneFocus']
             and full.get('ownsNative') is (index < 2) and full.get('shellVisible') is False
             and full.get('visibleNativeChildrenCount') == 1 and full.get('captureGeometry', {}).get('roundBottom') == 0,
             'HTML fullscreen did not retain native/pane ownership or hide every other native surface')
        own = next(value for value in full['native'] if value['tabId'] == case['tabId'])
        content = rectangle(full.get('content'))
        need(own['actualBounds'] == {'x': 0, 'y': 0, 'width': content['width'], 'height': content['height']}
             and all(own.get(key) is True for key in ('visible', 'parentVisible', 'cachedVisible', 'attached'))
             and all(value['cachedVisible'] is False and (value['visible'] is False or value['parentVisible'] is False) for value in full['native'] if value['tabId'] != case['tabId']), 'fullscreen owner does not fill the entire native content area alone')
        shell = full.get('shell', {})
        need(shell.get('htmlFullscreen') is True and shell.get('room') == before.get('shell', {}).get('room')
             and isinstance(shell.get('chrome'), list) and {'toolbar', '#statusbar', '#tabstrip'} <= {item.get('selector', '').lstrip('.') for item in shell['chrome']}
             and all(item.get('visibility') == 'hidden' for item in shell['chrome']), 'Mouse header/footer/overlays remain visible over HTML fullscreen')
        page = full.get('page', {})
        need(page.get('element') == element and page.get('errors') == [] and page.get('bounds') == {'x': 0, 'y': 0, 'width': content['width'], 'height': content['height']}
             and page.get('viewport') == {'width': content['width'], 'height': content['height']}, 'actual page Fullscreen API element does not fill its native viewport')
        need(after.get('window') == before.get('window') and after.get('content') == before.get('content')
             and after.get('native') == before.get('native') and after.get('shell', {}).get('room') == before['shell']['room']
             and after['shell'].get('htmlFullscreen') is False and after.get('shellVisible') is True,
             'HTML fullscreen exit did not exactly restore the existing native layout and Mouse chrome')
        enter, leave = case.get('enterInput'), case.get('exitInput')
        need(enter in ledger and leave in ledger and enter['tabId'] == leave['tabId'] == case['tabId']
             and enter['webContentsId'] == leave['webContentsId'] == case['webContentsId']
             and enter.get('selector') == ('#site-full' if index == 0 else '#video-full' if index == 1 else '#design-full'), 'fullscreen was not entered through the actual page control')
        events = after.get('events')
        need(isinstance(events, list) and all(event in row.get('events', []) for event in events)
             and any(event.get('event') == 'enter-html-full-screen' and event.get('tabId') == case['tabId'] for event in events)
             and any(event.get('event') == 'leave-html-full-screen' and event.get('tabId') == case['tabId'] for event in events), 'actual Electron HTML fullscreen enter/leave events required')
        if index in (1, 3):
            escape_delivery(case, row['pid'])
        else:
            need(leave.get('selector') == ('#site-exit' if index == 0 else '#design-exit'), 'explicit page exitFullscreen control was not clicked')
        if index < 2:
            need(any(event.get('event') == 'enter-full-screen' for event in events) and any(event.get('event') == 'leave-full-screen' for event in events), 'owned native fullscreen transition lacks actual macOS acknowledgements')
        else:
            need(not any(event.get('event') == 'leave-full-screen' for event in events), 'HTML exit unexpectedly left preexisting native fullscreen')
        if index == 1:
            old, new = page.get('video', {}), case.get('playing', {}).get('video', {})
            need(new.get('paused') is False and all(number(old.get(key)) and number(new.get(key)) and new[key] > old[key] for key in ('currentTime', 'frames')),
                 'real fullscreen video frame/time did not advance')
        name = 'mouse665-fullscreen-' + case['name'] + '.png'
        need(case.get('capture') == name and name in shot_map, 'fullscreen case lacks its exact OS frame')
        verify_capture(directory, shot_map[name], row['pid'], case['name'], expected=(44, 102, 70) if index == 1 else (38, 78, 126))
    tabs = row.get('tabs', {}); thirteen = header(tabs.get('thirteen', {}), 13)
    paints = tabs.get('paint')
    need(isinstance(paints, list) and [paint.get('theme') for paint in paints] == ['light', 'dark'], 'actual single header paint requires both themes')
    for paint in paints:
        need([tab['id'] for tab in header(paint, 13)] == [tab['id'] for tab in thirteen], 'theme switch replaced header tabs')
        name = 'thirteen-' + paint['theme']; filename = 'mouse665-fullscreen-' + name + '.png'
        need(paint.get('capture') == filename, 'header theme frame missing'); verify_capture(directory, shot_map[filename], row['pid'], name, shell_label='.toolbar')
    hundred = header(tabs.get('hundred', {}), 100); newest = header(tabs.get('newest', {}), 101)
    need(tabs['hundred'].get('density') == 'icons' and tabs['hundred']['scrollWidth'] > tabs['hundred']['clientWidth']
         and {tab['id'] for tab in hundred} < {tab['id'] for tab in newest}, '100-tab header did not retain every tab with usable favicon scrolling')
    added = {tab['id'] for tab in newest} - {tab['id'] for tab in hundred}
    need(len(added) == 1 and newest[12]['id'] in added and next(tab['id'] for tab in newest if tab.get('active')) in added
         and tabs.get('newTabInput') in ledger and tabs['newTabInput'].get('selector') == '#new-tab', 'native new-tab action did not expose its actual new tab')
    verify_capture(directory, shot_map[tabs['hundred']['capture']], row['pid'], 'hundred', shell_label='.toolbar')
    grid = header(tabs.get('grid', {}), 12, single=False); drag = tabs.get('drag', {}); room = tabs.get('room', {})
    need(isinstance(room.get('slots'), dict) and len(room['slots']) == 12 and drag.get('pid') == row['pid'] and drag.get('source') == 'CGEvent'
         and drag.get('passed') is True and drag.get('tabId') == hundred[-1]['id'] and drag.get('placed', {}).get('tree') == room.get('tree')
         and drag['placed'].get('slots') == {**room['slots'], 'p1': drag['tabId']}
         and {tab['id'] for tab in grid} == set(drag['placed']['slots'].values()), 'actual native drag did not place the same outside tab into the preserved 12-pane room')
    page_identities(drag.get('before'), drag.get('after'))
    need(all(any(event.get('type') == kind and event.get('trusted') is True and (kind != 'pointerdown' or event.get('matches') is True) for event in drag.get('events', [])) for kind in ('pointerdown', 'pointermove', 'pointerup')),
         'header placement lacks a real trusted native pointer drag')
    sidebar = row.get('sidebar', {}); _before_bounds, before_rows = drawer(sidebar.get('before', {})); end_bounds, end_rows = drawer(sidebar.get('end', {}))
    need([item['id'] for item in before_rows] == [item['id'] for item in end_rows]
         and sidebar['end']['scrollTop'] > 0 and sidebar['end']['scrollHeight'] - sidebar['end']['clientHeight'] - sidebar['end']['scrollTop'] <= 1
         and inside(end_rows[-1]['close'], end_bounds), 'native End did not expose the complete final sidebar close control')
    need(sidebar.get('openInput') in ledger and sidebar['openInput'].get('selector') == '#room-tabs-button'
         and sidebar.get('scrollInput') in ledger and sidebar['scrollInput'].get('key') == 'END'
         and any(event.get('trusted') is True and number(event.get('top')) and event['top'] > 0 and event.get('at', 0) >= sidebar['scrollInput']['at'] for event in sidebar.get('scrollEvents', [])), 'sidebar scrolling lacks actual native key and trusted scroll observation')
    closed = sidebar.get('closed', {}); original = simple_identities(tabs.get('identitiesBefore')); remaining = simple_identities(sidebar.get('identitiesAfter'))
    need(closed.get('id') == end_rows[-1]['id'] and sidebar.get('closeInput') in ledger
         and sidebar['closeInput'].get('selector') == '.room-tab-row[data-tab="' + closed['id'] + '"] .room-tab-close'
         and any(page['id'] == closed['id'] and page['webContentsId'] == closed.get('webContentsId') for page in original)
         and remaining == [page for page in original if page['id'] != closed['id']] and sidebar.get('exactlyOneClosed') is True
         and [item['id'] for item in sidebar.get('after', {}).get('rows', [])] == [item['id'] for item in before_rows if item['id'] != closed['id']], 'native close changed another tab or left the chosen outside page alive')
    preview = sidebar.get('preview', {}); raw = regular(directory, preview.get('filename'), 512 * 1024).read_bytes()
    need(preview.get('filename') == 'mouse665-fullscreen-outside-preview.jpg' and E.sha(raw) == preview.get('sha256')
         and jpeg_dimensions(raw) == (preview.get('width'), preview.get('height')) and preview.get('fit') == 'contain', 'actual cached full-frame preview JPEG differs')
    viewport, bounds = rectangle(preview.get('previousNativeBounds')), rectangle(preview.get('bounds'))
    need(abs(preview['width'] / preview['height'] - viewport['width'] / viewport['height']) < 2 / preview['height'], 'cached preview changed the previous native page aspect ratio')
    scale = min(bounds['width'] / preview['width'], bounds['height'] / preview['height'])
    fitted = {'x': bounds['x'] + (bounds['width'] - preview['width'] * scale) / 2, 'y': bounds['y'] + (bounds['height'] - preview['height'] * scale) / 2,
              'width': preview['width'] * scale, 'height': preview['height'] * scale}
    need(preview.get('fitted') == fitted, 'preview does not use centered full-frame contain geometry')
    U.bind_fullscreen(row, shot_map[sidebar['capture']])
    verify_capture(directory, shot_map[sidebar['capture']], row['pid'], 'sidebar-preview', shell_label='#room-tabs-panel', preview=preview)
    original_pages = simple_identities(row.get('originalPages')); final_pages = simple_identities(row.get('originalPagesAfter'))
    need(final_pages == original_pages and row.get('originalPagesPreserved') is True
         and {page['tabId'] for page in account['before']['pages']} <= {page['id'] for page in original_pages}
         and all(any(original_page['id'] == page['tabId'] and original_page['webContentsId'] == page['webContentsId'] and original_page['url'] == page['url'] for original_page in original_pages) for page in account['before']['pages']), 'fullscreen test replaced or destroyed an original live account chat')
    need(row.get('cleanup') == {'restored': True, 'ownedPagesClosed': 100, 'originalPagesPreserved': len(original_pages), 'desktopStateRestored': True}
         and not row.get('error') and not row.get('cleanupError'), 'owned fullscreen fixture failed to restore the original room/profile')
    return row
