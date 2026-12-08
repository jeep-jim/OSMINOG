"""Freeze immutable files after the first working-copy freeze caught owner drift."""
from pathlib import Path
import ast
import hashlib
import json
import subprocess

ROOT = Path(__file__).resolve().parent
OWNER = Path('/tmp/mouse65-windows-release')
HEAD = '4d54b38506517aafc72b7f58bf38133cca8ff006'
TARGETS = [
    'tools/mouse665-windows-capture-input-evidence.py',
    'tools/mouse665-windows-system-menu-capture-evidence.py',
    'tools/test_mouse665_windows_system_menu_capture.py',
]


def original(path):
    return subprocess.check_output(['git', '-C', str(OWNER), 'show', HEAD + ':' + path])


for kind in ('before', 'candidate'):
    (ROOT / kind).rename(ROOT / ('first-freeze-attempt-' + kind))
pending, contents = [*TARGETS, 'tools/mouse665-windows-capture-input.py'], {}
while pending:
    path = pending.pop()
    if path in contents:
        continue
    raw = original(path)
    contents[path] = raw
    for node in ast.walk(ast.parse(raw)):
        if (isinstance(node, ast.Call) and isinstance(node.func, ast.Name)
                and node.func.id == 'load' and node.args
                and isinstance(node.args[0], ast.Constant)
                and isinstance(node.args[0].value, str)
                and node.args[0].value.endswith('.py')):
            pending.append('tools/' + node.args[0].value)
for path in ['desktop/mouse-native/capture-priority-windows.cc',
             'desktop/mouse-665-windows-capture-input.cjs',
             'desktop/mouse-665-windows-system-menu-capture-smoke.cjs']:
    contents[path] = original(path)
rows = []
for path, raw in sorted(contents.items()):
    for kind in ('before', 'candidate'):
        dest = ROOT / kind / path
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open('xb') as output:
            output.write(raw)
    rows.append({'path': path, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(),
                 'liveEqualsFrozenAtClosing': (OWNER / path).read_bytes() == raw})
for path in TARGETS:
    assert (OWNER / path).read_bytes() == contents[path], path
manifest = {'schema': 1, 'kind': 'system-menu-clock-frozen-inputs', 'owner': str(OWNER),
            'head': HEAD, 'targetPaths': TARGETS, 'files': rows,
            'allFrozenFilesReadFromImmutableHead': True, 'allTargetPreimagesStillMatchLive': True,
            'firstFreeze': {'success': False, 'reason': 'Working-copy layout test changed during copy before any runtime execution.',
                           'failedPath': 'tools/test_mouse665_windows_native_menu_capture_evidence.py',
                           'partialCopiesPreserved': True},
            'nativeExecuted': False, 'ownerMutated': False}
with (ROOT / 'inputs.json').open('x') as output:
    json.dump(manifest, output, indent=2)
    output.write('\n')
print(json.dumps({'head': HEAD, 'files': len(rows), 'bytes': sum(row['bytes'] for row in rows),
                  'differentLiveInputs': [r['path'] for r in rows if not r['liveEqualsFrozenAtClosing']],
                  'allTargetPreimagesStillMatchLive': True}))
