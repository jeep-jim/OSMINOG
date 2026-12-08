import ast
import base64
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest import mock
import xml.etree.ElementTree as ET


SOURCE = Path(__file__).with_name('mouse653-android-native.py')
SPEC = importlib.util.spec_from_file_location('mouse653_native_evidence', SOURCE)
NATIVE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(NATIVE)


class NativeEvidenceTests(unittest.TestCase):
    def test_native_and_extractor_require_the_exact_published52_baseline(self):
        # Independently downloaded published52 artifact15453791981, source ca1a.
        expected_sha = '93d7d2a82e2e21d2617bcb2b4de0fbb2cbc23e431c62a3aeffed06c506ae0013'
        extractor = ast.parse(SOURCE.with_name('mouse653-baseline-apk.py').read_text())
        constants = {row.targets[0].id: ast.literal_eval(row.value) for row in extractor.body
                     if isinstance(row, ast.Assign) and isinstance(row.targets[0], ast.Name)}
        self.assertEqual(NATIVE.BASE_APK_SHA, expected_sha)
        self.assertEqual((constants['APK_SHA256'], constants['APK_BYTES']), (expected_sha, 129674))
        self.assertEqual((constants['ARCHIVE_SHA256'], constants['ARCHIVE_BYTES']),
                         ('79f5a0e170e4a10637250a4a8262e9185390efe317081b7e5f61bd3d8e66217f', 104335))
        self.assertEqual(constants['SOURCE'], 'ca1a125da020ae92b96c81f790bcb3e7ab68fca2')
        descriptors = [row.comparators[0] for row in ast.walk(extractor)
                       if isinstance(row, ast.Compare) and isinstance(row.left, ast.Name)
                       and row.left.id == 'info' and len(row.comparators) == 1 and isinstance(row.comparators[0], ast.Dict)]
        self.assertEqual(len(descriptors), 1)
        versions = {ast.literal_eval(key): ast.literal_eval(value)
                    for key, value in zip(descriptors[0].keys, descriptors[0].values)
                    if ast.literal_eval(key) in ('versionCode', 'versionName')}
        self.assertEqual(versions, {'versionCode': 652, 'versionName': '6.0.52'})
        native_tree = ast.parse(SOURCE.read_text())
        guards = {(row.args[0].id, ast.literal_eval(row.args[1])) for row in ast.walk(native_tree)
                  if isinstance(row, ast.Call) and isinstance(row.func, ast.Name)
                  and row.func.id == 'installed_package_identity' and len(row.args) >= 2
                  and isinstance(row.args[0], ast.Name)}
        self.assertEqual(guards, {('installed_baseline', 652), ('baseline_package', 652), ('after_package', 653)})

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

    def test_passive_network_snapshot_uses_existing_peer_response_and_enters_hashed_inventory(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            value = {'schema': 1, 'pid': 71, 'scope': 'owned-emulator-peer-listeners',
                     'servers': [{'kind': 'tcp', 'connections': 0}], 'sockets': [], 'events': []}
            peer = mock.Mock(network_diagnostics=value)
            peer.proc.pid = 71
            receipt = NATIVE.save_peer_network_diagnostics(peer, root, False)
            peer.call.assert_not_called()
            self.assertEqual(receipt, {'file': 'native-peer-network.json', 'peerPid': 71, 'finalStateReadSucceeded': False})
            self.assertEqual(json.loads((root / receipt['file']).read_text()), value)
            (root / 'emulator.log').write_bytes(b'owned emulator log')
            evidence = next(item for item in NATIVE.native_evidence(root) if item['file'] == receipt['file'])
            self.assertEqual(evidence['sha256'], NATIVE.sha(root / receipt['file']))

    def test_network_diagnostic_wrong_process_and_excessive_storage_are_not_persisted(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            original = {'schema': 1, 'pid': 71, 'scope': 'owned-emulator-peer-listeners', 'servers': [], 'sockets': [], 'events': []}
            for changed in ({'pid': 72}, {'scope': 'other'}, {'events': [{}] * 129},
                            {'sockets': [{}] * 33}, {'servers': [{}] * 17}, {'oversize': 'x' * 131072}):
                peer = mock.Mock(network_diagnostics={**original, **changed}); peer.proc.pid = 71
                with self.assertRaises(ValueError):
                    NATIVE.save_peer_network_diagnostics(peer, root, True)
                self.assertFalse((root / 'native-peer-network.json').exists())
                peer.call.assert_not_called()


class NativeHomeOnboardingTests(unittest.TestCase):
    def test_reviewed_pair_link_decodes_html_entities_and_rejects_ambiguity(self):
        value = 'mouse-port://connect?host=10.0.2.2&port=54321&token=' + 'a' * 64
        page = '<a href="' + value.replace('&', '&amp;') + '">Open Mouse Home</a>'
        self.assertEqual(NATIVE.native_pair_link(page), value)
        with self.assertRaisesRegex(ValueError, 'unique'):
            NATIVE.native_pair_link(page + page)
        with self.assertRaisesRegex(ValueError, 'unique'):
            NATIVE.native_pair_link(page.replace('10.0.2.2', '192.168.1.3'))
        with self.assertRaisesRegex(ValueError, 'Ambiguous'):
            NATIVE.native_pair_link(page.replace('href="', 'href="http://example.invalid/" href="', 1))

    def camera_nodes(self, app='Mouse Home', package='com.android.permissioncontroller', enabled=True, resource_package=None):
        resource_package = resource_package or package
        message = ET.Element('node', {'package': package, 'resource-id': resource_package + ':id/permission_message',
                                     'text': 'Allow ' + app + ' to take pictures and record video?',
                                     'visible-to-user': 'true'})
        deny = ET.Element('node', {'package': package, 'resource-id': resource_package + ':id/permission_deny_button',
                                  'class': 'android.widget.Button', 'text': 'Don’t allow',
                                  'enabled': str(enabled).lower(), 'visible-to-user': 'true', 'clickable': 'true'})
        return [message, deny]

    def test_camera_denial_targets_only_actual_controller_and_owned_app(self):
        for package in ('com.android.permissioncontroller', 'com.google.android.permissioncontroller'):
            nodes = self.camera_nodes(package=package)
            self.assertIs(NATIVE.camera_permission_deny(nodes, {'Mouse Home'}), nodes[1])
        # The real source5 API35 snapshot uses the Google controller package
        # with AOSP resource IDs; this is still the same system disclosure.
        nodes = self.camera_nodes(package='com.google.android.permissioncontroller',
                                  resource_package='com.android.permissioncontroller')
        self.assertIs(NATIVE.camera_permission_deny(nodes, {'Mouse Home'}), nodes[1])
        self.assertIsNone(NATIVE.camera_permission_deny(self.camera_nodes(app='Another app'), {'Mouse Home'}))
        self.assertIsNone(NATIVE.camera_permission_deny(self.camera_nodes(package=NATIVE.PACKAGE), {'Mouse Home'}))
        self.assertIsNone(NATIVE.camera_permission_deny(self.camera_nodes(enabled=False), {'Mouse Home'}))
        nodes = self.camera_nodes()
        nodes[1].set('resource-id', 'com.android.permissioncontroller:id/permission_allow_foreground_only_button')
        self.assertIsNone(NATIVE.camera_permission_deny(nodes, {'Mouse Home'}))

    def test_duplicate_camera_disclosures_or_denials_are_not_tapped(self):
        nodes = self.camera_nodes()
        with self.assertRaisesRegex(ValueError, 'Ambiguous'):
            NATIVE.camera_permission_deny(nodes + [nodes[0]], {'Mouse Home'})
        with self.assertRaisesRegex(ValueError, 'Ambiguous'):
            NATIVE.camera_permission_deny(nodes + [nodes[1]], {'Mouse Home'})

    def test_baseline_pair_labels_are_independent_of_home_rename(self):
        with mock.patch.object(NATIVE.ET, 'parse', side_effect=AssertionError('Current labels must not replace old APK labels')):
            self.assertEqual(NATIVE.companion_labels('codes_match', baseline=True), {'Codes match', 'Коды совпадают'})
            self.assertEqual(NATIVE.companion_labels('connect', baseline=True), {'Connect', 'Подключить'})
            with self.assertRaisesRegex(ValueError, 'Unreviewed'):
                NATIVE.companion_labels('scan_qr', baseline=True)

    def test_home_resolver_rejects_ambiguous_or_non_launcher_component(self):
        device = NATIVE.Device('emulator-5554', Path('/owned-unused'))
        device.shell = mock.Mock(return_value='priority=0\ncom.android.launcher3/.Launcher\n')
        self.assertEqual(device.launcher_component(), 'com.android.launcher3/.Launcher')
        for value in ('No activity found', 'black.mouse.port/.MainActivity',
                      'com.android.launcher3/.Launcher\ncom.example.other/.Home'):
            device.shell = mock.Mock(return_value=value)
            with self.assertRaises(ValueError):
                device.launcher_component()

    def test_return_home_is_read_from_resumed_activity_not_unrelated_history(self):
        device = NATIVE.Device('emulator-5554', Path('/owned-unused'))
        device.shell = mock.Mock(return_value='  topResumedActivity=ActivityRecord{abcd u0 com.android.launcher3/com.android.launcher3.Launcher t4}\n')
        observed = device.wait_launcher('com.android.launcher3/.Launcher')
        self.assertEqual(observed['resolvedComponent'], 'com.android.launcher3/.Launcher')
        self.assertEqual(observed['resumed'][0]['component'], 'com.android.launcher3/com.android.launcher3.Launcher')


class NativeReadbackTransitionTests(unittest.TestCase):
    def response(self, request, category=None, xml=b'<hierarchy><node text="owned-current-view"/></hierarchy>'):
        result = 'INSTRUMENTATION_RESULT: mouseReadbackRequest=' + request + '\n'
        if category:
            return result + 'INSTRUMENTATION_RESULT: mouseReadbackErrorCategory=' + category + '\nINSTRUMENTATION_CODE: 0\n'
        return result + 'INSTRUMENTATION_RESULT: mouseReadbackXml=' + base64.b64encode(xml).decode() + '\nINSTRUMENTATION_CODE: -1\n'

    def observer(self, responses, elapsed=1):
        device = NATIVE.Device('emulator-5554', Path('/owned-unused'))
        calls, clock = [], [0.0]
        def shell(*args, **kwargs):
            self.assertEqual(args[:6], ('am', 'instrument', '-w', '-r', '-e', 'request'))
            self.assertEqual(args[7], NATIVE.ORACLE_COMPONENT)
            self.assertRegex(args[6], r'^[a-f0-9]{32}$')
            self.assertGreater(kwargs['timeout'], 0)
            calls.append((args[6], kwargs['timeout']))
            clock[0] += elapsed
            return responses[min(len(calls) - 1, len(responses) - 1)](args[6])
        device.shell = shell
        device.tap = mock.Mock(side_effect=AssertionError('A readback retry must not tap a permission or UI'))
        return device, calls, clock

    def run_dump(self, device, clock, recover=True):
        with mock.patch.object(NATIVE.time, 'monotonic', side_effect=lambda: clock[0]), \
             mock.patch.object(NATIVE.time, 'sleep', side_effect=lambda seconds: clock.__setitem__(0, clock[0] + seconds)):
            return device.dump(recover_transition=recover)

    def test_only_fresh_successful_xml_can_finish_a_bounded_transition_retry(self):
        device, calls, clock = self.observer([
            lambda request: self.response(request, 'idle-timeout'),
            lambda request: self.response(request, 'no-active-window'), self.response])
        nodes = self.run_dump(device, clock)
        self.assertEqual([node.get('text') for node in nodes], ['owned-current-view'])
        self.assertEqual(len(calls), 3)
        self.assertEqual(len({request for request, _ in calls}), 3)
        self.assertTrue(all(0 < timeout <= 18 for _, timeout in calls))
        self.assertLess(clock[0], 18)
        self.assertEqual([event['category'] for event in device.readback_diagnostics], ['idle-timeout', 'no-active-window'])
        self.assertTrue(all(event['retried'] for event in device.readback_diagnostics))
        device.tap.assert_not_called()

    def test_retry_stops_at_three_observations_or_the_overall_deadline(self):
        for elapsed, expected in ((1, 3), (17.9, 1)):
            with self.subTest(elapsed=elapsed):
                device, calls, clock = self.observer([lambda request: self.response(request, 'idle-timeout')], elapsed)
                with self.assertRaises(NATIVE.NativeReadbackFailure):
                    self.run_dump(device, clock)
                self.assertEqual(len(calls), expected)
                self.assertFalse(device.readback_diagnostics[-1]['retried'])
                self.assertLessEqual(clock[0], 18)
                device.tap.assert_not_called()
        device, calls, clock = self.observer([self.response], elapsed=19)
        with self.assertRaisesRegex(ValueError, 'deadline exceeded'):
            self.run_dump(device, clock)
        self.assertEqual(len(calls), 1)

    def test_stale_unknown_malformed_or_contradictory_result_is_never_retried(self):
        bad = [
            lambda request: self.response('not-the-fresh-request', 'idle-timeout'),
            lambda request: self.response(request, 'unknown-private-payload'),
            lambda request: self.response(request, 'observer-failure'),
            lambda request: self.response(request, 'idle-timeout').replace('INSTRUMENTATION_CODE: 0', 'INSTRUMENTATION_CODE: -1'),
            lambda request: self.response(request, 'idle-timeout') + 'INSTRUMENTATION_RESULT: mouseReadbackErrorCategory=no-active-window\n',
            lambda request: self.response(request, 'idle-timeout') + 'INSTRUMENTATION_RESULT: mouseReadbackXml=ZmFrZQ==\n',
            lambda request: self.response(request, xml=b'<not-a-hierarchy/>'),
            lambda request: self.response(request).replace('INSTRUMENTATION_CODE: -1', 'INSTRUMENTATION_CODE: -1\nINSTRUMENTATION_CODE: -1'),
        ]
        for response in bad:
            with self.subTest(response=response):
                device, calls, clock = self.observer([response])
                with self.assertRaises(ValueError) as error:
                    self.run_dump(device, clock)
                self.assertNotIn('unknown-private-payload', str(error.exception))
                self.assertEqual(len(calls), 1)
                self.assertFalse(any(event['retried'] for event in device.readback_diagnostics))
                device.tap.assert_not_called()

    def test_ordinary_readback_does_not_retry_transition_failures(self):
        device, calls, clock = self.observer([lambda request: self.response(request, 'no-active-window')])
        with self.assertRaises(NATIVE.NativeReadbackFailure):
            self.run_dump(device, clock, recover=False)
        self.assertEqual(len(calls), 1)
        self.assertEqual(device.readback_diagnostics, [{'scope': 'readback', 'attempt': 1, 'category': 'no-active-window', 'retried': False}])
        device.tap.assert_not_called()

    def run_disclosure_find(self, device, clock, scope='accessibility-enable-disclosure-transition'):
        with mock.patch.object(NATIVE.time, 'monotonic', side_effect=lambda: clock[0]), \
             mock.patch.object(NATIVE.time, 'sleep', side_effect=lambda seconds: clock.__setitem__(0, clock[0] + seconds)):
            return device.find(lambda node: node.get('resource-id') == 'android:id/accessibility_permission_enable_allow_button'
                               and node.get('package') == 'com.android.settings' and node.get('enabled') == 'true',
                               15, transition_scope=scope)

    def test_enable_disclosure_observes_fresh_allow_after_transient_window_gap_without_another_tap(self):
        xml = b'<hierarchy><node package="com.android.settings" resource-id="android:id/accessibility_permission_enable_allow_button" enabled="true" bounds="[96,834][623,918]"/></hierarchy>'
        device, calls, clock = self.observer([
            lambda request: self.response(request, 'no-active-window'),
            lambda request: self.response(request, 'idle-timeout'),
            lambda request: self.response(request, xml=xml)])
        allow = self.run_disclosure_find(device, clock)
        self.assertEqual(allow.get('bounds'), '[96,834][623,918]')
        self.assertEqual(len(calls), 3)
        self.assertEqual(len({request for request, _ in calls}), 3)
        self.assertTrue(all(0 < timeout <= 15 for _, timeout in calls))
        self.assertLess(clock[0], 15)
        self.assertTrue(all(row['scope'] == 'accessibility-enable-disclosure-transition' and row['retried']
                            for row in device.readback_diagnostics))
        device.tap.assert_not_called()

    def test_disclosure_transition_keeps_three_observation_limit_and_original15s_deadline(self):
        for elapsed, expected in ((1, 3), (14.9, 1)):
            device, calls, clock = self.observer([lambda request: self.response(request, 'no-active-window')], elapsed)
            with self.assertRaises(NATIVE.NativeReadbackFailure):
                self.run_disclosure_find(device, clock)
            self.assertEqual(len(calls), expected)
            self.assertTrue(all(0 < timeout <= 15 for _, timeout in calls))
            self.assertFalse(device.readback_diagnostics[-1]['retried'])
            device.tap.assert_not_called()
        device, calls, clock = self.observer([self.response], elapsed=15.01)
        with self.assertRaisesRegex(ValueError, 'deadline exceeded'):
            self.run_disclosure_find(device, clock)
        self.assertEqual(len(calls), 1)
        device.tap.assert_not_called()

    def test_enable_disclosure_never_retries_unknown_observer_stale_nonce_or_invalid_xml(self):
        for response in [lambda request: self.response(request, 'observer-failure'),
                         lambda request: self.response(request, 'unknown'),
                         lambda request: self.response('stale-nonce', 'no-active-window'),
                         lambda request: self.response(request, xml=b'<broken/>')]:
            device, calls, clock = self.observer([response])
            with self.assertRaises(ValueError):
                self.run_disclosure_find(device, clock)
            self.assertEqual(len(calls), 1)
            self.assertFalse(any(row['retried'] for row in device.readback_diagnostics))
            device.tap.assert_not_called()
        device, calls, clock = self.observer([lambda request: self.response(request, 'no-active-window')])
        with self.assertRaises(NATIVE.NativeReadbackFailure):
            self.run_disclosure_find(device, clock, scope=None)
        self.assertEqual(len(calls), 1, 'Default find still rejects the first failed independent read')
        with self.assertRaisesRegex(ValueError, 'Unreviewed'):
            self.run_disclosure_find(device, clock, scope='another-transition')
        self.assertEqual(len(calls), 1)

    def camera_xml(self, app='Mouse Home'):
        root = ET.Element('hierarchy')
        root.extend(NativeHomeOnboardingTests().camera_nodes(app=app,
            package='com.google.android.permissioncontroller', resource_package='com.android.permissioncontroller'))
        return ET.tostring(root)

    def run_camera_denial(self, device, clock):
        with mock.patch.object(NATIVE.time, 'monotonic', side_effect=lambda: clock[0]), \
             mock.patch.object(NATIVE.time, 'sleep', side_effect=lambda seconds: clock.__setitem__(0, clock[0] + seconds)), \
             mock.patch.object(NATIVE, 'companion_labels', return_value={'Mouse Home'}):
            return device.deny_camera_permission()

    def test_camera_transition_retries_only_fresh_reads_then_rechecks_actual_denial(self):
        xml = self.camera_xml()
        device, calls, clock = self.observer([
            lambda request: self.response(request, 'no-active-window'),
            lambda request: self.response(request, 'idle-timeout'),
            lambda request: self.response(request, xml=xml)])
        device.tap = mock.Mock()
        device.click_app = mock.Mock(side_effect=AssertionError('Scan must not be replayed'))
        # This is a host selection test, not a native Android screenshot.
        device.adb = mock.Mock(return_value=b'host-screenshot-fixture')
        with tempfile.TemporaryDirectory() as folder:
            device.output = Path(folder)
            self.run_camera_denial(device, clock)
            self.assertEqual((device.output / '01-home-camera-permission.xml').read_bytes(), xml)
        self.assertEqual(len(calls), 4)  # two failed reads, current view, fresh consent recheck
        self.assertEqual(len({request for request, _ in calls}), 4)
        self.assertTrue(all(0 < timeout <= 15 for _, timeout in calls))
        self.assertLess(clock[0], 15)
        self.assertTrue(all(event['scope'] == 'camera-permission-transition' and event['retried']
                            for event in device.readback_diagnostics))
        device.click_app.assert_not_called()
        device.tap.assert_called_once()
        self.assertEqual(device.tap.call_args.args[0].get('resource-id'),
                         'com.android.permissioncontroller:id/permission_deny_button')
        device.adb.assert_called_once_with('exec-out', 'screencap', '-p', binary=True)

    def test_camera_recheck_failure_changed_app_or_expired_snapshot_never_taps(self):
        xml = self.camera_xml()
        cases = (
            (lambda request: self.response(request, 'no-active-window'), 0),
            (lambda request: self.response(request, xml=self.camera_xml('Another app')), 0),
            (lambda request: self.response(request, xml=xml), 16),
        )
        for recheck, screenshot_seconds in cases:
            with self.subTest(screenshot_seconds=screenshot_seconds), tempfile.TemporaryDirectory() as folder:
                device, calls, clock = self.observer([
                    lambda request: self.response(request, xml=xml), recheck])
                device.output = Path(folder)
                def screenshot(*args, **kwargs):
                    clock[0] += screenshot_seconds
                    return b'host-screenshot-fixture'
                device.adb = screenshot
                with self.assertRaises(ValueError):
                    self.run_camera_denial(device, clock)
                self.assertEqual(len(calls), 2)
                self.assertFalse(any(event['retried'] for event in device.readback_diagnostics))
                device.tap.assert_not_called()

    def test_camera_transition_keeps_original_deadline_and_three_read_limit(self):
        for elapsed, expected in ((1, 3), (14.9, 1)):
            with self.subTest(elapsed=elapsed):
                device, calls, clock = self.observer([
                    lambda request: self.response(request, 'no-active-window')], elapsed=elapsed)
                with self.assertRaises(NATIVE.NativeReadbackFailure):
                    self.run_camera_denial(device, clock)
                self.assertEqual(len(calls), expected)
                self.assertTrue(all(0 < timeout <= 15 for _, timeout in calls))
                self.assertFalse(device.readback_diagnostics[-1]['retried'])
                device.tap.assert_not_called()

    def pairing_xml(self):
        # Actual Source58/2 run47068444878, failed job144122348488,
        # artifact15700618433: the fresh failure snapshot after null root.
        return SOURCE.with_name('fixtures').joinpath('home58-baseline52-pairing-api35.xml').read_bytes()

    def run_pairing_confirmation(self, device, clock, **options):
        values = dict(baseline=True, transition_scope='pairing-confirmation-transition')
        values.update(options)
        with mock.patch.object(NATIVE.time, 'monotonic', side_effect=lambda: clock[0]), \
             mock.patch.object(NATIVE.time, 'sleep', side_effect=lambda seconds: clock.__setitem__(0, clock[0] + seconds)):
            return device.click_app_dialog('connect_confirm_title', 'connect', **values)

    def test_actual_pairing_disclosure_after_null_root_is_read_again_without_relaunch(self):
        xml = self.pairing_xml()
        device, calls, clock = self.observer([
            lambda request: self.response(request, 'no-active-window'),
            lambda request: self.response(request, xml=xml)])
        device.tap = mock.Mock()
        device.adb = mock.Mock(return_value=b'host-screenshot-fixture')
        device.launch = mock.Mock(side_effect=AssertionError('Deep link must not be replayed'))
        with tempfile.TemporaryDirectory() as folder:
            device.output = Path(folder)
            self.run_pairing_confirmation(device, clock)
            self.assertEqual((device.output / '01-app-connect-disclosure.xml').read_bytes(), xml)
        self.assertEqual(len(calls), 3)  # failed observation, current dialog, unchanged fresh consent recheck
        self.assertEqual(len({nonce for nonce, _ in calls}), 3)
        self.assertTrue(all(0 < timeout <= 15 for _, timeout in calls))
        self.assertEqual(device.readback_diagnostics, [{'scope': 'pairing-confirmation-transition', 'attempt': 1,
                                                       'category': 'no-active-window', 'retried': True}])
        device.launch.assert_not_called()
        device.tap.assert_called_once()
        button = device.tap.call_args.args[0]
        self.assertEqual((button.get('package'), button.get('resource-id'), button.get('text')),
                         ('black.mouse.port', 'android:id/button1', 'CONNECT'))
        device.adb.assert_called_once_with('exec-out', 'screencap', '-p', binary=True)

    def test_pairing_recovery_has_three_read_limit_and_shared15s_deadline(self):
        for elapsed, expected in ((1, 3), (14.9, 1)):
            device, calls, clock = self.observer([lambda request: self.response(request, 'no-active-window')], elapsed)
            with self.subTest(elapsed=elapsed), self.assertRaises(NATIVE.NativeReadbackFailure):
                self.run_pairing_confirmation(device, clock)
            self.assertEqual(len(calls), expected)
            self.assertTrue(all(0 < timeout <= 15 for _, timeout in calls))
            self.assertFalse(device.readback_diagnostics[-1]['retried'])
            device.tap.assert_not_called()
        device, calls, clock = self.observer([lambda request: self.response(request, xml=self.pairing_xml())], 16)
        with self.assertRaisesRegex(ValueError, 'deadline exceeded'):
            self.run_pairing_confirmation(device, clock)
        self.assertEqual(len(calls), 1)
        device.tap.assert_not_called()

    def test_pairing_recovery_rejects_stale_unknown_malformed_or_adb_errors(self):
        bad = [lambda request: self.response('stale-request', 'no-active-window'),
               lambda request: self.response(request, 'observer-failure'),
               lambda request: self.response(request, 'unreviewed-failure'),
               lambda request: self.response(request, xml=b'<hierarchy>'),
               lambda request: self.response(request, 'no-active-window') + 'INSTRUMENTATION_RESULT: mouseReadbackXml=ZmFrZQ==\n']
        for response in bad:
            device, calls, clock = self.observer([response])
            with self.subTest(response=response), self.assertRaises((ValueError, ET.ParseError)):
                self.run_pairing_confirmation(device, clock)
            self.assertEqual(len(calls), 1)
            self.assertFalse(any(row['retried'] for row in device.readback_diagnostics))
            device.tap.assert_not_called()
        device, calls, clock = self.observer([])
        device.shell = mock.Mock(side_effect=ValueError('adb failed: device offline'))
        with self.assertRaisesRegex(ValueError, 'device offline'):
            self.run_pairing_confirmation(device, clock)
        device.shell.assert_called_once()
        device.tap.assert_not_called()

    def test_pairing_final_recheck_remains_unretried_and_refuses_changed_or_late_dialog(self):
        xml = self.pairing_xml()
        cases = [(lambda request: self.response(request, 'no-active-window'), 0),
                 (lambda request: self.response(request, xml=xml.replace(b'Connect to Mouse over Wi-Fi?', b'Different disclosure')), 0),
                 (lambda request: self.response(request, xml=xml), 16)]
        for response, screenshot_seconds in cases:
            device, calls, clock = self.observer([lambda request: self.response(request, xml=xml), response])
            def screenshot(*args, **kwargs):
                clock[0] += screenshot_seconds
                return b'host-screenshot-fixture'
            device.adb = screenshot
            with self.subTest(screenshot_seconds=screenshot_seconds), tempfile.TemporaryDirectory() as folder:
                device.output = Path(folder)
                with self.assertRaises(ValueError):
                    self.run_pairing_confirmation(device, clock)
            self.assertEqual(len(calls), 2)
            self.assertFalse(any(row['retried'] for row in device.readback_diagnostics))
            device.tap.assert_not_called()

    def test_pairing_scope_is_only_opted_into_the_exact_connect_dialog(self):
        device, calls, clock = self.observer([lambda request: self.response(request, 'no-active-window')])
        with self.assertRaises(NATIVE.NativeReadbackFailure):
            self.run_pairing_confirmation(device, clock, transition_scope=None)
        self.assertEqual(len(calls), 1)
        with self.assertRaisesRegex(ValueError, 'Unreviewed'):
            self.run_pairing_confirmation(device, clock, transition_scope='another-transition')
        with self.assertRaisesRegex(ValueError, 'Unreviewed'):
            self.run_pairing_confirmation(device, clock, button='negative')
        self.assertEqual(len(calls), 1)
        device.tap.assert_not_called()
        tree = ast.parse(SOURCE.read_text())
        pair = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'pair')
        calls_in_pair = [node for node in ast.walk(pair) if isinstance(node, ast.Call)]
        launches = [node for node in calls_in_pair if isinstance(node.func, ast.Attribute) and node.func.attr == 'shell']
        self.assertEqual(len(launches), 1, 'The pairing transition must issue the deep-link launch once')
        confirms = [node for node in calls_in_pair if isinstance(node.func, ast.Attribute) and node.func.attr == 'click_app_dialog']
        self.assertEqual(len(confirms), 1)
        self.assertEqual([ast.literal_eval(value.value) for value in confirms[0].keywords if value.arg == 'transition_scope'],
                         ['pairing-confirmation-transition'])


class NativeProtectedInputNoEffectTests(unittest.TestCase):
    expected = {'ordinary': 'Дом Мауса53 Привет ', 'password': ''}

    def fields(self, focused='ordinary'):
        nodes = []
        for role, description in (('ordinary', 'native-text-target'), ('password', 'native-password-target')):
            nodes.append(ET.Element('node', {'package': NATIVE.FIXTURE, 'content-desc': description,
                'class': 'android.widget.EditText', 'editable': 'true', 'enabled': 'true', 'visible-to-user': 'true',
                'password': str(role == 'password').lower(), 'focused': str(role == focused).lower(),
                'showing-hint-text': str(role == 'password').lower(),
                'text': 'Owned password fixture' if role == 'password' else self.expected['ordinary']}))
        return nodes

    def test_exact_owned_editable_fields_and_empty_password_hint_are_required(self):
        state = NATIVE.fixture_text_state(self.fields('password'), self.expected, focused='password')
        self.assertEqual(state, {'ordinary': {'value': self.expected['ordinary'], 'focused': False},
                                 'password': {'value': '', 'focused': True}})
        for key, value in (('package', 'com.example.other'), ('password', 'true'),
                           ('visible-to-user', 'false'), ('class', 'android.widget.TextView'),
                           ('showing-hint-text', 'unknown')):
            nodes = self.fields()
            nodes[0].set(key, value)
            with self.subTest(key=key), self.assertRaises(ValueError):
                NATIVE.fixture_text_state(nodes, self.expected)
        nodes = self.fields()
        with self.assertRaisesRegex(ValueError, 'ambiguous'):
            NATIVE.fixture_text_state(nodes + [nodes[0]], self.expected)
        with self.assertRaisesRegex(ValueError, 'focus did not settle'):
            NATIVE.fixture_text_state(self.fields(), self.expected, focused='password')

    def test_source3_false_refusal_mutation_is_rejected_before_and_after_focus_restore(self):
        # Independently audited source3 run46588647557 snapshots19→20: a
        # secure-field reply still appended this payload to the ordinary field.
        for focused in ('password', 'ordinary'):
            nodes = self.fields(focused)
            nodes[0].set('text', self.expected['ordinary'] + 'owned-secret-must-not-enter')
            with self.subTest(focused=focused), self.assertRaisesRegex(ValueError, 'changed the ordinary'):
                NATIVE.fixture_text_state(nodes, self.expected, focused=focused)
        nodes = self.fields('password')
        nodes[1].set('showing-hint-text', 'false')
        nodes[1].set('text', '••••')
        with self.assertRaisesRegex(ValueError, 'changed the password'):
            NATIVE.fixture_text_state(nodes, self.expected)

    def test_real_refusal_reply_is_recorded_but_does_not_prove_no_effect(self):
        reply = {'type': 'input-result', 'id': 'a' * 32, 'ok': False, 'reason': 'secure-field'}
        peer, records = mock.Mock(), []
        peer.call.return_value = reply
        command = {'kind': 'text', 'text': 'owned-secret-must-not-enter'}
        entry = NATIVE.result_refused(peer, command, 'native-password-transition-text-denial',
                                     'immediate-password-focus-transition', '20-before.xml', records)
        self.assertIs(records[0], entry)
        self.assertEqual(entry['command'], {'kind': 'text', 'textUtf8Bytes': 27})
        self.assertEqual(entry['reply'], reply)
        peer.call.assert_called_once_with('input', command=command)
        nodes = self.fields()
        nodes[0].set('text', self.expected['ordinary'] + command['text'])
        with self.assertRaisesRegex(ValueError, 'changed the ordinary'):
            NATIVE.fixture_text_state(nodes, self.expected)

    def test_other_or_malformed_ack_cannot_be_classified_as_protected_refusal(self):
        valid = {'type': 'input-result', 'id': 'a' * 32, 'ok': False, 'reason': 'secure-field'}
        for override in ({'ok': True}, {'reason': 'unsupported'}, {'id': 'stale'}, {'type': 'other'}):
            peer, records = mock.Mock(), []
            peer.call.return_value = {**valid, **override}
            with self.subTest(override=override), self.assertRaisesRegex(ValueError, 'not refused'):
                NATIVE.result_refused(peer, {'kind': 'gesture'}, 'native-protected-gesture-denial',
                                      'protected-gesture', '20-before.xml', records)
            self.assertEqual(len(records), 1)
            self.assertEqual(records[0]['reply'], peer.call.return_value)
            self.assertEqual(peer.call.call_count, 1)


class NativeLifecycleDiagnosticsTests(unittest.TestCase):
    def test_optional_pid_observation_cannot_change_acceptance(self):
        device = NATIVE.Device('emulator-5554', Path('/owned-unused'))
        for error in (ValueError('process not running'), OSError('adb unavailable'), NATIVE.subprocess.TimeoutExpired('pidof', 10)):
            device.shell = mock.Mock(side_effect=error)
            self.assertIsNone(device.remember_session_pid())
        self.assertEqual(device.session_pids, [])
        with tempfile.TemporaryDirectory() as folder:
            device.output = Path(folder)
            calls = []
            def shell(*args, **kwargs):
                calls.append(args)
                if args[0] == 'pidof':
                    raise ValueError('process not running')
                return ''
            device.shell = shell
            result = device.session_diagnostics()
            self.assertEqual(result['sessionLogScope'], 'owned-pid-unavailable')
            self.assertEqual(result['sessions'], [])
            self.assertFalse(any(args[0] == 'logcat' for args in calls))
            device.session_pids = [4123]
            calls.clear()
            result = device.session_diagnostics()
            self.assertEqual(result['sessionLogScope'], 'owned-process-ids')
            self.assertEqual([args for args in calls if args[0] == 'logcat'],
                             [('logcat', '-d', '-t', '200', '-v', 'raw', '--pid=4123', '-s', 'MousePortSession:W', '*:S')])

    def test_peer_history_strips_invitations_sas_payloads_and_arbitrary_errors(self):
        secret = 'mouse-port://connect?host=10.0.2.2&token=' + 'a' * 64
        value = {'status': 'error', 'qrPayload': secret, 'sas': '123456', 'message': secret,
                 'companion': {'status': 'ready', 'sas': '123456', 'peerDeviceId': 'b' * 32},
                 'control': {'available': True, 'enabled': False, 'locked': True, 'text': secret},
                 'screen': {'state': 'locked', 'needsPermission': False, 'payload': secret},
                 'frame': {'width': 720, 'height': 1080, 'data': secret}, 'frames': 17}
        result = NATIVE.peer_diagnostic_state(value)
        encoded = json.dumps(result)
        self.assertNotIn(secret, encoded)
        self.assertNotIn('123456', encoded)
        self.assertNotIn('peerDeviceId', encoded)
        self.assertEqual(result['failureCode'], 'unclassified')
        self.assertEqual(result['control'], {'available': True, 'enabled': False, 'locked': True})
        self.assertEqual(result['screen'], {'state': 'locked', 'needsPermission': False})
        self.assertEqual(result['frame'], {'width': 720, 'height': 1080})
        self.assertEqual(NATIVE.peer_diagnostic_state({'status': {}, 'frames': True}), {'status': 'unknown'})
        result = NATIVE.peer_diagnostic_state({'status': 'error', 'message': 'Видеопоток телефона прерван. Подключите телефон снова.'})
        self.assertEqual(result, {'status': 'error', 'failureCode': 'video-rejected'})
        peer = NATIVE.Peer.__new__(NATIVE.Peer)
        peer.state_history, peer.last_diagnostic_state, peer.started = [], None, 0
        with mock.patch.object(NATIVE.time, 'monotonic', return_value=1):
            for count in range(300):
                peer.remember_state({**value, 'frames': count})
            peer.remember_state({**value, 'frames': 299})
        self.assertEqual(len(peer.state_history), 128)
        self.assertEqual(peer.state_history[0]['state']['frames'], 172)
        self.assertEqual(peer.state_history[-1]['state']['frames'], 299)
        self.assertNotIn(secret, json.dumps(peer.state_history))

    def test_session_log_accepts_only_fixed_metadata_and_own_locations(self):
        valid = 'stage=encrypted-receive reason=READ_EXCEPTION exception=java.lang.IllegalArgumentException at=black.mouse.port.PortService$Session#receive:266 at=black.mouse.port.Wire#need:18'
        secret = 'mouse-port://connect?token=' + 'c' * 64
        lines = [valid, valid + ' message=' + secret,
                 valid.replace('stage=encrypted-receive', 'stage=unknown-payload'),
                 valid.replace('reason=READ_EXCEPTION', 'reason=UNKNOWN'),
                 valid.replace('black.mouse.port.Wire', 'com.example.PrivateValue'), secret]
        result = NATIVE.session_diagnostic_records('\n'.join(lines))
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]['stage'], 'encrypted-receive')
        self.assertEqual(result[0]['reason'], 'READ_EXCEPTION')
        self.assertEqual(result[0]['ownLocations'], ['black.mouse.port.PortService$Session#receive:266', 'black.mouse.port.Wire#need:18'])
        self.assertNotIn(secret, json.dumps(result))
        self.assertEqual(len(NATIVE.session_diagnostic_records('\n'.join([valid] * 300))), 200)

    def test_exit_info_keeps_scoped_numeric_reason_and_local_timestamp_only(self):
        secret = 'mouse-port://connect?token=' + 'd' * 64
        record = ('  ApplicationExitInfo #0:\n'
                  '    timestamp=2026-11-30 20:08:38.123 pid=4123 realUid=10211 packageUid=10211 definingUid=-1 user=0\n'
                  '    process=black.mouse.port reason=4 (APP CRASH(EXCEPTION)) subreason=0 (UNKNOWN) status=1\n'
                  '    importance=100 pss=20MB rss=30MB description=' + secret + ' state=empty trace=/private/trace\n')
        result = NATIVE.process_exit_records(record + record.replace('process=black.mouse.port ', 'process=com.example.other '))
        self.assertEqual(result, [{'timestampDeviceLocal': '2026-11-30 20:08:38.123', 'pid': 4123,
                                   'process': 'black.mouse.port', 'reason': 4, 'subreason': 0, 'status': 1}])
        self.assertNotIn(secret, json.dumps(result))
        self.assertNotIn('trace', json.dumps(result))
        self.assertEqual(len(NATIVE.process_exit_records(record * 40)), 32)
        self.assertEqual(NATIVE.process_exit_records(record.replace('process=black.mouse.port ', 'process=black.mouse.port:other ')), [])


