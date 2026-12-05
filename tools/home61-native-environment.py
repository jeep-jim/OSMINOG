#!/usr/bin/env python3
"""Bounded early-CI diagnostics; this module never accepts native tests.

Start after the runner's existing logcat clear and before its first app launch.
Only the newly created adb logcat client is stopped. Host processes are observed,
never signalled. No process environment, command line, tombstone or dump is read.
Python 3.10 compatible; no third-party dependencies.
"""
from __future__ import annotations

import copy
from datetime import datetime, timezone
import hashlib
import json
import math
import os
from pathlib import Path
import re
import selectors
import stat
import subprocess
import threading
import time


MAX_BYTES = 2 * 1024 * 1024
MAX_SECONDS = 180
MAX_SAMPLES = 100
MAX_PROCESSES = 8
MAX_CRASH_ENTRIES = 64
LOGCAT_TAGS = ('AndroidRuntime:E', 'Gecko:E', 'libc:F')
EMULATOR_NAMES = frozenset({
    'emulator', 'qemu-system-x86_64', 'qemu-system-x86_64-headless',
    'qemu-system-aarch64', 'qemu-system-aarch64-headless',
})
MEMINFO_KEYS = frozenset({'MemTotal', 'MemFree', 'MemAvailable', 'SwapTotal', 'SwapFree'})
MEMORY_EVENT_KEYS = frozenset({'low', 'high', 'max', 'oom', 'oom_kill', 'oom_group_kill'})


def _bounded_text(path, limit=32768):
    with Path(path).open('rb') as stream:
        data = stream.read(limit + 1)
    if len(data) > limit:
        raise ValueError('Telemetry input exceeds its bound')
    return data.decode('ascii', 'strict')


def _numeric_file(path, allowed, separator):
    try:
        values = {}
        for line in _bounded_text(path).splitlines():
            fields = line.replace(separator, ' ', 1).split()
            if len(fields) >= 2 and fields[0] in allowed:
                if not re.fullmatch(r'[0-9]{1,24}', fields[1]):
                    raise ValueError('Invalid numeric telemetry')
                values[fields[0]] = int(fields[1])
        return {'status': 'observed', 'values': values}
    except (OSError, ValueError, UnicodeError) as error:
        return {'status': 'unavailable', 'errorType': type(error).__name__,
                'errno': getattr(error, 'errno', None)}


def _process_stat(path):
    # /proc/PID/stat's comm may contain spaces or parentheses. It is not retained.
    raw = _bounded_text(path, 8192)
    head, end = raw.find(' ('), raw.rfind(')')
    if head < 1 or end <= head:
        raise ValueError('Invalid process stat')
    fields = raw[end + 2:].split()
    if len(fields) < 22 or not re.fullmatch(r'[A-Za-z]', fields[0]):
        raise ValueError('Incomplete process stat')
    result = {'pid': int(raw[:head]), 'birthTicks': int(fields[19]),
              'state': fields[0], 'threads': int(fields[17]), 'rssPages': int(fields[21])}
    if result['pid'] <= 0 or result['birthTicks'] < 0 or result['threads'] < 0 or result['rssPages'] < 0:
        raise ValueError('Invalid process counters')
    return result


