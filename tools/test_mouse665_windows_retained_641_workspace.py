"""Synthetic refusal regressions only; these are not installed/native proof."""
import copy
import base64
import gzip
import hashlib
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


# Exact three completed native rows from the original Source5 report, SHA256
# b496d1193b0c60913b5136935c64bf036d7a82b4653f2bb8a309bb64c782e1d6.
# No failed new-tab row existed there. Retention snapshots below are unit data.
SOURCE5_PRIOR_NATIVE = [{'id': 'd59e7f43-6d61-41f2-80d6-b8b0059f43fc', 'webContentsId': 5, 'url': 'http://localhost:59144/page/3/', 'bounds': {'x': 0, 'y': 74, 'width': 1200, 'height': 712}, 'visible': True, 'attached': True}, {'id': '9e841c78-567c-4859-bb21-d23f23f7da53', 'webContentsId': 6, 'url': 'http://localhost:59144/page/2/', 'bounds': {'x': 0, 'y': 74, 'width': 1200, 'height': 712}, 'visible': True, 'attached': True}, {'id': '95f17b50-c67b-41fd-be44-4289dbe6e6b0', 'webContentsId': 7, 'url': 'http://localhost:59144/page/5/', 'bounds': {'x': 0, 'y': 74, 'width': 1200, 'height': 712}, 'visible': True, 'attached': True}]


