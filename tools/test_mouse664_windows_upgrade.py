import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class Windows64UpgradeContracts(unittest.TestCase):
    def test_exact_published_56_package_and_modules_remain_separate(self):
        upgrade = load('mouse664-windows-upgrade.py')
        self.assertEqual(set(upgrade.BASELINE_CASES), {'win32'})
        self.assertEqual(upgrade.BASELINES['win32'], {
            'name': 'Mouse-Browser-6.0.56-Windows-x64.exe', 'tag': 'mouse-windows-v6.0.56-x64',
            'size': 123386906, 'sha256': 'baa29c268f0dbe51eea00318dfb4e0529e042a2eae4e6173e0d4f88013fafb3a',
            'source': 'c258f519821f5d3240463145c27f5c893dbf83a2'})
        self.assertEqual(upgrade.UPDATER_BLOB, '91ab363f926774825caf8055b2d3d81bf0d51264')
        self.assertEqual(upgrade.INSTALLER_BLOB, '8ca34a6e68975ff4775f2e3e753e7b237a4142a9')
        self.assertEqual(upgrade.INSTALLER_SHA256, 'd1afe1107ae9de1e9ab104a6fb88011cae60b751ecdb9f136ebde2bf6b6100aa')
        for target, version in [('win32', '6.0.46'), ('darwin', '6.0.56'), ('linux', '6.0.56')]:
            with patch.object(upgrade.sys, 'platform', target), self.assertRaises(RuntimeError):
                upgrade.configure_baseline(version)

    def test_emitted_windows_updater_config_passes_real_shared_sentinel_guard(self):
        button, window = load('mouse664-windows-update-button.py'), load('mouse-637-update-window.py')
        captured = {}
        class StopBeforeNative(Exception):
            pass
        def stop(node, config, environment, output):
            captured.update(config=copy.deepcopy(config), env=dict(environment))
            raise StopBeforeNative()
        retained_installer = button.U.sibling('mouse-windows-verify.py')
        class FinishedInstaller:
            pid, returncode = 101, 0
            def poll(self):
                return self.returncode
        def install(package, target, environment, log):
            # Keep the real retained install/run_logged welcome preparation:
            # it creates the profile before returning from silent NSIS setup.
            captured['profile_before_install'] = Path(environment['MOUSE_TEST_PROFILE']).is_dir()
            target.mkdir(parents=True)
            executable = target / 'Mouse Browser.exe'
            executable.write_bytes(b'owned configuration fixture; not an application')
            log.parent.mkdir(parents=True, exist_ok=True)
            with patch.object(retained_installer.subprocess, 'Popen', return_value=FinishedInstaller()), \
                    patch.object(retained_installer, 'pe_machine', return_value=0x8664):
                result = retained_installer.install(package, target, environment, log)
            self.assertTrue((Path(environment['MOUSE_TEST_PROFILE']) / 'mouse-656-native-welcome.json').is_file())
            return result
        real_sibling = button.U.sibling
        def sibling(name):
            return SimpleNamespace(install=install) if name == 'mouse-windows-verify.py' else real_sibling(name)
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            candidate = root / 'Mouse-Browser-6.0.64-Windows-x64.exe'
            with candidate.open('wb') as stream:
                stream.truncate(50 * 1024**2)
            with patch.object(button.sys, 'platform', 'win32'), patch.dict(os.environ, {'CI': 'true', 'RUNNER_TEMP': str(root)}), \
                    patch.object(button.U, 'download_baseline', return_value=root / button.U.BASELINES['win32']['name']), \
                    patch.object(button.U, 'sibling', side_effect=sibling), \
                    patch.object(button.U, 'probe', return_value={'result': {'pid': 10}}), patch.object(button.base, 'native', side_effect=stop):
                with self.assertRaises(StopBeforeNative):
                    button.base.transition(candidate, root, root / 'evidence', 'node', {})
            config, environment = captured['config'], captured['env']
            self.assertTrue(captured['profile_before_install'])
            request = {**config, 'action': 'witness-quit', 'excludePid': os.getpid()}
            self.assertEqual(window.configuration(request, environment)['profile'], config['profile'])
            sentinel = Path(config['profile']) / 'mouse637-update-owner.txt'
            self.assertEqual(sentinel.stat().st_size, 64)
            self.assertEqual(button.U.sha256(sentinel), config['ownerSentinel']['sha256'])
            script = """
const assert=require('node:assert/strict'),fs=require('node:fs');
const input=JSON.parse(fs.readFileSync(0,'utf8')),driver=require(process.argv[1]);
assert.equal(driver.validateInput(input,'win32'),true);
assert.equal(driver.versionFor('win32','6.0.56').to,'6.0.64');
for(const [platform,version]of [['darwin','6.0.56'],['win32','6.0.46'],['linux','6.0.56']])assert.throws(()=>driver.versionFor(platform,version));
for(const change of [v=>v.ownerSentinel.name='mouse647-update-owner.txt',v=>v.ownerSentinel.sha256='invalid',v=>v.profile='relative/profile',v=>v.fromVersion='6.0.46',v=>v.candidate.version='6.0.56',v=>v.baseline.sha256='a'.repeat(64)]){
 const value=structuredClone(input);change(value);assert.throws(()=>driver.validateInput(value,'win32'));
}
const profile=require(process.argv[2]);
for(const version of ['6.0.56','6.0.64'])assert.equal(profile.validateProfileVersion(version,'win32'),version);
for(const [version,platform]of [['6.0.46','win32'],['6.0.63','darwin'],['6.0.64','linux']])assert.throws(()=>profile.validateProfileVersion(version,platform));
"""
            subprocess.run(['node', '-e', script, str(Path(__file__).with_name('mouse664-windows-update-button.cjs')),
                            str(Path(__file__).with_name('mouse664-windows-profile-upgrade.cjs'))],
                           input=json.dumps(config), text=True, check=True, capture_output=True, timeout=20)
            with self.assertRaisesRegex(RuntimeError, 'restricted to CI'):
                window.configuration(request, {**environment, 'CI': 'false'})
            with self.assertRaisesRegex(RuntimeError, 'Exact owned profile sentinel'):
                window.configuration({**request, 'ownerSentinel': {**config['ownerSentinel'], 'name': 'mouse647-update-owner.txt'}}, environment)
            sentinel.write_bytes(b'0' * 64)
            with self.assertRaisesRegex(RuntimeError, 'Owned profile sentinel differs'):
                window.configuration(request, environment)

    def test_updater_refuses_existing_profile_before_installation(self):
        button = load('mouse664-windows-update-button.py')
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            profile = root / 'Existing636 profile'
            profile.mkdir()
            sentinel = profile / 'existing-user-data.txt'
            sentinel.write_bytes(b'existing profile must not be changed')
            with patch.object(button.sys, 'platform', 'win32'), \
                    patch.object(button.U, 'package_identity', return_value={'name': 'fixture'}), \
                    patch.object(button.U, 'download_baseline', return_value=root / 'published56.exe'), \
                    patch.object(button.U, 'sibling') as installer:
                with self.assertRaisesRegex(RuntimeError, 'Refusing to use an existing updater profile'):
                    button.base.transition(root / 'candidate.exe', root, root / 'evidence', 'node', {})
                installer.assert_not_called()
            self.assertEqual(sentinel.read_bytes(), b'existing profile must not be changed')
            self.assertEqual({file.name for file in profile.iterdir()}, {sentinel.name})

    def test_failed_native_update_retains_real_bounded_diagnostics_from_os_temp(self):
        button, driver = load('mouse664-windows-update-button.py'), load('mouse664-windows-retained.py')
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            runner, os_temp, output = root / 'runner', root / 'os-temp', root / 'evidence'
            profile, stage = runner / 'owned profile', os_temp / 'mouse-update-install-fixture'
            profile.mkdir(parents=True); stage.mkdir(parents=True); output.mkdir()
            executable = runner / 'Mouse Browser.exe'
            executable.write_bytes(b'owned synthetic executable; not native acceptance')
            startup = profile / 'mouse-startup.log'
            startup.write_bytes(b'previous writer history must not be copied\n')
            receipt = {'platform': 'win32', 'version': '6.0.64', 'target': str(executable), 'stage': str(stage)}
            receipt_file = profile / 'mouse-windows-update-receipt.json'
            receipt_file.write_text(json.dumps(receipt))
            original_receipt = receipt_file.read_bytes()
            plan = {'stage': str(stage), 'receipt': str(receipt_file), 'result': str(stage / 'result.log'),
                    'executable': str(executable), 'pid': 2404}
            (stage / 'plan.json').write_text(json.dumps(plan))
            trace = b'x' * 70000 + b'\nlast actual helper step\n'
            (stage / 'helper.trace.log').write_bytes(trace)
            (stage / 'result.log').write_text('Installer diagnostic fixture')
            config = {'profile': str(profile), 'executable': str(executable), 'reportPrefix': 'mouse-637-update-button-native'}
            (output / (config['reportPrefix'] + '.json')).write_text(json.dumps({
                'ok': False, 'stage': 'automatic-relaunch', 'elapsedMs': 155000,
                'installerReceipt': receipt, 'oldProcess': {'pid': 2404}}))
            env = {'CI': 'true', 'RUNNER_TEMP': str(runner), 'TEMP': str(os_temp), 'TMP': str(os_temp),
                   'MOUSE_TEST_PROFILE': str(profile), 'MOUSE_656_SOURCE_SHA': 'a' * 40,
                   'MOUSE_656_SOURCE_RUN': '123', 'MOUSE_656_SOURCE_ATTEMPT': '1',
                   'GITHUB_SHA': 'b' * 40, 'GITHUB_RUN_ID': '456', 'GITHUB_RUN_ATTEMPT': '2'}
            class FailedNative:
                pid, returncode = 5001, 1
                def wait(self, timeout):
                    if timeout != 360:
                        raise AssertionError('The original native driver timeout changed')
                    with startup.open('ab') as stream:
                        stream.write(b'new automatic launch failure\n')
                def poll(self):
                    return self.returncode
            with patch.object(button, 'load', return_value=driver), \
                    patch.object(button.subprocess, 'Popen', return_value=FailedNative()) as spawn, \
                    patch.object(driver, 'user32', return_value=object()), \
                    patch.object(driver, 'native_windows', return_value=[]) as windows:
                with self.assertRaisesRegex(RuntimeError, '^Actual Windows56 Update-button process failed$'):
                    button.native('node', config, env, output)
                spawn.assert_called_once()
                self.assertEqual(windows.call_args.kwargs, {'executable': executable, 'include_hidden': True, 'limit': 32})
            proof = json.loads((output / 'mouse-windows-update-roundtrip-failure.json').read_text())
            self.assertEqual(proof['version'], '6.0.64')
            self.assertTrue(proof['diagnosticOnly'])
            self.assertFalse(proof['ok'])
            self.assertTrue(proof['planPidMatchesOriginal'])
            self.assertEqual(proof['source'], {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'})
            self.assertEqual(proof['execution']['runId'], '456')
            self.assertEqual(proof['reportedPlan'], plan)
            self.assertEqual(proof['files']['startupAfterLaunch']['text'], 'new automatic launch failure\n')
            self.assertEqual(proof['files']['helper.trace.log']['readBytes'], 65536)
            self.assertTrue(proof['files']['helper.trace.log']['truncated'])
            self.assertEqual(proof['files']['helper.trace.log']['capturedSha256'], hashlib.sha256(trace[-65536:]).hexdigest())
            self.assertFalse(proof['files']['READY']['exists'])
            self.assertFalse((stage / 'READY').exists())
            self.assertEqual(receipt_file.read_bytes(), original_receipt)
            foreign = root / 'mouse-update-install-unrelated'
            foreign.mkdir()
            receipt_file.write_text(json.dumps({**receipt, 'stage': str(foreign)}))
            with patch.object(driver, 'diagnostic_file', wraps=driver.diagnostic_file) as observed:
                with self.assertRaisesRegex(RuntimeError, 'exact ordinary OS temp child'):
                    button.capture_native_failure(driver, config, env, output, {}, RuntimeError('original timeout'))
                self.assertEqual([call.args[0] for call in observed.call_args_list], [receipt_file])

    def test_diagnostic_failure_never_replaces_original_native_failure_or_retries(self):
        button, driver = load('mouse664-windows-update-button.py'), load('mouse664-windows-retained.py')
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary)
            config = {'profile': str(output / 'profile'), 'reportPrefix': 'mouse-637-update-button-native'}
            child = SimpleNamespace(pid=5001, returncode=1, wait=lambda timeout: None, poll=lambda: 1)
            with patch.object(button, 'load', return_value=driver), \
                    patch.object(button.subprocess, 'Popen', return_value=child) as spawn, \
                    patch.object(button, 'capture_native_failure', side_effect=RuntimeError('diagnostic unavailable')):
                with self.assertRaisesRegex(RuntimeError, '^Actual Windows56 Update-button process failed$'):
                    button.native('node', config, {'CI': 'true'}, output)
                spawn.assert_called_once()
            report = json.loads((output / 'mouse-windows-update-diagnostic-error.json').read_text())
            self.assertFalse(report['ok'])
            self.assertEqual(report['diagnosticError'], 'diagnostic unavailable')
            self.assertEqual(report['originalError'], 'Actual Windows56 Update-button process failed')

    def test_welcome_drives_only_actual_56_and_64_without_completed_state(self):
        fixture = load('mouse664-windows-fixture.py')
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            profile, env = root / 'owned profile', {'CI': 'true', 'RUNNER_TEMP': str(root)}
            fixture.prepare_welcome(profile, env)
            self.assertEqual({p.name for p in profile.iterdir()}, {'mouse-656-native-welcome.json', 'mouse-664-native-welcome.json'})
            for code, version in ((656, '6.0.56'), (664, '6.0.64')):
                self.assertEqual(json.loads((profile / f'mouse-{code}-native-welcome.json').read_text()),
                                 {'schema': 1, 'fixtureOnly': True, 'version': version, 'profileBase': str(profile)})
                self.assertEqual(env[f'MOUSE_{code}_NATIVE_WELCOME'], '1')
            with self.assertRaises(ValueError):
                fixture.prepare_welcome(root.parent / 'foreign', env)
            (profile / 'mouse-664-native-welcome.json').write_text('{}')
            with self.assertRaises(ValueError):
                fixture.prepare_welcome(profile, env)

    def test_reader_refuses_fabricated_acceptance_duplicate_or_nonfinite_data(self):
        reader = load('mouse664-windows-upgrade-evidence.py')
        for raw in ('{"ok":false,"ok":true}', '{"value":NaN}', '{"value":1e999}'):
            with self.assertRaises(ValueError):
                reader.strict_json(raw)
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'upgrade-acceptance.json').write_text('{"status":"PASS"}')
            with patch.object(reader.U, 'candidate_identity', return_value={'name': 'fixture', 'sha256': 'a' * 64, 'size': 1}), self.assertRaises(ValueError):
                reader.verify(root, root / 'absent.exe')

    def test_publisher_flags_are_emitted_only_after_both_raw_upgrade_verdicts(self):
        reader = load('mouse664-windows-upgrade-evidence.py')
        result = {'from': '6.0.56', 'to': '6.0.64', 'platform': 'win32', 'publicChannelDownloadVerified': False}
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            (directory / 'mouse-637-update-button-native.json').write_text(json.dumps({
                'oldProcess': {'installerSha256': reader.U.INSTALLER_SHA256}}))
            with patch.object(reader.U, 'candidate_identity', return_value={'name': 'owned fixture'}), \
                    patch.object(reader.base, 'verify', return_value=result) as raw:
                value = reader.compute(directory, directory / 'fixture.exe')
                raw.assert_called_once()
                self.assertEqual((value['passed'], value['actual56Upgrade'], value['physicalUserDeviceVerified']), (True, True, False))
            for invalid in ({**result, 'from': '6.0.46'}, {**result, 'platform': 'darwin'}, {**result, 'publicChannelDownloadVerified': True}):
                with patch.object(reader.U, 'candidate_identity', return_value={}), patch.object(reader.base, 'verify', return_value=invalid), self.assertRaises(ValueError):
                    reader.compute(directory, directory / 'fixture.exe')
            with patch.object(reader.U, 'candidate_identity', return_value={}), patch.object(reader.base, 'verify', side_effect=ValueError('raw upgrade failed')), self.assertRaisesRegex(ValueError, 'raw upgrade failed'):
                reader.compute(directory, directory / 'fixture.exe')


if __name__ == '__main__':
    unittest.main()
