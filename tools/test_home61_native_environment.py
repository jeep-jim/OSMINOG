"""Real harmless child-process tests and synthetic host-metadata privacy fixtures.

These tests do not launch adb, Android, an emulator, or a native app.
"""
import ast
from contextlib import ExitStack
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock


FILE = Path(__file__).with_name('home61-native-environment.py')
SPEC = importlib.util.spec_from_file_location('home61_environment_tested', FILE)
E = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(E)
REAL_POPEN = subprocess.Popen


def wait_until(predicate, seconds=4):
    deadline = time.monotonic() + seconds
    while not predicate():
        if time.monotonic() >= deadline:
            raise AssertionError('Harmless subprocess fixture did not reach its expected state')
        time.sleep(0.01)


class CaptureLifecycle(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='mouse61-environment-test-')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.patches = ExitStack()
        self.addCleanup(self.patches.close)
        self.host = self.patches.enter_context(mock.patch.object(E, 'host_snapshot', return_value={
            'processes': [], 'processRaceCount': 0, 'processListTruncated': False, 'scanError': None,
            'meminfoKiB': {'status': 'observed', 'values': {'MemAvailable': 123}},
            'memoryEvents': {'status': 'unavailable', 'errorType': 'FileNotFoundError', 'errno': 2},
        }))
        self.crashes = self.patches.enter_context(mock.patch.object(E, 'crash_metadata', return_value={
            'status': 'absent', 'entries': [], 'truncated': False, 'symlinksSkipped': 0, 'contentsRead': False,
        }))
        self.commands = []

    def capture(self, script, **options):
        instance = E.NativeEnvironmentCapture(self.root / ('capture-' + str(len(self.commands))), **options)

        def spawn(command, **kwargs):
            self.commands.append(command)
            return REAL_POPEN([sys.executable, '-u', '-c', script], **kwargs)

        with mock.patch.object(E.subprocess, 'Popen', side_effect=spawn):
            instance.start()
        self.addCleanup(instance.stop)
        return instance

    def finished(self, capture):
        wait_until(lambda: not capture._thread.is_alive())
        result = capture.stop()
        self.assertEqual(result, json.loads((capture.output / 'capture.json').read_text()))
        self.assertFalse(result['collectorThreadAlive'])
        self.assertIsNotNone(capture._child.poll())
        self.assertFalse(result['nativeAcceptance'])
        self.assertFalse(result['wholeRuntimeCovered'])
        data = (capture.output / 'early-runtime.log').read_bytes()
        self.assertEqual(result['logBytes'], len(data))
        self.assertEqual(result['logSha256'], hashlib.sha256(data).hexdigest())
        return result

    def test_exact_tags_and_owned_stop_preserve_actual_stream(self):
        capture = self.capture("import time; print('fixture fatal header', flush=True); time.sleep(60)")
        wait_until(lambda: capture._log_bytes > 0)
        result = capture.stop()
        self.assertEqual(self.commands, [[
            'adb', '-s', 'emulator-5554', 'logcat', '-v', 'threadtime', '-s',
            'AndroidRuntime:E', 'Gecko:E', 'libc:F',
        ]])
        self.assertEqual((capture.output / 'early-runtime.log').read_bytes(), b'fixture fatal header\n')
        self.assertEqual(result['errors'], [])
        self.assertEqual(result['stopReason'], 'caller_stop')
        self.assertTrue(result['ownedClientTerminationRequested'])
        self.assertFalse(result['ownedClientKillRequested'])
        self.assertIsNone(result['emulatorExitCode'])
        self.assertEqual(result, capture.stop())
        with self.assertRaises(RuntimeError):
            capture.start()

    def test_real_byte_limit_is_intended_bounded_stop(self):
        capture = self.capture("import os,time; os.write(1,b'x'*262144); time.sleep(60)", max_bytes=4096)
        result = self.finished(capture)
        self.assertEqual(result['stopReason'], 'byte_limit')
        self.assertEqual(result['logBytes'], 4096)
        self.assertTrue(result['intendedBoundedStop'])
        self.assertEqual(result['errors'], [])

    def test_real_time_limit_stops_child_without_late_resampling(self):
        capture = self.capture("import time; print('ready',flush=True); time.sleep(60)", duration_seconds=0.15)
        wait_until(lambda: not capture._thread.is_alive())
        calls = (self.host.call_count, self.crashes.call_count)
        time.sleep(0.05)
        result = capture.stop()
        self.assertEqual(result['stopReason'], 'time_limit')
        self.assertTrue(result['intendedBoundedStop'])
        self.assertEqual(result['errors'], [])
        self.assertEqual((self.host.call_count, self.crashes.call_count), calls)
        self.assertLess(result['elapsedMs'], 1000)

    def test_unexpected_nonzero_child_exit_is_explicit(self):
        capture = self.capture("import os; os.write(1,b'adb: device offline\\n'); os._exit(17)")
        result = self.finished(capture)
        self.assertEqual(result['stopReason'], 'unexpected_exit')
        self.assertEqual(result['logcatExitCode'], 17)
        self.assertEqual(result['errors'][0]['exitCode'], 17)
        self.assertFalse(result['ownedClientTerminationRequested'])

    def test_premature_zero_exit_is_not_silent_success(self):
        capture = self.capture("print('short stream',flush=True)")
        result = self.finished(capture)
        self.assertEqual(result['stopReason'], 'unexpected_exit')
        self.assertEqual(result['logcatExitCode'], 0)
        self.assertTrue(result['errors'])
        self.assertFalse(result['intendedBoundedStop'])

    def test_eof_while_child_still_alive_is_error_then_owned_child_stops(self):
        capture = self.capture("import os,time; os.close(1); os.close(2); time.sleep(60)")
        result = self.finished(capture)
        self.assertEqual(result['stopReason'], 'unexpected_eof')
        self.assertTrue(result['errors'])
        self.assertTrue(result['ownedClientTerminationRequested'])

    def test_stop_escalation_only_affects_owned_resistant_child(self):
        unrelated = REAL_POPEN([sys.executable, '-c', 'import time; time.sleep(60)'])
        self.addCleanup(lambda: unrelated.wait(timeout=2))
        self.addCleanup(unrelated.terminate)
        capture = self.capture(
            "import signal,time; signal.signal(signal.SIGTERM,signal.SIG_IGN); print('ready',flush=True); time.sleep(60)")
        wait_until(lambda: capture._log_bytes > 0)
        started = time.monotonic()
        result = capture.stop()
        self.assertLess(time.monotonic() - started, 3)
        self.assertEqual(result['errors'], [])
        self.assertTrue(result['ownedClientKillRequested'])
        self.assertEqual(result['logcatExitCode'], -signal.SIGKILL)
        self.assertIsNone(unrelated.poll())

    def test_start_failure_is_preserved_and_stop_safe(self):
        capture = E.NativeEnvironmentCapture(self.root / 'unavailable')
        with mock.patch.object(E.subprocess, 'Popen', side_effect=FileNotFoundError(2, 'synthetic adb missing')):
            capture.start()
        result = capture.stop()
        self.assertEqual(result['stopReason'], 'start_error')
        self.assertEqual(result['errors'][0]['errorType'], 'FileNotFoundError')
        self.assertIsNone(result['logcatClientPid'])
        self.assertEqual(result, json.loads((capture.output / 'capture.json').read_text()))

    def test_short_output_write_is_error_with_truthful_partial_digest(self):
        ready = self.root / 'release-output'
        capture = self.capture("import os,time,pathlib\np=pathlib.Path(" + repr(str(ready)) + ")\n"
                               "while not p.exists(): time.sleep(.01)\nos.write(1,b'abcdefgh');time.sleep(60)")
        real_sink = capture._log

        class ShortSink:
            def write(self, data):
                return real_sink.write(data[:3])

            def close(self):
                real_sink.close()

        capture._log = ShortSink()
        ready.touch()
        result = self.finished(capture)
        self.assertEqual(result['stopReason'], 'capture_error')
        self.assertEqual(result['logBytes'], 3)
        self.assertTrue(result['errors'])

    def test_crash_metadata_failure_cannot_leave_owned_client_alive(self):
        capture = self.capture("import time; print('ready',flush=True); time.sleep(60)")
        wait_until(lambda: capture._log_bytes > 0)
        self.crashes.side_effect = RuntimeError('synthetic metadata failure')
        result = capture.stop()
        self.assertIsNotNone(capture._child.poll())
        self.assertFalse(result['collectorThreadAlive'])
        self.assertTrue(any(row['stage'] == 'crash_metadata' for row in result['errors']))

    def test_selector_creation_failure_is_explicit_and_reaps_child(self):
        with mock.patch.object(E.selectors, 'DefaultSelector', side_effect=OSError(24, 'synthetic fd limit')):
            capture = self.capture("import time; time.sleep(60)")
            result = self.finished(capture)
        self.assertEqual(result['stopReason'], 'capture_error')
        self.assertTrue(any(row.get('errno') == 24 for row in result['errors']))
        self.assertTrue(result['ownedClientTerminationRequested'])

    def test_thread_start_failure_preserves_report_and_reaps_real_child(self):
        with mock.patch.object(E.threading.Thread, 'start', side_effect=RuntimeError('synthetic thread limit')):
            capture = self.capture("import time; time.sleep(60)")
        result = self.finished(capture)
        self.assertEqual(result['stopReason'], 'start_error')
        self.assertEqual(result['errors'][0]['errorType'], 'RuntimeError')
        self.assertTrue(capture._child.stdout.closed)
        self.assertEqual(result, capture.stop())

    def test_host_sample_count_cannot_exceed_cap(self):
        capture = self.capture("import time; time.sleep(60)", duration_seconds=0.4,
                               sample_interval_seconds=0.001)
        result = self.finished(capture)
        self.assertEqual(len(result['hostSamples']), 100)
        self.assertTrue(result['hostSampleLimitReached'])
        self.assertEqual(result['errors'], [])

    def test_existing_output_is_not_overwritten(self):
        directory = self.root / 'existing'; directory.mkdir()
        sentinel = directory / 'capture.json'; sentinel.write_bytes(b'accepted-old-evidence')
        capture = E.NativeEnvironmentCapture(directory)
        with mock.patch.object(E.subprocess, 'Popen') as spawn:
            capture.start()
            result = capture.stop()
            spawn.assert_not_called()
        self.assertEqual(sentinel.read_bytes(), b'accepted-old-evidence')
        self.assertEqual(result['stopReason'], 'start_error')
        self.assertTrue(result['errors'])

    def test_invalid_bounds_refuse_before_any_process(self):
        cases = ({'serial': 'device-production'}, {'serial': 'emulator-5554;kill'},
                 {'max_bytes': True}, {'max_bytes': 0}, {'max_bytes': E.MAX_BYTES + 1},
                 {'duration_seconds': True}, {'duration_seconds': 181}, {'duration_seconds': float('nan')},
                 {'duration_seconds': float('inf')}, {'sample_interval_seconds': 0})
        with mock.patch.object(E.subprocess, 'Popen') as spawn:
            for options in cases:
                with self.subTest(options=options), self.assertRaises(ValueError):
                    E.NativeEnvironmentCapture(self.root / 'refused', **options)
            spawn.assert_not_called()
        self.assertFalse((self.root / 'refused').exists())


