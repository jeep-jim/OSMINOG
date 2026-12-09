#!/usr/bin/env python3
"""Independently read source-bound Windows65 Chromium evidence, never native proof."""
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


shared = load('mouse665-windows-renderer-shared.py')
start65 = load('mouse665-windows-start-evidence.py')
preservation65 = load('mouse665-windows-capture-preservation-evidence.py')
capacity65 = load('mouse665-windows-room-capacity-evidence.py')
fullscreen65 = load('mouse665-windows-fullscreen-evidence.py')
pixels = load('mouse660-avatar-pixels.py')
need, read, digest, regular = shared.need, shared.read, shared.digest, shared.regular
STEPS = [('room-tabs', 'tools/mouse-room-tabs-ui-check.cjs'), ('ui', 'tools/mouse-settings-overlay-ui-check.cjs'),
         ('avatars', 'tools/mouse-avatar-ui-check.cjs'), ('room-raster', 'desktop/mouse-room-surface.test.cjs'),
         ('notebook', 'tools/mouse-notebook-ui-check.cjs'), ('own-site-theme', 'tools/mouse-own-site-theme-ui-check.cjs'),
         ('documents', 'tools/mouse-documents-ui-check.cjs'), ('input-anchor', 'tools/mouse-input-anchor-ui-check.cjs'),
         ('capture64', 'tools/mouse664-capture-ui-check.cjs'), ('start-page', 'tools/mouse-start-ui-check.cjs'),
         ('capture-preservation65', 'tools/mouse665-capture-preservation-ui-check.cjs')]
EXTRA_SOURCES = ['desktop/mouse-665-windows-capture-preservation-smoke.cjs','desktop/mouse-desktops.cjs', 'desktop/mouse-665-room-capacity-smoke.cjs', 'desktop/mouse-notebook.cjs', 'desktop/mouse-profile-context.cjs',
                 'desktop/mouse-page-theme.cjs', 'desktop/mouse-page-preload.cjs', 'desktop/mouse-input-language.cjs',
                 'desktop/mouse-documents.cjs', 'desktop/mouse-document-zip.cjs', 'desktop/mouse-document-images.cjs',
                 'desktop/mouse-document-fixtures.cjs', 'desktop/mouse-662-documents-smoke.cjs', 'desktop/mouse-flash-crypto.js',
                 'tools/mouse-port-ui-check.cjs', 'tools/mouse665-windows-renderer.cjs', 'tools/mouse665-windows-renderer-evidence.py',
                 'tools/mouse662-renderer-evidence.py', 'tools/mouse665-windows-renderer-shared.py', 'tools/mouse664-capture-evidence.py',
                 'tools/mouse660-avatar-pixels.py', 'tools/mouse665-windows-start-evidence.py', 'tools/mouse665-windows-room-capacity-evidence.py', 'tools/mouse665-windows-retained-631-acceptance.py', 'tools/mouse665-windows-capture-preservation-evidence.py',
                 'tools/mouse665-windows-owner-pixels.py', 'tools/mouse665-windows-common.py',
                 'tools/mouse665-windows-fullscreen-evidence.py', 'tools/mouse665-windows-owner-evidence.py', 'tools/mouse-631-acceptance.py'] + ['website/' + name for name in (
                     'site.css', 'site.js', 'i18n.js', 'language-picker.js', 'language-picker.css', 'favicon.svg', 'favicon-dark.svg', 'fonts/MouseGrid.ttf')]
ROOM_BASE_CASES = ['cached-page-preview-list-grid-and-room-wording', 'twelve-visible-panes-outside-preview-close-and-native-viewport-preservation',
              'ordinary-new-tab-and-outside-dismissal-preserve-table', 'light-dark-sidebar-screenshots-and-bounded-layout',
              'right-edge-counter-with-one-tab-and-window-resize', 'zero-ninety-nine-one-hundred-counter-boundaries',
              'outside-card-scroll-keeps-close-actions-light', 'outside-card-scroll-keeps-close-actions-dark',
              'explicit-placement-fills-empty-pane-without-replacing-occupants', 'explicit-placement-adds-one-pane-under-twelve-and-preserves-pins',
              'room-ownership-background-popup-and-stale-event-boundaries', 'serialized-production-room-bank-and-all-tab-ids-survive-shell-relaunch',
              'english-controls-preserve-user-tab-title-and-custom-room-name',
              'hundred-tab-header-placement-groups-favicon-compression-new-tab-reveal-and-real-drag', 'unsupported-platform-tab-strip-preserved']
