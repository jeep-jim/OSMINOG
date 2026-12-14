"""Read the raw installed Control91 fixture and bind it to exact package bytes."""
import json
from pathlib import Path
import re


def need(value, message):
    if not value:
        raise ValueError(message)


def same(left, right):
    return json.dumps(left, sort_keys=True, allow_nan=False) == json.dumps(right, sort_keys=True, allow_nan=False)


def read(path):
    path = Path(path)
    need(path.is_file() and not path.is_symlink() and 0 < path.stat().st_size <= 1024 * 1024,
         'Missing or oversized Control evidence')
    return json.loads(path.read_text(encoding='utf-8'))


def verify_values(raw, keychain, installed, source, execution):
    need(raw.get('schema') == 1 and raw.get('version') == '6.0.91'
         and raw.get('passed') is True and raw.get('fixtureOnly') is True
         and raw.get('physicalUserDeviceVerified') is False, 'Installed Control acceptance failed')
    need((raw.get('source'), raw.get('sourceRun'), raw.get('sourceAttempt')) ==
         (source['sha'], source['runId'], source['attempt']), 'Control source execution differs')
    need(raw.get('execution') == {'source': execution['sha'], 'run': execution['runId'], 'attempt': execution['attempt']},
         'Control native execution differs')
    names = {'executable': 'executableSha256', 'asar': 'asarSha256', 'nativeAddon': 'nativeAddonSha256'}
    need(set(raw.get('installed', {})) == set(names), 'Exact installed Control members required')
    for name, field in names.items():
        value = raw['installed'][name]
        need(isinstance(value, dict) and set(value) == {'size', 'sha256'}
             and type(value['size']) is int and value['size'] > 0
             and re.fullmatch('[0-9a-f]{64}', value['sha256']) and value['sha256'] == installed[field],
             'Control exercised another installed package member: ' + name)
    native = raw.get('native', {})
    need(type(native.get('pid')) is int and native['pid'] > 0 and native.get('sameOwnedExecutable') is True
         and same(native.get('identity'), {'version': '6.0.91', 'platform': 'darwin', 'arch': 'arm64', 'test': True})
         and same(native.get('exit'), {'code': 0, 'signal': None}), 'Control process identity or normal exit differs')
    need(keychain.get('ok') is True and keychain.get('testOnly') is True
         and keychain.get('loginKeychainModified') is False and keychain.get('activated') is True
         and keychain.get('restored') is True and keychain.get('ownedKeychainRemoved') is True
         and keychain.get('ownedProcessesExitedBeforeRestore') is True,
         'Control isolated keychain lifecycle failed')
    need(same(raw.get('owner'), {'loginCount': 1, 'unintendedLogoutCount': 0, 'ordinaryId': 2, 'accountId': 1, 'role': 'owner'}),
         'Control owner entry or personal profile continuity differs')
    fullscreen = raw.get('fullscreen')
    need(isinstance(fullscreen, list) and len(fullscreen) == 2, 'Both native fullscreen transitions required')
    for row, expected in zip(fullscreen, (True, False)):
        need(row.get('fullscreen') is expected and row.get('sessionRetained') is True
             and row.get('draftRetained') is True and row.get('personalSessionUnchanged') is True,
             'Control fullscreen lost the owner session or draft')
    for key in ('ownerChart', 'viewerChart'):
        need(raw.get(key) == {'count': 7, 'failure': None}, 'Live Control chart not rendered: ' + key)
    need(same(raw.get('viewer'), {'role': 'viewer', 'viewerId': 2, 'entryWithoutOwnerCredentials': True,
                              'mutationsDenied': ['control-profile', 'control-revoke-others', 'control-operate', 'control-edit'],
                              'revokedOnNextRequest': True, 'ordinarySessionRetained': True}),
         'Control viewer role, write denial or revocation failed')
    inputs = raw.get('inputs', [])
    need(isinstance(inputs, list) and 10 <= len(inputs) <= 100, 'Missing native Control inputs')
    for label in ('owner-sign-in', 'enter-fullscreen', 'leave-fullscreen', 'owner-exit', 'viewer-enter', 'viewer-refresh-after-revoke'):
        matches = [row for row in inputs if row.get('label') == label]
        need(len(matches) == 1 and any(event.get('type') == 'click' and event.get('trusted') is True
                                      for event in matches[0].get('events', [])), 'Missing trusted Control input: ' + label)
    requests = raw.get('requests', [])
    need(isinstance(requests, list) and 5 <= len(requests) <= 8192
         and all(isinstance(row, dict) and set(row) == {'method', 'path', 'status', 'at'}
                 and row['method'] in {'GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'}
                 and isinstance(row['path'], str) and row['path'].startswith('/v1/accounts/')
                 and '?' not in row['path'] and type(row['status']) is int and 100 <= row['status'] <= 599
                 for row in requests), 'Control HTTP ledger is missing or contains extra data')
    for method, route in (('POST', '/control/login'), ('GET', '/control/overview'), ('GET', '/control-view/overview')):
        need(any(row['method'] == method and row['path'] == '/v1/accounts' + route and row['status'] == 200 for row in requests),
             'Missing actual Control HTTP response: ' + route)
    need(any(row['method'] == 'GET' and row['path'] == '/v1/accounts/control-view/dashboard' and row['status'] == 403 for row in requests),
         'Server did not deny the revoked reader')
    return {'passed': True, 'fixtureOnly': True, 'physicalUserDeviceVerified': False,
            'ownerFullscreenRetained': True, 'liveOverviewRendered': True, 'guestReadOnlyVerified': True}


def verify(directory, installed, source, execution):
    directory = Path(directory)
    need(directory.is_dir() and not directory.is_symlink(), 'Exact Control proof directory required')
    return verify_values(read(directory / 'control-native.json'), read(directory / 'control-keychain.json'),
                         installed, source, execution)
