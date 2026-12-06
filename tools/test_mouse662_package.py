"""Portable manifest refusal checks; the real aapt2 dump is checked during APK build."""
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('mouse662_package', Path(__file__).with_name('mouse662-package.py'))
package = importlib.util.module_from_spec(spec)
spec.loader.exec_module(package)

NS = 'http://schemas.android.com/apk/res/android'


def component(kind, name, extra=''):
    return (f'    E: {kind} (line=1)\n'
            f'      A: {NS}:name(0x01010003)="{name}" (Raw: "{name}")\n'
            f'      A: {NS}:exported(0x01010010)=false\n' + extra)


def valid():
    return (f'N: android={NS} (line=1)\nE: manifest (line=1)\n  E: application (line=1)\n' +
            component('activity', 'black.mouse.home.flash.FlashActivity') +
            component('service', 'black.mouse.home.flash.FlashService', f'      A: {NS}:foregroundServiceType(0x01010599)=0x00000001\n') +
            component('activity', 'black.mouse.home.tv.TvActivity'))


def badging():
    return """package: name='black.mouse.home' versionCode='662' versionName='6.0.62' platformBuildVersionName='16'
minSdkVersion:'26'
targetSdkVersion:'35'
application-label:'Mouse'
launchable-activity: name='black.mouse.home.MainActivity' label='Mouse' icon='res/icon.xml'
"""


def media_manifest():
    permissions = ''.join('  E: uses-permission (line=1)\n'
                          f'    A: {NS}:name(0x01010003)="android.permission.{name}"\n'
                          for name in ('FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_MEDIA_PLAYBACK', 'WAKE_LOCK'))
    return valid().replace('  E: application (line=1)\n', permissions + '  E: application (line=1)\n') + component(
        'service', 'black.mouse.home.media.MediaPlaybackService',
        f'      A: {NS}:foregroundServiceType(0x01010599)=0x00000002\n')


class MediaFeatureManifest(unittest.TestCase):
    def test_compiled_private_media_service_and_explicit_permissions_are_accepted(self):
        self.assertTrue(package.validate_media_manifest(media_manifest())['mediaServiceDeclared'])

    def test_missing_or_duplicate_media_permissions_are_refused(self):
        for name in ('FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_MEDIA_PLAYBACK', 'WAKE_LOCK'):
            row = ('  E: uses-permission (line=1)\n'
                   f'    A: {NS}:name(0x01010003)="android.permission.{name}"\n')
            for value in (media_manifest().replace(row, ''), media_manifest().replace(row, row + row)):
                with self.subTest(permission=name), self.assertRaises(ValueError):
                    package.validate_media_manifest(value)

    def test_metadata_cannot_impersonate_a_media_permission(self):
        value = media_manifest().replace('  E: uses-permission (line=1)', '    E: uses-permission (line=1)')
        with self.assertRaises(ValueError):
            package.validate_media_manifest(value)

    def test_wrong_exported_or_mixed_foreground_service_type_is_refused(self):
        media = component('service', 'black.mouse.home.media.MediaPlaybackService',
                          f'      A: {NS}:foregroundServiceType(0x01010599)=0x00000002\n')
        for change in (media.replace('=false', '=true'), media.replace('0x00000002', '0x00000001'),
                       media.replace('0x00000002', '0x00000003'),
                       media + '      E: intent-filter (line=1)\n', ''):
            with self.subTest(change=change), self.assertRaises(ValueError):
                package.validate_media_manifest(media_manifest().replace(media, change))

    def test_duplicate_service_or_nested_exported_attribute_is_refused(self):
        media = component('service', 'black.mouse.home.media.MediaPlaybackService',
                          f'      A: {NS}:foregroundServiceType(0x01010599)=0x00000002\n')
        false = f'      A: {NS}:exported(0x01010010)=false\n'
        nested = media.replace(false, '') + '      E: meta-data (line=1)\n  ' + false
        for value in (media_manifest() + media, media_manifest().replace(media, nested)):
            with self.subTest(value=value), self.assertRaises(ValueError):
                package.validate_media_manifest(value)


class PackageIdentity(unittest.TestCase):
    def test_actual61_identity_and_both_aosp_sdk_names(self):
        package.validate_badging(badging())
        package.validate_badging(badging().replace('minSdkVersion', 'sdkVersion'))

    def test_old_mismatched_or_fixture_package_is_refused(self):
        for old, new in (("versionName='6.0.62'", "versionName='6.0.60'"),
                         ("versionCode='662'", "versionCode='660'"),
                         ("versionName='6.0.62'", "versionName='6.0.59'"),
                         ("versionCode='662'", "versionCode='659'"),
                         ("versionCode='662'", "versionCode='663'"),
                         ("black.mouse.home'", "black.mouse.home.debug'"),
                         ("targetSdkVersion:'35'", "targetSdkVersion:'34'")):
            with self.subTest(value=new), self.assertRaises(AssertionError):
                package.validate_badging(badging().replace(old, new))
        with self.assertRaises(AssertionError):
            package.validate_badging(badging() + 'application-debuggable\n')


class NativeFeatureManifest(unittest.TestCase):
    def test_only_retained_nonexported_entries_and_data_sync_service_are_accepted(self):
        package.validate_feature_manifest(valid())

    def test_old_control_permissions_and_services_stay_forbidden(self):
        for value in ('PortAccessibility', 'PortNotifications', 'mouse-port', 'BIND_ACCESSIBILITY_SERVICE',
                      'BIND_NOTIFICATION_LISTENER_SERVICE', 'FOREGROUND_SERVICE_MEDIA_PROJECTION',
                      'FOREGROUND_SERVICE_CONNECTED_DEVICE', 'READ_PHONE_STATE', 'PortEntryActivity', 'PortActivity', 'PortService', 'HomeShareProvider'):
            with self.subTest(value=value), self.assertRaises(AssertionError):
                package.validate_feature_manifest(valid() + '  E: uses-permission\n    A: android:name="' + value + '"\n')

    def test_missing_duplicate_renamed_wrong_kind_or_exported_component_is_refused(self):
        entry = component('activity', 'black.mouse.home.tv.TvActivity')
        for value in (valid().replace(entry, ''), valid() + entry,
                      valid().replace('black.mouse.home.tv.TvActivity', 'black.mouse.home.tv.LegacyActivity'),
                      valid().replace(entry, entry.replace('E: activity', 'E: receiver')),
                      valid().replace(entry, entry.replace('=false', '=true')),
                      valid().replace(entry, entry + '      A: android:exported=false\n'),
                      valid().replace(entry, entry + '      E: intent-filter\n'),
                      valid().replace('0x00000001', '0x00000021'),
                      valid().replace('black.mouse.home.tv.TvActivity', 'black.mouse.home.tv.OtherActivity')):
            with self.subTest(value=value), self.assertRaises(AssertionError):
                package.validate_feature_manifest(value)

    def test_nested_metadata_cannot_supply_name_or_exported_field(self):
        entry = component('activity', 'black.mouse.home.tv.TvActivity')
        for false_field in ('name', 'exported'):
            lines = entry.splitlines(True)
            false_line = next(line for line in lines if ':' + false_field + '(' in line)
            changed = ''.join(line for line in lines if line != false_line) + '      E: meta-data\n  ' + false_line
            with self.subTest(field=false_field), self.assertRaises(AssertionError):
                package.validate_feature_manifest(valid().replace(entry, changed))


if __name__ == '__main__':
    unittest.main()
