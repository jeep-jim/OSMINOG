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
import json
import math
from pathlib import Path
import re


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
    extensions = verify_extensions(value.get('extensions64'), value, image)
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


def verify_extensions(extension, parent, image):
    need(type(extension) is dict and extension.get('passed') is True and extension.get('fixtureOnly') is True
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
    return {'installedFixture': True, 'iconThemes': 2, 'pinnedIcon': True, 'nativeActions': len(extension['inputs']),
            'realPageExecutions': 2, 'removed': True, 'chromeWebStoreVerified': False}
