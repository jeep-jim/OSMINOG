from pathlib import Path
import datetime
import difflib
import hashlib
import json
import os
import re
import shlex
import subprocess

ROOT = Path('/workspace/scratch/45f4a6378df3/mouse65-peer-windows-bootstrap-followup')
REPO = '/tmp/mouse65-windows-bootstrap-followup'
COMMON = '/workspace/scratch/14a9143b77c0/OSMINOG/.git'
PROOF = Path('/workspace/scratch/45f4a6378df3/mouse65-windows-bootstrap-proof')
BASE = 'd2e90a439194ac4b3c171733987dfa965e6c92e3'
CODE = '779594141096fdf1bb4bb0eb25a88c1df71c2fe1'
TREE = 'c59544aaa3a34f6e5d24e63a413d9834fa0fa683'
MAC = '9d8fe7895ed98c2ee0d470c58e00d92c42f6f12e'
MAC_PARENT = '36e07f90ca31e780edf2c772bcaf922f32efccd6'
PATHS = ['desktop/mouse/extensions.js', 'desktop/mouse/index.html', 'desktop/mouse-extensions-ui.test.cjs', '.github/workflows/mouse-windows-ui65.yml']
ENV = {**os.environ, 'GIT_OPTIONAL_LOCKS': '0'}


def git(*args):
    return subprocess.check_output(['git', '-C', REPO, *args], env=ENV)


def cg(*args):
    return subprocess.check_output(['git', '--git-dir=' + COMMON, *args], env=ENV)


def pin(raw):
    return {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(), 'gitBlob': hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()}


def save(path, raw):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        assert path.read_bytes() == raw
    else:
        path.write_bytes(raw)


def leaf_map(ref):
    rows = git('ls-tree', '-r', '-z', ref).split(b'\0')
    out = {}
    for raw in rows:
        if not raw:
            continue
        spec, name = raw.split(b'\t', 1)
        mode, kind, sha = spec.decode().split()
        out[name.decode()] = {'mode': mode, 'type': kind, 'sha': sha}
    return out


assert not (ROOT / 'pre-execution-peer.json').exists()
head_before = git('rev-parse', 'HEAD').decode().strip()
status_before = git('status', '--porcelain=v1').decode()
assert head_before == CODE and status_before == ''
assert git('rev-parse', CODE + '^{tree}').decode().strip() == TREE
assert git('show', '-s', '--format=%P', CODE).decode().strip() == BASE
assert cg('show', '-s', '--format=%P', MAC).decode().strip() == MAC_PARENT
changed = git('diff-tree', '--no-commit-id', '--name-status', '-r', CODE).decode().splitlines()
assert sorted(changed) == sorted('M\t' + p for p in PATHS)
parent_map, code_map = leaf_map(BASE), leaf_map(CODE)
assert set(parent_map) == set(code_map)
assert all(parent_map[p] == code_map[p] for p in parent_map if p not in PATHS)
handoff_raw = (PROOF / 'pre-execution-handoff.json').read_bytes()
assert len(handoff_raw) == 5754 and pin(handoff_raw)['sha256'] == '77cc1d04a17f3c4b5463f70ae595a8ade50523bee191e713c6ed8059d7e2da04'
handoff = json.loads(handoff_raw)
assert handoff['code']['commit'] == CODE and handoff['testsExecuted'] is False
author_pins = {p['path']: p for p in handoff['code']['paths']}
own_pins = []
contents = {}
for path in PATHS:
    before, after = git('show', BASE + ':' + path), git('show', CODE + ':' + path)
    expected = author_pins[path]
    assert pin(after) == {'bytes': expected['size'], 'sha256': expected['sha256'], 'gitBlob': expected['gitBlob']}
    assert (Path(REPO) / path).read_bytes() == after
    save(ROOT / 'baseline' / path, before)
    save(ROOT / 'candidate' / path, after)
    contents[path] = (before, after)
    own_pins.append({'path': path, 'before': pin(before), 'candidate': pin(after), 'mode': code_map[path]['mode']})
