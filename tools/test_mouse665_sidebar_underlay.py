"""Original failed pixels plus explicitly synthetic missing-proof unit data.

Nothing in this file is an installed run. The Source16/17/18 raw receipts and PNGs are
never rewritten; only temporary unit directories contain the model's new PNGs.
"""
import copy
import importlib.util
import json
import math
from pathlib import Path
import shutil
import struct
import tempfile
import unittest
import zlib

ROOT = Path(__file__).resolve().parents[1]
DIRECTORY = ROOT / 'docs/desktop/evidence/mouse665-source16-sidebar-alpha'
spec = importlib.util.spec_from_file_location('sidebar65_test', Path(__file__).with_name('mouse665-fullscreen-evidence.py'))
F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F)
U, E, P, C = F.U, F.E, F.P, F.C
RAW = json.loads((DIRECTORY / 'mouse665-fullscreen.json').read_text())
CAPTURE = RAW['captures'][-1]
MODEL = json.loads((ROOT / 'tools/fixtures/mouse665-sidebar-underlay-synthetic.json').read_text())


def encoded(image):
    def chunk(kind, data): return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))
    width, height, channels = (image[k] for k in ('width', 'height', 'channels')); stride = width * channels
    rows = b''.join(b'\0' + image['pixels'][y * stride:(y + 1) * stride] for y in range(height))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2 if channels == 3 else 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))


def solid(width, height, rgba=(243, 240, 232, 255)):
    return {'width': width, 'height': height, 'channels': 4, 'pixels': bytearray(rgba) * width * height}


def paint(image, x, y, rgba):
    at = (y * image['width'] + x) * 4; image['pixels'][at:at + 4] = bytes(rgba)


def write_png(directory, name, image):
    raw = encoded(image); (directory / name).write_bytes(raw)
    return {'filename': name, 'sha256': E.sha(raw), 'width': image['width'], 'height': image['height'],
            'encoding': U.ENCODING, 'bitmapSha256': U.bitmap_sha(image)}


def shifted(pair, delta):
    result = copy.deepcopy(pair)
    for key in ('startedAt', 'completedAt', 'acquisitionStartedAt', 'acquisitionCompletedAt'): result[key] += delta
    for key in ('before', 'after'): result[key]['observedAt'] += delta
    return result


