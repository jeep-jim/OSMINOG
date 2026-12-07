#!/usr/bin/env python3
"""Validate source-bound Android63 page-boundary measurements without a device.

The caller must separately bind the native instrumentation result, source, and
actual PNG files. This reader checks measured values, not just success flags.
"""
import argparse
import json
import math
from pathlib import Path


MAX_PROOF_BYTES = 512 * 1024
ORIENTATIONS = ('portrait', 'landscape')
THEMES = ('light', 'dark')
KINDS = ('short', 'long', 'fixed')
NATIVE_KEYS = {
    'hostBounds', 'surfaceBounds', 'holderFrame', 'documentBounds', 'rootBounds',
    'safeTop', 'safeLeft', 'safeRight', 'bottomProtection', 'footerGapPx', 'imeVisible',
    'imeBottom', 'surfaceValid', 'sessionBound', 'addressBounds', 'edgeToEdge',
    'topProtection', 'endScrollGapPx', 'scrollBottomProtection', 'fadeExtentPx', 'addressTopPaddingPx',
}
DOM_KEYS = {
    'id', 'sequence', 'devicePixelRatio', 'innerHeight', 'clientHeight',
    'visualHeight', 'visualWidth', 'rootPaddingTop', 'rootPaddingBottom', 'scrollHeight', 'scrollY', 'clicks', 'elements',
}


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def object_keys(value, expected, where):
    require(type(value) is dict and set(value) == set(expected), where + ': unexpected fields')


def integer(value, where, minimum=0, maximum=32768):
    require(type(value) is int and minimum <= value <= maximum, where + ': bounded integer required')
    return value


def number(value, where, minimum=-1000000, maximum=1000000):
    require(type(value) in (int, float) and minimum <= value <= maximum and math.isfinite(value),
            where + ': finite bounded number required')
    return value


def rect(value, where, *, css=False):
    require(type(value) is list and len(value) == 4, where + ': four coordinates required')
    for item in value:
        (number if css else integer)(item, where)
    require(value[0] < value[2] and value[1] < value[3], where + ': empty or inverted rectangle')
    return value


def width(box):
    return box[2] - box[0]


def height(box):
    return box[3] - box[1]


def contains(outer, inner):
    return outer[0] <= inner[0] < inner[2] <= outer[2] and outer[1] <= inner[1] < inner[3] <= outer[3]


def verify_native(value, orientation, where, *, ime=False):
    object_keys(value, NATIVE_KEYS, where)
    for key in ('hostBounds', 'surfaceBounds', 'holderFrame', 'documentBounds', 'rootBounds', 'addressBounds'):
        rect(value[key], where + '.' + key)
    for key in ('safeTop', 'safeLeft', 'safeRight', 'bottomProtection', 'footerGapPx', 'imeBottom',
                'topProtection', 'endScrollGapPx', 'scrollBottomProtection', 'addressTopPaddingPx'):
        integer(value[key], where + '.' + key)
    require(value['surfaceValid'] is True and value['sessionBound'] is True, where + ': live bound surface required')
    require(value['imeVisible'] is ime, where + ': wrong IME state')
    host, surface, holder, document, root, address = (value[key] for key in (
        'hostBounds', 'surfaceBounds', 'holderFrame', 'documentBounds', 'rootBounds', 'addressBounds'))
    require((width(root) < height(root)) if orientation == 'portrait' else (width(root) > height(root)),
            where + ': orientation does not match the measured root')
    require(contains(root, host) and host[:3] == root[:3], where + ': host must retain the root top and width')
    if ime:
        require(0 < value['imeBottom'] < height(root) and host[3] < root[3], where + ': IME must reduce the real host')
    else:
        require(value['imeBottom'] == 0 and host == root, where + ': hidden IME requires the full actual host')
    require(value['edgeToEdge'] is True and surface == [host[0] + value['safeLeft'], host[1],
                        host[2] - value['safeRight'], host[3]],
            where + ': the physical surface must continue through both vertical system edges and under the address bar')
    require(holder == [0, 0, width(surface), height(surface)], where + ': surface holder size disagrees with its view')
    extent = number(value['fadeExtentPx'], where + '.fadeExtentPx', .1, height(host))
    require(abs(extent - min(height(host) / 3, max(height(host) * 70 / 1280, value['safeTop'] * 1.4))) <= .01
            and value['topProtection'] == math.ceil(extent), where + ': endpoint must follow the actual painted fade')
    require(value['endScrollGapPx'] == value['footerGapPx']
            and value['scrollBottomProtection'] == value['bottomProtection'] + value['endScrollGapPx']
            and 0 < value['addressTopPaddingPx'] and abs(value['endScrollGapPx'] - 4 * value['addressTopPaddingPx']) <= 3,
            where + ': the normal-flow32dp reserve must stay separate from the8dp address padding')
    require(0 < value['footerGapPx'] < value['bottomProtection'] < height(host) - value['topProtection'],
            where + ': positive protected chrome/fade and nonempty document required')
    require(document == [surface[0], host[1] + value['topProtection'], surface[2], host[3] - value['bottomProtection']],
            where + ': clear interactive bounds must remain inside the full visual surface')
    require(contains(host, address) and document[3] == address[1] + value['addressTopPaddingPx'],
            where + ': bottom-fixed controls must meet the visible address control row')
    return value


