"""Read only original Source20 portable preflight artifacts; execute no tests."""
from collections import Counter
from datetime import datetime
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import subprocess

import yaml

SOURCE = Path('/mouse65-artifacts/source20-prep')
OUTPUT = Path('/mouse65-artifacts/source20-portable-preflight-attempt1')
REVIEW = Path(__file__).resolve().parent
HEAD = 'be47e39c96cebbfec112ebe1d1f6444cdbcea8af'
TREE = '169bc635f7f91c55015ac4a1e1b2fc14e066bac3'
RUNNER = SOURCE / 'docs/desktop/evidence/mouse665-source19-portable-preflight/original/runner.py'
RUNNER_SHA = 'a3227d9f6f44340a4b8f123f35efc469fbd9b488b99ed5a777f0162cc2ce8942'
RECEIPT_SHA = 'ca83dd9fbbfb620fcb03261efb858c6c6cb66f09cde2ed6006b0027dacdbf944'
RECEIPT_SIZE = 4174
EXPECTED_NODE = 1458
EXPECTED_PYTHON = 402
WORKFLOW = '.github/workflows/mouse-macos-ui65.yml'


def sha(raw): return hashlib.sha256(raw).hexdigest()
def fact(path):
    assert path.is_file() and not path.is_symlink(), str(path)
    raw = path.read_bytes()
    return {'size': len(raw), 'sha256': sha(raw)}
