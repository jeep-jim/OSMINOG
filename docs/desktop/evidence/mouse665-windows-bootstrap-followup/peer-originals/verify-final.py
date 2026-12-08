from pathlib import Path
import datetime
import hashlib
import json
import os
import subprocess

ROOT = Path('/workspace/scratch/45f4a6378df3/mouse65-peer-windows-bootstrap-followup')
PROOF = Path('/workspace/scratch/45f4a6378df3/mouse65-windows-bootstrap-proof')
REPO = Path('/tmp/mouse65-windows-bootstrap-followup')
COMMON = '/workspace/scratch/14a9143b77c0/OSMINOG/.git'
CODE = '779594141096fdf1bb4bb0eb25a88c1df71c2fe1'
ENV = {**os.environ, 'GIT_OPTIONAL_LOCKS': '0'}


def git(*args):
    return subprocess.check_output(['git', '-C', str(REPO), *args], env=ENV)


def pin(raw):
    return {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(), 'gitBlob': hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()}


def filepin(path):
    path = Path(path)
    return {'path': str(path), **pin(path.read_bytes())}


def verified_recorded_file(row):
    path = Path(row['path'])
    raw = path.read_bytes()
    assert len(raw) == row['size'] and pin(raw)['sha256'] == row['sha256']
    return raw


assert not (ROOT / 'final-peer.json').exists()
pre_path = ROOT / 'pre-execution-peer.json'
pre_raw = pre_path.read_bytes()
assert len(pre_raw) == 23580 and pin(pre_raw)['sha256'] == '85233d6bb30c91581582383526265ce880cecb989c89eb50208e88212b73b739'
pre = json.loads(pre_raw)
assert pre['verdict'] == 'SCOPED_PRE_EXECUTION_PASS_FOR_TWO_NEW_CONTROLS'
assert git('rev-parse', 'HEAD').decode().strip() == CODE
assert git('status', '--porcelain=v1') == b''
assert git('rev-parse', CODE + '^{tree}').decode().strip() == pre['code']['tree']
assert git('show', '-s', '--format=%P', CODE).decode().strip() == pre['code']['soleParent']
execution_path = PROOF / 'execution-attempt1.json'
execution_raw = execution_path.read_bytes()
assert len(execution_raw) == 2500 and pin(execution_raw)['sha256'] == '6a4b3d2a507c9cbe700039f13fc4bf725fb10bc845d3f76bb09b587bd0677718'
execution = json.loads(execution_raw)
handoff = json.loads((PROOF / 'pre-execution-handoff.json').read_bytes())
assert execution['command'] == handoff['plannedCommand']
assert execution['cwd'] == handoff['plannedCwd'] == str(REPO / 'desktop')
assert execution['attempt'] == 1 and execution['code'] == CODE
assert execution['exitCode'] == 0 and execution['timedOut'] is False
assert execution['healthyOldTestsRequested'] is False and execution['nativeExecuted'] is False
assert execution['sourceAccepted'] is False and execution['publicationAllowed'] is False
assert execution['elapsedNanoseconds'] == 175239101
assert execution['elapsedMilliseconds'] == 175.239101
start_raw = verified_recorded_file(execution['start'])
stdout = verified_recorded_file(execution['stdout'])
stderr = verified_recorded_file(execution['stderr'])
before = verified_recorded_file(execution['inputsBefore'])
after = verified_recorded_file(execution['inputsAfter'])
start = json.loads(start_raw)
assert start['command'] == execution['command'] and start['runtime'] == execution['runtime']
assert start['code'] == CODE and start['selectedTests'] == 2
assert start['startedAt'] == execution['startedAt']
assert verified_recorded_file(start['preExecutionPeer']) == pre_raw
assert start['inputsBefore'] == execution['inputsBefore']
assert before == after and len(before) == 933663
assert pin(before)['sha256'] == '744f430238f66c1323a52248b7be30d650eeabc3df93cbcb3b4625aae4459513'
text = stdout.decode('utf-8')
assert len(stdout) == 321 and pin(stdout)['sha256'] == '6d11ba8ec132880df6ff19ea6fcf377b30a601c694ad38570e1931d949357d76'
assert stderr == b''
assert text.count('✔ ') == 2
for required in ['ℹ tests 2\n', 'ℹ pass 2\n', 'ℹ fail 0\n', 'ℹ cancelled 0\n', 'ℹ skipped 0\n', 'ℹ duration_ms 106.987088\n']:
    assert required in text
