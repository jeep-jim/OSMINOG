"""Portable re-reader of actual immutable Mac65 -> Mac66 updater/profile receipts."""
import argparse
import hashlib
import importlib.util
import json
import math
from pathlib import Path, PurePosixPath, PureWindowsPath
import re
import struct

VERSION = '6.0.66'
UNBOUND = object()
AVATAR_CANCEL = '#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="cancel"]'


def need(value, message):
    if not value:
        raise ValueError('Mac66 upgrade: ' + message)


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def sha(data):
    return hashlib.sha256(data).hexdigest()


def verify_predecessor_preparation(native, binding):
    """Read the separately witnessed first-run offer; it cannot replace updater input."""
    row = native.get('predecessorPreparation')
    need(type(row) is dict and row.get('schema') == 1 and row.get('version') == '6.0.65'
         and row.get('complete') is True and type(row.get('performed')) is bool,
         'published65 avatar preparation observation missing')
    before, after = row.get('before'), row.get('after')
    for value in (before, after):
        need(type(value) is dict and set(value) == {'profile', 'picker'}, 'avatar observation shape differs')
        profile, picker = value.get('profile'), value.get('picker')
        need(type(profile) is dict and set(profile) == {'avatarChoicePending', 'avatarPresent', 'preservedSha256'}
             and all(type(profile.get(key)) is bool for key in ('avatarChoicePending', 'avatarPresent'))
             and isinstance(profile.get('preservedSha256'), str) and re.fullmatch('[0-9a-f]{64}', profile['preservedSha256']),
             'avatar public-profile binding differs')
        need(type(picker) is dict and set(picker) == {'present', 'open', 'modal'}
             and all(type(picker.get(key)) is bool for key in ('present', 'open', 'modal'))
             and picker['present'] is True, 'actual predecessor avatar picker observation missing')
    need(before['profile']['preservedSha256'] == after['profile']['preservedSha256'],
         'native preparation changed predecessor presentation or identity')
    if not row['performed']:
        need(before == after and before['profile']['avatarChoicePending'] is False
             and before['picker'] == {'present': True, 'open': False, 'modal': False}
             and row.get('nativeInputs') == [] and row.get('captures') == [],
             'unobserved avatar offer must not be dismissed')
        return
    need(before['profile']['avatarChoicePending'] is True and before['profile']['avatarPresent'] is False
         and before['picker'] == {'present': True, 'open': True, 'modal': True}
         and after['profile']['avatarChoicePending'] is False and after['profile']['avatarPresent'] is False
         and after['picker'] == {'present': True, 'open': False, 'modal': False}
         and row.get('lastObserved') == after, 'native Skip did not cross the observed first-run offer')
    inputs, captures = row.get('nativeInputs'), row.get('captures')
    need(type(inputs) is list and len(inputs) == 1 and type(captures) is list and len(captures) == 1,
         'one separate native Skip and observed offer capture required')
    click, old = inputs[0], native.get('oldProcess', {})
    event, driver, geometry = click.get('event', {}), click.get('driver', {}), click.get('geometry', {})
    need(click.get('selector') == AVATAR_CANCEL and click.get('source') == 'CGEvent'
         and event.get('selector') == AVATAR_CANCEL and event.get('trusted') is True
         and event.get('type') == 'click' and type(event.get('button')) is int and event['button'] == 0,
         'predecessor Skip was not an actual trusted native click')
    pid = old.get('pid')
    need(type(pid) is int and pid > 0 and driver.get('ok') is True and driver.get('platform') == 'darwin'
         and driver.get('action') == 'click' and driver.get('terminationUsed') is False
         and driver.get('expectedExecutable') == old.get('executable') and driver.get('profile') == old.get('profile')
         and driver.get('process', {}).get('pid') == pid and driver['process'].get('sameUser') is True
         and driver.get('window', {}).get('pid') == pid and driver['window'].get('visible') is True,
         'predecessor Skip native ownership differs')
    native_input, hit, point = driver.get('nativeInput', {}), geometry.get('hit', {}), click.get('point', {})
    numeric = lambda value: type(value) in (int, float) and math.isfinite(value)
    rectangle = lambda value: type(value) is dict and all(numeric(value.get(key)) for key in ('x', 'y', 'width', 'height')) and value['width'] > 0 and value['height'] > 0
    need(geometry.get('pid') == pid and geometry.get('coordinateSpace') == 'quartz-screen-points'
         and geometry.get('zoomFactor') == 1 and geometry.get('visible') is True
         and all(geometry.get(key) is False for key in ('fullScreen', 'simpleFullScreen', 'maximized', 'minimized'))
         and hit.get('ready') is True and numeric(hit.get('x')) and numeric(hit.get('y')),
         'predecessor Skip native geometry was not settled and visible')
    content = geometry.get('contentBounds', {})
    need(rectangle(content) and hit.get('viewport', {}).get('width') == content['width']
         and hit.get('viewport', {}).get('height') == content['height']
         and 0 <= hit['x'] < content['width'] and 0 <= hit['y'] < content['height']
         and point == geometry.get('point')
         and point == {'x': math.floor(content['x'] + hit['x'] + .5), 'y': math.floor(content['y'] + hit['y'] + .5)}
         and event.get('x') == hit['x'] and event.get('y') == hit['y']
         and native_input.get('backend') == 'CGEvent' and native_input.get('coordinateSpace') == 'quartz-screen-points'
         and native_input.get('foregroundVerified') is True and native_input.get('action') == 'click'
         and native_input.get('x') == point['x'] and native_input.get('y') == point['y'],
         'predecessor Skip point or trusted event differs from the fresh target')
    for bounds in (content, geometry.get('windowBounds'), geometry.get('display', {}).get('workArea'), geometry.get('display', {}).get('bounds')):
        need(rectangle(bounds) and bounds['x'] <= point['x'] < bounds['x'] + bounds['width']
             and bounds['y'] <= point['y'] < bounds['y'] + bounds['height'], 'predecessor Skip point escaped its owned work area')
    capture = captures[0]
    need(capture.get('filename') == 'mouse-637-update-button-predecessor-avatar.png'
         and capture.get('source') == 'installed shell compositor', 'observed predecessor offer capture missing')
    raw = binding(capture)
    need(len(raw) > 1000 and raw.startswith(b'\x89PNG\r\n\x1a\n') and raw[12:16] == b'IHDR'
         and struct.unpack('>II', raw[16:24]) == (capture.get('width'), capture.get('height'))
         and all(type(capture.get(key)) is int and capture[key] > 0 for key in ('width', 'height')),
         'observed predecessor offer compositor bytes differ')


