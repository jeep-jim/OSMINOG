"""Build the self-contained speech runtime for Mouse Windows x64. No client downloads."""
import argparse
import hashlib
import os
from pathlib import Path, PurePosixPath
import platform
import shutil
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "mouse-voice-native"
OUTPUT = ROOT / "mouse-voice-runtime"
ENGINE = ("https://github.com/alphacep/vosk-api/releases/download/v0.3.42/vosk-win64-0.3.42.zip",
          "9a63e42bd970343041d19e784e545228d3f4703ccec9f2eb1ccc6d5e96c170c3")
MODEL = ("https://alphacephei.com/vosk/models/vosk-model-small-ru-0.22.zip",
         "961d5ff98a17f4aa6de69864d0aa71fa5bac682301d2b5d17a3f24c5c99a46d4")
DLLS = ("libvosk.dll", "libgcc_s_seh-1.dll", "libwinpthread-1.dll", "libstdc++-6.dll")
LICENSES = ("Apache-2.0.txt", "GPL-3.0.txt", "GCC-Runtime-Exception.txt", "Winpthreads.txt")
NOTICE = """Offline Russian speech recognition for Mouse Windows x64

Vosk API 0.3.42, Copyright 2020-2021 Alpha Cephei Inc.
https://github.com/alphacep/vosk-api/tree/v0.3.42
Russian acoustic model vosk-model-small-ru-0.22
https://alphacephei.com/vosk/models
Vosk and the model are provided under Apache License 2.0 (Apache-2.0.txt).

The upstream Vosk package also includes the following runtime dependencies.
libstdc++ and libgcc: GPL-3.0.txt, GCC-Runtime-Exception.txt
https://gcc.gnu.org/releases/
libwinpthread: Winpthreads.txt
https://github.com/mingw-w64/mingw-w64/tree/master/mingw-w64-libraries/winpthreads
"""


def fetch(work, pin):
    url, expected = pin
    path = work / url.rsplit("/", 1)[-1]
    subprocess.run(["curl.exe" if os.name == "nt" else "curl", "-q", "--fail", "--show-error",
                    "--silent", "--location", "--proto", "=https", "--proto-redir", "=https",
                    "--retry", "3", "--connect-timeout", "15", "--max-time", "240",
                    "--max-filesize", "54000000", "--output", path, url], check=True)
    if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        raise ValueError("Unexpected voice asset digest for " + path.name)
    return path


def prepare(work, out):
    with zipfile.ZipFile(fetch(work, ENGINE)) as archive:
        for name in DLLS:
            (out / name).write_bytes(archive.read("vosk-win64-0.3.42/" + name))
    with zipfile.ZipFile(fetch(work, MODEL)) as archive:
        for member in archive.infolist():
            if member.is_dir():
                continue
            rel = PurePosixPath(member.filename).relative_to("vosk-model-small-ru-0.22")
            if rel.is_absolute() or ".." in rel.parts or "\\" in member.filename or ":" in member.filename:
                raise ValueError("Invalid model member")
            dest = out / "model" / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            with dest.open("xb") as target:
                target.write(archive.read(member))
    for rel in ("am/final.mdl", "graph/Gr.fst", "graph/HCLr.fst", "conf/model.conf"):
        if not (out / "model" / rel).is_file():
            raise ValueError("Incomplete Vosk grammar model")
    for name in LICENSES:
        shutil.copyfile(SRC / name, out / name)
    (out / "NOTICE.txt").write_text(NOTICE, encoding="utf-8")


def build(out):
    # Windows 10/11 x64 include the .NET Framework 4 runtime and this compiler.
    compiler = Path(os.environ["SystemRoot"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    exe = out / "mouse-voice.exe"
    subprocess.run([compiler, "/nologo", "/noconfig", "/target:exe", "/platform:x64",
                    "/optimize+", "/codepage:65001", "/reference:System.dll", "/reference:System.Core.dll",
                    "/reference:System.Xml.dll", "/reference:System.Runtime.Serialization.dll",
                    "/reference:Microsoft.CSharp.dll", "/out:" + str(exe), SRC / "Listen.cs"], check=True)
    check = subprocess.run([exe], cwd=out, input=b'{"op":"pause"}\n{"op":"stop"}\n',
                           stdout=subprocess.PIPE, check=True, timeout=25)
    if check.stdout.strip() != b'{"event":"paused"}':
        raise ValueError("Voice helper self-test failed")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check-inputs", action="store_true", help="verify the pinned archives only")
    args = parser.parse_args()
    if not args.check_inputs and (os.name != "nt" or platform.machine().lower() not in ("amd64", "x86_64")):
        raise SystemExit("Build the voice runtime on Windows x64")
    with tempfile.TemporaryDirectory(prefix="mouse-voice-") as tmp:
        work = Path(tmp)
        out = work / "runtime"
        out.mkdir()
        prepare(work, out)
        if not args.check_inputs:
            build(out)
            if OUTPUT.exists():
                if OUTPUT.is_symlink() or getattr(OUTPUT, "is_junction", lambda: False)() or not all(
                        (OUTPUT / name).is_file() for name in (*DLLS, "mouse-voice.exe")):
                    raise ValueError("Unexpected output directory")
                shutil.rmtree(OUTPUT)
            shutil.move(str(out), str(OUTPUT))
    print("MOUSE_VOICE_INPUTS_OK" if args.check_inputs else "MOUSE_VOICE_RUNTIME_OK")


if __name__ == "__main__":
    main()
