#!/usr/bin/env python3
"""Install the exact Mac59 DMG and verify Port removal and retained browser data.

Checks use an owned HTTP page and actual native UI input. The independent
58→59 gate verifies replacement of the published predecessor.
"""
from __future__ import annotations
import argparse
import binascii
from collections import Counter
from datetime import datetime, timezone
import hashlib
import http.server
import json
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

VERSION = '6.0.59'
PACKAGE = 'Mouse-Browser-6.0.59-mac-arm64.dmg'
OWNED_FILES = ['desktop/mouse-main.cjs', 'desktop/mouse-preload.cjs', 'desktop/mouse659-build.cjs',
               'desktop/mouse-659-tv-smoke.cjs', 'desktop/mouse-659-welcome-smoke.cjs',
               'desktop/mouse/index.html',
               'desktop/mouse/browser.js', 'desktop/mouse/desktops.js', 'desktop/mouse/temperature.js',
               'desktop/mouse/input-language-ui.js', 'desktop/mouse/mouse-613-ui.js', 'desktop/mouse/mouse-616-ui.js',
               'desktop/mouse/mac-workspace-polish.css', 'desktop/mouse/settings-overlay.js',
               'desktop/mouse/settings-overlay.css', 'desktop/package-lock.json', 'tools/mouse659-macos-native.py']

def need(value, message):
    if not value:
        raise ValueError('Mac59 native: ' + message)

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
             ('desktop/mouse659-build.cjs', 'desktop/package-lock.json')]
    data = json.loads(subprocess.check_output(['node', '-e', code, str(asar), json.dumps(names)], cwd=source_tree / 'desktop', text=True, timeout=60))
    forbidden = re.compile(r'^/(?:mouse-(?:port|tv)[^/]*|mouse/(?:port|tv)(?:[-.]|/)|node_modules/(?:werift|werift-[^/]*)(?:/|$))')
    need(not any(forbidden.search(name) for name in data['files']), 'retired desktop Port/TV runtime exists in app.asar')
    for name, value in data['hashes'].items():
        need(value == digest(source_tree / 'desktop' / name), 'installed source differs: ' + name)
    need('/mouse-flash.cjs' in data['files'] and '/mouse-desktops.cjs' in data['files'], 'retained browser services missing')
    info = plistlib.loads((target / 'Contents/Info.plist').read_bytes())
    need('_mousetv._tcp' not in info.get('NSBonjourServices', []), 'TV discovery still declared')
    proof = {'pass': True, 'retiredPhoneRuntimeAbsent': True, 'desktopPortRuntimeAbsent': True,
             'bonjourTvAbsent': True, 'flashAndProfilesPresent': True,
             'installedAsar': identity(asar), 'sourceFileHashes': data['hashes'], 'files': data['files']}
    write(output / 'package-inspection.json', proof)
    return proof

