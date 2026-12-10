#!/usr/bin/env python3
"""Independent installed Windows65 screen-picker reader; no platform mocks pass."""
from __future__ import annotations
import copy
import importlib.util
import math
from pathlib import Path
import re

spec = importlib.util.spec_from_file_location('mouse664_windows_colors_common', Path(__file__).with_name('mouse665-windows-common.py'))
C = importlib.util.module_from_spec(spec)
spec.loader.exec_module(C)
pixels = C.load('mouse660-avatar-pixels.py')
FILES = {'mouse-665-windows-color-smoke.cjs', 'mouse-color-picker.cjs', 'mouse-main.cjs', 'mouse-preload.cjs',
         'mouse-windows-input.cjs', 'mouse-platform.node', 'mouse-662-input-smoke.cjs', 'mouse/browser.js',
         'mouse/appearance.js', 'mouse/appearance.css', 'mouse/chrome-surface-settings.js', 'mouse/chrome-surface-settings.css',
         'mouse/settings-panel.js', 'mouse/settings-glass.css', 'mouse/settings-overlay.js', 'mouse/settings-overlay.css'}
need = C.need


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def rect(value):
    need(type(value) is dict and set(value) == {'x', 'y', 'width', 'height'}
         and all(finite(number) for number in value.values()) and value['width'] > 0 and value['height'] > 0, 'positive complete rectangle required')
    return value


def point_inside(box, point):
    return (type(point) is dict and set(point) == {'x', 'y'} and all(finite(v) for v in point.values())
            and box['x'] <= point['x'] < box['x']+box['width'] and box['y'] <= point['y'] < box['y']+box['height'])


def disjoint(a, b):
    return a['x']+a['width'] <= b['x'] or b['x']+b['width'] <= a['x'] or a['y']+a['height'] <= b['y'] or b['y']+b['height'] <= a['y']


def native(value, pid, owner):
    need(type(value) is dict and value.get('schema') == 1 and value.get('source') == 'Win32/GDI'
         and value.get('coordinateSpace') == 'physical-screen-pixels' and value.get('pid') == pid and value.get('owner') == owner,
         'actual native picker process/owner/coordinate space differs')
    for key in ('owner', 'popup', 'foreground', 'captureWindow'):
        need(type(value.get(key)) is str and re.fullmatch(r'0|[1-9]\d*', value[key]) and 0 <= int(value[key]) < 2**64, 'exact native HWND required')
    need(int(owner) > 0 and type(value.get('threadId')) is int and value['threadId'] > 0 and finite(value.get('at')) and value['at'] > 0, 'native UI thread and timestamp required')
    for key in ('requestSerial', 'completedSerial', 'mouseDowns', 'mouseUps', 'escapeKeys', 'paints'):
        need(type(value.get(key)) is int and value[key] >= 0, 'native serial/event count required')
    rect(value.get('ownerBounds'))


def active(value, baseline, point=None):
    native(value, baseline['pid'], baseline['owner'])
    need(value['ownerBounds'] == baseline['ownerBounds'] and value['threadId'] == baseline['threadId'], 'picker changed its native owner')
    need(all(value.get(key) is True for key in ('active', 'ready', 'popupExists', 'popupVisible'))
         and value['popup'] not in ('0', value['owner']) and value['foreground'] == value['captureWindow'] == value['popup'],
         'foreground native picker must visibly own capture before input')
    need(value['requestSerial'] == baseline['requestSerial']+1 and value['completedSerial'] == baseline['completedSerial']
         and value['mouseDowns'] == value['mouseUps'] == value['escapeKeys'] == 0, 'picker request/input was repeated or completed early')
    bounds = rect(value.get('snapshotBounds'))
    need(value.get('popupBounds') == bounds and all(type(v) is int for v in bounds.values())
         and value.get('snapshotBytes') == bounds['width']*bounds['height']*4 <= 256*1024**2 and value['paints'] > 0,
         'complete bounded desktop DIB must be painted before sampling')
    times = [baseline['at'], value.get('snapshotAt'), value.get('presentedAt'), value['at']]
    need(all(finite(v) for v in times) and times == sorted(times), 'native image/presentation order differs')
    rect(value.get('loupeBounds'))
    if point is not None:
        need(value.get('pointer') == value.get('samplePoint') == point and point_inside(bounds, point), 'native physical sampling point differs')


