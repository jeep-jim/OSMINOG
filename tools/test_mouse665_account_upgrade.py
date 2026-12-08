"""Controlled native-scope sequencing; these tests do not claim macOS execution."""
import ast
import copy
import importlib.util
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import types
import unittest
from unittest.mock import patch


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_').replace('.', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


driver = load('mouse665-account-upgrade.py')
keychains = load('mouse-637-test-keychain.py')
FakeSecurity = load('test_mouse637_keychain.py').FakeSecurity


def lifecycles():
    old = {'ok': True, 'nativeExit': {'code': 0, 'signal': None}, 'process': {'pid': 103},
           'registration': {'original': {'pid': 101}, 'originalExit': {'code': 0, 'signal': None},
                            'relaunched': {'pid': 102}, 'relaunchedQuitObserved': True}}
    new = {'ok': True, 'nativeExit': {'code': 0, 'signal': None}, 'process': {'pid': 104}}
    return old, new


class SignedScopeTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.backend, self.facts, self.scopes, self.events = FakeSecurity(), {}, [], []
        self.patch = patch.object(keychains.OwnedTestKeychain, '_guard', return_value=self.root)
        self.patch.start()
        self.addCleanup(self.patch.stop)
        self.rows, self.empty_after_exit = [], True
        self.processes = SimpleNamespace(snapshot=lambda: list(self.rows))

        def scope(receipt):
            value = keychains.OwnedTestKeychain(receipt, backend=self.backend)
            self.scopes.append(value)
            return value

        def wait_empty(processes):
            self.events.append('native-empty-scan')
            self.assertIs(processes, self.processes)
            self.assertFalse(self.scopes[0].processes_exited)
            self.assertEqual(self.backend.state['default'], str(self.scopes[0].keychain))
            return self.empty_after_exit

        def cleanup(processes, receipt):
            self.events.append('failure-cleanup')
            receipt.update(acceptance=False, noFutureRelaunchAssumed=False, observedEmpty=True)

        self.keychains = SimpleNamespace(OwnedTestKeychain=scope)
        self.helpers = SimpleNamespace(wait_mac_bundle_empty=wait_empty, cleanup_failed_mac_update=cleanup)

    def run_scope(self, scenario):
        return driver.isolated_signed_native(self.processes, self.root, self.facts, scenario,
                                             keychains=self.keychains, helpers=self.helpers)

    def scenario(self):
        self.events.extend(['register64', 'relaunched64', 'write64', 'replace-package', 'read65'])
        scope = self.scopes[0]
        self.assertFalse(scope.processes_exited)
        self.assertEqual(self.backend.state, {'default': str(scope.keychain), 'search': [str(scope.keychain)]})
        return lifecycles()

    def test_one_real_scope_class_encloses_four_native_lifecycles_and_restores_exact_selection(self):
        self.assertEqual(self.run_scope(self.scenario), lifecycles())
        self.assertEqual(self.events, ['register64', 'relaunched64', 'write64', 'replace-package', 'read65', 'native-empty-scan'])
        self.assertEqual(self.backend.state, self.backend.original)
        self.assertEqual(sum(call[0] == 'create' for call in self.backend.calls), 1)
        self.assertEqual(sum(call[0] == 'delete' for call in self.backend.calls), 1)
        self.assertTrue(self.facts['keychain']['ok'])
        self.assertTrue(self.facts['keychain']['ownedProcessesExitedBeforeRestore'])
        self.assertEqual(self.facts['keychainNativeExit']['pids'], [101, 102, 103, 104])
        self.assertEqual(json.loads((self.root / 'account-upgrade-keychain.json').read_text()), self.facts['keychain'])

    def test_existing_owned_process_refuses_keychain_activation(self):
        self.rows = [{'pid': 99}]
        with self.assertRaisesRegex(ValueError, 'must be idle'):
            self.run_scope(self.scenario)
        self.assertEqual(self.backend.calls, [])
        self.assertEqual(self.events, [])

    def test_timeout_preserves_original_failure_and_does_not_delete_keychain_after_empty_cleanup(self):
        failure = TimeoutError('sanitized installed driver timeout')

        def failed():
            self.scenario()
            raise failure

        with self.assertRaises(TimeoutError) as caught:
            self.run_scope(failed)
        self.assertIs(caught.exception, failure)
        self.assertIn('failure-cleanup', self.events)
        self.assertEqual(self.backend.state, self.backend.original)
        self.assertFalse(self.facts['keychain']['ok'])
        self.assertFalse(self.facts['keychain']['ownedProcessesExitedBeforeRestore'])
        self.assertTrue(self.scopes[0].keychain.exists())
        self.assertFalse(any(call[0] == 'delete' for call in self.backend.calls))
        self.assertNotIn('keychainNativeExit', self.facts)

    def test_reported_exit_with_remaining_helper_refuses_acceptance_and_removal(self):
        self.empty_after_exit = False
        with self.assertRaisesRegex(ValueError, 'app or helper outlived'):
            self.run_scope(self.scenario)
        self.assertFalse(self.facts['keychainNativeExit']['confirmedBeforeRestore'])
        self.assertFalse(self.facts['keychain']['ok'])
        self.assertTrue(self.scopes[0].keychain.exists())

    def test_distinct_pid_list_alone_cannot_replace_real_exit_observations(self):
        for mutation in ('abnormal-old', 'boolean-exit', 'missing-relaunch-exit', 'reused-pid', 'failed-new'):
            old, new = copy.deepcopy(lifecycles())
            if mutation == 'abnormal-old':
                old['nativeExit'] = {'code': None, 'signal': 'SIGTERM'}
            elif mutation == 'boolean-exit':
                new['nativeExit'] = {'code': False, 'signal': None}
            elif mutation == 'missing-relaunch-exit':
                old['registration']['relaunchedQuitObserved'] = False
            elif mutation == 'reused-pid':
                new['process']['pid'] = 102
            else:
                new['ok'] = False
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                driver.native_exit_facts(old, new)

    def test_package_installer_cannot_hide_a_live_predecessor_helper_by_renaming_the_bundle(self):
        for empty in (False, True):
            with self.subTest(empty=empty):
                calls, facts = [], {}
                helpers = SimpleNamespace(wait_mac_bundle_empty=lambda processes: calls.append('inspect-old-bundle') or empty)
                install = lambda: calls.append('rename-and-install') or '/owned/Applications/Mouse Browser.app'
                old, _ = lifecycles()
                if empty:
                    self.assertEqual(driver.replace_closed_predecessor(self.processes, old, facts, install, helpers=helpers), '/owned/Applications/Mouse Browser.app')
                    self.assertEqual(calls, ['inspect-old-bundle', 'rename-and-install'])
                    self.assertEqual(facts['predecessorExitBeforeReplacement']['pid'], 103)
                else:
                    with self.assertRaisesRegex(ValueError, 'must exit before package replacement'):
                        driver.replace_closed_predecessor(self.processes, old, facts, install, helpers=helpers)
                    self.assertEqual(calls, ['inspect-old-bundle'])
                    self.assertEqual(facts, {})


