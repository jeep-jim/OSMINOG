#!/usr/bin/env python3
"""Read-only component review of the failed Source17 owner originals.

This never repairs a receipt, invents completedAt, edits an image, or accepts an
incomplete owner. It calls the exact frozen readers and separately enumerates
the original rejected sidebar pixels to diagnose the recorded failure.
"""
import argparse
from collections import Counter
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import subprocess

SOURCE = '3be3fd9179bef4f51c083b4a8d33d51bbf9208d8'
RUN = '48039342857'


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--raw', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    tree, raw, out = (x.resolve() for x in (args.source, args.raw, args.out))
    assert tree != raw and raw != out and not out.is_relative_to(raw)
    assert subprocess.check_output(['git', '-C', str(tree), 'rev-parse', 'HEAD'], text=True).strip() == SOURCE
    subprocess.run(['git', '-C', str(tree), 'diff', '--exit-code', '--', 'desktop', 'tools', '.github'], check=True, stdout=subprocess.DEVNULL)
    F = load(tree / 'tools/mouse665-fullscreen-evidence.py', 'source17_fullscreen')
    N = load(tree / 'tools/mouse665-owner-native.py', 'source17_native')
    E, P, C, U = F.E, F.P, F.C, F.U
    read = lambda name: E.read(raw, name)
    row = read('mouse665-fullscreen.json')
    failure = read('owner-write-failure.json')
    summary = read('owner-summary.json')
    assert row['pid'] == failure['pid'] and row.get('passed') is False
    assert 'completedAt' not in row and row.get('error')
    report = {'schema': 'mouse665-source17-owner-component-review/v1', 'source': SOURCE, 'runId': RUN,
              'wholeOwner': 'FAILURE', 'nativeAcceptance': False, 'rawDirectory': str(raw),
              'rawHashes': {p.name: digest(p) for p in sorted(raw.iterdir()) if p.is_file()},
              'readerHashes': {name: digest(tree / 'tools' / name) for name in (
                  'mouse665-fullscreen-evidence.py', 'mouse665-sidebar-underlay-evidence.py',
                  'mouse665-window-clip-evidence.py', 'mouse665-owner-evidence.py')},
              'checks': {}, 'originalError': row['error']}
    out.mkdir(parents=True, exist_ok=True)

    def save():
        (out / 'independent-component-review.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')

    def check(name, fn):
        try:
            result = fn()
        except Exception as error:
            report['checks'][name] = {'result': 'REFUSED', 'exception': type(error).__name__, 'reason': str(error)}
            save()
            return None
        report['checks'][name] = {'result': 'COMPONENT_PASS', 'details': result}
        save()
        return result

    def binding():
        E.binding(failure, summary)
        assert summary['source']['sha'] == SOURCE
        assert summary['source']['runId'] == RUN and summary['source']['attempt'] == '1'
        assert summary['execution'] == summary['source']
        actual = N.source_hashes(tree)
        assert summary['sourceFileHashes'] == actual
        return {'pid': row['pid'], 'sourceFileCount': len(actual), 'package': summary['package'], 'installed': summary['installed']}
    check('sourceAndRuntimeBinding', binding)

    for index, case in enumerate(row['cases']):
        def case_geometry(case=case, index=index):
            before, full, after = (case[key] for key in ('before', 'full', 'after'))
            F.page_identities(row['initialPages'], before['pages'])
            for value in (before, full, after):
                F.page_identities(before['pages'], value['pages'])
                F.native_views(value['native'], before['pages'])
            page = row['initialPages'][index]
            assert case['tabId'] == page['id'] and case['webContentsId'] == page['webContentsId']
            assert case['passed'] is True
            assert before['nativeFullscreen'] is (index >= 2) and after['nativeFullscreen'] == before['nativeFullscreen']
            assert before['paneFocus'] is (index == 3) and after['paneFocus'] == before['paneFocus']
            assert full['ownsNative'] is (index < 2) and full['shellVisible'] is False
            assert full['visibleNativeChildrenCount'] == 1 and full['captureGeometry']['roundBottom'] == 0
            own = next(value for value in full['native'] if value['tabId'] == case['tabId'])
            size = {'x': 0, 'y': 0, 'width': full['content']['width'], 'height': full['content']['height']}
            assert own['actualBounds'] == size and full['page']['bounds'] == size
            assert all(own[key] is True for key in ('visible', 'parentVisible', 'cachedVisible', 'attached'))
            assert all(value['cachedVisible'] is False and (value['visible'] is False or value['parentVisible'] is False)
                       for value in full['native'] if value['tabId'] != case['tabId'])
            assert full['shell']['htmlFullscreen'] is True and all(value['visibility'] == 'hidden' for value in full['shell']['chrome'])
            assert full['page']['errors'] == []
            assert all(before[key] == after[key] for key in ('window', 'content', 'native'))
            assert after['shell']['htmlFullscreen'] is False and after['shellVisible'] is True
            if index == 1:
                old, new = full['page']['video'], case['playing']['video']
                assert new['paused'] is False and all(new[key] > old[key] for key in ('currentTime', 'frames'))
            return {'tabId': case['tabId'], 'webContentsId': case['webContentsId'], 'fullBounds': size}
        check('geometry:' + case['name'], case_geometry)
        if index in (1, 3):
            check('nativeEscape:' + case['name'], lambda case=case: F.escape_delivery(case, row['pid']))

    for shot in row['captures']:
        name = shot['filename'][len('mouse665-fullscreen-'):-4]
        expected = (44, 102, 70) if name == 'video-escape' else (38, 78, 126) if name in F.CASES else None
        label = '#room-tabs-panel' if name == 'sidebar-preview' else '.toolbar' if name in ('thirteen-light', 'thirteen-dark', 'hundred') else None
        def capture(shot=shot, name=name, expected=expected, label=label):
            F.verify_capture(raw, shot, row['pid'], name, expected=expected, shell_label=label,
                             preview=row['sidebar']['preview'] if name == 'sidebar-preview' else None)
            return {'filename': shot['filename'], 'sha256': shot['sha256'], 'attempts': len(shot['attempts']),
                    'regions': shot.get('shell', {}).get('match', {}).get('regions')}
        check('capture:' + name, capture)

    for name, count, single in [('thirteen', 13, True), ('hundred', 100, True), ('newest', 101, True), ('grid', 12, False)]:
        def header(name=name, count=count, single=single):
            tabs = F.header(row['tabs'][name], count, single=single)
            return {'count': len(tabs), 'active': [tab['id'] for tab in tabs if tab.get('active')],
                    'scrollLeft': row['tabs'][name]['scrollLeft'], 'scrollWidth': row['tabs'][name]['scrollWidth'],
                    'clientWidth': row['tabs'][name]['clientWidth']}
        check('header:' + name, header)

    def native_drag():
        tabs = row['tabs']; drag, room = tabs['drag'], tabs['room']
        F.page_identities(drag['before'], drag['after'])
        assert len(room['slots']) == 12 and drag['pid'] == row['pid'] and drag['source'] == 'CGEvent'
        assert drag['passed'] is True and drag['placed']['tree'] == room['tree']
        assert drag['placed']['slots'] == {**room['slots'], 'p1': drag['tabId']}
        assert all(any(event['type'] == kind and event['trusted'] is True and (kind != 'pointerdown' or event['matches'] is True)
                       for event in drag['events']) for kind in ('pointerdown', 'pointermove', 'pointerup'))
        return {'tabId': drag['tabId'], 'placed': drag['placed']}
    check('nativeDrag', native_drag)
    check('drawerBefore', lambda: {'rowCount': len(F.drawer(row['sidebar']['before'])[1])})

    shot = next(value for value in row['captures'] if value['filename'] == 'mouse665-fullscreen-sidebar-preview.png')
    check('underlayWholeRunBinding', lambda: U.bind_fullscreen(row, shot))
    reference = F.image(raw, shot['shell']['filename'], shot['shell']['sha256'])
    native = F.image(raw, shot['filename'], shot['sha256'], shot['pixelSize'])
    clip = C.geometry(shot['windowClip'], row['pid'], shot['contentBounds'], shot['display'])
    composition_data = {}
    def verify_underlay():
        composition_data.update(U.verify(raw, shot, reference, clip))
        return {'alphaPixels': len(composition_data), 'actualGuestReadback': True}
    # Coordinate-keyed composition belongs only in this in-memory calculation;
    # persist a finite summary and the separate complete mismatch enumeration.
    composition = composition_data if check('underlayIndependent', verify_underlay) is not None else None
    original = shot['underlay']['original']
    underlay = F.image(raw, original['filename'], original['sha256'], original['pixelSize'])
    sx, sy = reference['width'] / shot['contentBounds']['width'], reference['height'] / shot['contentBounds']['height']
    region, mapping = shot['shell']['regions'][0]['bounds'], shot['mapping']
    trim = min(1, region['width']/4, region['height']/4)
    mismatches, alpha_mismatches = [], []
    compared = clipped = alpha = 0
    for y in range(math.ceil((region['y'] + trim)*sy), math.floor((region['y'] + region['height'] - trim)*sy)):
        for x in range(math.ceil((region['x'] + trim)*sx), math.floor((region['x'] + region['width'] - trim)*sx)):
            actual = F.point(mapping, {'x': (x+.5)/sx, 'y': (y+.5)/sy})
            if not C.fully_visible(clip, x, y, sx, sy, actual, mapping):
                clipped += 1; continue
            compared += 1
            a, b = P.pixel(reference, x, y), P.pixel(native, *actual)
            alpha += a[3] != 255
            expected = composition[(x, y)] if composition is not None and (x, y) in composition else a
            if not P.close_rgba(expected, b, 2):
                value = {'x': x, 'y': y, 'referenceRGBA': a, 'expectedRGBA': expected, 'nativeRGBA': b,
                         'preOpenOSRGBA': P.pixel(underlay, *actual)}
                (alpha_mismatches if a[3] != 255 else mismatches).append(value)
    report['failurePixels'] = {'compared': compared, 'clipped': clipped, 'alphaPixels': alpha,
                              'opaqueMismatches': len(mismatches), 'alphaMismatches': len(alpha_mismatches),
                              'firstMismatch': (mismatches + alpha_mismatches or [None])[0],
                              'rows': dict(sorted(Counter(value['y'] for value in mismatches).items())),
                              'region': region, 'tolerance': 2, 'producer': shot['shell']['match']['regions'][0]}
    (out / 'sidebar-mismatches.json').write_text(json.dumps({'opaque': mismatches, 'alpha': alpha_mismatches}, indent=2)+'\n')
    report['workspaceRestore'] = {'reached': False, 'observedMembers': sorted(p.name for p in raw.glob('workspace65-*'))}
    assert not report['workspaceRestore']['observedMembers']
    save()
    print(json.dumps({'checks': {key: value['result'] for key,value in report['checks'].items()},
                      'failurePixels': report['failurePixels'], 'workspaceRestore': report['workspaceRestore']}, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
