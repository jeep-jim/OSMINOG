#!/usr/bin/env python3
"""Run real Android instrumentation and preserve visible Home acceptance evidence."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import tempfile
import time
import urllib.parse


def command(*arguments, timeout=120, check=True):
    return subprocess.run(arguments, check=check, timeout=timeout, text=True,
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT)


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
                                str(root / 'tools/home54-flash-desktop-fixture.cjs')],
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
        assert result.returncode == 0 and match and int(match.group(1)) == 3, result.stdout[-5000:]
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
        command('adb', 'install', '-r', '-t', str(application[0]))
        command('adb', 'install', '-r', '-t', str(tests[0]))
        command('adb', 'logcat', '-c')
        result = command('adb', 'shell', 'am', 'instrument', '-w', '-r',
                         '-e', 'class', 'black.mouse.home.HomeNativeTest',
                         package + '.test/androidx.test.runner.AndroidJUnitRunner', timeout=1000, check=False)
        (args.output / 'instrumentation.txt').write_text(result.stdout)
        match = re.search(r'OK \((\d+) tests?\)', result.stdout)
        assert result.returncode == 0 and match and int(match.group(1)) >= 6, result.stdout[-3000:]
        assert not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', result.stdout)
        receipt['instrumentedTests'] = int(match.group(1))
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
        command('adb', 'shell', 'dpm', 'set-device-owner',
                package + '/black.mouse.home.identity.CredentialFixtureAdmin')
        credentials = command('adb', 'shell', 'am', 'instrument', '-w', '-r',
                              '-e', 'class', 'black.mouse.home.identity.GeckoCredentialTest',
                              package + '.test/androidx.test.runner.AndroidJUnitRunner', timeout=700, check=False)
        (args.output / 'credential-instrumentation.txt').write_text(credentials.stdout)
        credential_match = re.search(r'OK \((\d+) tests?\)', credentials.stdout)
        assert credentials.returncode == 0 and credential_match and int(credential_match.group(1)) == 3, credentials.stdout[-5000:]
        assert not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', credentials.stdout)
        receipt['credentialTests'] = 3
        receipt['credentialSaveFillVerified'] = True
        web_files = command('adb', 'shell', 'am', 'instrument', '-w', '-r',
                            '-e', 'class', 'black.mouse.home.HomeFileInteractionTest',
                            package + '.test/androidx.test.runner.AndroidJUnitRunner', timeout=700, check=False)
        (args.output / 'web-file-instrumentation.txt').write_text(web_files.stdout)
        web_file_match = re.search(r'OK \((\d+) tests?\)', web_files.stdout)
        assert web_files.returncode == 0 and web_file_match and int(web_file_match.group(1)) == 2, web_files.stdout[-5000:]
        assert not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', web_files.stdout)
        receipt['webFileTests'] = 2
        receipt['webFileInteractionsVerified'] = True
        receipt['flashNativeTests'] = verify_flash(args.output, package)
        receipt['directFlashVerified'] = True
        receipt['passed'] = True
    finally:
        (args.output / 'screens').mkdir(exist_ok=True)
        command('adb', 'pull', '/sdcard/Android/data/' + package + '/files/home54-evidence',
                str(args.output / 'screens'), check=False)
        command('adb', 'shell', 'uiautomator', 'dump', '/sdcard/mouse54-final.xml', check=False)
        (args.output / 'final-window.xml').write_text(command('adb', 'shell', 'cat', '/sdcard/mouse54-final.xml', check=False).stdout)
        capture = subprocess.run(['adb', 'exec-out', 'screencap', '-p'], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=30)
        if capture.stdout.startswith(b'\x89PNG\r\n\x1a\n'): (args.output / 'final-window.png').write_bytes(capture.stdout)
        log = command('adb', 'logcat', '-d', '-s', 'AndroidRuntime:E', 'Gecko:E', timeout=30, check=False).stdout
        (args.output / 'runtime-errors.txt').write_text(log)
        (args.output / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
    print(json.dumps(receipt))


if __name__ == '__main__':
    main()
