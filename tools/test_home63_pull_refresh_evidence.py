"""Synthetic refusal fixtures for the reader; no Android/runtime acceptance."""
import copy
from functools import lru_cache
import hashlib
import importlib.util
import json
from pathlib import Path
import struct
import unittest
import zlib


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module


R = load('home63_pull_refresh', 'home63-pull-refresh-evidence.py')
decoder_file = 'mouse663-android-native.py' if Path(__file__).with_name('mouse663-android-native.py').exists() else 'mouse663-android-glass.py'
D = load('home63_pull_refresh_png', decoder_file)
decode = lru_cache(maxsize=8)(D.decode_compositor_png)


def encoded(value):
    return (json.dumps(value, sort_keys=True) + '\n').encode()


def binding(files, name, value, image=False):
    raw = value if type(value) is bytes else encoded(value)
    files[name] = raw
    result = dict(file=name, size=len(raw), sha256=hashlib.sha256(raw).hexdigest())
    if image:
        result.update(width=1000, height=1800)
    return result


@lru_cache(maxsize=1)
def png():
    def chunk(kind, raw):
        return struct.pack('>I', len(raw)) + kind + raw + struct.pack('>I', zlib.crc32(kind + raw) & 0xffffffff)
    rows = (b'\x00' + bytes((230, 242, 255, 255)) * 1000) * 1800
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 1000, 1800, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))


