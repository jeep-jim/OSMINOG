#!/usr/bin/env python3
"""Independent reader for actual signed-in56 -> 65 account/v1-vault evidence."""
from __future__ import annotations
import argparse
import hashlib
import importlib.util
import math
import ntpath
import json
from pathlib import Path, PureWindowsPath
import re

SUMMARY = 'account-upgrade-acceptance.json'
PACKAGE = 'Mouse-Browser-6.0.65-Windows-x64.exe'
BASELINE = {'name': 'Mouse-Browser-6.0.56-Windows-x64.exe', 'tag': 'mouse-windows-v6.0.56-x64', 'size': 123386906,
            'sha256': 'baa29c268f0dbe51eea00318dfb4e0529e042a2eae4e6173e0d4f88013fafb3a',
            'source': 'c258f519821f5d3240463145c27f5c893dbf83a2'}
SOURCES = ('tools/mouse665-windows-account-upgrade.cjs', 'tools/mouse665-windows-account-upgrade.py', 'tools/mouse665-windows-account-upgrade-evidence.py',
           'tools/mouse665-windows-profile-upgrade.cjs', 'desktop/mouse-665-windows-owner-avatar.cjs',
           'tools/test_mouse665_windows_account_upgrade.py', 'tools/mouse665-windows-owner-fixture.cjs', 'tools/mouse665-windows-upgrade.py',
           'desktop/mouse-665-windows-account-smoke.cjs',
           'desktop/mouse-account-client.cjs', 'desktop/mouse-profile-context.cjs', 'desktop/mouse-main.cjs',
           'desktop/mouse-password-vault.cjs', 'desktop/mouse-password-manager.cjs', 'desktop/mouse-password-device-store.cjs',
           'desktop/mouse-password-account.cjs', 'desktop/mouse/passwords-ui.js',
           'services/mouse-identity/service.cjs', 'services/mouse-identity/http.cjs',
           'tools/mouse665-windows-common.py', 'tools/mouse665-windows-update-window.py',
           'tools/mouse665-windows-owner-native.py', 'tools/mouse665-windows-owner-evidence.py',
           'tools/mouse665-windows-input.py', 'tools/mouse665-windows-retained.py',
           'desktop/mouse-native/platform-windows.cc',
           'tools/mouse665-windows-appearance-upgrade.cjs', 'tools/mouse665-windows-appearance-upgrade-evidence.py',
           'tools/test_mouse665_windows_appearance_upgrade.py', 'tools/fixtures/mouse665-windows-appearance56.json',
           'desktop/mouse/appearance.js', 'desktop/mouse/browser.js', 'desktop/mouse-sync-schema.cjs')
SHA = re.compile(r'[a-f0-9]{64}')
PROCESS_SOURCE = 'Windows GetProcessTimes held handle'
OWNER_SCOPE = {'platform': 'win32', 'version': '6.0.65'}
PHASES = (('6.0.56', 'register'), ('6.0.56', 'relaunched'), ('6.0.56', 'signed-write'), ('6.0.65', 'signed-read'))

_appearance_spec = importlib.util.spec_from_file_location('mouse665_windows_appearance_upgrade_reader', Path(__file__).with_name('mouse665-windows-appearance-upgrade-evidence.py'))
appearance_upgrade = importlib.util.module_from_spec(_appearance_spec)
_appearance_spec.loader.exec_module(appearance_upgrade)


def need(value, message):
    if not value:
        raise ValueError(message)


def digest(file):
    with Path(file).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def read(file):
    file = Path(file)
    need(file.is_file() and not file.is_symlink() and file.stat().st_size <= 2 * 1024**2, 'bounded ordinary JSON evidence required: ' + file.name)
    def unique(pairs):
        value = {}
        for key, item in pairs:
            need(key not in value, 'duplicate evidence field')
            value[key] = item
        return value
    value = json.loads(file.read_text(encoding='utf-8'), object_pairs_hook=unique,
                       parse_constant=lambda _: need(False, 'non-finite evidence number'))
    json.dumps(value, allow_nan=False)
    return value


