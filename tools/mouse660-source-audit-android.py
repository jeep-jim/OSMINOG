#!/usr/bin/env python3
"""Read-only Source21 artifact audit using unchanged original Mouse60 readers."""
import argparse
import base64
import copy
import datetime as dt
import hashlib
import importlib.util
import json
import re
import stat
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

SOURCE = '9641b69d560d044e3833b3259818e9432f78d31a'
SOURCE_REPO = 'jeep-jim/OSMINOG'
RELEASE_REPO = 'jeep-jim/OSMINOG-Releases'
BRANCH = 'mouse/ui60-port-retirement'
RUNS = {'android': 47459702327, 'macos': 47459702377}
ATTEMPT = 1
READER_COMMIT = 'c4430039bb223d9113181dfba611190ae1aa33cb'
READER_TREE = '599a0f087caa9b81941be8fb79ce5532fa4bad76'
RELEASE_MAIN = 'b958e22fae4dc01d554884d0d9be283b45d4db23'
MAC_FEED_BLOB = 'b1661476e1ea537e4f843a51018a35fe9ff8c4ba'
MAX_JSON = 32 * 1024 * 1024


def need(value, message):
    if not value:
        raise ValueError(message)


def unique_json(pairs):
    result = {}
    for key, value in pairs:
        need(key not in result, 'Duplicate JSON key: ' + key)
        result[key] = value
    return result


def parse(raw):
    return json.loads(raw, object_pairs_hook=unique_json)


