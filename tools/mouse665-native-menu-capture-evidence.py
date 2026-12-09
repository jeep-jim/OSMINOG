#!/usr/bin/env python3
"""Read original installed menu/OS PNGs, not summary claims or synthetic pixels."""
from pathlib import Path
import importlib.util
import math


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


base = load('mouse665-capture-preservation-evidence.py')
need = base.need
CLOCK = 'NSDate.timeIntervalSince1970*1000'


def native_clock(value, pid):
    need(type(value) is dict and value.get('clock') == CLOCK
         and type(value.get('pid')) is int and value['pid'] == pid and pid > 1
         and base.numeric(value.get('observedAt')) and value['observedAt'] > 0,
         'same installed native process and clock observation required')
    return value['observedAt']


def menu_pixels(closed, first, second, actual, region):
    need(all((image['width'], image['height']) == (closed['width'], closed['height'])
             for image in (first, second, actual)), 'native menu display dimensions differ')
    need(type(region) is dict and all(type(region.get(key)) is int for key in ('x', 'y', 'width', 'height'))
         and region['width'] > 0 and region['height'] > 0 and region['x'] >= 0 and region['y'] >= 0
         and region['x'] + region['width'] <= closed['width'] and region['y'] + region['height'] <= closed['height'],
         'bounded native menu witness region required')
    mask = bytearray(closed['width'] * closed['height'])
    stable = missing = 0
    for y in range(region['y'], region['y'] + region['height']):
        for x in range(region['x'], region['x'] + region['width']):
            pixel = y * closed['width'] + x
            i = pixel * 4
            a, b, c, d = [image['data'][i:i+4] for image in (closed, first, second, actual)]
            if b[3] != 255 or c[3] != 255 or b != c or not any(abs(b[k] - a[k]) > 8 for k in range(3)):
                continue
            mask[pixel] = 1
            stable += 1
            missing += any(abs(d[k] - c[k]) > 2 for k in range(4))
    return {'algorithm': 'stable-menu-difference/v1', 'region': region, 'differenceTolerance': 8,
            'frameTolerance': 2, 'maskSha256': base.digest(mask), 'stable': stable, 'missing': missing,
            'matched': stable >= 500 and missing == 0}


