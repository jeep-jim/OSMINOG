"""Native-process deadline and diagnostic controls; uses owned local subprocesses only."""
import contextlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import textwrap
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]


class NativeProcess(unittest.TestCase):
    workflow = ROOT / '.github/workflows/mouse-macos-ui94.yml'

    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.temp = Path(temporary.name)
        self.profile = self.temp / 'owned-profile'
        self.diagnostics = self.temp / 'diagnostics'
        self.report = self.profile / 'editor-transfer/editor-transfer-native.json'
        self.report.parent.mkdir(parents=True)
        workflow = self.workflow.read_text()
        begin, end = '# BEGIN MOUSE94_NATIVE_PROCESS', '# END MOUSE94_NATIVE_PROCESS'
        self.assertEqual(workflow.count(begin), 1)
        self.assertEqual(workflow.count(end), 1)
        code = textwrap.dedent(workflow.split(begin, 1)[1].split(end, 1)[0])
        namespace = {}
        exec(compile(code, str(self.workflow), 'exec'), namespace)
        self.run_native = namespace['run_native_smoke']
        self.sample_native = namespace['sample_native_process']
        self.assertEqual(self.run_native.__kwdefaults__, {'stage_timeout': 20, 'sampler': None})
        self.assertEqual(self.run_native.__defaults__, (240, 1))

    def test_streams_before_process_exit_without_repeating_or_breaking_utf8(self):
        release = self.temp / 'release'
        expected = 'MOUSE_TEST_BEGIN café\nMOUSE_TEST_DONE\n'
        class Sink(io.StringIO):
            def write(self, value):
                result = super().write(value)
                if 'MOUSE_TEST_BEGIN café\n' in self.getvalue():
                    release.write_text('released by observed live output')
                return result
        code = ('import pathlib,sys,time; '
                'sys.stdout.buffer.write(b"MOUSE_TEST_BEGIN caf\\xc3");sys.stdout.flush();time.sleep(.04);'
                'sys.stdout.buffer.write(b"\\xa9\\n");sys.stdout.flush();'
                '\nwhile not pathlib.Path(sys.argv[1]).exists(): time.sleep(.005)'
                '\nprint("MOUSE_TEST_DONE",flush=True)')
        sink = Sink()
        with contextlib.redirect_stdout(sink):
            child, result = self.run_native([sys.executable, '-c', code, str(release)],
                                           self.profile, self.diagnostics, timeout=2, interval=.02)
        self.assertEqual(result.returncode, 0)
        self.assertEqual(result.stdout, expected)
        self.assertEqual(sink.getvalue(), expected)
        self.assertIsNotNone(child.poll())
        self.assertFalse(self.diagnostics.exists())

    def test_timeout_keeps_one_deadline_reaps_child_and_preserves_completed_editor_report(self):
        raw = b'{"passed":true,"fixtureOnly":true,"stage":"editor-complete"}\n'
        self.report.write_bytes(raw)
        children, real_launch = [], subprocess.Popen
        def launch(*args, **kwargs):
            child = real_launch(*args, **kwargs)
            children.append(child)
            return child
        with patch.object(subprocess, 'Popen', side_effect=launch), contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaises(subprocess.TimeoutExpired) as caught:
                self.run_native([sys.executable, '-c', 'import time;time.sleep(10)'],
                                self.profile, self.diagnostics, timeout=.15, interval=.02)
        self.assertEqual(caught.exception.timeout, .15)
        self.assertEqual(len(children), 1)
        self.assertIsNotNone(children[0].poll())
        self.assertEqual((self.diagnostics / 'native-editor-transfer-failure.json').read_bytes(), raw)
        self.assertEqual({path.name for path in self.diagnostics.iterdir()}, {'native-editor-transfer-failure.json'})

    def test_nonzero_exit_preserves_report_and_remains_a_failed_command(self):
        raw = b'{"passed":false,"fixtureOnly":true}\n'
        self.report.write_bytes(raw)
        with contextlib.redirect_stdout(io.StringIO()):
            _, result = self.run_native([sys.executable, '-c', 'raise SystemExit(7)'],
                                        self.profile, self.diagnostics, timeout=2, interval=.02)
        self.assertEqual(result.returncode, 7)
        with self.assertRaises(subprocess.CalledProcessError):
            result.check_returncode()
        self.assertEqual((self.diagnostics / 'native-editor-transfer-failure.json').read_bytes(), raw)

    def test_diagnostic_does_not_follow_links_or_copy_oversized_reports(self):
        for kind in ('symlink', 'oversized'):
            if kind == 'symlink':
                outside = self.temp / 'unrelated-profile-data'
                outside.write_text('unrelated data must stay outside diagnostics')
                self.report.symlink_to(outside)
            else:
                self.report.unlink()
                self.report.write_bytes(b'x' * 262145)
            with self.subTest(kind=kind), contextlib.redirect_stdout(io.StringIO()):
                _, result = self.run_native([sys.executable, '-c', 'raise SystemExit(7)'],
                                            self.profile, self.diagnostics, timeout=2, interval=.02)
            self.assertEqual(result.returncode, 7)
            self.assertFalse(self.diagnostics.exists())

    def test_stalled_known_stage_samples_its_live_child_once_then_fails(self):
        phase = 'home-cleanup-owned-tab-1'
        start = 'MOUSE_NATIVE_STAGE ' + json.dumps({'phase': phase, 'event': 'start'})
        other = 'MOUSE_NATIVE_STAGE ' + json.dumps({'phase': 'home-cleanup-service', 'event': 'done', 'elapsedMs': 1})
        duplicate = 'MOUSE_NATIVE_STAGE {"phase":"home-cleanup-owned-tab-1","event":"done","event":"done","elapsedMs":1}'
        invalid = 'MOUSE_NATIVE_STAGE ' + json.dumps({'phase': phase, 'event': 'done', 'elapsedMs': True})
        code = ('import time\n' + 'lines=' + repr([start, other, duplicate, invalid]) + '\n'
                'while True:\n for line in lines: print(line,flush=True)\n time.sleep(.01)')
        children, real_launch, sampled = [], subprocess.Popen, []
        self.report.write_text('{"stage":"complete","passed":true}\n')
        def launch(*args, **kwargs):
            child = real_launch(*args, **kwargs)
            children.append(child)
            return child
        def sample(pid, report, budget):
            self.assertEqual(pid, children[0].pid)
            self.assertIsNone(children[0].poll())
            self.assertGreater(budget, 0)
            self.assertLessEqual(budget, 5)
            sampled.append(pid)
            report.write_text('Owned main-thread stack fixture\n')
            return 0
        sink = io.StringIO()
        with patch.object(subprocess, 'Popen', side_effect=launch), contextlib.redirect_stdout(sink):
            with self.assertRaisesRegex(RuntimeError, 'Native stage stalled: ' + phase):
                self.run_native([sys.executable, '-c', code], self.profile, self.diagnostics,
                                timeout=2, interval=.01, stage_timeout=.06, sampler=sample)
        self.assertEqual(sampled, [children[0].pid])
        self.assertIsNotNone(children[0].poll())
        self.assertNotIn('Owned main-thread stack fixture', sink.getvalue())
        facts = json.loads((self.diagnostics / 'native-main-thread-stall.json').read_text())
        self.assertIs(facts['passed'], False)
        self.assertIs(facts['fixtureOnly'], True)
        self.assertIs(facts['physicalUserDeviceVerified'], False)
        self.assertEqual(facts['phase'], phase)
        self.assertEqual(facts['processId'], children[0].pid)
        self.assertEqual(facts['globalDeadlineSeconds'], 2)
        self.assertEqual(facts['sample']['durationSeconds'], 1)
        self.assertEqual(facts['sample']['outcome'], 'completed')
        self.assertIs(facts['sample']['report']['truncated'], False)
        self.assertEqual((self.diagnostics / 'native-editor-transfer-failure.json').read_bytes(), self.report.read_bytes())

    def test_completed_and_unknown_stages_do_not_trigger_sampling(self):
        phase = 'home-cleanup-owned-tab-1'
        for event in ('done', 'failed', 'timeout', 'unknown'):
            start = {'phase': phase if event != 'unknown' else 'not-a-fixture-phase', 'event': 'start'}
            records = [start]
            if event != 'unknown':
                records.append({'phase': phase, 'event': event, 'elapsedMs': 0})
            lines = ['MOUSE_NATIVE_STAGE ' + json.dumps(record) for record in records]
            code = ('import time\n' + 'print(' + repr('\n'.join(lines)) + ',flush=True)\n'
                    'time.sleep(.08)\nraise SystemExit(' + ('7' if event in ('failed', 'timeout') else '0') + ')')
            with self.subTest(event=event), patch(__name__ + '.subprocess.run') as unused, contextlib.redirect_stdout(io.StringIO()):
                child, result = self.run_native([sys.executable, '-c', code], self.profile, self.diagnostics,
                                                timeout=2, interval=.01, stage_timeout=.03)
            unused.assert_not_called()
            self.assertIsNotNone(child.poll())
            self.assertEqual(result.returncode, 7 if event in ('failed', 'timeout') else 0)
            self.assertFalse((self.diagnostics / 'native-main-thread-stall.json').exists())

    def test_sampler_failure_and_bounded_output_cannot_approve_a_stall(self):
        start = 'MOUSE_NATIVE_STAGE ' + json.dumps({'phase': 'mascot-painted', 'event': 'start'})
        code = 'import time;print(' + repr(start) + ',flush=True);time.sleep(10)'
        for mode in ('timeout', 'error', 'oversized', 'symlink'):
            directory = self.temp / ('sample-' + mode)
            sampled, children, real_launch = [], [], subprocess.Popen
            def launch(*args, **kwargs):
                child = real_launch(*args, **kwargs)
                children.append(child)
                return child
            def sample(pid, report, budget):
                sampled.append(pid)
                if mode == 'timeout':
                    raise subprocess.TimeoutExpired('owned-sampler', budget)
                if mode == 'error':
                    raise OSError('fixture private value must not enter diagnostics')
                if mode == 'oversized':
                    report.write_bytes(b'x' * 1048577)
                else:
                    unrelated = self.temp / 'unrelated-sample-data'
                    unrelated.write_text('unrelated private data')
                    report.symlink_to(unrelated)
                return 0
            with self.subTest(mode=mode), patch.object(subprocess, 'Popen', side_effect=launch), contextlib.redirect_stdout(io.StringIO()):
                with self.assertRaisesRegex(RuntimeError, 'Native stage stalled: mascot-painted'):
                    self.run_native([sys.executable, '-c', code], self.profile, directory,
                                    timeout=2, interval=.01, stage_timeout=.03, sampler=sample)
            self.assertEqual(sampled, [children[0].pid])
            self.assertIsNotNone(children[0].poll())
            raw = (directory / 'native-main-thread-stall.json').read_text()
            self.assertNotIn('fixture private value', raw)
            self.assertNotIn('unrelated private data', raw)
            facts = json.loads(raw)
            self.assertIs(facts['passed'], False)
            self.assertEqual(facts['sample']['outcome'], 'timeout' if mode == 'timeout' else 'unavailable' if mode == 'error' else 'completed')
            if mode == 'oversized':
                self.assertEqual((directory / 'native-main-thread-sample.txt').stat().st_size, 1048576)
                self.assertIs(facts['sample']['report']['truncated'], True)
            else:
                self.assertFalse((directory / 'native-main-thread-sample.txt').exists())
                self.assertIsNone(facts['sample']['report'])

    def test_default_sampler_uses_one_second_and_no_child_output(self):
        report = self.temp / 'sample.txt'
        with patch.object(subprocess, 'run', return_value=subprocess.CompletedProcess([], 0)) as invoke:
            self.assertEqual(self.sample_native(1234, report, 4.5), 0)
        self.assertEqual(invoke.call_args.args[0], ['/usr/bin/sample', '1234', '1', '-file', str(report)])
        self.assertEqual(invoke.call_args.kwargs, {'stdin': subprocess.DEVNULL, 'stdout': subprocess.DEVNULL,
                                                 'stderr': subprocess.DEVNULL, 'timeout': 4.5, 'check': False})


    def test_oversized_line_suffix_cannot_become_a_new_stage_record(self):
        release = self.temp / 'oversized-line-received'
        start = 'MOUSE_NATIVE_STAGE ' + json.dumps({'phase': 'home-cleanup-owned-tab-1', 'event': 'start'})
        class Sink(io.StringIO):
            def write(self, value):
                result = super().write(value)
                if len(self.getvalue()) >= 2050:
                    release.write_text('the first unterminated chunk was observed')
                return result
        code = ('import pathlib,sys,time\n'
                'sys.stdout.write("x"*2050);sys.stdout.flush()\n'
                'while not pathlib.Path(sys.argv[1]).exists(): time.sleep(.005)\n'
                'print(' + repr(start) + ',flush=True)\ntime.sleep(.08)')
        with patch.object(subprocess, 'run') as unused, contextlib.redirect_stdout(Sink()):
            child, result = self.run_native([sys.executable, '-c', code, str(release)],
                                            self.profile, self.diagnostics, timeout=2, interval=.01, stage_timeout=.03)
        unused.assert_not_called()
        self.assertEqual(result.returncode, 0)
        self.assertIsNotNone(child.poll())
        self.assertFalse(self.diagnostics.exists())

    def test_exited_process_is_not_sampled_or_reported_as_global_deadline(self):
        import itertools
        start = ('MOUSE_NATIVE_STAGE ' + json.dumps({'phase': 'home-cleanup-owned-tab-1', 'event': 'start'}) + '\n').encode()
        class Process:
            args, pid, returncode, calls, killed = ['owned-fixture'], 1234, 0, 0, False
            def communicate(self, timeout):
                self.calls += 1
                if self.calls == 1:
                    raise subprocess.TimeoutExpired(self.args, timeout, output=start)
                return start, None
            def poll(self):
                return self.returncode
            def kill(self):
                self.killed = True
        child = Process()
        clock = itertools.count(0, .02)
        with patch.object(subprocess, 'Popen', return_value=child), patch.object(subprocess, 'run') as unused, \
                patch('time.monotonic', side_effect=lambda: next(clock)), contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaisesRegex(RuntimeError, 'Native stage stalled'):
                self.run_native(child.args, self.profile, self.diagnostics, stage_timeout=.03)
        unused.assert_not_called()
        self.assertFalse(child.killed)
        facts = json.loads((self.diagnostics / 'native-main-thread-stall.json').read_text())
        self.assertEqual(facts['sample']['outcome'], 'process-exited')
        self.assertIs(facts['sample']['attempted'], False)
        self.assertIs(facts['passed'], False)



if __name__ == '__main__':
    unittest.main()
