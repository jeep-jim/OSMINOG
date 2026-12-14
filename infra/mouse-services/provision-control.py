#!/usr/bin/env python3
"""One-time owner verifier provisioning through the existing Mouse user service."""
import argparse
import base64
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import pwd
import re
import sqlite3
import stat
import subprocess
import sys
import time
import urllib.error
import urllib.request

SOURCE = '195c5a9a2b0416c8bd27c9d268cf19e78c089d5e'
ROOT = Path('/opt/osminog/mouse-services')
INSPECTOR = Path('/opt/osminog/mouse-identity65-install-' + SOURCE + '.py')
INSPECTOR_SHA = '344693d84a9b6b982ac72b2c7742919f98b74b76cae5a1771d682530d307a3fb'
PROBE = """const {Control}=require('./services/mouse-identity/control.cjs');
const probe=new Control({issuerKeyId:process.argv[1],db:{exec(){}}},process.argv[2]);
try{if(!probe.verifier)process.exitCode=1;else process.stdout.write('CONTROL_VERIFIER_ACCEPTED');}
finally{probe.close();}"""

def need(value, code):
    if not value:
        raise RuntimeError(code)

def owned(path, directory=False):
    s = path.lstat()
    need(s.st_uid == os.getuid() and not stat.S_ISLNK(s.st_mode), 'UNSAFE_OWNER_OR_LINK')
    need(stat.S_ISDIR(s.st_mode) if directory else stat.S_ISREG(s.st_mode) and s.st_nlink == 1, 'UNSAFE_PATH_TYPE')
    need(s.st_mode & 0o077 == 0, 'UNSAFE_PERMISSIONS')
    return s

def run(argv, data=None, cwd=None):
    p = subprocess.run(argv, input=data, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=40, cwd=cwd)
    need(p.returncode == 0, 'SUBPROCESS_FAILED')
    return p.stdout

def digest(b):
    return hashlib.sha256(b).hexdigest()

def validate(payload):
    need(1 <= len(payload) <= 2048, 'VERIFIER_SIZE')
    d = json.loads(payload.decode('utf-8'))
    need(type(d) is dict and set(d) == {'v','passwordSalt','passwordHash','publicKey'}, 'VERIFIER_FIELDS')
    need(type(d['v']) is int and d['v'] == 1, 'VERIFIER_VERSION')
    for field, length in [('passwordSalt',16),('passwordHash',32),('publicKey',44)]:
        need(type(d[field]) is str, 'VERIFIER_TYPE')
        b = base64.b64decode(d[field], validate=True)
        need(len(b) == length and base64.b64encode(b).decode() == d[field], 'VERIFIER_ENCODING')
        if field == 'publicKey':
            need(b[:12].hex() == '302a300506032b6570032100', 'VERIFIER_ALGORITHM')
    return d

def reservation(active_allowed=False):
    dbfile = ROOT / 'identity/accounts.sqlite'
    owned(dbfile)
    with sqlite3.connect(dbfile.as_uri() + '?mode=ro', uri=True) as db:
        db.execute('PRAGMA query_only=ON')
        row = db.execute("""SELECT status,name,avatar,avatar_hash,password_salt,password_hash,recovery_hash
            FROM accounts WHERE id=1""").fetchone()
        need(row is not None and all(x is None for x in row[2:]), 'ID1_OCCUPIED')
        for table in ('devices','registrations','sessions'):
            need(db.execute('SELECT count(*) FROM ' + table + ' WHERE account_id=1').fetchone()[0] == 0, 'ID1_OCCUPIED')
        marker = db.execute("SELECT value FROM meta WHERE key='control_owner_v1'").fetchone()
        if active_allowed and row[0] == 'active':
            need(marker == ('1',), 'ID1_OCCUPIED')
        else:
            need(row[0:2] == ('reserved','') and marker is None, 'ID1_OCCUPIED')
        return row[0]

