#!/usr/bin/env python3
"""Verify approved Windows source unions without executing suites or OS actions."""
import ast
import difflib
import hashlib
import importlib.util
import json
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
TREE = Path('/mouse65-artifacts/windows65-final')
OUT = TREE / 'docs/desktop/evidence/mouse665-windows-final-assembly'
BASE = '590ffcef4426a73d904ca66beedc3ec12a19218f'
BEFORE = 'bea613d2dca69c4c2ae55c7c0b315132f2f23bb9'
CODE = 'ca70d01324d00ce8849a9d10a3988052fd564f1f'
PROOF = 'c270bf3543abe9863277e0d9625c29d5b7b82cf3'
DRAWER = '3add68e1b90515f41b6977bd1b5699eb2d1a64f7'
SHARED = 'tools/test_mouse665_windows_owner_evidence.py'

def git(*args):
    return subprocess.check_output(['git', *args], cwd=TREE)

def raw(ref, name):
    return git('show', ref + ':' + name)

def ident(data):
    return {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}

def store(name, value):
    data = (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()
    (OUT / name).write_bytes(data)
    return ident(data)

def load(name):
    spec = importlib.util.spec_from_file_location('integration_' + name.replace('-', '_').replace('.', '_'), TREE / 'tools' / name)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result

def entities(data):
    text = data.decode(); found = {}
    def walk(nodes, parent=''):
        for node in nodes:
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                name = parent + node.name
                if isinstance(node, ast.ClassDef):
                    walk(node.body, name + '.')
                else:
                    assert name not in found
                    found[name] = ast.get_source_segment(text, node)
    walk(ast.parse(text).body)
    return found

assert git('rev-parse', 'HEAD').decode().strip() == CODE
assert git('rev-list', '--parents', '-n', '1', CODE).decode().split() == [CODE, BEFORE]
assert git('merge-base', '--is-ancestor', BASE, CODE) == b''
assert git('diff', '--name-only', CODE, '--', 'desktop', 'tools', 'shared', 'services', '.github') == b''
base_paths = set(git('ls-tree', '-r', '--name-only', BASE).decode().splitlines())
code_paths = set(git('ls-tree', '-r', '--name-only', CODE).decode().splitlines())
assert base_paths <= code_paths
deps = json.loads((OUT / 'originals/port-matrix/same-room-dependencies.json').read_bytes())
runtime_paths = [row['path'] for row in deps['runtimeSix']]
proof_paths = [row['path'] for row in deps['proofNeedsSeparateIntegration']]
drawer_paths = [name for name in git('diff', '--name-only', BASE, DRAWER).decode().splitlines() if not name.startswith('docs/')]
assert len(runtime_paths) == 6 and len(proof_paths) == 4 and len(drawer_paths) == 9
expected_changed = set(proof_paths) | set(drawer_paths)
changed = git('diff', '--name-only', BASE, CODE).decode().splitlines()
assert {name for name in changed if not name.startswith('docs/')} == expected_changed
assert len(expected_changed) == 12

bindings = {}
for row in deps['runtimeSix']:
    name = row['path']; data = (TREE / name).read_bytes()
    assert data == raw(BASE, name) == raw(BEFORE, name) == raw(CODE, name)
    assert ident(data)['sha256'] == row['required04250']['sha256']
    bindings[name] = {'relation': 'exact Windows590 and embedded04250 runtime', **ident(data)}
for name in proof_paths:
    if name == SHARED:
        continue
    data = (TREE / name).read_bytes()
    assert data == raw(PROOF, name) == raw(BEFORE, name) == raw(CODE, name)
    bindings[name] = {'relation': 'exact approved c270 proof', **ident(data)}
for name in drawer_paths:
    if name == SHARED:
        continue
    data = (TREE / name).read_bytes()
    assert data == raw(DRAWER, name) == raw(CODE, name)
    bindings[name] = {'relation': 'exact approved 3add drawer', **ident(data)}

# Reconstruct the only merged file by the two literal approved insertions.
base = raw(BASE, SHARED).decode().splitlines(keepends=True)
incoming = raw(DRAWER, SHARED).decode().splitlines(keepends=True)
before = raw(BEFORE, SHARED)
assert before == raw(PROOF, SHARED)
insertions = []
for tag, start, end, added_start, added_end in difflib.SequenceMatcher(None, base, incoming, autojunk=False).get_opcodes():
    if tag == 'equal':
        continue
    assert tag == 'insert'
    insertions.append((start, incoming[added_start:added_end]))
assert len(insertions) == 2
combined = before.decode().splitlines(keepends=True)
for index, lines in reversed(insertions):
    assert combined[:index] == base[:index]
    combined[index:index] = lines
actual = (TREE / SHARED).read_bytes()
assert ''.join(combined).encode() == actual == raw(CODE, SHARED)
old_functions, drawer_functions, final_functions = entities(before), entities(raw(DRAWER, SHARED)), entities(actual)
assert set(final_functions) == set(old_functions) | set(drawer_functions)
assert all(final_functions[name] == body for name, body in old_functions.items())
assert all(final_functions[name] == body for name, body in drawer_functions.items())
bindings[SHARED] = {'relation': 'exact additive c270 + two 3add insertion blocks', **ident(actual),
                    'c270FunctionsAndMethodsExact': len(old_functions), 'drawerFunctionsAndMethodsExact': len(drawer_functions),
                    'combinedFunctionsAndMethods': len(final_functions), 'duplicateQualifiedNames': False}

# Original in-tree proof and drawer evidence are also retained byte-for-byte.
preserved_prior = {}
for prefix in ('docs/desktop/evidence/mouse665-windows-single-grid-proof/',
               'docs/desktop/evidence/mouse665-windows-single-grid-prefix/',
               'docs/desktop/evidence/mouse665-windows-drawer-controls/'):
    origin = DRAWER if 'drawer-controls' in prefix else BEFORE
    names = git('ls-tree', '-r', '--name-only', origin, '--', prefix).decode().splitlines()
    assert names
    for name in names:
        data = (TREE / name).read_bytes()
        assert data == raw(origin, name) == raw(CODE, name)
        preserved_prior[name] = {'origin': origin, **ident(data)}

M = load('mouse665-windows-common.py')
R = load('mouse665-windows-renderer-evidence.py')
source_paths, package_paths = M.source_paths(TREE), M.packaged_source_files(TREE)
source_map = {name: ident((TREE / name).read_bytes()) for name in source_paths}
package_map = {name: source_map[name] for name in package_paths}
renderer_map = R.source_map(TREE)
exported = json.loads(subprocess.check_output(['node', '-e',
    "const r=require('./tools/mouse665-windows-renderer.cjs');console.log(JSON.stringify({extra:r.EXTRA_SOURCES,map:r.sourceFiles()}));"], cwd=TREE))
assert exported['extra'] == R.EXTRA_SOURCES and exported['map'] == renderer_map
assert renderer_map == json.loads((TREE / 'docs/desktop/evidence/mouse665-windows-drawer-controls/renderer-source-map.json').read_bytes())
assert (len(source_map), len(package_map), len(renderer_map)) == (2202, 622, 309)
assert expected_changed <= set(source_map)
for name, value in source_map.items():
    assert ident(raw(CODE, name)) == value
assert (TREE / 'desktop/mouse-native-build.cjs').read_bytes() == raw(BASE, 'desktop/mouse-native-build.cjs')
assert (TREE / '.github/workflows/mouse-windows-ui65.yml').read_bytes() == raw(BASE, '.github/workflows/mouse-windows-ui65.yml')

originals = json.loads((OUT / 'original-manifest.json').read_bytes())
for name, value in originals['files'].items():
    assert ident((OUT / name).read_bytes()) == {key: value[key] for key in ('bytes', 'sha256')}

artifacts = {
    'source-map.json': store('source-map.json', source_map),
    'packaged-map.json': store('packaged-map.json', package_map),
    'renderer-map.json': store('renderer-map.json', renderer_map),
    'approved-path-bindings.json': store('approved-path-bindings.json', bindings),
    'retained-prior-evidence.json': store('retained-prior-evidence.json', preserved_prior)
}
result = {
    'schema': 1, 'status': 'INTEGRATED_SOURCE_CLOSURE_VERIFIED; NOT_RELEASE_READY',
    'base': BASE, 'beforeDrawer': BEFORE, 'codeHead': CODE, 'codeTree': git('rev-parse', CODE + '^{tree}').decode().strip(),
    'approvedProof': PROOF, 'approvedDrawer': DRAWER, 'noMergeConflicts': True,
    'onlyAutomaticSharedUnion': SHARED,
    'sourceCounts': {'all': len(source_map), 'packaged': len(package_map), 'renderer': len(renderer_map)},
    'changedCodePathsFrom590': sorted(expected_changed), 'allOther590PathsRetainedAndUnchangedExceptAppendOnlyDocs': True,
    'runtime04250Exact': runtime_paths, 'proofExactExceptTestUnion': proof_paths,
    'drawerExactExceptTestUnion': drawer_paths, 'sharedFunctions': bindings[SHARED],
    'originalEvidenceFilesPreserved': originals['fileCount'], 'originalEvidenceBytesPreserved': originals['totalBytes'],
    'priorProofAndDrawerEvidenceFilesExact': len(preserved_prior),
    'sourceAndNativeBuildWorkflowUnchanged': True, 'bothRendererSourceMapsAndExtraListsExact': True,
    'testExecutions': 0, 'wholePreflightExecuted': False, 'actualChromiumExecuted': False, 'actualWindowsExecuted': False,
    'newAcceptedMacParent': False, 'remoteRefChanged': False, 'ciActivated': False, 'publisherOrPinChanged': False,
    'openFollowups': [
        {'kind': 'source-level native close lifetime risk',
         'path': 'desktop/mouse-665-windows-fullscreen-smoke.cjs',
         'observation': 'The approved source reads target.view.webContents after awaiting the native close click. Mac owner reports an actual analogous post-close failure. Windows has not executed this candidate.',
         'resolution': 'Await the separately frozen Mac follow-up and root-approved Windows applicability; no unreviewed change made here'},
        {'kind': 'release prerequisites',
         'observation': 'Actual accepted Mac source and complete Windows source/renderer/native/package gates remain required. No new Mac source parent was attached.'}
    ],
    'artifacts': artifacts, 'verificationScript': ident(Path(__file__).read_bytes())
}
result_id = store('integration-closure.json', result)
print(json.dumps({'status': result['status'], 'sourceCounts': result['sourceCounts'], 'receipt': str(OUT / 'integration-closure.json'), **result_id}, indent=2))
