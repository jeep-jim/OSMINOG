"""Exercise Android test consumer, package and native-evidence refusal boundaries."""
import copy
import hashlib
import importlib.util
from pathlib import Path
import struct
import unittest
import zlib

from home_android_test_release import ANDROID64, ANDROID65, ANDROID66, ANDROID67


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
    def test_only_exact_owned_workflow_branch_pairs_receive_engine(self):
        environment = {'CI': 'true', 'GITHUB_ACTIONS': 'true', 'GITHUB_REPOSITORY': 'jeep-jim/OSMINOG',
                       'GITHUB_REF_NAME': 'mouse/android64-simplify',
                       'GITHUB_WORKFLOW': 'Mouse64 interface test update source and gestures'}
        controls = {**environment, 'GITHUB_REF_NAME': 'mouse/android65-controls',
                    'GITHUB_WORKFLOW': 'Mouse65 controls test update source and gestures'}
        mobile = {**environment, 'GITHUB_REF_NAME': 'mouse/android66-mobile',
                  'GITHUB_WORKFLOW': 'Mouse66 mobile test update source and gestures'}
        home = {**environment, 'GITHUB_REF_NAME': 'mouse/android67-home',
                'GITHUB_WORKFLOW': 'Mouse67 home test update source and gestures'}
        for current, wrong, expected in [(environment, controls, ANDROID64), (controls, environment, ANDROID65),
                                          (mobile, controls, ANDROID66), (home, mobile, ANDROID67)]:
            self.assertEqual(INTAKE.owned_release(current), expected)
            for key, value in [('CI', 'false'), ('GITHUB_ACTIONS', ''),
                               ('GITHUB_REPOSITORY', 'jeep-jim/OSMINOG-Releases'),
                               ('GITHUB_REF_NAME', 'mouse/android63-test-update'), ('GITHUB_REF_NAME', 'main'),
                               ('GITHUB_WORKFLOW', 'Mouse63 test update source and gestures'),
                               ('GITHUB_REF_NAME', wrong['GITHUB_REF_NAME']), ('GITHUB_WORKFLOW', wrong['GITHUB_WORKFLOW'])]:
                with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                    INTAKE.owned_release({**current, key: value})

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
        controls = {**build, 'version': '6.0.65', 'versionCode': 665}
        mobile = {**build, 'version': '6.0.66', 'versionCode': 666}
        home = {**build, 'version': '6.0.67', 'versionCode': 667}
        for current, release, other in [(build, ANDROID64, ANDROID65), (controls, ANDROID65, ANDROID64),
                                         (mobile, ANDROID66, ANDROID65), (home, ANDROID67, ANDROID66)]:
            SCOPE.validate_build_identity(current, source, 1, 1, release)
            for key, value in [('source', 'b' * 40), ('run', 2), ('attempt', 2),
                               ('applicationId', 'black.mouse.home.debug'), ('version', '6.0.63'),
                               ('versionCode', 663), ('versionCode', str(release.code)), ('unsigned', False),
                               ('version', other.version), ('versionCode', other.code)]:
                with self.subTest(key=key), self.assertRaises(ValueError):
                    SCOPE.validate_build_identity({**current, key: value}, source, 1, 1, release)


