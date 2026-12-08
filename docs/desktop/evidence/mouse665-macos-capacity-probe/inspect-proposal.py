#!/usr/bin/env python3
"""Static proposal inspection only; never executes the probe, tests, or APIs."""
from pathlib import Path
import ast
import fnmatch
import hashlib
import importlib.util
import json
import os
import re
import subprocess
import yaml

ROOT = Path(__file__).resolve().parents[4]
DOC = Path(__file__).resolve().parent
BASE = 'cb513d1bf2e56b5ba241963ec0b55b1b8c7f09c6'
SOURCE21 = '06bc6f49ee9df9ff942dfe2199518adf735cae61'
BRANCH = 'mouse/probe65-macos-capacity'
WORKFLOW = '.github/workflows/mouse65-macos-capacity-probe.yml'
ENV = {**os.environ, 'GIT_OPTIONAL_LOCKS': '0', 'GIT_NO_REPLACE_OBJECTS': '1'}


def git(*args):
    return subprocess.run(['git', '-C', str(ROOT), *args], env=ENV,
                          check=True, capture_output=True).stdout


def sha(data):
    return hashlib.sha256(data).hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=True).encode()


def identity(path):
    data = path.read_bytes()
    return {'bytes': len(data), 'sha256': sha(data)}


assert git('rev-parse', 'HEAD').decode().strip() == BASE
assert git('diff', '--name-only', BASE) == b''
entries = {}
for row in git('ls-tree', '-rz', BASE).split(b'\0'):
    if not row:
        continue
    metadata, name = row.split(b'\t', 1)
    mode, kind, blob = metadata.decode().split()
    entries[name.decode()] = {'mode': mode, 'kind': kind, 'blob': blob}

raw = (ROOT / WORKFLOW).read_bytes()
workflow = yaml.load(raw, Loader=yaml.BaseLoader)
assert workflow['on'] == {'push': {'branches': [BRANCH], 'paths': [WORKFLOW]}}
assert workflow['permissions'] == {}
assert workflow['concurrency'] == {'group': 'mouse65-macos-capacity-probe', 'cancel-in-progress': 'false'}
assert set(workflow['jobs']) == {'capacity'}
job = workflow['jobs']['capacity']
assert job['if'] == "github.repository == 'jeep-jim/OSMINOG' && github.event_name == 'push' && github.ref == 'refs/heads/" + BRANCH + "'"
assert job['runs-on'] == 'macos-26' and job['timeout-minutes'] == '5'
assert len(job['steps']) == 2 and all(step['timeout-minutes'] == '1' for step in job['steps'])
record, upload = job['steps']
assert set(record) == {'name', 'timeout-minutes', 'shell', 'run'} and record['shell'] == 'bash'
assert upload['uses'] == 'actions/upload-artifact@v4'
assert upload['if'] == 'always() && github.run_attempt == 1'
assert upload['with'] == {
    'name': 'mouse65-macos-capacity-${{ github.run_id }}-${{ github.run_attempt }}',
    'path': '${{ runner.temp }}/mouse65-macos-capacity/capacity.json',
    'if-no-files-found': 'error', 'retention-days': '7', 'compression-level': '9',
}
lines = record['run'].splitlines()
assert lines[0] == "python3 - <<'PY'" and lines[-1] == 'PY'
script = '\n'.join(lines[1:-1])
tree = ast.parse(script)
imports = {node.module if isinstance(node, ast.ImportFrom) else alias.name
           for node in ast.walk(tree) if isinstance(node, (ast.Import, ast.ImportFrom))
           for alias in (node.names if isinstance(node, ast.Import) else [None])}
assert imports == {'datetime', 'pathlib', 'json', 'os', 're', 'subprocess'}
assert not any(isinstance(node, (ast.For, ast.While, ast.AsyncFor, ast.AsyncFunctionDef)) for node in ast.walk(tree))
commands = [node for node in ast.walk(tree) if isinstance(node, ast.Call)
            and isinstance(node.func, ast.Attribute) and isinstance(node.func.value, ast.Name)
            and node.func.value.id == 'subprocess']
assert len(commands) == 2
assert [ast.literal_eval(node.args[0]) for node in commands] == [
    ['/usr/bin/uname', '-m'], ['/usr/bin/sw_vers', '-productVersion']]
