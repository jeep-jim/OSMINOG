#!/usr/bin/env python3
"""CI-only, static inspection of the exact public GeckoView reference AAR.

No Gradle, Android, target class execution, JS evaluation, or credentials.
The optimized omni layout is documented by Mozilla's mozjar.py, Git revision
9c70d5d48c866afc2e581d6b7ff6de98a1371d99, blob
f196fce05e975bf4b8fc9baf9b3e0a2ca9b97e31. Originals are never rewritten.
"""
import argparse
import contextlib
import hashlib
import json
import os
from pathlib import Path
import re
import selectors
import shutil
import stat
import struct
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

VERSION = "161.0.20261118180411"
COORDINATE = "org.mozilla.geckoview:geckoview:" + VERSION
REPOSITORY = "jeep-jim/OSMINOG"
MAVEN = "https://maven.mozilla.org/maven2/"
BASE = MAVEN + "org/mozilla/geckoview/geckoview/" + VERSION + "/"
NAME = "geckoview-" + VERSION + ".aar"
MIB = 1024 * 1024
MAX_ARCHIVE = 512 * MIB
MAX_CENTRAL = 16 * MIB
MAX_ENTRIES = 20_000
MAX_EXPANDED = 2 * 1024 * MIB
DEADLINE = float("inf")
EOCD = struct.Struct("<4s4H2LH")
CENTRAL = struct.Struct("<4s6H3L5H2L")
LOCAL = struct.Struct("<4s5H3L2H")

JAVA_FIELDS = {
    **dict.fromkeys(("DEBUG", "DEBUG_BUILD", "MOZILLA_OFFICIAL", "RELEASE_OR_BETA",
                     "NIGHTLY_BUILD", "MOZ_CRASHREPORTER", "MOZ_CODE_COVERAGE"), "boolean"),
    **dict.fromkeys(("MOZ_UPDATE_CHANNEL", "MOZ_APP_BUILDID", "MOZ_APP_VERSION",
                     "MOZILLA_VERSION", "GRE_MILESTONE", "MOZ_APP_ID"), "java.lang.String"),
    **dict.fromkeys(("MIN_SDK_VERSION", "MOZ_ANDROID_CONTENT_SERVICE_COUNT"), "int"),
}
OMNI_FIELDS = {
    **dict.fromkeys(("MOZILLA_OFFICIAL", "MOZ_OFFICIAL_BRANDING", "BUILT_BY_MOZILLA",
                     "MOZ_REQUIRE_SIGNING", "MOZ_UNSIGNED_APP_SCOPE", "MOZ_UNSIGNED_SYSTEM_SCOPE",
                     "MOZ_ALLOW_ADDON_SIDELOAD", "MOZ_WEBEXT_WEBIDL_ENABLED", "MOZ_SANDBOX",
                     "DEBUG", "NIGHTLY_BUILD", "RELEASE_OR_BETA", "IS_ESR", "MOZ_CRASHREPORTER",
                     "MOZ_CODE_COVERAGE", "MOZ_WEBRTC"), "boolean"),
    **dict.fromkeys(("MOZ_APP_VERSION", "MOZ_BUILDID", "MOZ_UPDATE_CHANNEL", "MOZ_BUILD_APP"),
                   "java.lang.String"),
}
PREFS = frozenset(("xpinstall.signatures.required", "extensions.langpacks.signatures.required",
                  "extensions.experiments.enabled", "extensions.legacy.enabled",
                  "extensions.install.requireBuiltInCerts", "extensions.install.requireSecureOrigin",
                  "extensions.webextensions.remote", "security.sandbox.content.level"))


class Refusal(Exception):
    """Only fixed, developer-owned error codes may escape into the report."""


def require(ok, code):
    if not ok:
        raise Refusal(code)


def tick():
    require(time.monotonic() < DEADLINE, "overall_deadline")


def digest(path):
    hashes = {name: hashlib.new(name) for name in ("sha256", "sha512", "sha1")}
    size = 0
    with path.open("rb") as stream:
        while chunk := stream.read(MIB):
            tick()
            size += len(chunk)
            for value in hashes.values():
                value.update(chunk)
    return {"bytes": size, **{name: value.hexdigest() for name, value in hashes.items()}}


