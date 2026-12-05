#!/usr/bin/env python3
"""Read-only portable audit of exact Mouse60 Source21 Mac artifact bytes.

This audit imports unchanged source readers. It never launches the app, builds,
signs, changes refs, edits a pin, or publishes. GH_TOKEN is used only for GitHub
API GETs; redirected artifact downloads use a separate unauthenticated request.
"""
from __future__ import annotations

import argparse
import base64
from datetime import datetime, timezone
import hashlib
import importlib.util
import json
import os
import posixpath
from pathlib import Path, PurePosixPath
import re
import stat
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
import zipfile

sys.dont_write_bytecode = True
REPOSITORY = "jeep-jim/OSMINOG"
SOURCE = "9641b69d560d044e3833b3259818e9432f78d31a"
TREE = "0abe0279e48b0051ea3b5454fcdd07ce617ed28f"
RUN = 47459702377
ATTEMPT = 1
PUBLISHER = "c4430039bb223d9113181dfba611190ae1aa33cb"
PUBLISHER_TREE = "599a0f087caa9b81941be8fb79ce5532fa4bad76"
WORKFLOW = ".github/workflows/mouse-macos-ui60.yml"
WORKFLOW_SHA256 = "3d84727f92f97da8be68879862248f0cbd69e250e4d47e69379a4685cc9c7fb5"
BINDING = {"sha": SOURCE, "runId": str(RUN), "attempt": str(ATTEMPT)}
ARTIFACTS = {
    "readiness": (15906233087, "mouse60-public-readiness-1", 469,
                  "9974253b9461711b0c2905ae072d3ffdd095d48591d4c17adedea7b65516e767", "public-readiness"),
    "contracts": (15906348222, "mouse60-tv-contracts-1", 4729832,
                  "d250435c88fbebfe930d8fc65e99ba06b1f665bb5bab8028211d5e5ce04e8ccc", "tv-contracts"),
    "candidate": (15905409204, "mouse60-macos-arm64-candidate", 268116607,
                  "c5369e87e04666e550eb7211f60e86884129e683664816a5ebbbbb56167a125c", "mouse-arm64"),
    "native": (15905384531, "mouse60-macos-arm64-verification-1", 3497463,
               "2ca136d363c5b344f442dc2bc6412ef22e8cb9623cd44915247f7e4cf99ffaf0", "mouse-arm64"),
}
JOBS = {
    "public-readiness": (145481914575, "Mouse60 public identity and file rendezvous readiness", "ubuntu-24.04"),
    "tv-contracts": (145481914870, "Mouse60 glass chrome and retained profile contracts", "ubuntu-24.04"),
    "mouse-arm64": (145482768633, "Mouse60 installed macOS arm64 glass and retirement", "macos-26"),
}
READERS = (
    "mouse660-macos-native.py", "mouse660-avatar-native.py", "mouse660-avatar-pixels.py",
    "mouse660-upgrade-evidence.py", "mouse660-upgrade.py", "mouse660-update-button.py",
)
SCHEMA = "mouse60-macos-artifact-audit/v1"
API_ROOT = "https://api.github.com/repos/" + REPOSITORY
MAX_JSON = 8 * 1024**2


def need(condition, message):
    if not condition:
        raise ValueError(message)


def digest(path):
    with Path(path).open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def identity(path):
    path = Path(path)
    return {"name": path.name, "size": path.stat().st_size, "sha256": digest(path)}


def pairs_unique(pairs):
    value = dict(pairs)
    need(len(value) == len(pairs), "Duplicate JSON field")
    return value


def reject_constant(value):
    raise ValueError("Non-finite JSON number")


def parse_json(raw):
    return json.loads(raw, object_pairs_hook=pairs_unique, parse_constant=reject_constant)


def read_json(path):
    path = Path(path)
    need(path.is_file() and not path.is_symlink() and path.stat().st_size <= MAX_JSON,
         "Missing, symlinked or oversized JSON: " + path.name)
    return parse_json(path.read_bytes())


