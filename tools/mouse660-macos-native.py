#!/usr/bin/env python3
"""Install the exact Mac60 DMG and verify retired Port, file-only Flash and retained Mac data.

Checks use an owned HTTP page and actual native UI input. The independent
58→59 gate verifies replacement of the published predecessor.
"""
from __future__ import annotations
import argparse
import binascii
from collections import Counter
from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import http.server
import json
import math
import os
from pathlib import Path, PurePosixPath
import platform
import plistlib
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
import uuid

VERSION = '6.0.60'
PACKAGE = 'Mouse-Browser-6.0.60-mac-arm64.dmg'
OWNED_FILES = ['desktop/mouse-main.cjs', 'desktop/mouse-main-window.cjs', 'desktop/mouse-preload.cjs', 'desktop/mouse-pane-focus.cjs', 'desktop/mouse-desktops.cjs', 'desktop/mouse-chrome-material.cjs', 'desktop/mouse-native-menu.mm', 'desktop/mouse660-build.cjs', 'desktop/mouse-660-ui-smoke.cjs', 'desktop/mouse-660-glass-smoke.cjs', 'desktop/mouse-660-welcome-smoke.cjs', 'desktop/mouse-660-glass-capture.cjs', 'desktop/mouse-645-account-smoke.cjs', 'desktop/mouse-smoke-hit-target.cjs', 'desktop/mouse-633-smoke-helpers.cjs', 'desktop/mouse/index.html', 'desktop/mouse/browser.js', 'desktop/mouse/desktops.js', 'desktop/mouse/temperature.js', 'desktop/mouse/appearance.js', 'desktop/mouse/chrome-glass.js', 'desktop/mouse/chrome-glass.css', 'desktop/mouse/room-surface.js', 'desktop/mouse/room-surface.css', 'desktop/mouse/chrome-surface-settings.js', 'desktop/mouse/settings-panel.js', 'desktop/mouse/input-language-ui.js', 'desktop/mouse/mouse-613-ui.js', 'desktop/mouse/mouse-616-ui.js', 'desktop/mouse/mac-workspace-polish.css', 'desktop/mouse/settings-overlay.js', 'desktop/mouse/settings-overlay.css', 'desktop/package-lock.json', 'tools/mouse660-macos-native.py', 'desktop/mouse-660-connections-smoke.cjs', 'desktop/mouse-flash.cjs', 'desktop/mouse-flash-preload.cjs', 'desktop/mouse-flash-files.cjs', 'desktop/mouse-flash-accounts.cjs', 'desktop/mouse-flash-contacts.cjs', 'desktop/mouse-flash-inbox.cjs', 'desktop/mouse-flash-request-crypto.cjs', 'desktop/mouse-flash-request-store.cjs', 'desktop/mouse-flash-requests.cjs', 'desktop/mouse-account-client.cjs', 'desktop/mouse-646-downloads.cjs', 'desktop/mouse-browsing.cjs', 'desktop/mouse/browsing.js', 'desktop/mouse-settings-overlay.cjs', 'desktop/mouse-config-sync.cjs', 'desktop/mouse-sync-schema.cjs', 'desktop/mouse/flash-sidebar.js', 'desktop/mouse/i18n.js', 'desktop/mouse/layout-history.js', 'desktop/mouse/address-tools.js', 'desktop/mouse/chrome-icons.js', 'desktop/mouse/chrome-icons-ui.js', 'desktop/mouse/icons/mingcute-sources.json', 'desktop/mouse/icons/mingcute-LICENSE.txt', 'desktop/mouse/icons/mingcute-NOTICE.txt', 'desktop/mouse/connections-inbox.js', 'desktop/mouse/connections-inbox.css', 'desktop/mouse/flash/flash.js', 'desktop/mouse/flash/index.html', 'desktop/mouse/flash/connection-ui.js', 'desktop/mouse/flash/connection-ui.css', 'tools/mouse-flash-broker.cjs', 'tools/mouse-flash-stun-fixture.cjs', 'desktop/mouse-search.cjs', 'desktop/mouse-search-suggestions.cjs', 'desktop/mouse/account-ui.js', 'desktop/mouse/search-suggestions.js', 'desktop/mouse/start.js']
RETIRED_RUNTIME = re.compile(r'^/(?:mouse-(?:port|tv|home-share)[^/]*|mouse/(?:port[^/]*|home-share-indicator[^/]*)(?:/|$)|mouse/tv(?:[-.]|/|$)|mouse/flash/(?:home-share|port-viewer)(?:[-.]|/)|node_modules/(?:werift|werift-[^/]*)(?:/|$))')

def retired_runtime(name):
    return RETIRED_RUNTIME.search(name) is not None

def need(value, message):
    if not value:
        raise ValueError('Mac60 native: ' + message)

def digest(file):
    with Path(file).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def identity(file):
    file = Path(file)
    need(file.is_file() and not file.is_symlink(), 'regular file required: ' + str(file))
    return {'name': file.name, 'size': file.stat().st_size, 'sha256': digest(file)}

def read(file):
    file = Path(file)
    need(file.is_file() and not file.is_symlink() and file.stat().st_size <= 32 * 1024**2, 'bounded JSON required')
    def unique(pairs):
        result = dict(pairs)
        need(len(result) == len(pairs), 'duplicate JSON key')
        return result
    return json.loads(file.read_text(encoding='utf-8'), object_pairs_hook=unique,
                      parse_constant=lambda _: need(False, 'non-finite JSON number'))

def write(file, value):
    Path(file).write_text(json.dumps(value, indent=2, ensure_ascii=False, allow_nan=False) + '\n', encoding='utf-8')

def source_identity(source, run, attempt):
    need(re.fullmatch(r'[a-f0-9]{40}', source or '') and re.fullmatch(r'[1-9][0-9]*', str(run))
         and re.fullmatch(r'[1-9][0-9]*', str(attempt)), 'exact source/run/attempt required')
    return {'sha': source, 'runId': str(run), 'attempt': str(attempt)}

OWNED_FILES += ['desktop/mouse/room-tabs.js', 'desktop/mouse/room-tabs.css',
                'desktop/mouse/activity-feedback.js', 'desktop/mouse/start.css',
                'desktop/mouse/update-burrow.js', 'desktop/mouse/update-burrow.css', 'desktop/mouse/flash/flash.css',
                'desktop/mouse-637-update-ui-smoke.cjs', 'tools/mouse-room-tabs-ui-check.cjs']

MATERIAL_DOMAIN = 'com.apple.universalaccess'
MATERIAL_KEY = 'reduceTransparency'

def material_preference():
    result = subprocess.run(['/usr/bin/defaults', 'export', MATERIAL_DOMAIN, '-'],
                            check=True, capture_output=True, timeout=10)
    need(len(result.stdout) <= 1024 * 1024, 'unbounded accessibility preferences')
    values = plistlib.loads(result.stdout)
    need(isinstance(values, dict), 'accessibility preference domain is not a dictionary')
    present, value = MATERIAL_KEY in values, values.get(MATERIAL_KEY)
    need(not present or type(value) is bool, 'Reduce Transparency preference is not a Boolean')
    return {'keyPresent': present, 'value': value}

def material_native_preference():
    # A new AppKit process reads the effective OS setting, independently of defaults.
    result = subprocess.run(['/usr/bin/xcrun', 'swift', '-e',
        'import AppKit; print(NSWorkspace.shared.accessibilityDisplayShouldReduceTransparency ? "true" : "false")'],
        check=True, capture_output=True, timeout=30)
    value = result.stdout.strip()
    need(value in (b'true', b'false'), 'AppKit Reduce Transparency readback is not a Boolean')
    return value == b'true'

def material_snapshot():
    return {**material_preference(), 'nativeReducedTransparency': material_native_preference()}

def write_material_preference(value):
    subprocess.run(['/usr/bin/defaults', 'write', MATERIAL_DOMAIN, MATERIAL_KEY, '-bool',
                    'true' if value else 'false'], check=True, capture_output=True, timeout=10)

