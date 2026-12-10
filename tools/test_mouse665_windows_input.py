import copy
import ctypes
import importlib.util
import io
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location('mouse665_windows_input', Path(__file__).with_name('mouse665-windows-input.py'))
driver = importlib.util.module_from_spec(spec)
spec.loader.exec_module(driver)


def request():
    return {'schema': 1, 'owner': {'schema': 1, 'pid': 55, 'hwnd': '12',
            'clientBounds': {'x': -200, 'y': 8, 'width': 800, 'height': 600}},
            'point': {'x': 24, 'y': 34}, 'deltaX': -8, 'deltaY': 0}


class Windows65WheelInput(unittest.TestCase):
    def test_post_is_bracketed_by_real_observer_callbacks_and_never_claims_touch(self):
        events = []
        row = request()

        def observe(owner):
            self.assertEqual(owner, row['owner'])
            events.append('observe')
            return {'sequence': len(events)}

        def post(dx, dy):
            self.assertEqual((dx, dy), (-8, 0))
            events.append('post')
            return 1

        report = driver.dispatch_wheel(row, observe=observe, move=lambda point: events.append('move'),
                                       cursor=lambda: row['point'], post=post, now=lambda: 1000)
        self.assertEqual(events, ['observe', 'move', 'observe', 'post', 'observe'])
        self.assertIs(report['physical'], False)
        self.assertEqual(report['phaseSource'], 'none')
        self.assertEqual(report['request'], row)
        self.assertEqual(report['observations']['after']['sequence'], 5)

    def test_owner_loss_before_post_and_pointer_clipping_refuse_input(self):
        for failure in ('initial', 'before-post', 'pointer'):
            with self.subTest(failure=failure):
                events = []

                def observe(owner):
                    events.append('observe')
                    if failure == 'initial' or failure == 'before-post' and events.count('observe') == 2:
                        raise RuntimeError('Actual owner differs')

                with self.assertRaises(RuntimeError):
                    driver.dispatch_wheel(request(), observe=observe, move=lambda point: events.append('move'),
                                          cursor=lambda: {'x': 25 if failure == 'pointer' else 24, 'y': 34},
                                          post=lambda *_: events.append('post'))
                self.assertNotIn('post', events)

    def test_missing_post_or_changed_owner_after_input_cannot_produce_pass(self):
        for failure in ('post', 'after'):
            calls = []

            def observe(owner):
                calls.append('observe')
                if failure == 'after' and len(calls) == 3:
                    raise RuntimeError('Window moved after input')

            with self.subTest(failure=failure), self.assertRaises(RuntimeError):
                driver.dispatch_wheel(request(), observe=observe, move=lambda _: None,
                                      cursor=lambda: request()['point'], post=lambda *_: 0 if failure == 'post' else 1)

    def test_continuing_wheel_posts_once_per_exact_request_and_stops_at_the_bound(self):
        calls, events = [], []
        def post():
            calls.append(1)
        driver.wheel_cadence(request(), post, [*(f'next {i}\n' for i in range(20)), 'done 20\n'], events.append)
        self.assertEqual(events, ['MOUSE_665_WINDOWS_READY', 'MOUSE_665_WINDOWS_DONE 20'])
        self.assertEqual(len(calls), 20)
        for commands, sent in [(['next 0\n', 'next 0\n'], 1), (['next 1\n'], 0), (['done 2\n'], 0), (['next 0\n'], 1),
                               ([f'next {i}\n' for i in range(251)], 250)]:
            calls.clear()
            with self.assertRaises((RuntimeError, ValueError)):
                driver.wheel_cadence(request(), post, commands, lambda _: None)
            self.assertEqual(len(calls), sent)
        calls.clear()
        with self.assertRaises(RuntimeError):
            driver.wheel_cadence(request(), post, ['next 0\n'], lambda _: None, iter([0, 21]).__next__)
        with self.assertRaises(ValueError):
            driver.wheel_cadence({**request(), 'deltaX': 0, 'deltaY': 8}, post, ['next 0\n'], lambda _: None)
        self.assertEqual(calls, [])

    def test_exact_owner_point_and_single_bounded_axis_are_required(self):
        changes = [lambda row: row.update(extra=True), lambda row: row.update(schema=True),
                   lambda row: row['owner'].update(pid=0), lambda row: row['owner'].update(hwnd='0'),
                   lambda row: row['owner']['clientBounds'].update(width=0),
                   lambda row: row['point'].update(x=600), lambda row: row['point'].update(y=7),
                   lambda row: row.update(deltaX=0), lambda row: row.update(deltaY=1),
                   lambda row: row.update(deltaX=True), lambda row: row.update(deltaX=1.5),
                   lambda row: row.update(deltaX=1201)]
        for change in changes:
            row = copy.deepcopy(request())
            change(row)
            with self.subTest(row=row), self.assertRaises(ValueError):
                driver.validate_request(row)


