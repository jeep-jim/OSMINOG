#!/usr/bin/env python3
"""Read-only independent audit of the already published Mouse50 installer.

This is a local execution, not the original publisher job. It verifies the
immutable failed-run receipt provenance before reusing the unchanged public
delivery checker. Every HTTP request is anonymous. Nothing is republished.
"""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path, PurePosixPath
import stat
import sys
from types import SimpleNamespace
import zipfile

REPO = 'jeep-jim/OSMINOG-Releases'
ORIGIN = 'e6dd885794b3fdbdc10dd1045b124204eff86302'
RUN = 46552395019
JOB = 142318935341
ARTIFACT = 15441543509
ARCHIVE_SIZE = 4236913
ARCHIVE_SHA = '21c0de4046431280df06b0576dcb8db3e265c78f6a0f1c14b34b50e1684ad275'
RECEIPT_SHA = '4716987c75d1b228677cc3ef82bc42a1617495b116138c6b600162c5d5fe8995'
FAILED_SHA = 'd0d6c81817322acb19b556d20bb0222a91c79bca99e1b1975d990d386c6378ff'
PIN_SHA = 'eff4dcc20160f42e038f452dda617170697f9c87393a753ad8939e1e3bcbaf88'
CHECKER_SHA = 'e60c434852ef4502f2e305670cb2090793d9431940e7cb32fcf6ac14631fa13e'
WORKFLOW = '.github/workflows/publish-mouse650-owner-update.yml'
API = 'https://api.github.com/repos/' + REPO
ARTIFACT_URL = f'https://github.com/{REPO}/actions/runs/{RUN}/artifacts/{ARTIFACT}'


