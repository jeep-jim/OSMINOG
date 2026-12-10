"""Exercise Android64 consumer, package and native-evidence refusal boundaries."""
import copy
import hashlib
import importlib.util
from pathlib import Path
import struct
import unittest
import zlib


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


INTAKE = load('mouse64_test_intake', 'receive-gecko64-test-update.py')
SCOPE = load('mouse64_test_scope', 'home64-test-update-scope.py')
PACKAGE = load('mouse64_test_package', 'mouse664-package.py')
NATIVE = load('mouse64_test_native', 'home64-test-update-native.py')


class ConsumerBoundaryTests(unittest.TestCase):
    def test_only_exact_owned64_workflow_receives_engine(self):
        environment = {'CI': 'true', 'GITHUB_ACTIONS': 'true', 'GITHUB_REPOSITORY': 'jeep-jim/OSMINOG',
                       'GITHUB_REF_NAME': 'mouse/android64-simplify',
                       'GITHUB_WORKFLOW': 'Mouse64 interface test update source and gestures'}
        INTAKE.validate_consumer_environment(environment)
        for key, value in [('CI', 'false'), ('GITHUB_ACTIONS', ''),
                           ('GITHUB_REPOSITORY', 'jeep-jim/OSMINOG-Releases'),
                           ('GITHUB_REF_NAME', 'mouse/android63-test-update'), ('GITHUB_REF_NAME', 'main'),
                           ('GITHUB_WORKFLOW', 'Mouse63 test update source and gestures')]:
            with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                INTAKE.validate_consumer_environment({**environment, key: value})

    def test_reviewed_engine_pin_cannot_be_replaced_or_silently_rewritten(self):
        raw = Path(__file__).with_name('mouse63-test-engine-pin.json').read_bytes()
        pin, engine = INTAKE.validate_reviewed_pin(raw, INTAKE.PIN_SHA256)
        self.assertEqual(engine, pin['engine'])
        for changed, digest in [(raw + b' ', INTAKE.PIN_SHA256),
                                (raw + b' ', hashlib.sha256(raw + b' ').hexdigest()),
                                (raw, '0' * 64)]:
            with self.subTest(digest=digest), self.assertRaises(ValueError):
                INTAKE.validate_reviewed_pin(changed, digest)

    def test_build_binds_exact_version_package_source_run_and_attempt(self):
        source = 'a' * 40
        build = {'source': source, 'run': 1, 'attempt': 1, 'applicationId': 'black.mouse.home',
                 'version': '6.0.64', 'versionCode': 664, 'unsigned': True}
        SCOPE.validate_build_identity(build, source, 1, 1)
        for key, value in [('source', 'b' * 40), ('run', 2), ('attempt', 2),
                           ('applicationId', 'black.mouse.home.debug'), ('version', '6.0.63'),
                           ('versionCode', 663), ('versionCode', '664'), ('unsigned', False)]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                SCOPE.validate_build_identity({**build, key: value}, source, 1, 1)


class PackageIdentityTests(unittest.TestCase):
    REPORT = """package: name='black.mouse.home' versionCode='664' versionName='6.0.64'
sdkVersion:'26'
targetSdkVersion:'35'
application-label:'Mouse'
launchable-activity: name='black.mouse.home.MainActivity'
"""

    def test_current_unsigned_identity_accepts_both_aosp_minimum_labels(self):
        PACKAGE.validate_badging(self.REPORT)
        PACKAGE.validate_badging(self.REPORT.replace('sdkVersion:', 'minSdkVersion:'))

    def test_other_versions_debug_packages_and_ambiguous_identity_are_refused(self):
        candidates = [self.REPORT.replace("versionCode='664'", "versionCode='663'"),
                      self.REPORT.replace("versionName='6.0.64'", "versionName='6.0.65'"),
                      self.REPORT.replace("name='black.mouse.home'", "name='black.mouse.home.debug'"),
                      self.REPORT.replace("versionCode='664'", "versionCode='664' versionCode='663'"),
                      self.REPORT + 'application-debuggable\n',
                      self.REPORT.replace("targetSdkVersion:'35'", "targetSdkVersion:'34'")]
        for report in candidates:
            with self.subTest(report=report.splitlines()[0]), self.assertRaises(AssertionError):
                PACKAGE.validate_badging(report)


def png_bytes():
    def chunk(kind, data):
        return struct.pack('!I', len(data)) + kind + data + struct.pack('!I', zlib.crc32(kind + data) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!2I5B', 2, 2, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress((b'\0' + b'\x80\x90\xa0' * 2) * 2)) + chunk(b'IEND', b''))


class NativeEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.raw = png_bytes()
        self.proof = {'schema': 'mouse-home64-simplify-v1', 'fixture': True, 'passed': True,
                      'physicalPhoneVerified': False,
                      'cases': [{'id': name, 'passed': True} for name in sorted(NATIVE.UI_CASES)],
                      'screenshots': [{'file': name, 'size': len(self.raw),
                                       'sha256': hashlib.sha256(self.raw).hexdigest()}
                                      for name in sorted(NATIVE.UI_SCREENSHOTS)]}

    def check(self, proof):
        return NATIVE.verify_interface_evidence(proof, lambda _: self.raw, NATIVE.NATIVE.decode_compositor_png)

    def test_original_png_bytes_and_dimensions_are_verified(self):
        result = self.check(self.proof)
        self.assertEqual(result['captures']['home64-settings.png']['width'], 2)
        self.assertEqual(result['captures']['home64-settings.png']['height'], 2)
        self.assertFalse(result['physicalPhoneVerified'])

    def test_failures_duplicate_cases_and_forged_or_unsafe_captures_are_refused(self):
        for mutation in ('case-failure', 'case-duplicate', 'case-missing', 'case-foreign', 'proof-failure', 'physical-claim',
                         'capture-hash', 'capture-size', 'capture-path', 'capture-duplicate', 'capture-missing', 'no-captures'):
            proof = copy.deepcopy(self.proof)
            if mutation == 'case-failure': proof['cases'][0]['passed'] = False
            if mutation == 'case-duplicate': proof['cases'] *= 2
            if mutation == 'case-missing': proof['cases'].pop()
            if mutation == 'case-foreign': proof['cases'][0]['id'] = 'not-the-native-case'
            if mutation == 'proof-failure': proof['passed'] = False
            if mutation == 'physical-claim': proof['physicalPhoneVerified'] = True
            if mutation == 'capture-hash': proof['screenshots'][0]['sha256'] = '0' * 64
            if mutation == 'capture-size': proof['screenshots'][0]['size'] += 1
            if mutation == 'capture-path': proof['screenshots'][0]['file'] = '../home64-settings.png'
            if mutation == 'capture-duplicate': proof['screenshots'] *= 2
            if mutation == 'capture-missing': proof['screenshots'].pop()
            if mutation == 'no-captures': proof['screenshots'] = []
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                self.check(proof)


if __name__ == '__main__':
    unittest.main()
