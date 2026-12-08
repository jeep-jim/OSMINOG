#!/usr/bin/env python3
"""Static local-file/Git closure only; no product readers or tests are executed."""
from pathlib import Path
from datetime import datetime, timezone
import ast
import fnmatch
import hashlib
import json
import subprocess

OUT = Path(__file__).resolve().parent
ROOT = Path('/workspace/scratch/45f4a6378df3')
REPO = ROOT / 'mouse65-windows-tone-upgrade'
BASE = '2006c714a4a7ece9d34cc61db8a34a2850fbfe97'
CODE = '183f27340d763a5cf7f05f38fa2fee970609d036'
COMBINED = 'b360f4ec74012c562073057ec0e8082f0173576d'
REMOTE = '6462f812c29a5ec2dcebe3a6ee95e5c4828ccf76'
E = '080938dd32ea0d3b3147b8bfbd2175e73b296844'
DEPS = ROOT / 'mouse65-review-stage-t4/dependencies'
TCODE = ROOT / 'mouse65-review-stage-t4/candidate'

def git(*args):
    return subprocess.check_output(['git', '--no-optional-locks', *args], cwd=REPO)

def pin(b):
    return {'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest(),
            'blob': hashlib.sha1(b'blob ' + str(len(b)).encode() + b'\0' + b).hexdigest()}

def encoded(x):
    return (json.dumps(x, ensure_ascii=False, indent=2) + '\n').encode('utf-8')

def save(name, value, raw=False):
    p = OUT / name
    if p.exists():
        raise RuntimeError('Refuse overwrite ' + str(p))
    b = value if raw else encoded(value)
    p.write_bytes(b)
    return {'path': str(p), **pin(b)}

inputs, cache, excerpts = [], {}, []

def read_source(commit, path):
    key = commit + ':' + path
    if key not in cache:
        b = git('show', key)
        cache[key] = b
        inputs.append({'kind': 'immutable-source', 'commit': commit, 'path': path, **pin(b)})
    return cache[key]

def read_file(path, role):
    path = Path(path)
    b = path.read_bytes()
    inputs.append({'kind': 'existing-local', 'role': role, 'path': str(path), **pin(b)})
    return b

def source_excerpt(commit, path, first, last):
    b = read_source(commit, path)
    excerpts.append({'commit': commit, 'path': path, 'firstLine': first, 'lastLine': last,
                     'source': pin(b), 'text': ''.join(b.decode().splitlines(keepends=True)[first-1:last])})

def local_excerpt(path, first, last):
    b = Path(path).read_bytes()
    excerpts.append({'path': str(path), 'firstLine': first, 'lastLine': last,
                     'source': pin(b), 'text': ''.join(b.decode().splitlines(keepends=True)[first-1:last])})

started = datetime.now(timezone.utc).isoformat()
migration_path = ROOT / 'mouse65-windows-tone-upgrade-remote/closure.json'
migration = json.loads(read_file(migration_path, 'previously-closed-full-remote-migration-readbacks'))
assert migration['commit'] == REMOTE and migration['localFinalCode'] == CODE
remote_files = {x['path']: x for x in migration['allFiles'] if x['role'] == 'reviewed-migration-code'}
paths = git('diff', '--name-only', BASE, CODE).decode().splitlines()
assert len(paths) == 10 and set(paths) == set(remote_files)
combined_paths = set(git('ls-tree', '-r', '--name-only', COMBINED).decode().splitlines())
adoption = []
for p in paths:
    b = read_source(CODE, p)
    row = remote_files[p]
    assert pin(b)['sha256'] == row['sha256'] and len(b) == row['size']
    assert pin(b)['blob'] == row['blob'] == row['remoteBlob'] and row['fullUtf8BytesCompared'] is True
    if p in combined_paths:
        before, actual = read_source(BASE, p), read_source(COMBINED, p)
        assert actual == before
        state = 'exact-preimage2006'
    else:
        state = 'absent'
    adoption.append({'path': p, 'combinedState': state, 'candidate': pin(b),
                     'remote6462FullReadbackMatched': True,
                     'coveredByToolsSourcePathSelectorAfterTrackedIntegration': p.startswith('tools/'),
                     'mandatoryPythonDiscovered': fnmatch.fnmatch(Path(p).name, 'test_mouse665_windows*.py') if Path(p).name.startswith('test_') else None})
