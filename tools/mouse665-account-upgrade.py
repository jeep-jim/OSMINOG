#!/usr/bin/env python3
"""Actual signed-in immutable Mac64 -> exact Mac65 package replacement.

The existing updater-button gate remains independent. This fixture does not
modify either ASAR, forge account records or write a synthetic vault. All
account/vault writes go through the installed application's existing native IPC.
"""
from __future__ import annotations
import argparse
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
import time
import urllib.request


def load(name):
    spec = importlib.util.spec_from_file_location('signed65_' + name.replace('-', '_').replace('.', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def stop_owned_native(executable):
    """A timed-out driver cannot leave its own detached relaunch child running."""
    executable = str(executable)

    def current():
        text = subprocess.check_output(['/bin/ps', '-axo', 'pid=,uid=,comm=', '-ww'], text=True, timeout=5)
        found = []
        for line in text.splitlines():
            match = re.fullmatch(r'\s*(\d+)\s+(\d+)\s+(.+)', line)
            if match and int(match[2]) == os.getuid() and match[3] == executable:
                found.append(int(match[1]))
        return found

    initial = current()
    for termination in (signal.SIGTERM, signal.SIGKILL):
        for pid in current():
            try:
                os.kill(pid, termination)
            except ProcessLookupError:
                pass
        deadline = time.monotonic() + 5
        while current() and time.monotonic() < deadline:
            time.sleep(.1)
        if not current():
            return initial
    raise RuntimeError('Owned signed-upgrade native process did not exit; private directory retained')


def run(args):
    upgrade, owner, reader = load('mouse665-upgrade.py'), load('mouse665-owner-native.py'), load('mouse665-account-upgrade-evidence.py')
    need, read, write, digest, identity = owner.need, owner.read, owner.write, owner.digest, owner.identity
    need((platform.system(), platform.machine()) == ('Darwin', 'arm64') and os.getuid() > 0 and os.environ.get('CI') == 'true', 'native unprivileged macOS arm64 CI required')
    package, output, tree = Path(args.package).resolve(), Path(args.output).resolve(), Path(args.source_tree).resolve()
    binding = owner.support.source_identity(args.source, args.run, args.attempt)
    execution = owner.execution_identity(binding, os.environ)
    need(package.name == 'Mouse-Browser-6.0.65-mac-arm64.dmg', 'exact Mac65 package name required')
    need(subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() == binding['sha'], 'source checkout must match the reviewed source')
    need(not output.exists(), 'fresh signed upgrade evidence directory required')
    output.mkdir(parents=True, mode=0o700)
    root = Path(tempfile.mkdtemp(prefix='mouse665-signed-upgrade-', dir=os.environ['RUNNER_TEMP']))
    root.chmod(0o700)
    env = {key: value for key, value in os.environ.items() if not key.endswith(('_TOKEN', '_SECRET', '_PASSWORD')) and key not in ('NODE_OPTIONS', 'ELECTRON_RUN_AS_NODE', 'APPIMAGE', 'APPDIR')}
    summary = {'schema': 1, 'version': '6.0.65', 'fixtureOnly': True, 'physicalUserDeviceVerified': False, 'passed': False,
               'actualSignedIn64Upgrade': False, 'method': 'verified package replacement; actual published64 account/vault creation and installed65 cold read; updater button tested separately',
               'source': binding, 'execution': execution, 'package': identity(package), 'sourceFileHashes': reader.source_hashes(tree), 'startedAt': int(time.time() * 1000)}
    fixture = None
    try:
        baseline = upgrade.configure_baseline('6.0.64')
        summary['baseline'] = dict(baseline)
        if args.baseline_package:
            old_package = Path(args.baseline_package).resolve()
            need(old_package.is_file() and not old_package.is_symlink() and old_package.name == baseline['name'], 'published baseline cache missing')
            need(old_package.stat().st_size == baseline['size'] and digest(old_package) == baseline['sha256'], 'cached baseline differs from immutable64 bytes')
        else:
            old_package = upgrade.download_baseline(baseline, root)
        target = root / 'Applications/Mouse Browser.app'
        descriptor, state, profile = root / 'identity-private.json', root / 'upgrade-private.json', root / 'Profile'
        profile.mkdir(mode=0o700)
        with (output / 'owner-fixture.log').open('x') as stream:
            fixture = subprocess.Popen(['node', str(tree / 'tools/mouse665-owner-fixture.cjs'), str(root), str(descriptor), str(output)], cwd=tree, env=env, stdout=stream, stderr=subprocess.STDOUT)
        deadline = time.monotonic() + 20
        while not descriptor.exists() and fixture.poll() is None and time.monotonic() < deadline:
            time.sleep(.05)
        service = read(descriptor)
        need(fixture.poll() is None and service['pid'] == fixture.pid and service.get('fixtureOnly') is True, 'owned identity service did not start')

        def installed(executable):
            return {'executableSha256': digest(executable), 'asarSha256': digest(target / 'Contents/Resources/app.asar'),
                    'nativeAddonSha256': digest(target / 'Contents/Resources/app.asar.unpacked/mouse-native-menu.node')}

        def drive(mode, executable, package_fact, version, installed_fact):
            config = {'executable': str(executable), 'profile': str(profile), 'output': str(output), 'state': str(state), 'descriptor': str(descriptor),
                      'mode': mode, 'version': version, 'source': binding, 'execution': execution, 'package': package_fact, 'installed': installed_fact}
            name = 'account-upgrade' + version.split('.')[-1]
            with (output / (name + '.log')).open('x') as stream:
                result = subprocess.run(['node', str(tree / 'tools/mouse665-account-upgrade.cjs'), json.dumps(config)], cwd=tree, env=env,
                                        stdout=stream, stderr=subprocess.STDOUT, timeout=180)
            need(result.returncode == 0, name + ' installed fixture failed; inspect the retained sanitized log')
            raw = read(output / (name + '.json'))
            need(raw.get('ok') is True and raw.get('nativeExit') == {'code': 0, 'signal': None}, name + ' has no actual successful native exit')
            return raw

        executable = upgrade.mac_install(old_package, target, root, '6.0.64', 'signed64')
        summary['installed64'] = installed(executable)
        old = drive('write', executable, {key: baseline[key] for key in ('name', 'size', 'sha256')}, '6.0.64', summary['installed64'])
        need(fixture.poll() is None, 'identity fixture exited after the predecessor')
        primary = Path(old['directory']) / 'mouse-credentials.enc'
        need(primary.is_relative_to(profile), 'predecessor account directory escaped the owned profile')
        protected_before = {'size': primary.stat().st_size, 'sha256': digest(primary)}
        need(protected_before == {key: old['primaryClosed'][key] for key in ('size', 'sha256')}, 'closed predecessor vault bytes differ')
        executable = upgrade.mac_install(package, target, root, '6.0.65', 'signed65')
        protected_after = {'size': primary.stat().st_size, 'sha256': digest(primary)}
        need(protected_after == protected_before, 'package replacement changed the closed encrypted vault')
        summary['replacement'] = {'before': protected_before, 'after': protected_after, 'accountId': old['account']['accountId'],
                                  'directory': old['directory'], 'at': int(time.time() * 1000)}
        summary['installed65'] = installed(executable)
        request = urllib.request.Request(service['controlURL'], data=b'{"deny":true}', headers={'Authorization': 'Bearer ' + service['controlToken'], 'Content-Type': 'application/json'}, method='POST')
        with urllib.request.urlopen(request, timeout=5) as response:
            need(response.status == 200 and json.loads(response.read()) == {'ok': True, 'deny': True}, 'cold signed profile denial control failed')
        summary['coldNetworkDeniedAt'] = int(time.time() * 1000)
        drive('read', executable, summary['package'], '6.0.65', summary['installed65'])
        fixture.terminate()
        need(fixture.wait(timeout=10) == 0, 'identity fixture did not close cleanly')
        fixture = None
        summary.update(passed=True, actualSignedIn64Upgrade=True, completedAt=int(time.time() * 1000))
        summary['artifacts'] = reader.inventory(output)
        write(output / 'account665-upgrade.json', summary)
        reader.verify(output, package, tree, binding, execution)
        print('MOUSE_665_SIGNED_ACCOUNT_UPGRADE_PASS', flush=True)
    except BaseException as error:
        summary.update(passed=False, actualSignedIn64Upgrade=False, failure={'type': type(error).__name__, 'message': str(error)}, completedAt=int(time.time() * 1000))
        summary['artifacts'] = reader.inventory(output)
        write(output / 'account665-upgrade.json', summary)
        raise
    finally:
        if fixture is not None and fixture.poll() is None:
            fixture.terminate()
            try:
                fixture.wait(timeout=10)
            except subprocess.TimeoutExpired:
                fixture.kill()
                fixture.wait(timeout=5)
        # The driver normally proves all exits. This bounded cleanup also
        # covers subprocess.run terminating the driver before its finally ran.
        leftovers = stop_owned_native(root / 'Applications/Mouse Browser.app/Contents/MacOS/Mouse Browser')
        unexpected_native = bool(leftovers and summary['passed'])
        if unexpected_native:
            summary.update(passed=False, actualSignedIn64Upgrade=False, failure={'type': 'NativeCleanup', 'message': 'A native process outlived its claimed successful exit'})
            write(output / 'account665-upgrade.json', summary)
        # Remove only this fixture's private credentials/data after native exit.
        shutil.rmtree(root)
        if unexpected_native:
            raise RuntimeError('A signed migration process outlived its successful exit')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('package')
    parser.add_argument('--output', required=True)
    parser.add_argument('--baseline-package')
    parser.add_argument('--source-tree', default=str(Path(__file__).resolve().parents[1]))
    parser.add_argument('--source', required=True)
    parser.add_argument('--run', required=True)
    parser.add_argument('--attempt', required=True)
    run(parser.parse_args())


if __name__ == '__main__':
    main()
