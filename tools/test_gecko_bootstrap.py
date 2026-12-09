#!/usr/bin/env python3
"""Bootstrap mode and existing refusal gates; no toolchain downloads or native build."""
import importlib.util
import os
from pathlib import Path
import tempfile
import unittest
from unittest import mock

RECIPE = Path(__file__).resolve().parents[1] / "desktop/home-android/gecko-production"
SPEC = importlib.util.spec_from_file_location("mouse_bootstrap_subject", RECIPE / "produce.py")
producer = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(producer)


class BootstrapContracts(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix="mouse-bootstrap-contract-")
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.source, self.state, self.evidence = (self.root / name for name in ("source", "state", "evidence"))
        self.env = {
            "CI": "true", "GITHUB_ACTIONS": "true", "GITHUB_REPOSITORY": "jeep-jim/OSMINOG",
            "GITHUB_REF": "refs/heads/mouse/android63-gecko-production",
            "GITHUB_WORKFLOW_REF": "jeep-jim/OSMINOG/.github/workflows/mouse-android63-gecko-production.yml@refs/heads/mouse/android63-gecko-production",
            "GITHUB_SHA": "a" * 40, "GITHUB_RUN_ID": "123", "GITHUB_RUN_ATTEMPT": "1",
            "GITHUB_JOB": "package", "MOUSE_GECKO_ABI": "fat",
            "MOUSE_GECKO_BUILD_ID": "20261209005154",
        }
        environment = mock.patch.dict(os.environ, self.env, clear=True)
        environment.start()
        self.addCleanup(environment.stop)

    def invoke(self):
        producer.bootstrap(self.source, self.state, self.evidence)

    def test_only_fat_uses_artifact_tools_and_each_native_keeps_compiler_tools(self):
        for abi, choice in (("fat", "mobile_android_artifact_mode"),
                            ("armeabi-v7a", "mobile_android"), ("arm64-v8a", "mobile_android"),
                            ("x86_64", "mobile_android")):
            with self.subTest(abi=abi), mock.patch.dict(os.environ, {"MOUSE_GECKO_ABI": abi}):
                with mock.patch.object(producer, "assert_source") as source_guard, \
                        mock.patch.object(producer, "resources") as resources, \
                        mock.patch.object(producer, "command") as command:
                    calls = mock.Mock()
                    calls.attach_mock(source_guard, "source")
                    calls.attach_mock(resources, "resources")
                    calls.attach_mock(command, "command")
                    self.invoke()
                    self.assertEqual(calls.mock_calls, [
                        mock.call.source(self.source, True),
                        mock.call.resources(self.evidence, "before-bootstrap", minimum=True),
                        mock.call.command(["./mach", "--no-interactive", "bootstrap", "--application-choice",
                                           choice, "--no-agentic-tools"], self.source, self.evidence, "bootstrap"),
                        mock.call.source(self.source, True),
                        mock.call.resources(self.evidence, "after-bootstrap"),
                    ])

    def test_unknown_abi_does_not_download_any_toolchain(self):
        with mock.patch.dict(os.environ, {"MOUSE_GECKO_ABI": "unexpected"}), \
                mock.patch.object(producer, "assert_source"), mock.patch.object(producer, "resources"), \
                mock.patch.object(producer, "command") as command:
            with self.assertRaisesRegex(RuntimeError, "Invalid production ABI"):
                self.invoke()
            command.assert_not_called()

    def test_unverified_source_does_not_download_tools(self):
        with mock.patch.object(producer, "assert_source", side_effect=RuntimeError("source-refused")), \
                mock.patch.object(producer, "resources") as resources, \
                mock.patch.object(producer, "command") as command:
            with self.assertRaisesRegex(RuntimeError, "source-refused"):
                self.invoke()
            resources.assert_not_called()
            command.assert_not_called()

    def test_insufficient_resources_do_not_download_tools(self):
        with mock.patch.object(producer, "assert_source"), \
                mock.patch.object(producer, "resources", side_effect=RuntimeError("resources-refused")), \
                mock.patch.object(producer, "command") as command:
            with self.assertRaisesRegex(RuntimeError, "resources-refused"):
                self.invoke()
            command.assert_not_called()

    def test_bootstrap_failure_propagates_without_success_observation(self):
        with mock.patch.object(producer, "assert_source") as source_guard, \
                mock.patch.object(producer, "resources") as resources, \
                mock.patch.object(producer, "command", side_effect=RuntimeError("toolchain-failed")):
            with self.assertRaisesRegex(RuntimeError, "toolchain-failed"):
                self.invoke()
            source_guard.assert_called_once_with(self.source, True)
            resources.assert_called_once_with(self.evidence, "before-bootstrap", minimum=True)

    def test_changed_source_after_bootstrap_is_refused(self):
        with mock.patch.object(producer, "assert_source", side_effect=[None, RuntimeError("changed-source")]), \
                mock.patch.object(producer, "resources") as resources, \
                mock.patch.object(producer, "command") as command:
            with self.assertRaisesRegex(RuntimeError, "changed-source"):
                self.invoke()
            command.assert_called_once()
            resources.assert_called_once_with(self.evidence, "before-bootstrap", minimum=True)

    def test_cli_retains_owned_workflow_and_job_identity_before_bootstrap(self):
        changes = ({"CI": "false"}, {"GITHUB_REPOSITORY": "other/repository"},
                   {"GITHUB_REF": "refs/heads/other"}, {"GITHUB_WORKFLOW_REF": "other/workflow.yml@main"},
                   {"GITHUB_SHA": "invalid"}, {"GITHUB_RUN_ATTEMPT": "0"},
                   {"GITHUB_JOB": "native_armv7"}, {"MOUSE_GECKO_BUILD_ID": "20261118180411"})
        for changed in changes:
            with self.subTest(changed=changed), mock.patch.dict(os.environ, changed), \
                    mock.patch.object(producer, "paths", return_value=(self.source, self.state, self.evidence)), \
                    mock.patch.object(producer.sys, "argv", ["produce.py", "bootstrap"]), \
                    mock.patch.object(producer, "bootstrap") as bootstrap:
                with self.assertRaises(RuntimeError):
                    producer.main()
                bootstrap.assert_not_called()


if __name__ == "__main__":
    unittest.main(verbosity=2)
