from pathlib import Path
import hashlib,subprocess
root=Path('/tmp/mouse65-windows-four-direction-proof')
p=root/'tools/mouse665-windows-gestures-evidence.py'
s=p.read_text()
original=subprocess.check_output(['git','-C',str(root),'show','c270bf3543abe9863277e0d9625c29d5b7b82cf3:tools/mouse665-windows-gestures-evidence.py']).decode()
assert s==original
def once(old,new):
 global s
 assert s.count(old)==1,old
 s=s.replace(old,new)
helper="""def single_target_binding(row, action, target, pre, owner):
    need(isinstance(target, dict) and set(target) == {'selector', 'tabId', 'webContentsId', 'contentBounds', 'viewOffset', 'zoom', 'clientPoint', 'point'}
         and exact_value(target, {key: action[key] for key in target}) and exact_value(pre.get('target'), target),
         'single-grid remeasured target differs from the original native input')
    native = pre.get('native', {})
    need(exact_value(target['contentBounds'], native.get('content')) and native.get('shellLast') is True and native.get('shellVisible') is True,
         'single-grid pre-post geometry lost the actual front shell')
    if row['surface'] == 'page':
        selected = next((value for value in native.get('pages', []) if value.get('tabId') == row['classicTabId']), {})
        need(target['selector'] == '#gesture-pad' and target['tabId'] == row['classicTabId']
             and type(target['webContentsId']) is int and target['webContentsId'] == selected.get('webContentsId')
             and all(selected.get(key) is True for key in ('visible', 'parentVisible', 'cachedVisible', 'attached'))
             and exact_value(target['viewOffset'], selected.get('actualBounds')), 'single-grid actual pre-post native Page bounds differ from the User32 point')
    else:
        control = pre.get('control', {})
        need(row['surface'] == 'control' and target['selector'] == '#desktops-button' and target['tabId'] is None
             and type(target['webContentsId']) is int and target['webContentsId'] == owner['webContentsId']
             and exact_value(target['viewOffset'], {'x': 0, 'y': 0}), 'single-grid control post left its actual shell owner')
        need(control.get('source') == 'actual shell DOM hit test' and control.get('selector') == target['selector']
             and type(control.get('webContentsId')) is int and control['webContentsId'] == owner['webContentsId']
             and exact_value(control.get('timeOrigin'), owner['timeOrigin']) and exact_value(control.get('point'), target['clientPoint'])
             and all(control.get(key) is True for key in ('enabled', 'visible', 'hitOwned')), 'single-grid control lacks its fresh actual button hit and renderer generation')
        bounds = rectangle(control.get('bounds')); point = target['clientPoint']
        need(all(number(point.get(axis)) and bounds[axis] <= point[axis] < bounds[axis] + bounds[extent] for axis, extent in (('x', 'width'), ('y', 'height'))),
             'single-grid control native point is outside the measured button')
        interval(control.get('at'), pre['at'], action['at'], 'actual pre-post control hit observation')


"""
once('def single_view_returns(facts, native_inputs):',helper+'def single_view_returns(facts, native_inputs):')
once("need(isinstance(rows, list) and len(rows) == 2 and [row.get('direction') for row in rows] == ['left', 'right'], 'both accepted horizontal directions are mandatory')",
"""need(isinstance(rows, list) and len(rows) == 4 and [row.get('inputDirection') for row in rows] == ['left', 'right', 'up', 'down'],
         'both page-horizontal and supported control-vertical directions are mandatory')
    control = proof.get('controlOwner', {})
    need(type(control.get('webContentsId')) is int and control['webContentsId'] == scope['shellWebContentsId']
         and control.get('identity') == 'shell:' + str(scope['shellWebContentsId']) and number(control.get('timeOrigin')) and control['timeOrigin'] > 0,
         'single-grid control observer lost its actual shell owner')
    need(proof.get('controlObserverRemoved') is True and 'controlObserverRemovalError' not in proof, 'single-grid diagnostic control observer was not removed')
    control_count = 0""")
