"""Independent palette regressions. Generated PNGs are unit fixtures only."""
import copy
import importlib.util
import math
from pathlib import Path
import shutil
import struct
import subprocess
import unittest
import zlib


spec = importlib.util.spec_from_file_location('windows638_palette', Path(__file__).with_name('mouse664-windows-retained-638-acceptance.py'))
V = importlib.util.module_from_spec(spec)
spec.loader.exec_module(V)


def encode_png(width, height, pixels):
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    raw = b''.join(b'\0' + pixels[y * width * 3:(y + 1) * width * 3] for y in range(height))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')


def grid_fixture(mode='rounded', theme='light', seam=(216, 216, 216)):
    """Eight independent owned page identities, seven seams and complete probes."""
    gap, radius = (6, 12) if mode == 'rounded' else (1, 0)
    width, height = 320 + 3 * gap, 560 + 5 * gap
    pixels = bytearray(list(seam) * width * height)

    def paint(bounds, color):
        for y in range(math.floor(bounds['y']), math.ceil(bounds['y'] + bounds['height'])):
            for x in range(math.floor(bounds['x']), math.ceil(bounds['x'] + bounds['width'])):
                start = (y * width + x) * 3
                pixels[start:start + 3] = bytes(color)

    identities, panes, native, probes = {}, [], [], []

    def probe(kind, point, color, **extra):
        x, y = math.floor(point['x']), math.floor(point['y'])
        probes.append({'kind': kind, 'point': point, 'expectedRGB': list(color), 'x': x, 'y': y,
                       'actualRGBA': list(color) + [255], 'tolerance': 3, **extra})
        pixels[(y * width + x) * 3:(y * width + x) * 3 + 3] = bytes(color)

    for i in range(8):
        index, col, row = i + 1, i % 2, i // 2
        ident, pane_id = 'tab-' + str(index), 'p' + str(index)
        bounds = {'x': gap + col * (160 + gap), 'y': gap + row * (140 + gap), 'width': 160, 'height': 140}
        identity = {'id': ident, 'index': index, 'desk': 'unit-desk', 'webContentsId': 100 + index,
                    'url': 'http://127.0.0.1:31001/page/' + str(index) + '/', 'navigationEpoch': 1,
                    'identity': 'unit-' + str(index), 'timeOrigin': 1000 + index, 'ticks': 1,
                    'field': 'preserved-' + str(index) + '-данные', 'scrollX': 0, 'scrollY': 130 + index,
                    'cookie': 'mouse631_' + str(index) + '=unit-' + str(index)}
        identities[ident] = identity
        panes.append({'id': pane_id, 'tabId': ident, 'bounds': bounds, 'slot': bounds, 'radius': radius})
        native.append({'tabId': ident, 'index': index, 'desk': 'unit-desk', 'webContentsId': 100 + index,
                       'visible': True, 'parentVisible': True, 'cachedVisible': True, 'attached': True,
                       'bounds': bounds, 'viewBounds': bounds, 'parentBounds': None, 'actualBounds': bounds})
        paint(bounds, [243, 240, 232])
        for part, fraction in enumerate((.08, .56)):
            local = {'x': 160 * fraction, 'y': 78, 'width': 160 * .36, 'height': 34}
            color = [40 + (index * 47 + part * 101) % 160,
                     55 + (index * 71 + part * 37) % 150,
                     65 + (index * 29 + part * 83) % 140]
            paint({**local, 'x': bounds['x'] + local['x'], 'y': bounds['y'] + local['y']}, color)
            probe('page', {'x': bounds['x'] + local['x'] + local['width'] / 2,
                           'y': bounds['y'] + local['y'] + local['height'] / 2}, color,
                  tabId=ident, part=part, localBounds=local)
        for side in ('left', 'right'):
            probe('corner', {'x': bounds['x'] + (1.5 if side == 'left' else 158.5), 'y': bounds['y'] + 138.5},
                  seam if mode == 'rounded' else [243, 240, 232])
        if mode == 'rounded':
            for side in ('left', 'right'):
                probe('corner-neighbor', {'x': bounds['x'] + (-.5 if side == 'left' else 160.5), 'y': bounds['y'] + 138.5}, seam)
                probe('corner-neighbor', {'x': bounds['x'] + (1.5 if side == 'left' else 158.5), 'y': bounds['y'] + 140.5}, seam)
    dividers = [{'path': '', 'axis': 'x', 'bounds': {'x': gap + 160, 'y': gap, 'width': gap, 'height': 560 + 3 * gap}}]
    for col in range(2):
        for row in range(3):
            dividers.append({'path': str(col) + str(row), 'axis': 'y', 'bounds': {
                'x': gap + col * (160 + gap), 'y': gap + (row + 1) * 140 + row * gap, 'width': 160, 'height': gap}})
    for divider in dividers:
        b, axis = divider['bounds'], divider['axis']
        for fraction in (.08, .3, .7, .92):
            probe('seam', {'x': b['x'] + b['width'] * (.5 if axis == 'x' else fraction),
                           'y': b['y'] + b['height'] * (.5 if axis == 'y' else fraction)}, seam)
    name = 'mouse-638-palette-unit.png'
    state = {'appearance': {'paneMode': mode, 'whiteTone': 100}, 'theme': theme, 'gap': gap, 'radius': radius,
             'seam': '#' + ''.join(format(c, '02X') for c in seam), 'panes': panes, 'dividers': dividers}
    receipt = {'name': 'unit-only', 'state': state, 'native': native, 'identities': list(identities.values()), 'capture': name}
    dimensions = {'width': width, 'height': height}
    capture = {'filename': name, 'pixelSize': dimensions, 'displayFilename': name[:-4] + '-display.png',
               'screenPixelSize': dimensions, 'source': 'globalCapture.acquire(display)', 'kind': 'screen',
               'backend': 'unit-fixture-only', 'display': {'bounds': {'x': 0, 'y': 0, **dimensions}},
               'contentBounds': {'x': 0, 'y': 0, **dimensions}, 'cropPixels': {'x': 0, 'y': 0, **dimensions},
               'mapping': {'originX': 0, 'originY': 0, 'scaleX': 1, 'scaleY': 1}, 'probes': probes}
    files = {}

    def refresh():
        blob = encode_png(width, height, pixels)
        files[name] = files[capture['displayFilename']] = blob
        capture['sha256'] = capture['displaySha256'] = V.P.digest(blob)

    refresh()
    return {'files': files, 'receipt': receipt, 'capture': capture, 'identities': identities,
            'pixels': pixels, 'width': width, 'refresh': refresh}