def verify_native(directory, notebook):
    directory = Path(directory)
    file = directory / 'native-menu-capture65.json'
    proof = base.read(file)
    need(proof.get('schema') == 'mouse65-native-menu-capture/v2' and proof.get('clock') == CLOCK and proof.get('passed') is True
         and proof.get('actualInstalled') is True and proof.get('fixtureOnly') is True
         and proof.get('physicalUserDeviceVerified') is False and proof.get('platform') == 'darwin'
         and proof.get('arch') == 'arm64' and proof.get('version') == '6.0.65', 'actual installed native menu capture required')
    need(all(proof.get(key) == notebook.get(key) for key in ('pid', 'source', 'execution', 'package', 'installed')),
         'native menu proof must belong to the accepted installed notebook execution')
    rows = proof.get('rows')
    need(type(rows) is list and len(rows) == 2, 'native menu footer and shortcut cases required')
    ids = ['mouse-context-layout-' + name for name in ('1', '2-x', '2-y', '3', '4', '6', '8', '9', '12', 'custom')]
    for row, trigger in zip(rows, ('button', 'shortcut')):
        need(row.get('scene') == 'layout-native' and row.get('trigger') == trigger, 'actual native layout menu matrix differs')
        menu, acquisition, event = row.get('menu', {}), row.get('acquisition', {}), row.get('input', {})
        need([item.get('id') for item in menu.get('items', [])] == ids, 'actual shipped native menu items required')
        # Every timestamp is an original read of the same native NSDate clock
        # that recorded deliveredAt. Never floor, tolerate, or infer a time.
        for receipt, value in ((menu.get('shown'), menu.get('shownAt')),
                               (row.get('inputStarted'), row.get('startedAt')),
                               (acquisition.get('before'), acquisition.get('startedAt')),
                               (acquisition.get('after'), acquisition.get('completedAt')),
                               (menu.get('closed'), menu.get('closedAt')),
                               (row.get('completed'), row.get('completedAt'))):
            need(native_clock(receipt, proof['pid']) == value, 'native clock receipt differs from acquisition/menu milestone')
        completion_observed = native_clock(row.get('completedNative'), proof['pid'])
        menu_observed = native_clock(row.get('menuState'), proof['pid'])
        times = [menu.get('shownAt'), row.get('startedAt'), acquisition.get('startedAt'), acquisition.get('completedAt'),
                 menu.get('closedAt'), row.get('completedAt')]
        need(all(base.numeric(value) for value in times) and times == sorted(times), 'native menu closed before the immutable first OS frame')
        need(times[0] <= menu_observed <= times[1] and times[4] <= completion_observed <= times[5],
             'native menu observations must lie inside their original milestone boundaries')
        for state in (row.get('menuState', {}), acquisition.get('before', {}), acquisition.get('after', {})):
            native_clock(state, proof['pid'])
            need(state.get('installed') is True and state.get('owned') is True and state.get('menuCount', 0) >= 1
                 and state.get('screenAlreadyAllowed') is True, 'own native menu must remain tracking throughout acquisition')
        need(event.get('source') == 'CGEvent' and event.get('trigger') == trigger and event.get('pid') == proof['pid']
             and event.get('posted') is True and event.get('pointer', {}).get('postAccess') is True
             and event['pointer'].get('warpResult') == 0, 'actual posted Mouse screenshot input required')
        need(all(type(event.get(key, {}).get('before')) is int and event[key].get('after') == event[key]['before'] + 1
                 for key in ('requests', 'captures')), 'one original request and OS capture required')
        if trigger == 'button':
            before, after, completion = acquisition['before'], acquisition['after'], row.get('completedNative', {})
            need(before.get('lastTrigger') == 1 and before.get('pending') is True
                 and type(before.get('pendingSerial')) is int and before['pendingSerial'] > 0
                 and before.get('delivered') == after.get('delivered') == before['pendingSerial']
                 and row['startedAt'] <= before.get('deliveredAt', -1) <= acquisition['startedAt']
                 and completion.get('completed') == before['pendingSerial'] and completion.get('lastCaptured') is True,
                 'real native footer dequeue must call Node while the original menu is still open')
        prefix = 'capture65-native-menu-' + trigger
        images = {}
        for key, suffix in [('closed', 'closed'), ('referenceFirst', 'menu-first'), ('referenceSecond', 'menu-second'),
                            ('screen', 'screen'), ('frozen', 'frozen')]:
            origin = 'production capture editor original bitmap' if key == 'frozen' else 'first production globalCapture.acquire(display) frame' if key == 'screen' else 'original OS reference; production globalCapture.acquire'
            images[key] = base.png(directory, row.get(key), prefix + '-' + suffix + '.png', origin)
        need(images['screen']['data'] == images['frozen']['data'], 'native menu editor bitmap is not the actual first OS frame')
        display, layout = acquisition.get('display', {}).get('bounds'), row.get('layoutTarget', {})
        need(base.rectangle(display) and base.rectangle(layout.get('rect')) and base.rectangle(layout.get('content'))
             and base.numeric(layout.get('zoom')) and layout['zoom'] > 0, 'actual native layout anchor/display mapping required')
        point = layout.get('point', {})
        need(all(base.numeric(point.get(key)) for key in ('x', 'y'))
             and abs(point['x'] - (layout['content']['x'] + (layout['rect']['x'] + layout['rect']['width']/2)*layout['zoom'])) <= .51
             and abs(point['y'] - (layout['content']['y'] + (layout['rect']['y'] + layout['rect']['height']/2)*layout['zoom'])) <= .51,
             'native menu anchor differs from actual shipped footer geometry')
        width, height = images['referenceSecond']['width'], images['referenceSecond']['height']
        sx, sy = width/display['width'], height/display['height']
        left, top = max(0, math.floor((point['x']-16-display['x'])*sx)), max(0, math.floor((point['y']-600-display['y'])*sy))
        right, bottom = min(width, math.ceil((point['x']+380-display['x'])*sx)), min(height, math.floor((point['y']-16-display['y'])*sy))
        match = menu_pixels(images['closed'], images['referenceFirst'], images['referenceSecond'], images['screen'],
                            {'x': left, 'y': top, 'width': right-left, 'height': bottom-top})
        need(match == row.get('pixels') and match['matched'], 'actual native menu pixels were dismissed or changed before capture')
        need(row.get('roomBefore') == row.get('roomAfter') and row.get('roomBefore', {}).get('ids')
             and row.get('liveBefore') == row.get('liveAfter') and row.get('liveBefore'), 'native menu capture must retain the original room and live WebContents')
        need(row.get('cancel') == {'source': 'CGEvent', 'key': 'ESC', 'pid': proof['pid'], 'posted': True}, 'actual native editor cancellation required')
    return {'schema': proof['schema'], 'passed': True, 'caseCount': len(rows), 'proofSha256': base.digest(file.read_bytes())}