ROOM_CAPACITY_CASES = ['ordinary-plus-zero-in-eight-outside-through-twelve-and-thirteenth-outside',
                       'ordinary-plus-reuses-empty-twelfth-pane',
                       'ordinary-plus-preserves-all-pins-and-splits-only-unpinned-sibling',
                       'five-real-plus-clicks-with-out-of-order-host-replies-retain-every-placement-and-latest-focus',
                       'pending-new-tab-cannot-cross-room-switch']
ROOM_CASES = [*ROOM_CAPACITY_CASES, *ROOM_BASE_CASES]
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
    need(value.get('schema') == 'mouse65-windows-renderer-run/v1' and value.get('passed') is True
         and value.get('fixtureOnly') is True and value.get('actualInstalledWindows') is False and 'error' not in value,
         'complete Windows renderer run required')
    expected = [{'name': name, 'script': script, 'args': ['--test', script] if name == 'room-raster' else [script],
                 'status': 0, 'signal': None, 'log': name + '.log'} for name, script in STEPS]
    need(value.get('steps') == expected, 'all required renderer scenarios must execute successfully without substitutions')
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


ROOM_SOURCES = ('browser.js', 'room-tabs.js', 'room-tabs.css', 'index.html', 'mouse-613-ui.js', 'mouse-613.css',
                'mac-workspace-polish.css', 'browser.css', 'chrome-glass.css', 'layout.js', 'mac-polish.css')


def room_rectangle(box):
    need(type(box) is dict and all(shared.number(box.get(key)) for key in ('x', 'y', 'width', 'height', 'right', 'bottom'))
         and box['width'] > 0 and box['height'] > 0 and box['right'] == box['x'] + box['width']
         and box['bottom'] == box['y'] + box['height'], 'complete measured room rectangle required')
    return box


def inside(box, owner, tolerance=.5):
    return box['x'] >= owner['x'] - tolerance and box['y'] >= owner['y'] - tolerance \
        and box['right'] <= owner['right'] + tolerance and box['bottom'] <= owner['bottom'] + tolerance


def verify_room_scroll(row):
    need(row.get('initialRows') == 16 and row.get('afterClose') == 15, 'outside-card native wheel/close count differs')
    value = row.get('geometry', {})
    need(all(type(value.get(key)) is int and value[key] > 0 for key in ('scrollHeight', 'clientHeight', 'scrollWidth', 'clientWidth'))
         and value['scrollHeight'] > value['clientHeight'] and value['scrollWidth'] <= value['clientWidth'] + 1
         and value.get('overflowY') == 'auto', 'outside cards must scroll vertically without clipping actions sideways')
    rows = value.get('rows')
    need(type(rows) is list and [item.get('id') for item in rows] == ['room-a-extra-' + str(i) for i in range(1, 17)],
         'all sixteen distinct outside cards required')
    for item in rows:
        card, actions, close = (room_rectangle(item.get(key)) for key in ('card', 'actions', 'close'))
        need(close['width'] >= 28 and close['height'] >= 28 and inside(actions, card) and inside(close, card),
             'actual card footer/close target is compressed or outside its card')


