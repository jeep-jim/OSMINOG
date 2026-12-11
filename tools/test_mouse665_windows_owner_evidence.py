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
    before = {'pid': 100, 'directory': path, 'sessionStoragePath': path + '/Partitions/osminog-browser', 'pages': pages,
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
    files = [{'relative': name, 'bytes': 123, 'sha256': '1' * 64} for name in ('workspace.json', 'mouse665-owned-marker.json', 'Partitions/osminog-browser/Cookies')]
    request = {'schema': 1, 'fixtureOnly': True, 'physicalUserDeviceVerified': False, **bindings, 'logoutRequested': True,
               'process': rows['read']['process'], 'owner': {'accountId': 100001, 'directory': path, 'sessionStoragePath': before['sessionStoragePath']},
               'parentExit': {'code': 0, 'pid': 101, 'at': 119000}}
    save(directory, 'account665-logout-request.json', request)
    term = E.read(directory, 'owner-read-termination.json')
    term['closedOwner'] = {'files': files, 'requestSha256': E.identity(directory, 'account665-logout-request.json')['sha256'], 'observedAt': 119002}
    save(directory, 'owner-read-termination.json', term)
    rows['guest-read'].update(logoutRequest={'terminationSha256': E.identity(directory, 'owner-read-termination.json')['sha256'], 'file': 'account665-logout-request.json', 'sha256': E.identity(directory, 'account665-logout-request.json')['sha256'], 'parentPid': 101},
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




def drawer_fixture():
    def rect(x, y, width, height): return {'x': x, 'y': y, 'width': width, 'height': height, 'right': x + width, 'bottom': y + height}
    result = {'open': True, 'bounds': rect(0, 0, 300, 400), 'scrollHeight': 1080, 'clientHeight': 400,
            'scrollWidth': 300, 'clientWidth': 300, 'scrollTop': 0, 'overflowY': 'auto',
            'surface': {'source': 'getComputedStyle', 'selector': '#room-tabs-panel', 'tagName': 'DIALOG',
                        'backgroundColor': 'rgb(25, 33, 46)', 'backgroundImage': 'none', 'opacity': '1',
                        'backdropFilter': 'none', 'webkitBackdropFilter': '', 'webkitBackdropFilterSupported': False},
            'rows': [{'id': str(index), 'card': rect(0, index * 90, 300, 88), 'actions': rect(230, index * 90 + 20, 68, 40),
                      'close': rect(266, index * 90 + 20, 32, 40)} for index in range(12)]}
    items = []
    def add(row_id, kind, bounds):
        items.append({'index': len(items), 'tagName': 'BUTTON', 'id': 'room-tabs-close' if kind == 'drawer-close' else '',
                      'rowId': row_id, 'kind': kind, 'bounds': bounds, 'backdropFilter': 'none', 'webkitBackdropFilter': ''})
    for kind in ('view-list', 'view-grid', 'drawer-close'):
        add('', kind, rect(len(items) * 32, -36, 28, 28))
    for index, row in enumerate(result['rows']):
        add(row['id'], 'open', rect(2, index * 90 + 2, 220, 84))
        add(row['id'], 'place', rect(232, index * 90 + 22, 28, 36))
        add(row['id'], 'close', row['close'].copy())
    result['controls'] = {'source': 'getComputedStyle', 'selector': '#room-tabs-panel :is(button,select)',
                          'webkitBackdropFilterSupported': False, 'items': items}
    return result


class OwnerFeatureContracts(unittest.TestCase):
    def test_drawer_controls_bind_all_native_outside_identities_and_material(self):
        F = load('mouse665-windows-fullscreen-evidence.py')
        value = drawer_fixture(); expected = [str(i) for i in range(12)]
        self.assertEqual(len(F.drawer(value, expected)[1]), 12)
        for change in (lambda row: row['controls']['items'].pop(),
                       lambda row: row['controls']['items'][0].update(index=False),
                       lambda row: row['controls'].update(webkitBackdropFilterSupported=0),
                       lambda row: row['controls']['items'][3].update(rowId='foreign'),
                       lambda row: row['controls']['items'][3].update(backdropFilter='blur(14px) saturate(1.15)'),
                       lambda row: row['surface'].update(backdropFilter='blur(22px) saturate(1.15)'),
                       lambda row: row['surface'].update(backgroundColor='rgba(25, 33, 46, 0.9)'),
                       lambda row: row['controls']['items'][3]['bounds'].update(right=1)):
            invalid = copy.deepcopy(value); change(invalid)
            with self.subTest(change=change), self.assertRaises(ValueError): F.drawer(invalid, expected)
        # Self-consistent DOM/control omissions and aliases cannot redefine the
        # independent header/native room membership (old >10 guard still holds).
        for mode in ('omit-card', 'foreign-card', 'reverse-cards'):
            invalid = copy.deepcopy(value)
            if mode == 'omit-card':
                invalid['rows'].pop(); del invalid['controls']['items'][-3:]
            elif mode == 'foreign-card':
                invalid['rows'][0]['id'] = 'foreign'
                for item in invalid['controls']['items']:
                    if item['rowId'] == '0': item['rowId'] = 'foreign'
            else:
                invalid['rows'].reverse()
                items = invalid['controls']['items']; invalid['controls']['items'] = items[:3] + sum([items[3+i*3:6+i*3] for i in reversed(range(12))], [])
                for i, item in enumerate(invalid['controls']['items']): item['index'] = i
            with self.subTest(mode=mode), self.assertRaisesRegex(ValueError, 'every actual outside identity'):
                F.drawer(invalid, expected)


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

    def test_closed_inventory_is_anchored_between_exit_and_guest_acknowledgement(self):
        name = 'owner-read-termination.json'
        original = E.read(self.directory, name)
        for change in (lambda row: row.update(observedAt=119000), lambda row: row.update(observedAt=120002),
                       lambda row: row.update(requestSha256='c'*64), lambda row: row['files'][-1].update(sha256='f'*64)):
            term = copy.deepcopy(original)
            change(term['closedOwner'])
            save(self.directory, name, term)
            self.mutate(self.accounts, 'guest-read', 'account665-guest-read.json',
                        lambda row: row['logoutRequest'].update(terminationSha256=E.identity(self.directory, name)['sha256']))
            with self.assertRaises(ValueError):
                E.verify_account(self.directory, self.summary, self.owners)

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

def single_grid_ledger():
    """Explicitly modeled User32/DOM/View boundary; never an installed receipt.

    This exercises the complete new independent predicate plus the unchanged
    input, page identity and native geometry readers, without invented PNGs.
    Actual main/renderer constructors are exercised by the paired Node controls.
    """
    facts = {'synthetic': True, 'actualInstalled': False, 'schema': 1, 'version': '6.0.65', 'platform': 'win32', 'pid': 55,
             'startedAt': 10000, 'completedAt': 50000, 'rooms': ['desk-1', 'desk-2'], 'initialPages': [], 'originalPages': [], 'nativeInputs': [], 'swipeRequests': []}
    tree = {'axis': 'x', 'ratio': .5, 'a': {'axis': 'y', 'ratio': .5, 'a': {'id': 'p1'}, 'b': {'id': 'p2'}},
            'b': {'axis': 'y', 'ratio': .5, 'a': {'id': 'p3'}, 'b': {'id': 'p4'}}}
    for index in range(1, 9):
        facts['initialPages'].append({'id': 'page-'+str(index), 'index': index, 'desk': facts['rooms'][(index-1)//4], 'webContentsId': 100+index,
             'url': 'http://127.0.0.1:2345/page/'+str(index)+'/', 'navigationEpoch': 3, 'identity': 'identity-'+str(index), 'timeOrigin': 1000+index,
             'field': 'preserved-'+str(index)+'-данные', 'scrollX': 0, 'scrollY': 130+index,
             'cookie': 'mouse631_'+str(index)+'=identity-'+str(index), 'ticks': 1, 'viewport': {'width': 594, 'height': 364}})
    for index in range(4): facts['originalPages'].append({'id': 'original-'+str(index), 'webContentsId': 200+index, 'url': 'http://127.0.0.1:2345/chat/'+str(index), 'navigationEpoch': 2})
    content = {'x': 10, 'y': 20, 'width': 1200, 'height': 800}; observations = []

    def native_map(at, room):
        result = {'at': at, 'activeRoom': room, 'project': 'normal', 'count': 12, 'pages': []}; observations.append(result)
        for page in facts['initialPages'] + facts['originalPages']:
            result['pages'].append({'id': page['id'], 'key': page['id'], 'project': 'normal', 'desk': page.get('desk', 'desk-3'), 'requestedURL': page['url'],
                 'url': page['url'], 'webContentsId': page['webContentsId'], 'navigationEpoch': page['navigationEpoch'], 'loading': False, 'mainFrameLoading': False,
                 'error': '', 'samePage': True, 'sameWebContents': True, 'recordSamePage': True, 'destroyed': False})
        result['pages'].sort(key=lambda row: row['id']); return result

    def native(room, classic=''):
        rows = []
        for page in facts['initialPages']:
            i = page['index']-1; bounds = {'x': i % 2*600, 'y': i % 4//2*370+60, 'width': 594, 'height': 364}
            if page['id'] == classic: bounds = {'x': 0, 'y': 60, 'width': 1200, 'height': 740}
            visible = page['id'] == classic if classic else page['desk'] == room
            rows.append({'tabId': page['id'], 'index': page['index'], 'desk': page['desk'], 'webContentsId': page['webContentsId'], 'bounds': copy.deepcopy(bounds),
                         'actualBounds': copy.deepcopy(bounds), 'viewBounds': copy.deepcopy(bounds), 'parentBounds': None,
                         'visible': visible, 'parentVisible': True, 'cachedVisible': visible, 'attached': True})
        return {'content': copy.deepcopy(content), 'shellLast': False, 'shellVisible': True, 'pages': rows,
                'order': ['shell', 'other'] + [page['id'] for page in facts['initialPages']],
                'others': [{'visible': False, 'bounds': {'x': 0, 'y': 0, 'width': 1200, 'height': 800}}]}

    def ui(at, room, classic='', result=None):
        ids = [page['id'] for page in facts['initialPages'] if page['desk'] == room]
        return {'at': at, 'performanceNow': at-1000, 'timeOrigin': 1000, 'clock': paired_clock_fixture(at, 1000), 'desktop': room, 'private': False, 'overlay': False, 'nora': {'open': False}, 'hud': None, 'peek': None, 'feedback': None, 'held': False,
                'gesture': {'running': False, 'currentId': '', 'lastResult': copy.deepcopy(result)},
                'room': {'desktopId': room, 'tree': copy.deepcopy(tree), 'slots': dict(zip(['p1', 'p2', 'p3', 'p4'], ids)), 'pinnedPanes': {}, 'tabOrder': ids,
                         'active': 'p1', 'classicTabId': classic, 'focusPane': '', 'focusAI': False, 'mode': 'classic' if classic else 'grid', 'switching': False}}

    def snapshot(at, room, classic='', result=None):
        pages = copy.deepcopy(facts['initialPages'])
        for page in pages:
            page['ticks'] = 5
            if page['id'] == classic: page['viewport'] = {'width': 1200, 'height': 740}
        return {'startedAt': at, 'completedAt': at+10, 'retention': native_map(at, room), 'retentionAfter': native_map(at+10, room),
                'native': native(room, classic), 'pages': pages, 'ui': ui(at+5, room, classic, result)}

    def post_input(at, page, layout, dx, dy=0):
        if page is not None:
            selected = next(row for row in layout['pages'] if row['tabId'] == page['id']); local = {'x': selected['bounds']['width']-94, 'y': 200}
            selector, tab, wc, offset = '#gesture-pad', page['id'], page['webContentsId'], selected['actualBounds']
        else:
            local = {'x': 40, 'y': 25}; selector, tab, wc, offset = '#desktops-button', None, 5, {'x': 0, 'y': 0}
        target = {'selector': selector, 'tabId': tab, 'webContentsId': wc, 'contentBounds': copy.deepcopy(content),
                  'viewOffset': copy.deepcopy(offset), 'zoom': 1, 'clientPoint': local,
                  'point': {axis: content[axis]+offset[axis]+local[axis] for axis in ('x', 'y')}}
        owner = {'schema': 1, 'pid': 55, 'hwnd': '12', 'clientBounds': copy.deepcopy(content)}
        observation = {'schema': 1, 'source': 'User32 client geometry and bounded Z-order', 'state': {'hwnd': '12', 'pid': 55, 'foreground': '12', 'visible': True,
                         'minimized': False, 'cloaked': False, 'cloakedHresult': 0, 'clientBounds': copy.deepcopy(content)}, 'dpiAwareness': 'PER_MONITOR_AWARE_V2',
                       'ownershipChecks': 2, 'elapsedMs': 1, 'zOrder': {'limit': 512, 'above': 0, 'visibleAbove': 0, 'cloakedAbove': 0, 'overlapping': 0, 'reachedOwner': True}}
        action = {'action': 'wheel', 'source': 'User32', 'pid': 55, **copy.deepcopy(target), 'deltaX': dx, 'deltaY': dy, 'phaseSource': 'none', 'physical': False,
                  'at': at, 'posted': True, 'observedAt': at+2, 'nativeReceipt': {'schema': 1, 'source': 'User32 SendInput mouse wheel', 'physical': False,
                  'phaseSource': 'none', 'request': {'schema': 1, 'owner': owner, 'point': copy.deepcopy(target['point']), 'deltaX': dx, 'deltaY': dy},
                  'sent': 1, 'cursor': copy.deepcopy(target['point']), 'postedAt': at, 'completedAt': at+1,
                  'observations': {key: copy.deepcopy(observation) for key in ('before', 'beforePost', 'after')}}}
        position = len(facts['nativeInputs']); facts['nativeInputs'].append(action); return position, target

    def ack(at, page, count, dx=None, dy=0):
        event = {'at': at+1, 'trusted': True, 'target': 'gesture-pad' if page is not None else 'desktops-button', 'deltaX': dx, 'deltaY': dy, 'deltaMode': 0}
        if page is None: event.update(clientX=40, clientY=25)
        return {'at': at+2, 'tabId': page['id'] if page is not None else None, 'webContentsId': page['webContentsId'] if page is not None else 5,
                'identity': page['identity'] if page is not None else 'shell:5', 'timeOrigin': page['timeOrigin'] if page is not None else 1000,
                'start': count, 'count': count+(dx is not None), 'events': [] if dx is None else [event]}

    def pre_input(at, room, layout, target):
        value = {'at': at-2, 'target': copy.deepcopy(target), 'native': layout, 'retention': native_map(at-1, room)}
        if target['tabId'] is None:
            value['control'] = {'at': at-1, 'source': 'actual shell DOM hit test', 'selector': '#desktops-button', 'webContentsId': 5,
                    'timeOrigin': 1000, 'point': copy.deepcopy(target['clientPoint']), 'bounds': {'x': 20, 'y': 10, 'width': 60, 'height': 30},
                    'enabled': True, 'visible': True, 'hitOwned': True}
        return value

    proof = facts['singleViewReturns'] = {'schema': 1, 'scope': {'platform': 'win32', 'version': '6.0.65', 'pid': 55, 'shellWebContentsId': 5},
                'phaseSource': 'wheel-quiet', 'physicalReleaseObserved': False, 'quietMs': 280, 'complete': True, 'inputBegin': 0,
                'controlOwner': {'webContentsId': 5, 'identity': 'shell:5', 'timeOrigin': 1000, 'clock': paired_clock_fixture(10010, 1000)}, 'controlObserverRemoved': True,
                'before': native_map(10005, facts['rooms'][0]), 'cases': []}
    # Explicit modeled input cases. The Node bridge runs the real four-direction
    # recognizer, main request and renderer return; these rows are not OS facts.
    specs = [('left', 'x', 'page', 'left', 0), ('right', 'x', 'page', 'right', 1),
             ('up', 'y', 'control', 'right', 1), ('down', 'y', 'control', 'left', 0)]
    control_count = 0
    for case_index, (input_direction, axis, surface, direction, room_index) in enumerate(specs):
        start = 11000+4000*case_index; room = facts['rooms'][room_index]; page = facts['initialPages'][4*room_index]
        input_page = page if surface == 'page' else None; delta = 12 if direction == 'left' else -12
        dx, dy = (delta, 0) if axis == 'x' else (0, delta); cal_dx, cal_dy = (2, 0) if axis == 'x' else (0, 2)
        count_before = 0 if surface == 'page' else control_count; commit_post = 9 if axis == 'x' else 5
        request_at = start+500+80*commit_post+2
        result = {'id': 'single-'+str(case_index), 'from': room, 'to': room, 'completed': False, 'returnedToGrid': True}
        packet = {'id': result['id'], 'source': 'trusted-wheel', 'surface': surface, 'direction': direction, 'from': room, 'to': room,
                  'tabId': page['id'] if surface == 'page' else '', 'classicTabId': page['id'], 'returnToGrid': True,
                  'gesture': {'direction': direction, 'axis': axis, 'count': commit_post+1, 'distance': 12*(commit_post+1), 'startedAt': start+501}}
        calibration_index, calibration_target = post_input(start+20, input_page, native(room), cal_dx, cal_dy)
        row = {'inputDirection': input_direction, 'axis': axis, 'surface': surface, 'direction': direction,
               'originRoom': room, 'adjacentRoom': facts['rooms'][1-room_index], 'classicTabId': page['id'], 'startedAt': start,
               'completedAt': start+2380, 'stage': 'complete', 'complete': True,
               'calibration': {'inputIndex': calibration_index, 'target': calibration_target, 'preInput': pre_input(start+20, room, native(room), calibration_target),
                               'beforeCount': count_before, 'ack': ack(start+20, input_page, count_before, cal_dx, cal_dy), 'quiet': ui(start+400, room)},
               'baseline': snapshot(start+420, room), 'before': snapshot(start+450, room, page['id']),
               'entry': {'requestedAt': start+431, 'shown': True, 'context': {'startedAt': start+432, 'accepted': True, 'completedAt': start+433}, 'native': native(room, page['id'])},
               'requestsStart': case_index, 'requestsEnd': case_index+1, 'request': copy.deepcopy(packet), 'posts': []}
        facts['swipeRequests'].append({'at': request_at, 'packet': packet})
        row['returned'] = snapshot(request_at+2, room, result=result); row['returned']['complete'] = True
        for n in range(20):
            at = start+500+80*n; prior_classic = page['id'] if n <= commit_post else ''; current_classic = page['id'] if n < commit_post else ''
            layout = native(room, prior_classic); position, target = post_input(at, input_page, layout, dx, dy)
            post = {'index': position, 'target': target, 'ack': ack(at, input_page, count_before+n+1, dx, dy), 'retention': native_map(at-4, room),
                    'preInput': pre_input(at, room, layout, target),
                    'state': ui(at+3, room, current_classic, result if n >= commit_post else None), 'native': native(room, current_classic),
                    'bankActive': room, 'requestsEnd': case_index+(n >= commit_post)}
            if n > commit_post: post['afterReturn'] = True
            row['posts'].append(post)
        row['streamStoppedAt'] = start+2024; row['quiet'] = {'ack': ack(start+2350, input_page, count_before+21), 'observedAt': start+2353}
        row['after'] = snapshot(start+2360, room, result=result); proof['cases'].append(row)
        if surface == 'control': control_count += 21
    proof['after'] = native_map(25400, facts['rooms'][0]); proof['observerReset'] = {'at': 25420, 'tabId': facts['initialPages'][0]['id'], 'before': 21, 'after': 0}; proof['completedAt'] = 25430
    proof['inputEnd'] = len(facts['nativeInputs'])
    # Model only the retained input floor and its actual first calibration.
    # The old complete Nora/PNG/quiet suite is not fabricated by this fixture.
    suffix_start = len(facts['nativeInputs']); old_page = facts['initialPages'][0]
    for index in range(25): post_input(26020 + 80 * index, old_page, native(facts['rooms'][0]), 2 if index == 0 else 12)
    facts['pageGesture'] = {'inputBegin': suffix_start, 'before': {'ui': {'at': 26000}}, 'calibrationInput': copy.deepcopy(facts['nativeInputs'][suffix_start])}
    for sequence, value in enumerate(sorted(observations, key=lambda value: value['at'])): value['sequence'] = sequence
    return facts


def single_grid_partition_ledger():
    """Modeled complete input allocation, not the Nora/PNG/full verifier proof."""
    facts = single_grid_ledger(); prefix = facts['singleViewReturns']['inputEnd']
    template = copy.deepcopy(facts['nativeInputs'][prefix]); del facts['nativeInputs'][prefix:]
    labels = ['page:calibration', 'page:first'] + ['page:cadence:'+str(index) for index in range(20)]
    labels += ['button:calibration', 'button:input', 'nora:open', 'nora:close', 'nora-wheel:open', 'nora-wheel:calibration', 'nora-wheel:input', 'nora-wheel:close', 'lock:wheel', 'privacy:open']
    old = []
    for index, label in enumerate(labels):
        action = copy.deepcopy(template); at = 26020+80*index
        action.update(at=at, observedAt=at+2)
        shell = label.startswith('button:') or label.startswith('nora:') or label.startswith('nora-wheel:') or label == 'privacy:open'
        wheel = label.startswith('button:') or label.startswith('page:') or label in ('nora-wheel:calibration', 'nora-wheel:input', 'lock:wheel')
        if shell:
            selector = '#desks-close' if label.endswith(':close') else '#desktop-tray .desktop-list' if wheel and label.startswith('nora-wheel:') else '#desktops-button'
            action.update(tabId=None, webContentsId=5, selector=selector, viewOffset={'x': 0, 'y': 0}, clientPoint={'x': 40, 'y': 25}, point={'x': 50, 'y': 45})
        if wheel:
            delta = 2 if label.endswith(':calibration') else 12
            action.update(deltaX=0 if shell else delta, deltaY=delta if shell else 0)
            receipt = action['nativeReceipt']; receipt.update(postedAt=at, completedAt=at+1, cursor=copy.deepcopy(action['point']))
            receipt['request'].update(point=copy.deepcopy(action['point']), deltaX=action['deltaX'], deltaY=action['deltaY'])
        else:
            for key in ('deltaX', 'deltaY', 'physical', 'phaseSource', 'nativeReceipt'): del action[key]
            action.update(action='click', events=[{'type': 'click', 'trusted': True, 'matches': True, 'selector': action['selector'], 'at': at+1, 'x': 40, 'y': 25}])
        facts['nativeInputs'].append(action); old.append(copy.deepcopy(action))
    facts['pageGesture'].update(calibrationInput=old[0], small=old[1], cadence=old[2:22])
    facts['buttonGesture'] = {'calibrationInput': old[22], 'input': old[23]}
    facts['nora'] = {'click': old[24], 'close': old[25]}
    facts['noraWheel'] = {'open': old[26], 'calibrationInput': old[27], 'input': old[28], 'close': old[29]}
    facts['lock'] = {'inputIndex': prefix+30, 'input': old[30]}
    facts['privacy'] = {'inputIndex': prefix+31, 'open': old[31]}
    prefix_labels = []
    for row in facts['singleViewReturns']['cases']:
        prefix_labels += [row['inputDirection']+':calibration'] + [row['inputDirection']+':post:'+str(index) for index in range(len(row['posts']))]
    facts['inputPartition'] = {'schema': 1, 'complete': True, 'begin': 0, 'singleViewEnd': prefix, 'legacyBegin': prefix,
                              'end': len(facts['nativeInputs']), 'rows': [{'label': label, 'index': index} for index, label in enumerate(prefix_labels+labels)]}
    return facts


class SingleGridGestureContracts(unittest.TestCase):
    @classmethod
    def setUpClass(cls): cls.reader = load('mouse665-windows-gestures-evidence.py')

    def checked(self, facts): return self.reader.single_view_returns(facts, self.reader.inputs(facts))

    def test_direct_room_proof_requires_absent_feedback_and_the_actual_current_request(self):
        facts = single_grid_ledger(); value = facts['singleViewReturns']['cases'][0]['baseline']
        room = value['ui']['desktop']
        self.reader.direct_grid(value, room)
        for change in (lambda v: v['ui'].pop('hud'), lambda v: v['ui'].update(held=True),
                       lambda v: v['ui'].update(feedback={'held': False}), lambda v: v['ui'].update(peek={'hidden': True}),
                       lambda v: v['native'].update(shellLast=True), lambda v: v['native']['order'].reverse(),
                       lambda v: v['ui']['gesture'].update(running=True), lambda v: v['ui']['room'].update(mode='classic')):
            bad = copy.deepcopy(value); change(bad)
            with self.assertRaises(ValueError): self.reader.direct_grid(bad, room)
        packet = {'id': 'wheel-5', 'from': 'a', 'to': 'b', 'source': 'trusted-wheel', 'direction': 'left'}
        ui = {'gesture': {'lastResult': {'id': 'wheel-5', 'from': 'a', 'to': 'b', 'completed': True}}}
        def check(row): self.reader.direct_result(ui, {'packet': row}, 'a', 'b', 'trusted-wheel', 'left')
        check(packet)
        for change in ({'id': 'wheel-4'}, {'from': 'b'}, {'direction': 'right'}, {'returnToGrid': False}, {'source': 'nora-wheel'}):
            with self.assertRaises(ValueError): check({**packet, **change})

    def test_direct_room_live_presentation_has_no_capture_or_overlay_lease(self):
        slide = {'strategy': 'live', 'phase': 'complete', 'presented': True, 'decoded': False, 'animated': False,
                 'borrowedHold': False, 'direction': 1, 'snapshotCaptures': 0, 'layoutCalls': 1,
                 'startedAt': 110, 'selectedAt': 114, 'layoutAt': 120}
        def check(row): self.reader.live_slide(row, {'performanceNow': 105}, {'performanceNow': 130}, 1)
        check(slide)
        for change in ({'strategy': 'nora-snapshot'}, {'borrowedHold': True}, {'snapshotCaptures': 1},
                       {'direction': -1}, {'layoutCalls': 2}, {'startedAt': 104}, {'selectedAt': 125}, {'layoutAt': 131}):
            with self.assertRaises(ValueError): check({**slide, **change})

    def test_single_grid_prefix_gaps_refuse_native_and_request_positions(self):
        def input_gap(facts, position, at):
            action = copy.deepcopy(facts['nativeInputs'][0]); page = facts['initialPages'][1]
            bounds = facts['singleViewReturns']['cases'][0]['baseline']['native']['pages'][1]['actualBounds']
            action.update(tabId=page['id'], webContentsId=page['webContentsId'], at=at, observedAt=at + 2, viewOffset=copy.deepcopy(bounds))
            action['point'] = {axis: int(action['contentBounds'][axis] + bounds[axis] + action['clientPoint'][axis]) for axis in ('x', 'y')}
            action['nativeReceipt'].update(postedAt=at, completedAt=at + 1, cursor=copy.deepcopy(action['point']))
            action['nativeReceipt']['request']['point'] = copy.deepcopy(action['point'])
            facts['nativeInputs'].insert(position, action)
            for row in facts['singleViewReturns']['cases']:
                if row['calibration']['inputIndex'] >= position:
                    row['calibration']['inputIndex'] += 1
                    for post in row['posts']: post['index'] += 1

        def request_gap(facts, position, at):
            extra = copy.deepcopy(facts['swipeRequests'][0]); extra['at'] = at
            extra['packet'].update(id='unclaimed-adjacent-room-request', to=facts['rooms'][1], returnToGrid=False, classicTabId='')
            facts['swipeRequests'].insert(position, extra)
            for row in facts['singleViewReturns']['cases']:
                if row['requestsStart'] >= position:
                    row['requestsStart'] += 1; row['requestsEnd'] += 1
                    for post in row['posts']: post['requestsEnd'] += 1

        # Original80 accepted both middle insertions. The prefix must also
        # start at zero and stop exactly where the old grid input begins.
        for position, at in ((0, 10500), (21, 14000), (42, 18500), (63, 22500), (84, 25700)):
            facts = single_grid_ledger(); input_gap(facts, position, at)
            self.reader.inputs(facts)
            with self.subTest(kind='input', position=position), self.assertRaises(ValueError): self.checked(facts)
        for position, at in ((0, 10500), (1, 14000), (2, 18500), (3, 22500), (4, 25700)):
            facts = single_grid_ledger(); request_gap(facts, position, at)
            self.reader.inputs(facts)
            with self.subTest(kind='request', position=position), self.assertRaises(ValueError): self.checked(facts)

    def test_single_grid_retains_old_suffix_floor_first_input_and_global_cap(self):
        facts = single_grid_ledger(); prefix = sum(1 + len(row['posts']) for row in facts['singleViewReturns']['cases'])
        self.assertEqual(len(facts['nativeInputs']) - prefix, 25); self.checked(facts)
        short = copy.deepcopy(facts); short['nativeInputs'].pop(); self.reader.inputs(short)
        with self.assertRaisesRegex(ValueError, '25-row minimum'): self.checked(short)
        wrong_first = copy.deepcopy(facts); wrong_first['pageGesture']['calibrationInput'] = copy.deepcopy(wrong_first['nativeInputs'][prefix + 1])
        with self.assertRaisesRegex(ValueError, 'actual first grid calibration'): self.checked(wrong_first)
        early = copy.deepcopy(facts); early['pageGesture']['before']['ui']['at'] = early['nativeInputs'][prefix]['at'] + 1
        with self.assertRaisesRegex(ValueError, 'retained original grid calibration'): self.checked(early)

        def append_owned_input(value):
            action = copy.deepcopy(value['nativeInputs'][-1]); at = action['observedAt'] + 10
            action.update(at=at, observedAt=at + 2); action['nativeReceipt'].update(postedAt=at, completedAt=at + 1)
            value['nativeInputs'].append(action)
        while len(facts['nativeInputs']) < 300: append_owned_input(facts)
        self.checked(facts)
        append_owned_input(facts)
        with self.assertRaisesRegex(ValueError, 'complete actual gesture native input ledger'): self.checked(facts)

    def test_single_grid_complete_four_direction_native_ledger_and_old_grid_counterexample(self):
        facts = single_grid_ledger(); self.assertFalse(facts['actualInstalled']); self.assertTrue(facts['synthetic']); self.assertIs(self.checked(facts), facts['singleViewReturns'])
        # The exact unchanged old snapshot validates four visible grid pages,
        # so that evidence cannot establish the new one-visible-view premise.
        old = facts['singleViewReturns']['cases'][0]['baseline']
        self.reader.snapshot({'native': old['native'], 'pages': old['pages'], 'ui': old['ui']}, facts, facts['rooms'][0])
        missing = copy.deepcopy(facts); del missing['singleViewReturns']
        with self.assertRaisesRegex(ValueError, 'mandatory actual single-view'): self.checked(missing)
        wrong = copy.deepcopy(facts); wrong['singleViewReturns']['cases'][0]['before'] = copy.deepcopy(old)
        with self.assertRaises(ValueError): self.checked(wrong)

    def test_single_grid_scope_requests_ack_preconditions_and_originals_refuse(self):
        changes = [
            lambda f: f['singleViewReturns']['cases'].reverse(),
            lambda f: f['singleViewReturns']['scope'].update(pid=55.0),
            lambda f: f['singleViewReturns']['scope'].update(shellWebContentsId=101),
            lambda f: f['singleViewReturns'].update(physicalReleaseObserved=True),
            lambda f: f['singleViewReturns'].update(quietMs=280.0),
            lambda f: f['singleViewReturns']['cases'][0].update(adjacentRoom='desk-1'),
            lambda f: f['singleViewReturns']['cases'][0]['entry'].update(shown=False),
            lambda f: f['singleViewReturns']['cases'][0]['entry']['context'].update(accepted=False),
            lambda f: f['singleViewReturns']['cases'][0]['before']['native']['pages'].pop(),
            lambda f: f['singleViewReturns']['cases'][0]['before']['ui']['room'].update(classicTabId='', mode='grid'),
            lambda f: f['singleViewReturns']['cases'][0]['before']['ui'].update(desktop='desk-2'),
            lambda f: f['singleViewReturns']['cases'][0]['returned']['ui']['gesture']['lastResult'].update(returnedToGrid=False),
            lambda f: f['singleViewReturns']['cases'][0]['returned']['ui']['gesture']['lastResult'].update(completed=True),
            lambda f: f['singleViewReturns']['cases'][0].update(requestsEnd=0),
            lambda f: f['swipeRequests'].clear(),
            lambda f: f['originalPages'][0].update(webContentsId=200.0),
            lambda f: f['initialPages'][0].update(navigationEpoch=3.0),
            lambda f: f['singleViewReturns']['cases'][0]['before']['pages'][0].update(field='lost draft'),
            lambda f: f['singleViewReturns']['cases'][0]['before']['pages'][0].update(timeOrigin=999),
            lambda f: f['singleViewReturns']['cases'][0]['returned']['native']['pages'][0]['bounds'].update(width=592),
            lambda f: f['singleViewReturns']['cases'][0]['after']['pages'][0]['viewport'].update(width=1200),
            lambda f: f['pageGesture']['before']['ui'].update(at=12000),
            lambda f: f['singleViewReturns']['observerReset'].update(before=0),
        ]
        for index, change in enumerate(changes):
            facts = single_grid_ledger(); change(facts)
            with self.subTest(index=index), self.assertRaises((ValueError, KeyError, IndexError)): self.checked(facts)
        for field, value in (('to', 'desk-2'), ('from', 'desk-2'), ('returnToGrid', False), ('direction', 'right'), ('tabId', 'page-2')):
            facts = single_grid_ledger(); facts['swipeRequests'][0]['packet'][field] = value; facts['singleViewReturns']['cases'][0]['request'][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError): self.checked(facts)

    def test_single_grid_whole_map_retention_and_strict_type_refusals(self):
        for field, value in (('samePage', False), ('sameWebContents', False), ('recordSamePage', False), ('destroyed', True), ('navigationEpoch', 4),
                             ('navigationEpoch', 3.0), ('webContentsId', 208), ('webContentsId', 101.0), ('mainFrameLoading', True), ('error', 'render-process-gone'),
                             ('url', 'https://unrelated.invalid/'), ('requestedURL', 'https://unrelated.invalid/'), ('desk', 'desk-3')):
            facts = single_grid_ledger(); row = next(row for row in facts['singleViewReturns']['cases'][0]['posts'][5]['retention']['pages'] if row['id'] == 'page-1'); row[field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ValueError): self.checked(facts)
        facts = single_grid_ledger(); sample = facts['singleViewReturns']['cases'][1]['after']['retention']; sample['pages'].pop(0); sample['count'] -= 1
        with self.assertRaises(ValueError): self.checked(facts)
        facts = single_grid_ledger(); facts['singleViewReturns']['cases'][0]['posts'][3]['preInput']['retention']['sequence'] = 0
        with self.assertRaises(ValueError): self.checked(facts)
        # An already-running original target may finish without replacement,
        # another navigation epoch, a new target, or a renderer error.
        facts = single_grid_ledger(); facts['originalPages'][0]['url'] = ''
        old = next(row for row in facts['singleViewReturns']['before']['pages'] if row['id'] == 'original-0'); old.update(url='', loading=True, mainFrameLoading=True)
        self.checked(facts)

    def test_single_grid_native_target_directed_geometry_and_continuing_event_refusals(self):
        changes = [
            lambda f: f['singleViewReturns']['cases'][0]['posts'][3]['ack']['events'][0].update(trusted=False),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][3]['ack']['events'][0].update(target='other-page'),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][3]['ack']['events'].clear(),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][3]['ack'].update(webContentsId=105),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][3]['ack'].update(timeOrigin=1001.0),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][3]['ack'].update(count=5.0),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][3].update(index=True),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][12]['ack']['events'][0].update(deltaX=-12),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][12].update(bankActive='desk-2'),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][12]['state'].update(desktop='desk-2'),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][12].update(afterReturn=False),
            lambda f: f['singleViewReturns']['cases'][0]['posts'][12].update(requestsEnd=2),
            lambda f: f['singleViewReturns']['cases'][0]['quiet']['ack'].update(count=22),
            lambda f: f['singleViewReturns']['cases'][0]['quiet']['ack'].update(at=13025),
            lambda f: f['nativeInputs'][4]['nativeReceipt']['observations']['after']['state'].update(foreground='99'),
        ]
        for index, change in enumerate(changes):
            facts = single_grid_ledger(); change(facts)
            with self.subTest(index=index), self.assertRaises(ValueError): self.checked(facts)
        facts = single_grid_ledger(); case = facts['singleViewReturns']['cases'][0]; post = case['posts'][3]; action = facts['nativeInputs'][post['index']]
        # A self-consistent declared point/driver receipt still cannot substitute
        # for the independently observed pre-post Page view offset.
        action['viewOffset']['x'] += 1; action['point']['x'] += 1; action['nativeReceipt']['cursor']['x'] += 1; action['nativeReceipt']['request']['point']['x'] += 1
        post['target'] = {key: copy.deepcopy(action[key]) for key in post['target']}
        post['preInput']['target'] = copy.deepcopy(post['target'])
        self.reader.inputs(facts)
        with self.assertRaisesRegex(ValueError, 'pre-post native Page bounds'): self.checked(facts)
        for position, layout in ((0, 'baseline'), (12, 'before')):
            facts = single_grid_ledger(); case = facts['singleViewReturns']['cases'][0]; case['posts'][position]['preInput']['native'] = copy.deepcopy(case[layout]['native'])
            with self.assertRaisesRegex(ValueError, 'skipped classic or reverted'): self.checked(facts)
        facts = single_grid_ledger()
        for case in facts['singleViewReturns']['cases']:
            for key in ('baseline', 'before', 'returned', 'after'): case[key]['ui']['room']['tree'] = {}
            for post in case['posts']: post['state']['room']['tree'] = {}
        with self.assertRaisesRegex(ValueError, 'saved four-page room arrangement'): self.checked(facts)


    def test_single_grid_requires_normal_stack_and_an_exposed_native_target(self):
        facts = single_grid_ledger(); self.checked(facts)
        for index in (0, 2):
            case = facts['singleViewReturns']['cases'][index]
            pre = case['calibration']['preInput']
            action = facts['nativeInputs'][case['calibration']['inputIndex']]
            for change in (lambda n: n.update(shellLast=True), lambda n: n.update(shellVisible=False),
                           lambda n: n['order'].append('shell'), lambda n: n['order'].reverse(), lambda n: n['order'].pop(2),
                           lambda n: n['others'].clear(), lambda n: n['others'][0].update(visible=True),
                           lambda n: n['pages'][0 if index == 0 else 4]['actualBounds'].update(y=500 if index == 0 else 0)):
                altered = copy.deepcopy(pre); change(altered['native'])
                with self.assertRaises(ValueError):
                    self.reader.single_target_binding(case, action, pre['target'], altered, facts['singleViewReturns']['controlOwner'])

    def test_single_grid_control_axes_shell_hit_and_event_owner_refusals(self):
        facts = single_grid_ledger(); self.checked(facts)
        self.assertEqual([(row['inputDirection'], row['surface'], row['axis'], row['direction'], row['originRoom']) for row in facts['singleViewReturns']['cases']],
                         [('left', 'page', 'x', 'left', 'desk-1'), ('right', 'page', 'x', 'right', 'desk-2'),
                          ('up', 'control', 'y', 'right', 'desk-2'), ('down', 'control', 'y', 'left', 'desk-1')])
        for change in (
            lambda f: f['singleViewReturns']['cases'].__delitem__(slice(2, None)),
            lambda f: f['singleViewReturns']['controlOwner'].update(webContentsId=5.0),
            lambda f: f['singleViewReturns']['controlOwner'].update(identity='shell:101'),
            lambda f: f['singleViewReturns']['controlOwner'].update(timeOrigin=1000.0),
            lambda f: f['singleViewReturns'].update(controlObserverRemoved=False),
            lambda f: f['singleViewReturns'].update(controlObserverRemovalError={'message': 'original cleanup failed'}),
        ):
            bad = copy.deepcopy(facts); change(bad)
            with self.assertRaises(ValueError): self.checked(bad)
        for case_index in (2, 3):
            for change in (
                lambda row: row.update(axis='x'), lambda row: row.update(surface='page'),
                lambda row: row.update(direction='left' if row['direction'] == 'right' else 'right'),
                lambda row: row['calibration'].update(beforeCount=row['calibration']['beforeCount']+1),
                lambda row: row['calibration']['preInput']['control'].update(hitOwned=False),
                lambda row: row['calibration']['preInput']['control'].update(enabled=False),
                lambda row: row['posts'][0]['preInput']['control'].update(visible=False),
                lambda row: row['posts'][0]['preInput']['control'].update(webContentsId=101),
                lambda row: row['posts'][0]['preInput']['control'].update(timeOrigin=1000.0),
                lambda row: row['posts'][0]['preInput']['control']['point'].update(x=41),
                lambda row: row['posts'][0]['preInput']['control']['bounds'].update(x=41),
                lambda row: row['posts'][0]['preInput']['control'].update(at=row['posts'][0]['preInput']['at']-1),
                lambda row: row['posts'][0]['ack'].pop('tabId'),
                lambda row: row['posts'][0]['ack'].update(webContentsId=101),
                lambda row: row['posts'][0]['ack'].update(timeOrigin=1000.0),
                lambda row: row['posts'][0]['ack']['events'][0].update(target='gesture-pad'),
                lambda row: row['posts'][0]['ack']['events'][0].update(deltaX=12),
                lambda row: row['posts'][0]['ack']['events'][0].update(clientX=43),
                lambda row: row['quiet']['ack'].pop('tabId'),
            ):
                bad = copy.deepcopy(facts); change(bad['singleViewReturns']['cases'][case_index])
                with self.subTest(case=case_index, change=change), self.assertRaises(ValueError): self.checked(bad)
            # A valid generic owned shell post is insufficient: the selected
            # actual control's WC/selector and pre-post hit must also agree.
            bad = copy.deepcopy(facts); row = bad['singleViewReturns']['cases'][case_index]; post = row['posts'][0]
            action = bad['nativeInputs'][post['index']]; action.update(selector='#desks-close', webContentsId=6)
            post['target'] = {key: copy.deepcopy(action[key]) for key in post['target']}; post['preInput']['target'] = copy.deepcopy(post['target'])
            self.reader.inputs(bad)
            with self.assertRaisesRegex(ValueError, 'actual shell owner'): self.checked(bad)
            bad = copy.deepcopy(facts); row = bad['singleViewReturns']['cases'][case_index]; packet = bad['swipeRequests'][case_index]['packet']
            packet.update(tabId=row['classicTabId']); row['request'] = copy.deepcopy(packet)
            with self.assertRaisesRegex(ValueError, 'main request'): self.checked(bad)

    def test_single_grid_complete_partition_preserves_every_old_scenario_input(self):
        facts = single_grid_partition_ledger(); self.checked(facts)
        result = self.reader.complete_input_partition(facts, self.reader.inputs(facts))
        self.assertIs(result, facts['inputPartition']); self.assertEqual(len(result['rows']), len(facts['nativeInputs']))
        self.assertEqual(len(facts['pageGesture']['cadence']), 20)
        self.assertEqual(result['rows'][-10:], [{'label': label, 'index': facts['singleViewReturns']['inputEnd']+22+index} for index, label in enumerate(
            ['button:calibration', 'button:input', 'nora:open', 'nora:close', 'nora-wheel:open', 'nora-wheel:calibration', 'nora-wheel:input', 'nora-wheel:close', 'lock:wheel', 'privacy:open'])])

        def checked(value):
            self.checked(value)
            return self.reader.complete_input_partition(value, self.reader.inputs(value))

        def extra_owned(value, position):
            # Preserve the original scenario receipts while inserting an
            # otherwise valid owned User32 wheel and consistently shifting the
            # declared allocation. A broader cap cannot identify this gap.
            action = copy.deepcopy(value['nativeInputs'][value['singleViewReturns']['inputEnd']])
            at = value['nativeInputs'][position-1]['observedAt']+10
            action.update(at=at, observedAt=at+2)
            action['nativeReceipt'].update(postedAt=at, completedAt=at+1)
            value['nativeInputs'].insert(position, action)
            partition = value['inputPartition']; partition['end'] += 1
            partition['rows'].insert(position, {'label': 'unclaimed-owned-wheel', 'index': position})
            for index, row in enumerate(partition['rows']): row['index'] = index
            for key in ('lock', 'privacy'):
                if value[key]['inputIndex'] >= position: value[key]['inputIndex'] += 1

        prefix = facts['singleViewReturns']['inputEnd']
        for position in (prefix, prefix+22, prefix+25, len(facts['nativeInputs'])):
            bad = copy.deepcopy(facts); extra_owned(bad, position); self.reader.inputs(bad)
            if position != prefix: self.checked(bad)
            with self.subTest(unclaimed=position), self.assertRaises(ValueError): checked(bad)
        for change in (
            lambda f: f.pop('inputPartition'),
            lambda f: f['inputPartition'].update(complete=1),
            lambda f: f['inputPartition']['rows'][0].update(index=False),
            lambda f: f['pageGesture'].update(inputBegin=float(prefix)),
            lambda f: f['nora'].update(close=copy.deepcopy(f['nora']['click'])),
            lambda f: f['pageGesture']['cadence'].pop(),
            lambda f: f['buttonGesture'].update(input=f['buttonGesture']['calibrationInput']),
            lambda f: f['noraWheel'].update(calibrationInput=copy.deepcopy(f['noraWheel']['input'])),
            lambda f: f['lock'].update(inputIndex=float(f['lock']['inputIndex'])),
            lambda f: f['privacy'].pop('open'),
            lambda f: f['inputPartition']['rows'][-1].update(label='not-the-private-open'),
        ):
            bad = copy.deepcopy(facts); change(bad)
            with self.subTest(change=change), self.assertRaises(ValueError): checked(bad)


