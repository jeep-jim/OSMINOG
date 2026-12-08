"""Portable refusal tests. These generated ledgers are never native acceptance."""
from pathlib import Path
import binascii
import copy
import hashlib
import importlib.util
import json
import struct
import tempfile
import unittest
from unittest.mock import patch
import zlib


spec = importlib.util.spec_from_file_location('capture_preservation65', Path(__file__).with_name('mouse665-windows-capture-preservation-evidence.py'))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)
ROOT = Path(__file__).resolve().parents[1]
sha = lambda data: hashlib.sha256(data).hexdigest()


def image_bytes(color=(30, 60, 90, 255), changed=None):
    rows = bytearray()
    for y in range(64):
        rows.append(0)
        for x in range(64):
            rows.extend((230, 10, 90, 255) if changed == (x, y) else color)
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', binascii.crc32(kind + data) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 64, 64, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b'')


def file_row(directory, name, origin, raw=None):
    raw = raw or image_bytes()
    (directory / name).write_bytes(raw)
    image = reader.pixels.decode_png(raw)
    bgra = bytearray(image['data'])
    bgra[0::4], bgra[2::4] = image['data'][2::4], image['data'][0::4]
    return {'name': name, 'source': origin, 'size': len(raw), 'sha256': sha(raw), 'width': 64, 'height': 64, 'pixelsSha256': sha(bgra)}


def source(selector):
    return {'panel': {'selector': selector, 'open': True, 'hidden': False, 'visible': True,
                      'rect': {'x': 0, 'y': 0, 'width': 48, 'height': 48}},
            'focus': {'id': 'fixture', 'tag': 'INPUT', 'start': 2, 'end': 5},
            'workspace': {'desktopId': 'owned', 'tree': {'id': 'p1'}, 'slots': {'p1': 'tab-1'}, 'active': 'p1', 'ids': ['tab-1']},
            'viewport': {'width': 64, 'height': 64},
            'witnesses': [{'bounds': {'x': x, 'y': x, 'width': 8, 'height': 8}, 'color': [30, 60, 90]} for x in (2, 14)],
            'captureOpen': False}


def observation(content):
    return {'schema': 1, 'source': 'User32 client geometry and bounded Z-order',
            'state': {'hwnd': '12', 'pid': 77, 'foreground': '12', 'visible': True, 'minimized': False,
                      'cloaked': False, 'cloakedHresult': 0, 'clientBounds': copy.deepcopy(content)},
            'dpiAwareness': 'PER_MONITOR_AWARE_V2', 'ownershipChecks': 2,
            'zOrder': {'limit': 512, 'above': 0, 'visibleAbove': 0, 'cloakedAbove': 0, 'overlapping': 0, 'reachedOwner': True},
            'elapsedMs': 1}


def owner(content, at):
    return {'schema': 1, 'pid': 77, 'hwnd': '12', 'contentBounds': copy.deepcopy(content), 'physicalBounds': copy.deepcopy(content),
            'observation': observation(content), 'startedAt': at, 'completedAt': at, 'elapsedMs': 1}


def native_window(content, screen):
    return {'schema': 1, 'source': 'Windows desktopCapturer screen crop', 'backend': 'desktopCapturer',
            'pid': 77, 'hwnd': '12', 'format': 'unscaled opaque screen crop', 'dpiAwareness': 'PER_MONITOR_AWARE_V2',
            'ownershipChecks': 2, 'before': observation(content), 'after': observation(content),
            'contentBounds': copy.deepcopy(content), 'expectedPhysicalBounds': copy.deepcopy(content),
            'scaleX': 1, 'scaleY': 1, 'display': {'id': 7, 'bounds': copy.deepcopy(content), 'scaleFactor': 1, 'physicalBounds': copy.deepcopy(content)},
            'sourcePixelSize': {'width': 64, 'height': 64}, 'sourceSha256': screen['sha256'],
            'cropPixels': {'x': 0, 'y': 0, 'width': 64, 'height': 64}, 'elapsedMs': 10}


