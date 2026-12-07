#!/usr/bin/env python3
"""Replace immutable published Windows56 with the exact Windows64 EXE.

The bounded NSIS installer and separate actual profile processes remain
independent from the Update-button case. No owner profile is opened.
"""
from __future__ import annotations
import argparse
import importlib.util
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys

VERSION = '6.0.64'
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
    name = {'mouse656-fixture.py': 'mouse664-windows-fixture.py',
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
            'Windows64 requires the reviewed published Windows56 predecessor')
    return BASELINES['win32']


def candidate_identity(candidate):
    require(candidate.name == 'Mouse-Browser-6.0.64-Windows-x64.exe', 'Exact Windows64 candidate name required')
    return package_identity(candidate)


def probe_environment(env):
    result = {**env, 'MOUSE_WINDOWS_TEST_PYTHON': str(Path(sys.executable).resolve()),
              'MOUSE_WINDOWS_TEST_DRIVER': str(Path(__file__).with_name('mouse656-windows-verify.py').resolve())}
    for key in ('ELECTRON_RUN_AS_NODE', 'NODE_OPTIONS', 'GH_TOKEN', 'GITHUB_TOKEN', 'APPIMAGE', 'APPDIR'):
        result.pop(key, None)
    return result


def owned_environment(profile):
    env = probe_environment({**os.environ, 'CI': 'true', 'MOUSE_TEST_PROFILE': str(profile)})
    sibling('mouse664-windows-fixture.py').prepare_welcome(profile, env)
    return env


def probe(node, executable, profile, state, output, env, mode, version, prefix, format_=None):
    require(sys.platform == 'win32' and version in (OLD_VERSION, VERSION) and mode in ('write', 'read') and format_ is None,
            'Unreviewed profile probe target')
    config = {'executable': str(executable), 'profile': str(profile), 'output': str(output),
              'state': str(state), 'version': version, 'mode': mode, 'reportPrefix': prefix}
    log = output / (prefix + '-' + mode + '.log')
    with log.open('w', encoding='utf-8') as stream:
        child = subprocess.run([node, str(Path(__file__).with_name('mouse664-windows-profile-upgrade.cjs')), json.dumps(config)],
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
    facts['oldWrite'] = probe(node, executable, profile, state, output, env, 'write', OLD_VERSION, prefix)
    closed_hash = sha256(profile / 'workspace.json')
    facts['replacement'] = installer.install(candidate, target, env, output / (prefix + '-new-install.log'))
    require(sha256(profile / 'workspace.json') == closed_hash, 'Replacing the application changed its closed profile')
    facts['closedProfileSha256'], facts['closedProfileUnchanged'] = closed_hash, True
    facts['newRead'] = probe(node, executable, profile, state, output, env, 'read', VERSION, prefix)
    before, after = facts['oldWrite']['result'], facts['newRead']['result']
    require(before['pid'] != after['pid'] and before['profile'] == after['profile'], 'Independent replacement lost the published profile')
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
        with owned_upgrade_directory(facts, prefix='mouse664-windows-replacement-') as root:
            transition(candidate, root, output, node, facts)
    except BaseException as error:
        facts.update(ok=False, error={'type': type(error).__name__, 'message': str(error)})
        raise
    finally:
        (output / 'mouse-637-upgrade.json').write_text(json.dumps(facts, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('MOUSE_664_WINDOWS_REAL_656_TO_664_PROFILE_PASS', flush=True)


if __name__ == '__main__':
    main()
