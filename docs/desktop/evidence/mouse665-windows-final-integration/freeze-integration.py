#!/usr/bin/env python3
import datetime
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys

sys.dont_write_bytecode = True
ROOT = Path('/mouse65-artifacts/windows65-final')
HEAD = '19b725167a2d2fa705bf5ad8f92193b96baab396'
BASE = '73ecf5d1a6d61be4b9db24b8ee6463084bc28de2'
PREVIOUS = 'e506581b040346f1984347676adb61b12e59f2d6'
DEST = ROOT / 'docs/desktop/evidence/mouse665-windows-final-integration'

def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def blob(data):
    return hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()

def fact(data):
    return {'bytes': len(data), 'sha256': sha(data), 'gitBlob': blob(data)}

def write_json(path, value):
    data = (json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + '\n').encode()
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('xb') as stream:
        stream.write(data)
    assert path.read_bytes() == data
    return fact(data)

def leaves(ref):
    result = {}
    for entry in git('ls-tree', '-rz', ref).split(b'\0'):
        if not entry:
            continue
        meta, name = entry.split(b'\t', 1)
        mode, kind, ident = meta.decode().split()
        assert kind == 'blob' and mode in ('100644', '100755')
        result[name.decode()] = {'mode': mode, 'gitBlob': ident}
    return result

def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), ROOT / 'tools' / name)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value

assert git('rev-parse', 'HEAD').decode().strip() == HEAD
assert not git('status', '--porcelain', '--untracked-files=no')
assert not DEST.exists()
base = leaves(BASE)
previous = leaves(PREVIOUS)
current = leaves(HEAD)
assert set(previous) <= set(current) and set(base) <= set(current)
authors = [
    ('6d3efa8548899dfe5b95767ff17ace7a3fd3fd8a', 6, 60),
    ('267a38738ebc74df480c5495b8a43f70407fbbc0', 3, 29),
]
author_paths = {}
code = set()
for ref, expected_code, expected_docs in authors:
    paths = [p.decode() for p in git('diff', '--name-only', '-z', BASE, ref).split(b'\0') if p]
    code_paths = [p for p in paths if not p.startswith('docs/')]
    assert len(code_paths) == expected_code and len(paths) - len(code_paths) == expected_docs
    authored = leaves(ref)
    for name in paths:
        assert name not in author_paths
        assert current[name] == authored[name], (name, 'integrated Git leaf differs from author')
        assert blob((ROOT / name).read_bytes()) == authored[name]['gitBlob']
        author_paths[name] = ref
    code.update(code_paths)
assert len(author_paths) == 98 and len(code) == 9
assert {p for p in current if previous.get(p) != current[p]} == set(author_paths)
vm = 'tools/test_mouse665_windows_native_contracts.py'
assert current[vm] == previous[vm]
assert git('show', 'b702ac38267be3aebdd7e89dfb535d084c921b6a:' + vm) == (ROOT / vm).read_bytes()
all_changed_code = {p for p in current if not p.startswith('docs/') and base.get(p) != current[p]}
assert all_changed_code == code | {vm}
common = load('mouse665-windows-common.py')
renderer = load('mouse665-windows-renderer-evidence.py')
source = common.source_paths(ROOT)
package = common.packaged_source_files(ROOT)
render_map = renderer.source_map(ROOT)
assert (len(source), len(package), len(render_map)) == (2202, 622, 309)
pathspec = ['desktop', 'tools', 'shared', 'services/mouse-identity',
            'infra/mouse-services/public-probe.py', 'infra/mouse-services/test_public_probe65.py',
            '.github/workflows/mouse-windows-ui65.yml',
            'docs/desktop/evidence/mouse665-source15-owner-header/mouse665-fullscreen.json']
base_source = sorted(p.decode() for p in git('ls-tree', '-r', '--name-only', '-z', BASE, '--', *pathspec).split(b'\0') if p)
assert source == base_source
assert all(base[p] == current[p] for p in ('tools/mouse665-windows-common.py', 'desktop/mouse665-windows-build.cjs'))
assert set(package) <= set(source)
changed_package = [p for p in package if base[p] != current[p]]
assert changed_package == ['desktop/mouse-665-windows-gesture-smoke.cjs']
source_map = {}
for name in source:
    file = ROOT / name
    assert file.is_file() and not file.is_symlink()
    data = file.read_bytes()
    entry = fact(data)
    assert entry['gitBlob'] == current[name]['gitBlob'], name
    source_map[name] = {**entry, 'mode': current[name]['mode'], 'packaged': name in package,
                        'changedSince73': name in all_changed_code}
