#!/usr/bin/env python3
"""Install exact Windows65 and verify native notebook/capture UI across a real restart.

All text, archive entries and image pixels are owned fixture data in a fresh
profile. The existing installed browser/Flash/upgrade suites remain separate.
"""
from __future__ import annotations
import argparse
import binascii
from collections import Counter
from datetime import datetime, timezone
import hashlib
import http.server
import importlib.util
import json
import math
import os
from pathlib import Path
import platform
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import uuid
import zlib


def module(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


support = module('mouse662_notebook_support', 'mouse665-windows-common.py')
# The complete prior bound includes13 menu files. Additional acknowledged
# keyboard cases add10 original PNGs and five input ledgers, for28 menu files.
MAX_FILES = 135
WRITE_TIMEOUT = 600
pixels = module('mouse662_notebook_png', 'mouse660-avatar-pixels.py')
need, read, write, digest, identity = support.need, support.read, support.write, support.digest, support.identity
TITLE = 'Mouse62 owned native note'
MARKDOWN = '''# Mouse 62 native notebook

**Bold fixture** and *italic fixture*.

- first owned item
- [x] completed task

> only this isolated profile

| Feature | Result |
| --- | --- |
| Notebook | saved |

needle first, then needle second.

`const local = true;`

<script>never executed</script>
'''
ARCHIVE_TEXT = 'Original owned archive text.\nThis source must remain unchanged.\n'
EDITED_ARCHIVE_TEXT = '# Separate notebook copy\n\nEdited in the installed Windows UI.\n'
EXTRA_SOURCES = ['desktop/mouse-665-windows-notebook-smoke.cjs', 'desktop/mouse-665-windows-input-smoke.cjs', 'desktop/mouse-notebook.cjs',
                 'desktop/mouse-665-windows-capture-preservation-smoke.cjs', 'desktop/mouse-665-windows-capture-preservation.test.cjs',
                 'desktop/mouse-665-windows-native-menu-capture-smoke.cjs', 'desktop/mouse-665-windows-native-menu-capture.test.cjs',
                 'desktop/mouse-665-windows-capture-input.cjs', 'desktop/mouse-665-windows-capture-input.test.cjs',
                 'desktop/mouse-windows-capture-priority.cjs', 'desktop/mouse-windows-capture-priority.test.cjs',
                 'desktop/mouse-665-windows-room-capacity-smoke.cjs', 'desktop/mouse-665-windows-room-capacity.test.cjs',
                 'desktop/mouse-665-windows-window-capture.cjs', 'desktop/mouse-665-windows-input.cjs', 'desktop/mouse-windows-input.cjs',
                 'desktop/mouse-shell.cjs', 'desktop/mouse-global-capture.cjs', 'desktop/mouse/capture-priority.js',
                 'tools/mouse665-windows-capture-preservation-evidence.py', 'tools/test_mouse665_windows_capture_preservation.py',
                 'tools/mouse665-windows-native-menu-capture-evidence.py', 'tools/test_mouse665_windows_native_menu_capture_evidence.py',
                 'tools/mouse665-windows-menu-capture.py', 'tools/test_mouse665_windows_menu_capture.py',
                 'tools/mouse665-windows-capture-input.py', 'tools/test_mouse665_windows_capture_input.py',
                 'tools/mouse665-windows-room-capacity-evidence.py', 'tools/test_mouse665_windows_room_capacity_evidence.py',
                 'desktop/mouse-input-language.cjs', 'desktop/mouse/input-correction.js', 'desktop/mouse/input-language-ui.js', 'desktop/mouse/tone-input.css',
                 'desktop/mouse-notebook.test.cjs', 'desktop/mouse/notebook.js',
                 'desktop/mouse/notebook-core.js', 'desktop/mouse/notebook.css',
                 'desktop/mouse-local-captures.cjs', 'desktop/mouse-capture-archive.cjs',
                 'desktop/mouse/capture.js', 'desktop/mouse/capture-core.js',
                 'desktop/mouse-660-avatar-pixels.cjs', 'tools/mouse660-avatar-pixels.py',
                 'tools/mouse665-windows-notebook-evidence.py']


def source_hashes(tree):
    return {name: digest(Path(tree) / name) for name in sorted(set(support.source_paths(tree)))}


def execution_identity(binding, environment):
    execution = support.source_identity(environment.get('GITHUB_SHA'), environment.get('GITHUB_RUN_ID'), environment.get('GITHUB_RUN_ATTEMPT'))
    scope = environment.get('GITHUB_REPOSITORY'), environment.get('GITHUB_REF')
    need(scope == ('jeep-jim/OSMINOG', 'refs/heads/' + support.SOURCE_BRANCH) and execution == binding
         or scope == ('jeep-jim/OSMINOG-Releases', 'refs/heads/' + support.PUBLISHER_BRANCH),
         'only exact source or frozen publisher may run the notebook fixture')
    return execution


def image_fixture():
    width, height = 1600, 1000
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', binascii.crc32(kind + data) & 0xffffffff)
    data = bytearray()
    for y in range(height):
        data.append(0)
        for x in range(width):
            data.extend(((x // 5 + y // 13) % 256, (x // 17 + y // 3) % 256,
                         40 if (x // 80 + y // 80) % 2 else 210))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(data, 6)) + chunk(b'IEND', b''))


def bitmap_proof(raw):
    decoded = pixels.decode_png(raw)
    # The frozen JS decoder deliberately exposes BGRA, matching NativeImage.
    rgba, bgra = decoded['data'], bytearray(decoded['data'])
    bgra[0::4], bgra[2::4] = rgba[2::4], rgba[0::4]
    return {'width': decoded['width'], 'height': decoded['height'], 'pixelsSha256': hashlib.sha256(bgra).hexdigest()}


def inventory(output):
    result = []
    for file in sorted(Path(output).iterdir()):
        need(file.is_file() and not file.is_symlink(), 'flat regular notebook evidence required')
        if file.name == 'notebook-summary.json':
            continue
        need(file.stat().st_size <= 32 * 1024**2, 'bounded notebook evidence required')
        result.append(identity(file))
    need(10 <= len(result) <= MAX_FILES, 'incomplete or bloated notebook evidence')
    return result


def exact_file(output, proof, name, source):
    need(type(proof) is dict and proof.get('name') == name and proof.get('source') == source, 'notebook file source/name differs')
    actual = identity(output / name)
    need(actual == {key: proof.get(key) for key in actual}, 'notebook file bytes differ: ' + name)
    return (output / name).read_bytes()


def image_file(output, proof, name):
    raw = exact_file(output, proof, name, 'actual owned CaptureArchive file')
    actual = bitmap_proof(raw)
    need(actual == {key: proof.get(key) for key in actual} and actual['width'] == 1600 and actual['height'] == 1000,
         'archive image lost original pixels or resolution')
    need(re.fullmatch(r'[a-f0-9-]{36}', proof.get('id', '')) and proof.get('type') == 'image', 'archive image identity differs')
    return raw


def validate_inputs(value, mode, capture_preservation=None):
    inputs = value.get('nativeInputs', [])
    minimum = {'#notebook-button': 4, '#mouse-notebook [data-note-command="minimize"]': 5,
               '#mouse-notebook [data-note-view="preview"]': 2, '#mouse-notebook [data-note-view="edit"]': 1,
               '#mouse-notebook [data-note-command="copy"]': 1, '#mouse-notebook [data-note-command="find-next"]': 2,
               '#local-preview-dialog [data-preview-action="copy"]': 1,
               '#local-preview-dialog [data-preview-action="edit"]': 1,
               '#local-preview-dialog [data-preview-action="remove"]': 1,
               '#capture-dialog [data-tool="rect"]': 1, '#capture-save-copy': 1, '#capture-close': 1,
               '#history-button': 1, '[data-library="captures"]': 1, '#library-close': 1} if mode == 'write' else {
                   '#notebook-button': 1, '#mouse-notebook [data-note-command="minimize"]': 1}
    counts = Counter(row.get('selector') for row in inputs)
    need(all(counts[key] >= count for key, count in minimum.items()), 'required native notebook/capture clicks missing')
    need(all(row.get('source') == 'User32' and row.get('posted') is True and row.get('pid') == value['pid']
             and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True for event in row.get('events', []))
             for row in inputs), 'notebook click is not observed trusted native input')
    keys, gestures = value.get('keys', []), value.get('gestures', [])
    if mode == 'read':
        need(keys == gestures == value.get('dialogs', [] ) == [], 'read phase unexpectedly edits or deletes')
        return
    # The two version65 hints captures use this same writer's paste helper after the
    # four notebook edits. Bind those exact additional pairs to the separately
    # verified same-process capture proof, rather than accepting extra keys.
    proof = capture_preservation
    need(type(proof) is dict and proof.get('schema') == 'mouse65-capture-preservation-native/v1'
         and proof.get('passed') is True and proof.get('version') == '6.0.65'
         and proof.get('platform') == 'win32' and proof.get('arch') == 'x64'
         and proof.get('actualInstalled') is True and proof.get('fixtureOnly') is True
         and proof.get('physicalUserDeviceVerified') is False
         and all(proof.get(key) == value.get(key) for key in ('pid', 'source', 'execution', 'package', 'installed')),
         'same installed capture preservation proof required for notebook hints input')
    rows = proof.get('rows')
    need(type(rows) is list and all(type(row) is dict for row in rows), 'capture preservation rows required')
    hints = [row for row in rows if row.get('scene') == 'hints']
    need([(row.get('trigger'), row.get('theme'), row.get('selector')) for row in hints]
         == [('button', 'light', '#address-suggestions'), ('shortcut', 'light', '#address-suggestions')],
         'exact button/shortcut hints pair required')
    preservation = module('windows65_notebook_hints', 'mouse665-windows-capture-preservation-evidence.py')
    need(all(preservation.hints_ready(row.get('hints')) for row in hints), 'matching owned hints query and actual popup required')
    address = '.pane.active .pane-address input'
    expected = [('#mouse-notebook .notebook-title', TITLE), ('#mouse-notebook .notebook-editor', MARKDOWN),
                ('#mouse-notebook .notebook-find input', 'needle'), ('#mouse-notebook .notebook-editor', EDITED_ARCHIVE_TEXT)]
    expected += [(address, row['hints']['query']) for row in hints]
    key_counts = Counter(row.get('name') for row in keys)
    need(key_counts == {'SELECT_ALL': 6, 'PASTE': 6, 'SAVE': 2, 'FIND': 1}, 'native keyboard scenario differs')
    need([(row.get('name'), row.get('selector')) for row in keys[-4:]]
         == [('SELECT_ALL', address), ('PASTE', address)] * 2,
         'final two hints actions must be exact select-all/paste pairs')
    need([row.get('selector') for row in keys if row.get('name') == 'SELECT_ALL'] == [selector for selector, _ in expected],
         'native Select All targets differ from the six exact paste targets')
    need(all(row.get('source') == 'User32' and row.get('posted') is True and row.get('pid') == value['pid'] for row in keys),
         'keyboard input is not posted by the installed process')
    for row in keys:
        if row['name'] == 'SELECT_ALL':
            selection = row.get('selection', {})
            need(any(event.get('type') == 'keyDown' and (event.get('code') == 'KeyA' or event.get('key') in ('a', 'A')) and event.get('control') is True
                     and all(event.get(modifier) is False for modifier in ('meta', 'alt', 'shift')) for event in row.get('nativeEvents', []))
                 and selection.get('focused') is True and selection.get('start') == 0
                 and type(selection.get('length')) is int and selection['length'] >= 0 and selection.get('end') == selection['length'],
                 'native Select All was not observed at the shell and actual field')
        else:
            kind = 'input' if row['name'] == 'PASTE' else 'keydown'
            need(any(event.get('type') == kind and event.get('trusted') is True and event.get('matches') is True for event in row.get('events', [])),
                 'keyboard delivery is not observed trusted native input')
    pastes = [row for row in keys if row['name'] == 'PASTE']
    need([(row['selector'], row.get('textSha256'), row.get('bytes')) for row in pastes]
         == [(selector, hashlib.sha256(text.encode()).hexdigest(), len(text.encode())) for selector, text in expected]
         and all(any(event.get('type') == 'input' and event.get('trusted') is True and event.get('matches') is True for event in row['events']) for row in pastes),
         'fixture text did not enter through native paste')
    need([row.get('selector') for row in gestures] == ['#mouse-notebook .notebook-resize', '#mouse-notebook .notebook-header', '#capture-canvas'],
         'native move/resize/annotation gesture scenarios differ')
    for row in gestures:
        posts = row.get('posts', [])
        need(row.get('source') == 'User32' and row.get('pid') == value['pid'] and len(posts) == 10
             and [p.get('phase') for p in posts] == [0] + [1] * 8 + [2]
             and all(p.get('posted') is True and all(type(p.get(key)) in (float, int) and math.isfinite(p[key]) for key in ('x', 'y')) for p in posts)
             and all(any(event.get('type') == kind and event.get('trusted') is True and event.get('matches') is True for event in row.get('events', []))
                     for kind in ('pointerdown', 'pointermove', 'pointerup')), 'native gesture was incomplete or unobserved')
    dialogs = value.get('dialogs', [])
    need(len(dialogs) == 1, 'one owned archive confirmation required')
    dialog = dialogs[0]
    need(dialog.get('source') == 'User32' and dialog.get('posted') is True and dialog.get('pid') == value['pid']
         and dialog.get('chosen') in dialog.get('buttons', []) and dialog['chosen'].get('source') == 'User32'
         and dialog['chosen'].get('pid') == value['pid'] and dialog['chosen'].get('enabled') is True
         and dialog['chosen'].get('title') == 'Удалить локальные копии', 'actual own native deletion confirmation missing')


def require_correction_compositor(snapshot):
    need(snapshot['shell'].get('quickOverlay') is True and snapshot['native'].get('shellTop') is True,
         'correction DOM/native compositor is not ready')


def correction_composite_pixels(bitmap, before, after, expected):
    need(before == after and before['snapshot'] == expected, 'correction composite token/page/theme/geometry changed')
    snapshot, window = before['snapshot'], before['window']
    require_correction_compositor(snapshot)
    shell, guest, native = (snapshot[key] for key in ('shell', 'guest', 'native'))
    b, a, r, f = shell['rect'], shell['style']['accept']['rect'], shell['style']['reject']['rect'], shell['suggestion']['anchor']['field']
    sx, sy = bitmap['width'] / window['bounds']['width'], bitmap['height'] / window['bounds']['height']
    need(.25 <= sx <= 4 and .25 <= sy <= 4 and abs(sx-sy) <= 1/min(window['bounds']['width'], window['bounds']['height']), 'own window PNG scale differs')
    targets = [('bubble', {'x': b['x']+24, 'y': b['y']+b['height']-18}, shell['paint']),
               ('accept', {'x': a['x']+6, 'y': a['y']+a['height']/2}, shell['style']['accept']['paint']),
               ('reject', {'x': r['x']+6, 'y': r['y']+r['height']/2}, shell['style']['reject']['paint']),
               ('field', {'x': f['x']+f['width']-16, 'y': f['y']+f['height']/2}, guest['paint'])]
    points = []
    for label, css, chain in targets:
        need(type(chain) is list and 0 < len(chain) < 16 and all(
            node['opacity'] == '1' and node['visibility'] == 'visible' and node['display'] != 'none'
            and node['filter'] == 'none' and (index == 0 or node['backdropFilter'] == 'none') and node['mixBlendMode'] == 'normal'
            for index, node in enumerate(chain)), 'correction witness has filtered or translucent paint')
        # A self backdrop is behind the opaque fill required below; ancestor
        # backdrop/filter effects and subtree opacity are still refused.
        match = re.fullmatch(r'rgb\((\d+), (\d+), (\d+)\)', chain[0]['background'])
        need(match is not None, 'opaque computed correction paint required')
        expected_rgba = [int(value) for value in match.groups()] + [255]
        need(all(0 <= value <= 255 for value in expected_rgba), 'computed correction paint differs')
        x = math.floor((window['content']['x']-window['bounds']['x']+css['x']*native['shellZoom'])*sx)
        y = math.floor((window['content']['y']-window['bounds']['y']+css['y']*native['shellZoom'])*sy)
        samples = []
        for dy in range(-1, 2):
            for dx in range(-1, 2):
                px, py = x+dx, y+dy
                need(0 <= px < bitmap['width'] and 0 <= py < bitmap['height'], 'correction pixel is outside the own window PNG')
                offset = (py*bitmap['width']+px)*4
                samples.append({'x': px, 'y': py, 'rgba': list(bitmap['data'][offset:offset+4])})
        points.append({'label': label, 'css': css, 'expected': expected_rgba, 'samples': samples,
                       'matched': all(sample['rgba'][3] == 255 and all(abs(sample['rgba'][k]-expected_rgba[k]) <= 2 for k in range(3)) for sample in samples)})
    return {'schema': 1, 'scaleX': sx, 'scaleY': sy, 'tolerance': 2, 'points': points, 'accepted': all(point['matched'] for point in points)}


def validate_correction_composite(output, row, pid, page_id, wc_id):
    proof, first = row['composite'], row['first']
    need(proof.get('schema') == 1 and proof.get('passed') is True
         and proof.get('source') == support.WINDOW_CAPTURE_SOURCE and proof.get('permissionRequested') is False
         and proof.get('theme') == row['theme'] == first['shell']['theme'] and proof.get('pid') == pid
         and proof.get('pageId') == page_id and proof.get('webContentsId') == wc_id
         and proof.get('token') == first['shell']['suggestion']['token']
         and proof.get('maxFrames') == 4 and proof.get('timeoutMs') == 6000 and 'failure' not in proof,
         'owned correction composite binding differs')
    start, deadline, completed = (proof[key] for key in ('startedAt', 'deadlineAt', 'completedAt'))
    need(all(type(value) is int for value in (start, deadline, completed)) and deadline == start+6000 and start <= completed < deadline,
         'correction composite exceeded its bounded observation')
    observations = proof.get('observations', [])
    need(1 <= len(observations) <= 4 and proof.get('acceptedSequence') == len(observations), 'complete bounded composite frames required')
    previous = start
    for sequence, observed in enumerate(observations, 1):
        need(observed.get('sequence') == sequence and previous <= observed['startedAt'] <= observed['captureStartedAt'] <= observed['captureCompletedAt'] <= completed,
             'composite frame order differs')
        previous = observed['captureCompletedAt']
        before, after = observed['before'], observed['after']
        window = before['window']; hwnd = window.get('hwnd'); capture = observed.get('nativeCapture', {})
        need(type(hwnd) is str and re.fullmatch('[1-9][0-9]*', hwnd) and 0 < int(hwnd) < 2**64
             and window.get('pid') == pid and all(window.get(key) is True for key in ('attached', 'visible'))
             and window.get('permissionRequired') is False and window.get('permissionRequested') is False
             and window['content'] == first['native']['content'] and window['bounds'] == window['content'],
             'composite capture is not the own installed Windows client')
        physical = window.get('physicalBounds', {})
        need(set(physical) == {'x', 'y', 'width', 'height'} and all(type(n) is int for n in physical.values())
             and physical['width'] > 0 and physical['height'] > 0 and physical['width']*physical['height'] <= 16777216,
             'bounded physical client geometry missing')
        need(capture.get('expectedPhysicalBounds') == physical, 'passive capture differs from the observed own window')
        support.verify_window_capture(capture, pid=pid, hwnd=hwnd, content=window['content'],
                                      width=observed['image']['width'], height=observed['image']['height'], timeout_ms=2000)
        bounds, content = window['bounds'], window['content']
        need(all(type(rect.get(key)) in (int, float) and math.isfinite(rect[key]) for rect in (bounds, content) for key in ('x', 'y', 'width', 'height'))
             and bounds['width'] >= 800 and bounds['height'] >= 600
             and bounds['x'] <= content['x'] and bounds['y'] <= content['y']
             and content['x']+content['width'] <= bounds['x']+bounds['width'] and content['y']+content['height'] <= bounds['y']+bounds['height'],
             'composite content/window geometry differs')
        image = observed['image']; name = 'notebook-write-input-'+row['theme']+'-window-'+str(sequence).zfill(2)+'.png'
        raw = exact_file(output, image, name, support.WINDOW_CAPTURE_SOURCE)
        support.validate_png(raw, image['width'], image['height'])
        decoded = pixels.decode_png(raw)
        actual = correction_composite_pixels(decoded, before, after, first)
        need(actual == observed.get('pixels') and observed.get('accepted') is actual['accepted']
             and actual['accepted'] is (sequence == len(observations)), 'actual composite paint or frame acceptance differs')
    need(proof.get('image') == observations[-1]['image'] and row['screenshot'].get('diagnosticOnly') is True,
         'accepted composite and diagnostic shell images are not distinguished')


def validate_typing(value, pid, page_id, wc_id, shell_inputs, geometry):
    """Independently replay raw Windows65 keys and continuous visible observations."""
    need(isinstance(value, dict) and value.get('schema') == 1 and value.get('version') == support.VERSION
         and value.get('passed') is True and value.get('fixtureOnly') is True and value.get('actualInstalled') is True
         and value.get('physicalUserDeviceVerified') is False and value.get('pid') == pid
         and value.get('pageId') == page_id and value.get('webContentsId') == wc_id
         and value.get('source') == 'User32.SendInput one character per key pair', 'Windows65 native per-character proof missing')
    text, replacement = 'ghbdtn vbh', 'привет мир'
    def raw_value(kind, index, value):
        expected = text[:index + 1]
        return value == expected or kind == 'contenteditable' and index >= 6 and value == expected[:6] + '\u00a0' + expected[7:]
    def raw_replacement(index, value):
        expected = replacement[:index + 1]
        return expected[:6] + '\u00a0' + expected[7:] if index >= 6 and value[6] == '\u00a0' else expected
    need(value.get('sample') == text and value.get('replacement') == replacement and value.get('pauseMs') == 320,
         'native typing fixture or pause differs')
    cases = value.get('cases', [])
    need([(row.get('theme'), row.get('kind'), row.get('selector')) for row in cases]
         == [('dark', 'textarea', '#typing-control'), ('light', 'contenteditable', '#typing-editable')],
         'native typing must cover the actual textarea and editable field')
    observer_ids = set()
    previous_main = previous_guest = 0
    observer_pattern = r'[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
    for row in cases:
        need(row.get('passed') is True, 'native typing case did not finish')
        selector = row['selector']
        before, selected, current = (row.get(key, {}) for key in ('inputSourceBefore', 'inputSourceSelected', 'inputSource'))
        english = next((item for item in before.get('layouts', []) if item.get('id') == current.get('currentId')), None)
        need(before.get('available') is True and current.get('available') is True and selected.get('ok') is True
             and selected.get('currentId') == current.get('currentId') and english is not None
             and re.split('[-_]', english.get('language', ''))[0] == 'en'
             and {item['id'] for item in before['layouts']} == {item['id'] for item in current.get('layouts', [])},
             'native typing did not select an already enabled English source')
        click = row.get('click', {})
        need(click.get('selector') == selector and click.get('pid') == pid and click.get('webContentsId') == wc_id
             and click.get('source') == 'User32' and click.get('posted') is True
             and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True
                     for event in click.get('events', [])), 'native typing field was not really clicked')
        steps = row.get('steps', []); need(len(steps) == len(text), 'one native pair per fixture character is required')
        if support.VERSION == '6.0.65':
            typed = row.get('typingIPC')
            need(type(typed) is dict and type(typed.get('observerId')) is str
                 and re.fullmatch(observer_pattern, typed['observerId']) and typed['observerId'] not in observer_ids
                 and type(typed.get('keys')) is list and len(typed['keys']) == len(steps),
                 'native typing guest observer identity or key count differs')
            observer_ids.add(typed['observerId'])
        previous_raw, transitions = '', []
        for index, step in enumerate(steps):
            prefix, character = text[:index + 1], text[index]
            actual = step.get('after', {}).get('value')
            need(step.get('index') == index and step.get('character') == character and step.get('expected') == prefix
                 and step.get('pid') == pid and step.get('webContentsId') == wc_id and step.get('source') == 'User32'
                 and step.get('posted') is True and step.get('focused') is True
                 and raw_value(row['kind'], index, actual) and step['after'].get('focused') is True
                 and step.get('before', {}).get('value') == previous_raw and step['before'].get('focused') is True
                 and step['before'].get('selector') == selector
                 and step['after'].get('selector') == selector, 'native character readback differs')
            events = step.get('events', [])
            need([event.get('type') for event in events] == ['keydown', 'beforeinput', 'input', 'keyup'],
                 'typing used paste, synthetic input, repeated keys or incomplete key delivery')
            need(all(event.get('trusted') is True and event.get('matches') is True and event.get('focused') is True
                     and all(event.get(key) is False for key in ('isComposing', 'meta', 'control', 'alt', 'shift'))
                     for event in events), 'typing event is not trusted unmodified input in the exact field')
            need(all(event.get('key') == character and event.get('code') in ('', 'Space' if character == ' ' else 'Key' + character.upper())
                     for event in (events[0], events[3]))
                 and all(event.get('data') == character and event.get('inputType') == 'insertText' for event in (events[1], events[2]))
                 and events[0].get('value') == events[1].get('value') == previous_raw
                 and events[2].get('value') == events[3].get('value') == actual,
                 'actual typed character/keycode/input effect differs')
            if support.VERSION == '6.0.65':
                # Main and guest have separate clocks. The awaited guest positions
                # bracket the exact four new events for one native key pair.
                receipt = typed['keys'][index]
                need(type(receipt) is dict, 'native key IPC receipt missing')
                arm, readback = receipt.get('before'), receipt.get('after')
                for point, count, raw in ((arm, 4*index, previous_raw), (readback, 4*index+4, actual)):
                    need(type(point) is dict and point.get('observerId') == typed['observerId']
                         and point.get('selector') == selector and point.get('focused') is True
                         and point.get('overflow') is False and point.get('value') == raw
                         and type(point.get('count')) is int and point['count'] == count,
                         'native typing guest position differs')
                main = [step.get('startedAt'), receipt.get('postStartedAt'), receipt.get('postCompletedAt'),
                        receipt.get('readStartedAt'), receipt.get('readCompletedAt'), step.get('completedAt')]
                guest = [arm.get('at'), *(event.get('at') for event in events), readback.get('at')]
                need(all(type(t) is int and 0 < t < 2**53 for t in main + guest)
                     and previous_main <= main[0] and main == sorted(main)
                     and previous_guest <= guest[0] and guest == sorted(guest),
                     'native typing input chronology differs')
                previous_main, previous_guest = main[-1], guest[-1]
            else:
                need(type(step.get('startedAt')) is int and type(step.get('completedAt')) is int
                     and step['startedAt'] <= events[0].get('at', 0) <= events[-1].get('at', 0) <= step['completedAt'],
                     'native typing input chronology differs')
            if index >= 7 and previous_raw[6] != actual[6]:
                need(row['kind'] == 'contenteditable' and previous_raw[6] == '\u00a0' and actual[6] == ' ',
                     'only an actual editable NBSP-to-SP separator rebalance is permitted')
                transitions.append({'index': index, 'from': previous_raw[6], 'to': actual[6]})
            previous_raw = actual
        need(row.get('separatorTransitions') == transitions, 'separator transition claim differs from raw DOM/event strings')
        checkpoints = row.get('checkpoints', [])
        need([entry.get('index') for entry in checkpoints] == list(range(5, len(text))), 'each continuation prefix must have a fresh offer')
        tokens, allowed_texts = [], {}
        for entry in checkpoints:
            index, snapshot = entry['index'], entry['snapshot']; geometry(snapshot)
            proposal = snapshot['shell']['suggestion']; prefix = steps[index]['after']['value']; translated = raw_replacement(index, prefix)
            need(snapshot['guest'].get('value') == prefix and snapshot['guest'].get('selector') == selector
                 and snapshot['guest'].get('focused') is True and snapshot['shell'].get('theme') == row['theme']
                 and proposal.get('original') == prefix and proposal.get('replacement') == translated
                 and isinstance(proposal.get('token'), str) and proposal['token'] and proposal['token'] not in tokens,
                 'native typing offer is stale or differs from the complete current text')
            tokens.append(proposal['token']); allowed_texts[proposal['token']] = (prefix, translated)
        pause = row.get('pause', {}); paused = pause.get('snapshot', {}); geometry(paused)
        need(type(pause.get('startedAt')) is int and type(pause.get('completedAt')) is int
             and pause['completedAt'] - pause['startedAt'] >= 320
             and paused['guest'].get('value') == steps[7]['after']['value'] and paused['guest'].get('focused') is True
             and paused['shell']['suggestion'].get('token') == tokens[2]
             and paused['shell']['suggestion'].get('original') == steps[7]['after']['value']
             and paused['shell']['suggestion'].get('replacement') == raw_replacement(7, steps[7]['after']['value']), 'partial-word pause lost its live offer')
        visibility = row.get('visibility', {}); samples = visibility.get('samples', [])
        need(visibility.get('schema') == 1 and visibility.get('limit') == 1024 and visibility.get('overflow') is False
             and type(visibility.get('frames')) is int and visibility['frames'] >= 2
             and type(visibility.get('startedAt')) is int and type(visibility.get('finishedAt')) is int
             and 2 < len(samples) <= 1024 and samples[0].get('kind') == 'start' and samples[-1].get('kind') == 'stop',
             'continuous native typing visibility trace is incomplete')
        if support.VERSION == '6.0.65':
            # Main awaits installation before the next key, and stops the same shell observer only
            # after the final key. Its two IPC brackets never compare Date.now() across processes.
            ipc = row.get('visibilityIPC')
            need(type(ipc) is dict and isinstance(ipc.get('observerId'), str)
                 and re.fullmatch(observer_pattern, ipc['observerId'])
                 and ipc['observerId'] == visibility.get('observerId') and ipc['observerId'] not in observer_ids,
                 'native typing visibility observer identity differs')
            observer_ids.add(ipc['observerId'])
            main = [steps[5]['completedAt'], ipc.get('installStartedAt'), ipc.get('installCompletedAt'),
                    steps[6]['startedAt'], steps[6]['completedAt'], steps[7]['startedAt'], steps[7]['completedAt'],
                    pause['startedAt'], pause['completedAt'], steps[8]['startedAt'], steps[8]['completedAt'],
                    steps[9]['startedAt'], steps[9]['completedAt'], ipc.get('stopStartedAt'), ipc.get('stopCompletedAt')]
            need(all(type(stamp) is int and 0 < stamp < 2**53 for stamp in main) and main == sorted(main),
                 'native typing visibility main IPC chronology differs')
            previous_main = ipc['stopCompletedAt']
            need(0 < visibility['startedAt'] < visibility['finishedAt'] < 2**53
                 and type(samples[0].get('at')) is int and type(samples[-1].get('at')) is int
                 and samples[-1]['at'] - samples[0]['at'] >= 320,
                 'native typing visibility shell interval is too short')
        else:
            need(visibility['startedAt'] <= pause['startedAt'] < pause['completedAt'] <= visibility['finishedAt']
                 and steps[5]['completedAt'] <= visibility['startedAt'] <= steps[6]['startedAt']
                 and steps[-1]['completedAt'] <= visibility['finishedAt'],
                 'continuous native typing visibility trace is incomplete')
        need(samples[0].get('token') == tokens[0] and samples[-1].get('token') == tokens[-1],
             'visibility trace does not span the full append sequence')
        need(Counter(sample.get('kind') for sample in samples)
             == Counter({'start': 1, 'stop': 1, 'frame': visibility['frames'], 'attribute': visibility.get('mutations', 0)}),
             'visibility frame/mutation ledger is truncated')
        previous_at = visibility['startedAt']
        for sample in samples:
            need(type(sample.get('at')) is int and previous_at <= sample['at'] <= visibility['finishedAt'], 'visibility chronology differs')
            previous_at = sample['at']
            need(sample.get('visible') is True and sample.get('hidden') is False and sample.get('connected') is True
                 and sample.get('overlay') is True and sample.get('token') in tokens
                 and (sample.get('original'), sample.get('replacement')) == allowed_texts.get(sample.get('token')),
                 'correction flickered or displayed an unrelated offer during native typing')
            if sample.get('kind') == 'attribute' and sample.get('attribute') == 'hidden':
                need(sample.get('value') is None, 'intermediate hidden attribute reveals a hide/show flicker')
            if sample.get('kind') == 'attribute' and sample.get('attribute') == 'class':
                need(isinstance(sample.get('value'), str), 'raw class mutation is missing')
        apply = row.get('apply', {})
        need(apply in shell_inputs and apply.get('selector') == '[data-input-correction=accept]'
             and apply.get('source') == 'User32' and apply.get('pid') == pid and apply.get('posted') is True
             and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True for event in apply.get('events', []))
             and row.get('accepted', {}).get('value') == raw_replacement(len(text) - 1, previous_raw) and row['accepted'].get('selector') == selector,
             'typed continuation was not accepted by the real native button')


def correction_grid_geometry(value):
    need(type(value) is dict and type(value.get('pages')) is list and len(value['pages']) >= 2,
         'complete native correction grid required')
    def rect(value):
        need(type(value) is dict and set(value) == {'x', 'y', 'width', 'height'}
             and all(type(number) in (int, float) and math.isfinite(number) for number in value.values())
             and value['width'] > 0 and value['height'] > 0, 'exact finite positive native correction rectangle required')
        return dict(value)
    pages = []
    for page in value['pages']:
        need(type(page) is dict and 'parentBounds' in page, 'native correction page/parent observation missing')
        view, cached = rect(page.get('bounds')), rect(page.get('cachedBounds'))
        parent = None if page['parentBounds'] is None else rect(page['parentBounds'])
        bounds = {**view, 'x': view['x'] + (parent['x'] if parent else 0), 'y': view['y'] + (parent['y'] if parent else 0)}
        clip = parent or bounds
        x, y = max(bounds['x'], clip['x']), max(bounds['y'], clip['y'])
        visible = {'x': x, 'y': y, 'width': max(0, min(bounds['x'] + bounds['width'], clip['x'] + clip['width']) - x),
                   'height': max(0, min(bounds['y'] + bounds['height'], clip['y'] + clip['height']) - y)}
        need(bounds == cached and visible == cached, 'actual correction pane moved or remains clipped')
        # Independently reproduce nativeGridReady's full-pane host requirement.
        # A retained identity host may replace direct attachment; partial or
        # displaced clipping is never normalized into an accepted rectangle.
        need(parent is None or view['x'] == view['y'] == 0 and parent == cached,
             'restored correction host differs from its full pane')
        need(all(page.get(key) is True for key in ('visible', 'parentVisible', 'attached')),
             'native correction pane is hidden or detached')
        guest = page.get('page', {})
        need(type(guest) is dict and guest.get('width') == bounds['width'] and guest.get('height') == bounds['height'],
             'native correction guest viewport differs')
        state = {key: item for key, item in page.items() if key not in ('bounds', 'parentBounds')}
        pages.append({'state': state, 'bounds': bounds, 'visibleBounds': visible})
    return {**value, 'pages': pages}


def validate_correction_grid(before, after):
    need(correction_grid_geometry(before) == correction_grid_geometry(after),
         'native correction changes the actual grid, page identity, viewport or scroll')


def validate_correction(value, pid, shell_inputs, output):
    need(value.get('schema') == 1 and value.get('passed') is True and value.get('actualInstalled') is True
         and value.get('fixtureOnly') is True and value.get('physicalUserDeviceVerified') is False
         and value.get('source') == 'installed controller/service/shell with User32 field input', 'native input correction proof missing')
    sample, replacement = 'ghbdtn vbh', 'привет мир'
    next_text, next_replacement = sample + ' gj;fkeqcnf', replacement + ' пожалуйста'
    need([value.get(key) for key in ('sample', 'replacement', 'next', 'nextReplacement')] == [sample, replacement, next_text, next_replacement], 'native input fixture text differs')
    validate_correction_grid(value.get('nativeBefore'), value.get('nativeAfter'))
    need(value.get('osBefore') == value.get('osAfter'), 'native correction changes the original OS input source')
    page_id, wc_id = value['pageId'], value['webContentsId']
    page = next((page for page in value['nativeBefore']['pages'] if page['id'] == page_id), None)
    need(page is not None and page['webContentsId'] == wc_id, 'correction used a foreign native pane')
    def near(a, b):
        return type(a) in (int, float) and type(b) in (int, float) and math.isfinite(a) and math.isfinite(b) and abs(a - b) <= 1.1
    def geometry(row):
        require_correction_compositor(row)
        native, guest, shell = row['native'], row['guest'], row['shell']
        need(native['id'] == page_id and native['webContentsId'] == wc_id and all(native.get(key) is True for key in ('visible', 'parentVisible', 'attached'))
             and shell.get('visible') is True and shell['suggestion'].get('pageId') == page_id
             and shell['suggestion'].get('desktopId') == value['nativeBefore']['ui']['desktopId']
             and shell['suggestion'].get('source') == 'page', 'correction geometry is not owned by the real visible page')
        view, parent, rect = native['view'], native['parent'], guest['rect']
        zoom, shell_zoom = native['zoom'], native['shellZoom']
        need(zoom in (1, 1.25) and shell_zoom == 1 and near(guest['viewport']['width'] * zoom, view['width'])
             and near(guest['viewport']['height'] * zoom, view['height']), 'guest/native viewport zoom differs')
        origin_x, origin_y = view['x'] + (parent['x'] if parent else 0), view['y'] + (parent['y'] if parent else 0)
        left = max(0, origin_x, parent['x'] if parent else origin_x); top = max(0, origin_y, parent['y'] if parent else origin_y)
        right = min(native['content']['width'], origin_x + view['width'], parent['x'] + parent['width'] if parent else float('inf'))
        bottom = min(native['content']['height'], origin_y + view['height'], parent['y'] + parent['height'] if parent else float('inf'))
        field, viewport, bubble = shell['suggestion']['anchor']['field'], shell['suggestion']['anchor']['viewport'], shell['rect']
        need(all(near(viewport[key], actual) for key, actual in {'x': left, 'y': top, 'width': right-left, 'height': bottom-top}.items()), 'bubble owns a different native viewport')
        need(near(field['x'], origin_x + rect['x'] * zoom) and near(field['y'], origin_y + rect['y'] * zoom)
             and 0 < field['width'] <= rect['width'] * zoom + 1.1 and 0 < field['height'] <= rect['height'] * zoom + 1.1,
             'bubble does not follow the actual focused field and guest zoom')
        need(bubble['x'] >= left + 7 and bubble['y'] >= top + 7 and bubble['x'] + bubble['width'] <= right - 7
             and bubble['y'] + bubble['height'] <= bottom - 7, 'bubble escaped into a neighbouring pane')
        placement = shell['placement']; need(placement in ('above', 'below', 'within'), 'unknown field fallback')
        if placement == 'above':
            need(near(field['y'] - bubble['y'] - bubble['height'], 10), 'bubble gap above field is not ten pixels')
        elif placement == 'below':
            need(near(bubble['y'] - field['y'] - field['height'], 10), 'bubble gap below field is not ten pixels')
        need(guest['url'] == page['page']['url'] and guest['timeOrigin'] == page['page']['timeOrigin'], 'correction navigated or replaced its native page')
    cases = value.get('cases', []); need([row.get('theme') for row in cases] == ['dark', 'light'], 'both native correction themes required')
    need(value.get('composites') == [row.get('composite') for row in cases], 'every composite observation must be retained')
    for row in cases:
        for name in ('first', 'scrolled', 'resized', 'zoomed', 'rejected', 'renewed', 'editable'):
            geometry(row[name])
        first, scrolled, resized, zoomed = (row[key] for key in ('first', 'scrolled', 'resized', 'zoomed'))
        need(first['shell']['placement'] == 'above' and first['guest']['value'] == sample and first['native']['zoom'] == 1
             and scrolled['guest']['scrollY'] == 50 and scrolled['shell']['suggestion']['anchor']['field']['y'] < first['shell']['suggestion']['anchor']['field']['y']
             and first['shell']['suggestion']['token'] == scrolled['shell']['suggestion']['token']
             and resized['native']['content']['width'] == first['native']['content']['width'] - 32
             and resized['native']['view']['width'] != scrolled['native']['view']['width'] and zoomed['native']['zoom'] == 1.25,
             'real scroll/window resize/page zoom scenarios are missing')
        style = first['shell']['style']; colors = ('rgb(74, 53, 103)', 'rgb(247, 240, 255)', 'rgb(142, 200, 165)', 'rgb(223, 177, 137)') if row['theme'] == 'dark' else ('rgb(232, 218, 250)', 'rgb(45, 33, 69)', 'rgb(185, 225, 200)', 'rgb(243, 206, 176)')
        need((style['background'], style['color'], style['accept']['background'], style['reject']['background']) == colors
             and style['border'] == style['accept']['border'] == style['reject']['border'] == '0px'
             and style['accept']['text'] == 'Применить' and style['reject']['text'] == 'Отменить', 'native correction appearance differs')
        need((first['shell']['paint'][0]['background'], style['accept']['paint'][0]['background'], style['reject']['paint'][0]['background'])
             == (colors[0], colors[2], colors[3]), 'composite computed paint differs from the correction controls')
        validate_correction_composite(output, row, pid, page_id, wc_id)
        need(row['accepted']['value'] == replacement and row['rejectedText'] == sample and row['sameText']['guest']['value'] == sample
             and row['sameText']['shell']['visible'] is False and row['renewed']['shell']['suggestion']['replacement'] == next_replacement
             and row['renewed']['shell']['suggestion']['token'] != row['rejected']['shell']['suggestion']['token']
             and row['renewedAccepted']['value'] == next_replacement and row['editableAccepted']['value'] == replacement
             and row['password']['guest']['value'] == sample and row['password']['shell']['visible'] is False, 'native Apply/Cancel/new draft/contenteditable/password behavior differs')
    expected = [('#message', sample), ('#message', sample), ('#message', sample), ('#message', next_text), ('#nested-message', sample), ('#editor', sample), ('#password', sample)] * 2
    need(len(value['inputs']) == len(expected) == len(value['keys']), 'native correction field input count differs')
    for proof, (selector, text) in zip(value['keys'], expected):
        need(proof.get('selector') == selector and proof.get('pid') == pid and proof.get('webContentsId') == wc_id
             and proof.get('source') == 'User32' and proof.get('selectAll') is True and proof.get('posted') is True
             and proof.get('textSha256') == hashlib.sha256(text.encode()).hexdigest() and proof.get('bytes') == len(text.encode())
             and any(event.get('type') == 'input' and event.get('trusted') is True and event.get('matches') is True for event in proof.get('events', [])), 'actual native guest paste is missing')
    for proof, (selector, _) in zip(value['inputs'], expected):
        need(proof.get('selector') == selector and proof.get('pid') == pid and proof.get('webContentsId') == wc_id and proof.get('source') == 'User32'
             and proof.get('posted') is True and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True for event in proof.get('events', [])), 'actual guest field click is missing')
    counts = Counter(proof.get('selector') for proof in shell_inputs)
    typing_required = support.VERSION in ('6.0.63', '6.0.65')
    need(counts['[data-input-correction=accept]'] == (8 if typing_required else 6)
         and counts['[data-input-correction=reject]'] == 4, 'native consent button count differs')
    if typing_required:
        # Mandatory even in portable verify-only/publisher replay, where the
        # generation-only CI environment opt-in is intentionally absent.
        validate_typing(value.get('typing'), pid, page_id, wc_id, shell_inputs, geometry)
    wheels = value.get('wheels', []); need(len(wheels) == 2, 'zoomed nested scroller not tested in both themes')
    for wheel in wheels:
        geometry(wheel['before']); geometry(wheel['after'])
        need(wheel.get('source') == 'Electron WebContents.sendInputEvent mouseWheel' and wheel.get('syntheticNativeEvent') is True
             and wheel.get('physicalTrackpadVerified') is False and wheel['before']['native']['zoom'] == wheel['after']['native']['zoom'] == 1.25
             and wheel['after']['guest']['nestedScroll'] > wheel['before']['guest']['nestedScroll']
             and wheel['after']['guest']['scrollY'] == wheel['before']['guest']['scrollY']
             and wheel['after']['shell']['suggestion']['anchor']['field']['y'] < wheel['before']['shell']['suggestion']['anchor']['field']['y']
             and any(event.get('trusted') is True and event.get('inNested') is True and event.get('deltaY', 0) > 0 for event in wheel.get('events', [])),
             'wheel did not reach the actual zoomed child scroller')


def validate_notebook_geometry(notebook, saved_rect, restarted_rect):
    original, resized, moved = (notebook[key] for key in ('beforeDrag', 'resized', 'moved'))
    keys = {'x', 'y', 'width', 'height'}
    for rect in (original, resized, moved, notebook['restored']['rect']):
        need(isinstance(rect, dict) and set(rect) == keys
             and all(type(rect[key]) in (int, float) and math.isfinite(rect[key]) for key in keys),
             'native notebook rectangle is not finite raw geometry')
    need(resized == {**original, 'width': original['width'] - 32, 'height': original['height'] - 24}
         and moved == {**resized, 'x': resized['x'] + 16, 'y': resized['y'] + 12}
         and notebook['restored']['rect'] == moved, 'native notebook movement/resize or same-process restoration differs')
    # Independently mirror Notebook.preferences Math.round, not Python's
    # ties-to-even round. Only the expected durable rectangle is normalized.
    persisted = {key: math.floor(moved[key] + .5) for key in keys}
    need(notebook.get('persistedRect') == saved_rect == restarted_rect == persisted,
         'native notebook durable/restarted rectangle differs from exact integer normalization')
    return persisted


def verify(output, package, tree, binding, execution):
    output, tree, package = Path(output), Path(tree), Path(package)
    summary = read(output / 'notebook-summary.json')
    need(summary.get('schema') == 1 and summary.get('passed') is True and summary.get('fixtureOnly') is True
         and summary.get('physicalUserDeviceVerified') is False and summary.get('source') == binding and summary.get('execution') == execution
         and summary.get('package') == identity(package) and summary.get('sourceFileHashes') == source_hashes(tree),
         'exact notebook source/execution/package evidence missing')
    need(summary.get('artifacts') == inventory(output), 'complete notebook artifact inventory differs')
    inspected = read(output / 'package-inspection.json')
    required_runtime = {name for name in EXTRA_SOURCES if name.startswith('desktop/') and not name.endswith('.test.cjs')}
    need(required_runtime <= set(support.packaged_source_files(tree)), 'notebook runtime is missing from exact installed ASAR inspection')
    need(inspected.get('pass') is True and inspected.get('sourceFileHashes') == {
        name.removeprefix('desktop/'): digest(tree / name) for name in support.packaged_source_files(tree)}, 'installed notebook runtime/source differs')
    need(summary['installed']['asarSha256'] == inspected['installedAsar']['sha256']
         and inspected.get('generatedPagePreload') == support.generated_preload_identity(tree), 'installed notebook ASAR/preload differs')
    fixture = read(output / 'notebook-fixture.json')
    need({key: fixture.get(key) for key in ('title', 'markdown', 'archiveText', 'editedArchiveText')}
         == {'title': TITLE, 'markdown': MARKDOWN, 'archiveText': ARCHIVE_TEXT, 'editedArchiveText': EDITED_ARCHIVE_TEXT}, 'owned text fixture differs')
    raw_fixture = (output / 'owned-archive-source.png').read_bytes()
    need(raw_fixture == image_fixture() and fixture.get('image') == identity(output / 'owned-archive-source.png'), 'owned original image fixture differs')
    source_pixels = bitmap_proof(raw_fixture)
    reports, profiles = {}, {}
    for mode in ('write', 'read'):
        value = read(output / ('notebook-' + mode + '.json')); reports[mode] = value
        need(value.get('schema') == 1 and value.get('passed') is True and value.get('mode') == mode and value.get('version') == support.VERSION
             and value.get('platform') == 'win32' and value.get('arch') == 'x64' and value.get('actualInstalled') is True
             and value.get('packaged') is True and value.get('fixtureOnly') is True and value.get('physicalUserDeviceVerified') is False
             and value.get('source') == binding and value.get('execution') == execution
             and value.get('package') == summary['package'] and value.get('installed') == summary['installed'], 'installed notebook process binding differs')
        process = summary['processes'][mode]
        marker = 'MOUSE_662_NOTEBOOK_' + mode.upper() + '_PASS'
        need(process.get('pid') == value.get('pid') and process.get('exitCode') == 0 and process.get('requiredMarker') == marker
             and process.get('log') == 'notebook-' + mode + '.log' and digest(output / process['log']) == process.get('logSha256')
             and marker in (output / process['log']).read_text().splitlines(), 'actual notebook process completion missing')
        validate_inputs(value, mode, read(output / 'capture-preservation65.json') if mode == 'write' else None)
        need(value.get('checks', {}).get('savedLayoutPreserved') is True and value['checks'].get('archiveDefaultDisabled') is True
             and value.get('archiveAfter', {}).get('enabled') is False and value['archiveAfter'].get('count') == 2, 'notebook changes the saved layout or archive collection setting')
        names = ({'dark-edit', 'dark-preview', 'light-edit', 'light-preview', 'image-preview', 'image-editor', 'input-dark', 'input-light'} if mode == 'write'
                 else {'restart-preview', 'restart-archive-note'})
        images = value.get('screenshots', [])
        need(len(images) == len(names) and {image.get('name') for image in images} == {'notebook-' + mode + '-' + name + '.png' for name in names}, 'notebook screenshot scenarios differ')
        for image in images:
            raw = exact_file(output, image, image['name'], 'installed shell WebContents.capturePage')
            need(image['width'] >= 800 and image['height'] >= 600, 'native notebook screenshot is too small')
            support.validate_png(raw, image['width'], image['height'])
        expected_files = {'notebook-write-original.png', 'notebook-write-original.txt', 'notebook-write-edited.png', 'notebook-write-original-after.png', 'notebook-write-profile.json'} if mode == 'write' else {'notebook-read-original.png', 'notebook-read-original.txt', 'notebook-read-profile.json'}
        files = value.get('files', [])
        need(len(files) == len(expected_files) and {row.get('name') for row in files} == expected_files, 'native notebook raw file ledger differs')
        for item in files:
            exact_file(output, item, item['name'], 'actual isolated notes.json after flush' if item['name'].endswith('-profile.json') else 'actual owned CaptureArchive file')
        profiles[mode] = read(output / ('notebook-' + mode + '-profile.json'))
        need(profiles[mode].get('v') == 1 and profiles[mode].get('notes') == value.get('notes')
             and profiles[mode].get('ui') == value.get('after', {}).get('ui') and len(profiles[mode]['notes']) == 2,
             'independently reread notebook record differs')
    first, second = reports['write'], reports['read']
    validate_correction(first['checks']['inputCorrection'], first['pid'], first['nativeInputs'], output)
    need([case['screenshot'] for case in first['checks']['inputCorrection']['cases']]
         == [image for image in first['screenshots'] if image['name'] in ('notebook-write-input-dark.png', 'notebook-write-input-light.png')],
         'native correction screenshots are not bound to the exact captured shell bytes')
    need(first['pid'] != second['pid'] and first['before']['notes'] == [] and first['after'] == second['before'] == second['after']
         and profiles['write'] == profiles['read'] and profiles['read'] == read(output / 'notebook-profile-readback.json'), 'notes or window state did not survive a separate installed process')
    notebook, archive = first['checks']['notebook'], first['checks']['archive']
    need(notebook.get('nativeBefore') == notebook.get('nativeAfter') and len(notebook['nativeBefore'].get('pages', [])) >= 2,
         'notebook overlay changed actual pages, native viewport, URL or scroll')
    for key in ('saved', 'restored', 'rendered'):
        value = notebook[key]
        need(value.get('id') == notebook['id'] and value.get('title') == TITLE and value.get('text') == MARKDOWN and value.get('error') is False,
             'native typed notebook text differs')
    persisted_rect = validate_notebook_geometry(notebook, first['after']['ui']['rect'], second['checks']['restart']['restored']['rect'])
    at = MARKDOWN.index('needle'); other = MARKDOWN.index('needle', at + 6)
    need(notebook['find'] == {'first': {'start': at, 'end': at + 6}, 'second': {'start': other, 'end': other + 6}}, 'find-next did not advance the real editor selection')
    rendered = notebook['rendered']['preview']
    need(rendered.get('visible') is True and rendered.get('heading') == 'Mouse 62 native notebook' and 'Bold fixture' in rendered.get('strong', [])
         and rendered.get('tasks') == 1 and rendered.get('tableRows') == 2 and rendered.get('scripts') == 0, 'real Markdown preview differs or executes embedded content')
    need(first['checks']['textCopy'] == {'source': 'Electron clipboard.readText after User32 Copy', 'sha256': hashlib.sha256(MARKDOWN.encode()).hexdigest(), 'bytes': len(MARKDOWN.encode())}, 'native notebook clipboard differs')
    fixture = first['fixture']
    need(fixture['imageId'] == fixture['image']['id'] and fixture['textId'] == fixture['text']['id']
         and fixture['imageId'] != fixture['textId'], 'archive source UUIDs differ')
    image_file(output, fixture['image'], 'notebook-write-original.png')
    need({key: fixture['image'].get(key) for key in source_pixels} == source_pixels, 'owned imported image pixels differ')
    raw_text = exact_file(output, fixture['text'], 'notebook-write-original.txt', 'actual owned CaptureArchive file')
    need(raw_text == ARCHIVE_TEXT.encode() and fixture['text'].get('text') == ARCHIVE_TEXT, 'original archive text differs')
    edited = archive['edited']; image_file(output, edited, 'notebook-write-edited.png')
    need(edited.get('sourceKind') == 'edited-copy' and edited['id'] != fixture['imageId'] and edited['sha256'] != fixture['image']['sha256']
         and edited['pixelsSha256'] != fixture['image']['pixelsSha256'] and archive['deletedId'] == edited['id'] and archive['deletion'] == first['dialogs'][0], 'edited image was not a separate changed copy')
    image_file(output, archive['originalAfter'], 'notebook-write-original-after.png')
    need(archive['originalAfter']['sha256'] == fixture['image']['sha256'] and archive['originalAfter']['id'] == fixture['imageId']
         and archive.get('textSourcePreserved') is True and archive['preview'] == {'open': True, 'width': 1200, 'height': 750, 'actions': ['copy', 'edit', 'remove']}
         and archive['editor'] == {'open': True, 'width': 1600, 'height': 1000, 'saveCopyVisible': True}
         and archive['imageCopy'] == source_pixels, 'original image changed or preview/editor/clipboard lost full resolution')
    notes = {note['id']: note for note in profiles['read']['notes']}
    need(set(notes) == {notebook['id'], archive['noteId']} and notes[notebook['id']]['title'] == TITLE and notes[notebook['id']]['text'] == MARKDOWN
         and notes[notebook['id']]['sourceId'] == '' and notes[archive['noteId']]['sourceId'] == fixture['textId']
         and notes[archive['noteId']]['text'] == EDITED_ARCHIVE_TEXT, 'archive source and editable note were conflated')
    restart = second['checks']['restart']
    need(restart.get('separateProcess') is True and restart.get('writePid') == first['pid'] and restart.get('deletedCopyStayedDeleted') is True
         and restart['restored']['id'] == notebook['id'] and restart['restored']['text'] == MARKDOWN and restart['restored']['rect'] == persisted_rect
         and restart['archiveNote']['id'] == archive['noteId'] and restart['archiveNote']['text'] == EDITED_ARCHIVE_TEXT, 'restarted notebook UI did not restore the actual durable notes')
    image_file(output, restart['original'], 'notebook-read-original.png')
    need(restart['original']['sha256'] == fixture['image']['sha256'] and restart['original']['id'] == fixture['imageId']
         and exact_file(output, restart['text'], 'notebook-read-original.txt', 'actual owned CaptureArchive file') == ARCHIVE_TEXT.encode(), 'restart changed the archive originals')
    need(read(output / 'notebook-archive-readback.json') == {'ids': sorted([fixture['imageId'], fixture['textId']]), 'deletedId': edited['id'], 'deletedExists': False}, 'independent archive deletion/originals readback differs')
    welcome = read(output / 'mouse-660-welcome-receipt.json')
    need(welcome.get('completed') is True and welcome.get('packaged') is True and welcome.get('version') == support.VERSION
         and welcome.get('pid') == first['pid'] and welcome.get('executableSha256') == summary['installed']['executableSha256']
         and welcome.get('action') == 'dismiss' and welcome.get('nonGateWebContents') == 0
         and welcome.get('selectorBefore') == welcome.get('selectorAfter'), 'fresh native notebook welcome was bypassed')
    avatar = read(output / ('mouse-660-avatar-prompt-' + str(first['pid']) + '.json'))
    need(avatar.get('passed') is True and avatar.get('pid') == first['pid'] and avatar.get('source') == binding and avatar.get('execution') == execution
         and avatar.get('before', {}).get('avatarChoicePending') is True and avatar.get('after', {}).get('avatarChoicePending') is False
         and avatar.get('selectorBefore') == avatar.get('selectorAfter'), 'fresh native notebook avatar prompt was bypassed')
    for prompt in (welcome, avatar):
        need(prompt.get('nativeInputs') and all(row.get('source') == 'User32' and row.get('posted') is True
             and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True for event in row.get('events', []))
             for row in prompt['nativeInputs']), 'native first-run click proof missing')
    capture64 = module('mouse664_windows_capture_reader', 'mouse665-windows-capture-evidence.py')
    capture64.verify_native(output, first)
    need(summary.get('capture64') == identity(output / 'tools64-capture.json'), 'Windows65 capture proof binding missing')
    preservation = module('windows65_capture_preservation', 'mouse665-windows-capture-preservation-evidence.py')
    preservation.verify_native(output, first)
    proof = identity(output / 'capture-preservation65.json')
    need(summary.get('capturePreservation65') == proof and first.get('checks', {}).get('capturePreservation') ==
         {'file': proof['name'], 'size': proof['size'], 'sha256': proof['sha256'], 'passed': True},
         'first-screen preservation proof is not bound to the actual notebook writer')
    module('windows65_room_capacity', 'mouse665-windows-room-capacity-evidence.py').verify(output, first, binding, execution)
    need(summary.get('roomCapacity65') == identity(output / 'room-capacity65.json'), 'native room capacity proof binding missing')
    return summary