assert sum(x['combinedState'] == 'exact-preimage2006' for x in adoption) == 6
assert sum(x['combinedState'] == 'absent' for x in adoption) == 4

authorities = {}
for stage in ('p4', 'r4', 'q4', 't4'):
    p = ROOT / f'mouse65-review-stage-{stage}/remote/closed-receipt.json'
    j = json.loads(read_file(p, 'previously-closed-' + stage + '-full-remote-readbacks'))
    assert j['allFullReadbacksAndRefVerified'] is True
    authorities[stage] = {k: j[k] for k in ('commit', 'tree', 'parent', 'readiness', 'sourceAccepted', 'publicationAccepted')}
epath = ROOT / 'mouse65-review-preservation-77/remote/closed-receipt.json'
e = json.loads(read_file(epath, 'previously-closed-E77-full-remote-readbacks'))
assert e['commit'] == E and e['parent'] == authorities['t4']['commit']
assert e['comparison']['modified'] == e['comparison']['deleted'] == 0
einv = json.loads(read_file(ROOT / 'mouse65-review-preservation-77/snapshot/candidate-tree-inventory.json', 'closed-E77-tree-inventory'))
assert einv['tree'] == e['tree'] and einv['entryCount'] == len(einv['entries']) == 5346
entries = {x['path']: x for x in einv['entries']}
authority_files = {}
prepared = [
    'tools/mouse665-windows-publish.py', 'tools/mouse665-windows-source-review.py',
    'tools/mouse665-windows-publication-review.py', 'verify-mouse665-windows-publisher-proofs.py',
    '.github/workflows/publish-mouse665-windows.yml',
    '.github/workflows/review-mouse665-windows-source.yml',
    '.github/workflows/review-mouse665-windows-publication.yml',
    'tools/mouse665-windows-pin.json', 'tools/mouse665-windows-source-review.json',
    'tools/mouse665-windows-publication-review.json', 'tools/mouse665-windows-macos-prerequisite.json',
]
for p in prepared + ['tools/mouse665-windows-final-audit.cjs', 'tools/mouse665-windows-final-report-contract.json']:
    root = TCODE if p in ['tools/mouse665-windows-final-audit.cjs', 'tools/mouse665-windows-final-report-contract.json'] else DEPS
    data = read_file(root / p, 'exact-prepared-authority-file')
    assert entries[p] == {'path': p, 'mode': '100644', 'type': 'blob', 'oid': pin(data)['blob']}
    authority_files[p] = {'localPath': str(root / p), 'E77Entry': entries[p], **pin(data)}
for p in ('tools/mouse665-windows-source-review.json', 'tools/mouse665-windows-publication-review.json'):
    spec = json.loads((DEPS / p).read_bytes())
    assert spec['source'] is None and spec['run'] is None and spec['attempt'] is None
assert json.loads((DEPS / 'tools/mouse665-windows-pin.json').read_bytes())['readiness'] == 'NOT_READY'

source_ranges = {
    'tools/mouse665-windows-common.py': [(36, 41), (175, 188), (198, 216)],
    'tools/mouse665-windows-native.py': [(194, 215), (225, 254), (269, 302), (329, 345)],
    'tools/mouse665-windows-verify.py': [(20, 75)],
    'tools/mouse665-windows-upgrade.py': [(161, 214)],
    'tools/mouse665-windows-update-button.py': [(18, 28), (114, 135)],
    'tools/mouse656-update-button.py': [(330, 351), (380, 405)],
    'tools/mouse656-upgrade-evidence.py': [(35, 86)],
    'tools/mouse665-windows-account-upgrade.py': [(97, 110), (161, 189), (223, 262)],
    '.github/workflows/mouse-windows-ui65.yml': [(57, 65), (173, 180), (229, 238)],
}
for p, ranges in source_ranges.items():
    for first, last in ranges:
        source_excerpt(COMBINED, p, first, last)
