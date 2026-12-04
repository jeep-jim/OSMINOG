#!/usr/bin/env python3
"""Run real Android instrumentation and preserve visible Home60 acceptance evidence."""
import argparse
import hashlib
import importlib.util
import json
import math
import os
from pathlib import Path
import re
import shutil
import signal
import struct
import subprocess
import tempfile
import time
import urllib.parse
import xml.etree.ElementTree as ET


def command(*arguments, timeout=120, check=True):
    return subprocess.run(arguments, check=check, timeout=timeout, text=True,
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT)


def wait_for_launcher_home(output, deadline, boot_read):
    """Observe the SDK image's automatic first-boot handoff; never complete setup."""
    attempts = []
    evidence = output / 'boot-home-readiness.json'

    def persist():
        evidence.write_text(json.dumps(attempts, indent=2) + '\n')

    def read(*arguments):
        remaining = deadline - time.monotonic()
        assert remaining > 0, 'Launcher HOME readiness deadline exceeded'
        return boot_read(*arguments, timeout=min(10, remaining))

    while True:
        home = read('adb', 'shell', 'cmd', 'package', 'resolve-activity', '--brief',
                    '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.HOME')
        attempt = {'attempt': len(attempts) + 1, 'resolveHome': home,
                   'remainingSeconds': max(0, round(deadline - time.monotonic(), 3)), 'provisioning': {}}
        attempts.append(attempt)
        persist()
        components = [line.strip() for line in home.splitlines()
                      if re.fullmatch(r'[A-Za-z0-9_.]+/[A-Za-z0-9_.$]+', line.strip())]
        launcher = len(components) == 1 and re.fullmatch(r'com\.android\.launcher3/[^\s]+', components[0])
        setup = components == ['com.android.sdksetup/.DefaultActivity']
        attempt['state'] = 'launcher' if launcher else 'sdk_setup' if setup else 'unexpected'
        persist()
        for name, arguments in (
                ('sys.boot_completed', ('getprop', 'sys.boot_completed')),
                ('device_provisioned', ('settings', 'get', 'global', 'device_provisioned')),
                ('user_setup_complete', ('settings', 'get', 'secure', 'user_setup_complete'))):
            attempt['provisioning'][name] = read('adb', 'shell', *arguments)
            persist()
        assert launcher or setup, 'Unexpected resolved HOME before app tests: ' + home
        remaining = deadline - time.monotonic()
        assert remaining > 0, 'Launcher HOME readiness deadline exceeded'
        if launcher:
            return components[0]
        # Source6 observed this exact SDKSetup component six seconds after boot.
        # Give its own asynchronous setup time to finish within the original budget.
        # Do not write provisioned settings, start a replacement HOME or accept dialogs.
        time.sleep(min(1, remaining))