def file_identity(file):
    file = Path(file)
    need(file.is_file() and not file.is_symlink(), 'ordinary artifact required')
    return {'name': file.name, 'size': file.stat().st_size, 'sha256': digest(file)}


def source_hashes(tree):
    return {name: digest(Path(tree) / name) for name in SOURCES}


def inventory(output):
    root = Path(output)
    files = sorted(file for file in root.iterdir() if file.name != SUMMARY)
    need(len(files) <= 40, 'unexpected signed upgrade artifact count')
    need(all(file.is_file() and not file.is_symlink() for file in files), 'only flat ordinary sanitized evidence may be archived')
    need(sum(file.stat().st_size for file in files) <= 32 * 1024**2, 'signed upgrade archive exceeds its bound')
    need(all(not re.search(r'private|descriptor|session|\.enc|\.sqlite|\.db', file.name, re.I) for file in files), 'private fixture data must never enter the archive')
    return {file.name: {'size': file.stat().st_size, 'sha256': digest(file)} for file in files}


def identity(value):
    need(isinstance(value, dict) and set(value) == {'name', 'size', 'sha256'}, 'exact package identity required')
    need(isinstance(value['name'], str) and type(value['size']) is int and 50 * 1024**2 <= value['size'] <= 512 * 1024**2 and SHA.fullmatch(value['sha256'] or ''), 'invalid package identity')


def blob(value):
    need(isinstance(value, dict) and type(value.get('size')) is int and value['size'] > 0 and SHA.fullmatch(value.get('sha256', '')), 'actual byte identity required')


def windows_path(value):
    need(type(value) is str and 0 < len(value) <= 32768 and PureWindowsPath(value).is_absolute()
         and '..' not in PureWindowsPath(value).parts and '\x00' not in value, 'absolute owned Windows path required')
    return ntpath.normcase(ntpath.normpath(value))


def instance(value):
    need(type(value) is dict and set(value) == {'pid', 'creationTime100ns', 'userSID'}
         and type(value.get('pid')) is int and 0 < value['pid'] <= 0xffffffff
         and type(value.get('creationTime100ns')) is str and re.fullmatch('[1-9][0-9]{0,19}', value['creationTime100ns'])
         and int(value['creationTime100ns']) <= 2**64 - 1
         and type(value.get('userSID')) is str and len(value['userSID']) <= 184
         and re.fullmatch(r'S-1-[0-9]+(?:-[0-9]+){1,15}', value['userSID']),
         'exact Windows kernel process instance required')
    return value['pid'], value['creationTime100ns'], value['userSID']


def process(value):
    need(type(value) is dict and value.get('source') == PROCESS_SOURCE and value.get('ownerScope') == OWNER_SCOPE
         and value.get('handleHeld') is True and type(value.get('pid')) is int and 0 < value['pid'] <= 0xffffffff,
         'actual held Windows native process identity required')
    need(PureWindowsPath(value.get('executable', '')).name == 'Mouse Browser.exe', 'owned installed executable required')
    executable = windows_path(value['executable']); windows_path(value.get('profile'))
    native = value.get('process')
    need(type(native) is dict and native.get('sameUser') is True and type(native.get('pid')) is int and native['pid'] == value['pid']
         and windows_path(native.get('executable')) == executable and native.get('identity') == value.get('processIdentity'),
         'kernel executable/owner identity differs from the observed application')
    pid, _, sid = instance(value.get('processIdentity'))
    need(pid == value['pid'] and native.get('userSID') == sid and SHA.fullmatch(value.get('entrySha256', ''))
         and SHA.fullmatch(value.get('sentinelSha256', '')) and value.get('label') in {label for _, label in PHASES}
         and type(value.get('observedAt')) is int and value['observedAt'] > 0,
         'held Windows identity, owner sentinel or observation time differs')


def account(value, owner):
    need(value == {'phase': 'authenticated', 'accountId': owner, 'recoveryPending': False, 'busy': False}, 'local account ownership was lost or changed')


