#!/usr/bin/env python3
"""Exact installed Mac62: real Finder file drops, existing viewers and ImageIO.

All files are owned fixtures in a separate profile. No physical owner Mac is
claimed, no permissions are granted, and synthetic DOM drops cannot pass.
"""
from __future__ import annotations
import argparse
from collections import Counter
from datetime import datetime, timezone
import http.server
import importlib.util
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

spec = importlib.util.spec_from_file_location('mouse662_documents_support', Path(__file__).with_name('mouse662-macos-native.py'))
support = importlib.util.module_from_spec(spec)
spec.loader.exec_module(support)
need, read, write, digest, identity = support.need, support.read, support.write, support.digest, support.identity
EXTRA_SOURCES = ['desktop/mouse-662-documents-smoke.cjs', 'desktop/mouse-documents.cjs',
                 'desktop/mouse-document-drop.cjs', 'desktop/mouse-document-images.cjs',
                 'desktop/mouse-document-tabs.cjs', 'desktop/mouse-document-zip.cjs',
                 'desktop/mouse-document-fixtures.cjs', 'desktop/mouse/document-image.js',
                 'desktop/mouse/documents.js', 'desktop/mouse/documents.css',
                 'desktop/mouse/document-word.js', 'desktop/mouse/document-sheet.js',
                 'desktop/mouse/document-formulas.js', 'desktop/mouse/document-pdf.js',
                 'desktop/mouse/document-pdf-viewer.js', 'desktop/mouse-native-build.cjs',
                 'tools/mouse662-document-drop.swift', 'tools/mouse662-documents-native.py',
                 'tools/mouse-documents-ui-check.cjs']
IMAGES = {'portrait.png': (1080, 1920, 1, 180, 320), 'landscape.png': (1920, 1080, 1, 480, 270),
          'oriented.jpg': (1920, 1080, 6, 180, 320), 'portrait.tiff': (1080, 1920, 1, 180, 320),
          'portrait.heic': (1080, 1920, 1, 180, 320)}
DROPS = [('pdf', 'Mouse625-original.pdf', 'guest'), ('docx', 'Mouse625-original.docx', 'shell'),
         ('xlsx', 'Mouse625-original.xlsx', 'guest'), ('image', 'portrait.png', 'shell'),
         ('image', 'portrait.tiff', 'guest'), ('image', 'portrait.heic', 'shell')]


def source_hashes(tree):
    return {name: digest(Path(tree) / name) for name in sorted(set(support.OWNED_FILES + EXTRA_SOURCES))}


def execution_identity(binding, environment):
    execution = support.source_identity(environment.get('GITHUB_SHA'), environment.get('GITHUB_RUN_ID'), environment.get('GITHUB_RUN_ATTEMPT'))
    scope = environment.get('GITHUB_REPOSITORY'), environment.get('GITHUB_REF')
    need(scope == ('jeep-jim/OSMINOG', 'refs/heads/' + support.SOURCE_BRANCH) and execution == binding
         or scope == ('jeep-jim/OSMINOG-Releases', 'refs/heads/' + support.PUBLISHER_BRANCH),
         'only exact source or frozen publisher may run document acceptance')
    return execution


def inventory(output):
    values = []
    for file in sorted(Path(output).iterdir()):
        need(file.is_file() and not file.is_symlink(), 'flat regular document evidence required')
        if file.name == 'documents-summary.json':
            continue
        need(file.stat().st_size <= 32 * 1024**2, 'bounded document evidence required')
        values.append(identity(file))
    need(20 <= len(values) <= 80, 'incomplete or bloated document evidence')
    return values


def exact_file(output, proof):
    need(type(proof) is dict and type(proof.get('name')) is str and Path(proof['name']).name == proof['name'], 'safe proof basename required')
    file = Path(output) / proof['name']
    actual = identity(file)
    need(actual == {key: proof.get(key) for key in actual}, 'exact document proof bytes differ: ' + proof['name'])
    return file.read_bytes()


