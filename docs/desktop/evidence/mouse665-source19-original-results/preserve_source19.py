#!/usr/bin/env python3
"""Preserve a declared byte-exact Source19 evidence selection. No test execution."""
import gzip
import hashlib
import io
import json
import shutil
import subprocess
import sys
import zlib
from pathlib import Path

sys.dont_write_bytecode = True
SOURCE = '4d664d3677bb49662e9d2eeecb906164f7aa5b69'
RUN = 48077834775
ROOT = Path('/mouse65-artifacts/source19')
TREE = Path('/mouse65-artifacts/source19-evidence-preserve')
OUT = TREE / 'docs/desktop/evidence/mouse665-source19-original-results'
GROUPS = ('full-native', 'early-notebook', 'early-owner', 'renderer')

def digest(path):
    value = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            value.update(chunk)
    return value.hexdigest()

def identity(data):
    return {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}

def read_json(path):
    return json.loads(path.read_bytes())

def git(*args):
    return subprocess.check_output(['git', *args], cwd=TREE)

assert git('rev-parse', 'HEAD').decode().strip() == SOURCE
assert git('status', '--porcelain') == b''
assert not OUT.exists()
OUT.mkdir(parents=True)
selected = {}

def retain(path, relative, *, member=None, compressed=False, category):
    assert path.is_file() and not path.is_symlink()
    data = path.read_bytes()
    original = identity(data)
    if member is not None:
        assert original['bytes'] == member.get('size', member.get('bytes'))
        assert original['sha256'] == member['sha256']
        assert zlib.crc32(data) & 0xffffffff == member['crc32']
    if compressed:
        buffer = io.BytesIO()
        with gzip.GzipFile(filename='', mode='wb', compresslevel=9, mtime=0, fileobj=buffer) as stream:
            stream.write(data)
        stored = buffer.getvalue()
        assert stored[:4] == b'\x1f\x8b\x08\x00' and stored[4:8] == b'\0\0\0\0' and stored[9] == 255
        assert gzip.decompress(stored) == data
        repeated = io.BytesIO()
        with gzip.GzipFile(filename='', mode='wb', compresslevel=9, mtime=0, fileobj=repeated) as stream:
            stream.write(data)
        assert repeated.getvalue() == stored
        relative += '.gz'
    else:
        stored = data
    assert relative not in selected
    destination = OUT / relative
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(stored)
    assert destination.read_bytes() == stored and path.read_bytes() == data
    selected[relative] = {'sourcePath': str(path), 'category': category,
                          'encoding': 'gzip-level9-mtime0-no-filename' if compressed else 'original',
                          'original': original, 'stored': identity(stored),
                          'memberCRC32': member.get('crc32') if member else None,
                          'roundTripByteExact': True}

archives = {}
members = {}
for group in GROUPS:
    directory = ROOT / group
    artifact = read_json(directory / 'artifact.json')
    verification = read_json(directory / 'verification.json')
    rows = read_json(directory / 'members.json')
    entries = {row['path']: row for row in rows}
    assert len(entries) == len(rows)
    assert artifact['workflow_run']['head_sha'] == SOURCE and artifact['workflow_run']['id'] == RUN
    archive = directory / 'artifact.zip'
    actual_hash = digest(archive)
    assert archive.stat().st_size == artifact['size_in_bytes']
    assert 'sha256:' + actual_hash == artifact['digest']
    assert verification['source'] == SOURCE and verification['run'] == RUN
    assert verification.get('archiveSha256', verification.get('archiveSHA256')) == actual_hash
    assert verification.get('zipCrcPassed', verification.get('zipCRCVerified')) is True
    assert verification.get('regularMembers', verification.get('regularFiles')) == len(rows)
    assert verification['expandedBytes'] == sum(row.get('size', row.get('bytes')) for row in rows)
    members[group] = entries
    archives[group] = {'artifactId': artifact['id'], 'artifactName': artifact['name'],
                       'downloadURL': artifact['archive_download_url'], 'localArchive': str(archive),
                       'archive': {'bytes': archive.stat().st_size, 'sha256': actual_hash},
                       'regularMembers': len(rows), 'expandedBytes': verification['expandedBytes'],
                       'wholeArchiveRehashedHere': True, 'fullCRCAndExtractionVerifiedInRetainedOriginal': True,
                       'fullCRCNotRerunHere': True}
    for filename in ('artifact.json', 'members.json', 'verification.json'):
        retain(directory / filename, 'metadata/' + group + '/' + filename, category='original archive metadata')

