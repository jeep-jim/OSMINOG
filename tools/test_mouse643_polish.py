"""Causal synthetic reader rejection tests; these are not native acceptance."""
import copy
import base64
import importlib.util
import math
from pathlib import Path
import struct
import unittest
import zlib

spec = importlib.util.spec_from_file_location('mouse643_polish', Path(__file__).with_name('mouse-643-polish-acceptance.py'))
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)


def page(index=0):
    return {'id': 'page-' + str(index), 'index': index, 'desk': 'desk-1', 'webContentsId': 101 + index,
            'url': 'http://127.0.0.1:9000/page/' + str(index) + '/', 'navigationEpoch': 1,
            'identity': 'document-' + str(index), 'timeOrigin': 1000 + index, 'field': 'preserved',
            'scrollX': 0, 'scrollY': 130, 'cookie': 'owned=1', 'ticks': 10}


def click(selector='.control', platform='darwin'):
    return {'pid': 1010, 'selector': selector, 'source': 'User32' if platform == 'win32' else 'CGEvent', 'point': {'x': 21, 'y': 37}, 'at': 100,
            'events': [{'type': 'pointerdown', 'trusted': True, 'matches': True},
                       {'type': 'click', 'trusted': True, 'matches': True}]}


def chrome(theme='light', mode='square', platform='darwin'):
    color = '#EACB92' if theme == 'light' else '#1D4B5C'
    tabs = [{'id': str(i), 'active': i == 0, 'text': 'Complete page title ' + str(i), 'title': 'Complete page title ' + str(i),
             'tooltip': 'Complete page title ' + str(i), 'background': 'rgb(255, 255, 255)',
             'radii': ['0px'] * 4, 'buttons': [{'radii': ['0px'] * 4}]} for i in range(2)]
    windows = platform == 'win32'
    return {'platform': platform, 'theme': theme, 'mode': mode, 'flowCount': 0, 'rootPanel': '#FFFFFF',
            'toolbar': {'color': 'rgb(27, 38, 56)'},
            'appearance': {'paneMode': mode, 'surfaces': {theme: {'top': {'mode': 'solid', 'color': color,
                'endColor': color, 'opacity': 100, 'angle': 0}}}}, 'tabs': tabs,
            'traffic': [{'action': action, 'bounds': {'x': i * (40 if windows else 21), 'y': 4 if windows else 12,
                                                     'width': 40 if windows else 13, 'height': 32 if windows else 13},
                         'background': 'rgba(0, 0, 0, 0)', 'color': 'rgb(27, 38, 56)',
                         'radii': ['0px' if windows else '50%'] * 4}
                        for i, action in enumerate(('minimize', 'zoom', 'quit') if windows else ('quit', 'minimize', 'zoom'))],
            'dividers': [{'axis': 'x', 'bounds': {'x': 410, 'y': 60, 'width': 1, 'height': 500},
                          'guide': {'width': '1px', 'left': '0px', 'transform': 'none'}}]}


def search(platform='darwin'):
    grid = {'tree': {'axis': 'x', 'ratio': .5, 'a': {'id': 'p1'}, 'b': {'id': 'p2'}},
            'slots': {'p1': 'page-0', 'p2': 'page-1'}, 'active': 'p1'}
    url = 'https://www.google.com/search?q=mouse+browser+tips'
    actual = 'http://127.0.0.1:9000/page/3/'
    pages = [page(0), page(1)]
    return {'theme': 'light', 'query': 'mouse browser', 'suggestion': 'mouse browser tips', 'externalProviderVerified': False,
            'provider': {'engine': 'google', 'label': 'Google', 'inside': True, 'first': True, 'icon': True,
                         'button': {'x': 100, 'y': 50, 'width': 32, 'height': 32}, 'query': {'x': 134, 'y': 50, 'width': 300, 'height': 32}},
            'options': ['mouse browser tips', 'mouse browser tabs'], 'typed': [{'trusted': True, 'value': 'mouse browser'}],
            'transport': [{'url': 'https://suggestqueries.google.com/complete/search?client=firefox&q=mouse+browser', 'query': 'mouse browser'}],
            'requestedURL': url, 'actualURL': actual, 'loads': [{'requestedURL': url, 'actualURL': actual}],
            'tabId': 'home-1', 'home': {'id': 'home-1', 'internal': True, 'hadNativePage': False},
            'homeMark': {'src': 'mouse-head.svg', 'filter': 'none'}, 'savedGrid': grid, 'afterGrid': copy.deepcopy(grid),
            'after': {'id': 'home-1', 'webContentsId': 999, 'url': actual, 'sameHomeTab': True, 'newNativePage': True},
            'otherBefore': pages, 'otherAfter': copy.deepcopy(pages), 'input': click('.home-query', platform), 'submit': click('.home-search-suggestion', platform)}


