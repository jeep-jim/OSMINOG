"""Portable contract checks; these do not claim an installed macOS upgrade."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


U = load('mouse660-upgrade.py')
E = load('mouse660-upgrade-evidence.py')
F = load('mouse660-fixture.py')
PACKAGE = {'name': 'Mouse-Browser-6.0.60-mac-arm64.dmg', 'size': 100 * 1024**2, 'sha256': 'a' * 64}


class UpgradeContracts(unittest.TestCase):
    def test_only_immutable_mac58_baseline(self):
        self.assertEqual(set(U.BASELINE_CASES), {'darwin'})
        self.assertEqual(set(U.BASELINE_CASES['darwin']), {'6.0.59'})
        baseline = U.BASELINE_CASES['darwin']['6.0.59']
        self.assertEqual(baseline, {
            'name': 'Mouse-Browser-6.0.59-mac-arm64.dmg',
            'tag': 'quadro-macos-v6.0.59-arm64',
            'size': 134332534,
            'sha256': '3e723c573a8811f3b4736da5b2c81e7c7e2cd35e110f2b15a0c9fa818ff1ff56',
            'source': 'ee6a2de3dac61a6409a2b97aea9a6e386331fb60',
        })
        self.assertEqual(U.UPDATER_BLOB, '91ab363f926774825caf8055b2d3d81bf0d51264')
        self.assertEqual(U.CURRENT_VERSIONS, {'darwin': '6.0.60'})
        self.assertEqual(U.baseline_url(baseline), 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.59-arm64/Mouse-Browser-6.0.59-mac-arm64.dmg')

    def test_configuration_rejects_other_platforms_and_predecessors(self):
        for platform in ('linux', 'win32'):
            with self.subTest(platform=platform), patch.object(U.sys, 'platform', platform), self.assertRaises(RuntimeError):
                U.configure_baseline('6.0.59')
        with patch.object(U.sys, 'platform', 'darwin'):
            self.assertEqual(U.configure_baseline(), U.BASELINE_CASES['darwin']['6.0.59'])
            for version in ('6.0.52', '6.0.55', '6.0.56', '6.0.57', '6.0.60'):
                with self.subTest(version=version), self.assertRaises(RuntimeError):
                    U.configure_baseline(version)

    def test_profile_exit_is_observed_and_not_boolean_zero(self):
        row = {'result': {'ok': True, 'pid': 100, 'nativeExit': {'code': 0, 'signal': None}}}
        self.assertTrue(U.profile_native_exits_verified({'oldWrite': row, 'newRead': row}))
        for result in ({'ok': True, 'pid': 100, 'nativeExit': {'code': False, 'signal': None}},
                       {'ok': True, 'pid': True, 'nativeExit': {'code': 0, 'signal': None}},
                       {'ok': True, 'pid': 100, 'nativeExit': {'code': None, 'signal': None}},
                       {'ok': True, 'pid': 100, 'nativeExit': {'code': 0, 'signal': 'SIGTERM'}}):
            with self.subTest(result=result):
                self.assertFalse(U.profile_native_exits_verified({'oldWrite': row, 'newRead': {'result': result}}))

    def test_portable_verifier_rejects_noncanonical_package_identity(self):
        for package in ({**PACKAGE, 'name': 'Mouse-Browser-6.0.59-mac-arm64.dmg'},
                        {**PACKAGE, 'size': True}, {**PACKAGE, 'size': 1},
                        {**PACKAGE, 'sha256': 'a' * 63}, {**PACKAGE, 'unexpected': True}):
            with self.subTest(package=package), tempfile.TemporaryDirectory() as root, self.assertRaisesRegex(ValueError, 'exact Mac60 package'):
                E.verify(root, 'darwin', '6.0.59', package)

    def test_portable_verifier_rejects_other_platforms_and_predecessors(self):
        for platform, version in (('win32', '6.0.59'), ('linux', '6.0.59'), ('darwin', '6.0.56'), ('darwin', '6.0.60')):
            with self.subTest(platform=platform, version=version), tempfile.TemporaryDirectory() as root, self.assertRaisesRegex(ValueError, 'unreviewed'):
                E.verify(root, platform, version, PACKAGE)

    def test_missing_receipts_cannot_be_accepted(self):
        with tempfile.TemporaryDirectory() as root, self.assertRaisesRegex(ValueError, 'missing/unbounded'):
            E.verify(root, 'darwin', '6.0.59', PACKAGE)

    def test_duplicate_and_nonfinite_evidence_rejected(self):
        for raw, message in ((b'{"ok":true,"ok":true}', 'duplicate JSON'),
                             (b'{"value":NaN}', 'non-finite'),
                             (b'[]', 'JSON evidence object')):
            with self.subTest(raw=raw), tempfile.TemporaryDirectory() as root:
                (Path(root) / 'mouse-637-update-button.json').write_bytes(raw)
                with self.assertRaisesRegex(ValueError, message):
                    E.verify(root, 'darwin', '6.0.59', PACKAGE)

    def test_symlink_evidence_rejected(self):
        with tempfile.TemporaryDirectory() as root:
            target = Path(root) / 'actual.json'
            target.write_text('{}')
            (Path(root) / 'mouse-637-update-button.json').symlink_to(target)
            with self.assertRaisesRegex(ValueError, 'missing/unbounded'):
                E.verify(root, 'darwin', '6.0.59', PACKAGE)

    def test_null_raw_hash_cannot_remove_binding(self):
        with tempfile.TemporaryDirectory() as root:
            root = Path(root)
            baseline = U.BASELINE_CASES['darwin']['6.0.59']
            receipt = {'ok': True, 'fromVersion': '6.0.59', 'toVersion': '6.0.60', 'platform': 'darwin',
                       'package': PACKAGE, 'physicalUserDeviceVerified': False, 'differentProcesses': True,
                       'baseline': {**baseline, 'url': U.baseline_url(baseline)},
                       'oldWrite': {'report': 'profile.json', 'reportSha256': None}}
            for name in ('mouse-637-update-button.json', 'mouse-637-upgrade.json'):
                (root / name).write_text(json.dumps(receipt))
            (root / 'profile.json').write_text('{}')
            with self.assertRaisesRegex(ValueError, 'exact raw digest required'):
                E.verify(root, 'darwin', '6.0.59', PACKAGE)

    def test_welcome_only_59_and_60_real_driver_optins(self):
        with tempfile.TemporaryDirectory() as root:
            profile = Path(root) / 'profile'
            environment = {'CI': 'true', 'RUNNER_TEMP': root}
            result = F.prepare_welcome(profile, environment)
            self.assertEqual(result, profile / 'mouse-660-native-welcome.json')
            self.assertEqual({file.name for file in profile.iterdir()},
                             {'mouse-659-native-welcome.json', 'mouse-660-native-welcome.json'})
            for code, version in ((659, '6.0.59'), (660, '6.0.60')):
                sentinel = json.loads((profile / f'mouse-{code}-native-welcome.json').read_text())
                self.assertEqual(sentinel, {'schema': 1, 'fixtureOnly': True, 'version': version, 'profileBase': str(profile.resolve())})
                self.assertEqual(environment[f'MOUSE_{code}_NATIVE_WELCOME'], '1')
            self.assertEqual(F.prepare_welcome(profile, environment), result)

    def test_welcome_requires_owned_ci_path(self):
        with tempfile.TemporaryDirectory() as root, tempfile.TemporaryDirectory() as outside:
            for profile, environment in ((Path(root) / 'one', {'RUNNER_TEMP': root}),
                                         (Path('relative'), {'CI': 'true', 'RUNNER_TEMP': root}),
                                         (Path(outside), {'CI': 'true', 'RUNNER_TEMP': root})):
                with self.subTest(profile=profile), self.assertRaises(ValueError):
                    F.prepare_welcome(profile, environment)

    def test_welcome_rejects_symlink_and_tampering(self):
        with tempfile.TemporaryDirectory() as root:
            profile = Path(root) / 'profile'
            environment = {'CI': 'true', 'RUNNER_TEMP': root}
            F.prepare_welcome(profile, environment)
            (profile / 'mouse-660-native-welcome.json').write_text('{}')
            with self.assertRaisesRegex(ValueError, 'sentinel differs'):
                F.prepare_welcome(profile, environment)
            link = Path(root) / 'linked-profile'
            link.symlink_to(profile, target_is_directory=True)
            with self.assertRaisesRegex(ValueError, 'symlink'):
                F.prepare_welcome(link, environment)


if __name__ == '__main__':
    unittest.main()

