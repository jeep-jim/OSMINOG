#!/usr/bin/env python3
"""Refusals for host-owned installer selection and retained Home readback."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import xml.etree.ElementTree as ET


spec = importlib.util.spec_from_file_location('home62_updater_native', Path(__file__).with_name('home62-updater-native.py'))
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

    def test_source13_install_center_must_be_revealed_inside_scroll_viewport(self):
        # Source13 update-install-ready.xml: centre y2262 was below the actual
        # ScrollView bottom2242. The popup wrapper bottom1742 was not a clip.
        root = ET.Element('hierarchy')
        wrapper = ET.SubElement(root, 'node', {'resource-id': 'home_sheet_surface',
            'class': 'android.view.View', 'bounds': '[0,0][1080,1742]', 'scrollable': 'false'})
        viewport = ET.SubElement(wrapper, 'node', {'class': 'android.widget.ScrollView',
            'bounds': '[42,824][1038,2242]', 'scrollable': 'true'})
        install = ET.SubElement(viewport, 'node', {'package': native.PACKAGE,
            'resource-id': 'update_install', 'enabled': 'true', 'bounds': '[42,2199][1038,2325]'})
        self.assertIsNone(native.home_action(root, 'update_install'))
        # A synthetic fresh read after scrolling reveals the original control;
        # its centre may still lie outside the non-clipping popup wrapper.
        install.set('bounds', '[42,2060][1038,2186]')
        self.assertIs(native.home_action(root, 'update_install'), install)

    def test_scroll_clipping_cannot_hide_an_ambiguous_owned_action(self):
        root = screen({'package': native.PACKAGE, 'resource-id': 'update_install'})
        viewport = ET.SubElement(root, 'node', {'class': 'android.widget.ScrollView',
            'bounds': '[42,824][1038,2242]', 'scrollable': 'true'})
        ET.SubElement(viewport, 'node', {'package': native.PACKAGE, 'resource-id': 'update_install',
            'enabled': 'true', 'bounds': '[42,2199][1038,2325]'})
        with self.assertRaisesRegex(AssertionError, 'Ambiguous Home action'):
            native.home_action(root, 'update_install')

    def test_source_permission_switch_requires_android_settings_and_matching_page(self):
        # Exact independent uiautomator snapshot from source5 run46703805385,
        # job142849136094. It failed the former widget-only class selector.
        root = ET.parse(Path(__file__).with_name('fixtures') / 'home55-update-unknown-sources-api35.xml').getroot()
        row = native.permission_switch(root, 'Mouse Home')
        self.assertEqual(row.get('class'), 'android.view.View')
        self.assertEqual(row.get('bounds'), '[0,968][1080,1124]')
        self.assertEqual(row.get('checked'), 'false')
        row.set('checked', 'true')
        self.assertEqual(native.permission_switch(root, 'Mouse Home').get('checked'), 'true')
        for change in ({'package': native.PACKAGE}, {'enabled': 'false'}, {'checkable': 'false'},
                       {'clickable': 'false'}, {'class': 'android.widget.Button'}):
            with self.subTest(change=change):
                changed = copy.deepcopy(root)
                native.permission_switch(changed, 'Mouse Home').attrib.update(change)
                self.assertIsNone(native.permission_switch(changed, 'Mouse Home'))

    def test_source_permission_rejects_other_app_page_duplicate_or_unbound_disclosure(self):
        raw = (Path(__file__).with_name('fixtures') / 'home55-update-unknown-sources-api35.xml').read_text()
        for old, new in (('Mouse Home', 'Another app'), ('Install unknown apps', 'App permissions'),
                         ('Allow from this source', 'Allow unrelated action'), ('checked="false" clickable="true"', 'checked="unknown" clickable="true"'),
                         ('bounds="[0,968][1080,1124]"', 'bounds="[0,0][0,0]"'),
                         ('bounds="[63,1015][610,1077]"', 'bounds="[63,1200][610,1250]"')):
            with self.subTest(old=old), self.assertRaises(AssertionError):
                native.permission_switch(ET.fromstring(raw.replace(old, new)), 'Mouse Home')
        for mutate in ('duplicate-row', 'duplicate-app-label', 'outside-row-label'):
            root = ET.fromstring(raw)
            row = native.permission_switch(root, 'Mouse Home')
            if mutate == 'duplicate-row':
                root.append(copy.deepcopy(row))
            elif mutate == 'duplicate-app-label':
                root.append(ET.Element('node', {'package': 'com.android.settings', 'text': 'Mouse Home', 'enabled': 'true'}))
            else:
                label = next(node for node in row if node.get('text') == 'Allow from this source')
                row.remove(label)
                root.append(label)
            with self.assertRaises(AssertionError):
                native.permission_switch(root, 'Mouse Home')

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
        raw = 'Packages:\n  userId=10251\n  versionCode=663 minSdk=26 targetSdk=35\n  versionName=6.0.63\n'
        self.assertEqual(native.package_identity(raw, 663), {'versionCode': 663, 'version': '6.0.63', 'uid': 10251})
        self.assertEqual(native.package_identity(raw.replace('userId=', 'appId='), 663),
                         {'versionCode': 663, 'version': '6.0.63', 'uid': 10251})
        for changed in (raw.replace('663', '662'), raw.replace('6.0.63', '6.0.62'), raw.replace('10251', '0'), raw + raw,
                        raw + '  appId=10251\n', raw + '  userId=10251\n', raw.replace('userId=', 'uid=')):
            with self.assertRaises(AssertionError):
                native.package_identity(changed, 663)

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


class NativeHierarchyReadbackTests(unittest.TestCase):
    def observe(self, directory, responses, recover=True, deadline=60, delay=.1):
        now = [0.0]
        replies = iter(responses)
        self.commands = []
        def command(*args, timeout, check=False):
            self.assertGreater(timeout, 0)
            self.assertLessEqual(timeout, deadline - now[0])
            self.commands.append(args)
            now[0] += min(timeout, delay)
            self.assertEqual(args[:2], ('adb', 'shell'))
            self.assertIn(args[2], ('rm', 'uiautomator', 'cat'))
            if args[2] == 'rm':
                self.assertEqual(args[3:], ('-f', '/sdcard/mouse62-update-window.xml'))
                self.assertTrue(check)
                return subprocess.CompletedProcess(args, 0, '')
            code, text = next(replies)
            return subprocess.CompletedProcess(args, code, text)
        with patch.object(native.time, 'monotonic', side_effect=lambda: now[0]), \
                patch.object(native.time, 'sleep', side_effect=lambda seconds: now.__setitem__(0, now[0] + seconds)):
            return native.fresh_hierarchy(command, Path(directory), 'owned', deadline, recover)

    def test_activity_recovery_is_limited_to_seven_boundaries_and_their_existing_budgets(self):
        reviewed = {'update-menu-button': 60, 'update-settings-button': 60,
                    'update-restored-home': 60, 'update-restored-settings-button': 60,
                    'update-unknown-sources-before': 60,
                    'update-install-return-ready': 60, 'update-system-confirmation': 90}
        self.assertEqual(native.ACTIVITY_READBACK_TIMEOUTS, reviewed)
        with patch.object(native.time, 'monotonic', return_value=100):
            for name, timeout in reviewed.items():
                self.assertEqual(native.readback_deadline(name, timeout, True), 100 + timeout)
                for changed in (timeout - 1, timeout + 1):
                    with self.subTest(name=name, timeout=changed), self.assertRaisesRegex(AssertionError, 'Unreviewed'):
                        native.readback_deadline(name, changed, True)
            for name in ('update-restored-menu-button', 'update-unknown-sources-after',
                         'update-install-ready', 'update-current-window', 'other'):
                with self.subTest(name=name), self.assertRaisesRegex(AssertionError, 'Unreviewed'):
                    native.readback_deadline(name, 60, True)
                self.assertEqual(native.readback_deadline(name, 60, False), 160)

    def test_back_and_install_boundaries_retry_only_reads_without_scroll_or_repeated_actions(self):
        # Synthetic host observations exercise both real caller predicates;
        # this is not evidence of a new emulator update.
        home = screen({'package': native.PACKAGE, 'resource-id': 'update_install'})
        installer = screen({'package': 'com.android.packageinstaller', 'text': 'Mouse Home'},
                           {'package': 'com.android.packageinstaller', 'text': 'Do you want to update this app?'},
                           {'package': 'com.android.packageinstaller', 'class': 'android.widget.Button',
                            'resource-id': 'android:id/button1', 'text': 'Update'})
        stages = {'update-install-return-ready': home, 'update-system-confirmation': installer}
        events = []
        def command(*args):
            events.append(args)
        def click(node):
            events.append(('click', node.get('package'), node.get('resource-id')))
        def wait_for(name, predicate, timeout, recover_transition):
            events.append(('wait', name, timeout, recover_transition))
            with tempfile.TemporaryDirectory() as directory:
                _, tree = self.observe(directory, [
                    (0, 'ERROR: null root node returned by UiTestAutomationBridge.\n'),
                    (1, 'cat: /sdcard/mouse62-update-window.xml: No such file or directory\n'),
                    (0, 'UI hierarchy dumped'), (0, ET.tostring(stages[name], encoding='unicode'))],
                    recover=recover_transition, deadline=timeout)
                self.assertEqual([cmd[2] for cmd in self.commands], ['rm', 'uiautomator', 'cat'] * 2)
            value = predicate(tree)
            self.assertIsNotNone(value)
            return value
        confirmation = native.return_to_install_confirmation(command, wait_for, click, 'Mouse Home')
        self.assertEqual(confirmation.get('package'), 'com.android.packageinstaller')
        self.assertEqual(confirmation.get('resource-id'), 'android:id/button1')
        self.assertEqual(events, [('adb', 'shell', 'input', 'keyevent', 'KEYCODE_BACK'),
                                 ('wait', 'update-install-return-ready', 60, True),
                                 ('click', native.PACKAGE, 'update_install'),
                                 ('wait', 'update-system-confirmation', 90, True)])

    def test_activity_boundary_errors_propagate_without_replaying_back_or_install(self):
        for failing in ('update-install-return-ready', 'update-system-confirmation'):
            with self.subTest(failing=failing):
                events = []
                failure = RuntimeError('adb: device offline')
                def command(*args):
                    events.append(args)
                def click(node):
                    events.append(('click', node.get('resource-id')))
                def wait_for(name, predicate, **kwargs):
                    events.append(('wait', name))
                    if name == failing:
                        raise failure
                    return predicate(screen({'package': native.PACKAGE, 'resource-id': 'update_install'}))
                with self.assertRaises(RuntimeError) as caught:
                    native.return_to_install_confirmation(command, wait_for, click, 'Mouse Home')
                self.assertIs(caught.exception, failure)
                expected = [('adb', 'shell', 'input', 'keyevent', 'KEYCODE_BACK'), ('wait', 'update-install-return-ready')]
                if failing == 'update-system-confirmation':
                    expected += [('click', 'update_install'), ('wait', 'update-system-confirmation')]
                self.assertEqual(events, expected)

    def test_relaunch_read_retries_missing_fresh_file_without_replaying_any_action(self):
        valid = '<hierarchy><node package="black.mouse.home.debug" resource-id="home_address"/></hierarchy>'
        missing = 'cat: /sdcard/mouse62-update-window.xml: No such file or directory\n'
        with tempfile.TemporaryDirectory() as directory:
            raw, tree = self.observe(directory, [(0, 'ERROR: null root node'), (1, missing),
                                                  (0, 'UI hierarchy dumped'), (0, valid)])
            self.assertEqual(raw, valid)
            self.assertEqual(tree.tag, 'hierarchy')
            records = json.loads((Path(directory) / 'owned-readback.json').read_text())
            self.assertEqual([row['retried'] for row in records], [True, False])
            self.assertEqual(records[0]['readOutput'], missing)
            self.assertEqual([cmd[2] for cmd in self.commands], ['rm', 'uiautomator', 'cat'] * 2)

    def test_post_instrumentation_return_recovers_source5_null_root_then_reads_actual_home_menu(self):
        # Android57 Source5 run47032094294: exact first readback failure and
        # later final-window.xml. Replay host observations, not a new native run.
        failure = 'ERROR: null root node returned by UiTestAutomationBridge.\n'
        missing = 'cat: /sdcard/mouse62-update-window.xml: No such file or directory\n'
        fixture = (Path(__file__).with_name('fixtures') / 'home57-update-post-prep-home-api35.xml').read_bytes()
        self.assertEqual(hashlib.sha256(fixture).hexdigest(),
                         '206a45c89e25afb8460e2cb67110a54ae4c66de3bb2285f787c09939065440ed')
        home = fixture.decode('utf-8')
        with tempfile.TemporaryDirectory() as directory:
            raw, tree = self.observe(directory, [(0, failure), (1, missing),
                                                  (0, 'UI hierchary dumped to: /sdcard/mouse62-update-window.xml\n'),
                                                  (0, home)], recover=True, deadline=60)
            self.assertEqual(raw, home)
            menu = native.home_action(tree, 'home_menu')
            self.assertIsNotNone(menu)
            self.assertEqual(menu.get('bounds'), '[32,144][236,301]')
            self.assertEqual(native.home_action(tree, 'home_address').get('focused'), 'false')
            records = json.loads((Path(directory) / 'owned-readback.json').read_text())
            self.assertEqual(records[0]['dumpOutput'], failure)
            self.assertEqual(records[0]['readOutput'], missing)
            self.assertEqual([row['retried'] for row in records], [True, False])
            self.assertEqual([cmd[2] for cmd in self.commands], ['rm', 'uiautomator', 'cat'] * 2)

    def test_post_instrumentation_retry_still_rejects_foreign_disabled_or_ambiguous_menu(self):
        fixture = (Path(__file__).with_name('fixtures') / 'home57-update-post-prep-home-api35.xml').read_text()
        variants = ({'package': 'other.app'}, {'enabled': 'false'}, {'resource-id': 'home_settings'},
                    {'bounds': '[0,0][0,0]'}, 'duplicate')
        for change in variants:
            with self.subTest(change=change), tempfile.TemporaryDirectory() as directory:
                modified = ET.fromstring(fixture)
                menu = native.home_action(modified, 'home_menu')
                if change == 'duplicate':
                    modified.append(copy.deepcopy(menu))
                else:
                    menu.attrib.update(change)
                _, tree = self.observe(directory, [
                    (0, 'ERROR: null root node returned by UiTestAutomationBridge.\n'),
                    (1, 'cat: /sdcard/mouse62-update-window.xml: No such file or directory\n'),
                    (0, 'UI hierarchy dumped'), (0, ET.tostring(modified, encoding='unicode'))],
                    recover=True, deadline=60)
                if change == 'duplicate':
                    with self.assertRaisesRegex(AssertionError, 'Ambiguous Home action'):
                        native.home_action(tree, 'home_menu')
                else:
                    self.assertIsNone(native.home_action(tree, 'home_menu'))
                self.assertEqual([cmd[2] for cmd in self.commands], ['rm', 'uiautomator', 'cat'] * 2)

    def test_unscoped_read_and_other_errors_do_not_retry(self):
        cases = [(False, 0, '', 1, 'cat: /sdcard/mouse62-update-window.xml: No such file or directory'),
                 (False, 0, 'ERROR: null root node returned by UiTestAutomationBridge.\n',
                  1, 'cat: /sdcard/mouse62-update-window.xml: No such file or directory\n'),
                 (True, 1, 'adb: device offline', 1, 'adb: device offline'),
                 (True, 0, '', 1, 'cat: /sdcard/mouse62-update-window.xml: Permission denied')]
        for recover, dump_code, dumped, read_code, read in cases:
            with self.subTest(read=read), tempfile.TemporaryDirectory() as directory:
                with self.assertRaisesRegex(AssertionError, 'Fresh native hierarchy unavailable'):
                    self.observe(directory, [(dump_code, dumped), (read_code, read)], recover=recover)
                self.assertEqual(len(self.commands), 3)

    def test_permission_open_recovers_source11_null_root_then_reads_actual_ungranted_switch(self):
        # Source11 update-hierarchy-7-readback.json, followed by its real final
        # Settings XML. That XML is byte-identical to this existing API35 fixture.
        # This replays host observations only; it does not claim a new native run.
        failure = 'ERROR: null root node returned by UiTestAutomationBridge.\n'
        missing = 'cat: /sdcard/mouse62-update-window.xml: No such file or directory\n'
        settings = (Path(__file__).with_name('fixtures') / 'home55-update-unknown-sources-api35.xml').read_text()
        with tempfile.TemporaryDirectory() as directory:
            raw, tree = self.observe(directory, [(0, failure), (1, missing),
                                                  (0, 'UI hierchary dumped to: /sdcard/mouse62-update-window.xml\n'),
                                                  (0, settings)])
            self.assertEqual(raw, settings)
            switch = native.permission_switch(tree, 'Mouse Home')
            self.assertIsNotNone(switch)
            self.assertEqual(switch.get('checked'), 'false')
            records = json.loads((Path(directory) / 'owned-readback.json').read_text())
            self.assertEqual(records[0]['dumpOutput'], failure)
            self.assertEqual(records[0]['readOutput'], missing)
            self.assertEqual([row['retried'] for row in records], [True, False])
            self.assertEqual([cmd[2] for cmd in self.commands], ['rm', 'uiautomator', 'cat'] * 2)

    def test_permission_read_retry_cannot_accept_foreign_page_duplicate_or_already_granted_switch(self):
        settings = (Path(__file__).with_name('fixtures') / 'home55-update-unknown-sources-api35.xml').read_text()
        duplicate = ET.fromstring(settings)
        row = native.permission_switch(duplicate, 'Mouse Home')
        duplicate.append(copy.deepcopy(row))
        variants = (settings.replace('Mouse Home', 'Another app'), settings.replace('Install unknown apps', 'App permissions'),
                    settings.replace('checked="false" clickable="true"', 'checked="true" clickable="true"'),
                    ET.tostring(duplicate, encoding='unicode'))
        for changed in variants:
            with self.subTest(changed=changed[:60]), tempfile.TemporaryDirectory() as directory:
                _, tree = self.observe(directory, [
                    (0, 'ERROR: null root node returned by UiTestAutomationBridge.\n'),
                    (1, 'cat: /sdcard/mouse62-update-window.xml: No such file or directory\n'),
                    (0, 'UI hierchary dumped to: /sdcard/mouse62-update-window.xml\n'), (0, changed)])
                with self.assertRaises(AssertionError):
                    switch = native.permission_switch(tree, 'Mouse Home')
                    assert switch is not None and switch.get('checked') == 'false'
                self.assertEqual([cmd[2] for cmd in self.commands], ['rm', 'uiautomator', 'cat'] * 2)

    def test_malformed_or_wrong_root_xml_is_not_retried(self):
        for raw in ('<broken', '<unexpected/>'):
            with self.subTest(raw=raw), tempfile.TemporaryDirectory() as directory:
                with self.assertRaises((ET.ParseError, AssertionError)):
                    self.observe(directory, [(0, 'UI hierarchy dumped'), (0, raw)])
                self.assertEqual(len(self.commands), 3)

    def test_retries_and_late_success_cannot_extend_the_existing_deadline(self):
        missing = 'cat: /sdcard/mouse62-update-window.xml: No such file or directory'
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(AssertionError, 'Fresh native hierarchy unavailable'):
                self.observe(directory, [(0, ''), (1, missing)] * 3)
            self.assertEqual(len(self.commands), 9)
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(AssertionError, 'readback deadline exceeded'):
                self.observe(directory, [(0, ''), (0, '<hierarchy/>')], deadline=.3, delay=.1)


if __name__ == '__main__':
    unittest.main()
