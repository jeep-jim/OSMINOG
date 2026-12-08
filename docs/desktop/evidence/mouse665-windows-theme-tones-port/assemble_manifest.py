import datetime
import hashlib
import json
from pathlib import Path
import subprocess

ROOT = Path('/workspace/scratch/45f4a6378df3/mouse65-windows-theme-tones')
OUT = Path(__file__).resolve().parent
BASE = 'da5d5cf4484a10a4693f5dcc7d75cdc1280d635f'
COMMIT = 'c61f2581b56c9a4ee7b73d35cfe26a9475a62506'
MAC = 'eb1f0ff27a10e0f846df1447176079bb7f0e24ed'
OWNER = '3713cf4d5094ee0ec14df6613ce18e3d55e2185f'

def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)
def raw(ref, name):
    return git('show', ref + ':' + name)
def pin(value):
    return {'bytes': len(value), 'sha256': hashlib.sha256(value).hexdigest(),
            'blob': hashlib.sha1(b'blob ' + str(len(value)).encode() + b'\0' + value).hexdigest()}
def tree(ref):
    result = {}
    for row in git('ls-tree', '-rz', ref).split(b'\0'):
        if row:
            header, name = row.split(b'\t', 1)
            mode, kind, sha = header.decode().split()
            result[name.decode()] = {'mode': mode, 'kind': kind, 'blob': sha}
    return result
def section(text, start, end):
    a = text.index(start)
    return text[a:text.index(end, a) + len(end)]

assert git('rev-parse', 'HEAD').decode().strip() == COMMIT
assert not git('status', '--porcelain')
before, after = tree(BASE), tree(COMMIT)
changed = [name for name in sorted(before.keys() | after.keys()) if before.get(name) != after.get(name)]
expected = sorted([row['path'] for row in json.loads((OUT / 'core-port.json').read_text())['files']] + [
    'desktop/mouse-665-windows-retained-643-polish-smoke.cjs', 'desktop/mouse-665-windows-window-capture.test.cjs',
    'tools/mouse665-windows-retained-643-polish-acceptance.py', 'tools/test_mouse665_windows_polish_restart.py'])
assert changed == expected and len(changed) == 12
rows = []
for name in changed:
    candidate = raw(COMMIT, name)
    assert (ROOT / name).read_bytes() == candidate
    row = {'path': name, 'status': 'M' if name in before else 'A', 'before': pin(raw(BASE, name)) if name in before else None,
           'candidate': pin(candidate), 'mode': after[name]['mode']}
    rows.append(row)
patch = git('diff', '--binary', '--full-index', BASE, COMMIT)
(OUT / 'candidate.patch').write_bytes(patch)
protected = ['desktop/mouse-631-smoke-helpers.cjs', 'desktop/mouse-smoke-frames.cjs',
             'desktop/mouse-665-windows-retained-645-smoke.cjs', 'tools/mouse665-windows-retained-643-polish-run.py',
             'desktop/mouse/mouse-613-ui.js', 'desktop/mouse/mouse-613.css',
             'desktop/mouse/mac-workspace-polish.css', 'desktop/mouse/appearance.css',
             'desktop/mouse/mouse-621.css', 'tools/mouse665-windows-common.py']
preserved = []
for name in protected:
    value = raw(BASE, name)
    assert raw(COMMIT, name) == value
    preserved.append({'path': name, **pin(value)})
appearance = raw(COMMIT, 'desktop/mouse/appearance.js').decode()
assert appearance == raw(MAC, 'desktop/mouse/appearance.js').decode().replace("platform==='darwin'", "['darwin','win32'].includes(platform)")
browser = raw(COMMIT, 'desktop/mouse/browser.js').decode()
reverse = browser.replace("||JSON.stringify(previous.themeTones)!==JSON.stringify(m.appearance.themeTones)", '')
reverse = reverse.replace('m.appearance=MouseAppearance.update(MouseAppearance.DEFAULTS,MouseAppearance.normalize(p.appearance),', 'm.appearance=MouseAppearance.update(m.appearance,MouseAppearance.normalize(p.appearance),')
assert reverse == raw(BASE, 'desktop/mouse/browser.js').decode()
exact_mac = []
for name in ['desktop/mouse-config-sync.cjs', 'desktop/mouse-sync-schema.cjs', 'desktop/mouse/temperature.js']:
    assert raw(COMMIT, name) == raw(MAC, name)
    exact_mac.append(name)
