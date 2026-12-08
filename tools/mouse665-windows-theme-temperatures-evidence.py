"""Independent Windows65 owner per-theme input, DWM, guest and OS-pixel reader."""
from collections import Counter
import hashlib
import importlib.util
import math
from pathlib import Path
import re

_spec = importlib.util.spec_from_file_location('mouse665_temperature_pixels', Path(__file__).with_name('mouse-631-acceptance.py'))
P = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(P)

def load(name):
    spec = importlib.util.spec_from_file_location('mouse665_windows_temperature_' + name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module

E = load('mouse665-windows-owner-evidence.py')
THEMES = ('light', 'dark', 'glass')
FIELDS = ('whiteTone', 'whiteTemperature', 'blackTone', 'blackTemperature')
TARGETS = {
    'light': dict(zip(FIELDS, (99, 98, 1, -99))),
    'dark': dict(zip(FIELDS, (97, -98, 99, 97))),
    'glass': dict(zip(FIELDS, (95, 96, 3, -97))),
}


def need(value, message):
    if not value:
        raise ValueError('Windows65 theme temperatures: ' + message)


def numbers(value):
    return type(value) is dict and set(value) == set(FIELDS) and all(
        type(value[key]) is int and (0 if key.endswith('Tone') else -100) <= value[key] <= 100 for key in FIELDS)


def exact(value, expected):
    if type(value) is not type(expected):
        return False
    if type(value) is dict:
        return set(value) == set(expected) and all(exact(value[key], expected[key]) for key in value)
    if type(value) is list:
        return len(value) == len(expected) and all(exact(a, b) for a, b in zip(value, expected))
    return value == expected


def bank(appearance):
    need(type(appearance) is dict, 'appearance is missing')
    seed = dict(whiteTone=appearance.get('whiteTone'), whiteTemperature=0, blackTone=55, blackTemperature=0)
    need(type(appearance.get('tones', {})) is dict, 'legacy tones must be an object')
    seed.update(appearance.get('tones', {}));need(numbers(seed), 'legacy tones are invalid')
    saved = appearance.get('themeTones', {})
    need(type(saved) is dict and set(saved) <= set(THEMES) and all(numbers(value) for value in saved.values()), 'typed three-theme map required')
    return {theme: dict(saved.get(theme, seed)) for theme in THEMES}


def rgb(value):
    need(type(value) is str, 'CSS color is missing')
    if re.fullmatch(r'#[0-9a-fA-F]{6}', value):
        return [int(value[i:i+2], 16) for i in (1, 3, 5)]
    match = re.fullmatch(r'rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)', value)
    need(match and all(0 <= int(n) <= 255 for n in match.groups()), 'CSS color is invalid')
    return list(map(int, match.groups()))


def paint(values, theme):
    rounded = lambda n: max(0, min(255, math.floor(n+.5)))
    white = rounded(160+95*values['whiteTone']/100)
    wt = values['whiteTemperature'];wo = (0, -14, -32) if wt >= 0 else (-24, -10, 0)
    n = values['blackTone'];bt = values['blackTemperature'];bo = (14, 2, -19) if bt >= 0 else (-10, -3, 12)
    result = {'white': [rounded(white+o*abs(wt)/100) for o in wo],
              'black': [rounded((v*n/55 if n <= 55 else v+(80-v)*(n-55)/45)+o*abs(bt)/100*min(1, n/55)) for v, o in zip((23, 32, 51), bo)]}
    active = wt != 0 if theme == 'light' else n != 55 or bt != 0
    for name, light, dark in [('background', (243, 245, 249), (16, 21, 30)), ('panel', (255, 255, 255), (25, 33, 46))]:
        if not active:
            result[name] = None
        elif theme == 'light':
            result[name] = [rounded(v+o*abs(wt)/100) for v, o in zip(light, wo)]
        else:
            shift = -16*(55-n)/55 if n < 55 else 10*(n-55)/45
            offsets = (9, 2, -9) if bt >= 0 else (-5, -2, 8)
            result[name] = [rounded(v+shift+o*abs(bt)/100) for v, o in zip(dark, offsets)]
    return result


def state(value, proof, choice=None, expected=None):
    need(type(value) is dict and value.get('theme') in ('light', 'dark') and value.get('choice') in THEMES, 'actual theme missing')
    selected = value['choice'];appearance = value.get('appearance');profiles = bank(appearance)
    need(choice is None or selected == choice, 'selected theme differs')
    flags = appearance.get('glass', {'top': False, 'bottom': False})
    need(type(flags) is dict and set(flags) == {'top', 'bottom'} and all(type(v) is bool for v in flags.values()), 'typed native Glass flags required')
    need(selected == ('glass' if flags == {'top': True, 'bottom': True} else value['theme']), 'Glass is not an independent choice')
    material = value.get('material', {})
    windows_material(material, value.get('nativeMaterial'), proof)
    need(exact(material['requested'], flags) and material['theme'] == value['theme'], 'actual native requested theme did not settle')
    actual = profiles[selected]
    need(numbers(value.get('quick')) and numbers(value.get('settings')) and bank(value.get('stored')) == profiles
         and value['quick'] == actual == value['settings'] and exact(value['stored'], appearance),
         'quick panel, Settings and persisted profile disagree')
    need(value.get('pressed') == [selected] and (expected is None or actual == expected), 'wrong controls profile')
    for name, color in paint(actual, value['theme']).items():
        observed = value.get('paint', {}).get(name)
        need(observed == '' if color is None else rgb(observed) == color, 'CSS does not use the selected profile: ' + name)
    return profiles


def guest(value, shell, owned, before=None):
    need(type(value) is dict and value.get('source') == 'installed owned guest WebContents isolated world'
         and type(value.get('world')) is int and value['world'] == 1296, 'actual guest isolated-world readback required')
    need(type(value.get('id')) is str and value['id'] and value['id'] == owned.get('tabId')
         and type(value.get('webContentsId')) is int and value['webContentsId'] > 0
         and type(value.get('navigationEpoch')) is int and value['navigationEpoch'] >= 0, 'owned guest identity missing')
    need(type(owned.get('webContentsId')) is int and value['webContentsId'] == owned['webContentsId']
         and value.get('timeOrigin') == owned.get('timeOrigin'), 'guest differs from the actual same-process account document')
    need(type(value.get('url')) is str and re.match(r'^https?://', value['url'])
         and value['url'] == owned.get('url')
         and value.get('documentURL') == value['url'] and value.get('readyState') == 'complete'
         and type(value.get('timeOrigin')) in (int, float) and math.isfinite(value['timeOrigin']) and value['timeOrigin'] > 0, 'loaded owned guest document missing')
    selected = bank(shell['appearance'])[shell['choice']];colors = paint(selected, shell['theme'])
    tones = {key: selected[key] for key, default in (('whiteTemperature', 0), ('blackTone', 55), ('blackTemperature', 0)) if selected[key] != default}
    expected = {'theme': shell['theme'], 'whiteTone': selected['whiteTone'], 'color': '#'+''.join(f'{n:02X}' for n in colors['white'])}
    if tones:
        expected.update(tones=tones, blackColor='#'+''.join(f'{n:02X}' for n in colors['black']))
    need(exact(value.get('main'), expected), 'main guest payload does not use the selected profile')
    black = 'blackTone' in tones or bool(tones.get('blackTemperature'))
    isolated = value.get('isolated', {})
    need(isolated.get('enabled') is (shell['theme'] == 'dark' or bool(tones.get('whiteTemperature')) or black)
         and isolated.get('color') == expected['color'] and isolated.get('pending') is False
         and type(isolated.get('marked')) is int and isolated['marked'] >= 0, 'guest has not applied the selected white tone')
    need(isolated.get('blackEnabled') is True and isolated.get('blackColor') == expected['blackColor'] if black
         else 'blackEnabled' not in isolated and 'blackColor' not in isolated, 'guest has not applied the selected black tone')
    if before is not None:
        for key in ('id', 'webContentsId', 'url', 'navigationEpoch', 'documentURL', 'timeOrigin'):
            need(exact(value.get(key), before.get(key)), 'temperature switching reloaded or replaced the owned guest: '+key)
    return True


def click_counts(mode):
    values = Counter({'#temperature-button': 1, '#temperature-panel .mouse-quick-close': 1,
                      '#temperature-panel [data-tone-kind-tab="white"]': 3})
    values.update({'#temperature-panel [data-tone-theme="'+theme+'"]': 1 for theme in THEMES})
    if mode == 'write':
        values.update({'#temperature-button': 1, '#temperature-panel .mouse-quick-close': 1,
                       '#temperature-panel [data-tone-kind-tab="white"]': 3,
                       '#temperature-panel [data-tone-kind-tab="black"]': 3,
                       '#quick-white-tone': 3, '#quick-white-temperature': 3, '#quick-black-tone': 3, '#quick-black-temperature': 2,
                       '#settings-black-temperature': 1, '#settings-button': 1,
                       '.settings-nav-item[data-settings-page="appearance"]': 1, '#settings-dialog .settings-close': 1})
        values.update({'#temperature-panel [data-tone-theme="'+theme+'"]': 1 for theme in THEMES})
    return values



def click_order(mode):
    result = ['#temperature-button']
    if mode == 'write':
        for theme in THEMES:
            result.append('#temperature-panel [data-tone-theme="'+theme+'"]')
            for index, field in enumerate(FIELDS):
                if theme == 'glass' and field == 'blackTemperature':
                    result.extend(['#temperature-panel .mouse-quick-close', '#settings-button',
                                   '.settings-nav-item[data-settings-page="appearance"]', '#settings-black-temperature',
                                   '#settings-dialog .settings-close', '#temperature-button'])
                else:
                    if index in (0, 2):
                        result.append('#temperature-panel [data-tone-kind-tab="'+('white' if index == 0 else 'black')+'"]')
                    result.append('#quick-'+re.sub('[A-Z]', lambda m: '-'+m.group().lower(), field))
    for theme in THEMES:
        result.extend(['#temperature-panel [data-tone-theme="'+theme+'"]', '#temperature-panel [data-tone-kind-tab="white"]'])
    return result + ['#temperature-panel .mouse-quick-close']


def windows_material(value, native, proof):
    need(type(value) is dict and value.get('platform') == 'win32' and value.get('theme') in ('light', 'dark')
         and value.get('colorScheme') == value['theme'] and 'failure' not in value
         and all(type(value.get(key)) is bool for key in ('reducedTransparency', 'highContrast')),
         'actual Windows material support/state required')
    for key in ('requested', 'effective'):
        need(type(value.get(key)) is dict and set(value[key]) == {'top', 'bottom'}
             and all(type(v) is bool for v in value[key].values()), 'typed Windows material panels required')
    need(type(native) is dict and exact(value.get('native'), native) and type(native.get('pid')) is int
         and native['pid'] == proof['pid'] and type(native.get('windowHandle')) is str
         and re.fullmatch(r'0x[0-9a-fA-F]+', native['windowHandle'])
         and int(native['windowHandle'], 16) == int(proof['hwnd']), 'independent DWM read names another native process/window')
    need(all(type(native.get(key)) is int for key in ('compositionHresult', 'backdropHresult'))
         and all(type(native.get(key)) is bool for key in ('compositionEnabled', 'backdropSupported'))
         and (native.get('backdropType') is None or type(native['backdropType']) is int and 0 <= native['backdropType'] <= 4),
         'DWM support/readback types are invalid')
    need(not native['compositionEnabled'] or native['compositionHresult'] == 0, 'DWM composition success contradicts its HRESULT')
    need(native['backdropHresult'] == 0 and native['backdropType'] is not None if native['backdropSupported']
         else native['backdropType'] is None, 'DWM backdrop support contradicts its HRESULT/value')
    available = (native['backdropSupported'] and native['backdropHresult'] == 0 and native['compositionHresult'] == 0
                 and native['compositionEnabled'] and not value['reducedTransparency'] and not value['highContrast'])
    active = available and any(value['requested'].values())
    if active:
        need(native['backdropType'] == 3, 'supported requested Acrylic did not become the actual DWM backdrop')
    elif native['backdropSupported']:
        need(native['backdropType'] == 1, 'disabled Acrylic left another native backdrop')
    need(exact(value['effective'], {key: bool(active and requested) for key, requested in value['requested'].items()})
         and value.get('material') == ('acrylic' if active else None), 'Windows material claim contradicts its native support/readback')
    return True


def range_input(value, field, target, proof):
    minimum = 0 if field.endswith('Tone') else -100
    need(type(value) is dict and all(type(value.get(key)) is int for key in ('min', 'max', 'value'))
         and value['min'] == minimum and value['max'] == 100 and value['value'] == target, 'native range bounds/value differ')
    start = minimum if target-minimum <= 100-target else 100
    names = ['HOME' if start == minimum else 'END'] + ['RIGHT' if target > start else 'LEFT']*abs(target-start)
    keys = value.get('keys', [])
    need(type(keys) is list and [row.get('name') for row in keys] == names, 'exact bounded native key sequence missing')
    need(all(type(value.get(key)) is int for key in ('startedAt', 'completedAt'))
         and proof['startedAt'] <= value['startedAt'] <= value['completedAt'] <= proof['completedAt'], 'actual range operation chronology missing')
    clicks = [row for row in proof['nativeInputs'] if row.get('selector') == value['selector']
              and value['startedAt'] <= row.get('at', -1) <= row.get('observedAt', -1) <= keys[0].get('at', -1)]
    need(len(clicks) == 1, 'range key lacks its exact actual native focus click')
    previous = clicks[0]['observedAt']
    for row in keys:
        need(row.get('source') == 'User32' and type(row.get('pid')) is int and row['pid'] == proof['pid']
             and type(row.get('webContentsId')) is int and row['webContentsId'] == proof['shellWebContentsId']
             and row.get('selector') == value['selector'] and row.get('posted') is True
             and type(row.get('at')) is int and type(row.get('observedAt')) is int
             and previous <= row['at'] <= row['observedAt'] <= value['completedAt'], 'owned native range key/time missing')
        logical = {'HOME': 'Home', 'END': 'End', 'LEFT': 'ArrowLeft', 'RIGHT': 'ArrowRight'}[row['name']]
        events = row.get('events', [])
        need(type(events) is list and len(events) == 2 and [e.get('type') for e in events] == ['keydown', 'keyup'],
             'every posted native range key needs its actual down/up pair')
        for event in events:
            need(event.get('key') == logical and type(event.get('code')) is str and event.get('trusted') is True
                 and event.get('focused') is True and all(event.get(key) is False for key in ('alt', 'control', 'meta', 'shift'))
                 and type(event.get('at')) is int and row['at'] <= event['at'] <= row['observedAt'],
                 'untrusted, modified, stale or wrongly focused range key')
        previous = row['observedAt']
    need(type(value.get('events')) is list and any(event.get('trusted') is True and event.get('type') == 'input'
         and type(event.get('value')) is int and event['value'] == target and type(event.get('at')) is int
         and keys[0]['at'] <= event['at'] <= keys[-1]['observedAt'] for event in value['events']), 'trusted range input never reached its target')


def live(value, account):
    need(type(value) is dict and type(value.get('pages')) is list and len(value['pages']) == 4
         and type(value.get('rooms')) is dict, 'same four account pages and room layout required')
    expected = account['before' if account['mode'] == 'write' else 'cold']['pages']
    need(len(expected) == 4, 'original account document identities missing')
    for actual, original in zip(value['pages'], expected):
        need(type(actual.get('tabId')) is str and actual['tabId'] == original['tabId']
             and type(actual.get('webContentsId')) is int and actual['webContentsId'] == original['webContentsId']
             and type(actual.get('navigationEpoch')) is int and actual['navigationEpoch'] >= 0
             and actual.get('fixture') is True and all(exact(actual.get(key), original.get(key)) for key in ('url', 'timeOrigin', 'draft', 'local')),
             'temperature changed or replaced an existing live account document')
    return True


def validate(proof, owner, account):
    mode, pid = owner.get('mode'), owner.get('pid')
    need(mode in ('write', 'read') and type(pid) is int and pid > 0 and type(proof.get('schema')) is int and proof['schema'] == 1
         and proof.get('version') == '6.0.65' and proof.get('platform') == 'win32' and proof.get('arch') == 'x64'
         and proof.get('mode') == mode and type(proof.get('pid')) is int and proof['pid'] == pid
         and proof.get('passed') is True and proof.get('actualInstalled') is True and proof.get('fixtureOnly') is True
         and proof.get('physicalUserDeviceVerified') is False, 'installed Windows owner binding missing')
    need(type(proof.get('accountId')) is int and proof['accountId'] == account.get('accountId')
         and proof.get('userData') == account.get('directory') and type(proof.get('shellWebContentsId')) is int and proof['shellWebContentsId'] > 0
         and type(proof.get('hwnd')) is str and re.fullmatch(r'[1-9][0-9]*', proof['hwnd']) and int(proof['hwnd']) < 2**64,
         'native account/profile/shell/HWND identity differs')
    snapshot = account['before' if mode == 'write' else 'cold']
    need(proof.get('sessionStoragePath') == snapshot.get('sessionStoragePath'), 'account session partition differs')
    need(all(type(proof.get(key)) is int for key in ('startedAt', 'completedAt', 'phaseDeadlineAt'))
         and owner['startedAt'] <= proof['startedAt'] <= proof['completedAt'] <= owner['completedAt']
         and proof['completedAt'] < proof['phaseDeadlineAt'] <= owner['startedAt'] + (840000 if mode == 'write' else 240000),
         'temperature helper escaped the existing owned phase budget')
    need(exact(owner.get('checks', {}).get('themeTemperatures'), proof), 'owner does not embed the exact original temperature ledger')
    current = state(proof.get('initial', {}), proof);edits = proof.get('edits', [])
    owned = snapshot['pages'][0]
    guest(proof.get('guestBefore'), proof['initial'], owned)
    live(proof.get('liveBefore'), account);live(proof.get('liveAfter'), account)
    need(exact(proof['liveBefore'], proof['liveAfter']), 'native temperature changes disturbed live pages or room layout')
    expected_edits = [(theme, field) for theme in THEMES for field in FIELDS] if mode == 'write' else []
    need([(row.get('theme'), row.get('field')) for row in edits] == expected_edits, 'all three profiles and four controls must be exercised')
    previous_edit = proof['startedAt']
    for row in edits:
        theme, field = row['theme'], row['field'];before, after = row.get('before', {}), row.get('after', {})
        need(state(before, proof, theme) == current, 'earlier profile changed between native edits')
        expected = {key: dict(value) for key, value in current.items()};expected[theme][field] = TARGETS[theme][field]
        need(state(after, proof, theme, expected[theme]) == expected and set(after['appearance'].get('themeTones', {})) == set(THEMES),
             'an edit leaked into another theme')
        retained = lambda value: {key: val for key, val in value.items() if key != 'themeTones'}
        need(exact(retained(before['appearance']), retained(after['appearance'])), 'tone edit changed legacy/other appearance')
        selector = '#' + ('settings' if theme == 'glass' and field == 'blackTemperature' else 'quick') + '-' + re.sub('[A-Z]', lambda m: '-'+m.group().lower(), field)
        need(row.get('input', {}).get('selector') == selector, 'wrong native tone control')
        range_input(row['input'], field, TARGETS[theme][field], proof)
        need(previous_edit <= row['input']['startedAt'], 'actual native edits are reordered')
        previous_edit = row['input']['completedAt'];current = expected
    visits = proof.get('visits', [])
    need([row.get('theme') for row in visits] == list(THEMES), 'all three themes must be revisited')
    for row in visits:
        need(state(row.get('state', {}), proof, row['theme'], TARGETS[row['theme']]) == TARGETS, 'revisited independent values were lost')
        guest(row.get('guest'), row['state'], owned, proof['guestBefore'])
        need(row.get('capture') == 'theme-temperatures65-'+mode+'-'+row['theme']+'.png', 'theme frame missing')
    need(state(proof.get('saved', {}), proof, 'glass', TARGETS['glass']) == TARGETS and proof['saved']['theme'] == 'dark', 'complete bank was not saved')
    if mode == 'write':
        need(exact(proof.get('before'), proof['initial']), 'original appearance was not preserved')
    inputs = E.native_clicks(proof, click_order(mode))
    need(Counter(row.get('selector') for row in inputs) == click_counts(mode)
         and all(type(row.get('pid')) is int and row['webContentsId'] == proof['shellWebContentsId'] for row in inputs),
         'required native temperature controls or shell owner differ')
    return True


def verify_restart(first, second):
    need(first.get('mode') == 'write' and second.get('mode') == 'read' and type(first.get('pid')) is int
         and type(second.get('pid')) is int and first['pid'] != second['pid'], 'distinct native processes required')
    for key in ('accountId', 'userData', 'sessionStoragePath'):
        need(exact(first.get(key), second.get(key)), 'cold temperature process adopted another account/partition')
    need(first['guestBefore']['id'] == second['guestBefore']['id'] and first['guestBefore']['url'] == second['guestBefore']['url'],
         'cold process replaced the persisted guest tab')
    saved, initial, restored, before = first['saved'], second['initial'], second.get('restored', {}), first['before']
    state(initial, second, 'glass', TARGETS['glass']);state(restored, second)
    for key in ('theme', 'choice', 'appearance', 'stored', 'quick', 'settings', 'paint'):
        need(exact(initial.get(key), saved.get(key)), 'cold startup lost saved '+key)
        need(exact(restored.get(key), before.get(key)), 'owned fixture cleanup changed original '+key)
    return True


def verify_images(proof, output):
    rows, visits, mode = proof.get('screenshots', []), proof['visits'], proof['mode']
    expected = {'theme-temperatures65-'+mode+'-'+theme+'.png' for theme in THEMES}
    need(len(rows) == 3 and {row.get('name') for row in rows} == expected, 'three exact native theme PNGs required')
    for index, (row, visit) in enumerate(zip(rows, visits)):
        need(row['name'] == visit['capture'] and type(row.get('pid')) is int and row['pid'] == proof['pid']
             and row.get('window', {}).get('hwnd') == proof['hwnd'], 'theme capture used another process/window')
        need(all(type(row.get(key)) is int for key in ('startedAt', 'capturedAt'))
             and proof['startedAt'] <= row['startedAt'] <= row['capturedAt'] <= proof['completedAt'], 'native theme screenshot time differs')
        sequence = proof['nativeInputs'][-7:]
        need(sequence[index*2+1]['observedAt'] <= row['startedAt'] <= row['capturedAt'] <= sequence[index*2+2]['at'],
             'native frame was not captured between its actual selected swatch and the next action')
        E.png(output, row, proof['pid'])
        raw = E.regular(output, row['name'], 16*1024**2).read_bytes()
        need(type(row.get('size')) is int and 10000 < len(raw) == row['size'] and all(type(row.get(key)) is int for key in ('width', 'height')),
             'bounded exact native PNG dimensions/bytes required')
        image = P.decode_png(raw, row['name'])
        sample, window = visit.get('sample', {}), row['window'];viewport, point = sample.get('viewport', {}), sample.get('point', {})
        need(sample.get('visible') is True and all(E.number(viewport.get(key)) and viewport[key] > 0 for key in ('width', 'height'))
             and all(E.number(point.get(axis)) and 0 < point[axis] < viewport[extent] for axis, extent in (('x', 'width'), ('y', 'height')))
             and all(E.number(sample.get(key)) and 10 <= sample[key] <= 40 for key in ('width', 'height')),
             'actual visible in-window temperature swatch required')
        color = paint(TARGETS[visit['theme']], visit['state']['theme'])['white'];need(rgb(sample.get('css')) == color, 'actual swatch CSS differs')
        sx, sy = image['width']/viewport['width'], image['height']/viewport['height']
        need(abs(sx-sy) <= .001 and .5 <= sx <= 4
             and abs(sx-window['scaleX']) <= .001 and abs(sy-window['scaleY']) <= .001,
             'swatch viewport does not match the actual unscaled native client')
        x, y = math.floor(point['x']*sx), math.floor(point['y']*sy)
        need(1 <= x < image['width']-1 and 1 <= y < image['height']-1, 'color sample exceeds its original PNG')
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                pixel = P.pixel(image, x+dx, y+dy)
                need(pixel[3] == 255 and max(abs(pixel[key]-color[key]) for key in range(3)) <= 2,
                     'raw theme PNG does not show its selected temperature')
    return True


def verify(directory, summary, owners, accounts):
    proofs = {}
    for mode in ('write', 'read'):
        proof = E.read(directory, 'theme-temperatures65-'+mode+'.json');proofs[mode] = proof
        E.binding(proof, summary)
        need(type(summary.get('processes', {}).get(mode, {}).get('deadlineAt')) is int
             and summary['processes'][mode]['deadlineAt'] == proof.get('phaseDeadlineAt'), 'temperature deadline differs from the actual independent launcher')
        validate(proof, owners[mode], accounts[mode]);verify_images(proof, directory)
    verify_restart(proofs['write'], proofs['read'])
    return proofs