def run(args):
    need(sys.platform == 'win32' and platform.machine().lower() in ('amd64', 'x86_64') and os.environ.get('CI') == 'true', 'real Windows x64 CI required')
    package, tree, output = Path(args.package).resolve(), Path(args.source_tree).resolve(), Path(args.output).resolve()
    binding = support.source_identity(args.source, args.run, args.attempt)
    execution = support.execution_identity(binding, os.environ)
    need(package.name == support.PACKAGE and subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() == args.source,
         'exact source checkout and Windows65 EXE required')
    executable = Path(args.executable).resolve()
    need(executable.name == 'Mouse Browser.exe' and executable.is_file(), 'exact installed Windows executable required')
    need(not output.exists(), 'fresh notebook evidence output required')
    output.mkdir(parents=True)
    root = Path(tempfile.mkdtemp(prefix='mouse65-windows-notebook-', dir=os.environ['RUNNER_TEMP']))
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), support.Fixture)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    summary = {'schema': 1, 'passed': False, 'fixtureOnly': True, 'physicalUserDeviceVerified': False,
               'source': binding, 'execution': execution, 'package': identity(package), 'sourceFileHashes': source_hashes(tree), 'processes': {}}
    try:
        inspection = support.inspect_package(executable.parent, tree, output)
        summary['installed'] = {'executableSha256': digest(executable), 'asarSha256': inspection['installedAsar']['sha256'],
                                'nativeAddonSha256': inspection['nativeAddon']['sha256']}
        profile = root / 'Profile'
        seeded = support.seed(profile, f'http://127.0.0.1:{server.server_port}/owned-profile', uuid.uuid4().hex)
        env = support.owned_environment(profile, tree)
        (output / 'owned-archive-source.png').write_bytes(image_fixture())
        fixture = {'title': TITLE, 'markdown': MARKDOWN, 'archiveText': ARCHIVE_TEXT, 'editedArchiveText': EDITED_ARCHIVE_TEXT,
                   'image': identity(output / 'owned-archive-source.png')}
        write(output / 'notebook-fixture.json', fixture)
        config_file = root / 'notebook-config.json'
        write(config_file, {'schema': 1, 'version': support.VERSION, 'fixtureOnly': True, 'profile': str(profile), 'output': str(output),
                            'source': binding, 'execution': execution, 'package': summary['package'], 'installed': summary['installed'], **seeded, **fixture})
        env.update(MOUSE_665_MENU_CAPTURE_DRIVER=str(tree / 'tools/mouse665-windows-menu-capture.py'), MOUSE_662_NOTEBOOK_CONFIG=str(config_file), MOUSE_664_WINDOWS_CONFIG=str(config_file), MOUSE_664_NATIVE_TYPING='1')
        for mode, flag, budget in [('write', '--mouse-662-notebook-smoke', WRITE_TIMEOUT), ('read', '--mouse-662-notebook-read', 120)]:
            summary['processes'][mode] = support.command([executable, flag], output, env, output, 'notebook-' + mode,
                                                         budget, 'MOUSE_662_NOTEBOOK_' + mode.upper() + '_PASS')
        shutil.copyfile(profile / 'mouse-notebook/notes.json', output / 'notebook-profile-readback.json')
        result = read(output / 'notebook-write.json')
        deleted = result['checks']['archive']['deletedId']
        index = read(profile / 'capture-archive-test/index.json')
        write(output / 'notebook-archive-readback.json', {'ids': sorted(row['id'] for row in index['items']), 'deletedId': deleted,
                                                        'deletedExists': (profile / 'capture-archive-test' / (deleted + '.png')).exists()})
        shutil.copyfile(profile / 'mouse-660-welcome-receipt.json', output / 'mouse-660-welcome-receipt.json')
        summary['capture64'] = identity(output / 'tools64-capture.json')
        summary['capturePreservation65'] = identity(output / 'capture-preservation65.json')
        summary['roomCapacity65'] = identity(output / 'room-capacity65.json')
        summary['passed'] = True
        summary['finishedAt'] = datetime.now(timezone.utc).isoformat()
        summary['artifacts'] = inventory(output)
        write(output / 'notebook-summary.json', summary)
        verify(output, package, tree, binding, execution)
        print('MOUSE_665_WINDOWS_NOTEBOOK_PASS', flush=True)
    except Exception as error:
        summary['passed'] = False
        summary['failure'] = str(error)
        write(output / 'notebook-summary.json', summary)
        raise
    finally:
        server.shutdown()
        server.server_close()
        shutil.rmtree(root, ignore_errors=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('package', 'output', 'source-tree', 'source', 'run', 'attempt'):
        parser.add_argument('--' + name, required=True)
    parser.add_argument('--executable')
    parser.add_argument('--verify-only', action='store_true')
    args = parser.parse_args()
    if args.verify_only:
        binding = support.source_identity(args.source, args.run, args.attempt)
        verify(args.output, args.package, args.source_tree, binding, support.execution_identity(binding, os.environ))
        print('MOUSE_665_WINDOWS_NOTEBOOK_EVIDENCE_PASS')
    else:
        need(args.executable, '--executable is required for actual installed acceptance')
        run(args)


if __name__ == '__main__':
    main()
