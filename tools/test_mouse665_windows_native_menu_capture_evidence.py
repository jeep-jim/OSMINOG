"""Portable reader controls only; generated observations are not native evidence."""
from pathlib import Path
import binascii
import copy
import hashlib
import importlib.util
import json
import struct
import tempfile
import unittest
from unittest import mock
import zlib


spec = importlib.util.spec_from_file_location('windows65_native_menu', Path(__file__).with_name('mouse665-windows-native-menu-capture-evidence.py'))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)
sha = lambda raw: hashlib.sha256(raw).hexdigest()
CLIENT = {'x': 100, 'y': 200, 'width': 64, 'height': 64}
POPUP = {'x': 108, 'y': 208, 'width': 40, 'height': 30}
POINT = {'x': 156, 'y': 256}
DISPLAY = {'id': 7, 'bounds': CLIENT, 'physicalBounds': CLIENT, 'scaleFactor': 1}
VISIBLE = {'visible': True, 'enabled': True, 'minimized': False, 'cloaked': False, 'cloakedHresult': 0}
REQUEST = {'schema': 1, 'pid': 77, 'hwnd': '12', 'threadId': 88, 'captureHwnd': '13',
           'clientBounds': CLIENT, 'displayBounds': CLIENT, 'point': POINT}
# This scenario contract is deliberately independent of the acceptance reader.
POSITIVES = ('button', 'shortcut', 'alt-ctrl-s', 'alt-repeat-ctrl-s')
NEGATIVES = ('alt-only', 'ctrl-alt-no-s', 'disabled-ctrl-alt-s')
PLANS = {
    'ctrl-alt-s': [('CTRL', True), ('ALT', True), ('S', True), ('S', False), ('ALT', False), ('CTRL', False)],
    'alt-ctrl-s': [('ALT', True), ('CTRL', True), ('S', True), ('S', False), ('CTRL', False), ('ALT', False)],
    'alt-repeat-ctrl-s': [('ALT', True), ('ALT', True), ('CTRL', True), ('S', True), ('S', False), ('CTRL', False), ('ALT', False)],
    'alt-only': [('ALT', True), ('ALT', False)],
    'ctrl-alt-no-s': [('CTRL', True), ('ALT', True), ('ALT', False), ('CTRL', False)],
}


def encode(menu=True, change=None, level=6):
    pixels, rows = bytearray(), bytearray()
    for y in range(64):
        rows.append(0)
        for x in range(64):
            color = (50, 80, 100, 255) if menu and 8 <= x < 48 and 8 <= y < 38 else (10, 20, 30, 255)
            if change and (x, y) == change[:2]:
                color = change[2]
            pixels.extend(color)
            rows.extend(color)
    def chunk(kind, value):
        return struct.pack('>I', len(value)) + kind + value + struct.pack('>I', binascii.crc32(kind + value) & 0xffffffff)
    raw = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 64, 64, 8, 6, 0, 0, 0))
    raw += chunk(b'IDAT', zlib.compress(rows, level)) + chunk(b'IEND', b'')
    return raw, pixels


def png(directory, name, source, menu=True, change=None, level=6):
    raw, pixels = encode(menu, change, level)
    (directory / name).write_bytes(raw)
    bgra = bytearray(pixels)
    bgra[0::4], bgra[2::4] = pixels[2::4], pixels[0::4]
    return {'name': name, 'size': len(raw), 'sha256': sha(raw), 'width': 64, 'height': 64,
            'pixelsSha256': sha(bgra), 'source': source}


def mask():
    value = bytearray(64 * 64)
    for y in range(8, 38):
        value[y * 64 + 8:y * 64 + 48] = b'\1' * 40
    return {'algorithm': 'stable-menu-difference/v1', 'region': {'x': 8, 'y': 8, 'width': 40, 'height': 30},
            'differenceTolerance': 8, 'frameTolerance': 2, 'maskSha256': sha(value),
            'stable': 1200, 'missing': 0, 'matched': True}


def priority(at, serial, epoch):
    return {'source': 'User32-WH_GETMESSAGE', 'installed': True, 'owned': True, 'pid': 77,
            'threadId': 88, 'currentThreadId': 88, 'windowNumber': 12, 'captureWindow': 13,
            'menuCount': 1, 'menuEpoch': epoch, 'menuBeganAt': at + 20, 'menuEndedAt': 0,
            'serial': serial, 'pending': False, 'pendingSerial': 0, 'delivered': serial, 'completed': serial,
            'queuedAt': 0, 'deliveredAt': 0, 'completedAt': 0, 'lastTrigger': 0, 'lastCaptured': False,
            'altDeferredCount': 0, 'altReplayedCount': 0, 'altDeferred': False, 'altConsumed': False,
            'buttonRegion': True, 'shortcutEnabled': True, 'screenAlreadyAllowed': True, 'completionAccepted': False,
            'controlDown': False, 'altDown': False, 'sDown': False}


def own_client(at):
    observation = {'schema': 1, 'source': 'User32 client geometry and bounded Z-order',
                   'state': {'hwnd': '12', 'pid': 77, 'foreground': '12', 'visible': True, 'minimized': False,
                             'cloaked': False, 'cloakedHresult': 0, 'clientBounds': copy.deepcopy(CLIENT)},
                   'dpiAwareness': 'PER_MONITOR_AWARE_V2', 'ownershipChecks': 2,
                   'zOrder': {'limit': 512, 'above': 0, 'visibleAbove': 0, 'cloakedAbove': 0, 'overlapping': 0, 'reachedOwner': True},
                   'elapsedMs': 1}
    return {'schema': 1, 'pid': 77, 'hwnd': '12', 'contentBounds': copy.deepcopy(CLIENT),
            'physicalBounds': copy.deepcopy(CLIENT), 'observation': observation,
            'startedAt': at, 'completedAt': at + 2, 'elapsedMs': 2}


