"""Read exact Git objects for the narrow Mac18-to-19 / Windows590 port matrix."""
import hashlib
import json
from pathlib import Path
import subprocess

REPO = Path('/mouse65-artifacts/source19-prep')
OUT = Path(__file__).resolve().parent
OLD = '2d9230e32e9f6a58782b0db0c313d2c172363121'
MAC = '2f76514f684e556b260f61ec2296831017306d2e'
WIN = '590ffcef4426a73d904ca66beedc3ec12a19218f'
PROOF = 'c270bf3543abe9863277e0d9625c29d5b7b82cf3'
def git(*args): return subprocess.check_output(['git', *args], cwd=REPO)
def blob(ref, name):
    result = subprocess.run(['git', 'show', ref + ':' + name], cwd=REPO, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return result.stdout if result.returncode == 0 else None
def sha(raw): return hashlib.sha256(raw).hexdigest()
def described(ref, name):
    raw = blob(ref, name)
    return None if raw is None else {'ref': ref, 'path': name, 'bytes': len(raw), 'sha256': sha(raw),
                                    'gitBlob': hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()}
def write(name, value):
    path = OUT / name
    with path.open('x', encoding='utf-8') as f: f.write(json.dumps(value, indent=2, ensure_ascii=False) + '\n')
    raw = path.read_bytes(); return {'path': str(path), 'bytes': len(raw), 'sha256': sha(raw)}

assert git('rev-parse', MAC + '^{tree}').decode().strip() == '09ccc9ca14f5e29d01e07505234a053a117533c6'
assert git('rev-parse', WIN + '^{tree}').decode().strip() == '96103092b6877a24a781d5657bb4ab994871d3ad'
changed = git('diff', '--name-only', OLD, MAC, '--', ':!docs', ':!MOUSE_BROWSER_ROADMAP.md').decode().splitlines()
assert len(changed) == 37
exact = {'desktop/mouse-extension-defaults.cjs', 'desktop/mouse-extensions.cjs', 'desktop/mouse-extensions.test.cjs', 'desktop/mouse/extension-defaults/google-translate.crx'}
conditional = {'desktop/mouse/extensions.js', 'desktop/mouse-extensions-ui.test.cjs', 'desktop/mouse-web-store-manager.cjs', 'desktop/mouse-web-store-manager.test.cjs'}
missing = {'desktop/mouse/room-tabs.css', 'desktop/mouse-room-tabs.test.cjs', 'tools/mouse-room-tabs-ui-check.cjs'}
rows = []
for name in changed:
    classification = 'already-exact' if name in exact else 'already-platform-adapted' if name in conditional else 'drawer-port-needed' if name in missing else 'Mac-specific-path-use-Windows-adapter'
    row = {'path': name, 'classification': classification, 'oldMac': described(OLD, name), 'finalMac': described(MAC, name), 'windows590': described(WIN, name)}
    if name in exact: assert row['finalMac']['sha256'] == row['windows590']['sha256']
    rows.append(row)

normalization = [(':root:is([data-platform=darwin],[data-platform=win32])', ':root[data-platform=darwin]'),
                 ("['darwin','win32'].includes(platform)", "platform==='darwin'"),
                 ("['darwin','win32'].includes(N.platform)", "N.platform==='darwin'")]
normalized = []
for name in ('desktop/mouse/extensions.js', 'desktop/mouse/extensions.css', 'desktop/mouse-web-store-manager.cjs', 'desktop/mouse/start.css', 'desktop/mouse/start-icons.js'):
    mac, win = blob(MAC, name).decode(), blob(WIN, name).decode()
    normalized_win = win; replacements = []
    for before, after in normalization:
        count = normalized_win.count(before)
        if count: replacements.append({'from': before, 'to': after, 'count': count})
        normalized_win = normalized_win.replace(before, after)
    assert normalized_win == mac and replacements
    normalized.append({'path': name, 'mac': described(MAC, name), 'windows': described(WIN, name), 'explicitPlatformNormalizations': replacements, 'exactAfterNormalization': True})
assert blob(WIN, 'desktop/mouse/index.html').replace(b'<title>Mouse</title>', b'<title>Mouse Browser</title>') == blob(MAC, 'desktop/mouse/index.html')
assert blob(WIN, 'desktop/mouse/start.js') == blob(MAC, 'desktop/mouse/start.js')
for name in ('desktop/mouse/start.css', 'desktop/mouse/start.js', 'desktop/mouse/start-icons.js', 'tools/mouse-start-ui-check.cjs'):
    assert blob(OLD, name) == blob(MAC, name)
ui_test = blob(WIN, 'desktop/mouse-extensions-ui.test.cjs').decode()
assert 'extensions entry waits for bootstrap privacy classification' in ui_test and 'extensions entry remains closed when bootstrap classifies the shell as private' in ui_test
assert "for(const platform of ['darwin','win32'])" in ui_test

baseline_path = Path('/mouse65-artifacts/source19-windows-grid-peer-review/baseline-80-binding.json')
baseline = json.loads(baseline_path.read_bytes()); runtime = []
for item in baseline['embeddedRuntimeSixVerified']:
    name, expected = item['path'], item['requiredEmbedded']
    actual = described(WIN, name)
    assert actual['bytes'] == expected['bytes'] and actual['sha256'] == expected['sha256'] and actual['gitBlob'] == expected['blob']
    runtime.append({'path': name, 'windows590': actual, 'required04250': expected, 'exact': True})
assert len(runtime) == 6
proof_paths = ('desktop/mouse-665-windows-gesture-smoke.cjs', 'desktop/mouse-665-windows-owner.test.cjs',
               'tools/mouse665-windows-gestures-evidence.py', 'tools/test_mouse665_windows_owner_evidence.py')
proof_rows = [{'path': name, 'windows590': described(WIN, name), 'approvedWindowsProof': described(PROOF, name)} for name in proof_paths]
assert all(row['windows590']['sha256'] != row['approvedWindowsProof']['sha256'] for row in proof_rows)
peer = Path('/mouse65-artifacts/source19-windows-grid-peer-review/receipt-c270-approved.json')
assert sha(peer.read_bytes()) == '95cca5560c1185ec7756970d789c7e5e5d98305d968d068f34ff33d1ad1fc878'

room_css = blob(WIN, 'desktop/mouse/room-tabs.css').decode()
assert 'backdrop-filter:none' not in room_css
generic = blob(WIN, 'desktop/mouse/mac-polish.css').decode()
assert 'backdrop-filter:blur(14px) saturate(1.15)' in generic and 'backdrop-filter:blur(22px) saturate(1.15)' in generic
html = blob(WIN, 'desktop/mouse/index.html').decode()
assert 'href="mac-polish.css"' in html and 'href="room-tabs.css"' in html
driver = blob(WIN, 'tools/mouse-room-tabs-ui-check.cjs').decode()
reader = blob(WIN, 'tools/mouse665-windows-renderer-evidence.py').decode()
assert all(token not in driver for token in ('drawerSurfaceReadback', 'drawerSurfaces', 'drawerMembership'))
assert all(token not in reader for token in ('drawerSurfaces', 'drawerMembership', 'drawer_controls'))
assert '125.5 <= gap <= 134' in reader
capacity = blob(WIN, 'desktop/mouse-665-windows-room-capacity-smoke.cjs').decode()
assert 'newIds=value.ids.filter(id=>!before.ids.includes(id))' in capacity and 'newIds.length===1&&value.classic===newIds[0]' in capacity
assert "nativeInput.testKey('CTRL+T')" in capacity
retained_mac = blob(WIN, 'desktop/mouse-660-ui-smoke.cjs').decode()
assert "assert.equal(process.platform,'darwin')" in retained_mac and '.room-tab-row:last-child' in retained_mac
extension_helper = blob(WIN, 'desktop/mouse-665-windows-extensions-smoke.cjs').decode()
extension_reader = blob(WIN, 'tools/mouse665-windows-controls-evidence.py').decode()
assert 'defaultGoogle' in extension_helper and 'translationVerified:false' in extension_helper and 'liveStoreDownloadVerified:false' in extension_helper
assert 'def verify_default_google(' in extension_reader and "verify_default_google(extension.get('defaultGoogle')" in extension_reader

extras = sorted(set([row['path'] for row in normalized] + [item['path'] for item in runtime] + list(proof_paths) +
                    ['desktop/mouse/index.html', 'desktop/mouse/mac-polish.css', 'desktop/mouse/room-tabs.js', 'desktop/mouse/start.js',
                     'tools/mouse-start-ui-check.cjs', 'tools/mouse665-windows-renderer-evidence.py', 'tools/mouse665-windows-renderer-shared.py',
                     'desktop/mouse-665-windows-extensions-smoke.cjs', 'tools/mouse665-windows-controls-evidence.py',
                     'desktop/mouse-665-windows-room-capacity-smoke.cjs', 'tools/mouse665-windows-room-capacity-evidence.py',
                     'tools/mouse665-windows-common.py', 'desktop/mouse-windows-input.cjs', 'tools/mouse665-windows-account-upgrade.py',
                     'tools/mouse665-windows-account-upgrade-evidence.py', 'tools/mouse665-windows-update-button.cjs']))
source_map = write('source-map.json', {'scope': 'Only 37 Mac18-to-19 changed code/asset paths and named Windows counterparts; no full 73-file common-runtime audit',
                                     'oldMac': OLD, 'finalMac': MAC, 'windows': WIN, 'changes': rows,
                                     'namedCounterparts': [{'path': name, 'mac': described(MAC, name), 'windows590': described(WIN, name)} for name in extras]})
port_map = write('normalized-ports.json', {'rows': normalized, 'indexHTMLDifferenceOnly': '<title>Mouse Browser</title> -> <title>Mouse</title>',
                                        'bootstrapUnknownPrivacyTestsPresentForBothPlatforms': True, 'startJSExact': True, 'startFeatureUnchangedMac18To19': True})
runtime_map = write('same-room-dependencies.json', {'baselinePeer': {'path': str(baseline_path), 'sha256': sha(baseline_path.read_bytes())},
                        'runtimeSix': runtime, 'proofNeedsSeparateIntegration': proof_rows,
                        'approvedProofPeer': {'path': str(peer), 'sha256': sha(peer.read_bytes())},
                        'rule': 'Use cumulative590 runtime as the Windows base. d7/c270 are the four-file proof handoff plus evidence, not a replacement product snapshot.'})
report = {'schema': 1, 'decision': 'NARROW_PORT_MATRIX_WITH_DRAWER_AND_PROOF_INTEGRATION_PENDING',
          'scope': 'Read-only exact Git source review; no suites, checkout/index/ref/activation changes',
          'oldMac': OLD, 'finalMac': MAC, 'windowsBase': WIN, 'windowsTree': git('rev-parse', WIN+'^{tree}').decode().strip(),
          'sharedMergeBase': git('merge-base', WIN, MAC).decode().strip(),
          'changedMacPaths': 37, 'classificationCounts': {'alreadyExact': 4, 'alreadyPlatformAdapted': 4, 'drawerSharedPathsNeedPort': 3, 'MacSpecificPathsUseWindowsAdapters': 26},
          'conclusions': [
              'Default Translate backend/default descriptor/CRX/backend tests are byte-exact; plugin UI/styles/store manager match after only explicit platform selector normalization.',
              'Windows bootstrap unknown-private admission is present; index HTML differs only in the product title, preserving the entry and initial hidden state.',
              'Missing product port: both the opaque room drawer root and its button/select controls lack backdrop-filter:none and prefixed reset; loaded shared CSS still defines dialog22/button14 blur.',
              'Missing verification port: Windows room driver/readers lack four theme drawer surfaces, exact three-card membership/control completeness and ordinary-control contrast witnesses. Preserve Windows renderer marker, full raw source closure and its reserved control gap.',
              'The six runtime04250 dependency files already match590 exactly. Four accepted Windows proof files at c270 differ from590 and require separate integration; peer approval is referenced, not repeated.',
              'Mac sole-created-tab close witness is a Mac-installed adapter change. Windows capacity already chooses the one actual new ID and uses Ctrl+T; the remaining last-child text belongs to a Darwin-only legacy helper.',
              'Mac Keychain closed admission, predecessor64 avatar diagnostics, CGEvent/AppKit helpers and Mac source/workflow metadata are not replacements for Windows owned-process/User32/upgrade/capture adapters.',
              'The new-tab start code is unchanged in Mac18-to19; Windows retains exact start.js and platform-only start CSS/icon differences with an explicit win32 renderer driver.'
          ],
          'integrationBoundary': 'Root/native peer own full merge-tree/conflict audit. This matrix proves selected source equality and missing port scope, not a clean merge or a ready Windows candidate.',
          'files': [source_map, port_map, runtime_map],
          'limits': ['No actual Windows or Mac runtime, Chromium render, OS input, package, native gate or publisher acceptance was performed.',
                     'No full audit of all historical Windows/common differences; only the new Mac37 paths and explicitly named dependencies/counterparts were inspected.',
                     'Default Translate helper distinguishes installed packaged-extension behavior from real translation and live Store downloads; those runtime claims remain pending.']}
print(json.dumps(write('receipt.json', report), indent=2))
