"""Synthetic reader refusal controls only; no installed/native PASS is produced."""
import copy
import importlib.util
from pathlib import Path
import struct
import tempfile
import unittest
import zlib


spec = importlib.util.spec_from_file_location('gestures665', Path(__file__).with_name('mouse665-gestures-evidence.py'))
G = importlib.util.module_from_spec(spec); spec.loader.exec_module(G)


def png(width, height, pixels):
    def chunk(kind, raw):
        return struct.pack('>I', len(raw)) + kind + raw + struct.pack('>I', zlib.crc32(kind + raw))
    rows = b''.join(b'\0' + pixels[y * width * 4:(y + 1) * width * 4] for y in range(height))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b'')


def capture_fixture(directory):
    # The theme patch is white; real pixels in two separated UI regions contain
    # three colors. Full display and cropped images are independently encoded.
    width, height = 400, 240
    pixels = bytearray(bytes((255, 255, 255, 255)) * width * height)
    regions = [{'label': '#desktop-gesture-status', 'bounds': {'x': 20, 'y': 20, 'width': 180, 'height': 30}},
               {'label': '#desktop-gesture-peek', 'bounds': {'x': 390, 'y': 80, 'width': 10, 'height': 140}}]
    for region in regions:
        box = region['bounds']
        for y in range(box['y'], box['y'] + box['height']):
            for x in range(box['x'], box['x'] + box['width']):
                offset = (y * width + x) * 4
                pixels[offset:offset + 4] = bytes(((40, 80, 120, 255), (100, 130, 160, 255), (210, 190, 170, 255))[(x + y) % 3])
    full = bytearray(bytes((220, 220, 220, 255)) * 500 * 300)
    for y in range(height):
        offset = ((y + 30) * 500 + 20) * 4
        full[offset:offset + width * 4] = pixels[y * width * 4:(y + 1) * width * 4]
    name = 'mouse665-gestures-held.png'; display = name[:-4] + '-display.png'; shell = name[:-4] + '-shell.png'
    for filename, raw in ((name, png(width, height, pixels)), (display, png(500, 300, full)), (shell, png(width, height, pixels))):
        (directory / filename).write_bytes(raw)
    background = {'source': 'computed opaque toolbar button', 'selector': '.toolbar #new-tab', 'theme': 'light',
                  'bounds': {'x': 20, 'y': 10, 'width': 20, 'height': 5}, 'css': 'rgb(255, 255, 255)', 'rgb': [255, 255, 255]}
    match = {'accepted': True, 'reasons': [], 'tolerance': 2,
             'theme': {'bounds': background['bounds'], 'css': background['css'], 'rgb': background['rgb'], 'referencePixels': 100, 'mismatched': 0, 'minimum': 25},
             'regions': [{**row, 'compared': (row['bounds']['width'] - 2) * (row['bounds']['height'] - 2), 'mismatched': 0,
                          'referenceColors': 3, 'nativeColors': 3} for row in regions]}
    row = {'filename': name, 'sha256': G.E.sha((directory / name).read_bytes()), 'displayFilename': display,
           'displaySha256': G.E.sha((directory / display).read_bytes()), 'source': 'globalCapture.acquire(display)', 'kind': 'screen',
           'pid': 12, 'startedAt': 1001, 'capturedAt': 1002, 'backend': 'ScreenCaptureKit',
           'contentBounds': {'x': 20, 'y': 30, 'width': width, 'height': height},
           'display': {'id': 1, 'bounds': {'x': 0, 'y': 0, 'width': 500, 'height': 300}, 'scaleFactor': 1},
           'screenPixelSize': {'width': 500, 'height': 300}, 'pixelSize': {'width': width, 'height': height},
           'cropPixels': {'x': 20, 'y': 30, 'width': width, 'height': height}, 'mapping': {'scaleX': 1, 'scaleY': 1, 'originX': 0, 'originY': 0},
           'attempts': [{'sequence': 1, 'elapsedMs': 1, 'accepted': True, 'match': match}],
           'parking': {'point': {'x': 68, 'y': 180}, 'actual': {'x': 68, 'y': 180}, 'result': {'postAccess': True, 'warpResult': 0}},
           'shell': {'filename': shell, 'sha256': G.E.sha((directory / shell).read_bytes()), 'source': 'capturePage',
                     'regions': regions, 'background': background, 'match': match}}
    return row, pixels, full