candidate_ranges = {
    'tools/mouse665-windows-profile-upgrade.cjs': [(1, 7), (218, 260)],
    'tools/mouse665-windows-account-upgrade.cjs': [(1, 9), (137, 151), (168, 178)],
    'tools/mouse665-windows-upgrade-evidence.py': [(11, 22), (157, 198)],
    'tools/mouse665-windows-account-upgrade-evidence.py': [(13, 38), (72, 83), (223, 280)],
    'tools/mouse665-windows-appearance-upgrade.cjs': [(1, 82)],
    'tools/mouse665-windows-appearance-upgrade-evidence.py': [(1, 81)],
}
for p, ranges in candidate_ranges.items():
    for first, last in ranges:
        source_excerpt(CODE, p, first, last)
for p, ranges in {
    'tools/mouse665-windows-publish.py': [(220, 239), (320, 348), (593, 655), (688, 701), (880, 914), (917, 940), (975, 987)],
    'tools/mouse665-windows-source-review.py': [(268, 345), (348, 361), (416, 423), (474, 485)],
    'tools/mouse665-windows-publication-review.py': [(236, 303), (402, 433), (513, 533)],
    'verify-mouse665-windows-publisher-proofs.py': [(150, 165), (181, 198)],
    '.github/workflows/publish-mouse665-windows.yml': [(60, 74), (97, 138)],
}.items():
    for first, last in ranges:
        local_excerpt(DEPS / p, first, last)
for first, last in ((157, 167), (245, 289), (334, 383)):
    local_excerpt(TCODE / 'tools/mouse665-windows-final-audit.cjs', first, last)

# Parse source-declared names without importing or running production modules.
account_ast = ast.parse(read_source(CODE, 'tools/mouse665-windows-account-upgrade-evidence.py').decode())
declared = next(ast.literal_eval(n.value) for n in account_ast.body if isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'SOURCES' for t in n.targets))
for p in ('tools/mouse665-windows-appearance-upgrade.cjs', 'tools/mouse665-windows-appearance-upgrade-evidence.py', 'tools/fixtures/mouse665-windows-appearance56.json', 'tools/test_mouse665_windows_appearance_upgrade.py'):
    assert p in declared

raw_routes = [
    {'route': 'native Update button', 'envelope': 'mouse65-native/upgrades/windows56/mouse-637-update-button.json',
     'old': 'mouse65-native/upgrades/windows56/mouse-637-update-button-profile-write.json',
     'new': 'mouse65-native/upgrades/windows56/mouse-637-update-button-profile-read.json',
     'pairedReader': 'mouse665-windows-upgrade-evidence.py:157-181', 'pairedRoute': 'mouse-637-update-button-profile'},
    {'route': 'NSIS replacement', 'envelope': 'mouse65-native/upgrades/windows56/mouse-637-upgrade.json',
     'old': 'mouse65-native/upgrades/windows56/mouse-637-upgrade-write.json',
     'new': 'mouse65-native/upgrades/windows56/mouse-637-upgrade-read.json',
     'pairedReader': 'mouse665-windows-upgrade-evidence.py:157-181', 'pairedRoute': 'mouse-637-upgrade'},
    {'route': 'signed account/v1-vault replacement', 'envelope': 'mouse65-native/upgrades/account56/account-upgrade-acceptance.json',
     'old': 'mouse65-native/upgrades/account56/account-upgrade56.json',
     'new': 'mouse65-native/upgrades/account56/account-upgrade65.json',
     'pairedReader': 'mouse665-windows-account-upgrade-evidence.py:239,243-280', 'pairedRoute': 'signed-account'},
]

