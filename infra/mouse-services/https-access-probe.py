#!/usr/bin/env python3
"""Bounded read-only check of Mouse's own SSH identity and admin capability."""
import hashlib
import json
import os
import pwd
import shutil
import stat
import subprocess
from pathlib import Path

if os.getuid() == 0 or pwd.getpwuid(os.getuid()).pw_name != 'osminog':
    raise RuntimeError('Only the existing unprivileged Mouse account is permitted.')

config = Path('/etc/nginx/conf.d/mouse.black.conf')
report = {'user': 'osminog', 'uid': os.getuid(), 'readOnly': True}
metadata = config.lstat()
if not stat.S_ISREG(metadata.st_mode) or config.is_symlink():
    raise RuntimeError('The Mouse virtual host must be an existing regular file.')
if metadata.st_size > 65536:
    raise RuntimeError('Unexpectedly large Mouse virtual host.')
original = config.read_bytes()
if len(original) > 65536 or not original.startswith(b'# Managed by OSMINOG: mouse.black website\n'):
    raise RuntimeError('Unrecognized Mouse virtual host; no privilege query performed.')
report['mouseVhost'] = {
    'uid': metadata.st_uid, 'gid': metadata.st_gid,
    'mode': oct(stat.S_IMODE(metadata.st_mode)),
    'readable': os.access(config, os.R_OK), 'writable': os.access(config, os.W_OK),
    'sha256': hashlib.sha256(original).hexdigest(),
    'accountsLocationPresent': b'location ^~ /v1/accounts/' in original,
    'roomsLocationPresent': b'location ^~ /v1/rooms' in original,
}
sudo = shutil.which('sudo')
report['sudo'] = {'installed': bool(sudo), 'nonInteractiveListingSucceeded': False}
if sudo:
    try:
        result = subprocess.run(
            [sudo, '-n', '-l'], stdin=subprocess.DEVNULL,
            capture_output=True, text=True, timeout=8, check=False,
            env={'PATH': '/usr/sbin:/usr/bin:/sbin:/bin', 'LANG': 'C', 'LC_ALL': 'C'})
        error = result.stderr.lower()
        reason = (
            'not_permitted' if any(v in error for v in ('may not run sudo', 'not allowed', 'not in the sudoers')) else
            'password_required' if 'password is required' in error else
            'listing_available' if result.returncode == 0 else 'listing_unavailable')
        report['sudo'].update({
            'exitCode': result.returncode, 'reason': reason,
            'nonInteractiveListingSucceeded': result.returncode == 0,
        })
        # Do not emit policy output: a command specification may contain private
        # arguments. If listing succeeds, investigate only the permitted operation.
    except subprocess.TimeoutExpired:
        report['sudo']['reason'] = 'timed_out'
    except OSError:
        report['sudo']['reason'] = 'unavailable'
print(json.dumps(report, sort_keys=True))
