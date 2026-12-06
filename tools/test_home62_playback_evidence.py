"""Synthetic refusal cases for the real media and vertical-video evidence readers."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import struct
import subprocess
import sys
import unittest
import xml.etree.ElementTree as ET
import zlib


ROOT = Path(__file__).parent


def module(name, filename):
    spec = importlib.util.spec_from_file_location(name, ROOT / filename)
    result = importlib.util.module_from_spec(spec); spec.loader.exec_module(result)
    return result


MEDIA = module('home62_media_test', 'home62-media-evidence.py')
SHORTS = module('home62_shorts_test', 'home62-shorts-evidence.py')
DECODER = module('home62_png_test', 'mouse662-android-native.py' if (ROOT / 'mouse662-android-native.py').exists()
                 else 'mouse662-android-glass.py').decode_compositor_png


def probe(seq, time, paused=False, hidden_events=2, hidden=None):
    hidden = paused if hidden is None else hidden
    return {'sequence': seq, 'timeSeconds': time, 'paused': paused, 'receivedAtMs': seq * 1000,
            'durationSeconds': 600, 'loadId': 'fixture-document-fixture-01',
            'track': 0, 'endedEvents': 0, 'hidden': hidden,
            'visibilityState': 'hidden' if hidden else 'visible', 'hiddenPauseEvents': hidden_events}


def media_proof():
    record = {'schema': 'mouse-home62-media-playback/v1', 'passed': True, 'actualGecko': True,
            'actualHtmlAudioElement': True, 'localHttpFixture': True, 'physicalPhoneVerified': False,
            'visibilityPolicy': 'pause-on-hidden/v1', 'hiddenPauseBaseline': 2, 'fixtureLoadId': 'fixture-document-fixture-01',
            'checkpoints': [{'name': name, 'before': probe(seq, seq),
                             'after': probe(seq + 2, seq + 2), 'sameSession': True, 'foregroundService': True}
                            for name, seq in zip(('window', 'room', 'overview', 'background', 'locked'), (10, 16, 19, 25, 28))],
            'longLockedPlayback': {'passed': True, 'minimumDurationMs': 360000, 'observationMs': 360000,
                                   'emulatedBatteryUnplugged': True, 'forcedDoze': False, 'remoteStreamingVerified': False,
                                   'samples': [{'observedAtMs': seq * 1000, 'probe': probe(seq, seq),
                                                'sameSession': True, 'screenOff': True, 'foregroundService': True,
                                                'androidPlaybackState': 3, 'cpuWakeLockHeld': True,
                                                'batteryPowered': True, 'interactive': False,
                                                'deviceIdleMode': False, 'batteryOptimizationExempt': False}
                                               for seq in range(40, 401, 30)]},
            'audioFocus': {'requestedGain': 2, 'requestResult': 1, 'abandonResult': 1,
                           'before': probe(410, 405), 'pauseBefore': probe(411, 406, True, hidden=False),
                           'pauseAfter': probe(414, 406, True, hidden=False), 'resumeAfter': probe(416, 408),
                           'pauseObservationMs': 3000, 'androidPausedState': 2, 'androidPlayingState': 3,
                           'screenOff': True},
            'nativeTransport': {'pauseBefore': probe(420, 409, True, 3), 'pauseAfter': probe(423, 409, True, 3),
                                'resumeBefore': probe(423, 409, True, 3), 'resumeAfter': probe(425, 411, hidden_events=3),
                                'pauseObservationMs': 3000, 'androidPaused': True, 'androidPlaying': True},
            'playlistHandoff': {'before': probe(440, 598, hidden_events=4),
                                'after': dict(probe(445, 2, hidden_events=4), track=1, endedEvents=1),
                                'sameSession': True, 'foregroundService': True, 'screenOff': True},
            'privateMetadataRedacted': True, 'privateClosedCleanup': True, 'closedSessionReleased': True}
    record['playerUi'] = player_ui()
    # The exact UI seek below moves the first track from 12s to 90s at t=13s.
    # Later first-track observations retain the resulting 77s clock offset;
    # the separate natural-end cue and second track keep their own clocks.
    def after_seek(value):
        if isinstance(value, dict):
            if 'timeSeconds' in value and value['track'] == 0 and value['sequence'] >= 13 and value['timeSeconds'] < 590:
                value['timeSeconds'] += 77
            for key, child in value.items():
                if key != 'seek': after_seek(child)
        elif isinstance(value, list):
            for child in value: after_seek(child)
    after_seek(record)
    return record


def png(phase, flat=False, cutoff=None, control=None):
    width, height = 200, 400
    rows = []
    for y in range(height):
        red = 20 if y % 20 < 10 else 220
        rgb = (220 - (red - 20), 140, 60) if phase else (red, 20, 60)
        if flat or (cutoff is not None and y >= cutoff):
            rgb = (128, 128, 128)
        line = bytearray(bytes((*rgb, 255)) * width)
        if control is not None:
            left, top, right, bottom = (int(value + .5) for value in control)
            if top <= y < bottom:
                for x in range(left, right):
                    color = 0 if x < left + 2 or x >= right - 2 or y < top + 2 or y >= bottom - 2 else 255
                    line[x * 4:x * 4 + 4] = bytes((color, color, color, 255))
        rows.append(b'\x00' + line)
    def chunk(kind, value):
        return struct.pack('>I', len(value)) + kind + value + struct.pack('>I', zlib.crc32(kind + value) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(b''.join(rows))) + chunk(b'IEND', b''))


def screenshot(name, raw):
    return {'file': name, 'size': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(), 'width': 200, 'height': 400}


PLAYER = [10, 255, 190, 350]
SOURCE_BUTTON = [15, 260, 115, 305]
TOGGLE = [120, 260, 150, 305]
SEEK = [20, 310, 180, 345]
ADDRESS = [30, 360, 170, 390]
FOOTER = [20, 160, 180, 210]


def media_capture_files():
    """Synthetic image/hierarchy bytes for refusal tests, never a native claim."""
    files = {}
    def node(parent, tag='', bounds=(0, 0, 200, 400), text='', description='', action=False, clazz='android.view.View'):
        return ET.SubElement(parent, 'node', {'resource-id': tag, 'text': text, 'content-desc': description,
            'bounds': f'[{bounds[0]},{bounds[1]}][{bounds[2]},{bounds[3]}]',
            'enabled': 'true', 'clickable': str(action).lower(), 'class': clazz})
    for name in ('other', 'home', 'paused', 'resumed', 'notification'):
        basename = 'home62-media-source-notification' if name == 'notification' else 'home62-media-player-' + name
        tree = ET.Element('hierarchy')
        root = node(tree)
        if name == 'notification':
            node(root, bounds=[10, 50, 190, 100], text='Queue next track', action=True)
        else:
            player = node(root, 'home_media_player', PLAYER)
            node(player, 'home_media_source', SOURCE_BUTTON,
                 text='Mouse audio fixture\n127.0.0.1 · Mouse media fixture', action=True)
            node(player, 'home_media_toggle', TOGGLE, description='Play' if name == 'paused' else 'Pause', action=True)
            node(player, 'home_media_stop', [155, 260, 185, 305], description='Stop playback', action=True)
            node(player, 'home_media_seek', SEEK, description='Seek playback', clazz='android.widget.SeekBar')
            node(root, 'home_address_bar', ADDRESS)
            if name == 'other':
                node(root, bounds=FOOTER, text='Media reading footer', action=True)
        files[basename + '.png'] = png(name == 'paused')
        files[basename + '.xml'] = ET.tostring(tree)
    return files


def player_ui():
    files = media_capture_files()
    source = {'sourceId': 'source-session-fixture', 'windowId': 'window-player', 'roomId': 'room-media',
              'privateMode': False, 'title': 'Mouse audio fixture', 'sourceTitle': 'Mouse media fixture', 'sourceHost': '127.0.0.1'}
    def presentation(other=False, overview=False, closed=False):
        return {'windowId': 'window-reading' if other or closed else 'window-player', 'roomId': 'room-media',
                'overviewVisible': overview, 'windowCount': 2 if closed else 3, 'sessionCount': 1 if closed else 2,
                'playingSourceId': '' if closed else source['sourceId']}
    def capture(basename):
        result = {}
        for extension in ('png', 'xml'):
            name = basename + '.' + extension
            raw = files[name]
            result[extension] = {'file': name, 'size': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
            if extension == 'png':
                result[extension].update(width=200, height=400)
        return result
    def surface(name, playing):
        return {'name': name, 'sourceId': source['sourceId'], 'playingWindowId': source['windowId'], 'playing': playing,
                'presentation': presentation(other=name == 'other', overview=name != 'other'),
                'sourceText': 'Mouse audio fixture\n127.0.0.1 · Mouse media fixture', 'toggleText': 'Pause' if playing else 'Play',
                'playerBounds': PLAYER[:], 'sourceBounds': SOURCE_BUTTON[:], 'toggleBounds': TOGGLE[:], 'addressBounds': ADDRESS[:],
                'canSeek': True, 'durationMs': 600000, 'seekBounds': SEEK[:],
                'capture': capture('home62-media-player-' + name)}
    def returned(name, seq, time, events):
        other = name in ('other', 'notification')
        return {'name': name, 'sourceId': source['sourceId'], 'targetWindowId': source['windowId'],
                'before': probe(seq, time, hidden_events=events), 'after': probe(seq + 2, time + 2, hidden_events=events),
                'presentationBefore': presentation(other=other, overview=not other), 'presentationAfter': presentation(),
                'pageLoadsBefore': 1, 'pageLoadsAfter': 1, 'sameSession': True, 'sourcePageVisible': True, 'playerHiddenOnOwnPage': True}
    other = surface('other', True)
    other['footer'] = {'swipes': 2, 'native': {'rootBounds': [0, 0, 200, 400], 'surfaceBounds': [0, 0, 200, 400], 'documentBounds': [0, 20, 200, 223],
                      'playerBounds': PLAYER[:], 'addressBounds': ADDRESS[:], 'surfaceValid': True, 'sessionBound': True, 'footerGapPx': 32},
                      'domBefore': {'sequence': 10, 'clicks': 0, 'receivedAtMs': 12500, 'scrollY': 400, 'devicePixelRatio': 1, 'footer': FOOTER[:]},
                      'domAfter': {'sequence': 11, 'clicks': 1, 'receivedAtMs': 12800, 'scrollY': 400, 'devicePixelRatio': 1, 'footer': FOOTER[:]},
                      'domBounds': FOOTER[:], 'nativeBounds': FOOTER[:]}
    notification = returned('notification', 426, 412, 3)
    notification.update(method='notification-content-intent-send-after-unlock/v1', systemUiTapVerified=False,
                        senderBackgroundLaunchOptIn=True, screenWasOff=True, screenOnAfterUnlock=True,
                        sessionActivityMatched=True, ownedIntent=True, nativeMediaId=source['sourceId'],
                        capture=capture('home62-media-source-notification'))
    return {'source': source, 'nativeIdentity': {'mediaId': source['sourceId'], 'title': source['title'], 'description': source['sourceHost'],
            'subtitle': '127.0.0.1 · Mouse media fixture', 'notificationTitle': source['title'],
            'notificationText': 'Fixture artist · 127.0.0.1 · Mouse media fixture'},
            'surfaces': [other, surface('home', True)],
            'seek': {'method': 'native-accessibility-set-progress/v1', 'control': 'home_media_seek',
                     'actionId': 16908349, 'actionAccepted': True, 'actionCount': 1,
                     'sourceId': source['sourceId'], 'windowId': source['windowId'], 'sameSession': True,
                     'before': probe(12, 12), 'after': probe(13, 90), 'requestedPositionMs': 90000,
                     'durationMs': 600000, 'observedBeforeMs': 12000, 'observedAfterMs': 13000,
                     'rangeBefore': {'type': 1, 'min': 0, 'max': 600000, 'current': 12000},
                     'actionIdsBefore': [64, 16908349],
                     'positionObservations': [
                         {'observedAtMs': 13000, 'currentMs': 90000, 'sourceId': source['sourceId'],
                          'sameSession': True, 'probe': probe(13, 90)},
                         {'observedAtMs': 14500, 'currentMs': 91500, 'sourceId': source['sourceId'],
                          'sameSession': True, 'probe': probe(14, 91)}]},
            'sourceReturns': [returned('other', 14, 14, 2), returned('home', 22, 22, 2), returned('after-controls', 436, 419, 4)],
            'notificationReturn': notification,
            'transport': {'before': probe(429, 415, hidden_events=3), 'pauseBefore': probe(430, 416, True, 4),
                          'pauseAfter': probe(433, 416, True, 4), 'resumeAfter': probe(435, 418, hidden_events=4),
                          'pauseObservationMs': 3000, 'androidPausedState': 2, 'androidPlayingState': 3,
                          'pausedView': surface('paused', False), 'resumedView': surface('resumed', True)},
            'staleSourceIntent': {'sourceId': source['sourceId'], 'delivered': True, 'observationMs': 1200,
                                 'before': presentation(closed=True), 'after': presentation(closed=True),
                                 'sessionRemainsClosed': True, 'notificationAbsent': True, 'pageLoads': 1}}


def review_media(record, files=None):
    files = media_capture_files() if files is None else files
    return MEDIA.verify_media(record, files.__getitem__, DECODER)


def shorts_proof():
    cases, images = [], {}
    for theme in ('light', 'dark'):
        row = {'theme': theme, 'swipe': {'from': [100, 300], 'to': [100, 50], 'steps': 30},
               'dvhGapSamples': [dict(x=x, y=358, red=128, green=128, blue=128) for x in (3, 196)],
               'lowerBand': {'rect': [0, 308, 200, 368], 'xSamples': [3, 196],
                             'channelRanges': [200] * 4, 'temporalMeanDifference': 320 / 3}}
        for tag, time, sequence, index, wall in (('dvh', 1, 2, 0, 1000), ('first', 1, 5, 0, 13000),
                                                ('advanced', 7, 7, 0, 19000), ('next', 1, 10, 1, 33000)):
            name = f'home62-shorts-viewport-{theme}-{tag}.png'
            height = 350 if tag == 'dvh' else 400
            control = [50, height / 4, 150, height / 4 + 52]
            images[name] = png(tag == 'advanced', cutoff=350 if tag == 'dvh' else None, control=control)
            root_box = {'rect': [0, 0, 200, height + 50], 'height': f'{height}px',
                        'overflowX': 'visible', 'overflowY': 'visible', 'clientHeight': 350, 'scrollHeight': height + 50}
            body_box = {'rect': [0, 0, 200, height], 'height': f'{height}px',
                        'overflowX': 'visible', 'overflowY': 'visible', 'clientHeight': height, 'scrollHeight': height}
            row[tag] = {'dom': {'theme': theme, 'loadId': theme + '-synthetic-fixture', 'loads': 1,
                               'sequence': sequence, 'index': index, 'time': time, 'paused': False, 'readyState': 4,
                               'mode': 'dvh' if tag == 'dvh' else 'lvh',
                               'video': [0, 0, 200, 350 if tag == 'dvh' else 400], 'viewport': [200, 350], 'dpr': 1,
                               'control': control, 'reportedAtMs': wall, 'receivedAtMs': 100000 + wall,
                               'frame': {'cycle': 0 if tag == 'dvh' else 1,
                                         'mediaTime': time + (0 if tag == 'dvh' else 12), 'phaseTime': time, 'duration': 12,
                                         'presentedFrames': int(time * 12) + (0 if tag == 'dvh' else 144),
                                         'observedAtMs': wall - 40},
                               'root': root_box, 'body': body_box, 'rootScrollY': 0,
                               'clicks': [0, index], 'scrollTop': 400 * index, 'clientHeight': 400},
                        'native': {'root': [0, 0, 200, 400], 'surface': [0, 0, 200, 400],
                                   'bar': [50, 300, 150, 380], 'theme': theme},
                        'screenshot': screenshot(name, images[name])}
            before = copy.deepcopy(row[tag]['dom'])
            before.update(sequence=sequence - 1, time=time - .1, reportedAtMs=wall - 200, receivedAtMs=100000 + wall - 200)
            before['frame'].update(mediaTime=before['frame']['mediaTime'] - .1, phaseTime=time - .1,
                                   presentedFrames=before['frame']['presentedFrames'] - 2,
                                   observedAtMs=wall - 240)
            row[tag]['domBefore'] = before
            row[tag]['captureTiming'] = dict(startedAtMs=100000 + wall - 300, geometryReadyAtMs=100000 + wall - 250,
                                             screenshotStartedAtMs=100000 + wall - 150, screenshotFinishedAtMs=100000 + wall + 50,
                                             domReadAtMs=100000 + wall + 51, sequenceBefore=before['sequence'], timeBefore=before['time'])
        for key, tag, time, sequence, wall in (('fullViewportBaseline', 'first', 2, 3, 2000),
                                              ('nextTapBaseline', 'next', 1.1, 8, 21100)):
            baseline = copy.deepcopy(row[tag]['dom'])
            baseline.update(time=time, sequence=sequence, reportedAtMs=wall, receivedAtMs=100000 + wall)
            baseline['frame'].update(cycle=0, mediaTime=time, phaseTime=time, presentedFrames=int(time * 12), observedAtMs=wall - 40)
            row[key] = baseline
        cases.append(row)
    return {'schema': 'mouse-home62-shorts-viewport/v1', 'fixture': True, 'physicalPhoneVerified': False,
            'videoAssetSha256': SHORTS.VIDEO_SHA256, 'passed': True, 'cases': cases}, images


def check_shorts_observer(producer_path):
    """Execute the actual Kotlin-embedded JS observer, without loading or playing any video."""
    source = Path(producer_path).read_text()
    start = source.index('const frames=videos.map(')
    end = source.index('const touchCounts=', start)
    observer = source[start:end]
    # Source21 saved these four RVFC observations. The interleaved loop points
    # are explicitly synthetic boundary cases, not invented source21 telemetry.
    timeline = [
        dict(label='source21-dvh-before', raw=1.833, frames=23, now=10389.96, reported=10391, current=1.841756, phase=1.833, cycle=0),
        dict(label='source21-dvh-after', raw=3.583, frames=44, now=12141.34, reported=12287, current=3.667, phase=3.583, cycle=0),
        dict(label='source21-mode-baseline', raw=4.417, frames=54, now=12991.34, reported=13179, current=4.455473, phase=4.417, cycle=0),
        dict(label='synthetic-first-loop', raw=13.5, frames=163, now=22074, current=1.57, phase=1.5, cycle=1),
        dict(label='synthetic-second-loop-start', raw=24, frames=289, now=32574, current=0, phase=0, cycle=2),
        dict(label='source21-last', raw=27.5, frames=331, now=36109.3, reported=36353, current=3.569973, phase=3.5, cycle=2),
    ]
    invalid = [dict(label='unknown-duration', raw=27.5, frames=331, now=36109.3, duration=0),
               dict(label='wrong-asset-duration', raw=27.5, frames=331, now=36109.3, duration=11.5),
               dict(label='missing-raw-pts', frames=331, now=36109.3, duration=12)]
    script = ("const input=JSON.parse(require('node:fs').readFileSync(0,'utf8'));const callbacks=[];"
              "const videos=[0,1].map(i=>({duration:12,requestVideoFrameCallback(cb){callbacks[i]=cb;}}));\n" + observer +
              "\nconst output=[];for(const item of input){videos[0].duration=item.duration===undefined?12:item.duration;"
              "const callback=callbacks[0];callbacks[0]=null;callback(item.now,{mediaTime:item.raw,presentedFrames:item.frames});"
              "if(typeof callbacks[0]!=='function')throw Error('Observer did not register its next callback');"
              "output.push(JSON.parse(JSON.stringify(frames[0])));}process.stdout.write(JSON.stringify(output));")
    completed = subprocess.run(['node', '-e', script], input=json.dumps(timeline + invalid), text=True,
                               capture_output=True, check=True, timeout=20)
    actual = json.loads(completed.stdout)
    case = unittest.TestCase()
    case.assertEqual(len(actual), len(timeline) + len(invalid))
    def dom(row, frame):
        return dict(time=row.get('current', 3.57), frame=frame, reportedAtMs=row.get('reported', row['now'] + 244), receivedAtMs=267395)
    for row, frame in zip(timeline, actual):
        case.assertEqual(frame['mediaTime'], row['raw'])
        case.assertEqual(frame['duration'], 12)
        case.assertEqual(frame['cycle'], row['cycle'])
        case.assertAlmostEqual(frame['phaseTime'], row['phase'], places=8)
        case.assertEqual(frame['presentedFrames'], row['frames'])
        case.assertEqual(frame['observedAtMs'], row['now'])
        SHORTS.video_frame(dom(row, frame))
    for row, frame in zip(invalid, actual[len(timeline):]):
        with case.assertRaises(ValueError): SHORTS.video_frame(dom(row, frame))
    for mutate in (lambda d: d['frame'].update(phaseTime=4.5), lambda d: d['frame'].update(cycle=0),
                   lambda d: d.update(reportedAtMs=d['frame']['observedAtMs'] + 1001)):
        value = dom(timeline[-1], copy.deepcopy(actual[len(timeline) - 1])); mutate(value)
        with case.assertRaises(ValueError): SHORTS.video_frame(value)
    return dict(schema='mouse62-extracted-shorts-observer-regression/v1', passed=True,
                producerSha256=hashlib.sha256(Path(producer_path).read_bytes()).hexdigest(),
                observations=[dict(label=row['label'], frame=frame) for row, frame in zip(timeline, actual)],
                invalidObservationsRefused=len(invalid) + 3, originalFailedSourceAccepted=False)


class MediaClockEvidence(unittest.TestCase):
    def test_all_fresh_real_clock_observation_shapes_are_accepted(self):
        review = review_media(media_proof())
        self.assertEqual(review['checkpoints'], 5)
        self.assertIs(review['pageVisibilityPolicyVerified'], True)
        self.assertIs(review['transientFocusInterruptionVerified'], True)
        self.assertIs(review['longLockedPlaybackVerified'], True)
        self.assertEqual(review['lockedPlaybackObservationMs'], 360000)
        for key in ('inAppPlayerVerified', 'sourceReturnVerified', 'notificationSourceReturnVerified',
                    'staleSourceIntentRefused', 'playerFooterClearanceVerified', 'inAppSeekVerified'):
            self.assertIs(review[key], True)
        self.assertEqual([row['file'] for row in review['playerCaptures']],
                         [name + '.' + extension for name in ('home62-media-player-other', 'home62-media-player-home',
                          'home62-media-player-paused', 'home62-media-player-resumed', 'home62-media-source-notification')
                          for extension in ('png', 'xml')])

    def test_seek_requires_one_real_owned_accessibility_action_and_supported_range(self):
        for mutation in (lambda p: p['playerUi'].pop('seek'),
                         lambda p: p['playerUi']['seek'].update(method='controller-direct'),
                         lambda p: p['playerUi']['seek'].update(control='home_media_toggle'),
                         lambda p: p['playerUi']['seek'].update(actionAccepted=False),
                         lambda p: p['playerUi']['seek'].update(actionCount=2),
                         lambda p: p['playerUi']['seek'].update(actionId=True),
                         lambda p: p['playerUi']['seek'].update(sameSession=False),
                         lambda p: p['playerUi']['seek'].update(sourceId='other-source'),
                         lambda p: p['playerUi']['seek'].update(windowId='other-window'),
                         lambda p: p['playerUi']['seek'].update(requestedPositionMs=90001),
                         lambda p: p['playerUi']['seek'].update(durationMs=600),
                         lambda p: p['playerUi']['seek']['rangeBefore'].update(type=0),
                         lambda p: p['playerUi']['seek']['rangeBefore'].update(max=100),
                         lambda p: p['playerUi']['seek']['rangeBefore'].update(current=float('nan')),
                         lambda p: p['playerUi']['seek'].update(actionIdsBefore=[64]),
                         lambda p: p['playerUi']['seek'].update(actionIdsBefore=[16908349, 16908349])):
            record = media_proof(); mutation(record)
            with self.subTest(mutation=mutation), self.assertRaises(ValueError): review_media(record)

    def test_seek_needs_fresh_real_clock_at_target_beyond_normal_playback(self):
        for mutation in (lambda s: s['after'].update(timeSeconds=13),
                         lambda s: s['after'].update(timeSeconds=94),
                         lambda s: s['before'].update(timeSeconds=89),
                         lambda s: s['after'].update(loadId='reloaded-document'),
                         lambda s: s['after'].update(paused=True),
                         lambda s: s['after'].update(hiddenPauseEvents=3),
                         lambda s: s['after'].update(sequence=12),
                         lambda s: s['after'].update(sequence=15),
                         lambda s: s.update(observedBeforeMs=13001),
                         lambda s: s.update(observedAfterMs=30000),
                         lambda s: s.update(observedAfterMs=12999)):
            record = media_proof(); mutation(record['playerUi']['seek'])
            with self.subTest(mutation=mutation), self.assertRaises(ValueError): review_media(record)

    def test_visible_seek_position_needs_two_original_owned_observations(self):
        for mutation in (lambda s: s.pop('positionObservations'),
                         lambda s: s.update(positionObservations=[]),
                         lambda s: s['positionObservations'].pop(),
                         lambda s: s['positionObservations'].append(copy.deepcopy(s['positionObservations'][1])),
                         lambda s: s['positionObservations'][0].update(sourceId='other-source'),
                         lambda s: s['positionObservations'][0].update(sameSession=False),
                         lambda s: s['positionObservations'][0].update(observedAtMs=12999)):
            record = media_proof(); mutation(record['playerUi']['seek'])
            with self.subTest(mutation=mutation), self.assertRaises(ValueError): review_media(record)

    def test_visible_seek_position_cannot_freeze_jump_or_drift_from_actual_audio(self):
        for mutation in (lambda p: p[1].update(currentMs=90000),
                         lambda p: p[1].update(currentMs=93000),
                         lambda p: p[1].update(currentMs=float('nan')),
                         lambda p: p[1].update(currentMs=600001),
                         lambda p: p[0].update(currentMs=True),
                         lambda p: p[0].update(currentMs=88000),
                         lambda p: p[1]['probe'].update(timeSeconds=90)):
            record = media_proof(); mutation(record['playerUi']['seek']['positionObservations'])
            with self.subTest(mutation=mutation), self.assertRaises(ValueError): review_media(record)

    def test_visible_seek_position_needs_fresh_ordered_same_document_audio(self):
        for mutation in (lambda p: p[1].update(observedAtMs=14199),
                         lambda p: p[1].update(observedAtMs=18001),
                         lambda p: p[0]['probe'].update(receivedAtMs=7999),
                         lambda p: p[1]['probe'].update(receivedAtMs=13500),
                         lambda p: p[1]['probe'].update(sequence=13),
                         lambda p: p[1]['probe'].update(sequence=15),
                         lambda p: p[1]['probe'].update(loadId='reloaded-document'),
                         lambda p: p[1]['probe'].update(paused=True),
                         lambda p: p[1]['probe'].update(hidden=True, visibilityState='hidden'),
                         lambda p: p[1]['probe'].update(hiddenPauseEvents=3)):
            record = media_proof(); mutation(record['playerUi']['seek']['positionObservations'])
            with self.subTest(mutation=mutation), self.assertRaises(ValueError): review_media(record)

    def test_seek_control_comes_from_visible_nonoverlapping_original_hierarchy(self):
        for field, value in (('enabled', 'false'), ('class', 'android.widget.ProgressBar'),
                             ('bounds', '[20,275][180,305]')):
            record, files = media_proof(), media_capture_files()
            name = 'home62-media-player-other.xml'; tree = ET.fromstring(files[name])
            node = next(n for n in tree.iter('node') if n.get('resource-id') == 'home_media_seek')
            node.set(field, value)
            if field == 'bounds': record['playerUi']['surfaces'][0]['seekBounds'] = [20, 275, 180, 305]
            raw = ET.tostring(tree); files[name] = raw
            record['playerUi']['surfaces'][0]['capture']['xml'].update(size=len(raw), sha256=hashlib.sha256(raw).hexdigest())
            with self.subTest(field=field), self.assertRaises(ValueError): review_media(record, files)
        for key, value in (('canSeek', False), ('durationMs', 600)):
            record = media_proof(); record['playerUi']['surfaces'][0][key] = value
            with self.subTest(key=key), self.assertRaises(ValueError): review_media(record)

    def test_old_media_or_unbound_source_identity_is_refused(self):
        for mutation in (lambda p: p.pop('playerUi'), lambda p: p.pop('fixtureLoadId'),
                         lambda p: p['playerUi']['source'].update(title='Other track'),
                         lambda p: p['playerUi']['source'].update(sourceTitle='Other page'),
                         lambda p: p['playerUi']['source'].update(sourceHost='other.invalid'),
                         lambda p: p['playerUi']['source'].update(privateMode=True),
                         lambda p: p['playerUi']['nativeIdentity'].update(mediaId='another-source'),
                         lambda p: p['playerUi']['nativeIdentity'].update(subtitle='Unidentified audio')):
            record = media_proof(); mutation(record)
            with self.subTest(mutation=mutation), self.assertRaises(ValueError): review_media(record)

    def test_source_actions_cannot_open_home_reload_or_create_another_window(self):
        for mutation in (lambda r: r.update(sameSession=False), lambda r: r.update(targetWindowId='wrong'),
                         lambda r: r.update(sourcePageVisible=False), lambda r: r.update(playerHiddenOnOwnPage=False),
                         lambda r: r.update(pageLoadsAfter=2), lambda r: r['after'].update(loadId='reloaded-document-other'),
                         lambda r: r['after'].update(timeSeconds=13),
                         lambda r: r['presentationAfter'].update(windowId='wrong'),
                         lambda r: r['presentationAfter'].update(roomId='wrong'),
                         lambda r: r['presentationAfter'].update(overviewVisible=True),
                         lambda r: r['presentationAfter'].update(windowCount=4),
                         lambda r: r['presentationAfter'].update(sessionCount=3)):
            record = media_proof(); mutation(record['playerUi']['sourceReturns'][0])
            with self.subTest(mutation=mutation), self.assertRaises(ValueError): review_media(record)

    def test_original_player_captures_and_real_accessibility_actions_are_required(self):
        record = media_proof()
        record['playerUi']['surfaces'][0]['capture']['png']['sha256'] = '0' * 64
        with self.assertRaises(ValueError): review_media(record)
        for tag, field, value in (('home_media_source', 'text', 'Other stream'),
                                  ('home_media_source', 'clickable', 'false'),
                                  ('home_media_toggle', 'content-desc', 'Play'),
                                  ('home_media_toggle', 'enabled', 'false'),
                                  ('home_media_player', 'bounds', '[0,0][1,1]')):
            record, files = media_proof(), media_capture_files()
            name = 'home62-media-player-other.xml'
            tree = ET.fromstring(files[name])
            next(node for node in tree.iter('node') if node.get('resource-id') == tag).set(field, value)
            raw = ET.tostring(tree); files[name] = raw
            record['playerUi']['surfaces'][0]['capture']['xml'].update(size=len(raw), sha256=hashlib.sha256(raw).hexdigest())
            with self.subTest(tag=tag, field=field), self.assertRaises(ValueError): review_media(record, files)

    def test_player_controls_need_real_pause_and_clock_resume_after_notification_return(self):
        for mutation in (lambda t: t['pauseAfter'].update(timeSeconds=417),
                         lambda t: t['resumeAfter'].update(timeSeconds=416),
                         lambda t: t.update(androidPausedState=True),
                         lambda t: t.update(androidPlayingState=2),
                         lambda t: t['pausedView'].update(playing=True),
                         lambda t: t['resumedView']['presentation'].update(overviewVisible=False),
                         lambda t: t['before'].update(sequence=420),
                         lambda t: t['pauseAfter'].update(hidden=False, visibilityState='visible')):
            record = media_proof(); mutation(record['playerUi']['transport'])
            with self.subTest(mutation=mutation), self.assertRaises(ValueError): review_media(record)

    def test_real_reading_footer_must_be_wholly_clear_and_receive_native_click(self):
        for mutation in (lambda f: f.update(swipes=0), lambda f: f.update(swipes=7),
                         lambda f: f['native'].update(surfaceBounds=[0, 0, 200, 380]),
                         lambda f: f['native'].update(rootBounds=[0, 0, 200, 380]),
                         lambda f: f['native'].update(documentBounds=[0, 20, 200, 320]),
                         lambda f: f['native'].update(sessionBound=False),
                         lambda f: f['domBefore'].update(footer=[20, 180, 180, 300]),
                         lambda f: f['domAfter'].update(clicks=0),
                         lambda f: f['domAfter'].update(sequence=10),
                         lambda f: f.update(nativeBounds=[20, 260, 180, 290]),
                         lambda f: f['domBefore'].update(devicePixelRatio=float('nan'))):
            record = media_proof(); mutation(record['playerUi']['surfaces'][0]['footer'])
            with self.subTest(mutation=mutation), self.assertRaises(ValueError): review_media(record)

    def test_notification_return_requires_actual_owned_source_action_and_honest_scope(self):
        for field, value in (('method', 'controller-select'), ('systemUiTapVerified', True),
                             ('senderBackgroundLaunchOptIn', False), ('screenWasOff', False),
                             ('screenOnAfterUnlock', False), ('sessionActivityMatched', False),
                             ('ownedIntent', False), ('nativeMediaId', 'other-source')):
            record = media_proof(); record['playerUi']['notificationReturn'][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError): review_media(record)

    def test_closed_source_pending_intent_cannot_recreate_or_navigate(self):
        for mutation in (lambda p: p.update(delivered=False), lambda p: p.update(observationMs=0),
                         lambda p: p.update(sessionRemainsClosed=False), lambda p: p.update(notificationAbsent=False),
                         lambda p: p.update(pageLoads=2), lambda p: p['after'].update(windowCount=3),
                         lambda p: p['after'].update(sessionCount=2), lambda p: p['after'].update(overviewVisible=True),
                         lambda p: p['after'].update(playingSourceId='source-session-fixture')):
            record = media_proof(); mutation(record['playerUi']['staleSourceIntent'])
            with self.subTest(mutation=mutation), self.assertRaises(ValueError): review_media(record)

    def test_five_minute_or_unobserved_locked_playback_is_refused(self):
        for mutation in (lambda p: p.pop('longLockedPlayback'),
                         lambda p: p['longLockedPlayback'].update(passed=False),
                         lambda p: p['longLockedPlayback'].update(minimumDurationMs=300000),
                         lambda p: p['longLockedPlayback'].update(observationMs=300000),
                         lambda p: p['longLockedPlayback'].update(emulatedBatteryUnplugged=False),
                         lambda p: p['longLockedPlayback'].update(forcedDoze=True),
                         lambda p: p['longLockedPlayback'].update(remoteStreamingVerified=True),
                         lambda p: p['longLockedPlayback']['samples'].pop(),
                         lambda p: p['longLockedPlayback'].update(samples=p['longLockedPlayback']['samples'][::2])):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): review_media(record)

    def test_locked_playback_requires_actual_service_session_screen_and_wake_lock(self):
        for field, value in (('sameSession', False), ('screenOff', False), ('foregroundService', False),
                             ('androidPlaybackState', 2), ('androidPlaybackState', True), ('cpuWakeLockHeld', False),
                             ('batteryPowered', False), ('interactive', True), ('deviceIdleMode', None),
                             ('batteryOptimizationExempt', 0)):
            record = media_proof(); record['longLockedPlayback']['samples'][6][field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ValueError): review_media(record)

    def test_locked_playback_refuses_stale_frozen_reloaded_hidden_and_seeked_probes(self):
        for field, value in (('receivedAtMs', 200000), ('receivedAtMs', 210001), ('sequence', 180),
                             ('timeSeconds', 180), ('timeSeconds', 250), ('paused', True), ('track', 1),
                             ('endedEvents', 1), ('durationSeconds', 601), ('hiddenPauseEvents', 3),
                             ('hidden', True), ('visibilityState', 'hidden')):
            record = media_proof(); record['longLockedPlayback']['samples'][6]['probe'][field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ValueError): review_media(record)

    def test_locked_wall_clock_span_and_fresh_sample_order_are_required(self):
        for mutation in (lambda p: p['longLockedPlayback']['samples'][6].update(observedAtMs=250000),
                         lambda p: p['longLockedPlayback']['samples'][6].update(observedAtMs=180000),
                         lambda p: p['longLockedPlayback']['samples'][0]['probe'].update(sequence=1),
                         lambda p: p['audioFocus']['before'].update(sequence=1),
                         lambda p: p['longLockedPlayback'].update(observationMs=390000)):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): review_media(record)

    def test_old_short_fixture_duration_and_fabricated_media_time_are_refused(self):
        for field, value in (('durationSeconds', 180), ('durationSeconds', float('nan')),
                             ('durationSeconds', True), ('timeSeconds', 601)):
            record = media_proof(); record['longLockedPlayback']['samples'][3]['probe'][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError): review_media(record)
        record = media_proof(); record['playlistHandoff']['before']['timeSeconds'] = 178
        with self.assertRaises(ValueError): review_media(record)

    def test_transient_focus_requires_the_actual_granted_and_abandoned_android_request(self):
        for mutation in (lambda p: p.pop('audioFocus'), lambda p: p['audioFocus'].update(requestedGain=1),
                         lambda p: p['audioFocus'].update(requestResult=0),
                         lambda p: p['audioFocus'].update(abandonResult=0),
                         lambda p: p['audioFocus'].update(androidPausedState=3),
                         lambda p: p['audioFocus'].update(screenOff=False)):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): review_media(record)

    def test_transient_focus_requires_paused_clock_visible_page_and_actual_resume(self):
        for mutation in (lambda p: p['audioFocus']['pauseAfter'].update(hidden=True, visibilityState='hidden'),
                         lambda p: p['audioFocus']['pauseAfter'].update(hiddenPauseEvents=3),
                         lambda p: p['audioFocus']['pauseAfter'].update(timeSeconds=28),
                         lambda p: p['audioFocus']['pauseAfter'].update(sequence=31),
                         lambda p: p['audioFocus']['resumeAfter'].update(paused=True),
                         lambda p: p['audioFocus']['resumeAfter'].update(timeSeconds=26)):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): review_media(record)

    def test_old_fixture_without_observed_visibility_policy_is_refused(self):
        for mutation in (lambda p: p.pop('visibilityPolicy'), lambda p: p.pop('hiddenPauseBaseline'),
                         lambda p: p['checkpoints'][0]['before'].pop('hidden'),
                         lambda p: p['checkpoints'][0]['after'].pop('hiddenPauseEvents')):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): review_media(record)

    def test_playing_page_cannot_hide_or_trigger_its_hidden_pause_policy(self):
        for mutation in (lambda p: p['checkpoints'][-1]['after'].update(hidden=True, visibilityState='hidden'),
                         lambda p: p['checkpoints'][0]['after'].update(hiddenPauseEvents=3),
                         lambda p: p['checkpoints'][0]['before'].update(visibilityState='hidden')):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): review_media(record)

    def test_user_pause_must_restore_hidden_state_and_native_resume_retain_visibility(self):
        for mutation in (lambda p: p['nativeTransport']['pauseAfter'].update(hidden=False, visibilityState='visible'),
                         lambda p: p['nativeTransport']['pauseBefore'].update(hiddenPauseEvents=2),
                         lambda p: p['nativeTransport']['resumeAfter'].update(hidden=True, visibilityState='hidden'),
                         lambda p: p['nativeTransport']['resumeAfter'].update(hiddenPauseEvents=4),
                         lambda p: p['playlistHandoff']['after'].update(hidden=True, visibilityState='hidden')):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): review_media(record)

    def test_stale_frozen_or_paused_screen_off_probe_is_refused(self):
        for field, value in (('sequence', 19), ('timeSeconds', 19), ('paused', True), ('receivedAtMs', 19000)):
            record = media_proof(); record['checkpoints'][-1]['after'][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError): review_media(record)

    def test_missing_session_and_partial_transition_claims_are_refused(self):
        for mutation in (lambda p: p['checkpoints'].pop(), lambda p: p['checkpoints'][0].update(sameSession=False),
                         lambda p: p['checkpoints'][0].update(foregroundService=False),
                         lambda p: p.update(physicalPhoneVerified=True), lambda p: p.update(privateMetadataRedacted=False)):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): review_media(record)

    def test_native_pause_cannot_creep_or_reuse_a_cached_probe(self):
        for mutation in (lambda p: p['nativeTransport']['pauseAfter'].update(timeSeconds=26),
                         lambda p: p['nativeTransport']['pauseAfter'].update(sequence=30),
                         lambda p: p['nativeTransport'].update(pauseObservationMs=5000),
                         lambda p: p['nativeTransport']['resumeAfter'].update(timeSeconds=25),
                         lambda p: p['nativeTransport']['pauseAfter'].update(paused=False)):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): review_media(record)

    def test_nonfinite_clock_or_boolean_sequence_is_refused(self):
        for field, value in (('timeSeconds', float('nan')), ('timeSeconds', float('inf')), ('sequence', True)):
            record = media_proof(); record['checkpoints'][0]['after'][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError): review_media(record)

    def test_playlist_needs_the_ended_event_and_real_next_track_progression(self):
        for mutation in (lambda p: p['playlistHandoff']['after'].update(track=0),
                         lambda p: p['playlistHandoff']['after'].update(endedEvents=0),
                         lambda p: p['playlistHandoff']['after'].update(timeSeconds=0),
                         lambda p: p['playlistHandoff'].update(screenOff=False)):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): review_media(record)


class VerticalVideoEvidence(unittest.TestCase):
    def review(self, proof, images):
        return SHORTS.verify_shorts(proof, images.__getitem__, DECODER)

    def test_both_video_phases_and_native_swipe_are_independently_recomputed(self):
        proof, images = shorts_proof()
        review = self.review(proof, images)
        self.assertEqual([image['name'] for image in review['screenshots']], [
            'home62-shorts-viewport-light-dvh.png',
            'home62-shorts-viewport-light-first.png',
            'home62-shorts-viewport-light-advanced.png',
            'home62-shorts-viewport-light-next.png',
            'home62-shorts-viewport-dark-dvh.png',
            'home62-shorts-viewport-dark-first.png',
            'home62-shorts-viewport-dark-advanced.png',
            'home62-shorts-viewport-dark-next.png',
        ])

    def test_dynamic_viewport_preserves_authored_gap_and_height(self):
        for mutation in (lambda p: p['cases'][0]['dvh']['dom']['video'].__setitem__(3, 400),
                         lambda p: p['cases'][0].update(dvhGapSamples=[]),
                         lambda p: p['cases'][0]['dvhGapSamples'][0].update(red=255)):
            proof, images = shorts_proof(); mutation(proof)
            with self.assertRaises(ValueError): self.review(proof, images)

    def test_full_surface_does_not_hide_a_short_css_video(self):
        proof, images = shorts_proof()
        proof['cases'][0]['first']['dom']['video'][3] = 320
        with self.assertRaises(ValueError): self.review(proof, images)

    def test_authored_ancestor_clipping_and_missing_layout_readback_are_refused(self):
        for mutation in (lambda d: d.pop('root'), lambda d: d.pop('body'), lambda d: d.pop('rootScrollY'),
                         lambda d: d['root'].update(overflowY='hidden'),
                         lambda d: d['body'].update(overflowX='clip'),
                         lambda d: d['root'].update(height='350px'),
                         lambda d: d['body'].update(height='auto'),
                         lambda d: d['body'].update(rect=[0, 0, 200, 350]),
                         lambda d: d['root'].update(scrollHeight=350)):
            proof, images = shorts_proof(); mutation(proof['cases'][0]['first']['dom'])
            with self.assertRaises(ValueError): self.review(proof, images)

    def test_native_swipe_cannot_be_satisfied_by_scrolling_the_outer_document(self):
        for value in (40, -40, float('nan'), True):
            proof, images = shorts_proof(); proof['cases'][0]['next']['dom']['rootScrollY'] = value
            with self.subTest(rootScrollY=value), self.assertRaises(ValueError): self.review(proof, images)

    def test_single_swipe_needs_margin_over_the_measured_card_midpoint(self):
        for mutation in (lambda p: p['cases'][0]['swipe'].update(to=[100, 100]),
                         lambda p: p['cases'][0]['swipe'].update(steps=60),
                         lambda p: p['cases'][0]['first']['dom'].update(clientHeight=420),
                         lambda p: p['cases'][0]['first']['dom'].update(clientHeight=200)):
            proof, images = shorts_proof(); mutation(proof)
            with self.subTest(mutation=mutation), self.assertRaises(ValueError): self.review(proof, images)

    def test_stretched_or_static_lower_pixels_are_refused_even_with_claimed_pass(self):
        for flat in (True, False):
            proof, images = shorts_proof()
            record = proof['cases'][0]['advanced']['screenshot']
            raw = png(False, flat, control=proof['cases'][0]['advanced']['dom']['control'])
            images[record['file']] = raw
            record.update(screenshot(record['file'], raw))
            with self.subTest(flat=flat), self.assertRaises(ValueError): self.review(proof, images)

    def test_actual_capture_clocks_must_span_three_seconds_in_distinct_asset_phases(self):
        for first, advanced in ((5.25, 8.083), (.5, 7), (6, 9.5), (1, 6.49), (1, 12), (5.25, .5)):
            proof, images = shorts_proof()
            proof['cases'][0]['first']['dom']['time'] = first
            proof['cases'][0]['advanced']['dom']['time'] = advanced
            proof['cases'][0]['first']['dom']['frame'].update(mediaTime=12 + first, phaseTime=first)
            proof['cases'][0]['advanced']['dom']['frame'].update(mediaTime=12 + advanced, phaseTime=advanced)
            with self.subTest(first=first, advanced=advanced), self.assertRaises(ValueError):
                self.review(proof, images)
        proof, images = shorts_proof()
        proof['cases'][0]['first']['dom']['time'] = 5.25
        proof['cases'][0]['advanced']['dom']['time'] = 8.25
        proof['cases'][0]['first']['dom']['frame'].update(mediaTime=17.25, phaseTime=5.25)
        proof['cases'][0]['advanced']['dom']['frame'].update(mediaTime=20.25, phaseTime=8.25)
        self.assertTrue(self.review(proof, images)['passed'])

    def test_partial_gray_band_is_refused_even_when_old_range_and_temporal_gates_pass(self):
        # Source20's light-first contained color only at the band's top, then
        # authored gray. A range over the entire band incorrectly accepted it.
        proof, images = shorts_proof()
        row = proof['cases'][0]
        capture = row['first']['screenshot']
        raw = png(False, cutoff=323, control=row['first']['dom']['control'])
        images[capture['file']] = raw
        capture.update(screenshot(capture['file'], raw))
        first = DECODER(raw)
        advanced = DECODER(images[row['advanced']['screenshot']['file']])
        xs, top, bottom = (3, 196), 308, 368
        row['lowerBand']['channelRanges'] = [
            max(max(SHORTS.pixel(image, x, y)[c] for y in range(top, bottom)) -
                min(SHORTS.pixel(image, x, y)[c] for y in range(top, bottom)) for c in range(3))
            for image in (first, advanced) for x in xs]
        row['lowerBand']['temporalMeanDifference'] = sum(
            abs(a - b) for x in xs for y in range(top, bottom)
            for a, b in zip(SHORTS.pixel(first, x, y), SHORTS.pixel(advanced, x, y))) / (len(xs) * (bottom - top) * 3)
        self.assertTrue(all(value >= 60 for value in row['lowerBand']['channelRanges']))
        self.assertGreaterEqual(row['lowerBand']['temporalMeanDifference'], 40)
        with self.assertRaisesRegex(ValueError, 'every lower video row'):
            self.review(proof, images)

    def test_mid_scroll_png_cannot_claim_the_settled_second_card_geometry(self):
        # The source20 dark-next DOM was settled, but its PNG still painted the
        # second button about 40% of a card below the claimed final position.
        proof, images = shorts_proof()
        row = proof['cases'][1]
        capture = row['next']['screenshot']
        left, top, right, bottom = row['next']['dom']['control']
        raw = png(False, control=[left, top + 160, right, bottom + 160])
        images[capture['file']] = raw
        capture.update(screenshot(capture['file'], raw))
        with self.assertRaisesRegex(ValueError, 'painted card control'):
            self.review(proof, images)

    def test_stale_video_frames_or_missing_natural_cycles_cannot_claim_readiness(self):
        for mutation in (
            lambda r: r['first']['dom'].pop('frame'),
            lambda r: r['first']['dom']['frame'].update(observedAtMs=0),
            lambda r: r['first']['dom']['frame'].update(mediaTime=4),
            lambda r: r['advanced']['dom']['frame'].update(cycle=2),
            lambda r: r['nextTapBaseline']['frame'].update(cycle=1),
            lambda r: r['fullViewportBaseline'].update(loadId='another-document'),
            lambda r: r['nextTapBaseline'].update(clicks=[0, 0]),
            lambda r: r['first']['domBefore'].update(receivedAtMs=1),
            lambda r: r['first']['captureTiming'].update(screenshotFinishedAtMs=1),
            lambda r: r['next']['dom']['control'].__setitem__(1, 200),
        ):
            proof, images = shorts_proof(); mutation(proof['cases'][0])
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                self.review(proof, images)

    def test_cumulative_rvfc_pts_keep_raw_values_and_validate_the_derived_cycle(self):
        # The original failed source21 remains failed; only this captured frame's
        # raw PTS/currentTime relationship is used as a telemetry regression.
        observed = dict(time=3.569973, reportedAtMs=36353, receivedAtMs=267395,
                        frame=dict(mediaTime=27.5, phaseTime=3.5, duration=12, cycle=2,
                                   presentedFrames=331, observedAtMs=36109.3))
        self.assertEqual(SHORTS.video_frame(observed)['mediaTime'], 27.5)
        for mutation in (lambda f: f.pop('mediaTime'), lambda f: f.pop('duration'),
                         lambda f: f.update(mediaTime=float('nan')), lambda f: f.update(duration=0),
                         lambda f: f.update(duration=11.5), lambda f: f.update(phaseTime=27.5),
                         lambda f: f.update(phaseTime=3), lambda f: f.update(cycle=0)):
            value = copy.deepcopy(observed); mutation(value['frame'])
            with self.subTest(mutation=mutation), self.assertRaises(ValueError): SHORTS.video_frame(value)
        proof, images = shorts_proof()
        first = proof['cases'][0]['first']
        first['domBefore'].update(time=1.1)
        first['domBefore']['frame'].update(mediaTime=13.1, phaseTime=1.1)
        first['captureTiming']['timeBefore'] = 1.1
        with self.assertRaisesRegex(ValueError, 'fresh, ordered observations'):
            self.review(proof, images)

    def test_reload_stalled_clock_unhandled_click_or_duplicate_theme_is_refused(self):
        for mutation in (lambda p: p['cases'][0]['next']['dom'].update(loadId='reloaded'),
                         lambda p: p['cases'][0]['advanced']['dom'].update(time=1),
                         lambda p: p['cases'][0]['next']['dom'].update(clicks=[0, 0]),
                         lambda p: p['cases'][1].update(theme='light')):
            proof, images = shorts_proof(); mutation(proof)
            with self.assertRaises(ValueError): self.review(proof, images)

    def test_changed_png_bounds_or_forged_pixel_measurement_is_refused(self):
        for mutation in (lambda p: p['cases'][0]['first']['screenshot'].update(sha256='0' * 64),
                         lambda p: p['cases'][0]['first']['native'].update(surface=[0, 0, 200, 300]),
                         lambda p: p['cases'][0]['lowerBand'].update(channelRanges=[255] * 4),
                         lambda p: p['cases'][0]['lowerBand'].update(temporalMeanDifference=200)):
            proof, images = shorts_proof(); mutation(proof)
            with self.assertRaises(ValueError): self.review(proof, images)


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == '--check-shorts-observer':
        print(json.dumps(check_shorts_observer(sys.argv[2]), indent=2))
    else:
        unittest.main()
