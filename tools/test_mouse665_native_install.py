"""Bounded fixture cleanup; synthetic subprocesses are not native acceptance."""
import importlib.util
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch


def load():
    spec = importlib.util.spec_from_file_location('mouse665_install_test', Path(__file__).with_name('mouse665-macos-core.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class FixtureDetach(unittest.TestCase):
    def exercise(self, outcomes):
        module, clock, calls, sleeps = load(), [100.0], [], []
        mount = Path('/owned-fixture/mount')
        def run(argv, *, check, timeout):
            self.assertTrue(check)
            self.assertEqual(argv, ['/usr/bin/hdiutil', 'detach', str(mount)])
            self.assertGreater(timeout, 0)
            self.assertLessEqual(clock[0] + timeout, 130.0)
            calls.append({'at': clock[0], 'timeout': timeout})
            seconds, result = outcomes.pop(0)
            clock[0] += seconds
            if result == 'timeout':
                raise subprocess.TimeoutExpired(argv, timeout)
            if result:
                raise subprocess.CalledProcessError(result, argv)
            return subprocess.CompletedProcess(argv, 0)
        def sleep(seconds):
            sleeps.append(seconds)
            clock[0] += seconds
        with patch.object(module.time, 'monotonic', side_effect=lambda: clock[0]), \
                patch.object(module.time, 'sleep', side_effect=sleep), \
                patch.object(module.subprocess, 'run', side_effect=run), patch('builtins.print'):
            try:
                module.detach_fixture_image(mount)
                return calls, sleeps, None
            except Exception as error:
                return calls, sleeps, error

    def test_successful_detach_needs_no_wait_or_second_call(self):
        calls, sleeps, error = self.exercise([(0.1, 0)])
        self.assertIsNone(error)
        self.assertEqual(calls, [{'at': 100, 'timeout': 30}])
        self.assertEqual(sleeps, [])

    def test_busy_cleanup_can_finish_inside_original_budget(self):
        calls, sleeps, error = self.exercise([(2, 16), (3, 16), (0.2, 0)])
        self.assertIsNone(error)
        self.assertEqual([row['timeout'] for row in calls], [30, 27, 23])
        self.assertEqual(sleeps, [1, 1])

    def test_busy_at_deadline_remains_failure(self):
        calls, sleeps, error = self.exercise([(29, 16), (0, 0)])
        self.assertIsInstance(error, ValueError)
        self.assertEqual(len(calls), 1)
        self.assertEqual(sleeps, [1])

    def test_busy_return_after_budget_is_not_retried(self):
        calls, sleeps, error = self.exercise([(30, 16)])
        self.assertIsInstance(error, subprocess.CalledProcessError)
        self.assertEqual(error.returncode, 16)
        self.assertEqual(len(calls), 1)
        self.assertEqual(sleeps, [])

    def test_success_returned_after_deadline_is_not_accepted(self):
        calls, sleeps, error = self.exercise([(30.01, 0)])
        self.assertIsInstance(error, ValueError)
        self.assertEqual(len(calls), 1)
        self.assertEqual(sleeps, [])

    def test_other_exit_codes_and_subprocess_timeout_fail_immediately(self):
        for code in (1, 2, 5, 35, 'timeout'):
            with self.subTest(code=code):
                calls, sleeps, error = self.exercise([(0.1, code)])
                self.assertIsInstance(error, subprocess.TimeoutExpired if code == 'timeout' else subprocess.CalledProcessError)
                self.assertEqual(len(calls), 1)
                self.assertEqual(sleeps, [])

    def test_install_preserves_signature_failure_and_still_detaches(self):
        module = load()
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            signature_error = subprocess.CalledProcessError(1, ['/usr/bin/codesign'])
            commands = []
            def run(argv, **kwargs):
                commands.append(argv)
                if argv[0] == '/usr/bin/codesign':
                    raise signature_error
                return subprocess.CompletedProcess(argv, 0)
            with patch.object(module.subprocess, 'run', side_effect=run), \
                    patch.object(module, 'detach_fixture_image') as detach:
                with self.assertRaises(subprocess.CalledProcessError) as raised:
                    module.install(Path('/owned/candidate.dmg'), root)
                self.assertIs(raised.exception, signature_error)
                detach.assert_called_once_with(root / 'mount')
            self.assertIn('-readonly', commands[0])
            self.assertIn('-mountpoint', commands[0])
            self.assertEqual(len(commands), 2)


if __name__ == '__main__':
    unittest.main()
