"""Drive three additional installed processes after the original owner proof.

The private state carries only owned fixture credentials and never enters the
archive. Every launch/relaunch waits for an external ps observation; closed B
and current-A files are measured externally before the next app is released.
"""
from __future__ import annotations
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import secrets
import signal
import stat
import subprocess
import time

PHASES = ('b', 'return-a', 'restored-a')
BINDINGS = ('source', 'execution', 'package', 'installed')
_process_spec = importlib.util.spec_from_file_location('mouse665_restore_process_observation', Path(__file__).with_name('mouse665-process-observation.py'))
process_observation = importlib.util.module_from_spec(_process_spec)
_process_spec.loader.exec_module(process_observation)


def need(value, message):
    if not value: raise ValueError(message)


def sha(data): return hashlib.sha256(data).hexdigest()


def read(path):
    path = Path(path); info = path.lstat()
    need(stat.S_ISREG(info.st_mode) and not path.is_symlink() and 0 < info.st_size <= 8 * 1024**2, 'ordinary bounded restore receipt required')
    return json.loads(path.read_text(encoding='utf-8'))


def write(path, value):
    with Path(path).open('x', encoding='utf-8') as stream:
        os.chmod(path, 0o600); json.dump(value, stream); stream.write('\n'); stream.flush(); os.fsync(stream.fileno())


def closed_files(directory):
    directory = Path(directory); root = directory.lstat()
    need(directory.is_absolute() and stat.S_ISDIR(root.st_mode) and not directory.is_symlink() and root.st_uid == os.getuid(), 'owned closed profile directory required')
    result, total = [], 0
    for current, dirs, names in os.walk(directory, followlinks=False):
        for name in dirs:
            path = Path(current) / name; info = path.lstat()
            need(stat.S_ISDIR(info.st_mode) and not path.is_symlink() and info.st_uid == os.getuid(), 'closed profile contains an unsafe directory')
        for name in names:
            path = Path(current) / name; info = path.lstat()
            need(stat.S_ISREG(info.st_mode) and not path.is_symlink() and info.st_uid == os.getuid() and info.st_nlink == 1, 'closed profile contains an unsafe file')
            total += info.st_size
            need(len(result) < 512 and total <= 128 * 1024**2, 'bounded new fixture profile required')
            data = path.read_bytes(); need(len(data) == info.st_size, 'closed profile changed while read')
            result.append({'relative': path.relative_to(directory).as_posix(), 'size': len(data), 'sha256': sha(data), 'inode': str(info.st_ino), 'mtimeNs': str(info.st_mtime_ns)})
    need({'workspace.json', 'mouse-credentials.enc'} <= {row['relative'] for row in result}
         and any(row['relative'].endswith('/Cookies') for row in result), 'closed profile must contain real workspace, cookie DB and encrypted vault')
    return sorted(result, key=lambda row: row['relative'])


