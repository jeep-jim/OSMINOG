#!/usr/bin/env python3
"""Fast isolated I/O and gate contracts; no build, subprocess, network, or acceptance."""
import contextlib
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import stat
import sys
import tempfile
import unittest
from unittest import mock

sys.dont_write_bytecode = True
RECIPE = Path(__file__).resolve().parents[1] / "desktop/home-android/gecko-production"
SPEC = importlib.util.spec_from_file_location("mouse_build_checkpoint_tests_subject", RECIPE / "build-checkpoint.py")
checkpoint = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(checkpoint)


class CheckpointContracts(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="mouse-checkpoint-contract-")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name).resolve()
        self.evidence = self.root / "mouse-gecko-production-evidence"
        source = self.root / "mouse-gecko-production-source"
        state = self.root / "mouse-gecko-production-state"
        for path in (self.evidence, source, state):
            path.mkdir(mode=0o700)
        self.output, self.environment_file = self.root / "github-output", self.root / "github-env"
        self.output.write_bytes(b"")
        self.environment_file.write_bytes(b"")
        values = {
            "CI": "true", "GITHUB_ACTIONS": "true", "GITHUB_REPOSITORY": "jeep-jim/OSMINOG",
            "GITHUB_REF": "refs/heads/mouse/android63-gecko-production",
            "GITHUB_WORKFLOW_REF": "jeep-jim/OSMINOG/.github/workflows/mouse-android63-gecko-production.yml@refs/heads/mouse/android63-gecko-production",
            "GITHUB_SHA": "a" * 40, "GITHUB_RUN_ID": "1", "GITHUB_RUN_ATTEMPT": "1",
            "GITHUB_JOB": "native_x86_64", "MOUSE_GECKO_ABI": "x86_64",
            "MOUSE_GECKO_BUILD_ID": "20261208132221", "RUNNER_TEMP": str(self.root),
            "MOUSE_GECKO_SOURCE": str(source), "MOZBUILD_STATE_PATH": str(state),
            "MOUSE_GECKO_EVIDENCE": str(self.evidence),
            "GITHUB_OUTPUT": str(self.output), "GITHUB_ENV": str(self.environment_file),
            "MOUSE_NATIVE_BUILD_OUTCOME": "", "MOUSE_GECKO_OBSERVATION_DONE": "",
        }
        environment = mock.patch.dict(os.environ, values, clear=True)
        environment.start()
        self.addCleanup(environment.stop)
        producer, _ = checkpoint.load_producer()
        identity = {**producer.identity(), "abi": "x86_64", "compiled": False,
                    "fullAcceptance": False, "releaseCandidate": True,
                    "recipeFiles": {path.name: {"bytes": path.stat().st_size,
                        "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
                        for path in RECIPE.iterdir() if path.is_file()}}
        (self.evidence / "identity.json").write_bytes(checkpoint.json_bytes(identity))

    def phase(self, **changes):
        value = {"argv": list(checkpoint.NATIVE_ARGV), "startedAtUtc": "2026-12-08T13:22:21Z",
                 "timeoutSeconds": 18000, "finished": False}
        value.update(changes)
        (self.evidence / "phase-build.json").write_bytes(checkpoint.json_bytes(value))
        return value

    def successful_phase(self, **changes):
        value = {"finished": True, "exitCode": 0, "wrapperFailure": None,
                 "elapsedSeconds": 1.0, "logBytes": 0,
                 "finishedAtUtc": "2026-12-08T13:22:22Z"}
        value.update(changes)
        return self.phase(**value)

    def source_state(self):
        return {path.name: (path.read_bytes(), path.stat().st_mtime_ns,
                path.stat().st_ctime_ns, stat.S_IMODE(path.stat().st_mode))
                for path in self.evidence.iterdir() if path.is_file()}

    def capture(self, slot=1):
        # Test-only shortened duration; CLI retains the frozen 720 s / 15 s limits.
        with mock.patch.object(checkpoint, "DURATION_SECONDS", 0):
            with checkpoint.context() as ctx, contextlib.redirect_stdout(io.StringIO()):
                checkpoint.sample(ctx, slot)
        path = self.root / ("mouse-gecko-production-checkpoint-" + format(slot, "02d"))
        return path, json.loads((path / "snapshot.json").read_text())

    def gate(self):
        with checkpoint.context() as ctx, contextlib.redirect_stdout(io.StringIO()) as output:
            checkpoint.gate(ctx)
        return json.loads(output.getvalue())

    def test_exact_frozen_producer_is_imported_without_main_or_bytecode(self):
        producer, bound = checkpoint.load_producer()
        self.assertEqual(bound["producerSha256"], checkpoint.PRODUCER_SHA256)
        self.assertEqual(producer.__name__, "mouse_checkpoint_producer")
        self.assertTrue(sys.dont_write_bytecode)
        self.assertFalse((self.evidence / "phase-build.json").exists())

    def test_unfinished_snapshot_is_read_only_and_tail_is_exact_bounded_range(self):
        self.phase()
        log = b"earlier-not-a-full-log\n" + bytes(range(256)) * 700
        (self.evidence / "build.log").write_bytes(log)
        before = self.source_state()
        directory, manifest = self.capture()
        self.assertEqual(self.source_state(), before)
        self.assertEqual(stat.S_IMODE(directory.stat().st_mode), 0o700)
        self.assertFalse(manifest["finishedObserved"])
        self.assertFalse(manifest["fullAcceptance"])
        self.assertFalse(manifest["wholeBuildVerified"])
        self.assertTrue(manifest["diagnosticOnly"])
        self.assertEqual(manifest["samples"], 1)
        self.assertEqual(self.environment_file.read_bytes(), b"")
        self.assertEqual(self.output.read_bytes(), b"wrote=true\n")
        tail = (directory / "build.log.tail.bin").read_bytes()
        self.assertEqual(tail, log[-checkpoint.MAX_TAIL_BYTES:])
        observed = manifest["logTail"]
        self.assertEqual(observed["offset"], len(log) - checkpoint.MAX_TAIL_BYTES)
        self.assertEqual(observed["before"]["bytes"], len(log))
        self.assertEqual(observed["sha256"], hashlib.sha256(tail).hexdigest())
        self.assertFalse(observed["claimsFullLog"])
        row_bytes = (directory / "resources.jsonl").read_bytes()
        self.assertLessEqual(len(row_bytes), checkpoint.MAX_ROW_BYTES)
        phase_member = json.loads(row_bytes)["phase"]["member"]
        self.assertEqual((directory / phase_member["path"]).read_bytes(),
                         (self.evidence / "phase-build.json").read_bytes())

    def test_partial_phase_writer_bytes_are_preserved_without_finished_claim(self):
        partial = b'{"argv":["./mach","--no-interactive","build","-j1"],"finished":'
        (self.evidence / "phase-build.json").write_bytes(partial)
        before = self.source_state()
        directory, manifest = self.capture()
        self.assertEqual(self.source_state(), before)
        self.assertFalse(manifest["finishedObserved"])
        self.assertEqual((directory / "phase-build-01.bin").read_bytes(), partial)
        row = json.loads((directory / "resources.jsonl").read_text())
        self.assertFalse(row["phase"]["parsed"])
        self.assertEqual(self.environment_file.read_bytes(), b"")

    def test_full_observation_window_keeps_every_member_within_bounds(self):
        self.phase()
        (self.evidence / "build.log").write_bytes(b"compiler is still working\n")
        before = self.source_state()
        clock = [0.0]
        def advance(seconds):
            clock[0] += seconds
        with mock.patch.object(checkpoint.time, "monotonic", side_effect=lambda: clock[0]):
            with mock.patch.object(checkpoint.time, "sleep", side_effect=advance):
                with checkpoint.context() as ctx, contextlib.redirect_stdout(io.StringIO()):
                    checkpoint.sample(ctx, 1)
        directory = self.root / "mouse-gecko-production-checkpoint-01"
        raw = (directory / "snapshot.json").read_bytes()
        manifest = json.loads(raw)
        self.assertEqual(manifest["samples"], 48)
        self.assertEqual(manifest["elapsedSeconds"], 720)
        self.assertLessEqual(len(raw), 64 * 1024)
        rows = (directory / "resources.jsonl").read_bytes().splitlines()
        self.assertEqual(len(rows), 48)
        self.assertTrue(all(len(row) + 1 <= checkpoint.MAX_ROW_BYTES for row in rows))
        for member in manifest["files"]:
            data = (directory / member["path"]).read_bytes()
            self.assertEqual(len(data), member["bytes"])
            self.assertEqual(hashlib.sha256(data).hexdigest(), member["sha256"])
        self.assertFalse(manifest["finishedObserved"])
        self.assertFalse(manifest["wholeBuildVerified"])
        self.assertFalse(manifest["fullAcceptance"])
        self.assertEqual(self.source_state(), before)
        self.assertEqual(self.environment_file.read_bytes(), b"")

    def test_missing_phase_is_diagnostic_only(self):
        _, manifest = self.capture()
        self.assertFalse(manifest["finishedObserved"])
        self.assertEqual(manifest["logTail"]["status"], "missing")
        self.assertEqual(self.environment_file.read_bytes(), b"")

    def test_failed_phase_stops_observation_but_never_passes_gate(self):
        self.successful_phase(exitCode=23, wrapperFailure="RuntimeError")
        _, manifest = self.capture()
        self.assertTrue(manifest["finishedObserved"])
        self.assertFalse(manifest["fullAcceptance"])
        self.assertEqual(self.environment_file.read_bytes(), b"MOUSE_GECKO_OBSERVATION_DONE=true\n")
        with mock.patch.dict(os.environ, {"MOUSE_NATIVE_BUILD_OUTCOME": "success"}):
            with self.assertRaises(checkpoint.Refusal):
                self.gate()

    def test_success_gate_uses_original_producer_phases_and_writes_no_inputs_or_controls(self):
        self.successful_phase()
        before = self.source_state()
        with mock.patch.dict(os.environ, {"MOUSE_NATIVE_BUILD_OUTCOME": "success"}):
            with checkpoint.context() as ctx, contextlib.redirect_stdout(io.StringIO()) as output:
                original = ctx["producer"].phases
                with mock.patch.object(ctx["producer"], "phases", wraps=original) as called:
                    checkpoint.gate(ctx)
                    called.assert_called_once()
                    phase_input, phase_names = called.call_args.args
                    self.assertIsInstance(phase_input, checkpoint.PhaseSnapshot)
                    self.assertEqual(bytes(phase_input), (self.evidence / "phase-build.json").read_bytes())
                    self.assertEqual(phase_names, ("build",))
        result = json.loads(output.getvalue())
        self.assertTrue(result["nativeBuildPhaseVerified"])
        self.assertFalse(result["wholeBuildVerified"])
        self.assertFalse(result["fullAcceptance"])
        self.assertEqual(self.source_state(), before)
        self.assertEqual(self.output.read_bytes(), b"")
        self.assertEqual(self.environment_file.read_bytes(), b"")

    def test_phase_adapter_is_read_only_and_refuses_unexpected_leaf(self):
        original = b'{"finished":false}'
        snapshot = checkpoint.PhaseSnapshot(original)
        self.assertEqual((snapshot / "phase-build.json").read_text().encode(), original)
        with self.assertRaises(checkpoint.Refusal):
            snapshot / "phase-publish.json"
        with self.assertRaises(AttributeError):
            snapshot.write_text("replacement")
        with self.assertRaises(TypeError):
            snapshot[0] = 0

    def test_gate_refuses_non_success_wait_even_with_success_phase(self):
        self.successful_phase()
        for outcome in ("", "failure", "cancelled", "skipped"):
            with self.subTest(outcome=outcome):
                with mock.patch.dict(os.environ, {"MOUSE_NATIVE_BUILD_OUTCOME": outcome}):
                    with self.assertRaises(checkpoint.Refusal):
                        self.gate()

    def test_gate_refuses_incomplete_failed_or_changed_native_contract(self):
        bad_cases = (
            {"finished": False}, {"finished": 1}, {"exitCode": 23}, {"exitCode": False},
            {"wrapperFailure": "RuntimeError"}, {"argv": ["./mach", "--no-interactive", "build", "-j2"]},
            {"timeoutSeconds": 1800}, {"timeoutSeconds": 10800}, {"elapsedSeconds": -1},
        )
        for change in bad_cases:
            with self.subTest(change=change):
                self.successful_phase(**change)
                with mock.patch.dict(os.environ, {"MOUSE_NATIVE_BUILD_OUTCOME": "success"}):
                    with self.assertRaises(checkpoint.Refusal):
                        self.gate()

    def test_gate_refuses_phase_changed_during_original_phase_check(self):
        self.successful_phase()
        with mock.patch.dict(os.environ, {"MOUSE_NATIVE_BUILD_OUTCOME": "success"}):
            with checkpoint.context() as ctx, contextlib.redirect_stdout(io.StringIO()):
                original = ctx["producer"].phases
                def racing_writer(evidence, names):
                    result = original(evidence, names)
                    self.successful_phase(exitCode=23)
                    return result
                with mock.patch.object(ctx["producer"], "phases", side_effect=racing_writer):
                    with self.assertRaises(checkpoint.Refusal):
                        checkpoint.gate(ctx)

    def test_phase_symlink_is_refused_without_writing_target_or_completion(self):
        target = self.root / "phase-target"
        target.write_bytes(b"untouched")
        (self.evidence / "phase-build.json").symlink_to(target)
        with self.assertRaises(OSError):
            self.capture()
        self.assertEqual(target.read_bytes(), b"untouched")
        self.assertEqual(self.output.read_bytes(), b"")
        self.assertEqual(self.environment_file.read_bytes(), b"")

    def test_log_symlink_is_refused_without_completion(self):
        self.phase()
        target = self.root / "log-target"
        target.write_bytes(b"untouched")
        (self.evidence / "build.log").symlink_to(target)
        with self.assertRaises(OSError):
            self.capture()
        self.assertEqual(target.read_bytes(), b"untouched")
        self.assertEqual(self.output.read_bytes(), b"")

    def test_oversized_phase_is_refused(self):
        (self.evidence / "phase-build.json").write_bytes(b" " * (checkpoint.MAX_PHASE_BYTES + 1))
        with self.assertRaises(checkpoint.Refusal):
            self.capture()
        self.assertEqual(self.output.read_bytes(), b"")

    def test_existing_checkpoint_directory_is_never_reused(self):
        self.phase()
        directory = self.root / "mouse-gecko-production-checkpoint-01"
        directory.mkdir()
        (directory / "marker").write_bytes(b"owned-by-prior-step")
        with self.assertRaises(FileExistsError):
            self.capture()
        self.assertEqual((directory / "marker").read_bytes(), b"owned-by-prior-step")
        self.assertEqual(sorted(path.name for path in directory.iterdir()), ["marker"])

    def test_prior_finished_observation_skips_only_observation_not_gate(self):
        self.phase()
        with mock.patch.dict(os.environ, {"MOUSE_GECKO_OBSERVATION_DONE": "true"}):
            with checkpoint.context() as ctx, contextlib.redirect_stdout(io.StringIO()) as output:
                checkpoint.sample(ctx, 1)
            self.assertTrue(json.loads(output.getvalue())["skipped"])
            self.assertFalse((self.root / "mouse-gecko-production-checkpoint-01").exists())
            with mock.patch.dict(os.environ, {"MOUSE_NATIVE_BUILD_OUTCOME": "success"}):
                with self.assertRaises(checkpoint.Refusal):
                    self.gate()


if __name__ == "__main__":
    unittest.main()
