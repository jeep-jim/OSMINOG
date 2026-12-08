from pathlib import Path
import hashlib
import json

ROOT = Path(__file__).resolve().parent
PREFIX = 'docs/desktop/evidence/mouse665-windows-system-menu-clock-review/'
PARENT = '0a4e5b22ca59304de43aa90703e29c9ed7893a38'
BASE = '2fc3963c0e5d16ed66c36a4696ed1ae1171c19e8'


def oid(kind, raw):
    return hashlib.sha1(kind.encode()+b' '+str(len(raw)).encode()+b'\0'+raw).hexdigest()


def tree_oid(entries):
    rows = []
    for row in entries:
        name = row['path'].encode()
        key = name + (b'/' if row['type'] == 'tree' else b'')
        rows.append((key, format(int(row['mode'], 8), 'o').encode()+b' '+name+b'\0'+bytes.fromhex(row['sha'])))
    return oid('tree', b''.join(value for _, value in sorted(rows)))


inputs = json.loads((ROOT / 'inputs-final.json').read_text())
report = json.loads((ROOT / 'report-v2.json').read_text())
files = {}
for row in inputs['files']:
    raw = (ROOT / 'before' / row['path']).read_bytes()
    assert len(raw) == row['bytes'] and hashlib.sha256(raw).hexdigest() == row['sha256']
    files['before/' + row['path']] = raw
for row in report['targets']:
    raw = (ROOT / 'candidate' / row['path']).read_bytes()
    assert len(raw) == row['candidate']['bytes'] and hashlib.sha256(raw).hexdigest() == row['candidate']['sha256']
    files['candidate/' + row['path']] = raw
for name in ['README.md', 'inputs.json', 'inputs-complete.json', 'inputs-final.json',
             'freeze_inputs.py', 'freeze_inputs_v2.py', 'complete_dependencies.py', 'complete_literal_imports.py',
             'counterexample.py', 'run_once.py', 'finalize_review.py', 'finalize_review_v2.py', 'package_handoff.py',
             'record_owner_adoption.py', 'adoption.json',
             'counterexample.log', 'counterexample.execution.json', 'counterexample-complete.log', 'counterexample-complete.execution.json',
             'candidate.log', 'candidate.execution.json', 'candidate-complete.log', 'candidate-complete.execution.json',
             'candidate-final.log', 'candidate-final.execution.json']:
    files[name] = (ROOT / name).read_bytes()
files['candidate.patch'] = (ROOT / 'candidate-v2.patch').read_bytes()
files['report.json'] = (ROOT / 'report-v2.json').read_bytes()
for path in sorted((ROOT / 'superseded-peer-draft').rglob('*')):
    if path.is_file():
        files['history/superseded-peer-draft/' + path.relative_to(ROOT / 'superseded-peer-draft').as_posix()] = path.read_bytes()
for path in sorted((ROOT / 'owner-adoption').rglob('*')):
    if path.is_file():
        files['owner-adoption/' + path.relative_to(ROOT / 'owner-adoption').as_posix()] = path.read_bytes()
for destination, path, expected in [
    ('peer/source15-parity.json', '/tmp/mouse65-peer-source15-parity/peer-report.json', 'a8928a8c85a190e4cad4a22b42d55710887b52fb8b2f321a89d0b4a2ca363ec8'),
    ('peer/system-menu-clock.json', '/tmp/mouse65-peer-system-menu-clock/peer-report.json', '2442148f3d9c8d9fa770402f33ad489a39e2b27eaf5c7008a433edf09b74fc17'),
    ('peer/system-menu-clock-preliminary.json', '/tmp/mouse65-peer-system-menu-clock/peer-report-preliminary.json', '0faf55722e14b8e070c831b505a2cae1c2db3c63ce4c63aceb87a2ff1181ce04'),
]:
    raw = Path(path).read_bytes()
    if expected:
        assert hashlib.sha256(raw).hexdigest() == expected
    files[destination] = raw
