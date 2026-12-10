#!/usr/bin/env python3
"""Independent original-pixel reader for the installed Windows system menu."""
from pathlib import Path
import importlib.util


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


base = load('mouse665-windows-capture-evidence.py')
common = load('mouse665-windows-common.py')
keys = load('mouse665-windows-capture-input-evidence.py')
source = load('mouse665-windows-system-menu-source.py')
need, integer, finite, exact, handle = keys.need, keys.integer, keys.finite, keys.exact, keys.handle
POSITIVES = ['button', 'ctrl-alt-s', 'alt-ctrl-s', 'alt-repeat-ctrl-s']
NEGATIVES = ['alt-only', 'ctrl-alt-no-s', 'disabled-ctrl-alt-s']


def request(state, pid, order):
    need(integer(state.get('windowNumber'), 1) and integer(state.get('threadId'), 1), 'actual native HWND/UI thread required')
    return {'schema': 1, 'pid': pid, 'hwnd': str(state['windowNumber']), 'threadId': state['threadId'], 'order': order}


def system_state(state, initial, pid):
    keys.native_state(state, request(initial, pid, 'alt-space'))
    need(state.get('owned') is True and state.get('systemMenu') is True and state.get('systemMenuLive') is True
         and state.get('menuCount') == 1 and integer(state.get('nativeMenuOwner'), 1)
         and state['nativeMenuOwner'] == initial['windowNumber'] and integer(state.get('nativeMenuFlags')) and state['nativeMenuFlags'] & 4,
         'actual own User32 system-menu mode required')
    for name in ('nativeMenuEnterCount', 'nativeMenuExitCount', 'nativeMenuCancelCount', 'nativeAltCancelCount', 'deliveryFailureCount'):
        need(integer(state.get(name)), 'actual native lifecycle counter required: ' + name)
    need(finite(state.get('menuBeganAt')) and state['menuBeganAt'] > 0, 'actual menu start time required')
    for name in ('pid', 'windowNumber', 'threadId', 'menuEpoch', 'menuBeganAt', 'nativeMenuEnterCount', 'nativeMenuExitCount', 'nativeMenuCancelCount'):
        need(exact(state.get(name), initial.get(name)), 'original menu lifetime differs: ' + name)


def contained(box, outer):
    return box['x'] >= outer['x'] and box['y'] >= outer['y'] and box['x']+box['width'] <= outer['x']+outer['width'] and box['y']+box['height'] <= outer['y']+outer['height']


