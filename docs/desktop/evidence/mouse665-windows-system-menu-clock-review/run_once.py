"""Preserve the one original invocation of an explicitly chosen bounded command."""
from pathlib import Path
import hashlib
import json
import platform
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parent
kind = sys.argv[1]
commands = {
    'counterexample': [sys.executable, str(ROOT / 'counterexample.py')],
    'counterexample-complete': [sys.executable, str(ROOT / 'counterexample.py')],
    'candidate': [sys.executable, '-B', str(ROOT / 'candidate/tools/test_mouse665_windows_system_menu_capture.py'), '-v'],
    'candidate-complete': [sys.executable, '-B', str(ROOT / 'candidate/tools/test_mouse665_windows_system_menu_capture.py'), '-v'],
    'candidate-final': [sys.executable, '-B', str(ROOT / 'candidate/tools/test_mouse665_windows_system_menu_capture.py'), '-v'],
}
assert kind in commands
prefix = ROOT / kind
assert not prefix.with_suffix('.execution.json').exists()
assert not prefix.with_suffix('.log').exists()
start = time.time()
result = subprocess.run(commands[kind], cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
elapsed = time.time()-start
with prefix.with_suffix('.log').open('xb') as output:
    output.write(result.stdout)
receipt = {'schema': 1, 'command': commands[kind], 'pythonVersion': platform.python_version(),
           'startedAtEpochSeconds': start, 'elapsedSeconds': elapsed, 'exitCode': result.returncode,
           'log': {'bytes': len(result.stdout), 'sha256': hashlib.sha256(result.stdout).hexdigest()},
           'nativeExecuted': False, 'ownerMutated': False}
with prefix.with_suffix('.execution.json').open('x') as output:
    json.dump(receipt, output, indent=2)
    output.write('\n')
print(result.stdout.decode('utf-8'))
print(json.dumps(receipt))
sys.exit(result.returncode)
