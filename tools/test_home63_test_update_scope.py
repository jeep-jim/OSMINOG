"""Exercise real ZIP-byte bindings and fail-closed test-engine provenance."""
from copy import deepcopy
import hashlib
import importlib.util
from pathlib import Path
import tempfile
import unittest
import warnings
import zipfile


SPEC = importlib.util.spec_from_file_location('mouse_test_scope', Path(__file__).with_name('home63-test-update-scope.py'))
SCOPE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(SCOPE)
INTAKE = SCOPE.INTAKE


def reviewed_fixture():
    # In-memory fixture identifiers never enable the checked-in template pin.
    run = 10001
    return {'schema': 'mouse-home63-test-engine-pin/v1', 'template': False, 'enabled': True,
            'engine': {'kind': 'diagnostic-custom-rgba', 'coordinate': INTAKE.COORDINATE,
                       'aar': {'size': 100, 'sha256': 'a' * 64},
                       'provenance': {'repository': INTAKE.REPO, 'source': 'b' * 40,
                                      'run': run, 'attempt': 1, 'job': 10002,
                                      'artifact': {'id': 10003, 'name': f'mouse63-test-gecko-maven-{run}-1',
                                                   'size': 120, 'sha256': 'c' * 64},
                                      'aarMember': INTAKE.AAR_MEMBER}},
            'evidenceArtifact': {'id': 10004, 'name': f'mouse63-fat-package-diagnostic-{run}-1',
                                 'size': 80, 'sha256': 'd' * 64}}


class FakeAPI:
    def __init__(self, pin):
        origin = pin['engine']['provenance']
        self.run = {'id': origin['run'], 'run_attempt': 1, 'head_sha': origin['source'],
                    'head_branch': INTAKE.BRANCH, 'path': INTAKE.WORKFLOW, 'event': 'push',
                    'repository': {'full_name': INTAKE.REPO, 'id': 123},
                    'head_repository': {'full_name': INTAKE.REPO, 'id': 123},
                    'status': 'completed', 'conclusion': 'success'}
        self.jobs = {'total_count': 1, 'jobs': [
            {'id': origin['job'], 'name': 'package-diagnostic', 'head_sha': origin['source'],
             'run_id': origin['run'], 'run_attempt': 1, 'status': 'completed', 'conclusion': 'success',
             'started_at': '2026-12-09T10:00:00Z', 'completed_at': '2026-12-09T10:20:00Z'}]}
        self.artifacts = {}
        for item in (origin['artifact'], pin['evidenceArtifact']):
            self.artifacts[item['id']] = {'id': item['id'], 'name': item['name'],
                'size_in_bytes': item['size'], 'digest': 'sha256:' + item['sha256'], 'expired': False,
                'workflow_run': {'id': origin['run'], 'head_sha': origin['source'],
                                 'repository_id': 123, 'head_repository_id': 123},
                'created_at': '2026-12-09T10:18:00Z', 'updated_at': '2026-12-09T10:19:00Z'}

    def api(self, suffix, label):
        if label == 'diagnostic-run':
            return self.run
        if label == 'diagnostic-jobs':
            return self.jobs
        return self.artifacts[int(suffix.rsplit('/', 1)[1])]


