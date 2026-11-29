"""Deterministic scope/restoration failures; these are not native macOS evidence."""
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import traceback
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location('test_keychain', Path(__file__).with_name('mouse-637-test-keychain.py'))
K = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(K)


class FakeSecurity:
    def __init__(self):
        self.original = {'default': '/original/login.keychain-db',
                         'search': ['/original/First with spaces.keychain-db', '/original/login.keychain-db']}
        self.state = {'default': self.original['default'], 'search': list(self.original['search'])}
        self.calls, self.fail, self.created, self.password = [], None, None, None

    def snapshot(self):
        self.calls.append(('snapshot',))
        return {'default': self.state['default'], 'search': list(self.state['search'])}

    def create(self, path, password):
        self.calls.append(('create', str(path)))
        self.created, self.password = path, password
        path.write_bytes(b'synthetic keychain bytes')
        self.state['search'].append(str(path))
        if self.fail == 'create':
            raise K.SecurityCommandError('create-keychain', code=1)

    def unlock(self, path, password):
        assert password == self.password and path == self.created
        self.calls.append(('unlock', str(path)))

    def default(self, path):
        path = str(path)
        self.calls.append(('default', path))
        if self.fail == 'restore-default' and path == self.original['default']:
            raise K.SecurityCommandError('default-keychain', code=-9)
        self.state['default'] = path

    def search(self, paths):
        paths = list(map(str, paths))
        self.calls.append(('search', paths))
        if self.fail == 'restore-search' and paths == self.original['search']:
            raise RuntimeError('synthetic restore failure')
        if self.fail == 'select-search' and paths == [str(self.created)]:
            raise RuntimeError('synthetic activation failure')
        self.state['search'] = paths

    def delete(self, path):
        assert path == self.created
        assert self.state == self.original
        self.calls.append(('delete', str(path)))
        path.unlink()
        if self.fail == 'delete-side-effect':
            self.state['search'] = []


class ScopeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.receipt = self.root / 'keychain.json'
        self.env = {'CI': 'true', 'GITHUB_ACTIONS': 'true', 'RUNNER_OS': 'macOS', 'RUNNER_TEMP': str(self.root)}
        self.envpatch = patch.dict(os.environ, self.env, clear=True)
        self.envpatch.start(); self.addCleanup(self.envpatch.stop)
        self.platformpatch = patch.object(K.sys, 'platform', 'darwin')
        self.platformpatch.start(); self.addCleanup(self.platformpatch.stop)

    def test_scope_isolates_only_created_keychain_and_restores_exact_order_before_delete(self):
        backend = FakeSecurity()
        with K.OwnedTestKeychain(self.receipt, backend=backend) as scope:
            self.assertEqual(backend.state, {'default': str(scope.keychain), 'search': [str(scope.keychain)]})
            self.assertEqual(scope.keychain.stat().st_mode & 0o777, 0o600)
            self.assertEqual(scope.directory.stat().st_mode & 0o777, 0o700)
        self.assertEqual(backend.state, backend.original)
        self.assertFalse(backend.created.exists())
        facts = json.loads(self.receipt.read_text())
        self.assertTrue(facts['ok']); self.assertTrue(facts['restoredAfterRemoval'])
        self.assertEqual(facts['originalSearchCount'], 2)
        self.assertNotIn(backend.password, self.receipt.read_text())
        self.assertNotIn('/original/', self.receipt.read_text())
        self.assertEqual([c[0] for c in backend.calls][-5:], ['default', 'search', 'snapshot', 'delete', 'snapshot'])

    def test_test_failure_still_restores_and_removes_only_owned_keychain(self):
        backend = FakeSecurity()
        with self.assertRaisesRegex(ValueError, 'synthetic scenario failed'):
            with K.OwnedTestKeychain(self.receipt, backend=backend):
                raise ValueError('synthetic scenario failed')
        self.assertEqual(backend.state, backend.original)
        self.assertFalse(backend.created.exists())
        facts = json.loads(self.receipt.read_text())
        self.assertFalse(facts['scenarioSucceeded']); self.assertFalse(facts['ok']); self.assertTrue(facts['cleanupSucceeded'])

    def test_create_failure_already_changed_search_list_and_must_restore(self):
        backend = FakeSecurity(); backend.fail = 'create'
        with self.assertRaisesRegex(RuntimeError, 'activation failed at create-owned-keychain'):
            with K.OwnedTestKeychain(self.receipt, backend=backend):
                self.fail('body must not run')
        self.assertEqual(backend.state, backend.original)
        self.assertFalse(backend.created.exists())
        facts = json.loads(self.receipt.read_text())
        self.assertFalse(facts['ok'])
        self.assertEqual(facts['activationError']['code'], 1)
        self.assertFalse(facts['activationError']['timeout'])

    def test_partial_activation_failure_restores_default_and_search(self):
        backend = FakeSecurity(); backend.fail = 'select-search'
        with self.assertRaisesRegex(RuntimeError, 'activation failed'):
            with K.OwnedTestKeychain(self.receipt, backend=backend):
                self.fail('body must not run')
        self.assertEqual(backend.state, backend.original)
        self.assertFalse(backend.created.exists())

    def test_both_restorations_are_attempted_and_failed_selection_prevents_delete(self):
        for failure in ['restore-default', 'restore-search']:
            with self.subTest(failure=failure):
                backend = FakeSecurity()
                with self.assertRaisesRegex(RuntimeError, 'cleanup failed'):
                    with K.OwnedTestKeychain(self.receipt, backend=backend):
                        backend.fail = failure
                self.assertTrue(backend.created.exists())
                self.assertNotIn('delete', [c[0] for c in backend.calls])
                self.assertIn(('default', backend.original['default']), backend.calls)
                self.assertIn(('search', backend.original['search']), backend.calls)
                facts = json.loads(self.receipt.read_text())
                self.assertFalse(facts['ok'])
                if failure == 'restore-default':
                    self.assertEqual(facts['cleanupDiagnostics'][0]['code'], -9)
                    self.assertFalse(facts['cleanupDiagnostics'][0]['timeout'])

    def test_unverified_process_exit_restores_but_retains_owned_keychain_and_fails(self):
        backend = FakeSecurity()
        with self.assertRaisesRegex(RuntimeError, 'owned-process-exit-unverified'):
            with K.OwnedTestKeychain(self.receipt, backend=backend) as scope:
                scope.processes_started()
        self.assertEqual(backend.state, backend.original)
        self.assertTrue(backend.created.exists())
        self.assertFalse(json.loads(self.receipt.read_text())['ownedProcessesExitedBeforeRestore'])

    def test_confirmed_process_cleanup_precedes_restoration_and_removal(self):
        backend = FakeSecurity()
        with K.OwnedTestKeychain(self.receipt, backend=backend) as scope:
            scope.processes_started()
            backend.calls.append(('owned-process-cleanup-complete',))
            scope.confirm_processes_exited()
        tags = [c[0] for c in backend.calls]
        self.assertLess(tags.index('owned-process-cleanup-complete'), tags.index('delete'))
        self.assertTrue(json.loads(self.receipt.read_text())['ownedProcessesExitedBeforeRestore'])

    def test_delete_side_effect_is_detected_repaired_and_not_reported_as_success(self):
        backend = FakeSecurity()
        with self.assertRaisesRegex(RuntimeError, 'post-removal-readback'):
            with K.OwnedTestKeychain(self.receipt, backend=backend):
                backend.fail = 'delete-side-effect'
        self.assertEqual(backend.state, backend.original)
        facts = json.loads(self.receipt.read_text())
        self.assertTrue(facts['restoredAfterRepair']); self.assertFalse(facts['ok'])

    def test_non_ci_or_unowned_receipt_never_runs_security(self):
        for key, value in [('CI', 'false'), ('GITHUB_ACTIONS', 'false'), ('RUNNER_OS', 'Linux'), ('RUNNER_TEMP', '')]:
            backend = FakeSecurity()
            with self.subTest(key=key), patch.dict(os.environ, {key: value}), self.assertRaises(RuntimeError):
                with K.OwnedTestKeychain(self.receipt, backend=backend):
                    pass
            self.assertEqual(backend.calls, [])

    def test_changed_owned_file_cannot_delete_foreign_data(self):
        backend = FakeSecurity(); foreign = self.root / 'foreign'; foreign.write_text('unchanged')
        with self.assertRaisesRegex(RuntimeError, 'remove-owned-keychain'):
            with K.OwnedTestKeychain(self.receipt, backend=backend) as scope:
                scope.keychain.unlink(); scope.keychain.symlink_to(foreign)
        self.assertEqual(foreign.read_text(), 'unchanged')
        self.assertNotIn('delete', [c[0] for c in backend.calls])
        self.assertEqual(backend.state, backend.original)

    def test_owned_workspace_receipt_does_not_move_keychain_out_of_runner_temp(self):
        with tempfile.TemporaryDirectory() as workspace, patch.dict(os.environ, {'GITHUB_WORKSPACE': workspace}):
            backend = FakeSecurity(); report = Path(workspace) / 'keychain.json'
            with K.OwnedTestKeychain(report, backend=backend) as scope:
                self.assertTrue(scope.keychain.is_relative_to(self.root.resolve()))
                self.assertFalse(scope.keychain.is_relative_to(Path(workspace).resolve()))
            self.assertTrue(json.loads(report.read_text())['ok'])


class CLITests(unittest.TestCase):
    def test_path_parser_preserves_literal_spaces_and_rejects_malformed_output(self):
        self.assertEqual(K.SecurityCLI.paths('    "/one with spaces/login.keychain-db"\n    "/second.keychain-db"\n'),
                         ['/one with spaces/login.keychain-db', '/second.keychain-db'])
        for value in ['/unquoted', '"relative"', '"/unclosed', '"/a" "/b"', '"/bad\x00path"']:
            with self.subTest(value=value), self.assertRaises(RuntimeError):
                K.SecurityCLI.paths(value)

    def test_password_and_full_argv_never_escape_failure_or_timeout(self):
        password = 'synthetic-passphrase-not-in-output'
        argv = ['/usr/bin/security', 'create-keychain', '-p', password, '/owned/test.keychain-db']
        errors = [subprocess.CalledProcessError(7, argv, output=password, stderr=password),
                  subprocess.TimeoutExpired(argv, 5, output=password, stderr=password)]
        for error in errors:
            with self.subTest(kind=type(error).__name__), patch.object(K.subprocess, 'run', side_effect=error):
                try:
                    K.SecurityCLI().create(Path('/owned/test.keychain-db'), password)
                except K.SecurityCommandError:
                    rendered = traceback.format_exc()
                    self.assertNotIn(password, rendered); self.assertNotIn(repr(argv), rendered)
                else:
                    self.fail('Expected sanitized failure')
        result = subprocess.CompletedProcess(argv, 7, stdout=password, stderr=password)
        with patch.object(K.subprocess, 'run', return_value=result), self.assertRaises(K.SecurityCommandError) as caught:
            K.SecurityCLI().create(Path('/owned/test.keychain-db'), password)
        self.assertEqual(caught.exception.code, 7)
        self.assertNotIn(password, str(caught.exception))


if __name__ == '__main__':
    unittest.main()
