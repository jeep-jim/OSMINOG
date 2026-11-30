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


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), TOOLS / (name + '.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class LaunchObserved(RuntimeError):
    pass


class RetainedLaunchProfiles(unittest.TestCase):
    def test_owned_mac_profile_is_seeded_before_the_first_native_launch_and_windows_is_not(self):
        # Stop at the original run_phase seam: no executable or fake native
        # receipt is run. Inspect the exact profile that would reach the child.
        for name in ('638-feedback', '639-adblock', '641-workspace', '642-controls', '643-polish', '644-sync', '645'):
            module = load('mouse-' + name + ('-verify' if name == '645' else '-run'))
            for platform in ('darwin', 'win32'):
                with self.subTest(name=name, platform=platform), tempfile.TemporaryDirectory() as directory:
                    root = Path(directory)
                    executable, profile, output = root / 'unused-executable', root / 'profile', root / 'output'
                    executable.write_bytes(b'not executable; no native execution')
                    def observe(_executable, _directory, environment, *_args):
                        self.assertEqual(Path(environment['MOUSE_TEST_PROFILE']), profile)
                        filename = profile / 'mouse-account/onboarding.json'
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

    def test_existing_profile_is_rejected_before_seeding_or_launching(self):
        for name in ('638-feedback', '639-adblock', '641-workspace', '642-controls', '643-polish', '644-sync', '645'):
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