assert sum(row['candidate']['bytes'] for row in own_pins) == 91407
actual_patch = git('diff', '--binary', BASE, CODE)
assert actual_patch == (PROOF / 'candidate.patch').read_bytes()
assert len(actual_patch) == 21001 and pin(actual_patch)['sha256'] == '7a59bb809ac844e6fbcd00bbb1ce179865df2075ef2751cdddf23c88f8ad539d'
save(ROOT / 'candidate.patch', actual_patch)

# Match the actual immutable Mac changed spans, then reverse just those spans
# to prove that every other Windows byte and prior assertion survives intact.
mac_bindings = []
new_test_block = None
for path in PATHS[:3]:
    before = cg('show', MAC_PARENT + ':' + path)
    after = cg('show', MAC + ':' + path)
    save(ROOT / 'mac-before' / path, before)
    save(ROOT / 'mac-after' / path, after)
    old_lines, new_lines = before.splitlines(keepends=True), after.splitlines(keepends=True)
    inverse = contents[path][1]
    deltas = []
    for tag, i, j, k, l in difflib.SequenceMatcher(None, old_lines, new_lines, autojunk=False).get_opcodes():
        if tag == 'equal':
            continue
        old_span, new_span = b''.join(old_lines[i:j]), b''.join(new_lines[k:l])
        assert new_span and inverse.count(new_span) == 1
        inverse = inverse.replace(new_span, old_span, 1)
        deltas.append({'kind': tag, 'oldSpan': pin(old_span), 'newSpan': pin(new_span), 'exactNewSpanOccursOnceInWindows': True})
        if path.endswith('mouse-extensions-ui.test.cjs') and tag == 'insert':
            assert new_test_block is None
            new_test_block = new_span
    assert inverse == contents[path][0]
    mac_bindings.append({'path': path, 'macBefore': pin(before), 'macAfter': pin(after), 'deltas': deltas, 'reverseOnlyMacSpansRestoresEntireWindowsParent': True})
assert new_test_block is not None and len(new_test_block) == 1932
assert pin(new_test_block)['sha256'] == '3b8ad56006e0a5e1c6e9b15fe2ec4c4df2bb058980b191f50304ed7ef2b76fbc'
assert new_test_block == (PROOF / 'ported-bootstrap-controls.cjs.txt').read_bytes()

before_workflow, after_workflow = contents[PATHS[3]]
added_argument = b'mouse-extensions-ui.test.cjs mouse-extensions.test.cjs '
assert before_workflow.count(b'mouse-extensions.test.cjs') == 0
assert after_workflow.count(added_argument) == 1
assert after_workflow.replace(added_argument, b'mouse-extensions-ui.test.cjs ', 1) == before_workflow
before_lines = [line.strip() for line in before_workflow.decode().splitlines() if 'node --test ' in line and 'mouse-extensions-ui.test.cjs' in line]
after_lines = [line.strip() for line in after_workflow.decode().splitlines() if 'node --test ' in line and 'mouse-extensions-ui.test.cjs' in line]
assert len(before_lines) == len(after_lines) == 1
before_tokens, after_tokens = shlex.split(before_lines[0]), shlex.split(after_lines[0])
assert after_tokens.count('mouse-extensions.test.cjs') == 1
assert [v for v in after_tokens if v != 'mouse-extensions.test.cjs'] == before_tokens
assert after_tokens[after_tokens.index('mouse-extensions-ui.test.cjs') + 1] == 'mouse-extensions.test.cjs'
assert 'mouse-web-store-manager.test.cjs' in before_tokens and 'mouse-web-store-manager.test.cjs' in after_tokens
assert b'node-version: \'22.23.5\'' in after_workflow
wrapper = git('show', CODE + ':desktop/mouse-extensions.test.cjs')
assert wrapper == git('show', BASE + ':desktop/mouse-extensions.test.cjs')

