#!/usr/bin/env python3
"""Receive a byte-pinned complete production Gecko candidate; no runtime or release acceptance claim."""

import argparse
import contextlib
import datetime as dt
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import struct
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile


REPOSITORY = "jeep-jim/OSMINOG"
WORKFLOW = ".github/workflows/mouse-android63-gecko-production.yml"
UPSTREAM = "9c70d5d48c866afc2e581d6b7ff6de98a1371d99"
UPSTREAM_TREE = "2fb72f4dc9e429ee2d51f5879021cf6555a60291"
PATCH = "b8f6b1beb16b78923b3718018c28015f59b5409cfdc376f412c14316d46696a6"
HEADER = "f8dbd4a2d212a67f6eea2aec52e5f499df2fcbbbec95f2ef9e3025a24e5cbcc2"
GIB = 1024 ** 3
MIB = 1024 ** 2
MAX_ARCHIVE = 2 * GIB
MAX_EXPANDED = 4 * GIB
RESERVE = 512 * MIB
CHUNK = MIB
SHA_RE = re.compile(r"[0-9a-f]{64}\Z")
REL_RE = re.compile(r"[A-Za-z0-9._/-]+\Z")
COORD_RE = re.compile(r"[A-Za-z0-9_][A-Za-z0-9_.-]*\Z")
PHASE = "initialization"
LICENSE_PAGE = "chrome/toolkit/content/global/license.html"
MAX_LICENSE_PAGE = 2 * MIB
MAX_OMNI = 256 * MIB


class Refusal(Exception):
    """Only fixed program-authored messages may enter public errors."""


def require(ok, code):
    if not ok:
        raise Refusal(code)


def integer(value, maximum=None, positive=True):
    return (type(value) is int and value >= (1 if positive else 0)
            and (maximum is None or value <= maximum))


def sha(value):
    return isinstance(value, str) and SHA_RE.fullmatch(value) is not None


def relative(value):
    return (isinstance(value, str) and len(value) <= 1024
            and REL_RE.fullmatch(value) is not None and not value.startswith("/")
            and all(p not in ("", ".", "..") for p in value.split("/")))


def record_valid(value, maximum=MAX_EXPANDED, positive=False):
    return (isinstance(value, dict) and integer(value.get("bytes"), maximum, positive)
            and sha(value.get("sha256")))


def license_page_record(value, final=False):
    keys = {"path", "bytes", "sha256"}
    if final:
        keys.update(("allNativeInputsMatch", "finalMatchesNative"))
    require(isinstance(value, dict) and set(value) == keys
            and value.get("path") == LICENSE_PAGE
            and record_valid(value, MAX_LICENSE_PAGE, True), "license-page-record")
    if final:
        require(value["allNativeInputsMatch"] is True and value["finalMatchesNative"] is True,
                "complete-native-license-preservation-required")
    return {key: value[key] for key in ("path", "bytes", "sha256")}


def check_abi_license_binding(final, linked, original):
    expected = license_page_record(final, final=True)
    require(license_page_record(linked) == license_page_record(original) == expected,
            "abi-license-page-binding-differs")


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "duplicate-json-key")
        result[key] = value
    return result


def parse_json(data):
    try:
        value = json.loads(data, object_pairs_hook=unique_object,
                           parse_constant=lambda _: (_ for _ in ()).throw(Refusal("nonfinite-json")))
    except Refusal:
        raise
    except (ValueError, UnicodeError, RecursionError):
        raise Refusal("invalid-json") from None
    require(isinstance(value, dict), "json-object-required")
    return value


def json_bytes(value):
    return (json.dumps(value, indent=2, sort_keys=True, ensure_ascii=True,
                       allow_nan=False) + "\n").encode()


def utc():
    return dt.datetime.now(dt.timezone.utc).isoformat()


class Budget:
    def __init__(self, seconds=1800):
        self.end = time.monotonic() + seconds
        self.phase_end = self.end

    def phase(self, name, seconds):
        global PHASE
        PHASE = name
        self.phase_end = min(self.end, time.monotonic() + seconds)
        self.check()

    def check(self):
        require(time.monotonic() < min(self.end, self.phase_end), "phase-budget-exhausted")

    def timeout(self, maximum=20):
        self.check()
        return max(0.01, min(maximum, self.end - time.monotonic(),
                             self.phase_end - time.monotonic()))


def regular(path):
    info = path.lstat()
    require(stat.S_ISREG(info.st_mode) and not path.is_symlink(), "regular-file-required")
    return info


def read_small(path, maximum):
    require(regular(path).st_size <= maximum, "small-file-bound")
    with path.open("rb") as stream:
        data = stream.read(maximum + 1)
    require(len(data) <= maximum, "small-file-grew")
    return data


def file_record(path, budget):
    before = regular(path)
    digest = hashlib.sha256()
    size = 0
    with path.open("rb") as stream:
        while True:
            budget.check()
            chunk = stream.read(CHUNK)
            if not chunk:
                break
            size += len(chunk)
            require(size <= MAX_EXPANDED, "file-bound")
            digest.update(chunk)
    after = regular(path)
    require(size == before.st_size == after.st_size and before.st_ino == after.st_ino
            and before.st_mtime_ns == after.st_mtime_ns, "file-changed-during-read")
    return {"bytes": size, "sha256": digest.hexdigest()}


def free_space(root, additional):
    require(shutil.disk_usage(root).free >= additional + RESERVE, "insufficient-free-space")


def write_new(path, data):
    # Parent directories are below an exclusive mode-0700 root owned by this run.
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("xb") as stream:
        stream.write(data)
        stream.flush()
        os.fsync(stream.fileno())


