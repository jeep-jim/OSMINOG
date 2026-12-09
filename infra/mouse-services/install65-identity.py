#!/usr/bin/env python3
"""Upgrade only the existing Mouse identity unit, as its existing non-root owner.

The broker, STUN, shared current link, issuer and HTTPS configuration stay owned
by their existing deployment. A private SQLite backup precedes the additive
identity migration; rollback switches code, never overwrites live account data.
"""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import shutil
import sqlite3
import stat
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request

ROOT = Path('/opt/osminog/mouse-services')
PIN = 'MCowBQYDK2VwAyEAO8rQW1FjIamh9U92KeX5nofRoxyyFtr8SgzUs9K4GxA='
UNITS = ('mouse-identity', 'mouse-flash-broker', 'mouse-flash-stun')
FEATURES = {'connectionRequests': 1, 'avatarPresets': 1, 'persistentDeviceSessions': 1}


def require(value, message):
    if not value:
        raise RuntimeError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def own_path(path, directory=False, private=False):
    info = path.lstat()
    require(not stat.S_ISLNK(info.st_mode) and info.st_uid == os.getuid(), 'Path is not owned or is linked: ' + str(path))
    require(stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode) and info.st_nlink == 1, 'Unsafe path type: ' + str(path))
    require(not private or info.st_mode & 0o077 == 0, 'Private path permissions differ: ' + str(path))
    return info


def systemctl(*args):
    return subprocess.check_output(['systemctl', '--user', *args], text=True, timeout=35).strip()


def public_info():
    request = urllib.request.Request('http://127.0.0.1:8788/v1/accounts/info', headers={'X-Forwarded-Proto': 'https', 'X-Real-IP': '127.0.0.1'})
    with urllib.request.urlopen(request, timeout=3) as response:
        require(response.status == 200, 'Existing identity endpoint is unavailable')
        data = json.loads(response.read(8192))
    require(data.get('serverPublicKey') == PIN, 'Existing identity issuer changed')
    require(data.get('connectionRequests') == {'version': 1, 'purposes': ['files', 'screen']} and data.get('avatarPresets') == 1, 'Existing identity capabilities differ')
    return data


def inspect(root, unit_directory):
    for path in (root.parent, root, root / 'releases', root / 'identity', unit_directory):
        own_path(path, directory=True)
    current = root / 'current'
    require(current.is_symlink(), 'Existing shared release link is required')
    resolved = current.resolve(strict=True)
    require(resolved.parent == root / 'releases' and re.fullmatch('[0-9a-f]{40}', resolved.name), 'Shared release is outside the Mouse release directory')
    own_path(resolved, directory=True)
    result = {'current': os.readlink(current), 'source': resolved.name, 'units': {}, 'public': public_info()}
    for name in UNITS:
        unit = unit_directory / (name + '.service')
        info = own_path(unit)
        require(info.st_size <= 16384, 'Unexpected unit size')
        fields = dict(line.split('=', 1) for line in systemctl('show', name + '.service', '--property=ActiveState,SubState,MainPID,ExecMainStartTimestampMonotonic,FragmentPath,NeedDaemonReload').splitlines())
        require(fields.get('ActiveState') == 'active' and fields.get('SubState') == 'running' and int(fields.get('MainPID', 0)) > 0, 'Existing Mouse unit is not running: ' + name)
        require(fields.get('FragmentPath') == str(unit), 'Unit is not the existing owned user unit: ' + name)
        require(fields.get('NeedDaemonReload') == 'no', 'An existing unit has unapplied edits: ' + name)
        result['units'][name] = {**fields, 'sha256': digest(unit.read_bytes())}
    return result


