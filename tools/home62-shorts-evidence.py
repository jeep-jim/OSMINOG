"""Recompute the local vertical-video regression proof from DOM and PNG bytes."""
import hashlib
import math
import re


VIDEO_SHA256 = '459e0b31a16161adcc8a702ec491a591e3d64c041010c418e71f20086d83828e'


def need(condition, message):
    if not condition:
        raise ValueError('Mouse62 vertical video: ' + message)


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def rect(value):
    return (type(value) is list and len(value) == 4 and all(type(item) is int for item in value)
            and 0 <= value[0] < value[2] and 0 <= value[1] < value[3])


def pixel(image, x, y):
    offset = (y * image['width'] + x) * 4
    return image['data'][offset:offset + 3]


def normal_flow_box(value):
    return (type(value) is dict and value.get('overflowX') == value.get('overflowY') == 'visible'
            and isinstance(value.get('height'), str) and re.fullmatch(r'\d+(?:\.\d+)?px', value['height'])
            and finite(float(value['height'][:-2])) and float(value['height'][:-2]) > 0
            and type(value.get('rect')) is list and len(value['rect']) == 4
            and all(finite(item) for item in value['rect'])
            and value['rect'][0] < value['rect'][2] and value['rect'][1] < value['rect'][3]
            and type(value.get('clientHeight')) is int and value['clientHeight'] > 0
            and type(value.get('scrollHeight')) is int and value['scrollHeight'] >= value['clientHeight'])


def video_frame(dom):
    frame = dom.get('frame')
    need(type(frame) is dict and type(frame.get('presentedFrames')) is int and frame['presentedFrames'] > 0
         and type(frame.get('cycle')) is int and frame['cycle'] >= 0
         and finite(frame.get('mediaTime')) and frame['mediaTime'] >= 0
         and finite(frame.get('duration')) and frame['duration'] == 12
         and finite(frame.get('phaseTime')) and 0 <= frame['phaseTime'] < frame['duration']
         and abs(frame['phaseTime'] - frame['mediaTime'] % frame['duration']) <= 1e-6
         and frame['cycle'] == math.floor(frame['mediaTime'] / frame['duration'])
         and finite(frame.get('observedAtMs')) and frame['observedAtMs'] >= 0
         and finite(dom.get('reportedAtMs')) and 0 <= dom['reportedAtMs'] - frame['observedAtMs'] <= 1000
         and finite(dom.get('time')) and abs(dom['time'] - frame['phaseTime']) <= .5
         and type(dom.get('receivedAtMs')) is int and dom['receivedAtMs'] > 0,
         'fresh actual video-frame observations must agree with the media clock')
    return frame


def painted_card_control(image, control, dpr):
    """Read the unchanged fixture's black border and white inset from actual PNG bytes."""
    left, top, right, bottom = control
    black = ((left + 1, top + 8), (right - 1, top + 8), (left + 1, bottom - 8),
             (right - 1, bottom - 8), (left + 8, top + 1), (right - 8, top + 1),
             (left + 8, bottom - 1), (right - 8, bottom - 1))
    white = ((left + 8, top + 8), (right - 8, top + 8), (left + 8, bottom - 8), (right - 8, bottom - 8))
    for points, is_black in ((black, True), (white, False)):
        for x_css, y_css in points:
            x, y = int(x_css * dpr + .5), int(y_css * dpr + .5)
            need(0 <= x < image['width'] and 0 <= y < image['height'], 'the card paint samples must be on screen')
            rgb = pixel(image, x, y)
            need(all(channel <= 12 for channel in rgb) if is_black else all(channel >= 243 for channel in rgb),
                 'the painted card control differs from its measured DOM geometry')


def painted_video_rows(image, xs, top, bottom):
    # Gray permits every channel within 128 +/- 12. Its entire span is 24;
    # require actual chromatic video at every row, not only a range across the band.
    need(all(max(rgb) - min(rgb) > 24 for x in xs for y in range(top, bottom)
             for rgb in (pixel(image, x, y),)), 'every lower video row must be painted, without an authored gray gap')


