#!/usr/bin/env python3
"""Independent reader for actual signed-in65 -> 66 account/v1-vault evidence."""
from __future__ import annotations
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import re

SUMMARY = 'account666-upgrade.json'
PACKAGE = 'Mouse-Browser-6.0.66-mac-arm64.dmg'
BASELINE = {'name': 'Mouse-Browser-6.0.65-mac-arm64.dmg', 'tag': 'quadro-macos-v6.0.65-arm64', 'size': 135941254,
            'sha256': '794c79a5598dd57498999b792a2a481df50eef53640aaf52e27831d25abb3366',
            'source': '765d3559bb87c34a2361830540ea8ae70b2fb8f1'}
SOURCES = ('tools/mouse666-account-upgrade.cjs', 'tools/mouse666-account-upgrade.py', 'tools/mouse666-account-upgrade-evidence.py',
           'tools/mouse665-startup-observer.swift',
           'tools/mouse666-keychain-consent.swift', 'tools/mouse666-keychain-consent.py', 'tools/mouse666-keychain-consent.cjs',
           'tools/mouse666-keychain-consent-evidence.py', 'tools/test_mouse666_keychain_consent.py',
           'tools/mouse666-keychain-consent.test.cjs',
           'tools/mouse666-account-upgrade.test.cjs', 'tools/test_mouse666_account_upgrade_evidence.py', 'tools/test_mouse666_account_upgrade.py',
           'tools/mouse665-owner-fixture.cjs', 'tools/mouse665-owner-native.py', 'tools/mouse665-macos-native.py',
           'tools/mouse665-macos-core.py', 'tools/mouse665-process-observation.py',
           'desktop/mouse-preload.cjs', 'desktop/mouse/browser.js', 'desktop/mouse-shell.cjs',
           'desktop/mouse666-build.cjs', '.github/workflows/mouse-macos-ui66.yml', 'tools/mouse666-upgrade.py', 'tools/mouse666-update-button.py',
           'tools/mouse-637-test-keychain.py', 'tools/mouse-637-update-window.py',
           'desktop/mouse-account-client.cjs', 'desktop/mouse-profile-context.cjs', 'desktop/mouse-main.cjs',
           'desktop/mouse-password-vault.cjs', 'desktop/mouse-password-manager.cjs', 'desktop/mouse-password-device-store.cjs',
           'desktop/mouse-password-account.cjs', 'desktop/mouse/passwords-ui.js',
           'services/mouse-identity/service.cjs', 'services/mouse-identity/http.cjs')
SHA = re.compile(r'[a-f0-9]{64}')
_consent_spec = importlib.util.spec_from_file_location('mouse665_consent_evidence', Path(__file__).with_name('mouse666-keychain-consent-evidence.py'))
CONSENT = importlib.util.module_from_spec(_consent_spec)
_consent_spec.loader.exec_module(CONSENT)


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
    return json.loads(file.read_text(encoding='utf-8'), object_pairs_hook=unique,
                      parse_constant=lambda _: need(False, 'non-finite evidence number'))


def file_identity(file):
    file = Path(file)
    need(file.is_file() and not file.is_symlink(), 'ordinary artifact required')
    return {'name': file.name, 'size': file.stat().st_size, 'sha256': digest(file)}


def source_hashes(tree):
    return {name: digest(Path(tree) / name) for name in SOURCES}


def inventory(output):
    root = Path(output)
    files = sorted(file for file in root.iterdir() if file.name != SUMMARY)
    need(len(files) <= 24, 'unexpected signed upgrade artifact count')
    need(all(file.is_file() and not file.is_symlink() for file in files), 'only flat ordinary sanitized evidence may be archived')
    need(sum(file.stat().st_size for file in files) <= 32 * 1024**2, 'signed upgrade archive exceeds its bound')
    need(all(not re.search(r'private|descriptor|session|\.enc|\.sqlite|\.db', file.name, re.I) for file in files), 'private fixture data must never enter the archive')
    return {file.name: {'size': file.stat().st_size, 'sha256': digest(file)} for file in files}


def identity(value):
    need(isinstance(value, dict) and set(value) == {'name', 'size', 'sha256'}, 'exact package identity required')
    need(isinstance(value['name'], str) and type(value['size']) is int and 50 * 1024**2 <= value['size'] <= 512 * 1024**2 and SHA.fullmatch(value['sha256'] or ''), 'invalid package identity')


