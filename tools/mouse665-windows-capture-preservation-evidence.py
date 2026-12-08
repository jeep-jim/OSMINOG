#!/usr/bin/env python3
"""Independent readers for preserved source UI and original screenshot pixels."""
from pathlib import Path
import hashlib
import importlib.util
import json
import math
import re


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_').replace('.', '_'), Path(__file__).with_name(name))
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


pixels = load('mouse660-avatar-pixels.py')
windows = load('mouse665-windows-common.py')
owner_pixels = load('mouse665-windows-owner-pixels.py')
SCENES = [('settings', 'light', '#settings-dialog'), ('room-tabs', 'dark', '#room-tabs-panel'),
          ('nora', 'dark', '#desktop-tray'), ('temperature', 'light', '#temperature-panel'),
          ('address-menu', 'dark', '#mouse-address-pages'), ('hints', 'light', '#address-suggestions'),
          ('library', 'dark', '#library-dialog')]
SOURCES = ['desktop/mouse/capture-priority.js', 'desktop/mouse/capture.js', 'desktop/mouse/capture-core.js',
           'desktop/mouse/browser.js', 'desktop/mouse/browsing.js', 'desktop/mouse/settings-panel.js', 'desktop/mouse/address-tools.js',
           'desktop/mouse/room-tabs.js', 'desktop/mouse/desktops.js', 'desktop/mouse/index.html',
           'desktop/mouse/input-correction.js', 'desktop/mouse/input-language-ui.js', 'desktop/mouse/mouse-613-ui.js',
           'tools/mouse665-capture-preservation-ui-check.cjs', 'tools/mouse-room-tabs-ui-check.cjs',
           'tools/mouse-port-ui-check.cjs', 'desktop/mouse-665-windows-capture-preservation-smoke.cjs', 'desktop/mouse-desktops.cjs', 'desktop/mouse-665-room-capacity-smoke.cjs']


def need(value, message):
    if not value:
        raise ValueError('capture preservation: ' + message)


def digest(value):
    return hashlib.sha256(value).hexdigest()


def read(file):
    need(file.is_file() and not file.is_symlink() and file.stat().st_size <= 8 * 1024**2, 'bounded regular JSON required')
    return windows.strict_json(file.read_text())


def numeric(value):
    return type(value) in (int, float) and math.isfinite(value)


def same(left, right):
    """Keep JSON booleans, integers and fractional numbers distinct."""
    return json.dumps(left, sort_keys=True, allow_nan=False) == json.dumps(right, sort_keys=True, allow_nan=False)


def rectangle(value):
    return type(value) is dict and all(numeric(value.get(k)) for k in ('x', 'y', 'width', 'height')) and value['width'] > 0 and value['height'] > 0


def hints_ready(value):
    """Bind the accepted popup to the actual input's nonempty library result."""
    if type(value) is not dict:
        return False
    query, expected, ready = (value.get(key) for key in ('query', 'expected', 'ready'))
    if type(query) is not str or not 0 < len(query) <= 2000 or '\n' in query or '\r' in query:
        return False
    if type(expected) is not list or not 0 < len(expected) <= 8 or type(ready) is not dict:
        return False
    if ready.get('query') != query or ready.get('focused') is not True or ready.get('expanded') != 'true' or ready.get('open') is not True or ready.get('visible') is not True:
        return False
    rows = ready.get('rows')
    if type(rows) is not list or len(rows) != len(expected):
        return False
    for index, (source, row) in enumerate(zip(expected, rows)):
        if type(source) is not dict or type(source.get('title')) is not str or type(source.get('value')) is not str or not source['value']:
            return False
        if type(row) is not dict or row.get('id') != 'address-option-' + str(index) or row.get('role') != 'option' or row.get('title') != source['title'] or row.get('value') != source['value']:
            return False
    return True


