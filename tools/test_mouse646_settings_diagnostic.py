"""Real disposable child-process cleanup before the synthetic keychain restore."""
import importlib.util
import os
from pathlib import Path
import unittest
import test_mouse637_keychain as fixtures

SPEC = importlib.util.spec_from_file_location('scoped_diagnostic', Path(__file__).with_name('mouse-646-settings-diagnostic.py'))
D = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(D)


class OwnedDriverTests(unittest.TestCase):
    setUp = fixtures.ScopeTests.setUp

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

    def test_independent_inventory_failure_does_not_confirm_scope_exit(self):
        backend, facts, K = fixtures.FakeSecurity(), {}, fixtures.K
        def independent_inventory():
            raise RuntimeError('Owned native bundle inventory remained nonempty')
        with self.assertRaises(RuntimeError):
            with K.OwnedTestKeychain(self.receipt, backend=backend) as scope:
                D.run_owned_driver([K.sys.executable, '-c', 'pass'], dict(os.environ),
                                   self.root / 'driver.log', 5, scope, facts, independent_inventory)
        self.assertTrue(facts['processGroupExited'])
        self.assertEqual(backend.state, backend.original)
        self.assertTrue(backend.created.exists())


if __name__ == '__main__':
    unittest.main()