def publish_new(temp, final):
    # Same-filesystem hard link is atomic and refuses an existing destination.
    # No overwrite-prone rename/replace fallback is permitted.
    os.link(temp, final, follow_symlinks=False)
    temp.unlink()
    fd = os.open(final.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def allowed_storage(url):
    try:
        parsed = urllib.parse.urlsplit(url)
        host = parsed.hostname or ""
        return (len(url) <= 16384 and not any(ord(c) < 33 or ord(c) > 126 for c in url)
                and parsed.scheme == "https" and parsed.port in (None, 443)
                and parsed.username is None and parsed.password is None and not parsed.fragment
                and (host.endswith(".blob.core.windows.net") or host.endswith(".githubusercontent.com")))
    except ValueError:
        return False


class GitHub:
    def __init__(self, token, root, budget):
        require(isinstance(token, str) and token and len(token) <= 4096
                and not any(c.isspace() for c in token), "github-token-required")
        self.token, self.root, self.budget = token, root, budget
        # No ambient proxy credentials, cookies, HTTP auth handler or automatic redirects.
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
        self.snapshots = {}

    def open(self, url, authenticated=False):
        headers = {"User-Agent": "Mouse-Gecko161-production-intake", "Accept-Encoding": "identity"}
        if authenticated:
            require(url.startswith("https://api.github.com/repos/" + REPOSITORY + "/"), "api-origin")
            headers.update(Authorization="Bearer " + self.token,
                           Accept="application/vnd.github+json", **{"X-GitHub-Api-Version": "2022-11-28"})
        else:
            require(allowed_storage(url), "storage-redirect-origin")
        request = urllib.request.Request(url, headers=headers, method="GET")
        try:
            return self.opener.open(request, timeout=self.budget.timeout())
        except urllib.error.HTTPError as error:
            # Return HTTP status/headers internally; never propagate URL-bearing exception text.
            return error

    def api(self, suffix, label):
        self.budget.phase("api-" + label, 60)
        url = "https://api.github.com/repos/" + REPOSITORY + suffix
        with self.open(url, True) as response:
            require(response.status == 200, "github-api-http-status")
            require(response.headers.get("Content-Encoding", "identity") == "identity", "api-encoding")
            chunks, size = [], 0
            while True:
                self.budget.check()
                data = response.read1(min(65536, 8 * MIB + 1 - size))
                if not data:
                    break
                size += len(data)
                require(size <= 8 * MIB, "api-response-bound")
                chunks.append(data)
        raw = b"".join(chunks)
        value = parse_json(raw)
        path = self.root / "api" / (label + ".json")
        write_new(path, raw)
        self.snapshots[label] = {"path": str(path.relative_to(self.root)), "bytes": len(raw),
                                 "sha256": hashlib.sha256(raw).hexdigest()}
        return value

    def archive(self, artifact, role):
        self.budget.phase("download-" + role, 900)
        free_space(self.root, artifact["sizeInBytes"])
        url = "https://api.github.com/repos/" + REPOSITORY + "/actions/artifacts/" + str(artifact["id"]) + "/zip"
        temp = self.root / "archives" / (role + ".zip.partial")
        final = self.root / "archives" / (role + ".zip")
        response = self.open(url, True)
        # The authenticated API must return an artifact redirect. A direct response is refused.
        with response:
            require(response.status in (301, 302, 303, 307, 308), "archive-api-redirect-required")
            location = response.headers.get("Location")
        require(isinstance(location, str) and allowed_storage(location), "archive-redirect")
        for _ in range(4):
            self.budget.check()
            response = self.open(location, False)
            if response.status not in (301, 302, 303, 307, 308):
                break
            with response:
                location = response.headers.get("Location")
            require(isinstance(location, str) and allowed_storage(location), "archive-storage-redirect")
        else:
            raise Refusal("archive-redirect-limit")
        digest, count, created = hashlib.sha256(), 0, False
        try:
            with response:
                require(response.status == 200, "archive-http-status")
                require(response.headers.get("Content-Encoding", "identity") == "identity", "archive-encoding")
                length = response.headers.get("Content-Length")
                require(length is None or (length.isdecimal() and int(length) == artifact["sizeInBytes"]),
                        "archive-content-length")
                temp.parent.mkdir(exist_ok=True)
                with temp.open("xb") as stream:
                    created = True
                    while True:
                        self.budget.check()
                        data = response.read1(min(CHUNK, artifact["sizeInBytes"] + 1 - count))
                        if not data:
                            break
                        count += len(data)
                        require(count <= artifact["sizeInBytes"], "archive-size-overrun")
                        stream.write(data)
                        digest.update(data)
                    require(count == artifact["sizeInBytes"], "archive-size-mismatch")
                    require(digest.hexdigest() == artifact["digest"][7:], "archive-sha256-mismatch")
                    stream.flush()
                    os.fsync(stream.fileno())
            publish_new(temp, final)
        finally:
            # A failed partial is never promoted or used. Existing verified archives remain evidence.
            if created and temp.exists():
                temp.unlink()
        return final, {"path": str(final.relative_to(self.root)), "bytes": count,
                       "sha256": digest.hexdigest()}


def zip_members(archive, maximum_files, maximum_total, maximum_member):
    items = archive.infolist()
    require(0 < len(items) <= maximum_files, "zip-entry-count")
    seen, files, total = set(), {}, 0
    for item in items:
        name = item.filename[:-1] if item.is_dir() else item.filename
        # '$' is legitimate in nested Java class names, and does not alter POSIX paths.
        require(item.orig_filename == item.filename and relative(name.replace("$", "_")), "unsafe-zip-name")
        require(name not in seen, "duplicate-zip-name")
        seen.add(name)
        mode = stat.S_IFMT(item.external_attr >> 16)
        require(mode in (0, stat.S_IFDIR if item.is_dir() else stat.S_IFREG), "zip-special-file")
        require(not item.flag_bits & 1 and item.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED),
                "zip-encryption-or-compression")
        require(integer(item.file_size, maximum_member, False)
                and integer(item.compress_size, MAX_ARCHIVE, False), "zip-member-size")
        if item.is_dir():
            require(item.file_size == 0, "zip-directory-data")
            continue
        files[name] = item
        total += item.file_size
        require(total <= maximum_total, "zip-expanded-bound")
    for name in seen:
        require(not any(str(p) in files for p in PurePosixPath(name).parents if str(p) != "."),
                "zip-file-directory-conflict")
    return files, total


def open_zip(path, maximum_files):
    """Bound the central directory BEFORE zipfile constructs all ZipInfo objects."""
    size = regular(path).st_size
    require(22 <= size <= MAX_ARCHIVE, "zip-container-bound")
    with path.open("rb") as stream:
        start = max(0, size - 65557)
        stream.seek(start)
        tail = stream.read(65557)
        offset = tail.rfind(b"PK\x05\x06")
        require(offset >= 0 and offset + 22 <= len(tail), "zip-end-record")
        end = struct.unpack_from("<4s4H2LH", tail, offset)
        _, disk, central_disk, disk_count, count, central_size, central_offset, comment = end
        require(offset + 22 + comment == len(tail) and disk == central_disk == 0,
                "zip-multidisk-or-trailing-data")
        boundary = start + offset
        has_sentinel = 0xffff in (disk_count, count) or 0xffffffff in (central_size, central_offset)
        locator = b""
        if boundary >= 20:
            stream.seek(boundary - 20)
            locator = stream.read(20)
        # Python also honors a ZIP64 locator when the ordinary counters are not sentinels.
        if has_sentinel or locator.startswith(b"PK\x06\x07"):
            require(len(locator) == 20 and locator.startswith(b"PK\x06\x07"), "zip64-locator")
            magic, locator_disk, position, disks = struct.unpack("<4sLQL", locator)
            require(magic == b"PK\x06\x07" and locator_disk == 0 and disks == 1
                    and position <= boundary - 76, "zip64-locator")
            stream.seek(position)
            raw = stream.read(56)
            require(len(raw) == 56, "zip64-end-record")
            (magic, record_size, _, _, disk, central_disk, disk_count, count,
             central_size, central_offset) = struct.unpack("<4sQ2H2L4Q", raw)
            require(magic == b"PK\x06\x06" and record_size == 44
                    and position + record_size + 12 == boundary - 20
                    and disk == central_disk == 0, "zip64-end-record")
            require(all(old == sentinel or old == new for old, sentinel, new in
                        ((end[3], 0xffff, disk_count), (end[4], 0xffff, count),
                         (end[5], 0xffffffff, central_size), (end[6], 0xffffffff, central_offset))),
                    "zip64-counter-disagreement")
            boundary = position
        require(0 < count == disk_count <= maximum_files and 0 < central_size <= 32 * MIB
                and central_offset + central_size == boundary, "zip-central-directory-bound")
        stream.seek(central_offset)
        central = stream.read(central_size)
        require(len(central) == central_size, "zip-central-directory-truncated")
    cursor, actual_count = 0, 0
    while cursor < len(central):
        require(actual_count < maximum_files and cursor + 46 <= len(central)
                and central[cursor:cursor + 4] == b"PK\x01\x02", "zip-central-entry")
        name_size, extra_size, comment_size = struct.unpack_from("<3H", central, cursor + 28)
        require(0 < name_size <= 1024, "zip-central-name-bound")
        cursor += 46 + name_size + extra_size + comment_size
        require(cursor <= len(central), "zip-central-entry-truncated")
        actual_count += 1
    require(actual_count == count, "zip-central-count-mismatch")
    return zipfile.ZipFile(path)


