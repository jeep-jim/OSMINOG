"""Controlled phase refusals; these fixtures do not represent native acceptance."""
import copy
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('retained631', Path(__file__).with_name('mouse665-windows-retained-631-acceptance.py'))
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)


def clock(wall, origin):
    return {'wallAt': wall, 'performanceBefore': wall-origin, 'performanceAfter': wall-origin+.1, 'timeOrigin': origin}


def fixture():
    facts = {'pid': 55, 'shellWebContentsId': 2, 'shellFrame': {'processId': 17, 'routingId': 8}}
    owner = {'tabId': 'owned', 'index': 0, 'desk': 'desk-1', 'webContentsId': 7,
             'bounds': {'x': 0, 'y': 40, 'width': 400, 'height': 300},
             'visible': True, 'parentVisible': True, 'cachedVisible': True, 'attached': True}
    owner.update(viewBounds=copy.deepcopy(owner['bounds']), parentBounds=None, actualBounds=copy.deepcopy(owner['bounds']))
    stage = {'ownedPageCount': 20, 'startedAt': 0, 'elapsedMs': 1200,
             'beforePages': [{'id': 'owned', 'index': 0, 'desk': 'desk-1', 'webContentsId': 7}],
             'countsBefore': {'capturePage': 7}, 'counts': {'capturePage': 1}}
    request = {'event': 'request', 'to': 1, 'generation': 3, 'performanceNow': 2102, 'clock': clock(10102, 8000)}
    complete = {'event': 'complete', 'to': 1, 'generation': 3, 'performanceNow': 2400, 'clock': clock(10400, 8000)}
    motion = {'enabled': True, 'generation': 3, 'goal': 1, 'phase': 'open', 'clock': clock(10405, 8000),
              'request': request, 'complete': complete}
    record = {'sequence': 1, 'clock': clock(10410, 10000), 'native': copy.deepcopy(owner), 'activeDesk': 'desk-1', 'previewPending': True,
              'capture': {'argumentCount': 2, 'rectangleUndefined': True, 'optionKeys': ['stayAwake', 'stayHidden'], 'stayHidden': True, 'stayAwake': False}}
    nora = {'captureCalls': 1, 'nativeBefore': [owner],
            'beforeMotion': {'enabled': True, 'generation': 2, 'goal': 0, 'phase': 'closed', 'clock': clock(10100, 8000)},
            'beforeObservation': {'start': clock(10098, 10000), 'end': clock(10100, 10000)},
            'opened': {'ui': {'motionEvidence': motion}}, 'remained': {'ui': {'motionEvidence': copy.deepcopy(motion)}},
            'captureLedger': {'schema': 1, 'source': 'actual guest WebContents.capturePage', 'limit': 64, 'dropped': 0, 'closed': True,
                              'pid': 55, 'shellWebContentsId': 2, 'stage': 20, 'countBefore': 7, 'countAfter': 8,
                              'start': clock(10101, 10000), 'end': clock(11061, 10000), 'records': [record]}}
    nora['remained']['ui']['motionEvidence']['clock'] = clock(11060, 8000)
    nora['opened']['observation'] = {'start': clock(10403, 10000), 'end': clock(10406, 10000)}
    nora['remained']['observation'] = {'start': clock(11059, 10000), 'end': clock(11060, 10000)}
    nora['captureLedger']['droppedRequests'] = 0
    nora['captureLedger']['requests'] = [{'schema': 1, 'source': 'actual mouse:desktops previews IPC', 'sequence': 1,
        'pid': 55, 'senderWebContentsId': 2, 'senderMainFrame': True, 'frame': copy.deepcopy(facts['shellFrame']),
        'received': clock(10404, 10000), 'renderer': {'schema': 1, 'enabled': True,
            'current': {'generation': 3, 'goal': 1, 'phase': 'open', 'performanceNow': 2401, 'clock': clock(10401, 8000)},
            'request': copy.deepcopy(request), 'complete': copy.deepcopy(complete)}}]
    record['previewObservation'] = {'requestSequence': 1, 'tabId': owner['tabId'], 'webContentsId': owner['webContentsId']}
    return facts, stage, nora


