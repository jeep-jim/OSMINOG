import copy
import importlib.util
from pathlib import Path
import struct
import unittest

spec = importlib.util.spec_from_file_location('mouse662_documents_gate', Path(__file__).with_name('mouse662-documents-native.py'))
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)


class DocumentEvidenceTests(unittest.TestCase):
    def test_native_gesture_refuses_synthetic_wrong_owner_or_different_file(self):
        value = {'driver': {'ok': True, 'fixtureOnly': True, 'source': 'Finder',
                           'finder': {'bundleID': 'com.apple.finder', 'pid': 18},
                           'file': {'name': 'selected.pdf', 'size': 24}, 'target': {'pid': 22},
                           'input': {'backend': 'CGEvent', 'posted': 33, 'postAccess': True,
                                     'mouseReleased': True, 'from': {'x': 10, 'y': 20}, 'to': {'x': 900, 'y': 300}}},
                 'event': {'trusted': True, 'files': [{'name': 'selected.pdf', 'size': 24}]}}
        gate.trusted_drop(value, 22, 'selected.pdf', 24)
        for mutate in [lambda x: x['event'].update(trusted=False),
                       lambda x: x['driver']['target'].update(pid=23),
                       lambda x: x['driver'].update(source='DOM'),
                       lambda x: x['driver']['input'].update(mouseReleased=False),
                       lambda x: x['event']['files'][0].update(name='other.pdf')]:
            changed = copy.deepcopy(value); mutate(changed)
            with self.assertRaises(ValueError):
                gate.trusted_drop(changed, 22, 'selected.pdf', 24)

    def test_tiff_and_exif_orientation_are_read_from_actual_binary_tags(self):
        raw = b'II*\x00' + struct.pack('<I', 8) + struct.pack('<H', 3)
        for tag, value in [(256, 1920), (257, 1080), (274, 6)]:
            raw += struct.pack('<HHII', tag, 4, 1, value)
        raw += b'\x00' * 4
        self.assertEqual(gate.tiff_numbers(raw), {256: 1920, 257: 1080, 274: 6})
        exif = b'Exif\x00\x00' + raw
        jpeg = b'\xff\xd8\xff\xe1' + struct.pack('>H', len(exif) + 2) + exif + b'\xff\xd9'
        self.assertEqual(gate.jpeg_orientation(jpeg), 6)
        with self.assertRaises(ValueError):
            gate.tiff_numbers(raw[:12])
        with self.assertRaises(ValueError):
            gate.jpeg_orientation(jpeg[:16])

    def test_source_context_does_not_accept_an_unrelated_or_old_version_branch(self):
        binding = {'sha': 'a' * 40, 'runId': '12', 'attempt': '1'}
        environment = {'GITHUB_SHA': binding['sha'], 'GITHUB_RUN_ID': '12', 'GITHUB_RUN_ATTEMPT': '1',
                       'GITHUB_REPOSITORY': 'jeep-jim/OSMINOG', 'GITHUB_REF': 'refs/heads/mouse/macos-room-views62'}
        self.assertEqual(gate.execution_identity(binding, environment), binding)
        for update in [{'GITHUB_REF': 'refs/heads/mouse/macos-room-overflow'},
                       {'GITHUB_REPOSITORY': 'someone/OSMINOG'}, {'GITHUB_RUN_ID': '13'}]:
            with self.assertRaises(ValueError):
                gate.execution_identity(binding, {**environment, **update})


if __name__ == '__main__':
    unittest.main()
