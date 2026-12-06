"""Synthetic refusal cases for the real media and vertical-video evidence readers."""
import copy
import hashlib
import importlib.util
from pathlib import Path
import struct
import unittest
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
            'durationSeconds': 600,
            'track': 0, 'endedEvents': 0, 'hidden': hidden,
            'visibilityState': 'hidden' if hidden else 'visible', 'hiddenPauseEvents': hidden_events}


def media_proof():
    return {'schema': 'mouse-home62-media-playback/v1', 'passed': True, 'actualGecko': True,
            'actualHtmlAudioElement': True, 'localHttpFixture': True, 'physicalPhoneVerified': False,
            'visibilityPolicy': 'pause-on-hidden/v1', 'hiddenPauseBaseline': 2,
            'checkpoints': [{'name': name, 'before': probe(10 + i * 3, 10 + i * 3),
                             'after': probe(12 + i * 3, 12 + i * 3), 'sameSession': True, 'foregroundService': True}
                            for i, name in enumerate(('window', 'room', 'overview', 'background', 'locked'))],
            'longLockedPlayback': {'passed': True, 'minimumDurationMs': 360000, 'observationMs': 360000,
                                   'emulatedBatteryUnplugged': True, 'forcedDoze': False, 'remoteStreamingVerified': False,
                                   'samples': [{'observedAtMs': seq * 1000, 'probe': probe(seq, seq),
                                                'sameSession': True, 'screenOff': True, 'foregroundService': True,
                                                'androidPlaybackState': 3, 'cpuWakeLockHeld': True,
                                                'batteryPowered': True, 'interactive': False,
                                                'deviceIdleMode': False, 'batteryOptimizationExempt': False}
                                               for seq in range(30, 391, 30)]},
            'audioFocus': {'requestedGain': 2, 'requestResult': 1, 'abandonResult': 1,
                           'before': probe(400, 390), 'pauseBefore': probe(401, 391, True, hidden=False),
                           'pauseAfter': probe(404, 391, True, hidden=False), 'resumeAfter': probe(406, 393),
                           'pauseObservationMs': 3000, 'androidPausedState': 2, 'androidPlayingState': 3,
                           'screenOff': True},
            'nativeTransport': {'pauseBefore': probe(410, 394, True, 3), 'pauseAfter': probe(413, 394, True, 3),
                                'resumeBefore': probe(413, 394, True, 3), 'resumeAfter': probe(415, 396, hidden_events=3),
                                'pauseObservationMs': 3000, 'androidPaused': True, 'androidPlaying': True},
            'playlistHandoff': {'before': probe(420, 598, hidden_events=3),
                                'after': dict(probe(425, 2, hidden_events=4), track=1, endedEvents=1),
                                'sameSession': True, 'foregroundService': True, 'screenOff': True},
            'privateMetadataRedacted': True, 'privateClosedCleanup': True, 'closedSessionReleased': True}


def png(phase, flat=False, cutoff=None):
    width, height = 200, 400
    rows = []
    for y in range(height):
        red = 20 if y % 20 < 10 else 220
        rgb = (220 - (red - 20), 140, 60) if phase else (red, 20, 60)
        if flat or (cutoff is not None and y >= cutoff):
            rgb = (128, 128, 128)
        rows.append(b'\x00' + bytes((*rgb, 255)) * width)
    def chunk(kind, value):
        return struct.pack('>I', len(value)) + kind + value + struct.pack('>I', zlib.crc32(kind + value) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(b''.join(rows))) + chunk(b'IEND', b''))


def screenshot(name, raw):
    return {'file': name, 'size': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(), 'width': 200, 'height': 400}