producer = raw(COMMIT, 'desktop/mouse-665-windows-retained-643-polish-smoke.cjs').decode()
old = raw(BASE, 'desktop/mouse-665-windows-retained-643-polish-smoke.cjs').decode()
unchanged_functions = []
for start, end in [('function polishThemeProbe(', '\nfunction polishCaptureRegion('),
                   ('function polishCaptureRegion(', '\nfunction chromeReadback('),
                   ('function chromeReadback(', '\nfunction polishHomeMark('),
                   ('function polishHomeMark(', '\nfunction schemeReadback('),
                   (' async function capture(', '\n async function drag('),
                   (' async function drag(', '\n const media=')]:
    a, b = section(producer, start, end), section(old, start, end)
    assert a == b
    unchanged_functions.append({'opening': start, **pin(a.encode())})
first = json.loads((OUT / 'validation-attempt1/execution.json').read_text())
second = json.loads((OUT / 'validation-attempt2/execution.json').read_text())
assert first['inputsStable'] and second['inputsStable'] and second['passed']
input1 = {r['path']: r for r in json.loads((OUT / 'validation-attempt1/inputs-after.json').read_text())}
input2 = {r['path']: r for r in json.loads((OUT / 'validation-attempt2/inputs-before.json').read_text())}
validation_delta = [n for n in sorted(input1.keys() | input2.keys()) if input1.get(n) != input2.get(n)]
assert validation_delta == ['.github/workflows/mouse-windows-ui65.yml', 'desktop/mouse-665-windows-window-capture.test.cjs']
for name, value in input2.items():
    actual = (ROOT / name).read_bytes()
    assert len(actual) == value['bytes'] and hashlib.sha256(actual).hexdigest() == value['sha256']
owner_repo = Path('/tmp/mouse65-windows-source4-fix')
owner_head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=owner_repo).decode().strip()
owner_status = subprocess.check_output(['git', '--no-optional-locks', 'status', '--short'], cwd=owner_repo).decode()
owner_targets = []
for name in json.loads((OUT / 'core-port.json').read_text())['files']:
    name = name['path']
    if name == '.github/workflows/mouse-windows-ui65.yml':
        continue
    target = owner_repo / name
    current = target.read_bytes() if target.exists() else None
    preimage = raw(BASE, name) if name in before else None
    assert current == preimage
    owner_targets.append({'path': name, 'state': 'preimage' if current is not None else 'absent', 'pin': pin(current) if current is not None else None})
owner_after = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=owner_repo).decode().strip()
assert owner_head == owner_after
artifacts = []
for name in ['opening.json', 'core-port.json', 'core-port-tracked.patch', 'owner-3713-adoption.json', 'owner-3713-workflow.patch',
             'validation-attempt1/execution.json', 'validation-attempt1/inputs-before.json', 'validation-attempt1/inputs-after.json',
             'validation-attempt1/node-stdout.log', 'validation-attempt1/node-stderr.log',
             'validation-attempt1/python-stdout.log', 'validation-attempt1/python-stderr.log',
             'validation-attempt1/window-capture-tested-source.cjs', 'validation-attempt1/source-reconstruction.json',
             'validation-attempt2/execution.json', 'validation-attempt2/inputs-before.json', 'validation-attempt2/inputs-after.json',
             'validation-attempt2/node-window-capture-stdout.log', 'validation-attempt2/node-window-capture-stderr.log',
             'port_core.py', 'validate.py', 'validate-recovery.py', 'candidate.patch']:
    artifacts.append({'path': name, **pin((OUT / name).read_bytes())})
