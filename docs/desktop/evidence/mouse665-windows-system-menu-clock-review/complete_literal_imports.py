"""Include the literal Path.with_name import used by the original PNG fixture."""
from pathlib import Path
import ast
import hashlib
import json
import subprocess

ROOT = Path(__file__).resolve().parent
OWNER = '/tmp/mouse65-windows-release'
HEAD = '4d54b38506517aafc72b7f58bf38133cca8ff006'
manifest = json.loads((ROOT / 'inputs-complete.json').read_text())
known = {row['path'] for row in manifest['files']}
pending = [row['path'] for row in manifest['files'] if row['path'].endswith('.py')]
scanned, added = set(), []
while pending:
    path = pending.pop()
    if path in scanned:
        continue
    scanned.add(path)
    raw = (ROOT / 'before' / path).read_bytes()
    for node in ast.walk(ast.parse(raw)):
        if not isinstance(node, ast.Constant) or not isinstance(node.value, str) or not node.value.endswith('.py') or '/' in node.value or '\n' in node.value:
            continue
        dependency = 'tools/' + node.value
        if dependency not in known:
            value = subprocess.check_output(['git', '-C', OWNER, 'show', HEAD + ':' + dependency])
            for kind in ('before', 'candidate'):
                with (ROOT / kind / dependency).open('xb') as output:
                    output.write(value)
            added.append({'path': dependency, 'bytes': len(value), 'sha256': hashlib.sha256(value).hexdigest(),
                          'liveEqualsFrozenAtClosing': (Path(OWNER) / dependency).read_bytes() == value})
            known.add(dependency)
        pending.append(dependency)
manifest['files'] = sorted([*manifest['files'], *added], key=lambda row: row['path'])
manifest['wholeFixtureDependencyRecovery'] = {'firstInvocation': 'candidate.execution.json',
    'firstLog': 'candidate.log', 'cause': 'Original PNG helper imports its reader through Path.with_name rather than load().',
    'productCodeFailure': False, 'addedFiles': added, 'candidateFilesChanged': False,
    'firstInvocationResult': '15 PASS, 2 import ERROR; all original bytes preserved'}
with (ROOT / 'inputs-final.json').open('x') as output:
    json.dump(manifest, output, indent=2)
    output.write('\n')
print(json.dumps({'files': len(manifest['files']), 'added': added}))
