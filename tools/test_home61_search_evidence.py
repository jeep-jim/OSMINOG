#!/usr/bin/env python3
"""Synthetic reader/refusal tests. These fixtures are not native acceptance."""
import copy
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest


HERE = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location('home61_search_evidence', HERE / 'home61-search-evidence.py')
READER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(READER)
EXAMPLE = json.loads((HERE / 'testfixtures/home61-search-native/schema-example.json').read_text())


class SearchEvidenceTests(unittest.TestCase):
    def proof(self):
        self.assertIs(EXAMPLE['exampleOnly'], True)
        self.assertIs(EXAMPLE['executed'], False)
        self.assertIs(EXAMPLE['notAcceptanceEvidence'], True)
        return copy.deepcopy(EXAMPLE['proofShape'])

    def refused(self, change):
        value = self.proof()
        change(value)
        with self.assertRaises(ValueError):
            READER.verify_search(value)

    def test_complete_synthetic_shape_has_small_review_and_exact_png_dimensions(self):
        review = READER.verify_search(self.proof())
        self.assertEqual((12, 11, 17, 2, 3), tuple(review[key] for key in
            ('providerCount', 'adapterCount', 'requestCount', 'nativeDispatchCount', 'lateResponseCount')))
        self.assertEqual(review['screenshots'], [
            {'name': 'home61-search-light.png', 'width': 1080, 'height': 2400},
            {'name': 'home61-search-dark.png', 'width': 1080, 'height': 2400}])
        self.assertLess(len(json.dumps(review)), 2048)
        self.assertIs(review['liveProviderAvailabilityVerified'], False)
        self.assertIs(review['physicalPhoneVerified'], False)

    def test_example_wrapper_is_never_accepted_as_native_evidence(self):
        with self.assertRaises(ValueError):
            READER.verify_search(EXAMPLE)

    def test_legitimate_extra_request_after_focus_restoration_is_allowed(self):
        proof = self.proof()
        extra = copy.deepcopy(proof['requests'][-1])
        extra.update(id=18, held=False, cancelledBeforeDelivery=False)
        proof['requests'].append(extra)
        proof['suppression']['private'].update(requestCountBefore=18, requestCountAfter=18)
        self.assertEqual(18, READER.verify_search(proof)['requestCount'])

    def test_scope_and_provider_sets_are_exact(self):
        changes = [lambda p: p.update(passed=1), lambda p: p.update(actualNativeUi=False),
            lambda p: p.update(physicalPhoneVerified=True), lambda p: p.update(liveProviderAvailabilityVerified=True),
            lambda p: p.update(schema='mouse-home60-search/v1'), lambda p: p['providers'].pop(),
            lambda p: p['adapters'].append('yahoo-jp'), lambda p: p['providers'].reverse()]
        for change in changes:
            with self.subTest(change=changes.index(change)):
                self.refused(change)

    def test_every_object_has_a_closed_field_set(self):
        paths = [(), ('cases', 0), ('cases', 0, 'editor'), ('cases', 0, 'picker'),
            ('cases', 0, 'selectedLogo'), ('cases', 0, 'suggestions'), ('cases', 0, 'suggestions', 'rows', 0),
            ('themes', 1), ('dispatch', 0), ('queryRace',), ('providerRace',), ('suppression',),
            ('suppression', 'private'), ('requests', 0), ('restoration',)]
        for path in paths:
            with self.subTest(path=path):
                def change(proof):
                    value = proof
                    for key in path:
                        value = value[key]
                    value['unmeasuredOverride'] = True
                self.refused(change)

    def test_numeric_fields_reject_boolean_nonfinite_and_unbounded_values(self):
        for name, value in [('density', True), ('density', float('nan')), ('density', float('inf')),
                            ('density', 0), ('fontScale', 100), ('imeTop', True), ('imeTop', 40000)]:
            with self.subTest(name=name, value=value):
                self.refused(lambda p: p['cases'][0]['suggestions'].__setitem__(name, value))
        for value in (True, -1, 40000, 0.5):
            with self.subTest(coordinate=value):
                self.refused(lambda p: p['cases'][0]['suggestions']['rootBounds'].__setitem__(0, value))

    def test_geometry_rejects_clipping_overlap_ime_and_short_touch_targets(self):
        changes = [
            lambda g: g['panelBounds'].__setitem__(2, 1081),
            lambda g: g['panelBounds'].__setitem__(3, 1400),
            lambda g: g['addressBounds'].__setitem__(3, 1501),
            lambda g: g['editorBounds'].__setitem__(0, -1),
            lambda g: g.update(imeVisible=False),
            lambda g: g['rows'][1]['bounds'].__setitem__(1, 1059),
            lambda g: g['rows'][0]['bounds'].__setitem__(3, 1050),
            lambda g: g['rows'][0]['logoBounds'].__setitem__(0, 0),
            lambda g: g['rows'][0]['textBounds'].__setitem__(2, 1080),
            lambda g: g['rows'][2].update(lineCount=3),
            lambda g: g['rows'][0].update(index=False),
            lambda g: g['rows'][0]['bounds'].__setitem__(2, 30),
        ]
        for index, change in enumerate(changes):
            with self.subTest(index=index):
                self.refused(lambda p: change(p['cases'][1]['suggestions']))

    def test_each_displayed_row_binds_exact_query_and_provider(self):
        for name, value in [('text', 'mouse61 old query google alpha'), ('logoTag', 'search_icon_yahoo'),
                            ('index', 2), ('lineCount', True)]:
            with self.subTest(name=name):
                self.refused(lambda p: p['cases'][1]['suggestions']['rows'][0].__setitem__(name, value))
        self.refused(lambda p: p['cases'][1]['suggestions']['rows'].pop())

    def test_all_twelve_picker_logos_labels_and_draft_preservation_are_required(self):
        for index in range(12):
            with self.subTest(provider=index):
                self.refused(lambda p: p['cases'][index]['selectedLogo'].update(tag='search_icon_generic'))
        changes = [lambda p: p['cases'][1]['picker'].update(queryAfter='changed'),
            lambda p: p['cases'][1]['picker'].update(label='Google'),
            lambda p: p['cases'][1]['picker'].update(nativeClick=False),
            lambda p: p['cases'][1]['picker'].update(focusedBefore=False),
            lambda p: p['cases'][1]['picker']['rowBounds'].__setitem__(3, 1400),
            lambda p: p['cases'][1]['selectedLogo']['bounds'].__setitem__(2, 500),
            lambda p: p['cases'][1]['editor'].update(text='different'),
            lambda p: p['cases'].__setitem__(2, copy.deepcopy(p['cases'][1]))]
        for index, change in enumerate(changes):
            with self.subTest(index=index):
                self.refused(change)

    def test_routes_refuse_other_origins_credentials_ports_fragments_or_parameters(self):
        url = self.proof()['requests'][0]['url']
        invalid = [url.replace('https:', 'http:'), url.replace('www.google.com', 'attacker.example'),
            url.replace('www.google.com', 'user@www.google.com'), url.replace('www.google.com', 'www.google.com:443'),
            url + '#fragment', url + '#', url + '&owner=private-profile', url + '&q=mouse61+fixture+google',
            url.replace('hl=en', 'hl=ru'), url.replace('q=mouse61', 'q=stale'),
            url.replace('/complete/search', '/search'), url.replace('+', ' '), '\n' + url,
            url.replace('mouse61', '%6Douse61')]
        for value in invalid:
            with self.subTest(url=value):
                self.refused(lambda p: p['requests'][0].update(url=value))

    def test_ledger_ids_and_query_ownership_are_strict_and_bounded(self):
        changes = [lambda p: p['requests'][0].update(id=True), lambda p: p['requests'][1].update(id=1),
            lambda p: p['requests'][1].update(id=3), lambda p: p['requests'][0].update(query='real private query'),
            lambda p: p['requests'][0].update(query='mouse61 private fixture'),
            lambda p: p['requests'][0].update(engine='yahoo-jp'),
            lambda p: p['requests'][0].update(returned=False), lambda p: p['requests'][0].update(cancelled=1),
            lambda p: p['cases'][0].update(requestId=2), lambda p: p['cases'][0].update(requestId=True),
            lambda p: p['requests'].extend(copy.deepcopy(p['requests']) * 3)]
        for index, change in enumerate(changes):
            with self.subTest(index=index):
                self.refused(change)

    def test_yahoo_japan_must_be_explicitly_unavailable_without_fallback(self):
        changes = [lambda p: p['cases'][-1].update(adapterSupported=True),
            lambda p: p['cases'][-1].update(requestId=11), lambda p: p['cases'][-1].update(suggestions={}),
            lambda p: p['cases'][-1].update(noFallback=False),
            lambda p: p['cases'][-1]['unsupported'].update(requestCountAfter=12),
            lambda p: p['cases'][-1]['unsupported'].update(requestCountBefore=10, requestCountAfter=10),
            lambda p: p['cases'][-1]['unsupported'].update(observedMillis=799)]
        for index, change in enumerate(changes):
            with self.subTest(index=index):
                self.refused(change)

    def test_theme_receipts_bind_original_measurements_and_safe_png_names(self):
        changes = [lambda p: p['themes'].pop(), lambda p: p['themes'][1].update(theme='light'),
            lambda p: p['themes'][1].update(screenshot='../home61-search-dark.png'),
            lambda p: p['themes'][0].update(imeTop=1501),
            lambda p: p['themes'][1]['rootBounds'].__setitem__(3, 2401),
            lambda p: p['themes'][1].update(fontScale=2),
            lambda p: p['requests'][11].update(query='mouse61 old query')]
        for index, change in enumerate(changes):
            with self.subTest(index=index):
                self.refused(change)

    def test_both_dispatches_recompute_exact_homeurls_instead_of_trusting_expected(self):
        changes = [lambda p: p['dispatch'].pop(), lambda p: p['dispatch'][0].update(method='suggestion'),
            lambda p: p['dispatch'][1].update(selectedText='mouse61 dark layout'),
            lambda p: p['dispatch'][0].update(expectedUrl='https://search.yahoo.com/', actualUrl='https://search.yahoo.com/'),
            lambda p: p['dispatch'][1].update(actualUrl='https://www.google.com/search?q=stale'),
            lambda p: p['dispatch'][1].update(nativeClick=1)]
        for index, change in enumerate(changes):
            with self.subTest(index=index):
                self.refused(change)

    def test_late_query_response_must_be_delivered_after_cancel_and_cannot_own_new_rows(self):
        for name, value in [('held', False), ('cancelledBeforeDelivery', False), ('delivered', False), ('returned', False)]:
            with self.subTest(name=name):
                self.refused(lambda p: p['requests'][12].__setitem__(name, value))
        self.refused(lambda p: p['queryRace'].update(newRequestId=13))
        self.refused(lambda p: p['queryRace']['visible'].update(query='mouse61 old query'))
        self.refused(lambda p: p['queryRace'].update(oldQuery='different'))

    def test_late_provider_response_must_be_replaced_by_correct_selected_provider(self):
        changes = [lambda p: p['providerRace'].update(newRequestId=15),
            lambda p: p['providerRace'].update(newEngine='google'),
            lambda p: p['providerRace']['visible'].update(engine='google'),
            lambda p: p['providerRace']['picker'].update(queryAfter=''),
            lambda p: p['providerRace'].update(queryPreserved=False),
            lambda p: p['requests'][14].update(cancelledBeforeDelivery=False)]
        for index, change in enumerate(changes):
            with self.subTest(index=index):
                self.refused(change)

    def test_quiet_windows_bind_counts_durations_focus_privacy_and_secure_state(self):
        changes = [lambda p: p['suppression']['empty'].update(observedMillis=799),
            lambda p: p['suppression']['empty'].update(requestCountBefore=True, requestCountAfter=True),
            lambda p: p['suppression']['blur'].update(oldRequestId=15),
            lambda p: p['suppression']['blur'].update(focused=True),
            lambda p: p['suppression']['blur'].update(requestCountAfter=16),
            lambda p: p['suppression']['private'].update(privateMode=False),
            lambda p: p['suppression']['private'].update(secure=False),
            lambda p: p['suppression']['private'].update(suggestionsAbsent=False),
            lambda p: p['suppression']['private'].update(requestCountBefore=16, requestCountAfter=16)]
        for index, change in enumerate(changes):
            with self.subTest(index=index):
                self.refused(change)

    def test_cleanup_requires_original_profile_theme_language_search_sync_and_windows(self):
        for key in self.proof()['restoration']:
            with self.subTest(key=key):
                value = False if key.endswith('Restored') or key == 'ordinaryWindowsPreserved' else True
                self.refused(lambda p: p['restoration'].__setitem__(key, value))
        self.refused(lambda p: p['restoration'].update(ordinaryWindowCountAfter=3))
        self.refused(lambda p: p['restoration'].update(ordinaryWindowCountBefore=1001, ordinaryWindowCountAfter=1001))

    def test_file_loader_rejects_duplicate_fields_nonfinite_bad_utf8_and_oversize(self):
        invalid = [b'', b'{"x":1,"x":2}', b'{"nested":{"x":1,"x":2}}', b'{"x":NaN}',
                   b'{"x":Infinity}', b'\xff', b' ' * (READER.MAX_PROOF_BYTES + 1)]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'evidence.json'
            for value in invalid:
                with self.subTest(length=len(value)):
                    path.write_bytes(value)
                    with self.assertRaises((ValueError, UnicodeError)):
                        READER.load_search(path)
            path.write_text(json.dumps(self.proof()))
            self.assertEqual(12, READER.verify_search(READER.load_search(path))['providerCount'])


if __name__ == '__main__':
    unittest.main()