def verify_classic_header(value, total, selected):
    need(value.get('single') == 'true' and value.get('density') == 'icons'
         and all(type(value.get(key)) is int and value[key] > 0 for key in ('scrollWidth', 'clientWidth'))
         and value['scrollWidth'] > value['clientWidth'] and shared.number(value.get('scrollLeft')) and value['scrollLeft'] >= 0,
         'complete dense classic header with reachable overflow required')
    bounds = room_rectangle(value.get('bounds')); rows = value.get('tabs')
    need(type(rows) is list and len(rows) == total and len({item.get('id') for item in rows}) == total,
         'classic header omitted or duplicated a tab')
    expected = [('room-a-tab-' + str(i), 'placed') for i in range(1, 13)] + [('room-a-extra-' + str(i), 'outside') for i in range(1, 89)]
    if total == 101:
        need(type(selected) is str and selected.startswith('fixture-new-'), 'newly created header tab identity required')
        expected.insert(12, (selected, 'outside'))
    need([(item.get('id'), item.get('group')) for item in rows] == expected, 'placed tabs must precede every outside tab')
    need([item.get('id') for item in rows if item.get('active') is True] == [selected]
         and all(type(item.get('active')) is bool for item in rows), 'active tab differs')
    plus = value.get('newTab', {}); button = room_rectangle(plus.get('bounds'))
    need(type(plus.get('count')) is int and plus['count'] == 1 and plus.get('action') == 'new-tab'
         and type(plus.get('label')) is str and plus['label'] and plus.get('hit') is True
         and button['width'] >= 27.5 and inside(button, bounds)
         and plus.get('order') == [item['id'] for item in rows[:12]] + ['+'] + [item['id'] for item in rows[12:]],
         'the existing + must be the one reachable boundary between room and outside tabs')
    need(shared.number(plus.get('gap')) and 0 <= plus['gap'] <= 4, 'ordinary header gap required')
    for item in rows:
        box = room_rectangle(item.get('bounds'))
        need(box['width'] >= 27.5 and item.get('iconDisplay') not in (None, 'none'), 'favicon target disappeared or compressed below its real target width')
        if item['active']:
            need(box['x'] >= bounds['x'] - .5 and box['right'] <= bounds['right'] + .5, 'active/new tab is outside the visible strip')
            need(box['right'] <= button['x'] + .5 or box['x'] >= button['right'] - .5, 'the boundary + covers the active/new tab')
    need(abs(rows[12]['bounds']['x'] - rows[11]['bounds']['right'] - button['width'] - 2 * plus['gap']) < .6,
         'only + and the ordinary tab gaps may separate the groups')


def verify_room_header(row):
    ident = 'room-a-extra-88'; new_id = row.get('explicitlyClosedNewTab')
    verify_classic_header(row.get('hundred', {}), 100, ident)
    verify_classic_header(row.get('newest', {}), 101, new_id)
    widths = row.get('fractionalWidths')
    expected = [(total, width) for total in (100, 101) for width in (1000, 1015, 1016, 1017, 1024, 1440)]
    need(type(widths) is list and len(widths) == len(expected), 'all twelve fractional header width observations required')
    for value, (total, width) in zip(widths, expected):
        need(type(value) is dict and type(value.get('total')) is int and value['total'] == total
             and type(value.get('width')) is int and value['width'] == width
             and type(value.get('endPadding')) is int and value['endPadding'] == 1,
             'fractional header matrix or actual one-pixel end padding differs')
        strip, active = room_rectangle(value.get('strip')), room_rectangle(value.get('active'))
        need(active['width'] >= 27.5 and active['x'] >= strip['x'] - .01 and active['right'] <= strip['right'] + .01
             and all(type(value.get(key)) is int and value[key] > 0 for key in ('scrollWidth', 'clientWidth'))
             and value['scrollWidth'] > value['clientWidth'] and shared.number(value.get('scrollLeft')) and value['scrollLeft'] >= 0,
             'fractional active/new tab is outside its measured strip or has no reachable overflow')
    need(row.get('roomPaneLimit') == 12 and row.get('iconHit') == {'id': ident, 'close': False, 'title': True},
         'favicon center selection must not hit the close overlay')
    drag = row.get('drag', {}); source = drag.get('source', {})
    need(drag.get('id') == ident and drag.get('pane') == 'p1' and source.get('id') == ident
         and source.get('title') is True and source.get('control') is False
         and source.get('down') == {'trusted': True, 'button': 0, 'id': ident, 'title': True, 'control': False},
         'real trusted primary pointer must start on the checked existing header title')
    point = source.get('point', {}); close = room_rectangle(source.get('closeBounds'))
    need(set(point) == {'x', 'y'} and all(shared.number(v) for v in point.values())
         and close['width'] >= 14 and close['height'] >= 14
         and not (close['x'] <= point['x'] < close['right'] and close['y'] <= point['y'] < close['bottom']),
         'header drag target overlaps its actual corner-close control')