G = load('mouse665-windows-gestures-evidence.py')


def paired_clock_fixture(at, origin=10000, offset=0):
    return {'wallAt': at, 'performanceBefore': at-origin-offset, 'performanceAfter': at-origin-offset, 'timeOrigin': origin}


def opening_fixture(matrix3d=False):
    frames = []
    for at, progress in ((120, .1), (160, .5), (230, .9), (400, 1), (416, 1)):
        dy = 100 * (1 - progress)
        transform = f'matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,{dy},0,1)' if matrix3d else f'matrix(1,0,0,1,0,{dy})'
        frames.append({'at': at, 'clock': paired_clock_fixture(10000+at), 'stamp': at - .1, 'progress': progress, 'state': 'open' if progress == 1 else 'opening',
                       'transform': transform, 'bounds': {'x': 20, 'y': 40 + dy, 'width': 300, 'height': 100}, 'overlay': True, 'holdsNative': False})
    facts = {'startedAt': 10000, 'completedAt': 20000, 'singleViewReturns': {'controlOwner': {'webContentsId': 2, 'timeOrigin': 10000, 'clock': paired_clock_fixture(10050)}},
             'pageCaptures': [{'at': 10302, 'tabId': 'page1', 'webContentsId': 21}]}
    nora = {'click': {'at': 10100, 'observedAt': 10102}, 'before': {'ui': {'at': 10090, 'performanceNow': 90, 'timeOrigin': 10000, 'clock': paired_clock_fixture(10090)}}, 'captureCountBefore': 0,
            'captureCalls': copy.deepcopy(facts['pageCaptures']), 'firstMovingDelayMs': 20,
            'trace': {'done': True, 'click': {'trusted': True, 'at': 100, 'timeOrigin': 10000, 'clock': paired_clock_fixture(10100)}, 'frames': frames},
            'opened': {'ui': {'at': 10420, 'performanceNow': 420, 'timeOrigin': 10000, 'clock': paired_clock_fixture(10420), 'nora': {'open': True, 'preparing': False, 'presentation': 'live-overlay', 'usesLivePages': True,
                'holdsNative': False, 'motion': {'kind': 'slide', 'state': 'open', 'progress': 1, 'translateY': 0},
                'diagnostics': {'events': [{'event': 'complete', 'to': 1, 'performanceNow': 300, 'clock': paired_clock_fixture(10300)}]}}}}}
    return nora, facts