@contextmanager
def material_fixture(output):
    # GitHub's disposable Mac image deliberately enables Reduce Transparency:
    # actions/runner-images@019926a6599fc2a2d86d8a85b0ab85e507b1923f
    # images/macos/scripts/build/configure-system.sh:19-21.
    need(sys.platform == 'darwin' and platform.machine() == 'arm64' and os.environ.get('CI') == 'true'
         and os.environ.get('GITHUB_ACTIONS') == 'true' and os.environ.get('RUNNER_ENVIRONMENT') == 'github-hosted',
         'material fixture requires actual arm64 macOS on ephemeral GitHub-hosted CI')
    need((os.environ.get('GITHUB_REPOSITORY'), os.environ.get('GITHUB_REF')) in (
        ('jeep-jim/OSMINOG', 'refs/heads/mouse/ui60-port-retirement'),
        ('jeep-jim/OSMINOG', 'refs/heads/mouse/macos-room-overflow'),
        ('jeep-jim/OSMINOG-Releases', 'refs/heads/mouse/publish60-ui')),
        'material fixture requires the guarded source or publisher workflow')
    execution = source_identity(os.environ.get('GITHUB_SHA'), os.environ.get('GITHUB_RUN_ID'), os.environ.get('GITHUB_RUN_ATTEMPT'))
    original = material_snapshot()
    receipt = {'schema': 1, 'fixtureOnly': True, 'execution': execution,
               'domain': MATERIAL_DOMAIN, 'key': MATERIAL_KEY, 'original': original,
               'prepared': None, 'restored': None, 'restorationVerified': False}
    file = Path(output) / 'material-fixture.json'
    write(file, receipt)
    try:
        write_material_preference(False)
        receipt['prepared'] = material_snapshot()
        write(file, receipt)
        need(receipt['prepared'] == {'keyPresent': True, 'value': False, 'nativeReducedTransparency': False},
             'CI display fixture did not disable Reduce Transparency in defaults and AppKit')
        yield receipt
    finally:
        # Also restore after a partial defaults write, failed readback or app failure.
        try:
            if original['keyPresent']:
                write_material_preference(original['value'])
            elif material_preference()['keyPresent']:
                subprocess.run(['/usr/bin/defaults', 'delete', MATERIAL_DOMAIN, MATERIAL_KEY],
                               check=True, capture_output=True, timeout=10)
            receipt['restored'] = material_snapshot()
            need(receipt['restored'] == original, 'CI display preference restoration differs from its typed baseline')
            receipt['restorationVerified'] = True
        except Exception as error:
            receipt['restorationError'] = str(error)
            raise
        finally:
            write(file, receipt)

def verify_material_fixture(output, execution):
    material = read(Path(output) / 'material-fixture.json')
    def snapshot(value):
        return isinstance(value, dict) and set(value) == {'keyPresent', 'value', 'nativeReducedTransparency'} \
            and type(value['keyPresent']) is bool and type(value['nativeReducedTransparency']) is bool \
            and (type(value['value']) is bool if value['keyPresent'] else value['value'] is None)
    original, prepared, restored = (material.get(key) for key in ('original', 'prepared', 'restored'))
    need(material.get('schema') == 1 and material.get('fixtureOnly') is True and material.get('execution') == execution
         and material.get('domain') == MATERIAL_DOMAIN and material.get('key') == MATERIAL_KEY
         and all(snapshot(value) for value in (original, prepared, restored))
         and prepared == {'keyPresent': True, 'value': False, 'nativeReducedTransparency': False}
         and restored == original and material.get('restorationVerified') is True
         and 'restorationError' not in material, 'CI display fixture lacks verified native preparation and exact restoration')

def fingerprints(source_tree):
    return {name: digest(Path(source_tree) / name) for name in OWNED_FILES}

def inventory(output):
    rows = []
    for file in sorted(Path(output).rglob('*')):
        need(not file.is_symlink(), 'linked proof path')
        if file.is_dir() or file.name == 'summary.json' and file.parent == Path(output):
            continue
        need(file.is_file() and file.stat().st_size <= 64 * 1024**2, 'unbounded proof file')
        rows.append({'file': file.relative_to(output).as_posix(), **identity(file)})
    need(1 <= len(rows) <= 100, 'missing/bloated proof inventory')
    return rows

def command(argv, cwd, env, output, name, timeout, marker=None):
    log = output / (name + '.log')
    started = time.monotonic()
    with log.open('w', encoding='utf-8') as stream:
        child = subprocess.Popen([str(a) for a in argv], cwd=cwd, env=env, stdout=stream, stderr=subprocess.STDOUT)
        try:
            code = child.wait(timeout=timeout)
        finally:
            if child.poll() is None:
                child.kill()
                child.wait(timeout=15)
    content = log.read_text(encoding='utf-8', errors='replace')
    print(content[-16000:], flush=True)
    need(code == 0 and (marker is None or marker in content.splitlines()), 'process failed: ' + name)
    return {'pid': child.pid, 'exitCode': code, 'elapsedMs': round((time.monotonic() - started) * 1000),
            'log': log.name, 'logSha256': digest(log), 'requiredMarker': marker}

def install(package, root):
    mount, target = root / 'mount', root / 'Installed' / 'Mouse Browser.app'
    mount.mkdir()
    subprocess.run(['/usr/bin/hdiutil', 'attach', str(package), '-nobrowse', '-readonly', '-mountpoint', str(mount)], check=True, timeout=60)
    try:
        source = mount / 'Mouse Browser.app'
        subprocess.run(['/usr/bin/codesign', '--verify', '--deep', '--strict', str(source)], check=True, timeout=60)
        actual = subprocess.check_output(['/usr/libexec/PlistBuddy', '-c', 'Print :CFBundleShortVersionString', str(source / 'Contents/Info.plist')], text=True).strip()
        need(actual == VERSION, 'mounted package version differs')
        target.parent.mkdir()
        subprocess.run(['/usr/bin/ditto', str(source), str(target)], check=True, timeout=90)
        subprocess.run(['/usr/bin/codesign', '--verify', '--deep', '--strict', str(target)], check=True, timeout=60)
    finally:
        subprocess.run(['/usr/bin/hdiutil', 'detach', str(mount)], check=True, timeout=30)
    executable = target / 'Contents/MacOS/Mouse Browser'
    need(subprocess.check_output(['/usr/bin/lipo', '-archs', str(executable)], text=True).strip() == 'arm64', 'installed architecture differs')
    return target, executable

def inspect_package(target, source_tree, output):
    asar = target / 'Contents/Resources/app.asar'
    need(not (target / 'Contents/Resources/port-tools').exists(), 'retired phone tools were shipped')
    code = """const a=require('@electron/asar'),crypto=require('node:crypto');
const file=process.argv[1],names=JSON.parse(process.argv[2]);
console.log(JSON.stringify({files:a.listPackage(file),hashes:Object.fromEntries(names.map(n=>[n,crypto.createHash('sha256').update(a.extractFile(file,n)).digest('hex')]))}));"""
    names = [name.removeprefix('desktop/') for name in OWNED_FILES if name.startswith('desktop/') and name not in
             ('desktop/mouse660-build.cjs', 'desktop/package-lock.json', 'desktop/mouse-native-menu.mm')]
    data = json.loads(subprocess.check_output(['node', '-e', code, str(asar), json.dumps(names)], cwd=source_tree / 'desktop', text=True, timeout=60))
    need(not any(retired_runtime(name) for name in data['files']), 'retired desktop Port/TV runtime exists in app.asar')
    for name, value in data['hashes'].items():
        need(value == digest(source_tree / 'desktop' / name), 'installed source differs: ' + name)
    need('/mouse-flash.cjs' in data['files'] and '/mouse-desktops.cjs' in data['files'], 'retained browser services missing')
    info = plistlib.loads((target / 'Contents/Info.plist').read_bytes())
    need('_mousetv._tcp' not in info.get('NSBonjourServices', []), 'TV discovery still declared')
    proof = {'pass': True, 'retiredPhoneRuntimeAbsent': True, 'retiredDesktopPortRuntimeAbsent': True, 'homePortAbsent': True,
             'bonjourTvAbsent': True, 'flashAndProfilesPresent': True,
             'installedAsar': identity(asar), 'sourceFileHashes': data['hashes'], 'files': data['files']}
    write(output / 'package-inspection.json', proof)
    return proof

class Fixture(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path not in ('/owned-profile', '/owned-port-peer'):
            self.send_error(404)
            return
        body = b'<!doctype html><meta charset="utf-8"><title>Mouse60 owned profile fixture</title><style>body{background:#173c42;color:#fff;font:24px sans-serif;padding:48px;min-height:240vh}</style><h1>Mouse60 profile fixture</h1><p>Owned local page. No external site or television.</p><script>globalThis.mouse660Fixture=true</script>'
        if self.path == '/owned-port-peer':
            body = body.replace(b'#173c42', b'#1747a8').replace(b'Mouse60 profile fixture', b'Mouse60 owned Port peer')
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, *_args):
        pass

