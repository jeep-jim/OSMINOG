"""Version58 build/refusal contracts; synthetic inputs never prove native success."""
import importlib.util
import copy
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import struct
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import xml.etree.ElementTree as ET
import zlib

ROOT = Path(__file__).resolve().parents[1]


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def synthetic_port58_ui():
    rows = [
        dict(name='port58-wireless-default-and-distinct-system-pairing-QR', usbBackupVisible=True, appInstallQRNotUsed=True, noWindowCapture=True),
        dict(name='port58-usb-authorization-and-live-controlled-window', ownedH264Painted=True, explicitDeviceSelection=True, nativeUSBVerified=False),
        dict(name='port58-independent-permissions-before-first-frame', captureIdAbsent=True, reasons=['accessibility', 'phone-consent', 'screen-permission'], noInputOrPermissionGrant=True),
        dict(name='port58-blocked-app-retains-both-direct-backups', routes=['app', 'usb', 'wifi', 'app'], noPermissionBypass=True),
        dict(name='port58-Mouse-brand-responsive-routes-and-idle-stability', layouts=[dict(lang=lang, theme=theme, width=width, height=height, route=route)
             for lang, theme, width, height in [('ru', 'light', 1440, 960), ('en', 'dark', 900, 760), ('ru', 'dark', 460, 820)] for route in ('wifi', 'usb', 'app')], noHorizontalOverflow=True, noIdleDiscovery=True),
        dict(name='port58-private-boundary-closes-all-connection-routes'),
        dict(name='port58-Windows-connection-behavior-retained', newDirectChooser=False, noADBDiscovery=True),
    ]
    return {'pass': True, 'mode': 'port58', 'sandbox': True, 'physicalPhoneVerified': False,
        'nativeUSBVerified': False, 'macOSTCCVerified': False, 'pageErrors': [],
        'reports': [{'pass': True, **row} for row in rows],
        'hashes': {name: hashlib.sha256((ROOT / 'desktop/mouse' / name).read_bytes()).hexdigest() for name in ('port-ui.js', 'port-android.js', 'port.css')}}


def synthetic_port_setup(directory):
    package = 'black.mouse.home.debug'
    component = package + '/black.mouse.home.port.PortAccessibility'
    def tree(name, attributes):
        root = ET.Element('hierarchy')
        ET.SubElement(root, 'node', attributes)
        (directory / (name + '.xml')).write_bytes(ET.tostring(root))
    for name, paired in (('port-setup-before-capture', True), ('port-setup-screen-cancelled', True), ('port-setup-diagnostics', False)):
        value = dict(schema='mouse-home58-port-setup/v1', fixture=True, physicalPhoneVerified=False,
            versionCode=658, sdk=35, package=package, component=component, serviceInstalled=True,
            serviceEnabled=False, serviceConnected=False, paired=paired, screenStarted=False, screenReady=False,
            screenPermissionPending=False, inputConsent=False, inputReady=False,
            screenStage='PERMISSION_REQUIRED' if paired else 'DISCONNECTED', controlStage='SERVICE_REQUIRED' if paired else 'DISCONNECTED',
            screenActionEnabled=paired, screenActionVisible=paired, controlActionVisible=paired)
        if paired:
            value['receivedEncryptedControlState'] = dict(type='control-state', available=False, consent=False, enabled=False, locked=False, screenReady=False, needsScreenPermission=False, keepAwake=False)
            attrs = {'package': package, 'resource-id': package + ':id/port_primary_action', 'bounds': '[10,20][300,80]', 'enabled': 'true', 'clickable': 'true'}
        else:
            attrs = {'package': package, 'resource-id': package + ':id/port_diagnostic_details', 'text': 'Mouse 6.0.58 ' + component}
        (directory / (name + '.json')).write_text(json.dumps(value))
        tree(name, attrs)
    tree('port-setup-system-screen-prompt', {'package': 'com.android.systemui', 'text': 'Synthetic permission dialog'})
    tree('port-mouse-launcher', {'package': 'com.android.launcher3', 'text': 'Mouse', 'bounds': '[20,20][200,150]'})
    launcher = dict(schema='mouse-home58-port-launcher/v1', fixture=True, physicalPhoneVerified=False, versionCode=658,
        package=package, applicationLabel='Mouse', launcherPackage='com.android.launcher3', iconBounds=[20, 20, 200, 150], screenWidth=480, screenHeight=800, launchedPackage=package)
    (directory / 'port-mouse-launcher.json').write_text(json.dumps(launcher))
    def chunk(name, body):
        return struct.pack('>I', len(body)) + name + body + struct.pack('>I', zlib.crc32(name + body))
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 480, 800, 8, 2, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress((b'\x00' + b'\x80\x80\x80' * 480) * 800)) + chunk(b'IEND', b'')
    for name in ('port-mouse-launcher', 'port-setup-system-screen-prompt'):
        (directory / (name + '.png')).write_bytes(png)
    return package


