#!/usr/bin/env python3
"""Read owned User32 menu input and the unchanged first original OS bitmap."""
from pathlib import Path
import importlib.util
import json
import re


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_').replace('.', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


base = load('mouse665-windows-capture-preservation-evidence.py')
need = base.need


def integer(value, minimum=0):
    return type(value) is int and minimum <= value < 2**53


def handle(value):
    return type(value) is str and re.fullmatch(r'[1-9][0-9]*', value) is not None and int(value) < 2**64


def same(left, right):
    return json.dumps(left, sort_keys=True, allow_nan=False) == json.dumps(right, sort_keys=True, allow_nan=False)


def priority_state(value, pid, hwnd, *, tracking):
    """Validate the shipped own-UI-thread hook's actual typed state."""
    need(type(value) is dict and value.get('source') == 'User32-WH_GETMESSAGE'
         and value.get('installed') is True and type(value.get('owned')) is bool
         and (not tracking or value['owned'] is True)
         and integer(value.get('pid'), 1) and value['pid'] == pid
         and integer(value.get('threadId'), 1) and value.get('currentThreadId') == value['threadId']
         and integer(value.get('currentThreadId'), 1)
         and integer(value.get('windowNumber'), 1) and str(value['windowNumber']) == hwnd,
         'capture priority must belong to the same installed Mouse UI thread and HWND')
    counters = ('menuCount', 'captureWindow', 'serial', 'pendingSerial', 'delivered', 'completed',
                'menuEpoch', 'lastTrigger', 'altDeferredCount', 'altReplayedCount')
    need(all(integer(value.get(key)) for key in counters)
         and all(base.numeric(value.get(key)) and value[key] >= 0
                 for key in ('queuedAt', 'deliveredAt', 'completedAt', 'menuBeganAt', 'menuEndedAt')),
         'native capture priority counters or timestamps are not actual numbers')
    need(all(type(value.get(key)) is bool for key in ('pending', 'shortcutEnabled', 'screenAlreadyAllowed',
             'buttonRegion', 'completionAccepted', 'altDeferred', 'altConsumed', 'lastCaptured'))
         and value['screenAlreadyAllowed'] is True and value['buttonRegion'] is True
         and value['shortcutEnabled'] is True,
         'installed native capture configuration or boolean state differs')
    need((value['menuCount'] == 1 and value['captureWindow'] > 0 and value['menuEpoch'] > 0
          and value['menuBeganAt'] > 0) if tracking else value['menuCount'] == 0,
         'the real source menu must track until its first original OS image and close afterward')
    return value


def physical_rectangle(value):
    need(type(value) is dict and set(value) == {'x', 'y', 'width', 'height'}
         and all(type(number) is int for number in value.values())
         and min(value['width'], value['height']) > 0
         and value['width'] * value['height'] <= 16777216,
         'bounded original physical window/display rectangle required')
    return value


def contained(inner, outer):
    return (inner['x'] >= outer['x'] and inner['y'] >= outer['y']
            and inner['x'] + inner['width'] <= outer['x'] + outer['width']
            and inner['y'] + inner['height'] <= outer['y'] + outer['height'])


