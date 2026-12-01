#!/usr/bin/env python3
"""Extract only the exact APK that was packaged and published in Mac50."""
import hashlib
import json
from pathlib import Path
import stat
import sys
import zipfile

ARCHIVE_BYTES = 104342
ARCHIVE_SHA256 = '92c925609350aa9d2209cf48bab41c0d90a308948eff6d516404c1de22f73314'
APK_BYTES = 129674
APK_SHA256 = '18b98b2b15b59527bdd37ee03b029d772a93a8ea7344e01a136d3675b17d0dc2'
SOURCE = 'bf38a7553646c8643d8cd20c18dfea48fffb9772'


def main():
    archive, output = map(Path, sys.argv[1:])
    raw = archive.read_bytes()
    assert len(raw) == ARCHIVE_BYTES and hashlib.sha256(raw).hexdigest() == ARCHIVE_SHA256, 'Exact published50 Android archive required'
    with zipfile.ZipFile(archive) as bundle:
        entries = bundle.infolist()
        assert len(entries) == 2 and {e.filename for e in entries} == {'companion-build.json', 'companion-unsigned.apk'}, 'Exact archive members required'
        for entry in entries:
            mode = entry.external_attr >> 16
            assert not entry.is_dir() and not entry.flag_bits & 1 and stat.S_IFMT(mode) in (0, stat.S_IFREG), 'Unsafe archive member'
        info = json.loads(bundle.read('companion-build.json'))
        assert info == {'schema': 1, 'packageName': 'black.mouse.port', 'versionCode': 650, 'versionName': '6.0.50', 'apk': {'file': 'companion-unsigned.apk', 'bytes': APK_BYTES, 'sha256': APK_SHA256}, 'source': {'commit': SOURCE, 'workflowRun': 46550455084}}, 'Published50 descriptor differs'
        apk = bundle.read('companion-unsigned.apk')
        assert len(apk) == APK_BYTES and hashlib.sha256(apk).hexdigest() == APK_SHA256, 'Published50 APK bytes differ'
        output.mkdir(parents=True, exist_ok=True)
        (output / 'companion-unsigned.apk').write_bytes(apk)
        (output / 'companion-build.json').write_text(json.dumps(info, indent=2) + '\n')
    print('EXACT_PUBLISHED50_ANDROID_BASELINE_VERIFIED')


if __name__ == '__main__':
    main()