def tiff_numbers(raw):
    need(len(raw) >= 8 and raw[:4] in (b'II*\x00', b'MM\x00*'), 'real TIFF header required')
    order = '<' if raw[:2] == b'II' else '>'
    offset = struct.unpack_from(order + 'I', raw, 4)[0]
    need(offset + 2 <= len(raw), 'bounded TIFF directory required')
    count = struct.unpack_from(order + 'H', raw, offset)[0]
    need(count <= 4096 and offset + 2 + 12 * count <= len(raw), 'bounded TIFF tags required')
    result = {}
    for index in range(count):
        at = offset + 2 + 12 * index
        tag, kind, size = struct.unpack_from(order + 'HHI', raw, at)
        if size == 1 and kind in (3, 4):
            result[tag] = struct.unpack_from(order + ('H' if kind == 3 else 'I'), raw, at + 8)[0]
    return result


def jpeg_orientation(raw):
    need(raw[:2] == b'\xff\xd8', 'real JPEG header required')
    at = 2
    while at + 4 <= len(raw) and raw[at] == 255:
        while at < len(raw) and raw[at] == 255:
            at += 1
        need(at < len(raw), 'bounded JPEG marker')
        marker = raw[at]
        at += 1
        if marker in (0xd9, 0xda):
            break
        if marker == 1 or 0xd0 <= marker <= 0xd7:
            continue
        need(at + 2 <= len(raw), 'bounded JPEG segment')
        size = struct.unpack_from('>H', raw, at)[0]
        need(size >= 2 and at + size <= len(raw), 'complete JPEG segment required')
        if marker == 0xe1 and raw[at + 2:at + 8] == b'Exif\x00\x00':
            return tiff_numbers(raw[at + 8:at + size]).get(274, 1)
        at += size
    return 1


def trusted_drop(value, pid, name, size):
    driver, event = value.get('driver', {}), value.get('event', {})
    need(driver.get('ok') is True and driver.get('fixtureOnly') is True and driver.get('source') == 'Finder'
         and driver.get('finder', {}).get('bundleID') == 'com.apple.finder'
         and type(driver.get('finder', {}).get('pid')) is int and driver['finder']['pid'] > 0
         and driver.get('file') == {'name': name, 'size': size}
         and driver.get('target', {}).get('pid') == pid, 'actual owned Finder source/target required')
    native = driver.get('input', {})
    need(native.get('backend') == 'CGEvent' and native.get('posted') == 33 and native.get('postAccess') is True
         and native.get('mouseReleased') is True, 'complete native Finder gesture required')
    for position in [native.get('from', {}), native.get('to', {})]:
        need(all(type(position.get(key)) in (int, float) and math.isfinite(position[key]) for key in ('x', 'y')), 'finite native gesture coordinates required')
    need(event.get('trusted') is True and len(event.get('files', [])) == 1
         and event['files'][0].get('name') == name and event['files'][0].get('size') == size,
         'genuine File drop was not observed by the renderer')