findings = [
    {'id': 'F1', 'result': 'REQUIRED_AFTER_SOURCE_INTEGRATION', 'fact': 'The unchanged current native runner invokes both profile upgrade mechanisms and signed account migration unconditionally. Both profile mechanisms route through U.probe and the current source tools/mouse665-windows-profile-upgrade.cjs; the signed driver is launched from the exact source tree.', 'references': ['source b360: tools/mouse665-windows-native.py:294-302,329-345', 'source b360: tools/mouse665-windows-update-button.py:25-28,127-128', 'source b360: tools/mouse656-update-button.py:385-401', 'source b360: tools/mouse665-windows-upgrade.py:161-188,204-209', 'source b360: tools/mouse665-windows-account-upgrade.py:97-110,223-262']},
    {'id': 'F2', 'result': 'FAIL_CLOSED', 'fact': 'The migrated profile reader first verifies original nested process/report/log hashes and then unconditionally verifies appearanceMigration for both Update and replacement envelopes. The signed reader unconditionally verifies the same pair after its existing identity/vault/room/network gates. Missing, wrong-type, wrong-version or incomplete ledgers cannot pass these reader functions.', 'references': ['candidate183f: tools/mouse665-windows-upgrade-evidence.py:157-198', 'candidate183f: tools/mouse665-windows-account-upgrade-evidence.py:239-258', 'candidate183f: tools/mouse665-windows-appearance-upgrade-evidence.py:58-81']},
    {'id': 'F3', 'result': 'COLD_RESTORE_AND_FIRST_EDIT_BOUND', 'fact': 'Each existing old/new raw report gains appearanceMigration in place. The new helper binds installed56 seed/saved legacy values to cold65 renderer/model/native canonical/cache values before mutation, then binds the deliberate first dark edit and unchanged final saved values. The signed cold read precedes closeAvatar; its first edit follows prior account/vault/document/room checks. This is installed storage/API migration, not a User32 input claim.', 'references': ['candidate183f: tools/mouse665-windows-appearance-upgrade.cjs:23-80', 'candidate183f: tools/mouse665-windows-profile-upgrade.cjs:230-259', 'candidate183f: tools/mouse665-windows-account-upgrade.cjs:137-175']},
    {'id': 'F4', 'result': 'NEW_HELPERS_SOURCE_BOUND', 'fact': 'C.source_paths selects all tracked tools and desktop paths. Once the10 files are committed into the accepted source, both new helpers, fixture and regression are included automatically in the full native sourceFiles/candidate fingerprint. The signed-specific SOURCES list also explicitly includes the helpers/fixture/test and appearance runtime. The JS helper is source tooling run by Node outside app.asar; it does not need a new package-runtime allowlist entry.', 'references': ['source b360: tools/mouse665-windows-common.py:175-188', 'source b360: tools/mouse665-windows-native.py:204-210,283-285', 'source b360: tools/mouse665-windows-verify.py:20-75', 'candidate183f: tools/mouse665-windows-account-upgrade-evidence.py:18-38,72-73,246']},
    {'id': 'F5', 'result': 'SOURCE_AND_FRESH_PUBLICATION_REPLAY', 'fact': 'P4 imports native and upgrade readers from the exact accepted source checkout. It independently checks both original Windows runner proofs and invokes the same readers on a fresh publisher installation. The publisher workflow checks out the full pinned source and runs that source native.py; Q4 invokes the frozen wrapper, which again calls source-owned native/profile/signed readers.', 'references': ['P4: publish.py:593-655,688-701,880-906,975-987', 'prepared publish workflow:60-74,97-138', 'Q4: publication-review.py:420-433', 'R4 wrapper:150-165,193-198']},
    {'id': 'F6', 'result': 'ORIGINAL_BYTES_EXPORTED_AND_BOUND', 'fact': 'P4 restores all pinned ZIP members byte-for-byte and verifies the complete member map. R4 and Q4 export every JSON beneath upgrades/windows56 and upgrades/account56, including the six existing process reports containing the new ledgers. T4 likewise selects every JSON beneath both roots, compares full profile values to their hashed envelopes and retains full signed report objects; it does not strip or whitelist appearance fields.', 'references': ['P4: publish.py:220-239,320-348,929-935', 'R4: source-review.py:297-319,329-345', 'Q4: publication-review.py:244-262,265-292,513-520', 'T4: final-audit.cjs:157-167,245-289,334-361']},
    {'id': 'F7', 'result': 'NO_MIGRATION_SPECIFIC_PUBLISHER_SUCCESSOR_REQUIRED', 'fact': 'This10-path package adds source code/test dependencies and nested fields in already required original JSON reports. It adds no new raw artifact filename or publisher schema version. The existing dynamic reader, exact restoration, source inventory, export and final byte bindings cover it after actual source integration. No new P5 gate/restriction was established in this bounded trace. This conclusion is independent of the earlier owner-temperature proof closure.'},
]

