#!/usr/bin/env python3
"""Read owned HTTP requests, native gestures and original refresh captures.

This reader never drives an app. Its caller binds the source/run/APK and exact
instrumentation method; observed GET ordinals, ownership and raw files establish
the behavior, rather than a test's success flag alone.
"""
import hashlib
import json
import math
import re
import xml.etree.ElementTree as ET

IDS = ('top', 'short', 'midpage', 'inner-scroll', 'overscroll-none', 'prevent-default', 'horizontal')
POSITIVE = {'top', 'short'}
PREFIX = 'home63-pull-refresh-'
FILES = {PREFIX + name + '.json' for name in IDS} | {PREFIX + 'server.json'} | {
    PREFIX + name + '-indicator.' + extension for name in POSITIVE for extension in ('png', 'xml')}
OWNER_KEYS = {'profile', 'window', 'windowCount', 'session', 'visibleSession', 'documentEpoch', 'url',
              'loading', 'refreshing', 'private', 'overview', 'fullscreen', 'ready', 'focused',
              'rootBounds', 'viewBounds', 'clearBounds', 'density'}
DOM_KEYS = {'id', 'loadId', 'sequence', 'observedAtMs', 'scrollY', 'scrollHeight', 'innerHeight',
            'devicePixelRatio', 'innerScroll', 'innerBounds', 'overscrollY', 'readyState',
            'visibility', 'touchCount', 'preventedCount', 'touches'}


def need(condition, message):
    if not condition:
        raise ValueError('Mouse63 pull refresh: ' + message)


def fields(value, expected, name):
    need(type(value) is dict and set(value) == set(expected), name + ': exact fields required')
    return value


def number(value, name, low=0, high=10**15):
    need(type(value) in (int, float) and math.isfinite(value) and low <= value <= high, name + ': finite number required')
    return value


def integer(value, name, low=0, high=10**15):
    need(type(value) is int and low <= value <= high, name + ': integer required')
    return value


def box(value, name):
    need(type(value) is list and len(value) == 4, name + ': rectangle required')
    for n in value:
        number(n, name, -100000, 100000)
    need(value[0] < value[2] and value[1] < value[3], name + ': nonempty rectangle required')
    return value


def inside(outer, inner, tolerance=0):
    return all((outer[i] - tolerance <= inner[i] if i < 2 else inner[i] <= outer[i] + tolerance) for i in range(4))


def decode_json(raw):
    need(type(raw) is bytes and 0 < len(raw) <= 512 * 1024, 'bounded original JSON required')
    def pairs(items):
        result = {}
        for key, value in items:
            need(key not in result, 'duplicate raw JSON field')
            result[key] = value
        return result
    def constant(_):
        raise ValueError('Nonfinite pull-refresh JSON constant')
    return json.loads(raw.decode('utf-8'), object_pairs_hook=pairs, parse_constant=constant)


