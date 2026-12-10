"""Independent strict reader for one actual, uniquely owned CI resource consent.

No requesting PID is inferred from the prompt name. Acceptance also binds the
later full migration to the actual installed target process and original time.
"""
from __future__ import annotations
import hashlib
import json
import math
import re

KIND = 'mouse666-owned-keychain-consent'
RAW = 'account-upgrade66-keychain-consent.json'
EVENTS = 'account-upgrade66-keychain-consent-events.jsonl'
CREATE_RAW = 'account-upgrade-keychain-create.json'
ADMIT_RAW = 'account-upgrade-keychain-admit.json'
SWIFT = 'tools/mouse666-keychain-consent.swift'
SYSTEM_PATH = '/Library/Keychains/System.keychain'
SECURITY_PATH = '/System/Library/Frameworks/Security.framework/Versions/A/MachServices/SecurityAgent.bundle/Contents/MacOS/SecurityAgent'
SHA = re.compile(r'[a-f0-9]{64}')
RESOURCE_KEYS = {'name', 'nonce', 'pathSHA256', 'uid', 'directoryDevice', 'directoryInode', 'fileDevice', 'fileInode'}


def need(ok, message):
    if not ok:
        raise ValueError('Owned CI consent: ' + message)


def positive(value):
    return type(value) is int and value > 0


def hash_text(value):
    return hashlib.sha256(value.encode('utf-8')).hexdigest()


def resource(value):
    need(isinstance(value, dict) and set(value) == RESOURCE_KEYS, 'exact generated resource identity required')
    need(isinstance(value['nonce'], str) and re.fullmatch(r'[a-f0-9]{32}', value['nonce'])
         and value['name'] == 'mouse665-consent-' + value['nonce'], 'unique generated keychain name differs')
    need(isinstance(value['pathSHA256'], str) and SHA.fullmatch(value['pathSHA256'])
         and all(positive(value[key]) for key in ('uid', 'directoryDevice', 'directoryInode', 'fileDevice', 'fileInode')),
         'resource path or exact filesystem ownership missing')


def no_private_fields(value):
    if isinstance(value, dict):
        need(not {'material', 'password', 'keychainPassword', 'accessToken', 'refreshToken', 'controlToken', 'authorization', 'inputValue', 'privatePacket'}.intersection(value),
             'secret or input field in archived consent evidence')
        for item in value.values():
            no_private_fields(item)
    elif isinstance(value, list):
        for item in value:
            no_private_fields(item)


def pipe_binding(value, uid, driver_pid):
    need(isinstance(value, dict) and set(value) == {'origin', 'creatorPID', 'creatorUID', 'endpoints'}
         and value['origin'] == 'python-os.pipe' and positive(value['creatorPID']) and value['creatorPID'] != driver_pid
         and positive(value['creatorUID']) and value['creatorUID'] == uid, 'owned Python pipe creation identity differs')
    endpoints = value['endpoints']
    need(isinstance(endpoints, dict) and set(endpoints) == {'materialRead', 'packetRead', 'packetWrite'}, 'exact created endpoints required')
    for name, endpoint in endpoints.items():
        need(isinstance(endpoint, dict) and set(endpoint) == {'device', 'inode', 'linkCount', 'accessMode', 'nonblocking'},
             'exact endpoint metadata required')
        need(all(isinstance(endpoint[key], str) and re.fullmatch(r'0|[1-9][0-9]{0,19}', endpoint[key])
                 and int(endpoint[key]) <= 2**64 - 1 for key in ('device', 'inode', 'linkCount'))
             and endpoint['linkCount'] == '0'
             and endpoint['accessMode'] == ('write' if name == 'packetWrite' else 'read')
             and endpoint['nonblocking'] is (name == 'packetWrite'), 'Darwin endpoint flags or exact UInt64 identity differs')


