#!/usr/bin/env python3
"""Owned three-ABI whole-source candidate producer; no app/release acceptance."""
import argparse
import datetime
import hashlib
import importlib.util
import json
import os
from pathlib import Path, PurePosixPath
import re
import selectors
import shlex
import shutil
import signal
import struct
import subprocess
import sys
import tempfile
import time
import xml.etree.ElementTree as ET
import zipfile

sys.dont_write_bytecode = True
GECKO_COMMIT = "9c70d5d48c866afc2e581d6b7ff6de98a1371d99"
GECKO_TREE = "2fb72f4dc9e429ee2d51f5879021cf6555a60291"
PATCH_FILE = "helpers-skia-rgba-android-licenses.patch"
PATCH_SHA = "b8f6b1beb16b78923b3718018c28015f59b5409cfdc376f412c14316d46696a6"
ORIGINAL_SHA = "00aca29746d96c2bd0d2fd34d32f14dd6c231b78773935f168481d2dd246f072"
FIXED_SHA = "f8dbd4a2d212a67f6eea2aec52e5f499df2fcbbbec95f2ef9e3025a24e5cbcc2"
REFERENCE_SHA = "56523d3b98cf09a127e7ea019c674cf951d85182fd534143d3079b5344be637b"
HEADER = "gfx/2d/HelpersSkia.h"
SOURCE_FILES = {
    HEADER: {"original": ORIGINAL_SHA, "patched": FIXED_SHA},
    "toolkit/content/gen_license_html.py": {
        "original": "064c28b7613a19ec527bbda2be90a3cba6e7c8cd3d2ac8552e5166a515edcfff",
        "patched": "94f1837ae9755ccbfee7c0601aab2a150ebe57823e3518bab919f6a288d9f51f"},
    "toolkit/content/licenses/moz.build": {
        "original": "19be489c973f1d778ccc0daa2f1ea72362c8d1ab9b26fb339ec98dcde951608a",
        "patched": "1c28d00358c6c363e21fa83487ad9860ef2e46f0f19a46a17967585415b75574"},
}
PATCH_NUMSTAT = ("3\t0\tgfx/2d/HelpersSkia.h\n"
                 "192\t0\ttoolkit/content/gen_license_html.py\n"
                 "3\t1\ttoolkit/content/licenses/moz.build")
RECIPE = Path(__file__).resolve().parent
MIB = 1024**2
LICENSE_PAGE = "chrome/toolkit/content/global/license.html"
MAX_LICENSE_BYTES = 2 * MIB
MIN_FREE, MIN_RAM = 30 * 1024**3, 12 * 1024**3
TARGETS = {
    "armeabi-v7a": ("arm-linux-androideabi", 1, 40, "native_armv7", "ARMV7"),
    "arm64-v8a": ("aarch64-linux-android", 2, 183, "native_arm64", "ARM64"),
    "x86_64": ("x86_64-linux-android", 2, 62, "native_x86_64", "X86_64"),
}
ABIS = sorted(TARGETS)
PLUGIN_MARKER_VERSIONS = {
    "org.gradle.kotlin.kotlin-dsl": "6.7.6",
    "org.jetbrains.kotlin.plugin.serialization": "2.4.10",
    "com.autonomousapps.dependency-analysis": "3.20.0",
    "com.diffplug.spotless": "8.10.3",
    "org.jetbrains.kotlin.plugin.compose": "2.4.21",
    "com.google.devtools.ksp": "2.3.12",
}
DEPENDENCY_REPOSITORY_ENDPOINTS = (
    "https://maven.mozilla.org/maven2/", "https://maven.google.com/",
    "https://repo.maven.apache.org/maven2/", "https://plugins.gradle.org/m2/",
)
DEPENDENCY_RETRY_LOG_LIMIT = 16 * MIB


def require(value, message):
    if not value:
        raise RuntimeError(message)


def abi():
    value = os.environ.get("MOUSE_GECKO_ABI")
    require(value in (*TARGETS, "fat"), "Invalid production ABI")
    return value


def build_id():
    value = os.environ.get("MOUSE_GECKO_BUILD_ID", "")
    require(re.fullmatch(r"[0-9]{14}", value) and value != "20261118180411", "New common BuildID required")
    datetime.datetime.strptime(value, "%Y%m%d%H%M%S")
    return value


def identity():
    require(os.environ.get("CI") == "true" and os.environ.get("GITHUB_ACTIONS") == "true"
            and os.environ.get("GITHUB_REPOSITORY") == "jeep-jim/OSMINOG"
            and os.environ.get("GITHUB_REF") == "refs/heads/mouse/android63-gecko-production"
            and os.environ.get("GITHUB_WORKFLOW_REF", "").startswith(
                "jeep-jim/OSMINOG/.github/workflows/mouse-android63-gecko-production.yml@"), "Owned producer only")
    sha, run, attempt = (os.environ.get(k, "") for k in ("GITHUB_SHA", "GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT"))
    require(re.fullmatch(r"[0-9a-f]{40}", sha) and re.fullmatch(r"[1-9][0-9]*", run)
            and re.fullmatch(r"[1-9][0-9]*", attempt), "Producer identity missing")
    expected_job = "package" if abi() == "fat" else TARGETS[abi()][3]
    require(os.environ.get("GITHUB_JOB") == expected_job, "Wrong job for ABI")
    return {"recipeCommit": sha, "runId": int(run), "attempt": int(attempt), "job": expected_job,
            "workflowPath": ".github/workflows/mouse-android63-gecko-production.yml",
            "upstreamCommit": GECKO_COMMIT, "upstreamTree": GECKO_TREE,
            "patchSha256": PATCH_SHA, "buildId": build_id(),
            "sharedConfigSha256": digest(RECIPE / "common.mozconfig")}


def owned(variable, name):
    path = Path(os.environ[variable])
    temp = Path(os.environ["RUNNER_TEMP"]).resolve(strict=True)
    require(path.is_absolute() and path.name == name and path.parent.resolve() == temp
            and not path.is_symlink(), "Owned direct runner-temp path required: " + variable)
    return path


def paths():
    return (owned("MOUSE_GECKO_SOURCE", "mouse-gecko-production-source"),
            owned("MOZBUILD_STATE_PATH", "mouse-gecko-production-state"),
            owned("MOUSE_GECKO_EVIDENCE", "mouse-gecko-production-evidence"))


def object_dir(source):
    return source / ("obj-mouse-production-" + abi())


def output_dir():
    return owned("MOUSE_GECKO_OUTPUT", "mouse-gecko-production-output")


def input_dir():
    return owned("MOUSE_GECKO_INPUTS", "mouse-gecko-production-inputs")


