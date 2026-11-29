#!/usr/bin/env python3
"""CI-only observation of the unchanged published645 Mac Settings entry.

This is not release acceptance. Each control runs on a separate CI runner.
The isolated mode temporarily selects an owned test keychain, then restores the
exact original selection after its app processes exit. Published app bytes and
the original keychains' contents and ACL are not changed by that isolation.
"""
from __future__ import annotations
import argparse
import contextlib
import importlib.util
import json
import os
from pathlib import Path
import plistlib
import shutil
import signal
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
keychain_spec = importlib.util.spec_from_file_location('mouse637_test_keychain', TOOLS / 'mouse-637-test-keychain.py')
K = importlib.util.module_from_spec(keychain_spec)
keychain_spec.loader.exec_module(K)
process_spec = importlib.util.spec_from_file_location('mouse637_diagnostic_processes', TOOLS / 'mouse-637-update-button.py')
P = importlib.util.module_from_spec(process_spec)
process_spec.loader.exec_module(P)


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


def live_group(group):
    U.require(type(group) is int and group > 1 and group != os.getpgrp(), 'Expected the owned child process group')
    result = subprocess.run(['/bin/ps', '-axo', 'pid=,pgid=,uid=,stat='], capture_output=True,
                            text=True, check=True, timeout=5)
    rows = []
    for line in result.stdout.splitlines():
        fields = line.split()
        if len(fields) != 4 or not all(value.isdigit() for value in fields[:3]):
            continue
        pid, pgid, uid = map(int, fields[:3])
        if pgid != group or 'Z' in fields[3]:
            continue
        U.require(uid == os.getuid() and pid != os.getpid(), 'Owned process group identity differs')
        rows.append(pid)
    return rows


def run_owned_driver(argv, env, filename, timeout, scope, facts):
    """The one scoped diagnostic driver owns a new session and all its children.

    Its bounded group cleanup completes before the keychain context restores any
    selection. This does not model a LaunchServices updater relaunch.
    """
    start, process, group = time.monotonic(), None, None
    facts.update({'log': filename.name, 'scope': 'diagnostic driver and direct native descendants only',
                  'keychainScoped': scope is not None, 'processGroupExited': False})
    if scope is not None:
        scope.processes_started()
    try:
        with filename.open('w', encoding='utf-8') as output:
            process = subprocess.Popen(argv, env=env, stdout=output, stderr=subprocess.STDOUT, start_new_session=True)
            group = process.pid
            U.require(os.getpgid(process.pid) == group, 'Diagnostic child must own its new process group')
            facts['processGroup'] = group
            try:
                facts['exitCode'] = process.wait(timeout=timeout)
            except subprocess.TimeoutExpired:
                facts['timeout'] = True
                raise RuntimeError('Owned diagnostic driver exceeded its unchanged deadline') from None
    finally:
        cleanup = []
        if group is not None:
            for sig, seconds in [(signal.SIGTERM, 2), (signal.SIGKILL, 1)]:
                if not live_group(group):
                    break
                cleanup.append(sig.name)
                try:
                    os.killpg(group, sig)
                except ProcessLookupError:
                    pass
                stop = time.monotonic() + seconds
                while live_group(group) and time.monotonic() < stop:
                    time.sleep(.05)
            facts['processGroupExited'] = not live_group(group)
        else:
            facts['processGroupExited'] = True
        if process:
            try:
                process.wait(timeout=1)
            except subprocess.TimeoutExpired:
                facts['processGroupExited'] = False
        facts['cleanupSignals'] = cleanup
        facts['elapsedMs'] = round((time.monotonic() - start) * 1000)
        facts['logSHA256'] = U.sha256(filename)
        if facts['processGroupExited'] and scope is not None:
            scope.confirm_processes_exited()
        U.require(facts['processGroupExited'], 'Owned diagnostic app children did not exit before keychain restoration')


