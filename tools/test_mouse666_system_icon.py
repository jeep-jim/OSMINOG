"""Negative contracts for real native icon receipts; no Mac result is simulated."""
import copy
import base64
import hashlib
import importlib.util
import json
from pathlib import Path
import unittest
import zlib

spec = importlib.util.spec_from_file_location('system_icon666', Path(__file__).with_name('mouse666-system-icon-evidence.py'))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)


def pixels(size, *, colored=False, empty=False, shifted=False):
    result = bytearray()
    for y in range(size):
        for x in range(size):
            dark = .25 * size <= x < .65 * size and .2 * size <= y < .8 * size
            if shifted:
                dark = .5 * size <= x < .9 * size and .2 * size <= y < .8 * size
            result.extend((85, 212, 143, 255) if dark and colored else (0, 0, 0, 255) if dark and not empty else (241, 241, 241, 255))
    return bytes(result)


def head_pixels(size, *, scale=1, horizontal=1, shift=0, shape='mouse'):
    head = json.loads((Path(__file__).resolve().parents[1] / 'desktop/mouse/mouse-head.json').read_text())['pixels']
    result = bytearray()
    side = size * .68 * scale
    for y in range(size):
        for x in range(size):
            gx = (x + .5 - size / 2 - shift) * 19 / (side * horizontal) + 9.5
            gy = (y + .5 - size / 2) * 19 / side + 8.5
            dark = 0 <= gx < 19 and 0 <= gy < 17 and head[int(gy)][int(gx)] == '1'
            if shape == 'document':
                dark = 1 <= gx < 18 and 0 <= gy < 17 and (gx < 3 or gx >= 16 or gy < 2 or gy >= 15)
            elif shape == 'circle':
                dark = (gx - 9.5) ** 2 + (gy - 8.5) ** 2 < 8 ** 2
            result.extend((85, 212, 143, 255) if dark and shape == 'colored' else (0, 0, 0, 255) if dark else (241, 241, 241, 255))
    return bytes(result)


