#!/usr/bin/env python3
"""Prepare and verify local full-blob transfer chunks; never write to Git or APIs."""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import subprocess
import sys

TEXT_LIMIT = 15_000
BINARY_LIMIT = 12_000


def need(condition, message):
    if not condition:
        raise ValueError(message)


def sha256(raw):
    return hashlib.sha256(raw).hexdigest()


def git_hash(kind, raw):
    return hashlib.sha1(kind.encode() + b' ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()


def encoded_json(value):
    # ASCII JSON escapes are safe for transport, including controls and astral
    # Unicode. Limits apply to the decoded content's Unicode codepoints.
    return (json.dumps(value, ensure_ascii=True, indent=2) + '\n').encode('ascii')


def git(repo, *args, data=None):
    env = dict(os.environ, GIT_OPTIONAL_LOCKS='0', GIT_NO_REPLACE_OBJECTS='1')
    return subprocess.run(['git', '-C', str(repo), *args], input=data, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, check=True, env=env, timeout=60).stdout


def validate_path(raw):
    name = raw.decode('utf-8', 'strict')
    parts = PurePosixPath(name).parts
    need(name and not name.startswith('/') and all(part not in ('', '.', '..', '.git') for part in parts),
         'Unsafe Git path: ' + repr(name))
    need(str(PurePosixPath(name)) == name, 'Noncanonical Git path: ' + repr(name))
    return name


def tree_entries(repo, ref):
    entries = {}
    for row in git(repo, 'ls-tree', '-r', '-z', '--full-tree', ref).split(b'\0'):
        if not row:
            continue
        header, raw_path = row.split(b'\t', 1)
        mode, kind, oid = header.decode('ascii').split()
        name = validate_path(raw_path)
        need(kind == 'blob' and mode in ('100644', '100755', '120000'),
             'Unsupported non-file tree entry: ' + name)
        need(name not in entries, 'Duplicate Git path')
        entries[name] = (mode, oid)
    return entries


def index_entries(repo):
    entries = {}
    for row in git(repo, 'ls-files', '--stage', '-z').split(b'\0'):
        if not row:
            continue
        header, raw_path = row.split(b'\t', 1)
        mode, oid, stage = header.decode('ascii').split()
        name = validate_path(raw_path)
        need(stage == '0' and name not in entries, 'Unmerged or duplicate index path: ' + name)
        entries[name] = (mode, oid)
    return entries


def verify_working_files(repo, entries):
    total = 0
    for name, (mode, oid) in entries.items():
        path = repo / name
        need(path.parent.resolve(strict=True) == path.parent,
             'Symlinked tracked-file parent: ' + name)
        before = path.lstat()
        if mode == '120000':
            need(stat.S_ISLNK(before.st_mode), 'Expected tracked symlink: ' + name)
            raw = os.readlink(os.fsencode(path))
            actual = git_hash('blob', raw)
            size = len(raw)
        else:
            need(stat.S_ISREG(before.st_mode), 'Expected regular tracked file: ' + name)
            actual_mode = '100755' if before.st_mode & 0o111 else '100644'
            need(actual_mode == mode, 'Tracked executable mode differs: ' + name)
            size = before.st_size
            digest = hashlib.sha1(b'blob ' + str(size).encode() + b'\0')
            descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
            with os.fdopen(descriptor, 'rb') as stream:
                need(os.fstat(stream.fileno()).st_ino == before.st_ino, 'Tracked file replaced: ' + name)
                for block in iter(lambda: stream.read(1024 * 1024), b''):
                    digest.update(block)
            actual = digest.hexdigest()
        after = path.lstat()
        identity = lambda value: (value.st_dev, value.st_ino, value.st_mode, value.st_size,
                                  value.st_mtime_ns, value.st_ctime_ns)
        need(identity(before) == identity(after) and actual == oid, 'Working bytes differ from Git: ' + name)
        total += size
    return {'files': len(entries), 'bytes': total}


def read_blobs(repo, identifiers):
    identifiers = sorted(identifiers)
    output = git(repo, 'cat-file', '--batch', data=('\n'.join(identifiers) + '\n').encode('ascii')) if identifiers else b''
    blobs, offset = {}, 0
    for expected in identifiers:
        newline = output.index(b'\n', offset)
        oid, kind, length = output[offset:newline].decode('ascii').split()
        size = int(length)
        need(oid == expected and kind == 'blob' and size >= 0, 'Unexpected Git object response')
        start = newline + 1
        raw = output[start:start + size]
        need(len(raw) == size and output[start + size:start + size + 1] == b'\n'
             and git_hash('blob', raw) == oid, 'Git blob payload differs: ' + oid)
        blobs[oid] = raw
        offset = start + size + 1
    need(offset == len(output), 'Trailing Git object response')
    return blobs


def reconstruct_tree(entries):
    root = {}
    for name, value in entries.items():
        node = root
        parts = name.split('/')
        for part in parts[:-1]:
            node = node.setdefault(part, {})
            need(type(node) is dict, 'File/directory path collision')
        need(parts[-1] not in node, 'Duplicate tree leaf')
        node[parts[-1]] = value
    def digest(node):
        rows = []
        for name, value in node.items():
            directory = type(value) is dict
            mode, oid = ('40000', digest(value)) if directory else value
            encoded = name.encode('utf-8')
            rows.append((encoded + (b'/' if directory else b''),
                         mode.encode('ascii') + b' ' + encoded + b'\0' + bytes.fromhex(oid)))
        return git_hash('tree', b''.join(payload for _key, payload in sorted(rows)))
    return digest(root)


def write_new(path, raw):
    with path.open('xb') as stream:
        stream.write(raw)


def prepare(repo, base, expected, output):
    for value in (base, expected):
        need(re.fullmatch(r'[0-9a-f]{40}', value) is not None, 'Explicit full SHA-1 commit required')
    repo = repo.resolve(strict=True)
    need(git(repo, 'rev-parse', '--show-toplevel').decode().strip() == str(repo), 'Repository root required')
    need(git(repo, 'rev-parse', '--show-object-format').strip() == b'sha1', 'SHA-1 Git repository required')
    need(git(repo, 'rev-parse', 'HEAD').decode().strip() == expected, 'Working HEAD differs from --expected-head')
    git(repo, 'merge-base', '--is-ancestor', base, expected)
    before, after = tree_entries(repo, base), tree_entries(repo, expected)
    need(index_entries(repo) == after, 'Index differs from expected HEAD')
    index_path = Path(git(repo, 'rev-parse', '--path-format=absolute', '--git-path', 'index').decode().strip())
    index_digest = sha256(index_path.read_bytes())
    working = verify_working_files(repo, after)
    output = output.resolve()
    need(output != repo and repo not in output.parents, 'Output must be outside the source checkout')
    need(not os.path.lexists(output), 'A fresh output path is required')
    output.mkdir(parents=True)
    try:
        changed = sorted((name for name in set(before) | set(after) if before.get(name) != after.get(name)),
                         key=lambda name: name.encode('utf-8'))
        identifiers = {value[1] for name in changed for value in (before.get(name), after.get(name)) if value}
        payloads = read_blobs(repo, identifiers)
        def metadata(value):
            if value is None:
                return None
            mode, oid = value
            return {'mode': mode, 'gitBlobSHA1': oid, 'bytes': len(payloads[oid]), 'sha256': sha256(payloads[oid])}
        paths = []
        for name in changed:
            previous, current = metadata(before.get(name)), metadata(after.get(name))
            paths.append({'path': name, 'deleted': current is None,
                          'change': 'delete' if current is None else 'add' if previous is None else 'modify',
                          'mode': current['mode'] if current else previous['mode'],
                          'gitBlobSHA1': current['gitBlobSHA1'] if current else None,
                          'bytes': current['bytes'] if current else None, 'sha256': current['sha256'] if current else None,
                          'previous': previous})
        blobs = []
        for oid in sorted({after[name][1] for name in changed if name in after}):
            raw = payloads[oid]
            try:
                content = raw.decode('utf-8', 'strict')
                need('\0' not in content, 'NUL data uses base64')
                encoding, limit = 'utf-8', TEXT_LIMIT
            except (UnicodeDecodeError, ValueError):
                content, encoding, limit = base64.b64encode(raw).decode('ascii'), 'base64', BINARY_LIMIT
            pieces = [content[start:start + limit] for start in range(0, len(content), limit)] or ['']
            folder = output / 'chunks' / oid
            folder.mkdir(parents=True)
            chunks = []
            for index, piece in enumerate(pieces):
                relative = 'chunks/' + oid + '/' + str(index).zfill(6) + '.json'
                encoded = encoded_json({'gitBlobSHA1': oid, 'encoding': encoding, 'index': index,
                                        'count': len(pieces), 'content': piece})
                write_new(output / relative, encoded)
                chunks.append({'file': relative, 'index': index, 'contentCodepoints': len(piece),
                               'jsonBytes': len(encoded), 'jsonSHA256': sha256(encoded)})
            blobs.append({'gitBlobSHA1': oid, 'bytes': len(raw), 'sha256': sha256(raw), 'encoding': encoding,
                          'chunkContentLimit': limit, 'chunks': chunks})
        base_tree = git(repo, 'rev-parse', base + '^{tree}').decode().strip()
        final_tree = git(repo, 'rev-parse', expected + '^{tree}').decode().strip()
        manifest = {'schema': 'mouse65-local-transfer/v1', 'localPreparationOnly': True,
                    'baseCommit': base, 'expectedFinalHEAD': expected, 'baseTree': base_tree, 'expectedFinalTree': final_tree,
                    'limits': {'utf8Codepoints': TEXT_LIMIT, 'base64Characters': BINARY_LIMIT},
                    'trackedWorkingFilesVerified': working, 'indexSHA256': index_digest, 'paths': paths, 'blobs': blobs}
        reconstructed = dict(before)
        blob_map = {}
        for blob in blobs:
            parts = []
            for index, chunk in enumerate(blob['chunks']):
                encoded = (output / chunk['file']).read_bytes()
                need(len(encoded) == chunk['jsonBytes'] and sha256(encoded) == chunk['jsonSHA256'], 'Chunk JSON differs')
                value = json.loads(encoded)
                need(value['gitBlobSHA1'] == blob['gitBlobSHA1'] and value['encoding'] == blob['encoding']
                     and value['index'] == index and value['count'] == len(blob['chunks'])
                     and len(value['content']) == chunk['contentCodepoints'] <= blob['chunkContentLimit'], 'Chunk binding/limit differs')
                parts.append(value['content'])
            content = ''.join(parts)
            raw = content.encode('utf-8') if blob['encoding'] == 'utf-8' else base64.b64decode(content, validate=True)
            need(len(raw) == blob['bytes'] and sha256(raw) == blob['sha256']
                 and git_hash('blob', raw) == blob['gitBlobSHA1'] and raw == payloads[blob['gitBlobSHA1']], 'Reconstructed blob differs')
            blob_map[blob['gitBlobSHA1']] = blob
        for item in paths:
            if item['deleted']:
                reconstructed.pop(item['path'])
            else:
                blob = blob_map[item['gitBlobSHA1']]
                need(item['bytes'] == blob['bytes'] and item['sha256'] == blob['sha256'], 'Path/blob identity differs')
                reconstructed[item['path']] = (item['mode'], item['gitBlobSHA1'])
        need(reconstructed == after and reconstruct_tree(reconstructed) == final_tree, 'Reconstructed complete Git tree differs')
        need(verify_working_files(repo, after) == working, 'Working inventory changed during preparation')
        need(index_entries(repo) == after and sha256(index_path.read_bytes()) == index_digest, 'Index changed during preparation')
        need(git(repo, 'rev-parse', 'HEAD').decode().strip() == expected, 'HEAD changed during preparation')
        raw = encoded_json(manifest)
        write_new(output / 'manifest.json', raw)
        digest = sha256(raw)
        write_new(output / 'manifest.sha256', (digest + '  manifest.json\n').encode('ascii'))
        need(sha256((output / 'manifest.json').read_bytes()) == digest, 'Saved manifest digest differs')
        report = {'status': 'verified-local-preparation', 'baseCommit': base, 'preparedHEAD': expected,
                  'preparedTree': final_tree, 'manifestSHA256': digest, 'changedPaths': len(paths),
                  'deletedPaths': sum(item['deleted'] for item in paths), 'uniqueBlobs': len(blobs),
                  'utf8Blobs': sum(item['encoding'] == 'utf-8' for item in blobs),
                  'base64Blobs': sum(item['encoding'] == 'base64' for item in blobs),
                  'chunks': sum(len(item['chunks']) for item in blobs), 'uniqueContentBytes': sum(item['bytes'] for item in blobs),
                  'trackedWorkingFilesVerifiedTwice': working, 'reconstructedTreeMatches': True,
                  'gitIndexAndHEADUnchanged': True, 'networkCalls': 0, 'remoteActivation': False,
                  'output': str(output)}
        write_new(output / 'report.json', encoded_json(report))
        return report
    except Exception as error:
        write_new(output / 'FAILED.json', encoded_json({'status': 'failed-incomplete-preparation', 'error': str(error)}))
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--base', required=True)
    parser.add_argument('--expected-head', required=True)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    result = prepare(args.repo, args.base, args.expected_head, args.output)
    print(json.dumps(result, ensure_ascii=True, indent=2))


if __name__ == '__main__':
    main()