def verify_shorts(proof, read_image, decode_png):
    need(type(proof) is dict and proof.get('schema') == 'mouse-home62-shorts-viewport/v1'
         and proof.get('fixture') is True and proof.get('physicalPhoneVerified') is False
         and proof.get('passed') is True, 'actual local fixture and physical-device limit are required')
    need(proof.get('videoAssetSha256') == VIDEO_SHA256, 'the decoded VP8 fixture asset differs')
    cases = proof.get('cases')
    need(type(cases) is list and len(cases) == 2 and all(type(row) is dict for row in cases)
         and [row.get('theme') for row in cases] == ['light', 'dark'], 'both ordered theme cases are required')
    screenshots, seen = [], set()
    for row in cases:
        theme = row['theme']
        decoded, doms, native = {}, {}, {}
        for tag in ('dvh', 'first', 'advanced', 'next'):
            snapshot = row.get(tag)
            need(type(snapshot) is dict, theme + ': all four actual frames are required')
            image = snapshot.get('screenshot')
            name = f'home62-shorts-viewport-{theme}-{tag}.png'
            need(type(image) is dict and set(image) == {'file', 'size', 'sha256', 'width', 'height'}
                 and image['file'] == name and name not in seen, 'one exact screenshot binding is required')
            need(type(image['size']) is int and 8 < image['size'] <= 16 * 1024**2
                 and isinstance(image['sha256'], str) and re.fullmatch('[0-9a-f]{64}', image['sha256']),
                 'bounded exact PNG metadata is required')
            raw = read_image(name)
            need(type(raw) is bytes and len(raw) == image['size']
                 and hashlib.sha256(raw).hexdigest() == image['sha256'], 'the screenshot bytes differ')
            actual = decode_png(raw)
            need(type(actual) is dict and all(type(actual.get(key)) is int for key in ('width', 'height'))
                 and 1 <= actual['width'] <= 8192 and 1 <= actual['height'] <= 8192
                 and actual['width'] * actual['height'] * 4 <= 64 * 1024**2
                 and type(actual.get('data')) is bytes
                 and len(actual['data']) == actual['width'] * actual['height'] * 4,
                 'a complete bounded decoded screenshot is required')
            need(all(type(image[key]) is int and image[key] == actual[key] for key in ('width', 'height')),
                 'reported screenshot dimensions differ')
            observed = snapshot.get('native')
            bounds = [0, 0, actual['width'], actual['height']]
            need(type(observed) is dict and observed.get('root') == observed.get('surface') == bounds
                 and observed.get('theme') == theme and rect(observed.get('bar'))
                 and observed['bar'][2] <= bounds[2] and observed['bar'][3] <= bounds[3],
                 'the actual surface must occupy the complete native window')
            dom = snapshot.get('dom')
            need(type(dom) is dict and dom.get('theme') == theme and type(dom.get('paused')) is bool
                 and (tag == 'dvh' or dom['paused'] is False)
                 and dom.get('mode') == ('dvh' if tag == 'dvh' else 'lvh')
                 and type(dom.get('readyState')) is int and 2 <= dom['readyState'] <= 4
                 and finite(dom.get('time')) and dom['time'] >= 0 and (tag == 'dvh' or dom['time'] > 0)
                 and type(dom.get('loads')) is int and dom['loads'] == 1
                 and isinstance(dom.get('loadId'), str) and 0 < len(dom['loadId']) <= 100
                 and type(dom.get('sequence')) is int and dom['sequence'] > 0,
                 'one loaded, advancing actual media document is required')
            need(type(dom.get('viewport')) is list and len(dom['viewport']) == 2
                 and all(finite(item) and item > 0 for item in dom['viewport'])
                 and finite(dom.get('dpr')) and 0 < dom['dpr'] <= 8
                 and type(dom.get('video')) is list and len(dom['video']) == 4
                 and all(finite(item) for item in dom['video'])
                 and dom['video'][0] < dom['video'][2] and dom['video'][1] < dom['video'][3]
                 and finite(dom.get('clientHeight')) and dom['clientHeight'] > 0
                 and finite(dom.get('scrollTop')) and dom['scrollTop'] >= 0
                 and type(dom.get('clicks')) is list and len(dom['clicks']) == 2
                 and all(type(item) is int and item >= 0 for item in dom['clicks']),
                 'actual viewport, video rectangle and control readback are required')
            need(type(dom.get('index')) is int and dom['index'] == (1 if tag == 'next' else 0),
                 'the vertical swipe must advance to the second card')
            need(normal_flow_box(dom.get('root')) and normal_flow_box(dom.get('body'))
                 and finite(dom.get('rootScrollY')) and abs(dom['rootScrollY']) <= 1,
                 'the authored feed needs measured nonclipping root/body boxes and an unscrolled outer document')
            video_height = dom['video'][3] - dom['video'][1]
            for ancestor_name in ('root', 'body'):
                ancestor = dom[ancestor_name]
                need(float(ancestor['height'][:-2]) >= video_height - 1.5
                     and ancestor['rect'][0] <= dom['video'][0] + 1.5
                     and ancestor['rect'][1] <= dom['video'][1] + 1.5
                     and ancestor['rect'][2] >= dom['video'][2] - 1.5
                     and ancestor['rect'][3] >= dom['video'][3] - 1.5,
                     'the measured normal-flow ancestors must contain the authored video')
            need(tag == 'dvh' or dom['root']['scrollHeight'] > dom['root']['clientHeight'],
                 'the full-height page must have actual root overflow beyond its layout viewport')
            frame = video_frame(dom)
            control = dom.get('control')
            width = dom['video'][2] - dom['video'][0]
            expected_control = [dom['video'][0] + width / 4, dom['video'][1] + video_height / 4,
                                dom['video'][0] + width * 3 / 4, dom['video'][1] + video_height / 4 + 52]
            need(type(control) is list and len(control) == 4 and all(finite(value) for value in control)
                 and all(abs(a - b) <= 1.5 for a, b in zip(control, expected_control)),
                 'the measured control must retain the actual authored card geometry')
            painted_card_control(actual, control, dom['dpr'])
            before, timing = snapshot.get('domBefore'), snapshot.get('captureTiming')
            need(type(before) is dict and type(timing) is dict, 'both raw observations and capture timestamps are required')
            before_frame = video_frame(before)
            stamps = [timing.get(key) for key in ('startedAtMs', 'geometryReadyAtMs', 'screenshotStartedAtMs',
                                                 'screenshotFinishedAtMs', 'domReadAtMs')]
            need(all(type(value) is int and value > 0 for value in stamps) and stamps == sorted(stamps)
                 and 0 <= stamps[2] - before['receivedAtMs'] <= 1000
                 and 0 <= stamps[4] - dom['receivedAtMs'] <= 1000
                 and all(before.get(key) == dom.get(key) for key in ('loadId', 'loads', 'mode', 'index', 'theme'))
                 and before.get('paused') is False and dom['paused'] is False
                 and type(before.get('sequence')) is int and before['sequence'] <= dom['sequence']
                 and before_frame['cycle'] == frame['cycle']
                 and before_frame['presentedFrames'] <= frame['presentedFrames']
                 and before_frame['mediaTime'] <= frame['mediaTime']
                 and before['receivedAtMs'] <= dom['receivedAtMs']
                 and timing.get('sequenceBefore') == before['sequence'] and timing.get('timeBefore') == before['time'],
                 'the one screenshot must retain fresh, ordered observations of the same actual video cycle')
            phase_min, phase_max = (6.5, 9.5) if tag == 'advanced' else (.6, 3.5)
            need(phase_min <= before['time'] <= phase_max and phase_min <= before_frame['phaseTime'] <= phase_max,
                 'capture readiness must use the current media and actual video-frame phase')
            decoded[tag], doms[tag], native[tag] = actual, dom, observed
            seen.add(name)
            screenshots.append({'name': name, 'width': actual['width'], 'height': actual['height']})
        dvh, first, advanced, next_card = (doms[tag] for tag in ('dvh', 'first', 'advanced', 'next'))
        need(.6 <= first['time'] < 6 and 6.5 <= advanced['time'] < 12,
             'the captured frames must remain in the actual first and second asset color phases without wrapping')
        need(.6 <= first['frame']['phaseTime'] < 6 and 6.5 <= advanced['frame']['phaseTime'] < 12
             and first['frame']['cycle'] == advanced['frame']['cycle']
             and advanced['frame']['phaseTime'] - first['frame']['phaseTime'] >= 3
             and advanced['frame']['mediaTime'] - first['frame']['mediaTime'] >= 3
             and first['frame']['presentedFrames'] < advanced['frame']['presentedFrames'],
             'actual video frames must span three seconds in one natural cycle')
        need(dvh['loadId'] == first['loadId'] == advanced['loadId'] == next_card['loadId']
             and dvh['sequence'] < first['sequence'] < advanced['sequence'] < next_card['sequence']
             and advanced['time'] - first['time'] >= 3,
             'the same media/document must continue without a reload or stalled clock')
        need(next_card['time'] > .3 and next_card['clicks'][1] == 1
             and next_card['scrollTop'] >= next_card['clientHeight'] * .95,
             'the native swipe and actual second-card control must take effect')
        need(abs(next_card['scrollTop'] - next_card['clientHeight']) <= 1
             and all(abs(a - b) <= 1.5 for a, b in zip(next_card['video'], first['video'])),
             'the captured second card must retain its actual final snap geometry')
        for key, target, prior, index in (('fullViewportBaseline', first, dvh, 0), ('nextTapBaseline', next_card, advanced, 1)):
            baseline = row.get(key)
            need(type(baseline) is dict, 'the actual mode-change and second-card tap baselines are required')
            baseline_frame = video_frame(baseline)
            need(baseline.get('mode') == 'lvh' and baseline.get('index') == index and baseline.get('paused') is False
                 and baseline.get('loadId') == target['loadId'] and baseline.get('loads') == 1
                 and type(baseline.get('sequence')) is int and prior['sequence'] < baseline['sequence'] < target['sequence']
                 and baseline_frame['cycle'] + 1 == target['frame']['cycle']
                 and baseline_frame['presentedFrames'] < target['frame']['presentedFrames']
                 and baseline_frame['mediaTime'] < target['frame']['mediaTime']
                 and baseline['receivedAtMs'] < target['receivedAtMs']
                 and (index == 0 or (baseline.get('clicks') == [0, 1] and finite(baseline.get('scrollTop'))
                                    and finite(baseline.get('clientHeight'))
                                    and abs(baseline['scrollTop'] - baseline['clientHeight']) <= 1)),
                 'each layout transition must be followed by an observed next natural video cycle')
        need(.6 <= next_card['time'] < 6 and .6 <= next_card['frame']['phaseTime'] < 6,
             'the settled second-card capture must remain in its observed first phase')
        need(all(native[tag] == native['first'] for tag in ('dvh', 'advanced', 'next')),
             'the fixed native viewport changed between video snapshots')
        root, bar = native['first']['root'], native['first']['bar']
        band = row.get('lowerBand')
        expected_rect = [root[0], bar[1] + 8, root[2], bar[3] - 12]
        offset = int((root[2] - root[0]) * .015 + .5)
        xs = [root[0] + offset, root[2] - 1 - offset]
        need(abs((dvh['video'][3] - dvh['video'][1]) - dvh['viewport'][1]) <= 1.5,
             'The authored dynamic viewport height must retain its real CSS meaning')
        dvh_bottom = dvh['video'][3] * dvh['dpr'] + root[1]
        gap_samples = row.get('dvhGapSamples')
        need(type(gap_samples) is list, 'Actual authored dynamic-viewport gap measurements are required')
        expected_samples = []
        if dvh_bottom + 16 < bar[3]:
            y = math.ceil(dvh_bottom) + 8
            need(0 <= y < root[3], 'The authored background sample must lie on screen')
            for x in xs:
                rgb = list(pixel(decoded['dvh'], x, y))
                need(all(abs(channel - 128) <= 12 for channel in rgb),
                     'The dynamic viewport must show authored gray, without copying a video row into its gap')
                expected_samples.append(dict(x=x, y=y, red=rgb[0], green=rgb[1], blue=rgb[2]))
        need(gap_samples == expected_samples, 'The reported dynamic-viewport gap pixels differ')
        need(type(band) is dict and band.get('rect') == expected_rect and rect(expected_rect)
             and expected_rect[3] - expected_rect[1] >= 32 and band.get('xSamples') == xs,
             'the lower video sample must sit beside the floating controls')
        for dom in (first, advanced, next_card):
            need(dom['video'][0] * dom['dpr'] <= xs[0] + 2
                 and dom['video'][2] * dom['dpr'] >= xs[1] - 2
                 and dom['video'][1] * dom['dpr'] <= expected_rect[1] + 2
                 and dom['video'][3] * dom['dpr'] >= bar[3] - 2,
                 'the actual video rectangle ends before the lower sample band')
        for tag in ('first', 'advanced', 'next'):
            painted_video_rows(decoded[tag], xs, expected_rect[1], expected_rect[3])
        ranges = []
        for tag in ('first', 'advanced'):
            image = decoded[tag]
            for x in xs:
                samples = [pixel(image, x, y) for y in range(expected_rect[1], expected_rect[3])]
                ranges.append(max(max(sample[channel] for sample in samples) - min(sample[channel] for sample in samples)
                                  for channel in range(3)))
        count = len(xs) * (expected_rect[3] - expected_rect[1]) * 3
        difference = sum(abs(a - b) for x in xs for y in range(expected_rect[1], expected_rect[3])
                         for a, b in zip(pixel(decoded['first'], x, y), pixel(decoded['advanced'], x, y))) / count
        need(type(band.get('channelRanges')) is list and band['channelRanges'] == ranges
             and all(value >= 60 for value in ranges), 'the lower video has a flat or stretched row')
        need(finite(band.get('temporalMeanDifference')) and abs(band['temporalMeanDifference'] - difference) <= 1e-8
             and difference >= 40, 'the video frame below the toolbar did not visibly advance')
        swipe = row.get('swipe')
        need(type(swipe) is dict and swipe.get('steps') == 30
             and swipe.get('from') == [root[2] // 2, root[3] * 3 // 4]
             and swipe.get('to') == [root[2] // 2, root[3] // 8], 'one measured native vertical swipe is required')
        card_height_px = first['clientHeight'] * first['dpr']
        travel_px = swipe['from'][1] - swipe['to'][1]
        need(card_height_px * .60 <= travel_px < card_height_px,
             'the single native swipe must cross the actual card midpoint with margin')
    return {'schema': 'mouse-home62-shorts-viewport-review/v1', 'passed': True,
            'fixture': True, 'physicalPhoneVerified': False, 'caseCount': 2, 'screenshots': screenshots}