def nora_root_target(target, before):
    """Independently reconstruct the narrowly allowed modal root hit."""
    if type(target) is not dict or target.get('direct') is not False or target.get('backdrop') is not False or not rectangle(target.get('rect')):
        return False
    x, y = target.get('x'), target.get('y')
    if not numeric(x) or not numeric(y):
        return False
    witness = target.get('rootRetarget')
    if type(witness) is not dict or (witness.get('root'), witness.get('tag')) not in (('documentElement', 'HTML'), ('body', 'BODY')):
        return False
    if type(witness.get('id')) is not str or target.get('hit') != (witness['id'] or witness['tag']):
        return False
    button, viewport = witness.get('button'), witness.get('viewport')
    if type(button) is not dict or button.get('id') != 'screenshot-button' or button.get('tag') != 'BUTTON' or button.get('hidden') is not False or button.get('disabled') is not False:
        return False
    if type(button.get('display')) is not str or button['display'] in ('', 'none') or button.get('visibility') != 'visible':
        return False
    if type(viewport) is not dict or not all(numeric(viewport.get(k)) and viewport[k] > 0 for k in ('width', 'height')) or viewport != before.get('viewport'):
        return False
    rect = target['rect']
    if x != rect['x'] + rect['width'] / 2 or y != rect['y'] + rect['height'] / 2 or not 0 <= x < viewport['width'] or not 0 <= y < viewport['height']:
        return False
    dialogs, count = witness.get('dialogs'), witness.get('dialogCount')
    if type(dialogs) is not list or type(count) is not int or not 1 <= count <= 32 or len(dialogs) != count:
        return False
    for dialog in dialogs:
        if type(dialog) is not dict or dialog.get('tag') != 'DIALOG' or type(dialog.get('id')) is not str or dialog.get('open') is not True or type(dialog.get('modal')) is not bool or type(dialog.get('hidden')) is not bool:
            return False
        if any(type(dialog.get(k)) is not str or not dialog[k] for k in ('display', 'visibility')):
            return False
        bounds = dialog.get('rect')
        if type(bounds) is not dict or not all(numeric(bounds.get(k)) for k in ('x', 'y', 'width', 'height')) or bounds['width'] < 0 or bounds['height'] < 0:
            return False
    modals = [dialog for dialog in dialogs if dialog['modal']]
    if len(modals) != 1:
        return False
    nora, panel = modals[0], before.get('panel', {})
    if nora['id'] != 'desktop-tray' or nora['hidden'] or nora['display'] == 'none' or nora['visibility'] != 'visible' or not rectangle(nora['rect']):
        return False
    if panel.get('selector') != '#desktop-tray' or panel.get('open') is not True or panel.get('hidden') is not False or panel.get('visible') is not True or nora['rect'] != panel.get('rect'):
        return False
    for dialog in dialogs:
        bounds = dialog['rect']
        if not dialog['hidden'] and dialog['display'] != 'none' and dialog['visibility'] == 'visible' and bounds['x'] <= x < bounds['x'] + bounds['width'] and bounds['y'] <= y < bounds['y'] + bounds['height']:
            return False
    return True


def png(directory, row, name, origin):
    need(type(row) is dict and row.get('name') == name and row.get('source') == origin, 'exact PNG name/source differs')
    file = directory / name
    need(file.is_file() and not file.is_symlink() and 24 < file.stat().st_size <= 32 * 1024**2, 'bounded regular PNG required')
    raw = file.read_bytes()
    need(row.get('size') == len(raw) and row.get('sha256') == digest(raw), 'PNG bytes differ')
    image = pixels.decode_png(raw)
    need((row.get('width'), row.get('height')) == (image['width'], image['height']), 'PNG dimensions differ')
    bgra = bytearray(image['data'])
    bgra[0::4], bgra[2::4] = image['data'][2::4], image['data'][0::4]
    need(row.get('pixelsSha256') == digest(bgra), 'decoded straight-alpha pixels differ')
    return image


def source_state(value, selector):
    panel = value.get('panel', {})
    need(panel.get('selector') == selector and panel.get('open') is True and panel.get('hidden') is False
         and panel.get('visible') is True and rectangle(panel.get('rect')) and value.get('captureOpen') is False,
         'the actual requested panel must still be visible before acquisition')
    workspace = value.get('workspace', {})
    need(type(workspace.get('ids')) is list and workspace['ids'] and len(workspace['ids']) == len(set(workspace['ids']))
         and isinstance(workspace.get('desktopId'), str) and workspace.get('tree') and isinstance(workspace.get('slots'), dict),
         'live room identity and exact slots required')
    need(type(value.get('focus')) is dict and isinstance(value['focus'].get('tag'), str), 'source focus/caret required')


