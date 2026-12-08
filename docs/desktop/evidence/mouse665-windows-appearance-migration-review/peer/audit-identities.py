from pathlib import Path
import ast
import datetime
import hashlib
import json
import subprocess

ROOT = Path('/workspace/scratch/45f4a6378df3/mouse65-windows-tone-upgrade')
PROOF = ROOT.with_name(ROOT.name + '-proof')
OUT = Path('/tmp/mouse65-peer-tone-upgrade')
BASE = '2006c714a4a7ece9d34cc61db8a34a2850fbfe97'
FIRST = '1b69c1886da5300f5518d7a8c1cc4172fe1c9141'
FINAL = '183f27340d763a5cf7f05f38fa2fee970609d036'

def pin(data):
    return {'size': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
            'blob': hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()}

def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)

def source(commit, name):
    return git('show', commit + ':' + name)

def file_pin(file):
    result = pin(file.read_bytes())
    result['path'] = str(file)
    return result

def matches(data, expected):
    actual = pin(data)
    return all(actual[k] == expected[k] for k in ('size', 'sha256', 'blob') if k in expected)

manifest_file = PROOF / 'final-manifest.json'
manifest = json.loads(manifest_file.read_bytes())
changed = git('diff', '--name-status', BASE, FINAL).decode().splitlines()
assert changed == [row['status'] + '\t' + row['path'] for row in manifest['changedPaths']]
rows = []
for row in manifest['changedPaths']:
    name = row['path']
    data = source(FINAL, name)
    assert matches(data, row['candidate'])
    assert data == (ROOT / name).read_bytes()
    if row['preimage'] is not None:
        assert matches(source(BASE, name), row['preimage'])
    rows.append({'path': name, **pin(data), 'gitAndTestedWorktreeEqual': True,
                 'preimage': row['preimage'], 'status': row['status']})

protected = []
for row in manifest['protectedUnchanged']:
    name = row['path']
    data = source(FINAL, name)
    assert data == source(BASE, name) == (ROOT / name).read_bytes()
    assert matches(data, row)
    protected.append({'path': name, **pin(data), 'exactBaseAndFinal': True})

artifacts = []
for row in manifest['artifactInventory']:
    file = PROOF / row['path']
    assert matches(file.read_bytes(), row)
    artifacts.append(file_pin(file))
for name in ('final-manifest.json', 'manifest.json', 'final-candidate.patch',
             'validation-attempt3/execution.json', 'validation-attempt3/inputs-before.json',
             'validation-attempt3/inputs-after.json', 'validation-attempt3/stdout.log',
             'validation-attempt3/stderr.log', 'validation-attempt3/execution-start.json',
             'validation-attempt3/candidate.patch'):
    file = PROOF / name
    if not any(row['path'] == str(file) for row in artifacts):
        artifacts.append(file_pin(file))

patch = (PROOF / 'final-candidate.patch').read_bytes()
assert patch == git('diff', '--binary', BASE, FINAL, '--')

tree_entries = {}
for item in git('ls-tree', '-rz', '--full-tree', FINAL).split(b'\0'):
    if not item:
        continue
    left, name = item.split(b'\t', 1)
    mode, kind, blob = left.decode().split()
    tree_entries[name.decode()] = {'mode': mode, 'kind': kind, 'blob': blob}

inventories = {}
for number in (2, 3):
    folder = PROOF / ('validation-attempt' + str(number))
    before_data = (folder / 'inputs-before.json').read_bytes()
    after_data = (folder / 'inputs-after.json').read_bytes()
    assert before_data == after_data
    value = json.loads(before_data)
    assert len(value) == 2192
    inventories[number] = value
assert set(inventories[2]) == set(inventories[3])
input_delta = sorted(name for name in inventories[2] if inventories[2][name] != inventories[3][name])
assert input_delta == ['tools/mouse665-windows-account-upgrade.cjs',
                       'tools/test_mouse665_windows_appearance_upgrade.py']
total_input_bytes = 0
for name, expected in inventories[3].items():
    data = (ROOT / name).read_bytes()
    assert matches(data, expected), name
    assert pin(data)['blob'] == tree_entries[name]['blob'], name
    total_input_bytes += len(data)
for name, expected in inventories[2].items():
    data = source(FIRST, name) if name in input_delta else (ROOT / name).read_bytes()
    assert matches(data, expected), name

fixture = json.loads(source(FINAL, 'tools/fixtures/mouse665-windows-appearance56.json'))
fixture_results = []
for key in ('appearance', 'setAppearance'):
    item = fixture[key]
    saved = (PROOF / 'published56-source' / item['path']).read_bytes()
    assert matches(saved, item)
    selected = item['text'].encode()
    if key == 'appearance':
        assert saved == selected
    else:
        lines = saved.decode().splitlines(True)
        assert selected == ''.join(line for line in lines if line.startswith(' function setAppearance(')).encode()
        assert len(selected) == item['selectedSize']
        assert hashlib.sha256(selected).hexdigest() == item['selectedSha256']
    fixture_results.append({'name': key, 'publishedFile': item['path'], 'source': item['commit'],
                            'fullFile': pin(saved), 'selected': pin(selected),
                            'matchesSavedPublishedSource': True})
