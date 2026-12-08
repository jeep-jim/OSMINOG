"""Synthetic refusal tests for the current installed65 Glass reader.

These inputs exercise the independent reader and never stand for a native run.
"""
import binascii
import copy
import importlib.util
from pathlib import Path
import struct
import tempfile
import unittest
import zlib


def load(filename):
    spec = importlib.util.spec_from_file_location(filename.replace('-', '_'), Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


NATIVE = load('mouse665-macos-native.py')
LEGACY = load('test_mouse662_macos_material.py')


def paint(base='color(srgb 0.0627451 0.0823529 0.117647 / 0.16)', alpha=41 / 255):
    return {'tabs': [
        {'active': True, 'hovered': False, 'background': 'rgba(0, 0, 0, 0)',
         'image': 'linear-gradient(' + base + ' 50%, rgba(0, 0, 0, 0) calc(100% - 1px))', 'alpha': 0, 'opacity': 1},
        {'active': False, 'hovered': False, 'background': base, 'image': 'none', 'alpha': alpha, 'opacity': 1}],
        'tabPointer': {'source': 'CGEvent', 'pid': 100, 'contentBounds': {'x': 0, 'y': 30, 'width': 1024, 'height': 678},
                       'point': {'x': 1016, 'y': 700}, 'actual': {'x': 1016, 'y': 700},
                       'move': {'postAccess': True, 'warpResult': 0}}}


def children():
    return [{'shell': False, 'id': None, 'bounds': {'x': 0, 'y': 40, 'width': 500, 'height': 500}, 'visible': True,
             'children': [{'shell': False, 'id': 3, 'bounds': {'x': 0, 'y': 0, 'width': 500, 'height': 500}, 'visible': True, 'children': []}]},
            {'shell': True, 'id': 2, 'bounds': {'x': 0, 'y': 0, 'width': 1024, 'height': 678}, 'visible': True, 'children': []}]


def presentation():
    value = LEGACY.GlassPresentationVerification().receipt()
    for field in ('before', 'afterFrames', 'afterNative', 'afterShell'):
        scene = value['presentation'][field]
        scene['ui'].update(held=False, presentation='live-overlay', usesLivePages=True,
                           drawer={'x': 112, 'y': 350, 'width': 800, 'height': 300},
                           footer={'x': 0, 'y': 650, 'width': 1024, 'height': 28})
        scene.update(baselineChildren=children(), children=children())
    return value


def encoded_png(width, height, changes=None):
    data = bytearray(bytes([30, 50, 70, 255]) * width * height)
    for (x, y), rgba in (changes or {}).items():
        offset = (y * width + x) * 4
        data[offset:offset + 4] = bytes(rgba)
    def chunk(kind, value):
        return struct.pack('>I', len(value)) + kind + value + struct.pack('>I', binascii.crc32(kind + value) & 0xffffffff)
    rows = b''.join(b'\0' + data[y * width * 4:(y + 1) * width * 4] for y in range(height))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))


def footer_image(root, native_changes=None, reference_changes=None, scale=1):
    drawer, footer, viewport = {'x': 40, 'y': 60, 'width': 300, 'height': 200}, {'x': 0, 'y': 260, 'width': 400, 'height': 40}, {'width': 400, 'height': 300}
    native, shell = root / 'native.png', root / 'shell.png'
    native.write_bytes(encoded_png(400 * scale, 300 * scale, native_changes))
    shell.write_bytes(encoded_png(400, 300, reference_changes))
    def metrics(dpr):
        return {'scaleX': dpr, 'scaleY': dpr, 'left': 70 * dpr, 'right': 310 * dpr, 'upperY': 260 * dpr - 1,
                'lowerY': 260 * dpr, 'compared': 240 * dpr, 'maximumDelta': 0, 'nonOpaque': 0}
    return {**NATIVE.identity(native), 'reference': NATIVE.identity(shell),
            'presentation': {'before': {'ui': {'drawer': drawer, 'footer': footer, 'viewport': viewport}}},
            'footerJoin': {'schema': 1, 'source': 'original first NSWindow frame and later shell opaque footer join',
                           'material': 'opaque-fallback', 'tolerance': 2, 'drawer': drawer, 'footer': footer, 'viewport': viewport,
                           'native': metrics(scale), 'reference': metrics(1), 'referenceMaximumDelta': 0, 'matched': True}}


