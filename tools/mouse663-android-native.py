#!/usr/bin/env python3
"""Run real Android instrumentation and preserve visible Home63 acceptance evidence."""
import argparse
import hashlib
import binascii
import zlib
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
import sys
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


def platform_helper():
    file = Path(__file__).with_name('home60-android-platform.py')
    spec = importlib.util.spec_from_file_location('home61_android_platform', file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def native_environment_helper():
    spec = importlib.util.spec_from_file_location('home61_native_environment',
                                                  Path(__file__).with_name('home61-native-environment.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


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
                platform_helper().capture_platform(output, 'mouse-home60-source')
                platform_helper().prepare_software_keyboard(output, 'mouse-home60-source')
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
FAVICON_FILES = ('home62-favicon-network.ico', 'home62-favicon-bitmap.argb')


def require_glass(value, message):
    assert value, message


def glass_rectangle(value):
    require_glass(type(value) is list and len(value) == 4 and all(type(n) is int for n in value), 'Integer glass bounds required')
    require_glass(value[0] >= 0 and value[1] >= 0 and value[2] > value[0] and value[3] > value[1], 'Nonempty actual glass bounds required')
    return value


def _glass_need(value, message):
    require_glass(value, message)


def compositor_number(value):
    return type(value) in (int, float) and math.isfinite(value)


def compositor_rectangle(value):
    _glass_need(type(value) is list and len(value) == 4 and all(type(n) is int for n in value)
                and value[0] >= 0 and value[1] >= 0 and value[2] > value[0] and value[3] > value[1],
                'Actual nonempty compositor rectangle required')
    return value


def edge_color(theme):
    _glass_need(theme in ('light', 'dark'), 'One explicit app theme required')
    return (255, 255, 255) if theme == 'light' else (37, 39, 44)


def edge_extent(height, safe):
    return min(height / 3, max(height * 70 / 1280, safe * 1.4))


def fixture_color(rgb):
    return min(max(abs(a - b) for a, b in zip(rgb, color)) for color in
               ((255, 17, 17), (17, 17, 255), (179, 88, 12), (12, 88, 179))) <= 16


def validate_compositor_metadata(row):
    value = row.get('compositorProof')
    _glass_need(type(value) is dict and value.get('frameCommitted') is True
                and value.get('screenshot') == 'home62-page-' + row['theme'] + '.png',
                'A committed actual page compositor capture is required')
    page, address = compositor_rectangle(row['pageBounds']), compositor_rectangle(row['addressBounds'])
    width, height = page[2:]
    _glass_need(page[:2] == [0, 0] and 300 <= width <= 8192 and 600 <= height <= 8192,
                'The compositor page must own the entire bounded screenshot')
    _glass_need(type(value.get('referenceY')) is int and value['referenceY'] == height // 3,
                'The unchanged upper-page texture reference is required')
    safe = value.get('browserInsets')
    keys = ('top', 'left', 'right', 'bottom', 'systemTop', 'systemLeft', 'systemRight', 'systemBottom',
            'endScrollGap', 'scrollBottom', 'addressTopPadding')
    _glass_need(type(safe) is dict and set(safe) == set(keys) | {'footerGap', 'fadeExtentPx'}
                and all(type(safe.get(key)) is int and safe[key] >= 0 for key in keys)
                and type(safe.get('footerGap')) is int and compositor_number(safe.get('fadeExtentPx')),
                'Measured native browser, system, fade and scroll insets are required')
    _glass_need(0 < safe['top'] == math.ceil(safe['fadeExtentPx'])
                and abs(safe['fadeExtentPx'] - edge_extent(height, safe['systemTop'])) <= .001
                and safe['left'] == safe['systemLeft'] and safe['right'] == safe['systemRight']
                and 1 <= safe['addressTopPadding'] <= 256 and safe['footerGap'] == -safe['addressTopPadding']
                and 1 <= safe['endScrollGap'] <= 1024 and abs(safe['endScrollGap'] - 4 * safe['addressTopPadding']) <= 3
                and safe['scrollBottom'] == safe['bottom'] + safe['endScrollGap']
                and safe['bottom'] == height - address[1] + safe['footerGap'] and safe['systemBottom'] > 0,
                'Endpoints must meet the measured fade and control row; scroll reserve stays separate')
    document = compositor_rectangle(value.get('documentBounds'))
    expected_surface = [safe['left'], 0, width - safe['right'], height]
    _glass_need(document == [safe['left'], safe['top'], width - safe['right'], address[1] - safe['footerGap']],
                'Clear interactive bounds must remain separate from the full visual surface')
    expected_y = [height * 70 // 100, height * 82 // 100, document[3] - 8]
    _glass_need(all(document[1] <= y < document[3] for y in expected_y), 'Every sharp-page sample belongs to the visible document')
    bands = value.get('pageBands')
    _glass_need(type(bands) is list and len(bands) == 3 and [band.get('y') for band in bands] == expected_y,
                'Both lower-page bands and the last clear row must be measured')
    for band in bands:
        _glass_need(type(band.get('samples')) is int and band['samples'] == 10
                    and type(band.get('matched')) is int and 9 <= band['matched'] <= 10
                    and compositor_number(band.get('ratio')) and band['ratio'] == band['matched'] / 10,
                    'Exact bounded compositor page pixel counts required')
    bounds = compositor_rectangle(value.get('glassBounds'))
    _glass_need(address[0] <= bounds[0] < bounds[2] <= address[2]
                and address[1] <= bounds[1] < bounds[3] <= address[3]
                and 0 <= address[0] < address[2] <= width and 0 <= address[1] < address[3] <= height,
                'The sampled glass capsule must belong to actual address controls')
    _glass_need(type(value.get('glassSampleY')) is int
                and value['glassSampleY'] == bounds[1] + (bounds[3] - bounds[1]) // 8,
                'Use the owned blank upper capsule interior')
    expected_x = [width * 35 // 100, width * 65 // 100]
    def points(samples):
        _glass_need(type(samples) is list and len(samples) == 2 and [p.get('x') for p in samples] == expected_x,
                    'Both distinct fixture locations must be measured')
        for point in samples:
            _glass_need(type(point.get('argb')) is int and -(2**31) <= point['argb'] < 2**31
                        and bounds[0] + (bounds[2] - bounds[0]) // 5 <= point['x'] < bounds[2] - (bounds[2] - bounds[0]) // 5,
                        'Actual ARGB samples must clear capsule controls and edges')
    points(value.get('glassSamples'))
    surface = value.get('surface'); sw = expected_surface[2] - expected_surface[0]
    _glass_need(type(surface) is dict and all(surface.get(k) == expected_surface for k in ('viewBounds', 'globalVisibleBounds'))
                and surface.get('rootBounds') == page and surface.get('holderFrame') == [0, 0, sw, height]
                and 'clipBounds' in surface and surface['clipBounds'] in (None, [0, 0, sw, height]),
                'Actual Gecko surface and holder must remain full height through both edges and under capsules')
    ime = value.get('ime')
    _glass_need(type(ime) is dict and ime.get('visible') is False and type(ime.get('bottom')) is int and ime['bottom'] == 0,
                'A retained IME inset may not crop the accepted page')
    viewport = value.get('viewport')
    fields = ('innerWidth', 'innerHeight', 'clientWidth', 'clientHeight', 'bodyHeight', 'scrollHeight',
              'visualHeight', 'visualWidth', 'devicePixelRatio', 'scrollY', 'rootPaddingTop', 'rootPaddingBottom')
    _glass_need(type(viewport) is dict and all(compositor_number(viewport.get(k)) for k in fields),
                'Observed live DOM viewport and root endpoint spacing are required')
    ratio = viewport['devicePixelRatio']; tolerance = max(4, ratio)
    _glass_need(0 < ratio <= 8 and viewport['scrollY'] == 0 and viewport['bodyHeight'] > 0
                and viewport['scrollHeight'] >= viewport['innerHeight'] - 2, 'Keep the actual document at its original scroll position')
    _glass_need(all(abs(viewport[k] * ratio - sw) <= tolerance for k in ('innerWidth', 'clientWidth', 'visualWidth'))
                and all(abs(viewport[k] * ratio - (height - safe['bottom'])) <= tolerance for k in ('innerHeight', 'clientHeight', 'visualHeight')),
                'Actual DOM viewport must match Gecko dynamic-toolbar geometry, while its physical surface remains full height')
    _glass_need(abs(viewport['rootPaddingTop'] * ratio - safe['top']) <= tolerance
                and abs(viewport['rootPaddingBottom'] * ratio - safe['scrollBottom']) <= tolerance,
                'Isolated root endpoint spacing must match measured native protection')
    underbar = value.get('underbar2D')
    _glass_need(type(underbar) is dict and type(underbar.get('rows')) is list and len(underbar['rows']) == 8,
                'Eight actual vertical capsule rows required; extended edge rows cannot pass')
    means = []
    for observed, percent in zip(underbar['rows'], (12, 17, 22, 27, 73, 78, 83, 88)):
        _glass_need(observed.get('y') == bounds[1] + (bounds[3] - bounds[1]) * percent // 100,
                    'Vertical capsule sample rows must retain their canonical blank-interior positions')
        points(observed.get('samples')); means.append(sum((p['argb'] >> 8) & 255 for p in observed['samples']) / 2)
    spread = max(means) - min(means)
    _glass_need(compositor_number(underbar.get('greenSpread')) and abs(underbar['greenSpread'] - spread) <= 1e-8 and spread >= 8,
                'Actual vertical page variation must survive the capsule glass')
    edge = value.get('edgeProof')
    _glass_need(type(edge) is dict and edge.get('schema') == 'mouse-home62-edge-alpha/v1' and edge.get('passed') is True
                and edge.get('theme') == row['theme'] and edge.get('colorArgb') == compositor_argb(edge_color(row['theme']))
                and all(type(edge.get(k)) is int and edge[k] == 0 for k in ('edgeFrames', 'maxSamplePixels', 'barContrastSamples')),
                'Physical edges must use the exact theme alpha mask without any edge capture or sampled page contrast')
    for side, inset in (('top', safe['systemTop']), ('bottom', safe['systemBottom'])):
        _glass_need(compositor_number(edge.get(side + 'ExtentPx'))
                    and abs(edge[side + 'ExtentPx'] - edge_extent(height, inset)) <= .001,
                    'The edge extent must follow the actual full-height reference and system inset')
    rows = edge.get('rows')
    _glass_need(type(rows) is list and len(rows) == 10, 'Both complete five-row physical alpha ramps are required')
    for observed, (side, fraction) in zip(rows, [(a, b) for a in ('top', 'bottom') for b in (.25, .625, .75, .875, 1.1)]):
        extent = edge[side + 'ExtentPx']; offset = int(extent * fraction)
        y = offset if side == 'top' else height - 1 - offset
        distance = y + .5 if side == 'top' else height - y - .5
        alpha = min(1, max(0, 2 * (1 - distance / extent)))
        period = 48 * ratio
        reference = math.floor(y - math.floor(y / period) * period + math.floor(height * .45 / period) * period + .5)
        _glass_need(observed.get('side') == side and observed.get('fraction') == fraction and observed.get('y') == y
                    and observed.get('referenceY') == reference and document[1] <= reference < document[3]
                    and compositor_number(observed.get('alpha')) and abs(observed['alpha'] - alpha) <= 1e-8,
                    'Alpha ramp rows and same-authored-phase reference coordinates must be canonical')
        samples = observed.get('samples')
        _glass_need(type(samples) is list and len(samples) == 13 and [p.get('x') for p in samples] == list(range(4, 17))
                    and all(type(p.get(k)) is int and -(2**31) <= p[k] < 2**31 for p in samples for k in ('argb', 'referenceArgb'))
                    and type(observed.get('matched')) is int and 12 <= observed['matched'] <= 13,
                    'Every actual edge pixel and its paired clear reference must be bound')


def validate_system_bar_observation(value, previous_frames, expected_dark=True):
    expected = (expected_dark, expected_dark) if type(expected_dark) is bool else expected_dark
    _glass_need(type(expected) is tuple and len(expected) == 2 and all(type(x) is bool for x in expected) and expected[0] == expected[1],
                'Both system bars must follow one exact theme')
    theme = 'light' if expected[0] else 'dark'; color = edge_color(theme)
    _glass_need(type(value) is dict and value.get('theme') == theme and value.get('statusDarkIcons') is expected[0]
                and value.get('navigationDarkIcons') is expected[1] and value.get('expectedEdgeArgb') == compositor_argb(color),
                'Actual system icon appearance must contrast with the physical theme edge')
    luminance = contrast_luminance(color)
    _glass_need(all(compositor_number(value.get(k)) and abs(value[k] - luminance) <= 1e-8 for k in ('topLuminance', 'bottomLuminance')),
                'The declared theme palette must retain its exact luminance')
    _glass_need(previous_frames == 0 and all(type(value.get(k)) is int and value[k] == 0
                for k in ('framesBefore', 'frames', 'samples', 'maxSamplePixels')),
                'Theme system appearance must not sample page pixels')
    return 0


def compositor_rgb(image, x, y):
    _glass_need(type(x) is int and type(y) is int and 0 <= x < image['width'] and 0 <= y < image['height'],
                'Compositor sample must lie inside its actual PNG')
    start = (y * image['width'] + x) * 4
    rgba = image['data'][start:start + 4]
    _glass_need(rgba[3] == 255, 'The final compositor screenshot must contain opaque actual display pixels')
    return tuple(rgba[:3])


def compositor_argb(rgb):
    unsigned = (255 << 24) | (rgb[0] << 16) | (rgb[1] << 8) | rgb[2]
    return unsigned - 2**32


def measure_compositor_page_bands(image, clear_y):
    width, height = image['width'], image['height']
    _glass_need(300 <= width <= 8192 and 600 <= height <= 8192, 'Actual bounded native page PNG required')
    xs = [width * (5 + 10 * i) // 100 for i in range(10)]
    references = [compositor_rgb(image, x, height // 3) for x in xs]
    _glass_need(all(fixture_color(rgb) for rgb in references) and any(p[0] > p[2] for p in references)
                and any(p[2] > p[0] for p in references), 'The sharp authored two-dimensional fixture is absent')
    result = []
    for y in (height * 70 // 100, height * 82 // 100, clear_y):
        matched = sum(fixture_color(compositor_rgb(image, x, y)) for x in xs)
        _glass_need(matched >= 9, 'Actual page pixels stop before the last clear document row: y=' + str(y))
        result.append({'y': y, 'samples': 10, 'matched': matched, 'ratio': matched / 10})
    return result


def measure_compositor_capsule(image, bounds, sample_y):
    width = image['width']
    xs = [width * 35 // 100, width * 65 // 100]
    samples = [compositor_rgb(image, x, sample_y) for x in xs]
    red, blue = samples
    _glass_need(red[0] - red[2] >= 40 and red[0] - red[1] >= 30
                and blue[2] - blue[0] >= 40 and blue[2] - blue[1] >= 30,
                'The actual capsule must show both corresponding website colors, not a solid gray/purple fill')
    left = bounds[0] + (bounds[2] - bounds[0]) // 5
    right = bounds[2] - (bounds[2] - bounds[0]) // 5
    _glass_need(right - left >= 32, 'A bounded unobstructed capsule sample line is required')
    def roughness(y):
        points = [compositor_rgb(image, x, y) for x in range(left, right)]
        total = sum(abs(a[channel] - b[channel]) for a, b in zip(points, points[1:]) for channel in range(3))
        return total / ((len(points) - 1) * 3)
    original, displayed = roughness(image['height'] // 3), roughness(sample_y)
    _glass_need(original > 1 and displayed < original * .35,
                'Final compositor glass pixels must blur the actual sharp fixture, not merely tint it')
    return {'glassSamples': [{'x': x, 'argb': compositor_argb(rgb)} for x, rgb in zip(xs, samples)],
            'referenceAdjacentRgbMean': original, 'glassAdjacentRgbMean': displayed,
            'sampleLinePixels': right - left}


def verify_compositor_image(row, raw):
    validate_compositor_metadata(row)
    image = decode_compositor_png(raw)
    _glass_need([0, 0, image['width'], image['height']] == row['pageBounds'],
                'Compositor PNG dimensions differ from the actual full page')
    value = row['compositorProof']
    bands = measure_compositor_page_bands(image, value['documentBounds'][3] - 8)
    _glass_need(value['pageBands'] == bands, 'Reported page counts differ from the actual compositor PNG')
    capsule = measure_compositor_capsule(image, value['glassBounds'], value['glassSampleY'])
    _glass_need(value['glassSamples'] == capsule['glassSamples'], 'Reported capsule pixels differ from the actual compositor PNG')
    edge = measure_compositor_edges(image, value['edgeProof'])
    underbar = measure_underbar_2d(image, value['underbar2D'])
    return {'pageBands': bands, 'edgePixels': edge, 'underbar2D': underbar, **capsule}


def measure_compositor_edges(image, proof):
    color = edge_color(proof['theme']); result = []
    for row in proof['rows']:
        observed = []; matched = 0; classes = set()
        for point in row['samples']:
            x = point['x']; reference = compositor_rgb(image, x, row['referenceY']); actual = compositor_rgb(image, x, row['y'])
            _glass_need(fixture_color(reference), 'Alpha reference must show sharp authored page pixels')
            classes.add(reference[0] > reference[2])
            expected = tuple(math.floor(a * (1 - row['alpha']) + b * row['alpha'] + .5) for a, b in zip(reference, color))
            matched += max(abs(a - b) for a, b in zip(expected, actual)) <= 20
            observed.append({'x': x, 'referenceArgb': compositor_argb(reference), 'argb': compositor_argb(actual)})
        _glass_need(classes == {True, False}, 'The clear edge reference must contain both sharp stripe colors')
        _glass_need(observed == row['samples'] and matched == row['matched'] and matched >= 12,
                    'Actual physical edge pixels must apply alpha to sharp page content; blur strips or a uniform fill cannot pass')
        result.append({'side': row['side'], 'y': row['y'], 'alpha': row['alpha'], 'matched': matched})
    return {'rows': result, 'edgeCaptureFrames': proof['edgeFrames']}


def measure_underbar_2d(image, proof):
    rows = []; means = []
    for row in proof['rows']:
        samples = [{'x': p['x'], 'argb': compositor_argb(compositor_rgb(image, p['x'], row['y']))} for p in row['samples']]
        _glass_need(samples == row['samples'], 'Reported vertical capsule pixels differ from the actual screenshot')
        rows.append({'y': row['y'], 'samples': samples}); means.append(sum((p['argb'] >> 8) & 255 for p in samples) / 2)
    spread = max(means) - min(means)
    _glass_need(abs(proof['greenSpread'] - spread) <= 1e-8 and spread >= 8,
                'Actual capsule pixels must preserve vertical page variation instead of stretching one row')
    return {'rows': rows, 'greenSpread': spread}


def decode_compositor_png(raw):
    """Decode bounded noninterlaced RGB8/RGBA8 PNGs, checking every CRC/filter."""
    _glass_need(isinstance(raw, bytes) and 8 < len(raw) <= 16 * 1024**2
         and raw[:8] == b'\x89PNG\r\n\x1a\n', 'bounded complete PNG required')
    at, header, compressed, ended = 8, None, [], False
    while at < len(raw):
        _glass_need(at + 12 <= len(raw), 'truncated PNG chunk')
        length = struct.unpack('>I', raw[at:at + 4])[0]
        end = at + length + 12
        _glass_need(end <= len(raw), 'truncated PNG payload')
        kind, chunk = raw[at + 4:at + 8], raw[at + 8:at + 8 + length]
        _glass_need(binascii.crc32(kind + chunk) & 0xffffffff == struct.unpack('>I', raw[at + 8 + length:end])[0],
             'PNG CRC differs')
        _glass_need(header is not None or kind == b'IHDR', 'PNG must start with IHDR')
        if kind == b'IHDR':
            _glass_need(header is None and length == 13, 'ambiguous PNG header')
            width, height, depth, color, compression, filtering, interlace = struct.unpack('>IIBBBBB', chunk)
            channels = {2: 3, 6: 4}.get(color)
            _glass_need(channels and depth == 8 and compression == filtering == interlace == 0
                 and 1 <= width <= 8192 and 1 <= height <= 8192 and width * height * 4 <= 64 * 1024**2,
                 'unsupported PNG format')
            header = width, height, channels
        elif kind == b'IDAT':
            compressed.append(chunk)
        elif kind == b'IEND':
            _glass_need(length == 0 and end == len(raw), 'invalid PNG end')
            ended = True
            break
        else:
            _glass_need(kind != b'tRNS' and (kind == b'PLTE' or kind[0] & 32), 'unsupported PNG critical chunk')
        at = end
    _glass_need(ended and header and compressed, 'incomplete PNG')
    width, height, channels = header
    stride, expected = width * channels, (width * channels + 1) * height
    inflater = zlib.decompressobj()
    try:
        inflated = inflater.decompress(b''.join(compressed), expected + 1)
    except zlib.error as error:
        raise ValueError('Mouse glass compositor: invalid PNG deflate stream') from error
    _glass_need(len(inflated) == expected and inflater.eof and not inflater.unused_data and not inflater.unconsumed_tail,
         'invalid PNG deflate length')
    rows = bytearray(stride * height)
    for y in range(height):
        start, row = y * (stride + 1), y * stride
        filter_type = inflated[start]
        _glass_need(filter_type <= 4, 'invalid PNG row filter')
        for x in range(stride):
            a = rows[row + x - channels] if x >= channels else 0
            b = rows[row + x - stride] if y else 0
            c = rows[row + x - stride - channels] if y and x >= channels else 0
            predictor = 0
            if filter_type == 1:
                predictor = a
            elif filter_type == 2:
                predictor = b
            elif filter_type == 3:
                predictor = (a + b) // 2
            elif filter_type == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                predictor = a if pa <= pb and pa <= pc else b if pb <= pc else c
            rows[row + x] = (inflated[start + 1 + x] + predictor) & 255
    if channels == 4:
        data = bytes(rows)
    else:
        rgba = bytearray(width * height * 4)
        for index in range(width * height):
            rgba[index * 4:index * 4 + 3] = rows[index * 3:index * 3 + 3]
            rgba[index * 4 + 3] = 255
        data = bytes(rgba)
    return {'width': width, 'height': height, 'channels': channels, 'data': data}

def contrast_luminance(rgb):
    def channel(value):
        value = value / 255
        return value / 12.92 if value <= .04045 else ((value + .055) / 1.055) ** 2.4
    return sum(weight * channel(value) for weight, value in zip((.2126, .7152, .0722), rgb))


def contrast_argb_rgb(value):
    _glass_need(type(value) is int and -(2**31) <= value < 2**31 and (value & 0xff000000) == 0xff000000,
                'Actual opaque signed ARGB system-bar samples required')
    return (value >> 16 & 255, value >> 8 & 255, value & 255)


def contrast_median(values):
    values = sorted(values)
    return (values[3] + values[4]) / 2


def contrast_dark_icons(luminance):
    _glass_need(compositor_number(luminance) and (0 <= luminance < .16 or .6 < luminance <= 1),
                'The actual page edge must clearly establish a dark or bright background')
    return luminance > .6


def contrast_bar_bounds(row):
    page = compositor_rectangle(row.get('pageBounds'))
    width, height = page[2:]
    _glass_need(page[:2] == [0, 0] and 300 <= width <= 8192 and 600 <= height <= 8192,
                'System-bar evidence must belong to the actual full bounded page')
    value = row.get('pageBackdrop')
    _glass_need(type(value) is dict, 'Actual final-page background samples required')
    status = compositor_rectangle(value.get('statusBounds'))
    navigation = compositor_rectangle(value.get('navigationBounds'))
    _glass_need(status[0] == navigation[0] == 0 and status[2] == navigation[2] == width
                and status[1] == 0 and 8 <= status[3] <= height // 4
                and navigation[3] == height and height * 3 // 4 <= navigation[1] <= height - 8,
                'Observed status and navigation strips must own the top and bottom window edges')
    return page, status, navigation


def validate_page_backdrop(row):
    page, status, navigation = contrast_bar_bounds(row)
    value = row['pageBackdrop']; bars = row['systemBars']; target = edge_color(row['theme'])
    _glass_need(type(value.get('x')) is int and value['x'] == page[2] - 4, 'Use the unobstructed actual right-edge column')
    for side, bounds in (('top', status), ('bottom', navigation)):
        inset = bars.get('systemTop' if side == 'top' else 'systemBottom')
        _glass_need(type(inset) is int and bounds[3] - bounds[1] <= inset <= page[3] // 3,
                    'Actual system/cutout protection must contain the observed system strip')
        extent = edge_extent(page[3], inset)
        _glass_need(compositor_number(bars.get(side + 'ExtentPx')) and abs(bars[side + 'ExtentPx'] - extent) <= .001,
                    'System backdrop sampling must use the actual physical theme edge extent')
        opaque = min(bounds[3] - bounds[1], int(extent / 2)); start = bounds[1] if side == 'top' else bounds[3] - opaque
        _glass_need(opaque >= 8, 'A real opaque edge sample area is required')
        ys = [start + opaque * (2 * i + 1) // 16 for i in range(8)]; samples = value.get(side + 'Samples')
        _glass_need(type(samples) is list and len(samples) == 8 and [p.get('y') for p in samples] == ys,
                    'Eight canonical samples must belong to the opaque physical-edge half')
        colors = [contrast_argb_rgb(p.get('argb')) for p in samples]
        _glass_need(all(max(abs(a - b) for a, b in zip(color, target)) <= 16 for color in colors),
                    'Captured opaque edge pixels must match the explicit app theme')
        median = contrast_median([contrast_luminance(color) for color in colors])
        _glass_need(compositor_number(value.get(side + 'Luminance')) and abs(value[side + 'Luminance'] - median) <= 1e-8,
                    'Declared edge luminance must equal actual ARGB samples')
    return (row['theme'] == 'light',) * 2


def measure_page_backdrop(row, image):
    validate_page_backdrop(row)
    _glass_need(row['pageBounds'] == [0, 0, image['width'], image['height']],
                'The page backdrop must be measured in its exact full compositor PNG')
    value = row['pageBackdrop']
    measured = {'statusBounds': value['statusBounds'], 'navigationBounds': value['navigationBounds'], 'x': value['x']}
    for samples_key, luminance_key in (('topSamples', 'topLuminance'), ('bottomSamples', 'bottomLuminance')):
        samples = [{'y': sample['y'], 'argb': compositor_argb(compositor_rgb(image, value['x'], sample['y']))}
                   for sample in value[samples_key]]
        _glass_need(samples == value[samples_key], 'Reported page-edge ARGB differs from the actual final PNG')
        measured[samples_key] = samples
        measured[luminance_key] = contrast_median([contrast_luminance(contrast_argb_rgb(sample['argb'])) for sample in samples])
    return measured


def verify_page_backdrop_image(row, raw):
    return measure_page_backdrop(row, decode_compositor_png(raw))


CONTRAST_GLYPHS = (
    ('status-clock', 'com.android.systemui:id/clock', 'statusBounds'),
    ('status-icons', 'com.android.systemui:id/system_icons', 'statusBounds'),
    ('navigation-back', 'com.android.launcher3:id/back', 'navigationBounds'),
    ('navigation-home', 'com.android.launcher3:id/home', 'navigationBounds'),
    ('navigation-recents', 'com.android.launcher3:id/recent_apps', 'navigationBounds'),
)


def validate_system_glyph_metadata(row):
    page, status, navigation = contrast_bar_bounds(row)
    value = row.get('systemBarPixels')
    stem = 'home62-contrast-' + row['theme'] + '-' + row['pageTone']
    _glass_need(type(value) is dict and value.get('statusBounds') == status and value.get('navigationBounds') == navigation
                and type(value.get('backgroundArgb')) is int
                and value['backgroundArgb'] == compositor_argb(edge_color(row['theme']))
                and value.get('hierarchy') == stem + '.xml',
                'Actual system-glyph measurements must use the owned page tone, strips and paired hierarchy')
    glyphs = value.get('glyphs')
    _glass_need(type(glyphs) is list and all(type(glyph) is dict for glyph in glyphs) and [glyph.get('role') for glyph in glyphs] == [item[0] for item in CONTRAST_GLYPHS],
                'All actual status and three-button navigation glyphs must be measured')
    for glyph, (role, resource, group) in zip(glyphs, CONTRAST_GLYPHS):
        _glass_need(glyph.get('resourceId') == resource, 'System glyph must have its actual native resource identity')
        bounds = compositor_rectangle(glyph.get('bounds')); strip = value[group]
        _glass_need(strip[0] <= bounds[0] < bounds[2] <= strip[2]
                    and strip[1] <= bounds[1] < bounds[3] <= strip[3],
                    'The actual glyph must lie inside its observed system strip')
        area = (bounds[2] - bounds[0]) * (bounds[3] - bounds[1])
        sampled, ink, background = (glyph.get(key) for key in ('sampledPixels', 'inkPixels', 'backgroundPixels'))
        _glass_need(all(type(n) is int for n in (sampled, ink, background)) and 16 <= area <= 1024 * 1024
                    and sampled == area and 16 <= ink <= sampled and background * 2 > sampled
                    and ink + background <= sampled,
                    'Every glyph requires visible contrasting ink and majority transparent page background')


def validate_controlled_contrast(proof):
    rows = proof.get('pageContrastProof')
    expected = [('light', 'dark'), ('light', 'light'), ('dark', 'dark'), ('dark', 'light')]
    _glass_need(type(rows) is list and all(type(row) is dict for row in rows) and [(row.get('theme'), row.get('pageTone')) for row in rows] == expected,
                'Both controlled page tones must be proven in both app themes, ending on white in dark Home theme')
    reference = urllib.parse.urlsplit(proof['themes'][0]['pageUrl'])
    previous = proof['httpsFaviconProof']['observations'][-1]['systemBars']['frames']
    for row in rows:
        stem = 'home62-contrast-' + row['theme'] + '-' + row['pageTone']
        _glass_need(row.get('frameCommitted') is True and row.get('screenshot') == stem + '.png'
                    and type(row.get('pageUrl')) is str, 'Each controlled page needs its own committed native PNG')
        url = urllib.parse.urlsplit(row['pageUrl'])
        _glass_need(url.scheme == reference.scheme == 'http' and url.hostname == reference.hostname == '127.0.0.1'
                    and url.port == reference.port and url.port is not None and 0 < url.port <= 65535
                    and url.path == '/contrast/' + row['pageTone'] and not url.query and not url.fragment
                    and url.username is None and url.password is None,
                    'Contrast pages must use the same actual owned loopback fixture')
        _glass_need(row.get('pageBounds') == proof['themes'][0]['pageBounds'],
                    'Controlled contrast cannot replace the full-page viewport with a cropped capture')
        expected_icons = validate_page_backdrop(row)
        _glass_need(expected_icons == (row['theme'] == 'light',) * 2,
                    'The final PNG page edges must establish the exact controlled black or white page')
        color = edge_color(row['theme'])
        _glass_need(all(max(abs(channel - target) for channel, target in zip(contrast_argb_rgb(sample['argb']), color)) <= 16
                        for key in ('topSamples', 'bottomSamples') for sample in row['pageBackdrop'][key]),
                    'The explicit controlled page must continue through every sampled system-edge pixel')
        previous = validate_system_bar_observation(row.get('systemBars'), previous, expected_dark=expected_icons)
        validate_system_glyph_metadata(row)
    return previous


def verify_controlled_contrast_image(row, raw, hierarchy):
    validate_system_glyph_metadata(row)
    image = decode_compositor_png(raw)
    backdrop = measure_page_backdrop(row, image)
    actual_center = compositor_rgb(image, image['width'] // 2, image['height'] // 2)
    author = (255, 255, 255) if row['pageTone'] == 'light' else (0, 0, 0)
    _glass_need(row.get('documentCenterArgb') == compositor_argb(actual_center)
                and max(abs(a - b) for a, b in zip(actual_center, author)) <= 16,
                'Actual page center must retain the authored tone independently of the theme edge')
    _glass_need(type(hierarchy) is bytes and 0 < len(hierarchy) <= 256 * 1024
                and b'<!DOCTYPE' not in hierarchy.upper() and b'<!ENTITY' not in hierarchy.upper(),
                'A bounded actual native hierarchy without external/entity declarations is required')
    xml = ET.fromstring(hierarchy)
    nodes = list(xml.iter('node'))
    _glass_need(xml.tag == 'hierarchy' and 0 < len(nodes) <= 4096, 'Actual bounded UiDevice system hierarchy required')
    background = contrast_argb_rgb(row['systemBarPixels']['backgroundArgb'])
    expected_dark = row['theme'] == 'light'
    counts, luminances = [], {}
    for glyph, (_, resource, _) in zip(row['systemBarPixels']['glyphs'], CONTRAST_GLYPHS):
        selected = [node for node in nodes if node.get('resource-id') == resource and node.get('visible-to-user') == 'true']
        _glass_need(len(selected) == 1 and selected[0].get('package') == resource.split(':', 1)[0],
                    'Each measured glyph must identify one actual native hierarchy node')
        text = selected[0].get('bounds', '')
        match = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', text)
        _glass_need(match is not None and list(map(int, match.groups())) == glyph['bounds'],
                    'Glyph pixel rectangle must exactly match its actual native hierarchy bounds')
        left, top, right, bottom = glyph['bounds']; ink = underlay = 0
        for y in range(top, bottom):
            for x in range(left, right):
                rgb = compositor_rgb(image, x, y)
                if rgb not in luminances:
                    luminances[rgb] = contrast_luminance(rgb)
                lum = luminances[rgb]
                ink += lum < .16 if expected_dark else lum > .6
                underlay += max(abs(rgb[index] - background[index]) for index in range(3)) <= 16
        measured = {'role': glyph['role'], 'resourceId': resource, 'bounds': glyph['bounds'],
                    'sampledPixels': (right - left) * (bottom - top), 'inkPixels': ink, 'backgroundPixels': underlay}
        _glass_need(all(measured[key] == glyph[key] for key in ('sampledPixels', 'inkPixels', 'backgroundPixels')),
                    'Reported system-glyph counts differ from the actual final PNG')
        _glass_need(ink >= 16 and underlay * 2 > measured['sampledPixels'],
                    'Actual system glyph contrast or transparent page continuation is missing')
        counts.append(measured)
    return {'pageBackdrop': backdrop, 'glyphs': counts, 'hierarchySha256': hashlib.sha256(hierarchy).hexdigest()}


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
    previous_system_frames = 0
    for row in observations:
        observed_edges = validate_page_backdrop(row)
        previous_system_frames = validate_system_bar_observation(row.get('systemBars'), previous_system_frames, expected_dark=observed_edges)
        require_glass(row.get('currentUrl') == HTTPS_PAGE and row.get('securePage') is True and row.get('frameCommitted') is True
             and row.get('screenshot') == 'home62-favicon-' + row['theme'] + '.png',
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
    assert proof.get('schema') == 'mouse-home62-glass/v1'
    assert proof.get('fixture') is True and proof.get('physicalPhoneVerified') is False and proof.get('passed') is True
    assert [row.get('theme') for row in proof.get('themes', [])] == ['light', 'dark']
    verify_https_favicon_proof(proof)
    previous_page = None
    previous_frames = 0
    previous_http_system_frames = 0
    for row in proof['themes']:
        validate_compositor_metadata(row)
        previous_http_system_frames = validate_system_bar_observation(row.get('systemBars'), previous_http_system_frames, expected_dark=row['theme'] == 'light')
        assert all(row.get(key) is True for key in ('pageEdgesUseThemeAlpha', 'capsuleBackdropFromActual2DPage', 'documentSafeAreas', 'systemBarsTransparent', 'homeMenuHidden',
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
    matrix_frames = validate_controlled_contrast(proof)
    restored = proof.get('homeSystemBarsRestored')
    _glass_need(type(restored) is dict and restored.get('theme') == 'dark'
                and restored.get('statusDarkIcons') is False and restored.get('navigationDarkIcons') is False
                and type(restored.get('samplesBefore')) is int and restored['samplesBefore'] == 0 and matrix_frames == 0
                and type(restored.get('samplesAfter')) is int and restored['samplesAfter'] == restored['samplesBefore'],
                'Returning from the white page to dark Home must stop page sampling and restore native icon contrast')
    flags = proof.get('passwordDialogFlags')
    assert type(flags) is int and -(2**31) <= flags < 2**31 and flags & 8192 == 8192
    assert type(proof.get('searchProviderCount')) is int and proof['searchProviderCount'] == 12


def checkpoint_failed_stage(output, package, receipt, failures, stage):
    """Keep owned fixture evidence before later groups or cancellation can lose it."""
    pending = dict(receipt, passed=False, failedStages=list(failures),
                   diagnosticsComplete=False, diagnosticCheckpointOnly=True)
    record = {'schema': 'mouse-home63-native-failure-checkpoint/v1', 'stage': stage,
              'failedStages': list(failures), 'passed': False, 'pullTimeoutSeconds': 30,
              'observations': []}

    def observe(name, operation):
        row = {'operation': name}
        record['observations'].append(row)
        try:
            result = operation()
            row['completed'] = True
            if isinstance(result, subprocess.CompletedProcess):
                row['exitCode'] = result.returncode
                row['completed'] = result.returncode == 0
        except Exception as error:
            # The original gate remains fatal. Only fixed operation names and
            # exception types enter this diagnostic record, never command data.
            row.update(completed=False, errorType=type(error).__name__)

    observe('incomplete-receipt', lambda: (output / 'receipt.json').write_text(json.dumps(pending, indent=2) + '\n'))
    destination = output / 'failed-stage-screens' / stage
    observe('checkpoint-directory', lambda: destination.mkdir(parents=True, exist_ok=True))
    observe('pull-owned-native-fixtures', lambda: command(
        'adb', 'pull', '/sdcard/Android/data/' + package + '/files/home54-evidence',
        str(destination), timeout=30, check=False))
    try:
        (output / (stage + '-diagnostic-checkpoint.json')).write_text(json.dumps(record, indent=2) + '\n')
    except Exception:
        # A failing diagnostic write must not replace the actual native failure
        # or prevent the remaining independent groups from being attempted.
        pass
    return record


def finish_native_diagnostics(output, package, receipt, failures, environment):
    """Preserve the original failure and receipt even when an AVD disappears."""
    primary_failure = sys.exc_info()[0] is not None
    passed_before_collection = receipt.get('passed') is True and not primary_failure
    receipt['passed'] = False
    receipt['failedStages'] = list(failures)
    receipt['diagnosticsComplete'] = False
    receipt_path = output / 'receipt.json'
    observations, errors = [], []

    def observe(name, operation, record=True):
        row = {'operation': name}
        if record:
            observations.append(row)
        try:
            value = operation()
            row['completed'] = True
            if isinstance(value, subprocess.CompletedProcess):
                row['exitCode'] = value.returncode
        except Exception as error:
            # Fixed operation names and exception classes; no command arguments,
            # URLs, exception payloads or process memory enter this extra record.
            row.update(completed=False, errorType=type(error).__name__)
            errors.append({'operation': name, 'errorType': type(error).__name__})

    observe('initial-receipt', lambda: receipt_path.write_text(json.dumps(receipt, indent=2) + '\n'), record=False)
    if environment is not None:
        def stop_environment():
            report = environment.stop()
            assert type(report) is dict and type(report.get('errors')) is list
            if report['errors']:
                raise RuntimeError('Bounded native environment capture failed')
        observe('stop-environment-capture', stop_environment)

    observe('screens-directory', lambda: (output / 'screens').mkdir(exist_ok=True))
    observe('pull-native-screens', lambda: command(
        'adb', 'pull', '/sdcard/Android/data/' + package + '/files/home54-evidence',
        str(output / 'screens'), check=False))
    observe('dump-final-hierarchy', lambda: command(
        'adb', 'shell', 'uiautomator', 'dump', '/sdcard/mouse54-final.xml', check=False))
    observe('read-final-hierarchy', lambda: (output / 'final-window.xml').write_text(command(
        'adb', 'shell', 'cat', '/sdcard/mouse54-final.xml', check=False).stdout))

    def screenshot():
        capture = subprocess.run(['adb', 'exec-out', 'screencap', '-p'], stdout=subprocess.PIPE,
                                 stderr=subprocess.DEVNULL, timeout=30)
        if capture.stdout.startswith(b'\x89PNG\r\n\x1a\n'):
            (output / 'final-window.png').write_bytes(capture.stdout)
        return capture
    observe('final-screenshot', screenshot)
    observe('final-display', lambda: (output / 'final-display-windows.txt').write_text(command(
        'adb', 'shell', 'dumpsys', 'window', 'displays', timeout=30, check=False).stdout))
    observe('final-runtime-errors', lambda: (output / 'runtime-errors.txt').write_text(command(
        'adb', 'logcat', '-d', '-s', 'AndroidRuntime:E', 'Gecko:E', timeout=30, check=False).stdout))

    observe('diagnostic-collection-record', lambda: (output / 'diagnostic-collection.json').write_text(json.dumps({
        'schema': 'mouse-home61-native-diagnostic-collection/v1',
        'primaryFailureActive': primary_failure, 'observations': observations,
        'errors': errors, 'physicalPhoneVerified': False,
    }, indent=2) + '\n'), record=False)
    receipt['diagnosticFailures'] = errors
    receipt['diagnosticsComplete'] = not errors
    if errors and 'diagnostics' not in receipt['failedStages']:
        receipt['failedStages'].append('diagnostics')
    receipt['passed'] = passed_before_collection and not errors
    if receipt.get('diagnosticOnly') is True:
        receipt['diagnosticPassed'] = (receipt.get('diagnosticPassed') is True
                                       and not primary_failure and not failures and not errors)
    observe('final-receipt', lambda: receipt_path.write_text(json.dumps(receipt, indent=2) + '\n'), record=False)
    if errors:
        receipt['passed'] = False
        receipt['diagnosticsComplete'] = False
    if errors and not primary_failure:
        raise AssertionError('Native diagnostic collection failed: ' + ', '.join(row['operation'] for row in errors))


class RendererDiagnosticComplete(Exception):
    """Leave the bounded diagnostic scope through the ordinary evidence collector."""


def observe_initial_renderer(output, package):
    """Bind diagnostic HWUI evidence to the owned launch before any test starts."""
    context = {'schema': 'mouse-home63-initial-renderer/v1', 'diagnosticOnly': True,
               'probeContext': 'initial-owned-launch', 'beforeStage': 'welcome',
               'package': package, 'startedAtHostNanos': time.monotonic_ns(), 'stablePid': False}
    try:
        before = command('adb', 'shell', 'pidof', package, timeout=5, check=False)
        graphics = command('adb', 'shell', 'dumpsys', 'gfxinfo', package, timeout=10, check=False)
        (output / 'hwui-gfxinfo-initial.txt').write_text(graphics.stdout)
        after = command('adb', 'shell', 'pidof', package, timeout=5, check=False)
        pid = before.stdout.strip()
        context.update(pidBefore=pid, pidAfter=after.stdout.strip(),
                       pidReadExitBefore=before.returncode, pidReadExitAfter=after.returncode,
                       gfxinfoExitCode=graphics.returncode)
        context['stablePid'] = (before.returncode == after.returncode == 0
                                and re.fullmatch(r'[1-9][0-9]*', pid) is not None
                                and pid == after.stdout.strip())
    except Exception as error:
        # Keep a failed renderer observation separate from the original native gates.
        context['error'] = {'type': type(error).__name__, 'message': str(error)}
    context['finishedAtHostNanos'] = time.monotonic_ns()
    (output / 'hwui-initial-context.json').write_text(json.dumps(context, indent=2) + '\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apks', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    diagnostic = parser.add_mutually_exclusive_group()
    diagnostic.add_argument('--diagnostic-stop-after-glass-motion', action='store_true',
                            help='Run the original setup and first four gates only; never produce native acceptance')
    diagnostic.add_argument('--diagnostic-stop-after-previews', action='store_true',
                            help='Run setup, welcome, avatars, chrome, viewport and previews only; never produce native acceptance')
    parser.add_argument('--diagnostic-app-source',
                        help='Exact source commit of the unchanged APKs used by a diagnostic run')
    args = parser.parse_args()
    if args.diagnostic_stop_after_glass_motion or args.diagnostic_stop_after_previews:
        if not re.fullmatch(r'[a-f0-9]{40}', args.diagnostic_app_source or ''):
            option = '--diagnostic-stop-after-glass-motion' if args.diagnostic_stop_after_glass_motion else '--diagnostic-stop-after-previews'
            parser.error(option + ' requires an exact --diagnostic-app-source')
    elif args.diagnostic_app_source is not None:
        parser.error('--diagnostic-app-source requires one diagnostic mode')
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
    if args.diagnostic_stop_after_glass_motion:
        receipt.update(schema='mouse-home63-renderer-diagnostic/v1', diagnosticOnly=True,
                       nativeSuiteComplete=False, diagnosticPassed=False,
                       diagnosticStopAfter='glass-motion63', appSource=args.diagnostic_app_source,
                       instrumentationApkSha256=hashlib.sha256(tests[0].read_bytes()).hexdigest())
    elif args.diagnostic_stop_after_previews:
        receipt.update(schema='mouse-home63-functional-diagnostic/v1', diagnosticOnly=True,
                       nativeSuiteComplete=False, diagnosticPassed=False, fullAcceptance=False,
                       diagnosticStopAfter='previews63', appSource=args.diagnostic_app_source,
                       instrumentationApkSha256=hashlib.sha256(tests[0].read_bytes()).hexdigest())
    failures = []
    environment = None
    def gate(name, operation):
        started = time.monotonic()
        completed = False
        print('Native gate started:', name, flush=True)
        try:
            operation()
            completed = True
            return True
        except Exception as error:
            failures.append(name)
            # Keep independent classes running for complete diagnostics. A
            # single failed gate still makes the entire native job fail.
            (args.output / (name + '-failure.txt')).write_text(type(error).__name__ + ': ' + str(error)[-5000:] + '\n')
            print('Native gate failed:', name, flush=True)
            checkpoint_failed_stage(args.output, package, receipt, failures, name)
            return False
        finally:
            elapsed = round(time.monotonic() - started, 3)
            receipt.setdefault('stageTimings', []).append({
                'stage': name, 'completed': completed, 'elapsedSeconds': elapsed})
            print('Native gate finished:', name, 'PASS' if completed else 'FAIL',
                  str(elapsed) + 's', flush=True)

    def welcome_tests():
        receipt['welcomeTests'] = instrument_group(args.output, package, 'black.mouse.home.HomeWelcomeNativeTest',
                                                   'welcome-instrumentation.txt', 3, minimum=True)

    def additional63_tests(stage, field, class_name, proof_name, reader_file, entrypoint, capture_prefix):
        """Execute an installed63 class, then read its original proof and captures."""
        receipt[field + 'Tests'] = instrument_group(args.output, package, class_name,
                                                     stage + '-instrumentation.txt', 1)
        base = '/sdcard/Android/data/' + package + '/files/home54-evidence/'
        raw = command('adb', 'shell', 'cat', base + proof_name).stdout
        assert 0 < len(raw.encode()) <= 2 * 1024**2, 'Bounded original63 proof required'
        spec = importlib.util.spec_from_file_location('home63_' + field, Path(__file__).with_name(reader_file))
        reader = importlib.util.module_from_spec(spec); spec.loader.exec_module(reader)
        captures, cached = [], {}
        extensions = 'png|json' if stage == 'viewport63' else 'png|xml'
        def read_file(name):
            assert type(name) is str and re.fullmatch(re.escape(capture_prefix) + r'[a-z0-9-]+[.](' + extensions + ')', name), \
                'Only the current group original63 capture types are permitted'
            if name not in cached:
                data = subprocess.check_output(['adb', 'exec-out', 'cat', base + name], timeout=30)
                limit = 16 * 1024**2 if name.endswith('.png') else 512 * 1024
                assert 0 < len(data) <= limit, 'Original63 capture exceeds its bound'
                (args.output / name).write_bytes(data)
                captures.append({'file': name, 'size': len(data), 'sha256': hashlib.sha256(data).hexdigest()})
                cached[name] = data
            return cached[name]
        review = getattr(reader, entrypoint)(json.loads(raw), read_file, decode_compositor_png)
        assert review.get('passed') is True and captures, 'Independent installed63 review must pass'
        observed = review.get('captures')
        assert type(observed) is list and len(observed) == len(captures)
        assert {row['file']: {key: row[key] for key in ('file', 'size', 'sha256')} for row in observed} == \
            {row['file']: row for row in captures}, 'Reader captures must bind every original file'
        (args.output / proof_name).write_text(raw)
        receipt[field + 'Verified'] = True
        receipt[field + 'EvidenceSha256'] = hashlib.sha256(raw.encode()).hexdigest()
        receipt[field + 'Captures'] = captures

    def viewport63_tests():
        additional63_tests('viewport63', 'viewport63', 'black.mouse.home.HomeViewport63NativeTest',
                           'home63-viewport-proof.json', 'home63-viewport-evidence.py',
                           'verify_viewport', 'home63-viewport-')

    def previews63_tests():
        additional63_tests('previews63', 'previews63', 'black.mouse.home.HomePreview63NativeTest',
                           'home63-window-previews.json', 'home63-preview-evidence.py',
                           'verify_previews', 'home63-preview-')

    def glass_motion63_tests():
        additional63_tests('glass-motion63', 'glassMotion63', 'black.mouse.home.HomeGlassMotion63NativeTest',
                           'home63-glass-motion.json', 'home63-glass-motion-evidence.py',
                           'verify_motion', 'home63-motion-')

    def layout_tests():
        receipt['layoutTests'] = instrument_group(args.output, package, ','.join(
            ['black.mouse.home.HomeLayoutNativeTest#' + method for method in (
                'test01ReferenceGridAndBothThemes', 'test02WindowsRoomsFormsAndPrivateBoundary',
                'test03NarrowLargeTextAndKeyboard')] +
            ['black.mouse.home.HomeDesign62NativeTest#testHomeAlignmentMaterialAndRoomSwipes']),
                                                 'layout-instrumentation.txt', 4)
        receipt['referenceLayoutVerified'] = True
        base = '/sdcard/Android/data/' + package + '/files/home54-evidence/'
        raw = command('adb', 'shell', 'cat', base + 'home62-owner-design.json').stdout
        frames_raw = command('adb', 'shell', 'cat', base + 'home62-owner-theme-frames.json').stdout
        assert all(0 < len(value.encode()) <= 1024 * 1024 for value in (raw, frames_raw))
        spec = importlib.util.spec_from_file_location('home62_owner_evidence', Path(__file__).with_name('home62-owner-evidence.py'))
        reader = importlib.util.module_from_spec(spec); spec.loader.exec_module(reader)
        captures = []
        def read_file(name):
            assert type(name) is str and re.fullmatch(r'home62-owner-(grid-light|grid-dark|overflow-light)[.](png|xml)', name)
            data = subprocess.check_output(['adb', 'exec-out', 'cat', base + name], timeout=30)
            assert 0 < len(data) <= (16 * 1024**2 if name.endswith('.png') else 512 * 1024)
            (args.output / name).write_bytes(data)
            captures.append({'file': name, 'size': len(data), 'sha256': hashlib.sha256(data).hexdigest()})
            return data
        review = reader.verify_owner(json.loads(raw), json.loads(frames_raw), read_file, decode_compositor_png)
        assert review['passed'] is True and len(captures) == 6 and len(review['screenshots']) == 3
        (args.output / 'home62-owner-design.json').write_text(raw)
        (args.output / 'home62-owner-theme-frames.json').write_text(frames_raw)
        receipt['ownerDesignVerified'] = True
        receipt['ownerDesignSha256'] = hashlib.sha256(raw.encode()).hexdigest()
        receipt['ownerThemeFramesSha256'] = hashlib.sha256(frames_raw.encode()).hexdigest()
        receipt['ownerCaptures'] = captures

    def boundary_tests():
        receipt['pageBoundaryTests'] = instrument_group(args.output, package, 'black.mouse.home.HomePageBoundaryNativeTest',
                                                        'boundaries-instrumentation.txt', 1)
        base = '/sdcard/Android/data/' + package + '/files/home54-evidence/'
        raw = command('adb', 'shell', 'cat', base + 'home62-boundaries.json').stdout
        proof = json.loads(raw)
        spec = importlib.util.spec_from_file_location('home62_boundary_evidence', Path(__file__).with_name('home63-boundary-evidence.py'))
        reader = importlib.util.module_from_spec(spec); spec.loader.exec_module(reader)
        reader.verify_boundaries(proof)
        captures = []
        for row in proof['cases']:
            name = row['screenshot']
            assert re.fullmatch(r'home62-boundary-(portrait|landscape)-(light|dark)-(short|long|fixed)[.]png',name)
            data = subprocess.check_output(['adb','exec-out','cat',base+name],timeout=30)
            decoded = decode_compositor_png(data)
            assert row['finalNative']['rootBounds'] == [0,0,decoded['width'],decoded['height']]
            (args.output/name).write_bytes(data)
            captures.append({'file':name,'size':len(data),'sha256':hashlib.sha256(data).hexdigest()})
        (args.output/'home62-boundaries.json').write_text(raw)
        receipt['pageBoundaryCases'] = len(proof['cases'])
        receipt['pageBoundariesSha256'] = hashlib.sha256(raw.encode()).hexdigest()
        receipt['pageBoundaryScreenshots'] = captures
        receipt['pageSafeAreasVerified'] = True

    def chrome_tests():
        receipt['chromeTests'] = instrument_group(args.output, package, 'black.mouse.home.HomeChromeNativeTest',
                                                  'chrome-instrumentation.txt', 1)
        base = '/sdcard/Android/data/' + package + '/files/home54-evidence/'
        raw = command('adb', 'shell', 'cat', base + 'home62-chrome.json').stdout
        assert 0 < len(raw.encode()) <= 1024 * 1024
        spec = importlib.util.spec_from_file_location('home62_chrome_evidence', Path(__file__).with_name('home63-chrome-evidence.py'))
        reader = importlib.util.module_from_spec(spec); spec.loader.exec_module(reader)
        captures = []
        def read_image(name):
            assert type(name) is str and re.fullmatch(r'home62-[a-z0-9-]+[.]png', name)
            data = subprocess.check_output(['adb', 'exec-out', 'cat', base + name], timeout=30)
            assert 8 < len(data) <= 16 * 1024**2
            (args.output / name).write_bytes(data)
            captures.append({'file': name, 'size': len(data), 'sha256': hashlib.sha256(data).hexdigest()})
            return data
        review = reader.verify_chrome(json.loads(raw), read_image, decode_compositor_png)
        assert review['passed'] is True and len(captures) == len(review['screenshots']) == 46
        (args.output / 'home62-chrome.json').write_text(raw)
        receipt['chromeNativeVerified'] = True
        receipt['chromeEvidenceSha256'] = hashlib.sha256(raw.encode()).hexdigest()
        receipt['chromeScreenshots'] = captures

    def search_tests():
        receipt['searchTests'] = instrument_group(args.output, package, 'black.mouse.home.HomeSearchNativeTest',
                                                   'search-instrumentation.txt', 1)
        base = '/sdcard/Android/data/' + package + '/files/home54-evidence/'
        raw = command('adb', 'shell', 'cat', base + 'home61-search.json').stdout
        assert len(raw.encode()) <= 512 * 1024
        spec = importlib.util.spec_from_file_location('home61_search_evidence', Path(__file__).with_name('home61-search-evidence.py'))
        reader = importlib.util.module_from_spec(spec); spec.loader.exec_module(reader)
        review = reader.verify_search(json.loads(raw))
        captures = []
        for row in review['screenshots']:
            name = row['name']
            assert name in ('home61-search-light.png', 'home61-search-dark.png')
            data = subprocess.check_output(['adb','exec-out','cat',base+name],timeout=30)
            decoded = decode_compositor_png(data)
            assert [decoded['width'],decoded['height']] == [row['width'],row['height']]
            (args.output/name).write_bytes(data)
            captures.append({'file':name,'size':len(data),'sha256':hashlib.sha256(data).hexdigest()})
        (args.output/'home61-search.json').write_text(raw)
        receipt['searchProviderIconsVerified'] = True
        receipt['searchSuggestionsFixtureVerified'] = True
        receipt['searchProviderCount'] = review['providerCount']
        receipt['searchSuggestionAdapterCount'] = review['adapterCount']
        receipt['searchUnavailableProviders'] = ['yahoo-jp']
        receipt['searchLiveProviderAvailabilityVerified'] = False
        receipt['searchEvidenceSha256'] = hashlib.sha256(raw.encode()).hexdigest()
        receipt['searchScreenshots'] = captures

    def shorts_viewport_tests():
        receipt['shortsViewportTests'] = instrument_group(args.output, package,
            'black.mouse.home.HomeShortsViewportNativeTest', 'shorts-viewport-instrumentation.txt', 1)
        base = '/sdcard/Android/data/' + package + '/files/home54-evidence/'
        raw = command('adb', 'shell', 'cat', base + 'home62-shorts-viewport.json').stdout
        assert 0 < len(raw.encode()) <= 512 * 1024
        spec = importlib.util.spec_from_file_location('home62_shorts_evidence', Path(__file__).with_name('home62-shorts-evidence.py'))
        reader = importlib.util.module_from_spec(spec); spec.loader.exec_module(reader)
        captures = []
        def read_image(name):
            assert type(name) is str and re.fullmatch(r'home62-shorts-viewport-(light|dark)-(dvh|first|advanced|next)[.]png', name)
            data = subprocess.check_output(['adb', 'exec-out', 'cat', base + name], timeout=30)
            assert 8 < len(data) <= 16 * 1024**2
            (args.output / name).write_bytes(data)
            captures.append({'file': name, 'size': len(data), 'sha256': hashlib.sha256(data).hexdigest()})
            return data
        review = reader.verify_shorts(json.loads(raw), read_image, decode_compositor_png)
        assert review['passed'] is True and len(captures) == 8
        (args.output / 'home62-shorts-viewport.json').write_text(raw)
        receipt['shortsViewportFixtureVerified'] = True
        receipt['shortsViewportEvidenceSha256'] = hashlib.sha256(raw.encode()).hexdigest()
        receipt['shortsViewportScreenshots'] = captures

    def media_playback_tests():
        receipt['mediaPlaybackTests'] = instrument_group(args.output, package,
            'black.mouse.home.HomeMediaPlaybackNativeTest', 'media-playback-instrumentation.txt', 1)
        base = '/sdcard/Android/data/' + package + '/files/home54-evidence/'
        raw = command('adb', 'shell', 'cat', base + 'home62-media-playback.json').stdout
        assert 0 < len(raw.encode()) <= 512 * 1024
        spec = importlib.util.spec_from_file_location('home62_media_evidence', Path(__file__).with_name('home62-media-evidence.py'))
        reader = importlib.util.module_from_spec(spec); spec.loader.exec_module(reader)
        player_captures = []
        def read_player_capture(capture_name):
            assert type(capture_name) is str and re.fullmatch(
                r'home62-media-(player-(other|home|paused|resumed)|source-notification)[.](png|xml)', capture_name)
            data = subprocess.check_output(['adb', 'exec-out', 'cat', base + capture_name], timeout=30)
            limit = 16 * 1024**2 if capture_name.endswith('.png') else 512 * 1024
            assert 0 < len(data) <= limit
            (args.output / capture_name).write_bytes(data)
            player_captures.append({'file': capture_name, 'size': len(data),
                                    'sha256': hashlib.sha256(data).hexdigest()})
            return data
        review = reader.verify_media(json.loads(raw), read_player_capture, decode_compositor_png)
        assert review['passed'] is True and review['pageVisibilityPolicyVerified'] is True
        assert review['transientFocusInterruptionVerified'] is True
        assert review['longLockedPlaybackVerified'] is True and review['lockedPlaybackObservationMs'] >= 360_000
        assert all(review.get(key) is True for key in ('inAppPlayerVerified', 'sourceReturnVerified',
            'notificationSourceReturnVerified', 'staleSourceIntentRefused', 'playerFooterClearanceVerified', 'inAppSeekVerified'))
        assert review['playerCaptures'] == player_captures and len(player_captures) == 10
        assert len({item['file'] for item in player_captures}) == 10
        (args.output / 'home62-media-playback.json').write_text(raw)
        receipt['backgroundMediaFixtureVerified'] = True
        receipt['mediaVisibilityRetentionVerified'] = True
        receipt['mediaAudioFocusVerified'] = True
        receipt['mediaLongLockedPlaybackVerified'] = True
        receipt['mediaLockedPlaybackObservationMs'] = review['lockedPlaybackObservationMs']
        receipt['mediaInAppPlayerVerified'] = True
        receipt['mediaSourceReturnVerified'] = True
        receipt['mediaNotificationSourceReturnVerified'] = True
        receipt['mediaStaleSourceIntentRefused'] = True
        receipt['mediaPlayerFooterClearanceVerified'] = True
        receipt['mediaInAppSeekVerified'] = True
        receipt['mediaPlayerCaptures'] = player_captures
        receipt['mediaPlaybackEvidenceSha256'] = hashlib.sha256(raw.encode()).hexdigest()

    def prompt_presentation_tests():
        receipt['promptPresentationTests'] = instrument_group(args.output, package,
            'black.mouse.home.HomePromptPresentationNativeTest', 'prompt-presentation-instrumentation.txt', 1)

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
        raw = command('adb', 'shell', 'cat', base + 'home62-glass.json').stdout
        proof = json.loads(raw)
        verify_glass_proof(proof)
        (args.output / 'home62-glass.json').write_text(raw)
        captured = []
        for theme in ('light', 'dark'):
            for surface in ('page', 'drawer', 'favicon'):
                name = 'home62-' + surface + '-' + theme + '.png'
                data = subprocess.check_output(['adb', 'exec-out', 'cat', base + name], timeout=30)
                assert data.startswith(b'\x89PNG\r\n\x1a\n') and data[12:16] == b'IHDR'
                width, height = struct.unpack('>II', data[16:24])
                assert len(data) > 2048 and width >= 300 and height >= 600
                if surface == 'favicon':
                    observation = next(row for row in proof['httpsFaviconProof']['observations'] if row['theme'] == theme)
                    assert observation['pageBounds'][2] <= width and observation['pageBounds'][3] <= height
                (args.output / name).write_bytes(data)
                record = {'file': name, 'sha256': hashlib.sha256(data).hexdigest(),
                          'size': len(data), 'width': width, 'height': height}
                if surface == 'page':
                    theme_proof = next(row for row in proof['themes'] if row['theme'] == theme)
                    record['compositor'] = verify_compositor_image(theme_proof, data)
                elif surface == 'favicon':
                    record['pageBackdrop'] = verify_page_backdrop_image(observation, data)
                captured.append(record)
        hierarchy_files = []
        for observation in proof['pageContrastProof']:
            name = observation['screenshot']; hierarchy_name = observation['systemBarPixels']['hierarchy']
            data = subprocess.check_output(['adb', 'exec-out', 'cat', base + name], timeout=30)
            hierarchy = subprocess.check_output(['adb', 'exec-out', 'cat', base + hierarchy_name], timeout=30)
            assert len(data) > 2048
            measured = verify_controlled_contrast_image(observation, data, hierarchy)
            (args.output / name).write_bytes(data); (args.output / hierarchy_name).write_bytes(hierarchy)
            width, height = struct.unpack('>II', data[16:24])
            captured.append({'file': name, 'sha256': hashlib.sha256(data).hexdigest(), 'size': len(data),
                             'width': width, 'height': height, 'contrast': measured})
            hierarchy_files.append({'file': hierarchy_name, 'size': len(hierarchy), 'sha256': hashlib.sha256(hierarchy).hexdigest()})
        def read_favicon(name):
            data = subprocess.check_output(['adb', 'exec-out', 'cat', base + name], timeout=30)
            (args.output / name).write_bytes(data)
            return data
        receipt['faviconEvidenceFiles'] = verify_favicon_files(proof, read_favicon)
        receipt['contrastHierarchyFiles'] = hierarchy_files
        receipt['glassScreenshots'] = captured
        receipt['glassEvidenceSha256'] = hashlib.sha256(raw.encode()).hexdigest()
        receipt['glassPageNativeVerified'] = True
        receipt['screenSharingRemoved'] = True
        receipt['searchAndPasswordEyeVerified'] = True

    def update_policy_tests():
        receipt['updatePolicyTests'] = instrument_group(args.output, package, 'black.mouse.home.update.HomeUpdatePolicyNativeTest',
                                                      'update-policy-instrumentation.txt', 3)

    def update_button_tests():
        file = Path(__file__).with_name('home63-updater-native.py')
        spec = importlib.util.spec_from_file_location('home63_updater_native', file)
        updater = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(updater)
        proof = updater.verify_update(args.output, args.apks, command)
        assert proof['passed'] is True and proof['actualSettingsUpdateVerified'] is True and proof['updatePreservesHome'] is True
        receipt['updateButtonTests'] = 1
        receipt['actualSettingsUpdateVerified'] = True
        receipt['updatePreservesHome'] = True
        receipt['updateFixtureOnly'] = True
        receipt['updateFromCode'] = 663
        receipt['updateToCode'] = 664
        receipt['updateCandidateSha256'] = proof['candidate']['sha256']

    def tv_tests():
        receipt['tvPortTests'] = instrument_group(args.output, package, 'black.mouse.home.tv.TvPortNativeTest',
                                                 'tv-port-instrumentation.txt', 3)
        base = '/sdcard/Android/data/' + package + '/files/home54-evidence/'
        raw = command('adb', 'shell', 'cat', base + 'home61-tv-contrast.json').stdout
        spec = importlib.util.spec_from_file_location('home61_tv_contrast', Path(__file__).with_name('home61-tv-contrast-evidence.py'))
        reader = importlib.util.module_from_spec(spec); spec.loader.exec_module(reader)
        def read_text_capture(name):
            assert re.fullmatch(r'home61-tv-(light|dark)-(intro|mouse|other)_(title|body)[.]png', name)
            data = subprocess.check_output(['adb','exec-out','cat',base+name], timeout=30)
            (args.output/name).write_bytes(data)
            return data
        review = reader.verify_contrast(json.loads(raw), read_text_capture, decode_compositor_png)
        (args.output/'home61-tv-contrast.json').write_text(raw)
        receipt['tvThemeContrastVerified'] = True
        receipt['tvThemeContrastSha256'] = hashlib.sha256(raw.encode()).hexdigest()
        receipt['tvThemeContrastScreenshots'] = review['screenshots']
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
        assert command('adb', 'shell', 'getprop', 'ro.build.version.sdk').stdout.strip() == '36'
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
        environment = native_environment_helper().NativeEnvironmentCapture(args.output / 'environment', serial='emulator-5554')
        environment.start()
        launch = command('adb', 'shell', 'am', 'start', '-W', '-n', package + '/black.mouse.home.MainActivity')
        (args.output / 'initial-launch.txt').write_text(launch.stdout)
        assert 'Status: ok' in launch.stdout, launch.stdout
        if args.diagnostic_stop_after_glass_motion or args.diagnostic_stop_after_previews:
            observe_initial_renderer(args.output, package)
        gate('welcome', welcome_tests)
        gate('avatars', avatar_tests)
        # Source4 isolated the remaining failure to this short component gate.
        # Run it first so a further failure produces diagnostics promptly; no
        # required group is omitted from a successful complete source run.
        if not gate('chrome', chrome_tests):
            receipt['failedStages'] = failures
            raise AssertionError('Native Chrome gate failed before remaining required groups')
        if getattr(args, 'diagnostic_stop_after_previews', False):
            # Independent functional fixtures use the unchanged installed APKs,
            # their original tests and raw readers. Preserve both results even
            # if viewport fails; this partial run never becomes source acceptance.
            gate('viewport63', viewport63_tests)
            gate('previews63', previews63_tests)
            receipt['failedStages'] = failures
            receipt['diagnosticPassed'] = not failures
            assert not failures, 'Functional diagnostic gates failed: ' + ', '.join(failures)
            raise RendererDiagnosticComplete()
        # The new release cannot inherit a pass without exercising every new
        # installed63 behavior. Fail early while preserving the original21
        # independent retained groups on a complete successful run.
        # Source19 localized the remaining failure to motion. Exercise that
        # unchanged gate first; a successful source still runs all24 groups.
        for name, operation in (('glass-motion63', glass_motion63_tests),
                                ('viewport63', viewport63_tests), ('previews63', previews63_tests)):
            if not gate(name, operation):
                receipt['failedStages'] = failures
                raise AssertionError('Native ' + name + ' gate failed before remaining required groups')
            if name == 'glass-motion63' and getattr(args, 'diagnostic_stop_after_glass_motion', False):
                # A bounded renderer comparison reuses the exact installed gate.
                # Its separate receipt always keeps full-suite acceptance false.
                receipt['diagnosticPassed'] = not failures
                assert not failures, 'Diagnostic prerequisite gates failed: ' + ', '.join(failures)
                raise RendererDiagnosticComplete()
        # Source24 completed all groups and isolated two failures. Diagnose these
        # first and stop on their original failure; success still requires every
        # group below, including the full six-minute playback observation.
        if not gate('shorts-viewport', shorts_viewport_tests):
            receipt['failedStages'] = failures
            raise AssertionError('Native Shorts gate failed before remaining required groups')
        if not gate('tv-port', tv_tests):
            receipt['failedStages'] = failures
            raise AssertionError('Native TV gate failed before remaining required groups')
        # Source13 isolated the remaining failure to media. Preserve its live
        # diagnostics immediately instead of spending another eleven minutes on
        # independent UI groups after a known fatal result. A successful source
        # still executes every original required group.
        if not gate('media-playback', media_playback_tests):
            receipt['failedStages'] = failures
            raise AssertionError('Native media gate failed before remaining required groups')
        for name, operation in (
            ('prompt-presentation', prompt_presentation_tests),
            ('glass', glass_tests), ('layout', layout_tests), ('page-boundaries', boundary_tests)):
            gate(name, operation)
        # A UI failure is already checkpointed and remains fatal below. Continue
        # independent retained groups so this run also diagnoses Home/updating.
        gate('search', search_tests)
        if gate('home', home_tests):
            gate('process-restart', process_restart)
        gate('credentials', credential_tests)
        gate('web-files', web_file_tests)
        gate('icons', icon_tests)
        gate('update-policy', update_policy_tests)
        gate('flash-durability', durability_tests)
        gate('flash-process-restart', flash_process_restart)
        gate('flash', flash_tests)
        # This final gate replaces the installed debug package with a same-source
        # CI fixture664 through Android's real installer. All app tests run on663.
        gate('update-button', update_button_tests)
        receipt['failedStages'] = failures
        assert not failures, 'Native gates failed: ' + ', '.join(failures)
        receipt['passed'] = True
    except RendererDiagnosticComplete:
        pass
    finally:
        finish_native_diagnostics(args.output, package, receipt, failures, environment)
    print(json.dumps(receipt))


if __name__ == '__main__':
    main()
