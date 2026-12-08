#!/usr/bin/env python3
"""Desktop56: immutable public Mac52/Mac55 or Windows46 to the exact new candidate.

The retained implementation includes unreachable legacy platform branches.
The entry point rejects every platform other than the native unprivileged
macOS arm64 CI runner; existing native lifecycle/profile gates are preserved.
"""
from __future__ import annotations
import argparse
from contextlib import contextmanager
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

VERSION = '6.0.56'
CURRENT_VERSIONS = {'darwin': VERSION, 'win32': VERSION}
OLD_VERSIONS = {'darwin': '6.0.52', 'win32': '6.0.46'}
UPDATER_BLOB = '91ab363f926774825caf8055b2d3d81bf0d51264'
BASELINE_CASES = {
    'darwin': {
        '6.0.52': {'name': 'Mouse-Browser-6.0.52-mac-arm64.dmg', 'tag': 'quadro-macos-v6.0.52-arm64',
                    'size': 146938734, 'sha256': '56892cc67a6469a74a2146286fea9768fc22da4fc58820e2d2fa00ddaa48bca4',
                    'source': 'ca1a125da020ae92b96c81f790bcb3e7ab68fca2'},
        '6.0.55': {'name': 'Mouse-Browser-6.0.55-mac-arm64.dmg', 'tag': 'quadro-macos-v6.0.55-arm64',
                    'size': 147203536, 'sha256': '27c4bc591df4b20ca4863a68ca191f2060052c8eb2a16719dfc8599893b5da3e',
                    'source': 'b04f498c6a5d221e632ba3e9c3e7192364cc4e4e'},
    },
    'win32': {
        '6.0.46': {'name': 'Mouse-Browser-6.0.46-Windows-x64.exe', 'tag': 'mouse-windows-v6.0.46-x64',
                    'size': 114883735, 'sha256': '28cd623f6d848f906940da88081ec26ced1d67a25520fb83fcc50158a42e4808',
                    'source': '3b6971d74985c83369549c075ff7d1d8f0c7d432'},
    },
}
OLD_VERSION = OLD_VERSIONS.get(sys.platform)
BASELINES = {target: dict(cases[OLD_VERSIONS[target]]) for target, cases in BASELINE_CASES.items()}
CLEANUP_RETRY_SECONDS = 10.0
METHOD = 'verified package replacement and actual published predecessor/new profile processes; actual updater tested separately'
LINUX_METHOD = 'unreachable: desktop56 is limited to macOS arm64 and Windows x64'


def configure_baseline(from_version=None):
    global OLD_VERSION
    require(sys.platform in BASELINE_CASES, 'Desktop56 requires native macOS or Windows')
    selected = from_version or OLD_VERSIONS[sys.platform]
    require(selected in BASELINE_CASES[sys.platform], 'Unreviewed published predecessor')
    OLD_VERSION = selected
    BASELINES[sys.platform] = dict(BASELINE_CASES[sys.platform][selected])
    return BASELINES[sys.platform]


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def profile_native_exits_verified(evidence):
    """Both actual profile probes must have observed a successful native exit."""
    rows = [evidence.get(key) for key in ('oldWrite', 'newRead')]
    results = [row.get('result') if isinstance(row, dict) else None for row in rows]
    return all(isinstance(result, dict) and result.get('ok') is True
               and type(result.get('pid')) is int and result['pid'] > 0
               and isinstance(result.get('nativeExit'), dict)
               and type(result.get('nativeExit', {}).get('code')) is int
               and result.get('nativeExit') == {'code': 0, 'signal': None} for result in results)