def host_snapshot(proc_root=Path('/proc'), memory_events=Path('/sys/fs/cgroup/memory.events')):
    """Observe allowlisted executable basenames, with PID-reuse protection."""
    proc_root = Path(proc_root)
    processes, races, truncated = [], 0, False
    scan_error = None
    try:
        with os.scandir(proc_root) as entries:
            for index, entry in enumerate(entries):
                if index >= 8192:
                    truncated = True
                    break
                if not entry.name.isdecimal():
                    continue
                process = proc_root / entry.name
                try:
                    executable = Path(os.readlink(process / 'exe')).name
                    if executable not in EMULATOR_NAMES:
                        continue
                    before = _process_stat(process / 'stat')
                    after = _process_stat(process / 'stat')
                    if (before['pid'], before['birthTicks']) != (after['pid'], after['birthTicks']) \
                            or after['pid'] != int(entry.name) \
                            or Path(os.readlink(process / 'exe')).name != executable:
                        races += 1
                        continue
                    if len(processes) == MAX_PROCESSES:
                        truncated = True
                        break
                    after['executableName'] = executable
                    after['rssBytes'] = after.pop('rssPages') * os.sysconf('SC_PAGE_SIZE')
                    processes.append(after)
                except (FileNotFoundError, ProcessLookupError):
                    races += 1
                except (OSError, ValueError, UnicodeError) as error:
                    scan_error = {'type': type(error).__name__, 'errno': getattr(error, 'errno', None)}
    except OSError as error:
        scan_error = {'type': type(error).__name__, 'errno': getattr(error, 'errno', None)}
    return {'processes': sorted(processes, key=lambda row: row['pid']),
            'processRaceCount': races, 'processListTruncated': truncated, 'scanError': scan_error,
            'meminfoKiB': _numeric_file(proc_root / 'meminfo', MEMINFO_KEYS, ':'),
            'memoryEvents': _numeric_file(memory_events, MEMORY_EVENT_KEYS, ' ')}


def crash_metadata(root=Path('/tmp/android-runner')):
    """List only bounded emu-crash database metadata, without opening its files."""
    root = Path(root)
    result = {'status': 'observed', 'entries': [], 'truncated': False,
              'symlinksSkipped': 0, 'contentsRead': False}
    try:
        if root.is_symlink():
            return {**result, 'status': 'unavailable', 'errorType': 'SymlinkRoot'}
        if not root.exists():
            return {**result, 'status': 'absent'}
        pending = []
        with os.scandir(root) as databases:
            for index, database in enumerate(databases):
                if index >= 128:
                    result['truncated'] = True
                    break
                if re.fullmatch(r'emu-crash-[0-9][A-Za-z0-9._-]{0,64}\.db', database.name):
                    pending.append((Path(database.path), 0))
        while pending:
            path, depth = pending.pop(0)
            info = path.lstat()
            if stat.S_ISLNK(info.st_mode):
                result['symlinksSkipped'] += 1
                continue
            if not (stat.S_ISREG(info.st_mode) or stat.S_ISDIR(info.st_mode)):
                continue
            if len(result['entries']) == MAX_CRASH_ENTRIES:
                result['truncated'] = True
                break
            result['entries'].append({'name': path.relative_to(root).as_posix(),
                                      'size': info.st_size, 'mtimeNs': info.st_mtime_ns})
            if stat.S_ISDIR(info.st_mode):
                if depth >= 3:
                    result['truncated'] = True
                    continue
                with os.scandir(path) as children:
                    for index, child in enumerate(children):
                        if index >= MAX_CRASH_ENTRIES:
                            result['truncated'] = True
                            break
                        if re.fullmatch(r'[A-Za-z0-9._-]{1,128}', child.name):
                            pending.append((Path(child.path), depth + 1))
    except OSError as error:
        result.update(status='unavailable', errorType=type(error).__name__, errno=error.errno)
    return result


