#!/usr/bin/env python3
"""Compare only the two exact reader predicates on preserved synthetic inputs."""
from pathlib import Path
import copy
import hashlib
import importlib.util
import json

ORIGINALS = Path('/mouse65-artifacts/source19-windows-same-room-review')
OLD = Path('/mouse65-artifacts/source19-windows-same-room-inspect')
NEW = Path('/mouse65-artifacts/source19-windows-same-room-successor')
OUT = Path(__file__).resolve().parent

def load(tree, name, label):
    spec = importlib.util.spec_from_file_location(label, tree / 'tools' / name)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value

old = load(OLD, 'mouse665-windows-gestures-evidence.py', 'old80')
new = load(NEW, 'mouse665-windows-gestures-evidence.py', 'new_prefix')
fixture = load(NEW, 'test_mouse665_windows_owner_evidence.py', 'new_fixture').single_grid_ledger()
base = json.loads((ORIGINALS / 'baseline.json').read_text())
prefix = len(base['nativeInputs'])
assert prefix == 42 and fixture['nativeInputs'][:prefix] == base['nativeInputs']
assert len(fixture['nativeInputs'][prefix:]) == 25

def check(reader, value):
    try:
        reader.single_view_returns(value, reader.inputs(value))
        return {'accepted': True}
    except ValueError as error:
        return {'accepted': False, 'error': str(error)}

results = []
for name in ('baseline', 'unclaimed-native-input-between-cases', 'unclaimed-neighbor-request-between-cases'):
    path = ORIGINALS / (name + '.json')
    raw = path.read_bytes()
    value = json.loads(raw)
    # Retain the exact original proof and bad middle insertion. The added old
    # suffix exercises the repaired boundary, so refusal cannot be attributed
    # merely to an absent old scenario in the earlier prefix-only unit fixture.
    value['nativeInputs'].extend(copy.deepcopy(fixture['nativeInputs'][prefix:]))
    value['pageGesture']['calibrationInput'] = copy.deepcopy(fixture['pageGesture']['calibrationInput'])
    before, after = check(old, value), check(new, value)
    assert before['accepted'] is True
    assert after['accepted'] is (name == 'baseline')
    results.append({'case': name, 'original': {'file': path.name, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()},
                    'old80': before, 'successor': after,
                    'augmentation': {'only': ['append25 retained synthetic old inputs', 'pageGesture.calibrationInput'],
                                     'prefixAndSingleViewReturnsUnmodified': True}})

record = {'schema': 1, 'scope': 'Exact inputs()+single_view_returns() only; no full verify, PNG or native execution.',
          'synthetic': True, 'actualInstalled': False,
          'oldSource': '80c234a6dbcadcae319e8167ab5ee4f2de2bef8f',
          'oldReaderSha256': hashlib.sha256((OLD / 'tools/mouse665-windows-gestures-evidence.py').read_bytes()).hexdigest(),
          'newReaderSha256': hashlib.sha256((NEW / 'tools/mouse665-windows-gestures-evidence.py').read_bytes()).hexdigest(),
          'results': results}
(OUT / 'before-after-readers.json').write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(record, ensure_ascii=False, indent=2))