def input_fixture():
    facts = {'pid': 12, 'startedAt': 1000, 'completedAt': 10000, 'initialPages': [{'id': 'page1', 'webContentsId': 21}], 'nativeInputs': []}
    for index in range(15):
        at = 1001 + index * 5
        native = {'attached': True, 'held': True, 'serial': index + 1, 'gesture': 1, 'at': at + 1, 'timestamp': 10 + index,
                  'windowNumber': 19, 'phase': 'changed', 'momentum': 'none'}
        facts['nativeInputs'].append({'action': 'scroll', 'source': 'CGEvent', 'pid': 12, 'posted': True, 'tabId': 'page1',
            'webContentsId': 21, 'selector': '#gesture-pad', 'at': at, 'observedAt': at + 2, 'zoom': 1,
            'contentBounds': {'x': 20, 'y': 30, 'width': 400, 'height': 240}, 'viewOffset': {'x': 0, 'y': 0},
            'clientPoint': {'x': 50, 'y': 60}, 'point': {'x': 70, 'y': 90}, 'deltaX': 8, 'deltaY': 0, 'phase': 'changed', 'momentum': 'none',
            'nativeBefore': {**native, 'serial': index}, 'nativeAfter': native})
    return facts


def nora_capture_fixture(directory):
    row, _, _ = capture_fixture(directory)
    for value, key in ((row, 'filename'), (row, 'displayFilename'), (row['shell'], 'filename')):
        old = value[key]; value[key] = old.replace('-held', '-nora')
        (directory / old).rename(directory / value[key])
    box = {'x': 20, 'y': 20, 'width': 180, 'height': 30}
    background = {'source': 'computed opaque Nora heading', 'selector': '#desktop-tray .desk-title > strong', 'theme': 'light',
                  'paint': 'foreground', 'inset': 0, 'motionState': 'open', 'ownerState': {'open': True, 'modal': True, 'hidden': False},
                  'text': 'Нора', 'bounds': box, 'elementBounds': box.copy(), 'css': 'rgb(40, 80, 120)', 'rgb': [40, 80, 120],
                  'points': [{'x': x, 'y': y, 'owned': True} for x, y in ((20.5, 20.5), (199.5, 20.5), (20.5, 49.5), (199.5, 49.5), (110, 35))]}
    region = {'label': '#desktop-tray .desktop-list', 'bounds': {'x': 20, 'y': 20, 'width': 360, 'height': 180}}
    measured = [region, {'label': 'current Nora heading', 'bounds': box}]
    match = {'accepted': True, 'reasons': [], 'tolerance': 2,
             'theme': {'bounds': box, 'css': background['css'], 'rgb': background['rgb'], 'referencePixels': 1800, 'mismatched': 0, 'minimum': 338},
             'regions': [{**item, 'compared': (item['bounds']['width'] - 2) * (item['bounds']['height'] - 2), 'mismatched': 0,
                          'referenceColors': 3, 'nativeColors': 3} for item in measured]}
    row['shell'].update(regions=[region], background=background, match=match); row['attempts'][0]['match'] = match
    return row


def opening_fixture(matrix3d=False):
    frames = []
    for at, progress in ((120, .1), (160, .5), (230, .9), (400, 1), (416, 1)):
        dy = 100 * (1 - progress)
        transform = f'matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,{dy},0,1)' if matrix3d else f'matrix(1,0,0,1,0,{dy})'
        frames.append({'at': at, 'stamp': at - .1, 'progress': progress, 'state': 'open' if progress == 1 else 'opening',
                       'transform': transform, 'bounds': {'x': 20, 'y': 40 + dy, 'width': 300, 'height': 100}, 'overlay': True, 'holdsNative': False})
    facts = {'pageCaptures': [{'at': 10302, 'tabId': 'page1', 'webContentsId': 21}]}
    nora = {'click': {'at': 10100, 'observedAt': 10102}, 'before': {'ui': {'at': 10090}}, 'captureCountBefore': 0,
            'captureCalls': copy.deepcopy(facts['pageCaptures']), 'firstMovingDelayMs': 20,
            'trace': {'done': True, 'click': {'trusted': True, 'at': 100, 'timeOrigin': 10000}, 'frames': frames},
            'opened': {'ui': {'at': 10420, 'nora': {'open': True, 'preparing': False, 'presentation': 'live-overlay', 'usesLivePages': True,
                'holdsNative': False, 'motion': {'kind': 'slide', 'state': 'open', 'progress': 1, 'translateY': 0},
                'diagnostics': {'events': [{'event': 'complete', 'to': 1, 'performanceNow': 300}]}}}}}
    return nora, facts


