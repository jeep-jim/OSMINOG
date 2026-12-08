import binascii
import copy
import importlib.util
import json
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch
import zlib

SPEC = importlib.util.spec_from_file_location('renderer', Path(__file__).with_name('mouse662-renderer-evidence.py'))
READER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(READER)


def fixture_png(width, height):
    def chunk(kind, value):
        return struct.pack('>I', len(value)) + kind + value + struct.pack('>I', binascii.crc32(kind + value) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress((b'\0' + bytes([30, 90, 180]) * width) * height)) + chunk(b'IEND', b''))


def typing_fixture(theme='dark'):
    colors = {'dark': [('rgb(74, 53, 103)', 'rgb(247, 240, 255)'), ('rgb(142, 200, 165)', 'rgb(21, 53, 33)'), ('rgb(223, 177, 137)', 'rgb(69, 41, 19)')],
              'light': [('rgb(232, 218, 250)', 'rgb(45, 33, 69)'), ('rgb(185, 225, 200)', 'rgb(23, 60, 39)'), ('rgb(243, 206, 176)', 'rgb(86, 50, 21)')]}[theme]
    def snapshot(original, replacement, token):
        field, viewport = {'x': 614, 'y': 300, 'width': 484, 'height': 48}, {'x': 590, 'y': 50, 'width': 540, 'height': 700}
        style = {'background': colors[0][0], 'color': colors[0][1], 'border': '0px'}
        for key, text, pair in zip(('accept', 'reject'), ('Применить', 'Отменить'), colors[1:]):
            style[key] = {'text': text, 'background': pair[0], 'color': pair[1], 'border': '0px'}
        return {'visible': True, 'field': field, 'viewport': viewport, 'placement': 'above', 'style': style,
                'bubble': {'x': 620, 'y': 150, 'width': 360, 'height': 140},
                'proposal': {'source': 'page', 'pageId': 'guest1', 'desktopId': 'fixture-room', 'token': token,
                             'original': original, 'replacement': replacement, 'anchor': {'field': field, 'viewport': viewport}}}
    value = {'theme': theme, 'stage': 'passed', 'inputMethod': 'Playwright keyboard.type, trusted per-character insertText',
             'initial': snapshot('ghbdtn', 'привет', 'initial'), 'partial': snapshot('ghbdtn v', 'привет м', 'partial'),
             'complete': snapshot('ghbdtn vbh', 'привет мир', 'complete'), 'reconciled': snapshot('ghbdtn vbh', 'привет мир', 'reconciled'),
             'staleInitial': {'ok': False, 'reason': 'stale-target'}, 'staleReconciled': {'ok': False, 'reason': 'stale-target'},
             'accepted': 'привет мир', 'undo': 'ghbdtn vbh', 'applyClick': {'trusted': True, 'token': 'reconciled', 'original': 'ghbdtn vbh'},
             'untouched': {'before': ['Other page', 'Other field'], 'after': ['Other page', 'Other field']},
             'reconciledNode': {'before': 'ghbdtn vbh', 'after': 'ghbdtn vbh', 'text': 'ghbdtn vbh', 'oldConnected': False,
                                'sameHost': True, 'sameParent': True, 'parent': 'P', 'index': 0, 'offset': 10}, 'inputs': []}
    text = 'ghbdtn'
    for character in ' vbh':
        value['inputs'].append({'type': 'keydown', 'trusted': True, 'target': 'editor', 'key': character, 'text': text})
        text += character
        value['inputs'].append({'type': 'input', 'trusted': True, 'target': 'editor', 'inputType': 'insertText', 'data': character, 'text': text})
    frames = []
    for index, key in enumerate(('initial', 'initial', 'partial', 'partial', 'complete', 'complete', 'reconciled', 'reconciled')):
        proposal = value[key]['proposal']
        frames.append({'phase': 'start' if index == 0 else 'stop' if index == 7 else 'frame', 'at': index * 17,
                       'sameNode': True, 'hidden': False, 'display': 'flex', 'visibility': 'visible', 'opacity': 1,
                       'width': 360, 'height': 140, **{key: proposal[key] for key in ('token', 'original', 'replacement', 'pageId', 'desktopId')}})
    value['timeline'] = {'frames': frames, 'attributes': [], 'overflow': False}
    calls = [{'action': 'accept', 'args': {'token': name}} for name in ('initial', 'complete', 'reconciled')]
    return value, calls


class RendererEvidenceTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.images = []
        for name, width, height in [('fixture-portrait.png', 240, 480), ('fixture-landscape.png', 480, 240)]:
            (self.root / name).write_bytes(fixture_png(width, height))
            self.images.append(READER.identity(self.root, name))
        self.cases = []
        for theme in ('dark', 'light'):
            for kind in ('captures', 'downloads'):
                for view in ('list', 'grid'):
                    ids = [READER.PORTRAIT_ID, READER.LANDSCAPE_ID] if kind == 'captures' else ['owned-portrait', 'owned-landscape']
                    self.cases.append({'theme': theme, 'kind': kind, 'view': view, 'images': [
                        {'id': ids[0], 'natural': {'width': 240, 'height': 480}, 'rendered': {'width': 54, 'height': 108}, 'parent': {'width': 112, 'height': 108}},
                        {'id': ids[1], 'natural': {'width': 480, 'height': 240}, 'rendered': {'width': 112, 'height': 56}, 'parent': {'width': 112, 'height': 108}}]})

    def tearDown(self):
        self.temp.cleanup()

    def test_all_orientations_views_and_actual_png_headers_are_required(self):
        READER.verify_thumbnails(self.cases, self.root, self.images)
        for cases in (self.cases[:-1], self.cases + self.cases[:1], list(reversed(self.cases))):
            with self.assertRaises(ValueError):
                READER.verify_thumbnails(cases, self.root, self.images)

    def test_passed_labels_cannot_mask_stretching_overflow_wrong_orientation_or_nonfinite_geometry(self):
        mutations = [lambda image: image['rendered'].update(width=108),
                     lambda image: image['parent'].update(height=100),
                     lambda image: image['natural'].update(width=480),
                     lambda image: image['rendered'].update(width=float('nan')),
                     lambda image: image['rendered'].update(width=True)]
        for change in mutations:
            cases = copy.deepcopy(self.cases)
            cases[0]['passed'] = True
            change(cases[0]['images'][0])
            with self.subTest(change=change), self.assertRaises(ValueError):
                READER.verify_thumbnails(cases, self.root, self.images)

    def test_rehashed_but_corrupt_png_is_rejected_by_crc(self):
        file = self.root / 'fixture-portrait.png'
        raw = bytearray(file.read_bytes())
        raw[-5] ^= 1
        file.write_bytes(raw)
        self.images[0] = READER.identity(self.root, file.name)
        with self.assertRaisesRegex(ValueError, 'checksum'):
            READER.verify_thumbnails(self.cases, self.root, self.images)

    def test_evidence_rejects_linked_and_traversing_paths_and_ambiguous_json(self):
        (self.root / 'linked').symlink_to(self.root, target_is_directory=True)
        for name in ('../file', '/etc/passwd', 'a/../file', 'a\\file', 'linked/fixture-portrait.png'):
            with self.subTest(name=name), self.assertRaises(ValueError):
                READER.regular(self.root, name)
        for body in ('{"passed":true,"passed":false}', '{"number":NaN}'):
            file = self.root / 'bad.json'
            file.write_text(body)
            with self.assertRaises(ValueError):
                READER.read(file)

    def test_exact_binding_replays_all_four_independent_renderer_families(self):
        binding = {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'}
        (self.root / 'tools').mkdir()
        (self.root / 'tools/mouse662-renderer-evidence.py').write_text('owned reader')
        with patch.object(READER, 'verify_notebook', return_value={'passed': True}) as notebook, \
                patch.object(READER, 'verify_own_site', return_value={'passed': True}) as site, \
                patch.object(READER, 'verify_documents', return_value={'passed': True}) as documents, \
                patch.object(READER, 'verify_input_correction', return_value={'passed': True}) as correction:
            result = READER.verify(self.root, self.root, binding)
            self.assertTrue(result['passed'])
            notebook.assert_called_once_with(self.root / 'notebook', self.root, binding, 'darwin')
            site.assert_called_once_with(self.root / 'own-site-theme', self.root, binding, 'darwin')
            documents.assert_called_once_with(self.root / 'documents', self.root, binding, 'darwin')
            correction.assert_called_once_with(self.root / 'input-anchor', self.root, binding, 'darwin')
            for bad in ({**binding, 'sha': 'short'}, {**binding, 'attempt': '0'}, {**binding, 'runId': 123}):
                with self.subTest(binding=bad), self.assertRaises(ValueError):
                    READER.verify(self.root, self.root, bad)

    def test_site_state_requires_the_actual_background_ink_and_adapter_restore(self):
        value = {'theme': 'light', 'colorScheme': 'light', 'background': 'rgb(255, 255, 255)',
                 'bodyBackground': 'rgb(255, 255, 255)', 'color': 'rgb(0, 0, 0)', 'active': False}
        READER.appearance(value, 'light', False)
        for key, changed in [('background', 'rgb(30, 30, 30)'), ('color', 'rgb(255, 255, 255)'), ('active', True), ('colorScheme', 'dark')]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                READER.appearance({**value, key: changed}, 'light', False)

    def test_read_only_image_evidence_rejects_stretched_or_unpainted_viewers(self):
        value = {'id': '78a1f15b-b457-483d-8fc2-50ac45d18e80', 'name': 'image.png', 'kind': 'image',
                 'readOnly': True, 'visible': True, 'busy': 'false', 'width': 1100, 'height': 760,
                 'image': {'complete': True, 'naturalWidth': 960, 'naturalHeight': 540, 'width': 480, 'height': 270,
                           'pixels': [30, 90, 180, 255] * 16}}
        READER.document_view(value, 'image', 'image.png')
        for change in (lambda row: row.update(readOnly=False), lambda row: row['image'].update(height=480),
                       lambda row: row['image'].update(pixels=[0, 0, 0, 255] * 16)):
            invalid = copy.deepcopy(value)
            change(invalid)
            with self.assertRaises(ValueError):
                READER.document_view(invalid, 'image', 'image.png')

    def test_correction_anchor_uses_owning_pane_gap_and_readable_mac_palette(self):
        for theme, colors in [('dark', [('rgb(74, 53, 103)', 'rgb(247, 240, 255)'), ('rgb(142, 200, 165)', 'rgb(21, 53, 33)'), ('rgb(223, 177, 137)', 'rgb(69, 41, 19)')]),
                              ('light', [('rgb(232, 218, 250)', 'rgb(45, 33, 69)'), ('rgb(185, 225, 200)', 'rgb(23, 60, 39)'), ('rgb(243, 206, 176)', 'rgb(86, 50, 21)')])]:
            field, viewport = {'x': 40, 'y': 300, 'width': 400, 'height': 50}, {'x': 20, 'y': 50, 'width': 540, 'height': 700}
            style = {'background': colors[0][0], 'color': colors[0][1], 'border': '0px'}
            for key, label, pair in zip(('accept', 'reject'), ('Применить', 'Отменить'), colors[1:]):
                style[key] = {'text': label, 'background': pair[0], 'color': pair[1], 'border': '0px'}
            value = {'visible': True, 'field': field, 'viewport': viewport, 'placement': 'above',
                     'bubble': {'x': 60, 'y': 150, 'width': 360, 'height': 140}, 'style': style,
                     'proposal': {'source': 'page', 'pageId': 'guest0', 'desktopId': 'fixture-room', 'token': 'owned-token',
                                  'original': 'ghbdtn vbh', 'replacement': 'привет мир', 'anchor': {'field': field, 'viewport': viewport}}}
            READER.input_snapshot(value, theme, 'guest0', 'ghbdtn vbh', 'привет мир')
            for change in (lambda row: row['bubble'].update(y=700), lambda row: row['bubble'].update(y=145),
                           lambda row: row['proposal'].update(pageId='guest1'), lambda row: row['style'].update(border='1px'),
                           lambda row: row['style']['accept'].update(background='rgb(243, 206, 176)')):
                invalid = copy.deepcopy(value)
                change(invalid)
                with self.subTest(theme=theme, change=change), self.assertRaises(ValueError):
                    READER.input_snapshot(invalid, theme, 'guest0', 'ghbdtn vbh', 'привет мир')

    def test_continuous_typing_requires_four_real_keys_new_authority_and_visible_frame_receipts(self):
        for theme in ('dark', 'light'):
            value, calls = typing_fixture(theme)
            self.assertEqual(READER.verify_typing(value, theme, calls),
                             {'passed': True, 'keyCount': 4, 'frameCount': 8, 'reconciled': True})

    def test_mac63_requires_new_typing_receipts_while_retained_mac62_evidence_stays_supported(self):
        with patch.object(READER.support, 'VERSION', '6.0.62'):
            self.assertIsNone(READER.verify_typing(None, 'dark', []))
        for version in ('6.0.63', '6.0.64'):
            with self.subTest(version=version), patch.object(READER.support, 'VERSION', version), self.assertRaisesRegex(ValueError, 'continuous'):
                READER.verify_typing(None, 'dark', [])

    def test_typing_preserves_only_the_observed_trailing_nbsp_then_exact_ascii_append(self):
        value, calls = typing_fixture()
        value['inputs'][1]['text'] = value['inputs'][2]['text'] = 'ghbdtn\u00a0'
        intermediate = copy.deepcopy(value['timeline']['frames'][1])
        intermediate.update(at=25, token='space-token', original='ghbdtn\u00a0', replacement='привет\u00a0')
        value['timeline']['frames'].insert(2, intermediate)
        self.assertEqual(READER.verify_typing(value, 'dark', calls)['frameCount'], 9)
        changes = [lambda row: row['inputs'][1].update(text='ghbdtn\u00a0\u00a0'),
                   lambda row: row['inputs'][1].update(text='ghb\u00a0dtn '),
                   lambda row: row['inputs'][1].update(data='\u00a0'),
                   lambda row: row['inputs'][2].update(text='ghbdtn '),
                   lambda row: row['inputs'][3].update(text='ghbdtn\u00a0v'),
                   lambda row: row['timeline']['frames'][2].update(original='ghbdtn ', replacement='привет '),
                   lambda row: row['timeline']['frames'][2].update(original='ghb\u00a0dtn '),
                   lambda row: row['timeline']['frames'][2].update(replacement='привет ')]
        for change in changes:
            invalid = copy.deepcopy(value)
            change(invalid)
            with self.subTest(change=change), self.assertRaises(ValueError):
                READER.verify_typing(invalid, 'dark', calls)

    def test_typing_passed_flag_cannot_mask_flicker_synthetic_keys_stale_apply_or_changed_owner(self):
        mutations = [lambda value: value['timeline']['frames'][3].update(hidden=True),
                     lambda value: value['timeline']['attributes'].append({'name': 'hidden', 'oldValue': '', 'hidden': False, 'at': 35}),
                     lambda value: value['timeline']['frames'][3].update(pageId='guest0'),
                     lambda value: value['timeline']['frames'][3].update(sameNode=False),
                     lambda value: value['timeline']['frames'][3].update(token='initial'),
                     lambda value: value['timeline'].update(overflow=True),
                     lambda value: value['inputs'][1].update(inputType='insertFromPaste'),
                     lambda value: value['inputs'][3].update(trusted=False),
                     lambda value: value['inputs'][1].update(data='ghbdtn ', text='ghbdtn '),
                     lambda value: value['inputs'].pop(),
                     lambda value: value['staleInitial'].update(ok=True),
                     lambda value: value['applyClick'].update(trusted=False),
                     lambda value: value['applyClick'].update(token='complete'),
                     lambda value: value['reconciled']['proposal'].update(token='complete'),
                     lambda value: value['reconciledNode'].update(sameParent=False),
                     lambda value: value['reconciledNode'].update(offset=0),
                     lambda value: value['untouched']['after'].__setitem__(0, 'Changed'),
                     lambda value: value.update(undo='Different text')]
        for change in mutations:
            value, calls = typing_fixture()
            value['passed'] = True
            change(value)
            with self.subTest(change=change), self.assertRaises(ValueError):
                READER.verify_typing(value, 'dark', calls)
        value, calls = typing_fixture()
        for invalid in (calls[:-1], calls[::-1], calls + calls[-1:]):
            with self.subTest(calls=invalid), self.assertRaisesRegex(ValueError, 'Apply calls'):
                READER.verify_typing(value, 'dark', invalid)


if __name__ == '__main__':
    unittest.main()