def verify(fixture, **binding):
    return V.verify_grid(fixture['files'].__getitem__, fixture['receipt'],
                         {fixture['capture']['filename']: fixture['capture']}, fixture['identities'], **binding)


class Windows64RetainedPalette(unittest.TestCase):
    def test_actual_javascript_producers_and_production_appearance(self):
        desktop = Path(__file__).resolve().parents[1] / 'desktop'
        node = shutil.which('node')
        self.assertIsNotNone(node, 'The required JavaScript regression needs the configured Node runtime')
        result = subprocess.run([node, '--test', str(desktop / 'mouse-664-windows-retained-palette.test.cjs')],
                                cwd=desktop, capture_output=True, text=True, timeout=40)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_full_independent_png_chain_accepts_only_current_pixels_in_both_shapes(self):
        for mode in ('rounded', 'square'):
            for theme, seam in (('light', (216, 216, 216)), ('dark', (53, 67, 87))):
                with self.subTest(mode=mode, theme=theme):
                    result = verify(grid_fixture(mode, theme, seam), platform='win32', version='6.0.64')
                    self.assertEqual(result['pages'], 8)
                    self.assertEqual(result['nativePixelProbes'], 92 if mode == 'rounded' else 60)

    def test_old_light_token_fails_current_windows_even_with_self_consistent_old_png(self):
        with self.assertRaisesRegex(ValueError, 'grid seam'):
            verify(grid_fixture(seam=(199, 207, 223)), platform='win32', version='6.0.64')

    def test_reported_current_token_cannot_relabel_old_pixel_targets(self):
        fixture = grid_fixture(seam=(199, 207, 223))
        fixture['receipt']['state']['seam'] = '#D8D8D8'
        with self.assertRaisesRegex(ValueError, 'independent expected expectedRGB'):
            verify(fixture, platform='win32', version='6.0.64')

    def test_full_png_not_a_claimed_probe_decides_the_new_seam(self):
        fixture = grid_fixture()
        probe = next(p for p in fixture['capture']['probes'] if p['kind'] == 'seam')
        offset = (probe['y'] * fixture['width'] + probe['x']) * 3
        fixture['pixels'][offset:offset + 3] = bytes([199, 207, 223])
        probe['actualRGBA'] = [199, 207, 223, 255]
        fixture['refresh']()
        with self.assertRaisesRegex(ValueError, 'native pixels fail seam'):
            verify(fixture, platform='win32', version='6.0.64')

    def test_tolerance_and_probe_coordinates_remain_strict(self):
        for key, value in (('tolerance', 12), ('x', 1), ('actualRGBA', [199, 207, 223, 255])):
            fixture = grid_fixture()
            probe = next(p for p in fixture['capture']['probes'] if p['kind'] == 'seam')
            probe[key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                verify(fixture, platform='win32', version='6.0.64')

    def test_gap_radius_and_page_identity_gates_still_reject_changes(self):
        for change in (lambda f: f['receipt']['state'].update(gap=5),
                       lambda f: f['receipt']['state'].update(radius=11),
                       lambda f: f['receipt']['native'][0].update(webContentsId=999),
                       lambda f: f['capture']['probes'].pop()):
            fixture = grid_fixture()
            change(fixture)
            with self.assertRaises(ValueError):
                verify(fixture, platform='win32', version='6.0.64')

    def test_evidence_identity_not_the_python_host_selects_the_palette(self):
        for binding in ({}, {'platform': 'darwin', 'version': '6.0.64'},
                        {'platform': 'linux', 'version': '6.0.64'},
                        {'platform': 'win32', 'version': '6.0.56'},
                        {'platform': 'win32', 'version': '6.0.64-beta'}):
            with self.subTest(binding=binding):
                self.assertEqual(verify(grid_fixture(seam=(199, 207, 223)), **binding)['nativePixelProbes'], 92)
                with self.assertRaisesRegex(ValueError, 'grid seam'):
                    verify(grid_fixture(), **binding)


if __name__ == '__main__':
    unittest.main()
