"""Read actual three-theme controls, color pixels and distinct-process restoration."""
from collections import Counter
import hashlib
import importlib.util
import math
from pathlib import Path
import re

_spec = importlib.util.spec_from_file_location('mouse665_temperature_pixels', Path(__file__).with_name('mouse-631-acceptance.py'))
P = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(P)
THEMES = ('light', 'dark', 'glass')
FIELDS = ('whiteTone', 'whiteTemperature', 'blackTone', 'blackTemperature')
TARGETS = {
    'light': dict(zip(FIELDS, (99, 98, 1, -99))),
    'dark': dict(zip(FIELDS, (97, -98, 99, 97))),
    'glass': dict(zip(FIELDS, (95, 96, 3, -97))),
}


def need(value, message):
    if not value:
        raise ValueError('Mac65 theme temperatures: ' + message)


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


def state(value, choice=None, expected=None):
    need(type(value) is dict and value.get('theme') in ('light', 'dark') and value.get('choice') in THEMES, 'actual theme missing')
    selected = value['choice'];appearance = value.get('appearance');profiles = bank(appearance)
    need(choice is None or selected == choice, 'selected theme differs')
    flags = appearance.get('glass', {'top': False, 'bottom': False})
    need(type(flags) is dict and set(flags) == {'top', 'bottom'} and all(type(v) is bool for v in flags.values()), 'typed native Glass flags required')
    need(selected == ('glass' if flags == {'top': True, 'bottom': True} else value['theme']), 'Glass is not an independent choice')
    material = value.get('material', {})
    need(material.get('requested') == flags == material.get('effective'), 'actual native material did not settle')
    need(all(type(material[key][field]) is bool for key in ('requested', 'effective') for field in ('top', 'bottom')), 'native Glass observations must be booleans')
    actual = profiles[selected]
    need(numbers(value.get('quick')) and numbers(value.get('settings')) and bank(value.get('stored')) == profiles
         and value['quick'] == actual == value['settings'] and exact(value['stored'], appearance),
         'quick panel, Settings and persisted profile disagree')
    need(value.get('pressed') == [selected] and (expected is None or actual == expected), 'wrong controls profile')
    for name, color in paint(actual, value['theme']).items():
        observed = value.get('paint', {}).get(name)
        need(observed == '' if color is None else rgb(observed) == color, 'CSS does not use the selected profile: ' + name)
    return profiles


