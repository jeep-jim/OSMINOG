#!/usr/bin/env python3
"""Independently verify the installed Mac overlay geometry, input and OS pixels."""
import argparse
import importlib.util
import json
import math
from pathlib import Path

spec = importlib.util.spec_from_file_location('mouse647_pixels', Path(__file__).with_name('mouse-631-acceptance.py'))
P = importlib.util.module_from_spec(spec)
spec.loader.exec_module(P)


def need(value, message):
    if not value:
        raise ValueError('Mouse647 settings overlay: ' + message)


def geometry(sample):
    before, opened, after = sample['before'], sample['settings'], sample['after']
    need(len(before['native']) == len(opened['native']) == len(after['native']) == 2, 'two native pages are required')
    for old, current, restored in zip(before['native'], opened['native'], after['native']):
        for key in ('tabId', 'webContentsId', 'bounds', 'viewBounds', 'parentBounds', 'actualBounds'):
            need(current[key] == old[key] == restored[key], 'opening or closing settings moved/replaced a native page: ' + key)
        for row in (old, current, restored):
            need(row['actualBounds'] == row['bounds'] and all(row.get(k) is True for k in ('visible', 'parentVisible', 'cachedVisible', 'attached')),
                 'a native page was hidden, detached or resized')
    need(before['guest']['viewport'] == opened['guest']['viewport'] == after['guest']['viewport'], 'the website viewport changed')
    need(before['readback']['start']['slotBounds'] == opened['readback']['start']['slotBounds'] == after['readback']['start']['slotBounds'],
         'the internal page moved in the grid')
    need(opened['guest']['mask'] is None and opened['guest']['author'] == before['guest']['author'], 'the website was modified to simulate an overlay')
    for initial, current in zip(before['identities'], opened['identities']):
        for key in ('id', 'index', 'desk', 'webContentsId', 'url', 'navigationEpoch', 'identity', 'timeOrigin', 'field', 'scrollX', 'scrollY', 'cookie'):
            need(current[key] == initial[key], 'the live page lost ' + key)
        need(current['ticks'] >= initial['ticks'], 'the live page timer restarted')
    theme, shell = sample['theme'], opened['readback']
    need(shell['overlay'] is True and shell['settingsOpen'] is True and shell['dimmed'] is True, 'the actual settings overlay is not open')
    need(shell['settings']['backdropFilter'] == shell['mask']['backdropFilter'] == 'none', 'the overlay still blurs pages')
    need(shell['mask']['backgroundColor'] == ('rgba(255, 255, 255, 0.5)' if theme == 'light' else 'rgba(0, 0, 0, 0.5)'),
         'the overlay is not the exact requested theme color at 50 percent')
    need(opened['clicks'] == before['guest']['clicks'] and opened['outsideDismissed']['readback']['settingsOpen'] is False,
         'the outside click activated a website or failed to dismiss settings')


