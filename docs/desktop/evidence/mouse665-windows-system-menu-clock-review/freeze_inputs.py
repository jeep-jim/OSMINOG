from pathlib import Path
import ast
import hashlib
import json
import subprocess

ROOT = Path(__file__).resolve().parent
OWNER = Path('/tmp/mouse65-windows-release')
TARGETS = [
    'tools/mouse665-windows-capture-input-evidence.py',
    'tools/mouse665-windows-system-menu-capture-evidence.py',
    'tools/test_mouse665_windows_system_menu_capture.py',
]
pending = [*TARGETS, 'tools/mouse665-windows-capture-input.py']
paths = set()
while pending:
    name = pending.pop()
    if name in paths:
        continue
    paths.add(name)
    tree = ast.parse((OWNER / name).read_bytes())
    for node in ast.walk(tree):
        if (isinstance(node, ast.Call) and isinstance(node.func, ast.Name)
                and node.func.id == 'load' and node.args
                and isinstance(node.args[0], ast.Constant)
                and isinstance(node.args[0].value, str)
                and node.args[0].value.endswith('.py')):
            pending.append('tools/' + node.args[0].value)
paths.update([
    'desktop/mouse-native/capture-priority-windows.cc',
    'desktop/mouse-665-windows-capture-input.cjs',
    'desktop/mouse-665-windows-system-menu-capture-smoke.cjs',
])
head = subprocess.check_output(['git', '-C', str(OWNER), 'rev-parse', 'HEAD'], text=True).strip()
status = subprocess.check_output(['git', '-C', str(OWNER), 'status', '--short'], text=True)
assert head == '4d54b38506517aafc72b7f58bf38133cca8ff006', head
rows = []
for path in sorted(paths):
    raw = (OWNER / path).read_bytes()
    assert raw == subprocess.check_output(['git', '-C', str(OWNER), 'show', head + ':' + path]), path
    for kind in ('before', 'candidate'):
        dest = ROOT / kind / path
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open('xb') as output:
            output.write(raw)
    rows.append({'path': path, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()})
for row in rows:
    assert hashlib.sha256((OWNER / row['path']).read_bytes()).hexdigest() == row['sha256'], row['path']
manifest = {'schema': 1, 'kind': 'system-menu-clock-frozen-inputs', 'owner': str(OWNER),
            'head': head, 'status': status, 'targetPaths': TARGETS, 'files': rows,
            'allFilesMatchImmutableHead': True, 'openingClosingBytesStable': True,
            'nativeExecuted': False, 'ownerMutated': False}
with (ROOT / 'inputs.json').open('x') as output:
    json.dump(manifest, output, indent=2)
    output.write('\n')
print(json.dumps({'head': head, 'status': status, 'files': len(rows), 'bytes': sum(row['bytes'] for row in rows)}))
