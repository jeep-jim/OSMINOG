#!/usr/bin/env python3
"""Replay Android63 local-card evidence from original native PNG/XML bytes.

The caller binds the successful single instrumentation method and the immutable
source/artifact. Cache PNGs are original local-cache bytes, not screen captures.
This reader does not create evidence, use the network, or infer phone acceptance.
"""
import hashlib
import json
import re
import xml.etree.ElementTree as ET


SCHEMA = 'mouse-home63-window-previews/v1'
PACKAGE = 'black.mouse.home.debug'
PHASES = ('loaded', 'home', 'restored', 'preloaded', 'selected', 'partition')
COLORS = {'a': ((217, 63, 84, 255), (43, 111, 214, 255)),
          'b': ((37, 139, 85, 255), (239, 196, 64, 255)),
          'c': ((134, 73, 186, 255), (50, 173, 187, 255))}
UUID = re.compile(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}')
PROFILE = re.compile(r'guest-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}')
URL = re.compile(r'http://127[.]0[.]0[.]1:([0-9]{1,5})/preview-([abc])')
GUARDS = {'activityResumed', 'focused', 'sameProfile', 'publicMode', 'nonSecure',
          'accountUnlocked', 'controllerReady', 'sameActivity', 'sameOwnerProfile',
          'sameWindow', 'sameUrl', 'samePresentation', 'sameWorkspace', 'ownedFixtureUrl', 'pageSessionBound', 'allowed'}


def need(value, message):
    if not value:
        raise ValueError('Mouse63 previews: ' + message)


def integer(value, where, low=0, high=2**31 - 1):
    need(type(value) is int and low <= value <= high, where + ': bounded integer required')
    return value


def uid(value, where):
    need(type(value) is str and UUID.fullmatch(value), where + ': fixture window UUID required')
    return value


def box(value, where):
    need(type(value) is list and len(value) == 4, where + ': four bounds required')
    for n in value:
        integer(n, where, 0, 8192)
    need(value[0] < value[2] and value[1] < value[3], where + ': nonempty bounds required')
    return value


def inside(outer, inner, tolerance=1):
    return outer[0]-tolerance <= inner[0] < inner[2] <= outer[2]+tolerance and \
        outer[1]-tolerance <= inner[1] < inner[3] <= outer[3]+tolerance


def rgba_argb(color):
    value = color[3] << 24 | color[0] << 16 | color[1] << 8 | color[2]
    return value if value < 2**31 else value - 2**32


def pixel(image, x, y):
    offset = (y*image['width']+x)*4
    return tuple(image['data'][offset:offset+4])


def samples(image, rectangle, rows, page, absent=False):
    rectangle = box(rectangle, 'sample rectangle')
    need(inside([0, 0, image['width'], image['height']], rectangle, 0), 'sample rectangle outside original PNG')
    need(type(rows) is list and len(rows) == 6 and page in COLORS, 'six independent page-color probes required')
    matched = []
    for i, (y, x) in enumerate((y, x) for y in (55, 70, 85) for x in (23, 77)):
        px = rectangle[0] + (rectangle[2]-rectangle[0])*x//100
        py = rectangle[1] + (rectangle[3]-rectangle[1])*y//100
        row = rows[i]
        need(type(row) is dict and set(row) == {'x', 'y', 'argb'}, 'complete original pixel probe required')
        need(integer(row['x'], 'probe x') == px and integer(row['y'], 'probe y') == py, 'probe position differs from actual image bounds')
        color = pixel(image, px, py)
        need(integer(row['argb'], 'probe ARGB', -(2**31)) == rgba_argb(color), 'reported probe differs from original PNG')
        matched.append(all(abs(a-b) <= 18 for a, b in zip(color, COLORS[page][i % 2])))
    need((not all(matched)) if absent else all(matched), 'original PNG does not prove the expected ' + ('empty partition' if absent else 'page colors'))


def hierarchy(raw):
    need(type(raw) is bytes and 1 <= len(raw) <= 1024*1024 and b'<!DOCTYPE' not in raw and b'<!ENTITY' not in raw,
         'bounded original XML without entity declarations required')
    try:
        root = ET.fromstring(raw)
    except ET.ParseError as error:
        raise ValueError('Mouse63 previews: malformed native hierarchy') from error
    nodes = list(root.iter('node'))
    need(any(n.get('package') == PACKAGE for n in nodes), 'native application missing from XML')
    return nodes


