import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess

ROOT = Path('/mouse65-artifacts/source20-prep')
WORK = Path('/mouse65-artifacts/source20-pipe-bits')
DEST = ROOT / 'docs/desktop/evidence/mouse665-source20-pipe-inode'
BASE = '4d664d3677bb49662e9d2eeecb906164f7aa5b69'
PATHS = ['tools/mouse665-keychain-consent.cjs', 'tools/mouse665-keychain-consent.test.cjs']

def sha(data):
    return hashlib.sha256(data).hexdigest()

def save(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')

def original(name):
    return subprocess.check_output(['git', 'show', BASE + ':' + name], cwd=ROOT)

assert not DEST.exists()
assert sorted(subprocess.check_output(['git', 'diff', '--name-only'], cwd=ROOT, text=True).splitlines()) == PATHS
old, new = original(PATHS[0]), (ROOT / PATHS[0]).read_bytes()
start = b'function verifyEndpoint('
end = b'\nfunction consumeMaterial('
assert old.split(start, 1)[0] == new.split(start, 1)[0]
assert old.split(end, 1)[1] == new.split(end, 1)[1]
assert (ROOT / PATHS[1]).read_bytes().startswith(original(PATHS[1]))
spec = importlib.util.spec_from_file_location('mouse665_source20_native', ROOT / 'tools/mouse665-macos-native.py')
native = importlib.util.module_from_spec(spec)
spec.loader.exec_module(native)
names = native.OWNED_FILES
packaged = native.packaged_source_files()
assert len(names) == 509 and len(packaged) == 226
assert set(PATHS) <= set(names) and not (set(PATHS) & set(packaged))
source_rows = []
for name in names:
    before, after = original(name), (ROOT / name).read_bytes()
    if name not in PATHS:
        assert before == after, name
    source_rows.append({'path': name, 'beforeSHA256': sha(before), 'afterSHA256': sha(after), 'packaged': name in packaged})
DEST.mkdir(parents=True)
shutil.copytree(WORK / 'primary', DEST / 'primary')
for name in ['original-with-new-regressions.log', 'original-regressions.json', 'fixed-regressions.log', 'fixed-regressions.json', 'portable-node-stat-representation.cjs', 'portable-node-stat-representation.json']:
    shutil.copyfile(WORK / name, DEST / name)
native_root = Path('/mouse65-artifacts/source19/full-native/files/upgrades/account64')
for name in ['account-upgrade65.json', 'account-upgrade65.log', 'account-upgrade-keychain.json', 'account-upgrade-keychain-admit.json']:
    shutil.copyfile(native_root / name, DEST / ('original-' + name))
save(DEST / 'source-closure.json', source_rows)
report = json.loads((native_root / 'account-upgrade65.json').read_text())
keychain = json.loads((native_root / 'account-upgrade-keychain.json').read_text())
assert report['failure']['message'] == 'Inherited private endpoint identity changed'
assert keychain['consentClosedAdmission']['status'] == 'authenticated'
assert keychain['consentPipeBinding']['endpoints']['materialRead']['inode'] == '12812794108142975752'
log = Path('/mouse65-artifacts/source19/final-api/native-job.log').read_bytes()
assert b'node: v22.23.5' in log
receipt = {'schema': 1, 'base': BASE, 'run': 48077834775, 'attempt': 1,
    'scope': 'bounded test-only uint64 inode representation correction; actual Mac signed migration remains pending',
    'changedCodePaths': PATHS, 'onlyVerifyEndpointChanged': True, 'allOldTestBytesPreserved': True,
    'sourceCount': len(names), 'packagedCount': len(packaged), 'otherSourceBytesUnchanged': True,
    'packagedBytesUnchanged': True, 'originalNative': {'reportFailure': report['failure'],
        'closedAdmission': 'authenticated', 'installed65Launched': False,
        'actualNodeVersion': '22.23.5', 'rawNodeFstatInodeRecorded': False,
        'jobLog': {'bytes': len(log), 'sha256': sha(log)},
        'parentPipeBinding': keychain['consentPipeBinding'], 'cleanupSucceeded': keychain['cleanupSucceeded']},
    'primaryNode': {'repository': 'nodejs/node', 'tag': 'v22.23.5',
        'tagObject': '7f419acfafbd284978a13f7d65487ed3f98f523f',
        'commit': '60553651579ec33ca1aef9e1eedab2c3855f1f7e',
        'chain': ['deps/uv/include/uv.h: uint64_t st_ino', 'src/node_file-inl.h: static_cast<NativeT>(st_ino)', 'src/node_file.h + src/aliased_buffer.h: int64_t BigInt64Array', 'lib/internal/fs/utils.js: signed element forwarded to BigIntStats.ino'],
        'allSevenDownloadedGitBlobsVerified': True},
    'portable': {'original': {'tests': 13, 'passed': 11, 'failed': 2, 'exitCode': 1},
        'fixed': {'tests': 13, 'passed': 13, 'failed': 0, 'exitCode': 0},
        'zeroSkipsOrTodo': True, 'nativeExecuted': False},
    'identityPolicy': {'signedMin': str(-(1 << 63)), 'unsignedMax': str((1 << 64) - 1),
        'normalizedBits': 64, 'exactExpectedUnsignedComparison': True,
        'rejectNonBigIntAndOutOfRange': True, 'allOtherEndpointAndScopeGuardsRetained': True,
        'failureDiagnosticFields': ['endpoint', 'fifo', 'uid', 'device', 'inode', 'linkCount'],
        'noMaterialReadBeforeVerification': True}}
save(DEST / 'receipt.json', receipt)
rows = []
for path in sorted(DEST.rglob('*')):
    if path.is_file():
        data = path.read_bytes()
        rows.append({'path': path.relative_to(DEST).as_posix(), 'size': len(data), 'sha256': sha(data)})
save(DEST / 'manifest.json', rows)
print(json.dumps({'preservedFiles': len(rows), 'preservedBytes': sum(row['size'] for row in rows), 'receiptBytes': (DEST / 'receipt.json').stat().st_size, 'receiptSHA256': sha((DEST / 'receipt.json').read_bytes()), 'sourceCount': len(names), 'packagedCount': len(packaged)}))
