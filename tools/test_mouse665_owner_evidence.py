"""Synthetic refusal contracts only: these never produce installed acceptance."""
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


E = load('mouse665-owner-evidence.py')
F = load('mouse665-fullscreen-evidence.py')
P = load('test_mouse665_process_observation.py')


def save(directory, name, value):
    (directory / name).write_text(json.dumps(value), encoding='utf-8')


def png(width, height, color):
    def chunk(kind, raw):
        return struct.pack('>I', len(raw)) + kind + raw + struct.pack('>I', zlib.crc32(kind + raw))
    raw = b''.join(b'\0' + bytes(color) * width for _ in range(height))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')


def process_fixture(directory):
    summary = {'source': {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'}, 'execution': {'sha': 'b' * 40, 'runId': '456', 'attempt': '2'},
               'package': {'name': 'Mouse-Browser-6.0.65-mac-arm64.dmg', 'size': 134000000, 'sha256': 'c' * 64},
               'installed': {'executableSha256': 'd' * 64, 'asarSha256': 'e' * 64, 'nativeAddonSha256': 'f' * 64}, 'processes': {}}
    executable = '/owned/Installed/Mouse Browser.app/Contents/MacOS/Mouse Browser'
    for index, mode in enumerate(('write', 'read', 'guest-read')):
        start = 100000 + index * 10000
        entry = {**{key: summary[key] for key in E.BINDINGS}, 'schema': 1, 'version': '6.0.65', 'mode': mode, 'pid': 100 + index,
                 'platform': 'darwin', 'arch': 'arm64', 'fixtureOnly': True, 'actualInstalled': True, 'physicalUserDeviceVerified': False,
                 'executable': executable, 'executableSha256': 'd' * 64, 'startedAt': start}
        prefix = 'owner-' + mode
        save(directory, prefix + '-entry.json', entry); entry_hash = E.identity(directory, prefix + '-entry.json')['sha256']
        save(directory, prefix + '-observed.json', P.observed_fixture(entry['pid'], executable, entry_hash, start, mode=mode))
        checks = {'account': {}}
        if mode != 'guest-read': checks['passwords'] = {}
        if mode == 'write': checks.update(fullscreen={}, gestures={})
        save(directory, prefix + '.json', {**entry, 'passed': True, 'checks': checks, 'completedAt': start + 8000})
        save(directory, prefix + '-exit.json', {**entry, 'entrySha256': entry_hash, 'completed': True, 'code': 0, 'endedAt': start + 9000})
        if mode != 'guest-read':
            name = prefix + '.log'; (directory / name).write_text('MOUSE_665_OWNER_' + mode.upper() + '_PASS\n')
            phases = ['write'] if mode == 'write' else ['read', 'guest-read']
            summary['processes'][mode] = {'pid': entry['pid'], 'exitCode': 0, 'flag': '--mouse-665-owner-' + mode,
                 'phases': phases, 'observedPids': {phase: 100 + ('write', 'read', 'guest-read').index(phase) for phase in phases},
                 'elapsedMs': 20000, 'log': name, 'logSha256': E.identity(directory, name)['sha256']}
    observed = E.read(directory, 'owner-guest-read-observed.json')
    save(directory, 'owner-guest-read-termination.json', P.termination_fixture(observed,
        E.identity(directory, 'owner-guest-read-observed.json')['sha256'], 129000, mode='guest-read'))
    return summary


def click(selector='#save', pid=12, at=1001):
    return {'source': 'CGEvent', 'action': 'click', 'pid': pid, 'webContentsId': 9, 'posted': True, 'selector': selector,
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


def native_png(directory, filename, pid, account=False):
    raw = png(500, 300, [100, 120, 140, 255]); (directory / filename).write_bytes(raw)
    if not account:
        return {'name': filename, 'size': len(raw), 'sha256': E.sha(raw), 'width': 500, 'height': 300, 'pid': pid,
                'source': 'macOS screencapture of owned NSWindow', 'windowNumber': 9, 'visibleSecrets': False}
    return {'file': filename, 'bytes': len(raw), 'sha256': E.sha(raw), 'width': 500, 'height': 300, 'pid': pid,
            'source': 'globalCapture.acquire(display)', 'backend': 'ScreenCaptureKit', 'secretFree': True, 'shellWebContentsId': 9,
            'contentBounds': {'x': 0, 'y': 0, 'width': 500, 'height': 300}, 'display': {'bounds': {'x': 0, 'y': 0, 'width': 500, 'height': 300}},
            'cropPixels': {'x': 0, 'y': 0, 'width': 500, 'height': 300}, 'mapping': {'scaleX': 1, 'scaleY': 1, 'originX': 0, 'originY': 0}}


def account_fixture(directory, summary, owners):
    bindings = {key: summary[key] for key in E.BINDINGS}; path = '/owned/profile'; account = {'phase': 'authenticated', 'accountId': 100001, 'recoveryPending': False}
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
        row = {'schema': 1, 'version': '6.0.65', 'platform': 'darwin', 'mode': mode, 'pid': owners[mode]['pid'], 'passed': True,
               'fixtureOnly': True, 'actualInstalled': True, 'physicalUserDeviceVerified': False, **bindings, 'accountId': 100001, 'userData': '/owned/profile',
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


class OwnerProcessContracts(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.directory = Path(self.temp.name); self.summary = process_fixture(self.directory)

    def tearDown(self): self.temp.cleanup()

    def test_three_real_processes_require_raw_ps_exact_entry_hash_and_actual_exits(self):
        owners, _entries, _exits = E.verify_processes(self.directory, self.summary)
        self.assertEqual({row['pid'] for row in owners.values()}, {100, 101, 102})
        self.assertNotEqual(self.summary['source'], self.summary['execution'])

    def test_complete_owner_write_above_eight_mib_reaches_unchanged_process_checks(self):
        # A real valid JSON stream crosses the old bound. Write small chunks;
        # no synthetic PASS substitutes for the installed source-run proof.
        def pad(filename):
            file = self.directory / filename
            remaining = 8 * 1024**2 + 1 - file.stat().st_size
            with file.open('ab') as stream:
                while remaining:
                    block = b' ' * min(65536, remaining); stream.write(block); remaining -= len(block)
            return file
        file = pad('owner-write.json')
        with self.assertRaisesRegex(ValueError, 'bounded ordinary owner member missing: owner-write.json'):
            E.read(self.directory, file.name)
        owners, _entries, _exits = E.verify_processes(self.directory, self.summary)
        self.assertEqual(owners['write']['pid'], 100)
        self.assertEqual(E.identity(self.directory, file.name)['size'], 8 * 1024**2 + 1)
        pad('owner-read.json')
        with self.assertRaisesRegex(ValueError, 'bounded ordinary owner member missing: owner-read.json'):
            E.verify_processes(self.directory, self.summary)

    def test_owner_write_upper_bound_and_ordinary_file_guards_remain(self):
        file = self.directory / 'owner-write.json'
        # A sparse over-limit file is rejected before JSON decoding/allocation.
        with file.open('wb') as stream: stream.truncate(32 * 1024**2 + 1)
        with self.assertRaisesRegex(ValueError, 'bounded ordinary owner member missing: owner-write.json'):
            E.verify_processes(self.directory, self.summary)
        with self.assertRaises(ValueError): E.identity(self.directory, file.name)
        file.unlink(); file.symlink_to(self.directory / 'owner-read.json')
        with self.assertRaisesRegex(ValueError, 'bounded ordinary owner member missing: owner-write.json'):
            E.verify_processes(self.directory, self.summary)
        file.unlink(); file.mkdir()
        with self.assertRaisesRegex(ValueError, 'bounded ordinary owner member missing: owner-write.json'):
            E.verify_processes(self.directory, self.summary)

    def test_owner_write_capacity_preserves_strict_json_and_exact_filename_scope(self):
        for raw in (b'{"a":1,"a":2}', b'{"a":NaN}', b'{broken}', b'\xff'):
            (self.directory / 'owner-write.json').write_bytes(raw)
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                E.read(self.directory, 'owner-write.json', maximum=32 * 1024**2)
        for name in ('owner-read.json', 'owner-guest-read.json', '../owner-write.json'):
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, 'only for the complete owner-write report'):
                E.read(self.directory, name, maximum=32 * 1024**2)

    def test_self_reported_pass_cannot_replace_actual_ps_exit_or_logout_child(self):
        mutations = (
            ('owner-write-observed.json', lambda value: value.update(raw='100 88 /other/Mouse Browser\n')),
            ('owner-read-observed.json', lambda value: value.update(entrySha256='0' * 64)),
            ('owner-read-exit.json', lambda value: value.update(code=1)),
            ('owner-guest-read-exit.json', lambda value: value.update(completed=False)),
            ('owner-guest-read-termination.json', lambda value: value.update(absent=False)),
            ('owner-guest-read-termination.json', lambda value: value['observations'][0].update(returncode=0)),
            ('owner-guest-read-termination.json', lambda value: value['observations'][0]['command'].__setitem__(2, '999')),
            ('owner-guest-read-termination.json', lambda value: value.update(birth='Wed Dec 9 14:00:01 2026')),
            ('owner-write.json', lambda value: value['source'].update(sha='0' * 40)),
        )
        for name, mutation in mutations:
            raw = (self.directory / name).read_bytes(); value = json.loads(raw); mutation(value); save(self.directory, name, value)
            with self.subTest(name=name), self.assertRaises(ValueError): E.verify_processes(self.directory, self.summary)
            (self.directory / name).write_bytes(raw)

    def test_wrong_child_popen_returncode_log_or_helper_set_is_rejected(self):
        for change in ({'exitCode': True}, {'exitCode': 1}, {'observedPids': {'read': 101, 'guest-read': 999}}, {'logSha256': '0' * 64}, {'elapsedMs': 250001}):
            summary = copy.deepcopy(self.summary); summary['processes']['read'].update(change)
            with self.subTest(change=change), self.assertRaises(ValueError): E.verify_processes(self.directory, summary)
        value = E.read(self.directory, 'owner-write.json'); del value['checks']['fullscreen']; save(self.directory, 'owner-write.json', value)
        with self.assertRaises(ValueError): E.verify_processes(self.directory, self.summary)

    def test_duplicate_nonfinite_path_escape_and_symlink_members_are_refused(self):
        for raw in ('{"a":1,"a":2}', '{"a":NaN}'):
            (self.directory / 'bad.json').write_text(raw)
            with self.assertRaises(ValueError): E.read(self.directory, 'bad.json')
        (self.directory / 'linked.json').symlink_to(self.directory / 'owner-write.json')
        for name in ('../owner-write.json', 'linked.json', '/owner-write.json'):
            with self.assertRaises(ValueError): E.read(self.directory, name)

    def test_new_guest_keeps_completed_welcome_and_crosses_its_own_native_avatar_prompt(self):
        owners, _entries, _exits = E.verify_processes(self.directory, self.summary)
        for mode, owner in owners.items():
            owner['startup'] = {'welcome': None, 'avatar': None}
            if mode == 'read': continue
            at = owner['startedAt'] - 200
            for kind in ('welcome', 'avatar'):
                if mode == 'guest-read' and kind == 'welcome': continue
                value = {'schema': 1, 'version': '6.0.65', 'pid': owner['pid'], 'packaged': True, 'physicalUserDeviceVerified': False,
                         'selectorBefore': None, 'selectorAfter': None}
                if kind == 'welcome':
                    value.update(completed=True, action='dismiss', nonGateWebContents=0, executableSha256=self.summary['installed']['executableSha256'], platform='darwin', arch='arm64',
                         flag='--mouse-665-owner-' + ('write' if mode == 'write' else 'read'), before={'completed': False}, after={'completed': True, 'languageChosen': True}, completedAt=at + 5,
                         nativeInputs=[click('[data-ob="dismiss"]', owner['pid'], at)])
                else:
                    value.update(fixtureOnly=True, passed=True, before={'avatarChoicePending': True, 'nameSha256': 'a' * 64}, after={'avatarChoicePending': False, 'nameSha256': 'a' * 64},
                         nativeInputs=[click('#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="cancel"]', owner['pid'], at + 10)])
                filename = 'owner-' + mode + '-' + kind + '.json'; save(self.directory, filename, value); owner['startup'][kind] = E.identity(self.directory, filename)
        E.verify_startup(self.directory, self.summary, owners)
        cold = copy.deepcopy(owners); cold['read']['startup'] = copy.deepcopy(cold['write']['startup'])
        with self.assertRaisesRegex(ValueError, 'cold restart'): E.verify_startup(self.directory, self.summary, cold)
        repeated = copy.deepcopy(owners); repeated['guest-read']['startup']['welcome'] = copy.deepcopy(repeated['write']['startup']['welcome'])
        with self.assertRaisesRegex(ValueError, 'onboarding'): E.verify_startup(self.directory, self.summary, repeated)
        name = 'owner-guest-read-avatar.json'; bad = E.read(self.directory, name); bad['nativeInputs'][0]['events'][0]['trusted'] = False; save(self.directory, name, bad)
        owners['guest-read']['startup']['avatar'] = E.identity(self.directory, name)
        with self.assertRaises(ValueError): E.verify_startup(self.directory, self.summary, owners)


class OwnerInputContracts(unittest.TestCase):
    def test_native_click_requires_trusted_event_same_owner_and_screen_mapping(self):
        row = {'pid': 12, 'startedAt': 1000, 'completedAt': 1100, 'nativeInputs': [click()]}
        E.native_clicks(row, ('#save',))
        for change in (lambda item: item.update(pid=13), lambda item: item['point'].update(x=31),
                       lambda item: item['events'][0].update(trusted=False), lambda item: item['events'][0].update(matches=False),
                       lambda item: item.update(posted=False), lambda item: item.update(at=1200)):
            bad = copy.deepcopy(row); change(bad['nativeInputs'][0])
            with self.assertRaises(ValueError): E.native_clicks(bad, ('#save',))

    def test_authentication_retains_every_live_document_and_unsent_draft(self):
        before = {'pid': 12, 'directory': '/owned/profile', 'sessionStoragePath': '/owned/profile/Partitions/mouse',
                  'pages': [{'webContentsId': 15, 'timeOrigin': 100, 'draft': 'unsent', 'url': 'http://127.0.0.1:123/chat'}], 'rooms': {'active': 'main'}, 'cookies': [{'valueHash': 'a' * 64}]}
        E.same_live(before, copy.deepcopy(before))
        for key, value in (('pid', 13), ('directory', '/other'), ('pages', [{'webContentsId': 16, 'timeOrigin': 101, 'draft': ''}]), ('rooms', {}), ('cookies', [])):
            with self.subTest(key=key), self.assertRaises(ValueError): E.same_live(before, {**before, key: value})

    def test_fractional_screen_crop_preserves_exact_pixels_and_phase(self):
        value = {'contentBounds': {'x': 10.25, 'y': 20.5, 'width': 500, 'height': 300},
                 'display': {'bounds': {'x': 0, 'y': 0, 'width': 1000, 'height': 700}},
                 'mapping': {'scaleX': 1.5, 'scaleY': 1.5, 'originX': .375, 'originY': .75},
                 'cropPixels': {'x': 15, 'y': 30, 'width': 751, 'height': 451}, 'width': 751, 'height': 451}
        E.capture_geometry(value)
        for mutation in (lambda row: row.update(width=750), lambda row: row['cropPixels'].update(x=16),
                         lambda row: row['mapping'].update(originY=0), lambda row: row['contentBounds'].update(x=-1)):
            bad = copy.deepcopy(value); mutation(bad)
            with self.assertRaises(ValueError): E.capture_geometry(bad)


class OwnerFeatureContracts(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.directory = Path(self.temp.name); self.summary = process_fixture(self.directory)
        self.owners, self.entries, self.exits = E.verify_processes(self.directory, self.summary)
        self.accounts = account_fixture(self.directory, self.summary, self.owners)
        self.passwords = password_fixture(self.directory, self.summary, self.owners)

    def tearDown(self): self.temp.cleanup()

    def mutate(self, rows, mode, filename, change):
        row = copy.deepcopy(rows[mode]); change(row); save(self.directory, filename, row)
        kind = 'account' if filename.startswith('account') else 'passwords'; self.owners[mode]['checks'][kind] = row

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
        for change in (lambda row: row.update(directory='/owned/profile'), lambda row: row.update(guestCookieCount=1),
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


def fullscreen_capture(directory):
    width, height, color = 500, 300, [38, 78, 126, 255]
    data = png(width, height, color); name = 'mouse665-fullscreen-website.png'; display = name[:-4] + '-display.png'
    (directory / name).write_bytes(data); (directory / display).write_bytes(data)
    positions = ((3, 3), (width / 2, 3), (width - 4, 3), (3, height / 2), (width - 4, height / 2), (3, height - 4), (width / 2, height - 4), (width - 4, height - 4))
    clip = json.loads(Path(__file__).with_name('fixtures').joinpath('mouse665-native-clip-synthetic.json').read_text())['pair']
    bounds = {'x': 0, 'y': 0, 'width': width, 'height': height}
    for key in ('before', 'after'):
        clip[key].update(pid=12, fullscreen=True, cornerRadius=0,
                         layerPosition={'x': width / 2, 'y': height / 2},
                         rootToContent={'origin': {'x': 0, 'y': height}, 'unitX': {'x': 1, 'y': height}, 'unitY': {'x': 0, 'y': height - 1}})
        for field in ('contentBounds', 'displayBounds', 'rootInContent', 'rootBounds', 'rootFrame', 'layerBounds', 'layerFrame'):
            clip[key][field] = dict(bounds)
    return {'filename': name, 'sha256': E.sha(data), 'displayFilename': display, 'displaySha256': E.sha(data), 'pid': 12,
            'source': 'globalCapture.acquire(display)', 'kind': 'screen', 'backend': 'ScreenCaptureKit',
            'pixelSize': {'width': width, 'height': height}, 'screenPixelSize': {'width': width, 'height': height},
            'display': {'id': 1, 'scaleFactor': 1, 'bounds': bounds}, 'contentBounds': bounds,
            'cropPixels': {'x': 0, 'y': 0, 'width': width, 'height': height}, 'mapping': {'scaleX': 1, 'scaleY': 1, 'originX': 0, 'originY': 0},
            'probes': [{'cssPoint': {'x': x, 'y': y}, 'expectedRGB': color[:3], 'tolerance': 3, 'x': int(x), 'y': int(y), 'actualRGBA': color} for x, y in positions],
            'windowClip': clip, 'attempts': [{'sequence': 1, 'elapsedMs': 100, 'accepted': True, 'match': None, 'windowClip': copy.deepcopy(clip)}],
            'parking': {'point': {'x': 125, 'y': 216}, 'actual': {'x': 125, 'y': 216}, 'result': {'postAccess': True, 'warpResult': 0}}}


class FullscreenPixelContracts(unittest.TestCase):
    def setUp(self): self.temp = tempfile.TemporaryDirectory(); self.directory = Path(self.temp.name)
    def tearDown(self): self.temp.cleanup()

    def test_all_native_edges_are_decoded_again_from_both_original_pngs(self):
        row = fullscreen_capture(self.directory)
        F.verify_capture(self.directory, row, 12, 'website', expected=(38, 78, 126))
        for mutation in (lambda value: value['probes'].pop(), lambda value: value['probes'][0].update(tolerance=100),
                         lambda value: value['probes'][0].update(expectedRGB=[0, 0, 0]), lambda value: value['probes'][0].update(actualRGBA=[0, 0, 0, 255]),
                         lambda value: value['mapping'].update(scaleX=2), lambda value: value.update(pid=13)):
            bad = copy.deepcopy(row); mutation(bad)
            with self.assertRaises(ValueError): F.verify_capture(self.directory, bad, 12, 'website', expected=(38, 78, 126))

    def test_a_rehashed_foreign_full_display_cannot_replace_the_captured_native_crop(self):
        row = fullscreen_capture(self.directory)
        foreign = png(500, 300, [1, 2, 3, 255]); (self.directory / row['displayFilename']).write_bytes(foreign)
        row['displaySha256'] = E.sha(foreign)
        with self.assertRaisesRegex(ValueError, 'complete unscaled display crop'): F.verify_capture(self.directory, row, 12, 'website', expected=(38, 78, 126))

    def test_png_crc_is_checked_even_when_the_outer_file_digest_is_updated(self):
        row = fullscreen_capture(self.directory); value = bytearray((self.directory / row['filename']).read_bytes()); value[40] ^= 1
        (self.directory / row['filename']).write_bytes(value); row['sha256'] = E.sha(value)
        with self.assertRaises(ValueError): F.verify_capture(self.directory, row, 12, 'website', expected=(38, 78, 126))

    def test_fullscreen_requires_its_actual_zero_radius_mask_bracket(self):
        row = fullscreen_capture(self.directory); row.pop('windowClip')
        with self.assertRaises(ValueError): F.verify_capture(self.directory, row, 12, 'website', expected=(38, 78, 126))
        row = fullscreen_capture(self.directory)
        for key in ('before', 'after'): row['windowClip'][key].update(fullscreen=False, cornerRadius=12)
        row['attempts'][-1]['windowClip'] = copy.deepcopy(row['windowClip'])
        with self.assertRaisesRegex(ValueError, 'zero-radius'): F.verify_capture(self.directory, row, 12, 'website', expected=(38, 78, 126))


def header_fixture(count):
    def rect(x, y, width, height): return {'x': x, 'y': y, 'width': width, 'height': height, 'right': x + width, 'bottom': y + height}
    width = count * 32 + 29; scroll = max(0, width - 500)
    return {'theme': 'dark', 'single': 'true', 'density': 'icons', 'bounds': rect(0, 0, 500, 40), 'scrollWidth': max(500, width), 'clientWidth': 500, 'scrollLeft': scroll,
            'paint': {'activeBaseRGBA': [40, 50, 60, 255], 'inactiveRGBA': [40, 50, 60, 255], 'activeBackground': 'linear-gradient(rgb(40,50,60) 50%, transparent 100%)'},
            'newTab': {'count': 1, 'action': 'new-tab', 'label': 'New tab', 'bounds': rect(max(0, min(472, 12 * 32 - scroll)), 6, 28, 28), 'gap': 4, 'hit': True,
                       'order': ['tab-' + str(index) for index in range(12)] + ['+'] + ['tab-' + str(index) for index in range(12, count)]},
            'tabs': [{'id': 'tab-' + str(index), 'group': 'placed' if index < 12 else 'outside', 'active': index == count - 1,
                      'bounds': rect(index * 32 + (32 if index >= 12 else 0) - scroll, 0, 28, 40), 'iconDisplay': 'block'} for index in range(count)]}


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


def renderer_drawer_fixture(tree):
    """Synthetic refusal input for the existing three-card appearance scenario."""
    R = load('mouse665-renderer-evidence.py')
    binding = {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'}
    ids = ['fixture-new-1', 'room-a-extra-1', 'room-a-extra-3']
    placed = sorted('room-a-tab-' + str(index) for index in range(1, 13))
    slots = {'p' + str(index): 'room-a-tab-' + str(index) for index in range(1, 13)}
    def branch(panes):
        if len(panes) == 1: return {'id': panes[0]}
        middle = len(panes) // 2
        return {'axis': 'x', 'ratio': .5, 'a': branch(panes[:middle]), 'b': branch(panes[middle:])}
    def state(outside, classic):
        return {'desktopId': 'desk-3', 'epoch': 'synthetic-room-epoch', 'tree': branch(list(slots)), 'slots': slots.copy(),
                'pins': {}, 'active': 'p1', 'classic': classic, 'main': sorted(placed + outside), 'placed': placed,
                'outside': outside, 'ids': sorted(placed + outside + ['room-a-side']), 'count': len(outside)}
    membership = {'source': 'existing RoomHost and production DesktopBank after the ordinary plus',
                  'before': state(ids[1:], ''), 'opened': state(ids, ids[0]), 'afterDismiss': state(ids, ''),
                  'host': {'desktopId': 'desk-3', 'main': sorted(placed + ids), 'slots': slots.copy()}}
    surfaces = []
    for theme, choice in (('light', 'light'), ('light', 'glass'), ('dark', 'dark'), ('dark', 'glass')):
        fixture = drawer_fixture(); fixture['controls']['items'] = fixture['controls']['items'][:12]
        for item in fixture['controls']['items']:
            if item['rowId']: item['rowId'] = ids[int(item['rowId'])]
        surfaces.append({**fixture['surface'], 'open': True, 'theme': theme, 'themeChoice': choice, 'borderRadius': '17px',
                         'ordinaryDialogBackdrop': 'blur(22px) saturate(1.15)', 'ordinaryButtonBackdrop': 'blur(14px) saturate(1.15)',
                         'ordinaryButtonWebkitBackdrop': '', 'rowIds': ids.copy(), 'controls': fixture['controls']})
    names = ('browser.js', 'room-tabs.js', 'room-tabs.css', 'index.html', 'mouse-613-ui.js', 'mouse-613.css',
             'mac-workspace-polish.css', 'browser.css', 'chrome-glass.css', 'layout.js', 'mac-polish.css')
    return {'schema': 1, 'pass': True, 'sandbox': True, 'pageErrors': [], 'source': binding,
            'sourceHashes': {name: R.digest(tree / 'desktop/mouse' / name) for name in names},
            'producerSha256': R.digest(tree / 'tools/mouse-room-tabs-ui-check.cjs'),
            'reports': [{'name': 'ordinary-new-tab-and-outside-dismissal-preserve-table', 'drawerMembership': membership},
                        {'name': 'light-dark-sidebar-screenshots-and-bounded-layout', 'drawerSurfaces': surfaces}]}


class HeaderAndSidebarContracts(unittest.TestCase):
    def test_source15_original_fractional_header_remains_refused(self):
        fixture = json.loads(Path(__file__).with_name('fixtures').joinpath('mouse665-header-source15.json').read_text())
        original = (Path(__file__).resolve().parents[1] / 'docs/desktop/evidence/mouse665-source15-owner-header/mouse665-fullscreen.json').read_bytes()
        self.assertEqual(E.sha(original), fixture['originalReceiptSha256'])
        self.assertEqual(fixture['hundred'], json.loads(original)['tabs']['hundred'])
        self.assertIs(fixture['originalOwnerAccepted'], False)
        with self.assertRaisesRegex(ValueError, 'not automatically exposed'): F.header(fixture['hundred'], 100)

    def test_all_hundred_favicons_with_scroll_and_new_tab_reveal_preserve_group_boundary(self):
        for count in (13, 100, 101): F.header(header_fixture(count), count)
        row = header_fixture(100)
        for change in (lambda value: value['tabs'].pop(), lambda value: value['tabs'][-1]['bounds'].update(x=501, right=529),
                       lambda value: value['tabs'][20].update(iconDisplay='none'), lambda value: value['newTab'].update(hit=False),
                       lambda value: value['newTab']['order'].insert(12, 'separator'), lambda value: value['newTab'].update(count=2), lambda value: value['newTab'].update(count=True),
                       lambda value: value['newTab']['bounds'].update(x=-30, right=-2),
                       lambda value: value['tabs'][0].update(group='outside'), lambda value: value['paint'].update(activeBaseRGBA=[128, 128, 128, 255]),
                       lambda value: value['paint'].update(activeBackground='linear-gradient(gray 10%, transparent)'),
                       lambda value: value['tabs'][30]['bounds'].update(width=20, right=value['tabs'][30]['bounds']['x'] + 20)):
            bad = copy.deepcopy(row); change(bad)
            with self.assertRaises(ValueError): F.header(bad, 100)

    def test_sidebar_close_and_actions_must_fit_each_complete_card(self):
        row = drawer_fixture()
        F.drawer(row)
        for change in (lambda value: value.update(scrollWidth=400), lambda value: value.update(overflowY='hidden'),
                       lambda value: value['rows'][3]['close'].update(x=290, right=322), lambda value: value['rows'][3]['actions'].update(height=90, bottom=380),
                       lambda value: value['rows'][3]['close'].update(width=20, right=286)):
            bad = copy.deepcopy(row); change(bad)
            with self.assertRaises(ValueError): F.drawer(bad)

    def test_sidebar_computed_surface_requires_opaque_paint_and_no_supported_backdrop_filter(self):
        for color in ('rgb(255, 255, 255)', 'rgb(25, 33, 46)', 'rgb(34, 42, 61)'):
            for supported in (False, True):
                row = drawer_fixture()
                row['surface'].update(backgroundColor=color, webkitBackdropFilterSupported=supported,
                                      webkitBackdropFilter='none' if supported else '', opacity='0.25')
                row['controls']['webkitBackdropFilterSupported'] = supported
                for item in row['controls']['items']: item['webkitBackdropFilter'] = 'none' if supported else ''
                F.drawer(row)
        for change in ({'backdropFilter': 'blur(22px) saturate(1.15)'}, {'webkitBackdropFilterSupported': True, 'webkitBackdropFilter': 'blur(22px)'},
                       {'webkitBackdropFilterSupported': False, 'webkitBackdropFilter': 'none'}, {'webkitBackdropFilterSupported': 0},
                       {'webkitBackdropFilterSupported': 1, 'webkitBackdropFilter': 'none'}, {'backgroundColor': 'rgba(25, 33, 46, 0.9)'},
                       {'backgroundColor': 'rgb(256, 33, 46)'}, {'backgroundColor': True}, {'backgroundImage': 'linear-gradient(red, blue)'},
                       {'opacity': 1}, {'opacity': True}, {'opacity': ''}, {'opacity': '1.1'}, {'selector': '#settings-dialog'}):
            with self.subTest(change=change):
                row = drawer_fixture(); row['surface'].update(change)
                with self.assertRaisesRegex(ValueError, 'drawer|backdrop'): F.drawer(row)
        row = drawer_fixture(); row.pop('surface')
        with self.assertRaisesRegex(ValueError, 'computed room drawer'): F.drawer(row)

    def test_sidebar_controls_reject_original_button_blur_missing_foreign_and_boolean_evidence(self):
        row = drawer_fixture()
        self.assertEqual(len(F.drawer_controls(row['controls'], [item['id'] for item in row['rows']])), 39)
        changes = (lambda value: value.pop('controls'), lambda value: value['controls']['items'].pop(),
                   lambda value: value['controls']['items'][3].update(backdropFilter='blur(14px) saturate(1.15)'),
                   lambda value: value['controls']['items'][3].update(webkitBackdropFilter='none'),
                   lambda value: value['controls']['items'][0].update(index=False),
                   lambda value: value['controls']['items'][1].update(index=True),
                   lambda value: value['controls']['items'][3].update(rowId='foreign'),
                   lambda value: value['controls']['items'][3].update(kind='close'),
                   lambda value: value['controls'].update(webkitBackdropFilterSupported=0),
                   lambda value: value['controls'].update(webkitBackdropFilterSupported=1),
                   lambda value: value['controls']['items'][3]['bounds'].update(right=223),
                   lambda value: value['controls']['items'][3]['bounds'].update(x=-10, right=210),
                   lambda value: value['controls']['items'][5]['bounds'].update(y=21, bottom=61))
        for change in changes:
            with self.subTest(change=change):
                bad = copy.deepcopy(row); change(bad)
                with self.assertRaises(ValueError): F.drawer(bad)

    def test_existing_renderer_drawer_surfaces_bind_controls_and_ordinary_material(self):
        R = load('mouse665-renderer-evidence.py')
        tree = Path(__file__).resolve().parents[1]
        raw = renderer_drawer_fixture(tree); binding = raw['source'].copy()
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp)
            save(directory, 'summary.json', raw)
            result = R.verify_room_drawer(directory, tree, binding)
            self.assertEqual(result['controlCounts'], [12] * 4)
            self.assertIs(result['actualNative'], False)
            changes = (lambda value: value.update(schema=True), lambda value: value.update(producerSha256='b' * 64),
                       lambda value: value['source'].update(sha='b' * 40), lambda value: value['sourceHashes'].pop('mac-polish.css'),
                       lambda value: value['reports'].append(copy.deepcopy(value['reports'][0])),
                       lambda value: value['reports'][1]['drawerSurfaces'].pop(),
                       lambda value: value['reports'][1]['drawerSurfaces'][2]['controls']['items'][3].update(backdropFilter='blur(14px) saturate(1.15)'),
                       lambda value: value['reports'][1]['drawerSurfaces'][0].update(ordinaryButtonBackdrop='none'),
                       lambda value: value['reports'][1]['drawerSurfaces'][0].update(ordinaryDialogBackdrop='none'),
                       lambda value: value['reports'][1]['drawerSurfaces'][0].update(webkitBackdropFilterSupported=0))
            for change in changes:
                with self.subTest(change=change):
                    bad = copy.deepcopy(raw); change(bad); save(directory, 'summary.json', bad)
                    with self.assertRaises(ValueError): R.verify_room_drawer(directory, tree, binding)

    def test_renderer_card_omissions_and_foreign_sets_cannot_redefine_expected_membership(self):
        R = load('mouse665-renderer-evidence.py'); tree = Path(__file__).resolve().parents[1]
        raw = renderer_drawer_fixture(tree); binding = raw['source'].copy()
        def retain_cards(value, count):
            for row in value['reports'][1]['drawerSurfaces']:
                row['rowIds'] = row['rowIds'][:count]
                row['controls']['items'] = row['controls']['items'][:3 + 3 * count]
        def replace_card(value):
            for row in value['reports'][1]['drawerSurfaces']:
                row['rowIds'][0] = 'foreign-tab'
                for item in row['controls']['items'][3:6]: item['rowId'] = 'foreign-tab'
        changes = (lambda value: retain_cards(value, 0), lambda value: retain_cards(value, 1), lambda value: retain_cards(value, 2), replace_card,
                   lambda value: value['reports'].pop(0), lambda value: value['reports'].reverse(),
                   lambda value: value['reports'][0]['drawerMembership']['opened'].update(outside=[]),
                   lambda value: value['reports'][0]['drawerMembership']['host']['main'].pop(),
                   lambda value: value['reports'][0]['drawerMembership']['afterDismiss'].update(count=True),
                   lambda value: value['reports'][0]['drawerMembership']['opened'].update(classic='foreign-tab'))
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp)
            for index, change in enumerate(changes):
                with self.subTest(index=index):
                    value = copy.deepcopy(raw); change(value); save(directory, 'summary.json', value)
                    with self.assertRaises(ValueError): R.verify_room_drawer(directory, tree, binding)


if __name__ == '__main__': unittest.main()
