"""Original Source14 failure replay; synthetic mask data is not native acceptance."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import struct
import tempfile
import unittest
import zlib

ROOT = Path(__file__).resolve().parents[1]
DIRECTORY = ROOT / 'docs/desktop/evidence/mouse665-source14-owner-clip'
spec = importlib.util.spec_from_file_location('fullscreen65_clip_test', Path(__file__).with_name('mouse665-fullscreen-evidence.py'))
E = importlib.util.module_from_spec(spec); spec.loader.exec_module(E)
C, P = E.C, E.P
RAW = json.loads((DIRECTORY / 'mouse665-fullscreen.json').read_text())
CAPTURE = RAW['captures'][-1]
MODEL = json.loads((ROOT / 'tools/fixtures/mouse665-native-clip-synthetic.json').read_text())


def geometry(model=None):
    value = model or MODEL; context = value['context']
    return C.geometry(value['pair'], context['pid'], context['contentBounds'], context['display'])


def synthetic_capture():
    """Unit-only model; never written over an actual Source14 receipt."""
    row = copy.deepcopy(CAPTURE)
    row['windowClip'] = copy.deepcopy(MODEL['pair'])
    match = row['shell']['match']
    match.update(accepted=True, reasons=[], windowClip=geometry())
    region = match['regions'][0]
    region.update(compared=38486, clipped=46, mismatched=0)
    region.pop('firstMismatch')
    row['attempts'] = [{'sequence': 1, 'elapsedMs': 10, 'accepted': True,
                        'windowClip': copy.deepcopy(row['windowClip']), 'match': copy.deepcopy(match)}]
    return row


def verify(row, directory=DIRECTORY):
    return E.verify_capture(directory, row, RAW['pid'], 'thirteen-light', shell_label='.toolbar')


def encoded(image):
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))
    width, height, channels = (image[key] for key in ('width', 'height', 'channels'))
    stride = width * channels
    rows = b''.join(b'\0' + image['pixels'][y * stride:(y + 1) * stride] for y in range(height))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2 if channels == 3 else 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))


def changed_png(directory, name, x, y):
    image = P.decode_png((directory / name).read_bytes())
    pixels = bytearray(image['pixels']); pixels[(y * image['width'] + x) * image['channels']] ^= 128
    image['pixels'] = pixels
    raw = encoded(image); (directory / name).write_bytes(raw)
    return hashlib.sha256(raw).hexdigest()


class NativeWindowClip(unittest.TestCase):
    def test_original_source14_bytes_and_rejection_are_retained(self):
        hashes = {
            'mouse665-fullscreen.json': 'a1b8eb89181bdd1b26f81d2adc3d3e3c940341c11e284fd3bf8f188d312f01ff',
            'owner-write-failure.json': 'cb1f8b423444fd11ef794c819cd51fa314d7868d35593880e481c25383081073',
            'mouse665-fullscreen-thirteen-light.png': '654a3db0fa91daaefe869f4695347e49f9a08e774eaab19a1ae23aab070bbe3d',
            'mouse665-fullscreen-thirteen-light-display.png': 'd0c460cb03f6ca02f86d06cb5916d4a92e63d749cd083620701446e46a772adb',
            'mouse665-fullscreen-thirteen-light-shell.png': '9f618aa229fbbf1eb7cf3a89c347c2e56b1f6af5ec64652c2caf499cd674c20a',
        }
        for name, digest in hashes.items(): self.assertEqual(hashlib.sha256((DIRECTORY / name).read_bytes()).hexdigest(), digest)
        self.assertIs(RAW['passed'], False)
        self.assertNotIn('windowClip', CAPTURE)
        self.assertIs(MODEL['actualNativeObservation'], False)
        self.assertEqual(RAW['source'], {'sha': '0852c806a29cb039fbd018058efd0ae15647c0e5', 'runId': '48002259008', 'attempt': '1'})
        self.assertEqual(len(CAPTURE['attempts']), 10)
        self.assertTrue(all(row['accepted'] is False and row['match']['regions'][0]['mismatched'] == 46 for row in CAPTURE['attempts']))
        with self.assertRaisesRegex(ValueError, 'acquisition interval'): verify(CAPTURE)

    def test_independent_original_pixels_have_exactly_the46_partial_corner_footprints(self):
        native = P.decode_png((DIRECTORY / CAPTURE['filename']).read_bytes())
        reference = P.decode_png((DIRECTORY / CAPTURE['shell']['filename']).read_bytes())
        mismatches, clipped, compared = set(), set(), 0
        mask = geometry()
        for y in range(1, 39):
            for x in range(1, 1015):
                if not P.close_rgba(P.pixel(reference, x, y), P.pixel(native, x, y), 2): mismatches.add((x, y))
                if C.fully_visible(mask, x, y, 1, 1, (x, y), CAPTURE['mapping']): compared += 1
                else: clipped.add((x, y))
        expected = {(side, y) for y, maximum in ((1, 7), (2, 5), (3, 4), (4, 3), (5, 2), (6, 1), (7, 1))
                    for x in range(1, maximum + 1) for side in (x, 1015 - x)}
        self.assertEqual(len(expected), 46)
        self.assertEqual(mismatches, expected)
        self.assertEqual(clipped, expected)
        self.assertEqual(compared, 38486)
        verify(synthetic_capture())

    def test_geometry_refuses_foreign_or_unsupported_native_observations(self):
        mutations = [('pid', 1), ('windowNumber', 0), ('displayId', 2), ('backingScaleFactor', 2), ('layerContentsScale', 2),
                     ('cornerRadius', 13), ('cornerRadius', 0), ('cornerCurve', 'continuous'), ('maskedCorners', 3),
                     ('masksToBounds', False), ('hasAdditionalMask', True), ('visible', False), ('appActive', False),
                     ('keyWindow', False), ('miniaturized', True), ('layerHidden', True), ('layerOpacity', .5),
                     ('layerAnchorPointZ', 1), ('layerZPosition', 1), ('animationCount', 1)]
        for field, new in mutations:
            with self.subTest(field=field, new=new):
                model = copy.deepcopy(MODEL)
                for key in ('before', 'after'): model['pair'][key][field] = new
                with self.assertRaises(ValueError): geometry(model)
        mutations = [lambda s: s['rootBounds'].__setitem__('x', 1), lambda s: s['rootInContent'].__setitem__('width', 1015),
                     lambda s: s['layerBounds'].__setitem__('height', 668), lambda s: s['layerFrame'].__setitem__('x', 1),
                     lambda s: s['layerPosition'].__setitem__('x', 509), lambda s: s['layerAnchorPoint'].__setitem__('x', .4),
                     lambda s: s['rootToContent']['unitX'].__setitem__('x', 2), lambda s: s['transform'].__setitem__(12, 1),
                     lambda s: s['sublayerTransform'].__setitem__(0, .5), lambda s: s['contentBounds'].__setitem__('x', 5),
                     lambda s: s['displayBounds'].__setitem__('width', 1023)]
        for mutate in mutations:
            model = copy.deepcopy(MODEL)
            for key in ('before', 'after'): mutate(model['pair'][key])
            with self.assertRaises(ValueError): geometry(model)

    def test_boolean_and_float_integer_aliases_cannot_satisfy_native_identifiers(self):
        for key, value in (('schema', True), ('pid', float(RAW['pid'])), ('windowNumber', 210.0), ('displayId', True),
                           ('maskedCorners', 15.0), ('animationCount', False), ('cornerRadius', True),
                           ('backingScaleFactor', True), ('layerContentsScale', True), ('layerOpacity', True),
                           ('rootFlipped', 0), ('layerGeometryFlipped', 0)):
            with self.subTest(key=key):
                model = copy.deepcopy(MODEL)
                for which in ('before', 'after'): model['pair'][which][key] = value
                with self.assertRaises(ValueError): geometry(model)
        for mutate in (lambda s: s['rootBounds'].__setitem__('x', False), lambda s: s['transform'].__setitem__(0, True),
                       lambda s: s['layerAnchorPoint'].__setitem__('x', False), lambda s: s['rootToContent']['origin'].__setitem__('x', False)):
            model = copy.deepcopy(MODEL)
            for key in ('before', 'after'): mutate(model['pair'][key])
            with self.assertRaises(ValueError): geometry(model)

    def test_acquisition_must_be_bracketed_by_the_same_real_mask(self):
        for mutate in (lambda p: p['after'].__setitem__('windowNumber', 211), lambda p: p['after']['rootFrame'].__setitem__('x', 1),
                       lambda p: p['before'].__setitem__('observedAt', 1004), lambda p: p['after'].__setitem__('observedAt', 1002),
                       lambda p: p.__setitem__('startedAt', 1002), lambda p: p.__setitem__('completedAt', 1003),
                       lambda p: p.__setitem__('acquisitionCompletedAt', 1001), lambda p: p.pop('before')):
            model = copy.deepcopy(MODEL); mutate(model['pair'])
            with self.assertRaises(ValueError): geometry(model)
        row = synthetic_capture(); row['attempts'][-1]['windowClip']['before']['pid'] += 1
        with self.assertRaises(ValueError): verify(row)

    def test_context_identifiers_and_display_scale_reject_boolean_aliases(self):
        for field, value in (('id', True), ('scaleFactor', True)):
            model = copy.deepcopy(MODEL); model['context']['display'][field] = value
            with self.assertRaises(ValueError): geometry(model)
        model = copy.deepcopy(MODEL); model['context']['pid'] = True
        for key in ('before', 'after'): model['pair'][key]['pid'] = 1
        with self.assertRaises(ValueError): geometry(model)

    def test_reported_pixel_counts_and_geometry_are_independently_checked(self):
        for field, value in (('clipped', 47), ('clipped', 46.0), ('compared', 38485), ('mismatched', False)):
            row = synthetic_capture(); row['shell']['match']['regions'][0][field] = value
            row['attempts'][-1]['match'] = copy.deepcopy(row['shell']['match'])
            with self.subTest(field=field, value=value), self.assertRaises(ValueError): verify(row)
        row = synthetic_capture(); row['shell']['match']['windowClip']['radius'] = 13
        row['attempts'][-1]['match'] = copy.deepcopy(row['shell']['match'])
        with self.assertRaises(ValueError): verify(row)

    def test_zero_radius_fullscreen_cannot_exclude_any_original_corner_pixels(self):
        model = copy.deepcopy(MODEL)
        for key in ('before', 'after'): model['pair'][key].update(fullscreen=True, cornerRadius=0)
        mask = geometry(model)
        for x, y in ((0, 0), (1015, 0), (0, 668), (1015, 668)):
            self.assertTrue(C.fully_visible(mask, x, y, 1, 1, (x, y), CAPTURE['mapping']))
        row = synthetic_capture(); row['windowClip'] = model['pair']; row['attempts'][-1]['windowClip'] = copy.deepcopy(model['pair'])
        with self.assertRaisesRegex(ValueError, 'actual OS pixels'): verify(row)

    def test_actual_and_reference_footprints_both_constrain_fractional_native_mapping(self):
        mask = geometry(); mapping = {'originX': 0, 'originY': 0, 'scaleX': 1, 'scaleY': 1}
        self.assertTrue(C.fully_visible(mask, 6, 2, 1, 1, (6, 2), mapping))
        self.assertFalse(C.fully_visible(mask, 6, 2, 1, 1, (6, 2), {**mapping, 'originX': .49, 'originY': .49}))
        retina = {**mapping, 'scaleX': 2, 'scaleY': 2}
        self.assertTrue(C.fully_visible(mask, 15, 2, 2, 2, (15, 2), retina))
        self.assertFalse(C.fully_visible(mask, 14, 2, 2, 2, (14, 2), retina))
        model = copy.deepcopy(MODEL); model['context']['display']['scaleFactor'] = 2
        for key in ('before', 'after'): model['pair'][key].update(backingScaleFactor=2, layerContentsScale=2)
        self.assertEqual(geometry(model)['backingScaleFactor'], 2)
        row = synthetic_capture(); row['windowClip'] = model['pair']; row['display']['scaleFactor'] = 2
        row['attempts'][-1]['windowClip'] = copy.deepcopy(model['pair'])
        with self.assertRaisesRegex(ValueError, 'pixel scale'): verify(row)

    def test_modified_png_is_refused_even_when_its_hash_or_whole_display_crop_is_updated(self):
        for coordinated in ('none', 'crop-hash', 'display-and-crop'):
            with self.subTest(coordinated=coordinated), tempfile.TemporaryDirectory() as temporary:
                directory = Path(temporary)
                for name in (CAPTURE['filename'], CAPTURE['displayFilename'], CAPTURE['shell']['filename']): shutil.copyfile(DIRECTORY / name, directory / name)
                row = synthetic_capture(); digest = changed_png(directory, row['filename'], 8, 1)
                if coordinated != 'none': row['sha256'] = digest
                if coordinated == 'display-and-crop':
                    row['displaySha256'] = changed_png(directory, row['displayFilename'], row['cropPixels']['x'] + 8, row['cropPixels']['y'] + 1)
                with self.assertRaisesRegex(ValueError, 'PNG bytes|unscaled display crop|actual OS pixels'): verify(row, directory)

    def test_shell_png_and_theme_cannot_be_substituted(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            for name in (CAPTURE['filename'], CAPTURE['displayFilename'], CAPTURE['shell']['filename']): shutil.copyfile(DIRECTORY / name, directory / name)
            row = synthetic_capture(); row['shell']['sha256'] = changed_png(directory, row['shell']['filename'], 510, 20)
            with self.assertRaisesRegex(ValueError, 'actual OS pixels'): verify(row, directory)
        row = synthetic_capture(); row['shell']['background']['bounds'] = {'x': 0, 'y': 0, 'width': 20, 'height': 20}
        with self.assertRaisesRegex(ValueError, 'theme witness intersects'): verify(row)


if __name__ == '__main__': unittest.main()
