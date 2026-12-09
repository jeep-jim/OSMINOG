#!/usr/bin/env python3
"""Bounded independent source/component review. No browser/native/suite execution."""
import ast
import copy
import hashlib
import importlib.util
import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.dont_write_bytecode = True
TREE = Path('/mouse65-artifacts/source19-windows-drawer-port')
OUT = Path(__file__).resolve().parent
HEAD = '3add68e1b90515f41b6977bd1b5699eb2d1a64f7'
PARENT = '590ffcef4426a73d904ca66beedc3ec12a19218f'
EXPECTED_TREE = '89b86fe15202b674d5f0029497b1062ba6729837'
MAC = 'a0afd7136cccd631827d88bf97fd207eef27f725'
DOCS = 'docs/desktop/evidence/mouse665-windows-drawer-controls/'

def git(*args):
    return subprocess.check_output(['git', *args], cwd=TREE)

def file_bytes(name, ref=None):
    return git('show', ref + ':' + name) if ref else (TREE / name).read_bytes()

def identity(raw):
    return {'size': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}

def load(name):
    spec = importlib.util.spec_from_file_location('peer_' + name.replace('-', '_').replace('.', '_'), TREE / 'tools' / name)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

def functions(raw):
    text = raw.decode()
    return {node.name: ast.get_source_segment(text, node) for node in ast.parse(text).body
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))}

def block(text, start, end):
    return text[text.index(start):text.index(end, text.index(start))]