def verify_room_capacity(rows):
    need(type(rows) is list and [row.get('name') for row in rows] == ROOM_CAPACITY_CASES, 'complete renderer room capacity scenarios required')
    growth, empty, pins, rapid, stale = rows
    initial = growth.get('initial', {})
    capacity65.state(initial)
    need(initial['placed'] == [] and len(initial['outside']) == len(initial['main']) == 8 and initial['pins'] == {},
         'capacity renderer must start with zero placed/eight outside tabs')
    current = initial
    series = growth.get('growth', [])
    need(type(series) is list and len(series) == 13, 'all thirteen ordinary new-tab transitions required')
    for index, row in enumerate(series, 1):
        need(row.get('before') == current, 'consecutive capacity states are not the actual preceding result')
        expected = capacity65.transition(row['before'], row.get('after'), row.get('id'))
        need(row.get('placement') == expected and len(row['after']['placed']) == min(index, 12)
             and len(row['after']['outside']) == (8 if index <= 12 else 9), 'room growth/overflow differs from independent placement')
        current = row['after']
    row = empty.get('case', {})
    need(len(capacity65.state(row.get('before'))) == 12 and len(row['before']['placed']) == 11
         and set(row['before']['ids']) == set(current['ids']) - {series[11]['id']}, 'only the twelfth tab may be removed before reusing its empty pane')
    expected = capacity65.transition(row['before'], row.get('after'), row.get('id'))
    need(expected['placed'] is True and row.get('placement') == expected and row['after']['tree'] == row['before']['tree'], 'vacant twelfth pane must be reused without splitting')
    for label, placed in [('allPinned', False), ('sibling', True)]:
        row = pins.get(label, {})
        expected = capacity65.transition(row.get('before'), row.get('after'), row.get('id'))
        need(expected['placed'] is placed and row.get('placement') == expected, 'all pinned/free sibling behavior differs')
    a, b = pins['allPinned'], pins['sibling']
    need(set(a['before']['pins']) == set(capacity65.leaves(a['before']['tree'])) and len(a['before']['pins']) == 2
         and b['before']['pins'] == {key: value for key, value in a['after']['pins'].items() if key != 'p2'}
         and b['before']['tree'] == a['after']['tree'] and b['before']['slots'] == a['after']['slots']
         and b['before']['ids'] == a['after']['ids'], 'pin changes altered another tab or pane')
    before, after = rapid.get('before'), rapid.get('after')
    capacity65.state(before); capacity65.state(after)
    order = rapid.get('creationOrder', [])
    need(type(order) is list and len(order) == len(set(order)) == 5 and all(type(id_) is str and id_ for id_ in order)
         and rapid.get('resolutionOrder') == [4, 1, 0, 3, 2] and rapid.get('replyOrder') == [order[i] for i in [4, 1, 0, 3, 2]],
         'actual creation and out-of-order reply ledgers required')
    need(before['placed'] == [] and len(before['outside']) == 8 and after['desktopId'] == before['desktopId'] and after['epoch'] == before['epoch']
         and set(after['ids']) == set(before['ids']) | set(order) and set(after['main']) == set(before['main']) | set(order)
         and after['pins'] == before['pins'] and after['outside'] == before['outside'] and set(after['placed']) == set(order)
         and after['classic'] == after['slots'][after['active']] == order[4] and after['home'] is True,
         'rapid opens lost a placement, old outside tab or newest focus')
    other = stale.get('otherRoom')
    capacity65.state(other)
    need(stale.get('after') == other and type(stale.get('pendingId')) is str and stale['pendingId'] not in other['ids']
         and type(stale.get('owner')) is str and stale['owner'] and stale['owner'] != other['desktopId'], 'late creation crossed the room switch')
    return {'passed': True, 'growthActions': 13, 'rapidActions': 5, 'roomPaneLimit': 12}


