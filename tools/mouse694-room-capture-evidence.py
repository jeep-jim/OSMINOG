"""Verify raw installed room capture pixels and the actual relay image contract.

This reader runs without Electron. It decodes the bounded PNGs independently,
checks the native process and package identities, rejects missing negative
cases, and joins the image bytes to the reviewed relay Worker and transport.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import struct
import zlib

VERSION = '6.0.94'
SOURCES = tuple('pane' + str(index + 1) for index in range(12))
GUARDS = frozenset(('scopeAndSourceExcluded', 'hiddenDenied', 'readOnlyDenied', 'staleDocumentDenied',
                    'staleTransferDenied', 'moveABA', 'visibilityABA', 'maskABA', 'orderABA', 'detachABA',
                    'privateDenied', 'lockDenied'))
ABA = ('moveABA', 'visibilityABA', 'maskABA', 'orderABA', 'detachABA')
NEUTRAL = [242, 242, 242, 255]
LIMITS = {'text': 26000, 'preview': 262144, 'side': 1024, 'pixels': 1048576,
          'plain': 393216, 'cipher': 524312, 'http': 525336}
NATIVE_STEPS = ('click', 'checkbox-on', 'checkbox-off', 'radio', 'select',
                'hover', 'context-menu', 'double-click', 'edit-end', 'edit-backspace')
NATIVE_TARGETS = frozenset(('native-click', 'native-hover', 'native-menu', 'native-double',
                            'native-checkbox', 'native-radio-alpha', 'native-radio-beta',
                            'native-select', 'native-edit'))
NATIVE_EVENTS = frozenset(('mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu',
                           'mouseenter', 'keydown', 'keyup', 'input', 'change'))


def need(value, reason):
    if not value:
        raise ValueError(reason)


def read(path):
    path = Path(path)
    need(path.is_file() and not path.is_symlink() and 0 < path.stat().st_size <= 1024 * 1024,
         'Missing or oversized native room evidence')
    return json.loads(path.read_text(encoding='utf-8'))


def identity(path, limit=8 * 1024 * 1024):
    path = Path(path)
    need(path.is_file() and not path.is_symlink() and 0 < path.stat().st_size <= limit,
         'Missing, oversized or redirected room proof member')
    content = path.read_bytes()
    return {'size': len(content), 'sha256': hashlib.sha256(content).hexdigest()}


def integer(value, minimum=0, maximum=2**53 - 1):
    return type(value) is int and minimum <= value <= maximum


def number(value, minimum=0, maximum=2**53 - 1):
    return type(value) in (int, float) and minimum <= value <= maximum


def execution_identity(raw, source, execution):
    need((raw.get('source'), raw.get('sourceRun'), raw.get('sourceAttempt')) ==
         (source['sha'], source['runId'], source['attempt']), 'Room capture source execution differs')
    need(raw.get('execution') == {'source': execution['sha'], 'run': execution['runId'],
                                  'attempt': execution['attempt']}, 'Room capture native execution differs')


def verify_native_cancellation(report):
    """Stop a captured real native press, then independently prove it is released."""
    need(isinstance(report, dict) and set(report) == {'fixtureTarget', 'identity', 'nativeDispatches',
         'beforeStop', 'stop', 'actionFailed', 'repeatedDenied', 'afterStop', 'afterReplay', 'recovery'}
         and report['fixtureTarget'] == 'native-stop-capture', 'Native Stop cancellation proof is missing')
    identity = report['identity']
    need(isinstance(identity, dict) and set(identity) == {'webContentsId', 'processId', 'routingId',
         'navigationEpoch', 'sameWebContents', 'sameFrame', 'sameURL'}
         and integer(identity['webContentsId'], 1) and integer(identity['processId'], 1)
         and integer(identity['routingId'], 0) and integer(identity['navigationEpoch'], 0)
         and all(identity[key] is True for key in ('sameWebContents', 'sameFrame', 'sameURL')),
         'Native Stop WebContents/frame identity is missing or changed')
    stopped = report['stop']
    need(isinstance(stopped, dict) and set(stopped) == {'calls', 'usableBefore', 'phaseBefore', 'usableAfter', 'phaseAfter'}
         and integer(stopped['calls'], 1, 1) and stopped['usableBefore'] is True and stopped['phaseBefore'] == 'reading'
         and stopped['usableAfter'] is False and stopped['phaseAfter'] == 'off'
         and report['actionFailed'] is True and report['repeatedDenied'] is True,
         'The real native grant was not stopped once or replay was permitted')

    def snapshot(value, captured, recovered=False):
        need(isinstance(value, dict) and set(value) == {'sameDocument', 'sameTarget', 'sameRecovery', 'armed',
             'downCount', 'down', 'captured', 'clicks', 'recoveryEvents'}
             and all(value[key] is True for key in ('sameDocument', 'sameTarget', 'sameRecovery', 'armed'))
             and integer(value['downCount'], 1, 1) and value['captured'] is captured,
             'Native Stop captured pointer or original Document/target is missing')
        down = value['down']
        need(isinstance(down, dict) and set(down) == {'type', 'target', 'trusted', 'pointerId', 'pointerType',
             'button', 'buttons', 'captured'} and down['type'] == 'pointerdown'
             and down['target'] == 'native-stop-capture' and down['trusted'] is True
             and integer(down['pointerId'], 1) and down['pointerType'] == 'mouse'
             and integer(down['button'], 0, 0) and integer(down['buttons'], 1, 1) and down['captured'] is True,
             'Native Stop did not observe a trusted captured mouse pointerdown')
        clicks = {'target': 0, 'document': int(recovered), 'window': int(recovered), 'recovery': int(recovered)}
        need(isinstance(value['clicks'], dict) and set(value['clicks']) == set(clicks)
             and all(integer(count, 0, 1) for count in value['clicks'].values()) and value['clicks'] == clicks,
             'Native Stop produced a target, document or window click')
        need(isinstance(value['recoveryEvents'], list) and (recovered or value['recoveryEvents'] == []),
             'Native Stop used premature recovery input')

    snapshot(report['beforeStop'], True)
    snapshot(report['afterStop'], False)
    snapshot(report['afterReplay'], False)
    need(report['afterStop']['down'] == report['beforeStop']['down']
         and report['afterReplay'] == report['afterStop'], 'Native Stop replay or capture identity changed the document')

    def dispatches(rows, recovery=False):
        expected = ['mouseMove', 'mouseDown', 'mouseUp' if recovery else 'mouseMove']
        need(isinstance(rows, list) and len(rows) == 3 and all(isinstance(row, dict) for row in rows)
             and [row.get('type') for row in rows] == expected, 'Native Stop cleanup or independent recovery sequence differs')
        for row in rows:
            need(set(row) == {'type', 'x', 'y', 'button', 'clickCount', 'modifiers', 'stopped'}
                 and integer(row['x'], -1, 163840) and integer(row['y'], -1, 163840)
                 and integer(row['clickCount'], 0, 1)
                 and type(row['stopped']) is bool, 'Native Stop dispatch contains unknown input or coordinates')
        point = {key: rows[0][key] for key in ('x', 'y')}
        need(point['x'] >= 0 and point['y'] >= 0, 'Native Stop target point is outside the original page')
        need(rows[0] == {'type': 'mouseMove', **point, 'button': '', 'clickCount': 0,
                        'modifiers': [] if recovery else None, 'stopped': recovery}
             and rows[1] == {'type': 'mouseDown', **point, 'button': 'left', 'clickCount': 1,
                            'modifiers': None, 'stopped': recovery},
             'Native Stop target press was not delivered before revocation')
        last = {'type': 'mouseUp', **point, 'button': 'left', 'clickCount': 1, 'modifiers': None, 'stopped': True} if recovery else {
                'type': 'mouseMove', 'x': -1, 'y': -1, 'button': '', 'clickCount': 0, 'modifiers': [], 'stopped': True}
        need(rows[2] == last, 'Native Stop cleanup must be one outside move with no held buttons and no mouseUp')
        return point

    stopped_point = dispatches(report['nativeDispatches'])
    recovery = report['recovery']
    need(isinstance(recovery, dict) and set(recovery) == {'route', 'nativeDispatches', 'observed', 'identity'}
         and recovery['route'] == 'owned-fixture-original-webcontents' and recovery['identity'] == identity
         and all(type(recovery['identity'][key]) is type(value) for key, value in identity.items()),
         'Native Stop recovery was not independent owned input in the same WebContents/frame')
    need(dispatches(recovery['nativeDispatches'], recovery=True) != stopped_point,
         'Native Stop recovery did not target the independent probe')
    snapshot(recovery['observed'], False, recovered=True)
    need(recovery['observed']['down'] == report['beforeStop']['down'], 'Native Stop recovery changed the captured pointer identity')
    events = recovery['observed']['recoveryEvents']
    kinds = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']
    need(len(events) == len(kinds) and all(isinstance(event, dict) for event in events)
         and [event.get('type') for event in events] == kinds, 'Native Stop recovery click is missing or duplicated')
    for event in events:
        need(set(event) == {'type', 'target', 'trusted', 'button', 'buttons', 'detail'}
             and event['target'] == 'native-stop-recovery' and event['trusted'] is True
             and integer(event['button'], 0, 0)
             and integer(event['buttons'], int(event['type'] in ('pointerdown', 'mousedown')),
                         int(event['type'] in ('pointerdown', 'mousedown')))
             and integer(event['detail'], 0 if event['type'].startswith('pointer') else 1, 1),
             'Native Stop recovery did not produce one trusted fresh click with released buttons')


def verify_native_input(report):
    """Require page-observed trusted input and effects from the installed app."""
    need(isinstance(report, dict) and set(report) == {'fixtureSite', 'steps', 'sendsBefore', 'sendsAfter', 'cancellation'}
         and report['fixtureSite'] == 'DeepSeek' and integer(report['sendsBefore'], 3, 3)
         and integer(report['sendsAfter'], 3, 3), 'Native page input or unchanged sent history is missing')
    steps = report['steps']
    need(isinstance(steps, list) and len(steps) == len(NATIVE_STEPS)
         and all(isinstance(row, dict) for row in steps)
         and [row.get('name') for row in steps] == list(NATIVE_STEPS),
         'Native page input steps are missing, duplicated or reordered')
    state = {'clicks': 0, 'checkbox': False, 'radioAlpha': True, 'radioBeta': False,
             'selected': 'first', 'selectedIndex': 0, 'edit': 'abcdef'}
    for row in steps:
        name, events, observed = row['name'], row.get('events'), row.get('state')
        need(set(row) == {'name', 'events', 'state', 'repeatedDenied'} and row['repeatedDenied'] is True,
             'Native input handle replay was not rejected: ' + name)
        need(isinstance(events, list) and 1 <= len(events) <= 60, 'Native input event ledger is missing: ' + name)
        for event in events:
            need(isinstance(event, dict) and set(event) == {'target', 'type', 'trusted', 'button', 'detail', 'key'}
                 and event['target'] in NATIVE_TARGETS and event['type'] in NATIVE_EVENTS
                 and event['trusted'] is True and integer(event['button'], -1, 2)
                 and integer(event['detail'], 0, 4) and isinstance(event['key'], str) and len(event['key']) <= 32,
                 'Native input contains an untrusted or invalid event: ' + name)

        def matches(target, kind, **fields):
            return [event for event in events if event['target'] == target and event['type'] == kind
                    and all(event[key] == value for key, value in fields.items())]

        if name in ('click', 'checkbox-on', 'checkbox-off', 'radio'):
            target = {'click': 'native-click', 'checkbox-on': 'native-checkbox',
                      'checkbox-off': 'native-checkbox', 'radio': 'native-radio-beta'}[name]
            need(all(len(matches(target, kind, button=0, detail=1)) == 1 for kind in ('mousedown', 'mouseup', 'click')),
                 'Native pointer press/release/click is missing or duplicated: ' + name)
            if name == 'click':
                state['clicks'] = 1
            elif name.startswith('checkbox'):
                state['checkbox'] = name == 'checkbox-on'
                need(len(matches(target, 'input')) == len(matches(target, 'change')) == 1,
                     'Native checkbox input/change events are missing: ' + name)
            else:
                state.update(radioAlpha=False, radioBeta=True)
                need(len(matches(target, 'input')) == len(matches(target, 'change')) == 1,
                     'Native radio input/change events are missing')
        elif name == 'select':
            state.update(selected='second', selectedIndex=1)
            need(matches('native-select', 'input') and matches('native-select', 'change'),
                 'Native select input/change events are missing')
        elif name == 'hover':
            need(matches('native-hover', 'mouseenter') and not any(event['type'] == 'click' for event in events),
                 'Native hover was missing or replaced by a click')
        elif name == 'context-menu':
            need(len(matches('native-menu', 'contextmenu', button=2)) == 1,
                 'Native context-menu event is missing or has the wrong button')
        elif name == 'double-click':
            need(len(matches('native-double', 'dblclick', button=0, detail=2)) == 1
                 and len(matches('native-double', 'click', button=0, detail=1)) == 1
                 and len(matches('native-double', 'click', button=0, detail=2)) == 1,
                 'Native double click sequence is missing or duplicated')
        else:
            key = 'End' if name == 'edit-end' else 'Backspace'
            need(len(matches('native-edit', 'keydown', key=key)) == 1
                 and len(matches('native-edit', 'keyup', key=key)) == 1,
                 'Native field editing key was not delivered once: ' + name)
            if name == 'edit-backspace':
                state['edit'] = 'abcde'
                need(len(matches('native-edit', 'input')) == 1, 'Native Backspace input event is missing')
        need(isinstance(observed, dict) and set(observed) == set(state)
             and integer(observed['clicks'], 0, 1) and integer(observed['selectedIndex'], 0, 2)
             and all(type(observed[key]) is bool for key in ('checkbox', 'radioAlpha', 'radioBeta'))
             and observed == state, 'Native page input effect differs: ' + name)
    verify_native_cancellation(report['cancellation'])


def png(path, maximum):
    """Read nativeImage's non-interlaced RGB/RGBA PNG with bounded inflation."""
    file = identity(path, maximum)
    data = Path(path).read_bytes()
    need(data[:8] == b'\x89PNG\r\n\x1a\n', 'Invalid native PNG signature')
    offset, header, compressed, ended = 8, None, bytearray(), False
    while offset < len(data):
        need(offset + 12 <= len(data), 'Truncated native PNG chunk')
        length = struct.unpack_from('>I', data, offset)[0]
        kind = data[offset + 4:offset + 8]
        end = offset + 12 + length
        need(end <= len(data) and length <= maximum, 'Invalid native PNG chunk length')
        body = data[offset + 8:end - 4]
        need(zlib.crc32(kind + body) & 0xffffffff == struct.unpack_from('>I', data, end - 4)[0],
             'Native PNG CRC mismatch')
        if kind == b'IHDR':
            need(offset == 8 and header is None and length == 13, 'Invalid native PNG header')
            header = struct.unpack('>IIBBBBB', body)
        elif kind == b'IDAT':
            need(header is not None and not ended, 'Invalid native PNG pixel order')
            compressed.extend(body)
        elif kind == b'IEND':
            need(length == 0 and end == len(data) and compressed, 'Invalid native PNG end')
            ended = True
        else:
            need(kind in {b'sRGB', b'gAMA', b'cHRM', b'pHYs', b'sBIT'}, 'Unexpected native PNG metadata')
        offset = end
    need(ended and header is not None, 'Incomplete native PNG')
    width, height, depth, color, compression, filtering, interlace = header
    need(integer(width, 1, 1024) and integer(height, 1, 1024) and width * height <= 1048576
         and depth == 8 and color in (2, 6) and (compression, filtering, interlace) == (0, 0, 0),
         'Unexpected native PNG dimensions or encoding')
    channels = 4 if color == 6 else 3
    stride, limit = width * channels, (width * channels + 1) * height
    inflater = zlib.decompressobj()
    inflated = inflater.decompress(compressed, limit + 1)
    need(len(inflated) == limit and inflater.eof and not inflater.unused_data and not inflater.unconsumed_tail,
         'Native PNG inflated size differs')
    rows, previous = [], bytearray(stride)
    for y in range(height):
        start = y * (stride + 1)
        kind, row = inflated[start], bytearray(inflated[start + 1:start + stride + 1])
        need(kind <= 4, 'Unsupported native PNG row filter')
        for x in range(stride):
            left = row[x - channels] if x >= channels else 0
            above = previous[x]
            diagonal = previous[x - channels] if x >= channels else 0
            if kind == 1:
                correction = left
            elif kind == 2:
                correction = above
            elif kind == 3:
                correction = (left + above) // 2
            elif kind == 4:
                estimate = left + above - diagonal
                distances = (abs(estimate - left), abs(estimate - above), abs(estimate - diagonal))
                correction = (left, above, diagonal)[distances.index(min(distances))]
            else:
                correction = 0
            row[x] = (row[x] + correction) & 255
        rows.append(row)
        previous = row

    def pixel(x, y):
        need(integer(x, 0, width - 1) and integer(y, 0, height - 1), 'Native PNG probe outside image')
        result = list(rows[y][x * channels:(x + 1) * channels])
        return result if channels == 4 else result + [255]

    return {**file, 'width': width, 'height': height}, pixel


