#!/usr/bin/env python3
"""Recompute Windows65 screen-color/settings/extension evidence from installed bytes.

The reader consumes the additional controls ledger from the same installed
process as notebook WRITE. It accepts neither a passed flag nor screenshots
alone: native inputs, exact bindings, source pixels, geometry and visible ink
must agree. Physical trackpad/device and Store compatibility stay unverified.
"""
from __future__ import annotations
import base64
from collections import Counter
import hashlib
import importlib.util
import io
import json
import math
from pathlib import Path, PureWindowsPath
import re
import subprocess
import zipfile


def need(condition, message):
    if not condition:
        raise ValueError('Mouse65 controls: ' + message)


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


spec = importlib.util.spec_from_file_location('mouse664_controls_png', Path(__file__).with_name('mouse660-avatar-pixels.py'))
pixels = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pixels)
spec = importlib.util.spec_from_file_location('mouse664_controls_windows_common', Path(__file__).with_name('mouse665-windows-common.py'))
common = importlib.util.module_from_spec(spec)
spec.loader.exec_module(common)


def extension_inventory(directory, *, attempt_prefix='', exclude=('tools-summary.json',), allow_empty=False):
    """Keep ordinary10000/combined2GiB, adding only the exact120 raw attempts.

    The tools receipt uses its own root; the complete native receipt uses only
    tools/. Other evidence trees receive no additional filename allowance.
    """
    need(attempt_prefix in ('', 'tools/'), 'unknown extension evidence subtree')
    directory = Path(directory)
    common.need(directory.is_dir() and not directory.is_symlink(), 'ordinary evidence directory required')
    rows, total, ordinary, attempts = [], 0, 0, 0
    for file in common.windows_inventory_paths(directory):
        common.need(not file.is_symlink(), 'linked evidence path')
        if file.is_dir():
            continue
        rel = file.relative_to(directory).as_posix()
        common.need(not common.PurePosixPath(rel).is_absolute() and '..' not in common.PurePosixPath(rel).parts, 'unsafe evidence path')
        if rel in exclude:
            continue
        value = common.identity(file)
        if file.suffix == '.json':
            common.read(file)
        if file.name.startswith('mouse-664-extensions-') and 'attempt' in file.name:
            need(rel == attempt_prefix+file.name
                 and re.fullmatch(r'mouse-664-extensions-(dark|light|pinned)-attempt-(0[1-9]|1[0-9]|20)(-shell)?\.png', file.name)
                 and value['size'] <= 16 * 1024**2, 'invalid extension presentation attempt path or size')
            attempts += 1
        else:
            ordinary += 1
        total += value['size']
        rows.append({'file': rel, 'bytes': value['size'], 'sha256': value['sha256']})
    common.need((rows or allow_empty) and ordinary <= 10000 and attempts <= 3 * 20 * 2 and total <= 2 * 1024**3,
                'missing or unbounded evidence inventory')
    return rows


def bounded_json(file):
    need(file.is_file() and not file.is_symlink() and file.stat().st_size <= 32 * 1024**2, 'bounded regular JSON required')
    return json.loads(file.read_text())


def exact_png(directory, proof):
    need(type(proof) is dict and re.fullmatch(r'[a-z0-9-]+\.png', proof.get('name', '')), 'flat named PNG required')
    file = directory / proof['name']
    need(file.is_file() and not file.is_symlink() and file.stat().st_size <= 16 * 1024**2, 'bounded regular PNG required')
    raw = file.read_bytes()
    need(proof.get('size') == len(raw) and proof.get('sha256') == hashlib.sha256(raw).hexdigest(), 'PNG bytes differ: ' + proof['name'])
    image = pixels.decode_png(raw)
    need(proof.get('width') == image['width'] and proof.get('height') == image['height'], 'PNG dimensions differ')
    return image


def rect(value):
    need(type(value) is dict and all(finite(value.get(key)) for key in ('x', 'y', 'width', 'height'))
         and value['width'] > 0 and value['height'] > 0, 'finite positive rectangle required')
    return value


def map_css(image, proof, box):
    bounds, content, box = rect(proof.get('bounds')), rect(proof.get('contentBounds')), rect(box)
    zoom = proof.get('shellZoom')
    need(finite(zoom) and .25 <= zoom <= 5, 'native shell zoom missing')
    sx, sy = image['width']/bounds['width'], image['height']/bounds['height']
    need(.5 <= sx <= 4 and .5 <= sy <= 4 and abs(sx-sy) <= 1/min(bounds['width'], bounds['height']), 'PNG/native scale differs')
    x = (content['x']-bounds['x']+box['x']*zoom)*sx
    y = (content['y']-bounds['y']+box['y']*zoom)*sy
    result = {'x': math.ceil(x), 'y': math.ceil(y), 'width': math.floor(box['width']*zoom*sx)-2,
              'height': math.floor(box['height']*zoom*sy)-2}
    need(result['x'] >= 0 and result['y'] >= 0 and result['width'] > 0 and result['height'] > 0
         and result['x']+result['width'] <= image['width'] and result['y']+result['height'] <= image['height'], 'mapped controls outside actual window PNG')
    return result


def sample(image, x, y):
    need(0 <= x < image['width'] and 0 <= y < image['height'], 'pixel outside image')
    offset = (y*image['width']+x)*4
    return image['data'][offset:offset+4]


def scroll_ink(first, settled, area):
    """Require the first capture to contain the settled view's visible edges.

    Sampling every second pixel bounds the work. A solid-color first frame or
    cropped-out lower rows cannot pass just because background pixels agree.
    """
    need((first['width'], first['height']) == (settled['width'], settled['height']), 'scroll capture size changed')
    edges, matches, compared, changed = 0, 0, 0, 0
    for y in range(area['y']+3, area['y']+area['height']-3, 2):
        for x in range(area['x']+3, area['x']+area['width']-14, 2):
            actual, reference = sample(first, x, y), sample(settled, x, y)
            need(actual[3] >= 250 and reference[3] >= 250, 'transparent settings raster')
            difference = max(abs(actual[c]-reference[c]) for c in range(3))
            compared += 1
            changed += difference > 36
            adjacent = (sample(settled, x+2, y), sample(settled, x, y+2))
            if max(abs(reference[c]-other[c]) for other in adjacent for c in range(3)) >= 45:
                edges += 1
                matches += difference <= 36
    need(compared >= 2000 and edges >= 80, 'settings capture contains insufficient visible controls/ink')
    need(matches/edges >= .94 and changed/compared <= .025, 'first scroll capture is missing settled content or paints a different frame')
    return {'comparedPixels': compared, 'edgeSamples': edges, 'matchingEdges': matches,
            'edgeRecall': matches/edges, 'changedFraction': changed/compared}


def native_input(row, pid):
    need(type(row) is dict and row.get('source') == 'User32' and row.get('pid') == pid and row.get('posted') is True,
         'installed User32 click binding differs')
    need(type(row.get('webContentsId')) is int and row['webContentsId'] > 0
         and type(row.get('selector')) is str and row['selector'], 'input target identity missing')
    need(any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True
             for event in row.get('events', [])), 'native click has no trusted target delivery')
    need(all(finite(row.get('point', {}).get(axis)) for axis in ('x', 'y')), 'native click point missing')


