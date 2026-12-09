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


def paired_clock_fixture(at, origin=10000, offset=0):
    return {'wallAt': at, 'performanceBefore': at-origin-offset, 'performanceAfter': at-origin-offset, 'timeOrigin': origin}


def opening_fixture(matrix3d=False):
    frames = []
    for at, progress in ((120, .1), (160, .5), (230, .9), (400, 1), (416, 1)):
        dy = 100 * (1 - progress)
        transform = f'matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,{dy},0,1)' if matrix3d else f'matrix(1,0,0,1,0,{dy})'
        frames.append({'at': at, 'clock': paired_clock_fixture(10000+at), 'stamp': at - .1, 'progress': progress, 'state': 'open' if progress == 1 else 'opening',
                       'transform': transform, 'bounds': {'x': 20, 'y': 40 + dy, 'width': 300, 'height': 100}, 'overlay': True, 'holdsNative': False})
    facts = {'startedAt': 10000, 'completedAt': 20000, 'singleViewReturns': {'controlOwner': {'webContentsId': 2, 'timeOrigin': 10000, 'clock': paired_clock_fixture(10050)}},
             'pageCaptures': [{'at': 10302, 'tabId': 'page1', 'webContentsId': 21}]}
    nora = {'click': {'at': 10100, 'observedAt': 10102}, 'before': {'ui': {'at': 10090, 'performanceNow': 90, 'timeOrigin': 10000, 'clock': paired_clock_fixture(10090)}}, 'captureCountBefore': 0,
            'captureCalls': copy.deepcopy(facts['pageCaptures']), 'firstMovingDelayMs': 20,
            'trace': {'done': True, 'click': {'trusted': True, 'at': 100, 'timeOrigin': 10000, 'clock': paired_clock_fixture(10100)}, 'frames': frames},
            'opened': {'ui': {'at': 10420, 'performanceNow': 420, 'timeOrigin': 10000, 'clock': paired_clock_fixture(10420), 'nora': {'open': True, 'preparing': False, 'presentation': 'live-overlay', 'usesLivePages': True,
                'holdsNative': False, 'motion': {'kind': 'slide', 'state': 'open', 'progress': 1, 'translateY': 0},
                'diagnostics': {'events': [{'event': 'complete', 'to': 1, 'performanceNow': 300, 'clock': paired_clock_fixture(10300)}]}}}}}
    return nora, facts


def later_opening_fixture():
    # Same-document motion occurs 28s later, after the observed wall/performance
    # offset changed by 13ms. Each local pair and native post remains original
    # to this synthetic scenario; its motion still lasts the same number of ms.
    nora, facts = opening_fixture(); wall_shift, monotonic_shift = 28000, 27987
    def shift(value):
        if isinstance(value, dict):
            clock = value.get('clock')
            if isinstance(clock, dict):
                clock['wallAt'] += wall_shift
                for key in ('performanceBefore', 'performanceAfter'): clock[key] += monotonic_shift
            for key, child in list(value.items()):
                if key == 'clock': continue
                if key in ('performanceNow', 'stamp'): value[key] += monotonic_shift
                elif key == 'at': value[key] += monotonic_shift if clock is not None and 'performanceNow' not in value else wall_shift
                elif key == 'observedAt': value[key] += wall_shift
                else: shift(child)
        elif isinstance(value, list):
            for child in value: shift(child)
    shift(nora); shift(facts['pageCaptures']); facts['completedAt'] += wall_shift
    return nora, facts


def motion_scope_fixture(inherited=False):
    nora, facts = opening_fixture()
    facts['singleViewReturns'] = {'controlOwner': {'webContentsId': 2, 'timeOrigin': 10000, 'clock': paired_clock_fixture(10050)}}
    facts['noraWheel'] = {'before': {'ui': {'at': 11000, 'performanceNow': 1000, 'timeOrigin': 10000, 'clock': paired_clock_fixture(11000)}}}
    nora['click'].update(webContentsId=2, tabId=None)
    nora['close'] = {'at': 10450, 'webContentsId': 2, 'tabId': None}
    nora['before']['ui'].update(timeOrigin=10000, nora={'diagnostics': {'current': {'generation': 30}}})
    nora['opened']['ui']['timeOrigin'] = 10000
    nora['after'] = {'ui': {'at': 10800, 'performanceNow': 800, 'timeOrigin': 10000, 'clock': paired_clock_fixture(10800), 'nora': {'diagnostics': {'current': {'generation': 33}}}}}
    def observation(at, reduced, generation):
        return {'webContentsId': 2, 'at': at, 'performanceNow': at - 10000, 'timeOrigin': 10000, 'clock': paired_clock_fixture(at), 'reduced': reduced, 'animateType': 'function',
                'motion': {'active': False, 'goal': 0, 'progress': 0, 'settled': True, 'open': False, 'preparing': False,
                           'trayOpen': False, 'trayHidden': True,
                           'current': {'generation': generation, 'goal': 0, 'preparing': False, 'phase': 'closed', 'movement': None, 'shade': None}}}
    nora['motionMedia'] = {'schema': 1, 'scope': 'nora-opening', 'method': 'Emulation.setEmulatedMedia',
        'feature': {'name': 'prefers-reduced-motion', 'value': 'no-preference'}, 'debuggerBefore': False, 'debuggerScoped': True, 'debuggerAfter': False,
        'appliedAt': 10094, 'clearedAt': 10805, 'before': observation(10092, inherited, 30),
        'scoped': observation(10096, False, 30), 'restored': observation(10806, inherited, 33)}
    return nora, facts


def privacy_clock_fixture():
    nora, facts = opening_fixture(); facts['singleViewReturns']['controlOwner']['identity'] = 'shell:2'
    before = copy.deepcopy(nora['opened']); before['ui']['private'] = False
    def owner(origin, at, private):
        return {'webContentsId': 2, 'identity': 'shell:2', 'timeOrigin': origin, 'private': private, 'ready': True,
                'clock': paired_clock_fixture(at, origin)}
    def ui(origin, at, private):
        return {'at': at, 'performanceNow': at-origin, 'timeOrigin': origin, 'clock': paired_clock_fixture(at, origin), 'private': private}
    privacy = {'before': before, 'private': ui(10440, 10499, True), 'after': {'ui': ui(10540, 10580, False)},
        'enter': {'schema': 1, 'expectedPrivate': True, 'webContentsId': 2, 'startedAt': 10430, 'toggledAt': 10480,
                  'readyAt': 10490, 'completedAt': 10496, 'owner': owner(10440, 10495, True)},
        'leave': {'schema': 1, 'expectedPrivate': False, 'webContentsId': 2, 'startedAt': 10510, 'toggledAt': 10560,
                  'readyAt': 10570, 'completedAt': 10576, 'owner': owner(10540, 10575, False)}}
    return privacy, facts


def release_fixture():
    packet = {'id': 'feedback-1', 'state': 'released', 'releasedAt': 2000, 'fadeMs': 1000, 'native': {'held': False}}
    return {'end': {'nativeAfter': {'at': 2000}},
            'released': {'ui': {'at': 2002, 'desktop': 'room2', 'held': False, 'feedback': {'state': 'released', 'packet': packet}, 'hud': {'hidden': False}}},
            'at700': {'at': 2700, 'desktop': 'room2', 'hud': {'hidden': False}, 'feedback': {'packet': copy.deepcopy(packet)}},
            'after': {'ui': {'held': False, 'hud': {'hidden': True}, 'peek': {'hidden': True, 'images': []},
                'feedback': {'held': False, 'packet': None, 'events': [{'state': 'fading', 'id': 'feedback-1', 'at': 2800}, {'state': 'hidden', 'at': 3001}]}}}}


