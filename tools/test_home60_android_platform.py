#!/usr/bin/env python3
"""Synthetic provenance refusal tests; these do not simulate native pixel acceptance."""
import copy
import importlib.util
import json
import os
from pathlib import Path
from types import SimpleNamespace
import tempfile
import unittest
from unittest import mock


spec = importlib.util.spec_from_file_location('home60_android_platform', Path(__file__).with_name('home60-android-platform.py'))
platform = importlib.util.module_from_spec(spec)
spec.loader.exec_module(platform)
FIXTURE = Path(__file__).parent / 'testfixtures/home60-android-platform36'


def make_platform_fixture(output, expected_avd='mouse-home60-source'):
    """Write synthetic AVD/runtime observations with immutable official ZIP metadata.

    Only build.prop/source.properties are real downloaded metadata bytes. The
    package XML, AVD config, getprop outputs and proof below are unit fixtures.
    """
    directory = Path(output) / 'platform'
    directory.mkdir(parents=True, exist_ok=True)
    for name in ('source.properties', 'build.prop'):
        (directory / name).write_bytes((FIXTURE / name).read_bytes())
    (directory / 'package.xml').write_text('''<?xml version="1.0" encoding="UTF-8"?>
<repository xmlns="http://schemas.android.com/repository/android/common/02">
  <localPackage path="system-images;android-36;default;x86_64" obsolete="false">
    <type-details><api-level>36</api-level><extension-level>17</extension-level>
      <base-extension>true</base-extension><tag><id>default</id></tag><abi>x86_64</abi>
    </type-details><revision><major>2</major></revision>
  </localPackage>
</repository>
''')
    (directory / 'avd-config.ini').write_text(
        f'AvdId={expected_avd}\nabi.type=x86_64\ntag.id=default\nhw.device.name=pixel_6\n'
        'image.sysdir.1=system-images/android-36/default/x86_64/\n'
        'hw.cpu.ncore=2\nhw.cpu.ncore=2\n')
    (directory / 'avd-name.txt').write_text(expected_avd + '\nOK\n')
    (directory / 'runtime-properties.txt').write_text(''.join(key + '=' + value + '\n' for key, value in platform.RUNTIME_PROPERTIES.items()))
    (directory / 'context.json').write_text(json.dumps({'sdkRoot': '/unit/android-sdk', 'avdHome': '/unit/avds',
                                                      'expectedAvd': expected_avd}, indent=2) + '\n')
    proof = platform.measure_platform(directory, expected_avd)
    (directory / 'image-provenance.json').write_text(json.dumps(proof, indent=2) + '\n')
    return proof


