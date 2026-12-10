#!/usr/bin/env python3
"""Installed Windows65 Explorer drops, read-only viewers and byte-only codecs.

Only actual installed Windows execution can produce acceptance. Portable tests
exercise refusals; historical Mac images are explicitly owned input fixtures.
"""
from __future__ import annotations
import argparse
from collections import Counter
import http.server
import importlib.util
import math
import os
from pathlib import Path, PureWindowsPath
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import threading

spec = importlib.util.spec_from_file_location('mouse664_windows_documents_common', Path(__file__).with_name('mouse665-windows-common.py'))
C = importlib.util.module_from_spec(spec)
spec.loader.exec_module(C)
need, read, write, digest, identity = C.need, C.read, C.write, C.digest, C.identity
old = C.load('mouse662-documents-native.py')
pixels = C.load('mouse660-avatar-pixels.py')
IMAGES, DROPS = old.IMAGES, old.DROPS
MARKER = 'MOUSE_665_WINDOWS_DOCUMENTS_NATIVE_PASS'
SOURCE_FILES = ['tools/mouse665-windows-documents-evidence.py', 'tools/mouse665-windows-document-drop.ps1',
                'tools/test_mouse665_windows_documents_evidence.py', 'desktop/mouse-665-windows-documents.test.cjs',
                'tools/mouse665-windows-common.py', 'tools/mouse662-documents-native.py', 'tools/mouse660-avatar-pixels.py',
                'desktop/mouse-665-windows-documents-smoke.cjs', 'desktop/mouse-662-documents-smoke.cjs',
                'desktop/mouse-windows-image-codec.cjs', 'desktop/mouse-native/image-decoder-windows.cc',
                'desktop/mouse-heif-decode.cjs', 'desktop/mouse-heif-worker.cjs', 'desktop/mouse-heif-color-profile.cjs',
                'tools/fixtures/mouse664-windows-images/documents-manifest.json'] + [
                'tools/fixtures/mouse664-windows-images/' + name for name in IMAGES]


def source_hashes(tree):
    return {name: digest(Path(tree) / name) for name in SOURCE_FILES}


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def rectangle(value):
    need(type(value) is dict and set(value) == {'x', 'y', 'width', 'height'}
         and all(finite(v) for v in value.values()) and value['width'] > 0 and value['height'] > 0,
         'actual positive native rectangle required')
    return value


def inside(box, point):
    return (type(point) is dict and set(point) == {'x', 'y'} and all(type(v) is int for v in point.values())
            and box['x'] <= point['x'] < box['x'] + box['width'] and box['y'] <= point['y'] < box['y'] + box['height'])


def native_click(row, pid):
    need(row.get('source') == 'User32' and row.get('pid') == pid and row.get('posted') is True
         and type(row.get('webContentsId')) is int and row['webContentsId'] > 0
         and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True
                 for event in row.get('events', [])), 'trusted actual User32 click required')