def motion_scope_fixture(inherited=False):
    nora, facts = opening_fixture()
    facts['singleViewReturns'] = {'controlOwner': {'webContentsId': 2, 'timeOrigin': 10000, 'clock': paired_clock_fixture(10050)}}
    facts['noraWheel'] = {'before': {'ui': {'at': 11000, 'performanceNow': 1000, 'timeOrigin': 10000, 'clock': paired_clock_fixture(11000)}}}
    nora['click'].update(webContentsId=2, tabId=None)
    nora['close'] = {'at': 10450, 'webContentsId': 2, 'tabId': None}
    nora['before']['ui'].update(timeOrigin=10000, nora={'diagnostics': {'current': {'generation': 30}}})
    nora['opened']['ui']['timeOrigin'] = 10000
    nora['after'] = {'ui': {'at': 10800, 'performanceNow': 800, 'timeOrigin': 10000, 'clock': paired_clock_fixture(10800), 'nora': {'diagnostics': {'current': {'generation': 33}}}}}
    def observation(at, reduced, generation):
        return {'webContentsId': 2, 'at': at, 'performanceNow': at - 10000, 'timeOrigin': 10000, 'clock': paired_clock_fixture(at), 'reduced': reduced, 'animateType': 'function',
                'motion': {'active': False, 'goal': 0, 'progress': 0, 'settled': True, 'open': False, 'preparing': False,
                           'trayOpen': False, 'trayHidden': True,
                           'current': {'generation': generation, 'goal': 0, 'preparing': False, 'phase': 'closed', 'movement': None, 'shade': None}}}
    nora['motionMedia'] = {'schema': 1, 'scope': 'nora-opening', 'method': 'Emulation.setEmulatedMedia',
        'feature': {'name': 'prefers-reduced-motion', 'value': 'no-preference'}, 'debuggerBefore': False, 'debuggerScoped': True, 'debuggerAfter': False,
        'appliedAt': 10094, 'clearedAt': 10805, 'before': observation(10092, inherited, 30),
        'scoped': observation(10096, False, 30), 'restored': observation(10806, inherited, 33)}
    return nora, facts