# The early archives and the corresponding full-native prefixes are identical.
prefixes = {}
for group, prefix in [('early-notebook', 'mouse65-notebook/'), ('early-owner', 'mouse65-owner/')]:
    expected = {name[len(prefix):]: row for name, row in members['full-native'].items() if name.startswith(prefix)}
    assert set(expected) == set(members[group])
    for name, early in members[group].items():
        full = expected[name]
        assert all(early[key] == full[key] for key in ('size', 'sha256', 'crc32'))
        first, second = ROOT / group / 'files' / name, ROOT / 'full-native/files' / (prefix + name)
        assert digest(first) == digest(second) == early['sha256']
        assert first.stat().st_size == second.stat().st_size == early['size']
    prefixes[group] = {'fullPrefix': prefix, 'members': len(expected), 'metadataAndExtractedHashesExact': True}

def select_native(name):
    if name.startswith('mouse65-owner/'):
        return 'entire owner failure family'
    if name.startswith('upgrades/account64/'):
        return 'entire signed account64/keychain/admission failure family'
    if name.startswith('upgrades/mac64/'):
        return 'entire successful ordinary64/update20 evidence family'
    if name.startswith('mouse65-notebook/'):
        filename = Path(name).name
        if Path(name).suffix in ('.json', '.log', '.txt'):
            return 'all Notebook JSON/log/text originals'
        if filename in ('notebook-write-failure-display.png', 'notebook-write-failure-window.png', 'notebook-write-failure.png'):
            return 'three original Notebook failure PNGs'
    if name in ('mouse65-native/summary.json', 'mouse65-native/installed-write.log',
                'mouse65-native/installed-read.log', 'mouse65-audit.json'):
        return 'native UI12 success summary/log context only'
    return None

native_selected = []
for name, row in members['full-native'].items():
    category = select_native(name)
    if category is not None:
        native_selected.append(name)
        retain(ROOT / 'full-native/files' / name, 'native/' + name, member=row,
               compressed=Path(name).suffix == '.json' and row['size'] > 131072, category=category)

renderer_selected = []
for name, row in members['renderer'].items():
    if Path(name).suffix in ('.json', '.log') or name == 'chromium-apparmor.profile':
        renderer_selected.append(name)
        retain(ROOT / 'renderer/files' / name, 'renderer/' + name, member=row,
               compressed=Path(name).suffix == '.json' and row['bytes'] > 131072,
               category='all renderer JSON/log originals and actual Chromium profile; images excluded')
for filename in ('independent-reader.json', 'independent-reader.log', 'independent-acceptance.json'):
    retain(ROOT / 'renderer' / filename, 'metadata/renderer/' + filename, category='original independent renderer replay')

api = ROOT / 'final-api'
assert {path.name for path in api.iterdir() if path.is_file()} == {'run.json', 'jobs.json', 'artifacts.json', 'native-job.log'}
for path in sorted(api.iterdir()):
    retain(path, 'final-api/' + path.name, category='original final API or complete native job log')
assert digest(api / 'native-job.log') == '4be1022f7b4c83a0367d993af207456377d5d8982f4c6a50e7b5dc46a9c2b6a3'
assert (api / 'native-job.log').stat().st_size == 321886

run, jobs, api_artifacts = (read_json(api / name) for name in ('run.json', 'jobs.json', 'artifacts.json'))
assert run['id'] == RUN and run['run_attempt'] == 1 and run['head_sha'] == SOURCE
assert run['status'] == 'completed' and run['conclusion'] == 'failure'
job_rows = jobs['jobs']; assert len(job_rows) == 3
native_job = next(row for row in job_rows if row['id'] == 147525559077)
assert native_job['conclusion'] == 'failure'
assert sorted(step['number'] for step in native_job['steps'] if step['conclusion'] == 'failure') == [14, 18, 21]
assert {row['id']: row['conclusion'] for row in job_rows} == {147517458706: 'success', 147517458999: 'success', 147525559077: 'failure'}
api_ids = {row['id']: row for row in api_artifacts['artifacts']}
for item in archives.values():
    assert api_ids[item['artifactId']]['digest'] == 'sha256:' + item['archive']['sha256']

independent = read_json(ROOT / 'renderer/independent-reader.json')
original_acceptance = (ROOT / 'renderer/files/renderer-acceptance.json').read_bytes()
assert (ROOT / 'renderer/independent-acceptance.json').read_bytes() == original_acceptance
assert identity(original_acceptance) == {'bytes': independent['originalAcceptanceBytes'], 'sha256': independent['originalAcceptanceSHA256']}
assert independent['source'] == SOURCE and independent['run'] == RUN and independent['attempt'] == 1
assert independent['exitCode'] == 0 and independent['passed'] is True
native_root = ROOT / 'full-native/files'
notebook = read_json(native_root / 'mouse65-notebook/notebook-write.json')
owner = read_json(native_root / 'mouse65-owner/mouse665-fullscreen.json')
account = read_json(native_root / 'upgrades/account64/account-upgrade65.json')
admission = read_json(native_root / 'upgrades/account64/account-upgrade-keychain-admit.json')
upgrade = read_json(native_root / 'upgrades/mac64/upgrade-acceptance.json')
assert notebook['passed'] is False and owner['passed'] is False
assert upgrade['passed'] is True and admission['status'] == 'authenticated'