def pages(value, origin):
    need(isinstance(value, list) and len(value) == 4, 'exactly four retained chat documents required')
    need(len({row['id'] for row in value}) == 4 and len({row['targetId'] for row in value}) == 4, 'four distinct native tabs/targets required')
    for i, row in enumerate(value):
        need(isinstance(row['id'], str) and row['id'] and isinstance(row['targetId'], str) and row['targetId'], 'native document identifiers missing')
        need(row['url'] == origin + '/fixture/chat?i=' + str(i) and type(row['timeOrigin']) in (int, float) and math.isfinite(row['timeOrigin']) and row['timeOrigin'] > 0, 'committed owned chat document required')
        for key in ('localSha256', 'cookieSha256', 'draftSha256'):
            need(SHA.fullmatch(row.get(key, '')), 'retained chat state hash missing')


def persisted_pages(value):
    return [{key: item for key, item in row.items() if key not in ('targetId', 'timeOrigin')} for row in value]


def save_offer(value, *, locked, origin, username):
    need(value.get('origin') == origin and value.get('username') == username and value.get('saved') is True, 'actual website save missing')
    need(value.get('lockedBefore') is locked and value.get('lockedAfter') is locked, 'vault lock state changed during site save')
    need(value.get('method') == 'trusted CDP page input and the real Save button', 'save action source differs')
    need(value.get('prompt') == {'open': True, 'inputs': 0, 'managerOpen': False}, 'save prompt asked for a key or opened manager')
    rows = value.get('events', [])
    need(any(row.get('type') == 'submit' and row.get('trusted') is True for row in rows), 'trusted form submit missing')
    for name in ('owned65-user', 'owned65-password'):
        need(any(row.get('type') == 'input' and row.get('id') == name and row.get('trusted') is True for row in rows), 'real credential field input missing')


def no_secrets(value):
    forbidden = {'password', 'sitePassword', 'accessToken', 'refreshToken', 'recoveryKey', 'pendingRecoveryCode', 'controlToken', 'authorization'}
    if isinstance(value, dict):
        need(not forbidden.intersection(value), 'secret field in archived evidence')
        for item in value.values():
            no_secrets(item)
    elif isinstance(value, list):
        for item in value:
            no_secrets(item)


