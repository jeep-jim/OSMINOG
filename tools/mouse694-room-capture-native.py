"""Exercise room capture in the exact installed Mouse94 app on an isolated Mac.

Only the fixture pages in the shipped native94 module are captured. The wrapper
keeps the original package bytes, a disposable profile and Keychain, normal exit
evidence, and the identities of every raw capture file for independent reading.
"""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import platform
import re
import shutil
import signal
import subprocess
import tempfile


def need(value, reason):
    if not value:
        raise ValueError(reason)


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('.', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def identity(path):
    path = Path(path)
    need(path.is_file() and not path.is_symlink() and path.stat().st_size > 0,
         'Exact installed member or native proof file required')
    with path.open('rb') as stream:
        return {'size': path.stat().st_size, 'sha256': hashlib.file_digest(stream, 'sha256').hexdigest()}


def read(path):
    path = Path(path)
    need(path.is_file() and not path.is_symlink() and 0 < path.stat().st_size <= 1024 * 1024,
         'Missing or oversized native room capture report')
    return json.loads(path.read_text(encoding='utf-8'))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    need((platform.system(), platform.machine()) == ('Darwin', 'arm64')
         and os.environ.get('CI') == os.environ.get('GITHUB_ACTIONS') == 'true'
         and os.getuid() > 0, 'Owned macOS arm64 CI required')
    source = os.environ.get('MOUSE_694_SOURCE', os.environ.get('GITHUB_SHA', ''))
    source_run = os.environ.get('MOUSE_694_SOURCE_RUN', os.environ.get('GITHUB_RUN_ID', ''))
    source_attempt = os.environ.get('MOUSE_694_SOURCE_ATTEMPT', os.environ.get('GITHUB_RUN_ATTEMPT', ''))
    execution = {'source': os.environ.get('GITHUB_SHA', ''), 'run': os.environ.get('GITHUB_RUN_ID', ''),
                 'attempt': os.environ.get('GITHUB_RUN_ATTEMPT', '')}
    need(all(re.fullmatch('[0-9a-f]{40}', value) for value in (source, execution['source']))
         and all(re.fullmatch('[1-9][0-9]*', value) for value in
                 (source_run, source_attempt, execution['run'], execution['attempt'])),
         'Exact source and native execution identities required')
    original, output = args.app.resolve(), args.output.resolve()
    need(original.name == 'Mouse Browser.app' and original.is_dir() and not args.app.is_symlink(),
         'Exact mounted Mouse bundle required')
    need(not output.exists(), 'Fresh room capture proof directory required')
    output.mkdir(parents=True, mode=0o700)
    root = Path(tempfile.mkdtemp(prefix='mouse694-room-capture-', dir=os.environ['RUNNER_TEMP'])).resolve()
    root.chmod(0o700)
    bundle = root / 'Applications/Mouse Browser.app'
    bundle.parent.mkdir(mode=0o700)
    subprocess.run(['/usr/bin/ditto', str(original), str(bundle)], check=True, timeout=90)
    subprocess.run(['/usr/bin/codesign', '--verify', '--strict', '--deep', str(bundle)], check=True, timeout=60)
    for key, expected in [('CFBundleIdentifier', 'com.osminog.desktop.preview'),
                          ('CFBundleShortVersionString', '6.0.94')]:
        value = subprocess.check_output(['/usr/libexec/PlistBuddy', '-c', 'Print :' + key,
                                         str(bundle / 'Contents/Info.plist')], text=True).strip()
        need(value == expected, 'Installed room capture bundle identity differs')
    members = {'executable': 'Contents/MacOS/Mouse Browser', 'asar': 'Contents/Resources/app.asar',
               'nativeAddon': 'Contents/Resources/app.asar.unpacked/mouse-native-menu.node'}
    installed = {name: identity(bundle / member) for name, member in members.items()}
    need(installed == {name: identity(original / member) for name, member in members.items()},
         'Copied room capture application differs from the mounted package')
    executable = bundle / members['executable']
    profile = root / 'Profile'
    (profile / 'mouse-account').mkdir(parents=True, mode=0o700)
    # This selects the guest welcome choice only. It contains no identity,
    # account credential, server grant, Control data or inherited user profile.
    (profile / 'mouse-account/onboarding.json').write_text(
        json.dumps({'v': 1, 'locale': 'ru', 'completed': True}), encoding='utf-8')
    env = {name: value for name, value in os.environ.items()
           if not name.endswith(('_TOKEN', '_SECRET', '_PASSWORD'))
           and name not in {'NODE_OPTIONS', 'ELECTRON_RUN_AS_NODE', 'APPIMAGE', 'APPDIR'}}
    env.update({'CI': 'true', 'MOUSE_TEST_PROFILE': str(profile), 'MOUSE_694_SOURCE': source,
                'MOUSE_694_SOURCE_RUN': source_run, 'MOUSE_694_SOURCE_ATTEMPT': source_attempt})
    lifecycle = load('mouse694-control-native.py')
    keychains = load('mouse-637-test-keychain.py')
    accepted = False
    try:
        with keychains.OwnedTestKeychain(output / 'room-capture-keychain.json') as scope:
            need(not lifecycle.owned_processes(bundle), 'Owned room capture app already running')
            scope.processes_started()
            try:
                with (output / 'room-capture-driver.log').open('x', encoding='utf-8') as log:
                    child = subprocess.Popen([str(executable), '--mouse-694-room-capture-smoke',
                                              '--disable-background-networking',
                                              '--host-resolver-rules=MAP * ~NOTFOUND',
                                              '--force-color-profile=srgb'],
                                             env=env, cwd=output, stdin=subprocess.DEVNULL,
                                             stdout=log, stderr=subprocess.STDOUT)
                    code = child.wait(timeout=150)
                need(code == 0, 'Installed room capture exited unsuccessfully; inspect fixture evidence')
                need(lifecycle.wait_empty(bundle), 'Owned room capture app or helper did not exit')
                scope.confirm_processes_exited()
                raw = read(output / 'room-capture-native.json')
                native = raw.get('native', {})
                need(raw.get('passed') is True and native.get('pid') == child.pid
                     and native.get('packaged') is True and native.get('executable') == str(executable),
                     'The raw capture does not belong to the exact installed process')
                need(installed == {name: identity(bundle / member) for name, member in members.items()},
                     'Native room capture changed installed package bytes')
                reports = {name: identity(output / name) for name in
                           ('room-capture-native.json', 'room-capture-preview.png', 'room-capture-local.png',
                            'room-capture-region.png')}
                receipt = {'schema': 1, 'version': '6.0.94', 'source': source,
                           'sourceRun': source_run, 'sourceAttempt': source_attempt, 'execution': execution,
                           'fixtureOnly': True, 'physicalUserDeviceVerified': False, 'passed': True,
                           'installed': installed, 'files': reports,
                           'native': {'pid': child.pid, 'executable': str(executable),
                                      'sameOwnedExecutable': True, 'exit': {'code': code, 'signal': None}}}
                (output / 'room-capture-install.json').write_text(json.dumps(receipt, indent=2) + '\n', encoding='utf-8')
                accepted = True
            finally:
                if not accepted:
                    # Cleanup can touch only the unique copied application.
                    # A forced termination never satisfies the native gate.
                    for termination in (signal.SIGTERM, signal.SIGKILL):
                        for pid in lifecycle.owned_processes(bundle):
                            try:
                                os.kill(pid, termination)
                            except ProcessLookupError:
                                pass
                        if lifecycle.wait_empty(bundle, 5):
                            scope.confirm_processes_exited()
                            break
        keychain = read(output / 'room-capture-keychain.json')
        need(keychain.get('ok') is True and keychain.get('loginKeychainModified') is False,
             'Isolated room capture Keychain was not restored')
        print('MOUSE_694_ROOM_CAPTURE_NATIVE_OK')
    finally:
        if accepted and not lifecycle.owned_processes(bundle):
            shutil.rmtree(root)


if __name__ == '__main__':
    main()
