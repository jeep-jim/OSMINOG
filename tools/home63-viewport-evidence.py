#!/usr/bin/env python3
"""Independently read installed63 fixed/sticky geometry, trusted taps and PNGs.

The caller binds the exact source run, class/method and every archive member.
This reader never runs a browser and never substitutes success flags for the
original native/DOM observations or original screenshot pixels.
"""
import hashlib
import json
import math
import re


SCHEMA = 'mouse-home63-viewport-v2'
RAW_SCHEMA = 'mouse-home63-viewport-capture-v2'
IDS = {orientation + '-' + kind for orientation in ('portrait', 'landscape') for kind in ('fixed', 'sticky')}
PHASES = ('initial', 'scrolled')
NATIVE_KEYS = {'rootBounds', 'hostBounds', 'surfaceBounds', 'holderFrame', 'documentBounds',
               'addressBounds', 'addressControlBounds', 'siteControlBounds', 'windowsControlBounds',
               'systemTop', 'systemBottom', 'safeLeft', 'safeRight',
               'topProtection', 'bottomProtection', 'endScrollGapPx', 'fadeExtentPx', 'density',
               'imeVisible', 'imeBottom', 'surfaceValid', 'sessionBound'}
DOM_KEYS = {'id', 'sequence', 'observedAtMs', 'devicePixelRatio', 'visualWidth', 'visualHeight',
            'innerHeight', 'clientHeight', 'scrollY', 'rootPaddingTop', 'rootPaddingBottom',
            'elements', 'styles', 'clicks', 'events'}
ELEMENTS = {'header', 'footer', 'bottomNav', 'viewportLayer', 'nestedSticky', 'localFixed'}


def need(value, message):
    if not value:
        raise ValueError('Mouse63 viewport: ' + message)


def fields(value, expected, where):
    need(type(value) is dict and set(value) == set(expected), where + ': exact fields required')
    return value


def number(value, where, low=-1_000_000, high=1_000_000):
    need(type(value) in (int, float) and low <= value <= high and math.isfinite(value),
         where + ': finite bounded number required')
    return value


def integer(value, where, low=0, high=32768):
    need(type(value) is int and low <= value <= high, where + ': bounded integer required')
    return value


def rect(value, where, css=False):
    need(type(value) is list and len(value) == 4, where + ': four coordinates required')
    for item in value:
        (number if css else integer)(item, where)
    need(value[0] < value[2] and value[1] < value[3], where + ': nonempty ordered rectangle required')
    return value


def width(value):
    return value[2] - value[0]


def height(value):
    return value[3] - value[1]


def inside(outer, inner, tolerance=0):
    return (outer[0] - tolerance <= inner[0] < inner[2] <= outer[2] + tolerance
            and outer[1] - tolerance <= inner[1] < inner[3] <= outer[3] + tolerance)


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def decode_json(raw):
    need(type(raw) is bytes and 0 < len(raw) <= 512 * 1024, 'bounded original JSON required')
    def pairs(items):
        value = {}
        for key, item in items:
            need(key not in value, 'duplicate raw JSON field')
            value[key] = item
        return value
    def constant(value):
        raise ValueError('Nonfinite viewport JSON constant: ' + value)
    return json.loads(raw.decode('utf-8'), object_pairs_hook=pairs, parse_constant=constant)


