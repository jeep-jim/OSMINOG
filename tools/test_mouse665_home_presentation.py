"""Version65 must reject the historical held-snapshot Home presentation."""
import importlib.util
import ast
import copy
import math
from pathlib import Path
import unittest


spec = importlib.util.spec_from_file_location('mouse665_home', Path(__file__).with_name('mouse665-macos-core.py'))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)


class LiveHomePresentation(unittest.TestCase):
    def test_live_native_presentation_accepts_only_no_hold_and_no_snapshot(self):
        value = {'kind': 'live-overlay', 'usesLivePages': True, 'holdsNative': False,
                 'heldToken': False, 'backdropImages': 0, 'domSnapshots': 0}
        reader.verify_home_presentation(value)
        mutations = [('kind', 'snapshot'), ('usesLivePages', False), ('usesLivePages', 1),
                     ('holdsNative', True), ('holdsNative', 0), ('heldToken', True),
                     ('backdropImages', 1), ('backdropImages', False), ('domSnapshots', 1),
                     ('domSnapshots', False), ('domSnapshots', '0')]
        for key, changed in mutations:
            with self.subTest(key=key, changed=changed), self.assertRaises((RuntimeError, ValueError)):
                reader.verify_home_presentation({**value, key: changed})
        for missing in value:
            with self.subTest(missing=missing), self.assertRaises((RuntimeError, ValueError)):
                reader.verify_home_presentation({key: item for key, item in value.items() if key != missing})
        with self.assertRaises((RuntimeError, ValueError)):
            reader.verify_home_presentation(None)


def pointer_fixture(retarget=True, kind='room', precapture=False):
    """Synthetic reader control; no installed/native claim."""
    start, finish = {'x': 284, 'y': 351}, {'x': 335, 'y': 485} if kind == 'room' else {'x': 106, 'y': 351}
    source_box = {'x': 252.25, 'y': 339.5, 'width': 64.125, 'height': 22} if precapture else {'x': 200, 'y': 338, 'width': 168, 'height': 26}
    destination_box = {'x': 250, 'y': 450, 'width': 170, 'height': 70} if kind == 'room' else {'x': 40, 'y': 338, 'width': 132, 'height': 26}
    destination_id = 'desk-1' if kind == 'room' else 'destination-tab'
    source_node = {'tab': 'source-tab', 'room': '', 'tag': 'DIV', 'connected': True}
    destination_node = {'tab': '' if kind == 'room' else destination_id, 'room': destination_id if kind == 'room' else '', 'tag': 'SPAN', 'connected': True}
    row = {'from': '.desk-tab-chip[data-tab="source-tab"] .desk-chip-select',
           'to': '[data-desk="desk-1"]' if kind == 'room' else '.desk-tab-chip[data-tab="destination-tab"] .desk-chip-select',
           'source': 'CGEvent', 'pid': 26884, 'zoom': 1, 'contentBounds': {'x': 0, 'y': 30, 'width': 1024, 'height': 678},
           'points': {'a': start, 'b': finish}, 'witness': {'schema': 1, 'installedAt': 1000,
               'source': {'tab': 'source-tab', 'unique': True, 'connected': True, 'bounds': source_box},
               'destination': {'kind': kind, 'id': destination_id, 'unique': True, 'connected': True, 'bounds': destination_box}},
           'readAt': 1100, 'overflow': False, 'captureEvents': [], 'events': [], 'posted': []}
    for index in range(18):
        fraction = min(index, 16) / 16
        point = {axis: math.floor(start[axis] + (finish[axis] - start[axis]) * fraction + .5) for axis in ('x', 'y')}
        row['posted'].append({'x': point['x'], 'y': point['y'] + 30, 'phase': 0 if index == 0 else 2 if index == 17 else 1, 'posted': True})
        if precapture and index == 1:
            continue  # The first native move was coalesced, as in the original failure.
        release = index == 17
        bootstrap = index == (2 if precapture else 1)
        outside = precapture and bootstrap
        target = {'tab': '', 'room': '', 'tag': 'DIV', 'connected': True} if outside else destination_node if release and retarget else source_node
        row['events'].append({'type': 'pointerdown' if index == 0 else 'pointerup' if release else 'pointermove',
            'trusted': True, 'pointerId': 7, 'pointerType': 'mouse', 'isPrimary': True,
            'button': 0 if index in (0, 17) else -1, 'buttons': 0 if release else 1,
            'source': not (outside or release and retarget), 'sourceTab': 'source-tab', 'sourceConnected': True, 'sourceCurrent': True,
            'captured': index > 0 and not bootstrap and not (release and retarget), 'target': copy.deepcopy(target),
            'hit': copy.deepcopy(target if outside else destination_node), **point, 'at': 1001 + index,
            'destination': {'kind': kind, 'id': destination_id, 'unique': True, 'connected': True, 'enabled': True,
                            'visible': True, 'bounds': copy.deepcopy(destination_box), 'hit': True, 'target': release and retarget}})
    row['captureEvents'] = [
        {'type': 'gotpointercapture', 'trusted': True, 'pointerId': 7, 'source': True,
         'sourceConnected': True, 'captured': True, 'at': 1003 if precapture else 1002},
        {'type': 'lostpointercapture', 'trusted': True, 'pointerId': 7, 'source': True,
         'sourceConnected': True, 'captured': False, 'at': 1018 if retarget else 1019},
    ]
    return row


