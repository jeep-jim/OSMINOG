"""Independently bind the installed A/B/A restore chain to real owner evidence."""
from __future__ import annotations
import importlib.util
import json
from pathlib import Path, PurePosixPath
import re


def load(name):
    spec = importlib.util.spec_from_file_location('workspace65_' + name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module


E = load('mouse665-owner-evidence.py')
need, read, number = E.need, E.read, E.number
PHASES = ('b', 'return-a', 'restored-a')


def file_manifest(value):
    need(isinstance(value, list) and 3 <= len(value) <= 512, 'bounded closed profile files required')
    need(all(isinstance(row, dict) and isinstance(row.get('relative'), str) for row in value), 'ordinary relative profile filenames required')
    names = [row.get('relative') for row in value]
    need(names == sorted(set(names)) and {'workspace.json', 'mouse-credentials.enc'} <= set(names)
         and any(name.endswith('/Cookies') for name in names), 'closed profile lacks actual workspace, vault or Chromium cookies')
    total = 0
    for row in value:
        name = row['relative']; relative = PurePosixPath(name)
        need(not relative.is_absolute() and name == relative.as_posix() and '..' not in relative.parts
             and set(row) == {'relative', 'size', 'sha256', 'inode', 'mtimeNs'}
             and type(row.get('size')) is int and row['size'] >= 0 and E.hash_value(row.get('sha256'))
             and re.fullmatch(r'[1-9][0-9]*', row.get('inode', ''))
             and re.fullmatch(r'[0-9]+', row.get('mtimeNs', '')), 'invalid independently observed profile file identity')
        total += row['size']
    need(total <= 128 * 1024**2, 'closed profile byte bound exceeded')
    return value


def preserved(directory, proof, manifest_name, path):
    source = read(directory, manifest_name); file_manifest(source.get('files'))
    need(source.get('directory') == path and proof.get('manifest') == manifest_name
         and proof.get('sha256') == E.identity(directory, manifest_name)['sha256']
         and file_manifest(proof.get('files')) == source['files'], 'restoring A changed B/current profile bytes, inodes, timestamps or file set')
    return source


def native_buttons(buttons, pid):
    need(type(pid) is int and pid > 0 and isinstance(buttons, list) and len(buttons) == 2
         and all(isinstance(button, dict) for button in buttons), 'two actual Cocoa confirmation buttons required')
    cancel = next((button for button in buttons if button.get('title') == 'Отмена'), None)
    restore = next((button for button in buttons if button.get('title') == 'Восстановить и перезапустить'), None)
    need(cancel and restore, 'both Cancel and explicit Restore controls required')
    for button in buttons:
        need(button.get('source') == 'Cocoa' and type(button.get('pid')) is int and button['pid'] == pid
             and button.get('enabled') is True and type(button.get('windowNumber')) is int and button['windowNumber'] > 0
             and type(button.get('keyEquivalent')) is int and type(button.get('defaultButton')) is bool
             and E.finite_rectangle(button.get('bounds')), 'native button observation belongs to another window, process or disabled control')
    # Electron44.5.0 applies cancelId's Escape after defaultId's Return when
    # they name the same button. Preserve the raw NSWindow default observation;
    # the actual Return/Escape pair below proves safety instead of inventing it.
    need(cancel['keyEquivalent'] == 27 and restore['keyEquivalent'] == 0 and restore['defaultButton'] is False
         and cancel['windowNumber'] == restore['windowNumber'],
         'Cancel must retain Escape and Restore must not receive an implicit Return action')
    return cancel, restore


def confirmation_observation(value, pid, start, end):
    need(isinstance(value, dict) and number(value.get('at')) and start <= value['at'] <= end,
         'raw native confirmation observation chronology required')
    cancel, restore = native_buttons(value.get('buttons'), pid)
    window = value.get('window', {})
    need(type(window.get('pid')) is int and window['pid'] == pid and window.get('appActive') is True
         and type(window.get('keyWindowNumber')) is int and type(window.get('attachedSheetWindowNumber')) is int
         and window['keyWindowNumber'] == window['attachedSheetWindowNumber'] == cancel['windowNumber'],
         'native confirmation must be the current owning key sheet')
    return cancel, restore


def native_dialog_key(row, pid, key, start, end):
    code = {'ENTER': 36, 'ESC': 53}[key]
    need(isinstance(row, dict) and row.get('source') == 'CGEvent' and type(row.get('pid')) is int and row['pid'] == pid
         and row.get('key') == key and row.get('posted') is True and type(row.get('windowNumber')) is int
         and number(row.get('at')) and number(row.get('observedAt')) and start <= row['at'] <= row['observedAt'] <= end,
         'actual owning restore key input required')
    trace = row.get('nativeKey', {})
    need(trace.get('source') == 'NSEvent local monitor' and type(trace.get('pid')) is int and trace['pid'] == pid
         and trace.get('dialog') is True and trace.get('stopped') is True and type(trace.get('keyCode')) is int and trace['keyCode'] == code
         and type(trace.get('windowNumber')) is int and trace['windowNumber'] == row['windowNumber'] > 0
         and type(trace.get('ownerWindowNumber')) is int and trace['ownerWindowNumber'] > 0 and trace['ownerWindowNumber'] != trace['windowNumber']
         and type(trace.get('token')) is int and trace['token'] > 0
         and number(trace.get('startedAt')) and number(trace.get('observedAt'))
         and start <= trace['startedAt'] <= row['at'] + 1 and row['at'] <= trace['observedAt'] <= row['observedAt'] + 1
         and 0 <= trace['observedAt'] - trace['startedAt'] <= 5000,
         'bounded stopped observation of the exact installed alert key pair required')
    posts, events = trace.get('posts'), trace.get('events')
    need(isinstance(posts, list) and len(posts) == 2 and isinstance(events, list) and len(events) == 2,
         'both original posted and AppKit-delivered restore key events required')
    previous = row['at']; timestamp = 0
    for index, (post, event) in enumerate(zip(posts, events)):
        for item in (post, event):
            need(isinstance(item, dict) and all(type(item.get(field)) is int for field in ('type', 'keyCode', 'token', 'flags'))
                 and item['type'] == 10 + index and item['keyCode'] == code and item['token'] == trace['token'] and item['flags'] == 0,
                 'restore key pair changed key, tag, order or modifiers')
        need(number(post.get('at')) and number(event.get('at')) and previous <= event['at'] <= trace['observedAt']
             and row['at'] <= post['at'] <= event['at'] and number(event.get('timestamp')) and event['timestamp'] >= timestamp
             and type(event.get('quartzType')) is int and event['quartzType'] == 10 + index
             and type(event.get('windowNumber')) is int and event.get('quartzAvailable') is True
             and event.get('isRepeat') is False and event.get('appActive') is True,
             'restore key pair has no original ordered AppKit/Quartz delivery')
        if index == 0 or key == 'ENTER':
            need(event['windowNumber'] == trace['windowNumber'] and event.get('matchesTargetWindow') is True
                 and event.get('matchesMouseWindow') is False and event.get('keyWindow') is True,
                 'restore key did not reach the current owning alert')
        else:
            need(event['windowNumber'] in (trace['windowNumber'], trace['ownerWindowNumber'])
                 and event.get('matchesTargetWindow') is (event['windowNumber'] == trace['windowNumber'])
                 and event.get('matchesMouseWindow') is (event['windowNumber'] == trace['ownerWindowNumber']),
                 'Escape release belongs to another window')
        if index == 0: need(event.get('matchesFirstResponder') is True, 'restore key changed its initial native responder')
        previous, timestamp = event['at'], event['timestamp']


def native_dialog(row, pid, default_cancel, start, end):
    need(type(pid) is int and pid > 0 and row.get('source') == 'CGEvent' and type(row.get('pid')) is int
         and row['pid'] == pid and row.get('posted') is True
         and number(row.get('at')) and number(row.get('observedAt')) and start <= row['at'] <= row['observedAt'] <= end,
         'native restore dialog lacks an observed input in its owning process')
    buttons, chosen = row.get('buttons'), row.get('chosen')
    cancel, restore = native_buttons(buttons, pid)
    need(chosen in buttons and chosen == (cancel if default_cancel else restore) and type(chosen.get('pid')) is int
         and type(chosen.get('windowNumber')) is int and type(chosen.get('keyEquivalent')) is int
         and type(chosen.get('defaultButton')) is bool and chosen.get('enabled') is True and E.finite_rectangle(chosen.get('bounds')),
         'restore must require its separate explicit button; Cancel retains its own native action')
    for button in (cancel, restore):
        need(button.get('source') == 'Cocoa' and type(button.get('pid')) is int and button['pid'] == pid and button.get('enabled') is True
             and type(button.get('windowNumber')) is int and button['windowNumber'] > 0 and E.finite_rectangle(button.get('bounds')),
             'native button observation belongs to another window, process or disabled control')
    need(all(number(row.get('point', {}).get(axis)) and abs(row['point'][axis] - chosen['bounds'][axis] - chosen['bounds'][extent] / 2) < .01
             for axis, extent in (('x', 'width'), ('y', 'height'))), 'posted native point is not the selected button center')
    events = row.get('events')
    need(isinstance(events, list) and len(events) == 2
         and all(isinstance(event, dict) and all(type(event.get(key)) is int for key in ('type', 'button', 'windowNumber', 'sourcePid', 'targetPid')) for event in events)
         and [event['type'] for event in events] == [1, 2], 'original native dialog click down/up integer delivery required')
    previous = row['at']
    for event in events:
        need(event.get('windowNumber') == chosen['windowNumber'] and event.get('button') == 0
             and event.get('quartzAvailable') is True and number(event.get('at'))
             and previous <= event['at'] <= row['observedAt']
             and all(number(event.get('screen' + axis.upper())) and abs(event['screen' + axis.upper()] - row['point'][axis]) <= 1 for axis in ('x', 'y')),
             'posted dialog click did not reach the actual native alert')
        previous = event['at']


def selection(value, account_id, storage, bindings=None):
    need(isinstance(value, dict) and E.hash_value(value.get('sha256')), 'actual selector bytes required')
    row = value.get('value', {})
    need(E.sha(json.dumps(row, ensure_ascii=False, separators=(',', ':')).encode('utf-8')) == value['sha256'],
         'selector readback does not match its actual serialized bytes')
    need(row.get('v') == 5 and row.get('accountId') == account_id and row.get('selectedStorage') == storage
         and isinstance(row.get('bindings'), list) and {'accountId': account_id, 'storage': storage} in row['bindings'],
         'selector did not retain the exact owned workspace')
    if bindings:
        need(all(binding in row['bindings'] for binding in bindings), 'restore discarded an owned profile binding')
    return row


def verify_processes(directory, summary, owners, exits):
    result, entries, endings = {}, {}, {}
    previous = exits['guest-read']['endedAt']; pids = {owner['pid'] for owner in owners.values()}
    for phase in PHASES:
        prefix = 'workspace65-' + phase; entry = read(directory, prefix + '-entry.json'); E.binding(entry, summary)
        need(entry.get('schema') == 1 and entry.get('version') == '6.0.65' and entry.get('phase') == phase
             and entry.get('platform') == 'darwin' and entry.get('arch') == 'arm64' and entry.get('actualInstalled') is True
             and type(entry.get('pid')) is int and entry['pid'] > 0 and entry['pid'] not in pids
             and entry.get('executable') == owners['write']['executable']
             and entry.get('executableSha256') == summary['installed']['executableSha256']
             and number(entry.get('startedAt')) and entry['startedAt'] >= previous, 'three ordered distinct actual restore launches required')
        pids.add(entry['pid']); observed = read(directory, prefix + '-observed.json'); digest = E.identity(directory, prefix + '-entry.json')['sha256']
        need(observed.get('source') == 'ps' and observed.get('phase') == phase and type(observed.get('pid')) is int and observed['pid'] == entry['pid']
             and observed.get('entrySha256') == digest and observed.get('executable') == entry['executable']
             and type(observed.get('ppid')) is int and observed['ppid'] > 0,
             'restore process lacks independent raw ps and exact entry binding')
        E.process_observation.verify_observed(observed, entry['pid'], entry['executable'])
        proof = read(directory, prefix + '.json'); E.binding(proof, summary)
        need(type(proof.get('pid')) is int and all(proof.get(key) == value for key, value in entry.items()) and proof.get('passed') is True and 'failure' not in proof,
             'restore helper failed or belongs to another launch')
        ended = read(directory, prefix + '-exit.json'); E.binding(ended, summary)
        gone = read(directory, prefix + '-termination.json')
        E.process_observation.verify_termination(gone, observed,
            E.identity(directory, prefix + '-observed.json')['sha256'], ended.get('endedAt'))
        need(type(ended.get('pid')) is int and all(ended.get(key) == value for key, value in entry.items()) and ended.get('entrySha256') == digest
             and ended.get('completed') is True and type(ended.get('code')) is int and ended['code'] == 0
             and gone.get('source') == 'ps' and gone.get('phase') == phase and type(gone.get('pid')) is int and gone['pid'] == entry['pid']
             and gone.get('executable') == entry['executable'] and gone.get('absent') is True,
             'restore native exit or independent process disappearance missing')
        times = [entry['startedAt'], observed.get('observedAt'), proof.get('completedAt'), ended.get('endedAt'), gone.get('observedAt')]
        need(all(number(value) for value in times) and times == sorted(times) and times[-1] <= times[-2] + 10000
             and not (Path(directory) / (prefix + '-failure.json')).exists(), 'restore process chronology or failure status differs')
        previous = times[-2]; result[phase] = proof; entries[phase] = entry; endings[phase] = ended
    chain = summary.get('workspaceRestore', {})
    need(chain.get('phases') == list(PHASES) and isinstance(chain.get('observedPids'), dict)
         and all(type(value) is int for value in chain['observedPids'].values())
         and chain['observedPids'] == {phase: entries[phase]['pid'] for phase in PHASES}
         and type(chain.get('pid')) is int and chain['pid'] == entries['b']['pid'] and type(chain.get('exitCode')) is int and chain['exitCode'] == 0
         and chain.get('flag') == '--mouse-665-owner-read' and type(chain.get('elapsedMs')) is int and 0 < chain['elapsedMs'] <= 370000
         and chain.get('log') == 'workspace65-native.log' and chain.get('logSha256') == E.identity(directory, 'workspace65-native.log')['sha256'],
         'the external restore driver did not observe the complete native chain')
    log = E.regular(directory, 'workspace65-native.log').read_text(encoding='utf-8')
    # Electron44's macOS relauncher redirects both child output streams to
    # /dev/null. Only B is Popen's direct child. All three phases independently
    # require their exact file receipts, native exit and external ps above.
    need('MOUSE_665_WORKSPACE_B_PASS' in log, 'direct restore launch completion marker missing')
    return result, entries, endings


def verify(directory, summary, owners, exits, accounts, fixture):
    rows, entries, endings = verify_processes(directory, summary, owners, exits)
    b, current, restored = (rows[phase] for phase in PHASES); a = accounts['write']; aid = a['accountId']; bid = b.get('account', {}).get('accountId')
    need(type(bid) is int and bid > 0 and bid != aid and current.get('account', {}).get('accountId') == restored.get('account', {}).get('accountId') == aid,
         'the three restore phases do not belong to distinct B and the original A')
    for row in rows.values():
        need(isinstance(row.get('nativeInputs'), list) and all(type(item.get('pid')) is int and item['pid'] == row['pid'] for item in row['nativeInputs']),
             'native input process IDs must be exact integers from the owning launch')
        need(row.get('account') == {'phase': 'authenticated', 'accountId': bid if row is b else aid, 'recoveryPending': False, 'busy': False},
             'the restored workspace belongs to an unsettled or unauthenticated owner')
        expected = {'accountId': aid, 'directory': a['directory'], 'sessionStoragePath': a['sealed']['sessionStoragePath'],
                    'receipt': 'account665-write.json', 'sha256': E.identity(directory, 'account665-write.json')['sha256']}
        need(row.get('previousA') == expected, 'restore was seeded from a foreign A owner receipt')
    E.native_clicks(b, ('[data-account-mode="register"]', '#mouse-register-name', '#mouse-register-password', '#mouse-register-confirm', '#mouse-account-register button[type="submit"]', '#mouse-recovery-ack'))
    E.field_inputs(b, ('#mouse-register-name', '#mouse-register-password', '#mouse-register-confirm'))
    need(b.get('afterSignup') == b.get('before') and type(b['afterSignup'].get('pid')) is int
         and type(b['before'].get('pid')) is int and b['before']['pid'] == b['pid'] and len(b['before'].get('pages', [])) == 1
         and b['directory'] == b['before'].get('directory') == b['before'].get('userData') == b['before'].get('sessionData')
         and b['directory'] != a['directory'] and b['sessionStoragePath'] == b['before'].get('sessionStoragePath')
         and b['sessionStoragePath'].startswith(b['directory'] + '/')
         and b.get('history') == {'accountId': bid, 'choices': []} and b.get('afterLogout', {}).get('phase') == 'guest'
         and b.get('exitSelector', {}).get('value', {}).get('accountId') is None
         and b.get('vault', {}).get('configured') is True and b['vault'].get('accountId') == bid and b['vault'].get('unlocked') is False,
         'B registration/logout or its real independent vault did not preserve its current profile')
    need(len(b['before'].get('cookies', [])) == 1 and b['before']['cookies'][0].get('name') == 'mouse665_restore_b'
         and E.hash_value(b['before']['cookies'][0].get('valueHash')), 'B has no actual distinct Chromium fixture cookie')
    E.native_clicks(current, ('[data-account-mode="login"]', '#mouse-login-id', '#mouse-login-password', '#mouse-account-login button[type="submit"]', '#mouse-workspace-later', '#mouse-workspace-choices [data-workspace-choice]', '#mouse-workspace-choices [data-workspace-choice]', '#mouse-workspace-choices [data-workspace-choice]'))
    E.field_inputs(current, ('#mouse-login-id', '#mouse-login-password'))
    before = current.get('before', {}); path = before.get('directory')
    need(type(before.get('pid')) is int and before['pid'] == current['pid'] and len(before.get('pages', [])) == 2
         and path not in (a['directory'], b['directory']) and before.get('userData') == before.get('sessionData') == path
         and isinstance(before.get('sessionStoragePath'), str) and before['sessionStoragePath'].startswith(path + '/')
         and all(page.get('fixture') is True and page.get('draft', '').startswith('Current A unsent draft ')
                 and any(event.get('trusted') is True and event.get('type') == 'input' for event in page.get('input', [])) for page in before['pages']),
         'the current guest has no distinct real documents and unsent drafts')
    need(len(before.get('cookies', [])) == 1 and before['cookies'][0].get('name') == 'mouse665_restore_current'
         and E.hash_value(before['cookies'][0].get('valueHash')) and before['cookies'][0]['valueHash'] != b['before']['cookies'][0]['valueHash'],
         'current guest inherited B cookie contents')
    for name in ('afterLogin', 'afterRefusal', 'afterLater', 'afterReturn', 'afterEscape', 'afterCancel', 'beforeExplicit'):
        need(type(current.get(name, {}).get('pid')) is int and current[name] == before, name + ' changed current PID, paths, WebContents, drafts, cookies or rooms')
    base = Path(a['directory']); current_storage = Path(path).relative_to(base).as_posix(); b_storage = Path(b['directory']).relative_to(base).as_posix()
    required = [{'accountId': aid, 'storage': 'base'}, {'accountId': aid, 'storage': current_storage}, {'accountId': bid, 'storage': b_storage}]
    selection(current.get('selectionBefore'), aid, current_storage, required)
    need(all(current.get(name) == current['selectionBefore'] for name in ('selectionAfterLater', 'selectionAfterReturn', 'selectionAfterEscape', 'selectionAfterCancel')),
         'Later, native Return, Escape or Cancel changed actual profile selector bytes')
    selected = selection(current.get('exitSelector'), aid, 'base', required)
    need(restored.get('selector') == current['exitSelector'] and restored.get('exitSelector') == current['exitSelector'], 'actual restart did not open the exact selected old A directory')
    history = current.get('historyRows')
    need(isinstance(history, list) and len(history) == 1 and history[0].get('accountId') == aid and history[0].get('storage') == 'base'
         and current.get('foreignOwner') == {'rejected': True, 'code': 'ACCOUNT_PROFILE_CHANGED'}
         and all(current.get(name, {}).get('rejected') is True and 'устарело' in current[name].get('message', '') for name in ('unknownChoice', 'staleChoice')),
         'the previous-workspace offer did not exclude B, unknown or stale ownership')
    offline = current.get('offlineHistory', {})
    need(offline.get('accountId') == aid and isinstance(offline.get('choices'), list) and len(offline['choices']) == 1
         and re.fullmatch(r'[a-f0-9]{48}', offline['choices'][0].get('id', '')), 'offline previous A offer missing')
    dialogs = current.get('dialogs'); need(isinstance(dialogs, list) and len(dialogs) == 2, 'both Cancel and explicit Restore confirmations required')
    for index, dialog in enumerate(dialogs): native_dialog(dialog, current['pid'], index == 0, current['startedAt'], current['completedAt'])
    need(dialogs[0]['observedAt'] < current.get('explicitAt', 0) <= dialogs[1]['at'], 'explicit restore preceded Cancel/live preservation')
    keys = current.get('dialogKeys'); need(isinstance(keys, list) and len(keys) == 2, 'actual native Return and Escape safety proof required')
    for key, expected in zip(keys, ('ENTER', 'ESC')): native_dialog_key(key, current['pid'], expected, current['startedAt'], current['completedAt'])
    observations = current.get('confirmationObservations')
    need(isinstance(observations, list) and len(observations) == 3, 'raw keyboard/Cancel/Restore button observations required')
    for observation in observations:
        need(isinstance(observation, dict) and number(observation.get('startedAt'))
             and type(observation.get('polls')) is int and observation['polls'] > 0,
             'native confirmation readiness observation missing')
        confirmation_observation(observation.get('last'), current['pid'], observation['startedAt'], current['completedAt'])
    first_cancel, _ = native_buttons(observations[0]['last']['buttons'], current['pid'])
    after_return, _ = confirmation_observation(current.get('afterReturnDialog'), current['pid'], keys[0]['observedAt'], keys[1]['at'])
    need(keys[0]['windowNumber'] == keys[1]['windowNumber'] == first_cancel['windowNumber'] == after_return['windowNumber']
         and observations[0]['last']['at'] <= keys[0]['at']
         and number(current.get('escapeDismissedAt')) and keys[1]['observedAt'] <= current['escapeDismissedAt'] <= observations[1]['startedAt']
         and observations[1]['last']['at'] <= dialogs[0]['at'] < observations[2]['startedAt']
         and observations[2]['last']['at'] <= current['explicitAt'] <= dialogs[1]['at'],
         'Return must preserve its actual dialog, then Escape and Cancel must precede explicit Restore')
    for observation, dialog in zip(observations[1:], dialogs):
        need(observation['last']['buttons'] == dialog['buttons'], 'native click did not use the observed real confirmation controls')
    for proof in (current.get('bPreservedAtStart', {}), current.get('bPreservedBeforeRestore', {}), restored.get('bPreserved', {})):
        preserved(directory, proof, 'workspace65-b-closed-files.json', b['directory'])
    preserved(directory, restored.get('currentPreserved', {}), 'workspace65-return-a-closed-files.json', path)
    for closed, following in (('b', 'return-a'), ('return-a', 'restored-a')):
        manifest = read(directory, 'workspace65-' + closed + '-closed-files.json')
        gone = read(directory, 'workspace65-' + closed + '-termination.json')
        released = read(directory, 'workspace65-' + following + '-observed.json')
        need(manifest.get('phase') == closed and type(manifest.get('pid')) is int and manifest['pid'] == rows[closed]['pid']
             and number(manifest.get('observedAt')) and gone['observedAt'] <= manifest['observedAt'] <= released['observedAt'],
             'closed profile files were not measured after actual exit and before the next process acknowledgement')
    native = restored.get('restored', {})
    need(restored.get('directory') == native.get('directory') == native.get('userData') == native.get('sessionData') == a['directory']
         and native.get('sessionStoragePath') == a['sealed']['sessionStoragePath'] and native.get('rooms') == a['sealed']['rooms']
         and native.get('cookies') == a['sealed']['cookies'] and type(native.get('pid')) is int and native['pid'] == restored['pid'], 'old A room/cookie/partition was not actually restored')
    need(isinstance(native.get('pages'), list) and len(native['pages']) == 4, 'all original A pages must reopen')
    for original, page in zip(a['sealed']['pages'], native['pages']):
        need(all(page.get(key) == original[key] for key in ('tabId', 'url', 'local')) and page.get('fixture') is True
             and number(page.get('timeOrigin')) and page['timeOrigin'] >= restored['startedAt'] - 20000, 'restored A page is foreign or a copied stale renderer receipt')
    vault = read(directory, 'workspace65-a-vault-before.json')
    need(vault.get('accountId') == aid and vault.get('directory') == a['directory']
         and restored.get('primaryBeforeReveal') == {key: vault[key] for key in ('size', 'sha256')}
         and restored.get('vault', {}).get('accountId') == aid and restored['vault'].get('exactOldSecret') is True
         and restored['vault'].get('authorized') is True and restored['vault'].get('unlockedAfter') is False
         and restored['vault'].get('username') == 'mouse65-owned-sign-in'
         and re.fullmatch(r'http://127\.0\.0\.1:[1-9][0-9]{0,4}', restored['vault'].get('origin', ''))
         and isinstance(restored['vault'].get('entryId'), str) and restored['vault'].get('secretLength') == len('Owned-website-fixture-65!'),
         'old A encrypted vault bytes and authorized original-secret reveal differ')
    expected_shots = {'b': ['b-before-logout'], 'return-a': ['a-offer', 'a-cancel-dialog', 'a-restore-dialog'], 'restored-a': ['a-restored']}
    for phase, row in rows.items():
        shots = row.get('captures'); need(isinstance(shots, list) and [shot.get('file') for shot in shots] == ['workspace65-' + label + '.png' for label in expected_shots[phase]], 'required secret-free actual OS frames missing')
        for shot in shots:
            need(type(shot.get('pid')) is int, 'native screenshot process ID must be an exact integer')
            E.png(directory, shot, row['pid'], account=True)
            need(row['startedAt'] <= shot.get('capturedAt', 0) <= row['completedAt'], 'restore OS frame belongs to another phase')
    controls = fixture['controls']; need([row['deny'] for row in controls] == [True, False, True, False, True, False], 'exact original and restore offline-control sequence required')
    need(current['startedAt'] <= controls[4]['at'] <= current.get('denial', {}).get('at', 0)
         <= controls[5]['at'] <= current.get('connectionRestored', {}).get('at', 0) <= current['completedAt'], 'offline restore history lacks actual service denial boundary')
    need(any(item['method'] == 'GET' and item['pathname'] == '/v1/accounts/me' and item['denied'] is True
             and controls[4]['at'] <= item['at'] <= controls[5]['at'] for item in fixture['requests']),
         'offline history lacks an actual failed authenticated service request')
    def accepted(route, start, end):
        return any(item['method'] == 'POST' and item['pathname'] == '/v1/accounts' + route and item['status'] == 200
                   and item['denied'] is False and start <= item['at'] <= end for item in fixture['requests'])
    need(accepted('/register', b['registerAt'], b['completedAt']) and accepted('/logout', b['logoutAt'], endings['b']['endedAt'])
         and accepted('/login', current['loginAt'], current['completedAt']) and accepted('/login', current['reauthAt'], current['completedAt']),
         'real HTTP/SQLite B registration/logout and both A logins missing')
    cleanup = restored.get('fixtureSessionCleanup', {})
    need(cleanup.get('method') == 'POST' and cleanup.get('route') == '/logout'
         and accepted('/logout', cleanup.get('startedAt', 0), cleanup.get('completedAt', 0))
         and endings['restored-a']['endedAt'] <= fixture['completedAt'], 'fixture service did not cover and clean up the full native continuation')
    return {'processes': 3, 'keptCurrentLogin': True, 'laterAndCancel': True, 'explicitRestore': True, 'oldAVault': True, 'otherProfilesPreserved': True}
