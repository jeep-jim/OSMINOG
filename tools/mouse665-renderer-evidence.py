#!/usr/bin/env python3
"""Mac65 entrypoint retaining the verified Mac62 scenario and strict readers."""
from pathlib import Path
import importlib.util
import json
import math
import re


def load(filename):
    spec = importlib.util.spec_from_file_location('mouse665_' + filename.replace('-', '_').replace('.', '_'), Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

base = load('mouse662-renderer-evidence.py')
base.support = load('mouse665-macos-native.py')
_capture64 = load('mouse665-capture-evidence.py')
_preservation65 = load('mouse665-capture-preservation-evidence.py')
_fullscreen65 = load('mouse665-fullscreen-evidence.py')
_original_verify = base.verify

CHROME_EDGE_DEFINITIONS = ('default', 'solid', 'horizontal', 'angled-alpha', 'tones', 'explicit-bars')
CHROME_EDGE_CASES = [(theme, mode, dpr, definition) for dpr in (1, 2) for theme in ('light', 'dark')
                    for mode in ('rounded', 'square') for definition in CHROME_EDGE_DEFINITIONS]
CHROME_EDGE_RETAINED = {'paneMode': 'rounded', 'whiteTone': 55, 'surfaces': {'dark': {'workspace': {
    'mode': 'solid', 'color': '#765432', 'endColor': '#765432', 'angle': 180, 'opacity': 100}}}}


def chrome_edge_sources(tree):
    tree = Path(tree)
    sheets = re.findall(r'<link rel="stylesheet" href="([\w-]+\.css)">', (tree / 'desktop/mouse/index.html').read_text())
    base.need(sheets and len(sheets) == len(set(sheets)) and {'appearance.css', 'room-surface.css', 'mac-workspace-polish.css'} <= set(sheets),
              'complete shipped chrome stylesheet order required')
    names = ['desktop/mouse-room-surface.test.cjs', 'desktop/mouse/index.html', 'desktop/mouse/appearance.js',
             'desktop/mouse/room-surface.js'] + ['desktop/mouse/' + name for name in sheets]
    return {name: base.digest(tree / name) for name in names}


def chrome_edge_appearance(theme, mode, definition):
    def surface(color, end=None, kind='solid', angle=180, opacity=100):
        return {'mode': kind, 'color': color, 'endColor': end or color, 'angle': angle, 'opacity': opacity}
    first, last, top, bottom = ('#91B8C4', '#CC9C8E', '#D8DFE6', '#D6DCD4') if theme == 'light' else ('#274F67', '#5F3658', '#314657', '#3B423C')
    value = {'paneMode': mode, 'whiteTone': 55}
    if definition == 'tones':
        value['tones'] = {'whiteTemperature': 50} if theme == 'light' else {'blackTone': 85, 'blackTemperature': -70}
    elif definition != 'default':
        workspace = surface(first) if definition == 'solid' else surface(first, last, 'gradient', 90 if definition == 'horizontal' else 37, 63 if definition == 'angled-alpha' else 100)
        value['surfaces'] = {theme: {'workspace': workspace}}
        if definition == 'explicit-bars':
            value['surfaces'][theme].update(top=surface(top), bottom=surface(bottom))
    return value


def chrome_edge_points(row):
    state, dpr = row.get('state', {}), row.get('dpr')
    base.need(type(dpr) is int and dpr in (1, 2), 'chrome raster scale differs')
    for name in ('toolbar', 'workspace', 'footer', 'active', 'inactive'):
        box = state.get(name, {})
        base.need(type(box) is dict and set(box) == {'x', 'y', 'width', 'height', 'top', 'right', 'bottom', 'left'}
                  and all(base.number(value) for value in box.values()) and box['width'] > 0 and box['height'] > 0
                  and box['x'] == box['left'] and box['y'] == box['top']
                  and box['right'] == box['x'] + box['width'] and box['bottom'] == box['y'] + box['height'], 'finite exact chrome DOM rectangle required')
    for name, expected in (('toolbar', (0, 0, 1000, 48)), ('workspace', (0, 48, 1000, 512)), ('footer', (0, 560, 1000, 40))):
        base.need(tuple(state[name][key] for key in ('x', 'y', 'width', 'height')) == expected, 'chrome fixture viewport/edge geometry differs')
    for name in ('active', 'inactive'):
        box = state[name]
        base.need(box['width'] > 40 and box['height'] > 10 and 0 <= box['left'] < box['right'] <= 1000
                  and 0 <= box['top'] < box['bottom'] <= 48, 'visible tab must remain inside the actual header')
    workspace, active, inactive = (state[name] for name in ('workspace', 'active', 'inactive'))
    points = {}
    for index, portion in enumerate((.06, .5, .94)):
        x = math.floor(workspace['width'] * portion * dpr)
        points['topBar' + str(index)] = {'x': x, 'y': math.ceil(workspace['top'] * dpr) - 1}
        points['topWorkspace' + str(index)] = {'x': x, 'y': math.ceil(workspace['top'] * dpr)}
        points['bottomWorkspace' + str(index)] = {'x': x, 'y': math.ceil(workspace['bottom'] * dpr) - 1}
        points['bottomBar' + str(index)] = {'x': x, 'y': math.ceil(workspace['bottom'] * dpr)}
    points['selectedTop'] = {'x': math.floor((active['left'] + active['width'] / 2) * dpr), 'y': math.floor((active['top'] + 3) * dpr)}
    points['selectedBottom'] = {'x': points['selectedTop']['x'], 'y': math.ceil(active['bottom'] * dpr) - 1}
    points['inactiveTop'] = {'x': math.floor((inactive['left'] + inactive['width'] / 2) * dpr), 'y': math.floor((inactive['top'] + 3) * dpr)}
    for key, fraction in (('selectedUpper', .25), ('selectedFade', .75), ('selectedLower', .9)):
        points[key] = {'x': math.floor((active['right'] - 12) * dpr), 'y': math.floor((active['top'] + active['height'] * fraction) * dpr)}
    base.need(row.get('points') == points and all(type(value) is int for point in row['points'].values() for value in point.values()),
              'chrome sample coordinates differ from actual DOM edges')
    return points


def validate_chrome_edge_samples(row, actual, under):
    state, theme, mode, definition = (row[key] for key in ('state', 'theme', 'mode', 'definition'))
    base.need(state.get('appearance') == chrome_edge_appearance(theme, mode, definition), 'chrome case did not apply its exact appearance definition')
    base.need(state.get('stored') == json.dumps(CHROME_EDGE_RETAINED, separators=(',', ':')), 'chrome rendering changed retained appearance storage')
    base.need(state.get('activeOpacity') == state.get('inactiveOpacity') == '1'
              and type(state.get('activeWeight')) is str and state['activeWeight'].isdigit() and 600 <= int(state['activeWeight']) <= 1000,
              'selected tab label weight or opacity differs')
    base.need(type(state.get('paint')) is dict and set(state['paint']) == {'toolbar', 'workspace', 'footer'}
              and all(type(value) is str and value for value in state['paint'].values()), 'actual computed chrome paint missing')
    base.need(row.get('actual') == actual and row.get('under') == under, 'reported chrome samples differ from raw PNG pixels')
    base.need(all(len(rgba) == 4 and all(type(channel) is int and 0 <= channel <= 255 for channel in rgba) and rgba[3] == 255
                  for rgba in [*actual.values(), *under.values()]), 'opaque actual chrome samples required')
    def difference(a, b):
        return max(abs(first - second) for first, second in zip(a[:3], b[:3]))
    edge_deltas = []
    if definition == 'explicit-bars':
        for name, key in (('topBar2', 'top'), ('bottomBar2', 'bottom')):
            color = state['appearance']['surfaces'][theme][key]['color']
            expected = [int(color[index:index + 2], 16) for index in (1, 3, 5)]
            edge_deltas.append(difference(actual[name], expected))
    else:
        for index in range(3):
            edge_deltas.extend(difference(actual[bar + str(index)], actual[workspace + str(index)])
                               for bar, workspace in (('topBar', 'topWorkspace'), ('bottomBar', 'bottomWorkspace')))
    base.need(max(edge_deltas) <= 1, 'chrome bar edge is discontinuous or replaced an explicit bar color')
    bottom_delta = difference(actual['selectedBottom'], under['selectedBottom'])
    base.need(bottom_delta <= 1, 'selected tab bottom must match the local header')
    paint = state.get('tabPaint', {})
    rgba = paint.get('baseRGBA')
    base.need(isinstance(rgba, list) and len(rgba) == 4 and all(type(channel) is int and 0 <= channel <= 255 for channel in rgba)
              and rgba[3] > 0 and paint.get('origin') == 'padding-box'
              and isinstance(paint.get('inactiveBackground'), str) and paint['inactiveBackground']
              and isinstance(paint.get('activeBackground'), str) and '50%' in paint['activeBackground']
              and all(base.number(paint.get(key)) and 0 <= paint[key] <= 2 for key in ('borderTop', 'borderBottom')),
              'shared neighbour tab paint and midpoint gradient definition required')
    active, dpr = state['active'], row['dpr']
    height = active['height'] - paint['borderTop'] - paint['borderBottom']
    start, end = height / 2, height - 1
    base.need(end > start, 'tab padding box must have a measurable fading lower half')
    deltas = []
    for key in ('selectedTop', 'selectedUpper', 'selectedFade', 'selectedLower'):
        y = (row['points'][key]['y'] + .5) / dpr - active['top'] - paint['borderTop']
        factor = max(0, min(1, (end - y) / (end - start)))
        alpha = rgba[3] / 255 * factor
        expected = [math.floor(channel * alpha + under[key][index] * (1 - alpha) + .5) for index, channel in enumerate(rgba[:3])]
        deltas.append(difference(actual[key], expected))
    base.need(max(deltas) <= 1, 'active tab does not use shared neighbour paint with a fade starting at its midpoint')
    if definition == 'default':
        base.need(difference(actual['selectedTop'], actual['inactiveTop']) <= 1, 'default active upper tab must share its neighbour color')
        if theme == 'light':
            neutral = actual['topWorkspace1'][:3]
            base.need(max(neutral) - min(neutral) <= 4, 'default light workspace must remain neutral gray')
    if definition == 'horizontal':
        base.need(difference(actual['topWorkspace0'], actual['topWorkspace2']) >= 20, 'spatial workspace gradient collapsed to a flat color')
    return {'edgeMaxDelta': max(edge_deltas), 'selectedBottomDelta': bottom_delta, 'sharedTabPaintMaxDelta': max(deltas)}


def verify_chrome_edge_case(directory, row, expected):
    theme, mode, dpr, definition = expected
    name = 'chrome-edges-' + theme + '-' + mode + '-dpr' + str(dpr) + '-' + definition
    base.need(type(row) is dict and tuple(row.get(key) for key in ('theme', 'mode', 'dpr', 'definition')) == expected
              and row.get('name') == name, 'complete ordered chrome edge case matrix required')
    points = chrome_edge_points(row)
    decoded, identities = [], []
    for field, filename in (('screenshot', name + '.png'), ('underScreenshot', name + '-under-tab.png')):
        base.need(row.get(field) == filename, 'actual and under-tab PNG names differ')
        file = base.regular(directory, filename, 16 * 1024**2)
        image = _capture64.pixels.decode_png(file.read_bytes())
        base.need((image['width'], image['height']) == (1000 * dpr, 600 * dpr), 'chrome PNG dimensions differ from viewport and DPR')
        decoded.append({key: _capture64.rgba_at(image, point['x'], point['y']) for key, point in points.items()})
        identities.append({**base.identity(directory, filename), 'width': image['width'], 'height': image['height']})
    metrics = validate_chrome_edge_samples(row, *decoded)
    return {'name': name, **metrics, 'screenshots': identities}


def validate_chrome_edge_matrix(cases):
    base.need(type(cases) is list and len(cases) == len(CHROME_EDGE_CASES)
              and all(type(row) is dict and type(row.get('dpr')) is int for row in cases)
              and [tuple(row.get(key) for key in ('theme', 'mode', 'dpr', 'definition')) for row in cases] == CHROME_EDGE_CASES,
              'all 48 ordered chrome edge cases required')


def verify_chrome_edges(directory, tree, binding):
    directory, tree = Path(directory), Path(tree)
    base.need(binding == base.support.source_identity(binding.get('sha'), binding.get('runId'), binding.get('attempt')), 'exact chrome renderer source/run/attempt required')
    value = base.read(base.regular(directory, 'chrome-edges-raster.json', 4 * 1024**2))
    base.need(type(value.get('schema')) is int and value['schema'] == 1 and value.get('pass') is True
              and value.get('fixtureOnly') is True and value.get('nativeMaterialVerified') is False and value.get('chromiumSandbox') is True
              and value.get('actualNative', False) is False and value.get('actualInstalledMac', False) is False
              and value.get('errors') == [] and value.get('source') == binding, 'source-bound sandboxed chrome renderer success required')
    sources = chrome_edge_sources(tree)
    base.need(value.get('sourceFiles') == sources, 'chrome renderer driver and all loaded stylesheet hashes differ')
    cases = value.get('cases')
    validate_chrome_edge_matrix(cases)
    verified = [verify_chrome_edge_case(directory, row, expected) for row, expected in zip(cases, CHROME_EDGE_CASES)]
    return {'schema': 'mouse65-chrome-edges-renderer/v1', 'passed': True, 'fixtureOnly': True, 'actualNative': False,
            'nativeMaterialVerified': False, 'source': binding, 'sourceFiles': sources, 'caseCount': len(verified),
            'screenshotCount': sum(len(row['screenshots']) for row in verified), 'cases': verified,
            'summary': base.identity(directory, 'chrome-edges-raster.json')}


def verify(directory, tree, binding):
    result = _original_verify(directory, tree, binding)
    capture = _capture64.verify_renderer(Path(directory) / 'capture64')
    base.need(capture['source'] == binding, 'capture renderer source/run/attempt differs')
    base.need(capture['sourceFiles'] == {
        name: base.digest(Path(tree) / name) for name in capture['sourceFiles']
    }, 'capture renderer runtime and driver differ from pinned source')
    result['capture64'] = capture
    result['capturePreservation65'] = _preservation65.verify_renderer(Path(directory) / 'capture-preservation65', tree, binding)
    result['chromeEdges64'] = verify_chrome_edges(Path(directory) / 'room-raster', tree, binding)
    result['startPage65'] = verify_start_page(Path(directory) / 'start-page', tree, binding)
    result['roomDrawer65'] = verify_room_drawer(Path(directory) / 'room-tabs', tree, binding)
    result['tools64Reader'] = {
        name: base.digest(Path(tree) / name) for name in (
            'tools/mouse665-renderer-evidence.py', 'tools/mouse665-capture-evidence.py', 'tools/mouse660-avatar-pixels.py')
    }
    return result


def verify_room_drawer(directory, tree, binding):
    directory, tree = Path(directory), Path(tree)
    value = base.read(base.regular(directory, 'summary.json'))
    names = ('browser.js', 'room-tabs.js', 'room-tabs.css', 'index.html', 'mouse-613-ui.js', 'mouse-613.css',
             'mac-workspace-polish.css', 'browser.css', 'chrome-glass.css', 'layout.js', 'mac-polish.css')
    hashes = {name: base.digest(tree / 'desktop/mouse' / name) for name in names}
    base.need(type(value.get('schema')) is int and value['schema'] == 1 and value.get('pass') is True and value.get('sandbox') is True
              and value.get('pageErrors') == [] and value.get('source') == binding and value.get('sourceHashes') == hashes
              and value.get('producerSha256') == base.digest(tree / 'tools/mouse-room-tabs-ui-check.cjs'),
              'room drawer renderer source, producer or sandbox binding differs')
    reports = value.get('reports', [])
    cases = [row for row in reports if row.get('name') == 'light-dark-sidebar-screenshots-and-bounded-layout']
    base.need(len(cases) == 1, 'the existing drawer appearance scenario must occur exactly once')
    transitions = [row for row in reports if row.get('name') == 'ordinary-new-tab-and-outside-dismissal-preserve-table']
    base.need(len(transitions) == 1 and reports.index(transitions[0]) < reports.index(cases[0]),
              'the preceding ordinary plus and outside-dismissal ledger is required')
    membership = transitions[0].get('drawerMembership', {})
    expected_ids = ['fixture-new-1', 'room-a-extra-1', 'room-a-extra-3']
    placed = sorted('room-a-tab-' + str(index) for index in range(1, 13))
    base.need(membership.get('source') == 'existing RoomHost and production DesktopBank after the ordinary plus',
              'actual existing room host/model membership witness required')
    before, opened, dismissed, host = (membership.get(key, {}) for key in ('before', 'opened', 'afterDismiss', 'host'))
    for row, outside in ((before, expected_ids[1:]), (opened, expected_ids), (dismissed, expected_ids)):
        base.need(row.get('desktopId') == 'desk-3' and row.get('placed') == placed and row.get('outside') == outside
                  and row.get('main') == sorted(placed + outside) and row.get('ids') == sorted(placed + outside + ['room-a-side'])
                  and type(row.get('count')) is int and row['count'] == len(outside)
                  and type(row.get('slots')) is dict and len(row['slots']) == 12 and sorted(row['slots'].values()) == placed,
                  'exact twelve placed and three expected outside identities must survive the existing transition')
    base.need(type(before.get('epoch')) is str and before['epoch']
              and all(opened.get(key) == dismissed.get(key) == before.get(key) for key in ('epoch', 'tree', 'slots', 'pins', 'active'))
              and before.get('classic') == dismissed.get('classic') == '' and opened.get('classic') == 'fixture-new-1'
              and host.get('desktopId') == 'desk-3' and host.get('main') == opened['main'] and host.get('slots') == before['slots'],
              'renderer transition and independently observed RoomHost/DesktopBank disagree')
    surfaces = cases[0].get('drawerSurfaces')
    base.need(type(surfaces) is list and len(surfaces) == 4, 'all four existing drawer appearance states required')
    states = (('light', 'light'), ('light', 'glass'), ('dark', 'dark'), ('dark', 'glass'))
    counts = []
    for row, state in zip(surfaces, states):
        color = re.fullmatch(r'rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)', row.get('backgroundColor', '')) if type(row.get('backgroundColor')) is str else None
        base.need((row.get('theme'), row.get('themeChoice')) == state and row.get('open') is True
                  and color is not None and all(int(channel) <= 255 for channel in color.groups())
                  and row.get('backgroundImage') == 'none' and row.get('backdropFilter') == 'none' and row.get('borderRadius') == '17px'
                  and type(row.get('webkitBackdropFilterSupported')) is bool
                  and row.get('webkitBackdropFilter') == ('none' if row['webkitBackdropFilterSupported'] else ''),
                  'actual opaque drawer paint or existing theme state differs')
        base.need(row.get('ordinaryDialogBackdrop') == 'blur(22px) saturate(1.15)'
                  and row.get('ordinaryButtonBackdrop') == 'blur(14px) saturate(1.15)'
                  and row.get('ordinaryButtonWebkitBackdrop') == ('blur(14px) saturate(1.15)' if row['webkitBackdropFilterSupported'] else ''),
                  'ordinary controls outside the room drawer must retain their material')
        base.need(row.get('rowIds') == expected_ids, 'all three exact outside cards from the preceding transition are required')
        items = _fullscreen65.drawer_controls(row.get('controls'), expected_ids)
        base.need(row['controls']['webkitBackdropFilterSupported'] is row['webkitBackdropFilterSupported']
                  and row['rowIds'] == surfaces[0]['rowIds'], 'drawer controls or CSS feature support changed between themes')
        counts.append(len(items))
    return {'passed': True, 'actualNative': False, 'source': binding, 'states': [list(state) for state in states],
            'controlCounts': counts, 'summary': base.identity(directory, 'summary.json')}


START_CASES = [('dark-wide', 'dark', 'dusk', 1400, 1000), ('light-wide', 'light', 'dusk', 1400, 1000),
               ('dark-plain', 'dark', 'plain', 960, 850), ('light-narrow', 'light', 'plain', 380, 720),
               ('dark-room-tile', 'dark', 'dusk', 240, 190)]


def verify_start_pixels(raw, geometry):
    pixels = load('mouse-631-acceptance.py')
    bitmap = pixels.decode_png(raw, 'new-tab renderer screenshot')
    viewport = geometry.get('viewport', {})
    base.need((bitmap['width'], bitmap['height']) == (viewport.get('width'), viewport.get('height')),
              'new-tab screenshot must keep its actual viewport and scale')
    def rect(name):
        value = geometry.get(name, {})
        base.need(set(value) == {'x', 'y', 'width', 'height'} and all(base.number(n) for n in value.values())
                  and value['width'] > 0 and value['height'] > 0 and value['x'] >= 0 and value['y'] >= 0
                  and value['x'] + value['width'] <= bitmap['width'] + .01 and value['y'] + value['height'] <= bitmap['height'] + .01,
                  'new-tab control must remain inside its actual viewport')
        return value
    form, provider = rect('form'), rect('provider')
    for fraction in (.15, .33, .5, .66, .85):
        rgba = pixels.pixel(bitmap, math.floor(form['x'] + form['width'] * fraction), math.floor(form['y'] + 5))
        base.need(all(abs(a - b) <= 2 for a, b in zip(rgba, (248, 250, 252, 255))), 'new-tab search lost its opaque light surface')
    colors = [(66, 133, 244), (52, 168, 83), (251, 188, 5), (234, 67, 53)]
    counts = [0] * len(colors)
    for y in range(math.ceil(provider['y']), math.floor(provider['y'] + provider['height'])):
        for x in range(math.ceil(provider['x']), math.floor(provider['x'] + provider['width'])):
            rgba = pixels.pixel(bitmap, x, y)
            for index, color in enumerate(colors):
                if rgba[3] == 255 and all(abs(a - b) <= 2 for a, b in zip(rgba[:3], color)): counts[index] += 1
    base.need(all(count >= 2 for count in counts), 'new-tab screenshot does not contain the four-color Google graphic')
    return {'googleColorPixels': counts, 'opaqueSearchSamples': 5}


def verify_start_page(directory, tree, binding):
    directory, tree = Path(directory), Path(tree)
    value = json.loads(base.regular(directory, 'start-ui.json').read_text())
    sheets = re.findall(r'<link rel="stylesheet" href="([\w-]+\.css)">', (tree / 'desktop/mouse/index.html').read_text())
    names = ['tools/mouse-start-ui-check.cjs', 'desktop/mouse/index.html', 'desktop/mouse/start.js', 'desktop/mouse/start-icons.js',
             'desktop/mouse/search-suggestions.js', 'desktop/mouse/icon-contrast.js', 'desktop/mouse/search-providers/google.svg'] + ['desktop/mouse/' + name for name in sheets]
    hashes = {name: base.digest(tree / name) for name in names}
    base.need(value.get('schema') == 1 and value.get('passed') is True and value.get('fixtureOnly') is True
              and value.get('realRenderer') is True and value.get('actualNative') is False and value.get('source') == binding
              and value.get('sourceFiles') == hashes, 'new-tab renderer source, stylesheet order or run binding differs')
    rows, screenshots = value.get('cases', []), value.get('screenshots', [])
    base.need(len(rows) == len(screenshots) == len(START_CASES), 'all new-tab themes and narrow room geometries are required')
    verified = []
    for row, proof, (name, theme, background, width, height) in zip(rows, screenshots, START_CASES):
        geometry, interaction = row.get('geometry', {}), row.get('interaction', {})
        base.need((row.get('name'), row.get('theme'), row.get('background')) == (name, theme, background)
                  and row.get('passed') is True and geometry.get('viewport') == {'width': width, 'height': height}, 'new-tab scenario differs')
        form = geometry.get('form', {})
        base.need(base.number(form.get('height')) and form['height'] >= 50 and base.number(geometry.get('radius'))
                  and geometry['radius'] >= form['height'] / 2 and base.number(geometry.get('overflow')) and geometry['overflow'] <= 1
                  and geometry.get('input', {}).get('width', 0) >= 70, 'new-tab field is cramped or horizontally clipped')
        if width >= 960:
            base.need(form.get('height') == 60 and form.get('width', 0) >= 700 and geometry.get('font') == 16, 'wide new-tab search must retain its generous size')
        base.need(geometry.get('surface') == 'rgb(248, 250, 252)' and geometry.get('ink') == 'rgb(51, 65, 85)'
                  and geometry.get('google') == 'search-providers/google.svg' and '<svg' in geometry.get('fallback', '')
                  and geometry.get('cardBackground') not in (None, '', 'transparent', 'rgba(0, 0, 0, 0)')
                  and len(geometry.get('images', [])) == 8 and all(image == {'decoded': True, 'filter': 'none'} for image in geometry['images']),
                  'new-tab graphic icons, legible cards or unmodified favicon colors differ')
        base.need(interaction.get('navigations') == [{'value': 'мышь browser', 'pane': 'p1'}] and interaction.get('errors') == []
                  and interaction.get('choices') == ([{'id': 'open-a', 'pane': 'p1'}] if width >= 960 else [])
                  and interaction.get('engine') == ('bing' if width >= 960 else 'google')
                  and interaction.get('keyboardFocusRestored') is (True if width >= 960 else None)
                  and interaction.get('iconOnlineRecovered') is (True if width >= 960 else None),
                  'new-tab direct search, provider selection, icon recovery, keyboard focus or open-tab action differs')
        file = base.exact(directory, proof, name + '.png')
        verified.append({'name': name, 'screenshot': base.identity(directory, name + '.png'), 'pixels': verify_start_pixels(file.read_bytes(), geometry)})
    return {'schema': 1, 'passed': True, 'fixtureOnly': True, 'actualNative': False, 'source': binding,
            'sourceFiles': hashes, 'cases': verified, 'summary': base.identity(directory, 'start-ui.json')}

base.verify = verify
globals().update({key: value for key, value in vars(base).items() if not key.startswith('__')})

if __name__ == '__main__':
    base.main()