def verify_dom(value, native, case_id, kind, where, *, reduced=False):
    object_keys(value, DOM_KEYS, where)
    require(value['id'] == case_id, where + ': another fixture reported this geometry')
    integer(value['sequence'], where + '.sequence', 1, 10000000)
    scale = number(value['devicePixelRatio'], where + '.devicePixelRatio', .1, 16)
    for key in ('innerHeight', 'clientHeight', 'visualHeight', 'scrollHeight'):
        number(value[key], where + '.' + key, 1)
    number(value['scrollY'], where + '.scrollY', -1)
    object_keys(value['clicks'], ('first', 'last', 'fixed'), where + '.clicks')
    for key, count in value['clicks'].items():
        integer(count, where + '.clicks.' + key, 0, 64)
    object_keys(value['elements'], ('first', 'last', 'fixed') if kind == 'fixed' else ('first', 'last'), where + '.elements')
    for key, box in value['elements'].items():
        rect(box, where + '.elements.' + key, css=True)
    tolerance = max(4.0, scale)
    # Gecko may retain its layout viewport while the real IME changes the
    # visual viewport. The full/restored host must match all three measures.
    measured = ('visualHeight',) if reduced else ('innerHeight', 'clientHeight', 'visualHeight')
    require(all(abs(value[key] * scale - (height(native['surfaceBounds']) - native['bottomProtection'])) <= tolerance for key in measured),
            where + ': DOM viewport must match full surface minus the actual Gecko dynamic toolbar')
    number(value['visualWidth'], where + '.visualWidth', 1)
    require(abs(value['visualWidth'] * scale - width(native['surfaceBounds'])) <= tolerance,
            where + ': actual CSS scale must match the physical surface width')
    for name, expected in (('rootPaddingTop', native['topProtection']), ('rootPaddingBottom', native['scrollBottomProtection'])):
        number(value[name], where + '.' + name, 0)
        require(abs(value[name] * scale - expected) <= tolerance,
                where + ': isolated document endpoint spacing must match native protection: ' + name)
    require(value['scrollHeight'] + 4 >= max(value['clientHeight'], value['visualHeight']), where + ': impossible document extent')
    require(value['scrollY'] <= value['scrollHeight'] - value['visualHeight'] + 4, where + ': scroll exceeds document extent')
    return value


def physical_dom(dom, native, key):
    box, scale, surface = dom['elements'][key], dom['devicePixelRatio'], native['surfaceBounds']
    return [math.floor(surface[index % 2] + coordinate * scale + .5) for index, coordinate in enumerate(box)]


