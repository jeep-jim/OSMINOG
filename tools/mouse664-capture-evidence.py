#!/usr/bin/env python3
"""Independent readers for Mac64 capture UI; no pass-flag-only acceptance.

Native evidence belongs to the already verified notebook WRITE process, whose
source/execution/package/ASAR bindings remain the caller's mandatory gate.
This reader independently checks input delivery, geometry, annotation edits,
pixel sampling, PNG payload/CRC/pixels, and the screenshot pixel-lens center.
"""
from __future__ import annotations
from collections import Counter
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import re


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


pixels = load('mouse664_capture_pixels', 'mouse660-avatar-pixels.py')
NATIVE_IMAGES = ['tools64-capture-inline-moved.png', 'tools64-capture-eyedropper.png',
                 'tools64-capture-fragment-lens.png', 'tools64-capture-copy-confirmed.png']
RENDERER_IMAGES = ['capture64-dark-inline.png', 'capture64-dark-eyedropper.png',
                   'capture64-dark-fragment.png', 'capture64-dark-copy.png', 'capture64-light-palette.png']
RENDERER_CASES = ['compact-full-window', 'inline-edit-and-move', 'cancel-preserves-text-and-visible-size',
                  'original-pixel-eyedropper-and-favorites', 'crop-loupe-and-exact-bounds',
                  'whole-copy-without-crop-excludes-overlays', 'no-success-on-cancel', 'no-success-on-error',
                  'closed-editor-ignores-late-copy-success', 'favorites-reload-and-light-theme',
                  'other-platform-retains-text-workflow']


def need(value, message):
    if not value:
        raise ValueError('Mouse64 capture: ' + message)


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def read(file, *, max_bytes=8 * 1024**2):
    file = Path(file)
    need(file.is_file() and not file.is_symlink() and file.stat().st_size <= max_bytes, 'bounded regular JSON required')
    return json.loads(file.read_text())


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def near(a, b, tolerance=.02):
    return finite(a) and finite(b) and abs(a - b) <= tolerance


def rectangle(value):
    return type(value) is dict and all(finite(value.get(key)) for key in ('x', 'y', 'width', 'height')) and value['width'] > 0 and value['height'] > 0


def bgra_hash(decoded):
    rgba = decoded['data']
    bgra = bytearray(rgba)
    bgra[0::4], bgra[2::4] = rgba[2::4], rgba[0::4]
    return digest(bgra)


def rgba_at(decoded, x, y):
    need(type(x) is int and type(y) is int and 0 <= x < decoded['width'] and 0 <= y < decoded['height'], 'pixel point outside bitmap')
    index = (y * decoded['width'] + x) * 4
    return list(decoded['data'][index:index + 4])


def png(directory, proof, expected_name, source):
    need(type(proof) is dict and proof.get('name') == expected_name and proof.get('source') == source, 'PNG source/name differs')
    file = Path(directory) / expected_name
    need(file.is_file() and not file.is_symlink(), 'regular PNG required')
    raw = file.read_bytes()
    need(len(raw) == proof.get('size') and digest(raw) == proof.get('sha256'), 'PNG size/hash differs: ' + expected_name)
    image = pixels.decode_png(raw)
    need((image['width'], image['height']) == (proof.get('width'), proof.get('height')), 'PNG dimensions differ')
    return image


def trusted(events, kind, target=None):
    return any(e.get('type') == kind and e.get('trusted') is True and e.get('matches') is True
               and (target is None or e.get('target') == target) for e in events)


def one_text(state, expected):
    ops = state.get('ops', [])
    need(len(ops) == 1 and ops[0].get('tool') == 'text' and ops[0].get('inline') is True and ops[0].get('text') == expected, 'inline annotation differs')
    op = ops[0]
    need(len(op.get('points', [])) == 1 and all(finite(op['points'][0].get(k)) for k in ('x', 'y'))
         and op.get('font') == 24 and re.fullmatch(r'#[0-9a-f]{6}', op.get('color', '')), 'annotation location/style differs')
    need(state.get('tool') == 'text' and state.get('selected') == 0 and state.get('text') is None, 'text cannot move immediately after editing')
    return op