class Mouse58Contracts(unittest.TestCase):
    def test_mac56_baseline_matches_the_reviewed_public_delivery_bytes(self):
        helper = load('mouse658-upgrade.py')
        public = json.loads((ROOT / 'docs/desktop/evidence/mouse656-macos-public-downloads.json').read_text())
        row = helper.BASELINE_CASES['darwin']['6.0.56']
        installer = public['websiteInstallers']['macos']
        self.assertEqual(row['size'], installer['size'])
        self.assertEqual(row['sha256'], installer['sha256'])
        self.assertEqual(row['source'], '8d8c0421ff6ca612912556c731fb9bf75b5d973b')
        self.assertEqual(helper.UPDATER_BLOB, '91ab363f926774825caf8055b2d3d81bf0d51264')
        self.assertEqual(helper.baseline_url(row), 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.56-arm64/Mouse-Browser-6.0.56-mac-arm64.dmg')

    def test_mac58_retains52_and55_and_adds56_without_allowing_other_platforms(self):
        helper = load('mouse658-upgrade.py')
        self.assertEqual(set(helper.BASELINE_CASES), {'darwin'})
        self.assertEqual(set(helper.BASELINE_CASES['darwin']), {'6.0.52', '6.0.55', '6.0.56'})
        with patch.object(helper.sys, 'platform', 'darwin'):
            self.assertEqual(helper.configure_baseline(), helper.BASELINE_CASES['darwin']['6.0.56'])
            for version in ('6.0.52', '6.0.55', '6.0.56'):
                self.assertEqual(helper.configure_baseline(version), helper.BASELINE_CASES['darwin'][version])
            for version in ('6.0.46', '6.0.57', '6.0.58'):
                with self.assertRaisesRegex(RuntimeError, 'Unreviewed'):
                    helper.configure_baseline(version)
        for platform in ('win32', 'linux'):
            with patch.object(helper.sys, 'platform', platform), self.assertRaisesRegex(RuntimeError, 'native macOS'):
                helper.configure_baseline()

    def test_native_entry_rejects_windows_or_linux_before_any_install(self):
        helper = load('mouse658-native.py')
        self.assertEqual(helper.TARGETS, {'darwin': ('arm64', 'Mouse-Browser-6.0.58-mac-arm64.dmg')})
        for platform in ('win32', 'linux'):
            with patch.object(helper.sys, 'platform', platform), patch.dict(os.environ, {'CI': 'true'}):
                with self.assertRaisesRegex(ValueError, 'macOS arm64'):
                    helper.run(None)

    def test_native_summary_cannot_claim_a_windows58_candidate(self):
        helper = load('mouse658-native.py')
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'summary.json').write_text(json.dumps({'schema': 1, 'version': '6.0.58', 'platform': 'win32', 'status': 'PASS'}))
            with self.assertRaisesRegex(ValueError, 'unsupported'):
                helper.verify(root, root / 'absent.exe', ROOT, 'a' * 40, '1', '1')

    def test_both_actual_updater_and_profile_paths_require52_55_56(self):
        native = (ROOT / 'tools/mouse658-native.py').read_text()
        expected = "[('upgrades/mac52', '6.0.52'), ('upgrades/mac55', '6.0.55'), ('upgrades/mac56', '6.0.56')]"
        self.assertEqual(native.count(expected), 2)
        self.assertIn("for previous in ('6.0.52', '6.0.55', '6.0.56'):", native)
        self.assertIn("for kind in ('update-button', 'upgrade'):", native)

    def test_actual_updater_cli_accepts56_and_refuses_non_mac_before_installation(self):
        helper = load('mouse658-update-button.py')
        for version in ('6.0.52', '6.0.55', '6.0.56'):
            self.assertEqual(helper.parse_arguments(['owned.dmg', '--from-version', version]).from_version, version)
        for version in ('6.0.46', '6.0.57', '6.0.58'):
            with patch.object(helper.sys, 'stderr'), self.assertRaises(SystemExit):
                helper.parse_arguments(['owned.dmg', '--from-version', version])
        for platform in ('win32', 'linux'):
            with patch.object(helper.sys, 'platform', platform), self.assertRaisesRegex(RuntimeError, 'native macOS'):
                helper.main([])

    def test_version58_fingerprints_include_the_selected_build_and_native_producers(self):
        helper = load('mouse658-native.py')
        hashes = helper.fingerprints(ROOT)
        for name in ('desktop/mouse658-build.cjs', 'desktop/mouse-main.cjs',
                     'desktop/mouse-port.cjs', 'desktop/mouse-port-lan.cjs', 'desktop/mouse-port-connect-page.cjs', 'desktop/mouse-native-menu.mm',
                     'desktop/mouse-658-welcome-smoke.cjs', 'desktop/mouse-658-flash-smoke.cjs',
                     'desktop/mouse-658-account-smoke.cjs', 'tools/mouse658-native.py',
                     'tools/mouse658-upgrade.py', 'tools/mouse658-update-button.cjs'):
            self.assertRegex(hashes[name], r'^[a-f0-9]{64}$')

    def test_original56_and_new58_welcome_drivers_get_separate_versioned_fixtures(self):
        helper = load('mouse658-fixture.py')
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            profile = root / 'owned-profile'
            env = {'CI': 'true', 'RUNNER_TEMP': str(root)}
            helper.prepare_welcome(profile, env)
            for code in (656, 658):
                self.assertEqual(env['MOUSE_' + str(code) + '_NATIVE_WELCOME'], '1')
                value = json.loads((profile / ('mouse-' + str(code) + '-native-welcome.json')).read_text())
                self.assertEqual(value, {'schema': 1, 'fixtureOnly': True, 'version': '6.0.' + str(code - 600), 'profileBase': str(profile.resolve())})
            self.assertFalse((profile / 'mouse-account/onboarding.json').exists())
            helper.prepare_welcome(profile, env)
            (profile / 'mouse-656-native-welcome.json').write_text('{}')
            with self.assertRaisesRegex(ValueError, 'sentinel differs'):
                helper.prepare_welcome(profile, env)

    def test_welcome_fixture_cannot_touch_a_non_ci_or_external_profile(self):
        helper = load('mouse658-fixture.py')
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for env in ({'CI': 'false', 'RUNNER_TEMP': str(root)}, {'CI': 'true', 'RUNNER_TEMP': str(root / 'other')}):
                with self.assertRaises(ValueError):
                    helper.prepare_welcome(root / 'profile', env)
            self.assertFalse((root / 'profile').exists())

    def test_apk_requires_mouse_brand_release658_and_unchanged_package(self):
        helper = load('mouse658-package.py')
        report = "\n".join(["package: name='black.mouse.home' versionCode='658' versionName='6.0.58'", "sdkVersion:'26'", "targetSdkVersion:'35'", "application-label:'Mouse'", "launchable-activity: name='black.mouse.home.MainActivity'"])
        helper.validate_badging(report)
        helper.validate_badging(report.replace("sdkVersion:", "minSdkVersion:"))
        for changed in (report.replace("'658'", "'657'"), report.replace("'658'", "'659'"),
                        report.replace('6.0.58', '6.0.59'), report.replace('black.mouse.home\'', 'black.mouse.home.debug\''),
                        report.replace("application-label:'Mouse'", "application-label:'Дом Мауса'"),
                        report + "\napplication-debuggable", report + "\napplication-label:'Mouse'"):
            with self.subTest(changed=changed), self.assertRaises(AssertionError):
                helper.validate_badging(changed)

    def test_apk_keeps_all_three_real_gecko_abis(self):
        helper = load('mouse658-package.py')
        names = ['lib/' + abi + '/libxul.so' for abi in ('arm64-v8a', 'armeabi-v7a', 'x86_64')]
        report = "native-code: 'arm64-v8a' 'armeabi-v7a' 'x86_64'"
        self.assertEqual(helper.validate_native_abis(names, report), ['arm64-v8a', 'armeabi-v7a', 'x86_64'])
        with self.assertRaises(AssertionError):
            helper.validate_native_abis(names[:-1], report)

    def test_release658_and_fixture659_cannot_be_confused(self):
        gradle = (ROOT / 'desktop/home-android/app/build.gradle').read_text()
        self.assertIn("updaterFixture != '659'", gradle)
        self.assertIn("gradle.startParameter.taskNames != [':app:assembleDebug']", gradle)
        self.assertIn('versionCode(updaterFixture == null ? 658 : 659)', gradle)
        self.assertIn("versionName(updaterFixture == null ? '6.0.58' : '6.0.59')", gradle)
        self.assertIn('signingConfig null', gradle)
        updater = (ROOT / 'tools/home58-updater-native.py').read_text()
        self.assertIn("'fromCode': 658, 'toCode': 659", updater)
        self.assertIn('files/updater58-preservation/sentinel.txt', updater)

    def test_new_workflows_only_target_the_owned_branch_and_requested_platforms(self):
        expected = {'mouse-macos-port58.yml': {'public-readiness', 'port-ui', 'port-android', 'port-android-native', 'mouse-arm64'},
                    'mouse-android-home58.yml': {'build', 'native'}}
        for name, jobs in expected.items():
            text = (ROOT / '.github/workflows' / name).read_text()
            self.assertIn('mouse/port58-android-mac', text)
            self.assertEqual(set(re.findall(r'^  ([a-z][a-z0-9-]*):\s*$', text.split('jobs:\n', 1)[1], re.M)), jobs)
            self.assertNotRegex(text, r'runs-on:\s*(?:windows|macos-[^\n]+x64)')
            self.assertNotIn('--publish always', text)
        mac = (ROOT / '.github/workflows/mouse-macos-port58.yml').read_text()
        self.assertIn('electron-builder --config mouse658-build.cjs --mac dmg zip --arm64 --publish never', mac)
        self.assertIn("current.get('path') == '.github/workflows/mouse-macos-port58.yml'", mac)
        self.assertIn("job.get('head_sha') == source", mac)
        self.assertIn('mouse658-native.py', mac)
        self.assertIn('mouse658-bind.py', mac)

    def test_mac_workflow_uses_the_actual_strict_unit_selector_and_separate_build_test(self):
        workflow = (ROOT / '.github/workflows/mouse-macos-port58.yml').read_text()
        self.assertRegex(workflow, r'(?m)^\s+node --test mouse658-build\.test\.cjs$')
        commands = [shlex.split(line.strip()) for line in workflow.splitlines() if line.strip().startswith('node ../tools/mouse-unit-tests.cjs ')]
        self.assertEqual(len(commands), 1)
        self.assertIn('mouse-639-adblock-smoke.test.cjs', commands[0])
        selected = []
        for pattern in commands[0][2:]:
            matches = sorted((ROOT / 'desktop').glob(pattern))
            self.assertTrue(matches, pattern)
            selected.extend(path.name for path in matches)
        script = """const fs=require('node:fs'),assert=require('node:assert/strict'),D=require('../tools/mouse-unit-tests.cjs');
const available=fs.readdirSync('.').filter(file=>/^mouse-.*\\.test\\.cjs$/.test(file)),requested=JSON.parse(process.argv[1]);
const actual=D.selectFiles(available,requested);
assert.throws(()=>D.selectFiles(available,[...requested,'mouse658-build.test.cjs']),/Unknown or repeated/);
console.log(JSON.stringify(actual));"""
        actual = subprocess.run(['node', '-e', script, json.dumps(selected)], cwd=ROOT / 'desktop', check=True,
                                text=True, capture_output=True, timeout=15)
        self.assertEqual(json.loads(actual.stdout), sorted(selected))

    def test_scrcpy_reader_still_requires_every_native_behavior_and_pinned_source(self):
        helper = load('mouse658-bind.py')
        fixtures = load('test_mouse656_native.py')
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source, native = root / 'source', root / 'proof'
            proof = fixtures.synthetic_scrcpy_fixture(helper, source, native / 'scrcpy')
            helper.scrcpy_native_proof(native, 'a' * 40, '123', '1', source)
            flag = 'nativeTapWhilePhysicalDisplayOff'
            proof['checks'][flag] = False
            (native / 'scrcpy/mouse649-scrcpy-native.json').write_text(json.dumps(proof))
            with self.assertRaisesRegex(ValueError, 'behavioral gate'):
                helper.scrcpy_native_proof(native, 'a' * 40, '123', '1', source)


