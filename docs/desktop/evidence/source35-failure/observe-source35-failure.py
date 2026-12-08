import hashlib
import importlib.util
import json
import platform
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path('/workspace/scratch/45f4a6378df3/mouse64-root/source35-archive')
RAW = ROOT / 'raw/mouse64-native/notebook'
READER = Path('/tmp/mouse64-source35-native-dialog/tools/mouse664-windows-notebook-evidence.py')

def pin(path):
    data = path.read_bytes()
    return {'path': str(path), 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}

reader_pin = pin(READER)
assert reader_pin['bytes'] == 61035
assert reader_pin['sha256'] == '3e6bdc018bdf3f445badd91f44c0e88e58cde5533981094e30e2994c794ae322'
raw_pin = pin(RAW / 'notebook-write.json')
assert raw_pin['sha256'] == '89b236d6fb7bdbbe68069a5601afe4db04af8ad2d90bf88c5001680ef8b67fde'
inventory = json.loads((ROOT / 'inventory.json').read_bytes())
facts = json.loads((RAW / 'notebook-write.json').read_bytes())
assert facts['source'] == facts['execution'] == {'sha': '43de3ed40471356d8f10238249dc535978d53611', 'runId': '47977373021', 'attempt': '1'}
assert facts['pid'] == 7424 and facts['version'] == '6.0.64' and facts['platform'] == 'win32'
assert facts['passed'] is False
spec = importlib.util.spec_from_file_location('source35_exact_notebook_reader', READER)
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)
started = time.monotonic()
reader.validate_inputs(facts, 'write')
elapsed = time.monotonic() - started
dialog = facts['dialogs'][0]
archive = facts['checks']['archive']
assert archive['deletion'] == dialog
assert archive['deletedId'] == archive['edited']['id']
original = next(item for item in facts['files'] if item['name'] == 'notebook-write-original.png')
assert archive['originalAfter']['size'] == original['size']
assert archive['originalAfter']['sha256'] == original['sha256']
assert archive['originalAfter']['pixelsSha256'] == archive['imageCopy']['pixelsSha256']
typing = facts['checks']['inputCorrection']['typing']
case = typing['cases'][0]
step = case['steps'][0]
assert len(typing['cases']) == 1 and len(case['steps']) == 1
assert step['index'] == 0 and step['character'] == step['expected'] == 'g'
assert step['before']['value'] == '' and step['after']['value'] == 'g'
assert step['pid'] == facts['pid'] and step['source'] == 'User32' and step['posted'] is True
assert [event['type'] for event in step['events']] == ['keydown', 'beforeinput', 'input', 'keyup']
assert all(event['trusted'] is True and event['matches'] is True and event['focused'] is True and event['isComposing'] is False for event in step['events'])
assert all(event[modifier] is False for event in step['events'] for modifier in ('meta', 'control', 'alt', 'shift'))
assert all(event['key'] == 'g' and event['code'] == '' for event in (step['events'][0], step['events'][3]))
assert all(event['data'] == 'g' and event['inputType'] == 'insertText' for event in step['events'][1:3])
assert "'' !== 'KeyG'" in facts['failure']['message']
assert 'validateCharacter' in facts['failure']['stack']
assert case['passed'] is False and typing['passed'] is False
for name, expected in inventory['selected'].items():
    data = (ROOT / 'raw' / name).read_bytes()
    assert len(data) == expected['size'] and hashlib.sha256(data).hexdigest() == expected['sha256']

observation = {
    'schema': 1,
    'kind': 'source35-root-original-failure-observation',
    'createdAtUTC': datetime.now(timezone.utc).isoformat(),
    'source': '43de3ed40471356d8f10238249dc535978d53611',
    'run': 47977373021, 'attempt': 1, 'job': 147180928269,
    'originalsDurableBeforeDiagnosis': '900f59a104124d7341fef6e606159c8ea7a57c15',
    'wholeRunResult': 'FAILURE', 'sourceAccepted': False,
    'originalTerminalFetches': 1, 'archiveDownloads': 1,
    'archive': inventory['artifact'],
    'wholeZipVerified': True, 'allMemberHashesAndCRCVerified': True,
    'memberCount': inventory['memberCount'], 'totalMemberBytes': inventory['totalMemberBytes'],
    'allSelectedOriginalsRehashed': len(inventory['selected']),
    'reader': reader_pin, 'raw': raw_pin,
    'focusedOriginalReaderExecution': {
        'function': 'validate_inputs(facts, write)', 'inputUnmodified': True,
        'executions': 1, 'result': 'PASS', 'elapsedSeconds': elapsed,
        'python': platform.python_version(), 'scope': 'Original observed notebook click/key/gesture/dialog input contracts only; not full failed notebook acceptance'
    },
    'modal': {
        'count': len(facts['dialogs']), 'ownPid': facts['pid'],
        'observedEnabledButtons': len(dialog['buttons']),
        'chosen': dialog['chosen'], 'posted': dialog['posted'],
        'deletedCopyId': archive['deletedId'],
        'originalFileSizeAndSha256Preserved': True,
        'originalPixelsSha256Preserved': True
    },
    'failure': facts['failure'],
    'typingObservation': {
        'theme': case['theme'], 'kind': case['kind'], 'selector': case['selector'],
        'inputSource': case['inputSource'], 'completeOriginalStep': step,
        'note': 'Only the first actual character is recorded. No subsequent typing result or Windows65 native proof is inferred.'
    },
    'limitations': [
        'This invokes one unchanged reader function on previously measured source35 bytes; no native process or input is replayed.',
        'The native full run remains failed at a later typed-character validator.',
        'The original failure and version64 identity are not relabeled as accepted65 proof.',
        'No source/CI/ref/publication changes are made by this script.'
    ]
}
(ROOT / 'root-observation.json').write_text(json.dumps(observation, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps({'focusedOriginalInputs': 'PASS', 'pid': facts['pid'], 'modalCount': len(facts['dialogs']), 'failure': facts['failure']['message'], 'typingEvents': [event['type'] for event in step['events']], 'artifact': inventory['artifact'], 'rootObservation': pin(ROOT / 'root-observation.json')}, ensure_ascii=False))