def verify_avatar(new):
    """Bind the one main-process Skip to the signed-read process and the cold, offline owner."""
    rows = new.get('initialAvatars')
    need(type(rows) is list and len(rows) == 1 and type(rows[0]) is dict, 'one signed-read avatar receipt required')
    row, pid = rows[0], new['process']['pid']
    need(new['process']['label'] == 'signed-read' and type(row.get('schema')) is int and row['schema'] == 1
         and row.get('version') == '6.0.65' and type(row.get('pid')) is int and row['pid'] == pid
         and row.get('method') == 'installed User32 first-run Skip' and row.get('performed') is True
         and row.get('complete') is True and row.get('mainCompleted') is True, 'installed65 avatar startup not completed')
    need(all(type(row.get(key)) is int for key in ('startedAt', 'deadlineAt', 'completedAt'))
         and row['deadlineAt'] == row['startedAt'] + 20000 and row['completedAt'] < row['deadlineAt']
         and new['process']['observedAt'] <= row['startedAt'] <= row['completedAt'] <= new['coldAt'],
         'avatar wait must complete within its original deadline before cold acceptance')
    native = row.get('native')
    need(type(native) is dict and type(native.get('schema')) is int and native['schema'] == 1
         and native.get('version') == '6.0.65' and type(native.get('pid')) is int and native['pid'] == pid
         and native.get('fixtureOnly') is True and native.get('packaged') is True
         and native.get('physicalUserDeviceVerified') is False and native.get('passed') is True,
         'native avatar receipt is not from the installed signed-read process')

    # JSON equality must distinguish booleans from integers, including nested selector fields.
    def exact(a, b):
        return json.dumps(a, sort_keys=True, allow_nan=False) == json.dumps(b, sort_keys=True, allow_nan=False)

    before, after = native.get('before'), native.get('after')
    need(type(before) is dict and type(after) is dict and before.get('avatarChoicePending') is True
         and after.get('avatarChoicePending') is False and exact(before, {**after, 'avatarChoicePending': True})
         and SHA.fullmatch(before.get('nameSha256', '')) and 'avatarSha256' in before and before['avatarSha256'] is None,
         'native Skip must preserve the profile and change only the pending choice')
    selection = native.get('selectorBefore')
    need(type(selection) is dict and exact(selection, native.get('selectorAfter'))
         and type(selection.get('accountId')) is int and selection['accountId'] == new['account']['accountId']
         and type(selection.get('v')) is int and selection['v'] == new['selector']['version'],
         'avatar Skip changed the active profile selector or selected another owner')
    inputs = native.get('nativeInputs')
    selector = '#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="cancel"]'
    need(type(inputs) is list and len(inputs) == 1 and type(inputs[0]) is dict, 'exactly one native avatar action required')
    click = inputs[0]
    need(type(click.get('pid')) is int and click['pid'] == pid and click.get('source') == 'User32'
         and click.get('action') == 'click' and click.get('posted') is True and click.get('selector') == selector
         and type(click.get('events')) is list and all(type(event) is dict for event in click['events']),
         'one posted User32 Skip from the signed-read process required')
    events = [event for event in click['events'] if event.get('type') == 'click']
    need(len(events) == 1 and events[0].get('trusted') is True and events[0].get('matches') is True
         and events[0].get('selector') == selector, 'exactly one trusted event at the installed Skip control required')
    # Main can complete its own startup input before the driver attaches and starts its wait.
    times = (click.get('at'), events[0].get('at'), click.get('observedAt'))
    need(all(type(at) is int for at in times) and new['startedAt'] <= times[0] <= times[1] <= times[2] <= row['completedAt'],
         'native avatar input must occur during this installed launch')
    state = row.get('after')
    need(type(state) is dict and type(state.get('profile')) is dict
         and state['profile'].get('avatarChoicePending') is False and state['profile'].get('avatarPresent') is False
         and SHA.fullmatch(state['profile'].get('preservedSha256', ''))
         and exact(state.get('picker'), {'present': True, 'open': False, 'modal': False, 'cancelReady': False}),
         'signed-read avatar prompt did not persist and close')


def verify_avatar_log(text, pid):
    passed, complete = 'MOUSE_660_AVATAR_PROMPT_NATIVE_PASS', 'MOUSE_665_WINDOWS_AVATAR_STARTUP_COMPLETE'
    markers = [line for line in text.splitlines() if line.startswith((passed, complete))]
    need(markers == [passed, complete + ' ' + str(pid)], 'missing, duplicate or mismatched installed avatar lifecycle markers')


