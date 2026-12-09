#!/usr/bin/env python3
"""Verify the unchanged seven gestures for the explicitly requested test update.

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


PACKAGE = 'black.mouse.home.debug'
CLASS = 'black.mouse.home.HomePullRefresh63NativeTest'
METHOD = 'nativePullRefreshRespectsPageOwnership'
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


def validate_apks(directory, output):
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
            need(re.match(r"package: name='black\.mouse\.home\.debug' versionCode='663' versionName='6\.0\.63'(?:\s|$)", rows[0])
                 and 'application-debuggable' in text, 'The actual663 baseline must be debuggable')
    return values, records


def run_instrumentation(output):
    path = raw_command(output, 'pull-refresh63-instrumentation.txt',
                       ['adb', 'shell', 'am', 'instrument', '-w', '-r', '-e', 'class', CLASS + '#' + METHOD,
                        COMPONENT], INSTRUMENTATION_SECONDS)
    need(0 < path.stat().st_size <= 8 * 1024**2, 'Bounded complete instrumentation output required')
    text = path.read_bytes().decode('utf-8')
    need(re.findall(r'(?m)^OK \((\d+) tests?\)\s*$', text) == ['1']
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: class=(\S+)\s*$', text)) == {CLASS}
         and set(re.findall(r'(?m)^INSTRUMENTATION_STATUS: test=(\S+)\s*$', text)) == {METHOD}
         and not re.search(r'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed|INSTRUMENTATION_ABORTED', text),
         'Exactly the requested installed pull-refresh method must pass')
    return record(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apks', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    need(not args.output.is_symlink() and not (args.output / 'source-check-receipt.json').exists()
         and not (args.output / 'receipt.json').exists(), 'A fresh diagnostic output is required')
    receipt = {'schema': 'mouse-home63-test-native/v1',
               'source': os.environ.get('GITHUB_SHA'), 'run': os.environ.get('GITHUB_RUN_ID'),
               'attempt': os.environ.get('GITHUB_RUN_ATTEMPT'), 'publicGeckoBaseline': False,
               'releaseMode': 'test', 'customEngine': True, 'productionQualified': False,
               'productionEngineVerified': False, 'releaseCandidate': False, 'fullAcceptance': False,
               'signingPerformed': False, 'physicalPhoneVerified': False, 'passed': False,
               'instrumentationSelector': CLASS + '#' + METHOD,
               'instrumentationTimeoutSeconds': INSTRUMENTATION_SECONDS}
    failures = []
    phase = 'source-context'
    owned_emulator = False
    try:
        need(os.environ.get('CI') == 'true' and os.environ.get('GITHUB_ACTIONS') == 'true'
             and os.environ.get('GITHUB_REPOSITORY') == 'jeep-jim/OSMINOG'
             and os.environ.get('GITHUB_REF_NAME') == 'mouse/android63-test-update'
             and os.environ.get('GITHUB_WORKFLOW') == 'Mouse63 test update source and gestures',
             'The test native check is restricted to its explicit owned workflow and branch')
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
        need(scope['schema'] == 'mouse-home63-test-source/v1' and scope['releaseMode'] == 'test'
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
        apks, receipt['apks'] = validate_apks(args.apks, args.output)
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
