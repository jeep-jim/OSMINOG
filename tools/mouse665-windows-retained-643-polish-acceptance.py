#!/usr/bin/env python3
"""Independent Mac/Windows653 native input, page ownership, theme and display reader."""
import argparse
import base64
import hashlib
import importlib.util
import json
import math
from pathlib import Path, PurePosixPath, PureWindowsPath
import re
from urllib.parse import urlsplit, parse_qs

_spec = importlib.util.spec_from_file_location('mouse643_native_pixels', Path(__file__).with_name('mouse665-windows-retained-631-acceptance.py'))
P = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(P)
VERSION = '6.0.65'

_capacity_spec = importlib.util.spec_from_file_location('mouse643_windows_room_capacity', Path(__file__).with_name('mouse665-windows-room-capacity-evidence.py'))
ROOM_CAPACITY = importlib.util.module_from_spec(_capacity_spec)
_capacity_spec.loader.exec_module(ROOM_CAPACITY)


def version_for(platform):
    # Offline readers follow the evidence platform, not the host running Python.
    return '6.0.65' if platform == 'darwin' else VERSION
TOKENS = ('native643-mac-chrome-and-tab-shapes', 'native643-search-suggestions-and-address-tools',
          'native643-real-page-theme-and-restart')
PLATFORMS = {'darwin': 'arm64', 'win32': 'x64'}
CAPTURES = tuple('mouse-643-' + value + '.png' for value in (
    'chrome-rounded-light', 'chrome-rounded-dark', 'chrome-square-light', 'traffic-light',
    'chrome-square-dark', 'traffic-dark', 'address-pages', 'search-light', 'search-dark', 'restored'))
IDENTITY = ('id', 'index', 'desk', 'webContentsId', 'url', 'navigationEpoch', 'identity', 'timeOrigin',
            'field', 'scrollX', 'scrollY', 'cookie')


