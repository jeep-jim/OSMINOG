"""Local transaction failures: no SSH, real nginx, Docker or production paths."""
import copy
import importlib.util
import os
import signal
import stat
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

SPEC = importlib.util.spec_from_file_location('https_transaction', Path(__file__).with_name('https-admin-transaction.py'))
T = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(T)


class TransactionTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.config = Path(self.directory.name) / 'mouse.black.conf'
        self.original, self.candidate = b'original Mouse configuration\n', b'candidate Mouse configuration\n'
        self.config.write_bytes(self.original)
        self.config.chmod(0o640)
        self.installer = b'reviewed installer fixture\n'
        self.protected = {'nginxRuntime': {'masterPid': 123}, 'container': {'pid': 456},
                          'avtocenaReleaseSha': 'a' * 40, 'files': {'/etc/nginx/other.conf': {'sha256': 'b' * 64}},
                          'nginxIncludes': [], 'tlsReferencedPaths': [], 'osminog': {'uid': 1000},
                          'mouseWebsite': {'homepageSha256': 'c' * 64}}
        self.commands = []
        self.installer_error = None
        self.concurrent_content = None
        self.reload_error = None
        self.fail_snapshot_while_candidate = False
        self.change_container_while_candidate = False

        def fresh_snapshot(*args, **kwargs):
            content = self.config.read_bytes()
            if content == self.candidate and self.fail_snapshot_while_candidate:
                raise T.GuardError('avtocena_health_not_ready')
            protected = copy.deepcopy(self.protected)
            if content == self.candidate and self.change_container_while_candidate:
                protected['container']['pid'] += 1
            info = self.config.stat()
            return {'protected': protected,
                    'mouse': {'sha256': T.sha(content), 'uid': info.st_uid, 'gid': info.st_gid,
                              'mode': stat.S_IMODE(info.st_mode)}, '_bytes': content, '_stat': info}

        def command(args, **kwargs):
            self.commands.append(args)
            if args[0] == sys.executable:
                self.config.write_bytes(self.concurrent_content or self.candidate)
                if self.installer_error:
                    raise self.installer_error
            elif args[:2] == ['systemctl', 'reload'] and self.reload_error:
                raise self.reload_error
            return b'', 0

        real_mkdtemp = tempfile.mkdtemp
        patches = [mock.patch.object(T, 'CONFIG', self.config),
                   mock.patch.object(T, 'ORIGINAL_SHA', T.sha(self.original)),
                   mock.patch.object(T, 'INSTALLER_SHA', T.sha(self.installer)),
                   mock.patch.object(T, 'snapshot', side_effect=fresh_snapshot),
                   mock.patch.object(T, 'command', side_effect=command),
                   mock.patch.object(T, 'file_manifest', return_value=self.protected['files']),
                   mock.patch.object(T, 'wait_ready', return_value={'ready': True}),
                   mock.patch.object(T.tempfile, 'mkdtemp', side_effect=lambda **kwargs:
                                     real_mkdtemp(prefix='operation-', dir=self.directory.name)),
                   mock.patch.object(T, 'nginx_inputs', return_value=([], []))]
        self.active = [patch.start() for patch in patches]
        for patch in patches:
            self.addCleanup(patch.stop)
        self.ready = self.active[6]
        self.files = self.active[5]
        self.before = fresh_snapshot()
        self.receipt = {'status': 'BLOCKED'}

    def apply(self, expected=None):
        return T.apply_transaction(self.before, self.installer, self.candidate,
                                   expected or T.manifest(self.before), self.receipt)

    def assert_restored(self):
        self.assertEqual(self.config.read_bytes(), self.original)
        info = self.config.stat()
        self.assertEqual(stat.S_IMODE(info.st_mode), 0o640)
        self.assertEqual((info.st_uid, info.st_gid),
                         (self.before['mouse']['uid'], self.before['mouse']['gid']))

    def test_readiness_failure_restores_even_when_current_health_cannot_be_snapshotted(self):
        self.fail_snapshot_while_candidate = True
        self.ready.side_effect = T.GuardError('local_https_readiness_timeout')
        with self.assertRaises(T.GuardError):
            self.apply()
        self.assert_restored()
        self.assertEqual(self.receipt['status'], 'ROLLED_BACK')
        self.assertEqual(self.commands[-2:], [['nginx', '-t'], ['systemctl', 'reload', 'nginx']])
        self.assertEqual(list(Path(self.directory.name).glob('operation-*')), [])

    def test_installer_failure_after_writing_is_rolled_back(self):
        self.installer_error = T.GuardError('installer_interrupted')
        with self.assertRaises(T.GuardError):
            self.apply()
        self.assert_restored()
        self.assertEqual(self.receipt['status'], 'ROLLED_BACK')
        self.ready.assert_not_called()

    def test_post_apply_invariant_failure_rolls_back(self):
        self.change_container_while_candidate = True
        with self.assertRaises(T.GuardError):
            self.apply()
        self.assert_restored()
        self.assertEqual(self.receipt['failure']['code'], 'protected_state_changed')
        self.assertEqual(self.receipt['status'], 'ROLLED_BACK')

    def test_unrelated_config_drift_restores_only_mouse_then_refuses_shared_reload(self):
        self.ready.side_effect = T.GuardError('local_https_readiness_timeout')
        self.files.return_value = {'/etc/nginx/other.conf': {'sha256': 'd' * 64}}
        with self.assertRaises(T.GuardError):
            self.apply()
        self.assert_restored()
        self.assertEqual(self.receipt['status'], 'ROLLBACK_FAILED')
        self.assertTrue(self.receipt['rollback']['mouseOriginalRestored'])
        self.assertEqual(self.receipt['rollback']['code'], 'rollback_reload_blocked_by_protected_file_drift')
        self.assertEqual(len(self.commands), 1)
        backup = Path(self.receipt['backupDirectory']) / 'mouse.black.conf.original'
        self.assertEqual(backup.read_bytes(), self.original)

    def test_concurrent_mouse_edit_is_not_overwritten(self):
        self.concurrent_content = b'other administrator modification\n'
        self.ready.side_effect = T.GuardError('local_https_readiness_timeout')
        with self.assertRaises(T.GuardError):
            self.apply()
        self.assertEqual(self.config.read_bytes(), self.concurrent_content)
        self.assertEqual(self.receipt['status'], 'ROLLBACK_FAILED')
        self.assertEqual(self.receipt['rollback']['code'], 'rollback_refuses_concurrent_mouse_change')
        self.assertEqual(len(self.commands), 1)

    def test_failed_recovery_reload_retains_fresh_original(self):
        self.ready.side_effect = T.GuardError('local_https_readiness_timeout')
        self.reload_error = T.GuardError('reload_failed')
        with self.assertRaises(T.GuardError):
            self.apply()
        self.assert_restored()
        self.assertEqual(self.receipt['status'], 'ROLLBACK_FAILED')
        backup = Path(self.receipt['backupDirectory']) / 'mouse.black.conf.original'
        self.assertEqual(backup.read_bytes(), self.original)

    def test_stale_manifest_cannot_invoke_installer(self):
        with self.assertRaisesRegex(T.GuardError, 'reviewed_manifest_changed'):
            self.apply('0' * 64)
        self.assert_restored()
        self.assertEqual(self.commands, [])
        self.assertEqual(list(Path(self.directory.name).glob('operation-*')), [])

    def test_verified_candidate_retains_success_and_removes_temporary_backup(self):
        self.apply()
        self.assertEqual(self.receipt['status'], 'APPLIED')
        self.assertEqual(self.config.read_bytes(), self.candidate)
        self.assertEqual(len(self.commands), 1)
        self.assertEqual(list(Path(self.directory.name).glob('operation-*')), [])