@contextlib.contextmanager
def open_license_omni(path, work, budget):
    """Read Mozilla's optimized layout without weakening ordinary archive checks.

    Validate the original duplicated directory/EOCD and every local range before
    appending a temporary standard directory view for Python's zip reader.
    Original member offsets and bytes are retained; the view is never published.
    """
    size = regular(path).st_size
    require(22 <= size <= MAX_OMNI, "license-omni-container-bound")
    with path.open("rb") as stream:
        stream.seek(max(0, size - 65557))
        tail = stream.read(65557)
        offset = tail.rfind(b"PK\x05\x06")
        require(offset >= 0 and offset + 22 <= len(tail), "license-omni-end-record")
        end = struct.unpack_from("<4s4H2LH", tail, offset)
        end_at = size - len(tail) + offset
        require(offset + 22 + end[7] == len(tail), "license-omni-trailing-data")
        optimized = end[6] == 4 and end[6] + end[5] != end_at
        if not optimized:
            with open_zip(path, 20000) as archive:
                yield archive
            return
        require(end[1] == end[2] == 0 and end[3] == end[4]
                and 0 < end[4] <= 20000 and 0 < end[5] <= 16 * MIB and end[7] == 0,
                "license-omni-optimized-counts")
        lower, upper = 4 + end[5] + 22, end_at
        require(lower < upper, "license-omni-local-bounds")
        stream.seek(4 + end[5])
        require(stream.read(22) == struct.pack("<4s4H2LH", *end), "license-omni-end-copy")
        stream.seek(0)
        require(lower <= struct.unpack("<L", stream.read(4))[0] <= upper,
                "license-omni-preload-bound")
        stream.seek(upper - 20)
        require(stream.read(4) != b"PK\x06\x07", "license-omni-zip64-refused")
        stream.seek(4)
        central = stream.read(end[5])
        require(len(central) == end[5], "license-omni-central-truncated")
        cursor, expanded, ranges, mapping = 0, 0, [], []
        for _ in range(end[4]):
            budget.check()
            require(cursor + 46 <= len(central), "license-omni-central-entry")
            row = struct.unpack_from("<4s6H3L5H2L", central, cursor)
            (magic, _, needed, flags, method, _, _, crc, compressed, unpacked,
             name_size, extra_size, comment_size, disk, _, _, local_at) = row
            next_at = cursor + 46 + name_size + extra_size + comment_size
            require(magic == b"PK\x01\x02" and needed < 45 and disk == 0
                    and not flags & ~0x080E and method in (0, 8)
                    and 0 < name_size <= 1024 and next_at <= len(central)
                    and compressed <= MAX_OMNI and unpacked <= MAX_OMNI
                    and (method != 0 or compressed == unpacked), "license-omni-entry-policy")
            name = central[cursor + 46:cursor + 46 + name_size]
            extra = central[cursor + 46 + name_size:cursor + 46 + name_size + extra_size]
            position = 0
            while position < len(extra):
                require(position + 4 <= len(extra), "license-omni-extra-truncated")
                kind, length = struct.unpack_from("<HH", extra, position)
                require(kind != 1 and position + 4 + length <= len(extra), "license-omni-zip64-extra")
                position += 4 + length
            expanded += unpacked
            require(expanded <= 512 * MIB and lower <= local_at < upper,
                    "license-omni-expanded-or-offset")
            stream.seek(local_at)
            raw = stream.read(30)
            require(len(raw) == 30, "license-omni-local-truncated")
            local = struct.unpack("<4s5H3L2H", raw)
            require(local[0] == b"PK\x03\x04" and local[2] == flags and local[3] == method
                    and local[9] == name_size and local_at + 30 + name_size + local[10] <= upper,
                    "license-omni-local-header")
            require(stream.read(name_size) == name, "license-omni-local-name")
            extra = stream.read(local[10]); position = 0
            while position < len(extra):
                require(position + 4 <= len(extra), "license-omni-extra-truncated")
                kind, length = struct.unpack_from("<HH", extra, position)
                require(kind != 1 and position + 4 + length <= len(extra), "license-omni-zip64-extra")
                position += 4 + length
            data_end = local_at + 30 + name_size + local[10] + compressed
            require(data_end <= upper, "license-omni-data-range")
            if flags & 8:
                require(local[6] in (0, crc) and local[7] in (0, compressed)
                        and local[8] in (0, unpacked), "license-omni-descriptor-sizes")
                stream.seek(data_end)
                descriptor = stream.read(min(16, upper - data_end))
                expected = struct.pack("<3L", crc, compressed, unpacked)
                if descriptor.startswith(b"PK\x07\x08" + expected):
                    data_end += 16
                else:
                    require(descriptor.startswith(expected), "license-omni-descriptor")
                    data_end += 12
            else:
                require(local[6:9] == (crc, compressed, unpacked), "license-omni-local-sizes")
            ranges.append((local_at, data_end))
            mapping.append((local_at, unpacked, compressed))
            cursor = next_at
        require(cursor == len(central), "license-omni-central-tail")
        ranges.sort()
        require(all(a[1] <= b[0] for a, b in zip(ranges, ranges[1:])), "license-omni-overlap")
    with tempfile.TemporaryDirectory(prefix="license-omni-view-", dir=work) as temporary:
        view = Path(temporary) / "omni.zip"
        free_space(work, size + len(central) + 22)
        with path.open("rb") as source, view.open("xb") as output:
            count = 0
            while chunk := source.read(CHUNK):
                budget.check(); count += len(chunk)
                require(count <= size, "license-omni-grew")
                output.write(chunk)
            require(count == size, "license-omni-truncated")
            output.write(central)
            adjusted = list(end); adjusted[6] = size
            output.write(struct.pack("<4s4H2LH", *adjusted))
        with open_zip(view, 20000) as archive:
            require([(i.header_offset, i.file_size, i.compress_size) for i in archive.infolist()] == mapping,
                    "license-omni-reader-mapping")
            yield archive


def verify_license_page(omni, declared, inspection, budget):
    expected = license_page_record(declared, final=True)
    with open_license_omni(omni, inspection, budget) as archive:
        entries, _ = zip_members(archive, 20000, 512 * MIB, MAX_OMNI)
        require(LICENSE_PAGE in entries, "complete-license-page-missing")
        entry = entries[LICENSE_PAGE]
        require(0 < entry.file_size <= MAX_LICENSE_PAGE, "license-page-bound")
        digest, size = hashlib.sha256(), 0
        with archive.open(entry) as stream:
            while chunk := stream.read(CHUNK):
                budget.check(); size += len(chunk)
                require(size <= entry.file_size, "license-page-overrun")
                digest.update(chunk)
        actual = {"path": LICENSE_PAGE, "bytes": size, "sha256": digest.hexdigest()}
        require(size == entry.file_size and actual == expected, "final-license-page-differs-from-native-inputs")
    return {**actual, "allNativeInputsMatch": True, "finalMatchesNative": True,
            "actualHtmlReadAndCrcVerified": True}


