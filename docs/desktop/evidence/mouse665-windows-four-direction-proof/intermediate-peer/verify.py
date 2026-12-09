#!/usr/bin/env python3
"""Read-only immutable Git/hash inspector; never imports project modules."""
from pathlib import Path
import datetime
import hashlib
import json
import os
import re
import subprocess

ROOT = Path('/workspace/scratch/45f4a6378df3/mouse65-four-direction-intermediate-peer')
REPO = Path('/tmp/mouse65-windows-four-direction-proof')
PROOF = Path('/workspace/scratch/45f4a6378df3/mouse65-windows-four-direction-plan/intermediate-two')
COMMIT = '66b5658d05a7cfccde745b5caef1beeae628274f'
BASE = 'e2dd2982c661eca9ef7b356be68dd6dca47c57c7'
EXPECTED_TREE = '9cd36d80f62e8a2e549e7ec67a7678230bf54cf6'
ENV = dict(os.environ, GIT_OPTIONAL_LOCKS='0')

def git(*args):
    return subprocess.check_output(['git', '-C', str(REPO), *args], env=ENV)

def identity(data):
    return {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
            'gitBlob': hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()}

def local(path):
    return {'path': str(path), **identity(path.read_bytes())}

def leaves(commit):
    rows = {}
    for item in git('ls-tree', '-r', '-z', commit).split(b'\0'):
        if not item:
            continue
        meta, name = item.split(b'\t', 1)
        mode, kind, sha = meta.decode().split()
        rows[name.decode()] = {'mode': mode, 'type': kind, 'sha': sha}
    return rows

def rebuilt_tree(rows):
    root = {}
    for name, row in rows.items():
        parts = name.split('/')
        node = root
        for part in parts[:-1]:
            node = node.setdefault(part, {})
        assert parts[-1] not in node
        node[parts[-1]] = row
    def hash_tree(node):
        serial = b''
        for name, value in sorted(node.items(), key=lambda item: (item[0] + ('' if 'sha' in item[1] else '/')).encode()):
            if 'sha' in value:
                mode, sha = value['mode'].lstrip('0'), value['sha']
            else:
                mode, sha = '40000', hash_tree(value)
            serial += mode.encode() + b' ' + name.encode() + b'\0' + bytes.fromhex(sha)
        return hashlib.sha1(b'tree ' + str(len(serial)).encode() + b'\0' + serial).hexdigest()
    return hash_tree(root)

def source(commit, path):
    return git('show', commit + ':' + path)

def fn(text, name):
    found = re.search(r'^(?:async )?function ' + re.escape(name) + r'\(', text, re.M)
    assert found, name
    later = re.search(r'^(?:(?:async )?function |module\.exports=async function)', text[found.end():], re.M)
    assert later, name
    return text[found.start():found.end() + later.start()]

manifest_bytes = (PROOF / 'manifest.json').read_bytes()
assert identity(manifest_bytes)['sha256'] == 'f1573a1513293bb71352da26e69599aa00fee11235448391c61d81f0222a9dbc'
manifest = json.loads(manifest_bytes)
metadata = git('show', '-s', '--format=%H%n%T%n%P', COMMIT).decode().splitlines()
assert metadata == [COMMIT, EXPECTED_TREE, BASE]
old, new = leaves(BASE), leaves(COMMIT)
changed = sorted(path for path in set(old) | set(new) if old.get(path) != new.get(path))
assert changed == sorted(row['path'] for row in manifest['changedFiles'])
assert len(old) == len(new) == 3891
assert rebuilt_tree(old) == git('rev-parse', BASE + '^{tree}').decode().strip()
assert rebuilt_tree(new) == EXPECTED_TREE
file_rows = []
for row in manifest['changedFiles']:
    path = row['path']
    before, after = source(BASE, path), source(COMMIT, path)
    assert identity(before) == row['original']
    assert identity(after) == {key: row[key] for key in ('bytes', 'sha256', 'gitBlob')}
    assert old[path]['mode'] == new[path]['mode'] == '100644'
    assert old[path]['sha'] == identity(before)['gitBlob']
    assert new[path]['sha'] == identity(after)['gitBlob']
    file_rows.append({'path': path, 'before': identity(before), 'after': identity(after), 'mode': new[path]['mode']})
patch = (PROOF / 'candidate.patch').read_bytes()
assert identity(patch) == {key: manifest['patch'][key] for key in ('bytes', 'sha256', 'gitBlob')}
assert patch == git('diff', '--no-ext-diff', BASE, COMMIT, '--', *changed)

producer_path = 'desktop/mouse-665-windows-gesture-smoke.cjs'
old_producer = source(BASE, producer_path).decode()
new_producer = source(COMMIT, producer_path).decode()
protected_names = ['noraThemeProbe', 'readUI', 'observeSingleGridNative', 'assertSingleGridNative',
                   'singleGridNativeState', 'assertSingleGridRoom', 'assertSingleGridViews',
                   'assertSingleGridInputStage', 'observeOpening']
function_rows = []
for name in protected_names:
    before, after = fn(old_producer, name), fn(new_producer, name)
    assert before == after, name
    function_rows.append({'function': name, **identity(after.encode()), 'unchanged': True})

markers = [('focusTargetInput', '  async function focus(record)', '  async function capture(name,selectors)'),
           ('screenCapture', '  async function capture(name,selectors)', '   await singleGridProof('),
           ('oldPageNoraScenarios', '  await focus(records[0]);const where=', '  // Production lock listeners')]