def observe(at):
    state = {'hwnd': '12', 'pid': 77, 'threadId': 88, **VISIBLE, 'foreground': '12',
             'clientBounds': copy.deepcopy(CLIENT), 'point': dict(POINT), 'pointHwnd': '14',
             'pointWindow': {'hwnd': '14', 'pid': 77, 'threadId': 88, 'rootHwnd': '12'},
             'menu': {'hwnd': '13', 'pid': 77, 'threadId': 88, **VISIBLE, 'bounds': copy.deepcopy(POPUP),
                      'capture': {'hwnd': '13', 'pid': 77, 'threadId': 88}, 'ownerChain': ['13', '12']}}
    return {'schema': 1, 'source': 'User32 owned native-menu geometry and bounded Z-order',
            'request': copy.deepcopy(REQUEST), 'dpiAwareness': 'PER_MONITOR_AWARE_V2', 'ownershipChecks': 2,
            'state': state, 'zOrder': {'limit': 512, 'above': 1, 'visibleAbove': 1, 'cloakedAbove': 0,
                                     'ownedMenuOverlap': 1, 'foreignOverlap': 0, 'menuSeen': True, 'reachedOwner': True},
            'startedAt': at, 'observedAt': at + 2, 'elapsedMs': 2}


def acquisition(at, state):
    return {'before': copy.deepcopy(state), 'after': copy.deepcopy(state), 'ownerBefore': observe(at + 1),
            'ownerAfter': observe(at + 6), 'startedAt': at, 'completedAt': at + 5, 'observedAt': at + 8,
            'backend': 'desktopCapturer', 'display': copy.deepcopy(DISPLAY)}


def set_input(directory, row, value):
    name = 'capture65-native-menu-' + row['trigger'] + '-input.json'
    raw = (json.dumps(value, ensure_ascii=True, separators=(',', ':')) + '\n').encode()
    (directory / name).write_bytes(raw)
    row['input']['native'] = copy.deepcopy(value)
    row['input']['file'] = {'name': name, 'size': len(raw), 'sha256': sha(raw)}


def add_driver_output(value):
    records = [value['ready'], *[row['native'] for row in value['phases']], value['done']]
    text = ''.join('MOUSE_665_CAPTURE_INPUT ' + json.dumps(row, separators=(',', ':')) + '\r\n' for row in records)
    raw = text.encode('utf-8')
    value['driverOutput'] = {'encoding': 'utf8', 'text': text, 'size': len(raw), 'sha256': sha(raw)}


def external(request, at, *, menu=True, editor=False):
    return {'source': 'User32 exact PID/HWND/UI-thread', 'pid': request['pid'], 'threadId': request['threadId'],
            'owner': request['hwnd'], 'foreground': '16' if editor else '12', 'active': '16' if editor else '12',
            'focus': '17' if editor else '14', 'capture': '13' if menu else '0', 'at': at}


def key_sequence(directory, row, at, *, positive):
    disabled = row['trigger'] == 'disabled-ctrl-alt-s'
    order = 'ctrl-alt-s' if row['trigger'] in ('shortcut', 'disabled-ctrl-alt-s') else row['trigger']
    initial = row['menuState'] if positive else row['before']
    request = {'schema': 1, 'pid': 77, 'hwnd': '12', 'threadId': 88, 'order': order}
    value = {'source': 'User32 SendInput acknowledged phases', 'request': request,
             'ready': {'type': 'ready', 'request': request, 'observation': external(request, at + 125), 'at': at + 126}, 'phases': []}
    before_counts = ({name: row['input'][name]['before'] for name in ('requests', 'captures')}
                     if positive else row['countsBefore'])
    plan = PLANS[order]
    if positive:
        s_index = next(index for index, pair in enumerate(plan) if pair == ('S', True))
        posted = at + 132 + s_index * 100
        captured = copy.deepcopy(initial)
        captured.update(pending=True, pendingSerial=initial['serial'] + 1, serial=initial['serial'] + 1,
                        delivered=initial['serial'] + 1, lastTrigger=2, queuedAt=posted, deliveredAt=posted + 5,
                        altDeferredCount=initial['altDeferredCount'] + 1, controlDown=True, altDown=True, sDown=True,
                        altConsumed=True)
        row['acquisition'] = acquisition(posted + 10, captured)
        completion = copy.deepcopy(captured)
        completion.update(owned=False, pending=False, pendingSerial=0, completed=initial['serial'] + 1, lastCaptured=True,
                          completedAt=posted + 20, menuEndedAt=posted + 31, menuCount=0,
                          menuEpoch=initial['menuEpoch'] + 1, captureWindow=0, controlDown=False, altDown=False, sDown=False,
                          altConsumed=False)
        row['completedNative'] = completion
        row['menu']['closedAt'] = posted + 30
    held, saw_alt, saw_s, cancelled = set(), False, False, False
    for index, (key, down) in enumerate(plan):
        phase_at = at + 130 + index * 100
        native = {'type': 'phase', 'index': index, 'key': key, 'down': down, 'sent': 1,
                  'acknowledgedAt': phase_at, 'postedAt': phase_at + 2,
                  'before': external(request, phase_at + 1, menu=not (saw_s or cancelled), editor=positive and saw_s),
                  'after': external(request, phase_at + 3, menu=not (saw_s or cancelled), editor=positive and saw_s)}
        if down:
            held.add(key)
        else:
            held.discard(key)
        saw_alt |= key == 'ALT' and down
        saw_s |= key == 'S' and down
        checked = phase_at + 40 if positive and key == 'S' and down else phase_at + 5
        if not positive and key == 'ALT' and (down and disabled or not down and not saw_s):
            cancelled = True
            row['menu']['closedAt'] = phase_at + 4
        state = copy.deepcopy(row['completedNative'] if positive and saw_s else initial)
        state.update(controlDown='CTRL' in held, altDown='ALT' in held, sDown='S' in held,
                     altDeferredCount=initial['altDeferredCount'] + int(saw_alt and not disabled),
                     altDeferred=saw_alt and not saw_s and not cancelled and not disabled,
                     altConsumed=positive and saw_s and 'ALT' in held)
        if cancelled:
            state.update(menuCount=0, menuEpoch=initial['menuEpoch'] + 1, menuEndedAt=row['menu']['closedAt'] + 1,
                         captureWindow=0, altReplayedCount=initial['altReplayedCount'] + int(not disabled))
        observed_counts = {name: number + int(positive and saw_s) for name, number in before_counts.items()}
        observed = {'native': state, 'menuClosedAt': row['menu'].get('closedAt') if saw_s and positive or cancelled else None,
                    **observed_counts, 'editor': positive and saw_s}
        value['phases'].append({'native': native, 'observed': observed, 'checkedAt': checked})
    finished = value['phases'][-1]['checkedAt'] + 2
    value['done'] = {'type': 'done', 'passed': True, 'phaseCount': len(plan), 'cleanup': [], 'at': finished}
    add_driver_output(value)
    row['menu']['closedObservedAt'] = finished + 10
    row['completedAt'] = finished + 20
    if not positive:
        row['after'] = copy.deepcopy(value['phases'][-1]['observed']['native'])
    set_input(directory, row, value)