for node in commands:
    assert node.func.attr == 'run'
    keywords = {item.arg: item.value for item in node.keywords}
    assert {key: ast.literal_eval(keywords[key]) for key in ['check', 'capture_output', 'text', 'timeout']} == {
        'check': True, 'capture_output': True, 'text': True, 'timeout': 5}
    assert isinstance(keywords['env'], ast.Name) and keywords['env'].id == 'child_environment'
assignments = {node.targets[0].id: node.value for node in tree.body
               if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name)}
assert ast.literal_eval(assignments['child_environment']) == {'PATH': '/usr/bin:/bin:/usr/sbin:/sbin', 'LC_ALL': 'C'}
assert ast.get_source_segment(script, tree.body[6]).startswith("if os.environ.get('GITHUB_RUN_ATTEMPT') != '1':")
assert tree.body[6].lineno < min(node.lineno for node in commands)
environment_reads = set()
for node in ast.walk(tree):
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and ast.unparse(node.func) == 'os.environ.get':
        environment_reads.add(ast.literal_eval(node.args[0]))
    elif isinstance(node, ast.Subscript) and ast.unparse(node.value) == 'os.environ':
        environment_reads.add(ast.literal_eval(node.slice))
assert environment_reads == {'GITHUB_REPOSITORY', 'GITHUB_REPOSITORY_ID', 'GITHUB_EVENT_NAME', 'GITHUB_REF',
    'GITHUB_SHA', 'GITHUB_RUN_ID', 'GITHUB_RUN_ATTEMPT', 'GITHUB_JOB', 'RUNNER_OS', 'RUNNER_ARCH', 'RUNNER_TEMP'}
assert all(value not in script for value in ['GITHUB_TOKEN', 'GH_TOKEN', 'github.token', 'urlopen', 'curl', 'requests', 'sleep'])
assert "architecture == 'arm64'" in script and "r'26(?:\\.[0-9]+)*'" in script
assert "if len(encoded) > 4096:" in script and "if not matches:" in script

flow_paths = sorted(name for name in entries if re.fullmatch(r'\.github/workflows/[^/]+\.ya?ml', name))
assert len(flow_paths) == 67
isolation = []
for name in flow_paths:
    original = git('show', BASE + ':' + name)
    assert (ROOT / name).read_bytes() == original
    events = yaml.load(original, Loader=yaml.BaseLoader).get('on', {})
    push = events.get('push', False) if isinstance(events, dict) else (None if 'push' in events else False)
    if push is not False:
        assert isinstance(push, dict) and 'branches' in push and 'branches-ignore' not in push
        patterns = push['branches']
        # These actual patterns contain only literals and single '*'. None uses
        # negation, character classes, '?' or '**', so this overmatching check is sufficient.
        assert all(not any(char in pattern for char in ['!', '[', ']', '?', '+']) and '**' not in pattern for pattern in patterns)
        matches = [pattern for pattern in patterns if fnmatch.fnmatchcase(BRANCH, pattern)]
    else:
        patterns, matches = [], []
    assert not matches
    isolation.append({'path': name, 'gitBlob': entries[name]['blob'], 'pushBranches': patterns,
                      'matchesProbeBranch': False})