def verify_creation(raw, expected):
    resource(expected)
    need(isinstance(raw, dict) and raw.get('fixtureOnly') is True, 'creation scope must be boolean true')
    resource(raw.get('resource'))
    need(raw == {'schema': 1, 'kind': KIND, 'mode': 'create', 'fixtureOnly': True, 'status': 'created',
                 'resource': expected, 'secretTransport': 'private-pipe', 'secretReadbacks': 0,
                 'aclOperations': 0, 'loginKeychainOperations': 0}, 'raw private creation receipt differs')
    need(type(raw['schema']) is int and all(type(raw[key]) is int for key in ('secretReadbacks', 'aclOperations', 'loginKeychainOperations')),
         'creation counters must be integers')
    no_private_fields(raw)


def verify_closed_authentication(raw, creation, current, boundary, execution):
    """Authenticate a rotated inode only at the closed64 boundary, never live."""
    resource(creation); resource(current)
    need({key for key in RESOURCE_KEYS if creation[key] != current[key]} == {'fileInode'},
         'closed admission may change only the file inode')
    need(isinstance(raw, dict) and set(raw) == {'schema', 'kind', 'mode', 'fixtureOnly', 'status', 'creation', 'resource',
         'selection', 'process', 'boundary', 'timing', 'authentication', 'secretTransport'}, 'exact closed authentication receipt required')
    need(type(raw['schema']) is int and raw['schema'] == 1 and raw['kind'] == KIND and raw['mode'] == 'admit'
         and raw['fixtureOnly'] is True and raw['status'] == 'authenticated' and raw['creation'] == creation
         and raw['resource'] == current and raw['secretTransport'] == 'private-pipe', 'closed authentication scope differs')
    resource(raw['creation']); resource(raw['resource'])
    need(set(execution) == {'pid', 'parentPid', 'uid', 'returncode', 'timedOut', 'startedAt', 'deadline', 'completedAt', 'stderr'}
         and all(positive(execution[key]) for key in ('pid', 'parentPid', 'uid', 'startedAt', 'deadline', 'completedAt'))
         and type(execution['returncode']) is int and execution['returncode'] == 0 and execution['timedOut'] is False
         and execution['stderr'] == '', 'closed authentication actual process exit missing')
    process = raw['process']
    need(isinstance(process, dict) and set(process) == {'pid', 'parentPid', 'uid'}
         and all(positive(process[key]) and process[key] == execution[key] for key in process)
         and process['uid'] == current['uid'] and len({process['pid'], process['parentPid'], boundary['predecessorPID']}) == 3,
         'closed helper process ownership differs')
    expected = {key: boundary[key] for key in ('predecessorPID', 'closedAt', 'replacementAt', 'coldNetworkDeniedAt')}
    need(raw['boundary'] == expected and all(positive(raw['boundary'][key]) for key in expected), 'closed predecessor boundary differs')
    timing = raw['timing']
    need(isinstance(timing, dict) and set(timing) == {'startedAt', 'deadline', 'helperStartedAt', 'completedAt'}
         and all(positive(value) for value in timing.values()) and timing['startedAt'] == execution['startedAt']
         and timing['deadline'] == execution['deadline'] == timing['startedAt'] + 5000
         and boundary['closedAt'] <= boundary['replacementAt'] <= boundary['coldNetworkDeniedAt'] <= timing['startedAt']
         <= timing['helperStartedAt'] <= timing['completedAt'] <= execution['completedAt'] < timing['deadline'],
         'closed authentication escaped its fixed deadline')
    selected = raw['selection']
    first = {'name': current['name'] + '.keychain-db', 'pathSHA256': current['pathSHA256'], 'isOwned': True}
    system = {'name': 'System.keychain', 'pathSHA256': hash_text(SYSTEM_PATH), 'isOwned': False}
    need(isinstance(selected, dict) and set(selected) == {'defaultPathSHA256', 'search'}
         and selected['defaultPathSHA256'] == current['pathSHA256'] and selected['search'] in ([first], [first, system])
         and all(type(entry['isOwned']) is bool for entry in selected['search']), 'closed authentication selected another keychain')
    proof = raw['authentication']
    states = ('initialStatus', 'lockedStatus', 'unlockedStatus', 'finalStatus')
    counters = ('openResult', 'lockResult', 'unlockResult', 'secretReadbacks', 'aclOperations', 'loginKeychainOperations')
    need(isinstance(proof, dict) and set(proof) == {*states, *counters, 'initialUnlocked', 'lockedObserved', 'unlockedObserved',
         'restoreLockResult', 'finalUnlocked', 'resourceRevalidated'}
         and all(type(proof[key]) is int and proof[key] == 0 for key in counters), 'closed authentication API results differ')
    for name in states:
        state = proof[name]
        need(isinstance(state, dict) and set(state) == {'result', 'flags'} and type(state['result']) is int and state['result'] == 0
             and type(state['flags']) is int and 0 <= state['flags'] <= 2**32 - 1, 'actual keychain status missing')
    initial = bool(proof['initialStatus']['flags'] & 1)
    need(proof['initialUnlocked'] is initial and proof['finalUnlocked'] is initial
         and proof['lockedObserved'] is True and proof['unlockedObserved'] is True and proof['resourceRevalidated'] is True
         and proof['lockedStatus']['flags'] & 1 == 0 and proof['unlockedStatus']['flags'] & 1 == 1
         and bool(proof['finalStatus']['flags'] & 1) is initial, 'locked-to-unlocked authentication or original state restoration missing')
    need(proof['restoreLockResult'] is None if initial else type(proof['restoreLockResult']) is int and proof['restoreLockResult'] == 0,
         'initially locked resource was not actually restored')
    no_private_fields(raw)
    return True