def native_pixels(read, record, sample):
    name = 'mouse-637-sidebar-settings-' + sample['theme'] + '.png'
    need(record['filename'] == name and record['displayFilename'] == name[:-4] + '-display.png'
         and record['source'] == 'globalCapture.acquire(display)' and record['kind'] == 'screen' and record['backend'],
         'an actual full-display capture is required')
    blob, full_blob = read(name), read(record['displayFilename'])
    need(P.digest(blob) == record['sha256'] and P.digest(full_blob) == record['displaySha256'], 'native PNG bytes changed')
    image, full = P.decode_png(blob, name), P.decode_png(full_blob, record['displayFilename'])
    display, bounds = P.rectangle(record['display']['bounds'], 'display'), P.rectangle(record['contentBounds'], 'content')
    sx, sy = full['width'] / display['width'], full['height'] / display['height']
    left, top = (bounds['x'] - display['x']) * sx, (bounds['y'] - display['y']) * sy
    crop = {'x': math.floor(left), 'y': math.floor(top), 'width': math.ceil(left + bounds['width'] * sx) - math.floor(left),
            'height': math.ceil(top + bounds['height'] * sy) - math.floor(top)}
    need(record['cropPixels'] == crop and image['width'] == crop['width'] and image['height'] == crop['height'], 'window crop geometry differs')
    need(crop['x'] >= 0 and crop['y'] >= 0 and crop['x'] + crop['width'] <= full['width'] and crop['y'] + crop['height'] <= full['height'], 'crop outside display')
    mapping = {'originX': left - crop['x'], 'originY': top - crop['y'], 'scaleX': sx, 'scaleY': sy}
    need(all(P.finite(record['mapping'].get(k)) and abs(record['mapping'][k] - value) < 1e-8 for k, value in mapping.items()), 'native DPI mapping differs')
    for x in range(0, image['width'], max(1, image['width'] // 37)):
        for y in range(0, image['height'], max(1, image['height'] // 31)):
            need(P.pixel(image, x, y) == P.pixel(full, crop['x'] + x, crop['y'] + y), 'window PNG differs from its full-display crop')
    opened = sample['settings']
    panel, point = opened['native'][0]['bounds'], opened['guest']['witness']['point']
    expected = [146, 199, 223, 255] if sample['theme'] == 'light' else [19, 72, 96, 255]
    witnesses = [{'x': panel['x'] + point['x'], 'y': panel['y'] + point['y']}, opened['readback']['witness']['point']]
    chrome = opened['readback']['chromeWitnesses']
    need([value['id'] for value in chrome] == ['mouse-646-top-witness', 'mouse-646-bottom-witness'], 'both chrome regions are required')
    witnesses.extend(value['point'] for value in chrome)
    need(opened['guest']['witness']['color'] == opened['readback']['witness']['color'] == 'rgb(37, 143, 191)', 'owned source color changed')
    for point in witnesses:
        x, y = math.floor(mapping['originX'] + point['x'] * sx), math.floor(mapping['originY'] + point['y'] * sy)
        need(x >= 0 and y >= 0 and P.close_rgba(P.pixel(image, x, y), expected, 3), 'actual OS pixels do not show one 50 percent theme overlay')
    return name


def verify(read):
    artifacts = {}
    def bound(name):
        need(name in ('mouse-637-features.json', 'mouse-637-features-write.json') or name in {
            'mouse-637-sidebar-settings-' + theme + suffix for theme in ('light', 'dark') for suffix in ('.png', '-display.png')}, 'unexpected evidence path')
        data = read(name)
        artifacts[name] = {'file': name, 'sha256': P.digest(data), 'bytes': len(data)}
        return data
    facts, write = (json.loads(bound(name)) for name in ('mouse-637-features.json', 'mouse-637-features-write.json'))
    need(facts.get('version') == '6.0.47' and facts.get('platform') == 'darwin' and facts.get('arch') == 'arm64'
         and all(facts.get(k) is True for k in ('ok', 'restored', 'packaged', 'profileIsolated')), 'not a completed installed Mac47 run')
    need(type(facts.get('pid')) is int and facts['pid'] == write.get('pid') and facts['pid'] != facts.get('restart', {}).get('pid'), 'distinct process evidence required')
    report = facts.get('sidebarFocus', {})
    need(report == write.get('sidebarFocus') and report.get('ok') is True and report.get('overlay') is True and report.get('opacity') == .5, 'overlay proof changed or failed')
    need([s.get('theme') for s in report.get('samples', [])] == ['light', 'dark'], 'both themes required')
    captures = {row['filename']: row for row in facts['captures']}
    checked = []
    for sample in report['samples']:
        geometry(sample)
        name = sample['captures']['settings']
        capture = captures[name]
        need(capture['pid'] == facts['pid'], 'capture belongs to another process')
        checked.append(native_pixels(bound, capture, sample))
        event = sample['settings']['clickInput']
        need(event in facts['nativeInputs'] and event.get('source') == 'CGEvent' and event.get('pid') == facts['pid']
             and event.get('nativeEvents') == [] and event.get('consumedBySidebar') is True, 'the elevated shell did not consume real native input')
        origin = capture['contentBounds']
        need(any(item.get('trusted') is True and abs(item['x'] - (event['point']['x'] - origin['x'])) <= 2
                 and abs(item['y'] - (event['point']['y'] - origin['y'])) <= 2 for item in event.get('shellEvents', [])), 'missing trusted overlay pointer receipt')
    return {'schema': 1, 'version': '6.0.47', 'platform': 'darwin', 'arch': 'arm64', 'ok': True,
            'writePid': facts['pid'], 'readPid': facts['restart']['pid'], 'nativeCaptures': checked, 'artifacts': list(artifacts.values())}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    args = parser.parse_args()
    result = verify(lambda name: (args.directory / name).read_bytes())
    (args.directory / 'mouse-647-settings-acceptance.json').write_text(json.dumps(result, indent=2) + '\n')
    print('MOUSE_647_SETTINGS_ACCEPTANCE_PASS')