spec = importlib.util.spec_from_file_location('capacity_probe_metadata_only', ROOT / 'tools/mouse665-macos-native.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
owned, packaged = module.OWNED_FILES, module.packaged_source_files()
assert len(owned) == len(set(owned)) == 509
assert len(packaged) == len(set(packaged)) == 226 and set(packaged) <= set(owned)
source_map = {}
for name in owned:
    data = (ROOT / name).read_bytes()
    expected = entries[name]
    actual_blob = hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()
    assert actual_blob == expected['blob']
    assert expected['kind'] == 'blob' and expected['mode'] == ('100755' if (ROOT / name).stat().st_mode & 0o111 else '100644')
    source_map[name] = {**expected, 'bytes': len(data), 'sha256': sha(data)}
package_map = {name: source_map[name] for name in packaged}

annotations = []
for number, run, source, check, expected_sha in [
    (20, 48098884010, '5340e422cf21f1052cba6e13e88152d6ca29462e', 147606235133, '619a89ffce6942b660f7bd76951b12de26f2c0ce6b0524ceec09eb50de3d0920'),
    (21, 48110183678, SOURCE21, 147642458125, 'a3444988ee4c69ef10f9bc5f3b13ff6a61c756407d6d467a63fa7d7c1b83e3d2')]:
    path = DOC / f'source{number}-annotations.body.json'
    assert identity(path) == {'bytes': 694, 'sha256': expected_sha}
    records = json.loads(path.read_bytes())
    assert len(records) == 2 and all(row['blob_href'] == f'https://github.com/jeep-jim/OSMINOG/blob/{source}/.github' for row in records)
    annotations.append({'sourceNumber': number, 'source': source, 'run': run, 'attempt': 1, 'check': check,
                        'originalAnnotationBody': {'path': path.name, **identity(path)}})
assert git('diff', '--name-only', BASE) == b''
receipt = {
    'schema': 1, 'scope': 'Local capacity-probe proposal only; static YAML/AST and source inventory inspection.',
    'base': BASE, 'baseTree': git('rev-parse', BASE + '^{tree}').decode().strip(),
    'workflow': {'path': WORKFLOW, **identity(ROOT / WORKFLOW)},
    'execution': {'probeExecuted': False, 'appOrTestsExecuted': False, 'networkOrAPIUsedByInspection': False,
                  'remoteActivation': False, 'sourceAcceptance': False, 'nativeAcceptance': False, 'publisherReadiness': False},
    'staticChecks': {'oneMacos26Job': True, 'jobMinutes': 5, 'emptyPermissions': True,
                     'noCheckout': True, 'twoExactPlatformCommands': True, 'commandSecondsEach': 5,
                     'firstAttemptOnly': True, 'noRetryLoop': True, 'cancelInProgress': False,
                     'scriptEnvironmentReads': sorted(environment_reads), 'tokenOrNetworkScript': False,
                     'outputBytesMaximum': 4096, 'artifactNameIncludesRunAndAttempt': True, 'retentionDays': 7},
    'externalObservationPlan': {'approvedByRoot': True, 'allocationWindowSeconds': 1200,
        'startsAt': 'actual run.created_at', 'executionTimeoutMinutes': 5,
        'ifUnassignedWithNoStepsAtDeadline': 'INCONCLUSIVE; no new probe, whole retry or automatic cancellation.',
        'ifExecutionStartedBeforeDeadline': 'Await the ordinary job timeout/result, then verify the original artifact.',
        'implementedInsideWorkflow': False, 'jobTimeoutDoesNotBoundQueueWait': True},
    'otherWorkflows': {'count': 67, 'unchanged': True, 'matchingProbeBranch': [], 'records': isolation},
    'sourceClosure': {'entrypoint': 'tools/mouse665-macos-native.py', 'metadataImportOnly': True,
                      'ownedCount': 509, 'packagedCount': 226, 'allBytesAndModesExactToBase': True,
                      'ownedMapSHA256': sha(canonical(source_map)), 'packagedMapSHA256': sha(canonical(package_map)),
                      'changedExistingTrackedFiles': []},
    'originalDiagnostic': {'source': BASE, 'run': 48120051777, 'attempt': 1, 'artifact': 16194551655,
                           'archiveBytes': 25238, 'archiveSHA256': 'bcf62659fbb1f4ee9962f9e75a45ee7f0f99637fa478359343816e270a6682ff',
                           'independentReadbackReceiptSHA256': '65b264b0ff1d422a332142beaf2c91bae49ca1069af2758db9cadb205ac2a064',
                           'independentReadbackManifestSHA256': '5dc742f5357cbe2334f75b460f48aa939d600d0e4d8b615ff97c966c178557c8',
                           'annotations': annotations, 'cancellingActor': 'UNKNOWN', 'deeperCause': 'UNKNOWN'},
    'limits': ['A successful observation does not reserve a VM.',
               'Queueing or a cancelled unassigned job is not a positive platform observation.',
               'No Mouse runtime, package or publication acceptance follows from this probe.',
               'Any later whole Source21 attempt is a separate root decision.'],
    'inspectionScript': {'path': Path(__file__).name, **identity(Path(__file__))},
}
with (DOC / 'proposal-receipt.json').open('x', encoding='utf-8') as stream:
    json.dump(receipt, stream, ensure_ascii=False, sort_keys=True, indent=2)
    stream.write('\n')
print(json.dumps({'staticInspection': 'PASS', 'probeExecuted': False, 'testsExecuted': False,
                  'receipt': identity(DOC / 'proposal-receipt.json'), 'owned': len(owned), 'packaged': len(packaged),
                  'otherWorkflowsExcluded': len(isolation)}, sort_keys=True))