class Fixture(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != '/owned-profile':
            self.send_error(404)
            return
        body = b'<!doctype html><meta charset="utf-8"><title>Mouse59 owned profile fixture</title><style>body{background:#173c42;color:#fff;font:24px sans-serif;padding:48px;min-height:240vh}</style><h1>Mouse59 profile fixture</h1><p>Owned local page. No external site or television.</p><script>globalThis.mouse659Fixture=true</script>'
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
    page_id, retired_id = str(uuid.uuid4()), 'port-' + str(uuid.uuid4())
    tree = {'axis': 'x', 'ratio': 0.5, 'a': {'id': 'p1'}, 'b': {'id': 'p2'}}
    layout = {'tree': tree, 'slots': {'p1': page_id, 'p2': retired_id}, 'active': 'p1', 'tabOrder': [page_id, retired_id]}
    room_name = 'Mouse59 preserved room'
    workspace = {'browserSessions': {'trader-os-main': [{'id': page_id, 'url': url, 'lane': 'main'}]},
                 'quadroPreferences': {**layout, 'desktopId': 'desk-3', 'locale': 'ru', 'theme': 'dark'},
                 'mouseDesktopsV1': {'schema': 2, 'active': 'desk-3', 'members': {page_id: 'desk-3', retired_id: 'desk-3'},
                                     'items': [{'id': 'desk-3', 'name': room_name, 'layout': layout}]},
                 'mouse659OwnedMarker': marker}
    write(profile / 'workspace.json', workspace)
    return {'pageId': page_id, 'retiredId': retired_id, 'roomName': room_name}

def validate_png(raw, width, height):
    need(10000 < len(raw) <= 32 * 1024**2 and raw[:8] == b'\x89PNG\r\n\x1a\n', 'bounded complete screenshot required')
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

def verify(output, package=None, source_tree=None, expected=None):
    output = Path(output).resolve()
    summary = read(output / 'summary.json')
    need(summary.get('schema') == 1 and summary.get('status') == 'PASS' and summary.get('version') == VERSION,
         'candidate summary did not pass')
    need(summary.get('platform') == 'darwin' and summary.get('arch') == 'arm64' and summary.get('actualInstalled') is True
         and summary.get('physicalTVVerified') is False and summary.get('actual58Upgrade') is False, 'incorrect scope/host claim')
    binding = source_identity(**{'source': summary['source']['sha'], 'run': summary['source']['runId'], 'attempt': summary['source']['attempt']})
    execution = source_identity(summary.get('execution', {}).get('sha'), summary.get('execution', {}).get('runId'), summary.get('execution', {}).get('attempt'))
    need(expected is None or expected == binding, 'source identity differs')
    need(summary.get('artifacts') == inventory(output), 'proof raw bytes differ from inventory')
    if package:
        need(summary.get('package') == identity(package), 'candidate DMG differs from installed evidence')
    if source_tree:
        need(summary.get('sourceFileHashes') == fingerprints(source_tree), 'verification sources differ')
    package_proof = read(output / 'package-inspection.json')
    need(package_proof.get('pass') is True and package_proof.get('retiredPhoneRuntimeAbsent') is True
         and package_proof.get('flashAndProfilesPresent') is True
         and package_proof.get('desktopPortRuntimeAbsent') is True and package_proof.get('bonjourTvAbsent') is True, 'runtime retirement inspection failed')
    files = package_proof.get('files')
    need(type(files) is list and 1 <= len(files) <= 100000 and all(type(name) is str for name in files), 'invalid installed file inventory')
    forbidden = re.compile(r'^/(?:mouse-(?:port|tv)[^/]*|mouse/(?:port|tv)(?:[-.]|/)|node_modules/(?:werift|werift-[^/]*)(?:/|$))')
    need(not any(forbidden.search(name) for name in files) and '/mouse-flash.cjs' in files and '/mouse-desktops.cjs' in files,
         'installed runtime inventory differs')
    need(package_proof['installedAsar']['sha256'] == summary['installed']['asarSha256'], 'installed ASAR is not bound')
    need(package_proof['sourceFileHashes'] == {name.removeprefix('desktop/'): value for name, value in summary['sourceFileHashes'].items()
         if name.startswith('desktop/') and name not in ('desktop/mouse659-build.cjs', 'desktop/package-lock.json')}, 'installed code differs from reviewed source')
    reports = {}
    for mode in ('write', 'read'):
        report, process = read(output / ('installed-' + mode + '.json')), summary['processes'][mode]
        reports[mode] = report
        need(report.get('pass') is True and report.get('mode') == mode and report.get('version') == VERSION
             and report.get('platform') == 'darwin' and report.get('arch') == 'arm64' and report.get('packaged') is True
             and report.get('actualInstalled') is True and report.get('fixtureOnly') is True
             and report.get('physicalTVVerified') is False and report.get('actual58Upgrade') is False, 'installed report scope differs')
        need(report.get('source') == binding and report.get('execution') == execution and report.get('package') == summary['package']
             and report.get('installed') == summary['installed'], 'installed report source/package identity differs')
        need(type(process.get('pid')) is int and process['pid'] > 0 and process['exitCode'] == 0 and report.get('pid') == process['pid'], 'installed process receipt differs')
        log = output / process['log']
        need(process['log'] == 'installed-' + mode + '.log' and digest(log) == process['logSha256']
             and process['requiredMarker'] == 'MOUSE_659_TV_NATIVE_' + mode.upper() + '_PASS'
             and process['requiredMarker'] in log.read_text(encoding='utf-8', errors='replace').splitlines(), 'installed process marker missing')
        checks = report.get('checks', {})
        need(checks.get('legacyPaneReconciled', {}).get('ordinaryPageRestored') is True
             and checks['legacyPaneReconciled'].get('customMarkerPreserved') is True, 'profile migration check absent')
        need(checks.get('profilePersistence', {}).get('cookie') is True and checks['profilePersistence'].get('localStorage') is True
             and checks['profilePersistence'].get('afterRelaunch') == (mode == 'read'), 'profile state did not persist')
        removed = checks.get('portRemoved', {})
        need(all(removed.get(key) is True for key in ('controlsAbsent', 'preloadApiAbsent', 'assetsAbsent',
             'menuAbsent', 'retiredActionInert', 'retainedBrowserControls', 'flashAndHomeShareApi')), 'Port removal/retained controls not observed')
        navigation = checks.get('retainedNavigation', {})
        need(all(navigation.get(key) is True for key in ('actualCGEvent', 'lightAndDarkTheme', 'reloadedOwnedPage')),
             'retained native browser actions not observed')
        controls = checks.get('windowControls', {})
        need(all(controls.get(key) is True for key in ('actualCGEvent', 'nativeFullscreenRestored', 'paneFullscreenRestored')), 'native fullscreen/restore evidence absent')
        for key in ('green', 'pane'):
            icons = controls.get(key, {})
            need(icons.get('expand', {}).get('state') == 'expand' and icons.get('restore', {}).get('state') == 'restore'
                 and icons['expand'].get('path') and icons['restore'].get('path') and icons['expand']['path'] != icons['restore']['path'], 'fullscreen icons do not visibly change state')
        bars = checks.get('chromeBars', [])
        need([bar.get('theme') for bar in bars] == ['dark', 'light'], 'Mac chrome was not checked in both themes')
        for bar in bars:
            need(bar.get('mode') == 'grid' and bar.get('border') == '1px' and bar.get('tabs'), 'grid header geometry absent')
            need(all(tab.get('top') == 0 and tab.get('bottom') == 1 and tab.get('separator') == 1 and tab.get('gap') in (None, 1) for tab in bar['tabs']), 'grid tabs do not meet exact spacing')
            need(len(bar.get('tools', [])) >= 12 and all((tool.get('hover') is True or tool.get('background') == 'rgba(0, 0, 0, 0)')
                 and tool.get('image') == 'none' and tool.get('shadow') == 'none' for tool in bar['tools']), 'idle tool backplates remain')
        groups = checks.get('quickPanels', [])
        need([group.get('theme') for group in groups] == ['dark', 'light'], 'quick panels were not checked in both themes')
        for group in groups:
            cases = group.get('cases', [])
            need([case.get('panel') for case in cases] == ['#temperature-panel', '#global-zoom-panel', '#input-language-menu'], 'required quick panels differ')
            for case in cases:
                before = case.get('before', {})
                need(case.get('actualCGEvent') is True and case.get('nativeShellRaised') is True and before == case.get('opened') == case.get('closed'), 'quick panel resized/reloaded the native page or lost its state')
                need(before.get('visible') is True and before.get('page', {}).get('scrollY') == 160
                     and before['page'].get('token') and before['page'].get('marker') == checks['profilePersistence']['marker']
                     and before['page'].get('width', 0) > 0 and before['page'].get('height', 0) > 0, 'quick panel page identity/viewport/scroll proof missing')
        need(report.get('nativeInputs'), 'native UI input evidence absent')
        required_selectors = Counter({'#theme-button': 2, '.pane.active [data-pane-action="reload"]': 1,
                                      '#temperature-button': 2, '#global-zoom-button': 2, '#input-language-more': 2,
                                      '.pane.active .page-slot': 6, '[data-window="zoom"]': 2,
                                      '.pane.active [data-pane-action="fullscreen"]': 2})
        need(Counter(row.get('selector') for row in report['nativeInputs']) == required_selectors, 'required native controls were not exercised exactly once per scenario')
        for event in report['nativeInputs']:
            need(event.get('source') == 'CGEvent' and event.get('pid') == process['pid'] and event.get('posted') is True
                 and any(row.get('type') == 'click' and row.get('trusted') is True and row.get('matches') is True
                         and row.get('selector') == event.get('selector') for row in event.get('events', [])), 'native click was not observed by actual target')
        need(report.get('screenshots'), 'actual UI captures missing')
        expected_captures = {mode + '-' + name + '.png' for name in ('desktop-dark', 'desktop-light')}
        expected_captures.update(mode + '-quick-' + theme + '-' + panel + '.png' for theme in ('dark', 'light')
                                 for panel in ('temperature-panel', 'global-zoom-panel', 'input-language-menu'))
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
    welcome = read(output / 'mouse-659-welcome-receipt.json')
    need(welcome.get('completed') is True and welcome.get('packaged') is True and welcome.get('version') == VERSION
         and welcome.get('pid') == reports['write']['pid'] and welcome.get('executableSha256') == summary['installed']['executableSha256']
         and welcome.get('action') == 'dismiss' and welcome.get('nonGateWebContents') == 0
         and welcome.get('before', {}).get('completed') is False and welcome.get('after', {}).get('completed') is True
         and welcome.get('selectorBefore') == welcome.get('selectorAfter'), 'native welcome/profile identity differs')
    need(welcome.get('nativeInputs') and all(row.get('source') == 'CGEvent' and row.get('posted') is True
         and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True for event in row.get('events', []))
         for row in welcome['nativeInputs']), 'native welcome click evidence absent')
    need(read(output / 'display-preflight.json').get('ok') is True, 'native display preflight failed')
    return summary

