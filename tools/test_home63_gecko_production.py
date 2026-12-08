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
        files = {"classes.jar": jar, "AndroidManifest.xml": b"<manifest/>", "assets/omni.ja": b"synthetic"}
        files.update({"jni/" + abi + "/libxul.so": elf(abi) for abi in receiver.ABIS})
        aar = self.root / "candidate.aar"; aar.write_bytes(zip_bytes(files))
        manifest = {"buildId": "20261208120000", "maven": {"aar": aar.name},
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
        self.assertFalse(list(inspection.rglob("*.javap.txt")))
        self.assertFalse(list(inspection.glob("public-constants-*")))
        self.assertNotIn("MARKER_DO_NOT_RETAIN", (inspection / "BuildConfig.public-constants.json").read_text())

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
