"""Portable contracts for the Mac66 binder. No installed acceptance is simulated."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

spec = importlib.util.spec_from_file_location('install666', Path(__file__).with_name('mouse666-install-acceptance.py'))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)


class CandidateContracts(unittest.TestCase):
    def test_only_exact_direct_successor_push_may_bind(self):
        s = reader.identity('4' * 40, '123', '1')
        env = dict(CI='true', GITHUB_ACTIONS='true', GITHUB_EVENT_NAME='push', GITHUB_REPOSITORY='jeep-jim/OSMINOG',
                   GITHUB_REF='refs/heads/mouse/macos66-room-scroll', GITHUB_SHA=s['sha'], GITHUB_RUN_ID='123',
                   GITHUB_RUN_ATTEMPT='1', GITHUB_WORKFLOW_REF='jeep-jim/OSMINOG/.github/workflows/mouse-macos-ui66.yml@refs/heads/mouse/macos66-room-scroll')
        reader.authorize_bind(s, env)
        for field in env:
            with self.subTest(field=field), self.assertRaises(ValueError):
                reader.authorize_bind(s, {**env, field: '2' if 'RUN' in field else 'wrong'})
        good = 'parent 46291035a2b7cf7514dce4397b93e8af5fbfb74c'
        reader.require_parent('tree ' + 'f' * 40 + '\n' + good + '\n\nowner\nparent in message')
        for parent in ('', 'parent ' + 'a' * 40, good + '\nparent ' + 'c' * 40, '\n\n' + good):
            with self.assertRaises(ValueError):
                reader.require_parent('tree ' + 'f' * 40 + '\n' + parent)
        for args in (('a'*40, '001', '1'), ('a'*40, '1', '0'), ('4'*39, '1', '1')):
            with self.assertRaises(ValueError):
                reader.identity(*args)

    def test_companion_zip_requires_installed_executable_asar_and_addon(self):
        members = {'MacOS/Mouse Browser': 'executableSha256', 'Resources/app.asar': 'asarSha256',
                   'Resources/app.asar.unpacked/mouse-native-menu.node': 'nativeAddonSha256'}
        installed = {field: hashlib.sha256(name.encode()).hexdigest() for name, field in members.items()}
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp, 'test.zip')
            def write(changed=None, extra=None):
                with zipfile.ZipFile(file, 'w') as bundle:
                    for name in members:
                        bundle.writestr('Mouse Browser.app/Contents/' + name, name if name != changed else 'modified')
                    if extra:
                        bundle.writestr(extra, 'extra')
            write()
            reader.zip_install(file, installed)
            for changed in members:
                write(changed)
                with self.assertRaisesRegex(ValueError, 'differs from installed DMG'):
                    reader.zip_install(file, installed)
            write(extra='../escape')
            with self.assertRaisesRegex(ValueError, 'unsafe'):
                reader.zip_install(file, installed)
            write()
            raw = file.read_bytes()
            point = raw.index(b'MacOS/Mouse Browser', raw.index(b'MacOS/Mouse Browser') + 1)
            file.write_bytes(raw[:point] + b'X' + raw[point+1:])
            with self.assertRaisesRegex(ValueError, 'CRC failure'):
                reader.zip_install(file, installed)

    def test_fresh_execution_may_differ_only_in_proof_identities(self):
        upgrade = {'name': 'upgrade-acceptance.json', 'size': 52, 'sha256': 'f' * 64}
        signed = {**upgrade, 'name': 'account666-upgrade.json'}
        expected = {'actualInstalled': True, 'source': '2' * 40, 'upgradeProof': upgrade, 'accountUpgradeProof': signed}
        actual = copy.deepcopy(expected)
        reader.verify_build(actual, expected, fresh=False)
        actual['accountUpgradeProof']['sha256'] = 'a' * 64
        with self.assertRaises(ValueError):
            reader.verify_build(actual, expected, fresh=False)
        reader.verify_build(actual, expected, fresh=True)
        for patch in ({'actualInstalled': 1}, {'source': '0' * 40}, {'unknown': False},
                      {'upgradeProof': signed}, {'upgradeProof': {**upgrade, 'size': True}},
                      {'upgradeProof': {**upgrade, 'sha256': 'x' * 64}}):
            with self.assertRaises(ValueError):
                reader.verify_build({**actual, **patch}, expected, fresh=True)
        self.assertEqual(reader.checksums([upgrade, signed]), ('f' * 64 + '  upgrade-acceptance.json\n' +
                         'f' * 64 + '  account666-upgrade.json\n').encode())

    def test_raw_updated_branding_is_joined_and_rechecked(self):
        row = dict(ok=True, version='6.0.66', appId='com.osminog.desktop.preview', displayName='Mouse',
                   localizedDisplayName='Mouse', localizedBundleName='Mouse', executable='Mouse Browser',
                   compatibilityBundleName='Mouse Browser.app', languages=['ru.lproj', 'en.lproj'])
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            raw = base / 'mouse-644-branding-updated.json'
            button = base / 'mouse-637-update-button.json'
            raw.write_text(json.dumps(row))
            button.write_text(json.dumps({'updatedDisplayName': row}))
            reader.branding(base)
            for edit in ({'ok': 1}, {'appId': 'new.app'}, {'version': '6.0.65'}, {'languages': ['en.lproj']}):
                invalid = {**row, **edit}
                raw.write_text(json.dumps(invalid))
                button.write_text(json.dumps({'updatedDisplayName': invalid}))
                with self.assertRaises(ValueError):
                    reader.branding(base)
            raw.write_text(json.dumps(row))
            with self.assertRaises(ValueError):
                reader.branding(base)