def finished(value, before, disposition, input_at):
    native(value, before['pid'], before['owner'])
    need(value.get('active') is False and value.get('ready') is False and value.get('popup') == before['popup']
         and value.get('popupExists') is False and value.get('popupVisible') is False
         and value['captureWindow'] != before['popup'] and value['foreground'] == value['owner'], 'picker popup/capture was not released')
    need(value['ownerBounds'] == before['ownerBounds'] and value['threadId'] == before['threadId']
         and value['requestSerial'] == value['completedSerial'] == before['requestSerial'] and value.get('disposition') == disposition,
         'actual callback serial/disposition differs')
    for key in ('snapshotBounds', 'snapshotBytes', 'snapshotAt', 'presentedAt', 'samplePoint', 'sampleHex'):
        need(value.get(key) == before.get(key), 'completed native picker changed '+key)
    if disposition == 'selected':
        need(value.get('reason') == 'left-button-up' and [value['mouseDowns'], value['mouseUps'], value['escapeKeys']] == [1, 1, 0], 'selection must consume exactly one complete native click')
    else:
        need(value.get('reason') == 'escape' and [value['mouseDowns'], value['mouseUps'], value['escapeKeys']] == [0, 0, 1], 'cancellation must consume exactly one real Escape')
    times = [before['at'], input_at, value.get('completedAt'), value.get('settledAt'), value['at']]
    need(all(finite(v) for v in times) and times == sorted(times), 'callback/settlement preceded native input')


def grid(value):
    need(type(value) is dict and type(value.get('pages')) is list and len(value['pages']) == 2, 'two actual native pages required')
    result = copy.deepcopy(value)
    ids = [page.get('id') for page in value['pages']]
    need(len(set(ids)) == 2 and len(value.get('order', [])) == 2 and set(value['order']) == set(ids)
         and set(ids) <= set(value.get('ids', [])), 'native page identity/order differs')
    need(value.get('model', {}).get('classic') == '' and set(ids) <= set(value['model'].get('slots', {}).values()), 'owned split model differs')
    for page in result['pages']:
        view, cached = rect(page.get('bounds')), rect(page.get('cachedBounds'))
        parent = page.get('parentBounds')
        if parent is not None:
            rect(parent)
            need(view['x'] == view['y'] == 0 and parent == cached and view['width'] == parent['width'] and view['height'] == parent['height'], 'clip host is not a full-pane identity wrapper')
        absolute = {**view, 'x': view['x']+(parent['x'] if parent else 0), 'y': view['y']+(parent['y'] if parent else 0)}
        need(absolute == cached and all(page.get(key) is True for key in ('visible', 'parentVisible', 'attached')), 'native pane moved, clipped, detached or hidden')
        guest = page.get('page', {})
        need(guest.get('url') == page.get('url') and re.fullmatch(r'http://127\.0\.0\.1:\d+/[^\s]*', page['url'])
             and finite(guest.get('timeOrigin')) and guest['timeOrigin'] > 0 and guest.get('width') == absolute['width']
             and guest.get('height') == absolute['height'] and finite(guest.get('scrollX')) and finite(guest.get('scrollY')),
             'actual guest URL/identity/viewport/scroll differs')
        page['bounds'] = absolute
        page.pop('parentBounds')
    return result


def hint_layout(before, selected):
    # The selected color creates one live status line. The next request
    # removes it. No other content or viewport displacement is accepted.
    empty = {'text': '', 'height': 0, 'gap': 7}
    shown = {'text': 'Цвет выбран', 'height': 14, 'gap': 7}
    need(before.get('pickerHint') == (empty if selected else shown)
         and before.get('pickerDisabled') is False and type(before.get('scrollHeight')) is int,
         'unexpected color hint, layout, or disabled picker')
    expected = copy.deepcopy(before)
    expected['pickerHint'] = shown if selected else empty
    expected['scrollHeight'] += (1 if selected else -1) * (shown['height'] + shown['gap'])
    return expected


def settings(before, after, theme, color=None):
    expected = hint_layout(before, color is not None)
    expected['pickerFocused'] = True
    if color is not None:
        expected['appearance']['surfaces'][theme]['top']['color'] = color
        target = [field for field in expected['fields'] if field.get('id') == 'surface-top-color-value']
        need(len(target) == 1, 'exact surface HEX field required')
        target[0]['value'] = color
    need(after == expected, 'picker changed unrelated Settings values, scroll, theme or geometry')


def same_observation(before, after):
    need(before.get('settings') == after.get('settings') and grid(before.get('grid')) == grid(after.get('grid')), 'picker baseline page/Settings changed')
    a, b = copy.deepcopy(before.get('native', {})), copy.deepcopy(after.get('native', {}))
    first, last = a.pop('at', None), b.pop('at', None)
    need(finite(first) and finite(last) and first <= last and a == b, 'picker changed native state between otherwise idle observations')