def hover(platform='darwin', theme='light'):
    state = chrome(theme=theme, platform=platform)
    action = 'quit' if platform == 'win32' else 'minimize'
    for control, color in zip(state['traffic'], ((255, 98, 90), (255, 192, 66), (48, 206, 85))):
        if platform == 'darwin':
            control.update(background='rgb(' + ', '.join(map(str, color)) + ')', color='rgb(48, 40, 41)')
        elif control['action'] == 'quit':
            control.update(background='rgb(196, 43, 28)', color='rgb(255, 255, 255)')
    target = next(c['bounds'] for c in state['traffic'] if c['action'] == action)
    point = {'x': 100 + target['x'] + target['width'] / 2, 'y': 50 + target['y'] + target['height'] / 2}
    return {'state': state, 'action': action, 'point': point, 'actual': dict(point),
            'delivery': {'warpResult': 0, 'postAccess': True},
            'events': [{'type': 'pointermove', 'trusted': True, 'matches': True}]}


def window_capture():
    # Synthetic provenance at 150% scale; this is not a Windows runtime receipt.
    bounds = {'x': -1000, 'y': 40, 'width': 120, 'height': 80}
    physical = {'x': -1600, 'y': 60, 'width': 180, 'height': 120}
    feature = {'label': '.toolbar', 'bounds': {'x': 4.25, 'y': 5.25, 'width': 80, 'height': 25}}
    background = {'bounds': {'x': 3, 'y': 50, 'width': 10, 'height': 10}}
    native = {'hwnd': '12345678', 'pid': 1010, 'foreground': '12345678', 'visible': True,
              'minimized': False, 'clientBounds': physical}
    regions = []
    for region in (feature, {'label': 'current opaque theme', 'bounds': background['bounds']}):
        b = region['bounds']; x, y = math.ceil(b['x'] * 1.5), math.ceil(b['y'] * 1.5)
        width, height = math.floor((b['x'] + b['width']) * 1.5) - x, math.floor((b['y'] + b['height']) * 1.5) - y
        regions.append({'label': region['label'], 'bounds': {'x': x, 'y': y, 'width': width, 'height': height},
                        'checkedPixels': width * height, 'foreignPixels': 0})
    source = 'User32.GetDC(hwnd)/GDI.BitBlt(SRCCOPY)'
    value = {'schema': 1, 'source': source, 'pid': 1010, 'hwnd': '12345678',
             'format': 'opaque RGB from BGRX8 client DC', 'dpiAwareness': 'PER_MONITOR_AWARE_V2',
             'before': copy.deepcopy(native), 'after': copy.deepcopy(native), 'regions': regions,
             'ownershipChecks': 2, 'elapsedMs': 120, 'contentBounds': bounds,
             'expectedPhysicalBounds': physical, 'scaleX': 1.5, 'scaleY': 1.5}
    return {'pid': 1010, 'filename': 'mouse-643-chrome-square-light.png', 'contentBounds': bounds,
            'mapping': {'scaleX': 1.5, 'scaleY': 1.5, 'originX': 0, 'originY': 0},
            'shell': {'filename': 'mouse-643-chrome-square-light-shell-reference.png',
                      'pixelSize': {'width': 180, 'height': 120}, 'regions': [feature], 'background': background,
                      'readback': {'source': source, 'window': value}}}


def rgb_png(width, height, pixels):
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))
    rows = b''.join(b'\0' + pixels[y * width * 3:(y + 1) * width * 3] for y in range(height))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))