def seed(profile, url, marker):
    profile.mkdir(mode=0o700)
    page_id, secondary_id, outside_id, retired_id = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4()), 'port-' + str(uuid.uuid4())
    tree = {'axis': 'x', 'ratio': 0.5, 'a': {'id': 'p1'}, 'b': {'id': 'p2'}}
    layout = {'tree': tree, 'slots': {'p1': page_id, 'p2': secondary_id}, 'active': 'p1', 'tabOrder': [page_id, secondary_id, outside_id, retired_id]}
    room_name = 'Mouse60 preserved room'
    workspace = {'browserSessions': {'trader-os-main': [{'id': tab_id, 'url': url, 'lane': 'main'} for tab_id in (page_id, secondary_id, outside_id)]},
                 'quadroPreferences': {**layout, 'desktopId': 'desk-3', 'locale': 'ru', 'theme': 'dark'},
                 'mouseDesktopsV1': {'schema': 2, 'active': 'desk-3', 'members': {page_id: 'desk-3', secondary_id: 'desk-3', outside_id: 'desk-3', retired_id: 'desk-3'},
                                     'items': [{'id': 'desk-3', 'name': room_name, 'layout': layout}]},
                 'mouse660OwnedMarker': marker}
    write(profile / 'workspace.json', workspace)
    return {'pageId': page_id, 'outsideId': outside_id, 'retiredId': retired_id, 'roomName': room_name}

def validate_png(raw, width, height, minimum_bytes=10000):
    need(minimum_bytes < len(raw) <= 32 * 1024**2 and raw[:8] == b'\x89PNG\r\n\x1a\n', 'bounded complete screenshot required')
    at, kinds, image_bytes = 8, [], 0
    while at + 12 <= len(raw):
        length = struct.unpack('>I', raw[at:at + 4])[0]
        need(length <= 32 * 1024**2 and at + 12 + length <= len(raw), 'invalid PNG chunk')
        kind, data = raw[at + 4:at + 8], raw[at + 8:at + 8 + length]
        checksum = struct.unpack('>I', raw[at + 8 + length:at + 12 + length])[0]
        need((binascii.crc32(kind + data) & 0xffffffff) == checksum, 'PNG checksum differs')
        kinds.append(kind)
        if len(kinds) == 1:
            need(kind == b'IHDR' and length == 13 and struct.unpack('>II', data[:8]) == (width, height), 'PNG dimensions differ')
        if kind == b'IDAT':
            image_bytes += length
        at += length + 12
        if kind == b'IEND':
            need(length == 0 and at == len(raw), 'PNG trailing data')
            break
    need(kinds and kinds[-1] == b'IEND' and image_bytes > 0 and at == len(raw), 'incomplete PNG')

def verify_glass_presentation(image):
    proof = image.get('presentation', {})
    need(proof.get('clock') == 'node performance.now milliseconds' and proof.get('budgetMs') == 5000,
         'Glass capture ordering/budget evidence is missing')
    times = [proof.get(key) for key in ('startedAt', 'framesStartedAt', 'framesCompletedAt', 'nativeStartedAt', 'nativeCompletedAt', 'shellStartedAt', 'shellCompletedAt', 'finishedAt')]
    need(all(type(value) in (int, float) and math.isfinite(value) for value in times)
         and times == sorted(times) and times[1] < times[2] and times[3] < times[4] and times[5] < times[6]
         and times[-1] - times[0] < 5000, 'Glass reference preceded or outlived the first native capture')
    scene = proof.get('before', {})
    need(scene and scene == proof.get('afterFrames') == proof.get('afterNative') == proof.get('afterShell'), 'Glass capture changed its actual owned scene')
    frames = proof.get('rendererFrames')
    need(proof.get('framesSource') == 'renderer requestAnimationFrame after settled drawer' and type(frames) is list
         and len(frames) == 2 and all(type(value) in (int, float) and math.isfinite(value) for value in frames)
         and frames[1] > frames[0], 'Two settled renderer frames were not observed before native capture')
    source = re.fullmatch(r'window:(\d+):.*', str(scene.get('source', '')))
    need(source and int(source.group(1)) == image.get('windowNumber') == scene.get('windowNumber')
         and scene.get('pid') == image.get('pid') and scene.get('bounds') == scene.get('contentBounds'),
         'Glass capture does not identify the same owned NSWindow')
    material = scene.get('material', {})
    need(material.get('windowNumber') == image['windowNumber'] and material.get('pid') == image['pid']
         and material.get('captureAlreadyAllowed') is True, 'Glass native capture ownership/authorization differs')
    need(proof.get('native') == {key: image[key] for key in ('name', 'sha256', 'size', 'width', 'height', 'source', 'windowNumber', 'pid')},
         'Glass comparison replaced the original native PNG')
    reference = image.get('reference', {})
    need(proof.get('reference') == reference and reference.get('source') == 'owned shell capturePage after first native frame'
         and reference.get('webContentsId') == scene.get('webContentsId'), 'Glass shell reference ownership differs')
    ui = scene.get('ui', {})
    need(all(ui.get(key) is True for key in ('open', 'held', 'settled')), 'Glass drawer was not settled during its captures')
    comparison = proof.get('comparison', {})
    need(comparison.get('schema') == 1 and comparison.get('matched') is True and comparison.get('tolerance') == 2
         and comparison.get('source') == 'first native frame compared with later opaque shell foreground'
         and comparison.get('viewport') == ui.get('viewport'), 'First native Glass image does not show the current drawer foreground')
    viewport = ui.get('viewport', {})
    need(all(type(viewport.get(key)) in (int, float) and math.isfinite(viewport[key]) and viewport[key] > 0 for key in ('width', 'height'))
         and all(type(reference.get(key)) is int and reference[key] > 0 for key in ('width', 'height')),
         'Glass image/viewport dimensions are invalid')
    expected_scale = {'referenceX': reference['width'] / viewport['width'], 'referenceY': reference['height'] / viewport['height'],
                      'nativeX': image['width'] / viewport['width'], 'nativeY': image['height'] / viewport['height']}
    need(comparison.get('scale') == expected_scale
         and abs(expected_scale['referenceX'] - expected_scale['referenceY']) < .00001
         and abs(expected_scale['nativeX'] - expected_scale['nativeY']) < .00001, 'Glass bitmap mapping differs from the owned window')
    regions, observed = ui.get('regions', []), comparison.get('regions', [])
    selectors = ['#desktop-tray .desk-title strong', '#desk-modes-button']
    need(len(regions) == len(observed) == 2 and [row.get('selector') for row in regions] == selectors,
         'Actual drawer foreground regions are missing')
    for expected, row in zip(regions, observed):
        need(row.get('selector') == expected['selector'] and row.get('bounds') == expected.get('bounds')
             and row.get('foreground') == expected.get('foreground') and expected.get('visible') is True
             and expected.get('opacity') == 1 and len(row.get('foreground', [])) == 4 and row['foreground'][3] == 255,
             'Glass foreground reference is not the actual opaque drawer control')
        need(row.get('matched') is True and row.get('minimumInk') == 16 and row.get('minimumContrast') == 16
             and type(row.get('referenceInk')) is int and row['referenceInk'] >= 16
             and type(row.get('contrastSamples')) is int and row['contrastSamples'] >= 16
             and type(row.get('missingInk')) is int and row['missingInk'] == 0
             and type(row.get('contrastMismatches')) is int and row['contrastMismatches'] == 0,
             'First native Glass image lacks the actual opaque drawer glyph pattern')
    return reference

