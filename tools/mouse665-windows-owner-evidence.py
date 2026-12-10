#!/usr/bin/env python3
"""Independent raw reader for installed65 owner, vault and fullscreen evidence.

A PASS Boolean is never sufficient. This reader binds process observations,
actual native input ledgers, persistent ciphertext, every raw PNG and retained
live-page snapshots to one exact installed package/source/execution tuple.
"""
from __future__ import annotations
import hashlib
import importlib.util
import json
import math
from pathlib import Path, PureWindowsPath
import re
from urllib.parse import urlsplit, parse_qs


def load(filename):
    spec = importlib.util.spec_from_file_location('mouse665_owner_evidence_' + filename.replace('-', '_').replace('.', '_'), Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

pixels = load('mouse660-avatar-pixels.py')
W = load('mouse665-windows-owner-pixels.py')
VERSION = '6.0.65'
BINDINGS = ('source', 'execution', 'package', 'installed')


def need(condition, message):
    if not condition:
        raise ValueError(message)


def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def sha(value):
    return hashlib.sha256(value).hexdigest()


def hash_value(value):
    return isinstance(value, str) and re.fullmatch(r'[a-f0-9]{64}', value) is not None


def regular(directory, name, maximum=8 * 1024**2):
    need(isinstance(name, str) and re.fullmatch(r'[a-zA-Z0-9_.-]+', name) and name not in ('.', '..'), 'ordinary same-directory owner member required')
    file = Path(directory) / name
    need(file.is_file() and not file.is_symlink() and 0 < file.stat().st_size <= maximum, 'bounded ordinary owner member missing: ' + name)
    return file


def object_pairs(pairs):
    result = {}
    for key, value in pairs:
        need(key not in result, 'duplicate owner JSON key')
        result[key] = value
    return result


def read(directory, name):
    return json.loads(regular(directory, name).read_text(encoding='utf-8'), object_pairs_hook=object_pairs,
                      parse_constant=lambda value: (_ for _ in ()).throw(ValueError('nonfinite owner JSON')))


def identity(directory, name):
    file = regular(directory, name, 32 * 1024**2)
    return {'name': name, 'size': file.stat().st_size, 'sha256': sha(file.read_bytes())}


def binding(row, summary):
    need(isinstance(row, dict) and all(row.get(key) == summary[key] for key in BINDINGS), 'owner helper belongs to another source/execution/package/installed runtime')
    need(row.get('fixtureOnly') is True and row.get('physicalUserDeviceVerified') is False, 'owned fixture boundary must remain explicit')


def finite_rectangle(rect):
    return isinstance(rect, dict) and all(number(rect.get(key)) for key in ('x', 'y', 'width', 'height')) and rect['width'] > 0 and rect['height'] > 0


def native_clicks(row, selectors=()):
    inputs = row.get('nativeInputs')
    pid = row.get('pid', row.get('process', {}).get('pid'))
    need(isinstance(inputs, list) and len(selectors) <= len(inputs) <= 120, 'bounded actual native click ledger required')
    cursor = 0
    for selector in selectors:
        found = next((index for index in range(cursor, len(inputs)) if inputs[index].get('selector') == selector), None)
        need(found is not None, 'required native control action missing or reordered: ' + selector)
        cursor = found + 1
    previous = row['startedAt']
    for item in inputs:
        need(item.get('source') == 'User32' and item.get('action') == 'click' and item.get('pid') == pid
             and item.get('posted') is True and type(item.get('webContentsId')) is int and item['webContentsId'] > 0
             and number(item.get('at')) and number(item.get('observedAt'))
             and previous <= item['at'] <= item['observedAt'] <= row['completedAt']
             and number(item.get('zoom')) and 0 < item['zoom'] <= 5 and finite_rectangle(item.get('contentBounds')),
             'native click does not belong to the actual installed process or time interval')
        for axis, extent in (('x', 'width'), ('y', 'height')):
            client, point, bounds = item.get('clientPoint', {}).get(axis), item.get('point', {}).get(axis), item['contentBounds']
            need(number(client) and type(point) is int and 0 <= client * item['zoom'] < bounds[extent]
                 and point == math.floor(bounds[axis] + client * item['zoom'] + .5), 'native point is not mapped from the owned WebContents')
        clicks = [event for event in item.get('events', []) if event.get('type') == 'click']
        need(len(clicks) == 1, 'each posted native action requires exactly one observed click')
        event = clicks[0]
        need(event.get('trusted') is True and event.get('matches') is True and event.get('selector') == item.get('selector')
             and number(event.get('at')) and item['at'] <= event['at'] <= item['observedAt']
             and all(number(event.get(axis)) and abs(event[axis] - item['clientPoint'][axis]) <= 2 for axis in ('x', 'y')),
             'trusted DOM click did not reach its exact actual native target')
        previous = item['observedAt']
    return inputs


def field_inputs(row, selectors):
    fields = row.get('fieldInputs')
    need(isinstance(fields, list) and [field.get('selector') for field in fields] == list(selectors), 'exact owned native field sequence required')
    for field in fields:
        need(field.get('method') == 'native click, Electron key pairs and insertText' and field.get('completed') is True
             and field.get('phase') == 'verified' and field.get('budgetMs') == 12000 and number(field.get('elapsedMs'))
             and 0 <= field['elapsedMs'] < 12000 and field.get('cleanupAttempted') is True and field.get('cleanupAcknowledged') is True,
             'field input was not observed and disposed within its original budget')
        observed = field.get('observed', {})
        need(observed.get('present') is True and observed.get('focused') is True and observed.get('documentFocused') is True
             and observed.get('disabled') is False and observed.get('readOnly') is False and observed.get('matchesExpected') is True
             and type(observed.get('valueLength')) is int and observed['valueLength'] > 0,
             'actual focused field did not contain its expected owned value')
        need(any(event.get('type') == 'input' and event.get('trusted') is True and event.get('matchesExpected') is True
                 and event.get('focused') is True for event in field.get('events', [])), 'field has no observed trusted text insertion')
        need(any(item.get('selector') == field['selector'] and field['startedAt'] <= item['at'] <= field['startedAt'] + field['elapsedMs'] for item in row['nativeInputs']),
             'field input lacks its real native focus click')


def png(directory, value, pid, account=False):
    name = value.get('file') if account else value.get('name')
    expected = {'name': name, 'size': value.get('bytes') if account else value.get('size'), 'sha256': value.get('sha256')}
    need(identity(directory, name) == expected and value.get('pid') == pid, 'native screenshot exact bytes or process differ')
    decoded = pixels.decode_png(regular(directory, name, 32 * 1024**2).read_bytes())
    need((decoded['width'], decoded['height']) == (value.get('width'), value.get('height'))
         and decoded['width'] >= 400 and decoded['height'] >= 300, 'complete native screenshot dimensions differ')
    need(value.get('source') == 'Windows desktopCapturer screen crop' and value.get('backend') == 'desktopCapturer',
         'actual Windows screen-crop provenance required')
    W.native_capture(value, pid)
    if account:
        need(value.get('secretFree') is True and type(value.get('shellWebContentsId')) is int and value['shellWebContentsId'] > 0
             and finite_rectangle(value.get('contentBounds')), 'secret-free actual shell/profile capture required')
    else:
        need(value.get('visibleSecrets') is False, 'password capture exposed a visible secret')
    return expected


def capture_geometry(value):
    """Recompute an unscaled display crop, including fractional display origins."""
    content, display, mapping = value['contentBounds'], value['display']['bounds'], value.get('mapping', {})
    need(finite_rectangle(content) and finite_rectangle(display)
         and all(number(mapping.get(key)) for key in ('scaleX', 'scaleY', 'originX', 'originY'))
         and 0 < mapping['scaleX'] <= 4 and 0 < mapping['scaleY'] <= 4, 'real screen-to-content mapping required')
    left = (content['x'] - display['x']) * mapping['scaleX']
    top = (content['y'] - display['y']) * mapping['scaleY']
    expected = {'x': math.floor(left), 'y': math.floor(top),
                'width': math.ceil(left + content['width'] * mapping['scaleX']) - math.floor(left),
                'height': math.ceil(top + content['height'] * mapping['scaleY']) - math.floor(top)}
    need(value.get('cropPixels') == expected and mapping['originX'] == left - expected['x']
         and mapping['originY'] == top - expected['y'] and value.get('width') == expected['width']
         and value.get('height') == expected['height'], 'archived PNG was resized, cropped or mapped from another native content plane')
    for axis, extent, scale in (('x', 'width', 'scaleX'), ('y', 'height', 'scaleY')):
        full = display[extent] * mapping[scale]
        need(number(full) and abs(full - round(full)) < 1e-7 and expected[axis] >= 0
             and expected[axis] + expected[extent] <= round(full), 'native crop is outside the actual display')
    return expected


def verify_passwords(directory, summary, owners):
    required = {
        'write': {'actualWebsiteSubmit', 'offeredWithoutKeyField', 'explicitYes', 'managerStayedClosed', 'savedWhileLocked', 'primaryVaultPreserved', 'pendingEncryptedAtRest', 'accountKeyNotStored', 'sameProcess'},
        'read': {'restartKeptEncryptedSave', 'primaryVaultPreservedUntilKey', 'viewRequiredKey', 'correctKeyOpenedSavedEntry', 'exactSecretAfterRestart', 'noRepeatedKeyForRow', 'closeHidSecrets', 'closeLockedViewing', 'saveStillAvailableAfterClose'},
    }
    rows = {}
    for mode in ('write', 'read'):
        row = read(directory, 'password65-' + mode + '.json'); rows[mode] = row
        binding(row, summary)
        need(row.get('schema') == 1 and row.get('version') == VERSION and row.get('platform') == 'win32'
             and row.get('mode') == mode and row.get('pid') == owners[mode]['pid'] and row.get('passed') is True
             and row.get('actualInstalled') is True and type(row.get('accountId')) is int and row['accountId'] > 0
             and owners[mode].get('checks', {}).get('passwords') == row, 'raw password helper and owner integration differ')
        need(required[mode] <= set(row.get('checks', {})) and all(row['checks'][key] is True for key in required[mode]), 'password behavior evidence is incomplete')
        for field in ('stateBefore', 'stateAfter'):
            need(row.get(field) == {'unlocked': False, 'saveWithoutUnlock': True, 'accountId': row['accountId']}, 'saving and viewing must have independent locked state')
        need(number(row.get('startedAt')) and number(row.get('completedAt')) and owners[mode]['startedAt'] <= row['startedAt'] <= row['completedAt'] <= owners[mode]['completedAt'], 'password helper chronology differs')
        if mode == 'write':
            native_clicks(row, ('#owned65-user', '#owned65-password', '#owned65-submit', '#password-save-now'))
            field_inputs(row, ('#owned65-user', '#owned65-password'))
            need(row.get('offer', {}).get('inputs') == 0 and row['offer'].get('managerOpen') is False
                 and isinstance(row['offer'].get('save'), str) and row['offer']['save'] and isinstance(row['offer'].get('no'), str) and row['offer']['no'], 'save consent must expose Yes/No without a key form')
            cipher = row.get('cipher', {})
            need(cipher.get('plaintextPresent') is False and all(type(cipher.get(key)) is int and 0 < cipher[key] <= 16 * 1024**2 for key in ('primaryBytes', 'pendingBytes'))
                 and all(hash_value(cipher.get(key)) for key in ('primarySha256', 'pendingSha256')), 'real bounded encrypted pending and untouched primary file bindings required')
            names = ['password65-save-confirmation.png']
        else:
            native_clicks(row, ('#settings-button', '.settings-nav-item[data-settings-page="imports"]', '#settings-password-manager',
                                '#password-unlock-form [name="password"]', '#password-unlock-form button[type="submit"]', '#password-search',
                                '#password-entries .password-actions button:nth-child(2)', '#mouse-password-dialog .password-close'))
            field_inputs(row, ('#password-unlock-form [name="password"]', '#password-search'))
            need(row.get('keyField') == {'type': 'password', 'length': 15, 'focused': True}, 'explicit view uses the actual 15-character key field')
            need(row.get('previousPid') == rows['write']['pid'] and row['pid'] != rows['write']['pid']
                 and row.get('accountId') == rows['write']['accountId'] and row.get('userData') == rows['write']['userData'], 'password restart must retain the same owner and directory across distinct real processes')
            need(row.get('cipherBeforeView') == {key: value for key, value in rows['write']['cipher'].items() if key != 'plaintextPresent'},
                 'cold process did not re-read the exact saved encrypted bytes before explicit viewing')
            names = ['password65-view-key.png', 'password65-after-view-closed.png']
        need([item.get('name') for item in row.get('screenshots', [])] == names, 'password native screenshot scenarios differ')
        for item in row['screenshots']:
            png(directory, item, row['pid'])
    return rows


def same_live(before, after):
    need(isinstance(before, dict) and isinstance(after, dict)
         and all(after.get(key) == before.get(key) for key in ('pid', 'directory', 'sessionStoragePath', 'pages', 'rooms', 'cookies')),
         'authentication reloaded/replaced a live page, profile, session, draft or room')


def account_pages(value, pid):
    need(value.get('pid') == pid and isinstance(value.get('directory'), str) and PureWindowsPath(value['directory']).is_absolute()
         and PureWindowsPath(value.get('sessionStoragePath', '')).is_relative_to(PureWindowsPath(value['directory'])) and PureWindowsPath(value.get('sessionStoragePath', '')) != PureWindowsPath(value['directory']), 'actual account/native session directory is not owned by its profile')
    pages = value.get('pages')
    need(isinstance(pages, list) and len(pages) == 4 and len({page.get('tabId') for page in pages}) == 4
         and len({page.get('webContentsId') for page in pages}) == 4, 'exactly four distinct actual account pages required')
    for index, page in enumerate(pages):
        parsed = urlsplit(page.get('url', ''))
        need(page.get('fixture') is True and parsed.scheme == 'http' and parsed.hostname == '127.0.0.1' and parsed.path == '/fixture/chat'
             and parse_qs(parsed.query) == {'i': [str(index)]} and type(page.get('webContentsId')) is int and page['webContentsId'] > 0
             and number(page.get('timeOrigin')) and page['timeOrigin'] > 0 and page.get('local') == 'persisted-' + str(index), 'owned local page or persistent storage identity differs')
        need(isinstance(page.get('navigation'), list) and len(page['navigation']) == 1
             and page['navigation'][0].get('type') in ('navigate', 'reload', 'back_forward') and page['navigation'][0].get('startTime') == 0,
             'actual page navigation baseline missing')
    need(isinstance(value.get('rooms'), dict) and isinstance(value['rooms'].get('members'), dict)
         and set(page['tabId'] for page in pages) <= set(value['rooms']['members']), 'four native page IDs are not retained in the room bank')
    cookies = value.get('cookies')
    need(isinstance(cookies, list) and len(cookies) == 1 and cookies[0].get('name') == 'mouse665_session'
         and hash_value(cookies[0].get('valueHash')) and cookies[0].get('path') == '/', 'actual retained Chromium session cookie missing')
    return pages


def verify_staged_workspace(first, second):
    stage = first.get('stagedWorkspace')
    need(isinstance(stage, dict) and stage.get('schema') == 1 and stage.get('accountId') == first['accountId'],
         'actual staged remote workspace conflict is required')
    baseline, put, poll = (stage.get(key, {}) for key in ('baselineRequest', 'put', 'poll'))
    times = [first['startedAt'], stage.get('startedAt'), baseline.get('startedAt'), baseline.get('completedAt'),
             put.get('startedAt'), put.get('completedAt'), poll.get('startedAt'), poll.get('completedAt'),
             stage.get('completedAt'), first.get('sealedAt'), first['completedAt']]
    need(all(number(value) for value in times) and times == sorted(times), 'staged workspace HTTP/cache/seal chronology differs')
    need(baseline.get('method') == 'GET' and baseline.get('route') == '/sync'
         and put.get('method') == 'PUT' and put.get('route') == '/sync'
         and type(put.get('baseRevision')) is int and put['baseRevision'] >= 1
         and type(put.get('revision')) is int and put['revision'] == put['baseRevision'] + 1
         and type(stage.get('stagedRevision')) is int and stage['stagedRevision'] == put['revision'],
         'remote conflict was not written against its actual preceding revision')
    local, remote = stage.get('stagedLocal'), stage.get('stagedRemote')
    need(isinstance(local, dict) and isinstance(remote, dict) and local.get('schema') == remote.get('schema') == 1
         and isinstance(local.get('desktops'), dict) and isinstance(remote.get('desktops'), dict)
         and {key: value for key, value in local.items() if key != 'desktops'} == {key: value for key, value in remote.items() if key != 'desktops'},
         'staged remote fixture changed unrelated cloud data or omitted its original state')
    target = stage.get('targetDesktopId'); old_bank, new_bank = local['desktops'], remote['desktops']
    need(isinstance(target, str) and target == old_bank.get('active') == new_bank.get('active')
         and old_bank.get('members') == new_bank.get('members') and isinstance(old_bank.get('members'), dict),
         'staged conflict must retain the active room and account tab membership')
    old_items, new_items = old_bank.get('items'), new_bank.get('items')
    need(isinstance(old_items, list) and isinstance(new_items, list) and 1 <= len(old_items) <= 5
         and len(old_items) == len(new_items) and all(isinstance(item, dict) for item in old_items + new_items)
         and [item.get('id') for item in old_items] == [item.get('id') for item in new_items]
         and len({item.get('id') for item in old_items}) == len(old_items), 'staged conflict replaced another room or its order')
    old = next((item for item in old_items if item.get('id') == target), None)
    new = next((item for item in new_items if item.get('id') == target), None)
    need(old is not None and new is not None and isinstance(old.get('layout'), dict) and isinstance(new.get('layout'), dict)
         and isinstance(old.get('name'), str) and isinstance(new.get('name'), str) and old['name'] != new['name']
         and all(a == b for a, b in zip(old_items, new_items) if a.get('id') != target), 'remote name/layout conflict is absent or changed another room')
    before, after = stage.get('before'), stage.get('after')
    same_live(before, after); same_live(after, first['sealed'])
    live = next((item for item in before['rooms']['items'] if item.get('id') == target), None)
    need(live is not None and live.get('name') == old['name'] and before['rooms'].get('active') == target
         and all(live.get('layout', {}).get(key, {}) == old['layout'].get(key, {}) for key in ('tree', 'slots', 'pinnedPanes')),
         'staged baseline was not read from the actual unchanged live room')
    old_layout, new_layout = old['layout'], new['layout']
    def leaves(tree, depth=0):
        need(isinstance(tree, dict) and depth <= 12, 'actual bounded staged layout tree required')
        if 'id' in tree:
            need(set(tree) == {'id'} and isinstance(tree['id'], str) and re.fullmatch(r'p[0-9]{1,8}', tree['id']), 'staged pane identity differs')
            return [tree['id']]
        need(set(tree) == {'axis', 'ratio', 'a', 'b'} and tree['axis'] in ('x', 'y')
             and number(tree['ratio']) and .08 <= tree['ratio'] <= .92, 'staged split geometry differs')
        panes = leaves(tree['a'], depth + 1) + leaves(tree['b'], depth + 1)
        need(len(panes) <= 12 and len(set(panes)) == len(panes), 'staged layout exceeds distinct pane limit')
        return panes
    original_panes = leaves(old_layout.get('tree'))
    expected_tree = {'axis': 'x', 'ratio': .5, 'a': {'id': 'p1'}, 'b': {'id': 'p2'}} if len(original_panes) == 1 else {'id': 'p1'}
    expected_panes = leaves(expected_tree); tab_id = before['pages'][0]['tabId']
    need(old_bank['members'].get(tab_id) == target and new_layout.get('tree') == expected_tree
         and new_layout.get('tree') != old_layout['tree']
         and new_layout.get('slots') == {pane: tab_id if index == 0 else '' for index, pane in enumerate(expected_panes)}
         and new_layout.get('active') == 'p1', 'remote fixture did not change the actual grid while retaining its account tab')
    expected_pins = {} if old_layout.get('pinnedPanes') else {'p1': tab_id}
    changed = {'tree', 'slots', 'active', 'pinnedPanes'}
    need(new_layout.get('pinnedPanes', {}) == expected_pins and old_layout.get('pinnedPanes', {}) != expected_pins
         and {key: value for key, value in old_layout.items() if key not in changed} == {key: value for key, value in new_layout.items() if key not in changed},
         'remote fixture did not change pins or changed unrelated layout metadata')
    expected_cache = {'schema': 1, 'accountId': first['accountId'], 'revision': stage['stagedRevision'], 'local': local, 'cloud': remote}
    need(stage.get('cache') == expected_cache and second.get('coldWorkspace') == expected_cache,
         'actual staged cache/local baseline or cold process cache differs')
    state = stage.get('syncState', {})
    need(state.get('phase') == 'pending' and state.get('pendingRemote') is True and state.get('error') == ''
         and number(state.get('lastSyncedAt')) and put['completedAt'] <= state['lastSyncedAt'] <= poll['completedAt'],
         'production polling did not stage the remote workspace without applying it')
    return stage


def verify_account(directory, summary, owners):
    rows = {}
    for mode, name in (('write', 'account665-write.json'), ('read', 'account665-read.json'), ('guest-read', 'account665-guest-read.json')):
        row = read(directory, name); rows[mode] = row; binding(row, summary)
        process = row.get('process', {})
        need(row.get('schema') == 1 and row.get('completed') is True and process == {key: owners[mode][key] for key in ('pid', 'executable', 'version', 'platform', 'arch')}
             and owners[mode].get('checks', {}).get('account') == row, 'raw account receipt does not bind the observed owner process')
        need(number(row.get('startedAt')) and number(row.get('completedAt')) and owners[mode]['startedAt'] <= row['startedAt'] <= row['completedAt'] <= owners[mode]['completedAt'], 'account helper chronology differs')
        captures = row.get('captures')
        need(isinstance(captures, list) and len(captures) == 1 and captures[0].get('file') == 'account665-' + mode + '.png', 'account screenshot case differs')
        png(directory, captures[0], process['pid'], account=True)
    first, second, guest = (rows[name] for name in ('write', 'read', 'guest-read'))
    before = first.get('before', {}); pages = account_pages(before, owners['write']['pid'])
    for index, page in enumerate(pages):
        need(page.get('draft') == 'Mouse65 unsent chat ' + str(index) and page.get('input')
             and all(event.get('type') == 'input' and event.get('trusted') is True for event in page['input']), 'live unsent text was not entered through trusted native WebContents input')
    for field in ('afterSignup', 'afterLogin', 'afterDenial'):
        same_live(before, first.get(field))
    need(type(first.get('accountId')) is int and first['accountId'] > 0 and first.get('directory') == before['directory'], 'signup did not adopt its current guest profile')
    for field in ('signup', 'account', 'deniedAccount'):
        account = first.get(field, {})
        need(account.get('accountId') == first['accountId'] and account.get('phase') == 'authenticated' and account.get('recoveryPending') is False,
             'signup/network denial changed local account ownership')
    need(first.get('sameAccountLogin', {}).get('method') == 'native account service with real main activation callbacks'
         and first['sameAccountLogin'].get('account', {}).get('accountId') == first['accountId']
         and first['sameAccountLogin']['account'].get('phase') == 'authenticated'
         and first.get('noAutomaticPasswordForm') is True, 'same-account reauthentication did not preserve the current local session')
    native_clicks(first, ('#settings-button', '#settings-profile-open', '[data-account-mode="register"]', '#mouse-register-name',
                         '#mouse-register-password', '#mouse-register-confirm', '#mouse-account-register button[type="submit"]', '#mouse-recovery-ack'))
    field_inputs(first, ('#mouse-register-name', '#mouse-register-password', '#mouse-register-confirm'))
    sealed = first.get('sealed', {})
    account_pages(sealed, owners['write']['pid'])
    need(all(sealed.get(key) == before.get(key) for key in ('pid', 'directory', 'sessionStoragePath', 'pages', 'cookies')),
         'another owner helper reloaded the original four live chats')
    verify_staged_workspace(first, second)
    cold = second.get('cold', {}); cold_pages = account_pages(cold, owners['read']['pid'])
    need(second.get('accountId') == first['accountId'] and second.get('account', {}).get('phase') == 'authenticated'
         and second.get('account', {}).get('accountId') == first['accountId'] and second.get('noStartupGate') is True
         and second.get('noAutomaticPasswordForm') is True and second.get('startupAccess', {}).get('allowed') is True
         and cold.get('directory') == first['directory'] == second.get('directory') and cold.get('sessionStoragePath') == sealed.get('sessionStoragePath')
         and cold.get('rooms') == sealed.get('rooms') and cold.get('cookies') == sealed.get('cookies'), 'cold restart lost the local owner, room bank, profile path or Chromium cookie')
    for old, new in zip(pages, cold_pages):
        need(all(new.get(key) == old.get(key) for key in ('tabId', 'url', 'local')), 'cold restart lost a persisted tab URL/UUID/localStorage')
    need(number(second.get('coldRecordedAt')) and second['coldRecordedAt'] <= second.get('connectionRestored', {}).get('at', 0), 'cold owner evidence must precede restoration of the denied network')
    native_clicks(second, ('#settings-button', '#settings-profile-open'))
    need(second.get('fieldInputs') == [], 'cold startup/account view requested a repeated password')
    request = read(directory, 'account665-logout-request.json');binding(request, summary)
    need(request.get('logoutRequested') is True and request.get('process', {}).get('pid') == owners['read']['pid']
         and request.get('owner') == {'accountId': first['accountId'], 'directory': first['directory'], 'sessionStoragePath': sealed['sessionStoragePath']}, 'explicit logout did not bind the active owner and profile')
    ended = request.get('parentExit', {})
    need(type(ended.get('code')) is int and ended['code'] == 0 and ended.get('pid') == owners['read']['pid'] and number(ended.get('at')), 'actual explicit logout parent did not exit successfully')
    termination = read(directory, 'owner-read-termination.json')
    closed = termination.get('closedOwner', {})
    ack = read(directory, 'owner-guest-read-observed.json')
    request_hash = identity(directory, 'account665-logout-request.json')['sha256']
    need(set(ended) == {'code', 'pid', 'at'} and termination.get('mode') == 'read'
         and termination.get('pid') == ended['pid'] and termination.get('terminated') is True
         and termination.get('exitCode') == termination.get('waitResult') == 0
         and closed.get('requestSha256') == request_hash and number(closed.get('observedAt'))
         and ack.get('mode') == 'guest-read' and ack.get('pid') == owners['guest-read']['pid']
         and second['completedAt'] <= ended['at'] <= (int(termination['exitTime100ns']) - 116444736000000000) / 10000
         <= termination['observedAt'] <= closed['observedAt'] <= ack['observedAt'] <= guest['startedAt'],
         'profile hashes must bind logout after actual kernel exit and before guest acknowledgement')
    expected_request = {'file': 'account665-logout-request.json', 'sha256': request_hash, 'parentPid': owners['read']['pid'],
                        'terminationSha256': identity(directory, 'owner-read-termination.json')['sha256']}
    need(guest.get('logoutRequest') == expected_request and guest.get('account', {}).get('phase') == 'guest'
         and guest.get('account', {}).get('accountId') is None and guest.get('directory') != first['directory']
         and guest.get('previousOwner') == request['owner'] and guest.get('guestCookieCount') == 0 and guest.get('guestsOwnStorage') is True,
         'real relaunch did not select a distinct empty guest partition')
    files = closed.get('files')
    need(isinstance(files, list) and len(files) >= 3 and all(isinstance(item.get('relative'), str) and not PureWindowsPath(item['relative']).is_absolute()
         and '..' not in PureWindowsPath(item['relative']).parts and type(item.get('bytes')) is int and item['bytes'] >= 0 and hash_value(item.get('sha256')) for item in files),
         'actual exited owner files were not hashed safely')
    names = [PureWindowsPath(item['relative']).as_posix() for item in files]
    base = 'Partitions/osminog-browser/'
    need(names[:2] == ['workspace.json', 'mouse665-owned-marker.json']
         and names[2:] in ([base + 'Cookies'], [base + 'Network/Cookies'], [base + 'Cookies', base + 'Network/Cookies'])
         and PureWindowsPath(request['owner']['sessionStoragePath']) == PureWindowsPath(first['directory']) / 'Partitions' / 'osminog-browser'
         and all(0 < item['bytes'] <= 128 * 1024**2 for item in files)
         and guest.get('retainedFiles') == [{**item, 'matched': True} for item in files], 'guest relaunch changed owned workspace or Chromium cookie bytes')
    need(guest.get('nativeInputs') == guest.get('fieldInputs') == [], 'guest acknowledgement must not log in or enter a password')
    return rows


def kernel_observation(value, entry, mode, entry_hash, ended=False, original=None):
    expected = 'Win32 OpenProcess/QueryFullProcessImageNameW/GetProcessTimes/WaitForSingleObject/GetExitCodeProcess'
    need(type(value) is dict and value.get('source') == expected and value.get('mode') == mode
         and type(value.get('pid')) is int and value['pid'] == entry['pid'] and value.get('executable') == entry['executable']
         and PureWindowsPath(value.get('imagePath', '')) == PureWindowsPath(entry['executable'])
         and value.get('entrySha256') == entry_hash, 'independent Win32 process observation names another executable/entry')
    created, exited = value.get('creationTime100ns'), value.get('exitTime100ns')
    need(isinstance(created, str) and re.fullmatch(r'[1-9][0-9]{15,19}', created)
         and int(created) >= 116444736000000000 and isinstance(exited, str) and exited.isdecimal()
         and number(value.get('observedAt')) and type(value.get('waitResult')) is int and type(value.get('exitCode')) is int,
         'raw Windows process lifetime is incomplete')
    creation_ms = (int(created) - 116444736000000000) / 10000
    need(creation_ms <= entry['startedAt'] <= value['observedAt'] and entry['startedAt'] - creation_ms <= 180000,
         'process entry predates its actual kernel creation or was adopted from an old process')
    if ended:
        need(original and created == original['creationTime100ns'] and value.get('terminated') is True
             and value['waitResult'] == value['exitCode'] == 0 and int(exited) >= int(created),
             'observed kernel object was replaced or did not signal zero exit')
        exit_ms = (int(exited) - 116444736000000000) / 10000
        need(original['observedAt'] <= exit_ms <= value['observedAt'] and value['observedAt'] - exit_ms <= 10000,
             'kernel process exit was not independently observed at the end of the actual process')
    else:
        need(value.get('terminated') is False and value['waitResult'] == 258 and value['exitCode'] == 259 and exited == '0',
             'entry did not identify an actually running native process')
    return value


def verify_processes(directory, summary):
    installed = summary.get('installed', {})
    need(set(installed) == {'executableSha256', 'asarSha256', 'nativeAddonSha256'} and all(hash_value(value) for value in installed.values()),
         'exact installed binary/ASAR/Windows addon identities required')
    processes = summary.get('processes')
    need(isinstance(processes, dict) and set(processes) == {'write', 'read'}, 'two actual initial app launches required')
    owners, entries, exits, observations, terminations = {}, {}, {}, {}, {}
    for mode in ('write', 'read', 'guest-read'):
        prefix = 'owner-' + mode
        entry = read(directory, prefix + '-entry.json'); entries[mode] = entry; binding(entry, summary)
        need(entry.get('schema') == 1 and entry.get('version') == VERSION and entry.get('mode') == mode
             and entry.get('platform') == 'win32' and entry.get('arch') == 'x64' and entry.get('actualInstalled') is True
             and type(entry.get('pid')) is int and entry['pid'] > 0 and number(entry.get('startedAt'))
             and PureWindowsPath(entry.get('executable', '')).is_absolute() and PureWindowsPath(entry['executable']).name == 'Mouse Browser.exe'
             and entry.get('executableSha256') == installed['executableSha256'], 'actual installed Windows65 process entry required')
        entry_hash = identity(directory, prefix + '-entry.json')['sha256']
        observed = read(directory, prefix + '-observed.json'); observations[mode] = observed
        kernel_observation(observed, entry, mode, entry_hash)
        owner = read(directory, prefix + '.json'); owners[mode] = owner; binding(owner, summary)
        need(all(owner.get(key) == value for key, value in entry.items()) and owner.get('passed') is True
             and isinstance(owner.get('checks'), dict) and set(owner['checks']) == ({'account', 'passwords', 'fullscreen', 'gestures', 'systemMenu', 'themeTemperatures'} if mode == 'write' else {'account', 'passwords', 'themeTemperatures'} if mode == 'read' else {'account'}),
             'owner completion changed its process or skipped a required actual scenario')
        ended = read(directory, prefix + '-exit.json'); exits[mode] = ended; binding(ended, summary)
        need(all(ended.get(key) == value for key, value in entry.items()) and ended.get('entrySha256') == entry_hash
             and ended.get('completed') is True and type(ended.get('code')) is int and ended['code'] == 0,
             'actual helper exit was absent, failed or belongs to another launch')
        need(all(number(value) for value in (owner.get('completedAt'), ended.get('endedAt')))
             and entry['startedAt'] <= observed['observedAt'] <= owner['completedAt'] <= ended['endedAt']
             and ended['endedAt'] - entry['startedAt'] <= (840000 if mode == 'write' else 240000),
             'native owner sequence exceeded its launch budget or was reordered')
        termination = read(directory, prefix + '-termination.json'); terminations[mode] = termination
        kernel_observation(termination, entry, mode, entry_hash, True, observed)
        need(ended['endedAt'] <= (int(termination['exitTime100ns']) - 116444736000000000) / 10000,
             'helper claimed an exit after the actual process had already terminated')
        need(not (Path(directory) / (prefix + '-failure.json')).exists(), 'helper failure cannot coexist with accepted evidence')
    need(len({row['pid'] for row in owners.values()}) == 3 and len({row['executable'] for row in owners.values()}) == 1
         and len({row['creationTime100ns'] for row in observations.values()}) == 3,
         'cold restart and real logout require three distinct native processes')
    for first, second in (('write', 'read'), ('read', 'guest-read')):
        need((int(terminations[first]['exitTime100ns']) - 116444736000000000) / 10000 <= entries[second]['startedAt'],
             'replacement native process began before its predecessor actually exited')
    for mode, phases, maximum in (('write', ['write'], 850000), ('read', ['read', 'guest-read'], 250000)):
        row = processes[mode]
        need(row.get('pid') == owners[mode]['pid'] and type(row.get('exitCode')) is int and row['exitCode'] == 0
             and row.get('flag') == '--mouse-665-owner-' + mode and row.get('phases') == phases
             and row.get('observedPids') == {phase: owners[phase]['pid'] for phase in phases}
             and type(row.get('elapsedMs')) is int and 0 < row['elapsedMs'] <= maximum, 'actual native launch/relaunch process chain differs')
        name = 'owner-' + mode + '.log'
        need(row.get('log') == name and row.get('logSha256') == identity(directory, name)['sha256'], 'actual process log bytes differ')
        lines = regular(directory, name).read_text(encoding='utf-8').splitlines()
        need('MOUSE_665_OWNER_' + mode.upper() + '_PASS' in lines and not any('MOUSE_665_OWNER_FAILURE' in line for line in lines),
             'exact initial process completion marker missing')
    return owners, entries, exits


def verify_fixture(directory, owners, entries, exits, accounts, *, restore_continuation=False):
    row = read(directory, 'owner-fixture.json')
    need(row.get('schema') == 1 and row.get('version') == VERSION and row.get('fixtureOnly') is True
         and type(row.get('pid')) is int and row['pid'] > 0 and row['pid'] not in {owner['pid'] for owner in owners.values()}
         and hash_value(row.get('issuerSha256')) and row.get('completed') is True
         and type(row.get('persistentDeviceSessions')) is int and row['persistentDeviceSessions'] == 1,
         'owned independent identity fixture with persistent device sessions required')
    need(number(row.get('startedAt')) and number(row.get('completedAt'))
         and row['startedAt'] <= entries['write']['startedAt'] <= exits['guest-read']['endedAt'] <= row['completedAt']
         and re.fullmatch(r'http://127\.0\.0\.1:[1-9][0-9]{0,4}', row.get('origin', '')),
         'actual loopback fixture did not span the complete cold restart and logout sequence')
    need(type(row.get('activeSessions')) is int and row['activeSessions'] == 0
         and type(row.get('revokedSessions')) is int and row['revokedSessions'] >= 1, 'explicit logout did not revoke the actual server device session')
    requests, controls = row.get('requests'), row.get('controls')
    need(isinstance(requests, list) and 4 <= len(requests) <= 8192 and isinstance(controls, list)
         and [item.get('deny') for item in controls] == ([True, False, True, False, True, False] if restore_continuation else [True, False, True, False]), 'exact owned denial/restoration lifecycle required')
    for records, keys in ((requests, {'method', 'pathname', 'status', 'at', 'denied'}), (controls, {'at', 'deny'})):
        previous = row['startedAt']
        for item in records:
            need(isinstance(item, dict) and set(item) == keys and number(item.get('at'))
                 and previous <= item['at'] <= row['completedAt'], 'sanitized fixture ledger fields or chronology differ')
            previous = item['at']
    for item in requests:
        need(item.get('method') in ('GET', 'POST', 'PUT', 'DELETE') and isinstance(item.get('pathname'), str)
             and item['pathname'].startswith('/v1/accounts/') and '?' not in item['pathname']
             and type(item.get('status')) is int and 200 <= item['status'] <= 599 and type(item.get('denied')) is bool
             and (not item['denied'] or item['status'] == 503), 'fixture request ledger exposes an invalid route or denial result')
    for method, pathname in (('POST', '/v1/accounts/register'), ('POST', '/v1/accounts/login'), ('POST', '/v1/accounts/logout')):
        matching = [item for item in requests if item['method'] == method and item['pathname'] == pathname and 200 <= item['status'] < 300 and item['denied'] is False]
        need(matching, 'actual identity fixture did not accept ' + method + ' ' + pathname)
        if pathname.endswith('/logout'):
            need(any(owners['read']['completedAt'] <= item['at'] <= exits['read']['endedAt'] for item in matching), 'server logout did not precede the actual relaunch')
    first, second = accounts['write'], accounts['read']
    stage = first['stagedWorkspace']; baseline, put, poll = (stage[key] for key in ('baselineRequest', 'put', 'poll'))
    def accepted(method, route, start, end):
        return [item for item in requests if item['method'] == method and item['pathname'] == '/v1/accounts' + route
                and item['status'] == 200 and item['denied'] is False and start <= item['at'] <= end]
    need(accepted('GET', '/sync', baseline['startedAt'], baseline['completedAt']), 'no actual HTTP baseline read for the remote conflict')
    writes = accepted('PUT', '/sync', put['startedAt'], put['completedAt'])
    need(writes and accepted('GET', '/sync', writes[0]['at'], poll['completedAt'])
         and accepted('GET', '/sync/revision', poll['startedAt'], poll['completedAt']),
         'staged conflict lacks an actual accepted PUT and subsequent production polling reads')
    need(first['startedAt'] <= controls[0]['at'] <= first.get('denial', {}).get('at', 0)
         <= controls[1]['at'] <= first.get('connectionRestored', {}).get('at', 0) <= first['completedAt'], 'native denial proof differs from the actual HTTP fixture control ledger')
    need(any(item['method'] == 'GET' and item['pathname'] == '/v1/accounts/me' and item['denied'] is True
             and controls[0]['at'] <= item['at'] <= controls[1]['at'] for item in requests), 'no actual failed authenticated request was observed during the live-page denial case')
    need(exits['write']['endedAt'] <= controls[2]['at'] <= entries['read']['startedAt']
         <= second['coldRecordedAt'] <= controls[3]['at'] <= second['connectionRestored']['at'] <= second['completedAt'],
         'cold startup was not kept offline until after its local owner/page facts were recorded')
    for page in first['before']['pages']:
        parsed = urlsplit(page['url'])
        need(parsed.scheme + '://' + parsed.netloc == row['origin'], 'account page belongs to another fixture service')
    return row


def verify_startup(directory, summary, owners):
    for mode, owner in owners.items():
        startup = owner.get('startup')
        need(isinstance(startup, dict) and set(startup) == {'welcome', 'avatar'}, 'actual initial welcome/avatar observations required')
        if mode == 'read':
            need(startup == {'welcome': None, 'avatar': None}, 'signed-in cold restart unexpectedly required a welcome or avatar gate')
            need(not any((Path(directory) / ('owner-read-' + kind + '.json')).exists() for kind in ('welcome', 'avatar')),
                 'cold restart archived an unexpected startup gate')
            continue
        if mode == 'guest-read':
            need(startup['welcome'] is None and not (Path(directory) / 'owner-guest-read-welcome.json').exists(),
                 'explicit logout reset completed installation onboarding')
        for kind in ('welcome', 'avatar'):
            if mode == 'guest-read' and kind == 'welcome':
                continue
            name = 'owner-' + mode + '-' + kind + '.json'
            need(startup[kind] == identity(directory, name), 'actual first-run receipt bytes changed before archive')
            row = read(directory, name)
            need(row.get('schema') == 1 and row.get('version') == VERSION and row.get('pid') == owner['pid']
                 and row.get('packaged') is True and row.get('physicalUserDeviceVerified') is False
                 and row.get('selectorBefore') == row.get('selectorAfter'), 'first-run native action changed the account selector or actual process')
            inputs = row.get('nativeInputs')
            need(isinstance(inputs, list) and inputs and all(number(item.get('at')) and number(item.get('observedAt')) and item['observedAt'] <= owner['startedAt'] for item in inputs),
                 'native first-run input must complete in the same process before the owner fixture starts')
            ordered = ('[data-ob="dismiss"]',) if kind == 'welcome' else ('#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="cancel"]',)
            native_clicks({**row, 'startedAt': inputs[0]['at'], 'completedAt': inputs[-1]['observedAt']}, ordered)
            if kind == 'welcome':
                need(row.get('completed') is True and row.get('action') == 'dismiss' and row.get('nonGateWebContents') == 0
                     and row.get('executableSha256') == summary['installed']['executableSha256'] and row.get('platform') == 'win32'
                     and row.get('arch') == 'x64' and row.get('flag') == '--mouse-665-owner-' + ('write' if mode == 'write' else 'read')
                     and row.get('before', {}).get('completed') is False and row.get('after', {}).get('completed') is True
                     and row['after'].get('languageChosen') is True and number(row.get('completedAt')) and row['completedAt'] <= owner['startedAt'],
                     'fresh guest bypassed its actual native welcome action')
            else:
                before, after = row.get('before', {}), row.get('after', {})
                need(row.get('fixtureOnly') is True and row.get('passed') is True and before.get('avatarChoicePending') is True
                     and after.get('avatarChoicePending') is False and {**after, 'avatarChoicePending': True} == before
                     and len(inputs) == 1, 'native avatar dismissal changed existing profile presentation or identity')


def verify(directory, summary):
    """Require every raw installed feature, lifecycle and cross-restart witness."""
    owners, entries, exits = verify_processes(directory, summary)
    verify_startup(directory, summary, owners)
    accounts = verify_account(directory, summary, owners)
    passwords = verify_passwords(directory, summary, owners)
    for mode in ('write', 'read'):
        need(passwords[mode]['accountId'] == accounts[mode]['accountId']
             and passwords[mode]['userData'] == accounts[mode]['directory'], 'password fixture used another account or native profile partition')
    fixture = verify_fixture(directory, owners, entries, exits, accounts, restore_continuation=True)
    workspace = load('mouse665-windows-workspace-restore-evidence.py').verify(directory, summary, owners, exits, accounts, fixture)
    fullscreen = load('mouse665-windows-fullscreen-evidence.py').verify(directory, summary, owners['write'], accounts['write'])
    gestures = load('mouse665-windows-gestures-evidence.py').verify(directory, summary, owners['write'], accounts['write'])
    system_menu = load('mouse665-windows-system-menu-capture-evidence.py').verify_system(directory, owners['write'])
    temperatures = load('mouse665-windows-theme-temperatures-evidence.py').verify(directory, summary, owners, accounts)
    need(summary.get('systemMenu') == system_menu, 'complete installed SystemMenu verdict differs from original owner evidence')
    need(fullscreen['startedAt'] >= passwords['write']['completedAt']
         and gestures['startedAt'] >= fullscreen['completedAt'] and system_menu['startedAt'] >= gestures['completedAt']
         and system_menu['completedAt'] <= temperatures['write']['startedAt'] <= temperatures['write']['completedAt'] <= accounts['write']['sealedAt']
         and accounts['read']['completedAt'] <= temperatures['read']['startedAt'] <= temperatures['read']['completedAt'] <= passwords['read']['startedAt'], 'owner helpers ran out of the approved account/save/fullscreen/gestures/SystemMenu/temperature/seal/restart order')
    return {'processes': len(owners), 'account': True, 'passwords': True, 'fullscreen': True, 'gestures': True, 'systemMenu': system_menu, 'themeTemperatures': True, 'workspaceRestore': workspace,
            'persistentDeviceSessions': fixture['persistentDeviceSessions']}