def opaque_match(reference, actual, rect, viewport):
    need((reference['width'], reference['height']) == (actual['width'], actual['height']), 'local original dimensions differ')
    sx, sy = reference['width'] / viewport['width'], reference['height'] / viewport['height']
    opaque = mismatched = 0
    for y in range(math.ceil(rect['y'] * sy), math.floor((rect['y'] + rect['height']) * sy)):
        for x in range(math.ceil(rect['x'] * sx), math.floor((rect['x'] + rect['width']) * sx)):
            need(0 <= x < reference['width'] and 0 <= y < reference['height'], 'panel rectangle exceeds the source bitmap')
            i = (y * reference['width'] + x) * 4
            if reference['data'][i + 3] != 255:
                continue
            opaque += 1
            mismatched += reference['data'][i:i + 4] != actual['data'][i:i + 4]
    return {'opaque': opaque, 'mismatched': mismatched, 'matched': opaque >= 64 and mismatched == 0}


def foreground_match(reference, actual, ui, window, zoom):
    content, physical, display = window['contentBounds'], window['expectedPhysicalBounds'], window['display']['physicalBounds']
    need(rectangle(content) and rectangle(physical) and rectangle(display) and numeric(zoom) and zoom > 0, 'actual window/display mapping required')
    viewport = ui['viewport']
    need(all(numeric(viewport.get(k)) and viewport[k] > 0 for k in ('width', 'height')), 'CSS viewport required')
    sx, sy = reference['width'] / viewport['width'], reference['height'] / viewport['height']
    scale_x, scale_y = physical['width'] / content['width'], physical['height'] / content['height']
    witnesses = ui.get('witnesses')
    need(type(witnesses) is list and 2 <= len(witnesses) <= 8, 'bounded real opaque glyph regions required')
    rows = []
    for witness in witnesses:
        rect, color = witness.get('bounds'), witness.get('color')
        need(rectangle(rect) and type(color) is list and len(color) == 3 and all(type(c) is int and 0 <= c <= 255 for c in color), 'actual computed foreground required')
        ink = missing = 0
        for y in range(math.ceil(rect['y'] * sy), math.floor((rect['y'] + rect['height']) * sy)):
            for x in range(math.ceil(rect['x'] * sx), math.floor((rect['x'] + rect['width']) * sx)):
                need(0 <= x < reference['width'] and 0 <= y < reference['height'], 'glyph exceeds the shell bitmap')
                i = (y * reference['width'] + x) * 4
                a = reference['data'][i:i + 4]
                if a[3] != 255 or any(abs(a[k] - color[k]) > 2 for k in range(3)):
                    continue
                ink += 1
                px = math.floor(physical['x'] - display['x'] + (x + .5) / sx * zoom * scale_x)
                py = math.floor(physical['y'] - display['y'] + (y + .5) / sy * zoom * scale_y)
                if not (0 <= px < actual['width'] and 0 <= py < actual['height']):
                    missing += 1
                    continue
                j = (py * actual['width'] + px) * 4
                b = actual['data'][j:j + 4]
                missing += b[3] != 255 or any(abs(a[k] - b[k]) > 2 for k in range(3))
        rows.append({**witness, 'ink': ink, 'missing': missing, 'eligible': ink >= 16})
    eligible = [row for row in rows if row['eligible']]
    return {'tolerance': 2, 'minimumInk': 16, 'rows': rows,
            'matched': len(eligible) >= 2 and all(row['missing'] == 0 for row in eligible)}


def passive_owner(value, pid, hwnd):
    need(type(value) is dict and set(value) == {'schema', 'pid', 'hwnd', 'contentBounds', 'physicalBounds',
         'observation', 'startedAt', 'completedAt', 'elapsedMs'} and type(value['schema']) is int and value['schema'] == 1
         and type(value['pid']) is int and value['pid'] == pid and value['hwnd'] == hwnd,
         'local acquisition needs the same actual owning process and HWND')
    content, physical = value['contentBounds'], value['physicalBounds']
    need(rectangle(content) and set(content) == {'x', 'y', 'width', 'height'}
         and rectangle(physical) and set(physical) == set(content) and all(type(n) is int for n in physical.values())
         and .5 <= physical['width'] / content['width'] <= 4 and .5 <= physical['height'] / content['height'] <= 4,
         'actual local client DIP/physical mapping required')
    observation = value['observation']
    owner_pixels.wheel_observation(observation, pid, hwnd, physical)
    expected = {'hwnd': hwnd, 'pid': pid, 'foreground': hwnd, 'visible': True, 'minimized': False,
                'cloaked': False, 'cloakedHresult': 0, 'clientBounds': physical}
    need(type(observation['schema']) is int and type(observation['ownershipChecks']) is int
         and json.dumps(observation['state'], sort_keys=True, allow_nan=False) == json.dumps(expected, sort_keys=True),
         'local ownership observation has substituted types or state')
    need(all(numeric(value.get(key)) for key in ('startedAt', 'completedAt', 'elapsedMs'))
         and value['completedAt'] >= value['startedAt'] and 0 <= value['elapsedMs'] <= 3500,
         'local owner observation exceeded its original bounded acquisition deadline')
    return value


