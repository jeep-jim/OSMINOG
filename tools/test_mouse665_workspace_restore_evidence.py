"""Synthetic refusal contracts, never substituted for installed restore proof."""
import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module


E = load('mouse665-workspace-restore-evidence.py')
N = load('mouse665-workspace-restore-native.py')
P = load('test_mouse665_process_observation.py')


def button(title, default=False):
    return {'title': title, 'source': 'Cocoa', 'pid': 42, 'enabled': True, 'windowNumber': 8,
            'defaultButton': default, 'keyEquivalent': 27 if title == 'Отмена' else 0, 'bounds': {'x': 10, 'y': 20, 'width': 100, 'height': 30}}


def dialog(cancel=True):
    buttons = [button('Отмена'), button('Восстановить и перезапустить')]
    return {'source': 'CGEvent', 'pid': 42, 'posted': True, 'at': 1001, 'observedAt': 1010,
            'buttons': buttons, 'chosen': buttons[0 if cancel else 1], 'point': {'x': 60, 'y': 35},
            'events': [{'type': index + 1, 'windowNumber': 8, 'button': 0, 'quartzAvailable': True,
                        'sourcePid': 42, 'targetPid': 42, 'at': 1002 + index, 'screenX': 60, 'screenY': 35} for index in range(2)]}


def dialog_key(key, pid=42, at=1001):
    code = 36 if key == 'ENTER' else 53
    trace = {'source': 'NSEvent local monitor', 'pid': pid, 'windowNumber': 8, 'ownerWindowNumber': 7,
             'keyCode': code, 'dialog': True, 'stopped': True, 'token': 1 if key == 'ENTER' else 2,
             'startedAt': at - 1, 'observedAt': at + 3, 'posts': [], 'events': []}
    for index in range(2):
        on_alert = index == 0 or key == 'ENTER'
        trace['posts'].append({'type': 10 + index, 'keyCode': code, 'token': trace['token'], 'flags': 0, 'at': at + index})
        trace['events'].append({'type': 10 + index, 'quartzType': 10 + index, 'keyCode': code, 'token': trace['token'], 'flags': 0,
                                'at': at + index + 1, 'timestamp': at + index, 'windowNumber': 8 if on_alert else 7,
                                'matchesTargetWindow': on_alert, 'matchesMouseWindow': not on_alert, 'matchesFirstResponder': on_alert,
                                'keyWindow': True, 'appActive': True, 'quartzAvailable': True, 'isRepeat': False})
    return {'source': 'CGEvent', 'pid': pid, 'key': key, 'windowNumber': 8, 'at': at, 'observedAt': at + 4, 'posted': True, 'nativeKey': trace}


def observation(pid=42, at=1000):
    buttons = dialog()['buttons']
    for row in buttons: row['pid'] = pid
    return {'at': at, 'buttons': buttons, 'window': {'pid': pid, 'appActive': True, 'keyWindowNumber': 8, 'attachedSheetWindowNumber': 8, 'mainWindowNumber': 7}}


