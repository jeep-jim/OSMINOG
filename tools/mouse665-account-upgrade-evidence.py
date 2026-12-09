#!/usr/bin/env python3
"""Independent reader for actual signed-in64 -> 65 account/v1-vault evidence."""
from __future__ import annotations
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import re

SUMMARY = 'account665-upgrade.json'
PACKAGE = 'Mouse-Browser-6.0.65-mac-arm64.dmg'
BASELINE = {'name': 'Mouse-Browser-6.0.64-mac-arm64.dmg', 'tag': 'quadro-macos-v6.0.64-arm64', 'size': 134499671,
            'sha256': 'a6e4d55b554d78198421c3a6d5d17cd2c9574cdae2ee45bc927e10a6378dba3c',
            'source': 'e5c7d8a927fc320db8ff89d9599f438f136f3d23'}
SOURCES = ('tools/mouse665-account-upgrade.cjs', 'tools/mouse665-account-upgrade.py', 'tools/mouse665-account-upgrade-evidence.py',
           'tools/mouse665-startup-observer.swift',
           'tools/mouse665-keychain-consent.swift', 'tools/mouse665-keychain-consent.py', 'tools/mouse665-keychain-consent.cjs',
           'tools/mouse665-keychain-consent-evidence.py', 'tools/test_mouse665_keychain_consent.py',
           'tools/mouse665-keychain-consent.test.cjs',
           'tools/mouse665-account-upgrade.test.cjs', 'tools/test_mouse665_account_upgrade_evidence.py', 'tools/test_mouse665_account_upgrade.py',
           'tools/mouse665-owner-fixture.cjs', 'tools/mouse665-upgrade.py', 'tools/mouse665-update-button.py',
           'tools/mouse-637-test-keychain.py', 'tools/mouse-637-update-window.py',
           'desktop/mouse-account-client.cjs', 'desktop/mouse-profile-context.cjs', 'desktop/mouse-main.cjs',
           'desktop/mouse-password-vault.cjs', 'desktop/mouse-password-manager.cjs', 'desktop/mouse-password-device-store.cjs',
           'desktop/mouse-password-account.cjs', 'desktop/mouse/passwords-ui.js',
           'services/mouse-identity/service.cjs', 'services/mouse-identity/http.cjs')
SHA = re.compile(r'[a-f0-9]{64}')
_consent_spec = importlib.util.spec_from_file_location('mouse665_consent_evidence', Path(__file__).with_name('mouse665-keychain-consent-evidence.py'))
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