def trusted_drop(value, pid, name, original, owner, config):
    driver, event = value.get('driver', {}), value.get('event', {})
    need(driver.get('schema') == 1 and driver.get('ok') is True and driver.get('fixtureOnly') is True
         and driver.get('source') == 'Windows Explorer' and driver.get('coordinateSpace') == 'physical-screen-pixels'
         and not any(key in driver for key in ('error', 'emergencyRelease', 'releaseError', 'cleanupError')),
         'actual complete Explorer observation required')
    file, source, target, native = (driver.get(key, {}) for key in ('file', 'explorer', 'target', 'input'))
    file_path, profile = PureWindowsPath(file.get('path', '')), PureWindowsPath(config['profile'])
    need(file_path.is_absolute() and file_path.is_relative_to(profile) and len(file_path.relative_to(profile).parts) == 3
         and file_path.relative_to(profile).parts[0].startswith('DropFiles-')
         and file.get('name') == file_path.name == name and file.get('size') == original['size']
         and file.get('sha256') == original['sha256'] and file.get('folderItems') == 1
         and PureWindowsPath(file.get('folder', '')) == file_path.parent,
         'one exact bounded owned Explorer file required')
    need(type(source.get('pid')) is int and source['pid'] > 0 and source['pid'] != pid
         and type(source.get('hwnd')) is int and source['hwnd'] > 0 and source['hwnd'] != owner['hwnd']
         and source.get('newWindow') is True and source.get('selectedCount') == 1
         and PureWindowsPath(source.get('selectedPath', '')) == file_path
         and PureWindowsPath(source.get('folder', '')) == file_path.parent
         and PureWindowsPath(source.get('executable', '')) == PureWindowsPath(config['explorerExecutable']),
         'actual system Explorer source/selection identity differs')
    item = source.get('item', {})
    need(item.get('processId') == source['pid'] and item.get('offscreen') is False and item.get('enabled') is True
         and item.get('controlType') in ('ControlType.ListItem', 'ControlType.DataItem')
         and item.get('name') in (name, PureWindowsPath(name).stem), 'selected visible native file element missing')
    need(target.get('pid') == pid and target.get('hwnd') == owner['hwnd']
         and PureWindowsPath(target.get('executable', '')) == PureWindowsPath(owner['executable'])
         and PureWindowsPath(owner['executable']) == PureWindowsPath(config['executable']),
         'installed native Mouse target identity differs')
    need(all(type(native.get(key)) is int for key in ('mouseDowns', 'mouseUps', 'posted', 'pointerMoves'))
         and native.get('backend') == 'User32' and native.get('gesture') == 'one Explorer OLE drag'
         and native.get('mouseDowns') == native.get('mouseUps') == 1 and native.get('posted') == 2
         and native.get('pointerMoves') == 33 and native.get('mouseReleased') is True
         and native.get('targetBefore') == native.get('targetBeforeRelease') == owner['hwnd'],
         'one fully posted native Explorer drag required')
    start, end = native.get('from'), native.get('to')
    need(inside(rectangle(item.get('bounds')), start) and inside(rectangle(source.get('bounds')), start)
         and inside(rectangle(target.get('bounds')), end) and inside(rectangle(target.get('workArea')), end)
         and native.get('pointer') == end == value.get('target', {}).get('physical')
         and end == {'x': target.get('x'), 'y': target.get('y')}
         and abs(start['x']-end['x'])+abs(start['y']-end['y']) >= 32,
         'actual source/item/target physical coordinates differ')
    work = target['workArea']
    need(work['width'] >= 1072 and work['height'] >= 600 and not inside(rectangle(source['bounds']), end),
         'Explorer obscures the owned native drop target')
    expected = [{'x': round(start['x']+(end['x']-start['x'])*step/32),
                 'y': round(start['y']+(end['y']-start['y'])*step/32)} for step in range(1, 33)]
    need(native.get('path') == expected and driver.get('ownedExplorerClosed') is True and driver.get('originalUnchanged') is True,
         'native pointer path, original file or owned Explorer cleanup differs')
    timeline = [value.get('startedAt'), driver.get('startedAt'), native.get('startedAt'), native.get('finishedAt'), driver.get('finishedAt'), value.get('observedAt')]
    need(all(type(v) is int and v > 0 for v in timeline) and timeline == sorted(timeline)
         and timeline[-1]-timeline[0] <= 60000 and type(event.get('at')) is int
         and native['startedAt'] <= event['at'] <= timeline[-1], 'native drag/drop observation order differs')
    need(type(driver.get('deadlineUnixMs')) is int and driver['deadlineUnixMs'] == value['startedAt']+30000
         and driver['finishedAt'] <= driver['deadlineUnixMs'] and finite(native.get('beforeInputRemaining'))
         and 6000 < native['beforeInputRemaining'] <= 30000,
         'one bounded observation budget must reserve the native release and cleanup before mouse-down')
    surface = value.get('surface')
    need(surface in ('guest', 'shell') and value['target'].get('webContentsId') == owner[surface+'WebContentsId']
         and event.get('trusted') is True and len(event.get('files', [])) == 1
         and event['files'][0].get('name') == name and event['files'][0].get('size') == original['size'],
         'genuine one-file drop was not observed by the intended renderer')
    if surface == 'guest':
        need(event.get('url') == config['url'], 'drop reached another native guest')
    else:
        need(type(event.get('url')) is str and event['url'].startswith('file:///') and event['url'].endswith('/app.asar/mouse/index.html'),
             'drop reached another shell document')


