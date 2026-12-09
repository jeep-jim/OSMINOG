"""Exercise the real local identity fixture transport; no public account is used."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
import unittest
import urllib.error
import urllib.request


class OwnerFixtureTransport(unittest.TestCase):
    def test_real_service_denial_restore_pages_and_private_secret_boundary(self):
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary); root = base / 'private'; output = base / 'proof'; root.mkdir(mode=0o700); output.mkdir(mode=0o700)
            descriptor = root / 'private.json'; log = output / 'fixture.log'
            env = {**os.environ, 'CI': 'true', 'RUNNER_TEMP': str(base)}
            with log.open('wb') as stream:
                child = subprocess.Popen(['node', str(Path(__file__).with_name('mouse665-owner-fixture.cjs')), str(root), str(descriptor), str(output)], env=env, stdout=stream, stderr=subprocess.STDOUT)
            try:
                deadline = time.monotonic() + 10
                while not descriptor.exists() and child.poll() is None and time.monotonic() < deadline: time.sleep(.02)
                self.assertTrue(descriptor.is_file(), 'Actual local fixture did not create its private descriptor')
                private = json.loads(descriptor.read_text()); self.assertEqual(descriptor.stat().st_mode & 0o777, 0o600)
                self.assertEqual(private['pid'], child.pid); self.assertEqual(len(private['password']), 15)
                def request(path, data=None, authorization=None):
                    headers = {} if authorization is None else {'Authorization': authorization}
                    if data is not None: headers['Content-Type'] = 'application/json'
                    req = urllib.request.Request(private['origin'] + path, data=None if data is None else json.dumps(data).encode(), headers=headers)
                    try:
                        with urllib.request.urlopen(req, timeout=3) as response:
                            if path == '/favicon.ico': self.assertEqual(response.headers.get('Cache-Control'), 'no-store')
                            return response.status, response.read()
                    except urllib.error.HTTPError as error: return error.code, error.read()
                status, raw = request('/v1/accounts/info'); self.assertEqual(status, 200); self.assertIn('serverPublicKey', json.loads(raw))
                for index in range(4):
                    status, raw = request('/fixture/chat?i=' + str(index)); self.assertEqual(status, 200)
                    self.assertIn(b'window.mouse665ChatFixture=true', raw); self.assertIn(b'id="mouse665-draft"', raw)
                status, raw = request('/fixture/upgrade-login'); self.assertEqual(status, 200)
                self.assertIn(b'id="owned65-password"', raw); self.assertIn(b'event.preventDefault()', raw)
                self.assertEqual(request('/favicon.ico'), (204, b''))
                self.assertEqual(request('/__mouse665/control', {'deny': True}, 'Bearer wrong')[0], 403)
                self.assertEqual(request('/v1/accounts/info')[0], 200)
                authorization = 'Bearer ' + private['controlToken']
                self.assertEqual(request('/__mouse665/control', {'deny': True}, authorization)[0], 200)
                self.assertEqual(request('/v1/accounts/me', authorization='Bearer fixture-header-must-never-be-archived')[0], 503)
                # Restored persistent pages remain reachable during service denial.
                self.assertEqual(request('/fixture/chat?i=0')[0], 200)
                self.assertEqual(request('/favicon.ico'), (204, b''))
                self.assertEqual(request('/__mouse665/control', {'deny': False}, authorization)[0], 200)
                self.assertEqual(request('/v1/accounts/info')[0], 200)
            finally:
                if child.poll() is None: child.terminate()
                try: child.wait(timeout=5)
                except subprocess.TimeoutExpired: child.kill(); child.wait(timeout=3)
            self.assertEqual(child.returncode, 0)
            raw = (output / 'owner-fixture.json').read_text(); proof = json.loads(raw)
            self.assertTrue(proof['completed']); self.assertEqual([row['deny'] for row in proof['controls']], [True, False])
            self.assertEqual([row['status'] for row in proof['requests']], [200, 200, 503, 200])
            self.assertTrue(all(set(row) == {'method', 'pathname', 'status', 'at', 'denied'} for row in proof['requests']))
            self.assertEqual(proof['activeSessions'], 0); self.assertEqual(proof['revokedSessions'], 0)
            for secret in (private['password'], private['controlToken'], private['publicKey'], 'fixture-header-must-never-be-archived'):
                self.assertNotIn(secret, raw + log.read_text())

    def test_favicon_exclusion_does_not_hide_posts_or_other_resource_paths(self):
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary); root = base / 'private'; output = base / 'proof'; root.mkdir(mode=0o700); output.mkdir(mode=0o700)
            descriptor = root / 'private.json'; log = output / 'fixture.log'
            with log.open('wb') as stream:
                child = subprocess.Popen(['node', str(Path(__file__).with_name('mouse665-owner-fixture.cjs')), str(root), str(descriptor), str(output)],
                                         env={**os.environ, 'CI': 'true', 'RUNNER_TEMP': str(base)}, stdout=stream, stderr=subprocess.STDOUT)
            try:
                deadline = time.monotonic() + 10
                while not descriptor.exists() and child.poll() is None and time.monotonic() < deadline: time.sleep(.02)
                self.assertTrue(descriptor.is_file(), 'Actual local fixture did not create its private descriptor')
                private = json.loads(descriptor.read_text())
                def request(path, data=None, authorization=None):
                    headers = {'Content-Type': 'application/json'} if data is not None else {}
                    if authorization is not None: headers['Authorization'] = authorization
                    req = urllib.request.Request(private['origin'] + path, data=None if data is None else json.dumps(data).encode(), headers=headers)
                    try:
                        with urllib.request.urlopen(req, timeout=3) as response: return response.status
                    except urllib.error.HTTPError as error: return error.code
                for denied in (False, True):
                    if denied: self.assertEqual(request('/__mouse665/control', {'deny': True}, 'Bearer ' + private['controlToken']), 200)
                    expected = 503 if denied else 404
                    self.assertEqual(request('/favicon.ico', {}), expected)
                    self.assertEqual(request('/favicon.ico/other'), expected)
            finally:
                if child.poll() is None: child.terminate()
                try: child.wait(timeout=5)
                except subprocess.TimeoutExpired: child.kill(); child.wait(timeout=3)
            self.assertEqual(child.returncode, 0)
            proof = json.loads((output / 'owner-fixture.json').read_text()); self.assertTrue(proof['completed'])
            self.assertEqual([(row['method'], row['pathname'], row['status'], row['denied']) for row in proof['requests']], [
                ('POST', '/favicon.ico', 404, False), ('GET', '/favicon.ico/other', 404, False),
                ('POST', '/favicon.ico', 503, True), ('GET', '/favicon.ico/other', 503, True)])

    def test_fixture_refuses_to_start_outside_its_owned_runner_directory(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary); output = root / 'proof'; output.mkdir()
            child = subprocess.run(['node', str(Path(__file__).with_name('mouse665-owner-fixture.cjs')), str(root), str(root / 'private.json'), str(output)],
                                   env={**os.environ, 'CI': 'true', 'RUNNER_TEMP': str(root / 'different-owned-root')}, capture_output=True, text=True, timeout=5)
            self.assertNotEqual(child.returncode, 0); self.assertFalse((root / 'private.json').exists()); self.assertEqual(list(output.iterdir()), [])


if __name__ == '__main__': unittest.main()
