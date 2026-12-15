"""Native-process deadline and diagnostic controls; uses owned local subprocesses only."""
import contextlib
import io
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


if __name__ == '__main__':
    unittest.main()
