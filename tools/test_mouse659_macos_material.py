import importlib.util
import json
import os
from pathlib import Path
import plistlib
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch


SPEC = importlib.util.spec_from_file_location('mouse659_macos_native', Path(__file__).with_name('mouse659-macos-native.py'))
NATIVE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(NATIVE)
ENV = {'CI': 'true', 'GITHUB_ACTIONS': 'true', 'RUNNER_ENVIRONMENT': 'github-hosted', 'GITHUB_REPOSITORY': 'jeep-jim/OSMINOG',
       'GITHUB_REF': 'refs/heads/mouse/tv59-remote-desktop-off', 'GITHUB_SHA': 'a' * 40,
       'GITHUB_RUN_ID': '123', 'GITHUB_RUN_ATTEMPT': '1'}
EXECUTION = {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'}


class Preferences:
    def __init__(self, value=True, present=True):
        self.values = {'unrelatedSetting': 'retained'}
        if present:
            self.values[NATIVE.MATERIAL_KEY] = value
        self.calls, self.writes, self.native_reads = [], 0, 0
        self.failed_write = None
        self.failed_native = None
        self.native_mismatch = None

    def run(self, command, *, check, capture_output, timeout):
        assert check is True and capture_output is True and 0 < timeout <= 30
        self.calls.append(command)
        if command[:3] == ['/usr/bin/defaults', 'export', NATIVE.MATERIAL_DOMAIN]:
            assert command[3:] == ['-']
            return SimpleNamespace(stdout=plistlib.dumps(self.values))
        if command[:3] == ['/usr/bin/defaults', 'write', NATIVE.MATERIAL_DOMAIN]:
            assert command[3:5] == [NATIVE.MATERIAL_KEY, '-bool'] and command[5] in ('true', 'false')
            self.writes += 1
            self.values[NATIVE.MATERIAL_KEY] = command[5] == 'true'
            if self.failed_write == self.writes:
                raise subprocess.CalledProcessError(1, command)
            return SimpleNamespace(stdout=b'')
        if command[:3] == ['/usr/bin/defaults', 'delete', NATIVE.MATERIAL_DOMAIN]:
            assert command[3:] == [NATIVE.MATERIAL_KEY]
            del self.values[NATIVE.MATERIAL_KEY]
            return SimpleNamespace(stdout=b'')
        if command[:3] == ['/usr/bin/xcrun', 'swift', '-e']:
            assert 'NSWorkspace.shared.accessibilityDisplayShouldReduceTransparency' in command[3]
            self.native_reads += 1
            if self.failed_native == self.native_reads:
                raise subprocess.TimeoutExpired(command, timeout)
            value = self.values.get(NATIVE.MATERIAL_KEY, False)
            if self.native_mismatch == self.native_reads:
                value = not value
            return SimpleNamespace(stdout=b'true\n' if value else b'false\n')
        raise AssertionError('Unexpected command: ' + repr(command))


class MaterialFixtureTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.output = Path(self.temp.name)
        self.preferences = Preferences()
        for target in (patch.dict(os.environ, ENV, clear=True), patch.object(NATIVE.sys, 'platform', 'darwin'),
                       patch.object(NATIVE.platform, 'machine', return_value='arm64'),
                       patch.object(NATIVE.subprocess, 'run', side_effect=self.preferences.run)):
            target.start()
            self.addCleanup(target.stop)

    def receipt(self):
        return json.loads((self.output / 'material-fixture.json').read_text())

    def test_prepares_before_app_and_restores_typed_true_or_false(self):
        for original in (True, False):
            with self.subTest(original=original), patch.dict(os.environ, {
                    'GITHUB_REF': 'refs/heads/mouse/home-avatar-collection' if original else ENV['GITHUB_REF']}):
                self.preferences.values[NATIVE.MATERIAL_KEY] = original
                with NATIVE.material_fixture(self.output):
                    self.assertIs(self.preferences.values[NATIVE.MATERIAL_KEY], False)
                    self.assertIs(self.receipt()['prepared']['nativeReducedTransparency'], False)
                    self.assertFalse(self.receipt()['restorationVerified'])
                self.assertIs(self.preferences.values[NATIVE.MATERIAL_KEY], original)
                self.assertEqual(self.preferences.values['unrelatedSetting'], 'retained')
                NATIVE.verify_material_fixture(self.output, EXECUTION)

    def test_restores_key_absence_after_app_failure(self):
        del self.preferences.values[NATIVE.MATERIAL_KEY]
        with self.assertRaisesRegex(RuntimeError, 'actual app failed'):
            with NATIVE.material_fixture(self.output):
                raise RuntimeError('actual app failed')
        self.assertNotIn(NATIVE.MATERIAL_KEY, self.preferences.values)
        self.assertTrue(self.receipt()['restorationVerified'])
        self.assertEqual(self.receipt()['original'], self.receipt()['restored'])

    def test_partial_defaults_failure_restores_before_propagating(self):
        self.preferences.failed_write = 1
        with self.assertRaises(subprocess.CalledProcessError):
            with NATIVE.material_fixture(self.output):
                self.fail('App must not launch after a failed preference write')
        self.assertIs(self.preferences.values[NATIVE.MATERIAL_KEY], True)
        self.assertTrue(self.receipt()['restorationVerified'])
        with self.assertRaises(ValueError):
            NATIVE.verify_material_fixture(self.output, EXECUTION)

    def test_native_readback_mismatch_refuses_app_and_restores(self):
        self.preferences.native_mismatch = 2
        with self.assertRaisesRegex(ValueError, 'defaults and AppKit'):
            with NATIVE.material_fixture(self.output):
                self.fail('App must not launch while AppKit still reduces transparency')
        self.assertIs(self.preferences.values[NATIVE.MATERIAL_KEY], True)
        self.assertTrue(self.receipt()['restorationVerified'])
        with self.assertRaises(ValueError):
            NATIVE.verify_material_fixture(self.output, EXECUTION)

    def test_native_readback_timeout_restores(self):
        self.preferences.failed_native = 2
        with self.assertRaises(subprocess.TimeoutExpired):
            with NATIVE.material_fixture(self.output):
                self.fail('App must not launch without native readback')
        self.assertIs(self.preferences.values[NATIVE.MATERIAL_KEY], True)
        self.assertTrue(self.receipt()['restorationVerified'])

    def test_failed_restoration_is_not_success(self):
        self.preferences.failed_write = 2
        with self.assertRaises(subprocess.CalledProcessError):
            with NATIVE.material_fixture(self.output):
                pass
        self.assertFalse(self.receipt()['restorationVerified'])
        self.assertIn('restorationError', self.receipt())
        with self.assertRaises(ValueError):
            NATIVE.verify_material_fixture(self.output, EXECUTION)

    def test_invalid_type_or_unapproved_environment_never_mutates(self):
        self.preferences.values[NATIVE.MATERIAL_KEY] = 1
        with self.assertRaisesRegex(ValueError, 'not a Boolean'):
            with NATIVE.material_fixture(self.output):
                self.fail('Non-Boolean baseline must be refused')
        self.assertEqual(self.preferences.writes, 0)
        self.preferences.calls.clear()
        for field, value in [('CI', 'false'), ('GITHUB_ACTIONS', 'false'), ('RUNNER_ENVIRONMENT', 'self-hosted'),
                             ('GITHUB_ACTIONS', ''), ('RUNNER_ENVIRONMENT', ''),
                             ('GITHUB_REPOSITORY', 'someone/else'), ('GITHUB_REF', 'refs/heads/diagnostic')]:
            with self.subTest(field=field), patch.dict(os.environ, {field: value}):
                with self.assertRaises(ValueError):
                    with NATIVE.material_fixture(self.output):
                        self.fail('Unapproved environment must be refused')
        self.assertEqual(self.preferences.calls, [])

    def test_verifier_refuses_incomplete_mistyped_or_other_execution_receipts(self):
        with NATIVE.material_fixture(self.output):
            pass
        original = self.receipt()
        for change in ('prepared', 'restored', 'restorationVerified', 'execution'):
            with self.subTest(change=change):
                value = json.loads(json.dumps(original))
                if change == 'prepared':
                    value[change]['value'] = 0
                elif change == 'restored':
                    value[change]['value'] = False
                elif change == 'execution':
                    value[change]['runId'] = '124'
                else:
                    value[change] = False
                NATIVE.write(self.output / 'material-fixture.json', value)
                with self.assertRaises(ValueError):
                    NATIVE.verify_material_fixture(self.output, EXECUTION)


if __name__ == '__main__':
    unittest.main()