def validate_keys(keys, pid):
    expected = []
    for theme in ('dark', 'light'):
        colors = ('#253149', '#30455E', '#182635') if theme == 'dark' else ('#E5EDF8', '#CCDDEF', '#F3F5FA')
        expected.extend(('#surface-'+name+'-color-value', value) for name, value in zip(('top', 'bottom', 'workspace'), colors))
        expected.append(('#surface-top-color-value', 'invalid'))
    need(Counter(row.get('name') for row in keys) == {'SELECT_ALL': 8, 'PASTE': 8, 'ESC': 2}, 'native HEX key scenarios differ')
    pastes = []
    for row in keys:
        need(row.get('pid') == pid and row.get('source') == 'User32' and row.get('posted') is True, 'native HEX keyboard owner differs')
        if row['name'] == 'SELECT_ALL':
            selection = row.get('selection', {})
            need(selection.get('focused') is True and selection.get('start') == 0
                 and type(selection.get('length')) is int and selection['length'] > 0 and selection.get('end') == selection['length'], 'Select All did not select the actual code field')
            need(any(event.get('type') == 'keyDown' and (event.get('code') == 'KeyA' or event.get('key') in ('a', 'A')) and event.get('control') is True
                     and all(event.get(key) is False for key in ('meta', 'alt', 'shift')) for event in row.get('nativeEvents', [])), 'Ctrl+A was not observed natively')
        else:
            kind = 'input' if row['name'] == 'PASTE' else 'keydown'
            need(any(event.get('type') == kind and event.get('trusted') is True and event.get('matches') is True for event in row.get('events', [])), 'native code field key was not delivered')
        if row['name'] == 'PASTE':
            pastes.append((row.get('selector'), row.get('textSha256'), row.get('bytes')))
    need(pastes == [(selector, hashlib.sha256(value.encode()).hexdigest(), len(value)) for selector, value in expected], 'native pasted HEX source differs')


def rectangles_intersect(a, b):
    return (type(a) is dict and type(b) is dict and all(finite(box.get(k)) for box in (a, b) for k in ('x', 'y', 'width', 'height'))
            and a['width'] > 0 and a['height'] > 0 and b['width'] > 0 and b['height'] > 0
            and a['x'] < b['x']+b['width'] and b['x'] < a['x']+a['width'] and a['y'] < b['y']+b['height'] and b['y'] < a['y']+a['height'])


def validate_bindings(value, notebook):
    need(value.get('schema') == 1 and value.get('version') == '6.0.65' and value.get('passed') is True
         and value.get('fixtureOnly') is True and value.get('actualInstalled') is True
         and value.get('physicalUserDeviceVerified') is False and 'failure' not in value, 'complete installed Windows65 ledger required')
    need(type(value.get('pid')) is int and value['pid'] > 0, 'process identity missing')
    for key in ('version', 'pid', 'source', 'execution', 'package'):
        need(value.get(key) == notebook.get(key) and value.get(key) is not None, 'tools/notebook exact '+key+' binding differs')


def avatar_presentation(value):
    need(type(value) is dict and all(value.get(key) is True for key in ('open', 'modal', 'nativeMarker', 'settingsOpen')),
         'avatar is not the real raised modal above Settings')
    need('avatar-overlay-open' in value.get('bodyClass', '').split() and value.get('settingsDim', {}).get('display') == 'none',
         'avatar left the second Settings dimmer active')
    need(value.get('style', {}).get('backdropFilter') == 'none' and type(value.get('buttons')) is list and value['buttons']
         and all(button.get('filter') == 'none' for button in value['buttons']), 'avatar inherited a dialog/button backdrop filter')
    backdrop = value.get('backdrop', {})
    need(backdrop.get('position') == 'fixed' and all(backdrop.get(key) == '0px' for key in ('left', 'top', 'right', 'bottom'))
         and backdrop.get('backgroundImage') == backdrop.get('backdropFilter') == 'none'
         and re.fullmatch(r'rgba\(16, 26, 46, 0\.45\d*\)', backdrop.get('backgroundColor', '')), 'avatar lacks the single full-viewport backdrop')
    rect(value.get('dialog'));rect(value.get('workspace'));rect(value.get('settings'))
    need(all(finite(value.get('viewport', {}).get(key)) and value['viewport'][key] > 0 for key in ('width', 'height')), 'avatar viewport missing')


def avatar_pages(value):
    need(type(value) is dict and type(value.get('pages')) is list and len(value['pages']) == 2, 'two actual owned avatar fixture pages required')
    result = []
    for page in value['pages']:
        need(type(page.get('id')) is str and page['id'] and type(page.get('webContentsId')) is int and page['webContentsId'] > 0
             and all(page.get(key) is True for key in ('visible', 'parentVisible', 'attached')) and page.get('zoom') == 1,
             'avatar background page hidden, detached or unbound')
        bounds, cached = rect(page.get('bounds')), rect(page.get('cached'))
        parent = page.get('parent')
        if parent is not None:
            rect(parent)
        absolute = {**bounds, 'x': bounds['x']+(parent['x'] if parent else 0), 'y': bounds['y']+(parent['y'] if parent else 0)}
        need(absolute == cached and (parent is None or parent == absolute), 'avatar page is clipped or displaced')
        state = page.get('state', {})
        need(re.fullmatch(r'http://127\.0\.0\.1:\d+/[^\s]*', state.get('url', ''))
             and all(finite(state.get(key)) for key in ('timeOrigin', 'width', 'height', 'x', 'y')) and state['timeOrigin'] > 0
             and state['width'] == bounds['width'] and state['height'] == bounds['height'], 'avatar page viewport/lifecycle missing')
        result.append({'id': page['id'], 'rect': absolute})
    ids = [page['id'] for page in result]
    need(len(set(ids)) == 2 and len({page['webContentsId'] for page in value['pages']}) == 2
         and sorted(value.get('order', [])) == sorted(ids) and type(value.get('ids')) is list
         and value['ids'] == sorted(set(value['ids'])) and set(ids).issubset(value['ids']), 'avatar page identity/order changed')
    return result


def avatar_topology(pages, dialog):
    rect(dialog)
    external = [page['id'] for page in pages if not rectangles_intersect(page['rect'], dialog)]
    partial = [page['id'] for page in pages if rectangles_intersect(page['rect'], dialog)
               and not (dialog['x'] <= page['rect']['x'] and dialog['y'] <= page['rect']['y']
                        and dialog['x']+dialog['width'] >= page['rect']['x']+page['rect']['width']
                        and dialog['y']+dialog['height'] >= page['rect']['y']+page['rect']['height'])]
    need(external and partial, 'avatar needs one fully external and one partially covered actual page')
    return {'external': external, 'partial': partial}


def avatar_background_pixels(opened, current, opened_proof, current_proof, workspace, dialog):
    """Compare every retained workspace pixel outside the popup, including its shadow.

    The unchanged dialog shadow is part of the reference; no guessed scrim or
    shadow formula substitutes for actual captured pixels. Toolbar hover ink is
    outside this workspace crop. The two-pixel popup border is excluded only.
    """
    for key in ('pid', 'hwnd', 'bounds', 'contentBounds', 'shellZoom'):
        need(current_proof.get(key) == opened_proof.get(key), 'avatar capture native geometry/identity changed')
    need((opened['width'], opened['height']) == (current['width'], current['height']), 'avatar capture size changed')
    area = map_css(opened, opened_proof, workspace)
    bounds, content, zoom = opened_proof['bounds'], opened_proof['contentBounds'], opened_proof['shellZoom']
    sx, sy = opened['width']/bounds['width'], opened['height']/bounds['height']
    dx = (content['x']-bounds['x']+(dialog['x']-2)*zoom)*sx
    dy = (content['y']-bounds['y']+(dialog['y']-2)*zoom)*sy
    right, bottom = math.ceil(dx+(dialog['width']+4)*zoom*sx), math.ceil(dy+(dialog['height']+4)*zoom*sy)
    left, top = math.floor(dx), math.floor(dy)
    compared = changed = 0
    for y in range(area['y'], area['y']+area['height']):
        intervals = [(area['x'], area['x']+area['width'])]
        if top <= y < bottom:
            intervals = [(area['x'], min(left, area['x']+area['width'])), (max(right, area['x']), area['x']+area['width'])]
        for start, end in intervals:
            if end <= start:
                continue
            offset, size = (y*opened['width']+start)*4, (end-start)*4
            first, second = opened['data'][offset:offset+size], current['data'][offset:offset+size]
            compared += end-start
            if first != second:
                changed += sum(first[index:index+4] != second[index:index+4] for index in range(0, size, 4))
    need(compared >= 2000 and changed == 0, 'avatar hover changed background pixels outside the popup')
    return {'comparedPixels': compared, 'changedPixels': changed}