def shorts_proof():
    cases, images = [], {}
    for theme in ('light', 'dark'):
        row = {'theme': theme, 'swipe': {'from': [100, 300], 'to': [100, 100], 'steps': 30},
               'dvhGapSamples': [dict(x=x, y=358, red=128, green=128, blue=128) for x in (3, 196)],
               'lowerBand': {'rect': [0, 308, 200, 368], 'xSamples': [3, 196],
                             'channelRanges': [200] * 4, 'temporalMeanDifference': 320 / 3}}
        for tag, time, sequence, index in (('dvh', 0, 1, 0), ('first', 1, 2, 0), ('advanced', 7, 3, 0), ('next', 1, 4, 1)):
            name = f'home62-shorts-viewport-{theme}-{tag}.png'
            images[name] = png(tag == 'advanced', cutoff=350 if tag == 'dvh' else None)
            height = 350 if tag == 'dvh' else 400
            root_box = {'rect': [0, 0, 200, height + 50], 'height': f'{height}px',
                        'overflowX': 'visible', 'overflowY': 'visible', 'clientHeight': 350, 'scrollHeight': height + 50}
            body_box = {'rect': [0, 0, 200, height], 'height': f'{height}px',
                        'overflowX': 'visible', 'overflowY': 'visible', 'clientHeight': height, 'scrollHeight': height}
            row[tag] = {'dom': {'theme': theme, 'loadId': theme + '-synthetic-fixture', 'loads': 1,
                               'sequence': sequence, 'index': index, 'time': time, 'paused': tag == 'dvh', 'readyState': 4,
                               'mode': 'dvh' if tag == 'dvh' else 'lvh',
                               'video': [0, 0, 200, 350 if tag == 'dvh' else 400], 'viewport': [200, 350], 'dpr': 1,
                               'root': root_box, 'body': body_box, 'rootScrollY': 0,
                               'clicks': [0, index], 'scrollTop': 400 * index, 'clientHeight': 400},
                        'native': {'root': [0, 0, 200, 400], 'surface': [0, 0, 200, 400],
                                   'bar': [50, 300, 150, 380], 'theme': theme},
                        'screenshot': screenshot(name, images[name])}
        cases.append(row)
    return {'schema': 'mouse-home62-shorts-viewport/v1', 'fixture': True, 'physicalPhoneVerified': False,
            'videoAssetSha256': SHORTS.VIDEO_SHA256, 'passed': True, 'cases': cases}, images