class NativeRestoreDialog(unittest.TestCase):
    def test_electron44_escape_cancel_and_restore_are_separate_observed_native_clicks(self):
        E.native_dialog(dialog(), 42, True, 1000, 1020); E.native_dialog(dialog(False), 42, False, 1000, 1020)
        # Source37's Return/defaultCell expectation rejects the actual
        # source-derived Electron44.5.0 contract; these are not native receipts.
        cancel = dialog()['buttons'][0]
        self.assertNotEqual(cancel['keyEquivalent'], 13); self.assertFalse(cancel['defaultButton'])
        E.confirmation_observation(observation(), 42, 1000, 1020)

    def test_wrong_default_foreign_window_absent_or_reordered_delivery_refused(self):
        mutations = [lambda v: v['buttons'][0].update(keyEquivalent=13), lambda v: v['buttons'][1].update(defaultButton=True),
                     lambda v: v.update(pid=43), lambda v: v['events'].pop(), lambda v: v['events'].reverse(),
                     lambda v: v['events'][0].update(windowNumber=9), lambda v: v['point'].update(x=100),
                     lambda v: v['buttons'][1].update(enabled=False), lambda v: v['buttons'][1].update(keyEquivalent=13)]
        for mutate in mutations:
            with self.subTest(mutate=mutate):
                value = dialog(); mutate(value)
                with self.assertRaises(ValueError): E.native_dialog(value, 42, True, 1000, 1020)

    def test_return_and_escape_require_actual_original_pair_in_the_owning_alert(self):
        for key in ('ENTER', 'ESC'): E.native_dialog_key(dialog_key(key), 42, key, 1000, 1020)
        mutations = [lambda r: r.update(posted=False), lambda r: r.update(pid=True), lambda r: r['nativeKey'].update(stopped=False),
                     lambda r: r['nativeKey'].update(dialog=False), lambda r: r['nativeKey'].update(windowNumber=9),
                     lambda r: r['nativeKey']['events'].pop(), lambda r: r['nativeKey']['posts'].reverse(),
                     lambda r: r['nativeKey']['events'][0].update(token=99), lambda r: r['nativeKey']['events'][0].update(keyCode=53),
                     lambda r: r['nativeKey']['events'][0].update(windowNumber=7, matchesTargetWindow=False, matchesMouseWindow=True),
                     lambda r: r['nativeKey']['events'][0].update(matchesFirstResponder=False),
                     lambda r: r['nativeKey']['events'][0].update(keyWindow=False), lambda r: r['nativeKey']['events'][1].update(isRepeat=True),
                     lambda r: r['nativeKey']['events'][0].update(quartzType=True), lambda r: r['nativeKey']['posts'][0].update(flags=True),
                     lambda r: r['nativeKey']['events'][1].update(timestamp=0)]
        for mutate in mutations:
            value = dialog_key('ENTER'); mutate(value)
            with self.subTest(mutate=mutate), self.assertRaises(ValueError): E.native_dialog_key(value, 42, 'ENTER', 1000, 1020)

    def test_button_count_alone_or_stale_nonkey_window_does_not_prove_readiness(self):
        for mutate in (lambda r: r['buttons'].pop(0), lambda r: r['window'].update(keyWindowNumber=7),
                       lambda r: r['window'].update(attachedSheetWindowNumber=9), lambda r: r['buttons'][0]['bounds'].update(width=0)):
            value = observation(); mutate(value)
            with self.subTest(mutate=mutate), self.assertRaises(ValueError): E.confirmation_observation(value, 42, 1000, 1020)

    def test_boolean_aliases_cannot_replace_native_event_integers_or_process_ids(self):
        original = dialog(); original['pid'] = 1
        for value in original['buttons']: value.update(pid=1, windowNumber=1)
        for event in original['events']: event.update(windowNumber=1, sourcePid=1, targetPid=1)
        E.native_dialog(original, 1, True, 1000, 1020)
        changes = [lambda v: v.update(pid=True), lambda v: v['buttons'][0].update(pid=True),
                   lambda v: v['buttons'][1].update(pid=True), lambda v: v['buttons'][0].update(windowNumber=True),
                   lambda v: v.update(chosen={**v['chosen'], 'pid': True}),
                   lambda v: v.update(chosen={**v['chosen'], 'windowNumber': True}),
                   lambda v: v['events'][0].update(type=True), lambda v: v['events'][0].update(button=False),
                   lambda v: v['events'][1].update(button=False), lambda v: v['events'][0].update(windowNumber=True),
                   lambda v: v['events'][0].update(sourcePid=True), lambda v: v['events'][0].update(targetPid=True)]
        for change in changes:
            value = copy.deepcopy(original); change(value)
            with self.subTest(change=change), self.assertRaises(ValueError): E.native_dialog(value, 1, True, 1000, 1020)