def verify_tap(value, native, expected_dom, before, after, where):
    object_keys(value, ('nativeBounds', 'domBounds', 'documentBounds', 'clicksBefore', 'clicksAfter', 'passed'), where)
    require(value['passed'] is True, where + ': failed native tap')
    for key in ('nativeBounds', 'domBounds', 'documentBounds'):
        rect(value[key], where + '.' + key)
    integer(value['clicksBefore'], where + '.clicksBefore', 0, 64)
    integer(value['clicksAfter'], where + '.clicksAfter', 0, 64)
    require(value['clicksBefore'] == before and value['clicksAfter'] == after and after == before + 1,
            where + ': exactly one expected DOM click is required')
    require(value['documentBounds'] == native['documentBounds'], where + ': tap belongs to another viewport')
    require(value['domBounds'] == expected_dom, where + ': tap DOM bounds disagree with the independent page report')
    require(contains(value['documentBounds'], value['domBounds']) and contains(value['documentBounds'], value['nativeBounds']),
            where + ': the complete control must be clear of system bars and browser glass')
    box, actual = value['nativeBounds'], value['domBounds']
    x, y = (box[0] + box[2]) // 2, (box[1] + box[3]) // 2
    require(actual[0] <= x < actual[2] and actual[1] <= y < actual[3], where + ': native tap center misses its DOM control')