def synthetic_fixture(directory):
    """Make a unit model, explicitly NOT an actual missing Source16 readback."""
    capture = copy.deepcopy(CAPTURE); snapshot = copy.deepcopy(MODEL['snapshot']); opened = RAW['sidebar']['openInput']['at']
    for name in (capture['filename'], capture['displayFilename'], capture['shell']['filename']): shutil.copyfile(DIRECTORY / name, directory / name)
    reference = P.decode_png((directory / capture['shell']['filename']).read_bytes()); scale = capture['mapping']['scaleX']
    clip = C.geometry(capture['windowClip'], capture['pid'], capture['contentBounds'], capture['display']); region = capture['shell']['regions'][0]['bounds']
    samples = []
    for y in range(region['y'] + 1, region['y'] + region['height'] - 1):
        for x in range(region['x'] + 1, region['x'] + region['width'] - 1):
            if P.pixel(reference, x, y)[3] < 255: samples.append({'x': x, 'y': y, 'actual': {'x': x, 'y': y}, 'owner': U.sample_owner(snapshot, x, y, scale)})
    frame = solid(capture['pixelSize']['width'], capture['pixelSize']['height']); guests = {}
    for tab in dict.fromkeys(s['owner']['tabId'] for s in samples):
        page = next(p for p in snapshot['pages'] if p['tabId'] == tab); bounds = page['native']['actualBounds']; guest = solid(bounds['width'], bounds['height'])
        for corner in page['document']['corners']:
            color = MODEL['colors'][corner['index']] + [255]; b = corner['bounds']
            for y in range(b['y'], b['y'] + b['height']):
                for x in range(b['x'], b['x'] + b['width']): paint(guest, x, y, color); paint(frame, bounds['x'] + x, bounds['y'] + y, color)
        guests[tab] = (page, guest)
    full = solid(capture['screenPixelSize']['width'], capture['screenPixelSize']['height']); crop = capture['cropPixels']
    for y in range(frame['height']):
        at = ((y + crop['y']) * full['width'] + crop['x']) * 4; full['pixels'][at:at + frame['width'] * 4] = frame['pixels'][y * frame['width'] * 4:(y + 1) * frame['width'] * 4]
    frame_row = write_png(directory, 'mouse665-fullscreen-sidebar-underlay.png', frame)
    display_row = write_png(directory, 'mouse665-fullscreen-sidebar-underlay-display.png', full)
    pair = shifted(capture['windowClip'], opened - 50 - capture['windowClip']['completedAt'])
    before = copy.deepcopy(snapshot); before['observedAt'] = pair['startedAt'] - 10
    after = copy.deepcopy(snapshot); after['observedAt'] = pair['completedAt'] + 10
    original = {**frame_row, 'schema': U.SCHEMA, 'source': 'globalCapture.acquire(display)', 'kind': 'screen', 'backend': 'ScreenCaptureKit', 'pid': capture['pid'],
                'startedAt': pair['startedAt'] - 20, 'completedAt': pair['completedAt'] + 20, 'before': before, 'after': after, 'windowClip': pair,
                'display': {k: capture['display'][k] for k in ('id', 'bounds', 'scaleFactor')}, 'displayFilename': display_row['filename'], 'displaySha256': display_row['sha256'],
                **{k: capture[k] for k in ('contentBounds', 'screenPixelSize', 'pixelSize', 'mapping', 'cropPixels')}}
    original.pop('width'); original.pop('height')
    phases = {}
    for phase in ('before', 'after'):
        start = capture['windowClip']['acquisitionStartedAt'] - 40 if phase == 'before' else capture['windowClip']['completedAt'] + 5
        b = copy.deepcopy(snapshot); b['panel'] = {'open': True, 'hidden': False}; b['observedAt'] = start + 5
        a = copy.deepcopy(b); a['observedAt'] = start + 25
        images = []
        for tab, (page, guest) in guests.items():
            name = 'mouse665-fullscreen-sidebar-underlay-attempt-1-page-' + str(page['index']) + '-' + phase + '.png'
            images.append({**write_png(directory, name, guest), 'page': page, 'source': 'capturePage', 'startedAt': start + 10, 'completedAt': start + 20})
        phases[phase] = {'phase': phase, 'sequence': 1, 'startedAt': start, 'completedAt': start + 30, 'before': b, 'after': a, 'images': images}
    proof = {'schema': U.SCHEMA, 'encoding': U.ENCODING, 'original': original, 'referenceBitmapSha256': U.bitmap_sha(reference), 'samples': samples, **phases}
    capture['underlay'] = proof; match = capture['shell']['match']; match.update(accepted=True, reasons=[])
    match['regions'][0]['mismatched'] = 0; match['regions'][0].pop('firstMismatch')
    match['composition'] = {'schema': U.SCHEMA, 'encoding': U.ENCODING, 'pixels': len(samples), 'underlaySha256': original['sha256']}
    capture['attempts'] = [{'sequence': 1, 'elapsedMs': 100, 'accepted': True, 'windowClip': capture['windowClip'], 'match': copy.deepcopy(match)}]
    return capture


