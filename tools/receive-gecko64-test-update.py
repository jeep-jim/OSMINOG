#!/usr/bin/env python3
"""Receive the unchanged reviewed TEST engine for the Android64 UI update.

All producer provenance, native payload, ZIP and complete-license checks remain
in the original63 reader. Only this explicitly owned consumer and its resulting
intake schema are new. No Gecko compilation or public-engine fallback occurs.
"""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path


SPEC = importlib.util.spec_from_file_location(
    'mouse64_retained_engine_intake', Path(__file__).with_name('receive-gecko-test-update.py'))
ENGINE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(ENGINE)
U, need, REPO = ENGINE.U, ENGINE.need, ENGINE.REPO
SOURCE_BRANCH = 'mouse/android64-simplify'
SOURCE_WORKFLOW_NAME = 'Mouse64 interface test update source and gestures'
PIN_SHA256 = 'ba5116f73c2a8b4fcb4b91ce5b0580af733365b338a174b93555ebe65572df3f'


def validate_consumer_environment(environment):
    need(environment.get('CI') == 'true' and environment.get('GITHUB_ACTIONS') == 'true'
         and environment.get('GITHUB_REPOSITORY') == REPO
         and environment.get('GITHUB_REF_NAME') == SOURCE_BRANCH
         and environment.get('GITHUB_WORKFLOW') == SOURCE_WORKFLOW_NAME,
         'Only the owned Android64 interface test workflow may receive this engine')


def validate_reviewed_pin(raw, digest):
    need(digest == PIN_SHA256 and hashlib.sha256(raw).hexdigest() == PIN_SHA256,
         'The unchanged reviewed Android63 custom-engine pin is required')
    pin = U.parse_json(raw)
    return pin, ENGINE.validate_pin(pin)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pin', type=Path, required=True)
    parser.add_argument('--pin-sha256', required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    validate_consumer_environment(os.environ)
    pin, engine = validate_reviewed_pin(U.read_small(args.pin, U.MIB), args.pin_sha256)
    need(not args.output.exists() and args.output.is_absolute(), 'Fresh absolute output required')
    args.output.mkdir(mode=0o700)
    budget = U.Budget(1800)
    client = U.GitHub(os.environ.get('GH_TOKEN'), args.output, budget)
    ENGINE.verify_api(client, pin)
    inventories = {}
    for role, artifact in [('maven', engine['provenance']['artifact']), ('evidence', pin['evidenceArtifact'])]:
        download = {'id': artifact['id'], 'sizeInBytes': artifact['size'], 'digest': 'sha256:' + artifact['sha256']}
        archive, _ = client.archive(download, role)
        inventories[role] = U.extract_zip(archive, args.output / role, budget)
    verified = ENGINE.check_diagnostic(pin, args.output / 'maven', args.output / 'evidence', inventories['maven'], budget)
    manifest = {'schema': 'mouse-home64-test-engine-intake/v1', 'releaseMode': 'test', 'customEngine': True,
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
