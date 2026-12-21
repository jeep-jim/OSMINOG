#!/usr/bin/env python3
"""Verify native network filtering, retained gestures and the Android UI.

This limited native check does not qualify a production engine or full native
acceptance. It binds the actual tested debug APK to the unsigned test package.
"""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys

from home_android_test_release import owned_release


PACKAGE = 'black.mouse.home.debug'
CLASS = 'black.mouse.home.HomePullRefresh63NativeTest'
METHOD = 'nativePullRefreshRespectsPageOwnership'
UI_CLASS = 'black.mouse.home.HomeSimplify64NativeTest'
UI_METHOD = 'simplifiedInterfaceAndPrivateState'
UI_PROOF = 'home64-simplify.json'
PRIVATE_CLASS = 'black.mouse.home.HomePrivateState64NativeTest'
PRIVATE_METHOD = 'privateVisitsNeverEnterDiskAndClosingTheLastWindowReturnsToNormal'
UI_CASES = frozenset({
    'home-primary-actions', 'horizontal-room-swipe', 'vertical-overflow-in-main-grid',
    'settings-one-root-and-back', 'direct-account-entry', 'site-theme-and-viewport',
    'page-controls-follow-real-scroll', 'page-menu-current-site-only',
    'existing-site-follows-global-light', 'private-visit-not-persisted',
    'last-private-close-isolates-next-session',
})
UI_SCREENSHOTS = frozenset('home64-' + name + '.png' for name in (
    'home-light', 'home-more-windows', 'settings', 'appearance-dark', 'home-dark',
    'page-dark', 'page-reading', 'page-menu', 'page-light',
))
UI_PAGE_SCREENSHOTS = frozenset('home64-page-' + name + '.png' for name in ('dark', 'reading', 'light'))
COMPONENT = PACKAGE + '.test/androidx.test.runner.AndroidJUnitRunner'
BASE = '/sdcard/Android/data/' + PACKAGE + '/files/home54-evidence/'
PROOF = 'home63-pull-refresh.json'
INSTRUMENTATION_SECONDS = 600
PUBLIC_GECKO = 'org.mozilla.geckoview:geckoview:161.0.20261118180411'


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


NATIVE = load('mouse63_source_check_native_helpers', 'mouse663-android-native.py')
READER = load('mouse63_source_check_pull_reader', 'home63-pull-refresh-evidence.py')
FILTER = load('mouse64_source_check_filter_reader', 'home64-filter-evidence.py')


def need(condition, message):
    if not condition:
        raise ValueError(message)


def record(path):
    need(path.is_file() and not path.is_symlink() and 0 < path.stat().st_size <= 512 * 1024**2,
         'A bounded ordinary original file is required: ' + path.name)
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        while chunk := stream.read(1024 * 1024):
            digest.update(chunk)
    return {'file': path.name, 'size': path.stat().st_size, 'sha256': digest.hexdigest()}


def raw_command(output, name, arguments, timeout=30):
    """Keep exact stdout/stderr bytes even on a nonzero exit or timeout."""
    path = output / name
    with path.open('xb') as stream:
        result = subprocess.run(arguments, stdin=subprocess.DEVNULL, stdout=stream,
                                stderr=subprocess.STDOUT, timeout=timeout, check=False)
    need(result.returncode == 0, name + ' exited with code ' + str(result.returncode))
    return path


def validate_apks(directory, output, release):
    apks = list(directory.rglob('*.apk'))
    expected = {'app-debug.apk', 'app-debug-androidTest.apk'}
    need(len(apks) == 2 and {path.name for path in apks} == expected,
         'Exactly one baseline debug APK and one test APK are required')
    values = {path.name: path for path in apks}
    records = {name: record(path) for name, path in values.items()}
    aapt = Path(os.environ['ANDROID_HOME']) / 'build-tools/36.0.0/aapt2'
    for name, package in (('app-debug.apk', PACKAGE), ('app-debug-androidTest.apk', PACKAGE + '.test')):
        raw = raw_command(output, name + '-badging.txt',
                          [str(aapt), 'dump', 'badging', str(values[name])], 60).read_bytes()
        need(len(raw) <= 2 * 1024**2, 'Bounded original APK badging required')
        text = raw.decode('utf-8')
        rows = [line for line in text.splitlines() if line.startswith('package:')]
        need(len(rows) == 1 and rows[0].startswith("package: name='" + package + "' "),
             'Only the expected debug application/test package may be installed')
        if name == 'app-debug.apk':
            need(re.match(rf"package: name='black\.mouse\.home\.debug' versionCode='{release.code}' versionName='{re.escape(release.version)}'(?:\s|$)", rows[0])
                 and 'application-debuggable' in text, 'The tested candidate must be debuggable')
    return values, records


def run_instrumentation(output):
    path = raw_command(output, 'pull-refresh63-instrumentation.txt',
                       ['adb', 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class', CLASS + '#' + METHOD,
                        COMPONENT], INSTRUMENTATION_SECONDS)
    need(0 < path.stat().st_size <= 8 * 1024**2, 'Bounded complete instrumentation output required')
    text = path.read_bytes().decode('utf-8')
    if 'FAILURES!!!' in text:
        print([line[:170] for line in text.splitlines() if 'AssertionError:' in line][:3])
    need(re.findall(r'(?m)^OK \((\d+) tests?\)\s*$', text) == ['1']
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: class=(\S+)\s*$', text)) == {CLASS}
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: test=(\S+)\s*$', text)) == {METHOD}
         and not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', text),
         'Exactly the requested installed pull-refresh method must pass')
    return record(path)