def native_geometry(value, orientation):
    fields(value, NATIVE_KEYS, 'native')
    for key in ('rootBounds', 'hostBounds', 'surfaceBounds', 'holderFrame', 'documentBounds',
                'addressBounds', 'addressControlBounds', 'siteControlBounds', 'windowsControlBounds'):
        rect(value[key], key)
    for key in ('systemTop', 'systemBottom', 'safeLeft', 'safeRight', 'topProtection', 'bottomProtection', 'endScrollGapPx', 'imeBottom'):
        integer(value[key], key)
    density = number(value['density'], 'density', .1, 8)
    root, host, surface, holder, document, address, control = (value[key] for key in (
        'rootBounds', 'hostBounds', 'surfaceBounds', 'holderFrame', 'documentBounds', 'addressBounds', 'addressControlBounds'))
    need(root[:2] == [0, 0] and host == root and value['imeVisible'] is False and value['imeBottom'] == 0,
         'full measured host with hidden keyboard required')
    need((width(root) < height(root)) if orientation == 'portrait' else width(root) > height(root),
         'native display orientation differs')
    need(value['surfaceValid'] is True and value['sessionBound'] is True, 'live bound Gecko surface required')
    need(surface == [host[0] + value['safeLeft'], host[1], host[2] - value['safeRight'], host[3]],
         'Gecko surface must retain the full vertical host and only horizontal safe insets')
    need(holder == [0, 0, width(surface), height(surface)], 'actual holder frame differs from surface')
    extent = number(value['fadeExtentPx'], 'fadeExtentPx', .1, height(host))
    expected_extent = min(max(height(host) * 70 / 1280, value['systemTop'] * 1.4), height(host) / 3)
    need(abs(extent - expected_extent) <= .01 and value['topProtection'] == math.ceil(extent),
         'top protection must be the measured existing fade extent')
    need(0 < value['bottomProtection'] < height(surface) - value['topProtection'], 'nonempty protected viewport required')
    bottom_extent = min(max(height(host) * 70 / 1280, value['systemBottom'] * 1.4), height(host) / 3)
    need(value['bottomProtection'] == math.ceil(bottom_extent),
         'site navigation must use the measured bottom fade/system edge, independent of native chrome')
    need(document == [surface[0], surface[1] + value['topProtection'], surface[2], surface[3] - value['bottomProtection']],
         'interactive document edges differ from native protection')
    need(inside(host, address), 'native address row must remain inside the observed host')
    for key in ('addressControlBounds', 'siteControlBounds', 'windowsControlBounds'):
        actual = value[key]
        need(inside(address, actual), 'each actual native control must remain inside its whole row')
        need(abs(actual[1] - address[1] - math.floor(8 * density + .5)) <= 1
             and abs(address[3] - actual[3] - math.floor(8 * density + .5)) <= 1,
             'whole native row must preserve both eight-dp paddings')
    need(value['endScrollGapPx'] == math.floor(32 * density + .5), 'normal-flow scroll reserve must stay32dp')
    return value


def physical(value, native, name):
    scale, surface = value['devicePixelRatio'], native['surfaceBounds']
    return [surface[index % 2] + coordinate * scale for index, coordinate in enumerate(value['elements'][name])]