scope = {
    'full-native': {'selected': native_selected, 'omitted': sorted(set(members['full-native']) - set(native_selected))},
    'renderer': {'selected': renderer_selected, 'omitted': sorted(set(members['renderer']) - set(renderer_selected))},
    'earlyArchives': 'Metadata and exact prefix equality retained; selected members stored once from full-native',
    'originalZIPs': 'Not copied into Git; full original local ZIP paths, artifact IDs, hashes and complete member manifests are retained'
}
facts = {
    'schema': 1, 'source': SOURCE, 'run': RUN, 'attempt': 1, 'wholeRun': 'failure',
    'jobs': [{'id': row['id'], 'name': row['name'], 'status': row['status'], 'conclusion': row['conclusion']} for row in job_rows],
    'nativeSteps': [{'number': row['number'], 'name': row['name'], 'conclusion': row['conclusion']} for row in native_job['steps']],
    'actualFailures': {
        'notebook14': {'passed': False, 'message': notebook['failure']['message'], 'original': 'native/mouse65-notebook/notebook-write.json.gz'},
        'owner18': {'passed': False, 'message': owner['error']['message'], 'original': 'native/mouse65-owner/mouse665-fullscreen.json.gz'},
        'signedAccount21': {'message': account['failure']['message'], 'original': 'native/upgrades/account64/account-upgrade65.json',
                            'priorClosedAdmissionStatus': admission['status']}
    },
    'ordinaryUpgrade20': {'originalAcceptancePassed': True, 'original': 'native/upgrades/mac64/upgrade-acceptance.json'},
    'renderer': {'originalAcceptanceAndIndependentReplayByteIdentical': True, 'exitCode': 0,
                  'acceptance': identity(original_acceptance), 'actualInstalledScope': False, 'replayedHere': False},
    'public': {'originalAPIJobConclusion': 'success', 'publicProbeReplayedHere': False},
    'limits': ['Original component successes do not turn the failed native job or whole run into success',
               'No independent installed/native/PNG acceptance was rerun by this documentary checkpoint',
               'Exact differing endpoint predicate is not established by the generic account failure message',
               'No production data, original bytes, gates, source refs, CI or publisher changed']
}
for name, value in [('archive-identities.json', archives), ('early-prefix-equality.json', prefixes),
                    ('selection.json', scope), ('observed-results.json', facts)]:
    (OUT / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')

for name, row in selected.items():
    data = (OUT / name).read_bytes()
    assert identity(data) == row['stored']
    original = gzip.decompress(data) if row['encoding'].startswith('gzip-') else data
    assert identity(original) == row['original']
    assert original == Path(row['sourcePath']).read_bytes()
manifest = {'schema': 1, 'source': SOURCE, 'run': RUN, 'attempt': 1,
            'scope': 'Declared documentary selection; not a complete native or renderer archive',
            'files': selected, 'fileCount': len(selected),
            'originalBytes': sum(row['original']['bytes'] for row in selected.values()),
            'storedBytes': sum(row['stored']['bytes'] for row in selected.values()),
            'gzipFiles': sum(row['encoding'].startswith('gzip-') for row in selected.values()),
            'deterministicGzipSecondEncodingExact': True, 'everyDecompressedByteMatchesOriginal': True,
            'archiveRehashes': len(archives), 'fullArchiveCRCReruns': 0,
            'suiteRuns': 0, 'readerReruns': 0, 'downloads': 0,
            'nativeActions': False, 'activation': False}
(OUT / 'original-selection-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
shutil.copyfile(Path(__file__), OUT / 'preserve_source19.py')
assert git('diff', '--name-only', SOURCE, '--', 'desktop', 'tools', 'shared', 'services', '.github') == b''
print(json.dumps({'output': str(OUT), 'selectedFiles': len(selected), 'originalBytes': manifest['originalBytes'],
                  'storedBytes': manifest['storedBytes'], 'gzipFiles': manifest['gzipFiles'],
                  'nativeSelectedMembers': len(native_selected), 'rendererSelectedMembers': len(renderer_selected),
                  'actualFailures': facts['actualFailures'], 'wholeRun': 'failure'}, ensure_ascii=False, indent=2))