def fixture():
    files, requests = {}, []
    base, profile = 'http://127.0.0.1:8765', 'fixture-guest-63'
    proof = dict(schema='mouse-home63-pull-refresh-v1', fixture=True, physicalPhoneVerified=False,
                 baseUrl=base, profile=profile, cases=[], originalProfileRestored=True, passed=True)
    for index, name in enumerate(R.IDS):
        start = 10000 * index + 1000
        positive = name in R.POSITIVE
        url = base + '/page/' + name
        owner = dict(profile=profile, window='fixture-window', windowCount=1, session=100,
                     visibleSession=100, documentEpoch=10 + index * 2, url=url, loading=False,
                     refreshing=False, private=False, overview=False, fullscreen=False, ready=True, focused=True,
                     rootBounds=[0, 0, 1000, 1800], viewBounds=[0, 0, 1000, 1800], clearBounds=[0, 100, 1000, 1600], density=2)
        dom = dict(id=name, loadId=1, sequence=5, observedAtMs=1000, scrollY=1100 if name == 'midpage' else 0,
                   scrollHeight=800 if name == 'short' else 5000, innerHeight=800, devicePixelRatio=2,
                   innerScroll=900 if name == 'inner-scroll' else 0,
                   innerBounds=[20, 70, 480, 700] if name == 'inner-scroll' else None,
                   overscrollY='none' if name == 'overscroll-none' else 'auto', readyState='complete', visibility='visible',
                   touchCount=8 if name in ('midpage', 'inner-scroll') else 0, preventedCount=0, touches=[])
        before = dict(atMs=start + 3000, gets=1, owner=copy.deepcopy(owner), dom=copy.deepcopy(dom))
        bounds = [60, 160, 940, 1380] if name == 'inner-scroll' else owner['clearBounds']
        def swipe(direction, at, setup=False):
            x = (bounds[0] + bounds[2]) // 2; h = bounds[3] - bounds[1]; w = bounds[2] - bounds[0]
            if direction == 'horizontal':
                points = [[bounds[0] + w // 5, (bounds[1] + bounds[3]) // 2], [bounds[0] + 4 * w // 5, (bounds[1] + bounds[3]) // 2]]
            else:
                points = [[x, bounds[1] + h // 5], [x, bounds[1] + 4 * h // 5]]
                if direction == 'up': points.reverse()
            if setup: points.append(points[-1][:])
            return dict(api='UiDevice.swipe(Point[], int)', direction=direction, bounds=bounds[:], points=points,
                        stepsPerSegment=101 if setup else 51, startedAtMs=at, finishedAtMs=at + (1000 if setup else 300), injected=True)
        gesture = swipe('horizontal' if name == 'horizontal' else 'down', start + 3100)
        setup = [swipe('up', start + 100, True), swipe('up', start + 1300, True)] if name in ('midpage', 'inner-scroll') else []
        after = copy.deepcopy(before); after.update(atMs=start + 5900, gets=2 if positive else 1)
        after['dom'].update(sequence=20, observedAtMs=3900, loadId=after['gets'])
        if positive:
            after['owner']['documentEpoch'] += 1
        else:
            after['dom']['touchCount'] += 3
            after['dom']['touches'] = [dict(type='touchstart', trusted=True, prevented=name == 'prevent-default', x=250, y=300, timeStamp=1200)]
        if name == 'midpage': after['dom']['scrollY'] = 650
        if name == 'inner-scroll': after['dom']['innerScroll'] = 534
        if name == 'prevent-default': after['dom']['preventedCount'] = 1
        observations = []
        for delta in (4200, 4500, 4800, 5100, 5400, 5700):
            sample = copy.deepcopy(after); sample['atMs'] = start + delta; observations.append(sample)
        request = dict(id=name, method='GET', path='/page/' + name, ordinal=1, receivedAtMs=start,
                       respondedAtMs=start + 10, cacheControl='no-store', status=200, held=False)
        requests.append(request)
        indicator = None
        if positive:
            requests.append(dict(request, ordinal=2, receivedAtMs=start + 3380, respondedAtMs=start + 4000, held=True))
            loading = copy.deepcopy(after['owner']); loading.update(loading=True, refreshing=True)
            xml = b'<hierarchy><node package="black.mouse.home.debug" resource-id="home_page_refresh" bounds="[450,100][550,200]"/></hierarchy>'
            indicator = dict(atMs=start + 3600, owner=loading, gets=2, tag='home_page_refresh', bounds=[450, 100, 550, 200],
                             screenshot=binding(files, R.PREFIX + name + '-indicator.png', png(), True),
                             hierarchy=binding(files, R.PREFIX + name + '-indicator.xml', xml))
        case = dict(schema='mouse-home63-pull-refresh-case-v1', id=name, url=url, expectedReloads=int(positive),
                    before=before, after=after, gesture=gesture, setupGestures=setup, observations=observations,
                    indicator=indicator, passed=True)
        proof['cases'].append(dict(id=name, raw=binding(files, R.PREFIX + name + '.json', case)))
    proof['server'] = binding(files, R.PREFIX + 'server.json', dict(schema='mouse-home63-pull-refresh-server-v1', baseUrl=base, requests=requests))
    return proof, files


def rewrite_case(proof, files, case_id, change):
    row = next(row for row in proof['cases'] if row['id'] == case_id)
    name = row['raw']['file']; case = json.loads(files[name]); change(case)
    row['raw'] = binding(files, name, case)


class PullRefreshEvidenceTest(unittest.TestCase):
    def review(self, proof, files):
        return R.verify_pull_refresh(proof, files.__getitem__, decode)

    def test_complete_owned_native_fixture(self):
        proof, files = fixture(); result = self.review(proof, files)
        self.assertTrue(result['passed']); self.assertEqual(result['cases'], 7)
        self.assertEqual(len(result['captures']), 12); self.assertEqual(set(files), R.FILES)

    def test_missing_or_duplicate_case_is_rejected(self):
        for replace in (False, True):
            proof, files = fixture()
            if replace: proof['cases'][-1] = copy.deepcopy(proof['cases'][0])
            else: proof['cases'].pop()
            with self.assertRaises(ValueError): self.review(proof, files)

    def test_coherently_rebound_wrong_get_journal_is_rejected(self):
        for field, value in (('method', 'POST'), ('cacheControl', 'max-age=3600'), ('ordinal', 3), ('status', 304)):
            proof, files = fixture(); name = proof['server']['file']; server = json.loads(files[name])
            server['requests'][1][field] = value; proof['server'] = binding(files, name, server)
            with self.subTest(field=field), self.assertRaises(ValueError): self.review(proof, files)

    def test_reload_cannot_replace_session_window_or_profile(self):
        for key, value in (('session', 101), ('window', 'another'), ('profile', 'another'), ('windowCount', 2)):
            proof, files = fixture()
            rewrite_case(proof, files, 'top', lambda case: case['after']['owner'].update({key: value}))
            with self.subTest(key=key), self.assertRaises(ValueError): self.review(proof, files)

    def test_negative_cases_need_actual_measured_conditions(self):
        changes = [('midpage', lambda c: c['before']['dom'].update(scrollY=0)),
                   ('inner-scroll', lambda c: c['after']['dom'].update(innerScroll=900)),
                   ('overscroll-none', lambda c: c['before']['dom'].update(overscrollY='auto')),
                   ('prevent-default', lambda c: c['after']['dom'].update(preventedCount=0)),
                   ('horizontal', lambda c: c['gesture']['points'][1].__setitem__(1, 950)),
                   ('short', lambda c: c['before']['dom'].update(scrollHeight=5000))]
        for name, change in changes:
            proof, files = fixture(); rewrite_case(proof, files, name, change)
            with self.subTest(case=name), self.assertRaises(ValueError): self.review(proof, files)

    def test_negative_case_cannot_hide_delayed_reload_or_fake_input(self):
        for change in (lambda c: c['observations'][-1].update(gets=2),
                       lambda c: c['gesture'].update(injected=False),
                       lambda c: c['after']['dom']['touches'][0].update(trusted=False),
                       lambda c: c['observations'].__delitem__(slice(1, -1)) or c['observations'][-1].update(atMs=c['observations'][0]['atMs'] + 100)):
            proof, files = fixture(); rewrite_case(proof, files, 'horizontal', change)
            with self.assertRaises(ValueError): self.review(proof, files)

    def test_negative_case_cannot_claim_touches_without_actual_events(self):
        for name in ('midpage', 'inner-scroll', 'overscroll-none', 'horizontal'):
            proof, files = fixture()
            def remove_events(case):
                case['after']['dom']['touches'] = []
                for sample in case['observations']:
                    sample['dom']['touches'] = []
            rewrite_case(proof, files, name, remove_events)
            with self.subTest(case=name), self.assertRaises(ValueError): self.review(proof, files)

    def test_indicator_requires_actual_loading_and_original_hierarchy(self):
        proof, files = fixture(); rewrite_case(proof, files, 'top', lambda c: c['indicator']['owner'].update(refreshing=False))
        with self.assertRaises(ValueError): self.review(proof, files)
        proof, files = fixture()
        def remove_tag(case):
            name = case['indicator']['hierarchy']['file']
            case['indicator']['hierarchy'] = binding(files, name, files[name].replace(b'home_page_refresh', b'other_indicator'))
        rewrite_case(proof, files, 'top', remove_tag)
        with self.assertRaises(ValueError): self.review(proof, files)

    def test_capture_bytes_and_unknown_fields_are_not_accepted(self):
        proof, files = fixture(); files[R.PREFIX + 'top.json'] += b' '
        with self.assertRaises(ValueError): self.review(proof, files)
        proof, files = fixture(); rewrite_case(proof, files, 'top', lambda c: c.update(programmaticRefresh=True))
        with self.assertRaises(ValueError): self.review(proof, files)


if __name__ == '__main__':
    unittest.main()
