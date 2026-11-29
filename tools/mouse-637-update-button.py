#!/usr/bin/env python3
"""Use the unchanged published645 Mac application's actual update buttons.

Only channel/package transport is an owned CI fixture. The old updater still
selects the newer version, verifies every downloaded byte and delegates to its
native installer. Public anonymous channel/download is a separate release gate.
Linux exercises automatic AppImage replacement; deb remains a separately
verified manual package-manager upgrade in mouse-637-upgrade.py.
"""
from __future__ import annotations
import argparse
import ctypes
import importlib.util
import json
import os
from pathlib import Path
import platform
import shutil
import signal
import subprocess
import sys
import time

spec = importlib.util.spec_from_file_location('mouse637_button_upgrade', Path(__file__).with_name('mouse-637-upgrade.py'))
U = importlib.util.module_from_spec(spec)
spec.loader.exec_module(U)
SOURCES = {'darwin': '457566a0c8776f9f8d745d6321fc8add4004a5a5',
           'win32': '3b6971d74985c83369549c075ff7d1d8f0c7d432',
           'linux': '926ad99ffa36e15068b713d110c127e1fa22565e'}
SOURCE = SOURCES[sys.platform]
UPDATER_BLOB = '91ab363f926774825caf8055b2d3d81bf0d51264'
MARKERS = {'darwin': 'MOUSE_647_REAL_645_TO_647_UPDATE_BUTTON_PASS',
           'win32': 'MOUSE_647_REAL_646_TO_647_UPDATE_BUTTON_PASS',
           'linux': 'MOUSE_644_REAL_643_TO_644_UPDATE_BUTTON_PASS'}
MARKER = MARKERS[sys.platform]
NATIVE_MARKER = 'MOUSE_637_UPDATE_BUTTON_NATIVE_PASS'
K = U.sibling('mouse-637-test-keychain.py')


def baseline_selection(target_platform, kind='current'):
    U.require(target_platform in SOURCES, 'Unexpected native update platform')
    U.require(kind in ('current', 'retained45'), 'Unexpected native update baseline')
    if kind == 'retained45':
        U.require(target_platform == 'win32', 'The retained45 route is Windows-only')
        return {'kind': kind, 'version': '6.0.45', 'source': SOURCES['darwin'],
                'package': U.RETAINED_WINDOWS_645,
                'prefix': 'mouse-647-retained-645-update-button',
                'marker': 'MOUSE_647_RETAINED_645_TO_647_UPDATE_BUTTON_PASS'}
    selected = U.BASELINES[target_platform]
    return {'kind': kind, 'version': U.OLD_VERSIONS[target_platform], 'source': SOURCES[target_platform],
            'package': selected['appimage'] if target_platform == 'linux' else selected,
            'prefix': 'mouse-637-update-button', 'marker': MARKERS[target_platform]}


