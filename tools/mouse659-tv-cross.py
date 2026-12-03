#!/usr/bin/env python3
"""Two installed AVD apps: real phone UI -> real TV decoder -> phone display off.

The AVD host TCP forward is a CI transport only, not a product ADB dependency.
Pairing keys stay in temporary files and are removed before evidence is exported.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shlex
import subprocess
import tempfile
import time
from urllib.parse import parse_qs, urlencode, urlsplit, urlunsplit

PHONE_PACKAGE = "black.mouse.home.debug"
TV_PACKAGE = "black.mouse.tv.debug"
PHONE_TEST = "black.mouse.home.tv.TvCrossDeviceTest#actualPhoneUiPairsSendsMediaSleepsAndControlsActualTvAfterWake"
TV_TEST = "black.mouse.tv.TvCrossReceiverTest#actualPhoneScreenOffLeavesActualTvDecoderRunning"


def digest(path):
    with Path(path).open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def redact(value):
    return re.sub(r"mouse-tv://pair[^\s\"'<>]*", "[TV pairing secret redacted]", value)


def run(argv, timeout=60, check=True, input_bytes=None):
    process = subprocess.run([str(value) for value in argv], input=input_bytes,
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=timeout)
    if check and process.returncode:
        raise RuntimeError("Command failed: " + " ".join(str(x) for x in argv[:4]) + "\n" + redact(process.stdout.decode(errors="replace"))[-2000:])
    return process.stdout


class Device:
    def __init__(self, serial, package):
        assert re.fullmatch(r"emulator-[0-9]+", serial)
        assert package in (PHONE_PACKAGE, TV_PACKAGE), "Only the two installed debug fixture packages are allowed"
        self.serial, self.package = serial, package

    def adb(self, *args, timeout=60, check=True, input_bytes=None):
        return run(["adb", "-s", self.serial, *args], timeout=timeout, check=check, input_bytes=input_bytes)

    def power_snapshot(self, timeout):
        return subprocess.run(["adb", "-s", self.serial, "shell", "dumpsys", "power"],
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=timeout)

    def remote_dir(self, nonce):
        assert re.fullmatch(r"[a-f0-9]{32}", nonce), "Exact fixture nonce required"
        return f"files/tv-cross/{nonce}"

    @staticmethod
    def private_path(path):
        assert isinstance(path, str) and re.fullmatch(r"files/tv-cross/[a-f0-9]{32}(?:/[a-z][a-z0-9.-]{0,80})?", path), "Owned app-private fixture path required"
        return path

    def read_private(self, path, check=True):
        return self.adb("exec-out", "run-as", self.package, "cat", self.private_path(path), check=check)

    def write_private(self, path, data):
        path = self.private_path(path)
        assert Path(path).name not in ("", "tv-cross") and len(Path(path).parts) == 4
        assert isinstance(data, bytes) and len(data) <= 16384, "Bounded private configuration or marker required"
        # run-as owns the file as the actual debug application UID. shell-pushed
        # external files are not readable by the Android35 target application.
        # Only fixed validated paths enter argv; all private bytes enter stdin.
        temporary = path + ".incoming"
        script = ("umask 077; mkdir -p " + shlex.quote(str(Path(path).parent)) +
                  " && cat > " + shlex.quote(temporary) + " && mv -f " +
                  shlex.quote(temporary) + " " + shlex.quote(path))
        output = self.adb("shell", "-T", "run-as", self.package, "sh", "-c", shlex.quote(script), input_bytes=data)
        assert not output, "Private fixture write must not echo its contents"

    def pull_private(self, path, destination):
        data = self.read_private(path)
        assert 0 < len(data) <= 32 * 1024**2, "Bounded exported evidence required"
        Path(destination).write_bytes(data)

    def remove_private(self, nonce):
        self.adb("exec-out", "run-as", self.package, "rm", "-rf", self.remote_dir(nonce), timeout=15, check=False)

    def read_json(self, path):
        data = self.read_private(path, check=False)
        try:
            value = json.loads(data)
            return value if isinstance(value, dict) else None
        except (ValueError, UnicodeError):
            return None

    def install(self, app, test, temporary):
        result = {}
        for name, package, path in (("app", self.package, app), ("test", self.package + ".test", test)):
            assert path.is_file() and path.stat().st_size > 10000
            installed = self.adb("install", "-r", "-t", path, timeout=240).decode()
            assert "Success" in installed
            location = self.adb("shell", "pm", "path", package).decode().strip()
            assert re.fullmatch(r"package:/data/app/[^\s]+/base\.apk", location), "One installed base APK required"
            copied = temporary / (self.package + "-" + name + ".apk")
            self.adb("pull", location.removeprefix("package:"), copied, timeout=180)
            assert digest(copied) == digest(path), "Installed APK bytes differ from the pinned candidate"
            result[name + "Sha256"] = digest(path)
            copied.unlink()
        return result

    def start_test(self, selector, nonce, log):
        return subprocess.Popen(["adb", "-s", self.serial, "shell", "am", "instrument", "-w", "-r", "-e", "class", selector,
                                 "-e", "mouseTvCross", "1", "-e", "crossNonce", nonce,
                                 self.package + ".test/androidx.test.runner.AndroidJUnitRunner"], stdout=log, stderr=subprocess.STDOUT)


def wait_state(device, nonce, phases, process, timeout):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        state = device.read_json(device.remote_dir(nonce) + "/state.json")
        if state and state.get("nonce") == nonce and state.get("phase") in phases:
            return state
        if process.poll() is not None:
            raise RuntimeError("Installed test ended before required phase: " + ",".join(phases))
        time.sleep(.4)
    raise TimeoutError("Timed out waiting for installed phase: " + ",".join(phases))


def is_phone_asleep(power):
    # AOSP API35 PowerManagerService.dumpInternal exposes these global fields.
    # Dozing, a pending transition, or an app-side noninteractive flag is not
    # sufficient evidence that the independent host observed final sleep.
    power = power.replace("\r\n", "\n")
    fields = {"mWakefulness": "Asleep", "mWakefulnessChanging": "false",
              "mHalInteractiveModeEnabled": "false"}
    if len(re.findall(r"(?m)^POWER MANAGER \(dumpsys power\)[ \t]*$", power)) != 1:
        return False
    if len(re.findall(r"(?m)^Power Manager State:[ \t]*$", power)) != 1:
        return False
    sections = re.findall(r"(?ms)^Power Manager State:[ \t]*\r?\n(.*?)^Settings and Configuration:[ \t]*\r?$", power)
    return (len(sections) == 1
            and all(re.findall(r"(?m)^[ \t]+" + re.escape(key) + r"=([^\r\n]+?)[ \t]*$", sections[0]) == [value]
                    for key, value in fields.items()))


def wait_phone_asleep(device, output, process, timeout=15):
    """Preserve every actual host readback, then await a strict final state."""
    assert 0 < timeout <= 15
    started = time.monotonic()
    deadline = started + timeout
    folder = output / "power-polls"
    folder.mkdir()
    samples = 0
    while time.monotonic() < deadline:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            break
        try:
            result = device.power_snapshot(timeout=min(3, remaining))
            raw, complete = result.stdout, result.returncode == 0
        except subprocess.TimeoutExpired as error:
            raw, complete = error.stdout or b"", False
        samples += 1
        sample = folder / f"{samples:03d}.txt"
        sample.write_bytes(raw)
        # Keep the last readback even on failure. No assertion may discard the
        # raw evidence needed to distinguish state transition from bad output.
        (output / "phone-screen-off-power.txt").write_bytes(raw)
        assert len(raw) <= 4 * 1024**2, "Unexpectedly large host power dump"
        observed_at = time.monotonic()
        if complete and observed_at <= deadline and is_phone_asleep(raw.decode(errors="replace")):
            return {"samples": samples, "elapsedMillis": int((observed_at - started) * 1000),
                    "finalSample": sample.relative_to(output).as_posix()}
        if process.poll() is not None:
            raise RuntimeError("Installed phone test ended before independent final-sleep readback")
        remaining = deadline - time.monotonic()
        if remaining > 0:
            time.sleep(min(.25, remaining))
    raise TimeoutError("ADB power readback did not confirm final Asleep, completed transition and noninteractive HAL within 15 seconds")


def put_private(device, remote, value, temporary, json_value=False):
    path = temporary / (secrets.token_hex(8) + ".private")
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, "w") as stream:
        stream.write(json.dumps(value) if json_value else value)
    try:
        device.write_private(remote, path.read_bytes())
    finally:
        path.unlink(missing_ok=True)


def check_instrumentation(path, expected):
    text = redact(path.read_text(errors="replace"))
    assert not any(x in text for x in ("FAILURES!!!", "INSTRUMENTATION_FAILED", "Process crashed", "shortMsg=")), "Installed instrumentation failed"
    assert re.findall(r"OK \((\d+) tests?\)", text) == ["1"], "Exactly one explicit cross-device test must finish"
    status, passed = {}, []
    for line in text.splitlines():
        if line.startswith("INSTRUMENTATION_STATUS: ") and "=" in line:
            key, value = line[len("INSTRUMENTATION_STATUS: "):].split("=", 1)
            status[key] = value
        elif line.startswith("INSTRUMENTATION_STATUS_CODE: "):
            if line.strip() == "INSTRUMENTATION_STATUS_CODE: 0":
                passed.append(status.get("class", "") + "#" + status.get("test", ""))
            status = {}
    assert passed == [expected], "Missing, skipped or substituted cross-device test"
    return text


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--phone-apks", required=True, type=Path)
    parser.add_argument("--tv-apks", required=True, type=Path)
    parser.add_argument("--phone-serial", default="emulator-5554")
    parser.add_argument("--tv-serial", default="emulator-5556")
    parser.add_argument("--source", required=True)
    parser.add_argument("--artifact-receipt", type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    assert re.fullmatch(r"[a-f0-9]{40}", args.source)
    harness_source = os.environ.get("GITHUB_SHA", "")
    assert re.fullmatch(r"[a-f0-9]{40}", harness_source), "Exact harness source required"
    harness_root = Path(__file__).resolve().parents[1]
    assert run(["git", "-C", harness_root, "rev-parse", "HEAD"]).decode().strip() == harness_source, "Executed harness checkout differs from its workflow source"
    product_root = Path(os.environ["MOUSE_TV_PRODUCT_ROOT"]).resolve()
    assert run(["git", "-C", product_root, "rev-parse", "HEAD"]).decode().strip() == args.source, "Artifact fetcher checkout differs from the APK source"
    provenance = {}
    for field, root, source, relative in (
            ("workflowSha256", harness_root, harness_source, ".github/workflows/mouse-tv-cross59.yml"),
            ("runnerSha256", harness_root, harness_source, "tools/mouse659-tv-cross.py"),
            ("fetcherSha256", product_root, args.source, "tools/mouse659-tv-cross-fetch.py")):
        path = root / relative
        assert path.is_file() and not path.is_symlink(), "An actual checked-out executable file is required"
        assert path.read_bytes() == run(["git", "-C", root, "show", source + ":" + relative]), "Executed host file differs from its pinned commit"
        provenance[field] = digest(path)
    assert args.phone_serial != args.tv_serial
    args.output.mkdir(parents=True, exist_ok=True)
    nonce = secrets.token_hex(16)
    phone, tv = Device(args.phone_serial, PHONE_PACKAGE), Device(args.tv_serial, TV_PACKAGE)
    receipt = {"schema": "mouse659-tv101-cross/v1", "source": args.source, "harnessSource": harness_source,
               **provenance, "run": os.environ.get("GITHUB_RUN_ID"),
               "attempt": os.environ.get("GITHUB_RUN_ATTEMPT"), "passed": False, "physicalPhoneVerified": False,
               "physicalTvVerified": False, "twoInstalledApps": False, "testTransport": "two AVDs via explicit host TCP forward"}
    if args.artifact_receipt:
        provenance = json.loads(args.artifact_receipt.read_text())
        assert provenance["source"] == args.source
        receipt["artifacts"] = provenance
    processes, streams, forward = [], [], None
    with tempfile.TemporaryDirectory(prefix="mouse-cross-private-") as work:
        temporary = Path(work)
        phone_log, tv_log = temporary / "phone-instrumentation.txt", temporary / "tv-instrumentation.txt"
        try:
            for device in (phone, tv):
                device.adb("wait-for-device", timeout=180)
                properties = device.adb("shell", "getprop").decode()
                assert "[sys.boot_completed]: [1]" in properties, "AVD must finish booting"
                (args.output / (device.package + "-device-properties.txt")).write_text(properties)
                for setting in ("window_animation_scale", "transition_animation_scale", "animator_duration_scale"):
                    device.adb("shell", "settings", "put", "global", setting, "0")
                device.adb("shell", "settings", "put", "system", "screen_off_timeout", "600000")
                device.adb("shell", "input", "keyevent", "KEYCODE_WAKEUP")
                device.adb("shell", "wm", "dismiss-keyguard", check=False)
            assert "android.hardware.type.television" in tv.adb("shell", "pm", "list", "features").decode(), "Actual TV image required"
            receipt["phone"] = phone.install(args.phone_apks / "app-debug.apk", args.phone_apks / "app-debug-androidTest.apk", temporary)
            receipt["tv"] = tv.install(args.tv_apks / "app-debug.apk", args.tv_apks / "app-debug-androidTest.apk", temporary)
            receipt["twoInstalledApps"] = True
            tv_stream = tv_log.open("wb"); streams.append(tv_stream); tv_process = tv.start_test(TV_TEST, nonce, tv_stream); processes.append(tv_process)
            wait_state(tv, nonce, {"pairing"}, tv_process, 90)
            secret = tv.read_json(tv.remote_dir(nonce) + "/pairing-private.json")
            assert secret and secret.get("nonce") == nonce
            parsed = urlsplit(secret["pairingUri"]); query = parse_qs(parsed.query, strict_parsing=True)
            assert parsed.scheme == "mouse-tv" and parsed.netloc == "pair" and set(query) == {"v", "host", "port", "id", "key"}
            assert all(len(value) == 1 for value in query.values())
            assert re.fullmatch(r"[a-f0-9]{32}", query["id"][0]) and re.fullmatch(r"[A-Za-z0-9_-]{43}", query["key"][0])
            target_port = int(query["port"][0]); assert 1 <= target_port <= 65535
            forward = int(tv.adb("forward", "tcp:0", "tcp:" + str(target_port)).decode().strip())
            query["host"], query["port"] = ["10.0.2.2"], [str(forward)]
            pairing = urlunsplit((parsed.scheme, parsed.netloc, "", urlencode({key: value[0] for key, value in query.items()}), ""))
            config = {"nonce": nonce, "pairingUri": pairing, "mediaUrl": secret["mediaUrl"]}
            put_private(phone, phone.remote_dir(nonce) + "/config-private.json", config, temporary, True)
            del secret, config, pairing, query
            phone_stream = phone_log.open("wb"); streams.append(phone_stream); phone_process = phone.start_test(PHONE_TEST, nonce, phone_stream); processes.append(phone_process)
            phone_off = wait_state(phone, nonce, {"screen-off"}, phone_process, 180)
            assert phone_off.get("proof", {}).get("phoneDisplayOff") is True and phone_off["proof"]["phonePowerInteractive"] is False
            receipt["phonePowerReadback"] = wait_phone_asleep(phone, args.output, phone_process)
            receipt["phoneDisplayOffVerified"] = True
            put_private(tv, tv.remote_dir(nonce) + "/phone-off.marker", nonce, temporary)
            continued = wait_state(tv, nonce, {"continued"}, tv_process, 45)
            proof = continued["proof"]
            assert proof["continuedAfterPhoneScreenOff"] is True and proof["actualVideoRequests"] > 0
            assert proof["afterSeconds"] - proof["beforeSeconds"] > .7
            receipt["tvPlaybackWhilePhoneOff"] = proof
            put_private(phone, phone.remote_dir(nonce) + "/tv-continued.marker", nonce, temporary)
            complete_phone = wait_state(phone, nonce, {"complete"}, phone_process, 120)
            for name in ("phoneDisplayOff", "reconnectedAfterWake", "actualTvPauseObserved", "actualTvPlayObserved"):
                assert complete_phone["proof"][name] is True
            receipt["phoneAfterWake"] = complete_phone["proof"]
            assert phone_process.wait(timeout=30) == 0
            put_private(tv, tv.remote_dir(nonce) + "/finish.marker", nonce, temporary)
            wait_state(tv, nonce, {"complete"}, tv_process, 30)
            assert tv_process.wait(timeout=30) == 0
            for stream in streams: stream.flush()
            (args.output / "phone-instrumentation.txt").write_text(check_instrumentation(phone_log, PHONE_TEST))
            (args.output / "tv-instrumentation.txt").write_text(check_instrumentation(tv_log, TV_TEST))
            for device, names in ((phone, ("phone-after-wake.png", "phone-after-wake.xml")), (tv, ("tv-after-phone-screen-off.png", "tv-after-phone-screen-off.xml"))):
                for name in names:
                    device.pull_private(device.remote_dir(nonce) + "/" + name, args.output / name)
            receipt["tests"] = [PHONE_TEST, TV_TEST]
            receipt["passed"] = True
        except Exception as error:
            receipt["failure"] = redact(str(error))[:2000]
            raise
        finally:
            for process in processes:
                if process.poll() is None:
                    process.terminate()
                    try: process.wait(timeout=5)
                    except subprocess.TimeoutExpired: process.kill()
            for stream in streams: stream.close()
            for device in (phone, tv):
                try:
                    device.adb("shell", "am", "force-stop", device.package, timeout=15, check=False)
                    device.remove_private(nonce)
                except (subprocess.TimeoutExpired, OSError):
                    pass
            if forward is not None:
                try: tv.adb("forward", "--remove", "tcp:" + str(forward), timeout=15, check=False)
                except (subprocess.TimeoutExpired, OSError): pass
            for original, name in ((phone_log, "phone-instrumentation.txt"), (tv_log, "tv-instrumentation.txt")):
                if original.is_file(): (args.output / name).write_text(redact(original.read_text(errors="replace")))
            (args.output / "cross.json").write_text(json.dumps(receipt, indent=2) + "\n")
    print(json.dumps(receipt, indent=2))


if __name__ == "__main__":
    main()
