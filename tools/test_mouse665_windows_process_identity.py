"""Exercise the actual update helper with a controlled Windows kernel boundary.

No OS input is sent. Handles, image queries, FILETIME values and exit transitions
are explicit fixtures; the production identity and orchestration methods run.
"""
import copy
import ctypes
import hashlib
import importlib.util
import os
from pathlib import Path
import tempfile
import types
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location('mouse664_process_identity_window', Path(__file__).with_name('mouse665-windows-update-window.py'))
W = importlib.util.module_from_spec(spec)
spec.loader.exec_module(W)

SID = 'S-1-5-21-111-222-333-1001'
OTHER_SID = 'S-1-5-21-111-222-333-1002'
BIRTH = 132537600000000001  # Deliberately not exactly representable as a JS Number.


class Clock:
    def __init__(self):
        self.now, self.pauses = 0, []

    def __call__(self):
        return self.now

    def pause(self, duration):
        self.pauses.append(duration)
        self.now += duration


class Kernel:
    """Only the documented handle API boundary is substituted."""
    def __init__(self, record):
        self.record = copy.deepcopy(record)
        self.queue, self.handles, self.closed, self.events = [], {}, [], []
        self.next_handle = 100

    def OpenProcess(self, access, inherit, pid):
        self.events.append(('open', access, inherit, pid))
        record = copy.deepcopy(self.queue.pop(0) if self.queue else self.record)
        if record.get('openFailure'):
            return 0
        self.next_handle += 1
        self.handles[self.next_handle] = record
        return self.next_handle

    def CloseHandle(self, handle):
        if handle in self.closed:
            raise AssertionError('Double close of a controlled process handle')
        self.events.append(('close', handle))
        self.closed.append(handle)
        return 1

    def live(self, handle):
        if handle in self.closed:
            raise AssertionError('Read after process handle close')
        return self.handles[handle]

    def WaitForSingleObject(self, handle, timeout):
        if timeout != 0:
            raise AssertionError('Identity checks must be nonblocking')
        record = self.live(handle)
        self.events.append(('wait', handle))
        return record.get('waitFailure', 258 if record.get('running', True) else 0)

    def GetProcessId(self, handle):
        self.events.append(('pid', handle))
        return self.live(handle)['pid']

    def QueryFullProcessImageNameW(self, handle, flags, buffer, length):
        self.events.append(('image', handle))
        record = self.live(handle)
        if record.get('imageFailure'):
            return 0
        buffer.value = record['executable']
        ctypes.cast(length, ctypes.POINTER(W.wintypes.DWORD)).contents.value = len(buffer.value)
        return 1

    def GetProcessTimes(self, handle, creation, exit_time, kernel_time, user_time):
        self.events.append(('times', handle))
        record = self.live(handle)
        if record.get('timesFailure'):
            return 0
        result = ctypes.cast(creation, ctypes.POINTER(W.wintypes.FILETIME)).contents
        result.dwLowDateTime = record['birth'] & 0xffffffff
        result.dwHighDateTime = record['birth'] >> 32
        if record.get('exitDuringTimes'):
            record['running'] = False
        return 1

    def GetExitCodeProcess(self, handle, code):
        self.events.append(('exit-code', handle))
        record = self.live(handle)
        if record.get('exitCodeFailure'):
            return 0
        ctypes.cast(code, ctypes.POINTER(W.wintypes.DWORD)).contents.value = record.get('exitCode', 0)
        return 1


class ProcessIdentityTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.profile = self.root / 'owned-profile'
        self.profile.mkdir()
        self.exe = self.root / 'Mouse Browser.exe'
        self.exe.write_bytes(b'controlled owned executable')
        self.other_exe = self.root / 'other.exe'
        self.other_exe.write_bytes(b'controlled other executable')
        self.sentinel = self.profile / W.SENTINEL
        self.sentinel.write_bytes(b'a' * 64)
        self.pid = 7444 if os.getpid() != 7444 else 7445
        self.environment = {'CI': 'true', 'MOUSE_TEST_PROFILE': str(self.profile)}
        self.identity = {'pid': self.pid, 'creationTime100ns': str(BIRTH), 'userSID': SID}
        self.config = {'action': 'identity', 'ownerScope': dict(W.WINDOWS65_OWNER),
                       'profile': str(self.profile), 'executable': str(self.exe), 'pid': self.pid,
                       'ownerSentinel': {'name': W.SENTINEL, 'sha256': hashlib.sha256(b'a' * 64).hexdigest()},
                       'timeoutMs': 100, 'quitTimeoutMs': 100}
        self.clock = Clock()

    def native(self, **change):
        record = {'pid': self.pid, 'birth': BIRTH, 'userSID': SID, 'executable': str(self.exe), 'running': True, **change}
        kernel = Kernel(record)
        native = W.WindowsNative.__new__(W.WindowsNative)
        native.config = dict(self.config)
        native.kernel, native.handles, native.user_sid = kernel, {}, SID
        native.existing = types.SimpleNamespace(same_executable_path=W.same_path)
        def forbidden_separate_lookup(_pid):
            raise AssertionError('Current identity must not open a separate image-query handle')
        native.existing.process_image = forbidden_separate_lookup
        def sid(handle):
            kernel.events.append(('sid', handle))
            return kernel.live(handle)['userSID']
        native._sid = sid
        def windows():
            process = native.identity(self.pid)
            return [] if process is None else [{'process': process, 'window': {
                'handle': 77, 'pid': self.pid, 'visible': True,
                'bounds': {'x': 20, 'y': 30, 'width': 600, 'height': 400}}}]
        native.windows = windows
        def focus(process, window):
            handle = native.handles.get(process['pid'])
            self.assertIsNotNone(handle)
            self.assertNotIn(handle, kernel.closed)
            kernel.events.append(('focus', handle, window['handle']))
            return True
        native.focus = focus
        def click(x, y):
            handle = native.handles.get(self.pid)
            self.assertIsNotNone(handle)
            self.assertNotIn(handle, kernel.closed)
            kernel.events.append(('click', handle, x, y))
        native.click = click
        def quit_native():
            handle = native.handles[self.pid]
            kernel.events.append(('quit', handle))
            kernel.live(handle)['running'] = False
        native.quit = quit_native
        return native

    def execute(self, native, config=None, environment=None):
        native.config = copy.deepcopy(config or self.config)
        with patch.object(W.sys, 'platform', 'win32'):
            return W.execute(native.config, environment or self.environment, native, self.clock, self.clock.pause)

    def click_config(self):
        return {**self.config, 'action': 'click', 'expectedIdentity': dict(self.identity), 'x': 150, 'y': 150}

    def witness_config(self, birth=BIRTH - 1):
        value = {**self.config, 'action': 'witness-quit', 'excludeIdentity': {**self.identity, 'creationTime100ns': str(birth)}}
        del value['pid']
        return value

    def assert_closed(self, native):
        self.assertCountEqual(native.kernel.closed, native.kernel.handles)
        self.assertEqual(native.handles, {})

    def test_identity_action_is_one_live_handle_read_without_window_focus_input_or_sleep(self):
        native = self.native()
        native.windows = lambda: self.fail('Identity action must not enumerate windows')
        original = copy.deepcopy(self.config)
        result = self.execute(native)
        self.assertTrue(result['ok'])
        self.assertFalse(result['terminationUsed'])
        self.assertEqual(result['action'], 'identity')
        self.assertEqual(result['ownerScope'], W.WINDOWS65_OWNER)
        self.assertEqual(result['process'], {'pid': self.pid, 'executable': str(self.exe), 'sameUser': True,
                                            'userSID': SID, 'identity': self.identity})
        self.assertIsInstance(result['process']['identity']['creationTime100ns'], str)
        self.assertNotEqual(str(int(float(BIRTH))), str(BIRTH))
        self.assertEqual(self.config, original)
        self.assertEqual(self.clock.pauses, [])
        for field in ('window', 'nativeInput', 'exit'):
            self.assertNotIn(field, result)
        self.assertEqual([event for event in native.kernel.events if event[0] == 'open'], [('open', 0x101000, False, self.pid)])
        self.assertEqual({event[1] for event in native.kernel.events if event[0] in ('image', 'sid', 'times', 'pid')}, {101})
        self.assert_closed(native)

    def test_same_handle_image_binding_rejects_the_old_separate_lookup_race(self):
        current = self.native(executable=str(self.other_exe), birth=BIRTH + 1)
        self.assertIsNone(current.identity(self.pid))
        self.assert_closed(current)
        legacy = self.native(executable=str(self.other_exe), birth=BIRTH + 1)
        del legacy.config['ownerScope']
        legacy.existing.process_image = lambda _pid: str(self.exe)
        # The actual unchanged legacy method reads the old image separately,
        # then the replacement process's time; current scope refuses that race.
        old = legacy.identity(self.pid)
        self.assertEqual(old['executable'], str(self.exe))
        self.assertEqual(old['identity']['creationTime100ns'], str(BIRTH + 1))
        self.assertFalse(any(event[0] == 'image' for event in legacy.kernel.events))
        self.assert_closed(legacy)

    def test_kernel_failure_exit_and_wrong_owner_never_return_identity_or_leak_handles(self):
        cases = [({'running': False}, None), ({'exitDuringTimes': True}, None),
                 ({'userSID': OTHER_SID}, 'another user'), ({'pid': self.pid + 1}, 'another PID'),
                 ({'birth': 0}, 'FILETIME decimal string'), ({'imageFailure': True}, 'process executable'),
                 ({'timesFailure': True}, 'process creation identity'), ({'waitFailure': 0xffffffff}, 'whether the owned')]
        for change, message in cases:
            with self.subTest(change=change):
                native = self.native(**change)
                if message is None:
                    self.assertIsNone(native.identity(self.pid))
                else:
                    with self.assertRaisesRegex(RuntimeError, message):
                        native.identity(self.pid)
                self.assert_closed(native)
        missing = self.native(openFailure=True)
        with self.assertRaisesRegex(RuntimeError, 'no longer live') as failure:
            self.execute(missing)
        self.assertFalse(failure.exception.native_facts['ok'])
        self.assert_closed(missing)

    def test_current_scope_and_owned_profile_refuse_before_native_observation(self):
        changes = [{'ownerScope': None}, {'ownerScope': {}}, {'ownerScope': {'platform': 'darwin', 'version': '6.0.65'}},
                   {'ownerScope': {'platform': 'win32', 'version': '6.0.63'}},
                   {'ownerScope': {**W.WINDOWS65_OWNER, 'extra': True}}, {'pid': True}, {'pid': 0}, {'pid': 1 << 32},
                   {'excludePid': self.pid}, {'x': 1}, {'expectedIdentity': self.identity}]
        for change in changes:
            with self.subTest(change=change):
                native = self.native()
                with self.assertRaises(RuntimeError):
                    self.execute(native, {**self.config, **change})
                self.assertEqual(native.kernel.events, [])
        no_scope = dict(self.config)
        del no_scope['ownerScope']
        with self.assertRaisesRegex(RuntimeError, 'current Windows65 owner'):
            self.execute(self.native(), no_scope)
        with patch.object(W.sys, 'platform', 'linux'), self.assertRaisesRegex(RuntimeError, 'actual Windows host'):
            W.configuration(self.config, self.environment)
        for environment in [{'CI': 'false', 'MOUSE_TEST_PROFILE': str(self.profile)}, {'CI': 'true', 'MOUSE_TEST_PROFILE': str(self.root)}]:
            native = self.native()
            with self.assertRaises(RuntimeError):
                self.execute(native, environment=environment)
            self.assertEqual(native.kernel.events, [])
        self.sentinel.write_bytes(b'b' * 64)
        native = self.native()
        with self.assertRaisesRegex(RuntimeError, 'sentinel differs'):
            self.execute(native)
        self.assertEqual(native.kernel.events, [])

    def test_identity_tuple_rejects_lossy_noncanonical_missing_or_foreign_fields(self):
        invalid = [None, {}, {**self.identity, 'extra': True}, {**self.identity, 'pid': True},
                   {**self.identity, 'pid': 0}, {**self.identity, 'pid': 1 << 32},
                   *({**self.identity, 'creationTime100ns': value} for value in [BIRTH, float(BIRTH), '0', '01', '-1', '1e17', str(1 << 64), '', None]),
                   *({**self.identity, 'userSID': value} for value in ['', None, 'S-0-5-21', 'not-a-sid', 'S-1-5-' + '1' * 200])]
        for value in invalid:
            with self.subTest(value=value), self.assertRaises(RuntimeError):
                W.windows_identity(value)
        for field in ('expectedIdentity', 'excludeIdentity'):
            native = self.native()
            config = self.click_config() if field == 'expectedIdentity' else self.witness_config()
            config[field] = {**config[field], 'userSID': OTHER_SID}
            with self.assertRaisesRegex(RuntimeError, 'belongs to another user'):
                self.execute(native, config)
            self.assertEqual(native.kernel.events, [])
        legacy = self.click_config()
        del legacy['ownerScope']
        with self.assertRaisesRegex(RuntimeError, 'cannot fall back'):
            self.execute(self.native(), legacy)

    def test_tuple_exclusion_allows_reused_pid_but_rejects_same_instance_and_ambiguity(self):
        native = self.native()
        row = native.windows()[0]
        self.assertIs(W.choose_window([row], self.witness_config()), row)
        self.assertIsNone(W.choose_window([row], self.witness_config(BIRTH)))
        self.assertIsNone(W.choose_window([row], {'action': 'witness-quit', 'excludePid': self.pid}))
        other = copy.deepcopy(row)
        other['process']['identity']['creationTime100ns'] = str(BIRTH + 1)
        with self.assertRaisesRegex(RuntimeError, 'Multiple matching Windows process instances'):
            W.choose_window([row, other], self.witness_config())
        with self.assertRaisesRegex(RuntimeError, 'different Windows process instance'):
            W.choose_window([other], self.click_config())
        for mutate in (lambda item: item['process'].update(sameUser=False),
                       lambda item: item['process'].update(userSID=OTHER_SID),
                       lambda item: item['window'].update(pid=self.pid + 1)):
            item = copy.deepcopy(row)
            mutate(item)
            with self.assertRaises(RuntimeError):
                W.choose_window([item], self.click_config())
        self.assert_closed(native)

    def test_current_click_holds_the_exact_process_through_focus_and_input(self):
        native = self.native()
        result = self.execute(native, self.click_config())
        self.assertTrue(result['ok'])
        self.assertEqual(result['process']['identity'], self.identity)
        events = native.kernel.events
        opens = [item for item in events if item[0] == 'open']
        self.assertEqual(len(opens), 3)  # Window identity, pre-input read, held input handle.
        focus = next(item for item in events if item[0] == 'focus')
        click = next(item for item in events if item[0] == 'click')
        self.assertEqual(focus[1], click[1])
        self.assertGreater(events.index(('close', click[1])), events.index(click))
        between = events[events.index(focus) + 1:events.index(click)]
        self.assertEqual({item[1] for item in between if item[0] in ('image', 'times', 'sid')}, {click[1]})
        self.assertEqual(self.clock.pauses, [])
        self.assert_closed(native)

    def test_changed_birth_before_hold_or_exit_after_focus_prevents_click(self):
        native = self.native()
        native.kernel.queue = [copy.deepcopy(native.kernel.record) for _ in range(3)]
        native.kernel.queue[-1]['birth'] += 1
        with self.assertRaisesRegex(RuntimeError, 'changed before its input handle was held'):
            self.execute(native, self.click_config())
        self.assertFalse(any(item[0] in ('focus', 'click', 'quit') for item in native.kernel.events))
        self.assert_closed(native)
        native = self.native()
        original_focus = native.focus
        def exit_during_focus(process, window):
            result = original_focus(process, window)
            native.kernel.live(native.handles[self.pid])['running'] = False
            return result
        native.focus = exit_during_focus
        with self.assertRaisesRegex(RuntimeError, 'exited before native input'):
            self.execute(native, self.click_config())
        self.assertFalse(any(item[0] == 'click' for item in native.kernel.events))
        self.assert_closed(native)

    def test_reused_pid_witness_uses_held_identity_and_actual_graceful_exit_result(self):
        native = self.native()
        result = self.execute(native, self.witness_config())
        self.assertTrue(result['ok'])
        self.assertEqual(result['process']['pid'], self.witness_config()['excludeIdentity']['pid'])
        self.assertNotEqual(result['process']['identity'], self.witness_config()['excludeIdentity'])
        self.assertEqual(result['nativeInput']['accelerator'], 'Ctrl+Q')
        self.assertEqual(result['exit'], {'observed': True, 'exitCode': 0, 'graceful': True,
                                          'terminationUsed': False, 'method': 'production native quit accelerator'})
        events = native.kernel.events
        self.assertEqual(len([item for item in events if item[0] == 'open']), 3)
        held = next(item[1] for item in events if item[0] == 'quit')
        self.assertIn(('exit-code', held), events)
        self.assertEqual(self.clock.pauses, [])
        self.assert_closed(native)

    def test_same_instance_dead_before_quit_and_failed_exit_remain_failures(self):
        native = self.native()
        with self.assertRaisesRegex(RuntimeError, 'No unique'):
            self.execute(native, self.witness_config(BIRTH))
        self.assertFalse(any(item[0] in ('focus', 'click', 'quit') for item in native.kernel.events))
        self.assert_closed(native)
        for failure in ({'exitCode': 9}, {'exitCodeFailure': True}):
            with self.subTest(failure=failure):
                native = self.native(**failure)
                with self.assertRaisesRegex(RuntimeError, 'exit code|exited unsuccessfully') as caught:
                    self.execute(native, self.witness_config())
                self.assertFalse(caught.exception.native_facts['ok'])
                self.assertFalse(caught.exception.native_facts['terminationUsed'])
                self.assertNotIn('exit', caught.exception.native_facts)
                self.assert_closed(native)
        native = self.native()
        def die_before_quit(process, _window):
            native.kernel.live(native.handles[process['pid']])['running'] = False
            return True
        native.focus = die_before_quit
        with self.assertRaisesRegex(RuntimeError, 'exited before native input'):
            self.execute(native, self.witness_config())
        self.assertFalse(any(item[0] == 'quit' for item in native.kernel.events))
        self.assert_closed(native)

    def test_legacy_click_keeps_the_original_default_without_current_handle_hooks(self):
        native = self.native()
        config = {**self.config, 'action': 'click', 'x': 150, 'y': 150}
        del config['ownerScope']
        native.existing.process_image = lambda _pid: str(self.exe)
        native.focus = lambda _process, _window: True
        native.click = lambda x, y: native.kernel.events.append(('legacy-click', x, y))
        native.begin_input = lambda _process: self.fail('Legacy click cannot enter the current identity contract')
        native.verify_input = native.begin_input
        result = self.execute(native, config)
        self.assertTrue(result['ok'])
        self.assertNotIn('ownerScope', result)
        self.assertIn(('legacy-click', 150, 150), native.kernel.events)
        self.assertFalse(any(item[0] == 'image' for item in native.kernel.events))
        self.assert_closed(native)


if __name__ == '__main__':
    unittest.main()
