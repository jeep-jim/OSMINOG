"""Portable refusal checks for actual Windows driver functions, not native PASS."""
import copy
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module


D = load('mouse665-windows-workspace-dialog.py')
N = load('mouse665-windows-workspace-restore-native.py')


def observation():
    buttons = [{'handle': str(901 + index), 'window': '800', 'pid': 42, 'title': title, 'controlId': 100 + index,
                'defaultButton': index == 0, 'enabled': True, 'bounds': {'x': 120 + index * 110, 'y': 160, 'width': 100, 'height': 30}}
               for index, title in enumerate((D.CANCEL, D.RESTORE))]
    return {'schema': 1, 'source': D.SOURCE, 'pid': 42, 'mainHwnd': '700', 'clientBounds': {'x': 10, 'y': 20, 'width': 1000, 'height': 700},
            'dialog': {'hwnd': '800', 'ownerHwnd': '700', 'foreground': '800', 'className': '#32770',
                       'bounds': {'x': 80, 'y': 100, 'width': 400, 'height': 200}, 'defaultResult': (0x534B << 16) | 100, 'buttons': buttons},
            'process': {'creationTime100ns': '134000000000000000'}, 'observedAt': 1000}


class NativeConfirmationTransaction(unittest.TestCase):
    def test_unnumbered_taskdialog_requires_independent_default_role_and_handle(self):
        original = observation()
        panel = original['dialog']
        panel['defaultResult'] = 0x534B0001
        for index, b in enumerate(panel['buttons']):
            b.update(controlId=0, controlError=0, windowId=0, buttonStyle=0x50000001-index, dialogCode=(8211,8227)[index])
        D.ready(original, 42, '700')
        for change in (dict(dialogCode=8211), dict(buttonStyle=0x50000001), dict(controlId=1), dict(windowId=False),
                       dict(controlError=5), dict(controlId=False), dict(handle='901'), dict(buttonStyle=0x58000000)):
            bad = copy.deepcopy(original)
            bad['dialog']['buttons'][1].update(change)
            with self.assertRaises(ValueError):
                D.ready(bad, 42, '700')

    def drive(self, selected=0, *, mutation=None, changed=None, cover=None, sent=2, clipped=False):
        original = observation(); request = {'schema': 1, 'pid': 42, 'mainHwnd': '700', 'expected': copy.deepcopy(original), 'chosen': str(901 + selected)}
        if mutation: mutation(request)
        trace, points, observations = [], [], iter([original, changed or copy.deepcopy(original)])
        def observe(): trace.append('observe'); return next(observations)
        def move(point): trace.append('move'); points.append(point)
        def cursor(): trace.append('cursor'); return {'x': 0, 'y': 0} if clipped else points[-1]
        def hit(point): trace.append('hit'); return cover or request['chosen']
        def post(): trace.append('post'); return sent
        times = iter([1001, 1002])
        result = D.dispatch(request, observe=observe, move=move, cursor=cursor, hit=hit, post=post, now=lambda: next(times))
        return result, trace

    def test_both_actual_decisions_require_unchanged_native_default_and_exact_pointer(self):
        for selected in (0, 1):
            row, trace = self.drive(selected)
            self.assertEqual(trace, ['observe', 'move', 'cursor', 'hit', 'observe', 'post'])
            self.assertEqual(row['sent'], 2); self.assertEqual(row['hitWindow'], str(901 + selected))
            self.assertEqual(row['point'], {'x': 170 + selected * 110, 'y': 175})
            self.assertEqual(row['chosen']['defaultButton'], selected == 0)
            self.assertEqual(row['source'], 'User32 SendInput native dialog')
            self.assertNotIn('events', row)  # Queued OS input is not a fabricated AppKit/DOM delivery.

    def test_cancel_default_foreign_dialog_disabled_control_and_stale_observation_refused(self):
        changes = [lambda value: value['expected']['dialog'].update(foreground='701'),
                   lambda value: value['expected']['dialog'].update(ownerHwnd='701'),
                   lambda value: value['expected']['dialog'].update(defaultResult=100),
                   lambda value: value['expected']['dialog']['buttons'][0].update(defaultButton=False),
                   lambda value: value['expected']['dialog']['buttons'][1].update(enabled=False),
                   lambda value: value['expected']['dialog']['buttons'][0]['bounds'].update(x=121),
                   lambda value: value['expected']['process'].update(creationTime100ns='134000000000000001'),
                   lambda value: value.update(chosen='999')]
        for mutation in changes:
            with self.subTest(mutation=mutation), self.assertRaises(ValueError): self.drive(mutation=mutation)

    def test_covered_clipped_retargeted_and_partial_pairs_never_pass(self):
        changed = observation(); changed['dialog']['buttons'][0]['bounds']['x'] += 1
        process_changed = observation(); process_changed['process']['creationTime100ns'] = '134000000000000002'
        for args in ({'cover': '999'}, {'clipped': True}, {'changed': changed}, {'changed': process_changed},
                     {'sent': 0}, {'sent': 1}, {'sent': True}, {'sent': 2.0}):
            with self.subTest(args=args), self.assertRaises(ValueError): self.drive(**args)

    def test_boolean_and_wrong_shape_requests_cannot_authorize_the_native_input(self):
        changes = [lambda value: value.update(schema=True), lambda value: value.update(pid=True),
                   lambda value: value.update(mainHwnd=700), lambda value: value.update(extra=True),
                   lambda value: value['expected'].update(schema=True), lambda value: value['expected'].update(pid=42.0),
                   lambda value: value['expected']['clientBounds'].update(width=1000.0),
                   lambda value: value['expected']['dialog']['buttons'][0].update(controlId=100.0)]
        for mutation in changes:
            with self.subTest(mutation=mutation), self.assertRaises(ValueError): self.drive(mutation=mutation)