def avatar_ink(plain, opened, proof, points):
    bounds, content, zoom = rect(proof.get('bounds')), rect(proof.get('contentBounds')), proof.get('shellZoom')
    need(zoom == 1 and (plain['width'], plain['height']) == (opened['width'], opened['height']), 'avatar ink scale changed')
    sx, sy = opened['width']/bounds['width'], opened['height']/bounds['height']
    def read(image, point):
        return list(sample(image, math.floor((content['x']-bounds['x']+point['x'])*sx),
                           math.floor((content['y']-bounds['y']+point['y'])*sy)))
    source = {key: read(plain, points[key]) for key in ('color', 'paper')}
    actual = {key: read(opened, points[key]) for key in ('color', 'paper')}
    # Known installed fixture: blue sample above the retained input test's paper.
    for key, rgb in (('color', (57, 122, 197)), ('paper', (237, 241, 247))):
        need(source[key][3] == actual[key][3] == 255 and all(abs(a-b) <= 2 for a, b in zip(source[key], rgb)), 'owned avatar background ink not visible before opening')
        need(all(0 < actual[key][index] < source[key][index] for index in range(3)), 'avatar backdrop did not cover actual native ink')
    color, paper = actual['color'], actual['paper']
    need(color[0] < color[1] < color[2] and color != paper, 'avatar background replaced live content with a flat frame')
    return {'plain': source, 'opened': actual}


def verify_avatar_overlay(value, parent, image):
    need(type(value) is dict and value.get('schema') == 1 and value.get('pid') == parent['pid'] and value.get('passed') is True
         and value.get('actualInstalled') is True and value.get('fixtureOnly') is True and value.get('physicalUserDeviceVerified') is False
         and 'failure' not in value and 'failureMutations' not in value, 'complete installed avatar overlay proof required')
    need(type(value.get('before')) is dict and value['before'] == value.get('after') and value.get('nativeBefore') == value.get('nativeAfter'),
         'avatar failed to restore the original model/native pages')
    original = avatar_pages(value.get('nativeBefore'))
    need([row.get('theme') for row in value.get('themes', [])] == ['dark', 'light'], 'avatar proof must cover both themes in order')
    expected_names, results = [], []
    for scene in value['themes']:
        prefix = 'avatar-overlay-'+scene['theme']+'-'
        pages = avatar_pages(scene.get('nativeBefore'))
        need([page['id'] for page in pages] == [page['id'] for page in original], 'avatar fixture substituted original pages')
        need(scene.get('passed') is True and scene.get('mutations') == {'events': [], 'truncated': False}, 'avatar moved/hid/reparented a background native page')
        layout, opened, closed = scene.get('layout', {}), scene.get('opened', {}), scene.get('closed', {})
        need(layout.get('theme') == scene['theme'] and layout.get('tree') == {'axis': 'x', 'ratio': .08, 'a': {'id': 'p1'}, 'b': {'id': 'p2'}}
             and layout.get('slots') == {'p1': pages[0]['id'], 'p2': pages[1]['id']} and layout.get('active') == 'p1'
             and layout.get('classic') == '' and layout.get('appearance') == value['before'].get('appearance'), 'owned avatar split/layout differs')
        dom = opened.get('dom');avatar_presentation(dom)
        need(dom.get('theme') == scene['theme'] and all(scene.get(key) == scene['nativeBefore'] for key in ('nativeSettings',))
             and opened.get('native') == closed.get('native') == scene['nativeBefore'], 'avatar open/close changed native geometry or lifecycle')
        topology = avatar_topology(pages, dom['dialog'])
        need(scene.get('topology') == topology and pages[0]['id'] in topology['external']
             and any(page['id'] in topology['partial'] and rectangles_intersect(page['rect'], dom['settings']) for page in pages),
             'avatar external/partially covered/Settings background scene missing')
        external = pages[0]['rect']
        points = {'color': {'x': external['x']+40, 'y': external['y']+64}, 'paper': {'x': external['x']+40, 'y': external['y']+180}}
        need(external['width'] > 48 and external['height'] > 220 and scene.get('inkPoints') == points, 'avatar background ink points differ from actual page')
        inputs = scene.get('settingsInputs', [])+[scene.get('openInput', {})]
        need([row.get('selector') for row in inputs] == ['#settings-button', '#settings-profile-open', '#mouse-account-choose-mouse'], 'avatar native open sequence differs')
        for row in inputs:
            native_input(row, parent['pid']);need(row in parent.get('nativeInputs', []), 'avatar open click not bound to controls ledger')
        proofs = [('plain', prefix+'plain.png'), ('settings', prefix+'settings.png'), ('openImage', prefix+'opened.png')]
        for key, name in proofs:
            need(scene.get(key, {}).get('name') == name, 'avatar baseline PNG name differs');expected_names.append(name);image(scene[key])
        proof = scene['openImage'];base = image(proof)
        for key in ('plain', 'settings'):
            need(all(scene[key].get(field) == proof.get(field) for field in ('pid', 'hwnd', 'bounds', 'contentBounds', 'shellZoom')),
                 'avatar baselines changed native window geometry')
        need(proof.get('shellZoom') == 1 and dom['viewport'] == {'width': proof['contentBounds']['width'], 'height': proof['contentBounds']['height']}, 'avatar native/CSS viewport differs')
        ink = avatar_ink(image(scene['plain']), base, proof, points)
        cards, hovers = dom.get('cards', []), scene.get('hovers', [])
        need(len(cards) >= 4 and len(hovers) == 4 and len({card.get('id') for card in cards[:4]}) == 4, 'four distinct visible avatar hover targets required')
        paints = []
        for index, (card, row) in enumerate(zip(cards, hovers)):
            box = rect(card.get('rect'));content = proof['contentBounds']
            point = {'x': math.floor(content['x']+box['x']+box['width']/2+.5), 'y': math.floor(content['y']+box['y']+box['height']/2+.5)}
            need(row.get('index') == index and row.get('id') == card.get('id') and row.get('point') == point
                 and row.get('pointer', {}).get('postAccess') is True and row['pointer'].get('warpResult') == 0, 'actual avatar native hover input differs')
            need(any(event.get('type') == 'pointerover' and event.get('trusted') is True and event.get('id') == card['id']
                     and event.get('x') == point['x']-content['x'] and event.get('y') == point['y']-content['y'] for event in row.get('events', [])),
                 'avatar hover lacks actual trusted card delivery')
            need(row.get('after') == opened, 'avatar hover changed DOM/native geometry, identity or lifecycle')
            for phase in ('first', 'settled'):
                current = row.get(phase, {});name = prefix+'hover-'+str(index)+'-'+phase+'.png'
                need(current.get('name') == name, 'avatar hover PNG name/order differs');expected_names.append(name)
                paints.append({'index': index, 'phase': phase, **avatar_background_pixels(base, image(current), proof, current, dom['workspace'], dom['dialog'])})
        blocked, escape, end = scene.get('blockedInput', {}), scene.get('escape', {}), closed.get('dom', {})
        content = proof['contentBounds'];point = {'x': math.floor(content['x']+external['x']+external['width']/2+.5), 'y': math.floor(content['y']+external['y']+external['height']/2+.5)}
        need(blocked.get('posted') is True and blocked.get('point') == point and any(event.get('type') == 'click' and event.get('trusted') is True
             and event.get('modal') is True and event.get('x') == point['x']-content['x'] and event.get('y') == point['y']-content['y'] for event in blocked.get('events', [])),
             'avatar did not own the outside native click')
        need(blocked.get('guestEvents') == [{'id': page['id'], 'events': []} for page in pages], 'avatar modal leaked input to native pages')
        need(escape.get('name') == 'ESC' and escape.get('source') == 'User32' and escape.get('pid') == parent['pid'] and escape.get('posted') is True
             and any(event.get('type') == 'keydown' and event.get('trusted') is True and event.get('key') == 'Escape' for event in escape.get('events', [])), 'native Escape delivery missing')
        need(end.get('open') is False and end.get('modal') is False and end.get('nativeMarker') is False and end.get('settingsOpen') is True
             and end.get('settingsDim', {}).get('display') == 'block' and end.get('selected') == dom.get('selected')
             and 'avatar-overlay-open' not in end.get('bodyClass', '').split(), 'avatar cancel failed to restore Settings and selection')
        results.append({'theme': scene['theme'], 'topology': topology, 'ink': ink, 'hoverFrames': paints})
    registered = [row.get('name') for row in parent.get('screenshots', []) if row.get('name', '').startswith('avatar-overlay-')]
    need(registered == expected_names and len(registered) == 22, 'exact twenty-two avatar native PNGs missing, extra or reordered')
    return {'actualInstalled': True, 'fixtureOnly': True, 'physicalUserDeviceVerified': False, 'nativePNGs': 22, 'themes': results}