def dom_geometry(value, native, case_id, phase):
    fields(value, DOM_KEYS, 'DOM')
    need(value['id'] == case_id, 'DOM belongs to another fixture')
    integer(value['sequence'], 'DOM sequence', 1, 10_000_000)
    number(value['observedAtMs'], 'DOM observation time', 0, 10**15)
    scale = number(value['devicePixelRatio'], 'devicePixelRatio', .1, 16)
    for key in ('visualWidth', 'visualHeight', 'innerHeight', 'clientHeight'):
        number(value[key], key, 1)
    for key in ('rootPaddingTop', 'rootPaddingBottom'):
        number(value[key], key, 0)
    scroll = number(value['scrollY'], 'scrollY', -1)
    need(abs(scroll) <= 1 if phase == 'initial' else scroll > 0, 'initial/scrolled viewport state differs')
    surface, document = native['surfaceBounds'], native['documentBounds']
    need(abs(value['visualWidth'] * scale - width(surface)) <= 4, 'actual CSS width differs from full surface')
    need(all(abs(value[key] * scale - (height(surface) - native['bottomProtection'])) <= 4
             for key in ('visualHeight', 'innerHeight', 'clientHeight')), 'layout/visual viewport differs from native toolbar protection')
    need(abs(value['rootPaddingTop'] * scale - native['topProtection']) <= 4,
         'document top padding differs from measured fade clearance')
    flow_overlap = surface[3] - native['addressControlBounds'][1]
    need(abs(value['rootPaddingBottom'] * scale - flow_overlap - native['endScrollGapPx']) <= 4,
         'normal-flow padding must include actual native chrome overlap and separate32dp reserve')
    fields(value['elements'], ELEMENTS, 'DOM elements')
    for name, box in value['elements'].items():
        rect(box, 'DOM ' + name, css=True)
    for name in ('header', 'footer', 'bottomNav'):
        need(inside(document, physical(value, native, name), 2), name + ' is covered by physical system/glass edges')
    need(abs(physical(value, native, 'header')[1] - document[1]) <= 2,
         'fixed/sticky header must meet the readable top edge')
    need(abs(physical(value, native, 'footer')[3] - document[3]) <= 2,
         'site footer must meet the measured lower fade edge')
    footer, menu, header = (physical(value, native, key) for key in ('footer', 'bottomNav', 'header'))
    need(all(abs(a - b) <= 2 for a, b in zip(footer, menu)),
         'actual footer button must occupy the reported semantic navigation bounds')
    gap = math.floor(10 * native['density'] + .5)
    for key in ('addressControlBounds', 'siteControlBounds', 'windowsControlBounds'):
        control = native[key]
        need(header[3] <= control[1] + 2 and abs(footer[1] - control[3] - gap) <= 2,
             'every actual native control must clear the header and sit ten-dp above site navigation')
    fields(value['styles'], ('header', 'bottomNav', 'nestedSticky', 'localFixed', 'viewportLayer'), 'computed styles')
    positions = {'header': case_id.split('-')[1], 'nestedSticky': 'sticky', 'localFixed': 'fixed', 'viewportLayer': 'fixed'}
    for name, expected in positions.items():
        style = fields(value['styles'][name], ('position', 'top'), 'style ' + name)
        need(style['position'] == expected, 'author position changed: ' + name)
        top = number(style['top'], name + '.top')
        if name != 'header':
            need(abs(top) <= .01, 'local sticky/fixed or full-viewport layer was incorrectly moved')
    menu_style = fields(value['styles']['bottomNav'], ('position', 'bottom'), 'bottom navigation style')
    need(menu_style['position'] == case_id.split('-')[1]
         and abs(number(menu_style['bottom'], 'bottomNav.bottom')) <= .01,
         'actual site navigation must retain the fixture fixed/sticky bottom anchor')
    layer = value['elements']['viewportLayer']
    need(abs(layer[1]) * scale <= 2 and abs(height(layer) - value['visualHeight']) * scale <= 2,
         'author fixed100dvh viewport layer must keep its original extent')
    count = 0 if phase == 'initial' else 1
    fields(value['clicks'], ('header', 'footer'), 'click counters')
    need(all(type(value['clicks'][name]) is int and value['clicks'][name] == count for name in ('header', 'footer')),
         'actual DOM controls must receive one native tap each only after scroll')
    events = value['events']
    need(type(events) is list and len(events) == count * 2, 'exact native click event records required')
    seen, previous = set(), 0
    for event in events:
        fields(event, ('sequence', 'target', 'isTrusted', 'clientX', 'clientY'), 'native click event')
        seq = integer(event['sequence'], 'event sequence', 1, value['sequence'])
        target = event['target']
        need(seq > previous and target in ('header', 'footer') and target not in seen and event['isTrusted'] is True,
             'distinct ordered trusted DOM click events required')
        box = value['elements'][target]
        x = number(event['clientX'], 'clientX'); y = number(event['clientY'], 'clientY')
        need(box[0] <= x <= box[2] and box[1] <= y <= box[3]
             and abs(x - (box[0] + box[2]) / 2) * scale <= 2
             and abs(y - (box[1] + box[3]) / 2) * scale <= 2,
             'trusted tap must hit the actual measured control center')
        previous = seq; seen.add(target)
    return value


def measure_pixels(image, native, dom, kind):
    root = native['rootBounds']
    need(image.get('width') == width(root) and image.get('height') == height(root)
         and type(image.get('data')) is bytes and len(image['data']) == width(root) * height(root) * 4,
         'original screenshot must cover the full observed native root')
    expected = {'header': (23, 198, 201) if kind == 'fixed' else (255, 181, 27), 'footer': (174, 57, 221)}
    measurements = []
    for name in ('header', 'footer'):
        box = physical(dom, native, name)
        points = []
        for fx in (.25, .75):
            for fy in (.30, .50, .70):
                x = math.floor(box[0] + width(box) * fx)
                y = math.floor(box[1] + height(box) * fy)
                need(0 <= x < image['width'] and 0 <= y < image['height'], 'actual control sample is outside PNG')
                at = (y * image['width'] + x) * 4
                rgba = image['data'][at:at + 4]
                need(rgba[3] == 255 and max(abs(rgba[i] - expected[name][i]) for i in range(3)) <= 16,
                     'original PNG does not display the reported clear ' + name + ' interior')
                points.append({'x': x, 'y': y, 'rgb': list(rgba[:3])})
        measurements.append({'element': name, 'physicalBounds': box, 'points': points})
    return measurements


