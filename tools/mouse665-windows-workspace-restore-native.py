"""Observe the installed Windows65 A/B/A continuation through held kernel objects.

The fixture state is private. Every relaunch waits for this external observer;
closed profiles are inventoried only after the preceding process has exited.
"""
from __future__ import annotations
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import secrets
import stat
import subprocess
import sys
import time


def load(name):
    spec = importlib.util.spec_from_file_location('windows65_restore_' + name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module


N = load('mouse665-windows-owner-native.py')
need, read, sha = N.need, N.read, lambda data: hashlib.sha256(data).hexdigest()
PHASES, BINDINGS = ('b', 'return-a', 'restored-a'), ('source', 'execution', 'package', 'installed')


def write(path, value):
    with Path(path).open('x', encoding='utf-8') as stream:
        os.chmod(path, 0o600); json.dump(value, stream, ensure_ascii=False, allow_nan=False)
        stream.write('\n'); stream.flush(); os.fsync(stream.fileno())


def ordinary(path, *, directory=False):
    path = Path(path); info = path.lstat()
    need(not path.is_symlink() and not (getattr(info, 'st_file_attributes', 0) & 0x400)
         and (stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode) and info.st_nlink == 1),
         'ordinary non-reparse owned profile path required')
    return info


def private_directory(executable, directory, summary, environment, *, protect=False):
    """Use the exact installed native ACL implementation, never chmod as proof."""
    need(sys.platform == 'win32' and os.environ.get('CI') == 'true' and type(protect) is bool,
         'actual Windows CI required for private fixture storage')
    directory = Path(directory); ordinary(directory, directory=True)
    addon = Path(executable).parent / 'resources/app.asar.unpacked/mouse-platform.node'; ordinary(addon)
    need(directory.is_absolute() and N.digest(addon) == summary['installed']['nativeAddonSha256'],
         'actual installed private-storage addon and absolute owned fixture root required')
    script = "const n=require(process.argv[1]);if(process.argv[3]==='protect')n.privateDirectory(process.argv[2],true);process.stdout.write(JSON.stringify(n.privateDirectory(process.argv[2],false)));"
    result = subprocess.run(['node', '-e', script, str(addon), str(directory), 'protect' if protect else 'verify'],
                            cwd=directory, env=environment, check=True, capture_output=True, text=True, timeout=10)
    need(len(result.stdout) <= 4096 and not result.stderr, 'private fixture ACL returned unexpected diagnostics')
    acl = N.C.strict_json(result.stdout.encode())
    need(acl.get('private') is True and acl.get('ownerTrusted') is True and acl.get('protected') is True
         and type(acl.get('links')) is int and acl['links'] == 0, 'owned protected inheritable Windows ACL required')
    return acl


def closed_files(directory):
    directory = Path(directory); need(directory.is_absolute(), 'absolute closed profile directory required')
    ordinary(directory, directory=True); result, total = [], 0
    for current, dirs, names in os.walk(directory, followlinks=False):
        for name in dirs: ordinary(Path(current) / name, directory=True)
        for name in names:
            path = Path(current) / name; info = ordinary(path); total += info.st_size
            need(len(result) < 512 and total <= 128 * 1024**2, 'bounded new fixture profile required')
            data = path.read_bytes(); after = ordinary(path)
            need(len(data) == info.st_size and (info.st_ino, info.st_mtime_ns, info.st_size) ==
                 (after.st_ino, after.st_mtime_ns, after.st_size), 'closed profile changed during its independent read')
            result.append({'relative': path.relative_to(directory).as_posix(), 'size': len(data), 'sha256': sha(data),
                           'inode': str(info.st_ino), 'mtimeNs': str(info.st_mtime_ns)})
    need({'workspace.json', 'mouse-credentials.enc'} <= {row['relative'] for row in result}
         and any(row['relative'].endswith('/Cookies') for row in result), 'actual workspace, encrypted vault and Chromium cookies required')
    return sorted(result, key=lambda row: row['relative'])


def observe_entry(output, phase, executable, summary, initial_pid=None, forbidden_pids=()):
    path = Path(output) / ('workspace65-' + phase + '-entry.json')
    if not path.exists(): return None
    row = read(path)
    need(type(row.get('schema')) is int and row['schema'] == 1 and row.get('version') == '6.0.65'
         and row.get('phase') == phase and row.get('platform') == 'win32' and row.get('arch') == 'x64'
         and row.get('fixtureOnly') is True and row.get('actualInstalled') is True and row.get('physicalUserDeviceVerified') is False
         and type(row.get('pid')) is int and row['pid'] > 0
         and row.get('executable') == str(executable) and row.get('executableSha256') == summary['installed']['executableSha256']
         and all(row.get(key) == summary[key] for key in BINDINGS), 'restore entry changed its actual source, package, platform or phase')
    need(initial_pid is None or initial_pid == row['pid'], 'restore B entry is not the actual direct child')
    need(row['pid'] not in forbidden_pids, 'restore phases reused an actual process PID')
    process = N.ProcessObject(row['pid'], executable)
    try:
        observed = {**process.observe(), 'mode': phase, 'phase': phase, 'entrySha256': N.digest(path)}
        N.process_record(observed, row['pid'], executable, creation=process.creation)
        write(Path(output) / ('workspace65-' + phase + '-observed.json'), observed)
        return row, process
    except BaseException:
        process.close(); raise


