#!/usr/bin/env python3
"""Observe unchanged accepted646 Nora stage0; never produce release acceptance."""
from __future__ import annotations
import argparse
import ctypes
import hashlib
import json
import os
from pathlib import Path
import plistlib
import shutil
import signal
import stat
import subprocess
import sys
import time
import zipfile

SOURCE = '3b6971d74985c83369549c075ff7d1d8f0c7d432'
ARCHIVE = {'artifact': 15312083679, 'run': 46265460599, 'attempt': 1,
           'size': 265308348, 'sha256': 'c132a051bd90d1e44e6be7bffb7139bd780a7e0d90b5a77305602d31d46952b5'}
PACKAGES = {
    'Mouse-Browser-6.0.46-mac-arm64.dmg': {'size': 132898331, 'sha256': 'fd94cab33bf4ce8bb7515242c5c85bbf1274ae0bee984739578186686eaa4970'},
    'Mouse-Browser-6.0.46-mac-arm64.zip': {'size': 132948571, 'sha256': '5d6603ddb5be1978c9da1e14798cd4f3e4d69825e22b55f47c3140e0a4513711'},
}
EXE_SHA = '73552f5e8a2e2e45fb0683cf848c45e8b169653dc7e0b72d02fd5aca5edf8d9b'
TOOLS = Path(__file__).resolve().parent


def need(value, message):
    if not value:
        raise ValueError(message)


def sha(file):
    with Path(file).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def write(file, value):
    Path(file).write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
    Path(file).chmod(0o600)


def exact_packages(archive, destination):
    need(archive.is_file() and not archive.is_symlink() and archive.stat().st_size == ARCHIVE['size']
         and sha(archive) == ARCHIVE['sha256'], 'Exact accepted candidate archive hash/size mismatch')
    names = set(PACKAGES) | {'mouse-build.json', 'SHA256SUMS.txt'}
    with zipfile.ZipFile(archive) as source:
        rows = source.infolist()
        need(len(rows) == len(names) and {row.filename for row in rows} == names, 'Candidate archive file set differs')
        need(all(not stat.S_ISLNK(row.external_attr >> 16) and row.file_size <= 160 * 1024**2 for row in rows), 'Unsafe package entry')
        build = json.loads(source.read('mouse-build.json'))
        need((build['version'], build['source'], build['platform'], build['arch']) == ('6.0.46', SOURCE, 'darwin', 'arm64')
             and int(build['runId']) == ARCHIVE['run'] and int(build['runAttempt']) == ARCHIVE['attempt'], 'Candidate source binding differs')
        checksums = dict((line.split()[1], line.split()[0]) for line in source.read('SHA256SUMS.txt').decode().splitlines())
        need(set(checksums) == set(PACKAGES), 'Package checksums file set differs')
        for name, expected in PACKAGES.items():
            with source.open(name) as incoming, (destination / name).open('xb') as outgoing:
                shutil.copyfileobj(incoming, outgoing, 1024 * 1024)
            file = destination / name
            need(file.stat().st_size == expected['size'] and sha(file) == checksums[name] == expected['sha256'], 'Accepted package bytes differ')
    return build


