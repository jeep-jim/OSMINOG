#!/usr/bin/env python3
"""Prepare, or explicitly execute, the exact four Mouse65 portable CI blocks.

No renderer, installed-app, publication or native acceptance is implied.  PyYAML
is a local prerequisite; this tool neither installs dependencies nor retries.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import stat
import subprocess
import sys
import time
from datetime import datetime, timezone

import yaml

WORKFLOW = ".github/workflows/mouse-macos-ui65.yml"
NAMES = (
    "Verify retired device runtime and retained profile migration",
    "Verify Mac65 account, keyless saving, fullscreen, gestures and release readers",
    "Verify scoped Mac material fixture and exact restoration",
    "Verify quick panel composition and stateful window controls",
)
ARTIFACT_ROOT = Path("/mouse65-artifacts")
LOG_RE = re.compile(r'> "\$RUNNER_TEMP/(mouse65-tv-contracts/[A-Za-z0-9_-]+\.log)" 2>&1$')


class Refused(ValueError):
    pass


def need(condition, message):
    if not condition:
        raise Refused(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def file_fact(path):
    data = path.read_bytes()
    return {"size": len(data), "sha256": sha(data)}


def now():
    return datetime.now(timezone.utc).isoformat()


def save(path, value):
    temporary = path.with_name(path.name + ".writing")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")
    os.replace(temporary, path)


class UniqueLoader(yaml.SafeLoader):
    pass


def unique_mapping(loader, node, deep=False):
    result = {}
    for key_node, value_node in node.value:
        key = loader.construct_object(key_node, deep=deep)
        need(key not in result, "Duplicate YAML mapping key")
        result[key] = loader.construct_object(value_node, deep=deep)
    return result


UniqueLoader.add_constructor(yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG, unique_mapping)


def extract_plan(workflow):
    document = yaml.load(workflow.decode("utf-8"), Loader=UniqueLoader)
    job = document["jobs"]["tv-contracts"]
    need(not document.get("defaults") and not job.get("defaults"), "New workflow defaults require review")
    need(not document.get("env") and not job.get("env"), "New workflow environment requires review")
    need(type(job.get("timeout-minutes")) is int and job["timeout-minutes"] > 0,
         "Missing bounded job timeout")
    steps, found_ready = [], False
    for step in job["steps"]:
        if step.get("id") == "portable-ready":
            found_ready = True
            break
        if "run" in step:
            need(set(step) <= {"name", "run"}, "Portable step conditions/environment/shell require review")
            need(type(step["run"]) is str and step["run"], "Empty portable script")
            steps.append(step)
    need(found_ready and tuple(s.get("name") for s in steps) == NAMES,
         "Expected the exact four portable steps before portable-ready")
    result, log_paths = [], set()
    for index, step in enumerate(steps, 1):
        logs = []
        for line_number, line in enumerate(step["run"].splitlines(), 1):
            is_node = "node --test " in line
            is_python = "python3 -B -m unittest " in line
            match = LOG_RE.search(line)
            if is_node or is_python or match:
                need(match is not None and is_node != is_python, "Unmapped or ambiguous test log producer")
                path = "runner-temp/" + match.group(1)
                need(path not in log_paths, "Two test invocations overwrite the same log")
                log_paths.add(path)
                logs.append({"path": path, "kind": "node" if is_node else "python",
                             "line": line_number, "command": line})
        need(logs, "Portable step has no mapped test log")
        data = step["run"].encode("utf-8")
        result.append({"index": index, "name": step["name"], "script": f"step-{index}.sh",
                       "scriptSHA256": sha(data), "scriptBytes": len(data), "run": step["run"],
                       "cwd": ".", "argv": ["bash", "-e", f"step-{index}.sh"], "logs": logs})
    return {"workflow": WORKFLOW, "workflowSHA256": sha(workflow), "job": "tv-contracts",
            "timeoutSeconds": job["timeout-minutes"] * 60, "steps": result,
            "testLogCount": len(log_paths), "native": False, "renderer": False,
            "counting": "Each mapped test log once; process logs are retained but never added again."}


def parse_node(text):
    pattern = r"^(?:# |ℹ )(tests|suites|pass|fail|cancelled|skipped|todo) (\d+)$"
    result = {}
    for key, number in re.findall(pattern, text, re.MULTILINE):
        need(key not in result, "Repeated Node summary; refusing ambiguous/double counts")
        result[key] = int(number)
    need(set(result) == {"tests", "suites", "pass", "fail", "cancelled", "skipped", "todo"},
         "Missing or incomplete Node summary")
    need(result["tests"] > 0 and result["tests"] == sum(result[k] for k in
         ("pass", "fail", "cancelled", "skipped", "todo")), "Inconsistent Node totals")
    durations = re.findall(r"^(?:# |ℹ )duration_ms [0-9.]+$", text, re.MULTILINE)
    need(len(durations) == 1, "Missing/repeated Node completion marker")
    result["passed"] = result["fail"] == result["cancelled"] == 0
    return result


def parse_python(text):
    runs = list(re.finditer(r"^Ran (\d+) tests? in ([0-9.]+)s$", text, re.MULTILINE))
    need(len(runs) == 1, "Missing/repeated unittest run summary")
    suffix = text[runs[0].end():].strip()
    status = re.fullmatch(r"(OK|FAILED)(?: \(([^\n]+)\))?", suffix)
    need(status is not None, "Missing/ambiguous unittest final result")
    fields = {"failures": 0, "errors": 0, "skipped": 0, "expected failures": 0, "unexpected successes": 0}
    seen = set()
    if status[2]:
        for item in status[2].split(", "):
            pair = re.fullmatch(r"([a-z ]+)=(\d+)", item)
            need(pair is not None and pair[1] in fields and pair[1] not in seen, "Unknown/repeated unittest counter")
            seen.add(pair[1])
            fields[pair[1]] = int(pair[2])
    tests = int(runs[0][1])
    bad = fields["failures"] + fields["errors"] + fields["unexpected successes"]
    need(tests > 0 and (status[1] == "OK") == (bad == 0), "Inconsistent unittest result")
    need(fields["skipped"] + fields["expected failures"] <= tests, "Inconsistent unittest skips")
    # unittest failure/error entries can be multiple subtests of a single test.
    # Subtraction on a failed run would invent a distinct passed-test count.
    passed = tests - fields["skipped"] - fields["expected failures"] if bad == 0 else None
    return {"tests": tests, "pass": passed, "fail": fields["failures"], "errors": fields["errors"],
            "skipped": fields["skipped"], "expectedFailures": fields["expected failures"],
            "unexpectedSuccesses": fields["unexpected successes"], "passed": status[1] == "OK",
            "failureUnits": "unittest failure/error entries, potentially multiple subtests",
            "passUnknownReason": None if passed is not None else "Failed unittest summary does not uniquely count passed tests."}


def count_logs(output, plan):
    rows = []
    for step in plan["steps"]:
        for entry in step["logs"]:
            path = output / entry["path"]
            row = {"path": entry["path"], "kind": entry["kind"], "step": step["index"]}
            if not path.exists():
                row.update(status="missing", passed=False)
            else:
                try:
                    need(path.is_file() and not path.is_symlink(), "Log is not a regular file")
                    row.update(file_fact(path))
                    text = path.read_text(encoding="utf-8")
                    row.update(parse_node(text) if entry["kind"] == "node" else parse_python(text))
                    row["status"] = "complete"
                except (ValueError, OSError) as error:
                    row.update(status="unreadable-or-incomplete", passed=False, error=str(error))
            rows.append(row)
    totals = {}
    for kind in ("node", "python"):
        selected = [r for r in rows if r["kind"] == kind]
        complete = [r for r in selected if r["status"] == "complete"]
        keys = ("tests", "pass", "fail", "skipped", "cancelled", "todo") if kind == "node" else (
            "tests", "pass", "fail", "errors", "skipped", "expectedFailures", "unexpectedSuccesses")
        totals[kind] = {key: None if any(r.get(key) is None for r in complete)
                       else sum(r[key] for r in complete) for key in keys}
        totals[kind].update(expectedLogs=len(selected), completeLogs=len(complete),
                            totalsCoverAllLogs=len(selected) == len(complete))
    return {"logs": rows, "totals": totals,
            "passed": bool(rows) and all(r["status"] == "complete" and r["passed"] for r in rows)}


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args], stderr=subprocess.PIPE)


def source_snapshot(root):
    head = git(root, "rev-parse", "HEAD").decode().strip()
    tree = git(root, "rev-parse", head + "^{tree}").decode().strip()
    status_text = git(root, "status", "--porcelain=v1", "--untracked-files=no").decode()
    files, mismatches = {}, []
    for entry in git(root, "ls-tree", "-r", "-z", head).split(b"\0"):
        if not entry:
            continue
        header, raw_path = entry.split(b"\t", 1)
        mode, kind, blob = header.decode().split()
        name = raw_path.decode("utf-8")
        path = root / name
        row = {"gitMode": mode, "gitBlob": blob, "gitType": kind}
        try:
            st = path.lstat()
            need(kind == "blob" and mode in ("100644", "100755", "120000"), "Unsupported tracked source type")
            need(stat.S_ISLNK(st.st_mode) if mode == "120000" else stat.S_ISREG(st.st_mode), "Tracked file type differs")
            data = os.fsencode(os.readlink(path)) if mode == "120000" else path.read_bytes()
            actual_blob = hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()
            row.update(size=len(data), sha256=sha(data), actualGitBlob=actual_blob)
            need(actual_blob == blob, "Tracked bytes differ from HEAD")
        except (OSError, ValueError) as error:
            row["error"] = str(error)
            mismatches.append(name)
        files[name] = row
    return {"head": head, "tree": tree, "headAtEnd": git(root, "rev-parse", "HEAD").decode().strip(),
            "trackedStatus": status_text, "mismatches": mismatches, "files": files}


def require_source(snapshot, expected):
    need(snapshot["head"] == snapshot["headAtEnd"] == expected, "Frozen HEAD changed or differs from --expected-head")
    need(not snapshot["trackedStatus"] and not snapshot["mismatches"], "Tracked source is not exact and clean")


def fresh_output(source, output):
    need(output.is_absolute() and output == output.resolve(), "Output must be an absolute path without symlink components")
    need(output.is_relative_to(ARTIFACT_ROOT) and output != ARTIFACT_ROOT, "Output must be under /mouse65-artifacts")
    need(not output.is_relative_to(source) and not source.is_relative_to(output), "Output must be separate from source")
    need(not output.exists(), "Output already exists; no overwrite or retry reuse")
    output.mkdir(mode=0o700, parents=True, exist_ok=False)


def versions():
    result = {"runnerPython": sys.version, "pyyaml": yaml.__version__, "platform": sys.platform}
    for binary, args in (("node", ["--version"]), ("python3", ["-VV"]), ("bash", ["--version"])):
        executable = shutil.which(binary)
        need(executable is not None, "Required executable unavailable: " + binary)
        proc = subprocess.run([executable, *args], stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
        need(proc.returncode == 0, "Cannot determine version: " + binary)
        result[binary] = {"path": executable, "realPath": os.path.realpath(executable),
                          "stdout": proc.stdout.decode(), "stderr": proc.stderr.decode(), "returncode": proc.returncode}
    return result


def environment(output, source, expected):
    controlled = {"RUNNER_TEMP": str(output / "runner-temp"), "TMPDIR": str(output / "tmp"),
                  "TMP": str(output / "tmp"), "TEMP": str(output / "tmp"),
                  "PYTHONDONTWRITEBYTECODE": "1", "PYTHONPYCACHEPREFIX": str(output / "cache/python"),
                  "XDG_CACHE_HOME": str(output / "cache/xdg"), "PIP_CACHE_DIR": str(output / "cache/pip"),
                  "npm_config_cache": str(output / "cache/npm"), "ELECTRON_CACHE": str(output / "cache/electron"),
                  "ELECTRON_BUILDER_CACHE": str(output / "cache/electron-builder"),
                  "GITHUB_WORKSPACE": str(source), "GITHUB_SHA": expected}
    for key, value in controlled.items():
        if key not in ("GITHUB_WORKSPACE", "GITHUB_SHA", "PYTHONDONTWRITEBYTECODE"):
            Path(value).mkdir(parents=True, exist_ok=True)
    return {**os.environ, **controlled}, controlled


def execute_step(script, root, env, log, timeout):
    with log.open("xb") as handle:
        process = subprocess.Popen(["bash", "-e", str(script)], cwd=root, env=env,
                                   stdout=handle, stderr=subprocess.STDOUT, start_new_session=True)
        try:
            return process.wait(timeout=timeout), False, None
        except subprocess.TimeoutExpired:
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            return process.wait(), True, None
        except BaseException as error:
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            return process.wait(), False, type(error).__name__


def run(args):
    need(re.fullmatch(r"[0-9a-f]{40}", args.expected_head) is not None, "Full expected commit SHA required")
    source = Path(args.source_root).resolve(strict=True)
    before = source_snapshot(source)
    require_source(before, args.expected_head)
    workflow = (source / WORKFLOW).read_bytes()
    plan = extract_plan(workflow)
    output = Path(args.output)
    fresh_output(source, output)
    started, monotonic = now(), time.monotonic()
    receipt = {"schema": 1, "scope": "local-portable-preflight", "native": False, "renderer": False,
               "sourceRoot": str(source), "expectedHead": args.expected_head, "tree": before["tree"],
               "startedAt": started, "testsExecuted": False, "passed": None, "status": "preparing", "steps": []}
    try:
        (output / "workflow.yml").write_bytes(workflow)
        (output / "runner.py").write_bytes(Path(__file__).read_bytes())
        save(output / "source-before.json", before)
        save(output / "versions.json", versions())
        save(output / "plan.json", plan)
        for step in plan["steps"]:
            (output / step["script"]).write_bytes(step["run"].encode())
            receipt["steps"].append({"index": step["index"], "name": step["name"], "script": step["script"],
                                     "status": "not-run", "returncode": None, "seconds": None})
        receipt["status"] = "plan-only"
        save(output / "receipt.json", receipt)
        if args.execute:
            env, controlled = environment(output, source, args.expected_head)
            receipt["controlledEnvironment"] = controlled
            receipt["testsExecuted"], receipt["status"] = True, "running"
            deadline = time.monotonic() + plan["timeoutSeconds"]
            for row, step in zip(receipt["steps"], plan["steps"]):
                require_source(source_snapshot(source), args.expected_head)
                remaining = deadline - time.monotonic()
                need(remaining > 0, "Workflow job timeout elapsed before next portable step")
                row.update(status="running", startedAt=now())
                save(output / "receipt.json", receipt)
                step_start = time.monotonic()
                log = output / f"step-{step['index']}-process.log"
                try:
                    code, timed_out, interrupted = execute_step(output / step["script"], source, env, log, remaining)
                except BaseException as error:
                    row.update(status="failed-to-launch", error=type(error).__name__,
                               seconds=round(time.monotonic()-step_start, 6))
                    raise
                row.update(returncode=code, timedOut=timed_out, seconds=round(time.monotonic()-step_start, 6),
                           processLog=log.name, processLogFact=file_fact(log), endedAt=now(),
                           interrupted=interrupted,
                           status="passed" if code == 0 and not timed_out and interrupted is None else "failed")
                save(output / "receipt.json", receipt)
                need(row["status"] == "passed", f"Portable step {step['index']} failed; later steps were not executed")
            receipt["status"] = "executed"
    except BaseException as error:
        receipt.update(status="failed", passed=False, error={"type": type(error).__name__, "message": str(error)})
    finally:
        try:
            after = source_snapshot(source)
            save(output / "source-after.json", after)
            require_source(after, args.expected_head)
            need(after["files"] == before["files"] and after["tree"] == before["tree"], "Source file map changed")
            receipt.update(headAfter=after["head"], trackedCodeUnchanged=True)
        except BaseException as error:
            receipt.update(status="failed", passed=False, trackedCodeUnchanged=False,
                           sourceAfterError={"type": type(error).__name__, "message": str(error)})
        if receipt["testsExecuted"]:
            counts = count_logs(output, plan)
            save(output / "counts.json", counts)
            receipt["passed"] = (receipt["status"] == "executed" and counts["passed"]
                                 and all(row["status"] == "passed" for row in receipt["steps"]))
            receipt["status"] = "passed" if receipt["passed"] else "failed"
        artifacts = {}
        for path in sorted(output.rglob("*")):
            relative = path.relative_to(output).as_posix()
            if path.is_file() and not path.is_symlink() and relative not in ("receipt.json", "manifest.json") and not relative.startswith(("cache/", "tmp/")):
                artifacts[relative] = file_fact(path)
        save(output / "manifest.json", artifacts)
        receipt.update(endedAt=now(), seconds=round(time.monotonic()-monotonic, 6),
                       workflowSHA256=sha(workflow), toolSHA256=sha(Path(__file__).read_bytes()),
                       manifest=file_fact(output / "manifest.json"))
        save(output / "receipt.json", receipt)
    print(json.dumps({"output": str(output), "status": receipt["status"], "passed": receipt["passed"],
                      "testsExecuted": receipt["testsExecuted"], "receipt": file_fact(output / "receipt.json")}))
    return 1 if receipt["status"] == "failed" else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-root", required=True)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--output", required=True, help="Fresh absolute directory below /mouse65-artifacts")
    parser.add_argument("--execute", action="store_true", help="Explicitly execute the four exact blocks once; default only prepares the plan")
    args = parser.parse_args()
    try:
        return run(args)
    except (OSError, ValueError, KeyError, subprocess.SubprocessError, yaml.YAMLError) as error:
        print(f"Preflight refused: {type(error).__name__}: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
