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
    if not re.search(r"^package: name='black\.mouse\.port' versionCode='647' versionName='6\.0\.47'", badging, re.M):
        raise SystemExit('Package identity/version mismatch')
    if not re.search(r"^sdkVersion:'26'$", badging, re.M) or not re.search(r"^targetSdkVersion:'35'$", badging, re.M):
        raise SystemExit('SDK contract mismatch')
    if 'application-debuggable' in badging:
        raise SystemExit('Release APK must not be debuggable')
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