def read(name): return json.loads((OUTPUT / name).read_bytes())
def git(*args): return subprocess.check_output(['git', *args], cwd=SOURCE)
def write(name, value):
    path = REVIEW / name
    with path.open('x', encoding='utf-8') as stream:
        stream.write(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
    return fact(path)


receipt, plan, counts, manifest = (read(name) for name in ('receipt.json', 'plan.json', 'counts.json', 'manifest.json'))
assert fact(OUTPUT / 'receipt.json') == {'size': RECEIPT_SIZE, 'sha256': RECEIPT_SHA}
assert receipt['status'] == 'passed' and receipt['passed'] is True and receipt['testsExecuted'] is True
assert receipt['native'] is False and receipt['renderer'] is False and receipt['scope'] == 'local-portable-preflight'
assert receipt['expectedHead'] == receipt['headAfter'] == HEAD and receipt['tree'] == TREE and receipt['trackedCodeUnchanged'] is True
assert git('rev-parse', 'HEAD').decode().strip() == HEAD and git('rev-parse', 'HEAD^{tree}').decode().strip() == TREE
assert git('status', '--porcelain=v1') == b''
assert fact(RUNNER)['sha256'] == RUNNER_SHA == receipt['toolSHA256']
assert RUNNER.read_bytes() == (OUTPUT / 'runner.py').read_bytes()
assert receipt['manifest'] == fact(OUTPUT / 'manifest.json')

# Check every original retained artifact, not just the count summary.
for name, expected in manifest.items():
    relative = PurePosixPath(name)
    assert not relative.is_absolute() and '..' not in relative.parts
    assert fact(OUTPUT / name) == expected, name
inventory = {p.relative_to(OUTPUT).as_posix() for p in OUTPUT.rglob('*')
             if p.is_file() and not p.is_symlink() and p.relative_to(OUTPUT).parts[0] not in ('tmp', 'cache')
             and p.name not in ('receipt.json', 'manifest.json')}
assert inventory == set(manifest) and len(inventory) == 47

workflow = git('show', HEAD + ':' + WORKFLOW)
assert workflow == (SOURCE / WORKFLOW).read_bytes() == (OUTPUT / 'workflow.yml').read_bytes()
assert sha(workflow) == plan['workflowSHA256'] == receipt['workflowSHA256']
job = yaml.safe_load(workflow)['jobs']['tv-contracts']
steps = []
for row in job['steps']:
    if row.get('id') == 'portable-ready': break
    if 'run' in row: steps.append(row)
else: raise AssertionError('portable-ready missing')
assert len(steps) == len(plan['steps']) == len(receipt['steps']) == 4
assert job['timeout-minutes'] * 60 == plan['timeoutSeconds'] == 1200

expected_log_entries = []
prior_end = datetime.fromisoformat(receipt['startedAt'])
for index, (row, saved, executed) in enumerate(zip(steps, plan['steps'], receipt['steps']), 1):
    raw = row['run'].encode()
    assert set(row) == {'name', 'run'}
    assert raw == (OUTPUT / saved['script']).read_bytes()
    assert (saved['index'], saved['name'], saved['run'], saved['scriptBytes'], saved['scriptSHA256']) == (index, row['name'], row['run'], len(raw), sha(raw))
    assert saved['argv'] == ['bash', '-e', saved['script']] and saved['cwd'] == '.'
    assert (executed['index'], executed['name'], executed['script']) == (index, row['name'], saved['script'])
    assert executed['status'] == 'passed' and type(executed['returncode']) is int and executed['returncode'] == 0
    assert executed['timedOut'] is False and executed['interrupted'] is None
    assert executed['processLogFact'] == fact(OUTPUT / executed['processLog'])
    start, end = map(datetime.fromisoformat, (executed['startedAt'], executed['endedAt']))
    assert prior_end <= start < end <= datetime.fromisoformat(receipt['endedAt'])
    assert 0 <= executed['seconds'] <= (end - start).total_seconds() + .02
    prior_end = end
    mapped = []
    for line_number, line in enumerate(row['run'].splitlines(), 1):
        if 'node --test ' in line or 'python3 -B -m unittest ' in line:
            target = re.search(r'\$RUNNER_TEMP/(mouse65-tv-contracts/[^" ]+\.log)', line)
            assert target is not None
            mapped.append({'path': 'runner-temp/' + target[1], 'kind': 'node' if 'node --test ' in line else 'python',
                           'line': line_number, 'command': line})
    assert mapped == saved['logs']
    expected_log_entries.extend([{**entry, 'step': index} for entry in mapped])
assert len(expected_log_entries) == len({entry['path'] for entry in expected_log_entries}) == plan['testLogCount'] == 32
assert len(counts['logs']) == 32 and counts['passed'] is True

independent_rows = []
for expected, recorded in zip(expected_log_entries, counts['logs']):
    name, kind = expected['path'], expected['kind']
    assert (recorded['path'], recorded['kind'], recorded['step']) == (name, kind, expected['step'])
    assert recorded['status'] == 'complete' and recorded['passed'] is True
    measured = fact(OUTPUT / name)
    assert measured == {key: recorded[key] for key in ('size', 'sha256')} == manifest[name]
    text = (OUTPUT / name).read_text(encoding='utf-8')
    if kind == 'node':
        pairs = re.findall(r'^(?:# |ℹ )(tests|suites|pass|fail|cancelled|skipped|todo) (\d+)$', text, re.MULTILINE)
        assert len(pairs) == len({key for key, _ in pairs}) == 7
        values = {key: int(value) for key, value in pairs}
        assert values['tests'] > 0 and values['tests'] == values['pass']
        assert all(values[key] == 0 for key in ('fail', 'cancelled', 'skipped', 'todo'))
        assert len(re.findall(r'^(?:# |ℹ )duration_ms [0-9.]+$', text, re.MULTILINE)) == 1
    else:
        summary = list(re.finditer(r'^Ran (\d+) tests? in ([0-9.]+)s$', text, re.MULTILINE))
        assert len(summary) == 1 and text[summary[0].end():].strip() == 'OK'
        total = int(summary[0][1]); assert total > 0
        values = {'tests': total, 'pass': total, 'fail': 0, 'errors': 0, 'skipped': 0, 'expectedFailures': 0, 'unexpectedSuccesses': 0}
    assert all(type(recorded[key]) is int and recorded[key] == value for key, value in values.items()), name
    independent_rows.append({'path': name, 'kind': kind, 'step': expected['step'], **measured, **values})

totals = {}
for kind in ('node', 'python'):
    selected = [row for row in independent_rows if row['kind'] == kind]
    keys = ('tests', 'pass', 'fail', 'skipped', 'cancelled', 'todo') if kind == 'node' else ('tests', 'pass', 'fail', 'errors', 'skipped', 'expectedFailures', 'unexpectedSuccesses')
    values = {key: sum(row[key] for row in selected) for key in keys}
    values.update(expectedLogs=len(selected), completeLogs=len(selected), totalsCoverAllLogs=True)
    assert values == counts['totals'][kind]
    totals[kind] = values
assert totals['node']['pass'] == EXPECTED_NODE and totals['python']['pass'] == EXPECTED_PYTHON

# Independently bind both full maps to the Git object list and present bytes.
before, after = read('source-before.json'), read('source-after.json')
assert before == after
for snapshot in (before, after):
    assert snapshot['head'] == snapshot['headAtEnd'] == HEAD and snapshot['tree'] == TREE
    assert snapshot['trackedStatus'] == '' and snapshot['mismatches'] == []
current = {}
for entry in git('ls-tree', '-r', '-z', HEAD).split(b'\0'):
    if not entry: continue
    header, encoded = entry.split(b'\t', 1)
    mode, kind, blob = header.decode().split(); name = encoded.decode(); path = SOURCE / name
    status = path.lstat()
    assert kind == 'blob' and mode in ('100644', '100755', '120000')
    assert stat.S_ISLNK(status.st_mode) if mode == '120000' else stat.S_ISREG(status.st_mode)
    raw = os.fsencode(os.readlink(path)) if mode == '120000' else path.read_bytes()
    actual_blob = hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()
    assert actual_blob == blob, name
    current[name] = {'gitMode': mode, 'gitType': kind, 'gitBlob': blob, 'actualGitBlob': actual_blob, 'size': len(raw), 'sha256': sha(raw)}
assert current == before['files'] == after['files']
assert git('status', '--porcelain=v1') == b'' and git('rev-parse', 'HEAD').decode().strip() == HEAD

versions = read('versions.json')
assert versions['platform'] == 'linux' and versions['node']['stdout'] == 'v24.22.3\n'
assert all(versions[key]['returncode'] == 0 for key in ('node', 'python3', 'bash'))
environment = receipt['controlledEnvironment']
assert environment['GITHUB_WORKSPACE'] == str(SOURCE) and environment['GITHUB_SHA'] == HEAD and environment['PYTHONDONTWRITEBYTECODE'] == '1'
assert all(Path(value).is_relative_to(OUTPUT) for key, value in environment.items() if key not in ('GITHUB_WORKSPACE', 'GITHUB_SHA', 'PYTHONDONTWRITEBYTECODE'))
assert fact(OUTPUT / 'receipt.json')['sha256'] == RECEIPT_SHA

# Preserve the preliminary review-only clean-check refusal; original project logs are unchanged.
setup_fact = fact(REVIEW / 'initial-dependency-link-observation.json')
link_fact = fact(REVIEW / 'dependency-link-lifecycle.json')
assert link_fact == {'size': 545, 'sha256': 'c01f7f28acb1c36d9ccbcb24ccc22be1d997f352574ab16f7336c345eee96c0a'}
link_lifecycle = json.loads((REVIEW / 'dependency-link-lifecycle.json').read_bytes())
assert link_lifecycle['sourceHead'] == HEAD and link_lifecycle['createdByRootBeforeRun'] is True
assert link_lifecycle['sourceRunCompletedBeforeRemoval'] is True and link_lifecycle['fullWorktreeStatusAfter'] == ''
assert link_lifecycle['link'] == str(SOURCE / 'desktop/node_modules')
assert not os.path.lexists(SOURCE / 'desktop/node_modules')
assert Path(link_lifecycle['target']).is_dir()

log_fact = write('independent-log-counts.json', {'scope': 'original logs read once; no test execution', 'logs': independent_rows, 'totals': totals,
                     'executionTotal': EXPECTED_NODE + EXPECTED_PYTHON, 'counting': 'Each of the 32 original invocation logs once; no process-log copies added. Workflow repeats some test files, so these are execution counts, not globally unique tests.'})
map_fact = write('original-artifact-map.json', manifest)
report = {'schema': 1, 'decision': 'APPROVE_PORTABLE_PREFLIGHT_ONLY', 'reviewer': '/root/owner_fullscreen_restore', 'sourceHead': HEAD, 'sourceTree': TREE,
          'sourceRoot': str(SOURCE), 'originalOutput': str(OUTPUT), 'originalReceipt': fact(OUTPUT / 'receipt.json'),
          'originalRunner': {'path': str(RUNNER), **fact(RUNNER)}, 'retainedRunnerExact': True,
          'workflow': {'path': WORKFLOW, 'sha256': sha(workflow), 'exactBlocks': 4, 'commandLogMappingExact': True},
          'fullSourceMap': {'trackedFiles': len(current), 'before': fact(OUTPUT / 'source-before.json'), 'after': fact(OUTPUT / 'source-after.json'),
                            'mapsIdentical': True, 'allCurrentGitBlobsAndSHA256Matched': True, 'headStillExactAtEnd': True, 'worktreeClean': True},
          'originalArtifactInventory': {'files': len(manifest), 'allSizeSHA256Verified': True, 'manifest': fact(OUTPUT / 'manifest.json'), 'copy': map_fact},
          'steps': [{'index': row['index'], 'name': row['name'], 'returncode': row['returncode'], 'seconds': row['seconds']} for row in receipt['steps']],
          'totalSeconds': receipt['seconds'], 'originalTestLogs': {'node': 21, 'python': 11, 'total': 32}, 'independentTotals': totals,
          'executionTotal': EXPECTED_NODE + EXPECTED_PYTHON, 'independentLogCounts': log_fact,
          'versions': versions, 'temporaryFilesBoundBelowOutput': True,
          'reviewSetup': {'initialStrictCleanGuardRefusal': setup_fact, 'rootOwnedDependencyLinkLifecycle': link_fact, 'reviewerChangedCandidateOrLink': False, 'strictCleanGuardRetained': True, 'originalProjectTestFailure': False, 'explanation': 'The first independent review stopped at a root-created untracked dependency symlink. Root removed only that symlink after the completed run. The unchanged strict clean guard and the full artifact review then passed; no tests were rerun.'},
          'limits': ['No tests, renderer, native app, OS input or screenshots were executed by this reviewer.',
                     'The original run is portable-only on Linux; no installed macOS, physical-device, release or publication acceptance is implied.',
                     'Totals count test executions in exact workflow invocations; some test files appear in more than one command.',
                     'Original output, candidate files, Git refs and publication pins were not modified.']}
report['reviewScript'] = fact(Path(__file__))
result = write('receipt.json', report)
print(json.dumps({'decision': report['decision'], 'trackedFiles': len(current), 'logs': 32, 'nodePass': EXPECTED_NODE, 'pythonPass': EXPECTED_PYTHON, 'total': EXPECTED_NODE + EXPECTED_PYTHON,
                  'sourceCurrentMapVerified': True, 'receipt': result, 'path': str(REVIEW / 'receipt.json')}, indent=2))