def verify_facts(summary, old, new, fixture, binding, execution):
    for expected in (binding, execution):
        need(set(expected) == {'sha', 'runId', 'attempt'} and re.fullmatch(r'[a-f0-9]{40}', expected.get('sha', ''))
             and re.fullmatch(r'[1-9][0-9]*', str(expected.get('runId', ''))) and re.fullmatch(r'[1-9][0-9]*', str(expected.get('attempt', ''))), 'exact source/run/attempt required')
    for row in (summary, old, new, fixture):
        no_secrets(row)
    need(type(summary.get('schema')) is int and summary['schema'] == 1 and summary.get('version') == '6.0.65' and summary.get('platform') == 'win32' and summary.get('arch') == 'x64' and summary.get('passed') is True and summary.get('actualSignedIn56Upgrade') is True, 'signed upgrade summary did not pass')
    need(summary.get('fixtureOnly') is True and summary.get('actualInstalled') is True and summary.get('physicalUserDeviceVerified') is False, 'fixture scope must remain explicit')
    need(summary.get('source') == binding and summary.get('execution') == execution, 'source/execution binding differs')
    need(summary.get('originalInstalled') == summary.get('installed') == summary.get('installed65')
         == summary.get('finalInstalled'), 'migration payload differs from the original or final installed65 identity')
    identity(summary['package']); need(summary['package']['name'] == PACKAGE and summary.get('baseline') == BASELINE, 'package or immutable56 predecessor differs')
    old_package = {key: BASELINE[key] for key in ('name', 'size', 'sha256')}
    origin = fixture.get('origin', '')
    need(re.fullmatch(r'http://127\.0\.0\.1:[1-9][0-9]{0,4}', origin), 'owned loopback identity origin required')
    need(type(fixture.get('schema')) is int and fixture['schema'] == 1 and fixture.get('version') == '6.0.65' and fixture.get('fixtureOnly') is True and fixture.get('completed') is True
         and type(fixture.get('persistentDeviceSessions')) is int and fixture['persistentDeviceSessions'] == 1, 'actual identity fixture incomplete')
    need(SHA.fullmatch(fixture.get('issuerSha256', '')) and fixture.get('activeSessions', 0) > 0, 'signed-in device session not retained')
    for raw, mode, version, package_fact, installed in ((old, 'write', '6.0.56', old_package, summary['installed56']), (new, 'read', '6.0.65', summary['package'], summary['installed65'])):
        need(type(raw.get('schema')) is int and raw['schema'] == 1 and raw.get('fixtureOnly') is True and raw.get('physicalUserInputVerified') is False and raw.get('ok') is True, 'actual installed fixture did not pass')
        need(raw.get('mode') == mode and raw.get('version') == version and raw.get('platform') == 'win32' and raw.get('arch') == 'x64', 'native version/platform/mode differs')
        need(raw.get('source') == binding and raw.get('execution') == execution and raw.get('package') == package_fact and raw.get('installed') == installed, 'native bytes/source binding differs')
        need(raw.get('identity') == {'version': version, 'platform': 'win32', 'arch': 'x64', 'test': True}, 'actual native preload identity differs')
        for name, key in (('executable', 'executableSha256'), ('asar', 'asarSha256'), ('nativeAddon', 'nativeAddonSha256')):
            observed = raw['installedObserved'][name]; blob(observed)
            need(SHA.fullmatch(installed.get(key, '')) and observed['sha256'] == installed[key], 'native installed bytes differ')
        process(raw['process']); need(raw.get('nativeExit') == {'code': 0, 'signal': None}, 'real successful installed exit missing')
        need(raw['startedAt'] <= raw['process']['observedAt'] < raw['completedAt'], 'native lifecycle chronology differs')
        blob(raw['workspaceClosed']); blob(raw['primaryClosed'])
    need(instance(old['process']['processIdentity']) != instance(new['process']['processIdentity']) and summary['installed56']['asarSha256'] != summary['installed65']['asarSha256'], 'actual package/process replacement missing')
    owner = old['account']['accountId']; need(type(owner) is int and owner > 1, 'actual owned fixture account missing')
    account(old['account'], owner); account(new['account'], owner); account(new['accountAfter'], owner)
    need(windows_path(old['directory']) == windows_path(new['directory']) == windows_path(ntpath.join(old['profileBase'], 'mouse-accounts', str(owner))) and windows_path(old['profileBase']) == windows_path(new['profileBase']), 'signed-in56 storage directory moved')
    need(old['selector']['accountId'] == new['selector']['accountId'] == owner and old['selector']['version'] in (1, 2, 3), 'real predecessor account selector missing')
    verify_avatar(new)
    for raw in (old, new):
        need(raw.get('vaultBefore') == {'configured': True, 'accountBound': True, 'accountId': owner, 'unlocked': False}, 'existing account vault did not start locked')
        for key in ('primaryBefore', 'primaryClosed'):
            blob(raw[key]); need(raw[key].get('format') == 1 and raw[key].get('accountId') == owner, 'real v1 account-bound vault required')
    registration = old['registration']; need(registration['accountId'] == owner and registration['originalExit'] == {'code': 0, 'signal': None} and registration['relaunchedQuitObserved'] is True, 'actual56 registration/relaunch incomplete')
    process(registration['original']); process(registration['relaunched'])
    need(len({instance(row['processIdentity']) for row in (registration['original'], registration['relaunched'], old['process'], new['process'])}) == 4, 'distinct56 registration/relaunch/seed and65 processes required')
    for key in ('before', 'after'):
        pages(old[key], origin)
    for key in ('cold', 'after'):
        pages(new[key], origin)
    need(old['before'] == old['after'] and new['cold'] == new['after'], 'password save/reveal replaced a live chat document')
    need(persisted_pages(old['after']) == persisted_pages(new['cold']), 'cold signed profile lost tabs, cookies or local data')
    need(all(a['targetId'] != b['targetId'] and a['timeOrigin'] != b['timeOrigin'] for a, b in zip(old['after'], new['cold'])), 'cold browser documents were not observed')
    need(old['roomsBefore'] == old['roomsAfter'] == new['coldRooms'] == new['roomsAfter'], 'signed profile rooms/layout changed')
    need(old['markerSha256'] == new['markerSha256'] and all(row['localSha256'] == old['markerSha256'] for row in old['after'] + new['cold']), 'owned persistent data marker differs')
    save_offer(old['saved'], locked=False, origin=origin, username='mouse665-upgrade-old')
    save_offer(new['savedWhileLocked'], locked=True, origin=origin, username='mouse665-upgrade-new')
    need(new['primaryBefore'] == old['primaryClosed'] == new['primaryAfterLockedSave'], 'encrypted legacy primary changed before explicit key')
    replacement = summary['replacement']; closed = {key: old['primaryClosed'][key] for key in ('size', 'sha256')}
    need(replacement['before'] == replacement['after'] == closed and replacement['accountId'] == owner and replacement['directory'] == old['directory'], 'closed v1 vault package-boundary proof differs')
    need(new['noAutomaticAuth'] == {'login': False, 'unlock': False, 'welcomeTargets': 0}, 'cold signed-in startup displayed authentication UI')
    denied, reconnected = summary['coldNetworkDeniedAt'], new['networkEnabled']
    need(old['completedAt'] <= replacement['at'] <= denied <= new['startedAt'] <= new['coldAt'] <= reconnected['at'] < new['completedAt'], 'cold network-independent owner chronology differs')
    need(reconnected['deny'] is False and new['controls'] == [reconnected] and old['controls'] == [], 'unexpected fixture network control sequence')
    controls = fixture.get('controls', [])
    need(len(controls) == 2 and controls[0]['deny'] is True and controls[1]['deny'] is False and controls[0]['at'] <= denied and new['coldAt'] <= controls[1]['at'] <= reconnected['at'], 'server did not deny networking throughout cold local startup')
    requests = fixture.get('requests', [])
    need(any(row['method'] == 'POST' and row['pathname'] == '/v1/accounts/register' and row['status'] == 200 for row in requests), 'real predecessor signed registration absent')
    need(all(row.get('denied') is True and row.get('status') == 503 for row in requests if controls[0]['at'] <= row['at'] < controls[1]['at']), 'cold startup received successful network authentication')
    blob(new['pending']); need(new['pending'].get('plaintextPresent') is False, 'OS-encrypted locked save evidence missing')
    reveals = new.get('reveal', [])
    need(new.get('singleExplicitUnlock') is True and len(reveals) == 3, 'single explicit key/repeated protected view proof missing')
    need([row['username'] for row in reveals] == ['mouse665-upgrade-old', 'mouse665-upgrade-new', 'mouse665-upgrade-old'], 'both old and new entries must be read')
    need(all(row.get('authorized') is True for row in reveals), 'each protected view requires its own acknowledged session grant')
    need(reveals[0]['entryId'] == reveals[2]['entryId'] != reveals[1]['entryId'] and all(row.get('matches') is True and row.get('length', 0) >= 15 for row in reveals), 'old/new exact encrypted secrets or repeated reveal failed')
    blob(new['primaryAfterExplicitKey']); need(new['primaryAfterExplicitKey']['sha256'] != new['primaryBefore']['sha256'], 'explicit key did not merge the pending entry')
    need(fixture['startedAt'] <= old['startedAt'] and fixture['completedAt'] >= new['completedAt'] and summary['completedAt'] >= fixture['completedAt'], 'one actual identity service must cover the whole transition')
    appearance_upgrade.verify_pair(old, new, 'signed-account')
    return True


