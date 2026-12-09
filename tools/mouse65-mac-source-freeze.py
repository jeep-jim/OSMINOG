#!/usr/bin/env python3
"""Transport-only Mac65 source-pin freezer; immutable publisher readers decide acceptance."""
import argparse
import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

SOURCE_REPO = 'jeep-jim/OSMINOG'
RELEASE_REPO = 'jeep-jim/OSMINOG-Releases'
BRANCH = 'mouse/read-only-mac65-source-pin'
WORKFLOW = '.github/workflows/mouse65-mac-source-freeze.yml'
SPEC = 'tools/mouse65-mac-source-freeze.json'
PUBLISHER = '4dc2435227926661c6a6ef6becbc198687be6545'
PUBLISHER_BLOB = 'eb8d1e242991a5c6edfbbed4eea6ba695d8ba0ec'
TEMPLATE = 'fb3711fd225b45ea893ce0439b6ae7456673f106'
READER = '9759817556043950ddabf10e691b3edf43533c1e'

def require(value, message):
    if not value:
        raise ValueError(message)

def git(tree, *args):
    return subprocess.check_output(['git', '-C', str(tree), *args], text=True, timeout=90).strip()

def immutable(tree, commit):
    require(git(tree, 'rev-parse', 'HEAD') == commit, 'Immutable checkout commit differs')
    require(not git(tree, 'status', '--porcelain', '--untracked-files=no'), 'Immutable tracked checkout changed')

def module(tree, relative, name):
    spec = importlib.util.spec_from_file_location(name, Path(tree) / relative)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result

def context(root):
    require(os.environ.get('GITHUB_REPOSITORY') == SOURCE_REPO
            and os.environ.get('GITHUB_REF') == 'refs/heads/' + BRANCH
            and os.environ.get('GITHUB_WORKFLOW_REF') == SOURCE_REPO + '/' + WORKFLOW + '@refs/heads/' + BRANCH
            and os.environ.get('GITHUB_EVENT_NAME') == 'push', 'Unexpected read-only freezer execution')
    sha = os.environ.get('GITHUB_SHA', '')
    run, attempt = os.environ.get('GITHUB_RUN_ID', ''), os.environ.get('GITHUB_RUN_ATTEMPT', '')
    require(re.fullmatch('[a-f0-9]{40}', sha) and re.fullmatch('[1-9][0-9]*', run)
            and re.fullmatch('[1-9][0-9]*', attempt), 'Exact operator execution required')
    immutable(root, sha)
    return {'repository': SOURCE_REPO, 'workflow': WORKFLOW, 'branch': BRANCH,
            'sha': sha, 'runId': int(run), 'attempt': int(attempt)}

class OriginalAPI:
    def __init__(self, directory, p):
        self.directory, self.p = directory, p
        self.cache, self.records = {}, []
        directory.mkdir(parents=True, exist_ok=False)

    def __call__(self, endpoint, method='GET', data=None, missing=False):
        require(method == 'GET' and data is None and missing is False
                and isinstance(endpoint, str) and endpoint.startswith('repos/' + SOURCE_REPO + '/'),
                'Only source-repository GitHub GET requests are permitted')
        if endpoint in self.cache:
            return copy.deepcopy(self.cache[endpoint])
        completed = subprocess.run(['gh', 'api', '--method', 'GET', endpoint],
                                   capture_output=True, timeout=120)
        target = self.directory / ('%03d.json' % (len(self.records) + 1))
        target.write_bytes(completed.stdout)
        require(completed.returncode == 0, 'Original GitHub API GET failed: ' + endpoint)
        require(0 < len(completed.stdout) <= 16 * 1024**2, 'Original API body exceeds bound')
        value = json.loads(completed.stdout)
        self.records.append({'endpoint': endpoint, 'file': target.name, **self.p.identity(target)})
        self.p.write(self.directory / 'index.json', self.records)
        self.cache[endpoint] = value
        return copy.deepcopy(value)