class PackageIdentityTests(unittest.TestCase):
    REPORT = """package: name='black.mouse.home' versionCode='664' versionName='6.0.64'
sdkVersion:'26'
targetSdkVersion:'35'
application-label:'Mouse'
launchable-activity: name='black.mouse.home.MainActivity'
"""

    def test_current_unsigned_identity_accepts_both_aosp_minimum_labels(self):
        controls = self.REPORT.replace("versionCode='664'", "versionCode='665'").replace('6.0.64', '6.0.65')
        mobile = self.REPORT.replace("versionCode='664'", "versionCode='666'").replace('6.0.64', '6.0.66')
        home = self.REPORT.replace("versionCode='664'", "versionCode='667'").replace('6.0.64', '6.0.67')
        for report, release, other in [(self.REPORT, ANDROID64, ANDROID65), (controls, ANDROID65, ANDROID64),
                                        (mobile, ANDROID66, ANDROID65), (home, ANDROID67, ANDROID66)]:
            PACKAGE.validate_badging(report, release)
            PACKAGE.validate_badging(report.replace('sdkVersion:', 'minSdkVersion:'), release)
            with self.assertRaises(AssertionError):
                PACKAGE.validate_badging(report, other)

    def test_other_versions_debug_packages_and_ambiguous_identity_are_refused(self):
        candidates = [self.REPORT.replace("versionCode='664'", "versionCode='663'"),
                      self.REPORT.replace("versionName='6.0.64'", "versionName='6.0.65'"),
                      self.REPORT.replace("name='black.mouse.home'", "name='black.mouse.home.debug'"),
                      self.REPORT.replace("versionCode='664'", "versionCode='664' versionCode='663'"),
                      self.REPORT + 'application-debuggable\n',
                      self.REPORT.replace("targetSdkVersion:'35'", "targetSdkVersion:'34'")]
        for report in candidates:
            with self.subTest(report=report.splitlines()[0]), self.assertRaises(AssertionError):
                PACKAGE.validate_badging(report, ANDROID64)


def png_bytes(overrides=None, uniform=None):
    def chunk(kind, data):
        return struct.pack('!I', len(data)) + kind + data + struct.pack('!I', zlib.crc32(kind + data) & 0xffffffff)
    pixels = overrides or {}
    rows = b''.join(b'\0' + b''.join(bytes(pixels.get((x, y), uniform or
        ((128, 144, 160, 255) if y < 32 else (96, 112, 128, 255)))) for x in range(24)) for y in range(64))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!2I5B', 24, 64, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))


def page_frames():
    return [{'file': 'home64-page-' + name + '.png', 'viewBounds': [2, 4, 22, 60], 'matched': True,
             'samples': [{'x': x, 'y': y, 'actual': color, 'expected': color}
                         for y, color in ((10, '#8090a0'), (53, '#607080')) for x in (7, 17)]}
            for name in ('dark', 'reading', 'light')]


class NativeEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.raw = png_bytes()
        self.proof = {'schema': 'mouse-home64-simplify-v1', 'fixture': True, 'passed': True,
                      'physicalPhoneVerified': False,
                      'cases': [{'id': name, 'passed': True} for name in sorted(NATIVE.UI_CASES)],
                      'screenshots': [{'file': name, 'size': len(self.raw),
                                       'sha256': hashlib.sha256(self.raw).hexdigest()}
                                      for name in sorted(NATIVE.UI_SCREENSHOTS)], 'pageFrames': page_frames()}

    def check(self, proof):
        return NATIVE.verify_interface_evidence(proof, lambda _: self.raw, NATIVE.NATIVE.decode_compositor_png)

    def test_original_png_bytes_and_dimensions_are_verified(self):
        result = self.check(self.proof)
        self.assertEqual(result['captures']['home64-settings.png']['width'], 24)
        self.assertEqual(result['captures']['home64-settings.png']['height'], 64)
        self.assertEqual(result['pageFrames'], self.proof['pageFrames'])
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

    def test_missing_duplicate_partial_or_falsely_matched_page_frames_are_refused(self):
        for mutation in ('absent', 'missing', 'duplicate', 'foreign', 'failed', 'claimed-string',
                         'extra-field', 'missing-sample', 'extra-sample', 'reported-color', 'invalid-color'):
            proof = copy.deepcopy(self.proof)
            frames = proof['pageFrames']
            if mutation == 'absent': del proof['pageFrames']
            if mutation == 'missing': frames.pop()
            if mutation == 'duplicate': frames[2] = copy.deepcopy(frames[0])
            if mutation == 'foreign': frames[0]['file'] = 'home64-settings.png'
            if mutation == 'failed': frames[0]['matched'] = False
            if mutation == 'claimed-string': frames[0]['matched'] = 'true'
            if mutation == 'extra-field': frames[0]['assumedPainted'] = True
            if mutation == 'missing-sample': frames[0]['samples'].pop()
            if mutation == 'extra-sample': frames[0]['samples'].append(copy.deepcopy(frames[0]['samples'][0]))
            if mutation == 'reported-color': frames[0]['samples'][0]['actual'] = '#8190a0'
            if mutation == 'invalid-color': frames[0]['samples'][0]['expected'] = '#8090a0ff'
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                self.check(proof)

    def test_viewport_bounds_and_all_four_sample_coordinates_are_independent(self):
        for mutation in ('negative-left', 'past-right', 'past-bottom', 'empty', 'too-short',
                         'boolean-bound', 'wrong-quarter', 'wrong-row', 'duplicate-point',
                         'out-of-bounds-point', 'reordered', 'boolean-point'):
            proof = copy.deepcopy(self.proof)
            frame = proof['pageFrames'][0]
            if mutation == 'negative-left': frame['viewBounds'][0] = -1
            if mutation == 'past-right': frame['viewBounds'][2] = 25
            if mutation == 'past-bottom': frame['viewBounds'][3] = 65
            if mutation == 'empty': frame['viewBounds'][2] = 2
            if mutation == 'too-short': frame['viewBounds'][3] = 28
            if mutation == 'boolean-bound': frame['viewBounds'][0] = True
            if mutation == 'wrong-quarter': frame['samples'][0]['x'] += 1
            if mutation == 'wrong-row': frame['samples'][0]['y'] += 1
            if mutation == 'duplicate-point': frame['samples'][1] = copy.deepcopy(frame['samples'][0])
            if mutation == 'out-of-bounds-point': frame['samples'][0]['x'] = 24
            if mutation == 'reordered': frame['samples'].reverse()
            if mutation == 'boolean-point': frame['samples'][0]['x'] = True
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                self.check(proof)

    def test_original_opaque_pixels_override_success_claims_even_after_rebinding_hash(self):
        for mutation in ('black-frame', 'black-with-forged-colors', 'transparent-sample', 'wrong-pixel'):
            proof = copy.deepcopy(self.proof)
            name = 'home64-page-dark.png'
            if mutation.startswith('black'):
                changed = png_bytes(uniform=(0, 0, 0, 255))
            elif mutation == 'transparent-sample':
                changed = png_bytes(overrides={(7, 10): (128, 144, 160, 254)})
            else:
                changed = png_bytes(overrides={(7, 10): (132, 144, 160, 255)})
            if mutation == 'black-with-forged-colors':
                for sample in proof['pageFrames'][0]['samples']:
                    sample.update(actual='#000000', expected='#000000')
            for capture in proof['screenshots']:
                if capture['file'] == name:
                    capture.update(size=len(changed), sha256=hashlib.sha256(changed).hexdigest())
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                NATIVE.verify_interface_evidence(proof, lambda file: changed if file == name else self.raw,
                                                 NATIVE.NATIVE.decode_compositor_png)

    def test_rgb_tolerance_accepts_three_but_not_four_and_requires_one_color_per_edge(self):
        for delta in (3, 4):
            proof = copy.deepcopy(self.proof)
            for frame in proof['pageFrames']:
                for sample in frame['samples']:
                    channels = [int(sample['actual'][at:at + 2], 16) + delta for at in (1, 3, 5)]
                    sample['expected'] = '#' + bytes(channels).hex()
            if delta == 3:
                self.assertTrue(self.check(proof)['passed'])
            else:
                with self.assertRaises(ValueError): self.check(proof)
        proof = copy.deepcopy(self.proof)
        proof['pageFrames'][0]['samples'][0]['expected'] = '#8190a0'
        with self.assertRaises(ValueError): self.check(proof)


if __name__ == '__main__':
    unittest.main()