def node_box(nodes, name):
    rows = [n for n in nodes if n.get('resource-id') == name and n.get('package') == PACKAGE]
    need(len(rows) == 1, 'missing/ambiguous original XML node ' + name)
    match = re.fullmatch(r'\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\]', rows[0].get('bounds', ''))
    need(match is not None, 'invalid original XML bounds ' + name)
    return box([int(v) for v in match.groups()], name)


def snapshot(rows):
    need(type(rows) is list and len(rows) == 4 and rows == sorted(rows) and len(set(rows)) == 4, 'four preserved fixture windows required')
    result = {}
    for row in rows:
        need(type(row) is str and len(row) <= 4096, 'bounded window snapshot row')
        parts = row.split('\0')
        need(len(parts) == 3, 'window snapshot fields')
        window, room, url = parts
        uid(window, 'window'); uid(room, 'room')
        need(window not in result and (url == 'mouse://start' or URL.fullmatch(url)), 'owned fixture page/unique window required')
        result[window] = (room, url)
    need(len({r for r, _ in result.values()}) == 1, 'queue must stay in the same room')
    need(sum(url == 'mouse://start' for _, url in result.values()) == 1, 'one preserved empty selected window required')
    return result


def same_session(row, where):
    need(type(row) is dict, where + ': observations required')
    before = integer(row.get('sessionBefore'), where + ' before session', 1)
    need(integer(row.get('sessionAfter'), where + ' after session', 1) == before, where + ': real session replaced')


