#!/usr/bin/env python3
"""Independent installed65 wheel lifetime, live Nora and OS pixel reader.

User32 posts ordinary wheel deltas; quiet detection is not physical finger release.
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


E = load('mouse665-windows-owner-evidence.py')
F = load('mouse665-windows-fullscreen-evidence.py')
P = load('mouse-631-acceptance.py')
W = load('mouse665-windows-owner-pixels.py')
need, number, read = E.need, E.number, E.read
rectangle, inside = F.rectangle, F.inside
CAPTURES = ('wheel-grid', 'nora', 'nora-wheel')
LABELS = {'wheel-grid': ('#tabstrip', '#desktops-button'),
          'nora': ('#desktop-tray .desktop-list',), 'nora-wheel': ('#desktop-tray .desktop-list',)}


def interval(value, first, last, label):
    need(number(value) and first <= value <= last, label + ' lies outside its actual process interval')


def image(directory, filename, expected_hash, size=None):
    need(re.fullmatch(r'mouse665-gestures-(?:wheel-grid|nora|nora-wheel)(?:-display|-shell)?\.png', filename or ''), 'owned gesture PNG name required')
    raw = E.regular(directory, filename, 16 * 1024**2).read_bytes()
    need(E.sha(raw) == expected_hash, 'gesture PNG bytes differ from their recorded SHA256')
    result = P.decode_png(raw)
    if size is not None:
        need({key: result[key] for key in ('width', 'height')} == size, 'actual gesture PNG dimensions differ')
    return result


def shell_pixels(directory, capture, native, labels):
    """Recompute every opaque pixel in each measured shell region, not probes."""
    shell, content, mapping = capture.get('shell', {}), capture['contentBounds'], capture['mapping']
    need(shell.get('filename') == capture['filename'][:-4] + '-shell.png' and shell.get('source') in ('User32.GetDC(hwnd)/GDI.BitBlt(SRCCOPY)', 'User32.PrintWindow(hwnd,PW_RENDERFULLCONTENT)/client crop'), 'actual shell readback required')
    reference = image(directory, shell['filename'], shell.get('sha256'))
    W.window_reference({**capture,'shell':{**shell,'pixelSize':{'width':reference['width'],'height':reference['height']}}},capture['pid'],lambda name:E.regular(directory,name,32*1024**2).read_bytes())
    need(shell['window']['hwnd']==capture['window']['hwnd'],'native shell and OS readback belong to different HWNDs')
    sx, sy = reference['width'] / content['width'], reference['height'] / content['height']
    regions, background = shell.get('regions'), shell.get('background', {})
    need(isinstance(regions, list) and [item.get('label') for item in regions] == list(labels), 'exact grid controls/Nora regions must be observed')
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
        minimum_width, minimum_height = (64, 16) if label == '#tabstrip' else (20, 12) if label == '#desktops-button' else (12, 8) if label == 'current Nora heading' else (300, 60)
        need(box['width'] >= minimum_width and box['height'] >= minimum_height, 'gesture shell proof covers a trivial rectangle')
        compared, expected_colors, actual_colors = 0, set(), set()
        for expected, actual in scan(box, 1):
            compared += 1
            need(P.close_rgba(expected, actual, 2), 'actual OS pixels differ from current grid controls/Nora readback')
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
         and row.get('backend') == 'desktopCapturer', 'actual installed native gesture capture required')
    interval(row.get('startedAt'), facts['startedAt'], facts['completedAt'], 'capture start')
    interval(row.get('capturedAt'), row['startedAt'], facts['completedAt'], 'actual OS acquisition')
    W.native_capture(row, facts['pid'])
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


def inputs(facts):
    values = facts.get('nativeInputs'); pages = {page['id']: page for page in facts['initialPages']}
    need(isinstance(values, list) and 25 <= len(values) <= 300, 'complete actual gesture native input ledger required')
    previous, window = facts['startedAt'], None
    for row in values:
        need(row.get('source') == 'User32' and row.get('pid') == facts['pid'] and row.get('posted') is True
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
            need(row.get('action') == 'wheel' and row.get('phaseSource') == 'none' and row.get('physical') is False
                 and all(type(row.get(key)) is int and abs(row[key]) <= 1200 for key in ('deltaX', 'deltaY'))
                 and (row['deltaX'] == 0) != (row['deltaY'] == 0), 'bounded ordinary User32 wheel required; physical phases cannot be invented')
            receipt = row.get('nativeReceipt', {}); request = receipt.get('request', {}); target = request.get('owner', {})
            need(receipt.get('schema') == 1 and receipt.get('source') == 'User32 SendInput mouse wheel' and receipt.get('physical') is False
                 and receipt.get('phaseSource') == 'none' and receipt.get('sent') == 1 and request.get('schema') == 1
                 and request.get('deltaX') == row['deltaX'] and request.get('deltaY') == row['deltaY']
                 and target.get('schema') == 1 and target.get('pid') == facts['pid']
                 and type(target.get('hwnd')) is str and re.fullmatch(r'[1-9][0-9]*', target['hwnd'])
                 and receipt.get('cursor') == request.get('point'), 'native wheel is missing its independently owned driver receipt')
            physical = rectangle(target.get('clientBounds'))
            need(all(type(value) is int for value in physical.values()), 'actual physical client pixels required')
            for axis, extent in (('x', 'width'), ('y', 'height')):
                scale = physical[extent] / content[extent]
                need(.5 <= scale <= 4 and request['point'].get(axis) == math.floor(physical[axis] + (row['point'][axis] - content[axis]) * scale + .5),
                     'User32 input point differs from the original owned client coordinate')
            interval(receipt.get('postedAt'), row['at'], row['observedAt'], 'actual SendInput posting')
            interval(receipt.get('completedAt'), receipt['postedAt'], row['observedAt'], 'actual SendInput completion')
            observations = receipt.get('observations', {})
            need(set(observations) == {'before', 'beforePost', 'after'}, 'wheel omitted a native ownership observation')
            for value in observations.values(): W.wheel_observation(value, facts['pid'], target['hwnd'], physical)
            if window is None: window = target['hwnd']
            need(target['hwnd'] == window, 'native wheel crossed into another HWND')
    return values


def pages(before, after):
    need(isinstance(before, list) and isinstance(after, list) and len(before) == len(after) == 8
         and len({item.get('id') for item in before}) == len({item.get('webContentsId') for item in before}) == 8
         and [item.get('index') for item in before] == list(range(1, 9)), 'eight distinct actual documents in two rooms required')
    for old, new in zip(before, after):
        P.verify_identity(old, new)
        need(isinstance(old.get('viewport'), dict) and all(number(old['viewport'].get(key)) and old['viewport'][key] > 0 for key in ('width', 'height'))
             and new.get('viewport') == old['viewport'], 'live document viewport changed during an overlay or gesture')


def paired_clock(clock, facts, owner=None):
    # Date.now() and performance.timeOrigin + now() are distinct clocks. Bind
    # their actual synchronous readings to this document's observed anchor;
    # never assume their epoch estimates are equal or invent a fixed offset.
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
    # Date.now reports integer milliseconds, and its read occurred somewhere
    # inside the measured monotonic bracket. Compare those offset intervals,
    # not one chosen endpoint; a bounded scheduler pause is not clock drift.
    def offsets(value):
        return value['wallAt'] - value['performanceAfter'], value['wallAt'] + 1 - value['performanceBefore']
    first, last = offsets(anchor), offsets(clock)
    need(clock['performanceBefore'] >= anchor['performanceAfter']
         and max(first[0], last[0]) - min(first[1], last[1]) <= 5,
         'renderer clock drift or ordering differs from its observed document anchor')
    return clock


def ui_clock(ui, facts, owner=None):
    clock = paired_clock(ui.get('clock'), facts, owner)
    need(type(ui.get('at')) is int and ui['at'] == clock['wallAt'] and number(ui.get('performanceNow')) and ui['performanceNow'] == clock['performanceAfter']
         and number(ui.get('timeOrigin')) and ui['timeOrigin'] == clock['timeOrigin'], 'renderer observation differs from its actual clock readings')


def snapshot(value, facts, room, clock_owner=None):
    need(isinstance(value, dict), 'actual gesture snapshot missing')
    pages(facts['initialPages'], value.get('pages'))
    native, ui = value.get('native', {}), value.get('ui', {}); ui_clock(ui, facts, clock_owner); no_gesture_preview(ui)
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


def no_gesture_preview(ui):
    need(isinstance(ui, dict) and ui.get('held') is False
         and all(key in ui and ui[key] is None for key in ('feedback', 'hud', 'peek')),
         'direct room input mounted or retained gesture feedback or omitted the actual DOM observation')


def direct_grid(value, room):
    ui, native = value.get('ui', {}), value.get('native', {})
    no_gesture_preview(ui)
    need(ui.get('desktop') == room and ui.get('private') is False and ui.get('overlay') is False
         and ui.get('nora', {}).get('open') is False and ui.get('room', {}).get('mode') == 'grid'
         and ui['room'].get('switching') is False and ui.get('gesture', {}).get('running') is False
         and native.get('shellLast') is False and native.get('order', [])[:1] == ['shell'],
         'direct room input must leave the live grid above the shell without an overlay')


def direct_result(ui, request, origin, destination, source, direction):
    packet = request.get('packet', {})
    need(isinstance(packet.get('id'), str) and packet['id'] and packet.get('from') == origin and packet.get('to') == destination
         and packet.get('source') == source and packet.get('direction') == direction
         and 'returnToGrid' not in packet and 'classicTabId' not in packet
         and exact_value(ui.get('gesture', {}).get('lastResult'), {'id': packet['id'], 'from': origin, 'to': destination, 'completed': True}),
         'actual room selection is not the single completed direct request')
    return packet


def live_slide(slide, before, after, direction):
    need(slide.get('strategy') == 'live' and slide.get('phase') == 'complete' and slide.get('presented') is True
         and all(slide.get(key) is False for key in ('decoded', 'animated', 'borrowedHold'))
         and type(slide.get('direction')) is int and slide['direction'] == direction
         and type(slide.get('snapshotCaptures')) is int and slide['snapshotCaptures'] == 0
         and type(slide.get('layoutCalls')) is int and slide['layoutCalls'] == 1
         and all(number(slide.get(key)) for key in ('startedAt', 'selectedAt', 'layoutAt'))
         and before['performanceNow'] <= slide['startedAt'] <= slide['selectedAt'] <= slide['layoutAt'] <= after['performanceNow'],
         'room change must present live views in one layout without a snapshot or borrowed overlay')


def direct_delivery(facts, gesture):
    deliveries = gesture.get('delivery')
    need(isinstance(deliveries, list) and len(deliveries) == 8, 'all eight actual page wheel ledgers required')
    before, first_input, first, stopped = gesture['before']['ui'], gesture['small'], gesture['first']['ui'], gesture['streamStoppedAt']
    quiet = gesture.get('quietBefore', {}); ui_clock(quiet, facts); no_gesture_preview(quiet)
    need(quiet['desktop'] == facts['rooms'][0] and gesture['calibration']['at'] + 280 < quiet['at'] <= first_input['at'],
         'page calibration and new wheel burst were not separated by quiet')
    movements = []
    for page, delivery in zip(facts['initialPages'], deliveries):
        need(delivery.get('tabId') == page['id'] and all(exact_value(delivery.get(k), page[k]) for k in ('webContentsId', 'identity', 'timeOrigin'))
             and isinstance(delivery.get('events'), list) and len(delivery['events']) <= 300,
             'actual delivered wheel events belong to another live page')
        events = delivery['events']; previous = facts['startedAt']
        interval(delivery.get('at'), stopped + 280, gesture['released']['ui']['at'], 'actual page quiet observation')
        for event in events:
            interval(event.get('at'), previous, delivery['at'] - 280, 'trusted page wheel before quiet'); previous = event['at']
            if previous < before['at']: continue
            need(event.get('trusted') is True and number(event.get('deltaX')) and event['deltaX'] != 0
                 and number(event.get('deltaY')) and event['deltaY'] == 0 and type(event.get('deltaMode')) is int and event['deltaMode'] in (0, 1, 2),
                 'page wheel direction, raw delta or trust was lost')
            if previous >= first_input['at']:
                need(event['deltaX'] > 0, 'the continuing trusted page wheel changed direction')
                movements.append(previous)
    events = deliveries[0]['events']
    need(len(events) >= 3 and exact_value(events[0], gesture['calibration']) and exact_value(events[1], gesture.get('firstEvent'))
         and events[1].get('target') == 'gesture-pad' and first_input['at'] <= events[1]['at'] <= first['at']
         and any(event.get('target') == 'gesture-pad' and event['deltaX'] > 0 for event in events[2:]),
         'original page did not receive its actual trusted below-threshold and continuing movement')
    need(len(movements) >= 2 and max(movements) >= first['at'], 'selection lacks a continuing trusted wheel on a live page')
    released, at700, after = gesture['released']['ui'], gesture['at700'], gesture['after']['ui']
    need(released['at'] >= max(stopped, max(movements)) + 280 and 650 <= at700['at'] - released['at'] <= 850
         and at700.get('desktop') == released['desktop'] and 1000 <= after['at'] - released['at'] <= 1400,
         'quiet and later observations do not span the original one-second feedback interval')
    no_gesture_preview(at700)


def button_delivery(facts, button):
    quiet = button.get('quiet', {}); ui_clock(quiet, facts); no_gesture_preview(quiet)
    events, observer = button.get('events'), button.get('observation', {})
    need(type(events) is list and len(events) == 2 and exact_value(events[0], button.get('calibration'))
         and exact_value(observer.get('events'), events) and observer.get('active') is False
         and observer.get('capture') is True and observer.get('passive') is True and observer.get('total') == 2
         and observer.get('dropped') == 0 and 'observationError' not in button,
         'closed button must observe exactly one calibration and one actual native wheel')
    owner = facts['singleViewReturns']['controlOwner']
    for event, action in zip(events, (button['calibrationInput'], button['input'])):
        need(action.get('action') == 'wheel' and action.get('selector') == '#desktops-button' and action.get('webContentsId') == owner['webContentsId']
             and action.get('tabId') is None and action['deltaX'] == 0 and event.get('trusted') is True
             and event.get('target') == 'desktops-button' and event.get('deltaX') == 0 and number(event.get('deltaY')) and event['deltaY'] != 0
             and type(event.get('deltaMode')) is int and event['deltaMode'] in (0, 1, 2)
             and all(number(event.get(key)) and abs(event[key] - action['clientPoint'][axis]) <= 2 for key, axis in (('clientX', 'x'), ('clientY', 'y'))),
             'closed picker wheel lost its actual User32 owner or trusted hit point')
        interval(event.get('at'), action['at'], button['after']['ui']['at'], 'closed picker trusted wheel')
    need(button['calibrationInput']['deltaY'] == 2 and button['input']['deltaY'] * events[0]['deltaY'] < 0 and events[1]['deltaY'] < 0
         and quiet.get('desktop') == facts['rooms'][1] and button['before']['ui']['at'] <= button['calibrationInput']['at']
         and events[0]['at'] + 280 < quiet['at'] <= button['input']['at'],
         'closed picker did not wait for calibration quiet and turn back toward the preceding room')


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
    ui_clock(value, facts); no_gesture_preview(value)
    room, before = value.get('room', {}), saved.get('room', {})
    need(value.get('desktop') == saved.get('desktop') == room.get('desktopId') and value.get('private') is False
         and room.get('switching') is False and value.get('nora', {}).get('open') is False and value.get('overlay') is False,
         'single-grid observation left the settled normal origin room')
    for key in ('desktopId', 'tree', 'slots', 'pinnedPanes', 'tabOrder', 'active', 'focusPane', 'focusAI'):
        need(key in room and key in before and exact_value(room[key], before[key]), 'single-grid saved room changed: ' + key)
    need(room.get('classicTabId') == classic and room.get('mode') == ('classic' if classic else 'grid'), 'single-grid classic/view-mode precondition differs')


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


def single_target_binding(row, action, target, pre, owner):
    need(isinstance(target, dict) and set(target) == {'selector', 'tabId', 'webContentsId', 'contentBounds', 'viewOffset', 'zoom', 'clientPoint', 'point'}
         and exact_value(target, {key: action[key] for key in target}) and exact_value(pre.get('target'), target),
         'single-grid remeasured target differs from the original native input')
    native = pre.get('native', {})
    order, pages = native.get('order'), native.get('pages')
    need(exact_value(target['contentBounds'], native.get('content')) and native.get('shellLast') is False and native.get('shellVisible') is True
         and type(order) is list and order[:1] == ['shell'] and order.count('shell') == 1 and all(type(item) is str for item in order)
         and type(pages) is list and len(pages) == 8 and all(type(page.get('tabId')) is str for page in pages)
         and sorted(item for item in order[1:] if item != 'other') == sorted(page['tabId'] for page in pages if page.get('attached') is True),
         'single-grid pre-post geometry lost the normal shell and attached page order')
    content = native['content']
    x, y = (target['point'][axis] - content[axis] for axis in ('x', 'y'))
    need(0 <= x < content['width'] and 0 <= y < content['height'], 'single-grid input outside the native client')
    def contains(box):
        rectangle(box)
        return box['x'] <= x < box['x'] + box['width'] and box['y'] <= y < box['y'] + box['height']
    others = native.get('others')
    need(type(others) is list and len(others) == order.count('other') and all(type(view) is dict
         and type(view.get('visible')) is bool and (not view['visible'] or not contains(view.get('bounds'))) for view in others),
         'an untracked native view covers the wheel point or is missing')
    hits = [page['tabId'] for page in pages if page.get('attached') and page.get('visible') and page.get('parentVisible')
            and contains(page.get('actualBounds')) and (page.get('parentBounds') is None or contains(page['parentBounds']))]
    need(hits == ([row['classicTabId']] if row['surface'] == 'page' else []), 'actual wheel point does not expose only its intended view')
    if row['surface'] == 'page':
        selected = next((value for value in native.get('pages', []) if value.get('tabId') == row['classicTabId']), {})
        need(target['selector'] == '#gesture-pad' and target['tabId'] == row['classicTabId']
             and type(target['webContentsId']) is int and target['webContentsId'] == selected.get('webContentsId')
             and all(selected.get(key) is True for key in ('visible', 'parentVisible', 'cachedVisible', 'attached'))
             and exact_value(target['viewOffset'], selected.get('actualBounds')), 'single-grid actual pre-post native Page bounds differ from the User32 point')
    else:
        control = pre.get('control', {})
        need(row['surface'] == 'control' and target['selector'] == '#desktops-button' and target['tabId'] is None
             and type(target['webContentsId']) is int and target['webContentsId'] == owner['webContentsId']
             and exact_value(target['viewOffset'], {'x': 0, 'y': 0}), 'single-grid control post left its actual shell owner')
        need(control.get('source') == 'actual shell DOM hit test' and control.get('selector') == target['selector']
             and type(control.get('webContentsId')) is int and control['webContentsId'] == owner['webContentsId']
             and exact_value(control.get('timeOrigin'), owner['timeOrigin']) and exact_value(control.get('point'), target['clientPoint'])
             and all(control.get(key) is True for key in ('enabled', 'visible', 'hitOwned')), 'single-grid control lacks its fresh actual button hit and renderer generation')
        bounds = rectangle(control.get('bounds')); point = target['clientPoint']
        need(all(number(point.get(axis)) and bounds[axis] <= point[axis] < bounds[axis] + bounds[extent] for axis, extent in (('x', 'width'), ('y', 'height'))),
             'single-grid control native point is outside the measured button')
        interval(control.get('at'), pre['at'], action['at'], 'actual pre-post control hit observation')


def single_view_returns(facts, native_inputs):
    proof = facts.get('singleViewReturns', {}); scope = proof.get('scope', {})
    need(type(proof.get('schema')) is int and proof['schema'] == 1 and proof.get('complete') is True and proof.get('phaseSource') == 'wheel-quiet'
         and proof.get('physicalReleaseObserved') is False and type(proof.get('quietMs')) is int and proof['quietMs'] == 280,
         'mandatory actual single-view-to-same-room-grid wheel proof missing')
    need(scope.get('platform') == 'win32' and scope.get('version') == '6.0.65' and type(scope.get('pid')) is int and scope['pid'] == facts['pid']
         and type(scope.get('shellWebContentsId')) is int and scope['shellWebContentsId'] > 0, 'single-grid actual process/shell scope differs')
    rows, requests = proof.get('cases'), facts.get('swipeRequests')
    need(isinstance(rows, list) and len(rows) == 4 and [row.get('inputDirection') for row in rows] == ['left', 'right', 'up', 'down'],
         'both page-horizontal and supported control-vertical directions are mandatory')
    control = proof.get('controlOwner', {})
    need(type(control.get('webContentsId')) is int and control['webContentsId'] == scope['shellWebContentsId']
         and control.get('identity') == 'shell:' + str(scope['shellWebContentsId']) and number(control.get('timeOrigin')) and control['timeOrigin'] > 0,
         'single-grid control observer lost its actual shell owner')
    need(proof.get('controlObserverRemoved') is True and 'controlObserverRemovalError' not in proof, 'single-grid diagnostic control observer was not removed')
    control_count = 0
    need(isinstance(requests, list) and 4 <= len(requests) <= 512, 'actual main-process swipe request ledger missing')
    observations, consumed, previous_end, previous_input_end, previous_request_end = [proof.get('before')], set(), facts['startedAt'], 0, 0
    original = single_native(proof['before'], facts, scope)
    anchors = facts['initialPages'] + facts['originalPages']
    need(len(anchors) == len(original) and {row['id'] for row in anchors} == set(original), 'single-grid native map omits original or fixture pages')
    for page in anchors:
        need(type(page.get('webContentsId')) is int and page['webContentsId'] > 0 and type(page.get('navigationEpoch')) is int and page['navigationEpoch'] >= 0, 'single-grid original identity anchor is not an integer')
        old = original[page['id']]
        need(all(exact_value(old[key], page[key]) for key in ('webContentsId', 'url', 'navigationEpoch')), 'single-grid original native map differs from its actual page anchor')

    def acknowledge(ack, action, owner, count, calibration=False):
        need(isinstance(ack, dict) and 'tabId' in ack and ack['tabId'] == owner['id'] and type(ack.get('webContentsId')) is int and ack['webContentsId'] == owner['webContentsId']
             and ack.get('identity') == owner['identity'] and exact_value(ack.get('timeOrigin'), owner['timeOrigin'])
             and type(ack.get('start')) is int and ack['start'] == count and type(ack.get('count')) is int and ack['count'] == count + 1,
             'single-grid trusted event belongs to another live document or counter')
        interval(ack.get('at'), action['at'], facts['completedAt'], 'actual wheel acknowledgement')
        events = ack.get('events'); need(isinstance(events, list) and len(events) == 1, 'single-grid native post did not reach exactly one original target event')
        event = events[0]
        need(event.get('trusted') is True and event.get('target') == event_target and number(event.get(delta_key)) and event[delta_key] != 0
             and type(event.get('deltaMode')) is int and event['deltaMode'] in (0, 1, 2) and number(event.get(other_delta)) and event[other_delta] == 0,
             'single-grid wheel was untrusted, changed axis or missed its actual target')
        if surface == 'control':
            need(all(number(event.get(key)) and abs(event[key] - action['clientPoint'][point_key]) <= 2 for key, point_key in (('clientX', 'x'), ('clientY', 'y'))),
                 'single-grid trusted control event missed its measured native point')
        interval(event.get('at'), action['at'], ack['at'], 'trusted wheel event')
        return event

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
        event_target = 'gesture-pad' if surface == 'page' else 'desktops-button'
        origin, neighbor = facts['rooms'][index], facts['rooms'][1-index]; page = facts['initialPages'][index*4]; visible = [value['id'] for value in facts['initialPages'][index*4:index*4+4]]
        owner = page if surface == 'page' else {**control, 'id': None}
        need(row.get('axis') == axis and row.get('surface') == surface and row.get('direction') == direction, 'single-grid input direction, surface or typed axis differs')
        need(row.get('originRoom') == origin and row.get('adjacentRoom') == neighbor and row.get('classicTabId') == page['id']
             and row.get('complete') is True and row.get('stage') == 'complete', 'single-grid direction lacks an actual available counterfactual neighbor or completed own case')
        interval(row.get('startedAt'), previous_end, facts['completedAt'], 'single-grid case start'); interval(row.get('completedAt'), row['startedAt'], facts['completedAt'], 'single-grid case completion'); previous_end = row['completedAt']
        baseline, before, returned, after = (row.get(key, {}) for key in ('baseline', 'before', 'returned', 'after')); saved = baseline.get('ui', {})
        need(exact_value(control['timeOrigin'], saved.get('timeOrigin')), 'single-grid control observer is from another renderer generation')
        room = saved.get('room', {}); slots = room.get('slots'); order = room.get('tabOrder')
        preset_four = {'axis': 'x', 'ratio': .5, 'a': {'axis': 'y', 'ratio': .5, 'a': {'id': 'p1'}, 'b': {'id': 'p2'}},
                       'b': {'axis': 'y', 'ratio': .5, 'a': {'id': 'p3'}, 'b': {'id': 'p4'}}}
        need(exact_value(room.get('tree'), preset_four) and isinstance(slots, dict) and list(slots) == ['p1', 'p2', 'p3', 'p4'] and list(slots.values()) == visible
             and room.get('pinnedPanes') == {} and room.get('active') in slots and isinstance(order, list) and len(set(order)) == len(order)
             and set(order) == set(visible) and room.get('focusPane') == '' and room.get('focusAI') is False and saved.get('desktop') == origin,
             'single-grid baseline is not the saved four-page room arrangement')
        observed(baseline, saved, '', visible); snapshot({'native': baseline['native'], 'pages': baseline['pages'], 'ui': saved}, facts, origin)
        observed(before, saved, page['id'], [page['id']]); observed(returned, saved, '', visible); observed(after, saved, '', visible)
        for value in (returned, after):
            need(exact_value(value['native']['pages'], baseline['native']['pages']), 'single-grid did not restore the actual saved native view geometry')
            pages(baseline['pages'], value['pages'])
        entry, context = row.get('entry', {}), row.get('entry', {}).get('context', {})
        need(entry.get('shown') is True and context.get('accepted') is True, 'single-grid production classic entry or awaited context ACK missing')
        interval(entry.get('requestedAt'), baseline['completedAt'], before['startedAt'], 'actual classic entry')
        interval(context.get('startedAt'), entry['requestedAt'], context.get('completedAt', -1), 'actual classic context submission')
        interval(context.get('completedAt'), context['startedAt'], before['startedAt'], 'actual classic context acknowledgement')
        single_views(entry.get('native'), before['pages'], [page['id']])
        calibration = row.get('calibration', {}); calibration_index = calibration.get('inputIndex')
        need(type(calibration_index) is int and calibration_index == previous_input_end and calibration_index < len(native_inputs)
             and calibration_index not in consumed, 'single-grid calibration must continue the complete native input prefix'); consumed.add(calibration_index)
        action = native_inputs[calibration_index]
        need(action.get('action') == 'wheel' and action.get('tabId') == owner['id'] and action.get('selector') == ('#gesture-pad' if surface == 'page' else '#desktops-button')
             and action[delta_key] == 2 and action[other_delta] == 0, 'single-grid calibration is not the original owned User32 axis post')
        cal_pre = calibration.get('preInput', {})
        need(exact_value(cal_pre.get('native', {}).get('pages'), baseline['native']['pages']), 'single-grid calibration is outside the actual saved grid')
        interval(cal_pre.get('at'), row['startedAt'], action['at'], 'single-grid calibration target observation')
        single_target_binding(row, action, calibration.get('target'), cal_pre, control)
        observations.append(cal_pre.get('retention')); need(cal_pre['retention']['activeRoom'] == origin, 'single-grid calibration changed its actual room')
        count = calibration.get('beforeCount'); need(type(count) is int and count >= 0, 'single-grid original diagnostic counter missing')
        if surface == 'control': need(count == control_count, 'single-grid control observer skipped an original trusted wheel event')
        sample = acknowledge(calibration.get('ack'), action, owner, count, True); count += 1
        ui_clock(calibration.get('quiet', {}), facts)
        no_gesture_preview(calibration['quiet'])
        need(calibration['quiet']['at'] - sample['at'] > 280
             and calibration['quiet']['at'] <= baseline['startedAt'], 'single-grid calibration did not finish before the measured precondition')
        posts = row.get('posts'); need(isinstance(posts, list) and 10 <= len(posts) <= 48, 'single-grid actual continuous native input ledger missing')
        need([post.get('index') for post in posts] == list(range(calibration_index+1, calibration_index+1+len(posts))), 'single-grid input positions were skipped or reordered')
        last_at, tail, delta, native_grid_seen, request_end = None, [], None, False, row.get('requestsEnd')
        request_start = row.get('requestsStart')
        need(type(request_start) is int and type(request_end) is int and request_start == previous_request_end < request_end <= len(requests)
             and request_end == request_start + 1, 'single-grid must own exactly one original main-process request'); previous_request_end = request_end
        request = requests[request_start]; packet = request.get('packet', {})
        need(exact_value(row.get('request'), packet) and isinstance(packet.get('id'), str) and packet['id'] and packet.get('source') == 'trusted-wheel'
             and packet.get('surface') == surface and packet.get('direction') == row['direction'] and packet.get('from') == packet.get('to') == origin
             and packet.get('returnToGrid') is True and packet.get('classicTabId') == page['id'] and packet.get('tabId') == (page['id'] if surface == 'page' else ''), 'single-grid main request selected a neighbor or another page')
        gesture = packet.get('gesture', {})
        need(gesture.get('direction') == row['direction'] and gesture.get('axis') == axis and type(gesture.get('count')) is int and gesture['count'] >= (2 if axis == 'x' else 1)
             and number(gesture.get('distance')) and gesture['distance'] >= (112 if axis == 'x' else 64), 'single-grid request lacks the actual recognizer threshold')
        for post_number, post in enumerate(posts):
            position = post.get('index'); need(type(position) is int and position not in consumed, 'single-grid native input reused or changed integer type'); consumed.add(position); action = native_inputs[position]
            need(action.get('tabId') == owner['id'] and action.get('action') == 'wheel' and action[other_delta] == 0 and action['phaseSource'] == 'none' and action['physical'] is False, 'single-grid tail left its actual User32 target')
            target = post.get('target', {})
            pre = post.get('preInput', {}); native_before = pre.get('native', {}); before_rows = native_before.get('pages', [])
            is_classic, is_grid = exact_value(before_rows, before['native']['pages']), exact_value(before_rows, baseline['native']['pages'])
            need(is_classic or is_grid, 'single-grid input is not bound to an actual classic or restored native layout')
            need((post_number != 0 or is_classic) and (not native_grid_seen or is_grid), 'single-grid input skipped classic or reverted after a native grid return')
            native_grid_seen = native_grid_seen or is_grid
            visible_before = [item['tabId'] for item in before_rows if item['visible'] and item['parentVisible'] and item['cachedVisible'] and item['attached']]
            single_views(native_before, before['pages'], visible_before)
            need(page['id'] in visible_before, 'single-grid selected classic document is no longer visible')
            single_target_binding(row, action, target, pre, control)
            interval(pre.get('at'), row['startedAt'], action['at'], 'single-grid pre-post native target observation')
            observations.append(pre.get('retention')); need(pre['retention']['activeRoom'] == origin, 'single-grid pre-post actual bank owner changed')
            event = acknowledge(post.get('ack'), action, owner, count); count += 1
            need((1 if row['direction'] == 'left' else -1) * event[delta_key] > 0, 'single-grid native wheel did not exercise its stated input direction')
            if last_at is None:
                need(action['at'] >= before['completedAt'], 'single-grid native input preceded the one-view/context precondition'); delta = action[delta_key]
            else:
                need(0 <= event['at'] - last_at <= 280 and action[delta_key] == delta, 'single-grid tail is a fresh, reversed or interrupted gesture')
            last_at = event['at']; observations.append(post.get('retention'))
            need(post.get('bankActive') == origin and post['retention']['activeRoom'] == origin, 'single-grid actual room bank moved during the continuing input')
            state = post.get('state', {}); classic = state.get('room', {}).get('classicTabId'); need(classic in ('', page['id']), 'single-grid tail selected another classic page')
            single_room(state, saved, facts, classic); need(state['at'] >= post['ack']['at'], 'single-grid state predates its actual event ACK')
            if exact_value(post.get('native', {}).get('pages'), baseline['native']['pages']): native_grid_seen = True
            need(type(post.get('requestsEnd')) is int and request_start <= post['requestsEnd'] <= request_end, 'single-grid tail dispatched another room request')
            need('afterReturn' not in post or post['afterReturn'] is True, 'single-grid returned-tail marker changed its actual boolean type')
            if post.get('afterReturn') is True:
                need(classic == '' and event['at'] >= returned['ui']['at'], 'single-grid tail was counted before the actual restored-grid acknowledgement')
                single_views(post.get('native'), before['pages'], visible)
                need(exact_value(post['native']['pages'], baseline['native']['pages']), 'single-grid continuing input changed the restored native grid')
                tail.append(event['at'])
            else:
                need(not tail, 'single-grid returned tail reverted to its pre-return state')
        need(len(tail) >= 8 and tail[-1] - tail[0] >= 560, 'single-grid lacks continuing trusted wheel input beyond the return')
        previous_input_end = calibration_index + 1 + len(posts)
        interval(request.get('at'), native_inputs[posts[0]['index']]['at'], returned['ui']['at'], 'actual main single-grid request')
        interval(row.get('streamStoppedAt'), posts[-1]['ack']['at'], facts['completedAt'], 'single-grid input stream stops')
        for value in (returned, after):
            result = value['ui'].get('gesture', {}).get('lastResult', {})
            need(result.get('id') == packet['id'] and result.get('from') == result.get('to') == origin
                 and result.get('completed') is False and result.get('returnedToGrid') is True, 'single-grid renderer/main completion ACK missing or changed')
        need(returned.get('complete') is True, 'single-grid return observation did not complete')
        quiet, ack = row.get('quiet', {}), row.get('quiet', {}).get('ack', {})
        need('tabId' in ack and ack['tabId'] == owner['id'] and type(ack.get('webContentsId')) is int and ack['webContentsId'] == owner['webContentsId']
             and ack.get('identity') == owner['identity'] and exact_value(ack.get('timeOrigin'), owner['timeOrigin'])
             and type(ack.get('start')) is int and type(ack.get('count')) is int and ack['start'] == ack['count'] == count and ack.get('events') == [],
             'single-grid quiet window lost its original document or hid later wheel events')
        if surface == 'control': control_count = count
        interval(ack.get('at'), row['streamStoppedAt'], quiet.get('observedAt', -1), 'actual final wheel observation')
        need(ack['at'] - last_at >= 280 and quiet['observedAt'] <= after['startedAt'] <= after['completedAt'] <= row['completedAt'], 'single-grid final snapshot preceded observed wheel quiet')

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
    need(proof['completedAt'] <= facts.get('pageGesture', {}).get('before', {}).get('ui', {}).get('at', -1), 'the unchanged grid-to-neighbor proof must follow all four single-grid cases')
    need(type(proof.get('inputBegin')) is int and proof['inputBegin'] == 0 and type(proof.get('inputEnd')) is int and proof['inputEnd'] == previous_input_end,
         'single-grid observed input range differs from its complete prefix')
    need(consumed == set(range(previous_input_end)), 'single-grid must account for every native input before the retained original gesture')
    # The original 25-row minimum applied to the old gesture scenario itself.
    # Its new prefix cannot satisfy that floor or conceal the old first input.
    need(len(native_inputs) - previous_input_end >= 25, 'retained original gesture input suffix must preserve its 25-row minimum')
    old_gesture = facts.get('pageGesture', {}); first_old = native_inputs[previous_input_end]
    need(exact_value(first_old, old_gesture.get('calibrationInput')) and first_old.get('action') == 'wheel'
         and first_old.get('tabId') == facts['initialPages'][0]['id'] and first_old.get('deltaX') == 2 and first_old.get('deltaY') == 0,
         'retained original gesture suffix must start with its actual first grid calibration')
    interval(first_old.get('at'), old_gesture['before']['ui']['at'], facts['completedAt'], 'retained original grid calibration')
    for request in requests[previous_request_end:]:
        interval(request.get('at'), first_old['at'], facts['completedAt'], 'retained post-prefix swipe request')
    return proof


def complete_input_partition(facts, native_inputs):
    proof, gesture = facts['singleViewReturns'], facts.get('pageGesture', {})
    partition = facts.get('inputPartition', {})
    need(type(partition.get('schema')) is int and partition['schema'] == 1 and partition.get('complete') is True
         and type(partition.get('begin')) is int and partition['begin'] == 0
         and type(partition.get('singleViewEnd')) is int and partition['singleViewEnd'] == proof['inputEnd']
         and type(gesture.get('inputBegin')) is int and gesture['inputBegin'] == proof['inputEnd']
         and type(partition.get('legacyBegin')) is int and partition['legacyBegin'] == gesture['inputBegin']
         and type(partition.get('end')) is int and partition['end'] == len(native_inputs), 'complete original native input partition missing or changed type')
    expected = []; position = 0
    for row in proof['cases']:
        need(row['calibration']['inputIndex'] == position, 'partition calibration skipped a native input')
        expected.append({'label': row['inputDirection'] + ':calibration', 'index': position}); position += 1
        for index, post in enumerate(row['posts']):
            need(type(post.get('index')) is int and post['index'] == position, 'partition case skipped or reused a native input')
            expected.append({'label': row['inputDirection'] + ':post:' + str(index), 'index': position}); position += 1
    need(position == proof['inputEnd'], 'partition prefix end differs from its actual cases')
    cadence = gesture.get('cadence')
    need(isinstance(cadence, list), 'partition lacks the retained original cadence')
    nora, wheel, lock, privacy = (facts.get(name, {}) for name in ('nora', 'noraWheel', 'lock', 'privacy'))
    suffix = [('page:calibration', gesture.get('calibrationInput')), ('page:first', gesture.get('small'))]
    suffix.extend(('page:cadence:' + str(index), row) for index, row in enumerate(cadence))
    button = facts.get('buttonGesture', {})
    suffix.extend([('button:calibration', button.get('calibrationInput')), ('button:input', button.get('input')),
                   ('nora:open', nora.get('click')), ('nora:close', nora.get('close')), ('nora-wheel:open', wheel.get('open')),
                   ('nora-wheel:calibration', wheel.get('calibrationInput')), ('nora-wheel:input', wheel.get('input')), ('nora-wheel:close', wheel.get('close')),
                   ('lock:wheel', lock.get('input')), ('privacy:open', privacy.get('open'))])
    for label, value in suffix:
        need(position < len(native_inputs) and isinstance(value, dict) and exact_value(value, native_inputs[position]),
             'original scenario input omitted, duplicated, shifted or hidden behind another owned input')
        if label in ('lock:wheel', 'privacy:open'):
            actual = lock if label == 'lock:wheel' else privacy
            need(type(actual.get('inputIndex')) is int and actual['inputIndex'] == position, 'retained lock/privacy input index changed')
        expected.append({'label': label, 'index': position}); position += 1
    need(position == len(native_inputs) and exact_value(partition.get('rows'), expected), 'native input partition did not consume the exact complete original sequence')
    return partition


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
        clock = paired_clock(row.get('clock'), facts)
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
    complete_clock = paired_clock(complete[-1].get('clock'), facts)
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
         and facts.get('platform') == 'win32' and facts.get('arch') == 'x64' and facts.get('actualInstalled') is True
         and facts.get('passed') is True and facts.get('pid') == owner['pid'] and owner.get('checks', {}).get('gestures') == facts,
         'raw gesture evidence differs from its actual installed owner process')
    interval(facts.get('startedAt'), owner['startedAt'], owner['completedAt'], 'gesture helper start')
    interval(facts.get('completedAt'), facts['startedAt'], min(owner['completedAt'], facts['startedAt'] + 240000), 'gesture helper completion')
    need(facts.get('phaseSource') == 'wheel-quiet' and facts.get('physicalReleaseObserved') is False
         and facts.get('limitations') == ['User32 posts ordinary wheel deltas without physical contact phases; quiet detection is not finger release',
         'Direct room changes have no gesture overlay; Nora alone displays cached room thumbnails',
         'Lock clearing dispatches the Electron lock-screen notification; it does not lock the CI desktop'], 'native fixture limitations must remain explicit')
    rooms = facts.get('rooms'); need(isinstance(rooms, list) and len(rooms) == len(set(rooms)) == 2 and all(isinstance(room, str) and room for room in rooms), 'two distinct adjacent fixture rooms required')
    pages(facts.get('initialPages'), facts.get('initialPages'))
    need([page['desk'] for page in facts['initialPages']] == [rooms[0]] * 4 + [rooms[1]] * 4
         and re.fullmatch(r'http://127\.0\.0\.1:[1-9][0-9]{0,4}', facts.get('fixtureOrigin', ''))
         and all(page['url'] == facts['fixtureOrigin'] + '/page/' + str(page['index']) + '/' for page in facts['initialPages']), 'eight live documents belong to another HTTP fixture or room')
    native_inputs = inputs(facts)
    home = facts.get('homeAccess', {})
    need(home.get('private') is False and home.get('configured') is False and home.get('panelAbsent') is True,
         'isolated normal profile must expose the native capability without enrolling or mounting Home access')
    interval(home.get('at'), facts['startedAt'], native_inputs[0]['at'], 'initial isolated Home access observation')
    single_view_returns(facts, native_inputs)
    complete_input_partition(facts, native_inputs)
    captures = facts.get('captures'); need(isinstance(captures, list) and len(captures) == 3, 'three actual grid/Nora OS captures required')
    by_capture = {name: verify_capture(directory, capture, facts, name) for name, capture in zip(CAPTURES, captures)}
    page_captures = facts.get('pageCaptures'); need(isinstance(page_captures, list) and len(page_captures) <= 256, 'bounded full guest-capture ledger required')
    previous = facts['startedAt']
    for capture in page_captures:
        interval(capture.get('at'), previous, facts['completedAt'], 'observed guest capture'); previous = capture['at']
        need(set(capture) == {'at', 'tabId', 'webContentsId'} and any(capture['tabId'] == page['id'] and capture['webContentsId'] == page['webContentsId'] for page in facts['initialPages'] + facts.get('originalPages', [])), 'capture observer used another guest document')
    gesture, nora, wheel = facts.get('pageGesture', {}), facts.get('nora', {}), facts.get('noraWheel', {})
    need(gesture.get('phaseSource') == 'wheel-quiet' and gesture.get('physicalReleaseObserved') is False, 'actual Windows gesture boundary differs')
    for label in ('before', 'first'): snapshot(gesture.get(label), facts, rooms[0])
    for label in ('selected', 'released', 'after'): snapshot(gesture.get(label), facts, rooms[1])
    continuing = gesture.get('continuing', {}); current = continuing.get('ui', {}).get('desktop')
    need(current in rooms, 'continuing native wheel selected another room'); snapshot(continuing, facts, current)
    ui_clock(gesture.get('at700', {}), facts)
    requests = facts['swipeRequests']
    need(len(requests) == 7 and len({r.get('packet', {}).get('id') for r in requests}) == 7
         and facts.get('feedbackEvents') == [] and facts.get('previewReads') == [],
         'four returns, one page switch, one button switch and one Nora switch must use seven unique requests without a preview')
    need(current == rooms[1] and continuing['ui']['at'] - gesture['first']['ui']['at'] >= 2400,
         'continuing native wheel did not remain in the adjacent room')
    for label in ('before', 'first', 'continuing', 'selected', 'released', 'after'):
        direct_grid(gesture[label], rooms[0] if label in ('before', 'first') else rooms[1])
    packet = direct_result(gesture['selected']['ui'], requests[4], rooms[0], rooms[1], 'trusted-wheel', 'left')
    for ui in (continuing['ui'], gesture['released']['ui'], gesture['at700'], gesture['after']['ui']):
        direct_result(ui, requests[4], rooms[0], rooms[1], 'trusted-wheel', 'left')
    live_slide(gesture.get('slide', {}), gesture['first']['ui'], continuing['ui'], 1)
    stroke = packet.get('gesture', {})
    need(packet.get('surface') == 'page' and packet.get('tabId') == facts['initialPages'][0]['id']
         and stroke.get('direction') == 'left' and stroke.get('axis') == 'x' and type(stroke.get('count')) is int
         and stroke['count'] >= 2 and number(stroke.get('distance')) and stroke['distance'] >= 112,
         'actual page movement did not cross the horizontal threshold on the active WebContents')
    cadence = gesture.get('cadence')
    need(isinstance(cadence, list) and 20 <= len(cadence) <= 250 and all(row in native_inputs for row in cadence)
         and cadence[0]['at'] <= continuing['ui']['at'] <= cadence[-1]['observedAt']
         and cadence[-1]['observedAt'] <= gesture.get('streamStoppedAt', 0), 'bounded actual continuing wheel cadence missing')
    positions = [native_inputs.index(row) for row in cadence]
    need(positions == list(range(positions[0], positions[0] + len(cadence))), 'continuous wheel stream skipped or reordered a native post')
    calibration, first_input, observed = gesture.get('calibrationInput', {}), gesture.get('small', {}), gesture.get('calibration', {})
    need(calibration in native_inputs and first_input in native_inputs and calibration.get('deltaX') == 2 and calibration.get('deltaY') == 0
         and observed.get('trusted') is True and observed.get('target') == 'gesture-pad' and number(observed.get('deltaX')) and observed['deltaX'] != 0
         and calibration['at'] <= observed.get('at', 0) <= first_input['at'], 'actual trusted horizontal wheel calibration missing')
    sign = 1 if observed['deltaX'] > 0 else -1
    need(first_input['deltaY'] == 0 and 1 <= sign * first_input['deltaX'] <= 1200 and all(row.get('deltaX') == first_input['deltaX'] and row.get('deltaY') == 0 for row in cadence),
         'continuous native cadence changed its calibrated direction or wheel units')
    need(first_input['at'] <= gesture['first']['ui']['at'] <= cadence[0]['at']
         and first_input['tabId'] == calibration['tabId'] and first_input['point'] == calibration['point']
         and all(row['point'] == first_input['point'] for row in cadence), 'direct selection left its actual initial wheel point')
    interval(requests[4]['at'], cadence[0]['at'], continuing['ui']['at'], 'main direct room request')
    direct_delivery(facts, gesture)
    button = facts.get('buttonGesture', {})
    for label, room in (('before', rooms[1]), ('after', rooms[0])):
        value = snapshot(button.get(label), facts, room); direct_grid(value, room)
    button_delivery(facts, button)
    need(gesture['after']['ui']['at'] <= button['before']['ui']['at'] <= button['after']['ui']['at'] <= nora['before']['ui']['at'],
         'closed picker button must return from the selected live room before Nora opens')
    packet = direct_result(button['after']['ui'], requests[5], rooms[1], rooms[0], 'trusted-wheel', 'right')
    interval(requests[5]['at'], button['input']['at'], button['after']['ui']['at'], 'actual closed picker request')
    stroke = packet.get('gesture', {})
    need(packet.get('surface') == 'control' and packet.get('tabId') == '' and stroke.get('direction') == 'right'
         and stroke.get('axis') == 'y' and type(stroke.get('count')) is int and stroke['count'] == 1
         and number(stroke.get('distance')) and stroke['distance'] >= 64, 'closed picker did not cross the actual control threshold')
    live_slide(button.get('slide', {}), button['before']['ui'], button['after']['ui'], -1)
    count = gesture.get('captureCountBefore')
    need(type(count) is int and count == nora.get('captureCountBefore') and 0 <= count <= len(page_captures)
         and all(row['at'] <= gesture['before']['ui']['at'] + 2 for row in page_captures[:count])
         and not any(gesture['before']['ui']['at'] <= row['at'] <= button['after']['ui']['at'] for row in page_captures),
         'direct wheel or button switch captured guest pages on the input path')
    preview = nora.get('preview', {})
    need(preview.get('room') == rooms[1], 'Nora did not present the adjacent cached room')
    interval(preview.get('at'), nora['opened']['ui']['at'], by_capture['nora']['startedAt'], 'decoded Nora thumbnail observation')
    cached, images = nora.get('cached'), preview.get('images')
    need(isinstance(cached, list) and isinstance(images, list) and len(cached) == len(images) == 4
         and {row.get('tabId') for row in cached} == {page['id'] for page in facts['initialPages'][4:]}, 'four actual cached adjacent-room frames required')
    for index, (row, image_row) in enumerate(zip(cached, images)):
        need(row.get('filename') == 'mouse665-gestures-nora-preview-' + str(index) + '.jpg', 'owned cached JPEG name differs')
        raw = E.regular(directory, row['filename'], 512 * 1024).read_bytes(); width, height = F.jpeg_dimensions(raw)
        page = next(page for page in facts['initialPages'] if page['id'] == row['tabId'])
        need(E.sha(raw) == row.get('sha256') and (width, height) == (row.get('width'), row.get('height')) == (image_row.get('width'), image_row.get('height'))
             and max(width, height) <= 800 and row.get('desk') == rooms[1] and all(row.get(key) == page.get(key) for key in ('webContentsId', 'url', 'navigationEpoch'))
             and number(row.get('capturedAt')) and row['capturedAt'] < gesture['before']['ui']['at']
             and image_row.get('complete') is True and image_row.get('fit') == 'contain' and image_row.get('objectPosition') == '50% 50%'
             and type(image_row.get('srcLength')) is int and image_row['srcLength'] > 0, 'Nora preview was cropped, stale for another owner or captured during a direct gesture')
        rectangle(image_row.get('bounds'))
    grid_capture = by_capture['wheel-grid']; content = gesture['selected']['native']['content']
    need(gesture.get('capture') == grid_capture['filename'] and grid_capture['contentBounds'] == content
         and grid_capture['parking']['point'] == first_input['point']
         and gesture['selected']['ui']['at'] <= grid_capture['startedAt'] <= grid_capture['capturedAt'] <= gesture['streamStoppedAt'],
         'grid OS capture is outside the actual continuing wheel interval or moved the native pointer')
    for name in LABELS['wheel-grid']:
        box = rectangle(gesture['selected']['ui'].get('gridControls', {}).get(name))
        x, y = max(0, box['x']), max(0, box['y'])
        expected = {'x': x, 'y': y, 'width': min(content['width'], box['x'] + box['width']) - x,
                    'height': min(content['height'], box['y'] + box['height']) - y}
        need(next(row for row in grid_capture['shell']['regions'] if row['label'] == name)['bounds'] == expected,
             'captured grid control differs from its actual stationary DOM bounds')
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
         and calibration.get('deltaX') == 0 and calibration.get('deltaY') == 2 and calibration.get('phaseSource') == 'none'
         and action.get('deltaX') == 0 and type(action.get('deltaY')) is int and 1 <= (1 if sample['deltaY'] > 0 else -1) * action['deltaY'] <= 1200 and action.get('phaseSource') == 'none'
         and sample in wheel.get('events', []) and calibration['at'] <= sample.get('at', 0) <= action['at']
         and any(event.get('trusted') is True and number(event.get('deltaY')) and event['deltaY'] != 0 and action['at'] <= event.get('at', 0) <= wheel['after']['ui']['at'] for event in wheel['events']), 'Nora wheel lacks its native post and actual trusted Chromium event')
    need(wheel.get('capture') == by_capture['nora-wheel']['filename'] and wheel['after']['ui']['at'] <= by_capture['nora-wheel']['startedAt']
         <= by_capture['nora-wheel']['capturedAt'] <= wheel['close']['at'], 'Nora-wheel OS capture belongs to another state')
    direct_result(wheel['after']['ui'], requests[6], rooms[0], rooms[1], 'nora-wheel', 'left')
    interval(requests[6]['at'], wheel['input']['at'], wheel['after']['ui']['at'], 'actual Nora wheel selection')
    live_slide(wheel['slide'], wheel['before']['ui'], wheel['after']['ui'], 1)
    lock, privacy = facts.get('lock', {}), facts.get('privacy', {})
    need(lock.get('source') == 'Electron powerMonitor lock-screen notification dispatch', 'lock fixture must not claim a physical OS lock')
    for row in (lock.get('before'), lock.get('after'), privacy.get('before')): snapshot(row, facts, rooms[0])
    privacy_document_clocks(privacy, facts)
    snapshot(privacy.get('after'), facts, rooms[0], privacy['leave']['owner'])
    for label in ('before', 'after'): direct_grid(lock[label], rooms[0])
    no_gesture_preview(privacy['private']); no_gesture_preview(privacy['after']['ui'])
    event = lock.get('event', {})
    need(type(lock.get('cachedBefore')) is int and lock['cachedBefore'] >= 4
         and type(lock.get('cachedAfter')) is int and lock['cachedAfter'] == 0
         and lock['input'].get('tabId') == facts['initialPages'][0]['id'] and lock['input']['deltaX'] == first_input['deltaX']
         and event.get('trusted') is True and event.get('target') == 'gesture-pad' and number(event.get('deltaX'))
         and event['deltaX'] > 0 and event.get('deltaY') == 0, 'lock notification failed to clear real cached images after a trusted wheel')
    interval(event.get('at'), lock['input']['at'], lock['before']['ui']['at'], 'actual pre-lock wheel event')
    need(privacy['before']['ui']['nora'].get('open') is True and privacy['private'].get('private') is True
         and all(ui['nora'].get('open') is False for ui in (lock['after']['ui'], privacy['private'], privacy['after']['ui'])), 'lock/private context failed to close normal Nora and cached feedback')
    original = facts.get('originalPages')
    need(isinstance(original, list) and len(original) >= 4 and facts.get('originalPagesAfter') == original
         and len({row.get('id') for row in original}) == len(original), 'gesture cleanup changed a pre-existing native document')
    for page in account['before']['pages']:
        need(any(row.get('id') == page['tabId'] and row.get('webContentsId') == page['webContentsId'] and row.get('url') == page['url'] for row in original), 'gesture fixture did not preserve the actual four account chats')
    need(facts.get('cleanup') == {'restored': True, 'ownedPagesClosed': 8, 'originalPagesPreserved': len(original), 'desktopStateRestored': True}, 'gesture fixture did not restore the exact original room bank and pages')
    return facts
