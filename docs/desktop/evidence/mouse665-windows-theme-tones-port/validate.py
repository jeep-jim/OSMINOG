import ast
import datetime
import hashlib
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
import time

ROOT = Path('/workspace/scratch/45f4a6378df3/mouse65-windows-theme-tones')
OUT = Path(__file__).resolve().parent / 'validation-attempt1'
OUT.mkdir(exist_ok=False)
NODE = os.environ['CODEX_PRIMARY_RUNTIME_NODE']
def digest(raw):
    return hashlib.sha256(raw).hexdigest()
def inputs():
    paths = set(subprocess.check_output(['git', 'ls-files', '-z', 'desktop', 'tools', 'shared', '.github/workflows/mouse-windows-ui65.yml'], cwd=ROOT).decode().strip('\0').split('\0'))
    paths.update(['desktop/mouse-665-theme-tones.test.cjs', 'tools/test_mouse665_windows_polish_restart.py'])
    rows = []
    for name in sorted(paths):
        path = ROOT / name
        if path.is_file():
            raw = path.read_bytes()
            rows.append({'path': name, 'bytes': len(raw), 'sha256': digest(raw)})
    return rows
def save(name, data):
    (OUT / name).write_text(json.dumps(data, indent=2) + '\n')
before = inputs()
save('inputs-before.json', before)
tree = ast.parse((ROOT / 'tools/test_mouse665_windows_native_contracts.py').read_text())
cls = next(n for n in tree.body if isinstance(n, ast.ClassDef) and n.name == 'Windows65NativeContracts')
polish = ['test_mouse665_windows_native_contracts.Windows65NativeContracts.' + n.name for n in cls.body
          if isinstance(n, ast.FunctionDef) and n.name.startswith('test_windows_643_')]
commands = [
    ('node', ROOT / 'desktop', [NODE, '--test', 'mouse-665-theme-tones.test.cjs',
     'mouse-settings-ui.test.cjs', 'mouse-641-appearance.test.cjs', 'mouse-config-sync.test.cjs',
     'mouse-642-tones.test.cjs', 'mouse-page-tone.test.cjs', 'mouse-665-windows-window-capture.test.cjs']),
    ('python', ROOT / 'tools', [sys.executable, '-B', '-m', 'unittest', '-v',
     'test_mouse665_windows_polish_restart', *polish])]
record = {'schema': 1, 'startedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
          'node': subprocess.check_output([NODE, '--version'], text=True).strip(),
          'python': sys.version, 'host': platform.platform(), 'sourceBase': 'da5d5cf4484a10a4693f5dcc7d75cdc1280d635f',
          'executions': [], 'nativeAcceptance': False, 'sourceAccepted': False, 'publicationAccepted': False}
save('execution.json', record)
for label, cwd, argv in commands:
    started = time.monotonic()
    result = subprocess.run(argv, cwd=cwd, env={**os.environ, 'PYTHONDONTWRITEBYTECODE': '1'}, capture_output=True)
    stdout, stderr = OUT / (label + '-stdout.log'), OUT / (label + '-stderr.log')
    stdout.write_bytes(result.stdout)
    stderr.write_bytes(result.stderr)
    row = {'label': label, 'argv': argv, 'cwd': str(cwd), 'exitCode': result.returncode,
           'elapsedMs': round((time.monotonic() - started) * 1000, 3),
           'stdout': {'file': stdout.name, 'bytes': len(result.stdout), 'sha256': digest(result.stdout)},
           'stderr': {'file': stderr.name, 'bytes': len(result.stderr), 'sha256': digest(result.stderr)}}
    record['executions'].append(row)
    save('execution.json', record)
    print(json.dumps(row), flush=True)
after = inputs()
save('inputs-after.json', after)
record.update(finishedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(), inputsStable=before == after,
              inputCount=len(before), passed=before == after and all(r['exitCode'] == 0 for r in record['executions']))
save('execution.json', record)
print(json.dumps({'passed': record['passed'], 'inputCount': len(before), 'inputsStable': before == after}), flush=True)
sys.exit(0 if record['passed'] else 1)
