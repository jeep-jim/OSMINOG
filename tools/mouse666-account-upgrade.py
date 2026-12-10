#!/usr/bin/env python3
"""Actual signed-in immutable Mac65 -> exact Mac66 package replacement.

The existing updater-button gate remains independent. This fixture does not
modify either ASAR, forge account records or write a synthetic vault. All
account/vault writes go through the installed application's existing native IPC.
"""
from __future__ import annotations
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import platform
import re
import shutil
import signal
import stat
import subprocess
import tempfile
import time
import urllib.request


def load(name):
    spec = importlib.util.spec_from_file_location('signed66_' + name.replace('-', '_').replace('.', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def stop_owned_native(executable):
    """A timed-out driver cannot leave its own detached relaunch child running."""
    executable = str(executable)

    def current():
        text = subprocess.check_output(['/bin/ps', '-axo', 'pid=,uid=,comm=', '-ww'], text=True, timeout=5)
        found = []
        for line in text.splitlines():
            match = re.fullmatch(r'\s*(\d+)\s+(\d+)\s+(.+)', line)
            if match and int(match[2]) == os.getuid() and match[3] == executable:
                found.append(int(match[1]))
        return found

    initial = current()
    for termination in (signal.SIGTERM, signal.SIGKILL):
        for pid in current():
            try:
                os.kill(pid, termination)
            except ProcessLookupError:
                pass
        deadline = time.monotonic() + 5
        while current() and time.monotonic() < deadline:
            time.sleep(.1)
        if not current():
            return initial
    raise RuntimeError('Owned signed-upgrade native process did not exit; private directory retained')


KEYCHAIN_BOUNDARY = 'before actual65 registration through actual66 signed read and native exit'


def require(value, message):
    if not value:
        raise ValueError(message)


def native_exit_facts(old, new):
    """Read all four actual lifecycles before permitting keychain removal."""
    def normal(value):
        return isinstance(value, dict) and type(value.get('code')) is int and value == {'code': 0, 'signal': None}
    require(old.get('ok') is True and new.get('ok') is True
            and normal(old.get('nativeExit')) and normal(new.get('nativeExit')),
            'Both actual signed profile processes must exit normally')
    registration = old['registration']
    require(normal(registration.get('originalExit'))
            and normal(registration.get('restartExit')) and registration.get('relaunchedQuitObserved') is True,
            'Actual predecessor registration and explicit cold restart must exit')
    pids = [registration['original']['pid'], registration['relaunched']['pid'], old['process']['pid'], new['process']['pid']]
    require(all(type(pid) is int and pid > 0 for pid in pids) and len(set(pids)) == 4,
            'Four distinct installed processes must cover the signed migration')
    return {'rawLifecycleVerified': True, 'fourDistinctNativeProcessesVerified': True, 'pids': pids,
            'ownedBundleEmpty': False, 'confirmedBeforeRestore': False}


def isolated_signed_native(processes, output, facts, scenario, *, helpers=None, keychains=None, scope_factory=None):
    """Use real safeStorage with one disposable keychain across both packages.

    The existing login keychain is not unlocked or edited. A failed driver may
    still have a detached relaunch pending: cleanup scans are diagnostic only,
    and never authorize deleting the owned keychain or its private profile.
    """
    helpers = helpers or load('mouse666-update-button.py')
    keychains = keychains or load('mouse-637-test-keychain.py')
    require(not processes.snapshot(), 'Owned signed-upgrade bundle must be idle before keychain selection')
    receipt = Path(output) / 'account-upgrade-keychain.json'
    scope_facts = facts['keychainScope'] = {'enabled': True, 'boundary': KEYCHAIN_BOUNDARY,
                                          'oldWriteInsideScope': False, 'newReadBeforeRestore': False}
    body_error = None
    try:
        with (scope_factory(receipt) if scope_factory is not None else keychains.OwnedTestKeychain(receipt)) as scope:
            scope_facts['startedAt'] = int(time.time() * 1000)
            scope.processes_started()
            try:
                old, new = scenario(scope) if scope_factory is not None else scenario()
                scope_facts.update(oldWriteInsideScope=True, newReadBeforeRestore=True)
                proof = facts['keychainNativeExit'] = native_exit_facts(old, new)
                proof['ownedBundleEmpty'] = helpers.wait_mac_bundle_empty(processes)
                require(proof['ownedBundleEmpty'], 'Owned signed-upgrade app or helper outlived its native exit')
                scope.confirm_processes_exited()
                proof['confirmedBeforeRestore'] = True
                scope_facts['nativeExitedAt'] = int(time.time() * 1000)
            except BaseException as error:
                body_error = error
                helpers.cleanup_failed_mac_update(processes, facts.setdefault('keychainNativeCleanup', {}))
                raise
    except BaseException as error:
        if body_error is not None and error is not body_error:
            body_error.add_note('Owned keychain restoration also failed: ' + str(error))
            raise body_error from error
        raise
    finally:
        if receipt.is_file() and not receipt.is_symlink():
            facts['keychain'] = json.loads(receipt.read_text(encoding='utf-8'))
    require(facts.get('keychain', {}).get('ok') is True, 'Owned signed-upgrade keychain restoration failed')
    return old, new


def replace_closed_predecessor(processes, old, facts, replace, *, helpers):
    # mac_install renames the old bundle. Verify every old Helper has exited
    # while its kernel path still belongs to the exact watched bundle.
    require(helpers.wait_mac_bundle_empty(processes), 'Published65 app or helper must exit before package replacement')
    facts['predecessorExitBeforeReplacement'] = {'pid': old['process']['pid'], 'ownedBundleEmpty': True,
                                                'observedAt': int(time.time() * 1000)}
    return replace()


def prepare_startup_observer(tree, root, env):
    """Compile once before launching either package; this is not an acceptance gate.

    No compiler or self-test runs inside the installed shell's 20-second wait.
    A preparation failure is diagnostic only and cannot replace a later startup
    failure. Compiler output contains source paths, never a private descriptor.
    """
    source = Path(tree) / 'tools/mouse665-startup-observer.swift'
    executable = Path(root).resolve() / 'mouse665-startup-observer'
    result = {'status': 'unavailable', 'readOnly': True, 'diagnosticOnly': True}
    try:
        require(Path(root).resolve().is_relative_to(Path(env['RUNNER_TEMP']).resolve()), 'Owned observer build directory required')
        info = Path(root).lstat()
        require(stat.S_ISDIR(info.st_mode) and not Path(root).is_symlink() and info.st_uid == os.getuid()
                and info.st_mode & 0o077 == 0 and not executable.exists(), 'Private ordinary observer build directory required')
        require(source.is_file() and not source.is_symlink(), 'Ordinary observer source required')
        with source.open('rb') as stream:
            result['sourceSha256'] = hashlib.file_digest(stream, 'sha256').hexdigest()
        build = subprocess.run(['/usr/bin/xcrun', 'swiftc', '-O', str(source), '-o', str(executable)],
                               cwd=tree, env=env, capture_output=True, text=True, timeout=60)
        if build.returncode != 0:
            result.update(status='compile-failed', exitCode=build.returncode,
                          compilerDiagnostic=build.stderr[:16384].replace(str(tree), '<source-tree>').replace(str(root), '<owned-temp>'))
            return result
        executable.chmod(0o700)
        check = subprocess.run([str(executable), '--self-test'], cwd=tree, env=env,
                               capture_output=True, text=True, timeout=5)
        require(check.returncode == 0 and len(check.stdout.encode()) <= 64 * 1024, 'Observer self-test did not complete')
        proof = json.loads(check.stdout)
        require(proof.get('kind') == 'mouse665-startup-observer' and proof.get('status') == 'self-test-passed'
                and type(proof.get('selfTests')) is int and proof['selfTests'] >= 30, 'Observer self-test contract differs')
        info = executable.lstat()
        require(stat.S_ISREG(info.st_mode) and not executable.is_symlink() and info.st_uid == os.getuid()
                and info.st_mode & 0o077 == 0, 'Private observer binary required')
        with executable.open('rb') as stream:
            binary_sha = hashlib.file_digest(stream, 'sha256').hexdigest()
        result.update(status='prepared', executable=str(executable), sha256=binary_sha, selfTests=proof['selfTests'])
    except Exception as error:
        result.update(status='unavailable', error=type(error).__name__)
    return result


def run(args):
    upgrade, owner, reader = load('mouse666-upgrade.py'), load('mouse665-owner-native.py'), load('mouse666-account-upgrade-evidence.py')
    need, read, write, digest, identity = owner.need, owner.read, owner.write, owner.digest, owner.identity
    need((platform.system(), platform.machine()) == ('Darwin', 'arm64') and os.getuid() > 0 and os.environ.get('CI') == 'true', 'native unprivileged macOS arm64 CI required')
    package, output, tree = Path(args.package).resolve(), Path(args.output).resolve(), Path(args.source_tree).resolve()
    binding = owner.support.source_identity(args.source, args.run, args.attempt)
    execution = owner.support.source_identity(os.environ.get('GITHUB_SHA'), os.environ.get('GITHUB_RUN_ID'), os.environ.get('GITHUB_RUN_ATTEMPT'))
    source_ref = 'refs/heads/mouse/macos66-room-scroll'
    publisher_ref = 'refs/heads/mouse/publish66-macos-room-scroll'
    direct = (os.environ.get('GITHUB_REPOSITORY') == 'jeep-jim/OSMINOG' and os.environ.get('GITHUB_REF') == source_ref
              and os.environ.get('GITHUB_WORKFLOW_REF') == 'jeep-jim/OSMINOG/.github/workflows/mouse-macos-ui66.yml@' + source_ref
              and execution == binding)
    publisher = (os.environ.get('GITHUB_REPOSITORY') == 'jeep-jim/OSMINOG-Releases' and os.environ.get('GITHUB_REF') == publisher_ref
                 and os.environ.get('GITHUB_WORKFLOW_REF') == 'jeep-jim/OSMINOG-Releases/.github/workflows/publish-mouse666-macos.yml@' + publisher_ref)
    need((direct or publisher) and os.environ.get('GITHUB_EVENT_NAME') == 'push' and os.environ.get('GITHUB_ACTIONS') == 'true', 'Exact native source or publisher push required')
    need(package.name == 'Mouse-Browser-6.0.66-mac-arm64.dmg', 'exact Mac66 package name required')
    need(subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() == binding['sha'], 'source checkout must match the reviewed source')
    need(not output.exists(), 'fresh signed upgrade evidence directory required')
    output.mkdir(parents=True, mode=0o700)
    root = Path(tempfile.mkdtemp(prefix='mouse665-signed-upgrade-', dir=os.environ['RUNNER_TEMP']))
    root.chmod(0o700)
    env = {key: value for key, value in os.environ.items() if not key.endswith(('_TOKEN', '_SECRET', '_PASSWORD')) and key not in ('NODE_OPTIONS', 'ELECTRON_RUN_AS_NODE', 'APPIMAGE', 'APPDIR')}
    summary = {'schema': 1, 'version': '6.0.66', 'fixtureOnly': True, 'physicalUserDeviceVerified': False, 'passed': False,
               'actualSignedIn65Upgrade': False, 'method': 'verified package replacement; actual published65 account/vault creation and installed66 cold read; updater button tested separately',
               'source': binding, 'execution': execution, 'package': identity(package), 'sourceFileHashes': reader.source_hashes(tree), 'startedAt': int(time.time() * 1000)}
    fixture = None
    try:
        startup_observer = prepare_startup_observer(tree, root, env)
        summary['startupObserverPreparation'] = {key: value for key, value in startup_observer.items() if key != 'executable'}
        consent_support = load('mouse666-keychain-consent.py')
        consent_helper = consent_support.prepare(tree, root, env)
        summary['keychainConsentPreparation'] = consent_support.public_preparation(consent_helper)
        summary['keychainConsentPreparedAt'] = int(time.time() * 1000)
        need(consent_helper.get('status') == 'prepared', 'Owned fixture consent preparation failed; inspect its bounded original compiler/self-test diagnostics')
        baseline = upgrade.configure_baseline('6.0.65')
        summary['baseline'] = dict(baseline)
        if args.baseline_package:
            old_package = Path(args.baseline_package).resolve()
            need(old_package.is_file() and not old_package.is_symlink() and old_package.name == baseline['name'], 'published baseline cache missing')
            need(old_package.stat().st_size == baseline['size'] and digest(old_package) == baseline['sha256'], 'cached baseline differs from immutable65 bytes')
        else:
            old_package = upgrade.download_baseline(baseline, root)
        target = root / 'Applications/Mouse Browser.app'
        descriptor, state, profile = root / 'identity-private.json', root / 'upgrade-private.json', root / 'Profile'
        profile.mkdir(mode=0o700)
        with (output / 'owner-fixture.log').open('x') as stream:
            fixture = subprocess.Popen(['node', str(tree / 'tools/mouse665-owner-fixture.cjs'), str(root), str(descriptor), str(output)], cwd=tree, env=env, stdout=stream, stderr=subprocess.STDOUT)
        deadline = time.monotonic() + 20
        while not descriptor.exists() and fixture.poll() is None and time.monotonic() < deadline:
            time.sleep(.05)
        service = read(descriptor)
        need(fixture.poll() is None and service['pid'] == fixture.pid and service.get('fixtureOnly') is True, 'owned identity service did not start')

        def installed(executable):
            return {'executableSha256': digest(executable), 'asarSha256': digest(target / 'Contents/Resources/app.asar'),
                    'nativeAddonSha256': digest(target / 'Contents/Resources/app.asar.unpacked/mouse-native-menu.node')}

        def drive(mode, executable, package_fact, version, installed_fact, *, consent_scope=None, admission=None):
            config = {'executable': str(executable), 'profile': str(profile), 'output': str(output), 'state': str(state), 'descriptor': str(descriptor),
                      'mode': mode, 'version': version, 'source': binding, 'execution': execution, 'package': package_fact, 'installed': installed_fact,
                      'startupObserver': startup_observer}
            name = 'account-upgrade' + version.split('.')[-1]
            with (output / (name + '.log')).open('x') as stream:
                def invoke(pipes=None):
                    command = ['node', str(tree / 'tools/mouse666-account-upgrade.cjs'), json.dumps(config)]
                    if pipes is None:
                        return subprocess.run(command, cwd=tree, env=env, stdout=stream, stderr=subprocess.STDOUT, timeout=180)
                    try:
                        child = subprocess.Popen(command, cwd=tree, env=env, stdout=stream, stderr=subprocess.STDOUT, pass_fds=pipes.fds)
                    finally:
                        pipes.close_parent()
                    try:
                        return subprocess.CompletedProcess(command, child.wait(timeout=180))
                    except subprocess.TimeoutExpired:
                        child.kill()
                        child.wait(timeout=5)
                        raise
                if mode == 'read':
                    need(consent_scope is not None and version == '6.0.66', 'Generated fixture consent scope required for signed66-read')
                    config['keychainConsent'] = consent_scope.public_config(admission)
                    with consent_scope.material_pipe() as pipes:
                        config['keychainConsent'].update(materialFD=pipes.material_fd, packetReadFD=pipes.packet_read,
                                                        packetWriteFD=pipes.packet_write, pipeBinding=pipes.binding)
                        result = invoke(pipes)
                else:
                    need(consent_scope is None, 'Consent must never be offered to immutable65')
                    result = invoke()
            need(result.returncode == 0, name + ' installed fixture failed; inspect the retained sanitized log')
            raw = read(output / (name + '.json'))
            need(raw.get('ok') is True and raw.get('nativeExit') == {'code': 0, 'signal': None}, name + ' has no actual successful native exit')
            return raw

        executable = upgrade.mac_install(old_package, target, root, '6.0.65', 'signed65')
        summary['installed65'] = installed(executable)
        process_helpers = load('mouse666-update-button.py')
        sentinel = profile / process_helpers.U.sibling('mouse-637-update-window.py').SENTINEL
        with sentinel.open('xb') as stream:
            stream.write(os.urandom(64))
        sentinel.chmod(0o600)
        process_config = {'executable': str(executable), 'profile': str(profile),
                          'ownerSentinel': {'name': sentinel.name, 'sha256': digest(sentinel)}}
        processes = process_helpers.MacOwnedUpdateProcesses(process_config, root, {**env, 'MOUSE_TEST_PROFILE': str(profile)})

        def signed_transition(consent_scope):
            old = drive('write', executable, {key: baseline[key] for key in ('name', 'size', 'sha256')}, '6.0.65', summary['installed65'])
            need(fixture.poll() is None, 'identity fixture exited after the predecessor')
            primary = Path(old['directory']) / 'mouse-credentials.enc'
            need(primary.is_relative_to(profile), 'predecessor account directory escaped the owned profile')
            protected_before = {'size': primary.stat().st_size, 'sha256': digest(primary)}
            need(protected_before == {key: old['primaryClosed'][key] for key in ('size', 'sha256')}, 'closed predecessor vault bytes differ')
            replacement_executable = replace_closed_predecessor(processes, old, summary,
                lambda: upgrade.mac_install(package, target, root, '6.0.66', 'signed66'), helpers=process_helpers)
            need(replacement_executable == executable, 'package replacement changed the owned executable path')
            protected_after = {'size': primary.stat().st_size, 'sha256': digest(primary)}
            need(protected_after == protected_before, 'package replacement changed the closed encrypted vault')
            summary['replacement'] = {'before': protected_before, 'after': protected_after, 'accountId': old['account']['accountId'],
                                      'directory': old['directory'], 'at': int(time.time() * 1000)}
            summary['installed66'] = installed(replacement_executable)
            request = urllib.request.Request(service['controlURL'], data=b'{"deny":true}', headers={'Authorization': 'Bearer ' + service['controlToken'], 'Content-Type': 'application/json'}, method='POST')
            with urllib.request.urlopen(request, timeout=5) as response:
                need(response.status == 200 and json.loads(response.read()) == {'ok': True, 'deny': True}, 'cold signed profile denial control failed')
            summary['coldNetworkDeniedAt'] = int(time.time() * 1000)
            admission = {'mode': 'read', 'version': '6.0.66', 'predecessorExited': True,
                         'predecessorPID': old['process']['pid'],
                         'closedAt': summary['predecessorExitBeforeReplacement']['observedAt'],
                         'replacementAt': summary['replacement']['at'], 'coldNetworkDeniedAt': summary['coldNetworkDeniedAt']}
            new = drive('read', replacement_executable, summary['package'], '6.0.66', summary['installed66'],
                        consent_scope=consent_scope, admission=admission)
            return old, new

        isolated_signed_native(processes, output, summary, signed_transition, helpers=process_helpers,
                               scope_factory=lambda receipt: consent_support.OwnedFixtureKeychain(receipt, helper=consent_helper, env=env,
                                   observe_processes=processes.snapshot))
        fixture.terminate()
        need(fixture.wait(timeout=10) == 0, 'identity fixture did not close cleanly')
        fixture = None
        summary.update(passed=True, actualSignedIn65Upgrade=True, completedAt=int(time.time() * 1000))
        summary['artifacts'] = reader.inventory(output)
        write(output / 'account666-upgrade.json', summary)
        reader.verify(output, package, tree, binding, execution)
        print('MOUSE_666_SIGNED_ACCOUNT_UPGRADE_PASS', flush=True)
    except BaseException as error:
        if fixture is not None and fixture.poll() is None:
            fixture.terminate()
            try:
                fixture.wait(timeout=10)
            except subprocess.TimeoutExpired:
                fixture.kill()
                fixture.wait(timeout=5)
            fixture = None
        summary.update(passed=False, actualSignedIn65Upgrade=False, failure={'type': type(error).__name__, 'message': str(error)}, completedAt=int(time.time() * 1000))
        summary['artifacts'] = reader.inventory(output)
        write(output / 'account666-upgrade.json', summary)
        raise
    finally:
        if fixture is not None and fixture.poll() is None:
            fixture.terminate()
            try:
                fixture.wait(timeout=10)
            except subprocess.TimeoutExpired:
                fixture.kill()
                fixture.wait(timeout=5)
        # Only the accepted chain proves there can be no pending detached
        # relaunch. A failed run retains its private data in the owned runner
        # directory; neither it nor keychain material enters output/artifacts.
        if summary['passed']:
            shutil.rmtree(root)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('package')
    parser.add_argument('--output', required=True)
    parser.add_argument('--baseline-package')
    parser.add_argument('--source-tree', default=str(Path(__file__).resolve().parents[1]))
    parser.add_argument('--source', required=True)
    parser.add_argument('--run', required=True)
    parser.add_argument('--attempt', required=True)
    run(parser.parse_args())


if __name__ == '__main__':
    main()