def json_file(path, value, cap=16 * MIB):
    payload = (json.dumps(value, sort_keys=True, indent=2, ensure_ascii=True) + "\n").encode()
    require(len(payload) <= cap, "json_limit")
    with path.open("xb") as stream:
        stream.write(payload)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def fetch(url, destination, cap, optional=False):
    """No auth, cookies, ambient proxy, cross-origin redirects, or response-body logging."""
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    for hop in range(4):
        tick()
        parsed = urllib.parse.urlsplit(url)
        require(parsed.scheme == "https" and parsed.hostname == "maven.mozilla.org"
                and parsed.port in (None, 443) and not parsed.username and not parsed.password
                and not parsed.query and not parsed.fragment and url.startswith(BASE), "http_scope")
        request = urllib.request.Request(url, headers={"Accept-Encoding": "identity",
                                                       "User-Agent": "Mouse-public-reference-inspection/1"})
        try:
            response = opener.open(request, timeout=max(0.1, min(20, DEADLINE - time.monotonic())))
        except urllib.error.HTTPError as error:
            status = error.code
            location = error.headers.get("Location")
            error.close()
            if status in (301, 302, 303, 307, 308) and location and hop < 3:
                url = urllib.parse.urljoin(url, location)
                continue
            if optional and status in (404, 410):
                return None
            raise Refusal("http_status_refused") from None
        except (OSError, ValueError):
            raise Refusal("http_transport_refused") from None
        with response:
            require(response.status == 200, "http_not_200")
            require(response.headers.get("Content-Encoding", "identity").lower() == "identity",
                    "http_encoding")
            length = response.headers.get("Content-Length")
            require(length is None or (length.isdecimal() and 0 < int(length) <= cap), "http_length")
            total = 0
            with destination.open("xb") as output:
                while chunk := response.read(min(MIB, cap - total + 1)):
                    tick()
                    total += len(chunk)
                    require(total <= cap, "download_limit")
                    output.write(chunk)
            require(total > 0 and (length is None or total == int(length)), "download_truncated")
        return {"url": url, "redirects": hop, **digest(destination)}
    raise Refusal("redirect_limit")


def extra_ok(raw):
    offset = 0
    while offset < len(raw):
        require(offset + 4 <= len(raw), "zip_extra_truncated")
        kind, size = struct.unpack_from("<HH", raw, offset)
        require(kind != 1 and offset + 4 + size <= len(raw), "zip64_or_bad_extra")
        offset += 4 + size


def safe_name(raw, flags):
    try:
        name = raw.decode("utf-8" if flags & 0x800 else "cp437")
    except UnicodeError:
        raise Refusal("zip_name_encoding") from None
    parts = name.rstrip("/").split("/")
    require(0 < len(raw) <= 1024 and not name.startswith("/") and "\\" not in name
            and ":" not in name and not any(ord(c) < 32 or ord(c) == 127 for c in name)
            and all(part not in ("", ".", "..") for part in parts), "zip_name")
    return name


