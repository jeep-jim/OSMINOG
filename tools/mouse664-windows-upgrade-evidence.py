#!/usr/bin/env python3
"""Portable raw re-reader of both actual published Windows56 ->64 upgrades."""
import argparse
import importlib.util
import json
from pathlib import Path


def load(name):
    spec = importlib.util.spec_from_file_location('mouse664_windows_upgrade_reader_' + name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


U, B = load('mouse664-windows-upgrade.py'), load('mouse664-windows-update-button.py')
base = load('mouse656-upgrade-evidence.py')
base.VERSION = U.VERSION
base.load = lambda name: {'mouse656-upgrade.py': U, 'mouse656-update-button.py': B}[name]


def strict_json(data):
    def unique(pairs):
        result = dict(pairs)
        if len(result) != len(pairs):
            raise ValueError('Duplicate evidence JSON key')
        return result
    def finite(value):
        raise ValueError('Nonfinite evidence JSON constant: ' + value)
    result = json.loads(data, object_pairs_hook=unique, parse_constant=finite)
    json.dumps(result, allow_nan=False)
    return result


def compute(directory, package):
    directory, package = Path(directory), Path(package)
    base.need(directory.is_dir() and not directory.is_symlink(), 'ordinary Windows56 upgrade directory required')
    for file in directory.rglob('*'):
        base.need(not file.is_symlink(), 'linked upgrade evidence')
        if file.is_file():
            base.need(file.stat().st_nlink == 1 and 0 <= file.stat().st_size <= 64 * 1024**2, 'ordinary bounded upgrade evidence')
            if file.suffix == '.json':
                strict_json(file.read_text(encoding='utf-8'))
    candidate = U.candidate_identity(package)
    result = base.verify(directory, 'win32', U.OLD_VERSION, candidate)
    raw = strict_json((directory / 'mouse-637-update-button-native.json').read_text(encoding='utf-8'))
    base.need(raw.get('oldProcess', {}).get('installerSha256') == U.INSTALLER_SHA256,
              'published Windows56 installer module differs')
    base.need(result.get('from') == U.OLD_VERSION and result.get('to') == U.VERSION
              and result.get('platform') == 'win32' and result.get('publicChannelDownloadVerified') is False,
              'actual published Windows56 to64 raw acceptance scope differs')
    return {'schema': 1, 'status': 'PASS', **result, 'passed': True, 'actual56Upgrade': True,
            'physicalUserDeviceVerified': False, 'predecessorInstallerBlob': U.INSTALLER_BLOB,
            'predecessorInstallerSha256': U.INSTALLER_SHA256}


def verify(directory, package):
    directory = Path(directory)
    computed = compute(directory, package)
    archived = strict_json((directory / 'upgrade-acceptance.json').read_text(encoding='utf-8'))
    base.need(archived == computed, 'archived Windows56/64 acceptance differs from actual raw evidence')
    return computed


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--directory', type=Path, required=True)
    parser.add_argument('--package', type=Path, required=True)
    parser.add_argument('--output', type=Path)
    options = parser.parse_args(argv)
    if options.output is not None:
        expected = options.directory / 'upgrade-acceptance.json'
        base.need(options.output.resolve() == expected.resolve() and not options.output.exists(), 'fresh exact upgrade acceptance path required')
        result = compute(options.directory, options.package)
        options.output.write_text(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False) + '\n', encoding='utf-8')
    result = verify(options.directory, options.package)
    print(json.dumps(result, ensure_ascii=False, allow_nan=False))
    print('MOUSE_664_WINDOWS_UPGRADE_EVIDENCE_PASS')


if __name__ == '__main__':
    main()