def verify(output, package, tree, binding, execution):
    output, package, tree = Path(output), Path(package), Path(tree)
    summary, old, new, fixture = (read(output / name) for name in (SUMMARY, 'account-upgrade56.json', 'account-upgrade65.json', 'owner-fixture.json'))
    need(summary['package'] == file_identity(package) and summary['sourceFileHashes'] == source_hashes(tree), 'candidate or source bytes differ from signed migration')
    need(summary.get('artifacts') == inventory(output), 'archived signed migration bytes differ')
    required = {'account-upgrade56.json', 'account-upgrade65.json', 'owner-fixture.json', 'owner-fixture.log', 'account-upgrade56.log', 'account-upgrade65.log',
                'account-upgrade56-register-app.log', 'account-upgrade56-signed-write-app.log', 'account-upgrade65-signed-read-app.log',
                'account-upgrade56-install.log', 'account-upgrade65-install.log', 'package-inspection.json'}
    required.update('account-upgrade' + version.rsplit('.', 1)[-1] + '-' + label + '-' + kind + '.json'
                    for version, label in PHASES for kind in ('entry', 'observed', 'termination'))
    need(set(summary['artifacts']) == required, 'exact sanitized signed migration artifact set required')
    for name in ('account-upgrade56-signed-write-app.log', 'account-upgrade65-signed-read-app.log'):
        text = (output / name).read_text(encoding='utf-8', errors='replace')
        need('MOUSE_EXIT_SAVED' in text and 'MOUSE_APP_QUIT' in text, 'real native lifecycle markers missing')
        if name == 'account-upgrade65-signed-read-app.log':
            verify_avatar_log(text, new['process']['pid'])
    verify_facts(summary, old, new, fixture, binding, execution)
    verify_kernel_records(output, summary, old, new, binding, execution)
    spec = importlib.util.spec_from_file_location('mouse665_windows_signed_package', tree / 'tools/mouse665-windows-common.py')
    common = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(common)
    inspected = read(output / 'package-inspection.json')
    need(inspected.get('pass') is True and inspected.get('version') == '6.0.65' and inspected.get('platform') == 'win32'
         and inspected.get('retiredDesktopPortRuntimeAbsent') is True
         and inspected.get('sourceFileHashes') == {name.removeprefix('desktop/'): digest(tree / name) for name in common.packaged_source_files(tree)}
         and inspected.get('generatedPagePreload') == common.generated_preload_identity(tree), 'signed migration installed runtime/source inspection differs')
    need(inspected.get('installedAsar', {}).get('sha256') == summary['installed65']['asarSha256']
         and inspected.get('nativeAddon', {}).get('sha256') == summary['installed65']['nativeAddonSha256'],
         'signed migration ASAR/native addon differs from its installed byte observations')
    for name, installed, raw in (('oldInstallation', summary['installed56'], old), ('newInstallation', summary['installed65'], new)):
        receipt = summary.get(name, {})
        need(type(receipt.get('pid')) is int and receipt['pid'] > 0 and type(receipt.get('exitCode')) is int and receipt['exitCode'] == 0
             and receipt.get('peMachine') == '0x8664' and receipt.get('unicodeAndSpaces') is True
             and windows_path(receipt.get('executable')) == windows_path(raw['process']['executable'])
             and receipt.get('executableSha256') == installed['executableSha256']
             and receipt.get('log') == ('account-upgrade56-install.log' if name == 'oldInstallation' else 'account-upgrade65-install.log')
             and type(receipt.get('elapsedMs')) is int and 0 <= receipt['elapsedMs'] <= 240000,
             'actual bounded NSIS installation does not bind its installed executable')
    need(summary.get('artifacts') == inventory(output), 'signed migration verification changed raw evidence')
    return summary


