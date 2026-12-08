#!/usr/bin/env python3
"""Extract only the exact APK that was packaged and published in Mac52."""
import hashlib
import json
from pathlib import Path
import stat
import sys
import zipfile

# Downloaded and verified source52 run46578026737/attempt1 artifact15453791981.
ARCHIVE_BYTES = 104335
ARCHIVE_SHA256 = '79f5a0e170e4a10637250a4a8262e9185390efe317081b7e5f61bd3d8e66217f'
APK_BYTES = 129674
APK_SHA256 = '93d7d2a82e2e21d2617bcb2b4de0fbb2cbc23e431c62a3aeffed06c506ae0013'
SOURCE = 'ca1a125da020ae92b96c81f790bcb3e7ab68fca2'


def main():
    archive, output = map(Path, sys.argv[1:])
    raw = archive.read_bytes()
    assert len(raw) == ARCHIVE_BYTES and hashlib.sha256(raw).hexdigest() == ARCHIVE_SHA256, 'Exact published52 Android archive required'
    with zipfile.ZipFile(archive) as bundle:
        entries = bundle.infolist()
        assert len(entries) == 2 and {e.filename for e in entries} == {'companion-build.json', 'companion-unsigned.apk'}, 'Exact archive members required'
        for entry in entries:
            mode = entry.external_attr >> 16
            assert not entry.is_dir() and not entry.flag_bits & 1 and stat.S_IFMT(mode) in (0, stat.S_IFREG), 'Unsafe archive member'
        info = json.loads(bundle.read('companion-build.json'))
        assert info == {'schema': 1, 'packageName': 'black.mouse.port', 'versionCode': 652, 'versionName': '6.0.52', 'apk': {'file': 'companion-unsigned.apk', 'bytes': APK_BYTES, 'sha256': APK_SHA256}, 'source': {'commit': SOURCE, 'workflowRun': 46578026737}}, 'Published52 descriptor differs'
        apk = bundle.read('companion-unsigned.apk')
        assert len(apk) == APK_BYTES and hashlib.sha256(apk).hexdigest() == APK_SHA256, 'Published52 APK bytes differ'
        output.mkdir(parents=True, exist_ok=True)
        (output / 'companion-unsigned.apk').write_bytes(apk)
        (output / 'companion-build.json').write_text(json.dumps(info, indent=2) + '\n')
    print('EXACT_PUBLISHED52_ANDROID_BASELINE_VERIFIED')


if __name__ == '__main__':
    main()
