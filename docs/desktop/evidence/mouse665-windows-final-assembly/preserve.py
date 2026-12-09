#!/usr/bin/env python3
"""Copy exact existing review originals into the owned Windows Git tree."""
import hashlib
import json
from pathlib import Path

TREE = Path('/mouse65-artifacts/windows65-final')
OUT = TREE / 'docs/desktop/evidence/mouse665-windows-final-assembly'
SOURCES = {
    'port-matrix': Path('/mouse65-artifacts/source19-windows-port-review'),
    'single-grid-peer': Path('/mouse65-artifacts/source19-windows-grid-peer-review'),
    'merge-strategy': Path('/mouse65-artifacts/source19-windows-merge-strategy'),
    'drawer-peer': Path('/mouse65-artifacts/source19-windows-drawer-peer'),
}

def identity(data):
    return {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}

assert not OUT.exists()
strategy = SOURCES['merge-strategy']
receipt = json.loads((strategy / 'receipt.json').read_bytes())
for name, expected in receipt['files'].items():
    assert identity((strategy / name).read_bytes()) == expected, name
assert hashlib.sha256((SOURCES['single-grid-peer'] / 'receipt-c270-approved.json').read_bytes()).hexdigest() == '95cca5560c1185ec7756970d789c7e5e5d98305d968d068f34ff33d1ad1fc878'
assert hashlib.sha256((SOURCES['drawer-peer'] / 'receipt.json').read_bytes()).hexdigest() == 'c5f70f2990092e6201f92b7addfe6e3c652d4478389eda798240721d36265eb8'
assert hashlib.sha256((SOURCES['port-matrix'] / 'receipt.json').read_bytes()).hexdigest() == '2e1251d3de489b7ba6a8b704af20e41d4c5f53b587ad5227d45c560c7e263330'

manifest = {}
for label, source in SOURCES.items():
    assert source.is_dir() and not source.is_symlink()
    files = sorted(source.rglob('*'))
    for path in files:
        assert not path.is_symlink(), path
        if path.is_dir():
            continue
        assert path.is_file(), path
        relative = path.relative_to(source).as_posix()
        assert '..' not in path.relative_to(source).parts
        data = path.read_bytes()
        destination = OUT / 'originals' / label / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(data)
        assert destination.read_bytes() == path.read_bytes() == data
        manifest[destination.relative_to(OUT).as_posix()] = {'sourcePath': str(path), **identity(data)}

result = {
    'schema': 1, 'scope': 'Exact preserved independent reviews, matrices and diagnostic merge attempts; historical statuses unchanged',
    'files': manifest, 'fileCount': len(manifest), 'totalBytes': sum(row['bytes'] for row in manifest.values()),
    'allOriginalsMatchedBeforeAfterCopy': True,
    'limits': ['Historical Mac acceptance and pending items in originals are not updated in place',
               'No original merge-tree output adopted as a product tree',
               'No new suite, CI, native action, accepted Mac parent, source activation or publication']
}
(OUT / 'original-manifest.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({'directory': str(OUT), 'fileCount': result['fileCount'], 'totalBytes': result['totalBytes']}, indent=2))
