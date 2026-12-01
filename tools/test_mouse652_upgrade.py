"""Negative/invariant checks for the new Mac52 native upgrade adapter; no native claim."""
import importlib.util
import urllib.request
import ctypes
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch


def load(name):
    path = Path(__file__).with_name(name)
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), path)
    module = importlib.util.module_from_spec(spec)
    with patch.object(sys, 'platform', 'darwin'):
        spec.loader.exec_module(module)
    return module


class Mac52Upgrade(unittest.TestCase):
    def test_immutable_published51_and_new52_versions_are_distinct(self):
        module = load('mouse652-upgrade.py')
        self.assertEqual((module.OLD_VERSION, module.VERSION), ('6.0.51', '6.0.52'))
        pin = module.BASELINES['darwin']
        self.assertEqual(pin['size'], 146944770)
        self.assertEqual(pin['sha256'], '6aecac29c823c25f5f1dea93f24e27c6c0334b96ee85b8e5fe39ae85e5229c52')
        self.assertEqual(module.baseline_url(pin), 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.51-arm64/Mouse-Browser-6.0.51-mac-arm64.dmg')

    def test_native_update_targets52_and_rejects_old_candidate_name(self):
        module = load('mouse652-update-button.py')
        self.assertEqual(module.SOURCE, 'f5654127b6e4da2e790de7f358cd66aafa052cd5')
        self.assertEqual(module.MARKER, 'MOUSE_652_REAL_651_TO_652_UPDATE_BUTTON_PASS')
        with tempfile.TemporaryDirectory() as directory:
            candidate = Path(directory) / 'Mouse-Browser-6.0.52-mac-arm64.dmg'
            with patch.object(module.U, 'package_identity', return_value={'name': candidate.name, 'size': 123, 'sha256': 'a' * 64}):
                result = module.candidate_identity(candidate, 'darwin')
                self.assertEqual(result['version'], '6.0.52')
                self.assertEqual(result['url'], 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.52-arm64/' + candidate.name)
                with self.assertRaises(RuntimeError):
                    module.candidate_identity(candidate.with_name('Mouse-Browser-6.0.51-mac-arm64.dmg'), 'darwin')

    def test_missing_or_fabricated_success_cannot_pass_native_exit_verifier(self):
        module = load('mouse652-update-button.py')
        for receipt in ({}, {'ok': True}, {'oldWrite': {'result': {'ok': True, 'pid': 1}}, 'newRead': {'result': {'ok': True, 'pid': 2}}}):
            with self.subTest(receipt=receipt):
                self.assertFalse(module.native_update_exits_verified(receipt))

    def test_current_keychain_scope_is_required_in_addition_to_native_exits(self):
        module = load('mouse652-update-button.py')
        self.assertEqual(module.KEYCHAIN_BOUNDARY, 'oldWrite -> native51 -> native52 -> newRead')
        scope = {'enabled': True, 'boundary': module.KEYCHAIN_BOUNDARY,
                 'oldWriteInsideScope': True, 'newReadBeforeRestore': True}
        receipt = {'native': {'result': {'oldProcess': {}}}, 'keychainScope': scope,
                   'keychainNativeExit': {key: True for key in ('rawLifecycleVerified', 'profileNativeExitsVerified',
                       'fourDistinctNativeProcessesVerified', 'ownedBundleEmpty', 'confirmedBeforeRestore')},
                   'keychain': {'ok': True, 'ownedProcessesExitedBeforeRestore': True}}
        # Native processes are explicitly mocked here; this tests receipt refusal only.
        with patch.object(sys, 'platform', 'darwin'), patch.object(module.U, 'profile_native_exits_verified', return_value=True), \
                patch.object(module, 'mac_update_lifecycle_verified', return_value=True):
            self.assertTrue(module.native_update_exits_verified(receipt))
            for key, value in [('boundary', 'oldWrite -> native49 -> native50 -> newRead'),
                               ('enabled', False), ('oldWriteInsideScope', False), ('newReadBeforeRestore', False)]:
                with self.subTest(key=key):
                    self.assertFalse(module.native_update_exits_verified({**receipt, 'keychainScope': {**scope, key: value}}))


if __name__ == '__main__':
    unittest.main()
