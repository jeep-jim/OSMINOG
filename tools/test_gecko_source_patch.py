#!/usr/bin/env python3
"""Exact upstream/patch/file refusal checks; synthetic calls never establish a source build."""
import hashlib
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest import mock

RECIPE = Path(__file__).resolve().parents[1] / "desktop/home-android/gecko-production"
SPEC = importlib.util.spec_from_file_location("mouse_source_patch_subject", RECIPE / "produce.py")
producer = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(producer)


class SourcePatchContracts(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix="mouse-source-patch-contract-")
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.source = self.root / "source"
        self.state = self.root / "state"
        self.evidence = self.root / "evidence"

    def expected_git(self, patched):
        return {("rev-parse", "HEAD"): producer.GECKO_COMMIT,
                ("rev-parse", "HEAD^{tree}"): producer.GECKO_TREE,
                ("diff", "--numstat", "HEAD"): producer.PATCH_NUMSTAT if patched else ""}

    def check(self, patched, changed_file=None, changed_git=None):
        facts = self.expected_git(patched)
        facts.update(changed_git or {})
        def git(source, *args):
            self.assertEqual(source, self.source)
            return facts[args]
        def digest(path):
            name = path.relative_to(self.source).as_posix()
            self.assertIn(name, producer.SOURCE_FILES)
            return "0" * 64 if name == changed_file else producer.SOURCE_FILES[name]["patched" if patched else "original"]
        with mock.patch.object(producer, "git", side_effect=git), \
                mock.patch.object(producer, "digest", side_effect=digest) as hashes:
            producer.assert_source(self.source, patched)
            self.assertEqual(hashes.call_count, len(producer.SOURCE_FILES))

    def test_exact_file_set_and_original_and_patched_states_are_distinct(self):
        self.assertEqual(set(producer.SOURCE_FILES), {"gfx/2d/HelpersSkia.h",
                         "toolkit/content/licenses/moz.build", "toolkit/content/gen_license_html.py"})
        for fields in producer.SOURCE_FILES.values():
            self.assertEqual(set(fields), {"original", "patched"})
            self.assertNotEqual(fields["original"], fields["patched"])
        self.check(False)
        self.check(True)

    def test_any_changed_source_file_is_refused_in_both_states(self):
        for patched in (False, True):
            for name in producer.SOURCE_FILES:
                with self.subTest(patched=patched, name=name), self.assertRaises(RuntimeError):
                    self.check(patched, changed_file=name)

    def test_wrong_head_tree_or_extra_tracked_diff_is_refused(self):
        changes = [(("rev-parse", "HEAD"), "0" * 40),
                   (("rev-parse", "HEAD^{tree}"), "0" * 40),
                   (("diff", "--numstat", "HEAD"), producer.PATCH_NUMSTAT + "\n1\t0\tunexpected.cpp")]
        for key, value in changes:
            with self.subTest(key=key), self.assertRaises(RuntimeError):
                self.check(True, changed_git={key: value})
        with self.assertRaises(RuntimeError):
            self.check(False, changed_git={("diff", "--numstat", "HEAD"): producer.PATCH_NUMSTAT})

    def test_shipped_combined_patch_matches_literal_pin_and_all_three_paths(self):
        path = RECIPE / producer.PATCH_FILE
        raw = path.read_bytes()
        self.assertEqual(hashlib.sha256(raw).hexdigest(), producer.PATCH_SHA)
        names = {line[6:] for line in raw.decode().splitlines() if line.startswith("+++ b/")}
        self.assertEqual(names, set(producer.SOURCE_FILES))

    def test_wrong_patch_bytes_are_rejected_before_any_checkout_command(self):
        with mock.patch.object(producer, "digest", return_value="0" * 64), \
                mock.patch.object(producer, "command") as command:
            with self.assertRaisesRegex(RuntimeError, "Patch hash mismatch"):
                producer.checkout(self.source, self.state, self.evidence)
            command.assert_not_called()
            self.assertFalse(self.source.exists())


if __name__ == "__main__":
    unittest.main(verbosity=2)