def fixture(directory):
    binding = {'sha': 'a' * 40, 'runId': '1', 'attempt': '1'}
    notebook = {'pid': 77, 'source': binding, 'execution': binding, 'package': {'sha256': 'b' * 64},
                'installed': {'executableSha256': 'c' * 64, 'asarSha256': 'd' * 64, 'nativeAddonSha256': 'e' * 64}}
    proof = {**notebook, 'schema': 'mouse65-capture-preservation-native/v1', 'passed': True, 'actualInstalled': True,
             'hwnd': '12', 'fixtureOnly': True, 'physicalUserDeviceVerified': False, 'platform': 'win32', 'arch': 'x64', 'version': '6.0.65', 'rows': []}
    content = {'x': 100, 'y': 200, 'width': 64, 'height': 64}
    for scene, theme, selector in reader.SCENES:
        for trigger in ('button', 'shortcut'):
            before = source(selector)
            row = {'scene': scene, 'theme': theme, 'selector': selector, 'trigger': trigger, 'before': before,
                   'startedAt': 1000, 'completedAt': 1010, 'acquisition': {'before': copy.deepcopy(before), 'after': copy.deepcopy(before), 'startedAt': 1002, 'completedAt': 1003},
                   'suspended': {'panel': {'open': True, 'hidden': False}, 'workspace': before['workspace']}, 'restored': copy.deepcopy(before),
                   'nativeBefore': [{'id': 'tab-1', 'webContentsId': 20, 'epoch': 0, 'visible': True,
                                     'viewVisible': True, 'bounds': {'x': 0, 'y': 0, 'width': 64, 'height': 64},
                                     'parentBounds': None, 'parentVisible': True, 'attached': True}],
                   'cancel': {'source': 'User32', 'key': 'ESC', 'pid': 77, 'posted': True}, 'closed': {'panel': {'open': False}}}
            row['nativeAfter'] = copy.deepcopy(row['nativeBefore'])
            if scene == 'hints':
                row['hints'] = {'query': 'Owned suggestion', 'expected': [{'title': 'Owned suggestion', 'value': 'https://owned.invalid/'}],
                                'ready': {'query': 'Owned suggestion', 'focused': True, 'expanded': 'true', 'open': True, 'visible': True,
                                          'rows': [{'id': 'address-option-0', 'role': 'option', 'title': 'Owned suggestion', 'value': 'https://owned.invalid/'}]}}
            prefix = 'capture65-' + scene + '-' + trigger
            row['shell'] = file_row(directory, prefix + '-shell.png', 'original production shell acquisition' if trigger == 'button' else 'shell readback after immutable first OS acquisition')
            row['frozen'] = file_row(directory, prefix + '-frozen.png', 'production capture editor original bitmap')
            row['input'] = {'source': 'User32', 'type': trigger, 'pid': 77, 'posted': True}
            if trigger == 'button':
                row['input'].update({'target': {'rect': {'x': 48, 'y': 48, 'width': 8, 'height': 8}, 'x': 52, 'y': 52, 'direct': True},
                                     'point': {'x': 152, 'y': 252}, 'content': content, 'zoom': 1, 'pointer': {'postAccess': True, 'warpResult': 0},
                                     'physicalPoint': {'x': 152, 'y': 252}, 'cursorAfter': {'x': 152, 'y': 252},
                                     'events': [{'type': 'pointerdown', 'route': 'button', 'button': 0, 'trusted': True, 'x': 52, 'y': 52}]})
                row['acquisition']['nativeOwner'] = {'before': owner(content, 1002), 'after': owner(content, 1003)}
                row['pixels'] = {'opaque': 48 * 48, 'mismatched': 0, 'matched': True}
            else:
                row['input'].update({'key': 'CTRL+ALT+S', 'requests': {'before': 5, 'after': 6}, 'captures': {'before': 4, 'after': 5}})
                row['acquisition'].update({'afterShell': copy.deepcopy(before), 'shellStartedAt': 1004, 'shellCompletedAt': 1005,
                                            'backend': 'desktopCapturer', 'contentBounds': content, 'display': {'id': 7, 'bounds': content, 'scaleFactor': 1}, 'zoom': 1, 'acquiredAt': 1003})
                row['screen'] = file_row(directory, prefix + '-screen.png', 'first production globalCapture.acquire(display) frame')
                row['client'] = file_row(directory, prefix + '-client.png', 'unscaled own HWND crop of first production OS frame')
                row['acquisition']['nativeWindow'] = native_window(content, row['screen'])
                row['pixels'] = {'tolerance': 2, 'minimumInk': 16, 'rows': [{**w, 'ink': 64, 'missing': 0, 'eligible': True} for w in before['witnesses']], 'matched': True}
            proof['rows'].append(row)
    menu_fixtures = reader.load('test_mouse665_windows_native_menu_capture_evidence.py')
    proof['nativeMenus'], _ = menu_fixtures.fixture(directory, notebook)
    return proof, notebook