assert '✔ extensions entry waits for bootstrap privacy classification before showing normal loading UI (9.255677ms)\n' in text
assert '✔ extensions entry remains closed when bootstrap classifies the shell as private (2.834909ms)\n' in text

rows = json.loads(before)
assert len(rows) == execution['inputCount'] == 3729
tree = {}
for raw in git('ls-tree', '-r', '-z', CODE).split(b'\0'):
    if raw:
        header, name = raw.split(b'\t', 1)
        mode, kind, blob = header.decode().split()
        assert kind == 'blob'
        tree[name.decode()] = (mode, blob)
assert len(tree) == len(rows)
seen = set()
total = 0
for row in rows:
    path = row['path']
    assert path not in seen and path in tree
    seen.add(path)
    assert tree[path] == (row['mode'], row['gitBlob'])
    current = REPO / path
    raw = os.readlink(current).encode() if row['mode'] == '120000' else current.read_bytes()
    actual = pin(raw)
    assert actual == {'bytes': row['size'], 'sha256': row['sha256'], 'gitBlob': row['gitBlob']}, path
    total += len(raw)
assert seen == set(tree)
for row in pre['fourFullFiles']:
    actual = git('show', CODE + ':' + row['path'])
    assert pin(actual) == row['candidate']
    assert (REPO / row['path']).read_bytes() == actual == (ROOT / 'candidate' / row['path']).read_bytes()
runtime = execution['runtime']
assert runtime['nodeVersionStdout'] == 'v24.22.3\n' and runtime['nodeVersionStderr'] == '' and runtime['platform'] == 'linux'
node = Path(runtime['node']['path'])
hasher = hashlib.sha256()
with node.open('rb') as stream:
    for chunk in iter(lambda: stream.read(4 * 1024 * 1024), b''):
        hasher.update(chunk)
assert node.stat().st_size == runtime['node']['size'] == 126951512
assert hasher.hexdigest() == runtime['node']['sha256'] == 'acbe4b8d9153b841ed0697cbfc4f93e767386620edb745ab9358306c0a6f31aa'

upstream_index = json.loads((PROOF / 'upstream-originals.json').read_bytes())
upstream = []
assert len(upstream_index['files']) == 6
for row in upstream_index['files']:
    raw = (PROOF / row['preservedPath']).read_bytes()
    actual = pin(raw)
    assert actual == {'bytes': row['size'], 'sha256': row['sha256'], 'gitBlob': row['gitBlob']}
    original = subprocess.check_output(['git', '--git-dir=' + COMMON, 'show', row['sourceCommit'] + ':' + row['sourcePath']], env=ENV)
    assert raw == original
    upstream.append({'path': str(PROOF / row['preservedPath']), 'sourceCommit': row['sourceCommit'], 'sourcePath': row['sourcePath'], **actual})
old_log = (PROOF / 'upstream-bootstrap/before-bootstrap.log').read_text()
new_log = (PROOF / 'upstream-bootstrap/after-bootstrap.log').read_text()
assert 'fail 2' in old_log and 'pass 2' in new_log
assert (PROOF / 'candidate.patch').read_bytes() == (ROOT / 'candidate.patch').read_bytes()
correction = json.loads((PROOF / 'patch-extraction-correction.json').read_bytes())
for key in ['old', 'correct']:
    row = correction[key]
    raw = (PROOF / row['path']).read_bytes()
    assert len(raw) == row['size'] and pin(raw)['sha256'] == row['sha256']
assert (PROOF / 'prepare-port-attempt1.log').read_text().endswith('AssertionError\n')
validation_raw = (PROOF / 'validation.json').read_bytes()
assert len(validation_raw) == 559 and pin(validation_raw)['sha256'] == '5b016b88a976d5883efe434ac9de437d73540a812ccde2cda0721a1543004b23'
assert git('rev-parse', 'HEAD').decode().strip() == CODE and git('status', '--porcelain=v1') == b''