def json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2, allow_nan=False) + "\n").encode()


def write_json(path, value):
    data = json_bytes(value)
    need(len(data) <= MAX_JSON, "Oversized audit report")
    Path(path).write_bytes(data)


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args], timeout=30)


def checkout_identity(repo, commit, tree):
    need(git(repo, "rev-parse", "HEAD").decode().strip() == commit, "Checkout commit differs")
    need(git(repo, "rev-parse", "HEAD^{tree}").decode().strip() == tree, "Checkout tree differs")
    need(not git(repo, "status", "--porcelain", "--untracked-files=all").strip(), "Tracked checkout edits present")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, file, code, message, headers, new_url):
        return None


def api_request(path):
    need(path.startswith("/") and not path.startswith("//"), "Noncanonical GitHub API path")
    token = os.environ.get("GH_TOKEN")
    need(bool(token), "GH_TOKEN read token is required")
    return urllib.request.Request(
        API_ROOT + path,
        headers={"Authorization": "Bearer " + token, "Accept": "application/vnd.github+json",
                 "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "mouse60-source21-readonly-audit"},
        method="GET",
    )


def api_json(path):
    request = api_request(path)
    try:
        with urllib.request.build_opener(NoRedirect).open(request, timeout=45) as response:
            need(response.status == 200, "Unexpected GitHub JSON status")
            raw = response.read(MAX_JSON + 1)
    except urllib.error.HTTPError as error:
        raise RuntimeError("GitHub JSON GET failed: HTTP " + str(error.code)) from None
    need(len(raw) <= MAX_JSON, "Oversized GitHub JSON response")
    return parse_json(raw)


def download_artifact(record, path):
    artifact_id = record["id"]
    request = api_request("/actions/artifacts/" + str(artifact_id) + "/zip")
    try:
        response = urllib.request.build_opener(NoRedirect).open(request, timeout=45)
    except urllib.error.HTTPError as error:
        need(error.code in (302, 303, 307), "Artifact redirect failed: HTTP " + str(error.code))
        location = error.headers.get("Location", "")
        error.close()
        parsed = urllib.parse.urlsplit(location)
        need(parsed.scheme == "https" and parsed.hostname and not parsed.username and not parsed.password,
             "Artifact must redirect to HTTPS without URL credentials")
        # Deliberately create a fresh request: never forward GH_TOKEN to storage.
        anonymous = urllib.request.Request(location, headers={"User-Agent": "mouse60-source21-readonly-audit"}, method="GET")
        try:
            response = urllib.request.build_opener().open(anonymous, timeout=60)
        except Exception as failure:
            raise RuntimeError("Anonymous artifact transfer failed: " + type(failure).__name__) from None
    sha, count = hashlib.sha256(), 0
    try:
        with response, Path(path).open("xb") as output:
            need(response.status == 200, "Artifact transfer did not return HTTP200")
            while chunk := response.read(1024 * 1024):
                count += len(chunk)
                need(count <= record["size_in_bytes"], "Artifact exceeds exact API size")
                sha.update(chunk)
                output.write(chunk)
    except urllib.error.URLError:
        raise RuntimeError("Artifact transfer interrupted") from None
    need(count == record["size_in_bytes"] and "sha256:" + sha.hexdigest() == record["digest"],
         "Artifact full size/digest differs")


def safe_members(bundle, max_bytes):
    entries = bundle.infolist()
    need(0 < len(entries) <= 20000, "Invalid ZIP entry count")
    names = [entry.filename for entry in entries]
    need(len(set(names)) == len(names) and len({name.casefold() for name in names}) == len(names),
         "Duplicate/case-ambiguous ZIP path")
    need(sum(entry.file_size for entry in entries) <= max_bytes, "ZIP expansion exceeds audit bound")
    for entry in entries:
        path = PurePosixPath(entry.filename)
        need(entry.filename and not path.is_absolute() and ".." not in path.parts
             and "\\" not in entry.filename and not re.match(r"^[A-Za-z]:", entry.filename),
             "Unsafe ZIP member path")
        need(not entry.flag_bits & 1, "Encrypted ZIP member")
    need(bundle.testzip() is None, "ZIP CRC failure")
    return entries


def verify_extract(archive, destination, record):
    need(archive.stat().st_size == record["size_in_bytes"] and "sha256:" + digest(archive) == record["digest"],
         "Artifact changed before extraction")
    destination.mkdir()
    members = {}
    with zipfile.ZipFile(archive) as bundle:
        for entry in safe_members(bundle, 1024**3):
            mode = entry.external_attr >> 16
            kind = stat.S_IFMT(mode)
            need(not stat.S_ISLNK(mode) and kind in (0, stat.S_IFREG, stat.S_IFDIR), "Outer ZIP special member")
            target = destination.joinpath(*PurePosixPath(entry.filename).parts)
            if entry.is_dir():
                target.mkdir(parents=True, exist_ok=True)
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            sha, count = hashlib.sha256(), 0
            with bundle.open(entry) as stream, target.open("xb") as output:
                while block := stream.read(1024 * 1024):
                    sha.update(block)
                    count += len(block)
                    output.write(block)
            need(count == entry.file_size and target.stat().st_size == count and digest(target) == sha.hexdigest(),
                 "Extracted member bytes differ")
            members[entry.filename] = {"size": count, "sha256": sha.hexdigest()}
    return {"artifact": record, "archive": identity(archive), "archiveMembers": members,
            "crcVerified": True, "extractedBytesVerified": True, "expandedBytes": sum(x["size"] for x in members.values())}


def inner_app_zip(path, expected):
    need({"size": path.stat().st_size, "sha256": digest(path)} == expected, "Inner app ZIP identity differs")
    members, targets, known_paths = {}, {}, set()
    with zipfile.ZipFile(path) as bundle:
        entries = safe_members(bundle, 2 * 1024**3)
        for entry in entries:
            member = PurePosixPath(entry.filename)
            known_paths.add(member.as_posix())
            known_paths.update(parent.as_posix() for parent in member.parents)
        for entry in entries:
            if entry.is_dir():
                continue
            mode = entry.external_attr >> 16
            link = stat.S_ISLNK(mode)
            need(stat.S_IFMT(mode) in (0, stat.S_IFREG, stat.S_IFLNK), "Inner app ZIP special member")
            need(not link or 0 < entry.file_size <= 4096, "Unbounded app symlink target")
            sha, count, target_bytes = hashlib.sha256(), 0, bytearray()
            with bundle.open(entry) as stream:
                while block := stream.read(1024 * 1024):
                    sha.update(block)
                    count += len(block)
                    if link:
                        target_bytes.extend(block)
            need(count == entry.file_size, "Inner app member length differs")
            members[entry.filename] = {"size": count, "sha256": sha.hexdigest(), "symlink": link}
            if link:
                target = target_bytes.decode("utf-8")
                need(target and "\x00" not in target and "\\" not in target
                     and not PurePosixPath(target).is_absolute() and not re.match(r"^[A-Za-z]:", target),
                     "Unsafe app symlink target")
                resolved = posixpath.normpath((PurePosixPath(entry.filename).parent / target).as_posix())
                need(PurePosixPath(resolved).parts[0] == PurePosixPath(entry.filename).parts[0],
                     "App symlink target leaves bundle")
                targets[entry.filename] = resolved
                members[entry.filename]["target"] = target
                members[entry.filename]["lexicalTarget"] = resolved
        # Follow directory symlinks inside the ZIP name map, without extracting.
        for name, initial in targets.items():
            current, visited = initial, set()
            for _ in range(40):
                need(current not in visited, "Cyclic app symlink")
                visited.add(current)
                pieces = PurePosixPath(current).parts
                replacement = next((index for index in range(1, len(pieces) + 1)
                                    if "/".join(pieces[:index]) in targets), None)
                if replacement is None:
                    need(current in known_paths, "Broken app symlink")
                    members[name]["resolvedTarget"] = current
                    break
                prefix = "/".join(pieces[:replacement])
                current = posixpath.normpath("/".join((targets[prefix], *pieces[replacement:])))
            else:
                raise ValueError("App symlink depth exceeds bound")
    return {"archive": identity(path), "crcVerified": True, "allMemberBytesRead": True,
            "duplicateAndPathChecks": True, "symlinksExtracted": False, "memberCount": len(members),
            "symlinkCount": sum(row["symlink"] for row in members.values()),
            "expandedBytes": sum(row["size"] for row in members.values()), "members": members}


def module(source, filename):
    path = source / "tools" / filename
    need(path.read_bytes() == git(source, "show", SOURCE + ":tools/" + filename), "Original reader changed: " + filename)
    spec = importlib.util.spec_from_file_location("audit_" + filename.replace("-", "_").replace(".", "_"), path)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


def check_metadata(source, run, jobs_record, artifacts_record, commit):
    need(run["id"] == RUN and run["run_attempt"] == ATTEMPT and run["head_sha"] == SOURCE
         and run["status"] == "completed" and run["conclusion"] == "success", "Whole source run is not exact SUCCESS")
    need(run["repository"]["full_name"] == run["head_repository"]["full_name"] == REPOSITORY
         and run["head_branch"] == "mouse/ui60-port-retirement" and run["path"] == WORKFLOW
         and run["event"] == "push" and run["workflow_id"] == 441073857, "Source workflow origin differs")
    need(commit["sha"] == SOURCE and commit["tree"]["sha"] == TREE
         and run["head_commit"]["id"] == SOURCE and run["head_commit"]["tree_id"] == TREE, "Source tree differs")
    need(hashlib.sha256(git(source, "show", SOURCE + ":" + WORKFLOW)).hexdigest() == WORKFLOW_SHA256,
         "Source workflow bytes differ")
    need(jobs_record["total_count"] == len(jobs_record["jobs"]) == 3, "Incomplete/extra source jobs")
    bound_jobs = {}
    for key, (job_id, name, runner) in JOBS.items():
        found = [job for job in jobs_record["jobs"] if job["id"] == job_id]
        need(len(found) == 1, "Expected source job absent")
        job = found[0]
        need(job["name"] == name and job["run_id"] == RUN and job["run_attempt"] == ATTEMPT
             and job["head_sha"] == SOURCE and job["status"] == "completed" and job["conclusion"] == "success"
             and runner in job["labels"], "Job source/attempt/runner/result differs")
        for step in job["steps"]:
            need(step["status"] == "completed" and (step["conclusion"] == "success" or
                 (key == "mouse-arm64" and step["conclusion"] == "skipped"
                  and step["name"] == "Preserve failed bytes without treating them as a release candidate")),
                 "A required source step did not complete successfully")
        bound_jobs[key] = job
    need(artifacts_record["total_count"] == len(artifacts_record["artifacts"]) == 4, "Incomplete/extra source artifacts")
    bound = {}
    for key, (artifact_id, name, size, sha, producer) in ARTIFACTS.items():
        found = [row for row in artifacts_record["artifacts"] if row["id"] == artifact_id]
        need(len(found) == 1, "Expected artifact ID absent")
        row = found[0]
        need(row["name"] == name and row["size_in_bytes"] == size and row["digest"] == "sha256:" + sha
             and row["expired"] is False, "Pinned artifact name/size/digest differs")
        origin, job = row["workflow_run"], bound_jobs[producer]
        need(origin["id"] == RUN and origin["head_sha"] == SOURCE and origin["head_branch"] == run["head_branch"]
             and origin["repository_id"] == origin["head_repository_id"] == run["repository"]["id"],
             "Artifact source/repository differs")
        need(datetime.fromisoformat(job["started_at"]) <= datetime.fromisoformat(row["created_at"])
             <= datetime.fromisoformat(row["updated_at"]) <= datetime.fromisoformat(job["completed_at"]),
             "Artifact producer creation/update time differs")
        bound[key] = row
    return bound


def emit_file(path, root, kind):
    data = path.read_bytes()
    need(len(data) <= (8 * 1024**2 if kind == "PNG" else MAX_JSON), "Log export file exceeds bound")
    name = path.relative_to(root).as_posix()
    encoded = base64.b64encode(data).decode("ascii")
    parts = [encoded[index:index + 6000] for index in range(0, len(encoded), 6000)]
    meta = {"name": name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "parts": len(parts)}
    print("MOUSE60_MAC_" + kind + "_BEGIN " + json.dumps(meta, separators=(",", ":")), flush=True)
    for index, part in enumerate(parts):
        print("MOUSE60_MAC_" + kind + "_PART " + json.dumps(
            {"name": name, "index": index, "data": part}, separators=(",", ":")), flush=True)
    print("MOUSE60_MAC_" + kind + "_END " + json.dumps(meta, separators=(",", ":")), flush=True)


def audit(source, publisher, output):
    checkout_identity(source, SOURCE, TREE)
    checkout_identity(publisher, PUBLISHER, PUBLISHER_TREE)
    reader_hashes = {}
    for name in READERS:
        raw = (source / "tools" / name).read_bytes()
        need(raw == git(source, "show", SOURCE + ":tools/" + name), "Reader dependency changed: " + name)
        reader_hashes[name] = hashlib.sha256(raw).hexdigest()
    records = {
        "run": api_json("/actions/runs/" + str(RUN)),
        "jobs": api_json("/actions/runs/" + str(RUN) + "/attempts/1/jobs?per_page=100"),
        "artifacts": api_json("/actions/runs/" + str(RUN) + "/artifacts?per_page=100"),
        "commit": api_json("/git/commits/" + SOURCE),
    }
    bound = check_metadata(source, records["run"], records["jobs"], records["artifacts"], records["commit"])
    for name, value in records.items():
        write_json(output / ("source-" + name + ".json"), value)
    archives = {}
    for key in ARTIFACTS:
        path = output / (key + ".zip")
        download_artifact(bound[key], path)
        archives[key] = verify_extract(path, output / key, bound[key])
    write_json(output / "archive-review.json", archives)
    readiness = read_json(output / "readiness/mouse60-public-readiness.json")
    need(readiness["ready"] is True and readiness["identity"]["pinnedIssuerMatches"] is True
         and readiness["identity"]["connectionRequestsReady"] is True and readiness["identity"]["avatarPresetsReady"] is True
         and readiness["stun"]["ok"] is True
         and all(readiness[key]["ok"] is True for key in ("website", "identity", "broker"))
         and all(readiness[key] == 0 for key in ("accountsCreated", "transferRoomsCreated", "filesUploaded")),
         "Actual public readiness differs")
    raw, candidate = output / "native", output / "candidate"
    dmg = candidate / "Mouse-Browser-6.0.60-mac-arm64.dmg"
    app = dmg.with_suffix(".zip")
    need(set(archives["candidate"]["archiveMembers"]) == {dmg.name, app.name, "SHA256SUMS", "mouse-build.json"},
         "Candidate file set differs")
    native = module(source, "mouse660-macos-native.py").verify(
        raw / "mouse60-native", package=dmg, source_tree=source, expected=BINDING)
    need(native["execution"] == BINDING and len(native["artifacts"]) == 48 and len(native["sourceFileHashes"]) == 73,
         "Native execution/inventory scope differs")
    for name, sha in native["sourceFileHashes"].items():
        need(hashlib.sha256(git(source, "show", SOURCE + ":" + name)).hexdigest() == sha, "Native source blob differs")
    upgrade = module(source, "mouse660-upgrade-evidence.py").verify(raw / "upgrades/mac59", "darwin", "6.0.59", identity(dmg))
    need(len(upgrade["raw"]) == 20, "Upgrade raw inventory differs")
    envelope = {"schema": "mouse-mac59-upgrade-acceptance/v1", "passed": True, "actual59Upgrade": True,
                "physicalUserDeviceVerified": False, **upgrade}
    need(json_bytes(envelope) == json_bytes(read_json(raw / "upgrades/mac59/upgrade-acceptance.json")),
         "Archived upgrade envelope differs from original raw reader, including JSON types")
    avatar = module(source, "mouse660-avatar-native.py").verify(raw / "mouse60-avatars", dmg, source, BINDING, BINDING)
    for name, sha in read_json(raw / "mouse60-avatars/avatar-package-inspection.json")["sourceFileHashes"].items():
        need(hashlib.sha256(git(source, "show", SOURCE + ":desktop/" + name)).hexdigest() == sha, "Avatar source blob differs")
    build = read_json(candidate / "mouse-build.json")
    need(build["source"] == SOURCE and build["runId"] == str(RUN) and build["runAttempt"] == str(ATTEMPT)
         and build["version"] == "6.0.60" and build["platform"] == "darwin" and build["arch"] == "arm64",
         "Candidate manifest source/version differs")
    need(build["package"] == identity(dmg) and build["packages"] == [identity(dmg), identity(app)]
         and build["nativeProof"] == identity(raw / "mouse60-native/summary.json")
         and build["upgradeProof"] == identity(raw / "upgrades/mac59/upgrade-acceptance.json"),
         "Candidate manifest byte binding differs")
    need(build["actualInstalled"] is True and build["actual59Upgrade"] is True
         and build["physicalTVVerified"] is False and build["publicChannelDownloadVerified"] is False
         and build["freshPublisherInstallVerified"] is False and build["notarized"] is False
         and build["signing"] == "ad-hoc", "Candidate scope/signing differs")
    sums = "".join(row["sha256"] + "  " + row["name"] + "\n" for row in build["packages"])
    need((candidate / "SHA256SUMS").read_text() == sums, "Candidate checksum file differs")
    app_review = inner_app_zip(app, archives["candidate"]["archiveMembers"][app.name])
    write_json(output / "app-zip-review.json", app_review)
    write_json(output / "native-reader.json", native)
    write_json(output / "upgrade-reader.json", envelope)
    write_json(output / "avatar-reader.json", avatar)
    final_run = api_json("/actions/runs/" + str(RUN))
    need(all(final_run[key] == records["run"][key] for key in
             ("id", "head_sha", "run_attempt", "status", "conclusion", "workflow_id", "path")),
         "Source run changed during audit")
    checkout_identity(source, SOURCE, TREE)
    checkout_identity(publisher, PUBLISHER, PUBLISHER_TREE)
    captures = read_json(raw / "upgrades/mac59/mouse-637-update-button.json")["native"]["result"]["captures"]
    images = [
        raw / "mouse60-native/read-chrome-light-rounded.png",
        raw / "mouse60-native/read-chrome-dark-square.png",
        raw / "mouse60-avatars/avatar-write-first-light.png",
        raw / "upgrades/mac59" / captures[0]["filename"],
    ]
    for image in images:
        need(image.is_file() and not image.is_symlink() and image.read_bytes().startswith(b"\x89PNG\r\n\x1a\n"),
             "Selected original PNG missing")
    need(sum(image.stat().st_size for image in images) <= 8 * 1024**2, "Selected PNG exports exceed bound")
    report = {
        "schema": SCHEMA, "source": SOURCE, "tree": TREE, "run": RUN, "attempt": ATTEMPT, "passed": True,
        "checkedAt": datetime.now(timezone.utc).isoformat(), "repository": REPOSITORY,
        "auditHelper": identity(Path(__file__)),
        "sourceWorkflow": WORKFLOW, "sourceWorkflowSha256": WORKFLOW_SHA256,
        "publisherCommit": PUBLISHER, "publisherTree": PUBLISHER_TREE, "originalReaderSha256": reader_hashes,
        "allJobsSameAttemptSuccessful": True, "allRequiredStepsSuccessful": True, "allArtifactProducerTimesBound": True,
        "allFourArchiveFullDigestsAndCrcVerified": True, "allOuterMemberBytesVerified": True,
        "outerFileCount": sum(len(row["archiveMembers"]) for row in archives.values()),
        "nativeReader": "PASS", "nativeInventoryFiles": 48, "nativeSourceFiles": 73,
        "upgradeReader": "PASS", "upgradeRawRecords": 20, "archivedUpgradeReceiptTypeExact": True,
        "avatarReader": "PASS", "candidateManifestBound": True, "packages": build["packages"],
        "appZipAllMemberBytesVerified": True, "appZipMemberCount": app_review["memberCount"],
        "appZipSymlinksReadWithoutExtraction": app_review["symlinkCount"],
        "artifacts": {key: {"id": row["artifact"]["id"], "name": row["artifact"]["name"],
                            "size": row["artifact"]["size_in_bytes"], "sha256": row["artifact"]["digest"].removeprefix("sha256:")}
                      for key, row in archives.items()},
        "candidateFiles": archives["candidate"]["archiveMembers"],
        "selectedPngFiles": [{"path": image.relative_to(output).as_posix(), **identity(image)} for image in images],
        "freshPublisherInstallVerified": False, "physicalUserDeviceVerified": False,
        "publicReleaseVerified": False, "releasePinCreated": False, "publicationEnabled": False,
        "scope": "Independent portable replay of immutable Source21 Mac CI artifact bytes; no new native execution or publication.",
    }
    reports = sorted(output.glob("*.json"))
    budget = 3 * 1024**2
    report["pngLogExport"] = {"status": "complete", "rawLogBudgetBytes": budget,
                              "visualReviewPerformedByHelper": False}
    report_bytes = sum(path.stat().st_size for path in reports) + len(json_bytes(report))
    need(report_bytes <= budget, "Full JSON reports exceed combined raw log export budget")
    png_bytes = sum(path.stat().st_size for path in images)
    if report_bytes + png_bytes > budget:
        report["pngLogExport"]["status"] = "deferred-budget"
        report["pngLogExport"]["reason"] = "Original PNG files remain in the artifact; separate bounded export is required for visual review."
        need(sum(path.stat().st_size for path in reports) + len(json_bytes(report)) <= budget,
             "Full JSON reports exceed combined raw log export budget")
    for path in reports:
        emit_file(path, output, "JSON")
    if report["pngLogExport"]["status"] == "complete":
        for image in images:
            emit_file(image, output, "PNG")
    else:
        print("MOUSE60_MAC_PNG_DEFERRED " + json.dumps(report["selectedPngFiles"], separators=(",", ":")), flush=True)
    write_json(output / "mac-review.json", report)
    emit_file(output / "mac-review.json", output, "JSON")
    print("MOUSE60_MAC_ARTIFACT_AUDIT_PASS " + json.dumps(
        {"source": SOURCE, "run": RUN, "attempt": ATTEMPT, "report": "mac-review.json",
         "sha256": digest(output / "mac-review.json")}, separators=(",", ":")), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=Path("source"))
    parser.add_argument("--publisher", type=Path, default=Path("publisher"))
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    source, publisher, output = args.source.resolve(), args.publisher.resolve(), args.output.resolve()
    need(not output.is_relative_to(source) and not output.is_relative_to(publisher), "Audit output must be outside checkouts")
    output.mkdir(parents=True, exist_ok=True)
    need(not any(output.iterdir()), "Audit output must be empty")
    try:
        audit(source, publisher, output)
    except Exception as error:
        failure = {"schema": SCHEMA, "source": SOURCE, "tree": TREE, "run": RUN, "attempt": ATTEMPT, "passed": False,
                   "errorType": type(error).__name__, "error": str(error)[:1000],
                   "publicReleaseVerified": False, "publicationEnabled": False}
        write_json(output / "mac-review.json", failure)
        print("MOUSE60_MAC_ARTIFACT_AUDIT_FAILURE " + json.dumps(failure, separators=(",", ":")), flush=True)
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
