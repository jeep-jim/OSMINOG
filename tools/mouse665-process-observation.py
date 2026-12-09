"""Bounded Darwin ps evidence for an already observed installed process.

Apple adv_cmds ps prints <defunct> for SZOMB and (p_comm) when argument
inspection fails. Neither means absence. lstart is the kernel start time at
whole-second resolution, matching the existing updater's identity scope; this
does not claim microsecond PID-reuse detection. No application behavior changes.
"""
from __future__ import annotations
import copy
from datetime import datetime
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import tempfile
import time

MAX_OUTPUT = 4096
MAX_POLLS = 7200  # Existing restore loop: at most 360s / 50ms.
FORMAT = {'fields': ['pid', 'ppid', 'uid', 'lstart', 'stat', 'comm'], 'LC_ALL': 'C', 'TZ': 'UTC', 'wide': True}


def need(value, message):
    if not value:
        raise ValueError('Process observation: ' + message)


def command(pid):
    need(type(pid) is int and pid > 0, 'positive owned PID required')
    return ['/bin/ps', '-p', str(pid), '-o', 'pid=', '-o', 'ppid=', '-o', 'uid=',
            '-o', 'lstart=', '-o', 'stat=', '-o', 'comm=', '-ww']


def probe(pid):
    row = {'command': command(pid), 'startedAt': int(time.time() * 1000)}
    try:
        result = subprocess.run(row['command'], capture_output=True, text=True, encoding='utf-8',
                                env={**os.environ, 'LC_ALL': 'C', 'TZ': 'UTC'}, timeout=5)
        row.update(returncode=result.returncode, stdout=result.stdout, stderr=result.stderr)
    except (OSError, subprocess.SubprocessError, UnicodeError) as error:
        row.update(returncode=None, stdout=getattr(error, 'stdout', '') or '',
                   stderr=getattr(error, 'stderr', '') or '', error=type(error).__name__)
    row['observedAt'] = int(time.time() * 1000)
    for name in ('stdout', 'stderr'):
        value = row[name]
        if isinstance(value, bytes): value = value.decode('utf-8', errors='replace')
        row[name] = value[:MAX_OUTPUT]
        if len(value) > MAX_OUTPUT: row[name + 'Length'] = len(value)
    return row


def parse(row, pid):
    need(type(pid) is int and pid > 0, 'positive owned PID required')
    need(isinstance(row, dict) and set(row) == {'command', 'startedAt', 'observedAt', 'returncode', 'stdout', 'stderr'}
         and row['command'] == command(pid),
         'failed, truncated or malformed ps probe')
    need(all(type(row.get(key)) is int for key in ('startedAt', 'observedAt', 'returncode'))
         and 0 <= row['startedAt'] <= row['observedAt']
         and all(isinstance(row.get(key), str) and len(row[key]) <= MAX_OUTPUT for key in ('stdout', 'stderr'))
         and row['stderr'] == '', 'ps timestamps, output or error status differ')
    if row['returncode'] == 1 and not row['stdout'].strip(): return None
    need(row['returncode'] == 0, 'ps did not return an observation or actual absence')
    match = re.fullmatch(r'\s*(\d+)\s+(\d+)\s+(\d+)\s+'
                         r'([A-Z][a-z]{2}\s+[A-Z][a-z]{2}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}\s+\d{4})\s+'
                         r'([RUSITHZ?][<>AELNSsVWX+]{0,15})\s+([^\r\n]+)\n?', row['stdout'])
    need(match and int(match[1]) == pid and int(match[2]) > 0, 'malformed ps row or different PID')
    birth = ' '.join(match[4].split())
    try:
        weekday, month, day, clock, year = birth.split()
        started = datetime(int(year), ('Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec').index(month) + 1,
                           int(day), *map(int, clock.split(':')))
    except (ValueError, TypeError):
        raise ValueError('Process observation: invalid kernel process birth') from None
    need(('Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun')[started.weekday()] == weekday, 'kernel birth weekday differs')
    return {'pid': int(match[1]), 'ppid': int(match[2]), 'uid': int(match[3]), 'birth': birth,
            'state': match[5], 'executable': match[6].rstrip()}


def terminal(value):
    return value['state'].startswith('Z') or 'E' in value['state']


def initial(row, pid, executable):
    value = parse(row, pid)
    need(value is not None and not terminal(value) and not value['state'].startswith('?')
         and value['executable'] == str(executable),
         'initial PID is not the exact live installed executable')
    return value


def state(row, expected):
    value = parse(row, expected['pid'])
    if value is None: return 'absent'
    need(all(value[key] == expected[key] for key in ('pid', 'uid', 'birth')), 'PID, UID or kernel birth changed')
    if terminal(value):
        allowed = {expected['executable'], '(' + Path(expected['executable']).name + ')'}
        if value['state'].startswith('Z'): allowed.add('<defunct>')
        if 'E' in value['state']: allowed.add('<exiting>')
        need(value['executable'] in allowed, 'terminal process command differs')
        return 'terminal'
    need(value['executable'] == expected['executable'], 'live installed executable changed')
    return 'alive'


