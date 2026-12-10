#!/usr/bin/env python3
"""Read the actual retained637 WRITE/READ appearance and native input records."""
import hashlib
import importlib.util
import json
import math
from pathlib import Path, PureWindowsPath
import re

_spec = importlib.util.spec_from_file_location('mouse665_637_pixels', Path(__file__).with_name('mouse665-windows-retained-631-acceptance.py'))
P = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(P)
FIELDS = ('whiteTone', 'whiteTemperature', 'blackTone', 'blackTemperature')
THEMES = ('light', 'dark', 'glass')
DEFAULT = dict(zip(FIELDS, (55, 0, 55, 0)))
INITIAL = {'paneMode': 'rounded', 'whiteTone': 55}
GUEST_RGB = ([153, 69, 193], [43, 164, 99])


def need(value, message):
    if not value:
        raise ValueError('Windows65 retained temperatures: ' + message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def tone_values(value):
    need(isinstance(value, dict) and set(value) == set(FIELDS), 'all four selected temperature values are required')
    need(all(type(value[key]) is int and (0 if key.endswith('Tone') else -100) <= value[key] <= 100
             for key in FIELDS), 'temperature values must be exact integers in their original ranges')
    return value


def selected_tones(model, theme):
    need(isinstance(model, dict) and model.get('paneMode') in ('rounded', 'square')
         and type(model.get('whiteTone')) is int and 0 <= model['whiteTone'] <= 100,
         'legacy appearance is invalid')
    legacy = model.get('tones', {})
    need(isinstance(legacy, dict) and set(legacy) <= set(FIELDS[1:]), 'legacy temperature keys differ')
    base = tone_values({**DEFAULT, 'whiteTone': model['whiteTone'], **legacy})
    maps = model.get('themeTones', {})
    need(isinstance(maps, dict) and set(maps) <= set(THEMES), 'unknown selected-theme map')
    for row in maps.values():
        tone_values(row)
    need(theme in ('light', 'dark'), 'actual light/dark theme is missing')
    glass = model.get('glass', {'top': False, 'bottom': False})
    need(isinstance(glass, dict) and set(glass) == {'top', 'bottom'}
         and all(type(value) is bool for value in glass.values()), 'glass selection flags differ')
    choice = 'glass' if glass['top'] and glass['bottom'] else theme
    return choice, maps.get(choice, base)


def expected_model(mode='rounded', light=55, dark=55):
    return {'paneMode': mode, 'whiteTone': 55, 'themeTones': {
        name: {**DEFAULT, 'whiteTone': light if name == 'light' else dark if name == 'dark' else 55}
        for name in THEMES}}


def appearance_fields(row, model, theme, *, allow_unstored_default=False):
    need(isinstance(row, dict), 'appearance readback is missing')
    actual = row.get('model')
    choice, selected = selected_tones(actual, row.get('theme'))
    tone_values(row.get('selected'))
    stored = row.get('stored')
    if stored is not None:
        selected_tones(stored, row.get('theme'))
    need(actual == model and row.get('theme') == theme and row.get('choice') == choice
         and row['selected'] == selected and (stored == actual or
             allow_unstored_default and actual == INITIAL and stored is None),
         'selected theme, complete map, legacy fields or persisted appearance differ')
    return selected


def appearance_state(row, model, theme, *, settings=False, allow_unstored_default=False):
    selected = appearance_fields(row, model, theme, allow_unstored_default=allow_unstored_default)
    tone = selected['whiteTone']; mode = model['paneMode']
    channel = math.floor(160 + 95 * tone / 100 + .5)
    need(row.get('primary') == '#' + format(channel, '02x') * 3
         and type(row.get('gap')) in (int, float) and row['gap'] == (1 if mode == 'square' else 6)
         and type(row.get('radius')) in (int, float) and row['radius'] == (0 if mode == 'square' else 12),
         'original text/spacing/radius assertions differ')
    if theme == 'dark':
        need(row.get('textColor') == 'rgb(' + ', '.join([str(channel)] * 3) + ')', 'actual dark text color differs')
    if settings:
        controls = row.get('settings', {})
        need(controls.get('open') is True and controls.get('square') is (mode == 'square')
             and type(controls.get('tone')) is int and controls['tone'] == tone,
             'native Settings controls do not reflect the selected theme')
    need(isinstance(row.get('panes'), list), 'actual pane readbacks are missing')
    for pane in row['panes']:
        need(all(type(pane.get(key)) in (int, float) and pane[key] == (0 if mode == 'square' else 12)
                 for key in ('topRadius', 'bottomRadius')), 'original pane corners differ')


def square_geometry(row, native):
    panes = row.get('panes', [])
    need(len(panes) == 2 and isinstance(native, list) and len(native) == 2, 'two real square panes are required')
    bounds = sorted((P.rectangle(p.get('bounds'), '637 pane') for p in panes), key=lambda b: b['x'])
    stage, workspace = (P.rectangle(row.get(key), '637 ' + key) for key in ('stage', 'workspace'))
    pairs = [(bounds[0]['x'], stage['x']), (bounds[1]['x'] + bounds[1]['width'], stage['x'] + stage['width']),
             (bounds[0]['x'] + bounds[0]['width'] + 1, bounds[1]['x']), (stage['y'], workspace['y']),
             (stage['y'] + stage['height'], workspace['y'] + workspace['height'])]
    pairs += [(b['y'], stage['y']) for b in bounds] + [(b['y'] + b['height'], stage['y'] + stage['height']) for b in bounds]
    need(all(abs(a - b) < 1.1 for a, b in pairs), 'original square edge/separator geometry differs')
    for page in native:
        need(type(page.get('roundBottom')) is int and page['roundBottom'] == 0
             and type(page.get('webContentsId')) is int and page['webContentsId'] > 0
             and isinstance(page.get('tabId'), str) and page['tabId']
             and all(page.get(key) is True for key in ('visible', 'parentVisible', 'attached')),
             'actual native square pane masks or attachment differ')


def appearance(written, final, write_pid, read_pid):
    original, value = written.get('appearance'), final.get('appearance')
    need(isinstance(original, dict) and isinstance(value, dict) and 'restart' not in original
         and {key: item for key, item in value.items() if key != 'restart'} == original,
         'READ replaced the original WRITE appearance evidence')
    need(value.get('writeVerified') is True and value.get('initial') == INITIAL
         and all(type(value.get('range', {}).get(key)) is int for key in ('min', 'max', 'default'))
         and value.get('range') == {'min': 0, 'max': 100, 'minimum': '#a0a0a0', 'maximum': '#ffffff',
                                   'default': 55, 'defaultColor': '#d4d4d4'}, 'original tone endpoints/default differ')
    selected_tones(value['initial'], 'light')
    samples = value.get('samples', [])
    need(isinstance(samples, list) and [row.get('theme') for row in samples] == ['light', 'dark'], 'both native themes are required')
    # The owned media fixture replaces audio only in records[0], changing that
    # guest's witness to purple. records[1] keeps its original green witness.
    media = written.get('media', {})
    need(isinstance(media, dict), 'appearance media replacement evidence is missing')
    before, after = media.get('nativeBefore', {}), media.get('nativeAfter', {})
    need(isinstance(before, dict) and isinstance(after, dict), 'appearance media replacement owners are missing')
    replaced = (before.get('tabId'), before.get('webContentsId'))
    need(json.dumps(media, sort_keys=True) == json.dumps(final.get('media'), sort_keys=True)
         and media.get('ok') is True and media.get('unrelatedPaused') is True
         and all(isinstance(page.get('tabId'), str) and page['tabId']
                 and type(page.get('webContentsId')) is int and page['webContentsId'] > 0 for page in (before, after))
         and type(before.get('index')) is int and before['index'] == 0
         and type(after.get('index')) is int and after['index'] == 0
         and (after.get('tabId'), after.get('webContentsId')) == replaced
         and media.get('after', {}).get('current') == 'audio-two'
         and media['after'].get('replaceClickTrusted') is True and media['after'].get('error') is None,
         'appearance media replacement owner is missing or changed')
    replacement = media.get('replaceInput', {})
    native_clicks([replacement], write_pid, {'#media-replace': 1})
    need(replacement.get('tabId') == replaced[0] and replacement in written.get('nativeInputs', []),
         'appearance media replacement input belongs to another guest')
    original_owners = None
    for index, (row, theme) in enumerate(zip(samples, ('light', 'dark'))):
        appearance_state(row.get('initial'), INITIAL if index == 0 else expected_model(), theme, settings=True, allow_unstored_default=index == 0)
        for name, tone in (('minimum', 0), ('maximum', 100), ('reset', 55)):
            expected = expected_model(**{theme: tone})
            appearance_state(row.get(name), expected, theme, settings=True)
        if theme == 'light':
            need(row['minimum'].get('textColor') == row['maximum'].get('textColor') == row['initial'].get('textColor'),
                 'light-theme white-tone edits changed the original dark text')
        appearance_state(row.get('square'), expected_model('square'), theme)
        square_geometry(row['square'], row.get('native'))
        native = row['native']
        owners = [(page['tabId'], page['webContentsId']) for page in native]
        need(all(type(page.get('index')) is int and page['index'] == i for i, page in enumerate(native))
             and len({owner[0] for owner in owners}) == len({owner[1] for owner in owners}) == 2
             and owners[0] == replaced and (original_owners is None or owners == original_owners),
             'appearance fixture guest identities or order differ')
        original_owners = owners
        appearance_state(row.get('rounded'), expected_model(), theme)
    saved_model = expected_model('square', dark=0)
    appearance_state(value.get('persisted'), saved_model, 'dark')
    restored_theme = value.get('expectedRestartTheme')
    need(restored_theme in ('light', 'dark'), 'WRITE original theme is missing')
    appearance_fields(value.get('saved'), saved_model, restored_theme)
    restart = value.get('restart', {})
    need(type(restart.get('pid')) is int and restart['pid'] == read_pid
         and type(restart.get('writePid')) is int and restart['writePid'] == write_pid
         and restart.get('verified') is True, 'appearance cold-start process binding differs')
    appearance_state(restart.get('restored'), saved_model, restored_theme)
    appearance_state(restart.get('settings'), saved_model, 'dark', settings=True)
    appearance_state(restart.get('reset'), expected_model(), 'dark', settings=True)
    appearance_fields(restart.get('cleanupAppearance'), INITIAL, restored_theme)


def native_clicks(rows, pid, counts):
    need(isinstance(rows, list), 'actual native input ledger is missing')
    for selector, minimum in counts.items():
        selected = [row for row in rows if isinstance(row, dict) and row.get('selector') == selector]
        need(len(selected) >= minimum, 'missing native appearance control: ' + selector)
        for row in selected:
            need(type(row.get('pid')) is int and row['pid'] == pid and row.get('source') == 'User32'
                 and P.finite(row.get('at')) and all(P.finite(row.get('point', {}).get(key)) for key in ('x', 'y'))
                 and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True
                         for event in row.get('events', []) if isinstance(event, dict)),
                 'actual User32 input did not reach its owned appearance control')


