"""Mutation regressions for the independent signed profile/v1-vault reader."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('account65_evidence', Path(__file__).with_name('mouse666-account-upgrade-evidence.py'))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)


def avatar_receipt(kind, *, version='6.0.65', pid=101, at=1700000000106, route='guest', log_name='account-upgrade65-register-app.log'):
    """Synthetic contract example only; never a claim of native UI execution."""
    preset = 'mouse-m01-max'
    profile = {'avatarChoicePending': kind != 'already-initialized', 'avatarPresent': False, 'avatarPresetId': None,
               'avatarSha256': None, 'preservedSha256': 'a' * 64}
    def state(*, controls=(), modal=False, settings=False, selected=False, chosen=False):
        p = {**profile, **({'avatarChoicePending': False, 'avatarPresent': True, 'avatarPresetId': preset, 'avatarSha256': 'b' * 64} if chosen else {})}
        return {'profile': p, 'picker': {'present': True, 'open': modal, 'modal': modal, 'cancelReady': modal},
                'ui': {'documentTimeOrigin': 1000, 'readyState': 'complete', 'mouseReady': True, 'avatarRendererOpen': modal,
                       'settingsRendererOpen': settings, 'settingsOpen': settings, 'settingsModal': False, 'otherModalCount': 0,
                       'controls': {key: key in controls for key in reader.AVATAR_CONTROLS},
                       'candidate': {'presetId': preset, 'rarity': 'common', 'unlocked': True} if modal else None,
                       'selectedPresetId': preset if selected else None}}
    row = {'schema': 2, 'version': version, 'pid': pid, 'method': 'owned loopback CDP visible profile initialization',
           'path': kind, 'startedAt': at, 'deadlineAt': at + 20000, 'performed': kind != 'already-initialized', 'complete': True, 'inputs': []}
    if kind == 'already-initialized':
        row['initial'] = state(); row['after'] = state()
    elif kind == 'first-run-skip':
        row['initial'] = state(); row['before'] = state(controls=['skip'], modal=True)
        steps = [('skip', row['before'])]; row['after'] = state(); row['after']['profile']['avatarChoicePending'] = False
    else:
        text = ("Error occurred in handler for 'mouse:settings-overlay': Error: Settings document is navigating\n"
                '    at set (/owned/Applications/Mouse Browser.app/Contents/Resources/app.asar/mouse-settings-overlay.cjs:44:28)\nMOUSE_READY 6.0.65\n')
        row['startup'] = {'schema': 1, 'pid': pid, 'logName': log_name, 'prefixBytes': len(text.encode()),
                          'prefixSha256': hashlib.sha256(text.encode()).hexdigest(), 'rejectionLine': 1, 'readyLine': 3,
                          'originalFrame': True, 'rejectedBeforeReady': True}
        row['accountRoute'] = route; row['selectedPresetId'] = preset
        row['initial'] = state(controls=['settings']); row['before'] = state(controls=['settings']); row['before']['startup'] = copy.deepcopy(row['startup'])
        steps = [('settings', row['before']), ('accountPage', state(controls=['accountPage'], settings=True))]
        if route == 'signed':
            steps.extend([('editProfile', state(controls=['editProfile'], settings=True)), ('profilePicker', state(controls=['profilePicker'], settings=True))])
        else:
            steps.append(('guestPicker', state(controls=['guestPicker'], settings=True)))
        steps.extend([('preset', state(controls=['choose'], modal=True, settings=True)), ('choose', state(controls=['choose'], modal=True, settings=True, selected=True))])
        row['selected'] = state(controls=['closeSettings'], settings=True, chosen=True)
        steps.append(('closeSettings', row['selected'])); row['after'] = state(chosen=True)
    if kind != 'already-initialized':
        for i, (step, before) in enumerate(steps):
            selector = '#mouse-avatar-grid .avatar-picker-item[data-preset-id="' + preset + '"]' if step == 'preset' else reader.AVATAR_CONTROLS[step]
            row['inputs'].append({'step': step, 'selector': selector, 'before': copy.deepcopy(before), 'source': 'CDP Input.dispatchMouseEvent',
                                  'postedAt': at + i + 1, 'completedAt': at + i + 1, 'events': [{'type': 'click', 'trusted': True, 'selector': selector}]})
    row['completedAt'] = at + len(row['inputs']) + 2; row['lastObserved'] = copy.deepcopy(row['after'])
    return row


def fixture():
    binding = {'sha': 'a' * 40, 'runId': '101', 'attempt': '1'}
    execution = {'sha': 'b' * 40, 'runId': '102', 'attempt': '2'}
    package = {'name': reader.PACKAGE, 'size': 140000000, 'sha256': 'c' * 64}
    old_package = {key: reader.BASELINE[key] for key in ('name', 'size', 'sha256')}
    origin, owner = 'http://127.0.0.1:17891', 2
    directory = '/private/runner/signed/Profile'
    executable = '/private/runner/signed/Applications/Mouse Browser.app/Contents/MacOS/Mouse Browser'
    account = {'phase': 'authenticated', 'accountId': owner, 'recoveryPending': False, 'busy': False}
    vault = {'configured': True, 'accountBound': True, 'accountId': owner, 'unlocked': False}
    blob = lambda char: {'size': 1400, 'sha256': char * 64, 'format': 1, 'accountId': owner}
    process = lambda pid, at: {'pid': pid, 'parentPid': 90, 'executable': executable, 'raw': f'{pid} 90 {executable}', 'observedAt': at}
    documents = [{'id': 'tab-' + str(i), 'targetId': 'old-' + str(i), 'url': origin + '/fixture/chat?i=' + str(i), 'timeOrigin': 110 + i,
                  'localSha256': 'f' * 64, 'cookieSha256': 'e' * 64, 'draftSha256': 'd' * 64} for i in range(4)]
    cold = [{**row, 'targetId': 'new-' + str(i), 'timeOrigin': 310 + i} for i, row in enumerate(documents)]
    rooms = {'active': 'room1', 'items': [{'id': 'room1', 'name': 'Room', 'tree': {'id': 'p1'}, 'slots': {'p1': 'tab-0'}}]}

    def offer(username, locked):
        return {'origin': origin, 'username': username, 'saved': True, 'lockedBefore': locked, 'lockedAfter': locked,
                'method': 'trusted CDP page input and the real Save button', 'prompt': {'open': True, 'inputs': 0, 'managerOpen': False},
                'events': [{'type': 'input', 'id': name, 'trusted': True} for name in ('owned65-user', 'owned65-password')]
                + [{'type': 'submit', 'id': 'owned65-form', 'trusted': True}]}

    def raw(mode, version, pid, started, finished, package_fact, asar):
        installed = {'executableSha256': '1' * 64, 'asarSha256': asar * 64, 'nativeAddonSha256': '3' * 64}
        observed = {name: {'size': 1000, 'sha256': installed[key]} for name, key in (('executable', 'executableSha256'), ('asar', 'asarSha256'), ('nativeAddon', 'nativeAddonSha256'))}
        return {'schema': 1, 'fixtureOnly': True, 'physicalUserInputVerified': False, 'ok': True, 'mode': mode, 'version': version,
                'platform': 'darwin', 'arch': 'arm64', 'source': binding, 'execution': execution, 'package': package_fact, 'installed': installed,
                'identity': {'version': version, 'platform': 'darwin', 'arch': 'arm64', 'test': True}, 'installedObserved': observed,
                'process': process(pid, started + 20), 'nativeExit': {'code': 0, 'signal': None}, 'startedAt': started, 'completedAt': finished,
                'workspaceClosed': {'size': 1600, 'sha256': '5' * 64}, 'primaryBefore': blob('6'), 'primaryClosed': blob('7'),
                'profileBase': '/private/runner/signed/Profile', 'directory': directory, 'selector': {'v': 5, 'accountId': owner, 'guestIsolated': True, 'guestGeneration': None, 'bindings': [{'accountId':owner,'storage':'base'}], 'selectedStorage':'base'},
                'account': account, 'vaultBefore': vault, 'markerSha256': 'f' * 64}

    old = raw('write', '6.0.65', 103, 100, 200, old_package, '2')
    old.update(before=documents, after=copy.deepcopy(documents), roomsBefore=rooms, roomsAfter=copy.deepcopy(rooms), saved=offer('mouse665-upgrade-old', False), controls=[],
               registration={'accountId': owner, 'original': process(101, 105), 'originalExit': {'code': 0, 'signal': None}, 'relaunched': process(102, 115), 'relaunchedQuitObserved': True})
    live = [{**row,'draftSha256':hashlib.sha256(('owned-draft-' + str(i)).encode()).hexdigest()} for i,row in enumerate(documents)]
    old['registration'].update(samePid=101, guest={'phase':'guest','accountId':None}, registeredAt=114, authenticated=copy.deepcopy(account),
                               reopened=copy.deepcopy(account), restartExit={'code':0,'signal':None}, binding=copy.deepcopy(old['selector']),
                               before=live,after=copy.deepcopy(live),workspace=copy.deepcopy(rooms),workspaceAfter=copy.deepcopy(rooms))
    new = raw('read', '6.0.66', 104, 300, 400, package, '4')
    new.update(primaryBefore=blob('7'), primaryAfterLockedSave=blob('7'), primaryAfterExplicitKey=blob('8'), primaryClosed=blob('8'),
               cold=cold, after=copy.deepcopy(cold), coldRooms=copy.deepcopy(rooms), roomsAfter=copy.deepcopy(rooms),
               coldAt=330, noAutomaticAuth={'login': False, 'unlock': False, 'welcomeTargets': 0}, networkEnabled={'deny': False, 'at': 340},
               controls=[{'deny': False, 'at': 340}], savedWhileLocked=offer('mouse665-upgrade-new', True),
               pending={'size': 900, 'sha256': '9' * 64, 'plaintextPresent': False}, singleExplicitUnlock=True, accountAfter=copy.deepcopy(account),
               reveal=[{'entryId': entry, 'username': username, 'authorized': True, 'matches': True, 'length': 32} for entry, username in [('id-old', 'mouse665-upgrade-old'), ('id-new', 'mouse665-upgrade-new'), ('id-old', 'mouse665-upgrade-old')]])
    closed = {key: old['primaryClosed'][key] for key in ('size', 'sha256')}
    summary = {'schema': 1, 'version': '6.0.66', 'passed': True, 'actualSignedIn65Upgrade': True, 'fixtureOnly': True,
               'physicalUserDeviceVerified': False, 'source': binding, 'execution': execution, 'package': package, 'baseline': reader.BASELINE,
               'installed65': old['installed'], 'installed66': new['installed'], 'replacement': {'before': closed, 'after': copy.deepcopy(closed), 'accountId': owner, 'directory': directory, 'at': 250},
               'coldNetworkDeniedAt': 290, 'completedAt': 420}
    summary['keychainScope'] = {'enabled': True, 'boundary': 'before actual65 registration through actual66 signed read and native exit',
                                'oldWriteInsideScope': True, 'newReadBeforeRestore': True, 'startedAt': 95, 'nativeExitedAt': 401}
    summary['keychainNativeExit'] = {'rawLifecycleVerified': True, 'fourDistinctNativeProcessesVerified': True,
                                    'pids': [101, 102, 103, 104], 'ownedBundleEmpty': True, 'confirmedBeforeRestore': True}
    summary['predecessorExitBeforeReplacement'] = {'pid': 103, 'ownedBundleEmpty': True, 'observedAt': 220}
    summary['keychain'] = {key: True for key in ('testOnly', 'originalSelectionStoredInMemoryOnly', 'activated', 'scenarioSucceeded',
                          'restored', 'ownedProcessesExitedBeforeRestore', 'ownedKeychainRemoved', 'restoredAfterRemoval', 'cleanupSucceeded', 'ok')}
    summary['keychain'].update(schema=1, loginKeychainModified=False, isolatedSearchCount=1, originalSearchCount=2,
                               originalSelectionSHA256='a' * 64, cleanupErrors=[], cleanupDiagnostics=[])
    server = {'schema': 1, 'version': '6.0.65', 'fixtureOnly': True, 'origin': origin, 'completed': True, 'persistentDeviceSessions': 1,
              'issuerSha256': 'a' * 64, 'activeSessions': 1, 'controls': [{'deny': True, 'at': 289}, {'deny': False, 'at': 339}],
              'requests': [{'method': 'POST', 'pathname': '/v1/accounts/register', 'status': 200, 'denied': False, 'at': 110},
                           {'method': 'GET', 'pathname': '/v1/accounts/me', 'status': 503, 'denied': True, 'at': 315}], 'startedAt': 90, 'completedAt': 410}
    values = consent_fixture((summary, old, new, server, binding, execution))
    old['initialAvatars'] = [avatar_receipt('first-run-skip', pid=101, at=old['startedAt'] + 6),
                             avatar_receipt('already-initialized', pid=103, at=old['startedAt'] + 25, log_name='account-upgrade65-signed-write-app.log')]
    new['initialAvatars'] = [avatar_receipt('already-initialized', version='6.0.66', pid=104, at=new['startedAt'] + 25, log_name='account-upgrade66-signed-read-app.log')]
    return values


def consent_fixture(values):
    """Synthetic contract example only; this never claims a native action."""
    summary, old, new, server, binding, execution = values
    epoch = 1700000000000
    time_keys = {'at', 'registeredAt', 'startedAt', 'completedAt', 'observedAt', 'nativeExitedAt', 'coldAt', 'coldNetworkDeniedAt'}
    # The same dictionaries can occur in two receipts; visit each object once.
    seen = set()
    def once(value):
        if not isinstance(value, (dict, list)) or id(value) in seen:
            return
        seen.add(id(value))
        if isinstance(value, dict):
            for key, item in value.items():
                if key in time_keys and type(item) is int:
                    value[key] += epoch
                else:
                    once(item)
        else:
            for item in value:
                once(item)
    for value in values[:4]:
        once(value)
    c = reader.CONSENT
    owned = {'name': 'mouse665-consent-' + 'a' * 32, 'nonce': 'a' * 32, 'pathSHA256': '9' * 64,
             'uid': 501, 'directoryDevice': 1, 'directoryInode': 2, 'fileDevice': 1, 'fileInode': 3}
    endpoint = lambda number, access, nonblocking: {'device': '0', 'inode': str(number), 'linkCount': '0',
                                                  'accessMode': access, 'nonblocking': nonblocking}
    pipes = {'origin': 'python-os.pipe', 'creatorPID': 80, 'creatorUID': 501, 'endpoints': {
        'materialRead': endpoint(2**63 + 1, 'read', False),
        'packetRead': endpoint(2**63 + 2, 'read', False),
        'packetWrite': endpoint(2**63 + 3, 'write', True)}}
    creation = {'schema': 1, 'kind': c.KIND, 'mode': 'create', 'fixtureOnly': True, 'status': 'created',
                'resource': owned, 'secretTransport': 'private-pipe', 'secretReadbacks': 0,
                'aclOperations': 0, 'loginKeychainOperations': 0}
    creation_bytes = (json.dumps(creation) + '\n').encode()
    summary['startedAt'] = epoch + 90
    summary['keychainConsentPreparedAt'] = epoch + 92
    self_test = {'schema': 1, 'kind': c.KIND, 'status': 'self-test-passed', 'selfTests': 50, 'nativeActions': False}
    observation = lambda text: {'returncode': 0, 'stdout': text, 'stderr': '', 'stdoutTruncated': False, 'stderrTruncated': False}
    summary['keychainConsentPreparation'] = {'status': 'prepared', 'fixtureOnly': True, 'sha256': 'c' * 64,
        'sourceSha256': 'd' * 64, 'selfTests': 50, 'diagnostics': {'compiler': observation(''), 'selfTest': observation(json.dumps(self_test) + '\n')}}
    summary['sourceFileHashes'] = {c.SWIFT: 'd' * 64}
    summary['keychain'].update(ownedConsentResource=owned, privateMaterialReleased=True, consentAdmissionIssued=True,
        consentMaterialConsumed=True, consentScope='only actual signed66-read after closed immutable65 replacement',
        consentResourceCreation={'filename': c.CREATE_RAW, 'size': len(creation_bytes), 'sha256': hashlib.sha256(creation_bytes).hexdigest()},
        consentPipeBinding=pipes)
    summary['keychain']['consentClosedAdmission'] = {'schema': 1, 'fixtureOnly': True, 'status': 'unchanged',
        'boundary': {'mode': 'read', 'version': '6.0.66', 'predecessorExited': True,
            'predecessorPID': old['process']['pid'], 'closedAt': summary['predecessorExitBeforeReplacement']['observedAt'],
            'replacementAt': summary['replacement']['at'], 'coldNetworkDeniedAt': summary['coldNetworkDeniedAt']},
        'before': {'observedAt': epoch + 290, 'processes': []}, 'after': {'observedAt': epoch + 291, 'processes': []},
        'resource': owned, 'authentication': None}
    timing = {key: epoch + value for key, value in {'launchAt': 301, 'deadline': 20301, 'helperStartedAt': 302,
              'promptObservedAt': 305, 'actionAt': 308, 'completedAt': 310}.items()}
    native = {'schema': 1, 'kind': c.KIND, 'mode': 'consent', 'fixtureOnly': True, 'status': 'allowed', 'resource': owned,
        'selection': {'defaultPathSHA256': owned['pathSHA256'], 'search': [{'name': owned['name'] + '.keychain-db',
            'pathSHA256': owned['pathSHA256'], 'isOwned': True}]},
        'target': {'pid': 104, 'parentPid': 90, 'uid': 501, 'startSeconds': 1700000000, 'startMicroseconds': 301000,
            'executablePathSHA256': c.hash_text(new['process']['executable']), 'executableSHA256': new['installed']['executableSha256']},
        'targetRevalidated': True, 'resourceOnlyConsent': True, 'requestPIDNotProvenByName': True,
        'systemOwner': {'pid': 111, 'uid': 501, 'startSeconds': 1700000000, 'startMicroseconds': 303000,
            'bundleID': 'com.apple.SecurityAgent', 'appleCodeVerified': True, 'executablePathSHA256': c.hash_text(c.SECURITY_PATH),
            'windowID': 529, 'bounds': {'x': 295, 'y': 155, 'width': 434, 'height': 186}},
        'prompt': {'texts': ['Mouse wants to use your confidential information stored in “Mouse Safe Storage” in your keychain.',
            'To allow this, enter the “' + owned['name'] + '” keychain password.', 'Password:'],
            'buttons': ['Help', 'Always Allow', 'Deny', 'Allow'], 'secureFields': 1},
        'discovery': {'attempts': 1, 'transientReadFailures': 0, 'lastTransientRead': None},
        'actions': {'secureValueWrites': 1, 'allowPresses': 1, 'button': 'Allow', 'action': 'AXPress',
            'valueWriteResult': 0, 'pressResult': 0, 'secretReadbacks': 0, 'alwaysAllowPresses': 0,
            'aclOperations': 0, 'loginKeychainOperations': 0, 'permissionRequests': 0, 'fallbacks': 0},
        'timing': timing, 'secretTransport': 'private-pipe'}
    native_bytes = (json.dumps(native) + '\n').encode()
    events = consent_events(native)
    new['keychainConsent'] = {'schema': 1, 'kind': c.KIND, 'fixtureOnly': True,
        'helper': {'sha256': 'c' * 64, 'sourceSha256': 'd' * 64}, 'resource': owned,
        'launchAt': timing['launchAt'], 'deadline': timing['deadline'], 'driverPID': 90, 'pipeBinding': pipes,
        'targetPID': 104, 'helperPID': 110, 'helperExit': {'code': 0, 'signal': None}, 'killedAtDeadline': False,
        'raw': {'name': c.RAW, 'size': len(native_bytes), 'sha256': hashlib.sha256(native_bytes).hexdigest()},
        'events': {'name': c.EVENTS, 'size': len(events), 'sha256': hashlib.sha256(events).hexdigest()},
        'receipt': native, 'secretTransport': 'anonymous-pipe'}
    return values


def consent_events(native):
    rows = []
    for i, phase in enumerate(('will-call-write', 'returned-write', 'will-call-allow', 'returned-allow')):
        written, pressed = int(i >= 1), int(i >= 3)
        rows.append({'schema': 1, 'kind': reader.CONSENT.KIND + '-event', 'fixtureOnly': True, 'phase': phase,
            'progress': {'secureValueWriteAttempts': written, 'secureValueWriteReturns': written, 'secureValueWrites': written,
                'allowPressAttempts': pressed, 'allowPressReturns': pressed, 'allowPresses': pressed,
                'valueWriteResult': 0 if written else None, 'pressResult': 0 if pressed else None,
                'lastObservedAt': native['timing']['promptObservedAt'] + i}})
    return b''.join((json.dumps(row, separators=(',', ':')) + '\n').encode() for row in rows)


class SignedAccountUpgradeEvidenceTests(unittest.TestCase):
    def test_complete_bounded_owned_example_passes(self):
        self.assertTrue(reader.verify_facts(*fixture()))

    def test_visible_guest_and_signed65_paths_validate_independently(self):
        for route in ('guest', 'signed'):
            row = avatar_receipt('settings-common-avatar', route=route)
            self.assertTrue(reader.avatar_initialization(row, version='6.0.65', pid=101, started=row['startedAt'] - 1,
                                                       completed=row['completedAt'] + 1, log_name='account-upgrade65-register-app.log'))

    def test_manual_avatar_fields_survive_registration_and_cold_migration(self):
        values = fixture(); summary, old, new, server, _, _ = values
        old['initialAvatars'][0] = avatar_receipt('settings-common-avatar', at=old['startedAt'] + 6)
        chosen = old['initialAvatars'][0]['after']['profile']
        for receipt in (old['initialAvatars'][1], new['initialAvatars'][0]):
            for key in ('initial', 'after', 'lastObserved'):
                receipt[key]['profile'] = copy.deepcopy(chosen)
        server['requests'][0]['at'] = old['initialAvatars'][0]['completedAt']
        self.assertTrue(reader.verify_facts(*values))
        new['initialAvatars'][0]['initial']['profile']['avatarSha256'] = 'c' * 64
        with self.assertRaises(ValueError):
            reader.verify_facts(*values)

    def manual_rejected(self, mutate):
        row = avatar_receipt('settings-common-avatar'); mutate(row)
        with self.assertRaises((ValueError, KeyError, TypeError)):
            reader.avatar_initialization(row, version='6.0.65', pid=101, started=1700000000105,
                                         completed=1700000000200, log_name='account-upgrade65-register-app.log')

    def test_avatar_reader_rejects_missing_extra_reordered_and_untrusted_clicks(self):
        for index in range(6):
            self.manual_rejected(lambda row: row['inputs'].pop(index))
            self.manual_rejected(lambda row: row['inputs'].insert(index, copy.deepcopy(row['inputs'][index])))
            self.manual_rejected(lambda row: row['inputs'][index]['events'][0].__setitem__('trusted', False))
            self.manual_rejected(lambda row: row['inputs'][index]['events'][0].__setitem__('trusted', 1))
            self.manual_rejected(lambda row: row['inputs'][index].__setitem__('source', 'javascript-click'))
        self.manual_rejected(lambda row: row['inputs'].reverse())
        self.manual_rejected(lambda row: row['inputs'][0].__setitem__('selector', '#wrong-control'))

    def test_avatar_reader_refuses_the_nonexistent_predecessor_account_nav_item(self):
        def stale_selector(row):
            selector = '#settings-dialog .settings-nav-item[data-settings-page="account"]'
            row['inputs'][1]['selector'] = selector
            row['inputs'][1]['events'][0]['selector'] = selector
        self.manual_rejected(stale_selector)

    def test_avatar_reader_refuses_pending_closed_false_success_or_unrelated_changes(self):
        self.manual_rejected(lambda row: row['after']['profile'].__setitem__('avatarChoicePending', True))
        self.manual_rejected(lambda row: row['after']['profile'].__setitem__('preservedSha256', 'f' * 64))
        self.manual_rejected(lambda row: row['inputs'][3]['before']['profile'].__setitem__('avatarPresent', True))
        self.manual_rejected(lambda row: row['after']['ui'].__setitem__('settingsOpen', True))
        self.manual_rejected(lambda row: row['after']['ui'].__setitem__('documentTimeOrigin', 2000))
        self.manual_rejected(lambda row: row['inputs'][3]['before']['ui']['candidate'].__setitem__('rarity', 'rare'))
        self.manual_rejected(lambda row: row['inputs'][4]['before']['ui'].__setitem__('selectedPresetId', 'mouse-f01-other'))
        self.manual_rejected(lambda row: row['inputs'][0]['before']['ui']['controls'].__setitem__('settings', False))

    def test_avatar_reader_requires_original_deadline_complete_document_and_owned65_refusal(self):
        self.manual_rejected(lambda row: row.__setitem__('schema', 1))
        self.manual_rejected(lambda row: row.__setitem__('version', '6.0.66'))
        self.manual_rejected(lambda row: row.__setitem__('deadlineAt', row['deadlineAt'] + 1000))
        self.manual_rejected(lambda row: row['inputs'][0].__setitem__('postedAt', row['deadlineAt']))
        self.manual_rejected(lambda row: row['inputs'][0]['before']['ui'].__setitem__('readyState', 'interactive'))
        self.manual_rejected(lambda row: row['startup'].__setitem__('pid', 999))
        self.manual_rejected(lambda row: row['startup'].__setitem__('logName', 'account-upgrade65-signed-write-app.log'))
        self.manual_rejected(lambda row: row['startup'].__setitem__('readyLine', 1))
        self.manual_rejected(lambda row: row['startup'].__setitem__('originalFrame', False))
        self.manual_rejected(lambda row: row['startup'].__setitem__('rejectedBeforeReady', False))

    def test_avatar_reader_replays_original_owned_log_prefix_without_matching_later_text(self):
        row = avatar_receipt('settings-common-avatar')
        text = ("Error occurred in handler for 'mouse:settings-overlay': Error: Settings document is navigating\n"
                '    at set (/owned/Applications/Mouse Browser.app/Contents/Resources/app.asar/mouse-settings-overlay.cjs:44:28)\nMOUSE_READY 6.0.65\n')
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / row['startup']['logName']; path.write_text(text + 'MOUSE_EXIT_SAVED\nMOUSE_APP_QUIT\n')
            reader.verify_avatar_startup_log(row, directory)
            path.write_text(text.replace(':44:28', ':39:28'))
            with self.assertRaises(ValueError):
                reader.verify_avatar_startup_log(row, directory)

    def test_all_three_initializations_bind_actual_pids_and_order_before_their_work(self):
        self.rejected(lambda s, o, n, f, b, e: o['initialAvatars'].pop())
        self.rejected(lambda s, o, n, f, b, e: n['initialAvatars'][0].__setitem__('pid', 103))
        self.rejected(lambda s, o, n, f, b, e: o['initialAvatars'][0].__setitem__('startedAt', o['startedAt']))
        self.rejected(lambda s, o, n, f, b, e: f['requests'][0].__setitem__('at', o['startedAt']))

    def rejected(self, mutate):
        values = copy.deepcopy(fixture())
        mutate(*values)
        with self.assertRaises((ValueError, KeyError, TypeError)):
            reader.verify_facts(*values)

    def test_every_reveal_requires_its_own_strict_authorization_acknowledgement(self):
        for index in range(3):
            self.rejected(lambda s, o, n, f, b, e: n['reveal'][index].pop('authorized'))
            for value in (False, None, 1, 'true'):
                self.rejected(lambda s, o, n, f, b, e: n['reveal'][index].__setitem__('authorized', value))

    def test_wrong_candidate_source_and_execution_each_fail(self):
        for field in ('source', 'execution'):
            self.rejected(lambda s, o, n, f, b, e: n.__setitem__(field, {'sha': '0' * 40, 'runId': '1', 'attempt': '1'}))

    def test_guest_profile_is_not_a_signed_in_upgrade(self):
        self.rejected(lambda s, o, n, f, b, e: n['account'].__setitem__('phase', 'guest'))
        self.rejected(lambda s, o, n, f, b, e: n.__setitem__('directory', n['profileBase'] + '/mouse-guest'))

    def test_wrong_process_bytes_or_abnormal_exit_fail(self):
        self.rejected(lambda s, o, n, f, b, e: n['process'].__setitem__('raw', '999 90 /other/app'))
        self.rejected(lambda s, o, n, f, b, e: n['installedObserved']['asar'].__setitem__('sha256', '0' * 64))
        self.rejected(lambda s, o, n, f, b, e: o.__setitem__('nativeExit', {'code': None, 'signal': 'SIGTERM'}))
        self.rejected(lambda s, o, n, f, b, e: n.__setitem__('nativeExit', {'code': False, 'signal': None}))

    def test_missing_actual65_registration_relaunch_fails(self):
        self.rejected(lambda s, o, n, f, b, e: o['registration'].__setitem__('relaunchedQuitObserved', False))
        self.rejected(lambda s, o, n, f, b, e: f.__setitem__('requests', []))

    def test_keychain_must_enclose_both_packages_and_all_native_exits(self):
        self.rejected(lambda s, o, n, f, b, e: s.pop('keychainScope'))
        self.rejected(lambda s, o, n, f, b, e: s['keychainScope'].__setitem__('startedAt', 150))
        self.rejected(lambda s, o, n, f, b, e: s['keychainScope'].__setitem__('nativeExitedAt', 399))
        self.rejected(lambda s, o, n, f, b, e: s['keychainNativeExit']['pids'].__setitem__(1, 999))
        self.rejected(lambda s, o, n, f, b, e: s['keychainNativeExit'].__setitem__('confirmedBeforeRestore', False))

    def test_actual65_auth_adopts_the_current_profile_in_place_then_explicitly_restarts(self):
        for changes in ({'samePid': 102}, {'registeredAt': 9999999999999}, {'restartExit': {'code': 1,'signal':None}},
                        {'reopened': {'phase':'guest'}}, {'workspaceAfter':{}}, {'authenticated': {'accountId':42}}):
            self.rejected(lambda s,o,n,f,b,e: o['registration'].update(changes))
        for field in ('targetId','localSha256','cookieSha256','draftSha256','url'):
            self.rejected(lambda s,o,n,f,b,e: o['registration']['after'][0].update({field:'a'*64}))
        for change in ({'v':4},{'v':5.0},{'guestIsolated':1},{'accountId':3},{'bindings':[]},{'selectedStorage':'mouse-guest'}):
            for which in ('binding','old','new'):
                self.rejected(lambda s,o,n,f,b,e: (o['registration']['binding'] if which=='binding' else (o if which=='old' else n)['selector']).update(change))

    def test_login_keychain_or_unconfirmed_restoration_cannot_pass(self):
        for field in ('ok', 'restored', 'ownedProcessesExitedBeforeRestore', 'ownedKeychainRemoved', 'restoredAfterRemoval'):
            with self.subTest(field=field):
                self.rejected(lambda s, o, n, f, b, e: s['keychain'].__setitem__(field, False))
        self.rejected(lambda s, o, n, f, b, e: s['keychain'].__setitem__('loginKeychainModified', True))
        self.rejected(lambda s, o, n, f, b, e: s['keychain'].__setitem__('cleanupErrors', ['unverified']))

    def test_old_helper_absence_must_be_observed_before_renaming_the_bundle(self):
        self.rejected(lambda s, o, n, f, b, e: s.pop('predecessorExitBeforeReplacement'))
        self.rejected(lambda s, o, n, f, b, e: s['predecessorExitBeforeReplacement'].__setitem__('ownedBundleEmpty', False))
        self.rejected(lambda s, o, n, f, b, e: s['predecessorExitBeforeReplacement'].__setitem__('observedAt', 260))
        self.rejected(lambda s, o, n, f, b, e: s['predecessorExitBeforeReplacement'].__setitem__('pid', 999))

    def test_changed_cookie_chat_room_or_live_document_fails(self):
        self.rejected(lambda s, o, n, f, b, e: n['cold'][0].__setitem__('cookieSha256', '0' * 64))
        self.rejected(lambda s, o, n, f, b, e: n['after'][0].__setitem__('timeOrigin', 999))
        self.rejected(lambda s, o, n, f, b, e: n['coldRooms'].__setitem__('active', 'other'))

    def test_network_success_before_cold_owner_or_password_gate_fails(self):
        self.rejected(lambda s, o, n, f, b, e: f['requests'][1].update(status=200, denied=False))
        self.rejected(lambda s, o, n, f, b, e: f['controls'][1].__setitem__('at', 310))
        self.rejected(lambda s, o, n, f, b, e: n['noAutomaticAuth'].__setitem__('welcomeTargets', 1))

    def test_key_required_on_save_or_missing_trusted_form_fails(self):
        self.rejected(lambda s, o, n, f, b, e: n['savedWhileLocked'].__setitem__('lockedBefore', False))
        self.rejected(lambda s, o, n, f, b, e: n['savedWhileLocked']['prompt'].__setitem__('inputs', 1))
        self.rejected(lambda s, o, n, f, b, e: n['savedWhileLocked'].__setitem__('events', []))

    def test_legacy_primary_replaced_early_or_incorrect_reveal_fails(self):
        self.rejected(lambda s, o, n, f, b, e: n['primaryAfterLockedSave'].__setitem__('sha256', '0' * 64))
        self.rejected(lambda s, o, n, f, b, e: n['reveal'][0].__setitem__('matches', False))
        self.rejected(lambda s, o, n, f, b, e: n.__setitem__('singleExplicitUnlock', False))

    def test_plaintext_secret_fields_and_private_archive_files_fail(self):
        # Execute the shipped diagnostic producer and the unchanged independent
        # reader together. The owned field contains a sentinel secret, but its
        # observation must contain only booleans under a non-secret field name.
        script = r"""