once("need(isinstance(requests, list) and 2 <= len(requests) <= 512,", "need(isinstance(requests, list) and 4 <= len(requests) <= 512,")
a=s.index('    def acknowledge(',s.index('def single_view_returns('));b=s.index('    def observed(',a)
s=s[:a]+"""    def acknowledge(ack, action, owner, count, calibration=False):
        need(isinstance(ack, dict) and ack.get('tabId') == owner['id'] and type(ack.get('webContentsId')) is int and ack['webContentsId'] == owner['webContentsId']
             and ack.get('identity') == owner['identity'] and exact_value(ack.get('timeOrigin'), owner['timeOrigin'])
             and type(ack.get('start')) is int and ack['start'] == count and type(ack.get('count')) is int and ack['count'] == count + 1,
             'single-grid trusted event belongs to another live document or counter')
        interval(ack.get('at'), action['at'], facts['completedAt'], 'actual wheel acknowledgement')
        events = ack.get('events'); need(isinstance(events, list) and len(events) == 1, 'single-grid native post did not reach exactly one original target event')
        event = events[0]
        need(event.get('trusted') is True and event.get('target') == event_target and number(event.get(delta_key)) and event[delta_key] != 0
             and type(event.get('deltaMode')) is int and event['deltaMode'] in (0, 1, 2) and number(event.get(other_delta)) and event[other_delta] == 0,
             'single-grid wheel was untrusted, changed axis or missed its actual target')
        if surface == 'control':
            need(all(number(event.get(key)) and abs(event[key] - action['clientPoint'][point_key]) <= 2 for key, point_key in (('clientX', 'x'), ('clientY', 'y'))),
                 'single-grid trusted control event missed its measured native point')
        interval(event.get('at'), action['at'], ack['at'], 'trusted wheel event')
        return event

"""+s[b:]
once("    for index, row in enumerate(rows):\n        origin, neighbor = facts['rooms'][index], facts['rooms'][1-index]; page = facts['initialPages'][index*4]; visible = [value['id'] for value in facts['initialPages'][index*4:index*4+4]]",
"""    for case_index, row in enumerate(rows):
        input_direction = ['left', 'right', 'up', 'down'][case_index]; axis = 'x' if case_index < 2 else 'y'; surface = 'page' if axis == 'x' else 'control'
        direction = 'left' if input_direction in ('left', 'down') else 'right'; index = 0 if direction == 'left' else 1
        delta_key, other_delta = ('deltaX', 'deltaY') if axis == 'x' else ('deltaY', 'deltaX')
        event_target = 'gesture-pad' if surface == 'page' else 'desktops-button'
        origin, neighbor = facts['rooms'][index], facts['rooms'][1-index]; page = facts['initialPages'][index*4]; visible = [value['id'] for value in facts['initialPages'][index*4:index*4+4]]
        owner = page if surface == 'page' else {**control, 'id': None}
        need(row.get('axis') == axis and row.get('surface') == surface and row.get('direction') == direction, 'single-grid input direction, surface or typed axis differs')""")
once("        room = saved.get('room', {}); slots = room.get('slots'); order = room.get('tabOrder')",
"""        need(exact_value(control['timeOrigin'], saved.get('timeOrigin')), 'single-grid control observer is from another renderer generation')
        room = saved.get('room', {}); slots = room.get('slots'); order = room.get('tabOrder')""")
once("need(action.get('action') == 'wheel' and action.get('tabId') == page['id'] and action['deltaX'] == 2 and action['deltaY'] == 0, 'single-grid calibration is not the original owned horizontal User32 post')",
"""need(action.get('action') == 'wheel' and action.get('tabId') == owner['id'] and action.get('selector') == ('#gesture-pad' if surface == 'page' else '#desktops-button')
             and action[delta_key] == 2 and action[other_delta] == 0, 'single-grid calibration is not the original owned User32 axis post')
        cal_pre = calibration.get('preInput', {})
        need(exact_value(cal_pre.get('native', {}).get('pages'), baseline['native']['pages']), 'single-grid calibration is outside the actual saved grid')
        interval(cal_pre.get('at'), row['startedAt'], action['at'], 'single-grid calibration target observation')
        single_target_binding(row, action, calibration.get('target'), cal_pre, control)
        observations.append(cal_pre.get('retention')); need(cal_pre['retention']['activeRoom'] == origin, 'single-grid calibration changed its actual room')""")
