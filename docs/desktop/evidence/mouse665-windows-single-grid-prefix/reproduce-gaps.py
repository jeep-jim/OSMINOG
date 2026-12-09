#!/usr/bin/env python3
"""Bounded synthetic counterexamples; no native input, image, suite or app launch."""
from pathlib import Path
import copy
import hashlib
import importlib.util
import json
import subprocess

TREE = Path('/mouse65-artifacts/source19-windows-same-room-inspect')
SOURCE = '80c234a6dbcadcae319e8167ab5ee4f2de2bef8f'
OUT = Path(__file__).resolve().parent
assert subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=TREE, text=True).strip() == SOURCE
assert not subprocess.check_output(['git', 'status', '--porcelain=v1', '--untracked-files=all'], cwd=TREE)

def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), TREE / 'tools' / name)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value

fixtures = load('test_mouse665_windows_owner_evidence.py')
reader = load('mouse665-windows-gestures-evidence.py')
baseline = fixtures.single_grid_ledger()
assert baseline['synthetic'] is True and baseline['actualInstalled'] is False

def native_gap(value):
    second = value['singleViewReturns']['cases'][1]
    position = second['calibration']['inputIndex']
    # An additional owned, correctly mapped wheel on another still-visible
    # first-room fixture page after case1 quiet and before case2 starts.
    action = copy.deepcopy(value['nativeInputs'][0])
    page = value['initialPages'][1]
    bounds = value['singleViewReturns']['cases'][0]['baseline']['native']['pages'][1]['actualBounds']
    action.update(tabId=page['id'], webContentsId=page['webContentsId'], at=14000, observedAt=14002, viewOffset=copy.deepcopy(bounds))
    action['point'] = {axis: int(action['contentBounds'][axis] + bounds[axis] + action['clientPoint'][axis]) for axis in ('x', 'y')}
    receipt = action['nativeReceipt']
    receipt.update(postedAt=14000, completedAt=14001, cursor=copy.deepcopy(action['point']))
    receipt['request']['point'] = copy.deepcopy(action['point'])
    value['nativeInputs'].insert(position, action)
    second['calibration']['inputIndex'] += 1
    for post in second['posts']:
        post['index'] += 1
    return {'insertedNativeIndex': position, 'at': action['at'], 'tabId': action['tabId'],
            'shiftedOnly': 'case2 calibration inputIndex and posts[].index',
            'firstCaseCompletedAt': value['singleViewReturns']['cases'][0]['completedAt'],
            'secondCaseStartedAt': second['startedAt']}

def request_gap(value):
    second = value['singleViewReturns']['cases'][1]
    position = second['requestsStart']
    extra = copy.deepcopy(value['swipeRequests'][0])
    extra['at'] = 14000
    extra['packet'].update(id='unclaimed-adjacent-room-request', to=value['rooms'][1], returnToGrid=False, classicTabId='')
    value['swipeRequests'].insert(position, extra)
    second['requestsStart'] += 1
    second['requestsEnd'] += 1
    for post in second['posts']:
        post['requestsEnd'] += 1
    return {'insertedRequestIndex': position, 'at': extra['at'], 'packet': extra['packet'],
            'shiftedOnly': 'case2 requestsStart/requestsEnd and posts[].requestsEnd'}

results = []
for name, mutate in [('baseline', None), ('unclaimed-native-input-between-cases', native_gap),
                     ('unclaimed-neighbor-request-between-cases', request_gap)]:
    value = copy.deepcopy(baseline)
    change = mutate(value) if mutate else None
    result = {'case': name, 'synthetic': True, 'actualInstalled': False, 'mutation': change}
    try:
        validated_inputs = reader.inputs(value)
        result['genericNativeInputReaderAccepted'] = True
        result['singleViewReturnsAccepted'] = reader.single_view_returns(value, validated_inputs) is value['singleViewReturns']
    except Exception as error:
        result['rejected'] = {'type': type(error).__name__, 'message': str(error)}
    raw = (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()
    path = OUT / (name + '.json')
    path.write_bytes(raw)
    result['fixture'] = {'file': path.name, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
    results.append(result)

assert all(row.get('genericNativeInputReaderAccepted') and row.get('singleViewReturnsAccepted') for row in results), results
record = {'schema': 1, 'source': SOURCE,
          'kind': 'exact installed proof reader on explicitly synthetic one-fixture mutations',
          'scope': 'Only original inputs() and new single_view_returns(); full verify(), PNG/native gates and test suites were not executed.',
          'readerSha256': hashlib.sha256((TREE / 'tools/mouse665-windows-gestures-evidence.py').read_bytes()).hexdigest(),
          'fixtureSourceSha256': hashlib.sha256((TREE / 'tools/test_mouse665_windows_owner_evidence.py').read_bytes()).hexdigest(),
          'results': results, 'nativeInputPerformed': False, 'sourceModified': False}
(OUT / 'counterexamples.json').write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n')
assert not subprocess.check_output(['git', 'status', '--porcelain=v1', '--untracked-files=all'], cwd=TREE)
print(json.dumps(record, ensure_ascii=False, indent=2))