def privacy_clock_fixture():
    nora, facts = opening_fixture(); facts['singleViewReturns']['controlOwner']['identity'] = 'shell:2'
    before = copy.deepcopy(nora['opened']); before['ui']['private'] = False
    def owner(origin, at, private):
        return {'webContentsId': 2, 'identity': 'shell:2', 'timeOrigin': origin, 'private': private, 'ready': True,
                'clock': paired_clock_fixture(at, origin)}
    def ui(origin, at, private):
        return {'at': at, 'performanceNow': at-origin, 'timeOrigin': origin, 'clock': paired_clock_fixture(at, origin), 'private': private}
    privacy = {'before': before, 'private': ui(10440, 10499, True), 'after': {'ui': ui(10540, 10580, False)},
        'enter': {'schema': 1, 'expectedPrivate': True, 'webContentsId': 2, 'startedAt': 10430, 'toggledAt': 10480,
                  'readyAt': 10490, 'completedAt': 10496, 'owner': owner(10440, 10495, True)},
        'leave': {'schema': 1, 'expectedPrivate': False, 'webContentsId': 2, 'startedAt': 10510, 'toggledAt': 10560,
                  'readyAt': 10570, 'completedAt': 10576, 'owner': owner(10540, 10575, False)}}
    return privacy, facts