def save(name, value):
    raw = (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()
    (OUT / name).write_bytes(raw)
    return identity(raw)

assert git('rev-parse', 'HEAD').decode().strip() == HEAD
assert git('rev-parse', 'HEAD^{tree}').decode().strip() == EXPECTED_TREE
assert git('rev-list', '--parents', '-n', '1', HEAD).decode().split() == [HEAD, PARENT]
assert git('status', '--porcelain') == b''
changed = git('diff', '--name-only', PARENT, HEAD).decode().splitlines()
code = [name for name in changed if not name.startswith('docs/')]
assert len(code) == 9 and len(changed) == 21
assert all(name.startswith(DOCS) for name in changed if name.startswith('docs/'))
assert all(line.startswith('A\t') for line in git('diff', '--name-status', PARENT, HEAD, '--', DOCS).decode().splitlines())

authored = json.loads(file_bytes(DOCS + 'receipt.json'))
closure = json.loads(file_bytes(DOCS + 'closure.json'))
doc_map = {}
for name in changed:
    raw = file_bytes(name)
    assert raw == file_bytes(name, HEAD)
    if name.startswith(DOCS):
        doc_map[name] = identity(raw)
for name, expected in authored['files'].items():
    assert identity(file_bytes(DOCS + name)) == expected
assert identity(file_bytes(DOCS + 'receipt.json')) == {'size': 2488, 'sha256': '8c3ea651c35f5805e65279d7d456548da64a9fa2e9393f35b6bb5df72af31d25'}
assert file_bytes(DOCS + 'original-parity-gap.json') == Path('/mouse65-artifacts/source19-windows-port-review/receipt.json').read_bytes()

source_map = {}
for name in code:
    row = {'before': identity(file_bytes(name, PARENT)), 'after': identity(file_bytes(name))}
    assert row == {key: closure['sourceMap'][name][key] for key in ('before', 'after')}
    source_map[name] = row
for name, expected in closure['unchangedAdapterPixelWorkflowSha256'].items():
    raw = file_bytes(name)
    assert raw == file_bytes(name, PARENT) and identity(raw)['sha256'] == expected
    source_map[name] = {'unchanged': identity(raw)}

function_closure = {}
for name, permitted in [('tools/mouse665-windows-fullscreen-evidence.py', {'drawer', 'verify'}),
                        ('tools/mouse665-windows-renderer-evidence.py', {'verify_rooms'})]:
    before, after = functions(file_bytes(name, PARENT)), functions(file_bytes(name))
    assert set(before) <= set(after)
    changed_funcs = {key for key in before if before[key] != after[key]}
    assert changed_funcs == permitted
    function_closure[name] = {'unchanged': sorted(set(before) - changed_funcs),
                              'changed': sorted(changed_funcs), 'new': sorted(set(after) - set(before))}

css_name = 'desktop/mouse/room-tabs.css'
css = file_bytes(css_name).decode()
rules = [':root[data-platform=win32] #room-tabs-panel{backdrop-filter:none;-webkit-backdrop-filter:none}\n',
         ':root[data-platform=win32] #room-tabs-panel :is(button,select){backdrop-filter:none;-webkit-backdrop-filter:none}\n']
for rule in rules:
    assert css.count(rule) == 1
    css = css.replace(rule, '')
assert css.encode() == file_bytes(css_name, PARENT)

native_path = 'desktop/mouse-665-windows-fullscreen-smoke.cjs'
native, old_native = (file_bytes(native_path, ref).decode() for ref in (None, PARENT))
assert native[:native.index('function drawerReadback(){')] == old_native[:old_native.index('function drawerReadback(){')]
scenario = native[native.index('module.exports=async function fullscreenSmoke'):]
added = "  const drawerExpectedIds=facts.tabs.hundred.tabs.map(tab=>tab.id).filter(id=>!Object.values(drag.placed.slots).includes(id));assert.equal(drawerExpectedIds.length,88);assert.ok(drawerExpectedIds.every(id=>hundredPages.has(id)));\n"
assert scenario.count(added) == 1
scenario = scenario.replace(added, '')
for value in ('before', 'end'):
    old = 'assertDrawer(facts.sidebar.' + value + ');'
    new = 'assertDrawer(facts.sidebar.' + value + ',drawerExpectedIds);'
    assert scenario.count(new) == 1
    scenario = scenario.replace(new, old)
added_after = 'assertDrawer(facts.sidebar.after,drawerExpectedIds.filter(id=>id!==last.id));'
assert scenario.count(added_after) == 1
scenario = scenario.replace(added_after, '')
assert scenario == old_native[old_native.index('module.exports=async function fullscreenSmoke'):]

node_path = 'desktop/mouse-room-tabs.test.cjs'
assert file_bytes(node_path).startswith(file_bytes(node_path, PARENT))
driver_path = 'tools/mouse-room-tabs-ui-check.cjs'
driver = file_bytes(driver_path).decode()
mac_driver = file_bytes(driver_path, MAC).decode()
probe = block(driver, 'async function drawerSurfaceReadback(page,expectedIds){', 'async function drawerScrollReadback')
assert probe == block(mac_driver, 'async function drawerSurfaceReadback(page,expectedIds){', 'async function drawerScrollReadback')
assert identity(probe.encode())['sha256'] == closure['sharedProbeExactMacA0BytesSha256']

R = load('mouse665-windows-renderer-evidence.py')
F = load('mouse665-windows-fullscreen-evidence.py')
C = load('mouse665-windows-common.py')
renderer_map = R.source_map(TREE)
assert renderer_map == json.loads(file_bytes(DOCS + 'renderer-source-map.json'))
node_exports = json.loads(subprocess.check_output(['node', '-e',
    "const r=require('./tools/mouse665-windows-renderer.cjs');console.log(JSON.stringify({extras:r.EXTRA_SOURCES,source:r.sourceFiles()}));"], cwd=TREE))
assert node_exports['extras'] == R.EXTRA_SOURCES and node_exports['source'] == renderer_map
source_paths, packaged = C.source_paths(TREE), C.packaged_source_files(TREE)
assert (len(source_paths), len(packaged), len(renderer_map)) == (2202, 622, 309)
for name in code:
    assert name in source_paths
    assert (name in packaged) == closure['sourceMap'][name]['packagedRuntime']
    assert (name in renderer_map) == closure['sourceMap'][name]['rendererBound']
assert R.ROOM_CASES == closure['roomCaseOrder'] and len(R.ROOM_CASES) == 20
old_tree = ast.parse(file_bytes('tools/mouse665-windows-renderer-evidence.py', PARENT).decode())
old_room = {}
for node in old_tree.body:
    if isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name) and node.targets[0].id in ('ROOM_BASE_CASES', 'ROOM_CAPACITY_CASES'):
        old_room[node.targets[0].id] = ast.literal_eval(node.value)
assert R.ROOM_CASES == old_room['ROOM_CAPACITY_CASES'] + old_room['ROOM_BASE_CASES']
assert '125.5 <= gap <= 134' in functions(file_bytes('tools/mouse665-windows-renderer-evidence.py'))['verify_rooms']
assert F.CASES == ('website', 'video-escape', 'design-in-window-fullscreen', 'design-in-pane-fullscreen')

# Direct pure component controls only; no unittest suite, browser, or native input.
N = load('test_mouse665_windows_owner_evidence.py')
T = load('test_mouse665_windows_renderer_evidence.py')
component = {'scope': 'synthetic direct component-reader calls only', 'actualNative': False, 'actualChromium': False, 'cases': []}

def result(name, call, expected_error=None):
    try:
        value = call()
    except ValueError as exc:
        assert expected_error is not None and expected_error in str(exc)
        component['cases'].append({'case': name, 'accepted': False, 'error': str(exc)})
    else:
        assert expected_error is None
        component['cases'].append({'case': name, 'accepted': True})
        return value

