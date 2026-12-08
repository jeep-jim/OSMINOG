#!/usr/bin/env python3
"""Isolated full-source Gecko build proof; never an Android acceptance result."""

import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shlex
import shutil
import struct
import subprocess
import sys
import time
import zipfile


GECKO_COMMIT = "9c70d5d48c866afc2e581d6b7ff6de98a1371d99"
GECKO_TREE = "2fb72f4dc9e429ee2d51f5879021cf6555a60291"
PATCH_SHA = "104474c318a89fcab57f6bdb0eb5e23b96dfac8b168b2b33f9eb3cede318acc5"
ORIGINAL_SHA = "00aca29746d96c2bd0d2fd34d32f14dd6c231b78773935f168481d2dd246f072"
FIXED_SHA = "f8dbd4a2d212a67f6eea2aec52e5f499df2fcbbbec95f2ef9e3025a24e5cbcc2"
HEADER = "gfx/2d/HelpersSkia.h"
MIN_FREE = 30 * 1024**3
MIN_RAM = 12 * 1024**3
RECIPE = Path(__file__).resolve().parent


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


def owned_path(variable, expected_name):
    path = Path(os.environ[variable])
    temp = Path(os.environ["RUNNER_TEMP"]).resolve(strict=True)
    if not path.is_absolute() or path.name != expected_name or path.parent.resolve() != temp:
        raise RuntimeError(f"{variable} must be the expected direct child of RUNNER_TEMP")
    if path.is_symlink():
        raise RuntimeError(f"Refusing symlink for {variable}")
    return path


def paths():
    source = owned_path("MOUSE_GECKO_SOURCE", "mouse-gecko161-source")
    state = owned_path("MOZBUILD_STATE_PATH", "mouse-gecko161-state")
    evidence = owned_path("MOUSE_GECKO_EVIDENCE", "mouse-gecko161-evidence")
    evidence.mkdir(exist_ok=True)
    return source, state, evidence


def child_env():
    env = os.environ.copy()
    # Use the exact source's bootstrap locations, not a runner's unrelated SDK.
    for key in ("ANDROID_SDK_HOME", "ANDROID_NDK_HOME", "ANDROID_HOME", "ANDROID_SDK_ROOT",
                "MOZ_AUTOMATION", "MOZ_FETCHES_DIR", "MOZ_ARTIFACT_BUILDS"):
        env.pop(key, None)
    env["MOZCONFIG"] = str(RECIPE / "mozconfig")
    env["GIT_TERMINAL_PROMPT"] = "0"
    return env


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