def verify_connections(output, summary, binding, execution):
    profile = {'v': 1, 'mode': 'latest-frame', 'maxBytes': 786432, 'maxWidth': 1920,
               'maxHeight': 1920, 'maxImages': 12, 'fps': 10}
    reports = {}
    for mode in ('write', 'read'):
        report = read(output / ('connections-' + mode + '.json'))
        process = summary['processes']['connections' + mode.title()]
        reports[mode] = report
        need(report.get('schema') == 1 and report.get('pass') is True and report.get('mode') == mode
             and report.get('version') == VERSION and report.get('platform') == 'darwin' and report.get('arch') == 'arm64'
             and report.get('packaged') is True and report.get('actualInstalled') is True and report.get('fixtureOnly') is True
             and report.get('physicalUserDevicesVerified') is False, 'installed connection scope differs')
        need(report.get('source') == binding and report.get('execution') == execution and report.get('package') == summary['package']
             and report.get('installed') == summary['installed'], 'connection source/package differs')
        need(type(process.get('pid')) is int and process['pid'] > 0 and report.get('pid') == process['pid']
             and process.get('exitCode') == 0, 'connection process did not finish')
        marker = 'MOUSE_660_CONNECTIONS_' + mode.upper() + '_PASS'
        need(process.get('log') == 'connections-' + mode + '.log' and process.get('requiredMarker') == marker
             and digest(output / process['log']) == process.get('logSha256')
             and marker in (output / process['log']).read_text(encoding='utf-8', errors='replace').splitlines(), 'connection native marker absent')
        checks, history = report.get('checks', {}), report.get('checks', {}).get('history', {})
        need(re.fullmatch(r'flash:[a-f0-9]{32}:[a-f0-9]{32}', history.get('id', '')) is not None
             and history.get('filename') == 'mouse660-owned.txt' and history.get('source') == 'flash'
             and history.get('state') == 'completed' and history.get('size') == len(b'Mouse60 owned Flash receipt\n' * 8192)
             and history.get('sha256') == hashlib.sha256(b'Mouse60 owned Flash receipt\n' * 8192).hexdigest()
             and history.get('afterRelaunch') is (mode == 'read') and history.get('nativeFolderOpened') is True
             and type(history.get('ino')) is int and history['ino'] > 0 and history.get('mtimeMs', 0) > 0,
             'completed Flash receipt/history bytes missing')
        relative = PurePosixPath(history.get('relative', ''))
        need(not relative.is_absolute() and '..' not in relative.parts and relative.name == history['filename'], 'unsafe received-file receipt')
        need(history.get('ui', {}).get('name') == history['filename']
             and 'Флэш' in history['ui'].get('detail', '')
             and history['ui'].get('actions') == ['Открыть', 'Открыть папку'], 'unified Downloads actions absent')
        required = Counter({('main', '#downloads-button'): 1, ('main', '#library-close'): 1,
                            ('main', '.library-row[data-id="' + history['id'] + '"] .library-actions button:nth-child(2)'): 1})
        if mode == 'write':
            flash = checks.get('flash', {})
            need(flash.get('codesEqual') is True and flash.get('codeLength', 0) >= 6 and flash.get('actualDirectRtc') is True
                 and flash.get('sourceBytes') == history['size'] and flash.get('sourceSha256') == history['sha256']
                 and flash.get('completedReceiptFolder') is True and flash.get('nativeFolderResult') == '', 'Flash completion/folder result missing')
            need(flash.get('sender', {}).get('sentBytes', 0) >= history['size'] and flash.get('receiver', {}).get('receivedBytes', 0) >= history['size']
                 and flash['sender'].get('complete') is True and flash['receiver'].get('complete') is True
                 and flash['receiver'].get('direct') and 0 < flash['sender'].get('maxMessage', 0) <= 16384
                 and 0 < flash['receiver'].get('maxMessage', 0) <= 16384, 'Flash bytes did not complete through RTC')
            required.update({('main', '#flash-button'): 2,
                             ('peer', '#code-fallback>summary'): 1, ('peer', '#id-code-create'): 1,
                             ('peer', '#confirm-code'): 1, ('peer', '#choose-folder'): 1, ('peer', '#approve-host'): 1,
                             ('files', '#code-fallback>summary'): 1, ('files', '#id-code-join'): 1, ('files', '#confirm-code'): 1,
                             ('files', '#approve-receiver'): 1, ('files', '#open-received-folder'): 1})
        else:
            need(checks.get('actualProcessRestart') is True, 'Downloads were not checked after process restart')
        inputs = report.get('nativeInputs', [])
        need(Counter((row.get('surface'), row.get('selector')) for row in inputs) == required,
             'new connection native actions differ from required visible controls')
        for row in inputs:
            need(row.get('source') == 'CGEvent' and row.get('pid') == process['pid'] and row.get('posted') is True
                 and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True
                         and event.get('selector') == row.get('selector') for event in row.get('events', [])), 'connection native input was not trusted/observed')
        images = report.get('captures', [])
        expected = {mode + '-flash-downloads.png'}
        need(len(images) == len(expected) and {image.get('name') for image in images} == expected, 'Port/Downloads native captures absent')
        for image in images:
            need(image.get('source') == 'installed owned WebContents.capturePage' and 300 <= image.get('width', 0) <= 8192
                 and 300 <= image.get('height', 0) <= 8192 and identity(output / image['name']) == {key: image[key] for key in ('name', 'size', 'sha256')},
                 'owned connection screenshot bytes differ')
            validate_png((output / image['name']).read_bytes(), image['width'], image['height'], minimum_bytes=1000)
    need({**reports['read']['checks']['history'], 'afterRelaunch': False} == reports['write']['checks']['history']
         and reports['write']['pid'] != reports['read']['pid'], 'verified received file/history changed across real process restart')
    need(len({summary['processes'][key]['pid'] for key in ('write', 'read', 'connectionsWrite', 'connectionsRead')}) == 4,
         'installed UI/connection checks did not use distinct actual processes')

