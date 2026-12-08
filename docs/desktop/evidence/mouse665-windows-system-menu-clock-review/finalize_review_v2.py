from pathlib import Path
import ast
import difflib
import hashlib
import json
import subprocess

ROOT = Path(__file__).resolve().parent
OWNER = Path('/tmp/mouse65-windows-release')
manifest = json.loads((ROOT / 'inputs-final.json').read_text())
targets = manifest['targetPaths']


def identity(path):
    raw = path.read_bytes()
    return {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}


def definitions(path):
    source = path.read_text()
    found = {}
    def visit(nodes, prefix=''):
        for node in nodes:
            if isinstance(node, ast.ClassDef):
                visit(node.body, prefix + node.name + '.')
            elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                found[prefix + node.name] = ast.get_source_segment(source, node)
    visit(ast.parse(source).body)
    return found


changed = {}
for row in manifest['files']:
    path = row['path']
    before, candidate = ROOT / 'before' / path, ROOT / 'candidate' / path
    assert identity(before) == {k: row[k] for k in ('bytes', 'sha256')}, path
    if path not in targets:
        assert candidate.read_bytes() == before.read_bytes(), path
    else:
        a, b = definitions(before), definitions(candidate)
        changed[path] = {'changedExistingDefinitions': [name for name in a if a[name] != b.get(name)],
                         'addedDefinitions': [name for name in b if name not in a],
                         'preservedExistingDefinitions': sum(a[name] == b.get(name) for name in a)}
assert changed[targets[0]]['changedExistingDefinitions'] == ['verify_sequence']
assert changed[targets[1]]['changedExistingDefinitions'] == ['verify_opening']
assert changed[targets[2]]['changedExistingDefinitions'] == []
assert len(changed[targets[2]]['addedDefinitions']) == 6
patch = ''
for path in targets:
    patch += ''.join(difflib.unified_diff((ROOT / 'before' / path).read_text().splitlines(True),
                                        (ROOT / 'candidate' / path).read_text().splitlines(True),
                                        'a/' + path, 'b/' + path))
with (ROOT / 'candidate-v2.patch').open('x') as output:
    output.write(patch)
current_head = subprocess.check_output(['git', '-C', str(OWNER), 'rev-parse', 'HEAD'], text=True).strip()
preimages = [{'path': path, 'before': identity(ROOT / 'before' / path),
              'candidate': identity(ROOT / 'candidate' / path),
              'ownerAtClosing': identity(OWNER / path)} for path in targets]
report = {
    'schema': 1, 'kind': 'windows65-system-menu-clock-correction',
    'frozenSource': manifest['head'], 'ownerHeadAtClosing': current_head,
    'targets': preimages, 'patch': identity(ROOT / 'candidate-v2.patch'),
    'definitionPreservation': changed,
    'allNonTargetCandidateInputsByteIdenticalToFrozenSource': True,
    'allTargetLivePreimagesStillMatchFrozen': all(row['before'] == row['ownerAtClosing'] for row in preimages),
    'frozenInputCount': len(manifest['files']),
    'inputInventoryTiming': 'Closed byte inventory after execution; no independently sampled runtime before/after inventory is claimed.',
    'problem': ['Python rounded phase-after may be one millisecond above the later JS floor acknowledgement.',
                'Python rounded Space postedAt may be one millisecond above the later native FILETIME menuBeganAt.'],
    'correction': ['Only those two directed round-to-floor edges permit +1ms; Python/JS stamps remain strict integers; native menu-start retains finite monotonic fractions.',
                   'Python internal/interphase chronology, JS chronology, JS-to-Python acknowledgement and final Python chronology remain exact.',
                   'Native-to-JS menu-entry order remains exact; the 60000ms lifetime and all native/pixel/owner/receipt checks remain.'],
    'originalCounterexample': {'execution': 'counterexample-complete.execution.json', 'log': identity(ROOT / 'counterexample-complete.log'),
                               'results': 'Unchanged original opening accepted; both valid +1ms examples rejected; both invalid +2ms examples rejected.'},
    'candidateRun': {'execution': 'candidate-final.execution.json', 'log': identity(ROOT / 'candidate-final.log'),
                     'passed': 17, 'failed': 0, 'runtime': 'Python 3.12.16', 'nativeExecuted': False},
    'preservedPreparationFailures': [
        'First copy stopped because the unrelated live layout test changed while copying; partial copies retained.',
        'First counterexample import failed because the initial closure missed the second literal load argument; original log/execution retained.',
        'First candidate run passed15 and had2 import errors because Path.with_name dependency was missing; original log/execution retained.',
        'Only immutable source dependencies were then added; no candidate code/test changed between15PASS+2ERROR and17PASS.'],
    'limitations': ['Generated portable protocol receipts and PNGs; no Win32, native SDK or installed Windows invocation.',
                    'Native FILETIME behavior is source-bound arithmetic, not a native execution.',
                    'The related two-file layout clock patch remains a separate prerequisite; do not replace it.',
                    'All copied66 inputs are a conservative static literal closure, not a claim that every path executes.'],
    'ownerMutated': False, 'publicationAllowed': False,
}
with (ROOT / 'report-v2.json').open('x') as output:
    json.dump(report, output, indent=2)
    output.write('\n')
print(json.dumps({'report': identity(ROOT / 'report-v2.json'), 'patch': report['patch'],
                  'targets': preimages, 'definitions': changed, 'inputs': len(manifest['files'])}))
