"""Synthetic refusal regressions only; these are not installed/native proof."""
import copy
import importlib.util
from pathlib import Path
import unittest


def module(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name + '.py'))
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


W = module('mouse665-windows-retained-641-workspace-acceptance')
F = module('test_mouse641_workspace')


def fixture():
    # Reuse the independent child-drag timing fixtures so the complete layout
    # reader still checks the existing blank drag, edge carry and header gates.
    value, ledger = F.windows_layout_fixture()
    value['owner'] = {'platform': 'win32', 'version': '6.0.65',
                      'renderer': {'platform': 'win32', 'version': '6.0.65'}}
    pages = [{**F.identity(name), 'index': index, 'webContentsId': 71 + index,
              'url': 'http://127.0.0.1:4100/page/' + str(index) + '/', 'identity': 'owned-' + name}
             for name, index in [('a', 0), ('b', 1), ('c', 4)]]
    two = {'axis': 'x', 'ratio': .5, 'a': {'id': 'p1'}, 'b': {'id': 'p2'}}
    three = {**copy.deepcopy(two), 'b': {'axis': 'x', 'ratio': .5, 'a': {'id': 'p2'}, 'b': {'id': 'p3'}}}
    reordered = {**copy.deepcopy(two), 'b': {'axis': 'x', 'ratio': .5, 'a': {'id': 'p3'}, 'b': {'id': 'p2'}}}

    def state(tree, slots, order, active):
        return {'tree': copy.deepcopy(tree), 'slots': slots, 'pinnedPanes': {}, 'active': active,
                'desktopId': 'desk-1', 'mode': 'grid', 'classicTabId': '', 'returnVisible': False,
                'panes': [{'id': pane, 'view': 'grid'} for pane in order]}

    activation = {**F.receipt('.pane[data-pane="p2"] .pane-address input'), 'source': 'User32'}
    value['fixture'] = {'originDesk': 'desk-1', 'third': copy.deepcopy(pages[2])}
    value['empty'].update(activationInput=activation,
        before=state(two, {'p1': 'a', 'p2': 'b'}, ['p1', 'p2'], 'p2'),
        after=state(three, {'p1': 'a', 'p2': 'b', 'p3': ''}, ['p1', 'p2', 'p3'], 'p3'))
    value['chooser'].update(after=state(three, {'p1': 'a', 'p2': 'b', 'p3': 'c'}, ['p1', 'p2', 'p3'], 'p3'),
                            identity=copy.deepcopy(pages[2]))
    insertion = value['insertion']
    insertion.update(mode='placed-tab-reorder', before=copy.deepcopy(value['chooser']['after']),
                     after=state(reordered, {'p1': 'a', 'p2': 'b', 'p3': 'c'}, ['p1', 'p3', 'p2'], 'p3'),
                     beforeOrder=['a', 'b', 'c'], afterOrder=['a', 'c', 'b'],
                     identitiesBefore=copy.deepcopy(pages), identitiesAfter=copy.deepcopy(pages))
    insertion['whileHeld'].update(affordance=copy.deepcopy(insertion['affordance']), desktopId='desk-1')
    ledger.insert(0, activation)
    for index, row in enumerate(ledger[:4]):
        row['id'] = '12345678-1234-1234-1234-12345678900' + str(index)
        row['at'] = 1000 + index * 100
    return value, ledger, copy.deepcopy(pages[:2])


