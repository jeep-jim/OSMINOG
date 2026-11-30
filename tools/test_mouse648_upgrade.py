"""Negative/invariant checks for the new Mac48 native upgrade adapter; no native claim."""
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


class Mac48Upgrade(unittest.TestCase):
    def test_immutable_published47_and_new48_versions_are_distinct(self):
        module = load('mouse-648-upgrade.py')
        self.assertEqual((module.OLD_VERSION, module.VERSION), ('6.0.47', '6.0.48'))
        pin = module.BASELINES['darwin']
        self.assertEqual(pin['size'], 142252821)
        self.assertEqual(pin['sha256'], '4d7a927c793750cf375e15fb03132369a6023b4b1ba3b8752aabdf2983d4c32e')
        self.assertEqual(module.baseline_url(pin), 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.47-arm64/Mouse-Browser-6.0.47-mac-arm64.dmg')

    def test_native_update_targets48_and_rejects_old_candidate_name(self):
        module = load('mouse-648-update-button.py')
        self.assertEqual(module.SOURCE, 'f0e0e019b80a84c11da45c91474c95b0b5fe4556')
        self.assertEqual(module.MARKER, 'MOUSE_648_REAL_647_TO_648_UPDATE_BUTTON_PASS')
        with tempfile.TemporaryDirectory() as directory:
            candidate = Path(directory) / 'Mouse-Browser-6.0.48-mac-arm64.dmg'
            with patch.object(module.U, 'package_identity', return_value={'name': candidate.name, 'size': 123, 'sha256': 'a' * 64}):
                result = module.candidate_identity(candidate, 'darwin')
                self.assertEqual(result['version'], '6.0.48')
                self.assertEqual(result['url'], 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.48-arm64/' + candidate.name)
                with self.assertRaises(RuntimeError):
                    module.candidate_identity(candidate.with_name('Mouse-Browser-6.0.47-mac-arm64.dmg'), 'darwin')

    def test_missing_or_fabricated_success_cannot_pass_native_exit_verifier(self):
        module = load('mouse-648-update-button.py')
        for receipt in ({}, {'ok': True}, {'oldWrite': {'result': {'ok': True, 'pid': 1}}, 'newRead': {'result': {'ok': True, 'pid': 2}}}):
            with self.subTest(receipt=receipt):
                self.assertFalse(module.native_update_exits_verified(receipt))


if __name__ == '__main__':
    unittest.main()