def child_env(extra=None):
    env = os.environ.copy()
    for key in ("ANDROID_SDK_HOME", "ANDROID_NDK_HOME", "ANDROID_HOME", "ANDROID_SDK_ROOT",
                "MOZ_AUTOMATION", "MOZ_FETCHES_DIR", "MOZ_ARTIFACT_BUILDS", "USE_ARTIFACT",
                "MOZ_ARTIFACT_TASK", "MOZ_ARTIFACT_URL", "MOZ_ARTIFACT_REVISION", "MOZ_ARTIFACT_FILE",
                "MOZ_ANDROID_FAT_AAR_ARCHITECTURES", "MOZ_ANDROID_FAT_AAR_DESKTOP_ARCHITECTURES",
                "MOZ_ANDROID_FAT_AAR_ARMEABI_V7A", "MOZ_ANDROID_FAT_AAR_ARM64_V8A", "MOZ_ANDROID_FAT_AAR_X86_64",
                "GRADLE_FLAGS", "GITHUB_TOKEN", "GH_TOKEN", "ACTIONS_RUNTIME_TOKEN"):
        env.pop(key, None)
    env["GRADLE_FLAGS"] = "--init-script " + shlex.quote(str(RECIPE / "kotlin-marker.init.gradle"))
    env.update(MOUSE_GECKO_RECIPE=str(RECIPE), MOZ_BUILD_DATE=build_id(), GIT_TERMINAL_PROMPT="0",
               MOZCONFIG=str(RECIPE / ("fat.mozconfig" if abi() == "fat" else "native.mozconfig")))
    if abi() == "fat":
        root = input_dir()
        mapping = {"MOZ_ANDROID_FAT_AAR_ARMEABI_V7A": "armeabi-v7a",
                   "MOZ_ANDROID_FAT_AAR_ARM64_V8A": "arm64-v8a", "MOZ_ANDROID_FAT_AAR_X86_64": "x86_64"}
        for variable, arch in mapping.items():
            path = root / arch / "target.maven.zip"
            require(path.is_file() and not path.is_symlink(), "Verified explicit local ABI archive missing")
            env[variable] = str(path)
        env["MOZ_ARTIFACT_FILE"] = env["MOZ_ANDROID_FAT_AAR_ARMEABI_V7A"]
    env.update(extra or {})
    return env


def emit_build_resources(started, sample, point, line_start=True):
    """Best-effort host and cgroup mount-root counters; stdout only, never a build gate."""
    try:
        if not 0 <= sample < 1204:
            return False
        errors = {}

        def read_metric(path, limit):
            with open(path, "rb") as stream:
                value = stream.read(limit + 1)
            if len(value) > limit:
                raise ValueError("Metric exceeds byte limit")
            return value.decode("ascii")

        def number(value):
            if re.fullmatch(r"[0-9]{1,20}", value) is None:
                raise ValueError("Metric is not a bounded integer")
            result = int(value)
            if result > 2**64 - 1:
                raise ValueError("Metric exceeds integer limit")
            return result

        def failed(key, error):
            errors[key] = type(error).__name__[:64]

        memory = {}
        try:
            lines = read_metric("/proc/meminfo", 16384).splitlines()
            for key in ("MemTotal", "MemAvailable", "SwapTotal", "SwapFree"):
                try:
                    matches = [line.split() for line in lines if line.startswith(key + ":")]
                    if len(matches) != 1 or len(matches[0]) != 3 or matches[0][2] != "kB":
                        raise ValueError("Metric missing or malformed")
                    value = number(matches[0][1]) * 1024
                    if value > 2**64 - 1:
                        raise ValueError("Metric exceeds integer limit")
                    memory[key] = value
                except Exception as error:
                    failed("meminfo." + key, error)
        except Exception as error:
            failed("meminfo", error)

        cgroup = {}
        for key in ("memory.current", "memory.peak", "memory.max"):
            try:
                cgroup[key] = number(read_metric("/sys/fs/cgroup/" + key, 128).strip())
            except Exception as error:
                failed("cgroup." + key, error)
        try:
            events = {}
            for line in read_metric("/sys/fs/cgroup/memory.events", 4096).splitlines():
                parts = line.split()
                if not parts or parts[0] not in ("low", "high", "max", "oom", "oom_kill", "oom_group_kill"):
                    continue
                if len(parts) != 2 or parts[0] in events:
                    raise ValueError("Event metric malformed")
                events[parts[0]] = number(parts[1])
            if not events:
                raise ValueError("Event metrics unavailable")
            cgroup["memory.events"] = events
        except Exception as error:
            failed("cgroup.memory.events", error)

        row = {"sample": sample + 1, "point": point, "utc": utc(),
               "elapsedSeconds": round(time.monotonic() - started, 6),
               "meminfoBytes": memory, "cgroupV2MountRoot": cgroup, "errors": errors}
        prefix = "" if line_start else "\n"
        line = prefix + "MOUSE_BUILD_RESOURCES " + json.dumps(row, separators=(",", ":"), allow_nan=False) + "\n"
        if len(line.encode("ascii")) > 4096:
            row = {key: row[key] for key in ("sample", "point", "utc", "elapsedSeconds")}
            row["errors"] = {"observer": "RecordTooLarge"}
            line = prefix + "MOUSE_BUILD_RESOURCES " + json.dumps(row, separators=(",", ":"), allow_nan=False) + "\n"
        sys.stdout.write(line)
        sys.stdout.flush()
        return True
    except Exception:
        # Observation or stdout failure must not replace the original child outcome.
        return False


def command(argv, cwd, evidence, label, timeout=None, extra=None):
    timeout = timeout or {"build": 18000 if abi() != "fat" else 1800, "bootstrap": 2100,
                          "git-fetch": 1500, "dependency-preflight": 900,
                          "stage-package": 900, "publish": 1800}.get(label, 900)
    started = time.monotonic()
    record = {"argv": list(map(str, argv)), "startedAtUtc": utc(), "finished": False, "timeoutSeconds": timeout}
    write_json(evidence / ("phase-" + label + ".json"), record)
    print("Running " + shlex.join(list(map(str, argv))), flush=True)
    observe_resources = label == "build" and abi() != "fat"
    resource_samples, resource_next, resource_line_start = 0, started + 15.0, True
    if observe_resources:
        emit_build_resources(started, resource_samples, "before")
        resource_samples += 1
    process = subprocess.Popen(argv, cwd=cwd, env=child_env(extra), stdin=subprocess.DEVNULL,
                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True)
    size, error = 0, None
    try:
        with (evidence / (label + ".log")).open("xb") as log, selectors.DefaultSelector() as selector:
            selector.register(process.stdout, selectors.EVENT_READ)
            while selector.get_map():
                require(time.monotonic() - started < timeout, "Phase deadline exceeded: " + label)
                if observe_resources and resource_samples < 1203 and time.monotonic() >= resource_next:
                    if emit_build_resources(started, resource_samples, "during", resource_line_start):
                        resource_line_start = True
                    resource_samples += 1
                    resource_next = time.monotonic() + 15.0
                for key, _ in selector.select(1):
                    chunk = os.read(key.fileobj.fileno(), 65536)
                    if not chunk:
                        selector.unregister(key.fileobj)
                        continue
                    size += len(chunk)
                    require(size <= 128 * MIB, "Phase output bound exceeded: " + label)
                    log.write(chunk)
                    log.flush()
                    sys.stdout.buffer.write(chunk)
                    sys.stdout.buffer.flush()
                    if observe_resources:
                        resource_line_start = chunk.endswith(b"\n")
            result = process.wait(timeout=10)
        require(result == 0, "Phase failed: " + label)
    except Exception as failure:
        error = failure
        if process.poll() is None:
            os.killpg(process.pid, signal.SIGTERM)
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait(timeout=5)
    finally:
        process.stdout.close()
        if observe_resources and resource_samples < 1204:
            emit_build_resources(started, resource_samples, "after", resource_line_start)
        record.update(finished=True, exitCode=process.poll(), finishedAtUtc=utc(),
                      elapsedSeconds=time.monotonic() - started, logBytes=size,
                      wrapperFailure=None if error is None else type(error).__name__)
        write_json(evidence / ("phase-" + label + ".json"), record)
    if error is not None:
        raise error


def utc():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()

def file_record(path):
    return {"bytes": path.stat().st_size, "sha256": digest(path)}

def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n")

