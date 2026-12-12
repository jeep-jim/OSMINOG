"""Prepare the offline voice runtime for Mouse on Apple Silicon.

This is a build step only. The app never downloads speech assets or streams
audio to a service. Production builds and --check-inputs verify the exact
upstream bytes before extracting anything.
"""
import argparse
import hashlib
from pathlib import Path
import platform
import plistlib
import shutil
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "mouse-voice-native"
OUTPUT = ROOT / "mouse-voice-runtime"
ENGINE = ("https://github.com/alphacep/vosk-api/releases/download/v0.3.42/vosk-osx-0.3.42.zip",
          "65395f196c9d0583d79949142b25560acaf9c295f36284e18433097f3adb0ea1")
MODEL = ("https://alphacephei.com/vosk/models/vosk-model-small-ru-0.22.zip",
         "961d5ff98a17f4aa6de69864d0aa71fa5bac682301d2b5d17a3f24c5c99a46d4")
NOTICE = """Offline Russian speech recognition for Mouse

Vosk API 0.3.42, Copyright 2020-2021 Alpha Cephei Inc.
https://github.com/alphacep/vosk-api/tree/v0.3.42
Mouse includes the arm64 slice of the universal library with an ad hoc signature.
Russian acoustic model vosk-model-small-ru-0.22
https://alphacephei.com/vosk/models
Both are provided under Apache License 2.0, see Apache-2.0.txt in this directory.
"""


def run(*args):
    subprocess.run(args, check=True)


def fetch(work, pin):
    url, expected = pin
    path = work / url.rsplit("/", 1)[-1]
    run("curl", "-q", "--fail", "--show-error", "--silent", "--location",
        "--proto", "=https", "--proto-redir", "=https", "--retry", "3",
        "--connect-timeout", "15", "--max-time", "180",
        "--max-filesize", "54000000", "--output", path, url)
    if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        raise ValueError("Unexpected voice asset digest for " + path.name)
    return path


def prepare(work, out):
    engine = fetch(work, ENGINE)
    model = fetch(work, MODEL)
    with zipfile.ZipFile(engine) as archive:
        for file in ("libvosk.dylib", "vosk_api.h"):
            (work / file).write_bytes(archive.read("vosk-osx-0.3.42/" + file))
    with zipfile.ZipFile(model) as archive:
        for member in archive.infolist():
            if member.is_dir():
                continue
            rel = Path(member.filename).relative_to("vosk-model-small-ru-0.22")
            if rel.is_absolute() or ".." in rel.parts:
                raise ValueError("Invalid model member")
            dest = out / "model" / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(archive.read(member))
    for rel in ("am/final.mdl", "graph/Gr.fst", "graph/HCLr.fst", "conf/model.conf"):
        if not (out / "model" / rel).is_file():
            raise ValueError("Incomplete Vosk grammar model")
    shutil.copyfile(SRC / "Apache-2.0.txt", out / "Apache-2.0.txt")
    (out / "NOTICE.txt").write_text(NOTICE, encoding="utf-8")


def build(work, out):
    lib = out / "libvosk.dylib"
    exe = out / "mouse-voice"
    info = work / "voice.plist"
    info.write_bytes(plistlib.dumps({
        "CFBundleName": "Mouse Voice",
        "CFBundleIdentifier": "com.osminog.desktop.preview.voice",
        "CFBundleExecutable": "mouse-voice",
        "NSMicrophoneUsageDescription": "Маус распознаёт фразу «Маус, я дома!» и команды локально на Mac."
    }))
    entitlements = work / "voice.entitlements"
    # Mirror the app's ad hoc loading policy for the adjacent, pinned dylib.
    # Ad hoc binaries do not carry a shared Developer ID Team Identifier.
    entitlements.write_bytes(plistlib.dumps({
        "com.apple.security.device.audio-input": True,
        "com.apple.security.cs.disable-library-validation": True,
    }))
    run("xcrun", "lipo", work / "libvosk.dylib", "-thin", "arm64", "-output", lib)
    run("xcrun", "clang", "-arch", "arm64", "-mmacosx-version-min=13.0", "-fobjc-arc",
        "-fblocks", "-O2", "-fstack-protector-strong", "-I", work, SRC / "listen.m",
        "-framework", "Foundation", "-framework", "AVFoundation", lib,
        "-Wl,-headerpad_max_install_names", "-Wl,-sectcreate,__TEXT,__info_plist," + str(info),
        "-o", exe)
    run("xcrun", "install_name_tool", "-change", "libvosk.dylib", "@loader_path/libvosk.dylib", exe)
    linked = subprocess.check_output(["xcrun", "otool", "-L", exe], text=True)
    if "@loader_path/libvosk.dylib (" not in linked:
        raise ValueError("Unexpected Vosk runtime link")
    for binary in (lib, exe):
        extra = ["--entitlements", entitlements] if binary == exe else []
        run("codesign", "--force", "--sign", "-", "--timestamp=none", "--options", "runtime",
            *extra, binary)
        run("codesign", "--verify", "--strict", binary)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check-inputs", action="store_true", help="only verify source archives")
    args = parser.parse_args()
    if not args.check_inputs and (platform.system(), platform.machine()) != ("Darwin", "arm64"):
        raise SystemExit("Build the voice runtime on macOS arm64")
    with tempfile.TemporaryDirectory(prefix="mouse-voice-") as tmp:
        work = Path(tmp)
        out = work / "runtime"
        out.mkdir()
        prepare(work, out)
        if not args.check_inputs:
            build(work, out)
            # Replace build products only if they are a previous voice runtime.
            if OUTPUT.exists():
                if OUTPUT.is_symlink() or not (OUTPUT / "mouse-voice").is_file() or not (OUTPUT / "libvosk.dylib").is_file():
                    raise ValueError("Unexpected output directory")
                shutil.rmtree(OUTPUT)
            shutil.move(str(out), str(OUTPUT))
    print("MOUSE_VOICE_INPUTS_OK" if args.check_inputs else "MOUSE_VOICE_RUNTIME_OK")


if __name__ == "__main__":
    main()