def verify_closed_admission(keychain, summary, old, new):
    creation = keychain['ownedConsentResource']; resource(creation)
    row = keychain.get('consentClosedAdmission')
    need(isinstance(row, dict) and set(row) == {'schema', 'fixtureOnly', 'status', 'boundary', 'before', 'after', 'resource', 'authentication'}
         and type(row['schema']) is int and row['schema'] == 1 and row['fixtureOnly'] is True
         and row['status'] in ('unchanged', 'authenticated'), 'closed admission checkpoint required')
    boundary = row['boundary']
    need(isinstance(boundary, dict) and set(boundary) == {'mode', 'version', 'predecessorExited', 'predecessorPID', 'closedAt', 'replacementAt', 'coldNetworkDeniedAt'}
         and boundary['mode'] == 'read' and boundary['version'] == '6.0.66' and boundary['predecessorExited'] is True
         and all(positive(boundary[key]) for key in ('predecessorPID', 'closedAt', 'replacementAt', 'coldNetworkDeniedAt'))
         and boundary['predecessorPID'] == old['process']['pid'] == summary['predecessorExitBeforeReplacement']['pid']
         and boundary['closedAt'] == summary['predecessorExitBeforeReplacement']['observedAt']
         and boundary['replacementAt'] == summary['replacement']['at'] and boundary['coldNetworkDeniedAt'] == summary['coldNetworkDeniedAt'],
         'admission does not bind closed64 replacement')
    for name in ('before', 'after'):
        observation = row[name]
        need(isinstance(observation, dict) and set(observation) == {'observedAt', 'processes'}
             and positive(observation['observedAt']) and observation['processes'] == [], 'closed admission requires empty owned bundle observations')
    need(boundary['closedAt'] <= boundary['replacementAt'] <= boundary['coldNetworkDeniedAt'] <= row['before']['observedAt']
         <= row['after']['observedAt'] <= new['startedAt'], 'admission overlapped a live65 launch')
    current = row['resource']; resource(current)
    if row['status'] == 'unchanged':
        need(current == creation and row['authentication'] is None, 'unchanged identity cannot admit a new inode')
    else:
        auth = row['authentication']
        need(isinstance(auth, dict) and set(auth) == {'execution', 'raw', 'receipt'}, 'original closed authentication facts required')
        original = auth['raw']
        need(isinstance(original, dict) and set(original) == {'filename', 'size', 'sha256'} and original['filename'] == ADMIT_RAW
             and positive(original['size']) and original['size'] <= 65536 and SHA.fullmatch(original['sha256']), 'closed authentication raw bytes missing')
        verify_closed_authentication(auth['receipt'], creation, current, boundary, auth['execution'])
        origin = keychain.get('consentPipeBinding', {})
        need(auth['execution']['parentPid'] == origin.get('creatorPID') and auth['execution']['uid'] == origin.get('creatorUID'),
             'closed helper parent differs from the actual private material owner')
        need(row['before']['observedAt'] <= auth['execution']['startedAt'] <= auth['execution']['completedAt'] <= row['after']['observedAt'],
             'authentication was not enclosed by actual quiescent observations')
    no_private_fields(row)
    return current