def blob(value):
    need(isinstance(value, dict) and type(value.get('size')) is int and value['size'] > 0 and SHA.fullmatch(value.get('sha256', '')), 'actual byte identity required')


def process(value):
    need(isinstance(value, dict) and type(value.get('pid')) is int and value['pid'] > 0 and type(value.get('parentPid')) is int and value['parentPid'] > 0, 'actual native process identity required')
    need(isinstance(value.get('executable'), str) and value['executable'].endswith('/Applications/Mouse Browser.app/Contents/MacOS/Mouse Browser'), 'owned installed executable required')
    match = re.fullmatch(r'([0-9]+)\s+([0-9]+)\s+(.+)', value.get('raw', ''))
    need(match and int(match[1]) == value['pid'] and int(match[2]) == value['parentPid'] and match[3] == value['executable'], 'raw ps PID/parent/executable mismatch')
    need(type(value.get('observedAt')) is int and value['observedAt'] > 0, 'native observation time missing')


def account(value, owner):
    need(value == {'phase': 'authenticated', 'accountId': owner, 'recoveryPending': False, 'busy': False}, 'local account ownership was lost or changed')


def pages(value, origin):
    need(isinstance(value, list) and len(value) == 4, 'exactly four retained chat documents required')
    need(len({row['id'] for row in value}) == 4 and len({row['targetId'] for row in value}) == 4, 'four distinct native tabs/targets required')
    for i, row in enumerate(value):
        need(isinstance(row['id'], str) and row['id'] and isinstance(row['targetId'], str) and row['targetId'], 'native document identifiers missing')
        need(row['url'] == origin + '/fixture/chat?i=' + str(i) and type(row['timeOrigin']) in (int, float) and row['timeOrigin'] > 0, 'committed owned chat document required')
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


AVATAR_CONTROLS = {
    'settings': '#settings-button', 'accountPage': '#settings-profile-open',
    'guestPicker': '#mouse-account-choose-mouse', 'editProfile': '#mouse-account-edit-profile',
    'profilePicker': '#settings-profile-mouse-choose',
    'skip': '#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="cancel"]',
    'choose': '#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="choose"]',
    'closeSettings': '#settings-dialog .settings-close'}
PRESET = re.compile(r'mouse-[mf][0-9]{2}-[a-z]+')