class NativeRefusals(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='capture65-reader-')
        self.directory = Path(self.temp.name)
        self.proof, self.notebook = fixture(self.directory)

    def tearDown(self):
        self.temp.cleanup()

    def check(self):
        (self.directory / 'capture-preservation65.json').write_text(json.dumps(self.proof))
        return reader.verify_native(self.directory, self.notebook)

    def test_complete_native_matrix_and_actual_pngs(self):
        verdict = self.check()
        self.assertEqual(verdict['caseCount'], 14)
        self.assertEqual(verdict['nativeMenus']['caseCount'], 4)
        self.assertEqual(verdict['nativeMenus']['negativeCaseCount'], 3)

    def test_complete_native_menu_reader_and_its_original_bytes_are_mandatory(self):
        original = copy.deepcopy(self.proof)
        self.proof.pop('nativeMenus')
        with self.assertRaisesRegex(ValueError, 'enclosing capture execution'):
            self.check()
        self.proof = copy.deepcopy(original)
        self.proof['nativeMenus']['rows'][0]['menu']['closedAt'] += 1
        with self.assertRaisesRegex(ValueError, 'enclosing capture execution'):
            self.check()
        self.proof = copy.deepcopy(original)
        menu = copy.deepcopy(self.proof['nativeMenus'])
        menu['rows'][0]['input']['native']['phases'][0]['sent'] = 0
        self.proof['nativeMenus'] = menu
        (self.directory / 'native-menu-capture65.json').write_text(json.dumps(menu))
        with self.assertRaisesRegex(ValueError, 'original User32'):
            self.check()

    def test_hints_reject_stale_focus_query_empty_results_and_missing_actual_rows(self):
        row = next(row for row in self.proof['rows'] if row['scene'] == 'hints')
        original = copy.deepcopy(row['hints'])
        edits = [lambda value: value.update(query=''), lambda value: value.update(expected=[]),
                 lambda value: value['ready'].update(query='previous URL'), lambda value: value['ready'].update(focused=1),
                 lambda value: value['ready'].update(open=False), lambda value: value['ready'].update(expanded='false'),
                 lambda value: value['ready'].update(visible=False), lambda value: value['ready'].update(rows=[]),
                 lambda value: value['ready']['rows'][0].update(title='Previous focus result'),
                 lambda value: value['ready']['rows'][0].update(value='https://other.invalid/'),
                 lambda value: value['ready']['rows'][0].update(id='address-option-1'),
                 lambda value: value['ready']['rows'][0].update(role='listitem')]
        for index, edit in enumerate(edits):
            with self.subTest(refusal=index):
                row['hints'] = copy.deepcopy(original)
                edit(row['hints'])
                with self.assertRaisesRegex(ValueError, 'matching actual suggestion rows'):
                    self.check()
        row['hints'] = original
        self.assertEqual(self.check()['caseCount'], 14)

    def test_refuses_missing_scenes_fake_input_bindings_and_cancel_losses(self):
        edits = [lambda p: p['rows'].pop(), lambda p: p.update(pid=78), lambda p: p.update(actualInstalled=False),
                 lambda p: p['rows'][0]['input'].update(posted=False), lambda p: p['rows'][0]['input']['events'][0].update(trusted=False),
                 lambda p: p['rows'][0]['input']['point'].update(x=153), lambda p: p['rows'][1]['input']['captures'].update(after=6),
                 lambda p: p['rows'][0]['acquisition']['before']['panel'].update(open=False), lambda p: p['rows'][0]['restored']['focus'].update(start=0),
                 lambda p: p['rows'][0]['nativeAfter'][0].update(webContentsId=99), lambda p: p['rows'][1]['acquisition'].update(shellStartedAt=1001),
                 lambda p: p['rows'][1]['acquisition'].update(backend=''), lambda p: p['rows'][0]['closed']['panel'].update(open=True)]
        baseline = copy.deepcopy(self.proof)
        for edit in edits:
            with self.subTest(edit=edits.index(edit)):
                self.proof = copy.deepcopy(baseline)
                edit(self.proof)
                with self.assertRaises((ValueError, AssertionError)):
                    self.check()

    def test_refuses_numeric_aliases_in_actual_input_and_cancel(self):
        # Each mutation preserves Python equality with a valid original value;
        # the complete PNG/menu fixture must nevertheless refuse the wrong type.
        edits = [
            (0, ('input', 'pid'), 77.0, 'real OS input'),
            (1, ('input', 'pid'), 77.0, 'real OS input'),
            (0, ('input', 'pointer', 'warpResult'), False, 'native pointer'),
            (0, ('input', 'pointer', 'warpResult'), 0.0, 'native pointer'),
            (0, ('input', 'events', 0, 'button'), False, 'trusted initiating'),
            (0, ('input', 'events', 0, 'button'), 0.0, 'trusted initiating'),
            (0, ('input', 'cursorAfter', 'x'), 152.0, 'physical cursor'),
            (0, ('input', 'cursorAfter', 'y'), 252.0, 'physical cursor'),
            (1, ('input', 'requests', 'after'), 6.0, 'one actual Ctrl'),
            (1, ('input', 'captures', 'after'), 5.0, 'one actual Ctrl'),
            (0, ('cancel', 'pid'), 77.0, 'native cancellation'),
            (1, ('cancel', 'pid'), 77.0, 'native cancellation'),
            (0, ('cancel', 'posted'), 1, 'native cancellation'),
            (1, ('cancel', 'posted'), 1.0, 'native cancellation'),
        ]
        baseline = copy.deepcopy(self.proof)
        for row, path, alias, message in edits:
            with self.subTest(row=row, path=path, value=alias):
                self.proof = copy.deepcopy(baseline)
                target = self.proof['rows'][row]
                for key in path[:-1]:
                    target = target[key]
                self.assertEqual(target[path[-1]], alias)
                self.assertIsNot(type(target[path[-1]]), type(alias))
                target[path[-1]] = alias
                with self.assertRaisesRegex(ValueError, message):
                    self.check()

    def test_restored_native_pages_require_exact_types_and_boolean_visibility(self):
        baseline = copy.deepcopy(self.proof)
        mutations = [(('webContentsId',), 20.0), (('epoch',), 0.0), (('bounds', 'x'), False)]
        mutations += [((key,), 1) for key in ('visible', 'viewVisible', 'parentVisible', 'attached')]
        for path, alias in mutations:
            with self.subTest(path=path, value=alias):
                self.proof = copy.deepcopy(baseline)
                target = self.proof['rows'][0]['nativeAfter'][0]
                for key in path[:-1]:
                    target = target[key]
                self.assertEqual(target[path[-1]], alias)
                self.assertIsNot(type(target[path[-1]]), type(alias))
                target[path[-1]] = alias
                with self.assertRaisesRegex(ValueError, 'original live WebContents'):
                    self.check()
        # Equal, equally mistyped before/after rows are not valid observations.
        for key in ('visible', 'viewVisible', 'parentVisible', 'attached'):
            with self.subTest(both_snapshots=key):
                self.proof = copy.deepcopy(baseline)
                for phase in ('nativeBefore', 'nativeAfter'):
                    self.proof['rows'][0][phase][0][key] = 1
                with self.assertRaisesRegex(ValueError, 'concrete live identity'):
                    self.check()

    def test_refuses_local_page_pixels_overwriting_an_open_panel(self):
        row = self.proof['rows'][0]
        row['frozen'] = file_row(self.directory, row['frozen']['name'], row['frozen']['source'], image_bytes(changed=(2, 2)))
        with self.assertRaisesRegex(ValueError, 'pixels'):
            self.check()

    def test_refuses_native_screenshot_missing_glyph_even_when_editor_matches_it(self):
        row = self.proof['rows'][1]
        for kind in ('screen', 'frozen', 'client'):
            row[kind] = file_row(self.directory, row[kind]['name'], row[kind]['source'], image_bytes(changed=(2, 2)))
        row['acquisition']['nativeWindow']['sourceSha256'] = row['screen']['sha256']
        with self.assertRaisesRegex(ValueError, 'pixels'):
            self.check()

    def test_actual_hwnd_display_crop_and_physical_input_observations_are_mandatory(self):
        edits = [lambda p: p.pop('hwnd'), lambda p: p['rows'][0]['acquisition'].pop('nativeOwner'),
                 lambda p: p['rows'][0]['input']['cursorAfter'].update(x=153),
                 lambda p: p['rows'][0]['input']['physicalPoint'].update(x=True),
                 lambda p: p['rows'][0]['acquisition']['nativeOwner']['before']['observation']['state'].update(pid=78),
                 lambda p: p['rows'][0]['acquisition']['nativeOwner']['after']['observation']['state'].update(foreground='99'),
                 lambda p: p['rows'][0]['acquisition']['nativeOwner']['before']['observation']['zOrder'].update(overlapping=1),
                 lambda p: p['rows'][0]['acquisition']['nativeOwner']['after'].update(elapsedMs=3501),
                 lambda p: p['rows'][1]['acquisition'].pop('nativeWindow'),
                 lambda p: p['rows'][1]['acquisition']['nativeWindow'].update(backend='PrintWindow'),
                 lambda p: p['rows'][1]['acquisition']['nativeWindow'].update(sourceSha256='f'*64),
                 lambda p: p['rows'][1]['acquisition']['nativeWindow']['before']['state'].update(visible=False),
                 lambda p: p['rows'][1]['acquisition']['nativeWindow']['after']['state'].update(cloaked=True),
                 lambda p: p['rows'][1]['acquisition']['nativeWindow']['before']['zOrder'].update(reachedOwner=False),
                 lambda p: p['rows'][1]['acquisition']['nativeWindow']['cropPixels'].update(x=1),
                 lambda p: p['rows'][1]['acquisition']['nativeWindow']['display'].update(scaleFactor=2),
                 lambda p: p['rows'][1]['acquisition']['nativeWindow']['sourcePixelSize'].update(width=128),
                 lambda p: p['rows'][1]['acquisition'].update(acquiredAt=1004),
                 lambda p: p['rows'][1]['acquisition']['display'].update(id=8)]
        original = copy.deepcopy(self.proof)
        for index, edit in enumerate(edits):
            with self.subTest(mutation=index):
                self.proof = copy.deepcopy(original)
                edit(self.proof)
                with self.assertRaises(ValueError):
                    self.check()

    def test_native_client_crop_is_verified_against_every_original_screen_pixel(self):
        row = self.proof['rows'][1]
        row['client'] = file_row(self.directory, row['client']['name'], row['client']['source'], image_bytes(changed=(63, 63)))
        with self.assertRaisesRegex(ValueError, 'unscaled opaque first screen'):
            self.check()

    def test_refuses_tampered_png_and_decoded_identity(self):
        self.proof['rows'][0]['shell']['pixelsSha256'] = 'f' * 64
        with self.assertRaisesRegex(ValueError, 'pixels'):
            self.check()


