#!/usr/bin/env python3
"""Receive an explicitly diagnostic custom Gecko for an owner-requested test update.

This is not production admission. Only bounded transport/archive utilities are
shared with the production receiver; its qualification functions are not called.
"""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import tempfile


def load_utilities():
    path = Path(__file__).with_name('receive-gecko-production.py')
    spec = importlib.util.spec_from_file_location('mouse_test_archive_utilities', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


U = load_utilities()
REPO = 'jeep-jim/OSMINOG'
WORKFLOW = '.github/workflows/mouse-android63-fat-bootstrap-check.yml'
BRANCH = 'mouse/android63-fat-bootstrap-check'
SOURCE = '5b872215fd2d606ec667114785db36781dffe0b8'
NATIVE_RUN = 48199628181
BUILD_ID = '20261209005154'
COORDINATE = 'black.mouse.geckoview:geckoview-rgba:161.0.' + BUILD_ID + '-mouse-rgba1'
AAR_MEMBER = ('black/mouse/geckoview/geckoview-rgba/161.0.' + BUILD_ID + '-mouse-rgba1/'
              'geckoview-rgba-161.0.' + BUILD_ID + '-mouse-rgba1.aar')
LICENSE = {'path': U.LICENSE_PAGE, 'bytes': 303455,
           'sha256': 'fd93b9201bf88b85a5b978348111ea864fd4016a492a579ac5f6db3c843849a5'}
ORIGINAL_MANIFESTS = {
    'armeabi-v7a': 'abb14a71bd9dee5bc4ea89d824d618d327a89cd14d18d008369a19cd79306c6f',
    'arm64-v8a': '84d656879b8da78558153ba708fef2bb01d9fad9fcc0500ee70f3013b1bec382',
    'x86_64': '606efd4bea3954034837538ad6b5d173a9d97fe913fe3043f74cfeba2c67a077',
}


def need(value, message):
    if not value:
        raise ValueError(message)


def artifact_record(value):
    need(type(value) is dict and set(value) == {'id', 'name', 'size', 'sha256'}, 'Closed artifact identity required')
    need(U.integer(value['id']) and U.integer(value['size'], U.MAX_ARCHIVE)
         and U.sha(value['sha256']) and type(value['name']) is str
         and re.fullmatch(r'[A-Za-z0-9_-]{1,200}', value['name']), 'Invalid artifact identity')


def validate_pin(pin):
    need(set(pin) == {'schema', 'template', 'enabled', 'engine', 'evidenceArtifact'}, 'Closed test-engine pin required')
    need(pin['schema'] == 'mouse-home63-test-engine-pin/v1'
         and pin['template'] is False and pin['enabled'] is True, 'Reviewed test engine required')
    engine = pin['engine']
    need(type(engine) is dict and set(engine) == {'kind', 'coordinate', 'aar', 'provenance'}
         and engine['kind'] == 'diagnostic-custom-rgba' and engine['coordinate'] == COORDINATE,
         'Only the explicitly chosen diagnostic custom engine is accepted')
    need(set(engine['aar']) == {'size', 'sha256'} and U.integer(engine['aar']['size'], U.MAX_ARCHIVE)
         and U.sha(engine['aar']['sha256']), 'Actual AAR identity required')
    origin = engine['provenance']
    need(set(origin) == {'repository', 'source', 'run', 'attempt', 'job', 'artifact', 'aarMember'}
         and origin['repository'] == REPO and re.fullmatch(r'[a-f0-9]{40}', origin['source'] or '')
         and all(U.integer(origin[k]) for k in ('run', 'attempt', 'job'))
         and origin['aarMember'] == AAR_MEMBER, 'Complete diagnostic provenance required')
    artifact_record(origin['artifact']); artifact_record(pin['evidenceArtifact'])
    need(origin['artifact']['id'] != pin['evidenceArtifact']['id'], 'Distinct Maven and diagnostic artifacts required')
    need(origin['artifact']['name'] == f"mouse63-test-gecko-maven-{origin['run']}-{origin['attempt']}"
         and pin['evidenceArtifact']['name'] == f"mouse63-fat-package-diagnostic-{origin['run']}-{origin['attempt']}",
         'Exact diagnostic artifact names required')
    return engine


def verify_api(client, pin):
    origin = pin['engine']['provenance']
    run = client.api('/actions/runs/' + str(origin['run']), 'diagnostic-run')
    need(run['id'] == origin['run'] and run['run_attempt'] == origin['attempt']
         and run['head_sha'] == origin['source'] and run['head_branch'] == BRANCH
         and run['path'] == WORKFLOW and run['event'] == 'push'
         and run['repository']['full_name'] == REPO and run['head_repository']['full_name'] == REPO
         and run['status'] == 'completed' and run['conclusion'] == 'success', 'Whole exact diagnostic must succeed')
    jobs = client.api(f"/actions/runs/{origin['run']}/attempts/{origin['attempt']}/jobs?per_page=100", 'diagnostic-jobs')
    need(jobs['total_count'] == 1 and len(jobs['jobs']) == 1, 'One original diagnostic job required')
    job = jobs['jobs'][0]
    need(job['id'] == origin['job'] and job['name'] == 'package-diagnostic'
         and job['head_sha'] == origin['source'] and job['run_id'] == origin['run']
         and job['run_attempt'] == origin['attempt'] and job['status'] == 'completed'
         and job['conclusion'] == 'success', 'Diagnostic job identity or result differs')
    for role, expected in [('maven', origin['artifact']), ('evidence', pin['evidenceArtifact'])]:
        actual = client.api('/actions/artifacts/' + str(expected['id']), role + '-artifact')
        need(actual['id'] == expected['id'] and actual['name'] == expected['name']
             and actual['size_in_bytes'] == expected['size'] and actual['digest'] == 'sha256:' + expected['sha256']
             and actual['expired'] is False and actual['workflow_run']['id'] == origin['run']
             and actual['workflow_run']['head_sha'] == origin['source']
             and actual['workflow_run']['repository_id'] == run['repository']['id']
             and actual['workflow_run']['head_repository_id'] == run['head_repository']['id']
             and job['started_at'] <= actual['created_at'] <= actual['updated_at'] <= job['completed_at'],
             'Original diagnostic artifact metadata differs')


def check_diagnostic(pin, maven, evidence, files, budget):
    origin = pin['engine']['provenance']
    read = lambda name: U.parse_json(U.read_small(evidence / name, 16 * U.MIB))
    receipt = read('diagnostic.json'); checked = read('diagnostic-maven-verification.json')
    need(receipt['schema'] == 'mouse-gecko161-fat-packaging-diagnostic/v1'
         and receipt['diagnosticCommit'] == origin['source'] and receipt['diagnosticRun'] == origin['run']
         and receipt['diagnosticAttempt'] == origin['attempt'], 'Diagnostic receipt source differs')
    for value in (receipt, checked):
        need(value['diagnosticOnly'] is True and value['productionQualified'] is False
             and value['releaseCandidate'] is False, 'Diagnostic limitations must remain explicit')
        need(value['allNativeBytesMatch'] is True and value['completeLicensePreserved'] is True,
             'Original native bytes and full license must be verified')
        U.phase_results(value['phaseResults'])
    need(receipt['finished'] is True and receipt['passed'] is True and receipt['packagingVerified'] is True
         and receipt['allNativeLicenseSourceChecksPassed'] is True and receipt['sourceBuiltCandidate'] is False
         and receipt['fullAcceptance'] is False and receipt['runtimeVerified'] is False
         and receipt['signingPerformed'] is False and 'failure' not in receipt,
         'Completed diagnostic evidence without production claims required')
    need(receipt['sourceRecipeCommit'] == SOURCE and receipt['sourceRun'] == NATIVE_RUN
         and receipt['sourceAttempt'] == 1 and receipt['sourceProducerConclusion'] == 'failure'
         and receipt['buildId'] == BUILD_ID, 'Preserved native origin must be truthful')
    need(checked['files'] == files and len(files) == 30, 'Exact complete Maven file inventory required')
    coordinate = checked['coordinate']
    need(':'.join(coordinate[k] for k in ('groupId', 'artifactId', 'version')) == COORDINATE,
         'Actual custom coordinate differs')
    aar = origin['aarMember']
    need(checked['aar'] == aar and files[aar] == {'bytes': pin['engine']['aar']['size'], 'sha256': pin['engine']['aar']['sha256']}
         and receipt['aar'] == {'path': aar, **files[aar]}, 'Pinned AAR differs from actual diagnostic')
    native = {}
    for abi, expected in ORIGINAL_MANIFESTS.items():
        path = evidence / 'abi-inputs' / abi / 'abi-manifest.json'
        need(U.file_record(path, budget)['sha256'] == expected, 'Original ABI manifest bytes differ')
        original = U.parse_json(U.read_small(path, 8 * U.MIB))
        need(original['recipeCommit'] == SOURCE and original['runId'] == NATIVE_RUN and original['attempt'] == 1
             and original['buildId'] == BUILD_ID and original['abi'] == abi and original['compiled'] is True,
             'Original compiled ABI identity differs')
        for row in original['aarMembers']:
            if row['name'].startswith('jni/'):
                need(row['name'].split('/')[1] == abi and row['name'] not in native, 'Native ABI ownership differs')
                native[row['name']] = {k: row[k] for k in ('bytes', 'sha256')}
    need(len(native) == 45 and checked['nativeMembers'] == native, 'All45 original native libraries required')
    expected_members = {row['name']: {k: row[k] for k in ('bytes', 'sha256')} for row in checked['aarMembers']}
    need(len(expected_members) == len(checked['aarMembers']) == 60, 'Complete unique AAR member declarations required')
    actual_members = {}
    with U.open_zip(maven / aar, 20000) as archive:
        entries, _ = U.zip_members(archive, 20000, 8 * U.GIB, 2 * U.GIB)
        need(set(entries) == set(expected_members), 'Complete original AAR inventory required')
        for name, item in entries.items():
            with archive.open(item) as stream:
                digest = hashlib.file_digest(stream, 'sha256').hexdigest()
            actual_members[name] = {'bytes': item.file_size, 'sha256': digest}
            need(actual_members[name] == expected_members[name], 'Original AAR member bytes differ')
        need({k: v for k, v in actual_members.items() if k.startswith('jni/')} == native, 'AAR/native binding differs')
        license_record = checked['licensePage']
        need(license_record == receipt['expectedLicense'] == LICENSE,
             'Full license declaration differs')
        with tempfile.TemporaryDirectory(prefix='test-license-', dir=evidence) as temporary:
            work = Path(temporary); omni = work / 'omni.ja'
            need(entries['assets/omni.ja'].file_size <= U.MAX_OMNI, 'Bounded omni archive required')
            with archive.open('assets/omni.ja') as source, omni.open('xb') as output:
                while chunk := source.read(U.CHUNK):
                    budget.check(); output.write(chunk)
            with U.open_license_omni(omni, work, budget) as inside:
                pages, _ = U.zip_members(inside, 20000, 512 * U.MIB, U.MAX_OMNI)
                page = pages[U.LICENSE_PAGE]
                need(0 < page.file_size <= U.MAX_LICENSE_PAGE, 'Full license page bound')
                with inside.open(page) as stream:
                    digest = hashlib.file_digest(stream, 'sha256').hexdigest()
                need(license_record == {'path': U.LICENSE_PAGE, 'bytes': page.file_size, 'sha256': digest},
                     'Actual full license page differs')
    return {'nativeOrigin': {'source': SOURCE, 'run': NATIVE_RUN, 'attempt': 1,
                            'buildId': BUILD_ID, 'producerConclusion': 'failure'},
            'licensePage': license_record, 'aarMembers': actual_members}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pin', type=Path, required=True)
    parser.add_argument('--pin-sha256', required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    need(os.environ.get('CI') == 'true' and os.environ.get('GITHUB_ACTIONS') == 'true'
         and os.environ.get('GITHUB_REPOSITORY') == REPO
         and os.environ.get('GITHUB_REF_NAME') == 'mouse/android63-test-update'
         and os.environ.get('GITHUB_WORKFLOW') == 'Mouse63 test update source and gestures', 'Owned test workflow only')
    raw = U.read_small(args.pin, U.MIB)
    need(U.sha(args.pin_sha256) and hashlib.sha256(raw).hexdigest() == args.pin_sha256, 'Reviewed pin bytes required')
    pin = U.parse_json(raw); engine = validate_pin(pin)
    need(not args.output.exists() and args.output.is_absolute(), 'Fresh absolute output required')
    args.output.mkdir(mode=0o700)
    budget = U.Budget(1800)
    client = U.GitHub(os.environ.get('GH_TOKEN'), args.output, budget)
    verify_api(client, pin)
    inventories = {}
    for role, artifact in [('maven', engine['provenance']['artifact']), ('evidence', pin['evidenceArtifact'])]:
        download = {'id': artifact['id'], 'sizeInBytes': artifact['size'], 'digest': 'sha256:' + artifact['sha256']}
        archive, _ = client.archive(download, role)
        inventories[role] = U.extract_zip(archive, args.output / role, budget)
    verified = check_diagnostic(pin, args.output / 'maven', args.output / 'evidence', inventories['maven'], budget)
    manifest = {'schema': 'mouse-home63-test-engine-intake/v1', 'releaseMode': 'test', 'customEngine': True,
                'diagnosticOnly': True, 'productionQualified': False, 'fullAcceptance': False,
                'engine': engine, 'mavenRoot': str(args.output / 'maven'), 'mavenFiles': inventories['maven'],
                'aarPath': str(args.output / 'maven' / engine['provenance']['aarMember']),
                'apiSnapshots': client.snapshots, **verified}
    U.write_new(args.output / 'intake.json', U.json_bytes(manifest))
    print(json.dumps({'intake': str(args.output / 'intake.json'),
                      'sha256': U.file_record(args.output / 'intake.json', budget)['sha256'],
                      'releaseMode': 'test', 'productionQualified': False}))


if __name__ == '__main__':
    main()