def avatar_initialization(row, *, version, pid, started, completed, log_name):
    need(type(row.get('schema')) is int and row.get('schema') == 2 and row.get('version') == version and type(row.get('pid')) is int and row.get('pid') == pid
         and row.get('method') == 'owned loopback CDP visible profile initialization', 'versioned owned avatar initialization required')
    for key in ('startedAt', 'deadlineAt', 'completedAt'):
        need(type(row.get(key)) is int, 'avatar initialization time missing')
    need(started <= row['startedAt'] <= row['completedAt'] < completed
         and row['deadlineAt'] == row['startedAt'] + 20000 and row['completedAt'] < row['deadlineAt']
         and row.get('complete') is True, 'avatar initialization exceeded its original deadline')
    initial, after = row['initial'], row['after']
    need(row.get('lastObserved') == after, 'final avatar readback differs')
    need(isinstance(row.get('inputs'), list) and len(row['inputs']) <= 7, 'bounded deliberate avatar inputs required')
    observations = [initial, after, row['lastObserved']] + [row[key] for key in ('before', 'selected') if key in row] + [item['before'] for item in row['inputs']]
    def closed(value):
        return value['picker']['open'] is False and value['picker']['modal'] is False and value['ui']['avatarRendererOpen'] is False
    def settings_closed(value):
        return value['ui']['settingsOpen'] is False and value['ui']['settingsRendererOpen'] is False and value['ui']['settingsModal'] is False
    def ready(value):
        return value['ui']['readyState'] == 'complete' and value['ui']['mouseReady'] is True and value['ui']['otherModalCount'] == 0
    for value in observations:
        profile, picker, ui = value['profile'], value['picker'], value['ui']
        need(set(profile) == {'avatarChoicePending', 'avatarPresent', 'avatarPresetId', 'avatarSha256', 'preservedSha256'}, 'bounded avatar profile observation required')
        need(type(profile['avatarChoicePending']) is bool and type(profile['avatarPresent']) is bool
             and SHA.fullmatch(profile.get('preservedSha256', '')), 'avatar profile state or unrelated-field hash missing')
        need(profile['avatarPresetId'] is None or isinstance(profile['avatarPresetId'], str) and PRESET.fullmatch(profile['avatarPresetId']), 'avatar preset identity malformed')
        need(isinstance(profile['avatarSha256'], str) and SHA.fullmatch(profile['avatarSha256']) if profile['avatarPresent']
             else profile['avatarSha256'] is None and profile['avatarPresetId'] is None, 'avatar bytes observation differs')
        need(profile['preservedSha256'] == initial['profile']['preservedSha256'], 'unrelated profile fields changed during initialization')
        need(set(picker) == {'present', 'open', 'modal', 'cancelReady'} and all(type(v) is bool for v in picker.values()) and picker['present'], 'actual avatar picker state missing')
        need(type(ui.get('documentTimeOrigin')) in (int, float) and ui['documentTimeOrigin'] > 0
             and ui['documentTimeOrigin'] == initial['ui']['documentTimeOrigin'], 'avatar initialization changed its live shell')
        need(ui.get('readyState') in ('loading', 'interactive', 'complete'), 'avatar document state missing')
        for key in ('mouseReady', 'avatarRendererOpen', 'settingsRendererOpen', 'settingsOpen', 'settingsModal'):
            need(type(ui.get(key)) is bool, 'avatar UI state missing: ' + key)
        need(type(ui.get('otherModalCount')) is int and 0 <= ui['otherModalCount'] <= 16, 'bounded modal observation required')
        need(set(ui.get('controls', {})) == set(AVATAR_CONTROLS) and all(type(v) is bool for v in ui['controls'].values()), 'exact visible control observations required')
        candidate = ui.get('candidate')
        if candidate is not None:
            need(set(candidate) == {'presetId', 'rarity', 'unlocked'} and PRESET.fullmatch(candidate.get('presetId', ''))
                 and candidate['rarity'] == 'common' and candidate['unlocked'] is True, 'only a visible common unlocked preset is allowed')
        need(ui.get('selectedPresetId') is None or isinstance(ui['selectedPresetId'], str) and PRESET.fullmatch(ui['selectedPresetId']), 'selected preset observation malformed')
    need(ready(after) and closed(after) and settings_closed(after) and after['profile']['avatarChoicePending'] is False, 'pending or open avatar UI cannot complete initialization')
    path = row.get('path')
    if path == 'already-initialized':
        steps = []
        need(initial['profile']['avatarChoicePending'] is False and after['profile'] == initial['profile']
             and closed(initial) and settings_closed(initial), 'an existing avatar or editor must remain untouched')
    else:
        before = row['before']
        need(initial['profile']['avatarChoicePending'] is True and initial['profile']['avatarPresent'] is False
             and before['profile'] == initial['profile'] and ready(before) and settings_closed(before), 'pending first choice must be observed in the ready owned document')
        if path == 'first-run-skip':
            steps = ['skip']
            need(before['picker']['open'] and before['picker']['modal'] and before['picker']['cancelReady'] and before['ui']['avatarRendererOpen'], 'Skip requires the existing visible automatic offer')
            need(after['profile'] == {**initial['profile'], 'avatarChoicePending': False}, 'Skip changed more than the choice flag')
        else:
            need(path == 'settings-common-avatar' and version == '6.0.65', 'manual initialization is restricted to the immutable predecessor')
            startup = row.get('startup', {})
            need(startup == before.get('startup') and type(startup.get('schema')) is int and startup.get('schema') == 1
                 and type(startup.get('pid')) is int and startup.get('pid') == pid and startup.get('logName') == log_name
                 and startup.get('originalFrame') is True and startup.get('rejectedBeforeReady') is True, 'original owned predecessor startup refusal missing')
            need(type(startup.get('prefixBytes')) is int and 0 < startup['prefixBytes'] <= 65536 and SHA.fullmatch(startup.get('prefixSha256', ''))
                 and type(startup.get('rejectionLine')) is int and type(startup.get('readyLine')) is int
                 and 0 < startup['rejectionLine'] < startup['readyLine'] <= 65536, 'bounded original predecessor startup prefix missing')
            need(closed(before) and before['ui']['controls']['settings'], 'manual path must start from a closed pending picker and visible Settings')
            route = row.get('accountRoute'); need(route in ('guest', 'signed'), 'actual account UI route missing')
            steps = ['settings', 'accountPage'] + (['guestPicker'] if route == 'guest' else ['editProfile', 'profilePicker']) + ['preset', 'choose', 'closeSettings']
            preset = row.get('selectedPresetId', '')
            need(PRESET.fullmatch(preset) and after['profile']['avatarPresent'] is True and after['profile']['avatarPresetId'] == preset
                 and row['selected']['profile'] == after['profile'], 'the explicit selected avatar was not persisted')
    need([item.get('step') for item in row['inputs']] == steps and row.get('performed') is bool(steps), 'missing, extra, or reordered avatar inputs')
    previous = row['startedAt']
    for item in row['inputs']:
        need(set(item) == {'step', 'selector', 'before', 'source', 'postedAt', 'completedAt', 'events'}, 'exact trusted avatar input receipt required')
        step, before = item['step'], item['before']; ui = before['ui']
        selector = '#mouse-avatar-grid .avatar-picker-item[data-preset-id="' + row['selectedPresetId'] + '"]' if step == 'preset' else AVATAR_CONTROLS[step]
        need(item['selector'] == selector and item['source'] == 'CDP Input.dispatchMouseEvent'
             and item['events'] == [{'type': 'click', 'trusted': True, 'selector': selector}]
             and item['events'][0].get('trusted') is True, 'exact single trusted avatar click required')
        need(type(item['postedAt']) is int and type(item['completedAt']) is int
             and previous <= item['postedAt'] <= item['completedAt'] <= row['completedAt'] < row['deadlineAt'], 'avatar input chronology or deadline differs')
        previous = item['completedAt']; need(ready(before), 'avatar input was posted before complete document readiness')
        need(before['profile'] == (after['profile'] if step == 'closeSettings' else initial['profile']), 'profile changed before its explicit choice')
        if step == 'preset':
            need(before['picker']['open'] and before['picker']['modal'] and ui['avatarRendererOpen']
                 and ui['candidate'] == {'presetId': row['selectedPresetId'], 'rarity': 'common', 'unlocked': True}, 'preset click lacked the observed common unlocked card')
        else:
            need(ui['controls'][step] is True, 'avatar click lacked its actual visible enabled target')
            if step in ('skip', 'choose'):
                need(before['picker']['open'] and before['picker']['modal'] and ui['avatarRendererOpen'], 'choice click lacked the live avatar modal')
                if step == 'choose':
                    need(ui['selectedPresetId'] == row['selectedPresetId'], 'Choose did not target the explicitly selected preset')
            else:
                need(closed(before), 'Settings input cannot pass through an avatar modal')
                if step == 'settings':
                    need(settings_closed(before), 'Settings path opened twice')
                else:
                    need(ui['settingsOpen'] and ui['settingsRendererOpen'] and not ui['settingsModal'], 'Settings control lacks its visible sidebar')
            if step == 'guestPicker':
                need(ui['controls']['editProfile'] is False, 'guest and signed account routes overlap')
            if step == 'editProfile':
                need(ui['controls']['guestPicker'] is False, 'guest and signed account routes overlap')
    return True


