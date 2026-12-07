import copy
import importlib.util
from pathlib import Path
from types import SimpleNamespace
import unittest


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


class Function:
    def __init__(self, callback):
        self.callback = callback

    def __call__(self, *arguments):
        return self.callback(*arguments)


class NativeFixture:
    def __init__(self):
        self.pid, self.hwnd = 42, 12
        self.bounds = {'x': -192, 'y': 8, 'width': 40, 'height': 24}
        self.request = {'schema': 1, 'pid': self.pid, 'hwnd': str(self.hwnd), 'clientBounds': self.bounds}
        self.chain = [14, 13, self.hwnd]
        self.rectangles = {14: (-190, 10, -180, 20), 13: (0, 0, 100, 100)}
        self.cloaked = {14}
        self.foreground = self.hwnd
        self.state_reads = 0
        self.move_after_first = False
        self.calls = []

        def function(name, callback):
            def invoke(*arguments):
                self.calls.append(name)
                return callback(*arguments)
            return Function(invoke)

        def owner(_hwnd, pointer):
            pointer._obj.value = self.pid
            return 1

        def client(_hwnd, pointer):
            self.state_reads += 1
            pointer._obj.left, pointer._obj.top, pointer._obj.right, pointer._obj.bottom = (0, 0, self.bounds['width'], self.bounds['height'])
            return True

        def origin(_hwnd, pointer):
            pointer._obj.x = self.bounds['x'] + int(self.move_after_first and self.state_reads > 1)
            pointer._obj.y = self.bounds['y']
            return True

        def window_rect(hwnd, pointer):
            pointer._obj.left, pointer._obj.top, pointer._obj.right, pointer._obj.bottom = self.rectangles[hwnd]
            return True

        def next_window(hwnd, command):
            self.test_command = command
            index = self.chain.index(hwnd)
            return self.chain[index+1] if index+1 < len(self.chain) else 0

        def attribute(hwnd, name, pointer, _size):
            if name != 14:
                raise AssertionError('Only public DWMWA_CLOAKED observation is allowed')
            pointer._obj.value = int(hwnd in self.cloaked)
            return 0

        self.api = SimpleNamespace(**{name: function(name, callback) for name, callback in {
            'IsWindow': lambda hwnd: hwnd in self.chain, 'IsWindowVisible': lambda _hwnd: True,
            'IsIconic': lambda _hwnd: False, 'GetWindowThreadProcessId': owner, 'GetClientRect': client,
            'ClientToScreen': origin, 'GetForegroundWindow': lambda: self.foreground,
            'GetAncestor': lambda hwnd, _flag: hwnd, 'GetTopWindow': lambda _parent: self.chain[0],
            'GetWindow': next_window, 'GetWindowRect': window_rect,
        }.items()})
        self.dwm = SimpleNamespace(DwmGetWindowAttribute=function('DwmGetWindowAttribute', attribute))

    def run(self):
        return load('mouse664-windows-retained.py').native_window_observe(self.api, self.request, self.dwm)


class Windows64PassiveCaptureTests(unittest.TestCase):
    def test_native_observation_reads_geometry_and_complete_bounded_z_order_without_rendering(self):
        fixture = NativeFixture()
        observed = fixture.run()
        self.assertEqual(observed['state']['clientBounds'], fixture.bounds)
        self.assertEqual(observed['state']['pid'], 42)
        self.assertEqual(observed['zOrder'], {'limit': 512, 'above': 2, 'visibleAbove': 1, 'cloakedAbove': 1, 'overlapping': 0, 'reachedOwner': True})
        self.assertEqual(fixture.state_reads, 2)
        self.assertEqual(fixture.test_command, 2)
        self.assertFalse(any(name in fixture.calls for name in ('PrintWindow', 'GetDC', 'SendMessage', 'RedrawWindow', 'GetWindowTextW')))
        self.assertEqual(set(observed), {'schema', 'source', 'state', 'dpiAwareness', 'ownershipChecks', 'zOrder', 'elapsedMs'})

    def test_native_observation_refuses_even_one_overlapping_pixel_wrong_owner_or_changed_client(self):
        for change in (
            lambda f: f.cloaked.clear(),
            lambda f: f.rectangles.update({13: (-192, 8, -191, 9)}),
            lambda f: setattr(f, 'pid', 43),
            lambda f: setattr(f, 'foreground', 99),
            lambda f: setattr(f, 'move_after_first', True),
        ):
            fixture = NativeFixture()
            change(fixture)
            with self.assertRaises(RuntimeError):
                fixture.run()

    def test_changed_missing_or_cyclic_z_order_never_becomes_complete_observation(self):
        missing = NativeFixture()
        missing.chain = [14, 13]
        with self.assertRaises(RuntimeError):
            missing.run()
        cyclic = NativeFixture()
        cyclic.api.GetWindow = Function(lambda _hwnd, _command: 14)
        with self.assertRaisesRegex(RuntimeError, 'Z-order'):
            cyclic.run()
        too_many = NativeFixture()
        too_many.chain = list(range(1000, 1513)) + [12]
        too_many.api.IsWindowVisible = Function(lambda _hwnd: False)
        with self.assertRaises(RuntimeError):
            too_many.run()

    def packet(self):
        fixture = NativeFixture()
        observation = fixture.run()
        return {'schema': 1, 'source': 'Windows desktopCapturer screen crop', 'backend': 'desktopCapturer',
                'pid': 42, 'hwnd': '12', 'format': 'unscaled opaque screen crop', 'dpiAwareness': 'PER_MONITOR_AWARE_V2',
                'ownershipChecks': 2, 'before': observation, 'after': copy.deepcopy(observation),
                'contentBounds': {'x': -96, 'y': 4, 'width': 20, 'height': 12}, 'expectedPhysicalBounds': fixture.bounds,
                'scaleX': 2, 'scaleY': 2, 'display': {'id': 77, 'bounds': {'x': -100, 'y': 0, 'width': 100, 'height': 80},
                'scaleFactor': 2, 'physicalBounds': {'x': -200, 'y': 0, 'width': 200, 'height': 160}},
                'sourcePixelSize': {'width': 200, 'height': 160}, 'sourceSha256': 'a'*64,
                'cropPixels': {'x': 8, 'y': 8, 'width': 40, 'height': 24}, 'elapsedMs': 300}

    def verify(self, packet):
        return load('mouse664-windows-common.py').verify_window_capture(packet, pid=42, hwnd='12',
            content={'x': -96, 'y': 4, 'width': 20, 'height': 12}, width=40, height=24, timeout_ms=2000)

    def test_portable_reader_binds_native_observation_to_unscaled_negative_origin_display_crop(self):
        packet = self.packet()
        self.assertEqual(self.verify(packet), packet)
        for change in (
            lambda p: p.update(source='User32.PrintWindow(hwnd,PW_RENDERFULLCONTENT)/client crop'),
            lambda p: p.update(fallback={'requestedRender': True}),
            lambda p: p['after']['state'].update(pid=43),
            lambda p: p['after']['state'].update(visible=1),
            lambda p: p['after']['zOrder'].update(overlapping=1),
            lambda p: p['after']['zOrder'].update(reachedOwner=False),
            lambda p: p['sourcePixelSize'].update(width=100),
            lambda p: p['cropPixels'].update(x=9),
            lambda p: p['display'].update(scaleFactor=1),
            lambda p: p.update(elapsedMs=2001),
        ):
            invalid = copy.deepcopy(packet)
            change(invalid)
            with self.assertRaises(ValueError):
                self.verify(invalid)


if __name__ == '__main__':
    unittest.main()
