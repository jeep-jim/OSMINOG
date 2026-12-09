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


spec = importlib.util.spec_from_file_location('capture_preservation65', Path(__file__).with_name('mouse665-capture-preservation-evidence.py'))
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


def fixture(directory):
    binding = {'sha': 'a' * 40, 'runId': '1', 'attempt': '1'}
    notebook = {'pid': 77, 'source': binding, 'execution': binding, 'package': {'sha256': 'b' * 64},
                'installed': {'executableSha256': 'c' * 64, 'asarSha256': 'd' * 64, 'nativeAddonSha256': 'e' * 64}}
    proof = {**notebook, 'schema': 'mouse65-capture-preservation-native/v1', 'passed': True, 'actualInstalled': True,
             'fixtureOnly': True, 'physicalUserDeviceVerified': False, 'platform': 'darwin', 'arch': 'arm64', 'version': '6.0.65', 'rows': []}
    content = {'x': 100, 'y': 200, 'width': 64, 'height': 64}
    for scene, theme, selector in reader.SCENES:
        for trigger in ('button', 'shortcut'):
            before = source(selector)
            row = {'scene': scene, 'theme': theme, 'selector': selector, 'trigger': trigger, 'before': before,
                   'startedAt': 1000, 'completedAt': 1010, 'acquisition': {'before': copy.deepcopy(before), 'after': copy.deepcopy(before), 'startedAt': 1002, 'completedAt': 1003},
                   'suspended': {'panel': {'open': True, 'hidden': False}, 'workspace': before['workspace']}, 'restored': copy.deepcopy(before),
                   'nativeBefore': [{'id': 'tab-1', 'webContentsId': 20, 'visible': True, 'viewVisible': True, 'parentVisible': True, 'attached': True}],
                   'cancel': {'source': 'CGEvent', 'key': 'ESC', 'pid': 77, 'posted': True}, 'closed': {'panel': {'open': False}}}
            row['nativeAfter'] = copy.deepcopy(row['nativeBefore'])
            if scene == 'hints':
                row['hints'] = {'query': 'Owned suggestion', 'expected': [{'title': 'Owned suggestion', 'value': 'https://owned.invalid/'}],
                                'ready': {'query': 'Owned suggestion', 'focused': True, 'expanded': 'true', 'open': True, 'visible': True,
                                          'rows': [{'id': 'address-option-0', 'role': 'option', 'title': 'Owned suggestion', 'value': 'https://owned.invalid/'}]}}
            prefix = 'capture65-' + scene + '-' + trigger
            row['shell'] = file_row(directory, prefix + '-shell.png', 'original production shell acquisition' if trigger == 'button' else 'shell readback after immutable first OS acquisition')
            row['frozen'] = file_row(directory, prefix + '-frozen.png', 'production capture editor original bitmap')
            row['input'] = {'source': 'CGEvent', 'type': trigger, 'pid': 77, 'posted': True}
            if trigger == 'button':
                row['input'].update({'target': {'rect': {'x': 48, 'y': 48, 'width': 8, 'height': 8}, 'x': 52, 'y': 52, 'direct': True},
                                     'point': {'x': 152, 'y': 252}, 'content': content, 'zoom': 1, 'pointer': {'postAccess': True, 'warpResult': 0},
                                     'events': [{'type': 'pointerdown', 'route': 'button', 'button': 0, 'trusted': True, 'x': 52, 'y': 52}]})
                row['pixels'] = {'opaque': 48 * 48, 'mismatched': 0, 'matched': True}
            else:
                row['input'].update({'key': 'CAPTURE', 'requests': {'before': 5, 'after': 6}, 'captures': {'before': 4, 'after': 5}})
                row['acquisition'].update({'afterShell': copy.deepcopy(before), 'shellStartedAt': 1004, 'shellCompletedAt': 1005,
                                            'backend': 'desktopCapturer', 'contentBounds': content, 'display': {'bounds': content}, 'zoom': 1})
                row['screen'] = file_row(directory, prefix + '-screen.png', 'first production globalCapture.acquire(display) frame')
                row['pixels'] = {'tolerance': 2, 'minimumInk': 16, 'rows': [{**w, 'ink': 64, 'missing': 0, 'eligible': True} for w in before['witnesses']], 'matched': True}
            proof['rows'].append(row)
    proof['nativeMenus'] = native_menu_fixture(directory, notebook)
    return proof, notebook