def import_inspector():
    s = INSPECTOR.lstat()
    need(stat.S_ISREG(s.st_mode) and s.st_uid == os.getuid() and s.st_nlink == 1, 'INSPECTOR_PATH')
    need(digest(INSPECTOR.read_bytes()) == INSPECTOR_SHA, 'INSPECTOR_CHANGED')
    spec = importlib.util.spec_from_file_location('mouse_inspector', INSPECTOR)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

def snapshot(m):
    unit = Path(pwd.getpwuid(os.getuid()).pw_dir) / '.config/systemd/user'
    return m.verify_running_release(m.inspect(ROOT, unit), SOURCE, ROOT, unit)

def write_new(path, payload):
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    identity = os.fstat(descriptor).st_ino
    try:
        with os.fdopen(descriptor, 'wb') as f:
            f.write(payload)
            f.flush()
            os.fsync(f.fileno())
        parent = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(parent)
        finally:
            os.close(parent)
    except BaseException:
        info = path.lstat()
        if info.st_ino == identity and stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_nlink == 1:
            path.unlink()
        raise
    return identity

def show_public(transport):
    owned(transport / 'private.pem')
    public = run(['openssl','pkey','-in',str(transport / 'private.pem'),'-pubout','-outform','DER'])
    print('CONTROL_TRANSPORT_PUBLIC ' + base64.b64encode(public).decode(), flush=True)

def prepare(m, args, transport, target):
    need(not os.path.lexists(target), 'VERIFIER_ALREADY_PRESENT')
    reservation()
    snapshot(m)
    if os.path.lexists(transport):
        owned(transport, True)
        owned(transport / 'state.json')
        state = json.loads((transport / 'state.json').read_bytes())
        need(state['digest'] == args.digest and state['source'] == SOURCE, 'TRANSPORT_MISMATCH')
        need(0 <= time.time()-state['created'] <= 21600, 'TRANSPORT_EXPIRED')
    else:
        transport.mkdir(mode=0o700)
        run(['openssl','genpkey','-algorithm','RSA','-pkeyopt','rsa_keygen_bits:3072','-out',str(transport / 'private.pem')])
        owned(transport / 'private.pem')
        write_new(transport / 'state.json', json.dumps({'created':time.time(),'digest':args.digest,'source':SOURCE}).encode())
    show_public(transport)
    print('ID1_RESERVATION_CLEAR', flush=True)

def denied():
    q = urllib.request.Request('http://127.0.0.1:8788/v1/accounts/control/dashboard',
        headers={'X-Forwarded-Proto':'https','X-Real-IP':'127.0.0.1'})
    try:
        with urllib.request.urlopen(q, timeout=5):
            raise RuntimeError('ANONYMOUS_CONTROL_ALLOWED')
    except urllib.error.HTTPError as e:
        need(e.code == 401 and json.loads(e.read(2048)).get('error') == 'AUTH_REQUIRED', 'ANONYMOUS_CONTROL_DENIAL')

