"""Synthetic negative reader cases, never presented as actual native evidence."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import struct
import unittest
import uuid
import zlib


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


reader = load('preview63_reader', 'home63-preview-evidence.py')
native = load('preview63_png', 'mouse663-android-native.py')
WIDTH, HEIGHT = 200, 400
BACKGROUND = (231, 231, 231, 255)


def png(data, width=WIDTH, height=HEIGHT):
    def chunk(kind, content):
        return struct.pack('>I', len(content)) + kind + content + struct.pack('>I', zlib.crc32(kind+content))
    scan = b''.join(b'\0' + bytes(data[y*width*4:(y+1)*width*4]) for y in range(height))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)) + \
        chunk(b'IDAT', zlib.compress(scan)) + chunk(b'IEND', b'')


def paint(data, rectangle, page, width=WIDTH):
    left, top, right, bottom = rectangle
    colors = reader.COLORS[page] if page else (BACKGROUND, BACKGROUND)
    middle = (left+right)//2
    for y in range(top, bottom):
        data[(y*width+left)*4:(y*width+right)*4] = bytes(colors[0])*(middle-left) + bytes(colors[1])*(right-middle)


def probes(data, rectangle, width=WIDTH):
    left, top, right, bottom = rectangle
    rows = []
    for y in (55, 70, 85):
        for x in (23, 77):
            px, py = left+(right-left)*x//100, top+(bottom-top)*y//100
            at = (py*width+px)*4
            rows.append(dict(x=px, y=py, argb=reader.rgba_argb(tuple(data[at:at+4]))))
    return rows


def fixture():
    files = {}
    def bind(name, raw, width=None, height=None):
        files[name] = raw
        row = dict(file=name, size=len(raw), sha256=hashlib.sha256(raw).hexdigest())
        if width is not None:
            row.update(width=width, height=height)
        return row

    a, blank, b, c, room, other_room, other_blank, private = [str(uuid.UUID(int=i)) for i in range(1, 9)]
    first, second = 'guest-'+str(uuid.UUID(int=100)), 'guest-'+str(uuid.UUID(int=200))
    url = lambda page: 'http://127.0.0.1:31999/preview-'+page
    rows = lambda entries, rid=room: sorted(w+'\0'+rid+'\0'+u for w, u in entries)
    all_windows = rows([(a, url('a')), (blank, 'mouse://start'), (b, url('b')), (c, url('c'))])
    cache_data = bytearray(bytes(BACKGROUND)*60*120)
    paint(cache_data, [0, 0, 60, 120], 'a', width=60)
    cache_raw = png(cache_data, 60, 120)
    cache = {}
    for name in ('original', 'restored'):
        cache[name] = bind('home63-preview-cache-'+name+'.png', cache_raw, 60, 120)
        cache[name]['probes'] = probes(cache_data, [0, 0, 60, 120], width=60)
    proof = dict(schema=reader.SCHEMA, passed=True, fixture=True, actualNativeUi=True,
        physicalPhoneVerified=False, nativeTestMethods=1, package=reader.PACKAGE, versionCode=663, sdk=35,
        guards=dict(firstProfile=first, secondProfile=second, sameWindowId=a, sameUrl=url('a'),
            privateWindowId=private, privateDiskKey=None, privatePreviewPresent=False, privateFileCountDelta=0,
            securePreviewVisible=False, secureCacheUnchanged=True, secondProfileCachePresent=False),
        retainedForm=dict(valueBefore='unsent-preview-a', valueAfter='unsent-preview-a', sessionBefore=101,
            sessionAfter=101, pageGetsBefore=1, pageGetsAfter=1),
        restore=dict(newActivity=True, newController=True, pageSessionCreated=False, windowId=a,
            selectedWindowId=blank, pageGetsBefore=1, pageGetsAfter=1, elapsedMs=1200, **cache),
        queue=dict(windowsBefore=all_windows, windowsAfter=list(all_windows), selectedBefore=a, selectedAfter=a,
            retainedFormAfter='unsent-during-queue', sessionBefore=303, sessionAfter=303, preloadedIds=[b, c],
            pageGets={'b': 1, 'c': 1}, maximumConcurrentPageRequests=1,
            requests=[dict(page=p, sequence=s, startedElapsedMs=start, finishedElapsedMs=start+duration)
                for p, s, start, duration in [('a', 1, 100, 20), ('a', 2, 200, 20), ('b', 1, 300, 400), ('c', 1, 800, 400)]]),
        selection=dict(windowId=b, sessionBefore=404, sessionAfter=404, pageGetsBefore=1,
            pageGetsAfter=1, formValue='retained-b-1'), frames=[])
    previous_visit = dict(id=str(uuid.UUID(int=301)), url=url('a'), title='Preview A', at=1700000000000)
    selected_visit = dict(id=str(uuid.UUID(int=302)), url=url('b'), title='Preview B', at=1700000001000)
    state = dict(version=1, activeRoom=room, activeWindow=a, rooms=[dict(id=room, name='Room 1')],
        windows=[dict(id=wid, roomId=rid, url=uri, title='', desktopMode=False) for wid, rid, uri in
                 (record.split('\0') for record in all_windows)], history=[previous_visit])
    before = persisted(state)
    state['activeWindow'] = b; state['history'] = [selected_visit, previous_visit]
    proof['history'] = dict(profile=first, beforeTap=before, afterTap=persisted(state))
    phases = {'loaded': [], 'home': [(a, 'a')], 'restored': [(a, 'a')],
              'preloaded': [(a, 'a'), (b, 'b'), (c, 'c')], 'selected': [], 'partition': [(a, 'a')]}
    for phase in reader.PHASES:
        data = bytearray(bytes(BACKGROUND)*WIDTH*HEIGHT)
        xml_nodes, cards = [], []
        page_row = None
        active = blank if phase == 'restored' else b if phase == 'selected' else other_blank if phase == 'partition' else a
        workspace = all_windows if phase in ('preloaded', 'selected') else rows([(a, url('a'))])
        if phase == 'restored': workspace = rows([(a, url('a')), (blank, 'mouse://start')])
        if phase == 'partition': workspace = rows([(a, url('a')), (other_blank, 'mouse://start')], other_room)
        current_url = next(record.split('\0')[2] for record in workspace if record.split('\0')[0] == active)
        for index, (wid, page) in enumerate(phases[phase]):
            rectangle = [5+65*index, 50, 65+65*index, 150]
            image = [rectangle[0]+2, 65, rectangle[2]-2, 148]
            paint(data, image, None if phase == 'partition' else page)
            cards.append(dict(windowId=wid, page=page, bounds=rectangle, imageBounds=image,
                previewPresent=phase != 'partition', probes=probes(data, image)))
            xml_nodes.append(f'<node package="{reader.PACKAGE}" resource-id="home_grid_window_{wid}" bounds="[{rectangle[0]},{rectangle[1]}][{rectangle[2]},{rectangle[3]}]"/>')
        if phase in ('loaded', 'selected'):
            page, wid, value = ('a', a, 'unsent-preview-a') if phase == 'loaded' else ('b', b, 'retained-b-1')
            rectangle = [0, 0, WIDTH, HEIGHT]
            paint(data, rectangle, page)
            page_row = dict(windowId=wid, page=page, bounds=rectangle, probes=probes(data, rectangle))
            xml_nodes.append(f'<node package="{reader.PACKAGE}" class="android.widget.EditText" text="{value}" bounds="[10,50][180,75]"/>')
        screenshot = bind('home63-preview-'+phase+'.png', png(data), WIDTH, HEIGHT)
        hierarchy = bind('home63-preview-'+phase+'.xml', ('<hierarchy>'+''.join(xml_nodes)+'</hierarchy>').encode())
        proof['frames'].append(dict(phase=phase, screenshot=screenshot, hierarchy=hierarchy,
            profile=second if phase == 'partition' else first, activeWindowId=active, url=current_url,
            windowSnapshot=workspace, overview=phase not in ('loaded', 'selected'),
            captureGuard=dict.fromkeys(reader.GUARDS, True), cards=cards, page=page_row))
    return proof, files


def persisted(state):
    utf8 = json.dumps(state, ensure_ascii=False, separators=(',', ':'))
    raw = utf8.encode('utf-8')
    return dict(utf8=utf8, size=len(raw), sha256=hashlib.sha256(raw).hexdigest())


def replace(record, files, raw):
    files[record['file']] = raw
    record['size'] = len(raw); record['sha256'] = hashlib.sha256(raw).hexdigest()


class PreviewEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.proof, self.files = fixture()

    def review(self):
        return reader.verify_previews(self.proof, self.files.__getitem__, native.decode_compositor_png)

    def test_complete_synthetic_case_binds_all_fourteen_originals(self):
        result = self.review()
        self.assertTrue(result['passed'])
        self.assertFalse(result['physicalPhoneVerified'])
        self.assertEqual(14, len(result['captures']))
        self.assertEqual(set(self.files), {r['file'] for r in result['captures']})

    def test_wrong_scope_package_version_or_native_count_is_refused(self):
        for field, value in [('fixture', False), ('actualNativeUi', False), ('physicalPhoneVerified', True),
                             ('versionCode', 662), ('nativeTestMethods', 2), ('package', 'black.mouse.home')]:
            with self.subTest(field=field):
                original = self.proof[field]; self.proof[field] = value
                with self.assertRaises(ValueError): self.review()
                self.proof[field] = original

    def test_byte_binding_covers_xml_and_both_cache_files(self):
        for name in ('home63-preview-home.xml', 'home63-preview-cache-original.png', 'home63-preview-cache-restored.png'):
            with self.subTest(name=name):
                original = self.files[name]; self.files[name] += b'changed'
                with self.assertRaisesRegex(ValueError, 'original bytes differ'): self.review()
                self.files[name] = original

    def test_same_looking_but_different_cache_bytes_are_refused(self):
        record = self.proof['restore']['restored']
        image = native.decode_compositor_png(self.files[record['file']]); data = bytearray(image['data']); data[0] ^= 1
        replace(record, self.files, png(data, image['width'], image['height']))
        with self.assertRaisesRegex(ValueError, 'exact original bytes'): self.review()

    def test_new_network_load_cannot_be_called_cache_restoration(self):
        self.proof['restore']['pageGetsAfter'] = 2
        with self.assertRaisesRegex(ValueError, 'restoration fetched'): self.review()

    def test_cold_session_creation_cannot_be_called_cache_only_restore(self):
        self.proof['restore']['pageSessionCreated'] = True
        with self.assertRaisesRegex(ValueError, 'new owner'): self.review()

    def test_queue_cannot_change_selection_windows_or_user_form(self):
        for field, value in [('selectedAfter', self.proof['selection']['windowId']), ('retainedFormAfter', 'lost'),
                             ('windowsAfter', self.proof['queue']['windowsAfter'][:-1]), ('sessionAfter', 909)]:
            with self.subTest(field=field):
                original = self.proof['queue'][field]; self.proof['queue'][field] = value
                with self.assertRaises(ValueError): self.review()
                self.proof['queue'][field] = original

    def test_parallel_page_requests_are_rejected_even_with_passed_boolean(self):
        self.proof['queue']['requests'][-1]['startedElapsedMs'] = 650
        with self.assertRaisesRegex(ValueError, 'overlapped'): self.review()

    def test_selected_card_must_keep_its_session_and_request_count(self):
        for field, value in [('sessionAfter', 909), ('pageGetsAfter', 2), ('formValue', 'retained-b-2')]:
            with self.subTest(field=field):
                original = self.proof['selection'][field]; self.proof['selection'][field] = value
                with self.assertRaises(ValueError): self.review()
                self.proof['selection'][field] = original

    def test_favicon_only_card_fails_even_when_reported_probes_are_consistent(self):
        frame = self.proof['frames'][3]; card = frame['cards'][1]
        image = native.decode_compositor_png(self.files[frame['screenshot']['file']]); data = bytearray(image['data'])
        paint(data, card['imageBounds'], None)
        card['probes'] = probes(data, card['imageBounds'])
        replace(frame['screenshot'], self.files, png(data))
        with self.assertRaisesRegex(ValueError, 'page colors'): self.review()

    def test_reported_card_bounds_are_replayed_against_raw_xml(self):
        frame = self.proof['frames'][1]; record = frame['hierarchy']
        raw = self.files[record['file']].replace(b'[5,50][65,150]', b'[5,50][90,150]')
        replace(record, self.files, raw)
        with self.assertRaisesRegex(ValueError, 'differs from native XML'): self.review()

    def test_every_frame_requires_frozen_url_and_each_native_guard(self):
        frame = self.proof['frames'][1]
        for flag in reader.GUARDS:
            with self.subTest(flag=flag):
                frame['captureGuard'][flag] = False
                with self.assertRaisesRegex(ValueError, 'capture needs'): self.review()
                frame['captureGuard'][flag] = True
        frame['url'] = 'https://example.com/private'
        with self.assertRaisesRegex(ValueError, 'selected URL'): self.review()

    def test_private_secure_or_cross_profile_cache_claim_is_refused(self):
        for field, value in [('privatePreviewPresent', True), ('privateFileCountDelta', 1),
                             ('securePreviewVisible', True), ('secondProfileCachePresent', True),
                             ('secondProfile', self.proof['guards']['firstProfile'])]:
            with self.subTest(field=field):
                original = self.proof['guards'][field]; self.proof['guards'][field] = value
                with self.assertRaises(ValueError): self.review()
                self.proof['guards'][field] = original

    def test_foreground_form_value_must_exist_in_original_hierarchy(self):
        record = self.proof['frames'][4]['hierarchy']
        replace(record, self.files, self.files[record['file']].replace(b'retained-b-1', b'retained-b-2'))
        with self.assertRaisesRegex(ValueError, 'form value missing'): self.review()

    def test_actual_persisted_history_bytes_must_be_bound(self):
        self.proof['history']['beforeTap']['utf8'] += ' '
        with self.assertRaisesRegex(ValueError, 'persisted byte binding'): self.review()

    def test_background_page_must_not_be_written_to_history_before_tap(self):
        before = json.loads(self.proof['history']['beforeTap']['utf8'])
        after = json.loads(self.proof['history']['afterTap']['utf8'])
        before['history'].insert(0, copy.deepcopy(after['history'][0]))
        self.proof['history']['beforeTap'] = persisted(before)
        with self.assertRaisesRegex(ValueError, 'background prewarm'): self.review()

    def test_selected_visit_must_exist_and_must_not_record_the_unselected_page(self):
        original = copy.deepcopy(self.proof['history']['afterTap'])
        state = json.loads(original['utf8'])
        state['history'] = state['history'][1:]
        self.proof['history']['afterTap'] = persisted(state)
        with self.assertRaisesRegex(ValueError, 'explicit tap'): self.review()
        state = json.loads(original['utf8'])
        state['history'][0]['url'] = state['history'][0]['url'].replace('preview-b', 'preview-c')
        self.proof['history']['afterTap'] = persisted(state)
        with self.assertRaisesRegex(ValueError, 'explicit tap'): self.review()

    def test_history_snapshot_must_preserve_owner_selection_and_window_data(self):
        original = copy.deepcopy(self.proof['history']['afterTap'])
        state = json.loads(original['utf8']); state['activeWindow'] = self.proof['queue']['selectedBefore']
        self.proof['history']['afterTap'] = persisted(state)
        with self.assertRaisesRegex(ValueError, 'owner/selection'): self.review()
        state = json.loads(original['utf8']); state['windows'].pop()
        self.proof['history']['afterTap'] = persisted(state)
        with self.assertRaisesRegex(ValueError, 'normal window records'): self.review()

    def test_entity_hierarchy_and_reused_original_names_are_refused(self):
        record = self.proof['frames'][1]['hierarchy']; raw = self.files[record['file']]
        replace(record, self.files, b'<!DOCTYPE hierarchy>'+raw)
        with self.assertRaisesRegex(ValueError, 'entity declarations'): self.review()
        replace(record, self.files, raw)
        self.proof['frames'][2]['screenshot'] = copy.deepcopy(self.proof['frames'][1]['screenshot'])
        with self.assertRaisesRegex(ValueError, 'duplicate original'): self.review()


if __name__ == '__main__':
    unittest.main()