def verify_room_drawer(value, tree, binding):
    tree = Path(tree)
    family(value, binding)
    names = ('browser.js', 'room-tabs.js', 'room-tabs.css', 'index.html', 'mouse-613-ui.js', 'mouse-613.css',
             'mac-workspace-polish.css', 'browser.css', 'chrome-glass.css', 'layout.js', 'mac-polish.css')
    hashes = {name: digest(tree / 'desktop/mouse' / name) for name in names}
    need(type(value.get('schema')) is int and value['schema'] == 1 and value.get('pass') is True and value.get('sandbox') is True
              and value.get('pageErrors') == [] and value.get('source') == binding and value.get('sourceHashes') == hashes
              and value.get('producerSha256') == digest(tree / 'tools/mouse-room-tabs-ui-check.cjs'),
              'room drawer renderer source, producer or sandbox binding differs')
    reports = value.get('reports', [])
    cases = [row for row in reports if row.get('name') == 'light-dark-sidebar-screenshots-and-bounded-layout']
    need(len(cases) == 1, 'the existing drawer appearance scenario must occur exactly once')
    transitions = [row for row in reports if row.get('name') == 'ordinary-new-tab-and-outside-dismissal-preserve-table']
    need(len(transitions) == 1 and reports.index(transitions[0]) < reports.index(cases[0]),
              'the preceding ordinary plus and outside-dismissal ledger is required')
    membership = transitions[0].get('drawerMembership', {})
    expected_ids = ['fixture-new-1', 'room-a-extra-1', 'room-a-extra-3']
    placed = sorted('room-a-tab-' + str(index) for index in range(1, 13))
    need(membership.get('source') == 'existing RoomHost and production DesktopBank after the ordinary plus',
              'actual existing room host/model membership witness required')
    before, opened, dismissed, host = (membership.get(key, {}) for key in ('before', 'opened', 'afterDismiss', 'host'))
    for row, outside in ((before, expected_ids[1:]), (opened, expected_ids), (dismissed, expected_ids)):
        need(row.get('desktopId') == 'desk-3' and row.get('placed') == placed and row.get('outside') == outside
                  and row.get('main') == sorted(placed + outside) and row.get('ids') == sorted(placed + outside + ['room-a-side'])
                  and type(row.get('count')) is int and row['count'] == len(outside)
                  and type(row.get('slots')) is dict and len(row['slots']) == 12 and sorted(row['slots'].values()) == placed,
                  'exact twelve placed and three expected outside identities must survive the existing transition')
    need(type(before.get('epoch')) is str and before['epoch']
              and all(opened.get(key) == dismissed.get(key) == before.get(key) for key in ('epoch', 'tree', 'slots', 'pins', 'active'))
              and before.get('classic') == dismissed.get('classic') == '' and opened.get('classic') == 'fixture-new-1'
              and host.get('desktopId') == 'desk-3' and host.get('main') == opened['main'] and host.get('slots') == before['slots'],
              'renderer transition and independently observed RoomHost/DesktopBank disagree')
    surfaces = cases[0].get('drawerSurfaces')
    need(type(surfaces) is list and len(surfaces) == 4, 'all four existing drawer appearance states required')
    states = (('light', 'light'), ('light', 'glass'), ('dark', 'dark'), ('dark', 'glass'))
    counts = []
    for row, state in zip(surfaces, states):
        color = re.fullmatch(r'rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)', row.get('backgroundColor', '')) if type(row.get('backgroundColor')) is str else None
        need((row.get('theme'), row.get('themeChoice')) == state and row.get('open') is True
                  and color is not None and all(int(channel) <= 255 for channel in color.groups())
                  and row.get('backgroundImage') == 'none' and row.get('backdropFilter') == 'none' and row.get('borderRadius') == '17px'
                  and type(row.get('webkitBackdropFilterSupported')) is bool
                  and row.get('webkitBackdropFilter') == ('none' if row['webkitBackdropFilterSupported'] else ''),
                  'actual opaque drawer paint or existing theme state differs')
        need(row.get('ordinaryDialogBackdrop') == 'blur(22px) saturate(1.15)'
                  and row.get('ordinaryButtonBackdrop') == 'blur(14px) saturate(1.15)'
                  and row.get('ordinaryButtonWebkitBackdrop') == ('blur(14px) saturate(1.15)' if row['webkitBackdropFilterSupported'] else ''),
                  'ordinary controls outside the room drawer must retain their material')
        need(row.get('rowIds') == expected_ids, 'all three exact outside cards from the preceding transition are required')
        items = fullscreen65.drawer_controls(row.get('controls'), expected_ids)
        need(row['controls']['webkitBackdropFilterSupported'] is row['webkitBackdropFilterSupported']
                  and row['rowIds'] == surfaces[0]['rowIds'], 'drawer controls or CSS feature support changed between themes')
        counts.append(len(items))
    return {'passed': True, 'actualNative': False, 'source': binding, 'states': [list(state) for state in states],
            'controlCounts': counts}

