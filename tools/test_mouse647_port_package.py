"""Synthetic aapt2 formatting/parser tests; no claim about a built APK."""
import importlib.util
from pathlib import Path
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / 'desktop/port-companion/android/package-artifact.py'
SPEC = importlib.util.spec_from_file_location('mouse647_port_package', SCRIPT)
P = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(P)
PACKAGE = "package: name='black.mouse.port' versionCode='652' versionName='6.0.52' platformBuildVersionName='15' compileSdkVersion='35'\n"


def badging(label='minSdkVersion'):
    return PACKAGE + label + ":'26'\ntargetSdkVersion:'35'\napplication-label:'Port · Mouse'\n"


class PortPackageMetadata(unittest.TestCase):
    def test_aosp_current_and_legacy_minimum_labels_require_same_actual_values(self):
        for label in ('minSdkVersion', 'sdkVersion'):
            with self.subTest(label=label):
                result = P.validate_badging(badging(label))
                self.assertEqual(result, {'packageName': 'black.mouse.port', 'versionCode': 652, 'versionName': '6.0.52',
                                         'minSdkVersion': 26, 'targetSdkVersion': 35, 'minSdkLabel': label, 'debuggable': False})

    def test_crlf_and_whitespace_do_not_change_manifest_meaning(self):
        value = ' \t' + PACKAGE.rstrip() + '  \r\n minSdkVersion:  \'26\' \r\n targetSdkVersion : \'35\'\t\r\n'
        self.assertEqual(P.validate_badging(value)['minSdkVersion'], 26)

    def test_wrong_missing_codename_or_trailing_sdk_fields_fail_closed(self):
        changes = [('minSdkVersion:\'26\'', ''), ("targetSdkVersion:'35'", ''),
                   ("'26'", "'25'"), ("'35'\n", "'34'\n"), ("'26'", "'026'"),
                   ("'26'", "'Baklava'"), ("targetSdkVersion:'35'", "targetSdkVersion:'35' trailing"),
                   ('minSdkVersion', 'minimumSdkVersion')]
        for old, new in changes:
            with self.subTest(old=old, new=new), self.assertRaises(ValueError):
                P.validate_badging(badging().replace(old, new))

    def test_duplicate_or_conflicting_sdk_aliases_are_rejected(self):
        for extra in ("minSdkVersion:'26'\n", "sdkVersion:'26'\n", "sdkVersion:'25'\n", "targetSdkVersion:'35'\n", "targetSdkVersion:'34'\n"):
            with self.subTest(extra=extra), self.assertRaises(ValueError): P.validate_badging(badging() + extra)

    def test_package_version_and_nondebuggable_gates_remain_exact(self):
        values = [badging().replace('black.mouse.port', 'black.mouse.other'), badging().replace("versionCode='652'", "versionCode='646'"),
                  badging().replace("versionName='6.0.52'", "versionName='6.0.52-preview'"),
                  badging() + PACKAGE, badging().replace("versionName='6.0.52'", "versionName='6.0.52' versionName='6.0.46'"),
                  badging() + 'application-debuggable\n']
        for index, value in enumerate(values):
            with self.subTest(index=index), self.assertRaises(ValueError): P.validate_badging(value)

    def test_previous_published_651_package_is_not_a_652_candidate(self):
        previous = badging().replace("versionCode='652' versionName='6.0.52'",
                                    "versionCode='651' versionName='6.0.51'")
        with self.assertRaisesRegex(ValueError, 'Package identity/version mismatch'):
            P.validate_badging(previous)

    def test_diagnostics_preserve_observed_sdk_but_are_bounded_and_selected(self):
        text = badging().replace("minSdkVersion:'26'", "minSdkVersion:'25'") + 'unrelated-private-output\n'
        result = P.metadata_diagnostics(text)
        self.assertIn("minSdkVersion:'25'", result['lines'])
        self.assertFalse(any('unrelated-private-output' in line for line in result['lines']))
        self.assertEqual(len(result['badgingSHA256']), 64)
        result = P.metadata_diagnostics(("package: name='" + 'x' * 1000 + "'\n") * 20)
        self.assertTrue(result['truncated'])
        self.assertEqual(len(result['lines']), 12)
        self.assertTrue(all(len(line) <= 240 for line in result['lines']))


if __name__ == '__main__':
    unittest.main()
