"""Portable boundary tests for diagnostic-only observation of immutable29."""
import copy
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import struct
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch
import zlib
from contextlib import redirect_stdout


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def png(sequence=0):
    def chunk(kind, value):
        return struct.pack('>I', len(value)) + kind + value + struct.pack('>I', zlib.crc32(kind + value))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 1, 1, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(bytes((0, sequence % 256, 20, 30)))) + chunk(b'IEND', b''))


class Clock:
    def __init__(self):
        self.now, self.sleeps = 100.0, []

    def __call__(self):
        return self.now

    def sleep(self, seconds):
        if not 0 <= seconds <= 0.075:
            raise AssertionError('Observation tried an unbounded sleep')
        self.sleeps.append(seconds)
        self.now += seconds


class Reader:
    def __init__(self, *, count=None, sample=None):
        self.count, self.callback = count, sample
        self.alive_calls, self.sample_calls = 0, 0

    def alive(self):
        self.alive_calls += 1
        return self.count is None or self.sample_calls < self.count

    def sample(self):
        sequence = self.sample_calls
        self.sample_calls += 1
        return self.callback(sequence) if self.callback else ({'ownedSequence': sequence}, png(sequence))


class Function:
    """Callable Win32 stand-in that also accepts ctypes signature attributes."""
    def __init__(self, callback):
        self.callback = callback

    def __call__(self, *arguments):
        return self.callback(*arguments)


class NativeFixture:
    def __init__(self, module):
        self.pid, self.hwnd, self.owner = 42, 12, 42
        self.moves, self.state_reads, self.crops, self.calls = False, 0, [], []
        self.windows = [{'pid': 42, 'handle': 12, 'minimized': False, 'bounds': [100, 100, 1200, 800]}]

        def function(name, callback):
            def invoke(*arguments):
                self.calls.append(name)
                return callback(*arguments)
            return Function(invoke)

        def owner(_hwnd, pointer):
            pointer._obj.value = self.owner
            return 1

        def client(_hwnd, pointer):
            self.state_reads += 1
            value = pointer._obj
            value.left, value.top, value.right, value.bottom = 0, 0, 1200, 800
            return True

        def origin(_hwnd, pointer):
            pointer._obj.x, pointer._obj.y = 100 + int(self.moves and self.state_reads > 1), 100
            return True

        def bounds(_hwnd, pointer):
            value = pointer._obj
            value.left, value.top, value.right, value.bottom = 100, 100, 1300, 900
            return True

        def cursor(pointer):
            pointer._obj.x, pointer._obj.y = 350, 250
            return True

        api = SimpleNamespace(**{name: function(name, callback) for name, callback in {
            'GetWindowThreadProcessId': owner, 'GetClientRect': client, 'ClientToScreen': origin,
            'GetWindowRect': bounds, 'GetCursorPos': cursor, 'GetForegroundWindow': lambda: self.hwnd,
            'GetSystemMetrics': lambda key: {76: 0, 77: 0, 78: 1920, 79: 1080}[key],
            'IsWindowVisible': lambda _hwnd: True, 'IsIconic': lambda _hwnd: False,
        }.items()})
        self.reader = module.NativeReader.__new__(module.NativeReader)
        self.reader.api, self.reader.pid, self.reader.executable = api, self.pid, Path('/owned/Mouse Browser.exe')
        self.reader.driver = SimpleNamespace(native_windows=Mock(side_effect=lambda *args, **kwargs: self.windows))
        self.reader.alive = lambda: True

        def crop(rectangle):
            self.crops.append(copy.deepcopy(rectangle))
            return png()
        self.reader.desktop_crop = crop


class LegacyObserverTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.observer = load('mouse665-windows-legacy-observer.py')
        cls.retained = load('mouse665-windows-retained.py')

    def request(self, directory, **changes):
        return {'schema': 1, 'diagnosticOnly': True, 'version': '6.0.29', 'pid': 42,
                'executable': str(directory / 'Mouse Browser.exe'), 'deadline': 1000.0, **changes}

    def record(self, directory, reader, **changes):
        clock = Clock()
        report = self.observer.record(directory, self.request(directory, **changes), reader,
                                      clock=clock, sleep=clock.sleep)
        self.assertEqual(json.loads((directory / 'observation.json').read_bytes()), report)
        self.assertLessEqual((directory / 'observation.json').stat().st_size, 256 * 1024)
        self.assertIs(report['diagnosticOnly'], True)
        self.assertFalse({'pass', 'passed', 'status', 'accepted', 'physicalUserDeviceVerified'} & report.keys())
        for key in ('debuggerAttached', 'inputPosted', 'windowChanged', 'requestedRendering', 'clickCoordinatesObserved'):
            self.assertIs(report[key], False)
        return report, clock

    def test_ring_keeps_only_latest_32_frames_and_rebinds_every_overwritten_slot(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory, reader = Path(temporary), Reader(count=40)
            report, _ = self.record(directory, reader)
            self.assertEqual(report['sampleCount'], 40)
            self.assertEqual([row['sequence'] for row in report['samples']], list(range(8, 40)))
            self.assertEqual(len(list(directory.glob('frame-*.png'))), 32)
            for row in report['samples']:
                actual = (directory / row['frame']['name']).read_bytes()
                self.assertEqual(actual, png(row['sequence']))
                self.assertEqual(row['frame']['size'], len(actual))
                self.assertEqual(row['frame']['sha256'], hashlib.sha256(actual).hexdigest())
            self.assertEqual(report['stopped'], 'original process exited')

    def test_bad_or_over_2_mib_frames_are_diagnostic_errors_without_png_files(self):
        for payload in (png() + b'\0' * (2 * 1024**2), b'not a PNG', bytearray(png())):
            with self.subTest(kind=type(payload).__name__, size=len(payload)), tempfile.TemporaryDirectory() as temporary:
                directory = Path(temporary)
                report, _ = self.record(directory, Reader(count=1, sample=lambda _i: ({}, payload)))
                self.assertEqual(report['samples'][0]['error']['type'], 'RuntimeError')
                self.assertNotIn('frame', report['samples'][0])
                self.assertEqual(list(directory.glob('frame-*.png')), [])
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            payload = png().ljust(2 * 1024**2, b'\0')
            report, _ = self.record(directory, Reader(count=1, sample=lambda _i: ({}, payload)))
            self.assertEqual(report['samples'][0]['frame']['size'], 2 * 1024**2)

    def test_metadata_over_256_kib_does_not_replace_last_bounded_manifest(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory, clock = Path(temporary), Clock()
            reader = Reader(count=1, sample=lambda _i: ({'unexpected': 'x' * (256 * 1024)}, None))
            with self.assertRaisesRegex(RuntimeError, 'metadata exceeded'):
                self.observer.record(directory, self.request(directory), reader, clock=clock, sleep=clock.sleep)
            manifest = (directory / 'observation.json').read_bytes()
            self.assertLessEqual(len(manifest), 256 * 1024)
            self.assertEqual(json.loads(manifest)['sampleCount'], 0)
            self.assertEqual(reader.sample_calls, 1)
            self.assertEqual(clock.sleeps, [])

    def test_original_deadline_and_fixed_60_second_cap_never_extend_each_other(self):
        for deadline, elapsed in ((99.0, 0), (100.23, 230), (1000.0, 60000)):
            with self.subTest(deadline=deadline), tempfile.TemporaryDirectory() as temporary:
                reader = Reader(sample=lambda _i: ({'owned': True}, None))
                report, clock = self.record(Path(temporary), reader, deadline=deadline)
                self.assertEqual(report['elapsedMs'], elapsed)
                self.assertEqual(report['stopped'], 'fixed observation deadline')
                self.assertLessEqual(clock.now, 100 + elapsed / 1000)
                self.assertTrue(all(row['elapsedMs'] <= elapsed for row in report['samples']))
                if elapsed == 0:
                    self.assertEqual((reader.alive_calls, reader.sample_calls), (0, 0))

    def test_stop_file_is_honored_before_first_or_next_native_read(self):
        for after in (0, 1):
            with self.subTest(after=after), tempfile.TemporaryDirectory() as temporary:
                directory = Path(temporary)
                if after == 0:
                    (directory / 'stop').touch()

                def sample(_sequence):
                    (directory / 'stop').touch()
                    return {'owned': True}, None

                reader = Reader(sample=sample)
                report, _ = self.record(directory, reader)
                self.assertEqual((reader.sample_calls, reader.alive_calls), (after, after))
                self.assertEqual(report['stopped'], 'parent stopped observation')

    def test_original_process_exit_stops_without_sampling_a_reused_pid(self):
        for count in (0, 2):
            with self.subTest(count=count), tempfile.TemporaryDirectory() as temporary:
                reader = Reader(count=count)
                report, _ = self.record(Path(temporary), reader)
                self.assertEqual(reader.sample_calls, count)
                self.assertEqual(report['stopped'], 'original process exited')

    def test_invalid_requests_fail_before_output_or_any_native_reader_call(self):
        changes = ({'version': '6.0.65'}, {'pid': 0}, {'pid': -1}, {'pid': True}, {'pid': '42'},
                   {'schema': True}, {'diagnosticOnly': False}, {'executable': 'relative.exe'},
                   {'deadline': float('nan')}, {'deadline': float('inf')}, {'deadline': True}, {'passed': True})
        for change in changes:
            with self.subTest(change=change), tempfile.TemporaryDirectory() as temporary:
                directory, reader, clock = Path(temporary), Reader(), Clock()
                with self.assertRaises(ValueError):
                    self.observer.record(directory, self.request(directory, **change), reader,
                                          clock=clock, sleep=clock.sleep)
                self.assertEqual((reader.alive_calls, reader.sample_calls), (0, 0))
                self.assertEqual(list(directory.iterdir()), [])

    def test_linked_ring_slot_is_never_removed_or_overwritten(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory, clock = Path(temporary), Clock()
            preserved = directory / 'original.png'
            preserved.write_bytes(png(99))
            os.link(preserved, directory / 'frame-00.png')
            reader = Reader(count=1)
            with self.assertRaisesRegex(RuntimeError, 'owned ordinary file'):
                self.observer.record(directory, self.request(directory), reader, clock=clock, sleep=clock.sleep)
            self.assertEqual(preserved.read_bytes(), png(99))
            self.assertEqual((directory / 'frame-00.png').read_bytes(), png(99))
            self.assertEqual(reader.sample_calls, 0)

    def test_native_reader_refuses_foreign_pid_before_desktop_readback(self):
        fixture = NativeFixture(self.observer)
        fixture.windows[0]['pid'] = 99
        observation, image = fixture.reader.sample()
        self.assertIsNone(image)
        self.assertIn('captureSkipped', observation)
        self.assertEqual(fixture.crops, [])
        fixture = NativeFixture(self.observer)
        fixture.owner = 99
        with self.assertRaisesRegex(RuntimeError, 'PID/HWND'):
            fixture.reader.sample()
        self.assertEqual(fixture.crops, [])

    def test_native_reader_discards_pixels_if_client_moves_between_observations(self):
        stable = NativeFixture(self.observer)
        observation, image = stable.reader.sample()
        self.assertEqual(image, png())
        self.assertEqual(observation['before']['clientBounds'], observation['after']['clientBounds'])
        moved = NativeFixture(self.observer)
        moved.moves = True
        observation, image = moved.reader.sample()
        self.assertIsNone(image)
        self.assertEqual(len(moved.crops), 1)
        self.assertEqual(observation['captureSkipped'], 'original client moved during readback')
        self.assertNotEqual(observation['before']['clientBounds'], observation['after']['clientBounds'])

    def test_only_completed_exact_current_legacy_stage_can_start_observation(self):
        marker = 'MOUSE_WINDOWS_STEP agentPTYLocalMCP'
        for text in (marker + '\n', marker + '\r\n', 'MOUSE_WINDOWS_STEP earlier\n' + marker + '\n'):
            self.assertTrue(self.retained.legacy_observation_stage(text))
        for text in (marker, repr(marker) + '\n', marker + ' extra\n',
                     marker + '\nMOUSE_WINDOWS_STEP later\n',
                     marker + '\nMOUSE_SMOKE_EXIT_REQUESTED 0\n',
                     marker + '\nMOUSE_WINDOWS_NATIVE_CLOSE_REQUESTED\n'):
            with self.subTest(text=text):
                self.assertFalse(self.retained.legacy_observation_stage(text))

    def test_observer_start_owns_separate_child_and_caps_original_deadline(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            args = [str(directory / 'Mouse Browser.exe'), '--mouse-windows-smoke-write']
            environment = {'CI': 'true', 'MOUSE_TEST_PROFILE': str(directory / 'profile'),
                           'GH_TOKEN': 'test-only', 'GITHUB_TOKEN': 'test-only'}
            worker = Mock(pid=91)
            with patch.object(self.retained.subprocess, 'Popen', return_value=worker) as start, \
                    patch.object(self.retained.subprocess, 'CREATE_NO_WINDOW', 0x08000000, create=True), \
                    patch.object(self.retained.time, 'monotonic', return_value=100):
                observer = self.retained.start_legacy_observation(args, environment, directory / 'mouse-629-write.log', 42, 1500)
            try:
                request = json.loads((observer['directory'] / 'request.json').read_bytes())
                self.assertEqual((request['pid'], request['version'], request['deadline']), (42, '6.0.29', 160))
                self.assertIs(request['diagnosticOnly'], True)
                self.assertIs(observer['process'], worker)
                command = start.call_args.args[0]
                self.assertEqual(Path(command[1]).name, 'mouse665-windows-legacy-observer.py')
                self.assertEqual(Path(command[2]), observer['directory'] / 'request.json')
                self.assertEqual(start.call_args.kwargs['creationflags'], 0x08000000)
                self.assertFalse({'GH_TOKEN', 'GITHUB_TOKEN'} & start.call_args.kwargs['env'].keys())
            finally:
                observer['log'].close()

    def test_wrong_old_write_caller_is_refused_before_spawning(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            args = [str(directory / 'Mouse Browser.exe'), '--mouse-windows-smoke-write']
            environment = {'CI': 'true', 'MOUSE_TEST_PROFILE': str(directory / 'profile')}
            output = directory / 'mouse-629-write.log'
            cases = (([args[0], '--mouse-windows-smoke-read'], environment, output, 42),
                     (args, {**environment, 'CI': 'false'}, output, 42),
                     (args, environment, directory / 'mouse-664-write.log', 42),
                     (args, {**environment, 'MOUSE_TEST_PROFILE': 'relative'}, output, 42),
                     (args, environment, output, True))
            with patch.object(self.retained.subprocess, 'Popen') as start:
                for supplied, env, log, pid in cases:
                    with self.subTest(args=supplied, pid=pid, log=log.name), self.assertRaises(ValueError):
                        self.retained.start_legacy_observation(supplied, env, log, pid, 1500)
                start.assert_not_called()
            self.assertEqual(list(directory.iterdir()), [])

    def test_observer_start_failure_preserves_original_exit_one_without_retry(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory, clock = Path(temporary), Clock()
            process = Mock(pid=42, returncode=1)
            process.poll.side_effect = [None, None, 1]

            def start(_args, **kwargs):
                kwargs['stdout'].write('MOUSE_WINDOWS_STEP agentPTYLocalMCP\n')
                kwargs['stdout'].flush()
                return process

            with patch.object(self.retained.subprocess, 'Popen', side_effect=start) as native_start, \
                    patch.object(self.retained, 'start_legacy_observation', side_effect=OSError('diagnostic unavailable')) as diagnostic, \
                    patch.object(self.retained, 'kill_owned_tree') as cleanup, \
                    patch.object(self.retained.time, 'monotonic', side_effect=clock), \
                    patch.object(self.retained.time, 'sleep', side_effect=lambda seconds: setattr(clock, 'now', clock.now + seconds)), \
                    redirect_stdout(io.StringIO()), \
                    self.assertRaisesRegex(RuntimeError, '^Native process failed with code 1; see mouse-629-write.log$'):
                self.retained.run_logged(['owned.exe', '--mouse-windows-smoke-write'], {'CI': 'true'},
                                         directory / 'mouse-629-write.log', 1500, observe_legacy=True)
            self.assertEqual(native_start.call_count, 1)
            diagnostic.assert_called_once()
            self.assertEqual(diagnostic.call_args.args[-1], 1600)
            cleanup.assert_called_once_with(process)
            process.kill.assert_not_called()

    def test_stop_timeout_kills_only_the_observer_and_cleanup_errors_stay_diagnostic(self):
        with tempfile.TemporaryDirectory() as temporary:
            worker, original, log = Mock(pid=91), Mock(pid=42), Mock()
            worker.wait.side_effect = [self.retained.subprocess.TimeoutExpired('observer', 0.3), 0]
            with patch.object(self.retained.subprocess, 'run') as external:
                self.retained.stop_legacy_observation({'process': worker, 'directory': Path(temporary), 'log': log})
                external.assert_not_called()
            worker.kill.assert_called_once_with()
            self.assertEqual([call.kwargs['timeout'] for call in worker.wait.call_args_list], [0.3, 1])
            original.kill.assert_not_called()
            log.close.assert_called_once_with()
            self.assertTrue((Path(temporary) / 'stop').is_file())
            broken = Mock(pid=92)
            broken.wait.side_effect = OSError('worker unavailable')
            broken.poll.return_value = None
            broken.kill.side_effect = OSError('worker already gone')
            broken_log = Mock()
            broken_log.close.side_effect = OSError('diagnostic log unavailable')
            with redirect_stdout(io.StringIO()) as printed:
                self.retained.stop_legacy_observation({'process': broken, 'directory': Path(temporary), 'log': broken_log})
            self.assertIn('MOUSE_629_PASSIVE_DIAGNOSTIC_FAILED OSError', printed.getvalue())


if __name__ == '__main__':
    unittest.main()
