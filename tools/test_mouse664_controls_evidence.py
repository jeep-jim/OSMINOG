#!/usr/bin/env python3
"""Refusal tests for independent Mac64 controls evidence validation."""
import copy
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('mouse664_controls_evidence', Path(__file__).with_name('mouse664-controls-evidence.py'))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)


def sample_case():
    fields = [{'id': 'surface-top-color-value', 'value': '#397AC5'}]
    after = {'open': True, 'picking': False, 'visibility': 'visible', 'dimDisplay': 'block', 'theme': 'dark', 'scrollTop': 455, 'fields': fields}
    page = {'id': 'owned-page', 'webContentsId': 7, 'url': 'http://127.0.0.1:1234/fixture',
            'state': {'timeOrigin': 12345678, 'width': 400, 'height': 800, 'x': 0, 'y': 0}, 'bounds': {'x': 0, 'y': 0, 'width': 400, 'height': 800}}
    row = {'source': 'AppKit NSColorSampler selected by one CGEvent click', 'posted': True, 'nativeActive': True,
           'pointer': {'postAccess': True, 'warpResult': 0}, 'expectedRGB': [57, 122, 197], 'color': '#397AC5',
           'actualRGB': [57, 122, 197], 'before': {'picking': True, 'visibility': 'hidden', 'dimDisplay': 'none', 'scrollTop': 455},
           'after': copy.deepcopy(after), 'cancelled': copy.deepcopy(after), 'pageBefore': copy.deepcopy(page),
           'pageAfter': copy.deepcopy(page), 'theme': 'dark', 'point': {'x': 140, 'y': 230}, 'field': {'width': 128, 'height': 128}}
    pending = {**copy.deepcopy(after), 'picking': True, 'visibility': 'hidden', 'dimDisplay': 'none'}
    opened = {'at': 1, 'settings': pending, 'native': {'colorSamplerActive': True}, 'page': copy.deepcopy(page), 'color': '#397AC5'}
    row['cancellation'] = {'source': 'AppKit NSColorSampler cancelled by one CGEvent Escape', 'name': 'ESC', 'pid': 1234,
                           'point': copy.deepcopy(row['point']), 'pointer': {'postAccess': True, 'warpResult': 0},
                           'opened': copy.deepcopy(opened), 'before': {**copy.deepcopy(opened), 'at': 4},
                           'captureStartedAt': 2, 'captureCompletedAt': 3, 'postedAt': 5, 'posted': True, 'passed': True,
                           'undimmed': {'name': 'appearance-dark-cancel-sampling.png'},
                           'after': {'at': 6, 'settings': copy.deepcopy(after), 'native': {'colorSamplerActive': False},
                                     'page': copy.deepcopy(page), 'color': '#397AC5'}}
    image = {'width': 1, 'height': 1, 'data': bytes([57, 122, 197, 255])}
    return row, image


def ink_image(blank_lower=False):
    width, height = 160, 120
    data = bytearray()
    for y in range(height):
        for x in range(width):
            ink = y % 16 in range(3, 9) and x % 11 in range(2, 5) and not (blank_lower and y > 55)
            data.extend((210, 221, 235, 255) if ink else (27, 38, 58, 255))
    return {'width': width, 'height': height, 'data': bytes(data)}