def candidate_identity(candidate, target_platform):
    suffix = {'darwin': 'mac-arm64.dmg', 'win32': 'Windows-x64.exe', 'linux': 'Linux-x64.AppImage'}[target_platform]
    target_version = U.CURRENT_VERSIONS[target_platform]
    expected = 'Mouse-Browser-' + target_version + '-' + suffix
    U.require(candidate.name == expected, 'Native update candidate has another platform/version name')
    identity = U.package_identity(candidate)
    tag = {'darwin': 'quadro-macos-v6.0.47-arm64', 'win32': 'mouse-windows-v6.0.47-x64', 'linux': 'mouse-linux-v6.0.44-x64'}[target_platform]
    return {**identity, 'version': target_version, 'path': str(candidate),
            'url': 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/' + tag + '/' + expected}


def native(node, config, env, output):
    prefix = config['reportPrefix']
    log = output / (prefix + '.log')
    started = time.monotonic()
    with log.open('w', encoding='utf-8') as stream:
        process = subprocess.Popen([node, str(Path(__file__).with_name('mouse-637-update-button.cjs')), json.dumps(config)],
                                   cwd=output, env=env, stdout=stream, stderr=subprocess.STDOUT)
        try:
            process.wait(timeout=360)
        finally:
            if process.poll() is None:
                process.kill()
                process.wait(timeout=10)
    text = log.read_text(encoding='utf-8', errors='replace')
    print(text, flush=True)
    U.require(process.returncode == 0 and NATIVE_MARKER in text.splitlines(), 'Actual636 update-button process failed')
    report = output / (prefix + '.json')
    result = json.loads(report.read_text(encoding='utf-8'))
    U.require(result.get('ok') is True and result.get('fromVersion') == config['fromVersion']
              and result.get('baselineKind') == config['baselineKind']
              and result.get('toVersion') == U.VERSION and result.get('platform') == sys.platform,
              'Actual native update evidence has another identity')
    return {'pid': process.pid, 'exitCode': process.returncode, 'elapsedMs': round((time.monotonic() - started) * 1000),
            'log': log.name, 'logSha256': U.sha256(log), 'requiredMarkers': [NATIVE_MARKER],
            'report': report.name, 'reportSha256': U.sha256(report), 'result': result}


def same_absolute_path(actual, expected):
    if not isinstance(actual, str) or not isinstance(expected, str):
        return False
    try:
        return Path(actual).is_absolute() and Path(expected).is_absolute() and Path(actual).resolve() == Path(expected).resolve()
    except (OSError, ValueError):
        return False


def mac_update_lifecycle_verified(native, config):
    """Mac observes process disappearance, not a fabricated waitpid exit code."""
    if not isinstance(native, dict) or type(native.get('pid')) is not int or native['pid'] <= 0 \
            or type(native.get('exitCode')) is not int or native['exitCode'] != 0:
        return False
    result = native.get('result')
    if not isinstance(result, dict) or result.get('ok') is not True or result.get('platform') != 'darwin':
        return False
    old, old_exit, new = result.get('oldProcess'), result.get('oldExit'), result.get('newProcess')
    if not isinstance(old, dict) or type(old.get('pid')) is not int or old['pid'] <= 0 \
            or not same_absolute_path(old.get('executable'), config['executable']) \
            or not same_absolute_path(old.get('profile'), config['profile']) \
            or not isinstance(old_exit, dict) or type(old_exit.get('code')) is not int \
            or old_exit != {'code': 0, 'signal': None} or not isinstance(new, dict):
        return False
    process, exit_ = new.get('process'), new.get('exit')
    if new.get('ok') is not True or new.get('terminationUsed') is not False \
            or not same_absolute_path(new.get('expectedExecutable'), config['executable']) \
            or not same_absolute_path(new.get('profile'), config['profile']) \
            or not isinstance(process, dict) or type(process.get('pid')) is not int \
            or process['pid'] <= 0 or process['pid'] == old['pid'] \
            or not same_absolute_path(process.get('executable'), config['executable']) or process.get('sameUser') is not True \
            or not isinstance(process.get('identity'), dict) \
            or type(process['identity'].get('pid')) is not int or process['identity']['pid'] != process['pid'] \
            or type(process['identity'].get('uid')) is not int or process['identity']['uid'] != os.getuid() \
            or not isinstance(process['identity'].get('started'), str) or not process['identity']['started'] \
            or not isinstance(exit_, dict) or 'exitCode' not in exit_ or exit_['exitCode'] is not None \
            or exit_.get('observed') is not True or exit_.get('graceful') is not True \
            or exit_.get('terminationUsed') is not False:
        return False
    return all(isinstance(result.get(key), dict) and result[key].get('exitSaved') is True
               and result[key].get('quit') is True for key in ('oldLifecycle', 'newLifecycle'))


class MacOwnedUpdateProcesses:
    """Inspect this run's exact app bundle, independently of parent/process group.

    LaunchServices may reparent the new app. Kernel executable paths and
    same-user birth identities bind both main and Helper processes instead.
    No command arguments, environment or unrelated process data are recorded.
    """
    def __init__(self, config, root, env):
        U.require(sys.platform == 'darwin', 'Mac native cleanup requires macOS')
        self.window = U.sibling('mouse-637-update-window.py')
        self.config = self.window.configuration({**config, 'action': 'witness-quit', 'excludePid': os.getpid()}, env)
        self.root = Path(root).resolve()
        U.require(self.root.is_dir() and not Path(root).is_symlink()
                  and self.root.stat().st_uid == os.getuid(), 'Owned updater directory required')
        self.root_identity = (self.root.stat().st_dev, self.root.stat().st_ino)
        self.executable = Path(self.config['executable'])
        self.bundle = self.executable.parents[2]
        U.require(self.executable == self.bundle / 'Contents/MacOS/Mouse Browser'
                  and self.bundle.name == 'Mouse Browser.app' and self.bundle.is_relative_to(self.root),
                  'Cleanup must use the exact app inside the owned updater directory')
        self.frameworks = self.bundle / 'Contents/Frameworks'
        self.proc = ctypes.CDLL('/usr/lib/libproc.dylib')
        self.proc.proc_pidpath.argtypes = [ctypes.c_int, ctypes.c_void_p, ctypes.c_uint32]
        self.proc.proc_pidpath.restype = ctypes.c_int

    def guard(self):
        info = self.root.stat()
        U.require(not self.root.is_symlink() and info.st_uid == os.getuid()
                  and (info.st_dev, info.st_ino) == self.root_identity, 'Owned updater directory identity changed')
        profile = Path(self.config['profile'])
        sentinel = profile / self.config['ownerSentinel']['name']
        U.require(profile.is_dir() and not profile.is_symlink() and profile.stat().st_uid == os.getuid()
                  and sentinel.is_file() and not sentinel.is_symlink() and sentinel.stat().st_uid == os.getuid()
                  and U.sha256(sentinel) == self.config['ownerSentinel']['sha256'],
                  'Owned updater profile sentinel changed before process inspection')

    def belongs(self, executable):
        path = Path(executable).resolve()
        return path == self.executable or path.is_relative_to(self.frameworks)

    def snapshot(self):
        self.guard()
        result = subprocess.run(['/bin/ps', '-axo', 'pid=,uid=,lstart=,stat='], capture_output=True,
                                text=True, encoding='utf-8', check=True, timeout=5)
        U.require(len(result.stdout) <= 8 * 1024 * 1024, 'Unbounded native process inventory')
        rows = []
        for line in result.stdout.splitlines():
            fields = line.split()
            U.require(len(fields) == 8 and fields[0].isdigit() and fields[1].isdigit(), 'Malformed native process inventory')
            pid, uid = int(fields[0]), int(fields[1])
            if uid != os.getuid() or 'Z' in fields[-1]:
                continue
            buffer = ctypes.create_string_buffer(4096)
            if self.proc.proc_pidpath(pid, buffer, len(buffer)) <= 0:
                # The ps process and other short-lived children may already
                # have exited; a live uninspectable process is not absence.
                try:
                    os.kill(pid, 0)
                except ProcessLookupError:
                    continue
                raise RuntimeError('A same-user native process could not be inspected')
            executable = buffer.value.decode('utf-8')
            if not self.belongs(executable):
                continue
            U.require(pid > 1 and pid != os.getpid(), 'Refusing the updater controller process')
            rows.append({'pid': pid, 'uid': uid, 'started': ' '.join(fields[2:7]),
                         'executable': str(Path(executable).resolve())})
        return rows

    def signal(self, process, signal_):
        # Re-read kernel path, UID and birth identity immediately before each
        # targeted signal. A recycled PID or another bundle is never signalled.
        current = next((row for row in self.snapshot() if row['pid'] == process['pid']), None)
        if current != process:
            return 'identity-changed-or-exited'
        try:
            os.kill(process['pid'], signal_)
        except ProcessLookupError:
            return 'exited-before-signal'
        return 'sent'


def wait_mac_bundle_empty(processes, *, clock=time.monotonic, pause=time.sleep):
    deadline = clock() + 2
    while True:
        rows = processes.snapshot()
        if not rows:
            return True
        if clock() >= deadline:
            return False
        pause(min(.05, max(0, deadline - clock())))


def cleanup_failed_mac_update(processes, receipt, *, clock=time.monotonic, pause=time.sleep):
    """Bounded cleanup is diagnostic only; it cannot turn a failed update green.

    An installer may still be preparing a later LaunchServices relaunch. Empty
    scans after a failed/missing lifecycle never authorize keychain deletion.
    """
    receipt.update(acceptance=False, noFutureRelaunchAssumed=False, signals=[], observedEmpty=False)
    try:
        rows = processes.snapshot()
        receipt['before'] = rows
        for signal_, seconds in ((signal.SIGTERM, 2), (signal.SIGKILL, 1)):
            if not rows:
                break
            for row in rows:
                outcome = processes.signal(row, signal_)
                receipt['signals'].append({'pid': row['pid'], 'started': row['started'],
                                           'signal': signal_.name, 'outcome': outcome})
            deadline = clock() + seconds
            while True:
                rows = processes.snapshot()
                if not rows or clock() >= deadline:
                    break
                pause(min(.05, max(0, deadline - clock())))
        receipt['after'] = rows
        receipt['observedEmpty'] = not rows
    except Exception as error:
        receipt['error'] = {'type': type(error).__name__, 'message': str(error)}


def isolated_mac_native(config, env, output, root, facts, run_profile_update):
    # Chromium's persisted cookies and native storage must use one unchanged
    # encryption key throughout the real predecessor -> update -> reader chain.
    # Switching to an empty keychain after WRITE can make the updater delete
    # otherwise valid cookies that it cannot decrypt. Keep all four native
    # processes in the owned scope; restore only after their real exit proofs.
    processes = MacOwnedUpdateProcesses(config, root, env)
    U.require(not processes.snapshot(), 'Owned updater app must not be running before the keychain scope')
    report = output / 'mouse-637-keychain.json'
    facts['keychainScope'] = {'enabled': True, 'boundary': 'oldWrite -> native45 -> native47 -> newRead',
                             'oldWriteInsideScope': False, 'newReadBeforeRestore': False}
    proof = facts['keychainNativeExit'] = {'rawLifecycleVerified': False, 'profileNativeExitsVerified': False,
                                         'fourDistinctNativeProcessesVerified': False, 'ownedBundleEmpty': False,
                                         'confirmedBeforeRestore': False}
    body_error = None
    try:
        with K.OwnedTestKeychain(report) as scope:
            scope.processes_started()
            try:
                run_profile_update()
                proof['rawLifecycleVerified'] = mac_update_lifecycle_verified(facts['native'], config)
                U.require(proof['rawLifecycleVerified'], 'Both actual Mac updater lifecycles must finish before keychain restoration')
                proof['profileNativeExitsVerified'] = U.profile_native_exits_verified(facts)
                U.require(proof['profileNativeExitsVerified'], 'Both actual profile probes must exit normally before keychain restoration')
                result = facts['native']['result']
                pids = [facts['oldWrite']['result']['pid'], result['oldProcess']['pid'],
                        result['newProcess']['process']['pid'], facts['newRead']['result']['pid']]
                proof['fourDistinctNativeProcessesVerified'] = len(set(pids)) == 4
                U.require(proof['fourDistinctNativeProcessesVerified'], 'The update must use four distinct actual native processes')
                proof['ownedBundleEmpty'] = wait_mac_bundle_empty(processes)
                U.require(proof['ownedBundleEmpty'], 'Owned native updater processes remain after graceful exit')
                scope.confirm_processes_exited()
                proof['confirmedBeforeRestore'] = True
            except BaseException as error:
                body_error = error
                cleanup_failed_mac_update(processes, facts.setdefault('keychainNativeCleanup', {}))
                raise
    except BaseException as error:
        if body_error is not None and error is not body_error:
            body_error.add_note('Keychain cleanup also failed: ' + str(error))
            raise body_error from error
        raise
    finally:
        if report.is_file() and not report.is_symlink():
            facts['keychain'] = json.loads(report.read_text(encoding='utf-8'))
    U.require(facts.get('keychain', {}).get('ok') is True, 'Owned native update keychain restoration failed')


def native_update_exits_verified(facts):
    """Include the updater's two launches between the old/new profile probes."""
    if not U.profile_native_exits_verified(facts):
        return False
    native = facts.get('native')
    if sys.platform == 'darwin':
        old = native.get('result', {}).get('oldProcess', {}) if isinstance(native, dict) else {}
        proof, keychain = facts.get('keychainNativeExit', {}), facts.get('keychain', {})
        return mac_update_lifecycle_verified(native, {'executable': old.get('executable'), 'profile': old.get('profile')}) \
            and all(proof.get(key) is True for key in ('rawLifecycleVerified', 'profileNativeExitsVerified',
                    'fourDistinctNativeProcessesVerified', 'ownedBundleEmpty', 'confirmedBeforeRestore')) \
            and keychain.get('ok') is True and keychain.get('ownedProcessesExitedBeforeRestore') is True
    if not isinstance(native, dict) or type(native.get('pid')) is not int or native['pid'] <= 0 \
            or type(native.get('exitCode')) is not int or native['exitCode'] != 0:
        return False
    result = native.get('result')
    if not isinstance(result, dict) or result.get('ok') is not True:
        return False
    old, old_exit, new = result.get('oldProcess'), result.get('oldExit'), result.get('newProcess')
    if not isinstance(old, dict) or type(old.get('pid')) is not int or old['pid'] <= 0 \
            or not isinstance(old_exit, dict) or type(old_exit.get('code')) is not int \
            or old_exit != {'code': 0, 'signal': None} or not isinstance(new, dict):
        return False
    process, exit_ = new.get('process'), new.get('exit')
    if new.get('ok') is not True or new.get('terminationUsed') is not False \
            or not isinstance(process, dict) or type(process.get('pid')) is not int or process['pid'] <= 0 \
            or not isinstance(exit_, dict) or type(exit_.get('exitCode')) is not int or exit_['exitCode'] != 0 \
            or exit_.get('observed') is not True or exit_.get('graceful') is not True or exit_.get('terminationUsed') is not False:
        return False
    return all(isinstance(result.get(key), dict) and result[key].get('exitSaved') is True
               and result[key].get('quit') is True for key in ('oldLifecycle', 'newLifecycle'))


def transition(candidate, root, output, node, facts, *, baseline_kind='current'):
    selected = baseline_selection(sys.platform, baseline_kind)
    baseline, old_version, report_prefix = selected['package'], selected['version'], selected['prefix']
    facts.update(schema=1, version=U.VERSION, fromVersion=old_version, toVersion=U.VERSION,
                 baselineKind=selected['kind'],
                 platform=sys.platform, arch='arm64' if sys.platform == 'darwin' else 'x64', ok=False,
                 method='actual published636 native update buttons and actual637 profile restart',
                 physicalUserDeviceVerified=False, publicChannelDownloadVerified=False,
                 baseline={**baseline, 'url': U.baseline_url(baseline), 'source': selected['source'], 'updaterBlobSHA': UPDATER_BLOB},
                 package=U.package_identity(candidate))
    old = U.download_baseline(baseline, root)
    profile = Path.home() / 'Library/Application Support/Trader OS' if sys.platform == 'darwin' else root / 'Existing636 profile'
    # The unchanged Mac installer delegates relaunch to LaunchServices. Use
    # its real default profile, created solely by this run, because open -n is
    # not required to forward MOUSE_TEST_PROFILE from the old test process.
    U.require(not profile.exists() and not profile.is_symlink(), 'Refusing to use an existing updater profile')
    state = root / 'profile-state.json'
    target = root / ('Applications/Mouse Browser.app' if sys.platform == 'darwin' else 'Mouse installed')
    env = {**os.environ, 'CI': 'true', 'MOUSE_TEST_PROFILE': str(profile)}
    for key in ('ELECTRON_RUN_AS_NODE', 'APPIMAGE', 'APPDIR', 'GH_TOKEN', 'GITHUB_TOKEN'):
        env.pop(key, None)
    format_ = 'appimage' if sys.platform == 'linux' else None
    prefix = report_prefix + '-profile' + ('-appimage' if format_ else '')
    facts['profilePrefix'] = prefix
    if sys.platform == 'darwin':
        executable = U.mac_install(old, target, root, old_version, 'button-old')
        facts['oldInstallation'] = {'version': old_version, 'target': str(target), 'codesignVerified': True}
    elif sys.platform == 'win32':
        installer = U.sibling('mouse-windows-verify.py')
        facts['oldInstallation'] = installer.install(old, target, env, output / (report_prefix + '-old-install.log'))
        executable = target / 'Mouse Browser.exe'
    else:
        target = root / 'Mouse Browser.AppImage'
        facts['oldInstallation'] = U.appimage_replace(old, target)
        facts['packageFormat'] = 'appimage'
        facts['debInstallation'] = 'manual package-manager path independently verified by mouse-637-upgrade.json'
        executable = target
    # Own the empty profile before any native process starts, so the bundle
    # inventory can verify its sentinel even during the initial writer.
    profile.mkdir(parents=True)
    sentinel = profile / 'mouse637-update-owner.txt'
    sentinel_bytes = os.urandom(32).hex().encode('ascii')
    with sentinel.open('xb') as stream:
        stream.write(sentinel_bytes)
    sentinel.chmod(0o600)
    facts['ownerSentinel'] = {'name': sentinel.name, 'sha256': U.sha256(sentinel)}
    config = {'executable': str(executable), 'profile': str(profile), 'output': str(output), 'state': str(state),
              'version': U.VERSION, 'fromVersion': old_version, 'baselineKind': selected['kind'], 'candidate': candidate_identity(candidate, sys.platform),
              'baseline': facts['baseline'], 'ownerSentinel': facts['ownerSentinel'], 'python': sys.executable,
              'reportPrefix': report_prefix + '-native'}
    if format_:
        config['packageFormat'] = format_
    def run_profile_update():
        facts['oldWrite'] = U.probe(node, executable, profile, state, output, env, 'write', old_version, prefix, format_)
        if sys.platform == 'darwin':
            facts['keychainScope']['oldWriteInsideScope'] = True
            writer = facts['oldWrite']['result']
            U.require(writer.get('ok') is True and type(writer.get('pid')) is int and writer['pid'] > 0
                      and isinstance(writer.get('nativeExit'), dict) and type(writer['nativeExit'].get('code')) is int
                      and writer['nativeExit'] == {'code': 0, 'signal': None},
                      'Published45 writer must exit normally before the native update')
        facts['native'] = native(node, config, env, output)
        if sys.platform == 'darwin':
            facts['keychainNativeExit']['rawLifecycleVerified'] = mac_update_lifecycle_verified(facts['native'], config)
            U.require(facts['keychainNativeExit']['rawLifecycleVerified'],
                      'Both actual Mac updater lifecycles must finish before the fresh profile read')
        # The CJS driver must close the actual automatically relaunched window
        # through production lifecycle before this independent fresh-process READ.
        facts['newRead'] = U.probe(node, executable, profile, state, output, env, 'read', U.VERSION, prefix, format_)
        if sys.platform == 'darwin':
            facts['keychainScope']['newReadBeforeRestore'] = True
        before, after = facts['oldWrite']['result'], facts['newRead']['result']
        U.require(before['pid'] != after['pid'], 'Current636 update reused the writer native process')
        U.require(before['profile'] == after['profile'], 'Actual updater did not retain the real636 profile')
        U.require(sentinel.is_file() and not sentinel.is_symlink() and sentinel.read_bytes() == sentinel_bytes,
                  'Actual updater changed the owned profile sentinel')
        facts['ownerSentinel']['preserved'] = True
        facts['differentProcesses'] = True
    if sys.platform == 'darwin':
        isolated_mac_native(config, env, output, root, facts, run_profile_update)
    else:
        run_profile_update()
    if sys.platform == 'darwin':
        branding = output / 'mouse-644-branding-updated.json'
        subprocess.run(['xcrun', 'swift', str(Path(__file__).with_name('mouse-644-branding.swift')),
                        str(target), str(branding)], check=True, timeout=60)
        facts['updatedDisplayName'] = json.loads(branding.read_text(encoding='utf-8'))
        U.require(profile.is_dir() and not profile.is_symlink(), 'Owned default profile was replaced')
        shutil.rmtree(profile)
        facts['ownedDefaultProfileRemovedAfterVerification'] = not profile.exists()
    facts['ok'] = True


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('package', type=Path)
    parser.add_argument('--baseline', choices=('current', 'retained45'), default='current')
    args = parser.parse_args(argv)
    selected = baseline_selection(sys.platform, args.baseline)
    U.require(sys.platform in U.BASELINES and os.environ.get('CI') == 'true', 'Owned native CI runner required')
    U.require(platform.machine().lower() in ('arm64', 'aarch64') if sys.platform == 'darwin'
              else platform.machine().lower() in ('x86_64', 'amd64'), 'Native update architecture differs')
    if sys.platform == 'linux':
        U.require(os.getuid() > 0 and os.environ.get('DISPLAY'), 'Owned unprivileged Linux desktop required')
    candidate = args.package.resolve()
    if candidate.is_dir() and sys.platform == 'linux':
        candidate /= 'Mouse-Browser-6.0.44-Linux-x64.AppImage'
    candidate_identity(candidate, sys.platform)
    node = shutil.which('node')
    U.require(node, 'Node with built-in WebSocket is required')
    subprocess.run([node, '-e', 'if(typeof WebSocket!=="function")process.exit(1)'], check=True, timeout=10)
    output, facts = Path.cwd(), {'ok': False}
    try:
        with U.owned_upgrade_directory(facts, prefix='mouse637-button-', native_exit_check=native_update_exits_verified) as root:
            transition(candidate, root, output, node, facts, baseline_kind=args.baseline)
    except Exception as error:
        facts['ok'] = False
        facts['error'] = {'type': type(error).__name__, 'message': str(error)}
        raise
    finally:
        (output / (selected['prefix'] + '.json')).write_text(json.dumps(facts, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(selected['marker'], flush=True)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
