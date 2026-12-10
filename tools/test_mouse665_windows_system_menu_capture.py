#!/usr/bin/env python3
"""Portable protocol/refusal fixtures; no User32 execution or native proof."""
import copy
import hashlib
import importlib.util
import json
import tempfile
from pathlib import Path
import unittest


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


reader = load('mouse665-windows-system-menu-capture-evidence.py')
keys, source = reader.keys, reader.source
OWNER = {'pid': 101, 'hwnd': '303'}
# Fixture input plans are independent of both the executable and its reader.
ORDERS = {
    'system-menu-escape': [('ESC', True), ('ESC', False)],
    'alt-space': [('ALT', True), ('SPACE', True), ('SPACE', False), ('ALT', False)],
    'ctrl-alt-s': [('CTRL', True), ('ALT', True), ('S', True), ('S', False), ('ALT', False), ('CTRL', False)],
    'alt-ctrl-s': [('ALT', True), ('CTRL', True), ('S', True), ('S', False), ('CTRL', False), ('ALT', False)],
    'alt-repeat-ctrl-s': [('ALT', True), ('ALT', True), ('CTRL', True), ('S', True), ('S', False), ('CTRL', False), ('ALT', False)],
    'alt-only': [('ALT', True), ('ALT', False)],
    'ctrl-alt-no-s': [('CTRL', True), ('ALT', True), ('ALT', False), ('CTRL', False)],
}