def update_temperatures(written, final):
    value = written.get('updateDialog')
    need(isinstance(value, dict) and value == final.get('updateDialog') and value.get('version') == '6.0.65'
         and value.get('visualStateFixture') is True and value.get('transportExercised') is False
         and value.get('installationExercised') is False and value.get('ok') is True and value.get('restored') is True,
         'original updater presentation evidence or fixture boundary differs')
    samples = value.get('samples', [])
    need(isinstance(samples, list) and [row.get('theme') for row in samples] == ['light', 'dark'], 'both updater presentation themes are required')
    for row in samples:
        theme, states = row['theme'], row.get('states', [])
        need([state.get('phase') for state in states] == ['current', 'available', 'downloading', 'ready', 'installing', 'error'],
             'original updater presentation phases differ')
        for state in states:
            choice, selected = selected_tones(state.get('appearance'), state.get('theme'))
            tone_values(state.get('selected'))
            need(state.get('platform') == 'win32' and state.get('version') == '6.0.65'
                 and state.get('theme') == state.get('choice') == choice == theme
                 and state.get('appearance') == expected_model('square', dark=0) and state['selected'] == selected,
                 'updater presentation changed the selected map or legacy temperature')
            ink = 'rgb(160, 160, 160)' if theme == 'dark' else 'rgb(36, 40, 49)'
            check = [item for item in state.get('controls', []) if item.get('selector') == '#update-check']
            need(state.get('status', {}).get('color') == ink and len(check) == 1 and check[0].get('color') == ink,
                 'original updater text does not use the selected theme')