def apply(m, args, transport, target):
    owned(transport, True)
    owned(transport / 'state.json')
    owned(transport / 'private.pem')
    state = json.loads((transport / 'state.json').read_bytes())
    need(state['source'] == SOURCE and state['digest'] == args.digest, 'TRANSPORT_MISMATCH')
    need(0 <= time.time()-state['created'] <= 21600, 'TRANSPORT_EXPIRED')
    ciphertext = base64.b64decode(args.ciphertext, validate=True)
    need(len(ciphertext) == 384, 'CIPHERTEXT_SIZE')
    payload = run(['openssl','pkeyutl','-decrypt','-inkey',str(transport / 'private.pem'),
        '-pkeyopt','rsa_padding_mode:oaep','-pkeyopt','rsa_oaep_md:sha256',
        '-pkeyopt','rsa_mgf1_md:sha256'], ciphertext)
    need(digest(payload) == args.digest, 'VERIFIER_DIGEST')
    validate(payload)
    before = snapshot(m)
    need(not os.path.lexists(target), 'VERIFIER_ALREADY_PRESENT')
    reservation()
    inode = None
    try:
        inode = write_new(target, payload)
        owned(target)
        release = ROOT / 'releases' / SOURCE
        result = run([str(release / 'runtime/bin/node'),'-e',PROBE,before['public']['issuerKeyId'],str(target.parent)], cwd=release)
        need(result == b'CONTROL_VERIFIER_ACCEPTED', 'NATIVE_VERIFIER_REJECTED')
        print('CONTROL_VERIFIER_ACCEPTED', flush=True)
        m.systemctl('restart','mouse-identity.service')
        deadline = time.monotonic()+20
        while True:
            try:
                after = snapshot(m)
                break
            except Exception:
                if time.monotonic() >= deadline:
                    raise
                time.sleep(0.5)
        for k in ('registryId','issuerKeyId','serverPublicKey'):
            need(before['public'][k] == after['public'][k], 'PUBLIC_IDENTITY_CHANGED')
        need(before['current'] == after['current'], 'SHARED_RELEASE_CHANGED')
        need(before['units']['mouse-identity']['sha256'] == after['units']['mouse-identity']['sha256'], 'UNIT_CHANGED')
        need(before['units']['mouse-identity']['MainPID'] != after['units']['mouse-identity']['MainPID'], 'RESTART_MISSING')
        for name in ('mouse-flash-broker','mouse-flash-stun'):
            need(before['units'][name] == after['units'][name], 'UNRELATED_SERVICE_CHANGED')
        info = owned(target)
        need(info.st_ino == inode and digest(target.read_bytes()) == args.digest, 'VERIFIER_CHANGED')
        status = reservation(active_allowed=True)
        denied()
    except BaseException:
        if inode is not None:
            info = owned(target)
            if info.st_ino == inode and digest(target.read_bytes()) == args.digest:
                m.systemctl('stop','mouse-identity.service')
                removed = False
                try:
                    info = owned(target)
                    need(info.st_ino == inode and digest(target.read_bytes()) == args.digest, 'ROLLBACK_VERIFIER_CHANGED')
                    if reservation(active_allowed=True) == 'reserved':
                        target.unlink()
                        removed = True
                finally:
                    m.systemctl('start','mouse-identity.service')
                print('CONTROL_PROVISIONING_ROLLED_BACK' if removed else 'CONTROL_VERIFIER_KEPT_AFTER_OWNER_LOGIN', flush=True)
        raise
    (transport / 'private.pem').unlink()
    (transport / 'state.json').unlink()
    transport.rmdir()
    print('CONTROL_PROVISIONED ' + json.dumps({'source':SOURCE,'fileVerified':True,'loaderVerified':True,
        'restarted':True,'registryPreserved':True,'issuerPreserved':True,'transportKeyRemoved':True,
        'anonymousStatus':401,'accountState':status,'ownerLoginVerified':False}), flush=True)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['prepare','apply'])
    parser.add_argument('--id', required=True)
    parser.add_argument('--digest', required=True)
    parser.add_argument('--ciphertext', default='')
    args = parser.parse_args()
    need(os.getuid() != 0 and pwd.getpwuid(os.getuid()).pw_name == 'osminog', 'OWN_NON_ROOT_USER_REQUIRED')
    need(re.fullmatch('[a-f0-9]{24}', args.id) and re.fullmatch('[a-f0-9]{64}',args.digest), 'INVALID_IDENTIFIER')
    os.umask(0o077)
    m = import_inspector()
    m.own_path(ROOT, directory=True)
    owned(ROOT / 'identity', True)
    lock = os.open(ROOT / 'identity65-deploy.lock', os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        owned(ROOT / 'identity65-deploy.lock')
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        (prepare if args.action == 'prepare' else apply)(m,args,ROOT / 'identity' / ('.control-transfer-'+args.id),ROOT / 'identity/control-owner.json')
    finally:
        os.close(lock)

if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        print('CONTROL_PROVISION_FAILED ' + (str(e) if isinstance(e,RuntimeError) else type(e).__name__), file=sys.stderr)
        sys.exit(1)
