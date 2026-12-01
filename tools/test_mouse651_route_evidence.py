"""Refusal checks for the exact new route receipt; these are synthetic fixtures."""
import copy
import hashlib
import importlib.util
from pathlib import Path
import tempfile
import unittest


SPEC = importlib.util.spec_from_file_location('mouse651_bind', Path(__file__).with_name('mouse651-bind.py'))
BINDER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BINDER)


class RouteEvidence(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        hashes = {}
        for name in ('port-ui.js', 'port-android.js', 'port.css'):
            data = ('owned unit fixture: ' + name).encode()
            (self.root / name).write_bytes(data)
            hashes[name] = hashlib.sha256(data).hexdigest()
        self.proof = {'pass': True, 'mode': 'route', 'sandbox': True,
                      'physicalPhoneVerified': False, 'nativeUSBVerified': False,
                      'pageErrors': [], 'hashes': hashes,
                      'reports': [{'name': name, 'pass': True} for name in sorted(BINDER.ROUTE_UI_CHECKS)]}

    def test_exact_route_receipt_accepts_without_claiming_a_physical_phone(self):
        BINDER.verify_route_ui(self.proof, self.root)

    def test_missing_duplicate_failed_and_relabelled_checks_are_refused(self):
        mutations = [lambda p: p['reports'].pop(),
                     lambda p: p['reports'].append(copy.deepcopy(p['reports'][0])),
                     lambda p: p['reports'][0].update(name='another-unverified-route'),
                     lambda p: p['reports'][0].update({'pass': False})]
        for mutate in mutations:
            proof = copy.deepcopy(self.proof)
            mutate(proof)
            with self.subTest(proof=proof), self.assertRaises(ValueError):
                BINDER.verify_route_ui(proof, self.root)

    def test_page_errors_wrong_mode_or_overstated_device_scope_are_refused(self):
        for key, value in [('pass', False), ('mode', 'ease'), ('sandbox', False),
                           ('physicalPhoneVerified', True), ('nativeUSBVerified', True),
                           ('nativeUSBVerified', None), ('pageErrors', ['fixture error'])]:
            with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                BINDER.verify_route_ui({**self.proof, key: value}, self.root)

    def test_missing_hash_or_changed_shipped_source_is_refused(self):
        proof = copy.deepcopy(self.proof)
        proof['hashes'].pop('port.css')
        with self.assertRaises(ValueError):
            BINDER.verify_route_ui(proof, self.root)
        (self.root / 'port-ui.js').write_text('different source')
        with self.assertRaises(ValueError):
            BINDER.verify_route_ui(self.proof, self.root)


if __name__ == '__main__':
    unittest.main()
