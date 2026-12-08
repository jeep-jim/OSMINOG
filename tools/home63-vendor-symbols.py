#!/usr/bin/env python3
"""Read five fixed Source28 SDK DSOs; never run or accept an application test."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import struct
import subprocess
import tempfile
import time
import zipfile

AVD = 'mouse-home60-source'
SOURCE = '271fc80d994be3718a4e351478e078a9cebe9b0c'
PLATFORM_HELPER_SHA256 = '0dc728811000c3839f23ecce0f6a5a406b9c71249a6702f30f1aa4d85bf7d2b5'
PROFILE_GZIP_SHA256 = '42466ebafe69fcd210aa8f562bf703f3fa30225948e27552a955b21a2e01b05a'
MAX_DSO_BYTES = 4 * 1024**2
MAX_CONTENT_BYTES = 30 * 1024**2
MAX_ARCHIVE_BYTES = 31 * 1024**2  # Reserve headroom below the 32 MiB outer artifact budget.
MODULES = (
    ('/vendor/lib64/libGLESv2_enc.so', '5a0a067795af2fae2b49b57d138fcdd2', '77060A5AAF95AE2F2B49B57D138FCDD20', 999996),
    ('/vendor/lib64/libOpenglSystemCommon.so', '6dd141487dd526bb1a1a87970b0fd881', '4841D16DD57DBB261A1A87970B0FD8810', 114824),
    ('/vendor/lib64/egl/libEGL_emulation.so', '973ca4c519f4bc05637a8fb444d96f05', 'C5A43C97F41905BC637A8FB444D96F050', 132393),
    ('/apex/com.android.runtime/lib64/bionic/libc.so', 'fcb82240218d1473de1e3d2137c0be35', '4022B8FC8D217314DE1E3D2137C0BE350', 1144156),
    ('/vendor/lib64/lib_renderControl_enc.so', '68ed32e942105df6d94345d3c288ae05', 'E932ED681042F65DD94345D3C288AE050', 98312),
)


def need(condition, message):
    if not condition:
        raise ValueError(message)


def elf_identity(raw):
    need(64 <= len(raw) <= MAX_DSO_BYTES and raw[:7] == b'\x7fELF\x02\x01\x01', 'Expected a bounded ELF64 little-endian file')
    header = struct.unpack_from('<16sHHIQQQIHHHHHH', raw)
    need(header[1:4] == (3, 62, 1) and header[8] == 64 and header[9] == 56, 'Expected x86_64 ET_DYN with standard ELF64 headers')
    phoff, phnum = header[5], header[10]
    need(0 < phnum <= 128 and phoff + phnum * 56 <= len(raw), 'Invalid ELF program headers')
    loads, ids = [], set()
    for i in range(phnum):
        kind, flags, offset, address, _, size, memory, alignment = struct.unpack_from('<IIQQQQQQ', raw, phoff + 56 * i)
        need(offset + size <= len(raw), 'ELF segment exceeds file')
        if kind == 1:
            need(size <= memory, 'ELF load file size exceeds memory span')
            loads.append({'virtualAddress': address, 'fileOffset': offset, 'fileSize': size,
                          'memorySize': memory, 'flags': flags, 'alignment': alignment})
        if kind == 4:
            pos, end = offset, offset + size
            while pos + 12 <= end:
                namesz, descsz, note_type = struct.unpack_from('<III', raw, pos)
                pos += 12
                name_end = pos + namesz
                desc_start = (name_end + 3) & ~3
                desc_end = desc_start + descsz
                need(desc_end <= end, 'ELF note exceeds segment')
                if raw[pos:name_end].rstrip(b'\0') == b'GNU' and note_type == 3:
                    need(16 <= descsz <= 64, 'Unexpected GNU build-ID length')
                    ids.add(raw[desc_start:desc_end].hex())
                pos = (desc_end + 3) & ~3
    need(loads and len(ids) == 1, 'Missing or ambiguous GNU build ID/load segments')
    build_id = ids.pop()
    ident = bytes.fromhex(build_id)[:16]
    breakpad = (ident[:4][::-1] + ident[4:6][::-1] + ident[6:8][::-1] + ident[8:]).hex().upper() + '0'
    low = min(x['virtualAddress'] for x in loads)
    high = max(x['virtualAddress'] + x['memorySize'] for x in loads)
    return {'gnuBuildId': build_id, 'breakpadId': breakpad, 'loadVirtualStart': low,
            'loadVirtualEnd': high, 'loadVirtualSpan': high - low, 'loadSegments': loads}


def validate_identity(result, expected):
    remote, code_id, breakpad, span = expected
    need(result['gnuBuildId'] == code_id, 'GNU build ID differs from Source28 profile: ' + remote)
    need(result['breakpadId'] == breakpad, 'Breakpad ID differs from Source28 profile: ' + remote)
    need(result['loadVirtualStart'] == 0 and result['loadVirtualSpan'] == span, 'ELF load span differs from Source28 profile: ' + remote)
    return result


def package_output(output):
    files = sorted(p for p in output.rglob('*') if p.is_file())
    need(files and len(files) <= 80, 'Unexpected evidence file count')
    need(all(not p.is_symlink() for p in output.rglob('*')), 'Evidence must not contain symlinks')
    need(sum(p.stat().st_size for p in files) <= MAX_CONTENT_BYTES, 'Evidence exceeds content byte budget')
    target = output.with_suffix('.zip')
    need(not target.exists(), 'Refusing to overwrite an existing archive')
    with zipfile.ZipFile(target, 'x', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for path in files:
            archive.write(path, path.relative_to(output).as_posix())
    need(target.stat().st_size <= MAX_ARCHIVE_BYTES, 'Archive exceeds byte budget')
    return target


def collect(output):
    need(not output.exists() and not output.is_symlink(), 'Use a fresh owned output directory')
    output.mkdir(parents=True)
    receipt = {'schema': 'mouse-home63-source28-sdk-module-capture/v1', 'diagnosticOnly': True,
               'passed': False, 'fullAcceptance': False, 'performanceMeasured': False,
               'applicationInstalledOrLaunched': False, 'profileSource': SOURCE,
               'profileRunId': 47974419508, 'profileNativeArtifactId': 16130036666,
               'profileGzipSha256': PROFILE_GZIP_SHA256, 'harnessSource': os.environ.get('GITHUB_SHA'),
               'harnessRunId': os.environ.get('GITHUB_RUN_ID'), 'harnessRunAttempt': os.environ.get('GITHUB_RUN_ATTEMPT'),
               'captureVerified': False, 'modules': [], 'commands': [],
               'maximumContentBytes': MAX_CONTENT_BYTES, 'maximumInnerArchiveBytes': MAX_ARCHIVE_BYTES,
               'maximumOuterArtifactBytes': 32 * 1024**2,
               'limits': ['Module ID/span association does not compare previously loaded bytes.',
                          'This job records SDK files only, without application or performance acceptance.',
                          'Installed image metadata is verified; the full official system-image ZIP is not rehashed.']}
    deadline = time.monotonic() + 150

    def save(name, raw, maximum=256 * 1024):
        need(0 < len(raw) <= maximum, 'Missing or oversized evidence: ' + name)
        path = output / name
        need(not path.exists() and not path.is_symlink(), 'Duplicate evidence path')
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)

    def command(arguments, timeout=15, limit=256 * 1024):
        remaining = deadline - time.monotonic()
        need(remaining > 0, 'Module capture deadline exceeded')
        result = subprocess.run(arguments, capture_output=True, timeout=min(timeout, remaining))
        record = {'arguments': arguments, 'exitCode': result.returncode,
                  'stdoutBytes': len(result.stdout), 'stderrBytes': len(result.stderr)}
        receipt['commands'].append(record)
        need(len(result.stdout) <= limit and len(result.stderr) <= 8192, 'Oversized command response')
        if result.returncode:
            record['error'] = result.stderr.decode('utf-8', 'replace')[:1024]
        need(result.returncode == 0, 'Command failed: ' + arguments[0])
        return result.stdout

    def remote_identity(path):
        size_raw = command(['adb', 'shell', 'stat', '-L', '-c', '%s', path], limit=128).decode().strip()
        need(size_raw.isdecimal() and 0 < int(size_raw) <= MAX_DSO_BYTES, 'Missing or oversized guest module')
        digest = command(['adb', 'shell', 'sha256sum', path], limit=512).decode().strip()
        match = re.fullmatch(r'([0-9a-f]{64})\s+' + re.escape(path), digest)
        need(match is not None, 'Guest module digest response does not bind the fixed path')
        return {'bytes': int(size_raw), 'sha256': match.group(1)}

    try:
        helper = Path(__file__).with_name('home60-android-platform.py')
        need(hashlib.sha256(helper.read_bytes()).hexdigest() == PLATFORM_HELPER_SHA256, 'Platform verifier changed')
        spec = importlib.util.spec_from_file_location('home60_platform', helper)
        platform = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(platform)
        receipt['platform'] = platform.capture_platform(output, AVD)
        need(command(['adb', 'shell', 'id', '-u'], limit=128).strip() == b'2000', 'Guest capture requires the ordinary shell UID')
        receipt['guestShellUid'] = 2000
        emulator = str(Path(os.environ['ANDROID_HOME']) / 'emulator/emulator')
        save('emulator-version.txt', command([emulator, '-no-window', '-version'], limit=16384))
        save('readelf-version.txt', command(['readelf', '--version'], limit=16384))
        save('guest-kernel.txt', command(['adb', 'shell', 'uname', '-a'], limit=4096))
        receipt['guestBootTransport'] = command(['adb', 'shell', 'getprop', 'ro.boot.hardware.gltransport'], limit=128).decode().strip()
        need(receipt['guestBootTransport'] == 'pipe', 'Extraction job must retain the normal pipe transport')
        for expected in MODULES:
            remote = expected[0]
            name = Path(remote).name
            before = remote_identity(remote)
            with tempfile.TemporaryDirectory(prefix='mouse63-vendor-pull-', dir=output.parent) as temporary:
                pulled = Path(temporary) / name
                command(['adb', 'pull', remote, str(pulled)], timeout=30, limit=16384)
                need(pulled.is_file() and not pulled.is_symlink(), 'ADB pull did not create an ordinary file')
                with pulled.open('rb') as stream:
                    raw = stream.read(MAX_DSO_BYTES + 1)
                need(0 < len(raw) <= MAX_DSO_BYTES, 'Pulled module exceeds byte budget')
            after = remote_identity(remote)
            actual = {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
            need(before == after == actual, 'Guest module changed or pulled bytes differ')
            save('modules/' + name, raw, MAX_DSO_BYTES)
            identity = elf_identity(raw)
            local = str(output / 'modules' / name)
            notes = command(['readelf', '--wide', '--notes', local], limit=65536)
            ids = re.findall(rb'Build ID:\s*([0-9a-fA-F]+)', notes)
            save('readelf/' + name + '.notes.txt', notes, 65536)
            record = {'path': remote, **actual, **identity,
                      'profileCodeId': expected[1], 'profileBreakpadId': expected[2],
                      'profileVirtualSpan': expected[3], 'profileOffset': 0,
                      'guestBefore': before, 'guestAfter': after,
                      'readelfGnuIds': [value.decode().lower() for value in ids],
                      'readelfGnuIdConfirmed': False, 'source28ProfileIdentityMatched': False}
            receipt['modules'].append(record)
            need(set(record['readelfGnuIds']) == {identity['gnuBuildId']}, 'readelf GNU note does not corroborate the ID')
            record['readelfGnuIdConfirmed'] = True
            validate_identity(identity, expected)
            record['source28ProfileIdentityMatched'] = True
            for option, suffix in (('--file-header', 'header'), ('--program-headers', 'segments'), ('--section-headers', 'sections')):
                save('readelf/' + name + '.' + suffix + '.txt', command(['readelf', '--wide', option, local]), 256 * 1024)
        need(command(['adb', 'shell', 'id', '-u'], limit=128).strip() == b'2000', 'Guest shell identity changed')
        receipt['captureVerified'] = True
    except Exception as error:
        receipt['error'] = {'type': type(error).__name__, 'message': str(error)[:2048]}
        raise
    finally:
        receipt['files'] = [{'path': p.relative_to(output).as_posix(), 'bytes': p.stat().st_size,
                             'sha256': hashlib.sha256(p.read_bytes()).hexdigest()}
                            for p in sorted(output.rglob('*')) if p.is_file()]
        save('capture.json', (json.dumps(receipt, indent=2) + '\n').encode(), 128 * 1024)
        archive = package_output(output)
        print(json.dumps({'archive': str(archive), 'bytes': archive.stat().st_size,
                          'sha256': hashlib.sha256(archive.read_bytes()).hexdigest(),
                          'captureVerified': receipt['captureVerified'], 'fullAcceptance': False}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    collect(args.output.absolute())