def verify_kernel_records(output, summary, old, new, binding, execution):
    """Read original kernel handle observations, independent of CDP claims."""
    output = Path(output)
    rows = [old['registration']['original'], old['registration']['relaunched'], old['process'], new['process']]
    previous_end, seen, owner_sid, executable = None, set(), None, None
    sentinel = summary.get('ownerSentinel')
    need(type(sentinel) is dict and set(sentinel) == {'name', 'sha256'}
         and sentinel['name'] == 'mouse637-update-owner.txt' and SHA.fullmatch(sentinel.get('sha256', '')),
         'exact signed migration process ownership sentinel required')
    for (version, label), fact in zip(PHASES, rows):
        process(fact)
        name = 'account-upgrade' + version.rsplit('.', 1)[-1] + '-' + label
        entry_file = output / (name + '-entry.json')
        entry, observed, ended = (read(output / (name + '-' + kind + '.json')) for kind in ('entry', 'observed', 'termination'))
        raw = old if version == '6.0.56' else new
        need(observed == fact and type(entry.get('schema')) is int and entry['schema'] == 1
             and entry.get('version') == version and entry.get('mode') == raw['mode'] and entry.get('label') == label
             and type(entry.get('pid')) is int and entry['pid'] == fact['pid']
             and entry.get('source') == binding and entry.get('execution') == execution
             and entry.get('package') == raw['package'] and entry.get('installed') == raw['installed']
             and windows_path(entry.get('executable')) == windows_path(fact['executable'])
             and windows_path(entry.get('profile')) == windows_path(fact['profile']) == windows_path(raw['profileBase'])
             and digest(entry_file) == fact['entrySha256'] and fact['sentinelSha256'] == sentinel['sha256'],
             'signed migration entry or externally observed kernel identity differs from the exact application phase')
        current = instance(fact['processIdentity'])
        need(current not in seen, 'signed migration reused an original native process instance')
        seen.add(current)
        if owner_sid is None:
            owner_sid, executable = current[2], windows_path(fact['executable'])
        need(current[2] == owner_sid and windows_path(fact['executable']) == executable,
             'signed migration changed the owned Windows user or executable location')
        need(ended.get('source') == PROCESS_SOURCE and ended.get('ownerScope') == OWNER_SCOPE
             and ended.get('label') == label and type(ended.get('pid')) is int and ended['pid'] == current[0]
             and ended.get('processIdentity') == fact['processIdentity'] and ended.get('entrySha256') == fact['entrySha256']
             and ended.get('sentinelSha256') == sentinel['sha256']
             and windows_path(ended.get('profile')) == windows_path(fact['profile'])
             and windows_path(ended.get('executable')) == executable
             and ended.get('handleHeld') is True and ended.get('observed') is True
             and type(ended.get('exitCode')) is int and ended['exitCode'] == 0 and ended.get('terminationUsed') is False,
             'signed migration did not finish on its original held Windows process object')
        need(type(entry.get('requestedAt')) is int and type(ended.get('observedAt')) is int
             and raw['startedAt'] <= entry['requestedAt'] <= fact['observedAt'] <= ended['observedAt'] <= raw['completedAt']
             and (previous_end is None or previous_end <= entry['requestedAt']),
             'signed migration process lifecycles overlap or omit the original kernel termination')
        previous_end = ended['observedAt']
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output'); parser.add_argument('--package', required=True)
    parser.add_argument('--source-tree', default=str(Path(__file__).resolve().parents[1]))
    parser.add_argument('--source', required=True); parser.add_argument('--run', required=True); parser.add_argument('--attempt', required=True)
    parser.add_argument('--execution-source'); parser.add_argument('--execution-run'); parser.add_argument('--execution-attempt')
    args = parser.parse_args()
    binding = {'sha': args.source, 'runId': str(args.run), 'attempt': str(args.attempt)}
    execution = {'sha': args.execution_source or args.source, 'runId': str(args.execution_run or args.run), 'attempt': str(args.execution_attempt or args.attempt)}
    verify(args.output, args.package, args.source_tree, binding, execution)
    print('MOUSE_665_WINDOWS_SIGNED_ACCOUNT_UPGRADE_EVIDENCE_PASS')


if __name__ == '__main__':
    main()