def capture(directory, row, pid):
    need(type(row) is dict and re.fullmatch(r'mouse-665-windows-colors-[a-z0-9-]+\.png', row.get('name', ''))
         and row.get('source') == 'Windows desktopCapturer screen crop' and row.get('backend') == 'desktopCapturer'
         and row.get('pid') == pid and finite(row.get('at')), 'actual Windows display capture required')
    file = directory / row['name'];C.regular(file, 16*1024**2)
    need(C.identity(file) == {key: row[key] for key in ('name', 'size', 'sha256')}, 'raw display PNG bytes differ')
    image = pixels.decode_png(file.read_bytes())
    need((image['width'], image['height']) == (row.get('width'), row.get('height')), 'raw display crop dimensions differ')
    bounds, physical, display = rect(row.get('bounds')), rect(row.get('physicalBounds')), row.get('display', {})
    screen, screen_physical = rect(display.get('bounds')), rect(display.get('physicalBounds'))
    need(row.get('sourcePixelSize') == {'width': screen_physical['width'], 'height': screen_physical['height']}
         and re.fullmatch('[a-f0-9]{64}', row.get('sourceSha256', '')), 'full native source plane is not bound')
    crop = row.get('cropPixels')
    need(crop == {'x': physical['x']-screen_physical['x'], 'y': physical['y']-screen_physical['y'], 'width': physical['width'], 'height': physical['height']}
         and all(type(v) is int for v in crop.values()) and crop['x'] >= 0 and crop['y'] >= 0
         and crop['x']+crop['width'] <= screen_physical['width'] and crop['y']+crop['height'] <= screen_physical['height']
         and (crop['width'], crop['height']) == (image['width'], image['height']), 'crop is outside its actual physical display')
    sx, sy = screen_physical['width']/screen['width'], screen_physical['height']/screen['height']
    rounded = lambda value: math.floor(value+.5)
    expected = {'x': screen_physical['x']+rounded((bounds['x']-screen['x'])*sx), 'y': screen_physical['y']+rounded((bounds['y']-screen['y'])*sy),
                'width': rounded((bounds['x']+bounds['width']-screen['x'])*sx)-rounded((bounds['x']-screen['x'])*sx),
                'height': rounded((bounds['y']+bounds['height']-screen['y'])*sy)-rounded((bounds['y']-screen['y'])*sy)}
    need(expected == physical and finite(display.get('scaleFactor')) and display['scaleFactor'] > 0, 'DIP/physical source mapping differs')
    return image


def rgba(image, x, y):
    need(type(x) is int and type(y) is int and 0 <= x < image['width'] and 0 <= y < image['height'], 'sample is outside its raw PNG')
    offset = (y*image['width']+x)*4
    return image['data'][offset:offset+4]


def visible_loupe(reference, image, bounds, loupe):
    need(point_inside(bounds, {'x': loupe['x'], 'y': loupe['y']})
         and point_inside(bounds, {'x': loupe['x']+loupe['width']-1, 'y': loupe['y']+loupe['height']-1}), 'observed native loupe is outside the retained owned image')
    changes = 0
    for y in range(loupe['y']-bounds['y'], loupe['y']-bounds['y']+loupe['height']):
        for x in range(loupe['x']-bounds['x'], loupe['x']-bounds['x']+loupe['width']):
            if rgba(reference, x, y) != rgba(image, x, y):
                changes += 1
    need(changes > 0, 'declared native loupe has no actual displayed ink')
    return changes


