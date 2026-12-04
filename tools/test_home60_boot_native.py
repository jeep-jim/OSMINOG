#!/usr/bin/env python3
"""Bounded read-only cold-boot handoff and refusal checks for the owned AVD."""
import importlib.util
import json
from pathlib import Path
from types import SimpleNamespace
import tempfile
import unittest
from unittest import mock


spec = importlib.util.spec_from_file_location('home60_native_boot', Path(__file__).with_name('mouse660-android-native.py'))
native = importlib.util.module_from_spec(spec)
spec.loader.exec_module(native)

SETUP = 'priority=0 preferredOrder=0 match=0x108000 specificIndex=-1 isDefault=true\ncom.android.sdksetup/.DefaultActivity\n'
LAUNCHER = 'priority=0 preferredOrder=0 match=0x108000 specificIndex=-1 isDefault=true\ncom.android.launcher3/com.android.launcher3.uioverrides.QuickstepLauncher\n'
RESOLVE = ('adb', 'shell', 'cmd', 'package', 'resolve-activity', '--brief',
           '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.HOME')
PROPERTIES = {
    ('adb', 'shell', 'getprop', 'sys.boot_completed'),
    ('adb', 'shell', 'settings', 'get', 'global', 'device_provisioned'),
    ('adb', 'shell', 'settings', 'get', 'secure', 'user_setup_complete'),
}