def verify_rooms(profile):
    rooms = profile.get('rooms')
    need(type(rooms) is dict, 'saved room evidence missing')
    ids, active = rooms.get('ids'), rooms.get('active')
    tab_id, url = profile.get('pageId'), profile.get('url')
    need(type(ids) is list and all(isinstance(item, str) and item for item in ids)
         and len(set(ids)) == len(ids) and active in ids and rooms.get('owner') == active,
         'saved room ownership differs')
    need(isinstance(tab_id, str) and tab_id and isinstance(url, str)
         and re.fullmatch(r'http://127[.]0[.]0[.]1:[1-9][0-9]{0,4}/persisted', url)
         and rooms.get('tree') == {'id': 'p1'} and rooms.get('slots') == {'p1': tab_id}
         and rooms.get('tab') == {'id': tab_id, 'url': url, 'lane': 'main', 'placed': True}
         and rooms['tab']['placed'] is True, 'saved tab is not placed in the original room')
    return rooms


def verify(directory, platform, previous, package):
    directory = Path(directory)
    U = load('mouse666-upgrade.py')
    B = load('mouse666-update-button.py')
    need(platform in U.BASELINE_CASES and previous in U.BASELINE_CASES[platform], 'unreviewed platform/predecessor')
    arch = 'arm64' if platform == 'darwin' else 'x64'
    baseline = U.BASELINE_CASES[platform][previous]
    consumed = {}
    need(type(package) is dict and set(package) == {'name', 'size', 'sha256'}
         and package['name'] == 'Mouse-Browser-6.0.66-mac-arm64.dmg'
         and type(package['size']) is int and 50 * 1024**2 <= package['size'] <= 512 * 1024**2
         and isinstance(package['sha256'], str) and re.fullmatch('[0-9a-f]{64}', package['sha256']),
         'exact Mac66 package identity required')

    def read(name, expected=UNBOUND):
        need(isinstance(name, str) and Path(name).name == name and '..' not in name, 'unsafe raw filename')
        file = directory / name
        need(file.is_file() and not file.is_symlink() and 0 < file.stat().st_size <= 64 * 1024**2, 'missing/unbounded raw evidence: ' + name)
        raw = file.read_bytes()
        if expected is not UNBOUND:
            need(isinstance(expected, str) and re.fullmatch('[0-9a-f]{64}', expected), 'exact raw digest required: ' + name)
            need(sha(raw) == expected, 'raw digest differs: ' + name)
        consumed[name] = {'file': name, 'bytes': len(raw), 'sha256': sha(raw)}
        return raw

    def record(raw):
        def unique(pairs):
            value = dict(pairs)
            need(len(value) == len(pairs), 'duplicate JSON evidence field')
            return value
        value = json.loads(raw, object_pairs_hook=unique,
                           parse_constant=lambda _: need(False, 'non-finite JSON evidence'))
        need(type(value) is dict, 'JSON evidence object required')
        return value

    def binding(row, key='filename'):
        need(isinstance(row, dict), 'missing raw lifecycle binding')
        raw = read(row.get(key), row.get('sha256'))
        need(len(raw) == row.get('bytes'), 'raw lifecycle size differs')
        return raw

    update = record(read('mouse-637-update-button.json'))
    replacement = record(read('mouse-637-upgrade.json'))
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
            native = record(read(row.get('report'), row.get('reportSha256')))
            log = read(row.get('log'), row.get('logSha256')).decode('utf-8')
            need(native == row.get('result') and native.get('ok') is True and native.get('version') == version
                 and native.get('mode') == mode and native.get('platform') == platform and native.get('arch') == arch
                 and native.get('nativeExit') == {'code': 0, 'signal': None}
                 and type(native.get('pid')) is int and native['pid'] > 0, 'actual profile native process differs')
            need('MOUSE_637_UPGRADE_PROFILE_' + mode.upper() + '_PASS' in log.splitlines(), 'profile native marker missing')
            need(all(native.get('profile', {}).get(field) is True for field in
                     ('cookiePreserved', 'localStoragePreserved', 'bookmarkPreserved', 'tabPreserved', 'preferencesPreserved')),
                 'profile persistence assertion missing')
            verify_rooms(native['profile'])
            if mode == 'read':
                load('mouse666-system-icon-evidence.py').verify(native.get('systemIcon'), native['pid'], read)
            pair.append(native)
        need(pair[0]['pid'] != pair[1]['pid'] and pair[0]['profile'] == pair[1]['profile'], 'profile was read from another state or reused process')
        pids += [row['pid'] for row in pair]
    need(replacement.get('closedProfileUnchanged') is True and len(replacement.get('closedProfileSha256', '')) == 64,
         'replacement changed the closed profile')
    need(update.get('publicChannelDownloadVerified') is False and update.get('ownerSentinel', {}).get('preserved') is True
         and update['baseline'].get('updaterBlobSHA') == U.UPDATER_BLOB, 'actual updater scope or original module differs')
    wrapper = update.get('native', {})
    native = record(read(wrapper.get('report'), wrapper.get('reportSha256')))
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
    writer = update['oldWrite']['result']
    need(native.get('previousWriterPid') == writer['pid']
         and verify_rooms({**writer['profile'], 'rooms': native.get('roomsBeforeUpdate')}) == writer['profile']['rooms'],
         'the Update window belongs to another room or writer')
    verify_predecessor_preparation(native, binding)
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
    need(candidate.get('url') == 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/'
         'quadro-macos-v6.0.66-arm64/' + package['name'], 'unexpected candidate update URL')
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
         'actual startup log does not acknowledge66')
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
    need(len(set(pids)) == len(pids) and all(type(pid) is int and pid > 0 for pid in pids), 'separate native lifecycle processes reused')
    uid = process.get('identity', {}).get('uid') if platform == 'darwin' else None
    need(platform != 'darwin' or type(uid) is int and uid >= 0, 'Mac process owner identity missing')
    need(B.native_update_exits_verified(update, target_platform=platform, expected_uid=uid), 'native updater/keychain lifecycle failed')
    if platform == 'darwin':
        need(update.get('ownedDefaultProfileRemovedAfterVerification') is True, 'owned default Mac profile was not removed')
        keychain = record(read('mouse-637-keychain.json'))
        need(keychain == update.get('keychain') and keychain.get('ok') is True
             and keychain.get('ownedProcessesExitedBeforeRestore') is True, 'raw isolated keychain scope differs')
    return {'from': previous, 'to': VERSION, 'platform': platform, 'package': package,
            'baseline': baseline, 'nativePids': pids, 'publicChannelDownloadVerified': False,
            'raw': sorted(consumed.values(), key=lambda row: row['file'])}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--directory', type=Path, required=True)
    parser.add_argument('--platform', choices=('darwin',), default='darwin')
    parser.add_argument('--previous', choices=('6.0.65',), default='6.0.65')
    parser.add_argument('--package', type=Path, required=True)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args(argv)
    package = args.package.resolve()
    need(args.package.is_file() and not args.package.is_symlink(), 'actual candidate DMG required')
    identity = load('mouse666-upgrade.py').package_identity(package)
    proof = verify(args.directory, args.platform, args.previous, identity)
    receipt = {'schema': 'mouse-mac65-upgrade-acceptance/v1', 'passed': True, 'actual65Upgrade': True,
               'physicalUserDeviceVerified': False, **proof}
    if args.output is not None:
        need(args.output.parent.resolve() == args.directory.resolve() and args.output.name == 'upgrade-acceptance.json'
             and not args.output.exists() and not args.output.is_symlink(), 'fresh owned acceptance filename required')
        with args.output.open('x', encoding='utf-8') as stream:
            json.dump(receipt, stream, indent=2, ensure_ascii=False, allow_nan=False)
            stream.write('\n')
    print('MOUSE_666_MAC65_UPGRADE_EVIDENCE_PASS')
    return receipt


if __name__ == '__main__':
    main()
