"""Read-only source/trigger closure for the local diagnostic proposal."""
import fnmatch
import hashlib
import importlib.util
import json
import pathlib
import subprocess
import sys
import yaml

sys.dont_write_bytecode = True
tree = pathlib.Path(sys.argv[1]).resolve()
output = tree / 'docs/desktop/evidence/mouse665-native-queue-diagnostic'
base = '06bc6f49ee9df9ff942dfe2199518adf735cae61'
branch = 'mouse/diagnose65-native-queue'
workflow_path = '.github/workflows/mouse65-native-queue-diagnostics.yml'


def git(*args):
    return subprocess.check_output(['git', '-C', str(tree), *args])


def write(name, value):
    (output / name).write_text(json.dumps(value, indent=2) + '\n')


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


index = {}
for row in git('ls-tree', '-rz', base).split(b'\0'):
    if not row:
        continue
    meta, name = row.split(b'\t', 1)
    mode, kind, blob = meta.decode().split()
    index[name.decode()] = (mode, kind, blob)

workflow_rows = []
for path, (mode, kind, blob) in sorted(index.items()):
    if not path.startswith('.github/workflows/') or not path.endswith(('.yml', '.yaml')):
        continue
    raw = (tree / path).read_bytes()
    assert hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest() == blob
    document = yaml.safe_load(raw)
    triggers = document.get('on', document.get(True))
    assert isinstance(triggers, dict)
    push = triggers.get('push')
    if push is not None:
        assert isinstance(push, dict) and push.get('branches') and not push.get('branches-ignore')
        # fnmatch '*' accepts slashes too: a conservative over-approximation for these patterns.
        assert all(not item.startswith('!') for item in push['branches'])
        candidate = any(fnmatch.fnmatchcase(branch, pattern) for pattern in push['branches'])
    else:
        candidate = False
    assert not candidate
    assert not set(triggers) - {'push', 'pull_request', 'workflow_dispatch'}
    workflow_rows.append({'path': path, 'mode': mode, 'gitBlob': blob, 'bytes': len(raw),
                          'sha256': sha(raw), 'triggers': triggers, 'pushBranchCandidate': candidate})

raw = (tree / workflow_path).read_bytes()
proposal = yaml.safe_load(raw)
assert proposal.get('on', proposal.get(True)) == {'push': {'branches': [branch], 'paths': [workflow_path]}}
assert proposal['permissions'] == {'actions': 'read', 'checks': 'read'}
assert proposal['concurrency'] == {'group': 'mouse65-native-queue-diagnostics', 'cancel-in-progress': False}
assert set(proposal['jobs']) == {'inspect'}
job = proposal['jobs']['inspect']
assert job['runs-on'] == 'ubuntu-24.04' and job['timeout-minutes'] == 5
assert len(job['steps']) == 2
assert 'uses' not in job['steps'][0] and job['steps'][1]['uses'] == 'actions/upload-artifact@v4'
assert all('checkout' not in step.get('uses', '') for step in job['steps'])
inventory = {'schema': 1, 'base': base, 'baseTree': git('rev-parse', base + '^{tree}').decode().strip(),
             'branch': branch, 'workflow': workflow_path, 'workflowSHA256': sha(raw),
             'existingWorkflowCount': len(workflow_rows),
             'existingPushWorkflowCount': sum('push' in item['triggers'] for item in workflow_rows),
             'existingBranchCandidates': [], 'chainedCompletionOrCreateEvents': [],
             'soleMatchingWorkflow': workflow_path, 'existing': workflow_rows}
assert inventory['existingWorkflowCount'] == 66 and inventory['existingPushWorkflowCount'] == 57
write('workflow-isolation.json', inventory)

spec = importlib.util.spec_from_file_location('queue_diagnostic_source_metadata', tree / 'tools/mouse665-macos-native.py')
metadata = importlib.util.module_from_spec(spec)
spec.loader.exec_module(metadata)
owned = list(metadata.base.OWNED_FILES)
packaged = list(metadata.base.packaged_source_files())
assert len(owned) == len(set(owned)) == 509
assert len(packaged) == len(set(packaged)) == 226 and set(packaged) <= set(owned)
records = []
for path in owned:
    mode, kind, blob = index[path]
    raw = (tree / path).read_bytes()
    assert kind == 'blob' and hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest() == blob
    actual_mode = '100755' if (tree / path).stat().st_mode & 0o111 else '100644'
    assert mode == actual_mode
    records.append({'path': path, 'mode': mode, 'gitBlob': blob, 'bytes': len(raw),
                    'sha256': sha(raw), 'packaged': path in packaged, 'byteExactToBase': True})
assert git('diff', '--name-only', base) == b''
write('source-closure.json', {'schema': 1, 'base': base, 'metadataImportOnly': True,
                             'appOrProductTestsExecuted': False, 'changedExistingFiles': [],
                             'ownedCount': len(owned), 'packagedCount': len(packaged),
                             'allOwnedAndPackagedExact': True, 'files': records})
print(json.dumps({'existingWorkflows': 66, 'existingPushWorkflows': 57,
                  'soleMatchingWorkflow': workflow_path, 'ownedExact': 509, 'packagedExact': 226}))
