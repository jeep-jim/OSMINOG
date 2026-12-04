"""Portable manifest refusal checks; the real aapt2 dump is checked during APK build."""
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('mouse659_package', Path(__file__).with_name('mouse659-package.py'))
package = importlib.util.module_from_spec(spec)
spec.loader.exec_module(package)

NS = 'http://schemas.android.com/apk/res/android'


def component(kind, name, extra=''):
    return (f'    E: {kind} (line=1)\n'
            f'      A: {NS}:name(0x01010003)="{name}" (Raw: "{name}")\n'
            f'      A: {NS}:exported(0x01010010)=false\n' + extra)


def valid():
    return (f'N: android={NS} (line=1)\nE: manifest (line=1)\n  E: application (line=1)\n' +
            component('activity', 'black.mouse.home.port.PortEntryActivity') +
            component('activity', 'black.mouse.home.port.PortActivity') +
            component('service', 'black.mouse.home.port.PortService', f'      A: {NS}:foregroundServiceType(0x01010599)=0x00000001\n') +
            component('activity', 'black.mouse.home.tv.TvActivity'))


class NativeFeatureManifest(unittest.TestCase):
    def test_only_new_nonexported_entries_and_data_sync_service_are_accepted(self):
        package.validate_feature_manifest(valid())

    def test_old_control_permissions_and_services_stay_forbidden(self):
        for value in ('PortAccessibility', 'PortNotifications', 'mouse-port', 'BIND_ACCESSIBILITY_SERVICE',
                      'BIND_NOTIFICATION_LISTENER_SERVICE', 'FOREGROUND_SERVICE_MEDIA_PROJECTION',
                      'FOREGROUND_SERVICE_CONNECTED_DEVICE', 'READ_PHONE_STATE'):
            with self.subTest(value=value), self.assertRaises(AssertionError):
                package.validate_feature_manifest(valid() + '  E: uses-permission\n    A: android:name="' + value + '"\n')

    def test_missing_duplicate_renamed_wrong_kind_or_exported_component_is_refused(self):
        entry = component('activity', 'black.mouse.home.port.PortActivity')
        for value in (valid().replace(entry, ''), valid() + entry,
                      valid().replace('black.mouse.home.port.PortActivity', 'black.mouse.home.port.LegacyPortActivity'),
                      valid().replace(entry, entry.replace('E: activity', 'E: receiver')),
                      valid().replace(entry, entry.replace('=false', '=true')),
                      valid().replace(entry, entry + '      A: android:exported=false\n'),
                      valid().replace(entry, entry + '      E: intent-filter\n'),
                      valid().replace('0x00000001', '0x00000021'),
                      valid().replace('black.mouse.home.tv.TvActivity', 'black.mouse.home.tv.OtherActivity')):
            with self.subTest(value=value), self.assertRaises(AssertionError):
                package.validate_feature_manifest(value)

    def test_nested_metadata_cannot_supply_name_or_exported_field(self):
        entry = component('activity', 'black.mouse.home.port.PortActivity')
        for false_field in ('name', 'exported'):
            lines = entry.splitlines(True)
            false_line = next(line for line in lines if ':' + false_field + '(' in line)
            changed = ''.join(line for line in lines if line != false_line) + '      E: meta-data\n  ' + false_line
            with self.subTest(field=false_field), self.assertRaises(AssertionError):
                package.validate_feature_manifest(valid().replace(entry, changed))


if __name__ == '__main__':
    unittest.main()