def originals(event):
    records = [event['ready'], *[row['native'] for row in event['phases']], event['done']]
    text = ''.join('MOUSE_665_CAPTURE_INPUT '+json.dumps(record)+'\n' for record in records)
    raw = text.encode('utf8')
    event['driverOutput'] = {'encoding': 'utf8', 'text': text, 'size': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
    return event


def state():
    return {'source': 'User32-WH_GETMESSAGE', 'pid': 101, 'threadId': 202, 'currentThreadId': 202, 'windowNumber': 303,
            'installed': True, 'owned': True, 'systemMenu': True, 'systemMenuLive': True, 'menuCount': 1, 'menuEpoch': 9,
            'nativeMenuOwner': 303, 'nativeMenuFlags': 4, 'nativeMenuEnterCount': 5, 'nativeMenuExitCount': 4,
            'nativeMenuCancelCount': 0, 'nativeAltCancelCount': 0, 'deliveryFailureCount': 0, 'menuBeganAt': 24,
            'controlDown': False, 'altDown': False, 'sDown': False, 'spaceDown': False, 'shortcutEnabled': True}


def observation(at):
    return {'source': 'User32 exact PID/HWND/UI-thread', 'pid': 101, 'threadId': 202, 'owner': '303',
            'foreground': '303', 'active': '303', 'focus': '303', 'capture': '404', 'at': at}


def sequence(order, states, start=10):
    request = {'schema': 1, **OWNER, 'threadId': 202, 'order': order}
    event = {'source': 'User32 SendInput acknowledged phases', 'request': request,
             'ready': {'type': 'ready', 'request': request.copy(), 'at': start, 'observation': observation(start)}, 'phases': []}
    held = set()
    for index, (key, down) in enumerate(ORDERS[order]):
        held.add(key) if down else held.discard(key)
        current = start+index*10
        seen = states(index, key, down)
        seen['native'].update(controlDown='CTRL' in held, altDown='ALT' in held, sDown='S' in held, spaceDown='SPACE' in held)
        if order == 'system-menu-escape':
            seen['native']['escapeDown'] = 'ESC' in held
        event['phases'].append({'native': {'type': 'phase', 'index': index, 'key': key, 'down': down, 'sent': 1,
                                         'acknowledgedAt': current+1, 'before': observation(current+2), 'postedAt': current+3, 'after': observation(current+4)},
                                'observed': seen, 'checkedAt': current+5})
    event['done'] = {'type': 'done', 'passed': True, 'phaseCount': len(event['phases']), 'cleanup': [], 'at': current+6}
    return originals(event)


def refusal_escapes(row, attempts=1, exit_phase=0):
    row['after'].update(serial=5, delivered=5, completed=5, lastNativeCancelRequested=False,
                        escapeDown=False, menuEndedAt=1)
    row['escapeSequences'] = []
    for attempt in range(attempts):
        start = 210 + 50*attempt
        closed_at = start + 10*exit_phase + 4
        def observed(index, key, down):
            state = copy.deepcopy(row['after'])
            closed = attempt == attempts-1 and index >= exit_phase
            if closed:
                state.update(menuCount=0, menuEpoch=10, nativeMenuExitCount=5, systemMenu=False,
                             systemMenuLive=False, menuEndedAt=closed_at, nativeMenuFlags=0, nativeMenuOwner=0)
            return {'native': state, 'menuClosedAt': closed_at if closed else None, 'editor': False,
                    **row['countsAfter']}
        row['escapeSequences'].append(sequence('system-menu-escape', observed, start))
    row['menu']['closedAt'] = closed_at


def opening():
    initial = state()
    before = {**initial, 'menuCount': 0, 'menuEpoch': 8, 'systemMenu': False, 'systemMenuLive': False,
              'nativeMenuEnterCount': 4, 'menuBeganAt': 1}
    event = sequence('alt-space', lambda index, *_: {'native': dict(before if index == 0 else initial), 'applicationBarVisible': False})
    return {'opening': {'before': before, 'applicationMenuAssigned': True, 'applicationBarVisible': False, 'input': event},
            'menuState': initial, 'menu': {'entered': initial.copy(), 'shownAt': initial['menuBeganAt'], 'closedAt': None}}


def native_observer():
    box = {'x': 100, 'y': 100, 'width': 220, 'height': 240}
    client, display = {'x': 0, 'y': 0, 'width': 1200, 'height': 760}, {'x': 0, 'y': 0, 'width': 1200, 'height': 800}
    point = {'x': 1100, 'y': 740}
    visible = {'visible': True, 'enabled': True, 'minimized': False, 'cloaked': False, 'cloakedHresult': 0}
    menu = {'hwnd': '404', 'pid': 101, 'threadId': 202, **visible, 'hmenu': '505', 'barHmenu': '505', 'bounds': box, 'barBounds': box.copy(),
            'items': [{'index': index, 'command': command, 'bounds': {'x': 102, 'y': 102+index*32, 'width': 216, 'height': 32}}
                      for index, command in enumerate([0xf120, 0xf010, 0xf000, 0xf020, 0xf030, 0xf060])]}
    return {'schema': 1, 'source': 'User32 exact system HMENU and popup HWND with bounded Z-order', 'dpiAwareness': 'PER_MONITOR_AWARE_V2', 'ownershipChecks': 2,
            'request': {'schema': 1, **OWNER, 'threadId': 202, 'clientBounds': client, 'displayBounds': display, 'point': point},
            'state': {**OWNER, **visible, 'threadId': 202, 'foreground': '303', 'clientBounds': client, 'menuOwner': '303', 'menuFlags': 4,
                      'menu': menu, 'point': point, 'pointWindow': {'hwnd': '306', 'pid': 101, 'threadId': 202, 'rootHwnd': '303'}},
            'zOrder': {'limit': 512, 'above': 1, 'visibleAbove': 1, 'cloakedAbove': 0, 'ownedMenuOverlap': 1, 'foreignOverlap': 0, 'menuSeen': True, 'reachedOwner': True},
            'startedAt': 30, 'observedAt': 31, 'elapsedMs': 1}


class InputTests(unittest.TestCase):
    def test_actual_alt_space_order_has_ack_before_each_next_phase(self):
        row = opening()
        reader.verify_opening(row, OWNER)
        self.assertEqual([entry['native']['key'] for entry in row['opening']['input']['phases']], ['ALT', 'SPACE', 'SPACE', 'ALT'])

    def test_opening_rejects_collapsed_keys_wrong_lifetime_or_fabricated_bar(self):
        mutations = [
            lambda row: row['opening']['input']['phases'][1]['native'].__setitem__('acknowledgedAt', 1),
            lambda row: row['opening']['input']['phases'][1]['observed']['native'].__setitem__('spaceDown', False),
            lambda row: row['opening']['input']['phases'][0]['observed'].__setitem__('applicationBarVisible', True),
            lambda row: row['opening']['before'].__setitem__('nativeMenuEnterCount', 4.0),
            lambda row: row['menu'].__setitem__('shownAt', 10),
            lambda row: row['opening']['input']['phases'][1]['observed']['native'].__setitem__('nativeMenuOwner', 304),
            lambda row: row['opening']['input']['phases'][1]['native'].__setitem__('index', True),
            lambda row: row['opening']['input']['done'].__setitem__('cleanup', [{'key': 'ALT', 'sent': 1}]),
        ]
        for index, mutate in enumerate(mutations):
            with self.subTest(index=index), self.assertRaises(ValueError):
                row = opening()
                mutate(row)
                reader.verify_opening(row, OWNER)

    def test_registered_staggered_orders_and_all_ordinary_alt_cases(self):
        for order, positive in [('ctrl-alt-s', True), ('alt-ctrl-s', True), ('alt-repeat-ctrl-s', True), ('alt-only', False), ('ctrl-alt-no-s', False), ('disabled-ctrl-alt-s', False)]:
            with self.subTest(order=order):
                disabled = order.startswith('disabled-')
                current, pressed, closed = state(), False, False
                current['shortcutEnabled'] = not disabled
                def states(index, key, down):
                    nonlocal pressed, closed
                    if key == 'S' and down:
                        pressed = True
                    if disabled and key == 'ALT' and not down or not disabled and not positive and key == 'ALT' and not down or positive and pressed:
                        closed = True
                    result = {**current, 'altDeferred': not disabled and key == 'ALT' and down and not pressed}
                    if closed:
                        result.update(menuCount=0, systemMenu=False, systemMenuLive=False, menuEpoch=10)
                    return {'native': result, 'menuClosedAt': 125 if closed else None, 'editor': positive and pressed,
                            'requests': 8+int(positive and pressed), 'captures': 12+int(positive and pressed)}
                row = {'menuState': current, 'trigger': order, 'countsBefore': {'requests': 8, 'captures': 12},
                       'input': sequence(order.removeprefix('disabled-'), states, 110)}
                reader.verify_input(row, OWNER, positive)

    def test_original_stdout_final_ack_and_exact_application_flags_are_required(self):
        def ready_after(event):
            event['ready']['observation']['at'] = 9999
            originals(event)
        def early_done(event):
            event['done']['at'] = event['phases'][-1]['native']['after']['at']
            originals(event)
        mutations = [lambda event: event.pop('driverOutput'),
                     lambda event: event['driverOutput'].update(text='unrelated\n'),
                     lambda event: event['driverOutput'].update(sha256='0'*64),
                     lambda event: event['phases'][0]['native'].update(pid=101),
                     lambda event: event['phases'][0].update(checkedAt=15.0),
                     lambda event: event['phases'][0]['observed']['native'].update(owned=1),
                     ready_after, early_done]
        for index, mutate in enumerate(mutations):
            with self.subTest(index=index), self.assertRaises(ValueError):
                row = opening()
                mutate(row['opening']['input'])
                reader.verify_opening(row, OWNER)

    def test_round_to_floor_edges_allow_only_one_millisecond(self):
        for edge in ('phase-after', 'space-post'):
            for delta in (1, 2):
                with self.subTest(edge=edge, delta=delta):
                    row = opening()
                    event = row['opening']['input']
                    if edge == 'phase-after':
                        phase = event['phases'][0]
                        phase['native']['after']['at'] = phase['checkedAt'] + delta
                        refusal = 'before Mouse acknowledged the prior phase'
                    else:
                        phase = event['phases'][1]
                        phase['native']['postedAt'] = row['menuState']['menuBeganAt'] + delta
                        phase['native']['after']['at'] = phase['native']['postedAt']
                        phase['checkedAt'] = max(phase['checkedAt'], phase['native']['after']['at'])
                        refusal = 'menu entry is not correlated with the posted Space key'
                    originals(event)
                    if delta == 1:
                        reader.verify_opening(row, OWNER)
                    else:
                        with self.assertRaisesRegex(ValueError, refusal):
                            reader.verify_opening(row, OWNER)

    def test_fractional_native_menu_begin_preserves_its_existing_contract(self):
        # Native menuBeganAt uses fmax(now(), previous + .001). Preserve that
        # real tie-break value and its exact lifecycle binding, not an int alias.
        for posted in (25, 26):
            with self.subTest(posted=posted):
                row = opening()
                event = row['opening']['input']
                row['menuState']['menuBeganAt'] = 24.001
                row['menu']['entered']['menuBeganAt'] = 24.001
                row['menu']['shownAt'] = 24.001
                for record in event['phases'][1:]:
                    record['observed']['native']['menuBeganAt'] = 24.001
                phase = event['phases'][1]
                phase['native']['postedAt'] = phase['native']['after']['at'] = posted
                phase['checkedAt'] = max(phase['checkedAt'], posted)
                originals(event)
                if posted == 25:
                    reader.verify_opening(row, OWNER)
                else:
                    with self.assertRaisesRegex(ValueError, 'menu entry is not correlated with the posted Space key'):
                        reader.verify_opening(row, OWNER)

    def test_cross_clock_edges_still_require_typed_python_and_javascript_stamps(self):
        for target in ('after', 'checked', 'posted', 'done'):
            for alias in ('float', 'bool'):
                with self.subTest(target=target, alias=alias):
                    row = opening()
                    event = row['opening']['input']
                    if target == 'after':
                        container, key = event['phases'][0]['native']['after'], 'at'
                    elif target == 'checked':
                        container, key = event['phases'][0], 'checkedAt'
                    elif target == 'posted':
                        container, key = event['phases'][1]['native'], 'postedAt'
                    else:
                        container, key = event['done'], 'at'
                    container[key] = float(container[key]) if alias == 'float' else True
                    originals(event)
                    with self.assertRaises(ValueError):
                        reader.verify_opening(row, OWNER)

    def test_ack_and_native_to_javascript_order_get_no_general_slack(self):
        for boundary in ('python-phase', 'javascript-ack', 'javascript-order', 'javascript-done', 'python-done', 'native-menu-check'):
            with self.subTest(boundary=boundary):
                row = opening()
                event = row['opening']['input']
                first, second = event['phases'][:2]
                refusal = 'before Mouse acknowledged the prior phase'
                if boundary == 'python-phase':
                    first['native']['after']['at'] = first['checkedAt'] + 1
                    second['native']['acknowledgedAt'] = first['checkedAt']
                elif boundary == 'javascript-ack':
                    second['native']['acknowledgedAt'] = first['checkedAt'] - 1
                elif boundary == 'javascript-order':
                    stamp = first['checkedAt']
                    second['native'].update(acknowledgedAt=stamp, postedAt=stamp)
                    second['native']['before']['at'] = second['native']['after']['at'] = stamp
                    second['checkedAt'] = stamp - 1
                elif boundary == 'javascript-done':
                    event['done']['at'] = event['phases'][-1]['checkedAt'] - 1
                    refusal = 'final original acknowledgement'
                elif boundary == 'python-done':
                    last = event['phases'][-1]
                    last['native']['after']['at'] = last['checkedAt'] + 1
                    event['done']['at'] = last['checkedAt']
                    refusal = 'final original acknowledgement'
                else:
                    second['checkedAt'] = row['menuState']['menuBeganAt'] - 1
                    refusal = 'menu entry is not correlated with the posted Space key'
                originals(event)
                with self.assertRaisesRegex(ValueError, refusal):
                    reader.verify_opening(row, OWNER)


class SourceTests(unittest.TestCase):
    def test_exact_hmenu_popup_and_z_order_observation(self):
        value = native_observer()
        self.assertEqual(reader.verify_observer(value, OWNER, 202), value['state'])

    def test_refuses_foreign_menu_aliases_occlusion_and_outside_input(self):
        mutations = [
            lambda v: v['state'].__setitem__('menuOwner', '999'),
            lambda v: v['state']['menu'].__setitem__('barHmenu', '506'),
            lambda v: v['state']['menu'].__setitem__('hwnd', '303'),
            lambda v: v['state']['menu'].__setitem__('pid', 101.0),
            lambda v: v['state'].__setitem__('menuFlags', False),
            lambda v: v['zOrder'].__setitem__('foreignOverlap', 1),
            lambda v: v['zOrder'].__setitem__('ownedMenuOverlap', True),
            lambda v: v['state']['pointWindow'].__setitem__('rootHwnd', '404'),
            lambda v: v['state']['menu']['items'][0].__setitem__('command', True),
            lambda v: v['request'].__setitem__('threadId', True),
            lambda v: v.__setitem__('ownershipChecks', 2.0),
            lambda v: v.__setitem__('elapsedMs', 1001),
        ]
        for index, mutate in enumerate(mutations):
            with self.subTest(index=index), self.assertRaises(ValueError):
                value = native_observer()
                mutate(value)
                reader.verify_observer(value, OWNER, 202)

    def test_original_menu_pixels_reject_early_dismissal_and_one_changed_pixel(self):
        def image(value):
            return {'width': 30, 'height': 30, 'data': bytes([value, value, value, 255])*900}
        images = {'closed': image(0), 'referenceFirst': image(50), 'referenceSecond': image(50), 'screen': image(50)}
        region = {'x': 0, 'y': 0, 'width': 30, 'height': 30}
        self.assertTrue(reader.menu_pixels(images, region)['matched'])
        self.assertFalse(reader.menu_pixels({**images, 'screen': image(0)}, region)['matched'])
        bad = {**images['screen'], 'data': bytes([0, 0, 0, 255])+images['screen']['data'][4:]}
        result = reader.menu_pixels({**images, 'screen': bad}, region)
        self.assertEqual(result['missing'], 1)
        self.assertFalse(result['matched'])


class CompletionTests(unittest.TestCase):
    def fixture(self):
        initial = state()
        before = {**initial, 'pending': True, 'pendingSerial': 1, 'pendingMenuEpoch': 9, 'delivered': 1,
                  'lastSystemMenu': True, 'lastInputBoundary': 'User32-WH_MSGFILTER', 'lastTrigger': 1, 'deliveredAt': 102}
        completion = {**initial, 'systemMenu': False, 'systemMenuLive': False, 'menuCount': 0, 'menuEpoch': 10,
                      'completed': 1, 'lastCaptured': True, 'pending': False, 'lastNativeCancelRequested': True,
                      'nativeMenuExitCount': 5, 'nativeMenuCancelCount': 1}
        return {'trigger': 'button', 'menuState': initial, 'startedAt': 100, 'completedAt': 120,
                'menu': {'shownAt': 24, 'closedAt': 111}, 'completedNative': completion,
                'acquisition': {'before': before, 'after': before.copy(), 'startedAt': 103, 'completedAt': 110}}

    def test_frame_exists_before_owned_cancel_and_actual_exit(self):
        reader.verify_completion(self.fixture(), OWNER)

    def test_rejects_early_exit_stale_serial_and_integer_aliases(self):
        mutations = [
            lambda row: row['menu'].__setitem__('closedAt', 109),
            lambda row: row['acquisition']['before'].__setitem__('delivered', True),
            lambda row: row['completedNative'].__setitem__('completed', True),
            lambda row: row['completedNative'].__setitem__('nativeMenuCancelCount', True),
            lambda row: row['acquisition']['before'].__setitem__('pendingMenuEpoch', 8),
            lambda row: row['completedNative'].__setitem__('nativeMenuExitCount', 4),
            lambda row: row['acquisition']['before'].__setitem__('lastInputBoundary', 'User32-WH_GETMESSAGE'),
            lambda row: row['acquisition']['before'].__setitem__('nativeMenuOwner', 999),
            lambda row: row['acquisition']['after'].__setitem__('pending', 1),
            lambda row: row['acquisition']['after'].__setitem__('pendingSerial', 1.0),
        ]
        for index, mutate in enumerate(mutations):
            with self.subTest(index=index), self.assertRaises(ValueError):
                row = self.fixture()
                mutate(row)
                reader.verify_completion(row, OWNER)


def complete_fixture(directory):
    """Whole packet with explicit synthetic OS boundaries and real PNG bytes."""
    raster = load('test_mouse665_windows_native_menu_capture_evidence.py')
    owner = {**OWNER, 'source': {'sha': 'a'*40, 'runId': '123', 'attempt': '1'},
             'execution': {'sha': 'a'*40, 'runId': '123', 'attempt': '1'},
             'package': {'name': 'Mouse-Browser-6.0.65-win-x64.exe', 'size': 60000000, 'sha256': 'b'*64},
             'installed': {'executableSha256': 'c'*64, 'asarSha256': 'd'*64, 'nativeAddonSha256': 'e'*64},
             'startedAt': 1, 'completedAt': 1000, 'checks': {}}
    proof = {key: copy.deepcopy(owner[key]) for key in ('pid', 'hwnd', 'source', 'execution', 'package', 'installed')}
    proof.update(schema='mouse65-windows-system-menu-capture/v1', passed=True, actualInstalled=True,
                 fixtureOnly=True, physicalUserDeviceVerified=False, platform='win32', arch='x64',
                 version='6.0.65', startedAt=2, completedAt=900, rows=[], negative=[])
    room = {'ids': ['page-a'], 'desktopId': 'desk-a', 'tree': {'id': 'p1'}, 'slots': {'p1': 'page-a'}, 'active': 'p1'}
    live = [{'id': 'page-a', 'webContentsId': 7, 'url': 'https://fixture.example/', 'epoch': 1,
             'visible': True, 'bounds': {'x': 0, 'y': 4, 'width': 64, 'height': 52}}]
    def witness(at):
        value = native_observer()
        value.update(startedAt=at, observedAt=at, elapsedMs=0)
        client, display = {'x': 0, 'y': 0, 'width': 64, 'height': 60}, {'x': 0, 'y': 0, 'width': 64, 'height': 64}
        value['request'].update(clientBounds=client, displayBounds=display, point={'x': 56, 'y': 56})
        value['state'].update(clientBounds=client.copy(), point={'x': 56, 'y': 56})
        value['state']['menu'].update(bounds={'x': 8, 'y': 8, 'width': 40, 'height': 36},
                                      barBounds={'x': 8, 'y': 8, 'width': 40, 'height': 36})
        for index, item in enumerate(value['state']['menu']['items']):
            item['bounds'] = {'x': 10, 'y': 10+index*5, 'width': 36, 'height': 5}
        return value
    def acquisition(initial, at, pending=False, trigger=1):
        native = copy.deepcopy(initial)
        if pending:
            native.update(pending=True, pendingSerial=1, pendingMenuEpoch=9, delivered=1,
                          lastSystemMenu=True, lastInputBoundary='User32-WH_MSGFILTER' if trigger == 1 else 'User32-WH_GETMESSAGE',
                          lastTrigger=trigger, deliveredAt=at)
        display = {'id': 1, 'bounds': {'x': 0, 'y': 0, 'width': 64, 'height': 64}, 'scaleFactor': 1,
                   'physicalBounds': {'x': 0, 'y': 0, 'width': 64, 'height': 64}}
        return {'before': native, 'after': copy.deepcopy(native), 'ownerBefore': witness(at), 'ownerAfter': witness(at),
                'startedAt': at, 'completedAt': at, 'observedAt': at, 'backend': 'desktopCapturer', 'display': display}
    def row_for(trigger):
        row = opening()
        row.update(scene='system-native', trigger=trigger, roomBefore=copy.deepcopy(room), roomAfter=copy.deepcopy(room),
                   liveBefore=copy.deepcopy(live), liveAfter=copy.deepcopy(live),
                   countsBefore={'requests': 8, 'captures': 12}, startedAt=100, completedAt=500)
        return row
    def input_event(row, positive):
        disabled, pressed, closed, closed_at = row['trigger'].startswith('disabled-'), False, False, None
        row['menuState']['shortcutEnabled'] = not disabled
        row['menu']['entered']['shortcutEnabled'] = not disabled
        for entry in row['opening']['input']['phases']:
            entry['observed']['native']['shortcutEnabled'] = not disabled
        def observed(index, key, down):
            nonlocal pressed, closed, closed_at
            pressed = pressed or key == 'S' and down
            closed = closed or (positive and pressed) or (disabled and key == 'ALT' and down) or (not positive and key == 'ALT' and not down)
            if closed and closed_at is None: closed_at = 110+index*10+4
            native = copy.deepcopy(row['menuState'])
            native.update(altDeferred=not disabled and key == 'ALT' and down and not pressed)
            if closed: native.update(menuCount=0, systemMenu=False, systemMenuLive=False, menuEpoch=10)
            return {'native': native, 'menuClosedAt': closed_at, 'editor': positive and pressed,
                    'requests': 8+int(positive and pressed), 'captures': 12+int(positive and pressed)}
        event = sequence(row['trigger'].removeprefix('disabled-'), observed, 110)
        row['menu']['closedAt'] = closed_at
        return event
    def footer(at):
        before = witness(at)
        return {'schema': 1, 'source': 'User32 SendInput', 'trigger': 'button', 'physicalUserDeviceVerified': False,
                'request': copy.deepcopy(before['request']), 'observations': {'before': before}, 'passed': True,
                'cursorBefore': before['request']['point'].copy(), 'startedAt': at, 'completedAt': at+6,
                'phases': [{'name': name, 'key': 'LBUTTON', 'down': down, 'sent': 1, 'startedAt': t, 'at': t+1}
                           for name, down, t in [('buttonDown', True, at+1), ('buttonUp', False, at+4)]],
                'cleanup': [], 'released': True}
    for trigger in ('button', 'ctrl-alt-s', 'alt-ctrl-s', 'alt-repeat-ctrl-s'):
        row = row_for(trigger)
        if trigger == 'button':
            row['buttonInput'] = footer(110)
        row['input'] = {'source': 'User32', 'pid': 101, 'trigger': 'button', 'posted': True} if trigger == 'button' else input_event(row, True)
        at = 130 if trigger == 'button' else next(entry['native']['postedAt'] for entry in row['input']['phases'] if entry['native']['key'] == 'S' and entry['native']['down'])
        row['references'] = {'first': acquisition(row['menuState'], 60), 'second': acquisition(row['menuState'], 70)}
        row['acquisition'] = acquisition(row['menuState'], at, True, 1 if trigger == 'button' else 2)
        row['menu']['closedAt'] = at+1
        row['completedNative'] = {**copy.deepcopy(row['menuState']), 'systemMenu': False, 'systemMenuLive': False,
                                 'menuCount': 0, 'menuEpoch': 10, 'completed': 1, 'lastCaptured': True, 'pending': False,
                                 'lastNativeCancelRequested': True, 'nativeMenuExitCount': 5, 'nativeMenuCancelCount': 1}
        row['countsAfter'] = {'requests': 9, 'captures': 13}
        images = {}
        for key, suffix in [('closed', 'closed'), ('referenceFirst', 'menu-first'), ('referenceSecond', 'menu-second'), ('screen', 'screen'), ('frozen', 'frozen')]:
            origin = 'production capture editor original bitmap' if key == 'frozen' else 'first production globalCapture.acquire(display) frame' if key == 'screen' else 'original OS reference; production globalCapture.acquire'
            row[key] = raster.png(directory, 'capture65-windows-system-menu-'+trigger+'-'+suffix+'.png', origin, menu=key != 'closed')
            images[key] = reader.base.pixels.decode_png((directory / row[key]['name']).read_bytes())
        row['pixels'] = reader.menu_pixels(images, {'x': 8, 'y': 8, 'width': 40, 'height': 36})
        row['cancel'] = {'source': 'User32', 'pid': 101, 'key': 'ESC', 'posted': True}
        proof['rows'].append(row)
    for trigger in ('alt-only', 'ctrl-alt-no-s', 'disabled-ctrl-alt-s'):
        row = row_for(trigger)
        row['input'] = input_event(row, False)
        row['after'] = {**copy.deepcopy(row['menuState']), 'menuCount': 0, 'systemMenuLive': False,
                        'altDeferred': False, 'nativeAltCancelCount': 0 if trigger.startswith('disabled-') else 1,
                        'nativeMenuExitCount': 5}
        row['countsAfter'] = row['countsBefore'].copy()
        proof['negative'].append(row)
    failure = row_for('acquisition-refusal')
    failure['buttonInput'] = footer(151)
    failure.update(before=copy.deepcopy(failure['menuState']), after={**copy.deepcopy(failure['menuState']), 'pending': False, 'lastCaptured': False},
                   ownerBefore=witness(150), ownerAfter=witness(160), refusalObservedAt=200,
                   error='Mouse65 isolated system-menu acquisition refusal', countsAfter={'requests': 9, 'captures': 12},
                   input={'source': 'User32', 'pid': 101, 'trigger': 'button', 'posted': True},
                   cancel={'source': 'User32', 'pid': 101, 'key': 'ESC', 'posted': True})
    refusal_escapes(failure)
    proof['failureCase'] = failure
    owner['checks']['systemMenu'] = copy.deepcopy(proof)
    (directory / 'windows-system-menu-capture65.json').write_text(json.dumps(proof), encoding='utf8')
    return proof, owner


class WholeSystemMenuTests(unittest.TestCase):
    def test_only_the_original_live_refused_menu_can_receive_a_second_escape(self):
        with tempfile.TemporaryDirectory() as temporary:
            row = complete_fixture(Path(temporary))[0]['failureCase']
            for attempts in (1, 2):
                for exit_phase in (0, 1):
                    refusal_escapes(row, attempts, exit_phase)
                    reader.verify_refusal_escape(row, OWNER)
            def rejected(mutate):
                trial = copy.deepcopy(row)
                first, last = trial['escapeSequences']
                mutate(trial, first, last)
                with self.assertRaises(ValueError):
                    reader.verify_refusal_escape(trial, OWNER)
            for mutate in (
                lambda r, a, b: r.pop('escapeSequences'),
                lambda r, a, b: r.update(escapeSequences=[]),
                lambda r, a, b: r['escapeSequences'].append(b),
                lambda r, a, b: r['escapeSequences'].reverse(),
                lambda r, a, b: a['phases'].pop(),
                lambda r, a, b: b['request'].update(order='fullscreen-escape'),
                lambda r, a, b: (a['ready']['observation'].update(active='909'), originals(a)),
                lambda r, a, b: (b['phases'][1]['native']['before'].update(foreground='909'), originals(b)),
                lambda r, a, b: b['driverOutput'].update(sha256='a'*64),
                lambda r, a, b: a['phases'][1].update(observed=b['phases'][1]['observed']),
                lambda r, a, b: b['phases'][1].update(observed=a['phases'][1]['observed']),
                lambda r, a, b: r.update(refusalObservedAt=211),
                lambda r, a, b: r.update(completedAt=271),
                lambda r, a, b: r['menu'].update(closedAt=299),
                lambda r, a, b: a['phases'][1]['observed'].update(editor=True),
                lambda r, a, b: b['phases'][1]['observed'].update(captures=13),
                lambda r, a, b: b['phases'][0]['observed'].update(requests=10),
                lambda r, a, b: a['phases'][0]['observed'].update(menuClosedAt=214),
            ):
                rejected(mutate)
            for attempt, index in ((0, 0), (0, 1), (1, 0), (1, 1)):
                for key, value in (('owned', False), ('pid', 7), ('menuEpoch', 99), ('menuBeganAt', 25),
                                   ('nativeMenuEnterCount', 6), ('nativeMenuExitCount', 8),
                                   ('nativeMenuCancelCount', 1), ('nativeAltCancelCount', 1),
                                   ('deliveryFailureCount', 1), ('lastNativeCancelRequested', True),
                                   ('lastCaptured', True), ('pending', True), ('escapeDown', bool(index)),
                                   ('menuEndedAt', 444), ('serial', 6), ('completed', 5.0)):
                    with self.subTest(attempt=attempt, index=index, key=key):
                        rejected(lambda r, a, b: (a,b)[attempt]['phases'][index]['observed']['native'].update({key:value}))

    def test_footer_requires_an_owned_parked_pair_and_rejects_foreign_or_reordered_input(self):
        with tempfile.TemporaryDirectory() as temporary:
            proof, _ = complete_fixture(Path(temporary))
            for base in (proof['rows'][0], proof['failureCase']):
                reference = base.get('ownerBefore') or base['references']['second']['ownerAfter']
                reader.verify_button(base, OWNER, reference)
                for change in (lambda b: b.update(released=False), lambda b: b.update(cleanup=[1]),
                               lambda b: b['cursorBefore'].update(x=33), lambda b: b.update(completedAt=1),
                               lambda b: b['observations']['before']['state']['menu'].update(hwnd='2222'),
                               lambda b: b['phases'][0].update(sent=True), lambda b: b['phases'].reverse(),
                               lambda b: b['phases'].pop(), lambda b: b.update(startedAt=True)):
                    row = copy.deepcopy(base)
                    change(row['buttonInput'])
                    with self.assertRaises(ValueError):
                        reader.verify_button(row, OWNER, reference)

    def test_complete_original_packets_and_bgra_raster_hashes_are_read(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            proof, owner = complete_fixture(directory)
            result = reader.verify_system(directory, owner)
            self.assertEqual(result['caseCount'], 8)
            self.assertEqual(len(list(directory.iterdir())), 21)
            self.assertTrue(result['passed'])
            first = proof['rows'][0]['screen']
            decoded = reader.base.pixels.decode_png((directory / first['name']).read_bytes())
            self.assertEqual(first['pixelsSha256'], reader.base.bgra_hash(decoded))
            self.assertNotEqual(first['pixelsSha256'], reader.base.digest(decoded['data']))

    def test_nested_owner_mismatch_and_changed_original_png_are_refused(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            proof, owner = complete_fixture(directory)
            owner['checks']['systemMenu']['completedAt'] -= 1
            with self.assertRaisesRegex(ValueError, 'complete SystemMenu'):
                reader.verify_system(directory, owner)
            owner['checks']['systemMenu'] = copy.deepcopy(proof)
            file = directory / proof['rows'][0]['screen']['name']
            data = bytearray(file.read_bytes());data[-20] ^= 1;file.write_bytes(data)
            with self.assertRaises(ValueError):
                reader.verify_system(directory, owner)


if __name__ == '__main__':
    unittest.main()
