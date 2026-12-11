"""Independently compare actual macOS system icons with packaged Mouse artwork."""
import argparse
from functools import lru_cache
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


@lru_cache(maxsize=96)
def scaled_reference_mask(reference, size, width):
    """Resize the original RGBA uniformly before applying the black predicate."""
    offset = (size - width) / 2
    mask = set()
    for y in range(math.ceil(.13 * size), math.floor(.87 * size) + 1):
        for x in range(math.ceil(.13 * size), math.floor(.87 * size) + 1):
            if not (offset <= x + .5 < offset + width and offset <= y + .5 < offset + width):
                continue
            sx, sy = (x + .5 - offset) * size / width - .5, (y + .5 - offset) * size / width - .5
            x0, y0 = math.floor(sx), math.floor(sy)
            fx, fy = sx - x0, sy - y0
            taps = []
            for dx, dy, weight in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)),
                                   (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
                xx, yy = min(size - 1, max(0, x0 + dx)), min(size - 1, max(0, y0 + dy))
                taps.append(((yy * size + xx) * 4, weight))
            # Interpolate premultiplied colours, then return to straight RGBA;
            # transparent pixels must not create a dark edge in the reference.
            alpha = sum(reference[i + 3] * weight for i, weight in taps)
            if round(alpha) < 128:
                continue
            rgb = [round(sum(reference[i + c] * reference[i + 3] * weight for i, weight in taps) / alpha)
                   for c in range(3)]
            if max(rgb) < 96:
                mask.add((x, y))
    return frozenset(mask)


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
    # Source9's real small system tiles fit the original RGBA at 10/16 and
    # 22/32 pixels. Permit one 16px-grid step below that smallest inset;
    # retain the previous large-icon bound and the original colour/IoU limits.
    minimum_scale = 9 / 16 if size <= 32 else .80
    need(minimum_scale <= actual_side / ref_side <= 1.20, 'system head scale differs')
    need(max(abs(actual_x - ref_x), abs(actual_y - ref_y)) <= max(1, size * .025), 'system head position differs')
    # Estimate only uniform size from the observed ink bounds. Thresholding
    # can move each edge by one output pixel: convert that two-pixel width
    # uncertainty back to the full reference canvas, then try centered sizes.
    estimate, quantization = size * actual_side / ref_side, 2 * size / ref_side
    widths = range(math.ceil(max(size * minimum_scale, estimate - quantization)),
                   math.floor(min(size * 1.20, estimate + quantization)) + 1)
    candidates = []
    for width in widths:
        if (width - size) % 2:
            continue  # Keep the image center fixed at the same pixel phase.
        expected = scaled_reference_mask(reference, size, width)
        overlap, union = len(expected & actual_mask), len(expected | actual_mask)
        candidates.append((overlap / union if union else 0, width, overlap, union, len(expected)))
    need(candidates, 'no bounded centered reference size')
    ratio, width, overlap, union, expected_black = max(candidates)
    need(ratio >= (.60 if size == 16 else .78), 'system icon does not match the packaged Mouse head')
    return {'size': size, 'intersection': overlap, 'union': union, 'overlap': ratio,
            'referenceBlack': len(ref_mask), 'actualBlack': len(actual_mask), 'colored': colored,
            'rawOverlap': len(ref_mask & actual_mask) / len(ref_mask | actual_mask),
            'normalization': {'method': 'bounded-centered-uniform-rgba-resize', 'renderedSize': width,
                              'scale': width / size, 'minimumScale': minimum_scale, 'maximumScale': 1.20,
                              'resizedReferenceBlack': expected_black,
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
