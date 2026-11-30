"""Negative/invariant checks for the new Mac49 native upgrade adapter; no native claim."""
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


class Mac49Upgrade(unittest.TestCase):
    def test_immutable_published48_and_new49_versions_are_distinct(self):
        module = load('mouse-649-upgrade.py')
        self.assertEqual((module.OLD_VERSION, module.VERSION), ('6.0.48', '6.0.49'))
        pin = module.BASELINES['darwin']
        self.assertEqual(pin['size'], 140972094)
        self.assertEqual(pin['sha256'], 'e03311903c82b09f43cb75a4fe4a818303116ce9ce8647a837381d5232d7849c')
        self.assertEqual(module.baseline_url(pin), 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.48-arm64/Mouse-Browser-6.0.48-mac-arm64.dmg')

    def test_native_update_targets49_and_rejects_old_candidate_name(self):
        module = load('mouse-649-update-button.py')
        self.assertEqual(module.SOURCE, '3cd1efb98a71fbb8e80061a088b114afc537b918')
        self.assertEqual(module.MARKER, 'MOUSE_649_REAL_648_TO_649_UPDATE_BUTTON_PASS')
        with tempfile.TemporaryDirectory() as directory:
            candidate = Path(directory) / 'Mouse-Browser-6.0.49-mac-arm64.dmg'
            with patch.object(module.U, 'package_identity', return_value={'name': candidate.name, 'size': 123, 'sha256': 'a' * 64}):
                result = module.candidate_identity(candidate, 'darwin')
                self.assertEqual(result['version'], '6.0.49')
                self.assertEqual(result['url'], 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.49-arm64/' + candidate.name)
                with self.assertRaises(RuntimeError):
                    module.candidate_identity(candidate.with_name('Mouse-Browser-6.0.48-mac-arm64.dmg'), 'darwin')

    def test_missing_or_fabricated_success_cannot_pass_native_exit_verifier(self):
        module = load('mouse-649-update-button.py')
        for receipt in ({}, {'ok': True}, {'oldWrite': {'result': {'ok': True, 'pid': 1}}, 'newRead': {'result': {'ok': True, 'pid': 2}}}):
            with self.subTest(receipt=receipt):
                self.assertFalse(module.native_update_exits_verified(receipt))


if __name__ == '__main__':
    unittest.main()
