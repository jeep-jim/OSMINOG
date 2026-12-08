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
CAPTURES = ('wheel-label', 'nora', 'nora-wheel')
LABELS = {'wheel-label': ('#desktop-gesture-status', '#desktop-gesture-peek'),
          'nora': ('#desktop-tray .desktop-list',), 'nora-wheel': ('#desktop-tray .desktop-list',)}


def interval(value, first, last, label):
    need(number(value) and first <= value <= last, label + ' lies outside its actual process interval')


def image(directory, filename, expected_hash, size=None):
    need(re.fullmatch(r'mouse665-gestures-(?:wheel-label|nora|nora-wheel)(?:-display|-shell)?\.png', filename or ''), 'owned gesture PNG name required')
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
        need(background.get('source') == 'computed opaque toolbar button' and background.get('selector') == '.toolbar>#new-tab'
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


def ui_clock(ui, facts):
    interval(ui.get('at'), facts['startedAt'], facts['completedAt'], 'actual renderer observation')
    need(number(ui.get('performanceNow')) and ui['performanceNow'] >= 0 and number(ui.get('timeOrigin')) and ui['timeOrigin'] > 0
         and abs(ui['at'] - ui['timeOrigin'] - ui['performanceNow']) <= 5, 'renderer and process clocks do not describe the same observation')


def snapshot(value, facts, room):
    need(isinstance(value, dict), 'actual gesture snapshot missing')
    pages(facts['initialPages'], value.get('pages'))
    native, ui = value.get('native', {}), value.get('ui', {}); ui_clock(ui, facts)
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


def held(ui, rooms, physical=False):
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
    need(physical is False and packet.get('native') is None, 'ordinary Windows wheel must not claim physical contact phases')
    return packet


def hidden(ui):
    need(ui.get('held') is False and ui.get('hud', {}).get('hidden') is True and ui.get('peek', {}).get('hidden') is True
         and ui.get('peek', {}).get('images') == [] and ui.get('feedback', {}).get('held') is False
         and ui['feedback'].get('packet') is None, 'hidden/private/locked feedback retained a label or cached normal pixels')


def release_timing(gesture):
    released, at700, after = gesture['released']['ui'], gesture['at700'], gesture['after']['ui']
    packet = released.get('feedback', {}).get('packet', {})
    need(released.get('held') is False and released.get('feedback', {}).get('state') == 'released'
         and released.get('hud', {}).get('hidden') is False and packet.get('native') is None and packet.get('physical') is False
         and packet.get('reason') == 'wheel-quiet' and packet.get('fadeMs') == 1000 and packet.get('state') == 'released',
         'ordinary wheel quiet must release the visible label without claiming physical finger release')
    at, last = packet.get('releasedAt'), packet.get('lastInputAt')
    need(number(at) and number(last) and 280 <= at - last <= 400 and gesture['cadence'][-1]['at'] <= last <= gesture['streamStoppedAt']
         and gesture['streamStoppedAt'] <= at <= released['at'], 'release does not follow the observed final input and unchanged280ms quiet interval')
    need(at700.get('hud', {}).get('hidden') is False and at700.get('feedback', {}).get('packet', {}).get('releasedAt') == at
         and 650 <= at700['at'] - at <= 850 and at700['desktop'] == released['desktop'], 'label did not remain visible700ms after wheel quiet')
    events = after.get('feedback', {}).get('events', [])
    hidden_events = [event for event in events if event.get('state') == 'hidden' and number(event.get('at')) and event['at'] >= at]
    fading = [event for event in events if event.get('state') == 'fading' and event.get('id') == packet.get('id')]
    need(hidden_events and 1000 <= hidden_events[-1]['at'] - at <= 1200 and fading
         and 780 <= fading[-1].get('at', 0) - at <= 1000 and fading[-1]['at'] <= hidden_events[-1]['at'],
         'actual label did not fade and hide about one second after wheel quiet')
    hidden(after)


def opening(nora, facts):
    trace = nora.get('trace', {}); click = trace.get('click', {}); rows = trace.get('frames')
    need(trace.get('done') is True and click.get('trusted') is True and number(click.get('at')) and number(click.get('timeOrigin'))
         and isinstance(rows, list) and 5 <= len(rows) <= 240, 'complete actual trusted-click animation frame trace required')
    absolute_click = click['timeOrigin'] + click['at']
    need(nora['click']['at'] - 1 <= absolute_click <= nora['click']['observedAt'] + 1, 'animation trace did not start at the posted native click')
    moving, previous_time, previous_progress = [], click['at'], 0
    for row in rows:
        need(number(row.get('at')) and previous_time <= row['at'] and number(row.get('stamp')) and 0 <= row['stamp'] <= row['at'], 'animation frames were selected or reordered')
        interval(click['timeOrigin'] + row['at'], absolute_click, nora['opened']['ui']['at'] + 1, 'animation frame')
        previous_time = row['at']; progress = row.get('progress')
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
    finished = click['timeOrigin'] + complete[-1]['performanceNow']
    need(absolute_click <= finished <= nora['opened']['ui']['at'] + 1, 'animation completion belongs to another click')
    captured = facts['pageCaptures']; count = nora.get('captureCountBefore')
    need(type(count) is int and 0 <= count <= len(captured) and all(row['at'] <= nora['before']['ui']['at'] + 2 for row in captured[:count])
         and all(row['at'] >= nora['before']['ui']['at'] - 2 for row in captured[count:])
         and isinstance(nora.get('captureCalls'), list) and nora['captureCalls'] == captured[count:count + len(nora['captureCalls'])], 'opening capture ledger was truncated or selected from another interval')
    need(all(row['at'] >= finished - 2 for row in captured[count:]), 'guest screenshot prework delayed the first Nora animation')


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
         'The label follows continuing wheel input and fades1000ms after wheel-quiet',
         'Lock clearing dispatches the Electron lock-screen notification; it does not lock the CI desktop'], 'native fixture limitations must remain explicit')
    rooms = facts.get('rooms'); need(isinstance(rooms, list) and len(rooms) == len(set(rooms)) == 2 and all(isinstance(room, str) and room for room in rooms), 'two distinct adjacent fixture rooms required')
    pages(facts.get('initialPages'), facts.get('initialPages'))
    need([page['desk'] for page in facts['initialPages']] == [rooms[0]] * 4 + [rooms[1]] * 4
         and re.fullmatch(r'http://127\.0\.0\.1:[1-9][0-9]{0,4}', facts.get('fixtureOrigin', ''))
         and all(page['url'] == facts['fixtureOrigin'] + '/page/' + str(page['index']) + '/' for page in facts['initialPages']), 'eight live documents belong to another HTTP fixture or room')
    native_inputs = inputs(facts)
    captures = facts.get('captures'); need(isinstance(captures, list) and len(captures) == 3, 'three actual HUD/Nora OS captures required')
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
    first, continued = held(gesture['first']['ui'], rooms), held(continuing['ui'], rooms)
    need(first['id'] == continued['id'] and continuing['ui']['at'] - gesture['first']['ui']['at'] >= 2400
         and continuing['native']['shellLast'] is True, 'continuing native wheel lost its room label before the final input')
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
    need(first_input['at'] <= gesture['first']['ui']['at'] <= cadence[0]['at'] and gesture['selected']['ui']['feedback']['packet']['current'] == rooms[1],
         'label/selection did not follow the actual native input sequence')
    count = gesture.get('captureCountBefore')
    need(type(count) is int and 0 <= count <= len(page_captures) and all(row['at'] <= gesture['before']['ui']['at'] + 2 for row in page_captures[:count])
         and not any(gesture['before']['ui']['at'] <= row['at'] <= gesture['selected']['ui']['at'] for row in page_captures), 'neighbor peek captured guest pages on the input path')
    release_timing(gesture)
    peek = gesture['selected']['ui']['peek']; box = rectangle(peek.get('bounds')); content = gesture['selected']['native']['content']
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
    held_capture = by_capture['wheel-label']
    need(gesture.get('capture') == held_capture['filename'] and held_capture['contentBounds'] == content
         and gesture['selected']['ui']['at'] <= held_capture['startedAt'] <= held_capture['capturedAt'] <= gesture['streamStoppedAt'], 'wheel-label OS capture is outside the actual continuing input interval')
    for name, inset in (('#desktop-gesture-status', 0), ('#desktop-gesture-peek', 16)):
        box = gesture['selected']['ui']['hud' if inset == 0 else 'peek']['bounds']; x, y = max(0, box['x'] + min(inset, 2)), max(0, box['y'] + inset)
        expected = {'x': x, 'y': y, 'width': min(content['width'], box['x'] + box['width']) - x, 'height': min(content['height'], box['y'] + box['height'] - inset) - y}
        need(next(row for row in held_capture['shell']['regions'] if row['label'] == name)['bounds'] == expected, 'captured HUD/peek region differs from its actual stationary DOM bounds')
    for label in ('before', 'opened', 'after'): snapshot(nora.get(label), facts, rooms[0])
    need(nora['nativeDuring']['pages'] == nora['before']['native']['pages'] == nora['opened']['native']['pages']
         and nora['nativeDuring']['shellLast'] is True and nora['opened']['native']['shellLast'] is True
         and nora['after']['native'] == nora['before']['native'], 'Nora replaced or resized live native pages or failed exact close restoration')
    need(nora.get('click') in native_inputs and nora['click'].get('selector') == '#desktops-button'
         and nora.get('close') in native_inputs and nora['close'].get('selector') == '#desks-close', 'Nora opening/closing lacks actual native controls')
    opening(nora, facts)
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
    lock, privacy = facts.get('lock', {}), facts.get('privacy', {})
    need(lock.get('source') == 'Electron powerMonitor lock-screen notification dispatch', 'lock fixture must not claim a physical OS lock')
    for row in (lock.get('before'), lock.get('after'), privacy.get('before'), privacy.get('after')): snapshot(row, facts, rooms[0])
    held(lock['before']['ui'], rooms); hidden(lock['after']['ui']); hidden(privacy['private']); hidden(privacy['after']['ui'])
    ui_clock(privacy['private'], facts)
    need(privacy['before']['ui']['nora'].get('open') is True and privacy['private'].get('private') is True
         and all(ui['nora'].get('open') is False for ui in (lock['after']['ui'], privacy['private'], privacy['after']['ui'])), 'lock/private context failed to close normal Nora and cached feedback')
    events = facts.get('feedbackEvents'); need(isinstance(events, list) and 4 <= len(events) <= 512, 'actual main-to-renderer feedback ledger required')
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
