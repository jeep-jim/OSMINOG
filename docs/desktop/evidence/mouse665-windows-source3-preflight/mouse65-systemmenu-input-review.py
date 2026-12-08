"""Read-only portable counterexamples against immutable fa342 source files."""
from pathlib import Path
import copy
import hashlib
import importlib.util
import json
import subprocess

tree = Path('/tmp/mouse65-windows-native-capture')
assert subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() == 'fa342c5201f0cd7e71070f4538e95f853268d284'
path = tree / 'tools/test_mouse665_windows_system_menu_capture.py'
spec = importlib.util.spec_from_file_location('frozen_systemmenu_fixture', path)
fixture = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixture)
reader, owner = fixture.reader, fixture.OWNER
print(json.dumps({'source': 'fa342c5201f0cd7e71070f4538e95f853268d284', 'portableOnly': True,
                  'nativeExecution': False, 'files': {name: hashlib.sha256((tree/'tools'/name).read_bytes()).hexdigest()
                  for name in ('mouse665-windows-capture-input-evidence.py', 'mouse665-windows-system-menu-capture-evidence.py',
                               'test_mouse665_windows_system_menu_capture.py')}}))


def probe(name, build, mutate, check):
    value = build()
    mutate(value)
    try:
        check(value)
    except Exception as error:
        result = {'name': name, 'accepted': False, 'error': str(error)}
    else:
        result = {'name': name, 'accepted': True}
    print(json.dumps(result))


opening = lambda value: reader.verify_opening(value, owner)
completion = lambda value: reader.verify_completion(value, owner)
completed_fixture = fixture.CompletionTests().fixture
probe('baseline opening without original stdout', fixture.opening, lambda value: None, opening)
probe('unrelated corrupt stdout with false hash', fixture.opening,
      lambda value: value['opening']['input'].update(driverOutput={'encoding': 'utf8', 'text': 'not the driver\n', 'size': 15, 'sha256': '0'*64}), opening)
probe('done before final application acknowledgement', fixture.opening,
      lambda value: value['opening']['input']['done'].update(at=value['opening']['input']['phases'][-1]['native']['after']['at']), opening)
probe('ready observation comes after ready timestamp', fixture.opening,
      lambda value: value['opening']['input']['ready']['observation'].update(at=9999), opening)
probe('actual opening timestamp represented as float alias', fixture.opening,
      lambda value: value['opening']['input']['phases'][0].update(checkedAt=15.0), opening)
probe('first native owner boolean represented as integer', fixture.opening,
      lambda value: value['opening']['input']['phases'][0]['observed']['native'].update(owned=1), opening)
probe('actual phase PID represented as float', fixture.opening,
      lambda value: value['opening']['input']['phases'][0]['native']['before'].update(pid=101.0), opening)
probe('actual native menu counter represented as float', fixture.opening,
      lambda value: value['opening']['input']['phases'][0]['observed']['native'].update(menuCount=0.0), opening)
probe('actual key state represented as integer', fixture.opening,
      lambda value: value['opening']['input']['phases'][0]['observed']['native'].update(altDown=1), opening)
probe('baseline completed capture', completed_fixture, lambda value: None, completion)
probe('acquisition after pending boolean represented as integer', completed_fixture,
      lambda value: value['acquisition']['after'].update(pending=1), completion)
probe('acquisition after pending serial represented as float', completed_fixture,
      lambda value: value['acquisition']['after'].update(pendingSerial=1.0), completion)
probe('completion serial represented as boolean', completed_fixture,
      lambda value: value['completedNative'].update(completed=True), completion)
observer = fixture.native_observer()
original = copy.deepcopy(observer)
original['elapsedMs'] = 2.0
parsed_js = copy.deepcopy(original)
parsed_js['elapsedMs'] = 2
reader.verify_observer(original, owner, 202)
reader.verify_observer(parsed_js, owner, 202)
print(json.dumps({'name': 'measured observer duration 2.0 and JS 2', 'bothAcceptedAsDurations': True,
                  'noElapsedFieldInAcknowledgedInput': 'elapsedMs' not in json.dumps(fixture.opening()['opening']['input']),
                  'observerRawStdoutArchivedByFrozenProducer': False}))
