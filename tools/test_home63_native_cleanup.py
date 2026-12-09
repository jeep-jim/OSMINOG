"""Refuse success when evidence collection fails; preserve the original error."""
import ast
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch


SPEC = importlib.util.spec_from_file_location('home62_cleanup_test',
                                             Path(__file__).with_name('mouse663-android-native.py'))
NATIVE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(NATIVE)


class Cleanup(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='home62-cleanup-')
        self.addCleanup(self.temp.cleanup)
        self.output = Path(self.temp.name)
        self.calls = []

    def command(self, *args, **kwargs):
        self.calls.append(args)
        return subprocess.CompletedProcess(args, 0, '<fixture/>\n')

    def capture(self, *args, **kwargs):
        return subprocess.CompletedProcess(args, 0, b'\x89PNG\r\n\x1a\nfixture')

    def read_receipt(self):
        return json.loads((self.output / 'receipt.json').read_text())

    def test_actual_scheduler_stops_known_blockers_and_preserves_all_success_gates(self):
        # Execute the real gate and scheduling statements without booting an AVD.
        # Stub only test operations and diagnostic transport; existing tests below
        # exercise the real checkpoint/final-collection failure behavior.
        module = ast.parse(Path(NATIVE.__file__).read_text())
        main = next(node for node in module.body if isinstance(node, ast.FunctionDef) and node.name == 'main')
        gate = next(node for node in main.body if isinstance(node, ast.FunctionDef) and node.name == 'gate')
        run = next(node for node in main.body if isinstance(node, ast.Try))
        first = next(index for index, node in enumerate(run.body)
                     if isinstance(node, ast.Expr) and isinstance(node.value, ast.Call)
                     and isinstance(node.value.func, ast.Name) and node.value.func.id == 'gate')
        scheduler = compile(ast.Module(body=[gate, *run.body[first:]], type_ignores=[]), NATIVE.__file__, 'exec')
        operations = [node.name for node in main.body if isinstance(node, ast.FunctionDef) and node.name != 'gate']
        cases = (({'viewport63_tests'}, False, False),
                 ({'previews63_tests'}, False, False),
                 ({'pull_refresh63_tests'}, False, False),
                 ({'glass_motion63_tests'}, False, False),
                 ({'shorts_viewport_tests'}, False, False),
                 ({'tv_tests'}, False, False),
                 ({'glass_tests'}, True, True),
                 ({'layout_tests', 'home_tests'}, True, False),
                 ({'media_playback_tests'}, False, False),
                 ({'chrome_tests'}, False, False),
                 (set(), True, True))
        for rejected, retained_expected, restart_expected in cases:
            with self.subTest(rejected=sorted(rejected)):
                entered, checkpoints, failures = [], [], []
                receipt = {'passed': False}

                def operation(name):
                    def run_operation():
                        entered.append(name)
                        if name in rejected:
                            raise AssertionError('Owned scheduler failure fixture')
                    return run_operation

                scope = {'args': SimpleNamespace(output=self.output), 'package': 'black.mouse.home.debug',
                         'receipt': receipt, 'failures': failures, 'time': NATIVE.time,
                         'checkpoint_failed_stage': lambda _out, _pkg, _receipt, _failures, stage: checkpoints.append(stage),
                         **{name: operation(name) for name in operations}}
                with contextlib.redirect_stdout(io.StringIO()):
                    if rejected:
                        with self.assertRaises(AssertionError):
                            exec(scheduler, scope)
                    else:
                        exec(scheduler, scope)
                self.assertEqual('home_tests' in entered, retained_expected)
                self.assertEqual('update_button_tests' in entered, retained_expected)
                self.assertEqual('process_restart' in entered, restart_expected)
                self.assertEqual(receipt['passed'], not rejected)
                self.assertEqual(checkpoints, failures)
                self.assertEqual(bool(failures), bool(rejected))
                self.assertEqual(receipt['failedStages'], failures)
                new_early_gates = [('glass_motion63_tests', 'glass-motion63'),
                                   ('viewport63_tests', 'viewport63'),
                                   ('previews63_tests', 'previews63'),
                                   ('pull_refresh63_tests', 'pull-refresh63')]
                for index, (operation_name, stage_name) in enumerate(new_early_gates):
                    if rejected == {operation_name}:
                        self.assertEqual(entered, ['welcome_tests', 'avatar_tests', 'chrome_tests'] +
                                         [name for name, _ in new_early_gates[:index + 1]])
                        self.assertEqual(failures, [stage_name])
                if rejected == {'shorts_viewport_tests'}:
                    self.assertNotIn('tv_tests', entered)
                    self.assertNotIn('media_playback_tests', entered)
                if rejected == {'tv_tests'}:
                    self.assertNotIn('media_playback_tests', entered)
                if not rejected:
                    expected = ['welcome_tests', 'avatar_tests', 'chrome_tests',
                                'glass_motion63_tests', 'viewport63_tests', 'previews63_tests',
                                'pull_refresh63_tests',
                                'shorts_viewport_tests', 'tv_tests', 'media_playback_tests',
                                'prompt_presentation_tests', 'glass_tests', 'layout_tests',
                                'boundary_tests', 'search_tests', 'home_tests', 'process_restart',
                                'credential_tests', 'web_file_tests', 'icon_tests',
                                'update_policy_tests', 'durability_tests', 'flash_process_restart',
                                'flash_tests', 'update_button_tests']
                    self.assertEqual(entered, expected)

    def test_failed_stage_snapshot_cannot_claim_success_or_mutate_the_running_receipt(self):
        receipt = {'passed': True, 'welcomeTests': 3, 'physicalPhoneVerified': False}
        failures = ['shorts-viewport', 'media-playback']
        def command(*args, **kwargs):
            self.assertEqual(kwargs, {'timeout': 30, 'check': False})
            self.assertEqual(args[:2], ('adb', 'pull'))
            return self.command(*args, **kwargs)
        with patch.object(NATIVE, 'command', command):
            NATIVE.checkpoint_failed_stage(self.output, 'black.mouse.home.debug', receipt, failures, 'media-playback')
        snapshot = self.read_receipt()
        self.assertFalse(snapshot['passed'])
        self.assertFalse(snapshot['diagnosticsComplete'])
        self.assertTrue(snapshot['diagnosticCheckpointOnly'])
        self.assertEqual(snapshot['failedStages'], ['shorts-viewport', 'media-playback'])
        self.assertEqual(snapshot['welcomeTests'], 3)
        self.assertEqual(receipt, {'passed': True, 'welcomeTests': 3, 'physicalPhoneVerified': False})
        self.assertEqual(failures, ['shorts-viewport', 'media-playback'])
        self.assertEqual(len(self.calls), 1)

    def test_failed_stage_pull_timeout_keeps_original_failure_and_thirty_second_bound(self):
        original = AssertionError('original Shorts assertion failed')
        failures = ['shorts-viewport']
        def command(*args, **kwargs):
            self.assertEqual(kwargs, {'timeout': 30, 'check': False})
            raise subprocess.TimeoutExpired(['adb', 'fixture-private-command-data'], 30)
        with patch.object(NATIVE, 'command', command):
            with self.assertRaises(AssertionError) as raised:
                try:
                    raise original
                finally:
                    NATIVE.checkpoint_failed_stage(self.output, 'black.mouse.home.debug',
                                                   {'passed': False}, failures, 'shorts-viewport')
        self.assertIs(raised.exception, original)
        self.assertEqual(self.read_receipt()['failedStages'], ['shorts-viewport'])
        self.assertFalse(self.read_receipt()['passed'])
        raw = (self.output / 'shorts-viewport-diagnostic-checkpoint.json').read_text()
        record = json.loads(raw)
        self.assertEqual(record['pullTimeoutSeconds'], 30)
        self.assertEqual(record['observations'][-1], {'operation': 'pull-owned-native-fixtures',
                         'completed': False, 'errorType': 'TimeoutExpired'})
        self.assertNotIn('fixture-private-command-data', raw)

    def test_success_preserves_native_result_after_all_original_operations(self):
        receipt = {'passed': True, 'welcomeTests': 3, 'physicalPhoneVerified': False}
        with patch.object(NATIVE, 'command', self.command), patch.object(NATIVE.subprocess, 'run', self.capture):
            NATIVE.finish_native_diagnostics(self.output, 'black.mouse.home.debug', receipt, [], None)
        result = self.read_receipt()
        self.assertTrue(result['passed'])
        self.assertTrue(result['diagnosticsComplete'])
        self.assertEqual(result['welcomeTests'], 3)
        self.assertEqual(result['failedStages'], [])
        self.assertEqual(result['diagnosticFailures'], [])
        self.assertEqual(len(self.calls), 5)
        self.assertTrue((self.output / 'runtime-errors.txt').is_file())
        self.assertTrue((self.output / 'final-window.png').is_file())

    def test_original_assertion_survives_the_observed_logcat_timeout(self):
        original = AssertionError('actual glass group failed')
        def command(*args, **kwargs):
            if args[:3] == ('adb', 'logcat', '-d'):
                raise subprocess.TimeoutExpired(['adb', 'fixture-sensitive'], 30)
            return self.command(*args, **kwargs)
        with patch.object(NATIVE, 'command', command), patch.object(NATIVE.subprocess, 'run', self.capture):
            with self.assertRaises(AssertionError) as raised:
                try:
                    raise original
                finally:
                    NATIVE.finish_native_diagnostics(self.output, 'black.mouse.home.debug',
                                                     {'passed': False}, ['glass'], None)
        self.assertIs(raised.exception, original)
        result = self.read_receipt()
        self.assertFalse(result['passed'])
        self.assertEqual(result['failedStages'], ['glass', 'diagnostics'])
        self.assertEqual(result['diagnosticFailures'], [
            {'operation': 'final-runtime-errors', 'errorType': 'TimeoutExpired'}])
        record = (self.output / 'diagnostic-collection.json').read_text()
        self.assertTrue(json.loads(record)['primaryFailureActive'])
        self.assertNotIn('fixture-sensitive', record)

    def test_timeout_after_success_still_fails_and_writes_receipt(self):
        def command(*args, **kwargs):
            if args[:3] == ('adb', 'logcat', '-d'):
                raise subprocess.TimeoutExpired(args, 30)
            return self.command(*args, **kwargs)
        with patch.object(NATIVE, 'command', command), patch.object(NATIVE.subprocess, 'run', self.capture):
            with self.assertRaisesRegex(AssertionError, 'Native diagnostic collection failed'):
                NATIVE.finish_native_diagnostics(self.output, 'black.mouse.home.debug',
                                                 {'passed': True}, [], None)
        result = self.read_receipt()
        self.assertFalse(result['passed'])
        self.assertFalse(result['diagnosticsComplete'])
        self.assertEqual(result['failedStages'], ['diagnostics'])

    def test_early_pull_timeout_does_not_skip_later_capture_or_receipt(self):
        def command(*args, **kwargs):
            if args[:2] == ('adb', 'pull'):
                raise subprocess.TimeoutExpired(args, 120)
            return self.command(*args, **kwargs)
        with patch.object(NATIVE, 'command', command), patch.object(NATIVE.subprocess, 'run', self.capture):
            with self.assertRaisesRegex(AssertionError, 'pull-native-screens'):
                NATIVE.finish_native_diagnostics(self.output, 'black.mouse.home.debug',
                                                 {'passed': True}, [], None)
        self.assertTrue((self.output / 'runtime-errors.txt').is_file())
        self.assertTrue((self.output / 'final-window.png').is_file())
        self.assertEqual(len(self.calls), 4)
        self.assertFalse(self.read_receipt()['passed'])

    def test_unexpected_environment_capture_error_prevents_acceptance(self):
        class Environment:
            def stop(self):
                return {'errors': [{'kind': 'unexpected_child_exit'}]}
        with patch.object(NATIVE, 'command', self.command), patch.object(NATIVE.subprocess, 'run', self.capture):
            with self.assertRaisesRegex(AssertionError, 'stop-environment-capture'):
                NATIVE.finish_native_diagnostics(self.output, 'black.mouse.home.debug',
                                                 {'passed': True}, [], Environment())
        self.assertTrue((self.output / 'runtime-errors.txt').is_file())
        self.assertFalse(self.read_receipt()['passed'])

    def test_bounded_environment_capture_is_not_a_native_pass(self):
        class Environment:
            def stop(self):
                return {'errors': [], 'stopReason': 'time_limit', 'coverageComplete': False}
        with patch.object(NATIVE, 'command', self.command), patch.object(NATIVE.subprocess, 'run', self.capture):
            NATIVE.finish_native_diagnostics(self.output, 'black.mouse.home.debug',
                                             {'passed': False}, ['welcome'], Environment())
        result = self.read_receipt()
        self.assertFalse(result['passed'])
        self.assertEqual(result['failedStages'], ['welcome'])

    def test_initial_receipt_write_failure_preserves_primary_and_continues(self):
        original = AssertionError('original native failure')
        write_text = Path.write_text
        receipt_writes = []
        def write(path, *args, **kwargs):
            if path == self.output / 'receipt.json':
                receipt_writes.append(path)
                if len(receipt_writes) == 1:
                    raise OSError('fixture-private-write-error')
            return write_text(path, *args, **kwargs)
        with patch.object(NATIVE, 'command', self.command), patch.object(NATIVE.subprocess, 'run', self.capture), patch.object(Path, 'write_text', write):
            with self.assertRaises(AssertionError) as raised:
                try:
                    raise original
                finally:
                    NATIVE.finish_native_diagnostics(self.output, 'black.mouse.home.debug',
                                                     {'passed': False}, ['glass'], None)
        self.assertIs(raised.exception, original)
        self.assertEqual(len(receipt_writes), 2)
        self.assertTrue((self.output / 'runtime-errors.txt').is_file())
        result = self.read_receipt()
        self.assertFalse(result['passed'])
        self.assertEqual(result['diagnosticFailures'], [{'operation': 'initial-receipt', 'errorType': 'OSError'}])
        self.assertNotIn('fixture-private-write-error', (self.output / 'receipt.json').read_text())

    def test_collection_record_write_failure_still_attempts_final_receipt(self):
        write_text = Path.write_text
        def write(path, *args, **kwargs):
            if path == self.output / 'diagnostic-collection.json':
                raise OSError('fixture write failed')
            return write_text(path, *args, **kwargs)
        with patch.object(NATIVE, 'command', self.command), patch.object(NATIVE.subprocess, 'run', self.capture), patch.object(Path, 'write_text', write):
            with self.assertRaisesRegex(AssertionError, 'diagnostic-collection-record'):
                NATIVE.finish_native_diagnostics(self.output, 'black.mouse.home.debug',
                                                 {'passed': True}, [], None)
        result = self.read_receipt()
        self.assertFalse(result['passed'])
        self.assertEqual(result['diagnosticFailures'], [
            {'operation': 'diagnostic-collection-record', 'errorType': 'OSError'}])

    def test_final_receipt_write_failure_keeps_pending_false_and_primary(self):
        original = AssertionError('original native failure')
        write_text = Path.write_text
        receipt_writes = []
        def write(path, *args, **kwargs):
            if path == self.output / 'receipt.json':
                receipt_writes.append(path)
                if len(receipt_writes) == 2:
                    raise OSError('fixture final write failed')
            return write_text(path, *args, **kwargs)
        with patch.object(NATIVE, 'command', self.command), patch.object(NATIVE.subprocess, 'run', self.capture), patch.object(Path, 'write_text', write):
            with self.assertRaises(AssertionError) as raised:
                try:
                    raise original
                finally:
                    NATIVE.finish_native_diagnostics(self.output, 'black.mouse.home.debug',
                                                     {'passed': False}, ['glass'], None)
        self.assertIs(raised.exception, original)
        self.assertEqual(len(receipt_writes), 2)
        self.assertFalse(self.read_receipt()['passed'])
        self.assertTrue((self.output / 'diagnostic-collection.json').is_file())


if __name__ == '__main__':
    unittest.main()
