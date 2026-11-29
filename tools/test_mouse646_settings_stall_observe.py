"""Synthetic observer scope/command tests, not evidence of macOS acceptance."""
import hashlib
import importlib.util
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location('observer', Path(__file__).with_name('mouse-646-settings-stall-observe.py'))
O = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(O)


def process(pid=123, executable='/tmp/Mouse Browser.app/Contents/MacOS/Mouse Browser', parent=1, started='Sun Nov 29 11:52:18 2026'):
    return {'pid': pid, 'parentPid': parent, 'executable': executable,
            'identity': {'pid': pid, 'uid': os.getuid(), 'started': started}, 'sameUser': True}


def window(pid=123, handle=10, **extra):
    return {'kCGWindowOwnerPID': pid, 'kCGWindowNumber': handle, 'kCGWindowOwnerName': 'Mouse',
            'kCGWindowIsOnscreen': True, 'kCGWindowAlpha': 1,
            'kCGWindowBounds': {'X': 80, 'Y': 25, 'Width': 1440, 'Height': 802},
            'kCGWindowName': 'private fixture content must not be serialized', **extra}


class ObserveTests(unittest.TestCase):
    def test_owned_ci_profile_sentinel_and_output_are_required(self):
        with tempfile.TemporaryDirectory() as root:
            directory = Path(root); profile = directory / 'profile'; profile.mkdir()
            output = directory / 'output'; output.mkdir()
            executable = directory / 'Mouse'; executable.write_text('synthetic executable')
            witness = profile / 'mouse637-update-owner.txt'; witness.write_bytes(b'a' * 64)
            value = {'pid': os.getpid() + 5000, 'profile': str(profile), 'executable': str(executable), 'output': str(output),
                     'phase': 'settings-stall', 'ownerSentinel': {'name': witness.name, 'sha256': hashlib.sha256(witness.read_bytes()).hexdigest()}}
            env = {'CI': 'true', 'MOUSE_TEST_PROFILE': str(profile)}
            self.assertEqual(O.configuration(value, env)['phase'], 'settings-stall')
            for change in [{'phase': '../escape'}, {'rendererPid': value['pid']}, {'rendererPid': True}, {'output': str(output / 'missing')}, {'expectedStarted': 5}]:
                with self.subTest(change=change), self.assertRaises(RuntimeError):
                    O.configuration({**value, **change}, env)
            with self.assertRaises(RuntimeError):
                O.configuration(value, {**env, 'CI': 'false'})
            witness.write_bytes(b'b' * 64)
            with self.assertRaises(RuntimeError):
                O.configuration(value, env)

    def test_process_parser_rejects_foreign_uid_zombie_and_incomplete_identity(self):
        text = str(os.getuid()) + ' 17 Sun Nov 29 11:52:18 2026 S'
        row = O.parse_process(123, '/owned', text, os.getuid())
        self.assertEqual(row['parentPid'], 17)
        self.assertEqual(row['identity']['started'], 'Sun Nov 29 11:52:18 2026')
        for bad in [text.replace(' S', ' Z'), text + ' extra', text.split(' Sun')[0], str(os.getuid() + 1) + text[len(str(os.getuid())):]]:
            self.assertIsNone(O.parse_process(123, '/owned', bad, os.getuid()))

    def test_renderer_requires_app_bundle_same_user_ancestry_and_stable_main(self):
        main = process()
        renderer = process(124, '/tmp/Mouse Browser.app/Contents/Frameworks/Mouse Browser Helper (Renderer).app/Contents/MacOS/Mouse Browser Helper (Renderer)', 123)
        self.assertTrue(O.renderer_owned(renderer, main, lambda pid: main))
        for altered in [{**renderer, 'parentPid': 1}, {**renderer, 'sameUser': False}, {**renderer, 'executable': renderer['executable'].replace('/tmp/', '/foreign/')}, None]:
            self.assertFalse(O.renderer_owned(altered, main, lambda pid: main))
        self.assertFalse(O.renderer_owned(renderer, main, lambda pid: process(started='Sun Nov 29 11:52:19 2026')))

    def test_window_scope_excludes_other_apps_and_strips_titles(self):
        main, other, security = process(), process(789, '/unrelated/app'), process(456, O.SECURITY_AGENT)
        lookup = {123: main, 789: other, 456: security}.get
        rows = O.scoped_windows([window(), window(789, 20), window(456, 30, kCGWindowOwnerName='SecurityAgent')], main, lookup)
        self.assertEqual([r['handle'] for r in rows], [10, 30])
        self.assertEqual(rows[1]['kind'], 'system-security-agent')
        self.assertNotIn('private fixture', repr(rows))
        self.assertNotIn('title', repr(rows))
        self.assertEqual(O.scoped_windows([window(789, 20, kCGWindowOwnerName='SecurityAgent')], main, lookup), [])

    def test_invalid_or_changed_window_is_not_captured(self):
        main = process()
        for raw in [window(kCGWindowIsOnscreen=False), window(kCGWindowAlpha=0), window(kCGWindowNumber=-1),
                    window(kCGWindowBounds={'X': float('nan'), 'Y': 0, 'Width': 1, 'Height': 1})]:
            self.assertEqual(O.scoped_windows([raw], main, lambda pid: main), [])
        self.assertEqual(O.scoped_windows([window()], main, lambda pid: process(started='changed')), [])
        with self.assertRaises(RuntimeError):
            O.scoped_windows([window(), window()], main, lambda pid: main)

    def test_sample_command_is_one_second_fixed_pid_no_shell_or_memory_dump(self):
        with tempfile.TemporaryDirectory() as root:
            main = process(); observer = object.__new__(O.Observer)
            observer.config = {'pid': 123, 'phase': 'stall', 'output': root}; observer.main = main
            observer.process = lambda pid: main
            def run(args):
                self.assertEqual(args[:5], ['/usr/bin/sample', '123', '1', '10', '-file'])
                Path(args[5]).write_text('synthetic bounded stack sample')
            with patch.object(O, 'command', side_effect=run):
                result = observer.collect(main, 'sample')
            self.assertEqual(result['kind'], 'process-sample')
            self.assertEqual(result['filename'], 'stall-main.sample.txt')
            self.assertEqual((Path(root) / result['filename']).stat().st_mode & 0o777, 0o600)
            with patch.object(O, 'command') as run, self.assertRaises(RuntimeError):
                observer.collect(main, 'sample')
            run.assert_not_called()

    def test_screenshot_command_is_one_owned_window_and_requires_identity_after(self):
        with tempfile.TemporaryDirectory() as root:
            main = process(); observer = object.__new__(O.Observer)
            observer.config = {'pid': 123, 'phase': 'stall', 'output': root}; observer.main = main
            observer.process = lambda pid: main; observer.windows = lambda: [window()]
            scoped = O.scoped_windows([window()], main, observer.process)[0]
            def run(args):
                self.assertEqual(args[:5], ['/usr/sbin/screencapture', '-x', '-o', '-l', '10'])
                Path(args[5]).write_bytes(b'\x89PNG\r\n\x1a\n' + b'\0'*8 + (10).to_bytes(4, 'big') + (20).to_bytes(4, 'big'))
            with patch.object(O, 'command', side_effect=run):
                result = observer.collect(main, 'window', scoped)
            self.assertEqual(result['windowId'], 10)
            self.assertEqual((result['width'], result['height']), (10, 20))
            observer.config['phase'] = 'changed'
            values = iter([main, process(started='changed')])
            observer.process = lambda pid: next(values)
            with patch.object(O, 'command', side_effect=run), self.assertRaisesRegex(RuntimeError, 'changed during'):
                observer.collect(main, 'window', scoped)

    def test_artifacts_reject_empty_symlink_oversize_and_non_png(self):
        with tempfile.TemporaryDirectory() as root:
            filename = Path(root) / 'file'; filename.write_bytes(b'')
            with self.assertRaises(RuntimeError): O.artifact(filename, 'process-sample')
            filename.write_text('not PNG')
            with self.assertRaises(RuntimeError): O.artifact(filename, 'window-png')
            link = Path(root) / 'link'; link.symlink_to(filename)
            with self.assertRaises(RuntimeError): O.artifact(link, 'process-sample')
            with filename.open('wb') as stream: stream.truncate(O.MAX_FILE + 1)
            with self.assertRaises(RuntimeError): O.artifact(filename, 'process-sample')


if __name__ == '__main__':
    unittest.main()
