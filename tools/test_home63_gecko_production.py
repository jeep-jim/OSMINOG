"""Small offline corruption tests; synthetic inputs never establish engine acceptance."""
import copy
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import struct
import tempfile
import types
import unittest
from unittest import mock
import warnings
import zipfile


def module(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    value = importlib.util.module_from_spec(spec); spec.loader.exec_module(value); return value


receiver = module("production_receiver_test", "receive-gecko-production.py")
binding = module("production_binding_test", "home63-gecko-production.py")


def record(raw):
    return {"bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}


def filled_pin():
    return {"schema": "mouse-gecko161-production-pin/v1", "releaseCandidate": True, "fullAcceptance": False,
            "producer": {"repository": receiver.REPOSITORY, "source": "a" * 40, "runId": 123, "attempt": 1,
                         "jobId": 234, "workflowPath": receiver.WORKFLOW,
                         "branch": "mouse/android63-gecko-production", "jobName": "package"},
            "buildId": "20261208120000", "upstreamCommit": receiver.UPSTREAM, "upstreamTree": receiver.UPSTREAM_TREE,
            "patchSha256": receiver.PATCH, "manifest": {"bytes": 12, "sha256": "b" * 64},
            "artifacts": {role: {"id": index, "name": prefix + "123-1", "sizeInBytes": 100,
                                 "digest": "sha256:" + str(index) * 64}
                          for role, index, prefix in (("package", 3, "mouse-gecko161-rgba-production-"),
                                                       ("evidence", 4, "mouse-gecko161-rgba-production-evidence-"))}}


def elf(abi):
    cls, machine = {"armeabi-v7a": (1, 40), "arm64-v8a": (2, 183), "x86_64": (2, 62)}[abi]
    raw = bytearray(64); raw[:6] = b"\x7fELF" + bytes((cls, 1))
    struct.pack_into("<H", raw, 18, machine); return bytes(raw)


def zip_bytes(files):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, raw in files.items(): archive.writestr(name, raw)
    return out.getvalue()


def license_record(raw, final=False):
    value = {"path": receiver.LICENSE_PAGE, **record(raw)}
    if final:
        value.update(allNativeInputsMatch=True, finalMatchesNative=True)
    return value


def optimized_zip(raw):
    """Synthetic fixture with Mozilla's duplicated directory/EOCD layout."""
    end_at = raw.rfind(b"PK\x05\x06")
    end = list(struct.unpack_from("<4s4H2LH", raw, end_at))
    central = bytearray(raw[end[6]:end_at])
    local = raw[:end[6]]
    lower = 4 + len(central) + 22
    cursor = 0
    for _ in range(end[4]):
        offset = struct.unpack_from("<L", central, cursor + 42)[0]
        struct.pack_into("<L", central, cursor + 42, lower + offset)
        sizes = struct.unpack_from("<3H", central, cursor + 28)
        cursor += 46 + sum(sizes)
    assert cursor == len(central)
    end[6] = 4
    encoded = struct.pack("<4s4H2LH", *end)
    return struct.pack("<L", lower + len(local)) + central + encoded + local + encoded


class ProductionContractTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()

    def tearDown(self):
        self.temp.cleanup()

    def save_json(self, name, value):
        path = self.root / name; raw = receiver.json_bytes(value); path.write_bytes(raw)
        return path, hashlib.sha256(raw).hexdigest()

    def test_blocked_pin_refuses_before_network_or_output(self):
        value = filled_pin(); value["producer"]["runId"] = None
        path, digest = self.save_json("blocked.json", value)
        output = self.root / "must-not-exist"
        with mock.patch.object(receiver, "GitHub", side_effect=AssertionError("network must not start")), \
             mock.patch("sys.argv", ["receiver", "--pin", str(path), "--pin-sha256", digest,
                                    "--output-root", str(output)]):
            with self.assertRaisesRegex(receiver.Refusal, "production-pin-incomplete"):
                receiver.main()
        self.assertFalse(output.exists())

    def test_complete_pin_requires_exact_producer_artifact_names_and_hashes(self):
        value = filled_pin(); path, digest = self.save_json("pin.json", value)
        self.assertEqual(receiver.pin_input(path, digest)[0], value)
        for change in ("artifact_name", "old_buildid", "duplicate_artifact", "different_patch"):
            bad = copy.deepcopy(value)
            if change == "artifact_name": bad["artifacts"]["package"]["name"] += "-other"
            elif change == "old_buildid": bad["buildId"] = "20261118180411"
            elif change == "duplicate_artifact": bad["artifacts"]["evidence"]["id"] = 3
            else: bad["patchSha256"] = "0" * 64
            path, digest = self.save_json(change + ".json", bad)
            with self.subTest(change=change), self.assertRaises(receiver.Refusal):
                receiver.pin_input(path, digest)

    def test_exact_successful_job_attempt_and_artifact_time_are_required(self):
        p = filled_pin()["producer"]
        job = {"id": p["jobId"], "run_id": p["runId"], "run_attempt": 1, "head_sha": p["source"],
               "name": "package", "status": "completed", "conclusion": "success",
               "started_at": "2026-12-08T12:00:00Z", "completed_at": "2026-12-08T12:10:00Z"}
        receiver.validate_job(job, p, "package")
        a = filled_pin()["artifacts"]["package"]
        actual = {**a, "size_in_bytes": a["sizeInBytes"], "expired": False,
                  "workflow_run": {"id": p["runId"], "head_sha": p["source"]},
                  "created_at": "2026-12-08T12:08:00Z", "updated_at": "2026-12-08T12:09:00Z"}
        receiver.validate_artifact(actual, a, p, job)
        with self.assertRaises(receiver.Refusal):
            receiver.validate_job({**job, "run_attempt": 2}, p, "package")
        with self.assertRaises(receiver.Refusal):
            receiver.validate_artifact({**actual, "created_at": "2026-12-08T11:00:00Z"}, a, p, job)

    def test_three_elf_abi_headers_are_required_and_native_byte_changes_refused(self):
        files = {"lib/" + abi + "/libxul.so": elf(abi) for abi in receiver.ABIS}
        apk = self.root / "synthetic.apk"; apk.write_bytes(zip_bytes(files))
        native = binding.native_members(apk, "lib", binding.common.Budget(20))
        aar_native = {"jni/" + name[len("lib/"):]: value for name, value in native.items()}
        binding.check_native_equality(aar_native, native)
        changed = copy.deepcopy(native); changed["lib/arm64-v8a/libxul.so"]["sha256"] = "0" * 64
        with self.assertRaisesRegex(binding.common.Refusal, "no-unrecorded-strip"):
            binding.check_native_equality(aar_native, changed)
        del files["lib/armeabi-v7a/libxul.so"]; apk.write_bytes(zip_bytes(files))
        with self.assertRaisesRegex(binding.common.Refusal, "three-gecko-abis"):
            binding.native_members(apk, "lib", binding.common.Budget(20))
        files["lib/armeabi-v7a/libxul.so"] = elf("x86_64"); apk.write_bytes(zip_bytes(files))
        with self.assertRaisesRegex(binding.common.Refusal, "native-elf-abi"):
            binding.native_members(apk, "lib", binding.common.Budget(20))

    def test_normalized_production_flags_refuse_debug_and_truthy_strings(self):
        value = {"COMPILE_ENVIRONMENT": True, "MOZ_ARTIFACT_BUILDS": False, "PKG_STRIP": True,
                 "MOZILLA_OFFICIAL": True, "MOZ_OFFICIAL_BRANDING": True, "MOZ_REQUIRE_SIGNING": False,
                 "MOZ_CRASHREPORTER": True, "MOZ_DEBUG": False, "MOZ_ANDROID_DEBUGGABLE": False,
                 "MOZ_UPDATE_CHANNEL": "release", "MOZ_ANDROID_MIN_SDK_VERSION": 26,
                 "MOZ_ANDROID_CONTENT_SERVICE_COUNT": 40, "MOZ_ANDROID_FAT_AAR_ARCHITECTURES": []}
        receiver.resolved_configuration(value, True)
        fat = {**value, "COMPILE_ENVIRONMENT": False, "MOZ_ARTIFACT_BUILDS": True, "PKG_STRIP": False,
               "MOZ_ANDROID_FAT_AAR_ARCHITECTURES": list(receiver.ABIS)}
        receiver.resolved_configuration(fat, False)
        with self.assertRaises(receiver.Refusal):
            receiver.resolved_configuration({**fat, "PKG_STRIP": True}, False)
        for key, wrong in (("MOZ_DEBUG", True), ("MOZILLA_OFFICIAL", "1"), ("COMPILE_ENVIRONMENT", False)):
            with self.subTest(key=key), self.assertRaises(receiver.Refusal):
                receiver.resolved_configuration({**value, key: wrong}, True)

    def test_only_public_whitelist_survives_javap_and_temp_is_cleaned(self):
        jar = zip_bytes({"org/mozilla/geckoview/BuildConfig.class": b"\xca\xfe\xba\xbe" + b"\0" * 16})
        license_html = b"<html>synthetic common native notices</html>"
        files = {"classes.jar": jar, "AndroidManifest.xml": b"<manifest/>",
                 "assets/omni.ja": optimized_zip(zip_bytes({receiver.LICENSE_PAGE: license_html}))}
        files.update({"jni/" + abi + "/libxul.so": elf(abi) for abi in receiver.ABIS})
        aar = self.root / "candidate.aar"; aar.write_bytes(zip_bytes(files))
        manifest = {"buildId": "20261208120000", "maven": {"aar": aar.name},
                    "licensePage": license_record(license_html, final=True),
                    "aarMembers": [{"name": name, **record(raw)} for name, raw in files.items()]}
        constants = {"MOZ_APP_BUILDID": manifest["buildId"], "MOZILLA_VERSION": "161.0",
                     "MOZ_APP_VERSION": "161.0", "GRE_MILESTONE": "161.0", "MIN_SDK_VERSION": 26,
                     "MOZ_ANDROID_CONTENT_SERVICE_COUNT": 40, "MOZILLA_OFFICIAL": True,
                     "MOZ_UPDATE_CHANNEL": "release", "DEBUG_BUILD": False, "NIGHTLY_BUILD": False,
                     "RELEASE_OR_BETA": True, "MOZ_CRASHREPORTER": True, "MOZ_CODE_COVERAGE": False}
        decoded = "\n".join("public static final " + ("boolean" if type(value) is bool else
                           "int" if type(value) is int else "java.lang.String") + " " + name + " = " +
                           json.dumps(value) + ";" for name, value in constants.items())
        decoded += '\npublic static final java.lang.String UNREVIEWED = "MARKER_DO_NOT_RETAIN";\n'
        def fake_run(argv, **kwargs):
            if argv[-1] == "-version":
                return types.SimpleNamespace(returncode=0, stdout=b"17.0.1\n")
            kwargs["stdout"].write(decoded.encode()); return types.SimpleNamespace(returncode=0)
        inspection = self.root / "inspection"
        with mock.patch.object(receiver.shutil, "which", return_value="/synthetic/javap"), \
             mock.patch.object(receiver.subprocess, "run", side_effect=fake_run):
            result = receiver.verify_whole_aar(self.root, manifest, inspection, receiver.Budget(30))
        self.assertEqual(result["buildConfig"], constants)
        self.assertIs(result["rawDecodedOutputRetained"], False)
        self.assertEqual({key: result["licensePage"][key] for key in ("path", "bytes", "sha256")},
                         license_record(license_html))
        self.assertIs(result["licensePage"]["actualHtmlReadAndCrcVerified"], True)
        self.assertFalse(list(inspection.rglob("*.javap.txt")))
        self.assertFalse(list(inspection.glob("public-constants-*")))
        self.assertFalse(list(inspection.glob("license-page-*")))
        self.assertNotIn("MARKER_DO_NOT_RETAIN", (inspection / "BuildConfig.public-constants.json").read_text())

    def test_common_license_records_refuse_missing_input_drift_and_truthy_flags(self):
        original = license_record(b"synthetic common native notices")
        final = license_record(b"synthetic common native notices", final=True)
        for abi in receiver.ABIS:
            receiver.check_abi_license_binding(final, dict(original), dict(original))
            for key, value in (("path", "chrome/other.html"), ("bytes", original["bytes"] + 1),
                               ("sha256", "0" * 64)):
                for position in ("linked", "original"):
                    linked, source = dict(original), dict(original)
                    (linked if position == "linked" else source)[key] = value
                    with self.subTest(abi=abi, field=key, position=position), self.assertRaises(receiver.Refusal):
                        receiver.check_abi_license_binding(final, linked, source)
        for linked, source in ((None, original), (original, None),
                               ({**original, "unexpected": True}, original)):
            with self.assertRaises(receiver.Refusal):
                receiver.check_abi_license_binding(final, linked, source)
        for key in ("allNativeInputsMatch", "finalMatchesNative"):
            for value in (None, False, "true", 1):
                with self.subTest(key=key, value=value), self.assertRaises(receiver.Refusal):
                    receiver.check_abi_license_binding({**final, key: value}, original, original)

    def test_actual_license_bytes_read_from_standard_and_optimized_omni(self):
        raw = b"<html>synthetic libyuv and ONNX notices</html>"
        source = zip_bytes({receiver.LICENSE_PAGE: raw, "chrome/unrelated.txt": b"retained"})
        for name, data in (("standard", source), ("optimized", optimized_zip(source))):
            path = self.root / (name + ".ja"); path.write_bytes(data)
            result = receiver.verify_license_page(path, license_record(raw, True), self.root, receiver.Budget(20))
            self.assertEqual(result["sha256"], hashlib.sha256(raw).hexdigest())
            self.assertIs(result["actualHtmlReadAndCrcVerified"], True)
        self.assertFalse(list(self.root.glob("license-omni-view-*")))

    def test_missing_changed_duplicate_and_unsafe_license_archives_refused(self):
        raw = b"synthetic complete notices"
        out = io.BytesIO()
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            with zipfile.ZipFile(out, "w", zipfile.ZIP_STORED) as archive:
                archive.writestr(receiver.LICENSE_PAGE, raw)
                archive.writestr(receiver.LICENSE_PAGE, raw)
        cases = {
            "missing": zip_bytes({"chrome/other.html": raw}),
            "changed": zip_bytes({receiver.LICENSE_PAGE: raw + b" altered"}),
            "duplicate": out.getvalue(),
            "unsafe": zip_bytes({receiver.LICENSE_PAGE: raw, "../escape": b"no"}),
            "oversize": zip_bytes({receiver.LICENSE_PAGE: b"x" * (receiver.MAX_LICENSE_PAGE + 1)}),
        }
        for name, data in cases.items():
            for layout, payload in (("standard", data), ("optimized", optimized_zip(data))):
                path = self.root / (name + "-" + layout + ".ja"); path.write_bytes(payload)
                with self.subTest(case=name, layout=layout), self.assertRaises(receiver.Refusal):
                    receiver.verify_license_page(path, license_record(raw, True), self.root, receiver.Budget(20))
        self.assertFalse(list(self.root.glob("license-omni-view-*")))

    def test_optimized_omni_original_directory_and_local_ranges_are_required(self):
        raw = b"synthetic complete notices"
        source = optimized_zip(zip_bytes({receiver.LICENSE_PAGE: raw, "chrome/second.txt": b"other"}))
        end_at = len(source) - 22
        end = struct.unpack_from("<4s4H2LH", source, end_at)
        damaged = {}
        value = bytearray(source); value[4 + end[5] + 20] ^= 1; damaged["end-copy"] = value
        value = bytearray(source); struct.pack_into("<L", value, 0, 0); damaged["preload"] = value
        value = bytearray(source); struct.pack_into("<L", value, 4 + 42, 4); damaged["central-local-offset"] = value
        first_local = struct.unpack_from("<L", source, 4 + 42)[0]
        value = bytearray(source); value[first_local] = 0; damaged["local-magic"] = value
        for name, data in damaged.items():
            path = self.root / (name + ".ja"); path.write_bytes(data)
            with self.subTest(case=name), self.assertRaises(receiver.Refusal):
                receiver.verify_license_page(path, license_record(raw, True), self.root, receiver.Budget(20))
        self.assertFalse(list(self.root.glob("license-omni-view-*")))

    def test_license_crc_is_checked_and_temporary_read_view_is_removed_after_refusal(self):
        raw = b"synthetic complete notices"
        out = io.BytesIO()
        with zipfile.ZipFile(out, "w", zipfile.ZIP_STORED) as archive:
            archive.writestr(receiver.LICENSE_PAGE, raw)
        data = bytearray(optimized_zip(out.getvalue()))
        local_at = struct.unpack_from("<L", data, 4 + 42)[0]
        name_size, extra_size = struct.unpack_from("<2H", data, local_at + 26)
        data[local_at + 30 + name_size + extra_size] ^= 1
        path = self.root / "crc.ja"; path.write_bytes(data)
        with self.assertRaises(zipfile.BadZipFile):
            receiver.verify_license_page(path, license_record(raw, True), self.root, receiver.Budget(20))
        self.assertFalse(list(self.root.glob("license-omni-view-*")))

    def test_changed_bundle_hash_refuses_before_avd_and_saves_failure(self):
        directory = self.root / "bundle"; directory.mkdir()
        (directory / "gecko-production-bundle.json").write_text('{"schema":"wrong"}\n')
        args = types.SimpleNamespace(directory=directory, sha256="0" * 64, output=self.root / "evidence")
        env = {"CI": "true", "GITHUB_ACTIONS": "true", "GITHUB_REPOSITORY": receiver.REPOSITORY,
               "GITHUB_REF_NAME": "mouse/android63-viewport", "GITHUB_SHA": "c" * 40,
               "GITHUB_RUN_ID": "789", "GITHUB_RUN_ATTEMPT": "1"}
        with mock.patch.dict(os.environ, env, clear=True), self.assertRaises(binding.common.Refusal):
            binding.verify_bundle(args)
        result = json.loads((args.output / "bundle-readback.json").read_bytes())
        self.assertIs(result["verified"], False); self.assertIs(result["beforeAvdSetup"], True)
        self.assertEqual(result["filesChecked"], [])

    def test_release_classpath_cannot_be_omitted_or_use_different_aar(self):
        consumer = {"source": "c" * 40, "runId": "789", "attempt": "1"}
        intake = {"producer": filled_pin()["producer"], "manifestSha256": "a" * 64,
                  "coordinate": {"group": "black.mouse.geckoview", "artifact": "geckoview-rgba", "version": "v"},
                  "buildId": "20261208120000", "aar": {"path": "candidate.aar", "bytes": 32, "sha256": "b" * 64}}
        value = {"schema": "mouse-gecko161-production-resolution/v1", "releaseCandidate": True,
                 "fullAcceptance": False, "runtimeVerified": False, "productionParityVerified": False,
                 "signingPerformed": False, "consumer": consumer, "producer": intake["producer"],
                 "intakeSha256": "f" * 64, "manifestSha256": intake["manifestSha256"],
                 "coordinate": intake["coordinate"], "expectedBuildId": intake["buildId"],
                 "abiFilters": list(receiver.ABIS), "keepDebugSymbols": [], "nativePackagingPolicy": binding.POLICY,
                 "appVersionCode": 663, "aar": intake["aar"],
                 "configurations": {name: {"bytes": 32, "sha256": "b" * 64}
                                    for name in ("debugRuntimeClasspath", "releaseRuntimeClasspath")}}
        binding.check_resolution(value, intake, "f" * 64, consumer, 663)
        bad = copy.deepcopy(value); del bad["configurations"]["releaseRuntimeClasspath"]
        with self.assertRaises(binding.common.Refusal): binding.check_resolution(bad, intake, "f" * 64, consumer, 663)
        bad = copy.deepcopy(value); bad["configurations"]["releaseRuntimeClasspath"]["sha256"] = "d" * 64
        with self.assertRaises(binding.common.Refusal): binding.check_resolution(bad, intake, "f" * 64, consumer, 663)


if __name__ == "__main__":
    unittest.main()