value = T.renderer_drawer_fixture(TREE)
binding = {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'}
positive = result('renderer exact three cards in four states', lambda: R.verify_room_drawer(value, TREE, binding))
assert positive['controlCounts'] == [12, 12, 12, 12]
empty = copy.deepcopy(value)
for row in empty['reports'][1]['drawerSurfaces']:
    row['rowIds'] = []
    row['controls']['items'] = row['controls']['items'][:3]
result('renderer coherent removal of all cards and row controls', lambda: R.verify_room_drawer(empty, TREE, binding), 'all three exact outside cards')

native_value = json.loads(file_bytes(DOCS + 'synthetic-drawer.json'))
expected_ids = [str(index) for index in range(12)]
assert len(result('native component exact twelve-card synthetic fixture', lambda: F.drawer(native_value, expected_ids))[1]) == 12
omitted = copy.deepcopy(native_value)
omitted['rows'].pop()
del omitted['controls']['items'][-3:]
result('native coherent last-card and three-control removal while old >10 condition still holds', lambda: F.drawer(omitted, expected_ids), 'every actual outside identity')

# Preserve author log claims as authored executions, not newly rerun tests.
logs = {name: file_bytes(DOCS + name).decode() for name in
        ('focused-node.log', 'focused-python.log', 'final-css-scope.log', 'final-shared-probe.log')}
assert all('fail 0' in logs[name] and 'skipped 0' in logs[name] for name in ('focused-node.log', 'final-css-scope.log', 'final-shared-probe.log'))
assert 'pass 5' in logs['focused-node.log'] and 'Ran 5 tests' in logs['focused-python.log'] and logs['focused-python.log'].rstrip().endswith('OK')
assert 'pass 1' in logs['final-css-scope.log'] and 'pass 1' in logs['final-shared-probe.log']

assert git('status', '--porcelain') == b''
assert git('rev-parse', 'HEAD').decode().strip() == HEAD
artifacts = {'source-map.json': save('source-map.json', source_map),
             'original-evidence-map.json': save('original-evidence-map.json', doc_map),
             'component-controls.json': save('component-controls.json', component)}
receipt = {
    'schema': 1, 'status': 'SCOPED_APPROVE', 'reviewedAtUTC': datetime.now(timezone.utc).isoformat(),
    'head': HEAD, 'tree': EXPECTED_TREE, 'soleParent': PARENT, 'worktree': str(TREE), 'cleanBeforeAndAfter': True,
    'scope': 'Frozen Windows drawer port only; integration union with Mac19 remains a separate review',
    'changedCodePaths': code, 'addedEvidencePaths': [name for name in changed if name.startswith('docs/')],
    'originalAuthorReceipt': identity(file_bytes(DOCS + 'receipt.json')), 'originalEvidenceHashesChecked': 12,
    'sourceCounts': {'all': len(source_paths), 'packaged': len(packaged), 'renderer': len(renderer_map)},
    'sourceClosure': {'allNineChangedPathsBound': True, 'bothRendererMapsExact': True,
                      'bothExtraSourcesListsExact': True, 'newDependencies': closure['newRendererDependencies']},
    'product': {'onlyTwoWindowsPanelAndControlCssRules': True, 'ordinarySharedMaterialBytesUnchanged': True},
    'expectedRenderer': {'ids': ['fixture-new-1', 'room-a-extra-1', 'room-a-extra-3'], 'states': positive['states'],
                         'controlsPerState': positive['controlCounts'], 'independentPriorHostModelLedgerRequired': True},
    'expectedNative': {'source': '100 actual header identities minus 12 actually placed slots, each in native identitiesBefore',
                       'cardCounts': [88, 88, 87], 'allExistingNativeIdsRetainedExceptTheOneNativeClosedId': 'unchanged existing identity checks; the entire native ledger is retained without imposing a 100-ID total'},
    'retained': {'nativeScenarioReverseDiffExact': True, 'nativeTransitions': 4, 'nativeCaptures': 8,
                 'rendererCases': 20, 'windowsHeaderRightGap': [125.5, 134], 'user32PixelsAndDeadlineCodeUnchanged': True,
                 'oldSharedNodeTestPrefixExact': True, 'sharedSurfaceReadbackExactMacA0': identity(probe.encode()),
                 'readerFunctions': function_closure},
    'authorExecutionLogsVerified': {'uniqueNode': 5, 'uniquePython': 5, 'finalDeltaNodeExecutions': 2,
                                   'fail': 0, 'skip': 0, 'reviewerRepeatedSuites': 0},
    'reviewerComponentCalls': {'positive': 2, 'negative': 2, 'testData': 'synthetic'},
    'limits': ['No actual Chromium or installed Windows execution by this review',
               'No native pixel acceptance, source activation, publication or runtime mutation',
               'Do not replace shared Mac19 producer/test files wholesale; retain both platform additions when integrating',
               'The actual OS control and screenshot gates still must pass on the final integrated Windows source'],
    'artifacts': artifacts, 'reviewScript': identity(Path(__file__).read_bytes())
}
final = save('receipt.json', receipt)
print(json.dumps({'status': receipt['status'], 'receipt': str(OUT / 'receipt.json'), **final, 'componentCases': component['cases']}, ensure_ascii=False, indent=2))
