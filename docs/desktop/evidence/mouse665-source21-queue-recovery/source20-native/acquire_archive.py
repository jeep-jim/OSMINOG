#!/usr/bin/env python3
"""One archive GET and bounded integrity check; stdin URL is never retained."""
import argparse
import datetime
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import stat
import sys
import time
import unicodedata
import urllib.error
import urllib.request
import zipfile

parser = argparse.ArgumentParser()
parser.add_argument('--directory', required=True)
parser.add_argument('--artifact-name', required=True, choices=('mouse65-macos-notebook-failure-diagnostics-1', 'mouse65-macos-arm64-verification-1'))
args = parser.parse_args()
ROOT = Path(args.directory).resolve()
assert ROOT.parent == Path(__file__).resolve().parent and ROOT.is_dir()
ARTIFACT_NAME = args.artifact_name
SOURCE = '5340e422cf21f1052cba6e13e88152d6ca29462e'
RUN, ATTEMPT = 48098884010, 1


def write(name, value):
    path = ROOT / name
    assert not path.exists(), 'Refuse replacing an original observation'
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + '\n')


def digest(data):
    return hashlib.sha256(data).hexdigest()


def main():
    run = json.loads((ROOT / 'api/run-api.json').read_text())
    artifact = json.loads((ROOT / 'artifact.json').read_text())
    artifact_id = artifact['id']
    assert type(artifact_id) is int and artifact_id > 0
    assert run['id'] == RUN and run['run_attempt'] == ATTEMPT and run['head_sha'] == SOURCE
    assert run['repository']['full_name'] == 'jeep-jim/OSMINOG'
    assert run['path'] == '.github/workflows/mouse-macos-ui65.yml'
    assert artifact['name'] == ARTIFACT_NAME and artifact['expired'] is False
    assert artifact['workflow_run']['id'] == RUN and artifact['workflow_run']['head_sha'] == SOURCE
    assert type(artifact['size_in_bytes']) is int and 0 < artifact['size_in_bytes'] <= 512 * 1024 * 1024
    assert re.fullmatch(r'sha256:[a-f0-9]{64}', artifact['digest'])
    expected = artifact['digest'].removeprefix('sha256:')
    archive, partial = ROOT / 'original.zip', ROOT / 'original.zip.partial'
    assert not archive.exists() and not partial.exists()
    url = sys.stdin.buffer.read(16385).decode('utf-8').strip()
    assert len(url) <= 16384 and url.startswith('https://') and '\n' not in url
    start = time.monotonic(); total = 0; h = hashlib.sha256()
    observation = {'schema': 1, 'artifactId': artifact_id, 'runId': RUN, 'attempt': ATTEMPT,
                   'source': SOURCE, 'startedAtUTC': datetime.datetime.now(datetime.timezone.utc).isoformat(),
                   'networkRequestsByThisScript': 1, 'downloadURLPersisted': False}
    try:
        with urllib.request.urlopen(url, timeout=30) as response, partial.open('xb') as target:
            observation['status'] = response.status
            assert response.status == 200
            while True:
                chunk = response.read(65536)
                if not chunk:
                    break
                assert time.monotonic() - start <= 180
                total += len(chunk)
                assert total <= artifact['size_in_bytes'], 'Archive exceeds original API size'
                target.write(chunk); h.update(chunk)
        assert total == artifact['size_in_bytes'] and h.hexdigest() == expected
        partial.rename(archive)
        observation.update(bytes=total, sha256=h.hexdigest(), elapsedSeconds=time.monotonic() - start, complete=True)
        write('download.json', observation)
    except Exception as error:
        observation.update(bytes=total, sha256=h.hexdigest(), elapsedSeconds=time.monotonic() - start,
                           complete=False, errorType=type(error).__name__,
                           httpStatus=error.code if isinstance(error, urllib.error.HTTPError) else None)
        write('download-failure.json', observation)
        raise RuntimeError('Archive acquisition failed; sanitized original metadata retained') from None
    finally:
        url = None
    members = []; names = set(); folded = set(); uncompressed = 0
    files = ROOT / 'files'
    assert not files.exists()
    with zipfile.ZipFile(archive) as z:
        infos = z.infolist()
        assert 1 <= len(infos) <= 2048
        for info in infos:
            name = info.filename; parts = PurePosixPath(name)
            assert name and '\x00' not in name and '\\' not in name and not parts.is_absolute()
            assert all(part not in ('', '.', '..') for part in name.split('/'))
            assert str(parts) == name and not re.match(r'^[A-Za-z]:', name)
            assert not info.is_dir() and not (info.flag_bits & 1)
            mode = info.external_attr >> 16
            assert stat.S_IFMT(mode) in (0, stat.S_IFREG), 'Non-ordinary ZIP member'
            normalized = unicodedata.normalize('NFC', name).casefold()
            assert name not in names and normalized not in folded
            names.add(name); folded.add(normalized)
            assert info.file_size <= 64 * 1024 * 1024
            uncompressed += info.file_size
            assert uncompressed <= 512 * 1024 * 1024
        assert z.testzip() is None
        files.mkdir()
        for info in infos:
            data = z.read(info)
            assert len(data) == info.file_size
            target = files / info.filename
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open('xb') as f:
                f.write(data)
            assert target.read_bytes() == data
            members.append({'name': info.filename, 'bytes': len(data), 'sha256': digest(data),
                            'compressedBytes': info.compress_size, 'crc32': format(info.CRC, '08x'),
                            'externalMode': info.external_attr >> 16, 'extractedReadbackExact': True})
    write('members.json', {'schema': 1, 'artifactId': artifact_id, 'members': members})
    result = {'schema': 1, 'artifactId': artifact_id, 'source': SOURCE, 'runId': RUN, 'attempt': ATTEMPT,
              'apiSizeAndSHA256Exact': True, 'archive': {'name': 'original.zip', 'bytes': total, 'sha256': expected},
              'uniqueOrdinarySafeMembers': True, 'wholeArchiveCRC': True, 'members': len(members),
              'uncompressedBytes': uncompressed, 'allExtractedBytesAndSHA256ReadBack': True,
              'nativeSourceAndOutcomeFactsStillRequireReadback': True}
    write('archive-verification.json', result)
    print(json.dumps(result))


if __name__ == '__main__':
    main()