def verify_ledger(data, receipt):
    need(isinstance(data, bytes) and 0 < len(data) <= 65536 and data.endswith(b'\n'), 'complete original action JSONL required')
    lines = data.splitlines(keepends=True)
    need(len(lines) == 4 and all(len(line) <= 512 and line.endswith(b'\n') for line in lines), 'exact bounded native action sequence required')
    def unique(pairs):
        value = {}
        for key, item in pairs:
            need(key not in value, 'duplicate action event field')
            value[key] = item
        return value
    rows = [json.loads(line, object_pairs_hook=unique, parse_constant=lambda _: need(False, 'nonfinite action event')) for line in lines]
    phases = ['will-call-write', 'returned-write', 'will-call-allow', 'returned-allow']
    clock = []
    for i, row in enumerate(rows):
        need(set(row) == {'schema', 'kind', 'fixtureOnly', 'phase', 'progress'} and type(row['schema']) is int
             and row['schema'] == 1 and row['kind'] == KIND + '-event' and row['fixtureOnly'] is True and row['phase'] == phases[i],
             'native action phase or order differs')
        value = row['progress']
        written, pressed = int(i >= 1), int(i >= 3)
        expected = {'secureValueWriteAttempts': written, 'secureValueWriteReturns': written, 'secureValueWrites': written,
                    'allowPressAttempts': pressed, 'allowPressReturns': pressed, 'allowPresses': pressed,
                    'valueWriteResult': 0 if written else None, 'pressResult': 0 if pressed else None}
        need(set(value) == {*expected, 'lastObservedAt'} and all(value[key] == item for key, item in expected.items()), 'action attempt/return counters differ')
        need(all(type(value[key]) is int for key, item in expected.items() if type(item) is int)
             and positive(value['lastObservedAt']), 'action counter/timestamp must be integer')
        clock.append(value['lastObservedAt'])
        no_private_fields(row)
    timing = receipt['timing']
    need(clock == sorted(clock) and timing['helperStartedAt'] <= clock[0] <= clock[-1] <= timing['completedAt']
         and clock[2] <= timing['actionAt'] <= clock[3] < timing['deadline'], 'native action events escaped original deadline')
    return rows


