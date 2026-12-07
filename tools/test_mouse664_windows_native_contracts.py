import copy
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class Windows64NativeContracts(unittest.TestCase):
    def test_source_and_publisher_execution_cannot_be_inferred_from_report(self):
        common = load('mouse664-windows-common.py')
        binding = common.source_identity('a'*40, '42', '2')
        source = {'GITHUB_SHA': 'a'*40, 'GITHUB_RUN_ID': '42', 'GITHUB_RUN_ATTEMPT': '2',
                  'GITHUB_REPOSITORY': 'jeep-jim/OSMINOG', 'GITHUB_REF': 'refs/heads/mouse/windows-parity64'}
        self.assertEqual(common.execution_identity(binding, source), binding)
        publisher = {**source, 'GITHUB_SHA': 'b'*40, 'GITHUB_RUN_ID': '84', 'GITHUB_RUN_ATTEMPT': '1',
                     'GITHUB_REPOSITORY': 'jeep-jim/OSMINOG-Releases', 'GITHUB_REF': 'refs/heads/mouse/publish64-windows-parity'}
        self.assertEqual(common.execution_identity(binding, publisher), {'sha': 'b'*40, 'runId': '84', 'attempt': '1'})
        for environment in ({**source, 'GITHUB_SHA': 'b'*40}, {**source, 'GITHUB_RUN_ATTEMPT': '1'},
                            {**publisher, 'GITHUB_REF': 'refs/heads/main'}, {**publisher, 'GITHUB_REPOSITORY': 'unrelated/repository'}):
            with self.assertRaises(ValueError):
                common.execution_identity(binding, environment)
        with self.assertRaises(ValueError):
            common.source_identity('a'*40, True, 1)

    def test_raw_inventory_rejects_duplicates_nonfinite_and_linked_bytes(self):
        common = load('mouse664-windows-common.py')
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            file = root / 'raw.json'
            for content in ('{"ok":true,"ok":false}', '{"n":NaN}', '{"n":1e999}'):
                file.write_text(content)
                with self.assertRaises(ValueError):
                    common.inventory(root)
            file.write_text('{"ok":true}')
            self.assertEqual(len(common.inventory(root)), 1)
            (root / 'alias.json').hardlink_to(file)
            with self.assertRaises(ValueError):
                common.inventory(root)

    def test_acl_flags_require_native_owner_protection_and_single_link(self):
        reader = load('mouse664-windows-tools-evidence.py')
        value = {'private': True, 'ownerTrusted': True, 'protected': True, 'links': 1}
        reader.acl(value)
        for change in ({'private': False}, {'private': 1}, {'ownerTrusted': False}, {'protected': False}, {'links': 2}, {'links': True}, {'extra': 'unreviewed'}):
            with self.assertRaises(ValueError):
                reader.acl({**value, **change})

    def test_material_effective_requires_actual_dwm_readback(self):
        reader = load('mouse664-windows-tools-evidence.py')
        receipt = {'passed': True, 'before': {'fixture': 'preserved'}, 'after': {'fixture': 'preserved'}, 'cases': []}
        for theme in ('dark', 'light'):
            for active in (True, False):
                observed = {'pid': 123, 'windowHandle': '0x1234', 'compositionEnabled': True, 'compositionHresult': 0,
                            'backdropSupported': True, 'backdropType': 3 if active else 1, 'backdropHresult': 0}
                requested = {'top': active, 'bottom': active}
                state = {'platform': 'win32', 'theme': theme, 'requested': requested, 'native': observed,
                         'reducedTransparency': False, 'highContrast': False, 'effective': requested,
                         'material': 'acrylic' if active else None}
                receipt['cases'].append({'theme': theme, 'requested': requested, 'state': state, 'observed': observed})
        self.assertTrue(reader.material(receipt, 123)['acrylicObserved'])
        for mutation in (lambda row: row['observed'].update(pid=124), lambda row: row['observed'].update(backdropType=1),
                         lambda row: row['observed'].update(backdropHresult=-1), lambda row: row['state'].update(highContrast=True)):
            invalid = copy.deepcopy(receipt)
            mutation(invalid['cases'][0])
            with self.assertRaises(ValueError):
                reader.material(invalid, 123)
        unsupported = copy.deepcopy(receipt)
        for row in unsupported['cases']:
            row['observed'].update(backdropSupported=False, backdropType=None, backdropHresult=-1)
            row['state'].update(effective={'top': False, 'bottom': False}, material=None)
        self.assertFalse(reader.material(unsupported, 123)['acrylicObserved'])

    def test_native_receipt_without_complete_phases_cannot_claim_pass(self):
        reader = load('mouse664-windows-native.py')
        binding = {'sha': 'a'*40, 'runId': '42', 'attempt': '1'}
        candidate = {'name': reader.PACKAGE, 'size': 123, 'sha256': 'b'*64}
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            summary = {'schema': 1, 'status': 'PASS', 'version': '6.0.64', 'platform': 'win32', 'arch': 'x64',
                       'source': binding, 'execution': binding, 'package': candidate, 'sourceFiles': {'owned': 'c'*64},
                       'physicalUserDeviceVerified': False, 'publicChannelDownloadVerified': False, 'artifacts': [], 'phases': {}}
            (root / 'summary.json').write_text(json.dumps(summary))
            with patch.object(reader.C, 'candidate_identity', return_value=candidate), patch.object(reader, 'fingerprints', return_value={'owned': 'c'*64}), patch.object(reader, 'inventory', return_value=[]):
                with self.assertRaisesRegex(ValueError, 'required installed phase'):
                    reader.verify(root, root / reader.PACKAGE, root, 'a'*40, '42', '1')
                with self.assertRaisesRegex(ValueError, 'execution'):
                    reader.verify(root, root / reader.PACKAGE, root, 'a'*40, '42', '1', execution={'sha': 'd'*40, 'runId': '55', 'attempt': '1'})

    def test_windows_notebook_rejects_legacy_mac_input(self):
        reader = load('mouse664-windows-notebook-evidence.py')
        value = {'pid': 7, 'keys': [], 'gestures': [], 'dialogs': [], 'nativeInputs': [
            {'selector': selector, 'source': 'User32', 'pid': 7, 'posted': True,
             'events': [{'type': 'click', 'trusted': True, 'matches': True}]}
            for selector in ('#notebook-button', '#mouse-notebook [data-note-command="minimize"]')]}
        reader.validate_inputs(value, 'read')
        value['nativeInputs'][0]['source'] = 'CGEvent'
        with self.assertRaises(ValueError):
            reader.validate_inputs(value, 'read')


if __name__ == '__main__':
    unittest.main()