def verify_rooms(directory, tree, binding):
    value = read(regular(directory, 'summary.json')); family(value, binding)
    need(value.get('pass') is True and value.get('pageErrors') == [], 'room UI errors or failure')
    rows = value.get('reports', [])
    need([row.get('name') for row in rows] == ROOM_CASES, 'all current room/100-tab/sidebar scenarios required')
    capacity = verify_room_capacity(rows[:5])
    rows = rows[5:]
    need(value.get('sourceHashes') == {name: digest(Path(tree) / 'desktop/mouse' / name) for name in ROOM_SOURCES}, 'room runtime hashes differ')
    views = rows[0].get('views', [])
    need(rows[0].get('fixturePreview') is True and [view.get('mode') for view in views] == ['list', 'grid'], 'both room preview presentations required')
    for view in views:
        need(len(view.get('dimensions', [])) == 2 and all(shared.number(row.get('width')) and row['width'] > 100 and row.get('overflow') is False for row in view['dimensions']), 'room preview is clipped or incomplete')
    need(rows[1] == {'name': ROOM_BASE_CASES[1], 'initial': 3, 'afterClose': 2, 'visibleHeaderTabs': 14, 'roomPaneLimit': 12}, 'complete classic header and twelve room panes differ')
    drawer_appearance = verify_room_drawer(value, tree, binding)
    need(rows[4].get('widths') == [1440, 900, 1440] and len(rows[4].get('rightGaps', [])) == 3
         and all(shared.number(gap) and 125.5 <= gap <= 134 for gap in rows[4]['rightGaps']), 'Windows room counter escaped the reserved window controls')
    need(rows[5] == {'name': ROOM_BASE_CASES[5], 'counts': [0, 99, 100], 'lastLabel': '99+', 'lastRows': 100}, 'room counter boundaries differ')
    for row in rows[6:8]:
        verify_room_scroll(row)
    restart = rows[11]
    need(type(restart.get('tabs')) is int and restart['tabs'] > 2 and type(restart.get('roomOrder')) is int and 0 < restart['roomOrder'] <= restart['tabs'], 'durable room restart evidence missing')
    verify_room_header(rows[13])
    for theme in ('light', 'dark'):
        for suffix in ('', '-list', '-grid'):
            image = decode(directory, 'room-tabs-' + theme + suffix + '.png')
            need((image['width'], image['height']) == (1440, 960), 'room screenshot viewport differs')
        for edge in ('top', 'bottom'):
            image = decode(directory, 'room-tabs-scroll-' + theme + '-' + edge + '.png')
            need((image['width'], image['height']) == (1440, 960), 'outside scroll screenshot viewport differs')
    image = decode(directory, 'room-tabs-hundred-classic.png')
    need((image['width'], image['height']) == (1440, 960), 'hundred-tab screenshot viewport differs')
    image = decode(directory, 'room-capacity-thirteen.png')
    need((image['width'], image['height']) == (1440, 960), 'room capacity screenshot viewport differs')
    return {'passed': True, 'scenarioCount': len(ROOM_CASES), 'capacity': capacity, 'classicHeaderTabs': 100, 'roomPaneLimit': 12,
            'trustedHeaderDrag': True, 'outsideScrollThemes': ['light', 'dark'], 'drawer': drawer_appearance}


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
    need(value.get('version') == '6.0.65' and type(value.get('passed')) is int and value['passed'] == len(value.get('reports', [])) == 11
         and value.get('errors') == [], 'complete Windows65 Settings renderer receipts required')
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
    result['startPage65'] = start65.verify_start_page(directory/'start-page', tree, binding)
    result['capturePreservation65'] = preservation65.verify_renderer(directory/'capture-preservation65', tree, binding)
    result.update(schema='mouse65-windows-renderer-acceptance/v1', manifest=manifest,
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
    print('MOUSE_665_WINDOWS_RENDERER_EVIDENCE_PASS')


if __name__ == '__main__':
    main()