class CommandAndIncludeGuards(unittest.TestCase):
    def test_signal_exception_kills_and_reaps_child_group_before_propagation(self):
        process = mock.Mock(pid=12345)
        interruption = T.GuardError('interrupted_signal_15')
        process.communicate.side_effect = [interruption, (b'', b'')]
        with mock.patch.object(T.subprocess, 'Popen', return_value=process), \
                mock.patch.object(T.os, 'killpg') as kill:
            with self.assertRaises(T.GuardError) as result:
                T.command(['python3', '-I', 'fixture.py'])
        self.assertIs(result.exception, interruption)
        kill.assert_called_once_with(12345, signal.SIGKILL)
        self.assertEqual(process.communicate.call_count, 2)

    def test_broad_include_cannot_load_installer_backup_or_rollback_scratch(self):
        for pattern in ('/etc/nginx/conf.d/*', '/etc/nginx/conf.d/.mouse645-*'):
            content = ('# configuration file /etc/nginx/nginx.conf:\ninclude ' + pattern + ';\n'
                       '# configuration file /etc/nginx/conf.d/mouse.black.conf:\nserver {}\n')
            with self.subTest(pattern=pattern), mock.patch.object(T, 'command', return_value=(content.encode(), 0)):
                with self.assertRaisesRegex(T.GuardError, 'include_can_load_mouse'):
                    T.nginx_inputs()

    def test_normal_conf_include_and_pem_paths_are_recognized(self):
        content = ('# configuration file /etc/nginx/nginx.conf:\ninclude /etc/nginx/conf.d/*.conf;\n'
                   '# configuration file /etc/nginx/conf.d/mouse.black.conf:\n'
                   'server { ssl_certificate "/etc/example/fullchain.pem"; ssl_certificate_key /etc/example/key.pem; }\n')
        with mock.patch.object(T, 'command', return_value=(content.encode(), 0)):
            includes, paths = T.nginx_inputs()
        self.assertEqual(paths, ['/etc/example/fullchain.pem', '/etc/example/key.pem'])
        self.assertEqual(len(includes), 2)


if __name__ == '__main__':
    unittest.main()