class DurableNativeInputReceipt(unittest.TestCase):
    def test_complete_original_is_visible_only_after_fsync_then_atomic_replace(self):
        with tempfile.TemporaryDirectory() as name:
            target = Path(name) / 'restore-input.json'; trace = []; original_fsync, original_replace = os.fsync, os.replace
            result = {'source': D.CLICK_SOURCE, 'sent': 2, 'posted': True}
            def action():
                self.assertEqual(target.read_bytes(), b''); trace.append('actual-input'); return result
            def sync(fd):
                self.assertEqual(target.read_bytes(), b''); trace.append('fsync'); return original_fsync(fd)
            def replace(source, destination):
                self.assertEqual(trace, ['actual-input', 'fsync']); self.assertEqual(json.loads(Path(source).read_text()), result)
                self.assertEqual(target.read_bytes(), b''); trace.append('replace'); return original_replace(source, destination)
            with patch.object(D.os, 'fsync', sync), patch.object(D.os, 'replace', replace):
                self.assertEqual(D.publish_input(target, action), result)
            self.assertEqual(trace, ['actual-input', 'fsync', 'replace']); self.assertEqual(json.loads(target.read_text()), result)
            self.assertEqual(list(Path(name).iterdir()), [target])

    def test_existing_receipt_refuses_before_input_and_preserves_original(self):
        with tempfile.TemporaryDirectory() as name:
            target = Path(name) / 'restore-input.json'; target.write_bytes(b'original')
            with patch.object(D, 'dispatch') as action, self.assertRaises(FileExistsError): D.publish_input(target, action)
            action.assert_not_called(); self.assertEqual(target.read_bytes(), b'original')

    def test_input_or_fsync_failure_never_leaves_a_readable_success_receipt(self):
        for failure in ('input', 'fsync'):
            with self.subTest(failure=failure), tempfile.TemporaryDirectory() as name:
                target = Path(name) / 'restore-input.json'
                def action():
                    if failure == 'input': raise RuntimeError('actual input failed')
                    return {'sent': 2, 'posted': True}
                with patch.object(D.os, 'fsync', side_effect=OSError('disk sync failed')), self.assertRaises((RuntimeError, OSError)):
                    D.publish_input(target, action)
                self.assertEqual(list(Path(name).iterdir()), [])


