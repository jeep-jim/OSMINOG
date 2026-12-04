#!/usr/bin/env python3
"""Bind a CI-only, same-signer debug upgrade to the actual baseline APK."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def identity(apk, sdk, code, version):
    tools = sdk / 'build-tools/36.0.0'
    badging = subprocess.check_output([str(tools / 'aapt2'), 'dump', 'badging', str(apk)], text=True)
    rows = [line.strip() for line in badging.splitlines() if line.startswith('package:')]
    assert len(rows) == 1 and re.match(
        r"package:\s+name='black\.mouse\.home\.debug'\s+versionCode='" + str(code) +
        r"'\s+versionName='" + re.escape(version) + r"'(?:\s|$)", rows[0]), rows
    assert 'application-debuggable' in badging
    signing = subprocess.check_output([str(tools / 'apksigner'), 'verify', '--verbose', '--print-certs', str(apk)], text=True)
    signers = re.findall(r'^Signer #\d+ certificate SHA-256 digest: ([a-f0-9]{64})$', signing, re.M)
    assert len(signers) == 1, signing
    return {'versionCode': code, 'version': version, 'size': apk.stat().st_size,
            'sha256': digest(apk), 'signerSha256': signers[0]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--baseline', type=Path, required=True)
    parser.add_argument('--candidate', type=Path, required=True)
    parser.add_argument('--sdk', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    assert os.environ.get('CI') == 'true'
    source = os.environ['GITHUB_SHA']
    assert re.fullmatch(r'[a-f0-9]{40}', source)
    baseline = identity(args.baseline, args.sdk, 660, '6.0.60')
    candidate = identity(args.candidate, args.sdk, 661, '6.0.61')
    assert candidate['signerSha256'] == baseline['signerSha256']
    assert candidate['sha256'] != baseline['sha256']
    assert 1048576 < candidate['size'] < 536870912
    args.output.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(args.candidate, args.output / 'app-update-fixture.apk')
    proof = {'schema': 'mouse-home-update-fixture/v1', 'fixture': True, 'source': source,
             'applicationId': 'black.mouse.home.debug', 'baseline': baseline, 'candidate': candidate,
             'publicRelease': False}
    (args.output / 'update-fixture.json').write_text(json.dumps(proof, indent=2) + '\n')
    print(json.dumps(proof))


if __name__ == '__main__':
    main()