manifest = {'schema': 1, 'at': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'scope': 'Windows65 independent theme temperatures and current643 canonical restart',
    'commit': COMMIT, 'tree': git('rev-parse', COMMIT + '^{tree}').decode().strip(), 'parent': BASE, 'macCore': MAC,
    'files': rows, 'unchangedBaseEntries': len(before) - sum(name in before for name in changed), 'baseEntryCount': len(before),
    'candidateEntryCount': len(after), 'deletedPaths': [], 'protectedUnchanged': preserved, 'exactMacRuntimeFiles': exact_mac,
    'windowsAppearanceConditionsPreserved': 4, 'browserDelta': 'Only themeTones relayout and canonical startup DEFAULTS operand; exact reverse equals Windows base.',
    'unchanged643PaintNativeFunctions': unchanged_functions, 'owner3713': json.loads((OUT / 'owner-3713-adoption.json').read_text()),
    'ownerObservation': {'headBefore': owner_head, 'headAfter': owner_after, 'status': owner_status, 'coreTargets': owner_targets,
                         'mutated': False, 'roomFixtureA8': 'Not duplicated; source owner must preserve its separate a8 fixture in final assembly.'},
    'validation': {'runtime': {'node': first['node'], 'python': first['python'], 'host': first['host'], 'hostedNodeRequired': '22.23.5'},
        'attempt1': {'node': {'tests': 112, 'pass': 104, 'fail': 2, 'skip': 6}, 'python': {'tests': 10, 'pass': 10},
                     'failures': ['Inherited header test host omitted actual tabstripScrollPosition and DOMRect/end-space bindings.',
                                  'New canonical test compared separate VM outer object prototypes before serialization.']},
        'attempt2': {'suite': 'mouse-665-windows-window-capture.test.cjs', 'tests': 15, 'pass': 15, 'fail': 0, 'skip': 0},
        'uniqueNode': {'tests': 112, 'pass': 106, 'fail': 0, 'skip': 6, 'derivation': '104 original successes + 2 repaired failed cases; 13 repeat successes in the 15-case recovery are counted once.'},
        'skipReasons': ['One optional Chromium/Playwright DOM test unavailable.', 'Five optional jsdom tests unavailable.'],
        'inputCountEachAttempt': 2169, 'inputsStableEachAttempt': True, 'betweenAttemptChangedPaths': validation_delta,
        'healthySuitesRepeated': False, 'currentCandidateMatchesFinalInputs': True},
    'canonicalContract': {'profilePrecondition': 'Dedicated643 runner rejects nonempty profile; no user or upgrade profile opt-in.',
        'before': 'Observe exact ordinary Win65 renderer DEFAULTS and canonical native store before temporary CUSTOM exercises.',
        'after': 'Existing cleanup + light/MouseFlush/store.queue, then exact before/after equality.',
        'read': 'Observe startup renderer/store and compare saved WRITE after before createFixture can save state.',
        'paint': 'WRITE uses unchanged strict custom toolbar probe; validated default READ uses unchanged staticThemeProbe and native pixel gates.',
        'reader': 'Exact source-bound before/after/restart/nativeAppearance and capture background required for trusted win32/65 only.'},
    'artifacts': artifacts, 'peerStatus': 'pending independent final read', 'nativeAcceptance': False, 'rendererAcceptance': False,
    'sourceAccepted': False, 'publicationAccepted': False, 'ready': False,
    'limits': ['Portable controlled DOM/computed styles are modeled.', 'No Windows native run, screenshot, hosted whole CI or publication was executed.',
               'Native theme-temperature producer/reader is separately owned and not included.', 'Six optional DOM controls remain pending their installed runtimes.']}
(OUT / 'manifest.json').write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n')
print(json.dumps({'commit': COMMIT, 'files': len(rows), 'manifest': pin((OUT / 'manifest.json').read_bytes()), 'patch': pin(patch)}))
