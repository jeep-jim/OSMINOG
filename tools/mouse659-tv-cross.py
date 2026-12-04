#!/usr/bin/env python3
"""Two installed AVD apps: real phone UI -> TV decoder -> secure phone lock.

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
PRIVATE_FIXTURE_VALUES = set()
APK_READBACK_TEXT_LIMIT = 2048


def digest(path):
    with Path(path).open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def redact(value):
    value = re.sub(r"mouse-tv://pair[^\s\"'<>]*", "[TV pairing secret redacted]", value)
    for private in PRIVATE_FIXTURE_VALUES:
        value = value.replace(private, "[owned AVD credential redacted]")
    return value


def run(argv, timeout=60, check=True, input_bytes=None):
    process = subprocess.run([str(value) for value in argv], input=input_bytes,
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=timeout)
    if check and process.returncode:
        raise RuntimeError(f"Command failed (exit {process.returncode}, output {len(process.stdout)} bytes): "
                           + " ".join(str(x) for x in argv[:4]) + "\n" + redact(process.stdout.decode(errors="replace"))[-2000:])
    return process.stdout


def readback_output(raw):
    raw = raw or b""
    text = redact(raw.decode(errors="replace"))
    truncated = len(text) > APK_READBACK_TEXT_LIMIT
    if truncated:
        marker = "\n[... truncated ...]\n"
        head = (APK_READBACK_TEXT_LIMIT - len(marker)) // 2
        tail = APK_READBACK_TEXT_LIMIT - len(marker) - head
        text = text[:head] + marker + text[-tail:]
    return {"text": text, "bytesObserved": len(raw), "truncated": truncated}


class InstalledApkReadbackError(RuntimeError):
    def __init__(self, serial, package, returncode, stdout, stderr, *, timed_out=False):
        self.diagnostic = {"schema": "mouse659-cross-installed-apk-readback/v1",
                           "serial": serial, "package": package, "timeoutSeconds": 180,
                           "returncode": returncode, "timedOut": timed_out,
                           "stderr": readback_output(stderr), "stdout": readback_output(stdout)}
        super().__init__("Installed APK readback failed: " + json.dumps(self.diagnostic))


class Device:
    def __init__(self, serial, package):
        assert re.fullmatch(r"emulator-[0-9]+", serial)
        assert package in (PHONE_PACKAGE, TV_PACKAGE), "Only the two installed debug fixture packages are allowed"
        self.serial, self.package = serial, package
        self.fixture_pin = None
        self.prior_lock_disabled = self.prior_lock_timeout = None

    def adb(self, *args, timeout=60, check=True, input_bytes=None):
        return run(["adb", "-s", self.serial, *args], timeout=timeout, check=check, input_bytes=input_bytes)

    def power_snapshot(self, timeout):
        return subprocess.run(["adb", "-s", self.serial, "shell", "dumpsys", "power"],
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=timeout)

    def configure_phone_keyguard(self):
        # Never clear or replace a pre-existing credential. This fixture is
        # restricted to the fresh phone AVD created by this exact CI workflow.
        assert self.package == PHONE_PACKAGE and os.environ.get("GITHUB_ACTIONS") == "true", "Owned Actions phone AVD required"
        assert self.adb("shell", "getprop", "ro.kernel.qemu").strip() == b"1", "Physical devices are not allowed"
        assert self.adb("shell", "getprop", "ro.boot.qemu.avd_name").strip() == b"mouse_cross_phone", "Unowned AVD name"
        assert self.adb("shell", "am", "get-current-user").strip() == b"0", "Only the fresh primary AVD user is allowed"
        empty = self.adb("shell", "locksettings", "verify", "--user", "0").decode().strip()
        assert empty == "Lock credential verified successfully", "Refusing an existing secure credential"
        self.prior_lock_disabled = self.adb("shell", "locksettings", "get-disabled", "--user", "0").decode().strip()
        self.prior_lock_timeout = self.adb("shell", "settings", "get", "secure", "lock_screen_lock_after_timeout").decode().strip()
        assert self.prior_lock_disabled in ("true", "false")
        assert self.prior_lock_timeout == "null" or re.fullmatch(r"[0-9]{1,10}", self.prior_lock_timeout)
        self.fixture_pin = str(100000 + secrets.randbelow(900000))
        PRIVATE_FIXTURE_VALUES.add(self.fixture_pin)
        self.adb("shell", "locksettings", "set-disabled", "--user", "0", "false")
        self.adb("shell", "settings", "put", "secure", "lock_screen_lock_after_timeout", "0")
        self._credential_command("set")
        return self.fixture_pin

    def _credential_command(self, operation):
        assert operation in ("set", "clear") and self.fixture_pin and re.fullmatch(r"[0-9]{6}", self.fixture_pin)
        # Android's set-pin prints the PIN on success. Suppress its output at
        # the device, and send the private value on stdin, never host argv.
        commands = {
            "set": 'locksettings set-pin --user 0 "$mouse_cross_pin" >/dev/null 2>&1 && locksettings verify --user 0 --old "$mouse_cross_pin" >/dev/null 2>&1',
            "clear": 'locksettings clear --user 0 --old "$mouse_cross_pin" >/dev/null 2>&1',
        }
        script = "IFS= read -r mouse_cross_pin && " + commands[operation]
        output = self.adb("shell", "-T", "sh", "-c", shlex.quote(script),
                          input_bytes=(self.fixture_pin + "\n").encode("ascii"), timeout=20)
        assert not output, "Credential fixture must not echo private data"

    def clear_phone_keyguard(self):
        if self.fixture_pin is None:
            return
        # This only authenticates with the PIN this run set. It cannot clear
        # an unknown credential, including after a partially failed setup.
        self._credential_command("clear")
        self.fixture_pin = None
        if self.prior_lock_timeout == "null":
            self.adb("shell", "settings", "delete", "secure", "lock_screen_lock_after_timeout")
        else:
            self.adb("shell", "settings", "put", "secure", "lock_screen_lock_after_timeout", self.prior_lock_timeout)
        self.adb("shell", "locksettings", "set-disabled", "--user", "0", self.prior_lock_disabled)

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

    def pull_installed_apk(self, package, location, copied):
        assert package in (self.package, self.package + ".test"), "Only an owned debug package may be read back"
        assert re.fullmatch(r"/data/app/(?:~~[A-Za-z0-9_+=-]+/)?" + re.escape(package)
                            + r"-[A-Za-z0-9_+=-]+/base\.apk", location), "One owned installed base APK required"
        argv = ["adb", "-s", self.serial, "pull", location, str(copied)]
        # Preserve the same pull and deadline. Independent streams keep an early
        # stderr error from being displaced by stdout transfer progress.
        try:
            process = subprocess.run(argv, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180)
        except subprocess.TimeoutExpired as error:
            raise InstalledApkReadbackError(self.serial, package, None, error.output, error.stderr,
                                           timed_out=True) from None
        if process.returncode:
            raise InstalledApkReadbackError(self.serial, package, process.returncode, process.stdout, process.stderr)

    def install(self, app, test, temporary):
        result = {}
        for name, package, path in (("app", self.package, app), ("test", self.package + ".test", test)):
            assert path.is_file() and path.stat().st_size > 10000
            installed = self.adb("install", "-r", "-t", path, timeout=240).decode()
            assert "Success" in installed
            location = self.adb("shell", "pm", "path", package).decode().strip()
            assert re.fullmatch(r"package:/data/app/[^\s]+/base\.apk", location), "One installed base APK required"
            copied = temporary / (self.package + "-" + name + ".apk")
            self.pull_installed_apk(package, location.removeprefix("package:"), copied)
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


def export_unlock_diagnostics(phone, nonce, output):
    """Export only bounded pre-entry geometry and SystemUI resource identifiers."""
    name = "phone-unlock-pre-entry.json"
    path = phone.private_path(phone.remote_dir(nonce) + "/" + name)
    raw = phone.adb("exec-out", "run-as", phone.package, "cat", path, timeout=5, check=False)
    assert 0 < len(raw) <= 64 * 1024, "Bounded unlock diagnostics required"
    value = json.loads(raw)
    flags = {"capturedBeforePinEntry", "screenOn", "keyguardLocked", "deviceLocked",
             "secureConfigured", "activeWindowPresent", "truncated"}
    assert set(value) == flags | {"schema", "requestState", "nodeLimit", "nodes"}
    assert value["schema"] == "mouse659-cross-unlock-ui/v1" and value["capturedBeforePinEntry"] is True
    assert value["requestState"] in ("not-requested", "requested", "error", "cancelled", "dismissed")
    assert all(type(value[key]) is bool for key in flags) and value["nodeLimit"] == 128
    assert type(value["nodes"]) is list and len(value["nodes"]) <= 128
    for node in value["nodes"]:
        assert type(node) is dict and set(node) == {"className", "resourceName", "bounds", "visible", "clickable", "enabled"}
        assert node["className"] is None or (type(node["className"]) is str and re.fullmatch(r"[A-Za-z_][A-Za-z0-9_.$]{0,159}", node["className"]))
        assert node["resourceName"] is None or (type(node["resourceName"]) is str and re.fullmatch(r"com\.android\.systemui:id/[A-Za-z_][A-Za-z0-9_]{0,99}", node["resourceName"]))
        assert type(node["bounds"]) is list and len(node["bounds"]) == 4 and all(type(n) is int and -65536 <= n <= 65536 for n in node["bounds"])
        assert all(type(node[key]) is bool for key in ("visible", "clickable", "enabled"))
    # Re-serialize this strict allowlist. No raw hierarchy, text, descriptions,
    # screenshot, private configuration or credential bytes are exported here.
    (output / name).write_text(json.dumps(value, indent=2) + "\n")
    return name


def export_wake_diagnostics(phone, nonce, output):
    """Export a strict, bounded lifecycle/UI metadata allowlist; never field values."""
    name = "phone-wake-diagnostics.json"
    path = phone.private_path(phone.remote_dir(nonce) + "/" + name)
    raw = phone.adb("exec-out", "run-as", phone.package, "cat", path, timeout=5, check=False)
    assert 0 < len(raw) <= 262144, "Bounded wake diagnostics required"
    value = json.loads(raw)
    limits = {"lifecycleLimit": 32, "snapshotLimit": 2, "activityLimit": 4,
              "nodeLimit": 128, "depthLimit": 16, "byteLimit": 262144}
    assert set(value) == set(limits) | {"schema", "fixtureOnly", "passive", "lifecycleTruncated", "lifecycle", "snapshots"}
    assert value["schema"] == "mouse659-cross-wake-ui/v1" and value["fixtureOnly"] is True and value["passive"] is True
    assert all(type(value[key]) is int and value[key] == expected for key, expected in limits.items())
    assert type(value["lifecycleTruncated"]) is bool
    assert type(value["lifecycle"]) is list and len(value["lifecycle"]) <= 32
    assert type(value["snapshots"]) is list and 1 <= len(value["snapshots"]) <= 2
    identifier = lambda text: type(text) is str and re.fullmatch(r"[A-Za-z_][A-Za-z0-9_.$]{0,159}", text)
    integer = lambda number, low, high: type(number) is int and low <= number <= high
    activity_flags = {"finishing", "destroyed", "windowFocused", "decorAttached", "decorShown"}
    stages = {"PRE_ON_CREATE", "CREATED", "STARTED", "RESUMED", "PAUSED", "STOPPED", "RESTARTED", "DESTROYED"}

    def activity(item, lifecycle=False):
        fields = activity_flags | {"className", "identity", "stage"} | ({"elapsedMs"} if lifecycle else set())
        assert type(item) is dict and set(item) in (fields, fields | {"controller"})
        assert identifier(item["className"]) and integer(item["identity"], -(2**31), 2**31 - 1)
        assert item["stage"] in stages and all(type(item[key]) is bool for key in activity_flags)
        if lifecycle:
            assert item["className"] == "black.mouse.home.tv.TvActivity" and integer(item["elapsedMs"], 0, 3600000)
        if "controller" in item:
            controller = item["controller"]
            assert item["className"] == "black.mouse.home.tv.TvActivity" and type(controller) is dict
            if set(controller) == {"readError"}:
                assert type(controller["readError"]) is str and re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]{0,119}", controller["readError"])
            else:
                flags = {"visible", "initialized", "resumePairPresent", "clientPresent"}
                assert set(controller) == flags | {"epoch"}
                assert all(type(controller[key]) is bool for key in flags) and integer(controller["epoch"], 0, 2**63 - 1)

    for item in value["lifecycle"]:
        activity(item, lifecycle=True)
    tv_tags = {"tv_port", "tv_playback_state", "tv_status", "tv_scan", "tv_manual", "tv_saved", "tv_pairing_link",
               "tv_pair", "tv_url", "tv_send_url", "tv_play", "tv_pause", "tv_disconnect", "tv_browser", "tv_direct_media", "tv_find_dlna"}
    flags = {"activitiesTruncated", "screenOn", "powerInteractive", "keyguardLocked", "deviceLocked",
             "secureConfigured", "activeWindowPresent", "nodesTruncated"}
    phases = []
    for item in value["snapshots"]:
        assert type(item) is dict and set(item) == flags | {"phase", "elapsedMs", "activities", "nodes"}
        assert item["phase"] in ("after-unlock", "failed-before-cleanup") and item["phase"] not in phases
        phases.append(item["phase"])
        assert integer(item["elapsedMs"], 0, 3600000) and all(type(item[key]) is bool for key in flags)
        assert type(item["activities"]) is list and len(item["activities"]) <= 4
        for entry in item["activities"]:
            activity(entry)
        assert type(item["nodes"]) is list and len(item["nodes"]) <= 128
        for node in item["nodes"]:
            assert type(node) is dict and set(node) == {"className", "resourceName", "bounds", "visible", "clickable", "enabled"}
            assert node["className"] is None or identifier(node["className"])
            resource = node["resourceName"]
            assert resource is None or (type(resource) is str and (resource in tv_tags or re.fullmatch(
                r"(?:android|com\.android\.systemui|black\.mouse\.home(?:\.debug)?):id/[A-Za-z_][A-Za-z0-9_]{0,99}", resource)))
            assert type(node["bounds"]) is list and len(node["bounds"]) == 4 and all(integer(n, -65536, 65536) for n in node["bounds"])
            assert all(type(node[key]) is bool for key in ("visible", "clickable", "enabled"))
    (output / name).write_text(json.dumps(value, indent=2) + "\n")
    return name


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
            unlock_pin = phone.configure_phone_keyguard()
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
            config = {"nonce": nonce, "pairingUri": pairing, "mediaUrl": secret["mediaUrl"], "unlockPin": unlock_pin}
            put_private(phone, phone.remote_dir(nonce) + "/config-private.json", config, temporary, True)
            del secret, config, pairing, query, unlock_pin
            phone_stream = phone_log.open("wb"); streams.append(phone_stream); phone_process = phone.start_test(PHONE_TEST, nonce, phone_stream); processes.append(phone_process)
            phone_off = wait_state(phone, nonce, {"screen-off"}, phone_process, 180)
            assert phone_off.get("proof", {}).get("phoneDisplayOff") is True and phone_off["proof"]["phonePowerInteractive"] is False
            assert phone_off["proof"].get("phoneKeyguardLocked") is True and phone_off["proof"].get("phoneSecureKeyguardConfigured") is True, "Actual secure phone lock required"
            assert phone_off["proof"].get("phoneDeviceLocked") is True, "Actual authentication must be required"
            receipt["phoneAtScreenOff"] = {key: phone_off["proof"][key] for key in
                ("phoneDisplayOff", "phonePowerInteractive", "phoneKeyguardLocked", "phoneDeviceLocked", "phoneSecureKeyguardConfigured")}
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
            for name in ("phoneDisplayOff", "phoneKeyguardLocked", "phoneSecureKeyguardConfigured",
                         "phoneKeyguardUnlockedAfterWake", "reconnectedAfterWake", "actualTvPauseObserved", "actualTvPlayObserved"):
                assert complete_phone["proof"][name] is True
            receipt["phoneAfterWake"] = complete_phone["proof"]
            receipt["phoneKeyguardLockedVerified"] = True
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
            if isinstance(error, InstalledApkReadbackError):
                receipt["installedApkReadback"] = error.diagnostic
            raise
        finally:
            for process in processes:
                if process.poll() is None:
                    process.terminate()
                    try: process.wait(timeout=5)
                    except subprocess.TimeoutExpired: process.kill()
            for stream in streams: stream.close()
            try:
                receipt["unlockUiDiagnostic"] = export_unlock_diagnostics(phone, nonce, args.output)
            except (AssertionError, ValueError, KeyError, TypeError, subprocess.TimeoutExpired, OSError):
                receipt["unlockUiDiagnostic"] = "unavailable-or-rejected"
            try:
                receipt["wakeUiDiagnostic"] = export_wake_diagnostics(phone, nonce, args.output)
            except (AssertionError, ValueError, KeyError, TypeError, subprocess.TimeoutExpired, OSError):
                receipt["wakeUiDiagnostic"] = "unavailable-or-rejected"
            for device in (phone, tv):
                try:
                    device.adb("shell", "am", "force-stop", device.package, timeout=15, check=False)
                    device.remove_private(nonce)
                except (subprocess.TimeoutExpired, OSError):
                    pass
            if forward is not None:
                try: tv.adb("forward", "--remove", "tcp:" + str(forward), timeout=15, check=False)
                except (subprocess.TimeoutExpired, OSError): pass
            cleanup_error = None
            try:
                phone.clear_phone_keyguard()
            except Exception as error:
                cleanup_error = error
                receipt["passed"] = False
                receipt["failure"] = (receipt.get("failure", "") + "; owned AVD keyguard cleanup failed").lstrip("; ")
            for original, name in ((phone_log, "phone-instrumentation.txt"), (tv_log, "tv-instrumentation.txt")):
                if original.is_file(): (args.output / name).write_text(redact(original.read_text(errors="replace")))
            (args.output / "cross.json").write_text(json.dumps(receipt, indent=2) + "\n")
            if cleanup_error is not None:
                raise RuntimeError("Owned AVD keyguard cleanup failed; no release acceptance") from None
    print(json.dumps(receipt, indent=2))


if __name__ == "__main__":
    main()