def colors(values):
    need(isinstance(values, list) and len(values) == 12, 'Exactly twelve room color probes required')
    for index, value in enumerate(values):
        expected = [36 + (index % 4) * 52, 44 + (index // 4) * 71, 178 - index * 8, 255]
        need(isinstance(value, list) and len(value) == 4
             and all(integer(component, 0, 255) for component in value)
             and all(abs(a - b) <= 3 for a, b in zip(value, expected)) and value[3] == 255,
             'Native room color probe differs: pane' + str(index + 1))


def verify_editor_transfer(directory, installed, source, execution):
    """Read the real shell editor's crop, fresh annotation and exact outgoing PNG."""
    directory = Path(directory)
    need(directory.is_dir() and not directory.is_symlink(), 'Exact native editor proof directory required')
    raw = read(directory / 'editor-transfer-native.json')
    witness = read(directory / 'editor-transfer-install.json')
    for report in (raw, witness):
        need(isinstance(report, dict) and integer(report.get('schema'), 1, 1) and report.get('version') == VERSION
             and report.get('passed') is True and report.get('fixtureOnly') is True
             and report.get('physicalUserDeviceVerified') is False, 'Installed editor transfer did not pass')
        execution_identity(report, source, execution)
    need(set(raw) == {'schema', 'version', 'fixtureOnly', 'physicalUserDeviceVerified', 'passed',
         'source', 'sourceRun', 'sourceAttempt', 'execution', 'native', 'stage', 'route',
         'consent', 'editor', 'images', 'pixels', 'destination'} and raw['stage'] == 'complete'
         and raw['route'] == 'mcp-shell-private-transfer', 'Native editor did not complete the installed MCP route')
    native, process = raw.get('native', {}), witness.get('native', {})
    executable = native.get('executable')
    profile = native.get('profileName')
    need(integer(native.get('pid'), 1) and integer(process.get('pid'), 1) and native.get('pid') == process.get('pid')
         and native.get('packaged') is True and native.get('platform') == 'darwin'
         and native.get('arch') == 'arm64' and native.get('electron') == '44.5.0'
         and isinstance(executable, str) and executable.startswith('/') and '..' not in Path(executable).parts
         and executable.endswith('/Mouse Browser.app/Contents/MacOS/Mouse Browser')
         and executable == process.get('executable') and isinstance(profile, str)
         and re.fullmatch(r'mouse-gesture-profile\.[A-Za-z0-9]+', profile)
         and profile == process.get('profileName') and process.get('sameOwnedExecutable') is True
         and isinstance(process.get('exit'), dict) and set(process['exit']) == {'code', 'signal'}
         and integer(process['exit']['code'], 0, 0) and process['exit']['signal'] is None,
         'Exact installed editor process or owned profile differs')
    names = {'executable': 'executableSha256', 'asar': 'asarSha256', 'nativeAddon': 'nativeAddonSha256'}
    need(set(witness.get('installed', {})) == set(names), 'Exact installed editor members required')
    for name, field in names.items():
        value = witness['installed'][name]
        need(isinstance(value, dict) and set(value) == {'size', 'sha256'} and integer(value['size'], 1)
             and isinstance(value['sha256'], str) and re.fullmatch('[0-9a-f]{64}', value['sha256'])
             and value['sha256'] == installed[field], 'Editor exercised another installed package member: ' + name)
    files = ('editor-transfer-native.json', 'editor-transfer-before.png',
             'editor-transfer-preview.png', 'editor-transfer-pasted.png')
    need(set(witness.get('files', {})) == set(files), 'Exact editor proof file identities required')
    for name in files:
        need(witness['files'][name] == identity(directory / name), 'Editor proof file changed: ' + name)

    def exact(actual, expected, reason):
        need(json.dumps(actual, sort_keys=True, allow_nan=False, separators=(',', ':')) ==
             json.dumps(expected, sort_keys=True, allow_nan=False, separators=(',', ':')), reason)

    exact(raw['consent'], {'fixtureSupplied': True, 'physicalClickVerified': False,
          'actions': ['open_capture', 'native_clipboard', 'native_clipboard'], 'responses': [1, 1, 1]},
          'Native editor consent scope or explicit fixture disclosure differs')
    editor = raw['editor']
    need(isinstance(editor, dict) and set(editor) == {'opened', 'region', 'cropped', 'draw', 'drawn', 'copied'},
         'Editor crop and revision ledger is missing')
    for name in ('opened', 'cropped', 'drawn', 'copied'):
        value = editor[name]
        need(isinstance(value, dict) and set(value) == {'session', 'revision', 'width', 'height', 'homeSource'}
             and all(integer(value[key], 1) for key in ('session', 'revision', 'width', 'height'))
             and value['width'] * value['height'] <= 40000000 and isinstance(value['homeSource'], str)
             and re.fullmatch('[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}', value['homeSource']),
             'Exact approved editor target is missing: ' + name)
    opened, cropped, drawn, copied = (editor[key] for key in ('opened', 'cropped', 'drawn', 'copied'))
    need(opened['width'] >= 129 and opened['height'] >= 97
         and all((value['session'], value['homeSource']) == (opened['session'], opened['homeSource'])
                 for value in (cropped, drawn, copied))
         and opened['revision'] < cropped['revision'] < drawn['revision']
         and copied == drawn and all((value['width'], value['height']) == (128, 96)
                                     for value in (cropped, drawn, copied)),
         'Editor source, session, current revision or exact crop changed')
    region = editor['region']
    expected_region = [0, 0, 128.25 / opened['width'] * 100, 96.25 / opened['height'] * 100]
    need(isinstance(region, list) and len(region) == 4
         and all(number(actual, 0, 100) and abs(actual - wanted) < 1e-9
                 for actual, wanted in zip(region, expected_region)), 'Native editor region differs')
    exact(editor['draw'], {'tool': 'line', 'points': [[12.5, 50], [87.5, 50]], 'color': '#ee364b', 'width': 8},
          'Native editor annotation differs')
    image_rows = raw['images']
    need(isinstance(image_rows, dict) and set(image_rows) == {'before', 'preview', 'pasted'},
         'Editor PNG lineage is missing')
    images, pixels = {}, {}
    for key in ('before', 'preview', 'pasted'):
        name = 'editor-transfer-' + key + '.png'
        images[key], pixels[key] = png(directory / name, LIMITS['preview'])
        need((images[key]['width'], images[key]['height']) == (128, 96), 'Native editor PNG dimensions differ')
        exact(image_rows[key], {'file': name, **images[key]}, 'Editor PNG digest or dimensions were substituted')
    before, preview, pasted = (images[key] for key in ('before', 'preview', 'pasted'))
    need(before['sha256'] != preview['sha256'] and preview == pasted,
         'Editor preview or pasted file reused stale pixels or different bytes')
    before_pixel, preview_pixel = pixels['before'], pixels['preview']
    stroke = [238, 54, 75, 255]
    need(before_pixel(64, 48) != stroke and preview_pixel(64, 48) == stroke,
         'Fresh editor annotation is missing from the actual PNG')
    changed = 0
    for y in range(96):
        for x in range(128):
            old, new = before_pixel(x, y), preview_pixel(x, y)
            changed += old != new
            if not (11 <= x <= 116 and 43 <= y <= 52):
                need(old == new, 'Editor export contains changed pixels outside the selected annotation')
            if 24 <= x < 104 and 46 <= y < 50:
                need(new == stroke, 'Editor line interior contains stale or incorrect pixels')
    need(320 <= changed <= 1060, 'Editor did not export only the bounded fresh line')
    exact(raw['pixels'], {'stroke': {'x': 64, 'y': 48, 'before': before_pixel(64, 48), 'after': preview_pixel(64, 48)},
          'unchanged': {'x': 16, 'y': 16, 'before': before_pixel(16, 16), 'after': preview_pixel(16, 16)}},
          'Reported editor pixels differ from the actual PNG bytes')
    exact(raw['destination'], {'site': 'DeepSeek', 'context': 'confirmed-additional', 'contextCount': 2,
          'pastesBefore': 0, 'pastesAfter': 1, 'sendsBefore': 0, 'sendsAfterPaste': 0, 'sendsAfterSend': 1,
          'sendsAfterReplay': 1, 'repeatedSendDenied': True, 'fileName': 'Mouse.png', 'mimeType': 'image/png',
          'pngFiles': 1, 'caption': '', 'size': preview['size'], 'sha256': preview['sha256'],
          'outgoing': {'messageCount': 1, 'imageCount': 1, 'caption': '',
                       'size': preview['size'], 'sha256': preview['sha256']}},
          'Exact editor PNG was not pasted and explicitly sent once to the confirmed fixture context')
    return {'passed': True, 'fixtureOnly': True, 'physicalUserDeviceVerified': False,
            'nativeEditorTransferVerified': True, 'preview': preview, 'changedPixels': changed}


def verify_worker(tree):
    tree = Path(tree)
    pin = read(tree / 'tools/fixtures/mouse694-relay-worker.json')
    need(set(pin) == {'schema', 'workerSourceCommit', 'workerSourcePath', 'snapshotPath', 'size', 'sha256'}
         and pin['schema'] == 1 and pin['workerSourcePath'] == 'worker/index.js'
         and pin['snapshotPath'] == 'tools/fixtures/mouse694-relay-worker.mjs'
         and pin['workerSourceCommit'] == '5a017312fa44b4fed5a2c1166c231d4e2a596257'
         and pin['size'] == 27261
         and pin['sha256'] == '4d81991d6055884a04cabd163773c594415f829c005db1ef90f00c130373dbba',
         'Reviewed actual Worker commit or exact code pin differs')
    actual = identity(tree / pin['snapshotPath'])
    need(actual == {key: pin[key] for key in ('size', 'sha256')}, 'Actual Worker snapshot differs from reviewed Sites source')
    return actual


def verify_native(raw, witness, keychain, installed, source, execution, directory):
    for report in (raw, witness):
        need(report.get('schema') == 1 and report.get('version') == VERSION and report.get('passed') is True
             and report.get('fixtureOnly') is True and report.get('physicalUserDeviceVerified') is False,
             'Installed room capture acceptance failed')
        execution_identity(report, source, execution)
    need(raw.get('stage') == 'complete' and 'error' not in raw, 'Native room capture did not finish')
    native, process = raw.get('native', {}), witness.get('native', {})
    need(integer(native.get('pid'), 1) and native.get('pid') == process.get('pid')
         and native.get('packaged') is True and native.get('platform') == 'darwin'
         and native.get('arch') == 'arm64' and native.get('electron') == '44.5.0'
         and isinstance(native.get('executable'), str) and native['executable'] == process.get('executable')
         and re.search(r'/mouse694-room-capture-[^/]+/Applications/Mouse Browser\.app/Contents/MacOS/Mouse Browser$',
                       native['executable']) and process.get('sameOwnedExecutable') is True
         and process.get('exit') == {'code': 0, 'signal': None}, 'Exact installed room capture process is missing')
    names = {'executable': 'executableSha256', 'asar': 'asarSha256', 'nativeAddon': 'nativeAddonSha256'}
    need(set(witness.get('installed', {})) == set(names), 'Exact installed room capture members required')
    for name, field in names.items():
        value = witness['installed'][name]
        need(isinstance(value, dict) and set(value) == {'size', 'sha256'}
             and integer(value['size'], 1) and isinstance(value['sha256'], str)
             and re.fullmatch('[0-9a-f]{64}', value['sha256']) and value['sha256'] == installed[field],
             'Room capture exercised another installed package member: ' + name)
    need(all(keychain.get(key) is True for key in ('ok', 'testOnly', 'activated', 'restored',
                                                 'ownedKeychainRemoved', 'ownedProcessesExitedBeforeRestore'))
         and keychain.get('loginKeychainModified') is False, 'Room capture Keychain lifecycle failed')
    names = ('room-capture-native.json', 'room-capture-preview.png', 'room-capture-local.png', 'room-capture-region.png')
    need(set(witness.get('files', {})) == set(names), 'Exact room capture file identities required')
    for name in names:
        need(witness['files'][name] == identity(directory / name), 'Room proof file changed: ' + name)
    need(raw.get('guards') == dict.fromkeys(GUARDS, True), 'A room capture denial or ABA case is missing')
    phases = raw.get('phaseLayouts', {})
    need(set(phases) == {'readingEmits', 'applied', 'duringRead'}
         and all(integer(value, 1, 1000) for value in phases.values())
         and phases['readingEmits'] == phases['applied'] >= phases['duringRead'],
         'Actual status-triggered native layouts were not exercised')
    capture = raw.get('capture', {})
    need(capture.get('windows') == capture.get('nativeReads') == 12 and capture.get('budgetMs') == 2500
         and integer(capture.get('elapsedMs'), 0, 30000) and number(capture.get('scale'), 0.5, 4)
         and integer(capture.get('statusRelayoutsDuringCapture'), 1, phases['duringRead']),
         'Actual twelve-pane capture with overlapping status layouts is missing')
    reads = raw.get('reads')
    need(isinstance(reads, list) and 29 <= len(reads) <= 84, 'Native readback ledger is missing')
    for row in reads:
        need(row.get('page') in SOURCES and row.get('phase') in ('capture', 'capture-region', *ABA)
             and integer(row.get('elapsedMs'), 0, 30000), 'Unexpected native captured source or phase')
        expected = {'x': 12 if row['page'] == 'pane1' else 0, 'y': 0, 'width': 180, 'height': 112}
        need(row.get('rect') == expected, 'Native readback did not use the permitted clipped rectangle')
        scales, dimensions = row.get('scales'), row.get('dimensions')
        need(type(row.get('empty')) is bool and (row['phase'] not in ('capture', 'capture-region') or row['empty'] is False),
             'Successful native capture returned an empty image')
        minimum = 0 if row['empty'] else 1
        need(isinstance(scales, list) and minimum <= len(scales) <= 4 and all(number(scale, 0.5, 4) for scale in scales)
             and isinstance(dimensions, list) and len(dimensions) == len(scales)
             and all(item.get('scale') == scale and integer(item.get('width'), minimum, 4096)
                     and integer(item.get('height'), minimum, 4096) for item, scale in zip(dimensions, scales)),
             'Native image dimensions or representations are missing')
    need([row['page'] for row in reads if row['phase'] == 'capture'] == list(SOURCES),
         'Successful capture did not read every permitted pane exactly once')
    need([row['page'] for row in reads if row['phase'] == 'capture-region'] == list(SOURCES),
         'Region capture did not read every permitted pane exactly once')
    for phase in ABA:
        need(any(row['phase'] == phase for row in reads), 'ABA case did not overlap a native read: ' + phase)
    need(raw.get('delivery') == {'pastes': 1, 'sends': 1, 'repeatedSendDenied': True,
                                'approvals': ['copy', 'type', 'send'], 'sourceScriptCalls': 0},
         'Local attachment, separate send or source-chat exclusion differs')
    preview, preview_pixel = png(directory / 'room-capture-preview.png', LIMITS['preview'])
    full, full_pixel = png(directory / 'room-capture-local.png', 8 * 1024 * 1024)
    need((full['width'], full['height']) == (720, 448) and full['size'] > LIMITS['preview']
         and preview['width'] < full['width'] and preview['height'] < full['height'],
         'Dense native image did not exercise bounded preview resampling')
    for name, observed in (('preview', preview), ('full', full)):
        reported = capture.get(name, {})
        need(reported.get('file') == 'room-capture-' + ('local' if name == 'full' else name) + '.png'
             and {key: reported.get('bytes' if key == 'size' else key) for key in observed} == observed,
             'Native PNG metadata differs from independently read bytes')
    for name, observed, pixel in (('preview', preview, preview_pixel), ('full', full, full_pixel)):
        def probe(x, y):
            return pixel(x * observed['width'] // 720, y * observed['height'] // 448)
        actual = [probe((index % 4) * 180 + 90, (index // 4 + (0 if index < 4 else 1)) * 112 + 60)
                  for index in range(12)]
        colors(actual)
        reported = capture['preview'] if name == 'preview' else capture
        need(reported.get('colors') == actual and reported.get('gap') == probe(360, 170) == NEUTRAL,
             'Native PNG allowed colors or excluded pane differs')
    need(capture.get('corner') == full_pixel(0, 111) == NEUTRAL,
         'Rounded clipped native corner includes excluded pixels')
    region = raw.get('region', {})
    need(region.get('selection') == [0, 0, 50, 100] and region.get('nativeReads') == 12,
         'Native half-room selection is missing or differs')
    cropped, cropped_pixel = png(directory / 'room-capture-region.png', 8 * 1024 * 1024)
    reported = region.get('full', {})
    need((cropped['width'], cropped['height']) == (360, 448)
         and reported.get('file') == 'room-capture-region.png'
         and {key: reported.get('bytes' if key == 'size' else key) for key in cropped} == cropped,
         'Native cropped PNG differs from delivered bytes')
    indices = [0, 1, 4, 5, 8, 9]
    observed = [cropped_pixel((i % 4) * 180 + 90, (i // 4 + (0 if i < 4 else 1)) * 112 + 60)
                for i in indices]
    for i, value in zip(indices, observed):
        expected = [36 + (i % 4) * 52, 44 + (i // 4) * 71, 178 - i * 8, 255]
        need(value[3] == 255 and all(abs(a - b) <= 3 for a, b in zip(value, expected)),
             'Native region color probe differs')
    need(region.get('colors') == observed
         and region.get('gap') == cropped_pixel(180, 170) == NEUTRAL
         and region.get('corner') == cropped_pixel(0, 111) == NEUTRAL,
         'Native region contains wrong or excluded pixels')
    text = '\n'.join('Строка ' + str(index + 1) + ' — точный многострочный текст Mouse94.' for index in range(140))
    need(raw.get('composer') == {'fixtureSite': 'DeepSeek', 'textLength': len(text),
                                'textSha256': hashlib.sha256(text.encode()).hexdigest(),
                                'textEcho': True, 'textAndImageEcho': True, 'imageOnlyEcho': True,
                                'sends': 3, 'repeatedSendDenied': True, 'clearText': True,
                                'removeAttachment': True, 'clearAll': True},
         'Native composer text, image, echo, duplicate or clear regression is missing')
    verify_native_input(raw.get('nativeInput'))
    return preview


def verify_relay(report, preview, execution, tree):
    need(report.get('schema') == 1 and report.get('passed') is True and report.get('nativeInput') is True
         and report.get('physicalUserDeviceVerified') is False and report.get('limits') == LIMITS,
         'Actual-worker native image contract did not pass with the shipped limits')
    need(report.get('preview') == preview, 'Relay used a different room preview')
    need(report.get('worker') == verify_worker(tree)
         and report.get('transport') == identity(tree / 'desktop/mouse-home-transport.cjs'),
         'Relay or installed native transport differs from the exact reviewed source')
    observed = report.get('execution', {})
    need(observed.get('platform') == 'darwin' and observed.get('arch') == 'arm64'
         and isinstance(observed.get('node'), str) and re.fullmatch(r'v24\.[0-9]+\.[0-9]+', observed['node'])
         and (observed.get('sha'), observed.get('runId'), observed.get('runAttempt')) ==
         (execution['sha'], execution['runId'], execution['attempt']), 'Relay contract reused another execution')
    for name in ('actualNativeSeal', 'actualWorkerFetch', 'encrypted', 'imageResultBytesEqual',
                 'crossOwnerReplyDenied', 'queueCleared'):
        need(report.get(name) is True, 'Native relay image guarantee missing: ' + name)


def verify(directory, installed, source, execution, tree):
    directory, tree = Path(directory), Path(tree)
    need(directory.is_dir() and not directory.is_symlink(), 'Exact room capture proof directory required')
    preview = verify_native(read(directory / 'room-capture-native.json'), read(directory / 'room-capture-install.json'),
                            read(directory / 'room-capture-keychain.json'), installed, source, execution, directory)
    verify_relay(read(directory / 'relay-image-contract.json'), preview, execution, tree)
    return {'passed': True, 'fixtureOnly': True, 'physicalUserDeviceVerified': False,
            'nativeRoomPixelsVerified': True, 'statusLayoutRaceVerified': True,
            'nativeRegionPixelsVerified': True, 'nativeComposerFixtureVerified': True,
            'nativePageInputVerified': True, 'nativeStopCancellationVerified': True,
            'relayImageContractVerified': True, 'preview': preview}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check-worker', action='store_true', required=True)
    parser.add_argument('--source-tree', type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    verify_worker(args.source_tree)
    print('MOUSE_694_ACTUAL_WORKER_SOURCE_OK')