class GestureEvidence(unittest.TestCase):
    def test_private_and_restored_shell_documents_have_separate_observed_anchors(self):
        privacy, facts = privacy_clock_fixture(); G.privacy_document_clocks(privacy, facts)
        with self.assertRaises(ValueError): G.ui_clock(privacy['private'], facts)
        with self.assertRaises(ValueError): G.ui_clock(privacy['after']['ui'], facts)
        # A restored normal document can estimate its epoch independently; only
        # that new document's raw anchor/observations are compared with each other.
        self.offset_renderer_clock(privacy['leave']['owner'], -48)
        self.offset_renderer_clock(privacy['after'], -48)
        G.privacy_document_clocks(privacy, facts)

    def test_privacy_anchor_cannot_hide_missing_navigation_foreign_owner_or_replayed_document(self):
        changes = [lambda p: p.pop('enter'), lambda p: p.pop('leave'),
                   lambda p: p['enter'].update(schema=True), lambda p: p['enter'].update(expectedPrivate=False),
                   lambda p: p['enter'].update(webContentsId=True), lambda p: p['leave']['owner'].update(webContentsId=3),
                   lambda p: p['enter']['owner'].update(identity='shell:3'), lambda p: p['enter']['owner'].update(ready=False),
                   lambda p: p['enter']['owner'].update(private=False), lambda p: p['after']['ui'].update(private=True),
                   lambda p: p['enter'].update(startedAt=10419), lambda p: p['enter'].update(toggledAt=10491),
                   lambda p: p['leave'].update(readyAt=10576), lambda p: p['leave'].update(completedAt=10581),
                   lambda p: p['leave']['owner']['clock'].update(wallAt=10569),
                   lambda p: p['after']['ui']['clock'].update(performanceBefore=34),
                   lambda p: p['before']['ui'].update(timeOrigin=10440)]
        for change in changes:
            privacy, facts = privacy_clock_fixture(); change(privacy)
            with self.subTest(change=changes.index(change)), self.assertRaises(ValueError): G.privacy_document_clocks(privacy, facts)
        for origin in (10000,10440):
            privacy, facts = privacy_clock_fixture()
            owner=privacy['leave']['owner'];owner.update(timeOrigin=origin,clock=paired_clock_fixture(10575,origin))
            privacy['after']['ui'].update(timeOrigin=origin,performanceNow=10580-origin,clock=paired_clock_fixture(10580,origin))
            with self.subTest(origin=origin), self.assertRaisesRegex(ValueError, 'reused'): G.privacy_document_clocks(privacy, facts)

    @staticmethod
    def offset_renderer_clock(value, offset):
        if isinstance(value, dict):
            clock = value.get('clock')
            if isinstance(clock, dict):
                clock['performanceBefore'] -= offset; clock['performanceAfter'] -= offset
                if 'performanceNow' in value: value['performanceNow'] -= offset
                elif 'at' in value: value['at'] -= offset
                if 'stamp' in value: value['stamp'] -= offset
            for key, child in value.items():
                if key != 'clock': GestureEvidence.offset_renderer_clock(child, offset)
        elif isinstance(value, list):
            for child in value: GestureEvidence.offset_renderer_clock(child, offset)

    def test_observed_wall_monotonic_offset_is_not_assumed_zero(self):
        for offset in (0, 48, -48):
            nora, facts = motion_scope_fixture(True)
            for value in (nora, facts): self.offset_renderer_clock(value, offset)
            with self.subTest(offset=offset): G.motion_scope(nora, facts); G.opening(nora, facts)

    def test_clock_pair_rejects_missing_foreign_reordered_or_unbounded_readings(self):
        changes = [lambda c: c.pop('wallAt'), lambda c: c.update(wallAt=True),
                   lambda c: c.update(performanceBefore=True), lambda c: c.update(performanceAfter=float('nan')),
                   lambda c: c.update(timeOrigin=9999), lambda c: c.update(performanceBefore=c['performanceAfter']+1),
                   lambda c: c.update(performanceBefore=c['performanceAfter']-6),
                   lambda c: c.update(wallAt=c['wallAt']+7),
                   lambda c: c.update(performanceBefore=1, performanceAfter=1)]
        for change in changes:
            nora, facts = opening_fixture(); change(nora['trace']['frames'][0]['clock'])
            with self.subTest(change=changes.index(change)), self.assertRaises(ValueError): G.opening(nora, facts)
        for target in ('clock', 'anchor'):
            nora, facts = opening_fixture()
            (nora['opened']['ui'] if target == 'clock' else facts['singleViewReturns']['controlOwner']).pop('clock')
            with self.subTest(target=target), self.assertRaises(ValueError): G.opening(nora, facts)

    def test_clock_pair_requires_original_top_level_values_and_document_owner(self):
        for field, value in (('at', 10421), ('performanceNow', 421), ('timeOrigin', 10001)):
            nora, facts = opening_fixture(); nora['opened']['ui'][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError): G.opening(nora, facts)
        nora, facts = opening_fixture(); facts['singleViewReturns']['controlOwner']['webContentsId'] = True
        with self.assertRaises(ValueError): G.opening(nora, facts)

    def test_clock_pair_uses_measured_read_uncertainty_without_overlapping_its_anchor(self):
        facts = {'startedAt': 999990, 'completedAt': 1001000, 'singleViewReturns': {'controlOwner': {
            'webContentsId': 2, 'timeOrigin': 1000, 'clock': {'wallAt': 1000000, 'performanceBefore': 100, 'performanceAfter': 100, 'timeOrigin': 1000}}}}
        # The real wall read can have occurred at performance200.9. A4.9ms
        # pause before the second monotonic read must not become invented drift.
        point = {'wallAt': 1000100, 'performanceBefore': 200.9, 'performanceAfter': 205.8, 'timeOrigin': 1000}
        self.assertEqual(G.paired_clock(point, facts, local=facts['singleViewReturns']['controlOwner']['clock']), point)
        facts['singleViewReturns']['controlOwner']['clock']['performanceAfter'] = 104
        overlap = {'wallAt': 1000001, 'performanceBefore': 101, 'performanceAfter': 102, 'timeOrigin': 1000}
        with self.assertRaisesRegex(ValueError, 'ordering'): G.paired_clock(overlap, facts)

    def test_document_anchor_drift_does_not_replace_actual_local_motion_clocks(self):
        nora, facts = later_opening_fixture()
        anchor, click = facts['singleViewReturns']['controlOwner']['clock'], nora['trace']['click']['clock']
        self.assertEqual((click['wallAt'] - click['performanceAfter']) - (anchor['wallAt'] - anchor['performanceAfter']), 13)
        G.opening(nora, facts)
        G.ordered_clocks([nora['before']['ui'], nora['trace']['click'], *nora['trace']['frames'], nora['opened']['ui']], facts)

    def test_local_motion_pairs_still_reject_false_wall_mapping_and_native_click_window(self):
        for target in ('frame', 'completion', 'native-window'):
            nora, facts = later_opening_fixture()
            if target == 'frame': nora['trace']['frames'][0]['clock']['wallAt'] += 7
            elif target == 'completion': nora['opened']['ui']['nora']['diagnostics']['events'][0]['clock']['wallAt'] += 7
            else: nora['trace']['click']['clock']['wallAt'] = nora['click']['observedAt'] + 2
            with self.subTest(target=target), self.assertRaisesRegex(ValueError, 'local renderer clock|posted native click'):
                G.opening(nora, facts)

    def test_local_motion_mapping_keeps_151ms_and_pre_completion_capture_refusals(self):
        nora, facts = later_opening_fixture(); click = nora['trace']['click']
        for row, delay in zip(nora['trace']['frames'][:3], (151, 170, 190)):
            at = click['at'] + delay; row.update(at=at, stamp=at-.1)
            row['clock'].update(performanceBefore=at, performanceAfter=at, wallAt=click['clock']['wallAt']+delay)
        nora['firstMovingDelayMs'] = 151
        with self.assertRaisesRegex(ValueError, 'exceeded150ms'): G.opening(nora, facts)
        nora, facts = later_opening_fixture()
        facts['pageCaptures'][0]['at'] = nora['opened']['ui']['nora']['diagnostics']['events'][0]['clock']['wallAt'] - 3
        nora['captureCalls'] = copy.deepcopy(facts['pageCaptures'])
        with self.assertRaisesRegex(ValueError, 'screenshot prework'): G.opening(nora, facts)

    def test_monotonic_observation_sequence_cannot_be_sorted_or_replayed(self):
        nora, facts = later_opening_fixture()
        for values in ([nora['opened']['ui'], nora['before']['ui']],
                       [nora['trace']['frames'][1], nora['trace']['frames'][0]]):
            with self.subTest(values=values), self.assertRaisesRegex(ValueError, 'observation sequence'):
                G.ordered_clocks(values, facts)

    def test_offset_does_not_hide_capture_before_actual_completion(self):
        nora, facts = opening_fixture()
        for value in (nora, facts): self.offset_renderer_clock(value, 48)
        # The old uncalibrated epoch sum is10252, but completion was observed
        # at10300 wall time. A capture at10270 is genuinely too early.
        facts['pageCaptures'][0]['at'] = 10270; nora['captureCalls'] = copy.deepcopy(facts['pageCaptures'])
        with self.assertRaisesRegex(ValueError, 'screenshot prework'): G.opening(nora, facts)

    def test_offset_keeps_the_exact_150ms_first_motion_limit(self):
        nora, facts = opening_fixture()
        for row, at in zip(nora['trace']['frames'][:3], (251, 270, 290)):
            row.update(at=at, clock=paired_clock_fixture(10000+at), stamp=at-.1)
        nora['firstMovingDelayMs'] = 151
        for value in (nora, facts): self.offset_renderer_clock(value, 48)
        with self.assertRaisesRegex(ValueError, 'exceeded150ms'): G.opening(nora, facts)

    def test_raf_clock_brackets_cannot_overlap_the_click_or_each_other(self):
        for which in ('click', 'frame'):
            nora, facts = opening_fixture()
            if which == 'click':
                nora['trace']['click']['clock'].update(performanceBefore=118, performanceAfter=122, wallAt=10118)
                nora['trace']['click']['at'] = 118; nora['click'].update(at=10118, observedAt=10122); nora['firstMovingDelayMs'] = 2
            else:
                nora['trace']['frames'][0]['clock']['performanceAfter'] = 124
                nora['trace']['frames'][1].update(at=122, stamp=121.9, clock=paired_clock_fixture(10122))
            with self.subTest(which=which), self.assertRaisesRegex(ValueError, 'reordered'): G.opening(nora, facts)

    def test_completion_must_follow_motion_and_precede_the_first_settled_frame(self):
        for at in (110, 229, 401):
            nora, facts = opening_fixture()
            nora['opened']['ui']['nora']['diagnostics']['events'][0].update(performanceNow=at, clock=paired_clock_fixture(10000+at))
            facts['pageCaptures'][0]['at'] = 10000+at+5; nora['captureCalls'] = copy.deepcopy(facts['pageCaptures'])
            with self.subTest(at=at), self.assertRaisesRegex(ValueError, 'last moving and first settled'): G.opening(nora, facts)

    def test_normal_motion_scope_restores_either_inherited_preference_before_the_next_case(self):
        for inherited in (False, True):
            nora, facts = motion_scope_fixture(inherited); G.motion_scope(nora, facts); G.opening(nora, facts)

    def test_normal_motion_scope_rejects_missing_foreign_uncleared_or_unrestored_evidence(self):
        changes = [lambda n, f: n.pop('motionMedia'),
                   lambda n, f: n['motionMedia'].update(schema=True),
                   lambda n, f: n['motionMedia'].update(scope='whole-fixture'),
                   lambda n, f: n['motionMedia'].update(method='fake'),
                   lambda n, f: n['motionMedia']['feature'].update(value='reduce'),
                   lambda n, f: n['motionMedia'].update(debuggerBefore=True),
                   lambda n, f: n['motionMedia'].update(debuggerScoped=False),
                   lambda n, f: n['motionMedia'].update(debuggerAfter=True),
                   lambda n, f: n['motionMedia'].update(cleanupError={'message': 'failed'}),
                   lambda n, f: n['motionMedia'].pop('clearedAt'),
                   lambda n, f: n['motionMedia'].update(appliedAt=10101),
                   lambda n, f: n['motionMedia'].update(clearedAt=10440),
                   lambda n, f: n['motionMedia']['scoped'].update(at=10093),
                   lambda n, f: n['motionMedia']['restored'].update(at=11001),
                   lambda n, f: n['motionMedia']['scoped'].update(reduced=True),
                   lambda n, f: n['motionMedia']['before'].update(reduced=1),
                   lambda n, f: n['motionMedia']['restored'].update(reduced=False),
                   lambda n, f: n['motionMedia']['scoped']['motion']['current'].update(generation=31),
                   lambda n, f: n['motionMedia']['restored']['motion']['current'].update(generation=32),
                   lambda n, f: n['click'].update(webContentsId=3),
                   lambda n, f: n['close'].update(tabId='page1'),
                   lambda n, f: n['trace']['click'].update(timeOrigin=9999)]
        for change in changes:
            nora, facts = motion_scope_fixture(True); change(nora, facts)
            with self.subTest(change=changes.index(change)), self.assertRaises(ValueError): G.motion_scope(nora, facts)
        for stage in ('before', 'scoped', 'restored'):
            for change in ({'webContentsId': 3}, {'timeOrigin': 10001}, {'animateType': 'undefined'}, {'performanceNow': -1}):
                nora, facts = motion_scope_fixture(); nora['motionMedia'][stage].update(change)
                with self.subTest(stage=stage, change=change), self.assertRaises(ValueError): G.motion_scope(nora, facts)
            for change in ({'active': True}, {'open': True}, {'preparing': True}, {'trayOpen': True}, {'settled': False}, {'trayHidden': False}, {'goal': 1}, {'progress': 1}):
                nora, facts = motion_scope_fixture(); nora['motionMedia'][stage]['motion'].update(change)
                with self.subTest(stage=stage, change=change), self.assertRaises(ValueError): G.motion_scope(nora, facts)
            for change in ({'phase': 'open'}, {'goal': False}, {'preparing': True}, {'movement': {}}, {'shade': {}}, {'generation': True}):
                nora, facts = motion_scope_fixture(); nora['motionMedia'][stage]['motion']['current'].update(change)
                with self.subTest(stage=stage, change=change), self.assertRaises(ValueError): G.motion_scope(nora, facts)

    def test_normal_motion_shell_owner_rejects_booleans_even_when_the_real_id_is_one(self):
        nora, facts = motion_scope_fixture()
        facts['singleViewReturns']['controlOwner']['webContentsId'] = 1
        for stage in ('before', 'scoped', 'restored'): nora['motionMedia'][stage]['webContentsId'] = 1
        for key in ('click', 'close'): nora[key]['webContentsId'] = 1
        G.motion_scope(nora, facts)
        for target in ('owner', 'before', 'scoped', 'restored', 'click', 'close'):
            bad, report = copy.deepcopy(nora), copy.deepcopy(facts)
            row = report['singleViewReturns']['controlOwner'] if target == 'owner' else bad[target] if target in ('click', 'close') else bad['motionMedia'][target]
            row['webContentsId'] = True
            with self.subTest(target=target), self.assertRaises(ValueError): G.motion_scope(bad, report)

    def test_normal_motion_precondition_cannot_replace_the_original_moving_frame_gate(self):
        nora, facts = motion_scope_fixture(True)
        for row in nora['trace']['frames']: row.update(progress=1, state='open')
        G.motion_scope(nora, facts)
        with self.assertRaisesRegex(ValueError, 'exceeded150ms'): G.opening(nora, facts)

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
        frame = {'at': 105, 'clock': paired_clock_fixture(10105), 'stamp': 104.9, 'progress': None, 'state': 'closed', 'transform': 'none',
                 'bounds': {'x': 0, 'y': 0, 'width': 0, 'height': 0}, 'overlay': False, 'holdsNative': False}
        nora['trace']['frames'].insert(0, frame); G.opening(nora, facts)
        frame['bounds']['height'] = -1
        with self.assertRaises(ValueError): G.opening(nora, facts)

    def test_actual_first_motion_151ms_is_rejected_even_with_consistent_report(self):
        nora, facts = opening_fixture()
        for row, at in zip(nora['trace']['frames'][:3], (251, 270, 290)):
            row.update(at=at, clock=paired_clock_fixture(10000+at), stamp=at - .1)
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


