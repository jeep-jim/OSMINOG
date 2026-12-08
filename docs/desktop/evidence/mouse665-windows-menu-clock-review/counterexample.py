"""One bounded f051 clock-boundary replay; all receipts/PNGs are modeled."""
from pathlib import Path
import hashlib
import importlib.util
import json
import platform
import tempfile
from unittest import mock

ROOT = Path(__file__).resolve().parent


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


suite = load('clock_counterexample_fixture', ROOT / 'before/tools/test_mouse665_windows_native_menu_capture_evidence.py')
driver = load('clock_counterexample_driver', ROOT / 'before/tools/mouse665-windows-capture-input.py')
native = (ROOT / 'before/desktop/mouse-native/capture-priority-windows.cc').read_text()
bridge = (ROOT / 'before/desktop/mouse-665-windows-capture-input.cjs').read_text()
producer = (ROOT / 'before/desktop/mouse-665-windows-native-menu-capture-smoke.cjs').read_text()
assert 'value.QuadPart/10000ULL-11644473600000ULL' in native
assert 'checkedAt:Date.now()' in bridge
assert 'row.menu.closedObservedAt=Date.now()' in producer
quantization = []
for floor_ms in (4135, 4332, 4647):
    # Actual Python default clock, then the source-bound C++ integer arithmetic.
    # The two modeled instants are causally ordered, 0.1ms apart.
    with mock.patch.object(driver.time, 'time', return_value=(floor_ms + .6) / 1000):
        rounded = driver.drive.__kwdefaults__['now']()
    filetime = 116444736000000000 + floor_ms * 10000 + 7000
    floored = filetime // 10000 - 11644473600000
    assert rounded == floored + 1 == floor_ms + 1
    quantization.append({'earlierHundredNsAfterEpoch': floor_ms * 10000 + 6000,
                         'laterHundredNsAfterEpoch': floor_ms * 10000 + 7000,
                         'pythonRoundedMs': rounded, 'sourceBoundNativeFloorMs': floored})

errors = {
    'phase-after-to-checked': 'next User32 phase arrived before actual application acknowledgement',
    's-post-to-dequeue': 'original S-post must precede its actual native dequeue',
    'done-to-closed-observation': 'final native acknowledgement must follow every actual dequeued release without emergency cleanup',
}
results = []
for edge, delta in [(None, 0), *[(name, delta) for name in errors for delta in (1, 2)]]:
    with tempfile.TemporaryDirectory(prefix='mouse65-f051-clock-counterexample-') as directory_name:
        directory = Path(directory_name)
        proof, notebook = suite.fixture(directory)
        row = proof['rows'][1]
        value = row['input']['native']
        if edge == 'phase-after-to-checked':
            value['phases'][0]['native']['after']['at'] = value['phases'][0]['checkedAt'] + delta
        elif edge == 's-post-to-dequeue':
            phase = next(record['native'] for record in value['phases'] if record['native']['key'] == 'S' and record['native']['down'])
            phase['postedAt'] = row['acquisition']['before']['queuedAt'] + delta
            phase['after']['at'] = max(phase['after']['at'], phase['postedAt'])
        elif edge == 'done-to-closed-observation':
            value['done']['at'] = row['menu']['closedObservedAt'] + delta
        suite.add_driver_output(value)
        suite.set_input(directory, row, value)
        (directory / 'native-menu-capture65.json').write_text(json.dumps(proof), encoding='utf8')
        try:
            verdict = suite.reader.verify_native(directory, notebook)
        except ValueError as error:
            message = str(error)
        else:
            message = None
        if edge is None:
            assert message is None and verdict['passed'] is True
        else:
            assert message == 'capture preservation: ' + errors[edge], (edge, delta, message)
        results.append({'edge': edge or 'unchanged-fixture', 'deltaMs': delta,
                        'actualReaderAccepted': message is None, 'actualError': message,
                        'sameInstantQuantizationPermitsCase': delta == 1 if edge else None})

reader_bytes = (ROOT / 'before/tools/mouse665-windows-native-menu-capture-evidence.py').read_bytes()
print(json.dumps({'schema': 1, 'python': platform.python_version(),
                  'immutableOwnerCommit': 'f05127bc09e717dc520ef25541aa970b6e00fbe7',
                  'readerSha256': hashlib.sha256(reader_bytes).hexdigest(),
                  'nativeExecuted': False, 'fixture': 'owner actual portable fixture; generated receipts and PNGs',
                  'actualDriverClockUsed': True, 'nativeClock': 'exact source-bound integer arithmetic, no Win32 execution',
                  'quantization': quantization, 'results': results}, indent=2))