def verify_facts(summary, old, new, fixture, binding, execution):
    for expected in (binding, execution):
        need(set(expected) == {'sha', 'runId', 'attempt'} and re.fullmatch(r'[a-f0-9]{40}', expected.get('sha', ''))
             and re.fullmatch(r'[1-9][0-9]*', str(expected.get('runId', ''))) and re.fullmatch(r'[1-9][0-9]*', str(expected.get('attempt', ''))), 'exact source/run/attempt required')
    for row in (summary, old, new, fixture):
        no_secrets(row)
    need(summary.get('schema') == 1 and summary.get('version') == '6.0.65' and summary.get('passed') is True and summary.get('actualSignedIn64Upgrade') is True, 'signed upgrade summary did not pass')
    need(summary.get('fixtureOnly') is True and summary.get('physicalUserDeviceVerified') is False, 'fixture scope must remain explicit')
    need(summary.get('source') == binding and summary.get('execution') == execution, 'source/execution binding differs')
    identity(summary['package']); need(summary['package']['name'] == PACKAGE and summary.get('baseline') == BASELINE, 'package or immutable64 predecessor differs')
    old_package = {key: BASELINE[key] for key in ('name', 'size', 'sha256')}
    origin = fixture.get('origin', '')
    need(re.fullmatch(r'http://127\.0\.0\.1:[1-9][0-9]{0,4}', origin), 'owned loopback identity origin required')
    need(fixture.get('schema') == 1 and fixture.get('version') == '6.0.65' and fixture.get('fixtureOnly') is True and fixture.get('completed') is True
         and type(fixture.get('persistentDeviceSessions')) is int and fixture['persistentDeviceSessions'] == 1, 'actual identity fixture incomplete')
    need(SHA.fullmatch(fixture.get('issuerSha256', '')) and fixture.get('activeSessions', 0) > 0, 'signed-in device session not retained')
    for raw, mode, version, package_fact, installed in ((old, 'write', '6.0.64', old_package, summary['installed64']), (new, 'read', '6.0.65', summary['package'], summary['installed65'])):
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
    need(old['process']['pid'] != new['process']['pid'] and summary['installed64']['asarSha256'] != summary['installed65']['asarSha256'], 'actual package/process replacement missing')
    owner = old['account']['accountId']; need(type(owner) is int and owner > 1, 'actual owned fixture account missing')
    account(old['account'], owner); account(new['account'], owner); account(new['accountAfter'], owner)
    need(old['directory'] == new['directory'] == old['profileBase'] + '/mouse-accounts/' + str(owner) and old['profileBase'] == new['profileBase'], 'signed-in64 storage directory moved')
    need(old['selector']['accountId'] == new['selector']['accountId'] == owner and old['selector']['version'] in (1, 2, 3), 'real predecessor account selector missing')
    for raw in (old, new):
        need(raw.get('vaultBefore') == {'configured': True, 'accountBound': True, 'accountId': owner, 'unlocked': False}, 'existing account vault did not start locked')
        for key in ('primaryBefore', 'primaryClosed'):
            blob(raw[key]); need(raw[key].get('format') == 1 and raw[key].get('accountId') == owner, 'real v1 account-bound vault required')
    registration = old['registration']; need(registration['accountId'] == owner and type(registration.get('originalExit', {}).get('code')) is int and registration['originalExit'] == {'code': 0, 'signal': None} and registration['relaunchedQuitObserved'] is True, 'actual64 registration/relaunch incomplete')
    process(registration['original']); process(registration['relaunched'])
    need(len({registration['original']['pid'], registration['relaunched']['pid'], old['process']['pid'], new['process']['pid']}) == 4, 'distinct64 registration/relaunch/seed and65 processes required')
    scope, exits, keychain = summary.get('keychainScope', {}), summary.get('keychainNativeExit', {}), summary.get('keychain', {})
    need(scope.get('enabled') is True and scope.get('boundary') == 'before actual64 registration through actual65 signed read and native exit'
         and scope.get('oldWriteInsideScope') is True and scope.get('newReadBeforeRestore') is True,
         'one native keychain must cover the whole signed64 to65 transition')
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
    CONSENT.verify_facts(summary, old, new)
    return True


def verify(output, package, tree, binding, execution):
    output, package, tree = Path(output), Path(package), Path(tree)
    summary, old, new, fixture = (read(output / name) for name in (SUMMARY, 'account-upgrade64.json', 'account-upgrade65.json', 'owner-fixture.json'))
    need(summary['package'] == file_identity(package) and summary['sourceFileHashes'] == source_hashes(tree), 'candidate or source bytes differ from signed migration')
    need(summary.get('artifacts') == inventory(output), 'archived signed migration bytes differ')
    required = {'account-upgrade64.json', 'account-upgrade65.json', 'owner-fixture.json', 'owner-fixture.log', 'account-upgrade64.log', 'account-upgrade65.log',
                'account-upgrade64-register-app.log', 'account-upgrade64-signed-write-app.log', 'account-upgrade65-signed-read-app.log', 'account-upgrade-keychain.json'}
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
    for name in ('account-upgrade64-signed-write-app.log', 'account-upgrade65-signed-read-app.log'):
        text = (output / name).read_text(encoding='utf-8', errors='replace')
        need('MOUSE_EXIT_SAVED' in text and 'MOUSE_APP_QUIT' in text, 'real native lifecycle markers missing')
    verify_facts(summary, old, new, fixture, binding, execution)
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
    print('MOUSE_665_SIGNED_ACCOUNT_UPGRADE_EVIDENCE_PASS')


if __name__ == '__main__':
    main()