class BootReadinessTests(unittest.TestCase):
    def observe(self, directory, homes, deadline=120, read_delay=0):
        now = [0.0]
        calls = []
        resolutions = iter(homes)
        last = ['']
        sleeps = []

        def read(*arguments, timeout):
            self.assertGreater(timeout, 0)
            self.assertLessEqual(timeout, deadline - now[0])
            calls.append(arguments)
            now[0] += min(read_delay, timeout)
            if arguments == RESOLVE:
                last[0] = next(resolutions, last[0])
                return last[0]
            self.assertIn(arguments, PROPERTIES, 'Boot waiting may only resolve HOME or read readiness properties')
            return '1\n' if last[0] == LAUNCHER or arguments[-1] == 'sys.boot_completed' else '0\n'

        def sleep(seconds):
            self.assertGreater(seconds, 0)
            self.assertLessEqual(seconds, deadline - now[0])
            sleeps.append(seconds)
            now[0] += seconds

        with mock.patch.object(native.time, 'monotonic', side_effect=lambda: now[0]), \
                mock.patch.object(native.time, 'sleep', side_effect=sleep):
            try:
                result = native.wait_for_launcher_home(Path(directory), deadline, read)
            finally:
                self.calls = calls
                self.elapsed = now[0]
                self.sleeps = sleeps
        return result

    def test_automatic_sdk_setup_to_launcher_preserves_raw_readiness(self):
        with tempfile.TemporaryDirectory() as directory:
            result = self.observe(directory, [SETUP, SETUP, LAUNCHER])
            self.assertEqual(result, LAUNCHER.splitlines()[-1])
            evidence = json.loads((Path(directory) / 'boot-home-readiness.json').read_text())
            self.assertEqual([item['state'] for item in evidence], ['sdk_setup', 'sdk_setup', 'launcher'])
            self.assertEqual([item['resolveHome'] for item in evidence], [SETUP, SETUP, LAUNCHER])
            self.assertEqual(evidence[0]['provisioning']['device_provisioned'], '0\n')
            self.assertEqual(evidence[-1]['provisioning']['user_setup_complete'], '1\n')
            self.assertEqual(self.calls.count(RESOLVE), 3)
            self.assertEqual(self.sleeps, [1, 1])

    def test_already_ready_launcher_does_not_wait(self):
        with tempfile.TemporaryDirectory() as directory:
            self.assertEqual(self.observe(directory, [LAUNCHER]), LAUNCHER.splitlines()[-1])
            self.assertEqual(self.sleeps, [])

    def test_unexpected_or_ambiguous_home_is_not_retried(self):
        for home in ('No activity found\n', 'other.launcher/.Main\n',
                     'com.android.sdksetup/.DifferentActivity\n',
                     'com.android.sdksetup/com.android.sdksetup.DefaultActivity\n',
                     LAUNCHER + 'other.launcher/.Main\n', SETUP + LAUNCHER):
            with self.subTest(home=home), tempfile.TemporaryDirectory() as directory:
                with self.assertRaisesRegex(AssertionError, 'Unexpected resolved HOME'):
                    self.observe(directory, [home, LAUNCHER])
                evidence = json.loads((Path(directory) / 'boot-home-readiness.json').read_text())
                self.assertEqual(len(evidence), 1)
                self.assertEqual(evidence[0]['state'], 'unexpected')
                self.assertEqual(evidence[0]['resolveHome'], home)
                self.assertEqual(self.calls.count(RESOLVE), 1)
                self.assertEqual(self.sleeps, [])

    def test_stuck_setup_consumes_only_the_existing_remaining_deadline(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(AssertionError, 'readiness deadline exceeded'):
                self.observe(directory, [SETUP], deadline=2.5, read_delay=.1)
            evidence = json.loads((Path(directory) / 'boot-home-readiness.json').read_text())
            self.assertTrue(evidence)
            self.assertTrue(all(item['state'] == 'sdk_setup' for item in evidence))
            self.assertLessEqual(self.elapsed, 2.5)

    def test_launcher_at_deadline_cannot_pass_without_readiness_properties(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(AssertionError, 'readiness deadline exceeded'):
                self.observe(directory, [LAUNCHER], deadline=.2, read_delay=.2)
            evidence = json.loads((Path(directory) / 'boot-home-readiness.json').read_text())
            self.assertEqual(evidence[0]['resolveHome'], LAUNCHER)
            self.assertEqual(evidence[0]['provisioning'], {})
            self.assertEqual(self.elapsed, .2)

    def test_platform_binding_runs_only_after_two_native_boot_dumps_and_before_return(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            observed = []
            def command(*arguments, **kwargs):
                observed.append(arguments)
                if arguments == RESOLVE:
                    value = LAUNCHER
                elif arguments in PROPERTIES:
                    value = '1\n'
                elif arguments[:3] == ('adb', 'shell', 'cat'):
                    value = '<hierarchy><node package="com.android.launcher3" resource-id="" text="" /></hierarchy>'
                else:
                    value = ''
                return SimpleNamespace(stdout=value, returncode=0)
            def capture(folder, avd):
                self.assertEqual(folder, output)
                self.assertEqual(avd, 'mouse-home60-source')
                self.assertEqual(len(list(folder.glob('boot-window-*.xml'))), 2)
                self.assertEqual(json.loads((folder / 'emulator-ready.json').read_text())['responsiveDumps'], 2)
                self.assertTrue((folder / 'boot-before-app.png').is_file())
                self.assertTrue((folder / 'boot-display-windows.txt').is_file())
                observed.append(('capture-platform',))
            def keyboard(folder, avd):
                self.assertEqual(folder, output)
                self.assertEqual(avd, 'mouse-home60-source')
                self.assertEqual(observed[-1], ('capture-platform',))
                observed.append(('prepare-software-keyboard',))
            helper = SimpleNamespace(capture_platform=mock.Mock(side_effect=capture),
                                     prepare_software_keyboard=mock.Mock(side_effect=keyboard))
            with mock.patch.object(native, 'command', side_effect=command), \
                    mock.patch.object(native, 'platform_helper', return_value=helper), \
                    mock.patch.object(native.subprocess, 'check_output', return_value=b'\x89PNG\r\n\x1a\nsynthetic boot unit image'), \
                    mock.patch.object(native.time, 'sleep'):
                native.prepare_emulator(output)
            helper.capture_platform.assert_called_once_with(output, 'mouse-home60-source')
            helper.prepare_software_keyboard.assert_called_once_with(output, 'mouse-home60-source')
            self.assertEqual(observed[-1], ('prepare-software-keyboard',))
            self.assertFalse(any('install' in arguments for arguments in observed))

    def test_platform_capture_cannot_mask_an_unresponsive_boot(self):
        with tempfile.TemporaryDirectory() as directory:
            helper = SimpleNamespace(capture_platform=mock.Mock(), prepare_software_keyboard=mock.Mock())
            def command(*arguments, **kwargs):
                return SimpleNamespace(stdout='1\n' if arguments[-1] == 'sys.boot_completed' else '', returncode=0)
            with mock.patch.object(native, 'command', side_effect=command), \
                    mock.patch.object(native, 'platform_helper', return_value=helper), \
                    mock.patch.object(native, 'wait_for_launcher_home', side_effect=AssertionError('owned boot not ready')), \
                    self.assertRaisesRegex(AssertionError, 'owned boot not ready'):
                native.prepare_emulator(Path(directory))
            helper.capture_platform.assert_not_called()
            helper.prepare_software_keyboard.assert_not_called()


if __name__ == '__main__':
    unittest.main()