def verify_facts(summary, old, new):
    prep = summary.get('keychainConsentPreparation', {})
    need(set(prep) == {'status', 'fixtureOnly', 'sha256', 'sourceSha256', 'selfTests', 'diagnostics'}
         and prep['status'] == 'prepared' and prep['fixtureOnly'] is True
         and SHA.fullmatch(prep.get('sha256', '')) and SHA.fullmatch(prep.get('sourceSha256', ''))
         and type(prep.get('selfTests')) is int and prep['selfTests'] >= 40, 'compiled helper and real self-tests missing')
    diagnostics = prep['diagnostics']
    need(set(diagnostics) == {'compiler', 'selfTest'}, 'original compiler/self-test observations missing')
    for observed in diagnostics.values():
        need(set(observed) == {'returncode', 'stdout', 'stderr', 'stdoutTruncated', 'stderrTruncated'}
             and type(observed['returncode']) is int and observed['returncode'] == 0
             and all(isinstance(observed[key], str) and len(observed[key]) <= 16384 for key in ('stdout', 'stderr'))
             and type(observed['stdoutTruncated']) is bool and type(observed['stderrTruncated']) is bool, 'helper compilation/self-test diagnostic differs')
    check = diagnostics['selfTest']
    need(check['stdoutTruncated'] is False and check['stderrTruncated'] is False, 'self-test output must be complete')
    proof = json.loads(check['stdout'])
    need(proof == {'schema': 1, 'kind': KIND, 'status': 'self-test-passed', 'selfTests': prep['selfTests'], 'nativeActions': False}
         and type(proof['schema']) is int and type(proof['selfTests']) is int and proof['nativeActions'] is False,
         'actual compiled self-test receipt differs')
    need(prep['sourceSha256'] == summary.get('sourceFileHashes', {}).get(SWIFT), 'compiled helper source differs')
    prepared = summary.get('keychainConsentPreparedAt')
    need(positive(prepared) and summary['startedAt'] <= prepared <= summary['keychainScope']['startedAt'] <= old['startedAt'],
         'helper compilation must finish before immutable65 scope')
    keychain = summary['keychain']; owned = verify_closed_admission(keychain, summary, old, new)
    need(keychain.get('privateMaterialReleased') is True and keychain.get('consentAdmissionIssued') is True
         and keychain.get('consentMaterialConsumed') is True
         and keychain.get('consentScope') == 'only actual signed66-read after closed immutable65 replacement',
         'single-use private material lifetime was not verified')
    creation = keychain.get('consentResourceCreation', {})
    need(set(creation) == {'filename', 'size', 'sha256'} and creation.get('filename') == CREATE_RAW
         and positive(creation.get('size')) and creation['size'] <= 65536 and SHA.fullmatch(creation.get('sha256', '')),
         'raw creation byte identity required')
    need('keychainConsent' not in old, 'immutable65 must never receive consent capability')
    bridge = new.get('keychainConsent', {})
    need(set(bridge) == {'schema', 'kind', 'fixtureOnly', 'helper', 'resource', 'launchAt', 'deadline', 'driverPID', 'pipeBinding', 'targetPID', 'helperPID',
                         'helperExit', 'killedAtDeadline', 'raw', 'events', 'receipt', 'secretTransport'}, 'exact private bridge receipt required')
    need(type(bridge.get('schema')) is int and bridge['schema'] == 1 and bridge['kind'] == KIND and bridge['fixtureOnly'] is True
         and bridge['secretTransport'] == 'anonymous-pipe' and bridge['resource'] == owned, 'bridge does not bind owned resource')
    need(bridge['helper'] == {'sha256': prep['sha256'], 'sourceSha256': prep['sourceSha256']}, 'actual helper bytes differ')
    need(bridge['helperExit'] == {'code': 0, 'signal': None} and type(bridge['helperExit']['code']) is int
         and bridge['killedAtDeadline'] is False and positive(bridge['helperPID']), 'actual helper successful exit missing')
    need(positive(bridge['targetPID']) and bridge['targetPID'] == new['process']['pid']
         and bridge['helperPID'] != bridge['targetPID'], 'later migration target PID differs')
    need(positive(bridge['driverPID']) and bridge['driverPID'] == new['process']['parentPid']
         and bridge['pipeBinding'] == keychain.get('consentPipeBinding'), 'actual driver and created endpoint binding differ')
    pipe_binding(bridge['pipeBinding'], owned['uid'], bridge['driverPID'])
    rawfile = bridge['raw']
    need(isinstance(rawfile, dict) and set(rawfile) == {'name', 'size', 'sha256'} and rawfile.get('name') == RAW
         and positive(rawfile.get('size')) and rawfile['size'] <= 65536 and SHA.fullmatch(rawfile.get('sha256', '')),
         'raw native consent byte identity missing')
    events = bridge['events']
    need(isinstance(events, dict) and set(events) == {'name', 'size', 'sha256'} and events.get('name') == EVENTS
         and positive(events.get('size')) and events['size'] <= 65536 and SHA.fullmatch(events.get('sha256', '')),
         'original native action events identity missing')
    receipt = bridge['receipt']
    need(set(receipt) == {'schema', 'kind', 'mode', 'fixtureOnly', 'status', 'resource', 'selection', 'target', 'targetRevalidated',
                         'resourceOnlyConsent', 'requestPIDNotProvenByName', 'systemOwner', 'prompt', 'discovery', 'actions', 'timing', 'secretTransport'},
         'exact actual consent receipt required')
    need(type(receipt['schema']) is int and receipt['schema'] == 1 and receipt['kind'] == KIND and receipt['mode'] == 'consent'
         and receipt['fixtureOnly'] is True and receipt['status'] == 'allowed' and receipt['resource'] == owned
         and receipt['secretTransport'] == 'private-pipe' and receipt['targetRevalidated'] is True
         and receipt['resourceOnlyConsent'] is True and receipt['requestPIDNotProvenByName'] is True,
         'consent scope/status or honesty boundary differs')
    selected = receipt['selection']
    need(set(selected) == {'defaultPathSHA256', 'search'} and selected['defaultPathSHA256'] == owned['pathSHA256'], 'selected default is not created keychain')
    first = {'name': owned['name'] + '.keychain-db', 'pathSHA256': owned['pathSHA256'], 'isOwned': True}
    system = {'name': 'System.keychain', 'pathSHA256': hash_text(SYSTEM_PATH), 'isOwned': False}
    need(selected['search'] in ([first], [first, system]), 'foreign/duplicate search keychain is forbidden')
    for entry in selected['search']:
        need(type(entry['isOwned']) is bool, 'search ownership must be boolean')
    target = receipt['target']; proc = new['process']
    need(set(target) == {'pid', 'parentPid', 'uid', 'startSeconds', 'startMicroseconds', 'executablePathSHA256', 'executableSHA256'}, 'exact kernel target identity required')
    need(target['pid'] == proc['pid'] == bridge['targetPID'] and target['parentPid'] == proc['parentPid']
         and target['uid'] == owned['uid'] and all(positive(target[key]) for key in ('pid', 'parentPid', 'uid', 'startSeconds'))
         and type(target['startMicroseconds']) is int and 0 <= target['startMicroseconds'] < 1000000
         and target['executablePathSHA256'] == hash_text(proc['executable'])
         and target['executableSHA256'] == new['installed']['executableSha256'], 'kernel target does not bind later installed migration')
    owner = receipt['systemOwner']
    need(set(owner) == {'pid', 'uid', 'startSeconds', 'startMicroseconds', 'bundleID', 'appleCodeVerified', 'executablePathSHA256', 'windowID', 'bounds'},
         'exact system dialog owner required')
    need(all(positive(owner[key]) for key in ('pid', 'uid', 'startSeconds', 'windowID'))
         and owner['uid'] == owned['uid'] and owner['pid'] not in (target['pid'], bridge['helperPID'])
         and type(owner['startMicroseconds']) is int and 0 <= owner['startMicroseconds'] < 1000000
         and owner['bundleID'] == 'com.apple.SecurityAgent' and owner['appleCodeVerified'] is True
         and owner['executablePathSHA256'] == hash_text(SECURITY_PATH), 'unverified or foreign system dialog owner')
    bounds = owner['bounds']
    need(set(bounds) == {'x', 'y', 'width', 'height'} and all(type(v) in (int, float) and math.isfinite(v) for v in bounds.values())
         and bounds['width'] > 0 and bounds['height'] > 0, 'actual system window geometry absent')
    prompt = receipt['prompt']
    need(set(prompt) == {'texts', 'buttons', 'secureFields'} and type(prompt['secureFields']) is int and prompt['secureFields'] == 1,
         'one actual secure input required')
    texts = ['Mouse wants to use your confidential information stored in “Mouse Safe Storage” in your keychain.',
             'To allow this, enter the “' + owned['name'] + '” keychain password.', 'Password:']
    need(isinstance(prompt['texts'], list) and len(prompt['texts']) == 3 and set(prompt['texts']) == set(texts)
         and isinstance(prompt['buttons'], list) and len(prompt['buttons']) == 4
         and set(prompt['buttons']) == {'Help', 'Always Allow', 'Deny', 'Allow'}, 'unique resource prompt or exact buttons differ')
    actions = receipt['actions']
    expected = {'secureValueWrites': 1, 'allowPresses': 1, 'button': 'Allow', 'action': 'AXPress', 'valueWriteResult': 0,
                'pressResult': 0, 'secretReadbacks': 0, 'alwaysAllowPresses': 0, 'aclOperations': 0, 'loginKeychainOperations': 0,
                'permissionRequests': 0, 'fallbacks': 0}
    need(actions == expected and all(type(actions[key]) is int for key in expected if type(expected[key]) is int),
         'only one successful ordinary Allow is permitted')
    timing = receipt['timing']
    need(set(timing) == {'launchAt', 'deadline', 'helperStartedAt', 'promptObservedAt', 'actionAt', 'completedAt'}
         and all(positive(value) for value in timing.values()), 'exact bounded chronology required')
    need(bridge['launchAt'] == timing['launchAt'] and bridge['deadline'] == timing['deadline']
         and positive(bridge['launchAt']) and positive(bridge['deadline']) and timing['deadline'] == timing['launchAt'] + 20000
         and new['startedAt'] <= timing['launchAt'] <= timing['helperStartedAt'] <= timing['promptObservedAt'] <= timing['actionAt'] <= timing['completedAt'] < timing['deadline']
         and timing['actionAt'] <= proc['observedAt'] < new['completedAt'], 'action escaped original shell deadline or later process observation')
    discovery = receipt['discovery']
    need(isinstance(discovery, dict) and set(discovery) == {'attempts', 'transientReadFailures', 'lastTransientRead'}
         and positive(discovery['attempts']) and discovery['attempts'] <= 12000
         and type(discovery['transientReadFailures']) is int and 0 <= discovery['transientReadFailures'] < discovery['attempts'],
         'bounded pre-action discovery counts required')
    last = discovery['lastTransientRead']
    if discovery['transientReadFailures'] == 0:
        need(last is None, 'no failed discovery read was recorded')
    else:
        need(isinstance(last, dict) and set(last) == {'operation', 'attribute', 'status', 'at'}
             and last['operation'] == 'AXUIElementCopyAttributeValue'
             and last['attribute'] in {'AXPosition', 'AXSize', 'AXWindows', 'AXRole', 'AXSubrole', 'AXEnabled',
                                       'AXValue', 'AXTitle', 'AXDescription', 'AXChildren'}
             and type(last['status']) is int and last['status'] == -25204 and positive(last['at'])
             and timing['helperStartedAt'] <= last['at'] <= timing['promptObservedAt'],
             'only cannotComplete reads before prompt selection may be retried')
    start_ms = target['startSeconds'] * 1000 + target['startMicroseconds'] // 1000
    need(timing['launchAt'] - 1000 <= start_ms <= timing['helperStartedAt'], 'candidate birth does not bind this actual launch')
    need(summary['predecessorExitBeforeReplacement']['observedAt'] <= summary['replacement']['at']
         <= summary['coldNetworkDeniedAt'] <= timing['launchAt'], 'consent occurred before verified closed replacement')
    no_private_fields(bridge)
    return True