def digest(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def write(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def git(root, *args):
    return subprocess.check_output(['git', '-C', str(root), *args], timeout=120)


def emit(name, value):
    raw = (json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')) + '\n').encode()
    encoded = base64.b64encode(raw).decode('ascii')
    chunks = [encoded[i:i + 3072] for i in range(0, len(encoded), 3072)]
    print('MOUSE60_AUDIT_RECORD ' + json.dumps({'name': name, 'bytes': len(raw),
          'sha256': hashlib.sha256(raw).hexdigest(), 'chunks': len(chunks)}), flush=True)
    for index, chunk in enumerate(chunks, 1):
        print('MOUSE60_AUDIT_CHUNK ' + json.dumps({'name': name, 'index': index,
              'total': len(chunks), 'base64': chunk}), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-root', type=Path, required=True)
    parser.add_argument('--publisher-root', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--macos-review', type=Path)
    args = parser.parse_args()
    source_root, publisher_root, out = (x.resolve() for x in
                                      (args.source_root, args.publisher_root, args.output))
    need(not out.is_relative_to(source_root) and not out.is_relative_to(publisher_root),
         'Audit output must be outside both immutable checkouts')
    need(not out.exists() or not any(out.iterdir()), 'Fresh audit output required')
    out.mkdir(parents=True, exist_ok=True)
    report = {'schema': 'mouse60-android-artifact-audit/v1',
              'recordedAtUTC': dt.datetime.now(dt.timezone.utc).isoformat(),
              'source': SOURCE, 'run': RUNS['android'], 'attempt': ATTEMPT,
              'macosRun': RUNS['macos'], 'macosAttempt': ATTEMPT,
              'sourceAccepted': False, 'androidReadersPassed': False,
              'macosArtifactReviewAccepted': False, 'disabledProposalCreated': False,
              'enabledPinCreated': False, 'signedOrPublished': False,
              'physicalPhoneVerified': False, 'fullAcceptance': False,
              'checks': {}, 'errors': [], 'artifacts': {}, 'apiRecords': []}
    api_values = {}
    proposal = None

    def api(endpoint, method='GET', payload=None, missing=False):
        need(method == 'GET' and payload is None, 'Audit refuses every non-GET API call')
        need(endpoint.startswith('repos/' + SOURCE_REPO + '/') or
             endpoint.startswith('repos/' + RELEASE_REPO + '/'), 'Foreign API endpoint refused')
        result = subprocess.run(['gh', 'api', endpoint, '--method', 'GET'],
                                capture_output=True, timeout=120)
        need(len(result.stdout) <= MAX_JSON, 'Oversized API JSON refused')
        if result.returncode:
            need(missing and b'HTTP 404' in result.stderr, 'GitHub GET failed: ' + endpoint)
            value = None
            raw = json.dumps({'status': 404, 'endpoint': endpoint,
                              'stderr': result.stderr.decode('utf-8')[:4096]}).encode()
        else:
            raw = result.stdout
            value = parse(raw)
        name = hashlib.sha256(endpoint.encode()).hexdigest() + '.json'
        path = out / 'api' / name
        path.parent.mkdir(parents=True, exist_ok=True)
        # Preserve each observation, including repeated final provenance checks.
        if path.exists():
            name = str(len(report['apiRecords'])) + '-' + name
            path = path.parent / name
        path.write_bytes(raw)
        report['apiRecords'].append({'endpoint': endpoint, 'file': 'api/' + name,
                                    'status': 404 if value is None else 200,
                                    'size': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()})
        api_values[endpoint] = value
        return value

    def check(name, callback):
        try:
            result = callback()
            report['checks'][name] = True
            return result
        except Exception as exc:
            report['checks'][name] = False
            report['errors'].append({'check': name, 'type': type(exc).__name__, 'message': str(exc)})
            return None

    def checkouts_clean():
        need(git(source_root, 'rev-parse', 'HEAD').decode().strip() == SOURCE, 'Source checkout differs')
        need(git(publisher_root, 'rev-parse', 'HEAD').decode().strip() == READER_COMMIT,
             'Original publisher commit differs after readers')
        need(git(publisher_root, 'rev-parse', 'HEAD^{tree}').decode().strip() == READER_TREE,
             'Original publisher tree differs after readers')
        for root in (source_root, publisher_root):
            need(not git(root, 'status', '--porcelain', '--untracked-files=all').strip(),
                 'Immutable checkout modified: ' + root.name)
        return True

    def load_publisher():
        need(git(source_root, 'rev-parse', 'HEAD').decode().strip() == SOURCE, 'Source checkout differs')
        need(git(publisher_root, 'rev-parse', 'HEAD').decode().strip() == READER_COMMIT,
             'Original publisher commit differs')
        need(git(publisher_root, 'rev-parse', 'HEAD^{tree}').decode().strip() == READER_TREE,
             'Original publisher tree differs')
        for root in (source_root, publisher_root):
            need(not git(root, 'status', '--porcelain', '--untracked-files=all').strip(),
                 'Immutable checkout is dirty: ' + root.name)
        original = {}
        entries = git(publisher_root, 'ls-tree', '-rz', 'HEAD').split(b'\0')
        for entry in entries:
            if not entry:
                continue
            metadata, raw_path = entry.split(b'\t', 1)
            mode, kind, sha = metadata.decode().split()
            path = raw_path.decode()
            if kind != 'blob' or not ('660' in path or 'home60' in path):
                continue
            target = publisher_root / path
            need(target.is_file() and not target.is_symlink(), 'Missing original reader file: ' + path)
            data = target.read_bytes()
            blob = hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()
            need(blob == sha, 'Original reader bytes changed: ' + path)
            original[path] = {'gitBlob': blob, 'size': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
        need(len(original) == 38, 'Exact original38 reader set required')
        report['originalFiles'] = original
        report['readerCommit'], report['readerTree'] = READER_COMMIT, READER_TREE
        path = publisher_root / 'tools/mouse660-android-publish.py'
        spec = importlib.util.spec_from_file_location('mouse60_original_android_publisher', path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        module.api = api  # Restrict original provenance API to actual read-only GETs.
        return module

    def lifecycle(kind):
        run_id = RUNS[kind]
        base = 'repos/' + SOURCE_REPO + '/actions/runs/' + str(run_id)
        run = api(base + '/attempts/' + str(ATTEMPT))
        jobs = api(base + '/attempts/' + str(ATTEMPT) + '/jobs?per_page=100')
        artifacts = api(base + '/artifacts?per_page=100')
        workflow = '.github/workflows/' + ('mouse-android-home60.yml' if kind == 'android' else 'mouse-macos-ui60.yml')
        need((run['id'], run['run_attempt'], run['head_sha'], run['head_branch'], run['path']) ==
             (run_id, ATTEMPT, SOURCE, BRANCH, workflow), kind + ': run/source/workflow mismatch')
        need(run['event'] in ('push', 'workflow_dispatch') and
             run['repository']['full_name'] == SOURCE_REPO and
             run['head_repository']['full_name'] == SOURCE_REPO, kind + ': source origin mismatch')
        need(jobs['total_count'] == len(jobs['jobs']) and artifacts['total_count'] == len(artifacts['artifacts']),
             kind + ': incomplete API pagination')
        expected_jobs = ({'Android Mouse source, filters, vault and APK',
                          'Actual Android TV controller and retained Home'} if kind == 'android' else
                         {'Mouse60 public identity and file rendezvous readiness',
                          'Mouse60 glass chrome and retained profile contracts',
                          'Mouse60 installed macOS arm64 glass and retirement'})
        need(len(jobs['jobs']) == len(expected_jobs) and
             {j['name'] for j in jobs['jobs']} == expected_jobs and
             len({j['id'] for j in jobs['jobs']}) == len(expected_jobs),
             kind + ': every original job from the same attempt is required')
        need(jobs['jobs'] and all((j['run_id'], j['run_attempt'], j['head_sha']) ==
             (run_id, ATTEMPT, SOURCE) for j in jobs['jobs']), kind + ': foreign job identity')
        need(run['status'] == 'completed' and all(j['status'] == 'completed' for j in jobs['jobs']),
             kind + ': source workflow is still running')
        successful = run['conclusion'] == 'success' and all(j['conclusion'] == 'success' for j in jobs['jobs'])
        report[kind + 'Lifecycle'] = {'id': run_id, 'attempt': ATTEMPT, 'status': run['status'],
                                    'conclusion': run['conclusion'], 'allJobsSucceeded': successful}
        write(out / (kind + '-run.json'), run)
        write(out / (kind + '-jobs.json'), jobs)
        write(out / (kind + '-artifacts.json'), artifacts)
        return run, jobs['jobs'], artifacts['artifacts'], successful

    def unique(items, key, value):
        rows = [x for x in items if x.get(key) == value]
        need(len(rows) == 1, 'Expected one ' + key + ': ' + str(value))
        return rows[0]

    def archive(kind, p, source_state):
        run, jobs, artifacts, _ = source_state
        job = unique(jobs, 'name', p.JOBS[kind][0])
        name = 'mouse-home60-unsigned' if kind == 'unsigned' else 'mouse-home60-native-' + str(ATTEMPT)
        meta = unique(artifacts, 'name', name)
        need(job['labels'] == [p.JOBS[kind][1]] and job['status'] == 'completed',
             kind + ': wrong runner or incomplete producing job')
        owner = meta['workflow_run']
        need(meta['expired'] is False and
             (owner['id'], owner['head_sha'], owner['repository_id'], owner['head_repository_id']) ==
             (RUNS['android'], SOURCE, run['repository']['id'], run['head_repository']['id']),
             kind + ': artifact origin differs')
        need(job['started_at'] <= meta['created_at'] <= meta['updated_at'] <= job['completed_at'],
             kind + ': artifact outside producing job attempt')
        need(type(meta['size_in_bytes']) is int and 0 < meta['size_in_bytes'] <= p.LIMIT and
             re.fullmatch('sha256:[0-9a-f]{64}', meta.get('digest', '')) is not None,
             kind + ': invalid API size/digest')
        path = out / (kind + '.zip')
        with path.open('xb') as stream:
            result = subprocess.run(['gh', 'api', 'repos/' + SOURCE_REPO + '/actions/artifacts/' +
                                     str(meta['id']) + '/zip', '--method', 'GET'],
                                    stdout=stream, stderr=subprocess.PIPE, timeout=900)
        need(result.returncode == 0, kind + ': full artifact download failed')
        need(path.stat().st_size == meta['size_in_bytes'] and digest(path) == meta['digest'][7:],
             kind + ': full ZIP API size/SHA256 mismatch')
        files, total = {}, 0
        with zipfile.ZipFile(path) as bundle:
            entries = bundle.infolist()
            need(0 < len(entries) <= 4000, kind + ': archive member count outside bound')
            names = [e.filename for e in entries]
            need(len(names) == len(set(names)) == len(set(n.casefold() for n in names)),
                 kind + ': duplicate archive paths')
            for entry in entries:
                mode = (entry.external_attr >> 16) & 0xffff
                need(p.safe_member(entry.filename) and not entry.is_dir() and not entry.flag_bits & 1 and
                     stat.S_IFMT(mode) in (0, stat.S_IFREG), kind + ': unsafe member ' + entry.filename)
                total += entry.file_size
                need(0 <= entry.file_size <= p.LIMIT and total <= p.LIMIT, kind + ': expansion bound')
                h, count = hashlib.sha256(), 0
                with bundle.open(entry) as stream:
                    for block in iter(lambda: stream.read(1024 * 1024), b''):
                        count += len(block)
                        need(count <= entry.file_size, kind + ': member exceeds declared size')
                        h.update(block)
                need(count == entry.file_size, kind + ': member size mismatch')
                files[entry.filename] = {'size': count, 'sha256': h.hexdigest()}
        if kind == 'unsigned':
            need(set(files) == p.UNSIGNED_FILES, 'Unsigned artifact must contain exactly five members')
        item = {'job': job['id'], 'id': meta['id'], 'size': path.stat().st_size,
                'sha256': meta['digest'][7:], 'files': files}
        directory = out / 'input' / kind
        p.extract_artifact(path, item, directory)
        p.verify_members(directory, files)
        report['artifacts'][kind] = item
        write(out / (kind + '-artifact-review.json'), {'archive': item, 'producingJob': job,
              'apiArtifact': meta, 'fullZipSizeAndSha256Passed': True,
              'allMembersCRCAndDigestPassed': True, 'canonicalExtractionAndMemberCheckPassed': True})
        return item, directory

    def release_baseline(pin):
        base = 'repos/' + RELEASE_REPO
        ref = api(base + '/git/ref/heads/main')
        need(ref['object']['sha'] == RELEASE_MAIN, 'Release main changed; fresh rebase review required')
        for kind, path, blob, tag in (
            ('android', 'channels/mouse/home-android.json', pin['existingFeed']['gitBlobSha'], 'mouse-home-android-v6.0.60'),
            ('macos', 'channels/mouse/macos-arm64.json', MAC_FEED_BLOB, 'quadro-macos-v6.0.60-arm64')):
            feed = api(base + '/contents/' + path + '?ref=' + RELEASE_MAIN)
            need(feed['encoding'] == 'base64' and feed['sha'] == blob, kind + ': release feed blob changed')
            raw = base64.b64decode(feed['content'])
            need(hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest() == blob and
                 parse(raw)['version'] == '6.0.59', kind + ': exact prior feed changed')
            if kind == 'android':
                need(len(raw) == pin['existingFeed']['size'] and hashlib.sha256(raw).hexdigest() ==
                     pin['existingFeed']['sha256'], 'Android prior feed size/hash changed')
            need(api(base + '/releases/tags/' + tag, missing=True) is None and
                 api(base + '/git/ref/tags/' + tag, missing=True) is None, kind + ': release60 already exists')
        return True

    def added_source_regressions(directory, p):
        first = directory / 'home60-glass.json'
        second = directory / 'screens/home54-evidence/home60-glass.json'
        need(first.read_bytes() == second.read_bytes(), 'Glass evidence copies differ')
        glass = p.read_json(first)
        mode = glass.get('passwordModeClear')
        need(type(mode) is dict and mode.get('passed') is True, 'Password mode-clear regression missing/failed')
        before, after = mode.get('beforeSwitch'), mode.get('afterSwitch')
        need(type(before) is dict and all(before.get(k) is True for k in
             ('complete', 'layoutAvailable', 'inputMatches', 'masked', 'focused', 'signInMode')) and
             before.get('revealed') is False, 'Password mode-clear before-switch facts differ')
        need(type(after) is dict and all(after.get(k) is True for k in
             ('ownershipVerified', 'complete', 'editorVisible', 'editorEnabled', 'editorIsPassword',
              'toggleVisible', 'toggleEnabled', 'showLabel', 'hiddenState')) and
             all(after.get(k, False) is False for k in ('hideLabel', 'visibleState')) and
             all(type(after.get(k)) is int and after[k] == 1 for k in
                 ('focusedApplicationWindows', 'fieldCount', 'editorCount', 'toggleCount')),
             'Password mode-clear native after-switch facts differ')
        rendered = after.get('renderedField')
        need(type(rendered) is dict and all(rendered.get(k) is True for k in
             ('complete', 'layoutAvailable', 'registrationMode', 'inputEmpty', 'layoutEmpty', 'caretAtStart')),
             'Password mode-clear rendered registration field did not clear')
        boundary = p.read_json(directory / 'screens/home54-evidence/avatar-pending-choice-boundary.json')
        need(boundary.get('schema') == 'mouse-avatar-pending-choice-boundary/v1' and
             all(boundary.get(k) is True for k in
                 ('fixture', 'controllerDriven', 'privatePickerRemoved', 'pendingChoicePreserved',
                  'sameProfileRestored', 'pickerReturned')) and
             boundary.get('physicalDeviceVerified') is False, 'Avatar pending-choice boundary did not pass')
        result = {'passwordModeClear': mode, 'avatarPendingChoiceBoundary': boundary,
                  'physicalDeviceVerified': False}
        write(out / 'additional-source-regressions.json', result)
        return result

    def failure_details(directory, p):
        failure_path = directory / 'screens/home54-evidence/home60-glass-failed.json'
        if failure_path.is_file() and 0 < failure_path.stat().st_size <= 8 * 1024 * 1024:
            value = p.read_json(failure_path)
            write(out / 'glass-failure-diagnostics.json', value)
            emit('glass-failure-diagnostics.json', value)
        names = {x[0] for x in p.NATIVE_GROUPS.values()} | {
            'glass-failure.txt', 'avatar-failure.txt', 'avatars-failure.txt',
            'update-button-failure.txt', 'failure.txt', 'native-failure.txt',
            'flash-process-prepare-instrumentation.txt', 'flash-process-restore-instrumentation.txt'}
        result, remaining = [], 128 * 1024
        pattern = re.compile(r'FAILURES!!!|INSTRUMENTATION_FAILED|INSTRUMENTATION_ABORTED|AssertionError|Caused by:|Error in |Process crashed')
        for name in sorted(names):
            path = directory / name
            if not path.is_file() or not 0 < path.stat().st_size <= 8 * 1024 * 1024:
                continue
            lines = path.read_text(errors='replace').splitlines()
            selected = set()
            for index, line in enumerate(lines):
                if pattern.search(line):
                    selected.update(range(max(0, index - 6), min(len(lines), index + 13)))
            if name.endswith('failure.txt'):
                selected.update(range(min(80, len(lines))))
            if not selected or remaining <= 0:
                continue
            rows, used = [], 0
            for index in sorted(selected):
                row = {'line': index + 1, 'text': lines[index][:2000]}
                size = len(json.dumps(row, ensure_ascii=False).encode())
                if len(rows) == 120 or used + size > min(24 * 1024, remaining):
                    break
                rows.append(row)
                used += size
            remaining -= used
            result.append({'file': name, 'size': path.stat().st_size, 'sha256': digest(path),
                           'totalLines': len(lines), 'selectedRawLines': rows,
                           'excerptOnly': True, 'fullFileInVerifiedOriginalArtifact': True})
        write(out / 'failed-instrumentation-excerpts.json', result)
        emit('failed-instrumentation-excerpts.json', result)

    try:
        p = load_publisher()
        report['checks']['original38Exact'] = True
        android = check('androidTerminalIdentity', lambda: lifecycle('android'))
        macos = check('macosTerminalIdentity', lambda: lifecycle('macos'))
        unsigned = check('unsignedArchive', lambda: archive('unsigned', p, android)) if android else None
        native = check('nativeArchive', lambda: archive('native', p, android)) if android else None
        pin = parse((publisher_root / 'tools/mouse660-android-prepare-pin.json').read_bytes())
        need(pin['template'] is True and pin['enabled'] is False and pin['readiness'] is False,
             'Only the original disabled template may seed the audit')
        pin.update(source=SOURCE, run=RUNS['android'], attempt=ATTEMPT)
        pin['workflowSha256'] = hashlib.sha256(git(source_root, 'show', SOURCE + ':' + p.SOURCE_WORKFLOW)).hexdigest()
        if unsigned:
            pin['artifacts']['unsigned'] = unsigned[0]
            build = check('canonicalBuildReader', lambda: p.validate_build(pin, unsigned[1]))
            if build is not None:
                write(out / 'build-reader-result.json', build)
        if native:
            pin['artifacts']['native'] = native[0]
            receipt = p.read_json(native[1] / 'receipt.json')
            pin['debugApkSha256'] = receipt['apkSha256']
            write(out / 'native-receipt.json', receipt)
            emit('native-receipt.json', receipt)
            actual_native = check('canonicalNativeReader', lambda: p.validate_native(pin, native[1]))
            if actual_native is not None:
                write(out / 'native-reader-result.json', actual_native)
                extra = check('additionalSourceRegressions', lambda: added_source_regressions(native[1], p))
                if extra is not None:
                    emit('additional-source-regressions.json', extra)
            else:
                check('nativeFailureDiagnostics', lambda: failure_details(native[1], p))
        both = bool(android and macos and android[3] and macos[3])
        report['bothWholeSourceRunsSucceeded'] = both
        if not both:
            report['errors'].append({'check': 'bothWholeSourceRuns', 'message': 'Failed or incomplete source workflow; acceptance and proposal refused'})
        if unsigned and native and both:
            def original_checks():
                validated = copy.deepcopy(pin)
                validated.update(template=False, enabled=True, readiness=True)
                with tempfile.TemporaryDirectory(prefix='mouse60-audit-schema-') as tmp:
                    path = Path(tmp) / 'schema-check.json'
                    write(path, validated)
                    p.configure(path, publication=False)
                result = p.provenance(validated)  # Actual live API, all original requirements intact.
                write(out / 'original-provenance.json', result)
                return True
            check('canonicalSchemaAndLiveProvenance', original_checks)
        check('checkoutsUnmodifiedAfterReaders', checkouts_clean)
        required = ('original38Exact', 'androidTerminalIdentity', 'macosTerminalIdentity',
                    'unsignedArchive', 'nativeArchive', 'canonicalBuildReader',
                    'canonicalNativeReader', 'canonicalSchemaAndLiveProvenance',
                    'additionalSourceRegressions', 'checkoutsUnmodifiedAfterReaders')
        report['androidReadersPassed'] = both and all(report['checks'].get(x) is True for x in required)
        if report['androidReadersPassed']:
            check('freshReleaseBaseline', lambda: release_baseline(pin))
            if args.macos_review:
                def verify_macos_review():
                    path = args.macos_review.resolve()
                    need(path.is_file() and not path.is_symlink() and 0 < path.stat().st_size <= MAX_JSON,
                         'Missing/unsafe Mac audit report')
                    review = parse(path.read_bytes())
                    need((review.get('schema'), review.get('source'), review.get('run'), review.get('attempt')) ==
                         ('mouse60-macos-artifact-audit/v1', SOURCE, RUNS['macos'], ATTEMPT) and
                         review.get('passed') is True, 'Exact full Mac artifact review did not pass')
                    report['macosArtifactReview'] = {'size': path.stat().st_size, 'sha256': digest(path), 'review': review}
                    return True
                report['macosArtifactReviewAccepted'] = check('macosFullArtifactReview', verify_macos_review) is True
            if report['checks'].get('freshReleaseBaseline') is True and report['macosArtifactReviewAccepted']:
                need(pin['template'] is True and pin['enabled'] is False and pin['readiness'] is False and
                     pin['macosPublished'] is None and pin['signedPreflight'] is None, 'Proposal must remain disabled')
                proposal = pin
                write(out / 'android-prepare-pin.proposal.json', proposal)
                report['disabledProposalCreated'] = True
                report['sourceAccepted'] = True
        report['status'] = ('ACCEPTED_DISABLED_PROPOSAL' if report['sourceAccepted'] else
                            'ANDROID_PASS_NEEDS_MACOS_REVIEW' if report['androidReadersPassed'] and
                            report['checks'].get('freshReleaseBaseline') is True and not args.macos_review else
                            'NOT_ACCEPTED')
    except Exception as exc:
        report['status'] = 'NOT_ACCEPTED'
        report['errors'].append({'check': 'audit', 'type': type(exc).__name__, 'message': str(exc)})
    finally:
        write(out / 'api-record-index.json', report['apiRecords'])
        write(out / 'audit-report.json', report)
        emit('android-audit-report.json', report)
        if proposal is not None:
            emit('android-prepare-pin.proposal.json', proposal)
        write(out / 'complete-api-records.json', api_values)
        emit('complete-api-records.json', api_values)
        print('MOUSE60_AUDIT_STATUS ' + report.get('status', 'NOT_ACCEPTED'), flush=True)
    return 0 if report.get('sourceAccepted') else 2


if __name__ == '__main__':
    raise SystemExit(main())
