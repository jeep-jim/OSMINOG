"""Offline provisioning checks; all verifier material is synthetic."""
import base64
import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import stat
import tempfile
import time
import types
import unittest
from unittest.mock import Mock, patch


SCRIPT = Path(__file__).with_name('provision-control.py')
SPEC = importlib.util.spec_from_file_location('provision_control_tested', SCRIPT)
P = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(P)


def synthetic_payload():
    return json.dumps({
        'v': 1,
        'passwordSalt': base64.b64encode(bytes(range(16))).decode(),
        'passwordHash': base64.b64encode(bytes(range(32))).decode(),
        'publicKey': base64.b64encode(bytes.fromhex('302a300506032b6570032100') + bytes(range(32))).decode(),
    }, separators=(',', ':')).encode()


class ProvisionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='mouse-control-synthetic-')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.target = self.root / 'control-owner.json'

    def test_format_accepts_synthetic_and_rejects_invalid_fields(self):
        payload = synthetic_payload()
        good = P.validate(payload)
        for field, value in [('v', True), ('passwordSalt', ''), ('passwordHash', 'x' * 44),
                             ('publicKey', base64.b64encode(bytes(44)).decode())]:
            with self.subTest(field=field):
                bad = dict(good, **{field: value})
                with self.assertRaises(Exception):
                    P.validate(json.dumps(bad).encode())
        with self.assertRaises(RuntimeError):
            P.validate(json.dumps(dict(good, extra=True)).encode())

    def test_new_file_is_private_and_complete(self):
        payload = synthetic_payload()
        inode = P.write_new(self.target, payload)
        self.assertEqual(self.target.read_bytes(), payload)
        self.assertEqual(self.target.stat().st_ino, inode)
        self.assertEqual(stat.S_IMODE(self.target.stat().st_mode), 0o600)

    def test_existing_file_is_never_overwritten(self):
        self.target.write_bytes(b'existing synthetic marker')
        inode = self.target.stat().st_ino
        with self.assertRaises(FileExistsError):
            P.write_new(self.target, synthetic_payload())
        self.assertEqual(self.target.read_bytes(), b'existing synthetic marker')
        self.assertEqual(self.target.stat().st_ino, inode)

    def test_symlink_is_never_replaced_or_followed(self):
        other = self.root / 'other'
        other.write_bytes(b'untouched synthetic marker')
        self.target.symlink_to(other)
        with self.assertRaises(FileExistsError):
            P.write_new(self.target, synthetic_payload())
        self.assertTrue(self.target.is_symlink())
        self.assertEqual(other.read_bytes(), b'untouched synthetic marker')

    def test_file_fsync_failure_removes_partial_file(self):
        with patch.object(P.os, 'fsync', side_effect=OSError('synthetic fsync failure')):
            with self.assertRaises(OSError):
                P.write_new(self.target, synthetic_payload())
        self.assertFalse(os.path.lexists(self.target))

    def test_directory_fsync_failure_removes_created_file(self):
        original = os.fsync
        calls = 0

        def fail_directory(fd):
            nonlocal calls
            calls += 1
            if calls == 2:
                raise OSError('synthetic directory fsync failure')
            return original(fd)

        with patch.object(P.os, 'fsync', side_effect=fail_directory):
            with self.assertRaises(OSError):
                P.write_new(self.target, synthetic_payload())
        self.assertEqual(calls, 2)
        self.assertFalse(os.path.lexists(self.target))

    @unittest.skipUnless(shutil.which('openssl'), 'OpenSSL unavailable')
    def test_real_rsa_oaep_transport_and_mocked_apply(self):
        identity = self.root / 'identity'
        identity.mkdir(mode=0o700)
        transport = identity / '.control-transfer-synthetic'
        transport.mkdir(mode=0o700)
        private = transport / 'private.pem'
        public = self.root / 'public.pem'
        P.run(['openssl', 'genpkey', '-algorithm', 'RSA', '-pkeyopt',
               'rsa_keygen_bits:3072', '-out', str(private)])
        private.chmod(0o600)
        public.write_bytes(P.run(['openssl', 'pkey', '-in', str(private), '-pubout']))
        payload = synthetic_payload()
        ciphertext = P.run(['openssl', 'pkeyutl', '-encrypt', '-pubin', '-inkey', str(public),
                            '-pkeyopt', 'rsa_padding_mode:oaep', '-pkeyopt', 'rsa_oaep_md:sha256',
                            '-pkeyopt', 'rsa_mgf1_md:sha256'], payload)
        self.assertEqual(len(ciphertext), 384)
        verifier_digest = P.digest(payload)
        P.write_new(transport / 'state.json', json.dumps({
            'source': P.SOURCE, 'digest': verifier_digest, 'created': time.time(),
        }).encode())
        args = types.SimpleNamespace(digest=verifier_digest, ciphertext=base64.b64encode(ciphertext).decode())
        before = {'public': {'registryId': 'test-registry', 'issuerKeyId': 'test-issuer', 'serverPublicKey': 'test-key'},
                  'current': 'synthetic-release', 'units': {'mouse-identity': {'sha256': 'test-hash', 'MainPID': 100},
                  'mouse-flash-broker': {'MainPID': 200}, 'mouse-flash-stun': {'MainPID': 300}}}
        after = json.loads(json.dumps(before))
        after['units']['mouse-identity']['MainPID'] = 101
        real_run = P.run

        def run_local(argv, data=None, cwd=None):
            if Path(argv[0]).name == 'node':
                self.assertEqual(cwd, self.root / 'releases' / P.SOURCE)
                self.assertEqual(argv[-1], str(identity))
                return b'CONTROL_VERIFIER_ACCEPTED'
            return real_run(argv, data, cwd)

        inspector = types.SimpleNamespace(systemctl=Mock())
        output = io.StringIO()
        target = identity / 'control-owner.json'
        with patch.object(P, 'ROOT', self.root), patch.object(P, 'snapshot', side_effect=[before, after]), \
                patch.object(P, 'reservation', return_value='reserved'), patch.object(P, 'denied'), \
                patch.object(P, 'run', side_effect=run_local), contextlib.redirect_stdout(output):
            P.apply(inspector, args, transport, target)
        self.assertEqual(target.read_bytes(), payload)
        self.assertEqual(stat.S_IMODE(target.stat().st_mode), 0o600)
        self.assertFalse(transport.exists())
        inspector.systemctl.assert_called_once_with('restart', 'mouse-identity.service')
        self.assertIn('CONTROL_PROVISIONED', output.getvalue())
        for secret_field in ('passwordSalt', 'passwordHash', 'publicKey'):
            self.assertNotIn(secret_field, output.getvalue())
            self.assertNotIn(json.loads(payload)[secret_field], output.getvalue())


if __name__ == '__main__':
    unittest.main(verbosity=2)