class NativeAccessibilityNavigationTests(unittest.TestCase):
    label = 'MousePort — control from your Mac'

    def listing(self, top=382, label=None, package='com.android.settings', duplicate=False):
        row = f'<node package="{package}" class="android.widget.LinearLayout" clickable="true" enabled="true" visible-to-user="true" bounds="[0,{top}][720,{top+118}]"><node package="{package}" class="android.widget.RelativeLayout"><node package="{package}" resource-id="android:id/title" text="{label or self.label}" enabled="true" visible-to-user="true" clickable="false" bounds="[108,{top+24}][586,{top+65}]"/></node></node>'
        root = ET.fromstring(f'<hierarchy><node package="{package}" resource-id="com.android.settings:id/recycler_view">{row + row if duplicate else row}</node></hierarchy>')
        return list(root.iter('node'))

    def details(self, label=None, main=True, checked=True):
        heading = f'<node package="com.android.settings" resource-id="com.android.settings:id/collapsing_toolbar" content-desc="{label or self.label}" enabled="true" visible-to-user="true"/>'
        shortcut = '<node package="com.android.settings" resource-id="com.android.settings:id/switchWidget" class="android.widget.Switch" enabled="true" visible-to-user="true" checked="false" bounds="[618,681][696,753]"/>'
        switch = f'<node package="com.android.settings" resource-id="com.android.settings:id/main_switch_bar" enabled="true" visible-to-user="true"><node package="com.android.settings" resource-id="android:id/switch_widget" class="android.widget.Switch" enabled="true" visible-to-user="true" checked="{str(checked).lower()}" bounds="[588,430][666,502]"/></node>'
        root = ET.fromstring(f'<hierarchy>{heading}{shortcut}{switch if main else ""}</hierarchy>')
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

    def test_shortcut_only_or_foreign_heading_cannot_supply_grant_switch(self):
        self.assertIsNone(NATIVE.accessibility_service_page_switch(self.details(main=False), {self.label}))
        self.assertIsNone(NATIVE.accessibility_service_page_switch(self.details(label='Another service'), {self.label}))
        nodes = self.details()
        switch = NATIVE.accessibility_service_page_switch(nodes, {self.label})
        self.assertEqual(switch.get('resource-id'), 'android:id/switch_widget')
        self.assertEqual(switch.get('checked'), 'true')
        bar = next(node for node in nodes if node.get('resource-id') == 'com.android.settings:id/main_switch_bar')
        with self.assertRaisesRegex(ValueError, 'Ambiguous'):
            NATIVE.accessibility_service_page_switch(nodes + [bar], {self.label})

    def test_resumed_service_page_revokes_main_switch_with_confirmation_and_readback(self):
        device = NATIVE.Device('emulator-5554', Path('/owned-unused'))
        state, taps, snapshots, commands = ['details'], [], [], []
        def shell(*args, **kwargs):
            commands.append(args)
            if args == ('settings', 'get', 'secure', 'enabled_accessibility_services'):
                return 'null' if state[0] == 'revoked' else NATIVE.COMPONENT
            return ''
        def dump(label=None, recover_transition=False):
            if label:
                snapshots.append(label)
            if state[0] == 'confirmation':
                return [ET.fromstring('<node package="com.android.settings" resource-id="android:id/button1" enabled="true" text="Stop" bounds="[500,700][680,780]"/>')]
            return self.details(checked=state[0] != 'revoked')
        def tap(node):
            resource = node.get('resource-id')
            taps.append(resource)
            if state[0] == 'details' and resource == 'android:id/switch_widget':
                state[0] = 'confirmation'
            elif state[0] == 'confirmation' and resource == 'android:id/button1':
                state[0] = 'revoked'
            else:
                self.fail('Unexpected native setup tap: ' + str(resource))
        device.shell, device.dump, device.tap = shell, dump, tap
        with mock.patch.object(NATIVE, 'companion_labels', return_value={self.label}):
            device.accessibility(False)
        self.assertEqual(taps, ['android:id/switch_widget', 'android:id/button1'])
        self.assertEqual(snapshots, ['accessibility-stop-disclosure', 'accessibility-revoked'])
        self.assertEqual(device.accessibility_navigation[0]['navigationTaps'], 0)
        self.assertIn(('am', 'start', '-W', '-a', 'android.settings.ACCESSIBILITY_SETTINGS'), commands)
        self.assertIn(('settings', 'get', 'secure', 'enabled_accessibility_services'), commands)
        self.assertFalse(any(command[:2] == ('input', 'swipe') for command in commands))

    def test_resumed_revoked_page_regrants_without_blind_navigation_swipe(self):
        # run46585710570 reached a real regrant disclosure accidentally when
        # the initial scroll gesture started over the visible main grant bar.
        # Re-entering the reviewed service page must first read that page,
        # then tap only its main switch and actual OS Allow disclosure.
        device = NATIVE.Device('emulator-5554', Path('/owned-unused'))
        state, taps, snapshots, commands, observations = ['revoked'], [], [], [], []
        allow = ET.fromstring('<node package="com.android.settings" resource-id="android:id/accessibility_permission_enable_allow_button" class="android.widget.Button" enabled="true" visible-to-user="true" clickable="true" text="Allow" bounds="[96,834][623,918]"/>')
        def shell(*args, **kwargs):
            commands.append(args)
            if args[:2] == ('input', 'swipe'):
                self.fail('Blind swipe could toggle the resumed service grant')
            if args == ('settings', 'get', 'secure', 'enabled_accessibility_services'):
                return NATIVE.COMPONENT if state[0] == 'granted' else 'null'
            return ''
        def dump(label=None, recover_transition=False, **options):
            observations.append({'state': state[0], 'recover': recover_transition, **options})
            if label:
                snapshots.append(label)
            return [allow] if state[0] == 'confirmation' else self.details(checked=state[0] == 'granted')
        def tap(node):
            resource = node.get('resource-id')
            taps.append(resource)
            if state[0] == 'revoked' and resource == 'android:id/switch_widget':
                state[0] = 'confirmation'
            elif state[0] == 'confirmation' and node is allow:
                state[0] = 'granted'
            else:
                self.fail('Unexpected native regrant tap: ' + str(resource))
        device.shell, device.dump, device.tap = shell, dump, tap
        with mock.patch.object(NATIVE, 'companion_labels', return_value={self.label}):
            device.accessibility(True)
        self.assertEqual(taps, ['android:id/switch_widget', 'android:id/accessibility_permission_enable_allow_button'])
        self.assertEqual(snapshots, ['accessibility-allow-disclosure', 'accessibility-granted'])
        enable_reads = [row for row in observations if row.get('transition_scope') == 'accessibility-enable-disclosure-transition']
        self.assertEqual(len(enable_reads), 1)
        self.assertEqual(enable_reads[0]['state'], 'confirmation')
        self.assertTrue(enable_reads[0]['recover'])
        self.assertIn('deadline', enable_reads[0])
        self.assertEqual(device.accessibility_navigation[0]['navigationTaps'], 0)
        self.assertIn(('settings', 'get', 'secure', 'enabled_accessibility_services'), commands)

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
