#!/usr/bin/env python3
"""Run through stdin as osminog; read only the existing Mouse website state."""
import sys
sys.dont_write_bytecode = True
import json
import os
from pathlib import Path
import pwd
import re
import selectors
import shutil
import stat
import subprocess
import time
from datetime import datetime, timezone

UID = os.getuid()
if UID == 0 or os.geteuid() != UID or pwd.getpwuid(UID).pw_name != 'osminog' or len(sys.argv) != 1:
    raise SystemExit('Only the existing non-root osminog user may run this fixed read-only diagnostic')

BASE = Path('/opt/osminog/website')
AUTO = BASE / 'automation'
PUBLIC = Path('/var/www/mouse.black')
ENV = {'PATH': '/usr/bin:/bin', 'LANG': 'C.UTF-8', 'TZ': 'UTC',
       'XDG_RUNTIME_DIR': '/run/user/' + str(UID)}


def clean(value):
    if isinstance(value, dict):
        return {key: clean(item) for key, item in value.items()}
    if isinstance(value, list):
        return [clean(item) for item in value]
    if not isinstance(value, str):
        return value
    text = str(value)
    text = re.sub(r'(?is)-----BEGIN [^-]*PRIVATE KEY-----.*?-----END [^-]*PRIVATE KEY-----', '[REDACTED]', text)
    text = re.sub(r'(?i)(authorization\s*[:=]\s*|(?:password|token|secret|private_key)\s*[:=]\s*)\S+', r'\1[REDACTED]', text)
    return re.sub(r'(?i)([?&](?:sig|signature|token|key)=[^&\s]*)', '[REDACTED_QUERY]', text)


def directory(path):
    for item in reversed((path, *path.parents)):
        if not stat.S_ISDIR(item.lstat().st_mode):
            raise ValueError('Missing or symlinked dedicated directory: ' + str(item))


def metadata(path, fields):
    directory(path.parent)
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        info = os.fstat(stream.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_size > 65536:
            raise ValueError('Metadata is not a bounded ordinary file')
        raw = stream.read(65537)
    if len(raw) > 65536:
        raise ValueError('Metadata grew beyond its bound')
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError('Metadata object required')
    result = {key: data[key] for key in fields if key in data}
    if path.name == 'SOURCE.json':
        files = data.get('files', {})
        result['verifierFiles'] = {key: files.get(key) for key in (
            'infra/website/sync-releases.py', 'infra/website/release_catalog.py', 'infra/website/deploy.sh')}
    return {'bytes': info.st_size, 'mtime': datetime.fromtimestamp(info.st_mtime, timezone.utc).isoformat(),
            'data': result}


def current(root, prefix):
    directory(root)
    link = root / 'current'
    if not stat.S_ISLNK(link.lstat().st_mode):
        raise ValueError('Expected the existing current symlink')
    target = os.readlink(link)
    if re.fullmatch(re.escape(prefix) + r'/[a-f0-9]{40}', target) is None:
        raise ValueError('Current symlink is outside its fixed release/bundle directory')
    directory(root / target)
    result = {'link': str(link), 'target': target}
    if prefix == 'bundles':
        result['source'] = metadata(root / target / 'SOURCE.json', ('schema', 'source'))
    return result


def command(argv, limit):
    # Only these fixed read-only argv lists are supplied below. No shell/pager.
    process = subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=ENV)
    output, reason, deadline = bytearray(), None, time.monotonic() + 12
    try:
        with selectors.DefaultSelector() as ready:
            ready.register(process.stdout, selectors.EVENT_READ)
            while True:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    reason = 'timeout'; break
                if not ready.select(remaining):
                    reason = 'timeout'; break
                block = os.read(process.stdout.fileno(), min(4096, limit + 1 - len(output)))
                if not block:
                    process.wait(timeout=max(0.1, deadline - time.monotonic())); break
                output.extend(block)
                if len(output) > limit:
                    reason = 'output-limit'; break
    finally:
        if process.poll() is None:
            process.kill()  # Only this diagnostic's own read-command child.
        process.wait(timeout=2)
        process.stdout.close()
    return {'argv': argv, 'returncode': process.returncode, 'boundedStop': reason,
            'output': bytes(output[:limit]).decode('utf-8', errors='replace')}


def attempt(action):
    try:
        return action()
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        return {'error': str(error)[:1000]}


def disk_usage():
    directory(BASE / 'downloads')
    return shutil.disk_usage(BASE / 'downloads')._asdict()


report = {'schema': 1, 'purpose': 'Mouse website read-only diagnostics', 'uid': UID,
          'observedAt': datetime.now(timezone.utc).isoformat()}
fields = ('schema', 'source', 'checkedAt', 'result', 'verifiedDeployment', 'reports', 'error')
for name in ('last-check.json', 'state.json'):
    report[name] = attempt(lambda name=name: metadata(AUTO / name, fields))
for name, root, prefix in (('automationCurrent', AUTO, 'bundles'), ('stagingCurrent', BASE, 'releases'),
                           ('publicCurrent', PUBLIC, 'releases')):
    report[name] = attempt(lambda root=root, prefix=prefix: current(root, prefix))
properties = 'Id,LoadState,ActiveState,SubState,Result,ExecMainPID,ExecMainCode,ExecMainStatus,ExecMainStartTimestamp,ExecMainExitTimestamp,ActiveEnterTimestamp,InactiveEnterTimestamp,NextElapseUSecRealtime,NextElapseUSecMonotonic,LastTriggerUSec'
for unit in ('mouse-website-sync.service', 'mouse-website-sync.timer'):
    report[unit] = attempt(lambda unit=unit: command(
        ['/usr/bin/systemctl', '--user', 'show', '--no-pager', '--property=' + properties, unit], 16384))
report['journal'] = attempt(lambda: command([
    '/usr/bin/journalctl', '--user', '-u', 'mouse-website-sync.service', '--since', '2026-12-02 18:15:00 UTC',
    '--lines=100', '--no-pager', '--output=short-iso'], 65536))
report['ownDownloadsDiskBytes'] = attempt(disk_usage)
print(json.dumps(clean(report), ensure_ascii=True, indent=2))