def run(args):
    need(sys.platform == 'darwin' and platform.machine() == 'arm64' and os.environ.get('CI') == 'true', 'real arm64 macOS CI required')
    package, output, tree = Path(args.package).resolve(), Path(args.output).resolve(), Path(args.source_tree).resolve()
    binding = source_identity(args.source, args.run, args.attempt)
    need(package.name == PACKAGE, 'exact Mac59 DMG required')
    need(subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() == args.source, 'checkout differs from source')
    execution = source_identity(os.environ.get('GITHUB_SHA'), os.environ.get('GITHUB_RUN_ID'), os.environ.get('GITHUB_RUN_ATTEMPT'))
    repository, ref = os.environ.get('GITHUB_REPOSITORY'), os.environ.get('GITHUB_REF')
    source_run = repository == 'jeep-jim/OSMINOG' and ref == 'refs/heads/mouse/tv59-remote-desktop-off' and execution == binding
    publisher_run = repository == 'jeep-jim/OSMINOG-Releases' and ref == 'refs/heads/mouse/publish59-tv-only'
    need(source_run or publisher_run, 'only the exact source or frozen Mouse59 publisher workflow may install the fixture')
    need(not output.exists(), 'fresh evidence output required')
    output.mkdir(parents=True)
    root = Path(tempfile.mkdtemp(prefix='mouse59-native-', dir=os.environ.get('RUNNER_TEMP')))
    env = {key: value for key, value in os.environ.items() if not key.endswith(('_TOKEN', '_SECRET', '_PASSWORD'))
           and key not in ('NODE_OPTIONS', 'ELECTRON_RUN_AS_NODE', 'APPIMAGE', 'APPDIR')}
    fixture_server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Fixture)
    threading.Thread(target=fixture_server.serve_forever, daemon=True).start()
    summary = {'schema': 1, 'status': 'FAILED', 'version': VERSION, 'platform': 'darwin', 'arch': 'arm64',
               'actualInstalled': True, 'physicalTVVerified': False, 'actual58Upgrade': False,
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
                  'execution': execution, 'package': summary['package'], 'url': url, 'marker': marker, **fixture}
        config_file = root / 'native-fixture.json'
        write(config_file, config)
        env.update({'CI': 'true', 'MOUSE_TEST_PROFILE': str(profile), 'MOUSE_659_NATIVE_CONFIG': str(config_file)})
        for mode, flag in [('write', '--mouse-659-tv-smoke'), ('read', '--mouse-659-tv-read')]:
            summary['processes'][mode] = command([executable, flag], output, env, output, 'installed-' + mode, 160,
                'MOUSE_659_TV_NATIVE_' + mode.upper() + '_PASS')
        receipt = profile / 'mouse-659-welcome-receipt.json'
        need(receipt.is_file(), 'fresh profile did not cross the actual native welcome UI')
        shutil.copyfile(receipt, output / receipt.name)
        summary['status'] = 'PASS'
        summary['finishedAt'] = datetime.now(timezone.utc).isoformat()
        summary['artifacts'] = inventory(output)
        write(output / 'summary.json', summary)
        verify(output, package, tree, binding)
        print('MOUSE_659_MACOS_NATIVE_PASS', args.source, args.run, args.attempt, flush=True)
    except Exception as error:
        summary['status'] = 'FAILED'
        summary['failure'] = str(error)
        summary['artifacts'] = inventory(output) if any(output.iterdir()) else []
        write(output / 'summary.json', summary)
        raise
    finally:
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
        print('MOUSE_659_MACOS_NATIVE_EVIDENCE_PASS')
    else:
        need(all((args.package, args.source_tree, args.source, args.run, args.attempt)), 'package/source tree/source/run/attempt required')
        run(args)

if __name__ == '__main__':
    main()