def native_menu_fixture(directory, notebook):
    menus = reader.load('mouse665-native-menu-capture-evidence.py')
    clock = 'NSDate.timeIntervalSince1970*1000'
    stamp = lambda value: {'clock': clock, 'pid': notebook['pid'], 'observedAt': value}
    proof = {**notebook, 'schema': 'mouse65-native-menu-capture/v2', 'clock': clock, 'passed': True, 'actualInstalled': True,
             'fixtureOnly': True, 'physicalUserDeviceVerified': False, 'platform': 'darwin', 'arch': 'arm64', 'version': '6.0.65', 'rows': []}
    for trigger in ('button', 'shortcut'):
        state = {**stamp(1000.5), 'installed': True, 'owned': True, 'menuCount': 1, 'screenAlreadyAllowed': True,
                 'lastTrigger': 1, 'pending': True, 'pendingSerial': 7, 'delivered': 7, 'deliveredAt': 1001}
        row = {'scene': 'layout-native', 'trigger': trigger, 'startedAt': 1001, 'completedAt': 1010,
               'inputStarted': stamp(1001), 'completed': stamp(1010),
               'menu': {'items': [{'id': 'mouse-context-layout-' + name} for name in ('1', '2-x', '2-y', '3', '4', '6', '8', '9', '12', 'custom')],
                        'shownAt': 1000, 'closedAt': 1004, 'shown': stamp(1000), 'closed': stamp(1004)}, 'menuState': state.copy(),
               'acquisition': {'before': {**state, **stamp(1002)}, 'after': {**state, **stamp(1003)}, 'startedAt': 1002, 'completedAt': 1003,
                               'display': {'bounds': {'x': 0, 'y': 0, 'width': 64, 'height': 64}}},
               'completedNative': {**stamp(1005), 'completed': 7, 'lastCaptured': True},
               'layoutTarget': {'rect': {'x': 12, 'y': 60, 'width': 8, 'height': 8}, 'content': {'x': 0, 'y': 0, 'width': 64, 'height': 64}, 'zoom': 1, 'point': {'x': 16, 'y': 64}},
               'input': {'source': 'CGEvent', 'trigger': trigger, 'pid': 77, 'posted': True, 'pointer': {'postAccess': True, 'warpResult': 0},
                         'requests': {'before': 4, 'after': 5}, 'captures': {'before': 5, 'after': 6}},
               'roomBefore': {'ids': ['owned-a']}, 'roomAfter': {'ids': ['owned-a']},
               'liveBefore': [{'id': 'owned-a', 'webContentsId': 17}], 'liveAfter': [{'id': 'owned-a', 'webContentsId': 17}],
               'cancel': {'source': 'CGEvent', 'key': 'ESC', 'pid': 77, 'posted': True}}
        images = {}
        prefix = 'capture65-native-menu-' + trigger
        for key, suffix in [('closed', 'closed'), ('referenceFirst', 'menu-first'), ('referenceSecond', 'menu-second'), ('screen', 'screen'), ('frozen', 'frozen')]:
            origin = 'production capture editor original bitmap' if key == 'frozen' else 'first production globalCapture.acquire(display) frame' if key == 'screen' else 'original OS reference; production globalCapture.acquire'
            raw = image_bytes((30, 60, 90, 255) if key == 'closed' else (90, 120, 150, 255))
            row[key] = file_row(directory, prefix + '-' + suffix + '.png', origin, raw)
            images[key] = reader.pixels.decode_png(raw)
        row['pixels'] = menus.menu_pixels(images['closed'], images['referenceFirst'], images['referenceSecond'], images['screen'], {'x': 0, 'y': 0, 'width': 64, 'height': 48})
        proof['rows'].append(row)
    (directory / 'native-menu-capture65.json').write_text(json.dumps(proof))
    return proof