def extract_zip(archive_path, target, budget, maximum_files=8192):
    budget.phase("extract-" + target.name, 300)
    require(not target.exists(), "fresh-extraction-required")
    with open_zip(archive_path, maximum_files) as archive:
        files, total = zip_members(archive, maximum_files, MAX_EXPANDED, MAX_ARCHIVE)
        free_space(target.parent, total)
        target.mkdir(mode=0o700)
        inventory = {}
        for name, item in files.items():
            budget.check()
            destination = target / name
            destination.parent.mkdir(parents=True, exist_ok=True)
            digest, size = hashlib.sha256(), 0
            with archive.open(item) as source, destination.open("xb") as stream:
                while True:
                    budget.check()
                    data = source.read(CHUNK)
                    if not data:
                        break
                    size += len(data)
                    require(size <= item.file_size, "zip-member-overrun")
                    digest.update(data)
                    stream.write(data)
                require(size == item.file_size, "zip-member-truncation")
            # Reading each member through EOF has checked zipfile's CRC, not just central-directory sizes.
            inventory[name] = {"bytes": size, "sha256": digest.hexdigest()}
    return inventory


def xml_document(path):
    data = read_small(path, 2 * MIB)
    # Gradle's repository metadata is UTF-8. Reject alternate encodings that could
    # otherwise conceal a DTD from a byte-string check; no external entities.
    try:
        text = data.decode("utf-8-sig")
    except UnicodeError:
        raise Refusal("xml-utf8-required") from None
    require("\x00" not in text and "<!DOCTYPE" not in text.upper() and "<!ENTITY" not in text.upper(),
            "xml-dtd-refused")
    try:
        root = ET.fromstring(text)
    except ET.ParseError:
        raise Refusal("invalid-xml") from None
    # POM uses the standard namespace, Maven metadata generally has no namespace.
    for element in root.iter():
        if element.tag.startswith("{"):
            namespace, local = element.tag[1:].split("}", 1)
            require(namespace == "http://maven.apache.org/POM/4.0.0", "unexpected-xml-namespace")
            element.tag = local
    return root


def xml_text(root, path, required=True):
    values = root.findall(path)
    require(len(values) == (1 if required else min(1, len(values))), "xml-field-cardinality")
    if not values:
        return None
    require(not list(values[0]), "xml-text-field")
    return (values[0].text or "").strip()


def coordinate_value(value):
    return (isinstance(value, str) and COORD_RE.fullmatch(value) is not None
            and ".." not in value and not value.startswith("latest."))


ABIS = ("arm64-v8a", "armeabi-v7a", "x86_64")
ABI_JOBS = {"armeabi-v7a": "native_armv7", "arm64-v8a": "native_arm64", "x86_64": "native_x86_64"}
EXPECTED_JOBS = {"identity", "package", *ABI_JOBS.values()}
REFERENCE = "56523d3b98cf09a127e7ea019c674cf951d85182fd534143d3079b5344be637b"
MANIFEST_SCHEMA = "mouse-gecko161-production-producer/v1"
INTAKE_SCHEMA = "mouse-gecko161-production-intake/v1"


def phase_results(value):
    names = {"configure", "dependency-preflight", "build", "stage-package", "publish"}
    require(isinstance(value, dict) and names <= set(value), "required-producer-phases")
    for name in names:
        row = value[name]
        require(isinstance(row, dict) and row.get("finished") is True
                and type(row.get("exitCode")) is int and row["exitCode"] == 0
                and type(row.get("elapsedSeconds")) in (int, float)
                and 0 <= row["elapsedSeconds"] <= 24 * 3600, "producer-phase-not-success")


def producer_identity(value, pin):
    producer = pin["producer"]
    require(value.get("recipeCommit") == producer["source"]
            and value.get("runId") == producer["runId"]
            and value.get("attempt") == producer["attempt"]
            and value.get("buildId") == pin["buildId"]
            and value.get("upstreamCommit") == UPSTREAM
            and value.get("upstreamTree") == UPSTREAM_TREE
            and value.get("patchSha256") == PATCH, "producer-manifest-identity")


def resolved_configuration(value, native):
    require(isinstance(value, dict), "normalized-production-config-required")
    expected = {"COMPILE_ENVIRONMENT": native, "MOZ_ARTIFACT_BUILDS": not native, "PKG_STRIP": native,
                "MOZILLA_OFFICIAL": True, "MOZ_OFFICIAL_BRANDING": True, "MOZ_REQUIRE_SIGNING": False,
                "MOZ_CRASHREPORTER": True, "MOZ_DEBUG": False, "MOZ_ANDROID_DEBUGGABLE": False,
                "MOZ_UPDATE_CHANNEL": "release", "MOZ_ANDROID_MIN_SDK_VERSION": 26,
                "MOZ_ANDROID_CONTENT_SERVICE_COUNT": 40}
    require(all(type(value.get(k)) is type(expected_value) and value[k] == expected_value
                for k, expected_value in expected.items()), "normalized-production-config-mismatch")
    architectures = value.get("MOZ_ANDROID_FAT_AAR_ARCHITECTURES")
    require(isinstance(architectures, list) and
            (architectures == [] if native else len(architectures) == 3 and set(architectures) == set(ABIS)),
            "production-native-fat-architecture-mode")


def pin_input(path, expected_sha):
    require(path.is_absolute() and path == path.resolve(strict=True), "pin-canonical-path")
    require(sha(expected_sha), "pin-sha256-required")
    raw = read_small(path, MIB)
    require(hashlib.sha256(raw).hexdigest() == expected_sha, "pin-sha256-mismatch")
    value = parse_json(raw)
    require(set(value) == {"schema", "releaseCandidate", "fullAcceptance", "producer", "buildId",
                           "upstreamCommit", "upstreamTree", "patchSha256", "manifest", "artifacts"}
            and value["schema"] == "mouse-gecko161-production-pin/v1"
            and value["releaseCandidate"] is True and value["fullAcceptance"] is False,
            "production-pin-schema")
    p = value["producer"]
    require(isinstance(p, dict) and set(p) == {"repository", "source", "runId", "attempt", "jobId",
                                             "workflowPath", "branch", "jobName"}
            and p["repository"] == REPOSITORY and p["workflowPath"] == WORKFLOW
            and p["branch"] == "mouse/android63-gecko-production" and p["jobName"] == "package"
            and isinstance(p["source"], str) and re.fullmatch(r"[0-9a-f]{40}", p["source"])
            and all(integer(p[k]) for k in ("runId", "attempt", "jobId")), "production-pin-incomplete")
    require(isinstance(value["buildId"], str) and re.fullmatch(r"[0-9]{14}", value["buildId"])
            and value["buildId"] != "20261118180411", "new-common-buildid-required")
    require(value["upstreamCommit"] == UPSTREAM and value["upstreamTree"] == UPSTREAM_TREE
            and value["patchSha256"] == PATCH and record_valid(value["manifest"], 8 * MIB, True),
            "pinned-production-source-or-manifest")
    artifacts = value["artifacts"]
    require(isinstance(artifacts, dict) and set(artifacts) == {"package", "evidence"}, "production-artifact-roles")
    for role, prefix in (("package", "mouse-gecko161-rgba-production-"),
                         ("evidence", "mouse-gecko161-rgba-production-evidence-")):
        a = artifacts[role]
        require(isinstance(a, dict) and set(a) == {"id", "name", "sizeInBytes", "digest"}
                and integer(a["id"]) and integer(a["sizeInBytes"], MAX_ARCHIVE)
                and a["name"] == prefix + str(p["runId"]) + "-" + str(p["attempt"])
                and isinstance(a["digest"], str) and a["digest"].startswith("sha256:")
                and sha(a["digest"][7:]), "production-artifact-pin-incomplete")
    require(artifacts["package"]["id"] != artifacts["evidence"]["id"], "duplicate-production-artifact")
    return value, raw


