#!/usr/bin/env python3
"""Observe resources around the unchanged reviewed runner, without retries."""
import datetime
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import time

OUT = Path(__file__).resolve().parent
SOURCE = '73ecf5d1a6d61be4b9db24b8ee6463084bc28de2'


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def save(name, data):
    with (OUT / name).open('x') as file:
        json.dump(data, file, indent=2)
        file.write('\n')


def resources():
    result = {'observedAt': now(), 'cpuCount': os.cpu_count(),
              'affinity': sorted(os.sched_getaffinity(0)), 'files': {}, 'storage': {}}
    for name in ['/proc/meminfo', '/proc/self/cgroup', '/proc/pressure/memory',
                 '/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory.current',
                 '/sys/fs/cgroup/memory.events', '/sys/fs/cgroup/cpu.max',
                 '/sys/fs/cgroup/cpuset.cpus.effective']:
        path = Path(name)
        entry = {'present': path.exists()}
        if path.exists():
            try:
                entry['raw'] = path.read_text()
            except OSError as error:
                entry['readError'] = str(error)
        result['files'][name] = entry
    vmstat = Path('/proc/vmstat')
    result['globalVmstatOOM'] = ([line for line in vmstat.read_text().splitlines()
                                if line.startswith('oom_kill ')] if vmstat.exists() else None)
    for name in ['/mouse65-artifacts', '/tmp', '/workspace']:
        stat = os.statvfs(name)
        result['storage'][name] = {'availableBytes': stat.f_bavail * stat.f_frsize,
                                   'totalBytes': stat.f_blocks * stat.f_frsize}
    result['environment'] = {'TMPDIR': os.environ.get('TMPDIR'),
                             'NODE_OPTIONS_present': 'NODE_OPTIONS' in os.environ,
                             'NODE_OPTIONS_test_concurrency': '--test-concurrency' in os.environ.get('NODE_OPTIONS', '')}
    return result


command = [sys.executable, '-B', str(OUT / 'run.py'), SOURCE]
save('launch.json', {'startedAt': now(), 'command': command,
                     'cwd': '/mouse65-artifacts/windows65-final', 'automaticRetry': False})
save('resources-before.json', resources())
start = time.monotonic()
returncode = None
error = None
try:
    with (OUT / 'runner-console.log').open('xb') as log:
        result = subprocess.run(command, cwd='/mouse65-artifacts/windows65-final',
                                stdout=log, stderr=subprocess.STDOUT, check=False)
        returncode = result.returncode
except BaseException as caught:
    error = {'type': type(caught).__name__, 'message': str(caught)}
finally:
    save('resources-after.json', resources())
    summary = {'finishedAt': now(), 'returncode': returncode, 'error': error,
               'elapsedSeconds': round(time.monotonic() - start, 3),
               'automaticRetry': False, 'source': SOURCE}
    save('execution.json', summary)
    print(json.dumps(summary, indent=2), flush=True)
sys.exit(returncode if returncode is not None and returncode >= 0 else 1)