const vm=require('node:vm'),{saveFormPageState}=require(process.argv[1]);
const fields={};
for(const [i,id] of ['owned65-user','owned65-password','owned65-submit'].entries())
 fields[id]={id,isConnected:true,disabled:false,hidden:false,value:'fixture-secret-never-in-receipts',
  getBoundingClientRect:()=>({x:10,y:10+i*40,width:100,height:20})};
const document={readyState:'complete',visibilityState:'visible',activeElement:fields['owned65-password'],
 hasFocus:()=>true,getElementById:id=>fields[id],
 elementFromPoint:(_x,y)=>Object.values(fields).find(e=>{const r=e.getBoundingClientRect();return y>=r.y&&y<r.y+r.height;})};
const page=vm.runInNewContext('('+saveFormPageState.toString()+')()',
 {document,window:{innerWidth:640,innerHeight:480},location:{href:'http://127.0.0.1:49152/fixture/upgrade-login'},performance:{timeOrigin:1}});
process.stdout.write(JSON.stringify({saveFormObservation:{page}}));
"""
        result = subprocess.run(['node', '-e', script, str(Path(__file__).with_name('mouse666-account-upgrade.cjs').resolve())],
                                check=True, capture_output=True, text=True, timeout=10)
        observed = json.loads(result.stdout)
        reader.no_secrets(observed)
        controls = observed['saveFormObservation']['page']['controls']
        self.assertEqual(set(controls), {'user', 'passwordField', 'submit'})
        self.assertEqual(controls['passwordField'], {'present': True, 'connected': True, 'enabled': True, 'hit': True, 'active': True})
        self.assertNotIn('fixture-secret-never-in-receipts', result.stdout)
        legacy = copy.deepcopy(observed)
        legacy_controls = legacy['saveFormObservation']['page']['controls']
        legacy_controls['password'] = legacy_controls.pop('passwordField')
        with self.assertRaisesRegex(ValueError, 'secret field in archived evidence'):
            reader.no_secrets(legacy)
        self.rejected(lambda s, o, n, f, b, e: n.__setitem__('refreshToken', 'private'))
        with tempfile.TemporaryDirectory() as temporary:
            (Path(temporary) / 'identity-private.json').write_text('{}')
            with self.assertRaises(ValueError):
                reader.inventory(temporary)

    def test_persistent_device_capability_requires_integer_one(self):
        for value in (True, False, '1', 1.0, None, 0, 2):
            self.rejected(lambda s, o, n, f, b, e: f.__setitem__('persistentDeviceSessions', value))

    def test_duplicate_or_nonfinite_json_fails(self):
        with tempfile.TemporaryDirectory() as temporary:
            file = Path(temporary) / 'raw.json'
            for text in ('{"ok":false,"ok":true}', '{"time":NaN}'):
                file.write_text(text)
                with self.assertRaises(ValueError):
                    reader.read(file)


if __name__ == '__main__':
    unittest.main()