def validate_run(value, p):
    require(value.get("id") == p["runId"] and value.get("run_attempt") == p["attempt"]
            and value.get("head_sha") == p["source"] and value.get("path") == WORKFLOW
            and value.get("head_branch") == p["branch"]
            and value.get("status") == "completed" and value.get("conclusion") == "success"
            and value.get("repository", {}).get("full_name") == REPOSITORY
            and value.get("head_repository", {}).get("full_name") == REPOSITORY,
            "producer-run-not-exact-success")


def validate_job(value, p, name):
    require(integer(value.get("id")) and value.get("run_id") == p["runId"]
            and value.get("run_attempt") == p["attempt"] and value.get("head_sha") == p["source"]
            and value.get("name") == name and value.get("status") == "completed"
            and value.get("conclusion") == "success"
            and isinstance(value.get("started_at"), str) and isinstance(value.get("completed_at"), str),
            "producer-job-not-exact-success")
    if name == "package":
        require(value["id"] == p["jobId"], "package-job-pin-mismatch")


def validate_artifact(value, expected, p, job):
    require(all(value.get(k) == expected[k] for k in ("id", "name", "digest"))
            and value.get("size_in_bytes") == expected["sizeInBytes"]
            and value.get("expired") is False
            and value.get("workflow_run", {}).get("id") == p["runId"]
            and value.get("workflow_run", {}).get("head_sha") == p["source"]
            and isinstance(value.get("created_at"), str) and isinstance(value.get("updated_at"), str)
            and job["started_at"] <= value["created_at"] <= value["updated_at"] <= job["completed_at"],
            "artifact-api-pin-job-time-mismatch")


def api_provenance(client, pin):
    p = pin["producer"]; base = "/actions/runs/" + str(p["runId"])
    validate_run(client.api(base, "run-current"), p)
    validate_run(client.api(base + "/attempts/" + str(p["attempt"]), "run-attempt"), p)
    rows = client.api(base + "/attempts/" + str(p["attempt"]) + "/jobs?per_page=100", "attempt-jobs")
    require(rows.get("total_count") == 5 and isinstance(rows.get("jobs"), list)
            and len(rows["jobs"]) == 5 and {j.get("name") for j in rows["jobs"]} == EXPECTED_JOBS,
            "exact-five-producer-jobs-required")
    jobs = {row["name"]: row for row in rows["jobs"]}
    for name, row in jobs.items():
        validate_job(row, p, name)
    package_job = client.api("/actions/jobs/" + str(p["jobId"]), "package-job")
    validate_job(package_job, p, "package")
    require(package_job["id"] == jobs["package"]["id"], "package-job-list-mismatch")
    listed = client.api(base + "/artifacts?per_page=100", "run-artifacts")
    require(integer(listed.get("total_count"), 100, False) and isinstance(listed.get("artifacts"), list)
            and listed["total_count"] == len(listed["artifacts"]), "artifact-pagination-or-bound")
    for role, expected in pin["artifacts"].items():
        matches = [a for a in listed["artifacts"] if a.get("name") == expected["name"]]
        require(len(matches) == 1, "artifact-name-not-unique")
        validate_artifact(matches[0], expected, p, package_job)
        validate_artifact(client.api("/actions/artifacts/" + str(expected["id"]), "artifact-" + role),
                          expected, p, package_job)
    return jobs, listed["artifacts"]


def exact_inventory(value, maximum_files=20000):
    require(isinstance(value, dict) and 0 < len(value) <= maximum_files
            and all(relative(n) and record_valid(v) for n, v in value.items()), "complete-inventory-required")
    return {n: {k: v[k] for k in ("bytes", "sha256")} for n, v in value.items()}


