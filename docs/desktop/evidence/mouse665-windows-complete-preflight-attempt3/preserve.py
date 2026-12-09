#!/usr/bin/env python3
import datetime
import hashlib
import json
from pathlib import Path
import subprocess

ROOT = Path('/mouse65-artifacts/windows65-final')
HEAD = '9b9c1087a3c90a0a7d6b7bc534664ff3ac3729da'
TREE = '95102b156d222ad5f110e683ef644b64ad6e8eb8'
RAW = Path('/mouse65-artifacts/windows65-final-preflight-attempt3')
PEER = Path('/mouse65-artifacts/windows65-final-preflight-attempt3-peer')
COMPOSITION = Path('/mouse65-artifacts/windows65-final-integration-peer')
DEST = ROOT / 'docs/desktop/evidence/mouse665-windows-complete-preflight-attempt3'

def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def fact(data):
    return {'bytes': len(data), 'sha256': digest(data)}

def read_json(path):
    return json.loads(path.read_text())

assert git('rev-parse', 'HEAD').decode().strip() == HEAD
assert git('rev-parse', 'HEAD^{tree}').decode().strip() == TREE
assert not git('status', '--porcelain', '--untracked-files=all')
assert not DEST.exists()
manifest_data = (RAW / 'file-manifest.json').read_bytes()
assert digest(manifest_data) == 'd13954c2b263126a01424e92b68b95b24e7accc8db9ebea0646f0ca8b3aa257f'
manifest = json.loads(manifest_data)
assert (manifest['memberCount'], manifest['totalBytes']) == (26, 1082767)
summary = read_json(RAW / 'summary.json')
assert summary['status'] == 'PASS' and summary['source'] == HEAD and summary['tree'] == TREE
assert summary['completedCommands'] == summary['mandatoryCommands'] == 6
assert summary['exitCode'] == summary['runnerExitCode'] == 0 and summary['exception'] is None
before = read_json(RAW / 'before.json')
after = read_json(RAW / 'after.json')
assert before['sourceFiles'] == after['sourceFiles'] == after['sourceFilesAfter']
assert len(before['sourceFiles']) == 2202
assert after['headAfter'] == HEAD and after['treeAfter'] == TREE
for name, expected in before['sourceFiles'].items():
    assert digest((ROOT / name).read_bytes()) == expected, name
peer_bytes = (PEER / 'receipt.json').read_bytes()
composition_bytes = (COMPOSITION / 'receipt.json').read_bytes()
assert digest(peer_bytes) == '66f8754166f2b86298ade4209ae8d6acad323be9f845c0d15e60c92ff2aa76ff'
assert digest(composition_bytes) == 'bafa51e5b95a3e1ef50f4408f4cba7caa90ca06aee6bacaa2baf87044aad5243'
peer, composition = json.loads(peer_bytes), json.loads(composition_bytes)
assert peer['decision'] == 'APPROVE_PORTABLE_PREFLIGHT_WITH_RECORDED_PLATFORM_SKIPS'
assert peer['source'] == composition['commit'] == HEAD
assert peer['tree'] == composition['tree'] == TREE
assert composition['decision'] == 'SCOPED_COMPOSITION_APPROVE'
assert peer['outcomes']['reportedExecutionTotal'] == 1434 and peer['outcomes']['passedExecutionTotal'] == 1431
assert peer['outcomes']['nodeSkipped'] == 3 and peer['outcomes']['failed'] == 0
for name, expected in [('independent-counts.json', peer['outcomes']['details']),
                       ('original-artifact-map.json', peer['originalArtifacts']['map']),
                       ('review.py', peer['reviewScript'])]:
    assert fact((PEER / name).read_bytes()) == expected
for name, expected in [('composition-map.json', composition['originalEvidence']['map']),
                       ('review.py', composition['reviewScript'])]:
    value = fact((COMPOSITION / name).read_bytes())
    assert all(value[k] == expected[k] for k in value)
assert set(f.name for f in PEER.iterdir()) == {'receipt.json', 'independent-counts.json', 'original-artifact-map.json', 'review.py'}
assert set(f.name for f in COMPOSITION.iterdir()) == {'receipt.json', 'composition-map.json', 'review.py'}
originals = []
def copy(source, relative, expected=None):
    assert source.is_file() and not source.is_symlink()
    data = source.read_bytes()
    if expected is not None:
        assert fact(data) == expected
    target = DEST / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open('xb') as stream:
        stream.write(data)
    assert target.read_bytes() == data
    originals.append({'path': relative, 'original': str(source), **fact(data)})

