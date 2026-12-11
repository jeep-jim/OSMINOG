"""Reproduce the differing Windows and Ubuntu orders for the same archive."""
import hashlib
import importlib.util
from pathlib import Path
import tempfile
import unittest


spec = importlib.util.spec_from_file_location(
    'inventory_order', Path(__file__).with_name('mouse665-windows-controls-evidence.py'))
controls = importlib.util.module_from_spec(spec)
spec.loader.exec_module(controls)


class WindowsInventoryOrder(unittest.TestCase):
    def test_documents_and_native_use_the_windows_producer_order(self):
        # Mixed-case names from the original installed document captures. The
        # Linux default places the capital M before lowercase f and l.
        names = ('documents-fixture-landscape.png', 'documents-fixture-Mouse625-original.docx',
                 'documents-Mouse625-original.docx.png', 'documents-Mouse625-original.pdf.png')
        with tempfile.TemporaryDirectory() as root:
            folder = Path(root) / 'documents'
            folder.mkdir()
            for name in reversed(names):
                (folder / name).write_bytes(name.encode('ascii'))
            expected = [{'file': name, 'bytes': len(name),
                         'sha256': hashlib.sha256(name.encode('ascii')).hexdigest()} for name in names]
            self.assertEqual(controls.common.inventory(folder), expected)
            native = [dict(row, file='documents/' + row['file']) for row in expected]
            self.assertEqual(controls.extension_inventory(root, attempt_prefix='tools/'), native)
            # A changed byte must still be rejected even at the same length.
            (folder / names[0]).write_bytes(b'x' * len(names[0]))
            self.assertNotEqual(controls.common.inventory(folder), expected)
            self.assertNotEqual(controls.extension_inventory(root, attempt_prefix='tools/'), native)

    def test_directory_components_are_ordered_before_file_suffixes(self):
        with tempfile.TemporaryDirectory() as root:
            folder = Path(root) / 'tools'
            folder.mkdir()
            (Path(root) / 'tools.log').write_bytes(b'phase')
            (folder / 'capture.png').write_bytes(b'capture')
            for read in (controls.common.inventory, controls.extension_inventory):
                self.assertEqual([x['file'] for x in read(root)], ['tools/capture.png', 'tools.log'])

    def test_case_aliases_cannot_shadow_a_file_on_review(self):
        with tempfile.TemporaryDirectory() as root:
            (Path(root) / 'Mouse.png').write_bytes(b'first')
            alias = Path(root) / 'mouse.png'
            if alias.exists():
                self.skipTest('case-insensitive filesystem')
            alias.write_bytes(b'second')
            for read in (controls.common.inventory, controls.extension_inventory):
                with self.assertRaisesRegex(ValueError, 'ambiguous Windows inventory path'):
                    read(root)