def client_pixels(client, screen, crop):
    need((client['width'], client['height']) == (crop['width'], crop['height']), 'native client crop dimensions differ')
    for y in range(crop['height']):
        left = ((y + crop['y']) * screen['width'] + crop['x']) * 4
        row = client['data'][y * crop['width'] * 4:(y + 1) * crop['width'] * 4]
        need(row == screen['data'][left:left + crop['width'] * 4] and all(a == 255 for a in row[3::4]),
             'native client PNG differs from the unscaled opaque first screen pixels')


def verify_native(directory, notebook):
    directory = Path(directory)
    file = directory / 'capture-preservation65.json'
    proof = read(file)
    need(proof.get('schema') == 'mouse65-capture-preservation-native/v1' and proof.get('passed') is True
         and proof.get('actualInstalled') is True and proof.get('fixtureOnly') is True
         and proof.get('physicalUserDeviceVerified') is False and proof.get('platform') == 'win32'
         and proof.get('arch') == 'x64' and proof.get('version') == '6.0.65', 'installed Windows65 proof required')
    need(all(proof.get(key) == notebook.get(key) for key in ('pid', 'source', 'execution', 'package', 'installed')),
         'same installed notebook process, source/execution and bytes required')
    need(type(proof.get('pid')) is int and proof['pid'] > 0 and type(proof.get('hwnd')) is str
         and re.fullmatch(r'[1-9][0-9]*', proof['hwnd']) and int(proof['hwnd']) < 2**64, 'actual process and owning HWND required')
    expected = [(name, theme, selector, trigger) for name, theme, selector in SCENES for trigger in ('button', 'shortcut')]
    rows = proof.get('rows')
    need(type(rows) is list and len(rows) == len(expected), 'complete native scene/entry matrix required')
    for row, (scene, theme, selector, trigger) in zip(rows, expected):
        need([row.get(k) for k in ('scene', 'theme', 'selector', 'trigger')] == [scene, theme, selector, trigger], 'native scene matrix differs')
        before, acquisition = row.get('before', {}), row.get('acquisition', {})
        source_state(before, selector)
        if scene == 'hints':
            need(hints_ready(row.get('hints')), 'typed owned query and matching actual suggestion rows required')
        need(acquisition.get('before') == acquisition.get('after') == before, 'panel/focus changed before the first immutable capture')
        times = [row.get('startedAt'), acquisition.get('startedAt'), acquisition.get('completedAt'), row.get('completedAt')]
        need(all(numeric(t) for t in times) and times == sorted(times), 'actual acquisition/cancel chronology required')
        event = row.get('input', {})
        need(event.get('source') == 'User32' and type(event.get('pid')) is int and event['pid'] == proof['pid']
             and event.get('posted') is True and event.get('type') == trigger, 'real OS input required')
        prefix = 'capture65-' + scene + '-' + trigger
        reference = png(directory, row.get('shell'), prefix + '-shell.png', 'original production shell acquisition' if trigger == 'button' else 'shell readback after immutable first OS acquisition')
        frozen = png(directory, row.get('frozen'), prefix + '-frozen.png', 'production capture editor original bitmap')
        if trigger == 'button':
            target, point, content, zoom = event.get('target', {}), event.get('point', {}), event.get('content'), event.get('zoom')
            need(rectangle(target.get('rect')) and rectangle(content) and numeric(zoom) and zoom > 0
                 and (target.get('direct') is True or scene == 'nora' and (target.get('backdrop') is True or nora_root_target(target, before))), 'actual uncovered footer hit required')
            need(abs(point.get('x', -99999) - (content['x'] + target['x'] * zoom)) <= .51
                 and abs(point.get('y', -99999) - (content['y'] + target['y'] * zoom)) <= .51,
                 'User32 point differs from actual footer geometry')
            need(event.get('pointer', {}).get('postAccess') is True and type(event['pointer'].get('warpResult')) is int
                 and event['pointer']['warpResult'] == 0, 'native pointer authorization/position required')
            owner = acquisition.get('nativeOwner', {})
            a, b = (passive_owner(owner.get(phase), proof['pid'], proof['hwnd']) for phase in ('before', 'after'))
            need(a['contentBounds'] == b['contentBounds'] == content and a['physicalBounds'] == b['physicalBounds']
                 and acquisition['startedAt'] <= a['startedAt'] <= a['completedAt'] <= b['startedAt'] <= b['completedAt'] <= acquisition['completedAt'],
                 'own native window or acquisition chronology changed around original shell pixels')
            physical = event.get('physicalPoint', {})
            need(set(physical) == {'x', 'y'} and all(type(n) is int for n in physical.values())
                 and same(physical, event.get('cursorAfter')), 'actual User32 physical cursor readback required')
            bounds = a['physicalBounds']
            need(all(bounds[axis] <= physical[axis] < bounds[axis] + bounds[extent]
                     and abs(physical[axis] - (bounds[axis] + (point[axis] - content[axis]) * bounds[extent] / content[extent])) <= 1
                     for axis, extent in (('x', 'width'), ('y', 'height'))), 'physical pointer differs from its actual owner client mapping')
            need(any(e.get('type') == 'pointerdown' and e.get('trusted') is True and e.get('route') == 'button'
                     and type(e.get('button')) is int and e['button'] == 0
                     and abs(e.get('x', -99999) - target['x']) <= 1 and abs(e.get('y', -99999) - target['y']) <= 1 for e in event.get('events', [])), 'trusted initiating footer press required')
            match = opaque_match(reference, frozen, before['panel']['rect'], before['viewport'])
        else:
            need(event.get('key') == 'CTRL+ALT+S' and all(type(event.get(key, {}).get('before')) is int and type(event[key].get('after')) is int
                 and event[key].get('after') == event[key]['before'] + 1 for key in ('requests', 'captures')), 'one actual Ctrl+Alt+S request and OS acquisition required')
            need(acquisition.get('afterShell') == before and numeric(acquisition.get('shellStartedAt'))
                 and acquisition['completedAt'] <= acquisition['shellStartedAt'] <= acquisition.get('shellCompletedAt', -1),
                 'diagnostic shell readback must follow the immutable first OS frame')
            need(isinstance(acquisition.get('backend'), str) and acquisition['backend'], 'real screen acquisition backend required')
            screen = png(directory, row.get('screen'), prefix + '-screen.png', 'first production globalCapture.acquire(display) frame')
            need(screen['width'] == frozen['width'] and screen['height'] == frozen['height'] and screen['data'] == frozen['data'], 'editor bitmap differs from actual first OS image')
            client = png(directory, row.get('client'), prefix + '-client.png', 'unscaled own HWND crop of first production OS frame')
            window = windows.verify_window_capture(acquisition.get('nativeWindow'), pid=proof['pid'], hwnd=proof['hwnd'],
                        content=acquisition.get('contentBounds'), width=client['width'], height=client['height'], timeout_ms=3500)
            need(window['sourceSha256'] == row['screen']['sha256'] and window['sourcePixelSize'] == {'width': screen['width'], 'height': screen['height']}
                 and acquisition.get('display') == {key: window['display'][key] for key in ('id', 'bounds', 'scaleFactor')}
                 and numeric(acquisition.get('acquiredAt')) and acquisition['startedAt'] <= acquisition['acquiredAt'] <= acquisition['completedAt'],
                 'original screen bytes, display or acquisition instant differ from actual HWND observation')
            client_pixels(client, screen, window['cropPixels'])
            match = foreground_match(reference, screen, before, window, acquisition.get('zoom'))
        need(match == row.get('pixels') and match['matched'], 'actual source panel pixels are absent, overwritten or changed')
        suspended = row.get('suspended', {})
        need(suspended.get('panel', {}).get('open') is True and suspended['panel'].get('hidden') is False and suspended.get('workspace') == before['workspace'], 'source panel/room discarded by editor')
        need(row.get('restored') == before and same(row.get('nativeAfter'), row.get('nativeBefore'))
             and type(row.get('nativeBefore')) is list and row['nativeBefore'], 'cancel must restore exact focus/caret and original live WebContents')
        native = row['nativeBefore']
        need(all(type(page) is dict and isinstance(page.get('id'), str) and page['id']
                 and type(page.get('webContentsId')) is int and page['webContentsId'] > 0
                 and all(type(page.get(key)) is bool for key in ('visible', 'viewVisible', 'parentVisible', 'attached')) for page in native)
             and len({page['id'] for page in native}) == len(native) and len({page['webContentsId'] for page in native}) == len(native),
             'each preserved native page must carry a unique concrete live identity')
        need(same(row.get('cancel'), {'source': 'User32', 'key': 'ESC', 'pid': proof['pid'], 'posted': True}), 'native cancellation required')
        need(row.get('closed', {}).get('panel', {}).get('open') is False, 'ordinary close must still work after capture')
    menu_reader = load('mouse665-windows-native-menu-capture-evidence.py')
    menus = menu_reader.verify_native(directory, notebook)
    need(menu_reader.same(proof.get('nativeMenus'), read(directory / 'native-menu-capture65.json')),
         'native menu proof differs from the actual enclosing capture execution')
    return {'schema': proof['schema'], 'passed': True, 'caseCount': len(rows), 'pid': proof['pid'],
            'nativeMenus': menus, 'proofSha256': digest(file.read_bytes())}


