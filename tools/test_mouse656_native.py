"""Refusal/invariant tests only. These never claim native installation success."""
import copy
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class Desktop56Refusals(unittest.TestCase):
    def test_only_exact_reviewed_predecessors_are_eligible(self):
        module = load('mouse656-upgrade.py')
        expected = {'darwin': {'6.0.52', '6.0.55'}, 'win32': {'6.0.46'}}
        self.assertEqual({key: set(value) for key, value in module.BASELINE_CASES.items()}, expected)
        for target, versions in expected.items():
            with patch.object(sys, 'platform', target):
                for version in versions:
                    selected = module.configure_baseline(version)
                    self.assertEqual(selected, module.BASELINE_CASES[target][version])
                    self.assertIn('/releases/download/', module.baseline_url(selected))
                for version in {'6.0.45', '6.0.47', '6.0.52', '6.0.55', '6.0.56'} - versions:
                    with self.assertRaises((ValueError, RuntimeError)):
                        module.configure_baseline(version)
        with patch.object(sys, 'platform', 'linux'), self.assertRaises((ValueError, RuntimeError)):
            module.configure_baseline('6.0.46')

    def test_immutable_46_package_does_not_borrow_old45(self):
        pin = load('mouse656-upgrade.py').BASELINE_CASES['win32']['6.0.46']
        self.assertEqual(pin['source'], '3b6971d74985c83369549c075ff7d1d8f0c7d432')
        self.assertEqual(pin['size'], 114883735)
        self.assertEqual(pin['sha256'], '28cd623f6d848f906940da88081ec26ced1d67a25520fb83fcc50158a42e4808')

    def test_exact_source_run_attempt_required(self):
        native = load('mouse656-native.py')
        self.assertEqual(native.source_identity('a' * 40, '123', 2), {'sha': 'a' * 40, 'runId': '123', 'attempt': '2'})
        for args in [('a' * 39, 123, 1), ('g' * 40, 123, 1), ('a' * 40, 0, 1), ('a' * 40, 123, 0), ('a' * 40, '1e3', 1)]:
            with self.assertRaises(ValueError):
                native.source_identity(*args)

    def test_native_exit_boolean_without_real_lifecycles_is_refused(self):
        helper = load('mouse656-update-button.py')
        for target in ('darwin', 'win32', 'linux'):
            for value in ({}, {'ok': True}, {'native': {'result': {'ok': True}}}):
                self.assertFalse(helper.native_update_exits_verified(value, target_platform=target))

    def test_welcome_opt_in_never_creates_completed_onboarding(self):
        helper = load('mouse656-fixture.py')
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            profile = root / 'owned profile'
            env = {'CI': 'true', 'RUNNER_TEMP': str(root)}
            sentinel = helper.prepare_welcome(profile, env)
            self.assertEqual(env['MOUSE_656_NATIVE_WELCOME'], '1')
            self.assertEqual({p.name for p in profile.iterdir()}, {'mouse-656-native-welcome.json'})
            self.assertFalse((profile / 'mouse-account/onboarding.json').exists())
            forged = json.loads(sentinel.read_text())
            forged['profileBase'] = str(root / 'foreign')
            sentinel.write_text(json.dumps(forged))
            with self.assertRaises(ValueError):
                helper.prepare_welcome(profile, env)
            with self.assertRaises(ValueError):
                helper.prepare_welcome(root.parent / 'foreign', env)

    def test_raw_inventory_detects_added_changed_and_linked_proofs(self):
        native = load('mouse656-native.py')
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            proof = root / 'proof.json'
            proof.write_text('{"ok":true}')
            first = native.inventory(root)
            proof.write_text('{"ok":false}')
            self.assertNotEqual(first, native.inventory(root))
            (root / 'extra.log').write_text('not part of the original proof')
            self.assertNotEqual(first, native.inventory(root))
            try:
                (root / 'linked.json').symlink_to(proof)
            except OSError:
                return  # Windows symlink privilege is not needed for the native product gate.
            with self.assertRaises(ValueError):
                native.inventory(root)

    def test_nested_rebound_feature_from_other_run_or_executable_is_refused(self):
        native = load('mouse656-native.py')
        source = {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'}
        execution = {'sha': 'b' * 40, 'runId': '456', 'attempt': '2'}
        summary = {'source': source, 'execution': execution, 'platform': 'win32', 'arch': 'x64',
                   'installed': {'sha256': 'c' * 64}}
        computed = {'version': '6.0.56', 'platform': 'win32', 'arch': 'x64', 'source': source, 'execution': execution, 'status': 'PASS'}
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            accepted = root / 'parity.json'
            process = root / 'mouse-656-parity-process.json'
            process.write_text(json.dumps({'executable': 'C:\\owned\\Mouse Browser.exe', 'executableSha256': 'c' * 64}))
            def invoke(value):
                accepted.write_text(json.dumps(value))
                result = type('Result', (), {'stdout': json.dumps(value) + '\nMOUSE_656_PARITY_ACCEPTANCE_PASS\n'})()
                with patch.object(native.subprocess, 'run', return_value=result):
                    return native.verify_feature(Path(__file__).resolve().parent.parent, root, 'parity', summary)
            self.assertEqual(invoke(computed), computed)
            for mutate in (lambda value: value['source'].update(runId='124'),
                           lambda value: value['execution'].update(sha='d' * 40),
                           lambda value: value.update(version='6.0.55'),
                           lambda value: value.update(platform='darwin')):
                value = copy.deepcopy(computed)
                mutate(value)
                with self.assertRaises(ValueError):
                    invoke(value)
            process.write_text(json.dumps({'executable': 'C:\\owned\\Mouse Browser.exe', 'executableSha256': 'd' * 64}))
            with self.assertRaises(ValueError):
                invoke(computed)


if __name__ == '__main__':
    unittest.main()
