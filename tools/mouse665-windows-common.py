#!/usr/bin/env python3
"""Exact Windows65 source, bytes and owned-process evidence utilities."""
from __future__ import annotations
import fnmatch
import hashlib
import http.server
import importlib.util
import json
import math
import os
from pathlib import Path, PurePosixPath, PureWindowsPath
import re
import stat
import subprocess
import sys
import time
import uuid

VERSION = '6.0.65'
PACKAGE = 'Mouse-Browser-6.0.65-Windows-x64.exe'
SOURCE_BRANCH = 'mouse/windows65-session-continuity'
PUBLISHER_BRANCH = 'mouse/publish65-windows-session'
WINDOW_CAPTURE_SOURCE = 'Windows desktopCapturer screen crop'


def need(value, message):
    if not value:
        raise ValueError('Windows65 native: ' + message)


def rectangle(value):
    return type(value) is dict and all(type(value.get(key)) in (int, float) and math.isfinite(value[key])
                                      for key in ('x', 'y', 'width', 'height')) and value['width'] > 0 and value['height'] > 0


def load(name, tree=None):
    file = Path(__file__).with_name(name) if tree is None else Path(tree) / 'tools' / name
    spec = importlib.util.spec_from_file_location('mouse664_windows_' + name.replace('-', '_').replace('.', '_'), file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def verify_window_capture(value, *, pid, hwnd, content, width, height, timeout_ms):
    """Re-read passive64 screen-crop provenance without accepting repaint/DC.

    The PNG is checked by its caller. This validates the unscaled physical crop
    and both actual User32 owner/Z-order observations of that same client.
    """
    def rectangle(rect, physical=False):
        need(type(rect) is dict and set(rect) == {'x', 'y', 'width', 'height'}
             and all(type(number) is int if physical else type(number) in (int, float) and math.isfinite(number)
                     for number in rect.values()) and min(rect['width'], rect['height']) > 0,
             'passive capture requires exact finite rectangles')
        if physical:
            need(rect['width'] * rect['height'] <= 16777216, 'bounded physical passive capture required')
        return rect

    need(type(value) is dict and set(value) == {'schema', 'source', 'backend', 'pid', 'hwnd', 'format', 'dpiAwareness',
         'ownershipChecks', 'before', 'after', 'contentBounds', 'expectedPhysicalBounds', 'scaleX', 'scaleY',
         'display', 'sourcePixelSize', 'sourceSha256', 'cropPixels', 'elapsedMs'}, 'passive capture fields differ')
    need(type(value['schema']) is int and value['schema'] == 1 and value['source'] == WINDOW_CAPTURE_SOURCE
         and value['backend'] == 'desktopCapturer' and type(value['pid']) is int and value['pid'] == pid
         and value['hwnd'] == hwnd and type(hwnd) is str and re.fullmatch(r'[1-9][0-9]*', hwnd) and int(hwnd) < 2**64
         and value['format'] == 'unscaled opaque screen crop' and value['dpiAwareness'] == 'PER_MONITOR_AWARE_V2'
         and type(value['ownershipChecks']) is int and value['ownershipChecks'] == 2,
         'passive screen source/owner differs or requests rendering')
    content, physical = rectangle(content), rectangle(value['expectedPhysicalBounds'], True)
    need(value['contentBounds'] == content and physical['width'] == width and physical['height'] == height
         and value['scaleX'] == width/content['width'] and value['scaleY'] == height/content['height']
         and .5 <= value['scaleX'] <= 4 and .5 <= value['scaleY'] <= 4,
         'passive own-client physical scale differs')
    native = {'hwnd': hwnd, 'pid': pid, 'foreground': hwnd, 'visible': True, 'minimized': False,
              'cloaked': False, 'cloakedHresult': 0, 'clientBounds': physical}
    for observation in (value['before'], value['after']):
        need(type(observation) is dict and set(observation) == {'schema', 'source', 'state', 'dpiAwareness', 'ownershipChecks', 'zOrder', 'elapsedMs'}
             and type(observation['schema']) is int and observation['schema'] == 1
             and observation['source'] == 'User32 client geometry and bounded Z-order'
             and observation['dpiAwareness'] == 'PER_MONITOR_AWARE_V2'
             and type(observation['ownershipChecks']) is int and observation['ownershipChecks'] == 2
             and json.dumps(observation['state'], sort_keys=True, allow_nan=False) == json.dumps(native, sort_keys=True),
             'actual User32 owner/focus/physical observation changed')
        order = observation['zOrder']
        need(type(order) is dict and set(order) == {'limit', 'above', 'visibleAbove', 'cloakedAbove', 'overlapping', 'reachedOwner'}
             and type(order['limit']) is int and order['limit'] == 512
             and type(order['overlapping']) is int and order['overlapping'] == 0 and order['reachedOwner'] is True
             and all(type(order[key]) is int and 0 <= order[key] <= 512 for key in ('above', 'visibleAbove', 'cloakedAbove'))
             and order['visibleAbove'] + order['cloakedAbove'] <= order['above'],
             'complete bounded unobscured own-client observation required')
        need(type(observation['elapsedMs']) in (int, float) and math.isfinite(observation['elapsedMs'])
             and 0 <= observation['elapsedMs'] <= 1000, 'native passive observation exceeded its deadline')
    display = value['display']
    need(type(display) is dict and set(display) == {'id', 'bounds', 'scaleFactor', 'physicalBounds'}
         and type(display['id']) is int and abs(display['id']) <= 2**53-1
         and type(display['scaleFactor']) in (int, float) and math.isfinite(display['scaleFactor'])
         and .5 <= display['scaleFactor'] <= 4, 'actual display identity/scale missing')
    bounds, display_physical = rectangle(display['bounds']), rectangle(display['physicalBounds'], True)
    need(content['x'] >= bounds['x'] and content['y'] >= bounds['y']
         and content['x']+content['width'] <= bounds['x']+bounds['width']
         and content['y']+content['height'] <= bounds['y']+bounds['height'], 'own client spans outside its captured display')
    need(value['sourcePixelSize'] == {'width': display_physical['width'], 'height': display_physical['height']}
         and all(type(number) is int for number in value['sourcePixelSize'].values())
         and type(value['sourceSha256']) is str and re.fullmatch('[a-f0-9]{64}', value['sourceSha256'])
         and abs(display_physical['width']-bounds['width']*display['scaleFactor']) <= 1
         and abs(display_physical['height']-bounds['height']*display['scaleFactor']) <= 1,
         'source screen was scaled or lost its exact physical identity')
    crop = rectangle(value['cropPixels'], True)
    need(crop == {'x': physical['x']-display_physical['x'], 'y': physical['y']-display_physical['y'], 'width': width, 'height': height}
         and min(crop['x'], crop['y']) >= 0 and crop['x']+width <= display_physical['width']
         and crop['y']+height <= display_physical['height'], 'unscaled own-client crop differs')
    need(type(value['elapsedMs']) in (int, float) and math.isfinite(value['elapsedMs'])
         and 0 <= value['elapsedMs'] <= timeout_ms <= 3500, 'passive capture exceeded its unchanged deadline')
    return value


def digest(file):
    with Path(file).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def regular(file, limit=512 * 1024**2):
    file = Path(file)
    value = file.lstat()
    need(stat.S_ISREG(value.st_mode) and not file.is_symlink() and value.st_nlink == 1
         and value.st_size <= limit, 'bounded ordinary single-link file required: ' + str(file))
    return value


def identity(file):
    file = Path(file)
    value = regular(file)
    return {'name': file.name, 'size': value.st_size, 'sha256': digest(file)}


def strict_json(data):
    def unique(pairs):
        result = dict(pairs)
        need(len(result) == len(pairs), 'duplicate JSON member')
        return result
    def finite(value):
        raise ValueError('Windows65 nonfinite JSON constant: ' + value)
    value = json.loads(data, object_pairs_hook=unique, parse_constant=finite)
    json.dumps(value, allow_nan=False)
    return value


def read(file):
    regular(file, 32 * 1024**2)
    return strict_json(Path(file).read_bytes())


def write(file, value):
    file = Path(file)
    need(not file.is_symlink(), 'refusing linked output')
    file.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + '\n', encoding='utf-8')


