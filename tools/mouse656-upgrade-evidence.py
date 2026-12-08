"""Portable re-reader of actual immutable predecessor updater/profile receipts."""
import hashlib
import importlib.util
import json
from pathlib import Path, PurePosixPath, PureWindowsPath

VERSION = '6.0.56'


def need(value, message):
    if not value:
        raise ValueError('Desktop56 upgrade: ' + message)


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def sha(data):
    return hashlib.sha256(data).hexdigest()


def different_profile_processes(before, after):
    """Legacy default; current platform wrappers may bind stable instances."""
    return before['pid'] != after['pid']


def different_lifecycle_processes(update, replacement, native, pids):
    return len(set(pids)) == len(pids)


def verify(directory, platform, previous, package):
    directory = Path(directory)
    U = load('mouse656-upgrade.py')
    B = load('mouse656-update-button.py')
    need(platform in U.BASELINE_CASES and previous in U.BASELINE_CASES[platform], 'unreviewed platform/predecessor')
    arch = 'arm64' if platform == 'darwin' else 'x64'
    baseline = U.BASELINE_CASES[platform][previous]
    consumed = {}

    def read(name, expected=None):
        need(isinstance(name, str) and Path(name).name == name and '..' not in name, 'unsafe raw filename')
        file = directory / name
        need(file.is_file() and not file.is_symlink() and 0 < file.stat().st_size <= 64 * 1024**2, 'missing/unbounded raw evidence: ' + name)
        raw = file.read_bytes()
        if expected is not None:
            need(sha(raw) == expected, 'raw digest differs: ' + name)
        consumed[name] = {'file': name, 'bytes': len(raw), 'sha256': sha(raw)}
        return raw

    def binding(row, key='filename'):
        need(isinstance(row, dict), 'missing raw lifecycle binding')
        raw = read(row.get(key), row.get('sha256'))
        need(len(raw) == row.get('bytes'), 'raw lifecycle size differs')
        return raw

    update = json.loads(read('mouse-637-update-button.json'))
    replacement = json.loads(read('mouse-637-upgrade.json'))
    pids = []
    for name, result in [('update', update), ('replacement', replacement)]:
        need(result.get('ok') is True and result.get('fromVersion') == previous and result.get('toVersion') == VERSION
             and result.get('platform') == platform and result.get('package') == package
             and result.get('physicalUserDeviceVerified') is False and result.get('differentProcesses') is True,
             'candidate/target identity differs: ' + name)
        old = result.get('baseline', {})
        need(all(old.get(key) == value for key, value in baseline.items()) and old.get('url') == U.baseline_url(baseline), 'immutable published predecessor differs')
        pair = []
        for key, mode, version in [('oldWrite', 'write', previous), ('newRead', 'read', VERSION)]:
            row = result.get(key, {})
            native = json.loads(read(row.get('report'), row.get('reportSha256')))
            log = read(row.get('log'), row.get('logSha256')).decode('utf-8')
            need(native == row.get('result') and native.get('ok') is True and native.get('version') == version
                 and native.get('platform') == platform and native.get('arch') == arch
                 and native.get('nativeExit') == {'code': 0, 'signal': None}
                 and type(native.get('pid')) is int and native['pid'] > 0, 'actual profile native process differs')
            need('MOUSE_637_UPGRADE_PROFILE_' + mode.upper() + '_PASS' in log.splitlines(), 'profile native marker missing')
            need(all(native.get('profile', {}).get(field) is True for field in
                     ('cookiePreserved', 'localStoragePreserved', 'bookmarkPreserved', 'tabPreserved', 'preferencesPreserved')),
                 'profile persistence assertion missing')
            pair.append(native)
        need(different_profile_processes(pair[0], pair[1]) and pair[0]['profile'] == pair[1]['profile'], 'profile was read from another state or reused process')
        pids += [row['pid'] for row in pair]
    need(replacement.get('closedProfileUnchanged') is True and len(replacement.get('closedProfileSha256', '')) == 64,
         'replacement changed the closed profile')
    need(update.get('publicChannelDownloadVerified') is False and update.get('ownerSentinel', {}).get('preserved') is True
         and update['baseline'].get('updaterBlobSHA') == U.UPDATER_BLOB, 'actual updater scope or original module differs')
    wrapper = update.get('native', {})
    native = json.loads(read(wrapper.get('report'), wrapper.get('reportSha256')))
    log = read(wrapper.get('log'), wrapper.get('logSha256')).decode('utf-8')
    need(wrapper.get('exitCode') == 0 and native == wrapper.get('result') and native.get('ok') is True
         and native.get('stage') == 'complete' and native.get('fromVersion') == previous and native.get('toVersion') == VERSION
         and native.get('platform') == platform and native.get('arch') == arch
         and 'MOUSE_637_UPDATE_BUTTON_NATIVE_PASS' in log.splitlines(), 'actual update driver failed or target differs')
    old = native.get('oldProcess', {})
    need(old.get('version') == previous and old.get('platform') == platform and old.get('arch') == arch
         and old.get('packaged') is True and old.get('updaterBlobSHA') == U.UPDATER_BLOB
         and all(old.get(key) is True for key in ('transportOnly', 'selectionUnchanged', 'verificationUnchanged', 'installerUnchanged')),
         'unchanged installed predecessor selection/verifier/installer proof missing')
    expected_inputs = ['#settings-button', '#settings-sidebar-update', '#update-download', '#update-install']
    inputs = native.get('nativeInputs', [])
    need([row.get('selector') for row in inputs] == expected_inputs, 'actual native Settings/update/download/install clicks missing')
    for row in inputs:
        event = row.get('event', {})
        need(row.get('source') == ('CGEvent' if platform == 'darwin' else 'User32') and row.get('driver', {}).get('ok') is True
             and event.get('selector') == row['selector'] and event.get('trusted') is True and event.get('button') == 0,
             'update entry was not reached by actual native trusted input')
    need(native.get('inspectorClosedBeforeInstall') is True, 'debugger remained attached during stock installation')
    candidate = native.get('package', {})
    need(all(candidate.get(key) == value for key, value in package.items()) and candidate.get('version') == VERSION,
         'actual downloaded package differs')
    downloaded = native.get('download', {}).get('candidate', {})
    need(downloaded.get('version') == VERSION and downloaded.get('hash') == package['sha256']
         and downloaded.get('size') == package['size'] and downloaded.get('url') == candidate.get('url'),
         'production updater did not verify all candidate bytes')
    need(native.get('available', {}).get('currentVersion') == previous and native['available'].get('availableVersion') == VERSION
         and native['available'].get('channel') == 'static' and native.get('downloaded', {}).get('canInstall') is True
         and native['downloaded'].get('percent') == 100, 'production selection/download state differs')
    requests = native.get('fixtureRequests', [])
    need(any(row.get('path') == '/channel' and row.get('complete') is True for row in requests)
         and any(row.get('path') == '/package' and row.get('complete') is True and row.get('bytes') == package['size'] for row in requests),
         'owned transport did not deliver the complete selected package')
    ready = native.get('acknowledgement', {})
    need(ready.get('version') == VERSION and ready.get('receiptRemoved') is True and ready.get('startupReady') is True
         and native.get('installerReceipt', {}).get('version') == VERSION, 'stock installer/relaunch acknowledgement missing')
    evidence = ready.get('evidence', {})
    need(binding(evidence.get('ready')) == VERSION.encode(), 'actual READY bytes differ')
    startup = binding(evidence.get('startup')).decode('utf-8')
    need(sha(startup.encode()) == ready.get('startupLogSha256') and 'MOUSE_READY ' + VERSION in startup,
         'actual startup log does not acknowledge56')
    quit_log = binding(native.get('newLifecycle', {}).get('evidence')).decode('utf-8')
    segment = quit_log[quit_log.rfind('MOUSE_READY ' + VERSION):]
    need('MOUSE_READY ' + VERSION in segment and 'MOUSE_EXIT_SAVED' in segment and 'MOUSE_APP_QUIT' in segment
         and segment.index('MOUSE_EXIT_SAVED') < segment.index('MOUSE_APP_QUIT'), 'updated native process did not save and quit normally')
    old_log = binding(native.get('oldLifecycle', {}).get('appLog')).decode('utf-8')
    need('MOUSE_EXIT_SAVED' in old_log and 'MOUSE_APP_QUIT' in old_log, 'published predecessor quit evidence missing')
    for row in native.get('captures', []):
        raw = binding(row)
        need(raw.startswith(b'\x89PNG\r\n\x1a\n') and row.get('source') == 'installed shell compositor', 'updater UI capture differs')
    need(len(native.get('captures', [])) == 2, 'both actual available/downloaded UI captures required')
    process = native.get('newProcess', {}).get('process', {})
    pids += [old.get('pid'), process.get('pid')]
    need(different_lifecycle_processes(update, replacement, native, pids) and all(type(pid) is int and pid > 0 for pid in pids), 'separate native lifecycle processes reused')
    uid = process.get('identity', {}).get('uid') if platform == 'darwin' else None
    need(platform != 'darwin' or type(uid) is int and uid >= 0, 'Mac process owner identity missing')
    need(B.native_update_exits_verified(update, target_platform=platform, expected_uid=uid), 'native updater/keychain lifecycle failed')
    if platform == 'darwin':
        need(update.get('ownedDefaultProfileRemovedAfterVerification') is True, 'owned default Mac profile was not removed')
        keychain = json.loads(read('mouse-637-keychain.json'))
        need(keychain == update.get('keychain') and keychain.get('ok') is True
             and keychain.get('ownedProcessesExitedBeforeRestore') is True, 'raw isolated keychain scope differs')
    return {'from': previous, 'to': VERSION, 'platform': platform, 'package': package,
            'baseline': baseline, 'nativePids': pids, 'publicChannelDownloadVerified': False,
            'raw': sorted(consumed.values(), key=lambda row: row['file'])}