class RetainedNoraPhase(unittest.TestCase):
    def check(self, value):
        facts, stage, nora = value
        return R.verify_nora_capture_phase(facts, stage, nora, nora['nativeBefore'])

    def test_all50_native_owners_include_hidden_unplaced_geometry_and_still_refuse_their_capture(self):
        value = fixture(); facts, stage, nora = value
        stage['ownedPageCount'] = nora['captureLedger']['stage'] = 50
        original = nora['nativeBefore'][0]
        for index in range(1, 50):
            owner = copy.deepcopy(original)
            owner.update(tabId='owned-' + str(index), index=index, webContentsId=7 + index,
                         visible=index < 4, cachedVisible=index < 4, attached=True)
            if index >= 20:
                owner.update(neverPlaced=True, bounds=None, viewBounds={'x': 0, 'y': 0, 'width': 1000, 'height': 800})
                owner['actualBounds'] = copy.deepcopy(owner['viewBounds'])
            nora['nativeBefore'].append(owner)
            stage['beforePages'].append({'id': owner['tabId'], 'index': index, 'desk': owner['desk'], 'webContentsId': owner['webContentsId']})
        self.check(value)
        self.assertEqual(len(nora['nativeBefore']), 50)
        self.assertEqual(sum(row.get('neverPlaced') is True for row in nora['nativeBefore']), 30)
        mutations = [lambda n: n['nativeBefore'][20].update(visible=True),
                     lambda n: n['nativeBefore'][20].update(cachedVisible=True),
                     lambda n: n['nativeBefore'][20]['actualBounds'].update(width=999),
                     lambda n: n['nativeBefore'][20].update(bounds={'x': 0, 'y': 0, 'width': 1000, 'height': 800}),
                     lambda n: n['nativeBefore'][20].pop('neverPlaced'),
                     lambda n: n['nativeBefore'][0].update(bounds=None),
                     lambda n: n['captureLedger']['records'][0].update(native=copy.deepcopy(n['nativeBefore'][20]))]
        for change in mutations:
            bad = copy.deepcopy(value); change(bad[2])
            with self.subTest(change=change), self.assertRaises(ValueError): self.check(bad)

    def test_geometry_reader_preserves_parent_offsets_and_rejects_unknown_unplaced_scope(self):
        owner = copy.deepcopy(fixture()[2]['nativeBefore'][0])
        owner.update(parentBounds={'x': 8, 'y': 20, 'width': 400, 'height': 300}, viewBounds={'x': -8, 'y': 20, 'width': 400, 'height': 300})
        R.verify_nora_native_geometry(owner, 20)
        for change in (lambda r: r['actualBounds'].update(x=1), lambda r: r['actualBounds'].update(x=False),
                       lambda r: r['bounds'].update(x=False), lambda r: r.update(parentVisible=1),
                       lambda r: r.update(neverPlaced=True, bounds=None, visible=False, cachedVisible=False),
                       lambda r: r.pop('viewBounds')):
            bad = copy.deepcopy(owner); change(bad)
            with self.subTest(change=change), self.assertRaises(ValueError): R.verify_nora_native_geometry(bad, 20)

    def test_complete_native_ledger_accepts_owned_post_animation_thumbnail_and_no_capture(self):
        self.check(fixture())
        facts, stage, nora = fixture()
        nora['captureCalls'] = stage['counts']['capturePage'] = 0
        nora['captureLedger']['countAfter'] = 7
        nora['captureLedger']['records'] = []
        self.check((facts, stage, nora))

    def test_pre_animation_foreign_hidden_or_non_thumbnail_calls_are_refused(self):
        mutations = [lambda r: r.update(clock=clock(10300, 10000)), lambda r: r.update(clock=clock(10399, 10000)),
                     lambda r: r['native'].update(tabId='foreign'), lambda r: r['native'].update(webContentsId=8),
                     lambda r: r['native'].update(desk='desk-2'), lambda r: r.update(activeDesk='desk-2'),
                     lambda r: r['native'].update(visible=False), lambda r: r['native'].update(parentVisible=False),
                     lambda r: r['native'].update(cachedVisible=False), lambda r: r['native'].update(attached=False),
                     lambda r: r.update(previewPending=False), lambda r: r['capture'].update(stayHidden=False),
                     lambda r: r['capture'].update(stayAwake=True), lambda r: r['capture'].update(rectangleUndefined=False),
                     lambda r: r['capture'].update(argumentCount=1), lambda r: r['capture'].update(stayAwake=0)]
        for change in mutations:
            value = fixture(); change(value[2]['captureLedger']['records'][0])
            with self.subTest(change=change), self.assertRaises(ValueError): self.check(value)

    def test_coherently_substituted_native_owner_cannot_replace_the_measured_http_page(self):
        for field, value in [('tabId', 'foreign'), ('webContentsId', 9), ('index', 1), ('desk', 'desk-2')]:
            data = fixture(); nora = data[2]
            nora['nativeBefore'][0][field] = value
            nora['captureLedger']['records'][0]['native'][field] = value
            if field in ('tabId', 'webContentsId'): nora['captureLedger']['records'][0]['previewObservation'][field] = value
            if field == 'desk': nora['captureLedger']['records'][0]['activeDesk'] = value
            with self.subTest(field=field), self.assertRaises(ValueError): self.check(data)

    def test_missing_truncated_reordered_or_wrong_owner_ledgers_are_refused(self):
        mutations = [lambda n: n.pop('captureLedger'), lambda n: n['captureLedger']['records'].clear(),
                     lambda n: n['captureLedger'].update(countBefore=6), lambda n: n['captureLedger'].update(countAfter=9),
                     lambda n: n['captureLedger'].update(dropped=1), lambda n: n['captureLedger'].update(closed=False),
                     lambda n: n['captureLedger'].update(pid=56), lambda n: n['captureLedger'].update(shellWebContentsId=3),
                     lambda n: n['captureLedger'].update(stage=50), lambda n: n['captureLedger'].update(limit=128),
                     lambda n: n['captureLedger']['records'][0].update(sequence=2),
                     lambda n: n['captureLedger']['records'][0].update(sequence=True)]
        for change in mutations:
            value = fixture(); change(value[2])
            with self.subTest(change=change), self.assertRaises(ValueError): self.check(value)

    def test_stale_wrong_phase_or_unbound_completion_clock_is_refused(self):
        mutations = [lambda n: n['beforeMotion'].update(generation=3),
                     lambda n: n['opened']['ui']['motionEvidence'].update(phase='opening'),
                     lambda n: n['opened']['ui']['motionEvidence']['complete'].update(to=0),
                     lambda n: n['opened']['ui']['motionEvidence']['request'].update(generation=2),
                     lambda n: n['opened']['ui']['motionEvidence']['complete']['clock'].update(timeOrigin=8001),
                     lambda n: n['opened']['ui']['motionEvidence']['complete']['clock'].update(wallAt=10300),
                     lambda n: n['remained']['ui']['motionEvidence'].update(generation=4),
                     lambda n: n['captureLedger']['records'][0]['clock'].update(performanceBefore=200, performanceAfter=200.1),
                     lambda n: n['captureLedger']['records'][0]['clock'].update(timeOrigin=9999)]
        for change in mutations:
            value = fixture(); change(value[2])
            with self.subTest(change=change), self.assertRaises(ValueError): self.check(value)

    def test_causal_main_read_brackets_accept_the_observed_renderer_wall_offset(self):
        value = fixture(); nora = value[2]
        marker = nora['captureLedger']['requests'][0]['renderer']
        for row in (nora['beforeMotion'], nora['opened']['ui']['motionEvidence'], nora['remained']['ui']['motionEvidence'],
                    {'clock': marker['current']['clock'], 'request': marker['request'], 'complete': marker['complete']}):
            row['clock']['wallAt'] += 50
            for event in ('request', 'complete'):
                if event in row: row[event]['clock']['wallAt'] += 50
        self.assertGreater(nora['beforeMotion']['clock']['wallAt'], nora['captureLedger']['start']['wallAt'] + 2)
        self.assertGreater(nora['remained']['ui']['motionEvidence']['clock']['wallAt'], nora['captureLedger']['end']['wallAt'] + 2)
        self.check(value)
        self.assertLess(nora['captureLedger']['records'][0]['clock']['wallAt'], marker['complete']['clock']['wallAt'])
        nora['captureLedger']['records'][0]['clock'] = clock(10399, 10000)
        with self.assertRaises(ValueError): self.check(value)

    def test_missing_reversed_or_foreign_main_read_brackets_are_refused(self):
        mutations = [lambda n: n.pop('beforeObservation'), lambda n: n['opened'].pop('observation'),
                     lambda n: n['remained'].pop('observation'),
                     lambda n: n['beforeObservation'].update(start=clock(10101, 10000)),
                     lambda n: n['beforeObservation'].update(end=clock(10102, 10000)),
                     lambda n: n['opened']['observation'].update(start=clock(10100, 10000)),
                     lambda n: n['opened']['observation'].update(end=clock(10402, 10000)),
                     lambda n: n['remained']['observation'].update(start=clock(10405, 10000)),
                     lambda n: n['remained']['observation'].update(end=clock(11062, 10000)),
                     lambda n: n['opened']['observation']['end'].update(timeOrigin=9999)]
        for change in mutations:
            value = fixture(); change(value[2])
            with self.subTest(change=change), self.assertRaises(ValueError): self.check(value)

    def test_missing_foreign_stale_or_noncausal_original_preview_ipc_is_refused(self):
        mutations = [lambda n: n['captureLedger'].pop('requests'), lambda n: n['captureLedger'].update(requests=[]),
                     lambda n: n['captureLedger'].update(droppedRequests=1),
                     lambda n: n['captureLedger']['records'][0].pop('previewObservation'),
                     lambda n: n['captureLedger']['records'][0]['previewObservation'].update(requestSequence=2),
                     lambda n: n['captureLedger']['records'][0]['previewObservation'].update(webContentsId=8),
                     lambda n: n['captureLedger']['requests'][0].update(pid=56),
                     lambda n: n['captureLedger']['requests'][0].update(senderWebContentsId=3),
                     lambda n: n['captureLedger']['requests'][0].update(senderMainFrame=False),
                     lambda n: n['captureLedger']['requests'][0]['frame'].update(routingId=9),
                     lambda n: n['captureLedger']['requests'][0]['renderer'].update(complete=None),
                     lambda n: n['captureLedger']['requests'][0]['renderer']['request'].update(generation=2),
                     lambda n: n['captureLedger']['requests'][0]['renderer']['current'].update(phase='opening'),
                     lambda n: n['captureLedger']['requests'][0]['renderer']['current'].update(generation=2),
                     lambda n: n['captureLedger']['requests'][0]['renderer']['current'].update(clock=clock(10399, 8000), performanceNow=2399),
                     lambda n: n['captureLedger']['requests'][0]['renderer']['current'].update(clock=clock(11061, 8000), performanceNow=3061),
                     lambda n: n['captureLedger']['requests'][0]['renderer']['complete']['clock'].update(timeOrigin=8001),
                     lambda n: n['captureLedger']['requests'][0].update(received=clock(10411, 10000))]
        for change in mutations:
            value = fixture(); change(value[2])
            with self.subTest(change=change), self.assertRaises(ValueError): self.check(value)


if __name__ == '__main__':
    unittest.main()