def run_interface_instrumentation(output):
    path = raw_command(output, 'home64-interface-instrumentation.txt',
                       ['adb', 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class',
                        UI_CLASS + '#' + UI_METHOD, COMPONENT], INSTRUMENTATION_SECONDS)
    need(0 < path.stat().st_size <= 8 * 1024**2, 'Bounded complete interface instrumentation output required')
    text = path.read_bytes().decode('utf-8')
    if 'FAILURES!!!' in text:
        print([line[:170] for line in text.splitlines() if 'AssertionError:' in line][:3])
    need(re.findall(r'(?m)^OK \((\d+) tests?\)\s*
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: test=(\S+)\s*$', text)) == {UI_METHOD}
         and not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', text),
         'Exactly the installed Android64 interface/private-state method must pass')
    return record(path)


def run_filter_instrumentation(output):
    path = raw_command(output, FILTER.LOG,
                       ['adb', 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class',
                        FILTER.SELECTOR, COMPONENT], INSTRUMENTATION_SECONDS)
    FILTER.verify_instrumentation(path.read_bytes())
    return record(path)


def run_private_storage_instrumentation(output):
    path = raw_command(output, 'home64-private-storage-instrumentation.txt',
                       ['adb', 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class',
                        PRIVATE_CLASS + '#' + PRIVATE_METHOD, COMPONENT], 120)
    need(0 < path.stat().st_size <= 8 * 1024**2, 'Bounded complete private storage instrumentation output required')
    text = path.read_bytes().decode('utf-8')
    need(re.findall(r'(?m)^OK \((\d+) tests?\)\s*$', text) == ['1']
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: class=(\S+)\s*$', text)) == {PRIVATE_CLASS}
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: test=(\S+)\s*$', text)) == {PRIVATE_METHOD}
         and not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', text),
         'Exactly the installed Android64 private storage method must pass')
    return record(path)


def verify_home_media(output):
    cls = 'black.mouse.home.HomeMediaPlaybackNativeTest'
    method = 'systemMediaControlsOnly'
    log = raw_command(output, 'home67-media-instrumentation.txt',
                      ['adb', 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class',
                       cls + '#' + method, COMPONENT], 240)
    text = log.read_text()
    need(re.findall(r'(?m)^OK \((\d+) tests?\)\s*$', text) == ['1']
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: class=(\S+)\s*$', text)) == {cls}
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: test=(\S+)\s*$', text)) == {method}
         and not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', text),
         'The installed notification and music shortcut instrumentation must pass')
    files = {}
    for name in ('home67-system-media.json', 'home67-media-home.png', 'home67-media-home.xml'):
        files[name] = record(raw_command(output, name, ['adb', 'exec-out', 'cat', BASE + name]))
    proof = json.loads((output / 'home67-system-media.json').read_text())
    need(all(proof.get(k) is True for k in ('passed', 'sameDocument', 'notification',
         'noteReturnedToSource', 'noOverlay', 'screenOffPauseResume')), 'Incomplete Android media evidence')
    return {'selector': cls + '#' + method, 'instrumentation': record(log), 'files': files}


def verify_video_pause(output):
    selector = 'black.mouse.home.HomeMediaPlaybackNativeTest#videoPausesWhenHidden'
    log = raw_command(output, 'home67-video-instrumentation.txt',
                      ['adb', 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class',
                       selector, COMPONENT], 240)
    text = log.read_text()
    need(re.findall(r'(?m)^OK \((\d+) tests?\)\s*$', text) == ['1']
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: class=(\S+)\s*$', text)) == {selector.split('#')[0]}
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: test=(\S+)\s*$', text)) == {selector.split('#')[1]}
         and not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', text),
         'The installed WebM pause test must pass')
    name = 'home67-video-pause.json'
    path = raw_command(output, name, ['adb', 'exec-out', 'cat', BASE + name])
    proof = json.loads(path.read_text())
    states = [proof[k] for k in ('playing', 'inHome', 'resumedByUser', 'minimized')]
    need(proof.get('passed') is True and proof.get('pageLoads') == 1
         and len({state['loadId'] for state in states}) == 1
         and [v['paused'] for v in states] == [False, True, False, True]
         and all(a['sequence'] < b['sequence'] for a, b in zip(states, states[1:])),
         'Require two actual video pauses in one document and an explicit play between them')
    return {'selector': selector, 'instrumentation': record(log), 'proof': record(path)}


def verify_page_frames(frames, images):
    need(type(frames) is list and len(frames) == 3,
         'Exactly three original painted page observations are required')
    seen = set()
    for frame in frames:
        need(type(frame) is dict and set(frame) == {'file', 'viewBounds', 'samples', 'matched'}
             and frame.get('matched') is True, 'Closed successful painted page observation required')
        name = frame['file']
        need(type(name) is str and name in UI_PAGE_SCREENSHOTS and name not in seen,
             'Each exact dark, reading and light page frame is required once')
        seen.add(name)
        png = images[name]
        bounds = frame['viewBounds']
        need(type(bounds) is list and len(bounds) == 4 and all(type(value) is int for value in bounds),
             'Actual integer Gecko viewport bounds required')
        left, top, right, bottom = bounds
        need(0 <= left < right <= png['width'] and 0 <= top < bottom <= png['height'] and bottom - top > 24,
             'The actual Gecko viewport must lie inside the original PNG')
        coordinates = [(x, y) for y in (top + 6, bottom - 7)
                       for x in (left + (right - left) // 4, left + (right - left) * 3 // 4)]
        need(len(set(coordinates)) == 4, 'Four distinct deterministic page sample points required')
        samples = frame['samples']
        need(type(samples) is list and len(samples) == 4, 'Exactly four original page edge samples required')
        pixels = png.get('data')
        need(type(pixels) is bytes and len(pixels) == png['width'] * png['height'] * 4,
             'The original PNG must decode to complete RGBA display bytes')
        observed = []
        expected_colors = []
        for sample, (x, y) in zip(samples, coordinates):
            need(type(sample) is dict and set(sample) == {'x', 'y', 'actual', 'expected'}
                 and type(sample['x']) is int and type(sample['y']) is int
                 and (sample['x'], sample['y']) == (x, y),
                 'Page sample coordinates must equal the deterministic viewport points')
            need(all(type(sample[key]) is str and re.fullmatch(r'#[a-f0-9]{6}', sample[key])
                     for key in ('actual', 'expected')), 'Exact opaque RGB page color observations required')
            offset = (y * png['width'] + x) * 4
            rgba = pixels[offset:offset + 4]
            need(rgba[3] == 255, 'The sampled original page pixels must be opaque display bytes')
            rgb = tuple(rgba[:3])
            need(sample['actual'] == '#' + rgba[:3].hex(),
                 'Reported page pixels differ from the original hash-bound PNG')
            expected = tuple(int(sample['expected'][at:at + 2], 16) for at in (1, 3, 5))
            need(all(abs(actual - wanted) <= 3 for actual, wanted in zip(rgb, expected)),
                 'The actual painted page edge differs from the native site color')
            observed.append(rgb)
            expected_colors.append(expected)
        need(expected_colors[0] == expected_colors[1] and expected_colors[2] == expected_colors[3],
             'Both samples on one page edge must use the same native site color')
        need(any(any(rgb) for rgb in observed), 'The owned site viewport cannot be a black compositor frame')
    need(seen == UI_PAGE_SCREENSHOTS, 'Every exact painted page frame is required')
    return frames


def verify_interface_evidence(proof, read_file, decode_png):
    need(type(proof) is dict and proof.get('schema') == 'mouse-home64-simplify-v1'
         and proof.get('fixture') is True and proof.get('passed') is True
         and proof.get('physicalPhoneVerified') is False,
         'Successful explicit Android64 fixture evidence required')
    cases = proof.get('cases')
    need(type(cases) is list and 0 < len(cases) <= 64, 'Bounded actual interface observations required')
    ids = []
    for case in cases:
        need(type(case) is dict and type(case.get('id')) is str
             and re.fullmatch(r'[A-Za-z0-9_-]{1,64}', case['id']) and case.get('passed') is True,
             'Each actual interface case must have a successful unique identity')
        ids.append(case['id'])
    need(len(ids) == len(set(ids)), 'Duplicate interface case identity')
    need(set(ids) == UI_CASES, 'Every exact Android64 interface and private-state case is required')
    screenshots = proof.get('screenshots')
    need(type(screenshots) is list and 0 < len(screenshots) <= 32, 'Bounded original interface captures required')
    captured = {}
    page_images = {}
    for expected in screenshots:
        need(type(expected) is dict and set(expected) == {'file', 'size', 'sha256'}, 'Closed capture binding required')
        name = expected['file']
        need(type(name) is str and re.fullmatch(r'home64-[a-z0-9-]+\.png', name)
             and name not in captured, 'Only unique Android64 PNG capture names may be read')
        need(type(expected['size']) is int and 0 < expected['size'] <= 16 * 1024**2
             and type(expected['sha256']) is str and re.fullmatch(r'[a-f0-9]{64}', expected['sha256']),
             'Bounded exact capture byte identity required')
        raw = read_file(name)
        need(type(raw) is bytes and len(raw) == expected['size']
             and hashlib.sha256(raw).hexdigest() == expected['sha256'], 'Original interface capture bytes differ')
        png = decode_png(raw)
        need(type(png['width']) is int and type(png['height']) is int
             and 0 < png['width'] <= 8192 and 0 < png['height'] <= 8192, 'Original capture dimensions are invalid')
        captured[name] = {**expected, 'width': png['width'], 'height': png['height']}
        if name in UI_PAGE_SCREENSHOTS:
            page_images[name] = png
    need(set(captured) == UI_SCREENSHOTS, 'Every exact Android64 interface capture is required')
    frames = verify_page_frames(proof.get('pageFrames'), page_images)
    return {'passed': True, 'cases': ids, 'captures': captured, 'pageFrames': frames, 'physicalPhoneVerified': False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apks', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    need(not args.output.is_symlink() and not (args.output / 'source-check-receipt.json').exists()
         and not (args.output / 'receipt.json').exists(), 'A fresh diagnostic output is required')
    release = owned_release(os.environ)
    receipt = {'schema': release.schema('native'),
               'source': os.environ.get('GITHUB_SHA'), 'run': os.environ.get('GITHUB_RUN_ID'),
               'attempt': os.environ.get('GITHUB_RUN_ATTEMPT'), 'publicGeckoBaseline': False,
               'releaseMode': 'test', 'customEngine': True, 'productionQualified': False,
               'productionEngineVerified': False, 'releaseCandidate': False, 'fullAcceptance': False,
               'signingPerformed': False, 'physicalPhoneVerified': False, 'passed': False,
               'instrumentationSelector': CLASS + '#' + METHOD,
               'interfaceInstrumentationSelector': UI_CLASS + '#' + UI_METHOD,
               'filterInstrumentationSelector': FILTER.SELECTOR,
               'privateStorageInstrumentationSelector': PRIVATE_CLASS + '#' + PRIVATE_METHOD,
               'instrumentationTimeoutSeconds': INSTRUMENTATION_SECONDS}
    failures = []
    phase = 'source-context'
    owned_emulator = False
    try:
        need(re.fullmatch(r'[a-f0-9]{40}', receipt['source'] or '')
             and all(re.fullmatch(r'[1-9][0-9]*', receipt[key] or '') for key in ('run', 'attempt')),
             'Actual source/run/attempt identity is required')
        declaration = Path(__file__).resolve().parents[1] / 'desktop/home-android/app/build.gradle'
        need("implementation '" + PUBLIC_GECKO + "'" in declaration.read_text(),
             'The source check must retain the exact declared public baseline')
        receipt['publicBaselineDeclaration'] = record(declaration)
        scope_path = args.apks / 'test-scope.json'
        need(scope_path.is_file() and not scope_path.is_symlink() and 0 < scope_path.stat().st_size <= 1024**2,
             'A bounded original test scope is required')
        scope = json.loads(scope_path.read_text())
        need(scope['schema'] == release.schema('source') and scope['releaseMode'] == 'test'
             and scope['applicationId'] == 'black.mouse.home' and scope['version'] == release.version
             and type(scope['versionCode']) is int and scope['versionCode'] == release.code
             and scope['productionQualified'] is False and scope['fullAcceptance'] is False
             and scope['physicalPhoneVerified'] is False and scope['customEngine'] is True
             and scope['engine']['kind'] == 'diagnostic-custom-rgba'
             and scope['source'] == receipt['source'] and str(scope['run']) == receipt['run']
             and str(scope['attempt']) == receipt['attempt'], 'Exact unsigned test-scope identity is required')
        receipt['testScope'] = record(scope_path)
        receipt['engine'] = scope['engine']
        receipt['expectedGeckoCoordinate'] = scope['engine']['coordinate']
        receipt['unsignedTestApk'] = scope['unsigned']
        phase = 'debug-apk-identity'
        apks, receipt['apks'] = validate_apks(args.apks, args.output, release)
        need(receipt['apks']['app-debug.apk'] == scope['debug']
             and receipt['apks']['app-debug-androidTest.apk'] == scope['instrumentation'],
             'The tested debug and instrumentation APKs must equal the unsigned test scope')
        phase = 'owned-emulator'
        NATIVE.command('adb', 'wait-for-device', timeout=120)
        need(NATIVE.command('adb', 'shell', 'getprop', 'ro.kernel.qemu').stdout.strip() == '1'
             and NATIVE.command('adb', 'shell', 'getprop', 'ro.build.version.sdk').stdout.strip() == '36',
             'Only an owned API36 emulator may receive these debug APKs')
        owned_emulator = True
        NATIVE.prepare_emulator(args.output)
        for setting in ('window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'):
            NATIVE.command('adb', 'shell', 'settings', 'put', 'global', setting, '0')
        phase = 'debug-apk-install'
        for name in ('app-debug.apk', 'app-debug-androidTest.apk'):
            raw_command(args.output, name + '-install.txt', ['adb', 'install', '-r', '-t', str(apks[name])], 120)
        NATIVE.command('adb', 'logcat', '-c')
        # Keep real network evidence even if a later page/UI assertion fails.
        phase = 'network-filter64'
        receipt['filterInstrumentation'] = run_filter_instrumentation(args.output)
        phase = 'original-network-filter64-evidence'
        filter_path = raw_command(args.output, FILTER.PROOF, ['adb', 'exec-out', 'cat', BASE + FILTER.PROOF])
        filter_proof = FILTER.decode_json(filter_path.read_bytes())
        receipt['filterReview'] = FILTER.verify_filter_evidence(filter_proof,
            FILTER.apk_asset_digests(apks['app-debug.apk']))
        receipt['filterProof'] = record(filter_path)
        phase = 'pull-refresh63'
        receipt['instrumentation'] = run_instrumentation(args.output)
        phase = 'original-pull-refresh-evidence'
        proof_path = raw_command(args.output, PROOF, ['adb', 'exec-out', 'cat', BASE + PROOF])
        proof = READER.decode_json(proof_path.read_bytes())
        captures = {}
        def read_file(name):
            need(name in READER.FILES, 'Only exact original pull-refresh captures may be read')
            if name not in captures:
                path = raw_command(args.output, name, ['adb', 'exec-out', 'cat', BASE + name])
                need(0 < path.stat().st_size <= (16 * 1024**2 if name.endswith('.png') else 512 * 1024),
                     'Original pull-refresh capture exceeds its bound')
                captures[name] = path.read_bytes()
            return captures[name]
        receipt['review'] = READER.verify_pull_refresh(proof, read_file, NATIVE.decode_compositor_png)
        receipt['proof'] = record(proof_path)
        need(receipt['review']['passed'] is True and set(captures) == READER.FILES,
             'The same independent reader must accept every original capture')
        phase = 'interface64'
        # Exercise real Compose movement on this isolated API36 emulator.
        # Window-manager transitions remain disabled, as in the other checks.
        NATIVE.command('adb', 'shell', 'settings', 'put', 'global', 'animator_duration_scale', '1')
        try:
            receipt['interfaceInstrumentation'] = run_interface_instrumentation(args.output)
        finally:
            NATIVE.command('adb', 'shell', 'settings', 'put', 'global', 'animator_duration_scale', '0')
        phase = 'original-interface64-evidence'
        ui_path = raw_command(args.output, UI_PROOF, ['adb', 'exec-out', 'cat', BASE + UI_PROOF])
        ui_proof = READER.decode_json(ui_path.read_bytes())
        motion = ui_proof.get('controlsMotion', {})
        need(motion.get('scale') == 1 and ui_proof.get('redundantRevisions') == 0,
             'Real animator scale and unchanged profile revision checks required')
        def read_ui_capture(name):
            path = raw_command(args.output, name, ['adb', 'exec-out', 'cat', BASE + name])
            need(0 < path.stat().st_size <= 16 * 1024**2, 'Original interface capture exceeds its bound')
            return path.read_bytes()
        receipt['interfaceReview'] = verify_interface_evidence(ui_proof, read_ui_capture, NATIVE.decode_compositor_png)
        receipt['interfaceProof'] = record(ui_path)
        phase = 'private-storage64'
        receipt['privateStorageInstrumentation'] = run_private_storage_instrumentation(args.output)
        if release.code in (667, 668, 669, 670):
            phase = 'music-shortcut67'
            NATIVE.command('adb', 'shell', 'settings', 'put', 'global', 'animator_duration_scale', '1')
            try:
                receipt['mediaShortcut'] = verify_home_media(args.output)
                phase = 'video-pause67'
                receipt['videoPause'] = verify_video_pause(args.output)
            finally:
                NATIVE.command('adb', 'shell', 'settings', 'put', 'global', 'animator_duration_scale', '0')
        need({name: record(path) for name, path in apks.items()} == receipt['apks'],
             'The tested debug APK bytes changed during the diagnostic')
        receipt['passed'] = True
    except Exception as error:
        failures.append(phase)
        receipt['failure'] = {'phase': phase, 'type': type(error).__name__, 'message': str(error)[:4000]}
        raise
    finally:
        # The existing collector preserves the primary exception and its partial
        # original fixture files. Its receipt keeps this diagnostic-only schema.
        primary_error = sys.exc_info()[1]
        try:
            if owned_emulator:
                NATIVE.finish_native_diagnostics(args.output, PACKAGE, receipt, failures, None)
            else:
                receipt.update(failedStages=failures, diagnosticsComplete=False)
                (args.output / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
        except Exception as error:
            if primary_error is None:
                raise
            print('Source-check diagnostics also failed: ' + type(error).__name__, file=sys.stderr)
        finally:
            active_error = primary_error or sys.exc_info()[1]
            try:
                temporary = args.output / 'receipt.json'
                if temporary.is_file():
                    temporary.replace(args.output / 'source-check-receipt.json')
            except Exception as error:
                receipt.update(passed=False, diagnosticsComplete=False,
                               receiptFinalizationFailure={'type': type(error).__name__})
                if 'receipt-finalization' not in failures:
                    failures.append('receipt-finalization')
                receipt['failedStages'] = failures
                try:
                    temporary.write_text(json.dumps(receipt, indent=2) + '\n')
                except Exception as write_error:
                    print('Source-check failed receipt could not be saved: ' + type(write_error).__name__, file=sys.stderr)
                if active_error is None:
                    raise
                print('Source-check receipt finalization also failed: ' + type(error).__name__, file=sys.stderr)
    print(json.dumps({'passed': receipt['passed'], 'publicGeckoBaseline': receipt['publicGeckoBaseline'], 'productionQualified': False, 'releaseMode': 'test'}))


if __name__ == '__main__':
    main()
, text) == ['1']
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: class=(\S+)\s*
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: test=(\S+)\s*$', text)) == {UI_METHOD}
         and not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', text),
         'Exactly the installed Android64 interface/private-state method must pass')
    return record(path)


def run_filter_instrumentation(output):
    path = raw_command(output, FILTER.LOG,
                       ['adb', 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class',
                        FILTER.SELECTOR, COMPONENT], INSTRUMENTATION_SECONDS)
    FILTER.verify_instrumentation(path.read_bytes())
    return record(path)


def run_private_storage_instrumentation(output):
    path = raw_command(output, 'home64-private-storage-instrumentation.txt',
                       ['adb', 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class',
                        PRIVATE_CLASS + '#' + PRIVATE_METHOD, COMPONENT], 120)
    need(0 < path.stat().st_size <= 8 * 1024**2, 'Bounded complete private storage instrumentation output required')
    text = path.read_bytes().decode('utf-8')
    need(re.findall(r'(?m)^OK \((\d+) tests?\)\s*$', text) == ['1']
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: class=(\S+)\s*$', text)) == {PRIVATE_CLASS}
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: test=(\S+)\s*$', text)) == {PRIVATE_METHOD}
         and not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', text),
         'Exactly the installed Android64 private storage method must pass')
    return record(path)


def verify_home_media(output):
    cls = 'black.mouse.home.HomeMediaPlaybackNativeTest'
    method = 'systemMediaControlsOnly'
    log = raw_command(output, 'home67-media-instrumentation.txt',
                      ['adb', 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class',
                       cls + '#' + method, COMPONENT], 240)
    text = log.read_text()
    need(re.findall(r'(?m)^OK \((\d+) tests?\)\s*$', text) == ['1']
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: class=(\S+)\s*$', text)) == {cls}
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: test=(\S+)\s*$', text)) == {method}
         and not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', text),
         'The installed notification and music shortcut instrumentation must pass')
    files = {}
    for name in ('home67-system-media.json', 'home67-media-home.png', 'home67-media-home.xml'):
        files[name] = record(raw_command(output, name, ['adb', 'exec-out', 'cat', BASE + name]))
    proof = json.loads((output / 'home67-system-media.json').read_text())
    need(all(proof.get(k) is True for k in ('passed', 'sameDocument', 'notification',
         'noteReturnedToSource', 'noOverlay', 'screenOffPauseResume')), 'Incomplete Android media evidence')
    return {'selector': cls + '#' + method, 'instrumentation': record(log), 'files': files}


def verify_video_pause(output):
    selector = 'black.mouse.home.HomeMediaPlaybackNativeTest#videoPausesWhenHidden'
    log = raw_command(output, 'home67-video-instrumentation.txt',
                      ['adb', 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class',
                       selector, COMPONENT], 240)
    text = log.read_text()
    need(re.findall(r'(?m)^OK \((\d+) tests?\)\s*$', text) == ['1']
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: class=(\S+)\s*$', text)) == {selector.split('#')[0]}
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: test=(\S+)\s*$', text)) == {selector.split('#')[1]}
         and not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', text),
         'The installed WebM pause test must pass')
    name = 'home67-video-pause.json'
    path = raw_command(output, name, ['adb', 'exec-out', 'cat', BASE + name])
    proof = json.loads(path.read_text())
    states = [proof[k] for k in ('playing', 'inHome', 'resumedByUser', 'minimized')]
    need(proof.get('passed') is True and proof.get('pageLoads') == 1
         and len({state['loadId'] for state in states}) == 1
         and [v['paused'] for v in states] == [False, True, False, True]
         and all(a['sequence'] < b['sequence'] for a, b in zip(states, states[1:])),
         'Require two actual video pauses in one document and an explicit play between them')
    return {'selector': selector, 'instrumentation': record(log), 'proof': record(path)}


def verify_page_frames(frames, images):
    need(type(frames) is list and len(frames) == 3,
         'Exactly three original painted page observations are required')
    seen = set()
    for frame in frames:
        need(type(frame) is dict and set(frame) == {'file', 'viewBounds', 'samples', 'matched'}
             and frame.get('matched') is True, 'Closed successful painted page observation required')
        name = frame['file']
        need(type(name) is str and name in UI_PAGE_SCREENSHOTS and name not in seen,
             'Each exact dark, reading and light page frame is required once')
        seen.add(name)
        png = images[name]
        bounds = frame['viewBounds']
        need(type(bounds) is list and len(bounds) == 4 and all(type(value) is int for value in bounds),
             'Actual integer Gecko viewport bounds required')
        left, top, right, bottom = bounds
        need(0 <= left < right <= png['width'] and 0 <= top < bottom <= png['height'] and bottom - top > 24,
             'The actual Gecko viewport must lie inside the original PNG')
        coordinates = [(x, y) for y in (top + 6, bottom - 7)
                       for x in (left + (right - left) // 4, left + (right - left) * 3 // 4)]
        need(len(set(coordinates)) == 4, 'Four distinct deterministic page sample points required')
        samples = frame['samples']
        need(type(samples) is list and len(samples) == 4, 'Exactly four original page edge samples required')
        pixels = png.get('data')
        need(type(pixels) is bytes and len(pixels) == png['width'] * png['height'] * 4,
             'The original PNG must decode to complete RGBA display bytes')
        observed = []
        expected_colors = []
        for sample, (x, y) in zip(samples, coordinates):
            need(type(sample) is dict and set(sample) == {'x', 'y', 'actual', 'expected'}
                 and type(sample['x']) is int and type(sample['y']) is int
                 and (sample['x'], sample['y']) == (x, y),
                 'Page sample coordinates must equal the deterministic viewport points')
            need(all(type(sample[key]) is str and re.fullmatch(r'#[a-f0-9]{6}', sample[key])
                     for key in ('actual', 'expected')), 'Exact opaque RGB page color observations required')
            offset = (y * png['width'] + x) * 4
            rgba = pixels[offset:offset + 4]
            need(rgba[3] == 255, 'The sampled original page pixels must be opaque display bytes')
            rgb = tuple(rgba[:3])
            need(sample['actual'] == '#' + rgba[:3].hex(),
                 'Reported page pixels differ from the original hash-bound PNG')
            expected = tuple(int(sample['expected'][at:at + 2], 16) for at in (1, 3, 5))
            need(all(abs(actual - wanted) <= 3 for actual, wanted in zip(rgb, expected)),
                 'The actual painted page edge differs from the native site color')
            observed.append(rgb)
            expected_colors.append(expected)
        need(expected_colors[0] == expected_colors[1] and expected_colors[2] == expected_colors[3],
             'Both samples on one page edge must use the same native site color')
        need(any(any(rgb) for rgb in observed), 'The owned site viewport cannot be a black compositor frame')
    need(seen == UI_PAGE_SCREENSHOTS, 'Every exact painted page frame is required')
    return frames


def verify_interface_evidence(proof, read_file, decode_png):
    need(type(proof) is dict and proof.get('schema') == 'mouse-home64-simplify-v1'
         and proof.get('fixture') is True and proof.get('passed') is True
         and proof.get('physicalPhoneVerified') is False,
         'Successful explicit Android64 fixture evidence required')
    cases = proof.get('cases')
    need(type(cases) is list and 0 < len(cases) <= 64, 'Bounded actual interface observations required')
    ids = []
    for case in cases:
        need(type(case) is dict and type(case.get('id')) is str
             and re.fullmatch(r'[A-Za-z0-9_-]{1,64}', case['id']) and case.get('passed') is True,
             'Each actual interface case must have a successful unique identity')
        ids.append(case['id'])
    need(len(ids) == len(set(ids)), 'Duplicate interface case identity')
    need(set(ids) == UI_CASES, 'Every exact Android64 interface and private-state case is required')
    screenshots = proof.get('screenshots')
    need(type(screenshots) is list and 0 < len(screenshots) <= 32, 'Bounded original interface captures required')
    captured = {}
    page_images = {}
    for expected in screenshots:
        need(type(expected) is dict and set(expected) == {'file', 'size', 'sha256'}, 'Closed capture binding required')
        name = expected['file']
        need(type(name) is str and re.fullmatch(r'home64-[a-z0-9-]+\.png', name)
             and name not in captured, 'Only unique Android64 PNG capture names may be read')
        need(type(expected['size']) is int and 0 < expected['size'] <= 16 * 1024**2
             and type(expected['sha256']) is str and re.fullmatch(r'[a-f0-9]{64}', expected['sha256']),
             'Bounded exact capture byte identity required')
        raw = read_file(name)
        need(type(raw) is bytes and len(raw) == expected['size']
             and hashlib.sha256(raw).hexdigest() == expected['sha256'], 'Original interface capture bytes differ')
        png = decode_png(raw)
        need(type(png['width']) is int and type(png['height']) is int
             and 0 < png['width'] <= 8192 and 0 < png['height'] <= 8192, 'Original capture dimensions are invalid')
        captured[name] = {**expected, 'width': png['width'], 'height': png['height']}
        if name in UI_PAGE_SCREENSHOTS:
            page_images[name] = png
    need(set(captured) == UI_SCREENSHOTS, 'Every exact Android64 interface capture is required')
    frames = verify_page_frames(proof.get('pageFrames'), page_images)
    return {'passed': True, 'cases': ids, 'captures': captured, 'pageFrames': frames, 'physicalPhoneVerified': False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apks', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    need(not args.output.is_symlink() and not (args.output / 'source-check-receipt.json').exists()
         and not (args.output / 'receipt.json').exists(), 'A fresh diagnostic output is required')
    release = owned_release(os.environ)
    receipt = {'schema': release.schema('native'),
               'source': os.environ.get('GITHUB_SHA'), 'run': os.environ.get('GITHUB_RUN_ID'),
               'attempt': os.environ.get('GITHUB_RUN_ATTEMPT'), 'publicGeckoBaseline': False,
               'releaseMode': 'test', 'customEngine': True, 'productionQualified': False,
               'productionEngineVerified': False, 'releaseCandidate': False, 'fullAcceptance': False,
               'signingPerformed': False, 'physicalPhoneVerified': False, 'passed': False,
               'instrumentationSelector': CLASS + '#' + METHOD,
               'interfaceInstrumentationSelector': UI_CLASS + '#' + UI_METHOD,
               'filterInstrumentationSelector': FILTER.SELECTOR,
               'privateStorageInstrumentationSelector': PRIVATE_CLASS + '#' + PRIVATE_METHOD,
               'instrumentationTimeoutSeconds': INSTRUMENTATION_SECONDS}
    failures = []
    phase = 'source-context'
    owned_emulator = False
    try:
        need(re.fullmatch(r'[a-f0-9]{40}', receipt['source'] or '')
             and all(re.fullmatch(r'[1-9][0-9]*', receipt[key] or '') for key in ('run', 'attempt')),
             'Actual source/run/attempt identity is required')
        declaration = Path(__file__).resolve().parents[1] / 'desktop/home-android/app/build.gradle'
        need("implementation '" + PUBLIC_GECKO + "'" in declaration.read_text(),
             'The source check must retain the exact declared public baseline')
        receipt['publicBaselineDeclaration'] = record(declaration)
        scope_path = args.apks / 'test-scope.json'
        need(scope_path.is_file() and not scope_path.is_symlink() and 0 < scope_path.stat().st_size <= 1024**2,
             'A bounded original test scope is required')
        scope = json.loads(scope_path.read_text())
        need(scope['schema'] == release.schema('source') and scope['releaseMode'] == 'test'
             and scope['applicationId'] == 'black.mouse.home' and scope['version'] == release.version
             and type(scope['versionCode']) is int and scope['versionCode'] == release.code
             and scope['productionQualified'] is False and scope['fullAcceptance'] is False
             and scope['physicalPhoneVerified'] is False and scope['customEngine'] is True
             and scope['engine']['kind'] == 'diagnostic-custom-rgba'
             and scope['source'] == receipt['source'] and str(scope['run']) == receipt['run']
             and str(scope['attempt']) == receipt['attempt'], 'Exact unsigned test-scope identity is required')
        receipt['testScope'] = record(scope_path)
        receipt['engine'] = scope['engine']
        receipt['expectedGeckoCoordinate'] = scope['engine']['coordinate']
        receipt['unsignedTestApk'] = scope['unsigned']
        phase = 'debug-apk-identity'
        apks, receipt['apks'] = validate_apks(args.apks, args.output, release)
        need(receipt['apks']['app-debug.apk'] == scope['debug']
             and receipt['apks']['app-debug-androidTest.apk'] == scope['instrumentation'],
             'The tested debug and instrumentation APKs must equal the unsigned test scope')
        phase = 'owned-emulator'
        NATIVE.command('adb', 'wait-for-device', timeout=120)
        need(NATIVE.command('adb', 'shell', 'getprop', 'ro.kernel.qemu').stdout.strip() == '1'
             and NATIVE.command('adb', 'shell', 'getprop', 'ro.build.version.sdk').stdout.strip() == '36',
             'Only an owned API36 emulator may receive these debug APKs')
        owned_emulator = True
        NATIVE.prepare_emulator(args.output)
        for setting in ('window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'):
            NATIVE.command('adb', 'shell', 'settings', 'put', 'global', setting, '0')
        phase = 'debug-apk-install'
        for name in ('app-debug.apk', 'app-debug-androidTest.apk'):
            raw_command(args.output, name + '-install.txt', ['adb', 'install', '-r', '-t', str(apks[name])], 120)
        NATIVE.command('adb', 'logcat', '-c')
        # Keep real network evidence even if a later page/UI assertion fails.
        phase = 'network-filter64'
        receipt['filterInstrumentation'] = run_filter_instrumentation(args.output)
        phase = 'original-network-filter64-evidence'
        filter_path = raw_command(args.output, FILTER.PROOF, ['adb', 'exec-out', 'cat', BASE + FILTER.PROOF])
        filter_proof = FILTER.decode_json(filter_path.read_bytes())
        receipt['filterReview'] = FILTER.verify_filter_evidence(filter_proof,
            FILTER.apk_asset_digests(apks['app-debug.apk']))
        receipt['filterProof'] = record(filter_path)
        phase = 'pull-refresh63'
        receipt['instrumentation'] = run_instrumentation(args.output)
        phase = 'original-pull-refresh-evidence'
        proof_path = raw_command(args.output, PROOF, ['adb', 'exec-out', 'cat', BASE + PROOF])
        proof = READER.decode_json(proof_path.read_bytes())
        captures = {}
        def read_file(name):
            need(name in READER.FILES, 'Only exact original pull-refresh captures may be read')
            if name not in captures:
                path = raw_command(args.output, name, ['adb', 'exec-out', 'cat', BASE + name])
                need(0 < path.stat().st_size <= (16 * 1024**2 if name.endswith('.png') else 512 * 1024),
                     'Original pull-refresh capture exceeds its bound')
                captures[name] = path.read_bytes()
            return captures[name]
        receipt['review'] = READER.verify_pull_refresh(proof, read_file, NATIVE.decode_compositor_png)
        receipt['proof'] = record(proof_path)
        need(receipt['review']['passed'] is True and set(captures) == READER.FILES,
             'The same independent reader must accept every original capture')
        phase = 'interface64'
        # Exercise real Compose movement on this isolated API36 emulator.
        # Window-manager transitions remain disabled, as in the other checks.
        NATIVE.command('adb', 'shell', 'settings', 'put', 'global', 'animator_duration_scale', '1')
        try:
            receipt['interfaceInstrumentation'] = run_interface_instrumentation(args.output)
        finally:
            NATIVE.command('adb', 'shell', 'settings', 'put', 'global', 'animator_duration_scale', '0')
        phase = 'original-interface64-evidence'
        ui_path = raw_command(args.output, UI_PROOF, ['adb', 'exec-out', 'cat', BASE + UI_PROOF])
        ui_proof = READER.decode_json(ui_path.read_bytes())
        motion = ui_proof.get('controlsMotion', {})
        need(motion.get('scale') == 1 and ui_proof.get('redundantRevisions') == 0,
             'Real animator scale and unchanged profile revision checks required')
        def read_ui_capture(name):
            path = raw_command(args.output, name, ['adb', 'exec-out', 'cat', BASE + name])
            need(0 < path.stat().st_size <= 16 * 1024**2, 'Original interface capture exceeds its bound')
            return path.read_bytes()
        receipt['interfaceReview'] = verify_interface_evidence(ui_proof, read_ui_capture, NATIVE.decode_compositor_png)
        receipt['interfaceProof'] = record(ui_path)
        phase = 'private-storage64'
        receipt['privateStorageInstrumentation'] = run_private_storage_instrumentation(args.output)
        if release.code in (667, 668, 669, 670):
            phase = 'music-shortcut67'
            NATIVE.command('adb', 'shell', 'settings', 'put', 'global', 'animator_duration_scale', '1')
            try:
                receipt['mediaShortcut'] = verify_home_media(args.output)
                phase = 'video-pause67'
                receipt['videoPause'] = verify_video_pause(args.output)
            finally:
                NATIVE.command('adb', 'shell', 'settings', 'put', 'global', 'animator_duration_scale', '0')
        need({name: record(path) for name, path in apks.items()} == receipt['apks'],
             'The tested debug APK bytes changed during the diagnostic')
        receipt['passed'] = True
    except Exception as error:
        failures.append(phase)
        receipt['failure'] = {'phase': phase, 'type': type(error).__name__, 'message': str(error)[:4000]}
        raise
    finally:
        # The existing collector preserves the primary exception and its partial
        # original fixture files. Its receipt keeps this diagnostic-only schema.
        primary_error = sys.exc_info()[1]
        try:
            if owned_emulator:
                NATIVE.finish_native_diagnostics(args.output, PACKAGE, receipt, failures, None)
            else:
                receipt.update(failedStages=failures, diagnosticsComplete=False)
                (args.output / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
        except Exception as error:
            if primary_error is None:
                raise
            print('Source-check diagnostics also failed: ' + type(error).__name__, file=sys.stderr)
        finally:
            active_error = primary_error or sys.exc_info()[1]
            try:
                temporary = args.output / 'receipt.json'
                if temporary.is_file():
                    temporary.replace(args.output / 'source-check-receipt.json')
            except Exception as error:
                receipt.update(passed=False, diagnosticsComplete=False,
                               receiptFinalizationFailure={'type': type(error).__name__})
                if 'receipt-finalization' not in failures:
                    failures.append('receipt-finalization')
                receipt['failedStages'] = failures
                try:
                    temporary.write_text(json.dumps(receipt, indent=2) + '\n')
                except Exception as write_error:
                    print('Source-check failed receipt could not be saved: ' + type(write_error).__name__, file=sys.stderr)
                if active_error is None:
                    raise
                print('Source-check receipt finalization also failed: ' + type(error).__name__, file=sys.stderr)
    print(json.dumps({'passed': receipt['passed'], 'publicGeckoBaseline': receipt['publicGeckoBaseline'], 'productionQualified': False, 'releaseMode': 'test'}))


if __name__ == '__main__':
    main()
, text)) == {UI_CLASS}
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: test=(\S+)\s*$', text)) == {UI_METHOD}
         and not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', text),
         'Exactly the installed Android64 interface/private-state method must pass')
    return record(path)


def run_filter_instrumentation(output):
    path = raw_command(output, FILTER.LOG,
                       ['adb', 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class',
                        FILTER.SELECTOR, COMPONENT], INSTRUMENTATION_SECONDS)
    FILTER.verify_instrumentation(path.read_bytes())
    return record(path)


def run_private_storage_instrumentation(output):
    path = raw_command(output, 'home64-private-storage-instrumentation.txt',
                       ['adb', 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class',
                        PRIVATE_CLASS + '#' + PRIVATE_METHOD, COMPONENT], 120)
    need(0 < path.stat().st_size <= 8 * 1024**2, 'Bounded complete private storage instrumentation output required')
    text = path.read_bytes().decode('utf-8')
    need(re.findall(r'(?m)^OK \((\d+) tests?\)\s*$', text) == ['1']
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: class=(\S+)\s*$', text)) == {PRIVATE_CLASS}
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: test=(\S+)\s*$', text)) == {PRIVATE_METHOD}
         and not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', text),
         'Exactly the installed Android64 private storage method must pass')
    return record(path)


def verify_home_media(output):
    cls = 'black.mouse.home.HomeMediaPlaybackNativeTest'
    method = 'systemMediaControlsOnly'
    log = raw_command(output, 'home67-media-instrumentation.txt',
                      ['adb', 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class',
                       cls + '#' + method, COMPONENT], 240)
    text = log.read_text()
    need(re.findall(r'(?m)^OK \((\d+) tests?\)\s*$', text) == ['1']
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: class=(\S+)\s*$', text)) == {cls}
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: test=(\S+)\s*$', text)) == {method}
         and not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', text),
         'The installed notification and music shortcut instrumentation must pass')
    files = {}
    for name in ('home67-system-media.json', 'home67-media-home.png', 'home67-media-home.xml'):
        files[name] = record(raw_command(output, name, ['adb', 'exec-out', 'cat', BASE + name]))
    proof = json.loads((output / 'home67-system-media.json').read_text())
    need(all(proof.get(k) is True for k in ('passed', 'sameDocument', 'notification',
         'noteReturnedToSource', 'noOverlay', 'screenOffPauseResume')), 'Incomplete Android media evidence')
    return {'selector': cls + '#' + method, 'instrumentation': record(log), 'files': files}


def verify_video_pause(output):
    selector = 'black.mouse.home.HomeMediaPlaybackNativeTest#videoPausesWhenHidden'
    log = raw_command(output, 'home67-video-instrumentation.txt',
                      ['adb', 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class',
                       selector, COMPONENT], 240)
    text = log.read_text()
    need(re.findall(r'(?m)^OK \((\d+) tests?\)\s*$', text) == ['1']
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: class=(\S+)\s*$', text)) == {selector.split('#')[0]}
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: test=(\S+)\s*$', text)) == {selector.split('#')[1]}
         and not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', text),
         'The installed WebM pause test must pass')
    name = 'home67-video-pause.json'
    path = raw_command(output, name, ['adb', 'exec-out', 'cat', BASE + name])
    proof = json.loads(path.read_text())
    states = [proof[k] for k in ('playing', 'inHome', 'resumedByUser', 'minimized')]
    need(proof.get('passed') is True and proof.get('pageLoads') == 1
         and len({state['loadId'] for state in states}) == 1
         and [v['paused'] for v in states] == [False, True, False, True]
         and all(a['sequence'] < b['sequence'] for a, b in zip(states, states[1:])),
         'Require two actual video pauses in one document and an explicit play between them')
    return {'selector': selector, 'instrumentation': record(log), 'proof': record(path)}


def verify_page_frames(frames, images):
    need(type(frames) is list and len(frames) == 3,
         'Exactly three original painted page observations are required')
    seen = set()
    for frame in frames:
        need(type(frame) is dict and set(frame) == {'file', 'viewBounds', 'samples', 'matched'}
             and frame.get('matched') is True, 'Closed successful painted page observation required')
        name = frame['file']
        need(type(name) is str and name in UI_PAGE_SCREENSHOTS and name not in seen,
             'Each exact dark, reading and light page frame is required once')
        seen.add(name)
        png = images[name]
        bounds = frame['viewBounds']
        need(type(bounds) is list and len(bounds) == 4 and all(type(value) is int for value in bounds),
             'Actual integer Gecko viewport bounds required')
        left, top, right, bottom = bounds
        need(0 <= left < right <= png['width'] and 0 <= top < bottom <= png['height'] and bottom - top > 24,
             'The actual Gecko viewport must lie inside the original PNG')
        coordinates = [(x, y) for y in (top + 6, bottom - 7)
                       for x in (left + (right - left) // 4, left + (right - left) * 3 // 4)]
        need(len(set(coordinates)) == 4, 'Four distinct deterministic page sample points required')
        samples = frame['samples']
        need(type(samples) is list and len(samples) == 4, 'Exactly four original page edge samples required')
        pixels = png.get('data')
        need(type(pixels) is bytes and len(pixels) == png['width'] * png['height'] * 4,
             'The original PNG must decode to complete RGBA display bytes')
        observed = []
        expected_colors = []
        for sample, (x, y) in zip(samples, coordinates):
            need(type(sample) is dict and set(sample) == {'x', 'y', 'actual', 'expected'}
                 and type(sample['x']) is int and type(sample['y']) is int
                 and (sample['x'], sample['y']) == (x, y),
                 'Page sample coordinates must equal the deterministic viewport points')
            need(all(type(sample[key]) is str and re.fullmatch(r'#[a-f0-9]{6}', sample[key])
                     for key in ('actual', 'expected')), 'Exact opaque RGB page color observations required')
            offset = (y * png['width'] + x) * 4
            rgba = pixels[offset:offset + 4]
            need(rgba[3] == 255, 'The sampled original page pixels must be opaque display bytes')
            rgb = tuple(rgba[:3])
            need(sample['actual'] == '#' + rgba[:3].hex(),
                 'Reported page pixels differ from the original hash-bound PNG')
            expected = tuple(int(sample['expected'][at:at + 2], 16) for at in (1, 3, 5))
            need(all(abs(actual - wanted) <= 3 for actual, wanted in zip(rgb, expected)),
                 'The actual painted page edge differs from the native site color')
            observed.append(rgb)
            expected_colors.append(expected)
        need(expected_colors[0] == expected_colors[1] and expected_colors[2] == expected_colors[3],
             'Both samples on one page edge must use the same native site color')
        need(any(any(rgb) for rgb in observed), 'The owned site viewport cannot be a black compositor frame')
    need(seen == UI_PAGE_SCREENSHOTS, 'Every exact painted page frame is required')
    return frames


def verify_interface_evidence(proof, read_file, decode_png):
    need(type(proof) is dict and proof.get('schema') == 'mouse-home64-simplify-v1'
         and proof.get('fixture') is True and proof.get('passed') is True
         and proof.get('physicalPhoneVerified') is False,
         'Successful explicit Android64 fixture evidence required')
    cases = proof.get('cases')
    need(type(cases) is list and 0 < len(cases) <= 64, 'Bounded actual interface observations required')
    ids = []
    for case in cases:
        need(type(case) is dict and type(case.get('id')) is str
             and re.fullmatch(r'[A-Za-z0-9_-]{1,64}', case['id']) and case.get('passed') is True,
             'Each actual interface case must have a successful unique identity')
        ids.append(case['id'])
    need(len(ids) == len(set(ids)), 'Duplicate interface case identity')
    need(set(ids) == UI_CASES, 'Every exact Android64 interface and private-state case is required')
    screenshots = proof.get('screenshots')
    need(type(screenshots) is list and 0 < len(screenshots) <= 32, 'Bounded original interface captures required')
    captured = {}
    page_images = {}
    for expected in screenshots:
        need(type(expected) is dict and set(expected) == {'file', 'size', 'sha256'}, 'Closed capture binding required')
        name = expected['file']
        need(type(name) is str and re.fullmatch(r'home64-[a-z0-9-]+\.png', name)
             and name not in captured, 'Only unique Android64 PNG capture names may be read')
        need(type(expected['size']) is int and 0 < expected['size'] <= 16 * 1024**2
             and type(expected['sha256']) is str and re.fullmatch(r'[a-f0-9]{64}', expected['sha256']),
             'Bounded exact capture byte identity required')
        raw = read_file(name)
        need(type(raw) is bytes and len(raw) == expected['size']
             and hashlib.sha256(raw).hexdigest() == expected['sha256'], 'Original interface capture bytes differ')
        png = decode_png(raw)
        need(type(png['width']) is int and type(png['height']) is int
             and 0 < png['width'] <= 8192 and 0 < png['height'] <= 8192, 'Original capture dimensions are invalid')
        captured[name] = {**expected, 'width': png['width'], 'height': png['height']}
        if name in UI_PAGE_SCREENSHOTS:
            page_images[name] = png
    need(set(captured) == UI_SCREENSHOTS, 'Every exact Android64 interface capture is required')
    frames = verify_page_frames(proof.get('pageFrames'), page_images)
    return {'passed': True, 'cases': ids, 'captures': captured, 'pageFrames': frames, 'physicalPhoneVerified': False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apks', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    need(not args.output.is_symlink() and not (args.output / 'source-check-receipt.json').exists()
         and not (args.output / 'receipt.json').exists(), 'A fresh diagnostic output is required')
    release = owned_release(os.environ)
    receipt = {'schema': release.schema('native'),
               'source': os.environ.get('GITHUB_SHA'), 'run': os.environ.get('GITHUB_RUN_ID'),
               'attempt': os.environ.get('GITHUB_RUN_ATTEMPT'), 'publicGeckoBaseline': False,
               'releaseMode': 'test', 'customEngine': True, 'productionQualified': False,
               'productionEngineVerified': False, 'releaseCandidate': False, 'fullAcceptance': False,
               'signingPerformed': False, 'physicalPhoneVerified': False, 'passed': False,
               'instrumentationSelector': CLASS + '#' + METHOD,
               'interfaceInstrumentationSelector': UI_CLASS + '#' + UI_METHOD,
               'filterInstrumentationSelector': FILTER.SELECTOR,
               'privateStorageInstrumentationSelector': PRIVATE_CLASS + '#' + PRIVATE_METHOD,
               'instrumentationTimeoutSeconds': INSTRUMENTATION_SECONDS}
    failures = []
    phase = 'source-context'
    owned_emulator = False
    try:
        need(re.fullmatch(r'[a-f0-9]{40}', receipt['source'] or '')
             and all(re.fullmatch(r'[1-9][0-9]*', receipt[key] or '') for key in ('run', 'attempt')),
             'Actual source/run/attempt identity is required')
        declaration = Path(__file__).resolve().parents[1] / 'desktop/home-android/app/build.gradle'
        need("implementation '" + PUBLIC_GECKO + "'" in declaration.read_text(),
             'The source check must retain the exact declared public baseline')
        receipt['publicBaselineDeclaration'] = record(declaration)
        scope_path = args.apks / 'test-scope.json'
        need(scope_path.is_file() and not scope_path.is_symlink() and 0 < scope_path.stat().st_size <= 1024**2,
             'A bounded original test scope is required')
        scope = json.loads(scope_path.read_text())
        need(scope['schema'] == release.schema('source') and scope['releaseMode'] == 'test'
             and scope['applicationId'] == 'black.mouse.home' and scope['version'] == release.version
             and type(scope['versionCode']) is int and scope['versionCode'] == release.code
             and scope['productionQualified'] is False and scope['fullAcceptance'] is False
             and scope['physicalPhoneVerified'] is False and scope['customEngine'] is True
             and scope['engine']['kind'] == 'diagnostic-custom-rgba'
             and scope['source'] == receipt['source'] and str(scope['run']) == receipt['run']
             and str(scope['attempt']) == receipt['attempt'], 'Exact unsigned test-scope identity is required')
        receipt['testScope'] = record(scope_path)
        receipt['engine'] = scope['engine']
        receipt['expectedGeckoCoordinate'] = scope['engine']['coordinate']
        receipt['unsignedTestApk'] = scope['unsigned']
        phase = 'debug-apk-identity'
        apks, receipt['apks'] = validate_apks(args.apks, args.output, release)
        need(receipt['apks']['app-debug.apk'] == scope['debug']
             and receipt['apks']['app-debug-androidTest.apk'] == scope['instrumentation'],
             'The tested debug and instrumentation APKs must equal the unsigned test scope')
        phase = 'owned-emulator'
        NATIVE.command('adb', 'wait-for-device', timeout=120)
        need(NATIVE.command('adb', 'shell', 'getprop', 'ro.kernel.qemu').stdout.strip() == '1'
             and NATIVE.command('adb', 'shell', 'getprop', 'ro.build.version.sdk').stdout.strip() == '36',
             'Only an owned API36 emulator may receive these debug APKs')
        owned_emulator = True
        NATIVE.prepare_emulator(args.output)
        for setting in ('window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'):
            NATIVE.command('adb', 'shell', 'settings', 'put', 'global', setting, '0')
        phase = 'debug-apk-install'
        for name in ('app-debug.apk', 'app-debug-androidTest.apk'):
            raw_command(args.output, name + '-install.txt', ['adb', 'install', '-r', '-t', str(apks[name])], 120)
        NATIVE.command('adb', 'logcat', '-c')
        # Keep real network evidence even if a later page/UI assertion fails.
        phase = 'network-filter64'
        receipt['filterInstrumentation'] = run_filter_instrumentation(args.output)
        phase = 'original-network-filter64-evidence'
        filter_path = raw_command(args.output, FILTER.PROOF, ['adb', 'exec-out', 'cat', BASE + FILTER.PROOF])
        filter_proof = FILTER.decode_json(filter_path.read_bytes())
        receipt['filterReview'] = FILTER.verify_filter_evidence(filter_proof,
            FILTER.apk_asset_digests(apks['app-debug.apk']))
        receipt['filterProof'] = record(filter_path)
        phase = 'pull-refresh63'
        receipt['instrumentation'] = run_instrumentation(args.output)
        phase = 'original-pull-refresh-evidence'
        proof_path = raw_command(args.output, PROOF, ['adb', 'exec-out', 'cat', BASE + PROOF])
        proof = READER.decode_json(proof_path.read_bytes())
        captures = {}
        def read_file(name):
            need(name in READER.FILES, 'Only exact original pull-refresh captures may be read')
            if name not in captures:
                path = raw_command(args.output, name, ['adb', 'exec-out', 'cat', BASE + name])
                need(0 < path.stat().st_size <= (16 * 1024**2 if name.endswith('.png') else 512 * 1024),
                     'Original pull-refresh capture exceeds its bound')
                captures[name] = path.read_bytes()
            return captures[name]
        receipt['review'] = READER.verify_pull_refresh(proof, read_file, NATIVE.decode_compositor_png)
        receipt['proof'] = record(proof_path)
        need(receipt['review']['passed'] is True and set(captures) == READER.FILES,
             'The same independent reader must accept every original capture')
        phase = 'interface64'
        # Exercise real Compose movement on this isolated API36 emulator.
        # Window-manager transitions remain disabled, as in the other checks.
        NATIVE.command('adb', 'shell', 'settings', 'put', 'global', 'animator_duration_scale', '1')
        try:
            receipt['interfaceInstrumentation'] = run_interface_instrumentation(args.output)
        finally:
            NATIVE.command('adb', 'shell', 'settings', 'put', 'global', 'animator_duration_scale', '0')
        phase = 'original-interface64-evidence'
        ui_path = raw_command(args.output, UI_PROOF, ['adb', 'exec-out', 'cat', BASE + UI_PROOF])
        ui_proof = READER.decode_json(ui_path.read_bytes())
        motion = ui_proof.get('controlsMotion', {})
        need(motion.get('scale') == 1 and ui_proof.get('redundantRevisions') == 0,
             'Real animator scale and unchanged profile revision checks required')
        def read_ui_capture(name):
            path = raw_command(args.output, name, ['adb', 'exec-out', 'cat', BASE + name])
            need(0 < path.stat().st_size <= 16 * 1024**2, 'Original interface capture exceeds its bound')
            return path.read_bytes()
        receipt['interfaceReview'] = verify_interface_evidence(ui_proof, read_ui_capture, NATIVE.decode_compositor_png)
        receipt['interfaceProof'] = record(ui_path)
        phase = 'private-storage64'
        receipt['privateStorageInstrumentation'] = run_private_storage_instrumentation(args.output)
        if release.code in (667, 668, 669, 670):
            phase = 'music-shortcut67'
            NATIVE.command('adb', 'shell', 'settings', 'put', 'global', 'animator_duration_scale', '1')
            try:
                receipt['mediaShortcut'] = verify_home_media(args.output)
                phase = 'video-pause67'
                receipt['videoPause'] = verify_video_pause(args.output)
            finally:
                NATIVE.command('adb', 'shell', 'settings', 'put', 'global', 'animator_duration_scale', '0')
        need({name: record(path) for name, path in apks.items()} == receipt['apks'],
             'The tested debug APK bytes changed during the diagnostic')
        receipt['passed'] = True
    except Exception as error:
        failures.append(phase)
        receipt['failure'] = {'phase': phase, 'type': type(error).__name__, 'message': str(error)[:4000]}
        raise
    finally:
        # The existing collector preserves the primary exception and its partial
        # original fixture files. Its receipt keeps this diagnostic-only schema.
        primary_error = sys.exc_info()[1]
        try:
            if owned_emulator:
                NATIVE.finish_native_diagnostics(args.output, PACKAGE, receipt, failures, None)
            else:
                receipt.update(failedStages=failures, diagnosticsComplete=False)
                (args.output / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
        except Exception as error:
            if primary_error is None:
                raise
            print('Source-check diagnostics also failed: ' + type(error).__name__, file=sys.stderr)
        finally:
            active_error = primary_error or sys.exc_info()[1]
            try:
                temporary = args.output / 'receipt.json'
                if temporary.is_file():
                    temporary.replace(args.output / 'source-check-receipt.json')
            except Exception as error:
                receipt.update(passed=False, diagnosticsComplete=False,
                               receiptFinalizationFailure={'type': type(error).__name__})
                if 'receipt-finalization' not in failures:
                    failures.append('receipt-finalization')
                receipt['failedStages'] = failures
                try:
                    temporary.write_text(json.dumps(receipt, indent=2) + '\n')
                except Exception as write_error:
                    print('Source-check failed receipt could not be saved: ' + type(write_error).__name__, file=sys.stderr)
                if active_error is None:
                    raise
                print('Source-check receipt finalization also failed: ' + type(error).__name__, file=sys.stderr)
    print(json.dumps({'passed': receipt['passed'], 'publicGeckoBaseline': receipt['publicGeckoBaseline'], 'productionQualified': False, 'releaseMode': 'test'}))


if __name__ == '__main__':
    main()
