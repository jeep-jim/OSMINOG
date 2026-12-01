#!/usr/bin/env python3
"""Refusals for host-owned installer selection and retained Home readback."""
import copy
import hashlib
import importlib.util
from pathlib import Path
import unittest
import xml.etree.ElementTree as ET


spec = importlib.util.spec_from_file_location('home55_updater_native', Path(__file__).with_name('home55-updater-native.py'))
native = importlib.util.module_from_spec(spec)
spec.loader.exec_module(native)


def screen(*rows):
    root = ET.Element('hierarchy')
    for row in rows:
        ET.SubElement(root, 'node', {'enabled': 'true', 'bounds': '[10,10][120,60]', **row})
    return root


class NativeUpdaterHostTests(unittest.TestCase):
    def test_home_actions_require_exact_owned_visible_unambiguous_control(self):
        correct = {'package': native.PACKAGE, 'resource-id': 'update_install'}
        self.assertIsNotNone(native.home_action(screen(correct), 'update_install'))
        for change in ({'package': 'other.app'}, {'resource-id': 'update_check'}, {'enabled': 'false'},
                       {'bounds': '[0,0][0,0]'}, {'bounds': 'unknown'}):
            with self.subTest(change=change):
                self.assertIsNone(native.home_action(screen({**correct, **change}), 'update_install'))
        with self.assertRaises(AssertionError):
            native.home_action(screen(correct, correct), 'update_install')

    def test_source_permission_switch_requires_android_settings_and_matching_page(self):
        text = {'package': 'com.android.settings', 'text': 'Allow from this source'}
        switch = {'package': 'com.android.settings', 'class': 'android.widget.Switch', 'checkable': 'true', 'checked': 'false'}
        self.assertEqual(native.permission_switch(screen(text, switch)).get('checked'), 'false')
        for change in ({'package': native.PACKAGE}, {'enabled': 'false'}, {'checkable': 'false'}, {'class': 'android.widget.Button'}):
            with self.subTest(change=change):
                self.assertIsNone(native.permission_switch(screen(text, {**switch, **change})))
        for rows in ((switch,), (text, switch, switch)):
            with self.assertRaises(AssertionError):
                native.permission_switch(screen(*rows))

    def test_confirmation_requires_actual_system_update_for_exact_home_label(self):
        label = {'package': 'com.android.packageinstaller', 'text': 'Mouse'}
        message = {'package': 'com.android.packageinstaller', 'text': 'Do you want to update this app?'}
        button = {'package': 'com.android.packageinstaller', 'class': 'android.widget.Button', 'resource-id': 'android:id/button1', 'text': 'Update'}
        self.assertIsNotNone(native.installer_confirmation(screen(label, message, button), 'Mouse'))
        for change in ({'package': native.PACKAGE}, {'text': 'Cancel'}, {'resource-id': 'android:id/button2'}, {'enabled': 'false'}):
            with self.subTest(change=change):
                self.assertIsNone(native.installer_confirmation(screen(label, message, {**button, **change}), 'Mouse'))
        for rows in ((message, button), (label, {**message, 'text': 'Do you want to install this app?'}, {**button, 'text': 'Install'}),
                     (label, message, button, button)):
            with self.assertRaises(AssertionError):
                native.installer_confirmation(screen(*rows), 'Mouse')

    def test_version_and_uid_readback_cannot_accept_a_downgrade_or_ambiguous_dump(self):
        raw = 'Packages:\n  userId=10251\n  versionCode=656 minSdk=26 targetSdk=35\n  versionName=6.0.56\n'
        self.assertEqual(native.package_identity(raw, 656), {'versionCode': 656, 'version': '6.0.56', 'uid': 10251})
        self.assertEqual(native.package_identity(raw.replace('userId=', 'appId='), 656),
                         {'versionCode': 656, 'version': '6.0.56', 'uid': 10251})
        for changed in (raw.replace('656', '655'), raw.replace('6.0.56', '6.0.55'), raw.replace('10251', '0'), raw + raw,
                        raw + '  appId=10251\n', raw + '  userId=10251\n', raw.replace('userId=', 'uid=')):
            with self.assertRaises(AssertionError):
                native.package_identity(changed, 656)

    def test_preservation_compares_existing_home_values_and_independent_sentinel_bytes(self):
        windows = [{'id': 'one', 'roomId': 'room', 'url': 'mouse://home', 'desktopMode': False},
                   {'id': 'two', 'roomId': 'room', 'url': 'https://example.invalid/', 'desktopMode': True}]
        expected = {'profile': 'guest-fixture', 'theme': 'dark', 'language': 'en', 'welcomeComplete': True,
                    'windows': windows, 'rooms': [{'id': 'room', 'name': 'Existing room'}], 'activeRoom': 'room', 'activeWindow': 'one',
                    'bookmarks': [{'id': 'bookmark', 'url': 'https://update-fixture.invalid/bookmark/test', 'title': 'Existing bookmark', 'at': 123}],
                    'sentinel': {'size': 5, 'sha256': hashlib.sha256(b'owned').hexdigest(), 'preference': 'fixture'}}
        data = {key: copy.deepcopy(expected[key]) for key in ('windows', 'rooms', 'bookmarks', 'activeRoom', 'activeWindow', 'theme', 'language')}
        prefs = '<map><string name="profile">guest-fixture</string><string name="theme">dark</string><string name="language">en</string><boolean name="welcomeComplete" value="true"/><string name="updateFixtureSentinel">fixture</string></map>'
        self.assertTrue(native.preserved_home(data, prefs, expected, b'owned')['windowsPreserved'])
        mutations = [lambda value: value['windows'].pop(), lambda value: value['windows'][1].update(url='https://changed.invalid/'),
                     lambda value: value['bookmarks'][0].update(title='Lost title'), lambda value: value['rooms'][0].update(name='New room'),
                     lambda value: value.update(activeWindow='two'), lambda value: value.update(theme='light'), lambda value: value.update(language='ru')]
        for mutate in mutations:
            changed = copy.deepcopy(data); mutate(changed)
            with self.assertRaises(AssertionError):
                native.preserved_home(changed, prefs, expected, b'owned')
        for changed in (prefs.replace('guest-fixture', 'other-profile'), prefs.replace('value="true"', 'value="false"'),
                        prefs.replace('>fixture<', '>different<')):
            with self.assertRaises(AssertionError):
                native.preserved_home(data, changed, expected, b'owned')
        with self.assertRaises(AssertionError):
            native.preserved_home(data, prefs, expected, b'other')


if __name__ == '__main__':
    unittest.main()