def identity_unit(previous, release, root=ROOT):
    lines = previous.splitlines()
    starts = [line for line in lines if line.startswith('ExecStart=')]
    working = [line for line in lines if line.startswith('WorkingDirectory=')]
    require(len(starts) == len(working) == 1, 'Identity unit must have one existing entry point')
    old = working[0].split('=', 1)[1]
    require(old == str(root / 'current') or re.fullmatch(re.escape(str(root / 'releases')) + '/[0-9a-f]{40}', old), 'Identity working directory differs')
    require(starts[0] == f'ExecStart={old}/runtime/bin/node --max-old-space-size=96 {old}/services/mouse-identity/main.cjs', 'Identity entry point differs')
    for value in ('MOUSE_ID_DATA_DIR=' + str(root / 'identity'), 'MOUSE_ID_PORT=8788', 'MOUSE_ID_TRUST_LOOPBACK_PROXY=1'):
        require('Environment=' + value in lines, 'Identity data directory or listener differs')
    require(release.parent == root / 'releases' and re.fullmatch('[0-9a-f]{40}', release.name), 'New identity release path differs')
    return previous.replace(working[0], 'WorkingDirectory=' + str(release)).replace(starts[0], f'ExecStart={release}/runtime/bin/node --max-old-space-size=96 {release}/services/mouse-identity/main.cjs')


def verify_running_release(snapshot, expected_source, root, unit_directory):
    require(re.fullmatch('[0-9a-f]{40}', expected_source or ''), 'Exact running identity source required')
    release = root / 'releases' / expected_source
    own_path(release, directory=True)
    unit = (unit_directory / 'mouse-identity.service').read_text()
    require('WorkingDirectory=' + str(release) in unit.splitlines(), 'Identity unit points to another release')
    require(identity_unit(unit, release, root) == unit, 'Identity unit entry point differs')
    pid = int(snapshot['units']['mouse-identity']['MainPID'])
    require(os.readlink('/proc/' + str(pid) + '/exe') == str(release / 'runtime/bin/node'), 'Running identity executable differs')
    arguments = Path('/proc/' + str(pid) + '/cmdline').read_bytes().rstrip(b'\0').split(b'\0')
    require(arguments == [str(release / 'runtime/bin/node').encode(), b'--max-old-space-size=96', str(release / 'services/mouse-identity/main.cjs').encode()], 'Running identity arguments differ')
    manifest_file = release / 'manifest.json'
    own_path(manifest_file, private=True)
    manifest = json.loads(manifest_file.read_text())
    require(manifest.get('schema') == 1 and manifest.get('source') == expected_source and manifest.get('features') == FEATURES, 'Running release manifest differs')
    files = manifest.get('files', {})
    require(isinstance(files, dict) and 40 <= len(files) <= 91, 'Running release manifest size differs')
    for name, expected in files.items():
        require(isinstance(name, str) and re.fullmatch('[A-Za-z0-9._/-]+', name) and not name.startswith('/') and all(part not in ('', '.', '..') for part in name.split('/')), 'Running manifest path is invalid')
        file = release / name
        own_path(file)
        require(file.resolve().is_relative_to(release) and file.stat().st_size == expected['bytes'] and digest(file.read_bytes()) == expected['sha256'], 'Running release member differs')
    require(snapshot['public'].get('persistentDeviceSessions') == 1, 'Running persistent device sessions unavailable')
    snapshot['identitySource'] = expected_source
    snapshot['identityManifestSHA256'] = digest(manifest_file.read_bytes())
    snapshot['identityVerifiedFiles'] = len(files)
    snapshot['identityExecutableSHA256'] = files['runtime/bin/node']['sha256']
    return snapshot


