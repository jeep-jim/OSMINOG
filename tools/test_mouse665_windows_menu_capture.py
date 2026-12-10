"""Execute the real observer/input policy at a declared controlled Win32 API boundary."""
import copy
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest


spec = importlib.util.spec_from_file_location('windows65_menu_sidecar', Path(__file__).with_name('mouse665-windows-menu-capture.py'))
M = importlib.util.module_from_spec(spec); spec.loader.exec_module(M)


class Function:
    def __init__(self, fn): self.fn = fn
    def __call__(self, *args): return self.fn(*args)


class NativeFixture:
    def __init__(self):
        self.calls = []; self.owner = 12; self.menu = 13; self.hit = 14
        self.chain = [13, 12]; self.pid = {12: 42, 13: 42, 14: 42, 15: 99}; self.thread = {12: 77, 13: 77, 14: 77, 15: 88}
        self.parents = {13: 12}; self.roots = {14: 12}; self.foreground = 12; self.disabled = set(); self.hidden = set(); self.cloaked = set(); self.cloak_error = set()
        self.bounds = {12: (-50, 0, 1230, 800), 13: (700, 400, 950, 730), 14: (-50, 0, 1230, 800), 15: (720, 500, 800, 600)}
        self.reads = 0; self.move = False
        self.request = {'schema': 1, 'pid': 42, 'threadId': 77, 'hwnd': '12', 'captureHwnd': '13',
                        'clientBounds': {'x': -50, 'y': 0, 'width': 1280, 'height': 800},
                        'displayBounds': {'x': -100, 'y': -20, 'width': 1400, 'height': 900}, 'point': {'x': 850, 'y': 775}}
        def wrap(name, fn):
            def called(*args): self.calls.append(name); return fn(*args)
            return Function(called)
        def thread(handle, out): out._obj.value = self.pid.get(handle, 0); return self.thread.get(handle, 0)
        def client(handle, out):
            self.reads += 1; out._obj.left = out._obj.top = 0; out._obj.right = 1280; out._obj.bottom = 800; return True
        def origin(handle, out): out._obj.x = -50 + (1 if self.move and self.reads > 1 else 0); out._obj.y = 0; return True
        def bounds(handle, out):
            if handle not in self.bounds: return False
            out._obj.left, out._obj.top, out._obj.right, out._obj.bottom = self.bounds[handle]; return True
        def window(handle, flag):
            if flag == 4: return self.parents.get(handle, 0)
            assert flag == 2
            return self.chain[self.chain.index(handle)+1] if handle in self.chain and self.chain.index(handle)+1 < len(self.chain) else 0
        def cloak(handle, attr, out, size): out._obj.value = 1 if handle in self.cloaked else 0; return 1 if handle in self.cloak_error else 0
        def classname(handle, out, count):
            out.value = ('#32768' if handle == 13 else 'FixtureWindow' + str(handle))[:count-1]; return len(out.value)
        self.api = SimpleNamespace(**{name: wrap(name, fn) for name, fn in {
            'IsWindow': lambda h: h in self.bounds, 'IsWindowVisible': lambda h: h not in self.hidden,
            'IsWindowEnabled': lambda h: h not in self.disabled, 'IsIconic': lambda h: False,
            'GetClientRect': client, 'ClientToScreen': origin, 'GetWindowRect': bounds,
            'GetWindowThreadProcessId': thread, 'GetForegroundWindow': lambda: self.foreground,
            'GetAncestor': lambda h, flag: self.roots.get(h, h), 'GetTopWindow': lambda _: self.chain[0],
            'GetWindow': window, 'WindowFromPoint': lambda point: self.hit,
            'GetClassNameW': classname, 'GetWindowLongPtrW': lambda h, index: 0x96000000 if index == -16 else 0x80,
            'GetWindowLongW': lambda h, index: 0x96000000 if index == -16 else 0x80}.items()})
        self.dwm = SimpleNamespace(DwmGetWindowAttribute=wrap('DwmGetWindowAttribute', cloak))

    def run(self): return M.observe(self.api, self.request, self.dwm)


