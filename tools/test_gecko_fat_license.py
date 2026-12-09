#!/usr/bin/env python3
"""Focused checks of the patched upstream generator; ZIPs are synthetic fixtures."""
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import stat
import struct
import subprocess
import sys
import tempfile
import types
import unittest
from unittest import mock
import warnings
import zipfile

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[1]
PATCH = ROOT / "desktop/home-android/gecko-production/helpers-skia-rgba-android-licenses.patch"
ORIGINAL = ROOT / "tools/fixtures/gecko-gen-license-9c70d5d.py"
ORIGINAL_SHA = "064c28b7613a19ec527bbda2be90a3cba6e7c8cd3d2ac8552e5166a515edcfff"
ABIS = ("armeabi-v7a", "arm64-v8a", "x86_64")
VARIABLES = ("MOZ_ANDROID_FAT_AAR_ARMEABI_V7A", "MOZ_ANDROID_FAT_AAR_ARM64_V8A", "MOZ_ANDROID_FAT_AAR_X86_64")
PAGE_PATH = "chrome/toolkit/content/global/license.html"
PAGE = b'<!DOCTYPE HTML>\n<!-- SYNTHETIC NOTICE FIXTURE; NOT A GECKO BUILD -->\n<h2 id="libyuv">libyuv notice</h2>\n<code>libonnxruntime.so</code>\n'


