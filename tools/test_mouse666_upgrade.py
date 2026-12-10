"""Portable contract checks; these do not claim an installed macOS upgrade."""
import importlib.util
import ast
import copy
import json
import os
from pathlib import Path
import re
import tempfile
import struct
import subprocess
import unittest
from unittest.mock import patch
import zlib


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


U = load('mouse666-upgrade.py')
E = load('mouse666-upgrade-evidence.py')
F = load('mouse666-fixture.py')
PACKAGE = {'name': 'Mouse-Browser-6.0.66-mac-arm64.dmg', 'size': 100 * 1024**2, 'sha256': 'a' * 64}


def preparation_fixture():
    """Contract fixture only; no native execution or production evidence is claimed."""
    before = {'profile': {'avatarChoicePending': True, 'avatarPresent': False, 'preservedSha256': 'b' * 64},
              'picker': {'present': True, 'open': True, 'modal': True}}
    after = {'profile': {'avatarChoicePending': False, 'avatarPresent': False, 'preservedSha256': 'b' * 64},
             'picker': {'present': True, 'open': False, 'modal': False}}
    point = {'x': 800, 'y': 620}
    geometry = {'pid': 100, 'windowId': 1, 'coordinateSpace': 'quartz-screen-points', 'zoomFactor': 1,
                'visible': True, 'minimized': False, 'fullScreen': False, 'simpleFullScreen': False, 'maximized': False,
                'windowBounds': {'x': 8, 'y': 39, 'width': 1008, 'height': 661},
                'contentBounds': {'x': 8, 'y': 39, 'width': 1008, 'height': 661},
                'display': {'bounds': {'x': 0, 'y': 0, 'width': 1024, 'height': 768},
                            'workArea': {'x': 0, 'y': 31, 'width': 1024, 'height': 677}},
                'hit': {'ready': True, 'x': 792, 'y': 581, 'viewport': {'width': 1008, 'height': 661}}, 'point': point}
    old = {'pid': 100, 'executable': '/owned/Mouse Browser.app/Contents/MacOS/Mouse Browser', 'profile': '/owned/profile'}
    click = {'selector': E.AVATAR_CANCEL, 'source': 'CGEvent', 'point': point, 'geometry': geometry,
             'event': {'selector': E.AVATAR_CANCEL, 'trusted': True, 'type': 'click', 'button': 0, 'x': 792, 'y': 581},
             'driver': {'ok': True, 'action': 'click', 'platform': 'darwin', 'terminationUsed': False,
                        'expectedExecutable': old['executable'], 'profile': old['profile'],
                        'process': {'pid': 100, 'sameUser': True}, 'window': {'pid': 100, 'visible': True},
                        'nativeInput': {'backend': 'CGEvent', 'coordinateSpace': 'quartz-screen-points',
                                        'foregroundVerified': True, 'action': 'click', **point}}}
    def chunk(kind, value):
        return struct.pack('>I', len(value)) + kind + value + struct.pack('>I', zlib.crc32(kind + value))
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 1024, 675, 8, 6, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress((b'\0' + b'\0' * (1024 * 4)) * 675)) + chunk(b'IEND', b'')
    capture = {'filename': 'mouse-637-update-button-predecessor-avatar.png', 'source': 'installed shell compositor',
               'bytes': len(png), 'sha256': E.sha(png), 'width': 1024, 'height': 675}
    receipt = {'schema': 1, 'version': '6.0.65', 'performed': True, 'complete': True,
               'before': before, 'after': after, 'lastObserved': copy.deepcopy(after), 'nativeInputs': [click], 'captures': [capture]}
    return {'oldProcess': old, 'predecessorPreparation': receipt}, png