def observation(value, request, state):
    """Read the separate Windows native-menu owner/Z-order observation."""
    need(type(value) is dict and type(value.get('schema')) is int and value['schema'] == 1
         and value.get('source') == 'User32 owned native-menu geometry and bounded Z-order'
         and same(value.get('request'), request) and value.get('dpiAwareness') == 'PER_MONITOR_AWARE_V2'
         and type(value.get('ownershipChecks')) is int and value['ownershipChecks'] == 2,
         'actual User32 menu observation source and request differ')
    need(type(request) is dict and set(request) == {'schema', 'pid', 'hwnd', 'threadId', 'captureHwnd',
                                                  'clientBounds', 'displayBounds', 'point'}
         and type(request['schema']) is int and request['schema'] == 1
         and integer(request['pid'], 1) and request['pid'] == state['pid']
         and integer(request['threadId'], 1) and request['threadId'] == state['threadId']
         and handle(request['hwnd']) and request['hwnd'] == str(state['windowNumber'])
         and handle(request['captureHwnd']) and request['captureHwnd'] == str(state['captureWindow']),
         'independent menu observation must address the exact hook PID/thread/main/capture HWND')
    client, display = physical_rectangle(request['clientBounds']), physical_rectangle(request['displayBounds'])
    point = request['point']
    need(type(point) is dict and set(point) == {'x', 'y'} and all(type(number) is int for number in point.values())
         and client['x'] <= point['x'] < client['x'] + client['width']
         and client['y'] <= point['y'] < client['y'] + client['height'] and contained(client, display),
         'input point/client must belong to the original physical display')
    actual, pid, thread, hwnd = value.get('state'), request['pid'], request['threadId'], request['hwnd']
    need(type(actual) is dict and actual.get('hwnd') == hwnd and integer(actual.get('pid'), 1)
         and actual['pid'] == pid and integer(actual.get('threadId'), 1) and actual['threadId'] == thread
         and same(actual.get('clientBounds'), client) and same(actual.get('point'), point),
         'observed native menu owner, thread, client or input point changed')
    menu = actual.get('menu')
    need(type(menu) is dict and handle(menu.get('hwnd')) and menu['hwnd'] != hwnd
         and integer(menu.get('pid'), 1) and menu['pid'] == pid
         and integer(menu.get('threadId'), 1) and menu['threadId'] == thread,
         'an actual separate popup belonging to the same UI thread is required')
    for window in (actual, menu):
        need(window.get('visible') is True and window.get('enabled') is True
             and window.get('minimized') is False and window.get('cloaked') is False
             and type(window.get('cloakedHresult')) is int and window['cloakedHresult'] == 0,
             'source owner and popup must remain visible, enabled and uncloaked')
    popup = physical_rectangle(menu.get('bounds'))
    need(contained(popup, display) and not (popup['x'] <= point['x'] < popup['x'] + popup['width']
             and popup['y'] <= point['y'] < popup['y'] + popup['height'])
         and actual.get('foreground') in (hwnd, menu['hwnd']),
         'whole native menu must be visible without covering its input target')
    chain = menu.get('ownerChain')
    need(type(chain) is list and 2 <= len(chain) <= 17 and all(handle(item) for item in chain)
         and len(set(chain)) == len(chain) and chain[0] == menu['hwnd'] and chain[-1] == hwnd,
         'bounded actual popup GW_OWNER chain required')
    capture, hit = menu.get('capture'), actual.get('pointWindow')
    need(type(capture) is dict and capture.get('hwnd') == request['captureHwnd']
         and integer(capture.get('pid'), 1) and capture['pid'] == pid
         and integer(capture.get('threadId'), 1) and capture['threadId'] == thread,
         'actual popup capture belongs to another process/thread')
    need(type(hit) is dict and handle(hit.get('hwnd')) and hit['hwnd'] == actual.get('pointHwnd')
         and integer(hit.get('pid'), 1) and hit['pid'] == pid
         and integer(hit.get('threadId'), 1) and hit['threadId'] == thread and hit.get('rootHwnd') == hwnd,
         'actual WindowFromPoint footer hit does not belong to its source HWND')
    z = value.get('zOrder')
    need(type(z) is dict and set(z) == {'limit', 'above', 'visibleAbove', 'cloakedAbove', 'ownedMenuOverlap',
             'foreignOverlap', 'menuSeen', 'reachedOwner'}
         and type(z['limit']) is int and z['limit'] == 512
         and integer(z['above'], 1) and z['above'] <= 512
         and integer(z['visibleAbove'], 1) and integer(z['cloakedAbove'])
         and z['visibleAbove'] + z['cloakedAbove'] <= z['above']
         and type(z['ownedMenuOverlap']) is int and z['ownedMenuOverlap'] == 1
         and type(z['foreignOverlap']) is int and z['foreignOverlap'] == 0
         and z['menuSeen'] is True and z['reachedOwner'] is True,
         'only the exact own native popup may overlap the client or its menu')
    need(all(base.numeric(value.get(key)) for key in ('startedAt', 'observedAt', 'elapsedMs'))
         and value['startedAt'] <= value['observedAt'] and 0 <= value['elapsedMs'] <= 1000,
         'native observation must retain its original bounded interval')
    return actual