def verify(directory, notebook):
    directory = Path(directory)
    value = bounded_json(directory / 'tools64-controls.json')
    validate_bindings(value, notebook)
    inputs, keys, captures = value.get('nativeInputs', []), value.get('keys', []), value.get('screenshots', [])
    need(50 <= len(inputs) <= 160 and 20 <= len(captures) <= 67, 'bounded complete controls scenario required')
    for row in inputs:
        native_input(row, value['pid'])
    validate_keys(keys, value['pid'])
    registered = {row.get('name'): row for row in captures}
    need(len(registered) == len(captures), 'duplicate controls screenshot names')
    decoded = {}
    window_numbers = set()
    def image(proof):
        need(type(proof) is dict and registered.get(proof.get('name')) == proof, 'capture is not bound to the raw ledger')
        need(proof.get('source') == common.WINDOW_CAPTURE_SOURCE and proof.get('pid') == value['pid']
             and proof.get('permissionRequested') is False and type(proof.get('hwnd')) is str
             and re.fullmatch('[1-9][0-9]*', proof['hwnd']) and int(proof['hwnd']) < 2**64, 'capture is not the own Windows client')
        window_numbers.add(proof['hwnd'])
        if proof['name'] not in decoded:
            decoded[proof['name']] = exact_png(directory, proof)
        bitmap = decoded[proof['name']]
        need(bitmap['width'] >= 800 and bitmap['height'] >= 600, 'native controls image is undersized')
        content = rect(proof.get('contentBounds'))
        need(proof.get('bounds') == content, 'controls native client bounds differ')
        common.verify_window_capture(proof.get('nativeCapture'), pid=value['pid'], hwnd=proof['hwnd'], content=content,
                                     width=bitmap['width'], height=bitmap['height'], timeout_ms=3500)
        return decoded[proof['name']]
    for proof in captures:
        image(proof)
    need(len(window_numbers) == 1, 'controls captures changed native windows')
    avatar = verify_avatar_overlay(value.get('avatarOverlay'), value, image)
    appearance = value.get('appearance', {})
    need(appearance.get('schema') == 1 and appearance.get('passed') is True and appearance.get('actualInstalled') is True
         and appearance.get('fixtureOnly') is True and appearance.get('physicalUserDeviceVerified') is False
         and appearance.get('before') == appearance.get('restored') and type(appearance.get('before')) is dict, 'appearance checks or exact restoration missing')
    need(appearance.get('keys') == [key for key in keys if key.get('name') == 'ESC'], 'Escape code-edit proofs are unbound')
    for field in ('themes', 'scrolling', 'windowsControls'):
        need([row.get('theme') for row in appearance.get(field, [])] == ['dark', 'light'], 'both appearance themes required: '+field)
    counts = Counter(row['selector'] for row in inputs)
    for theme in appearance['themes']:
        need(theme.get('passed') is True and [row.get('name') for row in theme.get('fields', [])] == ['top', 'bottom', 'workspace'], 'all three editable surfaces required')
        colors = ('#253149', '#30455E', '#182635') if theme['theme'] == 'dark' else ('#E5EDF8', '#CCDDEF', '#F3F5FA')
        for row, color in zip(theme['fields'], colors):
            need(row.get('color') == row.get('systemClipboard') == color and row.get('endColor') == ('#10151E' if theme['theme'] == 'dark' else '#DEE6F1')
                 and row.get('keyboardPaste') is True and row.get('buttonPaste') is True, 'surface code/copy/paste result differs')
            for action, field in (('mode', 'gradient'), ('paste', 'endColor'), ('copy', 'color')):
                need(counts['[data-surface="'+row['name']+'"][data-surface-'+action+'="'+field+'"]'] >= 2, 'surface action lacks native delivery')
        need(theme.get('after', {}).get('open') is True and theme['after'].get('theme') == theme['theme'], 'edited theme observation missing')
        image(theme['screenshot'])
    ink = []
    for group in appearance['scrolling']:
        need(group.get('source') == 'Electron WebContents.sendInputEvent mouseWheel' and group.get('syntheticNativeEvent') is True
             and group.get('physicalTrackpadVerified') is False and 2 <= len(group.get('steps', [])) <= 4, 'bounded honest wheel scenario required')
        need(len(group.get('events', [])) >= len(group['steps']) and all(event.get('trusted') is True and finite(event.get('deltaY'))
             and event['deltaY'] > 0 for event in group['events']), 'real Chromium wheel delivery missing')
        for index, step in enumerate(group['steps']):
            need(step.get('index') == index and step.get('input', {}).get('type') == 'mouseWheel' and step['input'].get('deltaY', 0) < 0, 'wheel input order differs')
            before, after, final = step['before'], step['after'], step['final']
            need(after['scrollTop'] > before['scrollTop'] and final['scrollTop'] == after['scrollTop'] and final['sections'] == after['sections'], 'wheel revealed late/moving section geometry')
            need(len(after['sections']) == 4 and all(section['display'] != 'none' and section['contentVisibility'] == 'visible' and section['height'] > 0 for section in after['sections']), 'settings content was not already laid out')
            first, settled = image(step['immediate']), image(step['settled'])
            for key in ('bounds', 'contentBounds', 'shellZoom'):
                need(step['immediate'].get(key) == step['settled'].get(key), 'scroll capture geometry changed')
            area = map_css(settled, step['settled'], after['rect'])
            ink.append({'theme': group['theme'], 'index': index, **scroll_ink(first, settled, area)})
    for row in appearance['windowsControls']:
        idle, hover = row.get('idle', {}), row.get('hover', {})
        need(idle.get('hover') is False and hover.get('hover') is True, 'Windows native control hover was not observed')
        for state in (idle, hover):
            buttons = state.get('buttons', [])
            need(state.get('platform') == 'win32' and [button.get('action') for button in buttons] == ['minimize', 'zoom', 'quit']
                 and all(button.get('disabled') is False and button.get('visible') is True and finite(button.get('width'))
                         and finite(button.get('height')) and button['width'] >= 20 and button['height'] >= 20
                         and type(button.get('aria')) is str and button['aria'] for button in buttons), 'Windows window controls missing or collapsed')
        for name in ('idlePointer', 'hoverPointer'):
            pointer = row.get(name, {})
            need(pointer.get('pid') == value['pid'] and pointer.get('source') == 'User32'
                 and pointer.get('pointer') == {'warpResult': 0, 'postAccess': True}
                 and all(finite(pointer.get('point', {}).get(axis)) for axis in ('x', 'y')), 'Windows control hover has no native pointer receipt')
        image(row['screenshot'])
    presentation_files = [file.name for file in directory.iterdir() if file.name.startswith('mouse-664-extensions-') and '-attempt-' in file.name]
    extensions = verify_extensions(value.get('extensions64'), value, image, lambda proof: exact_png(directory, proof), presentation_files)
    return {'schema': 1, 'passed': True, 'nativeInputs': len(inputs), 'keyboardInputs': len(keys), 'nativePNGs': len(captures),
            'appearanceThemes': 2, 'scrollInk': ink, 'extensions': extensions, 'avatarOverlay': avatar,
            'physicalUserDeviceVerified': False, 'physicalTrackpadVerified': False, 'chromeWebStoreVerified': False}