class PredecessorPreparationContracts(unittest.TestCase):
    def setUp(self):
        self.native, self.png = preparation_fixture()

    def binding(self, row):
        E.need(row.get('bytes') == len(self.png) and row.get('sha256') == E.sha(self.png), 'raw lifecycle size or digest differs')
        return self.png

    def test_observed_native_skip_requires_its_separate_complete_receipt(self):
        E.verify_predecessor_preparation(self.native, self.binding)
        self.assertNotIn('nativeInputs', self.native)
        self.assertNotIn('captures', self.native)

    def test_no_pending_offer_permits_only_no_action(self):
        row = self.native['predecessorPreparation']
        row.update(performed=False, before=copy.deepcopy(row['after']), nativeInputs=[], captures=[])
        E.verify_predecessor_preparation(self.native, self.binding)
        row['before']['picker']['open'] = True
        with self.assertRaises(ValueError):
            E.verify_predecessor_preparation(self.native, self.binding)

    def test_unobserved_modal_and_changed_profile_cannot_be_accepted(self):
        for change in ('not pending', 'not modal', 'existing avatar', 'changed identity', 'still open', 'incomplete', 'different last observation'):
            with self.subTest(change=change):
                value = copy.deepcopy(self.native)
                row = value['predecessorPreparation']
                if change == 'not pending': row['before']['profile']['avatarChoicePending'] = False
                if change == 'not modal': row['before']['picker']['modal'] = False
                if change == 'existing avatar': row['before']['profile']['avatarPresent'] = True
                if change == 'changed identity': row['after']['profile']['preservedSha256'] = 'c' * 64
                if change == 'still open': row['after']['picker']['open'] = True
                if change == 'incomplete': row['complete'] = False
                if change == 'different last observation': row['lastObserved']['profile']['avatarChoicePending'] = True
                with self.assertRaises(ValueError): E.verify_predecessor_preparation(value, self.binding)

    def test_native_skip_rejects_synthetic_unowned_or_changed_target(self):
        for change in ('untrusted', 'different selector', 'different pid', 'not foreground', 'maximized', 'target mismatch', 'event mismatch', 'outside work area'):
            with self.subTest(change=change):
                value = copy.deepcopy(self.native)
                click = value['predecessorPreparation']['nativeInputs'][0]
                if change == 'untrusted': click['event']['trusted'] = False
                if change == 'different selector': click['selector'] = '#settings-button'
                if change == 'different pid': click['driver']['process']['pid'] = 999
                if change == 'not foreground': click['driver']['nativeInput']['foregroundVerified'] = False
                if change == 'maximized': click['geometry']['maximized'] = True
                if change == 'target mismatch': click['geometry']['hit']['x'] -= 1
                if change == 'event mismatch': click['event']['y'] += 1
                if change == 'outside work area': click['geometry']['display']['workArea']['width'] = 700
                with self.assertRaises(ValueError): E.verify_predecessor_preparation(value, self.binding)

    def test_one_preparation_event_never_replaces_the_four_updater_clicks(self):
        for count in (0, 2):
            with self.subTest(count=count):
                value = copy.deepcopy(self.native)
                row = value['predecessorPreparation']
                row['nativeInputs'] *= count
                with self.assertRaises(ValueError): E.verify_predecessor_preparation(value, self.binding)

    def test_offer_capture_requires_exact_raw_bound_compositor_bytes(self):
        for change in ('missing', 'different filename', 'wrong source', 'wrong hash', 'wrong dimensions'):
            with self.subTest(change=change):
                value = copy.deepcopy(self.native)
                row = value['predecessorPreparation']
                capture = row['captures'][0]
                if change == 'missing': row['captures'] = []
                if change == 'different filename': capture['filename'] = 'unrelated.png'
                if change == 'wrong source': capture['source'] = 'generated image'
                if change == 'wrong hash': capture['sha256'] = '0' * 64
                if change == 'wrong dimensions': capture['width'] = 1008
                with self.assertRaises(ValueError): E.verify_predecessor_preparation(value, self.binding)

    def test_missing_preparation_cannot_silently_bypass_observation(self):
        with self.assertRaisesRegex(ValueError, 'preparation observation missing'):
            E.verify_predecessor_preparation({'oldProcess': self.native['oldProcess']}, self.binding)