def verify_observer(value, owner, thread):
    need(type(value) is dict and value.get('schema') == 1 and type(value['schema']) is int
         and value.get('source') == 'User32 exact system HMENU and popup HWND with bounded Z-order'
         and value.get('dpiAwareness') == 'PER_MONITOR_AWARE_V2' and type(value.get('ownershipChecks')) is int and value['ownershipChecks'] == 2,
         'actual passive User32 system-menu observation required')
    req = source.request(value.get('request'))
    need(req['pid'] == owner['pid'] and req['hwnd'] == owner['hwnd'] and req['threadId'] == thread, 'passive observer owner differs')
    state, menu = value.get('state', {}), value.get('state', {}).get('menu', {})
    for entry, hwnd in ((state, owner['hwnd']), (menu, menu.get('hwnd'))):
        need(handle(hwnd) and hwnd != '0' and entry.get('hwnd') == hwnd and integer(entry.get('pid'), 1) and entry['pid'] == owner['pid']
             and integer(entry.get('threadId'), 1) and entry['threadId'] == thread, 'observed HWND identity differs')
        need(entry.get('visible') is True and entry.get('enabled') is True and entry.get('minimized') is False
             and entry.get('cloaked') is False and type(entry.get('cloakedHresult')) is int and entry['cloakedHresult'] == 0,
             'actual source or menu is unavailable')
    need(menu['hwnd'] != owner['hwnd'] and state.get('foreground') in (owner['hwnd'], menu['hwnd'])
         and state.get('menuOwner') == owner['hwnd'] and integer(state.get('menuFlags')) and state['menuFlags'] & 4,
         'menu belongs to another active owner')
    need(handle(menu.get('hmenu')) and menu['hmenu'] != '0' and menu.get('barHmenu') == menu['hmenu'], 'actual popup HMENU differs from GetSystemMenu')
    need(source.rectangle(menu.get('bounds')) and source.rectangle(menu.get('barBounds')) and contained(menu['barBounds'], menu['bounds'])
         and exact(state.get('clientBounds'), req['clientBounds']) and contained(req['clientBounds'], req['displayBounds'])
         and contained(menu['bounds'], req['displayBounds']), 'actual native menu geometry differs')
    items = menu.get('items')
    need(type(items) is list and 6 <= len(items) <= 32, 'bounded actual system items required')
    for index, item in enumerate(items):
        need(type(item) is dict and set(item) == {'index', 'command', 'bounds'} and type(item['index']) is int and item['index'] == index
             and type(item['command']) is int and 0 <= item['command'] <= 0xffffffff
             and source.rectangle(item['bounds']) and contained(item['bounds'], menu['bounds']), 'actual system-menu item differs')
    need({0xf120, 0xf010, 0xf000, 0xf020, 0xf030, 0xf060} <= {item['command'] for item in items}, 'window system commands are absent')
    point = state.get('pointWindow', {})
    need(exact(state.get('point'), req['point']) and point.get('rootHwnd') == owner['hwnd'] and handle(point.get('hwnd'))
         and point['hwnd'] != '0' and integer(point.get('pid'), 1) and point['pid'] == owner['pid']
         and integer(point.get('threadId'), 1) and point['threadId'] == thread, 'actual screenshot hit is outside its main client')
    z = value.get('zOrder', {})
    need(set(z) == {'limit', 'above', 'visibleAbove', 'cloakedAbove', 'ownedMenuOverlap', 'foreignOverlap', 'menuSeen', 'reachedOwner'}
         and all(integer(z.get(key)) for key in ('limit', 'above', 'visibleAbove', 'cloakedAbove', 'ownedMenuOverlap', 'foreignOverlap'))
         and z['limit'] == 512 and 1 <= z['above'] <= 512 and z['visibleAbove'] >= 1 and z['visibleAbove']+z['cloakedAbove'] <= z['above']
         and z['ownedMenuOverlap'] == 1 and z['foreignOverlap'] == 0 and z['menuSeen'] is True and z['reachedOwner'] is True,
         'bounded native Z-order does not prove the original system menu')
    need(all(finite(value.get(key)) for key in ('startedAt', 'observedAt', 'elapsedMs'))
         and 0 <= value['elapsedMs'] <= 1000 and 0 <= value['observedAt']-value['startedAt'] <= 1000,
         'passive native observation exceeded its lifetime')
    return state


def verify_opening(row, owner):
    opening, initial = row.get('opening', {}), row.get('menuState', {})
    before = opening.get('before', {})
    req = request(initial, owner['pid'], 'alt-space')
    need(req['hwnd'] == owner['hwnd'], 'system-menu lifetime belongs to another main HWND')
    keys.native_state(before, req)
    need(integer(before.get('nativeMenuEnterCount')) and integer(before.get('nativeMenuExitCount')), 'actual pre-opener lifecycle counters required')
    need(before.get('menuCount') == 0 and opening.get('applicationMenuAssigned') is True and opening.get('applicationBarVisible') is False,
         'actual frameless main opening state differs')
    def phase(record, state, held, index):
        need(record['observed'].get('applicationBarVisible') is False, 'a visual application bar appeared')
        if index == 0:
            need(state['menuCount'] == 0 and state.get('systemMenu') is False, 'opener Alt was incorrectly retained as an existing menu')
        else:
            system_state(state, initial, owner['pid'])
            if index == 1:
                # Python rounds postedAt; native now() floors milliseconds and
                # may retain its existing fractional menu-lifetime tie-break.
                need(record['native']['postedAt'] <= initial['menuBeganAt'] + 1
                     and initial['menuBeganAt'] <= record['checkedAt'],
                     'actual menu entry is not correlated with the posted Space key')
    keys.verify_sequence(opening.get('input'), req, phase)
    system_state(initial, initial, owner['pid'])
    need(exact(row.get('menu', {}).get('entered'), initial) and exact(row['menu'].get('shownAt'), initial['menuBeganAt']), 'actual opening receipt differs from the captured native lifetime')
    need(initial['nativeMenuEnterCount'] == before.get('nativeMenuEnterCount', -2)+1
         and exact(initial['nativeMenuExitCount'], before.get('nativeMenuExitCount')),
         'actual WM_ENTERMENULOOP was not observed once for this opener')