def observation(value, case_id, url, profile, gets, reference=None, loading=False):
    fields(value, ('atMs', 'gets', 'owner', 'dom'), 'observation')
    number(value['atMs'], 'native observation clock', 1)
    need(type(value['gets']) is int and value['gets'] == gets, 'actual server GET count differs')
    owner = fields(value['owner'], OWNER_KEYS, 'owner')
    need(owner['profile'] == profile and owner['url'] == url, 'fixture profile or URL ownership differs')
    need(type(owner['window']) is str and 0 < len(owner['window']) <= 200, 'owned real window required')
    integer(owner['windowCount'], 'window count', 1, 100)
    integer(owner['session'], 'session identity', 1, 2**31 - 1)
    need(type(owner['visibleSession']) is int and owner['visibleSession'] == owner['session'], 'visible Gecko session must be the active session')
    integer(owner['documentEpoch'], 'document epoch', 1)
    for key in ('private', 'overview', 'fullscreen'):
        need(owner[key] is False, 'capture must remain in the owned normal foreground page')
    need(owner['ready'] is True and owner['focused'] is True, 'ready focused activity required')
    need(owner['loading'] is loading and owner['refreshing'] is loading, 'actual owned loading marker differs')
    root, view, clear = (box(owner[key], key) for key in ('rootBounds', 'viewBounds', 'clearBounds'))
    need(root[:2] == [0, 0] and inside(root, view) and inside(view, clear), 'native clear page must remain inside the host')
    number(owner['density'], 'density', .1, 8)
    if reference is not None:
        for key in ('profile', 'window', 'windowCount', 'session', 'visibleSession', 'url'):
            need(owner[key] == reference[key], 'reload changed current ' + key)
    dom = fields(value['dom'], DOM_KEYS, 'DOM')
    need(dom['id'] == case_id and type(dom['loadId']) is int and dom['loadId'] == gets, 'DOM must be from the counted HTTP response')
    integer(dom['sequence'], 'DOM sequence', 1, 10**8)
    number(dom['observedAtMs'], 'DOM clock')
    for key in ('scrollY', 'innerScroll'):
        number(dom[key], key, -1, 10**7)
    for key in ('scrollHeight', 'innerHeight'):
        number(dom[key], key, 1, 10**7)
    number(dom['devicePixelRatio'], 'device pixel ratio', .1, 16)
    need(dom['overscrollY'] == ('none' if case_id == 'overscroll-none' else 'auto'), 'author overscroll policy differs')
    need(dom['readyState'] == 'complete' and dom['visibility'] == 'visible', 'complete visible owned document required')
    if case_id == 'inner-scroll':
        box(dom['innerBounds'], 'inner scroll box')
    else:
        need(dom['innerBounds'] is None and dom['innerScroll'] == 0, 'unexpected inner scroll surface')
    integer(dom['touchCount'], 'touch count', 0, 10000)
    integer(dom['preventedCount'], 'prevented count', 0, dom['touchCount'])
    touches = dom['touches']
    need(type(touches) is list and len(touches) <= min(24, dom['touchCount']), 'bounded actual touch observations required')
    for event in touches:
        fields(event, ('type', 'trusted', 'prevented', 'x', 'y', 'timeStamp'), 'DOM touch')
        need(event['type'] in ('touchstart', 'touchmove', 'touchend', 'touchcancel') and event['trusted'] is True,
             'fixture must observe trusted native input only')
        need(type(event['prevented']) is bool, 'default-prevention observation required')
        for key in ('x', 'y', 'timeStamp'):
            number(event[key], key, -10000 if key != 'timeStamp' else 0)
    return owner, dom


def gesture(value, owner, direction, setup=False):
    fields(value, ('api', 'direction', 'bounds', 'points', 'stepsPerSegment', 'startedAtMs', 'finishedAtMs', 'injected'), 'gesture')
    need(value['api'] == 'UiDevice.swipe(Point[], int)' and value['direction'] == direction and value['injected'] is True,
         'actual native swipe required')
    bounds = box(value['bounds'], 'swipe bounds')
    need(inside(owner['clearBounds'], bounds), 'gesture crosses native controls or system edges')
    points = value['points']
    need(type(points) is list and len(points) == (3 if setup else 2), 'one native gesture with exact point count required')
    for point in points:
        need(type(point) is list and len(point) == 2 and all(type(n) is int for n in point), 'integer native input coordinates required')
        need(bounds[0] < point[0] < bounds[2] and bounds[1] < point[1] < bounds[3], 'native input leaves its clear bounds')
    if setup:
        need(points[-1] == points[-2], 'scroll preparation must include the native stationary segment')
    need(value['stepsPerSegment'] == (101 if setup else 51), 'exact bounded native gesture shape required')
    started = number(value['startedAtMs'], 'gesture start', 1)
    finished = number(value['finishedAtMs'], 'gesture finish', started + 100, started + 20000)
    dx, dy = points[1][0] - points[0][0], points[1][1] - points[0][1]
    if direction == 'horizontal':
        need(dx >= 96 * owner['density'] and dy == 0, 'horizontal exclusion needs a genuine horizontal drag')
    else:
        need(dx == 0 and (dy if direction == 'down' else -dy) >= 96 * owner['density'], 'vertical gesture must exceed a meaningful pull distance')
    return started, finished, abs(dy)


