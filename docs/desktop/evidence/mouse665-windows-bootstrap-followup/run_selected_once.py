from pathlib import Path
import datetime
import hashlib
import json
import os
import subprocess
import sys
import time

PROOF = Path('/workspace/scratch/45f4a6378df3/mouse65-windows-bootstrap-proof')
REPO = Path('/tmp/mouse65-windows-bootstrap-followup')
CODE = '779594141096fdf1bb4bb0eb25a88c1df71c2fe1'
ENV = dict(os.environ, GIT_OPTIONAL_LOCKS='0')

def digest(data):
    return {'size': len(data), 'sha256': hashlib.sha256(data).hexdigest()}

def save(name, value):
    data = (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()
    with (PROOF / name).open('xb') as stream:
        stream.write(data)
    return {'path': str(PROOF / name), **digest(data)}

def git(*args):
    return subprocess.check_output(['git', '-C', str(REPO), *args], env=ENV)

def inventory():
    assert git('rev-parse', 'HEAD').decode().strip() == CODE
    rows = []
    for row in git('ls-tree', '-r', '-z', CODE).split(b'\0'):
        if not row:
            continue
        header, raw_path = row.split(b'\t', 1)
        mode, kind, blob = header.decode().split()
        assert kind == 'blob'
        path = raw_path.decode()
        file = REPO / path
        data = os.readlink(file).encode() if mode == '120000' else file.read_bytes()
        actual_blob = hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()
        assert actual_blob == blob, path
        rows.append({'path': path, 'mode': mode, 'gitBlob': blob, **digest(data)})
    return rows

assert len(sys.argv) == 3, 'Pass the completed pre-execution peer path and its exact SHA256.'
peer_path = Path(sys.argv[1])
peer_bytes = peer_path.read_bytes()
assert hashlib.sha256(peer_bytes).hexdigest() == sys.argv[2]
peer_json = json.loads(peer_bytes)
# The peer verdict is reviewed by the author before invoking this one-shot runner.
# Preserve its exact bytes as authority; do not manufacture a test approval here.
assert peer_json and CODE in peer_bytes.decode()
handoff = json.loads((PROOF / 'pre-execution-handoff.json').read_text())
assert handoff['code']['commit'] == CODE and handoff['plannedSelectedTests'] == 2
for row in handoff['code']['paths']:
    assert digest((REPO / row['path']).read_bytes()) == {'size': row['size'], 'sha256': row['sha256']}
assert git('status', '--porcelain=v1') == b''
command = handoff['plannedCommand']
node_file = Path(command[0]).resolve()
node_pin = {'path': str(node_file), **digest(node_file.read_bytes())}
node_version = subprocess.run([command[0], '--version'], capture_output=True, env=ENV, check=True)
runtime = {'node': node_pin, 'nodeVersionStdout': node_version.stdout.decode(),
           'nodeVersionStderr': node_version.stderr.decode(), 'driverPython': sys.version,
           'platform': sys.platform}
before = inventory()
before_pin = save('execution-attempt1-inputs-before.json', before)
started = datetime.datetime.now(datetime.timezone.utc).isoformat()
start = {'schema': 'mouse65-bootstrap-test-start-v1', 'startedAt': started, 'code': CODE,
         'command': command, 'cwd': handoff['plannedCwd'], 'runtime': runtime,
         'preExecutionPeer': {'path': str(peer_path), **digest(peer_bytes)},
         'inputsBefore': before_pin, 'selectedTests': 2, 'nativeExecuted': False}
start_pin = save('execution-attempt1-start.json', start)
tick = time.monotonic_ns()
timed_out = False
try:
    result = subprocess.run(command, cwd=handoff['plannedCwd'], env=ENV,
                            capture_output=True, timeout=120)
    stdout, stderr, code = result.stdout, result.stderr, result.returncode
except subprocess.TimeoutExpired as error:
    timed_out = True
    stdout, stderr, code = error.stdout or b'', error.stderr or b'', None
elapsed = time.monotonic_ns() - tick
for name, data in [('bootstrap-selected.stdout.log', stdout), ('bootstrap-selected.stderr.log', stderr)]:
    with (PROOF / name).open('xb') as stream:
        stream.write(data)
after = inventory()
after_pin = save('execution-attempt1-inputs-after.json', after)
stable = before == after
status = git('status', '--porcelain=v1').decode()
record = {'schema': 'mouse65-bootstrap-selected-execution-v1', 'attempt': 1,
          'startedAt': started, 'finishedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
          'elapsedNanoseconds': elapsed, 'elapsedMilliseconds': elapsed / 1000000,
          'command': command, 'cwd': handoff['plannedCwd'], 'code': CODE, 'runtime': runtime,
          'exitCode': code, 'timedOut': timed_out, 'start': start_pin,
          'stdout': {'path': str(PROOF / 'bootstrap-selected.stdout.log'), **digest(stdout)},
          'stderr': {'path': str(PROOF / 'bootstrap-selected.stderr.log'), **digest(stderr)},
          'inputsBefore': before_pin, 'inputsAfter': after_pin,
          'inputCount': len(before), 'allInputsByteStable': stable, 'worktreeStatusAfter': status,
          'healthyOldTestsRequested': False, 'nativeExecuted': False,
          'sourceAccepted': False, 'publicationAllowed': False}
record_pin = save('execution-attempt1.json', record)
print(json.dumps({'execution': record_pin, 'exitCode': code, 'timedOut': timed_out,
                  'inputCount': len(before), 'allInputsByteStable': stable,
                  'stdout': record['stdout'], 'stderr': record['stderr'],
                  'elapsedMilliseconds': record['elapsedMilliseconds']}))
assert not timed_out and code == 0
assert stable and not status