def single_grid_ledger():
    """Explicitly modeled AppKit/DOM/View boundary; never an installed receipt.

    This exercises the complete new independent predicate plus the unchanged
    input, page identity and native geometry readers, without invented PNGs.
    Actual main/renderer constructors are exercised by the paired Node controls.
    """
    facts = {'synthetic': True, 'actualInstalled': False, 'schema': 1, 'version': '6.0.65', 'platform': 'darwin', 'pid': 55,
             'startedAt': 10000, 'completedAt': 60000, 'rooms': ['desk-1', 'desk-2'], 'initialPages': [], 'originalPages': [], 'nativeInputs': [], 'swipeRequests': []}
    tree = {'axis': 'x', 'ratio': .5, 'a': {'axis': 'y', 'ratio': .5, 'a': {'id': 'p1'}, 'b': {'id': 'p2'}},
            'b': {'axis': 'y', 'ratio': .5, 'a': {'id': 'p3'}, 'b': {'id': 'p4'}}}
    for index in range(1, 9):
        facts['initialPages'].append({'id': 'page-'+str(index), 'index': index, 'desk': facts['rooms'][(index-1)//4], 'webContentsId': 100+index,
             'url': 'http://127.0.0.1:2345/page/'+str(index)+'/', 'navigationEpoch': 3, 'identity': 'identity-'+str(index), 'timeOrigin': 1000+index,
             'field': 'preserved-'+str(index)+'-данные', 'scrollX': 0, 'scrollY': 130+index,
             'cookie': 'mouse631_'+str(index)+'=identity-'+str(index), 'ticks': 1, 'viewport': {'width': 594, 'height': 364}})
    for index in range(4): facts['originalPages'].append({'id': 'original-'+str(index), 'webContentsId': 200+index, 'url': 'http://127.0.0.1:2345/chat/'+str(index), 'navigationEpoch': 2})
    content = {'x': 10, 'y': 20, 'width': 1200, 'height': 800}; observations = []
    native_phase = {'attached': True, 'held': False, 'serial': 0, 'gesture': 0, 'at': 10000, 'timestamp': 1, 'releasedAt': 0, 'windowNumber': 19, 'phase': 'none', 'momentum': 'none'}

    def native_map(at, room):
        result = {'at': at, 'activeRoom': room, 'project': 'normal', 'count': 12, 'pages': []}; observations.append(result)
        for page in facts['initialPages'] + facts['originalPages']:
            result['pages'].append({'id': page['id'], 'key': page['id'], 'project': 'normal', 'desk': page.get('desk', 'desk-3'), 'requestedURL': page['url'],
                 'url': page['url'], 'webContentsId': page['webContentsId'], 'navigationEpoch': page['navigationEpoch'], 'loading': False, 'mainFrameLoading': False,
                 'error': '', 'samePage': True, 'sameWebContents': True, 'recordSamePage': True, 'destroyed': False})
        result['pages'].sort(key=lambda row: row['id']); return result

    def native(room, classic=''):
        rows = []
        for page in facts['initialPages']:
            i = page['index']-1; bounds = {'x': i % 2*600, 'y': i % 4//2*370+60, 'width': 594, 'height': 364}
            if page['id'] == classic: bounds = {'x': 0, 'y': 60, 'width': 1200, 'height': 740}
            visible = page['id'] == classic if classic else page['desk'] == room
            rows.append({'tabId': page['id'], 'index': page['index'], 'desk': page['desk'], 'webContentsId': page['webContentsId'], 'bounds': copy.deepcopy(bounds),
                         'actualBounds': copy.deepcopy(bounds), 'viewBounds': copy.deepcopy(bounds), 'parentBounds': None,
                         'visible': visible, 'parentVisible': True, 'cachedVisible': visible, 'attached': True})
        return {'content': copy.deepcopy(content), 'shellLast': True, 'shellVisible': True, 'pages': rows, 'order': [page['id'] for page in facts['initialPages']] + ['shell']}

    def ui(at, room, classic='', result=None):
        ids = [page['id'] for page in facts['initialPages'] if page['desk'] == room]
        return {'at': at, 'performanceNow': at-1000, 'timeOrigin': 1000, 'clock': paired_clock_fixture(at, 1000), 'desktop': room, 'private': False, 'overlay': False, 'nora': {'open': False}, 'hud': {'hidden': True},
                'held': False, 'peek': {'hidden': True, 'images': []}, 'gesture': {'running': False, 'currentId': '', 'lastResult': copy.deepcopy(result)},
                'room': {'desktopId': room, 'tree': copy.deepcopy(tree), 'slots': dict(zip(['p1', 'p2', 'p3', 'p4'], ids)), 'pinnedPanes': {}, 'tabOrder': ids,
                         'active': 'p1', 'classicTabId': classic, 'focusPane': '', 'focusAI': False, 'mode': 'classic' if classic else 'grid', 'switching': False}}

    def snapshot(at, room, classic='', result=None):
        pages = copy.deepcopy(facts['initialPages'])
        for page in pages:
            page['ticks'] = 5
            if page['id'] == classic: page['viewport'] = {'width': 1200, 'height': 740}
        return {'startedAt': at, 'completedAt': at+10, 'retention': native_map(at, room), 'retentionAfter': native_map(at+10, room),
                'native': native(room, classic), 'nativePhase': copy.deepcopy(native_phase), 'pages': pages, 'ui': ui(at+5, room, classic, result)}

    def post_input(at, page, layout, dx, phase='none', momentum='none'):
        nonlocal native_phase
        selected = next((row for row in layout['pages'] if row['tabId'] == page['id']), None); local = {'x': selected['bounds']['width']-94, 'y': 200} if selected else {'x': 60, 'y': 760}
        target = {'selector': '#gesture-pad' if selected else '#desktops-button', 'tabId': page['id'], 'webContentsId': page['webContentsId'], 'contentBounds': copy.deepcopy(content),
                  'viewOffset': copy.deepcopy(selected['actualBounds']) if selected else {'x': 0, 'y': 0}, 'zoom': 1, 'clientPoint': local,
                  'point': {'x': content['x']+(selected['bounds']['x'] if selected else 0)+local['x'], 'y': content['y']+(selected['bounds']['y'] if selected else 0)+local['y']}}
        prior = copy.deepcopy(native_phase)
        native_phase = {**native_phase, 'phase': phase, 'momentum': momentum, 'held': phase in ('began', 'changed'), 'at': at+1, 'timestamp': at/1000, 'serial': native_phase['serial']+1}
        if phase == 'began': native_phase.update(gesture=native_phase['gesture']+1, releasedAt=0)
        if phase == 'ended': native_phase['releasedAt'] = at+1
        action = {'action': 'scroll', 'source': 'CGEvent', 'pid': 55, **copy.deepcopy(target), 'deltaX': dx if selected else 0, 'deltaY': 0 if selected else dx, 'phase': phase, 'momentum': momentum,
                  'at': at, 'posted': True, 'observedAt': at+2, 'nativeBefore': prior, 'nativeAfter': copy.deepcopy(native_phase)}
        position = len(facts['nativeInputs']); facts['nativeInputs'].append(action); return position, target

    def ack(at, page, count, dx=None):
        return {'at': at+2, 'tabId': page['id'], 'webContentsId': page['webContentsId'], 'identity': page['identity'], 'timeOrigin': page['timeOrigin'],
                'start': count, 'count': count+(dx is not None), 'events': [] if dx is None else [{'at': at+1, 'trusted': True, 'target': page.get('eventTarget', 'gesture-pad'), 'deltaX': dx if page['id'] else 0, 'deltaY': 0 if page['id'] else dx, 'deltaMode': 0}]}

    proof = facts['singleViewReturns'] = {'schema': 1, 'scope': {'platform': 'darwin', 'version': '6.0.65', 'pid': 55, 'shellWebContentsId': 5},
                'phaseSource': 'AppKit-scroll-phases', 'nativeReleaseObserved': True, 'physicalUserDeviceVerified': False, 'holdMs': 2400, 'quietMs': 280,
                'complete': True, 'before': native_map(10005, facts['rooms'][0]), 'cases': []}
    proof['controlOwner'] = {'webContentsId': 5, 'identity': 'shell:5', 'timeOrigin': 1000, 'clock': paired_clock_fixture(10010, 1000)}
    counters = {'page-1': 0, 'page-5': 0, None: 0}
    for case_index, input_direction in enumerate(('left', 'right', 'up', 'down')):
        axis = 'x' if case_index < 2 else 'y'; surface = 'page' if axis == 'x' else 'control'; direction = 'left' if input_direction in ('left', 'down') else 'right'; room_index = 0 if direction == 'left' else 1
        start = 11000+10000*case_index; room = facts['rooms'][room_index]; page = facts['initialPages'][4*room_index]; dx = (1 if direction == 'left' else -1)*(56 if axis == 'x' else 32)
        owner = page if surface == 'page' else {**proof['controlOwner'], 'id': None, 'eventTarget': 'desktops-button'}; count = counters[owner['id']]
        result = {'id': 'single-'+str(case_index), 'from': room, 'to': room, 'completed': False, 'returnedToGrid': True}
        packet = {'id': result['id'], 'source': 'trusted-wheel', 'surface': surface, 'direction': direction, 'from': room, 'to': room, 'tabId': page['id'] if surface == 'page' else '',
                  'classicTabId': page['id'], 'returnToGrid': True, 'gesture': {'direction': direction, 'axis': axis, 'count': 2, 'distance': 112 if axis == 'x' else 64, 'startedAt': start+501}}
        calibration_index, _ = post_input(start+20, owner, native(room), 2)
        row = {'inputDirection': input_direction, 'axis': axis, 'surface': surface, 'direction': direction, 'originRoom': room, 'adjacentRoom': facts['rooms'][1-room_index], 'classicTabId': page['id'], 'startedAt': start,
               'completedAt': start+5680, 'stage': 'complete', 'complete': True,
               'calibration': {'inputIndex': calibration_index, 'beforeCount': count, 'ack': ack(start+20, owner, count, 2), 'quiet': ui(start+400, room)},
               'baseline': snapshot(start+420, room), 'before': snapshot(start+450, room, page['id']),
               'entry': {'requestedAt': start+431, 'shown': True, 'context': {'startedAt': start+432, 'accepted': True, 'completedAt': start+433}, 'native': native(room, page['id'])},
               'requestsStart': case_index, 'requestsEnd': case_index+1, 'request': copy.deepcopy(packet), 'posts': []}
        facts['swipeRequests'].append({'at': start+582, 'packet': packet})
        count += 1
        phases = [('recognition', 'began', 'none', 500), ('recognition', 'changed', 'none', 580)]
        phases += [('held-tail', 'changed', 'none', at) for at in (3010, 3030, 3050)]
        phases += [('end', 'ended', 'none', 3070), ('momentum', 'none', 'began', 3100)] + [('momentum', 'none', 'changed', at) for at in (3460, 3820, 4180)] + [('momentum-end', 'none', 'ended', 4530)]
        for n, (role, phase, momentum, delay) in enumerate(phases):
            at = start+delay; prior_classic = page['id'] if n <= 1 else ''; current_classic = page['id'] if n == 0 else ''; zero = role in ('end', 'momentum-end')
            layout = native(room, prior_classic); position, target = post_input(at, owner, layout, 0 if zero else dx, phase, momentum)
            post = {'role': role, 'index': position, 'target': target, 'ack': ack(at, owner, count, None if zero else dx), 'retention': native_map(at-4, room),
                    'preInput': {'at': at-2, 'native': layout, 'retention': native_map(at-1, room)},
                    'state': ui(at+3, room, current_classic, result if n >= 1 else None), 'native': native(room, current_classic),
                    'bankActive': room, 'requestsEnd': case_index+(n >= 1)}
            count = post['ack']['count']
            if n >= 2: post['afterReturn'] = True
            row['posts'].append(post)
            if n == 1:
                row['returned'] = snapshot(start+584, room, result=result); row['returned']['complete'] = True
                row['holdStartedAt'] = start+595; row['stationary'] = snapshot(start+2995, room, result=result)
        row['streamStoppedAt'] = start+4534; row['quiet'] = {'ack': ack(start+5650, owner, count), 'observedAt': start+5653}
        row['after'] = snapshot(start+5660, room, result=result); proof['cases'].append(row); counters[owner['id']] = count
    proof['after'] = native_map(47400, facts['rooms'][0]); proof['observerReset'] = {'at': 47420, 'tabId': facts['initialPages'][0]['id'], 'before': 10, 'after': 0}
    proof['nextGridRequestIndex'] = 4; proof['completedAt'] = 47430
    # Model the unchanged producer's 17 native inputs: eight page-gesture
    # phases, Nora open/close, four Nora-wheel inputs, lock begin/cancel, and
    # privacy open. This is still a predicate fixture, not a full OS receipt.
    page = facts['initialPages'][0]; layout = native(facts['rooms'][0])
    shell = {**proof['controlOwner'], 'id': None}

    def legacy_scroll(at, dx, phase='none', momentum='none', control=False):
        position, _ = post_input(at, shell if control else page, layout, dx, phase, momentum)
        action = facts['nativeInputs'][position]
        if control: action['selector'] = '#desktop-tray .desktop-list'
        return copy.deepcopy(action)

    def legacy_click(at, selector):
        action = modeled_shell_click(facts, at, selector); facts['nativeInputs'].append(action)
        return copy.deepcopy(action)

    gesture = facts['pageGesture'] = {'before': {'ui': {'at': 48000}}, 'begin': legacy_scroll(48010, 2, 'began')}
    gesture['small'] = legacy_scroll(48020, 8, 'changed')
    gesture['changes'] = [legacy_scroll(50500, 56, 'changed'), legacy_scroll(50520, 56, 'changed')]
    gesture['extra'] = legacy_scroll(50620, 200, 'changed'); gesture['end'] = legacy_scroll(50720, 0, 'ended')
    gesture['momentum'] = legacy_scroll(50730, 80, 'none', 'began'); legacy_scroll(51420, 0, 'none', 'ended')
    gesture['after'] = {'ui': {'at': 52000, 'gesture': {'lastResult': {'id': 'grid-3', 'from': 'desk-1', 'to': 'desk-2', 'completed': True}}}}
    facts['swipeRequests'].append({'at': 50525, 'packet': {'id': 'grid-3', 'source': 'trusted-wheel', 'surface': 'page', 'direction': 'left', 'from': 'desk-1', 'to': 'desk-2'}})
    facts['nora'] = {'click': legacy_click(52200, '#desktops-button'), 'close': legacy_click(52400, '#desks-close')}
    facts['noraWheel'] = {'open': legacy_click(52500, '#desktops-button'), 'calibrationInput': legacy_scroll(52600, 2, control=True),
                         'input': legacy_scroll(52700, 80, control=True), 'close': legacy_click(52900, '#desks-close')}
    legacy_scroll(53000, 8, 'began'); legacy_scroll(53100, 0, 'cancelled'); legacy_click(53200, '#desktops-button')
    for sequence, value in enumerate(sorted(observations, key=lambda value: value['at'])): value['sequence'] = sequence
    return facts


def modeled_shell_click(facts, at, selector='#desktops-button'):
    index = facts['singleViewReturns']['cases'][2]['calibration']['inputIndex']
    action = copy.deepcopy(facts['nativeInputs'][index])
    for key in ('deltaX', 'deltaY', 'phase', 'momentum', 'nativeBefore', 'nativeAfter'): action.pop(key)
    action.update(action='click', selector=selector, at=at, observedAt=at+2, events=[{
        'type': 'click', 'trusted': True, 'matches': True, 'selector': selector,
        'at': at+1, 'x': action['clientPoint']['x'], 'y': action['clientPoint']['y']}])
    return action


class SingleGridGestureContracts(unittest.TestCase):
    def checked(self, facts): return G.single_view_returns(facts, G.inputs(facts))

    @staticmethod
    def drifting_clocks():
        facts = single_grid_ledger(); anchor = facts['singleViewReturns']['controlOwner']['clock']['wallAt']
        def drift(value):
            if isinstance(value, dict):
                clock = value.get('clock')
                if isinstance(clock, dict):
                    offset = (clock['wallAt'] - anchor) * .0005
                    clock['performanceBefore'] -= offset; clock['performanceAfter'] -= offset
                    if 'performanceNow' in value: value['performanceNow'] -= offset
                for key, child in value.items():
                    if key != 'clock': drift(child)
            elif isinstance(value, list):
                for child in value: drift(child)
        drift(facts); return facts

    def test_four_direction_clock_drift_preserves_actual_native_and_host_windows(self):
        facts = self.drifting_clocks()
        self.assertIs(self.checked(facts), facts['singleViewReturns'])

    def test_causal_clock_order_and_original_wall_bounds_cannot_be_substituted(self):
        for mutation in ('reordered', 'overlap', 'host-window', 'native-ack', 'initial-anchor'):
            facts = self.drifting_clocks(); case = facts['singleViewReturns']['cases'][2]
            if mutation in ('reordered', 'overlap'):
                point = case['before']['ui']; before = case['baseline']['ui']['clock']['performanceAfter']
                point['clock'].update(performanceBefore=before-1, performanceAfter=before+1 if mutation == 'overlap' else before-1)
                point['performanceNow'] = point['clock']['performanceAfter']
            elif mutation == 'host-window':
                point = case['stationary']['ui']; point['at'] = point['clock']['wallAt'] = case['stationary']['completedAt'] + 1
            elif mutation == 'native-ack':
                post = case['posts'][0]; post['state']['at'] = post['state']['clock']['wallAt'] = post['ack']['at'] - 1
            else:
                facts['singleViewReturns']['controlOwner']['clock']['wallAt'] = facts['singleViewReturns']['cases'][0]['startedAt'] + 1
            with self.subTest(mutation=mutation), self.assertRaisesRegex(ValueError, 'observation sequence|readback crossed|predates its actual event ACK|initial shell clock'):
                self.checked(facts)

    def test_native_input_prefix_must_begin_at_zero_and_have_no_gaps(self):
        facts = single_grid_ledger(); proof = facts['singleViewReturns']
        prefix_end = proof['cases'][-1]['posts'][-1]['index'] + 1
        self.assertEqual(prefix_end, 48); self.assertEqual(len(facts['nativeInputs']) - prefix_end, 17)
        self.checked(facts)
        for case_index, at in ((0, 10500), (1, 19000)):
            with self.subTest(case=case_index):
                bad = copy.deepcopy(facts); rows = bad['singleViewReturns']['cases']
                position = rows[case_index]['calibration']['inputIndex']
                bad['nativeInputs'].insert(position, modeled_shell_click(bad, at))
                for row in rows[case_index:]:
                    row['calibration']['inputIndex'] += 1
                    for post in row['posts']: post['index'] += 1
                G.inputs(bad)  # The refusal must come from complete consumption, not malformed input.
                with self.assertRaisesRegex(ValueError, 'exact input prefix from zero'): self.checked(bad)

    def test_retained_native_input_suffix_preserves_15_to_40_boundary(self):
        # Count-boundary controls intentionally cover only the two ledger
        # predicates; trimming/adding rows is not a complete legacy scenario.
        for count in (14, 15, 17, 40, 41):
            with self.subTest(suffix=count):
                facts = single_grid_ledger(); prefix_end = facts['singleViewReturns']['cases'][-1]['posts'][-1]['index'] + 1
                if count < 17: del facts['nativeInputs'][prefix_end + count:]
                for index in range(17, count): facts['nativeInputs'].append(modeled_shell_click(facts, 54000 + (index-17)*5))
                G.inputs(facts)
                if 15 <= count <= 40: self.assertIs(self.checked(facts), facts['singleViewReturns'])
                else:
                    with self.assertRaisesRegex(ValueError, 'original 15..40 bound'): self.checked(facts)

    def test_first_suffix_input_and_next_request_bind_the_original_grid_begin(self):
        facts = single_grid_ledger(); proof = facts['singleViewReturns']; prefix_end = proof['cases'][-1]['posts'][-1]['index'] + 1
        self.assertEqual(facts['nativeInputs'][prefix_end], facts['pageGesture']['begin'])
        next_index = proof['nextGridRequestIndex']; self.assertEqual(next_index, proof['cases'][-1]['requestsEnd'])
        self.assertEqual(facts['swipeRequests'][next_index]['packet']['id'], facts['pageGesture']['after']['ui']['gesture']['lastResult']['id'])
        self.checked(facts)
        # A second valid began is still a member of the ledger and precedes
        # the following request, but cannot replace the first retained input.
        bad = copy.deepcopy(facts); later = copy.deepcopy(bad['nativeInputs'][prefix_end])
        later.update(at=48015, observedAt=48017, nativeBefore=copy.deepcopy(later['nativeAfter']))
        later['nativeAfter'].update(at=48016, timestamp=48.015, serial=later['nativeAfter']['serial']+1, gesture=later['nativeAfter']['gesture']+1)
        bad['nativeInputs'].insert(prefix_end+1, later); bad['pageGesture']['begin'] = copy.deepcopy(later)
        G.inputs(bad)
        with self.assertRaisesRegex(ValueError, 'following grid request is not a new actual AppKit gesture'): self.checked(bad)
        for next_index in (3, 5):
            with self.subTest(nextGridRequestIndex=next_index):
                bad = copy.deepcopy(facts); bad['singleViewReturns']['nextGridRequestIndex'] = next_index
                with self.assertRaisesRegex(ValueError, 'following distinct original grid request'): self.checked(bad)

    def test_main_request_prefix_has_no_unclaimed_dispatch_between_cases(self):
        facts = single_grid_ledger(); self.checked(facts)
        extra = copy.deepcopy(facts['swipeRequests'][0]); extra['at'] = 19000; extra['packet']['id'] = 'unclaimed-extra-request'
        facts['swipeRequests'].insert(1, extra)
        for row in facts['singleViewReturns']['cases'][1:]:
            row['requestsStart'] += 1; row['requestsEnd'] += 1
            for post in row['posts']: post['requestsEnd'] += 1
        facts['singleViewReturns']['nextGridRequestIndex'] += 1
        G.inputs(facts)
        with self.assertRaisesRegex(ValueError, 'exactly one original main-process request'): self.checked(facts)

    def test_actual_four_direction_phase_ledger_requires_classic_and_following_grid_counterexample(self):
        facts = single_grid_ledger(); self.assertFalse(facts['actualInstalled']); self.assertTrue(facts['synthetic']); self.assertIs(self.checked(facts), facts['singleViewReturns'])
        baseline = facts['singleViewReturns']['cases'][0]['baseline']; G.snapshot(baseline, facts, 'desk-1')
        absent = copy.deepcopy(facts); del absent['singleViewReturns']
        with self.assertRaisesRegex(ValueError, 'mandatory actual single-view'): self.checked(absent)
        changes = [lambda f: f['singleViewReturns']['cases'][0].update(before=copy.deepcopy(baseline)),
                   lambda f: f['swipeRequests'][-1]['packet'].update(to='desk-1'),
                   lambda f: f['pageGesture']['after']['ui']['gesture']['lastResult'].update(completed=False)]
        for change in changes:
            bad = copy.deepcopy(facts); change(bad)
            with self.assertRaises(ValueError): self.checked(bad)

    def test_scope_context_ownership_and_completion_refusals(self):
        changes = [
            lambda f: f['singleViewReturns']['cases'].reverse(),
            lambda f: f['singleViewReturns']['cases'].pop(),
            lambda f: f['singleViewReturns']['cases'][2].update(surface='page'),
            lambda f: f['singleViewReturns']['cases'][2].update(axis='x'),
            lambda f: f['singleViewReturns']['controlOwner'].update(webContentsId=101),
            lambda f: f['singleViewReturns']['controlOwner'].update(timeOrigin=999),
            lambda f: f['singleViewReturns']['cases'][2]['posts'][3]['ack'].update(webContentsId=101),
            lambda f: f['singleViewReturns']['scope'].update(platform='win32'),
            lambda f: f['singleViewReturns']['scope'].update(pid=55.0),
            lambda f: f['singleViewReturns']['scope'].update(shellWebContentsId=101),
            lambda f: f['singleViewReturns'].update(physicalUserDeviceVerified=True),
            lambda f: f['singleViewReturns'].update(nativeReleaseObserved=False),
            lambda f: f['singleViewReturns'].update(holdMs=2400.0),
            lambda f: f['singleViewReturns']['cases'][0]['entry'].update(shown=False),
            lambda f: f['singleViewReturns']['cases'][0]['entry']['context'].update(accepted=False),
            lambda f: f['singleViewReturns']['cases'][0]['before']['ui']['room'].update(classicTabId='', mode='grid'),
            lambda f: f['singleViewReturns']['cases'][0]['returned']['ui']['gesture']['lastResult'].update(returnedToGrid=False),
            lambda f: f['singleViewReturns']['cases'][0]['returned']['ui']['gesture']['lastResult'].update(completed=True),
            lambda f: f['singleViewReturns']['cases'][0].update(requestsEnd=0),
            lambda f: f['singleViewReturns']['cases'][0]['before']['pages'][0].update(field='lost draft'),
            lambda f: f['singleViewReturns']['cases'][0]['before']['pages'][0].update(timeOrigin=999),
            lambda f: f['singleViewReturns']['cases'][0]['after']['pages'][0]['viewport'].update(width=1200),
            lambda f: f['singleViewReturns']['observerReset'].update(before=0),
            lambda f: f['singleViewReturns'].update(nextGridRequestIndex=True),
        ]
        for change in changes:
            facts = single_grid_ledger(); change(facts)
            with self.assertRaises(ValueError): self.checked(facts)
        for field, value in [('from', 'other'), ('to', 'desk-2'), ('returnToGrid', False), ('classicTabId', 'page-2')]:
            facts = single_grid_ledger(); facts['swipeRequests'][0]['packet'][field] = value; facts['singleViewReturns']['cases'][0]['request'][field] = value
            with self.assertRaises(ValueError): self.checked(facts)

    def test_all_native_pages_geometry_and_trusted_event_refusals(self):
        for field, value in [('samePage', False), ('sameWebContents', False), ('recordSamePage', False), ('destroyed', True), ('webContentsId', 101.0), ('navigationEpoch', 4), ('loading', 1), ('mainFrameLoading', True), ('error', 'renderer gone'), ('url', 'https://foreign.invalid/'), ('desk', 'desk-2')]:
            facts = single_grid_ledger(); row = next(row for row in facts['singleViewReturns']['cases'][0]['posts'][5]['retention']['pages'] if row['id'] == 'page-1'); row[field] = value
            with self.assertRaises(ValueError): self.checked(facts)
        changes = [
            lambda f: f['singleViewReturns']['cases'][1]['after']['retention']['pages'].pop(0),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][3]['preInput']['retention'].update(sequence=0),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][3]['ack']['events'][0].update(trusted=False),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][3]['ack']['events'][0].update(target='other-page'),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][3]['ack']['events'].clear(),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][3]['ack'].update(webContentsId=105),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][3]['ack'].update(timeOrigin=1001.0),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][3]['ack'].update(count=5.0),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][3].update(index=True),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][8].update(bankActive='desk-2'),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][8].update(afterReturn=False),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][8].update(requestsEnd=2),
            lambda f: f['singleViewReturns']['cases'][0]['quiet']['ack'].update(count=22),
        ]
        for change in changes:
            facts = single_grid_ledger(); change(facts)
            with self.assertRaises(ValueError): self.checked(facts)
        for position, layout in [(0, 'baseline'), (8, 'before')]:
            facts = single_grid_ledger(); case = facts['singleViewReturns']['cases'][0]; case['posts'][position]['preInput']['native'] = copy.deepcopy(case[layout]['native'])
            with self.assertRaises(ValueError): self.checked(facts)

        for stage in ('post', 'calibration'):
            for key, value in [('webContentsId', 9001), ('selector', '#desks-close')]:
                facts = single_grid_ledger(); case = facts['singleViewReturns']['cases'][2]
                position = case['posts'][0]['index'] if stage == 'post' else case['calibration']['inputIndex']
                facts['nativeInputs'][position][key] = value
                if stage == 'post': case['posts'][0]['target'][key] = value
                with self.assertRaises(ValueError): self.checked(facts)

    def test_same_held_phase_native_release_and_inertia_cannot_be_quiet_or_another_gesture(self):
        changes = [
            lambda f: f['singleViewReturns']['cases'][0]['stationary']['nativePhase'].update(held=False),
            lambda f: f['singleViewReturns']['cases'][0]['stationary']['nativePhase'].update(gesture=2),
            lambda f: f['singleViewReturns']['cases'][0].update(holdStartedAt=13900),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][6].update(role='held-tail'),
            lambda f: f['singleViewReturns']['cases'][0]['returned']['ui']['hud'].update(hidden=False),
            lambda f: f['singleViewReturns']['cases'][0]['returned']['ui']['peek']['images'].append({'src': 'foreign'}),
            lambda f: f['nativeInputs'][f['singleViewReturns']['cases'][0]['posts'][6]['index']]['nativeAfter'].update(gesture=2),
            lambda f: f['nativeInputs'][f['singleViewReturns']['cases'][0]['posts'][5]['index']]['nativeAfter'].update(held=True),
            lambda f: f['nativeInputs'][f['singleViewReturns']['cases'][0]['posts'][5]['index']]['nativeAfter'].update(releasedAt=0),
            lambda f: f['nativeInputs'][f['singleViewReturns']['cases'][0]['posts'][6]['index']]['nativeAfter'].update(releasedAt=14000),
            lambda f: f['nativeInputs'][f['singleViewReturns']['cases'][0]['posts'][6]['index']]['nativeBefore'].update(serial=400),
            lambda f: f['singleViewReturns']['cases'][0]['quiet']['ack'].update(at=15600),
            lambda f: f['pageGesture']['begin']['nativeAfter'].update(gesture=2),
        ]
        for change in changes:
            facts = single_grid_ledger(); change(facts)
            with self.assertRaises(ValueError): self.checked(facts)

    def test_momentum_began_requires_the_prompt_actual_native_end_and_same_identity(self):
        facts = single_grid_ledger(); posts = facts['singleViewReturns']['cases'][0]['posts']
        end, began = (facts['nativeInputs'][posts[index]['index']] for index in (5, 6))
        G.momentum_handoff(end, began)
        fractional_end, fractional_begin = copy.deepcopy(end), copy.deepcopy(began)
        fractional_end['nativeAfter']['at'] += .5; fractional_begin['nativeBefore'] = copy.deepcopy(fractional_end['nativeAfter'])
        fractional_begin['at'] = int(fractional_end['nativeAfter']['at'])
        G.momentum_handoff(fractional_end, fractional_begin)
        mutations = [
            lambda row: row.update(momentum='changed'),
            lambda row: row.update(at=end['nativeAfter']['at'] + 100),
            lambda row: row['nativeAfter'].update(at=end['nativeAfter']['at'] + 100),
            lambda row: row['nativeAfter'].update(timestamp=end['nativeAfter']['timestamp'] + .100001),
            lambda row: row['nativeBefore'].update(serial=999),
            lambda row: row['nativeAfter'].update(serial=end['nativeAfter']['serial'] + 2),
            lambda row: row['nativeAfter'].update(gesture=999),
            lambda row: row['nativeAfter'].update(windowNumber=999),
            lambda row: row['nativeAfter'].update(releasedAt=end['nativeAfter']['releasedAt'] + 1),
            lambda row: row['nativeAfter'].update(held=True),
        ]
        for index, mutate in enumerate(mutations):
            candidate = copy.deepcopy(began); mutate(candidate)
            with self.subTest(mutation=index), self.assertRaises(ValueError):
                G.momentum_handoff(end, candidate)

    def test_each_native_single_grid_stream_begins_momentum_once(self):
        for case_index in range(4):
            facts = single_grid_ledger(); posts = facts['singleViewReturns']['cases'][case_index]['posts']
            first = facts['nativeInputs'][posts[6]['index']]
            first['momentum'] = first['nativeAfter']['momentum'] = 'changed'
            with self.subTest(case=case_index, failure='missing began'), self.assertRaises(ValueError):
                self.checked(facts)
            facts = single_grid_ledger(); posts = facts['singleViewReturns']['cases'][case_index]['posts']
            later = facts['nativeInputs'][posts[7]['index']]
            later['momentum'] = later['nativeAfter']['momentum'] = 'began'
            with self.subTest(case=case_index, failure='repeated began'), self.assertRaises(ValueError):
                self.checked(facts)

    def test_zero_delta_dom_delivery_is_optional_but_cannot_replace_native_release(self):
        facts = single_grid_ledger(); case = facts['singleViewReturns']['cases'][0]; post = case['posts'][5]; action = facts['nativeInputs'][post['index']]
        post['ack']['events'] = [{'at': action['at']+1, 'trusted': True, 'target': 'gesture-pad', 'deltaX': 0, 'deltaY': 0, 'deltaMode': 0}]; post['ack']['count'] += 1
        for later in case['posts'][6:]: later['ack']['start'] += 1; later['ack']['count'] += 1
        case['quiet']['ack']['start'] += 1; case['quiet']['ack']['count'] += 1; facts['singleViewReturns']['observerReset']['before'] += 1
        self.checked(facts)
        action['nativeAfter']['phase'] = 'changed'
        with self.assertRaises(ValueError): self.checked(facts)