class UpgradeContracts(unittest.TestCase):
    def test_emitted_updater_profile_passes_both_real_input_guards(self):
        """Stop before native work; only the owned configuration is exercised."""
        button = load('mouse666-update-button.py')
        window = load('mouse-637-update-window.py')
        baseline = button.U.BASELINE_CASES['darwin']['6.0.65']
        captured = {}

        class NativeBoundaryReached(Exception):
            pass

        def stop_before_native(config, env, output, root, facts, work):
            captured.update(config=copy.deepcopy(config), env=dict(env))
            raise NativeBoundaryReached()

        def installed_fixture(old, target, root, version, label):
            self.assertEqual(version, '6.0.65')
            executable = target / 'Contents/MacOS/Mouse Browser'
            executable.parent.mkdir(parents=True)
            executable.write_bytes(b'configuration fixture, not an installed application')
            return executable

        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            candidate = root / PACKAGE['name']
            # A sparse fixture exercises real package identity without a download.
            with candidate.open('wb') as stream:
                stream.truncate(50 * 1024**2)
            with patch.object(button.sys, 'platform', 'darwin'), \
                    patch.object(button.Path, 'home', return_value=root / 'home'), \
                    patch.object(button.U, 'OLD_VERSION', '6.0.65'), \
                    patch.object(button, 'SOURCE', baseline['source']), \
                    patch.object(button.U, 'download_baseline', return_value=root / baseline['name']), \
                    patch.object(button.U, 'mac_install', side_effect=installed_fixture), \
                    patch.object(button, 'isolated_mac_native', side_effect=stop_before_native):
                with self.assertRaises(NativeBoundaryReached):
                    button.transition(candidate, root, root / 'evidence', 'node', {})

            config, env = captured['config'], captured['env']
            native = {**config, 'action': 'witness-quit', 'excludePid': os.getpid()}
            self.assertEqual(window.configuration(native, env)['profile'], config['profile'])
            witness = Path(config['profile']) / config['ownerSentinel']['name']
            self.assertEqual(witness.stat().st_size, 64)
            self.assertEqual(witness.stat().st_mode & 0o777, 0o600)
            self.assertEqual(button.U.sha256(witness), config['ownerSentinel']['sha256'])

            # The CJS consumer must accept these same emitted bytes and retain
            # its exact sentinel, candidate, path and predecessor checks.
            script = """
const assert = require('node:assert/strict');
const input = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
const driver = require(process.argv[1]);
assert.equal(driver.validateInput(input, 'darwin'), true);
for (const change of [
  value => { value.ownerSentinel.name = 'mouse657-update-owner.txt'; },
  value => { value.ownerSentinel.sha256 = 'invalid'; },
  value => { value.profile = 'relative/profile'; },
  value => { value.fromVersion = '6.0.62'; },
  value => { value.candidate.version = '6.0.65'; },
  value => { value.baseline.source = '0'.repeat(40); },
  value => { value.baseline.size += 1; },
  value => { value.baseline.sha256 = '0'.repeat(64); },
  value => { value.baseline.updaterBlobSHA = '0'.repeat(40); },
  value => { value.candidate.url = value.candidate.url.replace('v6.0.66','v6.0.65'); },
]) {
  const altered = structuredClone(input); change(altered);
  assert.throws(() => driver.validateInput(altered, 'darwin'));
}
"""
            subprocess.run(['node', '-e', script, str(Path(__file__).with_name('mouse666-update-button.cjs'))],
                           input=json.dumps(config), text=True, check=True, capture_output=True, timeout=20)

            with self.assertRaisesRegex(RuntimeError, 'restricted to CI'):
                window.configuration(native, {**env, 'CI': 'false'})
            with self.assertRaisesRegex(RuntimeError, 'differs from the isolated runner profile'):
                window.configuration(native, {**env, 'MOUSE_TEST_PROFILE': str(root)})
            altered = {**native, 'ownerSentinel': {**native['ownerSentinel'], 'name': 'mouse657-update-owner.txt'}}
            with self.assertRaisesRegex(RuntimeError, 'Exact owned profile sentinel'):
                window.configuration(altered, env)
            original = witness.read_bytes()
            witness.write_bytes((b'1' if original[:1] != b'1' else b'2') + original[1:])
            with self.assertRaisesRegex(RuntimeError, 'Owned profile sentinel differs'):
                window.configuration(native, env)

    def test_native_updater_branding_dependency_matches_target_version(self):
        driver = Path(__file__).with_name('mouse666-update-button.py').read_text(encoding='utf-8')
        helpers = [node.args[0].value for node in ast.walk(ast.parse(driver))
                   if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)
                   and node.func.attr == 'with_name' and len(node.args) == 1
                   and isinstance(node.args[0], ast.Constant) and isinstance(node.args[0].value, str)
                   and node.args[0].value.endswith('-branding.swift')]
        self.assertEqual(helpers, ['mouse666-branding.swift'])
        helper = Path(__file__).with_name(helpers[0])
        self.assertTrue(helper.is_file() and not helper.is_symlink(), 'Native updater branding helper must be shipped')
        expected = re.search(r'info\["CFBundleShortVersionString"\] as\? String == "([^"]+)"',
                             helper.read_text(encoding='utf-8'))
        self.assertIsNotNone(expected, 'Native branding helper must require an exact installed version')
        self.assertEqual(expected.group(1), U.VERSION)

    def test_only_immutable_mac65_baseline(self):
        self.assertEqual(set(U.BASELINE_CASES), {'darwin'})
        self.assertEqual(set(U.BASELINE_CASES['darwin']), {'6.0.65'})
        baseline = U.BASELINE_CASES['darwin']['6.0.65']
        self.assertEqual(baseline, {
            'name': 'Mouse-Browser-6.0.65-mac-arm64.dmg',
            'tag': 'quadro-macos-v6.0.65-arm64',
            'size': 135941254,
            'sha256': '794c79a5598dd57498999b792a2a481df50eef53640aaf52e27831d25abb3366',
            'source': '765d3559bb87c34a2361830540ea8ae70b2fb8f1',
        })
        self.assertEqual(U.UPDATER_BLOB, '91ab363f926774825caf8055b2d3d81bf0d51264')
        self.assertEqual(U.CURRENT_VERSIONS, {'darwin': '6.0.66'})
        self.assertEqual(U.baseline_url(baseline), 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.65-arm64/Mouse-Browser-6.0.65-mac-arm64.dmg')

    def test_configuration_rejects_other_platforms_and_predecessors(self):
        for platform in ('linux', 'win32'):
            with self.subTest(platform=platform), patch.object(U.sys, 'platform', platform), self.assertRaises(RuntimeError):
                U.configure_baseline('6.0.65')
        with patch.object(U.sys, 'platform', 'darwin'):
            self.assertEqual(U.configure_baseline(), U.BASELINE_CASES['darwin']['6.0.65'])
            for version in ('6.0.52', '6.0.55', '6.0.56', '6.0.57', '6.0.59', '6.0.64', '6.0.66'):
                with self.subTest(version=version), self.assertRaises(RuntimeError):
                    U.configure_baseline(version)

    def test_live_room_evidence_binds_active_owner_pane_and_tab(self):
        profile = {'pageId': 'fixture-page', 'url': 'http://127.0.0.1:40001/persisted'}
        profile['rooms'] = {
            'ids': ['desk-1', 'desk-2'], 'active': 'desk-1', 'owner': 'desk-1',
            'tree': {'id': 'p1'}, 'slots': {'p1': profile['pageId']},
            'tab': {'id': profile['pageId'], 'url': profile['url'], 'lane': 'main', 'placed': True},
        }
        self.assertEqual(E.verify_rooms(profile), profile['rooms'])
        for key, new in [('owner', 'desk-2'), ('active', 'desk-2'), ('ids', ['desk-1', 'desk-1']),
                         ('slots', {'p1': 'foreign'}), ('tree', {'id': 'p2'}),
                         ('tab', {**profile['rooms']['tab'], 'placed': 1}),
                         ('tab', {**profile['rooms']['tab'], 'url': profile['url'] + '/other'})]:
            with self.subTest(change=key), self.assertRaises(ValueError):
                E.verify_rooms({**profile, 'rooms': {**profile['rooms'], key: new}})

    def test_profile_exit_is_observed_and_not_boolean_zero(self):
        row = {'result': {'ok': True, 'pid': 100, 'nativeExit': {'code': 0, 'signal': None}}}
        self.assertTrue(U.profile_native_exits_verified({'oldWrite': row, 'newRead': row}))
        for result in ({'ok': True, 'pid': 100, 'nativeExit': {'code': False, 'signal': None}},
                       {'ok': True, 'pid': True, 'nativeExit': {'code': 0, 'signal': None}},
                       {'ok': True, 'pid': 100, 'nativeExit': {'code': None, 'signal': None}},
                       {'ok': True, 'pid': 100, 'nativeExit': {'code': 0, 'signal': 'SIGTERM'}}):
            with self.subTest(result=result):
                self.assertFalse(U.profile_native_exits_verified({'oldWrite': row, 'newRead': {'result': result}}))

    def test_portable_verifier_rejects_noncanonical_package_identity(self):
        for package in ({**PACKAGE, 'name': 'Mouse-Browser-6.0.65-mac-arm64.dmg'},
                        {**PACKAGE, 'size': True}, {**PACKAGE, 'size': 1},
                        {**PACKAGE, 'sha256': 'a' * 63}, {**PACKAGE, 'unexpected': True}):
            with self.subTest(package=package), tempfile.TemporaryDirectory() as root, self.assertRaisesRegex(ValueError, 'exact Mac66 package'):
                E.verify(root, 'darwin', '6.0.65', package)

    def test_portable_verifier_rejects_other_platforms_and_predecessors(self):
        for platform, version in (('win32', '6.0.65'), ('linux', '6.0.65'), ('darwin', '6.0.56'), ('darwin', '6.0.59'), ('darwin', '6.0.64'), ('darwin', '6.0.66')):
            with self.subTest(platform=platform, version=version), tempfile.TemporaryDirectory() as root, self.assertRaisesRegex(ValueError, 'unreviewed'):
                E.verify(root, platform, version, PACKAGE)

    def test_missing_receipts_cannot_be_accepted(self):
        with tempfile.TemporaryDirectory() as root, self.assertRaisesRegex(ValueError, 'missing/unbounded'):
            E.verify(root, 'darwin', '6.0.65', PACKAGE)

    def test_duplicate_and_nonfinite_evidence_rejected(self):
        for raw, message in ((b'{"ok":true,"ok":true}', 'duplicate JSON'),
                             (b'{"value":NaN}', 'non-finite'),
                             (b'[]', 'JSON evidence object')):
            with self.subTest(raw=raw), tempfile.TemporaryDirectory() as root:
                (Path(root) / 'mouse-637-update-button.json').write_bytes(raw)
                with self.assertRaisesRegex(ValueError, message):
                    E.verify(root, 'darwin', '6.0.65', PACKAGE)

    def test_symlink_evidence_rejected(self):
        with tempfile.TemporaryDirectory() as root:
            target = Path(root) / 'actual.json'
            target.write_text('{}')
            (Path(root) / 'mouse-637-update-button.json').symlink_to(target)
            with self.assertRaisesRegex(ValueError, 'missing/unbounded'):
                E.verify(root, 'darwin', '6.0.65', PACKAGE)

    def test_null_raw_hash_cannot_remove_binding(self):
        with tempfile.TemporaryDirectory() as root:
            root = Path(root)
            baseline = U.BASELINE_CASES['darwin']['6.0.65']
            receipt = {'ok': True, 'fromVersion': '6.0.65', 'toVersion': '6.0.66', 'platform': 'darwin',
                       'package': PACKAGE, 'physicalUserDeviceVerified': False, 'differentProcesses': True,
                       'baseline': {**baseline, 'url': U.baseline_url(baseline)},
                       'oldWrite': {'report': 'profile.json', 'reportSha256': None}}
            for name in ('mouse-637-update-button.json', 'mouse-637-upgrade.json'):
                (root / name).write_text(json.dumps(receipt))
            (root / 'profile.json').write_text('{}')
            with self.assertRaisesRegex(ValueError, 'exact raw digest required'):
                E.verify(root, 'darwin', '6.0.65', PACKAGE)

    def test_welcome_only_65_and_66_real_driver_optins(self):
        with tempfile.TemporaryDirectory() as root:
            profile = Path(root) / 'profile'
            environment = {'CI': 'true', 'RUNNER_TEMP': root}
            result = F.prepare_welcome(profile, environment)
            self.assertEqual(result, profile / 'mouse-666-native-welcome.json')
            self.assertEqual({file.name for file in profile.iterdir()},
                             {'mouse-665-native-welcome.json', 'mouse-666-native-welcome.json'})
            for code, version in ((665, '6.0.65'), (666, '6.0.66')):
                sentinel = json.loads((profile / f'mouse-{code}-native-welcome.json').read_text())
                self.assertEqual(sentinel, {'schema': 1, 'fixtureOnly': True, 'version': version, 'profileBase': str(profile.resolve())})
                self.assertEqual(environment[f'MOUSE_{code}_NATIVE_WELCOME'], '1')
            self.assertEqual(F.prepare_welcome(profile, environment), result)

    def test_welcome_requires_owned_ci_path(self):
        with tempfile.TemporaryDirectory() as root, tempfile.TemporaryDirectory() as outside:
            for profile, environment in ((Path(root) / 'one', {'RUNNER_TEMP': root}),
                                         (Path('relative'), {'CI': 'true', 'RUNNER_TEMP': root}),
                                         (Path(outside), {'CI': 'true', 'RUNNER_TEMP': root})):
                with self.subTest(profile=profile), self.assertRaises(ValueError):
                    F.prepare_welcome(profile, environment)

    def test_welcome_rejects_symlink_and_tampering(self):
        with tempfile.TemporaryDirectory() as root:
            profile = Path(root) / 'profile'
            environment = {'CI': 'true', 'RUNNER_TEMP': root}
            F.prepare_welcome(profile, environment)
            (profile / 'mouse-666-native-welcome.json').write_text('{}')
            with self.assertRaisesRegex(ValueError, 'sentinel differs'):
                F.prepare_welcome(profile, environment)
            link = Path(root) / 'linked-profile'
            link.symlink_to(profile, target_is_directory=True)
            with self.assertRaisesRegex(ValueError, 'symlink'):
                F.prepare_welcome(link, environment)


if __name__ == '__main__':
    unittest.main()
