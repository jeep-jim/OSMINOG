import ast
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest import mock
import xml.etree.ElementTree as ET


SOURCE = Path(__file__).with_name('mouse652-android-native.py')
SPEC = importlib.util.spec_from_file_location('mouse652_native_evidence', SOURCE)
NATIVE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(NATIVE)


class NativeEvidenceTests(unittest.TestCase):
    def test_native_and_extractor_require_the_exact_published51_baseline(self):
        # Independently downloaded published51 artifact15449647455, source f565.
        expected_sha = 'c1c6029e1e95b0fdc7929b348e9b897f6fb00167bfd6e01b88a83282d6f541d9'
        extractor = ast.parse(SOURCE.with_name('mouse652-baseline-apk.py').read_text())
        constants = {row.targets[0].id: ast.literal_eval(row.value) for row in extractor.body
                     if isinstance(row, ast.Assign) and isinstance(row.targets[0], ast.Name)}
        self.assertEqual(NATIVE.BASE_APK_SHA, expected_sha)
        self.assertEqual((constants['APK_SHA256'], constants['APK_BYTES']), (expected_sha, 129674))
        self.assertEqual((constants['ARCHIVE_SHA256'], constants['ARCHIVE_BYTES']),
                         ('91ec87fdb3d5401759e5b2d8e0756fc0ac8bf31bbc5363bf0c17993d79a2f84f', 104337))
        self.assertEqual(constants['SOURCE'], 'f5654127b6e4da2e790de7f358cd66aafa052cd5')
        descriptors = [row.comparators[0] for row in ast.walk(extractor)
                       if isinstance(row, ast.Compare) and isinstance(row.left, ast.Name)
                       and row.left.id == 'info' and len(row.comparators) == 1 and isinstance(row.comparators[0], ast.Dict)]
        self.assertEqual(len(descriptors), 1)
        versions = {ast.literal_eval(key): ast.literal_eval(value)
                    for key, value in zip(descriptors[0].keys, descriptors[0].values)
                    if ast.literal_eval(key) in ('versionCode', 'versionName')}
        self.assertEqual(versions, {'versionCode': 651, 'versionName': '6.0.51'})
        native_tree = ast.parse(SOURCE.read_text())
        guards = {(row.args[0].id, ast.literal_eval(row.args[1])) for row in ast.walk(native_tree)
                  if isinstance(row, ast.Call) and isinstance(row.func, ast.Name)
                  and row.func.id == 'installed_package_identity' and len(row.args) >= 2
                  and isinstance(row.args[0], ast.Name)}
        self.assertEqual(guards, {('installed_baseline', 651), ('baseline_package', 651), ('after_package', 652)})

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
        def dump(label=None):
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