for row in manifest['members']:
    name = row['path']
    assert name and not name.startswith('/') and '..' not in Path(name).parts
    copy(RAW / name, 'original/' + name, {'bytes': row['bytes'], 'sha256': row['sha256']})
copy(RAW / 'file-manifest.json', 'original/file-manifest.json')
for folder, label in [(PEER, 'preflight-peer'), (COMPOSITION, 'composition-peer')]:
    for source in sorted(folder.iterdir()):
        copy(source, label + '/' + source.name)
assert len(originals) == 34
receipt = {
    'schema': 1, 'preservedAtUTC': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'sourceUnderTest': HEAD, 'sourceTreeUnderTest': TREE,
    'scope': 'One complete local Linux execution of six exact Windows workflow commands plus independent original-only reviews',
    'decision': 'PORTABLE_PREFLIGHT_PASS_WITH_THREE_RECORDED_PLATFORM_SKIPS',
    'sourceNamesAndAll2202BytesStillExact': True,
    'originalFiles': len(originals), 'originalBytes': sum(r['bytes'] for r in originals),
    'originalRunFiles': 27, 'independentReviewFiles': 7,
    'node': {'executions': 1023, 'passed': 1020, 'skipped': 3, 'failed': 0},
    'python': {'methodExecutions': 411, 'distinctReportedMethodIDs': 411, 'passed': 411, 'skipped': 0, 'failed': 0},
    'reportedExecutions': 1434, 'passedExecutions': 1431,
    'globalUniqueTestCount': None, 'elapsedSeconds': 134.791,
    'allOriginalSizesSHA256AndCopiedBytesVerified': True,
    'noProjectTestRerunsDuringPreservation': True,
    'earlierFailedAttemptsPreserved': True, 'actualWindowsAccepted': False,
    'acceptedMacAncestor': 'PENDING Source20 acceptance and Mac publication',
    'publisherReadiness': 'NOT_READY', 'files': originals,
}
data = (json.dumps(receipt, ensure_ascii=False, indent=2) + '\n').encode()
with (DEST / 'preservation.json').open('xb') as stream:
    stream.write(data)
script = Path(__file__).read_bytes()
with (DEST / 'preserve.py').open('xb') as stream:
    stream.write(script)
readme = '''# Windows65 complete portable attempt3

The exact six mandatory Windows workflow commands passed once on frozen
9b9c1087a3c90a0a7d6b7bc534664ff3ac3729da. Original output, full before/after
source maps, independent counts and both independent reviews are preserved
byte-for-byte. All counts and limitations are in preservation.json and the
unchanged original receipts.

This is Linux portable evidence: 1431 successful executions and three original
Windows-only skips. Installed Windows, final source ancestry and publication
remain separate pending gates. Previous failed attempts remain unchanged.
No tests were rerun to prepare this documentation-only checkpoint.
'''
with (DEST / 'README.md').open('x') as stream:
    stream.write(readme)
subprocess.run(['git', 'add', '--', str(DEST.relative_to(ROOT))], cwd=ROOT, check=True)
staged = [p.decode() for p in git('diff', '--cached', '--name-only', '-z').split(b'\0') if p]
assert len(staged) == 37 and all(p.startswith(str(DEST.relative_to(ROOT)) + '/') for p in staged)
subprocess.run(['git', 'commit', '-m', 'docs(windows65): preserve complete successful portable attempt and independent reviews'], cwd=ROOT, check=True)
assert not git('status', '--porcelain', '--untracked-files=all')
assert all(digest((ROOT / name).read_bytes()) == expected for name, expected in before['sourceFiles'].items())
print(json.dumps({'head': git('rev-parse', 'HEAD').decode().strip(), 'tree': git('rev-parse', 'HEAD^{tree}').decode().strip(),
                  'docs': len(staged), 'originalFiles': len(originals), 'originalBytes': receipt['originalBytes'],
                  'preservation': fact(data), 'clean': True}, indent=2))