class RendererSchemaRefusals(unittest.TestCase):
    def test_real_input_matrix_focus_and_outside_dismissal_are_mandatory(self):
        binding = {'sha': 'a' * 40, 'runId': '1', 'attempt': '1'}
        value = {'schema': 'mouse65-capture-preservation-renderer/v1', 'passed': True, 'actualInstalled': False, 'actualNative': False, 'rendererPlatform': 'win32', 'chromiumSandbox': True,
                 'source': binding, 'sourceFiles': {name: sha((ROOT / name).read_bytes()) for name in reader.SOURCES},
                 'fixtureBoundaries': ['native host transport', 'global shortcut delivery', 'frame acquisition'], 'errors': [],
                 'composite': {'below': [0, 0, 255, 255], 'above': [128, 0, 127, 255]}, 'reports': []}
        for platform in ('darwin', 'win32'):
            for scene, theme, selector in reader.SCENES:
                for trigger in ('button', 'keyboard-command'):
                    before = source(selector)
                    value['reports'].append({'platform': platform, 'scene': scene, 'theme': theme, 'selector': selector, 'trigger': trigger,
                                             'before': before, 'restored': before, 'acquisition': {'before': before, 'after': before, 'image': {}}, 'frozen': {},
                                             'suspended': {'panel': {'open': True, 'hidden': False}, 'workspace': before['workspace']},
                                             'inputs': [{'route': 'button', 'type': 'pointerdown', 'button': 0, 'trusted': True}],
                                             'keyEvents': [{'trusted': True, 'key': 'a' if platform == 'darwin' else 's', 'control': True, 'alt': platform == 'win32', 'meta': False, 'shift': False}],
                                             'dismiss': {'panel': {'open': False}}})
        # Raw PNG and pixel rejection are exercised above; this isolates the
        # renderer matrix/refusal contract without 56 large bitmap decodes.
        with tempfile.TemporaryDirectory(prefix='capture65-renderer-schema-') as tmp, patch.object(reader, 'png', return_value={'width': 1440, 'height': 960, 'data': b'fixture-only'}):
            file = Path(tmp) / 'summary.json'
            file.write_text(json.dumps(value))
            self.assertEqual(reader.verify_renderer(Path(tmp), ROOT, binding)['caseCount'], 28)
            for edit in (lambda p: p['reports'][0]['inputs'][0].update(trusted=False), lambda p: p['reports'][1]['keyEvents'][0].update(control=False),
                         lambda p: p['reports'][0]['dismiss']['panel'].update(open=True), lambda p: p['composite'].update(above=[0, 0, 255, 255])):
                changed = copy.deepcopy(value)
                edit(changed)
                file.write_text(json.dumps(changed))
                with self.assertRaises(ValueError):
                    reader.verify_renderer(Path(tmp), ROOT, binding)


if __name__ == '__main__':
    unittest.main()
