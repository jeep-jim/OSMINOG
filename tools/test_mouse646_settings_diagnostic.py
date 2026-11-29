"""Real disposable child-process cleanup before the synthetic keychain restore."""
import importlib.util
import os
from pathlib import Path
import unittest
from types import SimpleNamespace
import test_mouse637_keychain as fixtures

SPEC = importlib.util.spec_from_file_location('scoped_diagnostic', Path(__file__).with_name('mouse-646-settings-diagnostic.py'))
D = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(D)


class OwnedDriverTests(unittest.TestCase):
    setUp = fixtures.ScopeTests.setUp

    def test_imported_native_process_inventory_is_available(self):
        # This dependency must be present in the committed diagnostic tree,
        # rather than only in another checkout's unfinished source changes.
        inventory = D.P.MacOwnedUpdateProcesses
        self.assertTrue(callable(inventory))
        self.assertTrue(callable(inventory.snapshot))

    def test_actual_child_exit_is_confirmed_before_restoration(self):
        backend, facts, K = fixtures.FakeSecurity(), {}, fixtures.K
        with K.OwnedTestKeychain(self.receipt, backend=backend) as scope:
            D.run_owned_driver([K.sys.executable, '-c', 'pass'], dict(os.environ), self.root / 'driver.log', 5, scope, facts)
            self.assertTrue(facts['processGroupExited'])
            self.assertEqual(facts['exitCode'], 0)
        self.assertEqual(backend.state, backend.original)

    def test_timeout_cleans_actual_owned_descendant_before_restoration(self):
        backend, facts, K = fixtures.FakeSecurity(), {}, fixtures.K
        code = 'import subprocess,sys,time; p=subprocess.Popen([sys.executable,"-c","import time; time.sleep(30)"]); print(p.pid,flush=True); time.sleep(30)'
        with self.assertRaisesRegex(RuntimeError, 'unchanged deadline'):
            with K.OwnedTestKeychain(self.receipt, backend=backend) as scope:
                D.run_owned_driver([K.sys.executable, '-c', code], dict(os.environ), self.root / 'driver.log', .3, scope, facts)
        self.assertTrue(facts['timeout']); self.assertTrue(facts['processGroupExited'])
        self.assertIn('SIGTERM', facts['cleanupSignals'])
        self.assertEqual(D.live_group(facts['processGroup']), [])
        self.assertEqual(backend.state, backend.original)
        self.assertFalse(backend.created.exists())

    def test_detached_native_helper_prevents_keychain_deletion(self):
        backend, K = fixtures.FakeSecurity(), fixtures.K
        facts = {'driver': {'processGroupExited': True}, 'nativeProcessInventory': {}}
        processes = SimpleNamespace(snapshot=lambda: [{'pid': 43210}])
        with self.assertRaisesRegex(RuntimeError, 'owned-process-exit-unverified'):
            with K.OwnedTestKeychain(self.receipt, backend=backend) as scope:
                D.confirm_native_exit(processes, scope, facts)
        self.assertEqual(backend.state, backend.original)
        self.assertTrue(backend.created.exists())
        self.assertEqual(facts['nativeProcessInventory']['afterDriver'], [{'pid': 43210}])

    def test_failed_native_inventory_cannot_confirm_keychain_deletion(self):
        backend, K = fixtures.FakeSecurity(), fixtures.K
        facts = {'driver': {'processGroupExited': True}, 'nativeProcessInventory': {}}
        def fail():
            raise RuntimeError('native inventory unavailable')
        processes = SimpleNamespace(snapshot=fail)
        with self.assertRaisesRegex(RuntimeError, 'owned-process-exit-unverified'):
            with K.OwnedTestKeychain(self.receipt, backend=backend) as scope:
                D.confirm_native_exit(processes, scope, facts)
        self.assertEqual(backend.state, backend.original)
        self.assertTrue(backend.created.exists())

    def test_group_and_native_exit_together_allow_owned_keychain_cleanup(self):
        backend, K = fixtures.FakeSecurity(), fixtures.K
        facts = {'driver': {'processGroupExited': True}, 'nativeProcessInventory': {}}
        with K.OwnedTestKeychain(self.receipt, backend=backend) as scope:
            D.confirm_native_exit(SimpleNamespace(snapshot=lambda: []), scope, facts)
        self.assertEqual(backend.state, backend.original)
        self.assertFalse(backend.created.exists())


if __name__ == '__main__':
    unittest.main()