def verify(output, package=None, source_tree=None, expected=None):
    output = Path(output).resolve()
    summary = read(output / 'summary.json')
    need(summary.get('schema') == 1 and summary.get('status') == 'PASS' and summary.get('version') == VERSION,
         'candidate summary did not pass')
    need(summary.get('platform') == 'darwin' and summary.get('arch') == 'arm64' and summary.get('actualInstalled') is True
         and summary.get('physicalTVVerified') is False and summary.get('actual59Upgrade') is False, 'incorrect scope/host claim')
    binding = source_identity(**{'source': summary['source']['sha'], 'run': summary['source']['runId'], 'attempt': summary['source']['attempt']})
    execution = source_identity(summary.get('execution', {}).get('sha'), summary.get('execution', {}).get('runId'), summary.get('execution', {}).get('attempt'))
    need(expected is None or expected == binding, 'source identity differs')
    need(summary.get('artifacts') == inventory(output), 'proof raw bytes differ from inventory')
    if package:
        need(summary.get('package') == identity(package), 'candidate DMG differs from installed evidence')
    if source_tree:
        need(summary.get('sourceFileHashes') == fingerprints(source_tree), 'verification sources differ')
    verify_material_fixture(output, execution)
    package_proof = read(output / 'package-inspection.json')
    need(package_proof.get('pass') is True and package_proof.get('retiredPhoneRuntimeAbsent') is True
         and package_proof.get('flashAndProfilesPresent') is True
         and package_proof.get('retiredDesktopPortRuntimeAbsent') is True and package_proof.get('homePortAbsent') is True
         and package_proof.get('bonjourTvAbsent') is True, 'runtime retirement/file-only Flash inspection failed')
    files = package_proof.get('files')
    need(type(files) is list and 1 <= len(files) <= 100000 and all(type(name) is str for name in files), 'invalid installed file inventory')
    need(not any(retired_runtime(name) for name in files) and '/mouse-flash.cjs' in files and '/mouse-desktops.cjs' in files,
         'installed runtime inventory differs')
    need(package_proof['installedAsar']['sha256'] == summary['installed']['asarSha256'], 'installed ASAR is not bound')
    need(package_proof['sourceFileHashes'] == {name.removeprefix('desktop/'): value for name, value in summary['sourceFileHashes'].items()
         if name.startswith('desktop/') and name not in ('desktop/mouse660-build.cjs', 'desktop/package-lock.json', 'desktop/mouse-native-menu.mm')}, 'installed code differs from reviewed source')
    reports = {}
    for mode in ('write', 'read'):
        report, process = read(output / ('installed-' + mode + '.json')), summary['processes'][mode]
        reports[mode] = report
        need(report.get('pass') is True and report.get('mode') == mode and report.get('version') == VERSION
             and report.get('platform') == 'darwin' and report.get('arch') == 'arm64' and report.get('packaged') is True
             and report.get('actualInstalled') is True and report.get('fixtureOnly') is True
             and report.get('physicalTVVerified') is False and report.get('actual59Upgrade') is False, 'installed report scope differs')
        need(report.get('source') == binding and report.get('execution') == execution and report.get('package') == summary['package']
             and report.get('installed') == summary['installed'], 'installed report source/package identity differs')
        need(type(process.get('pid')) is int and process['pid'] > 0 and process['exitCode'] == 0 and report.get('pid') == process['pid'], 'installed process receipt differs')
        log = output / process['log']
        need(process['log'] == 'installed-' + mode + '.log' and digest(log) == process['logSha256']
             and process['requiredMarker'] == 'MOUSE_660_UI_NATIVE_' + mode.upper() + '_PASS'
             and process['requiredMarker'] in log.read_text(encoding='utf-8', errors='replace').splitlines(), 'installed process marker missing')
        checks = report.get('checks', {})
        need(checks.get('legacyPaneReconciled', {}).get('ordinaryPageRestored') is True
             and checks['legacyPaneReconciled'].get('customMarkerPreserved') is True, 'profile migration check absent')
        need(checks.get('profilePersistence', {}).get('cookie') is True and checks['profilePersistence'].get('localStorage') is True
             and checks['profilePersistence'].get('afterRelaunch') == (mode == 'read'), 'profile state did not persist')
        removed = checks.get('portRetirement', {})
        need(all(removed.get(key) is True for key in ('retiredControlsAbsent', 'retiredPreloadApiAbsent', 'retiredAssetsAbsent',
             'tvMenuAbsent', 'homePortAbsent', 'retainedBrowserControls', 'fileOnlyFlashApi')), 'Home Port/retained controls not observed')
        navigation = checks.get('retainedNavigation', {})
        need(all(navigation.get(key) is True for key in ('actualCGEvent', 'lightAndDarkTheme', 'reloadedOwnedPage')),
             'retained native browser actions not observed')
        update_cases = checks.get('updaterUI', [])
        need([case.get('theme') for case in update_cases] == ['dark', 'light'], 'real updater UI was not checked in both themes')
        for case in update_cases:
            before, normal, description, returned = (case.get(key, {}) for key in ('before', 'normal', 'description', 'returned'))
            need(case.get('actualCGEvent') is True and case.get('realUpdaterState') is True
                 and case.get('transportFixture') is False and case.get('installationExercised') is False
                 and case.get('settingsHandoff') == {'settingsOpen': True, 'updateOpen': True, 'updateModal': True}
                 and before == case.get('after') and before.get('ui', {}).get('theme') == case['theme'],
                 'updater replaced real state or did not restore the exact workspace')
            need(len(before.get('pages', [])) >= 2 and all(page.get('visible') is True and page.get('webContentsId')
                 and page.get('page', {}).get('timeOrigin', 0) > 0 and page['page'].get('width', 0) > 0
                 and page['page'].get('height', 0) > 0 for page in before['pages']), 'updater retained-page evidence absent')
            need(normal.get('open') is True and normal.get('modal') is True and normal.get('platform') == 'darwin'
                 and normal.get('textControls') is True and normal.get('theme') == case['theme']
                 and normal.get('appearance') == before['ui']['appearance']
                 and normal.get('phase') in ('current', 'available', 'error')
                 and normal.get('description', {}).get('open') is False and normal.get('logo', {}).get('visible') is True,
                 'updater did not expose its settled real state and original appearance')
            bounds = normal.get('bounds', {})
            cx, cy = bounds.get('x', 0) + bounds.get('width', 0) / 2, bounds.get('y', 0) + bounds.get('height', 0) / 2
            need(bounds.get('width', 0) >= 360 and abs(bounds['width'] - bounds.get('height', 0)) <= 1.1, 'updater circle geometry differs')
            controls = normal.get('controls', [])
            upper = {'#update-minimize', '#update-dialog [data-close-dialog]', '#update-details-toggle'}
            expected = upper | {'#update-check'} | ({'#update-download'} if normal['phase'] == 'available' else set())
            need(len(controls) == 7 and {control.get('selector') for control in controls} == upper | {'#update-download', '#update-install', '#update-open', '#update-check'},
                 'updater control inventory differs')
            for control in controls:
                need(control.get('visible') is (control['selector'] in expected), 'updater state-specific control visibility differs')
                if not control['visible']:
                    continue
                hit = control.get('hit', {})
                need(control.get('disabled') is False and control.get('svgCount') == 1 and control.get('segment') is True
                     and control.get('radius') == '0px' and control.get('clipPath', '').startswith('polygon(')
                     and all(type(control.get(key)) is str and control[key].strip() for key in ('label', 'text', 'arcLabel'))
                     and hit.get('ready') is True, 'updater control is not an exposed annular text segment')
                distance = math.hypot(hit['x'] - cx, hit['y'] - cy)
                need(bounds['width'] * 238 / 600 - 1.1 <= distance <= bounds['width'] / 2 + 1.1
                     and (hit['y'] < cy if control['selector'] in upper else hit['y'] > cy), 'updater control left its upper/lower rim')
            detail, body = description.get('description', {}), description.get('description', {}).get('body', {})
            content = detail.get('content', {}) or {}
            need(description.get('open') is True and description.get('modal') is True and description.get('theme') == case['theme']
                 and description.get('appearance') == before['ui']['appearance'] and detail.get('open') is True
                 and detail.get('expanded') == 'true' and detail.get('paragraphs') == 3 and description.get('logo', {}).get('visible') is False,
                 'native updater information was not displayed')
            need(content.get('width', 0) > 0 and content.get('height', 0) > 0
                 and all(abs(box.get('x', 0) + box.get('width', 0) / 2 - cx) <= 1.1 for box in (body, content))
                 and abs(body.get('y', 0) + body.get('height', 0) / 2 - cy) <= 1.1,
                 'updater description is not centered within the circle')
            if detail.get('scrollHeight', 0) <= detail.get('clientHeight', 0) + 1:
                need(abs(content.get('y', 0) + content['height'] / 2 - cy) <= 1.1, 'updater text is not vertically centered')
            else:
                need(content.get('y', -1) >= body.get('y', 0) - 1.1, 'scrollable updater description starts outside its viewport')
            info = next((control for control in description.get('controls', []) if control.get('selector') == '#update-details-toggle'), {})
            need(info.get('arcLabel') in ('Назад', 'Back') and info.get('hit', {}).get('ready') is True
                 and returned.get('open') is True and returned.get('logo', {}).get('visible') is True
                 and returned.get('description', {}).get('open') is False,
                 'native updater information/back action did not restore the normal view')
        outside = checks.get('roomTabs', {})
        before, preview, placed, added = (outside.get(key, {}) for key in ('before', 'preview', 'placed', 'added'))
        outside_id, closed_id = outside.get('outsideId'), outside.get('closedId')
        need(outside.get('actualCGEvent') is True and outside.get('preservedOutside') is True
             and outside.get('afterRelaunch') is (mode == 'read') and before == outside.get('after'),
             'outside-room native actions changed the preserved table or live tabs')
        need(before.get('desktopId') == 'desk-3' and before.get('count') == 1 and before.get('label') == '1'
             and before.get('classic') == '' and before.get('last') is True
             and 0 <= before.get('rightGap', -1) <= before.get('paddingRight', 0) + 8,
             'outside-room counter is missing or is not at the end of the header')
        ids, order, layout = before.get('ids', []), before.get('order', []), before.get('layout', {})
        slots = layout.get('slots', {})
        need(type(outside_id) is str and len(set(ids)) == len(ids) == 3 and outside_id in ids
             and len(order) == 3 and set(order) == set(ids) and set(slots) == {'p1', 'p2'}
             and outside_id not in slots.values() and set(before.get('header', [])) == set(slots.values()),
             'outside-room live membership/order or the two preserved panes differs')
        need(preview.get('layout') == layout and preview.get('ids') == ids and preview.get('count') == 1
             and preview.get('classic') == outside_id and preview.get('header') == before.get('header'),
             'previewing an outside tab silently changed its table placement')
        need(placed.get('count') == 0 and placed.get('classic') == '' and placed.get('ids') == ids
             and len(placed.get('header', [])) == 3 and set(placed['header']) == set(ids)
             and placed.get('layout', {}).get('slots') == {**slots, 'p3': outside_id},
             'native move onto an empty pane replaced or lost an existing tab')
        need(type(closed_id) is str and closed_id not in ids and added.get('classic') == closed_id
             and added.get('count') == 2 and added.get('layout') == layout
             and len(added.get('ids', [])) == 4 and set(added['ids']) == set(ids) | {closed_id},
             'normal new-tab/individual outside close native evidence differs')
        controls = checks.get('windowControls', {})
        need(all(controls.get(key) is True for key in ('actualCGEvent', 'nativeFullscreenRestored', 'paneFullscreenRestored')), 'native fullscreen/restore evidence absent')
        for key in ('green', 'pane'):
            icons = controls.get(key, {})
            need(icons.get('expand', {}).get('state') == 'expand' and icons.get('restore', {}).get('state') == 'restore'
                 and icons['expand'].get('path') and icons['restore'].get('path') and icons['expand']['path'] != icons['restore']['path'], 'fullscreen icons do not visibly change state')
            frame = icons.get('frameBefore', {})
            need(frame and frame == icons.get('frameRestored') and frame.get('fullscreen') is False
                 and frame.get('visible') is True and frame.get('bounds', {}).get('width', 0) >= 800
                 and frame.get('bounds', {}).get('height', 0) >= 600 and frame.get('contentBounds'),
                 'fullscreen did not restore the exact visible native window frame')
        bars = checks.get('chromeBars', [])
        need([(bar.get('theme'), bar.get('paneMode')) for bar in bars] ==
             [('dark', 'square'), ('dark', 'rounded'), ('light', 'square'), ('light', 'rounded')],
             'Actual grid/rounded chrome was not checked in both themes')
        for bar in bars:
            square = bar['paneMode'] == 'square'
            need(bar.get('mode') == 'grid' and bar.get('border') == '0px'
                 and bar.get('paddingTop') == ('1px' if square else '6px'), 'background gap geometry differs')
            tabs = bar.get('tabs', [])
            need(any(tab.get('active') is True for tab in tabs) and any(tab.get('active') is False for tab in tabs),
                 'Active/inactive real tabs were not compared')
            for tab in tabs:
                need(tab.get('opacity') == 1, 'Tab labels/icons were faded with their backgrounds')
                if square:
                    need(tab.get('top') == 0 and tab.get('radius') == 0 and tab.get('gap') in (None, 1), 'square grid tab geometry differs')
                    if not tab['active']:
                        need(abs(tab.get('alpha', -1) - .5) <= .01, 'Inactive grid tab tint is not fifty percent')
                else:
                    need(tab.get('top', 0) >= 3 and tab.get('bottom', 0) >= 3 and tab.get('radius', 0) >= 3,
                         'Rounded tab inset/radius was not restored')
            need(len(bar.get('tools', [])) >= 12 and all(tool.get('alpha') == 0 and tool.get('shadow') == 'none'
                 and (tool.get('id') == 'desktops-button' or tool.get('image') == 'none') for tool in bar['tools']),
                 'Footer tool backgrounds remain')
            need(bar.get('textPlus') is True, 'Text size action lacks its plus glyph')
            add = bar.get('newTab', {})
            need(add.get('width') == add.get('height') == '28px' and add.get('radius') == '10px' and add.get('alpha', 0) > 0,
                 'New-tab button lost its intended compact backplate')
            nora = bar.get('noraHover', {})
            need(nora.get('source') == 'CGEvent' and nora.get('observed') is True and nora.get('native', {}).get('postAccess') is True
                 and nora['native'].get('warpResult') == 0 and nora.get('background') == 'rgba(0, 0, 0, 0)'
                 and nora.get('shadow') == 'none' and nora.get('image') != 'none', 'Nora native hover still exposes a square')
        traffic = controls.get('traffic', [])
        need(len(traffic) == 3 and all(abs(row.get('opacity', -1) - .55) < .01 for row in traffic), 'Idle traffic lights are not muted')
        hover = controls.get('trafficHover', {})
        need(hover.get('source') == 'CGEvent' and hover.get('observed') is True and hover.get('opacities') == [1, 1, 1]
             and hover.get('native', {}).get('postAccess') is True, 'Native hover does not restore traffic-light colors')
        feature = checks.get('accountAndSearch', {})
        engines = ['google','bing','duckduckgo','yandex','baidu','naver','seznam','coccoc','ecosia','brave','yahoo','yahoo-jp']
        need(feature.get('installedCatalogVerified') is True and [row.get('engine') for row in feature.get('resolved', [])] == engines,
             'Installed search provider catalog differs')
        need(all(row.get('url', '').startswith('https://') for row in feature['resolved']) and len({row['url'] for row in feature['resolved']}) == 12,
             'Installed search routes collapse different providers')
        eye = feature.get('passwordEye', {})
        need(all(eye.get(key) is True for key in ['actualCGEvent','defaultMasked','selectionPreserved','backgroundRemasked'])
             and eye.get('hidden', {}).get('type') == eye.get('remasked', {}).get('type') == 'password'
             and eye.get('shown', {}).get('type') == 'text' and eye['shown'].get('focused') is True
             and eye['shown'].get('start') == 3 and eye['shown'].get('end') == 10
             and eye['shown'].get('length') == eye['hidden'].get('length'), 'Actual Mouse ID password eye state differs')
        groups = checks.get('quickPanels', [])
        need([group.get('theme') for group in groups] == ['dark', 'light'], 'quick panels were not checked in both themes')
        for group in groups:
            cases = group.get('cases', [])
            need([case.get('panel') for case in cases] == ['#temperature-panel', '#global-zoom-panel', '#input-language-menu', '#room-tabs-panel'], 'required quick panels differ')
            for case in cases:
                before = case.get('before', {})
                need(case.get('dismiss') == ('#room-tabs-close' if case['panel'] == '#room-tabs-panel' else '.pane.active .page-slot'),
                     'quick panel dismissal target differs')
                need(case.get('actualCGEvent') is True and case.get('nativeShellRaised') is True and before == case.get('opened') == case.get('closed'), 'quick panel resized/reloaded the native page or lost its state')
                need(before.get('visible') is True and before.get('page', {}).get('scrollY') == 160
                     and before['page'].get('token') and before['page'].get('marker') == checks['profilePersistence']['marker']
                     and before['page'].get('width', 0) > 0 and before['page'].get('height', 0) > 0, 'quick panel page identity/viewport/scroll proof missing')
        def material_case(case, top, bottom):
            state, native = case.get('state', {}), case.get('native', {})
            flags = {'top': top, 'bottom': bottom}
            need(state.get('theme') == 'dark' and state.get('colorScheme') == 'dark'
                 and state.get('requested') == flags and state.get('effective') == flags
                 and all(type(value) is bool for key in ('requested', 'effective') for value in state.get(key, {}).values())
                 and state.get('reducedTransparency') is False
                 and state.get('material') == ('under-window' if top or bottom else None), 'Glass request/effective material differs')
            need(case.get('dataset') == {'nativeGlass': str(top or bottom).lower(), 'glassTop': str(top).lower(), 'glassBottom': str(bottom).lower()}, 'Glass renderer/native state differs')
            need(native.get('attached') is True and native.get('pid') == process['pid']
                 and type(native.get('windowNumber')) is int and native['windowNumber'] > 0
                 and native.get('truncated') is False and native.get('reducedTransparency') is False,
                 'Actual own-window Glass inspection missing')
            views = [view for view in native.get('views', []) if view.get('underWindow') is True]
            need(len(views) == (1 if top or bottom else 0), 'NSVisualEffectView was not created or removed')
            if views:
                view = views[0]
                need(view.get('behindWindow') is True and view.get('followsWindow') is True
                     and view.get('inMouseWindow') is True and view.get('hidden') is False
                     and view.get('alpha') == 1 and view.get('width', 0) >= 800 and view.get('height', 0) >= 600,
                     'Actual NSVisualEffectView material/blending/visibility differs')
            if top and bottom:
                need(case.get('choice') == 'glass', 'Third theme choice is not reflected in the UI')
            tabs = case.get('tabs', [])
            need(type(tabs) is list and len(tabs) >= 1, 'visible top-tab Glass receipt absent')
            if top:
                need(all(type(tab.get('alpha')) in (int, float) and 0 < tab['alpha'] < 1
                         and tab.get('image') == 'none' and tab.get('opacity') == 1 for tab in tabs),
                     'visible top tabs are opaque or dim their text instead of exposing Glass')
            return native['windowNumber']
        startup = checks.get('glassStartup', {})
        need(startup.get('afterRelaunch') is (mode == 'read') and startup.get('unchangedPage') is True,
             'Glass settings were not checked across the actual restart')
        material_case(startup.get('initial', {}), mode == 'read', mode == 'read')
        if mode == 'read':
            persisted_glass = startup.get('persistedLocalGlass')
            need(type(persisted_glass) is dict and set(persisted_glass) == {'top', 'bottom'}
                 and all(persisted_glass[key] is True for key in ('top', 'bottom')),
                 'The restarted local appearance did not retain both Glass flags')
        glass = checks.get('glass', {})
        need(all(glass.get(key) is True for key in ('actualCGEvent', 'nativeMaterialObserved', 'colorsPreserved'))
             and isinstance(glass.get('colorsBefore'), dict) and glass['colorsBefore'] == glass.get('colorsAfter')
             and glass.get('before') == glass.get('after') and glass.get('before', {}).get('visible') is True
             and glass['before'].get('page', {}).get('scrollY') == 160
             and glass['before']['page'].get('token') and glass['before']['page'].get('marker') == checks['profilePersistence']['marker'],
             'Glass changed the chosen colors or live page geometry/state')
        cases = glass.get('cases', [])
        expected_cases = [('both', True, True), ('bottom', False, True), ('opaque', False, False),
                          ('top', True, False), ('both-restored', True, True)]
        need([case.get('name') for case in cases] == [row[0] for row in expected_cases], 'Independent Glass scenarios differ')
        window_numbers = [material_case(case, top, bottom) for case, (_, top, bottom) in zip(cases, expected_cases)]
        window_numbers.append(material_case(glass.get('final', {}), True, True))
        need(len(set(window_numbers)) == 1, 'Glass replaced the native window')
        drawer = glass.get('roomDrawer', {})
        masks = drawer.get('masks', [])
        need(drawer.get('heldNative') is True and drawer.get('material') == 'glass'
             and {'workspace', 'mouse-dock-scrim'} <= {mask.get('id') for mask in masks}
             and all(mask.get('mask') and mask['mask'] != 'none' for mask in masks)
             and drawer.get('drawer', {}).get('width', 0) > 0 and drawer.get('footer', {}).get('width', 0) > 0,
             'Room drawer did not expose the actual shared native Glass backdrop')
        material_images = report.get('materialScreenshots', [])
        need(len(material_images) == 1 and glass.get('screenshot') == material_images[0], 'Actual own-window Glass capture missing')
        image = material_images[0]
        need(image.get('name') == mode + '-glass-native.png' and image.get('source') == 'macOS screencapture of owned NSWindow'
             and image.get('pid') == process['pid'] and image.get('windowNumber') == window_numbers[0]
             and cases[0]['native'].get('captureAlreadyAllowed') is True,
             'Glass capture was not confined to the authorized owned window')
        need(identity(output / image['name']) == {key: image[key] for key in ('name', 'size', 'sha256')}
             and 800 <= image['width'] <= 8192 and 600 <= image['height'] <= 8192, 'Native Glass capture bytes/dimensions differ')
        validate_png((output / image['name']).read_bytes(), image['width'], image['height'])
        reference = verify_glass_presentation(image)
        need(reference.get('name') == mode + '-glass-shell-reference.png'
             and identity(output / reference['name']) == {key: reference[key] for key in ('name', 'size', 'sha256')},
             'Owned Glass shell reference bytes differ')
        validate_png((output / reference['name']).read_bytes(), reference['width'], reference['height'])
        need(report.get('nativeInputs'), 'native UI input evidence absent')
        required_selectors = Counter({'[data-tone-theme="light"]': 1, '[data-tone-theme="dark"]': 1, '.pane.active [data-pane-action="reload"]': 1,
                                      '#temperature-button': 4, '#global-zoom-button': 2, '#input-language-more': 2,
                                      '.pane.active .page-slot': 8, '[data-window="zoom"]': 2,
                                      '.pane.active [data-pane-action="fullscreen"]': 2})
        required_selectors.update({'#temperature-button': 1, '.pane.active .page-slot': 1,
                                   '[data-tone-theme="glass"]': 1, '#settings-button': 1,
                                   '.settings-nav-item[data-settings-page="surfaces"]': 1,
                                   '#surface-top-glass': 2, '#surface-bottom-glass': 2, '#settings-dialog .settings-close': 1,
                                   '#desktops-button': 1, '#desks-close': 1})
        required_selectors.update({'#settings-button': 1, '#settings-profile-open': 1, '[data-account-mode="login"]': 1, '[data-password-toggle="mouse-login-password"]': 3, '#settings-dialog .settings-close': 1})
        required_selectors.update({'#room-tabs-button': 5,
                                   '[data-room-tab-open]': 1, '[data-room-tab-place]': 1,
                                   '#return-to-grid': 2, '#room-tabs-close': 4, '#new-tab': 1,
                                   '#room-tabs-panel .room-tab-row:last-child [data-room-tab-close]': 1})
        required_selectors.update({'#settings-button': 2, '#settings-sidebar-update': 2,
                                   '#update-details-toggle': 4, '#update-close': 2, '#settings-dialog .settings-close': 2})
        if mode == 'read':
            required_selectors.update({'#temperature-button': 1, '[data-tone-theme="dark"]': 1, '.pane.active .page-slot': 1})
        need(Counter(row.get('selector') for row in report['nativeInputs']) == required_selectors, 'required native controls were not exercised exactly once per scenario')
        for event in report['nativeInputs']:
            need(event.get('source') == 'CGEvent' and event.get('pid') == process['pid'] and event.get('posted') is True
                 and any(row.get('type') == 'click' and row.get('trusted') is True and row.get('matches') is True
                         and row.get('selector') == event.get('selector') for row in event.get('events', [])), 'native click was not observed by actual target')
        need(report.get('screenshots'), 'actual UI captures missing')
        expected_captures = {mode + '-' + name + '.png' for name in ('desktop-dark', 'desktop-light')}
        expected_captures.add(mode + '-password-eye-masked.png')
        expected_captures.update(mode + '-chrome-' + theme + '-' + style + '.png' for theme in ('dark', 'light') for style in ('square', 'rounded'))
        expected_captures.update(mode + '-quick-' + theme + '-' + panel + '.png' for theme in ('dark', 'light')
                                 for panel in ('temperature-panel', 'global-zoom-panel', 'input-language-menu', 'room-tabs-panel'))
        expected_captures.update(mode + '-updater-' + theme + '-' + state + '.png' for theme in ('dark', 'light') for state in ('normal', 'details'))
        need(len(report['screenshots']) == len(expected_captures) and {row.get('name') for row in report['screenshots']} == expected_captures, 'scenario captures differ')
        for image in report['screenshots']:
            name = image.get('name', '')
            need(PurePosixPath(name).name == name and name.startswith(mode + '-') and name.endswith('.png'), 'unsafe screenshot name')
            file = output / name
            need(identity(file) == {'name': name, 'size': image['size'], 'sha256': image['sha256']}, 'screenshot bytes differ')
            need(800 <= image['width'] <= 8192 and 600 <= image['height'] <= 8192
                 and image.get('source') == 'installed shell WebContents.capturePage', 'screenshot dimensions/origin differ')
            validate_png(file.read_bytes(), image['width'], image['height'])
    need(reports['write']['checks']['profilePersistence']['pageId'] == reports['read']['checks']['profilePersistence']['pageId']
         and reports['write']['checks']['profilePersistence']['marker'] == reports['read']['checks']['profilePersistence']['marker']
         and reports['write']['checks']['profilePersistence']['urlSha256'] == reports['read']['checks']['profilePersistence']['urlSha256']
         and reports['write']['pid'] != reports['read']['pid'], 'profile fixture/process did not survive actual restart')
    need(reports['write']['checks']['roomTabs']['outsideId'] == reports['read']['checks']['roomTabs']['outsideId']
         and all(reports['write']['checks']['roomTabs']['before'][key] == reports['read']['checks']['roomTabs']['before'][key]
                 for key in ('ids', 'order', 'layout')),
         'outside-room tab, complete order or saved placement did not survive the installed restart')
    welcome = read(output / 'mouse-660-welcome-receipt.json')
    need(welcome.get('completed') is True and welcome.get('packaged') is True and welcome.get('version') == VERSION
         and welcome.get('pid') == reports['write']['pid'] and welcome.get('executableSha256') == summary['installed']['executableSha256']
         and welcome.get('action') == 'dismiss' and welcome.get('nonGateWebContents') == 0
         and welcome.get('before', {}).get('completed') is False and welcome.get('after', {}).get('completed') is True
         and welcome.get('selectorBefore') == welcome.get('selectorAfter'), 'native welcome/profile identity differs')
    need(welcome.get('nativeInputs') and all(row.get('source') == 'CGEvent' and row.get('posted') is True
         and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True for event in row.get('events', []))
         for row in welcome['nativeInputs']), 'native welcome click evidence absent')
    need(read(output / 'display-preflight.json').get('ok') is True, 'native display preflight failed')
    verify_connections(output, summary, binding, execution)
    return summary

