"""Controlled native-scope sequencing; these tests do not claim macOS execution."""
import ast
import copy
import importlib.util
import hashlib
import json
from pathlib import Path
import re
import subprocess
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


driver = load('mouse666-account-upgrade.py')
keychains = load('mouse-637-test-keychain.py')
FakeSecurity = load('test_mouse637_keychain.py').FakeSecurity


class StartupObserverPreparationTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.runner = Path(self.directory.name)
        self.root = self.runner / 'mouse665-signed-upgrade-own'
        self.root.mkdir(mode=0o700)
        self.tree = Path(__file__).resolve().parent.parent
        self.env = {'RUNNER_TEMP': str(self.runner), 'CI': 'true', 'GITHUB_ACTIONS': 'true', 'RUNNER_OS': 'macOS'}
        self.calls = []

    def backend(self, args, **options):
        self.calls.append((args, options))
        if args[0] == '/usr/bin/xcrun':
            Path(args[-1]).write_bytes(b'controlled compiler boundary')
            return SimpleNamespace(returncode=0, stderr='', stdout='')
        return SimpleNamespace(returncode=0, stderr='', stdout=json.dumps({
            'kind': 'mouse665-startup-observer', 'status': 'self-test-passed', 'selfTests': 33}))

    def test_compile_and_self_test_once_before_any_live_process_with_owned_binary_and_source_hashes(self):
        with patch.object(driver.subprocess, 'run', side_effect=self.backend):
            result = driver.prepare_startup_observer(self.tree, self.root, self.env)
        self.assertEqual(result['status'], 'prepared')
        self.assertEqual(len(self.calls), 2)
        self.assertEqual(self.calls[0][0][:3], ['/usr/bin/xcrun', 'swiftc', '-O'])
        self.assertEqual(self.calls[0][1]['timeout'], 60)
        self.assertEqual(self.calls[1][0][1:], ['--self-test'])
        self.assertEqual(self.calls[1][1]['timeout'], 5)
        # macOS can expose the same temporary root as /var and /private/var.
        # Match the owner's canonical directory without following a substituted binary.
        executable = self.root.resolve(strict=True) / 'mouse665-startup-observer'
        self.assertEqual(result['executable'], str(executable))
        self.assertFalse(executable.is_symlink())
        self.assertEqual(self.calls[0][0][-1], str(executable))
        self.assertEqual(self.calls[1][0][0], str(executable))
        self.assertEqual(executable.stat().st_mode & 0o777, 0o700)
        self.assertEqual(result['sha256'], hashlib.sha256(executable.read_bytes()).hexdigest())
        self.assertEqual(result['sourceSha256'], hashlib.sha256((self.tree / 'tools/mouse665-startup-observer.swift').read_bytes()).hexdigest())
        self.assertTrue(result['diagnosticOnly'])

    def test_runner_temp_alias_preserves_the_exact_owned_executable(self):
        alias = self.runner / 'tmp-alias'
        alias.symlink_to(self.runner, target_is_directory=True)
        self.root = alias / self.root.name
        self.env['RUNNER_TEMP'] = str(alias)
        self.test_compile_and_self_test_once_before_any_live_process_with_owned_binary_and_source_hashes()

    def test_failed_compile_or_timeout_is_diagnostic_and_never_executes_a_stale_binary(self):
        compiler = SimpleNamespace(returncode=1, stderr=str(self.tree) + ': compile error at ' + str(self.root), stdout='')
        for error in [compiler, subprocess.TimeoutExpired('xcrun', 60)]:
            with patch.object(driver.subprocess, 'run', side_effect=[error] if isinstance(error, Exception) else None,
                              return_value=error) as run:
                result = driver.prepare_startup_observer(self.tree, self.root, self.env)
            self.assertNotEqual(result['status'], 'prepared')
            self.assertEqual(run.call_count, 1)
            self.assertNotIn('executable', result)
            self.assertNotIn(str(self.tree), json.dumps(result))
            self.assertNotIn(str(self.root), json.dumps(result))

    def test_wrong_private_owner_permissions_and_old_binary_refuse_compilation(self):
        self.root.chmod(0o755)
        with patch.object(driver.subprocess, 'run', side_effect=AssertionError('must not compile')):
            self.assertEqual(driver.prepare_startup_observer(self.tree, self.root, self.env)['status'], 'unavailable')
        self.root.chmod(0o700)
        (self.root / 'mouse665-startup-observer').write_bytes(b'stale')
        with patch.object(driver.subprocess, 'run', side_effect=AssertionError('must not reuse')):
            self.assertEqual(driver.prepare_startup_observer(self.tree, self.root, self.env)['status'], 'unavailable')

    def test_failed_self_test_never_enables_observation(self):
        def run(args, **kwargs):
            answer = self.backend(args, **kwargs)
            if args[0] != '/usr/bin/xcrun':
                answer.stdout = json.dumps({'kind': 'mouse665-startup-observer', 'status': 'self-test-passed', 'selfTests': 0})
            return answer
        with patch.object(driver.subprocess, 'run', side_effect=run):
            result = driver.prepare_startup_observer(self.tree, self.root, self.env)
        self.assertEqual(result['status'], 'unavailable')
        self.assertNotIn('executable', result)

    def test_swift_api_surface_stays_read_only_and_source_is_independently_bound(self):
        source = (self.tree / 'tools/mouse665-startup-observer.swift').read_text()
        calls = set(re.findall(r'\b((?:AX|Sec|CG)[A-Za-z0-9_]+)\s*\(', source))
        allowed = {'AXIsProcessTrusted', 'AXUIElementSetMessagingTimeout', 'AXUIElementCopyAttributeValue',
                   'AXUIElementGetPid', 'AXValueGetTypeID', 'AXValueGetValue', 'AXUIElementCreateApplication',
                   'CGWindowListCopyWindowInfo', 'CGRect', 'SecCSFlags', 'SecCodeCopyGuestWithAttributes',
                   'SecRequirementCreateWithString', 'SecCodeCheckValidity', 'SecKeychainGetPath',
                   'SecKeychainCopyDefault', 'SecKeychainCopySearchList'}
        self.assertEqual(calls - allowed, set())
        self.assertNotRegex(source, r'\b(?:Process|NSAppleScript|AXObserverCreate|CGEvent|CGRequest|dlopen|dlsym)\s*\(')
        self.assertIn('alarm(UInt32(readBudgetSeconds))', source)
        self.assertLess(source.index('report["phase"] = "windows-complete"'), source.index('try selection(budget: budget)'))
        reader = load('mouse666-account-upgrade-evidence.py')
        self.assertIn('tools/mouse665-startup-observer.swift', reader.SOURCES)
        self.assertEqual(reader.source_hashes(self.tree)['tools/mouse665-startup-observer.swift'], hashlib.sha256(source.encode()).hexdigest())


def lifecycles():
    old = {'ok': True, 'nativeExit': {'code': 0, 'signal': None}, 'process': {'pid': 103},
           'registration': {'original': {'pid': 101}, 'originalExit': {'code': 0, 'signal': None},
                            'relaunched': {'pid': 102}, 'restartExit': {'code': 0, 'signal': None}, 'relaunchedQuitObserved': True}}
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
        self.events.extend(['register65', 'relaunched65', 'write65', 'replace-package', 'read66'])
        scope = self.scopes[0]
        self.assertFalse(scope.processes_exited)
        self.assertEqual(self.backend.state, {'default': str(scope.keychain), 'search': [str(scope.keychain)]})
        return lifecycles()

    def test_one_real_scope_class_encloses_four_native_lifecycles_and_restores_exact_selection(self):
        self.assertEqual(self.run_scope(self.scenario), lifecycles())
        self.assertEqual(self.events, ['register65', 'relaunched65', 'write65', 'replace-package', 'read66', 'native-empty-scan'])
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