class MenuObservation(unittest.TestCase):
    def test_exact_popup_chain_and_child_footer_are_measured_without_paint_or_input(self):
        fixture = NativeFixture(); stderr = io.StringIO()
        with contextlib.redirect_stderr(stderr): row = fixture.run()
        self.assertEqual(stderr.getvalue(), '')
        self.assertEqual(row['state']['menu']['ownerChain'], ['13', '12'])
        self.assertEqual(row['state']['menu']['bounds'], {'x': 700, 'y': 400, 'width': 250, 'height': 330})
        self.assertEqual(row['state']['pointWindow'], {'hwnd': '14', 'pid': 42, 'threadId': 77, 'rootHwnd': '12'})
        self.assertEqual(row['zOrder']['ownedMenuOverlap'], 1); self.assertEqual(row['ownershipChecks'], 2)
        self.assertLessEqual(row['startedAt'], row['observedAt']); self.assertEqual(fixture.reads, 2)
        self.assertFalse(any(word in call for call in fixture.calls for word in ('Paint', 'SendInput', 'ShowWindow', 'GetDC', 'GetWindowText')))
        self.assertNotIn('GetClassNameW', fixture.calls); self.assertNotIn('GetWindowLongPtrW', fixture.calls)

    def test_failure_metadata_identifies_actual_offender_without_accepting_it_or_reading_titles(self):
        for owned in (False, True):
            fixture = NativeFixture(); fixture.chain.insert(0, 15); stderr = io.StringIO()
            if owned: fixture.pid[15] = 42; fixture.thread[15] = 77; fixture.parents[15] = 12
            with self.subTest(owned=owned), contextlib.redirect_stderr(stderr), self.assertRaisesRegex(ValueError, 'another visible native window'):
                fixture.run()
            text = stderr.getvalue(); self.assertTrue(text.startswith('MOUSE65_MENU_OVERLAP_DIAGNOSTIC '))
            report = json.loads(text.split(' ', 1)[1]); self.assertTrue(report['diagnosticOnly']); self.assertFalse(report['acceptanceProduced'])
            self.assertEqual(report['request'], fixture.request); self.assertEqual(report['offenderHwnd'], '15')
            self.assertEqual(report['zOrderRankFromTop'], 0); self.assertEqual(report['before']['menu']['hwnd'], '13')
            offender = next(row for row in report['windows'] if row['hwnd'] == '15')
            self.assertEqual((offender['pid'], offender['threadId']), (42, 77) if owned else (99, 88))
            self.assertEqual((offender['rootHwnd'], offender['gwOwnerHwnd']), ('15', '12' if owned else '0'))
            self.assertEqual(offender['className'], 'FixtureWindow15')
            self.assertEqual((offender['styleHex'], offender['exStyleHex']), ('0x96000000', '0x00000080'))
            self.assertEqual(offender['bounds'], report['offenderObservedBounds']); self.assertTrue(offender['visible'])
            self.assertEqual(offender['cloakedValue'], 0); self.assertLessEqual(len(report['windows']), 4)
            self.assertLessEqual(len(text.encode()) - len('MOUSE65_MENU_OVERLAP_DIAGNOSTIC '), 16384)
            self.assertFalse(any(word in call for call in fixture.calls for word in ('GetWindowText', 'SendInput', 'Paint', 'ShowWindow', 'GetDC', 'BitBlt')))

    def test_owned_diagnostic_file_keeps_first_original_and_never_replaces_refusal(self):
        fixture = NativeFixture(); fixture.chain.insert(0, 15)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'mouse665-menu-overlap-diagnostic.json'
            with contextlib.redirect_stderr(io.StringIO()), self.assertRaisesRegex(ValueError, 'another visible native window'):
                M.observe(fixture.api, fixture.request, fixture.dwm, diagnostic_file=path)
            original = path.read_bytes(); self.assertLessEqual(len(original), 16384)
            self.assertFalse(json.loads(original)['acceptanceProduced'])
            fixture.pid[15] = 100
            with contextlib.redirect_stderr(io.StringIO()), self.assertRaisesRegex(ValueError, 'another visible native window'):
                M.observe(fixture.api, fixture.request, fixture.dwm, diagnostic_file=path)
            self.assertEqual(path.read_bytes(), original)

    def test_diagnostic_api_error_cannot_suppress_refusal_or_export_exception_text(self):
        fixture = NativeFixture(); fixture.chain.insert(0, 15); stderr = io.StringIO()
        def fail(*args): raise OSError('private window title must not be exported')
        fixture.api.GetClassNameW = Function(fail)
        with contextlib.redirect_stderr(stderr), self.assertRaisesRegex(ValueError, 'another visible native window'):
            fixture.run()
        self.assertNotIn('private window title', stderr.getvalue())
        report = json.loads(stderr.getvalue().split(' ', 1)[1])
        self.assertTrue(all(row['collectionErrorType'] == 'OSError' for row in report['windows']))

    def test_another_visible_window_cannot_be_accepted_as_a_menu(self):
        for owned in (False, True):
            fixture = NativeFixture(); fixture.chain.insert(0, 15)
            if owned: fixture.pid[15] = 42; fixture.thread[15] = 77; fixture.parents[15] = 12
            with self.subTest(owned=owned), self.assertRaisesRegex(ValueError, 'another visible native window'): fixture.run()

    def test_foreign_capture_owner_thread_or_focus_and_stale_geometry_are_refused(self):
        mutations = [lambda f: f.pid.update({13: 99}), lambda f: f.thread.update({13: 78}),
                     lambda f: f.parents.update({13: 15}), lambda f: f.parents.update({13: 13}),
                     lambda f: setattr(f, 'foreground', 15), lambda f: f.disabled.add(12), lambda f: f.hidden.add(13),
                     lambda f: f.cloaked.add(13), lambda f: f.cloak_error.add(13), lambda f: setattr(f, 'move', True),
                     lambda f: f.request.update(captureHwnd='12'), lambda f: f.bounds.update({13: (700, 400, 950, 880)}),
                     lambda f: setattr(f, 'hit', 13), lambda f: f.chain.remove(13)]
        for index, change in enumerate(mutations):
            fixture = NativeFixture(); change(fixture)
            with self.subTest(case=index), self.assertRaises(ValueError): fixture.run()

    def test_unknown_or_unbounded_requests_are_refused_before_any_native_read(self):
        mutations = [lambda r: r.update(extra=True), lambda r: r.update(pid=True), lambda r: r.update(threadId=False),
                     lambda r: r.update(captureHwnd='0'), lambda r: r['clientBounds'].update(width=0),
                     lambda r: r['displayBounds'].update(width=16777217), lambda r: r['point'].update(x=5000)]
        for change in mutations:
            fixture = NativeFixture(); change(fixture.request)
            with self.assertRaises(ValueError): fixture.run()
            self.assertEqual(fixture.calls, [])


