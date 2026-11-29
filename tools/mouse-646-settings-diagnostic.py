#!/usr/bin/env python3
"""CI-only observation of the unchanged published645 Mac Settings entry.

This is not release acceptance. The two matrix modes require separate runners.
No keychain settings, app code, security preferences or published bytes change.
"""
from __future__ import annotations
import argparse
import importlib.util
import json
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys
import tempfile
import time

TOOLS = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('mouse646_diagnostic_upgrade', TOOLS / 'mouse-637-upgrade.py')
U = importlib.util.module_from_spec(spec)
spec.loader.exec_module(U)
RUNTIME_SOURCE = 'c0367aeabaff45c22878ebd92d616ac22512378c'
PUBLISHED_SOURCE = '457566a0c8776f9f8d745d6321fc8add4004a5a5'
UPDATER_BLOB = '91ab363f926774825caf8055b2d3d81bf0d51264'


def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def bundle_identity(app, version):
    U.require(app.is_dir() and not app.is_symlink(), 'Expected an owned real application bundle')
    executable = app / 'Contents/MacOS/Mouse Browser'
    U.require(executable.is_file() and not executable.is_symlink(), 'Missing actual native executable')
    info = plistlib.loads((app / 'Contents/Info.plist').read_bytes())
    U.require(info.get('CFBundleShortVersionString') == version, 'Native bundle version differs')
    subprocess.run(['/usr/bin/codesign', '--verify', '--deep', '--strict', str(app)], check=True, timeout=60)
    result = subprocess.run(['/usr/bin/codesign', '-d', '--verbose=4', str(app)], capture_output=True, text=True, check=True, timeout=20)
    signature = result.stdout + result.stderr
    U.require(len(signature) <= 65536, 'Unexpected code-signing description length')
    return {'version': version, 'bundle': str(app), 'executable': str(executable),
            'bundleIdentifier': info.get('CFBundleIdentifier'), 'codesignVerified': True,
            'signature': signature, 'executableSHA256': U.sha256(executable),
            'asarSHA256': U.sha256(app / 'Contents/Resources/app.asar')}


def run_logged(argv, env, filename, timeout):
    start = time.monotonic()
    with filename.open('w', encoding='utf-8') as output:
        result = subprocess.run(argv, env=env, stdout=output, stderr=subprocess.STDOUT, timeout=timeout)
    return {'exitCode': result.returncode, 'elapsedMs': round((time.monotonic() - start) * 1000),
            'log': filename.name, 'logSHA256': U.sha256(filename)}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mode', required=True, choices=['fresh45', '46then45'])
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--warmup-app', type=Path)
    args = parser.parse_args(argv)
    U.require(sys.platform == 'darwin' and os.environ.get('CI') == 'true', 'This diagnostic requires an owned Mac CI runner')
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    facts = {'schema': 1, 'diagnosticOnly': True, 'releaseAcceptance': False, 'mode': args.mode,
             'runtimeSource': RUNTIME_SOURCE, 'diagnosticSource': os.environ.get('GITHUB_SHA'),
             'run': os.environ.get('GITHUB_RUN_ID'), 'runAttempt': os.environ.get('GITHUB_RUN_ATTEMPT'),
             'job': os.environ.get('GITHUB_JOB'), 'ok': False}
    env = {**os.environ, 'CI': 'true'}
    for key in ('ELECTRON_RUN_AS_NODE', 'APPIMAGE', 'APPDIR', 'GH_TOKEN', 'GITHUB_TOKEN', 'NODE_OPTIONS'):
        env.pop(key, None)
    node = shutil.which('node')
    U.require(node is not None, 'Node22 is required')
    profile = Path.home() / 'Library/Application Support/Trader OS'
    U.require(not profile.exists() and not profile.is_symlink(), 'Refusing any existing predecessor profile')
    root = Path(tempfile.mkdtemp(prefix='mouse646-settings-diagnostic-'))
    facts['ownedRoot'] = str(root)
    try:
        if args.mode == '46then45':
            U.require(args.warmup_app is not None, 'The ordered mode requires the exact current packaged application')
            current = bundle_identity(args.warmup_app.resolve(), '6.0.46')
            warmup = output / 'warmup46'
            warmup.mkdir()
            facts['warmup'] = {'app': current, 'profileRoot': str(root / 'warmup46-profiles')}
            write(output / 'diagnostic.json', facts)
            result = run_logged([node, str(TOOLS / 'mouse-645-account-verify.cjs'), '--executable', current['executable'],
                                 '--output', str(warmup), '--profile', str(root / 'warmup46-profiles')], env,
                                output / 'warmup46.log', 900)
            facts['warmup']['process'] = result
            lines = (output / 'warmup46.log').read_text(encoding='utf-8', errors='strict').splitlines()
            U.require(result['exitCode'] == 0 and 'MOUSE_645_ACCOUNT_ACCEPTANCE_PASS' in lines,
                      'The existing current native account/storage warmup must finish successfully')
            facts['warmup']['nativeAccountAcceptancePassed'] = True
        else:
            U.require(args.warmup_app is None, 'Fresh45 control must never launch46 first')
        U.require(not profile.exists() and not profile.is_symlink(), 'Warmup must not create the predecessor default profile')
        baseline = U.BASELINES['darwin']
        package = U.download_baseline(baseline, root)
        facts['baseline'] = {**baseline, 'url': U.baseline_url(baseline), 'source': PUBLISHED_SOURCE,
                             'updaterBlobSHA': UPDATER_BLOB, 'verifiedSHA256': U.sha256(package)}
        executable = U.mac_install(package, root / 'Applications/Mouse Browser.app', root, '6.0.45', 'diagnostic45')
        facts['baseline']['app'] = bundle_identity(executable.parents[2], '6.0.45')
        env['MOUSE_TEST_PROFILE'] = str(profile)
        state = root / 'profile-state.json'
        facts['oldWrite'] = U.probe(node, executable, profile, state, output, env, 'write', '6.0.45', 'mouse-637-update-button-profile')
        sentinel = profile / 'mouse637-update-owner.txt'
        with sentinel.open('xb') as stream:
            stream.write(os.urandom(32).hex().encode('ascii'))
        sentinel.chmod(0o600)
        facts['ownerSentinel'] = {'name': sentinel.name, 'sha256': U.sha256(sentinel)}
        config = {'mode': args.mode, 'executable': str(executable), 'profile': str(profile), 'state': str(state),
                  'output': str(output), 'python': sys.executable, 'baseline': facts['baseline'],
                  'ownerSentinel': facts['ownerSentinel']}
        write(output / 'diagnostic.json', facts)
        facts['driver'] = run_logged([node, str(TOOLS / 'mouse-646-settings-diagnostic.cjs'), json.dumps(config)], env,
                                    output / 'driver.log', 150)
        receipt = output / 'settings-observation.json'
        if receipt.exists():
            facts['observation'] = json.loads(receipt.read_text(encoding='utf-8'))
        U.require(facts['driver']['exitCode'] == 0 and facts.get('observation', {}).get('diagnosticCompleted') is True,
                  'Diagnostic setup or independent observation failed; see retained driver report')
        facts['ok'] = True
    except Exception as error:
        facts['error'] = {'type': type(error).__name__, 'message': str(error)}
        raise
    finally:
        facts['cleanup'] = {'temporaryFilesRetained': True,
                            'reason': 'Only the disposable CI runner owns these profiles; artifact upload excludes all profiles and secrets.'}
        write(output / 'diagnostic.json', facts)
    print('MOUSE_646_SETTINGS_DIAGNOSTIC_COMPLETE ' + args.mode, flush=True)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