def need(value, message):
    if not value:
        raise ValueError(message)


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def archive_members(path):
    raw = path.read_bytes()
    need(len(raw) == ARCHIVE_SIZE and digest(raw) == ARCHIVE_SHA,
         'Original receipt archive size/SHA mismatch')
    expected = {
        'mouse650-public-services.json', 'mouse650-public-services-source.json',
        'mouse650-owner-update/android-evidence.zip',
        'mouse650-owner-update/mac-evidence.zip',
        'mouse650-owner-update/public-downloads.json',
        'mouse650-owner-update/receipt.json',
        'mouse650-owner-update/source-SHA256SUMS.txt',
        'mouse650-owner-update/verification-evidence.json',
    }
    with zipfile.ZipFile(path) as archive:
        infos = archive.infolist()
        need(len(infos) == len(expected) and {item.filename for item in infos} == expected,
             'Unexpected or duplicated receipt archive members')
        for item in infos:
            name = PurePosixPath(item.filename)
            need(not name.is_absolute() and '..' not in name.parts and '\\' not in item.filename
                 and not item.is_dir() and not stat.S_ISLNK(item.external_attr >> 16)
                 and 0 < item.file_size < 8 * 1024 * 1024, 'Unsafe archive member')
        return {item.filename: archive.read(item) for item in infos}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--publisher-root', type=Path, required=True)
    parser.add_argument('--archive', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--origin-output', type=Path, required=True)
    args = parser.parse_args()
    need(not args.output.exists() and not args.origin_output.exists(), 'Output must be new')
    checker = args.publisher_root / 'tools/mouse650-public-downloads.py'
    need(digest(checker.read_bytes()) == CHECKER_SHA, 'Public checker bytes changed')
    spec = importlib.util.spec_from_file_location('mouse650_public_checker', checker)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    need(not any(key.lower() in ('authorization', 'cookie') for key in module.HEADERS),
         'Public checker must use anonymous requests')
    report = {
        'schema': 1, 'version': '6.0.50', 'startedAt': module.timestamp(),
        'scope': 'independent-local-public-delivery-audit',
        'ok': False, 'status': 'in_progress', 'siteVerified': False, 'websiteVerified': False,
        'fullAcceptance': False, 'physicalPhoneVerified': False,
        'freshPublisherInstallVerified': False, 'installerBytesSaved': False,
        'windowsLinuxInstallerBytesRequested': False, 'upstreamInstallerBytesRequested': False,
        'auditContext': {
            'execution': 'local Python process, outside GitHub Actions',
            'httpAuthentication': 'none; all API, raw, site and installer requests anonymous',
            'githubEnvironmentSynthesized': False, 'externalMutationsPerformed': False,
            'scriptSHA256': digest(Path(__file__).read_bytes()),
            'checker': {'sha256': CHECKER_SHA,
                        'url': f'https://github.com/{REPO}/blob/{ORIGIN}/tools/mouse650-public-downloads.py'},
        },
    }
    reader = module.Reader(30, 600)
    origin_proof = {}
    try:
        members = archive_members(args.archive)
        receipt_raw = members['mouse650-owner-update/receipt.json']
        failed_raw = members['mouse650-owner-update/public-downloads.json']
        need(digest(receipt_raw) == RECEIPT_SHA and digest(failed_raw) == FAILED_SHA,
             'Original publication/failure receipt bytes changed')
        receipt, failed = json.loads(receipt_raw), json.loads(failed_raw)
        pin_raw = (args.publisher_root / 'tools/mouse650-owner-update-pin.json').read_bytes()
        need(digest(pin_raw) == PIN_SHA, 'Immutable source pin changed')
        pin = json.loads(pin_raw)
        module.check_pin(pin)
        run, run_meta = reader.json(API + f'/actions/runs/{RUN}/attempts/1')
        need(run['id'] == RUN and run['head_sha'] == ORIGIN and run['run_attempt'] == 1
             and run['path'] == WORKFLOW and run['event'] == 'push' and run['head_branch'] == 'main'
             and run['status'] == 'completed' and run['conclusion'] == 'failure'
             and run['repository']['full_name'] == REPO, 'Original failed publisher run mismatch')
        jobs, jobs_meta = reader.json(API + f'/actions/runs/{RUN}/attempts/1/jobs?per_page=100')
        need(jobs['total_count'] == len(jobs['jobs']) == 2, 'Incomplete original jobs')
        job = next((item for item in jobs['jobs'] if item['id'] == JOB), None)
        need(job is not None and job['run_id'] == RUN and job['head_sha'] == ORIGIN
             and job['name'] == 'owner-update' and job['status'] == 'completed'
             and job['conclusion'] == 'failure', 'Original publishing job mismatch')
        expected_steps = {
            3: ('Require public Mouse ID and Flash readiness', 'success'),
            4: ('Publish exact successful Mac50 candidate and advance49 feed', 'success'),
            5: ('Independently verify exact50 public website and DMG bytes', 'failure'),
            6: ('Preserve source, public bytes and channel lease receipts', 'success'),
        }
        steps = {step['number']: step for step in job['steps']}
        for number, (name, conclusion) in expected_steps.items():
            need(steps[number]['name'] == name and steps[number]['status'] == 'completed'
                 and steps[number]['conclusion'] == conclusion, 'Original step outcome mismatch')
        need([step['number'] for step in job['steps'] if step['conclusion'] == 'failure'] == [5],
             'Original job had another failure')
        need(any(item['name'] == 'preflight' and item['conclusion'] == 'success'
                 for item in jobs['jobs']), 'Original preflight did not pass')
        artifact, artifact_meta = reader.json(API + f'/actions/artifacts/{ARTIFACT}')
        need(artifact['id'] == ARTIFACT and artifact['name'] == 'mouse650-owner-update-receipt-1'
             and artifact['size_in_bytes'] == ARCHIVE_SIZE and artifact['digest'] == 'sha256:' + ARCHIVE_SHA
             and artifact['expired'] is False and artifact['workflow_run']['id'] == RUN
             and artifact['workflow_run']['head_sha'] == ORIGIN
             and artifact['workflow_run']['head_branch'] == 'main', 'Original artifact provenance mismatch')
        origin_context = {
            'repository': REPO, 'workflow': WORKFLOW, 'commit': ORIGIN, 'run': RUN,
            'attempt': 1, 'publisherStepOutcome': 'success',
            'binding': 'same_job_successful_previous_step_and_local_receipt',
        }
        need(failed['publisherContext'] == origin_context and failed['ok'] is False
             and failed['status'] == 'failed' and 'dmgFull' not in failed
             and failed['error'] == {'type': 'Unavailable', 'message': 'HTTP 403 at ' + API
                                    + '/releases/tags/quadro-macos-v6.0.50-arm64'},
             'Original public failure/context differs')
        need(failed['publisherReceipt']['sha256'] == RECEIPT_SHA
             and failed['publisherReceipt']['bytes'] == len(receipt_raw), 'Receipt linkage mismatch')
        payload = module.check_publisher(pin, PIN_SHA, receipt, origin_context)
        services = json.loads(members['mouse650-public-services.json'])
        need(services['ready'] and services['stun']['ok'], 'Original public readiness failed')
        for kind, pinned in pin['evidenceArtifacts'].items():
            evidence = members[f'mouse650-owner-update/{kind}-evidence.zip']
            need(len(evidence) == pinned['archiveSize'] and digest(evidence) == pinned['archiveSHA256'],
                 'Archived native/Mac evidence identity changed')
        origin_proof = {'run': {'data': run, 'readback': run_meta},
                        'jobs': {'data': jobs, 'readback': jobs_meta},
                        'artifact': {'data': artifact, 'readback': artifact_meta}}
        report.update({
            'originPublisherContext': origin_context,
            'publisherContext': {**origin_context, 'binding': 'independently_verified_archived_origin'},
            'originWorkflowConclusion': 'failure',
            'originFailure': {'error': failed['error'], 'finishedAt': failed['finishedAt'],
                              'member': 'mouse650-owner-update/public-downloads.json',
                              'bytes': len(failed_raw), 'sha256': FAILED_SHA},
            'originArtifact': {'id': ARTIFACT, 'url': ARTIFACT_URL,
                               'bytes': ARCHIVE_SIZE, 'sha256': ARCHIVE_SHA},
            'publisherReceipt': {'artifactURL': ARTIFACT_URL,
                                 'member': 'mouse650-owner-update/receipt.json',
                                 'bytes': len(receipt_raw), 'sha256': RECEIPT_SHA},
            'pin': {'bytes': len(pin_raw), 'sha256': PIN_SHA, 'source': pin['source'],
                    'sourceRun': pin['run'], 'sourceAttempt': pin['attempt'], 'files': pin['files'],
                    'url': f'https://github.com/{REPO}/blob/{ORIGIN}/tools/mouse650-owner-update-pin.json'},
        })
        # This library call does not invoke the original main/check_context or
        # set GitHub environment variables. The archived origin is explicit.
        module.verify_public(reader, pin, receipt, origin_context, payload,
                             SimpleNamespace(wait_seconds=120, poll_seconds=10), report)
        report['upstreamDmg'] = {
            'status': 'verified_by_original_publisher_full_get',
            'proof': receipt['publicDmg'], 'repeatedDownload': False,
            'originRun': RUN, 'originArtifact': ARTIFACT, 'originReceiptSHA256': RECEIPT_SHA,
        }
    except Exception as error:
        report.update({'ok': False, 'status': 'failed',
                       'error': {'type': type(error).__name__, 'message': str(error)}})
    finally:
        report['finishedAt'] = module.timestamp()
        args.origin_output.write_text(json.dumps(origin_proof, ensure_ascii=False, indent=2) + '\n')
        origin_raw = args.origin_output.read_bytes()
        report['originAPIEvidence'] = {'file': args.origin_output.name, 'bytes': len(origin_raw),
                                      'sha256': digest(origin_raw)}
        args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({key: report.get(key) for key in ('ok', 'status', 'scope', 'error', 'finishedAt', 'dmgFull')},
                     ensure_ascii=False))
    return 0 if report['ok'] else 1


if __name__ == '__main__':
    sys.exit(main())
