#!/usr/bin/env python3
"""Actual signed-in published Windows56 -> exact Windows65 NSIS replacement.

The immutable predecessor creates its own account and encrypted v1 vault through
its installed IPC. Independent User32 owner acceptance and the actual Update
button remain separate mandatory phases. No ASAR or account record is patched.
"""
from __future__ import annotations
import argparse
import importlib.util
import json
import os
from pathlib import Path
import platform
import secrets
import shutil
import subprocess
import sys
import tempfile
import time


def load(name):
    spec = importlib.util.spec_from_file_location('mouse665_windows_signed_' + name.replace('-', '_').replace('.', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


C = load('mouse665-windows-common.py')
need, read, write, digest = C.need, C.read, C.write, C.digest
PROCESS_SOURCE = 'Windows GetProcessTimes held handle'
OWNER_SCOPE = {'platform': 'win32', 'version': '6.0.65'}
PHASES = (('6.0.56', 'register'), ('6.0.56', 'relaunched'), ('6.0.56', 'signed-write'), ('6.0.65', 'signed-read'))


def process_name(version, label):
    need((version, label) in PHASES, 'unreviewed signed migration process phase')
    return 'account-upgrade' + version.rsplit('.', 1)[-1] + '-' + label


def observe_request(output, version, label, config, environment, bridge=None):
    """Hold the actual native object before the CDP fixture can continue."""
    name = process_name(version, label)
    file = output / (name + '-entry.json')
    if not file.exists():
        return None
    C.regular(file, 32768)
    row = read(file)
    mode = 'write' if version == '6.0.56' else 'read'
    need(type(row.get('schema')) is int and row['schema'] == 1 and row.get('mode') == mode and row.get('version') == version
         and row.get('label') == label and type(row.get('pid')) is int and 0 < row['pid'] <= 0xffffffff
         and all(row.get(key) == config[key] for key in ('executable', 'profile', 'source', 'execution', 'package', 'installed'))
         and type(row.get('requestedAt')) is int and row['requestedAt'] > 0,
         'signed migration entry belongs to another owned launch or payload')
    bridge = bridge or load('mouse665-windows-update-window.py')
    request = bridge.configuration({'action': 'identity', 'ownerScope': dict(OWNER_SCOPE), 'pid': row['pid'],
        'profile': config['profile'], 'executable': config['executable'], 'ownerSentinel': config['ownerSentinel']}, environment)
    backend = bridge.WindowsNative(request)
    try:
        process = backend.identity(row['pid'])
        need(process is not None and process.get('sameUser') is True
             and process.get('userSID') == backend.user_sid
             and bridge.same_path(process.get('executable'), config['executable']),
             'signed migration PID is not the installed executable owned by the current Windows user')
        bridge.windows_process(process)
        backend.begin_input(process)
        observed = {'source': PROCESS_SOURCE, 'ownerScope': dict(OWNER_SCOPE), 'label': label,
                    'pid': row['pid'], 'executable': config['executable'], 'profile': config['profile'],
                    'process': process, 'processIdentity': process['identity'], 'handleHeld': True,
                    'entrySha256': digest(file), 'sentinelSha256': config['ownerSentinel']['sha256'],
                    'observedAt': time.time_ns() // 1000000}
        need(not (output / (name + '-observed.json')).exists(), 'process observation must be new')
        write(output / (name + '-observed.json'), observed)
        return {'backend': backend, 'process': process, 'observed': observed}
    except BaseException:
        backend.close()
        raise


def observe_termination(output, version, label, held):
    status = held['backend'].exit_status(held['process'])
    if status is None:
        return None
    need(status.get('observed') is True and type(status.get('exitCode')) is int and status['exitCode'] == 0,
         'original signed migration kernel process did not exit successfully')
    observed = held['observed']
    value = {'source': PROCESS_SOURCE, 'ownerScope': dict(OWNER_SCOPE), 'label': label,
             'pid': observed['pid'], 'executable': observed['executable'], 'profile': observed['profile'],
             'processIdentity': observed['processIdentity'], 'entrySha256': observed['entrySha256'],
             'sentinelSha256': observed['sentinelSha256'], 'handleHeld': True, 'observed': True,
             'exitCode': 0, 'terminationUsed': False, 'observedAt': time.time_ns() // 1000000}
    write(output / (process_name(version, label) + '-termination.json'), value)
    return value


def drive(config, output, tree, environment):
    """Monitor all actual process instances while the installed driver runs."""
    owner = load('mouse665-windows-owner-native.py')
    guard = owner.OwnedProcessGuard(config['executable'])
    need(guard.empty(), 'signed migration executable already has a live owned process')
    created_after = owner.FILETIME_EPOCH + time.time_ns() // 100
    version = config['version']
    phases = [label for expected, label in PHASES if expected == version]
    seen, ended = {}, {}
    log = output / ('account-upgrade' + version.rsplit('.', 1)[-1] + '.log')
    succeeded = False
    with log.open('x', encoding='utf-8') as stream:
        child = subprocess.Popen(['node', str(tree / 'tools/mouse665-windows-account-upgrade.cjs'), json.dumps(config)],
                                 cwd=tree, env=environment, stdout=stream, stderr=subprocess.STDOUT)
        try:
            deadline = time.monotonic() + 240
            while time.monotonic() < deadline:
                for label in phases:
                    if label not in seen:
                        held = observe_request(output, version, label, config, environment)
                        if held:
                            seen[label] = held
                    if label in seen and label not in ended:
                        finished = observe_termination(output, version, label, seen[label])
                        if finished:
                            ended[label] = finished
                code = child.poll()
                need(code in (None, 0), 'signed Windows migration driver failed; inspect its sanitized log')
                if code == 0 and len(ended) == len(phases) and guard.empty():
                    break
                time.sleep(.05)
            else:
                raise RuntimeError('signed Windows migration exceeded its owned native budget')
            need(child.wait(timeout=5) == 0, 'signed migration driver returncode differs')
            marker = 'MOUSE_665_WINDOWS_SIGNED_UPGRADE_' + config['mode'].upper() + '_PASS'
            need(marker in log.read_text(encoding='utf-8').splitlines(), 'actual signed migration terminal marker missing')
            raw = read(output / ('account-upgrade' + version.rsplit('.', 1)[-1] + '.json'))
            need(raw.get('ok') is True and raw.get('nativeExit') == {'code': 0, 'signal': None},
                 'signed migration driver did not observe its successful native lifecycle')
            succeeded = True
            return raw
        finally:
            try:
                if child.poll() is None:
                    child.terminate()
                    try:
                        child.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        child.kill()
                        child.wait(timeout=5)
            finally:
                try:
                    # Includes a real app.relaunch child that failed before its
                    # entry receipt. This guard selects the exact executable and
                    # current SID, rechecks creation time on a retained HANDLE,
                    # and terminates only that same object; never a bare PID.
                    stopped = guard.cleanup(created_after)
                    need(not succeeded or stopped == 0,
                         'unexpected owned process remained after signed migration exit acknowledgements')
                finally:
                    for held in seen.values():
                        held['backend'].close()


def verify(output, package, tree, binding, execution):
    return load('mouse665-windows-account-upgrade-evidence.py').verify(output, package, tree, binding, execution)


def installed_payload(executable):
    executable = Path(executable)
    resources = executable.parent / 'resources'
    return {'executableSha256': C.identity(executable)['sha256'],
            'asarSha256': C.identity(resources / 'app.asar')['sha256'],
            'nativeAddonSha256': C.identity(resources / 'app.asar.unpacked/mouse-platform.node')['sha256']}


def record_cold_denial(output, service, *, now_ms=lambda: time.time_ns() // 1000000,
                        monotonic=time.monotonic, wait=time.sleep):
    """Wait for the observer clock to reach the server's persisted denial.

    The server writes its receipt synchronously before it acknowledges the
    only POST. Its wall clock and Python's can straddle a Windows timer tick.
    Never manufacture a timestamp, repeat the POST or start the app on timeout.
    """
    receipt = read(output / 'owner-fixture.json')
    controls = receipt.get('controls')
    need(receipt.get('schema') == 1 and receipt.get('fixtureOnly') is True
         and receipt.get('pid') == service['pid'] and receipt.get('origin') == service['origin']
         and isinstance(controls, list) and len(controls) == 1 and controls[0].get('deny') is True,
         'one durable denial by this migration service is required before launch')
    denied_at = controls[0].get('at')
    need(type(denied_at) is int and denied_at > 0, 'missing server denial time')
    deadline = monotonic() + 1.0
    while True:
        observed = now_ms()
        need(monotonic() < deadline, 'server denial is ahead of the local observation deadline')
        if observed >= denied_at:
            return observed
        wait(0.001)


def run(args):
    need(sys.platform == 'win32' and platform.machine().lower() in ('amd64', 'x86_64')
         and os.environ.get('CI') == 'true', 'actual Windows x64 CI required for signed migration')
    U, E = load('mouse665-windows-upgrade.py'), load('mouse665-windows-account-upgrade-evidence.py')
    owner = load('mouse665-windows-owner-native.py')
    package, output, tree = Path(args.package).resolve(), Path(args.output).resolve(), Path(args.source_tree).resolve()
    binding = C.source_identity(args.source, args.run, args.attempt)
    execution = C.execution_identity(binding, os.environ)
    need(subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() == args.source,
         'signed migration source checkout differs from the reviewed source')
    candidate = C.candidate_identity(package)
    need(not output.exists(), 'fresh signed Windows migration evidence directory required')
    output.mkdir(parents=True)
    root = Path(tempfile.mkdtemp(prefix='Mouse65 signed56 ', dir=os.environ['RUNNER_TEMP'])).resolve()
    profile, target = root / 'Profile', root / 'Приложения/Mouse Browser обновление65'
    environment = C.owned_environment(profile, tree)
    sentinel = profile / 'mouse637-update-owner.txt'
    sentinel.write_text(secrets.token_hex(32), encoding='ascii')
    owner_sentinel = {'name': sentinel.name, 'sha256': digest(sentinel)}
    summary = {'schema': 1, 'version': '6.0.65', 'platform': 'win32', 'arch': 'x64',
               'fixtureOnly': True, 'actualInstalled': True, 'physicalUserDeviceVerified': False, 'passed': False,
               'actualSignedIn56Upgrade': False,
               'method': 'verified NSIS replacement; actual published56 account/vault creation and installed65 cold read; updater button tested separately',
               'source': binding, 'execution': execution, 'package': candidate, 'ownerSentinel': owner_sentinel,
               'sourceFileHashes': E.source_hashes(tree), 'startedAt': time.time_ns() // 1000000}
    fixture, service = None, None
    try:
        baseline = U.configure_baseline('6.0.56')
        summary['baseline'] = dict(baseline)
        if args.baseline_package:
            old_package = Path(args.baseline_package).resolve()
            need(C.identity(old_package) == {key: baseline[key] for key in ('name', 'size', 'sha256')},
                 'cached predecessor differs from immutable published56 bytes')
        else:
            old_package = U.download_baseline(baseline, root)
        descriptor, state = root / 'identity-private.json', root / 'upgrade-private.json'
        with (output / 'owner-fixture.log').open('x', encoding='utf-8') as stream:
            fixture = subprocess.Popen(['node', str(tree / 'tools/mouse665-windows-owner-fixture.cjs'), str(root), str(descriptor), str(output)],
                                       cwd=tree, env=environment, stdout=stream, stderr=subprocess.STDOUT)
        deadline = time.monotonic() + 20
        while not descriptor.exists() and fixture.poll() is None and time.monotonic() < deadline:
            time.sleep(.05)
        service = read(descriptor)
        need(fixture.poll() is None and service.get('pid') == fixture.pid and service.get('fixtureOnly') is True
             and service.get('version') == '6.0.65', 'owned signed migration identity service did not start')

        executable = target / 'Mouse Browser.exe'

        def config(mode, version, package_fact, installed_fact):
            return {'executable': str(target / 'Mouse Browser.exe'), 'profile': str(profile), 'output': str(output),
                    'state': str(state), 'descriptor': str(descriptor), 'mode': mode, 'version': version,
                    'source': binding, 'execution': execution, 'package': package_fact, 'installed': installed_fact,
                    'ownerSentinel': owner_sentinel}

        installer = U.sibling('mouse656-windows-verify.py')
        # Both NSIS builds share the per-user uninstall key. The first install
        # can remove the retained copy even with a different /D destination.
        summary['originalInstalled'] = installed_payload(args.executable)
        summary['oldInstallation'] = installer.install(old_package, target, environment, output / 'account-upgrade56-install.log')
        summary['oldInstallation'].pop('output', None)
        summary['installed56'] = installed_payload(executable)
        old = drive(config('write', '6.0.56', {key: baseline[key] for key in ('name', 'size', 'sha256')}, summary['installed56']),
                    output, tree, environment)
        need(owner.OwnedProcessGuard(target / 'Mouse Browser.exe').empty(),
             'published56 still has a live owned process before package replacement')
        need(fixture.poll() is None, 'identity service exited after the predecessor')
        primary = Path(old['directory']) / 'mouse-credentials.enc'
        need(primary.is_relative_to(profile) and not primary.is_symlink(), 'predecessor encrypted vault escaped the owned profile')
        protected_before = {key: C.identity(primary)[key] for key in ('size', 'sha256')}
        need(protected_before == {key: old['primaryClosed'][key] for key in ('size', 'sha256')}, 'closed predecessor vault bytes differ')
        summary['newInstallation'] = installer.install(package, target, environment, output / 'account-upgrade65-install.log')
        summary['newInstallation'].pop('output', None)
        protected_after = {key: C.identity(primary)[key] for key in ('size', 'sha256')}
        need(protected_after == protected_before, 'NSIS replacement changed the closed encrypted predecessor vault')
        summary['replacement'] = {'before': protected_before, 'after': protected_after, 'accountId': old['account']['accountId'],
                                  'directory': old['directory'], 'at': time.time_ns() // 1000000}
        C.inspect_package(target, tree, output)
        summary['installed65'] = summary['installed'] = installed_payload(executable)
        need(summary['installed'] == summary['originalInstalled'],
             'signed migration installed payload differs from the original candidate installation')
        owner.control(service, 'controlURL', {'deny': True})
        summary['coldNetworkDeniedAt'] = record_cold_denial(output, service)
        drive(config('read', '6.0.65', candidate, summary['installed65']), output, tree, environment)
        owner.control(service, 'finishURL', {})
        need(fixture.wait(timeout=10) == 0, 'identity service failed its authenticated graceful finish')
        fixture = None
        need(U.owned_profile_sentinel(profile) == owner_sentinel, 'signed migration changed its process ownership sentinel')
        need(owner.OwnedProcessGuard(target / 'Mouse Browser.exe').empty(),
             'signed migration left a live owned application process')
        summary['finalInstalled'] = installed_payload(executable)
        need(summary['finalInstalled'] == summary['installed'], 'installed payload changed during signed migration')
        summary.update(passed=True, actualSignedIn56Upgrade=True, completedAt=time.time_ns() // 1000000)
        summary['artifacts'] = E.inventory(output)
        write(output / E.SUMMARY, summary)
        E.verify(output, package, tree, binding, execution)
        print('MOUSE_665_WINDOWS_ACCOUNT_UPGRADE_PASS', flush=True)
    except BaseException as error:
        summary.update(passed=False, actualSignedIn56Upgrade=False,
                       failure={'type': type(error).__name__, 'message': str(error)}, completedAt=time.time_ns() // 1000000)
        summary['artifacts'] = E.inventory(output)
        write(output / E.SUMMARY, summary)
        raise
    finally:
        if fixture is not None and fixture.poll() is None:
            try:
                if service is not None:
                    owner.control(service, 'finishURL', {})
                    fixture.wait(timeout=10)
            finally:
                if fixture.poll() is None:
                    fixture.terminate()
                    fixture.wait(timeout=10)
        # A failed relaunch may have stopped before a guarded kernel observation.
        # Retain the private directory on failure; never delete under an unknown
        # process or select another process using a recycled numeric PID.
        if summary.get('passed') is True:
            need(owner.OwnedProcessGuard(target / 'Mouse Browser.exe').empty(),
                 'cannot delete the signed migration profile while an owned process remains')
            shutil.rmtree(root)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('package', 'output', 'source-tree', 'source', 'run', 'attempt'):
        parser.add_argument('--' + name, required=True)
    parser.add_argument('--executable', required=True)
    parser.add_argument('--baseline-package')
    run(parser.parse_args())


if __name__ == '__main__':
    main()
