"""Drive three additional installed processes after the original owner proof.

The private state carries only owned fixture credentials and never enters the
archive. Every launch/relaunch waits for an external ps observation; closed B
and current-A files are measured externally before the next app is released.
"""
from __future__ import annotations
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import signal
import stat
import subprocess
import time

PHASES = ('b', 'return-a', 'restored-a')
BINDINGS = ('source', 'execution', 'package', 'installed')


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


def parse_process(raw, pid, executable):
    match = re.fullmatch(r'\s*(\d+)\s+(\d+)\s+(.+?)\s*', raw)
    need(match and int(match[1]) == pid and int(match[2]) > 0 and match[3] == str(executable), 'restore PID is not the exact installed app')
    return {'pid': pid, 'ppid': int(match[2]), 'executable': str(executable)}


def absent(pid, executable):
    result = subprocess.run(['/bin/ps', '-p', str(pid), '-o', 'pid=', '-o', 'ppid=', '-o', 'comm=', '-ww'], capture_output=True, text=True, timeout=5)
    if result.returncode == 1 and not result.stdout.strip(): return True
    need(result.returncode == 0, 'restore process observation failed')
    parse_process(result.stdout, pid, executable); return False


def run(executable, output, environment, summary, config_file):
    output, config_file, executable = Path(output), Path(config_file), Path(executable)
    config = read(config_file); state_path = config_file.with_name('workspace-restore-private.json')
    write(state_path, {'schema': 1, 'fixtureOnly': True, 'phase': 'b', 'passwordB': secrets.token_urlsafe(24)[:15],
                       'siteSecretB': secrets.token_urlsafe(24), 'cookieB': secrets.token_hex(24), 'cookieCurrent': secrets.token_hex(24)})
    old = read(output / 'account665-write.json'); vault = Path(old['directory']) / 'mouse-credentials.enc'
    need(vault.is_file() and not vault.is_symlink(), 'the existing actual A vault is required')
    data = vault.read_bytes(); write(output / 'workspace65-a-vault-before.json', {'accountId': old['accountId'], 'directory': old['directory'], 'size': len(data), 'sha256': sha(data), 'observedAt': int(time.time() * 1000)})
    env = {**environment, 'MOUSE_665_RESTORE_STATE': str(state_path)}
    log = output / 'workspace65-native.log'; seen, exits, gone = {}, {}, {}; started = time.monotonic()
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
                        raw = subprocess.check_output(['/bin/ps', '-p', str(entry['pid']), '-o', 'pid=', '-o', 'ppid=', '-o', 'comm=', '-ww'], text=True, timeout=5)
                        observed = {**parse_process(raw, entry['pid'], executable), 'phase': phase, 'source': 'ps', 'raw': raw, 'entrySha256': sha(entry_path.read_bytes()), 'observedAt': int(time.time() * 1000)}
                        write(output / (prefix + '-observed.json'), observed); seen[phase] = entry
                    end_path = output / (prefix + '-exit.json')
                    if phase in seen and phase not in gone and end_path.is_file():
                        ended = read(end_path)
                        need(ended.get('pid') == seen[phase]['pid'] and ended.get('completed') is True and type(ended.get('code')) is int and ended['code'] == 0, 'restore native phase failed to complete and exit')
                        if not absent(ended['pid'], executable): continue
                        exits[phase] = ended
                        termination = {'source': 'ps', 'phase': phase, 'pid': ended['pid'], 'executable': str(executable), 'absent': True, 'observedAt': int(time.time() * 1000)}
                        write(output / (prefix + '-termination.json'), termination); gone[phase] = termination
                        if phase in ('b', 'return-a'):
                            proof = read(output / (prefix + '.json')); directory = proof['directory'] if phase == 'b' else proof['retainedCurrentDirectory']
                            need(Path(directory).is_relative_to(Path(config['profile']) / 'mouse-guests'), 'closed continuation profile is not its own guest directory')
                            files = closed_files(directory)
                            write(output / (prefix + '-closed-files.json'), {'phase': phase, 'pid': ended['pid'], 'directory': directory, 'observedAt': int(time.time() * 1000), 'files': files})
                code = child.poll(); need(code in (None, 0), 'actual initial restore process exited with failure')
                if len(gone) == 3 and code == 0: break
                time.sleep(.05)
            else: raise RuntimeError('installed workspace restore exceeded its separate 360-second continuation budget')
            need(child.wait(timeout=5) == 0, 'restore direct child did not exit normally')
            return {'pid': child.pid, 'exitCode': child.returncode, 'flag': '--mouse-665-owner-read', 'phases': list(PHASES),
                    'observedPids': {key: value['pid'] for key, value in seen.items()}, 'elapsedMs': round((time.monotonic() - started) * 1000),
                    'log': log.name, 'logSha256': sha(log.read_bytes())}
        finally:
            for row in seen.values():
                if not absent(row['pid'], executable): os.kill(row['pid'], signal.SIGTERM)
            if child.poll() is None:
                child.terminate()
                try: child.wait(timeout=5)
                except subprocess.TimeoutExpired: child.kill(); child.wait(timeout=5)
