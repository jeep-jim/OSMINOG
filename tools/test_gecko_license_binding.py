#!/usr/bin/env python3
"""Synthetic archive refusal tests; no native build or production acceptance."""
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import stat
import struct
import tempfile
import unittest
from unittest import mock
import warnings
import zipfile

RECIPE = Path(__file__).resolve().parents[1] / "desktop/home-android/gecko-production"
SPEC = importlib.util.spec_from_file_location("mouse_license_binding_subject", RECIPE / "produce.py")
producer = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(producer)
PAGE = b"<!DOCTYPE html><html><body>Complete MIT notice: libonnxruntime.so</body></html>\n"


def record(raw):
    return {"bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}


def archive_bytes(items):
    output = io.BytesIO()
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)
        with zipfile.ZipFile(output, "w", zipfile.ZIP_STORED) as archive:
            for name, content in items:
                archive.writestr(name, content)
    return output.getvalue()


def optimized_zip(raw):
    end = list(struct.unpack("<4s4H2LH", raw[-22:]))
    count, central_size, central_at = end[4:7]
    central = bytearray(raw[central_at:central_at + central_size])
    local = raw[:central_at]
    shift = 4 + central_size + 22
    cursor = 0
    for _ in range(count):
        name, extra, comment = struct.unpack_from("<3H", central, cursor + 28)
        old = struct.unpack_from("<L", central, cursor + 42)[0]
        struct.pack_into("<L", central, cursor + 42, old + shift)
        cursor += 46 + name + extra + comment
    assert cursor == len(central)
    end[6] = 4
    ending = struct.pack("<4s4H2LH", *end)
    return struct.pack("<L", shift + len(local)) + central + ending + local + ending