def close_ready(value, baseline):
    probe = value.get('probe', {})
    need(all(probe.get(key) is True for key in ('observed', 'trusted', 'returnedPromise', 'completed'))
         and probe.get('invocations') == 1 and probe.get('error') is None
         and probe.get('selector') == '#stage .pane[data-pane=p0] [data-pane-action=remove]'
         and type(probe.get('startedAt')) is int and type(probe.get('completedAt')) is int
         and probe['completedAt'] >= probe['startedAt'] > 0
         and value.get('room') == baseline['room'] and value.get('tabs') == baseline['tabs']
         and value.get('switching') is False and value.get('classic') == '' and value.get('view') == 'grid'
         and value.get('classicPane') is False and value.get('documents') == 0,
         'ordinary document close did not complete exactly once and restore the room')


def inventory(directory):
    result = C.inventory(directory)
    need(25 <= len(result) <= 80 and all('/' not in row['file'] and row['bytes'] <= 32*1024**2 for row in result),
         'flat bounded complete document evidence required')
    return result


def verify_codecs(directory, codecs):
    need([row.get('input') for row in codecs] == list(IMAGES), 'all five actual installed byte decoder formats required')
    for row in codecs:
        need(tuple(row.get(key) for key in ('sourceWidth', 'sourceHeight', 'orientation', 'width', 'height')) == IMAGES[row['input']], 'decoded image aspect/orientation differs')
        allowed = ('Windows Imaging Component', 'libheif-1.23.7') if row['input'] == 'portrait.heic' else ('Windows Imaging Component',)
        need(row.get('decoder') in allowed and row.get('name') == 'documents-thumbnail-'+row['input']+'.png', 'actual bounded codec path missing')
        image = pixels.decode_png(old.exact_file(directory, row))
        need((image['width'], image['height']) == IMAGES[row['input']][3:] and len(set(image['data'][0::4])) > 8,
             'decoded thumbnail contains no real nonuniform image pixels')
    need(old.jpeg_orientation((directory/'documents-fixture-oriented.jpg').read_bytes()) == 6, 'actual EXIF6 fixture missing')
    tiff = old.tiff_numbers((directory/'documents-fixture-portrait.tiff').read_bytes())
    need((tiff.get(256), tiff.get(257)) == (1080, 1920), 'real TIFF dimensions differ')
    heic = (directory/'documents-fixture-portrait.heic').read_bytes()
    need(heic[4:8] == b'ftyp' and b'heic' in heic[8:64], 'real HEIC input missing')


def image_view(image):
    need(image.get('complete') is True and (image.get('naturalWidth'), image.get('naturalHeight')) == (1080, 1920)
         and image.get('fit') == 'true' and all(finite(image.get(key)) and image[key] > 0 for key in ('width', 'height', 'viewportWidth', 'viewportHeight'))
         and abs(image['width']*1920-image['height']*1080) <= 1920
         and image['width'] <= image['viewportWidth'] and image['height'] <= image['viewportHeight']
         and type(image.get('pixels')) is list and len(image['pixels']) == 64
         and all(type(channel) is int and 0 <= channel <= 255 for channel in image['pixels'])
         and any(channel > 0 for channel in image['pixels'][0::4]), 'image viewer pixels, fit or portrait aspect differs')