def source_identity(source, run, attempt):
    need(type(source) is str and re.fullmatch('[a-f0-9]{40}', source)
         and type(run) in (str, int) and type(attempt) in (str, int)
         and re.fullmatch('[1-9][0-9]*', str(run)) and re.fullmatch('[1-9][0-9]*', str(attempt)),
         'exact SHA, run and attempt required')
    return {'sha': source, 'runId': str(run), 'attempt': str(attempt)}


def execution_identity(binding, environment):
    result = source_identity(environment.get('GITHUB_SHA'), environment.get('GITHUB_RUN_ID'), environment.get('GITHUB_RUN_ATTEMPT'))
    scope = environment.get('GITHUB_REPOSITORY'), environment.get('GITHUB_REF')
    need(scope == ('jeep-jim/OSMINOG', 'refs/heads/' + SOURCE_BRANCH) and result == binding
         or scope == ('jeep-jim/OSMINOG-Releases', 'refs/heads/' + PUBLISHER_BRANCH),
         'only the exact source or owned publisher execution may run installed acceptance')
    return result


def source_paths(tree):
    data = subprocess.check_output(['git', 'ls-files', '-z', '--', 'desktop', 'tools', 'shared', 'services/mouse-identity',
                                    'infra/mouse-services/public-probe.py', 'infra/mouse-services/test_public_probe65.py',
                                    '.github/workflows/mouse-windows-ui65.yml',
                                    'docs/desktop/evidence/mouse665-source15-owner-header/mouse665-fullscreen.json'], cwd=tree)
    paths = [name.decode('utf-8') for name in data.split(b'\0') if name]
    # Runtime, native adapters and their full reader dependency graph are bound.
    # Generated build output/dependency directories are never added to Git.
    need(paths and len(paths) == len(set(paths)) and len(paths) < 20000, 'exact source inventory missing')
    return sorted(paths)