def verify_avatar_startup_log(row, output):
    if row['path'] != 'settings-common-avatar':
        return
    startup = row['startup']; data = (Path(output) / startup['logName']).read_bytes(); prefix = data[:startup['prefixBytes']]
    need(len(prefix) == startup['prefixBytes'] and prefix.endswith(b'\n') and hashlib.sha256(prefix).hexdigest() == startup['prefixSha256'], 'original predecessor startup prefix differs')
    lines = prefix.decode('utf-8').splitlines()
    exact = "Error occurred in handler for 'mouse:settings-overlay': Error: Settings document is navigating"
    rejection = lines.index(exact) + 1 if exact in lines else 0
    ready = lines.index('MOUSE_READY 6.0.65') + 1 if 'MOUSE_READY 6.0.65' in lines else 0
    need(rejection == startup['rejectionLine'] and ready == startup['readyLine'] and 0 < rejection < ready
         and re.search(r'/Resources/app\.asar/mouse-settings-overlay\.cjs:44:28\)', lines[rejection]), 'published65 rejection/frame/readiness order differs')


def verify_facts(summary, old, new, fixture, binding, execution):
    for expected in (binding, execution):
        need(set(expected) == {'sha', 'runId', 'attempt'} and re.fullmatch(r'[a-f0-9]{40}', expected.get('sha', ''))
             and re.fullmatch(r'[1-9][0-9]*', str(expected.get('runId', ''))) and re.fullmatch(r'[1-9][0-9]*', str(expected.get('attempt', ''))), 'exact source/run/attempt required')
    for row in (summary, old, new, fixture):
        no_secrets(row)
    need(summary.get('schema') == 1 and summary.get('version') == '6.0.66' and summary.get('passed') is True and summary.get('actualSignedIn65Upgrade') is True, 'signed upgrade summary did not pass')
    need(summary.get('fixtureOnly') is True and summary.get('physicalUserDeviceVerified') is False, 'fixture scope must remain explicit')
    need(summary.get('source') == binding and summary.get('execution') == execution, 'source/execution binding differs')
    identity(summary['package']); need(summary['package']['name'] == PACKAGE and summary.get('baseline') == BASELINE, 'package or immutable65 predecessor differs')
    old_package = {key: BASELINE[key] for key in ('name', 'size', 'sha256')}
    origin = fixture.get('origin', '')
    need(re.fullmatch(r'http://127\.0\.0\.1:[1-9][0-9]{0,4}', origin), 'owned loopback identity origin required')
    need(fixture.get('schema') == 1 and fixture.get('version') == '6.0.65' and fixture.get('fixtureOnly') is True and fixture.get('completed') is True
         and type(fixture.get('persistentDeviceSessions')) is int and fixture['persistentDeviceSessions'] == 1, 'actual identity fixture incomplete')
    need(SHA.fullmatch(fixture.get('issuerSha256', '')) and fixture.get('activeSessions', 0) > 0, 'signed-in device session not retained')
    for raw, mode, version, package_fact, installed in ((old, 'write', '6.0.65', old_package, summary['installed65']), (new, 'read', '6.0.66', summary['package'], summary['installed66'])):
        need(raw.get('schema') == 1 and raw.get('fixtureOnly') is True and raw.get('physicalUserInputVerified') is False and raw.get('ok') is True, 'actual installed fixture did not pass')
        need(raw.get('mode') == mode and raw.get('version') == version and raw.get('platform') == 'darwin' and raw.get('arch') == 'arm64', 'native version/platform/mode differs')
        need(raw.get('source') == binding and raw.get('execution') == execution and raw.get('package') == package_fact and raw.get('installed') == installed, 'native bytes/source binding differs')
        need(raw.get('identity') == {'version': version, 'platform': 'darwin', 'arch': 'arm64', 'test': True}, 'actual native preload identity differs')
        for name, key in (('executable', 'executableSha256'), ('asar', 'asarSha256'), ('nativeAddon', 'nativeAddonSha256')):
            observed = raw['installedObserved'][name]; blob(observed)
            need(SHA.fullmatch(installed.get(key, '')) and observed['sha256'] == installed[key], 'native installed bytes differ')
        process(raw['process']); need(type(raw.get('nativeExit', {}).get('code')) is int and raw.get('nativeExit') == {'code': 0, 'signal': None}, 'real successful installed exit missing')
        need(raw['startedAt'] <= raw['process']['observedAt'] < raw['completedAt'], 'native lifecycle chronology differs')
        blob(raw['workspaceClosed']); blob(raw['primaryClosed'])
    need(old['process']['pid'] != new['process']['pid'] and summary['installed65']['asarSha256'] != summary['installed66']['asarSha256'], 'actual package/process replacement missing')
    owner = old['account']['accountId']; need(type(owner) is int and owner > 1, 'actual owned fixture account missing')
    account(old['account'], owner); account(new['account'], owner); account(new['accountAfter'], owner)
    need(old['directory'] == new['directory'] == old['profileBase'] == new['profileBase']
         and Path(old['directory']).is_absolute() and Path(old['directory']).name == 'Profile', 'signed-in65 base storage moved')
    registration = old['registration']
    expected_selector = {'v': 5, 'accountId': owner, 'guestIsolated': True, 'guestGeneration': None,
                         'bindings': [{'accountId': owner, 'storage': 'base'}], 'selectedStorage': 'base'}
    for selection in (old['selector'], new['selector'], registration['binding']):
        need(selection == expected_selector and selection['guestIsolated'] is True
             and type(selection['v']) is type(selection['accountId']) is type(selection['bindings'][0]['accountId']) is int,
             'signed predecessor v5 ownership or selected storage differs')
    for raw in (old, new):
        need(raw.get('vaultBefore') == {'configured': True, 'accountBound': True, 'accountId': owner, 'unlocked': False}, 'existing account vault did not start locked')
        for key in ('primaryBefore', 'primaryClosed'):
            blob(raw[key]); need(raw[key].get('format') == 1 and raw[key].get('accountId') == owner, 'real v1 account-bound vault required')
    need(registration['accountId'] == owner and type(registration.get('originalExit', {}).get('code')) is int and registration['originalExit'] == {'code': 0, 'signal': None} and registration['relaunchedQuitObserved'] is True, 'actual65 registration/relaunch incomplete')
    process(registration['original']); process(registration['relaunched'])
    need(registration['guest']['phase'] == 'guest' and registration['guest']['accountId'] is None
         and registration['samePid'] == registration['original']['pid'] and type(registration['samePid']) is int
         and type(registration['registeredAt']) is int and old['initialAvatars'][0]['completedAt'] <= registration['registeredAt']
         <= registration['relaunched']['observedAt'] <= old['process']['observedAt']
         and type(registration['restartExit'].get('code')) is int and registration['restartExit'] == {'code': 0, 'signal': None},
         'installed65 sign-in did not preserve the original process until explicit restart')
    account(registration['authenticated'], owner); account(registration['reopened'], owner)
    for moment in ('before', 'after'):
        pages(registration[moment], origin)
    need(registration['before'] == registration['after'] and registration['workspace'] == registration['workspaceAfter'] == old['roomsBefore'],
         'sign-in replaced a live chat, draft or room')
    for i, (before, after) in enumerate(zip(registration['before'], old['before'])):
        need(before['draftSha256'] == hashlib.sha256(('owned-draft-' + str(i)).encode()).hexdigest()
             and all(before[key] == after[key] for key in ('id', 'url', 'cookieSha256', 'localSha256')),
             'owned draft or signed65 restart storage differed')
    need(len({registration['original']['pid'], registration['relaunched']['pid'], old['process']['pid'], new['process']['pid']}) == 4, 'distinct65 registration/relaunch/seed and66 processes required')
    for raw, expected in ((old, [(registration['original'], 'account-upgrade65-register-app.log'), (old['process'], 'account-upgrade65-signed-write-app.log')]),
                          (new, [(new['process'], 'account-upgrade66-signed-read-app.log')])):
        rows = raw.get('initialAvatars')
        need(isinstance(rows, list) and len(rows) == len(expected), 'every actual account process needs its versioned avatar initialization')
        for row, (owner_process, log_name) in zip(rows, expected):
            avatar_initialization(row, version=raw['version'], pid=owner_process['pid'], started=owner_process['observedAt'], completed=raw['completedAt'], log_name=log_name)

    need(old['initialAvatars'][0]['initial']['profile']['avatarChoicePending'] is True
         and old['initialAvatars'][0]['path'] != 'already-initialized', 'fresh predecessor registration requires a real initial avatar choice')
    need(old['initialAvatars'][0]['completedAt'] <= registration['relaunched']['observedAt']
         and new['initialAvatars'][0]['completedAt'] <= new['coldAt'], 'avatar initialization does not precede the dependent native lifecycle work')
    avatar_fields = ('avatarChoicePending', 'avatarPresent', 'avatarPresetId', 'avatarSha256')
    prior_avatar, cold_avatar = old['initialAvatars'][-1]['after']['profile'], new['initialAvatars'][0]['initial']['profile']
    need(all(prior_avatar[key] == cold_avatar[key] for key in avatar_fields), 'cold successor lost the initialized predecessor avatar choice')
    if old['initialAvatars'][0]['after']['profile']['avatarPresent']:
        chosen, signed_avatar = old['initialAvatars'][0]['after']['profile'], old['initialAvatars'][1]['initial']['profile']
        need(all(chosen[key] == signed_avatar[key] for key in avatar_fields), 'registration lost its explicit local avatar choice')
    scope, exits, keychain = summary.get('keychainScope', {}), summary.get('keychainNativeExit', {}), summary.get('keychain', {})
    need(scope.get('enabled') is True and scope.get('boundary') == 'before actual65 registration through actual66 signed read and native exit'
         and scope.get('oldWriteInsideScope') is True and scope.get('newReadBeforeRestore') is True,
         'one native keychain must cover the whole signed65 to66 transition')
    need(type(scope.get('startedAt')) is int and type(scope.get('nativeExitedAt')) is int
         and scope['startedAt'] <= old['startedAt'] < new['completedAt'] <= scope['nativeExitedAt'] <= summary['completedAt'],
         'keychain scope does not enclose the actual native lifecycles')
    need(exits == {'rawLifecycleVerified': True, 'fourDistinctNativeProcessesVerified': True,
                   'pids': [registration['original']['pid'], registration['relaunched']['pid'], old['process']['pid'], new['process']['pid']],
                   'ownedBundleEmpty': True, 'confirmedBeforeRestore': True}, 'native keychain exit proof differs from the raw installed receipts')
    for key in ('testOnly', 'originalSelectionStoredInMemoryOnly', 'activated', 'scenarioSucceeded', 'restored',
                'ownedProcessesExitedBeforeRestore', 'ownedKeychainRemoved', 'restoredAfterRemoval', 'cleanupSucceeded', 'ok'):
        need(keychain.get(key) is True, 'native keychain scope or restoration incomplete: ' + key)
    need(keychain.get('schema') == 1 and keychain.get('loginKeychainModified') is False and keychain.get('isolatedSearchCount') == 1
         and type(keychain.get('originalSearchCount')) is int and 0 <= keychain['originalSearchCount'] <= 64
         and SHA.fullmatch(keychain.get('originalSelectionSHA256', ''))
         and keychain.get('cleanupErrors') == [] and keychain.get('cleanupDiagnostics') == [], 'native keychain isolation facts differ')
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
    predecessor_exit = summary.get('predecessorExitBeforeReplacement', {})
    need(set(predecessor_exit) == {'pid', 'ownedBundleEmpty', 'observedAt'} and predecessor_exit.get('pid') == old['process']['pid']
         and predecessor_exit.get('ownedBundleEmpty') is True and type(predecessor_exit.get('observedAt')) is int
         and old['completedAt'] <= predecessor_exit['observedAt'] <= replacement['at'], 'old app/helpers were not verified absent before bundle rename')
    need(new['noAutomaticAuth'] == {'login': False, 'unlock': False, 'welcomeTargets': 0}, 'cold signed-in startup displayed authentication UI')
    denied, reconnected = summary['coldNetworkDeniedAt'], new['networkEnabled']
    need(old['completedAt'] <= replacement['at'] <= denied <= new['startedAt'] <= new['coldAt'] <= reconnected['at'] < new['completedAt'], 'cold network-independent owner chronology differs')
    need(reconnected['deny'] is False and new['controls'] == [reconnected] and old['controls'] == [], 'unexpected fixture network control sequence')
    controls = fixture.get('controls', [])
    need(len(controls) == 2 and controls[0]['deny'] is True and controls[1]['deny'] is False and controls[0]['at'] <= denied and new['coldAt'] <= controls[1]['at'] <= reconnected['at'], 'server did not deny networking throughout cold local startup')
    requests = fixture.get('requests', [])
    need(any(row['method'] == 'POST' and row['pathname'] == '/v1/accounts/register' and row['status'] == 200
             and row['at'] >= old['initialAvatars'][0]['completedAt'] for row in requests), 'real predecessor signed registration absent or before avatar initialization')
    need(all(row.get('denied') is True and row.get('status') == 503 for row in requests if controls[0]['at'] <= row['at'] < controls[1]['at']), 'cold startup received successful network authentication')
    blob(new['pending']); need(new['pending'].get('plaintextPresent') is False, 'OS-encrypted locked save evidence missing')
    reveals = new.get('reveal', [])
    need(new.get('singleExplicitUnlock') is True and len(reveals) == 3, 'single explicit key/repeated protected view proof missing')
    need([row['username'] for row in reveals] == ['mouse665-upgrade-old', 'mouse665-upgrade-new', 'mouse665-upgrade-old'], 'both old and new entries must be read')
    need(all(row.get('authorized') is True for row in reveals), 'each protected view requires its own acknowledged session grant')
    need(reveals[0]['entryId'] == reveals[2]['entryId'] != reveals[1]['entryId'] and all(row.get('matches') is True and row.get('length', 0) >= 15 for row in reveals), 'old/new exact encrypted secrets or repeated reveal failed')
    blob(new['primaryAfterExplicitKey']); need(new['primaryAfterExplicitKey']['sha256'] != new['primaryBefore']['sha256'], 'explicit key did not merge the pending entry')
    need(fixture['startedAt'] <= old['startedAt'] and fixture['completedAt'] >= new['completedAt'] and summary['completedAt'] >= fixture['completedAt'], 'one actual identity service must cover the whole transition')
    CONSENT.verify_facts(summary, old, new)
    return True