def verify_previews(proof, read_file, decode_png):
    need(type(proof) is dict and proof.get('schema') == SCHEMA, 'wrong schema')
    need(proof.get('passed') is True and proof.get('fixture') is True and proof.get('actualNativeUi') is True and
         proof.get('physicalPhoneVerified') is False, 'native fixture success and physical limit required')
    need(proof.get('package') == PACKAGE and integer(proof.get('versionCode'), 'version') == 663 and
         integer(proof.get('nativeTestMethods'), 'method count') == 1 and integer(proof.get('sdk'), 'SDK', 35, 99),
         'wrong native package/version/method count')
    captures, seen = [], set()

    def original(record, name, image=False):
        need(type(record) is dict and record.get('file') == name and name not in seen, 'unexpected or duplicate original file')
        size = integer(record.get('size'), name + ' size', 1, 16*1024*1024 if image else 1024*1024)
        digest = record.get('sha256')
        need(type(digest) is str and re.fullmatch('[a-f0-9]{64}', digest), 'original SHA256 required')
        raw = read_file(name)
        need(type(raw) is bytes and len(raw) == size and hashlib.sha256(raw).hexdigest() == digest, name + ': original bytes differ')
        seen.add(name)
        capture = {'file': name, 'size': size, 'sha256': digest}
        captures.append(capture)
        if not image:
            return raw
        decoded = decode_png(raw)
        need(type(decoded) is dict, 'decoded PNG required')
        w, h = integer(decoded.get('width'), 'PNG width', 1, 8192), integer(decoded.get('height'), 'PNG height', 1, 8192)
        need(w*h <= 16*1024*1024 and type(decoded.get('data')) is bytes and len(decoded['data']) == w*h*4, 'complete bounded RGBA pixels required')
        need(integer(record.get('width'), 'reported PNG width') == w and integer(record.get('height'), 'reported PNG height') == h,
             'reported PNG dimensions differ')
        capture.update(width=w, height=h)
        return decoded, raw

    guards = proof.get('guards')
    need(type(guards) is dict and PROFILE.fullmatch(guards.get('firstProfile', '')) and PROFILE.fullmatch(guards.get('secondProfile', '')) and
         guards['firstProfile'] != guards['secondProfile'], 'two isolated actual fixture profiles required')
    first, second = guards['firstProfile'], guards['secondProfile']
    a = uid(guards.get('sameWindowId'), 'partition window')
    private = uid(guards.get('privateWindowId'), 'private fixture')
    need(private != a and 'privateDiskKey' in guards and guards['privateDiskKey'] is None and
         guards.get('privatePreviewPresent') is False and integer(guards.get('privateFileCountDelta'), 'private disk delta') == 0 and
         guards.get('securePreviewVisible') is False and guards.get('secureCacheUnchanged') is True and
         guards.get('secondProfileCachePresent') is False, 'private/secure/profile guards failed')

    retained = proof.get('retainedForm'); same_session(retained, 'first Home return')
    need(retained.get('valueBefore') == retained.get('valueAfter') == 'unsent-preview-a' and
         integer(retained.get('pageGetsBefore'), 'retained before GET') == integer(retained.get('pageGetsAfter'), 'retained after GET') == 1,
         'first Home return lost the unsent form or reloaded it')
    restore = proof.get('restore')
    need(type(restore) is dict and restore.get('newActivity') is True and restore.get('newController') is True and
         restore.get('pageSessionCreated') is False and restore.get('windowId') == a, 'actual new owner must restore before page/session creation')
    blank = uid(restore.get('selectedWindowId'), 'restored selection')
    need(blank != a and integer(restore.get('pageGetsBefore'), 'restore before GET') == integer(restore.get('pageGetsAfter'), 'restore after GET') == 1,
         'restoration fetched the page instead of restoring its saved pixels')
    integer(restore.get('elapsedMs'), 'restore elapsed', 1, 60000)
    cached = []
    for name in ('original', 'restored'):
        record = restore.get(name)
        image, raw = original(record, 'home63-preview-cache-' + name + '.png', image=True)
        need(1 <= image['width'] <= 360 and 1 <= image['height'] <= 720, 'bounded local cached image required')
        samples(image, [0, 0, image['width'], image['height']], record.get('probes'), 'a')
        cached.append(raw)
    need(cached[0] == cached[1], 'restored cache differs from exact original bytes')

    queue = proof.get('queue'); same_session(queue, 'queue user owner')
    windows = snapshot(queue.get('windowsBefore'))
    need(queue.get('windowsAfter') == queue['windowsBefore'] and queue.get('selectedBefore') == queue.get('selectedAfter') == a and
         queue.get('retainedFormAfter') == 'unsent-during-queue', 'queue changed selection, window data or live user form')
    need(blank in windows and windows[blank][1] == 'mouse://start' and a in windows and windows[a][1] == guards.get('sameUrl'),
         'restored/partition window not bound to the real workspace')
    by_page = {}
    ports = set()
    for wid, (_, url) in windows.items():
        if url == 'mouse://start':
            continue
        match = URL.fullmatch(url)
        ports.add(integer(int(match.group(1)), 'fixture port', 1, 65535))
        need(match.group(2) not in by_page, 'duplicate fixture page')
        by_page[match.group(2)] = wid
    need(set(by_page) == set(COLORS) and len(ports) == 1 and by_page['a'] == a and
         queue.get('preloadedIds') == [by_page['b'], by_page['c']] and queue.get('pageGets') == {'b': 1, 'c': 1},
         'exact two never-selected pages must load once in the same fixture')
    b, c = by_page['b'], by_page['c']
    requests = queue.get('requests')
    need(type(requests) is list and [(r.get('page'), r.get('sequence')) for r in requests if type(r) is dict] ==
         [('a', 1), ('a', 2), ('b', 1), ('c', 1)], 'real fixture HTTP request trace differs')
    previous_end = 0
    for row in requests:
        start = integer(row.get('startedElapsedMs'), 'request start', 1, 2**53-1)
        end = integer(row.get('finishedElapsedMs'), 'request finish', start, 2**53-1)
        need(start >= previous_end and end-start <= 10000, 'page requests overlapped or were unbounded')
        if row['page'] in ('b', 'c'):
            need(end-start >= 350, 'queue fixture omitted its real overlapping-request opportunity')
        previous_end = end
    need(integer(queue.get('maximumConcurrentPageRequests'), 'maximum request concurrency', 1, 1) == 1, 'queue was not serial')

    selection = proof.get('selection'); same_session(selection, 'selected warm page')
    need(selection.get('windowId') == b and selection.get('formValue') == 'retained-b-1' and
         integer(selection.get('pageGetsBefore'), 'selection before GET') == integer(selection.get('pageGetsAfter'), 'selection after GET') == 1,
         'card selection replaced/reloaded its owned page')
    history = proof.get('history')
    need(type(history) is dict and history.get('profile') == first, 'actual persisted fixture history required')

    def persisted_history(record, selected, where):
        need(type(record) is dict and set(record) == {'utf8', 'size', 'sha256'} and type(record.get('utf8')) is str,
             where + ': original persisted UTF-8 bytes required')
        raw = record['utf8'].encode('utf-8')
        need(integer(record.get('size'), where + ' size', 1, 1024*1024) == len(raw) and
             record.get('sha256') == hashlib.sha256(raw).hexdigest(), where + ': persisted byte binding differs')
        def unique_pairs(pairs):
            result = {}
            for key, value in pairs:
                need(key not in result, where + ': duplicate persisted JSON key')
                result[key] = value
            return result
        try:
            state = json.loads(record['utf8'], object_pairs_hook=unique_pairs)
        except json.JSONDecodeError as error:
            raise ValueError('Mouse63 previews: malformed persisted Home state') from error
        need(type(state) is dict and type(state.get('version')) is int and state['version'] == 1 and
             state.get('activeWindow') == selected, where + ': persisted owner/selection differs')
        stored_windows = state.get('windows')
        need(type(stored_windows) is list and len(stored_windows) == 4 and all(type(w) is dict and
             set(w) == {'id', 'roomId', 'url', 'title', 'desktopMode'} and type(w['title']) is str and
             len(w['title']) <= 500 and type(w['desktopMode']) is bool for w in stored_windows),
             where + ': four original normal window records required')
        need(all(type(w[k]) is str for w in stored_windows for k in ('id', 'roomId', 'url')) and
             sorted(w['id']+'\0'+w['roomId']+'\0'+w['url'] for w in stored_windows) == queue['windowsBefore'],
             where + ': persisted window data differs from the actual queue')
        room = next(iter(windows.values()))[0]
        rooms = state.get('rooms')
        need(state.get('activeRoom') == room and type(rooms) is list and len(rooms) == 1 and
             type(rooms[0]) is dict and rooms[0].get('id') == room, where + ': persisted room differs')
        sites = state.get('history')
        need(type(sites) is list and len(sites) <= 1000, where + ': actual persisted history array required')
        ids, urls = set(), set()
        for site in sites:
            need(type(site) is dict and set(site) == {'id', 'url', 'title', 'at'}, where + ': actual SavedSite fields required')
            uid(site.get('id'), where + ' history id')
            need(site['id'] not in ids and site.get('url') in {windows[wid][1] for wid in by_page.values()} and
                 site['url'] not in urls and type(site.get('title')) is str and len(site['title']) <= 500,
                 where + ': duplicated or foreign history visit')
            integer(site.get('at'), where + ' history timestamp', 1, 2**53-1)
            ids.add(site['id']); urls.add(site['url'])
        return sites

    before_history = persisted_history(history.get('beforeTap'), a, 'before tap')
    after_history = persisted_history(history.get('afterTap'), b, 'after tap')
    need([site['url'] for site in before_history] == [windows[a][1]],
         'background prewarm must not persist page B/C visits')
    need([site['url'] for site in after_history] == [windows[b][1], windows[a][1]] and
         after_history[1:] == before_history, 'explicit tap must persist only page B and preserve prior history')
    frames = proof.get('frames')
    need(type(frames) is list and [r.get('phase') for r in frames if type(r) is dict] == list(PHASES), 'six ordered original native frames required')
    expected_cards = {'loaded': [], 'home': [(a, 'a')], 'restored': [(a, 'a')],
                      'preloaded': [(a, 'a'), (b, 'b'), (c, 'c')], 'selected': [], 'partition': [(a, 'a')]}
    for row in frames:
        phase = row['phase']
        image, _ = original(row.get('screenshot'), f'home63-preview-{phase}.png', image=True)
        need(image['width'] >= 200 and image['height'] >= 320, 'whole native frame required')
        nodes = hierarchy(original(row.get('hierarchy'), f'home63-preview-{phase}.xml'))
        capture_guard = row.get('captureGuard')
        need(type(capture_guard) is dict and set(capture_guard) == GUARDS and all(v is True for v in capture_guard.values()),
             'every original capture needs its real owner/foreground/privacy/secure guard')
        need(row.get('profile') == (second if phase == 'partition' else first), 'capture crossed profile ownership')
        uid(row.get('activeWindowId'), 'captured selection')
        need(row.get('overview') is (phase not in ('loaded', 'selected')), 'captured presentation differs')
        frame_windows = row.get('windowSnapshot')
        expected_count = 1 if phase in ('loaded', 'home') else 2 if phase in ('restored', 'partition') else 4
        need(type(frame_windows) is list and len(frame_windows) == expected_count and all(type(v) is str for v in frame_windows) and
             frame_windows == sorted(frame_windows) and len(set(frame_windows)) == expected_count, 'complete frozen capture workspace required')
        frame_map = {}
        for record in frame_windows:
            fields = record.split('\0')
            need(len(fields) == 3 and len(record) <= 4096, 'frozen window fields required')
            wid, rid, url = fields
            uid(wid, 'frozen window'); uid(rid, 'frozen room')
            need(wid not in frame_map and (url == 'mouse://start' or (URL.fullmatch(url) and int(URL.fullmatch(url).group(1)) in ports)),
                 'frozen window has foreign page/duplicate identity')
            frame_map[wid] = (rid, url)
        need(row['activeWindowId'] in frame_map and frame_map[row['activeWindowId']][1] == row.get('url'),
             'captured exact selected URL differs from frozen workspace')
        need(a in frame_map and frame_map[a][1] == guards['sameUrl'], 'capture lost the retained page identity')
        if phase in ('preloaded', 'selected'):
            need(frame_windows == queue['windowsBefore'], 'final frame workspace differs from actual queued windows')
        elif phase in ('loaded', 'home'):
            need(set(frame_map) == {a}, 'initial owner frame includes an unrelated page')
        elif phase == 'restored':
            need(set(frame_map) == {a, blank} and frame_map[blank][1] == 'mouse://start', 'restored frame selected a page prematurely')
        else:
            need(set(frame_map) == {a, row['activeWindowId']} and row['url'] == 'mouse://start', 'partition frame selected the copied page')
        if phase != 'partition':
            expected_selected = blank if phase == 'restored' else b if phase == 'selected' else a
            need(row['activeWindowId'] == expected_selected, 'wrong selected real window in frame')
        cards = row.get('cards')
        need(type(cards) is list and [(v.get('windowId'), v.get('page')) for v in cards if type(v) is dict] == expected_cards[phase],
             'missing/reordered actual card measurements')
        for card in cards:
            actual = node_box(nodes, 'home_grid_window_' + card['windowId'])
            reported = box(card.get('bounds'), 'card bounds')
            need(all(abs(x-y) <= 2 for x, y in zip(actual, reported)), 'reported card differs from native XML')
            picture = box(card.get('imageBounds'), 'card image')
            need(inside(actual, picture) and picture[2]-picture[0] >= (actual[2]-actual[0])*.75 and
                 picture[3]-picture[1] >= (actual[3]-actual[1])*.4, 'page probes are not inside the real card image')
            absent = phase == 'partition'
            need(card.get('previewPresent') is (not absent), 'wrong real cache-presence observation')
            samples(image, picture, card.get('probes'), card['page'], absent=absent)
        page = row.get('page')
        if phase in ('loaded', 'selected'):
            expected_page, expected_id = ('a', a) if phase == 'loaded' else ('b', b)
            need(type(page) is dict and page.get('page') == expected_page and page.get('windowId') == expected_id,
                 'foreground page identity differs')
            samples(image, page.get('bounds'), page.get('probes'), expected_page)
            value = 'unsent-preview-a' if phase == 'loaded' else 'retained-b-1'
            need(any(n.get('package') == PACKAGE and n.get('text') == value for n in nodes), 'original Gecko form value missing from native XML')
        else:
            need(page is None, 'overview cannot claim a foreground browser capture')
    need(len(captures) == 14, 'every raw original must be bound')
    return {'passed': True, 'physicalPhoneVerified': False, 'nativeTestMethods': 1,
            'capturedFrames': 6, 'localCacheRestoredWithoutPageLoad': True, 'preloadedCards': 2,
            'maximumConcurrentPageRequests': 1, 'sameSessionSelected': True,
            'privateSecureAndProfileGuards': True, 'explicitVisitOnly': True, 'captures': captures}