class WindowsPlacedInsertion(unittest.TestCase):
    def verify(self, data):
        value, ledger, initial = data
        W.verify_layout(value, 'win32', 101, ledger, initial)

    def refused(self, change, pattern=None):
        data = fixture()
        change(*data)
        with self.assertRaisesRegex(ValueError, pattern or 'Mouse651 workspace:'):
            self.verify(data)

    def test_complete_split_choice_and_existing_page_reorder(self):
        self.verify(fixture())

    def test_layout_owner_must_bind_actual_installed_and_renderer_version(self):
        self.refused(lambda v, l, i: v.pop('owner'), 'matching Windows65')
        for key in ('platform', 'version'):
            for value in ('darwin', '6.0.64', '6.0.650', None, True):
                with self.subTest(key=key, value=value):
                    self.refused(lambda v, l, i: v['owner'].update({key: value}), 'matching Windows65')
                    self.refused(lambda v, l, i: v['owner']['renderer'].update({key: value}), 'matching Windows65')

    def test_windows_cannot_relabel_old_unplaced_insertion_as_current_proof(self):
        old, ledger = F.windows_layout_fixture()
        for mode in (None, 'unplaced-tab', 'placed-tab-reorder'):
            with self.subTest(mode=mode):
                old['insertion']['mode'] = mode
                with self.assertRaises(ValueError):
                    W.verify_layout(old, 'win32', 101, ledger, [F.identity('a'), F.identity('b')])
        self.refused(lambda v, l, i: v['insertion'].pop('mode'))

    def test_native_split_must_add_only_the_empty_rightmost_pane(self):
        changes = [
            lambda v: v['empty'].pop('before'),
            lambda v: v['empty']['before'].update(active='p1'),
            lambda v: v['empty']['after'].update(tree=copy.deepcopy(v['empty']['before']['tree'])),
            lambda v: v['empty']['after']['slots'].update(p3='c'),
            lambda v: v['empty']['after']['slots'].update(p1='wrong'),
            lambda v: v['empty']['after']['tree']['b'].update(axis='y'),
            lambda v: v['empty']['after']['tree'].update(ratio=.6),
            lambda v: v['empty']['home'].update(tabs=[{'id': 'other', 'visible': True}]),
        ]
        for index, change in enumerate(changes):
            with self.subTest(mutation=index): self.refused(lambda v, l, i: change(v))

    def test_chooser_cannot_select_another_page_or_reset_the_saved_grid(self):
        changes = [
            lambda v: v['chooser'].update(selectedId='b'),
            lambda v: v['chooser'].update(paneId='p2'),
            lambda v: v['chooser']['after']['slots'].update(p1='c', p3='a'),
            lambda v: v['chooser']['after']['tree'].update(ratio=.6),
            lambda v: v['insertion'].update(before=copy.deepcopy(v['empty']['before']), beforeOrder=['a', 'b']),
            lambda v: v['insertion']['before']['tree'].update(ratio=.6),
            lambda v: v['insertion']['before'].update(desktopId='desk-2'),
            lambda v: v['insertion']['before'].update(active='p1'),
            lambda v: v['insertion']['before'].update(mode='classic', classicTabId='c'),
        ]
        for index, change in enumerate(changes):
            with self.subTest(mutation=index): self.refused(lambda v, l, i: change(v))

    def test_claimed_order_cannot_hide_noop_different_or_duplicate_tree(self):
        changes = [
            lambda v: v['insertion'].update(after=copy.deepcopy(v['insertion']['before'])),
            lambda v: v['insertion'].update(beforeOrder=['a', 'b']),
            lambda v: v['insertion'].update(afterOrder=['a', 'b', 'c']),
            lambda v: v['insertion']['after']['tree']['b']['a'].update(id='p2'),
            lambda v: v['insertion']['after']['slots'].update(p3='b'),
            lambda v: v['insertion']['after']['slots'].update(p4='extra'),
            lambda v: v['insertion']['after']['panes'].reverse(),
            lambda v: v['insertion']['after']['tree'].update(ratio=True),
            lambda v: v['insertion']['after']['tree']['b'].update(axis='y'),
        ]
        for index, change in enumerate(changes):
            with self.subTest(mutation=index): self.refused(lambda v, l, i: change(v))

    def test_all_three_page_identities_remain_bound_to_original_live_pages(self):
        for key in ('identitiesBefore', 'identitiesAfter'):
            for field, changed in [('webContentsId', 999), ('identity', 'replacement'), ('url', 'http://elsewhere/'),
                                   ('navigationEpoch', 99), ('timeOrigin', 0), ('cookie', ''), ('desk', 'desk-2')]:
                for index in range(3):
                    with self.subTest(key=key, field=field, page=index):
                        self.refused(lambda v, l, i: v['insertion'][key][index].update({field: changed}))
            self.refused(lambda v, l, i: v['insertion'][key].pop())
            self.refused(lambda v, l, i: v['insertion'][key].reverse())
        self.refused(lambda v, l, i: v['insertion']['identitiesAfter'][2].update(ticks=9))
        def forged_before_and_after(v, ledger, initial):
            v['insertion']['identitiesBefore'][0]['webContentsId'] = 999
            v['insertion']['identitiesAfter'][0]['webContentsId'] = 999
        self.refused(forged_before_and_after)
        self.refused(lambda v, l, i: i[1].update(webContentsId=i[0]['webContentsId']))

    def test_each_native_action_requires_own_pid_trust_and_original_ledger(self):
        def row(v, index):
            return [v['empty']['activationInput'], v['empty']['input'], v['chooser']['input'], v['insertion']['input']][index]
        for index in range(4):
            for field, changed in [('pid', 999), ('source', 'DOM click'), ('selector', '#different')]:
                with self.subTest(action=index, field=field):
                    self.refused(lambda v, l, i: row(v, index).update({field: changed}))
            self.refused(lambda v, l, i: row(v, index)['events'][0].update(trusted=False))
            self.refused(lambda v, l, i: l.remove(row(v, index)))
        self.refused(lambda v, l, i: v['insertion']['input'].update(released=False))
        self.refused(lambda v, l, i: l.reverse())
        self.refused(lambda v, l, i: l.append(copy.deepcopy(v['chooser']['input'])))
        self.refused(lambda v, l, i: v['insertion']['input'].update(id=v['chooser']['input']['id']))
        self.refused(lambda v, l, i: v['chooser']['input'].update(at=500))

    def test_held_affordance_must_be_the_original_p1_p2_seam(self):
        for field, changed in [('visible', False), ('target', 'p1'), ('neighbor', 'p3'), ('axis', 'y'), ('edge', 'right')]:
            with self.subTest(field=field):
                self.refused(lambda v, l, i: v['insertion']['affordance'].update({field: changed}))
        for field in ('active', 'ghost', 'bodyDragging'):
            self.refused(lambda v, l, i: v['insertion']['whileHeld'].update({field: False}))
        self.refused(lambda v, l, i: v['insertion']['whileHeld'].update(desktopId='desk-2'))
        self.refused(lambda v, l, i: v['insertion']['whileHeld']['affordance'].update(target='p3'))

    def test_later_native_html_drag_and_header_gates_still_run(self):
        self.refused(lambda v, l, i: v['blankDrag']['input']['nativeDrag'].update(ok=False))
        self.refused(lambda v, l, i: v['edgeCarry']['whileHeld'].update(mouseDownAfterCapture=False))
        self.refused(lambda v, l, i: v['headers'][0]['pane']['header'].update(visible=False))

    def test_other_platforms_keep_the_existing_unplaced_route(self):
        for platform, source in [('linux', 'XTest'), ('darwin', 'CGEvent')]:
            value, ledger = F.layout_fixture()
            for row in ledger: row['source'] = source
            with self.subTest(platform=platform): W.verify_layout(value, platform, 101, ledger)