def validate_extension_workspace(extension):
    before, after = extension.get('workspaceBefore'), extension.get('workspaceAfter')
    need(type(before) is dict and before == after and type(before.get('layout')) is dict
         and isinstance(before['layout'].get('desktopId'), str) and before['layout']['desktopId']
         and type(before['layout'].get('slots')) is dict and type(before.get('pages')) is list
         and before['pages'], 'extension lifecycle changed or omitted original room state')
    pages = before['pages']
    need(all(type(page.get('id')) is str and page['id'] and type(page.get('desk')) is str and page['desk']
             and type(page.get('webContentsId')) is int and page['webContentsId'] > 0 and page.get('destroyed') is False
             for page in pages), 'original room page identity missing')
    ids, contents = {page['id'] for page in pages}, {page['webContentsId'] for page in pages}
    need(len(ids) == len(contents) == len(pages), 'original room page identities duplicated')
    cleanup = extension.get('ownedPageCleanup', [])
    need(len(cleanup) == 2 and len({page.get('id') for page in cleanup}) == 2
         and len({page.get('webContentsId') for page in cleanup}) == 2, 'two distinct extension page lifecycles required')
    for page, key in zip(cleanup, ('firstPage', 'secondPage')):
        need(page.get('id') not in ids and page.get('webContentsId') not in contents and page.get('desk') == before['layout']['desktopId']
             and re.fullmatch(r'[a-p]{32}', page.get('extensionId', ''))
             and extension.get(key, {}).get('url') == 'chrome-extension://'+page['extensionId']+'/panel.html'
             and page.get('destroyed') is True and page.get('inTabs') is False and page.get('inRoomMembers') is False,
             'extension guest was retained or cleanup touched an original page')
    need(extension.get('layoutPreserved') is True and extension.get('originalPagesPreserved') is True,
         'extension room/object preservation assertions missing')


def packaged_google_source():
    """Read the exact source asset and use the existing independent CRX3 reader."""
    ident, version = 'aapbdbdomjkkjkaonfhkkikfgjllcleb', '2.0.18'
    raw = (Path(__file__).resolve().parents[1] / 'desktop/mouse/extension-defaults/google-translate.crx').read_bytes()
    need(len(raw) == 1156366 and hashlib.sha256(raw).hexdigest() == 'f2717e06e01c458959f5935c45eb2bff9286ca66cff0fc51980803f3a3dbd1fd',
         'packaged default Google source bytes differ')
    checked = subprocess.run(['node', str(Path(__file__).with_name('mouse665-windows-retained-638-crx-proof.cjs')), '--id', ident],
                             input=raw, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=20, check=False)
    need(checked.returncode == 0, 'independent packaged Google CRX3 signatures failed')
    signed = json.loads(checked.stdout)
    need(signed.get('id') == ident and signed.get('developerVerified') is True and signed.get('publisherVerified') is True,
         'packaged Google developer/publisher signatures missing')
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        manifest = json.loads(archive.read('manifest.json'))
        need(manifest.get('version') == version and manifest.get('action', {}).get('default_popup') == 'popup.html', 'packaged Google manifest differs')
        name = json.loads(archive.read('_locales/en/messages.json'))[manifest['name'][6:-2]]['message']
        files = {name: archive.read(name) for name in ('icons/32.png', 'popup.html', 'popup_compiled.js')}
        count = len([name for name in archive.namelist() if not name.endswith('/') and name != '_metadata/verified_contents.json'])
    return {'id': ident, 'version': version, 'name': name, 'signed': signed, 'files': files, 'count': count}