class OwnerCleanupDependencyTests(unittest.TestCase):
    def test_actual_owner_finally_can_resolve_the_retained_cleanup_export(self):
        # Evaluate the exact dependency lookup from the real owner's finally,
        # without invoking its cleanup function or any OS signal operation.
        owner = load('mouse665-owner-native.py')
        source = Path(owner.__file__).read_text()
        calls = []
        for node in ast.walk(ast.parse(source)):
            if isinstance(node, ast.Try):
                for statement in node.finalbody:
                    calls.extend(candidate for candidate in ast.walk(statement)
                                 if isinstance(candidate, ast.Call) and isinstance(candidate.func, ast.Attribute)
                                 and candidate.func.attr == 'stop_owned_native')
        self.assertEqual(len(calls), 1, 'one actual owner-finally cleanup dependency must be retained')
        lookup = compile(ast.fix_missing_locations(ast.Expression(calls[0].func)), owner.__file__, 'eval')
        with patch.object(driver.os, 'kill', side_effect=AssertionError('This dependency check must not signal a process')):
            resolved = eval(lookup, {'load': owner.load})
            self.assertTrue(callable(resolved))
            self.assertEqual(resolved.__name__, 'stop_owned_native')
            # Negative control reproduces Source8's missing public export while
            # preserving the caller's real lookup and the remaining scope code.
            missing = types.ModuleType('missing_owner_cleanup_export')
            missing.__file__ = driver.__file__
            module = ast.parse(Path(driver.__file__).read_text())
            module.body = [node for node in module.body if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
                           or node.name != 'stop_owned_native']
            exec(compile(module, driver.__file__, 'exec'), missing.__dict__)
            with self.assertRaisesRegex(AttributeError, 'stop_owned_native'):
                eval(lookup, {'load': lambda name: missing if name == 'mouse665-account-upgrade.py' else self.fail('unexpected dependency')})


if __name__ == '__main__':
    unittest.main()
