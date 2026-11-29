"""Synthetic orchestration rejection tests; no native package is run here."""
import importlib.util
import copy
from contextlib import redirect_stdout
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from test_mouse637_upgrade import Clock, completed_native_exits, sharing_error
from test_mouse637_keychain import FakeSecurity

spec = importlib.util.spec_from_file_location('mouse637_button', Path(__file__).with_name('mouse-637-update-button.py'))
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)


def completed_update_exits():
    return {**completed_native_exits(), 'native': {'pid': 303, 'exitCode': 0, 'result': {
        'ok': True, 'oldProcess': {'pid': 404}, 'oldExit': {'code': 0, 'signal': None},
        'oldLifecycle': {'exitSaved': True, 'quit': True},
        'newProcess': {'ok': True, 'terminationUsed': False, 'process': {'pid': 505},
                       'exit': {'exitCode': 0, 'observed': True, 'graceful': True, 'terminationUsed': False}},
        'newLifecycle': {'exitSaved': True, 'quit': True}}}}


class ButtonMainCleanupTests(unittest.TestCase):
    def execute(self, *, failures=1, code=32, body_error=None, mutate=None):
        original = tempfile.TemporaryDirectory._rmtree
        clock, error, owned_paths, attempts, marker_deleted = Clock(), sharing_error(code), [], [], []
        class Capture(io.StringIO):
            def write(self, value):
                if B.MARKERS['win32'] in value:
                    marker_deleted.append(bool(owned_paths) and not owned_paths[0].exists())
                return super().write(value)
        log = Capture()
        def remove(name, **kwargs):
            attempts.append(name)
            if failures is None or len(attempts) <= failures:
                raise error
            return original(name, **kwargs)
        def transition(_candidate, owned, _output, _node, facts, *, baseline_kind):
            self.assertEqual(baseline_kind, 'current')
            owned_paths.append(owned)
            (owned / 'Mouse Browser.exe').write_bytes(b'owned fixture; never executed')
            facts.update(completed_update_exits())
            if mutate is not None:
                mutate(facts)
            if body_error is not None:
                raise body_error
        with tempfile.TemporaryDirectory() as parent:
            output, caught = Path(parent), None
            with patch.dict(os.environ, {'CI': 'true', 'RUNNER_TEMP': parent}), \
                 patch.object(B.sys, 'platform', 'win32'), patch.object(B.platform, 'machine', return_value='AMD64'), \
                 patch.object(B.Path, 'cwd', return_value=output), patch.object(B, 'candidate_identity', return_value={}), \
                 patch.object(B.shutil, 'which', return_value='synthetic-node'), \
                 patch.object(B.subprocess, 'run', return_value=SimpleNamespace(returncode=0)), \
                 patch.object(B, 'transition', side_effect=transition), \
                 patch.object(B.U.time, 'monotonic', side_effect=clock.monotonic), \
                 patch.object(B.U.time, 'sleep', side_effect=clock.sleep), \
                 patch.object(tempfile.TemporaryDirectory, '_rmtree', side_effect=remove), redirect_stdout(log):
                try:
                    B.main([str(output / 'Mouse-Browser-6.0.44-Windows-x64.exe')])
                except BaseException as raised:
                    caught = raised
            report = json.loads((output / 'mouse-637-update-button.json').read_text())
            self.assertTrue(owned_paths[0].name.startswith('mouse637-button-'))
            return SimpleNamespace(report=report, error=caught, expectedError=body_error or error,
                                   removed=not owned_paths[0].exists(), attempts=len(attempts),
                                   elapsed=clock.now, waits=clock.waits, log=log.getvalue(), markerDeleted=marker_deleted)

    def test_transient_sharing_violation_really_deletes_before_final_marker(self):
        result = self.execute()
        self.assertIsNone(result.error)
        self.assertTrue(result.removed)
        self.assertTrue(result.report['ok'])
        self.assertTrue(result.report['cleanup']['nativeExitsVerified'])
        self.assertEqual(result.attempts, 2)
        self.assertEqual(result.markerDeleted, [True])

    def test_persistent_sharing_violation_is_bounded_and_has_no_pass_marker(self):
        result = self.execute(failures=None)
        self.assertIs(result.error, result.expectedError)
        self.assertEqual(result.elapsed, 10.0)
        self.assertFalse(result.removed)
        self.assertFalse(result.report['ok'])
        self.assertFalse(result.report['cleanup']['ok'])
        self.assertEqual(result.markerDeleted, [])
        self.assertNotIn(B.MARKERS['win32'], result.log)

    def test_other_cleanup_error_fails_immediately(self):
        result = self.execute(failures=None, code=5)
        self.assertEqual(result.attempts, 1)
        self.assertEqual(result.waits, [])
        self.assertFalse(result.report['ok'])
        self.assertIs(result.error, result.expectedError)
        self.assertNotIn(B.MARKERS['win32'], result.log)

    def test_native_body_failure_is_not_hidden_by_cleanup_success_or_failure(self):
        def incomplete(facts):
            del facts['newRead']
            facts['native']['exitCode'] = 1
            facts['native']['result']['ok'] = False
        for failures in (0, None):
            with self.subTest(failures=failures):
                body = RuntimeError('actual native updater failure')
                result = self.execute(failures=failures, body_error=body, mutate=incomplete)
                self.assertIs(result.error, body)
                self.assertFalse(result.report['ok'])
                self.assertEqual(result.report['error']['message'], str(body))
                self.assertEqual(result.attempts, 1)
                self.assertEqual(result.waits, [])
                self.assertEqual(result.removed, failures == 0)
                self.assertNotIn(B.MARKERS['win32'], result.log)

    def test_missing_malformed_or_forced_native_update_exit_never_allows_retry(self):
        cases = [(('native',), None), (('native', 'pid'), 0), (('native', 'exitCode'), False),
                 (('native', 'result', 'ok'), False), (('native', 'result', 'oldExit'), None),
                 (('native', 'result', 'oldExit', 'code'), 1),
                 (('native', 'result', 'newProcess', 'ok'), False),
                 (('native', 'result', 'newProcess', 'terminationUsed'), True),
                 (('native', 'result', 'newProcess', 'process', 'pid'), 0),
                 (('native', 'result', 'newProcess', 'exit', 'exitCode'), 1),
                 (('native', 'result', 'newProcess', 'exit', 'observed'), False),
                 (('native', 'result', 'newProcess', 'exit', 'graceful'), False),
                 (('native', 'result', 'newProcess', 'exit', 'terminationUsed'), True),
                 (('native', 'result', 'oldLifecycle', 'quit'), False),
                 (('native', 'result', 'newLifecycle', 'exitSaved'), False)]
        for path, value in cases:
            with self.subTest(path=path, value=value):
                def mutate(facts):
                    target = facts
                    for key in path[:-1]:
                        target = target[key]
                    target[path[-1]] = value
                result = self.execute(failures=None, mutate=mutate)
                self.assertEqual(result.attempts, 1)
                self.assertEqual(result.waits, [])
                self.assertFalse(result.report['ok'])
                self.assertFalse(result.report['cleanup']['nativeExitsVerified'])
                self.assertNotIn(B.MARKERS['win32'], result.log)


