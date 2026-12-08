#!/usr/bin/env python3
"""Seal or re-read the exact Windows65 three-file source candidate."""
from __future__ import annotations
import argparse
import importlib.util
import os
from pathlib import Path
import re
import subprocess
_spec = importlib.util.spec_from_file_location('mouse664_windows_candidate_common', Path(__file__).with_name('mouse665-windows-common.py'))
C = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(C)
need = C.need
MANIFEST = 'mouse-windows-build.json'
SUMS = 'SHA256SUMS.txt'


def proof(file, relative):
    value = C.identity(file)
    return {'path': relative, 'size': value['size'], 'sha256': value['sha256']}


def verify_candidate(directory, tree, source, run, attempt):
    directory, tree = Path(directory), Path(tree)
    need(directory.is_dir() and not directory.is_symlink() and {file.name for file in directory.iterdir()} == {C.PACKAGE, MANIFEST, SUMS},
         'candidate must contain exactly the three reviewed ordinary files')
    for name in (C.PACKAGE, MANIFEST, SUMS):
        C.regular(directory / name)
    candidate = C.candidate_identity(directory / C.PACKAGE)
    binding = C.source_identity(source, run, attempt)
    value = C.read(directory / MANIFEST)
    need(value.get('schema') == 1 and value.get('version') == C.VERSION and value.get('displayName') == 'Mouse'
         and value.get('source') == source and value.get('runId') == binding['runId'] and value.get('runAttempt') == binding['attempt']
         and value.get('platform') == 'win32' and value.get('arch') == 'x64' and value.get('package') == candidate
         and value.get('sourceFiles') == C.fingerprints(tree), 'exact Windows candidate source/run/package inventory differs')
    need((directory / SUMS).read_text(encoding='utf-8') == candidate['sha256'] + '  ' + candidate['name'] + '\n', 'exact installer checksum required')
    need(value.get('actualInstalled') is True and value.get('actual56Upgrade') is True and value.get('ownerContinuityVerified') is True
         and value.get('actualSignedIn56UpgradeVerified') is True and value.get('publicChannelDownloadVerified') is False
         and value.get('freshPublisherInstallVerified') is False and value.get('physicalUserDeviceVerified') is False,
         'source candidate acceptance scope differs')
    for name, relative in [('nativeProof', 'mouse65-native/summary.json'), ('upgradeProof', 'mouse65-native/upgrades/windows56/upgrade-acceptance.json'),
                           ('ownerProof', 'mouse65-native/owner/owner-summary.json'),
                           ('accountUpgradeProof', 'mouse65-native/upgrades/account56/account-upgrade-acceptance.json')]:
        row = value.get(name, {})
        need(set(row) == {'path', 'sha256', 'size'} and row['path'] == relative and type(row['size']) is int and 0 < row['size'] <= 32*1024**2
             and re.fullmatch('[a-f0-9]{64}', row.get('sha256', '')), 'exact native/production upgrade receipt identity missing')
    need((value.get('signing'), value.get('authenticode')) in (('unsigned', False), ('authenticode', True)), 'unsupported or unmeasured signature claim')
    return value


def seal(directory, native, tree, source, run, attempt):
    directory, native, tree = Path(directory), Path(native), Path(tree)
    need(directory.is_dir() and {file.name for file in directory.iterdir()} == {C.PACKAGE}, 'fresh one-installer staging directory required before sealing')
    need(subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() == source, 'exact source checkout required')
    binding = C.source_identity(source, run, attempt)
    need(C.execution_identity(binding, os.environ) == binding, 'only the original source execution may seal the source candidate')
    package = directory / C.PACKAGE
    summary = C.load('mouse665-windows-native.py', tree).verify(native, package, tree, source, run, attempt)
    signatures = summary['authenticode']
    signed = signatures['installer']['status'] == 'Valid'
    value = {'schema': 1, 'version': C.VERSION, 'displayName': 'Mouse', 'source': source, 'runId': binding['runId'], 'runAttempt': binding['attempt'],
             'platform': 'win32', 'arch': 'x64', 'package': C.candidate_identity(package), 'sourceFiles': C.fingerprints(tree),
             'nativeProof': proof(native / 'summary.json', 'mouse65-native/summary.json'),
             'upgradeProof': proof(native / 'upgrades/windows56/upgrade-acceptance.json', 'mouse65-native/upgrades/windows56/upgrade-acceptance.json'),
             'ownerProof': proof(native / 'owner/owner-summary.json', 'mouse65-native/owner/owner-summary.json'),
             'accountUpgradeProof': proof(native / 'upgrades/account56/account-upgrade-acceptance.json', 'mouse65-native/upgrades/account56/account-upgrade-acceptance.json'),
             'ownerContinuityVerified': True, 'actualSignedIn56UpgradeVerified': True,
             'signing': 'authenticode' if signed else 'unsigned', 'authenticode': signed, 'actualInstalled': True, 'actual56Upgrade': True,
             'publicChannelDownloadVerified': False, 'freshPublisherInstallVerified': False, 'physicalUserDeviceVerified': False}
    C.write(directory / MANIFEST, value)
    (directory / SUMS).write_text(value['package']['sha256'] + '  ' + C.PACKAGE + '\n', encoding='utf-8', newline='\n')
    verify_candidate(directory, tree, source, run, attempt)
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=('seal', 'candidate', 'native'))
    for name in ('directory', 'source-tree', 'source', 'run', 'attempt'):
        parser.add_argument('--' + name, required=True)
    parser.add_argument('--native')
    args = parser.parse_args()
    if args.command == 'seal':
        need(args.native, '--native is required to seal actual acceptance')
        seal(args.directory, args.native, args.source_tree, args.source, args.run, args.attempt)
    else:
        value = verify_candidate(args.directory, args.source_tree, args.source, args.run, args.attempt)
        if args.command == 'native':
            need(args.native, '--native is required for independent original proof readback')
            root = Path(args.native)
            C.load('mouse665-windows-native.py', args.source_tree).verify(root, Path(args.directory) / C.PACKAGE, Path(args.source_tree), args.source, args.run, args.attempt)
            need(value['nativeProof'] == proof(root / 'summary.json', 'mouse65-native/summary.json')
                 and value['upgradeProof'] == proof(root / 'upgrades/windows56/upgrade-acceptance.json', 'mouse65-native/upgrades/windows56/upgrade-acceptance.json')
                 and value['ownerProof'] == proof(root / 'owner/owner-summary.json', 'mouse65-native/owner/owner-summary.json')
                 and value['accountUpgradeProof'] == proof(root / 'upgrades/account56/account-upgrade-acceptance.json', 'mouse65-native/upgrades/account56/account-upgrade-acceptance.json'),
                 'candidate and original native proof hashes differ')
    print('MOUSE_665_WINDOWS_CANDIDATE_BYTES_BOUND' if args.command == 'seal' else 'MOUSE_665_WINDOWS_CANDIDATE_EVIDENCE_PASS', flush=True)


if __name__ == '__main__':
    main()
