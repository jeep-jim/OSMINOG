"""Portable checks of the owned button child. No Windows input is issued."""
from contextlib import redirect_stdout
import ctypes
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location('menu_button', Path(__file__).with_name('mouse665-windows-system-menu-button.py'))
child = importlib.util.module_from_spec(spec)
spec.loader.exec_module(child)
source = child.source
REQUEST = {'schema': 1, 'pid': 101, 'hwnd': '303', 'threadId': 202, 'point': {'x': 891, 'y': 806},
           'clientBounds': {'x': 0, 'y': 0, 'width': 1100, 'height': 820},
           'displayBounds': {'x': 0, 'y': 0, 'width': 1440, 'height': 900}}


class SystemMenuButton(unittest.TestCase):
    def setUp(self):
        self.events, self.elapsed = [], 0
        self.coords = [REQUEST['point']] * 2
        self.results = [1, 1]
        self.held = set()
        def cursor(buffer):
            self.events.append('cursor')
            pt = self.coords.pop(0)
            buffer._obj.x, buffer._obj.y = pt['x'], pt['y']
            return 1
        def send(count, buffer, size):
            row = buffer._obj
            self.assertEqual((count, size, row.type), (1, 40 if ctypes.sizeof(ctypes.c_void_p) == 8 else 28, 0))
            self.assertEqual((row.mouse.dx, row.mouse.dy, row.mouse.data, row.mouse.time, row.mouse.extra), (0,)*5)
            self.events.append(row.mouse.flags)
            sent = self.results.pop(0)
            if sent == 1:
                if row.mouse.flags == 2:
                    self.held.add(1)
                else:
                    self.held.discard(1)
            return sent
        self.api = SimpleNamespace(GetCursorPos=Mock(side_effect=cursor), SendInput=Mock(side_effect=send),
                                   GetAsyncKeyState=Mock(side_effect=lambda k: -32768 if k in self.held else 0))
        self.observed = {'request': REQUEST, 'state': {'menuOwner': '303', 'menu': {'hmenu': '404'}}}
        def observer(api, request):
            self.assertIs(api, self.api)
            self.assertEqual(request, REQUEST)
            self.events.append('observe')
            return self.observed
        self.observer = observer

    def exercise(self):
        def pause(seconds):
            self.events.append(seconds)
            self.elapsed += round(1000*seconds)
        with patch.object(source, 'observe', side_effect=self.observer):
            return child.button(self.api, REQUEST, pause=pause, clock=lambda: 1000+self.elapsed)

    def test_actual_mouse_abi_and_two_phases_at_the_observed_parked_cursor(self):
        report = self.exercise()
        self.assertTrue(report['passed'] and report['released'])
        self.assertEqual(report['cleanup'], [])
        self.assertEqual(report['cursorBefore'], REQUEST['point'])
        self.assertEqual(report['observations'], {'before': self.observed})
        self.assertEqual(self.events, ['observe', 'cursor', 2, .08, 'cursor', 4])
        self.assertEqual(report['phases'], [
            {'name': 'buttonDown', 'key': 'LBUTTON', 'down': True, 'sent': 1, 'startedAt': 1000, 'at': 1000},
            {'name': 'buttonUp', 'key': 'LBUTTON', 'down': False, 'sent': 1, 'startedAt': 1080, 'at': 1080}])

    def test_foreign_owner_wrong_cursor_or_held_key_cannot_send_input(self):
        self.held.add(0x12)
        self.assertFalse(self.exercise()['passed'])
        self.held.clear()
        self.coords[0] = {'x': 890, 'y': 806}
        self.assertFalse(self.exercise()['passed'])
        self.observer = ValueError('foreign menu')
        self.assertFalse(self.exercise()['passed'])
        self.api.SendInput.assert_not_called()

    def test_failed_down_sends_no_release(self):
        self.results = [0]
        report = self.exercise()
        self.assertFalse(report['passed'])
        self.assertEqual(report['cleanup'], [])
        self.assertEqual(self.events, ['observe', 'cursor', 2])

    def test_cursor_change_during_press_releases_and_refuses(self):
        self.coords[1] = {'x': 891, 'y': 807}
        report = self.exercise()
        self.assertFalse(report['passed'])
        self.assertEqual(report['cleanup'], [{'key': 'LBUTTON', 'sent': 1, 'at': 1080}])
        self.assertEqual(self.held, set())

    def test_failed_up_releases_once_more_and_refuses(self):
        self.results = [1, 0, 1]
        report = self.exercise()
        self.assertFalse(report['passed'])
        self.assertEqual(report['cleanup'], [{'key': 'LBUTTON', 'sent': 1, 'at': 1080}])
        self.assertEqual(self.events[-2:], [4, 4])

    def test_command_uses_the_same_profile_and_executable_checks_as_observation(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            config, exe = root/'owner.json', root/'Mouse Browser.exe'
            exe.write_bytes(b'owned fixture')
            cfg = {'schema': 1, 'fixtureOnly': True, 'profile': str(root), 'installed': {'executableSha256': hashlib.sha256(exe.read_bytes()).hexdigest()}}
            config.write_text(json.dumps(cfg), encoding='utf8')
            runtime = SimpleNamespace(name='nt', environ={'CI': 'true', 'MOUSE_TEST_PROFILE': str(root), 'MOUSE_665_OWNER_CONFIG': str(config)})
            driver = SimpleNamespace(process_image=Mock(return_value=str(exe)), user32=Mock(return_value=self.api))
            def execute(args, passed):
                out = io.StringIO()
                with redirect_stdout(out):
                    self.assertEqual(child.main(args), 0 if passed else 1)
                self.assertEqual(len(out.getvalue().splitlines()), 1)
                self.assertIs(json.loads(out.getvalue())['passed'], passed)
            args = ['--button', json.dumps(REQUEST)]
            with patch.object(source, 'os', runtime), patch.object(source, 'load', return_value=driver), patch.object(child, 'button', return_value={'passed': True}) as click:
                execute(['--observe', args[1]], False)
                execute(args+['extra'], False)
                execute(args, True)
                click.assert_called_once_with(self.api, REQUEST)
                exe.write_bytes(b'other fixture')
                execute(args, False)
                runtime.environ['CI'] = 'false'
                execute(args, False)
                self.assertEqual(click.call_count, 1)