def verify_material(directory, value, summary, config, manifest):
    need(value.get('schema') == 1 and value.get('passed') is True and value.get('version') == C.VERSION
         and value.get('platform') == 'win32' and value.get('arch') == 'x64' and value.get('packaged') is True
         and value.get('actualInstalled') is True and value.get('fixtureOnly') is True
         and value.get('physicalUserDeviceVerified') is False and not value.get('error') and not value.get('driverFailure'),
         'actual installed Windows document scope missing')
    for key in ('source', 'execution', 'package', 'installed', 'profile'):
        need(value.get(key) == summary.get(key), 'document '+key+' binding differs')
    process = summary['process']
    need(value.get('pid') == process['pid'] and type(value['pid']) is int and value['pid'] > 0
         and value.get('driverSha256') == summary['driver']['sha256'], 'actual document process/driver differs')
    owner = value.get('nativeOwner', {})
    need(type(owner.get('hwnd')) is int and owner['hwnd'] > 0
         and all(type(owner.get(key)) is int and owner[key] > 0 for key in ('shellWebContentsId', 'guestWebContentsId'))
         and owner['shellWebContentsId'] != owner['guestWebContentsId'], 'actual native shell/guest identity absent')
    inputs = {row.get('name'): row for row in value.get('inputs', [])}
    expected = {'documents-fixture-Mouse625-original.'+suffix for suffix in ('pdf', 'docx', 'xlsx', 'txt')} | {'documents-fixture-'+name for name in IMAGES}
    need(len(value.get('inputs', [])) == len(expected) and set(inputs) == expected, 'exact nine original inputs required')
    for row in inputs.values():
        old.exact_file(directory, row)
    need(value.get('imageFixtureManifest') == manifest and manifest.get('fixtureOnly') is True and list(manifest['files']) == list(IMAGES), 'pinned owned image manifest differs')
    for name, proof in manifest['files'].items():
        actual = inputs['documents-fixture-'+name]
        need((actual['size'], actual['sha256']) == (proof['size'], proof['sha256'])
             and tuple(proof[key] for key in ('sourceWidth', 'sourceHeight', 'orientation')) == IMAGES[name][:3],
             'retained original image input bytes/orientation differ')
    need(value.get('originalAfter') == value.get('inputs') and value.get('originalFilesUnchanged') is True
         and value.get('originalPagesPreserved') is True and value.get('documentsClosed') is True
         and value.get('invalidImageInputsRejected') is True, 'original files/pages or document cleanup changed')
    isolation = value.get('fixtureIsolation', {})
    need(isolation.get('method') == 'rename' and len(isolation.get('files', [])) == 9, 'single-file Explorer isolation missing')
    seen = set()
    for row in isolation['files']:
        need(row.get('name') not in seen and 'documents-fixture-'+row.get('name', '') in inputs
             and row.get('sameFile') is True and row.get('originalRemoved') is True and row.get('entries') == 1
             and re.fullmatch(r'DropFiles-[^\\/]+-[0-9]{2}', row.get('folder', '')),
             'Explorer did not select an isolated unchanged original')
        seen.add(row['name'])
        need(all(row.get(key) == inputs['documents-fixture-'+row['name']][key] for key in ('size', 'sha256')), 'isolated original bytes differ')
    verify_codecs(directory, value.get('imageCodecs', []))
    need([(row.get('kind'), row.get('input'), row.get('surface')) for row in value.get('drops', [])] == DROPS, 'six actual viewer/drop scenarios required')
    baseline = value.get('baseline', {})
    need(type(baseline.get('room')) is str and baseline['room'] and type(baseline.get('tabs')) is list
         and len(baseline['tabs']) >= 2 and baseline['tabs'] == sorted(set(baseline['tabs'])), 'original room baseline missing')
    for row in value['drops']:
        original = inputs['documents-fixture-'+row['input']]
        trusted_drop(row, value['pid'], row['input'], original, owner, config)
        view = row.get('readback', {})
        need(row.get('originalSha256') == original['sha256'] and view.get('id') == row.get('id') and type(row.get('id')) is str
             and view.get('visible') is True and view.get('readOnly') is True and view.get('busy') == 'false'
             and view.get('name') == row['input'] and view.get('kind') == row['kind'], 'real read-only document contents absent')
        if row['kind'] == 'pdf':
            need(view.get('pdf', {}).get('width', 0) > 0 and 'Mouse625 PDF fixture' in view['pdf'].get('text', ''), 'PDF rendering/text absent')
        elif row['kind'] == 'docx':
            need(view.get('wordReadOnly', 0) > 0 and all(text in view.get('text', '') for text in ('Mouse625 body original', 'Mouse625 table retained')), 'Word contents absent')
        elif row['kind'] == 'xlsx':
            need(view.get('sheet') == 'true' and view.get('cells') == {'A1': '2', 'A2': '3', 'B1': 'Shared original retained', 'D1': '5'}, 'Excel cells absent')
        else:
            image_view(view.get('image', {}))
        close_ready(row.get('closeReadiness', {}), baseline)
    need([row.get('reason') for row in value.get('cancellations', [])] == ['room', 'navigation'], 'actual stale drop contexts missing')
    for row in value['cancellations']:
        trusted_drop(row, value['pid'], 'Mouse625-original.txt', inputs['documents-fixture-Mouse625-original.txt'], owner, config)
        need(row.get('fixtureReadBarrier') is True and row.get('documents') == 0
             and (row.get('from') != row.get('to') if row['reason'] == 'room' else row.get('afterNavigation', 0) > row.get('beforeNavigation', 0)),
             'actual room/navigation change did not reject the stale file drop')
    clicks = value.get('nativeInputs', [])
    counts = Counter(row.get('selector') for row in clicks)
    need(counts == Counter({'#stage .pane[data-pane=p0] [data-pane-action=remove]': 6, '[data-image-original]': 1,
                           '[data-image-fit]': 1, '#temperature-button': 1, '[data-tone-theme="light"]': 1, '.document-heading': 1}), 'exact image/theme/ordinary-close actions required')
    for row in clicks:
        native_click(row, value['pid'])
    captures = value.get('screenshots', [])
    expected_images = {'documents-'+name+'.png' for _, name, _ in DROPS} | {'documents-image-light.png'}
    need(len(captures) == 7 and {row.get('name') for row in captures} == expected_images, 'seven actual viewer captures required')
    for row in captures:
        need(row.get('source') == 'installed owned WebContents.capturePage' and row.get('webContentsId') == owner['shellWebContentsId']
             and 800 <= row.get('width', 0) <= 8192 and 600 <= row.get('height', 0) <= 8192, 'actual installed shell screenshot required')
        C.validate_png(old.exact_file(directory, row), row['width'], row['height'])
    views = value.get('imageViews', {})
    need((views.get('actual', {}).get('image', {}).get('width'), views.get('actual', {}).get('image', {}).get('height')) == (1080, 1920)
         and views.get('light', {}).get('image', {}).get('complete') is True, '100% or light image view missing')


