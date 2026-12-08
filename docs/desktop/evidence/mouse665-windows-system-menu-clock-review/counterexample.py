"""Actual frozen readers with explicit modeled receipts; no Win32 execution."""
from pathlib import Path
import hashlib
import importlib.util
import json
from unittest import mock

ROOT = Path(__file__).resolve().parent


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), ROOT / 'before/tools' / name)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


suite = load('test_mouse665_windows_system_menu_capture.py')
driver = load('mouse665-windows-capture-input.py')
native = (ROOT / 'before/desktop/mouse-native/capture-priority-windows.cc').read_text()
bridge = (ROOT / 'before/desktop/mouse-665-windows-capture-input.cjs').read_text()
assert 'value.QuadPart/10000ULL-11644473600000ULL' in native
assert 'checkedAt:Date.now()' in bridge
quantization = []
for floor_ms in (15, 24):
    with mock.patch.object(driver.time, 'time', return_value=(floor_ms + .6) / 1000):
        rounded = driver.drive.__kwdefaults__['now']()
    filetime = 116444736000000000 + floor_ms * 10000 + 7000
    floored = filetime // 10000 - 11644473600000
    assert rounded == floored + 1 == floor_ms + 1
    quantization.append({'earlierHundredNsAfterEpoch': floor_ms * 10000 + 6000,
                         'laterHundredNsAfterEpoch': floor_ms * 10000 + 7000,
                         'pythonRoundedMs': rounded, 'sourceBoundNativeFloorMs': floored})

results = []
edges = {
    'phase-after-to-checked': 'a next key was posted before Mouse acknowledged the prior phase',
    'space-post-to-menu-entry': 'actual menu entry is not correlated with the posted Space key',
}
for edge, delta in [(None, 0), *[(name, delta) for name in edges for delta in (1, 2)]]:
    row = suite.opening()
    event = row['opening']['input']
    if edge == 'phase-after-to-checked':
        event['phases'][0]['native']['after']['at'] = event['phases'][0]['checkedAt'] + delta
    elif edge == 'space-post-to-menu-entry':
        record = event['phases'][1]
        record['native']['postedAt'] = row['menuState']['menuBeganAt'] + delta
        record['native']['after']['at'] = max(record['native']['after']['at'], record['native']['postedAt'])
        record['checkedAt'] = max(record['checkedAt'], record['native']['after']['at'])
    suite.originals(event)
    try:
        suite.reader.verify_opening(row, suite.OWNER)
    except ValueError as error:
        message = str(error)
    else:
        message = None
    expected = None if edge is None else 'Windows65 capture input: ' + edges[edge]
    assert message == expected, (edge, delta, message)
    results.append({'edge': edge or 'unchanged-fixture', 'deltaMs': delta,
                    'actualReaderAccepted': message is None, 'actualError': message,
                    'orderedInstantsPermitQuantizationDifference': delta == 1 if edge else None})
print(json.dumps({'schema': 1, 'source': '4d54b38506517aafc72b7f58bf38133cca8ff006',
                  'nativeExecuted': False, 'actualReaderAndPythonDefaultClockExecuted': True,
                  'fixture': 'original portable opening receipt; causal timestamps modeled',
                  'nativeClock': 'exact source-bound FILETIME integer arithmetic, no native call',
                  'quantization': quantization, 'results': results}, indent=2))
