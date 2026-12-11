"""Independently compare actual macOS system icons with packaged Mouse artwork."""
import argparse
import hashlib
import json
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
    overlap = union = ref_black = actual_black = colored = samples = 0
    for y in range(size):
        for x in range(size):
            if not (.13 * size <= x <= .87 * size and .13 * size <= y <= .87 * size):
                continue
            i = (y * size + x) * 4
            r, a = reference[i:i+4], actual[i:i+4]
            rb = r[3] >= 128 and max(r[:3]) < 96
            ab = a[3] >= 128 and max(a[:3]) < 96
            ref_black += rb; actual_black += ab; overlap += rb and ab; union += rb or ab
            colored += a[3] >= 128 and max(a[:3]) - min(a[:3]) > 32
            samples += 1
    need(ref_black >= size * size * .06, 'packaged reference lacks the Mouse head')
    ratio = overlap / union if union else 0
    need(colored <= samples * .01, 'system icon still contains the old coloured mark')
    need(ratio >= (.60 if size == 16 else .78), 'system icon does not match the packaged Mouse head')
    return {'size': size, 'intersection': overlap, 'union': union, 'overlap': ratio,
            'referenceBlack': ref_black, 'actualBlack': actual_black, 'colored': colored}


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
