#!/usr/bin/env python3
"""Replay only inventory on original failed bytes; never accept a source run."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[4]
SOURCE = 'a72dcbd306abd3969b5366917fdba0dd3cb436fd'


def load(tree, name):
    path = tree / 'tools/mouse665-macos-native.py'
    spec = importlib.util.spec_from_file_location(name, path)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


def rejected(reader, directory):
    try:
        reader.inventory(directory)
    except ValueError as error:
        assert str(error) == 'Mac62 native: missing/bloated proof inventory'
        return str(error)
    raise AssertionError('The bounded inventory accepted an excess file.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--original', type=Path, required=True)
    parser.add_argument('--original-source-tree', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--temp-parent', type=Path)
    args = parser.parse_args()
    assert subprocess.check_output(['git', '-C', str(args.original_source_tree), 'rev-parse', 'HEAD'], text=True).strip() == SOURCE
    manifest_path = ROOT / 'tools/fixtures/mouse665-ui-source16-inventory.json'
    manifest = json.loads(manifest_path.read_bytes())
    expected = sorted([{'file': row['name'], 'name': Path(row['name']).name,
                        'size': row['bytes'], 'sha256': row['sha256']}
                       for row in manifest['members']], key=lambda row: row['file'])
    assert len(expected) == 130 and not (args.original / 'summary.json').exists()
    original = load(args.original_source_tree, 'source16_original_inventory')
    patched = load(ROOT, 'source17_patched_inventory')
    refusal = rejected(original, args.original)
    observed = patched.inventory(args.original)
    assert observed == expected
    with tempfile.TemporaryDirectory(prefix='mouse665-original-inventory-', dir=args.temp_parent) as temporary:
        copy = Path(temporary) / 'files'
        shutil.copytree(args.original, copy)
        assert patched.inventory(copy) == expected
        (copy / 'unexpected-proof.txt').write_bytes(b'An additional 131st file must be refused.\n')
        extra_refusal = rejected(patched, copy)
        assert len([path for path in copy.rglob('*') if path.is_file()]) == 131
    assert patched.inventory(args.original) == expected
    receipt = {
        'schema': 1, 'source16': manifest['source'], 'artifact': manifest['archive'],
        'actualSource16UIStep': {'number': 12, 'conclusion': 'failure'},
        'originalFailure': {'inventoryCount': 130, 'sourceLimit': 106, 'message': refusal,
                            'summaryPresent': False, 'originalInventoryUnchanged': True},
        'budget': {'retained': 100, 'glassPaintUnderPNG': 18, 'roomCapacityPNG': 6,
                   'themeTemperaturePNG': 6, 'total': 130},
        'patchedInventoryReplay': {'allOriginal130NamesSizesAndSHA256Match': True,
                                  'firstExtra131Refused': True, 'extraMessage': extra_refusal,
                                  'originalsChanged': False, 'temporaryCopyRemoved': True},
        'focusedRegressionCommand': 'python3 -B -m unittest discover -s tools -p test_mouse665_ui_inventory.py -v',
        'focusedRegressionsExecutedByReplay': False,
        'sourceFiles': {name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest() for name in (
            'tools/mouse665-macos-core.py', 'tools/mouse665-macos-native.py', 'tools/test_mouse665_ui_inventory.py',
            'tools/fixtures/mouse665-ui-source16-inventory.json')},
        'originalCoreSHA256': hashlib.sha256((args.original_source_tree / 'tools/mouse665-macos-core.py').read_bytes()).hexdigest(),
        'wholeSource16Acceptance': False,
        'boundary': 'Original Source16 failure remains failed. This proves only the corrected inventory budget. '
                    'No synthetic candidate summary, native rerun, pin, source activation or publication is performed.'
    }
    assert not args.output.exists()
    args.output.write_text(json.dumps(receipt, indent=2) + '\n')
    print(json.dumps({'receipt': str(args.output), 'bytes': args.output.stat().st_size,
                      'sha256': hashlib.sha256(args.output.read_bytes()).hexdigest(),
                      'inventory130': 'PASS', 'extra131': 'REFUSED', 'wholeSource16Acceptance': False}))


if __name__ == '__main__':
    main()