def print_window_capture():
    value = window_capture()
    native = value['shell']['readback']['window']
    bounds = native['expectedPhysicalBounds']
    width, height, x, y = 184, 126, 2, 3
    pixels = bytes(channel for row in range(height) for column in range(width)
                   for channel in (30 + (column % 3) * 40, 60 + row % 17, 90))
    cropped = b''.join(pixels[((row + y) * width + x) * 3:((row + y) * width + x + bounds['width']) * 3]
                       for row in range(bounds['height']))
    png = rgb_png(bounds['width'], bounds['height'], cropped)
    native.update(source='User32.PrintWindow(hwnd,PW_RENDERFULLCONTENT)/client crop',
                  format='opaque RGB from BGRX8 PrintWindow client crop',
                  fallback={'reason': 'all-zero client DC',
                            'source': 'User32.GetDC(hwnd)/GDI.BitBlt(SRCCOPY)',
                            'png': base64.b64encode(rgb_png(bounds['width'], bounds['height'], bytes(len(cropped)))).decode(),
                            'windowPNG': base64.b64encode(rgb_png(width, height, pixels)).decode(),
                            'windowBounds': {'x': bounds['x'] - x, 'y': bounds['y'] - y, 'width': width, 'height': height},
                            'cropPixels': {'x': x, 'y': y, 'width': bounds['width'], 'height': bounds['height']},
                            'flags': 2, 'requestedRender': True})
    value['shell']['readback']['source'] = native['source']
    value['shell']['sha256'] = R.sha(png)
    return value, {value['shell']['filename']: png}


