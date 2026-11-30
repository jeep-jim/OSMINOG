import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest import mock
import xml.etree.ElementTree as ET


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


class NativeAccessibilityNavigationTests(unittest.TestCase):
    label = 'MousePort — control from your Mac'

    def listing(self, top=382, label=None, package='com.android.settings', duplicate=False):
        row = f'<node package="{package}" class="android.widget.LinearLayout" clickable="true" enabled="true" visible-to-user="true" bounds="[0,{top}][720,{top+118}]"><node package="{package}" class="android.widget.RelativeLayout"><node package="{package}" resource-id="android:id/title" text="{label or self.label}" enabled="true" visible-to-user="true" clickable="false" bounds="[108,{top+24}][586,{top+65}]"/></node></node>'
        root = ET.fromstring(f'<hierarchy><node package="{package}" resource-id="com.android.settings:id/recycler_view">{row + row if duplicate else row}</node></hierarchy>')
        return list(root.iter('node'))

    def details(self, label=None):
        root = ET.fromstring(f'<hierarchy><node package="com.android.settings" text="{label or self.label}"/><node package="com.android.settings" resource-id="com.android.settings:id/switch_widget" class="android.widget.Switch" enabled="true" bounds="[600,300][680,380]"/></hierarchy>')
        return list(root.iter('node'))

    def run_navigation(self, observations, finish_after_taps=None, dump_seconds=0):
        device = NATIVE.Device('emulator-5554', Path('/owned-unused'))
        taps, reads, clock = [], [0], [0.0]
        def dump():
            reads[0] += 1
            clock[0] += dump_seconds
            if finish_after_taps is not None and len(taps) >= finish_after_taps:
                return self.details()
            return observations[min(reads[0]-1, len(observations)-1)]
        device.dump = dump
        device.tap = lambda row: taps.append((reads[0], NATIVE.Device.bounds(row), row.get('class')))
        def sleep(seconds):
            clock[0] += seconds
        with mock.patch.object(NATIVE.time, 'monotonic', side_effect=lambda: clock[0]), mock.patch.object(NATIVE.time, 'sleep', side_effect=sleep):
            try:
                result = device.accessibility_service_switch({self.label})
            except ValueError as error:
                return device, taps, None, error, clock[0]
        return device, taps, result, None, clock[0]

    def test_exact_owned_clickable_row_and_ambiguity(self):
        row = NATIVE.accessibility_service_row(self.listing(), {self.label})
        self.assertEqual(row.get('class'), 'android.widget.LinearLayout')
        self.assertEqual(NATIVE.Device.bounds(row), [0, 382, 720, 500])
        self.assertIsNone(NATIVE.accessibility_service_row(self.listing(label='Another service'), {self.label}))
        self.assertIsNone(NATIVE.accessibility_service_row(self.listing(package='com.example.other'), {self.label}))
        with self.assertRaisesRegex(ValueError, 'Ambiguous'):
            NATIVE.accessibility_service_row(self.listing(duplicate=True), {self.label})

    def test_moved_row_settles_and_missed_navigation_is_rechecked(self):
        device, taps, switch, error, elapsed = self.run_navigation([self.listing(200), self.listing(382), self.listing(382)], finish_after_taps=2)
        self.assertIsNone(error)
        self.assertEqual(len(taps), 2)
        self.assertGreaterEqual(taps[0][0], 3)
        self.assertTrue(all(bounds == [0, 382, 720, 500] and cls == 'android.widget.LinearLayout' for _, bounds, cls in taps))
        self.assertEqual(switch.get('class'), 'android.widget.Switch')
        self.assertEqual(device.accessibility_navigation[-1]['state'], 'service-page')
        self.assertLess(elapsed, 20)

    def test_navigation_remains_bounded_without_toggling_grants(self):
        _, taps, switch, error, elapsed = self.run_navigation([self.listing()])
        self.assertIsNone(switch)
        self.assertRegex(str(error), 'did not open')
        self.assertEqual(len(taps), 3)
        self.assertEqual(elapsed, 20)
        self.assertTrue(all(cls == 'android.widget.LinearLayout' for _, _, cls in taps))

    def test_another_service_switch_is_not_accepted_or_tapped(self):
        _, taps, switch, error, elapsed = self.run_navigation([self.details(label='Another service')])
        self.assertIsNone(switch)
        self.assertIsInstance(error, ValueError)
        self.assertEqual(taps, [])
        self.assertEqual(elapsed, 20)

    def test_slow_readback_cannot_tap_or_accept_after_deadline(self):
        _, taps, switch, error, _ = self.run_navigation([self.listing()], dump_seconds=11)
        self.assertIsNone(switch)
        self.assertIsInstance(error, ValueError)
        self.assertEqual(taps, [])
        _, taps, switch, error, _ = self.run_navigation([self.details()], dump_seconds=21)
        self.assertIsNone(switch)
        self.assertIsInstance(error, ValueError)
        self.assertEqual(taps, [])

    def test_context_diagnostics_strip_pairing_intents_and_editor_content(self):
        secret = 'mouse-port://connect?host=10.0.2.2&port=4321&token=' + 'a' * 64
        ime = 'mInputShown=false mShowRequested=true\n  mCurId=com.example.ime/.Keyboard\n  packageName=black.mouse.port.testfixture fieldId=1001\n  privateImeOptions=' + secret + '\n  hintText=private-field-text\n'
        activity = '  topResumedActivity=ActivityRecord{abcd u0 black.mouse.port.testfixture/.MainActivity t9}\n    Intent.data=' + secret + '\n  mFocusedApp=ActivityRecord{abcd u0 black.mouse.port/.MainActivity t8 Intent.data=' + secret + '}\n'
        result = NATIVE.input_context_states(ime, activity)
        encoded = json.dumps(result)
        self.assertNotIn(secret, encoded)
        self.assertNotIn('Intent.data', encoded)
        self.assertNotIn('private-field-text', encoded)
        self.assertNotIn('fieldId', encoded)
        self.assertEqual(result['imeStates'][0]['values'], {'mInputShown': 'false', 'mShowRequested': 'true'})
        self.assertEqual(result['imeStates'][1]['values']['mCurId'], 'com.example.ime/.Keyboard')
        self.assertEqual(result['foreground'][0]['component'], 'black.mouse.port.testfixture/.MainActivity')
        self.assertEqual(result['foreground'][1]['component'], 'black.mouse.port/.MainActivity')


if __name__ == '__main__':
    unittest.main()