class ClosedProfileEvidence(unittest.TestCase):
    def test_actual_file_manifest_binds_bytes_inode_mtime_and_all_required_files(self):
        with tempfile.TemporaryDirectory() as value:
            root = Path(value); (root / 'Partitions/mouse').mkdir(parents=True)
            for name in ('workspace.json', 'mouse-credentials.enc', 'Partitions/mouse/Cookies'): (root / name).write_bytes(('owned fixture ' + name).encode())
            files = N.closed_files(root); E.file_manifest(files)
            for change in (lambda rows: rows.pop(), lambda rows: rows[0].update(relative='../outside'),
                           lambda rows: rows[0].update(sha256='bad'), lambda rows: rows[0].update(inode='0')):
                changed = copy.deepcopy(files); change(changed)
                with self.assertRaises(ValueError): E.file_manifest(changed)
            (root / 'alias').symlink_to(root / 'workspace.json')
            with self.assertRaises(ValueError): N.closed_files(root)

    def test_archive_readback_requires_exact_hash_and_each_file_fact(self):
        with tempfile.TemporaryDirectory() as value:
            root = Path(value); profile = root / 'Profile'; (profile / 'Partitions/mouse').mkdir(parents=True)
            for name in ('workspace.json', 'mouse-credentials.enc', 'Partitions/mouse/Cookies'): (profile / name).write_bytes(name.encode())
            files = N.closed_files(profile); name = 'workspace65-b-closed-files.json'; raw = json.dumps({'directory': str(profile), 'files': files}).encode(); (root / name).write_bytes(raw)
            proof = {'manifest': name, 'sha256': hashlib.sha256(raw).hexdigest(), 'files': files}
            E.preserved(root, proof, name, str(profile))
            for key, replacement in (('sha256', 'b' * 64), ('inode', '12345'), ('mtimeNs', '1'), ('size', 1)):
                bad = copy.deepcopy(proof); bad['files'][0][key] = replacement
                with self.assertRaises(ValueError): E.preserved(root, bad, name, str(profile))


class ActualSelectorBinding(unittest.TestCase):
    def test_selector_hash_and_other_owner_bindings_are_required(self):
        value = {'v': 5, 'accountId': 11, 'guestIsolated': True, 'guestGeneration': 'f' * 32,
                 'bindings': [{'accountId': 11, 'storage': 'base'}, {'accountId': 22, 'storage': 'mouse-guests/' + 'f' * 32}], 'selectedStorage': 'base'}
        row = {'value': value, 'sha256': hashlib.sha256(json.dumps(value, separators=(',', ':')).encode()).hexdigest()}
        E.selection(row, 11, 'base', value['bindings'])
        for change in (lambda r: r['value'].update(selectedStorage='mouse-guests/' + 'f' * 32), lambda r: r['value']['bindings'].pop(), lambda r: r.update(sha256='a' * 64)):
            bad = copy.deepcopy(row); change(bad)
            with self.assertRaises(ValueError): E.selection(bad, 11, 'base', value['bindings'])