def prepare_emulator(output):
    """Require a responsive owned AVD before interpreting app test results."""
    deadline = time.monotonic() + 120
    transport_failures = []
    def boot_read(*arguments, timeout=30):
        # Boot can briefly restart adbd/logd after sys.boot_completed. Retry
        # only read-only preparation, never installation or application tests.
        for attempt in range(3):
            remaining = deadline - time.monotonic()
            assert remaining > 0, 'Boot transport readiness deadline exceeded'
            try:
                result = command(*arguments, timeout=min(timeout, remaining), check=False)
                if result.returncode == 0:
                    return result.stdout
                diagnostic = result.stdout
                code = result.returncode
            except subprocess.TimeoutExpired as error:
                raw = error.stdout or b''
                diagnostic = raw.decode('utf-8', 'replace') if isinstance(raw, bytes) else raw
                code = -1
            state = command('adb', 'get-state', timeout=max(1, min(5, deadline - time.monotonic())), check=False)
            transport_failures.append({'command': list(arguments), 'attempt': attempt + 1, 'exitCode': code,
                                       'output': diagnostic[-32768:], 'deviceState': state.stdout.strip()})
            (output / 'boot-transport-failures.json').write_text(json.dumps(transport_failures, indent=2) + '\n')
            transport_error = state.returncode != 0 or state.stdout.strip() != 'device' or re.search(
                r'offline|waiting for device|device .*not found|no devices|closed|unexpected EOF|transport', diagnostic, re.I)
            assert transport_error and attempt < 2, diagnostic
            command('adb', 'reconnect', 'offline', timeout=max(1, min(10, deadline - time.monotonic())), check=False)
            command('adb', 'wait-for-device', timeout=max(1, min(30, deadline - time.monotonic())), check=False)
        raise AssertionError('Boot transport did not recover')

    assert boot_read('adb', 'shell', 'getprop', 'sys.boot_completed').strip() == '1'
    command('adb', 'shell', 'input', 'keyevent', 'KEYCODE_WAKEUP')
    command('adb', 'shell', 'wm', 'dismiss-keyguard')
    (output / 'boot-logcat.txt').write_text(boot_read('adb', 'logcat', '-d', '-b', 'all'))
    (output / 'boot-last-anr.txt').write_text(boot_read('adb', 'shell', 'dumpsys', 'activity', 'lastanr'))
    home = wait_for_launcher_home(output, deadline, boot_read)
    recovered = False
    healthy = 0
    for index in range(40):
        if time.monotonic() >= deadline:
            break
        remote = f'/sdcard/mouse54-boot-{index}.xml'
        command('adb', 'shell', 'rm', '-f', remote)
        try:
            dump = command('adb', 'shell', 'uiautomator', 'dump', remote,
                           timeout=min(30, max(1, int(deadline - time.monotonic()))), check=False)
            (output / f'boot-dump-{index}.txt').write_text(dump.stdout)
        except subprocess.TimeoutExpired:
            (output / f'boot-dump-{index}.txt').write_text('Fresh boot hierarchy dump timed out.\n')
            healthy = 0
            continue
        result = command('adb', 'shell', 'cat', remote, check=False)
        if result.returncode != 0:
            healthy = 0
            time.sleep(1)
            continue
        xml = result.stdout
        (output / f'boot-window-{index}.xml').write_text(xml)
        try:
            nodes = list(ET.fromstring(xml).iter('node'))
        except ET.ParseError:
            healthy = 0
            time.sleep(1)
            continue
        if not nodes:
            healthy = 0
            time.sleep(1)
            continue
        titles = [n.get('text') for n in nodes if n.get('resource-id') == 'android:id/alertTitle']
        close = [n for n in nodes if n.get('resource-id') == 'android:id/aerr_close']
        if titles:
            # The API35 launcher can ANR during first boot. Preserve evidence,
            # close that exact observed boot dialog once, never an app failure.
            assert titles == ["Quickstep isn't responding"] and len(close) == 1 and not recovered, titles
            capture = subprocess.check_output(['adb', 'exec-out', 'screencap', '-p'], timeout=30)
            assert capture.startswith(b'\x89PNG\r\n\x1a\n')
            (output / 'boot-launcher-anr.png').write_bytes(capture)
            bounds = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', close[0].get('bounds', ''))
            assert bounds
            x1, y1, x2, y2 = map(int, bounds.groups())
            assert x2 > x1 and y2 > y1
            command('adb', 'shell', 'input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2))
            restarted = command('adb', 'shell', 'am', 'start', '-W', '-a', 'android.intent.action.MAIN',
                                '-c', 'android.intent.category.HOME', '-n', home, timeout=45).stdout
            (output / 'boot-home-restart.txt').write_text(restarted)
            assert 'Status: ok' in restarted and 'Error:' not in restarted, restarted
            recovered = True
            healthy = 0
        else:
            assert not close and not any(n.get('package') == 'android' for n in nodes), 'Unexpected system dialog before tests'
            assert any(n.get('package') == 'com.android.launcher3' for n in nodes), 'Launcher is not visibly ready'
            healthy += 1
            if healthy == 2:
                (output / 'emulator-ready.json').write_text(json.dumps({'responsiveDumps': 2, 'bootLauncherRecovered': recovered}) + '\n')
                # Preserve the emulator's own SystemUI/cutout geometry before
                # installing Home, so clipped status icons cannot be attributed
                # to application chrome without an independent baseline.
                image = subprocess.check_output(['adb', 'exec-out', 'screencap', '-p'], timeout=30)
                assert image.startswith(b'\x89PNG\r\n\x1a\n')
                (output / 'boot-before-app.png').write_bytes(image)
                (output / 'boot-display-windows.txt').write_text(
                    command('adb', 'shell', 'dumpsys', 'window', 'displays', timeout=30).stdout)
                return
        time.sleep(1)
    raise AssertionError('Emulator did not become responsive before app testing')


def instrument_group(output, package, class_name, file_name, expected, minimum=False):
    result = command('adb', 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class', class_name,
                     package + '.test/androidx.test.runner.AndroidJUnitRunner', timeout=1000, check=False)
    (output / file_name).write_text(result.stdout)
    match = re.search(r'OK \((\d+) tests?\)', result.stdout)
    count = int(match.group(1)) if match else 0
    assert result.returncode == 0 and (count >= expected if minimum else count == expected), result.stdout[-5000:]
    assert not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', result.stdout)
    return count


def verify_flash(output, package):
    root = Path(__file__).resolve().parents[1]
    temporary = tempfile.TemporaryDirectory(prefix='mouse54-native-flash-')
    fixture_root = Path(temporary.name)
    descriptor = fixture_root / 'fixture.json'
    env = {**os.environ, 'NODE_PATH': str(root / 'desktop/node_modules'),
           'MOUSE_HOME54_FLASH_ROOT': str(fixture_root.resolve()),
           'MOUSE_HOME54_FLASH_DESCRIPTOR': str(descriptor.resolve())}
    log = (output / 'desktop-flash.txt').open('w')
    process = subprocess.Popen(['xvfb-run', '-a', str(root / 'desktop/node_modules/electron/dist/electron'),
                                str(root / 'tools/home60-flash-desktop-fixture.cjs')],
                               cwd=root, env=env, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
    try:
        deadline = time.monotonic() + 90
        while not descriptor.exists() and time.monotonic() < deadline:
            assert process.poll() is None, 'Desktop Flash fixture exited before readiness'
            time.sleep(.2)
        assert descriptor.is_file(), 'Desktop Flash fixture did not become ready'
        fixture = json.loads(descriptor.read_text())
        for key in ('control', 'broker'):
            parsed = urllib.parse.urlsplit(fixture[key])
            assert parsed.scheme == 'http' and parsed.hostname == '127.0.0.1' and parsed.port
            command('adb', 'reverse', 'tcp:' + str(parsed.port), 'tcp:' + str(parsed.port))
        stun = fixture['stun']
        assert re.fullmatch(r'stun:127\.0\.0\.1:[0-9]{1,5}', stun)
        result = command('adb', 'shell', 'am', 'instrument', '-w', '-r',
                         '-e', 'class', 'black.mouse.home.flash.FlashNativeInteropTest',
                         '-e', 'flashControl', fixture['control'], '-e', 'flashToken', fixture['token'],
                         '-e', 'flashBroker', fixture['broker'],
                         '-e', 'flashStun', stun.replace('127.0.0.1', '10.0.2.2'),
                         package + '.test/androidx.test.runner.AndroidJUnitRunner', timeout=1000, check=False)
        (output / 'flash-instrumentation.txt').write_text(result.stdout)
        match = re.search(r'OK \((\d+) tests?\)', result.stdout)
        assert result.returncode == 0 and match and int(match.group(1)) >= 6, result.stdout[-5000:]
        assert not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', result.stdout)
        return int(match.group(1))
    finally:
        try: os.killpg(process.pid, signal.SIGTERM)
        except ProcessLookupError: pass
        try: process.wait(timeout=15)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL); process.wait(timeout=5)
        log.close()
        if (fixture_root / 'evidence').is_dir():
            shutil.copytree(fixture_root / 'evidence', output / 'desktop-flash', dirs_exist_ok=True)
        # Source payloads, local fixture keys and rendezvous tokens are temporary.
        temporary.cleanup()


HTTPS_PAGE = 'https://www.google.com/robots.txt'
HTTPS_ICON = 'https://www.google.com/favicon.ico'
FAVICON_FILES = ('home60-favicon-network.ico', 'home60-favicon-bitmap.argb')


def require_glass(value, message):
    assert value, message


def glass_rectangle(value):
    require_glass(type(value) is list and len(value) == 4 and all(type(n) is int for n in value), 'Integer glass bounds required')
    require_glass(value[0] >= 0 and value[1] >= 0 and value[2] > value[0] and value[3] > value[1], 'Nonempty actual glass bounds required')
    return value


def verify_https_favicon_proof(proof):
    value = proof.get('httpsFaviconProof')
    require_glass(type(value) is dict and value.get('pageUrl') == value.get('currentUrl') == HTTPS_PAGE
         and value.get('iconUrl') == HTTPS_ICON and value.get('securePage') is True
         and value.get('redirectsFollowed') is False and value.get('bitmapMatchesNetworkIcon') is True,
         'Actual same-origin HTTPS favicon and unchanged TLS/redirect policy required')
    require_glass(type(value.get('httpStatus')) is int and value['httpStatus'] == 200
         and type(value.get('networkBytes')) is int and 0 < value['networkBytes'] <= 262144,
         'Bounded successful real favicon response required')
    require_glass(isinstance(value.get('mime'), str) and value['mime'].split(';', 1)[0].strip().lower()
         in ('image/x-icon', 'image/vnd.microsoft.icon', 'image/png', 'image/webp', 'image/avif', 'image/jpeg'),
         'The observed favicon response must be an image')
    for key in ('networkSha256', 'bitmapPixelsSha256'):
        require_glass(isinstance(value.get(key), str) and re.fullmatch('[0-9a-f]{64}', value[key]),
             'Actual network and cached pixel digests required')
    require_glass(all(type(value.get(key)) is int and 0 < value[key] <= 2048 for key in ('bitmapWidth', 'bitmapHeight')),
         'Bounded actual decoded favicon dimensions required')
    observations = value.get('observations')
    require_glass(type(observations) is list and [row.get('theme') for row in observations] == ['light', 'dark'],
         'Real favicon pixels must be visible in both themes')
    for row in observations:
        require_glass(row.get('currentUrl') == HTTPS_PAGE and row.get('securePage') is True and row.get('frameCommitted') is True
             and row.get('screenshot') == 'home60-favicon-' + row['theme'] + '.png',
             'The native favicon observation must belong to the actual secure page')
        page, icon = glass_rectangle(row.get('pageBounds')), glass_rectangle(row.get('faviconBounds'))
        require_glass(page[0] == page[1] == 0 and page[0] <= icon[0] < icon[2] <= page[2]
             and page[1] <= icon[1] < icon[3] <= page[3], 'Actual favicon must lie inside the full-height page')
        drawn, sampled, matched = (row.get(key) for key in ('drawnSizePx', 'sampledPixels', 'matchedPixels'))
        require_glass(type(drawn) is int and 0 < drawn <= min(icon[2] - icon[0], icon[3] - icon[1])
             and type(sampled) is int and type(matched) is int and 0 < sampled <= drawn * drawn
             and 0 <= matched <= sampled, 'Actual bounded native favicon pixel counts required')
        ratio = row.get('matchRatio')
        require_glass(type(ratio) in (int, float) and math.isfinite(ratio) and .80 <= ratio <= 1
             and abs(ratio - matched / sampled) <= 1e-9,
             'Native screenshot pixels must match the decoded cached favicon')


def verify_favicon_files(proof, read_bytes):
    value = proof['httpsFaviconProof']
    expected = ((FAVICON_FILES[0], value['networkBytes'], value['networkSha256']),
                (FAVICON_FILES[1], value['bitmapWidth'] * value['bitmapHeight'] * 4, value['bitmapPixelsSha256']))
    records = []
    for name, size, digest in expected:
        data = read_bytes(name)
        require_glass(type(data) is bytes and len(data) == size and hashlib.sha256(data).hexdigest() == digest,
             'Archived HTTPS favicon or actual cached ARGB pixels differ')
        records.append({'file': name, 'size': size, 'sha256': digest})
    return records


def verify_glass_proof(proof):
    assert proof.get('schema') == 'mouse-home60-glass/v1'
    assert proof.get('fixture') is True and proof.get('physicalPhoneVerified') is False and proof.get('passed') is True
    assert [row.get('theme') for row in proof.get('themes', [])] == ['light', 'dark']
    verify_https_favicon_proof(proof)
    previous_page = None
    previous_frames = 0
    for row in proof['themes']:
        assert all(row.get(key) is True for key in ('pageEdgeToEdge', 'systemBarsTransparent', 'homeMenuHidden',
            'tvPageControlsAbsent', 'addressIconVisible', 'httpIconUnavailable', 'roomCountMatches', 'drawerOpensUpward', 'blurPixelsVerified'))
        assert row.get('iconKind') == 'fallback' and 'addressFaviconVisible' not in row
        assert type(row.get('pageUrl')) is str
        url = urllib.parse.urlsplit(row['pageUrl'])
        assert url.scheme == 'http' and url.hostname == '127.0.0.1' and url.port is not None
        assert 0 < url.port <= 65535 and url.path == '/glass' and not url.query and not url.fragment
        assert url.username is None and url.password is None
        assert previous_page is None or row['pageUrl'] == previous_page
        previous_page = row['pageUrl']
        for key in ('pageBounds', 'addressBounds', 'drawerBounds'):
            value = row[key]
            assert isinstance(value, list) and len(value) == 4 and all(type(n) is int for n in value)
            assert value[0] >= 0 and value[1] >= 0 and value[2] > value[0] and value[3] > value[1]
        page, bar, drawer = (row[key] for key in ('pageBounds', 'addressBounds', 'drawerBounds'))
        assert page[0] == page[1] == 0 and page[0] <= bar[0] < bar[2] <= page[2]
        assert page[1] <= bar[1] < bar[3] <= page[3] and drawer[1] < bar[1] < drawer[3]
        assert type(row['roomWindows']) is int and type(row['accountWindows']) is int
        assert 0 < row['roomWindows'] < row['accountWindows']
        for key in ('frames', 'samplePixels', 'maxSamplePixels'):
            assert type(row[key]) is int and row[key] > 0
        assert type(row.get('framesBeforeTheme')) is int and row['framesBeforeTheme'] >= previous_frames
        assert row['frames'] > row['framesBeforeTheme']
        previous_frames = row['frames']
        assert row['samplePixels'] <= row['maxSamplePixels'] <= 384 * 192
        source, blurred = row['sourceRoughness'], row['blurredRoughness']
        assert type(source) in (int, float) and type(blurred) in (int, float)
        assert math.isfinite(source) and math.isfinite(blurred) and source > 2 and 0 <= blurred < source * .35
    assert all(proof.get(key) is True for key in ('passwordEyeVerified', 'passwordMaskedOnBackground',
        'passwordWindowSecure', 'passwordDialogSecure', 'searchCatalogVerified', 'portComponentsAbsent'))
    flags = proof.get('passwordDialogFlags')
    assert type(flags) is int and -(2**31) <= flags < 2**31 and flags & 8192 == 8192
    assert type(proof.get('searchProviderCount')) is int and proof['searchProviderCount'] == 12


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apks', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    all_apks = list(args.apks.rglob('*.apk'))
    application = [p for p in all_apks if p.name == 'app-debug.apk']
    tests = [p for p in all_apks if p.name == 'app-debug-androidTest.apk']
    assert len(application) == len(tests) == 1
    package = 'black.mouse.home.debug'
    receipt = {'schema': 'mouse-home-android-native/v1', 'source': os.environ.get('GITHUB_SHA'),
               'run': os.environ.get('GITHUB_RUN_ID'), 'attempt': os.environ.get('GITHUB_RUN_ATTEMPT'),
               'physicalPhoneVerified': False, 'passed': False,
               'apkSha256': hashlib.sha256(application[0].read_bytes()).hexdigest()}
    failures = []
    def gate(name, operation):
        try:
            operation()
            return True
        except Exception as error:
            failures.append(name)
            # Keep independent classes running for complete diagnostics. A
            # single failed gate still makes the entire native job fail.
            (args.output / (name + '-failure.txt')).write_text(type(error).__name__ + ': ' + str(error)[-5000:] + '\n')
            print('Native gate failed:', name, flush=True)
            return False

    def welcome_tests():
        receipt['welcomeTests'] = instrument_group(args.output, package, 'black.mouse.home.HomeWelcomeNativeTest',
                                                   'welcome-instrumentation.txt', 3, minimum=True)

    def layout_tests():
        receipt['layoutTests'] = instrument_group(args.output, package, 'black.mouse.home.HomeLayoutNativeTest',
                                                 'layout-instrumentation.txt', 3)
        receipt['referenceLayoutVerified'] = True

    def avatar_tests():
        receipt['avatarTests'] = instrument_group(args.output, package, 'black.mouse.home.HomeAvatarNativeTest',
                                                 'avatar-instrumentation.txt', 2)
        receipt['avatarChoiceVerified'] = True

    def home_tests():
        receipt['instrumentedTests'] = instrument_group(args.output, package, 'black.mouse.home.HomeNativeTest',
                                                       'instrumentation.txt', 6, minimum=True)

    def process_restart():
        (args.output / 'screens').mkdir(exist_ok=True)
        command('adb', 'pull', '/sdcard/Android/data/' + package + '/files/home54-evidence', str(args.output / 'screens'))
        expectations = list((args.output / 'screens').rglob('restart-expectation.json'))
        assert len(expectations) == 1
        expected = json.loads(expectations[0].read_text())
        assert re.fullmatch(r'(?:account-[0-9]+|guest-[a-f0-9-]{36})', expected['profile'])
        command('adb', 'shell', 'am', 'force-stop', package)
        command('adb', 'shell', 'am', 'start', '-W', '-n', package + '/black.mouse.home.MainActivity')
        time.sleep(2)
        screenshot = subprocess.check_output(['adb', 'exec-out', 'screencap', '-p'], timeout=30)
        assert screenshot.startswith(b'\x89PNG\r\n\x1a\n')
        (args.output / 'after-process-restart.png').write_bytes(screenshot)
        command('adb', 'shell', 'uiautomator', 'dump', '/sdcard/mouse54-restart.xml')
        hierarchy = command('adb', 'shell', 'cat', '/sdcard/mouse54-restart.xml').stdout
        (args.output / 'after-process-restart.xml').write_text(hierarchy)
        assert package in hierarchy and 'home_address' in hierarchy
        persisted = json.loads(command('adb', 'shell', 'run-as', package, 'cat',
                                       'files/home/' + expected['profile'] + '.json').stdout)
        actual_windows = {row['id']: row['url'] for row in persisted['windows']}
        expected_windows = {row['id']: row['url'] for row in expected['windows']}
        assert actual_windows == expected_windows and persisted['activeWindow'] == expected['activeWindow']
        assert expected['url'] in actual_windows.values() and len(actual_windows) >= 2
        assert persisted['theme'] == expected['theme']
        receipt['normalWorkspaceSurvivesProcessDeath'] = True
        receipt['themeSurvivesProcessDeath'] = True
        receipt['processRestartVisible'] = True

    def credential_tests():
        command('adb', 'shell', 'dpm', 'set-device-owner',
                package + '/black.mouse.home.identity.CredentialFixtureAdmin')
        receipt['credentialTests'] = instrument_group(args.output, package, 'black.mouse.home.identity.GeckoCredentialTest',
                                                      'credential-instrumentation.txt', 3)
        receipt['credentialSaveFillVerified'] = True

    def web_file_tests():
        receipt['webFileTests'] = instrument_group(args.output, package, 'black.mouse.home.HomeFileInteractionTest',
                                                  'web-file-instrumentation.txt', 2)
        receipt['webFileInteractionsVerified'] = True

    def flash_tests():
        receipt['flashNativeTests'] = verify_flash(args.output, package)
        receipt['directFlashVerified'] = True
        def observed(name):
            return json.loads(command('adb', 'shell', 'cat', '/sdcard/Android/data/' + package + '/files/home54-evidence/' + name + '.json').stdout)
        boundary = observed('home60-surface-files')
        assert boundary['surface'] == 'files' and all(boundary.get(key) is True for key in
            ('screenCapabilityAbsent', 'retiredActionsRejected', 'oneFacade'))
        receipt['retiredScreenBridgeRefused'] = True
        downloads = observed('flash-unified-downloads'); completed = observed('flash-desktop-to-android')
        expected_files = [item for item in completed['verifiedFiles'] if item.get('directory') is not True]
        assert downloads['fixture'] is True and downloads['source'] == 'Flash'
        assert type(downloads['receivedDownloadCount']) is int and downloads['receivedDownloadCount'] == len(expected_files) == 3
        assert downloads['nativeFileActionVerified'] is True and downloads['nativeFolderActionVerified'] is True
        assert completed['receivedFolderActionVerified'] is True and completed['receivedDownloadCount'] == 3
        assert len(downloads['verifiedFiles']) == 3
        assert {item['name']: (item['size'], item['sha256']) for item in downloads['verifiedFiles']} == {
            item['path']: (item['size'], item['sha256']) for item in expected_files}
        assert all(urllib.parse.urlparse(item['uri']).scheme == 'content' and
                   urllib.parse.urlparse(item['uri']).netloc == 'black.mouse.home.test.flash.files' for item in downloads['verifiedFiles'])
        receipt['receivedFlashDownloadsVerified'] = True

    def glass_tests():
        receipt['glassTests'] = instrument_group(args.output, package, 'black.mouse.home.HomeGlassNativeTest',
                                                 'glass-instrumentation.txt', 1)
        base = '/sdcard/Android/data/' + package + '/files/home54-evidence/'
        raw = command('adb', 'shell', 'cat', base + 'home60-glass.json').stdout
        proof = json.loads(raw)
        verify_glass_proof(proof)
        (args.output / 'home60-glass.json').write_text(raw)
        captured = []
        for theme in ('light', 'dark'):
            for surface in ('page', 'drawer', 'favicon'):
                name = 'home60-' + surface + '-' + theme + '.png'
                data = subprocess.check_output(['adb', 'exec-out', 'cat', base + name], timeout=30)
                assert data.startswith(b'\x89PNG\r\n\x1a\n') and data[12:16] == b'IHDR'
                width, height = struct.unpack('>II', data[16:24])
                assert len(data) > 2048 and width >= 300 and height >= 600
                if surface == 'favicon':
                    observation = next(row for row in proof['httpsFaviconProof']['observations'] if row['theme'] == theme)
                    assert observation['pageBounds'][2] <= width and observation['pageBounds'][3] <= height
                (args.output / name).write_bytes(data)
                captured.append({'file': name, 'sha256': hashlib.sha256(data).hexdigest(),
                                 'size': len(data), 'width': width, 'height': height})
        def read_favicon(name):
            data = subprocess.check_output(['adb', 'exec-out', 'cat', base + name], timeout=30)
            (args.output / name).write_bytes(data)
            return data
        receipt['faviconEvidenceFiles'] = verify_favicon_files(proof, read_favicon)
        receipt['glassScreenshots'] = captured
        receipt['glassEvidenceSha256'] = hashlib.sha256(raw.encode()).hexdigest()
        receipt['glassPageNativeVerified'] = True
        receipt['screenSharingRemoved'] = True
        receipt['searchAndPasswordEyeVerified'] = True

    def update_policy_tests():
        receipt['updatePolicyTests'] = instrument_group(args.output, package, 'black.mouse.home.update.HomeUpdatePolicyNativeTest',
                                                      'update-policy-instrumentation.txt', 3)

    def update_button_tests():
        file = Path(__file__).with_name('home60-updater-native.py')
        spec = importlib.util.spec_from_file_location('home60_updater_native', file)
        updater = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(updater)
        proof = updater.verify_update(args.output, args.apks, command)
        assert proof['passed'] is True and proof['actualSettingsUpdateVerified'] is True and proof['updatePreservesHome'] is True
        receipt['updateButtonTests'] = 1
        receipt['actualSettingsUpdateVerified'] = True
        receipt['updatePreservesHome'] = True
        receipt['updateFixtureOnly'] = True
        receipt['updateFromCode'] = 660
        receipt['updateToCode'] = 661
        receipt['updateCandidateSha256'] = proof['candidate']['sha256']

    def tv_tests():
        receipt['tvPortTests'] = instrument_group(args.output, package, 'black.mouse.home.tv.TvPortNativeTest',
                                                 'tv-port-instrumentation.txt', 3)
        receipt['oldPhonePortRetired'] = True
        receipt['tvSenderNativeFixtureVerified'] = True
        receipt['physicalTvVerified'] = False

    def icon_tests():
        receipt['iconDecodeTests'] = instrument_group(args.output, package, 'black.mouse.home.engine.HomeSiteIconTest',
                                                      'icon-instrumentation.txt', 3)

    def durability_tests():
        receipt['flashDurabilityTests'] = instrument_group(args.output, package, 'black.mouse.home.flash.FlashDurabilityTest',
                                                           'flash-durability-instrumentation.txt', 3, minimum=True)

    def flash_process_restart():
        classname = 'black.mouse.home.flash.FlashProcessRestartTest'
        instrument_group(args.output, package, classname + '#prepareTransferCheckpoint',
                         'flash-process-prepare-instrumentation.txt', 1)
        evidence = '/sdcard/Android/data/' + package + '/files/home54-evidence/'
        prepared = json.loads(command('adb', 'shell', 'cat', evidence + 'flash-process-prepare.json').stdout)
        assert prepared['fixture'] is True and prepared['pid'] > 0
        command('adb', 'shell', 'am', 'force-stop', package)
        stopped = command('adb', 'shell', 'pidof', package, check=False)
        assert stopped.returncode in (0, 1) and not stopped.stdout.strip(), stopped.stdout
        (args.output / 'flash-process-stop.json').write_text(json.dumps({
            'processBefore': prepared['pid'], 'pidofExitCode': stopped.returncode,
            'pidofOutput': stopped.stdout.strip(), 'forceStopSucceeded': True}) + '\n')
        instrument_group(args.output, package, classname + '#resumeAfterProcessDeath',
                         'flash-process-restore-instrumentation.txt', 1)
        resumed = json.loads(command('adb', 'shell', 'cat', evidence + 'flash-process-restart.json').stdout)
        assert resumed['fixture'] is True and resumed['processBefore'] == prepared['pid']
        assert resumed['processAfter'] > 0 and resumed['processBefore'] != resumed['processAfter']
        assert resumed['resumedOffset'] == prepared['checkpointBytes'] > 0
        assert resumed['verifiedBytes'] == prepared['totalBytes'] > resumed['resumedOffset']
        assert resumed['sha256'] == prepared['sha256'] and re.fullmatch(r'[a-f0-9]{64}', resumed['sha256'])
        assert all(resumed[key] is True for key in ('freshSourceCapability', 'freshReceiveCapability', 'newPeerApprovalRequired'))
        assert resumed['automaticReconnect'] is False
        assert prepared['completedDownloadCount'] == 1 and resumed['receivedDownloadCount'] == 2
        assert all(resumed.get(key) is True for key in ('receivedDownloadsSurviveProcessDeath', 'receivedDownloadUrisVerified'))
        receipt['flashProcessRestartTests'] = 2
        receipt['flashCheckpointSurvivesProcessDeath'] = True
        receipt['flashResumeRequiresNewConsent'] = True
        receipt['receivedFlashDownloadsSurviveProcessDeath'] = True

    try:
        command('adb', 'wait-for-device')
        assert command('adb', 'shell', 'getprop', 'ro.kernel.qemu').stdout.strip() == '1', 'Native fixture requires an ephemeral emulator'
        assert command('adb', 'shell', 'getprop', 'ro.build.version.sdk').stdout.strip() == '35'
        command('adb', 'shell', 'settings', 'put', 'global', 'window_animation_scale', '0')
        command('adb', 'shell', 'settings', 'put', 'global', 'transition_animation_scale', '0')
        command('adb', 'shell', 'settings', 'put', 'global', 'animator_duration_scale', '0')
        # Use the Pixel 6 AVD's own display geometry; post-boot overrides can
        # clip SystemUI even while application insets are correct.
        (args.output / 'device-display.txt').write_text(
            command('adb', 'shell', 'wm', 'size').stdout + command('adb', 'shell', 'wm', 'density').stdout)
        prepare_emulator(args.output)
        command('adb', 'install', '-r', '-t', str(application[0]))
        command('adb', 'install', '-r', '-t', str(tests[0]))
        command('adb', 'logcat', '-c')
        launch = command('adb', 'shell', 'am', 'start', '-W', '-n', package + '/black.mouse.home.MainActivity')
        (args.output / 'initial-launch.txt').write_text(launch.stdout)
        assert 'Status: ok' in launch.stdout, launch.stdout
        gate('welcome', welcome_tests)
        gate('avatars', avatar_tests)
        gate('layout', layout_tests)
        if gate('home', home_tests):
            gate('process-restart', process_restart)
        gate('credentials', credential_tests)
        gate('web-files', web_file_tests)
        gate('tv-port', tv_tests)
        gate('icons', icon_tests)
        gate('glass', glass_tests)
        gate('update-policy', update_policy_tests)
        gate('flash-durability', durability_tests)
        gate('flash-process-restart', flash_process_restart)
        gate('flash', flash_tests)
        # This final gate replaces the installed debug package with a same-source
        # CI fixture661 through Android's real installer. All app tests run on660.
        gate('update-button', update_button_tests)
        receipt['failedStages'] = failures
        assert not failures, 'Native gates failed: ' + ', '.join(failures)
        receipt['passed'] = True
    finally:
        (args.output / 'screens').mkdir(exist_ok=True)
        command('adb', 'pull', '/sdcard/Android/data/' + package + '/files/home54-evidence',
                str(args.output / 'screens'), check=False)
        command('adb', 'shell', 'uiautomator', 'dump', '/sdcard/mouse54-final.xml', check=False)
        (args.output / 'final-window.xml').write_text(command('adb', 'shell', 'cat', '/sdcard/mouse54-final.xml', check=False).stdout)
        capture = subprocess.run(['adb', 'exec-out', 'screencap', '-p'], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=30)
        if capture.stdout.startswith(b'\x89PNG\r\n\x1a\n'): (args.output / 'final-window.png').write_bytes(capture.stdout)
        (args.output / 'final-display-windows.txt').write_text(
            command('adb', 'shell', 'dumpsys', 'window', 'displays', timeout=30, check=False).stdout)
        log = command('adb', 'logcat', '-d', '-s', 'AndroidRuntime:E', 'Gecko:E', timeout=30, check=False).stdout
        (args.output / 'runtime-errors.txt').write_text(log)
        (args.output / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
    print(json.dumps(receipt))


if __name__ == '__main__':
    main()