block_rows = []
for name, start, end in markers:
    a = old_producer[old_producer.index(start):old_producer.index(end, old_producer.index(start))]
    b = new_producer[new_producer.index(start):new_producer.index(end, new_producer.index(start))]
    assert a == b, name
    block_rows.append({'block': name, **identity(b.encode()), 'unchanged': True})

test_path = 'desktop/mouse-665-windows-owner.test.cjs'
before_test, after_test = source(BASE, test_path).decode(), source(COMMIT, test_path).decode()
old_row = "row={direction,originRoom:'b',classicTabId:'normal'}"
new_row = "row={...H.singleGridCase(direction),originRoom:'b',classicTabId:'normal'}"
assert before_test.count(old_row) == 1 and after_test.count(new_row) == 1
adapted_prefix = before_test.replace(old_row, new_row)
assert after_test.startswith(adapted_prefix)
assert len(re.findall(r'^test\(', after_test[len(adapted_prefix):], re.M)) == 3
literal_match = re.search(r'^const originalTwoDirectionRequest=("(?:[^"\\]|\\.)*");$', after_test, re.M)
assert literal_match
literal = json.loads(literal_match[1])
assert literal == fn(old_producer, 'assertSingleGridRequest')
assert identity(literal.encode())['sha256'] == manifest['oldCounterexample']['sha256']

plan = json.loads((PROOF.parent / 'plan.json').read_text())
protected = []
for row in plan['protectedDependencyPins'] + manifest['pairedPython']['paths']:
    path = row['path']
    actual = source(COMMIT, path)
    assert actual == source(BASE, path)
    assert identity(actual) == {key: row[key] for key in ('bytes', 'sha256', 'gitBlob')}
    protected.append({'path': path, **identity(actual), 'unchanged': True})
for path in ['desktop/mouse-smoke-hit-target.cjs', 'desktop/mouse-665-windows-window-capture.cjs',
             'desktop/mouse-665-smoke-frames.cjs', 'desktop/mouse-smoke-frames.cjs',
             'desktop/mouse-desktops.cjs', 'desktop/mouse/layout.js']:
    actual = source(COMMIT, path)
    assert actual == source(BASE, path)
    protected.append({'path': path, **identity(actual), 'unchanged': True})

syntax_path = PROOF / 'syntax-only.json'
syntax_bytes = syntax_path.read_bytes()
assert identity(syntax_bytes) == {key: manifest['tests']['syntaxOnlyRecord'][key] for key in ('bytes', 'sha256', 'gitBlob')}
syntax = json.loads(syntax_bytes)
assert syntax['projectTestsExecuted'] is False and syntax['runtimeFixturesExecuted'] is False
assert syntax['before'] == syntax['after']
syntax_records = []
for check in syntax['checks']:
    assert check['exitCode'] == 0 and check['argv'][1] == '--check'
    for label in ('stdout', 'stderr'):
        row = check[label]
        observed = local(Path(row['path']))
        assert observed['bytes'] == row['bytes'] and observed['sha256'] == row['sha256']
        syntax_records.append(observed)
workflow = source(COMMIT, '.github/workflows/mouse-windows-ui65.yml').decode()
assert 'mouse-665-windows-owner.test.cjs' in workflow
for text in ["createFixture({...ctx,nativeInput:native},'665-gestures',240000)",
             "row.posts.length<48&&facts.nativeInputs.length<300", "phaseSource:'wheel-quiet'",
             'physicalReleaseObserved:false', 'QUIET_MS*2', 'tail>=8']:
    assert text in new_producer and text in old_producer, text

report = {
    'schema': 'mouse65-four-direction-intermediate-identity/v1',
    'checkedAtUTC': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'kind': 'read-only Git/hash/string inspection; no project imports or test execution',
    'commit': COMMIT, 'tree': EXPECTED_TREE, 'soleParent': BASE,
    'baseTree': git('rev-parse', BASE + '^{tree}').decode().strip(),
    'fullTreeReconstructed': True, 'changedFiles': file_rows, 'changedPathCount': len(changed),
    'candidateBytes': sum(row['after']['bytes'] for row in file_rows),
    'leafCount': len(new), 'allOtherLeavesAndModesUnchanged': len(new) - len(changed),
    'protectedFunctions': function_rows, 'protectedMainBlocks': block_rows,
    'oldNodePrefix': {'original': identity(before_test.encode()), 'adapted': identity(adapted_prefix.encode()),
                      'onlyReplacement': {'before': old_row, 'after': new_row}, 'appendedTests': 3},
    'historicalRequestLiteral': identity(literal.encode()),
    'protectedFiles': protected, 'pairedPythonUnchanged': True,
    'authorManifest': local(PROOF / 'manifest.json'), 'patch': local(PROOF / 'candidate.patch'),
    'authorSyntaxRecord': local(syntax_path), 'authorSyntaxOriginalOutputs': syntax_records,
    'sourceAccepted': False, 'nativeAccepted': False, 'publicationAccepted': False,
    'projectTestsExecuted': False, 'remoteMutations': False, 'foreignWrites': False,
}
ROOT.mkdir(parents=True, exist_ok=True)
path = ROOT / 'identity-verification.json'
assert not path.exists(), 'Do not overwrite an existing inspection result'
path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({'path': str(path), **identity(path.read_bytes()), 'changedPathCount': len(changed),
                  'preservedLeaves': len(new)-len(changed)}, ensure_ascii=False))
