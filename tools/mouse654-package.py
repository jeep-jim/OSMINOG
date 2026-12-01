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


def validate_badging(report):
    """Accept both AOSP minimum labels while keeping the package/SDK gate exact."""
    lines = [line.strip() for line in report.splitlines()]
    packages = [line for line in lines if line.startswith('package:')]
    assert len(packages) == 1 and re.match(
        r"package:\s+name='black\.mouse\.home'\s+versionCode='654'\s+versionName='6\.0\.54'(?:\s|$)", packages[0]), 'Package identity/version mismatch'
    for key in ('name', 'versionCode', 'versionName'):
        assert len(re.findall(r"(?:^|\s)" + key + r"='[^']*'", packages[0])) == 1, 'Ambiguous package identity'
    # AOSP d228691c8c4e768002ae48a5e428db1359aa36a1 renamed sdkVersion to
    # minSdkVersion; the existing Port package verifier already handles both.
    minimum = [line for line in lines if re.match(r'(?:minSdkVersion|sdkVersion)\s*:', line)]
    target = [line for line in lines if re.match(r'targetSdkVersion\s*:', line)]
    assert len(minimum) == len(target) == 1, 'Exactly one minimum and target SDK record required'
    assert re.fullmatch(r"(?:minSdkVersion|sdkVersion)\s*:\s*'26'", minimum[0]), 'Minimum Android SDK must be 26'
    assert re.fullmatch(r"targetSdkVersion\s*:\s*'35'", target[0]), 'Target Android SDK must be 35'
    assert 'application-debuggable' not in report, 'Release APK must not be debuggable'
    launch = [line for line in lines if line.startswith('launchable-activity:')]
    assert len(launch) == 1 and re.match(r"launchable-activity:\s+name='black\.mouse\.home\.MainActivity'(?:\s|$)", launch[0]), 'Wrong launcher activity'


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
    diagnostic_prefixes = ('package:', 'sdkVersion:', 'minSdkVersion:', 'targetSdkVersion:', 'application-debuggable', 'launchable-activity:')
    diagnostics = [line.strip()[:300] for line in report.splitlines() if line.strip().startswith(diagnostic_prefixes)]
    print(json.dumps({'apkManifest': diagnostics[:12], 'badgingSha256': hashlib.sha256(report.encode()).hexdigest()}), flush=True)
    validate_badging(report)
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