class PlatformProvenanceTests(unittest.TestCase):
    def test_exact_metadata_and_raw_runtime_binding_without_claiming_behavior_or_archive_hash(self):
        for name in sorted(platform.ALLOWED_AVDS):
            with self.subTest(name=name), tempfile.TemporaryDirectory() as temporary:
                proof = make_platform_fixture(temporary, name)
                self.assertEqual(platform.validate_platform(temporary, name), proof)
                self.assertEqual(proof['apiLevel'], 36)
                self.assertEqual(proof['revision'], 2)
                self.assertEqual(proof['extensionLevel'], 17)
                self.assertIs(proof['imageBehaviorVerified'], False)
                self.assertIs(proof['physicalPhoneVerified'], False)
                self.assertIs(proof['officialArchive']['fullArchiveHashVerified'], False)
                self.assertEqual(len(proof['files']), 7)

    def change(self, file, before, after, error=None):
        with tempfile.TemporaryDirectory() as temporary:
            make_platform_fixture(temporary)
            path = Path(temporary) / 'platform' / file
            value = path.read_text()
            self.assertIn(before, value)
            path.write_text(value.replace(before, after))
            with self.assertRaises(ValueError) as caught:
                platform.validate_platform(temporary, 'mouse-home60-source')
            if error:
                self.assertIn(error, str(caught.exception))

    def test_old_sdk35_wrong_build_abi_or_non_emulator_refused(self):
        for before, after in (('ro.build.version.sdk=36', 'ro.build.version.sdk=35'),
                              ('ro.kernel.qemu=1', 'ro.kernel.qemu=0'),
                              ('ro.product.cpu.abi=x86_64', 'ro.product.cpu.abi=arm64-v8a'),
                              ('/13818094:', '/12368160:'),
                              ('sys.boot_completed=1', 'sys.boot_completed=0')):
            with self.subTest(after=after):
                self.change('runtime-properties.txt', before, after, 'Booted emulator')

    def test_package_revision_family_and_integer_sdk_are_all_bound(self):
        for before, after in (('<major>2</major>', '<major>3</major>'),
                              ('android-36;default', 'android-35;default'),
                              ('<api-level>36</api-level>', '<api-level>35x</api-level>'),
                              ('<extension-level>17</extension-level>', '<extension-level>18</extension-level>'),
                              ('<base-extension>true</base-extension>', '<base-extension>false</base-extension>'),
                              ('<id>default</id>', '<id>google_apis</id>'),
                              ('<abi>x86_64</abi>', '<abi>arm64-v8a</abi>')):
            with self.subTest(after=after): self.change('package.xml', before, after, 'package.xml')
        self.change('source.properties', 'Pkg.Revision=2', 'Pkg.Revision=3', 'pinned API36')

    def test_both_official_metadata_member_bytes_are_bound(self):
        self.change('source.properties', 'Pkg.Desc=', '# modified\nPkg.Desc=', 'official ZIP member')
        self.change('build.prop', 'ro.build.date=', '# modified\nro.build.date=', 'official ZIP member')

    def test_running_avd_profile_target_and_image_directory_are_bound(self):
        for before, after in (('AvdId=mouse-home60-source', 'AvdId=other'),
                              ('hw.device.name=pixel_6', 'hw.device.name=pixel_8'),
                              ('tag.id=default', 'tag.id=google_apis'),
                              ('android-36/default', 'android-35/default'),
                              ('system-images/android-36', '../system-images/android-36'),
                              ('image.sysdir.1=system-images/', 'image.sysdir.1=/other/system-images/')):
            with self.subTest(after=after): self.change('avd-config.ini', before, after)
        self.change('avd-name.txt', 'mouse-home60-source', 'mouse-home60-signed', 'Running emulator name')
        with tempfile.TemporaryDirectory() as temporary:
            make_platform_fixture(temporary)
            with self.assertRaisesRegex(ValueError, 'AVD name'):
                platform.validate_platform(temporary, 'mouse-home60-upgrade')

    def modern_fixture(self, temporary):
        make_platform_fixture(temporary)
        raw = (FIXTURE / 'avd-source13.ini').read_bytes()
        origin = json.loads((FIXTURE / 'avd-source13.origin.json').read_text())
        self.assertEqual(len(raw), origin['memberBytes'])
        self.assertEqual(platform.hashlib.sha256(raw).hexdigest(), origin['memberSha256'])
        self.assertIs(origin['nativePassed'], False)
        self.assertIs(origin['applicationInstalled'], False)
        directory = Path(temporary) / 'platform'
        (directory / 'avd-config.ini').write_bytes(raw)
        measured = platform.measure_platform(directory, 'mouse-home60-source')
        (directory / 'image-provenance.json').write_text(json.dumps(measured))
        return measured

    def test_archived_source13_config_accepts_official_placeholders_as_metadata_not_identity_or_ui(self):
        with tempfile.TemporaryDirectory() as temporary:
            proof = self.modern_fixture(temporary)
            self.assertEqual(platform.validate_platform(temporary, 'mouse-home60-source'), proof)
            self.assertEqual(proof['avdName'], 'mouse-home60-source')
            self.assertEqual(proof['fingerprint'], platform.FINGERPRINT)
            self.assertIs(proof['imageBehaviorVerified'], False)
            self.assertFalse((Path(temporary) / 'receipt.json').exists())

    def test_modern_placeholder_pair_refuses_missing_conflicting_and_duplicate_identity_keys(self):
        for before, after in (('avd.id = <build>', 'avd.id = other'),
                              ('avd.name = <build>', 'avd.name = other'),
                              ('avd.id = <build>\n', ''),
                              ('avd.name = <build>\n', ''),
                              ('avd.id = <build>', 'avd.id = <build>\navd.id = <build>'),
                              ('avd.name = <build>', 'avd.name = <build>\navd.name = <build>'),
                              ('avd.id = <build>', 'avd.id = <build>\nAvdId=other'),
                              ('avd.id = <build>', 'avd.id = <build>\nAvdId=mouse-home60-source\nAvdId=mouse-home60-source')):
            with self.subTest(after=after), tempfile.TemporaryDirectory() as temporary:
                self.modern_fixture(temporary)
                file = Path(temporary) / 'platform/avd-config.ini'
                self.assertIn(before, file.read_text())
                file.write_text(file.read_text().replace(before, after))
                with self.assertRaises(ValueError):
                    platform.measure_platform(Path(temporary) / 'platform', 'mouse-home60-source')

    def test_modern_metadata_cannot_replace_console_identity_or_authorize_a_different_stage(self):
        with tempfile.TemporaryDirectory() as temporary:
            self.modern_fixture(temporary)
            with self.assertRaisesRegex(ValueError, 'AVD name'):
                platform.validate_platform(temporary, 'mouse-home60-upgrade')
            (Path(temporary) / 'platform/avd-name.txt').write_text('other\nOK\n')
            with self.assertRaisesRegex(ValueError, 'Running emulator name'):
                platform.validate_platform(temporary, 'mouse-home60-source')

    def test_identity_metadata_must_be_present_and_legacy_value_still_exact(self):
        self.change('avd-config.ini', 'AvdId=mouse-home60-source\n', '', 'Missing supported AVD identity')
        self.change('avd-config.ini', 'AvdId=mouse-home60-source', 'AvdId=other', 'Legacy AVD identity conflicts')
        self.change('avd-config.ini', 'AvdId=mouse-home60-source', 'AvdId=mouse-home60-source\navd.id=other\navd.name=other', 'modern AVD identity')

    def test_duplicate_bound_keys_and_xml_entities_refused(self):
        self.change('avd-config.ini', 'abi.type=x86_64', 'abi.type=x86_64\nabi.type=x86_64', 'Duplicate')
        self.change('runtime-properties.txt', 'ro.kernel.qemu=1', 'ro.kernel.qemu=1\nro.kernel.qemu=1', 'Duplicate')
        self.change('package.xml', '<repository ', '<!DOCTYPE repository [<!ENTITY e "x">]>\n<repository ', 'entities')
        self.change('package.xml', '<api-level>36</api-level>', '<api-level>36</api-level><api-level>36</api-level>', 'Ambiguous')

    def test_missing_or_oversized_raw_file_cannot_use_a_previous_passed_proof(self):
        for name in platform.FILE_LIMITS:
            for missing in (True, False):
                with self.subTest(name=name, missing=missing), tempfile.TemporaryDirectory() as temporary:
                    make_platform_fixture(temporary)
                    path = Path(temporary) / 'platform' / name
                    if missing:
                        path.unlink()
                    else:
                        path.write_bytes(b'x' * (platform.FILE_LIMITS[name] + 1))
                    with self.assertRaises((ValueError, FileNotFoundError)):
                        platform.validate_platform(temporary)

    def test_receipt_cannot_assert_unobserved_archive_or_behavior_or_replace_raw_digests(self):
        for key in ('archive', 'behavior', 'hash', 'sdk'):
            with self.subTest(key=key), tempfile.TemporaryDirectory() as temporary:
                proof = make_platform_fixture(temporary)
                altered = copy.deepcopy(proof)
                if key == 'archive': altered['officialArchive']['fullArchiveHashVerified'] = True
                elif key == 'behavior': altered['imageBehaviorVerified'] = True
                elif key == 'hash': altered['files'][0]['sha256'] = '0' * 64
                else: altered['apiLevel'] = 35
                (Path(temporary) / 'platform/image-provenance.json').write_text(json.dumps(altered))
                with self.assertRaisesRegex(ValueError, 'raw observations'):
                    platform.validate_platform(temporary)

    def test_boolean_integer_and_duplicate_json_key_substitutions_refused(self):
        for key, value in (('passed', 1), ('physicalPhoneVerified', 0), ('imageBehaviorVerified', 0),
                           ('apiLevel', 36.0), ('baseSdk', 1)):
            with self.subTest(key=key), tempfile.TemporaryDirectory() as temporary:
                proof = make_platform_fixture(temporary)
                proof[key] = value
                (Path(temporary) / 'platform/image-provenance.json').write_text(json.dumps(proof))
                with self.assertRaisesRegex(ValueError, 'raw observations'):
                    platform.validate_platform(temporary)
        for name, duplicate in (('context.json', '"sdkRoot":"/unit/android-sdk",'),
                                ('image-provenance.json', '"passed":true,')):
            with self.subTest(name=name):
                self.change(name, '{', '{' + duplicate, 'Duplicate platform JSON key')

    def test_symlink_or_nonregular_raw_files_and_platform_directory_refused(self):
        for name in (*platform.FILE_LIMITS, 'image-provenance.json'):
            with self.subTest(name=name), tempfile.TemporaryDirectory() as temporary:
                make_platform_fixture(temporary)
                path = Path(temporary) / 'platform' / name
                target = path.with_name(name + '.saved')
                path.rename(target)
                path.symlink_to(target)
                with self.assertRaisesRegex(ValueError, 'ordinary file'):
                    platform.validate_platform(temporary)
        with tempfile.TemporaryDirectory() as temporary:
            make_platform_fixture(temporary)
            directory = Path(temporary) / 'platform'
            target = Path(temporary) / 'renamed'
            directory.rename(target)
            directory.symlink_to(target, target_is_directory=True)
            with self.assertRaisesRegex(ValueError, 'directory must be ordinary'):
                platform.validate_platform(temporary)
        with tempfile.TemporaryDirectory() as temporary:
            make_platform_fixture(temporary)
            file = Path(temporary) / 'platform/package.xml'
            file.unlink()
            os.mkfifo(file)
            with self.assertRaisesRegex(ValueError, 'ordinary file'):
                platform.validate_platform(temporary)

    def test_capture_uses_only_eight_bounded_read_only_adb_observations_and_archives_failures(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            make_platform_fixture(root / 'fixture')
            original = root / 'fixture/platform'
            sdk = root / 'sdk'
            image = sdk / platform.IMAGE_DIRECTORY
            image.mkdir(parents=True)
            for name in ('source.properties', 'package.xml', 'build.prop'):
                (image / name).write_bytes((original / name).read_bytes())
            avds = root / 'avds'
            avd = avds / 'mouse-home60-source.avd'
            avd.mkdir(parents=True)
            (avd / 'config.ini').write_bytes((original / 'avd-config.ini').read_bytes())
            calls = []

            def read(arguments, **kwargs):
                calls.append(arguments)
                self.assertTrue(kwargs['check'])
                self.assertGreater(kwargs['timeout'], 0)
                self.assertLessEqual(kwargs['timeout'], 5)
                if arguments == ['adb', 'emu', 'avd', 'name']:
                    value = b'mouse-home60-source\nOK\n'
                else:
                    self.assertEqual(arguments[:3], ['adb', 'shell', 'getprop'])
                    self.assertIn(arguments[3], platform.RUNTIME_PROPERTIES)
                    value = (platform.RUNTIME_PROPERTIES[arguments[3]] + '\n').encode()
                return SimpleNamespace(stdout=value, returncode=0)

            with mock.patch.dict(os.environ, {'ANDROID_HOME': str(sdk), 'ANDROID_AVD_HOME': str(avds)}), \
                    mock.patch.object(platform.subprocess, 'run', side_effect=read):
                measured = platform.capture_platform(root / 'output', 'mouse-home60-source')
                self.assertEqual(len(calls), 8)
                self.assertEqual(platform.validate_platform(root / 'output'), measured)
                (image / 'source.properties').write_text('Pkg.Revision=3\n')
                with self.assertRaisesRegex(ValueError, 'pinned API36'):
                    platform.capture_platform(root / 'output', 'mouse-home60-source')
            self.assertFalse((root / 'output/platform/image-provenance.json').exists())
            failure = json.loads((root / 'output/platform/image-provenance-failure.json').read_text())
            self.assertIs(failure['passed'], False)


if __name__ == '__main__':
    unittest.main()