def save(path, value):
    data = json.dumps(value, ensure_ascii=False, allow_nan=False) + '\n'
    need(len(data.encode('utf-8')) <= 8 * 1024**2, 'bounded process ledger exceeded')
    path = Path(path)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent,
                                         prefix=path.name + '.', delete=False) as stream:
            temporary = Path(stream.name); os.chmod(temporary, 0o600)
            stream.write(data); stream.flush()
        os.replace(temporary, path)
    finally:
        if temporary is not None and temporary.exists(): temporary.unlink()


def acknowledge(path, *, pid, executable, entry_sha256, label):
    row = probe(pid)
    try:
        value = initial(row, pid, executable)
    except ValueError as error:
        # The app only checks top-level pid/executable/entrySha256 for its ACK.
        # Failed observations deliberately contain none of those ACK fields.
        save(path, {'source': 'ps', 'format': FORMAT, 'probe': row, 'failure': str(error)})
        raise
    observed = {**value, **label, 'source': 'ps', 'format': FORMAT, 'probe': row,
                'raw': row['stdout'], 'observedAt': row['observedAt'], 'entrySha256': entry_sha256}
    save(path, observed)
    return observed


def verify_observed(observed, pid, executable):
    need(observed.get('source') == 'ps' and observed.get('format') == FORMAT and 'failure' not in observed,
         'complete raw process observation required')
    value = initial(observed.get('probe'), pid, executable)
    need(all(type(observed.get(key)) is type(item) and observed[key] == item for key, item in value.items())
         and observed.get('raw') == observed['probe']['stdout']
         and type(observed.get('observedAt')) is int and observed['observedAt'] == observed['probe']['observedAt'],
         'process observation differs from its original ps output')
    return value


class Termination:
    def __init__(self, path, observed, observed_sha256, *, label, maximum=MAX_POLLS):
        verify_observed(observed, observed['pid'], observed['executable'])
        need(type(maximum) is int and 0 < maximum <= MAX_POLLS, 'bounded process poll count required')
        self.path, self.expected, self.maximum = Path(path), copy.deepcopy(observed), maximum
        self.value = {**label, 'schema': 1, 'source': 'ps', 'format': FORMAT,
                      **{key: observed[key] for key in ('pid', 'uid', 'birth', 'executable', 'entrySha256')},
                      'observedSha256': observed_sha256, 'absent': False, 'observations': []}

    def poll(self):
        need(not self.value['absent'] and len(self.value['observations']) < self.maximum, 'process poll budget exceeded')
        row = probe(self.expected['pid']); self.value['observations'].append(row)
        save(self.path, self.value)  # Preserve the actual failing row before validation.
        try:
            status = state(row, self.expected)
        except ValueError as error:
            self.fail(str(error))
        if status == 'absent':
            self.value.update(absent=True, observedAt=row['observedAt']); save(self.path, self.value)
            return True
        return False

    def fail(self, message):
        self.value['failure'] = message; save(self.path, self.value)
        raise ValueError(message)

    def cleanup(self, requested_signal=signal.SIGTERM):
        if self.value['absent']: return False
        need(requested_signal in (signal.SIGTERM, signal.SIGKILL), 'unexpected cleanup signal')
        row = probe(self.expected['pid']); self.value.setdefault('cleanupObservations', []).append(row)
        save(self.path, self.value)
        try:
            status = state(row, self.expected)
        except ValueError as error:
            self.value['cleanupFailure'] = str(error); save(self.path, self.value)
            return False
        if status != 'alive' or self.expected['pid'] <= 1: return False
        try:
            os.kill(self.expected['pid'], requested_signal)
        except ProcessLookupError:
            return False
        self.value.setdefault('cleanupSignals', []).append({'signal': requested_signal.name,
            'observation': len(self.value['cleanupObservations'])})
        save(self.path, self.value)
        return True


def verify_termination(value, observed, observed_sha256, ended_at, *, maximum=MAX_POLLS):
    need(type(ended_at) is int and ended_at >= 0, 'actual native exit timestamp required')
    need(value.get('schema') == 1 and value.get('source') == 'ps' and value.get('format') == FORMAT
         and value.get('absent') is True and 'failure' not in value
         and not any(key.startswith('cleanup') for key in value)
         and value.get('observedSha256') == observed_sha256
         and all(type(value.get(key)) is type(observed[key]) and value[key] == observed[key]
                 for key in ('pid', 'uid', 'birth', 'executable', 'entrySha256')),
         'termination proof is not bound to the original observed process')
    rows = value.get('observations')
    need(isinstance(rows, list) and 1 <= len(rows) <= maximum, 'bounded raw termination observations required')
    previous = ended_at
    for index, row in enumerate(rows):
        status = state(row, observed)
        need(previous <= row['startedAt'] <= row['observedAt'] <= ended_at + 10000,
             'termination probes reordered or exceeded the existing exit deadline')
        need((status == 'absent') == (index == len(rows) - 1), 'actual absence must be the final raw observation')
        previous = row['observedAt']
    need(type(value.get('observedAt')) is int and value['observedAt'] == previous,
         'termination timestamp differs from the actual absence probe')