def resources(evidence, name, minimum=False):
    temp = Path(os.environ["RUNNER_TEMP"])
    disk = shutil.disk_usage(temp)
    memory = {}
    for line in Path("/proc/meminfo").read_text().splitlines():
        key, value = line.split(":", 1)
        if key in ("MemTotal", "MemAvailable", "SwapTotal", "SwapFree"):
            memory[key + "Bytes"] = int(value.split()[0]) * 1024
    value = {"observedAtUtc": utc(), "path": str(temp), "disk": disk._asdict(),
             "memory": memory, "logicalCpus": os.cpu_count(),
             "requiredFreeBytes": MIN_FREE if minimum else None,
             "requiredMemoryBytes": MIN_RAM if minimum else None,
             "minimumPassed": (disk.free >= MIN_FREE and memory["MemTotalBytes"] >= MIN_RAM) if minimum else None}
    write_json(evidence / f"resources-{name}.json", value)
    print(json.dumps(value), flush=True)
    if minimum and disk.free < MIN_FREE:
        raise RuntimeError("Insufficient measured disk: full-source trial requires 30 GiB free")
    if minimum and memory["MemTotalBytes"] < MIN_RAM:
        raise RuntimeError("Insufficient measured RAM: full-source trial requires 12 GiB")

def git(source, *args):
    return subprocess.check_output(["git", "-C", str(source), *args], env=child_env(),
                                   stdin=subprocess.DEVNULL).decode().strip()

def assert_source(source, patched):
    if git(source, "rev-parse", "HEAD") != GECKO_COMMIT:
        raise RuntimeError("Wrong Gecko commit")
    if git(source, "rev-parse", "HEAD^{tree}") != GECKO_TREE:
        raise RuntimeError("Wrong Gecko tree")
    for name, expected_hashes in SOURCE_FILES.items():
        if digest(source / name) != expected_hashes["patched" if patched else "original"]:
            raise RuntimeError("Unexpected pinned source bytes: " + name)
    expected = PATCH_NUMSTAT if patched else ""
    if git(source, "diff", "--numstat", "HEAD") != expected:
        raise RuntimeError("Unexpected tracked source diff")

def checkout(source, state, evidence):
    patch = RECIPE / PATCH_FILE
    if digest(patch) != PATCH_SHA:
        raise RuntimeError("Patch hash mismatch")
    source.mkdir()
    command(["git", "init", "--initial-branch=mouse-gecko161-proof"], source, evidence, "git-init")
    command(["git", "remote", "add", "origin", "https://github.com/mozilla-firefox/firefox.git"],
            source, evidence, "git-remote")
    command(["git", "-c", "protocol.version=2", "fetch", "--no-tags", "--depth=1",
             "origin", GECKO_COMMIT], source, evidence, "git-fetch")
    command(["git", "checkout", "--detach", "FETCH_HEAD"], source, evidence, "git-checkout")
    assert_source(source, False)
    command(["git", "apply", "--check", str(patch)], source, evidence, "patch-check")
    command(["git", "apply", str(patch)], source, evidence, "patch-apply")
    assert_source(source, True)
    (evidence / "applied-source.diff").write_bytes(subprocess.check_output(
        ["git", "-C", str(source), "diff", "--binary", "HEAD"], env=child_env()))
    write_json(evidence / "source-verification.json", {
        "verifiedAtUtc": utc(), "commit": GECKO_COMMIT, "tree": GECKO_TREE,
        "patchPath": PATCH_FILE, "patch": file_record(patch), "patchedHeader": file_record(source / HEADER),
        "sourceFiles": {name: {"originalSha256": pins["original"], "patched": file_record(source / name)}
                        for name, pins in SOURCE_FILES.items()},
        "diffNumstat": git(source, "diff", "--numstat", "HEAD"), "compiled": False})

def bootstrap(source, state, evidence):
    assert_source(source, True)
    resources(evidence, "before-bootstrap", minimum=True)
    command(["./mach", "--no-interactive", "bootstrap", "--application-choice",
             "mobile_android_artifact_mode" if abi() == "fat" else "mobile_android",
             "--no-agentic-tools"], source, evidence, "bootstrap")
    assert_source(source, True)
    resources(evidence, "after-bootstrap")

def build(source, state, evidence):
    assert_source(source, True)
    command(["./mach", "--no-interactive", "build", "-j1" if abi() != "fat" else "-j2"], source, evidence, "build")
    assert_source(source, True)
    resources(evidence, "after-build")


