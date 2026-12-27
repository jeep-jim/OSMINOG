#!/usr/bin/env python3
"""Fetch exact successful source-build artifacts for the two-AVD acceptance job."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import tempfile
import time
import zipfile

REPOSITORY = "jeep-jim/OSMINOG"
SOURCE_BRANCHES = {"mouse/tv59-remote-desktop-off", "mouse/home-avatar-collection", "mouse/tv102-release"}
CONFIG = {
    "phone": {"workflow": ".github/workflows/mouse-android-home59.yml", "job": "Android Mouse source, filters, vault and APK", "artifact": "mouse-home59-test-apks", "metadata": "update-fixture.json"},
    "tv": {"workflow": ".github/workflows/mouse-tv-port59.yml", "job": "Mouse TV source, filters and APK", "artifact": "mouse-tv101-candidate", "metadata": "build.json"},
}


def api(path):
    return json.loads(subprocess.check_output(["gh", "api", "repos/" + REPOSITORY + "/" + path], text=True, timeout=60))


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def stamp(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)


def exact_source_run(kind, source):
    contract = CONFIG[kind]
    deadline = time.monotonic() + 1200
    while time.monotonic() < deadline:
        runs = api(f"actions/runs?head_sha={source}&event=push&per_page=100")["workflow_runs"]
        matches = [run for run in runs if run["head_sha"] == source and run["path"] == contract["workflow"]
                   and run["head_branch"] in SOURCE_BRANCHES and run["event"] == "push"]
        assert len(matches) <= 1, "Ambiguous source build; an explicit run identity is required"
        if matches:
            run = matches[0]
            jobs = api(f"actions/runs/{run['id']}/attempts/{run['run_attempt']}/jobs?per_page=100")["jobs"]
            builds = [job for job in jobs if job["name"] == contract["job"]]
            assert len(builds) <= 1, "Ambiguous build job"
            if builds and builds[0]["status"] == "completed":
                assert builds[0]["conclusion"] == "success", "Required source build failed"
                return run["id"]
            assert run["status"] != "completed" or run["conclusion"] == "success", "Required source workflow failed before its build"
        time.sleep(10)
    raise TimeoutError("Exact source build did not finish within the bounded wait: " + kind)


def validate_source_run(kind, run, source, *, allow_dispatch=False):
    contract = CONFIG[kind]
    assert run["head_sha"] == source and run["path"] == contract["workflow"]
    assert run["repository"]["full_name"] == REPOSITORY and run["head_repository"]["full_name"] == REPOSITORY
    assert run["head_branch"] in SOURCE_BRANCHES
    assert run["event"] == "push" or (allow_dispatch and run["event"] == "workflow_dispatch"), "Unsupported source event"


def fetch(kind, run_id, source, root, *, allow_dispatch=False):
    contract = CONFIG[kind]
    run = api(f"actions/runs/{run_id}")
    validate_source_run(kind, run, source, allow_dispatch=allow_dispatch)
    attempt = run["run_attempt"]
    jobs = api(f"actions/runs/{run_id}/attempts/{attempt}/jobs?per_page=100")["jobs"]
    matching = [job for job in jobs if job["name"] == contract["job"]]
    assert len(matching) == 1 and matching[0]["status"] == "completed" and matching[0]["conclusion"] == "success", "Exact source-build job must succeed"
    job = matching[0]
    assert job["run_id"] == run_id and job["run_attempt"] == attempt and job["head_sha"] == source
    artifacts = api(f"actions/runs/{run_id}/artifacts?per_page=100")["artifacts"]
    matches = [item for item in artifacts if item["name"] == contract["artifact"] and not item["expired"]]
    assert len(matches) == 1, "Artifact name must identify one unexpired candidate"
    artifact = matches[0]
    assert stamp(job["started_at"]) <= stamp(artifact["created_at"]) <= stamp(artifact["updated_at"]) <= stamp(job["completed_at"]), "Artifact must belong to this successful attempt"
    assert artifact["workflow_run"]["id"] == run_id and artifact["workflow_run"]["head_sha"] == source
    assert artifact["workflow_run"]["repository_id"] == run["repository"]["id"] and artifact["workflow_run"]["head_repository_id"] == run["head_repository"]["id"]
    output = root / kind
    output.mkdir(parents=True, exist_ok=False)
    with tempfile.TemporaryDirectory(prefix="mouse-cross-artifact-") as temporary:
        archive = Path(temporary) / "candidate.zip"
        with archive.open("wb") as stream:
            subprocess.run(["gh", "api", f"repos/{REPOSITORY}/actions/artifacts/{artifact['id']}/zip"], stdout=stream, check=True, timeout=600)
        archive_sha = digest(archive)
        reported = artifact.get("digest")
        assert reported == "sha256:" + archive_sha and archive.stat().st_size == artifact["size_in_bytes"], "GitHub artifact digest/size mismatch"
        wanted = {"app-debug.apk", "app-debug-androidTest.apk", contract["metadata"]}
        with zipfile.ZipFile(archive) as package:
            members = package.infolist()
            assert len(members) <= 64 and sum(item.file_size for item in members) < 1500000000
            names = set()
            for item in members:
                path = PurePosixPath(item.filename)
                assert not path.is_absolute() and ".." not in path.parts and "\\" not in item.filename
                assert item.filename not in names and ((item.external_attr >> 16) & 0o170000) != 0o120000
                names.add(item.filename)
                if item.filename in wanted:
                    assert item.file_size < 600000000 and not item.is_dir()
                    with package.open(item) as original, (output / item.filename).open("wb") as destination:
                        while chunk := original.read(1024 * 1024):
                            destination.write(chunk)
            assert wanted.issubset(names), "Candidate is missing exact APK/metadata members"
    metadata = json.loads((output / contract["metadata"]).read_text())
    assert metadata["source"] == source
    if kind == "phone":
        assert metadata["schema"] == "mouse-home-update-fixture/v1" and metadata["fixture"] is True
        assert metadata["applicationId"] == "black.mouse.home.debug" and metadata["baseline"]["versionCode"] == 659
        assert metadata["baseline"]["sha256"] == digest(output / "app-debug.apk")
    else:
        assert metadata["schema"] == "mouse-tv-build/v1" and metadata["applicationId"] == "black.mouse.tv"
        assert metadata["version"] == "1.0.2" and metadata["versionCode"] == 3 and metadata["run"] == run_id and metadata["attempt"] == attempt
        for name in ("app-debug.apk", "app-debug-androidTest.apk"):
            assert metadata["files"][name]["sha256"] == digest(output / name)
    return {"run": run_id, "attempt": attempt, "jobId": job["id"], "workflow": contract["workflow"], "artifactId": artifact["id"],
            "artifactSha256": archive_sha, "artifactName": contract["artifact"],
            "apkSha256": digest(output / "app-debug.apk"), "testApkSha256": digest(output / "app-debug-androidTest.apk")}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True)
    parser.add_argument("--phone-run", type=int)
    parser.add_argument("--tv-run", type=int)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    assert re.fullmatch(r"[a-f0-9]{40}", args.source)
    assert args.phone_run is None or args.phone_run > 0
    assert args.tv_run is None or args.tv_run > 0
    assert subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip() == args.source
    args.output.mkdir(parents=True, exist_ok=True)
    receipt = {"schema": "mouse659-tv101-cross-artifacts/v1", "source": args.source,
               "phone": fetch("phone", args.phone_run or exact_source_run("phone", args.source), args.source, args.output, allow_dispatch=args.phone_run is not None),
               "tv": fetch("tv", args.tv_run or exact_source_run("tv", args.source), args.source, args.output, allow_dispatch=args.tv_run is not None)}
    (args.output / "artifacts.json").write_text(json.dumps(receipt, indent=2) + "\n")
    print(json.dumps(receipt, indent=2))


if __name__ == "__main__":
    main()
