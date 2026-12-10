"""Synthetic refusal coverage for the real-network evidence reader; no native PASS claims."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from urllib.parse import urlencode
import warnings
import zipfile


SPEC = importlib.util.spec_from_file_location('home64_filter_reader_tests', Path(__file__).with_name('home64-filter-evidence.py'))
FILTER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(FILTER)
ASSET_BYTES = {name: ('synthetic reader fixture: ' + name).encode() for name in FILTER.ASSETS}
ASSET_DIGESTS = {name: hashlib.sha256(raw).hexdigest() for name, raw in ASSET_BYTES.items()}


def instrumentation():
    klass, method = FILTER.SELECTOR.split('#')
    return (f'INSTRUMENTATION_STATUS: class={klass}\nINSTRUMENTATION_STATUS: test={method}\n'
            'OK (1 test)\n').encode()


def fixture():
    proof = {'schema': 'mouse-home64-filter-v1', 'fixture': True, 'passed': True, 'physicalPhoneVerified': False,
             'extensionId': 'mouse-filter@mouse.black', 'assetDigests': dict(ASSET_DIGESTS),
             'recreation': dict.fromkeys(FILTER.RECREATION, True), 'cases': [],
             'uiPolicyActions': [{'name': name, 'beforeChecked': before, 'afterChecked': after,
                                  'clicked': clicked, 'storedEnabled': after, 'policyRepublished': False}
                                 for name, before, after, clicked in (
                                     ('enabled', True, True, False), ('disabled', True, False, True),
                                     ('reenabled', False, True, True))]}
    for name in FILTER.CASES:
        enabled, excluded = name != 'disabled', name in ('exception', 'exception-after-recreation')
        case = {'name': name, 'enabled': enabled, 'excludedHosts': ['127.0.0.1'] if excluded else [], 'visits': []}
        proof['cases'].append(case)
        for index, page_host in enumerate(FILTER.HOSTS):
            blocked = enabled and not (excluded and index == 0)
            phase = name + '-' + str(index)
            events = {'allowedScript': 'load', 'allowedMedia': 'loadedmetadata',
                      'adScript': 'error' if blocked else 'load', 'adMedia': 'error' if blocked else 'loadedmetadata'}
            records = []
            counts = dict.fromkeys(FILTER.REQUESTS.values(), 0)
            for path, key in FILTER.REQUESTS.items():
                if blocked and key in ('adScript', 'adMedia'):
                    continue
                query = {'phase': phase}
                if key == 'report':
                    query['events'] = json.dumps(events, separators=(',', ':'))
                records.append({'method': 'GET', 'host': page_host if key in ('page', 'report') else FILTER.HOSTS[1 - index],
                                'path': path + '?' + urlencode(query)})
                counts[key] += 1
            case['visits'].append({'pageHost': page_host, 'resourceHost': FILTER.HOSTS[1 - index],
                                   'phase': phase, 'events': events, 'requests': counts,
                                   'serverRequests': records, 'settled': True})
    return proof


def write_apk(path, assets=ASSET_BYTES, duplicate=None):
    with warnings.catch_warnings():
        warnings.simplefilter('ignore', UserWarning)
        with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as archive:
            for name, raw in assets.items():
                archive.writestr('assets/filter/' + name, raw)
            if duplicate is not None:
                archive.writestr('assets/filter/' + duplicate, assets[duplicate])
    return path


class FilterEvidenceTests(unittest.TestCase):
    def check(self, proof):
        return FILTER.verify_filter_evidence(proof, ASSET_DIGESTS)

    def test_all_policy_transitions_bind_two_top_hosts_and_original_request_records(self):
        proof = FILTER.decode_json(json.dumps(fixture()).encode())
        # Real media requests may repeat; the reader must preserve actual counts.
        visit = proof['cases'][0]['visits'][0]
        visit['serverRequests'].append(copy.deepcopy(visit['serverRequests'][2]))
        visit['requests']['allowedMedia'] += 1
        review = self.check(proof)
        self.assertEqual(len(review['visits']), 12)
        self.assertEqual(review['cases'], list(FILTER.CASES))
        self.assertEqual(review['visits'][0]['requests']['allowedMedia'], 2)
        self.assertFalse(review['visits'][6]['blocked'])
        self.assertTrue(review['visits'][7]['blocked'])
        self.assertFalse(review['physicalPhoneVerified'])

    def test_missing_or_inconsistent_server_records_cannot_be_replaced_by_pass_flags(self):
        for mutation in ('absent-raw', 'empty-raw', 'forged-count', 'missing-control', 'blocked-hit',
                         'disabled-ad-missing', 'wrong-host', 'wrong-phase', 'report-events', 'unsettled', 'boolean-count'):
            proof = fixture()
            visit = proof['cases'][0]['visits'][0]
            if mutation == 'absent-raw': del visit['serverRequests']
            if mutation == 'empty-raw': visit['serverRequests'] = []
            if mutation == 'forged-count': visit['requests']['allowedScript'] += 1
            if mutation == 'missing-control':
                visit['serverRequests'].pop(1); visit['requests']['allowedScript'] = 0
            if mutation == 'blocked-hit':
                visit['serverRequests'].append({'method': 'GET', 'host': 'localhost', 'path': '/ads/slideup.js?phase=enabled-0'})
                visit['requests']['adScript'] = 1
            if mutation == 'disabled-ad-missing':
                visit = proof['cases'][1]['visits'][0]
                visit['serverRequests'] = [row for row in visit['serverRequests'] if not row['path'].startswith('/ads/slideup.js?')]
                visit['requests']['adScript'] = 0
            if mutation == 'wrong-host': visit['serverRequests'][1]['host'] = '127.0.0.1'
            if mutation == 'wrong-phase': visit['serverRequests'][1]['path'] = '/allowed.js?phase=disabled-0'
            if mutation == 'report-events': visit['serverRequests'][-1]['path'] = '/settled?' + urlencode({'phase': 'enabled-0', 'events': '{}'})
            if mutation == 'unsettled': visit['settled'] = False
            if mutation == 'boolean-count': visit['requests']['page'] = True
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                self.check(proof)

    def test_wildcard_exceptions_and_resource_host_exceptions_are_refused(self):
        for mutation in ('both-excluded', 'resource-host-excluded', 'exception-leak'):
            proof = fixture()
            case = proof['cases'][3]
            if mutation == 'both-excluded': case['excludedHosts'] = list(FILTER.HOSTS)
            if mutation == 'resource-host-excluded': case['excludedHosts'] = ['localhost']
            if mutation == 'exception-leak':
                case['visits'][1]['events'].update(adScript='load', adMedia='loadedmetadata')
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                self.check(proof)

    def test_missing_transitions_ui_actions_recreation_and_substituted_assets_are_refused(self):
        for mutation in ('missing-case', 'reordered-case', 'missing-ui', 'unclicked-ui', 'forced-republication',
                         'recreated-policy', 'foreign-extension', 'changed-assets', 'physical-claim', 'extra-field'):
            proof = fixture()
            if mutation == 'missing-case': proof['cases'].pop()
            if mutation == 'reordered-case': proof['cases'][0], proof['cases'][1] = proof['cases'][1], proof['cases'][0]
            if mutation == 'missing-ui': proof['uiPolicyActions'].pop()
            if mutation == 'unclicked-ui': proof['uiPolicyActions'][1]['clicked'] = False
            if mutation == 'forced-republication': proof['uiPolicyActions'][2]['policyRepublished'] = True
            if mutation == 'recreated-policy': proof['recreation']['samePolicyOwner'] = False
            if mutation == 'foreign-extension': proof['extensionId'] = 'other@extension'
            if mutation == 'changed-assets': proof['assetDigests']['matcher.js'] = '0' * 64
            if mutation == 'physical-claim': proof['physicalPhoneVerified'] = True
            if mutation == 'extra-field': proof['assumedFromBoolean'] = True
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                self.check(proof)

    def test_original_instrumentation_requires_exact_single_successful_method(self):
        raw = instrumentation()
        self.assertEqual(FILTER.verify_instrumentation(raw)['sha256'], hashlib.sha256(raw).hexdigest())
        for changed in (raw.replace(b'HomeFilter64NativeTest', b'OtherTest'),
                        raw.replace(b'nativeNetworkFilterPreservesLocalPolicy', b'otherMethod'),
                        raw.replace(b'OK (1 test)', b'OK (2 tests)'), raw + b'OK (1 test)\n',
                        raw + b'INSTRUMENTATION_FAILED\n', b''):
            with self.subTest(raw=changed), self.assertRaises(ValueError):
                FILTER.verify_instrumentation(changed)

    def test_packaged_assets_are_read_and_changed_missing_or_duplicate_assets_are_refused(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'fixture.apk'
            write_apk(path)
            original = path.read_bytes()
            self.assertEqual(FILTER.apk_asset_digests(path), ASSET_DIGESTS)
            self.assertEqual(path.read_bytes(), original)
            write_apk(path, {**ASSET_BYTES, 'adapter.js': b'changed'})
            with self.assertRaises(ValueError): FILTER.verify_filter_evidence(fixture(), FILTER.apk_asset_digests(path))
            write_apk(path, {key: value for key, value in ASSET_BYTES.items() if key != 'easylist.txt'})
            with self.assertRaises(ValueError): FILTER.apk_asset_digests(path)
            write_apk(path, duplicate='matcher.js')
            with self.assertRaises(ValueError): FILTER.apk_asset_digests(path)

    def test_ambiguous_original_json_and_unsafe_request_targets_are_refused(self):
        for raw in (b'{"passed":true,"passed":false}', b'{"count":NaN}', b''):
            with self.subTest(raw=raw), self.assertRaises(ValueError): FILTER.decode_json(raw)
        for target in ('https://foreign.test/allowed.js?phase=enabled-0', '/allowed.js?phase=enabled-0&phase=enabled-0',
                       '/allowed.js?phase=enabled-0#fragment', '/foreign.js?phase=enabled-0'):
            proof = fixture()
            proof['cases'][0]['visits'][0]['serverRequests'][1]['path'] = target
            with self.subTest(target=target), self.assertRaises(ValueError): self.check(proof)


if __name__ == '__main__':
    unittest.main()
