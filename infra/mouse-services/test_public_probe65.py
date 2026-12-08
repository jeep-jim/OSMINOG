"""The desktop must not claim persistent sign-in from an old or wrong issuer."""
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('mouse_public_probe65', Path(__file__).with_name('public-probe.py'))
probe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(probe)


class PersistentReadinessTests(unittest.TestCase):
    def run_probe(self, info, required=True, identity_status=200):
        def get(endpoint):
            if endpoint == '/':
                return {'status': 200, 'ok': True}, None
            if endpoint == '/v1/accounts/info':
                return {'status': identity_status, 'json': isinstance(info, dict)}, info
            if endpoint == '/v1/rooms':
                return {'status': 404, 'json': True}, {'error': {'code': 'NOT_FOUND'}}
            self.fail('An unapproved network endpoint was requested')
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'probe.json'
            args = ['public-probe.py', '--output', str(output)]
            if required:
                args += ['--require-persistent-device-sessions']
            error = None
            with patch('sys.argv', args), patch.object(probe, 'get', get), patch.object(probe, 'stun', return_value={'ok': True}), contextlib.redirect_stdout(io.StringIO()):
                try:
                    probe.main()
                except SystemExit as caught:
                    error = caught
            result = json.loads(output.read_text())
            self.assertEqual([result['accountsCreated'], result['transferRoomsCreated'], result['filesUploaded']], [0, 0, 0])
            return result, error

    def test_exact_capability_from_pinned_issuer_is_required(self):
        result, error = self.run_probe({'serverPublicKey': probe.PIN, 'persistentDeviceSessions': 1})
        self.assertIsNone(error)
        self.assertIs(result['ready'], True)
        self.assertIs(result['persistentDeviceSessionsRequired'], True)
        self.assertIs(result['identity']['persistentDeviceSessionsReady'], True)
        self.assertEqual(result['identity']['persistentDeviceSessionsVersion'], 1)

    def test_old_invalid_or_forged_service_cannot_pass(self):
        for value in [None, 0, 2, True, '1', 1.0, [], {}]:
            with self.subTest(capability=value):
                result, error = self.run_probe({'serverPublicKey': probe.PIN, 'persistentDeviceSessions': value})
                self.assertIsNotNone(error)
                self.assertIs(result['ready'], False)
                self.assertIs(result['identity']['persistentDeviceSessionsReady'], False)
        for info, status in [(None, 503), ({'serverPublicKey': 'wrong', 'persistentDeviceSessions': 1}, 200), ({'serverPublicKey': probe.PIN, 'persistentDeviceSessions': 1}, 503)]:
            with self.subTest(info=info, status=status):
                result, error = self.run_probe(info, identity_status=status)
                self.assertIsNotNone(error)
                self.assertIs(result['ready'], False)

    def test_retained_non65_probe_does_not_require_new_capability(self):
        result, error = self.run_probe({'serverPublicKey': probe.PIN}, required=False)
        self.assertIsNone(error)
        self.assertIs(result['ready'], True)
        self.assertIs(result['persistentDeviceSessionsRequired'], False)
        self.assertIs(result['identity']['persistentDeviceSessionsReady'], False)


if __name__ == '__main__':
    unittest.main()