class PinAndProvenanceTests(unittest.TestCase):
    def test_reviewed_diagnostic_pin_and_exact_successful_job(self):
        pin = reviewed_fixture()
        self.assertEqual(INTAKE.validate_pin(pin), pin['engine'])
        INTAKE.verify_api(FakeAPI(pin), pin)

    def test_template_or_public_engine_cannot_enter_test_update(self):
        for mutation in ('template', 'disabled', 'public', 'unknown-field', 'wrong-aar'):
            with self.subTest(mutation=mutation):
                pin = reviewed_fixture()
                if mutation == 'template': pin['template'] = True
                if mutation == 'disabled': pin['enabled'] = False
                if mutation == 'public': pin['engine']['kind'] = 'public-maven'
                if mutation == 'unknown-field': pin['productionQualified'] = True
                if mutation == 'wrong-aar': pin['engine']['provenance']['aarMember'] = 'other.aar'
                with self.assertRaises(ValueError): INTAKE.validate_pin(pin)

    def test_artifacts_must_be_distinct_and_same_run_attempt(self):
        for mutation in ('same-id', 'wrong-attempt', 'zero-id', 'bad-hash', 'boolean-size'):
            with self.subTest(mutation=mutation):
                pin = reviewed_fixture()
                if mutation == 'same-id': pin['evidenceArtifact']['id'] = pin['engine']['provenance']['artifact']['id']
                if mutation == 'wrong-attempt': pin['engine']['provenance']['attempt'] = 2
                if mutation == 'zero-id': pin['evidenceArtifact']['id'] = 0
                if mutation == 'bad-hash': pin['evidenceArtifact']['sha256'] = 'g' * 64
                if mutation == 'boolean-size': pin['engine']['aar']['size'] = True
                with self.assertRaises(ValueError): INTAKE.validate_pin(pin)

    def test_failed_or_different_run_and_job_are_rejected(self):
        for mutation in ('run-failure', 'wrong-branch', 'job-failure', 'job-attempt', 'extra-job'):
            with self.subTest(mutation=mutation):
                pin = reviewed_fixture(); api = FakeAPI(pin)
                if mutation == 'run-failure': api.run['conclusion'] = 'failure'
                if mutation == 'wrong-branch': api.run['head_branch'] = 'main'
                if mutation == 'job-failure': api.jobs['jobs'][0]['conclusion'] = 'failure'
                if mutation == 'job-attempt': api.jobs['jobs'][0]['run_attempt'] = 2
                if mutation == 'extra-job': api.jobs['jobs'].append(deepcopy(api.jobs['jobs'][0]))
                with self.assertRaises(ValueError): INTAKE.verify_api(api, pin)

    def test_artifact_hash_origin_expiry_and_job_time_are_checked(self):
        for mutation in ('hash', 'head', 'run', 'expired', 'timestamp', 'size'):
            with self.subTest(mutation=mutation):
                pin = reviewed_fixture(); api = FakeAPI(pin)
                artifact = api.artifacts[pin['engine']['provenance']['artifact']['id']]
                if mutation == 'hash': artifact['digest'] = 'sha256:' + '0' * 64
                if mutation == 'head': artifact['workflow_run']['head_sha'] = '0' * 40
                if mutation == 'run': artifact['workflow_run']['id'] += 1
                if mutation == 'expired': artifact['expired'] = True
                if mutation == 'timestamp': artifact['created_at'] = '2026-12-09T09:59:00Z'
                if mutation == 'size': artifact['size_in_bytes'] += 1
                with self.assertRaises(ValueError): INTAKE.verify_api(api, pin)


class EngineByteTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.payloads = {'assets/omni.ja': b'actual fixture omni bytes'}
        for abi in INTAKE.U.ABIS:
            for index in range(15):
                name = 'libxul.so' if index == 0 else f'libfixture{index}.so'
                self.payloads['jni/' + abi + '/' + name] = (abi + ':' + name).encode()
        self.members = {name: {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
                        for name, data in self.payloads.items()}
        self.entries = SCOPE.engine_entries(self.members)

    def tearDown(self):
        self.temp.cleanup()

    def apk(self, changes=None, omit=None, extra=None):
        path = self.root / 'candidate.apk'
        with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as archive:
            for name, data in self.payloads.items():
                target = 'lib/' + name[4:] if name.startswith('jni/') else name
                if target != omit:
                    archive.writestr(target, (changes or {}).get(target, data))
            archive.writestr('AndroidManifest.xml', b'fixture application manifest')
            for name, data in extra or []:
                archive.writestr(name, data)
        return path

    def test_real_zip_hashes_bind_all46_engine_members(self):
        self.assertEqual(len(self.entries), 46)
        SCOPE.match_apk(self.apk(), self.entries)

    def test_each_native_abi_and_omni_tampering_is_rejected(self):
        for name in ['lib/' + abi + '/libxul.so' for abi in INTAKE.U.ABIS] + ['assets/omni.ja']:
            with self.subTest(member=name):
                original = self.payloads[self.entries[name]['aarMember']]
                changed = bytes([original[0] ^ 1]) + original[1:]
                with self.assertRaises(ValueError):
                    SCOPE.match_apk(self.apk(changes={name: changed}), self.entries)

    def test_missing_engine_member_is_rejected(self):
        for name in ('assets/omni.ja', 'lib/armeabi-v7a/libxul.so'):
            with self.subTest(member=name), self.assertRaises(ValueError):
                SCOPE.match_apk(self.apk(omit=name), self.entries)

    def test_duplicate_or_unsafe_zip_entries_are_rejected(self):
        for name in ('assets/omni.ja', '../escaped'):
            with self.subTest(member=name), warnings.catch_warnings():
                warnings.simplefilter('ignore', UserWarning)
                with self.assertRaises(INTAKE.U.Refusal):
                    SCOPE.match_apk(self.apk(extra=[(name, b'bad')]), self.entries)

    def test_missing_abi_or_incomplete_member_inventory_is_rejected(self):
        for name in ('jni/arm64-v8a/libxul.so', 'assets/omni.ja'):
            members = deepcopy(self.members); del members[name]
            with self.subTest(member=name), self.assertRaises(ValueError):
                SCOPE.engine_entries(members)


if __name__ == '__main__':
    unittest.main()