once("        sample = acknowledge(calibration.get('ack'), action, page, count, True); count += 1",
"""        if surface == 'control': need(count == control_count, 'single-grid control observer skipped an original trusted wheel event')
        sample = acknowledge(calibration.get('ack'), action, owner, count, True); count += 1""")
once("and packet.get('surface') == 'page' and packet.get('direction') == row['direction'] and packet.get('from') == packet.get('to') == origin\n             and packet.get('returnToGrid') is True and packet.get('classicTabId') == packet.get('tabId') == page['id'],",
"""and packet.get('surface') == surface and packet.get('direction') == row['direction'] and packet.get('from') == packet.get('to') == origin
             and packet.get('returnToGrid') is True and packet.get('classicTabId') == page['id'] and packet.get('tabId') == (page['id'] if surface == 'page' else ''),""")
once("need(gesture.get('direction') == row['direction'] and gesture.get('axis') == 'x' and type(gesture.get('count')) is int and gesture['count'] >= 2\n             and number(gesture.get('distance')) and gesture['distance'] >= 112, 'single-grid request lacks the actual horizontal recognizer threshold')",
"""need(gesture.get('direction') == row['direction'] and gesture.get('axis') == axis and type(gesture.get('count')) is int and gesture['count'] >= (2 if axis == 'x' else 1)
             and number(gesture.get('distance')) and gesture['distance'] >= (112 if axis == 'x' else 64), 'single-grid request lacks the actual recognizer threshold')""")
once("need(action.get('tabId') == page['id'] and action.get('action') == 'wheel' and action['deltaY'] == 0 and action['phaseSource'] == 'none' and action['physical'] is False, 'single-grid tail left its actual User32 page target')",
"""need(action.get('tabId') == owner['id'] and action.get('action') == 'wheel' and action[other_delta] == 0 and action['phaseSource'] == 'none' and action['physical'] is False, 'single-grid tail left its actual User32 target')""")
once("""            need(set(target) == {'selector', 'tabId', 'webContentsId', 'contentBounds', 'viewOffset', 'zoom', 'clientPoint', 'point'}
                 and exact_value(target, {key: action[key] for key in target}), 'single-grid remeasured target differs from the original native input')
""","")
once("""            selected = next((item for item in before_rows if item['tabId'] == page['id']), {})
            need(page['id'] in visible_before and exact_value(target['viewOffset'], selected.get('actualBounds'))
                  and exact_value(target['contentBounds'], native_before.get('content')), 'single-grid actual pre-post native Page bounds differ from the User32 point')
""","""            need(page['id'] in visible_before, 'single-grid selected classic document is no longer visible')
            single_target_binding(row, action, target, pre, control)
""")
once("event = acknowledge(post.get('ack'), action, page, count); count += 1","event = acknowledge(post.get('ack'), action, owner, count); count += 1")
once("event['deltaX'] > 0, 'single-grid native wheel did not exercise its stated horizontal direction'","event[delta_key] > 0, 'single-grid native wheel did not exercise its stated input direction'")
once("delta = action['deltaX']","delta = action[delta_key]")
once("action['deltaX'] == delta, 'single-grid tail is a fresh, reversed or interrupted gesture'","action[delta_key] == delta, 'single-grid tail is a fresh, reversed or interrupted gesture'")
once("""need(ack.get('tabId') == page['id'] and type(ack.get('webContentsId')) is int and ack['webContentsId'] == page['webContentsId']
             and ack.get('identity') == page['identity'] and exact_value(ack.get('timeOrigin'), page['timeOrigin'])""",
"""need(ack.get('tabId') == owner['id'] and type(ack.get('webContentsId')) is int and ack['webContentsId'] == owner['webContentsId']
             and ack.get('identity') == owner['identity'] and exact_value(ack.get('timeOrigin'), owner['timeOrigin'])""")