class PolishReaderTests(unittest.TestCase):
    def test_printwindow_fallback_binds_empty_dc_requested_render_and_unscaled_client_crop(self):
        value, files = print_window_capture()
        R.window_reference(value, 1010, files.__getitem__)
        actual = R.P.decode_png(files[value['shell']['filename']])
        R.P.verify_shell(files.__getitem__, value, actual, expected_count=1)
        actual['pixels'][(10 * actual['width'] + 10) * 3] += 3
        with self.assertRaises(ValueError):
            R.P.verify_shell(files.__getitem__, value, actual, expected_count=1)

    def test_printwindow_rejects_substituted_dc_flags_geometry_and_framebuffer(self):
        mutations = (lambda f: f.__setitem__('png', f['windowPNG']),
                     lambda f: f.__setitem__('flags', 3),
                     lambda f: f.__setitem__('requestedRender', False),
                     lambda f: f.__setitem__('reason', 'accept any mismatch'),
                     lambda f: f['windowBounds'].__setitem__('x', f['windowBounds']['x'] + 1),
                     lambda f: f['cropPixels'].__setitem__('x', 0),
                     lambda f: f.__setitem__('windowPNG', 'not base64'))
        for mutate in mutations:
            value, files = print_window_capture()
            mutate(value['shell']['readback']['window']['fallback'])
            with self.subTest(mutation=mutate), self.assertRaises(ValueError):
                R.window_reference(value, 1010, files.__getitem__)
        value, files = print_window_capture()
        fallback = value['shell']['readback']['window']['fallback']
        empty = R.P.decode_png(base64.b64decode(fallback['png']))
        empty['pixels'][0] = 1
        fallback['png'] = base64.b64encode(rgb_png(empty['width'], empty['height'], empty['pixels'])).decode()
        with self.assertRaisesRegex(ValueError, 'all-zero'):
            R.window_reference(value, 1010, files.__getitem__)
        value, files = print_window_capture()
        name = value['shell']['filename']
        altered = R.P.decode_png(files[name])
        altered['pixels'][0] ^= 1
        files[name] = rgb_png(altered['width'], altered['height'], altered['pixels'])
        value['shell']['sha256'] = R.sha(files[name])
        with self.assertRaisesRegex(ValueError, 'unscaled original window crop'):
            R.window_reference(value, 1010, files.__getitem__)
        with self.assertRaises(ValueError):
            value, _ = print_window_capture()
            R.window_reference(value, 1010)

    def test_windows_client_reference_binds_native_owner_and_physical_geometry(self):
        R.window_reference(window_capture(), 1010)
        mutations = (lambda c, w: c['shell'].__setitem__('readback', {}),
                     lambda c, w: c.__setitem__('pid', 999),
                     lambda c, w: w.__setitem__('source', 'PrintWindow'),
                     lambda c, w: w.__setitem__('pid', 999),
                     lambda c, w: w.__setitem__('hwnd', '0'),
                     lambda c, w: w.__setitem__('hwnd', str(2**64)),
                     lambda c, w: w['before'].__setitem__('foreground', '999'),
                     lambda c, w: w['after'].__setitem__('pid', 999),
                     lambda c, w: w['after'].__setitem__('visible', False),
                     lambda c, w: w['before'].__setitem__('minimized', True),
                     lambda c, w: w['after']['clientBounds'].__setitem__('x', -1599),
                     lambda c, w: w.__setitem__('contentBounds', {**w['contentBounds'], 'x': 1}),
                     lambda c, w: c['shell']['pixelSize'].__setitem__('width', 179),
                     lambda c, w: w.__setitem__('scaleY', 1),
                     lambda c, w: w.__setitem__('dpiAwareness', 'unaware'),
                     lambda c, w: w.__setitem__('format', 'RGB normalized to match screenshot'),
                     lambda c, w: w.__setitem__('elapsedMs', 3500))
        for index, mutate in enumerate(mutations):
            value = window_capture(); mutate(value, value['shell']['readback']['window'])
            with self.subTest(mutation=index), self.assertRaises(ValueError): R.window_reference(value, 1010)

    def test_windows_client_reference_requires_all_compared_pixels_before_and_after(self):
        mutations = (lambda c, w: w.__setitem__('ownershipChecks', 1),
                     lambda c, w: w['regions'].pop(),
                     lambda c, w: w['regions'][0].__setitem__('checkedPixels', 5),
                     lambda c, w: w['regions'][0].__setitem__('foreignPixels', 1),
                     lambda c, w: w['regions'][0]['bounds'].__setitem__('width', 1),
                     lambda c, w: w['regions'][1].__setitem__('label', 'unrelated patch'),
                     lambda c, w: c['shell']['background']['bounds'].__setitem__('x', 20),
                     lambda c, w: c['shell']['regions'][0]['bounds'].__setitem__('x', -1))
        for index, mutate in enumerate(mutations):
            value = window_capture(); mutate(value, value['shell']['readback']['window'])
            with self.subTest(mutation=index), self.assertRaises(ValueError): R.window_reference(value, 1010)

    def test_native_window_provenance_does_not_replace_retained_pixel_comparison(self):
        value = window_capture(); width, height = 180, 120
        rows = b''.join(b'\0' + bytes(channel for x in range(width)
                                     for channel in (30 + (x % 3) * 40, 60, 90)) for _ in range(height))
        def chunk(kind, data):
            return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))
        png = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
               + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))
        value['shell']['sha256'] = R.sha(png)
        files = {value['shell']['filename']: png}
        actual = R.P.decode_png(png)
        R.window_reference(value, 1010)
        R.P.verify_shell(files.__getitem__, value, actual, expected_count=1)
        # The original tolerance is2; one differing RGB channel by3 must fail
        # despite an otherwise valid independent native owner receipt.
        actual['pixels'][(10 * width + 10) * 3] += 3
        with self.assertRaises(ValueError): R.P.verify_shell(files.__getitem__, value, actual, expected_count=1)
        with self.assertRaises(ValueError):
            R.P.verify_shell(lambda name: png[:-1] + b'X', value, R.P.decode_png(png), expected_count=1)

    def test_same_document_survives_ticks_but_rejects_reload_or_migration(self):
        before = page(); after = {**before, 'ticks': 15}; R.same_page(before, after)
        for key in R.IDENTITY:
            value = dict(after); value[key] = None
            with self.subTest(key=key), self.assertRaises(ValueError): R.same_page(before, value)

    def test_native_click_requires_cgevent_actual_child_and_trusted_matched_event(self):
        R.native_input(click(), 1010)
        for change in ({'source': 'sendInputEvent'}, {'pid': 1011}, {'events': [{'type': 'click', 'trusted': False, 'matches': True}]},
                       {'events': [{'type': 'click', 'trusted': True, 'matches': False}]}, {'point': {'x': None, 'y': 2}}):
            with self.subTest(change=change), self.assertRaises(ValueError): R.native_input({**click(), **change}, 1010)

    def test_windows_input_is_actual_user32_and_cannot_be_substituted_by_mac_or_dom(self):
        R.native_input(click(platform='win32'), 1010, 'win32')
        R.search(search('win32'), 'light', 1010, 'win32')
        for source in ('CGEvent', 'sendInputEvent', 'dispatchEvent'):
            with self.subTest(source=source), self.assertRaises(ValueError):
                R.native_input({**click(platform='win32'), 'source': source}, 1010, 'win32')
        with self.assertRaises(ValueError): R.native_input(click(platform='win32'), 1010, 'darwin')
        value = search('win32'); value['submit']['source'] = 'CGEvent'
        with self.assertRaises(ValueError): R.search(value, 'light', 1010, 'win32')

    def test_windows_chrome_retains_os_controls_and_shared_square_tab_and_separator_gates(self):
        mutations = (lambda v: v['traffic'].reverse(),
                     lambda v: v['traffic'][0]['bounds'].__setitem__('width', 13),
                     lambda v: v['traffic'][0].__setitem__('radii', ['50%'] * 4),
                     lambda v: v['tabs'][0].__setitem__('background', 'rgb(234, 203, 146)'),
                     lambda v: v['tabs'][1]['buttons'][0]['radii'].__setitem__(0, '4px'),
                     lambda v: v['dividers'][0]['guide'].__setitem__('width', '3px'),
                     lambda v: v.__setitem__('flowCount', 1), lambda v: v.__setitem__('platform', 'darwin'))
        for theme in ('light', 'dark'):
            R.chrome(chrome(theme=theme, platform='win32'), theme, 'square', 'win32')
            for mutate in mutations:
                value = chrome(theme=theme, platform='win32'); mutate(value)
                with self.subTest(theme=theme, value=value), self.assertRaises(ValueError):
                    R.chrome(value, theme, 'square', 'win32')

    def test_window_hover_requires_native_target_delivery_and_correct_os_feedback(self):
        bounds = {'x': 100, 'y': 50, 'width': 1200, 'height': 900}
        for platform in ('darwin', 'win32'):
            for theme in ('light', 'dark'):
                R.traffic_hover(hover(platform, theme), theme, platform, bounds)
                for mutate in (lambda v: v['events'][0].__setitem__('trusted', False),
                               lambda v: v['events'][0].__setitem__('matches', False),
                               lambda v: v.__setitem__('action', 'zoom'),
                               lambda v: v['actual'].__setitem__('x', 0),
                               lambda v: v['state']['traffic'][2].__setitem__('background', 'rgb(234, 203, 146)')):
                    value = hover(platform, theme); mutate(value)
                    with self.subTest(platform=platform, theme=theme), self.assertRaises(ValueError):
                        R.traffic_hover(value, theme, platform, bounds)
                with self.assertRaises(ValueError):
                    R.traffic_hover(hover(platform, theme), theme, platform, {**bounds, 'x': 900})

    def test_square_chrome_accepts_actual_box_and_rejects_radius_and_wide_guide(self):
        R.chrome(chrome(), 'light', 'square')
        mutations = [lambda v: v['tabs'][0]['radii'].__setitem__(0, '9px'),
                     lambda v: v['tabs'][0]['buttons'][0]['radii'].__setitem__(0, '4px'),
                     lambda v: v['dividers'][0]['guide'].__setitem__('width', '3px'),
                     lambda v: v['dividers'][0]['guide'].__setitem__('transform', 'matrix(1, 0, 0, 1, -1, 0)'),
                     lambda v: v.__setitem__('flowCount', 1)]
        for mutate in mutations:
            value = chrome(); mutate(value)
            with self.subTest(value=value), self.assertRaises(ValueError): R.chrome(value, 'light', 'square')

    def test_custom_header_cannot_override_active_tab_or_control_shape(self):
        for mutate in (lambda v: v['tabs'][0].__setitem__('background', 'rgb(234, 203, 146)'),
                       lambda v: v['traffic'][0].__setitem__('radii', ['0px'] * 4),
                       lambda v: v['traffic'][1]['bounds'].__setitem__('width', 24)):
            value = chrome(); mutate(value)
            with self.assertRaises(ValueError): R.chrome(value, 'light', 'square')

    def test_full_title_tooltip_cannot_silently_be_url(self):
        value = chrome(); value['tabs'][0]['tooltip'] = 'https://example.invalid/'
        with self.assertRaises(ValueError): R.chrome(value, 'light', 'square')

    def test_real_theme_requires_media_css_and_first_script(self):
        value = {'dark': True, 'light': False, 'initial': True, 'background': 'rgb(27, 41, 55)', 'identity': 'doc', 'timeOrigin': 100}
        R.media(value, 'dark', initial=True)
        for change in ({'dark': False}, {'light': True}, {'initial': False}, {'background': 'rgb(241, 244, 249)'}):
            with self.subTest(change=change), self.assertRaises(ValueError): R.media({**value, **change}, 'dark', initial=True)

    def test_native_search_creates_first_guest_in_same_home_id_and_preserves_grid(self):
        R.search(search(), 'light', 1010)
        mutations = [lambda v: v['after'].__setitem__('id', 'new-tab'), lambda v: v['after'].__setitem__('newNativePage', False),
                     lambda v: v['home'].__setitem__('hadNativePage', True), lambda v: v['loads'].append(dict(v['loads'][0])),
                     lambda v: v['afterGrid']['slots'].__setitem__('p1', 'home-1'), lambda v: v['otherAfter'][0].__setitem__('timeOrigin', 2000),
                     lambda v: v['homeMark'].__setitem__('filter', 'invert(1)')]
        for mutate in mutations:
            value = search(); mutate(value)
            with self.subTest(value=value), self.assertRaises(ValueError): R.search(value, 'light', 1010)

    def test_remote_provider_claim_or_untrusted_typing_or_wrong_query_is_rejected(self):
        for mutate in (lambda v: v.__setitem__('externalProviderVerified', True),
                       lambda v: v['typed'][0].__setitem__('trusted', False),
                       lambda v: v['transport'][0].__setitem__('query', 'other query'),
                       lambda v: v['provider'].__setitem__('first', False),
                       lambda v: v.__setitem__('requestedURL', 'https://www.google.com/search?q=other')):
            value = search(); mutate(value)
            with self.assertRaises(ValueError): R.search(value, 'light', 1010)

    def test_native_drag_requires_all_event_phases_and_unchanged_documents(self):
        before = [page(0), page(1)]
        value = {'pid': 1010, 'source': 'CGEvent', 'completed': True, 'from': {'x': 20, 'y': 30}, 'to': {'x': 80, 'y': 90},
                 'before': before, 'after': copy.deepcopy(before),
                 'events': [{'type': t, 'trusted': True, 'matches': True} for t in ('pointerdown', 'pointermove', 'pointerup')]}
        R.native_drag(value, 1010)
        for key in ('pointerdown', 'pointermove', 'pointerup'):
            changed = copy.deepcopy(value); changed['events'] = [e for e in value['events'] if e['type'] != key]
            with self.assertRaises(ValueError): R.native_drag(changed, 1010)
        value['after'][1]['identity'] = 'reloaded'
        with self.assertRaises(ValueError): R.native_drag(value, 1010)

    def test_windows_drag_requires_user32_release_and_preserves_both_documents(self):
        before = [page(0), page(1)]
        value = {'pid': 1010, 'source': 'User32', 'completed': True, 'from': {'x': 20, 'y': 30}, 'to': {'x': 80, 'y': 90},
                 'before': before, 'after': copy.deepcopy(before),
                 'events': [{'type': t, 'trusted': True, 'matches': True} for t in ('pointerdown', 'pointermove', 'pointerup')]}
        R.native_drag(value, 1010, 'win32')
        for mutate in (lambda v: v.__setitem__('source', 'CGEvent'),
                       lambda v: v['events'].pop(), lambda v: v['events'][2].__setitem__('trusted', False),
                       lambda v: v['after'][1].__setitem__('identity', 'reloaded')):
            changed = copy.deepcopy(value); mutate(changed)
            with self.assertRaises(ValueError): R.native_drag(changed, 1010, 'win32')


if __name__ == '__main__': unittest.main()