def verify_boundaries(proof):
    """Raise AssertionError for invalid evidence; return a bounded review map."""
    object_keys(proof, ('schema', 'fixture', 'physicalPhoneVerified', 'cases', 'passed'), 'boundaries')
    require(proof['schema'] == 'mouse-home62-boundaries/v1' and proof['fixture'] is True and
            proof['physicalPhoneVerified'] is False and proof['passed'] is True, 'boundaries: exact successful fixture scope required')
    cases = proof['cases']
    require(type(cases) is list and len(cases) == 12, 'boundaries: all twelve native cases required')
    expected = {f'{orientation}-{theme}-{kind}' for orientation in ORIENTATIONS for theme in THEMES for kind in KINDS}
    seen, roots, screenshots = set(), {}, []
    for row in cases:
        require(type(row) is dict and type(row.get('id')) is str and row['id'] in expected and row['id'] not in seen,
                'boundaries: unexpected or duplicate native case')
        case_id = row['id']; seen.add(case_id)
        orientation, theme, kind = case_id.split('-')
        has_ime = orientation == 'portrait' and kind == 'long'
        keys = {'id', 'orientation', 'theme', 'kind', 'initialNative', 'initialDom', 'first', 'last',
                'swipes', 'finalNative', 'finalDom', 'screenshot', 'passed'} | ({'ime'} if has_ime else set())
        object_keys(row, keys, case_id)
        require((row['orientation'], row['theme'], row['kind']) == (orientation, theme, kind) and row['passed'] is True,
                case_id + ': mismatched case identity or failure')
        initial_native = verify_native(row['initialNative'], orientation, case_id + '.initialNative')
        final_native = verify_native(row['finalNative'], orientation, case_id + '.finalNative')
        require(initial_native == final_native, case_id + ': final native viewport must restore all measured geometry')
        root = initial_native['rootBounds']
        require(orientation not in roots or roots[orientation] == root, case_id + ': orientation changed its actual root')
        roots[orientation] = root
        initial = verify_dom(row['initialDom'], initial_native, case_id, kind, case_id + '.initialDom')
        final = verify_dom(row['finalDom'], final_native, case_id, kind, case_id + '.finalDom')
        require(initial['devicePixelRatio'] == final['devicePixelRatio'], case_id + ': fixture density changed')
        require(initial['sequence'] < final['sequence'], case_id + ': final DOM observation must be newer')
        require(abs(initial['scrollY']) <= 1 and initial['clicks'] == {'first': 0, 'last': 0, 'fixed': 0},
                case_id + ': fixture must begin at the top with no clicks')
        key = 'fixed' if kind == 'fixed' else 'last'
        wanted_clicks = {'first': 1, 'last': 0, 'fixed': 0}; wanted_clicks[key] = 2 if has_ime else 1
        require(final['clicks'] == wanted_clicks, case_id + ': final page counters disagree with actual taps')
        integer(row['swipes'], case_id + '.swipes', 1 if kind == 'long' else 0, 10 if kind == 'long' else 0)
        if kind == 'long':
            require(final['scrollY'] > 0 and abs(final['scrollHeight'] - final['scrollY'] - height(final_native['surfaceBounds']) / final['devicePixelRatio']) <= 4,
                    case_id + ': normal document end was not reached')
        else:
            require(abs(final['scrollY']) <= 1, case_id + ': short/fixed fixture unexpectedly scrolled')
        verify_tap(row['first'], initial_native, physical_dom(initial, initial_native, 'first'), 0, 1, case_id + '.first')
        verify_tap(row['last'], final_native, physical_dom(final, final_native, key), 0, 1, case_id + '.last')
        if has_ime:
            ime = row['ime']
            object_keys(ime, ('reduced', 'reducedDom', 'restored', 'restoredDom', 'sessionIdentityBefore',
                              'sessionIdentityAfter', 'sameSession', 'swipes', 'last', 'passed'), case_id + '.ime')
            require(ime['passed'] is True and ime['sameSession'] is True, case_id + ': native same-session assertion required')
            integer(ime['swipes'], case_id + '.ime.swipes', 0, 10)
            for identity in ('sessionIdentityBefore', 'sessionIdentityAfter'):
                integer(ime[identity], case_id + '.' + identity, -2147483648, 2147483647)
            require(ime['sessionIdentityBefore'] == ime['sessionIdentityAfter'], case_id + ': keyboard replaced the observed session')
            reduced = verify_native(ime['reduced'], orientation, case_id + '.ime.reduced', ime=True)
            restored = verify_native(ime['restored'], orientation, case_id + '.ime.restored')
            require(reduced['rootBounds'] == root and restored == initial_native,
                    case_id + ': keyboard must retain the root and restore the original complete geometry')
            reduced_dom = verify_dom(ime['reducedDom'], reduced, case_id, kind, case_id + '.ime.reducedDom', reduced=True)
            restored_dom = verify_dom(ime['restoredDom'], restored, case_id, kind, case_id + '.ime.restoredDom')
            require(initial['devicePixelRatio'] == reduced_dom['devicePixelRatio'] == restored_dom['devicePixelRatio'],
                    case_id + ': IME changed fixture density')
            require(initial['sequence'] < reduced_dom['sequence'] < restored_dom['sequence'] < final['sequence'],
                    case_id + ': fresh reduced, restored and post-tap DOM reports required')
            require(reduced_dom['clicks'] == restored_dom['clicks'] == {'first': 1, 'last': 1, 'fixed': 0},
                    case_id + ': keyboard reports must preserve both preceding clicks')
            verify_tap(ime['last'], restored, physical_dom(final, restored, key), 1, 2, case_id + '.ime.last')
        screenshot = f'home62-boundary-{case_id}.png'
        require(row['screenshot'] == screenshot, case_id + ': screenshot must be the exact owned fixture basename')
        screenshots.append({'name': screenshot, 'width': width(root), 'height': height(root)})
    require(seen == expected and width(roots['portrait']) == height(roots['landscape']) and
            height(roots['portrait']) == width(roots['landscape']), 'boundaries: both rotations of the same display required')
    return {'schema': 'mouse-home62-boundaries-review/v1', 'passed': True, 'caseCount': 12,
            'imeCaseCount': 2, 'physicalPhoneVerified': False, 'screenshots': screenshots}


def load_boundaries(path):
    with Path(path).open('rb') as stream:
        raw = stream.read(MAX_PROOF_BYTES + 1)
    require(0 < len(raw) <= MAX_PROOF_BYTES, 'boundaries: evidence file exceeds its bounded size')
    def pairs(items):
        value = {}
        for key, item in items:
            require(key not in value, 'boundaries: duplicate JSON field')
            value[key] = item
        return value
    def constant(_):
        raise AssertionError('boundaries: non-finite JSON constant')
    return json.loads(raw.decode('utf-8'), object_pairs_hook=pairs, parse_constant=constant)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('proof', type=Path)
    arguments = parser.parse_args()
    print(json.dumps(verify_boundaries(load_boundaries(arguments.proof)), sort_keys=True))
