"""Synthetic reader cases only; these pixels are not alleged device captures."""
import copy
import hashlib
import importlib.util
from pathlib import Path
import struct
import unittest
import zlib


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


chrome = load('home62_chrome', 'home63-chrome-evidence.py')
native = load('home62_native_for_chrome', 'mouse663-android-native.py')
SIZE = 48


def png(data, width=SIZE, height=SIZE):
    def chunk(kind, content):
        return struct.pack('>I', len(content)) + kind + content + struct.pack('>I', zlib.crc32(kind + content))
    scan = b''.join(b'\0' + data[y * width * 4:(y + 1) * width * 4] for y in range(height))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)) + \
        chunk(b'IDAT', zlib.compress(scan)) + chunk(b'IEND', b'')


def pixels():
    return bytearray(bytes(chrome.BACKGROUND) * SIZE * SIZE)


def paint(data, x, y, color=(255, 255, 255, 255)):
    data[(y * SIZE + x) * 4:(y * SIZE + x + 1) * 4] = bytes(color)


def fixture():
    images = {}

    def record(name, data):
        raw = png(data); images[name] = raw
        return dict(file=name, size=len(raw), sha256=hashlib.sha256(raw).hexdigest(), width=SIZE, height=SIZE)

    proof = dict(schema=chrome.SCHEMA, scope=chrome.SCOPE, passed=True, package='black.mouse.home.debug',
                 sdk=35, versionCode=663, nativeTestMethods=1, physicalDeviceAcceptance=False,
                 presses=[], artwork=[], focus=[])
    for theme in chrome.THEMES:
        for target in chrome.TARGETS:
            data = pixels(); paint(data, SIZE // 2, SIZE // 2)
            label = f'home62-press-{theme}-{target}'
            proof['presses'].append(dict(theme=theme, target=target, held=True, releaseClicks=1, changedPixels=0,
                before=record(label + '-before.png', data), during=record(label + '-held.png', data)))
        logos = []
        for provider in chrome.PROVIDERS:
            data = pixels()
            for x in range(SIZE): paint(data, x, SIZE // 2)
            logos.append(dict(provider=provider, image=record(f'home62-logo-{theme}-{provider}.png', data),
                cornerArgb=[chrome.argb(chrome.BACKGROUND)] * 4, inkPixels=SIZE, inkLeft=0, inkRight=SIZE - 1))
        empty = pixels(); ears = []
        for x in (SIZE // 12, SIZE - 1 - SIZE // 12):
            paint(empty, x, SIZE // 8)
            ears.append(dict(x=x, y=SIZE // 8, argb=-1))
        selected = pixels()
        for y in range(SIZE):
            for x in range(SIZE):
                if (x - SIZE / 2)**2 + (y - SIZE / 2)**2 < (SIZE * .48)**2:
                    paint(selected, x, y, chrome.PHOTO)
        proof['artwork'].append(dict(theme=theme, backgroundArgb=chrome.argb(chrome.BACKGROUND), logos=logos,
            panel=record(f'home62-artwork-{theme}.png', empty), defaultAvatar=record(f'home62-avatar-{theme}-default.png', empty),
            defaultClearProbe=dict(x=SIZE // 2, y=SIZE // 4, argb=chrome.argb(chrome.BACKGROUND)),
            defaultEarProbes=ears, selectedAvatar=record(f'home62-avatar-{theme}-selected.png', selected),
            selectedCenterArgb=chrome.argb(chrome.PHOTO)))
        before = pixels(); paint(before, SIZE // 2, SIZE // 2)
        after = bytearray(before); paint(after, 10, 10)
        proof['focus'].append(dict(theme=theme, focused=True, changedPixels=1,
            before=record(f'home62-focus-{theme}-before.png', before), after=record(f'home62-focus-{theme}-after.png', after)))
    return proof, images


def replace(record, images, data):
    raw = png(data); images[record['file']] = raw
    record.update(size=len(raw), sha256=hashlib.sha256(raw).hexdigest())


class ChromeEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.proof, self.images = fixture()

    def review(self):
        return chrome.verify_chrome(self.proof, self.images.__getitem__, native.decode_compositor_png)

    def test_complete_fixture_has_exact_46_bound_captures(self):
        result = self.review()
        self.assertTrue(result['passed'])
        self.assertFalse(result['physicalDeviceAcceptance'])
        self.assertEqual((6, 24, 4, 2), tuple(result[k] for k in ('heldPressCases', 'logoCases', 'avatarCases', 'visibleFocusCases')))
        self.assertEqual(46, len({r['name'] for r in result['screenshots']}))

    def test_wrong_scope_version_or_method_count_refused(self):
        for key, value in [('scope', 'physical phone accepted'), ('versionCode', 661),
                           ('nativeTestMethods', 3), ('physicalDeviceAcceptance', True)]:
            with self.subTest(key=key):
                original = self.proof[key]; self.proof[key] = value
                with self.assertRaises(ValueError): self.review()
                self.proof[key] = original

    def test_missing_case_or_reused_filename_refused(self):
        original = copy.deepcopy(self.proof)
        self.proof['presses'].pop()
        with self.assertRaisesRegex(ValueError, 'six held'): self.review()
        self.proof = original
        self.proof['presses'][0]['during'] = copy.deepcopy(self.proof['presses'][0]['before'])
        with self.assertRaisesRegex(ValueError, 'filename'): self.review()

    def test_png_byte_binding_is_required(self):
        name = self.proof['presses'][0]['during']['file']
        self.images[name] += b'junk'
        with self.assertRaisesRegex(ValueError, 'PNG bytes differ'): self.review()

    def test_held_pixels_and_single_release_not_just_passed_flag(self):
        self.proof['presses'][0]['releaseClicks'] = 2
        with self.assertRaisesRegex(ValueError, 'one release click'): self.review()
        self.proof['presses'][0]['releaseClicks'] = 1
        record = self.proof['presses'][0]['during']
        data = bytearray(native.decode_compositor_png(self.images[record['file']])['data']); paint(data, 8, 8)
        replace(record, self.images, data)
        with self.assertRaisesRegex(ValueError, 'held press paints'): self.review()

    def test_square_logo_or_old_padding_refused(self):
        logo = self.proof['artwork'][0]['logos'][0]
        data = pixels(); paint(data, 0, 0)
        replace(logo['image'], self.images, data)
        with self.assertRaisesRegex(ValueError, 'square backing'): self.review()
        data = pixels()
        for x in range(5, SIZE - 5): paint(data, x, SIZE // 2)
        replace(logo['image'], self.images, data)
        logo.update(inkPixels=SIZE - 10, inkLeft=5, inkRight=SIZE - 6)
        with self.assertRaisesRegex(ValueError, 'old inner padding'): self.review()

    def test_default_circle_fill_and_crop_refused(self):
        row = self.proof['artwork'][0]; record = row['defaultAvatar']
        original = self.images[record['file']]
        data = bytearray(native.decode_compositor_png(original)['data']); paint(data, SIZE // 2, SIZE // 4)
        replace(record, self.images, data); row['defaultClearProbe']['argb'] = -1
        with self.assertRaisesRegex(ValueError, 'circular fill'): self.review()
        data = bytearray(native.decode_compositor_png(original)['data'])
        row['defaultClearProbe']['argb'] = chrome.argb(chrome.BACKGROUND)
        for ear in row['defaultEarProbes']:
            paint(data, ear['x'], ear['y'], chrome.BACKGROUND); ear['argb'] = chrome.argb(chrome.BACKGROUND)
        replace(record, self.images, data)
        with self.assertRaisesRegex(ValueError, 'circularly clipped'): self.review()

    def test_selected_avatar_must_stay_circular(self):
        record = self.proof['artwork'][0]['selectedAvatar']
        replace(record, self.images, bytes(chrome.PHOTO) * SIZE * SIZE)
        with self.assertRaisesRegex(ValueError, 'selected avatar lost its circle'): self.review()

    def test_focused_claim_without_visible_pixels_refused(self):
        row = self.proof['focus'][0]
        data = native.decode_compositor_png(self.images[row['before']['file']])['data']
        replace(row['after'], self.images, data); row['changedPixels'] = 0
        with self.assertRaisesRegex(ValueError, 'focus indication is absent'): self.review()


if __name__ == '__main__':
    unittest.main()