class LicenseBindingContracts(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix="mouse-license-contract-")
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve()
        self.evidence = self.root / "mouse-gecko-production-evidence"
        self.inputs = self.root / "mouse-gecko-production-inputs"
        self.output = self.root / "mouse-gecko-production-output"
        for path in (self.evidence, self.inputs, self.output):
            path.mkdir()
        self.source = self.root / "mouse-gecko-production-source"
        self.source.mkdir()
        self.state = self.root / "mouse-gecko-production-state"
        self.state.mkdir()
        github_output = self.root / "github-output"
        github_output.write_bytes(b"")
        env = {
            "CI": "true", "GITHUB_ACTIONS": "true", "GITHUB_REPOSITORY": "jeep-jim/OSMINOG",
            "GITHUB_REF": "refs/heads/mouse/android63-gecko-production",
            "GITHUB_WORKFLOW_REF": "jeep-jim/OSMINOG/.github/workflows/mouse-android63-gecko-production.yml@refs/heads/mouse/android63-gecko-production",
            "GITHUB_SHA": "a" * 40, "GITHUB_RUN_ID": "123", "GITHUB_RUN_ATTEMPT": "1",
            "GITHUB_JOB": "package", "MOUSE_GECKO_ABI": "fat", "MOUSE_GECKO_BUILD_ID": "20261209005154",
            "RUNNER_TEMP": str(self.root), "MOUSE_GECKO_INPUTS": str(self.inputs),
            "MOUSE_GECKO_OUTPUT": str(self.output), "GITHUB_OUTPUT": str(github_output),
        }
        environment = mock.patch.dict(os.environ, env, clear=True)
        environment.start()
        self.addCleanup(environment.stop)

    def aar(self, page=PAGE, optimized=False, omni=None, name="input.aar"):
        if omni is None:
            omni = archive_bytes([(producer.LICENSE_PAGE, page), ("modules/other.js", b"test-only")])
            if optimized:
                omni = optimized_zip(omni)
        path = self.root / name
        path.write_bytes(archive_bytes([("assets/omni.ja", omni), ("classes.jar", b"test-only")]))
        return path

    def inputs_for(self, changed_abi=None, changed_page=None, changed_record=None):
        common = producer.identity()
        self.native_members = []
        for index, (abi, target) in enumerate(producer.TARGETS.items(), 1):
            folder = self.inputs / abi
            folder.mkdir()
            page = changed_page if abi == changed_abi and changed_page is not None else PAGE
            aar = self.aar(page, optimized=True, name=abi + ".aar")
            aar_member = "org/mozilla/geckoview/geckoview-test/1/geckoview-test-1.aar"
            aar_bytes = aar.read_bytes()
            archive = folder / "target.maven.zip"
            archive.write_bytes(archive_bytes([("geckoview/" + aar_member, aar_bytes)]))
            native = {"name": "jni/" + abi + "/libxul.so", **record(("synthetic-" + abi).encode())}
            self.native_members.append(native)
            license_page = producer.license_record(page)
            if abi == changed_abi and changed_record is not None:
                license_page = changed_record
            manifest = {"schema": "mouse-gecko161-production-abi/v1", **common,
                        "job": target[3], "abi": abi, "compiled": True, "stagePackageCompleted": True,
                        "resolvedConfig": {"COMPILE_ENVIRONMENT": True, "MOZ_ARTIFACT_BUILDS": False, "PKG_STRIP": True},
                        "targetMaven": producer.file_record(archive), "aarMembers": [native],
                        "phaseResults": {phase: {"finished": True, "exitCode": 0} for phase in
                                         ("configure", "dependency-preflight", "build", "stage-package", "publish")},
                        "maven": {"aar": aar_member, "files": {aar_member: record(aar_bytes)}},
                        "licensePage": license_page}
            leaf = folder / "abi-manifest.json"
            producer.write_json(leaf, manifest)
            prefix = "MOUSE_INPUT_" + target[4] + "_"
            os.environ.update({prefix + "MANIFEST_SHA": producer.digest(leaf),
                               prefix + "TARGET_SHA": producer.digest(archive),
                               prefix + "ARTIFACT_ID": str(index), prefix + "ARTIFACT_DIGEST": "b" * 64})

    def test_original_bytes_are_returned_from_standard_and_optimized_omni(self):
        for optimized in (False, True):
            with self.subTest(optimized=optimized):
                aar = self.aar(optimized=optimized)
                before = aar.read_bytes()
                self.assertEqual(producer.license_page_from_aar(aar, self.root), PAGE)
                self.assertEqual(aar.read_bytes(), before)

    def test_missing_duplicate_or_unsafe_members_are_refused(self):
        cases = [[("other.html", PAGE)], [(producer.LICENSE_PAGE, PAGE)] * 2,
                 [(producer.LICENSE_PAGE, PAGE), ("../other", b"bad")]]
        for items in cases:
            with self.subTest(names=[name for name, _ in items]):
                aar = self.aar(omni=archive_bytes(items))
                with self.assertRaises(Exception):
                    producer.license_page_from_aar(aar, self.root)

    def test_symlink_member_and_symlink_archive_are_refused(self):
        info = zipfile.ZipInfo(producer.LICENSE_PAGE)
        info.create_system = 3
        info.external_attr = (stat.S_IFLNK | 0o777) << 16
        aar = self.aar(omni=archive_bytes([(info, b"somewhere")]))
        with self.assertRaises(Exception):
            producer.license_page_from_aar(aar, self.root)
        valid = self.aar(name="valid.aar")
        link = self.root / "linked.aar"
        link.symlink_to(valid)
        with self.assertRaisesRegex(RuntimeError, "regular file"):
            producer.license_page_from_aar(link, self.root)

    def test_crc_invalid_utf8_and_license_bound_fail_closed(self):
        good = archive_bytes([(producer.LICENSE_PAGE, PAGE)])
        damaged = good.replace(PAGE, PAGE.replace(b"Complete", b"Corrupt!"), 1)
        cases = [damaged, archive_bytes([(producer.LICENSE_PAGE, b"\xff")]),
                 archive_bytes([(producer.LICENSE_PAGE, b"x" * (producer.MAX_LICENSE_BYTES + 1))])]
        for omni in cases:
            with self.subTest(size=len(omni)):
                with self.assertRaises(Exception):
                    producer.license_page_from_aar(self.aar(omni=omni), self.root)

    def test_three_original_abi_archives_are_bound_to_the_same_raw_page(self):
        self.inputs_for()
        inputs, natives, page = producer.verify_inputs(self.evidence)
        self.assertEqual(page, PAGE)
        self.assertEqual(set(inputs), set(producer.ABIS))
        self.assertEqual(set(natives), {item["name"] for item in self.native_members})
        for row in inputs.values():
            self.assertEqual(row["licensePage"], producer.license_record(PAGE))

    def test_forged_record_is_rejected_against_actual_nested_archive(self):
        self.inputs_for(changed_abi="armeabi-v7a", changed_record={**producer.license_record(PAGE), "sha256": "0" * 64})
        with self.assertRaisesRegex(RuntimeError, "differs from original AAR"):
            producer.verify_inputs(self.evidence)

    def test_self_consistent_but_different_abi_page_is_rejected(self):
        self.inputs_for(changed_abi="x86_64", changed_page=PAGE.replace(b"Complete", b"Changed!"))
        with self.assertRaisesRegex(RuntimeError, "Native ABI license pages differ"):
            producer.verify_inputs(self.evidence)

    def final_verify(self, page):
        version = "161.0." + producer.build_id() + "-mouse-rgba1"
        relative = "black/mouse/geckoview/geckoview-rgba/" + version
        maven = producer.object_dir(self.source) / "gradle/maven"
        component = maven / relative
        component.mkdir(parents=True)
        leaf = "geckoview-rgba-" + version + ".aar"
        raw = self.aar(page).read_bytes()
        (component / leaf).write_bytes(raw)
        producer.write_json(self.evidence / "public-constants.json", {})
        aar_path = relative + "/" + leaf
        coordinate = {"groupId": "black.mouse.geckoview", "artifactId": "geckoview-rgba", "version": version}
        with mock.patch.object(producer, "assert_source"), mock.patch.object(producer, "phases", return_value={}), \
                mock.patch.object(producer, "resolved", return_value={}), \
                mock.patch.object(producer, "maven_check", return_value=({aar_path: record(raw)}, coordinate,
                    aar_path, aar_path[:-4] + ".pom", aar_path[:-4] + ".module")), \
                mock.patch.object(producer, "inspect_aar", return_value=(self.native_members, {})):
            producer.verify(self.source, self.state, self.evidence)

    def test_final_actual_page_must_equal_the_native_page_before_manifest(self):
        self.inputs_for()
        with self.assertRaisesRegex(RuntimeError, "Final license page differs"):
            self.final_verify(PAGE.replace(b"Complete", b"Changed!"))
        self.assertFalse((self.output / "producer-manifest.json").exists())

    def test_final_manifest_records_real_page_and_exact_native_agreement(self):
        self.inputs_for()
        self.final_verify(PAGE)
        manifest = json.loads((self.output / "producer-manifest.json").read_bytes())
        self.assertEqual(manifest["licensePage"], {**producer.license_record(PAGE),
                         "allNativeInputsMatch": True, "finalMatchesNative": True})
        self.assertEqual((self.evidence / "producer-manifest.json").read_bytes(),
                         (self.output / "producer-manifest.json").read_bytes())


if __name__ == "__main__":
    unittest.main(verbosity=2)