def cleanup_owned_directory(temporary, evidence, *, native_exit_check=None):
    """Retry only a sharing violation on this owned directory after native exit."""
    started = time.monotonic()
    deadline = started + CLEANUP_RETRY_SECONDS
    check = profile_native_exits_verified if native_exit_check is None else native_exit_check
    check_error = None
    try:
        exited = check(evidence) is True
    except BaseException as error:
        # A broken guard never permits retry, but the ordinary owned cleanup
        # still runs and detaches its finalizer before the guard error escapes.
        exited, check_error = False, error
    receipt = {'ok': False, 'attempts': 0, 'retryBudgetMs': CLEANUP_RETRY_SECONDS * 1000,
               'nativeExitsVerified': exited, 'errors': []}
    if check_error is not None:
        receipt['nativeExitCheckError'] = {'type': type(check_error).__name__, 'message': str(check_error)}
    evidence['cleanup'] = receipt
    last_error = None
    try:
        while True:
            if last_error is not None and time.monotonic() >= deadline:
                raise last_error
            receipt['attempts'] += 1
            try:
                # The standard cleanup detaches its finalizer before rmtree;
                # failed explicit cleanup cannot trigger an unbounded GC retry.
                temporary.cleanup()
            except OSError as error:
                details = {'attempt': receipt['attempts'], 'elapsedMs': round((time.monotonic() - started) * 1000, 3),
                           'type': type(error).__name__, 'winerror': getattr(error, 'winerror', None), 'message': str(error)}
                receipt['errors'].append(details)
                print('MOUSE_638_UPGRADE_CLEANUP_ATTEMPT_FAILED ' + json.dumps(details), flush=True)
                remaining = deadline - time.monotonic()
                if sys.platform != 'win32' or getattr(error, 'winerror', None) != 32 or not exited or remaining <= 0:
                    raise
                last_error = error
                time.sleep(min(0.25, remaining))
                continue
            if last_error is not None and time.monotonic() >= deadline:
                raise TimeoutError('Owned upgrade directory cleanup exceeded its retry deadline')
            if check_error is not None:
                raise check_error
            receipt.update(ok=True, elapsedMs=round((time.monotonic() - started) * 1000, 3))
            print('MOUSE_638_UPGRADE_CLEANUP_PASS ' + json.dumps(receipt), flush=True)
            return
    except BaseException as error:
        evidence['ok'] = False
        receipt.update(elapsedMs=round((time.monotonic() - started) * 1000, 3),
                       error={'type': type(error).__name__, 'winerror': getattr(error, 'winerror', None), 'message': str(error)})
        print('MOUSE_638_UPGRADE_CLEANUP_FAIL ' + json.dumps(receipt), flush=True)
        raise


@contextmanager
def owned_upgrade_directory(evidence, *, prefix='mouse637-upgrade-', native_exit_check=None):
    temporary = tempfile.TemporaryDirectory(prefix=prefix, dir=os.environ.get('RUNNER_TEMP'))
    try:
        yield Path(temporary.name)
    except BaseException as body_error:
        evidence['ok'] = False
        try:
            cleanup_owned_directory(temporary, evidence, native_exit_check=native_exit_check)
        except BaseException as cleanup_error:
            body_error.add_note('Owned upgrade directory cleanup also failed: ' + str(cleanup_error))
        raise
    else:
        cleanup_owned_directory(temporary, evidence, native_exit_check=native_exit_check)