def extract_bundle(bundle, target, source):
    with tarfile.open(bundle, 'r:gz') as archive:
        members = archive.getmembers()
        require(41 <= len(members) <= 92 and sum(item.size for item in members) <= 150 * 1024 * 1024, 'Bundle count or size differs')
        names = set()
        for item in members:
            name = item.name
            require(item.isfile() and not name.startswith('/') and all(part not in ('', '.', '..') for part in name.split('/')), 'Unsafe bundle member')
            require(re.fullmatch('[A-Za-z0-9._/-]+', name) and name not in names, 'Duplicate or invalid bundle member')
            require(name in ('manifest.json', 'runtime/bin/node') or name.startswith(('desktop/', 'services/mouse-identity/', 'tools/', 'infra/mouse-services/', 'shared/mouse-avatars/')), 'Bundle has another project')
            names.add(name)
            destination = target / name
            destination.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
            with archive.extractfile(item) as incoming, destination.open('xb') as outgoing:
                shutil.copyfileobj(incoming, outgoing)
            destination.chmod(0o700 if name == 'runtime/bin/node' else 0o600)
    manifest = json.loads((target / 'manifest.json').read_text())
    require(manifest.get('schema') == 1 and manifest.get('source') == source and manifest.get('features') == FEATURES, 'Release manifest or capabilities differ')
    require(set(manifest.get('files', {})) == names - {'manifest.json'}, 'Manifest file list differs')
    require(all(name in manifest['files'] for name in ('services/mouse-identity/service.cjs', 'services/mouse-identity/main.cjs', 'services/mouse-identity/connections.cjs', 'services/mouse-identity/avatar-catalog.cjs', 'shared/mouse-avatars/manifest.json')), 'Required service files are absent')
    require(len([name for name in names if name.startswith('shared/mouse-avatars/png/')]) == 30, 'Avatar catalog differs')
    for name, expected in manifest['files'].items():
        file = target / name
        require(file.stat().st_size == expected['bytes'] and digest(file.read_bytes()) == expected['sha256'], 'Release member bytes differ: ' + name)
    actual = subprocess.check_output([str(target / 'runtime/bin/node'), '--version'], text=True, timeout=10).strip()
    require(actual == manifest['node'] and re.fullmatch(r'v24\.\d+\.\d+', actual), 'Bundled Node version differs')
    return manifest


