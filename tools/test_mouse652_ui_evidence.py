"""Refusal checks for retained route and new stability receipts; synthetic fixtures."""
import copy
import hashlib
import importlib.util
from pathlib import Path
import tempfile
import unittest


SPEC = importlib.util.spec_from_file_location('mouse652_bind', Path(__file__).with_name('mouse652-bind.py'))
BINDER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BINDER)


class UIEvidence(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.hashes = {}
        for name in ('port-ui.js', 'port-android.js', 'port.css'):
            data = ('owned unit fixture: ' + name).encode()
            (self.root / name).write_bytes(data)
            self.hashes[name] = hashlib.sha256(data).hexdigest()

    def cases(self):
        for mode, checks, verify in [('route', BINDER.ROUTE_UI_CHECKS, BINDER.verify_route_ui),
                                     ('stability', BINDER.STABILITY_UI_CHECKS, BINDER.verify_stability_ui)]:
            proof = {'pass': True, 'mode': mode, 'sandbox': True,
                     'physicalPhoneVerified': False, 'nativeUSBVerified': False, 'macOSTCCVerified': False,
                     'pageErrors': [], 'hashes': dict(self.hashes),
                     'reports': [{'name': name, 'pass': True} for name in sorted(checks)]}
            yield mode, proof, verify

    def test_exact_receipts_accept_without_claiming_native_usb_or_a_physical_phone(self):
        for mode, proof, verify in self.cases():
            with self.subTest(mode=mode):
                verify(proof, self.root)

    def test_missing_duplicate_failed_and_relabelled_checks_are_refused(self):
        mutations = [lambda p: p['reports'].pop(),
                     lambda p: p['reports'].append(copy.deepcopy(p['reports'][0])),
                     lambda p: p['reports'][0].update(name='another-unverified-check'),
                     lambda p: p['reports'][0].update({'pass': False})]
        for mode, original, verify in self.cases():
            for mutate in mutations:
                proof = copy.deepcopy(original)
                mutate(proof)
                with self.subTest(mode=mode, proof=proof), self.assertRaises(ValueError):
                    verify(proof, self.root)

    def test_page_errors_wrong_mode_or_overstated_scope_are_refused(self):
        for mode, proof, verify in self.cases():
            changes = [('pass', False), ('mode', 'ease'), ('sandbox', False),
                       ('physicalPhoneVerified', True), ('nativeUSBVerified', True),
                       ('nativeUSBVerified', None), ('pageErrors', ['fixture error'])]
            if mode == 'stability':
                changes += [('macOSTCCVerified', True), ('macOSTCCVerified', None)]
            for key, value in changes:
                with self.subTest(mode=mode, key=key, value=value), self.assertRaises(ValueError):
                    verify({**proof, key: value}, self.root)

    def test_missing_hash_or_changed_shipped_source_is_refused(self):
        for mode, original, verify in self.cases():
            proof = copy.deepcopy(original)
            proof['hashes'].pop('port.css')
            with self.subTest(mode=mode), self.assertRaises(ValueError):
                verify(proof, self.root)
        (self.root / 'port-ui.js').write_text('different source')
        for mode, proof, verify in self.cases():
            with self.subTest(mode=mode), self.assertRaises(ValueError):
                verify(proof, self.root)


if __name__ == '__main__':
    unittest.main()