def reader():
    path = RECIPE / "reference-inspector.py"
    require(digest(path) == "8943dfb7f35e2fc62803cfa75cd66bcabe9f933cdd50aad1e311decf28d9a564",
            "Frozen static inspection utility changed")
    spec = importlib.util.spec_from_file_location("mouse_reference_inspector", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.DEADLINE = time.monotonic() + 600
    return module


BOOLS = ("COMPILE_ENVIRONMENT", "MOZ_ARTIFACT_BUILDS", "PKG_STRIP", "MOZILLA_OFFICIAL",
         "MOZ_OFFICIAL_BRANDING", "MOZ_REQUIRE_SIGNING", "MOZ_CRASHREPORTER", "MOZ_DEBUG",
         "MOZ_ANDROID_DEBUGGABLE")


def resolved(source, evidence):
    path = object_dir(source) / "config/autoconf.mk"
    require(path.is_file() and path.stat().st_size <= 16 * MIB, "Resolved autoconf file missing")
    text = path.read_text()
    keys = (*BOOLS, "MOZ_UPDATE_CHANNEL", "MOZ_ANDROID_MIN_SDK_VERSION", "MOZ_ANDROID_CONTENT_SERVICE_COUNT",
            "MOZ_ANDROID_FAT_AAR_ARCHITECTURES", "STRIP", "STRIP_FLAGS", "JAVA")
    raw = {key: re.findall(r"(?m)^" + key + r"[ \t]*(?::?=)[ \t]*(.*?)[ \t]*$", text) for key in keys}
    values = {}
    for key in BOOLS:
        require(raw[key] in ([], [""], ["1"]), "Unexpected resolved boolean: " + key)
        values[key] = raw[key] == ["1"]
    for key in ("MOZ_ANDROID_MIN_SDK_VERSION", "MOZ_ANDROID_CONTENT_SERVICE_COUNT"):
        require(len(raw[key]) == 1 and re.fullmatch(r"[0-9]+", raw[key][0]), "Missing numeric substitution: " + key)
        values[key] = int(raw[key][0])
    require(raw["MOZ_UPDATE_CHANNEL"] == ["release"], "Release channel missing")
    values["MOZ_UPDATE_CHANNEL"] = "release"
    arches = raw["MOZ_ANDROID_FAT_AAR_ARCHITECTURES"]
    require(len(arches) <= 1, "Ambiguous fat architectures")
    values["MOZ_ANDROID_FAT_AAR_ARCHITECTURES"] = sorted(re.split(r"[ ,]+", arches[0])) if arches and arches[0] else []
    expected = {"COMPILE_ENVIRONMENT": abi() != "fat", "MOZ_ARTIFACT_BUILDS": abi() == "fat",
                "PKG_STRIP": abi() != "fat", "MOZILLA_OFFICIAL": True, "MOZ_OFFICIAL_BRANDING": True,
                "MOZ_REQUIRE_SIGNING": False, "MOZ_CRASHREPORTER": True, "MOZ_DEBUG": False,
                "MOZ_ANDROID_DEBUGGABLE": False, "MOZ_ANDROID_MIN_SDK_VERSION": 26,
                "MOZ_ANDROID_CONTENT_SERVICE_COUNT": 40,
                "MOZ_ANDROID_FAT_AAR_ARCHITECTURES": ABIS if abi() == "fat" else []}
    require(all(values[key] == value for key, value in expected.items()), "Resolved candidate policy differs")
    header = object_dir(source) / "buildid.h"
    if header.exists():
        require(header.read_text().strip() == "#define MOZ_BUILDID " + build_id(), "Actual BuildID differs")
    write_json(evidence / "resolved-config.json", {"values": values, "rawAssignments": raw,
                                                  "autoconf": file_record(path), "buildId": build_id()})
    return values


def phases(evidence, names):
    result = {}
    for name in names:
        row = json.loads((evidence / ("phase-" + name + ".json")).read_text())
        require(row["finished"] and row["exitCode"] == 0 and not row.get("wrapperFailure"), "Incomplete phase: " + name)
        result[name] = {key: row[key] for key in ("finished", "exitCode", "elapsedSeconds")}
    return result


def preflight(source, state, evidence):
    current = identity()
    require(not source.exists() and not state.exists() and not output_dir().exists(), "Fresh producer directories required")
    state.mkdir()
    output_dir().mkdir()
    write_json(evidence / "identity.json", {**current, "abi": abi(), "compiled": False,
              "releaseCandidate": True, "fullAcceptance": False,
              "recipeFiles": {p.name: file_record(p) for p in sorted(RECIPE.iterdir()) if p.is_file()}})
    resources(evidence, "initial", minimum=True)
    if abi() == "fat":
        verify_inputs(evidence)


def configure(source, state, evidence):
    assert_source(source, True)
    if abi() == "fat":
        verify_inputs(evidence)
    command(["./mach", "--no-interactive", "configure"], source, evidence, "configure")
    # The root Gradle build explicitly requires buildid.h even for dependency
    # resolution. Run the pinned upstream generator, not a replacement header.
    command([sys.executable, str(source / "build/variables.py"), "buildid_header"], source, evidence, "buildid-generator")
    generated = (evidence / "buildid-generator.log").read_bytes()
    require(generated == ("#define MOZ_BUILDID " + build_id() + "\n").encode(), "Upstream BuildID generator result")
    header = object_dir(source) / "buildid.h"
    if header.exists():
        require(header.read_bytes() == generated, "Existing generated BuildID mismatch")
    else:
        header.write_bytes(generated)
    write_json(evidence / "preflight-buildid.json", {"generatedByPinnedUpstreamFunction": True,
              "generator": file_record(source / "build/variables.py"), "header": file_record(header),
              "nativeCompilationPerformed": False})
    resolved(source, evidence)


def dependency_repository_url(url):
    # These are the existing configured endpoints, not a fallback or a new route.
    for endpoint in DEPENDENCY_REPOSITORY_ENDPOINTS:
        if url.startswith(endpoint):
            path = url[len(endpoint):]
            return (len(url) <= 2048 and re.fullmatch(r"[A-Za-z0-9_./+\-]+", path) is not None
                    and all(part not in ("", ".", "..") for part in path.split("/")))
    return False


def dependency_failure_node(message):
    patterns = {
        "plugin": r"Error resolving plugin \[id: '[A-Za-z0-9_.-]+'(?:, version: '[A-Za-z0-9_.+\-]+')?\]",
        "project": r"A problem occurred configuring (?:root project|project) '[A-Za-z0-9:_. /\-]+'\.",
        "task": r"Execution failed for task ':[A-Za-z0-9:_.\-]+'\.",
        "configuration": r"Could not resolve all (?:artifacts|files|dependencies) for configuration '[A-Za-z0-9:_.\-]+'\.",
        "module": r"Could not resolve [A-Za-z0-9_.+\-]+:[A-Za-z0-9_.+\-]+:[A-Za-z0-9_.+\-]+\.",
        "repository": r"Repository [A-Za-z0-9_.\-]+ is disabled due to earlier error below:",
        "download": r"Could not download [A-Za-z0-9_.+\-]+\.(?:pom|module|jar|aar) \([A-Za-z0-9_.+\-]+:[A-Za-z0-9_.+\-]+:[A-Za-z0-9_.+\-]+\)\.?",
        "rate": r"Received status code 429 from server: Too Many Requests",
    }
    for kind, pattern in patterns.items():
        if re.fullmatch(pattern, message):
            return kind, None
    resource = re.fullmatch(r"Could not get resource '(https://[^'\s]+)'\.", message)
    if resource and dependency_repository_url(resource[1]):
        return "resource", resource[1]
    request = re.fullmatch(r"Could not (GET|HEAD) '(https://[^'\s]+)'\."
                           r"( Received status code 429 from server: Too Many Requests)?", message)
    if request and dependency_repository_url(request[2]):
        return ("request429" if request[3] else "request"), (request[1], request[2])
    return None


DEPENDENCY_FAILURE_CHILDREN = {
    "plugin": {"project", "configuration"}, "project": {"configuration"},
    "task": {"configuration"}, "configuration": {"module", "download"},
    "module": {"module", "repository", "resource"},
    "repository": {"module", "download", "resource"}, "download": {"resource"},
    "resource": {"request", "request429"}, "request": {"rate"},
    "rate": set(), "request429": set(),
}


def dependency_failure_edge(parent, child):
    return (child[0] in DEPENDENCY_FAILURE_CHILDREN[parent[0]]
            and (parent[0] != "resource" or parent[1] == child[1][1]))


def dependency_summary_requests(summary):
    # Every causal branch must terminate in HTTP 429. Recognized wrappers alone
    # never authorize a retry, and unrecognized/semantic leaves fail closed.
    lines = summary.strip().splitlines()
    if not lines or len(summary) > 64 * 1024:
        return None
    root = dependency_failure_node(lines[0])
    if root is None or root[0] not in {"plugin", "project", "task", "configuration"}:
        return None
    nodes, stack, required_by, identical = [[root, 0]], [(-3, 0)], None, None
    coordinate = r"[A-Za-z0-9_.+\-]+:[A-Za-z0-9_.+\-]+:[A-Za-z0-9_.+\-]+"
    required_path = (r"(?:buildscript of (?:root )?project '[A-Za-z0-9:_. /\-]+'"
                     r"|project :[A-Za-z0-9:_.\-]*|root project '[A-Za-z0-9_. /\-]+')"
                     r"(?: > " + coordinate + r")*")
    for line in lines[1:]:
        if not line.strip():
            continue
        duplicate = re.fullmatch(r"> There are ([1-9][0-9]{0,5}) more failures with identical causes\.", line)
        if duplicate:
            if identical is not None:
                return None
            identical = int(duplicate[1])
            continue
        if identical is not None:
            return None
        cause = re.fullmatch(r"( *)> (.+)", line)
        if cause is None:
            indent = len(line) - len(line.lstrip(" "))
            if line.strip() == "Required by:" and nodes[-1][0][0] in {"module", "download"}:
                if indent <= stack[-1][0]:
                    return None
                required_by = indent
            elif required_by is None or indent <= required_by or re.fullmatch(required_path, line.strip()) is None:
                return None
            continue
        required_by = None
        indent, message = len(cause[1]), cause[2]
        node = dependency_failure_node(message)
        if node is None or indent > 96:
            return None
        while stack and stack[-1][0] >= indent:
            stack.pop()
        if not stack or indent != stack[-1][0] + 3:
            return None
        parent = nodes[stack[-1][1]]
        if not dependency_failure_edge(parent[0], node):
            return None
        parent[1] += 1
        nodes.append([node, 0])
        stack.append((indent, len(nodes) - 1))
    if any(children == 0 and node[0] not in {"rate", "request429"} for node, children in nodes):
        return None
    requests = {node[1] for node, _ in nodes if node[0] in {"request", "request429"}}
    return (requests, identical) if requests else None


def dependency_exception_requests(headers):
    # Gradle may shorten the summary with "more failures with identical causes".
    # Verify every numbered exception chain as well, including its terminal leaf.
    classes = {
        "org.gradle.api.GradleException": {"plugin"},
        "org.gradle.api.ProjectConfigurationException": {"project"},
        "org.gradle.api.tasks.TaskExecutionException": {"task"},
        "org.gradle.api.internal.artifacts.ivyservice.TypedResolveException": {"configuration"},
        "org.gradle.internal.resolve.ModuleVersionResolveException": {"module", "repository"},
        "org.gradle.internal.resolve.ArtifactResolveException": {"download"},
        "org.gradle.api.resources.ResourceException": {"resource"},
        "org.gradle.internal.resource.transport.http.HttpRequestException": {"request", "request429"},
        "org.gradle.internal.resource.HttpErrorStatusCodeException": {"rate"},
    }
    previous, branch, count, requests = None, None, 0, set()
    for prefix, cls, message in headers:
        node = dependency_failure_node(message)
        if node is None or node[0] not in classes.get(cls, set()):
            return None
        if prefix.startswith("Cause "):
            ordinal = int(prefix[6:-2])
            if ordinal != count + 1 or previous is None:
                return None
            if count == 0:
                branch = previous
            elif previous[0] not in {"rate", "request429"}:
                return None
            if not dependency_failure_edge(branch, node):
                return None
            count += 1
        elif previous is None:
            if prefix or node[0] not in {"plugin", "project", "task", "configuration"}:
                return None
        elif prefix != "Caused by: " or not dependency_failure_edge(previous, node):
            return None
        if node[0] in {"request", "request429"}:
            requests.add(node[1])
        previous = node
    return (requests, count) if previous and previous[0] in {"rate", "request429"} else None


def retryable_dependency_failure(evidence, label, phase_record=None, log_record=None):
    # Classify the exact finished attempt already inventoried in the receipt.
    # Never rewrite evidence, retry signals/deadlines, or accept a partial proof.
    if (evidence / "gradle-dependencies.json").exists():
        return False
    try:
        payloads = []
        for name, expected, limit in (("phase-" + label + ".json", phase_record, 64 * 1024),
                                      (label + ".log", log_record, DEPENDENCY_RETRY_LOG_LIMIT)):
            path = evidence / name
            if (not isinstance(expected, dict) or expected.get("path") != name or path.is_symlink()
                    or type(expected.get("bytes")) is not int or not 0 < expected["bytes"] <= limit):
                return False
            with path.open("rb") as stream:
                data = stream.read(limit + 1)
            if len(data) != expected["bytes"] or hashlib.sha256(data).hexdigest() != expected.get("sha256"):
                return False
            payloads.append(data)
        phase = json.loads(payloads[0])
        if (phase.get("finished") is not True or type(phase.get("exitCode")) is not int
                or not 0 < phase["exitCode"] < 128 or phase.get("logBytes") != len(payloads[1])
                or phase.get("wrapperFailure") != "RuntimeError"):
            return False
        text = payloads[1].decode("utf-8")
    except (OSError, ValueError, KeyError, TypeError):
        return False
    summaries = re.findall(r"(?ms)^\* What went wrong:\s*\n(.*?)(?=^\* Try:|^\* Exception is:)", text)
    if (len(summaries) != 1 or re.findall(r"(?m)^FAILURE: (.*)$", text) != ["Build failed with an exception."]
            or len(re.findall(r"(?m)^BUILD FAILED(?: in [^\n]+)?$", text)) != 1
            or "BUILD SUCCESSFUL" in text or "TaskSelectionException" in text):
        return False
    diagnostic_lines = re.findall(r"(?m)^Failed to get resource:.*$", text)
    diagnostics = set()
    for line in diagnostic_lines:
        diagnostic = re.fullmatch(r"Failed to get resource: (GET|HEAD)\. \[HTTP 429: (https://[^\s\]]+?)\)?\]", line)
        if diagnostic is None or not dependency_repository_url(diagnostic[2]):
            return False
        diagnostics.add((diagnostic[1], diagnostic[2]))
    headers = re.findall(r"(?m)^((?:Caused by: |Cause [0-9]+: )?)([\w.$]+(?:Exception|Error|Throwable))(?:: ?(.*))?$", text)
    nested = dependency_summary_requests(summaries[0])
    if nested is not None:
        exceptions = dependency_exception_requests(headers)
        return (exceptions is not None and nested[0] <= diagnostics and exceptions[0] == nested[0]
                and (nested[1] is None or exceptions[1] == nested[1] + 1))
    match = re.match(r"Plugin \[id: '([A-Za-z0-9_.-]+)', version: '([A-Za-z0-9_.+-]+)'\] "
                     r"was not found in any of the following sources:", summaries[0].lstrip())
    if match is None:
        return False
    plugin, version = match.groups()
    if PLUGIN_MARKER_VERSIONS.get(plugin) != version:
        return False
    message = match.group(0)
    module = plugin + ".gradle.plugin"
    coordinate = plugin + ":" + module + ":" + version
    marker_path = plugin.replace(".", "/") + "/" + module + "/" + version + "/" + module + "-" + version + ".pom"
    expected_urls = {endpoint + marker_path for endpoint in DEPENDENCY_REPOSITORY_ENDPOINTS}
    known_lines = {message, "- Gradle Core Plugins (plugin is not in 'org.gradle' namespace)",
                   "- Included Builds (No included builds contain this plugin)",
                   "- Plugin Repositories (could not resolve plugin artifact '" + coordinate + "')",
                   "  Searched in the following repositories:"}
    if any(line.strip() and line not in known_lines and not re.fullmatch(
            r"    [A-Za-z0-9_. -]+\(https://[^\s()]+\)", line) for line in summaries[0].splitlines()):
        return False
    return (any(url in expected_urls for _, url in diagnostics)
            and headers == [("", "org.gradle.api.plugins.UnknownPluginException", message)]
            and coordinate in summaries[0])


def dependencies(source, state, evidence):
    started, started_utc = time.monotonic(), utc()
    deadline = started + 900
    canonical = evidence / "phase-dependency-preflight.json"
    labels = ["dependency-preflight-attempt-" + str(n) for n in range(1, 4)]
    reserved = [canonical, evidence / "gradle-dependencies.json"]
    reserved += [evidence / name for label in labels for name in (label + ".log", "phase-" + label + ".json")]
    require(not any(path.exists() or path.is_symlink() for path in reserved), "Fresh dependency evidence required")
    base_args = ["./mach", "--no-interactive", "gradle", "--no-daemon", "--no-configuration-cache",
                 "--console=plain", "--stacktrace", "--info", "--init-script", str(RECIPE / "production.init.gradle")]
    attempts, last_phase, failure = [], {}, None
    write_json(canonical, {"startedAtUtc": started_utc, "finished": False,
                          "timeoutSeconds": 900, "maximumAttempts": 3, "attempts": []})
    try:
        for ordinal, label in enumerate(labels, 1):
            assert_source(source, True)
            remaining = deadline - time.monotonic()
            # Reserve the existing command's terminate/kill cleanup allowance.
            require(remaining > 10, "Dependency preflight shared deadline exhausted")
            args = base_args + (["--refresh-dependencies"] if ordinal > 1 else [])
            args += [":geckoview:mouseProductionDependencyPreflight"]
            try:
                command(args, source, evidence, label, timeout=remaining - 10)
                proof = json.loads((evidence / "gradle-dependencies.json").read_text())
                require(proof["dependenciesResolved"] and proof["buildId"] == build_id() and proof["artifacts"], "Gradle preflight evidence missing")
                require(time.monotonic() < deadline, "Dependency preflight shared deadline exhausted")
                failure = None
            except Exception as error:
                failure = error
            phase_path, log_path = evidence / ("phase-" + label + ".json"), evidence / (label + ".log")
            last_phase = json.loads(phase_path.read_text()) if phase_path.is_file() else {}
            row = {"attempt": ordinal, "refreshDependencies": ordinal > 1,
                   "phase": {"path": phase_path.name, **file_record(phase_path)} if phase_path.is_file() else None,
                   "log": {"path": log_path.name, **file_record(log_path)} if log_path.is_file() else None,
                   "backoffSeconds": 0}
            row["retryableDependencyFailure"] = failure is not None and retryable_dependency_failure(
                evidence, label, row["phase"], row["log"])
            attempts.append(row)
            if failure is None or ordinal == 3 or not row["retryableDependencyFailure"]:
                break
            backoff = 180 * ordinal
            if deadline - time.monotonic() <= backoff + 10:
                break
            row["backoffSeconds"] = backoff
            print("Retrying the same pinned Gradle dependency preflight after HTTP 429 and " + str(backoff)
                  + " seconds; original failure and HTTP diagnostics retained", flush=True)
            time.sleep(backoff)
        if failure is not None:
            raise failure
    except Exception as error:
        failure = error
        raise
    finally:
        write_json(canonical, {"argv": last_phase.get("argv"), "startedAtUtc": started_utc,
                  "finished": True, "exitCode": last_phase.get("exitCode"), "finishedAtUtc": utc(),
                  "elapsedSeconds": time.monotonic() - started, "timeoutSeconds": 900,
                  "maximumAttempts": 3, "attemptCount": len(attempts), "attempts": attempts,
                  "logBytes": sum(row["log"]["bytes"] for row in attempts if row["log"]),
                  "wrapperFailure": None if failure is None else type(failure).__name__,
                  "pluginVersionsChanged": False, "repositoriesChanged": True,
                  "repositoryEndpointsChanged": False, "repositoryFiltersChanged": True})


def stage(source, state, evidence):
    phases(evidence, ("build",))
    command(["./mach", "--no-interactive", "build", "stage-package"], source, evidence, "stage-package")
    resolved(source, evidence)
    assert_source(source, True)


def publish(source, state, evidence):
    phases(evidence, ("stage-package",))
    # This is the source-defined shipping Maven publication (debug component),
    # with native debug/Android debuggable already explicitly disabled.
    args = ["./mach", "--no-interactive", "gradle", "--no-daemon", "--no-configuration-cache",
            "--console=plain", "--stacktrace", "--init-script", str(RECIPE / "production.init.gradle"),
            ":geckoview:publishDebugPublicationToMavenRepository"]
    command(args, source, evidence, "publish", extra={"MOUSE_GECKO_PUBLISH_FINAL": "1" if abi() == "fat" else "0"})
    assert_source(source, True)


def inventory(root):
    rows, total = {}, 0
    for path in sorted(root.rglob("*")):
        require(not path.is_symlink(), "Maven symlink refused")
        if path.is_dir():
            continue
        require(path.is_file() and len(rows) < 4096, "Maven file count/type")
        name = str(path.relative_to(root))
        require(all(part not in ("", ".", "..") for part in PurePosixPath(name).parts), "Maven path")
        row = file_record(path)
        total += row["bytes"]
        require(0 < row["bytes"] <= 512 * MIB and total <= 512 * MIB, "Maven output bound")
        rows[name] = row
    return rows


def maven_check(root, custom):
    files = inventory(root)
    aars = [name for name in files if name.endswith(".aar")]
    require(len(aars) == 1, "Exactly one whole AAR required")
    path = PurePosixPath(aars[0])
    pom, module = path.with_suffix(".pom"), path.with_suffix(".module")
    require(str(pom) in files and str(module) in files, "POM/module missing")
    data = (root / pom).read_bytes()
    require(len(data) < 2 * MIB and b"<!DOCTYPE" not in data.upper() and b"<!ENTITY" not in data.upper(), "POM bounds/entity")
    tree = ET.fromstring(data)
    for element in tree.iter():
        element.tag = element.tag.rsplit("}", 1)[-1]
    coordinate = {key: tree.findtext(key) for key in ("groupId", "artifactId", "version")}
    version = "161.0." + build_id() + ("-mouse-rgba1" if custom else "")
    require(coordinate["groupId"] == ("black.mouse.geckoview" if custom else "org.mozilla.geckoview")
            and coordinate["version"] == version and tree.findtext("packaging") == "aar", "Generated Maven identity differs")
    require(coordinate["artifactId"] == "geckoview-rgba" if custom else coordinate["artifactId"].startswith("geckoview-"), "Unexpected artifactId")
    require(str(path.parent) == coordinate["groupId"].replace(".", "/") + "/" + coordinate["artifactId"] + "/" + version,
            "Maven coordinate/path mismatch")
    raw = (root / module).read_bytes()
    require(len(raw) < 8 * MIB, "Module metadata bound")
    meta = json.loads(raw)
    require(meta["component"]["group"] == coordinate["groupId"] and meta["component"]["module"] == coordinate["artifactId"]
            and meta["component"]["version"] == version, "Module/POM identity mismatch")
    for variant in meta["variants"]:
        require("available-at" not in variant, "External variant redirect refused")
        for item in variant.get("files", []):
            require(item["name"] == item["url"] and "/" not in item["url"], "Nonlocal module file")
            leaf = root / path.parent / item["url"]
            require(leaf.is_file() and leaf.stat().st_size == item["size"], "Module referenced file missing")
            for algorithm in ("sha512", "sha256", "sha1", "md5"):
                if algorithm in item:
                    with leaf.open("rb") as stream:
                        require(hashlib.file_digest(stream, algorithm).hexdigest() == item[algorithm], "Module file checksum")
    return files, coordinate, str(path), str(pom), str(module)


def inspect_aar(path, wanted_abis, source, evidence):
    ref = reader()
    baseline = json.loads((RECIPE / "reference-public-baseline.json").read_text())
    with tempfile.TemporaryDirectory(prefix="mouse-production-inspect-", dir=evidence.parent) as directory:
        work = Path(directory)
        selected = {"classes.jar": (work / "classes.jar", 32 * MIB), "AndroidManifest.xml": (work / "manifest.xml", MIB),
                    "assets/omni.ja": (work / "omni.ja", 256 * MIB)}
        archive, present = ref.inspect_archive(path, work, selected)
        require(present == set(selected), "Whole AAR members missing")
        native = [row for row in archive["members"] if row["name"].startswith("jni/") and row["name"].endswith(".so")]
        require(sorted(set(PurePosixPath(row["name"]).parts[1] for row in native)) == sorted(wanted_abis), "Wrong native ABI set")
        with zipfile.ZipFile(path) as data:
            for arch in wanted_abis:
                actual = {PurePosixPath(row["name"]).name for row in native if PurePosixPath(row["name"]).parts[1] == arch}
                require(actual == set(baseline["nativeLibraryNames"][arch]), "Native library inventory differs from shipping reference")
            for row in native:
                arch = PurePosixPath(row["name"]).parts[1]
                with data.open(row["name"]) as stream:
                    head = stream.read(64)
                require(head[:6] == b"\x7fELF" + bytes((TARGETS[arch][1], 1))
                        and struct.unpack_from("<H", head, 18)[0] == TARGETS[arch][2], "Wrong native ELF class/machine")
        classes_inventory, _ = ref.inspect_archive(work / "classes.jar", work, {})
        require(any(r["name"] == "org/mozilla/geckoview/BuildConfig.class" for r in classes_inventory["members"]), "BuildConfig absent")
        java_rows = json.loads((evidence / "resolved-config.json").read_text())["rawAssignments"]["JAVA"]
        require(len(java_rows) == 1, "Configured Java missing")
        javap = str(Path(java_rows[0]).with_name("javap"))
        require(Path(javap).is_file(), "Configured javap missing")
        raw = ref.bounded_process([javap, "-J-Xmx64m", "-public", "-constants", "-classpath", str(work / "classes.jar"),
                                   "org.mozilla.geckoview.BuildConfig"], work)
        java = ref.java_constants(raw)
        omni_inventory, app, prefs = ref.inspect_omni(work / "omni.ja", work)
        for key, expected in baseline["buildConfig"].items():
            if expected["status"] != "literal":
                continue
            value = build_id() if key == "MOZ_APP_BUILDID" else expected["value"]
            require(java.get(key) == {"status": "literal", "value": value}, "Packaged Java constant differs: " + key)
        for key, expected in baseline["appConstants"].items():
            if expected["status"] != "literal":
                continue
            value = build_id() if key == "MOZ_BUILDID" else expected["value"]
            require(app["fields"].get(key, {}).get("status") == "literal" and app["fields"][key]["value"] == value,
                    "Packaged AppConstants differs: " + key)
        public = {"buildConfig": java, "appConstants": app, "preferenceDeclarations": prefs,
                  "referenceAarSha256": REFERENCE_SHA, "targetCodeExecuted": False,
                  "effectiveRuntimePolicyEstablished": False, "productionParityEstablished": False}
        write_json(evidence / "public-constants.json", public)
        write_json(evidence / "classes-inventory.json", classes_inventory)
        write_json(evidence / "omni-inventory.json", omni_inventory)
        return [{"name": row["name"], "bytes": row["bytes"], "sha256": row["sha256"]}
                for row in archive["members"] if not row["name"].endswith("/")], public


def native_member_map(rows):
    result = {}
    for row in rows:
        name = row["name"]
        if not name.startswith("jni/") or not name.endswith(".so"):
            continue
        parts = PurePosixPath(name).parts
        require(len(parts) == 3 and parts[1] in TARGETS and name not in result
                and type(row["bytes"]) is int and row["bytes"] > 0
                and re.fullmatch(r"[0-9a-f]{64}", row["sha256"]), "Invalid native member record")
        result[name] = {"bytes": row["bytes"], "sha256": row["sha256"]}
    require(result, "Native member records missing")
    return result


def copy_archive_member(archive_path, member, destination, maximum, allow_optimized=False):
    require(archive_path.is_file() and not archive_path.is_symlink(), "License input archive must be a regular file")
    ref = reader()
    with ref.readable_zip(archive_path, destination.parent, allow_optimized=allow_optimized) as (archive, rows, _):
        matches = [row for row in rows if row["name"] == member]
        require(len(matches) == 1 and 0 < matches[0]["bytes"] <= maximum,
                "Required bounded archive member missing: " + member)
        size = 0
        with archive.open(member) as source, destination.open("xb") as output:
            while chunk := source.read(MIB):
                ref.tick()
                size += len(chunk)
                require(size <= matches[0]["bytes"], "Archive member exceeds declared size")
                output.write(chunk)
        require(size == matches[0]["bytes"], "Archive member truncated")


def license_page_from_aar(aar, work_parent):
    with tempfile.TemporaryDirectory(prefix="mouse-license-page-", dir=work_parent) as temporary:
        work = Path(temporary)
        omni, page = work / "omni.ja", work / "license.html"
        copy_archive_member(aar, "assets/omni.ja", omni, 256 * MIB)
        copy_archive_member(omni, LICENSE_PAGE, page, MAX_LICENSE_BYTES, allow_optimized=True)
        raw = page.read_bytes()
        raw.decode("utf-8", "strict")
        return raw


def license_page_from_maven(archive, aar_member, work_parent):
    with tempfile.TemporaryDirectory(prefix="mouse-license-maven-", dir=work_parent) as temporary:
        work = Path(temporary)
        aar = work / "input.aar"
        copy_archive_member(archive, "geckoview/" + aar_member, aar, 512 * MIB)
        return license_page_from_aar(aar, work)


def license_record(raw):
    require(isinstance(raw, bytes) and 0 < len(raw) <= MAX_LICENSE_BYTES, "License page byte bounds")
    raw.decode("utf-8", "strict")
    return {"path": LICENSE_PAGE, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}


def verify_inputs(evidence):
    require(abi() == "fat", "Input merge is package-only")
    root, current, results, native_members = input_dir(), identity(), {}, {}
    common_license = None
    ref = reader()
    for arch, target in TARGETS.items():
        folder = root / arch
        require(folder.is_dir() and not folder.is_symlink()
                and sorted(p.name for p in folder.iterdir()) == ["abi-manifest.json", "target.maven.zip"], "Unexpected input artifact members")
        manifest, archive = folder / "abi-manifest.json", folder / "target.maven.zip"
        require(not manifest.is_symlink() and not archive.is_symlink() and manifest.stat().st_size <= 16 * MIB
                and archive.stat().st_size <= 512 * MIB, "ABI input bounds")
        prefix = "MOUSE_INPUT_" + target[4] + "_"
        expected_manifest, expected_archive = os.environ[prefix + "MANIFEST_SHA"], os.environ[prefix + "TARGET_SHA"]
        require(digest(manifest) == expected_manifest and digest(archive) == expected_archive, "Needs-output/input hash mismatch")
        record = json.loads(manifest.read_text())
        require(record["schema"] == "mouse-gecko161-production-abi/v1" and record["abi"] == arch
                and record["job"] == target[3] and record["compiled"] is True and record["stagePackageCompleted"] is True,
                "ABI compile/stage evidence missing")
        for key in ("recipeCommit", "runId", "attempt", "buildId", "upstreamCommit", "upstreamTree", "patchSha256", "sharedConfigSha256"):
            require(record[key] == current[key], "ABI identity differs: " + key)
        require(record["resolvedConfig"]["COMPILE_ENVIRONMENT"] is True
                and record["resolvedConfig"]["MOZ_ARTIFACT_BUILDS"] is False
                and record["resolvedConfig"]["PKG_STRIP"] is True, "Full native/stripped ABI required")
        require(record["targetMaven"] == file_record(archive), "ABI archive record differs")
        native = native_member_map(record["aarMembers"])
        require(all(PurePosixPath(name).parts[1] == arch for name in native)
                and not (set(native) & set(native_members)), "ABI input native ownership differs")
        native_members.update(native)
        for phase in ("configure", "dependency-preflight", "build", "stage-package", "publish"):
            require(record["phaseResults"][phase]["finished"] is True and record["phaseResults"][phase]["exitCode"] == 0,
                    "ABI phase missing")
        with ref.readable_zip(archive, folder) as (data, rows, _):
            expected = {"geckoview/" + name: value for name, value in record["maven"]["files"].items()}
            require({row["name"] for row in rows} == set(expected), "Whole Maven ZIP inventory differs")
            for row in rows:
                with data.open(row["name"]) as stream:
                    actual = hashlib.file_digest(stream, "sha256").hexdigest()
                require(row["bytes"] == expected[row["name"]]["bytes"] and actual == expected[row["name"]]["sha256"], "Maven input member differs")
        license_bytes = license_page_from_maven(archive, record["maven"]["aar"], evidence.parent)
        license_page = license_record(license_bytes)
        require(record.get("licensePage") == license_page, "ABI license page differs from original AAR")
        if common_license is None:
            common_license = license_bytes
        else:
            require(license_bytes == common_license, "Native ABI license pages differ")
        artifact_id, artifact_digest = os.environ[prefix + "ARTIFACT_ID"], os.environ[prefix + "ARTIFACT_DIGEST"]
        require(re.fullmatch(r"[1-9][0-9]*", artifact_id), "Native artifact ID missing")
        artifact_digest = artifact_digest.removeprefix("sha256:")
        require(re.fullmatch(r"[0-9a-f]{64}", artifact_digest), "Native artifact digest missing")
        destination = evidence / "abi-inputs" / arch / "abi-manifest.json"
        destination.parent.mkdir(parents=True, exist_ok=True)
        if destination.exists():
            require(destination.read_bytes() == manifest.read_bytes(), "ABI evidence replacement refused")
        else:
            shutil.copyfile(manifest, destination)
        aar = record["maven"]["aar"]
        results[arch] = {"artifactName": f"mouse-gecko161-rgba-abi-{arch}-{current['runId']}-{current['attempt']}",
                        "artifactId": int(artifact_id), "artifactDigest": "sha256:" + artifact_digest,
                        "manifest": file_record(manifest), "targetMaven": file_record(archive),
                        "aar": {"path": aar, **record["maven"]["files"][aar]},
                        "licensePage": license_page,
                        **{key: record[key] for key in ("recipeCommit", "runId", "attempt", "buildId", "compiled", "stagePackageCompleted")}}
    write_json(evidence / "verified-abi-inputs.json", results)
    require(common_license is not None, "Common native license page missing")
    return results, native_members, common_license


def verify(source, state, evidence):
    current = identity()
    assert_source(source, True)
    result_phases = phases(evidence, ("configure", "dependency-preflight", "build", "stage-package", "publish"))
    config = resolved(source, evidence)
    maven = object_dir(source) / "gradle/maven"
    if abi() == "fat":
        inputs, input_native, input_license = verify_inputs(evidence)
        component = maven / "black/mouse/geckoview/geckoview-rgba"
        require(component.is_dir() and not component.is_symlink(), "Generated custom component missing")
        inventory(component)
        destination = output_dir() / "maven/black/mouse/geckoview/geckoview-rgba"
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(component, destination, symlinks=True)
        maven = output_dir() / "maven"
    files, coordinate, aar, pom, module = maven_check(maven, abi() == "fat")
    members, public = inspect_aar(maven / aar, ABIS if abi() == "fat" else [abi()], source, evidence)
    license_bytes = license_page_from_aar(maven / aar, evidence.parent)
    license_page = license_record(license_bytes)
    write_json(evidence / "license-page.json", license_page)
    if abi() == "fat":
        final_native = native_member_map(members)
        require(final_native == input_native, "Final native bytes differ from source-built inputs; transform unproved")
        require(license_bytes == input_license, "Final license page differs from the complete native notices")
        write_json(evidence / "native-input-linkage.json", {"allNativeBytesMatch": True,
                  "nativeInputsPrestripped": True, "finalStageStripRequested": False,
                  "nativeMembers": final_native, "customNativeRewrites": False})
    write_json(evidence / "maven-verification.json", {"files": files, "coordinate": coordinate, "aar": aar, "aarMembers": members,
              "compiled": abi() != "fat", "productionParityVerified": False, "runtimeVerified": False, "fullAcceptance": False})
    if abi() != "fat":
        archive = output_dir() / "target.maven.zip"
        # Same full-Maven layout and non-SNAPSHOT selection as upstream
        # create_maven_archive; no MOZ_AUTOMATION side effects are needed.
        require(not any("-SNAPSHOT" in name for name in files), "Unexpected SNAPSHOT output")
        with zipfile.ZipFile(archive, "x", compression=zipfile.ZIP_STORED, allowZip64=False) as data:
            for name in files:
                data.write(maven / name, "geckoview/" + name)
        require(archive.stat().st_size <= 512 * MIB, "Native Maven archive bound")
        manifest = {"schema": "mouse-gecko161-production-abi/v1", **current, "abi": abi(),
                    "compiled": True, "stagePackageCompleted": True, "resolvedConfig": config,
                    "maven": {"aar": aar, "files": files}, "aarMembers": members,
                    "licensePage": license_page,
                    "phaseResults": result_phases, "targetMaven": file_record(archive), "publicConstants": public,
                    "fullAcceptance": False, "runtimeVerified": False}
        leaf = output_dir() / "abi-manifest.json"
        write_json(leaf, manifest)
        with open(os.environ["GITHUB_OUTPUT"], "a") as stream:
            stream.write("manifest_sha=" + digest(leaf) + "\ntarget_sha=" + digest(archive) + "\n")
    else:
        manifest = {"schema": "mouse-gecko161-production-producer/v1", **current,
                    "releaseCandidate": True, "diagnosticOnly": False, "fullAcceptance": False,
                    "productionParityVerified": False, "runtimeVerified": False, "signingPerformed": False,
                    "referenceAarSha256": REFERENCE_SHA, "nativeAbis": ABIS, "sourceBuildsComplete": True,
                    "maven": {**coordinate, "aar": "maven/" + aar, "pom": "maven/" + pom, "module": "maven/" + module,
                              "files": {"maven/" + name: row for name, row in files.items()}},
                    "abiInputs": inputs,
                    "licensePage": {**license_page, "allNativeInputsMatch": True, "finalMatchesNative": True},
                    "resolvedConfig": config, "aarMembers": members, "phaseResults": result_phases,
                    "publicConstants": {"path": "public-constants.json", **file_record(evidence / "public-constants.json")},
                    "packaging": {"nativeCompilation": False, "compileEnvironment": False, "artifactMode": True,
                                  "seedAbi": "armeabi-v7a", "explicitLocalArchives": True, "compatibilityCheck": True,
                                  "stagePackageCompleted": True, "upstreamStripRequested": True,
                                  "upstreamStripScope": "native-inputs", "nativeInputsPrestripped": True,
                                  "finalStageStripRequested": False, "finalNativeBytesMatchInputs": True,
                                  "customNativeRewrites": False}}
        write_json(output_dir() / "producer-manifest.json", manifest)
        shutil.copyfile(output_dir() / "producer-manifest.json", evidence / "producer-manifest.json")
        with open(os.environ["GITHUB_OUTPUT"], "a") as stream:
            stream.write("manifest_sha=" + digest(output_dir() / "producer-manifest.json") + "\n")


def collect(source, state, evidence):
    resources(evidence, "final")
    if source.exists():
        assert_source(source, True)
    obj = object_dir(source)
    if (obj / "config/autoconf.mk").exists():
        resolved(source, evidence)
    write_json(evidence / "collection.json", {"collectedAtUtc": utc(), "buildId": build_id(),
              "configurationFiles": {name: file_record(obj / name) for name in ("config/autoconf.mk", "config.status", "buildid.h") if (obj / name).is_file()},
              "runtimeVerified": False, "fullAcceptance": False, "rawConfigurationWithUnknownFieldsRetained": False})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("phase", choices=("preflight", "checkout", "bootstrap", "configure", "dependencies", "build", "stage", "publish", "verify", "collect"))
    args = parser.parse_args()
    source, state, evidence = paths()
    evidence.mkdir(exist_ok=True)
    identity()
    try:
        globals()[args.phase](source, state, evidence)
    except Exception as error:
        write_json(evidence / ("failure-" + args.phase + ".json"), {"observedAtUtc": utc(), "phase": args.phase,
                  "errorType": type(error).__name__, "message": str(error), "fullAcceptance": False})
        raise


if __name__ == "__main__":
    main()