def run(executable, output, environment, summary, config_file):
    output, config_file, executable = Path(output), Path(config_file), Path(executable)
    config = read(config_file); state_path = config_file.with_name('workspace-restore-private.json')
    write(state_path, {'schema': 1, 'fixtureOnly': True, 'phase': 'b', 'passwordB': secrets.token_urlsafe(24)[:15],
                       'siteSecretB': secrets.token_urlsafe(24), 'cookieB': secrets.token_hex(24), 'cookieCurrent': secrets.token_hex(24)})
    old = read(output / 'account665-write.json'); vault = Path(old['directory']) / 'mouse-credentials.enc'
    need(vault.is_file() and not vault.is_symlink(), 'the existing actual A vault is required')
    data = vault.read_bytes(); write(output / 'workspace65-a-vault-before.json', {'accountId': old['accountId'], 'directory': old['directory'], 'size': len(data), 'sha256': sha(data), 'observedAt': int(time.time() * 1000)})
    env = {**environment, 'MOUSE_665_RESTORE_STATE': str(state_path)}
    log = output / 'workspace65-native.log'; seen, observations, exits, gone, terminations = {}, {}, {}, {}, {}; started = time.monotonic()
    with log.open('x', encoding='utf-8') as stream:
        child = subprocess.Popen([str(executable), '--mouse-665-owner-read'], cwd=output, env=env, stdout=stream, stderr=subprocess.STDOUT)
        try:
            deadline = started + 360
            while time.monotonic() < deadline:
                code = child.poll(); need(code in (None, 0), 'actual initial restore process exited with failure')
                for index, phase in enumerate(PHASES):
                    prefix = 'workspace65-' + phase
                    need(not (output / (prefix + '-failure.json')).exists(), 'installed workspace restore failed in ' + phase)
                    entry_path = output / (prefix + '-entry.json')
                    if phase not in seen and entry_path.is_file() and (index == 0 or PHASES[index - 1] in gone):
                        entry = read(entry_path)
                        need(entry.get('phase') == phase and entry.get('schema') == 1 and entry.get('version') == '6.0.65'
                             and type(entry.get('pid')) is int and entry['pid'] > 0 and entry.get('executable') == str(executable)
                             and entry.get('executableSha256') == summary['installed']['executableSha256']
                             and all(entry.get(key) == summary[key] for key in BINDINGS), 'restore process entry changed source, package or phase')
                        if index == 0: need(entry['pid'] == child.pid, 'restore B entry is not the actual child')
                        need(entry['pid'] not in {row['pid'] for row in seen.values()}, 'restore phases require distinct native processes')
                        observed_file = output / (prefix + '-observed.json')
                        observed = process_observation.acknowledge(observed_file, pid=entry['pid'], executable=executable,
                            entry_sha256=sha(entry_path.read_bytes()), label={'phase': phase})
                        seen[phase] = entry; observations[phase] = (observed, sha(observed_file.read_bytes()))
                    end_path = output / (prefix + '-exit.json')
                    if phase in seen and phase not in gone and end_path.is_file():
                        ended = read(end_path)
                        need(ended.get('pid') == seen[phase]['pid'] and ended.get('completed') is True and type(ended.get('code')) is int and ended['code'] == 0, 'restore native phase failed to complete and exit')
                        if phase not in terminations:
                            observed, observed_hash = observations[phase]
                            terminations[phase] = process_observation.Termination(output / (prefix + '-termination.json'),
                                observed, observed_hash, label={'phase': phase})
                        if not terminations[phase].poll(): continue
                        exits[phase] = ended
                        gone[phase] = terminations[phase].value
                        if phase in ('b', 'return-a'):
                            proof = read(output / (prefix + '.json')); directory = proof['directory'] if phase == 'b' else proof['retainedCurrentDirectory']
                            need(Path(directory).is_relative_to(Path(config['profile']) / 'mouse-guests'), 'closed continuation profile is not its own guest directory')
                            files = closed_files(directory)
                            write(output / (prefix + '-closed-files.json'), {'phase': phase, 'pid': ended['pid'], 'directory': directory, 'observedAt': int(time.time() * 1000), 'files': files})
                code = child.poll(); need(code in (None, 0), 'actual initial restore process exited with failure')
                if len(gone) == 3 and code == 0: break
                time.sleep(.05)
            else:
                for observer in terminations.values():
                    if not observer.value['absent']:
                        observer.fail('installed workspace restore exceeded its separate 360-second continuation budget')
                raise RuntimeError('installed workspace restore exceeded its separate 360-second continuation budget')
            need(child.wait(timeout=5) == 0, 'restore direct child did not exit normally')
            return {'pid': child.pid, 'exitCode': child.returncode, 'flag': '--mouse-665-owner-read', 'phases': list(PHASES),
                    'observedPids': {key: value['pid'] for key, value in seen.items()}, 'elapsedMs': round((time.monotonic() - started) * 1000),
                    'log': log.name, 'logSha256': sha(log.read_bytes())}
        finally:
            signalled_child = False
            for phase, row in seen.items():
                if phase in gone or (row['pid'] == child.pid and child.poll() is not None): continue
                if phase not in terminations:
                    observed, observed_hash = observations[phase]
                    terminations[phase] = process_observation.Termination(output / ('workspace65-' + phase + '-termination.json'),
                        observed, observed_hash, label={'phase': phase})
                signalled = terminations[phase].cleanup()
                signalled_child = signalled_child or (signalled and row['pid'] == child.pid)
            if signalled_child and child.poll() is None:
                try: child.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    if terminations['b'].cleanup(signal.SIGKILL): child.wait(timeout=5)