def verify(directory, source, execution, package, installed):
    directory = Path(directory);report = C.read(directory/'mouse-665-windows-colors.json')
    pid = installed['pid']
    need(report.get('schema') == 1 and report.get('version') == '6.0.65' and report.get('platform') == 'win32' and report.get('arch') == 'x64'
         and report.get('actualInstalled') is True and report.get('fixtureOnly') is True and report.get('physicalUserDeviceVerified') is False
         and report.get('passed') is True and not report.get('failure') and not report.get('cleanupFailure'), 'complete installed Windows color acceptance required')
    need(report.get('source') == source and report.get('execution') == execution and report.get('package') == package
         and report.get('pid') == pid and type(pid) is int and pid > 0 and report.get('profile') == installed['profile']
         and report.get('installed') == {key: installed[key] for key in ('appPath', 'executable')}, 'source/execution/package/installed process binding differs')
    need(set(report.get('files', {})) == FILES, 'complete picker runtime fingerprint required')
    for name, row in report['files'].items():
        need(type(row) is dict and set(row) == {'size', 'sha256'} and type(row['size']) is int and row['size'] > 0, 'runtime byte identity missing')
        if name == 'mouse-platform.node':
            need(row == {key: installed['nativeAddon'][key] for key in ('size', 'sha256')}, 'native sampler addon differs from the inspected installer')
        else:
            need(row['sha256'] == installed['sourceFileHashes'].get(name), 'installed picker source differs: '+name)
    need(report.get('restored') == {key: report.get('initial', {}).get(key) for key in ('bounds', 'model')}, 'original Mouse window/profile appearance was not restored')
    need(report.get('releaseControl') == {'id': 'mouse664-color-restore', 'type': 'button', 'formAssociated': False}, 'post-cancel witness is a credential submit action')
    fixture = report.get('fixture', {});bounds = rect(fixture.get('physicalBounds'));dip = rect(fixture.get('bounds'));point = fixture.get('point')
    need(fixture.get('pid') == pid and fixture.get('sandbox') is True and fixture.get('color') == '#397AC5'
         and type(fixture.get('webContentsId')) is int and fixture['webContentsId'] > 0 and point_inside(bounds, point)
         and dip['width'] == dip['height'] == 256 and fixture.get('dipPoint') == {'x': dip['x']+32, 'y': dip['y']+32}
         and str(fixture.get('url', '')).startswith('data:text/html;charset=utf-8,'), 'owned external sandbox fixture is missing')
    rows = report.get('themes', []);need([row.get('theme') for row in rows] == ['dark', 'light'], 'both native themes must run in exact order')
    captures = report.get('captures', []);names = ['mouse-665-windows-colors-'+theme+'-'+stage+'.png' for theme in ('dark', 'light') for stage in ('external-baseline', 'select', 'cancel', 'restored')]
    need([row.get('name') for row in captures] == names and sorted(file.name for file in directory.glob('mouse-665-windows-colors-*.png')) == sorted(names), 'exact eight raw picker images required')
    images = {row['name']: capture(directory, row, pid) for row in captures}
    inputs = report.get('inputs', []);need(type(inputs) is list and len(inputs) >= 10, 'native visible control actions missing')
    for value in inputs:
        need(value.get('source') == 'User32' and value.get('posted') is True and type(value.get('events')) is list and len(value['events']) == 1
             and value['events'][0].get('trusted') is True and value['events'][0].get('target') is True
             and finite(value.get('at')) and value['events'][0].get('at', 0) >= value['at'], 'a visible control lacked exactly one trusted native click')
    results, previous_completion = [], None
    for row in rows:
        theme = row['theme'];baseline = row.get('baseline', {});owner = baseline.get('native', {}).get('owner');native(baseline.get('native'), pid, owner)
        need(row.get('passed') is True and row.get('expectedHex') == '#397AC5' and baseline['native'].get('active') is False
             and baseline.get('settings', {}).get('theme') == theme and baseline['settings'].get('open') is True
             and baseline['settings'].get('picking') is False and baseline['settings'].get('page') == 'surfaces'
             and disjoint(baseline['native']['ownerBounds'], bounds), 'fixture is not genuinely outside Mouse before selection')
        grid(baseline.get('grid'))
        if previous_completion is not None:
            need(baseline['native']['owner'] == previous_completion['owner']
                 and baseline['native']['requestSerial'] == baseline['native']['completedSerial'] == previous_completion['completedSerial']
                 and baseline['native']['disposition'] == 'cancelled' and baseline['native']['at'] >= previous_completion['at'],
                 'theme switch replaced or repeated the native picker request history')
        reference_row = row.get('externalBaseline');need(reference_row in captures and reference_row['name'] == names[0 if theme == 'dark' else 4]
                                                       and reference_row['physicalBounds'] == bounds, 'external baseline image differs')
        reference = images[reference_row['name']];x,y = point['x']-bounds['x'], point['y']-bounds['y']
        need(all(rgba(reference, x+dx, y+dy) == bytes([57,122,197,255]) for dy in range(-2,3) for dx in range(-2,3)), 'actual outside-window source pixel is not the owned reference color')
        seen_loupes = []
        for disposition, stage in (('selected','select'), ('cancelled','cancel')):
            action = row.get(disposition, {});base = action.get('baseline', {});before,after = action.get('before',{}),action.get('after',{})
            need(action.get('passed') is True and action.get('open') in inputs and action['open'].get('selector') == '[data-surface="top"][data-surface-pick="color"]'
                 and action.get('externalClicks') == [], 'picker was not opened through the real control or leaked a click')
            same_observation(baseline if disposition == 'selected' else row['selected']['after'], base)
            active(action.get('shown'), base['native']);active(before.get('native'), base['native'], point)
            move = action.get('pointer', {});need(move.get('source') == 'User32' and move.get('point') == point and move.get('dipPoint') == fixture['dipPoint']
                                                   and move.get('result') == {'warpResult': 0, 'postAccess': True}, 'real outside-window pointer movement missing')
            inactive = base['settings'] if disposition == 'selected' else hint_layout(base['settings'], False)
            expected_pending = {**inactive, 'pickerFocused': False, 'pickerDisabled': True,
                                'picking': True, 'visibility': 'hidden', 'dimDisplay': 'none'}
            need(before.get('settings') == expected_pending and grid(before.get('grid')) == grid(base.get('grid')), 'native presentation changed live pages or failed to undim Settings')
            need(before['native'].get('sampleHex') == '#397AC5', 'native DIB pixel disagrees with the independent raw source image')
            image_row = action.get('image');need(image_row in captures and image_row['name'] == 'mouse-665-windows-colors-'+theme+'-'+stage+'.png'
                                                 and image_row['physicalBounds'] == bounds and image_row['at'] <= before['native']['at'], 'pre-input raw picker image missing')
            seen_loupes.append(visible_loupe(reference, images[image_row['name']], bounds, before['native']['loupeBounds']))
            event = action.get('input', {});need(event.get('source') == 'User32' and event.get('posted') is True and event.get('kind') == ('click' if disposition == 'selected' else 'ESC')
                                                    and event.get('point') == (point if disposition == 'selected' else None), 'one native selection/cancel input required')
            finished(after.get('native'), before['native'], disposition, event.get('at'))
            settings(base['settings'], after.get('settings'), theme, '#397AC5' if disposition == 'selected' else None)
            need(grid(after.get('grid')) == grid(base['grid']), 'selection/cancel navigated, clipped or moved a page')
        restored_row = row.get('restoredImage');need(restored_row in captures and restored_row['name'] == 'mouse-665-windows-colors-'+theme+'-restored.png', 'restored Settings raw image missing')
        release = row.get('release', {});before, after = release.get('before', {}), release.get('after', {})
        need(before.get('settings', {}).get('open') is False and after.get('settings') == before['settings']
             and grid(before.get('grid')) == grid(after.get('grid')) == grid(row['cancelled']['after']['grid']), 'ordinary post-cancel click changed pages or closed Settings incorrectly')
        need(before['settings']['appearance'] == row['cancelled']['after']['settings']['appearance'], 'closing Settings changed the selected color')
        event, receipts = release.get('input', {}), release.get('events')
        need(event.get('source') == 'User32' and event.get('coordinateSpace') == 'electron-screen-dip' and event.get('posted') is True
             and type(receipts) is list and len(receipts) == 1 and receipts[0].get('trusted') is True
             and finite(event.get('at')) and event['at'] <= receipts[0].get('at', 0) <= after.get('at', 0), 'capture release needs a real trusted guest click')
        pages = [page for page in before['grid']['pages'] if page['id'] == release.get('pageId')];need(len(pages) == 1, 'release clicked an unrelated page')
        page = pages[0];view = page['bounds'];parent = page.get('parentBounds') or {'x':0,'y':0};own = restored_row['bounds'];z = page['zoom']
        button = {'x': own['x']+view['x']+parent['x']+24*z, 'y': own['y']+view['y']+parent['y']+24*z, 'width':180*z, 'height':40*z}
        need(point_inside(button, event.get('point')), 'post-cancel click was outside the actual guest witness')
        for value in (before['native'], after['native']):
            native(value, pid, owner)
            need(value.get('active') is False and value.get('popupExists') is False and value.get('captureWindow') == '0'
                 and value.get('requestSerial') == value.get('completedSerial') == row['cancelled']['after']['native']['completedSerial']
                 and value.get('disposition') == 'cancelled', 'sampler retained capture or reopened before guest input')
        results.append({'theme':theme, 'outsideSelectionHex':'#397AC5', 'nativeSelection':True, 'nativeEscape':True, 'guestInputReleased':True, 'visibleLoupeChangedPixels':seen_loupes})
        previous_completion = after['native']
    return {'schema':1, 'passed':True, 'actualInstalled':True, 'fixtureOnly':True, 'physicalUserDeviceVerified':False,
            'source':source, 'execution':execution, 'package':package, 'pid':pid, 'themes':results, 'rawPNGs':8}