def verify_input(row, owner, positive):
    initial = row['menuState']
    disabled = row['trigger'].startswith('disabled-')
    req = request(initial, owner['pid'], row['trigger'].removeprefix('disabled-'))
    pressed, closed = False, False
    def phase(record, state, held, index):
        nonlocal pressed, closed
        event, seen = record['native'], record['observed']
        need(state.get('shortcutEnabled') is (not disabled), 'registered screenshot shortcut differs')
        if event['key'] == 'S' and event['down']:
            pressed = True
        if positive and pressed:
            need(seen.get('editor') is True and type(seen.get('requests')) is int and seen['requests'] == row['countsBefore']['requests']+1
                 and type(seen.get('captures')) is int and seen['captures'] == row['countsBefore']['captures']+1, 'the actual screenshot did not complete before the next key')
        elif not disabled and event['key'] == 'ALT' and not event['down'] and not pressed:
            need(finite(seen.get('menuClosedAt')) and state['menuCount'] == 0 and state.get('systemMenuLive') is False, 'ordinary held Alt did not close its own menu on release')
            closed = True
        elif not disabled and not pressed and not closed:
            system_state(state, initial, owner['pid'])
            need(seen.get('menuClosedAt') is None, 'source system menu closed before the screenshot chord resolved')
            if event['key'] == 'ALT' and event['down']:
                need(state.get('altDeferred') is True, 'the actual staggered Alt-down was not retained')
        if not positive:
            need(exact({key: seen.get(key) for key in ('requests', 'captures')}, row['countsBefore']) and seen.get('editor') is False,
                 'ordinary Alt or unregistered shortcut created a screenshot')
    keys.verify_sequence(row.get('input'), req, phase)


def menu_pixels(images, region):
    # Recompute the stable original OS menu mask independently of JavaScript.
    closed, first, second, actual = [images[key] for key in ('closed', 'referenceFirst', 'referenceSecond', 'screen')]
    need(all((image['width'], image['height']) == (closed['width'], closed['height']) for image in (first, second, actual)), 'actual source bitmap dimensions differ')
    need(source.rectangle(region) and region['x'] >= 0 and region['y'] >= 0 and region['x']+region['width'] <= closed['width']
         and region['y']+region['height'] <= closed['height'], 'bounded original menu pixel region required')
    mask, stable, missing = bytearray(closed['width']*closed['height']), 0, 0
    for y in range(region['y'], region['y']+region['height']):
        for x in range(region['x'], region['x']+region['width']):
            pixel, at = y*closed['width']+x, (y*closed['width']+x)*4
            a, b, c, d = [image['data'][at:at+4] for image in (closed, first, second, actual)]
            if b[3] != 255 or c[3] != 255 or b != c or not any(abs(b[k]-a[k]) > 8 for k in range(3)):
                continue
            mask[pixel] = 1
            stable += 1
            missing += any(abs(d[k]-c[k]) > 2 for k in range(4))
    return {'algorithm': 'stable-menu-difference/v1', 'region': region, 'differenceTolerance': 8, 'frameTolerance': 2,
            'maskSha256': base.digest(mask), 'stable': stable, 'missing': missing, 'matched': stable >= 500 and missing == 0}


def counts(row):
    for name in ('countsBefore', 'countsAfter'):
        need(type(row.get(name)) is dict and set(row[name]) == {'requests', 'captures'} and all(integer(n) for n in row[name].values()), 'exact request/frame counters required')
    need(exact(row.get('roomBefore'), row.get('roomAfter')) and row.get('roomBefore', {}).get('ids')
         and exact(row.get('liveBefore'), row.get('liveAfter')) and row.get('liveBefore'), 'the source room/live WebContents changed')


