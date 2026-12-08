#!/usr/bin/env python3
"""Bind a whole production Gecko candidate to the ordinary663/664 APKs and transferred bundle."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys


spec = importlib.util.spec_from_file_location(
    "mouse_gecko_production_intake", Path(__file__).with_name("receive-gecko-production.py"))
common = importlib.util.module_from_spec(spec)
spec.loader.exec_module(common)
need = common.require
MAX_APK = 512 * common.MIB
PROOF_NAMES = ("engine-663-debug.json", "engine-663-release.json", "engine-664-debug.json")
SIDECAR_NAMES = (*PROOF_NAMES, "gecko-producer-manifest.json", "gecko-intake-receipt.json")
APK_NAMES = ("app-debug.apk", "app-debug-androidTest.apk", "app-update-fixture.apk", "update-fixture.json")
BUNDLE_NAMES = set(APK_NAMES) | set(SIDECAR_NAMES)
BUNDLE_SCHEMA = "mouse-gecko161-production-apk-bundle/v1"
PROOF_SCHEMA = "mouse-gecko161-production-apk-engine/v1"
POLICY = "normal-agp-require-original-byte-equality"


def read_json(path, expected=None, maximum=common.MIB):
    need(path.is_absolute() and path == path.resolve(strict=True), "canonical-json-path")
    raw = common.read_small(path, maximum)
    digest = hashlib.sha256(raw).hexdigest()
    need(expected is None or common.sha(expected) and digest == expected, "json-sha256-mismatch")
    return common.parse_json(raw), digest, raw


def consumer_identity():
    need(os.environ.get("CI") == "true" and os.environ.get("GITHUB_ACTIONS") == "true"
         and os.environ.get("GITHUB_REPOSITORY") == common.REPOSITORY
         and os.environ.get("GITHUB_REF_NAME") == "mouse/android63-viewport", "owned-canonical-source-workflow")
    value = {"source": os.environ.get("GITHUB_SHA"), "runId": os.environ.get("GITHUB_RUN_ID"),
             "attempt": os.environ.get("GITHUB_RUN_ATTEMPT")}
    need(isinstance(value["source"], str) and re.fullmatch(r"[0-9a-f]{40}", value["source"])
         and all(isinstance(value[k], str) and re.fullmatch(r"[1-9][0-9]*", value[k])
                 for k in ("runId", "attempt")), "consumer-source-run-attempt")
    return value


def file_record(path, budget, maximum=MAX_APK):
    info = common.regular(path)
    need(path.is_absolute() and 0 < info.st_size < maximum, "bounded-whole-file-required")
    result = common.file_record(path, budget)
    need(0 < result["bytes"] < maximum, "whole-file-size-bound")
    return result


def intake_value(path, expected, budget):
    value, digest, _ = read_json(path, expected)
    need(value.get("schema") == common.INTAKE_SCHEMA and value.get("diagnosticOnly") is False
         and value.get("releaseCandidate") is True and value.get("fullAcceptance") is False
         and value.get("runtimeVerified") is False and value.get("productionParityVerified") is False
         and value.get("signingPerformed") is False and value.get("upstreamCommit") == common.UPSTREAM
         and value.get("patchSha256") == common.PATCH and value.get("abis") == list(common.ABIS)
         and value.get("nativePackagingPolicy") == POLICY, "production-intake-scope")
    need(isinstance(value.get("buildId"), str) and re.fullmatch(r"[0-9]{14}", value["buildId"])
         and value["buildId"] != "20261118180411", "new-production-buildid")
    expected_coordinate = {"group": "black.mouse.geckoview", "artifact": "geckoview-rgba",
                           "version": "161.0." + value["buildId"] + "-mouse-rgba1"}
    need(value.get("coordinate") == expected_coordinate, "production-intake-coordinate")
    producer = value.get("producer")
    need(isinstance(producer, dict) and producer.get("repository") == common.REPOSITORY
         and producer.get("workflowPath") == common.WORKFLOW
         and isinstance(producer.get("source"), str) and re.fullmatch(r"[0-9a-f]{40}", producer["source"])
         and all(common.integer(producer.get(k)) for k in ("runId", "attempt", "jobId")),
         "production-producer-identity")
    need(common.sha(value.get("manifestSha256")) and common.sha(value.get("receiptSha256")),
         "production-manifest-receipt-digests")
    maven = Path(value.get("mavenRoot", ""))
    need(maven.is_absolute() and maven == maven.resolve(strict=True) and maven.is_dir(), "production-maven-root")
    aar = value.get("aar")
    need(isinstance(aar, dict) and common.relative(aar.get("path")) and common.record_valid(aar, common.MAX_ARCHIVE, True)
         and isinstance(aar.get("nativeMembers"), dict), "whole-aar-intake-record")
    aar_path = maven / aar["path"]
    need(file_record(aar_path, budget, common.MAX_ARCHIVE) == {k: aar[k] for k in ("bytes", "sha256")},
         "whole-aar-bytes-changed")
    manifest = Path(value.get("manifestPath", ""))
    parsed, _, _ = read_json(manifest, value["manifestSha256"], 8 * common.MIB)
    need(parsed.get("schema") == common.MANIFEST_SCHEMA and parsed.get("buildId") == value["buildId"],
         "producer-manifest-intake-binding")
    return value, digest, aar_path


def native_members(path, prefix, budget):
    native = {}
    with common.open_zip(path, 50000) as archive:
        entries, _ = common.zip_members(archive, 50000, 4 * common.GIB, 2 * common.GIB)
        for name, entry in entries.items():
            if not name.startswith(prefix + "/"):
                continue
            need(name.endswith(".so"), "unexpected-native-directory-member")
            digest = hashlib.sha256(); count = 0; first = b""
            with archive.open(entry) as stream:
                while chunk := stream.read(common.CHUNK):
                    budget.check(); count += len(chunk)
                    need(count <= entry.file_size, "native-member-overrun")
                    if not first: first = chunk[:64]
                    digest.update(chunk)
            need(count == entry.file_size and count > 0, "native-member-size")
            common.native_identity(name, first)
            native[name] = {"bytes": count, "sha256": digest.hexdigest()}
    need({name.split("/")[1] for name in native} == set(common.ABIS)
         and all(prefix + "/" + abi + "/libxul.so" in native for abi in common.ABIS),
         "three-gecko-abis-required-in-every-apk")
    return native


def check_native_equality(aar_members, apk_members):
    need(aar_members and all(apk_members.get("lib/" + name[len("jni/"):]) == record
                            for name, record in aar_members.items()),
         "aar-apk-native-byte-mismatch-no-unrecorded-strip-transform-permitted")


def check_resolution(value, intake, intake_sha, consumer, code):
    configurations = {"debugRuntimeClasspath"} if code == 664 else {"debugRuntimeClasspath", "releaseRuntimeClasspath"}
    need(value.get("schema") == "mouse-gecko161-production-resolution/v1"
         and value.get("releaseCandidate") is True and value.get("fullAcceptance") is False
         and value.get("runtimeVerified") is False and value.get("productionParityVerified") is False
         and value.get("signingPerformed") is False and value.get("consumer") == consumer
         and value.get("producer") == intake["producer"]
         and value.get("intakeSha256") == intake_sha and value.get("manifestSha256") == intake["manifestSha256"]
         and value.get("coordinate") == intake["coordinate"] and value.get("expectedBuildId") == intake["buildId"]
         and value.get("abiFilters") == list(common.ABIS) and value.get("keepDebugSymbols") == []
         and value.get("nativePackagingPolicy") == POLICY and type(value.get("appVersionCode")) is int
         and value["appVersionCode"] == code and isinstance(value.get("configurations"), dict)
         and set(value["configurations"]) == configurations, "production-resolution-binding")
    expected = {k: intake["aar"][k] for k in ("path", "bytes", "sha256")}
    need(value.get("aar") == expected, "resolved-whole-aar-mismatch")
    for row in value["configurations"].values():
        need(isinstance(row, dict) and row.get("bytes") == expected["bytes"]
             and row.get("sha256") == expected["sha256"], "resolved-classpath-aar-mismatch")


def package_identity(apk, sdk, variant, code, budget):
    tool = sdk / "build-tools/36.0.0/aapt2"
    result = subprocess.run([str(tool), "dump", "badging", str(apk)], stdin=subprocess.DEVNULL,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            timeout=budget.timeout(60), check=False)
    need(result.returncode == 0 and 0 < len(result.stdout) <= 2 * common.MIB, "apk-badging-failed")
    text = result.stdout.decode("utf-8")
    lines = [line.strip() for line in text.splitlines() if line.startswith("package:")]
    expected_name = "black.mouse.home" + (".debug" if variant == "debug" else "")
    version = "6.0." + str(code - 600)
    pattern = r"package:\s+name='" + re.escape(expected_name) + r"'\s+versionCode='" + str(code)
    pattern += r"'\s+versionName='" + re.escape(version) + r"'(?:\s|$)"
    need(len(lines) == 1 and re.match(pattern, lines[0])
         and ("application-debuggable" in text) == (variant == "debug"), "actual-apk-variant-version")
    return {"applicationId": expected_name, "versionCode": code, "version": version,
            "variant": variant, "badgingSha256": hashlib.sha256(result.stdout).hexdigest()}


def verify_apk(args):
    budget = common.Budget(600); budget.phase("production-apk-binding", 600)
    consumer = consumer_identity()
    need((args.code, args.variant) in ((663, "debug"), (663, "release"), (664, "debug")),
         "expected-baseline-or-update-variant")
    intake, intake_sha, aar_path = intake_value(args.intake, args.intake_sha256, budget)
    resolution, resolution_sha, _ = read_json(args.resolution)
    check_resolution(resolution, intake, intake_sha, consumer, args.code)
    apk_record = file_record(args.apk, budget)
    aar_native = native_members(aar_path, "jni", budget)
    need(aar_native == intake["aar"]["nativeMembers"], "aar-native-inventory-changed")
    apk_native = native_members(args.apk, "lib", budget)
    check_native_equality(aar_native, apk_native)
    identity = package_identity(args.apk, args.sdk, args.variant, args.code, budget)
    need(file_record(args.apk, budget) == apk_record, "apk-changed-during-engine-verification")
    value = {"schema": PROOF_SCHEMA, "releaseCandidate": True, "fullAcceptance": False,
             "runtimeVerified": False, "productionParityVerified": False, "signingPerformed": False,
             "consumer": consumer, "producer": intake["producer"], "intakeSha256": intake_sha,
             "manifestSha256": intake["manifestSha256"], "coordinate": intake["coordinate"],
             "buildId": intake["buildId"], "abis": list(common.ABIS), "nativePackagingPolicy": POLICY,
             "identity": identity, "apk": apk_record, "aar": {k: intake["aar"][k] for k in ("path", "bytes", "sha256")},
             "aarNativeMembers": aar_native, "apkNativeMembers": apk_native,
             "everyGeckoNativeMemberByteEqual": True, "nativeTransformAccepted": False,
             "resolutionSha256": resolution_sha, "resolution": resolution,
             "limits": ["Packaged files only; no loaded-memory or active-renderer proof.",
                        "Additional APK native libraries are bound to this APK but are not labelled Gecko."]}
    common.write_new(args.output, common.json_bytes(value))
    print(json.dumps({"status": "production_apk_engine_bound", "versionCode": args.code,
                      "variant": args.variant, "apkSha256": apk_record["sha256"], "fullAcceptance": False}))


def validate_proofs(directory, consumer, expected_intake=None):
    proofs = {}
    for name, code, variant in (("engine-663-debug.json", 663, "debug"),
                                 ("engine-663-release.json", 663, "release"),
                                 ("engine-664-debug.json", 664, "debug")):
        value, _, _ = read_json(directory / name, maximum=8 * common.MIB)
        need(value.get("schema") == PROOF_SCHEMA and value.get("consumer") == consumer
             and value.get("releaseCandidate") is True and value.get("fullAcceptance") is False
             and value.get("runtimeVerified") is False and value.get("productionParityVerified") is False
             and value.get("signingPerformed") is False and value.get("abis") == list(common.ABIS)
             and value.get("everyGeckoNativeMemberByteEqual") is True
             and value.get("nativeTransformAccepted") is False and value.get("nativePackagingPolicy") == POLICY
             and value.get("identity", {}).get("versionCode") == code
             and value.get("identity", {}).get("variant") == variant, "production-apk-proof-scope")
        if expected_intake:
            need(value.get("intakeSha256") == expected_intake, "production-proof-intake")
        proofs[name] = value
    first = proofs[PROOF_NAMES[0]]
    for value in proofs.values():
        for field in ("producer", "intakeSha256", "manifestSha256", "coordinate", "buildId", "aar", "aarNativeMembers"):
            need(value.get(field) == first.get(field), "baseline-release-update-engine-differs")
        need(isinstance(value.get("aarNativeMembers"), dict) and isinstance(value.get("apkNativeMembers"), dict),
             "engine-native-members-required")
        check_native_equality(value["aarNativeMembers"], value["apkNativeMembers"])
    return proofs


def create_bundle(args):
    budget = common.Budget(600); budget.phase("production-bundle", 600)
    consumer = consumer_identity()
    intake, intake_sha, _ = intake_value(args.intake, args.intake_sha256, budget)
    directory = args.directory
    need(directory.is_absolute() and directory.is_dir() and not directory.is_symlink(), "owned-bundle-directory")
    proofs = validate_proofs(directory, consumer, intake_sha)
    manifest_raw = common.read_small(Path(intake["manifestPath"]), 8 * common.MIB)
    need(hashlib.sha256(manifest_raw).hexdigest() == intake["manifestSha256"], "producer-manifest-copy-binding")
    intake_receipt = common.read_small(args.intake.parent / "receipt.json", 8 * common.MIB)
    need(hashlib.sha256(intake_receipt).hexdigest() == intake["receiptSha256"], "intake-receipt-copy-binding")
    common.write_new(directory / "gecko-producer-manifest.json", manifest_raw)
    common.write_new(directory / "gecko-intake-receipt.json", intake_receipt)
    need({p.name for p in directory.iterdir()} == BUNDLE_NAMES, "exact-production-apk-bundle-files")
    records = {name: file_record(directory / name, budget, MAX_APK if name.endswith(".apk") else 8 * common.MIB)
               for name in sorted(BUNDLE_NAMES)}
    need(records["app-debug.apk"] == proofs["engine-663-debug.json"]["apk"]
         and records["app-update-fixture.apk"] == proofs["engine-664-debug.json"]["apk"], "bundle-apk-engine-proof")
    fixture, _, _ = read_json(directory / "update-fixture.json")
    need(fixture.get("schema") == "mouse-home-update-fixture/v1" and fixture.get("source") == consumer["source"]
         and fixture.get("fixture") is True and fixture.get("publicRelease") is False
         and fixture.get("baseline", {}).get("sha256") == records["app-debug.apk"]["sha256"]
         and fixture.get("candidate", {}).get("sha256") == records["app-update-fixture.apk"]["sha256"],
         "original-updater-fixture-binding")
    release, _, _ = read_json(args.unsigned_root / "build.json")
    release_apk = args.unsigned_root / "Mouse-Home-6.0.63-Android-unsigned.apk"
    actual_release = file_record(release_apk, budget)
    need(release.get("schema") == "mouse-home-android-build/v1" and release.get("source") == consumer["source"]
         and release.get("run") == int(consumer["runId"]) and release.get("attempt") == int(consumer["attempt"])
         and release.get("unsigned") is True and set(release.get("abis", [])) == set(common.ABIS)
         and release.get("size") == actual_release["bytes"] and release.get("sha256") == actual_release["sha256"]
         and actual_release == proofs["engine-663-release.json"]["apk"], "original-release-package-engine-binding")
    need({p.name for p in args.unsigned_root.iterdir()} ==
         {"Mouse-Home-6.0.63-Android-unsigned.apk", "build.json", "badging.txt", "manifest.txt", "SHA256SUMS.txt"},
         "unsigned-five-file-contract")
    value = {"schema": BUNDLE_SCHEMA, "consumer": consumer, "producer": intake["producer"],
             "releaseCandidate": True, "fullAcceptance": False, "runtimeVerified": False,
             "productionParityVerified": False, "signingPerformed": False,
             "intakeSha256": intake_sha, "manifestSha256": intake["manifestSha256"],
             "coordinate": intake["coordinate"], "buildId": intake["buildId"], "abis": list(common.ABIS),
             "nativePackagingPolicy": POLICY, "unsignedApk": actual_release, "files": records}
    raw = common.json_bytes(value)
    common.write_new(directory / "gecko-production-bundle.json", raw)
    print(json.dumps({"status": "production_bundle_bound", "sha256": hashlib.sha256(raw).hexdigest(),
                      "fullAcceptance": False, "runtimeVerified": False}))


def verify_bundle(args):
    budget = common.Budget(180); budget.phase("transferred-production-bundle", 180)
    consumer = consumer_identity()
    report = {"schema": "mouse-gecko161-production-bundle-readback/v1", "consumer": consumer,
              "releaseCandidate": True, "fullAcceptance": False, "runtimeVerified": False,
              "verified": False, "beforeAvdSetup": True, "expectedBundleSha256": args.sha256,
              "filesChecked": []}
    try:
        directory = args.directory
        need(directory.is_absolute() and directory.is_dir() and not directory.is_symlink(), "bundle-directory")
        value, _, raw = read_json(directory / "gecko-production-bundle.json", args.sha256, 8 * common.MIB)
        need(value.get("schema") == BUNDLE_SCHEMA and value.get("consumer") == consumer
             and value.get("releaseCandidate") is True and value.get("fullAcceptance") is False
             and value.get("runtimeVerified") is False and value.get("productionParityVerified") is False
             and value.get("signingPerformed") is False and value.get("abis") == list(common.ABIS)
             and value.get("nativePackagingPolicy") == POLICY, "transferred-production-bundle-scope")
        files = common.exact_inventory(value.get("files"), 32)
        need(set(files) == BUNDLE_NAMES
             and {p.name for p in directory.iterdir()} == BUNDLE_NAMES | {"gecko-production-bundle.json"},
             "transferred-production-file-inventory")
        for name in sorted(files):
            actual = file_record(directory / name, budget, MAX_APK if name.endswith(".apk") else 8 * common.MIB)
            report["filesChecked"].append({"file": name, **actual})
            need(actual == files[name], "transferred-production-file-size-sha-mismatch")
        proofs = validate_proofs(directory, consumer, value["intakeSha256"])
        first = proofs["engine-663-debug.json"]
        need(first["apk"] == files["app-debug.apk"] and
             proofs["engine-664-debug.json"]["apk"] == files["app-update-fixture.apk"]
             and proofs["engine-663-release.json"]["apk"] == value["unsignedApk"], "transferred-apk-proof-binding")
        for key in ("producer", "intakeSha256", "manifestSha256", "coordinate", "buildId", "abis"):
            need(first[key] == value[key], "transferred-engine-identity")
        need(files["gecko-producer-manifest.json"]["sha256"] == value["manifestSha256"],
             "transferred-original-producer-manifest")
        args.output.mkdir(parents=True, exist_ok=True)
        for name in (*SIDECAR_NAMES, "gecko-production-bundle.json"):
            common.write_new(args.output / name, common.read_small(directory / name, 8 * common.MIB))
        report["verified"] = True
        report["actualBundleSha256"] = hashlib.sha256(raw).hexdigest()
        report["unsignedApk"] = value["unsignedApk"]
    finally:
        common.write_new(args.output / "bundle-readback.json", common.json_bytes(report))
    print(json.dumps({"status": "production_bundle_readback_verified", "fullAcceptance": False,
                      "runtimeVerified": False, "filesChecked": len(report["filesChecked"])}))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="operation", required=True)
    first = sub.add_parser("verify-apk")
    first.add_argument("--intake", type=Path, required=True); first.add_argument("--intake-sha256", required=True)
    first.add_argument("--resolution", type=Path, required=True); first.add_argument("--apk", type=Path, required=True)
    first.add_argument("--sdk", type=Path, required=True); first.add_argument("--variant", choices=("debug", "release"), required=True)
    first.add_argument("--code", type=int, choices=(663, 664), required=True); first.add_argument("--output", type=Path, required=True)
    second = sub.add_parser("bundle")
    second.add_argument("--intake", type=Path, required=True); second.add_argument("--intake-sha256", required=True)
    second.add_argument("--directory", type=Path, required=True); second.add_argument("--unsigned-root", type=Path, required=True)
    third = sub.add_parser("verify-bundle")
    third.add_argument("--directory", type=Path, required=True); third.add_argument("--sha256", required=True)
    third.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    {"verify-apk": verify_apk, "bundle": create_bundle, "verify-bundle": verify_bundle}[args.operation](args)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        reason = str(error) if isinstance(error, common.Refusal) else "operation-failed"
        print(json.dumps({"status": "refused", "reason": reason, "fullAcceptance": False}), file=sys.stderr)
        sys.exit(2)