def need(value, message):
    if not value:
        raise ValueError('Mouse653 polish: ' + message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def same_page(before, after):
    need(isinstance(before, dict) and isinstance(after, dict), 'missing real page identities')
    need(all(key in before and after.get(key) == before[key] for key in IDENTITY), 'live page/document/profile state changed')
    need(type(before.get('webContentsId')) is int and before['webContentsId'] > 0
         and isinstance(before.get('identity'), str) and before['identity']
         and P.finite(after.get('ticks')) and after['ticks'] >= before.get('ticks', 0), 'actual live document ownership/timer is missing')


def windows_canonical_restart(write, restart, background):
    # This dedicated runner validates an empty profile before WRITE. CUSTOM
    # header exercises are temporary; the original baseline must survive both
    # cleanup and a new installed process, independently of renderer caching.
    appearance = {'paneMode': 'rounded', 'whiteTone': 55}
    expected = {'renderer': {'platform': 'win32', 'version': VERSION}, 'theme': 'light',
                'privateMode': False, 'appearance': appearance, 'nativeAppearance': appearance}
    saved = write.get('canonicalAppearance')
    need(isinstance(saved, dict) and set(saved) == {'before', 'after'},
         'original canonical appearance observations are missing')
    for observed in (saved['before'], saved['after'], restart.get('canonicalAppearance')):
        need(isinstance(observed, dict) and observed == expected
             and observed.get('privateMode') is False
             and type(observed['appearance'].get('whiteTone')) is int
             and type(observed['nativeAppearance'].get('whiteTone')) is int,
             'canonical appearance changed between owned profile, cleanup and restart')
    need(restart.get('appearance') == appearance and type(restart['appearance'].get('whiteTone')) is int,
         'actual restarted renderer appearance differs from the saved baseline')
    need(isinstance(background, dict) and background.get('renderer') == expected['renderer']
         and background.get('canonicalAppearance') == appearance
         and type(background['canonicalAppearance'].get('whiteTone')) is int
         and background.get('source') == 'computed opaque toolbar button'
         and background.get('selector') == '.toolbar #new-tab' and background.get('theme') == 'light',
         'restart capture is not bound to its canonical ordinary toolbar')


def native_input(value, pid, platform='darwin'):
    need(platform in PLATFORMS, 'unsupported native input platform')
    need(isinstance(value, dict) and value.get('pid') == pid and value.get('source') == ('User32' if platform == 'win32' else 'CGEvent')
         and isinstance(value.get('selector'), str) and value['selector'] and P.finite(value.get('at'))
         and all(P.finite(value.get('point', {}).get(axis)) for axis in ('x', 'y')), 'missing actual platform native input delivery')
    events = value.get('events', [])
    need(isinstance(events, list) and 0 < len(events) <= 300
         and any(e.get('type') == 'click' and e.get('trusted') is True and e.get('matches') is True for e in events),
         'trusted native click did not reach its original control')


def native_drag(value, pid, platform='darwin'):
    need(platform in PLATFORMS, 'unsupported native drag platform')
    need(value.get('pid') == pid and value.get('source') == ('User32' if platform == 'win32' else 'CGEvent') and value.get('completed') is True,
         'native drag did not complete')
    for point in ('from', 'to'):
        need(all(P.finite(value.get(point, {}).get(axis)) for axis in ('x', 'y')), 'native drag coordinates missing')
    need(value['from'] != value['to'], 'native drag did not move')
    events = value.get('events', [])
    for kind in ('pointerdown', 'pointermove', 'pointerup'):
        need(any(e.get('type') == kind and e.get('trusted') is True and (kind != 'pointerdown' or e.get('matches') is True)
                 for e in events), 'native drag lacks trusted ' + kind)
    before, after = value.get('before', []), value.get('after', [])
    need(len(before) == len(after) == 2, 'drag must preserve two actual native pages')
    for a, b in zip(before, after): same_page(a, b)


def rgb(value):
    if isinstance(value, str) and re.fullmatch(r'#[0-9A-Fa-f]{6}', value):
        return tuple(int(value[n:n+2], 16) for n in (1, 3, 5))
    match = re.fullmatch(r'rgb\((\d+),\s*(\d+),\s*(\d+)\)', value or '')
    need(match is not None, 'expected an opaque computed color')
    return tuple(map(int, match.groups()))


def computed_rgba(value):
    # Concrete computed sRGB colors only. Custom properties can contain
    # unresolved expressions; those are not evidence of a measured color.
    need(isinstance(value, str) and len(value) <= 256, 'missing concrete computed color')
    if re.fullmatch(r'#[0-9A-Fa-f]{6}', value):
        return (*[int(value[n:n+2], 16) / 255 for n in (1, 3, 5)], 1.0)
    number = r'(\d+(?:\.\d+)?|\.\d+)'
    match = re.fullmatch(r'rgb\(' + number + r',\s*' + number + r',\s*' + number + r'\)', value)
    if match:
        channels, alpha = tuple(float(v) / 255 for v in match.groups()), 1.0
    else:
        match = re.fullmatch(r'rgba\(' + number + r',\s*' + number + r',\s*' + number + r',\s*' + number + r'\)', value)
        if match:
            channels, alpha = tuple(float(v) / 255 for v in match.groups()[:3]), float(match[4])
        else:
            match = re.fullmatch(r'color\(srgb ' + number + r' ' + number + r' ' + number + r'(?: / ' + number + r')?\)', value)
            need(match is not None, 'unsupported concrete computed sRGB color')
            channels, alpha = tuple(float(v) for v in match.groups()[:3]), float(match[4]) if match[4] is not None else 1.0
    need(all(math.isfinite(channel) and 0 <= channel <= 1 for channel in (*channels, alpha)),
         'computed color channel is not finite or outside sRGB')
    return (*channels, alpha)


def same_rgba(actual, expected):
    # Chromium color-mix serializes normalized channels to six decimals.
    # This is the existing 0.5e-6 serialization bound, not a native pixel limit.
    return all(abs(a - b) <= .000000500001 for a, b in zip(actual, expected))


def windows_active_tab_paint(value, active):
    #65 shares the actual neighbouring card's local toolbar paint and fades
    # only below its midpoint. The old64 root80/20/eight-pixel recipe is invalid.
    need(value.get('renderer') == {'platform': 'win32', 'version': '6.0.65'},
         'current active tab has no matching actual renderer identity')
    context = value.get('paintContext')
    need(isinstance(context, dict) and set(context) == {'theme', 'viewMode', 'glassTop', 'surfaceTop'}
         and context['theme'] == value.get('theme') and context['viewMode'] == 'grid'
         and context['glassTop'] in (None, 'false') and context['surfaceTop'] == 'custom',
         'current active tab has no matching actual custom non-glass grid context')
    need(active.get('background') == 'rgba(0, 0, 0, 0)' and active.get('opacity') == '1'
         and active.get('titleWeight') == '600', 'current active tab base, opacity or title weight differs')
    palette = value.get('toolbarPalette')
    need(isinstance(palette, dict) and set(palette) == {'panel', 'text'}, 'actual toolbar-local palette is missing')
    panel, ink = computed_rgba(palette['panel']), computed_rgba(palette['text'])
    need(panel[3] > 0 and ink[3] == 1 and same_rgba(computed_rgba(value.get('toolbar', {}).get('color')), ink)
         and same_rgba(computed_rgba(active.get('color')), ink), 'current active tab no longer uses the actual toolbar-local ink')
    neighbours = [tab for tab in value.get('tabs', []) if tab is not active]
    need(neighbours and all(tab.get('active') is False and tab.get('id') != active.get('id')
                           and tab.get('image') == 'none' and tab.get('opacity') == '1' for tab in neighbours),
         'current active tab has no distinct opaque-element inactive neighbour')
    # The actual toolbar uses Appearance's legacy rgba(..., 0.96). Blink152
    # parses its alpha as an 8-bit value before color-mix: 245/255 * .5,
    # not the rounded legacy CSSOM spelling .96 * .5. Modern color(srgb)
    # inputs retain their float alpha. No comparison tolerance is widened.
    alpha = panel[3]
    if value.get('mode') == 'square' and palette['panel'].startswith(('rgb(', 'rgba(')):
        alpha = math.floor(alpha * 255 + .5) / 255
    expected = (*panel[:3], alpha * (.5 if value.get('mode') == 'square' else 1))
    for neighbour in neighbours:
        need(same_rgba(computed_rgba(neighbour.get('background')), expected)
             and same_rgba(computed_rgba(neighbour.get('color')), ink),
             'inactive neighbour differs from the actual toolbar-local surface or ink')
    # Blink152 omits 180deg. It omits the default sRGB interpolation only
    # when both stops are legacy colors. A modern color(srgb ...) stop without
    # an explicit interpolation space defaults to OKLab and must fail here.
    match = re.fullmatch(
        r'linear-gradient\(((?:180deg )?in srgb, )?(.+) 50%, rgba\(0, 0, 0, 0\) calc\(100% - 1px\)\)',
        active.get('image') or '')
    need(match is not None and (match[1] is not None or re.fullmatch(r'rgba?\([^()]*\)', match[2]) is not None),
         'current active tab does not have its exact two-stop downward sRGB fade')
    observed = computed_rgba(match[2])
    need(same_rgba(observed, expected) and all(same_rgba(observed, computed_rgba(tab['background'])) for tab in neighbours),
         'current active tab surface differs from its actual inactive neighbour')


def chrome(value, theme, mode, platform='darwin', *, version=None):
    need(platform in PLATFORMS, 'unsupported chrome platform')
    need(value.get('platform') == platform and value.get('theme') == theme and value.get('mode') == mode
         and value.get('appearance', {}).get('paneMode') == mode and value.get('flowCount') == 0,
         'platform theme/shape or retired SVG flow differs')
    custom = value.get('appearance', {}).get('surfaces', {}).get(theme, {}).get('top', {})
    need(custom == {'mode': 'solid', 'color': '#EACB92' if theme == 'light' else '#1D4B5C',
                    'endColor': '#EACB92' if theme == 'light' else '#1D4B5C', 'opacity': 100, 'angle': 0},
         'custom top surface fixture was not applied')
    tabs = value.get('tabs', [])
    need(len(tabs) >= 2 and len({t.get('id') for t in tabs}) == len(tabs), 'actual top tabs missing')
    active = [t for t in tabs if t.get('active') is True]
    need(len(active) == 1, 'exactly one actual active top tab is required')
    if platform == 'win32' and version == '6.0.65':
        windows_active_tab_paint(value, active[0])
    else:
        need(rgb(active[0].get('background')) == rgb(value.get('rootPanel')),
             'active tab does not use the root page paint')
    for tab in tabs:
        need(isinstance(tab.get('text'), str) and tab['text'] and tab.get('title') == tab['text']
             and tab.get('tooltip') == tab['text'], 'full actual tab title/hover text is missing')
        if mode == 'square':
            for element in [tab, *tab.get('buttons', [])]:
                need(len(element.get('radii', [])) == 4 and all(re.fullmatch(r'0(?:px|%)?', str(v)) for v in element['radii']),
                     'square top tab or a child button still has rounded corners')
    traffic = value.get('traffic', [])
    windows = platform == 'win32'
    need([t.get('action') for t in traffic] == (['minimize', 'zoom', 'quit'] if windows else ['quit', 'minimize', 'zoom']),
         'actual three OS window controls missing or out of order')
    for control in traffic:
        box = P.rectangle(control.get('bounds'), 'traffic control')
        if windows:
            need(box['width'] == 40 and box['height'] == 32 and len(control.get('radii', [])) == 4
                 and all(re.fullmatch(r'0(?:px|%)?', str(v)) for v in control['radii']),
                 'custom top color changed the rectangular Windows controls')
        else:
            need(box['width'] == box['height'] == 13 and len(control.get('radii', [])) == 4
                 and all(v in ('50%', '6.5px') for v in control['radii']), 'custom top color changed the Mac traffic control shape')
    if mode == 'square':
        dividers = value.get('dividers', [])
        need(dividers, 'square native split divider missing')
        for divider in dividers:
            box, guide = P.rectangle(divider.get('bounds'), 'square divider'), divider.get('guide', {})
            key = 'width' if divider.get('axis') == 'x' else 'height'
            offset = 'left' if key == 'width' else 'top'
            need(box[key] == 1 and guide.get(key) == '1px' and guide.get(offset) == '0px'
                 and guide.get('transform') == 'none', 'square separator or hover guide exceeds its one-pixel seam')


def media(value, theme, *, initial=False):
    dark = theme == 'dark'
    need(value.get('dark') is dark and value.get('light') is (not dark)
         and value.get('background') == ('rgb(27, 41, 55)' if dark else 'rgb(241, 244, 249)')
         and isinstance(value.get('identity'), str) and value['identity'] and P.finite(value.get('timeOrigin')),
         'real page matchMedia and its CSS do not match the chosen theme')
    if initial: need(value.get('initial') is dark, 'new page received the wrong native theme at its first script')


def traffic_hover(value, theme, platform, content_bounds, *, version=None):
    state, delivery, point = value.get('state', {}), value.get('delivery', {}), value.get('point', {})
    chrome(state, theme, 'square', platform, version=version)
    need(delivery.get('warpResult') == 0 and delivery.get('postAccess') is True
         and all(P.finite(point.get(k)) and P.finite(value.get('actual', {}).get(k))
                 and abs(value['actual'][k] - point[k]) <= 1 for k in ('x', 'y')),
         'actual native pointer never reached window controls')
    need(any(e.get('type') == 'pointermove' and e.get('trusted') is True and e.get('matches') is True
             for e in value.get('events', [])), 'native window-control hover did not reach its original target')
    action = 'quit' if platform == 'win32' else 'minimize'
    need(value.get('action') == action, 'wrong OS window-control hover target')
    controls = state['traffic']
    target = next(c for c in controls if c['action'] == action)
    bounds, window = P.rectangle(target.get('bounds'), 'hover target'), P.rectangle(content_bounds, 'hover window')
    need(window['x'] + bounds['x'] <= point['x'] < window['x'] + bounds['x'] + bounds['width']
         and window['y'] + bounds['y'] <= point['y'] < window['y'] + bounds['y'] + bounds['height'],
         'native pointer is outside the measured OS window control')
    if platform == 'win32':
        for control in controls:
            if control['action'] == 'quit':
                need(rgb(control.get('background')) == (196, 43, 28) and rgb(control.get('color')) == (255, 255, 255),
                     'custom theme obscures Windows close feedback')
            else:
                need(control.get('background') == 'rgba(0, 0, 0, 0)'
                     and rgb(control.get('color')) == rgb(state.get('toolbar', {}).get('color')),
                     'custom theme paints an inactive Windows window control')
    else:
        for control, expected in zip(controls, ((255, 98, 90), (255, 192, 66), (48, 206, 85))):
            need(rgb(control.get('background')) == expected and rgb(control.get('color')) == (48, 40, 41),
                 'custom theme obscures native traffic feedback')


def search_grid(value, pid, platform, version):
    if platform == 'win32' and version == '6.0.65':
        proof = value.get('homePlacement')
        need(isinstance(proof, dict) and proof.get('owner') == {'platform': platform, 'version': version},
             'current native search requires its actual new-tab room placement')
        before, after = proof.get('before'), proof.get('after')
        need(isinstance(before, dict) and isinstance(after, dict), 'new-tab room snapshots are missing')
        result = ROOM_CAPACITY.transition(before, after, value.get('tabId'))
        original = value.get('otherBefore', [])
        need(isinstance(original, list) and len(original) == 2 and all(isinstance(row, dict) for row in original)
             and set(ROOM_CAPACITY.leaves(before['tree'])) == {'p1', 'p2'}
             and set(before['slots']) == {'p1', 'p2'}
             and len(set(before['slots'].values())) == 2
             and set(before['slots'].values()) == {row.get('id') for row in original}
             and all(row.get('desk') == before['desktopId'] for row in original),
             'new-tab placement must preserve both original live pane owners in their room')
        need(result == {'placed': True, 'pane': 'p3'} and set(after['slots']) == {'p1', 'p2', 'p3'}
             and isinstance(proof.get('result'), dict) and set(proof['result']) == {'placed', 'pane'}
             and proof['result'].get('placed') is True and proof['result'].get('pane') == 'p3',
             'new-tab placement did not add exactly its expected third pane')
        grid = lambda state: {key: state[key] for key in ('tree', 'slots', 'active')}
        submitted = proof.get('beforeSubmit', {})
        need(proof.get('beforeGrid') == grid(before)
             and isinstance(submitted, dict) and submitted.get('pane') == 'p0'
             and submitted.get('id') == value['tabId'] and submitted.get('classicTabId') == value['tabId']
             and submitted.get('grid') == grid(after)
             and value.get('savedGrid') == grid(after) and value.get('afterGrid') == grid(after),
             'search must preserve its independently observed post-new-tab grid')
        native_input(proof.get('input'), pid, platform)
        need(proof['input'].get('selector') == '#new-tab', 'new-tab placement has no actual native creation click')
        return
    grid = value.get('savedGrid', {})
    need(set(grid) == {'tree', 'slots', 'active'} and grid == value.get('afterGrid')
         and isinstance(grid['slots'], dict) and len(grid['slots']) == 2 and grid['active'] in grid['slots'],
         'native new-tab search changed the saved grid')


def search(value, theme, pid, platform='darwin', *, version=None):
    need(value.get('theme') == theme and value.get('query') == 'mouse browser'
         and value.get('suggestion') == 'mouse browser tips' and value.get('externalProviderVerified') is False,
         'owned suggestion fixture must not claim external-provider verification')
    provider = value.get('provider', {})
    need(provider.get('inside') is True and provider.get('first') is True and provider.get('icon') is True
         and provider.get('engine') == 'google' and 'google' in provider.get('label', '').lower(),
         'current provider icon is not the first real search-field control')
    button, query = P.rectangle(provider.get('button'), 'provider'), P.rectangle(provider.get('query'), 'query')
    need(button['x'] + button['width'] <= query['x'] + 1, 'provider icon overlaps query text')
    need(value.get('options') == ['mouse browser tips', 'mouse browser tabs']
         and any(e.get('trusted') is True and e.get('value') == 'mouse browser' for e in value.get('typed', [])),
         'actual typed query or parsed provider suggestions differ')
    requests = value.get('transport', [])
    need(len(requests) == 1 and requests[0].get('query') == 'mouse browser', 'unexpected suggestion requests')
    suggestion_url = urlsplit(requests[0].get('url', ''))
    need(suggestion_url.scheme == 'https' and suggestion_url.hostname in ('suggestqueries.google.com', 'www.google.com')
         and parse_qs(suggestion_url.query).get('q') == ['mouse browser'], 'real service did not construct the selected provider request')
    requested = urlsplit(value.get('requestedURL', ''))
    need(requested.scheme == 'https' and requested.hostname == 'www.google.com' and requested.path == '/search'
         and parse_qs(requested.query) == {'q': ['mouse browser tips']}, 'submitted row did not produce its exact ordinary search URL')
    loads = value.get('loads', [])
    need(len(loads) == 1 and loads[0].get('requestedURL') == value['requestedURL']
         and loads[0].get('actualURL') == value.get('actualURL'), 'native suggestion did not produce exactly one actual page load')
    home, after = value.get('home', {}), value.get('after', {})
    if platform == 'win32' and version == '6.0.65':
        need(theme in ('light', 'dark') and value.get('homeMark') == {
            'src': 'mouse-head.svg', 'filter': 'invert(1)' if theme == 'dark' else 'none',
            'renderer': {'platform': platform, 'version': version}, 'theme': theme},
            'ordinary Windows65 home mark differs from its actual renderer and selected theme')
    else:
        need(value.get('homeMark') == {'src': 'mouse-head.svg', 'filter': 'none'},
             'ordinary new tab does not preserve the black Mouse favicon in both themes')
    search_grid(value, pid, platform, version)
    need(home == {'id': value.get('tabId'), 'internal': True, 'hadNativePage': False}
         and after.get('id') == home['id'] and after.get('sameHomeTab') is True and after.get('newNativePage') is True
         and type(after.get('webContentsId')) is int and after['webContentsId'] > 0 and after.get('url') == value.get('actualURL'),
         'local new tab did not keep its ID while creating its first real guest')
    before, current = value.get('otherBefore', []), value.get('otherAfter', [])
    need(len(before) == len(current) == 2, 'other live pages are unbound')
    for a, b in zip(before, current): same_page(a, b)
    native_input(value.get('input'), pid, platform); native_input(value.get('submit'), pid, platform)


def image(read, name, claimed_digest, dimensions):
    need(isinstance(name, str) and re.fullmatch(r'mouse-643-[a-z0-9-]+\.png', name), 'unsafe native screenshot name')
    raw = read(name)
    need(sha(raw) == claimed_digest, 'actual PNG hash differs')
    result = P.decode_png(raw, name)
    need(dimensions == {key: result[key] for key in ('width', 'height')}, 'actual PNG dimensions differ')
    return result


# This private imported reader retains all original native-page and pixel gates;
# only this new suite's explicit PNG filename boundary differs from631.
P.read_png = image


def window_reference(capture, pid, read=None):
    """Bind a Windows653 client reference to its actual window and capture API.

    The retained PNG/display comparisons below still decode and compare every
    required shell pixel. This adds the native owner and geometry provenance;
    it does not treat a window-DC success flag as pixel acceptance.
    """
    client_source = 'User32.GetDC(hwnd)/GDI.BitBlt(SRCCOPY)'
    print_source = 'User32.PrintWindow(hwnd,PW_RENDERFULLCONTENT)/client crop'
    shell = capture.get('shell', {})
    readback = shell.get('readback', {})
    value = readback.get('window', {})
    source = value.get('source')
    hwnd = value.get('hwnd')
    need(type(pid) is int and pid > 0 and capture.get('pid') == pid
         and readback.get('source') == source and source in (client_source, print_source)
         and value.get('schema') == 1 and value.get('pid') == pid
         and isinstance(hwnd, str) and re.fullmatch(r'[1-9][0-9]{0,19}', hwnd)
         and int(hwnd) < 2**64, 'Windows shell reference is not the owned native window')
    expected_format = ('opaque RGB from BGRX8 client DC' if source == client_source
                       else 'opaque RGB from BGRX8 PrintWindow client crop')
    need(value.get('format') == expected_format
         and value.get('dpiAwareness') == 'PER_MONITOR_AWARE_V2'
         and type(value.get('ownershipChecks')) is int and value['ownershipChecks'] == 2
         and P.finite(value.get('elapsedMs')) and 0 <= value['elapsedMs'] < 3500,
         'Windows client capture format, physical coordinates or bounded ownership checks differ')
    bounds = P.rectangle(capture.get('contentBounds'), 'Windows shell content')
    physical = value.get('expectedPhysicalBounds')
    need(value.get('contentBounds') == bounds and isinstance(physical, dict)
         and set(physical) == {'x', 'y', 'width', 'height'}
         and all(type(v) is int for v in physical.values())
         and physical['width'] > 0 and physical['height'] > 0
         and physical['width'] * physical['height'] <= 16777216,
         'Windows client capture no longer belongs to the measured content bounds')
    need(shell.get('pixelSize') == {key: physical[key] for key in ('width', 'height')},
         'Windows client reference was resized from its actual physical bitmap')
    expected = {'hwnd': hwnd, 'pid': pid, 'foreground': hwnd, 'visible': True,
                'minimized': False, 'clientBounds': physical}
    need(value.get('before') == value.get('after') == expected,
         'Windows native owner, foreground or client geometry changed during capture')
    sx, sy = physical['width'] / bounds['width'], physical['height'] / bounds['height']
    need(all(P.finite(value.get(key)) and abs(value[key] - wanted) < 1e-8
             for key, wanted in (('scaleX', sx), ('scaleY', sy))),
         'Windows client reference scale differs from its original physical pixels')
    regions, background = shell.get('regions'), shell.get('background', {})
    need(isinstance(regions, list) and len(regions) == 1 and isinstance(background, dict),
         'Windows native reference is missing its compared feature or opaque theme')
    expected_regions = []
    for region in [*regions, {'label': 'current opaque theme', 'bounds': background.get('bounds')}]:
        need(isinstance(region, dict) and isinstance(region.get('label'), str) and region['label'],
             'Windows native ownership region has no actual feature label')
        box = P.rectangle(region.get('bounds'), 'Windows client ownership')
        need(box['x'] >= 0 and box['y'] >= 0 and box['x'] + box['width'] <= bounds['width'] + .01
             and box['y'] + box['height'] <= bounds['height'] + .01,
             'Windows compared ownership region is outside its client')
        left, top = math.ceil(box['x'] * sx), math.ceil(box['y'] * sy)
        right, bottom = math.floor((box['x'] + box['width']) * sx), math.floor((box['y'] + box['height']) * sy)
        need(right > left and bottom > top and right <= physical['width'] and bottom <= physical['height'],
             'Windows compared ownership region has no original physical pixels')
        expected_regions.append({'label': region['label'],
            'bounds': {'x': left, 'y': top, 'width': right - left, 'height': bottom - top},
            'checkedPixels': (right - left) * (bottom - top), 'foreignPixels': 0})
    need(value.get('regions') == expected_regions,
         'Windows native ownership does not cover every compared feature and theme pixel')
    if source == client_source:
        need('fallback' not in value, 'a client DC reference cannot conceal a different capture API')
        return
    fallback = value.get('fallback')
    need(isinstance(fallback, dict) and set(fallback) == {
            'reason', 'source', 'png', 'windowPNG', 'windowBounds', 'cropPixels', 'flags', 'requestedRender'}
         and fallback.get('reason') == 'all-zero client DC' and fallback.get('source') == client_source
         and type(fallback.get('flags')) is int and fallback['flags'] == 2
         and fallback.get('requestedRender') is True,
         'PrintWindow fallback must declare its original empty DC and requested-render API')
    def embedded_png(key, label):
        encoded = fallback.get(key)
        need(isinstance(encoded, str) and 0 < len(encoded) <= 24 * 1024**2,
             label + ' bytes are missing or oversized')
        try:
            raw = base64.b64decode(encoded, validate=True)
        except (ValueError, TypeError) as error:
            raise ValueError('Mouse653 polish: invalid ' + label + ' base64') from error
        result = P.decode_png(raw, label)
        need(result['channels'] == 3, label + ' must retain the actual opaque RGB bitmap')
        return result
    empty = embedded_png('png', 'original empty client DC')
    need((empty['width'], empty['height']) == (physical['width'], physical['height'])
         and not any(empty['pixels']), 'PrintWindow fallback did not follow an actual all-zero client DC')
    window = fallback.get('windowBounds')
    need(isinstance(window, dict) and set(window) == {'x', 'y', 'width', 'height'}
         and all(type(n) is int for n in window.values())
         and 0 < window['width'] and 0 < window['height']
         and window['width'] * window['height'] <= 16777216,
         'PrintWindow full physical bounds are invalid')
    crop = {'x': physical['x'] - window['x'], 'y': physical['y'] - window['y'],
            'width': physical['width'], 'height': physical['height']}
    need(fallback.get('cropPixels') == crop and min(crop['x'], crop['y']) >= 0
         and crop['x'] + crop['width'] <= window['width']
         and crop['y'] + crop['height'] <= window['height'],
         'PrintWindow crop is not the measured physical client rectangle')
    rendered = embedded_png('windowPNG', 'original PrintWindow framebuffer')
    need((rendered['width'], rendered['height']) == (window['width'], window['height'])
         and any(rendered['pixels']) and callable(read),
         'PrintWindow requires its nonempty original framebuffer and final client PNG')
    client = image(read, shell.get('filename'), shell.get('sha256'), shell.get('pixelSize'))
    need(client['channels'] == 3, 'PrintWindow client PNG changed its original RGB format')
    # Compare complete original scanlines, not an inferred border or a resized
    # thumbnail. The separate full-display/theme/page comparisons still apply.
    stride = crop['width'] * 3
    for y in range(crop['height']):
        start = ((y + crop['y']) * rendered['width'] + crop['x']) * 3
        need(client['pixels'][y * stride:(y + 1) * stride] == rendered['pixels'][start:start + stride],
             'PrintWindow client PNG differs from its unscaled original window crop')


def settings_heading_geometry(background, content_bounds):
    box = P.rectangle(background.get('bounds'), 'settings text range')
    element = P.rectangle(background.get('elementBounds'), 'settings heading element')
    viewport = P.rectangle(content_bounds, 'settings heading viewport')
    for measured in (box, element):
        need(measured['x'] >= 0 and measured['y'] >= 0
             and measured['x'] + measured['width'] <= viewport['width'] + .01
             and measured['y'] + measured['height'] <= viewport['height'] + .01,
             'actual settings heading or text range is outside its viewport')
    # Windows reports a26px font Range over a25.640625px inline line box;
    # the Range begins1px above it. A line box is not a glyph paint boundary.
    # Bind the possible outward rounding to the measured height difference,
    # capped at one CSS pixel, while retaining the full viewport/pixel proof.
    overhang = min(1, math.ceil(max(0, box['height'] - element['height'])))
    need(box['x'] >= element['x'] - .01
         and box['x'] + box['width'] <= element['x'] + element['width'] + .01
         and box['y'] >= element['y'] - overhang - .01
         and box['y'] + box['height'] <= element['y'] + element['height'] + overhang + .01
         and max(box['y'], element['y']) < min(box['y'] + box['height'], element['y'] + element['height']),
         'actual settings text range is outside its measured heading')
    return box, viewport


def settings_heading(read, capture, actual, *, required=False):
    """Re-decode the real current heading when settings intentionally blurs chrome."""
    shell = capture.get('shell', {})
    background = shell.get('background', {})
    if not required and background.get('paint') is None:
        return
    need(background.get('paint') == 'foreground'
         and background.get('source') == 'computed opaque settings heading'
         and background.get('selector') == '#settings-dialog > header strong'
         and P.finite(background.get('inset')) and background['inset'] == 0
         and background.get('theme') in ('light', 'dark'),
         'settings theme must use its actual visible heading')
    expected = rgb(background.get('css'))
    need(all(type(channel) is int and 0 <= channel <= 255 for channel in expected)
         and background.get('rgb') == list(expected), 'settings heading computed color differs')
    box, viewport = settings_heading_geometry(background, capture.get('contentBounds'))
    reference = image(read, shell.get('filename'), shell.get('sha256'), shell.get('pixelSize'))
    sx, sy = reference['width'] / viewport['width'], reference['height'] / viewport['height']
    mapping = capture.get('mapping', {})
    need(all(P.finite(mapping.get(key)) for key in ('originX', 'originY', 'scaleX', 'scaleY'))
         and mapping['scaleX'] > 0 and mapping['scaleY'] > 0, 'settings heading native mapping is missing')
    left, top = math.ceil(box['x'] * sx), math.ceil(box['y'] * sy)
    right, bottom = math.floor((box['x'] + box['width']) * sx), math.floor((box['y'] + box['height']) * sy)
    need(right > left and bottom > top, 'settings text has no original physical pixels')
    solid = 0
    for y in range(top, bottom):
        for x in range(left, right):
            ax = math.floor(mapping['originX'] + (x + .5) / sx * mapping['scaleX'])
            ay = math.floor(mapping['originY'] + (y + .5) / sy * mapping['scaleY'])
            a, b = P.pixel(reference, x, y), P.pixel(actual, ax, ay)
            if P.close_rgba(a, (*expected, 255), 2):
                solid += 1
                need(P.close_rgba(b, (*expected, 255), 2), 'actual OS heading has a stale current-color glyph')
            need(P.close_rgba(a, b, 2), 'actual OS heading differs from the current full rendered text')
    minimum = max(16, math.ceil((right - left) * (bottom - top) / 16))
    need(solid >= minimum, 'current settings text has not painted enough opaque glyph pixels')
    match = shell.get('match', {})
    need(match.get('accepted') is True and match.get('tolerance') == 2 and match.get('reasons') == [],
         'settings heading has no accepted strict native comparison')
    theme = match.get('theme', {})
    need(theme == {'bounds': box, 'css': background['css'], 'rgb': list(expected),
                   'referencePixels': solid, 'mismatched': 0, 'minimum': minimum},
         'settings heading theme receipt differs from its actual PNG pixels')
    heading = [row for row in match.get('regions', []) if row.get('label') == 'current settings heading']
    need(len(heading) == 1 and heading[0].get('bounds') == box, 'full current heading comparison is missing')
    # Keep the inherited exact per-pixel/three-color text check as well. Its
    # physical-pixel inset is identical to nativeStaticFrameMatch; the scan
    # above additionally compares every edge of the actual text range.
    P.verify_shell(read, {**capture, 'shell': {**shell, 'regions': [heading[0]]}}, actual, expected_count=1)
    trim = min(1, box['width'] / 4, box['height'] / 4)
    compared = ((math.floor((box['x'] + box['width'] - trim) * sx) - math.ceil((box['x'] + trim) * sx))
                * (math.floor((box['y'] + box['height'] - trim) * sy) - math.ceil((box['y'] + trim) * sy)))
    need(heading[0].get('compared') == compared and heading[0].get('mismatched') == 0
         and heading[0].get('referenceColors') == heading[0].get('nativeColors') == 3,
         'full current heading receipt differs from its actual PNG pixels')
    need(capture.get('attempts') and capture['attempts'][-1].get('shellMatch') == match,
         'current heading comparison is not bound to the accepted final OS frame')


def shell_capture(read, value, expected_name, label):
    need(value.get('filename') == expected_name and value.get('shellOnly') is True
         and value.get('source') == 'globalCapture.acquire(display)' and value.get('kind') == 'screen'
         and isinstance(value.get('backend'), str) and value['backend'], 'missing real OS shell capture')
    actual = image(read, expected_name, value.get('sha256'), value.get('pixelSize'))
    need(value.get('displayFilename') == expected_name[:-4] + '-display.png', 'wrong full OS display')
    full = image(read, value['displayFilename'], value.get('displaySha256'), value.get('screenPixelSize'))
    display, bounds = P.rectangle(value.get('display', {}).get('bounds'), 'display'), P.rectangle(value.get('contentBounds'), 'window')
    sx, sy = full['width'] / display['width'], full['height'] / display['height']
    left, top = (bounds['x'] - display['x']) * sx, (bounds['y'] - display['y']) * sy
    crop = {'x': math.floor(left), 'y': math.floor(top), 'width': math.ceil(left + bounds['width'] * sx) - math.floor(left),
            'height': math.ceil(top + bounds['height'] * sy) - math.floor(top)}
    need(value.get('cropPixels') == crop and actual['width'] == crop['width'] and actual['height'] == crop['height']
         and crop['x'] >= 0 and crop['y'] >= 0 and crop['x'] + crop['width'] <= full['width']
         and crop['y'] + crop['height'] <= full['height'], 'actual window crop differs')
    mapping = {'scaleX': sx, 'scaleY': sy, 'originX': left - crop['x'], 'originY': top - crop['y']}
    need(all(P.finite(value.get('mapping', {}).get(k)) and abs(value['mapping'][k] - v) < 1e-8 for k, v in mapping.items()), 'native DPI mapping differs')
    for x in range(0, actual['width'], max(1, actual['width'] // 37)):
        for y in range(0, actual['height'], max(1, actual['height'] // 31)):
            need(P.pixel(actual, x, y) == P.pixel(full, x + crop['x'], y + crop['y']), 'window is not the archived display crop')
    regions = value.get('shell', {}).get('regions', [])
    need(len(regions) == 1 and regions[0].get('label') == label, 'wrong actual feature surface')
    box = P.rectangle(regions[0].get('bounds'), 'feature surface')
    need(box['width'] >= 65 and box['height'] >= 25 and box['x'] >= 0 and box['y'] >= 0
         and box['x'] + box['width'] <= bounds['width'] and box['y'] + box['height'] <= bounds['height'], 'feature surface is a trivial/outside patch')
    P.verify_shell(read, value, actual, expected_count=1)
    settings_heading(read, value, actual, required=label in ('#settings-dialog', '#mouse-account-intro'))
    need(value.get('attempts') and 1 <= len(value['attempts']) <= 6 and value['attempts'][-1].get('accepted') is True,
         'bounded OS surface capture never passed')
    need(all(value.get(key) == [] for key in ('native', 'content', 'probes')), 'shell overlay wrongly claims native page pixel proof')


def verify(read, expected_platform=None, expected_arch=None):
    artifacts = {}
    def bound(name):
        need(isinstance(name, str) and re.fullmatch(r'mouse-643-[a-z0-9.-]+', name) and '..' not in name, 'unsafe artifact name')
        raw = read(name)
        need(isinstance(raw, bytes) and 0 < len(raw) <= 96 * 1024**2, 'empty/oversized artifact')
        artifacts[name] = {'file': name, 'bytes': len(raw), 'sha256': sha(raw)}
        return raw
    names = ('mouse-643-polish.json', 'mouse-643-polish-write.json', 'mouse-643-polish-processes.json')
    facts, written, processes = [json.loads(bound(name)) for name in names]
    pid, write, restart = facts.get('pid'), facts.get('write', {}), facts.get('restart', {})
    platform, arch = facts.get('platform'), facts.get('arch')
    need(platform in PLATFORMS and arch == PLATFORMS[platform]
         and expected_platform in (None, platform) and expected_arch in (None, arch), 'unsupported or mismatched643 platform/architecture')
    absolute_path = PureWindowsPath if platform == 'win32' else PurePosixPath
    need(facts.get('schema') == 1 and facts.get('version') == version_for(facts.get('platform')) and facts.get('packaged') is True
         and facts.get('physicalUserDeviceVerified') is False and facts.get('phase') == 'read' and facts.get('ok') is True
         and facts.get('writeComplete') is True and facts.get('awaitingRestart') is False and type(pid) is int and pid > 0
         and facts.get('writePid') == pid and absolute_path(facts.get('profile', '')).is_absolute(), 'not completed installed643 evidence')
    need(written.get('ok') is False and written.get('phase') == 'write' and written.get('writeComplete') is True
         and written.get('awaitingRestart') is True and written.get('write') == write, 'original native write receipt was replaced')
    for key in ('schema', 'version', 'platform', 'arch', 'packaged', 'physicalUserDeviceVerified', 'profile', 'pid', 'writePid'):
        need(written.get(key) == facts.get(key), 'original native process identity changed')
    for row in (facts, written):
        need(not any(row.get(key) for key in ('error', 'restoreError', 'cleanupError'))
             and row.get('cleanup', {}).get('restored') is True and row['cleanup'].get('desktopStateRestored') is True, 'native fixture cleanup failed')
    need(processes.get('schema') == 1 and processes.get('version') == version_for(facts.get('platform')) and processes.get('platform') == platform
         and processes.get('arch') == arch and processes.get('profile') == facts['profile']
         and absolute_path(processes.get('executable', '')).is_absolute()
         and re.fullmatch('[a-f0-9]{64}', processes.get('executableSha256', ''))
         and processes.get('reportSha256') == sha(bound(names[0])), 'installed executable/profile/report binding differs')
    for phase, part, report, limit, native_limit, marker in (
            ('write', write, names[1], 300000, 270000, 'MOUSE_643_POLISH_WRITE_PASS'),
            ('read', restart, names[0], 120000, 90000, 'MOUSE_643_POLISH_NATIVE_PASS')):
        receipt = processes.get(phase, {}); child = part.get('pid'); log_name = 'mouse-643-polish-' + phase + '.log'
        need(type(child) is int and child > 0 and child == receipt.get('pid') and (child == pid if phase == 'write' else child != pid)
             and receipt.get('exitCode') == 0 and P.finite(receipt.get('elapsedMs')) and 0 < receipt['elapsedMs'] <= limit,
             'distinct actual process/native exit/budget missing')
        need(P.finite(part.get('startedAt')) and P.finite(part.get('completedAt'))
             and 0 < part['completedAt'] - part['startedAt'] <= native_limit, 'native phase time budget differs')
        raw = bound(log_name); lines = raw.decode('utf-8', 'strict').splitlines()
        need(receipt.get('report') == report and receipt.get('reportSha256') == sha(bound(report))
             and receipt.get('log') == log_name and receipt.get('logSha256') == sha(raw)
             and receipt.get('requiredMarkers') == [marker] and marker in lines
             and any(re.fullmatch(r'MOUSE_643_PROCESS_RETURN pid=' + str(child) + r' code=0 elapsedMs=\d+', line) for line in lines),
             'native process logs and actual phase reports differ')
    need(write.get('fixtureOnly') is True and write.get('externalSearchProviderVerified') is False and write.get('persistedTheme') == 'light', 'fixture provenance/persisted test state differs')
    origin = write.get('fixtureOrigin', '')
    need(re.fullmatch(r'http://127\.0\.0\.1:\d+', origin) and written.get('fixtureOrigin') == facts.get('fixtureOrigin') == origin,
         'original owned HTTP fixture identity changed')
    inputs, original_inputs = facts.get('nativeInputs', []), written.get('nativeInputs', [])
    need(inputs == original_inputs and len(inputs) >= 20, 'native input ledger changed across restart')
    for value in inputs: native_input(value, pid, platform)
    rows = write.get('chrome', [])
    need([(r.get('mode'), r.get('theme')) for r in rows] == [('rounded', 'light'), ('rounded', 'dark'), ('square', 'light'), ('square', 'dark')], 'both real shapes/themes are required')
    captures = facts.get('captures', [])
    need([c.get('filename') for c in captures] == list(CAPTURES) and written.get('captures') == captures[:-1], 'native frame ledger differs')
    by_name = {c['filename']: c for c in captures}
    for row in rows:
        chrome(row.get('state', {}), row['theme'], row['mode'], platform, version=facts['version']); media(row.get('media', {}), row['theme'])
        need(row.get('native') == {'source': row['theme'], 'dark': row['theme'] == 'dark'}, 'actual native theme differs')
        name = 'mouse-643-chrome-' + row['mode'] + '-' + row['theme'] + '.png'
        need(row.get('capture') == name, 'chrome is not bound to its actual frame')
        P.verify_capture(bound, by_name[name], name, row.get('pages', []), shell=True, shell_count=1)
        if row['mode'] == 'square':
            hover = row.get('hover', {}); name = 'mouse-643-traffic-' + row['theme'] + '.png'
            need(hover.get('capture') == name, 'traffic native frame missing')
            traffic_hover(hover, row['theme'], platform, by_name[name].get('contentBounds'), version=facts['version'])
            shell_capture(bound, by_name[name], name, '.traffic-space')
    drags = facts.get('drags', [])
    need(len(drags) == 3 and written.get('drags') == drags, 'native resize/title/favicon drags missing')
    for value in drags: native_drag(value, pid, platform)
    divider = write.get('divider', {})
    need(divider.get('drag') == drags[0] and drags[0].get('selector') == '.divider[data-path=""]'
         and abs(divider.get('before', {}).get('tree', {}).get('ratio', 0) - divider.get('after', {}).get('tree', {}).get('ratio', 0)) > .005, 'native square divider did not resize')
    for index, key in ((1, 'tabDrag'), (2, 'faviconDrag')):
        row = write.get(key, {})
        need(row.get('drag') == drags[index] and row.get('after', {}).get('slots', {}).get(row.get('targetPane')) == row.get('sourceTab'), 'native drag did not route its actual tab')
    need('.tab-title' in drags[1].get('selector', '') and '.pane-icon' in drags[2].get('selector', ''), 'title or favicon drag hotspot was bypassed')
    address = write.get('address', {})
    same_page(address.get('before'), address.get('afterCopy')); same_page(address.get('otherBefore'), address.get('otherAfter'))
    need(address['before'].get('url') == origin + '/page/0/' and address['otherBefore'].get('url') == origin + '/page/2/',
         'address actions do not belong to the owned HTTP pages')
    need(address.get('copied') == address['before']['url'] and address.get('clipboardRestored') is True
         and address.get('activeDesk') == address['otherBefore']['desk'] and address['activeDesk'] != address['before']['desk'], 'native clipboard/cross-desktop activation differs')
    selected = [r for r in address.get('rows', []) if r.get('id') == address['otherBefore']['id']]
    need(len(selected) == 1 and selected[0].get('kind') == 'open' and selected[0].get('desk') == address['activeDesk']
         and selected[0].get('title') == address['otherBefore']['url'] and selected[0].get('icon', '').startswith('data:image/'), 'other-desktop real favicon entry missing')
    for key in ('copy', 'open', 'choose'): need(address.get(key) in inputs, 'native address user action missing')
    need(address.get('capture') == CAPTURES[6], 'address menu native frame missing'); shell_capture(bound, by_name[CAPTURES[6]], CAPTURES[6], '#mouse-address-page-list')
    searches = write.get('search', [])
    need(len(searches) == 2, 'both native search themes required')
    for index, theme in enumerate(('light', 'dark')):
        row = searches[index]; search(row, theme, pid, platform, version=facts['version'])
        need(row.get('actualURL') == origin + '/page/3/', 'search fixture committed outside its owned HTTP origin')
        need(row.get('input') in inputs and row.get('submit') in inputs and row.get('capture') == CAPTURES[7+index], 'native suggestion action/frame not in ledger')
        if platform == 'win32' and facts['version'] == '6.0.65':
            need(row['homePlacement']['input'] in inputs, 'new-tab creation action not in native ledger')
        shell_capture(bound, by_name[CAPTURES[7+index]], CAPTURES[7+index], '.pane.active .home-search-suggestions')
    need(len([h for h in write.get('httpHits', []) if h.get('path') == '/suggest' and h.get('query') == 'mouse browser']) == 2, 'actual loopback provider requests missing')
    schemes = write.get('scheme', [])
    need([s.get('theme') for s in schemes] == ['dark', 'light'], 'actual existing/future page theme sequence missing')
    for row in schemes:
        media(row.get('existing', {}), row['theme']); media(row.get('future', {}), row['theme'], initial=True)
        same_page(row.get('before'), row.get('after'))
        need(row.get('native') == {'source': row['theme'], 'dark': row['theme'] == 'dark'}, 'page theme differs from nativeTheme')
    private = write.get('privateScheme', {}); media(private.get('private', {}), 'dark', initial=True)
    media(private.get('normalMedia', {}), 'light'); same_page(private.get('normalBefore'), private.get('normalAfter'))
    need(private.get('native') == {'source': 'light', 'dark': False}, 'leaving private mode did not restore the actual normal theme')
    need(restart.get('initialNative') == {'source': 'light', 'dark': False}
         and restart.get('initialRenderer') == {'theme': 'light', 'dark': False}, 'startup did not apply saved theme before pages')
    media(restart.get('media', {}), 'light', initial=True)
    need(restart.get('capture') == CAPTURES[-1], 'restart native frame missing')
    # The restarted owned pair is bound directly to its native capture metadata.
    final = by_name[CAPTURES[-1]]
    if platform == 'win32':
        windows_canonical_restart(write, restart, final.get('shell', {}).get('background'))
    expected = [{'id': n['tabId'], 'index': n['index'], 'desk': n['desk'], 'webContentsId': n['webContentsId'],
                 'identity': next(c['identity'] for c in final['content'] if c['tabId'] == n['tabId'])} for n in final.get('native', [])]
    need(len(expected) == 2 and {p['index'] for p in expected} == {0, 1}
         and expected[0]['identity'] == restart['media']['identity']
         and re.fullmatch(r'http://127\.0\.0\.1:\d+', restart.get('fixtureOrigin', ''))
         and restart['media'].get('url') == restart['fixtureOrigin'] + '/page/0/', 'restart real page identity differs')
    P.verify_capture(bound, final, CAPTURES[-1], expected, shell=True, shell_count=1)
    for index, value in enumerate(captures):
        phase_pid = restart['pid'] if index == len(captures)-1 else pid
        need(value.get('pid') == phase_pid, 'native capture belongs to another process')
        if platform == 'win32': window_reference(value, phase_pid, bound)
    checks = (('native643-windows-chrome-and-tab-shapes',) + TOKENS[1:]) if platform == 'win32' else TOKENS
    return {'schema': 1, 'version': version_for(facts.get('platform')), 'ok': True, 'platform': platform, 'arch': arch,
            'processes': {'writePid': pid, 'readPid': restart['pid']}, 'nativeCaptures': list(CAPTURES),
            'checks': list(checks), 'externalSearchProviderVerified': False, 'physicalUserDeviceVerified': False,
            'artifacts': sorted(artifacts.values(), key=lambda item: item['file'])}


def run(directory, *, platform='darwin', arch='arm64'):
    directory = Path(directory).resolve()
    result = verify(lambda name: (directory / name).read_bytes(), expected_platform=platform, expected_arch=arch)
    (directory / 'mouse-643-polish-acceptance.json').write_text(json.dumps(result, indent=2) + '\n', encoding='utf-8')
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--directory', type=Path, required=True)
    parser.add_argument('--platform', choices=tuple(PLATFORMS), required=True)
    parser.add_argument('--arch', choices=tuple(PLATFORMS.values()), required=True)
    args = parser.parse_args(); run(args.directory, platform=args.platform, arch=args.arch)
    print('MOUSE_643_POLISH_ACCEPTANCE_PASS')


if __name__ == '__main__': main()
