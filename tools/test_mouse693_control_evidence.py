"""Refuse changed package/source, forged success, lost sessions and writable guests."""
import copy
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('control_evidence', Path(__file__).with_name('mouse693-control-evidence.py'))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)


class Evidence(unittest.TestCase):
    def setUp(self):
        self.source = {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'}
        self.execution = {'sha': 'b' * 40, 'runId': '124', 'attempt': '1'}
        self.installed = {name: str(i) * 64 for i, name in enumerate(('executableSha256', 'asarSha256', 'nativeAddonSha256'), 1)}
        self.keychain = dict(ok=True, testOnly=True, loginKeychainModified=False, activated=True, restored=True,
                             ownedKeychainRemoved=True, ownedProcessesExitedBeforeRestore=True)
        self.raw = dict(schema=1, version='6.0.93', passed=True, fixtureOnly=True, physicalUserDeviceVerified=False,
                        source=self.source['sha'], sourceRun='123', sourceAttempt='1',
                        execution={'source': self.execution['sha'], 'run': '124', 'attempt': '1'},
                        installed={name: dict(size=12, sha256=self.installed[field]) for name, field in
                                   [('executable', 'executableSha256'), ('asar', 'asarSha256'), ('nativeAddon', 'nativeAddonSha256')]},
                        native=dict(pid=1234, sameOwnedExecutable=True, exit={'code': 0, 'signal': None},
                                    identity={'version': '6.0.93', 'platform': 'darwin', 'arch': 'arm64', 'test': True}),
                        owner={'loginCount': 1, 'unintendedLogoutCount': 0, 'ordinaryId': 2, 'accountId': 1, 'role': 'owner'},
                        fullscreen=[dict(fullscreen=v, sessionRetained=True, draftRetained=True, personalIdentityPreserved=True, sameSessionFamily=True) for v in (True, False)],
                        ownerChart={'count': 7, 'failure': None}, viewerChart={'count': 7, 'failure': None},
                        viewer={'role': 'viewer', 'viewerId': 2, 'entryWithoutOwnerCredentials': True,
                                'mutationsDenied': ['control-profile', 'control-revoke-others', 'control-operate', 'control-edit'],
                                'revokedOnNextRequest': True, 'personalIdentityPreserved': True, 'sameSessionFamily': True},
                        inputs=[dict(label=label, events=[{'type': 'click', 'trusted': True}]) for label in
                                ['owner-sign-in', 'enter-fullscreen', 'leave-fullscreen', 'owner-exit', 'viewer-enter',
                                 'viewer-refresh-after-revoke', 'settings-open', 'account-open', 'viewer-people', 'viewer-recommendations']],
                        requests=[dict(method=method, path='/v1/accounts' + route, status=status, at=1) for method, route, status in
                                  [('POST', '/control/login', 200), ('GET', '/control/overview', 200), ('GET', '/control-view/overview', 200),
                                   ('GET', '/control-view/dashboard', 403), ('POST', '/register', 200)]])
        self.raw['personal'] = {'schema': 1, 'checkpoints': []}
        for label in ('baseline', 'fullscreen-enter', 'fullscreen-leave', 'owner-exit', 'viewer-read', 'viewer-revoked'):
            index = len(self.raw['requests'])
            self.raw['requests'].append(dict(method='GET', path='/v1/accounts/benefits', status=200, at=1))
            self.raw['personal']['checkpoints'].append(dict(label=label, at=2, accountId=2,
                personalIdentityPreserved=True, sameSessionFamily=True, certificateVerified=True, protectedKeysUnchanged=True,
                activeProfileUnchanged=True, activeSessionCount=1, activeDeviceCount=1, intentMarkersAbsent=True,
                latestIssuedRecordPersisted=True, currentBearerAccepted=True, networkAuthenticated=True,
                refreshCount=0, successfulRefreshes=0, refreshDelta=0, successfulRefreshDelta=0, sessionBytesChanged=False,
                completedRequests=index + 1, currentBearerRequest=index))

    def verify(self, raw=None, keychain=None):
        return reader.verify_values(raw or self.raw, keychain or self.keychain, self.installed, self.source, self.execution)

    def test_fixture_shape_is_not_physical_acceptance(self):
        self.assertEqual(self.verify()['physicalUserDeviceVerified'], False)

    def test_source_package_and_native_exit_are_bound(self):
        for change in ('source', 'package', 'version', 'exit'):
            raw = copy.deepcopy(self.raw)
            if change == 'source': raw['source'] = 'c' * 40
            if change == 'package': raw['installed']['asar']['sha256'] = 'c' * 64
            if change == 'version': raw['native']['identity']['version'] = '6.0.89'
            if change == 'exit': raw['native']['exit'] = {'code': None, 'signal': 'SIGTERM'}
            with self.subTest(change=change), self.assertRaises(ValueError): self.verify(raw)

    def test_guest_cannot_gain_write_or_survive_revocation(self):
        for key, value in [('role', 'owner'), ('mutationsDenied', []), ('revokedOnNextRequest', False)]:
            raw = copy.deepcopy(self.raw); raw['viewer'][key] = value
            with self.subTest(key=key), self.assertRaises(ValueError): self.verify(raw)

    def test_lost_fullscreen_session_or_simulated_click_is_rejected(self):
        raw = copy.deepcopy(self.raw); raw['fullscreen'][0]['sessionRetained'] = False
        with self.assertRaises(ValueError): self.verify(raw)
        raw = copy.deepcopy(self.raw); raw['inputs'][1]['events'][0]['trusted'] = False
        with self.assertRaises(ValueError): self.verify(raw)

    def test_fresh_graph_and_actual_http_refusal_are_required(self):
        raw = copy.deepcopy(self.raw); raw['viewerChart']['count'] = 0
        with self.assertRaises(ValueError): self.verify(raw)
        raw = copy.deepcopy(self.raw); raw['requests'][3]['status'] = 200
        with self.assertRaises(ValueError): self.verify(raw)
        raw = copy.deepcopy(self.raw); raw['requests'][0]['Authorization'] = 'must not be archived'
        with self.assertRaises(ValueError): self.verify(raw)

    def test_success_requires_restored_disposable_keychain(self):
        for key in ('ok', 'restored', 'ownedKeychainRemoved', 'ownedProcessesExitedBeforeRestore'):
            with self.subTest(key=key), self.assertRaises(ValueError): self.verify(keychain={**self.keychain, key: False})

    def with_refresh(self):
        raw = copy.deepcopy(self.raw)
        position = raw['personal']['checkpoints'][2]['currentBearerRequest']
        raw['requests'].insert(position, dict(method='POST', path='/v1/accounts/refresh', status=200, at=1))
        for index, row in enumerate(raw['personal']['checkpoints'][2:]):
            row.update(refreshCount=1, successfulRefreshes=1, refreshDelta=int(index == 0),
                       successfulRefreshDelta=int(index == 0), sessionBytesChanged=index == 0,
                       currentBearerRequest=row['currentBearerRequest'] + 1, completedRequests=row['completedRequests'] + 1)
        return raw

    def test_legitimate_refresh_is_explicit_and_never_called_byte_unchanged(self):
        self.assertTrue(self.verify(self.with_refresh())['passed'])
        raw = self.with_refresh(); raw['fullscreen'][1]['personalSessionUnchanged'] = True
        with self.assertRaises(ValueError): self.verify(raw)

    def test_identity_family_current_bearer_and_protected_files_are_required(self):
        for field in ('personalIdentityPreserved', 'sameSessionFamily', 'certificateVerified', 'protectedKeysUnchanged',
                      'activeProfileUnchanged', 'intentMarkersAbsent', 'latestIssuedRecordPersisted',
                      'currentBearerAccepted', 'networkAuthenticated'):
            raw = self.with_refresh(); raw['personal']['checkpoints'][2][field] = False
            with self.subTest(field=field), self.assertRaises(ValueError): self.verify(raw)
        for field, value in (('activeSessionCount', 2), ('activeDeviceCount', 2), ('accountId', 3),
                             ('currentBearerRequest', 0), ('completedRequests', 999), ('refreshCount', True)):
            raw = self.with_refresh(); raw['personal']['checkpoints'][2][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError): self.verify(raw)

    def test_changed_bytes_without_completed_refresh_or_reused_checkpoint_is_rejected(self):
        for change in ('bytes', 'count', 'delta', 'failed-http', 'reused-response', 'extra-secret'):
            raw = self.with_refresh()
            rows = raw['personal']['checkpoints']
            if change == 'bytes': rows[1]['sessionBytesChanged'] = True
            if change == 'count': rows[2]['successfulRefreshes'] = 0
            if change == 'delta': rows[2]['refreshDelta'] = 0
            if change == 'failed-http': raw['requests'][rows[2]['currentBearerRequest'] - 1]['status'] = 401
            if change == 'reused-response': rows[2]['currentBearerRequest'] = rows[1]['currentBearerRequest']
            if change == 'extra-secret': rows[2]['ciphertext'] = 'must not be archived'
            with self.subTest(change=change), self.assertRaises(ValueError): self.verify(raw)

    def test_account_replacement_and_device_revocation_routes_are_forbidden(self):
        for route in ('/login', '/recover', '/logout', '/claim-owner', '/password', '/recovery-code', '/devices/' + 'a' * 32):
            raw = copy.deepcopy(self.raw)
            raw['requests'].append(dict(method='DELETE' if route.startswith('/devices/') else 'POST',
                                        path='/v1/accounts' + route, status=200, at=3))
            with self.subTest(route=route), self.assertRaises(ValueError): self.verify(raw)
        raw = copy.deepcopy(self.raw); raw['requests'].append(dict(method='POST', path='/v1/accounts/register', status=200, at=3))
        with self.assertRaises(ValueError): self.verify(raw)


if __name__ == '__main__':
    unittest.main()