def command(argv, cwd, evidence, label):
    started = time.monotonic()
    record = {"argv": argv, "cwd": str(cwd), "startedAtUtc": utc(), "finished": False}
    write_json(evidence / f"phase-{label}.json", record)
    print("Running " + shlex.join(argv), flush=True)
    with (evidence / f"{label}.log").open("wb") as log:
        process = subprocess.Popen(argv, cwd=cwd, env=child_env(), stdin=subprocess.DEVNULL,
                                   stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        for chunk in iter(lambda: process.stdout.read1(65536), b""):
            log.write(chunk)
            log.flush()
            sys.stdout.buffer.write(chunk)
            sys.stdout.buffer.flush()
        result = process.wait()
    record.update(finished=True, exitCode=result, finishedAtUtc=utc(),
                  elapsedSeconds=time.monotonic() - started)
    write_json(evidence / f"phase-{label}.json", record)
    if result:
        raise subprocess.CalledProcessError(result, argv)


def git(source, *args):
    return subprocess.check_output(["git", "-C", str(source), *args], env=child_env(),
                                   stdin=subprocess.DEVNULL).decode().strip()


def assert_source(source, patched):
    if git(source, "rev-parse", "HEAD") != GECKO_COMMIT:
        raise RuntimeError("Wrong Gecko commit")
    if git(source, "rev-parse", "HEAD^{tree}") != GECKO_TREE:
        raise RuntimeError("Wrong Gecko tree")
    if digest(source / HEADER) != (FIXED_SHA if patched else ORIGINAL_SHA):
        raise RuntimeError("Unexpected HelpersSkia.h bytes")
    expected = f"3\t0\t{HEADER}" if patched else ""
    if git(source, "diff", "--numstat", "HEAD") != expected:
        raise RuntimeError("Unexpected tracked source diff")


def preflight(source, state, evidence):
    if source.exists() or state.exists():
        raise RuntimeError("Fresh isolated source and bootstrap directories are required")
    state.mkdir()
    recipe_files = {p.name: file_record(p) for p in sorted(RECIPE.iterdir()) if p.is_file()}
    write_json(evidence / "identity.json", {
        "schema": "mouse-gecko161-source-build-proof/v1", "createdAtUtc": utc(),
        "recipeCommit": os.environ["GITHUB_SHA"], "runId": os.environ["GITHUB_RUN_ID"],
        "attempt": os.environ["GITHUB_RUN_ATTEMPT"], "job": os.environ["GITHUB_JOB"],
        "ref": os.environ["GITHUB_REF"], "upstreamCommit": GECKO_COMMIT,
        "upstreamTree": GECKO_TREE, "recipeFiles": recipe_files,
        "compiled": False, "runtimeVerified": False, "fullAcceptance": False,
        "scope": "whole x86_64 AAR diagnostic only; no app dependency/signing/publication"})
    resources(evidence, "initial", minimum=True)


def checkout(source, state, evidence):
    patch = RECIPE / "helpers-skia-rgba.patch"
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
        "patch": file_record(patch), "patchedHeader": file_record(source / HEADER),
        "diffNumstat": git(source, "diff", "--numstat", "HEAD"), "compiled": False})


def bootstrap(source, state, evidence):
    assert_source(source, True)
    resources(evidence, "before-bootstrap", minimum=True)
    command(["./mach", "--no-interactive", "bootstrap", "--application-choice",
             "mobile_android", "--no-agentic-tools"], source, evidence, "bootstrap")
    assert_source(source, True)
    resources(evidence, "after-bootstrap")


def build(source, state, evidence):
    assert_source(source, True)
    command(["./mach", "--no-interactive", "build", "-j2"], source, evidence, "build")
    assert_source(source, True)
    resources(evidence, "after-build")


def verify(source, state, evidence):
    assert_source(source, True)
    build_phase = json.loads((evidence / "phase-build.json").read_text())
    if not build_phase["finished"] or build_phase["exitCode"] != 0:
        raise RuntimeError("Full native build did not complete successfully")
    maven = source / "obj-mouse-gecko161-x86_64/gradle/maven"
    aars = list(maven.rglob("*.aar"))
    if len(aars) != 1 or not aars[0].is_file():
        raise RuntimeError(f"Expected one complete GeckoView AAR, found {len(aars)}")
    aar = aars[0]
    if not list(aar.parent.glob("*.pom")) or not list(aar.parent.glob("*.module")):
        raise RuntimeError("Maven POM/module dependency metadata missing")
    members = []
    with zipfile.ZipFile(aar) as archive:
        names = archive.namelist()
        if len(names) != len(set(names)):
            raise RuntimeError("Duplicate AAR members")
        for required in ("classes.jar", "AndroidManifest.xml", "assets/omni.ja", "jni/x86_64/libxul.so"):
            if required not in names:
                raise RuntimeError(f"Whole AAR missing {required}")
        native = [n for n in names if n.startswith("jni/") and n.endswith(".so")]
        if not native or any(PurePosixPath(n).parts[1] != "x86_64" for n in native):
            raise RuntimeError("Unexpected AAR native ABI set")
        for item in archive.infolist():
            name = PurePosixPath(item.filename)
            if name.is_absolute() or ".." in name.parts:
                raise RuntimeError("Unsafe AAR member name")
            if item.is_dir():
                continue
            sha = hashlib.sha256()
            with archive.open(item) as stream:
                first = stream.read(65536)
                sha.update(first)
                if item.filename in native:
                    if first[:6] != b"\x7fELF\x02\x01" or struct.unpack_from("<H", first, 18)[0] != 62:
                        raise RuntimeError("Native member is not little-endian x86_64 ELF")
                for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                    sha.update(chunk)
            members.append({"name": item.filename, "bytes": item.file_size, "sha256": sha.hexdigest()})
        # Original small inspection inputs, not a substituted runtime artifact.
        for name in ("AndroidManifest.xml", "classes.jar"):
            if archive.getinfo(name).file_size > 32 * 1024**2:
                raise RuntimeError("Unexpected inspection member size")
            target = evidence / "aar-inspection" / name
            target.parent.mkdir(exist_ok=True)
            target.write_bytes(archive.read(name))
    files = {str(p.relative_to(maven)): file_record(p) for p in sorted(maven.rglob("*")) if p.is_file()}
    metadata_dir = evidence / "maven-metadata"
    for p in maven.rglob("*"):
        if p.is_file() and p.suffix in (".pom", ".module", ".xml", ".sha1", ".sha256", ".md5"):
            dest = metadata_dir / p.relative_to(maven)
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(p, dest)
    write_json(evidence / "maven-verification.json", {
        "verifiedAtUtc": utc(), "upstreamCommit": GECKO_COMMIT, "patchSha256": PATCH_SHA,
        "aar": str(aar.relative_to(maven)), "files": files, "aarMembers": members,
        "compiled": True, "runtimeVerified": False, "fullAcceptance": False,
        "productionParityVerified": False, "originalMotionGatesRun": False})


