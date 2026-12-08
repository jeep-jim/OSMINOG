import importlib.util
import copy
import json
import os
from pathlib import Path
import plistlib
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch


SPEC = importlib.util.spec_from_file_location('mouse662_macos_native', Path(__file__).with_name('mouse662-macos-native.py'))
NATIVE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(NATIVE)
ENV = {'CI': 'true', 'GITHUB_ACTIONS': 'true', 'RUNNER_ENVIRONMENT': 'github-hosted', 'GITHUB_REPOSITORY': 'jeep-jim/OSMINOG',
       'GITHUB_REF': 'refs/heads/mouse/macos-room-views62', 'GITHUB_SHA': 'a' * 40,
       'GITHUB_RUN_ID': '123', 'GITHUB_RUN_ATTEMPT': '1'}
EXECUTION = {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'}


class CandidateIdentityTest(unittest.TestCase):
    def test_mac62_build_configs_are_source_bound_and_excluded_only_from_asar_extraction(self):
        self.assertEqual(NATIVE.VERSION, '6.0.62')
        self.assertEqual(NATIVE.PACKAGE, 'Mouse-Browser-6.0.62-mac-arm64.dmg')
        for config in ('desktop/mouse660-build.cjs', 'desktop/mouse661-build.cjs', 'desktop/mouse662-build.cjs'):
            self.assertIn(config, NATIVE.OWNED_FILES)
        extracted = []
        preload = {'name': 'page-pointer-preload.cjs', 'size': 70000, 'sha256': 'b' * 64}

        def asar_inventory(command, **_):
            extracted.extend(json.loads(command[-1]))
            return json.dumps({'files': ['/mouse-flash.cjs', '/mouse-desktops.cjs', '/page-pointer-preload.cjs'],
                               'hashes': {name: 'a' * 64 for name in extracted}, 'generatedPagePreload': preload})

        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'Contents').mkdir()
            (root / 'Contents/Info.plist').write_bytes(plistlib.dumps({}))
            with patch.object(NATIVE.subprocess, 'check_output', side_effect=asar_inventory), \
                    patch.object(NATIVE, 'digest', return_value='a' * 64), \
                    patch.object(NATIVE, 'generated_preload_identity', return_value=preload), \
                    patch.object(NATIVE, 'identity', return_value={'name': 'app.asar', 'size': 1, 'sha256': 'a' * 64}):
                proof = NATIVE.inspect_package(root, root, root)
        for config in ('mouse660-build.cjs', 'mouse661-build.cjs', 'mouse662-build.cjs'):
            self.assertNotIn(config, extracted)
        self.assertIn('mouse/room-tabs.js', extracted)
        self.assertIn('mouse-desktop-previews.cjs', extracted)
        self.assertIn('mouse/settings-glass.css', extracted)
        self.assertIn('mouse-page-theme.cjs', extracted)
        for name in ('mouse-notebook.cjs', 'mouse-profile-context.cjs', 'mouse-document-drop.cjs',
                     'mouse-document-images.cjs', 'mouse-library-icons.cjs', 'mouse-662-notebook-smoke.cjs',
                     'mouse/address-tools.css'):
            self.assertIn(name, extracted)
        self.assertNotIn('mouse-native-build.cjs', extracted)
        self.assertIn('desktop/mouse-native-build.cjs', NATIVE.OWNED_FILES)
        self.assertNotIn('mouse-page-preload.cjs', extracted)
        self.assertIn('desktop/mouse-page-preload.cjs', NATIVE.OWNED_FILES)
        self.assertEqual(proof['generatedPagePreload'], preload)
        self.assertIn('desktop/mouse-desktop-previews.test.cjs', NATIVE.OWNED_FILES)
        self.assertFalse(any(name.endswith('.test.cjs') for name in extracted))
        self.assertIn('mouse-662-welcome-smoke.cjs', extracted)
        self.assertTrue(proof['pass'])

    def test_avatar_source_and_publisher_bindings_require_only_the_exact_62_refs(self):
        spec = importlib.util.spec_from_file_location('avatar_native', Path(__file__).with_name('mouse662-avatar-native.py'))
        avatar = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(avatar)
        self.assertEqual(avatar.execution_identity(EXECUTION, ENV), EXECUTION)
        publisher = {**ENV, 'GITHUB_REPOSITORY': 'jeep-jim/OSMINOG-Releases',
                     'GITHUB_REF': 'refs/heads/mouse/publish62-macos-ui', 'GITHUB_SHA': 'b' * 40,
                     'GITHUB_RUN_ID': '456', 'GITHUB_RUN_ATTEMPT': '2'}
        self.assertEqual(avatar.execution_identity(EXECUTION, publisher),
                         {'sha': 'b' * 40, 'runId': '456', 'attempt': '2'})
        for environment in (
                {**ENV, 'GITHUB_REF': 'refs/heads/mouse/ui60-port-retirement'},
                {**ENV, 'GITHUB_SHA': 'b' * 40}, {**ENV, 'GITHUB_RUN_ID': '456'},
                {**publisher, 'GITHUB_REF': 'refs/heads/mouse/publish60-ui'},
                {**publisher, 'GITHUB_REF': 'refs/heads/mouse/publish62-macos-ui-extra'},
                {**publisher, 'GITHUB_REPOSITORY': 'another/OSMINOG-Releases'}):
            with self.subTest(environment=environment), self.assertRaises(ValueError):
                avatar.execution_identity(EXECUTION, environment)