class OwnedBundleProcesses:
    """Kernel executable path, same UID and birth identity; no command/env dump."""
    def __init__(self, bundle):
        self.bundle = bundle.resolve()
        self.identity = (self.bundle.stat().st_dev, self.bundle.stat().st_ino)
        self.executable = self.bundle / 'Contents/MacOS/Mouse Browser'
        self.frameworks = self.bundle / 'Contents/Frameworks'
        self.proc = ctypes.CDLL('/usr/lib/libproc.dylib')
        self.proc.proc_pidpath.argtypes = [ctypes.c_int, ctypes.c_void_p, ctypes.c_uint32]
        self.proc.proc_pidpath.restype = ctypes.c_int

    def snapshot(self):
        info = self.bundle.stat()
        need(not self.bundle.is_symlink() and info.st_uid == os.getuid()
             and (info.st_dev, info.st_ino) == self.identity, 'Owned bundle identity changed')
        result = subprocess.run(['/bin/ps', '-axo', 'pid=,uid=,lstart=,stat='], capture_output=True, text=True, check=True, timeout=5)
        need(len(result.stdout) <= 8 * 1024**2, 'Process inventory exceeded diagnostic limit')
        rows = []
        for line in result.stdout.splitlines():
            fields = line.split()
            need(len(fields) == 8 and fields[0].isdigit() and fields[1].isdigit(), 'Malformed process inventory')
            pid, uid = int(fields[0]), int(fields[1])
            if uid != os.getuid() or 'Z' in fields[-1]:
                continue
            buffer = ctypes.create_string_buffer(4096)
            if self.proc.proc_pidpath(pid, buffer, len(buffer)) <= 0:
                try:
                    os.kill(pid, 0)
                except ProcessLookupError:
                    continue
                raise RuntimeError('A live same-user process could not be inspected')
            executable = Path(buffer.value.decode()).resolve()
            if executable != self.executable and not executable.is_relative_to(self.frameworks):
                continue
            need(pid > 1 and pid != os.getpid(), 'Refusing controller process')
            rows.append({'pid': pid, 'uid': uid, 'started': ' '.join(fields[2:7]), 'executable': str(executable)})
        return rows

    def cleanup(self):
        receipt = {'diagnosticOnly': True, 'releaseAcceptance': False, 'signals': [], 'before': self.snapshot()}
        for sig, duration in [(signal.SIGTERM, 2), (signal.SIGKILL, 1)]:
            for row in self.snapshot():
                current = next((value for value in self.snapshot() if value['pid'] == row['pid']), None)
                if current != row:
                    continue
                try:
                    os.kill(row['pid'], sig)
                except ProcessLookupError:
                    continue
                receipt['signals'].append({**row, 'signal': sig.name})
            deadline = time.monotonic() + duration
            while self.snapshot() and time.monotonic() < deadline:
                time.sleep(.05)
        receipt['after'] = self.snapshot()
        receipt['ownedBundleEmpty'] = not receipt['after']
        need(receipt['ownedBundleEmpty'], 'Owned native process remains after diagnostic cleanup')
        return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    need(sys.platform == 'darwin' and os.environ.get('CI') == 'true', 'Owned Mac CI runner required')
    output = args.output.resolve()
    need(output.is_dir() and not output.is_symlink() and output.stat().st_uid == os.getuid(), 'Owned evidence directory required')
    temp = Path(os.environ['RUNNER_TEMP']).resolve()
    need(output.is_relative_to(temp), 'Evidence must remain inside this CI runner temporary root')
    packages = temp / 'mouse646-nora-packages'; packages.mkdir(mode=0o700)
    installation = temp / 'Установка Mouse'; installation.mkdir(mode=0o700)
    app = installation / 'Mouse Browser.app'
    profile = temp / 'mouse-profiles/accounts645'; profile.mkdir(parents=True, mode=0o700)
    evidence = output / 'account'; evidence.mkdir(mode=0o700)
    facts = {'schema': 1, 'diagnosticOnly': True, 'releaseAcceptance': False, 'source': SOURCE,
             'diagnosticSource': os.environ.get('GITHUB_SHA'), 'run': os.environ.get('GITHUB_RUN_ID'),
             'attempt': os.environ.get('GITHUB_RUN_ATTEMPT'), 'trial': os.environ.get('MOUSE_NORA_TRIAL'),
             'archive': ARCHIVE, 'packages': PACKAGES, 'nativeAcceptanceClaimed': False, 'ok': False}
    processes, mounted = None, False
    mount = temp / 'mouse646-nora-dmg'; mount.mkdir()
    try:
        facts['build'] = exact_packages(args.archive.resolve(), packages)
        facts['fullCandidateArchiveVerified'] = True
        dmg, bundle_zip = [packages / name for name in PACKAGES]
        subprocess.run(['hdiutil', 'attach', str(dmg), '-nobrowse', '-readonly', '-mountpoint', str(mount)], check=True, timeout=60)
        mounted = True
        subprocess.run(['ditto', str(mount / 'Mouse Browser.app'), str(app)], check=True, timeout=60)
        subprocess.run(['hdiutil', 'detach', str(mount)], check=True, timeout=30); mounted = False
        zip_directory = packages / 'zip-app'; zip_directory.mkdir()
        subprocess.run(['ditto', '-x', '-k', str(bundle_zip), str(zip_directory)], check=True, timeout=60)
        executable = app / 'Contents/MacOS/Mouse Browser'; asar = app / 'Contents/Resources/app.asar'
        need(sha(executable) == EXE_SHA, 'Installed executable differs from source native acceptance')
        need(sha(asar) == sha(zip_directory / 'Mouse Browser.app/Contents/Resources/app.asar'), 'DMG and ZIP app.asar differ')
        info = plistlib.loads((app / 'Contents/Info.plist').read_bytes())
        need(info['CFBundleShortVersionString'] == '6.0.46', 'Installed app version differs')
        subprocess.run(['/usr/bin/codesign', '--verify', '--deep', '--strict', str(app)], check=True, timeout=60)
        facts['installed'] = {'bundle': str(app), 'executable': str(executable), 'executableSHA256': sha(executable),
                              'asarSHA256': sha(asar), 'version': info['CFBundleShortVersionString'], 'codesignVerified': True}
        processes = OwnedBundleProcesses(app)
        need(not processes.snapshot(), 'An owned app process was running before this diagnostic')
        config = {'executable': str(executable), 'profile': str(profile), 'output': str(evidence),
                  'asarSHA256': facts['installed']['asarSHA256'], 'packageSHA256': PACKAGES[dmg.name]['sha256']}
        env = {key: value for key, value in os.environ.items() if key not in ('GH_TOKEN', 'GITHUB_TOKEN', 'NODE_OPTIONS', 'ELECTRON_RUN_AS_NODE', 'APPIMAGE', 'APPDIR')}
        env['CI'] = 'true'
        write(output / 'diagnostic.json', facts)
        with (output / 'driver.log').open('x') as log:
            result = subprocess.run(['node', str(TOOLS / 'mouse-646-nora-diagnostic.cjs'), json.dumps(config)],
                                    env=env, stdout=log, stderr=subprocess.STDOUT, timeout=100)
        facts['driverExitCode'] = result.returncode
        facts['observation'] = json.loads((evidence / 'nora-observation.json').read_text())
        need(result.returncode == 0 and facts['observation']['complete'] is True, 'Original Nora observation was not captured')
        facts['ok'] = True
    except Exception as error:
        facts['error'] = {'type': type(error).__name__, 'message': str(error)[:2000]}
    finally:
        if processes:
            try:
                facts['cleanup'] = processes.cleanup()
            except Exception as error:
                facts['cleanupError'] = str(error)[:1500]; facts['ok'] = False
        if app.is_dir():
            facts['installedBytesAfter'] = {'executableSHA256': sha(app / 'Contents/MacOS/Mouse Browser'),
                                            'asarSHA256': sha(app / 'Contents/Resources/app.asar')}
            if facts.get('installed'):
                facts['installedBytesUnchanged'] = all(facts['installedBytesAfter'][key] == facts['installed'][key] for key in ('executableSHA256', 'asarSHA256'))
                if not facts['installedBytesUnchanged']:
                    facts['ok'] = False
        if mounted:
            subprocess.run(['hdiutil', 'detach', str(mount)], check=False, timeout=30)
        write(output / 'diagnostic.json', facts)
    print('MOUSE_646_NORA_DIAGNOSTIC_' + ('OBSERVED' if facts['ok'] else 'ERROR'))
    raise SystemExit(0 if facts['ok'] else 1)


if __name__ == '__main__':
    main()