def verify_default_google(value, extension, parent, image):
    source = packaged_google_source()
    ident, version, signed = source['id'], source['version'], source['signed']
    exact = lambda left, right: json.dumps(left, sort_keys=True) == json.dumps(right, sort_keys=True)
    need(type(value) is dict and value.get('scope') == 'packaged-default-google-translate' and value.get('fixtureOnly') is False
         and value.get('translationVerified') is False and value.get('liveStoreDownloadVerified') is False
         and value.get('id') == ident and value.get('version') == version, 'actual packaged Google default proof missing or overclaims compatibility')
    expected = {'format': 'CRX3', 'extensionId': ident, 'bytes': signed['bytes'], 'sha256': signed['sha256'],
                'developerVerified': True, 'publisherVerified': True}
    for key in ('packaged', 'signed'):
        row = value.get(key, {})
        need(all(row.get(name) == item and type(row.get(name)) is type(item) for name, item in expected.items()), 'Google '+key+' is not the signed packaged archive')
        need(exact(row.get('proofs'), [{**proof, 'verified': True} for proof in signed['proofs']]), 'Google actual signature proofs differ from independent source verification')
    need(value['packaged'].get('path') == 'mouse/extension-defaults/google-translate.crx'
         and value.get('installedPackage') == {key: signed[key] for key in ('bytes', 'sha256')}
         and value['signed'].get('version') == version and type(value['signed'].get('installedFilesVerified')) is int
         and value['signed']['installedFilesVerified'] == source['count'], 'Google installed package or verified extraction differs')
    need(value.get('resources') == [{'name': name, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()} for name, raw in source['files'].items()],
         'Google installed popup/icon resources differ from signed source')
    before, after, entry = value.get('collectionBefore'), value.get('collectionAfter'), value.get('entry', {})
    need(type(before) is list and len(before) == 1 and exact(before, after) and exact(before[0], entry) and entry.get('id') == ident
         and entry.get('version') == version and entry.get('name') == source['name'] and entry.get('source') == 'chrome-web-store'
         and all(entry.get(key) is True for key in ('enabled', 'pinned', 'actionPopup', 'browserAction')) and not entry.get('error'),
         'cold Google default absent, disabled, unpinned or altered by fixture cleanup')
    icon_raw = source['files']['icons/32.png']
    icon_src = 'data:image/png;base64,' + base64.b64encode(icon_raw).decode()
    need(entry.get('icon') == icon_src and value.get('marker') == {'schema': 1, 'googleTranslate': ident}
         and type(value['marker']['schema']) is int, 'packaged Google icon or one-time marker differs')
    registry = value.get('registry')
    need(type(registry) is list and len(registry) == 1 and exact(registry, value.get('registryAfter')), 'Google persistent registry changed')
    saved = registry[0]
    need(saved.get('id') == ident and saved.get('version') == version and saved.get('enabled') is True and saved.get('pinned') is True
         and saved.get('crxSha256') == signed['sha256'] and re.fullmatch(r'[a-f0-9-]{36}', saved.get('package', '')), 'Google persistent entry differs')
    profile, session = value.get('profile'), value.get('session', {})
    need(type(profile) is str and PureWindowsPath(profile).is_absolute(), 'Google isolated profile path missing')
    expected_path = PureWindowsPath(profile) / 'mouse-local-extensions/web-store/packages' / saved['package'] / 'extension'
    need(session.get('id') == session.get('chromiumId') == ident and session.get('version') == session.get('manifestVersion') == version
         and session.get('popup') == 'popup.html' and PureWindowsPath(session.get('path', '')) == expected_path, 'Google actual persistent-session identity/path differs')

    def inside(outer, inner):
        outer, inner = rect(outer), rect(inner)
        return inner['x'] >= outer['x']-1 and inner['y'] >= outer['y']-1 and inner['x']+inner['width'] <= outer['x']+outer['width']+1 and inner['y']+inner['height'] <= outer['y']+outer['height']+1

    def visible_icon(record, capture, minimum):
        need(type(record) is dict and record.get('complete') is True and record.get('src') == icon_src
             and type(record.get('width')) is int and record['width'] == 32 and type(record.get('height')) is int and record['height'] == 32,
             'Google native UI icon did not decode from the actual package')
        box = rect(record.get('rect'));need(box['width'] >= minimum and box['height'] >= minimum, 'Google native icon collapsed')
        actual, canonical = image(capture), pixels.decode_png(icon_raw)
        map_css(actual, capture, box)  # Retain the same strict on-screen geometry gate.
        bounds, content, zoom = rect(capture['bounds']), rect(capture['contentBounds']), capture['shellZoom']
        sx, sy = actual['width']/bounds['width'], actual['height']/bounds['height']
        # Three opaque interiors selected from the signed 32px icon, before any
        # capture: two blue regions and the grey sheet. Same 12-level tolerance.
        for u, v in ((.25, .15), (.81, .25), (.30, .70)):
            x = math.floor((content['x']-bounds['x']+(box['x']+box['width']*u)*zoom)*sx)
            y = math.floor((content['y']-bounds['y']+(box['y']+box['height']*v)*zoom)*sy)
            a, b = sample(actual, x, y), sample(canonical, int(32*u), int(32*v))
            need(a[3] >= 250 and b[3] == 255 and all(abs(a[c]-b[c]) <= 12 for c in range(3)), 'signed Google icon pixels absent/inverted in native capture')

    cards = value.get('cards', [])
    need(type(cards) is list and [card.get('theme') for card in cards] == ['dark', 'light'], 'Google actual cards in both themes missing')
    for card, capture in zip(cards, extension['captures']):
        row = card.get('row', {})
        need(card.get('open') is True and row.get('id') == ident and row.get('state') == 'enabled' and row.get('name', {}).get('text') == source['name']
             and row['name']['rect']['width'] >= 100 and row['name']['rect']['height'] >= 12
             and row['actions']['y'] >= row['heading']['y']+row['heading']['height']-1
             and inside(card.get('dialog'), row.get('rect')) and inside(card.get('list'), row.get('rect')), 'Google card identity is clipped, missing or below its controls')
        controls = row.get('controls', [])
        need({'activate', 'set-enabled', 'set-pinned', 'more'} <= {button.get('action') for button in controls}
             and all(button.get('disabled') is False and rect(button['rect'])['height'] >= 28 and inside(row['rect'], button['rect']) for button in controls),
             'Google actual card controls missing or clipped')
        menu = card.get('menu', {})
        need([button.get('action') for button in menu.get('controls', [])] == ['open-store', 'remove']
             and inside(menu.get('viewport'), menu.get('rect'))
             and all(button.get('disabled') is False and rect(button['rect'])['height'] >= 28 and inside(menu['rect'], button['rect'])
                     for button in menu['controls']), 'Google extension menu actions missing, disabled or clipped')
        trigger = '.mouse-extension-row[data-id="'+ident+'"] [data-action="more"]'
        for key in ('openInput', 'closeInput'):
            event = menu.get(key)
            need(type(event) is dict and event.get('selector') == trigger and event in extension['inputs'] and event in parent['nativeInputs'],
                 'Google extension menu requires actual native open and close controls')
            native_input(event, parent['pid'])
        visible_icon(row.get('image'), capture, 24)
    pin = value.get('pin', {}).get('pin', {})
    need(pin.get('id') == ident and pin.get('title') == source['name'], 'Google pinned action identity missing')
    visible_icon(pin.get('image'), extension['pinCapture'], 16)
    popup, workspace = value.get('popup', {}), extension['workspaceBefore']
    for key in ('windowId', 'parentWindowId', 'ownerWebContentsId', 'webContentsId'):
        need(type(popup.get(key)) is int and popup[key] > 0, 'Google actual popup identity missing')
    need(popup['windowId'] != popup['parentWindowId'] and popup['webContentsId'] != popup['ownerWebContentsId']
         and popup['webContentsId'] not in {page['webContentsId'] for page in workspace['pages']}
         and popup.get('pid') == parent['pid'] and popup.get('sessionMatches') is True and popup.get('visible') is True, 'Google popup owner/session differs')
    rect(popup.get('bounds'))
    dom = popup.get('dom', {})
    need(dom.get('url') == 'chrome-extension://'+ident+'/popup.html' and dom.get('id') == ident and dom.get('version') == version
         and dom.get('readyState') in ('interactive', 'complete') and finite(dom.get('timeOrigin')) and dom['timeOrigin'] > 0
         and 'gtx-content' in dom.get('bodyClass', '').split() and 'Google' in dom.get('bodyText', ''), 'Google genuine popup DOM/runtime identity differs')
    nodes = dom.get('nodes', [])
    need([node.get('id') for node in nodes] == ['text-input', 'help', 'options-link', 'translate-link'] and not any(node.get('missing') for node in nodes)
         and nodes[0].get('tag') == 'INPUT' and nodes[0].get('type') == 'text' and all(node.get('tag') == 'A' for node in nodes[1:])
         and re.fullmatch(r'https://support\.google\.com/chrome/answer/173424(?:\?hl=[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})*)?', nodes[1].get('href', ''))
         and nodes[3].get('href') == 'https://translate.google.com/?source=gtx', 'Google popup is not its actual packaged UI')
    for key, selector in (('openInput', '.mouse-extension-pin[data-id="'+ident+'"]'), ('closeInput', '#mouse-extensions-button')):
        event = popup.get(key)
        need(type(event) is dict and event.get('selector') == selector and event.get('webContentsId') == popup['ownerWebContentsId']
             and event in extension['inputs'] and event in parent['nativeInputs'], 'Google popup has no bound actual native open/close action')
        native_input(event, parent['pid'])
    need(exact(popup.get('cleanup'), {'windowId': popup['windowId'], 'webContentsId': popup['webContentsId'],
                                    'windowDestroyed': True, 'webContentsDestroyed': True, 'registered': False}), 'Google owned popup survived ordinary owner focus')
    return {'id': ident, 'version': version, 'sha256': signed['sha256'], 'packagedSignedDefault': True, 'actualSession': True,
            'iconThemes': 2, 'pinnedIcon': True, 'genuinePopupDOM': True, 'unchanged': True, 'translationVerified': False, 'liveStoreDownloadVerified': False}


def extension_icon_samples(image, capture, record, google=False):
    """Same three canonical probes and geometry as the retained icon gates."""
    area = map_css(image, capture, record['rect'])
    canonical = pixels.decode_png(base64.b64decode(record['src'].split(',', 1)[1], validate=True))
    need(canonical['width'] == canonical['height'] == 32, 'extension readiness canonical icon dimensions differ')
    box, bounds, content, zoom = record['rect'], capture['bounds'], capture['contentBounds'], capture['shellZoom']
    sx, sy = image['width']/bounds['width'], image['height']/bounds['height']
    points = ((.25, .15), (.81, .25), (.30, .70)) if google else ((.22, .25), (.5, .5), (.78, .75))
    probes = []
    for u, v in points:
        x = math.floor((content['x']-bounds['x']+(box['x']+box['width']*u)*zoom)*sx) if google else area['x']+int(area['width']*u)
        y = math.floor((content['y']-bounds['y']+(box['y']+box['height']*v)*zoom)*sy) if google else area['y']+int(area['height']*v)
        actual, expected = list(sample(image, x, y)), list(sample(canonical, int(32*u), int(32*v)))
        probes.append({'x': x, 'y': y, 'actual': actual, 'expected': expected,
                       'accepted': actual[3] >= 250 and (not google or expected[3] == 255) and all(abs(actual[c]-expected[c]) <= 12 for c in range(3))})
    return {'area': area, 'probes': probes, 'accepted': all(row['accepted'] for row in probes)}