artifact_names = ['execution-attempt1.json', 'execution-attempt1-start.json', 'execution-attempt1-inputs-before.json', 'execution-attempt1-inputs-after.json', 'bootstrap-selected.stdout.log', 'bootstrap-selected.stderr.log', 'run_selected_once.py', 'runtime-before-tests.json', 'code-freeze.json', 'pre-execution-handoff.json', 'pre-execution-manifest.json', 'pre-execution-peer.json', 'candidate.patch', 'ported-bootstrap-controls.cjs.txt', 'upstream-originals.json', 'prepare-port-attempt1.json', 'prepare-port-attempt1.log', 'prepare-port-attempt2.json', 'patch-extraction-correction.json', 'candidate-inspector-path-attempt1.patch']
artifact_names.append('validation.json')
report = {
    'schema': 'mouse65-windows-bootstrap-final-peer-v1',
    'reviewer': '/root/windows_review',
    'completedAtUTC': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'verdict': 'SCOPED_FINAL_PASS_FOR_IMMUTABLE_FOUR_PATH_HANDOFF',
    'blockers': [],
    'code': pre['code'],
    'fourFullFiles': pre['fourFullFiles'],
    'preExecutionPeer': filepin(pre_path),
    'semanticReviewUnchanged': 'The exact Mac9d spans, Windows preservation, async init/privacy/hidden CSS binding, actual-factory test bodies, mandatory wrapper selection and existing source/package closure remain exactly as the completed pre-execution peer.',
    'actualAuthorExecution': {
        'record': filepin(execution_path),
        'attempt': 1,
        'argv': execution['command'],
        'cwd': execution['cwd'],
        'runtime': runtime,
        'recordedNodeVersionAndBinaryIndependentlyBound': True,
        'exitCode': 0,
        'selectedTests': 2,
        'passed': 2,
        'failed': 0,
        'skipped': 0,
        'cancelled': 0,
        'reportedNodeDurationMilliseconds': 106.987088,
        'recordedProcessDurationMilliseconds': 175.239101,
        'originalStdoutReadInFull': True,
        'originalStderrEmpty': True,
        'onlyAuthorizedAnchoredNamesRequested': True,
        'healthyOldSuitesRepeated': False,
    },
    'inputClosure': {
        'before': execution['inputsBefore'],
        'after': execution['inputsAfter'],
        'beforeAfterBytesIdentical': True,
        'trackedPaths': 3729,
        'fullCurrentBytesIndependentlyRehashed': total,
        'allRowsMatchImmutableGitModesAndBlobs': True,
        'allRowsMatchCurrentFullBytesSHA256AndGitBlob': True,
        'allFourCodeFilesStillExactReviewedBytes': True,
        'sameHeadAndCleanBeforeAfterPeer': True,
    },
    'preservedHistoricalMacBootstrapOriginals': upstream,
    'historicalMacBeforeAfter': {'beforeFailedControls': 2, 'afterPassedControls': 2, 'notReexecutedByThisPeerOrPort': True, 'notWindowsNativeProof': True},
    'preservedAuthorMetadataFailures': {'workflowSelectorAssertion': filepin(PROOF / 'prepare-port-attempt1.log'), 'wrongCwdPatch': filepin(PROOF / 'candidate-inspector-path-attempt1.patch'), 'correction': filepin(PROOF / 'patch-extraction-correction.json'), 'projectTestFailuresClaimed': False},
    'originalArtifacts': [filepin(PROOF / name) for name in artifact_names],
    'hostedRuntimeStillSeparate': 'Mandatory workflow retains Node22.23.5; this exact focused local run was Node24.22.3 on Linux. No hosted whole-source, renderer or installed Windows result is inferred.',
    'readerTestsRunByReviewer': False,
    'projectTestsRunByReviewer': False,
    'nativeExecutedByReviewer': False,
    'remoteMutations': False,
    'ownerWorktreeOrIndexModified': False,
    'sourceAccepted': False,
    'nativeAccepted': False,
    'publicationAccepted': False,
    'readiness': 'NOT_READY',
    'scope': 'Reviewed frozen code plus original focused output and full input identity closure. The author may preserve add-only evidence and hand off these exact four paths; no source or publisher activation is granted by this report.',
}
out = ROOT / 'final-peer.json'
out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({'report': str(out), **pin(out.read_bytes()), 'verdict': report['verdict'], 'inputCount': 3729, 'inputBytes': total, 'actualAuthorTestsPassed': 2, 'reviewerProjectTests': 0}, ensure_ascii=False))