def release_fixture():
    packet = {'id': 'feedback-1', 'state': 'released', 'releasedAt': 2000, 'fadeMs': 1000, 'native': {'held': False}}
    return {'end': {'nativeAfter': {'at': 2000}},
            'released': {'ui': {'at': 2002, 'desktop': 'room2', 'held': False, 'feedback': {'state': 'released', 'packet': packet}, 'hud': {'hidden': False}}},
            'at700': {'at': 2700, 'desktop': 'room2', 'hud': {'hidden': False}, 'feedback': {'packet': copy.deepcopy(packet)}},
            'after': {'ui': {'held': False, 'hud': {'hidden': True}, 'peek': {'hidden': True, 'images': []},
                'feedback': {'held': False, 'packet': None, 'events': [{'state': 'fading', 'id': 'feedback-1', 'at': 2800}, {'state': 'hidden', 'at': 3001}]}}}}


class GestureEvidence(unittest.TestCase):
    def test_two_regions_recomputed_from_actual_pngs(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp); row, _, _ = capture_fixture(directory)
            G.verify_capture(directory, row, {'pid': 12, 'startedAt': 1000, 'completedAt': 12000}, 'held')

    def test_open_Nora_requires_actual_modal_heading_pixels_instead_of_obscured_toolbar(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp); row = nora_capture_fixture(directory)
            facts = {'pid': 12, 'startedAt': 1000, 'completedAt': 12000}
            G.verify_capture(directory, row, facts, 'nora')
            changes = [lambda r: r['shell']['background'].update(source='computed opaque toolbar button', selector='.toolbar #new-tab'),
                       lambda r: r['shell']['background']['ownerState'].update(modal=False),
                       lambda r: r['shell']['background']['points'][0].update(owned=False),
                       lambda r: (r['shell']['background'].update(css='rgb(1, 2, 3)'), r['shell']['match']['theme'].update(css='rgb(1, 2, 3)')),
                       lambda r: r['shell']['match']['theme'].update(referencePixels=1),
                       lambda r: r['shell']['match']['regions'].pop()]
            for change in changes:
                altered = copy.deepcopy(row); change(altered)
                with self.subTest(change=change), self.assertRaises(ValueError): G.verify_capture(directory, altered, facts, 'nora')

    def test_rehashed_OS_crop_cannot_replace_independent_shell(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp); row, pixels, full = capture_fixture(directory)
            x, y = 393, 110  # second region, not the first HUD region
            pixels[(y * 400 + x) * 4:(y * 400 + x) * 4 + 4] = bytes((1, 2, 3, 255))
            offset = ((y + 30) * 500 + x + 20) * 4; full[offset:offset + 4] = bytes((1, 2, 3, 255))
            for name, raw, field in ((row['filename'], png(400, 240, pixels), 'sha256'), (row['displayFilename'], png(500, 300, full), 'displaySha256')):
                (directory / name).write_bytes(raw); row[field] = G.E.sha(raw)
            with self.assertRaisesRegex(ValueError, 'OS pixels differ'):
                G.verify_capture(directory, row, {'pid': 12, 'startedAt': 1000, 'completedAt': 12000}, 'held')

    def test_full_display_cannot_be_substituted_behind_valid_crop(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp); row, _, full = capture_fixture(directory)
            offset = ((200 + 30) * 500 + 300 + 20) * 4; full[offset] = 1
            raw = png(500, 300, full); (directory / row['displayFilename']).write_bytes(raw); row['displaySha256'] = G.E.sha(raw)
            with self.assertRaisesRegex(ValueError, 'complete unscaled'):
                G.verify_capture(directory, row, {'pid': 12, 'startedAt': 1000, 'completedAt': 12000}, 'held')

    def test_pixel_proof_rejects_missing_region_mapping_pid_and_timeout(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp); base, _, _ = capture_fixture(directory)
            changes = [lambda r: r['shell']['regions'].pop(), lambda r: r['mapping'].update(originX=.5), lambda r: r.update(pid=13),
                       lambda r: r['attempts'][0].update(elapsedMs=12001), lambda r: r['parking']['actual'].update(x=100),
                       lambda r: r['shell']['match']['regions'][1].update(compared=1)]
            for change in changes:
                row = copy.deepcopy(base); change(row)
                with self.subTest(change=change), self.assertRaises(ValueError):
                    G.verify_capture(directory, row, {'pid': 12, 'startedAt': 1000, 'completedAt': 12000}, 'held')

    def test_actual_AppKit_phase_sequence(self):
        facts = input_fixture(); G.inputs(facts)
        changes = [lambda r: r['nativeAfter'].update(serial=r['nativeBefore']['serial']), lambda r: r['nativeAfter'].update(phase='none'),
                   lambda r: r['nativeAfter'].update(held=False), lambda r: r['nativeAfter'].update(windowNumber=44),
                   lambda r: r['nativeAfter'].update(attached=False), lambda r: r['point'].update(x=71),
                   lambda r: r.update(webContentsId=100), lambda r: r.update(posted=False), lambda r: r.update(observedAt=r['at'] - 1)]
        for change in changes:
            value = copy.deepcopy(facts); change(value['nativeInputs'][3])
            with self.subTest(change=change), self.assertRaises(ValueError): G.inputs(value)

    def test_all_frames_real_translation_and_bounded_first_motion(self):
        for matrix3d in (False, True):
            nora, facts = opening_fixture(matrix3d); G.opening(nora, facts)
        changes = [lambda n, f: n.update(firstMovingDelayMs=151), lambda n, f: n['trace']['click'].update(trusted=False),
                   lambda n, f: n['trace']['frames'][1].update(progress=.01), lambda n, f: n['trace']['frames'][1].update(holdsNative=True),
                   lambda n, f: n['trace']['frames'][1].update(transform='matrix(1.1,0,0,1,0,50)'),
                   lambda n, f: n['trace']['frames'][-1].update(state='opening'),
                   lambda n, f: n['opened']['ui']['nora'].update(presentation='snapshot')]
        for change in changes:
            nora, facts = opening_fixture(); change(nora, facts)
            with self.subTest(change=change), self.assertRaises(ValueError): G.opening(nora, facts)

    def test_complete_trace_keeps_zero_sized_closed_frame_before_compositor_ACK(self):
        nora, facts = opening_fixture()
        frame = {'at': 105, 'stamp': 104.9, 'progress': None, 'state': 'closed', 'transform': 'none',
                 'bounds': {'x': 0, 'y': 0, 'width': 0, 'height': 0}, 'overlay': False, 'holdsNative': False}
        nora['trace']['frames'].insert(0, frame); G.opening(nora, facts)
        frame['bounds']['height'] = -1
        with self.assertRaises(ValueError): G.opening(nora, facts)

    def test_actual_first_motion_151ms_is_rejected_even_with_consistent_report(self):
        nora, facts = opening_fixture()
        for row, at in zip(nora['trace']['frames'][:3], (251, 270, 290)):
            row.update(at=at, stamp=at - .1)
        nora['firstMovingDelayMs'] = 151
        with self.assertRaisesRegex(ValueError, 'exceeded150ms'): G.opening(nora, facts)

    def test_hidden_guest_capture_prework_rejected_even_if_PASS_and_trace_survive(self):
        nora, facts = opening_fixture(); facts['pageCaptures'][0]['at'] = 10180
        nora['captureCalls'] = copy.deepcopy(facts['pageCaptures'])
        with self.assertRaisesRegex(ValueError, 'screenshot prework'): G.opening(nora, facts)
        nora['captureCalls'] = []
        with self.assertRaisesRegex(ValueError, 'screenshot prework'): G.opening(nora, facts)
        nora['captureCountBefore'] = 1
        with self.assertRaisesRegex(ValueError, 'capture ledger'): G.opening(nora, facts)

    def test_fade_clock_binds_actual_end_and_ignores_momentum(self):
        G.release_timing(release_fixture())
        changes = [lambda r: r['released']['ui']['feedback']['packet'].update(releasedAt=2100),
                   lambda r: r['at700']['feedback']['packet'].update(releasedAt=2400),
                   lambda r: r['at700']['hud'].update(hidden=True), lambda r: r['at700'].update(desktop='room3'),
                   lambda r: r['after']['ui']['feedback']['events'][-1].update(at=2999),
                   lambda r: r['after']['ui']['feedback']['events'][-1].update(at=3201),
                   lambda r: r['after']['ui']['peek'].update(images=[{'src': 'old-normal-frame'}])]
        for change in changes:
            value = release_fixture(); change(value)
            with self.subTest(change=change), self.assertRaises(ValueError): G.release_timing(value)

    def test_eight_actual_page_lifetimes_and_viewports(self):
        baseline = []
        for index in range(1, 9):
            identity = 'owned-' + str(index)
            baseline.append({'id': 'page' + str(index), 'index': index, 'desk': 'room' + str(1 if index <= 4 else 2),
                'webContentsId': 20 + index, 'url': 'http://127.0.0.1:8000/page/' + str(index) + '/', 'navigationEpoch': 1,
                'identity': identity, 'timeOrigin': 500 + index, 'field': 'preserved-' + str(index) + '-данные', 'scrollX': 0,
                'scrollY': 130 + index, 'cookie': 'mouse631_' + str(index) + '=' + identity, 'ticks': 5, 'viewport': {'width': 400, 'height': 300}})
        after = copy.deepcopy(baseline); after[7]['ticks'] = 10; G.pages(baseline, after)
        for field, value in (('timeOrigin', 900), ('webContentsId', 100), ('field', ''), ('viewport', {'width': 300, 'height': 300}), ('ticks', 4)):
            after = copy.deepcopy(baseline); after[7][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError): G.pages(baseline, after)


if __name__ == '__main__': unittest.main()