def fingerprints(tree):
    return {name: digest(Path(tree) / name) for name in source_paths(tree)}


def candidate_identity(file):
    result = identity(file)
    need(result['name'] == PACKAGE and 50 * 1024**2 < result['size'] <= 512 * 1024**2,
         'exact Windows65 installer required')
    return result


def windows_inventory_paths(directory):
    """Recompute the Windows producer's component order on every review host."""
    paths = {}
    for file in directory.rglob('*'):
        key = PureWindowsPath(file.relative_to(directory).as_posix())
        need(key not in paths, 'ambiguous Windows inventory path')
        paths[key] = file
    return [paths[key] for key in sorted(paths)]


def inventory(directory, exclude=('summary.json',), allow_empty=False):
    directory = Path(directory)
    need(directory.is_dir() and not directory.is_symlink(), 'ordinary evidence directory required')
    rows, total = [], 0
    for file in windows_inventory_paths(directory):
        need(not file.is_symlink(), 'linked evidence path')
        if file.is_dir():
            continue
        rel = file.relative_to(directory).as_posix()
        need(not PurePosixPath(rel).is_absolute() and '..' not in PurePosixPath(rel).parts, 'unsafe evidence path')
        if rel in exclude:
            continue
        value = identity(file)
        if file.suffix == '.json':
            read(file)
        total += value['size']
        rows.append({'file': rel, 'bytes': value['size'], 'sha256': value['sha256']})
    need((rows or allow_empty) and len(rows) <= 10000 and total <= 2 * 1024**3,
         'missing or unbounded evidence inventory')
    return rows


