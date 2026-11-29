"""Raw synthetic CI pixels and causal rejections; never native acceptance."""
import base64
import copy
import importlib.util
import json
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('mouse646_static_theme', Path(__file__).with_name('mouse-643-polish-acceptance.py'))
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)
SAMPLES = json.loads((Path(__file__).parent / 'fixtures/mouse646-settings-heading.json').read_text())['samples']


def fixture(sample):
    # Deliberately synthetic local coordinates: the original failing receipt
    # measured the old toolbar. These observed, unscaled heading crops test
    # actual font/compositor pixels without inventing a native DOM receipt.
    reference = base64.b64decode(sample['reference']['png'])
    native = base64.b64decode(sample['native']['png'])
    assert R.sha(reference) == sample['reference']['sha256']
    assert R.sha(native) == sample['native']['sha256']
    decoded, actual = R.P.decode_png(reference), R.P.decode_png(native)
    width, height = decoded['width'], decoded['height']
    box = {'x': 0, 'y': 0, 'width': width, 'height': height}
    color = sample['color']
    solid = sum(R.P.close_rgba(R.P.pixel(decoded, x, y), (*color, 255), 2)
                for y in range(height) for x in range(width))
    css = 'rgb(' + ', '.join(map(str, color)) + ')'
    row = {'label': 'current settings heading', 'bounds': box,
           'compared': (width - 2) * (height - 2), 'mismatched': 0,
           'referenceColors': 3, 'nativeColors': 3}
    match = {'accepted': True, 'reasons': [], 'tolerance': 2, 'regions': [row],
             'theme': {'bounds': box, 'css': css, 'rgb': color, 'referencePixels': solid,
                       'mismatched': 0, 'minimum': max(16, (width * height + 15) // 16)}}
    name = 'mouse-643-settings-heading-' + sample['platform'] + '-shell-reference.png'
    capture = {'filename': name.replace('-shell-reference', ''), 'contentBounds': box,
               'mapping': {'originX': 0, 'originY': 0, 'scaleX': 1, 'scaleY': 1},
               'attempts': [{'accepted': True, 'shellMatch': match}],
               'shell': {'filename': name, 'sha256': R.sha(reference),
                         'pixelSize': {'width': width, 'height': height}, 'match': match,
                         'background': {'paint': 'foreground', 'source': 'computed opaque settings heading',
                                        'selector': '#settings-dialog > header strong', 'theme': 'light',
                                        'inset': 0, 'elementBounds': box, 'bounds': box, 'css': css, 'rgb': color}}}
    return capture, {name: reference}, actual


class SettingsHeadingTests(unittest.TestCase):
    def test_native_windows_font_range_can_overhang_the_inline_line_box_by_one(self):
        # Exact actual values from source ec6a4d0c, artifact15306938647:
        # mouse-645-ui.json account-light capture background (also dark/narrow).
        background = {'elementBounds': {'x': 516, 'y': 75.671875, 'width': 616, 'height': 25.640625},
                      'bounds': {'x': 516, 'y': 74.671875, 'width': 96.125, 'height': 26}}
        viewport = {'x': 4, 'y': 4, 'width': 1200, 'height': 820}
        self.assertEqual(R.settings_heading_geometry(background, viewport), (background['bounds'], viewport))
        mutations = (
            lambda b: b['bounds'].__setitem__('y', 74.65),
            lambda b: b['bounds'].__setitem__('x', 515),
            lambda b: b['bounds'].__setitem__('height', 30),
            lambda b: b['elementBounds'].__setitem__('height', 26),
            lambda b: b['bounds'].__setitem__('y', -1),
            lambda b: b['elementBounds'].__setitem__('width', 1200),
        )
        for mutate in mutations:
            value = copy.deepcopy(background)
            mutate(value)
            with self.subTest(mutation=mutate), self.assertRaises(ValueError):
                R.settings_heading_geometry(value, viewport)
        for key in ('elementBounds', 'bounds'):
            for height in (0, float('nan'), float('inf')):
                value = copy.deepcopy(background)
                value[key]['height'] = height
                with self.subTest(box=key, height=height), self.assertRaises(ValueError):
                    R.settings_heading_geometry(value, viewport)

    def test_original_macos_and_windows_font_pixels_support_current_theme(self):
        for sample, count in zip(SAMPLES, (439, 349)):
            with self.subTest(platform=sample['platform']):
                capture, files, actual = fixture(sample)
                self.assertEqual(capture['shell']['match']['theme']['referencePixels'], count)
                R.settings_heading(files.__getitem__, capture, actual, required=True)

    def test_existing_unblurred_opaque_control_contract_is_unchanged(self):
        R.settings_heading(None, {'shell': {'background': {'source': 'computed opaque toolbar button'}}}, None)

    def test_requires_exact_current_css_and_actual_range_provenance(self):
        for mutate in (
            lambda c: c['shell']['background'].pop('paint'),
            lambda c: c['shell']['background'].__setitem__('selector', '.toolbar>#new-tab'),
            lambda c: c['shell']['background'].__setitem__('source', 'estimated glass color'),
            lambda c: c['shell']['background'].__setitem__('inset', 4),
            lambda c: c['shell']['background'].__setitem__('theme', 'unknown'),
            lambda c: c['shell']['background'].__setitem__('css', 'rgb(28, 38, 56)'),
            lambda c: c['shell']['background'].__setitem__('elementBounds', {'x': 1, 'y': 0, 'width': 99, 'height': 27}),
            lambda c: c['shell']['match']['theme'].__setitem__('minimum', 16),
            lambda c: c['shell']['match']['theme'].__setitem__('referencePixels', 1),
            lambda c: c['shell']['match']['regions'][0].__setitem__('label', 'other heading'),
            lambda c: c['shell']['match']['regions'][0].__setitem__('compared', 1),
            lambda c: c['shell']['match'].__setitem__('tolerance', 3),
            lambda c: c['attempts'][-1].__setitem__('shellMatch', {}),
        ):
            capture, files, actual = fixture(SAMPLES[0])
            mutate(capture)
            with self.subTest(mutation=mutate), self.assertRaises(ValueError):
                R.settings_heading(files.__getitem__, capture, actual, required=True)

    def test_current_glyph_and_non_glyph_pixels_cannot_be_stale_by_three(self):
        for sample in SAMPLES:
            for glyph in (False, True):
                capture, files, actual = fixture(sample)
                color = (*sample['color'], 255)
                found = next((x, y) for y in range(actual['height']) for x in range(actual['width'])
                             if R.P.close_rgba(R.P.pixel(actual, x, y), color, 2) is glyph)
                offset = (found[1] * actual['width'] + found[0]) * actual['channels']
                actual['pixels'][offset] += 3
                with self.subTest(platform=sample['platform'], glyph=glyph), self.assertRaises(ValueError):
                    R.settings_heading(files.__getitem__, capture, actual, required=True)

    def test_current_css_color_must_have_actual_solid_pixels_in_reference(self):
        capture, files, actual = fixture(SAMPLES[0])
        capture['shell']['background'].update(css='rgb(255, 255, 255)', rgb=[255, 255, 255])
        with self.assertRaisesRegex(ValueError, 'not painted enough opaque glyph'):
            R.settings_heading(files.__getitem__, capture, actual, required=True)


if __name__ == '__main__':
    unittest.main()
