#!/usr/bin/env python3
"""Compile and run the real-TCP/JCA contract tests without Android or Gradle."""
from pathlib import Path
import json
import shutil
import subprocess
import tempfile

root = Path(__file__).resolve().parent
sources = sorted(str(path) for path in (root / "src").rglob("*.java"))
with tempfile.TemporaryDirectory(prefix="mouse-tv-protocol-") as classes:
    javac = shutil.which("javac")
    compiler = [javac, "--release", "17"] if javac else ["java", "com.sun.tools.javac.Main", "-source", "17", "-target", "17"]
    subprocess.run([*compiler, "-d", classes, *sources], check=True)
    subprocess.run(["java", "-cp", classes, "black.mouse.tvlink.ProtocolTest"], check=True)
    generated = subprocess.check_output(["java", "-cp", classes, "black.mouse.tvlink.ProtocolVectors"], text=True)
    if json.loads(generated) != json.loads((root / "protocol-vectors.json").read_text()):
        raise SystemExit("Protocol vector mismatch")
    print("TV_LINK_FIXED_VECTOR_PASS")
