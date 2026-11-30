#!/usr/bin/env python3
"""Bind the actual unsigned Android output and aapt2 metadata to this CI source."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import zipfile


def metadata_diagnostics(badging):
    """Bounded public manifest fields; never dump unrelated tool output."""
    prefixes = ('package:', 'sdkVersion:', 'minSdkVersion:', 'targetSdkVersion:', 'maxSdkVersion:', 'application-debuggable')
    lines = [line.strip() for line in badging.splitlines() if line.strip().startswith(prefixes)]
    return {'lines': [line[:240] for line in lines[:12]], 'truncated': len(lines) > 12 or any(len(line) > 240 for line in lines),
            'badgingSHA256': hashlib.sha256(badging.encode('utf-8')).hexdigest()}


def validate_badging(badging):
    lines = [line.strip() for line in badging.splitlines()]
    packages = [line for line in lines if line.startswith('package:')]
    if len(packages) != 1 or not re.match(r"package:\s+name='black\.mouse\.port'\s+versionCode='647'\s+versionName='6\.0\.47'(?:\s|$)", packages[0]):
        raise ValueError('Package identity/version mismatch')
    for key in ('name', 'versionCode', 'versionName'):
        if len(re.findall(r"(?:^|\s)" + key + r"='[^']*'", packages[0])) != 1:
            raise ValueError('Package identity/version metadata is ambiguous')
    # AOSP d228691c8c4e768002ae48a5e428db1359aa36a1 renamed sdkVersion
    # to minSdkVersion. Both spellings denote the actual manifest minimum:
    # https://android.googlesource.com/platform/frameworks/base/+/d228691c8c4e
    minimum = [line for line in lines if re.match(r'(?:minSdkVersion|sdkVersion)\s*:', line)]
    target = [line for line in lines if re.match(r'targetSdkVersion\s*:', line)]
    if (len(minimum) != 1 or len(target) != 1
            or not re.fullmatch(r"(?:minSdkVersion|sdkVersion)\s*:\s*'26'", minimum[0])
            or not re.fullmatch(r"targetSdkVersion\s*:\s*'35'", target[0])):
        raise ValueError('SDK contract mismatch: require exactly one minimum 26 and target 35 record')
    if 'application-debuggable' in badging:
        raise ValueError('Release APK must not be debuggable')
    return {'packageName': 'black.mouse.port', 'versionCode': 647, 'versionName': '6.0.47',
            'minSdkVersion': 26, 'targetSdkVersion': 35, 'minSdkLabel': minimum[0].split(':', 1)[0].strip(), 'debuggable': False}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--apk', required=True, type=Path)
    parser.add_argument('--aapt2', required=True, type=Path)
    parser.add_argument('--source', required=True)
    parser.add_argument('--run', required=True, type=int)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    if not re.fullmatch(r'[a-f0-9]{40}', args.source) or args.run <= 0:
        raise SystemExit('Exact CI source and run are required')
    if args.apk.is_symlink() or not args.apk.is_file() or not 0 < args.apk.stat().st_size <= 64 * 1024 * 1024:
        raise SystemExit('Invalid unsigned APK file')
    badging = subprocess.run([str(args.aapt2), 'dump', 'badging', str(args.apk)], check=True, capture_output=True, text=True).stdout
    print('PORT_COMPANION_AAPT2_METADATA', json.dumps(metadata_diagnostics(badging), ensure_ascii=True), flush=True)
    try:
        validated = validate_badging(badging)
    except ValueError as error:
        raise SystemExit(str(error)) from error
    print('PORT_COMPANION_MANIFEST_VALIDATED', json.dumps(validated, ensure_ascii=True), flush=True)
    raw = args.apk.read_bytes()
    with zipfile.ZipFile(args.apk) as archive:
        entries = archive.infolist()
        names = [entry.filename for entry in entries]
        if len(names) != len(set(names)) or archive.testzip() is not None:
            raise SystemExit('APK ZIP structure is invalid')
        if 'classes.dex' not in names or 'AndroidManifest.xml' not in names or 'assets/peer.js' not in names or 'assets/transfer.js' not in names:
            raise SystemExit('Required application payload is missing')
        if any(re.search(r'^META-INF/[^/]+\.(?:RSA|DSA|EC|SF)$', name, re.I) for name in names):
            raise SystemExit('Input must be unsigned, without a shared/debug signing identity')
        expected = (Path(__file__).parent / 'flash-transport.sha256').read_text().strip()
        if hashlib.sha256(archive.read('assets/transfer.js')).hexdigest() != expected:
            raise SystemExit('Packaged Flash transport differs from its reviewed source')
        if raw[max(0, archive.start_dir - 16):archive.start_dir] == b'APK Sig Block 42':
            raise SystemExit('Input already contains an APK signing block')
    args.output.mkdir(parents=True, exist_ok=True)
    target = args.output / 'companion-unsigned.apk'
    if args.apk.resolve() != target.resolve():
        shutil.copyfile(args.apk, target)
    descriptor = {'schema': 1, 'packageName': 'black.mouse.port', 'versionCode': 647, 'versionName': '6.0.47',
                  'apk': {'file': target.name, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()},
                  'source': {'commit': args.source, 'workflowRun': args.run}}
    (args.output / 'companion-build.json').write_text(json.dumps(descriptor, indent=2) + '\n')
    print('PORT_COMPANION_ARTIFACT_BOUND', descriptor['apk']['bytes'], descriptor['apk']['sha256'])

if __name__ == '__main__':
    main()