class DisplayPreflightTest(unittest.TestCase):
    def receipts(self):
        values = []
        for expected, fixture, kind, time in [('hosted-compute-', False, 'runner-local-network', '2026-12-06T16:30:20Z'),
                                             ('Python', True, 'fixture-python-local-network', '2026-12-06T16:30:21Z')]:
            values.append({'schema': 1, 'kind': 'macos-ci-runner-prompt-preflight', 'ok': True,
                           'ciGuard': True, 'fixturePythonLoopback': fixture, 'expectedApp': expected,
                           'scanDeadlineSeconds': 3, 'disappearanceDeadlineSeconds': 5,
                           'status': 'denied-and-disappeared', 'candidateOwners': 1, 'axTrusted': True,
                           'ownerBundleID': 'com.apple.UserNotificationCenter',
                           'ownerBundlePath': '/System/Library/CoreServices/UserNotificationCenter.app',
                           'ownerExecutablePath': '/System/Library/CoreServices/UserNotificationCenter.app/Contents/MacOS/UserNotificationCenter',
                           'ownerPID': 42, 'matchedWindows': 1, 'app': expected, 'promptKind': kind,
                           'action': 'deny', 'pressAttempted': True, 'press': True, 'pressResult': 0,
                           'disappeared': True, 'startedAt': time})
        return values

    def test_separate_hosted_and_exact_python_receipts_allow_only_denial_or_no_action(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            values = self.receipts()
            for name, value in zip(('display-preflight.json', 'python-display-preflight.json'), values):
                NATIVE.write(root / name, value)
            self.assertEqual(NATIVE.verify_display_preflights(root), values)
            for value in values:
                value.update(status='no-owner', candidateOwners=0, app=None, promptKind=None, action=None,
                             pressAttempted=False, press=False, pressResult=None, disappeared=None)
            for name, value in zip(('display-preflight.json', 'python-display-preflight.json'), values):
                NATIVE.write(root / name, value)
            self.assertEqual(NATIVE.verify_display_preflights(root), values)

    def test_python_receipt_cannot_be_omitted_replaced_or_hide_allow_wrong_owner_or_failed_disappearance(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            hosted, python = self.receipts()
            NATIVE.write(root / 'display-preflight.json', hosted)
            with self.assertRaises(ValueError):
                NATIVE.verify_display_preflights(root)
            for invalid in [hosted, {**python, 'action': 'allow'}, {**python, 'disappeared': False},
                            {**python, 'ownerExecutablePath': '/tmp/UserNotificationCenter'},
                            {**python, 'pressAttempted': False}, {**python, 'status': 'failed'},
                            {**python, 'fixturePythonLoopback': False},
                            {**python, 'startedAt': '2026-12-06T16:30:19Z'}]:
                with self.subTest(invalid=invalid):
                    NATIVE.write(root / 'python-display-preflight.json', invalid)
                    with self.assertRaises(ValueError):
                        NATIVE.verify_display_preflights(root)


class Preferences:
    def __init__(self, value=True, present=True):
        self.values = {'unrelatedSetting': 'retained'}
        if present:
            self.values[NATIVE.MATERIAL_KEY] = value
        self.calls, self.writes, self.native_reads = [], 0, 0
        self.failed_write = None
        self.failed_native = None
        self.native_mismatch = None

    def run(self, command, *, check, capture_output, timeout):
        assert check is True and capture_output is True and 0 < timeout <= 30
        self.calls.append(command)
        if command[:3] == ['/usr/bin/defaults', 'export', NATIVE.MATERIAL_DOMAIN]:
            assert command[3:] == ['-']
            return SimpleNamespace(stdout=plistlib.dumps(self.values))
        if command[:3] == ['/usr/bin/defaults', 'write', NATIVE.MATERIAL_DOMAIN]:
            assert command[3:5] == [NATIVE.MATERIAL_KEY, '-bool'] and command[5] in ('true', 'false')
            self.writes += 1
            self.values[NATIVE.MATERIAL_KEY] = command[5] == 'true'
            if self.failed_write == self.writes:
                raise subprocess.CalledProcessError(1, command)
            return SimpleNamespace(stdout=b'')
        if command[:3] == ['/usr/bin/defaults', 'delete', NATIVE.MATERIAL_DOMAIN]:
            assert command[3:] == [NATIVE.MATERIAL_KEY]
            del self.values[NATIVE.MATERIAL_KEY]
            return SimpleNamespace(stdout=b'')
        if command[:3] == ['/usr/bin/xcrun', 'swift', '-e']:
            assert 'NSWorkspace.shared.accessibilityDisplayShouldReduceTransparency' in command[3]
            self.native_reads += 1
            if self.failed_native == self.native_reads:
                raise subprocess.TimeoutExpired(command, timeout)
            value = self.values.get(NATIVE.MATERIAL_KEY, False)
            if self.native_mismatch == self.native_reads:
                value = not value
            return SimpleNamespace(stdout=b'true\n' if value else b'false\n')
        raise AssertionError('Unexpected command: ' + repr(command))


class MaterialFixtureTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.output = Path(self.temp.name)
        self.preferences = Preferences()
        for target in (patch.dict(os.environ, ENV, clear=True), patch.object(NATIVE.sys, 'platform', 'darwin'),
                       patch.object(NATIVE.platform, 'machine', return_value='arm64'),
                       patch.object(NATIVE.subprocess, 'run', side_effect=self.preferences.run)):
            target.start()
            self.addCleanup(target.stop)

    def receipt(self):
        return json.loads((self.output / 'material-fixture.json').read_text())

    def test_prepares_before_app_and_restores_typed_true_or_false(self):
        for original, repository, ref in (
                (True, 'jeep-jim/OSMINOG', 'refs/heads/mouse/macos-room-views62'),
                (False, 'jeep-jim/OSMINOG-Releases', 'refs/heads/mouse/publish62-macos-ui')):
            with self.subTest(original=original), patch.dict(os.environ, {
                    'GITHUB_REPOSITORY': repository, 'GITHUB_REF': ref}):
                self.preferences.values[NATIVE.MATERIAL_KEY] = original
                with NATIVE.material_fixture(self.output):
                    self.assertIs(self.preferences.values[NATIVE.MATERIAL_KEY], False)
                    self.assertIs(self.receipt()['prepared']['nativeReducedTransparency'], False)
                    self.assertFalse(self.receipt()['restorationVerified'])
                self.assertIs(self.preferences.values[NATIVE.MATERIAL_KEY], original)
                self.assertEqual(self.preferences.values['unrelatedSetting'], 'retained')
                NATIVE.verify_material_fixture(self.output, EXECUTION)

    def test_restores_key_absence_after_app_failure(self):
        del self.preferences.values[NATIVE.MATERIAL_KEY]
        with self.assertRaisesRegex(RuntimeError, 'actual app failed'):
            with NATIVE.material_fixture(self.output):
                raise RuntimeError('actual app failed')
        self.assertNotIn(NATIVE.MATERIAL_KEY, self.preferences.values)
        self.assertTrue(self.receipt()['restorationVerified'])
        self.assertEqual(self.receipt()['original'], self.receipt()['restored'])

    def test_exact_room_views_candidate_preserves_all_material_guards(self):
        with patch.dict(os.environ, {'GITHUB_REF': 'refs/heads/mouse/macos-room-views62'}):
            with NATIVE.material_fixture(self.output):
                self.assertIs(self.preferences.values[NATIVE.MATERIAL_KEY], False)
            self.assertIs(self.preferences.values[NATIVE.MATERIAL_KEY], True)
            NATIVE.verify_material_fixture(self.output, EXECUTION)

    def test_only_exact_62_source_and_publisher_refs_can_change_material_fixture(self):
        for repository, ref in (
                ('jeep-jim/OSMINOG', 'refs/heads/mouse/ui60-port-retirement'),
                ('jeep-jim/OSMINOG-Releases', 'refs/heads/mouse/publish60-ui'),
                ('jeep-jim/OSMINOG', 'refs/heads/mouse/macos-room-views62-extra'),
                ('jeep-jim/OSMINOG-Releases', 'refs/heads/mouse/publish62-macos-ui-extra'),
                ('jeep-jim/OSMINOG', 'refs/heads/mouse/publish62-macos-ui'),
                ('jeep-jim/OSMINOG-Releases', 'refs/heads/mouse/macos-room-views62')):
            with self.subTest(repository=repository, ref=ref), patch.dict(os.environ, {
                    'GITHUB_REPOSITORY': repository, 'GITHUB_REF': ref}), self.assertRaises(ValueError):
                with NATIVE.material_fixture(self.output):
                    self.fail('Unapproved workflow must not mutate the display fixture')
        self.assertEqual(self.preferences.calls, [])

    def test_partial_defaults_failure_restores_before_propagating(self):
        self.preferences.failed_write = 1
        with self.assertRaises(subprocess.CalledProcessError):
            with NATIVE.material_fixture(self.output):
                self.fail('App must not launch after a failed preference write')
        self.assertIs(self.preferences.values[NATIVE.MATERIAL_KEY], True)
        self.assertTrue(self.receipt()['restorationVerified'])
        with self.assertRaises(ValueError):
            NATIVE.verify_material_fixture(self.output, EXECUTION)

    def test_native_readback_mismatch_refuses_app_and_restores(self):
        self.preferences.native_mismatch = 2
        with self.assertRaisesRegex(ValueError, 'defaults and AppKit'):
            with NATIVE.material_fixture(self.output):
                self.fail('App must not launch while AppKit still reduces transparency')
        self.assertIs(self.preferences.values[NATIVE.MATERIAL_KEY], True)
        self.assertTrue(self.receipt()['restorationVerified'])
        with self.assertRaises(ValueError):
            NATIVE.verify_material_fixture(self.output, EXECUTION)

    def test_native_readback_timeout_restores(self):
        self.preferences.failed_native = 2
        with self.assertRaises(subprocess.TimeoutExpired):
            with NATIVE.material_fixture(self.output):
                self.fail('App must not launch without native readback')
        self.assertIs(self.preferences.values[NATIVE.MATERIAL_KEY], True)
        self.assertTrue(self.receipt()['restorationVerified'])

    def test_failed_restoration_is_not_success(self):
        self.preferences.failed_write = 2
        with self.assertRaises(subprocess.CalledProcessError):
            with NATIVE.material_fixture(self.output):
                pass
        self.assertFalse(self.receipt()['restorationVerified'])
        self.assertIn('restorationError', self.receipt())
        with self.assertRaises(ValueError):
            NATIVE.verify_material_fixture(self.output, EXECUTION)

    def test_invalid_type_or_unapproved_environment_never_mutates(self):
        self.preferences.values[NATIVE.MATERIAL_KEY] = 1
        with self.assertRaisesRegex(ValueError, 'not a Boolean'):
            with NATIVE.material_fixture(self.output):
                self.fail('Non-Boolean baseline must be refused')
        self.assertEqual(self.preferences.writes, 0)
        self.preferences.calls.clear()
        for field, value in [('CI', 'false'), ('GITHUB_ACTIONS', 'false'), ('RUNNER_ENVIRONMENT', 'self-hosted'),
                             ('GITHUB_ACTIONS', ''), ('RUNNER_ENVIRONMENT', ''),
                             ('GITHUB_REPOSITORY', 'someone/else'), ('GITHUB_REF', 'refs/heads/diagnostic')]:
            with self.subTest(field=field), patch.dict(os.environ, {field: value}):
                with self.assertRaises(ValueError):
                    with NATIVE.material_fixture(self.output):
                        self.fail('Unapproved environment must be refused')
        self.assertEqual(self.preferences.calls, [])

    def test_verifier_refuses_incomplete_mistyped_or_other_execution_receipts(self):
        with NATIVE.material_fixture(self.output):
            pass
        original = self.receipt()
        for change in ('prepared', 'restored', 'restorationVerified', 'execution'):
            with self.subTest(change=change):
                value = json.loads(json.dumps(original))
                if change == 'prepared':
                    value[change]['value'] = 0
                elif change == 'restored':
                    value[change]['value'] = False
                elif change == 'execution':
                    value[change]['runId'] = '124'
                else:
                    value[change] = False
                NATIVE.write(self.output / 'material-fixture.json', value)
                with self.assertRaises(ValueError):
                    NATIVE.verify_material_fixture(self.output, EXECUTION)


class GlassPresentationVerification(unittest.TestCase):
    def receipt(self):
        native = {'name': 'write-glass-native.png', 'sha256': 'a' * 64, 'size': 20000, 'width': 1024, 'height': 678,
                  'source': 'macOS screencapture of owned NSWindow', 'windowNumber': 46, 'pid': 100}
        reference = {'name': 'write-glass-shell-reference.png', 'sha256': 'b' * 64, 'size': 30000,
                     'width': 1024, 'height': 678, 'source': 'owned shell capturePage after first native frame', 'webContentsId': 2}
        regions = [{'selector': selector, 'bounds': {'x': 40 + index * 100, 'y': 370, 'width': 80, 'height': 24},
                    'foreground': [230, 235, 240, 255], 'visible': True, 'opacity': 1}
                   for index, selector in enumerate(['#desktop-tray .desk-title strong', '#desk-modes-button'])]
        scene = {'source': 'window:46:0', 'windowNumber': 46, 'pid': 100, 'webContentsId': 2,
                 'bounds': {'x': 0, 'y': 30, 'width': 1024, 'height': 678},
                 'contentBounds': {'x': 0, 'y': 30, 'width': 1024, 'height': 678},
                 'material': {'windowNumber': 46, 'pid': 100, 'captureAlreadyAllowed': True},
                 'ui': {'open': True, 'held': True, 'settled': True, 'viewport': {'width': 1024, 'height': 678}, 'regions': regions}}
        compared = [{**{key: row[key] for key in ('selector', 'bounds', 'foreground')}, 'minimumInk': 16, 'minimumContrast': 16,
                     'referenceInk': 40, 'contrastSamples': 100, 'missingInk': 0, 'contrastMismatches': 0, 'matched': True} for row in regions]
        proof = {'clock': 'node performance.now milliseconds', 'budgetMs': 5000, 'startedAt': 0, 'framesStartedAt': 1, 'framesCompletedAt': 9,
                 'framesSource': 'renderer requestAnimationFrame after settled drawer', 'rendererFrames': [100, 116], 'nativeStartedAt': 10,
                 'nativeCompletedAt': 300, 'shellStartedAt': 310, 'shellCompletedAt': 400, 'finishedAt': 420,
                 'before': scene, 'afterFrames': scene, 'afterNative': scene, 'afterShell': scene, 'native': native, 'reference': reference,
                 'comparison': {'schema': 1, 'source': 'first native frame compared with later opaque shell foreground', 'matched': True,
                                'tolerance': 2, 'viewport': scene['ui']['viewport'], 'scale': {'referenceX': 1, 'referenceY': 1, 'nativeX': 1, 'nativeY': 1}, 'regions': compared}}
        return json.loads(json.dumps({**native, 'reference': reference, 'presentation': proof}))

    def test_final_verifier_accepts_only_bound_first_native_comparison(self):
        value = self.receipt()
        self.assertEqual(NATIVE.verify_glass_presentation(value), value['reference'])

    def test_false_comparison_or_missing_glyphs_cannot_be_overridden_by_true_summary(self):
        for field in ('matched', 'missingInk', 'contrastMismatches', 'referenceInk', 'contrastSamples'):
            value = self.receipt()
            comparison = value['presentation']['comparison']
            if field == 'matched':
                comparison[field] = False
            else:
                comparison['regions'][0][field] = 1 if field in ('missingInk', 'contrastMismatches') else 0
            with self.subTest(field=field), self.assertRaises(ValueError):
                NATIVE.verify_glass_presentation(value)

    def test_owner_original_bytes_geometry_and_capture_order_are_mandatory(self):
        mutations = [lambda value: value['presentation']['before'].update(source='window:47:0'),
                     lambda value: value['presentation']['native'].update(sha256='c' * 64),
                     lambda value: value['presentation']['afterNative']['bounds'].update(width=1440),
                     lambda value: value['presentation'].update(shellStartedAt=1),
                     lambda value: value['presentation'].update(finishedAt=5000),
                     lambda value: value['presentation'].update(rendererFrames=[100, 100]),
                     lambda value: value['presentation']['comparison']['scale'].update(nativeX=2)]
        for mutate in mutations:
            value = self.receipt()
            mutate(value)
            with self.assertRaises(ValueError):
                NATIVE.verify_glass_presentation(value)

    def test_old_unpaired_screenshot_receipt_is_not_visual_foreground_evidence(self):
        value = self.receipt()
        del value['presentation']
        with self.assertRaises(ValueError):
            NATIVE.verify_glass_presentation(value)


class HomeOverviewEvidenceTest(unittest.TestCase):
    def fixture(self):
        layout = {'id': 'desk-5', 'tree': {'axis': 'y', 'ratio': .39, 'a': {'id': 'p2'}, 'b': {'id': 'p3'}},
                  'slots': {'p2': 'a', 'p3': 'b'}, 'pins': {'p2': 'a'}, 'order': ['a', 'b', 'c']}
        view = {'open': True, 'phase': 'open', 'fits': True, 'viewport': {'width': 1024, 'height': 678},
                'tray': {'x': 0, 'y': 0, 'width': 700, 'height': 300},
                'grid': {'display': 'grid', 'columns': ' '.join(['100px'] * 6), 'rows': '75px 75px',
                         'bounds': {'x': 20, 'y': 50, 'width': 625, 'height': 155}},
                'chips': [{'id': 'c'}], 'chipsHidden': False, 'small': [{'pane': 'p2'}, {'pane': 'p3'}],
                'cells': [{'position': i, 'pane': ['p2', 'p3'][i] if i < 2 else '',
                           'id': ['a', 'b'][i] if i < 2 else '', 'empty': i >= 2, 'disabled': False,
                           'aria': 'Window ' + str(i), 'text': 'Owned page' if i < 2 else '', 'image': None,
                           'bounds': {'x': 20 + i % 6 * 105, 'y': 50 + i // 6 * 80, 'width': 100, 'height': 75}}
                          for i in range(12)]}
        return layout, view

    def test_raw_home_capacity_rejects_clipped_unequal_cells_and_placed_duplicates(self):
        layout, view = self.fixture()
        NATIVE.verify_home_capacity(view, layout, ['c'])
        for change in (lambda v: v['cells'][4]['bounds'].update(width=101),
                       lambda v: v['grid']['bounds'].update(height=100),
                       lambda v: v['chips'].append({'id': 'a'}),
                       lambda v: v['cells'][11].update(text='plus'),
                       lambda v: v['cells'][6]['bounds'].update(y=50)):
            changed = copy.deepcopy(view)
            change(changed)
            with self.assertRaises(ValueError):
                NATIVE.verify_home_capacity(changed, layout, ['c'])

    def test_raw_home_creation_rejects_extra_window_recreated_guest_or_changed_pin_geometry(self):
        layout, _ = self.fixture()
        layouts = [{'id': 'desk-' + str(i), 'tree': {'id': 'p1'}, 'slots': {}, 'pins': {}, 'order': []}
                   for i in range(1, 5)] + [layout]
        before = {'active': 'desk-3', 'ids': ['a', 'b', 'c'], 'members': dict.fromkeys(['a', 'b', 'c'], 'desk-5'),
                  'pages': [{'id': 'a', 'webContentsId': 1}, {'id': 'b', 'webContentsId': 2}, {'id': 'c', 'webContentsId': 3}],
                  'layouts': layouts, 'ui': {'desktopId': 'desk-3', 'classic': '', 'homeOpen': False}}
        after = copy.deepcopy(before)
        after.update(active='desk-5', ids=['a', 'b', 'c', 'new'], members={**before['members'], 'new': 'desk-5'},
                     ui={'desktopId': 'desk-5', 'classic': 'new', 'homeOpen': False})
        after['layouts'][-1].update(tree={**layout['tree'], 'b': {'axis': 'x', 'ratio': .5, 'a': {'id': 'p3'}, 'b': {'id': 'p1'}}},
                                    slots={**layout['slots'], 'p1': 'new'}, order=layout['order'] + ['new'])
        value = {'before': before, 'after': after, 'created': {'id': 'new', 'desk': 'desk-5', 'pane': 'p1', 'position': 11},
                 'tab': {'id': 'new', 'internal': True, 'url': 'mouse://start', 'lane': 'main'}}
        NATIVE.verify_home_creation(value, 'desk-5', 'desk-3')
        for change in (lambda v: v['after']['ids'].append('extra'),
                       lambda v: v['after']['pages'][0].update(webContentsId=9),
                       lambda v: v['after']['layouts'][-1].update(pins={}),
                       lambda v: v['after']['layouts'][-1].update(tree={**layout['tree'], 'a': {'axis': 'x', 'ratio': .5, 'a': {'id': 'p2'}, 'b': {'id': 'p1'}}})):
            changed = copy.deepcopy(value)
            change(changed)
            with self.assertRaises(ValueError):
                NATIVE.verify_home_creation(changed, 'desk-5', 'desk-3')


class CorrectionGridTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location('mouse662_correction_grid', Path(__file__).with_name('mouse662-notebook-native.py'))
        cls.native = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.native)

    def fixture(self, with_host=False):
        pages = []
        for index in range(2):
            bounds = {'x': index * 515, 'y': 74, 'width': 509, 'height': 569}
            pages.append({'id': 'owned-'+str(index), 'webContentsId': index+3, 'bounds': dict(bounds), 'cachedBounds': dict(bounds),
                          'visible': True, 'parentBounds': None, 'parentVisible': True, 'attached': True,
                          'page': {'url': 'http://127.0.0.1:49283/owned-profile', 'timeOrigin': 1796617729674.4+index,
                                   'width': 509, 'height': 569, 'scrollX': 0, 'scrollY': 0}})
        for index in (0, 1) if with_host else (1,):
            pages[index]['parentBounds'] = dict(pages[index]['bounds'])
            pages[index]['bounds'].update(x=0, y=0)
        return {'ui': {'desktopId': 'desk-3', 'theme': 'dark', 'appearance': {'paneMode': 'rounded', 'whiteTone': 55},
                       'tree': {'axis': 'x', 'ratio': .5, 'a': {'id': 'p1'}, 'b': {'id': 'p2'}},
                       'slots': {'p1': 'owned-0', 'p2': 'owned-1'}, 'active': 'p1', 'classic': ''},
                'ids': ['owned-0', 'owned-1', 'owned-background'], 'pages': pages}

    def test_actual_failure_geometry_accepts_only_identity_host_and_retains_raw_observations(self):
        # Source run 47748512468 changed only these two raw topology fields.
        before, after = self.fixture(), self.fixture(True)
        raw = copy.deepcopy((before, after))
        self.assertNotEqual(before, after)
        self.assertIsNone(before['pages'][0]['parentBounds'])
        self.assertEqual(before['pages'][0]['bounds']['y'], 74)
        self.assertEqual(after['pages'][0]['bounds']['y'], 0)
        self.native.validate_correction_grid(before, after)
        for value in (before, after):
            self.native.validate_correction_grid(value, copy.deepcopy(value))
        geometry = self.native.correction_grid_geometry(after)['pages'][0]
        self.assertEqual(geometry['bounds'], before['pages'][0]['bounds'])
        self.assertEqual(geometry['visibleBounds'], before['pages'][0]['bounds'])
        self.assertEqual((before, after), raw)

    def test_displaced_clipped_resized_hidden_detached_and_replaced_pages_fail(self):
        changes = [
            ('parent shift', lambda p: p['parentBounds'].update(y=75)),
            ('child shift', lambda p: p['bounds'].update(y=1)),
            ('compensating offset', lambda p: (p['parentBounds'].update(y=75), p['bounds'].update(y=-1))),
            ('offset inside larger host', lambda p: (p['parentBounds'].update(y=73, height=571), p['bounds'].update(y=1))),
            ('smaller clip', lambda p: p['parentBounds'].update(height=568)),
            ('larger host', lambda p: p['parentBounds'].update(height=570)),
            ('actual pane shifted with cache', lambda p: (p['parentBounds'].update(y=75), p['cachedBounds'].update(y=75))),
            ('actual pane resized with cache and viewport', lambda p: (p['bounds'].update(width=508), p['parentBounds'].update(width=508),
                                                                     p['cachedBounds'].update(width=508), p['page'].update(width=508))),
            ('stale cache', lambda p: p['cachedBounds'].update(y=75)),
            ('guest viewport', lambda p: p['page'].update(height=568)),
            ('hidden view', lambda p: p.update(visible=False)), ('hidden parent', lambda p: p.update(parentVisible=False)),
            ('detached view', lambda p: p.update(attached=False)), ('replacement WebContents', lambda p: p.update(webContentsId=99)),
            ('replacement page', lambda p: p.update(id='replacement')), ('navigation', lambda p: p['page'].update(url='http://127.0.0.1/changed')),
            ('reload', lambda p: p['page'].update(timeOrigin=1)), ('horizontal scroll', lambda p: p['page'].update(scrollX=1)),
            ('vertical scroll', lambda p: p['page'].update(scrollY=1)),
        ]
        for name, change in changes:
            before, after = self.fixture(), self.fixture(True)
            change(after['pages'][0])
            with self.subTest(name=name), self.assertRaises(ValueError):
                self.native.validate_correction_grid(before, after)
        for change in (lambda v: v['ui'].update(active='p2'), lambda v: v['ui']['slots'].update(p1='owned-1'),
                       lambda v: v['ids'].append('replacement'), lambda v: v['pages'].reverse(),
                       lambda v: v['pages'][0].update(observedMetadata='unexpected')):
            before, after = self.fixture(), self.fixture(True)
            change(after)
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.native.validate_correction_grid(before, after)
        for with_host in (False, True):
            before = self.fixture(with_host)
            after = copy.deepcopy(before)
            after['pages'][0]['page']['scrollY'] = 1
            with self.subTest(with_host=with_host), self.assertRaises(ValueError):
                self.native.validate_correction_grid(before, after)


class CorrectionCompositeTest(unittest.TestCase):
    def test_composite_requires_actual_computed_field_pixels_and_unchanged_binding(self):
        spec = importlib.util.spec_from_file_location('mouse662_correction_composite', Path(__file__).with_name('mouse662-notebook-native.py'))
        native = importlib.util.module_from_spec(spec); spec.loader.exec_module(native)
        def paint(color):
            return [{'background': color, 'opacity': '1', 'visibility': 'visible', 'display': 'block',
                     'filter': 'none', 'backdropFilter': 'none', 'mixBlendMode': 'normal'}]
        first = {'native': {'shellZoom': 1, 'shellTop': True}, 'guest': {'paint': paint('rgb(17, 41, 63)')},
                 'shell': {'theme': 'dark', 'quickOverlay': True, 'rect': {'x': 10, 'y': 10, 'width': 170, 'height': 100},
                           'suggestion': {'token': 'owned-first', 'pageId': 'owned-page', 'anchor': {'field': {'x': 10, 'y': 120, 'width': 170, 'height': 40}}},
                           'paint': paint('rgb(74, 53, 103)'),
                           'style': {'accept': {'rect': {'x': 80, 'y': 70, 'width': 40, 'height': 25}, 'paint': paint('rgb(142, 200, 165)')},
                                     'reject': {'rect': {'x': 130, 'y': 70, 'width': 40, 'height': 25}, 'paint': paint('rgb(223, 177, 137)')}}}}
        for name in ('accept', 'reject'):
            first['shell']['style'][name]['paint'][0]['backdropFilter'] = 'blur(14px) saturate(1.15)'
        before = {'snapshot': first, 'window': {'bounds': {'x': 0, 'y': 31, 'width': 200, 'height': 180}, 'content': {'x': 0, 'y': 31}}}
        bitmap = {'width': 200, 'height': 180, 'data': bytearray([0, 0, 0, 255] * (200*180))}
        empty = native.correction_composite_pixels(bitmap, before, copy.deepcopy(before), first)
        for point in empty['points']:
            for sample in point['samples']:
                at = (sample['y']*200+sample['x'])*4
                bitmap['data'][at:at+4] = bytes(point['expected'])
        self.assertTrue(native.correction_composite_pixels(bitmap, before, copy.deepcopy(before), first)['accepted'])
        for owner, key in (('shell', 'quickOverlay'), ('native', 'shellTop')):
            for value in (False, None, 'true'):
                early = copy.deepcopy(before)
                early['snapshot'][owner][key] = value
                with self.subTest(owner=owner, value=value), self.assertRaisesRegex(ValueError, 'compositor is not ready'):
                    native.correction_composite_pixels(bitmap, early, copy.deepcopy(early), early['snapshot'])
        for property_name, value, ancestor in (
                ('background', 'rgba(142, 200, 165, 0.5)', False),
                ('backdropFilter', 'blur(14px)', True),
                ('filter', 'invert(1)', False), ('filter', 'invert(1)', True),
                ('opacity', '0.5', False), ('opacity', '0.5', True), ('mixBlendMode', 'multiply', False)):
            changed = copy.deepcopy(before)
            chain = changed['snapshot']['shell']['style']['accept']['paint']
            if ancestor:
                chain.append(paint('rgb(0, 0, 0)')[0])
            chain[-1 if ancestor else 0][property_name] = value
            with self.subTest(property=property_name, ancestor=ancestor), self.assertRaises(ValueError):
                native.correction_composite_pixels(bitmap, changed, copy.deepcopy(changed), changed['snapshot'])
        sample = empty['points'][1]['samples'][0]; at = (sample['y']*200+sample['x'])*4
        bitmap['data'][at] += 3
        self.assertFalse(native.correction_composite_pixels(bitmap, before, copy.deepcopy(before), first)['accepted'])
        bitmap['data'][at] -= 3
        field = empty['points'][-1]
        self.assertEqual(field['expected'], [17, 41, 63, 255])
        for sample in field['samples']:
            at = (sample['y']*200+sample['x'])*4
            bitmap['data'][at:at+4] = bytes([255, 255, 255, 255])
        missing = native.correction_composite_pixels(bitmap, before, copy.deepcopy(before), first)
        self.assertFalse(missing['accepted']); self.assertTrue(all(point['matched'] for point in missing['points'][:-1]))
        stale = copy.deepcopy(before); stale['snapshot']['shell']['suggestion']['token'] = 'new-proposal'
        with self.assertRaises(ValueError):
            native.correction_composite_pixels(bitmap, before, stale, first)
        filtered = copy.deepcopy(before); filtered['snapshot']['guest']['paint'][0]['filter'] = 'invert(1)'
        with self.assertRaises(ValueError):
            native.correction_composite_pixels(bitmap, filtered, filtered, filtered['snapshot'])


class NotebookGeometryTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location('mouse662_notebook_geometry', Path(__file__).with_name('mouse662-notebook-native.py'))
        cls.native = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.native)

    def fixture(self):
        original = {'x': 122, 'y': 24.5, 'width': 780, 'height': 560}
        resized = {**original, 'width': 748, 'height': 536}
        moved = {**resized, 'x': 138, 'y': 36.5}
        persisted = {**moved, 'y': 37}
        return {'beforeDrag': original, 'resized': resized, 'moved': moved,
                'restored': {'rect': dict(moved)}, 'persistedRect': dict(persisted)}, persisted

    def test_half_pixel_dom_remains_raw_but_durable_and_restarted_rect_match_exact_js_rounding(self):
        notebook, persisted = self.fixture()
        before = copy.deepcopy(notebook)
        self.assertEqual(self.native.validate_notebook_geometry(notebook, dict(persisted), dict(persisted)), persisted)
        self.assertEqual(notebook, before)
        self.assertEqual(notebook['moved']['y'], 36.5)

    def test_wrong_durable_or_restarted_coordinates_are_not_rounded_or_tolerated(self):
        notebook, persisted = self.fixture()
        for wrong_y in (36, 36.5, 37.01, 38):
            wrong = {**persisted, 'y': wrong_y}
            for receipt, saved, restarted in (
                    ({**notebook, 'persistedRect': wrong}, persisted, persisted),
                    (notebook, wrong, persisted), (notebook, persisted, wrong)):
                with self.subTest(y=wrong_y, saved=saved, restarted=restarted), self.assertRaises(ValueError):
                    self.native.validate_notebook_geometry(receipt, saved, restarted)
        changed = copy.deepcopy(notebook)
        changed['restored']['rect']['y'] = 37
        with self.assertRaises(ValueError):
            self.native.validate_notebook_geometry(changed, persisted, persisted)


if __name__ == '__main__':
    unittest.main()