class Windows65RoomInput(unittest.TestCase):
    def test_cover_is_classified_on_exact_refusal_never_in_place_of_it(self):
        retained, api, dwm = driver.retained_driver(), Mock(), Mock()
        target = {'schema': 1, 'pid': 11, 'hwnd': '6', 'clientBounds': {'x': 0, 'y': 0, 'width': 1000, 'height': 600}}
        refusal = 'Visible window above Mouse overlaps the owned capture client'

        def rect(hwnd, pointer):
            pointer._obj.right, pointer._obj.bottom = 1000, 600
            return 1

        def identity(hwnd, pointer):
            pointer._obj.value = 11 if hwnd == 6 else 39
            return 1

        api.GetWindowThreadProcessId.side_effect = identity
        api.GetClientRect.side_effect = api.GetWindowRect.side_effect = rect
        api.GetForegroundWindow.return_value = api.GetAncestor.return_value = 6
        api.GetTopWindow.return_value = 4
        api.GetWindow.side_effect = lambda hwnd, _: hwnd + 1
        api.IsIconic.return_value = False
        api.IsWindowVisible.side_effect = lambda hwnd: hwnd != 4
        dwm.DwmGetWindowAttribute.return_value = 0
        for name, marker in [('tooltips_class32', 'tooltip'), ('PrivateTestClass', 'other'), (None, None)]:
            def lookup(hwnd, buf, _capacity):
                self.assertEqual(hwnd, 5)
                if not name:
                    return 0
                buf.value = name
                return len(name)

            api.GetClassNameW.side_effect = lookup
            out, err = io.StringIO(), io.StringIO()
            with (self.subTest(kind=marker), patch.object(driver, 'retained_driver', return_value=retained),
                  patch.object(retained, 'user32', return_value=api), patch.object(ctypes, 'WinDLL', return_value=dwm, create=True),
                  patch.dict(driver.os.environ, CI='true', MOUSE_TEST_PROFILE=str(Path.cwd()),
                             MOUSE_664_WINDOWS_CAPTURE='1', MOUSE_665_RESTORED_OVERLAP='1'),
                  patch('sys.stdout', out), patch('sys.stderr', err)):
                with self.assertRaisesRegex(RuntimeError, '^' + refusal + '$'):
                    driver.main(['--input', 'window-observe', driver.json.dumps(target)])
                self.assertEqual(out.getvalue(), '')
                self.assertEqual(err.getvalue(), 'MOUSE_665_COVER ' + marker + ' 0\n' if marker else '')
                api.SendInput.assert_not_called()

    def test_welcome_posts_one_pair_only_to_the_foreground_owner_at_the_exact_point(self):
        spec = importlib.util.spec_from_file_location('welcome_retained', Path(__file__).with_name('mouse665-windows-retained.py'))
        retained = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(retained)
        hwnd = 2**54 + 13
        args = ['-45', '90', '55', str(hwnd)]
        for fault in (None, 'foreground', 'occluded', 'no-hit', 'wrong-pid', 'no-thread', 'pointer', 1, 2, 4, 5, 6):
            api, events, stdout = Mock(), [], io.StringIO()

            def cursor(pointer):
                pointer._obj.x, pointer._obj.y = (-44 if fault == 'pointer' else -45), 90
                return 1

            def owner(handle, pointer):
                self.assertEqual(handle, hwnd)
                pointer._obj.value = 56 if fault == 'wrong-pid' else 55
                return 0 if fault == 'no-thread' else 102

            def hit(point):
                self.assertEqual((point.x, point.y), (-45, 90))
                events.append('hit')
                return 0 if fault == 'no-hit' else 17

            def send(count, pointer, size):
                self.assertEqual((count, pointer._obj.type, size), (1, 0, ctypes.sizeof(pointer._obj)))
                events.append(pointer._obj.mi.dwFlags)
                return 1

            api.SetCursorPos.side_effect = lambda x, y: events.append((x, y)) or 1
            api.GetCursorPos.side_effect = cursor
            api.GetWindowThreadProcessId.side_effect = owner
            api.WindowFromPoint.side_effect = hit
            api.GetAncestor.return_value = hwnd + int(fault == 'occluded')
            api.GetAsyncKeyState.side_effect = lambda key: -32768 if fault == key else 1
            api.GetForegroundWindow.side_effect = lambda: events.append('foreground') or hwnd + int(fault == 'foreground')
            api.SendInput.side_effect = send
            with (self.subTest(fault=fault),
                  patch.dict(retained.os.environ, CI='true', MOUSE_TEST_PROFILE=str(Path(__file__).resolve().parent)),
                  patch.object(retained.wintypes, 'LONG', ctypes.c_int32),
                  patch.object(retained.wintypes, 'DWORD', ctypes.c_uint32),
                  patch.object(retained, 'user32', return_value=api), patch('sys.stdout', stdout),
                  patch.object(retained.time, 'sleep') as wait):
                if fault is None:
                    for bad in (args[:-1], [*args, '1'], [*args[:3], '0'], [*args[:3], str(2**64)],
                                ['2147483648', *args[1:]], [*args[:2], '05', args[3]], [*args[:2], str(2**32), args[3]]):
                        with self.assertRaises(ValueError):
                            retained.native_input('welcome-click', bad)
                    self.assertEqual(events, [])
                    retained.native_input('welcome-point', args)
                    self.assertEqual(events, [(-45, 90), 'hit', 'foreground'])
                    api.SendInput.assert_not_called()
                    wait.assert_not_called()
                    self.assertEqual(stdout.getvalue(), 'MOUSE_WINDOWS_INPUT_OK\n')
                    events.clear()
                    stdout.seek(0)
                    stdout.truncate()
                    api.GetAncestor.reset_mock()
                    retained.native_input('welcome-click', args)
                    self.assertEqual(events, [(-45, 90), 'hit', 'foreground', 2, 4])
                    self.assertEqual([x.args for x in wait.call_args_list], [(0.015,), (0.015,)])
                    api.GetAncestor.assert_called_once_with(17, 2)
                    self.assertEqual(stdout.getvalue(), 'MOUSE_WINDOWS_INPUT_OK\n')
                else:
                    with self.assertRaises(RuntimeError) as failure:
                        retained.native_input('welcome-click', args)
                    with self.assertRaises(RuntimeError):
                        retained.native_input('welcome-point', args)
                    self.assertEqual(api.SetCursorPos.call_count, 2)
                    api.SendInput.assert_not_called()
                    wait.assert_not_called()
                    self.assertEqual(stdout.getvalue(), '')
                    if fault != 'pointer':
                        observed = retained.json.loads(str(failure.exception).split(' ', 1)[1])
                        self.assertTrue(all(type(value) is bool for value in observed.values()))
                        self.assertFalse(all(observed.values()))

    def test_installed_room_driver_posts_only_the_exact_new_tab_chord_and_releases_control(self):
        spec = importlib.util.spec_from_file_location('room_retained', Path(__file__).with_name('mouse665-windows-retained.py'))
        retained = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(retained)
        calls, api, stdout = [], Mock(), io.StringIO()

        def send(count, pointer, size):
            event = pointer._obj
            self.assertEqual((count, size, event.type), (1, ctypes.sizeof(event), 1))
            calls.append((event.ki.wVk, event.ki.dwFlags))
            return 1

        api.SendInput.side_effect = send
        # Keep the real ctypes INPUT layout check with fixed-width Windows LONG/DWORD on a portable host.
        with (patch.dict(retained.os.environ, CI='true', MOUSE_TEST_PROFILE=str(Path(__file__).resolve().parent)),
              patch.object(retained.wintypes, 'LONG', ctypes.c_int32),
              patch.object(retained.wintypes, 'DWORD', ctypes.c_uint32),
              patch.object(retained, 'user32', return_value=api), patch('sys.stdout', stdout)):
            for refused in (['T'], ['ALT+T'], ['CTRL+SHIFT+T'], ['CTRL+T', 'CTRL+T']):
                with self.assertRaisesRegex(ValueError, 'Unsupported native test chord'):
                    retained.native_input('key', refused)
            self.assertEqual(calls, [])
            self.assertEqual(stdout.getvalue(), '')
            retained.native_input('key', ['CTRL+T'])
            self.assertEqual(calls, [(0x11, 0), (0x54, 0), (0x54, 2), (0x11, 2)])
            self.assertEqual(stdout.getvalue(), 'MOUSE_WINDOWS_INPUT_OK\n')


if __name__ == '__main__':
    unittest.main()