class MediaClockEvidence(unittest.TestCase):
    def test_all_fresh_real_clock_observation_shapes_are_accepted(self):
        review = MEDIA.verify_media(media_proof())
        self.assertEqual(review['checkpoints'], 5)
        self.assertIs(review['pageVisibilityPolicyVerified'], True)
        self.assertIs(review['transientFocusInterruptionVerified'], True)
        self.assertIs(review['longLockedPlaybackVerified'], True)
        self.assertEqual(review['lockedPlaybackObservationMs'], 360000)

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
            with self.assertRaises(ValueError): MEDIA.verify_media(record)

    def test_locked_playback_requires_actual_service_session_screen_and_wake_lock(self):
        for field, value in (('sameSession', False), ('screenOff', False), ('foregroundService', False),
                             ('androidPlaybackState', 2), ('androidPlaybackState', True), ('cpuWakeLockHeld', False),
                             ('batteryPowered', False), ('interactive', True), ('deviceIdleMode', None),
                             ('batteryOptimizationExempt', 0)):
            record = media_proof(); record['longLockedPlayback']['samples'][6][field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ValueError): MEDIA.verify_media(record)

    def test_locked_playback_refuses_stale_frozen_reloaded_hidden_and_seeked_probes(self):
        for field, value in (('receivedAtMs', 200000), ('receivedAtMs', 210001), ('sequence', 180),
                             ('timeSeconds', 180), ('timeSeconds', 250), ('paused', True), ('track', 1),
                             ('endedEvents', 1), ('durationSeconds', 601), ('hiddenPauseEvents', 3),
                             ('hidden', True), ('visibilityState', 'hidden')):
            record = media_proof(); record['longLockedPlayback']['samples'][6]['probe'][field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ValueError): MEDIA.verify_media(record)

    def test_locked_wall_clock_span_and_fresh_sample_order_are_required(self):
        for mutation in (lambda p: p['longLockedPlayback']['samples'][6].update(observedAtMs=250000),
                         lambda p: p['longLockedPlayback']['samples'][6].update(observedAtMs=180000),
                         lambda p: p['longLockedPlayback']['samples'][0]['probe'].update(sequence=1),
                         lambda p: p['audioFocus']['before'].update(sequence=1),
                         lambda p: p['longLockedPlayback'].update(observationMs=390000)):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): MEDIA.verify_media(record)

    def test_old_short_fixture_duration_and_fabricated_media_time_are_refused(self):
        for field, value in (('durationSeconds', 180), ('durationSeconds', float('nan')),
                             ('durationSeconds', True), ('timeSeconds', 601)):
            record = media_proof(); record['longLockedPlayback']['samples'][3]['probe'][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError): MEDIA.verify_media(record)
        record = media_proof(); record['playlistHandoff']['before']['timeSeconds'] = 178
        with self.assertRaises(ValueError): MEDIA.verify_media(record)

    def test_transient_focus_requires_the_actual_granted_and_abandoned_android_request(self):
        for mutation in (lambda p: p.pop('audioFocus'), lambda p: p['audioFocus'].update(requestedGain=1),
                         lambda p: p['audioFocus'].update(requestResult=0),
                         lambda p: p['audioFocus'].update(abandonResult=0),
                         lambda p: p['audioFocus'].update(androidPausedState=3),
                         lambda p: p['audioFocus'].update(screenOff=False)):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): MEDIA.verify_media(record)

    def test_transient_focus_requires_paused_clock_visible_page_and_actual_resume(self):
        for mutation in (lambda p: p['audioFocus']['pauseAfter'].update(hidden=True, visibilityState='hidden'),
                         lambda p: p['audioFocus']['pauseAfter'].update(hiddenPauseEvents=3),
                         lambda p: p['audioFocus']['pauseAfter'].update(timeSeconds=28),
                         lambda p: p['audioFocus']['pauseAfter'].update(sequence=31),
                         lambda p: p['audioFocus']['resumeAfter'].update(paused=True),
                         lambda p: p['audioFocus']['resumeAfter'].update(timeSeconds=26)):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): MEDIA.verify_media(record)

    def test_old_fixture_without_observed_visibility_policy_is_refused(self):
        for mutation in (lambda p: p.pop('visibilityPolicy'), lambda p: p.pop('hiddenPauseBaseline'),
                         lambda p: p['checkpoints'][0]['before'].pop('hidden'),
                         lambda p: p['checkpoints'][0]['after'].pop('hiddenPauseEvents')):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): MEDIA.verify_media(record)

    def test_playing_page_cannot_hide_or_trigger_its_hidden_pause_policy(self):
        for mutation in (lambda p: p['checkpoints'][-1]['after'].update(hidden=True, visibilityState='hidden'),
                         lambda p: p['checkpoints'][0]['after'].update(hiddenPauseEvents=3),
                         lambda p: p['checkpoints'][0]['before'].update(visibilityState='hidden')):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): MEDIA.verify_media(record)

    def test_user_pause_must_restore_hidden_state_and_native_resume_retain_visibility(self):
        for mutation in (lambda p: p['nativeTransport']['pauseAfter'].update(hidden=False, visibilityState='visible'),
                         lambda p: p['nativeTransport']['pauseBefore'].update(hiddenPauseEvents=2),
                         lambda p: p['nativeTransport']['resumeAfter'].update(hidden=True, visibilityState='hidden'),
                         lambda p: p['nativeTransport']['resumeAfter'].update(hiddenPauseEvents=4),
                         lambda p: p['playlistHandoff']['after'].update(hidden=True, visibilityState='hidden')):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): MEDIA.verify_media(record)

    def test_stale_frozen_or_paused_screen_off_probe_is_refused(self):
        for field, value in (('sequence', 19), ('timeSeconds', 19), ('paused', True), ('receivedAtMs', 19000)):
            record = media_proof(); record['checkpoints'][-1]['after'][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError): MEDIA.verify_media(record)

    def test_missing_session_and_partial_transition_claims_are_refused(self):
        for mutation in (lambda p: p['checkpoints'].pop(), lambda p: p['checkpoints'][0].update(sameSession=False),
                         lambda p: p['checkpoints'][0].update(foregroundService=False),
                         lambda p: p.update(physicalPhoneVerified=True), lambda p: p.update(privateMetadataRedacted=False)):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): MEDIA.verify_media(record)

    def test_native_pause_cannot_creep_or_reuse_a_cached_probe(self):
        for mutation in (lambda p: p['nativeTransport']['pauseAfter'].update(timeSeconds=26),
                         lambda p: p['nativeTransport']['pauseAfter'].update(sequence=30),
                         lambda p: p['nativeTransport'].update(pauseObservationMs=5000),
                         lambda p: p['nativeTransport']['resumeAfter'].update(timeSeconds=25),
                         lambda p: p['nativeTransport']['pauseAfter'].update(paused=False)):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): MEDIA.verify_media(record)

    def test_nonfinite_clock_or_boolean_sequence_is_refused(self):
        for field, value in (('timeSeconds', float('nan')), ('timeSeconds', float('inf')), ('sequence', True)):
            record = media_proof(); record['checkpoints'][0]['after'][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError): MEDIA.verify_media(record)

    def test_playlist_needs_the_ended_event_and_real_next_track_progression(self):
        for mutation in (lambda p: p['playlistHandoff']['after'].update(track=0),
                         lambda p: p['playlistHandoff']['after'].update(endedEvents=0),
                         lambda p: p['playlistHandoff']['after'].update(timeSeconds=0),
                         lambda p: p['playlistHandoff'].update(screenOff=False)):
            record = media_proof(); mutation(record)
            with self.assertRaises(ValueError): MEDIA.verify_media(record)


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

    def test_stretched_or_static_lower_pixels_are_refused_even_with_claimed_pass(self):
        for flat in (True, False):
            proof, images = shorts_proof()
            record = proof['cases'][0]['advanced']['screenshot']
            raw = png(False, flat)
            images[record['file']] = raw
            record.update(screenshot(record['file'], raw))
            with self.subTest(flat=flat), self.assertRaises(ValueError): self.review(proof, images)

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
    unittest.main()