def validate_states(proof, native=True):
    created = one_text(proof['created'], 'Mouse 64')
    nudged = one_text(proof['nudged'], 'Mouse 64')
    edited = one_text(proof['edited'], 'Mouse 64 edited')
    moved = one_text(proof['moved'], 'Mouse 64 edited')
    need(nudged == {**created, 'points': [{'x': created['points'][0]['x'] + 1, 'y': created['points'][0]['y']}]}, 'arrow nudge changed another property')
    need(edited == {**nudged, 'text': 'Mouse 64 edited'}, 're-edit replaced or lost the annotation')
    need(moved == {**edited, 'points': moved['points']} and moved['points'][0]['x'] > edited['points'][0]['x']
         and moved['points'][0]['y'] > edited['points'][0]['y'], 'drag changed text/style or did not move it')
    if native:
        need(proof['created'].get('focused') == 'capture-canvas', 'keyboard focus was not returned after Enter')
    return created, nudged, edited, moved


def validate_inputs(proof):
    pid = proof['pid']
    required = Counter({'[data-tool=text]': 1, '#capture-undo': 1, '#capture-redo': 1,
                        '#capture-eyedropper': 1, '[data-tool=select]': 1, '#capture-copy': 1, '#capture-all': 1})
    inputs = proof.get('nativeInputs', [])
    counts = Counter(row.get('selector') for row in inputs)
    need(len(inputs) <= 25 and all(counts[key] >= count for key, count in required.items()), 'required capture native clicks missing')
    for row in inputs:
        need(row.get('source') == 'CGEvent' and row.get('pid') == pid and row.get('posted') is True
             and trusted(row.get('events', []), 'click'), 'native toolbar click not delivered')
    keys = proof.get('keys', [])
    need([row.get('name') for row in keys] == ['PASTE', 'ENTER', 'RIGHT', 'PASTE', 'ENTER'], 'native text key sequence differs')
    for row in keys:
        kind = 'input' if row['name'] == 'PASTE' else 'keydown'
        target = 'capture-canvas' if row['name'] == 'RIGHT' else 'capture-inline-text'
        need(row.get('source') == 'CGEvent' and row.get('pid') == pid and row.get('posted') is True
             and row.get('selector') == '#' + target and trusted(row.get('events', []), kind, target), 'native text key not delivered')
        if row['name'] != 'PASTE':
            key = {'ENTER': 'Enter', 'RIGHT': 'ArrowRight'}[row['name']]
            need(any(e.get('type') == 'keydown' and e.get('key') == key and e.get('trusted') is True and e.get('matches') is True for e in row['events']), 'wrong key delivered')
    need(keys[0]['after'].get('text', {}).get('value') == 'Mouse 64'
         and keys[3]['after'].get('text', {}).get('value') == 'Mouse 64 edited', 'pasted inline text differs')
    need(keys[1]['after']['ops'] == proof['created']['ops'] and keys[2]['after']['ops'] == proof['nudged']['ops']
         and keys[4]['after']['ops'] == proof['edited']['ops'], 'key/action snapshots disagree')
    select = proof.get('selectAll', {})
    need(select.get('source') == 'CGEvent' and select.get('posted') is True and select.get('pid') == pid
         and select.get('selection') == {'focused': True, 'start': 0, 'end': 8, 'length': 8}
         and any(e.get('type') == 'keyDown' and e.get('code') == 'KeyA' and e.get('meta') is True
                 and all(e.get(k) is False for k in ('control', 'alt', 'shift')) for e in select.get('nativeEvents', [])), 'native select-all missing')
    points = proof.get('points', [])
    need(len(points) == 5 and [r.get('posted') for r in points] == [True, True, None, True, None], 'native canvas point sequence differs')
    for row in points:
        need(row.get('source') == 'CGEvent' and row.get('pid') == pid
             and row.get('pointer') == {'warpResult': 0, 'postAccess': True}, 'native pointer post refused')
        kind = 'pointerdown' if row['posted'] else 'pointermove'
        need(trusted(row.get('events', []), kind, 'capture-canvas'), 'native canvas pointer delivery absent')
        need(rectangle(row.get('content')) and finite(row.get('zoom')) and .25 <= row['zoom'] <= 5, 'native point mapping missing')
        for axis in ('x', 'y'):
            need(abs(row['screen'][axis] - (row['content'][axis] + row['client'][axis] * row['zoom'])) <= .5, 'canvas/native coordinate mismatch')
    gestures = proof.get('gestures', [])
    need(len(gestures) == 1, 'native text drag missing')
    row = gestures[0]
    need(row.get('source') == 'CGEvent' and row.get('pid') == pid and rectangle(row.get('canvas')) and row.get('bitmap') == {'width': 1600, 'height': 1000}, 'drag binding differs')
    need([p.get('phase') for p in row.get('posts', [])] == [0, 1, 1, 1, 1, 1, 1, 2]
         and all(p.get('posted') is True for p in row['posts']), 'incomplete native text drag posts')
    events = row.get('events', [])
    need(trusted(events, 'pointerdown', 'capture-canvas') and trusted(events, 'pointermove', 'capture-canvas') and trusted(events, 'pointerup', 'capture-canvas'), 'text drag was not delivered')
    down = next(e for e in events if e['type'] == 'pointerdown' and e.get('matches'))
    up = next(e for e in reversed(events) if e['type'] == 'pointerup' and e.get('matches'))
    need(down.get('pointerId') == up.get('pointerId'), 'text drag pointer changed')
    a, b = proof['edited']['ops'][0]['points'][0], proof['moved']['ops'][0]['points'][0]
    need(near(b['x'] - a['x'], (up['x'] - down['x']) * 1600 / row['canvas']['width'])
         and near(b['y'] - a['y'], (up['y'] - down['y']) * 1000 / row['canvas']['height']), 'annotation does not follow actual drag delta')


