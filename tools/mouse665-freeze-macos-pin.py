#!/usr/bin/env python3
"""Local read-only source-evidence review; write a pin only for a complete successful run."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import zipfile


def finalize_review_pin(publisher, output, pin, candidate):
    """Validate a private staging file before publishing a fresh review output."""
    output = Path(output)
    publisher.require(not output.exists() and not output.is_symlink(), 'Review output already exists')
    output.parent.mkdir(parents=True, exist_ok=True)
    payload = (json.dumps(pin, ensure_ascii=False, indent=2) + '\n').encode('utf-8')
    descriptor, name = tempfile.mkstemp(prefix='.' + output.name + '.review-', suffix='.json', dir=output.parent)
    staging = Path(name)
    try:
        with os.fdopen(descriptor, 'wb') as stream:
            stream.write(payload)
            stream.flush()
            os.fsync(stream.fileno())
        configured = publisher.configure(staging)
        publisher.require(configured == pin, 'Configured pin changed during validation')
        publisher.verify_candidate('macos', candidate, configured)
        publisher.require(staging.read_bytes() == payload, 'Staged pin bytes changed during validation')
        publisher.require(not output.exists() and not output.is_symlink(), 'Review output appeared during validation')
        os.replace(staging, output)
    finally:
        staging.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--evidence', type=Path, required=True)
    parser.add_argument('--source-tree', type=Path, required=True)
    parser.add_argument('--publisher-tree', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    spec = importlib.util.spec_from_file_location('reviewed_mouse65_publisher', args.publisher_tree / 'tools/mouse665-macos-publish.py')
    P = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(P)
    root, tree = args.evidence.resolve(), args.source_tree.resolve()
    run, jobs, artifacts = (P.read(root / name) for name in ('run.json', 'jobs.json', 'artifacts.json'))
    ref = P.read(root / 'source-ref.json')
    source = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip()
    P.require(run.get('status') == 'completed' and run.get('conclusion') == 'success', 'Whole exact source run must have succeeded before pinning')
    P.require(run.get('head_sha') == source == ref.get('object', {}).get('sha')
              and ref.get('ref') == 'refs/heads/' + P.SOURCE_BRANCH,
              'Current source branch, actual checkout and successful run differ')
    P.require(run.get('head_branch') == P.SOURCE_BRANCH and run.get('path') == P.SOURCE_WORKFLOW
              and run.get('repository', {}).get('full_name') == P.SOURCE_REPO
              and run.get('head_repository', {}).get('full_name') == P.SOURCE_REPO
              and run.get('event') == 'push', 'Exact authorized source workflow/repository binding required')
    P.require(type(run.get('id')) is int and type(run.get('run_attempt')) is int and run['run_attempt'] > 0,
              'Exact source run and attempt required')
    P.require(subprocess.run(['git', 'diff', '--quiet', 'HEAD'], cwd=tree).returncode == 0,
              'Reviewed source checkout contains tracked modifications')
    expected_runners = {'public-readiness': 'ubuntu-24.04', 'tv-contracts': 'ubuntu-24.04', 'mouse-arm64': 'macos-26'}
    P.require(jobs.get('total_count') == len(P.JOB_NAMES) and len(jobs.get('jobs', [])) == len(P.JOB_NAMES),
              'Complete untruncated source job list required')
    source_jobs, pinned_jobs = {}, {}
    for key, name in P.JOB_NAMES.items():
        matches = [job for job in jobs['jobs'] if job.get('name') == name]
        P.require(len(matches) == 1, 'Missing or duplicate source job: ' + key)
        job = matches[0]
        P.require(job.get('status') == 'completed' and job.get('conclusion') == 'success'
                  and job.get('run_id') == run['id'] and job.get('run_attempt') == run['run_attempt']
                  and job.get('head_sha') == source and job.get('labels') == [expected_runners[key]],
                  'Unsuccessful or mismatched source job: ' + key)
        source_jobs[key] = job
        pinned_jobs[key] = {'id': job['id'], 'name': name, 'runner': expected_runners[key]}
    P.require(artifacts.get('total_count') == len(artifacts.get('artifacts', [])),
              'Complete untruncated source artifact list required')
    purposes = {'macos-candidate': (P.KINDS['macos']['candidate'], 'mouse-arm64')}
    purposes.update({key: (name + str(run['run_attempt']), P.ARTIFACT_JOBS[key]) for key, name in P.PROOF_NAMES.items()})
    pinned_artifacts = {}
    for key, (name, job_key) in purposes.items():
        matches = [item for item in artifacts['artifacts'] if item.get('name') == name]
        P.require(len(matches) == 1, 'Missing or duplicate source artifact: ' + name)
        item = matches[0]
        archive = root / 'archives' / (key + '.zip')
        measured = P.identity(archive)
        P.require(measured == {'size': item.get('size_in_bytes'), 'sha256': str(item.get('digest', '')).removeprefix('sha256:')},
                  'Complete downloaded archive bytes differ: ' + name)
        pinned = {'id': item['id'], 'name': name, 'job': job_key, **measured, 'members': {}}
        P.require(item.get('expired') is False and item.get('workflow_run', {}).get('id') == run['id']
                  and item['workflow_run'].get('head_sha') == source
                  and item['workflow_run'].get('repository_id') == run['repository']['id']
                  and item['workflow_run'].get('head_repository_id') == run['head_repository']['id'],
                  'Artifact source/repository identity differs: ' + name)
        job = source_jobs[job_key]
        P.require(job['started_at'] <= item['created_at'] <= item['updated_at'] <= job['completed_at'],
                  'Artifact belongs to another job or attempt: ' + name)
        with zipfile.ZipFile(archive) as bundle:
            for member in bundle.infolist():
                if member.is_dir():
                    continue
                P.safe_name(member.filename)
                P.require(member.filename not in pinned['members'], 'Duplicate archive member')
                with bundle.open(member) as stream:
                    digest = hashlib.file_digest(stream, 'sha256').hexdigest()
                pinned['members'][member.filename] = {'size': member.file_size, 'sha256': digest}
        P.validate_member_map(pinned['members'])
        # The reviewed extractor also rejects links, special files, encrypted
        # entries, case collisions, oversized data and any unlisted content.
        target = root / 'reviewed' / key
        P.extract(archive, target, pinned['members'])
        pinned_artifacts[key] = pinned
    template = P.read(args.publisher_tree / P.PIN_PATH)
    P.require(template.get('template') is True and template.get('readiness') == 'NOT_READY',
              'Freeze from the reviewed empty template only')
    pin = {**template, 'template': False, 'readiness': 'READY', 'source': source,
           'workflowSha256': P.sha(tree / P.SOURCE_WORKFLOW), 'run': run['id'], 'attempt': run['run_attempt'],
           'jobs': pinned_jobs, 'artifacts': pinned_artifacts,
           'files': {'macos': pinned_artifacts['macos-candidate']['members']}}
    P.require(args.output.resolve() != (args.publisher_tree / P.PIN_PATH).resolve(),
              'Write review output first; do not silently replace the active publisher pin')
    finalize_review_pin(P, args.output, pin, root / 'reviewed/macos-candidate')
    print(json.dumps({'source': source, 'run': run['id'], 'attempt': run['run_attempt'],
                      'archives': {key: {'id': value['id'], 'size': value['size'], 'sha256': value['sha256'], 'members': len(value['members'])}
                                   for key, value in pinned_artifacts.items()},
                      'pin': str(args.output), 'publicationActivated': False}, indent=2))


if __name__ == '__main__':
    main()
