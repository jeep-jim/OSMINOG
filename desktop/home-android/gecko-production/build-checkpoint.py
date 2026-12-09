#!/usr/bin/env python3
"""Bounded foreground observations of the owned native build; never build acceptance."""
import argparse
import contextlib
import hashlib
import io
import json
import math
import os
from pathlib import Path
import shutil
import stat
import sys
import time
import types

sys.dont_write_bytecode = True
PRODUCER_SHA256 = "ac51dd7830e0128b4e5e251e441882fc3d43f5122e27bff8c42dfd43b407da9f"
DURATION_SECONDS = 720
INTERVAL_SECONDS = 15
MAX_SAMPLES = 50
MAX_PHASE_BYTES = 16 * 1024
MAX_IDENTITY_BYTES = 64 * 1024
MAX_ROW_BYTES = 8 * 1024
MAX_TAIL_BYTES = 128 * 1024
MAX_SOURCE_LOG_BYTES = 128 * 1024**2
NATIVE_ARGV = ["./mach", "--no-interactive", "build", "-j1"]


class Refusal(RuntimeError):
    pass


def require(condition, message):
    if not condition:
        raise Refusal(message)


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def json_bytes(value):
    return (json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n").encode("utf-8")


def parse_json(data):
    def pairs(items):
        result = {}
        for key, value in items:
            if key in result:
                raise ValueError("Duplicate JSON key")
            result[key] = value
        return result

    def constant(_):
        raise ValueError("Non-finite JSON value")

    value = json.loads(data.decode("utf-8"), object_pairs_hook=pairs, parse_constant=constant)
    if not isinstance(value, dict):
        raise ValueError("JSON object required")
    return value


def stat_record(info):
    return {"bytes": info.st_size, "mtimeNs": info.st_mtime_ns, "ctimeNs": info.st_ctime_ns,
            "device": info.st_dev, "inode": info.st_ino, "uid": info.st_uid,
            "mode": stat.S_IMODE(info.st_mode), "links": info.st_nlink}


def directory_fd(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
    try:
        info = os.fstat(fd)
        require(stat.S_ISDIR(info.st_mode) and info.st_uid == os.geteuid(), "Directory must be owned")
        return fd
    except BaseException:
        os.close(fd)
        raise


def read_at(parent_fd, name, limit, tail=False):
    require(Path(name).name == name and name not in (".", ".."), "Leaf input required")
    started = time.monotonic_ns()
    try:
        fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC, dir_fd=parent_fd)
    except FileNotFoundError:
        return None, {"status": "missing", "readStartedMonotonicNs": started,
                      "readFinishedMonotonicNs": time.monotonic_ns()}
    try:
        before = os.fstat(fd)
        require(stat.S_ISREG(before.st_mode) and before.st_uid == os.geteuid(),
                "Input must be an owned regular file")
        require(0 <= before.st_size <= (MAX_SOURCE_LOG_BYTES if tail else limit), "Input byte limit exceeded")
        offset = max(0, before.st_size - limit) if tail else 0
        count = before.st_size - offset
        data = bytearray()
        while len(data) < count:
            chunk = os.pread(fd, count - len(data), offset + len(data))
            if not chunk:
                break
            data.extend(chunk)
        after = os.fstat(fd)
        # A growing log is expected; a partial phase rewrite is observed, never repaired.
        metadata = {"status": "observed", "readStartedMonotonicNs": started,
                    "readFinishedMonotonicNs": time.monotonic_ns(),
                    "before": stat_record(before), "after": stat_record(after),
                    "offset": offset, "requestedBytes": count, "bytes": len(data),
                    "sha256": sha256(data), "completeRequestedRange": len(data) == count,
                    "changedDuringRead": stat_record(before) != stat_record(after)}
        return bytes(data), metadata
    finally:
        os.close(fd)


def write_new(parent_fd, name, data, limit):
    require(Path(name).name == name and name not in (".", "..") and len(data) <= limit,
            "Output name or byte bound refused")
    fd = os.open(name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_CLOEXEC,
                 0o600, dir_fd=parent_fd)
    try:
        view = memoryview(data)
        while view:
            written = os.write(fd, view)
            require(written > 0, "Incomplete output write")
            view = view[written:]
    finally:
        os.close(fd)
    return {"path": name, "bytes": len(data), "sha256": sha256(data)}


def load_producer():
    recipe = Path(__file__).absolute().parent
    fd = directory_fd(recipe)
    try:
        data, meta = read_at(fd, "produce.py", 128 * 1024)
        require(data is not None and not meta["changedDuringRead"] and
                sha256(data) == PRODUCER_SHA256, "Exact producer source required")
        common, common_meta = read_at(fd, "common.mozconfig", MAX_IDENTITY_BYTES)
        require(common is not None and not common_meta["changedDuringRead"], "Stable common config required")
        helper, helper_meta = read_at(fd, Path(__file__).name, 64 * 1024)
        require(helper is not None and not helper_meta["changedDuringRead"], "Stable helper source required")
    finally:
        os.close(fd)
    # Execute the already checked local source bytes, never re-open a different import target.
    module = types.ModuleType("mouse_checkpoint_producer")
    module.__file__ = str(recipe / "produce.py")
    exec(compile(data, module.__file__, "exec"), module.__dict__)
    return module, {"producerSha256": sha256(data), "helperSha256": sha256(helper),
                    "sharedConfigSha256": sha256(common)}


@contextlib.contextmanager
def context():
    producer, recipe = load_producer()
    current = producer.identity()
    native_abi = producer.abi()
    require(native_abi in producer.TARGETS, "Native ABI required")
    source, state, evidence = producer.paths()
    temp = Path(os.environ["RUNNER_TEMP"]).resolve(strict=True)
    for path in (source, state):
        os.close(directory_fd(path))
    temp_fd, evidence_fd = directory_fd(temp), None
    try:
        evidence_fd = directory_fd(evidence)
        original, original_meta = read_at(evidence_fd, "identity.json", MAX_IDENTITY_BYTES)
        require(original is not None and not original_meta["changedDuringRead"], "Stable preflight identity required")
        recorded = parse_json(original)
        require(all(recorded.get(key) == value for key, value in current.items()) and
                recorded.get("abi") == native_abi, "Preflight identity mismatch")
        require(current["sharedConfigSha256"] == recipe["sharedConfigSha256"], "Common config changed")
        files = recorded.get("recipeFiles", {})
        require(isinstance(files, dict) and files.get("produce.py", {}).get("sha256") == PRODUCER_SHA256 and
                files.get(Path(__file__).name, {}).get("sha256") == recipe["helperSha256"],
                "Preflight recipe file identity mismatch")
        yield {"producer": producer, "identity": {**current, "abi": native_abi},
               "recipe": recipe, "temp": temp, "tempFd": temp_fd, "evidence": evidence,
               "evidenceFd": evidence_fd, "identityBytes": original, "identityRead": original_meta}
    finally:
        if evidence_fd is not None:
            os.close(evidence_fd)
        os.close(temp_fd)


def phase_observation(ctx):
    data, metadata = read_at(ctx["evidenceFd"], "phase-build.json", MAX_PHASE_BYTES)
    result = {"read": metadata, "parsed": False, "finishedObserved": False}
    if data is None:
        return data, result, None
    try:
        row = parse_json(data)
        require(row.get("argv") == NATIVE_ARGV and
                type(row.get("timeoutSeconds")) is int and row["timeoutSeconds"] == 18000,
                "Unexpected native build command or deadline")
        require(type(row.get("finished")) is bool, "Missing boolean phase state")
        require(metadata["completeRequestedRange"] and not metadata["changedDuringRead"],
                "Concurrent phase write")
        result.update(parsed=True, finishedObserved=row["finished"],
                      exitCode=row.get("exitCode"), wrapperFailure=row.get("wrapperFailure"))
        # Only fixed fields are repeated here. Original bytes remain a separate member.
        require(len(json_bytes(result)) <= 2048, "Phase summary exceeds bound")
        return data, result, row
    except (ValueError, UnicodeError, RecursionError, Refusal) as error:
        result = {"read": metadata, "parsed": False, "finishedObserved": False,
                  "parseErrorType": type(error).__name__}
        return data, result, None


class PhaseSnapshot(bytes):
    """Read-only input for the unchanged producer validator, from checked original bytes."""
    __slots__ = ()

    def __new__(cls, data):
        require(type(data) is bytes and len(data) <= MAX_PHASE_BYTES, "Bounded original phase bytes required")
        return super().__new__(cls, data)

    def __truediv__(self, name):
        require(name == "phase-build.json", "Unexpected phase leaf")
        return self

    def read_text(self):
        return self.decode("utf-8")


def resource_observation(ctx, started, index):
    stream = io.StringIO()
    with contextlib.redirect_stdout(stream):
        emitted = ctx["producer"].emit_build_resources(started, index, "checkpoint")
    captured = stream.getvalue()
    row = {"sample": index + 1, "elapsedSeconds": round(time.monotonic() - started, 6),
           "errors": {}}
    try:
        require(emitted and captured.startswith("MOUSE_BUILD_RESOURCES ") and
                len(captured.encode("utf-8")) <= 4096, "Resource observer refused")
        row["producerResources"] = parse_json(captured[len("MOUSE_BUILD_RESOURCES "):].encode())
    except (ValueError, UnicodeError, RecursionError, Refusal) as error:
        row["errors"]["producerResources"] = type(error).__name__
    try:
        disk = shutil.disk_usage(ctx["temp"])
        row["diskBytes"] = {"total": disk.total, "used": disk.used, "free": disk.free}
    except OSError as error:
        row["errors"]["disk"] = type(error).__name__
    try:
        load = os.getloadavg()
        require(len(load) == 3 and all(math.isfinite(value) and value >= 0 for value in load),
                "Invalid load average")
        row["loadAverage"] = list(load)
    except (OSError, Refusal) as error:
        row["errors"]["loadAverage"] = type(error).__name__
    return row


def append_control(ctx, variable, line):
    require(variable in ("GITHUB_OUTPUT", "GITHUB_ENV") and len(line) <= 256, "Invalid control write")
    path = Path(os.environ[variable])
    require(path.is_absolute() and path.parent.resolve(strict=True).is_relative_to(ctx["temp"]),
            "Runner-owned control file required")
    fd = os.open(path, os.O_WRONLY | os.O_APPEND | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC)
    try:
        info = os.fstat(fd)
        require(stat.S_ISREG(info.st_mode) and info.st_uid == os.geteuid() and info.st_size <= 1024**2,
                "Control file must be an owned bounded regular file")
        encoded = line.encode("ascii")
        require(os.write(fd, encoded) == len(encoded), "Incomplete control write")
    finally:
        os.close(fd)


def sample(ctx, slot):
    if os.environ.get("MOUSE_GECKO_OBSERVATION_DONE") == "true":
        print(json_bytes({"skipped": True, "reason": "priorFinishedObservation", "fullAcceptance": False}).decode(), end="")
        return
    name = "mouse-gecko-production-checkpoint-" + format(slot, "02d")
    os.mkdir(name, mode=0o700, dir_fd=ctx["tempFd"])
    checkpoint_fd = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC,
                            dir_fd=ctx["tempFd"])
    try:
        info = os.fstat(checkpoint_fd)
        require(info.st_uid == os.geteuid() and stat.S_IMODE(info.st_mode) == 0o700,
                "Exclusive checkpoint directory permissions required")
        files = [write_new(checkpoint_fd, "identity.json", ctx["identityBytes"], MAX_IDENTITY_BYTES)]
        started, finished_observed, rows = time.monotonic(), False, []
        started_utc = ctx["producer"].utc()
        for index in range(MAX_SAMPLES):
            if index:
                delay = min(started + index * INTERVAL_SECONDS, started + DURATION_SECONDS) - time.monotonic()
                if delay > 0:
                    time.sleep(delay)
            if index and time.monotonic() - started >= DURATION_SECONDS:
                break
            raw, phase, _ = phase_observation(ctx)
            if raw is not None:
                saved = write_new(checkpoint_fd, "phase-build-" + format(index + 1, "02d") + ".bin",
                                  raw, MAX_PHASE_BYTES)
                files.append(saved)
                phase["member"] = saved
            row = resource_observation(ctx, started, index)
            row["phase"] = phase
            encoded = json_bytes(row)
            require(len(encoded) <= MAX_ROW_BYTES, "Checkpoint row exceeds bound")
            rows.append(encoded)
            if phase["finishedObserved"]:
                finished_observed = True
                break
        files.append(write_new(checkpoint_fd, "resources.jsonl", b"".join(rows), MAX_SAMPLES * MAX_ROW_BYTES))
        tail, tail_meta = read_at(ctx["evidenceFd"], "build.log", MAX_TAIL_BYTES, tail=True)
        tail_meta["claimsFullLog"] = False
        if tail is not None:
            tail_meta["member"] = write_new(checkpoint_fd, "build.log.tail.bin", tail, MAX_TAIL_BYTES)
            files.append(tail_meta["member"])
        manifest = {
            "schema": "mouse-gecko-native-build-checkpoint/v1", "identity": ctx["identity"],
            "recipe": ctx["recipe"], "slot": slot, "diagnosticOnly": True, "fullAcceptance": False,
            "wholeBuildVerified": False, "samplingCompleted": True,
            "startedAtUtc": started_utc, "finishedAtUtc": ctx["producer"].utc(),
            "elapsedSeconds": round(time.monotonic() - started, 6),
            "requestedDurationSeconds": DURATION_SECONDS, "intervalSeconds": INTERVAL_SECONDS,
            "maxSamples": MAX_SAMPLES, "samples": len(rows), "finishedObserved": finished_observed,
            "identityRead": ctx["identityRead"], "logTail": tail_meta, "files": files,
            "limitations": ["consumer observations are not compiler peak measurements",
                            "cgroup counters describe the observed mount root",
                            "phase JSON and log tail are sequential observations, not an atomic snapshot",
                            "no full log, build success, runtime, or release acceptance is established",
                            "wall-time limit is cooperative and excludes unbounded OS I/O or scheduling stalls"]}
        write_new(checkpoint_fd, "snapshot.json", json_bytes(manifest), 64 * 1024)
    finally:
        os.close(checkpoint_fd)
    append_control(ctx, "GITHUB_OUTPUT", "wrote=true\n")
    if finished_observed:
        append_control(ctx, "GITHUB_ENV", "MOUSE_GECKO_OBSERVATION_DONE=true\n")
    print(json_bytes({"checkpoint": name, "samples": len(rows), "finishedObserved": finished_observed,
                      "diagnosticOnly": True, "fullAcceptance": False}).decode(), end="")