def verify_native(directory, notebook):
    directory = Path(directory)
    # This shared ledger includes the retained notebook/native-input scenarios;
    # use its existing inventory bound. Capture's own ledger stays at 8 MiB.
    need(type(notebook) is dict and notebook == read(directory / 'notebook-write.json', max_bytes=32 * 1024**2) and notebook.get('mode') == 'write'
         and notebook.get('version') == '6.0.64' and notebook.get('passed') is True
         and notebook.get('platform') == 'darwin' and notebook.get('arch') == 'arm64'
         and notebook.get('packaged') is True and notebook.get('actualInstalled') is True, 'verified installed notebook WRITE binding required')
    for key in ('source', 'execution', 'package', 'installed'):
        need(type(notebook.get(key)) is dict and notebook[key], 'missing notebook ' + key + ' binding')
    proof = read(directory / 'tools64-capture.json')
    need(proof.get('schema') == 1 and proof.get('version') == '6.0.64' and proof.get('actualInstalled') is True
         and proof.get('fixtureOnly') is True and proof.get('physicalUserDeviceVerified') is False and proof.get('passed') is True
         and type(proof.get('pid')) is int and proof['pid'] > 0 and proof['pid'] == notebook.get('pid'), 'capture does not belong to installed notebook process')
    validate_states(proof)
    validate_inputs(proof)
    before, after = proof['before'], proof['after']
    need(before.get('open') is True and before.get('mac') == 'true' and before.get('width') == 1600 and before.get('height') == 1000
         and before.get('ops') == [] and before.get('footer') == 'none', 'initial editor geometry/state differs')
    for key in ('dialog', 'canvas', 'header', 'stage'):
        need(rectangle(before.get(key)), 'missing editor rectangle')
    need(near(before['dialog']['x'], 0, 1) and near(before['dialog']['y'], 0, 1)
         and near(before['dialog']['width'], before['viewport']['width'], 1) and near(before['dialog']['height'], before['viewport']['height'], 1)
         and before['header']['height'] <= 80 and near(before['stage']['y'], before['header']['y'] + before['header']['height'], 1)
         and near(before['stage']['y'] + before['stage']['height'], before['viewport']['height'], 1)
         and near(before['canvas']['width'] / before['canvas']['height'], 1.6, .002), 'canvas lost viewport space or original ratio')
    need(after.get('ops') == [] and after.get('width') == 1600 and after.get('height') == 1000 and after.get('tool') == 'arrow', 'retained archive scenario was not restored')
    original = pixels.decode_png((directory / 'owned-archive-source.png').read_bytes())
    need((original['width'], original['height']) == (1600, 1000), 'wrong owned source bitmap')
    eye = proof['eyedropper']
    rgb = rgba_at(original, eye.get('x'), eye.get('y'))[:3]
    color = '#' + ''.join(f'{value:02x}' for value in rgb)
    need(eye.get('color') == eye.get('expected') == proof.get('chosenColor') == color and eye.get('rgb') == rgb
         and eye.get('smoothing') is False, 'eyedropper did not read original RGB')
    need(rectangle(eye.get('lensCanvas')), 'magnifier paint geometry missing')
    favorites = proof.get('favorites', [])
    need(8 <= len(favorites) <= 12 and len(set(favorites)) == len(favorites) and color in favorites
         and all(re.fullmatch(r'#[0-9a-f]{6}', item) for item in favorites), 'favorite colors missing or invalid')
    crop = proof.get('cropLens', {})
    need(crop.get('hidden') is False and crop.get('color') == '#' + ''.join(f'{v:02x}' for v in rgba_at(original, crop.get('x'), crop.get('y'))[:3]), 'crop lens not sampling original pixels')
    feedback = proof.get('feedback', {})
    need(feedback.get('text') == 'OK · Скопировано' and feedback.get('icon', 0) >= 70
         and near(feedback.get('x'), before['stage']['x'] + before['stage']['width'] / 2, 1)
         and near(feedback.get('y'), before['stage']['y'] + before['stage']['height'] / 2, 1), 'large centered export confirmation missing')
    screenshots = proof.get('screenshots', [])
    need([row.get('name') for row in screenshots] == NATIVE_IMAGES, 'complete native screenshot set required')
    images = {name: png(directory, row, name, 'installed shell WebContents.capturePage') for name, row in zip(NATIVE_IMAGES, screenshots)}
    eye_image = images['tools64-capture-eyedropper.png']
    box = eye['lensCanvas']
    px = math.floor((box['x'] + box['width'] / 2) * eye_image['width'] / before['viewport']['width'])
    py = math.floor((box['y'] + box['height'] / 2) * eye_image['height'] / before['viewport']['height'])
    painted = rgba_at(eye_image, px, py)
    need(painted[:3] == rgb and painted[3] == 255, 'native magnifier center pixels differ from sampled RGB')
    files = proof.get('files', [])
    need(len(files) == 1, 'actual copied PNG required')
    copied = png(directory, files[0], 'tools64-capture-copied.png', 'Electron clipboard.read after actual native Copy')
    need(copied['data'] == original['data'] and files[0].get('pixelsSha256') == bgra_hash(copied)
         and proof.get('copyMatchesOriginal') is True, 'clipboard contains overlays, rescaled or different pixels')
    return {'schema': 1, 'passed': True, 'pid': proof['pid'], 'source': notebook['source'], 'execution': notebook['execution'],
            'package': notebook['package'], 'installed': notebook['installed'], 'proofSha256': digest((directory / 'tools64-capture.json').read_bytes()),
            'copiedSha256': files[0]['sha256'], 'magnifierRGB': rgb, 'nativeClicks': len(proof['nativeInputs']), 'nativeKeys': len(proof['keys']),
            'screenshots': [{key: row[key] for key in ('name', 'size', 'sha256', 'width', 'height')} for row in screenshots]}


