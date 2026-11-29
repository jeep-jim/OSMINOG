"""Exercise the Mouse-only transaction without root or a real nginx process."""
import contextlib
import hashlib
import importlib.util
import io
import stat
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock


SPEC = importlib.util.spec_from_file_location('configure_https', Path(__file__).with_name('configure-https.py'))
HTTPS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(HTTPS)

ORIGINAL = b'''# Managed by OSMINOG: mouse.black website
server {
    listen 443 ssl;
    server_name mouse.black;
    root /var/www/mouse.black/current;
    location / { try_files $uri $uri/ =404; }
}
'''


class ConfigureHttpsTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.config = Path(self.directory.name) / 'mouse.black.conf'
        self.config.write_bytes(ORIGINAL)
        self.config.chmod(0o640)
        self.metadata = self.config.stat()
        self.backup = self.config.with_name(self.config.name + '.before-mouse645')
        self.temporary = self.config.with_name(self.config.name + '.mouse645-next')
        self.changed = HTTPS.candidate(ORIGINAL.decode()).encode()
        self.observed = []
        self.output = io.StringIO()

    def invoke(self, failures=None, *, uid=0, digest=None, check_only=False):
        failures = failures or {}

        def command(args, *, check):
            self.assertTrue(check)
            self.observed.append((args, self.config.read_bytes()))
            failure = failures.get(len(self.observed))
            if failure:
                raise failure
            return subprocess.CompletedProcess(args, 0)

        args = ['configure-https.py', '--expected-sha256', digest or hashlib.sha256(self.config.read_bytes()).hexdigest()]
        if check_only:
            args.append('--check-only')
        with mock.patch.object(HTTPS, 'Path', return_value=self.config), \
                mock.patch.object(HTTPS.os, 'getuid', return_value=uid), \
                mock.patch.object(HTTPS.subprocess, 'run', side_effect=command), \
                mock.patch('sys.argv', args), contextlib.redirect_stdout(self.output):
            HTTPS.main()

    def assert_metadata_preserved(self):
        actual = self.config.stat()
        self.assertEqual(stat.S_IMODE(actual.st_mode), stat.S_IMODE(self.metadata.st_mode))
        self.assertEqual((actual.st_uid, actual.st_gid), (self.metadata.st_uid, self.metadata.st_gid))
        self.assertFalse(self.temporary.exists())

    def assert_no_success(self):
        self.assertNotIn('MOUSE_645_HTTPS_ROUTES_APPLIED', self.output.getvalue())

    def test_success_preserves_existing_bytes_outside_additions_and_metadata(self):
        self.invoke()
        self.assertEqual(self.observed, [
            (['nginx', '-t'], ORIGINAL),
            (['nginx', '-t'], self.changed),
            (['systemctl', 'reload', 'nginx'], self.changed),
        ])
        self.assertEqual(self.config.read_bytes(), self.changed)
        self.assertEqual(self.config.read_text().replace(HTTPS.ZONE, '').replace(HTTPS.LOCATIONS, ''), ORIGINAL.decode())
        self.assertEqual(self.backup.read_bytes(), ORIGINAL)
        self.assertEqual(stat.S_IMODE(self.backup.stat().st_mode), 0o600)
        self.assert_metadata_preserved()
        self.assertIn('MOUSE_645_HTTPS_ROUTES_APPLIED', self.output.getvalue())

    def test_invalid_candidate_restores_and_revalidates_without_reload(self):
        failure = subprocess.CalledProcessError(1, ['nginx', '-t'])
        with self.assertRaises(subprocess.CalledProcessError) as result:
            self.invoke({2: failure})
        self.assertIs(result.exception, failure)
        self.assertEqual(self.observed, [
            (['nginx', '-t'], ORIGINAL),
            (['nginx', '-t'], self.changed),
            (['nginx', '-t'], ORIGINAL),
        ])
        self.assertEqual(self.config.read_bytes(), ORIGINAL)
        self.assert_metadata_preserved()
        self.assert_no_success()

    def test_reload_failure_restores_validates_and_reloads_original(self):
        failure = subprocess.CalledProcessError(1, ['systemctl', 'reload', 'nginx'])
        with self.assertRaises(subprocess.CalledProcessError) as result:
            self.invoke({3: failure})
        self.assertIs(result.exception, failure)
        self.assertEqual(self.observed, [
            (['nginx', '-t'], ORIGINAL),
            (['nginx', '-t'], self.changed),
            (['systemctl', 'reload', 'nginx'], self.changed),
            (['nginx', '-t'], ORIGINAL),
            (['systemctl', 'reload', 'nginx'], ORIGINAL),
        ])
        self.assertEqual(self.config.read_bytes(), ORIGINAL)
        self.assert_metadata_preserved()
        self.assert_no_success()

    def test_failed_rollback_validation_is_explicit_and_does_not_reload(self):
        with self.assertRaisesRegex(RuntimeError, 'rollback failed while validating the restored nginx configuration'):
            self.invoke({3: OSError('reload unavailable'), 4: OSError('restore validation failed')})
        self.assertEqual(len(self.observed), 4)
        self.assertEqual(self.config.read_bytes(), ORIGINAL)
        self.assert_metadata_preserved()
        self.assert_no_success()

    def test_failed_rollback_reload_is_explicit(self):
        with self.assertRaisesRegex(RuntimeError, 'rollback failed while reloading the restored nginx configuration'):
            self.invoke({3: OSError('first reload failed'), 5: OSError('rollback reload failed')})
        self.assertEqual(self.observed[-2:], [
            (['nginx', '-t'], ORIGINAL),
            (['systemctl', 'reload', 'nginx'], ORIGINAL),
        ])
        self.assertEqual(self.config.read_bytes(), ORIGINAL)
        self.assert_metadata_preserved()
        self.assert_no_success()

    def test_failed_original_file_restore_is_explicit(self):
        replace = HTTPS.replace_config
        calls = 0

        def fail_restore(config, content, metadata):
            nonlocal calls
            calls += 1
            if calls == 2:
                raise OSError('disk write failed')
            return replace(config, content, metadata)

        with mock.patch.object(HTTPS, 'replace_config', side_effect=fail_restore):
            with self.assertRaisesRegex(RuntimeError, 'rollback failed while restoring the original Mouse virtual-host file'):
                self.invoke({3: OSError('reload failed')})
        self.assertEqual(self.config.read_bytes(), self.changed)
        self.assertEqual(self.backup.read_bytes(), ORIGINAL)
        self.assert_no_success()

    def test_preflight_failure_leaves_original_and_creates_no_backup(self):
        with self.assertRaises(OSError):
            self.invoke({1: OSError('preflight failed')})
        self.assertEqual(self.config.read_bytes(), ORIGINAL)
        self.assertFalse(self.backup.exists())
        self.assert_metadata_preserved()
        self.assert_no_success()

    def test_metadata_write_failure_never_replaces_original(self):
        with mock.patch.object(HTTPS.os, 'fchown', side_effect=OSError('ownership failed')):
            with self.assertRaises(OSError):
                self.invoke()
        self.assertEqual(self.observed, [(['nginx', '-t'], ORIGINAL)])
        self.assertEqual(self.config.read_bytes(), ORIGINAL)
        self.assert_metadata_preserved()
        self.assert_no_success()

    def test_collision_is_not_overwritten_or_removed(self):
        self.temporary.write_bytes(b'previous attempt')
        with self.assertRaises(AssertionError):
            self.invoke()
        self.assertEqual(self.config.read_bytes(), ORIGINAL)
        self.assertEqual(self.temporary.read_bytes(), b'previous attempt')
        self.assert_no_success()

    def test_non_root_apply_rejected_before_commands(self):
        with self.assertRaisesRegex(AssertionError, 'administrator console'):
            self.invoke(uid=1000)
        self.assertEqual(self.observed, [])
        self.assertEqual(self.config.read_bytes(), ORIGINAL)
        self.assertFalse(self.backup.exists())

    def test_stale_hash_rejected_before_commands(self):
        with self.assertRaisesRegex(AssertionError, 'changed; review it again'):
            self.invoke(digest='0' * 64)
        self.assertEqual(self.observed, [])
        self.assertEqual(self.config.read_bytes(), ORIGINAL)
        self.assertFalse(self.backup.exists())

    def test_unrecognized_configuration_rejected_before_commands(self):
        self.config.write_bytes(ORIGINAL.replace(b'# Managed by OSMINOG: mouse.black website', b'# Another host'))
        before = self.config.read_bytes()
        with self.assertRaises(AssertionError):
            self.invoke()
        self.assertEqual(self.observed, [])
        self.assertEqual(self.config.read_bytes(), before)

    def test_check_only_needs_no_root_and_changes_nothing(self):
        self.invoke(uid=1000, check_only=True)
        self.assertEqual(self.observed, [])
        self.assertEqual(self.config.read_bytes(), ORIGINAL)
        self.assertFalse(self.backup.exists())
        self.assertIn('MOUSE_645_HTTPS_CHANGE_REVIEWED', self.output.getvalue())
        self.assert_no_success()

    def test_exact_existing_routes_are_idempotent_and_partial_routes_rejected(self):
        self.assertEqual(HTTPS.candidate(self.changed.decode()), self.changed.decode())
        with self.assertRaises(AssertionError):
            HTTPS.candidate(self.changed.decode().replace('proxy_pass http://127.0.0.1:8788;', 'proxy_pass http://127.0.0.1:9999;'))

    def test_symlink_configuration_rejected(self):
        target = self.config.with_name('target.conf')
        self.config.rename(target)
        self.config.symlink_to(target)
        with self.assertRaises(AssertionError):
            self.invoke()
        self.assertEqual(self.observed, [])
        self.assertEqual(target.read_bytes(), ORIGINAL)


if __name__ == '__main__':
    unittest.main()
