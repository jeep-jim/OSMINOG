"""Run the exact installed Mouse92 Control UI with a disposable CI keychain.

The package is copied without alteration. The driver uses a synthetic local
IdentityService and the application's real IPC, so the owner and viewer flows
exercise the same code as the shipped application. No production data is read.
"""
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


def require(value, reason):
    if not value:
        raise ValueError(reason)


def owned_processes(bundle):
    text = subprocess.check_output(['/bin/ps', '-axo', 'pid=,uid=,comm=', '-ww'], text=True, timeout=5)
    owned = []
    for line in text.splitlines():
        match = re.fullmatch(r'\s*(\d+)\s+(\d+)\s+(.+)', line)
        if match and int(match[2]) == os.getuid() and match[3].startswith(str(bundle) + '/'):
            owned.append(int(match[1]))
    return owned


def wait_empty(bundle, seconds=10):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if not owned_processes(bundle):
            return True
        time.sleep(.1)
    return not owned_processes(bundle)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    require((platform.system(), platform.machine()) == ('Darwin', 'arm64')
            and os.environ.get('CI') == os.environ.get('GITHUB_ACTIONS') == 'true'
            and os.getuid() > 0, 'Owned macOS arm64 CI required')
    source, output = args.app.resolve(), args.output.resolve()
    require(source.name == 'Mouse Browser.app' and source.is_dir() and not args.app.is_symlink(),
            'Exact mounted Mouse bundle required')
    require(not output.exists(), 'Fresh Control native evidence directory required')
    output.mkdir(parents=True, mode=0o700)
    root = Path(tempfile.mkdtemp(prefix='mouse692-control-', dir=os.environ['RUNNER_TEMP'])).resolve()
    root.chmod(0o700)
    bundle = root / 'Applications/Mouse Browser.app'
    bundle.parent.mkdir(mode=0o700)
    subprocess.run(['/usr/bin/ditto', str(source), str(bundle)], check=True, timeout=90)
    subprocess.run(['/usr/bin/codesign', '--verify', '--strict', '--deep', str(bundle)], check=True, timeout=60)
    for key, expected in [('CFBundleIdentifier', 'com.osminog.desktop.preview'),
                          ('CFBundleShortVersionString', '6.0.92')]:
        value = subprocess.check_output(['/usr/libexec/PlistBuddy', '-c', 'Print :' + key,
                                         str(bundle / 'Contents/Info.plist')], text=True).strip()
        require(value == expected, 'Installed Control bundle identity differs')
    script = Path(__file__).with_suffix('.cjs')
    path = Path(__file__).with_name('mouse-637-test-keychain.py')
    spec = importlib.util.spec_from_file_location('control92_keychain', path)
    keychains = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(keychains)
    accepted = False
    try:
        with keychains.OwnedTestKeychain(output / 'control-keychain.json') as scope:
            require(not owned_processes(bundle), 'Owned Control bundle already running')
            scope.processes_started()
            try:
                with (output / 'control-driver.log').open('x') as log:
                    result = subprocess.run(['node', str(script), str(root), str(output)],
                                            stdout=log, stderr=subprocess.STDOUT, timeout=300)
                require(result.returncode == 0, 'Installed Control driver failed; inspect bounded fixture evidence')
                require(wait_empty(bundle), 'Owned Control app or helper did not exit')
                scope.confirm_processes_exited()
                raw = json.loads((output / 'control-native.json').read_text())
                require(raw.get('passed') is True and raw.get('native', {}).get('exit') == {'code': 0, 'signal': None},
                        'Control did not complete its normal installed lifecycle')
                accepted = True
            finally:
                if not accepted:
                    # Only exact paths inside this freshly created bundle are
                    # eligible. A forced cleanup never turns the test green.
                    for termination in (signal.SIGTERM, signal.SIGKILL):
                        for pid in owned_processes(bundle):
                            try:
                                os.kill(pid, termination)
                            except ProcessLookupError:
                                pass
                        if wait_empty(bundle, 5):
                            scope.confirm_processes_exited()
                            break
        receipt = json.loads((output / 'control-keychain.json').read_text())
        require(receipt.get('ok') is True and receipt.get('loginKeychainModified') is False,
                'Isolated Control keychain was not restored')
        print('MOUSE_692_CONTROL_NATIVE_OK')
    finally:
        if accepted and not owned_processes(bundle):
            shutil.rmtree(root)


if __name__ == '__main__':
    main()