def verify(output, package, tree, binding, execution):
    output, package, tree = Path(output), Path(package), Path(tree)
    summary, old, new, fixture = (read(output / name) for name in (SUMMARY, 'account-upgrade65.json', 'account-upgrade66.json', 'owner-fixture.json'))
    need(summary['package'] == file_identity(package) and summary['sourceFileHashes'] == source_hashes(tree), 'candidate or source bytes differ from signed migration')
    need(summary.get('artifacts') == inventory(output), 'archived signed migration bytes differ')
    required = {'account-upgrade65.json', 'account-upgrade66.json', 'owner-fixture.json', 'owner-fixture.log', 'account-upgrade65.log', 'account-upgrade66.log',
                'account-upgrade65-register-app.log', 'account-upgrade65-restart-app.log', 'account-upgrade65-signed-write-app.log', 'account-upgrade66-signed-read-app.log', 'account-upgrade-keychain.json'}
    required.update({CONSENT.CREATE_RAW, CONSENT.RAW, CONSENT.EVENTS})
    closed = summary['keychain'].get('consentClosedAdmission', {})
    if closed.get('status') == 'authenticated':
        required.add(CONSENT.ADMIT_RAW)
    need(set(summary['artifacts']) == required, 'exact sanitized signed migration artifact set required')
    need(read(output / 'account-upgrade-keychain.json') == summary.get('keychain'), 'raw native keychain receipt differs from summary')
    creation = summary['keychain']['consentResourceCreation']
    need(creation == {'filename': CONSENT.CREATE_RAW, **summary['artifacts'][CONSENT.CREATE_RAW]}, 'raw private creation bytes differ')
    CONSENT.verify_creation(read(output / CONSENT.CREATE_RAW), summary['keychain']['ownedConsentResource'])
    if closed.get('status') == 'authenticated':
        auth = closed['authentication']
        need(auth['raw'] == {'filename': CONSENT.ADMIT_RAW, **summary['artifacts'][CONSENT.ADMIT_RAW]}
             and read(output / CONSENT.ADMIT_RAW) == auth['receipt'], 'raw closed authentication bytes differ')
    consent = new['keychainConsent']
    need(consent['raw'] == {'name': CONSENT.RAW, **summary['artifacts'][CONSENT.RAW]}
         and read(output / CONSENT.RAW) == consent['receipt'], 'raw actual OS consent bytes differ')
    need(consent['events'] == {'name': CONSENT.EVENTS, **summary['artifacts'][CONSENT.EVENTS]}, 'raw action ledger bytes differ')
    CONSENT.verify_ledger((output / CONSENT.EVENTS).read_bytes(), consent['receipt'])
    for name in ('account-upgrade65-register-app.log', 'account-upgrade65-restart-app.log', 'account-upgrade65-signed-write-app.log', 'account-upgrade66-signed-read-app.log'):
        text = (output / name).read_text(encoding='utf-8', errors='replace')
        need('MOUSE_EXIT_SAVED' in text and 'MOUSE_APP_QUIT' in text, 'real native lifecycle markers missing')
    verify_facts(summary, old, new, fixture, binding, execution)
    for raw in (old, new):
        for row in raw['initialAvatars']:
            verify_avatar_startup_log(row, output)
    return summary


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
    print('MOUSE_666_SIGNED_ACCOUNT_UPGRADE_EVIDENCE_PASS')


if __name__ == '__main__':
    main()