def confirm_native_exit(processes, scope, facts):
    # A process-group exit alone does not establish that a detached native
    # helper exited. Leave deletion unconfirmed if the independent inventory
    # fails or finds a remaining process.
    if scope is not None:
        scope.processes_started()
    facts['nativeProcessInventory']['afterDriver'] = processes.snapshot()
    U.require(facts['nativeProcessInventory']['afterDriver'] == []
              and facts['driver'].get('processGroupExited') is True,
              'Published45 driver left a live owned process before keychain restoration')
    if scope is not None:
        scope.confirm_processes_exited()


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mode', required=True, choices=['fresh45', '46then45', '46then-isolated45',
                                                         'storage46then45', 'storage46then-isolated45'])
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
    root = Path(tempfile.mkdtemp(prefix='mouse646-settings-diagnostic-')).resolve()
    facts['ownedRoot'] = str(root)
    try:
        if args.mode != 'fresh45':
            U.require(args.warmup_app is not None, 'The ordered mode requires the exact current packaged application')
            current = bundle_identity(args.warmup_app.resolve(), '6.0.46')
            warmup = output / 'warmup46'
            warmup.mkdir()
            facts['warmup'] = {'app': current, 'profileRoot': str(root / 'warmup46-profiles')}
            write(output / 'diagnostic.json', facts)
            if args.mode.startswith('storage'):
                warmup_profile = root / 'warmup46-profiles'
                warmup_profile.mkdir(mode=0o700)
                warmup_config = {key: current[key] for key in ('executable', 'executableSHA256', 'asarSHA256')}
                warmup_config.update({'profile': str(warmup_profile), 'output': str(output)})
                facts['warmup'].update({'kind': 'minimal-original-native-safeStorage', 'nativeAccountAcceptance': False,
                                        'scope': 'diagnostic only; full source account gate remains unchanged', 'process': {}})
                run_owned_driver([node, str(TOOLS / 'mouse-646-storage-warmup.cjs'), json.dumps(warmup_config)], env,
                                 output / 'warmup46.log', 90, None, facts['warmup']['process'])
                receipt = json.loads((output / 'storage-warmup46.json').read_text(encoding='utf-8'))
                facts['warmup']['observation'] = receipt
                U.require(facts['warmup']['process']['exitCode'] == 0 and receipt.get('completed') is True
                          and receipt.get('roundtrip', {}).get('matches') is True and receipt.get('childExited') is True
                          and receipt.get('exit', {}).get('code') == 0 and receipt.get('exit', {}).get('signal') is None,
                          'Minimal original native46 storage roundtrip and normal exit must finish')
            else:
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
        U.require(facts['oldWrite']['result'].get('nativeExit') == {'code': 0, 'signal': None},
                  'Published45 profile writer must exit normally before the keychain scope')
        sentinel = profile / 'mouse637-update-owner.txt'
        with sentinel.open('xb') as stream:
            stream.write(os.urandom(32).hex().encode('ascii'))
        sentinel.chmod(0o600)
        facts['ownerSentinel'] = {'name': sentinel.name, 'sha256': U.sha256(sentinel)}
        config = {'mode': args.mode, 'executable': str(executable), 'profile': str(profile), 'state': str(state),
                  'output': str(output), 'python': sys.executable, 'baseline': facts['baseline'],
                  'ownerSentinel': facts['ownerSentinel']}
        write(output / 'diagnostic.json', facts)
        isolated = args.mode in ('46then-isolated45', 'storage46then-isolated45')
        context = K.OwnedTestKeychain(output / 'mouse-637-keychain.json') if isolated else contextlib.nullcontext()
        facts['keychainScope'] = {'enabled': isolated, 'boundary': 'after published45 profile writer exited; only Settings diagnostic driver',
                                 'warmupUsesOriginalKeychain': True, 'profileWriterUsesOriginalKeychain': True}
        processes = P.MacOwnedUpdateProcesses(config, root, env)
        facts['nativeProcessInventory'] = {'beforeDriver': processes.snapshot()}
        U.require(facts['nativeProcessInventory']['beforeDriver'] == [], 'Published45 writer left a live owned bundle process')
        with context as scope:
            argv = [node, str(TOOLS / 'mouse-646-settings-diagnostic.cjs'), json.dumps(config)]
            facts['driver'] = {}
            try:
                run_owned_driver(argv, env, output / 'driver.log', 150, scope, facts['driver'])
            finally:
                confirm_native_exit(processes, scope, facts)
            receipt = output / 'settings-observation.json'
            if receipt.exists():
                facts['observation'] = json.loads(receipt.read_text(encoding='utf-8'))
            observed = facts.get('observation', {})
            U.require(facts['driver']['exitCode'] == 0 and observed.get('diagnosticCompleted') is True
                      and observed.get('childExited') is True,
                      'Diagnostic setup, independent observation or owned app exit failed; see retained driver report')
            if isolated:
                U.require(observed.get('nativeStorageRoundtrip', {}).get('matches') is True,
                          'The isolated keychain must support real native encryption and decryption')
        if isolated:
            facts['keychain'] = json.loads((output / 'mouse-637-keychain.json').read_text(encoding='utf-8'))
            U.require(facts['keychain'].get('ok') is True, 'Scoped keychain restoration did not complete')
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
