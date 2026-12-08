#!/usr/bin/env python3
"""Read-only source comparisons; writes new local evidence, never runs a test/app."""
import hashlib
import importlib.util
import json
from pathlib import Path
import stat
import subprocess
import sys

sys.dont_write_bytecode = True
EVIDENCE = Path(__file__).resolve().parent
TREE = EVIDENCE.parents[3]
BASE = '5340e422cf21f1052cba6e13e88152d6ca29462e'
BASE_TREE = '8f05395c1851893128875589c7bb6e6ab3179bdf'
WORKFLOW = '.github/workflows/mouse-macos-ui65.yml'
COMMENT = (b'# Source20 (48098884010/1): native cancelled; API showed no steps or assigned runner.\n'
           b'# Cause unknown; a fresh complete invocation must supply all same-attempt proofs.\n')


def git(*args):
    return subprocess.check_output(['git', '-C', str(TREE), *args])


def sha(data):
    return hashlib.sha256(data).hexdigest()


def blob(data):
    return hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()


def write(name, value):
    path = EVIDENCE / name
    assert not path.exists(), 'Do not overwrite an original comparison'
    path.write_text(json.dumps(value, indent=2) + '\n')


assert git('rev-parse', BASE + '^{tree}').decode().strip() == BASE_TREE
old = git('show', BASE + ':' + WORKFLOW)
new = (TREE / WORKFLOW).read_bytes()
assert new.count(COMMENT) == 1 and COMMENT not in old
assert new.replace(COMMENT, b'', 1) == old
assert new.index(COMMENT) < new.index(b"'on':")
assert all(line.startswith(b'# ') for line in COMMENT.splitlines())

# Parse the two real YAML documents without invoking a workflow or its commands.
import yaml
old_yaml, new_yaml = yaml.safe_load(old), yaml.safe_load(new)
assert old_yaml == new_yaml
assert old_yaml['jobs'] == new_yaml['jobs']
assert set(old_yaml['jobs']) == {'public-readiness', 'tv-contracts', 'mouse-arm64'}
assert new_yaml['jobs']['mouse-arm64']['runs-on'] == 'macos-26'
write('workflow-comparison.json', {
    'schema': 1, 'base': BASE, 'path': WORKFLOW,
    'before': {'bytes': len(old), 'sha256': sha(old), 'gitBlob': blob(old)},
    'after': {'bytes': len(new), 'sha256': sha(new), 'gitBlob': blob(new)},
    'addedComment': COMMENT.decode(), 'removedCommentRestoresEveryOriginalByte': True,
    'yamlParser': {'name': 'PyYAML', 'version': yaml.__version__},
    'parsedDocumentsExactlyEqual': True, 'allJobsExactlyEqual': True,
    'jobs': sorted(new_yaml['jobs']), 'nativeRunnerUnchanged': 'macos-26',
    'commandsDeadlinesConditionsPermissionsConcurrencyUnchanged': True,
})

entries = {}
for record in git('ls-tree', '-r', '-z', '--full-tree', BASE).split(b'\0'):
    if not record:
        continue
    metadata, raw_name = record.split(b'\t', 1)
    mode, kind, object_id = metadata.decode().split()
    entries[raw_name.decode()] = {'mode': mode, 'kind': kind, 'gitBlob': object_id}

path = TREE / 'tools/mouse665-macos-native.py'
spec = importlib.util.spec_from_file_location('source21_metadata_only', path)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
owned = module.OWNED_FILES
packaged = module.packaged_source_files()
assert len(owned) == len(set(owned)) == 509
assert len(packaged) == len(set(packaged)) == 226
assert set(packaged) <= set(owned) and WORKFLOW not in packaged
rows = []
for name in owned:
    item = entries[name]
    path = TREE / name
    assert item['kind'] == 'blob' and path.is_file() and not path.is_symlink()
    current = path.read_bytes()
    current_blob = blob(current)
    current_mode = '100755' if stat.S_IMODE(path.stat().st_mode) & 0o111 else '100644'
    assert current_mode == item['mode']
    if name == WORKFLOW:
        assert item['gitBlob'] == blob(old) and current_blob != item['gitBlob']
    else:
        assert current_blob == item['gitBlob'], name
    rows.append({'path': name, 'mode': current_mode, 'baseGitBlob': item['gitBlob'],
                 'proposalGitBlob': current_blob, 'bytes': len(current),
                 'sha256': sha(current), 'byteExactToBase': current_blob == item['gitBlob']})
by_name = {row['path']: row for row in rows}
assert all(by_name[name]['byteExactToBase'] for name in packaged)
tracked_changes = git('diff', '--name-only', BASE, '--').decode().splitlines()
assert tracked_changes == [WORKFLOW]
write('source-comparison.json', {
    'schema': 1, 'base': BASE, 'baseTree': BASE_TREE,
    'metadataEntryPoint': 'tools/mouse665-macos-native.py',
    'metadataImportOnly': True, 'testsOrAppInvoked': False,
    'ownedCount': 509, 'unchangedOwnedCount': 508,
    'owned': rows, 'packagedCount': 226, 'allPackagedBytesAndModesExact': True,
    'packaged': [{key: by_name[name][key] for key in ('path', 'mode', 'baseGitBlob', 'bytes', 'sha256')}
                 for name in packaged],
    'changedExistingPaths': tracked_changes,
})
diff = git('diff', '--', WORKFLOW)
assert diff.count(b'\n+') == 3  # +++ path plus exactly two documentary comment lines.
patch = EVIDENCE / 'workflow-comment.patch'
assert not patch.exists()
patch.write_bytes(diff)
print(json.dumps({'owned': 509, 'unchangedOwned': 508, 'packagedExact': 226,
                  'workflowCommentsOnly': True, 'yamlEqual': True,
                  'testsOrAppInvoked': False}))
