from pathlib import Path
import hashlib
import json

root = Path('/tmp/mouse65-windows-four-direction-proof')
path = root / 'tools/test_mouse665_windows_owner_evidence.py'
original = path.read_bytes()
assert hashlib.sha256(original).hexdigest() == '1255b1c8401e3758fd2305fd698e41239162fbac807eba15b62b40789b21d09d'
text = original.decode()
start = text.index('    def post_input(at, page, layout, dx):\n', text.index('def single_grid_ledger():'))
end = text.index('\n\n\nclass SingleGridGestureContracts', start)
replacement = '''    def post_input(at, page, layout, dx, dy=0):
        if page is not None:
            selected = next(row for row in layout['pages'] if row['tabId'] == page['id']); local = {'x': selected['bounds']['width']-94, 'y': 200}
            selector, tab, wc, offset = '#gesture-pad', page['id'], page['webContentsId'], selected['actualBounds']
        else:
            local = {'x': 40, 'y': 25}; selector, tab, wc, offset = '#desktops-button', None, 5, {'x': 0, 'y': 0}
        target = {'selector': selector, 'tabId': tab, 'webContentsId': wc, 'contentBounds': copy.deepcopy(content),
                  'viewOffset': copy.deepcopy(offset), 'zoom': 1, 'clientPoint': local,
                  'point': {axis: content[axis]+offset[axis]+local[axis] for axis in ('x', 'y')}}
        owner = {'schema': 1, 'pid': 55, 'hwnd': '12', 'clientBounds': copy.deepcopy(content)}
        observation = {'schema': 1, 'source': 'User32 client geometry and bounded Z-order', 'state': {'hwnd': '12', 'pid': 55, 'foreground': '12', 'visible': True,
                         'minimized': False, 'cloaked': False, 'cloakedHresult': 0, 'clientBounds': copy.deepcopy(content)}, 'dpiAwareness': 'PER_MONITOR_AWARE_V2',
                       'ownershipChecks': 2, 'elapsedMs': 1, 'zOrder': {'limit': 512, 'above': 0, 'visibleAbove': 0, 'cloakedAbove': 0, 'overlapping': 0, 'reachedOwner': True}}
        action = {'action': 'wheel', 'source': 'User32', 'pid': 55, **copy.deepcopy(target), 'deltaX': dx, 'deltaY': dy, 'phaseSource': 'none', 'physical': False,
                  'at': at, 'posted': True, 'observedAt': at+2, 'nativeReceipt': {'schema': 1, 'source': 'User32 SendInput mouse wheel', 'physical': False,
                  'phaseSource': 'none', 'request': {'schema': 1, 'owner': owner, 'point': copy.deepcopy(target['point']), 'deltaX': dx, 'deltaY': dy},
                  'sent': 1, 'cursor': copy.deepcopy(target['point']), 'postedAt': at, 'completedAt': at+1,
                  'observations': {key: copy.deepcopy(observation) for key in ('before', 'beforePost', 'after')}}}
        position = len(facts['nativeInputs']); facts['nativeInputs'].append(action); return position, target

    def ack(at, page, count, dx=None, dy=0):
        event = {'at': at+1, 'trusted': True, 'target': 'gesture-pad' if page is not None else 'desktops-button', 'deltaX': dx, 'deltaY': dy, 'deltaMode': 0}
        if page is None: event.update(clientX=40, clientY=25)
        return {'at': at+2, 'tabId': page['id'] if page is not None else None, 'webContentsId': page['webContentsId'] if page is not None else 5,
                'identity': page['identity'] if page is not None else 'shell:5', 'timeOrigin': page['timeOrigin'] if page is not None else 1000,
                'start': count, 'count': count+(dx is not None), 'events': [] if dx is None else [event]}

    def pre_input(at, room, layout, target):
        value = {'at': at-2, 'target': copy.deepcopy(target), 'native': layout, 'retention': native_map(at-1, room)}
        if target['tabId'] is None:
            value['control'] = {'at': at-1, 'source': 'actual shell DOM hit test', 'selector': '#desktops-button', 'webContentsId': 5,
                    'timeOrigin': 1000, 'point': copy.deepcopy(target['clientPoint']), 'bounds': {'x': 20, 'y': 10, 'width': 60, 'height': 30},
                    'enabled': True, 'visible': True, 'hitOwned': True}
        return value

    proof = facts['singleViewReturns'] = {'schema': 1, 'scope': {'platform': 'win32', 'version': '6.0.65', 'pid': 55, 'shellWebContentsId': 5},
                'phaseSource': 'wheel-quiet', 'physicalReleaseObserved': False, 'quietMs': 280, 'complete': True, 'inputBegin': 0,
                'controlOwner': {'webContentsId': 5, 'identity': 'shell:5', 'timeOrigin': 1000}, 'controlObserverRemoved': True,
                'before': native_map(10005, facts['rooms'][0]), 'cases': []}
    # Explicit modeled input cases. The Node bridge runs the real four-direction
    # recognizer, main request and renderer return; these rows are not OS facts.
    specs = [('left', 'x', 'page', 'left', 0), ('right', 'x', 'page', 'right', 1),
             ('up', 'y', 'control', 'right', 1), ('down', 'y', 'control', 'left', 0)]
    control_count = 0
    for case_index, (input_direction, axis, surface, direction, room_index) in enumerate(specs):
        start = 11000+4000*case_index; room = facts['rooms'][room_index]; page = facts['initialPages'][4*room_index]
        input_page = page if surface == 'page' else None; delta = 12 if direction == 'left' else -12
        dx, dy = (delta, 0) if axis == 'x' else (0, delta); cal_dx, cal_dy = (2, 0) if axis == 'x' else (0, 2)
        count_before = 0 if surface == 'page' else control_count; commit_post = 9 if axis == 'x' else 5
        request_at = start+500+80*commit_post+2
        result = {'id': 'single-'+str(case_index), 'from': room, 'to': room, 'completed': False, 'returnedToGrid': True}
        packet = {'id': result['id'], 'source': 'trusted-wheel', 'surface': surface, 'direction': direction, 'from': room, 'to': room,
                  'tabId': page['id'] if surface == 'page' else '', 'classicTabId': page['id'], 'returnToGrid': True,
                  'gesture': {'direction': direction, 'axis': axis, 'count': commit_post+1, 'distance': 12*(commit_post+1), 'startedAt': start+501}}
        calibration_index, calibration_target = post_input(start+20, input_page, native(room), cal_dx, cal_dy)
        row = {'inputDirection': input_direction, 'axis': axis, 'surface': surface, 'direction': direction,
               'originRoom': room, 'adjacentRoom': facts['rooms'][1-room_index], 'classicTabId': page['id'], 'startedAt': start,
               'completedAt': start+2380, 'stage': 'complete', 'complete': True,
               'calibration': {'inputIndex': calibration_index, 'target': calibration_target, 'preInput': pre_input(start+20, room, native(room), calibration_target),
                               'beforeCount': count_before, 'ack': ack(start+20, input_page, count_before, cal_dx, cal_dy), 'quiet': ui(start+400, room)},
               'baseline': snapshot(start+420, room), 'before': snapshot(start+450, room, page['id']),
               'entry': {'requestedAt': start+431, 'shown': True, 'context': {'startedAt': start+432, 'accepted': True, 'completedAt': start+433}, 'native': native(room, page['id'])},
               'requestsStart': case_index, 'requestsEnd': case_index+1, 'request': copy.deepcopy(packet), 'posts': []}
        facts['swipeRequests'].append({'at': request_at, 'packet': packet})
        row['returned'] = snapshot(request_at+2, room, result=result); row['returned']['complete'] = True
        for n in range(20):
            at = start+500+80*n; prior_classic = page['id'] if n <= commit_post else ''; current_classic = page['id'] if n < commit_post else ''
            layout = native(room, prior_classic); position, target = post_input(at, input_page, layout, dx, dy)
            post = {'index': position, 'target': target, 'ack': ack(at, input_page, count_before+n+1, dx, dy), 'retention': native_map(at-4, room),
                    'preInput': pre_input(at, room, layout, target),
                    'state': ui(at+3, room, current_classic, result if n >= commit_post else None), 'native': native(room, current_classic),
                    'bankActive': room, 'requestsEnd': case_index+(n >= commit_post)}
            if n > commit_post: post['afterReturn'] = True
            row['posts'].append(post)
        row['streamStoppedAt'] = start+2024; row['quiet'] = {'ack': ack(start+2350, input_page, count_before+21), 'observedAt': start+2353}
        row['after'] = snapshot(start+2360, room, result=result); proof['cases'].append(row)
        if surface == 'control': control_count += 21
    proof['after'] = native_map(25400, facts['rooms'][0]); proof['observerReset'] = {'at': 25420, 'tabId': facts['initialPages'][0]['id'], 'before': 21, 'after': 0}; proof['completedAt'] = 25430
    proof['inputEnd'] = len(facts['nativeInputs'])
    # Model only the retained input floor and its actual first calibration.
    # The old complete Nora/PNG/quiet suite is not fabricated by this fixture.
    suffix_start = len(facts['nativeInputs']); old_page = facts['initialPages'][0]
    for index in range(25): post_input(26020 + 80 * index, old_page, native(facts['rooms'][0]), 2 if index == 0 else 12)
    facts['pageGesture'] = {'inputBegin': suffix_start, 'before': {'ui': {'at': 26000}}, 'calibrationInput': copy.deepcopy(facts['nativeInputs'][suffix_start])}
    for sequence, value in enumerate(sorted(observations, key=lambda value: value['at'])): value['sequence'] = sequence
    return facts


def single_grid_partition_ledger():
    """Modeled complete input allocation, not the Nora/PNG/full verifier proof."""
    facts = single_grid_ledger(); prefix = facts['singleViewReturns']['inputEnd']
    template = copy.deepcopy(facts['nativeInputs'][prefix]); del facts['nativeInputs'][prefix:]
    labels = ['page:calibration', 'page:first'] + ['page:cadence:'+str(index) for index in range(20)]
    labels += ['nora:open', 'nora:close', 'nora-wheel:open', 'nora-wheel:calibration', 'nora-wheel:input', 'nora-wheel:close', 'lock:wheel', 'privacy:open']
    old = []
    for index, label in enumerate(labels):
        action = copy.deepcopy(template); at = 26020+80*index
        action.update(at=at, observedAt=at+2)
        shell = label.startswith('nora:') or label.startswith('nora-wheel:') or label == 'privacy:open'
        wheel = label.startswith('page:') or label in ('nora-wheel:calibration', 'nora-wheel:input', 'lock:wheel')
        if shell:
            selector = '#desks-close' if label.endswith(':close') else '#desktop-tray .desktop-list' if wheel else '#desktops-button'
            action.update(tabId=None, webContentsId=5, selector=selector, viewOffset={'x': 0, 'y': 0}, clientPoint={'x': 40, 'y': 25}, point={'x': 50, 'y': 45})
        if wheel:
            delta = 2 if label.endswith(':calibration') else 12
            action.update(deltaX=0 if shell else delta, deltaY=delta if shell else 0)
            receipt = action['nativeReceipt']; receipt.update(postedAt=at, completedAt=at+1, cursor=copy.deepcopy(action['point']))
            receipt['request'].update(point=copy.deepcopy(action['point']), deltaX=action['deltaX'], deltaY=action['deltaY'])
        else:
            for key in ('deltaX', 'deltaY', 'physical', 'phaseSource', 'nativeReceipt'): del action[key]
            action.update(action='click', events=[{'type': 'click', 'trusted': True, 'matches': True, 'selector': action['selector'], 'at': at+1, 'x': 40, 'y': 25}])
        facts['nativeInputs'].append(action); old.append(copy.deepcopy(action))
    facts['pageGesture'].update(calibrationInput=old[0], small=old[1], cadence=old[2:22])
    facts['nora'] = {'click': old[22], 'close': old[23]}
    facts['noraWheel'] = {'open': old[24], 'calibrationInput': old[25], 'input': old[26], 'close': old[27]}
    facts['lock'] = {'inputIndex': prefix+28, 'input': old[28]}
    facts['privacy'] = {'inputIndex': prefix+29, 'open': old[29]}
    prefix_labels = []
    for row in facts['singleViewReturns']['cases']:
        prefix_labels += [row['inputDirection']+':calibration'] + [row['inputDirection']+':post:'+str(index) for index in range(len(row['posts']))]
    facts['inputPartition'] = {'schema': 1, 'complete': True, 'begin': 0, 'singleViewEnd': prefix, 'legacyBegin': prefix,
                              'end': len(facts['nativeInputs']), 'rows': [{'label': label, 'index': index} for index, label in enumerate(prefix_labels+labels)]}
    return facts'''
