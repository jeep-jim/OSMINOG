#!/usr/bin/env python3
"""Offline archive and scope contracts, not native acceptance."""
import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('nora_diagnostic', Path(__file__).with_name('mouse-646-nora-diagnostic.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class DiagnosticContracts(unittest.TestCase):
    def test_unpinned_archive_rejected_before_extracting_anything(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            archive = root / 'candidate.zip'
            archive.write_bytes(b'wrong archived candidate')
            output = root / 'out'; output.mkdir()
            with self.assertRaisesRegex(ValueError, 'hash/size mismatch'):
                module.exact_packages(archive, output)
            self.assertEqual(list(output.iterdir()), [])

    def test_source_and_installer_identity_are_fixed(self):
        self.assertEqual(module.SOURCE, '3b6971d74985c83369549c075ff7d1d8f0c7d432')
        self.assertEqual(module.ARCHIVE['artifact'], 15312083679)
        self.assertEqual(module.PACKAGES['Mouse-Browser-6.0.46-mac-arm64.dmg']['sha256'],
                         'fd94cab33bf4ce8bb7515242c5c85bbf1274ae0bee984739578186686eaa4970')


if __name__ == '__main__':
    unittest.main()