def guest(value, shell, report, before=None):
    owned = report.get('checks', {}).get('profilePersistence', {})
    need(type(value) is dict and value.get('source') == 'installed owned guest WebContents isolated world'
         and type(value.get('world')) is int and value['world'] == 1296, 'actual guest isolated-world readback required')
    need(type(value.get('id')) is str and value['id'] and value['id'] == owned.get('pageId')
         and type(value.get('webContentsId')) is int and value['webContentsId'] > 0
         and type(value.get('navigationEpoch')) is int and value['navigationEpoch'] >= 0, 'owned guest identity missing')
    need(type(value.get('url')) is str and re.match(r'^https?://', value['url'])
         and hashlib.sha256(value['url'].encode()).hexdigest() == owned.get('urlSha256')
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


def range_input(value, field, target, pid):
    minimum = 0 if field.endswith('Tone') else -100
    need(value.get('min') == minimum and value.get('max') == 100 and type(value.get('value')) is int and value['value'] == target,
         'native range bounds/value differ')
    start = minimum if target-minimum <= 100-target else 100
    names = ['HOME' if start == minimum else 'END'] + ['RIGHT' if target > start else 'LEFT']*abs(target-start)
    keys = value.get('keys', [])
    need([row.get('name') for row in keys] == names and all(row.get('source') == 'CGEvent' and row.get('pid') == pid
         and row.get('posted') is True and type(row.get('at')) in (int, float) and row['at'] > 0 for row in keys), 'native key sequence missing')
    need(any(event.get('trusted') is True and event.get('type') == 'input' and type(event.get('value')) is int
             and event['value'] == target for event in value.get('events', [])), 'trusted range input never reached the target')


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


def validate(proof, report):
    mode, pid = report.get('mode'), report.get('pid')
    need(mode in ('write', 'read') and type(pid) is int and pid > 0 and proof.get('schema') == 1 and proof.get('mode') == mode
         and proof.get('pid') == pid and proof.get('passed') is True and proof.get('actualInstalled') is True
         and proof.get('fixtureOnly') is True and proof.get('physicalUserDeviceVerified') is False, 'installed report binding missing')
    current = state(proof.get('initial', {}));edits = proof.get('edits', [])
    guest(proof.get('guestBefore'), proof['initial'], report)
    expected_edits = [(theme, field) for theme in THEMES for field in FIELDS] if mode == 'write' else []
    need([(row.get('theme'), row.get('field')) for row in edits] == expected_edits, 'all three profiles and four controls must be exercised')
    for row in edits:
        theme, field = row['theme'], row['field'];before, after = row.get('before', {}), row.get('after', {})
        need(state(before, theme) == current, 'earlier profile changed between native edits')
        expected = {key: dict(value) for key, value in current.items()};expected[theme][field] = TARGETS[theme][field]
        need(state(after, theme, expected[theme]) == expected and set(after['appearance'].get('themeTones', {})) == set(THEMES), 'an edit leaked into another theme')
        retained = lambda value: {key: val for key, val in value.items() if key != 'themeTones'}
        need(retained(before['appearance']) == retained(after['appearance']), 'tone edit changed legacy/other appearance')
        selector = '#' + ('settings' if theme == 'glass' and field == 'blackTemperature' else 'quick') + '-' + re.sub('[A-Z]', lambda m: '-'+m.group().lower(), field)
        need(row.get('input', {}).get('selector') == selector, 'wrong native tone control')
        range_input(row['input'], field, TARGETS[theme][field], pid);current = expected
    visits = proof.get('visits', [])
    need([row.get('theme') for row in visits] == list(THEMES), 'all three themes must be revisited')
    for row in visits:
        need(state(row.get('state', {}), row['theme'], TARGETS[row['theme']]) == TARGETS, 'revisited independent values were lost')
        guest(row.get('guest'), row['state'], report, proof['guestBefore'])
        need(row.get('capture') == mode+'-theme-temperatures-'+row['theme']+'.png', 'theme frame missing')
    need(state(proof.get('saved', {}), 'glass', TARGETS['glass']) == TARGETS and proof['saved']['theme'] == 'dark', 'complete bank was not saved')
    if mode == 'write':
        need(proof.get('before') == proof.get('initial') and 'themeTones' not in proof['before']['appearance'], 'initial legacy appearance is not preserved')
    inputs = proof.get('nativeInputs', [])
    need(Counter(row.get('selector') for row in inputs) == click_counts(mode), 'required native temperature actions differ')
    for row in inputs:
        need(row.get('source') == 'CGEvent' and row.get('pid') == pid and row.get('posted') is True
             and any(e.get('type') == 'click' and e.get('trusted') is True and e.get('matches') is True
                     and e.get('selector') == row.get('selector') for e in row.get('events', [])), 'untrusted temperature click')
    return True


def verify_restart(first, second):
    need(first.get('mode') == 'write' and second.get('mode') == 'read' and type(first.get('pid')) is int
         and type(second.get('pid')) is int and first['pid'] != second['pid'], 'distinct native processes required')
    saved, initial, restored, before = first['saved'], second['initial'], second.get('restored', {}), first['before']
    state(initial, 'glass', TARGETS['glass']);state(restored)
    for key in ('theme', 'choice', 'appearance', 'stored', 'quick', 'settings', 'paint'):
        need(initial.get(key) == saved.get(key), 'cold startup lost saved '+key)
        need(restored.get(key) == before.get(key), 'owned fixture cleanup changed original '+key)
    return True


def verify_images(proof, output):
    rows = proof.get('screenshots', []);visits = proof['visits'];mode = proof['mode']
    expected = {mode+'-theme-temperatures-'+theme+'.png' for theme in THEMES}
    need(len(rows) == 3 and {row.get('name') for row in rows} == expected, 'three exact theme PNGs required')
    for row, visit in zip(rows, visits):
        need(row['name'] == visit['capture'] and row.get('source') == 'installed shell WebContents.capturePage', 'theme image origin/order differs')
        raw = (Path(output)/row['name']).read_bytes()
        need(10000 < len(raw) <= 16*1024**2 and len(raw) == row.get('size') and hashlib.sha256(raw).hexdigest() == row.get('sha256'), 'theme image bytes differ')
        need(type(row.get('width')) is int and type(row.get('height')) is int and 800 <= row['width'] <= 8192 and 600 <= row['height'] <= 8192, 'bounded shell image dimensions required')
        image = P.decode_png(raw, row['name']);need(image['width'] == row.get('width') and image['height'] == row.get('height'), 'theme PNG dimensions differ')
        sample = visit.get('sample', {});viewport = sample.get('viewport', {});point = sample.get('point', {})
        need(sample.get('visible') is True and all(type(viewport.get(k)) in (int, float) and viewport[k] > 0 for k in ('width', 'height'))
             and all(type(point.get(k)) in (int, float) and math.isfinite(point[k]) and 0 < point[k] < viewport[d] for k, d in (('x', 'width'), ('y', 'height')))
             and 10 <= sample.get('width', 0) <= 40 and 10 <= sample.get('height', 0) <= 40, 'visible in-window color swatch required')
        color = paint(TARGETS[visit['theme']], visit['state']['theme'])['white'];need(rgb(sample.get('css')) == color, 'actual swatch CSS differs')
        sx, sy = image['width']/viewport['width'], image['height']/viewport['height'];need(abs(sx-sy) <= .001 and .5 <= sx <= 4, 'uniform actual screenshot scale required')
        x, y = math.floor(point['x']*sx), math.floor(point['y']*sy)
        need(1 <= x < image['width']-1 and 1 <= y < image['height']-1, 'color sample exceeds its PNG')
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                pixel = P.pixel(image, x+dx, y+dy)
                need(pixel[3] == 255 and max(abs(pixel[k]-color[k]) for k in range(3)) <= 2, 'raw theme PNG does not show its selected temperature')
    return True