def collect(source, state, evidence):
    resources(evidence, "final")
    metadata = evidence / "configuration"
    metadata.mkdir(exist_ok=True)
    shutil.copyfile(RECIPE / "mozconfig", metadata / "requested-mozconfig")
    obj = source / "obj-mouse-gecko161-x86_64"
    collected = {}
    candidates = [obj / n for n in (".mozconfig.json", "mozinfo.json", "config.status",
                                    "config.log", "config/autoconf.mk", "buildid.h",
                                    "dist/bin/platform.ini", "dist/bin/application.ini")]
    gradle_build = obj / "gradle/build/mobile/android/geckoview"
    if gradle_build.exists():
        candidates.extend(gradle_build.rglob("BuildConfig.java"))
        candidates.extend(gradle_build.rglob("AndroidManifest.xml"))
    for path in candidates:
        if path.is_file() and not path.is_symlink() and path.stat().st_size <= 16 * 1024**2:
            relative = path.relative_to(obj)
            dest = metadata / relative
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, dest)
            collected[str(relative)] = file_record(path)
    toolchains = []
    if state.exists():
        # SHA of observed installed compiler inputs; upstream SDK archives may be deleted by bootstrap.
        for path in state.rglob("*"):
            if path.is_symlink() or not path.is_file():
                continue
            if path.name in ("clang", "clang-22", "rustc", "cargo", "java", "javac",
                             "source.properties", "package.xml") or (
                    "mozboot" in path.parts and path.suffix in (".zip", ".gz", ".xz", ".zst")):
                toolchains.append({"path": str(path.relative_to(state)), **file_record(path)})
    write_json(evidence / "collection.json", {
        "collectedAtUtc": utc(), "configuration": collected, "observedToolchainFiles": toolchains,
        "archiveHashLimitation": "Bootstrap can delete SDK/NDK archives; absence is not pre-pinned byte integrity",
        "runtimeVerified": False, "fullAcceptance": False})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("phase", choices=("preflight", "checkout", "bootstrap", "build", "verify", "collect"))
    args = parser.parse_args()
    source, state, evidence = paths()
    try:
        globals()[args.phase](source, state, evidence)
    except Exception as error:
        write_json(evidence / f"failure-{args.phase}.json", {
            "observedAtUtc": utc(), "phase": args.phase, "errorType": type(error).__name__,
            "message": str(error), "fullAcceptance": False})
        raise


if __name__ == "__main__":
    main()
