#!/usr/bin/env python3
"""Bounded dependency HTTP-429 retry contracts; no network or native build.

Pass --original-evidence DIR to also check the preserved 9c0 x86 failure bytes
and recovery from that exact failure to a successful second preflight attempt.
"""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest import mock

RECIPE = Path(__file__).resolve().parents[1] / "desktop/home-android/gecko-production"
SPEC = importlib.util.spec_from_file_location("mouse_dependency_retry_subject", RECIPE / "produce.py")
producer = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(producer)
ORIGINAL_EVIDENCE = None
ORIGINAL_LOG_SHA = "5cbd2b71805d00b7fefdcc78789ee2b9933c006b95a051fcb5c931cb71cf7c48"
ORIGINAL_PHASE_SHA = "f64d303853c2216c8eef42bd5d9d55b7d642609f2735d7bb3749c2d2d8140e72"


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


def dependency_log(endpoint="https://repo.maven.apache.org/maven2/", method="GET", extension="jar", noun="files"):
    url = endpoint + "example/dependency/1.2.3/dependency-1.2.3." + extension
    nodes = [
        ("org.gradle.api.tasks.TaskExecutionException", "Execution failed for task ':geckoview:mouseProductionDependencyPreflight'."),
        ("org.gradle.api.internal.artifacts.ivyservice.TypedResolveException", "Could not resolve all " + noun + " for configuration ':geckoview:runtimeClasspath'."),
        ("org.gradle.internal.resolve.ArtifactResolveException", "Could not download dependency-1.2.3." + extension + " (example:dependency:1.2.3)"),
        ("org.gradle.api.resources.ResourceException", "Could not get resource '" + url + "'."),
        ("org.gradle.internal.resource.transport.http.HttpRequestException", "Could not " + method + " '" + url + "'."),
        ("org.gradle.internal.resource.HttpErrorStatusCodeException", "Received status code 429 from server: Too Many Requests"),
    ]
    summary = nodes[0][1] + "\n" + "\n".join(" " * (3 * i) + "> " + message for i, (_, message) in enumerate(nodes[1:]))
    exceptions = "\n".join(("Caused by: " if i else "") + cls + ": " + message for i, (cls, message) in enumerate(nodes))
    return ("Failed to get resource: " + method + ". [HTTP 429: " + url + ")]\n"
            "FAILURE: Build failed with an exception.\n\n* What went wrong:\n" + summary + "\n"
            "\n* Try:\n> Run with --debug option.\n\n* Exception is:\n" + exceptions + "\n\nBUILD FAILED in 1s\n")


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
        return self.classify(label)

    def records(self, label="dependency-preflight-attempt-1"):
        return [{"path": name, **producer.file_record(self.evidence / name)} for name in
                ("phase-" + label + ".json", label + ".log")]

    def classify(self, label="dependency-preflight-attempt-1", records=None):
        return producer.retryable_dependency_failure(self.evidence, label, *(records or self.records(label)))

    def copy_original(self, evidence=None):
        if ORIGINAL_EVIDENCE is None:
            self.skipTest("pass --original-evidence for the preserved original 9c0 failure")
        evidence = evidence or self.evidence
        for name, expected in (("dependency-preflight-attempt-1.log", ORIGINAL_LOG_SHA),
                               ("phase-dependency-preflight-attempt-1.json", ORIGINAL_PHASE_SHA)):
            data = (ORIGINAL_EVIDENCE / name).read_bytes()
            self.assertEqual(hashlib.sha256(data).hexdigest(), expected)
            shutil.copyfile(ORIGINAL_EVIDENCE / name, evidence / name)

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
                        {"exitCode": -15}, {"exitCode": 143}, {"exitCode": True}, {"logBytes": 0},
                        {"wrapperFailure": "TimeoutExpired"}, {"wrapperFailure": None}):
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

    def test_dependency_get_head_and_download_shapes_at_existing_endpoints(self):
        for endpoint in producer.DEPENDENCY_REPOSITORY_ENDPOINTS:
            for method in ("GET", "HEAD"):
                for extension, noun in (("pom", "artifacts"), ("module", "dependencies"), ("jar", "files"), ("aar", "files")):
                    with self.subTest(endpoint=endpoint, method=method, extension=extension):
                        self.assertTrue(self.record(dependency_log(endpoint, method, extension, noun)))

    def test_non_429_hosts_urls_and_semantic_or_mixed_dependency_failures_do_not_retry(self):
        original = dependency_log()
        negatives = [
            original.replace("429", "500"), original.replace("429", "404"),
            original.replace("repo.maven.apache.org", "unrelated.invalid"),
            original.replace("https://", "http://"),
            original.replace("dependency-1.2.3.jar'", "dependency-1.2.3.jar?other=1'"),
            original.replace("Received status code 429 from server: Too Many Requests", "Compilation failed; see the compiler error output for details."),
            original.replace("\n* Try:", "\n   > Could not find example:missing:9.9.\n\n* Try:"),
            original.replace("\n* Try:", "\n   > Compilation failed; see the compiler error output for details.\n\n* Try:"),
            original.replace("\n* Try:", "\n   > Received status code 404 from server: Not Found\n\n* Try:"),
            original.replace("\n\nBUILD FAILED", "\nCaused by: org.gradle.api.GradleException: Compilation failed.\n\nBUILD FAILED"),
            original.replace("\n\nBUILD FAILED", "\nCaused by: java.lang.NullPointerException\n\nBUILD FAILED"),
            original.replace("org.gradle.internal.resolve.ArtifactResolveException:", "org.gradle.api.UnknownTaskException:"),
            original.replace("Failed to get resource:", "Unrelated output:"),
            original.replace("* Exception is:\n", "* Exception is:\nOtherException: semantic failure\n"),
        ]
        for i, text in enumerate(negatives):
            with self.subTest(case=i):
                self.assertFalse(self.record(text))
        # A terminal semantic failure with an unrelated preceding429 also fails.
        self.assertFalse(self.record(original.replace("* What went wrong:\n", "* What went wrong:\nCompiler failed.\n")))

    def test_digest_bindings_reject_same_length_mutations_and_missing_records(self):
        self.assertTrue(self.record(dependency_log()))
        records = self.records()
        log = self.evidence / "dependency-preflight-attempt-1.log"
        log.write_bytes(log.read_bytes().replace(b"BUILD FAILED in 1s", b"BUILD FAILED in 2s"))
        self.assertFalse(self.classify(records=records))
        self.assertTrue(self.classify())
        records = self.records()
        phase = self.evidence / "phase-dependency-preflight-attempt-1.json"
        phase.write_bytes(phase.read_bytes().replace(b'"exitCode": 1', b'"exitCode": 2'))
        self.assertFalse(self.classify(records=records))
        self.assertFalse(producer.retryable_dependency_failure(self.evidence, "dependency-preflight-attempt-1"))

    def test_retry_parser_has_a_finite_log_bound(self):
        text = "x" * (producer.DEPENDENCY_RETRY_LOG_LIMIT + 1) + "\n" + dependency_log()
        self.assertFalse(self.record(text))

    def test_original_implementation_failure_with_all_numbered_causes_retries(self):
        self.copy_original()
        log = self.evidence / "dependency-preflight-attempt-1.log"
        self.assertEqual(log.stat().st_size, 2754928)
        self.assertTrue(self.classify())
        original = log.read_text()
        # Keep the valid shortened summary, but make one hidden numbered cause
        # semantic/non429: no retry may follow that summary alone.
        for text in (original.replace("Caused by: org.gradle.internal.resource.HttpErrorStatusCodeException: Received status code 429",
                                      "Caused by: org.gradle.internal.resource.HttpErrorStatusCodeException: Received status code 500", 1),
                     original.replace("Cause 2: org.gradle.internal.resolve.ModuleVersionResolveException: Could not resolve org.jetbrains.kotlin:kotlin-reflect:2.4.10.",
                                      "Cause 2: org.gradle.api.GradleException: Compilation failed.")):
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
        self.assertEqual(sleeps, [180, 360])
        self.assertEqual(len(calls), 3)
        self.assertNotIn("--refresh-dependencies", calls[0][0])
        self.assertTrue(all("--refresh-dependencies" in call[0] for call in calls[1:]))
        phase = json.loads((self.evidence / "phase-dependency-preflight.json").read_text())
        self.assertEqual(phase["attemptCount"], 3)
        self.assertEqual(phase["timeoutSeconds"], 900)
        self.assertEqual(phase["exitCode"], 1)
        self.assertEqual(phase["wrapperFailure"], "RuntimeError")
        self.assertEqual([row["backoffSeconds"] for row in phase["attempts"]], [180, 360, 0])
        self.assertEqual([call[2] for call in calls], [890, 710, 350])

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

    def test_second_failure_preserves_cleanup_reserve_at_backoff_deadline(self):
        clock, sleeps, calls = [0.0], [], []
        def sleep(seconds):
            sleeps.append(seconds)
            clock[0] += seconds
        def failed_command(argv, source, evidence, label, timeout):
            calls.append((label, timeout))
            # The first failure leaves time for 180s. The second leaves exactly
            # 360s plus the existing 10s cleanup allowance, but no command time.
            clock[0] = 50.0 if len(calls) == 1 else 530.0
            self.record(label=label)
            raise RuntimeError("Phase failed: " + label)
        with mock.patch.object(producer.time, "monotonic", side_effect=lambda: clock[0]):
            with mock.patch.object(producer.time, "sleep", side_effect=sleep):
                with mock.patch.object(producer, "assert_source"), mock.patch.object(producer, "command", side_effect=failed_command):
                    with self.assertRaisesRegex(RuntimeError, "dependency-preflight-attempt-2"):
                        producer.dependencies(Path("unused"), Path("unused"), self.evidence)
        self.assertEqual(sleeps, [180])
        self.assertEqual(calls, [("dependency-preflight-attempt-1", 890),
                                 ("dependency-preflight-attempt-2", 660)])
        phase = json.loads((self.evidence / "phase-dependency-preflight.json").read_text())
        self.assertEqual(phase["attemptCount"], 2)
        self.assertEqual(phase["maximumAttempts"], 3)
        self.assertEqual(phase["timeoutSeconds"], 900)
        self.assertEqual(phase["elapsedSeconds"], 530)
        self.assertEqual(phase["exitCode"], 1)
        self.assertEqual(phase["wrapperFailure"], "RuntimeError")
        self.assertEqual([row["retryableDependencyFailure"] for row in phase["attempts"]], [True, True])
        self.assertEqual([row["backoffSeconds"] for row in phase["attempts"]], [180, 0])
        self.assertFalse((self.evidence / "phase-dependency-preflight-attempt-3.json").exists())
        self.assertFalse((self.evidence / "gradle-dependencies.json").exists())

    def test_original_failure_recovers_on_second_attempt_with_bound_proof(self):
        if ORIGINAL_EVIDENCE is None:
            self.skipTest("pass --original-evidence for the preserved original 9c0 failure")
        clock, sleeps, calls = [0.0], [], []
        def sleep(seconds):
            sleeps.append(seconds)
            clock[0] += seconds
        def command(argv, source, evidence, label, timeout):
            calls.append((argv, label, timeout))
            if len(calls) == 1:
                self.copy_original(evidence)
                clock[0] += 30
                raise RuntimeError("Phase failed: " + label)
            self.record("BUILD SUCCESSFUL in 10s\n", label=label, exitCode=0, wrapperFailure=None)
            (evidence / "gradle-dependencies.json").write_text(json.dumps({
                "dependenciesResolved": True, "buildId": "20261209010000",
                "artifacts": [{"fixtureOnly": True}]}))
            clock[0] += 10
        with mock.patch.object(producer.time, "monotonic", side_effect=lambda: clock[0]):
            with mock.patch.object(producer.time, "sleep", side_effect=sleep):
                with mock.patch.object(producer, "assert_source"), mock.patch.object(producer, "command", side_effect=command):
                    with mock.patch.object(producer, "build_id", return_value="20261209010000"):
                        producer.dependencies(Path("unused"), Path("unused"), self.evidence)
        self.assertEqual(sleeps, [180])
        self.assertEqual(len(calls), 2)
        self.assertEqual([call[2] for call in calls], [890, 680])
        phase = json.loads((self.evidence / "phase-dependency-preflight.json").read_text())
        self.assertEqual(phase["attemptCount"], 2)
        self.assertEqual(phase["exitCode"], 0)
        self.assertIsNone(phase["wrapperFailure"])
        self.assertEqual(phase["timeoutSeconds"], 900)
        self.assertEqual(phase["elapsedSeconds"], 220)
        self.assertEqual([row["backoffSeconds"] for row in phase["attempts"]], [180, 0])
        self.assertEqual([row["retryableDependencyFailure"] for row in phase["attempts"]], [True, False])
        self.assertEqual(phase["attempts"][0]["log"]["sha256"], ORIGINAL_LOG_SHA)
        self.assertEqual(phase["attempts"][0]["phase"]["sha256"], ORIGINAL_PHASE_SHA)
        for row in phase["attempts"]:
            for name in ("log", "phase"):
                self.assertEqual({key: row[name][key] for key in ("bytes", "sha256")},
                                 producer.file_record(self.evidence / row[name]["path"]))
        self.assertTrue((self.evidence / "gradle-dependencies.json").is_file())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--original-evidence", type=Path)
    args, remaining = parser.parse_known_args()
    ORIGINAL_EVIDENCE = args.original_evidence
    unittest.main(argv=[__file__, *remaining])