def verify_pull_refresh(proof, read_file, decode_png):
    fields(proof, ('schema', 'fixture', 'physicalPhoneVerified', 'baseUrl', 'profile', 'cases', 'server', 'originalProfileRestored', 'passed'), 'proof')
    need(proof['schema'] == 'mouse-home63-pull-refresh-v1' and proof['fixture'] is True
         and proof['physicalPhoneVerified'] is False and proof['passed'] is True and proof['originalProfileRestored'] is True,
         'complete installed fixture proof required')
    base = proof['baseUrl']
    match = re.fullmatch(r'http://127[.]0[.]0[.]1:([1-9][0-9]{0,4})', base) if type(base) is str else None
    need(match is not None and int(match[1]) <= 65535, 'owned loopback HTTP origin required')
    profile = proof['profile']
    need(type(profile) is str and 0 < len(profile) <= 200, 'isolated fixture profile required')
    captures, seen = [], set()
    def original(record, expected, png=False):
        fields(record, ('file', 'size', 'sha256', 'width', 'height') if png else ('file', 'size', 'sha256'), 'original binding')
        need(record['file'] == expected and expected in FILES and expected not in seen, 'missing, duplicate or foreign original capture')
        limit = 16 * 1024**2 if png else 512 * 1024
        integer(record['size'], 'capture byte count', 1, limit)
        need(type(record['sha256']) is str and re.fullmatch(r'[a-f0-9]{64}', record['sha256']), 'capture digest required')
        raw = read_file(expected)
        need(type(raw) is bytes and len(raw) == record['size'] and hashlib.sha256(raw).hexdigest() == record['sha256'], 'original capture bytes differ')
        seen.add(expected); captures.append({key: record[key] for key in ('file', 'size', 'sha256')})
        return raw
    server = decode_json(original(proof['server'], PREFIX + 'server.json'))
    fields(server, ('schema', 'baseUrl', 'requests'), 'HTTP journal')
    need(server['schema'] == 'mouse-home63-pull-refresh-server-v1' and server['baseUrl'] == base, 'original HTTP journal identity differs')
    requests = server['requests']
    expected_order = [name for name in IDS for _ in range(2 if name in POSITIVE else 1)]
    need(type(requests) is list and [r.get('id') for r in requests if type(r) is dict] == expected_order, 'exact ordered document GET journal required')
    by_case = {name: [] for name in IDS}
    for request in requests:
        fields(request, ('id', 'method', 'path', 'ordinal', 'receivedAtMs', 'respondedAtMs', 'cacheControl', 'status', 'held'), 'HTTP request')
        name = request['id']; rows = by_case[name]
        need(request['method'] == 'GET' and request['path'] == '/page/' + name and request['ordinal'] == len(rows) + 1,
             'server must count original same-document GETs')
        need(request['cacheControl'] == 'no-store' and request['status'] == 200, 'successful uncached HTTP responses required')
        start = number(request['receivedAtMs'], 'HTTP start', 1)
        number(request['respondedAtMs'], 'HTTP response', start)
        need(request['held'] is (name in POSITIVE and request['ordinal'] == 2), 'only the expected refresh response may be delayed')
        rows.append(request)
    cases = proof['cases']
    need(type(cases) is list and [row.get('id') for row in cases if type(row) is dict] == list(IDS), 'all seven native cases required exactly once')
    for row in cases:
        fields(row, ('id', 'raw'), 'case binding')
        name = row['id']; positive = name in POSITIVE; gets = 2 if positive else 1
        raw = decode_json(original(row['raw'], PREFIX + name + '.json'))
        fields(raw, ('schema', 'id', 'url', 'expectedReloads', 'before', 'after', 'gesture', 'setupGestures', 'observations', 'indicator', 'passed'), 'case')
        url = base + '/page/' + name
        need(raw['schema'] == 'mouse-home63-pull-refresh-case-v1' and raw['id'] == name and raw['url'] == url
             and type(raw['expectedReloads']) is int and raw['expectedReloads'] == int(positive) and raw['passed'] is True,
             'case behavior contract differs')
        before, after = raw['before'], raw['after']
        first, dom_before = observation(before, name, url, profile, 1)
        last, dom_after = observation(after, name, url, profile, gets, first)
        need(last['documentEpoch'] > first['documentEpoch'] if positive else last['documentEpoch'] == first['documentEpoch'],
             'refresh must replace only the current document; negative gestures must preserve it')
        started, finished, delta = gesture(raw['gesture'], first, 'horizontal' if name == 'horizontal' else 'down')
        need(by_case[name][0]['respondedAtMs'] <= before['atMs'] <= started < finished < after['atMs'], 'native/HTTP observation chronology differs')
        setup = raw['setupGestures']
        need(type(setup) is list and len(setup) == (2 if name in ('midpage', 'inner-scroll') else 0), 'exact native preparation gestures required')
        for setup_gesture in setup:
            _, ended, _ = gesture(setup_gesture, first, 'up', True)
            need(ended < before['atMs'], 'setup must precede measured input')
        css_delta = delta / dom_before['devicePixelRatio']
        if name == 'midpage':
            need(dom_before['scrollY'] > css_delta + 64 and 0 < dom_after['scrollY'] < dom_before['scrollY'] - 8,
                 'midpage drag must scroll within a genuinely non-top document')
        elif name == 'inner-scroll':
            need(abs(dom_before['scrollY']) <= 1 and abs(dom_after['scrollY']) <= 1
                 and dom_before['innerScroll'] > css_delta + 16 and dom_after['innerScroll'] < dom_before['innerScroll'] - 8,
                 'inner scroller must consume a real downward drag while root stays at top')
            scale, frame = dom_before['devicePixelRatio'], first['viewBounds']
            inner = [frame[i % 2] + n * scale for i, n in enumerate(dom_before['innerBounds'])]
            need(inside(inner, raw['gesture']['bounds'], 2), 'inner-scroll gesture was injected outside its actual DOM scroller')
        else:
            need(abs(dom_before['scrollY']) <= 1 and abs(dom_after['scrollY']) <= 1, 'top-origin cases must remain at document top')
        if name == 'short':
            need(dom_before['scrollHeight'] <= dom_before['innerHeight'] + 2, 'short-page case must have no document scroll range')
        if name == 'prevent-default':
            need(dom_after['preventedCount'] > dom_before['preventedCount'] and any(e['prevented'] for e in dom_after['touches']),
                 'the owned page must actually cancel trusted native touch input')
        if not positive:
            need(dom_after['touchCount'] > dom_before['touchCount'] and len(dom_after['touches']) > 0,
                 'negative gesture must leave actual trusted page input observations')
        observations = raw['observations']
        need(type(observations) is list and 2 <= len(observations) <= 40, 'bounded post-gesture quiet-window observations required')
        previous = finished
        for sample in observations:
            actual, _ = observation(sample, name, url, profile, gets, first)
            need(previous < sample['atMs'] <= after['atMs'] and actual['documentEpoch'] == last['documentEpoch'], 'post-gesture ownership must remain stable')
            previous = sample['atMs']
        need(observations[-1]['atMs'] - observations[0]['atMs'] >= 1200, 'observe at least1.2seconds without a delayed second reload')
        indicator = raw['indicator']
        if positive:
            fields(indicator, ('atMs', 'owner', 'gets', 'tag', 'bounds', 'screenshot', 'hierarchy'), 'loading indicator')
            need(indicator['gets'] == 2 and indicator['tag'] == 'home_page_refresh', 'actual owned refresh indicator required')
            # The held response cannot provide the next DOM yet. Bind its owner
            # independently while the two native loading flags are true.
            active = indicator['owner']
            fields(active, OWNER_KEYS, 'indicator owner')
            for key in ('profile', 'window', 'windowCount', 'session', 'visibleSession', 'url'):
                need(active[key] == first[key], 'indicator belongs to another page owner')
            need(active['loading'] is True and active['refreshing'] is True and active['ready'] is True and active['focused'] is True
                 and all(active[k] is False for k in ('private', 'overview', 'fullscreen')), 'indicator must represent an actual foreground reload')
            request = by_case[name][1]
            need(started <= request['receivedAtMs'] <= finished + 5000 and request['receivedAtMs'] <= indicator['atMs'] <= request['respondedAtMs'] < after['atMs'],
                 'indicator must be observed during the actual delayed HTTP refresh')
            bounds = box(indicator['bounds'], 'indicator bounds')
            need(inside(active['rootBounds'], bounds), 'indicator must be on screen')
            png = original(indicator['screenshot'], PREFIX + name + '-indicator.png', True)
            image = decode_png(png); root = active['rootBounds']
            need(image['width'] == indicator['screenshot']['width'] == root[2]
                 and image['height'] == indicator['screenshot']['height'] == root[3], 'original indicator screenshot must cover the observed root')
            xml = original(indicator['hierarchy'], PREFIX + name + '-indicator.xml')
            need(b'<!DOCTYPE' not in xml and b'<!ENTITY' not in xml, 'native XML must not contain entities')
            nodes = list(ET.fromstring(xml).iter('node'))
            tagged = [node for node in nodes if node.get('resource-id', '').split('/')[-1] == 'home_page_refresh'
                      and node.get('package') == 'black.mouse.home.debug']
            need(len(tagged) == 1, 'original native hierarchy must contain one refresh indicator')
            parsed = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', tagged[0].get('bounds', ''))
            need(parsed is not None and all(abs(int(a) - b) <= 2 for a, b in zip(parsed.groups(), bounds)), 'reported indicator bounds differ from native XML')
        else:
            need(indicator is None, 'non-refresh gesture cannot claim a loading indicator')
    need(seen == FILES and len(captures) == 12, 'every exact original pull-refresh capture must be independently read')
    return {'passed': True, 'physicalPhoneVerified': False, 'nativeTestMethods': 1, 'cases': 7,
            'sameSessionWindowReloads': 2, 'excludedGestures': 5, 'captures': captures}
