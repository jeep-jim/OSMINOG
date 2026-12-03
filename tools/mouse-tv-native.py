#!/usr/bin/env python3
"""Exercise real TV APKs on an actual Android TV AVD, retaining raw evidence."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import time

EXPECTED_TESTS = {
    'remoteKeyboardEntersEditsAndClosesWithoutTouch',
    'themeAndProtectionSurviveActivityRestart',
    'realPageRequestsRespectFilterAndItsVisibleToggle',
    'cursorButtonDpadAndPhysicalMouseReachRealPageTargets',
    'fullscreenVideoAndBackRestoreBrowserControls',
    'localApprovalAndSocketDpadOpenRealPageInFullscreen',
    'directMediaContinuesAfterControllerDisconnectReconnectAndRevoke',
    'rejectedPairWrongSecretAndReplayCannotControlInstalledTv',
}


def redacted(value):
    return re.sub(r'mouse-tv://[^\s\"<>]+', '[REDACTED_MOUSE_TV_PAIRING]', value)


def command(*args, timeout=60, check=True):
    result = subprocess.run([str(a) for a in args], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=timeout)
    if check and result.returncode:
        raise RuntimeError('Command failed: ' + ' '.join(str(a) for a in args[:3]) + '\n' + redacted(result.stdout.decode(errors='replace'))[-2000:])
    return result.stdout


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apks', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--release', action='store_true')
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    package = 'black.mouse.tv' + ('' if args.release else '.debug')
    apk = args.apks / ('Mouse-TV-1.0.1-Android.apk' if args.release else 'app-debug.apk')
    test = args.apks / ('app-release-androidTest.apk' if args.release else 'app-debug-androidTest.apk')
    receipt = {'schema': 'mouse-tv-native/v1', 'source': os.environ.get('MOUSE_TV_SOURCE', os.environ.get('GITHUB_SHA')),
               'run': os.environ.get('GITHUB_RUN_ID'), 'attempt': os.environ.get('GITHUB_RUN_ATTEMPT'),
               'package': package, 'passed': False, 'physicalTvVerified': False, 'release': args.release,
               'apkSha256': hashlib.sha256(apk.read_bytes()).hexdigest(),
               'testApkSha256': hashlib.sha256(test.read_bytes()).hexdigest()}
    try:
        props = command('adb', 'shell', 'getprop').decode()
        (args.output / 'device-properties.txt').write_text(props)
        (args.output / 'uinput-environment.txt').write_bytes(
            command('adb', 'shell', 'ls', '-l', '/system/bin/uinput', '/dev/uinput', check=False))
        assert '[ro.build.characteristics]: [tv]' in props or 'android.hardware.type.television' in command('adb', 'shell', 'pm', 'list', 'features').decode(), 'Real Android TV image required'
        receipt['androidTvImage'] = True
        # TV launcher boot/first-run animations must settle before app input.
        deadline = time.monotonic() + 90
        while time.monotonic() < deadline:
            if command('adb', 'shell', 'getprop', 'sys.boot_completed').strip() == b'1':
                break
            time.sleep(1)
        else:
            raise RuntimeError('Android TV boot did not finish')
        for key in ('window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'):
            command('adb', 'shell', 'settings', 'put', 'global', key, '0')
        for path in (apk, test):
            output = command('adb', 'install', '-r', '-t', path, timeout=180).decode()
            assert 'Success' in output, output
        component = command('adb', 'shell', 'cmd', 'package', 'resolve-activity', '--brief', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LEANBACK_LAUNCHER', package).decode()
        (args.output / 'leanback-resolution.txt').write_text(component)
        assert package + '/' in component, 'App is absent from the TV launcher'
        output = redacted(command('adb', 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class', 'black.mouse.tv.TvNavigationTest,black.mouse.tv.TvPortTest', package + '.test/androidx.test.runner.AndroidJUnitRunner', timeout=900).decode())
        (args.output / 'instrumentation.txt').write_text(output)
        assert not any(value in output for value in ('FAILURES!!!', 'INSTRUMENTATION_FAILED', 'Process crashed', 'shortMsg=')), output[-3000:]
        completed = re.findall(r'OK \((\d+) tests?\)', output)
        assert len(completed) == 1 and int(completed[0]) == len(EXPECTED_TESTS), 'Every required TV test must complete'
        status, passed = {}, []
        for line in output.splitlines():
            if line.startswith('INSTRUMENTATION_STATUS: ') and '=' in line:
                key, value = line[len('INSTRUMENTATION_STATUS: '):].split('=', 1)
                status[key] = value
            elif line.startswith('INSTRUMENTATION_STATUS_CODE: '):
                if line.strip() == 'INSTRUMENTATION_STATUS_CODE: 0':
                    assert status.get('class') in ('black.mouse.tv.TvNavigationTest', 'black.mouse.tv.TvPortTest'), 'Unexpected native test class'
                    passed.append(status.get('test'))
                status = {}
        assert len(passed) == len(EXPECTED_TESTS) and set(passed) == EXPECTED_TESTS, 'Missing, duplicate or skipped TV tests'
        receipt['testsPassed'] = int(completed[0])
        receipt['tests'] = sorted(passed)
        receipt['actualApkInstalled'] = True
        receipt['leanbackLauncherResolved'] = True
        receipt['actualEncryptedTvReceiverVerified'] = True
        receipt['mediaContinuesAfterControllerDisconnect'] = True
        receipt['physicalPhoneVerified'] = False
        receipt['passed'] = True
    finally:
        command('adb', 'pull', '/sdcard/Android/data/' + package + '/files/tv-evidence', args.output / 'screenshots', check=False)
        if receipt['passed']:
            command('adb', 'shell', 'uiautomator', 'dump', '/sdcard/mouse-tv-final.xml', check=False)
            window = command('adb', 'shell', 'cat', '/sdcard/mouse-tv-final.xml', check=False).decode(errors='replace')
            if 'tv_pair_uri' not in window and 'mouse-tv://' not in window:
                (args.output / 'final-window.xml').write_text(window)
                (args.output / 'final-screen.png').write_bytes(command('adb', 'exec-out', 'screencap', '-p', check=False))
            else:
                receipt['finalCaptureOmitted'] = 'Pairing surface visible; no pairing secrets exported'
        else:
            receipt['finalCaptureOmitted'] = 'Failure may leave a pairing surface visible'
        (args.output / 'logcat.txt').write_text(redacted(command('adb', 'logcat', '-d', '-t', '3000', check=False).decode(errors='replace')))
        (args.output / 'native.json').write_text(json.dumps(receipt, indent=2) + '\n')
    print(json.dumps(receipt, indent=2))


if __name__ == '__main__':
    main()
