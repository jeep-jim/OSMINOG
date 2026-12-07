#!/usr/bin/env python3
"""Synthetic acceptance/refusal fixtures; these tests do not execute Android."""
import copy
import importlib.util
import json
import math
from pathlib import Path
import tempfile
import unittest


spec = importlib.util.spec_from_file_location('home62_boundaries', Path(__file__).with_name('home63-boundary-evidence.py'))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)


def native(orientation, reduced=False):
    w, h = (1080, 2400) if orientation == 'portrait' else (2400, 1080)
    left, right, top = (0, 0, 48) if orientation == 'portrait' else (36, 24, 48)
    bottom = h - (720 if reduced else 0)
    extent = min(bottom / 3, max(bottom * 70 / 1280, top * 1.4)); protected = math.ceil(extent)
    return {'hostBounds': [0, 0, w, bottom], 'surfaceBounds': [left, 0, w - right, bottom],
            'holderFrame': [0, 0, w - left - right, bottom],
            'documentBounds': [left, protected, w - right, bottom - 160], 'rootBounds': [0, 0, w, h],
            'safeTop': top, 'safeLeft': left, 'safeRight': right, 'bottomProtection': 160, 'footerGapPx': 64,
            'topProtection': protected, 'endScrollGapPx': 64, 'scrollBottomProtection': 224,
            'fadeExtentPx': extent, 'addressTopPaddingPx': 16,
            'edgeToEdge': True, 'imeVisible': reduced, 'imeBottom': 720 if reduced else 0, 'surfaceValid': True, 'sessionBound': True,
            'addressBounds': [left, bottom - 176, w - right, bottom - 48]}


def dom(case_id, geometry, *, end=False, sequence=1, clicks=None):
    kind=case_id.split('-')[-1];physical=reader.height(geometry['surfaceBounds'])/2
    h=(reader.height(geometry['surfaceBounds'])-geometry['bottomProtection'])/2;w=reader.width(geometry['surfaceBounds'])/2
    padding_top=geometry['topProtection']/2;padding_bottom=geometry['scrollBottomProtection']/2
    total=h*2 if kind=='long' else physical;scroll=total-physical if end and kind=='long' else 0
    last_top=total-padding_bottom-58 if kind=='long' else padding_top+70+h*.2
    elements={'first':[12,padding_top+6-scroll,w-12,padding_top+58-scroll],
              'last':[12,last_top-scroll,w-12,last_top+52-scroll]}
    if kind=='fixed':elements['fixed']=[12,h-58,w-12,h-6]
    return {'id':case_id,'sequence':sequence,'devicePixelRatio':2,
            'innerHeight':h,'clientHeight':h,'visualHeight':h,'visualWidth':w,'rootPaddingTop':padding_top,'rootPaddingBottom':padding_bottom,
            'scrollHeight':total,'scrollY':scroll,'clicks':clicks or {'first':0,'last':0,'fixed':0},'elements':elements}


def tap(geometry, report, key, before):
    box = reader.physical_dom(report, geometry, key)
    return {'nativeBounds': box[:], 'domBounds': box[:], 'documentBounds': geometry['documentBounds'][:],
            'clicksBefore': before, 'clicksAfter': before + 1, 'passed': True}


def fixture():
    cases = []
    for orientation in reader.ORIENTATIONS:
        for theme in reader.THEMES:
            for kind in reader.KINDS:
                case_id = f'{orientation}-{theme}-{kind}'
                first_native = native(orientation)
                has_ime = orientation == 'portrait' and kind == 'long'
                key = 'fixed' if kind == 'fixed' else 'last'
                counts = {'first': 1, 'last': 0, 'fixed': 0}; counts[key] = 2 if has_ime else 1
                initial = dom(case_id, first_native)
                final = dom(case_id, first_native, end=True, sequence=6 if has_ime else 3, clicks=counts)
                row = {'id': case_id, 'orientation': orientation, 'theme': theme, 'kind': kind,
                       'initialNative': first_native, 'initialDom': initial,
                       'first': tap(first_native, initial, 'first', 0),
                       'last': tap(first_native, final, key, 0), 'swipes': 2 if kind == 'long' else 0,
                       'finalNative': copy.deepcopy(first_native), 'finalDom': final,
                       'screenshot': f'home62-boundary-{case_id}.png', 'passed': True}
                if has_ime:
                    reduced = native(orientation, reduced=True)
                    reduced_dom = dom(case_id, reduced, end=True, sequence=4, clicks={'first': 1, 'last': 1, 'fixed': 0})
                    # The IME can retain layout-viewport heights while the real
                    # visual viewport shrinks. This is explicitly supported.
                    reduced_dom['innerHeight'] = initial['innerHeight']
                    reduced_dom['clientHeight'] = initial['clientHeight']
                    restored_dom = dom(case_id, first_native, end=True, sequence=5, clicks={'first': 1, 'last': 1, 'fixed': 0})
                    row['ime'] = {'reduced': reduced, 'reducedDom': reduced_dom,
                                  'restored': copy.deepcopy(first_native), 'restoredDom': restored_dom,
                                  'sessionIdentityBefore': 12345678, 'sessionIdentityAfter': 12345678,
                                  'sameSession': True, 'swipes': 0, 'last': tap(first_native, final, key, 1), 'passed': True}
                cases.append(row)
    return {'schema': 'mouse-home62-boundaries/v1', 'fixture': True, 'physicalPhoneVerified': False,
            'cases': cases, 'passed': True}