dependencies = []
for path in ['desktop/mouse/browser.js', 'desktop/mouse/browser.css', 'desktop/mouse/extensions.css', 'desktop/mouse-preload.cjs', 'desktop/mouse-main.cjs', 'desktop/mouse-extensions.cjs', 'desktop/mouse-extensions.test.cjs', 'desktop/mouse-664-extensions-smoke.cjs', 'desktop/mouse-665-windows-extensions-smoke.cjs', 'tools/mouse665-windows-common.py']:
    if path not in code_map:
        dependencies.append({'path': path, 'present': False, 'notRequiredByThisFourPathChange': True})
        continue
    raw = git('show', CODE + ':' + path)
    assert raw == git('show', BASE + ':' + path)
    save(ROOT / 'dependencies' / path, raw)
    dependencies.append({'path': path, 'present': True, **pin(raw), 'unchangedFromWindowsBase': True})

browser = (ROOT / 'dependencies/desktop/mouse/browser.js').read_text()
assert browser.index('createMouseExtensionsUI(') < browser.index('const initial=await N.init()') < browser.index('document.documentElement.dataset.private=String(m.privateMode)')
assert 'm.privateMode=initial.privateMode===true;' in browser
css = (ROOT / 'dependencies/desktop/mouse/browser.css').read_text()
assert '[hidden]{display:none!important}' in css
ext_css = (ROOT / 'dependencies/desktop/mouse/extensions.css').read_text()
assert 'html[data-private="true"] #mouse-extensions-tray{display:none!important}' in ext_css
candidate_js = contents[PATHS[0]][1].decode()
assert "const mac=['darwin','win32'].includes(N.platform);" in candidate_js
assert "const privateMode=()=>document.documentElement.dataset.private!=='false';" in candidate_js
assert "attributeFilter:['data-private','lang']" in candidate_js
assert "if(wasPrivate||!available)void run('state');" in candidate_js
assert "if(privateMode())return;if(busy)" in candidate_js
assert "if(privateMode()||modal.open)return;" in candidate_js

build_sources = []
seen = set()
pending = ['mouse665-windows-build.cjs']
while pending:
    name = pending.pop()
    if name in seen:
        continue
    seen.add(name)
    path = 'desktop/' + name
    raw = git('show', CODE + ':' + path)
    assert raw == git('show', BASE + ':' + path)
    save(ROOT / 'dependencies' / path, raw)
    text = raw.decode()
    build_sources.append({'path': path, **pin(raw), 'unchangedFromWindowsBase': True})
    pending += re.findall(r"require\(['\"]\./([^'\"]+build\.cjs)['\"]\)", text)
assert b"'mouse/**/*'" in (ROOT / 'dependencies/desktop/mouse-build.cjs').read_bytes()
common = (ROOT / 'dependencies/tools/mouse665-windows-common.py').read_text()
assert "'desktop', 'tools', 'shared'" in common and "'.github/workflows/mouse-windows-ui65.yml'" in common
assert "need(data['hashes'] == expected, 'installed runtime differs from every reviewed packaged source')" in common

records = []
for row in handoff['evidence']:
    path = Path(row['path'])
    raw = path.read_bytes()
    assert len(raw) == row['size'] and pin(raw)['sha256'] == row['sha256']
    records.append({'path': str(path), **pin(raw)})
head_after = git('rev-parse', 'HEAD').decode().strip()
status_after = git('status', '--porcelain=v1').decode()
assert head_after == head_before and status_after == status_before == ''
for path in PATHS:
    assert (Path(REPO) / path).read_bytes() == contents[path][1]
