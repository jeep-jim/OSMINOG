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
    facts = {'pid': 55, 'shellWebContentsId': 2}
    owner = {'tabId': 'owned', 'index': 0, 'desk': 'desk-1', 'webContentsId': 7,
             'bounds': {'x': 0, 'y': 40, 'width': 400, 'height': 300},
             'visible': True, 'parentVisible': True, 'cachedVisible': True, 'attached': True}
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
            'opened': {'ui': {'motionEvidence': motion}}, 'remained': {'ui': {'motionEvidence': copy.deepcopy(motion)}},
            'captureLedger': {'schema': 1, 'source': 'actual guest WebContents.capturePage', 'limit': 64, 'dropped': 0, 'closed': True,
                              'pid': 55, 'shellWebContentsId': 2, 'stage': 20, 'countBefore': 7, 'countAfter': 8,
                              'start': clock(10101, 10000), 'end': clock(11061, 10000), 'records': [record]}}
    nora['remained']['ui']['motionEvidence']['clock'] = clock(11060, 8000)
    return facts, stage, nora


class RetainedNoraPhase(unittest.TestCase):
    def check(self, value):
        facts, stage, nora = value
        return R.verify_nora_capture_phase(facts, stage, nora, nora['nativeBefore'])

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


if __name__ == '__main__':
    unittest.main()
