#!/usr/bin/env python3
"""Independent, read-only macOS CI diagnostics for an owned Settings stall.

This is not release acceptance. It never clicks, dismisses a security prompt,
changes Keychain policy, terminates an application, or dumps process memory.
One JSON argument; stdout is bounded metadata. Raw samples and window PNGs are
written only to the caller's owned output directory before application teardown.
"""
from __future__ import annotations
import concurrent.futures
import ctypes
import hashlib
import importlib.util
import json
import math
import os
from pathlib import Path
import plistlib
import re
import stat
import subprocess
import sys
import time

SECURITY_AGENT = '/System/Library/CoreServices/SecurityAgent.app/Contents/MacOS/SecurityAgent'
MAX_FILE = 16 * 1024 * 1024


def need(condition, message):
    if not condition:
        raise RuntimeError(message)


def load_native():
    filename = Path(__file__).with_name('mouse-637-update-window.py')
    spec = importlib.util.spec_from_file_location('mouse637_owned_window', filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def configuration(value, environment, native=None):
    need(isinstance(value, dict), 'Observer requires one JSON object')
    need(re.fullmatch(r'[a-z][a-z0-9-]{0,39}', value.get('phase', '')) is not None, 'Invalid diagnostic phase')
    need(value.get('rendererPid') is None or
         (type(value['rendererPid']) is int and value['rendererPid'] > 0 and value['rendererPid'] != value.get('pid')),
         'Renderer PID must differ from the main PID')
    need(value.get('expectedStarted') is None or
         (isinstance(value['expectedStarted'], str) and 5 <= len(value['expectedStarted']) <= 64),
         'Invalid expected process start identity')
    # Reuse the existing CI/profile/sentinel/executable/UID checks. The supplied
    # coordinates are validation-only; no input method is ever invoked here.
    native = native or load_native()
    checked = native.configuration({**value, 'action': 'click', 'x': 0, 'y': 0}, environment)
    output = Path(value.get('output', ''))
    need(output.is_absolute() and output.is_dir() and not output.is_symlink(), 'Owned output directory required')
    need(output.stat().st_uid == os.getuid(), 'Output directory belongs to another user')
    checked['output'] = str(output.resolve())
    return checked


def parse_process(pid, executable, text, uid):
    fields = text.split()
    if len(fields) != 8 or not fields[0].isdigit() or not fields[1].isdigit() or 'Z' in fields[-1]:
        return None
    if int(fields[0]) != uid:
        return None
    return {'pid': pid, 'parentPid': int(fields[1]), 'executable': executable,
            'identity': {'pid': pid, 'uid': uid, 'started': ' '.join(fields[2:7])}, 'sameUser': True}


def stable(first, second):
    return bool(first and second and first.get('sameUser') is True and second.get('sameUser') is True
                and first.get('executable') == second.get('executable') and first.get('identity') == second.get('identity'))


def renderer_owned(renderer, main, lookup):
    if not renderer or renderer.get('sameUser') is not True or renderer['pid'] == main['pid']:
        return False
    root = Path(main['executable']).parent.parent
    try:
        relative = Path(renderer['executable']).relative_to(root).as_posix()
    except ValueError:
        return False
    if not re.fullmatch(r'Frameworks/[^/]+ Helper \(Renderer\)\.app/Contents/MacOS/[^/]+ Helper \(Renderer\)', relative):
        return False
    parent, seen = renderer['parentPid'], {renderer['pid']}
    for _ in range(5):
        if parent == main['pid']:
            return stable(main, lookup(parent))
        if parent in seen or parent <= 1:
            return False
        seen.add(parent)
        row = lookup(parent)
        if not row or row.get('sameUser') is not True:
            return False
        parent = row['parentPid']
    return False


def scoped_windows(raw, main, lookup):
    need(isinstance(raw, list) and len(raw) <= 4096, 'Unbounded OS window inventory')
    rows = []
    for item in raw:
        pid, handle = item.get('kCGWindowOwnerPID'), item.get('kCGWindowNumber')
        if type(pid) is not int or type(handle) is not int or handle <= 0:
            continue
        if pid != main['pid'] and item.get('kCGWindowOwnerName') != 'SecurityAgent':
            continue
        process = lookup(pid)
        owned = stable(main, process)
        security = bool(process and process.get('sameUser') is True and process.get('executable') == SECURITY_AGENT)
        if not (owned or security) or item.get('kCGWindowIsOnscreen') is not True or item.get('kCGWindowAlpha', 0) <= 0:
            continue
        bounds = {key.lower(): value for key, value in item.get('kCGWindowBounds', {}).items()}
        if set(bounds) != {'x', 'y', 'width', 'height'} or not all(type(v) in (int, float) and math.isfinite(v) for v in bounds.values()):
            continue
        if not (0 < bounds['width'] <= 8192 and 0 < bounds['height'] <= 8192):
            continue
        # Window titles and other applications' metadata are intentionally not
        # retained. An exact system SecurityAgent may explain a blocked call.
        rows.append({'handle': handle, 'pid': pid, 'bounds': bounds,
                     'kind': 'owned-main' if owned else 'system-security-agent', 'process': process})
    rows.sort(key=lambda row: (row['kind'] != 'owned-main', -row['bounds']['width'] * row['bounds']['height']))
    need(len({row['handle'] for row in rows}) == len(rows), 'Ambiguous OS window handles')
    return rows[:4]


def artifact(filename, kind, **extra):
    metadata = filename.lstat()
    need(stat.S_ISREG(metadata.st_mode) and not filename.is_symlink() and 0 < metadata.st_size <= MAX_FILE,
         'Diagnostic artifact must be a bounded regular file')
    need(metadata.st_uid == os.getuid(), 'Diagnostic artifact belongs to another user')
    filename.chmod(0o600)
    data = filename.read_bytes()
    if kind == 'window-png':
        need(data[:8] == b'\x89PNG\r\n\x1a\n' and len(data) >= 24, 'OS screenshot did not produce a PNG')
        extra.update(width=int.from_bytes(data[16:20], 'big'), height=int.from_bytes(data[20:24], 'big'))
        need(0 < extra['width'] <= 16384 and 0 < extra['height'] <= 16384, 'Invalid OS screenshot size')
    return {'kind': kind, 'filename': filename.name, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(), **extra}


def command(arguments, timeout=5):
    result = subprocess.run(arguments, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            text=True, encoding='utf-8', errors='replace', timeout=timeout,
                            env={**os.environ, 'LC_ALL': 'C'})
    need(result.returncode == 0, Path(arguments[0]).name + ' failed (' + str(result.returncode) + '): ' + result.stderr[-400:])
    return result


class Observer:
    def __init__(self, config, native):
        self.config, self.native = config, native
        self.backend = native.MacNative(config)

    def process(self, pid):
        buffer = ctypes.create_string_buffer(4096)
        if self.backend.proc.proc_pidpath(pid, buffer, len(buffer)) <= 0:
            return None
        result = self.native.run_command(['/bin/ps', '-p', str(pid), '-o', 'uid=', '-o', 'ppid=', '-o', 'lstart=', '-o', 'stat='], allow_failure=True)
        return parse_process(pid, buffer.value.decode('utf-8'), result.stdout, os.getuid())

    def windows(self):
        b = self.backend
        array = b.cg.CGWindowListCopyWindowInfo(1 | 16, 0)
        need(array, 'Cannot enumerate on-screen OS windows')
        data = None
        try:
            data = b.cf.CFPropertyListCreateData(None, array, 100, 0, None)
            need(data, 'Cannot serialize OS window metadata')
            size = b.cf.CFDataGetLength(data)
            need(0 < size <= 4 * 1024 * 1024, 'OS window metadata exceeded limit')
            return plistlib.loads(ctypes.string_at(b.cf.CFDataGetBytePtr(data), size))
        finally:
            if data:
                b.cf.CFRelease(data)
            b.cf.CFRelease(array)

    def collect(self, process, kind, window=None):
        need(stable(process, self.process(process['pid'])), 'Observed PID changed before capture')
        phase, output = self.config['phase'], Path(self.config['output'])
        if kind == 'sample':
            role = 'main' if process['pid'] == self.config['pid'] else 'renderer'
            filename = output / (phase + '-' + role + '.sample.txt')
            args = ['/usr/bin/sample', str(process['pid']), '1', '10', '-file', str(filename)]
        else:
            need(window and window['pid'] == process['pid'], 'Window is not owned by the sampled process')
            filename = output / (phase + '-window-' + str(window['handle']) + '.png')
            args = ['/usr/sbin/screencapture', '-x', '-o', '-l', str(window['handle']), str(filename)]
        need(not filename.exists() and not filename.is_symlink(), 'Diagnostic output already exists')
        command(args)
        need(stable(process, self.process(process['pid'])), 'Observed PID changed during capture')
        if window:
            candidates = scoped_windows(self.windows(), self.main, self.process)
            need(any(row['handle'] == window['handle'] and row['pid'] == process['pid'] and row['bounds'] == window['bounds'] for row in candidates),
                 'OS window changed during capture')
        return artifact(filename, 'process-sample' if kind == 'sample' else 'window-png', pid=process['pid'],
                        **({'windowId': window['handle']} if window else {}))

    def run(self):
        started = time.monotonic()
        facts = {'schema': 1, 'diagnosticOnly': True, 'releaseAcceptance': False, 'ok': False,
                 'phase': self.config['phase'], 'files': [], 'windows': [], 'errors': []}
        self.main = self.process(self.config['pid'])
        need(self.main and self.native.same_path(self.main['executable'], self.config['executable']), 'Main PID is not the exact owned executable')
        if self.config.get('expectedStarted'):
            need(self.main['identity']['started'] == self.config['expectedStarted'], 'Main process start identity changed')
        facts['main'] = self.main
        renderer = None
        if self.config.get('rendererPid'):
            renderer = self.process(self.config['rendererPid'])
            need(renderer_owned(renderer, self.main, self.process), 'Renderer is not an owned descendant of the exact main process')
            facts['renderer'] = renderer
        facts['windows'] = scoped_windows(self.windows(), self.main, self.process)
        jobs = [(self.main, 'sample', None)]
        if renderer:
            jobs.append((renderer, 'sample', None))
        jobs.extend((row['process'], 'window', row) for row in facts['windows'])
        # All independent OS observers start together. The application is still
        # live; no inspector, event loop, renderer IPC or application API needed.
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
            pending = [(job, pool.submit(self.collect, *job)) for job in jobs]
            for job, future in pending:
                try:
                    facts['files'].append(future.result())
                except Exception as error:
                    facts['errors'].append({'kind': job[1], 'pid': job[0]['pid'], 'error': str(error)[:800]})
        facts['mainIdentityStable'] = stable(self.main, self.process(self.main['pid']))
        facts['ok'] = not facts['errors'] and facts['mainIdentityStable'] and any(row['kind'] == 'window-png' for row in facts['files'])
        facts['elapsedMs'] = round((time.monotonic() - started) * 1000)
        return facts


def main():
    started = time.monotonic()
    try:
        need(sys.platform == 'darwin', 'OS observer requires macOS')
        native = load_native()
        value = json.loads(sys.argv[1])
        config = configuration(value, os.environ, native)
        facts = Observer(config, native).run()
    except Exception as error:
        facts = {'schema': 1, 'diagnosticOnly': True, 'releaseAcceptance': False, 'ok': False,
                 'errors': [{'error': str(error)[:800]}], 'elapsedMs': round((time.monotonic() - started) * 1000)}
    print(json.dumps(facts, ensure_ascii=True))


if __name__ == '__main__':
    main()
