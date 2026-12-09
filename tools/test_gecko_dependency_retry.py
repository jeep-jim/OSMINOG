#!/usr/bin/env python3
"""Pinned marker HTTP-429 retry contracts; synthetic failures, no network or build."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest import mock

RECIPE = Path(__file__).resolve().parents[1] / "desktop/home-android/gecko-production"
SPEC = importlib.util.spec_from_file_location("mouse_dependency_retry_subject", RECIPE / "produce.py")
producer = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(producer)


def failure_log(plugin="org.jetbrains.kotlin.plugin.serialization", version="2.4.10",
                endpoint="https://repo.maven.apache.org/maven2/", status=429):
    module = plugin + ".gradle.plugin"
    coordinate = plugin + ":" + module + ":" + version
    path = plugin.replace(".", "/") + "/" + module + "/" + version + "/" + module + "-" + version + ".pom"
    message = "Plugin [id: '" + plugin + "', version: '" + version + "'] was not found in any of the following sources:"
    return ("Failed to get resource: GET. [HTTP " + str(status) + ": " + endpoint + path + ")]\n"
            "FAILURE: Build failed with an exception.\n\n* What went wrong:\n" + message + "\n"
            "- Plugin Repositories (could not resolve plugin artifact '" + coordinate + "')\n"
            "\n* Try:\n> Run with --debug option.\n\n* Exception is:\n"
            "org.gradle.api.plugins.UnknownPluginException: " + message + "\n\nBUILD FAILED in 1s\n")


class DependencyRetryContracts(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="mouse-dependency-retry-")
        self.addCleanup(self.temporary.cleanup)
        self.evidence = Path(self.temporary.name)

    def record(self, text=None, label="dependency-preflight-attempt-1", **changes):
        data = (failure_log() if text is None else text).encode()
        (self.evidence / (label + ".log")).write_bytes(data)
        phase = {"finished": True, "exitCode": 1, "logBytes": len(data), "wrapperFailure": "RuntimeError"}
        phase.update(changes)
        (self.evidence / ("phase-" + label + ".json")).write_text(json.dumps(phase))
        return producer.retryable_dependency_failure(self.evidence, label)

    def test_each_verified_marker_retries_only_its_matching_429(self):
        for plugin, version in producer.PLUGIN_MARKER_VERSIONS.items():
            with self.subTest(plugin=plugin):
                self.assertTrue(self.record(failure_log(plugin, version)))
                self.assertFalse(self.record(failure_log(plugin, version + ".different")))

    def test_missing_versions_unknown_markers_and_non_429_failures_do_not_retry(self):
        for text in (failure_log(status=404), failure_log(status=500),
                     failure_log("unknown.plugin", "1.0"),
                     failure_log().replace("version: '2.4.10'", "version: 'missing'"),
                     failure_log().replace("Failed to get resource:", "Unrelated output:")):
            with self.subTest(text=text.splitlines()[0]):
                self.assertFalse(self.record(text))

    def test_429_for_another_module_version_or_host_does_not_retry(self):
        original = failure_log()
        first, remainder = original.split("\n", 1)
        for changed in (first.replace("2.4.10", "2.4.21"),
                        first.replace("plugin/serialization", "plugin/other"),
                        first.replace("repo.maven.apache.org", "unrelated.invalid"),
                        first.replace(".pom)", ".pom?other=1)")):
            with self.subTest(line=changed):
                self.assertFalse(self.record(changed + "\n" + remainder))

    def test_existing_proof_or_nonterminal_phase_prevents_retry(self):
        for changes in ({"finished": False}, {"finished": 1}, {"exitCode": 0},
                        {"exitCode": -15}, {"exitCode": True}, {"logBytes": 0}):
            with self.subTest(changes=changes):
                self.assertFalse(self.record(**changes))
        (self.evidence / "gradle-dependencies.json").write_text("{}")
        self.assertFalse(self.record())

    def test_other_failure_summaries_and_task_errors_do_not_retry(self):
        for text in (failure_log() + "\nFAILURE: Other failure.\n",
                     failure_log().replace("* What went wrong:\n", "* What went wrong:\nCompiler failed.\n"),
                     failure_log() + "\nTaskSelectionException\n",
                     failure_log().replace("org.gradle.api.plugins.UnknownPluginException:", "OtherException:")):
            with self.subTest(text=text[-100:]):
                self.assertFalse(self.record(text))

    def test_three_attempts_retain_original_failures_and_bounded_backoff(self):
        clock, sleeps, calls = [0.0], [], []
        def sleep(seconds):
            sleeps.append(seconds)
            clock[0] += seconds
        def failed_command(argv, source, evidence, label, timeout):
            calls.append((argv, label, timeout))
            self.record(label=label)
            raise RuntimeError("Phase failed: " + label)
        with mock.patch.object(producer.time, "monotonic", side_effect=lambda: clock[0]):
            with mock.patch.object(producer.time, "sleep", side_effect=sleep):
                with mock.patch.object(producer, "assert_source"), mock.patch.object(producer, "command", side_effect=failed_command):
                    with self.assertRaises(RuntimeError):
                        producer.dependencies(Path("unused"), Path("unused"), self.evidence)
        self.assertEqual(sleeps, [60, 120])
        self.assertEqual(len(calls), 3)
        self.assertNotIn("--refresh-dependencies", calls[0][0])
        self.assertTrue(all("--refresh-dependencies" in call[0] for call in calls[1:]))
        phase = json.loads((self.evidence / "phase-dependency-preflight.json").read_text())
        self.assertEqual(phase["attemptCount"], 3)
        self.assertEqual(phase["timeoutSeconds"], 900)
        self.assertEqual(phase["exitCode"], 1)
        self.assertEqual(phase["wrapperFailure"], "RuntimeError")
        self.assertEqual([row["backoffSeconds"] for row in phase["attempts"]], [60, 120, 0])
        self.assertEqual([call[2] for call in calls], [890, 830, 710])

    def test_backoff_cannot_exceed_shared_deadline(self):
        clock = [0.0]
        def failed_command(argv, source, evidence, label, timeout):
            clock[0] += 850
            self.record(label=label)
            raise RuntimeError("Phase failed: " + label)
        with mock.patch.object(producer.time, "monotonic", side_effect=lambda: clock[0]):
            with mock.patch.object(producer.time, "sleep") as sleep:
                with mock.patch.object(producer, "assert_source"), mock.patch.object(producer, "command", side_effect=failed_command) as command:
                    with self.assertRaises(RuntimeError):
                        producer.dependencies(Path("unused"), Path("unused"), self.evidence)
        sleep.assert_not_called()
        self.assertEqual(command.call_count, 1)
        phase = json.loads((self.evidence / "phase-dependency-preflight.json").read_text())
        self.assertEqual(phase["attemptCount"], 1)
        self.assertEqual(phase["timeoutSeconds"], 900)


if __name__ == "__main__":
    unittest.main()
