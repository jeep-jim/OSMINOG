#!/usr/bin/env python3
"""Replace immutable published Windows56 with the exact Windows65 EXE.

The bounded NSIS installer and separate actual profile processes remain
independent from the Update-button case. No owner profile is opened.
"""
from __future__ import annotations
import argparse
import importlib.util
import json
import ntpath
import os
from pathlib import Path, PureWindowsPath
import platform
import re
import shutil
import stat
import subprocess
import sys

VERSION = '6.0.65'
OLD_VERSION = '6.0.56'
CURRENT_VERSIONS = {'win32': VERSION}
OLD_VERSIONS = {'win32': OLD_VERSION}
UPDATER_BLOB = '91ab363f926774825caf8055b2d3d81bf0d51264'
INSTALLER_BLOB = '8ca34a6e68975ff4775f2e3e753e7b237a4142a9'
INSTALLER_SHA256 = 'd1afe1107ae9de1e9ab104a6fb88011cae60b751ecdb9f136ebde2bf6b6100aa'
BASELINE_CASES = {'win32': {OLD_VERSION: {
    'name': 'Mouse-Browser-6.0.56-Windows-x64.exe', 'tag': 'mouse-windows-v6.0.56-x64',
    'size': 123386906, 'sha256': 'baa29c268f0dbe51eea00318dfb4e0529e042a2eae4e6173e0d4f88013fafb3a',
    'source': 'c258f519821f5d3240463145c27f5c893dbf83a2',
}}}
BASELINES = {'win32': dict(BASELINE_CASES['win32'][OLD_VERSION])}