def zip_structure(path, allow_optimized=False):
    """Bound central allocation before ZipFile; validate local ranges against ORIGINAL bytes."""
    size = path.stat().st_size
    require(EOCD.size <= size <= MAX_ARCHIVE, "zip_size")
    with path.open("rb") as stream:
        stream.seek(max(0, size - 65557))
        tail = stream.read(65557)
        offset = tail.rfind(b"PK\x05\x06")
        require(offset >= 0 and offset + EOCD.size <= len(tail), "zip_eocd")
        end = EOCD.unpack_from(tail, offset)
        end_at = size - len(tail) + offset
        require(end_at + EOCD.size + end[7] == size, "zip_tail")
        require(end[1] == end[2] == 0 and end[3] == end[4]
                and 0 < end[4] < 65535 and end[4] <= MAX_ENTRIES
                and 0 < end[5] <= MAX_CENTRAL and end[6] != 0xFFFFFFFF, "zip_counts")
        if end_at >= 20:
            stream.seek(end_at - 20)
            require(stream.read(4) != b"PK\x06\x07", "zip64_locator")
        central_at, central_size = end[6], end[5]
        optimized = central_at == 4 and central_at + central_size != end_at
        lower, upper = 0, central_at
        if optimized:
            require(allow_optimized and end[7] == 0, "optimized_zip_not_allowed")
            lower, upper = 4 + central_size + EOCD.size, end_at
            stream.seek(4 + central_size)
            require(stream.read(EOCD.size) == EOCD.pack(*end), "optimized_eocd_copy")
            stream.seek(0)
            preload = struct.unpack("<L", stream.read(4))[0]
            require(lower <= preload <= upper, "optimized_preload")
        else:
            require(central_at + central_size == end_at, "zip_central_contiguous")
        require(lower < upper and 0 <= central_at < size, "zip_data_bounds")
        stream.seek(central_at)
        central = stream.read(central_size)
        require(len(central) == central_size, "zip_central_truncated")
        rows, names, ranges, cursor, expanded = [], set(), [], 0, 0
        for _ in range(end[4]):
            tick()
            require(cursor + CENTRAL.size <= len(central), "zip_central_entry")
            fields = CENTRAL.unpack_from(central, cursor)
            (sig, made, needed, flags, method, mt, md, crc, compressed, unpacked,
             nlen, xlen, clen, disk, internal, external, local_at) = fields
            next_at = cursor + CENTRAL.size + nlen + xlen + clen
            require(sig == b"PK\x01\x02" and disk == 0 and needed < 45
                    and not flags & ~0x080E and method in (0, 8) and nlen > 0
                    and compressed <= MAX_ARCHIVE and unpacked <= MAX_ARCHIVE
                    and next_at <= len(central), "zip_entry_policy")
            raw_name = central[cursor + CENTRAL.size:cursor + CENTRAL.size + nlen]
            name = safe_name(raw_name, flags)
            require(name not in names, "zip_duplicate")
            names.add(name)
            extra_ok(central[cursor + CENTRAL.size + nlen:cursor + CENTRAL.size + nlen + xlen])
            kind = stat.S_IFMT(external >> 16)
            directory = name.endswith("/")
            require(kind in (0, stat.S_IFREG, stat.S_IFDIR) and (kind != stat.S_IFDIR or directory)
                    and (not directory or unpacked == 0)
                    and (method != 0 or compressed == unpacked), "zip_member_type")
            expanded += unpacked
            require(expanded <= MAX_EXPANDED and lower <= local_at < upper, "zip_expanded_or_offset")
            stream.seek(local_at)
            raw_local = stream.read(LOCAL.size)
            require(len(raw_local) == LOCAL.size, "zip_local_truncated")
            local = LOCAL.unpack(raw_local)
            require(local[0] == b"PK\x03\x04" and local[2] == flags and local[3] == method
                    and local[9] == nlen and local_at + LOCAL.size + nlen + local[10] <= upper,
                    "zip_local_header")
            require(stream.read(nlen) == raw_name, "zip_local_name")
            extra_ok(stream.read(local[10]))
            data_end = local_at + LOCAL.size + nlen + local[10] + compressed
            require(data_end <= upper, "zip_data_range")
            if flags & 8:
                require(local[6] in (0, crc) and local[7] in (0, compressed)
                        and local[8] in (0, unpacked), "zip_local_descriptor_sizes")
                stream.seek(data_end)
                descriptor = stream.read(min(16, upper - data_end))
                expected = struct.pack("<3L", crc, compressed, unpacked)
                if descriptor.startswith(b"PK\x07\x08" + expected):
                    data_end += 16
                else:
                    require(descriptor.startswith(expected), "zip_descriptor")
                    data_end += 12
            else:
                require(local[6:9] == (crc, compressed, unpacked), "zip_local_sizes")
            ranges.append((local_at, data_end))
            rows.append({"name": name, "bytes": unpacked, "compressedBytes": compressed,
                         "method": method, "crc32": f"{crc:08x}", "localOffset": local_at})
            cursor = next_at
        require(cursor == len(central), "zip_central_tail")
        ordered = sorted(ranges)
        require(all(a[1] <= b[0] for a, b in zip(ordered, ordered[1:])), "zip_member_overlap")
        return rows, central, end, {"layout": "mozilla-optimized" if optimized else "standard",
                                   "originalBytes": size, "centralOffset": central_at,
                                   "centralBytes": central_size, "entryCount": len(rows),
                                   "expandedBytes": expanded, "allLocalRangesChecked": True}


