"""Negative/invariant checks for the new Mac51 native upgrade adapter; no native claim."""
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


class Mac51Upgrade(unittest.TestCase):
    def test_immutable_published50_and_new51_versions_are_distinct(self):
        module = load('mouse651-upgrade.py')
        self.assertEqual((module.OLD_VERSION, module.VERSION), ('6.0.50', '6.0.51'))
        pin = module.BASELINES['darwin']
        self.assertEqual(pin['size'], 146946395)
        self.assertEqual(pin['sha256'], 'cc5469cb07f8e5cc22ab18d7e382c2c5a89803e041ab41d0db1511ff3cc6da43')
        self.assertEqual(module.baseline_url(pin), 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.50-arm64/Mouse-Browser-6.0.50-mac-arm64.dmg')

    def test_native_update_targets51_and_rejects_old_candidate_name(self):
        module = load('mouse651-update-button.py')
        self.assertEqual(module.SOURCE, 'bf38a7553646c8643d8cd20c18dfea48fffb9772')
        self.assertEqual(module.MARKER, 'MOUSE_651_REAL_650_TO_651_UPDATE_BUTTON_PASS')
        with tempfile.TemporaryDirectory() as directory:
            candidate = Path(directory) / 'Mouse-Browser-6.0.51-mac-arm64.dmg'
            with patch.object(module.U, 'package_identity', return_value={'name': candidate.name, 'size': 123, 'sha256': 'a' * 64}):
                result = module.candidate_identity(candidate, 'darwin')
                self.assertEqual(result['version'], '6.0.51')
                self.assertEqual(result['url'], 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.51-arm64/' + candidate.name)
                with self.assertRaises(RuntimeError):
                    module.candidate_identity(candidate.with_name('Mouse-Browser-6.0.50-mac-arm64.dmg'), 'darwin')

    def test_missing_or_fabricated_success_cannot_pass_native_exit_verifier(self):
        module = load('mouse651-update-button.py')
        for receipt in ({}, {'ok': True}, {'oldWrite': {'result': {'ok': True, 'pid': 1}}, 'newRead': {'result': {'ok': True, 'pid': 2}}}):
            with self.subTest(receipt=receipt):
                self.assertFalse(module.native_update_exits_verified(receipt))


if __name__ == '__main__':
    unittest.main()