def atomic_private(path, data):
    descriptor, temporary = tempfile.mkstemp(prefix='.mouse65-', dir=path.parent)
    try:
        with os.fdopen(descriptor, 'wb') as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def deploy(source, bundle_sha, root, unit_directory):
    before = inspect(root, unit_directory)
    print('MOUSE_665_IDENTITY_BEFORE ' + json.dumps(before, sort_keys=True), flush=True)
    with tempfile.TemporaryDirectory(prefix='.identity65-', dir=root) as temporary:
        scratch = Path(temporary)
        bundle = scratch / 'bundle.tar.gz'
        hasher = hashlib.sha256()
        length = 0
        with bundle.open('xb') as stream:
            while chunk := sys.stdin.buffer.read(1024 * 1024):
                length += len(chunk)
                require(length <= 100 * 1024 * 1024, 'Bundle exceeds the reviewed bound')
                hasher.update(chunk)
                stream.write(chunk)
        require(hasher.hexdigest() == bundle_sha, 'Bundle transport hash differs')
        target = scratch / 'release'
        target.mkdir(mode=0o700)
        manifest = extract_bundle(bundle, target, source)
        release = root / 'releases' / source
        if release.exists():
            own_path(release, directory=True)
            require((release / 'manifest.json').read_bytes() == (target / 'manifest.json').read_bytes(), 'Immutable release already differs')
            for name, expected in manifest['files'].items():
                own_path(release / name)
                require(digest((release / name).read_bytes()) == expected['sha256'], 'Existing release bytes differ')
        else:
            require(not release.is_symlink(), 'Release path is linked')
            os.rename(target, release)
    unit = unit_directory / 'mouse-identity.service'
    previous = unit.read_bytes()
    replacement = identity_unit(previous.decode('utf-8'), release, root).encode('utf-8')
    backup = Path(tempfile.mkdtemp(prefix='identity65-backup-', dir=root))
    atomic_private(backup / 'mouse-identity.service', previous)
    database = root / 'identity/accounts.sqlite'
    own_path(database, private=True)
    stop_attempted = False
    try:
        require(unit.read_bytes() == previous, 'Identity unit changed during bundle review')
        stop_attempted = True
        systemctl('stop', 'mouse-identity.service')
        require(systemctl('show', 'mouse-identity.service', '--property=ActiveState', '--value') == 'inactive', 'Identity did not stop before migration')
        with sqlite3.connect('file:' + str(database) + '?mode=ro', uri=True) as original, sqlite3.connect(backup / 'accounts.sqlite') as copy:
            original.backup(copy)
            require(copy.execute('PRAGMA quick_check').fetchall() == [('ok',)], 'Private account backup failed validation')
        own_path(backup / 'accounts.sqlite', private=True)
        environment = dict(os.environ, MOUSE_ID_DATA_DIR=str(root / 'identity'), MOUSE_ID_PORT='8788', MOUSE_ID_TRUST_LOOPBACK_PROXY='1')
        public = json.loads(subprocess.check_output([str(release / 'runtime/bin/node'), str(release / 'services/mouse-identity/main.cjs'), '--init'], env=environment, text=True, timeout=30))
        require(public.get('serverPublicKey') == PIN and all(public.get(key) == before['public'].get(key) for key in ('registryId', 'issuerKeyId')), 'Migration changed the account issuer')
        require(type(public.get('persistentDeviceSessions')) is int and public['persistentDeviceSessions'] == 1, 'Migrated service lacks persistent sessions')
        atomic_private(unit, replacement)
        systemctl('daemon-reload')
        systemctl('start', 'mouse-identity.service')
        deadline = time.monotonic() + 15
        while True:
            try:
                running = public_info()
                require(running == public, 'Running identity differs from the reviewed release')
                break
            except (OSError, RuntimeError):
                if time.monotonic() >= deadline:
                    raise
                time.sleep(0.25)
        after = inspect(root, unit_directory)
        require(after['units']['mouse-identity']['sha256'] == digest(replacement) and after['units']['mouse-identity']['MainPID'] != before['units']['mouse-identity']['MainPID'], 'Identity did not start from its new unit')
        require(after['current'] == before['current'], 'Shared release link changed')
        for name in UNITS[1:]:
            require(after['units'][name] == before['units'][name], 'Unrelated Mouse transport service changed: ' + name)
    except BaseException as error:
        if stop_attempted:
            try:
                atomic_private(unit, previous)
                systemctl('daemon-reload')
                systemctl('restart', 'mouse-identity.service')
            except BaseException as rollback_error:
                error.add_note('Identity code rollback failed: ' + str(rollback_error))
        raise
    print('MOUSE_665_IDENTITY_READY ' + json.dumps({'source': source, 'bundleSHA256': bundle_sha, 'node': manifest['node'], 'public': public, 'backupCreated': True, 'databaseRestored': False, 'before': before, 'after': after, 'brokerRestarted': False, 'stunRestarted': False}, sort_keys=True), flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--inspect-only', action='store_true')
    parser.add_argument('--expected-identity-source')
    parser.add_argument('--source')
    parser.add_argument('--sha256')
    args = parser.parse_args()
    require(os.getuid() != 0 and pwd.getpwuid(os.getuid()).pw_name == 'osminog', 'Existing non-root osminog owner required')
    os.umask(0o077)
    unit_directory = Path(pwd.getpwuid(os.getuid()).pw_dir) / '.config/systemd/user'
    if args.inspect_only:
        snapshot = inspect(ROOT, unit_directory)
        if args.expected_identity_source:
            verify_running_release(snapshot, args.expected_identity_source, ROOT, unit_directory)
        print('MOUSE_665_IDENTITY_INSPECTION ' + json.dumps(snapshot, sort_keys=True))
        return
    require(re.fullmatch('[0-9a-f]{40}', args.source or '') and re.fullmatch('[0-9a-f]{64}', args.sha256 or ''), 'Exact source and bundle hash required')
    own_path(ROOT, directory=True)
    descriptor = os.open(ROOT / 'identity65-deploy.lock', os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        own_path(ROOT / 'identity65-deploy.lock', private=True)
        fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
        deploy(args.source, args.sha256, ROOT, unit_directory)
    finally:
        os.close(descriptor)


if __name__ == '__main__':
    main()