once("        interval(ack.get('at'), row['streamStoppedAt'], quiet.get('observedAt', -1), 'actual final wheel observation')",
"""        if surface == 'control': control_count = count
        interval(ack.get('at'), row['streamStoppedAt'], quiet.get('observedAt', -1), 'actual final wheel observation')""")
once("    need(consumed == set(range(previous_input_end)), 'single-grid must account for every native input before the retained original gesture')",
"""    need(type(proof.get('inputBegin')) is int and proof['inputBegin'] == 0 and type(proof.get('inputEnd')) is int and proof['inputEnd'] == previous_input_end,
         'single-grid observed input range differs from its complete prefix')
    need(consumed == set(range(previous_input_end)), 'single-grid must account for every native input before the retained original gesture')""")
partition="""def complete_input_partition(facts, native_inputs):
    proof, gesture = facts['singleViewReturns'], facts.get('pageGesture', {})
    partition = facts.get('inputPartition', {})
    need(type(partition.get('schema')) is int and partition['schema'] == 1 and partition.get('complete') is True
         and type(partition.get('begin')) is int and partition['begin'] == 0
         and type(partition.get('singleViewEnd')) is int and partition['singleViewEnd'] == proof['inputEnd']
         and type(gesture.get('inputBegin')) is int and gesture['inputBegin'] == proof['inputEnd']
         and type(partition.get('legacyBegin')) is int and partition['legacyBegin'] == gesture['inputBegin']
         and type(partition.get('end')) is int and partition['end'] == len(native_inputs), 'complete original native input partition missing or changed type')
    expected = []; position = 0
    for row in proof['cases']:
        need(row['calibration']['inputIndex'] == position, 'partition calibration skipped a native input')
        expected.append({'label': row['inputDirection'] + ':calibration', 'index': position}); position += 1
        for index, post in enumerate(row['posts']):
            need(type(post.get('index')) is int and post['index'] == position, 'partition case skipped or reused a native input')
            expected.append({'label': row['inputDirection'] + ':post:' + str(index), 'index': position}); position += 1
    need(position == proof['inputEnd'], 'partition prefix end differs from its actual cases')
    cadence = gesture.get('cadence')
    need(isinstance(cadence, list), 'partition lacks the retained original cadence')
    nora, wheel, lock, privacy = (facts.get(name, {}) for name in ('nora', 'noraWheel', 'lock', 'privacy'))
    suffix = [('page:calibration', gesture.get('calibrationInput')), ('page:first', gesture.get('small'))]
    suffix.extend(('page:cadence:' + str(index), row) for index, row in enumerate(cadence))
    suffix.extend([('nora:open', nora.get('click')), ('nora:close', nora.get('close')), ('nora-wheel:open', wheel.get('open')),
                   ('nora-wheel:calibration', wheel.get('calibrationInput')), ('nora-wheel:input', wheel.get('input')), ('nora-wheel:close', wheel.get('close')),
                   ('lock:wheel', lock.get('input')), ('privacy:open', privacy.get('open'))])
    for label, value in suffix:
        need(position < len(native_inputs) and isinstance(value, dict) and exact_value(value, native_inputs[position]),
             'original scenario input omitted, duplicated, shifted or hidden behind another owned input')
        if label in ('lock:wheel', 'privacy:open'):
            actual = lock if label == 'lock:wheel' else privacy
            need(type(actual.get('inputIndex')) is int and actual['inputIndex'] == position, 'retained lock/privacy input index changed')
        expected.append({'label': label, 'index': position}); position += 1
    need(position == len(native_inputs) and exact_value(partition.get('rows'), expected), 'native input partition did not consume the exact complete original sequence')
    return partition


"""
once('def opening(nora, facts):',partition+'def opening(nora, facts):')
once('    single_view_returns(facts, native_inputs)\n', '    single_view_returns(facts, native_inputs)\n    complete_input_partition(facts, native_inputs)\n')
p.write_text(s)
print(p,len(p.read_bytes()),hashlib.sha256(p.read_bytes()).hexdigest())