def fixture():
    files = {}
    def store(name, data):
        files[name] = data
        return {'file': name, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
    def raster(name, size):
        return {'size': size, 'rgba': store(name + '.rgba', pixels(size)), 'png': store(name + '.png', b'\x89PNG\r\n\x1a\nfixture')}
    observed = dict(schema=1, ok=True, readOnly=True, method='NSWorkspace.iconForFile+NSRunningApplication.icon',
                    pid=321, bundleId=reader.APP_ID, version='6.0.66', iconFile=reader.ICON,
                    bundles=[], references=[], images=[])
    for name, (file, suffix) in reader.HELPERS.items():
        observed['bundles'].append(dict(name=name, relativePath='Contents/Frameworks/' + file if file else '',
                                       bundleId=reader.APP_ID + suffix, iconFile=reader.ICON, bytes=100, sha256='a' * 64))
        for size in reader.SIZES:
            observed['images'].append(dict(kind='workspace', bundle=name, **raster(f'workspace-{name}-{size}', size)))
    for size in reader.SIZES:
        observed['references'].append(raster(f'reference-{size}', size))
        observed['images'].append(dict(kind='running', bundle='main', **raster(f'running-{size}', size)))
    registration = dict(pid=321, version='6.0.66', attempted=True, registered=True, status=0,
                        bundleId=reader.APP_ID, iconFile=reader.ICON, method='LSRegisterURL', asynchronous=True)
    binding = dict(registration=registration, codesignVerified=True, native=store('native.json', json.dumps(observed).encode()))
    return files, observed, binding, store


class SystemIcons(unittest.TestCase):
    def test_native_geometry_rejects_legacy_blank_and_different_icons(self):
        for size in reader.SIZES:
            reference = pixels(size)
            self.assertEqual(reader.compare(reference, reference, size)['overlap'], 1)
            for changed in (pixels(size, colored=True), pixels(size, empty=True), pixels(size, shifted=True), reference[:-4]):
                with self.subTest(size=size), self.assertRaises(ValueError):
                    reader.compare(reference, changed, size)

    def test_uniform_system_inset_keeps_strict_colour_shape_and_placement_checks(self):
        size = 128
        reference = head_pixels(size)
        for scale in (.90, .93, .95):
            proof = reader.compare(reference, head_pixels(size, scale=scale), size)
            self.assertGreaterEqual(proof['overlap'], .78)
            self.assertLess(proof['rawOverlap'], .78)
            self.assertEqual(proof['normalization']['method'], 'bounded-centered-uniform-rgba-resize')
        for changed in (head_pixels(size, shape='colored'), head_pixels(size, shape='document'),
                        head_pixels(size, shape='circle'), head_pixels(size, horizontal=.65),
                        head_pixels(size, scale=.5), head_pixels(size, shift=size * .2)):
            with self.subTest(changed=hashlib.sha256(changed).hexdigest()), self.assertRaises(ValueError):
                reader.compare(reference, changed, size)

    def test_recorded_low_resolution_frames_resize_rgba_before_thresholding(self):
        # Original Source9 frames from the failed scale-guard receipt. This
        # reader regression does not claim that the source run passed CI.
        fixture = json.loads((Path(__file__).parent / 'fixtures/mouse666-system-icon-quantization.json').read_text())
        expected = {16: (10, 6, 9), 32: (22, 50, 58)}
        for case in fixture['cases']:
            size = case['size']
            def raw(key):
                item = case[key]
                data = zlib.decompress(base64.b64decode(item['rgba'], validate=True))
                self.assertEqual(len(data), size * size * 4)
                self.assertEqual(hashlib.sha256(data).hexdigest(), item['sha256'])
                return data
            reference, actual = raw('reference'), raw('actual')
            proof = reader.compare(reference, actual, size)
            self.assertEqual((proof['normalization']['renderedSize'], proof['intersection'], proof['union']), expected[size])
            self.assertEqual(proof['colored'], 0)
            negatives = [(shape, head_pixels(size, shape=shape)) for shape in ('colored', 'document', 'circle')]
            negatives += [('stretched', head_pixels(size, horizontal=.65)),
                          ('shifted', head_pixels(size, shift=size * .2)), ('tiny', head_pixels(size, scale=.5))]
            for name, changed in negatives:
                with self.subTest(size=size, shape=name), self.assertRaises(ValueError):
                    reader.compare(reference, changed, size)

    def test_complete_join_reads_all_five_bundles_and_running_process(self):
        files, _, binding, _ = fixture()
        proof = reader.verify(binding, 321, files.__getitem__)
        self.assertEqual(proof['bundles'], 5)
        self.assertEqual(len(proof['comparisons']), 18)
        for pid in (True, 0, 322):
            with self.assertRaises(ValueError):
                reader.verify(binding, pid, files.__getitem__)
        for patch in ({'registered': False}, {'status': True}, {'iconFile': 'icon.icns'}, {'asynchronous': False}):
            changed = copy.deepcopy(binding)
            changed['registration'].update(patch)
            with self.assertRaises(ValueError):
                reader.verify(changed, 321, files.__getitem__)
        changed = copy.deepcopy(binding); changed['codesignVerified'] = False
        with self.assertRaises(ValueError):
            reader.verify(changed, 321, files.__getitem__)

    def test_missing_helper_or_running_observation_and_changed_pixels_fail(self):
        files, original, binding, store = fixture()
        variations = []
        changed = copy.deepcopy(original); changed['bundles'].pop(); variations.append(changed)
        changed = copy.deepcopy(original); changed['bundles'][1]['sha256'] = 'b' * 64; variations.append(changed)
        changed = copy.deepcopy(original); changed['bundles'][2]['bundleId'] = 'new.id'; variations.append(changed)
        changed = copy.deepcopy(original); changed['images'][-1] = changed['images'][0]; variations.append(changed)
        changed = copy.deepcopy(original); changed['pid'] = 322; variations.append(changed)
        changed = copy.deepcopy(original); changed['readOnly'] = False; variations.append(changed)
        for changed in variations:
            value = {**binding, 'native': store('native.json', json.dumps(changed).encode())}
            with self.assertRaises(ValueError):
                reader.verify(value, 321, files.__getitem__)
        binding['native'] = store('native.json', json.dumps(original).encode())
        files['running-16.rgba'] = pixels(16, colored=True)
        with self.assertRaisesRegex(ValueError, 'bytes changed'):
            reader.verify(binding, 321, files.__getitem__)


if __name__ == '__main__':
    unittest.main()