def verify_renderer(directory, tree, binding):
    directory, tree = Path(directory), Path(tree)
    summary = read(directory / 'summary.json')
    need(summary.get('schema') == 'mouse65-capture-preservation-renderer/v1' and summary.get('passed') is True
         and summary.get('actualInstalled') is False and summary.get('actualNative') is False
         and summary.get('rendererPlatform') == 'win32' and summary.get('chromiumSandbox') is True
         and summary.get('errors') == [] and summary.get('source') == binding, 'source-bound sandboxed renderer success required')
    need(summary.get('sourceFiles') == {name: digest((tree / name).read_bytes()) for name in SOURCES}, 'shipped capture/runtime/driver files differ')
    need(summary.get('fixtureBoundaries') == ['native host transport', 'global shortcut delivery', 'frame acquisition'], 'renderer/native proof boundary differs')
    expected = [(platform, name, theme, selector, trigger) for platform in ('darwin', 'win32') for name, theme, selector in SCENES
                for trigger in ('button', 'keyboard-command')]
    rows = summary.get('reports')
    need(type(rows) is list and len(rows) == len(expected), 'complete renderer preservation matrix required')
    for row, (platform, scene, theme, selector, trigger) in zip(rows, expected):
        need([row.get(k) for k in ('platform', 'scene', 'theme', 'selector', 'trigger')] == [platform, scene, theme, selector, trigger], 'renderer scene matrix differs')
        before, acquisition = row.get('before', {}), row.get('acquisition', {})
        source_state(before, selector)
        need(acquisition.get('before') == acquisition.get('after') == before and row.get('restored') == before, 'source changed before capture or was not restored')
        prefix = platform + '-' + scene + '-' + trigger
        original = png(directory, acquisition.get('image'), prefix + '-source.png', 'Chromium source screenshot at capture acquisition')
        frozen = png(directory, row.get('frozen'), prefix + '-frozen.png', 'Production capture editor original bitmap')
        need((original['width'], original['height']) == (1440, 960) and frozen['data'] == original['data'], 'renderer editor discarded actual acquisition pixels')
        need(row.get('suspended', {}).get('panel', {}).get('open') is True and row['suspended']['panel'].get('hidden') is False
             and row['suspended'].get('workspace') == before['workspace'], 'editor discarded an underlying source panel')
        if trigger == 'button':
            need(any(event.get('route') == 'button' and event.get('type') == 'pointerdown' and event.get('button') == 0 and event.get('trusted') is True for event in row.get('inputs', [])), 'real Chromium pointerdown required')
        else:
            need(row.get('keyEvents') == [{'trusted': True, 'key': 'a' if platform == 'darwin' else 's', 'control': True,
                                         'alt': platform == 'win32', 'meta': False, 'shift': False}], 'real Chromium shortcut input required')
        if scene in ('room-tabs', 'temperature', 'address-menu', 'hints', 'settings'):
            need(row.get('dismiss', {}).get('panel', {}).get('open') is False, 'ordinary outside dismissal was disabled')
    need(summary.get('composite') == {'below': [0, 0, 255, 255], 'above': [128, 0, 127, 255]}, 'production canvas native stack order differs')
    return {'schema': summary['schema'], 'passed': True, 'caseCount': len(rows), 'summarySha256': digest((directory / 'summary.json').read_bytes())}
