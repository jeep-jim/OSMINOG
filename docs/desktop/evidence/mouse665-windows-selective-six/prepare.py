#!/usr/bin/env python3
"""Exact local reuse of six reviewed inputs; no project tests or remote writes."""
import ast
import datetime
import fnmatch
import hashlib
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[4]
OUT = Path(__file__).resolve().parent
BASE = '73ecf5d1a6d61be4b9db24b8ee6463084bc28de2'
FULLER = 'f887a262505454e655b0a8ebf564a09d956a73e6'
CANONICAL = 'c270bf3543abe9863277e0d9625c29d5b7b82cf3'
PREFIX = 'docs/desktop/evidence/mouse665-windows-four-direction-proof/'
SIX = ['desktop/mouse-665-windows-gesture-smoke.cjs',
       'desktop/mouse-665-windows-owner.test.cjs',
       'tools/mouse665-windows-gestures-evidence.py',
       'tools/test_mouse665_windows_owner_evidence.py',
       '.github/workflows/mouse-windows-ui65.yml',
       'desktop/mouse-614.test.cjs']


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def raw(commit, path):
    return git('show', commit + ':' + path)


def identity(data):
    return {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
            'gitBlob': hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()}


def tree(commit):
    result = {}
    for row in git('ls-tree', '-rz', commit).split(b'\0'):
        if not row:
            continue
        left, name = row.split(b'\t', 1)
        mode, kind, blob = left.decode().split()
        assert kind == 'blob'
        result[name.decode()] = {'mode': mode, 'gitBlob': blob}
    return result


