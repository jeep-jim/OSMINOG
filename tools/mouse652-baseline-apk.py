#!/usr/bin/env python3
"""Extract only the exact APK that was packaged and published in Mac51."""
import hashlib
import json
from pathlib import Path
import stat
import sys
import zipfile

# Downloaded and verified source51 run46570426243/attempt1 artifact15449647455.
ARCHIVE_BYTES = 104337
ARCHIVE_SHA256 = '91ec87fdb3d5401759e5b2d8e0756fc0ac8bf31bbc5363bf0c17993d79a2f84f'
APK_BYTES = 129674
APK_SHA256 = 'c1c6029e1e95b0fdc7929b348e9b897f6fb00167bfd6e01b88a83282d6f541d9'
SOURCE = 'f5654127b6e4da2e790de7f358cd66aafa052cd5'


def main():
    archive, output = map(Path, sys.argv[1:])
    raw = archive.read_bytes()
    assert len(raw) == ARCHIVE_BYTES and hashlib.sha256(raw).hexdigest() == ARCHIVE_SHA256, 'Exact published51 Android archive required'
    with zipfile.ZipFile(archive) as bundle:
        entries = bundle.infolist()
        assert len(entries) == 2 and {e.filename for e in entries} == {'companion-build.json', 'companion-unsigned.apk'}, 'Exact archive members required'
        for entry in entries:
            mode = entry.external_attr >> 16
            assert not entry.is_dir() and not entry.flag_bits & 1 and stat.S_IFMT(mode) in (0, stat.S_IFREG), 'Unsafe archive member'
        info = json.loads(bundle.read('companion-build.json'))
        assert info == {'schema': 1, 'packageName': 'black.mouse.port', 'versionCode': 651, 'versionName': '6.0.51', 'apk': {'file': 'companion-unsigned.apk', 'bytes': APK_BYTES, 'sha256': APK_SHA256}, 'source': {'commit': SOURCE, 'workflowRun': 46570426243}}, 'Published51 descriptor differs'
        apk = bundle.read('companion-unsigned.apk')
        assert len(apk) == APK_BYTES and hashlib.sha256(apk).hexdigest() == APK_SHA256, 'Published51 APK bytes differ'
        output.mkdir(parents=True, exist_ok=True)
        (output / 'companion-unsigned.apk').write_bytes(apk)
        (output / 'companion-build.json').write_text(json.dumps(info, indent=2) + '\n')
    print('EXACT_PUBLISHED51_ANDROID_BASELINE_VERIFIED')


if __name__ == '__main__':
    main()
