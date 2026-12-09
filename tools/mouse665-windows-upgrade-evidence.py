#!/usr/bin/env python3
"""Portable raw re-reader of both actual published Windows56 ->64 upgrades."""
import argparse
import importlib.util
import json
import ntpath
from pathlib import Path, PureWindowsPath
import re


def load(name):
    spec = importlib.util.spec_from_file_location('mouse664_windows_upgrade_reader_' + name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


U, B = load('mouse665-windows-upgrade.py'), load('mouse665-windows-update-button.py')
appearance_upgrade = load('mouse665-windows-appearance-upgrade-evidence.py')
base = load('mouse656-upgrade-evidence.py')
base.VERSION = U.VERSION
base.load = lambda name: {'mouse656-upgrade.py': U, 'mouse656-update-button.py': B}[name]


def strict_json(data):
    def unique(pairs):
        result = dict(pairs)
        if len(result) != len(pairs):
            raise ValueError('Duplicate evidence JSON key')
        return result
    def finite(value):
        raise ValueError('Nonfinite evidence JSON constant: ' + value)
    result = json.loads(data, object_pairs_hook=unique, parse_constant=finite)
    json.dumps(result, allow_nan=False)
    return result


def measured_windows_path(value):
    base.need(type(value) is str and 0 < len(value) <= 32768 and '\x00' not in value
              and PureWindowsPath(value).is_absolute() and '..' not in PureWindowsPath(value).parts,
              'absolute measured Windows process path missing')
    return ntpath.normcase(ntpath.normpath(value))


def native_instance(receipt, action, pid=None):
    """Read the original OS receipt; a PID alone never identifies an instance."""
    base.need(type(receipt) is dict and type(receipt.get('schema')) is int and receipt['schema'] == 1
              and receipt.get('ok') is True and receipt.get('action') == action
              and receipt.get('platform') == 'win32'
              and receipt.get('ownerScope') == {'platform': 'win32', 'version': '6.0.65'}
              and receipt.get('terminationUsed') is False and 'error' not in receipt,
              'actual current Windows native identity receipt missing')
    base.need(type(receipt.get('sentinelSha256')) is str
              and re.fullmatch(r'[a-f0-9]{64}', receipt['sentinelSha256']) is not None,
              'native process receipt lacks the owned sentinel')
    profile = measured_windows_path(receipt.get('profile'))
    executable = measured_windows_path(receipt.get('expectedExecutable'))
    process = receipt.get('process')
    base.need(type(process) is dict and type(process.get('pid')) is int and 0 < process['pid'] <= 0xffffffff
              and (pid is None or process['pid'] == pid) and process.get('sameUser') is True
              and type(process.get('userSID')) is str and len(process['userSID']) <= 184
              and re.fullmatch(r'S-1-[0-9]+(?:-[0-9]+){1,15}', process['userSID']) is not None
              and measured_windows_path(process.get('executable')) == executable,
              'actual Windows process owner, PID or executable differs')
    identity = process.get('identity')
    base.need(type(identity) is dict and set(identity) == {'pid', 'creationTime100ns', 'userSID'}
              and type(identity.get('pid')) is int and identity['pid'] == process['pid']
              and identity.get('userSID') == process['userSID']
              and type(identity.get('creationTime100ns')) is str
              and re.fullmatch(r'[1-9][0-9]{0,19}', identity['creationTime100ns']) is not None
              and int(identity['creationTime100ns']) <= 2**64 - 1,
              'positive exact FILETIME/string process identity missing')
    if action == 'identity':
        base.need(not any(key in receipt for key in ('window', 'nativeInput', 'exit')),
                  'read-only child identity unexpectedly performed native input')
    else:
        window, native_input = receipt.get('window'), receipt.get('nativeInput')
        base.need(type(window) is dict and window.get('pid') == process['pid'] and window.get('visible') is True
                  and type(native_input) is dict and native_input.get('backend') == 'User32'
                  and native_input.get('foregroundVerified') is True and native_input.get('action') == action,
                  'native input window is not bound to the measured Windows instance')
    return {'key': (identity['pid'], identity['creationTime100ns']), 'sid': process['userSID'],
            'profile': profile, 'executable': executable, 'sentinel': receipt['sentinelSha256']}


def completed_profile_instance(row):
    base.need(type(row) is dict and row.get('ok') is True and row.get('platform') == 'win32'
              and row.get('arch') == 'x64' and row.get('version') in ('6.0.56', '6.0.65')
              and row.get('mode') in ('write', 'read')
              and type(row.get('pid')) is int and 0 < row['pid'] <= 0xffffffff
              and type(row.get('launcherPid')) is int and row['launcherPid'] == row['pid'],
              'profile identity is not bound to its actual spawned child')
    exit_, lifecycle = row.get('nativeExit'), row.get('processLifecycle')
    base.need(type(exit_) is dict and type(exit_.get('code')) is int and exit_ == {'code': 0, 'signal': None}
              and type(lifecycle) is dict and set(lifecycle) == {'exitSaved', 'quit'}
              and lifecycle.get('exitSaved') is True and lifecycle.get('quit') is True,
              'actual profile child save/quit completion missing')
    return native_instance(row.get('processIdentity'), 'identity', row['pid'])


def same_owned_launch(first, second):
    base.need(all(first[key] == second[key] for key in ('sid', 'profile', 'executable', 'sentinel')),
              'native process instances changed owned user/profile/executable/sentinel')


def different_profile_processes(before, after):
    old, new = completed_profile_instance(before), completed_profile_instance(after)
    base.need(before['mode'] == 'write' and before['version'] == '6.0.56'
              and after['mode'] == 'read' and after['version'] == '6.0.65',
              'actual published writer/current reader phases differ')
    same_owned_launch(old, new)
    return old['key'] != new['key']


def different_lifecycle_processes(update, replacement, native, pids):
    profiles = [result[phase]['result'] for result in (update, replacement) for phase in ('oldWrite', 'newRead')]
    instances = [completed_profile_instance(row) for row in profiles]
    writer = profiles[0]
    base.need(native.get('previousWriterPid') == writer['pid']
              and native.get('previousWriterIdentity') == writer['processIdentity']
              and native.get('previousWriterExit') == writer['nativeExit']
              and native.get('previousWriterLifecycle') == writer['processLifecycle'],
              'native updater did not receive the original completed writer instance')
    old = native.get('oldProcess', {})
    base.need(type(old.get('pid')) is int and type(native.get('launcherPid')) is int
              and old['pid'] == native['launcherPid'], 'updater predecessor is not its actual spawned child')
    predecessor = native_instance(old.get('nativeIdentity'), 'identity', old['pid'])
    base.need(measured_windows_path(old.get('profile')) == predecessor['profile']
              and measured_windows_path(old.get('executable')) == predecessor['executable'],
              'running predecessor main-process identity differs from its kernel receipt')
    same_owned_launch(instances[0], predecessor)
    for item in native.get('nativeInputs', []):
        click = native_instance(item.get('driver'), 'click', old['pid'])
        same_owned_launch(predecessor, click)
        base.need(click['key'] == predecessor['key'], 'native click reached another process instance')
    restarted = native_instance(native.get('newProcess'), 'witness-quit')
    same_owned_launch(predecessor, restarted)
    same_owned_launch(restarted, instances[1])
    for result, reference in ((update, instances[0]), (replacement, instances[2])):
        sentinel = result.get('ownerSentinel', {})
        base.need(sentinel.get('name') == 'mouse637-update-owner.txt' and sentinel.get('preserved') is True
                  and sentinel.get('sha256') == reference['sentinel'],
                  'owned upgrade sentinel differs from its measured processes')
    instances += [predecessor, restarted]
    base.need(len(instances) == 6 and [item['key'][0] for item in instances] == pids
              and len({item['sid'] for item in instances}) == 1,
              'six actual process instances do not share the same owned Windows user')
    return len({item['key'] for item in instances}) == 6


# Only this dedicated Windows65 wrapper selects kernel-instance semantics.
# Shared/default readers continue to require their original distinct PID sets.
base.different_profile_processes = different_profile_processes
base.different_lifecycle_processes = different_lifecycle_processes


def verify_appearance_migrations(directory, accepted):
    # The original complete reader has already bound these exact envelopes and
    # each nested result to its independently hashed native JSON/log bytes.
    pins = {row['file']: row for row in accepted.get('raw', [])}
    for name, route in (('mouse-637-update-button.json', 'mouse-637-update-button-profile'),
                        ('mouse-637-upgrade.json', 'mouse-637-upgrade')):
        data = (Path(directory) / name).read_bytes()
        base.need(pins.get(name) == {'file': name, 'bytes': len(data), 'sha256': base.sha(data)},
                  'appearance migration envelope differs from the complete raw verdict')
        value = strict_json(data)
        appearance_upgrade.verify_pair(value['oldWrite']['result'], value['newRead']['result'], route)


def compute(directory, package):
    directory, package = Path(directory), Path(package)
    base.need(directory.is_dir() and not directory.is_symlink(), 'ordinary Windows56 upgrade directory required')
    for file in directory.rglob('*'):
        base.need(not file.is_symlink(), 'linked upgrade evidence')
        if file.is_file():
            base.need(file.stat().st_nlink == 1 and 0 <= file.stat().st_size <= 64 * 1024**2, 'ordinary bounded upgrade evidence')
            if file.suffix == '.json':
                strict_json(file.read_text(encoding='utf-8'))
    candidate = U.candidate_identity(package)
    result = base.verify(directory, 'win32', U.OLD_VERSION, candidate)
    verify_appearance_migrations(directory, result)
    raw = strict_json((directory / 'mouse-637-update-button-native.json').read_text(encoding='utf-8'))
    base.need(raw.get('oldProcess', {}).get('installerSha256') == U.INSTALLER_SHA256,
              'published Windows56 installer module differs')
    base.need(result.get('from') == U.OLD_VERSION and result.get('to') == U.VERSION
              and result.get('platform') == 'win32' and result.get('publicChannelDownloadVerified') is False,
              'actual published Windows56 to64 raw acceptance scope differs')
    return {'schema': 1, 'status': 'PASS', **result, 'passed': True, 'actual56Upgrade': True,
            'physicalUserDeviceVerified': False, 'predecessorInstallerBlob': U.INSTALLER_BLOB,
            'predecessorInstallerSha256': U.INSTALLER_SHA256}


def verify(directory, package):
    directory = Path(directory)
    computed = compute(directory, package)
    archived = strict_json((directory / 'upgrade-acceptance.json').read_text(encoding='utf-8'))
    base.need(archived == computed, 'archived Windows56/64 acceptance differs from actual raw evidence')
    return computed


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--directory', type=Path, required=True)
    parser.add_argument('--package', type=Path, required=True)
    parser.add_argument('--output', type=Path)
    options = parser.parse_args(argv)
    if options.output is not None:
        expected = options.directory / 'upgrade-acceptance.json'
        base.need(options.output.resolve() == expected.resolve() and not options.output.exists(), 'fresh exact upgrade acceptance path required')
        result = compute(options.directory, options.package)
        options.output.write_text(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False) + '\n', encoding='utf-8')
    result = verify(options.directory, options.package)
    print(json.dumps(result, ensure_ascii=False, allow_nan=False))
    print('MOUSE_665_WINDOWS_UPGRADE_EVIDENCE_PASS')


if __name__ == '__main__':
    main()