def verify(directory, package, source_tree, source, execution):
    directory, package, tree = Path(directory), Path(package), Path(source_tree)
    summary, value, config = (read(directory/name) for name in ('summary.json', 'documents-native.json', 'documents-fixture.json'))
    need(summary.get('schema') == 'mouse65-windows-documents/v1' and summary.get('passed') is True
         and summary.get('actualInstalled') is True and summary.get('fixtureOnly') is True
         and summary.get('physicalUserDeviceVerified') is False and not summary.get('failure'), 'complete installed document acceptance missing')
    need(summary.get('source') == source and summary.get('execution') == execution and summary.get('package') == identity(package)
         and summary.get('sourceFileHashes') == source_hashes(tree), 'exact document source/execution/installer binding differs')
    need(summary.get('artifacts') == inventory(directory), 'complete document artifact inventory differs')
    inspected = read(directory/'package-inspection.json')
    need(inspected.get('pass') is True and inspected.get('version') == C.VERSION and inspected.get('platform') == 'win32'
         and inspected.get('sourceFileHashes') == {name.removeprefix('desktop/'): digest(tree/name) for name in C.packaged_source_files(tree)}
         and inspected.get('generatedPagePreload') == C.generated_preload_identity(tree), 'every installed runtime source/preload must match')
    installed = summary.get('installed', {})
    need(set(installed) == {'executableSha256', 'asarSha256', 'nativeAddonSha256'} and all(re.fullmatch('[a-f0-9]{64}', v) for v in installed.values())
         and installed['asarSha256'] == inspected['installedAsar']['sha256'] and installed['nativeAddonSha256'] == inspected['nativeAddon']['sha256'], 'exact installed payload hashes differ')
    need(summary.get('driver') == identity(directory/'mouse665-windows-document-drop.ps1') == identity(tree/'tools/mouse665-windows-document-drop.ps1')
         and config.get('driverSha256') == summary['driver']['sha256'], 'public native Explorer driver bytes differ')
    need(config.get('schema') == 1 and config.get('version') == C.VERSION and config.get('fixtureOnly') is True
         and all(config.get(key) == summary.get(key) for key in ('source', 'execution', 'package', 'profile'))
         and PureWindowsPath(config['profile']).is_absolute() and PureWindowsPath(config['output']).is_absolute(), 'owned document configuration differs')
    process = summary.get('process', {})
    need(type(process.get('pid')) is int and process['pid'] > 0 and process.get('exitCode') == 0 and process.get('requiredMarker') == MARKER
         and process.get('log') == 'documents-installed.log' and process.get('logSha256') == digest(directory/'documents-installed.log')
         and MARKER in (directory/'documents-installed.log').read_text(encoding='utf-8').splitlines(), 'actual installed process marker missing')
    manifest = read(tree/'tools/fixtures/mouse664-windows-images/documents-manifest.json')
    verify_material(directory, value, summary, config, manifest)
    welcome = read(directory/'documents-welcome.json')
    need(welcome.get('completed') is True and welcome.get('packaged') is True and welcome.get('version') == C.VERSION
         and welcome.get('platform') == 'win32' and welcome.get('pid') == value['pid']
         and welcome.get('executableSha256') == installed['executableSha256'] and welcome.get('action') == 'dismiss'
         and welcome.get('nonGateWebContents') == 0 and welcome.get('selectorBefore') == welcome.get('selectorAfter'), 'fresh welcome was bypassed')
    avatar = read(directory/('mouse-660-avatar-prompt-'+str(value['pid'])+'.json'))
    need(avatar.get('passed') is True and avatar.get('pid') == value['pid'] and avatar.get('source') == source and avatar.get('execution') == execution
         and avatar.get('before', {}).get('avatarChoicePending') is True and avatar.get('after', {}).get('avatarChoicePending') is False
         and avatar.get('selectorBefore') == avatar.get('selectorAfter'), 'fresh avatar prompt was bypassed')
    for prompt in (welcome, avatar):
        need(prompt.get('nativeInputs'), 'actual first-run input missing')
        for row in prompt['nativeInputs']:
            native_click(row, value['pid'])
    return summary


