#!/usr/bin/env python3
"""Bind the independent TV APK and both test targets to the exact source."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess


def run(*args):
    return subprocess.check_output([str(a) for a in args], text=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sdk', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    source = run('git', 'rev-parse', 'HEAD').strip()
    assert re.fullmatch('[0-9a-f]{40}', source) and source == os.environ['GITHUB_SHA']
    assert not run('git', 'diff', '--name-only').strip(), 'Tracked source changed during build'
    build = Path('desktop/tv-android/app/build/outputs/apk')
    paths = {
        'Mouse-TV-1.0.0-Android-unsigned.apk': build / 'release/app-release-unsigned.apk',
        'app-debug.apk': build / 'debug/app-debug.apk',
        'app-debug-androidTest.apk': build / 'androidTest/debug/app-debug-androidTest.apk',
        'app-release-androidTest.apk': build / 'androidTest/release/app-release-androidTest.apk',
    }
    args.output.mkdir(parents=True, exist_ok=False)
    files = {}
    for name, path in paths.items():
        assert path.is_file() and 10000 < path.stat().st_size < 40 * 1024 * 1024, str(path)
        shutil.copyfile(path, args.output / name)
        files[name] = {'size': path.stat().st_size, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
    aapt = args.sdk / 'build-tools/35.0.0/aapt2'
    badging = run(aapt, 'dump', 'badging', paths['Mouse-TV-1.0.0-Android-unsigned.apk'])
    assert "name='black.mouse.tv'" in badging and "versionCode='1'" in badging and "versionName='1.0.0'" in badging
    assert 'application-debuggable' not in badging
    assert "android.software.leanback" in badging and "android.hardware.touchscreen" not in '\n'.join(line for line in badging.splitlines() if line.startswith('uses-feature:'))
    (args.output / 'badging.txt').write_text(badging)
    manifest = run(aapt, 'dump', 'xmltree', '--file', 'AndroidManifest.xml', paths['Mouse-TV-1.0.0-Android-unsigned.apk'])
    assert 'android.intent.category.LEANBACK_LAUNCHER' in manifest
    (args.output / 'manifest.txt').write_text(manifest)
    meta = {'schema': 'mouse-tv-build/v1', 'source': source, 'run': int(os.environ['GITHUB_RUN_ID']),
            'attempt': int(os.environ['GITHUB_RUN_ATTEMPT']), 'applicationId': 'black.mouse.tv',
            'version': '1.0.0', 'versionCode': 1, 'minSdk': 26, 'targetSdk': 35,
            'unsignedRelease': True, 'physicalTvVerified': False, 'files': files}
    (args.output / 'build.json').write_text(json.dumps(meta, indent=2) + '\n')
    print(json.dumps(meta, indent=2))


if __name__ == '__main__':
    main()