def sha256(file):
    with Path(file).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def sibling(name):
    spec = importlib.util.spec_from_file_location('mouse637_' + name.replace('-', '_'),
                                                 Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def package_identity(candidate):
    require(candidate.is_file() and not candidate.is_symlink(), 'Verified candidate package missing')
    require(50 * 1024**2 <= candidate.stat().st_size <= 512 * 1024**2, 'Unexpected candidate package size')
    return {'name': candidate.name, 'size': candidate.stat().st_size, 'sha256': sha256(candidate)}


def baseline_url(baseline):
    return 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/' + baseline['tag'] + '/' + baseline['name']


def download_baseline(baseline, root):
    old = root / baseline['name']
    with urllib.request.urlopen(baseline_url(baseline), timeout=90) as response, old.open('xb') as saved:
        require(response.status == 200, 'Published baseline HTTP request failed')
        received = 0
        for chunk in iter(lambda: response.read(1024 * 1024), b''):
            received += len(chunk)
            require(received <= baseline['size'], 'Published baseline exceeds immutable size')
            saved.write(chunk)
    require(old.stat().st_size == baseline['size'] and sha256(old) == baseline['sha256'],
            'Published predecessor package bytes differ')
    return old


def mac_install(package, target, root, version, name):
    mount = root / ('mount-' + name)
    mount.mkdir()
    subprocess.run(['/usr/bin/hdiutil', 'attach', str(package), '-nobrowse', '-readonly', '-mountpoint', str(mount)], check=True, timeout=60)
    try:
        source = mount / 'Mouse Browser.app'
        subprocess.run(['/usr/bin/codesign', '--verify', '--deep', '--strict', str(source)], check=True, timeout=60)
        actual = subprocess.check_output(['/usr/libexec/PlistBuddy', '-c', 'Print :CFBundleShortVersionString',
                                          str(source / 'Contents/Info.plist')], text=True).strip()
        require(actual == version, 'Mounted native bundle has wrong version')
        if target.exists():
            target.rename(target.with_name('Previous Mouse Browser.app'))
        target.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(['/usr/bin/ditto', str(source), str(target)], check=True, timeout=90)
        subprocess.run(['/usr/bin/codesign', '--verify', '--deep', '--strict', str(target)], check=True, timeout=60)
        return target / 'Contents/MacOS/Mouse Browser'
    finally:
        subprocess.run(['/usr/bin/hdiutil', 'detach', str(mount)], check=True, timeout=30)


def appimage_replace(package, target):
    require(os.getuid() > 0 and not target.is_symlink(), 'AppImage target must belong to the owned unprivileged fixture')
    if target.exists():
        require(target.stat().st_uid == os.getuid(), 'Existing AppImage is not owned by this runner')
    staged = target.with_name(target.name + '.next')
    require(not staged.exists() and not staged.is_symlink(), 'Owned AppImage staging path already exists')
    shutil.copyfile(package, staged)
    staged.chmod(0o700)
    require(sha256(staged) == sha256(package), 'Copied AppImage differs from verified package')
    os.replace(staged, target)
    require(target.stat().st_uid == os.getuid() and os.access(target, os.X_OK) and sha256(target) == sha256(package),
            'Atomic AppImage replacement failed')
    return {'method': 'user-owned AppImage atomic replacement', 'target': str(target), 'uid': os.getuid(),
            'size': target.stat().st_size, 'sha256': sha256(target), 'executable': True}


def probe(node, executable, profile, state, output, env, mode, version, prefix, format_=None):
    config = {'executable': str(executable), 'profile': str(profile), 'output': str(output),
              'state': str(state), 'version': version, 'mode': mode, 'reportPrefix': prefix}
    if format_ is not None:
        config['packageFormat'] = format_
    log = output / (prefix + '-' + mode + '.log')
    with log.open('w', encoding='utf-8') as stream:
        result = subprocess.run([node, str(Path(__file__).with_name('mouse656-profile-upgrade.cjs')), json.dumps(config)],
                                cwd=output, env=env, stdout=stream, stderr=subprocess.STDOUT, timeout=100)
    text = log.read_text(encoding='utf-8', errors='replace')
    print(text, flush=True)
    require(result.returncode == 0 and 'MOUSE_637_UPGRADE_PROFILE_' + mode.upper() + '_PASS' in text.splitlines(),
            'Actual predecessor-to637 profile process failed: ' + mode)
    native_file = output / (prefix + '-' + mode + '.json')
    native = json.loads(native_file.read_text(encoding='utf-8'))
    require(native.get('ok') is True and native.get('version') == version and native.get('platform') == sys.platform,
            'Profile evidence belongs to another native version')
    return {'report': native_file.name, 'reportSha256': sha256(native_file), 'log': log.name,
            'logSha256': sha256(log), 'result': native}


def transition(candidate, baseline, root, output, node, format_=None, facts=None):
    root.mkdir(parents=True, exist_ok=True)
    prefix = 'mouse-637-upgrade' + ('-' + format_ if format_ else '')
    facts = {} if facts is None else facts
    facts.update({'ok': False, 'fromVersion': OLD_VERSION, 'toVersion': VERSION, 'platform': sys.platform,
             'method': LINUX_METHOD if sys.platform == 'linux' else METHOD,
             'baseline': {**baseline, 'url': baseline_url(baseline)}, 'package': package_identity(candidate),
             'physicalUserDeviceVerified': False, 'reportPrefix': prefix})
    if format_ is not None:
        facts['format'] = format_
    old = download_baseline(baseline, root)
    profile, state = root / 'Существующий профиль предыдущей версии', root / 'profile-probe-state.json'
    target = root / ('Приложения/Mouse Browser.app' if sys.platform == 'darwin' else 'Previous Mouse в637')
    env = {**os.environ, 'CI': 'true', 'MOUSE_TEST_PROFILE': str(profile)}
    if sys.platform == 'win32':
        sibling('mouse656-fixture.py').prepare_welcome(profile, env)
    for key in ('ELECTRON_RUN_AS_NODE', 'APPIMAGE', 'APPDIR', 'GH_TOKEN', 'GITHUB_TOKEN'):
        env.pop(key, None)
    if sys.platform == 'win32':
        installer = sibling('mouse-windows-verify.py')
        facts['oldInstallation'] = installer.install(old, target, env, output / (prefix + '-old-install.log'))
        executable = target / 'Mouse Browser.exe'
    elif sys.platform == 'darwin':
        executable = mac_install(old, target, root, OLD_VERSION, 'old')
    elif format_ == 'deb':
        installer = sibling('mouse-linux-verify.py')
        facts['oldInstallation'] = installer.install_deb(old, output, prefix + '-old-install.log', expected_version=OLD_VERSION)
        executable = installer.installed_executable()
    else:
        require(format_ == 'appimage', 'Unknown Linux package format')
        target = root / 'Mouse Browser.AppImage'
        facts['oldInstallation'] = appimage_replace(old, target)
        executable = target
    facts['oldWrite'] = probe(node, executable, profile, state, output, env, 'write', OLD_VERSION, prefix, format_)
    closed_hash = sha256(profile / 'workspace.json')
    if sys.platform == 'win32':
        facts['replacement'] = installer.install(candidate, target, env, output / (prefix + '-new-install.log'))
    elif sys.platform == 'darwin':
        executable = mac_install(candidate, target, root, VERSION, 'new')
    elif format_ == 'deb':
        facts['replacement'] = installer.install_deb(candidate, output, prefix + '-new-install.log', expected_version=VERSION)
        executable = installer.installed_executable()
    else:
        facts['replacement'] = appimage_replace(candidate, target)
    require(sha256(profile / 'workspace.json') == closed_hash, 'Replacing the application changed its closed profile')
    facts['closedProfileSha256'], facts['closedProfileUnchanged'] = closed_hash, True
    facts['newRead'] = probe(node, executable, profile, state, output, env, 'read', VERSION, prefix, format_)
    before, after = facts['oldWrite']['result'], facts['newRead']['result']
    require(before['pid'] != after['pid'], 'Upgrade reused the old native process')
    require(before['profile'] == after['profile'], 'The actual published predecessor profile changed across package replacement')
    facts['differentProcesses'], facts['ok'] = True, True
    return facts


def main(argv=None):
    require(sys.platform in ('darwin', 'win32'), 'Desktop56 is Mac arm64 and Windows x64 only')
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('package', type=Path, help='Mac/Windows package, or Linux directory containing both formats')
    parser.add_argument('--from-version', choices=('6.0.52', '6.0.55', '6.0.46'))
    args = parser.parse_args(argv)
    configure_baseline(args.from_version)
    require(platform.machine().lower() in (('arm64', 'aarch64') if sys.platform == 'darwin' else ('x86_64', 'amd64')), 'Native desktop architecture differs')
    require(sys.platform in BASELINES and os.environ.get('CI') == 'true', 'Native CI installation runner required')
    if sys.platform == 'linux':
        require(os.getuid() > 0 and platform.machine() == 'x86_64' and os.environ.get('DISPLAY'),
                'Linux upgrade requires an owned unprivileged x64 X11 desktop')
    candidate, output = args.package.resolve(), Path.cwd()
    node = shutil.which('node')
    require(node is not None, 'The profile probe requires Node with built-in WebSocket')
    subprocess.run([node, '-e', 'if(typeof WebSocket!=="function")process.exit(1)'], check=True, timeout=10)
    report = output / 'mouse-637-upgrade.json'
    evidence = {'ok': False, 'fromVersion': OLD_VERSION, 'toVersion': VERSION, 'platform': sys.platform,
                'physicalUserDeviceVerified': False}
    try:
        with owned_upgrade_directory(evidence) as root:
            if sys.platform == 'linux':
                require(candidate.is_dir(), 'Linux upgrade requires both candidate packages')
                packages = {format_: candidate / ('Mouse-Browser-' + VERSION + '-Linux-x64.' + extension)
                            for format_, extension in (('deb', 'deb'), ('appimage', 'AppImage'))}
                evidence.update(method=LINUX_METHOD, firstLinuxRelease=False, previousVersion=OLD_VERSION,
                                packages={file.name: {key: value for key, value in package_identity(file).items() if key != 'name'}
                                          for file in packages.values()}, formats={})
                for format_, file in packages.items():
                    evidence['formats'][format_] = {}
                    transition(file, BASELINES['linux'][format_], root / format_, output, node, format_, evidence['formats'][format_])
                    report.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
                evidence['ok'] = True
            else:
                transition(candidate, BASELINES[sys.platform], root, output, node, facts=evidence)
    except Exception as error:
        evidence['ok'] = False
        evidence['error'] = {'type': type(error).__name__, 'message': str(error)}
        raise
    finally:
        report.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    current_label = '6' + VERSION.rsplit('.', 1)[-1]
    print('MOUSE_' + current_label + '_REAL_6' + OLD_VERSION.rsplit('.', 1)[-1] + '_TO_' + current_label + '_PROFILE_PASS', flush=True)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