def verify_viewport(proof, read_file, decode_png):
    fields(proof, ('schema', 'fixture', 'physicalPhoneVerified', 'passed', 'cases'), 'viewport proof')
    need(proof['schema'] == SCHEMA and proof['fixture'] is True and proof['physicalPhoneVerified'] is False
         and proof['passed'] is True, 'exact successful fixture scope required')
    need(type(proof['cases']) is list and len(proof['cases']) == 4, 'both orientations and both position modes required')
    captures, seen, roots, observations = [], set(), {}, []
    for case in proof['cases']:
        fields(case, ('id', 'orientation', 'kind', 'swipes', 'passed', 'initial', 'scrolled'), 'viewport case')
        ident = case['id']
        need(type(ident) is str and ident in IDS and ident not in seen, 'missing, duplicate or foreign viewport case')
        orientation, kind = ident.split('-'); seen.add(ident)
        need(case['orientation'] == orientation and case['kind'] == kind and case['passed'] is True, 'case identity or status differs')
        integer(case['swipes'], 'actual swipe count', 1, 10)
        initial_after = None
        for phase in PHASES:
            binding = fields(case[phase], ('raw', 'rawSha256', 'png', 'pngSha256'), 'raw phase binding')
            stem = 'home63-viewport-' + ident + '-' + phase
            need(binding['raw'] == stem + '.json' and binding['png'] == stem + '.png', 'only exact original capture names allowed')
            raw = read_file(binding['raw'])
            need(digest(raw) == binding['rawSha256'], 'original JSON digest differs')
            captures.append({'file': binding['raw'], 'size': len(raw), 'sha256': digest(raw)})
            value = decode_json(raw)
            fields(value, ('schema', 'id', 'phase', 'native', 'domBefore', 'domAfter', 'screenshot', 'screenshotSha256'), 'raw capture')
            need(value['schema'] == RAW_SCHEMA and value['id'] == ident and value['phase'] == phase,
                 'raw capture identity differs')
            native = native_geometry(value['native'], orientation)
            root = native['rootBounds']
            need(orientation not in roots or roots[orientation] == root, 'one physical display per orientation required')
            roots[orientation] = root
            before = dom_geometry(value['domBefore'], native, ident, phase)
            after = dom_geometry(value['domAfter'], native, ident, phase)
            need(before['sequence'] < after['sequence'] and 0 <= after['observedAtMs'] - before['observedAtMs'] <= 3000,
                 'fresh before/after DOM observations must bracket the original screenshot')
            need(before['devicePixelRatio'] == after['devicePixelRatio']
                 and all(abs(before['elements'][name][axis] - after['elements'][name][axis]) * after['devicePixelRatio'] <= 2
                         for name in ('header', 'footer', 'bottomNav', 'viewportLayer') for axis in range(4)),
                 'screen capture must bracket stable measured anchored-control geometry')
            if phase == 'initial':
                initial_after = after
            else:
                need(initial_after['sequence'] < before['sequence']
                     and initial_after['observedAtMs'] <= before['observedAtMs'], 'scrolled observation must follow the same live document')
            png = read_file(binding['png'])
            need(type(png) is bytes and 0 < len(png) <= 16 * 1024**2
                 and binding['pngSha256'] == value['screenshotSha256'] == digest(png)
                 and value['screenshot'] == binding['png'], 'original PNG and native report must bind the same bytes')
            measurements = measure_pixels(decode_png(png), native, after, kind)
            captures.append({'file': binding['png'], 'size': len(png), 'sha256': digest(png)})
            observations.append({'id': ident, 'phase': phase, 'pixels': measurements})
    need(seen == IDS and width(roots['portrait']) == height(roots['landscape'])
         and height(roots['portrait']) == width(roots['landscape']), 'both rotations of the same native display required')
    return {'schema': 'mouse-home63-viewport-review/v2', 'passed': True, 'physicalPhoneVerified': False,
            'caseCount': 4, 'captures': captures, 'observations': observations}
