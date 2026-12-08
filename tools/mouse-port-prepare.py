#!/usr/bin/env python3
"""Prepare pinned Port tools on the build host, never on an end user's computer."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PINS = {'darwin': ROOT / 'desktop/port-vendor/toolchain.json',
        'win32': ROOT / 'desktop/port-vendor/toolchain-windows.json'}

class HTTPSRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if urllib.parse.urlsplit(newurl).scheme != 'https':
            raise ValueError('Port downloads must remain HTTPS')
        return super().redirect_request(req, fp, code, msg, headers, newurl)

def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()

def download(pin, target):
    if urllib.parse.urlsplit(pin['url']).scheme != 'https':
        raise ValueError('Pinned URL must use HTTPS')
    opener = urllib.request.build_opener(HTTPSRedirect())
    request = urllib.request.Request(pin['url'], headers={'User-Agent': 'Mouse-Port-Build/47'})
    total = 0
    with opener.open(request, timeout=45) as response, target.open('xb') as output:
        while chunk := response.read(1024 * 1024):
            total += len(chunk)
            if total > 96 * 1024 * 1024:
                raise ValueError('Pinned download exceeds build limit')
            output.write(chunk)
    if digest(target) != pin['sha256'] or 'bytes' in pin and target.stat().st_size != pin['bytes']:
        raise ValueError('Pinned Port artifact hash/length mismatch')

def pe_machine(file):
    with file.open('rb') as source:
        header = source.read(64)
        if len(header) != 64 or header[:2] != b'MZ':
            raise ValueError('Bundled Windows tool has no DOS/PE header')
        offset = int.from_bytes(header[60:64], 'little')
        if not 64 <= offset <= min(file.stat().st_size - 24, 1024 * 1024):
            raise ValueError('Bundled Windows tool has an invalid PE offset')
        source.seek(offset)
        coff = source.read(24)
        if len(coff) != 24 or coff[:4] != b'PE\x00\x00':
            raise ValueError('Bundled Windows tool has an invalid PE header')
        return int.from_bytes(coff[4:6], 'little')

def prepare(companion, companion_manifest, output, platform=None):
    platform = platform or sys.platform
    if platform not in PINS or sys.platform != platform:
        raise ValueError('Native Port tools must be verified on their target build OS')
    pin = PINS[platform]
    pins = json.loads(pin.read_text())
    if pins.get('platform') != platform:
        raise ValueError('Port pin platform mismatch')
    source = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    metadata = json.loads(companion_manifest.read_text())
    if metadata.get('schema') != 1 or metadata.get('source', {}).get('commit') != source:
        raise ValueError('Companion must come from this exact checked-out commit')
    if not companion.is_file() or companion.is_symlink() or not 0 < companion.stat().st_size <= 64 * 1024 * 1024:
        raise ValueError('Invalid companion APK')
    if metadata.get('apk', {}).get('sha256') != digest(companion) or metadata['apk'].get('bytes') != companion.stat().st_size:
        raise ValueError('Companion artifact does not match its build receipt')
    output = output.resolve()
    if output != ROOT / 'desktop/port-vendor/runtime' or output.exists():
        raise ValueError('Build output must be the new owned port-vendor/runtime directory')
    with tempfile.TemporaryDirectory(prefix='mouse-port-build-') as temporary:
        scratch = Path(temporary)
        archive = scratch / 'platform-tools.zip'
        server = scratch / 'scrcpy-server.jar'
        download(pins['adb'], archive)
        download(pins['scrcpy']['server'], server)
        output.mkdir(mode=0o755)
        with zipfile.ZipFile(archive) as package:
            names = package.namelist()
            for entry in pins['adb']['extract']:
                if names.count(entry['path']) != 1:
                    raise ValueError('Missing or duplicate pinned ADB entry')
                info = package.getinfo(entry['path'])
                mode = info.external_attr >> 16
                if info.is_dir() or stat.S_ISLNK(mode) or stat.S_IFMT(mode) not in (0, stat.S_IFREG) or info.file_size > 40 * 1024 * 1024:
                    raise ValueError('ADB archive entry must be a bounded regular file')
                target = output / entry['target']
                if target.parent != output:
                    raise ValueError('Unexpected extraction target')
                with package.open(info) as source_file, target.open('xb') as destination:
                    shutil.copyfileobj(source_file, destination)
                target.chmod(int(entry['mode'], 8))
        shutil.copyfile(server, output / 'scrcpy-server.jar')
        shutil.copyfile(ROOT / 'desktop/port-vendor/scrcpy-LICENSE.txt', output / 'scrcpy-LICENSE.txt')
        shutil.copyfile(companion, output / 'companion-unsigned.apk')
        shutil.copyfile(companion_manifest, output / 'companion-build.json')
        shutil.copyfile(pin, output / 'toolchain.json')
        adb = output / ('adb.exe' if platform == 'win32' else 'adb')
        version = subprocess.check_output([str(adb), 'version'], text=True, timeout=8)
        if 'Android Debug Bridge version 1.0.41' not in version or 'Version 37.0.1-' not in version:
            raise ValueError('Bundled ADB version differs from its pinned release')
        binaries = []
        if platform == 'win32':
            for entry in pins['adb']['extract']:
                if 'peMachine' not in entry:
                    continue
                binary = output / entry['target']
                machine = pe_machine(binary)
                if machine != entry['peMachine']:
                    raise ValueError('Bundled Windows tool differs from its pinned PE architecture')
                binaries.append({'name': entry['target'], 'bytes': binary.stat().st_size, 'sha256': digest(binary), 'peMachine': machine})
            if {entry['name'] for entry in binaries} != {'adb.exe', 'AdbWinApi.dll', 'AdbWinUsbApi.dll'}:
                raise ValueError('Bundled Windows ADB requires both pinned DLLs')
            architectures = ['x86']
        else:
            architectures = subprocess.check_output(['lipo', '-archs', str(adb)], text=True, timeout=8).strip().split()
            if 'arm64' not in architectures:
                raise ValueError('Bundled ADB has no arm64 slice')
        receipt = {'schema': 1, 'source': source, 'platform': platform, 'arch': pins['arch'], 'adb': {'sourceSHA256': pins['adb']['sha256'], 'extractedSHA256': digest(adb), 'architectures': architectures, 'binaries': binaries, 'version': version}, 'scrcpy': pins['scrcpy']['server'], 'companion': metadata}
        (output / 'build-receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
    print('MOUSE_647_PINNED_PORT_TOOLS_PREPARED')

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--companion', type=Path, required=True)
    parser.add_argument('--manifest', type=Path, required=True)
    parser.add_argument('--output', type=Path, default=ROOT / 'desktop/port-vendor/runtime')
    parser.add_argument('--platform', choices=tuple(PINS), default=sys.platform)
    args = parser.parse_args()
    prepare(args.companion.resolve(), args.manifest.resolve(), args.output, args.platform)