def gate(ctx):
    require(os.environ.get("MOUSE_NATIVE_BUILD_OUTCOME") == "success",
            "Exact background wait outcome must be success")
    original, observed, row = phase_observation(ctx)
    require(row is not None and observed["finishedObserved"] and type(row.get("exitCode")) is int and
            row["exitCode"] == 0 and not row.get("wrapperFailure"), "Successful original build phase required")
    require(type(row.get("elapsedSeconds")) in (int, float) and
            math.isfinite(row["elapsedSeconds"]) and 0 <= row["elapsedSeconds"] <= 86400,
            "Finite phase duration required")
    checked = ctx["producer"].phases(PhaseSnapshot(original), ("build",))
    repeated, repeated_meta = read_at(ctx["evidenceFd"], "phase-build.json", MAX_PHASE_BYTES)
    require(repeated == original and not repeated_meta["changedDuringRead"] and
            repeated_meta["before"] == observed["read"]["after"], "Phase changed during gate")
    require(checked["build"] == {key: row[key] for key in ("finished", "exitCode", "elapsedSeconds")},
            "Producer phase result changed")
    print(json_bytes({"identity": ctx["identity"], "nativeBuildPhaseVerified": True,
                      "phaseSha256": sha256(original), "phase": checked["build"],
                      "diagnosticOnly": True, "fullAcceptance": False,
                      "wholeBuildVerified": False}).decode(), end="")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    command = commands.add_parser("sample")
    command.add_argument("--slot", type=int, choices=range(1, 27), required=True)
    commands.add_parser("gate")
    args = parser.parse_args()
    with context() as ctx:
        if args.command == "sample":
            sample(ctx, args.slot)
        else:
            gate(ctx)


if __name__ == "__main__":
    main()