def root_footer_target(row, root='documentElement'):
    target = row['input']['target']
    tag = 'HTML' if root == 'documentElement' else 'BODY'
    target.update(direct=False, backdrop=False, hit=tag, rootRetarget={
        'root': root, 'id': '', 'tag': tag,
        'button': {'id': 'screenshot-button', 'tag': 'BUTTON', 'hidden': False, 'disabled': False, 'display': 'block', 'visibility': 'visible'},
        'viewport': copy.deepcopy(row['before']['viewport']), 'dialogCount': 1,
        'dialogs': [{'id': 'desktop-tray', 'tag': 'DIALOG', 'open': True, 'modal': True, 'hidden': False,
                     'display': 'block', 'visibility': 'visible', 'rect': copy.deepcopy(row['before']['panel']['rect'])}]})
    return target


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
        self.assertEqual(self.check()['caseCount'], 14)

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

    def test_exact_nora_root_hits_keep_the_full_native_matrix_and_png_checks(self):
        row = next(row for row in self.proof['rows'] if row['scene'] == 'nora' and row['trigger'] == 'button')
        for root in ('documentElement', 'body'):
            root_footer_target(row, root)
            self.assertEqual(self.check()['caseCount'], 14)
        row['input']['posted'] = False
        with self.assertRaisesRegex(ValueError, 'real OS input'):
            self.check()
        row['input']['posted'] = True
        row['input']['events'][0]['trusted'] = False
        with self.assertRaisesRegex(ValueError, 'trusted initiating footer press'):
            self.check()
        row['input']['events'][0]['trusted'] = True
        row['frozen'] = file_row(self.directory, row['frozen']['name'], row['frozen']['source'], image_bytes(changed=(2, 2)))
        with self.assertRaisesRegex(ValueError, 'pixels'):
            self.check()

    def test_root_footer_refuses_boolean_foreign_extra_overlap_and_incomplete_witnesses(self):
        row = next(row for row in self.proof['rows'] if row['scene'] == 'nora' and row['trigger'] == 'button')
        original = copy.deepcopy(root_footer_target(row))
        edits = [lambda t: t.update(rootRetarget=True), lambda t: t['rootRetarget'].update(root='foreign'),
                 lambda t: t['rootRetarget'].update(tag='BODY'), lambda t: t.update(hit='foreign-control'),
                 lambda t: t['rootRetarget']['button'].update(id='foreign-button'), lambda t: t['rootRetarget']['button'].update(hidden=True),
                 lambda t: t['rootRetarget']['button'].update(disabled=True), lambda t: t['rootRetarget']['button'].update(display='none'),
                 lambda t: t['rootRetarget']['button'].update(visibility='hidden'), lambda t: t['rootRetarget']['dialogs'][0].update(id='settings-dialog'),
                 lambda t: t['rootRetarget']['dialogs'][0].update(open=False), lambda t: t['rootRetarget']['dialogs'][0].update(modal=False),
                 lambda t: t['rootRetarget']['dialogs'][0].update(modal=1), lambda t: t['rootRetarget']['dialogs'][0].update(hidden=True),
                 lambda t: t['rootRetarget']['dialogs'][0].update(visibility='hidden'), lambda t: t['rootRetarget']['dialogs'][0].update(display='none'),
                 lambda t: t['rootRetarget'].update(dialogs=[*t['rootRetarget']['dialogs'], {**t['rootRetarget']['dialogs'][0], 'id': 'second-modal'}], dialogCount=2),
                 lambda t: t['rootRetarget'].update(dialogs=[*t['rootRetarget']['dialogs'], {**t['rootRetarget']['dialogs'][0], 'id': 'covering-dialog', 'modal': False, 'rect': t['rect']}], dialogCount=2),
                 lambda t: t['rootRetarget']['dialogs'][0]['rect'].update(height=56), lambda t: t['rootRetarget']['dialogs'][0]['rect'].update(width=True),
                 lambda t: t['rootRetarget'].update(dialogCount=True), lambda t: t['rootRetarget'].update(dialogCount=2),
                 lambda t: t['rootRetarget']['viewport'].update(width=True), lambda t: t['rootRetarget']['viewport'].update(width=100),
                 lambda t: t['rect'].update(width=0), lambda t: t.update(x=True), lambda t: t.update(x=53), lambda t: t.update(direct='true')]
        for index, edit in enumerate(edits):
            with self.subTest(refusal=index):
                row['input']['target'] = copy.deepcopy(original)
                edit(row['input']['target'])
                with self.assertRaisesRegex(ValueError, 'actual uncovered footer hit'):
                    self.check()
        row['input']['target'] = copy.deepcopy(original)
        foreign = self.proof['rows'][0]
        foreign['input']['target'] = copy.deepcopy(original)
        with self.assertRaisesRegex(ValueError, 'actual uncovered footer hit'):
            self.check()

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

    def test_refuses_local_page_pixels_overwriting_an_open_panel(self):
        row = self.proof['rows'][0]
        row['frozen'] = file_row(self.directory, row['frozen']['name'], row['frozen']['source'], image_bytes(changed=(2, 2)))
        with self.assertRaisesRegex(ValueError, 'pixels'):
            self.check()

    def test_refuses_native_screenshot_missing_glyph_even_when_editor_matches_it(self):
        row = self.proof['rows'][1]
        for kind in ('screen', 'frozen'):
            row[kind] = file_row(self.directory, row[kind]['name'], row[kind]['source'], image_bytes(changed=(2, 2)))
        with self.assertRaisesRegex(ValueError, 'pixels'):
            self.check()

    def test_refuses_tampered_png_and_decoded_identity(self):
        self.proof['rows'][0]['shell']['pixelsSha256'] = 'f' * 64
        with self.assertRaisesRegex(ValueError, 'pixels'):
            self.check()

    def test_refuses_native_menu_dequeue_timing_ownership_or_missing_case(self):
        original = copy.deepcopy(self.proof['nativeMenus'])
        for edit in (lambda p: p['rows'].pop(), lambda p: p['rows'][0]['menu'].update(closedAt=1002),
                     lambda p: p['rows'][0]['acquisition']['before'].update(deliveredAt=1004),
                     lambda p: p['rows'][0]['acquisition']['after'].update(menuCount=0),
                     lambda p: p['rows'][0]['acquisition']['before'].update(owned=False),
                     lambda p: p['rows'][0]['acquisition']['before'].update(delivered=9)):
            changed = copy.deepcopy(original)
            edit(changed)
            self.proof['nativeMenus'] = changed
            (self.directory / 'native-menu-capture65.json').write_text(json.dumps(changed))
            with self.assertRaises(ValueError):
                self.check()

    def test_native_menu_preserves_same_millisecond_order_without_rounding_or_tolerance(self):
        row = self.proof['nativeMenus']['rows'][0]
        acquisition = row['acquisition']
        acquisition['before'].update(deliveredAt=1002.25, observedAt=1002.75)
        acquisition['after'].update(deliveredAt=1002.25, observedAt=1003.125)
        acquisition.update(startedAt=1002.75, completedAt=1003.125)
        path = self.directory / 'native-menu-capture65.json'
        path.write_text(json.dumps(self.proof['nativeMenus']))
        self.assertEqual(self.check()['nativeMenus']['caseCount'], 2)
        acquisition['before']['deliveredAt'] = 1002.875
        path.write_text(json.dumps(self.proof['nativeMenus']))
        with self.assertRaisesRegex(ValueError, 'native footer dequeue'):
            self.check()

    def test_native_menu_rejects_mixed_clocks_foreign_processes_and_rewritten_observation_times(self):
        original = copy.deepcopy(self.proof['nativeMenus'])
        edits = [lambda p: p.update(schema='mouse65-native-menu-capture/v1'),
                 lambda p: p.update(clock='Date.now'),
                 lambda p: p['rows'][0]['menu']['shown'].update(clock='Date.now'),
                 lambda p: p['rows'][0]['inputStarted'].update(pid=78),
                 lambda p: p['rows'][0]['acquisition']['before'].pop('observedAt'),
                 lambda p: p['rows'][0]['acquisition']['after'].update(observedAt=1002.99),
                 lambda p: p['rows'][0]['menu']['closed'].update(observedAt=1003.99),
                 lambda p: p['rows'][0]['completed'].update(observedAt=True),
                 lambda p: p['rows'][0]['menuState'].update(pid=78),
                 lambda p: p['rows'][0]['menuState'].update(observedAt=999.875),
                 lambda p: p['rows'][0]['menuState'].update(observedAt=1001.125),
                 lambda p: p['rows'][0]['completedNative'].update(clock='Date.now'),
                 lambda p: p['rows'][0]['completedNative'].update(observedAt=1003.875),
                 lambda p: p['rows'][0]['completedNative'].update(observedAt=1010.125)]
        for edit in edits:
            changed = copy.deepcopy(original); edit(changed)
            self.proof['nativeMenus'] = changed
            (self.directory / 'native-menu-capture65.json').write_text(json.dumps(changed))
            with self.assertRaises(ValueError):
                self.check()

    def test_refuses_menu_removed_from_real_screen_even_when_editor_matches(self):
        row = self.proof['nativeMenus']['rows'][0]
        for key in ('screen', 'frozen'):
            row[key] = file_row(self.directory, row[key]['name'], row[key]['source'], image_bytes())
        (self.directory / 'native-menu-capture65.json').write_text(json.dumps(self.proof['nativeMenus']))
        with self.assertRaisesRegex(ValueError, 'pixels'):
            self.check()