def grid_delivery_fixture():
    """Controlled delivery for the real policy contract; not an installed proof."""
    page = {'id': 'owned', 'webContentsId': 109, 'identity': 'owned-lifetime', 'timeOrigin': 100.25}
    gesture = {'before': {'pages': [page], 'ui': {'timeOrigin': 50.25}}, 'selected': {'ui': {'at': 4200}}}
    inputs, events = [], []
    before = {'serial': 48, 'gesture': 4, 'ownerSerial': 37, 'routing': {'forwarded': False}}
    for index, (at, dx, phase) in enumerate([(1000, 2, 'began'), (1100, -8, 'changed'), (4000, -56, 'changed'), (4100, -56, 'changed')]):
        route = {'ownerSerial': 49, 'acceptedSerial': 50 if index >= 2 else 0, 'passive': index >= 2, 'forwarded': index >= 2,
                 'originalHit': index < 2, 'passiveHit': index >= 2, 'attached': True, 'visible': True, 'inside': True}
        after = {'serial': 49+index, 'gesture': 5, 'ownerSerial': 49, 'routing': route}
        inputs.append({'action': 'scroll', 'at': at, 'observedAt': at+20, 'phase': phase, 'momentum': 'none', 'deltaX': dx, 'deltaY': 0, 'nativeBefore': copy.deepcopy(before), 'nativeAfter': after})
        before = after
        events.append({'at': at+25, 'trusted': True, 'target': 'gesture-pad', 'deltaX': -dx, 'deltaY': 0, 'deltaMode': 0})
    gesture.update(begin=inputs[0], small=inputs[1], changes=inputs[2:], calibration=events[0])
    def observed(at, rows):
        return {'startedAt': at, 'completedAt': at+2,
                'page': {'at': at+1, 'identity': page['identity'], 'timeOrigin': page['timeOrigin'], 'count': len(rows), 'events': copy.deepcopy(rows)},
                'shell': {'at': at+1, 'timeOrigin': 50.25, 'count': 0, 'events': []}}
    gesture['delivery'] = {'pageId': 'owned', 'pageWebContentsId': 109, 'shellWebContentsId': 10, 'before': observed(990, []), 'selected': observed(4140, events)}
    return gesture, inputs


