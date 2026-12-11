"""Independently compare actual macOS system icons with packaged Mouse artwork."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import re

APP_ID = 'com.osminog.desktop.preview'
ICON = 'MouseSystem-v66.icns'
SIZES = (16, 32, 128)
HELPERS = {'main': ('', ''), 'helper': ('Mouse Browser Helper.app', '.helper'),
           'renderer': ('Mouse Browser Helper (Renderer).app', '.helper.Renderer'),
           'gpu': ('Mouse Browser Helper (GPU).app', '.helper.GPU'),
           'plugin': ('Mouse Browser Helper (Plugin).app', '.helper.Plugin')}


def need(value, message):
    if not value:
        raise ValueError('Mac66 system icon: ' + message)


def compare(reference, actual, size):
    need(size in SIZES and len(reference) == len(actual) == size * size * 4, 'invalid raw native bitmap')
    # Compare the actual black head geometry. A generic monochrome document
    # cannot pass by sharing a white background; the old coloured logo cannot
    # pass by merely having an opaque image. Exclude the system's outer shadow.
    ref_mask, actual_mask = set(), set()
    colored = samples = 0
    for y in range(size):
        for x in range(size):
            if not (.13 * size <= x <= .87 * size and .13 * size <= y <= .87 * size):
                continue
            i = (y * size + x) * 4
            r, a = reference[i:i+4], actual[i:i+4]
            rb = r[3] >= 128 and max(r[:3]) < 96
            ab = a[3] >= 128 and max(a[:3]) < 96
            if rb:
                ref_mask.add((x, y))
            if ab:
                actual_mask.add((x, y))
            colored += a[3] >= 128 and max(a[:3]) - min(a[:3]) > 32
            samples += 1
    need(len(ref_mask) >= size * size * .06, 'packaged reference lacks the Mouse head')
    need(colored <= samples * .01, 'system icon contains unexpected colour')
    need(actual_mask, 'system icon lacks the Mouse head')

    def bounds(mask):
        return [min(x for x, _ in mask), min(y for _, y in mask),
                max(x for x, _ in mask) + 1, max(y for _, y in mask) + 1]

    reference_bounds, actual_bounds = bounds(ref_mask), bounds(actual_mask)
    def placement(box):
        left, top, right, bottom = box
        return max(right - left, bottom - top), (left + right) / 2, (top + bottom) / 2

    ref_side, ref_x, ref_y = placement(reference_bounds)
    actual_side, actual_x, actual_y = placement(actual_bounds)
    # IconServices may inset the same artwork within the system tile. Allow
    # only a bounded uniform scale and a pixel-sized centering difference;
    # preserve aspect ratio, orientation and the original colour check above.
    need(.80 <= actual_side / ref_side <= 1.20, 'system head scale differs')
    need(max(abs(actual_x - ref_x), abs(actual_y - ref_y)) <= max(1, size * .025), 'system head position differs')
    grid = 128
    def normalized(mask, side, center_x, center_y):
        return {(x, y) for y in range(grid) for x in range(grid)
                if (math.floor(center_x - side / 2 + (x + .5) * side / grid),
                    math.floor(center_y - side / 2 + (y + .5) * side / grid)) in mask}

    reference_shape = normalized(ref_mask, ref_side, ref_x, ref_y)
    actual_shape = normalized(actual_mask, actual_side, actual_x, actual_y)
    overlap, union = len(reference_shape & actual_shape), len(reference_shape | actual_shape)
    ratio = overlap / union if union else 0
    need(ratio >= (.60 if size == 16 else .78), 'system icon does not match the packaged Mouse head')
    return {'size': size, 'intersection': overlap, 'union': union, 'overlap': ratio,
            'referenceBlack': len(ref_mask), 'actualBlack': len(actual_mask), 'colored': colored,
            'rawOverlap': len(ref_mask & actual_mask) / len(ref_mask | actual_mask),
            'normalization': {'method': 'bounded-centered-uniform-scale', 'grid': grid,
                              'referenceBounds': reference_bounds, 'actualBounds': actual_bounds}}


def verify(binding, pid, read):
    need(type(pid) is int and pid > 0 and type(binding) is dict, 'invalid process binding')
    registration = binding.get('registration', {})
    need(registration.get('pid') == pid and registration.get('version') == '6.0.66'
         and registration.get('attempted') is True and registration.get('registered') is True
         and type(registration.get('status')) is int and registration['status'] == 0
         and registration.get('bundleId') == APP_ID and registration.get('iconFile') == ICON
         and registration.get('method') == 'LSRegisterURL' and registration.get('asynchronous') is True,
         'real asynchronous app registration did not succeed')
    need(binding.get('codesignVerified') is True, 'installed code signature was not verified')

    def raw(row):
        need(type(row) is dict and set(row) == {'file', 'bytes', 'sha256'}, 'raw image binding differs')
        name = row['file']
        need(isinstance(name, str) and Path(name).name == name and '..' not in name, 'unsafe icon evidence path')
        data = read(name)
        need(type(row['bytes']) is int and len(data) == row['bytes'] and 0 < len(data) <= 2 * 1024**2
             and hashlib.sha256(data).hexdigest() == row['sha256'], 'raw native icon bytes changed')
        return data

    observed = json.loads(raw(binding.get('native')))
    need(observed.get('schema') == 1 and observed.get('ok') is True and observed.get('readOnly') is True
         and observed.get('method') == 'NSWorkspace.iconForFile+NSRunningApplication.icon'
         and observed.get('pid') == pid and observed.get('bundleId') == APP_ID
         and observed.get('version') == '6.0.66' and observed.get('iconFile') == ICON,
         'independent native observation belongs to another process or bundle')
    bundles = observed.get('bundles')
    need(type(bundles) is list and len(bundles) == 5 and {b.get('name') for b in bundles} == set(HELPERS), 'all five app bundles are required')
    hashes = set()
    for bundle in bundles:
        name, suffix = HELPERS[bundle['name']]
        need(bundle.get('relativePath') == ('Contents/Frameworks/' + name if name else '')
             and bundle.get('bundleId') == APP_ID + suffix and bundle.get('iconFile') == ICON
             and type(bundle.get('bytes')) is int and 8 < bundle['bytes'] < 2 * 1024**2
             and re.fullmatch('[0-9a-f]{64}', bundle.get('sha256', '')), 'helper icon/identity differs')
        hashes.add((bundle['bytes'], bundle['sha256']))
    need(len(hashes) == 1, 'main/helper ICNS bytes must match')
    references = observed.get('references')
    need(type(references) is list and len(references) == 3 and {r.get('size') for r in references} == set(SIZES), 'reference sizes differ')
    refs = {}
    for row in references:
        refs[row['size']] = raw(row['rgba']); need(raw(row['png']).startswith(b'\x89PNG\r\n\x1a\n'), 'reference PNG missing')
    images = observed.get('images')
    expected = {('workspace', name, size) for name in HELPERS for size in SIZES} | {('running', 'main', size) for size in SIZES}
    need(type(images) is list and len(images) == len(expected)
         and {(r.get('kind'), r.get('bundle'), r.get('size')) for r in images} == expected,
         'actual running/workspace icon observations are missing')
    comparisons = []
    for row in images:
        actual = raw(row['rgba']); need(raw(row['png']).startswith(b'\x89PNG\r\n\x1a\n'), 'actual native PNG missing')
        comparisons.append({'kind': row['kind'], 'bundle': row['bundle'], **compare(refs[row['size']], actual, row['size'])})
    return {'verified': True, 'pid': pid, 'bundles': 5, 'comparisons': comparisons}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--directory', required=True); parser.add_argument('--binding', required=True); parser.add_argument('--pid', type=int, required=True)
    args = parser.parse_args()
    directory = Path(args.directory)
    def read(name):
        file = directory / name
        need(file.is_file() and not file.is_symlink() and file.stat().st_size <= 2 * 1024**2, 'ordinary bounded evidence required')
        return file.read_bytes()
    result = verify(json.loads(Path(args.binding).read_text()), args.pid, read)
    print(json.dumps(result, separators=(',', ':')))