def menu_pixels(closed, first, second, actual, region):
    """Retain the original stable-menu mask and its fixed 8/2 byte limits."""
    need(all((image['width'], image['height']) == (closed['width'], closed['height'])
             for image in (first, second, actual)), 'native menu display dimensions differ')
    need(type(region) is dict and set(region) == {'x', 'y', 'width', 'height'}
         and all(integer(region.get(key)) for key in region)
         and region['width'] > 0 and region['height'] > 0
         and region['x'] + region['width'] <= closed['width']
         and region['y'] + region['height'] <= closed['height'],
         'bounded native menu witness region required')
    mask = bytearray(closed['width'] * closed['height'])
    stable = missing = 0
    for y in range(region['y'], region['y'] + region['height']):
        for x in range(region['x'], region['x'] + region['width']):
            pixel = y * closed['width'] + x
            index = pixel * 4
            before, a, b, captured = [image['data'][index:index + 4] for image in (closed, first, second, actual)]
            if a[3] != 255 or b[3] != 255 or a != b or not any(abs(a[k] - before[k]) > 8 for k in range(3)):
                continue
            mask[pixel] = 1
            stable += 1
            missing += any(abs(captured[k] - b[k]) > 2 for k in range(4))
    return {'algorithm': 'stable-menu-difference/v1', 'region': region, 'differenceTolerance': 8,
            'frameTolerance': 2, 'maskSha256': base.digest(mask), 'stable': stable,
            'missing': missing, 'matched': stable >= 500 and missing == 0}


def target(value, content, physical):
    need(type(value) is dict and base.rectangle(value.get('rect')) and same(value.get('content'), content)
         and base.numeric(value.get('zoom')) and value['zoom'] > 0,
         'actual shipped footer geometry and zoom required')
    rect, point, physical_point = value['rect'], value.get('point'), value.get('physicalPoint')
    need(type(point) is dict and set(point) == {'x', 'y'} and all(base.numeric(n) for n in point.values())
         and type(physical_point) is dict and set(physical_point) == set(point)
         and all(type(n) is int for n in physical_point.values()), 'actual DIP and physical footer points required')
    for axis, extent in (('x', 'width'), ('y', 'height')):
        expected = content[axis] + (rect[axis] + rect[extent] / 2) * value['zoom']
        need(abs(point[axis] - expected) <= .51 and content[axis] <= point[axis] < content[axis] + content[extent],
             'footer point differs from its shipped control centre')
        expected_physical = physical[axis] + (point[axis] - content[axis]) * physical[extent] / content[extent]
        need(abs(physical_point[axis] - expected_physical) <= 1
             and physical[axis] <= physical_point[axis] < physical[axis] + physical[extent],
             'footer physical point differs from its actual client mapping')
    return physical_point


def acquisition(value, proof, original):
    need(type(value) is dict and value.get('backend') == 'desktopCapturer', 'original full OS acquisition backend required')
    before, after = [priority_state(value.get(key), proof['pid'], proof['hwnd'], tracking=True) for key in ('before', 'after')]
    for state in (before, after):
        need(all(same(state[key], original[key]) for key in ('pid', 'windowNumber', 'threadId', 'currentThreadId',
                 'menuCount', 'captureWindow', 'menuEpoch', 'menuBeganAt')),
             'actual source menu was replaced or closed before the first original OS frame')
    owner_before, owner_after = value.get('ownerBefore', {}), value.get('ownerAfter', {})
    request = owner_before.get('request')
    first = observation(owner_before, request, before)
    last = observation(owner_after, request, after)
    need(same(first, last), 'native popup/owner/hit changed during original OS acquisition')
    display = value.get('display')
    need(type(display) is dict and set(display) == {'id', 'bounds', 'scaleFactor', 'physicalBounds'}
         and type(display.get('id')) is int and base.rectangle(display.get('bounds'))
         and base.numeric(display.get('scaleFactor')) and display['scaleFactor'] > 0
         and same(physical_rectangle(display.get('physicalBounds')), request['displayBounds']),
         'original OS display identity or physical dimensions differ')
    times = [value.get('startedAt'), owner_before['startedAt'], owner_before['observedAt'], value.get('completedAt'),
             owner_after['startedAt'], owner_after['observedAt'], value.get('observedAt')]
    need(all(base.numeric(t) for t in times) and times == sorted(times),
         'native popup observations must bracket the immutable original OS acquisition')
    return before, after, request, first['menu']