def verify_completion(row, owner):
    initial, acquisition, completion = row['menuState'], row.get('acquisition', {}), row.get('completedNative', {})
    need(str(initial.get('windowNumber')) == owner['hwnd'], 'completed system-menu lifetime belongs to another HWND')
    before, after = acquisition.get('before', {}), acquisition.get('after', {})
    system_state(before, initial, owner['pid'])
    system_state(after, initial, owner['pid'])
    keys.native_state(completion, request(initial, owner['pid'], 'alt-space'))
    need(all(integer(before.get(key), 1) for key in ('pendingSerial', 'pendingMenuEpoch', 'delivered', 'lastTrigger'))
         and all(integer(after.get(key), 1) for key in ('pendingSerial', 'pendingMenuEpoch', 'delivered', 'lastTrigger'))
         and integer(completion.get('completed'), 1)
         and before.get('pending') is True and before['pendingMenuEpoch'] == initial['menuEpoch']
         and after.get('pending') is True
         and all(exact(after.get(key), before.get(key)) for key in ('pendingSerial', 'pendingMenuEpoch', 'delivered', 'lastTrigger', 'lastSystemMenu', 'lastInputBoundary'))
         and before.get('lastSystemMenu') is True and before.get('lastInputBoundary') in ('User32-WH_GETMESSAGE', 'User32-WH_MSGFILTER')
         and before['delivered'] == after['delivered'] == before['pendingSerial']
         and before['lastTrigger'] == (1 if row['trigger'] == 'button' else 2)
         and completion['completed'] == before['pendingSerial'] and completion.get('lastCaptured') is True and completion.get('pending') is False,
         'native request did not reach Node while its own system menu was open')
    need(row['trigger'] != 'button' or before['lastInputBoundary'] == 'User32-WH_MSGFILTER', 'actual system-menu footer input must pass the menu dispatch boundary')
    need(completion.get('systemMenuLive') is False and completion.get('menuCount') == 0 and completion.get('lastNativeCancelRequested') is True
         and integer(completion.get('nativeMenuExitCount')) and completion['nativeMenuExitCount'] == initial['nativeMenuExitCount']+1
         and integer(completion.get('nativeMenuCancelCount')) and completion['nativeMenuCancelCount'] == initial['nativeMenuCancelCount']+1,
         'own WM_CANCELMODE/WM_EXITMENULOOP completion is missing')
    times = [row['menu'].get('shownAt'), row.get('startedAt'), before.get('deliveredAt'), acquisition.get('startedAt'), acquisition.get('completedAt'), row['menu'].get('closedAt'), row.get('completedAt')]
    need(all(finite(value) for value in times) and times == sorted(times), 'system menu dismissed before the actual original bitmap')


def verify_button(row, scope, reference):
    value = row.get('buttonInput')
    need(type(value) is dict and exact(value.get('schema'), 1) and value.get('source') == 'User32 SendInput'
         and value.get('trigger') == 'button' and value.get('physicalUserDeviceVerified') is False
         and value.get('passed') is True and value.get('released') is True and value.get('cleanup') == []
         and 'failure' not in value, 'complete owned footer input required')
    obs = value.get('observations')
    need(type(obs) is dict and set(obs) == {'before'} and type(obs['before']) is dict,
         'a fresh system-menu observation before SendInput is required')
    before = obs['before']
    need(exact(value.get('request'), reference['request']) and exact(before.get('request'), reference['request'])
         and exact(value.get('cursorBefore'), reference['request']['point'])
         and exact(verify_observer(before, scope, row['menuState']['threadId']), reference['state']),
         'the initial cursor or menu differs from the original owned display')
    events = value.get('phases')
    need(type(events) is list and len(events) == 2 and all(type(event) is dict for event in events),
         'the actual paired press and release are required')
    times = [row['startedAt'], value.get('startedAt'), before['startedAt'], before['observedAt']]
    for event, name, down in zip(events, ('buttonDown', 'buttonUp'), (True, False)):
        need(event.get('name') == name and event.get('key') == 'LBUTTON' and event.get('down') is down
             and exact(event.get('sent'), 1), 'missing or duplicated User32 button phase')
        times.extend([event.get('startedAt'), event.get('at')])
    times.extend([value.get('completedAt'), row['completedAt']])
    need(all(integer(t, 1) for t in times) and times == sorted(times) and value['completedAt']-value['startedAt'] <= 10000,
         'the footer input must be posted within this owned capture')
    if row['trigger'] == 'button':
        need(events[0]['startedAt'] <= row['acquisition']['before']['deliveredAt'], 'delivery predates this press')
    else:
        need(value['completedAt'] <= row['ownerAfter']['startedAt'], 'refusal observation predates the button release')