assert not git('status', '--porcelain', '--untracked-files=no')
peer_files = [
    ('/mouse65-artifacts/windows65-four-direction-independent-review/receipt.json', 'four-direction/receipt.json', '84dc8f4f127f12273b2e07ae1c23a077cf12cba8e4981bc53317148ec439f6a7'),
    ('/mouse65-artifacts/windows65-four-direction-independent-review/review.py', 'four-direction/review.py', 'f31bb659482fe68aad1e4b097fd3fddf73038332699608fcbe2a99c0f02d9248'),
    ('/mouse65-artifacts/windows65-four-direction-independent-review/original-evidence-map.json', 'four-direction/original-evidence-map.json', '99ed0901d8c6260156c528b68111b08a59b0dddd2f2134f1828195cbf8d01e03'),
    ('/mouse65-artifacts/windows65-coverage-independent-review/receipt-267a.json', 'drawer-bridge/receipt-267a.json', '98aed6d16aff41efdbb1ebfb6e08c6877b1d23078defaf0c79adc4d7c4ba5f2a'),
    ('/mouse65-artifacts/windows65-coverage-independent-review/review-267a.py', 'drawer-bridge/review-267a.py', '15f8e5acd612a7763dbb941fa1f9316b3ab4cccbb22188acbb30b97e711d5472'),
    ('/mouse65-artifacts/windows65-coverage-independent-review/artifact-map-267a.json', 'drawer-bridge/artifact-map-267a.json', '6afa0a1e70e5272b26a9d1002c2e1e04781ca2e51e22b4882d75515fd610a6a2'),
    ('/mouse65-artifacts/windows65-coverage-independent-review/baseline-foundation-review.json', 'drawer-bridge/baseline-foundation-review.json', 'c490894fc884cc3852725ce9e0866f3633fe2caf2e79d4cf2470b88b2c2ea3da'),
]
peer_map = []
for original, name, expected_sha in peer_files:
    data = Path(original).read_bytes()
    assert sha(data) == expected_sha, name
    target = DEST / 'peer' / name
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open('xb') as stream:
        stream.write(data)
    assert target.read_bytes() == data
    peer_map.append({'path': target.relative_to(DEST).as_posix(), 'original': original, **fact(data)})
closure = write_json(DEST / 'source-closure.json', {
    'schema': 1, 'headBeforeDocs': HEAD, 'treeBeforeDocs': git('rev-parse', 'HEAD^{tree}').decode().strip(),
    'base': BASE, 'sourceCount': len(source), 'packagedCount': len(package), 'rendererCount': len(render_map),
    'sourceNamesUnchanged': True, 'packageNamesUnchanged': True,
    'changedCodeSince73': sorted(all_changed_code), 'changedPackageSince73': changed_package,
    'allOtherSourceGitLeavesAndWorkingBytesExact': True, 'source': source_map, 'renderer': render_map,
})
receipt = {
    'schema': 1, 'preparedAtUTC': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'reviewer': '/root', 'decision': 'COMPOSITION_FROZEN_COMPLETE_PREFLIGHT_PENDING',
    'source': HEAD, 'tree': git('rev-parse', 'HEAD^{tree}').decode().strip(), 'previous': PREVIOUS, 'base': BASE,
    'authors': [{'commit': r, 'codePaths': c, 'docsPaths': d} for r, c, d in authors],
    'all98AuthoredPathsAndModesExact': True, 'allOtherPreviousLeavesExact': True,
    'vmFixtureExactB702': True, 'originalFailedPreflightsRetained': True,
    'sourceClosure': closure, 'independentPeerFiles': peer_map,
    'completePreflight': 'PENDING fresh combined run; no test suites executed by this composition script',
    'actualWindows': 'PENDING', 'acceptedMacParent': 'PENDING Source20 acceptance/publication',
    'publisherReadiness': 'NOT_READY',
    'untrackedDependencyLink': os.readlink(ROOT / 'desktop/node_modules'),
}
script = Path(__file__).read_bytes()
with (DEST / 'freeze-integration.py').open('xb') as stream:
    stream.write(script)
receipt['script'] = fact(script)
result = write_json(DEST / 'receipt.json', receipt)
subprocess.run(['git', 'add', '--', str(DEST.relative_to(ROOT))], cwd=ROOT, check=True)
staged = [p.decode() for p in git('diff', '--cached', '--name-only', '-z').split(b'\0') if p]
assert len(staged) == 10 and all(p.startswith(str(DEST.relative_to(ROOT)) + '/') for p in staged)
subprocess.run(['git', 'commit', '-m', 'docs(windows65): freeze combined reviewed source and independent peers'], cwd=ROOT, check=True)
assert not git('status', '--porcelain', '--untracked-files=no')
print(json.dumps({'head': git('rev-parse', 'HEAD').decode().strip(), 'tree': git('rev-parse', 'HEAD^{tree}').decode().strip(),
                  'source': len(source), 'package': len(package), 'renderer': len(render_map), 'docs': len(staged),
                  'receipt': result, 'sourceClosure': closure}, indent=2))