def document_environment(environment):
    # The pwsh runner's module search path is incompatible with Windows
    # PowerShell. Let the child rebuild its defaults, as for Authenticode.
    return {key: value for key, value in environment.items() if key.casefold() != 'psmodulepath'}


def run(args):
    need(sys.platform == 'win32' and platform.machine().lower() in ('amd64', 'x86_64') and os.environ.get('CI') == 'true', 'actual Windows x64 CI required')
    tree, package, executable, output = (Path(getattr(args, name)).resolve() for name in ('source_tree', 'package', 'executable', 'output'))
    source = C.source_identity(args.source, args.run, args.attempt)
    execution = C.execution_identity(source, os.environ)
    need(subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() == args.source, 'exact source checkout required')
    candidate = C.candidate_identity(package)
    C.regular(executable)
    need(executable.name == 'Mouse Browser.exe' and not output.exists(), 'exact installed executable and fresh output required')
    output.mkdir(parents=True)
    root = Path(tempfile.mkdtemp(prefix='mouse64-documents-', dir=os.environ.get('RUNNER_TEMP')))
    server = None
    summary = {'schema': 'mouse65-windows-documents/v1', 'passed': False, 'actualInstalled': True, 'fixtureOnly': True,
               'physicalUserDeviceVerified': False, 'source': source, 'execution': execution, 'package': candidate, 'sourceFileHashes': source_hashes(tree)}
    try:
        inspected = C.inspect_package(executable.parent, tree, output)
        summary['installed'] = {'executableSha256': digest(executable), 'asarSha256': inspected['installedAsar']['sha256'], 'nativeAddonSha256': inspected['nativeAddon']['sha256']}
        driver = output/'mouse665-windows-document-drop.ps1'
        shutil.copyfile(tree/'tools'/driver.name, driver)
        summary['driver'] = identity(driver)
        system = Path(os.environ['SystemRoot'])
        powershell, explorer = system/'System32/WindowsPowerShell/v1.0/powershell.exe', system/'explorer.exe'
        need(powershell.is_file() and explorer.is_file() and not powershell.is_symlink() and not explorer.is_symlink(), 'ordinary installed system PowerShell/Explorer required')
        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), C.Fixture)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = 'http://127.0.0.1:'+str(server.server_port)+'/owned-profile'
        profile = root/'Profile'
        fixture = C.seed(profile, url, 'Mouse65 isolated document drop profile')
        summary['profile'] = str(profile)
        config = {'schema': 1, 'version': C.VERSION, 'fixtureOnly': True, 'source': source, 'execution': execution, 'package': candidate,
                  'profile': str(profile), 'output': str(output), 'url': url, 'driver': str(driver), 'driverSha256': summary['driver']['sha256'],
                  'powershell': str(powershell), 'explorerExecutable': str(explorer), 'executable': str(executable),
                  'imageDirectory': str(tree/'tools/fixtures/mouse664-windows-images'), **fixture}
        config_file = output/'documents-fixture.json';write(config_file, config)
        env = document_environment(C.owned_environment(profile, tree));env['MOUSE_664_WINDOWS_CONFIG'] = str(config_file)
        summary['process'] = C.command([executable, '--mouse-665-windows-documents-smoke'], output, env, output, 'documents-installed', 480, MARKER)
        shutil.copyfile(profile/'mouse-660-welcome-receipt.json', output/'documents-welcome.json')
        summary['passed'] = True;summary['artifacts'] = inventory(output);write(output/'summary.json', summary)
        verify(output, package, tree, source, execution)
        print('MOUSE_665_WINDOWS_DOCUMENTS_PASS', flush=True)
    except Exception as error:
        summary['passed'] = False;summary['failure'] = str(error);write(output/'summary.json', summary)
        raise
    finally:
        if server:
            server.shutdown();server.server_close()
        shutil.rmtree(root, ignore_errors=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('package', 'executable', 'output', 'source-tree', 'source', 'run', 'attempt'):
        parser.add_argument('--'+name, required=True)
    parser.add_argument('--verify-only', action='store_true')
    args = parser.parse_args()
    if args.verify_only:
        summary = read(Path(args.output)/'summary.json')
        verify(args.output, args.package, args.source_tree, C.source_identity(args.source, args.run, args.attempt), summary['execution'])
        print('MOUSE_665_WINDOWS_DOCUMENTS_PASS')
    else:
        run(args)


if __name__ == '__main__':
    main()