def run_command(argv, cwd, env, logfile, budget, marker=None):
    logfile = Path(logfile)
    logfile.parent.mkdir(parents=True, exist_ok=True)
    start, started_at = time.monotonic(), time.time_ns() // 1000000
    with logfile.open('x', encoding='utf-8') as stream:
        child = subprocess.Popen([str(arg) for arg in argv], cwd=cwd, env=env, stdout=stream, stderr=subprocess.STDOUT)
        try:
            code = child.wait(timeout=budget)
        finally:
            if child.poll() is None:
                subprocess.run(['taskkill', '/PID', str(child.pid), '/T', '/F'], check=False, timeout=20,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                child.wait(timeout=20)
    text = logfile.read_text(encoding='utf-8', errors='strict')
    print(text[-24000:], flush=True)
    need(code == 0 and (marker is None or marker in text.splitlines()), 'installed phase failed: ' + logfile.name)
    return {'pid': child.pid, 'exitCode': code, 'startedAt': started_at,
            'finishedAt': time.time_ns() // 1000000, 'elapsedMs': round((time.monotonic() - start) * 1000),
            'log': logfile.name, 'logSha256': digest(logfile), 'requiredMarker': marker}


def run_utf8_reader(argv, timeout):
    result = subprocess.run(argv, capture_output=True, timeout=timeout)
    result.stdout, result.stderr = result.stdout.decode('utf-8', errors='strict'), result.stderr.decode('utf-8', errors='strict')
    result.check_returncode()
    return result


def command(argv, cwd, env, output, name, budget, marker=None):
    return run_command(argv, cwd, env, Path(output) / (name + '.log'), budget, marker)


def validate_png(raw, width, height, minimum_bytes=10000):
    # The retained strict chunk/CRC/length reader is platform-independent.
    return load('mouse662-macos-native.py').validate_png(raw, width, height, minimum_bytes)


def owned_environment(profile, tree, environment=None):
    env = {key: value for key, value in (os.environ if environment is None else environment).items()
           if not key.endswith(('_TOKEN', '_SECRET', '_PASSWORD')) and key not in ('NODE_OPTIONS', 'ELECTRON_RUN_AS_NODE', 'APPIMAGE', 'APPDIR')}
    env.update(CI='true', PYTHONDONTWRITEBYTECODE='1', PYTHONUTF8='1', PYTHONIOENCODING='utf-8',
               MOUSE_TEST_PROFILE=str(profile), MOUSE_WINDOWS_TEST_PYTHON=str(Path(sys.executable).resolve()),
               MOUSE_WINDOWS_TEST_DRIVER=str(Path(tree) / 'tools/mouse665-windows-retained.py'))
    load('mouse665-windows-fixture.py', tree).prepare_welcome(profile, env)
    return env


class Fixture(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path not in ('/owned-profile', '/owned-secondary'):
            self.send_error(404)
            return
        body = (b'<!doctype html><meta charset="utf-8"><title>Mouse65 owned Windows fixture</title>'
                b'<style>body{background:#173c42;color:white;font:24px sans-serif;padding:48px;min-height:240vh}</style>'
                b'<h1>Mouse65 local fixture</h1><p>Owned CI data only.</p>'
                b'<script>globalThis.mouse660Fixture=true;globalThis.mouse664WindowsFixture=true</script>')
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, *_args):
        pass


def seed(profile, url, marker):
    profile = Path(profile)
    profile.mkdir(parents=True, exist_ok=False)
    page_id, secondary_id, outside_id = (str(uuid.uuid4()) for _ in range(3))
    retired_id = 'port-' + str(uuid.uuid4())
    layout = {'tree': {'axis': 'x', 'ratio': 0.5, 'a': {'id': 'p1'}, 'b': {'id': 'p2'}},
              'slots': {'p1': page_id, 'p2': secondary_id}, 'active': 'p1',
              'tabOrder': [page_id, secondary_id, outside_id, retired_id]}
    room_name = 'Mouse65 preserved Windows room'
    write(profile / 'workspace.json', {
        'browserSessions': {'trader-os-main': [{'id': tab_id, 'url': url, 'lane': 'main'} for tab_id in (page_id, secondary_id, outside_id)]},
        'quadroPreferences': {**layout, 'desktopId': 'desk-3', 'locale': 'ru', 'theme': 'dark'},
        'mouseDesktopsV1': {'schema': 2, 'active': 'desk-3',
            'members': {tab_id: 'desk-3' for tab_id in (page_id, secondary_id, outside_id, retired_id)},
            'items': [{'id': 'desk-3', 'name': room_name, 'layout': layout}]},
        'mouse664WindowsOwnedMarker': marker})
    return {'pageId': page_id, 'pageIds': [page_id, secondary_id], 'outsideId': outside_id, 'retiredId': retired_id, 'roomName': room_name}


def packaged_source_files(tree):
    tree = Path(tree)
    config = strict_json(subprocess.check_output(['node', '-e', "console.log(JSON.stringify(require('./mouse665-windows-build.cjs').files))"], cwd=tree / 'desktop'))
    need(type(config) is list and all(type(value) is str for value in config), 'reviewed Windows build file patterns required')
    def matches(name, pattern):
        return fnmatch.fnmatchcase(name, pattern) or '/**/' in pattern and fnmatch.fnmatchcase(name, pattern.replace('/**/', '/'))
    names = []
    for name in source_paths(tree):
        if not name.startswith('desktop/'):
            continue
        relative = name.removeprefix('desktop/')
        if relative in ('package.json', 'page-pointer-preload.cjs') or relative.endswith('.node'):
            continue
        if any(matches(relative, pattern) for pattern in config if not pattern.startswith('!')) and not any(matches(relative, pattern[1:]) for pattern in config if pattern.startswith('!')):
            names.append(name)
    need(len(names) >= 200, 'complete Windows runtime source inventory required')
    return names


def generated_preload_identity(tree):
    value = strict_json(subprocess.check_output(['node', str(Path(tree) / 'tools/mouse662-page-preload.cjs'), str(tree)], cwd=Path(tree) / 'desktop', timeout=30))
    need(value.get('name') == 'page-pointer-preload.cjs' and 1024 <= value.get('size', 0) <= 1024**2
         and re.fullmatch('[a-f0-9]{64}', value.get('sha256', '')), 'exact generated sandbox preload required')
    return value


def inspect_package(target, tree, output):
    target, tree, output = Path(target), Path(tree), Path(output)
    asar = target / 'resources/app.asar'
    need(not (target / 'resources/port-tools').exists(), 'retired phone tool payload remains')
    names = [name.removeprefix('desktop/') for name in packaged_source_files(tree)]
    code = "const a=require('@electron/asar'),c=require('node:crypto'),path=require('node:path');const f=process.argv[1],names=JSON.parse(require('node:fs').readFileSync(0,'utf8')),sha=b=>c.createHash('sha256').update(b).digest('hex'),p=a.extractFile(f,'page-pointer-preload.cjs');console.log(JSON.stringify({files:a.listPackage(f),hashes:Object.fromEntries(names.map(n=>[n,sha(a.extractFile(f,path.normalize(n)))])),package:JSON.parse(a.extractFile(f,'package.json')),generatedPagePreload:{name:'page-pointer-preload.cjs',size:p.length,sha256:sha(p)}}));"
    data = strict_json(subprocess.check_output(['node', '-e', code, str(asar)], input=json.dumps(names).encode(), cwd=tree / 'desktop', timeout=60))
    retired = load('mouse662-macos-native.py', tree).retired_runtime
    need(not any(retired(name.replace('\\', '/')) for name in data['files']), 'retired Port/Home Share runtime shipped')
    need(data['package'].get('version') == VERSION and data['package'].get('main') == 'mouse-main.cjs', 'installed package identity differs')
    expected = {name.removeprefix('desktop/'): digest(tree / name) for name in packaged_source_files(tree)}
    need(data['hashes'] == expected, 'installed runtime differs from every reviewed packaged source')
    need(data['generatedPagePreload'] == generated_preload_identity(tree), 'installed sandbox page preload differs')
    native = target / 'resources/app.asar.unpacked/mouse-platform.node'
    need(native.is_file() and all(not (target / ('resources/app.asar.unpacked/' + name)).exists()
         for name in ('mouse-native-menu.node', 'mouse-screen-capture.node', 'mouse-account-keychain.node', 'mouse-local-auth.node')),
         'Windows native payload is missing or contains a Mac addon')
    proof = {'pass': True, 'version': VERSION, 'platform': 'win32', 'retiredDesktopPortRuntimeAbsent': True,
             'installedAsar': identity(asar), 'nativeAddon': identity(native), 'sourceFileHashes': expected,
             'files': data['files'], 'generatedPagePreload': data['generatedPagePreload']}
    write(output / 'package-inspection.json', proof)
    return proof
