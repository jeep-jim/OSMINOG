from pathlib import Path
import datetime
import hashlib
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import time

ROOT = Path('/workspace/scratch/45f4a6378df3/mouse65-integration')
OUT = Path('/workspace/scratch/45f4a6378df3/mouse64-root/windows65-integration-gate-attempt1')
OUT.mkdir(exist_ok=False)

def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

def pin(path):
    data = path.read_bytes()
    return {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}

def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT, text=True)

workflow = ROOT / '.github/workflows/mouse-windows-ui65.yml'
commands = []
for line in workflow.read_text().splitlines():
    s = line.strip()
    if (s.startswith('node --test ') or s.startswith('python -B -m unittest discover ')) and ' > "$RUNNER_TEMP/mouse65-windows-unit-logs/' in s:
        command, redirect = s.split(' > ', 1)
        log_name = re.search(r'/([^/]+\.log)"', redirect).group(1)
        commands.append({'workflowCommand': command, 'argv': shlex.split(command), 'logName': log_name})
assert len(commands) == 5, commands
assert len(commands[0]['argv'][2:]) == 43
assert git('rev-parse', 'HEAD').strip() == 'c559c8a12870801652be307e06ae60392c96e02f'
integration = json.loads((OUT.parent / 'windows65-integration-files.json').read_text())
for row in integration['files']:
    assert pin(ROOT / row['path']) == {k: row[k] for k in ('bytes', 'sha256')}
paths = set(git('ls-files', '--', 'desktop', 'tools', '.github', 'shared/mouse-avatars').splitlines())
paths.update(row['path'] for row in integration['files'])
before = {p: pin(ROOT / p) for p in sorted(paths) if (ROOT / p).is_file()}
(OUT / 'source-inputs-before.json').write_text(json.dumps(before, indent=2) + '\n')
env = os.environ.copy()
env['PYTHONDONTWRITEBYTECODE'] = '1'
env['PYTHONUTF8'] = '1'
record = {
    'schema': 1, 'kind': 'combined-mandatory-portable-windows65-integration-gate',
    'startedAtUTC': now(), 'sourceBase': git('rev-parse', 'HEAD').strip(),
    'sourceBaseTree': git('rev-parse', 'HEAD^{tree}').strip(),
    'root': str(ROOT), 'cwd': str(ROOT / 'desktop'), 'workflow': pin(workflow),
    'integrationRecord': pin(OUT.parent / 'windows65-integration-files.json'),
    'dependenciesRecord': pin(OUT.parent / 'windows65-integration-dependencies.json'),
    'runtime': {'pythonExecutable': sys.executable, 'pythonVersion': sys.version,
                'nodeExecutable': shutil.which('node'),
                'nodeVersion': subprocess.check_output(['node', '--version'], text=True).strip()},
    'commands': [], 'statusBefore': git('status', '--short'),
    'limits': {'hostedNode22Executed': False, 'nativeWindowsExecuted': False,
               'actualChromiumRasterExecuted': False, 'sourceAccepted': False,
               'publicationAllowed': False, 'liveOwnerWorktreeWritten': False},
}

def save():
    (OUT / 'execution.json').write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n')

save()
print(json.dumps({'event': 'started', 'commands': len(commands), 'sourceFiles': len(before), 'runtime': record['runtime']}), flush=True)
for cmd in commands:
    argv = cmd['argv'][:]
    if argv[0] == 'python':
        argv[0] = sys.executable
    row = {**cmd, 'actualArgv': argv, 'startedAtUTC': now()}
    start = time.monotonic()
    with (OUT / cmd['logName']).open('xb') as log:
        result = subprocess.run(argv, cwd=ROOT / 'desktop', env=env, stdout=log, stderr=subprocess.STDOUT)
    row.update({'endedAtUTC': now(), 'elapsedSeconds': time.monotonic() - start,
                'exitCode': result.returncode, 'originalLog': pin(OUT / cmd['logName'])})
    record['commands'].append(row)
    save()
    print(json.dumps({'event': 'completed', 'log': cmd['logName'], 'exitCode': result.returncode, 'elapsedSeconds': row['elapsedSeconds'], 'logPin': row['originalLog']}), flush=True)
after = {p: pin(ROOT / p) for p in sorted(before)}
(OUT / 'source-inputs-after.json').write_text(json.dumps(after, indent=2) + '\n')
record.update({'endedAtUTC': now(), 'sourceBytesUnchanged': before == after,
               'sourceInputsBefore': pin(OUT / 'source-inputs-before.json'),
               'sourceInputsAfter': pin(OUT / 'source-inputs-after.json'),
               'statusAfter': git('status', '--short')})
record['statusUnchanged'] = record['statusBefore'] == record['statusAfter']
record['verdict'] = 'PASS' if all(r['exitCode'] == 0 for r in record['commands']) and record['sourceBytesUnchanged'] and record['statusUnchanged'] else 'FAIL'
save()
print(json.dumps({'event': 'finished', 'verdict': record['verdict'], 'sourceBytesUnchanged': record['sourceBytesUnchanged'], 'statusUnchanged': record['statusUnchanged'], 'record': pin(OUT / 'execution.json')}), flush=True)
sys.exit(0 if record['verdict'] == 'PASS' else 1)
