"""Bound original Source16 inventory names; fixture bodies are synthetic."""
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('mouse665_ui_inventory', Path(__file__).with_name('mouse665-macos-native.py'))
READER = importlib.util.module_from_spec(spec)
spec.loader.exec_module(READER)
FIXTURE_NAME = 'tools/fixtures/mouse665-ui-source16-inventory.json'
FIXTURE = json.loads((ROOT / FIXTURE_NAME).read_text())


def materialize(directory):
    """Reproduce every original path; do not claim these small bytes are native."""
    expected = []
    for member in FIXTURE['members']:
        name = member['name']
        body = ('Synthetic inventory regression body: ' + name + '\n').encode()
        file = directory / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(body)
        expected.append({'file': name, 'name': file.name, 'size': len(body),
                         'sha256': hashlib.sha256(body).hexdigest()})
    return sorted(expected, key=lambda row: row['file'])


class UIInventory(unittest.TestCase):
    def test_original_source16_paths_account_for_every_required_file(self):
        names = [row['name'] for row in FIXTURE['members']]
        self.assertEqual(FIXTURE['source'], {'sha': 'a72dcbd306abd3969b5366917fdba0dd3cb436fd',
                                         'runId': '48023281778', 'attempt': '1'})
        self.assertEqual(len(names), 130)
        self.assertEqual(len(set(names)), 130)
        self.assertNotIn('summary.json', names)
        glass = {name for name in names if re.fullmatch(r'(write|read)-glass-tabs-[1-9][0-9]*-(paint|under)\.png', name)}
        capacity = {name for name in names if re.fullmatch(r'(write|read)-room-capacity-(1|12|13)\.png', name)}
        temperature = {name for name in names if re.fullmatch(r'(write|read)-theme-temperatures-(light|dark|glass)\.png', name)}
        self.assertEqual(len(glass), 18)
        self.assertEqual(sum(name.startswith('write-') for name in glass), 8)
        self.assertEqual(sum(name.startswith('read-') for name in glass), 10)
        self.assertEqual(len(capacity), 6)
        self.assertEqual(len(temperature), 6)
        self.assertEqual(len(set(names) - glass - capacity - temperature), 100)
        with tempfile.TemporaryDirectory(prefix='mouse665-ui-inventory-') as temporary:
            directory = Path(temporary)
            expected = materialize(directory)
            self.assertEqual(READER.inventory(directory), expected)

    def test_first_extra_131st_file_is_refused(self):
        with tempfile.TemporaryDirectory(prefix='mouse665-ui-inventory-') as temporary:
            directory = Path(temporary)
            expected = materialize(directory)
            self.assertEqual(READER.inventory(directory), expected)
            (directory / 'unexpected-proof.txt').write_text('This file was not part of the original inventory.\n')
            with self.assertRaisesRegex(ValueError, 'missing/bloated proof inventory'):
                READER.inventory(directory)

    def test_nested_summary_cannot_hide_the_first_extra_file(self):
        with tempfile.TemporaryDirectory(prefix='mouse665-ui-inventory-') as temporary:
            directory = Path(temporary)
            expected = materialize(directory)
            # The existing protocol excludes only its own root inventory.
            (directory / 'summary.json').write_text('{}\n')
            self.assertEqual(READER.inventory(directory), expected)
            (directory / 'extra').mkdir()
            (directory / 'extra/summary.json').write_text('{}\n')
            with self.assertRaisesRegex(ValueError, 'missing/bloated proof inventory'):
                READER.inventory(directory)

    def test_regular_file_and_size_limits_are_retained(self):
        with tempfile.TemporaryDirectory(prefix='mouse665-ui-inventory-') as temporary:
            directory = Path(temporary)
            ordinary = directory / 'owned.json'
            ordinary.write_text('{}\n')
            linked = directory / 'linked.json'
            linked.symlink_to(ordinary)
            with self.assertRaisesRegex(ValueError, 'linked proof path'):
                READER.inventory(directory)
            linked.unlink()
            with ordinary.open('wb') as stream:
                stream.truncate(64 * 1024**2 + 1)
            with self.assertRaisesRegex(ValueError, 'unbounded proof file'):
                READER.inventory(directory)

    def test_every_inventory_identity_uses_actual_file_bytes(self):
        with tempfile.TemporaryDirectory(prefix='mouse665-ui-inventory-') as temporary:
            directory = Path(temporary)
            file = directory / 'owned.json'
            file.write_bytes(b'first')
            before = READER.inventory(directory)
            file.write_bytes(b'other')
            after = READER.inventory(directory)
            self.assertEqual(before[0]['size'], after[0]['size'])
            self.assertNotEqual(before[0]['sha256'], after[0]['sha256'])
            self.assertEqual(after[0]['sha256'], hashlib.sha256(b'other').hexdigest())

    def test_regression_and_original_manifest_are_source_bound(self):
        for name in ('tools/test_mouse665_ui_inventory.py', FIXTURE_NAME):
            self.assertIn(name, READER.OWNED_FILES)
            self.assertNotIn(name, READER.packaged_source_files())
        self.assertIn("-p 'test_mouse665_*.py'", (ROOT / '.github/workflows/mouse-macos-ui65.yml').read_text())


if __name__ == '__main__':
    unittest.main()