class SidebarCurrentUnderlay(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temporary = tempfile.TemporaryDirectory(prefix='mouse65-sidebar-unit-'); cls.directory = Path(cls.temporary.name)
        cls.capture = synthetic_fixture(cls.directory)

    @classmethod
    def tearDownClass(cls): cls.temporary.cleanup()

    def verify(self, capture=None, directory=None):
        return F.verify_capture(directory or self.directory, capture or self.capture, RAW['pid'], 'sidebar-preview', shell_label='#room-tabs-panel', preview=RAW['sidebar']['preview'])

    def test_original_source16_bytes_and_failure_stay_original(self):
        manifest = json.loads((DIRECTORY / 'original-archive-manifest.json').read_text())
        self.assertEqual(manifest['artifact']['sha256'], 'fab6e83e705034a1704bcbf53efc8ba782cd259e1f823b1b6c2e8c09557d2f45')
        for value in manifest['retained']:
            raw = (DIRECTORY / value['filename']).read_bytes(); self.assertEqual(len(raw), value['size']); self.assertEqual(E.sha(raw), value['sha256'])
        self.assertIs(MODEL['actualNativeObservation'], False); self.assertIs(RAW['passed'], False); self.assertNotIn('underlay', CAPTURE)
        self.assertEqual(len(CAPTURE['attempts']), 10); self.assertTrue(all(a['accepted'] is False and a['match']['regions'][0]['mismatched'] == 84 for a in CAPTURE['attempts']))
        mismatch = CAPTURE['shell']['match']['regions'][0]['firstMismatch']; reference = P.decode_png((DIRECTORY / CAPTURE['shell']['filename']).read_bytes())
        decoded = P.pixel(reference, mismatch['reference']['x'], mismatch['reference']['y'])
        self.assertEqual(decoded, [47, 54, 65, 184]); self.assertEqual(mismatch['referenceRGBA'], [34, 39, 47, 184]); self.assertEqual(U.premultiply(decoded), mismatch['referenceRGBA'])
        with self.assertRaisesRegex(ValueError, 'bounded attempts'): self.verify(CAPTURE, DIRECTORY)
        clip = C.geometry(CAPTURE['windowClip'], RAW['pid'], CAPTURE['contentBounds'], CAPTURE['display'])
        native = P.decode_png((DIRECTORY / CAPTURE['filename']).read_bytes())
        with self.assertRaisesRegex(ValueError, 'original native and guest paint proof'): F.shell_pixels(DIRECTORY, CAPTURE, native, '#room-tabs-panel', clip)

    def test_all84_alpha_pixels_and_all243610_opaque_pixels_are_checked_in_unit_model(self):
        self.verify()
        self.assertEqual(len(self.capture['underlay']['samples']), 84)
        match = self.capture['shell']['match']; self.assertEqual(match['tolerance'], 2); self.assertEqual(match['regions'][0]['compared'], 243694); self.assertEqual(match['regions'][0]['clipped'], 0)
        reference = P.decode_png((DIRECTORY / CAPTURE['shell']['filename']).read_bytes()); native = P.decode_png((DIRECTORY / CAPTURE['filename']).read_bytes())
        alpha = mismatches = 0
        for y in range(49, 632):
            for x in range(589, 1007):
                a, b = P.pixel(reference, x, y), P.pixel(native, x, y)
                alpha += a[3] < 255; mismatches += not P.close_rgba(a, b, 2)
        self.assertEqual(alpha, 84); self.assertEqual(mismatches, 84)

    def test_original_8bit_premultiplied_channels_are_recoverable_without_tolerance_change(self):
        for alpha in range(1, 256):
            for channel in range(alpha + 1):
                straight = (channel * 255 * 2 + alpha) // (alpha * 2)
                self.assertEqual(U.premultiply([straight, straight, straight, alpha])[0], channel)
        self.assertEqual(U.source_over([34, 39, 47, 184], [47, 103, 209, 255]), [47, 68, 105, 255])
        for a, b in (([True, 39, 47, 184], [47, 103, 209, 255]), ([255, 39, 47, 184], [47, 103, 209, 255]), ([34, 39, 47, 184], [47, 103, 209, 254])):
            with self.assertRaises(ValueError): U.source_over(a, b)

    def test_reloaded_foreign_or_repositioned_current_document_is_rejected(self):
        original = MODEL['snapshot']
        changes = [lambda v: v.update(pid=v['pid'] + 1), lambda v: v.update(windowNumber=v['windowNumber'] + 1),
            lambda v: v['pages'][0].update(rendererPid=1), lambda v: v['pages'][0].update(webContentsId=1),
            lambda v: v['pages'][0].update(navigationEpoch=v['pages'][0]['navigationEpoch'] + 1),
            lambda v: v['pages'][0]['document'].update(identity='reloaded'), lambda v: v['pages'][0]['document'].update(timeOrigin=1),
            lambda v: v['pages'][0].update(url='https://foreign.example/'), lambda v: v['pages'][0]['native']['actualBounds'].update(x=9),
            lambda v: v['pages'][0]['native'].update(attached=False), lambda v: v['pages'][0]['captureGeometry']['clip'].update(width=1),
            lambda v: v['pages'][0]['captureGeometry'].update(roundBottom=8), lambda v: v['visibleTabIds'].pop(), lambda v: v['room']['slots'].update(p1='foreign')]
        for change in changes:
            with self.subTest(change=change):
                value = copy.deepcopy(original); change(value)
                with self.assertRaises(ValueError): U.unchanged(original, value)

    def test_boolean_integer_aliases_and_dynamic_corner_paint_are_rejected(self):
        changes = [lambda v: v['pages'][0].update(zoom=True), lambda v: v['pages'][0].update(navigationEpoch=True),
            lambda v: v['pages'][0]['document']['corners'][0].update(index=False),
            lambda v: v['pages'][0]['document']['corners'][0]['effects'].update(animations=False),
            lambda v: v['pages'][0]['document']['corners'][0]['effects'].update(animationName='pulse'),
            lambda v: v['pages'][0]['document']['corners'][0]['ancestors'][1].update(transform='matrix(1,0,0,1,1,0)'),
            lambda v: v['room'].update(focusAI=0), lambda v: v['panel'].update(open=0)]
        for change in changes:
            value = copy.deepcopy(MODEL['snapshot']); change(value)
            with self.subTest(change=change), self.assertRaises(ValueError): U.snapshot(value, False, value['pid'], value['windowNumber'])

    def test_missing_alpha_wrong_mapping_and_nonpremultiplied_encoding_are_rejected(self):
        changes = [lambda c: c['underlay']['samples'].pop(), lambda c: c['underlay']['samples'][0]['owner'].update(webContentsId=1),
            lambda c: c['underlay']['samples'][0]['actual'].update(x=1), lambda c: c['underlay'].update(encoding='RGBA8-straight'),
            lambda c: c['underlay'].update(referenceBitmapSha256='f' * 64), lambda c: c['underlay']['original']['mapping'].update(originX=1),
            lambda c: c['underlay']['before']['images'][0].update(encoding='RGBA8-premultiplied'),
            lambda c: c['underlay']['after']['images'][0].update(bitmapSha256='f' * 64)]
        for change in changes:
            value = copy.deepcopy(self.capture); change(value)
            with self.subTest(change=change), self.assertRaises(ValueError): self.verify(value)

    def test_guest_paint_intervals_must_surround_the_actual_candidate(self):
        changes = [lambda c: c['underlay']['before'].update(completedAt=c['windowClip']['acquisitionStartedAt'] + 1),
            lambda c: c['underlay']['after'].update(startedAt=c['windowClip']['acquisitionCompletedAt'] - 1),
            lambda c: c['underlay']['after']['images'][0].update(startedAt=c['underlay']['after']['before']['observedAt'] - 1),
            lambda c: c['underlay']['before']['images'][0]['page'].update(rendererPid=1)]
        for change in changes:
            value = copy.deepcopy(self.capture); change(value)
            with self.subTest(change=change), self.assertRaises(ValueError): self.verify(value)

    def test_earlier_hundred_frame_and_a_changed_guest_png_are_rejected_even_with_fresh_hashes(self):
        for old_frame in (True, False):
            with tempfile.TemporaryDirectory(prefix='mouse65-sidebar-negative-') as temporary:
                directory = Path(temporary); shutil.copytree(self.directory, directory, dirs_exist_ok=True); capture = copy.deepcopy(self.capture)
                if old_frame:
                    earlier = P.decode_png((DIRECTORY / 'mouse665-fullscreen-hundred.png').read_bytes()); original = capture['underlay']['original']; filename = original['filename']
                    values = write_png(directory, filename, earlier); original.update({k: v for k, v in values.items() if k not in ('width', 'height')})
                    full = P.decode_png((directory / original['displayFilename']).read_bytes()); full['pixels'] = bytearray(full['pixels']); crop = original['cropPixels']
                    for y in range(earlier['height']):
                        for x in range(earlier['width']): paint(full, crop['x'] + x, crop['y'] + y, P.pixel(earlier, x, y))
                    original['displaySha256'] = write_png(directory, original['displayFilename'], full)['sha256']; capture['shell']['match']['composition']['underlaySha256'] = original['sha256']; capture['attempts'][-1]['match'] = copy.deepcopy(capture['shell']['match'])
                else:
                    sample = capture['underlay']['samples'][0]; row = next(r for r in capture['underlay']['after']['images'] if r['page']['tabId'] == sample['owner']['tabId'])
                    image = P.decode_png((directory / row['filename']).read_bytes()); image['pixels'] = bytearray(image['pixels']); paint(image, sample['owner']['x'], sample['owner']['y'], [0, 0, 0, 255]); row.update(write_png(directory, row['filename'], image))
                with self.subTest(old_frame=old_frame), self.assertRaisesRegex(ValueError, 'current guest paint differs'): self.verify(capture, directory)

    def test_single_changed_opaque_or_composited_os_pixel_still_fails(self):
        for x, y in ((600, 100), (589, 622)):
            with tempfile.TemporaryDirectory(prefix='mouse65-sidebar-os-negative-') as temporary:
                directory = Path(temporary); shutil.copytree(self.directory, directory, dirs_exist_ok=True); capture = copy.deepcopy(self.capture)
                image = P.decode_png((directory / capture['filename']).read_bytes()); image['pixels'] = bytearray(image['pixels'])
                full = P.decode_png((directory / capture['displayFilename']).read_bytes()); full['pixels'] = bytearray(full['pixels'])
                # The original OS files are RGB; mutate their actual channels in
                # a separate unit copy and rebind both crop/full SHA together.
                for frame, px, py in ((image, x, y), (full, x + capture['cropPixels']['x'], y + capture['cropPixels']['y'])):
                    at = (py * frame['width'] + px) * frame['channels']; frame['pixels'][at:at + 3] = b'\0\0\0'
                for frame, field, hash_field in ((image, 'filename', 'sha256'), (full, 'displayFilename', 'displaySha256')):
                    raw = encoded(frame); (directory / capture[field]).write_bytes(raw); capture[hash_field] = E.sha(raw)
                with self.subTest(x=x, y=y), self.assertRaisesRegex(ValueError, 'current header/sidebar content'): self.verify(capture, directory)

    def test_current_view_placement_and_native_open_bind_to_the_same_fullscreen_run(self):
        row = copy.deepcopy(RAW); row['sidebar']['underlay'] = self.capture['underlay']['original']; row['completedAt'] = self.capture['underlay']['after']['completedAt'] + 100
        U.bind_fullscreen(row, self.capture)
        for change in (lambda r: r['tabs']['drag']['placed']['slots'].update(p1='foreign'),
                       lambda r: r['sidebar']['openInput'].update(at=self.capture['underlay']['original']['completedAt'] - 1),
                       lambda r: r.update(fixtureOrigin='http://127.0.0.1:1')):
            value = copy.deepcopy(row); change(value)
            with self.assertRaises(ValueError): U.bind_fullscreen(value, self.capture)

    def test_runtime_reader_and_originals_are_bound_by_source_and_installed_file_closure(self):
        native = U.load('mouse665-macos-native.py'); owner = U.load('mouse665-owner-native.py')
        required = {'desktop/mouse-665-sidebar-underlay.cjs', 'desktop/mouse-665-sidebar-underlay.test.cjs',
                    'tools/mouse665-sidebar-underlay-evidence.py', 'tools/test_mouse665_sidebar_underlay.py',
                    'tools/fixtures/mouse665-sidebar-underlay-synthetic.json'}
        required.update('docs/desktop/evidence/mouse665-source16-sidebar-alpha/' + name for name in (
            'mouse665-fullscreen.json', 'owner-write-failure.json', 'original-archive-manifest.json',
            'mouse665-fullscreen-sidebar-preview.png', 'mouse665-fullscreen-sidebar-preview-display.png',
            'mouse665-fullscreen-sidebar-preview-shell.png', 'mouse665-fullscreen-hundred.png'))
        self.assertLessEqual(required, set(native.OWNED_FILES))
        self.assertIn('desktop/mouse-665-sidebar-underlay.cjs', native.packaged_source_files())
        hashes = owner.source_hashes(ROOT)
        for name in required: self.assertEqual(hashes[name], E.sha((ROOT / name).read_bytes()))
        self.assertEqual(owner.MAX_FILES, 132 + 2 + 4 * 10 + 3)
        self.assertEqual(owner.MAX_BYTES, 128 * 1024**2)
        self.assertIn('desktop/mouse-665-sidebar-underlay.test.cjs', (ROOT / '.github/workflows/mouse-macos-ui65.yml').read_text())


class Source17OriginalDrawerFailure(unittest.TestCase):
    def test_original_46_corner_pixels_stay_refused_with_complete_actual_underlay_proof(self):
        directory = ROOT / 'docs/desktop/evidence/mouse665-source17-owner-drawer'
        manifest = E.read(directory, 'original-archive-manifest.json')
        self.assertEqual(manifest['artifact']['digest'], 'sha256:9cde9e81989b5009a0c00d3ed9f95bdcd655e9ea0c95fc56f53bdad680ddf7ff')
        for member in manifest['retainedOriginalMembers']:
            raw = (directory / member['name'].removeprefix('mouse65-owner/')).read_bytes()
            self.assertEqual(len(raw), member['bytes']); self.assertEqual(E.sha(raw), member['sha256'])
        row = E.read(directory, 'mouse665-fullscreen.json'); capture = row['captures'][-1]
        self.assertEqual(row['source'], {'sha': '3be3fd9179bef4f51c083b4a8d33d51bbf9208d8', 'runId': '48039342857', 'attempt': '1'})
        self.assertIs(row['passed'], False); self.assertNotIn('completedAt', row)
        with self.assertRaisesRegex(KeyError, 'completedAt'): U.bind_fullscreen(row, capture)
        reference = F.image(directory, capture['shell']['filename'], capture['shell']['sha256'])
        native = F.image(directory, capture['filename'], capture['sha256'], capture['pixelSize'])
        clip = C.geometry(capture['windowClip'], row['pid'], capture['contentBounds'], capture['display'])
        composition = U.verify(directory, capture, reference, clip)
        self.assertEqual(len(composition), 84)
        with self.assertRaisesRegex(ValueError, 'actual OS pixels do not contain'): F.shell_pixels(directory, capture, native, '#room-tabs-panel', clip)
        mismatch = {'opaque': [], 'alpha': []}; bounds = capture['shell']['regions'][0]['bounds']
        scale, mapping = clip['backingScaleFactor'], capture['mapping']; compared = 0
        for y in range(math.ceil((bounds['y'] + 1) * scale), math.floor((bounds['y'] + bounds['height'] - 1) * scale)):
            for x in range(math.ceil((bounds['x'] + 1) * scale), math.floor((bounds['x'] + bounds['width'] - 1) * scale)):
                actual = F.point(mapping, {'x': (x + .5) / scale, 'y': (y + .5) / scale})
                self.assertTrue(C.fully_visible(clip, x, y, scale, scale, actual, mapping)); compared += 1
                pixel = P.pixel(reference, x, y); expected = composition.get((x, y), pixel)
                if not P.close_rgba(expected, P.pixel(native, *actual), 2): mismatch['opaque' if pixel[3] == 255 else 'alpha'].append([x, y])
        original_map = E.read(directory, 'sidebar-mismatches.json')
        self.assertEqual(mismatch, {group: [[pixel['x'], pixel['y']] for pixel in pixels] for group, pixels in original_map.items()})
        self.assertEqual(compared, 243694); self.assertEqual([len(mismatch[group]) for group in ('opaque', 'alpha')], [24, 22])


class Source18OriginalControlFailure(unittest.TestCase):
    def test_original_lower_card_pixels_remain_refused_and_old_corners_match(self):
        directory = ROOT / 'docs/desktop/evidence/mouse665-source18-owner-controls'
        manifest = E.read(directory, 'original-archive-manifest.json')
        self.assertEqual(manifest['artifact']['digest'], 'sha256:3ed4bc4108608af3b6fb349be7cad9d0e8f50b445fed211e5a5f56687ced5a9a')
        for member in manifest['retainedOriginalMembers']:
            raw = (directory / member['path'].removeprefix('mouse65-owner/')).read_bytes()
            self.assertEqual(len(raw), member['bytes']); self.assertEqual(E.sha(raw), member['sha256'])
            self.assertEqual(format(zlib.crc32(raw), '08x'), member['crc32'])
        row = E.read(directory, 'mouse665-fullscreen.json'); capture = row['captures'][-1]
        self.assertEqual(row['source'], {'sha': '2d9230e32e9f6a58782b0db0c313d2c172363121', 'runId': '48056171123', 'attempt': '1'})
        self.assertIs(row['passed'], False); self.assertNotIn('completedAt', row)
        self.assertEqual([attempt['match']['regions'][0]['mismatched'] for attempt in capture['attempts']], [6212, 6212, 5260, 5260, 5260, 5260])
        with self.assertRaisesRegex(KeyError, 'completedAt'): U.bind_fullscreen(row, capture)
        with self.assertRaisesRegex(ValueError, 'every room drawer control'): F.drawer(row['sidebar']['before'])
        reference = F.image(directory, capture['shell']['filename'], capture['shell']['sha256'])
        native = F.image(directory, capture['filename'], capture['sha256'], capture['pixelSize'])
        clip = C.geometry(capture['windowClip'], row['pid'], capture['contentBounds'], capture['display'])
        composition = U.verify(directory, capture, reference, clip)
        self.assertEqual(len(composition), 84)
        with self.assertRaisesRegex(ValueError, 'actual OS pixels do not contain'): F.shell_pixels(directory, capture, native, '#room-tabs-panel', clip)
        mismatch = {'opaque': [], 'alpha': []}; bounds = capture['shell']['regions'][0]['bounds']
        scale, mapping = clip['backingScaleFactor'], capture['mapping']; compared = 0
        for y in range(math.ceil((bounds['y'] + 1) * scale), math.floor((bounds['y'] + bounds['height'] - 1) * scale)):
            for x in range(math.ceil((bounds['x'] + 1) * scale), math.floor((bounds['x'] + bounds['width'] - 1) * scale)):
                actual = F.point(mapping, {'x': (x + .5) / scale, 'y': (y + .5) / scale})
                self.assertTrue(C.fully_visible(clip, x, y, scale, scale, actual, mapping)); compared += 1
                pixel = P.pixel(reference, x, y); expected = composition.get((x, y), pixel); native_pixel = P.pixel(native, *actual)
                if not P.close_rgba(expected, native_pixel, 2):
                    mismatch['opaque' if pixel[3] == 255 else 'alpha'].append({'x': x, 'y': y, 'referenceRGBA': list(pixel), 'actualRGBA': list(native_pixel)})
        self.assertEqual(mismatch, E.read(directory, 'sidebar-mismatches.json'))
        self.assertEqual(compared, 243694); self.assertEqual([len(mismatch[group]) for group in ('opaque', 'alpha')], [5260, 0])
        points = {(p['x'], p['y']) for p in mismatch['opaque']}
        self.assertEqual((min(x for x, _ in points), min(y for _, y in points), max(x for x, _ in points), max(y for _, y in points)), (608, 610, 976, 631))
        old = E.read(ROOT / 'docs/desktop/evidence/mouse665-source17-owner-drawer', 'sidebar-mismatches.json')
        old_points = {(p['x'], p['y']) for group in old.values() for p in group}
        self.assertEqual(len(old_points), 46); self.assertEqual(points & old_points, set())


if __name__ == '__main__': unittest.main()
