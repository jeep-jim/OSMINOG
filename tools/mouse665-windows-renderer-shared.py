#!/usr/bin/env python3
"""Windows65 shared renderer reader with retained source/PNG gates and current midpoint tab fade."""
from pathlib import Path
import importlib.util
import json
import math
import re


def load(filename):
    spec = importlib.util.spec_from_file_location('mouse665_windows_shared_' + filename.replace('-', '_').replace('.', '_'), Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

base = load('mouse662-renderer-evidence.py')
base.support = load('mouse665-windows-common.py')
_capture64 = load('mouse664-capture-evidence.py')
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


def verify_chrome_edges(directory, tree, binding, renderer_platform='darwin'):
    directory, tree = Path(directory), Path(tree)
    base.need(binding == base.support.source_identity(binding.get('sha'), binding.get('runId'), binding.get('attempt')), 'exact chrome renderer source/run/attempt required')
    value = base.read(base.regular(directory, 'chrome-edges-raster.json', 4 * 1024**2))
    base.renderer_identity(value, renderer_platform)
    base.need(type(value.get('schema')) is int and value['schema'] == 1 and value.get('pass') is True
              and value.get('fixtureOnly') is True and value.get('nativeMaterialVerified') is False and value.get('chromiumSandbox') is True
              and value.get('actualNative', False) is False and value.get('actualInstalledMac', False) is False and value.get('actualInstalledWindows', False) is False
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


def verify(directory, tree, binding, renderer_platform='darwin'):
    result = _original_verify(directory, tree, binding, renderer_platform)
    capture = _capture64.verify_renderer(Path(directory) / 'capture64', renderer_platform)
    base.need(capture['source'] == binding, 'capture renderer source/run/attempt differs')
    base.need(capture['sourceFiles'] == {
        name: base.digest(Path(tree) / name) for name in capture['sourceFiles']
    }, 'capture renderer runtime and driver differ from pinned source')
    result['capture64'] = capture
    result['chromeEdges64'] = verify_chrome_edges(Path(directory) / 'room-raster', tree, binding, renderer_platform)
    result['tools64Reader'] = {
        name: base.digest(Path(tree) / name) for name in (
            'tools/mouse665-windows-renderer-shared.py', 'tools/mouse664-capture-evidence.py', 'tools/mouse660-avatar-pixels.py')
    }
    return result

base.verify = verify
globals().update({key: value for key, value in vars(base).items() if not key.startswith('__')})

if __name__ == '__main__':
    base.main()