@contextlib.contextmanager
def readable_zip(path, work, allow_optimized=False):
    rows, central, end, layout = zip_structure(path, allow_optimized)
    view = path
    if layout["layout"] == "mozilla-optimized":
        # Original local offsets stay valid. Append a standard directory/EOCD so
        # CPython does not wrongly treat the gap after the first directory as a prefix.
        view = work / "omni-derived-read-view.zip"
        with path.open("rb") as source, view.open("xb") as output:
            while chunk := source.read(MIB):
                tick()
                output.write(chunk)
            output.write(central)
            adjusted = list(end)
            adjusted[6], adjusted[7] = path.stat().st_size, 0
            output.write(EOCD.pack(*adjusted))
        layout["readView"] = "original bytes + identical directory + relocated EOCD; not retained"
    with zipfile.ZipFile(view, "r") as archive:
        infos = archive.infolist()
        require(len(infos) == len(rows), "zip_library_count")
        for info, row in zip(infos, rows):
            require(info.filename == row["name"] and info.header_offset == row["localOffset"]
                    and info.file_size == row["bytes"] and info.compress_size == row["compressedBytes"],
                    "zip_library_mapping")
        yield archive, rows, layout


def inspect_archive(path, work, selected, allow_optimized=False):
    """Hash and CRC-check EVERY original member; copy only fixed selected leaf targets."""
    with readable_zip(path, work, allow_optimized) as (archive, rows, layout):
        present = set()
        for row in rows:
            tick()
            name, size = row["name"], 0
            sha = hashlib.sha256()
            choice = selected.get(name)
            if choice:
                require(row["bytes"] <= choice[1], "selected_member_limit")
                present.add(name)
            with contextlib.ExitStack() as stack:
                source = stack.enter_context(archive.open(name))
                output = stack.enter_context(choice[0].open("xb")) if choice else None
                while chunk := source.read(MIB):
                    tick()
                    size += len(chunk)
                    require(size <= row["bytes"], "zip_actual_member_limit")
                    sha.update(chunk)
                    if output is not None:
                        output.write(chunk)
            require(size == row["bytes"], "zip_actual_member_size")
            row["sha256"] = sha.hexdigest()
        return {"layout": layout, "members": rows}, present