# Exact pre-change b360 independent reader function for the bounded counterexample.
OLD_641_READER_GZIP = 'H4sIAAAAAAACA51WS4/bOAy+91cI7UEx6hTYB3qYbg6zBRaY2xwGWBSGMVAsJiOMLBmSnDQt+t9LUX7Hsx1sLrFJiiK/jw9LOLATOHW4PFZaeK+qRwehdWbj7DlnyqighM5Zo0U4WFfjk5JR3rTBZzdvGP7UgaHxhyOEDX9WRvKM7XaMGzhvg9hzJowczpPmrMwfv/N0OP5QWUENJrDd6AmPP4j9fa/iOfv+IxuOoC92dDEUb0Tjn2zAmNgmRl3wPaAaeJmPnpPPTkGuspwlax9EWDMWhwCus83GYPvbn+GSMxuewKWbeXAQXaf/6J17bYOPovRAskYZA/JeGCANvnYKCf452OZORvH4kuWzm1d+GGkV1Inu7p7IYccngph8du9JWVtJB04KznyZXvwZALnBHGNyEWhicUh3AD1Ko7pA0zKS22sKskVU+zqYsKw8M3h2b1s8HSzDqFuhmREndRRBWcP4e/Q3sh2cMF6RZsc+397ffr57+PJhlG4G36vkFx2XKBvKq0dqvIQyHn0WnM5LXsZ4H1wLfSFPi8SBb3VIFT+eXXDGrZPKCHfBO84sYlG3HvOH5E1GRBEtBl+VD8ocWTjbbYMlguHamo8hptwelfQ5o5TiI0KyCAqFfycUsnxFd0tgLBJXHisxCFPBZnqLxogySlxoPTU6YecFl1QnaohTTGM8m80xiHYazMQ5YRZFHuOaiJPPKFxhtYgJ8DJjf+3Y4tz1fdTeHdElldwswpTWCCN6tC4gFqPJ+2Lmo8yumDX6Qtx1NXzNtLhEooWUQLV+1HaPdjXUe3D+STUTIioNwrTNNaGdYjEDibdO1dtZD/Kum8Dz9GOyM+OxEqLxhPSXUrRnnFzLxBzU9oTi/YUd1FfcHNDfMknMixoe45hYzudZQNGgm7erORbJokzWNMHSpiExJRg5XrWeDcMXSnOBDqKPzUxjuiizoVq7lZjFSY+g4L6DBky0ZlpcbBuYrwBLQFkK3jMVPKLkA6aME9SpIxaI7sHi85VmNW60iDAW6jfVbIb9OyQ1iatcjG1CuRFH2PRuRue0sHG1V6CakFggUTcnr3c7tjdoqDDqHX/Xr/LkD7SHmzlDV9u67zb6iuCtcYCXQKxA4mE66ythEm1C1exqWbymiqZrPJkvTIcVT2/pAydO9uxTH9C13dqa6CHBDuWFFEFs8VNG2vPubY1M1eobvC35S99DWplnTuAx/i7FsA12S1X65n9xlL10LHm/ey3B/UPyR4QugPpFy61az1sOq+Djn78N/CdjJlXnIPUHjRlyPQ+l37Xpgn8J8xTId/yC8Wqvgd/QjsZreiokiv4RCPeP8eOnv3ewwYZkTxjEZIQbESln5+6WMZDY/UMwr5kPQ7PTB1TsTI8Ze9E0IHAYdL7/s+9TFaz3/Fq//wRy0NR60AsAAA=='
OLD_641_READER_SHA256 = '1564c6a95963e2f77488bb521fd02018934371aacc6ab63134e18363adf92b65'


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

        initial = [F.identity('a'), {**F.identity('b'), 'webContentsId': 72}]
        prior = copy.deepcopy(SOURCE5_PRIOR_NATIVE)
        inputs = [{**F.receipt(selector), 'source': 'User32', 'at': at} for selector, at in (('#new-tab', 1000), ('#return-to-grid', 1200))]
        placement = {'before': before, 'after': after, 'result': {'placed': True, 'pane': 'p3'},
                     'idsBefore': ['a', 'b', 'other-room', 'outside'], 'idsAfter': ['a', 'b', 'new', 'other-room', 'outside'],
                     'cleanup': {'closedId': 'new', 'idsAfter': ['a', 'b', 'other-room', 'outside'], 'grid': grid(before), 'identities': copy.deepcopy(initial)}}
        row = {'kind': 'new-tab', 'active': 'new', 'before': grid(before), 'state': grid(after),
               'returned': {**grid(after), 'mode': 'grid', 'classicTabId': ''}, 'returnedWindow': {'visible': True, 'minimized': False},
               'input': inputs[0], 'returnInput': inputs[1], 'identities': copy.deepcopy(initial), 'newTabPlacement': placement}
        old_ids = sorted(placement['idsBefore'] + [item['id'] for item in prior])
        placement['idsBefore'] = old_ids
        placement['idsAfter'] = sorted(old_ids + ['new'])
        placement['cleanup']['idsAfter'] = old_ids.copy()
        pages = []
        for index, old in enumerate(initial + prior):
            pages.append({'key': old['id'], 'id': old['id'], 'project': 'owned-project',
                          'roomId': 'desk-1' if index < 2 else 'desk-2', 'requestedURL': old['url'],
                          'webContentsId': old['webContentsId'], 'navigationEpoch': old.get('navigationEpoch', 1),
                          'loading': False, 'error': '', 'samePage': True, 'sameWebContents': True,
                          'destroyed': False, 'url': old['url'], 'mainFrameLoading': False})
        pages.sort(key=lambda page: page['key'])
        native = {page['id']: page for page in pages}
        proof = {'schema': 1, 'source': 'browser.tabs + same-snapshot desktop logical state', 'complete': True,
                 'scope': {'platform': 'win32', 'version': '6.0.65', 'pid': 101, 'shellWebContentsId': 99}}
        for revision, (phase, at) in enumerate((('before', 900), ('after', 1100), ('returned', 1300), ('cleanup', 1400)), 1):
            room_ids = ['a', 'b', 'outside'] + (['new'] if phase in ('after', 'returned') else [])
            other_ids = ['other-room'] + [old['id'] for old in prior]
            def logical(ids):
                return [{'id': tab, 'url': native[tab]['url'] if tab in native else 'mouse://start',
                         'internal': tab not in native, 'kind': 'native-page' if tab in native else 'internal-start'} for tab in ids]
            proof[phase] = {'at': at, 'project': 'owned-project', 'nativeCount': len(pages), 'pages': copy.deepcopy(pages),
                            'ids': sorted(room_ids + other_ids),
                            'state': {'desktopId': 'desk-1', 'snapshot': {'epoch': 'owned-epoch', 'revision': revision},
                                      'tabs': [{'id': tab} for tab in room_ids],
                                      'desktops': {'active': 'desk-1', 'items': [
                                          {'id': 'desk-1', 'active': True, 'tabs': logical(room_ids)},
                                          {'id': 'desk-2', 'active': False, 'tabs': logical(other_ids)}]}}}
        placement['nativeRetention'] = proof
        return row, initial, inputs, prior

    def verify(self, data):
        row, initial, inputs, prior = data
        W.verify_classic_return(row, initial, 'win32', 101, inputs, prior)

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

    def test_exact_old_reader_accepts_missing_and_replaced_hidden_native_proof(self):
        raw = gzip.decompress(base64.b64decode(OLD_641_READER_GZIP))
        self.assertEqual(hashlib.sha256(raw).hexdigest(), OLD_641_READER_SHA256)
        namespace = dict(W.__dict__)
        exec(compile(raw, 'exact-b360-classic-reader', 'exec'), namespace)
        old = namespace['verify_classic_return']
        for change in (
            lambda proof: proof.clear(),
            lambda proof: proof['after']['pages'][0].update(samePage=False),
            lambda proof: proof['returned']['pages'][0].update(webContentsId=301),
            lambda proof: proof['cleanup']['pages'].pop(0),
        ):
            data = self.fixture(); change(data[0]['newTabPlacement']['nativeRetention'])
            old(data[0], data[1], 'win32', 101, data[2])
            with self.assertRaises(ValueError): self.verify(data)

    def test_full_native_map_and_original_linked_page_anchors_are_required(self):
        changes = (
            lambda p: p.update(complete=False), lambda p: p.update(schema=True),
            lambda p: p['scope'].update(platform='darwin'), lambda p: p['scope'].update(version='6.0.64'),
            lambda p: p['scope'].update(pid=102), lambda p: p['scope'].update(shellWebContentsId=True),
            lambda p: p['after']['pages'][0].update(samePage=False),
            lambda p: p['after']['pages'][0].update(sameWebContents=False),
            lambda p: p['after']['pages'][0].update(destroyed=True),
            lambda p: p['after']['pages'][0].update(observationError={'message': 'actual getter failed'}),
            lambda p: p['returned']['pages'][0].update(navigationEpoch=2),
            lambda p: p['returned']['pages'][0].update(error='render-process-gone'),
            lambda p: p['after']['pages'][0].update(mainFrameLoading=True),
            lambda p: p['after']['pages'][0].update(url='https://unexpected.test/'),
            lambda p: p['after']['pages'][0].update(requestedURL='https://unexpected.test/'),
            lambda p: p['after']['pages'][0].update(roomId='desk-1'),
            lambda p: p['after']['pages'][0].update(project='different-project'),
            lambda p: p['after']['pages'][0].update(webContentsId=301),
            lambda p: p['after']['pages'][0].update(key='wrong-key'),
            lambda p: p['after']['pages'].pop(0),
            lambda p: p['after']['pages'].append(copy.deepcopy(p['after']['pages'][0])),
            lambda p: p['after']['pages'][0].update(webContentsId=p['after']['pages'][1]['webContentsId']),
            lambda p: p['after']['state']['desktops']['items'][1]['tabs'].pop(0),
            lambda p: p['after']['state']['tabs'].pop(0),
            lambda p: p['after']['state']['snapshot'].update(epoch='different-profile'),
            lambda p: p['after']['state']['snapshot'].update(revision=1),
            lambda p: p['after']['state']['desktops']['items'][0]['tabs'][-1].update(kind='native-page'),
            lambda p: p['cleanup'].update(ids=p['after']['ids']),
            lambda p: p['after'].update(at=999),
            lambda p: p['returned'].update(at=1199),
            lambda p: p['cleanup'].update(at=1299),
        )
        for index, change in enumerate(changes):
            data = self.fixture(); change(data[0]['newTabPlacement']['nativeRetention'])
            with self.subTest(mutation=index), self.assertRaises(ValueError): self.verify(data)
        for change in (lambda data: data[3].pop(), lambda data: data[3][0].update(webContentsId=302),
                       lambda data: data[3][0].update(url='https://another.test/')):
            data = self.fixture(); change(data)
            with self.assertRaises(ValueError): self.verify(data)

    def test_native_numeric_and_boolean_aliases_cannot_replace_exact_types(self):
        for field, value in (('webContentsId', 7.0), ('navigationEpoch', 1.0), ('navigationEpoch', True),
                             ('samePage', 1), ('sameWebContents', 1), ('loading', 0), ('mainFrameLoading', 0), ('destroyed', 0)):
            data = self.fixture(); data[0]['newTabPlacement']['nativeRetention']['after']['pages'][0][field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ValueError): self.verify(data)
        for target, field in ((1, 'webContentsId'), (1, 'navigationEpoch'), (3, 'webContentsId')):
            data = self.fixture(); data[target][0][field] = float(data[target][0][field])
            with self.subTest(anchor=target, field=field), self.assertRaises(ValueError): self.verify(data)
        # The observer has a valid int1; Python's True == 1 must not validate
        # the *earlier* raw anchor when it was replaced by boolean true.
        data = self.fixture(); prior_id = data[3][0]['id']; data[3][0]['webContentsId'] = True
        for phase in ('before', 'after', 'returned', 'cleanup'):
            for page in data[0]['newTabPlacement']['nativeRetention'][phase]['pages']:
                if page['id'] == prior_id: page['webContentsId'] = 1
        with self.assertRaisesRegex(ValueError, 'exact integer'): self.verify(data)

    def test_an_unrelated_project_loading_page_may_finish_only_its_existing_target(self):
        def loading(data):
            proof = data[0]['newTabPlacement']['nativeRetention']
            page = {'key': 'loading-other-project', 'id': 'loading-other-project', 'project': 'other-project', 'roomId': None,
                    'requestedURL': 'http://127.0.0.1:4100/loading/', 'webContentsId': 81, 'navigationEpoch': 3,
                    'loading': True, 'mainFrameLoading': True, 'destroyed': False, 'samePage': True,
                    'sameWebContents': True, 'error': '', 'url': ''}
            for phase in ('before', 'after', 'returned', 'cleanup'):
                current = copy.deepcopy(page)
                if phase != 'before': current.update(loading=False, mainFrameLoading=False, url=page['requestedURL'])
                proof[phase]['pages'].append(current); proof[phase]['pages'].sort(key=lambda row: row['key']); proof[phase]['nativeCount'] += 1
            return proof
        data = self.fixture(); loading(data); self.verify(data)
        for field, value in (('url', 'https://third-target.test/'), ('navigationEpoch', 4), ('error', 'ERR_FAILED')):
            data = self.fixture(); proof = loading(data)
            next(page for page in proof['after']['pages'] if page['key'] == 'loading-other-project')[field] = value
            with self.subTest(field=field), self.assertRaises(ValueError): self.verify(data)
        data = self.fixture(); proof = loading(data)
        next(page for page in proof['returned']['pages'] if page['key'] == 'loading-other-project')['mainFrameLoading'] = True
        with self.assertRaisesRegex(ValueError, 'another old-page navigation'): self.verify(data)


if __name__ == '__main__':
    unittest.main()