def verify(output, package, tree, binding, execution):
    output, tree, package = Path(output), Path(tree), Path(package)
    summary, value = read(output / 'documents-summary.json'), read(output / 'documents-native.json')
    need(summary.get('schema') == 1 and summary.get('passed') is True and summary.get('fixtureOnly') is True
         and summary.get('physicalOwnerMacVerified') is False and summary.get('source') == binding
         and summary.get('execution') == execution and summary.get('package') == identity(package)
         and summary.get('sourceFileHashes') == source_hashes(tree), 'exact document source/execution/package evidence missing')
    need(summary.get('artifacts') == inventory(output), 'complete document artifact inventory differs')
    inspected = read(output / 'package-inspection.json')
    required = {name for name in EXTRA_SOURCES if name.startswith('desktop/') and name != 'desktop/mouse-native-build.cjs'}
    need(required <= set(support.packaged_source_files()), 'document runtime missing from installed ASAR inspection')
    need(inspected.get('pass') is True and inspected.get('sourceFileHashes') == {
        name.removeprefix('desktop/'): digest(tree / name) for name in support.packaged_source_files()}, 'installed document code/source differs')
    need(summary['installed']['asarSha256'] == inspected['installedAsar']['sha256']
         and inspected.get('generatedPagePreload') == support.generated_preload_identity(tree), 'installed ASAR/preload differs')
    process = summary.get('process', {})
    need(process.get('pid') == value.get('pid') and process.get('exitCode') == 0
         and process.get('requiredMarker') == 'MOUSE_662_DOCUMENTS_NATIVE_PASS'
         and process.get('logSha256') == digest(output / 'documents-installed.log')
         and 'MOUSE_662_DOCUMENTS_NATIVE_PASS' in (output / 'documents-installed.log').read_text().splitlines(), 'actual installed process marker missing')
    need(value.get('schema') == 1 and value.get('pass') is True and value.get('version') == support.VERSION
         and value.get('platform') == 'darwin' and value.get('arch') == 'arm64'
         and value.get('actualInstalled') is True and value.get('fixtureOnly') is True and value.get('physicalOwnerMacVerified') is False
         and value.get('source') == binding and value.get('execution') == execution and value.get('package') == identity(package)
         and value.get('installed') == summary.get('installed'), 'native document execution/material differs')
    need(summary.get('driver') == identity(output / 'documents-drag-driver')
         and value.get('driverSha256') == summary['driver']['sha256'], 'native Finder driver differs')
    inputs = {item['name']: item for item in value.get('inputs', [])}
    names = {'documents-fixture-Mouse625-original.' + extension for extension in ('pdf', 'docx', 'xlsx', 'txt')} | {'documents-fixture-' + name for name in IMAGES}
    need(len(value.get('inputs', [])) == len(names) and set(inputs) == names, 'original fixture file inventory differs')
    for item in inputs.values():
        exact_file(output, item)
    need(value.get('originalAfter') == value.get('inputs') and value.get('originalFilesUnchanged') is True
         and value.get('documentsClosed') is True, 'original files or viewer cleanup changed')
    need([item.get('input') for item in value.get('imageIO', [])] == list(IMAGES), 'actual PNG/JPEG/TIFF/HEIC decoder cases missing')
    for item in value['imageIO']:
        source_width, source_height, orientation, width, height = IMAGES[item['input']]
        need((item.get('sourceWidth'), item.get('sourceHeight'), item.get('orientation'), item.get('width'), item.get('height'))
             == (source_width, source_height, orientation, width, height), 'native orientation/aspect ratio was not preserved')
        support.validate_png(exact_file(output, item), width, height, minimum_bytes=64)
    need(jpeg_orientation((output / 'documents-fixture-oriented.jpg').read_bytes()) == 6, 'actual EXIF orientation fixture is absent')
    tiff = tiff_numbers((output / 'documents-fixture-portrait.tiff').read_bytes())
    need((tiff.get(256), tiff.get(257)) == (1080, 1920), 'actual TIFF dimensions differ')
    heic = (output / 'documents-fixture-portrait.heic').read_bytes()
    need(heic[4:8] == b'ftyp' and b'heic' in heic[8:64], 'real HEIC file required')
    need([(item.get('kind'), item.get('input'), item.get('surface')) for item in value.get('drops', [])] == DROPS, 'native drop/viewer scenarios differ')
    for item in value['drops']:
        original = inputs['documents-fixture-' + item['input']]
        trusted_drop(item, value['pid'], item['input'], original['size'])
        view = item.get('readback', {})
        need(item.get('originalSha256') == original['sha256'] and view.get('visible') is True and view.get('readOnly') is True
             and view.get('busy') == 'false' and view.get('name') == item['input'] and view.get('kind') == item['kind'], 'read-only rendered document missing')
        if item['kind'] == 'pdf':
            need(view.get('pdf', {}).get('width', 0) > 0 and 'Mouse625 PDF fixture' in view.get('pdf', {}).get('text', ''), 'PDF renderer/text missing')
        elif item['kind'] == 'docx':
            need(view.get('wordReadOnly', 0) > 0 and all(text in view.get('text', '') for text in ('Mouse625 body original', 'Mouse625 table retained')), 'Word content missing')
        elif item['kind'] == 'xlsx':
            need(view.get('sheet') == 'true' and view.get('cells') == {'A1': '2', 'A2': '3', 'B1': 'Shared original retained', 'D1': '5'}, 'Excel cells missing')
        else:
            image = view.get('image', {})
            need(image.get('complete') is True and (image.get('naturalWidth'), image.get('naturalHeight')) == (1080, 1920)
                 and image.get('fit') == 'true' and abs(image.get('width', 0) * 1920 - image.get('height', 0) * 1080) <= 1920
                 and len(image.get('pixels', [])) == 64 and any(pixel > 0 for pixel in image['pixels'][0::4]), 'decoded image pixels/aspect ratio missing')
    need([item.get('reason') for item in value.get('cancellations', [])] == ['room', 'navigation'], 'context cancellation cases missing')
    for item in value['cancellations']:
        trusted_drop(item, value['pid'], 'Mouse625-original.txt', inputs['documents-fixture-Mouse625-original.txt']['size'])
        need(item.get('fixtureReadBarrier') is True and item.get('documents') == 0, 'stale drop was not rejected by the actual host')
        need(item.get('from') != item.get('to') if item['reason'] == 'room' else item.get('afterNavigation', 0) > item.get('beforeNavigation', 0), 'actual context did not change')
    clicks = value.get('nativeInputs', [])
    counts = Counter(item.get('selector') for item in clicks)
    need(counts['#stage .pane[data-pane=p0] [data-pane-action=remove]'] == 6
         and counts['[data-image-original]'] == 1 and counts['[data-image-fit]'] == 1
         and counts['[data-tone-theme="light"]'] == 1, 'native close/image controls were not exercised')
    need(all(item.get('source') == 'CGEvent' and item.get('posted') is True and item.get('pid') == value['pid']
             and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True for event in item.get('events', [])) for item in clicks), 'image controls lack trusted native click receipts')
    screenshots = value.get('screenshots', [])
    need(len(screenshots) == 7 and len({item.get('name') for item in screenshots}) == 7, 'required actual viewer screenshots missing')
    for item in screenshots:
        support.validate_png(exact_file(output, item), item['width'], item['height'])
    views = value.get('imageViews', {})
    need((views.get('actual', {}).get('image', {}).get('width'), views.get('actual', {}).get('image', {}).get('height')) == (1080, 1920)
         and views.get('light', {}).get('image', {}).get('complete') is True, '100% or light image view missing')
    welcome = read(output / 'documents-welcome.json')
    need(welcome.get('completed') is True and welcome.get('packaged') is True and welcome.get('version') == support.VERSION
         and welcome.get('pid') == value['pid'] and welcome.get('executableSha256') == summary['installed']['executableSha256']
         and welcome.get('action') == 'dismiss' and welcome.get('nonGateWebContents') == 0
         and welcome.get('selectorBefore') == welcome.get('selectorAfter'), 'fresh document welcome was bypassed')
    avatar = read(output / ('mouse-660-avatar-prompt-' + str(value['pid']) + '.json'))
    need(avatar.get('passed') is True and avatar.get('pid') == value['pid'] and avatar.get('source') == binding
         and avatar.get('execution') == execution and avatar.get('before', {}).get('avatarChoicePending') is True
         and avatar.get('after', {}).get('avatarChoicePending') is False
         and avatar.get('selectorBefore') == avatar.get('selectorAfter'), 'fresh document avatar prompt was bypassed')
    for prompt in (welcome, avatar):
        need(prompt.get('nativeInputs') and all(item.get('source') == 'CGEvent' and item.get('posted') is True
             and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True for event in item.get('events', []))
             for item in prompt['nativeInputs']), 'native first-run click proof missing')
    support.verify_display_preflights(output)
    return {'passed': True, 'realFinderDrops': 8, 'actualImageIOFormats': list(IMAGES), 'physicalOwnerMacVerified': False}