def bounded_process(command, cwd):
    """Read both pipes concurrently into bounded RAM; never print raw javap output."""
    env = {key: os.environ[key] for key in ("PATH", "JAVA_HOME") if key in os.environ}
    env.update({"LANG": "C.UTF-8", "LC_ALL": "C.UTF-8"})
    process = subprocess.Popen(command, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                               stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    deadline = min(DEADLINE, time.monotonic() + 25)
    buffers = {"out": bytearray(), "err": bytearray()}
    try:
        with selectors.DefaultSelector() as selector:
            selector.register(process.stdout, selectors.EVENT_READ, "out")
            selector.register(process.stderr, selectors.EVENT_READ, "err")
            while selector.get_map():
                require(time.monotonic() < deadline, "javap_timeout")
                for key, _ in selector.select(0.1):
                    chunk = os.read(key.fileobj.fileno(), 8192)
                    if not chunk:
                        selector.unregister(key.fileobj)
                        continue
                    buffers[key.data].extend(chunk)
                    require(sum(map(len, buffers.values())) <= MIB, "javap_output_limit")
        require(process.wait(timeout=max(0.1, deadline - time.monotonic())) == 0, "javap_exit")
        return bytes(buffers["out"]).decode("utf-8", "strict")
    finally:
        if process.poll() is None:
            process.kill()
            process.wait(timeout=5)
        process.stdout.close()
        process.stderr.close()


def literal(value, kind):
    if kind == "boolean" and value in ("true", "false"):
        return {"status": "literal", "value": value == "true"}
    if kind == "int" and re.fullmatch(r"-?[0-9]{1,10}", value or ""):
        return {"status": "literal", "value": int(value)}
    if kind == "java.lang.String" and re.fullmatch(r'"[A-Za-z0-9 ._{}@/+:-]{0,160}"', value or ""):
        return {"status": "literal", "value": json.loads(value)}
    return {"status": "nonliteral_or_unrecognized"}


def java_constants(raw):
    found = {}
    for match in re.finditer(r"(?m)^\s*public static final (boolean|int|java\.lang\.String) "
                             r"([A-Z][A-Z0-9_]*)(?: = ([^\r\n;]*))?;\s*$", raw):
        kind, name, value = match.groups()
        if name in JAVA_FIELDS:
            require(name not in found and kind == JAVA_FIELDS[name], "javap_field_ambiguity")
            found[name] = literal(value, kind)
    return {name: found.get(name, {"status": "absent"}) for name in JAVA_FIELDS}


def without_comments(text):
    # Retain line numbers and quoted literals, discard JS comments. No JS evaluation.
    pattern = r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'|`(?:\\.|[^`\\])*`|//[^\r\n]*|/\*[\s\S]*?\*/'
    return re.sub(pattern, lambda m: re.sub(r"[^\r\n]", " ", m[0])
                  if m[0].startswith(("//", "/*")) else m[0], text)


def omni_constants(payload):
    text = without_comments(payload.decode("utf-8", "strict"))
    result = {}
    for name, kind in OMNI_FIELDS.items():
        matches = list(re.finditer(r"(?m)^[ \t]*" + re.escape(name) + r"[ \t]*:[ \t\r\n]*([^,\r\n]*),", text))
        require(len(matches) <= 1, "omni_field_ambiguity")
        result[name] = ({**literal(matches[0][1].strip(), kind),
                         "sourceLine": text.count("\n", 0, matches[0].start()) + 1}
                        if matches else {"status": "absent_or_nonliteral"})
    return result


def preference_literals(payload, member):
    text = without_comments(payload.decode("utf-8", "strict"))
    result = []
    for match in re.finditer(r'(?m)^[ \t]*(?:pref|sticky_pref|user_pref)\([ \t]*"([^"\r\n]+)"'
                             r'[ \t]*,[ \t]*([^\r\n]*?)\)[ \t]*;', text):
        name, value = match.groups()
        if name in PREFS:
            value = value.strip()
            result.append({"name": name, "member": member,
                           "sourceLine": text.count("\n", 0, match.start()) + 1,
                           **literal(value, "boolean" if value in ("true", "false") else "int")})
    return result


def manifest_safe_for_copy(payload):
    # Original manifest is requested evidence. Unknown metadata/text is withheld,
    # rather than disclosing it. The original hash is always retained in the inventory.
    require(b"<!DOCTYPE" not in payload.upper() and b"<!ENTITY" not in payload.upper(), "manifest_entity")
    root = ET.fromstring(payload)
    require(root.tag == "manifest", "manifest_root")
    sensitive = re.compile(r"api[_-]?key|client[_-]?secret|access[_-]?token|password|credential", re.I)
    safe = not sensitive.search(payload.decode("utf-8", "strict"))
    for node in root.iter():
        safe = safe and node.tag.rsplit("}", 1)[-1] not in ("meta-data", "property")
        safe = safe and not (node.text or "").strip() and not (node.tail or "").strip()
    return bool(safe)


def ci_identity(root):
    require(os.environ.get("CI") == "true" and os.environ.get("GITHUB_ACTIONS") == "true"
            and os.environ.get("GITHUB_REPOSITORY") == REPOSITORY
            and os.environ.get("GITHUB_JOB") == "inspect"
            and os.environ.get("GITHUB_REF") == "refs/heads/mouse/android63-gecko-reference"
            and os.environ.get("GITHUB_WORKFLOW_REF", "").startswith(
                REPOSITORY + "/.github/workflows/mouse-android63-gecko-reference.yml@"), "owned_ci_only")
    fields = {key: os.environ.get(key, "") for key in ("GITHUB_SHA", "GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT")}
    require(re.fullmatch(r"[0-9a-f]{40}", fields["GITHUB_SHA"])
            and all(re.fullmatch(r"[1-9][0-9]*", fields[key])
                    for key in ("GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT")), "ci_identity")
    files = {}
    for relative, expected in (("desktop/home-android/settings.gradle", MAVEN),
                               ("desktop/home-android/app/build.gradle", COORDINATE)):
        path = root / relative
        require(path.is_file() and not path.is_symlink() and path.stat().st_size < MIB, "source_input")
        require(expected in path.read_text("utf-8"), "source_dependency_changed")
        files[relative] = digest(path)
    return {"repository": REPOSITORY, **fields, "sourceInputs": files}


def inspect_omni(omni, work):
    global DEADLINE
    original_deadline = DEADLINE
    # Optional contents cannot consume the entire base-inspection/report budget.
    DEADLINE = min(DEADLINE - 20, time.monotonic() + 90)
    try:
        # Discover only names from an already bounded directory, then hash all members once.
        omni_rows, _, _, _ = zip_structure(omni, allow_optimized=True)
        constants_name = "modules/AppConstants.sys.mjs"
        require(sum(row["name"] == constants_name for row in omni_rows) == 1, "appconstants_member")
        preference_names = [row["name"] for row in omni_rows if row["name"] == "greprefs.js"
                            or re.fullmatch(r"defaults/pref/[^/]+\.js", row["name"])]
        require(len(preference_names) <= 32, "preference_member_count")
        constants_path = work / "AppConstants.private-input"
        selected_omni = {constants_name: (constants_path, MIB)}
        for index, name in enumerate(preference_names):
            selected_omni[name] = (work / ("pref-" + str(index) + ".private-input"), 4 * MIB)
        require(sum(row["bytes"] for row in omni_rows if row["name"] in selected_omni) <= 16 * MIB,
                "configuration_input_total")
        omni_inventory, _ = inspect_archive(omni, work, selected_omni, allow_optimized=True)
        public_omni = {"member": constants_name, "original": digest(constants_path),
                       "method": "whitelisted literal declarations; no evaluation",
                       "fields": omni_constants(constants_path.read_bytes())}
        prefs = []
        for name in preference_names:
            prefs.extend(preference_literals(selected_omni[name][0].read_bytes(), name))
        return omni_inventory, public_omni, prefs
    finally:
        DEADLINE = original_deadline


def inspect(root, stage, work):
    identity = ci_identity(root)
    require(shutil.disk_usage(work).free >= 2 * 1024 * MIB, "insufficient_work_disk")
    aar = work / NAME
    download = fetch(BASE + NAME, aar, MAX_ARCHIVE)
    checksums = []
    for algorithm in ("sha512", "sha256", "sha1"):
        path = work / (NAME + "." + algorithm)
        receipt = fetch(BASE + path.name, path, 4096, optional=True)
        if receipt is None:
            checksums.append({"algorithm": algorithm, "available": False})
            continue
        value = path.read_text("ascii").strip()
        match = re.fullmatch(r"([0-9a-fA-F]{" + str(hashlib.new(algorithm).digest_size * 2)
                             + r"})(?:[ \t]+\*?" + re.escape(NAME) + r")?", value)
        require(match is not None and match[1].lower() == download[algorithm], "published_checksum_mismatch")
        checksums.append({"algorithm": algorithm, "available": True, "matched": True,
                          "value": match[1].lower(), "sidecar": receipt})
    classes, manifest, omni = work / "classes.jar", work / "AndroidManifest.xml", work / "omni.ja"
    selected = {"classes.jar": (classes, 32 * MIB), "AndroidManifest.xml": (manifest, MIB),
                "assets/omni.ja": (omni, 256 * MIB)}
    aar_inventory, present = inspect_archive(aar, work, selected)
    require(present == set(selected), "aar_required_members")
    classes_inventory, _ = inspect_archive(classes, work, {})
    require(any(row["name"] == "org/mozilla/geckoview/BuildConfig.class" and row["bytes"] <= 128 * 1024
                for row in classes_inventory["members"]), "buildconfig_missing_or_large")
    javap = shutil.which("javap")
    require(javap is not None, "javap_missing")
    tool_version = bounded_process([javap, "-J-Xmx64m", "-version"], work).strip()
    require(re.fullmatch(r"17(?:\.[0-9]+){0,3}(?:[+_-][A-Za-z0-9.+_-]+)?", tool_version), "javap_not_java17")
    compiled = java_constants(bounded_process([javap, "-J-Xmx64m", "-public", "-constants",
                                               "-classpath", str(classes),
                                               "org.mozilla.geckoview.BuildConfig"], work))
    original_manifest_included = manifest_safe_for_copy(manifest.read_bytes())
    shutil.copyfile(classes, stage / "classes.jar")
    if original_manifest_included:
        shutil.copyfile(manifest, stage / "AndroidManifest.xml")
    for name, inventory in (("aar", aar_inventory), ("classes", classes_inventory)):
        json_file(stage / (name + "-inventory.json"), inventory)
    omni_report = {"completed": False, "original": digest(omni), "contentsClaims": False}
    public_omni, prefs = None, []
    try:
        omni_inventory, public_omni, prefs = inspect_omni(omni, work)
        json_file(stage / "omni-inventory.json", omni_inventory)
        omni_report.update({"completed": True, "contentsClaims": "whitelisted literal declarations only",
                            "layout": omni_inventory["layout"]})
    except Refusal as error:
        public_omni, prefs = None, []
        omni_report["errorCode"] = str(error)
    except Exception:
        public_omni, prefs = None, []
        omni_report["errorCode"] = "optional_omni_inspection_refused"
    json_file(stage / "public-constants.json", {"javapVersion": tool_version,
              "buildConfig": compiled, "appConstants": public_omni,
              "preferenceDeclarations": prefs, "omniInspection": omni_report,
              "preferencesAreEffectiveRuntimeValues": False,
              "whitelistAppliesToExtractedJsonOnly": True,
              "rawJavapOutputRetained": False})
    artifacts = {path.name: digest(path) for path in sorted(stage.iterdir())}
    require(sum(value["bytes"] for value in artifacts.values()) <= 64 * MIB, "artifact_total")
    return {"identity": identity, "coordinate": COORDINATE, "download": download,
            "baseInspectionComplete": True, "omniInspectionComplete": omni_report["completed"],
            "referenceIntegrityComplete": any(row.get("matched") for row in checksums),
            "publishedChecksums": checksums, "publishedChecksumIsSignature": False,
            "originalClassesJarRetained": True, "rawBinaryUnfiltered": True,
            "whitelistAppliesToExtractedJsonOnly": True, "rawJavapOutputRetained": False,
            "artifacts": artifacts, "originalManifestIncluded": original_manifest_included,
            "manifestOmissionReason": None if original_manifest_included else "metadata_or_nonwhitelisted_text",
            "originalManifest": digest(manifest), "originalAarRetained": False,
            "originalOmniRetained": False, "targetCodeExecuted": False,
            "limitations": ["Static public reference, not Mozilla signature verification or runtime behavior proof.",
                            "Absent/nonliteral fields remain unknown; no class initializer or JS is executed.",
                            "Preference declarations do not resolve runtime overrides or addon policy.",
                            "BuildID identifies a declared build date; it does not prove other binary identities.",
                            "Optimized omni is inspected through an explicitly derived, temporary ZIP read view."]}


def main():
    global DEADLINE
    parser = argparse.ArgumentParser()
    parser.add_argument("--source-root", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    DEADLINE = time.monotonic() + 600
    args.output.mkdir(parents=True, exist_ok=False)
    report = {"schema": "mouse-gecko-public-reference-1", "diagnosticOnly": True,
              "fullAcceptance": False, "completed": False, "targetCodeExecuted": False}
    exit_code = 1
    try:
        with tempfile.TemporaryDirectory(prefix="mouse-gecko-reference-", dir=args.output.parent) as folder:
            work = Path(folder)
            stage = work / "publish"
            stage.mkdir()
            result = inspect(args.source_root.resolve(), stage, work)
            for path in stage.iterdir():
                tick()
                path.replace(args.output / path.name)
            report.update(result)
            report["completed"] = result["referenceIntegrityComplete"]
            if report["completed"]:
                exit_code = 0
            else:
                report["errorCode"] = "published_checksum_unavailable_reference_incomplete"
    except Refusal as error:
        report["errorCode"] = str(error)
    except Exception:
        # Do not expose an HTTP response, XML content, arbitrary field, or JVM stderr.
        report["errorCode"] = "inspection_failed_without_raw_error_output"
    json_file(args.output / "inspection.json", report, 2 * MIB)
    print("Reference inspection complete" if exit_code == 0 else "Reference inspection refused; see inspection.json")
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
