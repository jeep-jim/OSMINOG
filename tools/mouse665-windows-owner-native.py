#!/usr/bin/env python3
"""Run installed Windows65 owner continuity with real Win32 process lifetimes.

Every application process waits for an independent kernel-object observation.
The reader requires each same process object to signal a zero exit, including
the logout child which is not Python's direct subprocess. Credentials remain
in a private temporary descriptor and never enter the evidence inventory.
"""
from __future__ import annotations
import argparse
import ctypes
from ctypes import wintypes
from datetime import datetime, timezone
import importlib.util
import json
import ntpath
import os
from pathlib import Path, PureWindowsPath
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request


def load(name):
    spec = importlib.util.spec_from_file_location('mouse665_windows_owner_' + name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module


C = load('mouse665-windows-common.py')
need, read, write, digest, identity = C.need, C.read, C.write, C.digest, C.identity
VERSION, MODES = C.VERSION, ('write', 'read', 'guest-read')
# The original owner proof keeps its complete100-file bound; the mandatory
# workspace continuation adds20JSON, seven original PNGs and one process log.
# Its separate SystemMenu gate adds one raw JSON and20 original display PNGs.
MAX_FILES, MAX_BYTES = 149, 128 * 1024**2
PROCESS_SOURCE = 'Win32 OpenProcess/QueryFullProcessImageNameW/GetProcessTimes/WaitForSingleObject/GetExitCodeProcess'
FILETIME_EPOCH = 116444736000000000


def source_hashes(tree):
    return C.fingerprints(tree)


def inventory(output):
    paths = sorted(Path(output).iterdir())
    need(len(paths) <= MAX_FILES and all(path.is_file() and not path.is_symlink() and path.stat().st_nlink == 1 for path in paths), 'bounded ordinary complete owner inventory required')
    paths = [path for path in paths if path.name != 'owner-summary.json']
    need(sum(path.stat().st_size for path in paths) <= MAX_BYTES, 'complete owner evidence exceeded its byte bound')
    return [identity(path) for path in paths]


def same_path(actual, expected):
    return isinstance(actual, str) and PureWindowsPath(actual).is_absolute() and ntpath.normcase(ntpath.normpath(actual)) == ntpath.normcase(ntpath.normpath(str(expected)))


def process_record(value, pid, executable, *, ended=False, creation=None):
    need(type(value) is dict and value.get('source') == PROCESS_SOURCE and type(value.get('pid')) is int and value['pid'] == pid
         and same_path(value.get('imagePath'), executable) and value.get('executable') == str(executable), 'kernel process does not own the installed executable')
    created, exited = value.get('creationTime100ns'), value.get('exitTime100ns')
    need(isinstance(created, str) and re.fullmatch(r'[1-9][0-9]{15,19}', created)
         and int(created) >= FILETIME_EPOCH and (creation is None or created == creation)
         and type(value.get('waitResult')) is int and type(value.get('exitCode')) is int,
         'actual process creation identity or kernel exit result is missing')
    if ended:
        need(value['waitResult'] == 0 and value['exitCode'] == 0 and isinstance(exited, str) and exited.isdecimal()
             and int(exited) >= int(created) and value.get('terminated') is True, 'same native process object did not finish with exit zero')
    else:
        need(value['waitResult'] == 258 and value['exitCode'] == 259 and exited == '0' and value.get('terminated') is False,
             'process entry was not independently observed alive')
    return value


class ProcessObject:
    def __init__(self, pid, executable):
        need(sys.platform == 'win32' and type(pid) is int and pid > 0, 'actual Windows process object required')
        self.pid, self.executable, self.handle = pid, str(executable), None
        self.kernel = ctypes.WinDLL('kernel32', use_last_error=True)
        definitions = {
            'OpenProcess': ([wintypes.DWORD, wintypes.BOOL, wintypes.DWORD], wintypes.HANDLE),
            'CloseHandle': ([wintypes.HANDLE], wintypes.BOOL),
            'QueryFullProcessImageNameW': ([wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)], wintypes.BOOL),
            'WaitForSingleObject': ([wintypes.HANDLE, wintypes.DWORD], wintypes.DWORD),
            'GetExitCodeProcess': ([wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)], wintypes.BOOL),
            'GetProcessTimes': ([wintypes.HANDLE, *([ctypes.POINTER(wintypes.FILETIME)] * 4)], wintypes.BOOL),
            'TerminateProcess': ([wintypes.HANDLE, wintypes.UINT], wintypes.BOOL),
        }
        for name, (arguments, result) in definitions.items():
            function = getattr(self.kernel, name); function.argtypes, function.restype = arguments, result
        # Keep the same object open through its exit. PID reuse cannot satisfy it.
        self.handle = self.kernel.OpenProcess(0x1000 | 0x100000 | 0x0001, False, pid)
        need(self.handle, 'cannot open the exact installed process object')
        try:
            first = self.observe(); process_record(first, pid, executable)
            self.creation = first['creationTime100ns']
            self.live_image = first['imagePath']
            self.identity_handle = self.handle
        except BaseException:
            self.close(); raise

    def observe(self):
        # An exiting process can lose its image mapping before the object is
        # signalled. Read image identity while live and retain that exact HANDLE.
        # Never look up the PID again or use the expected path as an observation.
        bound = hasattr(self, 'identity_handle')
        need(self.handle and (not bound or self.handle == self.identity_handle), 'process handle changed or closed')
        wait = int(self.kernel.WaitForSingleObject(self.handle, 0))
        need(wait in (0, 258), 'kernel wait returned an invalid process result')
        if wait == 258:
            length, image = wintypes.DWORD(32768), ctypes.create_unicode_buffer(32768)
            if self.kernel.QueryFullProcessImageNameW(self.handle, 0, image, ctypes.byref(length)):
                path = image.value
                need(same_path(path, self.executable) and (not bound or same_path(path, self.live_image)),
                     'retained process image differs from the observed installation')
            else:
                need(bound and self.kernel.WaitForSingleObject(self.handle, 1000) == 0,
                     'cannot read the process image from a live kernel object')
                wait = 0
        if wait == 0:
            need(bound, 'process ended before an independent live image observation')
        created, exited, kernel, user = (wintypes.FILETIME() for _ in range(4))
        code = wintypes.DWORD()
        number = lambda value: str((int(value.dwHighDateTime) << 32) | int(value.dwLowDateTime))
        while True:
            need(self.kernel.GetProcessTimes(self.handle, ctypes.byref(created), ctypes.byref(exited), ctypes.byref(kernel), ctypes.byref(user))
                 and self.kernel.GetExitCodeProcess(self.handle, ctypes.byref(code)), 'cannot read actual process lifetime and exit code')
            need(not bound or number(created) == self.creation, 'retained process creation identity changed')
            if wait == 0:
                break
            # A transition between either kernel read must not combine a live
            # timestamp or STILL_ACTIVE with the termination observation.
            final = int(self.kernel.WaitForSingleObject(self.handle, 0))
            need(final in (0, 258), 'kernel wait returned an invalid process result')
            if final == 258 and code.value == 259 and number(exited) == '0':
                break
            need(bound and (final == 0 or self.kernel.WaitForSingleObject(self.handle, 1000) == 0),
                 'kernel lifetime changed without a confirmed termination')
            wait = 0
        observed = time.time_ns() // 1000000
        # Kernel timestamps retain fractions of a millisecond. Observe the
        # following clock tick if the wall sample still floors below exit.
        if wait == 0:
            path = self.live_image
            end = int(number(exited)) - FILETIME_EPOCH
            until = time.monotonic() + .1
            while observed * 10000 < end:
                need(time.monotonic() < until, 'kernel exit remains ahead of the observed clock')
                time.sleep(.001)
                observed = time.time_ns() // 1000000
        return {'source': PROCESS_SOURCE, 'pid': self.pid, 'executable': self.executable, 'imagePath': path,
                'imageObservation': 'same live process handle' if wait == 0 else 'current live image',
                'creationTime100ns': number(created), 'exitTime100ns': number(exited), 'waitResult': wait,
                'exitCode': int(code.value), 'terminated': wait == 0, 'observedAt': observed}

    def terminate(self):
        if self.handle and self.kernel.WaitForSingleObject(self.handle, 0) == 258:
            need(self.kernel.TerminateProcess(self.handle, 1), 'cannot stop this independently owned fixture process')
            need(self.kernel.WaitForSingleObject(self.handle, 5000) == 0, 'owned process did not terminate')

    def close(self):
        if self.handle:
            self.kernel.CloseHandle(self.handle); self.handle = None