def verify_renderer(directory, renderer_platform='darwin'):
    directory = Path(directory)
    proof = read(directory / 'summary.json')
    need(renderer_platform in ('darwin', 'win32') and proof.get('rendererPlatform', 'darwin') == renderer_platform
         and proof.get('actualNative', False) is False and proof.get('actualInstalledWindows', False) is False, 'capture renderer platform differs')
    need(proof.get('schema') == 'mouse64-capture-renderer/v1' and proof.get('passed') is True
         and proof.get('actualInstalledMac') is False and proof.get('chromiumSandbox') is True and proof.get('errors') == [], 'capture renderer identity/errors differ')
    need(proof.get('fixtureBoundaries') == ['capture image acquisition', 'clipboard/save/confirmation IPC'], 'renderer native boundary must remain explicit')
    reports = proof.get('reports', [])
    need([row.get('name') for row in reports] == RENDERER_CASES, 'all capture renderer scenarios required')
    cases = {row['name']: row for row in reports}
    geometry = cases['compact-full-window']['geometry']
    need(geometry.get('dialog') == {'x': 0, 'y': 0, 'w': 1100, 'h': 800} and geometry.get('footer') == 'none'
         and geometry.get('topText') == 'none' and geometry['header']['h'] <= 80
         and geometry['header']['bottom'] == geometry['stage']['y'] and geometry['stage']['bottom'] == 800, 'renderer canvas space differs')
    validate_states(cases['inline-edit-and-move'], native=False)
    eyedropper = cases['original-pixel-eyedropper-and-favorites']
    need(eyedropper['lens'].get('hidden') is False and eyedropper['lens'].get('color') == '#f4ca61'
         and eyedropper['lens'].get('smoothing') is False and '#123abc' in eyedropper['colors'], 'renderer original-color/favorite fixture failed')
    crop = cases['crop-loupe-and-exact-bounds']['crop']
    cropped = cases['crop-loupe-and-exact-bounds']['cropped']
    need(crop.get('hidden') is False and crop.get('color') == '#234567'
         and type(cropped.get('width')) is int and type(cropped.get('height')) is int
         and abs(cropped['width'] - 550) <= 1 and abs(cropped['height'] - 450) <= 1
         and crop.get('size', '').startswith(str(cropped['width']) + ' × ' + str(cropped['height'])), 'crop lens fixture missing')
    success = cases['whole-copy-without-crop-excludes-overlays']['success']
    need(success.get('text') == 'OK · Скопировано' and success.get('icon', 0) >= 70, 'large copy confirmation missing')
    need(cases['no-success-on-cancel']['status'] == 'Сохранение отменено' and cases['no-success-on-error']['status'] == 'Owned save failure'
         and cases['no-success-on-cancel'].get('feedback') is None and cases['no-success-on-error'].get('feedback') is None
         and cases['closed-editor-ignores-late-copy-success'].get('open') is False
         and cases['closed-editor-ignores-late-copy-success'].get('feedback') is None, 'cancel/error/closed outcomes differ')
    cancel = cases['cancel-preserves-text-and-visible-size']
    need(cancel.get('width') == 7 and cancel.get('markerWidth') == 28
         and cancel['canceledText'].get('ops') == cancel.get('unchanged') == cases['inline-edit-and-move']['moved']['ops']
         and cancel['canceledText'].get('text') is None, 'cancel lost text or numeric sizes differ')
    need(cases['other-platform-retains-text-workflow'] == {'name': 'other-platform-retains-text-workflow', 'platform': 'linux', 'topTextVisible': True, 'inlineCount': 0, 'mac': None}, 'other-platform capture UI changed')
    events = proof.get('events', [])
    need(10 < len(events) <= 500 and all(e.get('trusted') is True for e in events)
         and sum(e.get('target') == 'capture-inline-text' and e.get('type') == 'input' for e in events) >= 3
         and any(e.get('type') == 'keydown' and e.get('key') == 'ArrowRight' and e.get('target') == 'capture-canvas' for e in events), 'real Chromium text/move input missing')
    files = proof.get('files', [])
    need(len(files) == 1, 'renderer copied PNG payload required')
    copied = png(directory, files[0], 'capture64-copied.png', 'owned capture IPC PNG payload')
    need((copied['width'], copied['height']) == (1200, 800) and cases['whole-copy-without-crop-excludes-overlays']['pngSha256'] == files[0]['sha256'], 'renderer copied bitmap differs')
    for y in range(800):
        for x in range(1200):
            expected = [34, 153, 102, 255] if y >= 650 else [244, 202, 97, 255] if 800 <= x < 1100 and 100 <= y < 400 else [35, 69, 103, 255]
            need(rgba_at(copied, x, y) == expected, 'renderer copy included overlays, scaling or different pixels')
    need('#123abc' in cases['favorites-reload-and-light-theme']['restored'], 'favorites did not survive reload')
    need(type(proof.get('source')) is dict and re.fullmatch(r'[a-f0-9]{40}', proof['source'].get('sha', ''))
         and all(str(proof['source'].get(k, '')).isdigit() for k in ('runId', 'attempt')), 'renderer source run/attempt binding missing')
    names = ['desktop/mouse/capture.js', 'desktop/mouse/capture-core.js', 'desktop/mouse/capture-editor.css',
             'desktop/mouse/activity-feedback.js', 'tools/mouse664-capture-ui-check.cjs']
    need(set(proof.get('sourceFiles', {})) == set(names) and all(re.fullmatch(r'[a-f0-9]{64}', h) for h in proof['sourceFiles'].values()), 'renderer source hashes missing')
    screenshots = proof.get('screenshots', [])
    need([row.get('name') for row in screenshots] == RENDERER_IMAGES, 'complete capture renderer screenshot set required')
    for row, name in zip(screenshots, RENDERER_IMAGES):
        image = png(directory, row, name, 'Chromium component fixture screenshot')
        need((image['width'], image['height']) == (1100, 800), 'renderer viewport differs')
    return {'passed': True, 'source': proof['source'], 'sourceFiles': proof['sourceFiles'],
            'proofSha256': digest((directory / 'summary.json').read_bytes()), 'screenshots': screenshots,
            'scenarioCount': len(reports), 'actualInstalledMac': False}