class CurrentGlassReader(unittest.TestCase):
    def test_exact_neighbor_midpoint_paint_requires_actual_native_pointer_and_translucent_glass(self):
        NATIVE.verify_glass_tab_paint(paint(), True, 100)
        NATIVE.verify_glass_tab_paint(paint('rgba(16, 21, 30, 0.16)'), True, 100)
        NATIVE.verify_glass_tab_paint(paint('rgb(16, 21, 30)', 1), False, 100)
        with self.assertRaises(ValueError):
            NATIVE.verify_glass_tab_paint(paint('rgb(16, 21, 30)', 1), True, 100)

    def test_arbitrary_gradient_gray_base_earlier_fade_hover_and_boolean_numbers_are_refused(self):
        mutations = [lambda v: v['tabs'][0].update(image='none'),
                     lambda v: v['tabs'][0].update(image=v['tabs'][0]['image'].replace('0.0627451', '0.8')),
                     lambda v: v['tabs'][0].update(image=v['tabs'][0]['image'].replace('50%', '0%')),
                     lambda v: v['tabs'][0].update(image=v['tabs'][0]['image'] + ', url(foreign.png)'),
                     lambda v: v['tabs'][0].update(alpha=False), lambda v: v['tabs'][0].update(opacity=True),
                     lambda v: v['tabs'][1].update(alpha=True), lambda v: v['tabs'][1].update(opacity=True),
                     lambda v: v['tabs'][0].update(hovered=True), lambda v: v['tabs'][1].update(alpha=.5),
                     lambda v: v['tabs'][1].update(background='color(srgb nan 0 0 / 0.16)'),
                     lambda v: v['tabPointer'].update(source='renderer', pid=101),
                     lambda v: v['tabPointer']['actual'].update(x=100),
                     lambda v: v['tabPointer']['move'].update(warpResult=False),
                     lambda v: v['tabPointer']['move'].update(postAccess=False)]
        for mutate in mutations:
            value = paint(); mutate(value)
            with self.subTest(change=mutations.index(mutate)), self.assertRaises(ValueError):
                NATIVE.verify_glass_tab_paint(value, True, 100)

    def test_recursive_clip_parents_and_real_webcontents_are_bound_through_open_and_close(self):
        before = children()
        NATIVE.verify_glass_live_children(before, copy.deepcopy(before), copy.deepcopy(before))
        mutations = [lambda v: v[0]['children'][0].update(id=4), lambda v: v[0]['children'][0]['bounds'].update(width=499),
                     lambda v: v[0].update(visible=False), lambda v: v[0]['children'][0].update(visible=False),
                     lambda v: v[0]['children'][0].update(id=2), lambda v: v.reverse()]
        for mutate in mutations:
            during = copy.deepcopy(before); mutate(during)
            with self.assertRaises(ValueError): NATIVE.verify_glass_live_children(before, during, before)
        with self.assertRaises(ValueError): NATIVE.verify_glass_live_children(before, before, list(reversed(before)))
        # A child cannot be claimed visible through a hidden clipping parent,
        # even if a false summary repeats that same tree for both snapshots.
        hidden = copy.deepcopy(before); hidden[0]['visible'] = False
        with self.assertRaises(ValueError): NATIVE.verify_glass_live_children(hidden, hidden)

    def test_live_presentation_passes_current_contract_and_fails_the_historical_hold_contract(self):
        value = presentation()
        self.assertEqual(NATIVE.verify_glass_presentation(value), value['reference'])
        with self.assertRaises(ValueError): LEGACY.NATIVE.verify_glass_presentation(value)
        with self.assertRaises(ValueError): NATIVE.verify_glass_presentation(LEGACY.GlassPresentationVerification().receipt())

    def test_first_native_frame_order_owner_original_hash_foreground_and_live_tree_stay_mandatory(self):
        mutations = [lambda v: v['presentation']['before'].update(source='window:47:0'),
                     lambda v: v['presentation']['native'].update(sha256='c' * 64),
                     lambda v: v['presentation']['afterNative']['bounds'].update(width=1440),
                     lambda v: v['presentation'].update(shellStartedAt=1),
                     lambda v: v['presentation'].update(finishedAt=5000),
                     lambda v: v['presentation'].update(rendererFrames=[100, 100]),
                     lambda v: v['presentation']['comparison']['scale'].update(nativeX=2),
                     lambda v: v['presentation']['comparison'].update(matched=False),
                     lambda v: v['presentation']['comparison']['regions'][0].update(missingInk=1)]
        for mutate in mutations:
            value = presentation(); mutate(value)
            with self.assertRaises(ValueError): NATIVE.verify_glass_presentation(value)
        for change in ({'held': True}, {'presentation': 'snapshot'}, {'usesLivePages': False}):
            value = presentation()
            for field in ('before', 'afterFrames', 'afterNative', 'afterShell'): value['presentation'][field]['ui'].update(change)
            with self.assertRaises(ValueError): NATIVE.verify_glass_presentation(value)

    def test_complete_png_footer_join_is_recomputed_at_actual_native_and_shell_scales(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for scale in (1, 2):
                value = footer_image(root, scale=scale)
                result = NATIVE.verify_glass_footer(root, value)
                self.assertEqual(result['native']['compared'], 240 * scale)
                self.assertEqual(result['reference']['compared'], 240)

    def test_one_bad_join_pixel_foreign_shell_and_nonopaque_rows_cannot_hide_behind_true_summary(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            mutations = [({'native_changes': {(100, 259): [50, 50, 70, 255]}}),
                         ({'reference_changes': {(100, 259): [50, 50, 70, 255]}}),
                         ({'reference_changes': {(100, 259): [50, 50, 70, 255], (100, 260): [50, 50, 70, 255]}}),
                         ({'native_changes': {(100, 260): [30, 50, 70, 0]}}),
                         ({'native_changes': {(309, 259): [50, 50, 70, 255]}})]
            for changed in mutations:
                value = footer_image(root, **changed)
                with self.assertRaises(ValueError): NATIVE.verify_glass_footer(root, value)
            value = footer_image(root)
            value['footerJoin']['native']['compared'] = 1
            with self.assertRaises(ValueError): NATIVE.verify_glass_footer(root, value)

    def test_crc_corruption_and_a_real_geometric_gap_are_refused(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); value = footer_image(root)
            raw = bytearray((root / 'native.png').read_bytes()); raw[-1] ^= 1
            (root / 'native.png').write_bytes(raw)
            with self.assertRaisesRegex(ValueError, 'checksum'): NATIVE.verify_glass_footer(root, value)
            value = footer_image(root)
            value['presentation']['before']['ui']['drawer']['height'] -= 1
            with self.assertRaisesRegex(ValueError, 'does not meet'): NATIVE.verify_glass_footer(root, value)

    def test_current_packaged_helper_and_independent_pixel_decoder_are_source_bound(self):
        for name in ('desktop/mouse-665-glass-smoke.cjs', 'desktop/mouse-665-glass-smoke.test.cjs',
                     'tools/mouse-631-acceptance.py', 'tools/test_mouse665_glass_evidence.py'):
            self.assertIn(name, NATIVE.OWNED_FILES)
        self.assertIn('desktop/mouse-665-glass-smoke.cjs', NATIVE.packaged_source_files())
        self.assertNotIn('desktop/mouse-665-glass-smoke.test.cjs', NATIVE.packaged_source_files())


if __name__ == '__main__':
    unittest.main()
