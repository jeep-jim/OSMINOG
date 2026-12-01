#!/usr/bin/env python3
"""Bind the actual unsigned Mouse Home APK to its source and package identity."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import zipfile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sdk', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    apk = root / 'desktop/home-android/app/build/outputs/apk/release/app-release-unsigned.apk'
    assert apk.is_file() and not apk.is_symlink()
    size = apk.stat().st_size
    print(json.dumps({'unsignedApkBytes': size}), flush=True)
    assert 1024 * 1024 < size < 512 * 1024 * 1024, f'Unexpected Android download size: {size} bytes'
    aapt = args.sdk / 'build-tools/36.0.0/aapt2'
    report = subprocess.check_output([str(aapt), 'dump', 'badging', str(apk)], text=True)
    for item in ("name='black.mouse.home'", "versionCode='654'", "versionName='6.0.54'", "sdkVersion:'26'"):
        assert item in report, item
    assert 'application-debuggable' not in report
    assert "launchable-activity: name='black.mouse.home.MainActivity'" in report
    source = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip()
    assert re.fullmatch('[0-9a-f]{40}', source)
    required = ('assets/filter/manifest.json', 'assets/filter/matcher.js',
                'assets/filter/easylist.txt', 'assets/filter/ruadlist.txt')
    with zipfile.ZipFile(apk) as archive:
        names = archive.namelist()
        assert len(names) == len(set(names))
        for path in ('AndroidManifest.xml', 'classes.dex', *required):
            assert path in names, path
        abis = sorted({path.split('/')[1] for path in names if path.startswith('lib/') and path.endswith('/libxul.so')})
        assert 'arm64-v8a' in abis and 'x86_64' in abis, abis
        filters = {path: hashlib.sha256(archive.read(path)).hexdigest() for path in required}
        assert not any(path.endswith(('.jks', '.keystore', '.p12')) for path in names)
    args.output.mkdir(parents=True, exist_ok=True)
    target = args.output / 'Mouse-Home-6.0.54-Android-unsigned.apk'
    shutil.copyfile(apk, target)
    sha = hashlib.sha256(target.read_bytes()).hexdigest()
    record = {'schema': 'mouse-home-android-build/v1', 'source': source,
              'run': int(os.environ.get('GITHUB_RUN_ID', '0')),
              'attempt': int(os.environ.get('GITHUB_RUN_ATTEMPT', '0')),
              'applicationId': 'black.mouse.home', 'version': '6.0.54', 'versionCode': 654,
              'minSdk': 26, 'targetSdk': 35, 'unsigned': True,
              'filename': target.name, 'size': target.stat().st_size, 'sha256': sha,
              'abis': abis, 'filterAssetSha256': filters, 'physicalPhoneVerified': False}
    (args.output / 'build.json').write_text(json.dumps(record, indent=2) + '\n')
    (args.output / 'badging.txt').write_text(report)
    (args.output / 'SHA256SUMS.txt').write_text(sha + '  ' + target.name + '\n')
    print(json.dumps(record))


if __name__ == '__main__':
    main()