def start_connection_fixture(tree, root, env, output):
    descriptor = root / 'connection-fixture.json'
    source = r"""'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const root=process.argv[1],file=process.argv[2];let broker,stun;
async function stop(){await broker?.close();await stun?.close();}
(async()=>{broker=require(path.join(root,'tools/mouse-flash-broker.cjs')).createFlashBroker();
const origin=await broker.listen();stun=await require(path.join(root,'tools/mouse-flash-stun-fixture.cjs')).startStunFixture();
await fs.writeFile(file+'.pending',JSON.stringify({schema:1,fixtureOnly:true,pid:process.pid,broker:origin,stun:stun.url}),{flag:'wx',mode:0o600});await fs.rename(file+'.pending',file);
})().catch(error=>{console.error(error.message);stop().finally(()=>process.exit(1));});
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>stop().then(()=>process.exit(0)));
"""
    with (output / 'connection-fixture.log').open('w', encoding='utf-8') as stream:
        child = subprocess.Popen(['node', '-e', source, str(tree), str(descriptor)], cwd=tree, env=env,
                                 stdout=stream, stderr=subprocess.STDOUT)
    try:
        deadline = time.monotonic() + 10
        while not descriptor.exists() and child.poll() is None and time.monotonic() < deadline:
            time.sleep(0.05)
        value = read(descriptor)
        need(value.get('schema') == 1 and value.get('fixtureOnly') is True and value.get('pid') == child.pid
             and re.fullmatch(r'http://127\.0\.0\.1:[1-9][0-9]{0,4}', value.get('broker', ''))
             and re.fullmatch(r'stun:127\.0\.0\.1:[1-9][0-9]{0,4}', value.get('stun', ''))
             and child.poll() is None, 'owned loopback connection fixture did not start')
        write(output / 'connection-fixture.json', value)
        return child, value
    except Exception:
        child.terminate()
        try:
            child.wait(timeout=5)
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait(timeout=5)
        raise