def process_fixture(directory, pids=(101, 102, 103), owner_pids=(1, 2, 3)):
    """Synthetic records exercise refusal logic only, never installed acceptance."""
    summary = {'source': {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'},
               'execution': {'sha': 'b' * 40, 'runId': '456', 'attempt': '2'},
               'package': {'name': 'Mouse-Browser-6.0.65-mac-arm64.dmg', 'size': 134000000, 'sha256': 'c' * 64},
               'installed': {'executableSha256': 'd' * 64, 'asarSha256': 'e' * 64, 'nativeAddonSha256': 'f' * 64}}
    executable = '/owned/Installed/Mouse Browser.app/Contents/MacOS/Mouse Browser'
    owners = {phase: {'pid': pid, 'executable': executable} for phase, pid in zip(('write', 'read', 'guest-read'), owner_pids)}
    exits = {'guest-read': {'endedAt': 900}}
    for index, phase in enumerate(E.PHASES):
        start = 1000 + index * 1000; pid = pids[index]; prefix = 'workspace65-' + phase
        entry = {**{key: summary[key] for key in N.BINDINGS}, 'schema': 1, 'version': '6.0.65', 'phase': phase,
                 'platform': 'darwin', 'arch': 'arm64', 'pid': pid, 'fixtureOnly': True, 'actualInstalled': True,
                 'physicalUserDeviceVerified': False, 'executable': executable, 'executableSha256': 'd' * 64, 'startedAt': start}
        N.write(directory / (prefix + '-entry.json'), entry); digest = E.E.identity(directory, prefix + '-entry.json')['sha256']
        observed = P.observed_fixture(pid, executable, digest, start, phase=phase)
        N.write(directory / (prefix + '-observed.json'), observed)
        N.write(directory / (prefix + '.json'), {**entry, 'passed': True, 'completedAt': start + 800})
        N.write(directory / (prefix + '-exit.json'), {**entry, 'entrySha256': digest, 'completed': True, 'code': 0, 'endedAt': start + 801})
        N.write(directory / (prefix + '-termination.json'), P.termination_fixture(observed,
            E.E.identity(directory, prefix + '-observed.json')['sha256'], start + 801, phase=phase))
    log = directory / 'workspace65-native.log'
    log.write_text('MOUSE_665_WORKSPACE_B_PASS\n')  # Relaunch children have /dev/null stdout on macOS.
    summary['workspaceRestore'] = {'pid': pids[0], 'exitCode': 0, 'flag': '--mouse-665-owner-read', 'phases': list(E.PHASES),
                                  'observedPids': dict(zip(E.PHASES, pids)), 'elapsedMs': 500,
                                  'log': log.name, 'logSha256': hashlib.sha256(log.read_bytes()).hexdigest()}
    return summary, owners, exits


class ActualProcessBinding(unittest.TestCase):
    def test_three_ordered_source_bound_processes_require_raw_ps_and_real_exit(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name); summary, owners, exits = process_fixture(root)
            proof, entries, endings = E.verify_processes(root, summary, owners, exits)
            self.assertEqual(tuple(proof), E.PHASES); self.assertEqual({row['pid'] for row in entries.values()}, {101, 102, 103})
            self.assertTrue(all(row['completed'] is True and row['code'] == 0 for row in endings.values()))

    def test_false_exit_reused_pid_foreign_package_and_missing_observation_are_refused(self):
        cases = [('b-entry', lambda row: row.update(pid=1)),
                 ('return-a-entry', lambda row: row.update(package={'sha256': '0' * 64})),
                 ('return-a-entry', lambda row: row.update(startedAt=1000)),
                 ('return-a-observed', lambda row: row.update(raw='102 88 /another/app\n')),
                 ('return-a-observed', lambda row: row.update(entrySha256='0' * 64)),
                 ('return-a-observed', lambda row: row.update(ppid=0)),
                 ('restored-a-exit', lambda row: row.update(completed=False)),
                 ('restored-a-exit', lambda row: row.update(code=1)),
                 ('restored-a-termination', lambda row: row.update(absent=False)),
                 ('restored-a-termination', lambda row: row['observations'][0].update(returncode=0)),
                 ('restored-a-termination', lambda row: row['observations'][0]['command'].__setitem__(2, '999')),
                 ('restored-a-termination', lambda row: row.update(birth='Wed Dec 9 14:00:01 2026'))]
        for suffix, mutate in cases:
            with self.subTest(suffix=suffix), tempfile.TemporaryDirectory() as name:
                root = Path(name); summary, owners, exits = process_fixture(root); path = root / ('workspace65-' + suffix + '.json')
                value = json.loads(path.read_text()); mutate(value); path.write_text(json.dumps(value))
                with self.assertRaises(ValueError): E.verify_processes(root, summary, owners, exits)
        with tempfile.TemporaryDirectory() as name:
            root = Path(name); summary, owners, exits = process_fixture(root)
            (root / 'workspace65-return-a-observed.json').unlink()
            with self.assertRaises((ValueError, FileNotFoundError)): E.verify_processes(root, summary, owners, exits)

    def test_boolean_pid_alias_is_refused_in_each_process_receipt_and_driver_mapping(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name); args = process_fixture(root, pids=(1, 102, 103), owner_pids=(201, 202, 203))
            E.verify_processes(root, *args)
            for suffix in ('b-entry', 'b-observed', 'b', 'b-exit', 'b-termination'):
                path = root / ('workspace65-' + suffix + '.json'); raw = path.read_bytes(); row = json.loads(raw); row['pid'] = True; path.write_text(json.dumps(row))
                with self.subTest(suffix=suffix), self.assertRaises(ValueError): E.verify_processes(root, *args)
                path.write_bytes(raw)
            for change in (lambda summary: summary['workspaceRestore'].update(pid=True),
                           lambda summary: summary['workspaceRestore']['observedPids'].update(b=True)):
                summary = copy.deepcopy(args[0]); change(summary)
                with self.assertRaises(ValueError): E.verify_processes(root, summary, *args[1:])


def complete_fixture(root):
    """Compose the full reader contract from plainly synthetic native records."""
    old = load('test_mouse665_owner_evidence.py')
    summary, owners, exits = process_fixture(root); rows = {phase: N.read(root / ('workspace65-' + phase + '.json')) for phase in E.PHASES}
    base = root / 'Profile'; a_id, b_id = 11, 22; b_storage, current_storage = 'mouse-guests/' + 'b' * 32, 'mouse-guests/' + 'c' * 32
    b_path, current_path = str(base / b_storage), str(base / current_storage)
    def snapshot(pid, path, count, cookie, label):
        return {'pid': pid, 'directory': path, 'userData': path, 'sessionData': path, 'sessionStoragePath': path + '/Partitions/mouse',
                'pages': [{'tabId': label + '-' + str(i), 'webContentsId': 20 + i, 'navigationEpoch': 1, 'fixture': True,
                           'url': 'http://127.0.0.1:2345/fixture/chat?i=' + str(i), 'timeOrigin': pid * 10,
                           'draft': label + ' unsent draft ' + str(i), 'local': label + ' local ' + str(i),
                           'input': [{'type': 'input', 'trusted': True}]} for i in range(count)],
                'rooms': {'active': 'main', 'items': [], 'members': {}},
                'cookies': [{'name': cookie, 'valueHash': hashlib.sha256(cookie.encode()).hexdigest(), 'path': '/', 'domain': '127.0.0.1'}]}
    a = {'accountId': a_id, 'directory': str(base), 'sealed': snapshot(1, str(base), 4, 'mouse665_session', 'Old A')}
    N.write(root / 'account665-write.json', a); previous = {'accountId': a_id, 'directory': str(base), 'sessionStoragePath': a['sealed']['sessionStoragePath'],
              'receipt': 'account665-write.json', 'sha256': E.E.identity(root, 'account665-write.json')['sha256']}
    bindings = [{'accountId': a_id, 'storage': 'base'}, {'accountId': b_id, 'storage': b_storage}, {'accountId': a_id, 'storage': current_storage}]
    def selected(storage):
        value = {'v': 5, 'accountId': a_id, 'guestIsolated': True, 'guestGeneration': 'c' * 32, 'bindings': bindings, 'selectedStorage': storage}
        return {'value': value, 'sha256': hashlib.sha256(json.dumps(value, separators=(',', ':')).encode()).hexdigest()}
    before_select, exit_select = selected(current_storage), selected('base')
    for phase, row in rows.items():
        row.update(previousA=copy.deepcopy(previous), account={'phase': 'authenticated', 'accountId': b_id if phase == 'b' else a_id, 'recoveryPending': False, 'busy': False},
                   nativeInputs=[], fieldInputs=[], captures=[])
    b, current, restored = (rows[phase] for phase in E.PHASES)
    b.update(before=snapshot(b['pid'], b_path, 1, 'mouse665_restore_b', 'B'), directory=b_path, sessionStoragePath=b_path + '/Partitions/mouse',
             history={'accountId': b_id, 'choices': []}, afterLogout={'phase': 'guest'}, exitSelector={'value': {'accountId': None}},
             vault={'configured': True, 'accountId': b_id, 'unlocked': False}, registerAt=1069, logoutAt=1500)
    b['afterSignup'] = copy.deepcopy(b['before'])
    b['nativeInputs'] = [old.click(selector, b['pid'], 1010 + index * 15) for index, selector in enumerate(('[data-account-mode="register"]', '#mouse-register-name', '#mouse-register-password', '#mouse-register-confirm', '#mouse-account-register button[type="submit"]', '#mouse-recovery-ack'))]
    old.input_fields(b, ('#mouse-register-name', '#mouse-register-password', '#mouse-register-confirm'))
    before = snapshot(current['pid'], current_path, 2, 'mouse665_restore_current', 'Current A')
    current.update(before=before, selectionBefore=copy.deepcopy(before_select), selectionAfterLater=copy.deepcopy(before_select), selectionAfterCancel=copy.deepcopy(before_select),
                   exitSelector=copy.deepcopy(exit_select), historyRows=[{'accountId': a_id, 'storage': 'base', 'savedAt': 10}],
                   foreignOwner={'rejected': True, 'code': 'ACCOUNT_PROFILE_CHANGED'}, unknownChoice={'rejected': True, 'message': 'Предложение устарело'},
                   staleChoice={'rejected': True, 'message': 'Предложение устарело'}, offlineHistory={'accountId': a_id, 'choices': [{'id': 'a' * 48}]},
                   denial={'deny': True, 'at': 2251}, connectionRestored={'deny': False, 'at': 2271}, explicitAt=2608, loginAt=2054, reauthAt=2200)
    for key in ('afterLogin', 'afterRefusal', 'afterLater', 'afterReturn', 'afterEscape', 'afterCancel', 'beforeExplicit'): current[key] = copy.deepcopy(before)
    for key in ('selectionAfterReturn', 'selectionAfterEscape'): current[key] = copy.deepcopy(before_select)
    current['dialogKeys'] = [dialog_key('ENTER', current['pid'], 2350), dialog_key('ESC', current['pid'], 2360)]
    current['afterReturnDialog'] = observation(current['pid'], 2355); current['escapeDismissedAt'] = 2365
    current['confirmationObservations'] = [{'startedAt': at - 1, 'polls': 1, 'last': observation(current['pid'], at)} for at in (2335, 2405, 2605)]
    selectors = ('[data-account-mode="login"]', '#mouse-login-id', '#mouse-login-password', '#mouse-account-login button[type="submit"]', '#mouse-workspace-later', '#mouse-workspace-choices [data-workspace-choice]', '#mouse-workspace-choices [data-workspace-choice]', '#mouse-workspace-choices [data-workspace-choice]')
    current['nativeInputs'] = [old.click(selector, current['pid'], at) for selector, at in zip(selectors, (2010, 2025, 2040, 2055, 2300, 2330, 2400, 2600))]
    old.input_fields(current, ('#mouse-login-id', '#mouse-login-password'))
    current['dialogs'] = []
    for cancel, at in ((True, 2410), (False, 2610)):
        row = dialog(cancel); row.update(pid=current['pid'], at=at, observedAt=at + 10)
        for value in row['buttons']: value['pid'] = current['pid']
        for index, event in enumerate(row['events']): event.update(at=at + index + 1, sourcePid=current['pid'], targetPid=current['pid'])
        current['dialogs'].append(row)
    facts = {}
    for phase, path, at in (('b', b_path, 1803), ('return-a', current_path, 2803)):
        profile = Path(path); (profile / 'Partitions/mouse').mkdir(parents=True)
        for name in ('workspace.json', 'mouse-credentials.enc', 'Partitions/mouse/Cookies'): (profile / name).write_bytes(name.encode())
        files = N.closed_files(profile); filename = 'workspace65-' + phase + '-closed-files.json'
        N.write(root / filename, {'phase': phase, 'pid': rows[phase]['pid'], 'directory': path, 'observedAt': at, 'files': files})
        facts[phase] = {'manifest': filename, 'sha256': E.E.identity(root, filename)['sha256'], 'files': files}
    current['bPreservedAtStart'] = current['bPreservedBeforeRestore'] = copy.deepcopy(facts['b'])
    restored.update(directory=str(base), selector=copy.deepcopy(exit_select), exitSelector=copy.deepcopy(exit_select),
                    restored=copy.deepcopy(a['sealed']), bPreserved=copy.deepcopy(facts['b']), currentPreserved=copy.deepcopy(facts['return-a']),
                    primaryBeforeReveal={'size': 100, 'sha256': 'e' * 64}, fixtureSessionCleanup={'method': 'POST', 'route': '/logout', 'startedAt': 3400, 'completedAt': 3420},
                    vault={'accountId': a_id, 'entryId': 'fixture-entry', 'origin': 'http://127.0.0.1:3456', 'username': 'mouse65-owned-sign-in',
                           'authorized': True, 'unlockedAfter': False, 'exactOldSecret': True, 'secretLength': len('Owned-website-fixture-65!')})
    restored['restored']['pid'] = restored['pid']
    for page in restored['restored']['pages']: page.update(timeOrigin=2999, draft='', input=[])
    N.write(root / 'workspace65-a-vault-before.json', {'accountId': a_id, 'directory': str(base), **restored['primaryBeforeReveal']})
    for phase, shots in {'b': [('b-before-logout', 1490)], 'return-a': [('a-offer', 2280), ('a-cancel-dialog', 2405), ('a-restore-dialog', 2605)], 'restored-a': [('a-restored', 3300)]}.items():
        row = rows[phase]
        for label, at in shots:
            shot = old.native_png(root, 'workspace65-' + label + '.png', row['pid'], True); shot['capturedAt'] = at; row['captures'].append(shot)
        (root / ('workspace65-' + phase + '.json')).write_text(json.dumps(row))
    fixture = {'completedAt': 4000, 'controls': [{'at': at, 'deny': deny} for at, deny in ((100, True), (200, False), (300, True), (400, False), (2250, True), (2270, False))],
               'requests': [{'method': 'POST', 'pathname': '/v1/accounts/' + route, 'status': 200, 'at': at, 'denied': False}
                            for route, at in (('register', 1071), ('logout', 1510), ('login', 2056), ('login', 2201), ('logout', 3410))]}
    fixture['requests'].append({'method': 'GET', 'pathname': '/v1/accounts/me', 'status': 503, 'at': 2260, 'denied': True})
    return summary, owners, exits, {'write': a}, fixture


class CompleteRestoreReader(unittest.TestCase):
    def test_full_reader_binds_all_profiles_native_confirmation_vault_and_service(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name); args = complete_fixture(root)
            self.assertEqual(E.verify(root, *args), {'processes': 3, 'keptCurrentLogin': True, 'laterAndCancel': True, 'explicitRestore': True, 'oldAVault': True, 'otherProfilesPreserved': True})

    def test_claimed_pass_cannot_replace_live_preservation_actual_owner_grant_or_profile_bytes(self):
        cases = [('return-a', lambda r: r['afterLogin']['pages'][0].update(draft='lost')),
                 ('return-a', lambda r: r['afterReturn']['pages'][0].update(draft='lost')),
                 ('return-a', lambda r: r['afterEscape']['pages'][0].update(webContentsId=999)),
                 ('return-a', lambda r: r['selectionAfterReturn'].update(sha256='0' * 64)),
                 ('return-a', lambda r: r['selectionAfterEscape'].update(sha256='0' * 64)),
                 ('return-a', lambda r: r['dialogKeys'].pop()),
                 ('return-a', lambda r: r['afterReturnDialog']['buttons'][1].update(defaultButton=True)),
                 ('return-a', lambda r: r.update(escapeDismissedAt=2800)),
                 ('return-a', lambda r: r['afterCancel']['pages'][0].update(webContentsId=999)),
                 ('return-a', lambda r: r['selectionAfterLater'].update(sha256='0' * 64)),
                 ('return-a', lambda r: r['bPreservedBeforeRestore']['files'][0].update(mtimeNs='0')),
                 ('restored-a', lambda r: r['account'].update(phase='guest')),
                 ('restored-a', lambda r: r['restored']['cookies'].clear()),
                 ('restored-a', lambda r: r['vault'].update(authorized=False)),
                 ('restored-a', lambda r: r['vault'].update(origin='https://owned65-after-view.example'))]
        with tempfile.TemporaryDirectory() as name:
            root = Path(name); args = complete_fixture(root)
            for phase, mutate in cases:
                path = root / ('workspace65-' + phase + '.json'); raw = path.read_bytes(); row = json.loads(raw); mutate(row); path.write_text(json.dumps(row))
                with self.subTest(phase=phase), self.assertRaises(ValueError): E.verify(root, *args)
                path.write_bytes(raw)
            for change in (lambda fixture: fixture['controls'].pop(), lambda fixture: fixture['requests'].pop()):
                changed = list(args); changed[-1] = copy.deepcopy(args[-1]); change(changed[-1])
                with self.assertRaises(ValueError): E.verify(root, *changed)


if __name__ == '__main__': unittest.main()
