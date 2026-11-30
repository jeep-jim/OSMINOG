"""Fixture-only tests of retained native launch preparation, never native PASS."""
import ast
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


TOOLS = Path(__file__).resolve().parent
RUNNERS = ('638-feedback', '639-adblock', '641-workspace', '642-controls', '643-polish', '644-sync', '645')


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), TOOLS / (name + '.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class LaunchObserved(RuntimeError):
    pass


class RetainedLaunchProfiles(unittest.TestCase):
    def observe_owned_profile_launch(self, root, name, platform):
        # Stop at the original run_phase seam: no executable or fake native
        # receipt is run. Inspect the exact profile that would reach the child.
        module = load('mouse-' + name + ('-verify' if name == '645' else '-run'))
        executable, profile, output = root / 'unused-executable', root / 'profile', root / 'output'
        executable.write_bytes(b'not executable; no native execution')
        def observe(_executable, _directory, environment, *_args):
            actual_profile = Path(environment['MOUSE_TEST_PROFILE'])
            self.assertEqual(actual_profile.resolve(), profile.resolve())
            self.assertEqual(actual_profile, actual_profile.resolve())
            self.assertTrue(actual_profile.is_dir())
            self.assertFalse(actual_profile.is_symlink())
            filename = actual_profile / 'mouse-account/onboarding.json'
            if platform == 'darwin':
                self.assertEqual(json.loads(filename.read_text()), {'v': 1, 'locale': 'ru', 'completed': True})
                if os.name != 'nt':
                    self.assertEqual(filename.stat().st_mode & 0o777, 0o600)
            else:
                self.assertFalse(filename.exists())
            raise LaunchObserved()
        with patch.object(module, 'run_phase', side_effect=observe):
            with self.assertRaises(LaunchObserved):
                if name == '645':
                    with patch.object(module.sys, 'platform', platform):
                        module.run(executable, output, profile, env={})
                else:
                    run = getattr(module, 'run_native', module.run)
                    run(executable, output, profile, platform=platform, arch='arm64' if platform == 'darwin' else 'x64', env={})

    def test_owned_mac_profile_is_seeded_before_the_first_native_launch_and_windows_is_not(self):
        for name in RUNNERS:
            for platform in ('darwin', 'win32'):
                with self.subTest(name=name, platform=platform), tempfile.TemporaryDirectory() as directory:
                    self.observe_owned_profile_launch(Path(directory), name, platform)

    def test_symlink_parent_keeps_the_same_canonical_owned_profile_at_launch(self):
        # Model macOS /var -> /private/var with an actual filesystem symlink,
        # even when these fixtures run on a host whose temp path has no alias.
        for name in RUNNERS:
            for platform in ('darwin', 'win32'):
                with self.subTest(name=name, platform=platform), tempfile.TemporaryDirectory() as directory:
                    root = Path(directory).resolve()
                    real_parent = root / 'private/var/folders'
                    real_parent.mkdir(parents=True)
                    alias = root / 'var'
                    alias.symlink_to(root / 'private/var', target_is_directory=True)
                    linked_parent = alias / 'folders'
                    self.assertTrue(alias.is_symlink())
                    self.assertNotEqual(linked_parent, linked_parent.resolve())
                    self.assertEqual(linked_parent.resolve(), real_parent)
                    self.observe_owned_profile_launch(linked_parent, name, platform)

    def test_existing_profile_is_rejected_before_seeding_or_launching(self):
        for name in RUNNERS:
            module = load('mouse-' + name + ('-verify' if name == '645' else '-run'))
            with self.subTest(name=name), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                executable, profile, output = root / 'unused-executable', root / 'profile', root / 'output'
                executable.write_bytes(b'not executable');profile.mkdir()
                (profile / 'owner.txt').write_bytes(b'preserve')
                with patch.object(module, 'run_phase') as launch:
                    with self.assertRaises(ValueError):
                        if name == '645':
                            with patch.object(module.sys, 'platform', 'darwin'):
                                module.run(executable, output, profile, env={})
                        else:
                            getattr(module, 'run_native', module.run)(executable, output, profile, platform='darwin', arch='arm64', env={})
                    launch.assert_not_called()
                self.assertEqual((profile / 'owner.txt').read_bytes(), b'preserve')
                self.assertFalse((profile / 'mouse-account').exists())

    def test_retained_main_coordinator_cannot_seed_an_unowned_or_linked_profile_or_overwrite_state(self):
        # This coordinator is a native-only script. Execute just its actual
        # preparation function, leaving all subprocess/native code unexecuted.
        tree = ast.parse((TOOLS / 'mouse-verify.py').read_text())
        function = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'seed_completed_onboarding')
        module = ast.fix_missing_locations(ast.Module(body=[function], type_ignores=[]))
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / 'owned';root.mkdir()
            namespace = {'root': root, 'pathlib': __import__('pathlib'), 'json': json}
            exec(compile(module, str(TOOLS / 'mouse-verify.py'), 'exec'), namespace)
            seed = namespace['seed_completed_onboarding']
            profile = root / 'retained';seed(profile)
            filename = profile / 'mouse-account/onboarding.json'
            before = filename.read_bytes();seed(profile)
            self.assertEqual(filename.read_bytes(), before)
            filename.write_text('{"v":1,"locale":"en","completed":false}')
            with self.assertRaises(RuntimeError):seed(profile)
            self.assertFalse(json.loads(filename.read_text())['completed'])
            outside = Path(directory) / 'outside';outside.mkdir()
            for value in (root, outside):
                with self.assertRaises(RuntimeError):seed(value)
            linked = root / 'linked';linked.symlink_to(outside, target_is_directory=True)
            with self.assertRaises(RuntimeError):seed(linked)
            self.assertEqual(list(outside.iterdir()), [])


if __name__ == '__main__':
    unittest.main()