mapping = []
for kind in ('before', 'candidate'):
    folder = ROOT / ('first-freeze-attempt-' + kind)
    for path in sorted(folder.rglob('*')):
        if not path.is_file():
            continue
        relative = path.relative_to(folder).as_posix()
        raw = path.read_bytes()
        assert raw == files['before/' + relative]
        mapping.append({'originalPartialPath': kind + '/' + relative, 'preservedAt': 'before/' + relative,
                        'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()})
files['first-freeze-copy-map.json'] = (json.dumps({'schema': 1, 'failure': 'Live unrelated layout test changed during first freeze before any runtime.',
    'originalFailure': 'AssertionError: tools/test_mouse665_windows_native_menu_capture_evidence.py',
    'files': mapping}, indent=2)+'\n').encode()
inventory = []
for name, raw in sorted(files.items()):
    assert raw.decode('utf8').encode('utf8') == raw
    inventory.append({'path': name, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(), 'blob': oid('blob', raw)})
files['closed-manifest.json'] = (json.dumps({'schema': 1, 'parent': PARENT, 'baseTree': BASE,
    'prefix': PREFIX, 'files': inventory, 'manifestExcludesItself': True,
    'productionPathsChanged': False, 'nativeAccepted': False, 'publicationAllowed': False}, indent=2)+'\n').encode()
elements, full_inventory, directory = [], [], {}
for name, raw in sorted(files.items()):
    blob = oid('blob', raw)
    elements.append({'path': PREFIX+name, 'mode': '100644', 'type': 'blob', 'content': raw.decode('utf8')})
    full_inventory.append({'path': PREFIX+name, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(), 'blob': blob})
    node = directory
    parts = name.split('/')
    for part in parts[:-1]:
        node = node.setdefault(part, {})
    node[parts[-1]] = blob


def build_tree(node):
    return tree_oid([{'path': name, 'mode': '040000' if isinstance(value, dict) else '100644',
                      'type': 'tree' if isinstance(value, dict) else 'blob',
                      'sha': build_tree(value) if isinstance(value, dict) else value} for name, value in node.items()])


observation = json.loads((ROOT / 'base-trees.json').read_text())
assert observation['parent'] == PARENT and observation['baseTree'] == BASE and observation['prefixAbsent']
levels = observation['levels']
assert [row['path'] for row in levels] == ['', 'docs', 'docs/desktop', 'docs/desktop/evidence']
for row in levels:
    assert not row['value']['truncated'] and tree_oid(row['value']['tree']) == row['value']['sha']
subtree, name, preserved = build_tree(directory), PREFIX.rstrip('/').split('/')[-1], []
for level in reversed(levels):
    old = level['value']['tree']
    if level['path'] == 'docs/desktop/evidence':
        assert not any(row['path'] == name for row in old)
        new = [*old, {'path': name, 'mode': '040000', 'type': 'tree', 'sha': subtree}]
    else:
        assert sum(row['path'] == name and row['type'] == 'tree' for row in old) == 1
        new = [{**row, 'sha': subtree} if row['path'] == name else row for row in old]
    assert [row for row in old if row['path'] != name] == [row for row in new if row['path'] != name]
    subtree = tree_oid(new)
    preserved.append({'path': level['path'], 'beforeTree': level['value']['sha'], 'afterTree': subtree,
                      'oldEntries': len(old), 'newEntries': len(new), 'allUntouchedSiblingsExact': True})
    name = level['path'].split('/')[-1]
request = {'repository_full_name': 'jeep-jim/OSMINOG', 'base_tree_sha': BASE, 'tree_elements': elements}
payload = (json.dumps(request, ensure_ascii=False)+'\n').encode()
with (ROOT / 'create-tree-request.json').open('xb') as output:
    output.write(payload)
proof = {'parent': PARENT, 'baseTree': BASE, 'expectedTree': subtree, 'prefix': PREFIX,
         'fileCount': len(full_inventory), 'contentBytes': sum(row['bytes'] for row in full_inventory),
         'allOldBasePathsPreserved': True, 'preserved': preserved, 'files': full_inventory,
         'request': {'bytes': len(payload), 'sha256': hashlib.sha256(payload).hexdigest()},
         'sourceProductionPathsChanged': False, 'publicationAllowed': False}
with (ROOT / 'tree-proof.json').open('x') as output:
    json.dump(proof, output, indent=2)
    output.write('\n')
print(json.dumps({key: proof[key] for key in ('parent', 'expectedTree', 'fileCount', 'contentBytes', 'request')}))
