"""Source identity boundary for the existing push and explicit manual runs."""
import copy
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("cross_fetch", Path(__file__).with_name("mouse659-tv-cross-fetch.py"))
cross = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cross)


class SourceIdentityTest(unittest.TestCase):
    def setUp(self):
        self.source = "a" * 40
        self.run = {"head_sha": self.source, "path": cross.CONFIG["phone"]["workflow"],
                    "repository": {"full_name": cross.REPOSITORY}, "head_repository": {"full_name": cross.REPOSITORY},
                    "head_branch": "mouse/tv59-remote-desktop-off", "event": "push"}

    def test_push_is_accepted_without_manual_selection(self):
        cross.validate_source_run("phone", self.run, self.source)

    def test_avatar_source_branch_keeps_the_same_exact_commit_boundary(self):
        self.run["head_branch"] = "mouse/home-avatar-collection"
        cross.validate_source_run("phone", self.run, self.source)
        with self.assertRaises(AssertionError):
            cross.validate_source_run("phone", self.run, "b" * 40)

    def test_manual_event_requires_explicit_run_selection(self):
        self.run["event"] = "workflow_dispatch"
        with self.assertRaises(AssertionError):
            cross.validate_source_run("phone", self.run, self.source)
        cross.validate_source_run("phone", self.run, self.source, allow_dispatch=True)

    def test_manual_selection_does_not_relax_source_identity(self):
        self.run["event"] = "workflow_dispatch"
        for key, value in (("head_sha", "b" * 40), ("path", cross.CONFIG["tv"]["workflow"]),
                           ("repository", {"full_name": "someone/another"}),
                           ("head_repository", {"full_name": "someone/fork"}),
                           ("head_branch", "main"), ("event", "pull_request"),
                           ("event", "repository_dispatch"), ("event", "workflow_run")):
            with self.subTest(key=key, value=value):
                altered = copy.deepcopy(self.run)
                altered[key] = value
                with self.assertRaises(AssertionError):
                    cross.validate_source_run("phone", altered, self.source, allow_dispatch=True)


if __name__ == "__main__":
    unittest.main()