class Mouse58PortEvidence(unittest.TestCase):
    def test_port58_ui_requires_all_seven_cases_without_physical_claims(self):
        helper = load('mouse658-bind.py')
        proof = synthetic_port58_ui()
        helper.verify_port58_ui(proof, ROOT / 'desktop/mouse')
        for key, value in [('physicalPhoneVerified', True), ('nativeUSBVerified', True), ('macOSTCCVerified', True), ('sandbox', False), ('pageErrors', ['error'])]:
            changed = copy.deepcopy(proof); changed[key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                helper.verify_port58_ui(changed, ROOT / 'desktop/mouse')
        for change in ('missing', 'duplicate', 'failed'):
            changed = copy.deepcopy(proof)
            if change == 'missing': changed['reports'].pop()
            if change == 'duplicate': changed['reports'][-1] = changed['reports'][0]
            if change == 'failed': changed['reports'][3]['pass'] = False
            with self.subTest(change=change), self.assertRaises(ValueError):
                helper.verify_port58_ui(changed, ROOT / 'desktop/mouse')

    def test_port58_ui_rejects_missing_route_behaviors_or_changed_shipped_source(self):
        helper = load('mouse658-bind.py')
        proof = synthetic_port58_ui()
        cases = [(0, 'usbBackupVisible', False), (1, 'explicitDeviceSelection', False), (2, 'reasons', ['screen-permission']),
                 (2, 'noInputOrPermissionGrant', False), (3, 'routes', ['app', 'wifi']), (3, 'noPermissionBypass', False),
                 (4, 'layouts', []), (4, 'noIdleDiscovery', False), (6, 'newDirectChooser', True)]
        for index, key, value in cases:
            changed = copy.deepcopy(proof); changed['reports'][index][key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                helper.verify_port58_ui(changed, ROOT / 'desktop/mouse')
        proof['hashes']['port-ui.js'] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'shipped source'):
            helper.verify_port58_ui(proof, ROOT / 'desktop/mouse')

    def test_android_setup_reader_binds_raw_files_without_enabling_control(self):
        helper = load('mouse658-android-native.py')
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory); package = synthetic_port_setup(path)
            receipt = helper.verify_port_setup(path, package)
            self.assertEqual(len(receipt['portSetupEvidence']), 11)
            self.assertTrue(all(receipt[key] is True for key in ('portSetupBeforeCaptureVerified', 'portScreenPermissionCancellationVerified', 'portPermissionDiagnosticsVerified', 'launcherMouseBrandVerified')))
            for name, record in receipt['portSetupEvidence'].items():
                self.assertEqual(record, dict(bytes=(path / name).stat().st_size, sha256=hashlib.sha256((path / name).read_bytes()).hexdigest()))

    def test_android_setup_rejects_identity_and_granted_permission_claims(self):
        helper = load('mouse658-android-native.py')
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory); package = synthetic_port_setup(path)
            target = path / 'port-setup-before-capture.json'; original = json.loads(target.read_text())
            for key, value in [('versionCode', 657), ('sdk', 34), ('physicalPhoneVerified', True), ('package', 'black.mouse.port'),
                               ('component', 'black.mouse.port/.PortAccessibility'), ('serviceInstalled', None), ('serviceEnabled', True),
                               ('screenStarted', True), ('inputConsent', True), ('inputReady', 0), ('screenActionEnabled', False)]:
                changed = copy.deepcopy(original); changed[key] = value; target.write_text(json.dumps(changed))
                with self.subTest(key=key), self.assertRaises(AssertionError): helper.verify_port_setup(path, package)

    def test_android_setup_rejects_misreported_encrypted_state_or_cancelled_phase(self):
        helper = load('mouse658-android-native.py')
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory); package = synthetic_port_setup(path)
            target = path / 'port-setup-screen-cancelled.json'; original = json.loads(target.read_text())
            for mutation in ('missing', 'granted', 'numeric-false', 'stale-phase', 'unexpected-field'):
                changed = copy.deepcopy(original)
                if mutation == 'missing': del changed['receivedEncryptedControlState']['locked']
                if mutation == 'granted': changed['receivedEncryptedControlState']['enabled'] = True
                if mutation == 'numeric-false': changed['receivedEncryptedControlState']['consent'] = 0
                if mutation == 'stale-phase': changed['screenStage'] = 'LIVE'
                if mutation == 'unexpected-field': changed['receivedEncryptedControlState']['bypass'] = False
                target.write_text(json.dumps(changed))
                with self.subTest(mutation=mutation), self.assertRaises(AssertionError): helper.verify_port_setup(path, package)

    def test_android_setup_requires_native_action_diagnostics_and_system_prompt_trees(self):
        helper = load('mouse658-android-native.py')
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory); package = synthetic_port_setup(path)
            for name, before, after in [('port-setup-before-capture.xml', 'enabled="true"', 'enabled="false"'),
                                        ('port-setup-diagnostics.xml', 'black.mouse.home.port.PortAccessibility', 'not.the.service'),
                                        ('port-setup-system-screen-prompt.xml', 'com.android.systemui', package),
                                        ('port-mouse-launcher.xml', 'text="Mouse"', 'text="Mouse Home"')]:
                target = path / name; original = target.read_bytes(); target.write_bytes(original.replace(before.encode(), after.encode()))
                with self.subTest(name=name), self.assertRaises(AssertionError): helper.verify_port_setup(path, package)
                target.write_bytes(original)

    def test_launcher_proof_rejects_old_name_other_package_or_invisible_bounds(self):
        helper = load('mouse658-android-native.py')
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory); package = synthetic_port_setup(path)
            target = path / 'port-mouse-launcher.json'; original = json.loads(target.read_text())
            for key, value in [('applicationLabel', 'Дом Мауса'), ('launchedPackage', 'black.mouse.port'), ('launcherPackage', package),
                               ('iconBounds', [20, 20, 500, 900]), ('iconBounds', [20, 20, 20, 20]), ('screenHeight', 801)]:
                changed = copy.deepcopy(original); changed[key] = value; target.write_text(json.dumps(changed))
                with self.subTest(key=key), self.assertRaises(AssertionError): helper.verify_port_setup(path, package)

    def test_android_setup_rejects_missing_raw_evidence_and_duplicate_keys(self):
        helper = load('mouse658-android-native.py')
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory); package = synthetic_port_setup(path)
            target = path / 'port-setup-before-capture.json'; original = target.read_text(); target.write_text(original[:-1] + ',"inputReady":false}')
            with self.assertRaisesRegex(AssertionError, 'Duplicate'): helper.verify_port_setup(path, package)
            target.write_text(original)
            (path / 'port-setup-system-screen-prompt.png').unlink()
            with self.assertRaisesRegex(AssertionError, 'Missing'): helper.verify_port_setup(path, package)


if __name__ == '__main__':
    unittest.main()