class InputFixture:
    def __init__(self):
        self.now = 1000; self.held = set(); self.posts = []; self.observations = []; self.fail = ''; self.closed = False
        self.request = NativeFixture().request
    def pause(self, seconds): self.now += round(seconds*1000)
    def observe(self):
        if self.closed: raise ValueError('menu dismissed before S')
        self.observations.append(set(self.held)); return {'startedAt': self.now, 'observedAt': self.now, 'actualRead': len(self.observations)}
    def post(self, key, down):
        self.posts.append((key, down))
        if self.fail == key and down: return 0
        if down: self.held.add(key)
        else: self.held.discard(key)
        return 1
    def run(self, trigger='shortcut', observation=None, released=None):
        return M.input_sequence(trigger, self.request, observation=observation or self.observe, post=self.post,
            cursor=lambda: dict(self.request['point']), released=released or (lambda: not self.held), pause=self.pause, clock=lambda: self.now)


class MenuInput(unittest.TestCase):
    def test_real_sequence_has_two_separated_modifier_observations_and_one_complete_chord(self):
        fixture = InputFixture(); proof = fixture.run()
        self.assertTrue(proof['passed']); self.assertTrue(proof['released']); self.assertEqual(proof['cleanup'], [])
        self.assertEqual(fixture.posts, [('CONTROL', True), ('ALT', True), ('S', True), ('S', False), ('ALT', False), ('CONTROL', False)])
        self.assertEqual(fixture.observations, [set(), {'CONTROL'}, {'CONTROL', 'ALT'}])
        self.assertEqual([row['at'] for row in proof['phases']], [1000, 1080, 1160, 1240, 1240, 1240])

    def test_pointer_posts_exact_one_down_up_at_the_original_observed_footer(self):
        fixture = InputFixture(); proof = fixture.run('button')
        self.assertTrue(proof['passed']); self.assertEqual(fixture.posts, [('LBUTTON', True), ('LBUTTON', False)])
        self.assertEqual(fixture.observations, [set()]); self.assertEqual(proof['cursorBefore'], fixture.request['point'])

    def test_refused_s_or_source_loss_releases_only_owned_modifiers_and_is_not_pass(self):
        fixture = InputFixture(); fixture.fail = 'S'; proof = fixture.run()
        self.assertFalse(proof['passed']); self.assertEqual(fixture.held, set())
        self.assertEqual([row['key'] for row in proof['cleanup']], ['ALT', 'CONTROL'])
        second = InputFixture()
        def observe():
            if second.held: raise ValueError('source owner changed')
            return second.observe()
        proof = second.run(observation=observe)
        self.assertFalse(proof['passed']); self.assertEqual(second.posts, [('CONTROL', True), ('CONTROL', False)])
        self.assertEqual(second.held, set())

    def test_delayed_release_is_observed_without_sending_the_chord_again(self):
        fixture = InputFixture(); polls = 0
        def released():
            nonlocal polls
            if not fixture.posts: return True
            if fixture.held: return False
            polls += 1; return polls >= 4
        proof = fixture.run(released=released)
        self.assertTrue(proof['passed']); self.assertEqual(len(fixture.posts), 6); self.assertEqual(proof['completedAt'], 1270)

    def test_an_already_held_capture_key_is_never_released_or_injected_by_the_fixture(self):
        fixture = InputFixture(); fixture.held.add('CONTROL'); proof = fixture.run()
        self.assertFalse(proof['passed']); self.assertEqual(fixture.posts, []); self.assertEqual(fixture.held, {'CONTROL'})


if __name__ == '__main__': unittest.main()