class IndependentClosedProfile(unittest.TestCase):
    def profile(self, root):
        (root / 'Partitions/mouse').mkdir(parents=True)
        for name in ('workspace.json', 'mouse-credentials.enc', 'Partitions/mouse/Cookies'): (root / name).write_bytes(name.encode())

    def test_complete_real_files_are_hashed_and_new_or_changed_files_remain_visible(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name); self.profile(root); first = N.closed_files(root)
            self.assertEqual(len(first), 3); self.assertTrue(all(row['inode'].isdigit() and row['mtimeNs'].isdigit() for row in first))
            (root / 'new-file').write_bytes(b'owned fixture'); second = N.closed_files(root)
            self.assertNotEqual(first, second); self.assertEqual(len(second), 4)
            (root / 'workspace.json').write_bytes(b'changed'); self.assertNotEqual(second, N.closed_files(root))

    def test_links_and_reparse_points_are_refused_without_following_the_target(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name); self.profile(root); (root / 'alias').symlink_to(root / 'workspace.json')
            with self.assertRaises(ValueError): N.closed_files(root)
            (root / 'alias').unlink(); os.link(root / 'workspace.json', root / 'hard-link')
            with self.assertRaises(ValueError): N.closed_files(root)
            info = root.stat()
            class Reparse:
                st_mode, st_nlink, st_file_attributes = info.st_mode, info.st_nlink, 0x400
            with patch.object(Path, 'lstat', return_value=Reparse()), self.assertRaises(ValueError): N.ordinary(root, directory=True)


class NativeEntryAcknowledgement(unittest.TestCase):
    def fixture(self, root):
        executable = Path(r'C:\Owned\Installed\Mouse Browser.exe')
        summary = {'source': {'sha': 'a' * 40, 'runId': '1', 'attempt': '1'}, 'execution': {'sha': 'b' * 40, 'runId': '2', 'attempt': '1'},
                   'package': {'sha256': 'c' * 64}, 'installed': {'executableSha256': 'd' * 64}}
        entry = {**summary, 'schema': 1, 'version': '6.0.65', 'phase': 'b', 'platform': 'win32', 'arch': 'x64',
                 'fixtureOnly': True, 'actualInstalled': True, 'physicalUserDeviceVerified': False,
                 'pid': 42, 'executable': str(executable), 'executableSha256': 'd' * 64}
        path = root / 'workspace65-b-entry.json'; N.write(path, entry)
        return executable, summary, path

    def test_entry_is_acknowledged_only_after_the_actual_kernel_object_matches(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name); executable, summary, path = self.fixture(root)
            class Held:
                creation = '134000000000000000'
                def __init__(self, pid, filename): self.pid, self.filename, self.closed = pid, filename, False
                def observe(self):
                    return {'source': N.N.PROCESS_SOURCE, 'pid': self.pid, 'imagePath': str(self.filename), 'executable': str(self.filename),
                            'creationTime100ns': self.creation, 'exitTime100ns': '0', 'waitResult': 258, 'exitCode': 259, 'terminated': False, 'observedAt': 1}
                def close(self): self.closed = True
            with patch.object(N.N, 'ProcessObject', Held):
                row, process = N.observe_entry(root, 'b', executable, summary, 42)
                observed = N.read(root / 'workspace65-b-observed.json')
                self.assertEqual(observed['entrySha256'], N.N.digest(path)); self.assertEqual(observed['mode'], observed['phase'])
                self.assertEqual(process.creation, observed['creationTime100ns']); process.close()

    def test_foreign_platform_package_initial_pid_and_reused_pid_have_no_acknowledgement(self):
        for mutation, initial, forbidden in ((lambda row: row.update(platform='darwin'), 42, ()),
                                             (lambda row: row.update(pid=True), 42, ()),
                                             (lambda row: row.update(package={'sha256': '0' * 64}), 42, ()),
                                             (lambda row: None, 43, ()), (lambda row: None, 42, (42,))):
            with tempfile.TemporaryDirectory() as name:
                root = Path(name); executable, summary, path = self.fixture(root); row = N.read(path); mutation(row); path.write_text(json.dumps(row))
                with patch.object(N.N, 'ProcessObject') as process, self.assertRaises(ValueError):
                    N.observe_entry(root, 'b', executable, summary, initial, forbidden)
                process.assert_not_called(); self.assertFalse((root / 'workspace65-b-observed.json').exists())


if __name__ == '__main__': unittest.main()
