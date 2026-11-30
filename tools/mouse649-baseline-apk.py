#!/usr/bin/env python3
"""Extract only the exact APK that was packaged and published in Mac48."""
import hashlib
import json
from pathlib import Path
import stat
import sys
import zipfile

ARCHIVE_BYTES = 67119
ARCHIVE_SHA256 = '455e572d73b0ce930283e671168ef2a586d4bdae45dedaef7e9671a4dbaed38b'
APK_BYTES = 67522
APK_SHA256 = '14a2f269af242f69d66357211148adc7c7a6b3af27dc2316f6aa76d7857b5668'
SOURCE = '3cd1efb98a71fbb8e80061a088b114afc537b918'


def main():
    archive, output = map(Path, sys.argv[1:])
    raw = archive.read_bytes()
    assert len(raw) == ARCHIVE_BYTES and hashlib.sha256(raw).hexdigest() == ARCHIVE_SHA256, 'Exact published48 Android archive required'
    with zipfile.ZipFile(archive) as bundle:
        entries = bundle.infolist()
        assert len(entries) == 2 and {e.filename for e in entries} == {'companion-build.json', 'companion-unsigned.apk'}, 'Exact archive members required'
        for entry in entries:
            mode = entry.external_attr >> 16
            assert not entry.is_dir() and not entry.flag_bits & 1 and stat.S_IFMT(mode) in (0, stat.S_IFREG), 'Unsafe archive member'
        info = json.loads(bundle.read('companion-build.json'))
        assert info == {'schema': 1, 'packageName': 'black.mouse.port', 'versionCode': 648, 'versionName': '6.0.48', 'apk': {'file': 'companion-unsigned.apk', 'bytes': APK_BYTES, 'sha256': APK_SHA256}, 'source': {'commit': SOURCE, 'workflowRun': 46448358437}}, 'Published48 descriptor differs'
        apk = bundle.read('companion-unsigned.apk')
        assert len(apk) == APK_BYTES and hashlib.sha256(apk).hexdigest() == APK_SHA256, 'Published48 APK bytes differ'
        output.mkdir(parents=True, exist_ok=True)
        (output / 'companion-unsigned.apk').write_bytes(apk)
        (output / 'companion-build.json').write_text(json.dumps(info, indent=2) + '\n')
    print('EXACT_PUBLISHED48_ANDROID_BASELINE_VERIFIED')


if __name__ == '__main__':
    main()
