#!/usr/bin/env python3
"""Cold-boot the owned cross-test AVDs sequentially and retain bounded diagnostics."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import time

BOOT_SECONDS = 360
EMULATOR_LOG_LIMIT = 1024 * 1024
ADB_OUTPUT_LIMIT = 16 * 1024


def write_receipt(output, receipt):
    output.mkdir(parents=True, exist_ok=True)
    (output / "boot.json").write_text(json.dumps(receipt, indent=2) + "\n")


def readback(serial, arguments, timeout):
    try:
        result = subprocess.run(["adb", "-s", serial, *arguments], stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, timeout=timeout)
        raw, code, expired = result.stdout, result.returncode, False
    except subprocess.TimeoutExpired as error:
        raw, code, expired = error.stdout or b"", None, True
    return {"exitCode": code, "timedOut": expired,
            "stdout": raw[-ADB_OUTPUT_LIMIT:].decode(errors="replace"),
            "bytesObserved": len(raw), "truncated": len(raw) > ADB_OUTPUT_LIMIT}


def snapshot_log(raw_log, output, role):
    if not raw_log.is_file():
        return {"missing": True}
    size = raw_log.stat().st_size
    with raw_log.open("rb") as stream:
        stream.seek(max(0, size - EMULATOR_LOG_LIMIT))
        data = stream.read(min(size, EMULATOR_LOG_LIMIT))
    name = role + "-emulator.txt"
    (output / name).write_bytes(data)
    return {"file": name, "bytesObserved": size, "bytesSaved": len(data),
            "truncated": size > EMULATOR_LOG_LIMIT}


def boot_device(sdk, runtime, output, receipt, role, port):
    assert (role, port) in (("phone", 5554), ("tv", 5556))
    serial = "emulator-" + str(port)
    state = {"serial": serial, "avd": "mouse_cross_" + role, "status": "starting",
             "bootCompleted": False, "deadlineSeconds": BOOT_SECONDS}
    receipt["devices"][role] = state
    write_receipt(output, receipt)
    raw_log = runtime / ("mouse-cross-" + role + "-emulator.txt")
    started = time.monotonic()
    deadline = started + BOOT_SECONDS
    try:
        # The emulator keeps its original ordinary log descriptor after this
        # helper exits. Only the bounded boot snapshot enters the artifact.
        with raw_log.open("wb") as log:
            process = subprocess.Popen([str(sdk / "emulator/emulator"), "-avd", state["avd"],
                "-port", str(port), "-memory", "1536", "-cores", "2", "-no-window", "-no-snapshot",
                "-noaudio", "-no-boot-anim", "-gpu", "swiftshader_indirect", "-camera-back", "none",
                "-camera-front", "none"], stdout=log, stderr=subprocess.STDOUT)
        state["pid"] = process.pid
        while time.monotonic() < deadline:
            exit_code = process.poll()
            if exit_code is not None:
                state["emulatorExitCode"] = exit_code
                raise RuntimeError("Emulator exited before Android finished booting")
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                break
            probe = readback(serial, ["shell", "getprop", "sys.boot_completed"], min(15, remaining))
            state["lastBootReadback"] = probe
            state["elapsedSeconds"] = round(time.monotonic() - started, 3)
            write_receipt(output, receipt)
            if time.monotonic() <= deadline and probe["exitCode"] == 0 and probe["stdout"].strip() == "1":
                state.update(status="ready", bootCompleted=True)
                state["emulatorLog"] = snapshot_log(raw_log, output, role)
                write_receipt(output, receipt)
                print("AVD boot verified: " + serial, flush=True)
                return
            remaining = deadline - time.monotonic()
            if remaining > 0:
                time.sleep(min(2, remaining))
        raise TimeoutError("Android did not finish booting within 360 seconds")
    except Exception as error:
        state.update(status="failed", failure=str(error), elapsedSeconds=round(time.monotonic() - started, 3))
        state["emulatorLog"] = snapshot_log(raw_log, output, role)
        # These snapshots run only after a boot failure, before any app test,
        # pairing secret or temporary PIN exists. They never extend acceptance.
        state["diagnostics"] = {name: readback(serial, command, 3) for name, command in (
            ("adbState", ["get-state"]),
            ("bootCompleted", ["shell", "getprop", "sys.boot_completed"]),
            ("bootAnimation", ["shell", "getprop", "init.svc.bootanim"]),
            ("bootLogcat", ["logcat", "-d", "-t", "200", "-v", "brief"]))}
        write_receipt(output, receipt)
        raise RuntimeError("AVD boot failed: " + serial + "; see boot.json and bounded emulator log") from None


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sdk", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args(argv)
    runtime = Path(os.environ["RUNNER_TEMP"])
    receipt = {"schema": "mouse659-cross-boot/v1", "sequentialColdBoot": True, "devices": {}}
    # TV starts only after the phone's real sys.boot_completed readback passed.
    # Both devices retain their original images, resources and 360s deadlines.
    for role, port in (("phone", 5554), ("tv", 5556)):
        boot_device(args.sdk, runtime, args.output, receipt, role, port)


if __name__ == "__main__":
    main()