class HostMetadataPrivacy(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='mouse61-host-metadata-test-')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.proc = self.root / 'proc'; self.proc.mkdir()
        (self.proc / 'meminfo').write_text('MemTotal: 1000 kB\nMemAvailable: 700 kB\nSecret: PRIVATE 1\n')
        self.events = self.root / 'memory.events'
        self.events.write_text('oom 2\noom_kill 1\nprivate PRIVATE\n')

    def process(self, pid, executable='qemu-system-x86_64-headless', birth=1234):
        directory = self.proc / str(pid); directory.mkdir()
        (directory / 'exe').symlink_to('/synthetic/bin/' + executable)
        fields = ['S'] + ['0'] * 49
        fields[17], fields[19], fields[21] = '3', str(birth), '4'
        (directory / 'stat').write_text(str(pid) + ' (PRIVATE comm with (parentheses)) ' + ' '.join(fields) + '\n')
        for name in ('cmdline', 'environ', 'mem', 'maps'):
            (directory / name).write_text('PRIVATE-CREDENTIAL-NEVER-READ')
        return directory

    def test_only_allowed_process_numeric_fields_without_private_reads(self):
        self.process(42); self.process(99, 'python3')
        real_open = Path.open
        opened = []

        def guarded_open(path, *args, **kwargs):
            opened.append(path.name)
            if path.name in ('cmdline', 'environ', 'mem', 'maps'):
                raise AssertionError('Private process file read')
            return real_open(path, *args, **kwargs)

        with mock.patch.object(Path, 'open', guarded_open):
            result = E.host_snapshot(self.proc, self.events)
        self.assertEqual(result['processes'], [{'pid': 42, 'birthTicks': 1234, 'state': 'S', 'threads': 3,
                                              'executableName': 'qemu-system-x86_64-headless',
                                              'rssBytes': 4 * os.sysconf('SC_PAGE_SIZE')}])
        self.assertNotIn('PRIVATE', json.dumps(result))
        self.assertEqual(result['memoryEvents']['values'], {'oom': 2, 'oom_kill': 1})
        self.assertEqual(result['meminfoKiB']['values'], {'MemTotal': 1000, 'MemAvailable': 700})
        self.assertTrue(set(opened) <= {'stat', 'meminfo', 'memory.events'})

    def test_pid_reuse_is_rejected_instead_of_joining_two_identities(self):
        self.process(42)
        before = {'pid': 42, 'birthTicks': 1, 'state': 'S', 'threads': 1, 'rssPages': 1}
        after = {**before, 'birthTicks': 2}
        with mock.patch.object(E, '_process_stat', side_effect=[before, after]):
            result = E.host_snapshot(self.proc, self.events)
        self.assertEqual(result['processes'], [])
        self.assertEqual(result['processRaceCount'], 1)

    def test_process_list_and_missing_numeric_observations_are_explicitly_bounded(self):
        for pid in range(20, 30):
            self.process(pid)
        self.events.unlink()
        (self.proc / 'meminfo').write_text('MemAvailable: PRIVATE\n')
        result = E.host_snapshot(self.proc, self.events)
        self.assertEqual(len(result['processes']), E.MAX_PROCESSES)
        self.assertTrue(result['processListTruncated'])
        self.assertEqual(result['memoryEvents']['status'], 'unavailable')
        self.assertEqual(result['meminfoKiB']['status'], 'unavailable')
        self.assertNotIn('PRIVATE', json.dumps(result))

    def test_crash_files_are_metadata_only_and_symlinks_are_not_followed(self):
        crashes = self.root / 'android-runner'; crashes.mkdir()
        database = crashes / 'emu-crash-37.3.10.db'; database.mkdir()
        pending = database / 'pending'; pending.mkdir()
        dump = pending / 'synthetic.dmp'; dump.write_bytes(b'PRIVATE-MEMORY-CONTENTS')
        (pending / 'outside').symlink_to(self.root / 'proc')
        (crashes / 'unrelated-private-file').write_text('PRIVATE-OTHER')
        real_open = Path.open

        def guarded_open(path, *args, **kwargs):
            if str(path).startswith(str(crashes)):
                raise AssertionError('Crash file contents must not be opened')
            return real_open(path, *args, **kwargs)

        with mock.patch.object(Path, 'open', guarded_open):
            result = E.crash_metadata(crashes)
        self.assertEqual(result['status'], 'observed')
        self.assertFalse(result['contentsRead'])
        self.assertEqual(result['symlinksSkipped'], 1)
        self.assertTrue(any(row['name'].endswith('synthetic.dmp') and row['size'] == 23 for row in result['entries']))
        self.assertNotIn('PRIVATE', json.dumps(result))
        self.assertTrue(all(set(row) == {'name', 'size', 'mtimeNs'} for row in result['entries']))

    def test_crash_metadata_cap_and_symlink_root_are_explicit(self):
        crashes = self.root / 'android-runner'; crashes.mkdir()
        database = crashes / 'emu-crash-37.3.10.db'; database.mkdir()
        for index in range(70):
            (database / ('record-' + str(index))).touch()
        result = E.crash_metadata(crashes)
        self.assertLessEqual(len(result['entries']), E.MAX_CRASH_ENTRIES)
        self.assertTrue(result['truncated'])
        alias = self.root / 'alias'; alias.symlink_to(crashes, target_is_directory=True)
        self.assertEqual(E.crash_metadata(alias)['errorType'], 'SymlinkRoot')

    def test_syntax_accepts_python310_language(self):
        ast.parse(FILE.read_text(), feature_version=(3, 10))
        ast.parse(Path(__file__).read_text(), feature_version=(3, 10))


if __name__ == '__main__':
    unittest.main()
