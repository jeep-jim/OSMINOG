#!/usr/bin/env python3
"""Read immutable local Git/evidence; write only this static peer snapshot."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import subprocess

ROOT = Path(__file__).resolve().parent
REPO = Path('/workspace/scratch/45f4a6378df3/mouse65-windows-tone-upgrade')
RAW = Path('/tmp/mouse65-source16-notebook-failure/files/native-menu-capture65.json')
SOURCE = 'a72dcbd306abd3969b5366917fdba0dd3cb436fd'
OBSERVER = '5f5f3ae9b9e48108b32d4b14e1a0e2809690d3ee'
INTEGRATED = '037be56306354b29fd3c73175d2f9bc1c8a9c2cc'
PRODUCER = 'desktop/mouse-665-native-menu-capture-smoke.cjs'
TEST = 'desktop/mouse-665-native-capture-priority.test.cjs'

def git(*args):
    return subprocess.check_output(['git', '--no-optional-locks', *args], cwd=REPO)

def identity(data):
    return {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}

def artifact(name, data):
    p = ROOT / name
    if p.exists():
        raise RuntimeError('Refuse overwrite: ' + str(p))
    p.write_bytes(data)
    return {'path': str(p), **identity(data)}

def encoded(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode('utf-8')

started = datetime.now(timezone.utc).isoformat()
source_rows = []
source_bytes = {}
excerpts = []
scopes = {
    'desktop/mouse-665-notebook-smoke.cjs': [(24, 34), (158, 166)],
    'desktop/mouse-665-capture-preservation-smoke.cjs': [(1, 8), (152, 162)],
    'desktop/mouse-main.cjs': [(282, 293)],
    'desktop/mouse-native-menu.mm': [(187, 208), (554, 577)],
    'desktop/mouse-native/test-escape-observer.h': [(17, 30)],
    'desktop/mouse-native/capture-priority-policy.h': [(1, 32)],
    'desktop/mouse-native/capture-priority-napi.h': [(1, 134)],
    'desktop/mouse-global-capture.cjs': [(6, 16), (50, 83), (91, 177)],
    PRODUCER: [(1, 75)],
}
for p, ranges in scopes.items():
    b = git('show', SOURCE + ':' + p)
    source_bytes[(SOURCE, p)] = b
    pin = {'commit': SOURCE, 'path': p, 'blob': git('rev-parse', SOURCE + ':' + p).decode().strip(), **identity(b)}
    source_rows.append(pin)
    lines = b.decode('utf-8').splitlines(keepends=True)
    for first, last in ranges:
        text = ''.join(lines[first-1:last])
        excerpts.append({'source': pin, 'firstLine': first, 'lastLine': min(last, len(lines)), 'text': text})

observer_pins = []
for commit in (SOURCE, OBSERVER, INTEGRATED):
    for p in (PRODUCER, TEST):
        b = git('show', commit + ':' + p)
        source_bytes[(commit, p)] = b
        observer_pins.append({'commit': commit, 'path': p, 'blob': git('rev-parse', commit + ':' + p).decode().strip(), **identity(b)})
for p in (PRODUCER, TEST):
    assert source_bytes[(OBSERVER, p)] == source_bytes[(INTEGRATED, p)]
assert git('show', '-s', '--format=%P', OBSERVER).decode().strip() == SOURCE
changed = git('diff-tree', '--no-commit-id', '--name-only', '-r', OBSERVER).decode().splitlines()
assert set(changed) == {PRODUCER, TEST}

product_preservation = []
for p in ('desktop/mouse-native-menu.mm', 'desktop/mouse-native/capture-priority-policy.h', 'desktop/mouse-native/capture-priority-napi.h', 'desktop/mouse-global-capture.cjs', 'desktop/mouse-main.cjs'):
    b = source_bytes[(SOURCE, p)]
    for commit in (OBSERVER, INTEGRATED):
        other = git('show', commit + ':' + p)
        assert other == b
    product_preservation.append({'path': p, **identity(b), 'equalAcrossSourceObserverAndIntegrated': True})

raw_before = RAW.read_bytes()
assert identity(raw_before) == {'bytes': 19894, 'sha256': 'af3bb67f611efe7de7f7b2fe0d4fbbda7e558a2eaa6b90ccaca354ac478264e0'}
raw = json.loads(raw_before)
assert raw['source'] == raw['execution'] == {'sha': SOURCE, 'runId': '48023281778', 'attempt': '1'}
assert raw['passed'] is False and len(raw['rows']) == 1
assert raw['rows'][0]['trigger'] == 'button'
current = raw['failure']['current']
assert current['trigger'] == 'shortcut' and current['input']['posted'] is True
assert raw['failure']['message'] == 'Notebook native fixture timeout: actual menu screenshot editor'
assert not any(k in current for k in ('observation', 'acquisition', 'returnedFrame', 'screen', 'frozen', 'completedNative'))
assert 'requests' not in current['input'] and 'captures' not in current['input']

commits = []
for commit in (SOURCE, OBSERVER, INTEGRATED):
    values = git('show', '-s', '--format=%H%n%P%n%T%n%cI%n%s', commit).decode().splitlines()
    commits.append(dict(zip(('sha', 'parents', 'tree', 'committedAt', 'subject'), values)))

observer_source = source_bytes[(OBSERVER, PRODUCER)]
artifacts = [
    artifact('original-native-menu-capture65.json', raw_before),
    artifact('source-excerpts.json', encoded(excerpts)),
    artifact('observer-source.cjs', observer_source),
    artifact('observer-producer.patch', git('diff', SOURCE, OBSERVER, '--', PRODUCER)),
]

def ref(path, first, last=None, commit=SOURCE):
    return {'commit': commit, 'path': path, 'firstLine': first, 'lastLine': first if last is None else last}

route = [
    {'step': 'Installed Notebook caller', 'fact': 'The packaged darwin/arm64 version65 WRITE invokes capture-preservation, which invokes the native-menu fixture after its preceding scenes. The shared until budget is15000ms with50ms polls.', 'evidence': [ref('desktop/mouse-665-notebook-smoke.cjs', 24, 34), ref('desktop/mouse-665-notebook-smoke.cjs', 166), ref('desktop/mouse-665-capture-preservation-smoke.cjs', 158)]},
    {'step': 'Product registration', 'fact': 'Main constructs and initializes GlobalCapture, then installs native priority only for isMac. Mac shortcut is Control+A; the other platform shortcut constant is Control+Alt+S. Registration callback invokes this.request() dynamically.', 'evidence': [ref('desktop/mouse-main.cjs', 288, 290), ref('desktop/mouse-global-capture.cjs', 6, 16), ref('desktop/mouse-global-capture.cjs', 74, 83)]},
    {'step': 'Actual CGEvent injection', 'fact': 'CAPTURE selects keyCode0 and the Control mask. Both keyboard events are allocated before posting; down carries Control and up carries zero flags. Both are posted to kCGHIDEventTap. The returned Boolean is CGPreflightPostEventAccess, so posted=true is not a callback-delivery receipt. The escape tag function returns immediately for keyCode0.', 'evidence': [ref('desktop/mouse-native-menu.mm', 554, 577), ref('desktop/mouse-native/test-escape-observer.h', 21, 25)]},
    {'step': 'Native owned-menu route', 'fact': 'The app dequeue wrapper derives native keyCode/modifiers and accepts nonrepeated key0/exact Control only while owned, menu-tracking, ready and shortcut-enabled with no pending event. It queues one native request and marks pendingSerial; callJS records delivered and invokes the callback with ownership/tracking. The JS callback invokes request(false,value) only if the serial and current ownership/busy/editor guards pass.', 'evidence': [ref('desktop/mouse-native/capture-priority-policy.h', 20, 30), ref('desktop/mouse-native/capture-priority-napi.h', 29, 62), ref('desktop/mouse-global-capture.cjs', 51, 59)]},
    {'step': 'Registered shortcut route', 'fact': 'A registered OS shortcut can instead enter request with no nativeRequest. The implementation expressly supports a serial-zero completion after the real frame, provided no pending native request and an owned menu remain. Therefore the successful button serial1 does not prove the shortcut will follow that same route.', 'evidence': [ref('desktop/mouse-global-capture.cjs', 78), ref('desktop/mouse-global-capture.cjs', 121, 142), ref('desktop/mouse-native/capture-priority-napi.h', 108, 121)]},
    {'step': 'Acquisition and editor', 'fact': 'request increments requests, guards editor/busy, snapshots menu ownership, awaits acquire with preserveNativeMenu, checks unchanged menu identity, finishes native tracking only after a real frame, then awaits openEditor. The editor must load and expose captureReady=true. Native-menu failures are caught internally, clear pending/editor, store lastError and return without a modal; finally releases busy. The fixture waits for editor&&!busy.', 'evidence': [ref('desktop/mouse-global-capture.cjs', 99, 115), ref('desktop/mouse-global-capture.cjs', 121, 177), ref(PRODUCER, 60, 68)]},
]

coverage = [
    {'boundary': 'Before/after native key call', 'observer': 'input-before / input-after; native state plus capture counters and owner identity', 'evidence': ref(PRODUCER, 111, commit=OBSERVER)},
    {'boundary': 'Callback reaches GlobalCapture.request', 'observer': 'request-entry with native-serial or serial-zero route and nativeRequest fields; side observation of request-return/error retains the original return value/Promise', 'evidence': ref(PRODUCER, 74, 83, OBSERVER)},
    {'boundary': 'Before/after actual acquire', 'observer': 'acquire-entry, acquire-return, acquire-checks-complete, acquire-error with phase preflight/original-acquire/postflight; original returned PNG written before later assertions', 'evidence': ref(PRODUCER, 54, 65, OBSERVER)},
    {'boundary': 'Acquisition guard failures', 'observer': 'Native/room/menu guards remain; acquire exceptions are recorded and rethrown', 'evidence': ref(PRODUCER, 85, 96, OBSERVER)},
    {'boundary': 'Terminal fixture timeout before cleanup', 'observer': 'failure-before-cleanup records native serial/pending/delivered/completed, capture requests/captureCount/busy/enabled/registered/shortcut/lastError/pending/editor and owner PID/window; save precedes restoring wrappers and closing the menu', 'evidence': [ref(PRODUCER, 33, 52, OBSERVER), ref(PRODUCER, 122, 123, OBSERVER)]},
]

raw_after = RAW.read_bytes()
assert raw_after == raw_before
report = {
    'schema': 'mouse65-notebook-shortcut-route-peer/v1',
    'reviewer': '/root/windows_review',
    'startedAtUTC': started,
    'completedAtUTC': datetime.now(timezone.utc).isoformat(),
    'verdict': 'BOUNDED_READ_ONLY_CLOSED_NO_NEW_PROVEN_STATIC_MISMATCH',
    'actualFailureCauseEstablished': False,
    'newImplementationProposed': False,
    'sourceAccepted': False,
    'publicationAccepted': False,
    'scope': 'Existing Source16 original native-menu failure plus exact a72→5f observer and037 integration. No secret/Keychain/new Swift helper review.',
    'commits': commits,
    'originalEvidence': {
        'path': str(RAW), **identity(raw_before), 'beforeAfterStable': True,
        'source': raw['source'], 'execution': raw['execution'],
        'pid': raw['pid'], 'platform': raw['platform'], 'arch': raw['arch'], 'version': raw['version'],
        'originalPassed': raw['passed'], 'actualInstalled': raw['actualInstalled'], 'fixtureOnly': raw['fixtureOnly'],
        'physicalUserDeviceVerified': raw['physicalUserDeviceVerified'],
        'completedRows': [{'trigger': r['trigger'], 'startedAt': r['startedAt'], 'completedAt': r['completedAt'], 'input': r['input'], 'completedNative': r['completedNative'], 'pixels': r['pixels']} for r in raw['rows']],
        'failure': {'name': raw['failure']['name'], 'message': raw['failure']['message'], 'currentKeys': list(current), 'trigger': current['trigger'], 'menuBeforeInput': current['menuState'], 'inputStarted': current['inputStarted'], 'input': current['input']},
        'originalArchiveVerification': 'Already verified by parent/canonical owner before this review. No archive download, extraction or CRC replay performed here.',
    },
    'route': route,
    'comparison': {
        'inputAndPolicy': 'keyCode0 and exact Control align; the key-up pair uses the same code with flags released; no static mismatch found in this bounded path.',
        'twoRoutes': 'Both native-serial and registered serial-zero routes are explicit. Neither route is proven for the failed shortcut by the old report.',
        'oldFixtureInformationLoss': 'a72 assigns acquisition/screen/counters only after editor readiness. A caught acquire/preflight/postflight/editor failure can therefore yield the same terminal timeout and leave those fields absent. This is an evidence limitation, not a finding that such a failure occurred.',
        'observerCoverage': coverage,
        'observerIntegrationByteExact': True,
        'observerChangedPaths': changed,
        'unchangedProductPaths': product_preservation,
        'observerTestScope': 'The observer test file was hashed to verify integration identity; this task did not execute tests or claim independent semantic coverage of that full test suite.',
    },
    'nextRunInterpretation': [
        'request-entry is the first direct JS request-boundary receipt; compare its route with native serial/pending/delivered state.',
        'request-return alone is not capture success: product request catches native-menu errors internally. Use lastError, editor, busy, acquire milestones and original PNG evidence together.',
        'No request-entry and no accepted native serial would still not distinguish OS event non-delivery from an unobserved native guard rejection. The observer does not record every rejected dequeued key event.',
        'An original returned frame is preserved before postflight/editor assertions; its existence does not bypass strict unchanged native/menu/pixel gates.',
    ],
    'windowsParity': 'The reviewed installed fixture and native priority are darwin-scoped. The same GlobalCapture source explicitly selects Control+Alt+S outside Mac. This Mac shortcut timeout establishes no Windows defect and supplies no basis for a Windows patch.',
    'limitations': [
        'No post-input shortcut state/counters/acquisition/editor error is present in the a72 raw row; exact cause remains unknown.',
        'The successful button row proves only that completed installed button scenario; it cannot establish shortcut delivery or route.',
        'No native run, test suite, pixel replay, new log/artifact retrieval, archive operation, foreign source/index/ref change or remote mutation was performed.',
        'No new observer authored; canonical owner5f integrated037 remains the next diagnostic implementation.',
    ],
    'sourcePins': source_rows,
    'observerPins': observer_pins,
    'artifacts': artifacts,
}
out = artifact('report.json', encoded(report))
print(json.dumps({'report': out, 'artifacts': artifacts, 'script': {'path': str(Path(__file__).resolve()), **identity(Path(__file__).read_bytes())}}, ensure_ascii=False, indent=2))