report = {
    'schema': 'mouse65-windows-bootstrap-pre-execution-peer-v1',
    'reviewer': '/root/windows_review',
    'completedAtUTC': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'verdict': 'SCOPED_PRE_EXECUTION_PASS_FOR_TWO_NEW_CONTROLS',
    'blockers': [],
    'code': {'commit': CODE, 'tree': TREE, 'soleParent': BASE, 'closedModifiedPaths': PATHS, 'totalChangedBytes': 91407, 'unchangedOtherLeaves': len(code_map) - 4, 'noAddedOrDeletedPaths': True},
    'freshMainRead': {'commit': '20ec404eb0a049f5f2ff0c1c9306d78cd52e27cf', 'method': 'GitHub read-only ref + full roadmap at the same SHA', 'localObjectInitiallyAbsent': True},
    'fourFullFiles': own_pins,
    'frozenMac': {'commit': MAC, 'parent': MAC_PARENT, 'bindings': mac_bindings},
    'testDelta': {'actualSameFactory': True, 'twoBlocksExactMac': pin(new_test_block), 'oldTestBodiesBytePreserved': True, 'fixtureChange': 'Only explicit privateMode:null omits data-private; prior default false and true fixture modes retain their exact old meaning.', 'coverage': ['unknown attribute: hidden, no extension IPC or actions', 'unknown to false: entry visible while real state promise remains pending, modal/loading state and completion', 'unknown to true: hidden, dialog closed, no state/action IPC'], 'platforms': ['darwin', 'win32']},
    'initializationBinding': {'factoryBeforeNativeInit': True, 'dataPrivateWrittenAfterActualNativeInitAndSettings': True, 'onlyLiteralFalseAdmitted': True, 'privateAndUnknownBlockedByAllExistingActionGuards': True, 'normalModeObserverStartsStateWithoutWaitingForStateCompletion': True, 'htmlHiddenHonoredByExistingImportantCSS': True},
    'windowsPreservation': {'allNonMacSpanBytesExact': True, 'platformDarwinAndWin32StillShared': True, 'allPriorWindowsMarkupAndNative75ControlsExact': True, 'backendCRXNativeHelpersAndReadersUnchanged': True, 'allOtherWorkflowBytesExact': True},
    'mandatorySelection': {'onlyAddedArgument': 'mouse-extensions.test.cjs', 'workingDirectory': 'desktop', 'relativePosition': 'immediately after mouse-extensions-ui.test.cjs', 'existingManagerSelectionRetained': True, 'existingWrapperFile': pin(wrapper), 'beforeArgv': before_tokens[:before_tokens.index('>')], 'afterArgv': after_tokens[:after_tokens.index('>')], 'hostedNode': '22.23.5', 'plannedLocalNode': '24.22.3'},
    'sourceAndPackageBinding': {'trackedDesktopAndExactWorkflowIncludedByExistingSourcePaths': True, 'indexAndExtensionsJSIncludedByInheritedMouseGlob': True, 'unchangedInstalledAsarAllSourceHashEquality': True, 'newSelectionEntryNeededOnlyForExistingWrapperTest': True, 'buildSources': build_sources},
    'unchangedDependencies': dependencies,
    'authorPreExecutionOriginalsRehashed': records,
    'authorInspectorFailures': 'Preserved original workflow-selector assertion and wrong-working-directory patch extraction; neither is a project test failure or code gate relaxation.',
    'reviewerReadLimitations': 'Initial local main lookup and independent-repo Mac lookup had missing Git objects. Main was read remotely and Mac was read from the retained common Git store; no objects/refs were imported or recreated.',
    'headBefore': head_before, 'headAfter': head_after, 'cleanBeforeAndAfter': True,
    'testsExecutedByReviewer': False,
    'nativeExecuted': False,
    'remoteMutations': False,
    'ownerWorktreeOrIndexModified': False,
    'sourceAccepted': False,
    'nativeAccepted': False,
    'publicationAccepted': False,
    'scope': 'Static approval only for the already-authorized one run of the two exact new bootstrap controls. Final execution/input preservation review remains pending.',
}
out = ROOT / 'pre-execution-peer.json'
out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({'report': str(out), **pin(out.read_bytes()), 'verdict': report['verdict'], 'code': CODE, 'testsExecutedByReviewer': False}, ensure_ascii=False))