def verify_refusal_escape(row, owner):
    """Only the original live menu can receive another acknowledged Escape."""
    initial, refused = row['menuState'], row['after']
    sequences = row.get('escapeSequences')
    need(type(sequences) is list and 1 <= len(sequences) <= 2,
         'one or two complete native system-menu Escapes required')
    req = request(initial, owner['pid'], 'system-menu-escape')
    need(req['hwnd'] == owner['hwnd'], 'Escape owner differs from refused menu')
    need(integer(refused.get('serial'), 1) and exact(refused.get('delivered'), refused['serial'])
         and exact(refused.get('completed'), refused['serial']) and refused.get('pending') is False
         and refused.get('lastCaptured') is False and refused.get('lastNativeCancelRequested') is False
         and refused.get('escapeDown') is False and integer(refused.get('menuEndedAt'))
         and refused['menuEndedAt'] <= initial['menuBeganAt'], 'refusal did not finish before Escape')
    for name in ('nativeAltCancelCount', 'deliveryFailureCount'):
        need(exact(refused.get(name), initial[name]), 'unexpected cancellation or delivery failure before Escape')
    closed_at = row['menu'].get('closedAt')
    need(integer(closed_at, 1) and integer(row.get('refusalObservedAt'), 1)
         and integer(row.get('completedAt'), 1), 'native refusal/exit timestamps required')
    previous = row['refusalObservedAt']
    for attempt, sequence in enumerate(sequences):
        final = attempt == len(sequences)-1
        closed = False
        def phase(record, state, held, index):
            nonlocal closed
            seen = record['observed']
            need(set(seen) == {'native', 'menuClosedAt', 'requests', 'captures', 'editor'}
                 and seen['editor'] is False and exact({k: seen[k] for k in ('requests', 'captures')}, row['countsAfter']),
                 'Escape acquired a frame or changed the refused request')
            need(state['owned'] is True and state.get('escapeDown') is ('ESC' in held)
                 and state.get('spaceDown') is False and state.get('shortcutEnabled') is True,
                 'Escape did not reach the original owned UI thread')
            for key in ('menuBeganAt', 'nativeMenuEnterCount', 'nativeMenuCancelCount', 'nativeAltCancelCount',
                        'deliveryFailureCount', 'serial', 'delivered', 'completed', 'pending', 'lastCaptured',
                        'lastNativeCancelRequested'):
                need(exact(state.get(key), refused[key]), 'Escape changed the original refusal state: ' + key)
            if seen['menuClosedAt'] is None:
                need(not closed and not (final and index == 1) and exact(state.get('menuEndedAt'), refused['menuEndedAt']),
                     'Escape sequence ended without a real native exit or reopened a menu')
                system_state(state, initial, owner['pid'])
                return
            need(final and exact(seen['menuClosedAt'], closed_at) and exact(state.get('menuEndedAt'), closed_at)
                 and state.get('systemMenu') is False and state.get('systemMenuLive') is False
                 and state['menuCount'] == 0 and state['menuEpoch'] == initial['menuEpoch'] + 1
                 and exact(state.get('nativeMenuExitCount'), initial['nativeMenuExitCount'] + 1),
                 'Escape must exit exactly the original system menu once')
            # Python rounds its SendInput times. Native menuEndedAt is floored.
            need(sequence['phases'][0]['native']['postedAt'] <= closed_at + 1 and closed_at <= record['checkedAt']
                 and (not index or closed or sequence['phases'][0]['checkedAt'] <= closed_at),
                 'native menu exit is not correlated with this Escape')
            closed = True
        keys.verify_sequence(sequence, req, phase)
        need(previous <= sequence['ready']['observation']['at'] and sequence['done']['at'] <= row['completedAt'] + 1
             and sequence['phases'][-1]['checkedAt'] <= row['completedAt'],
             'Escape input overlaps another sequence or escaped the refusal interval')
        previous = sequence['done']['at']


