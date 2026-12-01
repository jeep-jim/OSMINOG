"""Negative/invariant checks for the new Mac50 native upgrade adapter; no native claim."""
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


class Mac50Upgrade(unittest.TestCase):
    def test_immutable_published49_and_new50_versions_are_distinct(self):
        module = load('mouse650-upgrade.py')
        self.assertEqual((module.OLD_VERSION, module.VERSION), ('6.0.49', '6.0.50'))
        pin = module.BASELINES['darwin']
        self.assertEqual(pin['size'], 146941297)
        self.assertEqual(pin['sha256'], 'd943af5a4d4a9f2cf3c277e81433a42c234bf2d2701bcbac7b93e8b1b1ea544b')
        self.assertEqual(module.baseline_url(pin), 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.49-arm64/Mouse-Browser-6.0.49-mac-arm64.dmg')

    def test_native_update_targets50_and_rejects_old_candidate_name(self):
        module = load('mouse650-update-button.py')
        self.assertEqual(module.SOURCE, '2655fa436040da62b4a1fde501c3be131b3040c9')
        self.assertEqual(module.MARKER, 'MOUSE_650_REAL_649_TO_650_UPDATE_BUTTON_PASS')
        with tempfile.TemporaryDirectory() as directory:
            candidate = Path(directory) / 'Mouse-Browser-6.0.50-mac-arm64.dmg'
            with patch.object(module.U, 'package_identity', return_value={'name': candidate.name, 'size': 123, 'sha256': 'a' * 64}):
                result = module.candidate_identity(candidate, 'darwin')
                self.assertEqual(result['version'], '6.0.50')
                self.assertEqual(result['url'], 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.50-arm64/' + candidate.name)
                with self.assertRaises(RuntimeError):
                    module.candidate_identity(candidate.with_name('Mouse-Browser-6.0.49-mac-arm64.dmg'), 'darwin')

    def test_missing_or_fabricated_success_cannot_pass_native_exit_verifier(self):
        module = load('mouse650-update-button.py')
        for receipt in ({}, {'ok': True}, {'oldWrite': {'result': {'ok': True, 'pid': 1}}, 'newRead': {'result': {'ok': True, 'pid': 2}}}):
            with self.subTest(receipt=receipt):
                self.assertFalse(module.native_update_exits_verified(receipt))


if __name__ == '__main__':
    unittest.main()