class NoraMotionScopeEvidence(unittest.TestCase):
    def test_private_and_restored_shell_documents_have_separate_observed_anchors(self):
        privacy, facts = privacy_clock_fixture(); G.privacy_document_clocks(privacy, facts)
        with self.assertRaises(ValueError): G.ui_clock(privacy['private'], facts)
        with self.assertRaises(ValueError): G.ui_clock(privacy['after']['ui'], facts)
        # A restored normal document can estimate its epoch independently; only
        # that new document's raw anchor/observations are compared with each other.
        self.offset_renderer_clock(privacy['leave']['owner'], -48)
        self.offset_renderer_clock(privacy['after'], -48)
        G.privacy_document_clocks(privacy, facts)

    def test_privacy_anchor_cannot_hide_missing_navigation_foreign_owner_or_replayed_document(self):
        changes = [lambda p: p.pop('enter'), lambda p: p.pop('leave'),
                   lambda p: p['enter'].update(schema=True), lambda p: p['enter'].update(expectedPrivate=False),
                   lambda p: p['enter'].update(webContentsId=True), lambda p: p['leave']['owner'].update(webContentsId=3),
                   lambda p: p['enter']['owner'].update(identity='shell:3'), lambda p: p['enter']['owner'].update(ready=False),
                   lambda p: p['enter']['owner'].update(private=False), lambda p: p['after']['ui'].update(private=True),
                   lambda p: p['enter'].update(startedAt=10419), lambda p: p['enter'].update(toggledAt=10491),
                   lambda p: p['leave'].update(readyAt=10576), lambda p: p['leave'].update(completedAt=10581),
                   lambda p: p['leave']['owner']['clock'].update(wallAt=10569),
                   lambda p: p['after']['ui']['clock'].update(performanceBefore=34),
                   lambda p: p['before']['ui'].update(timeOrigin=10440)]
        for change in changes:
            privacy, facts = privacy_clock_fixture(); change(privacy)
            with self.subTest(change=changes.index(change)), self.assertRaises(ValueError): G.privacy_document_clocks(privacy, facts)
        for origin in (10000,10440):
            privacy, facts = privacy_clock_fixture()
            owner=privacy['leave']['owner'];owner.update(timeOrigin=origin,clock=paired_clock_fixture(10575,origin))
            privacy['after']['ui'].update(timeOrigin=origin,performanceNow=10580-origin,clock=paired_clock_fixture(10580,origin))
            with self.subTest(origin=origin), self.assertRaisesRegex(ValueError, 'reused'): G.privacy_document_clocks(privacy, facts)

    @staticmethod
    def offset_renderer_clock(value, offset):
        if isinstance(value, dict):
            clock = value.get('clock')
            if isinstance(clock, dict):
                clock['performanceBefore'] -= offset; clock['performanceAfter'] -= offset
                if 'performanceNow' in value: value['performanceNow'] -= offset
                elif 'at' in value: value['at'] -= offset
                if 'stamp' in value: value['stamp'] -= offset
            for key, child in value.items():
                if key != 'clock': NoraMotionScopeEvidence.offset_renderer_clock(child, offset)
        elif isinstance(value, list):
            for child in value: NoraMotionScopeEvidence.offset_renderer_clock(child, offset)

    def test_observed_wall_monotonic_offset_is_not_assumed_zero(self):
        for offset in (0, 48, -48):
            nora, facts = motion_scope_fixture(True)
            for value in (nora, facts): self.offset_renderer_clock(value, offset)
            with self.subTest(offset=offset): G.motion_scope(nora, facts); G.opening(nora, facts)

    def test_clock_pair_rejects_missing_foreign_reordered_or_unbounded_readings(self):
        changes = [lambda c: c.pop('wallAt'), lambda c: c.update(wallAt=True),
                   lambda c: c.update(performanceBefore=True), lambda c: c.update(performanceAfter=float('nan')),
                   lambda c: c.update(timeOrigin=9999), lambda c: c.update(performanceBefore=c['performanceAfter']+1),
                   lambda c: c.update(performanceBefore=c['performanceAfter']-6),
                   lambda c: c.update(wallAt=c['wallAt']+7),
                   lambda c: c.update(performanceBefore=1, performanceAfter=1)]
        for change in changes:
            nora, facts = opening_fixture(); change(nora['trace']['frames'][0]['clock'])
            with self.subTest(change=changes.index(change)), self.assertRaises(ValueError): G.opening(nora, facts)
        for target in ('clock', 'anchor'):
            nora, facts = opening_fixture()
            (nora['opened']['ui'] if target == 'clock' else facts['singleViewReturns']['controlOwner']).pop('clock')
            with self.subTest(target=target), self.assertRaises(ValueError): G.opening(nora, facts)

    def test_clock_pair_requires_original_top_level_values_and_document_owner(self):
        for field, value in (('at', 10421), ('performanceNow', 421), ('timeOrigin', 10001)):
            nora, facts = opening_fixture(); nora['opened']['ui'][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError): G.opening(nora, facts)
        nora, facts = opening_fixture(); facts['singleViewReturns']['controlOwner']['webContentsId'] = True
        with self.assertRaises(ValueError): G.opening(nora, facts)

    def test_clock_pair_uses_measured_read_uncertainty_without_overlapping_its_anchor(self):
        facts = {'startedAt': 999990, 'completedAt': 1001000, 'singleViewReturns': {'controlOwner': {
            'webContentsId': 2, 'timeOrigin': 1000, 'clock': {'wallAt': 1000000, 'performanceBefore': 100, 'performanceAfter': 100, 'timeOrigin': 1000}}}}
        # The real wall read can have occurred at performance200.9. A4.9ms
        # pause before the second monotonic read must not become invented drift.
        point = {'wallAt': 1000100, 'performanceBefore': 200.9, 'performanceAfter': 205.8, 'timeOrigin': 1000}
        self.assertEqual(G.paired_clock(point, facts), point)
        facts['singleViewReturns']['controlOwner']['clock']['performanceAfter'] = 104
        overlap = {'wallAt': 1000001, 'performanceBefore': 101, 'performanceAfter': 102, 'timeOrigin': 1000}
        with self.assertRaisesRegex(ValueError, 'ordering'): G.paired_clock(overlap, facts)

    def test_offset_does_not_hide_capture_before_actual_completion(self):
        nora, facts = opening_fixture()
        for value in (nora, facts): self.offset_renderer_clock(value, 48)
        # The old uncalibrated epoch sum is10252, but completion was observed
        # at10300 wall time. A capture at10270 is genuinely too early.
        facts['pageCaptures'][0]['at'] = 10270; nora['captureCalls'] = copy.deepcopy(facts['pageCaptures'])
        with self.assertRaisesRegex(ValueError, 'screenshot prework'): G.opening(nora, facts)

    def test_offset_keeps_the_exact_150ms_first_motion_limit(self):
        nora, facts = opening_fixture()
        for row, at in zip(nora['trace']['frames'][:3], (251, 270, 290)):
            row.update(at=at, clock=paired_clock_fixture(10000+at), stamp=at-.1)
        nora['firstMovingDelayMs'] = 151
        for value in (nora, facts): self.offset_renderer_clock(value, 48)
        with self.assertRaisesRegex(ValueError, 'exceeded150ms'): G.opening(nora, facts)

    def test_raf_clock_brackets_cannot_overlap_the_click_or_each_other(self):
        for which in ('click', 'frame'):
            nora, facts = opening_fixture()
            if which == 'click':
                nora['trace']['click']['clock'].update(performanceBefore=118, performanceAfter=122, wallAt=10118)
                nora['trace']['click']['at'] = 118; nora['click'].update(at=10118, observedAt=10122); nora['firstMovingDelayMs'] = 2
            else:
                nora['trace']['frames'][0]['clock']['performanceAfter'] = 124
                nora['trace']['frames'][1].update(at=122, stamp=121.9, clock=paired_clock_fixture(10122))
            with self.subTest(which=which), self.assertRaisesRegex(ValueError, 'reordered'): G.opening(nora, facts)

    def test_completion_must_follow_motion_and_precede_the_first_settled_frame(self):
        for at in (110, 229, 401):
            nora, facts = opening_fixture()
            nora['opened']['ui']['nora']['diagnostics']['events'][0].update(performanceNow=at, clock=paired_clock_fixture(10000+at))
            facts['pageCaptures'][0]['at'] = 10000+at+5; nora['captureCalls'] = copy.deepcopy(facts['pageCaptures'])
            with self.subTest(at=at), self.assertRaisesRegex(ValueError, 'last moving and first settled'): G.opening(nora, facts)

    def test_normal_motion_scope_restores_either_inherited_preference_before_the_next_case(self):
        for inherited in (False, True):
            nora, facts = motion_scope_fixture(inherited); G.motion_scope(nora, facts); G.opening(nora, facts)

    def test_normal_motion_scope_rejects_missing_foreign_uncleared_or_unrestored_evidence(self):
        changes = [lambda n, f: n.pop('motionMedia'),
                   lambda n, f: n['motionMedia'].update(schema=True),
                   lambda n, f: n['motionMedia'].update(scope='whole-fixture'),
                   lambda n, f: n['motionMedia'].update(method='fake'),
                   lambda n, f: n['motionMedia']['feature'].update(value='reduce'),
                   lambda n, f: n['motionMedia'].update(debuggerBefore=True),
                   lambda n, f: n['motionMedia'].update(debuggerScoped=False),
                   lambda n, f: n['motionMedia'].update(debuggerAfter=True),
                   lambda n, f: n['motionMedia'].update(cleanupError={'message': 'failed'}),
                   lambda n, f: n['motionMedia'].pop('clearedAt'),
                   lambda n, f: n['motionMedia'].update(appliedAt=10101),
                   lambda n, f: n['motionMedia'].update(clearedAt=10440),
                   lambda n, f: n['motionMedia']['scoped'].update(at=10093),
                   lambda n, f: n['motionMedia']['restored'].update(at=11001),
                   lambda n, f: n['motionMedia']['scoped'].update(reduced=True),
                   lambda n, f: n['motionMedia']['before'].update(reduced=1),
                   lambda n, f: n['motionMedia']['restored'].update(reduced=False),
                   lambda n, f: n['motionMedia']['scoped']['motion']['current'].update(generation=31),
                   lambda n, f: n['motionMedia']['restored']['motion']['current'].update(generation=32),
                   lambda n, f: n['click'].update(webContentsId=3),
                   lambda n, f: n['close'].update(tabId='page1'),
                   lambda n, f: n['trace']['click'].update(timeOrigin=9999)]
        for change in changes:
            nora, facts = motion_scope_fixture(True); change(nora, facts)
            with self.subTest(change=changes.index(change)), self.assertRaises(ValueError): G.motion_scope(nora, facts)
        for stage in ('before', 'scoped', 'restored'):
            for change in ({'webContentsId': 3}, {'timeOrigin': 10001}, {'animateType': 'undefined'}, {'performanceNow': -1}):
                nora, facts = motion_scope_fixture(); nora['motionMedia'][stage].update(change)
                with self.subTest(stage=stage, change=change), self.assertRaises(ValueError): G.motion_scope(nora, facts)
            for change in ({'active': True}, {'open': True}, {'preparing': True}, {'trayOpen': True}, {'settled': False}, {'trayHidden': False}, {'goal': 1}, {'progress': 1}):
                nora, facts = motion_scope_fixture(); nora['motionMedia'][stage]['motion'].update(change)
                with self.subTest(stage=stage, change=change), self.assertRaises(ValueError): G.motion_scope(nora, facts)
            for change in ({'phase': 'open'}, {'goal': False}, {'preparing': True}, {'movement': {}}, {'shade': {}}, {'generation': True}):
                nora, facts = motion_scope_fixture(); nora['motionMedia'][stage]['motion']['current'].update(change)
                with self.subTest(stage=stage, change=change), self.assertRaises(ValueError): G.motion_scope(nora, facts)

    def test_normal_motion_shell_owner_rejects_booleans_even_when_the_real_id_is_one(self):
        nora, facts = motion_scope_fixture()
        facts['singleViewReturns']['controlOwner']['webContentsId'] = 1
        for stage in ('before', 'scoped', 'restored'): nora['motionMedia'][stage]['webContentsId'] = 1
        for key in ('click', 'close'): nora[key]['webContentsId'] = 1
        G.motion_scope(nora, facts)
        for target in ('owner', 'before', 'scoped', 'restored', 'click', 'close'):
            bad, report = copy.deepcopy(nora), copy.deepcopy(facts)
            row = report['singleViewReturns']['controlOwner'] if target == 'owner' else bad[target] if target in ('click', 'close') else bad['motionMedia'][target]
            row['webContentsId'] = True
            with self.subTest(target=target), self.assertRaises(ValueError): G.motion_scope(bad, report)

    def test_normal_motion_precondition_cannot_replace_the_original_moving_frame_gate(self):
        nora, facts = motion_scope_fixture(True)
        for row in nora['trace']['frames']: row.update(progress=1, state='open')
        G.motion_scope(nora, facts)
        with self.assertRaisesRegex(ValueError, 'exceeded150ms'): G.opening(nora, facts)


if __name__ == '__main__': unittest.main()
