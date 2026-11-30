import hashlib
import importlib.util
from pathlib import Path
import tempfile
import unittest


SOURCE = Path(__file__).with_name('mouse649-android-native.py')
SPEC = importlib.util.spec_from_file_location('mouse649_native_evidence', SOURCE)
NATIVE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(NATIVE)


class NativeEvidenceTests(unittest.TestCase):
    def test_shutdown_append_preserves_bound_native_evidence(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            before = b'INFO | Emulator booted\nINFO | Native proof completed\n'
            (root / 'emulator.log').write_bytes(before)
            (root / 'native-readback.xml').write_bytes(b'<hierarchy><node text="TAPS=2"/></hierarchy>')
            (root / 'summary.json').write_text('{"pass":false}')
            evidence = NATIVE.native_evidence(root)
            self.assertEqual({item['file'] for item in evidence}, {'emulator-running.log', 'native-readback.xml'})
            self.assertEqual((root / 'emulator-running.log').read_bytes(), before)

            with (root / 'emulator.log').open('ab') as stream:
                stream.write(b'INFO | Wait for emulator shutdown\nINFO | Saving snapshot took 0 ms\n')
            # These are the existing binder's strict size/hash conditions.
            for item in evidence:
                data = (root / item['file']).read_bytes()
                self.assertEqual(len(data), item['bytes'])
                self.assertEqual(hashlib.sha256(data).hexdigest(), item['sha256'])
            snapshot = next(item for item in evidence if item['file'] == 'emulator-running.log')
            self.assertNotEqual(hashlib.sha256((root / 'emulator.log').read_bytes()).hexdigest(), snapshot['sha256'])

            # An edited snapshot still fails the same digest condition.
            (root / 'emulator-running.log').write_bytes(before.replace(b'booted', b'failed'))
            self.assertNotEqual(NATIVE.sha(root / 'emulator-running.log'), snapshot['sha256'])

    def test_existing_snapshot_is_not_replaced(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / 'emulator.log').write_bytes(b'new native run')
            (root / 'emulator-running.log').write_bytes(b'earlier snapshot')
            with self.assertRaises(FileExistsError):
                NATIVE.native_evidence(root)
            self.assertEqual((root / 'emulator-running.log').read_bytes(), b'earlier snapshot')

    def test_missing_live_log_cannot_create_evidence(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            with self.assertRaisesRegex(ValueError, 'diagnostic log missing'):
                NATIVE.native_evidence(root)
            self.assertFalse((root / 'emulator-running.log').exists())


if __name__ == '__main__':
    unittest.main()