def fixture(directory, notebook=None):
    binding = {'sha': 'a' * 40, 'runId': '1', 'attempt': '1'}
    notebook = copy.deepcopy(notebook) if notebook is not None else {
        'pid': 77, 'source': binding, 'execution': binding, 'package': {'sha256': 'b' * 64},
        'installed': {'executableSha256': 'c' * 64, 'asarSha256': 'd' * 64, 'nativeAddonSha256': 'e' * 64}}
    assert notebook['pid'] == 77, 'Portable shared fixture uses explicit synthetic PID77'
    proof = {**copy.deepcopy(notebook), 'hwnd': '12', 'schema': 'mouse65-native-menu-capture/v1', 'passed': True,
             'actualInstalled': True, 'fixtureOnly': True, 'physicalUserDeviceVerified': False,
             'platform': 'win32', 'arch': 'x64', 'version': '6.0.65', 'rows': [], 'negative': []}
    names = ['mouse-context-layout-' + key for key in ('1', '2-x', '2-y', '3', '4', '6', '8', '9', '12', 'custom')]
    for index, trigger in enumerate(POSITIVES):
        at = 1000 + index * 3000
        state = priority(at, index, index * 2 + 1)
        state['altDeferredCount'] = max(index - 1, 0)
        row = {'scene': 'layout-native', 'trigger': trigger, 'menuState': state,
               'menu': {'items': [{'id': name, 'enabled': name != names[-1], 'visible': True} for name in names],
                        'shownAt': at + 20, 'closedAt': at + (160 if index == 0 else 330),
                        'closedObservedAt': at + (230 if index == 0 else 410)},
               'closedCapture': {'startedAt': at, 'completedAt': at + 5, 'observedAt': at + 9,
                                 'before': own_client(at + 1), 'after': own_client(at + 6), 'display': copy.deepcopy(DISPLAY)},
               'firstCapture': acquisition(at + 30, state), 'secondCapture': acquisition(at + 100, state),
               'startedAt': at + 120, 'completedAt': at + (260 if index == 0 else 420)}
        for key, x, y in (('target', 52, 52), ('layoutTarget', 2, 56)):
            row[key] = {'rect': {'x': x, 'y': y, 'width': 8, 'height': 8}, 'content': copy.deepcopy(CLIENT), 'zoom': 1,
                        'point': {'x': 100 + x + 4, 'y': 200 + y + 4}, 'physicalPoint': {'x': 100 + x + 4, 'y': 200 + y + 4}}
        dispatched = copy.deepcopy(state)
        queued = at + (130 if index == 0 else 300)
        dispatched.update(serial=index + 1, pendingSerial=index + 1, delivered=index + 1, pending=True,
                          lastTrigger=1 if index == 0 else 2, queuedAt=queued, deliveredAt=queued + 5,
                          altDeferredCount=state['altDeferredCount'] + int(index > 0),
                          controlDown=index > 0, altDown=index > 0, sDown=index > 0)
        row['acquisition'] = acquisition(queued + 10, dispatched)
        completion = copy.deepcopy(dispatched)
        completion.update(owned=False, pending=False, pendingSerial=0, completed=index + 1, lastCaptured=True,
                          completedAt=queued + 20, menuEndedAt=queued + 31, menuCount=0, menuEpoch=state['menuEpoch'] + 1,
                          captureWindow=0, controlDown=False, altDown=False, sDown=False)
        row['completedNative'] = completion
        row['input'] = {'source': 'User32', 'trigger': trigger, 'pid': 77,
                        'pointer': {'postAccess': True, 'warpResult': 0}, 'requests': {'before': index + 3, 'after': index + 4},
                        'captures': {'before': index + 6, 'after': index + 7}}
        action = {'schema': 1, 'source': 'User32 SendInput', 'trigger': trigger, 'physicalUserDeviceVerified': False,
                  'request': copy.deepcopy(REQUEST), 'startedAt': at + 125,
                  'completedAt': at + (215 if index == 0 else 390), 'passed': True, 'released': True,
                  'cleanup': [], 'cursorBefore': dict(POINT), 'observations': {'before': observe(at + 126)}}
        phases = ([('buttonDown', 'LBUTTON', True, 130), ('buttonUp', 'LBUTTON', False, 211)] if index == 0 else
                  [('controlDown', 'CONTROL', True, 130), ('altDown', 'ALT', True, 215), ('sDown', 'S', True, 300),
                   ('sUp', 'S', False, 381), ('altUp', 'ALT', False, 383), ('controlUp', 'CONTROL', False, 385)])
        action['phases'] = [{'name': name, 'key': key, 'down': down, 'sent': 1, 'startedAt': at + stamp, 'at': at + stamp + 1}
                            for name, key, down, stamp in phases]
        if index:
            action['observations'].update(controlHeld=observe(at + 211), modifiersHeld=observe(at + 296))
        set_input(directory, row, action)
        if trigger != 'button':
            key_sequence(directory, row, at, positive=True)
        prefix = 'capture65-native-menu-' + trigger
        for key, suffix in [('closed', 'closed'), ('referenceFirst', 'menu-first'), ('referenceSecond', 'menu-second'),
                            ('screen', 'screen'), ('frozen', 'frozen')]:
            origin = ('production capture editor original bitmap' if key == 'frozen' else
                      'first production globalCapture.acquire(display) frame' if key == 'screen' else
                      'original OS reference; production globalCapture.acquire')
            row[key] = png(directory, prefix + '-' + suffix + '.png', origin, key != 'closed', level=5 if key == 'frozen' else 6)
        row['pixels'] = mask()
        row['roomBefore'] = {'desktopId': 'owned', 'tree': {'id': 'p1'}, 'slots': {'p1': 'visible'}, 'active': 'p1', 'ids': ['visible', 'hidden']}
        row['roomAfter'] = copy.deepcopy(row['roomBefore'])
        row['liveBefore'] = [{'id': 'visible', 'webContentsId': 20, 'url': 'http://127.0.0.1/fixture', 'epoch': 2,
                              'visible': True, 'bounds': {'x': 0, 'y': 0, 'width': 64, 'height': 48}},
                             {'id': 'hidden', 'webContentsId': 21, 'url': 'about:blank', 'epoch': 0,
                              'visible': False, 'bounds': {'x': 0, 'y': 0, 'width': 0, 'height': 0}}]
        row['liveAfter'] = copy.deepcopy(row['liveBefore'])
        row['cancel'] = {'source': 'User32', 'key': 'ESC', 'pid': 77, 'posted': True}
        proof['rows'].append(row)
    for index, trigger in enumerate(NEGATIVES):
        at = 13000 + index * 3000
        before = priority(at, 4, 9 + index * 2)
        before['shortcutEnabled'] = trigger != 'disabled-ctrl-alt-s'
        row = {'scene': 'layout-native', 'trigger': trigger, 'before': before,
               'menu': {'items': copy.deepcopy(proof['rows'][0]['menu']['items']), 'shownAt': at + 20},
               'countsBefore': {'requests': 10, 'captures': 20}, 'countsAfter': {'requests': 10, 'captures': 20},
               'startedAt': at + 120, 'input': {'source': 'User32', 'trigger': trigger, 'pid': 77}}
        key_sequence(directory, row, at, positive=False)
        for key in ('roomBefore', 'roomAfter', 'liveBefore', 'liveAfter'):
            row[key] = copy.deepcopy(proof['rows'][0][key])
        proof['negative'].append(row)
    (directory / 'native-menu-capture65.json').write_text(json.dumps(proof), encoding='utf8')
    return proof, notebook


class NativeMenuEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='mouse65-menu-reader-')
        self.addCleanup(self.temp.cleanup)
        self.directory = Path(self.temp.name)
        self.proof, self.notebook = fixture(self.directory)

    def verify(self, proof=None):
        (self.directory / 'native-menu-capture65.json').write_text(json.dumps(proof or self.proof), encoding='utf8')
        return reader.verify_native(self.directory, self.notebook)

    def refuse(self, edit, pattern=''):
        proof, _ = fixture(self.directory)
        edit(proof)
        with self.assertRaisesRegex(ValueError, pattern):
            self.verify(proof)

    def input_edit(self, proof, index, edit, *, negative=False, rebuild_output=True):
        row = proof['negative' if negative else 'rows'][index]
        value = row['input']['native']
        edit(value)
        if rebuild_output and value.get('source') == 'User32 SendInput acknowledged phases':
            add_driver_output(value)
        set_input(self.directory, row, value)

    def test_complete_actual_input_matrix_originals_and_menu_closed_after_frame(self):
        result = self.verify()
        self.assertEqual(result, {'schema': 'mouse65-native-menu-capture/v1', 'passed': True, 'caseCount': 4, 'negativeCaseCount': 3,
                                 'proofSha256': sha((self.directory / 'native-menu-capture65.json').read_bytes())})
        self.assertEqual(len(list(self.directory.iterdir())), 28)
        self.assertNotEqual(self.proof['rows'][0]['screen']['sha256'], self.proof['rows'][0]['frozen']['sha256'])

    def test_requires_actual_windows_binding_and_complete_matrix(self):
        edits = [lambda p: p.update(platform='darwin'), lambda p: p.update(arch='arm64'), lambda p: p.update(version='6.0.64'),
                 lambda p: p.update(actualInstalled=False), lambda p: p.update(physicalUserDeviceVerified=True),
                 lambda p: p.update(fixtureOnly=False), lambda p: p.update(failure={}),
                 lambda p: p['source'].update(runId='2'), lambda p: p['installed'].update(asarSha256='0' * 64),
                 lambda p: p['rows'].pop(), lambda p: p['rows'].reverse(),
                 lambda p: p['negative'].pop(), lambda p: p['negative'].reverse()]
        for edit in edits:
            with self.subTest(edit=edit):
                self.refuse(edit)

    def test_rejects_foreign_popup_thread_capture_hit_and_z_order(self):
        def mutate(p, operation):
            operation(p['rows'][0]['acquisition']['ownerBefore'])
        operations = [lambda o: o['state']['menu'].update(pid=78), lambda o: o['state']['menu'].update(threadId=89),
                      lambda o: o['state']['menu']['capture'].update(hwnd='99'),
                      lambda o: o['state']['menu'].update(ownerChain=['13', '99']),
                      lambda o: o['state'].update(foreground='99'),
                      lambda o: o['state']['pointWindow'].update(rootHwnd='99'),
                      lambda o: o['state']['pointWindow'].update(pid=78),
                      lambda o: o['zOrder'].update(foreignOverlap=1), lambda o: o['zOrder'].update(menuSeen=False),
                      lambda o: o['state']['menu'].update(cloaked=True),
                      lambda o: o['state']['menu'].update(bounds={'x': 150, 'y': 250, 'width': 10, 'height': 10})]
        for operation in operations:
            with self.subTest(operation=operation):
                self.refuse(lambda p: mutate(p, operation))

    def test_rejects_boolean_float_aliases_in_native_numeric_and_boolean_fields(self):
        operations = [lambda p: p['rows'][0]['menuState'].update(pid=77.0),
                      lambda p: p['rows'][0]['menuState'].update(menuCount=True),
                      lambda p: p['rows'][0]['acquisition']['before'].update(owned=1),
                      lambda p: p['rows'][0]['acquisition']['before'].update(lastTrigger=True),
                      lambda p: p['rows'][0]['acquisition']['ownerBefore']['state']['pointWindow'].update(pid=77.0),
                      lambda p: p['rows'][0]['acquisition']['ownerBefore']['zOrder'].update(ownedMenuOverlap=True),
                      lambda p: p['rows'][0]['acquisition']['ownerBefore']['request']['point'].update(x=156.0),
                      lambda p: p['rows'][0]['closedCapture']['before']['observation']['zOrder'].update(overlapping=False),
                      lambda p: p['rows'][0]['screen'].update(width=64.0),
                      lambda p: self.input_edit(p, 0, lambda v: v['phases'][0].update(sent=True)),
                      lambda p: self.input_edit(p, 0, lambda v: v['phases'][0].update(down=1))]
        for operation in operations:
            with self.subTest(operation=operation):
                self.refuse(operation)

    def test_rejects_closed_replaced_or_incomplete_menu_during_acquisition(self):
        edits = [lambda p: p['rows'][0]['menu'].update(closedAt=1147),
                 lambda p: p['rows'][0]['acquisition']['after'].update(menuEpoch=3),
                 lambda p: p['rows'][0]['acquisition']['before'].update(menuCount=0),
                 lambda p: p['rows'][0]['secondCapture']['before'].update(captureWindow=99),
                 lambda p: p['rows'][0]['firstCapture']['before'].update(pending=True),
                 lambda p: p['rows'][0]['acquisition']['ownerAfter'].update(observedAt=1161),
                 lambda p: p['rows'][0]['menu']['items'].pop(),
                 lambda p: p['rows'][0]['menu']['items'][-1].update(enabled=True)]
        for edit in edits:
            with self.subTest(edit=edit):
                self.refuse(edit)

    def test_requires_real_native_dequeue_delivery_and_exact_completed_serial(self):
        edits = [lambda p: p['rows'][0]['acquisition']['before'].update(pendingSerial=0),
                 lambda p: p['rows'][0]['acquisition']['after'].update(delivered=2),
                 lambda p: p['rows'][0]['acquisition']['before'].update(queuedAt=1129),
                 lambda p: p['rows'][0]['completedNative'].update(completed=2),
                 lambda p: p['rows'][0]['completedNative'].update(lastCaptured=False),
                 lambda p: p['rows'][0]['completedNative'].update(completedAt=1147),
                 lambda p: p['rows'][0]['completedNative'].update(menuCount=1),
                 lambda p: p['rows'][0]['completedNative'].update(threadId=89, currentThreadId=89),
                 lambda p: p['rows'][0]['input']['captures'].update(after=99)]
        for edit in edits:
            with self.subTest(edit=edit):
                self.refuse(edit)

    def test_requires_original_key_phases_and_actual_dequeued_modifier_acknowledgements(self):
        edits = [lambda v: v['phases'].pop(), lambda v: v['phases'][2]['native'].update(key='A'),
                 lambda v: v['phases'][1]['native'].update(acknowledgedAt=v['phases'][0]['checkedAt'] - 1),
                 lambda v: v['phases'][1]['observed'].pop('native'),
                 lambda v: v['phases'][1]['observed']['native'].update(altDown=False),
                 lambda v: v['phases'][0]['observed']['native'].update(controlDown=False),
                 lambda v: v['phases'][1]['observed']['native'].update(captureWindow=99),
                 lambda v: v['phases'][1]['observed']['native'].update(altDeferred=False),
                 lambda v: v['phases'][1]['observed'].update(menuClosedAt=4200),
                 lambda v: v['phases'][2]['native']['before'].update(pid=78),
                 lambda v: v['phases'][2]['observed'].update(editor=False),
                 lambda v: v['phases'][2]['observed'].update(captures=99),
                 lambda v: v['phases'][2]['observed']['native'].update(completed=0),
                 lambda v: v['phases'][2].update(checkedAt=4304),
                 lambda v: v['done'].update(cleanup=[{'key': 'ALT', 'down': False, 'sent': 1, 'at': 4390}]),
                 lambda v: v.update(physicalUserDeviceVerified=True)]
        for edit in edits:
            with self.subTest(edit=edit):
                self.refuse(lambda p: self.input_edit(p, 1, edit))
        self.refuse(lambda p: p['rows'][1]['acquisition']['before'].update(altDeferredCount=0))
        self.refuse(lambda p: p['rows'][1]['completedNative'].update(altReplayedCount=1))

    def test_requires_real_alt_first_repeat_and_final_ack_after_all_releases(self):
        controls = [
            (2, lambda v: v['phases'][0]['native'].update(key='CTRL')),
            (2, lambda v: v['phases'][0]['observed']['native'].update(altDeferred=False)),
            (3, lambda v: v['phases'][1]['native'].update(down=False)),
            (3, lambda v: v['phases'][1]['observed']['native'].update(altDeferredCount=4)),
            (3, lambda v: v['phases'][1]['observed']['native'].update(altReplayedCount=1)),
            (3, lambda v: v['phases'][-1]['observed']['native'].update(altDown=True)),
            (3, lambda v: v['done'].update(at=v['phases'][-1]['checkedAt'] - 1)),
            (3, lambda v: v['done'].update(passed=False)),
        ]
        for index, edit in controls:
            with self.subTest(index=index, edit=edit):
                self.refuse(lambda p: self.input_edit(p, index, edit))

    def test_original_ndjson_rejects_missing_extra_reordered_or_changed_lines(self):
        def edit_stdout(value, operation):
            lines = value['driverOutput']['text'].splitlines(keepends=True)
            text = ''.join(operation(lines))
            raw = text.encode('utf-8')
            value['driverOutput'].update(text=text, size=len(raw), sha256=sha(raw))
        operations = [lambda lines: lines[:-1], lambda lines: lines + [lines[-1]],
                      lambda lines: [*lines[:1], lines[2], lines[1], *lines[3:]],
                      lambda lines: [lines[0].replace('"pid":77', '"pid":78'), *lines[1:]],
                      lambda lines: [*lines[:-1], lines[-1].rstrip('\r\n')],
                      lambda lines: [*lines[:-1], lines[-1].replace('"passed":true', '"passed":false')]]
        for operation in operations:
            with self.subTest(operation=operation):
                self.refuse(lambda p: self.input_edit(p, 1, lambda value: edit_stdout(value, operation), rebuild_output=False))
        self.refuse(lambda p: self.input_edit(p, 1, lambda v: v['phases'][0]['native']['before'].update(foreground='99'), rebuild_output=False),
                    'original User32 single-key phase')

    def test_typed_original_acknowledgement_fields_refuse_json_aliases(self):
        edits = [lambda v: v['request'].update(pid=77.0),
                 lambda v: v['ready']['observation'].update(threadId=88.0),
                 lambda v: v['phases'][0]['native'].update(index=False),
                 lambda v: v['phases'][0]['native'].update(sent=True),
                 lambda v: v['phases'][0]['native'].update(down=1),
                 lambda v: v['phases'][0].update(checkedAt=4135.0),
                 lambda v: v['phases'][1]['observed']['native'].update(altDown=1),
                 lambda v: v['phases'][1]['observed'].update(editor=0),
                 lambda v: v['phases'][1]['observed'].update(requests=4.0),
                 lambda v: v['done'].update(phaseCount=6.0)]
        for edit in edits:
            with self.subTest(edit=edit):
                self.refuse(lambda p: self.input_edit(p, 1, edit))

    def test_no_capture_controls_require_ordinary_dismissal_without_hidden_capture(self):
        controls = [
            (0, lambda v: v['phases'][0]['observed'].update(requests=11)),
            (0, lambda v: v['phases'][0]['observed'].update(captures=21)),
            (0, lambda v: v['phases'][1]['observed'].update(editor=True)),
            (0, lambda v: v['phases'][1]['observed'].update(menuClosedAt=None)),
            (0, lambda v: v['phases'][1]['observed']['native'].update(altReplayedCount=0)),
            (0, lambda v: v['phases'][1]['observed']['native'].update(altReplayedCount=2)),
            (1, lambda v: v['phases'][1]['observed']['native'].update(pending=True)),
            (2, lambda v: v['phases'][2]['observed']['native'].update(shortcutEnabled=True)),
            (2, lambda v: v['phases'][2]['observed']['native'].update(altDeferredCount=1)),
            (2, lambda v: v['phases'][2]['observed'].update(editor=True)),
        ]
        for index, edit in controls:
            with self.subTest(index=index, edit=edit):
                self.refuse(lambda p: self.input_edit(p, index, edit, negative=True))
        edits = [lambda p: p['negative'][0]['countsAfter'].update(captures=21),
                 lambda p: p['negative'][1]['after'].update(altReplayedCount=2),
                 lambda p: p['negative'][2]['before'].update(shortcutEnabled=True),
                 lambda p: p['negative'][0]['liveAfter'][0].update(webContentsId=22),
                 lambda p: p['negative'][1].update(screen=copy.deepcopy(p['rows'][0]['screen']))]
        for edit in edits:
            with self.subTest(edit=edit):
                self.refuse(edit)

    def test_requires_original_input_file_not_a_rebuilt_native_claim(self):
        self.refuse(lambda p: (self.directory / p['rows'][0]['input']['file']['name']).unlink(), 'original native input')
        self.refuse(lambda p: p['rows'][0]['input']['native'].update(released=False), 'original User32')
        self.refuse(lambda p: p['rows'][0]['input']['file'].update(sha256='0' * 64), 'original native input bytes')

    def test_measured_duration_roundtrip_keeps_original_stdout_without_pid_coercion(self):
        row = self.proof['rows'][0]
        original = copy.deepcopy(row['input']['native'])
        original['observations']['before']['elapsedMs'] = 2.0
        set_input(self.directory, row, original)
        row['input']['native']['observations']['before']['elapsedMs'] = 2
        self.assertIn(b'"elapsedMs":2.0', (self.directory / row['input']['file']['name']).read_bytes())
        self.assertTrue(self.verify()['passed'])
        for mutate in (lambda value: value['observations']['before'].update(elapsedMs=True),
                       lambda value: value['observations']['before']['state'].update(pid=77.0),
                       lambda value: value['observations']['before'].update(elapsedMs=3)):
            copy_value = copy.deepcopy(row['input']['native']); mutate(copy_value)
            self.assertFalse(reader.same_input_copy(original, copy_value))

    def test_rejects_changed_frozen_pixel_even_outside_menu(self):
        def edit(p):
            row = p['rows'][0]
            row['frozen'] = png(self.directory, row['frozen']['name'], row['frozen']['source'], change=(0, 0, (11, 20, 30, 255)))
        self.refuse(edit, 'editor bitmap')

    def test_rejects_missing_menu_pixel_with_consistent_original_png_hashes(self):
        def edit(p):
            for key in ('screen', 'frozen'):
                row = p['rows'][0]
                row[key] = png(self.directory, row[key]['name'], row[key]['source'], change=(12, 12, (53, 80, 100, 255)))
        self.refuse(edit, 'native menu pixels')

    def test_original_two_byte_compositor_limit_is_retained(self):
        for key in ('screen', 'frozen'):
            row = self.proof['rows'][0]
            row[key] = png(self.directory, row[key]['name'], row[key]['source'], change=(12, 12, (52, 80, 100, 255)))
        self.assertTrue(self.verify()['passed'])

    def test_requires_measured_popup_region_and_complete_unchanged_display(self):
        edits = [lambda p: p['rows'][0]['pixels']['region'].update(x=9),
                 lambda p: p['rows'][0]['pixels'].update(frameTolerance=3),
                 lambda p: p['rows'][0]['secondCapture']['display'].update(id=8),
                 lambda p: p['rows'][0]['acquisition']['display']['physicalBounds'].update(width=63),
                 lambda p: p['rows'][0]['target']['physicalPoint'].update(x=155),
                 lambda p: (self.directory / p['rows'][0]['referenceFirst']['name']).unlink()]
        for edit in edits:
            with self.subTest(edit=edit):
                self.refuse(edit)

    def test_live_pages_room_and_native_cancel_are_preserved(self):
        edits = [lambda p: p['rows'][0]['liveAfter'][0].update(webContentsId=22),
                 lambda p: p['rows'][0]['liveAfter'][0].update(epoch=3),
                 lambda p: p['rows'][0]['roomAfter']['slots'].update(p1='hidden'),
                 lambda p: p['rows'][0]['cancel'].update(source='CGEvent'),
                 lambda p: p['rows'][0]['cancel'].update(posted=False)]
        for edit in edits:
            with self.subTest(edit=edit):
                self.refuse(edit)

    def test_stable_menu_witness_requires_original_500_pixel_minimum(self):
        def image(changed):
            data = bytearray((10, 20, 30, 255) * 600)
            for index in range(changed):
                data[index * 4:index * 4 + 4] = bytes((50, 80, 100, 255))
            return {'width': 30, 'height': 20, 'data': data}
        closed, current = image(0), image(499)
        result = reader.menu_pixels(closed, current, current, current, {'x': 0, 'y': 0, 'width': 30, 'height': 20})
        self.assertEqual((result['stable'], result['missing'], result['matched']), (499, 0, False))
        current = image(500)
        result = reader.menu_pixels(closed, current, current, current, {'x': 0, 'y': 0, 'width': 30, 'height': 20})
        self.assertEqual((result['stable'], result['missing'], result['matched']), (500, 0, True))

    def test_actual_clock_sources_can_invert_only_one_ms_when_causally_ordered(self):
        # Execute the actual driver's default clock. The C++ arithmetic is
        # source-bound and modeled here; this portable test does not run Win32.
        tools = Path(__file__).parent
        spec = importlib.util.spec_from_file_location('menu_clock_driver', tools / 'mouse665-windows-capture-input.py')
        driver = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(driver)
        native = (tools.parent / 'desktop/mouse-native/capture-priority-windows.cc').read_text()
        bridge = (tools.parent / 'desktop/mouse-665-windows-capture-input.cjs').read_text()
        producer = (tools.parent / 'desktop/mouse-665-windows-native-menu-capture-smoke.cjs').read_text()
        self.assertIn('value.QuadPart/10000ULL-11644473600000ULL', native)
        # The installed producer supplies the UI thread's FILETIME clock.
        # Date.now is only the standalone bridge default, not the receipt clock.
        self.assertIn('GetSystemTimeAsFileTime(&time)', native)
        self.assertIn('{"capturePriorityClock",0,clockSample,', native)
        self.assertIn('napi_create_double(env,now(),&value)', native.split('napi_value clockSample(', 1)[1].split('\n', 1)[0])
        self.assertIn('const wallNow=()=>{const value=priority.capturePriorityClock();', producer)
        self.assertIn('runKeySequence({window:win,native:priority,order,wallNow,onPhase:', producer)
        self.assertIn('checkedAt:wallNow()', bridge)
        for boundary in ('row.menu.closedObservedAt', 'row.completedAt'):
            # Both the real capture and the no-capture branch must use this clock.
            self.assertEqual(producer.count(boundary + '='), 2)
            self.assertEqual(producer.count(boundary + '=wallNow();'), 2)
        self.assertIn("'at': round(time.time()*1000)", (tools / 'mouse665-windows-capture-input.py').read_text())
        for floor_ms in (4135, 4332, 4647):
            with self.subTest(floor_ms=floor_ms):
                with mock.patch.object(driver.time, 'time', return_value=(floor_ms + .6) / 1000):
                    rounded = driver.drive.__kwdefaults__['now']()
                later_filetime = 116444736000000000 + floor_ms * 10000 + 7000
                floored = later_filetime // 10000 - 11644473600000
                self.assertEqual((rounded, floored), (floor_ms + 1, floor_ms))

    def test_cross_clock_boundaries_accept_one_ms_and_refuse_two_ms(self):
        for edge in ('after', 'queued', 'done'):
            for delta in (1, 2):
                with self.subTest(edge=edge, delta=delta):
                    proof, _ = fixture(self.directory)
                    row = proof['rows'][1]
                    value = row['input']['native']
                    if edge == 'after':
                        value['phases'][0]['native']['after']['at'] = value['phases'][0]['checkedAt'] + delta
                        pattern = 'next User32 phase'
                    elif edge == 'queued':
                        phase = value['phases'][2]['native']
                        phase['postedAt'] = row['acquisition']['before']['queuedAt'] + delta
                        phase['after']['at'] = max(phase['after']['at'], phase['postedAt'])
                        pattern = 'original S-post'
                    else:
                        value['done']['at'] = row['menu']['closedObservedAt'] + delta
                        pattern = 'final native acknowledgement'
                    add_driver_output(value)
                    set_input(self.directory, row, value)
                    if delta == 1:
                        self.assertTrue(self.verify(proof)['passed'])
                    else:
                        with self.assertRaisesRegex(ValueError, pattern):
                            self.verify(proof)

    def test_each_clock_keeps_its_exact_order_across_application_acknowledgements(self):
        def ready_and_first_phase_in_same_millisecond(value):
            first = value['phases'][0]
            stamp = first['checkedAt'] + 1
            value['ready']['at'] = stamp
            first['native'].update(acknowledgedAt=stamp, postedAt=stamp)
            first['native']['before']['at'] = first['native']['after']['at'] = stamp
        proof, _ = fixture(self.directory)
        self.input_edit(proof, 1, ready_and_first_phase_in_same_millisecond)
        self.assertTrue(self.verify(proof)['passed'])

        def reverse_python_between_phases(value):
            first, second = value['phases'][:2]
            first['native']['after']['at'] = first['checkedAt'] + 1
            second['native']['acknowledgedAt'] = first['checkedAt']
        def reverse_javascript_between_phases(value):
            first, second = value['phases'][:2]
            stamp = first['checkedAt']
            second['native'].update(acknowledgedAt=stamp, postedAt=stamp)
            second['native']['before']['at'] = second['native']['after']['at'] = stamp
            second['checkedAt'] = stamp - 1
        for edit in (reverse_python_between_phases, reverse_javascript_between_phases,
                     lambda value: value['phases'][1]['native'].update(acknowledgedAt=value['phases'][0]['checkedAt'] - 1),
                     lambda value: value['phases'][0]['native']['before'].update(at=value['phases'][0]['native']['postedAt'] + 1)):
            with self.subTest(edit=edit):
                self.refuse(lambda p: self.input_edit(p, 1, edit), 'next User32 phase')

    def test_relaxed_edges_require_integer_floor_stamps_and_no_general_slack(self):
        for field in ('closedObservedAt', 'completedAt'):
            def edit(proof):
                row = proof['rows'][1]
                target = row['menu'] if field == 'closedObservedAt' else row
                target[field] = float(target[field])
            with self.subTest(field=field):
                self.refuse(edit, 'final native acknowledgement')
        for replacement in (4332.0, 4332.5):
            def edit(proof):
                row = proof['rows'][1]
                states = [row['acquisition']['before'], row['acquisition']['after'], row['completedNative']]
                states += [record['observed']['native'] for record in row['input']['native']['phases'][2:]]
                for state in states:
                    state['queuedAt'] = replacement
                set_input(self.directory, row, row['input']['native'])
            with self.subTest(queuedAt=replacement):
                self.refuse(edit, 'original S-post')
        self.refuse(lambda p: p['rows'][1]['menu'].update(closedObservedAt=p['rows'][1]['completedAt'] + 1),
                    'actual OS frame before that menu closes|real source request')


if __name__ == '__main__':
    unittest.main()
