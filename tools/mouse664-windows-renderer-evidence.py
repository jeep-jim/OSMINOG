#!/usr/bin/env python3
"""Independently read source-bound Windows64 Chromium evidence, never native proof."""
from __future__ import annotations
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import struct


def load(name):
    spec = importlib.util.spec_from_file_location('windows64_' + name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


shared = load('mouse664-renderer-evidence.py')
pixels = load('mouse660-avatar-pixels.py')
need, read, digest, regular = shared.need, shared.read, shared.digest, shared.regular
STEPS = [('room-tabs', 'tools/mouse-room-tabs-ui-check.cjs'), ('ui', 'tools/mouse-settings-overlay-ui-check.cjs'),
         ('avatars', 'tools/mouse-avatar-ui-check.cjs'), ('room-raster', 'desktop/mouse-room-surface.test.cjs'),
         ('notebook', 'tools/mouse-notebook-ui-check.cjs'), ('own-site-theme', 'tools/mouse-own-site-theme-ui-check.cjs'),
         ('documents', 'tools/mouse-documents-ui-check.cjs'), ('input-anchor', 'tools/mouse-input-anchor-ui-check.cjs'),
         ('capture64', 'tools/mouse664-capture-ui-check.cjs')]
EXTRA_SOURCES = ['desktop/mouse-desktops.cjs', 'desktop/mouse-notebook.cjs', 'desktop/mouse-profile-context.cjs',
                 'desktop/mouse-page-theme.cjs', 'desktop/mouse-page-preload.cjs', 'desktop/mouse-input-language.cjs',
                 'desktop/mouse-documents.cjs', 'desktop/mouse-document-zip.cjs', 'desktop/mouse-document-images.cjs',
                 'desktop/mouse-document-fixtures.cjs', 'desktop/mouse-662-documents-smoke.cjs', 'desktop/mouse-flash-crypto.js',
                 'tools/mouse-port-ui-check.cjs', 'tools/mouse664-windows-renderer.cjs', 'tools/mouse664-windows-renderer-evidence.py',
                 'tools/mouse662-renderer-evidence.py', 'tools/mouse664-renderer-evidence.py', 'tools/mouse664-capture-evidence.py',
                 'tools/mouse660-avatar-pixels.py'] + ['website/' + name for name in (
                     'site.css', 'site.js', 'i18n.js', 'language-picker.js', 'language-picker.css', 'favicon.svg', 'favicon-dark.svg', 'fonts/MouseGrid.ttf')]
ROOM_CASES = ['cached-page-preview-list-grid-and-room-wording', 'twelve-visible-panes-outside-preview-close-and-native-viewport-preservation',
              'ordinary-new-tab-and-outside-dismissal-preserve-table', 'light-dark-sidebar-screenshots-and-bounded-layout',
              'right-edge-counter-with-one-tab-and-window-resize', 'zero-ninety-nine-one-hundred-counter-boundaries',
              'explicit-placement-fills-empty-pane-without-replacing-occupants', 'explicit-placement-adds-one-pane-under-twelve-and-preserves-pins',
              'room-ownership-background-popup-and-stale-event-boundaries', 'serialized-production-room-bank-and-all-tab-ids-survive-shell-relaunch',
              'english-controls-preserve-user-tab-title-and-custom-room-name', 'unsupported-platform-tab-strip-preserved']
AVATAR_CASES = ['first-run-opens-once-through-native-overlay-hold-and-loads-all-30-bundled-images',
                'locked-rare-portraits-remain-browsable-with-real-condition-and-cannot-submit',
                'keyboard-selection-submits-only-preset-id-and-completed-first-run-does-not-repeat',
                'settings-reopens-current-character-and-keeps-custom-photo-action',
                'first-run-Escape-is-one-persisted-skip-without-selecting-a-character',
                'existing-photo-and-previous-skip-are-preserved-without-an-automatic-picker',
                'grant-refresh-enables-rare-selection-and-refusal-keeps-dialog-and-previous-avatar',
                'dark-and-light-layouts-keep-all-30-circular-portraits-and-readable-names-with-scrolling-at-normal-and-800x600-sizes',
                'English-copy-updates-without-changing-selected-character',
                'private-mode-closes-picker-and-a-late-selection-reply-cannot-reveal-the-profile']


def ordinary_files(directory):
    directory = Path(directory)
    need(directory.is_dir() and not directory.is_symlink(), 'ordinary source/evidence directory required')
    result = []
    for file in sorted(directory.rglob('*')):
        need(not file.is_symlink(), 'source/evidence links are not accepted')
        if file.is_dir():
            continue
        need(file.is_file() and file.stat().st_size <= 64 * 1024**2, 'bounded ordinary source/evidence file required')
        result.append(file.relative_to(directory).as_posix())
    need(len(result) <= 10000, 'bounded source/evidence file count required')
    return result


def file_map(directory, names):
    result = {}
    for name in sorted(set(names)):
        file = regular(directory, name, 64 * 1024**2)
        result[name] = {'size': file.stat().st_size, 'sha256': digest(file)}
    return result


def source_map(tree):
    names = [name for _, name in STEPS] + EXTRA_SOURCES
    for folder in ('desktop/mouse', 'shared/mouse-avatars'):
        names += [folder + '/' + name for name in ordinary_files(Path(tree) / folder)]
    return file_map(tree, names)


def family(value, binding):
    shared.renderer_identity(value, 'win32')
    need(value.get('actualNative') is False and value.get('chromiumSandbox', value.get('sandbox')) is True
         and value.get('source', value.get('execution')) == binding, 'explicit Windows sandbox/source/fixture identity required')


def verify_manifest(directory, tree, binding):
    value = read(regular(directory, 'windows-renderer.json', 8 * 1024**2))
    family(value, binding)
    need(value.get('schema') == 'mouse64-windows-renderer-run/v1' and value.get('passed') is True
         and value.get('fixtureOnly') is True and value.get('actualInstalledWindows') is False and 'error' not in value,
         'complete Windows renderer run required')
    expected = [{'name': name, 'script': script, 'args': ['--test', script] if name == 'room-raster' else [script],
                 'status': 0, 'signal': None, 'log': name + '.log'} for name, script in STEPS]
    need(value.get('steps') == expected, 'all nine renderer scenarios must execute successfully without substitutions')
    need(value.get('sourceFiles') == source_map(tree), 'exact renderer source/asset/driver hashes differ')
    names = ordinary_files(directory)
    names.remove('windows-renderer.json')
    need(value.get('members') == file_map(directory, names), 'complete raw renderer member map differs')
    need(all(name.split('/')[0] in {row[0] for row in STEPS} or name in {row[0] + '.log' for row in STEPS} for name in names),
         'unrecognized renderer family or output file')
    need(not any(re.search(r'(^|/)(failure\.|.*-failure\.png$|avatar-ui-error\.txt$)', name) for name in names), 'mixed failure evidence is not accepted')
    png_count = 0
    for name in names:
        if name.endswith('.png'):
            raw = regular(directory, name).read_bytes()
            need(len(raw) >= 24, 'complete PNG header required')
            width, height = struct.unpack('>II', raw[16:24])
            shared.support.validate_png(raw, width, height, minimum_bytes=64)
            png_count += 1
    return {'memberCount': len(names), 'pngCount': png_count, 'summary': shared.identity(directory, 'windows-renderer.json')}


def rgba(value):
    need(type(value) is list and len(value) == 4 and all(type(n) is int and 0 <= n <= 255 for n in value), 'actual RGBA sample required')
    return value


def same_color(first, second, tolerance=1):
    need(max(abs(a-b) for a, b in zip(rgba(first), rgba(second))) <= tolerance, 'actual renderer colors differ')


def at(image, point):
    return shared._capture64.rgba_at(image, point.get('x'), point.get('y'))


def decode(directory, name):
    return pixels.decode_png(regular(directory, name, 16 * 1024**2).read_bytes())


def verify_rooms(directory, tree, binding):
    value = read(regular(directory, 'summary.json')); family(value, binding)
    need(value.get('pass') is True and value.get('pageErrors') == [], 'room UI errors or failure')
    rows = value.get('reports', [])
    need([row.get('name') for row in rows] == ROOM_CASES, 'all twelve room scenarios required')
    need(value.get('sourceHashes') == {name: digest(Path(tree) / 'desktop/mouse' / name) for name in ('browser.js', 'room-tabs.js', 'room-tabs.css', 'index.html')}, 'room runtime hashes differ')
    views = rows[0].get('views', [])
    need(rows[0].get('fixturePreview') is True and [view.get('mode') for view in views] == ['list', 'grid'], 'both room preview presentations required')
    for view in views:
        need(len(view.get('dimensions', [])) == 2 and all(shared.number(row.get('width')) and row['width'] > 100 and row.get('overflow') is False for row in view['dimensions']), 'room preview is clipped or incomplete')
    need(rows[1] == {'name': ROOM_CASES[1], 'initial': 3, 'afterClose': 2, 'visibleHeaderTabs': 12}, 'room membership or 6 by 2 grid differs')
    need(rows[4].get('widths') == [1440, 900, 1440] and len(rows[4].get('rightGaps', [])) == 3
         and all(shared.number(gap) and 125.5 <= gap <= 134 for gap in rows[4]['rightGaps']), 'Windows room counter escaped the reserved window controls')
    need(rows[5] == {'name': ROOM_CASES[5], 'counts': [0, 99, 100], 'lastLabel': '99+', 'lastRows': 100}, 'room counter boundaries differ')
    need(type(rows[9].get('tabs')) is int and rows[9]['tabs'] > 2 and type(rows[9].get('roomOrder')) is int and 0 < rows[9]['roomOrder'] <= rows[9]['tabs'], 'durable room restart evidence missing')
    for theme in ('light', 'dark'):
        for suffix in ('', '-list', '-grid'):
            image = decode(directory, 'room-tabs-' + theme + suffix + '.png')
            need((image['width'], image['height']) == (1440, 960), 'room screenshot viewport differs')
    return {'passed': True, 'scenarioCount': len(rows)}


def panel_hash(image, proof):
    crop = proof.get('crop', {})
    need(set(crop) == {'x', 'y', 'width', 'height'} and all(type(n) is int for n in crop.values()), 'integer panel crop required')
    x, y, width, height = (crop[key] for key in ('x', 'y', 'width', 'height'))
    need(x >= 0 and y >= 0 and width > 0 and height > 0 and x + width <= image['width'] and y + height <= image['height'], 'panel crop escaped PNG')
    data = b''.join(image['data'][((y+dy)*image['width']+x)*4:((y+dy)*image['width']+x+width)*4] for dy in range(height))
    need(all(alpha == 255 for alpha in data[3::4]) and proof.get('pixels') == width*height and proof.get('nonopaque') == 0
         and proof.get('firstNonopaque') is None and proof.get('sha256') == hashlib.sha256(data).hexdigest(), 'actual Settings panel pixels are not opaque/source-independent')


def verify_settings(directory, binding):
    value = read(regular(directory, 'summary.json')); family(value, binding)
    need(value.get('version') == '6.0.64' and type(value.get('passed')) is int and value['passed'] == len(value.get('reports', [])) == 11
         and value.get('errors') == [], 'complete Windows64 Settings renderer receipts required')
    need([row.get('theme') for row in value.get('composition', [])] == ['light', 'dark'], 'both Settings themes required')
    for row in value['composition']:
        theme = row['theme']; shade = 255 if theme == 'light' else 0
        need(row.get('opacity') == '1' and row.get('transform') == 'none' and int(row['panelZ']) > int(row['shadeZ']), 'Settings layer order or final animation differs')
        first = decode(directory, 'settings-overlay-' + theme + '.png')
        second = decode(directory, 'settings-overlay-' + theme + '-second-page.png')
        for key in ('control', 'outside'):
            same_color(at(first, row['points'][key]), row['shaded'][key], 0)
        same_color(row['unshaded']['outside'], [31, 71, 111, 255], 0)
        same_color(row['shaded']['outside'], [int(n/2 + shade/2 + .5) for n in [31, 71, 111]] + [255])
        same_color(row['shaded']['control'], row['unshaded']['control'])
        need(rgba(row['transparent']['outside'])[3] in (127, 128), 'Settings viewport has extra opaque backing')
        composition = row['panelComposition']
        panel_hash(first, composition['firstPanel']); panel_hash(second, composition['secondPanel'])
        need(composition['firstPanel'] == composition['secondPanel'] == composition['transparentPanel'], 'Settings panel depends on native page paint')
        same_color(at(second, row['points']['outside']), [int(n/2 + shade/2 + .5) for n in [211, 51, 11]] + [255])
    need([row.get('theme') for row in value.get('bars', [])] == ['light', 'dark'], 'both chrome themes required')
    for row in value['bars']:
        need([mode.get('paneMode') for mode in row.get('modes', [])] == ['square', 'rounded'], 'both pane modes required')
        for mode in row['modes']:
            geometry = mode['geometry']; tabs = geometry.get('tabs', [])
            need(geometry.get('border') == '0px' and geometry.get('textPlus') is True and any(tab.get('active') for tab in tabs) and any(tab.get('active') is False for tab in tabs), 'active/inactive chrome or text zoom missing')
            for tab in tabs:
                need(tab.get('opacity') == 1, 'tab text/icons were faded')
                if mode['paneMode'] == 'square':
                    need(tab.get('top') == tab.get('bottom') == tab.get('radius') == 0 and tab.get('separator') == 1
                         and tab.get('gap') in (None, 1) and (tab.get('active') or abs(tab.get('alpha', -1)-.5) <= .01), 'square chrome geometry or inactive tint differs')
                else:
                    need(tab['top'] >= 3 and tab['bottom'] >= 3 and tab['radius'] >= 3, 'rounded tab spacing differs')
            need(mode.get('retiredPortAbsent') is True and len(mode.get('idle', [])) >= 12, 'retired Port or missing chrome controls')
            for control in mode['idle']:
                need(control.get('background') == 'rgba(0, 0, 0, 0)' and control.get('shadow') == 'none'
                     and (control.get('image') != 'none' if control.get('id') == 'desktops-button' else control.get('image') == 'none'), 'idle chrome painted an unwanted button background')
            lights = mode.get('lights', [])
            need([light.get('action') for light in lights] == ['minimize', 'zoom', 'quit'] and all(light.get('width') == 40 and light.get('height') == 32
                 and light.get('opacity') == 1 and light.get('appRegion') == 'no-drag' and light.get('color') == 'rgba(0, 0, 0, 0)' for light in lights), 'Windows controls were replaced with Mac traffic lights')
    need([row.get('theme') for row in value.get('quickPanels', [])] == ['light', 'dark'], 'both quick-panel themes required')
    for row in value['quickPanels']:
        expected = [(panel, kind) for panel in ('#temperature-panel', '#global-zoom-panel', '#input-language-menu') for kind in ('mouse', 'touch')]
        need([(case.get('panel'), case.get('input')) for case in row['cases']] == expected and row.get('proposalOutsideRejected') is True
             and all(case.get('outsideAlpha') == 0 and case.get('nativeBoundsPreserved') is True and case.get('dismissed') is True for case in row['cases']), 'quick panel changed the page viewport or swallowed dismissal')
    flash = value.get('flashTransfers', {})
    need([(case.get('theme'), case.get('width')) for case in flash.get('cases', [])] == [(theme, width) for theme in ('light', 'dark') for width in (300, 420, 640)], 'all Flash widths and themes required')
    for case in flash['cases']:
        need(len(case.get('rows', [])) == 3, 'all three owned transfer rows required')
        for row in case['rows']:
            need(row['entry']['width'] >= row['row']['width']-1 and row['labelLines'] == 1 and row['scrollWidth'] <= row['clientWidth']+1, 'Flash labels overflow or wrap vertically')
    need(flash.get('actions') == [{'action': 'open-received-folder', 'payload': {'transferId': 'c'*32}}, {'action': 'forget-transfer', 'payload': {'transferId': 'c'*32, 'role': 'complete'}}], 'Flash actions lost transfer identity')
    return {'passed': True, 'themeCount': 2, 'paneModes': 2, 'quickPanelCases': 12, 'flashCases': 6}


def verify_avatars(directory, tree, binding):
    value = read(regular(directory, 'avatar-ui-result.json')); family(value, binding)
    need(value.get('passed') is True and value.get('errors') == [] and value.get('checks') == [{'name': name, 'passed': True} for name in AVATAR_CASES], 'complete avatar interaction/refusal coverage required')
    ids = {row['presetId'] for row in read(Path(tree) / 'shared/mouse-avatars/manifest.json')['items']}
    for key, width, height in (('geometry', 800, 600), ('normalGeometry', 1180, 880)):
        geometry = value[key]
        need(0 <= geometry['x'] < geometry['right'] <= width and 0 <= geometry['y'] < geometry['bottom'] <= height
             and geometry['scrollWidth'] == geometry['clientWidth'] and geometry['gridScroll'] is True, 'avatar picker is clipped or cannot scroll')
        cards = geometry.get('cards', [])
        need(len(cards) == 30 and {card.get('id') for card in cards} == ids, 'all thirty bundled characters required')
        for card in cards:
            need(card['height'] >= 118 and min(card['portraitWidth'], card['portraitHeight']) >= 64 and abs(card['portraitWidth']-card['portraitHeight']) <= 1
                 and card['nameHeight'] >= 12 and card['nameTop'] >= card['portraitBottom'] and card['nameBottom'] <= card['height']-4, 'avatar label overlaps portrait or escapes its card')
    scroll = value['scroll']; need(scroll['top'] > 0 and scroll['selectedTop'] >= 0 and scroll['selectedBottom'] <= scroll['height'], 'selected avatar is not scrolled into view')
    return {'passed': True, 'caseCount': len(AVATAR_CASES), 'nativeOverlayVerified': False}


def verify_room_raster(directory, binding):
    value = read(regular(directory, 'room-surface-raster.json')); family(value, binding)
    need(value.get('pass') is True and value.get('fixtureOnly') is True and value.get('nativeMaterialVerified') is False, 'room material fixture boundary required')
    definitions = ['default', 'solid'] + ['gradient-' + str(angle) + '-' + str(opacity) for angle in (0, 37, 90, 180, 233, 270) for opacity in (0, 37, 100)]
    expected = [(theme + '-' + material + '-dpr' + str(dpr) + '-' + definition, material) for dpr in (1, 2) for theme in ('light', 'dark') for material in ('opaque', 'glass') for definition in definitions]
    rows = value.get('cases', [])
    need([(row.get('name'), row.get('material')) for row in rows] == expected, 'all160 ordered room material/DPR/theme/gradient receipts required')
    for row in rows:
        need(row.get('maskCount') == (3 if row['material'] == 'glass' else 0), 'room mask ownership differs')
        for index in range(3):
            same_color(row['actual']['drawer'+str(index)], row['actual']['footer'+str(index)], 2)
    need([row.get('dpr') for row in value.get('composition', [])] == [1, 2], 'both material DPR composition receipts required')
    for row in value['composition']:
        same_color(row['visible']['inside'], row['visible']['footer'], 2)
        need(row['clear']['inside'][3] == row['clear']['footer'][3] == row['switching']['inside'][3] == row['moved']['newInside'][3] == 0
             and row['clear']['outside'][3] == row['switching']['outside'][3] == row['moved']['oldTop'][3] == row['restored']['inside'][3] == 255
             and row['cloneMask'] == {'mask': 'none', 'count': 4} and row['closed'] == {'count': 0, 'masks': 0}, 'moving room mask failed transparency, clone or close cleanup')
    return {'passed': True, 'caseCount': len(rows), 'nativeMaterialVerified': False}


def verify(directory, tree, binding):
    directory, tree = Path(directory), Path(tree)
    need(binding == shared.support.source_identity(binding.get('sha'), binding.get('runId'), binding.get('attempt')), 'exact Windows renderer source/run/attempt required')
    manifest = verify_manifest(directory, tree, binding)
    result = shared.verify(directory, tree, binding, 'win32')
    result.update(schema='mouse64-windows-renderer-acceptance/v1', manifest=manifest,
                  rooms=verify_rooms(directory/'room-tabs', tree, binding), settings=verify_settings(directory/'ui', binding),
                  avatars=verify_avatars(directory/'avatars', tree, binding), roomRaster=verify_room_raster(directory/'room-raster', binding),
                  actualNative=False, actualInstalledWindows=False)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ('directory', 'source-tree', 'source', 'run', 'attempt', 'output'):
        parser.add_argument('--' + key, required=True)
    args = parser.parse_args()
    output, directory = Path(args.output).resolve(), Path(args.directory).resolve()
    need(output != directory and directory not in output.parents, 'reader output must stay outside immutable raw evidence')
    result = verify(directory, args.source_tree, shared.support.source_identity(args.source, args.run, args.attempt))
    output.write_text(json.dumps(result, indent=2, ensure_ascii=False, allow_nan=False)+'\n')
    print('MOUSE_664_WINDOWS_RENDERER_EVIDENCE_PASS')


if __name__ == '__main__':
    main()