class RendererSchemaRefusals(unittest.TestCase):
    def test_real_input_matrix_focus_and_outside_dismissal_are_mandatory(self):
        binding = {'sha': 'a' * 40, 'runId': '1', 'attempt': '1'}
        value = {'schema': 'mouse65-capture-preservation-renderer/v1', 'passed': True, 'actualInstalled': False, 'chromiumSandbox': True,
                 'source': binding, 'sourceFiles': {name: sha((ROOT / name).read_bytes()) for name in reader.SOURCES},
                 'fixtureBoundaries': ['native host transport', 'global shortcut delivery', 'frame acquisition'], 'errors': [],
                 'composite': {'below': [0, 0, 255, 255], 'above': [128, 0, 127, 255]}, 'reports': []}
        for platform in ('darwin', 'win32'):
            for scene, theme, selector in reader.SCENES:
                if platform == 'win32' and scene == 'room-tabs':
                    continue
                for trigger in ('button', 'keyboard-command'):
                    before = source(selector)
                    value['reports'].append({'platform': platform, 'scene': scene, 'theme': theme, 'selector': selector, 'trigger': trigger,
                                             'before': before, 'restored': before, 'acquisition': {'before': before, 'after': before, 'image': {}}, 'frozen': {},
                                             'suspended': {'panel': {'open': True, 'hidden': False}, 'workspace': before['workspace']},
                                             'inputs': [{'route': 'button', 'type': 'pointerdown', 'button': 0, 'trusted': True}],
                                             'keyEvents': [{'trusted': True, 'key': 'a' if platform == 'darwin' else 's', 'control': True, 'alt': platform == 'win32', 'meta': False, 'shift': False}],
                                             'dismiss': {'panel': {'open': False}}})
        # Raw PNG and pixel rejection are exercised above; this isolates the
        # renderer matrix/refusal contract without 52 large bitmap decodes.
        with tempfile.TemporaryDirectory(prefix='capture65-renderer-schema-') as tmp, patch.object(reader, 'png', return_value={'width': 1440, 'height': 960, 'data': b'fixture-only'}):
            file = Path(tmp) / 'summary.json'
            file.write_text(json.dumps(value))
            self.assertEqual(reader.verify_renderer(Path(tmp), ROOT, binding)['caseCount'], 26)
            for edit in (lambda p: p['reports'][0]['inputs'][0].update(trusted=False), lambda p: p['reports'][1]['keyEvents'][0].update(control=False),
                         lambda p: p['reports'][0]['dismiss']['panel'].update(open=True), lambda p: p['composite'].update(above=[0, 0, 255, 255])):
                changed = copy.deepcopy(value)
                edit(changed)
                file.write_text(json.dumps(changed))
                with self.assertRaises(ValueError):
                    reader.verify_renderer(Path(tmp), ROOT, binding)


if __name__ == '__main__':
    unittest.main()