class ActualButtonWrapperTests(unittest.TestCase):
    def test_current_and_retained_windows_baselines_are_exact_and_disjoint(self):
        root = Path(__file__).resolve().parents[1] / 'docs/desktop/evidence'
        current = json.loads((root / 'mouse646-windows-public-release.json').read_text(encoding='utf-8'))
        retained = json.loads((root / 'mouse645-public-release.json').read_text(encoding='utf-8'))
        assets = json.loads((root / 'mouse645-published-assets.json').read_text(encoding='utf-8'))
        self.assertEqual((current['status'], retained['status']), ('PASS', 'PUBLIC_VERIFIED'))
        now, before = B.baseline_selection('win32'), B.baseline_selection('win32', 'retained45')
        self.assertEqual((now['version'], now['source']), (current['version'], current['source']))
        self.assertEqual(now['package'], {key: current['package'][key] for key in ('name', 'tag', 'size', 'sha256')})
        self.assertEqual((before['version'], before['source']), (retained['version'], retained['source']['head']))
        self.assertEqual(B.U.baseline_url(before['package']), assets['windows']['feed']['url'])
        self.assertEqual((before['package']['size'], 'sha256:' + before['package']['sha256']),
                         (assets['windows']['feed']['size'], assets['windows']['feed']['digest']))
        self.assertEqual(before['prefix'], 'mouse-647-retained-645-update-button')
        self.assertEqual(before['marker'], 'MOUSE_647_RETAINED_645_TO_647_UPDATE_BUTTON_PASS')
        self.assertNotEqual(now['prefix'], before['prefix'])
        for platform, kind in [('darwin', 'retained45'), ('linux', 'retained45'), ('win32', 'retained46'), ('win32', '6.0.45')]:
            with self.assertRaises(RuntimeError):
                B.baseline_selection(platform, kind)

    def test_each_windows_route_uses_its_own_writer_native_config_and_fresh_reader(self):
        helper = Path(__file__).with_name('mouse-637-profile-upgrade.cjs').resolve()
        validate_probe = """const assert=require('node:assert/strict');
const helper=require(process.argv[1]),input=JSON.parse(process.argv[2]);
assert.equal(helper.reportPrefix(input,'win32'),input.reportPrefix);
assert.equal(helper.validateProfileVersion(input.version,'win32'),input.version);"""
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            for kind, previous in [('current', '6.0.46'), ('retained45', '6.0.45')]:
                with self.subTest(kind=kind):
                    root = output / kind; root.mkdir()
                    facts, probes, configs = {}, [], []
                    selected = B.baseline_selection('win32', kind)
                    def probe(_node, _exe, _profile, _state, _output, _env, mode, version, prefix, _format):
                        # Run the real consumer guards on the producer's actual
                        # arguments; a stub-only probe missed this boundary.
                        subprocess.run(['node', '-e', validate_probe, str(helper),
                                        json.dumps({'reportPrefix': prefix, 'version': version})],
                                       check=True, timeout=10)
                        probes.append((mode, version, prefix))
                        return {'result': {'pid': 101 if mode == 'write' else 202, 'profile': {'retained': kind}}}
                    def native(_node, config, _env, _output):
                        configs.append(config)
                        return {'result': {'ok': True}}
                    installer = SimpleNamespace(install=lambda *_: {'fixtureOnly': True})
                    with patch.object(B.sys, 'platform', 'win32'), patch.object(B.U, 'VERSION', '6.0.47'), \
                         patch.object(B.U, 'package_identity', return_value={'name': 'synthetic candidate'}), \
                         patch.object(B.U, 'download_baseline', return_value=root / 'old.exe') as download, \
                         patch.object(B.U, 'sibling', return_value=installer), patch.object(B.U, 'probe', side_effect=probe), \
                         patch.object(B, 'candidate_identity', return_value={'version': '6.0.47'}), \
                         patch.object(B, 'native', side_effect=native):
                        B.transition(root / 'new.exe', root, output, 'synthetic-node', facts, baseline_kind=kind)
                    download.assert_called_once_with(selected['package'], root)
                    prefix = selected['prefix'] + '-profile'
                    self.assertEqual(probes, [('write', previous, prefix), ('read', '6.0.47', prefix)])
                    self.assertEqual(len(configs), 1)
                    config = configs[0]
                    self.assertEqual((config['fromVersion'], config['version'], config['baselineKind']), (previous, '6.0.47', kind))
                    self.assertEqual(config['reportPrefix'], selected['prefix'] + '-native')
                    self.assertEqual(config['baseline']['source'], selected['source'])
                    self.assertEqual(config['baseline']['sha256'], selected['package']['sha256'])
                    self.assertEqual((facts['fromVersion'], facts['profilePrefix']), (previous, prefix))
                    self.assertTrue(facts['ok']); self.assertTrue(facts['differentProcesses'])
                    self.assertTrue(facts['ownerSentinel']['preserved'])

    def test_native_profile_prefix_remains_exact_and_retained_windows_only(self):
        helper = Path(__file__).with_name('mouse-637-profile-upgrade.cjs').resolve()
        retained = B.baseline_selection('win32', 'retained45')['prefix'] + '-profile'
        script = """const assert=require('node:assert/strict');
const {reportPrefix}=require(process.argv[1]),retained=process.argv[2];
assert.equal(reportPrefix({reportPrefix:retained},'win32'),retained);
for(const platform of ['darwin','linux','freebsd'])
 assert.throws(()=>reportPrefix({reportPrefix:retained},platform),/Unexpected native profile report prefix/);
for(const prefix of [retained+'-write',retained+'-read',retained+'-native',retained+'-deb',retained+'-appimage',
 '../'+retained,retained+'/../mouse-637-upgrade',retained+'\\\\escape',retained+'\\u0000',
 retained.replace('retained-645','retained-646'),retained.replace('647','648')])
 for(const platform of ['win32','darwin','linux'])
  assert.throws(()=>reportPrefix({reportPrefix:prefix},platform));
for(const platform of ['win32','darwin']){
 assert.equal(reportPrefix({},platform),'mouse-637-upgrade');
 for(const prefix of ['mouse-637-upgrade','mouse-637-update-button-profile']){
  assert.equal(reportPrefix({reportPrefix:prefix},platform),prefix);
  assert.throws(()=>reportPrefix({reportPrefix:prefix+'-appimage'},platform));
 }
}
for(const base of ['mouse-637-upgrade','mouse-637-update-button-profile'])
 for(const format of ['deb','appimage']){
  const prefix=base+'-'+format;
  assert.equal(reportPrefix({reportPrefix:prefix,packageFormat:format},'linux'),prefix);
  assert.throws(()=>reportPrefix({reportPrefix:prefix,packageFormat:format==='deb'?'appimage':'deb'},'linux'));
 }"""
        subprocess.run(['node', '-e', script, str(helper), retained], check=True, timeout=10)

    def test_platform_version_name_and_canonical_download_are_exact(self):
        identity = {'size': 60000000, 'sha256': 'a' * 64}
        for platform, suffix, tag in [('darwin', 'mac-arm64.dmg', 'quadro-macos-v6.0.47-arm64'),
                                      ('win32', 'Windows-x64.exe', 'mouse-windows-v6.0.47-x64'),
                                      ('linux', 'Linux-x64.AppImage', 'mouse-linux-v6.0.44-x64')]:
            target_version = B.U.CURRENT_VERSIONS[platform]
            name = 'Mouse-Browser-' + target_version + '-' + suffix
            with patch.object(B.U, 'package_identity', return_value={'name': name, **identity}):
                actual = B.candidate_identity(Path('/owned') / name, platform)
                self.assertEqual(actual['url'], 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/' + tag + '/' + name)
                self.assertEqual(actual['sha256'], identity['sha256'])
                for wrong in [name.replace(target_version, '6.0.41'), 'other-' + name, name + '.zip']:
                    with self.assertRaises(RuntimeError):
                        B.candidate_identity(Path('/owned') / wrong, platform)

    def test_mac_existing_default_profile_is_never_opened_or_rewritten(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            profile = root / 'Library/Application Support/Trader OS'
            profile.mkdir(parents=True)
            owned = profile / 'workspace.json'; owned.write_bytes(b'prior user bytes')
            with patch.object(B.sys, 'platform', 'darwin'), patch.object(B.Path, 'home', return_value=root), \
                 patch.object(B.U, 'package_identity', return_value={}), \
                 patch.object(B.U, 'download_baseline', return_value=root / 'old.dmg'), \
                 patch.object(B.U, 'mac_install') as install, patch.object(B.U, 'probe') as probe:
                with self.assertRaisesRegex(RuntimeError, 'existing updater profile'):
                    B.transition(root / 'new.dmg', root, root, 'synthetic-node', {})
            install.assert_not_called(); probe.assert_not_called()
            self.assertEqual(owned.read_bytes(), b'prior user bytes')

    def test_actual_button_failure_never_runs_a_passing_read_or_deletes_diagnostics(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            profiles = []
            def probe(_node, _exe, profile, _state, _output, _env, mode, *_):
                self.assertEqual(mode, 'write')
                profile.mkdir(exist_ok=True); (profile / 'workspace.json').write_bytes(b'actual write fixture')
                profiles.append(profile)
                return {'result': {'pid': 100, 'profile': {'synthetic': True}}}
            with patch.object(B.sys, 'platform', 'linux'), patch.object(B.U, 'package_identity', return_value={}), \
                 patch.object(B.U, 'download_baseline', return_value=root / 'old.AppImage'), \
                 patch.object(B.U, 'appimage_replace', return_value={}), patch.object(B.U, 'probe', side_effect=probe) as probes, \
                 patch.object(B, 'candidate_identity', return_value={}), patch.object(B, 'native', side_effect=RuntimeError('native installer failure')):
                facts = {}
                with self.assertRaisesRegex(RuntimeError, 'native installer failure'):
                    B.transition(root / 'new.AppImage', root, root, 'synthetic-node', facts)
            self.assertEqual(probes.call_count, 1)
            self.assertFalse(facts['ok'])
            self.assertNotIn('newRead', facts)
            self.assertEqual((profiles[0] / 'workspace.json').read_bytes(), b'actual write fixture')
            self.assertTrue((profiles[0] / 'mouse637-update-owner.txt').is_file())

    def test_changed_profile_after_successful_native_install_still_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            def probe(_node, _exe, profile, _state, _output, _env, mode, *_):
                if mode == 'write':
                    profile.mkdir(exist_ok=True); (profile / 'workspace.json').write_bytes(b'actual write fixture')
                return {'result': {'pid': 100 if mode == 'write' else 101, 'profile': {'value': mode}}}
            with patch.object(B.sys, 'platform', 'linux'), patch.object(B.U, 'package_identity', return_value={}), \
                 patch.object(B.U, 'download_baseline', return_value=root / 'old.AppImage'), \
                 patch.object(B.U, 'appimage_replace', return_value={}), patch.object(B.U, 'probe', side_effect=probe), \
                 patch.object(B, 'candidate_identity', return_value={}), patch.object(B, 'native', return_value={'result': {'ok': True}}):
                facts = {}
                with self.assertRaisesRegex(RuntimeError, 'retain the real636 profile'):
                    B.transition(root / 'new.AppImage', root, root, 'synthetic-node', facts)
            self.assertFalse(facts['ok'])


def completed_mac_update(config):
    old_pid, new_pid = 404, 505
    return {'pid': 303, 'exitCode': 0, 'result': {
        'ok': True, 'platform': 'darwin',
        'oldProcess': {'pid': old_pid, 'executable': config['executable'], 'profile': config['profile']},
        'oldExit': {'code': 0, 'signal': None}, 'oldLifecycle': {'exitSaved': True, 'quit': True},
        'newProcess': {'ok': True, 'terminationUsed': False, 'expectedExecutable': config['executable'],
                       'profile': config['profile'], 'process': {'pid': new_pid, 'sameUser': True,
                       'executable': config['executable'], 'identity': {'pid': new_pid, 'uid': os.getuid(), 'started': 'synthetic birth'}},
                       'exit': {'exitCode': None, 'observed': True, 'graceful': True, 'terminationUsed': False}},
        'newLifecycle': {'exitSaved': True, 'quit': True}}}


@unittest.skipUnless(os.name == 'posix', 'POSIX ownership and signal fixture; no native Mac app is run')
class MacKeychainUpdateTests(unittest.TestCase):
    def run_transition(self, *, native_error=None, missing_lifecycle=False, bad_writer=False,
                       restore_error=False, read_error=False, bad_reader=False, reused_pid=False,
                       changed_profile=False):
        events, facts, backend, caught, selections = [], {}, FakeSecurity(), None, []
        class Scope(B.K.OwnedTestKeychain):
            def __enter__(scope):
                value = super().__enter__(); events.append('keychain-entered'); return value
            def processes_started(scope):
                super().processes_started(); events.append('processes-started')
            def confirm_processes_exited(scope):
                super().confirm_processes_exited(); events.append('processes-confirmed')
            def __exit__(scope, *args):
                events.append('restore-start')
                result = super().__exit__(*args); events.append('restore-finished'); return result
        active = []
        class Processes:
            def snapshot(self):
                events.append('process-scan')
                return list(active)
            def signal(self, row, signal_):
                events.append('signal-' + signal_.name)
                active.remove(row)
                return 'sent'
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve(); home = root / 'home'; home.mkdir()
            executable = root / 'Applications/Mouse Browser.app/Contents/MacOS/Mouse Browser'
            executable.parent.mkdir(parents=True); executable.write_bytes(b'synthetic native target; never executed')
            (root / 'mouse-644-branding-updated.json').write_text('{}')
            def probe(_node, _exe, profile, _state, _output, _env, mode, *_):
                events.append(mode)
                self.assertEqual(backend.state, {'default': str(backend.created), 'search': [str(backend.created)]})
                self.assertTrue(backend.created.exists())
                selections.append(copy.deepcopy(backend.state))
                if mode == 'read':
                    if read_error:
                        raise RuntimeError('fresh profile read failed')
                failed_exit = (mode == 'write' and bad_writer) or (mode == 'read' and bad_reader)
                pid = 101 if mode == 'write' else 404 if reused_pid else 202
                return {'result': {'ok': True, 'pid': pid, 'profile': {'same': not (mode == 'read' and changed_profile)},
                        'nativeExit': {'code': 1 if failed_exit else 0, 'signal': None}}}
            def native(_node, config, _env, _output):
                events.append('native')
                self.assertEqual(backend.state, {'default': str(backend.created), 'search': [str(backend.created)]})
                selections.append(copy.deepcopy(backend.state))
                if native_error is not None:
                    active.append({'pid': 404, 'uid': os.getuid(), 'started': 'synthetic birth', 'executable': str(executable)})
                    raise native_error
                result = completed_mac_update(config)
                if missing_lifecycle:
                    del result['result']['newLifecycle']
                if restore_error:
                    backend.fail = 'restore-default'
                return result
            env = {'CI': 'true', 'GITHUB_ACTIONS': 'true', 'RUNNER_OS': 'macOS', 'RUNNER_TEMP': str(root)}
            with patch.dict(os.environ, env), patch.object(B.sys, 'platform', 'darwin'), \
                 patch.object(B.Path, 'home', return_value=home), patch.object(B.U, 'package_identity', return_value={}), \
                 patch.object(B.U, 'download_baseline', return_value=root / 'old.dmg'), \
                 patch.object(B.U, 'mac_install', return_value=executable), patch.object(B.U, 'probe', side_effect=probe), \
                 patch.object(B, 'candidate_identity', return_value={}), patch.object(B, 'native', side_effect=native), \
                 patch.object(B, 'MacOwnedUpdateProcesses', return_value=Processes()), \
                 patch.object(B.K, 'OwnedTestKeychain', side_effect=lambda receipt: Scope(receipt, backend=backend)), \
                 patch.object(B.subprocess, 'run', return_value=SimpleNamespace(returncode=0)):
                try:
                    B.transition(root / 'new.dmg', root, root, 'synthetic-node', facts)
                except BaseException as error:
                    caught = error
                exits_verified = B.native_update_exits_verified(facts)
            retained = backend.created is not None and backend.created.exists()
            return SimpleNamespace(events=events, facts=facts, error=caught, retained=retained,
                                   backend=backend, exitsVerified=exits_verified, selections=selections)

    def test_writer_native_update_and_fresh_read_share_one_keychain_until_all_four_exit(self):
        row = self.run_transition()
        self.assertIsNone(row.error)
        self.assertTrue(row.facts['ok']); self.assertTrue(row.exitsVerified)
        self.assertTrue(row.facts['keychain']['ok'])
        self.assertTrue(row.facts['keychainNativeExit']['ownedBundleEmpty'])
        self.assertEqual(row.facts['keychainScope'], {'enabled': True,
            'boundary': 'oldWrite -> native45 -> native47 -> newRead',
            'oldWriteInsideScope': True, 'newReadBeforeRestore': True})
        self.assertTrue(row.facts['keychainNativeExit']['profileNativeExitsVerified'])
        self.assertTrue(row.facts['keychainNativeExit']['fourDistinctNativeProcessesVerified'])
        order = ['keychain-entered', 'processes-started', 'write', 'native', 'read',
                 'processes-confirmed', 'restore-start', 'restore-finished']
        self.assertEqual([value for value in row.events if value in order], order)
        self.assertEqual(len(row.selections), 3)
        self.assertTrue(all(selection == row.selections[0] for selection in row.selections))
        self.assertNotEqual(row.selections[0], row.backend.original)
        self.assertEqual(row.backend.state, row.backend.original)
        self.assertFalse(row.retained)

    def test_bad_writer_exit_never_runs_native_or_authorizes_keychain_removal(self):
        row = self.run_transition(bad_writer=True)
        self.assertIn('writer must exit normally', str(row.error))
        self.assertIn('keychain-entered', row.events)
        self.assertIn('write', row.events)
        self.assertNotIn('native', row.events); self.assertNotIn('read', row.events)
        self.assertNotIn('processes-confirmed', row.events)
        self.assertTrue(row.retained); self.assertTrue(row.facts['keychain']['restored'])
        self.assertFalse(row.facts['ok']); self.assertNotIn('newRead', row.facts)

    def test_native_failure_is_preserved_and_cleanup_does_not_confirm_future_relaunch(self):
        original = RuntimeError('native updater failed before complete relaunch evidence')
        row = self.run_transition(native_error=original)
        self.assertIs(row.error, original)
        self.assertIn('signal-SIGTERM', row.events)
        self.assertTrue(row.facts['keychainNativeCleanup']['observedEmpty'])
        self.assertFalse(row.facts['keychainNativeCleanup']['noFutureRelaunchAssumed'])
        self.assertFalse(row.facts['keychainNativeExit']['confirmedBeforeRestore'])
        self.assertFalse(row.facts['keychain']['ok'])
        self.assertTrue(row.facts['keychain']['restored']); self.assertTrue(row.retained)
        self.assertNotIn('read', row.events); self.assertNotIn('newRead', row.facts)
        self.assertFalse(row.facts['keychainScope']['newReadBeforeRestore'])

    def test_empty_os_scan_without_complete_lifecycle_never_authorizes_keychain_delete(self):
        row = self.run_transition(missing_lifecycle=True)
        self.assertIn('both actual mac updater lifecycles', str(row.error).lower())
        self.assertTrue(row.facts['keychainNativeCleanup']['observedEmpty'])
        self.assertNotIn('processes-confirmed', row.events)
        self.assertTrue(row.retained); self.assertNotIn('read', row.events)

    def test_restore_failure_after_valid_read_still_fails_the_complete_update(self):
        row = self.run_transition(restore_error=True)
        self.assertIn('cleanup failed', str(row.error))
        self.assertTrue(row.facts['keychainNativeExit']['confirmedBeforeRestore'])
        self.assertFalse(row.facts['keychain']['ok']); self.assertTrue(row.retained)
        self.assertIn('read', row.events)
        self.assertTrue(row.facts['keychainScope']['newReadBeforeRestore'])
        self.assertFalse(row.facts['ok']); self.assertFalse(row.exitsVerified)

    def test_failed_new_read_never_confirms_exits_or_keychain_removal(self):
        row = self.run_transition(read_error=True)
        self.assertIn('fresh profile read failed', str(row.error))
        self.assertFalse(row.facts['keychain']['ok']); self.assertTrue(row.retained)
        self.assertFalse(row.facts['ok']); self.assertFalse(row.facts['keychainScope']['newReadBeforeRestore'])
        self.assertNotIn('processes-confirmed', row.events)

    def test_failed_reader_exit_reused_pid_or_lost_profile_cannot_pass_with_empty_process_scan(self):
        for change, message in [({'bad_reader': True}, 'Both actual profile probes must exit normally'),
                                ({'reused_pid': True}, 'four distinct actual native processes'),
                                ({'changed_profile': True}, 'retain the real636 profile')]:
            with self.subTest(change=change):
                row = self.run_transition(**change)
                self.assertIn(message, str(row.error))
                self.assertTrue(row.facts['keychainNativeCleanup']['observedEmpty'])
                self.assertFalse(row.facts['ok']); self.assertFalse(row.exitsVerified)
                self.assertFalse(row.facts['keychain']['ok']); self.assertTrue(row.retained)
                self.assertNotIn('processes-confirmed', row.events)

    def test_mac_raw_exit_contract_rejects_forced_missing_and_fabricated_exit_zero(self):
        config = {'executable': '/owned/Mouse Browser.app/Contents/MacOS/Mouse Browser', 'profile': '/owned/profile'}
        complete = completed_mac_update(config)
        self.assertTrue(B.mac_update_lifecycle_verified(complete, config))
        cases = [(('exitCode',), False), (('result', 'oldExit', 'code'), False),
                 (('result', 'oldExit', 'signal'), 'SIGTERM'), (('result', 'newLifecycle', 'quit'), False),
                 (('result', 'newProcess', 'exit', 'exitCode'), 0),
                 (('result', 'newProcess', 'exit', 'observed'), False),
                 (('result', 'newProcess', 'exit', 'graceful'), False),
                 (('result', 'newProcess', 'terminationUsed'), True),
                 (('result', 'newProcess', 'exit', 'terminationUsed'), True),
                 (('result', 'newProcess', 'process', 'identity', 'uid'), os.getuid() + 1),
                 (('result', 'newProcess', 'process', 'identity', 'started'), ''),
                 (('result', 'newProcess', 'expectedExecutable'), '/another/Mouse Browser'),
                 (('result', 'newProcess', 'profile'), '/another/profile')]
        for parts, value in cases:
            with self.subTest(path=parts):
                changed, target = copy.deepcopy(complete), None
                target = changed
                for key in parts[:-1]: target = target[key]
                target[parts[-1]] = value
                self.assertFalse(B.mac_update_lifecycle_verified(changed, config))
        missing = copy.deepcopy(complete); del missing['result']['newProcess']['exit']['exitCode']
        self.assertFalse(B.mac_update_lifecycle_verified(missing, config))

    def test_canonical_owned_path_alias_is_accepted_but_another_target_is_not(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); actual = root / 'actual'; actual.mkdir()
            alias = root / 'alias'; alias.symlink_to(actual, target_is_directory=True)
            config = {'executable': str(actual / 'Contents/MacOS/Mouse Browser'), 'profile': str(actual / 'profile')}
            evidence = completed_mac_update({'executable': str(alias / 'Contents/MacOS/Mouse Browser'), 'profile': str(alias / 'profile')})
            self.assertTrue(B.mac_update_lifecycle_verified(evidence, config))
            evidence['result']['oldProcess']['executable'] = str(root / 'other/Contents/MacOS/Mouse Browser')
            self.assertFalse(B.mac_update_lifecycle_verified(evidence, config))

    def test_process_disappearance_wait_and_failure_cleanup_have_fixed_bounds(self):
        clock, signals, receipt = Clock(), [], {}
        row = {'pid': 515, 'uid': os.getuid(), 'started': 'owned birth', 'executable': '/owned/Mouse Browser'}
        processes = SimpleNamespace(snapshot=lambda: [row], signal=lambda value, sig: signals.append((value, sig)) or 'sent')
        self.assertFalse(B.wait_mac_bundle_empty(processes, clock=clock.monotonic, pause=clock.sleep))
        self.assertAlmostEqual(clock.now, 2)
        B.cleanup_failed_mac_update(processes, receipt, clock=clock.monotonic, pause=clock.sleep)
        self.assertAlmostEqual(clock.now, 5)
        self.assertEqual([sig for _, sig in signals], [B.signal.SIGTERM, B.signal.SIGKILL])
        self.assertFalse(receipt['observedEmpty']); self.assertFalse(receipt['acceptance'])

    def test_recycled_pid_or_different_birth_is_not_signalled(self):
        expected = {'pid': 515, 'uid': os.getuid(), 'started': 'first birth', 'executable': '/owned/Mouse Browser'}
        processes = object.__new__(B.MacOwnedUpdateProcesses)
        for current in [None, {**expected, 'started': 'another birth'}, {**expected, 'executable': '/foreign/Mouse Browser'}]:
            with self.subTest(current=current), patch.object(processes, 'snapshot', return_value=[] if current is None else [current]), \
                 patch.object(B.os, 'kill') as kill:
                self.assertEqual(processes.signal(expected, B.signal.SIGTERM), 'identity-changed-or-exited')
                kill.assert_not_called()

    def test_process_inventory_includes_owned_helpers_and_rejects_live_uninspectable_pid(self):
        processes = object.__new__(B.MacOwnedUpdateProcesses)
        processes.executable = Path('/owned/Applications/Mouse Browser.app/Contents/MacOS/Mouse Browser')
        processes.bundle = processes.executable.parents[2]
        processes.frameworks = processes.bundle / 'Contents/Frameworks'
        helper = str(processes.frameworks / 'Mouse Browser Helper.app/Contents/MacOS/Mouse Browser Helper')
        uid = os.getuid()
        table = f'511 {uid} Sun Nov 29 12:00:00 2026 S\n512 {uid} Sun Nov 29 12:00:01 2026 S\n'
        def pidpath(pid, buffer, _size):
            if pid == 512: return 0
            buffer.value = helper.encode(); return len(buffer.value)
        processes.proc = SimpleNamespace(proc_pidpath=pidpath)
        with patch.object(processes, 'guard'), patch.object(B.subprocess, 'run', return_value=SimpleNamespace(stdout=table)), \
             patch.object(B.os, 'kill', side_effect=ProcessLookupError):
            rows = processes.snapshot()
        self.assertEqual(len(rows), 1); self.assertEqual(rows[0]['executable'], helper)
        self.assertFalse(processes.belongs('/owned/Applications/Mouse Browser.app-other/Contents/MacOS/Mouse Browser'))
        with patch.object(processes, 'guard'), patch.object(B.subprocess, 'run', return_value=SimpleNamespace(stdout=table)), \
             patch.object(B.os, 'kill', return_value=None), self.assertRaisesRegex(RuntimeError, 'could not be inspected'):
            processes.snapshot()


if __name__ == '__main__':
    unittest.main()