def run(args):
    need(sys.platform == 'darwin' and platform.machine() == 'arm64' and os.environ.get('CI') == 'true', 'real arm64 macOS CI required')
    package, output, tree = Path(args.package).resolve(), Path(args.output).resolve(), Path(args.source_tree).resolve()
    binding = source_identity(args.source, args.run, args.attempt)
    need(package.name == PACKAGE, 'exact Mac60 DMG required')
    need(subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() == args.source, 'checkout differs from source')
    execution = source_identity(os.environ.get('GITHUB_SHA'), os.environ.get('GITHUB_RUN_ID'), os.environ.get('GITHUB_RUN_ATTEMPT'))
    repository, ref = os.environ.get('GITHUB_REPOSITORY'), os.environ.get('GITHUB_REF')
    source_run = repository == 'jeep-jim/OSMINOG' and ref in ('refs/heads/mouse/ui60-port-retirement', 'refs/heads/mouse/macos-room-overflow') and execution == binding
    publisher_run = repository == 'jeep-jim/OSMINOG-Releases' and ref == 'refs/heads/mouse/publish60-ui'
    need(source_run or publisher_run, 'only the exact source or frozen Mouse60 publisher workflow may install the fixture')
    need(not output.exists(), 'fresh evidence output required')
    output.mkdir(parents=True)
    root = Path(tempfile.mkdtemp(prefix='mouse60-native-', dir=os.environ.get('RUNNER_TEMP')))
    env = {key: value for key, value in os.environ.items() if not key.endswith(('_TOKEN', '_SECRET', '_PASSWORD'))
           and key not in ('NODE_OPTIONS', 'ELECTRON_RUN_AS_NODE', 'APPIMAGE', 'APPDIR')}
    fixture_server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Fixture)
    threading.Thread(target=fixture_server.serve_forever, daemon=True).start()
    connection_child = None
    summary = {'schema': 1, 'status': 'FAILED', 'version': VERSION, 'platform': 'darwin', 'arch': 'arm64',
               'actualInstalled': True, 'physicalTVVerified': False, 'actual59Upgrade': False,
               'source': binding, 'execution': execution, 'package': identity(package), 'sourceFileHashes': fingerprints(tree), 'processes': {}}
    try:
        command(['xcrun', 'swift', tree / 'tools/mouse-647-macos-ci-prompts.swift', '--output', output / 'display-preflight.json'],
                tree, env, output, 'display-preflight', 45)
        need(read(output / 'display-preflight.json').get('ok') is True, 'native display preflight failed')
        target, executable = install(package, root)
        package_proof = inspect_package(target, tree, output)
        summary['installed'] = {'executableSha256': digest(executable), 'asarSha256': package_proof['installedAsar']['sha256']}
        profile = root / 'Profile'
        url, marker = f'http://127.0.0.1:{fixture_server.server_port}/owned-profile', uuid.uuid4().hex
        fixture = seed(profile, url, marker)
        config = {'schema': 1, 'fixtureOnly': True, 'profile': str(profile), 'output': str(output), 'source': binding,
                  'execution': execution, 'package': summary['package'], 'url': url, 'marker': marker,
                  'downloads': str(root / 'Received'), 'peerUrl': f'http://127.0.0.1:{fixture_server.server_port}/owned-port-peer', **fixture}
        config_file = root / 'native-fixture.json'
        write(config_file, config)
        env.update({'CI': 'true', 'MOUSE_TEST_PROFILE': str(profile), 'MOUSE_660_NATIVE_CONFIG': str(config_file)})
        with material_fixture(output):
            for mode, flag in [('write', '--mouse-660-ui-smoke'), ('read', '--mouse-660-ui-read')]:
                summary['processes'][mode] = command([executable, flag], output, env, output, 'installed-' + mode, 160,
                    'MOUSE_660_UI_NATIVE_' + mode.upper() + '_PASS')
            connection_child, connection = start_connection_fixture(tree, root, env, output)
            env.update({'MOUSE_FLASH_BROKER': connection['broker'], 'MOUSE_FLASH_STUN': connection['stun']})
            for mode, flag, timeout in [('write', '--mouse-660-connections-smoke', 180), ('read', '--mouse-660-connections-read', 60)]:
                need(connection_child.poll() is None, 'owned connection fixture exited')
                summary['processes']['connections' + mode.title()] = command([executable, flag], output, env, output, 'connections-' + mode, timeout,
                    'MOUSE_660_CONNECTIONS_' + mode.upper() + '_PASS')
            receipt = profile / 'mouse-660-welcome-receipt.json'
            need(receipt.is_file(), 'fresh profile did not cross the actual native welcome UI')
            shutil.copyfile(receipt, output / receipt.name)
        summary['status'] = 'PASS'
        summary['finishedAt'] = datetime.now(timezone.utc).isoformat()
        summary['artifacts'] = inventory(output)
        write(output / 'summary.json', summary)
        verify(output, package, tree, binding)
        print('MOUSE_660_MACOS_NATIVE_PASS', args.source, args.run, args.attempt, flush=True)
    except Exception as error:
        summary['status'] = 'FAILED'
        summary['failure'] = str(error)
        summary['artifacts'] = inventory(output) if any(output.iterdir()) else []
        write(output / 'summary.json', summary)
        raise
    finally:
        if connection_child and connection_child.poll() is None:
            connection_child.terminate()
            try:
                connection_child.wait(timeout=5)
            except subprocess.TimeoutExpired:
                connection_child.kill()
                connection_child.wait(timeout=5)
        fixture_server.shutdown()
        fixture_server.server_close()
        shutil.rmtree(root, ignore_errors=True)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--package')
    parser.add_argument('--output', required=True)
    parser.add_argument('--source-tree')
    parser.add_argument('--source')
    parser.add_argument('--run')
    parser.add_argument('--attempt')
    parser.add_argument('--verify-only', action='store_true')
    args = parser.parse_args()
    if args.verify_only:
        expected = source_identity(args.source, args.run, args.attempt) if any((args.source, args.run, args.attempt)) else None
        verify(args.output, args.package, args.source_tree, expected)
        print('MOUSE_660_MACOS_NATIVE_EVIDENCE_PASS')
    else:
        need(all((args.package, args.source_tree, args.source, args.run, args.attempt)), 'package/source tree/source/run/attempt required')
        run(args)

if __name__ == '__main__':
    main()