def native_input(directory, row, proof, request):
    event, trigger = row.get('input', {}), row['trigger']
    need(event.get('source') == 'User32' and event.get('trigger') == trigger
         and integer(event.get('pid'), 1) and event['pid'] == proof['pid']
         and event.get('pointer', {}).get('postAccess') is True
         and type(event['pointer'].get('warpResult')) is int and event['pointer']['warpResult'] == 0,
         'actual own-process Windows screenshot input required')
    for key in ('requests', 'captures'):
        count = event.get(key, {})
        need(type(count) is dict and set(count) == {'before', 'after'} and integer(count['before'])
             and integer(count['after']) and count['after'] == count['before'] + 1,
             'exactly one production request and OS acquisition required')
    name = 'capture65-native-menu-' + trigger + '-input.json'
    file = directory / name
    need(file.is_file() and not file.is_symlink() and 0 < file.stat().st_size <= 256 * 1024,
         'original native input stdout JSON is missing or oversized')
    raw = file.read_bytes()
    need(same(event.get('file'), {'name': name, 'size': len(raw), 'sha256': base.digest(raw)}),
         'original native input bytes differ from the archived identity')
    value = base.windows.strict_json(raw)
    need(same(value, event.get('native')) and type(value.get('schema')) is int and value['schema'] == 1
         and value.get('source') == 'User32 SendInput' and value.get('trigger') == trigger
         and value.get('physicalUserDeviceVerified') is False and value.get('passed') is True
         and value.get('released') is True and value.get('cleanup') == [] and 'failure' not in value
         and same(value.get('request'), request) and same(value.get('cursorBefore'), request['point']),
         'original User32 action, cursor, cleanup or released input differs')
    need(all(base.numeric(value.get(key)) for key in ('startedAt', 'completedAt'))
         and row['startedAt'] <= value['startedAt'] <= value['completedAt'] <= row['completedAt']
         and value['completedAt'] <= row['menu']['closedObservedAt']
         and value['completedAt'] - value['startedAt'] <= 8000, 'native input exceeded its original bounded child interval')
    expected = ([('buttonDown', 'LBUTTON', True), ('buttonUp', 'LBUTTON', False)] if trigger == 'button' else
                [('controlDown', 'CONTROL', True), ('altDown', 'ALT', True), ('sDown', 'S', True),
                 ('sUp', 'S', False), ('altUp', 'ALT', False), ('controlUp', 'CONTROL', False)])
    phases = value.get('phases')
    need(type(phases) is list and len(phases) == len(expected), 'complete actual User32 down/up sequence required')
    previous = value['startedAt']
    for phase, (name, key, down) in zip(phases, expected):
        need(type(phase) is dict and set(phase) == {'name', 'key', 'down', 'sent', 'startedAt', 'at'}
             and (phase['name'], phase['key']) == (name, key) and phase['down'] is down
             and type(phase['sent']) is int and phase['sent'] == 1
             and base.numeric(phase['startedAt']) and base.numeric(phase['at'])
             and previous <= phase['startedAt'] <= phase['at'] <= value['completedAt'],
             'User32 input phase identity, actual enqueue result or chronology differs')
        previous = phase['at']
    observations = value.get('observations')
    names = ['before'] if trigger == 'button' else ['before', 'controlHeld', 'modifiersHeld']
    need(type(observations) is dict and set(observations) == set(names), 'actual native menu modifier observations required')
    for key in names:
        observation(observations[key], request, row['menuState'])
        need(same(observations[key]['state'], row['acquisition']['ownerBefore']['state']),
             'native source menu changed before the real shortcut was complete')
    initial = observations['before']
    need(value['startedAt'] <= initial['startedAt'] <= initial['observedAt'] <= phases[0]['startedAt'],
         'native ownership must be observed before actual input')
    if trigger == 'button':
        need(phases[1]['startedAt'] - phases[0]['at'] >= 80, 'actual footer down/up spacing differs')
        sent = phases[0]
    else:
        for index, name in ((0, 'controlHeld'), (1, 'modifiersHeld')):
            observed = observations[name]
            need(phases[index]['at'] + 80 <= observed['startedAt'] <= observed['observedAt'] <= phases[index + 1]['startedAt'],
                 'actual menu must survive each separately posted shortcut modifier')
        need(phases[3]['startedAt'] - phases[2]['at'] >= 80, 'actual S-down/up spacing differs')
        sent = phases[2]
    before = row['acquisition']['before']
    need(sent['startedAt'] <= before['queuedAt'] <= before['deliveredAt'] <= row['acquisition']['startedAt'],
         'hook delivery must follow the actual initiating User32 input, not a stale receipt')
    return value