def definitions(data):
    source = data.decode()
    value = {}
    for node in ast.parse(source).body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            value[node.name] = ast.get_source_segment(source, node)
        elif isinstance(node, ast.ClassDef):
            for member in node.body:
                if isinstance(member, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    value[node.name + '.' + member.name] = ast.get_source_segment(source, member)
    return value


def save(name, value):
    (OUT / name).write_text(json.dumps(value, indent=2, ensure_ascii=False) + '\n')


def main():
    assert git('rev-parse', 'HEAD').decode().strip() == BASE
    assert not git('diff', '--name-only') and not git('diff', '--cached', '--name-only')
    old_tree, fuller_tree = tree(BASE), tree(FULLER)
    code = {path: raw(FULLER, path) for path in SIX}
    manifest = json.loads(raw(FULLER, PREFIX + 'manifest.json'))
    files = manifest['files']
    assert len(files) == 50 and len({row['path'] for row in files}) == 50
    original_names = {row['path'] for row in files} | {PREFIX + 'manifest.json'}
    assert original_names == {path for path in fuller_tree if path.startswith(PREFIX)}
    original_data = {}
    for row in files:
        data = raw(FULLER, row['path'])
        assert identity(data) == {key: row[key] for key in ('bytes', 'sha256', 'gitBlob')}
        original_data[row['path']] = data
    original_data[PREFIX + 'manifest.json'] = raw(FULLER, PREFIX + 'manifest.json')
    assert not (set(original_data) & set(old_tree)), 'Do not overwrite existing evidence'
    freeze = json.loads(original_data[PREFIX + 'author/final-code/manifest.json'])
    for row in freeze['finalCodeFiles']:
        assert identity(code[row['path']]) == {key: row[key] for key in ('bytes', 'sha256', 'gitBlob')}
    canonical_originals = []
    for row in freeze['canonicalOriginals']:
        data = raw(BASE, row['path'])
        assert data == raw(FULLER, row['path']) == raw(CANONICAL, row['path'])
        assert identity(data) == {key: row[key] for key in ('bytes', 'sha256', 'gitBlob')}
        canonical_originals.append({'path': row['path'], **identity(data)})
    assert len(canonical_originals) == 17

    # The fuller branch predates the canonical strict drawer test. Preserve its
    # two exact byte regions; every other byte stays the approved fuller file.
    shared = 'tools/test_mouse665_windows_owner_evidence.py'
    old, new = raw(BASE, shared).decode(), code[shared].decode()
    marker = 'class OwnerFeatureContracts(unittest.TestCase):'
    fixture = old[old.index('def drawer_fixture():'):old.index(marker)]
    begin = old.index('    def test_drawer_controls_bind_all_native_outside_identities_and_material(')
    follow = '    def test_source15_original_fractional_header_remains_refused_by_windows_reader('
    method = old[begin:old.index(follow, begin)]
    assert 'def drawer_fixture():' not in new and 'def test_drawer_controls_bind_all_native_outside_identities_and_material(' not in new
    assert new.count(marker) == 1 and new.count(follow) == 1
    combined = new.replace(marker, fixture + marker, 1).replace(follow, method + follow, 1)
    assert combined.replace(fixture, '', 1).replace(method, '', 1) == new
    code[shared] = combined.encode()
    defs_old, defs_new = definitions(old.encode()), definitions(code[shared])
    for name in ['drawer_fixture', 'OwnerFeatureContracts.test_drawer_controls_bind_all_native_outside_identities_and_material']:
        assert defs_old[name] == defs_new[name]
    original_owner_methods = [name for name in defs_old if name.startswith('OwnerFeatureContracts.')]
    assert all(defs_old[name] == defs_new[name] for name in original_owner_methods)

    reader = 'tools/mouse665-windows-gestures-evidence.py'
    can, current = definitions(raw(CANONICAL, reader)), definitions(code[reader])
    same = [key for key in can if can[key] == current.get(key)]
    assert len(same) == 18
    assert current['verify'].replace('    complete_input_partition(facts, native_inputs)\n', '') == can['verify']
    canonical_diff = git('diff', '--unified=0', CANONICAL + '^', CANONICAL, '--', reader).decode()
    added = [line[1:] for line in canonical_diff.splitlines() if line.startswith('+') and not line.startswith('+++')]
    assert len(added) == 16 and all(line in code[reader].decode().splitlines() for line in added)
    assert current['inputs'] == can['inputs']
    floor = 'SingleGridGestureContracts.test_single_grid_retains_old_suffix_floor_first_input_and_global_cap'
    assert defs_new[floor] == definitions(raw(CANONICAL, shared))[floor]
    wf = '.github/workflows/mouse-windows-ui65.yml'
    assert code[wf].count(b'node --test mouse-613.test.cjs mouse-614.test.cjs ') == 1
    assert code[wf].replace(b'node --test mouse-613.test.cjs mouse-614.test.cjs ', b'node --test mouse-613.test.cjs ', 1) == raw(BASE, wf)
    retained = 'desktop/mouse-614.test.cjs'
    assert code[retained] == raw('b0a4f945480dbcd811c5ab3c9c717cc9f41aca48', retained)

    binding = json.loads(original_data[PREFIX + 'canonical-peer/baseline-80-binding.json'])
    dependencies = []
    for row in binding['embeddedRuntimeSixVerified']:
        path = row['path']; data = raw(BASE, path)
        assert data == raw(FULLER, path)
        assert identity(data)['sha256'] == row['requiredEmbedded']['sha256']
        dependencies.append({'path': path, **identity(data)})

    # Read only the package metadata object; no test module or app is imported.
    patterns = json.loads(subprocess.check_output(['node', '-e', "process.stdout.write(JSON.stringify(require('./mouse665-windows-build.cjs').files))"], cwd=ROOT / 'desktop'))
    scope = ['desktop', 'tools', 'shared', 'services/mouse-identity',
             'infra/mouse-services/public-probe.py', 'infra/mouse-services/test_public_probe65.py',
             '.github/workflows/mouse-windows-ui65.yml',
             'docs/desktop/evidence/mouse665-source15-owner-header/mouse665-fullscreen.json']
    source_paths = sorted(row.decode() for row in git('ls-files', '-z', '--', *scope).split(b'\0') if row)
    assert len(source_paths) == len(set(source_paths)) and set(SIX) <= set(source_paths)
    def matches(name, pattern):
        return fnmatch.fnmatchcase(name, pattern) or '/**/' in pattern and fnmatch.fnmatchcase(name, pattern.replace('/**/', '/'))
    packaged = []
    for name in source_paths:
        if not name.startswith('desktop/'):
            continue
        relative = name.removeprefix('desktop/')
        if relative in ('package.json', 'page-pointer-preload.cjs') or relative.endswith('.node'):
            continue
        if any(matches(relative, p) for p in patterns if not p.startswith('!')) and not any(matches(relative, p[1:]) for p in patterns if p.startswith('!')):
            packaged.append(name)
    assert SIX[0] in packaged and not (set(SIX[1:]) & set(packaged))
    for path, data in {**code, **original_data}.items():
        target = ROOT / path
        if path in code:
            assert target.read_bytes() == raw(BASE, path)
        else:
            assert not target.exists()
            target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        target.chmod(int(fuller_tree[path]['mode'], 8) & 0o777)
    changes = git('diff', '--name-only').decode().splitlines()
    assert sorted(changes) == sorted(SIX)
    for path, original in old_tree.items():
        if path not in SIX:
            target = ROOT / path
            data = target.read_bytes()
            assert identity(data)['gitBlob'] == original['gitBlob'], path
    source_map = [{'path': p, **identity(code.get(p, raw(BASE, p)))} for p in source_paths]
    save('source-map.json', {'sourcePaths': source_paths, 'packagedPaths': packaged, 'fingerprints': source_map})
    save('inspection.json', {
        'schema': 'mouse65-windows-selective-six-inspection/v1',
        'observedAtUTC': datetime.datetime.now(datetime.timezone.utc).isoformat(),
        'base': BASE, 'baseTree': git('rev-parse', BASE + '^{tree}').decode().strip(),
        'fuller': FULLER, 'fullerTree': git('rev-parse', FULLER + '^{tree}').decode().strip(),
        'canonicalPrefix': CANONICAL,
        'files': [{'path': p, 'mode': fuller_tree[p]['mode'], 'before': identity(raw(BASE, p)),
                   'fuller': identity(raw(FULLER, p)), 'prepared': identity(code[p]),
                   'exactFuller': code[p] == raw(FULLER, p)} for p in SIX],
        'sharedTestComposition': {'preservedCurrentDrawerFixture': identity(fixture.encode()),
                                 'preservedCurrentDrawerMethod': identity(method.encode()),
                                 'inverseRemovalRestoresExactFuller': True,
                                 'allOriginalOwnerMethodsByteExact': original_owner_methods},
        'canonicalReader': {'all16AddedLinesExact': added, 'unchanged18Functions': same,
                            'verifyOnlyNewMandatoryPartitionCall': True, 'oldSuffixFloorAndCapMethodExact': True},
        'workflowOnlyExisting614TestArgument': True, 'fixture614ExactReviewedMacB0': True,
        'runtimeSixExactDependencyAndFuller': dependencies,
        'canonical17OriginalsRetained': canonical_originals,
        'newOriginals': [{'path': p, **identity(data)} for p, data in sorted(original_data.items())],
        'retainedOtherTrackedLeaves': len(old_tree) - len(SIX),
        'sourceCountUnchanged': len(source_paths), 'packagedCountUnchanged': len(packaged),
        'sourcePathsUnchanged': True, 'packagedPathsUnchanged': True,
        'readOnlyPackageMetadataRequire': True, 'projectTestsExecuted': False,
        'nativeExecuted': False, 'remoteWrites': False, 'sourceAccepted': False,
        'nativeAccepted': False, 'publicationAccepted': False})
    print(json.dumps({'preparedSix': len(code), 'exactFullerFiles': sum(code[p] == raw(FULLER, p) for p in SIX),
                      'newOriginals': len(original_data), 'sourceCount': len(source_paths),
                      'packagedCount': len(packaged), 'projectTestsExecuted': False}))


if __name__ == '__main__':
    main()
