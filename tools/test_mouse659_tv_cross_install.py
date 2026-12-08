import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch


SPEC = importlib.util.spec_from_file_location('mouse659_cross_install', Path(__file__).with_name('mouse659-tv-cross.py'))
CROSS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(CROSS)


class InstalledApkReadbackTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.app, self.test = self.root / 'app.apk', self.root / 'test.apk'
        self.app.write_bytes(b'owned app fixture\n' * 1024)
        self.test.write_bytes(b'owned test fixture\n' * 1024)
        self.device = CROSS.Device('emulator-5554', CROSS.PHONE_PACKAGE)
        self.commands = []

    def execute(self, pull, location=None):
        def command(argv, **kwargs):
            self.commands.append(list(argv))
            self.assertEqual(argv[:3], ['adb', '-s', 'emulator-5554'])
            if argv[3] == 'install':
                self.assertEqual(argv[3:6], ['install', '-r', '-t'])
                self.assertEqual(kwargs['timeout'], 240)
                return subprocess.CompletedProcess(argv, 0, b'Success\n')
            if argv[3:6] == ['shell', 'pm', 'path']:
                self.assertIn(argv[6], (CROSS.PHONE_PACKAGE, CROSS.PHONE_PACKAGE + '.test'))
                path = location or '/data/app/~~ownedToken==/' + argv[6] + '-installedToken==/base.apk'
                return subprocess.CompletedProcess(argv, 0, ('package:' + path + '\n').encode())
            self.assertEqual(argv[3], 'pull')
            self.assertEqual(kwargs, {'stdout': subprocess.PIPE, 'stderr': subprocess.PIPE, 'timeout': 180})
            candidate = self.test if '.test-' in argv[4] else self.app
            return pull(argv, candidate)
        with patch.object(CROSS.subprocess, 'run', side_effect=command):
            return self.device.install(self.app, self.test, self.root)

    def assert_first_readback_only(self):
        self.assertEqual([command[3] for command in self.commands], ['install', 'shell', 'pull'])

    def test_early_stderr_and_exit_code_survive_long_progress_and_are_redacted(self):
        progress = b'[ 36%] installed base.apk\r' * 300
        secret = 'mouse-tv://pair?v=1&key=private_fixture_key'
        pin = '918273'
        stderr = ('adb: read failed before progress\n' + secret + '\n' + pin + '\n').encode()
        def failed(argv, candidate):
            # Even complete matching output must not turn a failed process into PASS.
            Path(argv[-1]).write_bytes(candidate.read_bytes())
            return subprocess.CompletedProcess(argv, 1, progress, stderr)
        with patch.object(CROSS, 'PRIVATE_FIXTURE_VALUES', {pin}):
            with self.assertRaises(CROSS.InstalledApkReadbackError) as caught:
                self.execute(failed)
        proof = caught.exception.diagnostic
        self.assertEqual(proof['returncode'], 1)
        self.assertFalse(proof['timedOut'])
        self.assertIn('adb: read failed before progress', proof['stderr']['text'])
        self.assertIn('returncode', str(caught.exception)[:2000])
        self.assertIn('adb: read failed before progress', str(caught.exception)[:2000])
        self.assertEqual(proof['stdout']['bytesObserved'], len(progress))
        self.assertTrue(proof['stdout']['truncated'])
        self.assertLessEqual(len(proof['stdout']['text']), CROSS.APK_READBACK_TEXT_LIMIT)
        self.assertLessEqual(len(proof['stderr']['text']), CROSS.APK_READBACK_TEXT_LIMIT)
        self.assertNotIn(secret, str(caught.exception))
        self.assertNotIn('private_fixture_key', str(caught.exception))
        self.assertNotIn(pin, str(caught.exception))
        self.assert_first_readback_only()

    def test_timeout_with_matching_copied_bytes_still_refuses_and_retains_bounded_channels(self):
        progress = b'progress\r' * 400
        stderr = b'early transport diagnostic\n' + b'detail\n' * 400 + b'last diagnostic\n'
        def timed_out(argv, candidate):
            Path(argv[-1]).write_bytes(candidate.read_bytes())
            raise subprocess.TimeoutExpired(argv, 180, output=progress, stderr=stderr)
        with self.assertRaises(CROSS.InstalledApkReadbackError) as caught:
            self.execute(timed_out)
        proof = caught.exception.diagnostic
        self.assertIsNone(proof['returncode'])
        self.assertTrue(proof['timedOut'])
        self.assertEqual(proof['timeoutSeconds'], 180)
        self.assertTrue(proof['stderr']['text'].startswith('early transport diagnostic\n'))
        self.assertTrue(proof['stderr']['text'].endswith('last diagnostic\n'))
        for channel in ('stdout', 'stderr'):
            self.assertTrue(proof[channel]['truncated'])
            self.assertLessEqual(len(proof[channel]['text']), CROSS.APK_READBACK_TEXT_LIMIT)
        self.assert_first_readback_only()

    def test_zero_exit_requires_exact_complete_app_and_test_bytes(self):
        def same_bytes(argv, candidate):
            Path(argv[-1]).write_bytes(candidate.read_bytes())
            return subprocess.CompletedProcess(argv, 0, b'1 file pulled\n', b'')
        result = self.execute(same_bytes)
        self.assertEqual(result, {'appSha256': hashlib.sha256(self.app.read_bytes()).hexdigest(),
                                  'testSha256': hashlib.sha256(self.test.read_bytes()).hexdigest()})
        self.assertEqual([command[3] for command in self.commands], ['install', 'shell', 'pull'] * 2)
        self.assertEqual(set(self.root.iterdir()), {self.app, self.test})
        for mutation in ('truncated', 'changed'):
            with self.subTest(mutation=mutation):
                self.commands.clear()
                def wrong_bytes(argv, candidate):
                    raw = candidate.read_bytes()
                    Path(argv[-1]).write_bytes(raw[:-1] if mutation == 'truncated' else b'X' + raw[1:])
                    return subprocess.CompletedProcess(argv, 0, b'1 file pulled\n', b'')
                with self.assertRaisesRegex(AssertionError, 'Installed APK bytes differ'):
                    self.execute(wrong_bytes)
                self.assert_first_readback_only()

    def test_unowned_package_or_non_base_path_is_rejected_before_pull(self):
        for location in ('/data/app/~~ownedToken==/unowned.app-token/base.apk',
                         '/data/app/~~ownedToken==/' + CROSS.PHONE_PACKAGE + '-token/split.apk',
                         '/data/app/../' + CROSS.PHONE_PACKAGE + '-token/base.apk'):
            with self.subTest(location=location):
                self.commands.clear()
                with self.assertRaises(AssertionError):
                    self.execute(lambda *args: self.fail('Unowned readback reached adb pull'), location)
                self.assertEqual([command[3] for command in self.commands], ['install', 'shell'])
        with patch.object(CROSS.subprocess, 'run') as process:
            with self.assertRaisesRegex(AssertionError, 'owned debug package'):
                self.device.pull_installed_apk('unowned.app', '/data/app/unowned.app-token/base.apk', self.root / 'copy.apk')
            process.assert_not_called()

    def test_main_persists_separate_diagnostics_after_short_failure_text_is_truncated(self):
        source = 'a' * 40
        output = self.root / 'evidence'
        tree = Path(CROSS.__file__).resolve().parents[1]
        (self.root / 'app-debug.apk').write_bytes(self.app.read_bytes())
        (self.root / 'app-debug-androidTest.apk').write_bytes(self.test.read_bytes())
        location = '/data/app/~~ownedToken==/' + CROSS.PHONE_PACKAGE + '-installedToken==/base.apk'
        progress = b'[ 36%] progress\r' * 400
        stderr = b'early transport error\n' + b'detail\n' * 400 + b'final transport detail\n'

        def git(argv, **kwargs):
            self.assertEqual(argv[0], 'git')
            if argv[-2:] == ['rev-parse', 'HEAD']:
                return source.encode()
            self.assertEqual(argv[-2], 'show')
            self.assertTrue(argv[-1].startswith(source + ':'))
            return (tree / argv[-1].split(':', 1)[1]).read_bytes()

        def adb(device, *args, **kwargs):
            if args == ('shell', 'getprop'):
                return b'[sys.boot_completed]: [1]\n'
            if args == ('shell', 'pm', 'list', 'features'):
                return b'feature:android.hardware.type.television\n'
            if args[:3] == ('install', '-r', '-t'):
                self.assertEqual(device.package, CROSS.PHONE_PACKAGE)
                return b'Success\n'
            if args == ('shell', 'pm', 'path', CROSS.PHONE_PACKAGE):
                return ('package:' + location + '\n').encode()
            if args[:3] == ('shell', 'am', 'instrument'):
                self.fail('Instrumentation must not start after failed installed APK readback')
            return b''

        def failed(argv, **kwargs):
            self.assertEqual(argv[:5], ['adb', '-s', 'emulator-5554', 'pull', location])
            self.assertEqual(kwargs, {'stdout': subprocess.PIPE, 'stderr': subprocess.PIPE, 'timeout': 180})
            return subprocess.CompletedProcess(argv, 1, progress, stderr)

        argv = ['cross', '--phone-apks', str(self.root), '--tv-apks', str(self.root),
                '--source', source, '--output', str(output)]
        with patch.dict(os.environ, {'GITHUB_SHA': source, 'GITHUB_RUN_ID': '123', 'GITHUB_RUN_ATTEMPT': '1',
                                     'MOUSE_TV_PRODUCT_ROOT': str(tree)}), patch.object(sys, 'argv', argv), \
                patch.object(CROSS, 'run', side_effect=git), patch.object(CROSS.Device, 'adb', adb), \
                patch.object(CROSS.subprocess, 'run', side_effect=failed) as pull:
            with self.assertRaises(CROSS.InstalledApkReadbackError):
                CROSS.main()
        pull.assert_called_once()
        receipt = json.loads((output / 'cross.json').read_text())
        self.assertFalse(receipt['passed'])
        self.assertFalse(receipt['twoInstalledApps'])
        self.assertEqual(len(receipt['failure']), 2000)
        proof = receipt['installedApkReadback']
        self.assertEqual(proof['returncode'], 1)
        self.assertFalse(proof['timedOut'])
        self.assertTrue(proof['stderr']['text'].startswith('early transport error\n'))
        self.assertTrue(proof['stderr']['text'].endswith('final transport detail\n'))
        self.assertEqual(proof['stdout']['bytesObserved'], len(progress))
        self.assertLessEqual(len(proof['stdout']['text']), CROSS.APK_READBACK_TEXT_LIMIT)
        self.assertLessEqual(len(proof['stderr']['text']), CROSS.APK_READBACK_TEXT_LIMIT)


if __name__ == '__main__':
    unittest.main()