class HomePointerWitness(unittest.TestCase):
    def test_captured_and_destination_release_with_independent_current_hit(self):
        for kind in ('room', 'tab'):
            for retarget in (True, False):
                with self.subTest(kind=kind, retarget=retarget):
                    row = pointer_fixture(retarget, kind)
                    reader.verify_home_drag(row, 26884)
                    self.assertEqual(any(event['type'] == 'pointerup' and event['trusted'] and event['source'] for event in row['events']), not retarget)

    def test_exact_pointer_target_geometry_and_button_negatives(self):
        changes = [
            (('events', -1, 'pointerId'), 8), (('events', -1, 'pointerId'), True),
            (('events', -1, 'trusted'), False), (('events', -1, 'trusted'), 1),
            (('events', 1, 'source'), False), (('events', 1, 'sourceTab'), 'foreign'),
            (('events', -1, 'target', 'room'), 'desk-2'), (('events', -1, 'destination', 'target'), False),
            (('events', -1, 'hit', 'room'), 'desk-2'), (('events', -1, 'destination', 'hit'), False),
            (('events', -1, 'destination', 'unique'), False), (('events', -1, 'destination', 'connected'), False),
            (('events', -1, 'destination', 'bounds', 'x'), 400), (('events', -1, 'x'), 336),
            (('posted', -1, 'x'), 336), (('posted', 0, 'phase'), False),
            (('events', -1, 'button'), 2), (('events', -1, 'buttons'), 1), (('events', -1, 'buttons'), False),
            (('events', -1, 'at'), 1101), (('witness', 'source', 'tab'), 'foreign'),
            (('witness', 'schema'), True), (('overflow',), True),
        ]
        for keys, changed in changes:
            with self.subTest(keys=keys, changed=changed):
                row = pointer_fixture()
                item = row
                for key in keys[:-1]:
                    item = item[key]
                item[keys[-1]] = changed
                with self.assertRaises((RuntimeError, ValueError)):
                    reader.verify_home_drag(row, 26884)

    def test_old_missing_witness_and_duplicate_releases_remain_refused(self):
        row = pointer_fixture()
        row['events'].append(copy.deepcopy(row['events'][-1]))
        with self.assertRaisesRegex(ValueError, 'one native down and release'):
            reader.verify_home_drag(row, 26884)
        row = pointer_fixture()
        for key in ('witness', 'readAt', 'overflow', 'captureEvents'):
            del row[key]
        row['events'] = [{key: event[key] for key in ('type', 'trusted', 'source', 'x', 'y', 'at')} for event in row['events']]
        with self.assertRaisesRegex(ValueError, 'new pointer witness'):
            reader.verify_home_drag(row, 26884)

    def test_precapture_threshold_move_requires_real_subsequent_capture(self):
        row = pointer_fixture(retarget=False, precapture=True)
        first = row['events'][1]
        self.assertFalse(first['source'])
        self.assertFalse(first['captured'])
        self.assertGreaterEqual(first['y'], row['witness']['source']['bounds']['y'] + row['witness']['source']['bounds']['height'])
        reader.verify_home_drag(row, 26884)
        changes = [
            (('captureEvents',), []), (('captureEvents', 0, 'trusted'), False),
            (('captureEvents', 0, 'pointerId'), 8), (('captureEvents', 0, 'pointerId'), True),
            (('captureEvents', 0, 'source'), False), (('captureEvents', 0, 'sourceConnected'), False),
            (('captureEvents', 0, 'captured'), False), (('captureEvents', 0, 'at'), first['at'] - 1),
            (('captureEvents', 0, 'at'), row['events'][2]['at'] + 1),
            (('events', 1, 'trusted'), False), (('events', 1, 'pointerId'), 8),
            (('events', 1, 'sourceCurrent'), False), (('events', 1, 'sourceConnected'), False),
            (('events', 1, 'target', 'connected'), False), (('events', 1, 'target', 'tab'), 'foreign'),
            (('events', 1, 'buttons'), 0), (('events', 2, 'source'), False),
            (('events', 2, 'captured'), False), (('events', -1, 'destination', 'hit'), False),
        ]
        for keys, changed in changes:
            with self.subTest(keys=keys, changed=changed):
                negative = copy.deepcopy(row)
                item = negative
                for key in keys[:-1]:
                    item = item[key]
                item[keys[-1]] = changed
                with self.assertRaises((RuntimeError, ValueError)):
                    reader.verify_home_drag(negative, 26884)
        release = copy.deepcopy(row)
        up = release['events'][-1]
        self.assertTrue(up['captured'])
        up.update(source=False, target=copy.deepcopy(up['hit']))
        up['destination']['target'] = True
        with self.assertRaisesRegex(ValueError, 'Home captured release must target its original owner'):
            reader.verify_home_drag(release, 26884)
        duplicate = copy.deepcopy(row)
        duplicate['captureEvents'].insert(1, copy.deepcopy(duplicate['captureEvents'][0]))
        with self.assertRaisesRegex(ValueError, 'capture transition'):
            reader.verify_home_drag(duplicate, 26884)

    def test_post_release_capture_loss_can_observe_a_removed_chip(self):
        row = pointer_fixture(retarget=False, precapture=True)
        row['captureEvents'][-1].update(source=False, sourceConnected=False)
        self.assertGreater(row['captureEvents'][-1]['at'], row['events'][-1]['at'])
        reader.verify_home_drag(row, 26884)
        # A detached owner while still pressed remains a refusal.
        row['captureEvents'][-1]['at'] = row['events'][-1]['at'] - 1
        with self.assertRaisesRegex(ValueError, 'pressed capture'):
            reader.verify_home_drag(row, 26884)

    def test_existing_full_home_reader_still_requires_transfer_and_unchanged_live_guest(self):
        # Execute the unchanged actual lifecycle block, not a second implementation
        # of its predicates. A valid pointer witness cannot substitute for it.
        function = next(node for node in ast.parse(Path(reader.__file__).read_text()).body if isinstance(node, ast.FunctionDef) and node.name == 'verify_home_overview')
        start = next(index for index, node in enumerate(function.body) if isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Tuple) and [item.id for item in node.targets[0].elts] == ['reorder', 'transfer', 'close'])
        stop = next(index for index, node in enumerate(function.body) if isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name) and node.targets[0].id == 'creation')
        code = compile(ast.Module(body=function.body[start:stop], type_ignores=[]), reader.__file__, 'exec')
        fixture = ['f' + str(index) for index in range(6)]
        layouts = [{'id': 'desk-' + str(index), 'tree': {'id': 'p1'}, 'slots': {}, 'pins': {}, 'order': []} for index in range(1, 6)]
        layout = layouts[-1]
        layout.update(tree={'axis': 'x', 'ratio': .5, 'a': {'id': 'p2'}, 'b': {'id': 'p3'}}, slots={'p2': 'f1', 'p3': 'f2'}, pins={'p2': 'f1'}, order=fixture[1:])
        initial = {'active': 'desk-5', 'ids': fixture[1:], 'members': {key: 'desk-5' for key in fixture[1:]},
                   'pages': [{'id': key, 'webContentsId': index + 10, 'navigationEpoch': 1, 'url': 'https://fixture.test/#' + key, 'timeOrigin': 900} for index, key in enumerate(fixture[1:])], 'layouts': layouts}
        transfer_state = copy.deepcopy(initial)
        transfer_state['members']['f4'] = 'desk-1'
        close_state = copy.deepcopy(transfer_state)
        close_state['ids'].remove('f5')
        del close_state['members']['f5']
        close_state['pages'] = [page for page in close_state['pages'] if page['id'] != 'f5']
        lifecycle = {'reorder': {'before': fixture[3:], 'after': ['f5', 'f3', 'f4'], 'state': copy.deepcopy(initial)},
                     'transfer': {'id': 'f4', 'to': 'desk-1', 'order': ['f5', 'f3'], 'state': transfer_state},
                     'close': {'id': 'f5', 'destroyed': True, 'order': ['f3'], 'state': close_state}}
        state = {'lifecycle': lifecycle, 'fixture': fixture, 'initial': initial, 'layout': layout, 'room': 'desk-5'}
        exec(code, {**vars(reader), **copy.deepcopy(state)})
        mutations = [lambda value: value['lifecycle'].pop('transfer'),
                     lambda value: value['lifecycle']['transfer']['state']['members'].__setitem__('f4', 'desk-5'),
                     lambda value: value['lifecycle']['transfer']['state']['pages'][0].__setitem__('navigationEpoch', 2),
                     lambda value: value['lifecycle']['transfer']['state']['pages'][0].__setitem__('webContentsId', 999)]
        for mutate in mutations:
            changed = copy.deepcopy(state)
            mutate(changed)
            with self.assertRaises(ValueError):
                exec(code, {**vars(reader), **changed})


if __name__ == '__main__':
    unittest.main()