def zip_bytes(entries):
    data = io.BytesIO()
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)
        with zipfile.ZipFile(data, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            for name, content in entries:
                archive.writestr(name, content)
    return data.getvalue()


def fixture_maven(arch, page=PAGE, *, omni_entries=None, aar_entries=None, maven_entries=None):
    omni = zip_bytes(omni_entries if omni_entries is not None else [(PAGE_PATH, page)])
    aar = zip_bytes(aar_entries if aar_entries is not None else [("assets/omni.ja", omni)])
    artifact = "geckoview-omni-" + arch
    version = "161.0.20261209005154"
    name = f"geckoview/org/mozilla/geckoview/{artifact}/{version}/{artifact}-{version}.aar"
    return zip_bytes(maven_entries if maven_entries is not None else [(name, aar)])


def import_generator(path, name):
    # Tests exercise the real patched functions. Rendering is separately mocked
    # only for original-versus-patched non-fat control-flow comparisons; no Mako
    # installation is required for the native archive reader tests.
    template_module = types.ModuleType("mako.template")
    template_module.Template = object
    with mock.patch.dict(sys.modules, {"mako": types.ModuleType("mako"), "mako.template": template_module}):
        spec = importlib.util.spec_from_file_location(name, path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
    return module


class FatLicenseTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if hashlib.sha256(ORIGINAL.read_bytes()).hexdigest() != ORIGINAL_SHA:
            raise AssertionError("Pinned upstream generator fixture changed")
        cls.source_temp = tempfile.TemporaryDirectory(prefix="mouse-fat-license-source-")
        root = Path(cls.source_temp.name)
        generator = root / "toolkit/content/gen_license_html.py"
        generator.parent.mkdir(parents=True)
        shutil.copyfile(ORIGINAL, generator)
        subprocess.run(["git", "apply", "--include=toolkit/content/gen_license_html.py", str(PATCH)],
                       cwd=root, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        cls.generator = import_generator(generator, "patched_gecko_license")
        cls.original = import_generator(ORIGINAL, "original_gecko_license")

    @classmethod
    def tearDownClass(cls):
        cls.source_temp.cleanup()

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="mouse-fat-license-fixtures-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.paths = []
        self.env = {}
        for arch, variable in zip(ABIS, VARIABLES):
            path = self.root / (arch + ".zip")
            path.write_bytes(fixture_maven(arch))
            self.paths.append(path)
            self.env[variable] = str(path)
        self.config = {"MOZ_BUILD_APP": "mobile/android", "MOZ_WIDGET_TOOLKIT": "android",
                       "MOZ_ANDROID_FAT_AAR_ARCHITECTURES": list(ABIS), "MOZ_ARTIFACT_BUILDS": True}

    def read(self, config=None, env=None):
        with mock.patch.dict(os.environ, self.env if env is None else env, clear=True):
            return self.generator.android_fat_license(self.config if config is None else config)

    def test_complete_equal_pages_and_archive_dependencies(self):
        page, deps = self.read()
        self.assertEqual(page.encode(), PAGE)
        self.assertIn("libyuv", page)
        self.assertIn("libonnxruntime.so", page)
        self.assertEqual(deps, set(self.env.values()))

    def test_ordered_arch_string_is_supported(self):
        config = self.config | {"MOZ_ANDROID_FAT_AAR_ARCHITECTURES": "x86_64,arm64-v8a,armeabi-v7a"}
        self.assertEqual(self.read(config)[0].encode(), PAGE)

    def test_main_preserves_bytes_and_declares_all_dependencies(self):
        output = io.StringIO()
        buildconfig = types.SimpleNamespace(substs=self.config)
        with mock.patch.dict(os.environ, self.env, clear=True), mock.patch.dict(sys.modules, {"buildconfig": buildconfig}):
            deps = self.generator.main(output, "template.mako", "licenses.json")
        self.assertEqual(output.getvalue().encode(), PAGE)
        self.assertEqual(deps, {"template.mako", "licenses.json", *self.env.values()})

    def test_different_notice_is_rejected_without_normalizing(self):
        self.paths[2].write_bytes(fixture_maven(ABIS[2], PAGE + b"\n"))
        with self.assertRaisesRegex(ValueError, "differ across ABIs"):
            self.read()

    def test_missing_or_wrong_abi_and_platform_are_rejected(self):
        cases = [list(ABIS[:2]), [ABIS[0], ABIS[0], ABIS[2]], [*ABIS[:2], "x86"], "arm64-v8a"]
        for arches in cases:
            with self.subTest(arches=arches), self.assertRaises(ValueError):
                self.read(self.config | {"MOZ_ANDROID_FAT_AAR_ARCHITECTURES": arches})
        for key, value in [("MOZ_BUILD_APP", "browser"), ("MOZ_WIDGET_TOOLKIT", "gtk")]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                self.read(self.config | {key: value})

    def test_missing_path_remote_relative_and_alias_are_rejected(self):
        for value in ["", "fixture.zip", "https://example.invalid/fixture.zip", str(self.root / "x" / ".." / self.paths[0].name), str(self.paths[1])]:
            with self.subTest(value=value), self.assertRaises((ValueError, OSError)):
                self.read(env=self.env | {VARIABLES[0]: value})

    def test_symlink_directory_fifo_and_symlink_parent_are_rejected_before_read(self):
        link = self.root / "alias.zip"
        link.symlink_to(self.paths[0])
        values = [str(link), str(self.root)]
        parent_link = self.root / "linked-directory"
        parent_link.symlink_to(self.root, target_is_directory=True)
        values.append(str(parent_link / self.paths[0].name))
        if hasattr(os, "mkfifo"):
            fifo = self.root / "pipe.zip"
            os.mkfifo(fifo)
            values.append(str(fifo))
        for value in values:
            with self.subTest(value=value), self.assertRaises((ValueError, OSError)):
                self.read(env=self.env | {VARIABLES[0]: value})

    def test_bad_outer_zip_is_rejected(self):
        self.paths[0].write_bytes(b"SYNTHETIC NOT A ZIP")
        with self.assertRaises((ValueError, zipfile.BadZipFile)):
            self.read()

    def test_oversized_declared_count_is_rejected_before_zipfile(self):
        content = bytearray(self.paths[0].read_bytes())
        end_at = content.rfind(b"PK\x05\x06")
        struct.pack_into("<HH", content, end_at + 8, 65000, 65000)
        self.paths[0].write_bytes(content)
        with mock.patch.object(self.generator.zipfile, "ZipFile", side_effect=AssertionError("constructor called")):
            with self.assertRaisesRegex(ValueError, "ZIP count"):
                self.read()

    def test_central_count_mismatch_is_rejected_before_zipfile(self):
        content = bytearray(zip_bytes([("one", b"1"), ("two", b"2")]))
        end_at = content.rfind(b"PK\x05\x06")
        struct.pack_into("<HH", content, end_at + 8, 1, 1)
        self.paths[0].write_bytes(content)
        with mock.patch.object(self.generator.zipfile, "ZipFile", side_effect=AssertionError("constructor called")):
            with self.assertRaisesRegex(ValueError, "entry count differs"):
                self.read()

    def test_oversized_outer_zip_is_rejected_before_parse(self):
        with self.paths[0].open("wb") as stream:
            stream.truncate(512 * 1024 * 1024 + 1)
        with self.assertRaisesRegex(ValueError, "archive type or size"):
            self.read()

    def test_missing_nested_members_are_rejected(self):
        for kwargs in [{"maven_entries": [("fixture.txt", b"fixture")]}, {"aar_entries": [("fixture.txt", b"fixture")]}, {"omni_entries": [("fixture.txt", b"fixture")]}]:
            with self.subTest(kwargs=tuple(kwargs)):
                self.paths[0].write_bytes(fixture_maven(ABIS[0], **kwargs))
                with self.assertRaises(ValueError):
                    self.read()

    def test_duplicate_members_at_every_layer_are_rejected(self):
        for layer in ("maven_entries", "aar_entries", "omni_entries"):
            with self.subTest(layer=layer):
                self.paths[0].write_bytes(fixture_maven(ABIS[0], **{layer: [("same", b"a"), ("same", b"b")]}))
                with self.assertRaisesRegex(ValueError, "member metadata"):
                    self.read()

    def test_unsafe_member_paths_at_every_layer_are_rejected(self):
        for layer in ("maven_entries", "aar_entries", "omni_entries"):
            for name in ("../escape", "/absolute", "a/../escape", "a//b", "a\\b", "C:/escape"):
                with self.subTest(layer=layer, name=name):
                    self.paths[0].write_bytes(fixture_maven(ABIS[0], **{layer: [(name, b"fixture")]}))
                    with self.assertRaisesRegex(ValueError, "member metadata"):
                        self.read()

    def test_zip_symlink_members_are_rejected(self):
        link = zipfile.ZipInfo("link")
        link.create_system = 3
        link.external_attr = (stat.S_IFLNK | 0o777) << 16
        for layer in ("maven_entries", "aar_entries", "omni_entries"):
            with self.subTest(layer=layer):
                self.paths[0].write_bytes(fixture_maven(ABIS[0], **{layer: [(link, b"target")]}))
                with self.assertRaisesRegex(ValueError, "member metadata"):
                    self.read()

    def test_html_size_utf8_and_nul_are_checked(self):
        for page in [b"", b"x" * (2 * 1024 * 1024 + 1), b"\xff", b"a\0b", b"  \n"]:
            with self.subTest(length=len(page)):
                self.paths[0].write_bytes(fixture_maven(ABIS[0], page))
                with self.assertRaises((ValueError, UnicodeError)):
                    self.read()

    def test_fat_application_blocks_are_not_silently_dropped(self):
        buildconfig = types.SimpleNamespace(substs=self.config)
        with mock.patch.dict(os.environ, self.env, clear=True), mock.patch.dict(sys.modules, {"buildconfig": buildconfig}):
            with self.assertRaisesRegex(ValueError, "application blocks"):
                self.generator.main(io.StringIO(), "template", "licenses", "unexpected-block")

    def test_nonfat_main_preserves_original_native_and_artifact_behavior(self):
        source = self.root / "licenses.json"
        source.write_text(json.dumps({"licenses": [{"id": "mit", "paths": ["base"]}]}))
        dist = self.root / "dist"
        dist.mkdir()
        (dist / "licenses.artifact.json").write_text(json.dumps({"licenses": [
            {"id": "mit", "paths": ["compiled"]}, {"id": "libyuv", "paths": ["media/libyuv"]}]}))
        def record_render(template, licenses, substs, blocks):
            return json.dumps([template, licenses, substs, blocks], sort_keys=True)
        for artifact_mode in (False, True):
            config = {"MOZ_BUILD_APP": "mobile/android", "MOZ_WIDGET_TOOLKIT": "android",
                      "MOZ_ARTIFACT_BUILDS": artifact_mode}
            buildconfig = types.SimpleNamespace(substs=config, topobjdir=str(self.root))
            outcomes = []
            with mock.patch.dict(sys.modules, {"buildconfig": buildconfig}), mock.patch.dict(os.environ, {}, clear=True):
                for module in (self.original, self.generator):
                    output = io.StringIO()
                    with mock.patch.object(module, "render", record_render):
                        deps = module.main(output, "template", str(source))
                    outcomes.append((output.getvalue(), deps))
            self.assertEqual(outcomes[0], outcomes[1])


if __name__ == "__main__":
    unittest.main()