def check_manifest(pin, package, evidence, package_files, evidence_files, client, jobs, listed):
    raw = read_small(package / "producer-manifest.json", 8 * MIB)
    require({"bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()} == pin["manifest"],
            "producer-manifest-pin-mismatch")
    require(raw == read_small(evidence / "producer-manifest.json", 8 * MIB), "manifest-evidence-mirror-mismatch")
    value = parse_json(raw); producer_identity(value, pin)
    require(value.get("schema") == MANIFEST_SCHEMA and value.get("workflowPath") == WORKFLOW
            and value.get("job") == "package" and value.get("diagnosticOnly") is False
            and value.get("releaseCandidate") is True and value.get("fullAcceptance") is False
            and value.get("runtimeVerified") is False and value.get("productionParityVerified") is False
            and value.get("signingPerformed") is False and value.get("sourceBuildsComplete") is True
            and value.get("referenceAarSha256") == REFERENCE
            and isinstance(value.get("nativeAbis"), list) and len(value["nativeAbis"]) == 3
            and set(value["nativeAbis"]) == set(ABIS), "production-manifest-scope")
    license_page_record(value.get("licensePage"), final=True)
    phase_results(value.get("phaseResults"))
    resolved_configuration(value.get("resolvedConfig"), False)
    packaging = value.get("packaging")
    expected_packaging = {"artifactMode": True, "compatibilityCheck": True, "compileEnvironment": False,
                          "customNativeRewrites": False, "explicitLocalArchives": True,
                          "nativeCompilation": False, "seedAbi": "armeabi-v7a",
                          "stagePackageCompleted": True, "upstreamStripRequested": True,
                          "upstreamStripScope": "native-inputs", "finalStageStripRequested": False,
                          "nativeInputsPrestripped": True, "finalNativeBytesMatchInputs": True}
    require(isinstance(packaging, dict) and all(type(packaging.get(k)) is type(v) and packaging.get(k) == v
                                               for k, v in expected_packaging.items()), "production-packaging-contract")
    maven = value.get("maven")
    require(isinstance(maven, dict) and maven.get("groupId") == "black.mouse.geckoview"
            and maven.get("artifactId") == "geckoview-rgba"
            and maven.get("version") == "161.0." + pin["buildId"] + "-mouse-rgba1", "custom-production-coordinate")
    files = exact_inventory(maven.get("files"), 4096)
    require(all(n.startswith("maven/") for n in files)
            and set(package_files) == {"producer-manifest.json", *files}
            and all(package_files[n] == row for n, row in files.items()), "whole-maven-package-inventory")
    for kind, suffix in (("aar", ".aar"), ("pom", ".pom"), ("module", ".module")):
        name = maven.get(kind)
        require(relative(name) and name in files and name.endswith(suffix)
                and len([n for n in files if n.endswith(suffix)]) == 1, "single-production-maven-main-files")
    rows = value.get("abiInputs")
    require(isinstance(rows, dict) and set(rows) == set(ABIS), "all-three-abi-inputs-required")
    ids = set()
    for abi, row in rows.items():
        require(isinstance(row, dict) and row.get("recipeCommit") == pin["producer"]["source"]
                and row.get("runId") == pin["producer"]["runId"] and row.get("attempt") == pin["producer"]["attempt"]
                and row.get("buildId") == pin["buildId"] and row.get("compiled") is True
                and row.get("stagePackageCompleted") is True and integer(row.get("artifactId"))
                and row["artifactId"] not in ids and isinstance(row.get("artifactName"), str)
                and isinstance(row.get("artifactDigest"), str) and row["artifactDigest"].startswith("sha256:")
                and sha(row["artifactDigest"][7:]) and record_valid(row.get("manifest"), 8 * MIB, True)
                and record_valid(row.get("targetMaven"), MAX_ARCHIVE, True)
                and isinstance(row.get("aar"), dict) and relative(row["aar"].get("path"))
                and record_valid(row["aar"], MAX_ARCHIVE, True), "abi-input-record")
        ids.add(row["artifactId"])
        path = "abi-inputs/" + abi + "/abi-manifest.json"
        require(evidence_files.get(path) == row["manifest"], "abi-manifest-original-bytes")
        original = parse_json(read_small(evidence / path, 8 * MIB)); producer_identity(original, pin)
        require(original.get("schema") == "mouse-gecko161-production-abi/v1"
                and original.get("job") == ABI_JOBS[abi] and original.get("abi") == abi
                and original.get("workflowPath") == WORKFLOW and original.get("fullAcceptance") is False
                and original.get("runtimeVerified") is False
                and original.get("compiled") is True and original.get("stagePackageCompleted") is True
                and sha(original.get("sharedConfigSha256")) and original.get("targetMaven") == row["targetMaven"]
                and isinstance(original.get("maven"), dict) and original["maven"].get("aar") == row["aar"]["path"],
                "original-abi-manifest-contract")
        check_abi_license_binding(value["licensePage"], row.get("licensePage"), original.get("licensePage"))
        phase_results(original.get("phaseResults"))
        resolved_configuration(original.get("resolvedConfig"), True)
        original_files = exact_inventory(original["maven"].get("files"), 4096)
        require(original_files.get(row["aar"]["path"]) == {k: row["aar"][k] for k in ("bytes", "sha256")},
                "abi-aar-maven-binding")
        originals = original.get("aarMembers")
        require(isinstance(originals, list) and 0 < len(originals) <= 20000, "original-abi-aar-members")
        native_originals = {}
        for item in originals:
            require(isinstance(item, dict) and relative(item.get("name")) and record_valid(item),
                    "original-abi-aar-member-record")
            if item["name"].startswith("jni/"):
                require(item["name"].startswith("jni/" + abi + "/") and item["name"] not in native_originals,
                        "foreign-or-duplicate-native-abi-member")
                native_originals[item["name"]] = {k: item[k] for k in ("bytes", "sha256")}
        final_members = value.get("aarMembers")
        require(isinstance(final_members, list), "final-aar-members-required")
        native_final = {item["name"]: {k: item[k] for k in ("bytes", "sha256")} for item in final_members
                        if isinstance(item, dict) and isinstance(item.get("name"), str)
                        and item["name"].startswith("jni/" + abi + "/")}
        require(native_originals and native_originals == native_final, "native-bytes-differ-from-source-built-abi")
        matches = [a for a in listed if a.get("id") == row["artifactId"] and a.get("name") == row["artifactName"]]
        require(len(matches) == 1 and integer(matches[0].get("size_in_bytes"), MAX_ARCHIVE), "abi-artifact-api-identity")
        expected = {"id": row["artifactId"], "name": row["artifactName"],
                    "digest": row["artifactDigest"], "sizeInBytes": matches[0]["size_in_bytes"]}
        validate_artifact(matches[0], expected, pin["producer"], jobs[ABI_JOBS[abi]])
        validate_artifact(client.api("/actions/artifacts/" + str(row["artifactId"]), "abi-artifact-" + abi),
                          expected, pin["producer"], jobs[ABI_JOBS[abi]])
    require(len({parse_json(read_small(evidence / ("abi-inputs/" + abi + "/abi-manifest.json"), 8 * MIB))[
        "sharedConfigSha256"] for abi in ABIS}) == 1, "abi-shared-configuration-differs")
    public = value.get("publicConstants")
    require(isinstance(public, dict) and public.get("path") == "public-constants.json"
            and record_valid(public, 2 * MIB, True)
            and evidence_files.get(public["path"]) == {k: public[k] for k in ("bytes", "sha256")},
            "original-filtered-public-constants-binding")
    return value, files


def maven_metadata(package, files, manifest, budget):
    maven = manifest["maven"]; build_id = manifest["buildId"]
    coordinate = {"group": maven["groupId"], "artifact": maven["artifactId"], "version": maven["version"]}
    parent = PurePosixPath(maven["aar"]).parent
    require(str(parent) == "maven/" + coordinate["group"].replace(".", "/") + "/" +
            coordinate["artifact"] + "/" + coordinate["version"], "maven-coordinate-directory")
    stem = coordinate["artifact"] + "-" + coordinate["version"]
    require(maven["aar"] == str(parent / (stem + ".aar"))
            and maven["pom"] == str(parent / (stem + ".pom"))
            and maven["module"] == str(parent / (stem + ".module")), "literal-release-maven-filenames")
    pom = xml_document(package / maven["pom"])
    require(pom.tag == "project" and xml_text(pom, "modelVersion") == "4.0.0"
            and xml_text(pom, "packaging") == "aar"
            and all(xml_text(pom, key) == coordinate[name] for key, name in
                    (("groupId", "group"), ("artifactId", "artifact"), ("version", "version"))),
            "production-pom-coordinate")
    module = parse_json(read_small(package / maven["module"], 4 * MIB))
    c = module.get("component", {})
    require(module.get("formatVersion") == "1.1" and c.get("group") == coordinate["group"]
            and c.get("module") == coordinate["artifact"] and c.get("version") == coordinate["version"],
            "production-gradle-coordinate")
    variants = module.get("variants")
    require(isinstance(variants, list) and 0 < len(variants) <= 64, "production-gradle-variants")
    checked = []; aar_seen = False
    for variant in variants:
        require(isinstance(variant, dict) and "available-at" not in variant, "external-gradle-variant-refused")
        declared = variant.get("files", [])
        require(isinstance(declared, list) and len(declared) <= 32, "variant-files-bound")
        for row in declared:
            require(isinstance(row, dict) and relative(row.get("name")) and "/" not in row["name"]
                    and relative(row.get("url")) and "/" not in row["url"], "variant-relative-file")
            path = str(parent / row["url"])
            require(path in files and row.get("size") == files[path]["bytes"]
                    and row.get("sha256") == files[path]["sha256"], "variant-file-size-sha")
            for algorithm in ("sha512", "sha1", "md5"):
                if algorithm in row:
                    digest = hashlib.new(algorithm)
                    with (package / path).open("rb") as stream:
                        while chunk := stream.read(CHUNK):
                            budget.check(); digest.update(chunk)
                    require(digest.hexdigest() == row[algorithm], "variant-secondary-digest")
            aar_seen |= path == maven["aar"]
            checked.append({"variant": variant.get("name"), "path": path, **files[path]})
    require(aar_seen, "whole-aar-not-in-gradle-variants")
    for name in files:
        algorithm = PurePosixPath(name).suffix[1:]
        if algorithm not in ("md5", "sha1", "sha256", "sha512"):
            continue
        target = name[:-(len(algorithm) + 1)]
        require(target in files, "orphan-maven-checksum")
        digest = hashlib.new(algorithm)
        with (package / target).open("rb") as stream:
            while chunk := stream.read(CHUNK):
                budget.check(); digest.update(chunk)
        require(read_small(package / name, 1024).decode("ascii").strip() == digest.hexdigest(),
                "maven-checksum-mismatch")
    return coordinate, {"pom": maven["pom"], "module": maven["module"], "variantFiles": checked}


def native_identity(name, first):
    parts = PurePosixPath(name).parts
    require(len(parts) == 3 and parts[0] in ("jni", "lib") and parts[1] in ABIS
            and re.fullmatch(r"[A-Za-z0-9_.+-]+[.]so", parts[2]), "native-library-path")
    elf_class, machine = {"armeabi-v7a": (1, 40), "arm64-v8a": (2, 183), "x86_64": (2, 62)}[parts[1]]
    require(len(first) >= 64 and first[:4] == b"\x7fELF" and first[4] == elf_class and first[5] == 1
            and struct.unpack_from("<H", first, 18)[0] == machine, "native-elf-abi")
    return parts[1]


def verify_whole_aar(package, manifest, inspection, budget):
    budget.phase("verify-whole-production-aar", 600)
    expected = {}
    members = manifest.get("aarMembers")
    require(isinstance(members, list) and 0 < len(members) <= 20000, "complete-aar-member-list")
    for row in members:
        require(isinstance(row, dict) and relative(row.get("name")) and record_valid(row)
                and row["name"] not in expected, "aar-member-record")
        expected[row["name"]] = {k: row[k] for k in ("bytes", "sha256")}
    actual = {}; native = {}; classes = None
    inspection.mkdir()
    with open_zip(package / manifest["maven"]["aar"], 20000) as archive:
        entries, _ = zip_members(archive, 20000, 8 * GIB, 2 * GIB)
        require(set(entries) == set(expected)
                and {"classes.jar", "AndroidManifest.xml", "assets/omni.ja"} <= set(entries),
                "whole-production-aar-member-set")
        for name, entry in entries.items():
            digest = hashlib.sha256(); size = 0; first = b""
            with archive.open(entry) as stream:
                while chunk := stream.read(CHUNK):
                    budget.check(); size += len(chunk)
                    require(size <= entry.file_size, "aar-member-size-overrun")
                    if not first: first = chunk[:64]
                    digest.update(chunk)
            actual[name] = {"bytes": size, "sha256": digest.hexdigest()}
            require(size == entry.file_size and actual[name] == expected[name], "aar-original-member-mismatch")
            if name.startswith("jni/"):
                require(name.endswith(".so"), "unexpected-jni-member")
                native_identity(name, first); native[name] = actual[name]
        require({name.split("/")[1] for name in native} == set(ABIS)
                and all("jni/" + abi + "/libxul.so" in native for abi in ABIS), "all-three-engine-abis-required")
        require(entries["classes.jar"].file_size <= 32 * MIB, "classes-jar-bound")
        classes = archive.read(entries["classes.jar"])
        require(0 < entries["assets/omni.ja"].file_size <= MAX_OMNI, "license-omni-container-bound")
        with tempfile.TemporaryDirectory(prefix="license-page-", dir=inspection) as temporary:
            temporary = Path(temporary); omni = temporary / "omni.ja"
            free_space(temporary, entries["assets/omni.ja"].file_size)
            size, digest = 0, hashlib.sha256()
            with archive.open(entries["assets/omni.ja"]) as stream, omni.open("xb") as output:
                while chunk := stream.read(CHUNK):
                    budget.check(); size += len(chunk)
                    require(size <= MAX_OMNI, "license-omni-copy-bound")
                    output.write(chunk); digest.update(chunk)
            require({"bytes": size, "sha256": digest.hexdigest()} == actual["assets/omni.ja"],
                    "license-omni-original-byte-binding")
            license_page = verify_license_page(omni, manifest.get("licensePage"), temporary, budget)
    jar = inspection / "classes.jar"; write_new(jar, classes)
    class_name = "org/mozilla/geckoview/BuildConfig.class"
    with open_zip(jar, 20000) as archive:
        entries, _ = zip_members(archive, 20000, 128 * MIB, 32 * MIB)
        require(class_name in entries and entries[class_name].file_size <= MIB, "packaged-buildconfig")
        raw = archive.read(entries[class_name])
        require(raw.startswith(b"\xca\xfe\xba\xbe"), "buildconfig-class-magic")
        write_new(inspection / class_name, raw)
    javap = shutil.which("javap"); require(javap is not None, "java17-javap-required")
    env = {"PATH": os.environ.get("PATH", ""), "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8"}
    version = subprocess.run([javap, "-version"], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                             stderr=subprocess.PIPE, timeout=budget.timeout(20), env=env, check=False)
    require(version.returncode == 0 and re.fullmatch(rb"17(?:\.[0-9]+)*(?:[+\-][A-Za-z0-9._+-]+)?\s*",
                                                    version.stdout), "java17-javap-required")
    # Keep original binary class bytes, but never retain decoded non-whitelisted
    # constants in sidecars. The temporary disassembly is removed even on refusal.
    with tempfile.TemporaryDirectory(prefix="public-constants-", dir=inspection) as temporary:
        output = Path(temporary) / "BuildConfig.javap.txt"
        with output.open("xb") as stream:
            result = subprocess.run([javap, "-constants", "-p", "-classpath", str(inspection),
                                     "org.mozilla.geckoview.BuildConfig"], stdin=subprocess.DEVNULL,
                                    stdout=stream, stderr=subprocess.STDOUT, timeout=budget.timeout(30), env=env)
        require(result.returncode == 0, "buildconfig-disassembly-failed")
        decoded = read_small(output, 2 * MIB)
        disassembly_record = {"bytes": len(decoded), "sha256": hashlib.sha256(decoded).hexdigest()}
        text = decoded.decode("utf-8")
    required = {"MOZ_APP_BUILDID": manifest["buildId"], "MOZILLA_VERSION": "161.0",
                "MOZ_APP_VERSION": "161.0", "GRE_MILESTONE": "161.0", "MIN_SDK_VERSION": 26,
                "MOZ_ANDROID_CONTENT_SERVICE_COUNT": 40, "MOZILLA_OFFICIAL": True,
                "MOZ_UPDATE_CHANNEL": "release", "DEBUG_BUILD": False, "NIGHTLY_BUILD": False,
                "RELEASE_OR_BETA": True, "MOZ_CRASHREPORTER": True, "MOZ_CODE_COVERAGE": False}
    observed = {}
    for name, expected_value in required.items():
        rows = re.findall(r'(?m)^\s*public static final (?:java\.lang\.String|boolean|int) ' +
                          re.escape(name) + r' = ("[^"\r\n]*"|true|false|[0-9]+);\s*$', text)
        require(len(rows) == 1, "packaged-production-constant-missing")
        value = json.loads(rows[0])
        require(type(value) is type(expected_value) and value == expected_value, "packaged-production-constant-mismatch")
        observed[name] = value
    public_constants = inspection / "BuildConfig.public-constants.json"
    write_new(public_constants, json_bytes(observed))
    return {"nativeMembers": native, "aarMemberCount": len(actual), "allMemberCrcAndSha256Verified": True,
            "licensePage": license_page,
            "buildConfig": observed, "classesJar": actual["classes.jar"],
            "javapVersion": version.stdout.decode("ascii").strip(), "javapOutput": disassembly_record,
            "publicConstants": file_record(public_constants, budget),
            "rawDecodedOutputRetained": False, "targetCodeExecuted": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pin", type=Path, required=True)
    parser.add_argument("--pin-sha256", required=True)
    parser.add_argument("--output-root", type=Path, required=True)
    args = parser.parse_args(); os.umask(0o077); budget = Budget()
    pin, pin_raw = pin_input(args.pin, args.pin_sha256)
    root = args.output_root
    require(root.is_absolute() and relative(root.name) and "/" not in root.name
            and root.parent == root.parent.resolve(strict=True) and not root.exists() and not root.is_symlink(),
            "new-canonical-output-root")
    free_space(root.parent, sum(a["sizeInBytes"] for a in pin["artifacts"].values()))
    token = os.environ.get("GITHUB_TOKEN"); require(token is not None and token != "", "github-token-required")
    root.mkdir(mode=0o700); write_new(root / "producer-pin.json", pin_raw)
    client = GitHub(token, root, budget); jobs, listed = api_provenance(client, pin)
    archives = {}; archive_records = {}
    for role in ("package", "evidence"):
        archives[role], archive_records[role] = client.archive(pin["artifacts"][role], role)
    (root / "extracted").mkdir()
    package = root / "extracted/package"; evidence = root / "extracted/evidence"
    package_files = extract_zip(archives["package"], package, budget, maximum_files=4096)
    evidence_files = extract_zip(archives["evidence"], evidence, budget)
    manifest, maven_files = check_manifest(pin, package, evidence, package_files, evidence_files, client, jobs, listed)
    coordinate, metadata = maven_metadata(package, maven_files, manifest, budget)
    aar = verify_whole_aar(package, manifest, root / "inspection", budget)
    public = parse_json(read_small(evidence / manifest["publicConstants"]["path"], 2 * MIB))
    for name, expected in aar["buildConfig"].items():
        row = public.get("buildConfig", {}).get(name, {})
        require(row.get("status") == "literal" and type(row.get("value")) is type(expected)
                and row["value"] == expected, "public-buildconfig-observation-differs")
    app_fields = public.get("appConstants", {}).get("fields", {})
    for name, expected in {"MOZ_BUILDID": pin["buildId"], "MOZ_APP_VERSION": "161.0",
                           "MOZ_UPDATE_CHANNEL": "release", "DEBUG": False,
                           "MOZILLA_OFFICIAL": True, "MOZ_OFFICIAL_BRANDING": True,
                           "MOZ_REQUIRE_SIGNING": False, "MOZ_UNSIGNED_APP_SCOPE": False,
                           "MOZ_UNSIGNED_SYSTEM_SCOPE": False, "MOZ_WEBEXT_WEBIDL_ENABLED": False}.items():
        row = app_fields.get(name, {})
        require(row.get("status") == "literal" and type(row.get("value")) is type(expected)
                and row["value"] == expected, "public-appconstant-mismatch")
    budget.phase("final-input-recheck", 600)
    for directory, inventory in ((package, package_files), (evidence, evidence_files)):
        observed = {}
        for path in directory.rglob("*"):
            require(not path.is_symlink(), "extracted-tree-symlink")
            if path.is_dir(): continue
            observed[path.relative_to(directory).as_posix()] = file_record(path, budget)
        require(observed == inventory, "extracted-tree-changed")
    require(read_small(args.pin, MIB) == pin_raw, "pin-changed")
    validate_run(client.api("/actions/runs/" + str(pin["producer"]["runId"]), "run-final"), pin["producer"])
    producer = {k: pin["producer"][k] for k in ("repository", "source", "runId", "attempt", "jobId", "workflowPath")}
    record = {"schema": "mouse-gecko161-production-intake-receipt/v1", "releaseCandidate": True,
              "fullAcceptance": False, "runtimeVerified": False, "productionParityVerified": False,
              "signingPerformed": False, "inputPinSha256": args.pin_sha256, "producer": producer,
              "manifest": pin["manifest"], "apiSnapshots": client.snapshots, "archives": archive_records,
              "mavenMetadata": metadata, "wholeAar": aar,
              "jobs": {n: {"id": j["id"], "conclusion": j["conclusion"]} for n, j in jobs.items()},
              "limitations": ["Byte provenance and packaged constants only; no runtime, physical-phone, signing or release acceptance.",
                              "Archive and phase bounds are cooperative; the enclosing CI step provides a further timeout."]}
    write_new(root / "receipt.json", json_bytes(record))
    aar_path = manifest["maven"]["aar"]
    intake = {"schema": INTAKE_SCHEMA, "diagnosticOnly": False, "releaseCandidate": True,
              "fullAcceptance": False, "runtimeVerified": False, "productionParityVerified": False,
              "signingPerformed": False, "producer": producer, "inputPinSha256": args.pin_sha256,
              "manifestSha256": pin["manifest"]["sha256"], "manifestPath": str(package / "producer-manifest.json"),
              "upstreamCommit": UPSTREAM, "patchSha256": PATCH, "buildId": pin["buildId"],
              "coordinate": coordinate, "abis": list(ABIS), "mavenRoot": str(package / "maven"),
              "aar": {"path": aar_path[len("maven/"):], **maven_files[aar_path], "nativeMembers": aar["nativeMembers"]},
              "files": {n[len("maven/"):]: v for n, v in maven_files.items()},
              "nativePackagingPolicy": "normal-agp-require-original-byte-equality",
              "buildConfig": aar["buildConfig"], "receiptSha256": file_record(root / "receipt.json", budget)["sha256"]}
    raw = json_bytes(intake); require(len(raw) <= MIB, "intake-size-bound")
    digest = hashlib.sha256(raw).hexdigest()
    write_new(root / "intake.json.partial", raw); publish_new(root / "intake.json.partial", root / "intake.json")
    write_new(root / "intake.sha256.partial", (digest + "\n").encode())
    publish_new(root / "intake.sha256.partial", root / "intake.sha256")
    print(json.dumps({"status": "verified_production_candidate_intake", "intakeSha256": digest,
                      "releaseCandidate": True, "fullAcceptance": False, "runtimeVerified": False}))


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print(json.dumps({"status": "refused", "phase": PHASE, "reason": "interrupted"}), file=sys.stderr)
        sys.exit(2)
    except Exception as error:
        # Do not expose URL, headers, token, archive data, subprocess output or exception repr.
        reason = str(error) if isinstance(error, Refusal) else "operation-failed"
        print(json.dumps({"status": "refused", "phase": PHASE, "reason": reason}), file=sys.stderr)
        sys.exit(2)
