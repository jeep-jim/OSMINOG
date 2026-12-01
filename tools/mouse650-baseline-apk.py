#!/usr/bin/env python3
"""Extract only the exact APK that was packaged and published in Mac49."""
import hashlib
import json
from pathlib import Path
import stat
import sys
import zipfile

ARCHIVE_BYTES = 104338
ARCHIVE_SHA256 = 'eb6302dcfbee68dcb426baa066655032b419e4953eb654f11d4ddfc7583be90a'
APK_BYTES = 129674
APK_SHA256 = '35091c3a49d480b5b81ec4d79572a4910c401d274474967a1d2e7903189d3c83'
SOURCE = '2655fa436040da62b4a1fde501c3be131b3040c9'


def main():
    archive, output = map(Path, sys.argv[1:])
    raw = archive.read_bytes()
    assert len(raw) == ARCHIVE_BYTES and hashlib.sha256(raw).hexdigest() == ARCHIVE_SHA256, 'Exact published49 Android archive required'
    with zipfile.ZipFile(archive) as bundle:
        entries = bundle.infolist()
        assert len(entries) == 2 and {e.filename for e in entries} == {'companion-build.json', 'companion-unsigned.apk'}, 'Exact archive members required'
        for entry in entries:
            mode = entry.external_attr >> 16
            assert not entry.is_dir() and not entry.flag_bits & 1 and stat.S_IFMT(mode) in (0, stat.S_IFREG), 'Unsafe archive member'
        info = json.loads(bundle.read('companion-build.json'))
        assert info == {'schema': 1, 'packageName': 'black.mouse.port', 'versionCode': 649, 'versionName': '6.0.49', 'apk': {'file': 'companion-unsigned.apk', 'bytes': APK_BYTES, 'sha256': APK_SHA256}, 'source': {'commit': SOURCE, 'workflowRun': 46511186951}}, 'Published49 descriptor differs'
        apk = bundle.read('companion-unsigned.apk')
        assert len(apk) == APK_BYTES and hashlib.sha256(apk).hexdigest() == APK_SHA256, 'Published49 APK bytes differ'
        output.mkdir(parents=True, exist_ok=True)
        (output / 'companion-unsigned.apk').write_bytes(apk)
        (output / 'companion-build.json').write_text(json.dumps(info, indent=2) + '\n')
    print('EXACT_PUBLISHED49_ANDROID_BASELINE_VERIFIED')


if __name__ == '__main__':
    main()