class NativeEnvironmentCapture:
    """One early, bounded logcat client plus numeric host observations.

    stop() always returns a report with explicit errors and attempts to persist
    it. The caller must preserve its original test error, persist its receipt,
    and fail an otherwise successful run if this report contains errors.
    """

    def __init__(self, output, serial='emulator-5554', *, duration_seconds=MAX_SECONDS,
                 max_bytes=MAX_BYTES, sample_interval_seconds=2.0):
        if type(serial) is not str or not re.fullmatch(r'emulator-[0-9]{1,5}', serial):
            raise ValueError('An explicit emulator serial is required')
        for value, bound in ((duration_seconds, MAX_SECONDS), (sample_interval_seconds, MAX_SECONDS)):
            if type(value) not in (int, float) or not math.isfinite(value) or not 0 < value <= bound:
                raise ValueError('Invalid diagnostic time bound')
        if type(max_bytes) is not int or not 0 < max_bytes <= MAX_BYTES:
            raise ValueError('Invalid log byte bound')
        self.output = Path(output)
        self.serial = serial
        self.duration_seconds = duration_seconds
        self.max_bytes = max_bytes
        self.sample_interval_seconds = sample_interval_seconds
        self._started = False
        self._output_created = False
        self._start = None
        self._observation_end = None
        self._started_at = None
        self._child = None
        self._thread = None
        self._thread_started = False
        self._log = None
        self._stop_event = threading.Event()
        self._lock = threading.Lock()
        self._child_lock = threading.Lock()
        self._errors = []
        self._error_overflow = 0
        self._samples = []
        self._crash_before = None
        self._crash_after = None
        self._stop_reason = None
        self._log_bytes = 0
        self._digest = hashlib.sha256()
        self._termination_requested = False
        self._kill_requested = False
        self._report = None

    def _elapsed_ms(self):
        return 0 if self._start is None else max(0, int((time.monotonic() - self._start) * 1000))

    def _error(self, stage, kind, error=None, exit_code=None):
        record = {'stage': stage, 'kind': kind, 'elapsedMs': self._elapsed_ms()}
        if error is not None:
            record.update(errorType=type(error).__name__, errno=getattr(error, 'errno', None))
        if exit_code is not None:
            record['exitCode'] = exit_code
        with self._lock:
            if len(self._errors) < 16:
                self._errors.append(record)
            else:
                self._error_overflow += 1

    def _sample(self):
        if len(self._samples) >= MAX_SAMPLES:
            return
        snapshot = host_snapshot()
        snapshot['elapsedMs'] = self._elapsed_ms()
        self._samples.append(snapshot)

    def start(self):
        if self._started:
            raise RuntimeError('Capture can be started only once')
        self._started = True
        self._start = time.monotonic()
        self._started_at = datetime.now(timezone.utc).isoformat()
        try:
            # Never overwrite an earlier diagnostic capture.
            self.output.mkdir(parents=True, exist_ok=False)
            self._output_created = True
            self._log = (self.output / 'early-runtime.log').open('xb', buffering=0)
            self._crash_before = crash_metadata()
            self._sample()
            self._child = subprocess.Popen(
                ['adb', '-s', self.serial, 'logcat', '-v', 'threadtime', '-s', *LOGCAT_TAGS],
                stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                bufsize=0, start_new_session=True,
            )
            self._thread = threading.Thread(target=self._collect, name='home61-early-diagnostics', daemon=True)
            self._thread.start()
            self._thread_started = True
        except Exception as error:
            self._stop_reason = 'start_error'
            self._error('start', 'capture_error', error)
            self._observation_end = time.monotonic()
            self._stop_child()
            for name, resource in (('pipe', self._child.stdout if self._child is not None else None),
                                   ('log', self._log)):
                if resource is not None:
                    try:
                        resource.close()
                    except Exception as close_error:
                        self._error('close_' + name, 'capture_error', close_error)
        return self

    def _stop_child(self):
        # This is the one Popen child created above, never a discovered host PID.
        with self._child_lock:
            child = self._child
            if child is None or child.poll() is not None:
                return
            try:
                self._termination_requested = True
                child.terminate()
                try:
                    child.wait(timeout=1)
                except subprocess.TimeoutExpired:
                    self._kill_requested = True
                    child.kill()
                    child.wait(timeout=1)
            except Exception as error:
                self._error('stop_child', 'owned_child_stop_error', error)

    def _collect(self):
        selector = None
        try:
            selector = selectors.DefaultSelector()
            selector.register(self._child.stdout, selectors.EVENT_READ)
            next_sample = self._start + self.sample_interval_seconds
            deadline = self._start + self.duration_seconds
            while True:
                now = time.monotonic()
                if self._stop_event.is_set():
                    self._stop_reason = 'caller_stop'
                    break
                if now >= deadline:
                    self._stop_reason = 'time_limit'
                    break
                if len(self._samples) < MAX_SAMPLES and now >= next_sample:
                    self._sample()
                    next_sample = time.monotonic() + self.sample_interval_seconds
                sample_wait = max(0, next_sample - now) if len(self._samples) < MAX_SAMPLES else deadline - now
                events = selector.select(min(0.1, max(0, deadline - now), sample_wait))
                if not events:
                    continue
                chunk = os.read(self._child.stdout.fileno(), min(65536, self.max_bytes - self._log_bytes))
                if not chunk:
                    code = self._child.poll()
                    if code is None:
                        try:
                            code = self._child.wait(timeout=0.05)
                        except subprocess.TimeoutExpired:
                            pass
                    self._stop_reason = 'unexpected_exit' if code is not None else 'unexpected_eof'
                    self._error('logcat', self._stop_reason, exit_code=code)
                    break
                written = self._log.write(chunk)
                if type(written) is not int or not 0 <= written <= len(chunk):
                    raise OSError('Invalid diagnostic write result')
                self._digest.update(chunk[:written])
                self._log_bytes += written
                if written != len(chunk):
                    raise OSError('Partial diagnostic write')
                if self._log_bytes == self.max_bytes:
                    self._stop_reason = 'byte_limit'
                    break
        except Exception as error:
            self._stop_reason = 'capture_error'
            self._error('collect', 'capture_error', error)
        finally:
            self._observation_end = time.monotonic()
            # Final metadata is collected with this bounded worker, not when a
            # much longer native suite eventually calls stop(). No dump is read.
            try:
                self._crash_after = crash_metadata()
            except Exception as error:
                self._error('crash_metadata', 'capture_error', error)
            self._stop_child()
            for name, resource in (('selector', selector),
                                   ('pipe', self._child.stdout if self._child is not None else None),
                                   ('log', self._log)):
                if resource is not None:
                    try:
                        resource.close()
                    except Exception as error:
                        self._error('close_' + name, 'capture_error', error)

    def stop(self):
        if self._report is not None:
            return copy.deepcopy(self._report)
        if not self._started:
            self._stop_reason = 'not_started'
            self._error('stop', 'not_started')
        self._stop_event.set()
        if self._thread_started:
            self._thread.join(timeout=3)
            if self._thread.is_alive():
                self._error('stop', 'collector_stop_timeout')
                self._stop_child()
                self._thread.join(timeout=0.25)
        child_code = self._child.poll() if self._child is not None else None
        capture_elapsed = 0 if self._start is None else max(0, int(
            ((self._observation_end or time.monotonic()) - self._start) * 1000))
        report = {
            'schema': 'mouse-home61-early-native-environment/v1',
            'startedAtUTC': self._started_at, 'elapsedMs': capture_elapsed,
            'serial': self.serial, 'tags': list(LOGCAT_TAGS),
            'limits': {'bytes': self.max_bytes, 'seconds': self.duration_seconds,
                       'hostSamples': MAX_SAMPLES, 'processesPerSample': MAX_PROCESSES,
                       'crashMetadataEntriesPerSnapshot': MAX_CRASH_ENTRIES},
            'stopReason': self._stop_reason,
            'intendedBoundedStop': self._stop_reason in ('time_limit', 'byte_limit'),
            'wholeRuntimeCovered': False,
            'logFile': 'early-runtime.log' if self._output_created else None,
            'logBytes': self._log_bytes, 'logSha256': self._digest.hexdigest(),
            'logcatClientPid': self._child.pid if self._child is not None else None,
            'logcatExitCode': child_code,
            'ownedClientTerminationRequested': self._termination_requested,
            'ownedClientKillRequested': self._kill_requested,
            'collectorThreadAlive': self._thread is not None and self._thread.is_alive(),
            'hostSamples': copy.deepcopy(self._samples),
            'hostSampleLimitReached': len(self._samples) == MAX_SAMPLES,
            'emulatorExitCode': None,
            'emulatorExitCodeScope': 'Host emulator is not this helper child; no exit code is inferred.',
            'memoryEventsScope': 'Observed root cgroup counters; no process-specific OOM inference.',
            'crashMetadataBefore': self._crash_before, 'crashMetadataAfter': self._crash_after,
            'errors': copy.deepcopy(self._errors), 'additionalErrorCount': self._error_overflow,
            'nativeAcceptance': False,
        }
        if self._output_created:
            try:
                with (self.output / 'capture.json').open('x') as stream:
                    stream.write(json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False) + '\n')
            except Exception as error:
                report['errors'].append({'stage': 'persist', 'kind': 'report_write_error',
                                         'errorType': type(error).__name__, 'errno': getattr(error, 'errno', None)})
        self._report = report
        return copy.deepcopy(report)