class PassiveGridDeliveryTests(unittest.TestCase):
    def test_exact_trusted_page_delivery_and_two_guarded_native_changes(self):
        gesture, inputs = grid_delivery_fixture(); G.grid_delivery(gesture, inputs)

    def test_lost_coalesced_untrusted_shell_or_foreign_document_delivery_is_rejected(self):
        changes = [
            lambda g, n: g.pop('delivery'),
            lambda g, n: g['delivery'].update(readError='original read failed'),
            lambda g, n: g['delivery'].update(pageId='foreign'),
            lambda g, n: g['delivery'].update(pageWebContentsId=110),
            lambda g, n: g['delivery'].update(shellWebContentsId=109),
            lambda g, n: g['delivery']['selected']['page'].update(identity='replacement'),
            lambda g, n: g['delivery']['selected']['page'].update(timeOrigin=101.25),
            lambda g, n: g['delivery']['selected']['shell'].update(timeOrigin=51.25),
            lambda g, n: g['delivery']['before']['page'].update(count=1),
            lambda g, n: g['delivery']['selected']['page']['events'].pop(),
            lambda g, n: g['delivery']['selected']['page'].update(count=3),
            lambda g, n: g['delivery']['selected']['page']['events'][-1].update(deltaX=112),
            lambda g, n: g['delivery']['selected']['page']['events'][-1].update(trusted=False),
            lambda g, n: g['delivery']['selected']['page']['events'][-1].update(target='foreign'),
            lambda g, n: g['delivery']['selected']['page']['events'][-1].update(deltaY=1),
            lambda g, n: g['delivery']['selected']['page']['events'][-1].update(at=4099),
            lambda g, n: g['delivery']['selected']['shell'].update(count=1, events=[copy.deepcopy(g['delivery']['selected']['page']['events'][-1])]),
        ]
        for index, change in enumerate(changes):
            with self.subTest(index=index):
                gesture, inputs = grid_delivery_fixture(); change(gesture, inputs)
                with self.assertRaises((ValueError, KeyError)): G.grid_delivery(gesture, inputs)

    def test_native_lease_cannot_forward_end_inertia_wrong_epoch_or_unowned_hit(self):
        changes = [lambda g, n: n[2].update(phase='ended'), lambda g, n: n[2].update(momentum='changed'),
                   lambda g, n: n[2]['nativeAfter'].update(ownerSerial=50),
                   lambda g, n: n[2]['nativeBefore']['routing'].update(forwarded=True),
                   lambda g, n: n[2]['nativeAfter']['routing'].update(acceptedSerial=51),
                   lambda g, n: n[2]['nativeAfter']['routing'].update(ownerSerial=50),
                   lambda g, n: n[0]['nativeAfter']['routing'].update(forwarded=True),
                   lambda g, n: n[2]['nativeAfter']['routing'].update(forwarded=False)]
        for key in ('passive', 'passiveHit', 'attached', 'visible', 'inside'):
            changes.append(lambda g, n, key=key: n[2]['nativeAfter']['routing'].update({key: False}))
        changes.append(lambda g, n: n[2]['nativeAfter']['routing'].update(originalHit=True))
        for index, change in enumerate(changes):
            with self.subTest(index=index):
                gesture, inputs = grid_delivery_fixture(); change(gesture, inputs)
                with self.assertRaises(ValueError): G.grid_delivery(gesture, inputs)


if __name__ == '__main__': unittest.main()
