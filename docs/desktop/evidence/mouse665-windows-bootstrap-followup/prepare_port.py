from pathlib import Path
import hashlib
import json
import os
import shlex
import subprocess

REPO = Path('/tmp/mouse65-windows-bootstrap-followup')
PROOF = Path('/workspace/scratch/45f4a6378df3/mouse65-windows-bootstrap-proof')
COMMON = '/workspace/scratch/14a9143b77c0/OSMINOG/.git'
BASE = 'd2e90a439194ac4b3c171733987dfa965e6c92e3'
MAC = '9d8fe7895ed98c2ee0d470c58e00d92c42f6f12e'
MAC_PARENT = '36e07f90ca31e780edf2c772bcaf922f32efccd6'
PATHS = ['desktop/mouse/extensions.js', 'desktop/mouse/index.html',
         'desktop/mouse-extensions-ui.test.cjs', '.github/workflows/mouse-windows-ui65.yml']
ENV = dict(os.environ, GIT_OPTIONAL_LOCKS='0')

def git(repo, *args):
    return subprocess.check_output(['git', '--git-dir=' + repo, *args], env=ENV)

def pin(data):
    return {'size': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
            'gitBlob': hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()}

def save(relative, data):
    path = PROOF / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        assert path.read_bytes() == data, path
        return
    path.write_bytes(data)

original = {p: git(COMMON, 'show', BASE + ':' + p) for p in PATHS}
mac_before = {p: git(COMMON, 'show', MAC_PARENT + ':' + p) for p in PATHS[:3]}
mac_after = {p: git(COMMON, 'show', MAC + ':' + p) for p in PATHS[:3]}
for p in PATHS:
    save('original-windows/' + p, original[p])
for p in PATHS[:3]:
    save('original-mac/' + p, mac_before[p])
    save('frozen-mac/' + p, mac_after[p])

changes = {
    PATHS[0]: [(b" const privateMode=()=>document.documentElement.dataset.private==='true';",
                b" // Shell privacy is classified asynchronously after this controller is created.\n"
                b" // Admit only a known normal scope; loading extension state is independent.\n"
                b" const privateMode=()=>document.documentElement.dataset.private!=='false';")],
    PATHS[1]: [(b'<div id="mouse-extensions-tray">', b'<div id="mouse-extensions-tray" hidden>')],
    PATHS[2]: [(b"dataset:{private:String(privateMode)}", b"dataset:privateMode===null?{}:{private:String(privateMode)}")],
    PATHS[3]: [(b'mouse-extensions-ui.test.cjs ', b'mouse-extensions-ui.test.cjs mouse-extensions.test.cjs ')],
}
begin = b"test('extensions entry waits for bootstrap privacy classification before showing normal loading UI',"
end = b"test('extensions entry remains visible and opens while the initial state is still loading on Mac and Windows',"
mac_test = mac_after[PATHS[2]]
assert mac_test.count(begin) == 1 and mac_test.count(end) == 1
block = mac_test[mac_test.index(begin):mac_test.index(end)]
assert block.count(b'\ntest(') == 1
changes[PATHS[2]].append((end, block + end))

candidate = {}
rows = []
for path in PATHS:
    data = original[path]
    for before, after in changes[path]:
        assert data.count(before) == 1, (path, before)
        data = data.replace(before, after, 1)
    reverse = data
    for before, after in reversed(changes[path]):
        assert reverse.count(after) == 1, (path, after)
        reverse = reverse.replace(after, before, 1)
    assert reverse == original[path], path
    if path in mac_before:
        ported_mac = mac_before[path]
        for before, after in changes[path]:
            assert ported_mac.count(before) == 1
            ported_mac = ported_mac.replace(before, after, 1)
        assert ported_mac == mac_after[path], path
    candidate[path] = data
    assert (REPO / path).read_bytes() in (original[path], data), path
    (REPO / path).write_bytes(data)
    rows.append({'path': path, 'before': pin(original[path]), 'after': pin(data),
                 'reverseToWholeWindowsParent': True,
                 'semanticDeltaExactlyFrozenMac': path in mac_before})

wf_before = original[PATHS[3]].decode().splitlines()
wf_after = candidate[PATHS[3]].decode().splitlines()
commands_before = [x.strip() for x in wf_before if x.strip().startswith('node --test ') and 'mouse-extensions-ui.test.cjs' in x]
commands_after = [x.strip() for x in wf_after if x.strip().startswith('node --test ') and 'mouse-extensions-ui.test.cjs' in x]
assert len(commands_before) == len(commands_after) == 1
argv_before = shlex.split(commands_before[0]); argv_after = shlex.split(commands_after[0])
assert 'mouse-extensions.test.cjs' not in argv_before
assert argv_after.count('mouse-extensions.test.cjs') == 1
assert argv_after.index('mouse-extensions.test.cjs') == argv_after.index('mouse-extensions-ui.test.cjs') + 1
assert [x for x in argv_after if x != 'mouse-extensions.test.cjs'] == argv_before
assert (REPO / 'desktop/mouse-extensions.test.cjs').is_file()

save('mac-three-file.patch', git(COMMON, 'diff', '--binary', MAC_PARENT, MAC, '--', *PATHS[:3]))
save('candidate.patch', subprocess.check_output(['git', '-C', str(REPO), 'diff', '--binary', BASE, '--', *PATHS], env=ENV))
save('ported-bootstrap-controls.cjs.txt', block)
manifest = {
    'schema': 'mouse65-windows-bootstrap-port-draft-v1', 'base': BASE, 'mac': MAC,
    'macParent': MAC_PARENT, 'mainOwnership': '20ec404eb0a049f5f2ff0c1c9306d78cd52e27cf',
    'repo': str(REPO), 'closedPaths': rows, 'newControlsExactlyMacBytes': pin(block),
    'wholeParentRestoredByReversingOnlyPort': True,
    'existingWindowsPlatformArtworkNativeControlsPreserved': True,
    'workflow': {'beforeCommand': commands_before[0], 'afterCommand': commands_after[0],
                 'beforeArgv': argv_before, 'afterArgv': argv_after,
                 'onlyAddedExistingWrapperArgument': True,
                 'allOtherWorkflowBytesPreservedByReverse': True},
    'testsExecuted': False, 'sourceAccepted': False, 'nativeAccepted': False,
    'publicationAllowed': False,
}
save('pre-execution-manifest.json', (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode())
print(json.dumps({'files': rows, 'controls': pin(block),
                  'manifest': pin((PROOF / 'pre-execution-manifest.json').read_bytes()),
                  'patch': pin((PROOF / 'candidate.patch').read_bytes())}, ensure_ascii=False))