class BoundaryEvidence(unittest.TestCase):
    def reject(self, change):
        proof = fixture()
        change(proof)
        with self.assertRaises(AssertionError):
            reader.verify_boundaries(proof)

    def test_complete_measured_matrix_and_bounded_output(self):
        proof = fixture(); original = copy.deepcopy(proof)
        review = reader.verify_boundaries(proof)
        self.assertEqual(proof, original)
        self.assertEqual(review['caseCount'], 12)
        self.assertEqual(review['imeCaseCount'], 2)
        self.assertFalse(review['physicalPhoneVerified'])
        self.assertEqual(len({row['name'] for row in review['screenshots']}), 12)
        self.assertLess(len(json.dumps(review).encode()), 4096)

    def test_missing_duplicate_and_mislabeled_cases_are_refused(self):
        changes = [lambda p: p['cases'].pop(),
                   lambda p: p['cases'].__setitem__(1, copy.deepcopy(p['cases'][0])),
                   lambda p: p['cases'][0].__setitem__('theme', 'dark'),
                   lambda p: p['cases'][0].__setitem__('id', 'portrait-light-unknown')]
        for change in changes:
            with self.subTest(change=change): self.reject(change)

    def test_success_flags_cannot_replace_measurements_or_enlarge_scope(self):
        for change in (lambda p: p.update(physicalPhoneVerified=True), lambda p: p.update(passed=1),
                       lambda p: p.update(fixture='true'), lambda p: p['cases'][0].update(initialNative={'passed': True}),
                       lambda p: p.update(unvalidatedExtra=True), lambda p: p['cases'][0].update(passed=False)):
            with self.subTest(change=change): self.reject(change)

    def test_boolean_coordinates_counts_identity_and_scale_are_not_numbers(self):
        changes = [lambda p: p['cases'][0]['initialNative']['hostBounds'].__setitem__(0, False),
                   lambda p: p['cases'][0]['initialDom'].update(devicePixelRatio=True),
                   lambda p: p['cases'][0]['first'].update(clicksBefore=False),
                   lambda p: p['cases'][0]['finalDom']['clicks'].update(first=True),
                   lambda p: p['cases'][1]['ime'].update(sessionIdentityBefore=True, sessionIdentityAfter=True)]
        for change in changes:
            with self.subTest(change=change): self.reject(change)

    def test_nonfinite_unbounded_and_inverted_geometry_is_refused(self):
        for bad in (float('nan'), float('inf'), -float('inf'), 10 ** 1000, '2'):
            with self.subTest(value=str(bad)[:30]):
                self.reject(lambda p: p['cases'][0]['initialDom'].update(devicePixelRatio=bad))
        self.reject(lambda p: p['cases'][0]['first'].update(nativeBounds=[30, 20, 10, 40]))

    def test_orientation_and_surface_holder_are_independently_checked(self):
        self.reject(lambda p: p['cases'][0]['initialNative'].update(rootBounds=[0, 0, 2400, 1080]))
        self.reject(lambda p: p['cases'][0]['initialNative'].update(holderFrame=[0, 0, 1080, 1499]))
        self.reject(lambda p: p['cases'][0]['initialNative'].update(holderFrame=[1, 0, 1081, 2352]))

    def test_native_safe_areas_and_bottom_glass_are_numeric_gates(self):
        for field in ('safeTop', 'safeLeft', 'safeRight', 'bottomProtection', 'footerGapPx'):
            with self.subTest(field=field):
                self.reject(lambda p: p['cases'][0]['initialNative'].__setitem__(field, p['cases'][0]['initialNative'][field] + (100 if field == 'safeTop' else 1)))
        self.reject(lambda p: p['cases'][0]['initialNative']['documentBounds'].__setitem__(3, 2399))

    def test_old_top_clipped_surface_is_refused_even_with_an_accurate_holder(self):
        # Exact failed source6 native dimensions, not an Android execution fixture.
        geometry = {'hostBounds': [0, 0, 1080, 2400], 'surfaceBounds': [0, 128, 1080, 2400],
                    'holderFrame': [0, 0, 1080, 2272], 'documentBounds': [0, 128, 1080, 2022],
                    'rootBounds': [0, 0, 1080, 2400], 'safeTop': 128, 'safeLeft': 0, 'safeRight': 0,
                    'bottomProtection': 378, 'footerGapPx': 84, 'imeVisible': False, 'imeBottom': 0,
                    'surfaceValid': True, 'sessionBound': True, 'edgeToEdge': True, 'addressBounds': [0, 2106, 1080, 2274]}
        with self.assertRaisesRegex(AssertionError, 'unexpected fields'):
            reader.verify_native(geometry, 'portrait', 'source6')
        # Even with every new63 measurement present, a physically top-clipped
        # surface and matching smaller holder still cannot pass.
        clipped = native('portrait')
        clipped['surfaceBounds'][1] = 128
        clipped['holderFrame'][3] -= 128
        with self.assertRaisesRegex(AssertionError, 'physical surface'):
            reader.verify_native(clipped, 'portrait', 'synthetic63 top-clipped surface')
        geometry = native('portrait')
        reader.verify_native(geometry, 'portrait', 'synthetic full visual surface with independent interactive bounds')

    def test_document_cannot_hide_an_extra_inset_inside_the_physical_surface(self):
        self.reject(lambda p: p['cases'][0]['initialNative']['documentBounds'].__setitem__(3, 1920))
        proof = fixture()
        reduced = proof['cases'][1]['ime']['reduced']
        reduced['surfaceBounds'][3] = reduced['hostBounds'][3] - reduced['bottomProtection']
        reduced['holderFrame'][3] = reader.height(reduced['surfaceBounds'])
        with self.assertRaises(AssertionError):
            reader.verify_boundaries(proof)

    def test_all_full_dom_height_measures_are_checked(self):
        for stage in ('initialDom', 'finalDom'):
            for field in ('innerHeight', 'clientHeight', 'visualHeight'):
                with self.subTest(stage=stage, field=field):
                    self.reject(lambda p: p['cases'][0][stage].__setitem__(field, p['cases'][0][stage][field] + 10))

    def test_tap_must_match_page_report_and_reach_the_measured_control(self):
        self.reject(lambda p: p['cases'][0]['first']['domBounds'].__setitem__(0, 25))
        self.reject(lambda p: p['cases'][0]['first'].update(nativeBounds=[0, 200, 20, 220]))
        self.reject(lambda p: p['cases'][0]['first'].update(documentBounds=[0, 48, 1080, 2400]))
        self.reject(lambda p: p['cases'][0]['first'].update(nativeBounds=[24, 0, 1056, 116]))

    def test_actual_click_counters_must_advance_once_and_match_final_page(self):
        for change in (lambda p: p['cases'][0]['first'].update(clicksAfter=2),
                       lambda p: p['cases'][0]['last'].update(clicksBefore=1, clicksAfter=2),
                       lambda p: p['cases'][0]['initialDom']['clicks'].update(first=1),
                       lambda p: p['cases'][0]['finalDom']['clicks'].update(last=0),
                       lambda p: p['cases'][2]['finalDom']['clicks'].update(last=1)):
            with self.subTest(change=change): self.reject(change)

    def test_long_page_requires_real_bounded_swipes_and_document_end(self):
        for count in (0, 11, True):
            with self.subTest(count=count): self.reject(lambda p: p['cases'][1].update(swipes=count))
        self.reject(lambda p: p['cases'][1]['finalDom'].update(scrollY=0))
        self.reject(lambda p: p['cases'][1]['finalDom'].update(scrollHeight=5000))
        self.reject(lambda p: p['cases'][0].update(swipes=1))

    def test_two_exact_ime_cases_are_mandatory(self):
        self.reject(lambda p: p['cases'][1].pop('ime'))
        self.reject(lambda p: p['cases'][0].update(ime=copy.deepcopy(p['cases'][1]['ime'])))
        self.reject(lambda p: p['cases'][4]['ime'].update(passed=False))

    def test_post_ime_native_swipes_are_explicit_bounded_integers(self):
        for count in (0, 1, 10):
            proof = fixture()
            proof['cases'][1]['ime']['swipes'] = count
            with self.subTest(accepted=count): self.assertTrue(reader.verify_boundaries(proof)['passed'])
        for count in (-1, 11, True, False, 1.0, '1', None):
            with self.subTest(refused=count): self.reject(lambda p: p['cases'][1]['ime'].update(swipes=count))
        self.reject(lambda p: p['cases'][1]['ime'].pop('swipes'))

    def test_post_ime_scroll_is_reachability_without_assuming_automatic_scroll_retention(self):
        proof = fixture()
        ime = proof['cases'][1]['ime']
        ime['swipes'] = 1
        # Synthetic responsive-page resize: the pre-swipe restored snapshot is
        # no longer at the end, but an actual later swipe/tap must reach it.
        restored = ime['restoredDom']
        restored['scrollY'] -= 30
        for box in restored['elements'].values():
            box[1] += 30; box[3] += 30
        self.assertTrue(reader.verify_boundaries(proof)['passed'])
        proof['cases'][1]['finalDom']['scrollY'] -= 30
        with self.assertRaisesRegex(AssertionError, 'document end'):
            reader.verify_boundaries(proof)

    def test_source7_clipped_native_bounds_do_not_prove_the_complete_dom_control_is_clear(self):
        # Exact source7 failing DOM/viewport values, not a device execution.
        geometry = {'surfaceBounds': [0, 128, 1080, 2022], 'documentBounds': [0, 128, 1080, 2022]}
        report = {'devicePixelRatio': 2.608695652173913,
                  'elements': {'last': [12, 703.0166625976562, 402, 755.0166625976562]}}
        whole = reader.physical_dom(report, geometry, 'last')
        self.assertEqual(whole, [31, 1962, 1049, 2098])
        clipped = [whole[0], whole[1], whole[2], geometry['documentBounds'][3]]
        self.assertTrue(reader.contains(geometry['documentBounds'], clipped))
        value = {'nativeBounds': clipped, 'domBounds': whole, 'documentBounds': geometry['documentBounds'],
                 'clicksBefore': 1, 'clicksAfter': 2, 'passed': True}
        with self.assertRaisesRegex(AssertionError, 'complete control'):
            reader.verify_tap(value, geometry, whole, 1, 2, 'source7')

    def test_keyboard_requires_actual_reduction_and_independent_visual_report(self):
        self.reject(lambda p: p['cases'][1]['ime']['reduced'].update(imeBottom=0))
        self.reject(lambda p: p['cases'][1]['ime']['reduced'].update(hostBounds=[0, 0, 1080, 2400]))
        self.reject(lambda p: p['cases'][1]['ime']['reducedDom'].update(visualHeight=1056))
        self.assertTrue(reader.verify_boundaries(fixture())['passed'])

    def test_same_session_flag_alone_cannot_hide_a_changed_identity(self):
        self.reject(lambda p: p['cases'][1]['ime'].update(sessionIdentityAfter=12345679))
        self.reject(lambda p: p['cases'][1]['ime'].update(sameSession=False))
        self.reject(lambda p: p['cases'][1]['ime'].pop('sessionIdentityBefore'))

    def test_restored_session_requires_full_geometry_and_fresh_dom(self):
        self.reject(lambda p: p['cases'][1]['ime']['restored'].update(imeVisible=True))
        self.reject(lambda p: p['cases'][1]['ime']['restoredDom'].update(innerHeight=700))
        self.reject(lambda p: p['cases'][1]['ime']['restoredDom'].update(sequence=4))
        self.reject(lambda p: p['cases'][1]['finalDom'].update(sequence=5))
        self.reject(lambda p: p['cases'][1]['ime']['restoredDom']['clicks'].update(last=0))
        self.reject(lambda p: p['cases'][1]['ime']['last'].update(clicksBefore=0, clicksAfter=1))

    def test_screenshot_paths_and_final_geometry_cannot_be_substituted(self):
        self.reject(lambda p: p['cases'][0].update(screenshot='../private.png'))
        self.reject(lambda p: p['cases'][0].update(screenshot='home62-boundary-portrait-dark-short.png'))
        self.reject(lambda p: p['cases'][0]['finalNative']['hostBounds'].__setitem__(3, 1499))

    def test_json_loader_rejects_duplicate_fields_nonfinite_values_and_oversize(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'proof.json'
            path.write_text(json.dumps(fixture()))
            self.assertTrue(reader.verify_boundaries(reader.load_boundaries(path))['passed'])
            for raw in ('{"passed":true,"passed":false}', '{"number":NaN}', ' ' * (reader.MAX_PROOF_BYTES + 1)):
                path.write_text(raw)
                with self.subTest(raw=raw[:40]), self.assertRaises(AssertionError): reader.load_boundaries(path)


if __name__ == '__main__':
    unittest.main()