class OwnedProcessGuard:
    """Find pre-entry relaunch children without trusting a PID or renderer receipt."""
    def __init__(self, executable):
        self.executable = str(executable)
        self.native = load('mouse665-windows-update-window.py').WindowsNative({
            'executable': self.executable, 'ownerScope': {'platform': 'win32', 'version': VERSION}})
        self.kernel = self.native.kernel
        self.kernel.K32EnumProcesses.argtypes = [ctypes.POINTER(wintypes.DWORD), wintypes.DWORD, ctypes.POINTER(wintypes.DWORD)]
        self.kernel.K32EnumProcesses.restype = wintypes.BOOL
        self.kernel.TerminateProcess.argtypes, self.kernel.TerminateProcess.restype = [wintypes.HANDLE, wintypes.UINT], wintypes.BOOL

    def scan(self):
        count = 4096
        while True:
            pids, used = (wintypes.DWORD * count)(), wintypes.DWORD()
            need(self.kernel.K32EnumProcesses(pids, ctypes.sizeof(pids), ctypes.byref(used)), 'cannot enumerate owned Windows processes')
            need(used.value % ctypes.sizeof(wintypes.DWORD) == 0, 'invalid native process inventory size')
            if used.value < ctypes.sizeof(pids): break
            count *= 2
            need(count <= 65536, 'Windows process inventory exceeded its fixed bound')
        held = []
        try:
            for pid in pids[:used.value // ctypes.sizeof(wintypes.DWORD)]:
                if not pid or pid == os.getpid(): continue
                handle = self.kernel.OpenProcess(0x1000 | 0x100000 | 0x0001, False, pid)
                if not handle: continue
                keep = False
                try:
                    length, name = wintypes.DWORD(32768), ctypes.create_unicode_buffer(32768)
                    if not self.kernel.QueryFullProcessImageNameW(handle, 0, name, ctypes.byref(length)): continue
                    if not self.native.existing.same_executable_path(name.value, Path(self.executable)): continue
                    if self.native._sid(handle) != self.native.user_sid: continue
                    actual = self.native._owned_identity(handle, int(pid))
                    if actual is not None:
                        held.append((handle, actual)); keep = True
                finally:
                    if not keep: self.kernel.CloseHandle(handle)
            return held
        except BaseException:
            for handle, _ in held: self.kernel.CloseHandle(handle)
            raise

    def empty(self):
        held = self.scan()
        try: return not held
        finally:
            for handle, _ in held: self.kernel.CloseHandle(handle)

    def cleanup(self, created_after):
        # An unexpected process must never turn a failed run into a PASS. This
        # is called only after direct/acknowledged processes have been stopped.
        deadline, stopped_count = time.monotonic() + 10, 0
        while True:
            held = self.scan()
            try:
                if not held: return stopped_count
                for handle, expected in held:
                    need(int(expected['identity']['creationTime100ns']) >= created_after,
                         'refusing cleanup of a process predating this owned launch')
                    actual = self.native._owned_identity(handle, expected['pid'])
                    if actual is None: continue
                    need(actual == expected, 'owned cleanup process identity changed')
                    stopped_count += 1
                    stopped = self.kernel.TerminateProcess(handle, 1)
                    need(stopped or self.kernel.WaitForSingleObject(handle, 0) == 0,
                         'cannot terminate the exact owned pre-entry process object')
                    need(self.kernel.WaitForSingleObject(handle, 5000) == 0, 'owned pre-entry process did not terminate')
            finally:
                for handle, _ in held: self.kernel.CloseHandle(handle)
            need(time.monotonic() < deadline, 'owned relaunch cleanup exceeded its fixed bound')


def closed_owner(output, profile, termination):
    """Only the runner, after kernel exit and before guest acknowledgement, reads the closed owner."""
    request_path = output / 'account665-logout-request.json'
    request = read(request_path)
    parent, owner = request.get('parentExit', {}), request.get('owner', {})
    need(termination.get('terminated') is True and termination.get('waitResult') == termination.get('exitCode') == 0
         and termination.get('mode') == 'read' and termination['pid'] == parent.get('pid') == request['process']['pid']
         and type(parent.get('code')) is int and parent['code'] == 0 and request.get('logoutRequested') is True
         and set(parent) == {'code', 'pid', 'at'}, 'closed owner requires a distinct real logout and zero kernel exit')
    profile = Path(profile)
    storage = profile / 'Partitions' / 'osminog-browser'
    need(profile.is_absolute() and Path(owner['directory']) == profile and Path(owner['sessionStoragePath']) == storage,
         'logout inventory must be rooted in the actual installed fixture profile')
    ordinary = load('mouse665-windows-workspace-restore-native.py').ordinary
    for folder in (profile, storage.parent, storage):
        ordinary(folder, directory=True)
    paths = [profile / 'workspace.json', profile / 'mouse665-owned-marker.json']
    for path in (storage / 'Cookies', storage / 'Network' / 'Cookies'):
        try:
            ordinary(path.parent, directory=True)
            ordinary(path)
        except FileNotFoundError:
            continue
        paths.append(path)
    need(len(paths) >= 3, 'closed owner Chromium cookie store missing')
    files = []
    for path in paths:
        before = ordinary(path)
        need(0 < before.st_size <= 128 * 1024**2, 'bounded nonempty owner data required')
        hashed = digest(path)
        after = ordinary(path)
        need((before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns) ==
             (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns), 'closed owner changed during read')
        files.append({'relative': str(path.relative_to(profile)), 'bytes': before.st_size, 'sha256': hashed})
    return {'requestSha256': digest(request_path), 'files': files, 'observedAt': time.time_ns() // 1000000}


def observe_entry(output, mode, executable, summary, initial_pid=None):
    file = output / ('owner-' + mode + '-entry.json')
    if not file.exists(): return None
    row = read(file)
    need(row.get('schema') == 1 and row.get('version') == VERSION and row.get('mode') == mode
         and row.get('platform') == 'win32' and row.get('arch') == 'x64' and type(row.get('pid')) is int and row['pid'] > 0
         and all(row.get(key) == summary[key] for key in ('source', 'execution', 'package', 'installed'))
         and row.get('executable') == str(executable) and row.get('executableSha256') == summary['installed']['executableSha256'], 'entry belongs to another source/package/process')
    need(initial_pid is None or row['pid'] == initial_pid, 'actual initial process PID differs from its Popen child')
    process = ProcessObject(row['pid'], executable)
    try:
        observed = {**process.observe(), 'mode': mode, 'entrySha256': digest(file)}
        process_record(observed, row['pid'], executable, creation=process.creation)
        write(output / ('owner-' + mode + '-observed.json'), observed)
        return row, process
    except BaseException:
        process.close(); raise


def drive(executable, mode, output, environment, summary):
    flag, log = '--mouse-665-owner-' + mode, output / ('owner-' + mode + '.log')
    phases, seen = ('write',) if mode == 'write' else ('read', 'guest-read'), {}
    terminated, completed = {}, False
    guard = OwnedProcessGuard(executable)
    need(guard.empty(), 'installed owner executable already has a live process before this launch')
    created_after = FILETIME_EPOCH + time.time_ns() // 100
    started = time.monotonic()
    deadline_at = time.time_ns() // 1000000 + (840000 if mode == 'write' else 240000)
    phase_environment = {**environment, 'MOUSE_665_OWNER_PHASE_DEADLINE': str(deadline_at)}
    with log.open('x', encoding='utf-8') as stream:
        child = subprocess.Popen([str(executable), flag], cwd=output, env=phase_environment, stdout=stream, stderr=subprocess.STDOUT)
        try:
            deadline = started + (840 if mode == 'write' else 240)
            while time.monotonic() < deadline:
                for phase in phases:
                    if phase not in seen and (phase != 'guest-read' or 'read' in terminated):
                        value = observe_entry(output, phase, executable, summary, child.pid if phase == mode else None)
                        if value: seen[phase] = value
                    need(not (output / ('owner-' + phase + '-failure.json')).exists(), 'installed65 helper failed in ' + phase)
                    if phase in seen and phase not in terminated:
                        entry, process = seen[phase]; actual = process.observe()
                        if actual['terminated']:
                            ended = read(output / ('owner-' + phase + '-exit.json'))
                            need(ended.get('pid') == entry['pid'] and type(ended.get('code')) is int and ended['code'] == 0
                                 and ended.get('completed') is True, 'native helper exit receipt is incomplete')
                            process_record(actual, entry['pid'], executable, ended=True, creation=process.creation)
                            terminated[phase] = {**actual, 'mode': phase, 'entrySha256': digest(output / ('owner-' + phase + '-entry.json'))}
                            if phase == 'read':
                                terminated[phase]['closedOwner'] = closed_owner(output, environment['MOUSE_TEST_PROFILE'], terminated[phase])
                            write(output / ('owner-' + phase + '-termination.json'), terminated[phase])
                need(child.poll() in (None, 0), 'installed65 initial process exited with failure')
                if child.poll() == 0 and all(phase in terminated for phase in phases) and guard.empty(): break
                time.sleep(.05)
            else: raise RuntimeError('owner/relaunch process acknowledgement exceeded its fixed deadline')
            need(child.wait(timeout=5) == 0, 'actual initial process exit differs')
            completed = True
            return {'pid': child.pid, 'exitCode': child.returncode, 'flag': flag, 'deadlineAt': deadline_at, 'log': log.name, 'logSha256': digest(log),
                    'elapsedMs': round((time.monotonic() - started) * 1000), 'phases': list(phases), 'observedPids': {key: value[0]['pid'] for key, value in seen.items()}}
        finally:
            try:
                for _, process in seen.values():
                    try: process.terminate()
                    finally: process.close()
                if child.poll() is None:
                    child.terminate()
                    try: child.wait(timeout=5)
                    except subprocess.TimeoutExpired: child.kill(); child.wait(timeout=5)
            finally:
                stopped = guard.cleanup(created_after)
                need(not completed or stopped == 0, 'an unexpected owned process remained after successful exit acknowledgements')


def control(service, name, payload):
    request = urllib.request.Request(service[name], data=json.dumps(payload).encode(),
        headers={'Authorization': 'Bearer ' + service['controlToken'], 'Content-Type': 'application/json'}, method='POST')
    with urllib.request.urlopen(request, timeout=5) as response:
        need(response.status == 200, 'owned fixture control refused'); return json.loads(response.read())


def verify(output, package, tree, binding, execution):
    output, package, tree = Path(output), Path(package), Path(tree)
    summary = read(output / 'owner-summary.json')
    need(summary.get('schema') == 1 and summary.get('version') == VERSION and summary.get('passed') is True
         and summary.get('platform') == 'win32' and summary.get('arch') == 'x64' and summary.get('actualInstalled') is True
         and summary.get('fixtureOnly') is True and summary.get('physicalUserDeviceVerified') is False
         and summary.get('source') == binding and summary.get('execution') == execution and summary.get('package') == C.candidate_identity(package), 'exact installed65 owner summary binding required')
    for value in (binding, execution): need(value == C.source_identity(value.get('sha'), value.get('runId'), value.get('attempt')), 'complete source/execution identity required')
    need(summary.get('sourceFileHashes') == source_hashes(tree) and summary.get('artifacts') == inventory(output), 'owner source or complete archived bytes differ')
    inspection = read(output / 'package-inspection.json')
    need(inspection.get('pass') is True and inspection.get('version') == VERSION and inspection.get('platform') == 'win32'
         and inspection.get('sourceFileHashes') == {name.removeprefix('desktop/'): digest(tree / name) for name in C.packaged_source_files(tree)}
         and inspection.get('generatedPagePreload') == C.generated_preload_identity(tree), 'installed ASAR/source/preload differs')
    need(inspection.get('installedAsar', {}).get('sha256') == summary['installed']['asarSha256']
         and inspection.get('nativeAddon', {}).get('sha256') == summary['installed']['nativeAddonSha256'], 'owner installed native package identity differs')
    load('mouse665-windows-owner-evidence.py').verify(output, summary)
    return summary


def run(args):
    need(sys.platform == 'win32' and platform.machine().lower() in ('amd64', 'x86_64') and os.environ.get('CI') == 'true', 'real Windows x64 CI required')
    package, output, tree, executable = (Path(value).resolve() for value in (args.package, args.output, args.source_tree, args.executable))
    binding = C.source_identity(args.source, args.run, args.attempt); execution = C.execution_identity(binding, os.environ)
    need(subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() == args.source
         and executable.name == 'Mouse Browser.exe' and executable.is_file(), 'exact65 source and installed executable required')
    need(not output.exists(), 'fresh owner evidence directory required'); output.mkdir(parents=True)
    root = Path(tempfile.mkdtemp(prefix='Mouse65-owner-', dir=os.environ['RUNNER_TEMP']))
    profile = root / 'Profile'; env = C.owned_environment(profile, tree)
    env['MOUSE_WINDOWS_TEST_DRIVER'] = str(tree / 'tools/mouse665-windows-input.py')
    summary = {'schema': 1, 'version': VERSION, 'platform': 'win32', 'arch': 'x64', 'passed': False, 'fixtureOnly': True,
        'actualInstalled': True, 'physicalUserDeviceVerified': False, 'source': binding, 'execution': execution,
        'package': C.candidate_identity(package), 'sourceFileHashes': source_hashes(tree), 'processes': {}}
    fixture, service = None, None
    try:
        inspected = C.inspect_package(executable.parent, tree, output)
        summary['installed'] = {'executableSha256': digest(executable), 'asarSha256': inspected['installedAsar']['sha256'], 'nativeAddonSha256': inspected['nativeAddon']['sha256']}
        workspace_restore = load('mouse665-windows-workspace-restore-native.py')
        workspace_restore.private_directory(executable, root, summary, env, protect=True)
        descriptor = root / 'identity-private.json'
        with (output / 'owner-fixture.log').open('x') as stream:
            fixture = subprocess.Popen(['node', str(tree / 'tools/mouse665-windows-owner-fixture.cjs'), str(root), str(descriptor), str(output)], cwd=tree, env=env, stdout=stream, stderr=subprocess.STDOUT)
        deadline = time.monotonic() + 20
        while not descriptor.exists() and fixture.poll() is None and time.monotonic() < deadline: time.sleep(.05)
        service = read(descriptor)
        need(fixture.poll() is None and service.get('pid') == fixture.pid and service.get('version') == VERSION and service.get('fixtureOnly') is True
             and re.fullmatch(r'http://127\.0\.0\.1:[1-9][0-9]{0,4}', service.get('origin', '')), 'owned actual IdentityService did not start')
        config = {'schema': 1, 'fixtureOnly': True, 'profile': str(profile), 'output': str(output), 'source': binding, 'execution': execution,
                  'package': summary['package'], 'installed': summary['installed'], 'accountFixture': service}
        config_file = root / 'owner-private.json'; write(config_file, config)
        env.update(MOUSE_665_OWNER_CONFIG=str(config_file), MOUSE_ACCOUNT_ORIGIN=service['origin'], MOUSE_ACCOUNT_PUBLIC_KEY=service['publicKey'])
        summary['processes']['write'] = drive(executable, 'write', output, env, summary)
        summary['systemMenu'] = load('mouse665-windows-system-menu-capture-evidence.py').verify_system(output, read(output / 'owner-write.json'))
        need(fixture.poll() is None and control(service, 'controlURL', {'deny': True}) == {'ok': True, 'deny': True}, 'cold network denial failed')
        summary['processes']['read'] = drive(executable, 'read', output, env, summary)
        summary['workspaceRestore'] = workspace_restore.run(executable, output, env, summary, config_file)
        need(control(service, 'finishURL', {}) == {'ok': True, 'closing': True} and fixture.wait(timeout=10) == 0, 'actual identity fixture did not close cleanly')
        fixture = None; summary['passed'] = True; summary['finishedAt'] = datetime.now(timezone.utc).isoformat(); summary['artifacts'] = inventory(output)
        write(output / 'owner-summary.json', summary); verify(output, package, tree, binding, execution)
    except BaseException as error:
        summary.update(passed=False, failure=str(error)); raise
    finally:
        if fixture is not None and fixture.poll() is None:
            try:
                if service: control(service, 'finishURL', {})
                fixture.wait(timeout=5)
            except (Exception, subprocess.TimeoutExpired): fixture.terminate(); fixture.wait(timeout=5)
        # The native drivers own every app process before acknowledging entry;
        # temporary credentials are retained on failure for runner-local cleanup.
        if summary['passed']: shutil.rmtree(root)
        else:
            # Closing the fixture writes its final status and session counts.
            summary['artifacts'] = inventory(output)
            write(output / 'owner-summary.json', summary)

    # The parent process and the independent reader require a complete line.
    # Keep the source identity separate, after verification and cleanup.
    print('MOUSE_665_WINDOWS_OWNER_BINDING', args.source, args.run, args.attempt)
    print('MOUSE_665_WINDOWS_OWNER_NATIVE_PASS', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('executable', 'package', 'source-tree', 'source', 'run', 'attempt', 'output'): parser.add_argument('--' + name, required=True)
    parser.add_argument('--verify-only', action='store_true'); args = parser.parse_args()
    if args.verify_only:
        binding = C.source_identity(args.source, args.run, args.attempt)
        verify(args.output, args.package, args.source_tree, binding, C.execution_identity(binding, os.environ))
        print('MOUSE_665_WINDOWS_OWNER_EVIDENCE_PASS')
    else: run(args)


if __name__ == '__main__': main()