def capture(read, row, filename, pid, owners=None):
    need(isinstance(row, dict) and row.get('filename') == filename and row.get('source') == 'globalCapture.acquire(display)'
         and row.get('kind') == 'screen' and isinstance(row.get('backend'), str) and row['backend']
         and type(row.get('pid')) is int and row['pid'] == pid, 'appearance frame/process differs')
    raw, full_raw = read(filename), read(filename[:-4] + '-display.png')
    need(row.get('displayFilename') == filename[:-4] + '-display.png' and row.get('sha256') == sha(raw)
         and row.get('displaySha256') == sha(full_raw) and type(row.get('bytes')) is int and row['bytes'] == len(raw),
         'original appearance screenshot bytes differ')
    image, full = P.decode_png(raw, filename), P.decode_png(full_raw, filename + ' display')
    for decoded, key in ((image, 'pixelSize'), (full, 'screenPixelSize')):
        P.size(row.get(key), key)
        need(row[key] == {key: decoded[key] for key in ('width', 'height')}, 'original PNG dimensions differ')
    bounds, display = P.rectangle(row.get('contentBounds'), 'content'), P.rectangle(row.get('display', {}).get('bounds'), 'display')
    sx, sy = full['width'] / display['width'], full['height'] / display['height']
    left, top = (bounds['x'] - display['x']) * sx, (bounds['y'] - display['y']) * sy
    crop = {'x': math.floor(left), 'y': math.floor(top), 'width': math.ceil(left + bounds['width'] * sx) - math.floor(left),
            'height': math.ceil(top + bounds['height'] * sy) - math.floor(top)}
    need(row.get('cropPixels') == crop and crop['x'] >= 0 and crop['y'] >= 0
         and crop['x'] + crop['width'] <= full['width'] and crop['y'] + crop['height'] <= full['height']
         and (crop['width'], crop['height']) == (image['width'], image['height']), 'original screen crop differs')
    mapping = {'originX': left - crop['x'], 'originY': top - crop['y'], 'scaleX': sx, 'scaleY': sy}
    need(all(P.finite(row.get('mapping', {}).get(key)) and abs(row['mapping'][key] - value) < 1e-8 for key, value in mapping.items()),
         'original screen mapping differs')
    attempts = row.get('attempts', [])
    need(isinstance(attempts, list) and 1 <= len(attempts) <= 6 and attempts[-1].get('accepted') is True,
         'original six-attempt screen acquisition did not pass')
    probes = row.get('probes', [])
    need(isinstance(probes, list) and len(probes) == (2 if owners is not None else 0), 'original appearance witness count differs')
    if owners is None:
        return  # These retained Settings frames never claimed a control glyph witness.
    need(len({(p.get('tabId'), p.get('webContentsId')) for p in probes}) == 2, 'duplicate appearance guest witness')
    for probe in probes:
        owner = next((item for item in owners if item.get('tabId') == probe.get('tabId') and item.get('webContentsId') == probe.get('webContentsId')), None)
        need(owner is not None and type(probe.get('webContentsId')) is int and probe['webContentsId'] > 0,
             'appearance pixels belong to another native guest')
        need(type(owner.get('index')) is int and owner['index'] in (0, 1), 'appearance guest fixture index differs')
        expected = GUEST_RGB[owner['index']]
        point = probe.get('point', {})
        need(all(P.finite(point.get(key)) for key in ('x', 'y')), 'actual guest witness point is missing')
        x, y = math.floor(mapping['originX'] + point['x'] * sx), math.floor(mapping['originY'] + point['y'] * sy)
        actual = P.pixel(image, x, y)
        need(type(probe.get('x')) is int and type(probe.get('y')) is int and (probe['x'], probe['y']) == (x, y)
             and probe.get('expectedRGB') == expected and type(probe.get('tolerance')) is int and probe['tolerance'] == 3
             and probe.get('accepted') is True and probe.get('actualRGBA') == actual == P.pixel(full, x + crop['x'], y + crop['y'])
             and P.close_rgba(actual, expected + [255], 3), 'original native guest pixels differ')