def run(args):
    need(sys.platform == 'darwin' and platform.machine() == 'arm64' and os.environ.get('CI') == 'true', 'actual arm64 Mac CI required')
    tree, package, output = Path(args.source_tree).resolve(), Path(args.package).resolve(), Path(args.output).resolve()
    binding = support.source_identity(args.source, args.run, args.attempt)
    execution = execution_identity(binding, os.environ)
    need(package.name == support.PACKAGE and subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() == binding['sha'], 'exact source and Mac62 DMG required')
    need(not output.exists(), 'fresh document evidence directory required'); output.mkdir(parents=True)
    root = Path(tempfile.mkdtemp(prefix='mouse662-documents-', dir=os.environ.get('RUNNER_TEMP')))
    env = {key: value for key, value in os.environ.items() if not key.endswith(('_TOKEN', '_SECRET', '_PASSWORD')) and key not in ('NODE_OPTIONS', 'ELECTRON_RUN_AS_NODE')}
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), support.Fixture); threading.Thread(target=server.serve_forever, daemon=True).start()
    summary = {'schema': 1, 'passed': False, 'fixtureOnly': True, 'physicalOwnerMacVerified': False, 'source': binding, 'execution': execution, 'package': identity(package), 'sourceFileHashes': source_hashes(tree)}
    try:
        support.command(['xcrun', 'swift', tree / 'tools/mouse-647-macos-ci-prompts.swift', '--output', output / 'display-preflight.json'], tree, env, output, 'display-preflight', 45)
        need(read(output / 'display-preflight.json').get('ok') is True, 'native display preflight failed')
        support.command(['xcrun', 'swift', tree / 'tools/mouse-647-macos-ci-prompts.swift', '--python-loopback-fixture', '--output', output / 'python-display-preflight.json'], tree, env, output, 'python-display-preflight', 45)
        support.verify_display_preflights(output)
        target, executable = support.install(package, root); inspected = support.inspect_package(target, tree, output)
        summary['installed'] = {'executableSha256': digest(executable), 'asarSha256': inspected['installedAsar']['sha256']}
        driver = output / 'documents-drag-driver'
        support.command(['xcrun', 'swiftc', tree / 'tools/mouse662-document-drop.swift', '-o', driver, '-framework', 'AppKit', '-framework', 'ApplicationServices', '-framework', 'ImageIO'], tree, env, output, 'compile-driver', 90)
        summary['driver'] = identity(driver)
        need(subprocess.check_output(['lipo', '-archs', driver], text=True).strip() == 'arm64', 'native Finder driver architecture differs')
        profile, url = root / 'Profile', f'http://127.0.0.1:{server.server_port}/owned-profile'
        seed = support.seed(profile, url, uuid.uuid4().hex)
        config = {'schema': 1, 'fixtureOnly': True, 'profile': str(profile), 'output': str(output), 'source': binding, 'execution': execution, 'package': summary['package'], 'url': url, 'driver': str(driver), 'driverSha256': summary['driver']['sha256'], **seed}
        config_file = output / 'documents-fixture.json'; write(config_file, config)
        env.update({'CI': 'true', 'MOUSE_TEST_PROFILE': str(profile), 'MOUSE_662_DOCUMENTS_CONFIG': str(config_file), 'MOUSE_660_NATIVE_CONFIG': str(config_file)})
        summary['process'] = support.command([executable, '--mouse-662-documents-smoke'], output, env, output, 'documents-installed', 240, 'MOUSE_662_DOCUMENTS_NATIVE_PASS')
        shutil.copyfile(profile / 'mouse-660-welcome-receipt.json', output / 'documents-welcome.json')
        summary['passed'] = True; summary['completedAt'] = datetime.now(timezone.utc).isoformat(); summary['artifacts'] = inventory(output); write(output / 'documents-summary.json', summary)
        verify(output, package, tree, binding, execution); print('MOUSE_662_DOCUMENTS_EVIDENCE_PASS', flush=True)
    except Exception as error:
        summary['passed'] = False; summary['error'] = str(error); write(output / 'documents-summary.json', summary); raise
    finally:
        server.shutdown(); server.server_close(); shutil.rmtree(root, ignore_errors=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for option in ('package', 'output', 'source-tree', 'source', 'run', 'attempt'):
        parser.add_argument('--' + option, required=True)
    parser.add_argument('--verify-only', action='store_true'); args = parser.parse_args()
    if args.verify_only:
        binding = support.source_identity(args.source, args.run, args.attempt)
        summary = read(Path(args.output) / 'documents-summary.json')
        verify(args.output, args.package, args.source_tree, binding, summary['execution']); print('MOUSE_662_DOCUMENTS_EVIDENCE_PASS', flush=True)
    else:
        run(args)


if __name__ == '__main__':
    main()