def freeze(args, p, r, spec, execution):
    source_tree = args.source_tree.resolve()
    immutable(source_tree, spec['source'])
    require(not args.output.exists() and not args.work.exists(), 'Fresh output and work directories required')
    args.output.mkdir(parents=True)
    args.work.mkdir(parents=True)
    api = OriginalAPI(args.output / 'api', p)
    p.api = api
    base = 'repos/' + SOURCE_REPO + '/actions'
    run = api(base + '/runs/%s/attempts/%s' % (spec['run'], spec['attempt']))
    require(run.get('id') == spec['run'] and run.get('run_attempt') == spec['attempt']
            and run.get('head_sha') == spec['source'] and run.get('head_branch') == p.SOURCE_BRANCH
            and run.get('path') == p.SOURCE_WORKFLOW and run.get('event') in ('push', 'workflow_dispatch')
            and run.get('repository', {}).get('full_name') == SOURCE_REPO
            and run.get('head_repository', {}).get('full_name') == SOURCE_REPO
            and run.get('status') == 'completed' and run.get('conclusion') == 'success',
            'Exact whole successful Mac source attempt required')
    source_ref = api('repos/' + SOURCE_REPO + '/git/ref/heads/' + p.SOURCE_BRANCH)
    require(source_ref.get('object', {}).get('sha') == spec['source'], 'Current source branch differs')
    jobs_body = api(base + '/runs/%s/attempts/%s/jobs?per_page=100' % (spec['run'], spec['attempt']))
    jobs = jobs_body.get('jobs', [])
    expected_keys = p.required_jobs({'scope': 'macos'})
    require(jobs_body.get('total_count') == len(jobs) == len(expected_keys),
            'Complete three-job source attempt required')
    expected_names = {p.JOB_NAMES[key] for key in expected_keys}
    require({job.get('name') for job in jobs} == expected_names, 'Source job set differs')
    by_name = {job['name']: job for job in jobs}
    job_pins = {}
    for key in sorted(expected_keys):
        job, runner = by_name[p.JOB_NAMES[key]], 'macos-26' if key == 'mouse-arm64' else 'ubuntu-24.04'
        require(job.get('run_id') == spec['run'] and job.get('run_attempt') == spec['attempt']
                and job.get('head_sha') == spec['source'] and job.get('labels') == [runner]
                and job.get('status') == 'completed' and job.get('conclusion') == 'success',
                'Exact successful source job required: ' + key)
        job_pins[key] = {'id': job['id'], 'name': job['name'], 'runner': runner}
    artifact_body = api(base + '/runs/%s/artifacts?per_page=100' % spec['run'])
    rows = artifact_body.get('artifacts', [])
    require(artifact_body.get('total_count') == len(rows), 'Incomplete source artifact API')
    pin = copy.deepcopy(p.read(args.template_tree / p.PIN_PATH))
    require(pin.get('template') is True and pin.get('readiness') == 'NOT_READY'
            and all(pin.get(key) is None for key in ('source', 'workflowSha256', 'run', 'attempt'))
            and all(pin.get(key) == {} for key in ('jobs', 'artifacts', 'files')), 'Original empty template required')
    pin.update(template=False, readiness='READY', source=spec['source'], run=spec['run'],
               attempt=spec['attempt'], jobs=job_pins, artifacts={}, files={})
    pin['workflowSha256'] = p.sha(source_tree / p.SOURCE_WORKFLOW)
    prepared = args.work / 'prepared'
    prepared.mkdir()
    archives = args.output / 'archives'
    archives.mkdir()
    purposes = [pin['scope'] + '-candidate', *p.PLATFORM_PROOFS[pin['scope']]]
    for key in purposes:
        candidate = key.endswith('-candidate')
        kind = key.removesuffix('-candidate')
        job_key = p.ARTIFACT_JOBS[kind]
        job = by_name[p.JOB_NAMES[job_key]]
        name = p.KINDS[kind]['candidate'] if candidate else p.PROOF_NAMES[key] + str(spec['attempt'])
        matches = [row for row in rows if row.get('name') == name
                   and job['started_at'] <= row.get('created_at', '') <= row.get('updated_at', '') <= job['completed_at']]
        require(len(matches) == 1, 'Exactly one original archive in the producing job required: ' + key)
        row = matches[0]
        digest = row.get('digest', '')
        require(isinstance(digest, str) and re.fullmatch('sha256:[a-f0-9]{64}', digest), 'Artifact SHA256 required')
        item = {'id': row['id'], 'name': name, 'job': job_key,
                'size': row['size_in_bytes'], 'sha256': digest[7:]}
        p.validate_file_pin({field: item[field] for field in ('size', 'sha256')})
        p.verify_artifact_record(row, item, run, job)
        archive = archives / (key + '.zip')
        p.download_artifact(SOURCE_REPO, item, archive)
        item['members'] = r.inventory(p, archive)
        destination = prepared / 'candidates' / kind if candidate else prepared / 'proofs' / key
        p.extract(archive, destination, item['members'])
        pin['artifacts'][key] = item
        if candidate:
            pin['files'][kind] = copy.deepcopy(item['members'])
    provisional = prepared / 'reviewed-pin.json'
    p.write(provisional, pin)
    pin = p.configure(provisional)
    provenance = p.source_provenance(pin)
    p.write(args.output / 'source-provenance.json', provenance)
    verified = p.verify_prepared(prepared, source_tree, pin)
    p.write(args.output / 'verified-proofs.json', verified)
    immutable(source_tree, spec['source'])
    immutable(args.publisher_tree, PUBLISHER)
    immutable(args.template_tree, TEMPLATE)
    immutable(args.reader_tree, READER)
    for key, item in pin['artifacts'].items():
        require(p.identity(archives / (key + '.zip')) == {field: item[field] for field in ('size', 'sha256')},
                'Original archive changed during verification')
    receipt = {'schema': 1, 'execution': execution, 'source': spec, 'publisherReader': PUBLISHER,
               'publisherHelperBlob': PUBLISHER_BLOB, 'templateCommit': TEMPLATE, 'inventoryAndTransportReader': READER,
               'configurePassed': True, 'sourceProvenancePassed': True, 'verifyPreparedPassed': True,
               'publicationTriggered': False, 'sourceOrPublisherRefChanged': False,
               'archives': {key: {field: item[field] for field in ('id', 'name', 'job', 'size', 'sha256')}
                            for key, item in pin['artifacts'].items()}}
    encoded, manifest = r.emit_chunks({'source-reviewed-pin.json': pin, 'freeze-receipt.json': receipt})
    for name, raw in encoded.items():
        (args.output / name).write_bytes(raw)
    p.write(args.output / 'result-manifest.json', manifest)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('root', 'publisher-tree', 'template-tree', 'reader-tree'):
        parser.add_argument('--' + name, type=Path, required=True)
    parser.add_argument('--source-tree', type=Path)
    parser.add_argument('--output', type=Path)
    parser.add_argument('--work', type=Path)
    parser.add_argument('--context-only', action='store_true')
    args = parser.parse_args()
    execution = context(args.root.resolve())
    for tree, commit in ((args.publisher_tree, PUBLISHER), (args.template_tree, TEMPLATE), (args.reader_tree, READER)):
        immutable(tree, commit)
    require(git(args.publisher_tree, 'rev-parse', 'HEAD:tools/mouse665-macos-publish.py') == PUBLISHER_BLOB,
            'Frozen Mac publisher helper blob differs')
    r = module(args.reader_tree, 'tools/mouse665-windows-source-review.py', 'frozen_source_review_transport')
    p = module(args.publisher_tree, 'tools/mouse665-macos-publish.py', 'frozen_mac_source_publisher')
    spec = r.check_spec(args.root / SPEC)
    if args.context_only:
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='ascii') as stream:
            stream.write('source=' + spec['source'] + '\n')
        print(json.dumps({'context': execution, 'source': spec}, separators=(',', ':')))
        return
    require(args.source_tree is not None and args.output is not None and args.work is not None,
            'Exact source checkout, result and work paths required')
    freeze(args, p, r, spec, execution)

if __name__ == '__main__':
    main()