def extension_baseline(written, final):
    """The retained unpacked fixture must preserve the real packaged default."""
    baseline = written.get('extensionBaseline', {})
    state, pins = baseline.get('state'), baseline.get('pins')
    ident = 'aapbdbdomjkkjkaonfhkkikfgjllcleb'
    exact = lambda left, right: json.dumps(left, sort_keys=True) == json.dumps(right, sort_keys=True)
    need(isinstance(state, list) and len(state) == 1 and state[0].get('id') == ident and state[0].get('version') == '2.0.18'
         and state[0].get('source') == 'chrome-web-store' and state[0].get('enabled') is True and state[0].get('pinned') is True
         and not state[0].get('error') and pins == [ident] and exact(baseline, final.get('extensionBaseline')),
         'retained637 cold packaged default baseline missing or changed')
    owned = written.get('restoreFixture', {}).get('id')
    need(isinstance(owned, str) and re.fullmatch(r'[a-f0-9-]{36}', owned) and owned != ident
         and written.get('extensions', {}).get('installed', {}).get('id') == owned, 'retained637 fixture identity is not owned separately')
    current = written.get('writeExtensionBaseline', {})
    entries = current.get('state', [])
    need(isinstance(entries, list) and len(entries) == 2 and entries[0].get('id') == owned
         and entries[0].get('enabled') is True and entries[0].get('pinned') is True
         and exact(entries[1:], state) and current.get('pins') == [owned, ident]
         and written['extensions'].get('pinIds') == [owned, ident]
         and exact(current, final.get('writeExtensionBaseline')), 'retained637 write lost the default or selected a singleton pin')
    native_clicks(written.get('nativeInputs', []), written.get('pid'), {'#mouse-extensions-pins .mouse-extension-pin[data-id="'+owned+'"]': 1})
    restored = final.get('restart', {}).get('restoreError', {})
    row = restored.get('entry', {})
    need(row.get('id') == owned and row.get('enabled') is False and row.get('error') == 'load_failed' and row.get('pinned') is True,
         'retained637 failed owned extension restore evidence missing')
    samples = restored.get('states', [])
    need([sample.get('theme') for sample in samples] == ['light', 'dark']
         and all(sample.get('state') == 'restore-error' and type(sample.get('pins')) is int and sample['pins'] == len(pins)
                 and sample.get('pinIds') == pins for sample in samples), 'retained637 restore hid the default pin or exposed the failed fixture')
    need(exact(final.get('restart', {}).get('extensionBaseline'), baseline), 'retained637 cleanup did not restore the exact initial extension state and pins')