def verify_native(directory, notebook):
    directory = Path(directory)
    file = directory / 'native-menu-capture65.json'
    proof = base.read(file)
    need(proof.get('schema') == 'mouse65-native-menu-capture/v1' and proof.get('passed') is True
         and proof.get('actualInstalled') is True and proof.get('fixtureOnly') is True
         and proof.get('physicalUserDeviceVerified') is False and proof.get('platform') == 'win32'
         and proof.get('arch') == 'x64' and proof.get('version') == '6.0.65' and 'failure' not in proof,
         'actual installed Windows native-menu capture required')
    need(all(same(proof.get(key), notebook.get(key)) for key in ('pid', 'source', 'execution', 'package', 'installed'))
         and integer(proof.get('pid'), 1) and handle(proof.get('hwnd')),
         'native menu proof must belong to the accepted installed notebook execution')
    rows = proof.get('rows')
    need(type(rows) is list and len(rows) == 2, 'native menu footer and shortcut cases required')
    ids = ['mouse-context-layout-' + name for name in ('1', '2-x', '2-y', '3', '4', '6', '8', '9', '12', 'custom')]
    previous_end = None
    for row, trigger in zip(rows, ('button', 'shortcut')):
        need(type(row) is dict and row.get('scene') == 'layout-native' and row.get('trigger') == trigger,
             'actual installed native layout menu matrix differs')
        menu = row.get('menu', {})
        need(type(menu.get('items')) is list and [item.get('id') for item in menu['items']] == ids
             and all(type(item.get('enabled')) is bool and item.get('visible') is True for item in menu['items'])
             and menu['items'][-1]['enabled'] is False,
             'actual shipped native layout menu items required')
        state = priority_state(row.get('menuState'), proof['pid'], proof['hwnd'], tracking=True)
        need(state['pending'] is False, 'reference menu must not begin with a pending capture request')
        closed = row.get('closedCapture', {})
        old_before, old_after = [base.passive_owner(closed.get(key), proof['pid'], proof['hwnd']) for key in ('before', 'after')]
        need(all(type(value['observation']['zOrder'].get(key)) is int for value in (old_before, old_after)
                 for key in ('limit', 'overlapping')), 'menu-closed native ownership counts must be actual integers')
        need(same(old_before['contentBounds'], old_after['contentBounds'])
             and same(old_before['physicalBounds'], old_after['physicalBounds']),
             'original menu-closed source window changed during OS capture')
        previous = [closed.get('startedAt'), old_before['startedAt'], old_before['completedAt'], closed.get('completedAt'),
                    old_after['startedAt'], old_after['completedAt'], closed.get('observedAt'), menu.get('shownAt')]
        need(all(base.numeric(t) for t in previous) and previous == sorted(previous)
             and (previous_end is None or previous_end <= previous[0]), 'native menu-closed reference chronology differs')
        records = [row.get(key) for key in ('firstCapture', 'secondCapture', 'acquisition')]
        observed = [acquisition(record, proof, state) for record in records]
        before, after, request, popup = observed[-1]
        need(all(same(observed_record[2], request) and same(observed_record[3], popup) for observed_record in observed)
             and same(request['clientBounds'], old_before['physicalBounds']),
             'reference frames and original capture must retain the same exact native popup/client')
        display = records[-1]['display']
        need(all(same(record['display'], display) for record in records) and same(closed.get('display'), display),
             'menu references and immutable first OS image belong to different displays')
        need(target(row.get('target'), old_before['contentBounds'], request['clientBounds']) == request['point'],
             'native screenshot target differs from the actual observed physical point')
        target(row.get('layoutTarget'), old_before['contentBounds'], request['clientBounds'])
        times = [menu['shownAt'], records[0]['startedAt'], records[0]['observedAt'], records[1]['startedAt'],
                 records[1]['observedAt'], row.get('startedAt'), records[2]['startedAt'], records[2]['observedAt'],
                 menu.get('closedAt'), row.get('completedAt')]
        need(all(base.numeric(t) for t in times) and times == sorted(times)
             and records[1]['startedAt'] - records[0]['observedAt'] >= 60,
             'menu reference intervals or capture-before-dismissal chronology differ')
        for reference in observed[:2]:
            need(all(value['pending'] is False and value['serial'] == state['serial'] for value in reference[:2]),
                 'reference OS images cannot replace a pending production screenshot')
        serial = before['pendingSerial']
        need(integer(serial, 1) and serial == state['serial'] + 1
             and all(value['pending'] is True and value['pendingSerial'] == value['serial'] == value['delivered'] == serial
                     and value['lastTrigger'] == (1 if trigger == 'button' else 2) for value in (before, after))
             and all(same(before[key], after[key]) for key in ('queuedAt', 'deliveredAt'))
             and row['startedAt'] <= before['queuedAt'] <= before['deliveredAt'] <= records[2]['startedAt'],
             'actual native dequeue must deliver exactly the current source request during menu tracking')
        completion = priority_state(row.get('completedNative'), proof['pid'], proof['hwnd'], tracking=False)
        need(completion['pending'] is False and completion['pendingSerial'] == 0
             and completion['threadId'] == state['threadId'] and completion['menuBeganAt'] == state['menuBeganAt']
             and completion['serial'] == completion['delivered'] == completion['completed'] == serial
             and all(same(completion[key], before[key]) for key in ('queuedAt', 'deliveredAt'))
             and completion['lastTrigger'] == before['lastTrigger'] and completion['lastCaptured'] is True
             and completion['menuEpoch'] == state['menuEpoch'] + 1
             and base.numeric(menu.get('closedObservedAt'))
             and records[2]['observedAt'] <= completion['completedAt'] <= menu['closedAt']
             <= completion['menuEndedAt'] <= menu['closedObservedAt'] <= row['completedAt'],
             'real source request must complete with its original OS frame before that menu closes')
        need(all(value['altDeferredCount'] == state['altDeferredCount'] + (1 if trigger == 'shortcut' else 0)
                 and value['altReplayedCount'] == state['altReplayedCount'] for value in (before, after, completion)),
             'actual shortcut must defer exactly its original Alt without replay or menu dismissal')
        native_input(directory, row, proof, request)
        prefix = 'capture65-native-menu-' + trigger
        images = {}
        for key, suffix in [('closed', 'closed'), ('referenceFirst', 'menu-first'), ('referenceSecond', 'menu-second'),
                            ('screen', 'screen'), ('frozen', 'frozen')]:
            origin = ('production capture editor original bitmap' if key == 'frozen' else
                      'first production globalCapture.acquire(display) frame' if key == 'screen' else
                      'original OS reference; production globalCapture.acquire')
            need(type(row.get(key)) is dict and all(integer(row[key].get(field), 1) for field in ('size', 'width', 'height')),
                 'original PNG byte size and dimensions must be actual integers')
            images[key] = base.png(directory, row[key], prefix + '-' + suffix + '.png', origin)
        physical = request['displayBounds']
        need(all((image['width'], image['height']) == (physical['width'], physical['height']) for image in images.values())
             and images['screen']['data'] == images['frozen']['data'],
             'editor bitmap must be the unscaled complete immutable first original OS frame')
        region = {'x': popup['bounds']['x'] - physical['x'], 'y': popup['bounds']['y'] - physical['y'],
                  'width': popup['bounds']['width'], 'height': popup['bounds']['height']}
        match = menu_pixels(images['closed'], images['referenceFirst'], images['referenceSecond'], images['screen'], region)
        need(same(match, row.get('pixels')) and match['matched'], 'original native menu pixels were dismissed or changed before capture')
        room, pages = row.get('roomBefore'), row.get('liveBefore')
        need(type(room) is dict and type(room.get('ids')) is list and room['ids']
             and len(set(room['ids'])) == len(room['ids']) and same(room, row.get('roomAfter'))
             and type(pages) is list and pages and same(pages, row.get('liveAfter')),
             'native menu capture must preserve the original room and all live pages')
        need(all(type(page) is dict and type(page.get('id')) is str and page['id']
                 and integer(page.get('webContentsId'), 1) and type(page.get('url')) is str
                 and integer(page.get('epoch')) and type(page.get('visible')) is bool
                 and type(page.get('bounds')) is dict and set(page['bounds']) == {'x', 'y', 'width', 'height'}
                 and all(base.numeric(n) for n in page['bounds'].values())
                 and page['bounds']['width'] >= 0 and page['bounds']['height'] >= 0
                 and (not page['visible'] or min(page['bounds']['width'], page['bounds']['height']) > 0) for page in pages)
             and len({page['id'] for page in pages}) == len(pages)
             and len({page['webContentsId'] for page in pages}) == len(pages),
             'each preserved page must retain its actual unique WebContents and geometry')
        need(same(row.get('cancel'), {'source': 'User32', 'key': 'ESC', 'pid': proof['pid'], 'posted': True}),
             'actual native editor cancellation required')
        previous_end = row['completedAt']
    return {'schema': proof['schema'], 'passed': True, 'caseCount': len(rows), 'proofSha256': base.digest(file.read_bytes())}