def extension_frame_match(reference, native, capture, dom):
    bounds = {'x': 0, 'y': 0, **dom['viewport']}
    shell_capture = {'bounds': bounds, 'contentBounds': bounds, 'shellZoom': 1}
    icons = []
    for entry in dom['entries']:
        google = entry['id'] == 'aapbdbdomjkkjkaonfhkkikfgjllcleb'
        shell = extension_icon_samples(reference, shell_capture, entry['image'], google)
        observed = extension_icon_samples(native, capture, entry['image'], google)
        same = all(a['actual'][3] >= 250 and b['actual'][3] >= 250 and all(abs(a['actual'][c]-b['actual'][c]) <= 2 for c in range(3))
                   for a, b in zip(shell['probes'], observed['probes']))
        icons.append({'id': entry['id'], 'shell': shell, 'native': observed, 'same': same,
                      'accepted': shell['accepted'] and observed['accepted'] and same})
    return {'accepted': len(icons) == 2 and all(row['accepted'] for row in icons),
            'canonicalTolerance': 12, 'shellNativeTolerance': 2, 'icons': icons}


def verify_extension_presentation(extension, parent, image, load_image, presentation_files):
    exact = lambda left, right: json.dumps(left, sort_keys=True) == json.dumps(right, sort_keys=True)
    ledgers = extension.get('presentationReadiness')
    need(type(ledgers) is list and len(ledgers) == 3 and callable(load_image)
         and type(presentation_files) is list and len(presentation_files) <= 120 and all(type(name) is str for name in presentation_files),
         'three bounded extension presentation ledgers and complete attempt inventory required')
    captures = [*extension['captures'], extension['pinCapture']]
    need(type(parent.get('screenshots')) is list
         and [row.get('name') for row in parent['screenshots'] if row.get('name', '').startswith('mouse-664-extensions-')]
         == [row['name'] for row in captures], 'raw extension attempts were registered as accepted screenshots')
    first_input = extension['inputs'][0]
    names = set()
    for index, (proof, accepted) in enumerate(zip(ledgers, captures)):
        pinned = index == 2
        theme = ('dark', 'light', 'pinned')[index]
        expected_name = 'mouse-664-extensions-' + theme + '.png'
        need(type(proof) is dict and type(proof.get('schema')) is int and proof['schema'] == 1 and proof.get('passed') is True
             and proof.get('scope') == 'installed-extension-presentation'
             and proof.get('source') == 'current shell readback and original native client capture'
             and proof.get('name') == accepted.get('name') == expected_name and exact(proof.get('acceptedCapture'), accepted)
             and proof.get('timeoutMs') == 4000 and type(proof.get('maxFrames')) is int and proof['maxFrames'] == 20
             and all(key not in proof for key in ('error', 'cleanup', 'acquisitionFinishedAt')),
             'extension presentation scope or accepted capture differs')
        start, end = proof.get('startedAt'), proof.get('completedAt')
        need(finite(start) and finite(end) and 0 <= start < end < start+4000
             and finite(proof.get('finishedAt')) and proof['finishedAt'] >= end
             and type(proof.get('startedWallAt')) is int and type(proof.get('completedWallAt')) is int
             and first_input['at'] <= proof['startedWallAt'] <= proof['completedWallAt'], 'extension presentation exceeded or lost its actual time bound')
        owner, dom = proof.get('owner', {}), proof.get('initial', {})
        need(type(owner.get('pid')) is int and owner['pid'] == parent['pid'] and type(owner.get('webContentsId')) is int
             and owner['webContentsId'] == first_input.get('webContentsId')
             and all(exact(owner.get(key), accepted.get(key)) for key in ('pid', 'hwnd', 'bounds', 'contentBounds', 'shellZoom')),
             'extension presentation lost its actual native window owner')
        need(type(dom.get('schema')) is int and dom['schema'] == 1 and type(dom.get('webContentsId')) is int and dom['webContentsId'] == owner['webContentsId']
             and finite(dom.get('timeOrigin')) and dom['timeOrigin'] > 0 and type(dom.get('url')) is str and dom['url'].startswith('file:')
             and dom.get('visibility') == 'visible' and dom.get('private') == 'false' and dom.get('pinned') is pinned and dom.get('open') is (not pinned)
             and dom.get('theme') == ('light' if pinned else theme), 'extension presentation belongs to another renderer document or scene')
        viewport = dom.get('viewport', {})
        need(set(viewport) == {'width', 'height'} and all(finite(n) and 0 < n <= 8192 for n in viewport.values()), 'bounded extension viewport required')
        original = [extension['pin']['pin'], extension['defaultGoogle']['pin']['pin']] if pinned else [extension['cards'][index]['row'], extension['defaultGoogle']['cards'][index]['row']]
        entries = dom.get('entries')
        need(type(entries) is list and len(entries) == 2 and exact([{key: row.get(key) for key in ('id', 'rect', 'image')} for row in entries],
             [{key: row.get(key) for key in ('id', 'rect', 'image')} for row in original]), 'extension presentation differs from its original decoded card/pin')
        for row in entries:
            styles = row.get('styles')
            need(type(styles) is list and 1 <= len(styles) <= 16 and all(type(style) is dict and set(style) == {'tag', 'id', 'display', 'visibility', 'opacity', 'filter', 'mixBlendMode'}
                 and all(type(value) is str and len(value) <= 256 for value in style.values()) for style in styles), 'extension presentation lacks bounded actual computed styles')
        attempts, observations, operations, readiness = proof.get('attempts'), proof.get('observations'), proof.get('operations'), proof.get('readiness', {})
        need(type(attempts) is list and 1 <= len(attempts) <= 20 and type(proof.get('selectedSequence')) is int and proof['selectedSequence'] == len(attempts)
             and type(observations) is list and len(observations) == 3*len(attempts)
             and type(operations) is list and len(operations) == 5*len(attempts)
             and readiness.get('source') == 'current static shell readback matched to native display pixels'
             and type(readiness.get('maxFrames')) is int and readiness['maxFrames'] == 20 and finite(proof.get('acquisitionTimeoutMs')) and 0 < proof['acquisitionTimeoutMs'] <= 4000
             and readiness.get('timeoutMs') == proof['acquisitionTimeoutMs'] and finite(readiness.get('elapsedMs')) and 0 <= readiness['elapsedMs'] < readiness['timeoutMs']
             and type(readiness.get('attempts')) is list and len(readiness['attempts']) == len(attempts), 'extension acquisition ledger is incomplete or unbounded')
        previous = start
        for sequence, attempt in enumerate(attempts, 1):
            need(type(attempt.get('sequence')) is int and attempt['sequence'] == sequence, 'extension attempts were selected or reordered')
            states = observations[(sequence-1)*3:sequence*3]
            times = [attempt.get(key) for key in ('shellStartedAt', 'shellCompletedAt', 'nativeStartedAt', 'nativeCompletedAt', 'selectedAt')]
            need(all(finite(value) for value in times) and finite(attempt.get('shellRequestedAt'))
                 and times[0] <= attempt['shellRequestedAt'] <= times[1], 'extension attempt timing missing')
            for state, phase in zip(states, ('before-shell', 'before-native', 'after-native')):
                need(state.get('sequence') == sequence and type(state.get('sequence')) is int and state.get('phase') == phase
                     and exact(state.get('owner'), owner) and exact(state.get('dom'), dom)
                     and finite(state.get('at')) and finite(state.get('completedAt')) and state['at'] <= state['completedAt'], 'extension scene changed around a readback')
            need(previous <= states[0]['at'] <= states[0]['completedAt'] <= times[0] <= times[1] <= states[1]['at'] <= states[1]['completedAt']
                 <= times[2] <= times[3] <= states[2]['at'] <= states[2]['completedAt'] <= times[4] <= end, 'extension readback/native observation order differs')
            for operation, phase, low, high in zip(operations[(sequence-1)*5:sequence*5],
                    ('before-shell', 'shell', 'before-native', 'native', 'after-native'),
                    (states[0]['at'], attempt['shellRequestedAt'], states[1]['at'], times[3], states[2]['at']),
                    (states[0]['completedAt'], times[1], states[1]['completedAt'], times[3], states[2]['completedAt'])):
                need(type(operation.get('sequence')) is int and operation['sequence'] == sequence and operation.get('phase') == phase
                     and operation.get('state') == 'completed' and 'error' not in operation
                     and finite(operation.get('startedAt')) and finite(operation.get('completedAt'))
                     and previous <= operation['startedAt'] <= low <= high <= operation['completedAt'] <= times[4],
                     'extension operation was unfinished, late, failed or reordered')
                previous = operation['completedAt']
            previous = times[4]
            native, shell = attempt.get('native', {}), attempt.get('shell', {})
            prefix = expected_name[:-4] + '-attempt-' + str(sequence).zfill(2)
            need(native.get('name') == attempt.get('nativeName') == prefix+'.png' and shell.get('name') == attempt.get('shellName') == prefix+'-shell.png'
                 and shell.get('source') == 'installed shell WebContents.capturePage'
                 and native.get('source') == common.WINDOW_CAPTURE_SOURCE and native.get('permissionRequested') is False
                 and all(exact(native.get(key), owner.get(key)) for key in ('pid', 'hwnd', 'bounds', 'contentBounds', 'shellZoom')),
                 'extension attempt pixels are not bound to the original native backend and owner')
            need(native['name'] not in names and shell['name'] not in names, 'duplicate extension attempt file')
            names.update((native['name'], shell['name']))
            native_bitmap = load_image(native)
            need(native_bitmap['width'] >= 800 and native_bitmap['height'] >= 600 and exact(native['bounds'], native['contentBounds']),
                 'extension native client geometry or minimum size differs')
            common.verify_window_capture(native.get('nativeCapture'), pid=parent['pid'], hwnd=owner['hwnd'], content=rect(native['contentBounds']),
                                         width=native_bitmap['width'], height=native_bitmap['height'], timeout_ms=3500)
            match = extension_frame_match(load_image(shell), native_bitmap, native, dom)
            need(exact(attempt.get('match'), match) and match['accepted'] is (sequence == len(attempts)), 'extension refused frames were hidden or accepted without current icon pixels')
            notice = readiness['attempts'][sequence-1]
            need(notice.get('sequence') == sequence and type(notice.get('sequence')) is int and finite(notice.get('elapsedMs')) and 0 <= notice['elapsedMs'] <= readiness['elapsedMs']
                 and exact({key: value for key, value in notice.items() if key not in ('sequence', 'elapsedMs')}, match), 'extension readiness selector differs from original pixels')
        need(exact({**attempts[-1]['native'], 'name': expected_name}, accepted), 'accepted extension capture is not the exact final raw attempt')
        image(accepted)
    need(len(presentation_files) == len(names) and set(presentation_files) == names, 'extension raw attempt inventory was omitted or selected')