for key, item in fixture['originalReaders'].items():
    data = source(item['commit'], item['path'])
    assert matches(data, item)
    nodes = [node for node in ast.parse(data).body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
             and node.name == item['function']]
    assert len(nodes) == 1
    node = nodes[0]
    selected = b''.join(data.splitlines(True)[node.lineno - 1:node.end_lineno])
    assert selected == item['text'].encode()
    assert len(selected) == item['selectedSize']
    assert hashlib.sha256(selected).hexdigest() == item['selectedSha256']
    fixture_results.append({'name': key, 'source': item['commit'], 'path': item['path'],
                            'selected': pin(selected), 'exactOriginalGitFunction': True})

def defs(data):
    lines = data.decode().splitlines(True)
    result = {}
    def walk(nodes, prefix=''):
        for node in nodes:
            if isinstance(node, ast.ClassDef):
                walk(node.body, prefix + node.name + '.')
            elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                result[prefix + node.name] = ''.join(lines[node.lineno - 1:node.end_lineno]).encode()
    walk(ast.parse(data).body)
    return result

definition_changes = []
for name in ('tools/mouse665-windows-account-upgrade-evidence.py',
             'tools/mouse665-windows-upgrade-evidence.py',
             'tools/test_mouse665_windows_account_upgrade.py',
             'tools/test_mouse665_windows_upgrade.py'):
    old, new = defs(source(BASE, name)), defs(source(FINAL, name))
    unchanged = sorted(k for k in old if k in new and old[k] == new[k])
    changed_defs = sorted(k for k in old if k in new and old[k] != new[k])
    deleted = sorted(set(old) - set(new))
    assert not deleted
    definition_changes.append({'path': name, 'unchanged': unchanged, 'changed': changed_defs,
                               'added': sorted(set(new) - set(old)), 'deleted': deleted})

execution_records = []
for number, expected_count in ((2, 26), (3, 1)):
    folder = PROOF / ('validation-attempt' + str(number))
    execution = json.loads((folder / 'execution.json').read_bytes())
    assert execution['returncode'] == 0
    assert execution['sourceInputCount'] == 2192
    assert execution['inputsStable'] is True
    stderr = (folder / 'stderr.log').read_text()
    names = [line for line in stderr.splitlines() if line.startswith('test_') and line.endswith(' ... ok')]
    assert len(names) == expected_count
    assert stderr.endswith('\nOK\n')
    execution_records.append({'attempt': number, 'originalRecord': file_pin(folder / 'execution.json'),
                              'originalStdout': file_pin(folder / 'stdout.log'),
                              'originalStderr': file_pin(folder / 'stderr.log'),
                              'observedPassedMethodLines': names, 'record': execution})

stdout = json.loads((PROOF / 'validation-attempt2/stdout.log').read_bytes())
assert stdout['modelOnly'] is True and stdout['nativeAcceptance'] is False
assert stdout['positive'] == 4 and stdout['refusals'] == 34
result = {
    'schema': 1, 'kind': 'independent static peer byte-and-provenance verification',
    'recordedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'base': BASE, 'firstCandidate': FIRST, 'finalCandidate': FINAL,
    'candidateGitMetadata': git('show', '-s', '--format=%H%n%T%n%P', FINAL).decode().splitlines(),
    'authorWorktreeStatusAtRead': git('status', '--porcelain').decode(),
    'finalManifest': file_pin(manifest_file), 'closedChangedPaths': rows,
    'protectedFiles': protected, 'artifactsRehashed': artifacts,
    'combinedPatchExactlyEqualsGitDiff': True,
    'inputClosure': {'count': 2192, 'totalBytes': total_input_bytes,
                     'attempt2BeforeAfterExact': True, 'attempt3BeforeAfterExact': True,
                     'attempt2To3ChangedPaths': input_delta,
                     'everyFinalInputMatchesCommittedGitBlobAndFinalRecordedSHA256': True,
                     'everyAttempt2InputMatchesOriginal1b69': True},
    'embeddedFixtureChecks': fixture_results,
    'definitionChanges': definition_changes,
    'originalExecutionsReadOnly': execution_records,
    'modeledBridgeOutput': {k: stdout[k] for k in ('modelOnly', 'nativeAcceptance', 'positive', 'refusals')},
    'reviewerExecutedTests': False, 'reviewerExecutedNativeCode': False,
    'reviewerDownloadedOriginals': False, 'reviewerMutatedOwnerWorktree': False,
}
OUT.mkdir(parents=True, exist_ok=True)
dest = OUT / 'identity-verification.json'
dest.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({'path': str(dest), **pin(dest.read_bytes()), 'candidateFiles': len(rows),
                  'protectedFiles': len(protected), 'inputFiles': 2192, 'artifacts': len(artifacts),
                  'definitionChanges': [{k: v for k, v in row.items() if k != 'unchanged'} | {'unchangedCount': len(row['unchanged'])} for row in definition_changes]}))