def verify(read, processes, expected_platform='win32', expected_arch='x64'):
    need(expected_platform == 'win32' and expected_arch == 'x64' and isinstance(processes, dict), 'Windows x64 process receipts are required')
    artifacts = {}
    def bound(name):
        need(isinstance(name, str) and re.fullmatch(r'mouse-637-[a-z0-9.-]+', name) and '..' not in name, 'unsafe retained637 artifact name')
        raw = read(name)
        need(isinstance(raw, bytes) and 0 < len(raw) <= 96 * 1024**2, 'empty or oversized retained637 artifact')
        artifacts[name] = {'file': name, 'bytes': len(raw), 'sha256': sha(raw)}
        return raw
    written, final = (json.loads(bound(name)) for name in ('mouse-637-features-write.json', 'mouse-637-features.json'))
    need(isinstance(written, dict) and isinstance(final, dict), 'actual637 report objects are required')
    write_pid, read_pid = written.get('pid'), final.get('restart', {}).get('pid')
    need(type(write_pid) is int and write_pid > 0 and type(read_pid) is int and read_pid > 0 and read_pid != write_pid,
         'WRITE and cold READ must be distinct actual processes')
    for row in (written, final):
        need(type(row.get('schema')) is int and row['schema'] == 1 and row.get('version') == '6.0.65'
             and row.get('platform') == 'win32' and row.get('arch') == 'x64' and row.get('packaged') is True
             and row.get('profileIsolated') is True and row.get('physicalUserDeviceVerified') is False
             and type(row.get('pid')) is int and row['pid'] == write_pid
             and type(row.get('writePid')) is int and row['writePid'] == write_pid
             and isinstance(row.get('profile'), str) and PureWindowsPath(row['profile']).is_absolute()
             and not any(row.get(key) for key in ('error', 'cleanupError', 'cleanupErrors')),
             'installed retained637 identity or cleanup differs')
    need(written['profile'] == final['profile'] and written.get('phase') == 'write' and written.get('ok') is False
         and written.get('writeComplete') is True and written.get('awaitingRestart') is True
         and written.get('writeCleanup', {}).get('restored') is True and final.get('phase') == 'complete'
         and final.get('ok') is True and final.get('restored') is True and final.get('awaitingRestart') is False
         and final.get('restart', {}).get('cleanup', {}).get('restored') is True, 'original WRITE/cold READ completion differs')
    need(all(type(row.get('budgetMs')) is int and row['budgetMs'] == 240000
             and P.finite(row.get('writeElapsedMs')) and 0 < row['writeElapsedMs'] <= 240000 for row in (written, final))
         and type(final['restart'].get('budgetMs')) is int and final['restart']['budgetMs'] == 90000
         and P.finite(final['restart'].get('elapsedMs')) and 0 < final['restart']['elapsedMs'] <= 90000,
         'original native phase budgets differ')
    for phase, pid, name, limit, marker in (
        ('write', write_pid, 'mouse-637-features-write.json', 270000, 'MOUSE_637_FEATURES_WRITE_PASS'),
        ('read', read_pid, 'mouse-637-features.json', 120000, 'MOUSE_637_FEATURES_NATIVE_PASS')):
        process = processes.get(phase, {}); log_name = 'mouse-637-features-' + phase + '.log'
        log = bound(log_name)
        need(type(process.get('pid')) is int and process['pid'] == pid
             and type(process.get('exitCode')) is int and process['exitCode'] == 0
             and P.finite(process.get('elapsedMs')) and 0 < process['elapsedMs'] <= limit
             and process.get('report') == name and process.get('reportSha256') == sha(bound(name))
             and process.get('log') == log_name and process.get('logSha256') == sha(log)
             and process.get('requiredMarkers') == [marker] and marker in log.decode('utf-8', 'strict').splitlines(),
             'actual retained637 child exit, log or original report binding differs')
    need(processes.get('reportSha256') == sha(bound('mouse-637-features.json')), 'final retained637 report hash differs')
    extension_baseline(written, final)
    appearance(written, final, write_pid, read_pid)
    update_temperatures(written, final)
    inputs, original_inputs = final.get('nativeInputs'), written.get('nativeInputs')
    need(isinstance(inputs, list) and isinstance(original_inputs, list) and inputs[:len(original_inputs)] == original_inputs,
         'READ lost original native appearance inputs')
    native_clicks(original_inputs, write_pid, {'#settings-white-tone': 5, '#settings-white-tone-reset': 2, '#settings-square-grid': 5})
    native_clicks(inputs[len(original_inputs):], read_pid, {'#settings-white-tone-reset': 1, '#settings-square-grid': 1})
    captures, original_captures = final.get('captures'), written.get('captures')
    need(isinstance(captures, list) and isinstance(original_captures, list) and captures[:len(original_captures)] == original_captures,
         'READ lost original native appearance frames')
    names = [('mouse-637-appearance-controls-' + theme + '.png', write_pid, None) for theme in ('light', 'dark')]
    names += [('mouse-637-appearance-square-' + row['theme'] + '.png', write_pid, row['native']) for row in final['appearance']['samples']]
    names += [('mouse-637-appearance-restored.png', read_pid, None)]
    for name, pid, owners in names:
        rows = [row for row in captures if row.get('filename') == name]
        need(len(rows) == 1, 'required native appearance frame missing or duplicated: ' + name)
        capture(bound, rows[0], name, pid, owners)
    return {'version': '6.0.65', 'platform': 'win32', 'arch': 'x64', 'writePid': write_pid, 'readPid': read_pid,
            'themeMapsPreserved': True, 'legacyTonesPreserved': True, 'appearanceRestored': True, 'artifacts': artifacts}