class WindowsClassicNewTab(unittest.TestCase):
    def fixture(self):
        two = {'axis': 'x', 'ratio': .5, 'a': {'id': 'p1'}, 'b': {'id': 'p2'}}
        three = {**copy.deepcopy(two), 'a': {'axis': 'y', 'ratio': .5, 'a': {'id': 'p1'}, 'b': {'id': 'p3'}}}
        before = {'desktopId': 'desk-1', 'epoch': 'owned-epoch', 'tree': two, 'slots': {'p1': 'a', 'p2': 'b'},
                  'pins': {}, 'active': 'p1', 'classic': '', 'ids': ['a', 'b', 'outside'], 'main': ['a', 'b', 'outside'],
                  'placed': ['a', 'b'], 'outside': ['outside'], 'count': 1, 'header': ['a', 'b'], 'view': 'grid',
                  'home': False, 'workspace': {'width': 1200, 'height': 800, 'gap': 6}}
        after = {**copy.deepcopy(before), 'tree': three, 'slots': {'p1': 'a', 'p2': 'b', 'p3': 'new'}, 'active': 'p3',
                 'classic': 'new', 'ids': ['a', 'b', 'new', 'outside'], 'main': ['a', 'b', 'new', 'outside'],
                 'placed': ['a', 'b', 'new'], 'header': ['a', 'b', 'new', 'outside'], 'view': 'classic', 'home': True}

        def grid(value):
            return {**{k: copy.deepcopy(value[k]) for k in ('tree', 'slots', 'active', 'desktopId')},
                    'pinnedPanes': copy.deepcopy(value['pins']), 'classicTabId': value['classic'], 'mode': value['view'],
                    'returnVisible': bool(value['classic']), 'panes': [{'id': 'p0', 'view': 'classic'}] if value['classic'] else [{'id': 'p1', 'view': 'grid'}, {'id': 'p2', 'view': 'grid'}]}

        initial = [F.identity('a'), F.identity('b')]
        inputs = [{**F.receipt(selector), 'source': 'User32'} for selector in ('#new-tab', '#return-to-grid')]
        placement = {'before': before, 'after': after, 'result': {'placed': True, 'pane': 'p3'},
                     'idsBefore': ['a', 'b', 'other-room', 'outside'], 'idsAfter': ['a', 'b', 'new', 'other-room', 'outside'],
                     'cleanup': {'closedId': 'new', 'idsAfter': ['a', 'b', 'other-room', 'outside'], 'grid': grid(before), 'identities': copy.deepcopy(initial)}}
        row = {'kind': 'new-tab', 'active': 'new', 'before': grid(before), 'state': grid(after),
               'returned': {**grid(after), 'mode': 'grid', 'classicTabId': ''}, 'returnedWindow': {'visible': True, 'minimized': False},
               'input': inputs[0], 'returnInput': inputs[1], 'identities': copy.deepcopy(initial), 'newTabPlacement': placement}
        return row, initial, inputs

    def verify(self, data):
        row, initial, inputs = data
        W.verify_classic_return(row, initial, 'win32', 101, inputs)

    def test_actual_third_pane_return_then_exact_owned_cleanup(self):
        data = self.fixture()
        self.verify(data)
        with self.assertRaisesRegex(ValueError, 'changed saved grid'):
            F.W.verify_classic_return(data[0], data[1], 'win32', 101, data[2])

    def test_missing_or_forged_placement_and_fixture_cleanup_are_refused(self):
        mutations = [
            lambda r: r.pop('newTabPlacement'),
            lambda r: r['newTabPlacement']['after'].update(epoch='different-owner'),
            lambda r: r['newTabPlacement']['after']['slots'].update(p1='new'),
            lambda r: r['newTabPlacement']['after'].update(outside=[]),
            lambda r: r['newTabPlacement']['after'].update(header=['a', 'b']),
            lambda r: r['newTabPlacement']['result'].update(pane='p2'),
            lambda r: r['newTabPlacement']['idsAfter'].remove('other-room'),
            lambda r: r['newTabPlacement']['cleanup'].update(closedId='outside'),
            lambda r: r['newTabPlacement']['cleanup']['idsAfter'].remove('other-room'),
            lambda r: r['newTabPlacement']['cleanup']['grid']['slots'].update(p2='outside'),
            lambda r: r['newTabPlacement']['cleanup']['identities'][0].update(webContentsId=999),
            lambda r: r.update(returned=copy.deepcopy(r['before'])),
            lambda r: r['input'].update(selector='#different'),
            lambda r: r['returnInput']['events'][0].update(trusted=False),
        ]
        for index, change in enumerate(mutations):
            data = self.fixture(); change(data[0])
            with self.subTest(mutation=index), self.assertRaises(ValueError): self.verify(data)


if __name__ == '__main__':
    unittest.main()