def run(executable, output, environment, summary, config_file):
    need(sys.platform == 'win32' and os.environ.get('CI') == 'true', 'actual Windows CI required for installed restore continuation')
    output, config_file, executable = Path(output), Path(config_file), Path(executable)
    config = read(config_file); state_path = config_file.with_name('workspace-restore-private.json')
    need(not state_path.is_relative_to(output), 'private restore credentials must remain outside archived output')
    private_directory(executable, config_file.parent, summary, environment)
    write(state_path, {'schema': 1, 'fixtureOnly': True, 'phase': 'b', 'passwordB': secrets.token_urlsafe(24)[:15],
                       'siteSecretB': secrets.token_urlsafe(24), 'cookieB': secrets.token_hex(24), 'cookieCurrent': secrets.token_hex(24)})
    old = read(output / 'account665-write.json'); vault = Path(old['directory']) / 'mouse-credentials.enc'
    ordinary(vault); data = vault.read_bytes()
    write(output / 'workspace65-a-vault-before.json', {'accountId': old['accountId'], 'directory': old['directory'],
          'size': len(data), 'sha256': sha(data), 'observedAt': time.time_ns() // 1000000})
    env = {**environment, 'MOUSE_665_RESTORE_STATE': str(state_path)}
    guard = N.OwnedProcessGuard(executable)
    need(guard.empty(), 'the exact installed executable still has an owned process before continuation')
    created_after = N.FILETIME_EPOCH + time.time_ns() // 100
    seen, gone, completed = {}, {}, False; started = time.monotonic(); log = output / 'workspace65-native.log'
    with log.open('x', encoding='utf-8') as stream:
        child = subprocess.Popen([str(executable), '--mouse-665-owner-read'], cwd=output, env=env, stdout=stream, stderr=subprocess.STDOUT)
        try:
            deadline = started + 360
            while time.monotonic() < deadline:
                need(child.poll() in (None, 0), 'initial restore process exited with failure')
                for index, phase in enumerate(PHASES):
                    prefix = 'workspace65-' + phase
                    need(not (output / (prefix + '-failure.json')).exists(), 'installed workspace restore failed in ' + phase)
                    if phase not in seen and (index == 0 or PHASES[index - 1] in gone):
                        value = observe_entry(output, phase, executable, summary, child.pid if index == 0 else None,
                                              {row[0]['pid'] for row in seen.values()})
                        if value:
                            seen[phase] = value
                    if phase in seen and phase not in gone:
                        entry, process = seen[phase]; actual = process.observe()
                        if not actual['terminated']: continue
                        ended = read(output / (prefix + '-exit.json'))
                        need(type(ended.get('pid')) is int and ended['pid'] == entry['pid'] and ended.get('completed') is True
                             and type(ended.get('code')) is int and ended['code'] == 0, 'restore native phase failed its actual exit')
                        N.process_record(actual, entry['pid'], executable, ended=True, creation=process.creation)
                        termination = {**actual, 'mode': phase, 'phase': phase, 'entrySha256': N.digest(output / (prefix + '-entry.json'))}
                        write(output / (prefix + '-termination.json'), termination)
                        if phase in ('b', 'return-a'):
                            proof = read(output / (prefix + '.json'))
                            directory = Path(proof['directory'] if phase == 'b' else proof['retainedCurrentDirectory'])
                            need(directory.is_relative_to(Path(config['profile']) / 'mouse-guests'), 'closed profile is outside its owned fixture guest bank')
                            files = closed_files(directory)
                            write(output / (prefix + '-closed-files.json'), {'phase': phase, 'pid': entry['pid'], 'directory': str(directory),
                                  'observedAt': time.time_ns() // 1000000, 'files': files})
                        # The next process receives no acknowledgement until this
                        # terminated process's complete closed files are measured.
                        gone[phase] = termination
                if child.poll() == 0 and len(gone) == 3 and guard.empty(): break
                time.sleep(.05)
            else: raise RuntimeError('installed restore continuation exceeded its fixed 360-second budget')
            need(child.wait(timeout=5) == 0, 'restore direct child did not exit normally'); completed = True
            return {'pid': child.pid, 'exitCode': child.returncode, 'flag': '--mouse-665-owner-read', 'phases': list(PHASES),
                    'observedPids': {key: row[0]['pid'] for key, row in seen.items()}, 'elapsedMs': round((time.monotonic() - started) * 1000),
                    'log': log.name, 'logSha256': N.digest(log)}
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
                need(not completed or stopped == 0, 'an unexpected owned process remained after restore completion')