class ControlsEvidence(unittest.TestCase):
    def test_same_installed_process_and_source_bindings_required(self):
        notebook = {'version': '6.0.64', 'pid': 1234, 'source': {'sha': 'a'*40, 'runId': '123', 'attempt': '1'},
                    'execution': {'sha': 'b'*40, 'runId': '456', 'attempt': '2'}, 'package': {'sha256': 'c'*64}}
        value = {**copy.deepcopy(notebook), 'schema': 1, 'passed': True, 'fixtureOnly': True,
                 'actualInstalled': True, 'physicalUserDeviceVerified': False}
        reader.validate_bindings(value, notebook)
        for key, bad in [('pid', 999), ('version', '6.0.63'), ('source', {'sha': 'd'*40}), ('execution', notebook['source']),
                         ('package', {'sha256': 'd'*64}), ('actualInstalled', False), ('passed', False), ('physicalUserDeviceVerified', True)]:
            other = copy.deepcopy(value); other[key] = bad
            with self.subTest(key=key), self.assertRaises(ValueError):
                reader.validate_bindings(other, notebook)
        value['failure'] = {'message': 'failed'}
        with self.assertRaises(ValueError):
            reader.validate_bindings(value, notebook)

    def test_sampler_uses_original_raw_pixels_and_preserves_context(self):
        row, image = sample_case();reader.validate_sample(row, image, 1234)
        mutations = [lambda v: v.update(posted=False), lambda v: v.update(nativeActive=False),
                     lambda v: v.update(expectedRGB=[28, 61, 98]), lambda v: v.update(color='#1C3D62', actualRGB=[28, 61, 98]),
                     lambda v: v['before'].update(dimDisplay='block'), lambda v: v['before'].update(visibility='visible'),
                     lambda v: v['after'].update(scrollTop=0), lambda v: v['cancelled']['fields'][0].update(value='#010203'),
                     lambda v: v['pageAfter']['state'].update(timeOrigin=987654), lambda v: v['pointer'].update(postAccess=False)]
        for index, mutate in enumerate(mutations):
            other = copy.deepcopy(row);mutate(other)
            with self.subTest(index=index), self.assertRaises(ValueError):
                reader.validate_sample(other, image, 1234)
        with self.assertRaises(ValueError):
            reader.validate_sample(row, {**image, 'data': bytes([28, 61, 98, 255])}, 1234)

    def test_native_cancel_requires_prior_raw_capture_and_unchanged_callback_result(self):
        row, image = sample_case();reader.validate_sample(row, image, 1234)
        mutations = [lambda c: c.update(source='DOM'), lambda c: c.update(name='ENTER'), lambda c: c.update(pid=999),
                     lambda c: c.update(posted=False), lambda c: c.update(passed=False),
                     lambda c: c.update(failure={'message': 'native Escape timeout'}), lambda c: c.pop('undimmed'),
                     lambda c: c['undimmed'].update(name='appearance-dark-sampling.png'),
                     lambda c: c['pointer'].update(postAccess=False), lambda c: c['point'].update(x=1),
                     lambda c: c.update(captureCompletedAt=7), lambda c: c.update(postedAt=2),
                     lambda c: c['opened']['native'].update(colorSamplerActive=False),
                     lambda c: c['before']['native'].update(colorSamplerActive=False),
                     lambda c: c['before']['settings'].update(visibility='visible'),
                     lambda c: c['before']['settings'].update(dimDisplay='block'),
                     lambda c: c['before']['page']['state'].update(timeOrigin=987654),
                     lambda c: c['after']['native'].update(colorSamplerActive=True),
                     lambda c: c['after']['settings'].update(picking=True),
                     lambda c: c['after']['settings'].update(scrollTop=0),
                     lambda c: c['after']['page'].update(webContentsId=8),
                     lambda c: c['after']['page'].update(url='http://127.0.0.1:1234/navigated'),
                     lambda c: c['after']['page']['state'].update(width=500),
                     lambda c: c['after'].update(color='#000000')]
        for index, mutate in enumerate(mutations):
            other = copy.deepcopy(row);mutate(other['cancellation'])
            with self.subTest(index=index), self.assertRaises(ValueError):
                reader.validate_sample(other, image, 1234)
        del row['cancellation']
        with self.assertRaises(ValueError):
            reader.validate_sample(row, image, 1234)

    def test_scroll_first_frame_must_already_contain_lower_control_ink(self):
        image = ink_image();area = {'x': 0, 'y': 0, 'width': 160, 'height': 120}
        result = reader.scroll_ink(image, image, area)
        self.assertGreater(result['edgeSamples'], 80);self.assertEqual(result['edgeRecall'], 1)
        with self.assertRaises(ValueError):
            reader.scroll_ink(ink_image(blank_lower=True), image, area)
        blank = {**image, 'data': bytes([27, 38, 58, 255])*(160*120)}
        for first, last in ((blank, image), (blank, blank)):
            with self.assertRaises(ValueError):
                reader.scroll_ink(first, last, area)

    def test_css_to_real_window_pixel_mapping_requires_geometry(self):
        image = {'width': 1600, 'height': 1200}
        proof = {'bounds': {'x': 20, 'y': 10, 'width': 800, 'height': 600},
                 'contentBounds': {'x': 20, 'y': 30, 'width': 800, 'height': 580}, 'shellZoom': 1}
        area = reader.map_css(image, proof, {'x': 400, 'y': 40, 'width': 300, 'height': 480})
        self.assertEqual(area, {'x': 800, 'y': 120, 'width': 598, 'height': 958})
        for change in ({'shellZoom': None}, {'bounds': None}, {'shellZoom': 2}):
            with self.assertRaises(ValueError):
                reader.map_css(image, {**proof, **change}, {'x': 400, 'y': 40, 'width': 300, 'height': 480})

    def test_click_pass_flag_without_native_target_events_rejected(self):
        row = {'source': 'CGEvent', 'pid': 1234, 'posted': True, 'webContentsId': 3, 'selector': '#color',
               'point': {'x': 40, 'y': 50}, 'events': [{'type': 'click', 'trusted': True, 'matches': True}]}
        reader.native_input(row, 1234)
        for change in ({'pid': 9}, {'source': 'DOM'}, {'posted': False}, {'events': []}, {'events': [{'type': 'click', 'trusted': False, 'matches': True}]}):
            with self.assertRaises(ValueError):
                reader.native_input({**row, **change}, 1234)

    def test_extension_cleanup_cannot_replace_or_remove_original_room_pages(self):
        before = {'layout': {'desktopId': 'room-1', 'slots': {'p1': 'original'}},
                  'pages': [{'id': 'original', 'desk': 'room-1', 'webContentsId': 3, 'destroyed': False}]}
        extension = {'workspaceBefore': copy.deepcopy(before), 'workspaceAfter': copy.deepcopy(before),
                     'layoutPreserved': True, 'originalPagesPreserved': True,
                     'firstPage': {'url': 'chrome-extension://'+'a'*32+'/panel.html'},
                     'secondPage': {'url': 'chrome-extension://'+'a'*32+'/panel.html'},
                     'ownedPageCleanup': [{'id': 'extension-'+str(i), 'desk': 'room-1', 'extensionId': 'a'*32,
                         'webContentsId': i+10, 'destroyed': True, 'inTabs': False, 'inRoomMembers': False} for i in (1, 2)]}
        reader.validate_extension_workspace(extension)
        mutations = [lambda v: v['workspaceAfter']['layout']['slots'].update(p1='replacement'),
                     lambda v: v['workspaceAfter']['pages'][0].update(webContentsId=9),
                     lambda v: v['ownedPageCleanup'][0].update(id='original'),
                     lambda v: v['ownedPageCleanup'][0].update(inTabs=True),
                     lambda v: v['ownedPageCleanup'][1].update(inRoomMembers=True),
                     lambda v: v['ownedPageCleanup'][0].update(extensionId='b'*32),
                     lambda v: v.update(originalPagesPreserved=False)]
        for index, mutate in enumerate(mutations):
            other = copy.deepcopy(extension);mutate(other)
            with self.subTest(index=index), self.assertRaises(ValueError):
                reader.validate_extension_workspace(other)


if __name__ == '__main__':
    unittest.main()