def sibling(name):
    name = {'mouse656-fixture.py': 'mouse665-windows-fixture.py',
            'mouse-windows-verify.py': 'mouse656-windows-verify.py'}.get(name, name)
    spec = importlib.util.spec_from_file_location('mouse664_windows_' + name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


legacy = sibling('mouse656-upgrade.py')
require, sha256 = legacy.require, legacy.sha256
package_identity, baseline_url, download_baseline = legacy.package_identity, legacy.baseline_url, legacy.download_baseline
profile_native_exits_verified, owned_upgrade_directory = legacy.profile_native_exits_verified, legacy.owned_upgrade_directory


def configure_baseline(from_version=None):
    require(sys.platform == 'win32' and (from_version is None or from_version == OLD_VERSION),
            'Windows65 requires the reviewed published Windows56 predecessor')
    return BASELINES['win32']


def candidate_identity(candidate):
    require(candidate.name == 'Mouse-Browser-6.0.65-Windows-x64.exe', 'Exact Windows65 candidate name required')
    return package_identity(candidate)


def probe_environment(env):
    result = {**env, 'MOUSE_WINDOWS_TEST_PYTHON': str(Path(sys.executable).resolve()),
              'MOUSE_WINDOWS_TEST_DRIVER': str(Path(__file__).with_name('mouse656-windows-verify.py').resolve())}
    for key in ('ELECTRON_RUN_AS_NODE', 'NODE_OPTIONS', 'GH_TOKEN', 'GITHUB_TOKEN', 'APPIMAGE', 'APPDIR'):
        result.pop(key, None)
    return result


def owned_environment(profile):
    env = probe_environment({**os.environ, 'CI': 'true', 'MOUSE_TEST_PROFILE': str(profile)})
    sibling('mouse665-windows-fixture.py').prepare_welcome(profile, env)
    return env


def owned_profile_sentinel(profile, create=False):
    """Measure the same fresh-profile sentinel used by the native helper."""
    profile = Path(profile)
    require(profile.is_dir() and not profile.is_symlink(), 'Ordinary owned profile required')
    sentinel = profile / 'mouse637-update-owner.txt'
    if create:
        with sentinel.open('xb') as stream:
            stream.write(os.urandom(32).hex().encode('ascii'))
        sentinel.chmod(0o600)
    metadata = sentinel.lstat()
    require(stat.S_ISREG(metadata.st_mode) and not sentinel.is_symlink()
            and metadata.st_nlink == 1 and metadata.st_size == 64,
            'Exact ordinary owned process sentinel required')
    data = sentinel.read_bytes()
    require(re.fullmatch(rb'[a-f0-9]{64}', data) is not None, 'Owned process sentinel bytes differ')
    return {'name': sentinel.name, 'sha256': sha256(sentinel)}


def windows_path_key(value):
    require(type(value) is str and 0 < len(value) <= 32768
            and PureWindowsPath(value).is_absolute() and '..' not in PureWindowsPath(value).parts
            and '\x00' not in value, 'Absolute measured Windows process path required')
    return ntpath.normcase(ntpath.normpath(value))


def profile_instance(result):
    """Bind an actual completed child to its measured Windows kernel instance."""
    require(type(result) is dict and result.get('ok') is True
            and result.get('platform') == 'win32' and result.get('arch') == 'x64'
            and result.get('version') in (OLD_VERSION, VERSION)
            and result.get('mode') in ('write', 'read')
            and type(result.get('pid')) is int and 0 < result['pid'] <= 0xffffffff
            and type(result.get('launcherPid')) is int and result['launcherPid'] == result['pid'],
            'Actual spawned Windows profile process required')
    exit_, lifecycle = result.get('nativeExit'), result.get('processLifecycle')
    require(type(exit_) is dict and type(exit_.get('code')) is int
            and exit_ == {'code': 0, 'signal': None}
            and type(lifecycle) is dict and set(lifecycle) == {'exitSaved', 'quit'}
            and lifecycle['exitSaved'] is True and lifecycle['quit'] is True,
            'Owned profile child must finish its original save/quit lifecycle')
    receipt = result.get('processIdentity')
    require(type(receipt) is dict and type(receipt.get('schema')) is int and receipt['schema'] == 1
            and receipt.get('ok') is True and receipt.get('action') == 'identity'
            and receipt.get('platform') == 'win32'
            and receipt.get('ownerScope') == {'platform': 'win32', 'version': VERSION}
            and receipt.get('terminationUsed') is False
            and not any(key in receipt for key in ('nativeInput', 'window', 'exit', 'error')),
            'Actual current Windows read-only process identity required')
    require(type(receipt.get('sentinelSha256')) is str
            and re.fullmatch(r'[a-f0-9]{64}', receipt['sentinelSha256']) is not None,
            'Owned process identity sentinel missing')
    windows_path_key(receipt.get('profile'))
    executable = windows_path_key(receipt.get('expectedExecutable'))
    process = receipt.get('process')
    require(type(process) is dict and type(process.get('pid')) is int and process['pid'] == result['pid']
            and process.get('sameUser') is True and type(process.get('userSID')) is str
            and re.fullmatch(r'S-1-[0-9]+(?:-[0-9]+){1,15}', process['userSID']) is not None
            and len(process['userSID']) <= 184
            and windows_path_key(process.get('executable')) == executable,
            'Kernel process owner, PID or executable differs')
    identity = process.get('identity')
    require(type(identity) is dict and set(identity) == {'pid', 'creationTime100ns', 'userSID'}
            and type(identity.get('pid')) is int and identity['pid'] == process['pid']
            and identity.get('userSID') == process['userSID']
            and type(identity.get('creationTime100ns')) is str
            and re.fullmatch(r'[1-9][0-9]{0,19}', identity['creationTime100ns']) is not None
            and int(identity['creationTime100ns']) <= 2**64 - 1,
            'Exact positive Windows FILETIME process identity required')
    return identity['pid'], identity['creationTime100ns']


def different_profile_processes(before, after):
    old, new = profile_instance(before), profile_instance(after)
    require(before['mode'] == 'write' and before['version'] == OLD_VERSION
            and after['mode'] == 'read' and after['version'] == VERSION,
            'Published writer/current reader process phases differ')
    a, b = before['processIdentity'], after['processIdentity']
    require(windows_path_key(a['profile']) == windows_path_key(b['profile'])
            and windows_path_key(a['expectedExecutable']) == windows_path_key(b['expectedExecutable'])
            and a['sentinelSha256'] == b['sentinelSha256']
            and a['process']['userSID'] == b['process']['userSID'],
            'Fresh profile process changed its owned profile, executable or user')
    return old != new


def probe(node, executable, profile, state, output, env, mode, version, prefix, format_=None):
    require(sys.platform == 'win32' and version in (OLD_VERSION, VERSION) and mode in ('write', 'read') and format_ is None,
            'Unreviewed profile probe target')
    config = {'executable': str(executable), 'profile': str(profile), 'output': str(output),
              'state': str(state), 'version': version, 'mode': mode, 'reportPrefix': prefix,
              'python': str(Path(sys.executable).resolve()), 'ownerSentinel': owned_profile_sentinel(profile)}
    log = output / (prefix + '-' + mode + '.log')
    with log.open('w', encoding='utf-8') as stream:
        child = subprocess.run([node, str(Path(__file__).with_name('mouse665-windows-profile-upgrade.cjs')), json.dumps(config)],
                               cwd=output, env=probe_environment(env), stdout=stream, stderr=subprocess.STDOUT, timeout=100)
    text = log.read_text(encoding='utf-8', errors='replace')
    print(text, flush=True)
    require(child.returncode == 0 and 'MOUSE_637_UPGRADE_PROFILE_' + mode.upper() + '_PASS' in text.splitlines(),
            'Actual Windows56/64 profile process failed: ' + mode)
    report = output / (prefix + '-' + mode + '.json')
    result = json.loads(report.read_text(encoding='utf-8'))
    require(result.get('ok') is True and result.get('version') == version and result.get('platform') == 'win32'
            and result.get('arch') == 'x64' and result.get('nativeExit') == {'code': 0, 'signal': None},
            'Profile evidence has another native identity or did not quit normally')
    profile_instance(result)
    identity = result['processIdentity']
    require(result['mode'] == mode
            and windows_path_key(identity['profile']) == windows_path_key(str(profile.resolve()))
            and windows_path_key(identity['expectedExecutable']) == windows_path_key(str(executable.resolve()))
            and identity['sentinelSha256'] == config['ownerSentinel']['sha256'],
            'Profile kernel identity differs from the actual owned launch')
    return {'report': report.name, 'reportSha256': sha256(report), 'log': log.name,
            'logSha256': sha256(log), 'result': result}


def transition(candidate, root, output, node, facts):
    baseline, prefix = BASELINES['win32'], 'mouse-637-upgrade'
    facts.update(ok=False, fromVersion=OLD_VERSION, toVersion=VERSION, platform='win32',
                 method='verified Windows package replacement and actual published56/new64 profile processes',
                 baseline={**baseline, 'url': baseline_url(baseline)}, package=candidate_identity(candidate),
                 physicalUserDeviceVerified=False, reportPrefix=prefix)
    old = download_baseline(baseline, root)
    profile, state = root / 'Существующий профиль 56', root / 'profile-probe-state.json'
    target = root / 'Mouse Browser обновление64'
    env, installer = owned_environment(profile), sibling('mouse656-windows-verify.py')
    facts['oldInstallation'] = installer.install(old, target, env, output / (prefix + '-old-install.log'))
    executable = target / 'Mouse Browser.exe'
    facts['ownerSentinel'] = owned_profile_sentinel(profile, create=True)
    facts['oldWrite'] = probe(node, executable, profile, state, output, env, 'write', OLD_VERSION, prefix)
    closed_hash = sha256(profile / 'workspace.json')
    facts['replacement'] = installer.install(candidate, target, env, output / (prefix + '-new-install.log'))
    require(sha256(profile / 'workspace.json') == closed_hash, 'Replacing the application changed its closed profile')
    facts['closedProfileSha256'], facts['closedProfileUnchanged'] = closed_hash, True
    facts['newRead'] = probe(node, executable, profile, state, output, env, 'read', VERSION, prefix)
    before, after = facts['oldWrite']['result'], facts['newRead']['result']
    require(different_profile_processes(before, after) and before['profile'] == after['profile'], 'Independent replacement lost the published profile')
    require(owned_profile_sentinel(profile) == facts['ownerSentinel'], 'Replacement changed the owned process sentinel')
    facts['ownerSentinel']['preserved'] = True
    facts['differentProcesses'], facts['ok'] = True, True


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('package', type=Path)
    parser.add_argument('--from-version', choices=(OLD_VERSION,), default=OLD_VERSION)
    options = parser.parse_args(argv)
    configure_baseline(options.from_version)
    require(os.environ.get('CI') == 'true' and platform.machine().lower() in ('x86_64', 'amd64'), 'Owned Windows x64 CI required')
    candidate, output, node = options.package.resolve(), Path.cwd(), shutil.which('node')
    candidate_identity(candidate)
    require(node is not None, 'Node with built-in WebSocket is required')
    subprocess.run([node, '-e', 'if(typeof WebSocket!=="function")process.exit(1)'], env=probe_environment(os.environ), check=True, timeout=10)
    facts = {'ok': False, 'fromVersion': OLD_VERSION, 'toVersion': VERSION, 'platform': 'win32', 'physicalUserDeviceVerified': False}
    try:
        with owned_upgrade_directory(facts, prefix='mouse665-windows-replacement-') as root:
            transition(candidate, root, output, node, facts)
    except BaseException as error:
        facts.update(ok=False, error={'type': type(error).__name__, 'message': str(error)})
        raise
    finally:
        (output / 'mouse-637-upgrade.json').write_text(json.dumps(facts, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('MOUSE_665_WINDOWS_REAL_656_TO_665_PROFILE_PASS', flush=True)


if __name__ == '__main__':
    main()
