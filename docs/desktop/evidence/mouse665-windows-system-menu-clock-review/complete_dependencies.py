"""Record missing second-argument literal Python imports without editing inputs."""
from pathlib import Path
import ast
import hashlib
import json
import subprocess

ROOT = Path(__file__).resolve().parent
OWNER = '/tmp/mouse65-windows-release'
HEAD = '4d54b38506517aafc72b7f58bf38133cca8ff006'
manifest = json.loads((ROOT / 'inputs.json').read_text())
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
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == 'load':
            for arg in node.args:
                if not isinstance(arg, ast.Constant) or not isinstance(arg.value, str) or not arg.value.endswith('.py'):
                    continue
                dependency = 'tools/' + arg.value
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
manifest['dependencyRecovery'] = {'firstInvocation': 'counterexample.execution.json',
    'firstLog': 'counterexample.log', 'cause': 'Initial static import closure missed load(name, filename) second arguments.',
    'productCodeFailure': False, 'addedFiles': added, 'originalInputsChanged': False}
with (ROOT / 'inputs-complete.json').open('x') as output:
    json.dump(manifest, output, indent=2)
    output.write('\n')
print(json.dumps({'files': len(manifest['files']), 'added': added}))