def verify_extensions(extension, parent, image, load_image=None, presentation_files=None):
    need(type(extension) is dict and extension.get('passed') is True and extension.get('fixtureOnly') is False and extension.get('unpackedFixture') is True
         and extension.get('chromeWebStoreVerified') is False and extension.get('physicalUserDeviceVerified') is False
         and extension.get('version') == parent['version'] and extension.get('pid') == parent['pid'], 'owned installed extension scenario missing')
    need(re.fullmatch(r'[a-f0-9-]{36}', extension.get('id', '')) and extension.get('removed') is True, 'extension registry lifecycle missing')
    validate_extension_workspace(extension)
    need([row.get('kind') for row in extension.get('dialogs', [])] == ['folder', 'consent']
         and all(row.get('fixtureResponse') is True for row in extension['dialogs']), 'fixture install consent must stay explicitly labeled')
    need(extension['dialogs'][1].get('response') == 1, 'fixture extension was not authorized')
    need(len(extension.get('inputs', [])) >= 12 and all(row in parent['nativeInputs'] for row in extension['inputs']), 'extension native actions are not bound to common ledger')
    need([row.get('theme') for row in extension.get('cards', [])] == ['dark', 'light'] and len(extension.get('captures', [])) == 2, 'extension cards in both themes missing')
    files = {row.get('name'): row for row in extension.get('fixtureFiles', [])}
    need(set(files) == {'manifest.json', 'icon.png', 'panel.html', 'panel.js'}, 'owned extension fixture inventory differs')
    name = 'Mouse 664 — owned extension icon and page'
    def icon(record, capture, minimum):
        need(record and record.get('complete') is True and record.get('width') == record.get('height') == 32
             and record['rect']['width'] >= minimum and record['rect']['height'] >= minimum, 'extension icon did not decode/render at a usable size')
        source = record.get('src', '')
        need(source.startswith('data:image/png;base64,') and len(source) < 128000, 'extension icon is not bounded native PNG data')
        raw = base64.b64decode(source.split(',', 1)[1], validate=True)
        need(len(raw) == files['icon.png']['bytes'] and hashlib.sha256(raw).hexdigest() == files['icon.png']['sha256'], 'extension UI icon differs from installed fixture PNG')
        canonical, actual = pixels.decode_png(raw), image(capture)
        need(canonical['width'] == canonical['height'] == 32, 'fixture icon dimensions differ')
        area = map_css(actual, capture, record['rect'])
        for u, v in ((.22, .25), (.5, .5), (.78, .75)):
            a = sample(actual, area['x']+int(area['width']*u), area['y']+int(area['height']*v))
            b = sample(canonical, int(32*u), int(32*v))
            need(a[3] >= 250 and all(abs(a[c]-b[c]) <= 12 for c in range(3)), 'installed extension icon pixels absent/inverted in native screenshot')
    for card, capture in zip(extension['cards'], extension['captures']):
        row = card.get('row', {})
        need(card.get('open') is True and row.get('name', {}).get('text') == name and row['name']['rect']['width'] >= 100
             and row['name']['rect']['height'] >= 12 and row['actions']['y'] >= row['heading']['y']+row['heading']['height']-1,
             'extension identity collapsed below action controls')
        outer = rect(row['rect'])
        need(len(row.get('controls', [])) >= 4, 'extension manager actions missing')
        for control in row['controls']:
            box = rect(control['rect'])
            need(box['height'] >= 28 and box['x'] >= outer['x']-1 and box['y'] >= outer['y']-1
                 and box['x']+box['width'] <= outer['x']+outer['width']+1 and box['y']+box['height'] <= outer['y']+outer['height']+1,
                 'extension action escaped its card')
        icon(row.get('image'), capture, 24)
    pinned = extension.get('pin', {}).get('pin', {})
    need(pinned.get('title') == name, 'pinned extension identity missing')
    icon(pinned.get('image'), extension.get('pinCapture'), 16)
    need(extension.get('disabled', {}).get('pin') is None and extension['disabled'].get('row', {}).get('state') == 'disabled', 'disabled extension kept active toolbar icon')
    for key in ('firstPage', 'secondPage'):
        page = extension.get(key, {})
        need(page.get('clicks') == 1 and page.get('trusted') is True and finite(page.get('timeOrigin'))
             and re.fullmatch(r'chrome-extension://[a-p]{32}/panel\.html', page.get('url', '')), 'real installed extension action page did not execute trusted input')
    need(extension['firstPage']['timeOrigin'] != extension['secondPage']['timeOrigin'], 'reenabled extension did not open a fresh real page')
    need(sum(row.get('selector') == '#owned-extension-action' for row in parent['nativeInputs']) == 2, 'extension page clicks missing')
    row_selector = '.mouse-extension-row[data-id="'+extension['id']+'"] [data-action="'
    actions = [item.get('selector') for item in extension['inputs'] if item.get('selector','').startswith(row_selector)]
    need(actions[-2:] == [row_selector+'more"]', row_selector+'remove"]'], 'unpacked extension must be removed via its own menu')
    google = verify_default_google(extension.get('defaultGoogle'), extension, parent, image)
    verify_extension_presentation(extension, parent, image, load_image, presentation_files)
    return {'installedFixture': True, 'iconThemes': 2, 'pinnedIcon': True, 'nativeActions': len(extension['inputs']),
            'realPageExecutions': 2, 'removed': True, 'chromeWebStoreVerified': False, 'packagedGoogleTranslate': google}