def verify_system(directory, owner):
    directory, name = Path(directory), 'windows-system-menu-capture65.json'
    proof = common.read(directory/name)
    need(proof.get('schema') == 'mouse65-windows-system-menu-capture/v1' and proof.get('passed') is True
         and proof.get('actualInstalled') is True and proof.get('fixtureOnly') is True and proof.get('physicalUserDeviceVerified') is False
         and proof.get('platform') == 'win32' and proof.get('arch') == 'x64' and proof.get('version') == '6.0.65'
         and all(exact(proof.get(key), owner.get(key)) for key in ('pid', 'source', 'execution', 'package', 'installed'))
         and integer(proof.get('pid'), 1) and handle(proof.get('hwnd')) and proof['hwnd'] != '0', 'actual installed system-menu owner binding differs')
    need(integer(proof.get('startedAt'), 1) and integer(proof.get('completedAt'), 1)
         and owner['startedAt'] <= proof['startedAt'] <= proof['completedAt'] <= owner['completedAt']
         and exact(owner.get('checks', {}).get('systemMenu'), proof),
         'complete SystemMenu receipt must belong to the live owner helper sequence')
    scope = {'pid': proof['pid'], 'hwnd': proof['hwnd']}
    need(type(proof.get('rows')) is list and [row.get('trigger') for row in proof['rows']] == POSITIVES
         and type(proof.get('negative')) is list and [row.get('trigger') for row in proof['negative']] == NEGATIVES, 'complete system-menu capture/Alt matrix required')
    for positive, rows in ((True, proof['rows']), (False, proof['negative'])):
        for row in rows:
            need(row.get('scene') == 'system-native', 'actual system-menu scene required')
            counts(row)
            verify_opening(row, scope)
            need(exact(row['countsAfter'], {key: value+int(positive) for key, value in row['countsBefore'].items()}), 'system-menu request/frame counters differ')
            initial = row['menuState']
            if not positive:
                verify_input(row, scope, False)
                after = row.get('after', {})
                keys.native_state(after, request(initial, proof['pid'], 'alt-space'))
                need(after.get('menuCount') == 0 and after.get('systemMenuLive') is False and after.get('altDeferred') is False
                     and integer(after.get('nativeAltCancelCount')) and after['nativeAltCancelCount']-initial['nativeAltCancelCount'] == (0 if row['trigger'].startswith('disabled-') else 1)
                     and exact(after.get('nativeMenuCancelCount'), initial['nativeMenuCancelCount'])
                     and integer(after.get('nativeMenuExitCount')) and after['nativeMenuExitCount'] == initial['nativeMenuExitCount']+1,
                     'ordinary Alt was lost, replayed into another menu or mistaken for capture')
                continue
            acquisition, completion = row.get('acquisition', {}), row.get('completedNative', {})
            for record in (row.get('references', {}).get('first', {}), row.get('references', {}).get('second', {}), acquisition):
                system_state(record.get('before', {}), initial, proof['pid'])
                system_state(record.get('after', {}), initial, proof['pid'])
                first = verify_observer(record.get('ownerBefore'), scope, initial['threadId'])
                second = verify_observer(record.get('ownerAfter'), scope, initial['threadId'])
                need(exact(first, second), 'own system HMENU or popup changed through the actual frame')
                times = [record['ownerBefore']['observedAt'], record.get('startedAt'), record.get('completedAt'), record['ownerAfter']['startedAt'], record.get('observedAt')]
                need(all(finite(value) for value in times) and times == sorted(times) and record.get('backend') == 'desktopCapturer', 'original OS frame is not bounded by native menu observations')
            verify_completion(row, scope)
            if row['trigger'] == 'button':
                need(exact(row.get('input'), {'source': 'User32', 'pid': proof['pid'], 'trigger': 'button', 'posted': True}), 'actual footer User32 press required')
                verify_button(row, scope, row['references']['second']['ownerAfter'])
            else:
                verify_input(row, scope, True)
            images, prefix = {}, 'capture65-windows-system-menu-'+row['trigger']
            for key, suffix in [('closed', 'closed'), ('referenceFirst', 'menu-first'), ('referenceSecond', 'menu-second'), ('screen', 'screen'), ('frozen', 'frozen')]:
                metadata = row.get(key, {})
                need(all(integer(metadata.get(field), 1) for field in ('size', 'width', 'height')), 'exact original PNG dimensions required')
                origin = 'production capture editor original bitmap' if key == 'frozen' else 'first production globalCapture.acquire(display) frame' if key == 'screen' else 'original OS reference; production globalCapture.acquire'
                images[key] = base.png(directory, metadata, prefix+'-'+suffix+'.png', origin)
                need(base.bgra_hash(images[key]) == metadata.get('pixelsSha256'), 'decoded original BGRA pixel hash differs')
            need(images['screen']['data'] == images['frozen']['data'], 'editor bitmap differs from the first original OS frame')
            physical = acquisition.get('display', {}).get('physicalBounds')
            need(source.rectangle(physical) and (images['screen']['width'], images['screen']['height']) == (physical['width'], physical['height'])
                 and exact(physical, acquisition['ownerAfter']['request']['displayBounds']), 'unscaled original physical display pixels required')
            box = row['references']['second']['ownerAfter']['state']['menu']['bounds']
            result = menu_pixels(images, {'x': box['x']-physical['x'], 'y': box['y']-physical['y'], 'width': box['width'], 'height': box['height']})
            need(exact(result, row.get('pixels')) and result['matched'], 'original system-menu pixels changed or disappeared')
            need(exact(row.get('cancel'), {'source': 'User32', 'pid': proof['pid'], 'key': 'ESC', 'posted': True}), 'actual editor Escape required')
    failure = proof.get('failureCase', {})
    need(failure.get('scene') == 'system-native' and failure.get('trigger') == 'acquisition-refusal', 'native acquisition refusal case required')
    counts(failure)
    verify_opening(failure, scope)
    initial = failure['menuState']
    system_state(failure.get('before', {}), initial, proof['pid'])
    system_state(failure.get('after', {}), initial, proof['pid'])
    need(exact(verify_observer(failure.get('ownerBefore'), scope, initial['threadId']), verify_observer(failure.get('ownerAfter'), scope, initial['threadId'])), 'source menu changed on acquisition refusal')
    verify_button(failure, scope, failure['ownerBefore'])
    need(failure.get('error') == 'Mouse65 isolated system-menu acquisition refusal' and failure['after'].get('pending') is False and failure['after'].get('lastCaptured') is False
         and exact(failure['countsAfter'], {'requests': failure['countsBefore']['requests']+1, 'captures': failure['countsBefore']['captures']})
         and exact(failure.get('input'), {'source': 'User32', 'pid': proof['pid'], 'trigger': 'button', 'posted': True})
         and exact(failure.get('cancel'), {'source': 'User32', 'pid': proof['pid'], 'key': 'ESC', 'posted': True}), 'failed acquisition did not preserve the own menu and release its request')
    times = [failure['ownerAfter']['observedAt'], failure.get('refusalObservedAt'), failure['menu'].get('closedAt'), failure.get('completedAt')]
    need(all(finite(value) for value in times) and times == sorted(times), 'failed acquisition source was not preserved until explicit user Escape')
    verify_refusal_escape(failure, scope)
    return {'schema': proof['schema'], 'passed': True, 'caseCount': 8, 'proofSha256': base.digest((directory/name).read_bytes()),
            'startedAt': proof['startedAt'], 'completedAt': proof['completedAt']}
