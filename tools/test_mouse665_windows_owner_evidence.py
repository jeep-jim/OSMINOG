"""Synthetic Windows65 raw-account refusals, including the real staged-conflict schema.

Ported from the paired Mac65 27a64933 contract; these never claim installed PASS.
"""
import copy
import importlib.util
import json
from pathlib import Path
import struct
import tempfile
import unittest
import zlib

def load(filename):
    spec = importlib.util.spec_from_file_location(filename.replace('-', '_'), Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module

E = load('mouse665-windows-owner-evidence.py')


def save(directory, name, value):
    (directory / name).write_text(json.dumps(value), encoding='utf-8')


def png(width, height, color):
    def chunk(kind, raw):
        return struct.pack('>I', len(raw)) + kind + raw + struct.pack('>I', zlib.crc32(kind + raw))
    raw = b''.join(b'\0' + bytes(color) * width for _ in range(height))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')


def click(selector='#save', pid=12, at=1001):
    return {'source': 'User32', 'action': 'click', 'pid': pid, 'webContentsId': 9, 'posted': True, 'selector': selector,
            'at': at, 'observedAt': at + 2, 'zoom': 1, 'contentBounds': {'x': 10, 'y': 20, 'width': 500, 'height': 300},
            'clientPoint': {'x': 20, 'y': 30}, 'point': {'x': 30, 'y': 50},
            'events': [{'type': 'click', 'trusted': True, 'matches': True, 'selector': selector, 'at': at + 1, 'x': 20, 'y': 30}]}


def input_fields(row, selectors):
    row['fieldInputs'] = []
    for selector in selectors:
        focus = next(item for item in row['nativeInputs'] if item['selector'] == selector)
        row['fieldInputs'].append({'selector': selector, 'method': 'native click, Electron key pairs and insertText', 'completed': True,
             'phase': 'verified', 'budgetMs': 12000, 'startedAt': focus['at'] - 1, 'elapsedMs': 10, 'cleanupAttempted': True, 'cleanupAcknowledged': True,
             'observed': {'present': True, 'focused': True, 'documentFocused': True, 'disabled': False, 'readOnly': False, 'matchesExpected': True, 'valueLength': 15},
             'events': [{'type': 'input', 'trusted': True, 'matchesExpected': True, 'focused': True}]})


def account_fixture(directory, summary, owners):
    bindings = {key: summary[key] for key in E.BINDINGS}; path = 'C:/owned/profile'; account = {'phase': 'authenticated', 'accountId': 100001, 'recoveryPending': False}
    pages = [{'tabId': 'chat-' + str(index), 'webContentsId': 200 + index, 'fixture': True, 'url': 'http://127.0.0.1:2345/fixture/chat?i=' + str(index),
              'timeOrigin': 1000 + index, 'draft': 'Mouse65 unsent chat ' + str(index), 'local': 'persisted-' + str(index),
              'navigation': [{'type': 'navigate', 'startTime': 0}], 'input': [{'type': 'input', 'trusted': True}]} for index in range(4)]
    before = {'pid': 100, 'directory': path, 'sessionStoragePath': path + '/Partitions/mouse', 'pages': pages,
              'rooms': {'active': 'main', 'items': [{'id': 'main', 'name': 'Owned', 'layout': {}}], 'members': {page['tabId']: 'main' for page in pages}},
              'cookies': [{'name': 'mouse665_session', 'valueHash': E.sha(b'mouse665-123'), 'path': '/', 'domain': '127.0.0.1'}]}
    before['rooms']['items'][0]['layout'] = {'tree': {'axis': 'x', 'ratio': .5, 'a': {'id': 'p1'}, 'b': {'id': 'p2'}},
         'slots': {'p1': pages[0]['tabId'], 'p2': pages[1]['tabId']}, 'active': 'p1', 'tabOrder': [page['tabId'] for page in pages]}
    rows = {}
    for mode, start, end in (('write', 100100, 107500), ('read', 110100, 111000), ('guest-read', 120100, 121000)):
        process = {key: owners[mode][key] for key in ('pid', 'executable', 'version', 'platform', 'arch')}
        row = {'schema': 1, 'fixtureOnly': True, 'physicalUserDeviceVerified': False, 'completed': True, **bindings,
               'process': process, 'startedAt': start, 'completedAt': end, 'nativeInputs': [], 'fieldInputs': [],
               'captures': [native_png(directory, 'account665-' + mode + '.png', process['pid'], True)]}
        rows[mode] = row
    rows['write'].update(accountId=100001, directory=path, before=copy.deepcopy(before), afterSignup=copy.deepcopy(before), afterLogin=copy.deepcopy(before), afterDenial=copy.deepcopy(before),
         signup=account, account=account, deniedAccount=account, sameAccountLogin={'method': 'native account service with real main activation callbacks', 'account': account}, noAutomaticPasswordForm=True,
         sealed=copy.deepcopy(before), sealedAt=107500, denial={'deny': True, 'at': 100601}, connectionRestored={'deny': False, 'at': 100701})
    selectors = ('#settings-button', '#settings-profile-open', '[data-account-mode="register"]', '#mouse-register-name', '#mouse-register-password', '#mouse-register-confirm', '#mouse-account-register button[type="submit"]', '#mouse-recovery-ack')
    rows['write']['nativeInputs'] = [click(selector, 100, 100110 + index * 15) for index, selector in enumerate(selectors)]
    input_fields(rows['write'], ('#mouse-register-name', '#mouse-register-password', '#mouse-register-confirm'))
    cold = copy.deepcopy(before); cold['pid'] = 101
    for index, page in enumerate(cold['pages']): page.update(webContentsId=300 + index, timeOrigin=2000 + index, draft='', input=[])
    rows['read'].update(cold=cold, accountId=100001, account=account, directory=path, noStartupGate=True, noAutomaticPasswordForm=True,
         startupAccess={'allowed': True}, coldRecordedAt=110500, connectionRestored={'deny': False, 'at': 110601})
    rows['read']['nativeInputs'] = [click(selector, 101, 110700 + index * 15) for index, selector in enumerate(('#settings-button', '#settings-profile-open'))]
    local = {'schema': 1, 'desktops': copy.deepcopy(before['rooms']), 'tabs': [{'id': page['tabId'], 'url': page['url'], 'lane': 'main'} for page in pages]}
    remote = copy.deepcopy(local); remote['desktops']['items'][0]['name'] = 'Mouse65 staged remote room'
    remote['desktops']['items'][0]['layout'].update(tree={'id': 'p1'}, slots={'p1': pages[0]['tabId']}, pinnedPanes={'p1': pages[0]['tabId']})
    cache = {'schema': 1, 'accountId': 100001, 'revision': 2, 'local': local, 'cloud': remote}
    rows['write']['stagedWorkspace'] = {'schema': 1, 'accountId': 100001, 'targetDesktopId': 'main', 'startedAt': 107000,
         'baselineRequest': {'method': 'GET', 'route': '/sync', 'startedAt': 107010, 'completedAt': 107020},
         'put': {'method': 'PUT', 'route': '/sync', 'baseRevision': 1, 'revision': 2, 'startedAt': 107030, 'completedAt': 107040},
         'poll': {'startedAt': 107050, 'completedAt': 107080}, 'completedAt': 107090,
         'stagedLocal': local, 'stagedRemote': remote, 'stagedRevision': 2, 'cache': cache,
         'syncState': {'phase': 'pending', 'pendingRemote': True, 'error': '', 'lastSyncedAt': 107070},
         'before': copy.deepcopy(before), 'after': copy.deepcopy(before)}
    rows['read']['coldWorkspace'] = copy.deepcopy(cache)
    files = [{'relative': name, 'bytes': 123, 'sha256': '1' * 64} for name in ('workspace.json', 'mouse665-owned-marker.json', 'Partitions/mouse/Cookies')]
    request = {'schema': 1, 'fixtureOnly': True, 'physicalUserDeviceVerified': False, **bindings, 'logoutRequested': True,
               'process': rows['read']['process'], 'owner': {'accountId': 100001, 'directory': path, 'sessionStoragePath': before['sessionStoragePath']},
               'parentExit': {'code': 0, 'pid': 101, 'at': 119000, 'files': files}}
    save(directory, 'account665-logout-request.json', request)
    rows['guest-read'].update(logoutRequest={'file': 'account665-logout-request.json', 'sha256': E.identity(directory, 'account665-logout-request.json')['sha256'], 'parentPid': 101},
         account={'phase': 'guest', 'accountId': None}, directory=path + '/mouse-guests/fresh', previousOwner=request['owner'], guestCookieCount=0, guestsOwnStorage=True,
         retainedFiles=[{**item, 'matched': True} for item in files])
    for mode, row in rows.items():
        save(directory, 'account665-' + mode + '.json', row); owners[mode]['checks']['account'] = row
    return rows


def password_fixture(directory, summary, owners):
    rows = {}; bindings = {key: summary[key] for key in E.BINDINGS}
    required = {'write': ('actualWebsiteSubmit', 'offeredWithoutKeyField', 'explicitYes', 'managerStayedClosed', 'savedWhileLocked', 'primaryVaultPreserved', 'pendingEncryptedAtRest', 'accountKeyNotStored', 'sameProcess'),
                'read': ('restartKeptEncryptedSave', 'primaryVaultPreservedUntilKey', 'viewRequiredKey', 'correctKeyOpenedSavedEntry', 'exactSecretAfterRestart', 'noRepeatedKeyForRow', 'closeHidSecrets', 'closeLockedViewing', 'saveStillAvailableAfterClose')}
    cipher = {'primaryBytes': 100, 'primarySha256': 'a' * 64, 'pendingBytes': 110, 'pendingSha256': 'b' * 64}
    for mode, start, end in (('write', 102000, 103000), ('read', 111010, 112000)):
        row = {'schema': 1, 'version': '6.0.65', 'platform': 'win32', 'mode': mode, 'pid': owners[mode]['pid'], 'passed': True,
               'fixtureOnly': True, 'actualInstalled': True, 'physicalUserDeviceVerified': False, **bindings, 'accountId': 100001, 'userData': 'C:/owned/profile',
               'startedAt': start, 'completedAt': end, 'checks': {key: True for key in required[mode]}}
        row['stateBefore'] = row['stateAfter'] = {'unlocked': False, 'saveWithoutUnlock': True, 'accountId': 100001}
        if mode == 'write':
            selectors = ('#owned65-user', '#owned65-password', '#owned65-submit', '#password-save-now'); fields = selectors[:2]
            row.update(offer={'inputs': 0, 'managerOpen': False, 'save': 'Yes', 'no': 'No'}, cipher={**cipher, 'plaintextPresent': False})
            names = ['password65-save-confirmation.png']
        else:
            selectors = ('#settings-button', '.settings-nav-item[data-settings-page="imports"]', '#settings-password-manager', '#password-unlock-form [name="password"]',
                         '#password-unlock-form button[type="submit"]', '#password-search', '#password-entries .password-actions button:nth-child(2)', '#mouse-password-dialog .password-close')
            fields = ('#password-unlock-form [name="password"]', '#password-search')
            row.update(previousPid=100, keyField={'type': 'password', 'length': 15, 'focused': True}, cipherBeforeView=copy.deepcopy(cipher))
            names = ['password65-view-key.png', 'password65-after-view-closed.png']
        row['nativeInputs'] = [click(selector, row['pid'], start + 10 + index * 15) for index, selector in enumerate(selectors)]
        input_fields(row, fields); row['screenshots'] = [native_png(directory, name, row['pid']) for name in names]
        rows[mode] = row; save(directory, 'password65-' + mode + '.json', row); owners[mode]['checks']['passwords'] = row
    return rows


def process_fixture(directory):
    summary = {'source': {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'}, 'execution': {'sha': 'b' * 40, 'runId': '456', 'attempt': '2'},
               'package': {'name': 'Mouse-Browser-6.0.65-Windows-x64.exe', 'size': 134000000, 'sha256': 'c' * 64},
               'installed': {'executableSha256': 'd' * 64, 'asarSha256': 'e' * 64, 'nativeAddonSha256': 'f' * 64}, 'processes': {}}
    executable = 'C:/owned/Installed/Mouse Browser.exe'
    source = 'Win32 OpenProcess/QueryFullProcessImageNameW/GetProcessTimes/WaitForSingleObject/GetExitCodeProcess'
    for index, mode in enumerate(('write', 'read', 'guest-read')):
        start = 100000 + index * 10000
        entry = {**{key: summary[key] for key in E.BINDINGS}, 'schema': 1, 'version': '6.0.65', 'mode': mode, 'pid': 100 + index,
                 'platform': 'win32', 'arch': 'x64', 'fixtureOnly': True, 'actualInstalled': True, 'physicalUserDeviceVerified': False,
                 'executable': executable, 'executableSha256': 'd' * 64, 'startedAt': start}
        prefix = 'owner-' + mode
        save(directory, prefix + '-entry.json', entry); entry_hash = E.identity(directory, prefix + '-entry.json')['sha256']
        observed = {'source': source, 'mode': mode, 'pid': entry['pid'], 'executable': executable, 'imagePath': executable,
                    'entrySha256': entry_hash, 'observedAt': start + 1, 'creationTime100ns': str(116444736000000000 + (start - 1) * 10000),
                    'exitTime100ns': '0', 'waitResult': 258, 'exitCode': 259, 'terminated': False}
        save(directory, prefix + '-observed.json', observed)
        save(directory, prefix + '-termination.json', {**observed, 'observedAt': start + 9001,
             'exitTime100ns': str(116444736000000000 + (start + 9000) * 10000), 'waitResult': 0, 'exitCode': 0, 'terminated': True})
        checks = {'account': {}}
        if mode != 'guest-read': checks.update(passwords={}, themeTemperatures={})
        if mode == 'write': checks.update(fullscreen={}, gestures={}, systemMenu={})
        save(directory, prefix + '.json', {**entry, 'passed': True, 'checks': checks, 'completedAt': start + 8000})
        save(directory, prefix + '-exit.json', {**entry, 'entrySha256': entry_hash, 'completed': True, 'code': 0, 'endedAt': start + 9000})
        if mode != 'guest-read':
            name = prefix + '.log'; (directory / name).write_text('MOUSE_665_OWNER_' + mode.upper() + '_PASS\n')
            phases = ['write'] if mode == 'write' else ['read', 'guest-read']
            summary['processes'][mode] = {'pid': entry['pid'], 'exitCode': 0, 'flag': '--mouse-665-owner-' + mode,
                 'phases': phases, 'observedPids': {phase: 100 + ('write', 'read', 'guest-read').index(phase) for phase in phases},
                 'elapsedMs': 20000, 'log': name, 'logSha256': E.identity(directory, name)['sha256']}
    return summary


def native_png(directory, filename, pid, account=False):
    raw = png(500, 300, [100, 120, 140, 255]); (directory / filename).write_bytes(raw)
    bounds = {'x': 0, 'y': 0, 'width': 500, 'height': 300}
    state = {'hwnd': '9', 'pid': pid, 'foreground': '9', 'visible': True, 'minimized': False,
             'cloaked': False, 'cloakedHresult': 0, 'clientBounds': bounds}
    observation = {'schema': 1, 'source': 'User32 client geometry and bounded Z-order', 'state': state,
                   'dpiAwareness': 'PER_MONITOR_AWARE_V2', 'ownershipChecks': 2, 'elapsedMs': 1,
                   'zOrder': {'limit': 512, 'above': 0, 'visibleAbove': 0, 'cloakedAbove': 0, 'overlapping': 0, 'reachedOwner': True}}
    window = {'schema': 1, 'source': 'Windows desktopCapturer screen crop', 'backend': 'desktopCapturer',
              'pid': pid, 'hwnd': '9', 'format': 'unscaled opaque screen crop', 'dpiAwareness': 'PER_MONITOR_AWARE_V2',
              'ownershipChecks': 2, 'before': observation, 'after': copy.deepcopy(observation), 'contentBounds': bounds,
              'expectedPhysicalBounds': bounds, 'scaleX': 1, 'scaleY': 1,
              'display': {'id': 1, 'bounds': bounds, 'scaleFactor': 1, 'physicalBounds': bounds},
              'sourcePixelSize': {'width': 500, 'height': 300}, 'sourceSha256': E.sha(raw), 'cropPixels': bounds, 'elapsedMs': 2}
    value = {'sha256': E.sha(raw), 'width': 500, 'height': 300, 'pid': pid, 'window': window,
             'source': window['source'], 'backend': window['backend'], 'contentBounds': bounds}
    if account: value.update(file=filename, bytes=len(raw), secretFree=True, shellWebContentsId=9)
    else: value.update(name=filename, size=len(raw), visibleSecrets=False)
    return value




class OwnerFeatureContracts(unittest.TestCase):
    def test_source15_original_fractional_header_remains_refused_by_windows_reader(self):
        fixture = json.loads(Path(__file__).with_name('fixtures').joinpath('mouse665-header-source15.json').read_text())
        original = (Path(__file__).resolve().parents[1] / 'docs/desktop/evidence/mouse665-source15-owner-header/mouse665-fullscreen.json').read_bytes()
        self.assertEqual(E.sha(original), fixture['originalReceiptSha256'])
        self.assertEqual(fixture['hundred'], json.loads(original)['tabs']['hundred'])
        self.assertIs(fixture['originalOwnerAccepted'], False)
        with self.assertRaisesRegex(ValueError, 'not automatically exposed'):
            load('mouse665-windows-fullscreen-evidence.py').header(fixture['hundred'], 100)

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.directory = Path(self.temp.name); self.summary = process_fixture(self.directory)
        self.owners, self.entries, self.exits = E.verify_processes(self.directory, self.summary)
        self.accounts = account_fixture(self.directory, self.summary, self.owners)
        self.passwords = password_fixture(self.directory, self.summary, self.owners)

    def tearDown(self): self.temp.cleanup()

    def mutate(self, rows, mode, filename, change):
        row = copy.deepcopy(rows[mode]); change(row); save(self.directory, filename, row)
        kind = 'account' if filename.startswith('account') else 'passwords'; self.owners[mode]['checks'][kind] = row

    def test_legacy_owner_receipts_without_actual_temperatures_are_not_accepted(self):
        for mode in ('write', 'read'):
            name = 'owner-'+mode+'.json';original = E.read(self.directory, name)
            changed = copy.deepcopy(original);changed['checks'].pop('themeTemperatures');save(self.directory, name, changed)
            with self.assertRaises(ValueError): E.verify_processes(self.directory, self.summary)
            save(self.directory, name, original)

    def test_account_adopts_live_profile_retains_cold_storage_and_logout_uses_empty_guest(self):
        E.verify_account(self.directory, self.summary, self.owners)
        for change in (lambda row: row['afterSignup']['pages'][0].update(timeOrigin=9999),
                       lambda row: row['afterLogin']['pages'][1].update(draft=''), lambda row: row['afterDenial'].update(directory='/foreign'),
                       lambda row: row['sealed']['pages'][2].update(webContentsId=999), lambda row: row['nativeInputs'][0]['events'][0].update(trusted=False)):
            self.mutate(self.accounts, 'write', 'account665-write.json', change)
            with self.assertRaises(ValueError): E.verify_account(self.directory, self.summary, self.owners)
        self.mutate(self.accounts, 'write', 'account665-write.json', lambda row: None)
        for change in (lambda row: row.update(noStartupGate=False), lambda row: row['cold']['cookies'].clear(), lambda row: row['cold']['pages'][0].update(local='missing'),
                       lambda row: row.update(coldRecordedAt=110700)):
            self.mutate(self.accounts, 'read', 'account665-read.json', change)
            with self.assertRaises(ValueError): E.verify_account(self.directory, self.summary, self.owners)

    def test_account_logout_cannot_reuse_owned_partition_or_change_previous_files(self):
        for change in (lambda row: row.update(directory='C:/owned/profile'), lambda row: row.update(guestCookieCount=1),
                       lambda row: row['retainedFiles'][0].update(sha256='0' * 64), lambda row: row['logoutRequest'].update(parentPid=999)):
            self.mutate(self.accounts, 'guest-read', 'account665-guest-read.json', change)
            with self.assertRaises(ValueError): E.verify_account(self.directory, self.summary, self.owners)

    def test_staged_remote_grid_name_and_pin_conflict_is_mandatory_and_cold_bound(self):
        E.verify_account(self.directory, self.summary, self.owners)
        changes = (
            lambda row: row.pop('stagedWorkspace'),
            lambda row: row['stagedWorkspace'].update(stagedRevision=3),
            lambda row: row['stagedWorkspace']['put'].update(revision=True),
            lambda row: row['stagedWorkspace']['stagedRemote']['desktops']['items'][0].update(name='Owned'),
            lambda row: row['stagedWorkspace']['stagedRemote']['desktops']['items'][0]['layout'].pop('pinnedPanes'),
            lambda row: row['stagedWorkspace']['stagedRemote']['tabs'].pop(),
            lambda row: row['stagedWorkspace']['after']['pages'][0].update(webContentsId=900),
            lambda row: row['stagedWorkspace']['cache'].update(cloud={}),
            lambda row: row['stagedWorkspace']['syncState'].update(pendingRemote=False),
        )
        for change in changes:
            self.mutate(self.accounts, 'write', 'account665-write.json', change)
            with self.assertRaises(ValueError): E.verify_account(self.directory, self.summary, self.owners)
        self.mutate(self.accounts, 'write', 'account665-write.json', lambda row: None)
        for change in (lambda row: row.pop('coldWorkspace'), lambda row: row['coldWorkspace'].update(revision=1),
                       lambda row: row['coldWorkspace'].update(local=row['coldWorkspace']['cloud']),
                       lambda row: row['cold'].update(rooms=copy.deepcopy(self.accounts['write']['stagedWorkspace']['stagedRemote']['desktops']))):
            self.mutate(self.accounts, 'read', 'account665-read.json', change)
            with self.assertRaises(ValueError): E.verify_account(self.directory, self.summary, self.owners)

    def test_password_save_and_view_bind_real_encrypted_files_across_distinct_processes(self):
        E.verify_passwords(self.directory, self.summary, self.owners)
        for change in (lambda row: row['cipherBeforeView'].update(pendingSha256='0' * 64), lambda row: row.update(previousPid=999),
                       lambda row: row['keyField'].update(length=0), lambda row: row['stateAfter'].update(unlocked=True),
                       lambda row: row['nativeInputs'][3]['events'][0].update(trusted=False), lambda row: row['fieldInputs'][0]['observed'].update(matchesExpected=False)):
            self.mutate(self.passwords, 'read', 'password65-read.json', change)
            with self.assertRaises(ValueError): E.verify_passwords(self.directory, self.summary, self.owners)
        self.mutate(self.passwords, 'read', 'password65-read.json', lambda row: None)
        for change in (lambda row: row['offer'].update(inputs=1), lambda row: row['cipher'].update(plaintextPresent=True), lambda row: row['checks'].update(savedWhileLocked=False)):
            self.mutate(self.passwords, 'write', 'password65-write.json', change)
            with self.assertRaises(ValueError): E.verify_passwords(self.directory, self.summary, self.owners)

    def test_real_server_ledger_binds_cold_denial_and_explicit_logout_revocation(self):
        fixture = {'schema': 1, 'version': '6.0.65', 'fixtureOnly': True, 'pid': 50, 'issuerSha256': '9' * 64, 'completed': True,
                   'persistentDeviceSessions': 1, 'startedAt': 99000, 'completedAt': 130000, 'origin': 'http://127.0.0.1:2345', 'activeSessions': 0, 'revokedSessions': 1,
                   'controls': [{'at': 100600, 'deny': True}, {'at': 100700, 'deny': False}, {'at': 109500, 'deny': True}, {'at': 110600, 'deny': False}],
                   'requests': [{'method': 'POST', 'pathname': '/v1/accounts/register', 'status': 200, 'at': 100300, 'denied': False},
                                {'method': 'POST', 'pathname': '/v1/accounts/login', 'status': 200, 'at': 100500, 'denied': False},
                                {'method': 'GET', 'pathname': '/v1/accounts/me', 'status': 503, 'at': 100650, 'denied': True},
                                {'method': 'GET', 'pathname': '/v1/accounts/sync', 'status': 200, 'at': 107015, 'denied': False},
                                {'method': 'PUT', 'pathname': '/v1/accounts/sync', 'status': 200, 'at': 107035, 'denied': False},
                                {'method': 'GET', 'pathname': '/v1/accounts/sync/revision', 'status': 200, 'at': 107055, 'denied': False},
                                {'method': 'GET', 'pathname': '/v1/accounts/sync', 'status': 200, 'at': 107065, 'denied': False},
                                {'method': 'POST', 'pathname': '/v1/accounts/logout', 'status': 200, 'at': 118500, 'denied': False}]}
        save(self.directory, 'owner-fixture.json', fixture); E.verify_fixture(self.directory, self.owners, self.entries, self.exits, self.accounts)
        for change in (lambda row: row.update(persistentDeviceSessions=True), lambda row: row.update(activeSessions=1),
                       lambda row: row['controls'][3].update(at=110400), lambda row: row['requests'][-1].update(status=503, denied=True),
                       lambda row: row['requests'][0].update(authorization='forbidden-secret'),
                       lambda row: row['requests'][4].update(status=409), lambda row: row['requests'].pop(4),
                       lambda row: row['requests'][6].update(pathname='/v1/accounts/me')):
            bad = copy.deepcopy(fixture); change(bad); save(self.directory, 'owner-fixture.json', bad)
            with self.assertRaises(ValueError): E.verify_fixture(self.directory, self.owners, self.entries, self.exits, self.accounts)

if __name__ == '__main__': unittest.main()
