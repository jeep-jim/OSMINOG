#!/usr/bin/env python3
"""Independent installed65 wheel lifetime, live Nora and OS pixel reader.

Quartz posting is an automated native fixture, not a physical trackpad test.
The lock case dispatches Electron's notification; it never claims an OS lock.
Raw phases, all animation frames and full display PNGs are read independently.
"""
from __future__ import annotations
import importlib.util
import math
from pathlib import Path
import re


def load(name):
    spec = importlib.util.spec_from_file_location('mouse665_gesture_' + name.replace('-', '_').replace('.', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module


E = load('mouse665-owner-evidence.py')
F = load('mouse665-fullscreen-evidence.py')
P = load('mouse-631-acceptance.py')
need, number, read = E.need, E.number, E.read
rectangle, inside = F.rectangle, F.inside
CAPTURES = ('held', 'nora', 'nora-wheel')
LABELS = {'held': ('#desktop-gesture-status', '#desktop-gesture-peek'),
          'nora': ('#desktop-tray .desktop-list',), 'nora-wheel': ('#desktop-tray .desktop-list',)}


def interval(value, first, last, label):
    need(number(value) and first <= value <= last, label + ' lies outside its actual process interval')


def image(directory, filename, expected_hash, size=None):
    need(re.fullmatch(r'mouse665-gestures-(?:held|nora|nora-wheel)(?:-display|-shell)?\.png', filename or ''), 'owned gesture PNG name required')
    raw = E.regular(directory, filename, 16 * 1024**2).read_bytes()
    need(E.sha(raw) == expected_hash, 'gesture PNG bytes differ from their recorded SHA256')
    result = P.decode_png(raw)
    if size is not None:
        need({key: result[key] for key in ('width', 'height')} == size, 'actual gesture PNG dimensions differ')
    return result


def shell_pixels(directory, capture, native, labels):
    """Recompute every opaque pixel in each measured shell region, not probes."""
    shell, content, mapping = capture.get('shell', {}), capture['contentBounds'], capture['mapping']
    need(shell.get('filename') == capture['filename'][:-4] + '-shell.png' and shell.get('source') == 'capturePage', 'actual shell readback required')
    reference = image(directory, shell['filename'], shell.get('sha256'))
    sx, sy = reference['width'] / content['width'], reference['height'] / content['height']
    regions, background = shell.get('regions'), shell.get('background', {})
    need(isinstance(regions, list) and [item.get('label') for item in regions] == list(labels), 'exact HUD/peek/Nora regions must be observed')
    foreground = labels == LABELS['nora']
    need(background.get('theme') == 'light', 'current actual light theme required')
    if foreground:
        need(background.get('source') == 'computed opaque Nora heading' and background.get('selector') == '#desktop-tray .desk-title > strong'
             and background.get('paint') == 'foreground' and background.get('inset') == 0 and background.get('motionState') == 'open'
             and background.get('ownerState') == {'open': True, 'modal': True, 'hidden': False}
             and isinstance(background.get('text'), str) and 1 <= len(background['text']) <= 200 and background['text'] == background['text'].strip(),
             'actual current modal Nora heading required; an obscured toolbar cannot witness its theme')
        box = rectangle(background.get('bounds')); element = rectangle(background.get('elementBounds'))
        need(inside(box, element, .5), 'Nora text range exceeds its actual heading element')
        expected_points = [(box['x'] + .5, box['y'] + .5), (box['x'] + box['width'] - .5, box['y'] + .5),
                           (box['x'] + .5, box['y'] + box['height'] - .5), (box['x'] + box['width'] - .5, box['y'] + box['height'] - .5),
                           (box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)]
        need(background.get('points') == [{'x': x, 'y': y, 'owned': True} for x, y in expected_points], 'actual heading range must be hit-test owned by the open Nora dialog')
    else:
        need(background.get('source') == 'computed opaque toolbar button' and background.get('selector') == '.toolbar #new-tab'
             and 'paint' not in background, 'current opaque light toolbar witness required')
    colors = background.get('rgb')
    need(isinstance(colors, list) and len(colors) == 3 and all(type(channel) is int and 0 <= channel <= 255 for channel in colors), 'actual opaque theme RGB required')
    css = str(background.get('css', '')).strip()
    functional = re.fullmatch(r'rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?))?\s*\)', css)
    hexadecimal = re.fullmatch(r'#([a-fA-F0-9]{3}|[a-fA-F0-9]{6})', css)
    if functional:
        need([float(functional[index]) for index in (1, 2, 3)] == colors and (functional[4] is None or float(functional[4]) == 1), 'recorded theme RGB differs from actual opaque computed CSS')
    else:
        need(hexadecimal, 'opaque computed theme CSS required')
        digits = hexadecimal[1] if len(hexadecimal[1]) == 6 else ''.join(value * 2 for value in hexadecimal[1])
        need([int(digits[index:index + 2], 16) for index in (0, 2, 4)] == colors, 'recorded theme RGB differs from actual hexadecimal CSS')
    viewport = {'x': 0, 'y': 0, 'width': content['width'], 'height': content['height']}

    def scan(box, inset=0):
        box = rectangle(box); need(inside(box, viewport, .01), 'gesture shell region exceeds actual viewport')
        trim = min(inset, box['width'] / 4, box['height'] / 4)
        left, top = math.ceil((box['x'] + trim) * sx), math.ceil((box['y'] + trim) * sy)
        right, bottom = math.floor((box['x'] + box['width'] - trim) * sx), math.floor((box['y'] + box['height'] - trim) * sy)
        need(left < right and top < bottom, 'gesture region has no actual pixels')
        for y in range(top, bottom):
            for x in range(left, right):
                actual = F.point(mapping, {'x': (x + .5) / sx, 'y': (y + .5) / sy})
                yield P.pixel(reference, x, y), P.pixel(native, *actual)

    area = solid = 0
    for expected, actual in scan(background.get('bounds')):
        area += 1
        if P.close_rgba(expected, colors + [255], 2):
            solid += 1; need(P.close_rgba(actual, colors + [255], 2), 'OS display has not painted the current theme')
    minimum = max(16, math.ceil(area / (16 if foreground else 4)))
    need(solid >= minimum, 'shell readback lacks the current opaque theme')
    observed = []
    measured = regions + ([{'label': 'current Nora heading', 'bounds': background['bounds']}] if foreground else [])
    for region in measured:
        box, label = rectangle(region.get('bounds')), region['label']
        minimum_width, minimum_height = (100, 20) if label == '#desktop-gesture-status' else (4, 64) if label == '#desktop-gesture-peek' else (12, 8) if label == 'current Nora heading' else (300, 60)
        need(box['width'] >= minimum_width and box['height'] >= minimum_height, 'gesture shell proof covers a trivial rectangle')
        compared, expected_colors, actual_colors = 0, set(), set()
        for expected, actual in scan(box, 1):
            compared += 1
            need(P.close_rgba(expected, actual, 2), 'actual OS pixels differ from current HUD/peek/Nora readback')
            if len(expected_colors) < 3: expected_colors.add(tuple(expected))
            if len(actual_colors) < 3: actual_colors.add(tuple(actual))
        need(len(expected_colors) == len(actual_colors) == 3, 'gesture shell region is a blank rectangle')
        observed.append({'label': label, 'bounds': box, 'compared': compared, 'mismatched': 0, 'referenceColors': 3, 'nativeColors': 3})
    expected_match = {'accepted': True, 'reasons': [], 'tolerance': 2,
                      'theme': {'bounds': background['bounds'], 'css': background['css'], 'rgb': colors,
                                'referencePixels': solid, 'mismatched': 0, 'minimum': minimum}, 'regions': observed}
    need(shell.get('match') == expected_match, 'reported shell result differs from independently decoded pixels')
    return expected_match


def verify_capture(directory, row, facts, name):
    need(row.get('filename') == 'mouse665-gestures-' + name + '.png' and row.get('pid') == facts['pid']
         and row.get('source') == 'globalCapture.acquire(display)' and row.get('kind') == 'screen'
         and row.get('backend') in ('desktopCapturer', 'ScreenCaptureKit'), 'actual installed native gesture capture required')
    interval(row.get('startedAt'), facts['startedAt'], facts['completedAt'], 'capture start')
    interval(row.get('capturedAt'), row['startedAt'], facts['completedAt'], 'actual OS acquisition')
    native = image(directory, row['filename'], row.get('sha256'), row.get('pixelSize'))
    need(row.get('displayFilename') == row['filename'][:-4] + '-display.png', 'complete OS display PNG missing')
    full = image(directory, row['displayFilename'], row.get('displaySha256'), row.get('screenPixelSize'))
    display = rectangle(row.get('display', {}).get('bounds')); rectangle(row.get('contentBounds'))
    mapping = row.get('mapping', {})
    need(mapping.get('scaleX') == full['width'] / display['width'] and mapping.get('scaleY') == full['height'] / display['height'], 'display scale differs from actual PNG dimensions')
    E.capture_geometry({**row, 'width': native['width'], 'height': native['height']})
    crop = row['cropPixels']
    if native['channels'] == full['channels']:
        channels, width = native['channels'], native['width']
        for y in range(native['height']):
            offset = ((y + crop['y']) * full['width'] + crop['x']) * channels
            need(native['pixels'][y * width * channels:(y + 1) * width * channels] == full['pixels'][offset:offset + width * channels], 'gesture crop is not the complete unscaled OS display region')
    else:
        for y in range(native['height']):
            for x in range(native['width']):
                need(P.pixel(native, x, y) == P.pixel(full, x + crop['x'], y + crop['y']), 'gesture crop pixels differ from the OS display')
    match = shell_pixels(directory, row, native, LABELS[name])
    attempts = row.get('attempts')
    need(isinstance(attempts, list) and 1 <= len(attempts) <= 10, 'bounded native acquisition attempts required')
    previous = -1
    for index, attempt in enumerate(attempts):
        need(attempt.get('sequence') == index + 1 and number(attempt.get('elapsedMs')) and previous <= attempt['elapsedMs'] <= 12000
             and type(attempt.get('accepted')) is bool and attempt['accepted'] == (index == len(attempts) - 1), 'native acquisition exceeded its original deadline or continued after acceptance')
        previous = attempt['elapsedMs']
    need(attempts[-1].get('match') == match, 'selected OS frame differs from its final readback')
    parking = row.get('parking', {})
    need(parking.get('result', {}).get('postAccess') is True and parking['result'].get('warpResult') == 0
         and all(number(parking.get('point', {}).get(key)) and number(parking.get('actual', {}).get(key))
                 and abs(parking['point'][key] - parking['actual'][key]) <= 1 for key in ('x', 'y')), 'actual native pointer did not reach the neutral capture location')
    return row


def momentum_handoff(end, began):
    need(type(end) is dict and type(began) is dict and end.get('phase') == 'ended' and end.get('momentum') == 'none'
         and began.get('phase') == 'none' and began.get('momentum') == 'began'
         and end.get('posted') is True and began.get('posted') is True, 'actual physical end followed by momentum Began required')
    before, after = end.get('nativeAfter', {}), began.get('nativeAfter', {})
    need(exact_value(began.get('nativeBefore'), before) and before.get('attached') is after.get('attached') is True
         and before.get('phase') == 'ended' and before.get('momentum') == 'none' and before.get('held') is False
         and after.get('phase') == 'none' and after.get('momentum') == 'began' and after.get('held') is False
         and type(before.get('serial')) is int and type(after.get('serial')) is int and after['serial'] == before['serial'] + 1
         and all(exact_value(after.get(key), before.get(key)) for key in ('gesture', 'windowNumber', 'releasedAt')),
         'momentum replaced the recorded end or its native gesture, window, serial or release')
    # Integer Date.now posts may round below fractional NSDate ms by less than
    # one ms. Actual AppKit wall/event deltas remain strictly positive and <100ms.
    need(all(number(value.get(key)) for value in (before, after) for key in ('at', 'timestamp'))
         and number(began.get('at')) and -1 <= began['at'] - before['at'] < 100
         and 0 < after['at'] - before['at'] < 100 and 0 < after['timestamp'] - before['timestamp'] < .1,
         'momentum Began missed Chromium\'s actual 100ms native handoff')


def inputs(facts):
    values = facts.get('nativeInputs'); pages = {page['id']: page for page in facts['initialPages']}
    need(isinstance(values, list) and 15 <= len(values) <= 128, 'complete actual gesture native input ledger required')
    previous, window = facts['startedAt'], None
    for index, row in enumerate(values):
        need(row.get('source') == 'CGEvent' and row.get('pid') == facts['pid'] and row.get('posted') is True
             and type(row.get('webContentsId')) is int and row['webContentsId'] > 0, 'gesture input belongs to another installed process')
        interval(row.get('at'), previous, facts['completedAt'], 'posted native input')
        interval(row.get('observedAt'), row['at'], facts['completedAt'], 'observed native input'); previous = row['observedAt']
        content, offset, local = rectangle(row.get('contentBounds')), row.get('viewOffset', {}), row.get('clientPoint', {})
        need(number(row.get('zoom')) and 0 < row['zoom'] <= 5, 'actual native input zoom required')
        for axis, extent in (('x', 'width'), ('y', 'height')):
            need(number(local.get(axis)) and local[axis] >= 0 and number(offset.get(axis)) and type(row.get('point', {}).get(axis)) is int
                 and 0 <= offset[axis] + local[axis] * row['zoom'] < content[extent]
                 and row['point'][axis] == math.floor(content[axis] + offset[axis] + local[axis] * row['zoom'] + .5), 'gesture input does not map to the actual owned native view')
        if row.get('tabId') is not None:
            need(row['tabId'] in pages and row['webContentsId'] == pages[row['tabId']]['webContentsId'] and row.get('selector') == '#gesture-pad', 'page wheel target changed its live document owner')
        else:
            need(offset == {'x': 0, 'y': 0} and row.get('selector') in ('#desktops-button', '#desks-close', '#desktop-tray .desktop-list'), 'shell native input used an unrelated control')
        if row.get('action') == 'click':
            events = [event for event in row.get('events', []) if event.get('type') == 'click']
            need(len(events) == 1 and events[0].get('trusted') is True and events[0].get('matches') is True
                 and events[0].get('selector') == row.get('selector') and row['at'] <= events[0].get('at', 0) <= row['observedAt']
                 and all(number(events[0].get(axis)) and abs(events[0][axis] - local[axis]) <= 2 for axis in ('x', 'y')), 'native click did not reach its actual trusted DOM control')
        else:
            need(row.get('action') == 'scroll' and row.get('phase') in ('began', 'changed', 'ended', 'cancelled', 'none')
                 and row.get('momentum') in ('none', 'began', 'changed', 'ended') and all(number(row.get(key)) and abs(row[key]) <= 256 for key in ('deltaX', 'deltaY')), 'actual bounded Quartz phase required')
            before, after = row.get('nativeBefore', {}), row.get('nativeAfter', {})
            need(after.get('attached') is True and after.get('phase') == row['phase'] and after.get('momentum') == row['momentum']
                 and after.get('held') is (row['phase'] in ('began', 'changed'))
                 and type(before.get('serial')) is int and type(after.get('serial')) is int and after['serial'] > before['serial'] >= 0
                 and type(after.get('gesture')) is int and after['gesture'] >= 0 and type(after.get('windowNumber')) is int and after['windowNumber'] > 0
                 and number(after.get('timestamp')) and after['timestamp'] > 0, 'AppKit did not observe the actual posted phase in the active native window')
            interval(after.get('at'), row['at'] - 1, row['observedAt'] + 1, 'AppKit event')
            if row['momentum'] == 'began':
                momentum_handoff(values[index - 1] if index else None, row)
            if window is None: window = after['windowNumber']
            need(after['windowNumber'] == window, 'native wheel crossed into another NSWindow')
    return values


def grid_delivery(gesture, native_inputs):
    delivery = gesture.get('delivery', {})
    need(isinstance(delivery, dict) and not delivery.get('readError'), 'actual grid page and shell wheel delivery missing')
    page = gesture.get('before', {}).get('pages', [{}])[0]
    need(delivery.get('pageId') == page.get('id') and delivery.get('pageWebContentsId') == page.get('webContentsId')
         and type(delivery.get('shellWebContentsId')) is int and delivery['shellWebContentsId'] > 0
         and delivery['shellWebContentsId'] != page.get('webContentsId'), 'grid wheel observers changed their actual owners')
    before, selected = delivery.get('before', {}), delivery.get('selected', {})
    actions = [gesture.get('begin', {}), gesture.get('small', {})] + gesture.get('changes', [])
    need(len(actions) == 4 and all(action in native_inputs for action in actions), 'original four grid inputs missing from delivery')
    first = native_inputs.index(actions[0])
    need([native_inputs.index(action) for action in actions] == list(range(first, first + 4)), 'grid wheel delivery inserted or reordered native inputs')
    for value in (before, selected):
        need(number(value.get('startedAt')) and number(value.get('completedAt')) and value['startedAt'] <= value['completedAt'], 'grid wheel observer read interval missing')
        for owner in ('page', 'shell'):
            row = value.get(owner, {})
            interval(row.get('at'), value['startedAt'], value['completedAt'], 'actual wheel observer read')
            need(type(row.get('count')) is int and 0 <= row['count'] <= 128 and isinstance(row.get('events'), list)
                 and len(row['events']) == row['count'], 'grid wheel observer was missing, truncated or replaced')
        need(value['page'].get('identity') == page.get('identity') and value['page'].get('timeOrigin') == page.get('timeOrigin')
             and value['shell'].get('timeOrigin') == gesture['before']['ui']['timeOrigin'], 'grid wheel observer belongs to another document lifetime')
    need(before['completedAt'] <= actions[0]['at'] and before['page']['count'] == before['shell']['count'] == 0
         and selected['startedAt'] >= actions[-1]['observedAt'] and selected['completedAt'] <= gesture['selected']['ui']['at']
         and selected['page']['count'] == 4 and selected['shell']['count'] == 0, 'grid threshold input was lost, coalesced or delivered to the covering shell')
    calibration = gesture.get('calibration', {})
    need(selected['page']['events'][0] == calibration and number(calibration.get('deltaX')) and calibration['deltaX'] != 0,
         'grid delivery lost its actual calibration')
    previous = actions[0]['at']
    for action, event in zip(actions, selected['page']['events']):
        need(event.get('trusted') is True and event.get('target') == 'gesture-pad' and event.get('deltaMode') == calibration.get('deltaMode')
             and event.get('deltaY') == 0 and event.get('deltaX') == action['deltaX'] * calibration['deltaX'] / 2,
             'grid threshold delivery is not the original trusted page wheel')
        interval(event.get('at'), max(previous, action['at']), selected['page']['at'], 'trusted grid wheel event'); previous = event['at']
    owner_serial, accepted_serial = actions[0]['nativeAfter']['serial'], actions[1]['nativeAfter']['serial']
    physical = actions[0]['nativeAfter']['gesture']
    need(all(action['nativeAfter'].get('ownerSerial') == owner_serial and action['nativeAfter'].get('gesture') == physical for action in actions),
         'grid native responder changed its actual Began epoch')
    need(all(action['nativeAfter'].get('routing', {}).get('ownerSerial') == owner_serial
             and action['nativeAfter']['routing'].get('originalHit') is True
             and all(action['nativeAfter']['routing'].get(key) is True for key in ('attached', 'visible', 'inside')) for action in actions[:2]),
         'native lease did not begin on the actual visible page before shell elevation')
    need(actions[2]['nativeBefore'] == actions[1]['nativeAfter'] and actions[3]['nativeBefore'] == actions[2]['nativeAfter'],
         'grid routing rewrote or replaced an actual prior native observation')
    forwarded = []
    for index, action in enumerate(native_inputs):
        if action.get('action') != 'scroll': continue
        route = action.get('nativeAfter', {}).get('routing', {})
        need(type(route.get('forwarded')) is bool, 'actual native wheel routing observation missing')
        if route['forwarded']:
            forwarded.append(index)
            need(action.get('phase') == 'changed' and action.get('momentum') == 'none'
                 and route.get('ownerSerial') == owner_serial and route.get('acceptedSerial') == accepted_serial
                 and route.get('originalHit') is False and all(route.get(key) is True for key in ('passive', 'passiveHit', 'attached', 'visible', 'inside')),
                 'native delivery escaped the accepted page or passive Changed-only lease')
    need(forwarded == [first + 2, first + 3], 'passive wheel route omitted threshold inputs or changed unrelated input delivery')


def pages(before, after):
    need(isinstance(before, list) and isinstance(after, list) and len(before) == len(after) == 8
         and len({item.get('id') for item in before}) == len({item.get('webContentsId') for item in before}) == 8
         and [item.get('index') for item in before] == list(range(1, 9)), 'eight distinct actual documents in two rooms required')
    for old, new in zip(before, after):
        P.verify_identity(old, new)
        need(isinstance(old.get('viewport'), dict) and all(number(old['viewport'].get(key)) and old['viewport'][key] > 0 for key in ('width', 'height'))
             and new.get('viewport') == old['viewport'], 'live document viewport changed during an overlay or gesture')


def paired_clock(clock, facts, owner=None, *, local=None):
    # Date.now() and performance.timeOrigin + now() are distinct clocks. Bind
    # each actual bounded reading to its document and causal sequence. Their
    # offset can drift over the long native fixture, so the initial document
    # anchor is an identity/order witness, not a permanent clock conversion.
    if owner is None: owner = facts.get('singleViewReturns', {}).get('controlOwner', {})
    need(type(owner.get('webContentsId')) is int and owner['webContentsId'] > 0 and number(owner.get('timeOrigin')),
         'renderer clock requires its exact shell document owner')
    anchor = owner.get('clock')
    for value in (anchor, clock):
        need(isinstance(value, dict) and type(value.get('wallAt')) is int
             and all(number(value.get(key)) for key in ('performanceBefore', 'performanceAfter', 'timeOrigin'))
             and value['timeOrigin'] > 0 and value['timeOrigin'] == owner.get('timeOrigin')
             and 0 <= value['performanceBefore'] <= value['performanceAfter']
             and value['performanceAfter'] - value['performanceBefore'] <= 5,
             'renderer clock lacks its bounded actual same-document readings')
        interval(value['wallAt'], facts['startedAt'], facts['completedAt'], 'actual paired renderer clock')
    need(clock['performanceBefore'] >= anchor['performanceAfter'],
         'renderer clock ordering differs from its observed document anchor')
    if local is not None:
        # Nora's short measured motion keeps its original 5ms consistency
        # bound against the actual trusted native-click pair. Integer wall
        # readings may occur anywhere inside their measured monotonic bracket.
        paired_clock(local, facts, owner)
        def offsets(value):
            return value['wallAt'] - value['performanceAfter'], value['wallAt'] + 1 - value['performanceBefore']
        first, last = offsets(local), offsets(clock)
        need(max(first[0], last[0]) - min(first[1], last[1]) <= 5,
             'local renderer clock differs from its observed motion click')
    return clock


def ui_clock(ui, facts, owner=None):
    clock = paired_clock(ui.get('clock'), facts, owner)
    need(type(ui.get('at')) is int and ui['at'] == clock['wallAt'] and number(ui.get('performanceNow')) and ui['performanceNow'] == clock['performanceAfter']
         and number(ui.get('timeOrigin')) and ui['timeOrigin'] == clock['timeOrigin'], 'renderer observation differs from its actual clock readings')


def ordered_clocks(values, facts, owner=None):
    # This is the producer's explicit operation order, never a sort of the
    # reported timestamps. Existing native/host windows still bind wall time.
    previous = None
    for value in values:
        need(isinstance(value, dict), 'renderer monotonic observation is missing')
        clock = paired_clock(value.get('clock'), facts, owner)
        need(previous is None or previous['performanceAfter'] <= clock['performanceBefore'],
             'renderer monotonic observation sequence was reordered')
        previous = clock


def snapshot(value, facts, room, clock_owner=None):
    need(isinstance(value, dict), 'actual gesture snapshot missing')
    pages(facts['initialPages'], value.get('pages'))
    native, ui = value.get('native', {}), value.get('ui', {}); ui_clock(ui, facts, clock_owner)
    need(ui.get('desktop') == room and ui.get('private') is False and native.get('shellVisible') is True, 'gesture snapshot lost its normal room or visible shell owner')
    rectangle(native.get('content'))
    rows = native.get('pages')
    need(isinstance(rows, list) and len(rows) == 8 and [row.get('tabId') for row in rows] == [page['id'] for page in value['pages']], 'eight actual native view records required')
    for start in (0, 4): F.native_views(rows[start:start + 4], value['pages'][start:start + 4])
    visible = [row['tabId'] for row in rows if row['visible'] and row['parentVisible'] and row['cachedVisible'] and row['attached']]
    need(visible == [page['id'] for page in value['pages'] if page['desk'] == room], 'actual visible native children differ from the four pages in the active room')
    need(isinstance(native.get('order'), list) and native['order'].count('shell') == 1 and type(native.get('shellLast')) is bool
         and native['shellLast'] == (native['order'][-1] == 'shell'), 'native shell z-order is not an actual child order observation')
    return value


def held(ui, rooms, physical=True):
    feedback, hud, peek = ui.get('feedback', {}), ui.get('hud', {}), ui.get('peek', {})
    packet = feedback.get('packet', {})
    need(ui.get('held') is True and feedback.get('held') is True and feedback.get('visible') is True
         and feedback.get('state') == hud.get('state') == packet.get('state') == 'held' and hud.get('hidden') is False
         and hud.get('opacity') == 1 and peek.get('hidden') is False and peek.get('room') == rooms[1]
         and packet.get('from') == rooms[0] and packet.get('to') == rooms[1] and packet.get('direction') == 'left'
         and packet.get('surface') == 'page' and packet.get('physical') is physical and packet.get('fadeMs') == 1000,
         'held gesture lost its real lifetime, room label or adjacent-room peek')
    need(isinstance(packet.get('id'), str) and packet['id'] and number(packet.get('progress')) and 0 <= packet['progress'] <= 1, 'actual gesture identity/progress required')
    descriptors = packet.get('rooms')
    need(isinstance(descriptors, list) and len(descriptors) == 2 and [room.get('id') for room in descriptors] == rooms
         and [room.get('name') for room in descriptors] == ['65 Работа', '65 Видео'] and all(type(room.get('number')) is int and room['number'] > 0 for room in descriptors)
         and descriptors[1]['number'] == descriptors[0]['number'] + 1, 'two actual adjacent named room descriptors required')
    need(all(room['name'] in hud.get('text', '') and str(room['number']) in hud['text'] for room in descriptors)
         and feedback.get('text') == hud['text'], 'visible label omitted the current or adjacent room name/number')
    native = packet.get('native', {})
    need(native.get('attached') is True and native.get('held') is True and type(native.get('gesture')) is int, 'physical held label lacks actual AppKit held state')
    return packet


def hidden(ui):
    need(ui.get('held') is False and ui.get('hud', {}).get('hidden') is True and ui.get('peek', {}).get('hidden') is True
         and ui.get('peek', {}).get('images') == [] and ui.get('feedback', {}).get('held') is False
         and ui['feedback'].get('packet') is None, 'hidden/private/locked feedback retained a label or cached normal pixels')


def release_timing(gesture):
    released, at700, after = gesture['released']['ui'], gesture['at700'], gesture['after']['ui']
    packet = released.get('feedback', {}).get('packet', {})
    need(released.get('held') is False and released.get('feedback', {}).get('state') == 'released'
         and released.get('hud', {}).get('hidden') is False and packet.get('native', {}).get('held') is False
         and packet.get('fadeMs') == 1000 and packet.get('state') == 'released', 'physical release did not reach the visible room label')
    ended = gesture['end']['nativeAfter']; at = packet.get('releasedAt')
    need(number(at) and abs(at - ended['at']) <= 1 and at <= released['at'], 'fade starts from actual native end, not a later synthetic timer')
    need(at700.get('hud', {}).get('hidden') is False and at700.get('feedback', {}).get('packet', {}).get('releasedAt') == at
         and 650 <= at700['at'] - at <= 850 and at700['desktop'] == gesture['released']['ui']['desktop'], 'momentum extended the label lifetime or selected another room')
    events = after.get('feedback', {}).get('events', [])
    hidden_events = [event for event in events if event.get('state') == 'hidden' and number(event.get('at')) and event['at'] >= at]
    fading = [event for event in events if event.get('state') == 'fading' and event.get('id') == packet.get('id')]
    need(hidden_events and 1000 <= hidden_events[-1]['at'] - at <= 1200
         and fading and 780 <= fading[-1].get('at', 0) - at <= 1000 and fading[-1]['at'] <= hidden_events[-1]['at'], 'actual label did not fade and disappear about one second after release')
    hidden(after)


def exact_value(left, right):
    """JSON equality without Python's bool/int or int/float aliases."""
    if type(left) is not type(right): return False
    if isinstance(left, dict): return left.keys() == right.keys() and all(exact_value(left[key], right[key]) for key in left)
    if isinstance(left, list): return len(left) == len(right) and all(exact_value(a, b) for a, b in zip(left, right))
    return left == right


def single_native(value, facts, scope):
    need(isinstance(value, dict) and type(value.get('sequence')) is int and value['sequence'] >= 0, 'single-grid native observation/order missing')
    interval(value.get('at'), facts['startedAt'], facts['completedAt'], 'single-grid native observation')
    rows = value.get('pages')
    need(type(value.get('count')) is int and isinstance(rows, list) and value['count'] == len(rows) >= 8
         and isinstance(value.get('project'), str) and value.get('activeRoom') in facts['rooms'], 'single-grid whole native map missing')
    ids, contents = [], set()
    for row in rows:
        need(isinstance(row, dict) and isinstance(row.get('id'), str) and row['id'] and row.get('key') == row['id'], 'single-grid actual native map key differs')
        need(type(row.get('webContentsId')) is int and row['webContentsId'] > 0 and row['webContentsId'] != scope['shellWebContentsId']
             and row['webContentsId'] not in contents and type(row.get('navigationEpoch')) is int and row['navigationEpoch'] >= 0,
             'single-grid native identity must be a distinct actual integer')
        ids.append(row['id']); contents.add(row['webContentsId'])
        need(row.get('desk') is None or isinstance(row.get('desk'), str) and row['desk'], 'single-grid room membership malformed')
        need(all(isinstance(row.get(key), str) for key in ('project', 'requestedURL', 'url', 'error')) and row['requestedURL'], 'single-grid native URL/project/error observation missing')
        need(all(row.get(key) is True for key in ('samePage', 'sameWebContents', 'recordSamePage')) and row.get('destroyed') is False
             and all(type(row.get(key)) is bool for key in ('loading', 'mainFrameLoading')), 'single-grid live Page/WebContents object was replaced or lost')
    need(ids == sorted(set(ids)), 'single-grid complete native map is duplicated or reordered')
    return {row['id']: row for row in rows}


def single_room(value, saved, facts, classic):
    ui_clock(value, facts)
    room, before = value.get('room', {}), saved.get('room', {})
    need(value.get('desktop') == saved.get('desktop') == room.get('desktopId') and value.get('private') is False
         and room.get('switching') is False and value.get('nora', {}).get('open') is False and value.get('overlay') is False,
         'single-grid observation left the settled normal origin room')
    for key in ('desktopId', 'tree', 'slots', 'pinnedPanes', 'tabOrder', 'active', 'focusPane', 'focusAI'):
        need(key in room and key in before and exact_value(room[key], before[key]), 'single-grid saved room changed: ' + key)
    need(room.get('classicTabId') == classic and room.get('mode') == ('classic' if classic else 'grid'), 'single-grid classic/view-mode precondition differs')
    need(value.get('held') is False and value.get('hud', {}).get('hidden') is True and value.get('peek', {}).get('hidden') is True
         and value['peek'].get('images') == [], 'same-room return exposed an adjacent-room label or cached preview')


def single_pages(before, after):
    need(isinstance(before, list) and isinstance(after, list) and len(before) == len(after) == 8, 'single-grid requires every one of the eight real documents')
    for old, new in zip(before, after):
        for row in (old, new):
            need(type(row.get('index')) is int and type(row.get('webContentsId')) is int and row['webContentsId'] > 0
                 and type(row.get('navigationEpoch')) is int and row['navigationEpoch'] >= 0, 'single-grid document integer identity changed type')
        P.verify_identity(old, new)
        need(isinstance(new.get('viewport'), dict) and all(number(new['viewport'].get(key)) and new['viewport'][key] > 0 for key in ('width', 'height')), 'single-grid actual viewport missing')


def single_views(value, page_rows, visible):
    need(isinstance(value, dict) and value.get('shellVisible') is True, 'single-grid native shell lost its owner')
    rectangle(value.get('content')); rows = value.get('pages')
    need(isinstance(rows, list) and len(rows) == 8 and [row.get('tabId') for row in rows] == [page['id'] for page in page_rows], 'single-grid native views omitted a document')
    for row, page in zip(rows, page_rows):
        need(type(row.get('webContentsId')) is int and type(row.get('index')) is int and row['webContentsId'] == page['webContentsId'] and row['index'] == page['index'], 'single-grid native view integer owner differs')
    for start in (0, 4): F.native_views(rows[start:start + 4], page_rows[start:start + 4])
    need([row['tabId'] for row in rows if row['visible'] and row['parentVisible'] and row['cachedVisible'] and row['attached']] == visible, 'single-grid actual visible native children differ')
    need(isinstance(value.get('order'), list) and value['order'].count('shell') == 1 and type(value.get('shellLast')) is bool
         and value['shellLast'] == (value['order'][-1] == 'shell'), 'single-grid shell child ordering missing')


def single_view_returns(facts, native_inputs):
    proof = facts.get('singleViewReturns', {}); scope = proof.get('scope', {})
    need(type(proof.get('schema')) is int and proof['schema'] == 1 and proof.get('complete') is True and proof.get('phaseSource') == 'AppKit-scroll-phases'
         and proof.get('nativeReleaseObserved') is True and proof.get('physicalUserDeviceVerified') is False
         and type(proof.get('holdMs')) is int and proof['holdMs'] == 2400 and type(proof.get('quietMs')) is int and proof['quietMs'] == 280,
         'mandatory actual single-view-to-same-room-grid wheel proof missing')
    need(scope.get('platform') == 'darwin' and scope.get('version') == '6.0.65' and type(scope.get('pid')) is int and scope['pid'] == facts['pid']
         and type(scope.get('shellWebContentsId')) is int and scope['shellWebContentsId'] > 0, 'single-grid actual process/shell scope differs')
    rows, requests = proof.get('cases'), facts.get('swipeRequests')
    need(isinstance(rows, list) and len(rows) == 4 and [row.get('inputDirection') for row in rows] == ['left', 'right', 'up', 'down'], 'both page-horizontal and supported control-vertical directions are mandatory')
    control = proof.get('controlOwner', {})
    need(type(control.get('webContentsId')) is int and control['webContentsId'] == scope['shellWebContentsId'] and control.get('identity') == 'shell:' + str(scope['shellWebContentsId'])
         and number(control.get('timeOrigin')) and control['timeOrigin'] > 0, 'single-grid native control observer lost its actual shell owner')
    need(isinstance(requests, list) and 4 <= len(requests) <= 512, 'actual main-process swipe request ledger missing')
    observations, consumed, previous_end, previous_request_end = [proof.get('before')], set(), facts['startedAt'], 0
    clock_observations = []
    prefix_end = 0
    original = single_native(proof['before'], facts, scope)
    anchors = facts['initialPages'] + facts['originalPages']
    need(len(anchors) == len(original) and {row['id'] for row in anchors} == set(original), 'single-grid native map omits original or fixture pages')
    for page in anchors:
        need(type(page.get('webContentsId')) is int and page['webContentsId'] > 0 and type(page.get('navigationEpoch')) is int and page['navigationEpoch'] >= 0, 'single-grid original identity anchor is not an integer')
        old = original[page['id']]
        need(all(exact_value(old[key], page[key]) for key in ('webContentsId', 'url', 'navigationEpoch')), 'single-grid original native map differs from its actual page anchor')

    def acknowledge(ack, action, page, count, zero=False):
        events = ack.get('events') if isinstance(ack, dict) else None
        need(isinstance(events, list) and (len(events) <= 1 if zero else len(events) == 1), 'single-grid native post lacks its original page event acknowledgement')
        need(ack.get('tabId') == page['id'] and type(ack.get('webContentsId')) is int and ack['webContentsId'] == page['webContentsId']
             and ack.get('identity') == page['identity'] and exact_value(ack.get('timeOrigin'), page['timeOrigin'])
             and type(ack.get('start')) is int and ack['start'] == count and type(ack.get('count')) is int and ack['count'] == count + len(events),
             'single-grid trusted event belongs to another live document or counter')
        interval(ack.get('at'), action['at'], facts['completedAt'], 'actual page wheel acknowledgement')
        for event in events:
            need(event.get('trusted') is True and event.get('target') == page['eventTarget'] and number(event.get(page['deltaKey']))
                 and (event[page['deltaKey']] == 0 if zero else event[page['deltaKey']] != 0)
                 and type(event.get('deltaMode')) is int and event['deltaMode'] in (0, 1, 2) and number(event.get(page['otherDeltaKey'])) and event[page['otherDeltaKey']] == 0,
                 'single-grid wheel was untrusted, vertical or missed the actual page target')
            interval(event.get('at'), action['at'], ack['at'], 'trusted page wheel event')
        return events[0] if events else None

    def observed(value, saved, classic, visible):
        need(isinstance(value, dict), 'single-grid original observation missing')
        interval(value.get('startedAt'), facts['startedAt'], facts['completedAt'], 'single-grid snapshot start')
        interval(value.get('completedAt'), value['startedAt'], facts['completedAt'], 'single-grid snapshot completion')
        observations.extend([value.get('retention'), value.get('retentionAfter')])
        single_pages(facts['initialPages'], value.get('pages')); single_room(value.get('ui', {}), saved, facts, classic)
        single_views(value.get('native'), value['pages'], visible)
        need(value['startedAt'] <= value['ui']['at'] <= value['completedAt'] and value['retentionAfter']['activeRoom'] == value['ui']['desktop'], 'single-grid asynchronous readback crossed its owner or interval')

    for case_index, row in enumerate(rows):
        input_direction = ['left', 'right', 'up', 'down'][case_index]; axis = 'x' if case_index < 2 else 'y'; surface = 'page' if axis == 'x' else 'control'
        direction = 'left' if input_direction in ('left', 'down') else 'right'; index = 0 if direction == 'left' else 1
        delta_key, other_delta = ('deltaX', 'deltaY') if axis == 'x' else ('deltaY', 'deltaX')
        origin, neighbor = facts['rooms'][index], facts['rooms'][1-index]; page = facts['initialPages'][index*4]; visible = [value['id'] for value in facts['initialPages'][index*4:index*4+4]]
        need(row.get('axis') == axis and row.get('surface') == surface and row.get('direction') == direction and row.get('originRoom') == origin and row.get('adjacentRoom') == neighbor and row.get('classicTabId') == page['id']
             and row.get('complete') is True and row.get('stage') == 'complete', 'single-grid direction lacks an actual available counterfactual neighbor or completed own case')
        interval(row.get('startedAt'), previous_end, facts['completedAt'], 'single-grid case start'); interval(row.get('completedAt'), row['startedAt'], facts['completedAt'], 'single-grid case completion'); previous_end = row['completedAt']
        baseline, before, returned, stationary, after = (row.get(key, {}) for key in ('baseline', 'before', 'returned', 'stationary', 'after')); saved = baseline.get('ui', {})
        room = saved.get('room', {}); slots = room.get('slots'); order = room.get('tabOrder')
        owner = {**(page if surface == 'page' else {**control, 'id': None}), 'deltaKey': delta_key, 'otherDeltaKey': other_delta, 'eventTarget': 'gesture-pad' if surface == 'page' else 'desktops-button'}
        if surface == 'control': need(exact_value(control['timeOrigin'], saved.get('timeOrigin')), 'single-grid control wheel observed another renderer generation')
        preset_four = {'axis': 'x', 'ratio': .5, 'a': {'axis': 'y', 'ratio': .5, 'a': {'id': 'p1'}, 'b': {'id': 'p2'}},
                       'b': {'axis': 'y', 'ratio': .5, 'a': {'id': 'p3'}, 'b': {'id': 'p4'}}}
        need(exact_value(room.get('tree'), preset_four) and isinstance(slots, dict) and list(slots) == ['p1', 'p2', 'p3', 'p4'] and list(slots.values()) == visible
             and room.get('pinnedPanes') == {} and room.get('active') in slots and isinstance(order, list) and len(set(order)) == len(order)
             and set(order) == set(visible) and room.get('focusPane') == '' and room.get('focusAI') is False and saved.get('desktop') == origin,
             'single-grid baseline is not the saved four-page room arrangement')
        observed(baseline, saved, '', visible); snapshot({'native': baseline['native'], 'pages': baseline['pages'], 'ui': saved}, facts, origin)
        observed(before, saved, page['id'], [page['id']]); observed(returned, saved, '', visible); observed(stationary, saved, '', visible); observed(after, saved, '', visible)
        for value in (returned, stationary, after):
            need(exact_value(value['native']['pages'], baseline['native']['pages']), 'single-grid did not restore the actual saved native view geometry')
            pages(baseline['pages'], value['pages'])
        entry, context = row.get('entry', {}), row.get('entry', {}).get('context', {})
        need(entry.get('shown') is True and context.get('accepted') is True, 'single-grid production classic entry or awaited context ACK missing')
        interval(entry.get('requestedAt'), baseline['completedAt'], before['startedAt'], 'actual classic entry')
        interval(context.get('startedAt'), entry['requestedAt'], context.get('completedAt', -1), 'actual classic context submission')
        interval(context.get('completedAt'), context['startedAt'], before['startedAt'], 'actual classic context acknowledgement')
        single_views(entry.get('native'), before['pages'], [page['id']])
        calibration = row.get('calibration', {}); calibration_index = calibration.get('inputIndex')
        need(type(calibration_index) is int and calibration_index == prefix_end < len(native_inputs) and calibration_index not in consumed, 'single-grid calibration must continue the exact input prefix from zero'); consumed.add(calibration_index)
        action = native_inputs[calibration_index]
        need(action.get('action') == 'scroll' and action.get('tabId') == owner['id'] and action.get('webContentsId') == owner['webContentsId']
             and action.get('selector') == ('#gesture-pad' if surface == 'page' else '#desktops-button') and action[delta_key] == 2 and action[other_delta] == 0 and action.get('phase') == action.get('momentum') == 'none', 'single-grid calibration is not the original owned horizontal Quartz post')
        count = calibration.get('beforeCount'); need(type(count) is int and count >= 0, 'single-grid original diagnostic counter missing')
        sample = acknowledge(calibration.get('ack'), action, owner, count); count += 1
        ui_clock(calibration.get('quiet', {}), facts)
        need(calibration['quiet']['at'] - sample['at'] > 280 and calibration['quiet'].get('hud', {}).get('hidden') is True
             and calibration['quiet']['at'] <= baseline['startedAt'], 'single-grid calibration did not finish before the measured precondition')
        posts = row.get('posts'); need(isinstance(posts, list) and 10 <= len(posts) <= 24, 'single-grid actual phased native input ledger missing')
        need([post.get('index') for post in posts] == list(range(calibration_index+1, calibration_index+1+len(posts))), 'single-grid input positions were skipped or reordered')
        prefix_end = calibration_index + 1 + len(posts)
        need(prefix_end <= len(native_inputs), 'single-grid input prefix exceeds the original ledger')
        last_at, delta, native_grid_seen, request_end = None, None, False, row.get('requestsEnd')
        roles = [post.get('role') for post in posts]; recognition_count = roles.count('recognition')
        need((2 if axis == 'x' else 1) <= recognition_count <= 15 and roles == ['recognition'] * recognition_count + ['held-tail'] * 3 + ['end'] + ['momentum'] * 4 + ['momentum-end'], 'single-grid actual recognition, held tail, release and inertia sequence differs')
        first_action = native_inputs[posts[0]['index']]; prior_native = None; momentum_times = []
        held_action = native_inputs[posts[recognition_count-1]['index']]
        need(type(first_action.get('nativeBefore', {}).get('gesture')) is int and exact_value(first_action['nativeBefore'], before.get('nativePhase')), 'single-grid began does not continue its measured classic native owner')
        interval(row.get('holdStartedAt'), returned['completedAt'], stationary['startedAt'], 'single-grid held pause begins')
        need(stationary['startedAt'] - row['holdStartedAt'] >= 2400 and exact_value(stationary.get('nativePhase'), held_action.get('nativeAfter'))
             and stationary['nativePhase'].get('held') is True and stationary['ui']['at'] - stationary['nativePhase']['at'] > 1000, 'single-grid did not retain the same actual stationary held gesture beyond native freshness and quiet')
        request_start = row.get('requestsStart')
        need(type(request_start) is int and type(request_end) is int and previous_request_end == request_start < request_end <= len(requests)
             and request_end == request_start + 1, 'single-grid must own exactly one original main-process request'); previous_request_end = request_end
        request = requests[request_start]; packet = request.get('packet', {})
        need(exact_value(row.get('request'), packet) and isinstance(packet.get('id'), str) and packet['id'] and packet.get('source') == 'trusted-wheel'
             and packet.get('surface') == surface and packet.get('direction') == row['direction'] and packet.get('from') == packet.get('to') == origin
             and packet.get('returnToGrid') is True and packet.get('classicTabId') == page['id'] and packet.get('tabId') == (page['id'] if surface == 'page' else ''), 'single-grid main request selected a neighbor or another page')
        gesture = packet.get('gesture', {})
        need(gesture.get('direction') == row['direction'] and gesture.get('axis') == axis and type(gesture.get('count')) is int and gesture['count'] >= (2 if axis == 'x' else 1)
             and number(gesture.get('distance')) and gesture['distance'] >= (112 if axis == 'x' else 64), 'single-grid request lacks the actual horizontal recognizer threshold')
        for post_number, post in enumerate(posts):
            position = post.get('index'); need(type(position) is int and position not in consumed, 'single-grid native input reused or changed integer type'); consumed.add(position); action = native_inputs[position]
            role = post['role']; zero = role in ('end', 'momentum-end')
            phase, momentum = ('began' if post_number == 0 else 'changed', 'none') if role in ('recognition', 'held-tail') else ('ended', 'none') if role == 'end' else ('none', ('began' if post_number == recognition_count + 4 else 'changed') if role == 'momentum' else 'ended')
            need(action.get('tabId') == owner['id'] and action.get('webContentsId') == owner['webContentsId']
                 and action.get('selector') == ('#gesture-pad' if surface == 'page' else '#desktops-button') and action.get('action') == 'scroll' and action[other_delta] == 0
                 and action.get('phase') == phase and action.get('momentum') == momentum and (action[delta_key] == 0 if zero else action[delta_key] != 0), 'single-grid tail left its actual Quartz page target or phase')
            actual_native = action['nativeAfter']
            need(actual_native['gesture'] == first_action['nativeAfter']['gesture'] and actual_native['windowNumber'] == first_action['nativeAfter']['windowNumber']
                 and first_action['nativeAfter']['gesture'] == first_action['nativeBefore']['gesture'] + 1, 'single-grid stream was replaced by another AppKit gesture/window')
            if prior_native is not None: need(exact_value(action['nativeBefore'], prior_native), 'single-grid native phase ledger hides an intervening event')
            prior_native = actual_native
            target = post.get('target', {})
            need(set(target) == {'selector', 'tabId', 'webContentsId', 'contentBounds', 'viewOffset', 'zoom', 'clientPoint', 'point'}
                 and exact_value(target, {key: action[key] for key in target}), 'single-grid remeasured target differs from the original native input')
            pre = post.get('preInput', {}); native_before = pre.get('native', {}); before_rows = native_before.get('pages', [])
            is_classic, is_grid = exact_value(before_rows, before['native']['pages']), exact_value(before_rows, baseline['native']['pages'])
            need(is_classic or is_grid, 'single-grid input is not bound to an actual classic or restored native layout')
            need((post_number != 0 or is_classic) and (not native_grid_seen or is_grid), 'single-grid input skipped classic or reverted after a native grid return')
            native_grid_seen = native_grid_seen or is_grid
            visible_before = [item['tabId'] for item in before_rows if item['visible'] and item['parentVisible'] and item['cachedVisible'] and item['attached']]
            single_views(native_before, before['pages'], visible_before)
            selected = next((item for item in before_rows if item['tabId'] == page['id']), {})
            need(page['id'] in visible_before and exact_value(target['viewOffset'], selected.get('actualBounds') if surface == 'page' else {'x': 0, 'y': 0})
                 and exact_value(target['contentBounds'], native_before.get('content')), 'single-grid actual pre-post native Page bounds differ from the Quartz point')
            interval(pre.get('at'), row['startedAt'], action['at'], 'single-grid pre-post native target observation')
            observations.append(pre.get('retention')); need(pre['retention']['activeRoom'] == origin, 'single-grid pre-post actual bank owner changed')
            event = acknowledge(post.get('ack'), action, owner, count, zero); count = post['ack']['count']
            if event is not None and not zero: need((1 if row['direction'] == 'left' else -1) * event[delta_key] > 0, 'single-grid native wheel did not exercise its stated horizontal direction')
            if post_number == 0:
                need(action['at'] >= before['completedAt'], 'single-grid native input preceded the one-view/context precondition'); delta = action[delta_key]
            elif not zero: need(action[delta_key] == delta, 'single-grid continuing native delta reversed or changed')
            if role == 'recognition':
                if last_at is not None: need(0 <= event['at'] - last_at <= 280, 'single-grid threshold inputs were separated into different recognition bursts')
                last_at = event['at']
            else:
                need(action['at'] >= stationary['completedAt'], 'single-grid tail preceded the measured held pause')
                if role == 'momentum': momentum_times.append(action['at'])
            observations.append(post.get('retention'))
            need(post.get('bankActive') == origin and post['retention']['activeRoom'] == origin, 'single-grid actual room bank moved during the continuing input')
            state = post.get('state', {}); classic = state.get('room', {}).get('classicTabId'); need(classic in ('', page['id']), 'single-grid tail selected another classic page')
            single_room(state, saved, facts, classic); need(state['at'] >= post['ack']['at'], 'single-grid state predates its actual event ACK')
            if exact_value(post.get('native', {}).get('pages'), baseline['native']['pages']): native_grid_seen = True
            need(type(post.get('requestsEnd')) is int and request_start <= post['requestsEnd'] <= request_end, 'single-grid tail dispatched another room request')
            if role != 'recognition':
                need(post.get('afterReturn') is True and classic == '' and action['at'] >= returned['completedAt'], 'single-grid continuing phase was counted before the actual restored-grid acknowledgement')
                single_views(post.get('native'), before['pages'], visible)
                need(exact_value(post['native']['pages'], baseline['native']['pages']) and post['requestsEnd'] == request_end, 'single-grid continuing input changed the grid or dispatched another request')
            else: need('afterReturn' not in post, 'single-grid recognition was mislabeled as a returned tail')
        end_action = native_inputs[posts[recognition_count+3]['index']]
        need(type(end_action['nativeAfter'].get('releasedAt')) in (int, float) and end_action['at'] - 1 <= end_action['nativeAfter']['releasedAt'] <= end_action['observedAt'] + 1,
             'single-grid AppKit end lacks its observed release time')
        momentum_handoff(end_action, native_inputs[posts[recognition_count+4]['index']])
        need(all(right - left >= 350 for left, right in zip(momentum_times, momentum_times[1:])),
             'single-grid inertia did not continue across quiet/fade boundaries')
        for post in posts[recognition_count+4:]:
            need(exact_value(native_inputs[post['index']]['nativeAfter'].get('releasedAt'), end_action['nativeAfter']['releasedAt']), 'single-grid inertia changed the physical phase release time')
        interval(request.get('at'), native_inputs[posts[0]['index']]['at'], returned['ui']['at'], 'actual main single-grid request')
        interval(row.get('streamStoppedAt'), posts[-1]['ack']['at'], facts['completedAt'], 'single-grid input stream stops')
        for value in (returned, stationary, after):
            result = value['ui'].get('gesture', {}).get('lastResult', {})
            need(result.get('id') == packet['id'] and result.get('from') == result.get('to') == origin
                 and result.get('completed') is False and result.get('returnedToGrid') is True, 'single-grid renderer/main completion ACK missing or changed')
        need(returned.get('complete') is True, 'single-grid return observation did not complete')
        quiet, ack = row.get('quiet', {}), row.get('quiet', {}).get('ack', {})
        need(ack.get('tabId') == owner['id'] and type(ack.get('webContentsId')) is int and ack['webContentsId'] == owner['webContentsId']
             and ack.get('identity') == owner['identity'] and exact_value(ack.get('timeOrigin'), owner['timeOrigin'])
             and type(ack.get('start')) is int and type(ack.get('count')) is int and ack['start'] == ack['count'] == count and ack.get('events') == [],
             'single-grid quiet window lost its original document or hid later wheel events')
        interval(ack.get('at'), row['streamStoppedAt'], quiet.get('observedAt', -1), 'actual final wheel observation')
        need(ack['at'] - row['streamStoppedAt'] >= 1100 and quiet['observedAt'] <= after['startedAt'] <= after['completedAt'] <= row['completedAt'], 'single-grid final snapshot preceded observed ended/inertia quiet')
        clock_observations.extend([calibration['quiet'], saved, before['ui'],
            *(post['state'] for post in posts[:recognition_count]), returned['ui'], stationary['ui'],
            *(post['state'] for post in posts[recognition_count:]), after['ui']])

    ordered_clocks(clock_observations, facts)
    interval(control['clock']['wallAt'], proof['before']['at'], rows[0]['startedAt'], 'actual initial shell clock observation')
    need(consumed == set(range(prefix_end)), 'single-grid inputs do not consume the complete initial prefix')
    need(15 <= len(native_inputs) - prefix_end <= 40, 'the unchanged gesture input suffix must retain its original 15..40 bound')
    observations.append(proof.get('after'))
    need(all(isinstance(value, dict) for value in observations), 'single-grid original native observation omitted')
    observations.sort(key=lambda value: value.get('sequence', -1))
    need([value.get('sequence') for value in observations] == list(range(len(observations))), 'single-grid native retention ledger is incomplete or duplicated')
    previous = None
    for value in observations:
        current = single_native(value, facts, scope)
        if previous is not None:
            need(list(current) == list(previous[1]) and value['project'] == previous[0]['project'] and value['at'] >= previous[0]['at'], 'single-grid native map membership or chronological identity changed')
            for key, old in previous[1].items():
                now = current[key]
                need(all(exact_value(now[name], old[name]) for name in ('key', 'id', 'project', 'desk', 'requestedURL', 'webContentsId', 'navigationEpoch', 'error')),
                     'single-grid original native Page/WebContents/navigation/data identity changed')
                need(not now['mainFrameLoading'] or old['mainFrameLoading'], 'single-grid started a new navigation in an old page')
                need(now['url'] == old['url'] or old['mainFrameLoading'] and now['url'] == old['requestedURL'], 'single-grid old page navigated to another target')
        previous = (value, current)
    reset = proof.get('observerReset', {})
    need(reset.get('tabId') == facts['initialPages'][0]['id'] and type(reset.get('before')) is int and reset['before'] == rows[0]['quiet']['ack']['count']
         and type(reset.get('after')) is int and reset['after'] == 0, 'single-grid old diagnostic events were not preserved before the following calibration')
    interval(reset.get('at'), rows[-1]['completedAt'], proof.get('completedAt', -1), 'fixture-only event observer reset')
    need(proof['completedAt'] <= facts.get('pageGesture', {}).get('before', {}).get('ui', {}).get('at', -1), 'the unchanged grid-to-neighbor proof must follow both single-grid cases')
    next_index = proof.get('nextGridRequestIndex')
    need(type(next_index) is int and next_index == rows[-1]['requestsEnd'] < len(requests), 'single-grid did not bind the following distinct original grid request')
    next_request = requests[next_index]; packet = next_request.get('packet', {}); grid = facts.get('pageGesture', {})
    need(packet.get('source') == 'trusted-wheel' and packet.get('surface') == 'page' and packet.get('direction') == 'left'
         and packet.get('from') == facts['rooms'][0] and packet.get('to') == facts['rooms'][1] and 'returnToGrid' not in packet and 'classicTabId' not in packet,
         'a distinct following grid gesture must retain its ordinary adjacent-room behavior')
    last_phase = native_inputs[rows[-1]['posts'][-1]['index']]['nativeAfter']; began = grid.get('begin', {})
    need(exact_value(began, native_inputs[prefix_end]) and began.get('phase') == 'began' and began['nativeAfter']['gesture'] > last_phase['gesture']
         and began['nativeAfter']['windowNumber'] == last_phase['windowNumber'] and began['at'] >= proof['completedAt'], 'following grid request is not a new actual AppKit gesture')
    result = grid.get('after', {}).get('ui', {}).get('gesture', {}).get('lastResult', {})
    need(result.get('id') == packet.get('id') and result.get('from') == packet['from'] and result.get('to') == packet['to'] and result.get('completed') is True,
         'following native grid switch lacks the actual renderer/main completion')
    interval(next_request.get('at'), began['at'], grid['after']['ui']['at'], 'following distinct grid request')
    return proof


def motion_scope(nora, facts):
    scope = nora.get('motionMedia', {})
    need(type(scope.get('schema')) is int and scope['schema'] == 1 and scope.get('scope') == 'nora-opening' and scope.get('method') == 'Emulation.setEmulatedMedia'
         and scope.get('feature') == {'name': 'prefers-reduced-motion', 'value': 'no-preference'}
         and scope.get('debuggerBefore') is False and scope.get('debuggerScoped') is True and scope.get('debuggerAfter') is False
         and 'cleanupError' not in scope, 'Nora animation requires its own cleared and detached normal-motion scope')
    owner = facts['singleViewReturns']['controlOwner']; before, scoped, restored = (scope.get(key, {}) for key in ('before', 'scoped', 'restored'))
    need(type(owner.get('webContentsId')) is int and owner['webContentsId'] > 0, 'Nora motion scope requires the exact numeric shell WebContents owner')
    applied, cleared = scope.get('appliedAt'), scope.get('clearedAt')
    need(number(applied) and number(cleared), 'Nora media override lacks its actual apply and clear acknowledgements')
    windows = ((before, nora['before']['ui']['at'], applied), (scoped, applied, nora['click']['at']),
               (restored, cleared, facts['noraWheel']['before']['ui']['at']))
    for row, first, last in windows:
        need(type(row.get('webContentsId')) is int and row['webContentsId'] == owner['webContentsId'] and row.get('timeOrigin') == owner['timeOrigin']
             and type(row.get('reduced')) is bool and row.get('animateType') == 'function'
             and number(row.get('performanceNow')), 'Nora motion readback belongs to another shell or lacks its actual animation capability')
        interval(row.get('at'), first, last, 'Nora motion preference readback')
        ui_clock(row, facts)
        motion = row.get('motion', {}); current = motion.get('current', {})
        need(all(motion.get(key) is False for key in ('active', 'open', 'preparing', 'trayOpen'))
             and all(motion.get(key) is True for key in ('settled', 'trayHidden'))
             and all(number(motion.get(key)) and motion[key] == 0 for key in ('goal', 'progress'))
             and number(current.get('goal')) and current['goal'] == 0 and current.get('preparing') is False and current.get('phase') == 'closed'
             and 'movement' in current and current['movement'] is None and 'shade' in current and current['shade'] is None
             and type(current.get('generation')) is int and current['generation'] >= 0,
             'Nora motion scope must observe the actual closed zero-player baseline')
    need(scoped['reduced'] is False and restored['reduced'] is before['reduced'], 'Nora normal-motion scope did not restore the inherited public preference')
    need(before['motion']['current']['generation'] == scoped['motion']['current']['generation'] == nora['before']['ui']['nora']['diagnostics']['current']['generation']
         and restored['motion']['current']['generation'] == nora['after']['ui']['nora']['diagnostics']['current']['generation'],
         'Nora media scope changed the initial motion generation or crossed another close')
    need(nora['close']['at'] <= nora['after']['ui']['at'] <= cleared <= restored['at']
         and all(type(nora[key].get('webContentsId')) is int and nora[key]['webContentsId'] == owner['webContentsId'] and nora[key].get('tabId') is None for key in ('click', 'close'))
         and all(nora[key]['ui']['timeOrigin'] == owner['timeOrigin'] for key in ('before', 'opened', 'after'))
         and nora['trace']['click']['timeOrigin'] == owner['timeOrigin'], 'Nora override was not cleared after its own close in the same shell document')
    need(nora['before']['ui']['performanceNow'] <= before['performanceNow'] <= scoped['performanceNow'] <= nora['trace']['click']['at']
         and nora['after']['ui']['performanceNow'] <= restored['performanceNow'] <= facts['noraWheel']['before']['ui']['performanceNow'],
         'Nora motion scope crossed its actual monotonic observation sequence')


def opening(nora, facts):
    trace = nora.get('trace', {}); click = trace.get('click', {}); rows = trace.get('frames')
    need(trace.get('done') is True and click.get('trusted') is True and number(click.get('at')) and number(click.get('timeOrigin'))
         and isinstance(rows, list) and 5 <= len(rows) <= 240, 'complete actual trusted-click animation frame trace required')
    click_clock = paired_clock(click.get('clock'), facts)
    need(click['at'] == click_clock['performanceBefore'] and click['timeOrigin'] == click_clock['timeOrigin'], 'animation click differs from its actual clock readings')
    need(nora['click']['at'] - 1 <= click_clock['wallAt'] <= nora['click']['observedAt'] + 1, 'animation trace did not start at the posted native click')
    ui_clock(nora['before']['ui'], facts); ui_clock(nora['opened']['ui'], facts)
    need(nora['before']['ui']['performanceNow'] <= click['at'] <= nora['opened']['ui']['performanceNow'], 'animation click belongs to another monotonic interval')
    moving, previous_time, previous_progress = [], click_clock['performanceAfter'], 0
    for row in rows:
        need(number(row.get('at')) and previous_time <= row['at'] and number(row.get('stamp')) and 0 <= row['stamp'] <= row['at'], 'animation frames were selected or reordered')
        clock = paired_clock(row.get('clock'), facts, local=click_clock)
        need(row['at'] == clock['performanceBefore'], 'animation frame differs from its actual clock readings')
        interval(row['at'], click['at'], nora['opened']['ui']['performanceNow'], 'monotonic animation frame')
        interval(clock['wallAt'], click_clock['wallAt'], nora['opened']['ui']['at'] + 1, 'actual animation frame')
        previous_time = clock['performanceAfter']; progress = row.get('progress')
        need(row.get('holdsNative') is False, 'Nora froze its live native pages during animation')
        if progress is None:
            # The complete RAF trace can include a closed dialog before the
            # compositor ACK; its actual DOM rectangle may still be zero-sized.
            bounds = row.get('bounds', {})
            need(not moving and row.get('state') == 'closed'
                 and all(number(bounds.get(key)) for key in ('x', 'y', 'width', 'height'))
                 and bounds['width'] >= 0 and bounds['height'] >= 0, 'animation lost its progress or valid pre-motion geometry')
            continue
        rectangle(row.get('bounds'))
        need(number(progress) and previous_progress <= progress <= 1, 'Nora animation jumped backwards or used invalid progress')
        previous_progress = progress
        if 0 < progress < 1:
            need(row.get('overlay') is True, 'moving Nora frame was not presented in the live shell')
            matrix = re.fullmatch(r'(matrix|matrix3d)\(([^)]+)\)', row.get('transform', ''))
            need(matrix, 'moving Nora panel lacks an actual CSS translation matrix')
            values = [float(item.strip()) for item in matrix[2].split(',')]
            translation = 5 if matrix[1] == 'matrix' else 13
            expected = [1, 0, 0, 1, 0, 0] if matrix[1] == 'matrix' else [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
            need(len(values) == len(expected) and all(number(value) for value in values)
                 and all(index == translation or abs(values[index] - value) <= .0001 for index, value in enumerate(expected))
                 and abs(values[translation] - row['bounds']['height'] * (1 - progress)) <= 2, 'Nora was scaled, warped or detached from its measured slide progress')
            moving.append(row)
    delay = moving[0]['at'] - click['at'] if moving else None
    need(len(moving) >= 3 and delay == nora.get('firstMovingDelayMs') and 0 <= delay <= 150
         and all(row.get('state') == 'open' and row.get('progress') == 1 for row in rows[-2:]), 'Nora first motion exceeded150ms or omitted its complete animation')
    ui = nora['opened']['ui']['nora']; motion = ui.get('motion', {})
    need(ui.get('open') is True and ui.get('preparing') is False and ui.get('presentation') == 'live-overlay'
         and ui.get('usesLivePages') is True and ui.get('holdsNative') is False
         and motion.get('kind') == 'slide' and motion.get('state') == 'open' and motion.get('progress') == 1 and motion.get('translateY') == 0,
         'Nora did not complete its live slide presentation')
    complete = [event for event in ui.get('diagnostics', {}).get('events', []) if event.get('event') == 'complete' and event.get('to') == 1]
    need(complete and number(complete[-1].get('performanceNow')), 'actual animation-completion event required')
    complete_clock = paired_clock(complete[-1].get('clock'), facts, local=click_clock)
    need(complete[-1]['performanceNow'] == complete_clock['performanceBefore']
         and click['at'] <= complete[-1]['performanceNow'] <= nora['opened']['ui']['performanceNow'], 'animation completion belongs to another click')
    first_open = next(row for row in rows if row.get('state') == 'open' and row.get('progress') == 1)
    need(moving[-1]['clock']['performanceAfter'] <= complete_clock['performanceBefore']
         and complete_clock['performanceAfter'] <= first_open['clock']['performanceBefore'],
         'animation completion is outside the last moving and first settled frame observations')
    finished = complete_clock['wallAt']
    interval(finished, click_clock['wallAt'], nora['opened']['ui']['at'] + 1, 'actual animation completion')
    captured = facts['pageCaptures']; count = nora.get('captureCountBefore')
    need(type(count) is int and 0 <= count <= len(captured) and all(row['at'] <= nora['before']['ui']['at'] + 2 for row in captured[:count])
         and all(row['at'] >= nora['before']['ui']['at'] - 2 for row in captured[count:])
         and isinstance(nora.get('captureCalls'), list) and nora['captureCalls'] == captured[count:count + len(nora['captureCalls'])], 'opening capture ledger was truncated or selected from another interval')
    need(all(row['at'] >= finished - 2 for row in captured[count:]), 'guest screenshot prework delayed the first Nora animation')


def privacy_document_clocks(privacy, facts):
    normal = facts['singleViewReturns']['controlOwner']; origins = {normal['timeOrigin']}
    previous = privacy['before']['ui']; ui_clock(previous, facts)
    for name, expected, observed in (('enter', True, privacy['private']), ('leave', False, privacy['after']['ui'])):
        transition = privacy.get(name, {}); owner = transition.get('owner', {})
        need(type(transition.get('schema')) is int and transition['schema'] == 1 and transition.get('expectedPrivate') is expected
             and type(transition.get('webContentsId')) is int and transition['webContentsId'] == normal['webContentsId']
             and type(owner.get('webContentsId')) is int and owner['webContentsId'] == normal['webContentsId']
             and owner.get('identity') == normal.get('identity') == 'shell:' + str(normal['webContentsId'])
             and owner.get('private') is expected and owner.get('ready') is True and observed.get('private') is expected,
             'privacy clock must observe its actual ready document in the same native shell')
        times = [transition.get(key) for key in ('startedAt', 'toggledAt', 'readyAt', 'completedAt')]
        need(all(number(value) for value in times) and previous['at'] <= times[0] <= times[1] <= times[2] <= times[3] <= observed['at'],
             'privacy document anchor is outside its existing navigation and readback interval')
        ui_clock(observed, facts, owner)
        interval(owner['clock']['wallAt'], times[2], times[3], 'post-navigation shell clock anchor')
        need(owner['timeOrigin'] not in origins, 'privacy navigation reused a previous shell document clock')
        origins.add(owner['timeOrigin']); previous = observed


def verify(directory, summary, owner, account):
    facts = read(directory, 'mouse665-gestures.json'); E.binding(facts, summary)
    need(facts.get('schema') == 1 and facts.get('version') == '6.0.65' and facts.get('mode') == 'write'
         and facts.get('platform') == 'darwin' and facts.get('arch') == 'arm64' and facts.get('actualInstalled') is True
         and facts.get('passed') is True and facts.get('pid') == owner['pid'] and owner.get('checks', {}).get('gestures') == facts,
         'raw gesture evidence differs from its actual installed owner process')
    interval(facts.get('startedAt'), owner['startedAt'], owner['completedAt'], 'gesture helper start')
    interval(facts.get('completedAt'), facts['startedAt'], min(owner['completedAt'], facts['startedAt'] + 240000), 'gesture helper completion')
    need(facts.get('limitations') == ['Quartz posted trackpad phases; no physical user trackpad was exercised',
         'Lock clearing dispatches the Electron lock-screen notification; it does not lock the CI desktop'], 'native fixture limitations must remain explicit')
    rooms = facts.get('rooms'); need(isinstance(rooms, list) and len(rooms) == len(set(rooms)) == 2 and all(isinstance(room, str) and room for room in rooms), 'two distinct adjacent fixture rooms required')
    pages(facts.get('initialPages'), facts.get('initialPages'))
    need([page['desk'] for page in facts['initialPages']] == [rooms[0]] * 4 + [rooms[1]] * 4
         and re.fullmatch(r'http://127\.0\.0\.1:[1-9][0-9]{0,4}', facts.get('fixtureOrigin', ''))
         and all(page['url'] == facts['fixtureOrigin'] + '/page/' + str(page['index']) + '/' for page in facts['initialPages']), 'eight live documents belong to another HTTP fixture or room')
    native_inputs = inputs(facts)
    single_view_returns(facts, native_inputs)
    captures = facts.get('captures'); need(isinstance(captures, list) and len(captures) == 3, 'three actual HUD/Nora OS captures required')
    by_capture = {name: verify_capture(directory, capture, facts, name) for name, capture in zip(CAPTURES, captures)}
    page_captures = facts.get('pageCaptures'); need(isinstance(page_captures, list) and len(page_captures) <= 256, 'bounded full guest-capture ledger required')
    previous = facts['startedAt']
    for capture in page_captures:
        interval(capture.get('at'), previous, facts['completedAt'], 'observed guest capture'); previous = capture['at']
        need(set(capture) == {'at', 'tabId', 'webContentsId'} and any(capture['tabId'] == page['id'] and capture['webContentsId'] == page['webContentsId'] for page in facts['initialPages'] + facts.get('originalPages', [])), 'capture observer used another guest document')
    gesture, nora, wheel = facts.get('pageGesture', {}), facts.get('nora', {}), facts.get('noraWheel', {})
    for label in ('before', 'first', 'stationary'): snapshot(gesture.get(label), facts, rooms[0])
    for label in ('selected', 'released', 'after'): snapshot(gesture.get(label), facts, rooms[1])
    ui_clock(gesture.get('at700', {}), facts)
    first = held(gesture['first']['ui'], rooms); stationary = held(gesture['stationary']['ui'], rooms)
    need(first['id'] == stationary['id'] and stationary['native']['gesture'] == gesture['begin']['nativeAfter']['gesture']
         and gesture['stationary']['ui']['at'] - gesture['first']['ui']['at'] >= 2400
         and gesture['stationary']['native']['pages'] == gesture['before']['native']['pages']
         and gesture['stationary']['native']['shellLast'] is True, 'stationary physical hold expired or disturbed its live native pages')
    count = gesture.get('captureCountBefore')
    need(type(count) is int and 0 <= count <= len(page_captures) and all(row['at'] <= gesture['before']['ui']['at'] + 2 for row in page_captures[:count])
         and not any(gesture['before']['ui']['at'] <= row['at'] <= gesture['stationary']['ui']['at'] for row in page_captures), 'neighbor peek acquired new guest screenshots on the gesture path')
    calibration = gesture.get('calibration', {})
    need(calibration.get('trusted') is True and calibration.get('target') == 'gesture-pad' and number(calibration.get('deltaX')) and calibration['deltaX'] != 0
         and gesture['begin']['at'] <= calibration.get('at', 0) <= gesture['first']['ui']['at'], 'actual trusted Chromium horizontal wheel calibration missing')
    sign = 1 if calibration['deltaX'] > 0 else -1
    required = [(gesture['begin'], 2, 'began', 'none'), (gesture['small'], sign * 8, 'changed', 'none')]
    need(isinstance(gesture.get('changes'), list) and len(gesture['changes']) == 2, 'two actual threshold-crossing inputs required')
    required += [(row, sign * 56, 'changed', 'none') for row in gesture['changes']]
    required += [(gesture['extra'], sign * 200, 'changed', 'none'), (gesture['end'], 0, 'ended', 'none'), (gesture['momentum'], sign * 80, 'none', 'began')]
    positions = []
    for row, dx, phase, momentum in required:
        need(row in native_inputs and row.get('action') == 'scroll' and row.get('deltaX') == dx and row.get('deltaY') == 0
             and row.get('phase') == phase and row.get('momentum') == momentum, 'gesture scenario omitted or substituted its actual native input')
        positions.append(native_inputs.index(row))
    need(positions == sorted(set(positions)) and gesture['selected']['ui']['at'] <= gesture['extra']['at'] <= gesture['end']['at'], 'native selection/continued-hold/release sequence differs')
    grid_delivery(gesture, native_inputs)
    release_timing(gesture)
    peek = gesture['stationary']['ui']['peek']; box = rectangle(peek.get('bounds')); content = gesture['stationary']['native']['content']
    need(10 <= content['width'] - box['x'] <= 42 and box['width'] >= 176 and box['height'] >= 108, 'adjacent room peek is not a small live-workspace edge preview')
    cached, images = gesture.get('cached'), peek.get('images')
    need(isinstance(cached, list) and isinstance(images, list) and len(cached) == len(images) == 4
         and {row.get('tabId') for row in cached} == {page['id'] for page in facts['initialPages'][4:]}, 'four actual cached adjacent-room frames required')
    for index, (row, image_row) in enumerate(zip(cached, images)):
        need(row.get('filename') == 'mouse665-gestures-peek-' + str(index) + '.jpg', 'owned cached JPEG name differs')
        raw = E.regular(directory, row['filename'], 512 * 1024).read_bytes(); width, height = F.jpeg_dimensions(raw)
        page = next(page for page in facts['initialPages'] if page['id'] == row['tabId'])
        need(E.sha(raw) == row.get('sha256') and (width, height) == (row.get('width'), row.get('height')) == (image_row.get('width'), image_row.get('height'))
             and max(width, height) <= 800 and row.get('desk') == rooms[1] and all(row.get(key) == page.get(key) for key in ('webContentsId', 'url', 'navigationEpoch'))
             and number(row.get('capturedAt')) and row['capturedAt'] < gesture['before']['ui']['at']
             and image_row.get('complete') is True and image_row.get('fit') == 'contain' and image_row.get('objectPosition') == '50% 50%'
             and type(image_row.get('srcLength')) is int and image_row['srcLength'] > 0, 'peek was cropped, stale for another owner or captured during the gesture')
        rectangle(image_row.get('bounds'))
    held_capture = by_capture['held']
    need(gesture.get('capture') == held_capture['filename'] and held_capture['contentBounds'] == content
         and gesture['stationary']['ui']['at'] <= held_capture['startedAt'] <= held_capture['capturedAt'] <= gesture['changes'][0]['at'], 'held OS capture does not precede physical selection')
    for name, inset in (('#desktop-gesture-status', 0), ('#desktop-gesture-peek', 16)):
        box = gesture['stationary']['ui']['hud' if inset == 0 else 'peek']['bounds']; x, y = max(0, box['x'] + min(inset, 2)), max(0, box['y'] + inset)
        expected = {'x': x, 'y': y, 'width': min(content['width'], box['x'] + box['width']) - x, 'height': min(content['height'], box['y'] + box['height'] - inset) - y}
        need(next(row for row in held_capture['shell']['regions'] if row['label'] == name)['bounds'] == expected, 'captured HUD/peek region differs from its actual stationary DOM bounds')
    for label in ('before', 'opened', 'after'): snapshot(nora.get(label), facts, rooms[0])
    need(nora['nativeDuring']['pages'] == nora['before']['native']['pages'] == nora['opened']['native']['pages']
         and nora['nativeDuring']['shellLast'] is True and nora['opened']['native']['shellLast'] is True
         and nora['after']['native'] == nora['before']['native'], 'Nora replaced or resized live native pages or failed exact close restoration')
    need(nora.get('click') in native_inputs and nora['click'].get('selector') == '#desktops-button'
         and nora.get('close') in native_inputs and nora['close'].get('selector') == '#desks-close', 'Nora opening/closing lacks actual native controls')
    motion_scope(nora, facts); opening(nora, facts)
    need(nora.get('capture') == by_capture['nora']['filename'] and nora['opened']['ui']['at'] <= by_capture['nora']['startedAt']
         <= by_capture['nora']['capturedAt'] <= nora['close']['at'], 'Nora OS frame was not acquired during its actual live opening')
    snapshot(wheel.get('before'), facts, rooms[0]); snapshot(wheel.get('after'), facts, rooms[1])
    need(wheel.get('open') in native_inputs and wheel['open'].get('selector') == '#desktops-button' and wheel.get('close') in native_inputs
         and wheel['close'].get('selector') == '#desks-close' and wheel['after']['ui']['nora'].get('open') is True
         and wheel.get('slide', {}).get('strategy') == 'live' and wheel['slide'].get('snapshotCaptures') == 0, 'ordinary Nora wheel did not switch the adjacent live room while remaining open')
    calibration, action, sample = wheel.get('calibrationInput', {}), wheel.get('input', {}), wheel.get('calibration', {})
    need(calibration in native_inputs and action in native_inputs and sample.get('trusted') is True and number(sample.get('deltaY')) and sample['deltaY'] != 0
         and calibration.get('deltaX') == 0 and calibration.get('deltaY') == 2 and calibration.get('phase') == 'none'
         and action.get('deltaX') == 0 and action.get('deltaY') == (80 if sample['deltaY'] > 0 else -80) and action.get('phase') == 'none'
         and sample in wheel.get('events', []) and calibration['at'] <= sample.get('at', 0) <= action['at']
         and any(event.get('trusted') is True and number(event.get('deltaY')) and event['deltaY'] != 0 and action['at'] <= event.get('at', 0) <= wheel['after']['ui']['at'] for event in wheel['events']), 'Nora wheel lacks its native post and actual trusted Chromium event')
    need(wheel.get('capture') == by_capture['nora-wheel']['filename'] and wheel['after']['ui']['at'] <= by_capture['nora-wheel']['startedAt']
         <= by_capture['nora-wheel']['capturedAt'] <= wheel['close']['at'], 'Nora-wheel OS capture belongs to another state')
    lock, privacy = facts.get('lock', {}), facts.get('privacy', {})
    need(lock.get('source') == 'Electron powerMonitor lock-screen notification dispatch', 'lock fixture must not claim a physical OS lock')
    for row in (lock.get('before'), lock.get('after'), privacy.get('before')): snapshot(row, facts, rooms[0])
    ordered_clocks([facts['singleViewReturns']['cases'][-1]['after']['ui'],
        *(gesture[label]['ui'] for label in ('before', 'first', 'stationary', 'selected', 'released')), gesture['at700'], gesture['after']['ui'],
        nora['before']['ui'], nora['motionMedia']['before'], nora['motionMedia']['scoped'], nora['trace']['click'],
        *nora['trace']['frames'], nora['opened']['ui'], nora['after']['ui'], nora['motionMedia']['restored'],
        wheel['before']['ui'], wheel['after']['ui'], lock['before']['ui'], lock['after']['ui'], privacy['before']['ui']], facts)
    privacy_document_clocks(privacy, facts)
    snapshot(privacy.get('after'), facts, rooms[0], privacy['leave']['owner'])
    held(lock['before']['ui'], rooms); hidden(lock['after']['ui']); hidden(privacy['private']); hidden(privacy['after']['ui'])
    need(privacy['before']['ui']['nora'].get('open') is True and privacy['private'].get('private') is True
         and all(ui['nora'].get('open') is False for ui in (lock['after']['ui'], privacy['private'], privacy['after']['ui'])), 'lock/private context failed to close normal Nora and cached feedback')
    events = facts.get('feedbackEvents'); need(isinstance(events, list) and 4 <= len(events) <= 256, 'actual main-to-renderer feedback ledger required')
    previous = facts['startedAt']
    for event in events:
        interval(event.get('at'), previous, facts['completedAt'], 'main feedback dispatch'); previous = event['at']
        need(isinstance(event.get('packet'), dict) and 'preview' not in event['packet'] and type(event.get('hasCachedPreview')) is bool, 'feedback ledger retained unbounded cached image bytes')
    need(any(event['packet'].get('id') == first['id'] and event['packet'].get('state') == 'held' and event['hasCachedPreview']
             and gesture['before']['ui']['at'] <= event['at'] <= gesture['first']['ui']['at'] for event in events), 'peek was not dispatched from the existing RAM cache')
    original = facts.get('originalPages')
    need(isinstance(original, list) and len(original) >= 4 and facts.get('originalPagesAfter') == original
         and len({row.get('id') for row in original}) == len(original), 'gesture cleanup changed a pre-existing native document')
    for page in account['before']['pages']:
        need(any(row.get('id') == page['tabId'] and row.get('webContentsId') == page['webContentsId'] and row.get('url') == page['url'] for row in original), 'gesture fixture did not preserve the actual four account chats')
    need(facts.get('cleanup') == {'restored': True, 'ownedPagesClosed': 8, 'originalPagesPreserved': len(original), 'desktopStateRestored': True}, 'gesture fixture did not restore the exact original room bank and pages')
    return facts