artifacts = [save('source-excerpts.json', excerpts), save('input-inventory.json', inputs), save('combined-adoption-snapshot.json', adoption)]
for row in inputs:
    b = git('show', row['commit'] + ':' + row['path']) if row['kind'] == 'immutable-source' else Path(row['path']).read_bytes()
    assert pin(b) == {k: row[k] for k in ('bytes', 'sha256', 'blob')}

report = {
    'schema': 'mouse65-migration-publication-closure/v1', 'reviewer': '/root/windows_review',
    'startedAtUTC': started, 'completedAtUTC': datetime.now(timezone.utc).isoformat(),
    'verdict': 'SCOPED_STATIC_CLOSURE_NO_NEW_PUBLISHER_GATE_REQUIRED_AFTER_EXACT_SOURCE_ADOPTION',
    'publisherSuccessorRequiredForThisExactMigration': False,
    'concreteMissingGateOrRestrictionFound': False,
    'migration': {'remoteCommit': REMOTE, 'localCode': CODE, 'localBase': BASE, 'paths': 10,
                  'existingClosedRemoteReceipt': str(migration_path), 'remoteAPIRefetched': False},
    'sourceContext': {'commit': COMBINED, 'actualAdoptionAtThisCommit': False, 'preimages': 6, 'newPathsAbsent': 4,
                      'adoptionPrerequisite': 'Integrate all10 exact183f/6462 code/test files into the actual accepted Windows source. Bare b360 and the inactive migration handoff are not final source acceptance anchors.',
                      'orchestrationReviewedAtImmutableB360': True, 'liveOwnerProbedOrChanged': False},
    'preparedAuthorities': authorities,
    'preservation': {'commit': E, 'tree': e['tree'], 'parent': e['parent'], 'addOnly': True,
                     'verifiedLocalAuthorityFilesAgainstRecordedE77Tree': authority_files,
                     'newRemoteReads': False},
    'rawRoutes': raw_routes,
    'findings': findings,
    'sourceInventory': {'fullTrackedToolsSelector': True, 'all10PathsCoveredAfterIntegration': True,
                        'signedExplicitNewDependencies': [p for p in declared if 'appearance' in p],
                        'existingMandatoryPythonGlobCoversAll3MigrationTestFiles': True},
    'limits': [
        'This is code/identity tracing, not execution of actual56/65 migration or publisher/source acceptance.',
        'No test suite, native process, archive download/extraction, original-log fetch, API mutation or owner worktree/ref write occurred.',
        'The dynamic semantic authority is the exact accepted source reader. T4 binds its original values and hashes; it does not independently replay appearance migration semantics.',
        'Any final source must include this package and pass whole source/native runs, current Mac prerequisite, fresh publisher repetition and independent public verification. No earlier output is retroactively accepted.',
        'Existing per-file/archive/export limits remain unchanged; future real outputs must still satisfy them. No actual future output-size or native success claim is made.',
        'Current prepared specifications remain NULL/NOT_READY. No P5, READY pins, release or activation was created.',
    ],
    'allReadInputsStableBeforeAfter': True, 'testsExecuted': False,
    'actualNativeAcceptance': False, 'sourceAccepted': False, 'publicationAccepted': False,
    'readiness': 'NOT_READY', 'artifacts': artifacts,
}
result = save('report.json', report)
print(json.dumps({'report': result, 'artifacts': artifacts, 'inputs': len(inputs)}, ensure_ascii=False, indent=2))