text = text[:start] + replacement + text[end:]

def replace_once(old, new):
    global text
    assert text.count(old) == 1, old
    text = text.replace(old, new, 1)

replace_once("((0, 10500), (21, 14000), (42, 17700))", "((0, 10500), (21, 14000), (42, 18500), (63, 22500), (84, 25700))")
replace_once("((0, 10500), (1, 14000), (2, 17700))", "((0, 10500), (1, 14000), (2, 18500), (3, 22500), (4, 25700))")
replace_once('def test_single_grid_complete_two_direction_native_ledger_and_old_grid_counterexample(self):', 'def test_single_grid_complete_four_direction_native_ledger_and_old_grid_counterexample(self):')
replace_once("        post['target'] = {key: copy.deepcopy(action[key]) for key in post['target']}\n", "        post['target'] = {key: copy.deepcopy(action[key]) for key in post['target']}\n        post['preInput']['target'] = copy.deepcopy(post['target'])\n")
new_tests = '''
    def test_single_grid_control_axes_shell_hit_and_event_owner_refusals(self):
        facts = single_grid_ledger(); self.checked(facts)
        self.assertEqual([(row['inputDirection'], row['surface'], row['axis'], row['direction'], row['originRoom']) for row in facts['singleViewReturns']['cases']],
                         [('left', 'page', 'x', 'left', 'desk-1'), ('right', 'page', 'x', 'right', 'desk-2'),
                          ('up', 'control', 'y', 'right', 'desk-2'), ('down', 'control', 'y', 'left', 'desk-1')])
        for change in (
            lambda f: f['singleViewReturns']['cases'].__delitem__(slice(2, None)),
            lambda f: f['singleViewReturns']['controlOwner'].update(webContentsId=5.0),
            lambda f: f['singleViewReturns']['controlOwner'].update(identity='shell:101'),
            lambda f: f['singleViewReturns']['controlOwner'].update(timeOrigin=1000.0),
            lambda f: f['singleViewReturns'].update(controlObserverRemoved=False),
            lambda f: f['singleViewReturns'].update(controlObserverRemovalError={'message': 'original cleanup failed'}),
        ):
            bad = copy.deepcopy(facts); change(bad)
            with self.assertRaises(ValueError): self.checked(bad)
        for case_index in (2, 3):
            for change in (
                lambda row: row.update(axis='x'), lambda row: row.update(surface='page'),
                lambda row: row.update(direction='left' if row['direction'] == 'right' else 'right'),
                lambda row: row['calibration'].update(beforeCount=row['calibration']['beforeCount']+1),
                lambda row: row['calibration']['preInput']['control'].update(hitOwned=False),
                lambda row: row['calibration']['preInput']['control'].update(enabled=False),
                lambda row: row['posts'][0]['preInput']['control'].update(visible=False),
                lambda row: row['posts'][0]['preInput']['control'].update(webContentsId=101),
                lambda row: row['posts'][0]['preInput']['control'].update(timeOrigin=1000.0),
                lambda row: row['posts'][0]['preInput']['control']['point'].update(x=41),
                lambda row: row['posts'][0]['preInput']['control']['bounds'].update(x=41),
                lambda row: row['posts'][0]['preInput']['control'].update(at=row['posts'][0]['preInput']['at']-1),
                lambda row: row['posts'][0]['ack'].pop('tabId'),
                lambda row: row['posts'][0]['ack'].update(webContentsId=101),
                lambda row: row['posts'][0]['ack'].update(timeOrigin=1000.0),
                lambda row: row['posts'][0]['ack']['events'][0].update(target='gesture-pad'),
                lambda row: row['posts'][0]['ack']['events'][0].update(deltaX=12),
                lambda row: row['posts'][0]['ack']['events'][0].update(clientX=43),
                lambda row: row['quiet']['ack'].pop('tabId'),
            ):
                bad = copy.deepcopy(facts); change(bad['singleViewReturns']['cases'][case_index])
                with self.subTest(case=case_index, change=change), self.assertRaises(ValueError): self.checked(bad)
            # A valid generic owned shell post is insufficient: the selected
            # actual control's WC/selector and pre-post hit must also agree.
            bad = copy.deepcopy(facts); row = bad['singleViewReturns']['cases'][case_index]; post = row['posts'][0]
            action = bad['nativeInputs'][post['index']]; action.update(selector='#desks-close', webContentsId=6)
            post['target'] = {key: copy.deepcopy(action[key]) for key in post['target']}; post['preInput']['target'] = copy.deepcopy(post['target'])
            self.reader.inputs(bad)
            with self.assertRaisesRegex(ValueError, 'actual shell owner'): self.checked(bad)
            bad = copy.deepcopy(facts); row = bad['singleViewReturns']['cases'][case_index]; packet = bad['swipeRequests'][case_index]['packet']
            packet.update(tabId=row['classicTabId']); row['request'] = copy.deepcopy(packet)
            with self.assertRaisesRegex(ValueError, 'main request'): self.checked(bad)

    def test_single_grid_complete_partition_preserves_every_old_scenario_input(self):
        facts = single_grid_partition_ledger(); self.checked(facts)
        result = self.reader.complete_input_partition(facts, self.reader.inputs(facts))
        self.assertIs(result, facts['inputPartition']); self.assertEqual(len(result['rows']), len(facts['nativeInputs']))
        self.assertEqual(len(facts['pageGesture']['cadence']), 20)
        self.assertEqual(result['rows'][-8:], [{'label': label, 'index': facts['singleViewReturns']['inputEnd']+22+index} for index, label in enumerate(
            ['nora:open', 'nora:close', 'nora-wheel:open', 'nora-wheel:calibration', 'nora-wheel:input', 'nora-wheel:close', 'lock:wheel', 'privacy:open'])])

        def checked(value):
            self.checked(value)
            return self.reader.complete_input_partition(value, self.reader.inputs(value))

        def extra_owned(value, position):
            # Preserve the original scenario receipts while inserting an
            # otherwise valid owned User32 wheel and consistently shifting the
            # declared allocation. A broader cap cannot identify this gap.
            action = copy.deepcopy(value['nativeInputs'][value['singleViewReturns']['inputEnd']])
            at = value['nativeInputs'][position-1]['observedAt']+10
            action.update(at=at, observedAt=at+2)
            action['nativeReceipt'].update(postedAt=at, completedAt=at+1)
            value['nativeInputs'].insert(position, action)
            partition = value['inputPartition']; partition['end'] += 1
            partition['rows'].insert(position, {'label': 'unclaimed-owned-wheel', 'index': position})
            for index, row in enumerate(partition['rows']): row['index'] = index
            for key in ('lock', 'privacy'):
                if value[key]['inputIndex'] >= position: value[key]['inputIndex'] += 1

        prefix = facts['singleViewReturns']['inputEnd']
        for position in (prefix, prefix+22, prefix+25, len(facts['nativeInputs'])):
            bad = copy.deepcopy(facts); extra_owned(bad, position); self.reader.inputs(bad)
            with self.subTest(unclaimed=position), self.assertRaises(ValueError): checked(bad)
        for change in (
            lambda f: f.pop('inputPartition'),
            lambda f: f['inputPartition'].update(complete=1),
            lambda f: f['inputPartition']['rows'][0].update(index=False),
            lambda f: f['pageGesture'].update(inputBegin=float(prefix)),
            lambda f: f['nora'].update(close=copy.deepcopy(f['nora']['click'])),
            lambda f: f['pageGesture']['cadence'].pop(),
            lambda f: f['noraWheel'].update(calibrationInput=copy.deepcopy(f['noraWheel']['input'])),
            lambda f: f['lock'].update(inputIndex=float(f['lock']['inputIndex'])),
            lambda f: f['privacy'].pop('open'),
            lambda f: f['inputPartition']['rows'][-1].update(label='not-the-private-open'),
        ):
            bad = copy.deepcopy(facts); change(bad)
            with self.subTest(change=change), self.assertRaises(ValueError): checked(bad)

'''
replace_once("\n\nif __name__ == '__main__': unittest.main()\n", '\n'+new_tests+"\nif __name__ == '__main__': unittest.main()\n")
path.write_text(text, encoding='utf-8')
print(json.dumps({'path':str(path),'before':{'bytes':len(original),'sha256':hashlib.sha256(original).hexdigest()},
                  'after':{'bytes':len(text.encode()),'sha256':hashlib.sha256(text.encode()).hexdigest()},'testsExecuted':False}))
