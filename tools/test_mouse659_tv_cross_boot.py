import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('cross_boot', Path(__file__).with_name('mouse659-tv-cross-boot.py'))
boot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(boot)


class Clock:
    def __init__(self): self.now = 0
    def monotonic(self): return self.now
    def sleep(self, seconds): self.now += seconds


class BootTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.output = self.root / 'boot'
        self.clock = Clock()
        self.events = []
        self.receipt = {'devices': {}}
        self.exit_code = None
        for change in (patch.object(boot.time, 'monotonic', self.clock.monotonic),
                       patch.object(boot.time, 'sleep', self.clock.sleep),
                       patch.object(boot.subprocess, 'Popen', self.start)):
            change.start(); self.addCleanup(change.stop)

    def start(self, argv, stdout, stderr):
        self.events.append(('start', argv[argv.index('-avd')+1]))
        self.assertEqual(argv[argv.index('-memory')+1], '1536')
        self.assertEqual(argv[argv.index('-cores')+1], '2')
        self.assertEqual(argv[argv.index('-gpu')+1], 'swiftshader_indirect')
        for flag in ('-no-window', '-no-snapshot', '-noaudio', '-no-boot-anim'): self.assertIn(flag, argv)
        stdout.write(b'owned emulator bootstrap stdout\n'); stdout.flush()
        test = self
        class Process:
            pid = 1234
            def poll(self): return test.exit_code
        return Process()

    def ready(self, serial, arguments, timeout):
        self.events.append(('readback', serial, tuple(arguments)))
        return {'exitCode':0, 'timedOut':False, 'stdout':'1\n', 'bytesObserved':2, 'truncated':False}

    def test_phone_really_boots_before_tv_starts(self):
        with patch.dict(os.environ, {'RUNNER_TEMP':str(self.root)}), patch.object(boot, 'readback', self.ready):
            boot.main(['--sdk',str(self.root/'sdk'),'--output',str(self.output)])
        self.assertEqual(self.events, [
            ('start','mouse_cross_phone'), ('readback','emulator-5554',('shell','getprop','sys.boot_completed')),
            ('start','mouse_cross_tv'), ('readback','emulator-5556',('shell','getprop','sys.boot_completed'))])
        result = json.loads((self.output/'boot.json').read_text())
        self.assertTrue(all(item['bootCompleted'] and item['deadlineSeconds']==360 for item in result['devices'].values()))
        self.assertEqual((self.output/'phone-emulator.txt').read_bytes(), b'owned emulator bootstrap stdout\n')
        self.assertEqual((self.output/'tv-emulator.txt').read_bytes(), b'owned emulator bootstrap stdout\n')

    def test_failure_stops_before_starting_the_second_avd_and_retains_diagnostics(self):
        self.exit_code = 7
        with patch.dict(os.environ, {'RUNNER_TEMP':str(self.root)}), patch.object(boot, 'readback', self.ready):
            with self.assertRaisesRegex(RuntimeError, 'emulator-5554'):
                boot.main(['--sdk',str(self.root/'sdk'),'--output',str(self.output)])
        self.assertEqual([event for event in self.events if event[0]=='start'], [('start','mouse_cross_phone')])
        item = json.loads((self.output/'boot.json').read_text())['devices']['phone']
        self.assertEqual(item['emulatorExitCode'], 7)
        self.assertFalse(item['bootCompleted'])
        self.assertEqual(set(item['diagnostics']), {'adbState','bootCompleted','bootAnimation','bootLogcat'})
        self.assertTrue((self.output/'phone-emulator.txt').is_file())

    def test_success_arriving_after_360_seconds_is_not_accepted(self):
        def late(serial, arguments, timeout):
            self.clock.now = 361
            return self.ready(serial, arguments, timeout)
        with patch.object(boot, 'readback', late):
            with self.assertRaisesRegex(RuntimeError, 'emulator-5556'):
                boot.boot_device(self.root/'sdk',self.root,self.output,self.receipt,'tv',5556)
        item = self.receipt['devices']['tv']
        self.assertEqual(item['deadlineSeconds'],360)
        self.assertFalse(item['bootCompleted'])
        self.assertEqual(item['status'],'failed')

    def test_wait_never_increases_the_per_device_boot_deadline(self):
        def pending(serial, arguments, timeout):
            if self.clock.now < 360:
                self.assertLessEqual(timeout, 360-self.clock.now)
                self.clock.now += timeout
            return {'exitCode':0,'timedOut':False,'stdout':'0\n','bytesObserved':2,'truncated':False}
        with patch.object(boot, 'readback', pending):
            with self.assertRaises(RuntimeError):
                boot.boot_device(self.root/'sdk',self.root,self.output,self.receipt,'tv',5556)
        self.assertEqual(self.receipt['devices']['tv']['elapsedSeconds'],360)
        self.assertFalse(self.receipt['devices']['tv']['bootCompleted'])

    def test_emulator_log_snapshot_is_bounded_and_marks_truncation(self):
        self.output.mkdir()
        raw = self.root/'raw.log'
        raw.write_bytes(b'HEAD'+b'x'*boot.EMULATOR_LOG_LIMIT+b'TAIL')
        receipt = boot.snapshot_log(raw,self.output,'tv')
        saved = (self.output/'tv-emulator.txt').read_bytes()
        self.assertEqual(len(saved),boot.EMULATOR_LOG_LIMIT)
        self.assertTrue(saved.endswith(b'TAIL'))
        self.assertNotIn(b'HEAD',saved)
        self.assertTrue(receipt['truncated'])
        self.assertEqual(receipt['bytesObserved'],raw.stat().st_size)

    def test_timeout_readback_keeps_only_bounded_real_output(self):
        raw = b'x'*(boot.ADB_OUTPUT_LIMIT+100)
        error = subprocess.TimeoutExpired(['adb'],3,output=raw)
        with patch.object(boot.subprocess,'run',side_effect=error):
            result = boot.readback('emulator-5556',['get-state'],3)
        self.assertTrue(result['timedOut']); self.assertTrue(result['truncated'])
        self.assertIsNone(result['exitCode'])
        self.assertEqual(len(result['stdout']),boot.ADB_OUTPUT_LIMIT)


if __name__ == '__main__':
    unittest.main()
