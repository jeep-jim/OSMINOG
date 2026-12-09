"""Successor adapters must exercise their own fixed release and branch guards."""
import importlib.util
import ast
import binascii
from collections import Counter
import copy
import json
import math
from pathlib import Path
import struct
import tempfile
import unittest
import zlib


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name + '.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class Mac65Entrypoints(unittest.TestCase):
    def test_room_close_reader_binds_fresh_identity_and_exact_native_target(self):
        current = load('mouse665-macos-core')
        tree = ast.parse(Path(current.__file__).read_text())
        verify = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'verify')
        def assigns_outside(node):
            return isinstance(node, ast.Assign) and any(isinstance(target, ast.Name) and target.id == 'outside' for target in node.targets)
        body = next(node.body for node in ast.walk(verify) if isinstance(node, ast.For) and any(assigns_outside(item) for item in node.body))
        start = next(i for i, node in enumerate(body) if assigns_outside(node))
        end = next(i for i in range(start, len(body)) if isinstance(body[i], ast.Expr) and isinstance(body[i].value, ast.Call)
                   and isinstance(body[i].value.func, ast.Attribute) and isinstance(body[i].value.func.value, ast.Name)
                   and body[i].value.func.value.id == 'room_capacity' and body[i].value.func.attr == 'verify')
        selector_update = next(node for node in ast.walk(verify) if isinstance(node, ast.Expr) and isinstance(node.value, ast.Call)
                               and isinstance(node.value.func, ast.Attribute) and isinstance(node.value.func.value, ast.Name)
                               and node.value.func.value.id == 'required_selectors' and node.value.func.attr == 'update'
                               and any(isinstance(value, ast.Constant) and isinstance(value.value, str) and '[data-room-tab-close]' in value.value for value in ast.walk(node)))
        exact_count = next(node for node in ast.walk(verify) if isinstance(node, ast.Expr) and isinstance(node.value, ast.Call)
                           and any(isinstance(value, ast.Constant) and value.value == 'required native controls were not exercised exactly once per scenario' for value in ast.walk(node)))
        code = compile(ast.fix_missing_locations(ast.Module(body=body[start:end] + [selector_update, exact_count], type_ignores=[])), current.__file__, 'exec')
        first, second, old, fresh = ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222',
                                    '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444')
        layout = {'tree': {'axis': 'x', 'ratio': .5, 'a': {'id': 'p1'}, 'b': {'id': 'p2'}}, 'slots': {'p1': first, 'p2': second}, 'active': 'p1', 'pins': {}}
        before = {'desktopId': 'desk-3', 'count': 1, 'label': '1', 'classic': '', 'last': True, 'rightGap': 0, 'paddingRight': 0,
                  'ids': [first, second, old], 'order': [first, second, old], 'layout': layout, 'header': [first, second]}
        tree3 = {'axis': 'x', 'ratio': .5, 'a': layout['tree'], 'b': {'id': 'p3'}}
        added = {**before, 'classic': fresh, 'ids': [first, second, old, fresh], 'order': [first, second, fresh, old],
                 'layout': {**layout, 'tree': tree3, 'slots': {**layout['slots'], 'p3': fresh}, 'active': 'p3'}}
        outside = {'actualCGEvent': True, 'preservedOutside': True, 'afterRelaunch': False, 'outsideId': old, 'closedId': fresh, 'before': before, 'after': copy.deepcopy(before),
                   'preview': {**before, 'classic': old, 'header': [first, second, old]},
                   'placed': {**before, 'count': 0, 'header': [first, second, old], 'layout': {**layout, 'slots': {**layout['slots'], 'p3': old}}},
                   'added': added, 'released': {**before, 'count': 2, 'ids': added['ids'], 'order': added['order']}}
        selector = '#room-tabs-panel .room-tab-row[data-tab="' + fresh + '"] [data-room-tab-close]'
        inputs = Counter({'#room-tabs-button': 5, '[data-room-tab-open]': 1, '[data-room-tab-place]': 1, '#return-to-grid': 2, '#room-tabs-close': 4, '#new-tab': 1, selector: 1})
        def check(value, controls=inputs):
            env = {'checks': {'roomTabs': value}, 'mode': 'write', 'need': current.need, 'room_capacity': current.room_capacity,
                   'json': json, 'Counter': Counter, 'required_selectors': Counter(), 'report': {'nativeInputs': [{'selector': key} for key in controls.elements()]}}
            exec(code, env)
        check(outside)
        mutations = [lambda row: row.update(closedId=old), lambda row: row['added'].update(classic=old),
                     lambda row: row['added'].update(ids=[first, second, fresh, fresh]),
                     lambda row: row['added']['layout']['slots'].update(p3=old),
                     lambda row: row['added']['layout'].update(pins={'p1': first}),
                     lambda row: row['added'].update(order=[first, second, old, fresh]),
                     lambda row: row['released'].update(order=[first, second, old, fresh]),
                     lambda row: row['after'].update(count=2)]
        for mutate in mutations:
            bad = copy.deepcopy(outside); mutate(bad)
            with self.subTest(mutation=mutations.index(mutate)), self.assertRaises(ValueError):
                check(bad)
        for target in ('#room-tabs-panel .room-tab-row:last-child [data-room-tab-close]', selector.replace(fresh, old), ''):
            bad = inputs.copy(); del bad[selector]
            if target: bad[target] = 1
            with self.subTest(target=target), self.assertRaises(ValueError):
                check(outside, bad)
        duplicate = inputs.copy(); duplicate[selector] = 2
        with self.assertRaises(ValueError):
            check(outside, duplicate)

    def test_select_all_observes_the_exact_native_platform_modifier_and_field_selection(self):
        helper = load('mouse665-notebook-core').native_select_all_observed
        event = {'type': 'keyDown', 'code': 'KeyA', 'meta': False, 'control': False, 'alt': False, 'shift': False}
        selection = {'focused': True, 'start': 0, 'end': 12, 'length': 12}
        for platform, active, foreign in (('darwin', 'meta', 'control'), ('win32', 'control', 'meta')):
            row = {'nativeEvents': [{**event, active: True}], 'selection': selection}
            self.assertTrue(helper(row, platform))
            for changed in ({active: False, foreign: True}, {foreign: True}, {'alt': True}, {'shift': True}, {'type': 'keyUp'}, {'code': 'KeyQ'}):
                self.assertFalse(helper({**row, 'nativeEvents': [{**row['nativeEvents'][0], **changed}]}, platform))
            for changed in ({'focused': False}, {'end': 11}, {'start': 1}, {'length': -1}):
                self.assertFalse(helper({**row, 'selection': {**selection, **changed}}, platform))
        logical = {'nativeEvents': [{**event, 'code': '', 'key': 'a', 'control': True}], 'selection': selection}
        self.assertTrue(helper(logical, 'win32'))
        for change in ({'key': 'q'}, {'code': 'KeyQ'}, {'code': None}, {'control': False}, {'meta': True}, {'alt': True}, {'shift': True}, {'type': 'keyUp'}):
            self.assertFalse(helper({**logical, 'nativeEvents': [{**logical['nativeEvents'][0], **change}]}, 'win32'))
        self.assertFalse(helper({**logical, 'nativeEvents': [{**logical['nativeEvents'][0], 'control': False, 'meta': True}]}, 'darwin'))

    def test_versions_are_bound_in_executed_functions_not_only_wrapper_exports(self):
        current = load('mouse665-macos-native')
        previous = load('mouse663-macos-native')
        self.assertEqual(current.install.__globals__['VERSION'], '6.0.65')
        self.assertEqual(current.verify.__globals__['VERSION'], '6.0.65')
        self.assertEqual(previous.install.__globals__['VERSION'], '6.0.63')
        self.assertEqual(current.run.__globals__['SOURCE_BRANCH'], 'mouse/macos65-session-continuity')
        self.assertEqual(current.run.__globals__['PUBLISHER_BRANCH'], 'mouse/publish65-macos-session')

    def test_scenario_functions_require_current_source_or_publisher_and_reject_old_branch(self):
        binding = {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'}
        for kind in ('avatar', 'notebook', 'documents'):
            module = load('mouse665-' + kind + '-native')
            environment = {'GITHUB_SHA': binding['sha'], 'GITHUB_RUN_ID': '123', 'GITHUB_RUN_ATTEMPT': '1',
                           'GITHUB_REPOSITORY': 'jeep-jim/OSMINOG', 'GITHUB_REF': 'refs/heads/mouse/macos65-session-continuity'}
            with self.subTest(kind=kind):
                self.assertEqual(module.execution_identity(binding, environment), binding)
                publisher = {**environment, 'GITHUB_REPOSITORY': 'jeep-jim/OSMINOG-Releases',
                             'GITHUB_REF': 'refs/heads/mouse/publish65-macos-session', 'GITHUB_SHA': 'b' * 40}
                self.assertEqual(module.execution_identity(binding, publisher)['sha'], 'b' * 40)
                for ref in ('refs/heads/main', 'refs/heads/mouse/macos-room-views62', 'refs/heads/mouse/publish62-macos-ui'):
                    with self.assertRaises((RuntimeError, ValueError)):
                        module.execution_identity(binding, {**environment, 'GITHUB_REF': ref})
                with self.assertRaises((RuntimeError, ValueError)):
                    module.execution_identity(binding, {**environment, 'GITHUB_SHA': 'c' * 40})

    def test_successor_reader_fingerprints_retain_old_source_and_include_new_entrypoints(self):
        module = load('mouse665-macos-native')
        names = set(module.OWNED_FILES)
        self.assertIn('tools/mouse662-macos-native.py', names)
        for kind in ('macos-native', 'avatar-native', 'notebook-native', 'documents-native', 'renderer-evidence'):
            self.assertIn('tools/mouse665-' + kind + '.py', names)
        installed = set(module.packaged_source_files())
        self.assertIn('desktop/mouse-665-workspace-restore.cjs', installed)
        self.assertIn('desktop/mouse-665-welcome-smoke.cjs', installed)
        self.assertIn('desktop/mouse-665-input-typing-smoke.cjs', installed)
        self.assertIn('desktop/mouse/appearance.css', installed)
        self.assertNotIn('desktop/mouse665-build.cjs', installed)
        for name in ('desktop/mouse-native/capture-priority-observation.h',
                     'desktop/mouse-native/capture-priority-observation-napi.h'):
            self.assertIn(name, names)
            self.assertNotIn(name, installed)
        for name in ('desktop/mouse-665-native-menu-capture-smoke.cjs',
                     'desktop/mouse-native-build.cjs'):
            self.assertIn(name, names)
        self.assertIn('desktop/mouse-665-native-menu-capture-smoke.cjs', installed)
        for leaf in ('native-menu-capture65.json', 'original-helper.cjs.txt', 'diagnosis.json',
                     'primary-provenance.json', 'README.md'):
            name = 'docs/desktop/evidence/mouse665-source17-native-menu/' + leaf
            self.assertIn(name, names)
            self.assertNotIn(name, installed)
            self.assertTrue((Path(__file__).resolve().parents[1] / name).is_file())
        for name in ('desktop/mouse-native/test-window-clip.h', 'desktop/mouse-665-window-clip.cjs',
                     'tools/mouse665-window-clip-evidence.py', 'tools/test_mouse665_window_clip.py',
                     'tools/fixtures/mouse665-native-clip-synthetic.json'):
            self.assertIn(name, names)
        self.assertIn('desktop/mouse-665-window-clip.cjs', installed)
        self.assertNotIn('desktop/mouse-native/test-window-clip.h', installed)
        for name in ('desktop/mouse-665-theme-tones.test.cjs', 'desktop/mouse-settings-ui.test.cjs', 'desktop/mouse-665-theme-temperatures-smoke.cjs',
                     'desktop/mouse-665-theme-temperatures-smoke.test.cjs', 'desktop/mouse-page-tone.cjs', 'tools/mouse665-theme-temperatures-evidence.py',
                     'tools/test_mouse665_theme_temperatures.py'):
            self.assertIn(name, names)
            self.assertEqual(name in installed, name in ('desktop/mouse-665-theme-temperatures-smoke.cjs', 'desktop/mouse-page-tone.cjs'))


def chrome_case(theme='light', mode='rounded', dpr=1, definition='default'):
    """Synthetic reader input only; never an installed or renderer receipt."""
    reader = load('mouse665-renderer-evidence')
    def rect(x, y, width, height):
        return {'x': x, 'y': y, 'width': width, 'height': height, 'left': x, 'top': y, 'right': x + width, 'bottom': y + height}
    state = {'toolbar': rect(0, 0, 1000, 48), 'workspace': rect(0, 48, 1000, 512), 'footer': rect(0, 560, 1000, 40),
             'active': rect(80, 6, 180, 42), 'inactive': rect(268, 6, 180, 42), 'activeOpacity': '1', 'inactiveOpacity': '1', 'activeWeight': '600',
             'stored': '{"paneMode":"rounded","whiteTone":55,"surfaces":{"dark":{"workspace":{"mode":"solid","color":"#765432","endColor":"#765432","angle":180,"opacity":100}}}}',
             'appearance': reader.chrome_edge_appearance(theme, mode, definition),
             'paint': {'toolbar': 'linear-gradient(180deg, white, gray)', 'workspace': 'rgb(220, 220, 220)', 'footer': 'linear-gradient(0deg, white, gray)'}}
    state['tabPaint'] = {'baseRGBA': [248, 248, 248, 255], 'inactiveBackground': 'rgb(248, 248, 248)', 'activeBackground': 'linear-gradient(rgb(248, 248, 248) 0%, rgb(248, 248, 248) 50%, transparent)', 'origin': 'padding-box', 'borderTop': 0, 'borderBottom': 0}
    points = {}
    for index, x in enumerate((60, 500, 940)):
        for key, y in (('topBar', 48 * dpr - 1), ('topWorkspace', 48 * dpr), ('bottomWorkspace', 560 * dpr - 1), ('bottomBar', 560 * dpr)):
            points[key + str(index)] = {'x': x * dpr, 'y': y}
    points.update(selectedTop={'x': 170 * dpr, 'y': 9 * dpr}, selectedBottom={'x': 170 * dpr, 'y': 48 * dpr - 1},
                  inactiveTop={'x': 358 * dpr, 'y': 9 * dpr})
    for key, fraction in (('selectedUpper', .25), ('selectedFade', .75), ('selectedLower', .9)):
        points[key] = {'x': 248 * dpr, 'y': math.floor((6 + 42 * fraction) * dpr)}
    actual = {key: [220, 220, 220, 255] for key in points}
    actual['selectedTop'] = actual['inactiveTop'] = [248, 248, 248, 255]
    if definition == 'horizontal':
        for key in ('topBar', 'topWorkspace', 'bottomWorkspace', 'bottomBar'):
            actual[key + '0'] = [120, 140, 150, 255];actual[key + '2'] = [200, 180, 170, 255]
    if definition == 'explicit-bars':
        colors = ('D8DFE6', 'D6DCD4') if theme == 'light' else ('314657', '3B423C')
        for key, color in zip(('topBar2', 'bottomBar2'), colors):
            actual[key] = [int(color[index:index + 2], 16) for index in (0, 2, 4)] + [255]
    under = copy.deepcopy(actual);under['selectedTop'] = [220, 220, 220, 255]
    for key in ('selectedTop', 'selectedUpper', 'selectedFade', 'selectedLower'):
        y = (points[key]['y'] + .5) / dpr - 6
        alpha = max(0, min(1, (41 - y) / 20))
        actual[key] = [math.floor(248 * alpha + channel * (1 - alpha) + .5) for channel in under[key][:3]] + [255]
    name = f'chrome-edges-{theme}-{mode}-dpr{dpr}-{definition}'
    return {'name': name, 'theme': theme, 'mode': mode, 'dpr': dpr, 'definition': definition, 'state': state, 'points': points,
            'actual': actual, 'under': under, 'screenshot': name + '.png', 'underScreenshot': name + '-under-tab.png'}


def chrome_png(width, height, points, samples):
    data = bytearray(bytes([220, 220, 220, 255]) * width * height)
    for key, point in points.items():
        offset = (point['y'] * width + point['x']) * 4;data[offset:offset + 4] = bytes(samples[key])
    def chunk(kind, value):
        return struct.pack('>I', len(value)) + kind + value + struct.pack('>I', binascii.crc32(kind + value) & 0xffffffff)
    rows = b''.join(b'\0' + data[y * width * 4:(y + 1) * width * 4] for y in range(height))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b'')


class FullPreviewReader(unittest.TestCase):
    def test_landscape_and_portrait_preview_fit_preserves_the_complete_frame(self):
        reader = load('mouse665-macos-native')
        image = {'fit': 'contain', 'position': '50% 50%', 'bounds': {'x': 20, 'y': 10, 'width': 200, 'height': 120}}
        self.assertEqual(reader.verify_full_preview(image, 800, 400), {'width': 200, 'height': 100})
        self.assertEqual(reader.verify_full_preview(image, 400, 800), {'width': 60, 'height': 120})
        for altered in ({**image, 'fit': 'cover'}, {**image, 'fit': 'fill'}, {**image, 'position': '0% 0%'}, {**image, 'bounds': {**image['bounds'], 'height': 0}}):
            with self.assertRaises(ValueError): reader.verify_full_preview(altered, 800, 400)

    def test_real_jpeg_frame_bounds_accept_high_quality65_and_reject_unbounded_old_claims(self):
        reader = load('mouse665-macos-native')
        def frame(width, height):
            return b'\xff\xd8\xff\xc0' + struct.pack('>H B H H B', 8, 8, height, width, 0) + b'\xff\xd9'
        self.assertEqual(reader.jpeg_dimensions(frame(800, 450)), (800, 450))
        self.assertEqual(reader.jpeg_dimensions(frame(450, 800)), (450, 800))
        for raw in (frame(801, 450), frame(0, 800), frame(800, 450)[:-1], b'\xff\xd8' + b'x' * (512 * 1024) + b'\xff\xd9'):
            with self.assertRaises(ValueError): reader.jpeg_dimensions(raw)


class ChromeEdgesReader(unittest.TestCase):
    def setUp(self):
        self.reader = load('mouse665-renderer-evidence')

    def test_exact_48_theme_mode_dpr_definition_cases_required(self):
        expected = [(theme, mode, dpr, definition) for dpr in (1, 2) for theme in ('light', 'dark') for mode in ('rounded', 'square')
                    for definition in ('default', 'solid', 'horizontal', 'angled-alpha', 'tones', 'explicit-bars')]
        self.assertEqual(len(expected), 48);self.assertEqual(self.reader.CHROME_EDGE_CASES, expected)
        cases = [chrome_case(*item) for item in expected]
        self.reader.validate_chrome_edge_matrix(cases)
        mutations = [cases[:-1], cases + cases[:1], list(reversed(cases)), cases[:1] + cases[:1] + cases[2:]]
        for value in mutations:
            with self.assertRaises(ValueError):self.reader.validate_chrome_edge_matrix(value)
        for key, value in (('theme', 'glass'), ('mode', 'tiled'), ('dpr', True), ('definition', 'default-copy')):
            changed = copy.deepcopy(cases);changed[0][key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):self.reader.validate_chrome_edge_matrix(changed)

    def test_case_points_are_derived_from_actual_edges_not_a_retargeted_flat_pixel(self):
        row = chrome_case();self.reader.chrome_edge_points(row)
        for change in (lambda v: v['points']['topBar0'].update(y=48), lambda v: v['points']['selectedBottom'].update(x=500),
                       lambda v: v['state']['workspace'].update(bottom=559), lambda v: v['state']['active'].update(width=float('nan')),
                       lambda v: v.update(dpr=2)):
            other = copy.deepcopy(row);change(other)
            with self.assertRaises(ValueError):self.reader.chrome_edge_points(other)

    def test_source_run_every_loaded_css_and_honest_renderer_boundary_required(self):
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp);tree = directory / 'tree';(tree / 'desktop/mouse').mkdir(parents=True)
            sheets = ('appearance.css', 'room-surface.css', 'mac-workspace-polish.css', 'another-loaded.css')
            (tree / 'desktop/mouse/index.html').write_text(''.join('<link rel="stylesheet" href="' + name + '">' for name in sheets))
            for name in ('desktop/mouse-room-surface.test.cjs', 'desktop/mouse/appearance.js', 'desktop/mouse/room-surface.js', *('desktop/mouse/' + item for item in sheets)):
                (tree / name).write_text('owned synthetic source ' + name)
            binding = {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'}
            value = {'schema': 1, 'fixtureOnly': True, 'nativeMaterialVerified': False, 'chromiumSandbox': True, 'pass': True,
                     'errors': [], 'source': binding, 'sourceFiles': self.reader.chrome_edge_sources(tree), 'cases': []}
            self.assertIn('desktop/mouse/another-loaded.css', value['sourceFiles'])
            mutations = [lambda v: v['source'].update(runId='456'), lambda v: v['source'].update(attempt='2'),
                         lambda v: v['source'].update(sha='b'*40), lambda v: v.update({'pass': False}),
                         lambda v: v.update(errors=['page error']), lambda v: v.update(chromiumSandbox=False),
                         lambda v: v.update(fixtureOnly=False), lambda v: v.update(nativeMaterialVerified=True),
                         lambda v: v.update(actualNative=True), lambda v: v.update(actualInstalledMac=True),
                         lambda v: v['sourceFiles'].pop('desktop/mouse/another-loaded.css'),
                         lambda v: v['sourceFiles'].update({'desktop/mouse/appearance.css': '0'*64})]
            for change in mutations:
                other = copy.deepcopy(value);change(other);(directory / 'chrome-edges-raster.json').write_text(json.dumps(other))
                with self.assertRaisesRegex(ValueError, 'source-bound|stylesheet hashes'):
                    self.reader.verify_chrome_edges(directory, tree, binding)

    def test_raw_png_pixels_and_crc_are_recomputed_before_sample_acceptance(self):
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp);row = chrome_case();expected = ('light', 'rounded', 1, 'default')
            for key, samples in (('screenshot', row['actual']), ('underScreenshot', row['under'])):
                (directory / row[key]).write_bytes(chrome_png(1000, 600, row['points'], samples))
            result = self.reader.verify_chrome_edge_case(directory, row, expected)
            self.assertEqual(result['edgeMaxDelta'], 0);self.assertEqual(len(result['screenshots']), 2)
            changed = copy.deepcopy(row['actual']);changed['topBar0'][0] -= 20
            (directory / row['screenshot']).write_bytes(chrome_png(1000, 600, row['points'], changed))
            with self.assertRaisesRegex(ValueError, 'raw PNG pixels'):
                self.reader.verify_chrome_edge_case(directory, row, expected)
            broken = bytearray((directory / row['screenshot']).read_bytes());broken[-5] ^= 1
            (directory / row['screenshot']).write_bytes(broken)
            with self.assertRaisesRegex(ValueError, 'CRC'):
                self.reader.verify_chrome_edge_case(directory, row, expected)

    def test_matching_json_claims_cannot_hide_seams_invisible_tabs_flat_gradients_or_tinted_default(self):
        mutations = [
            ('default', lambda v: v['actual']['topBar0'].__setitem__(0, 218)),
            ('default', lambda v: v['actual']['selectedBottom'].__setitem__(0, 218)),
            ('default', lambda v: v['actual'].update(selectedTop=[227, 227, 227, 255])),
            ('default', lambda v: v['actual'].update(inactiveTop=[220, 220, 220, 255])),
            ('default', lambda v: (v['actual'].update(topWorkspace1=[220, 225, 220, 255]), v['actual'].update(topBar1=[220, 225, 220, 255]))),
            ('horizontal', lambda v: [v['actual'].update({key + '2': v['actual'][key + '0'][:]}) for key in ('topBar', 'topWorkspace', 'bottomWorkspace', 'bottomBar')]),
            ('explicit-bars', lambda v: v['actual']['topBar2'].__setitem__(0, v['actual']['topBar2'][0] - 2)),
            ('default', lambda v: v['actual']['topBar0'].__setitem__(3, 254)),
            ('default', lambda v: v['actual'].update(selectedFade=[248, 248, 248, 255])),
            ('default', lambda v: v['actual'].update(selectedUpper=[220, 220, 220, 255])),
            ('default', lambda v: v['state']['tabPaint'].update(activeBackground='linear-gradient(white 0%, transparent 100%)')),
            ('default', lambda v: v['state']['tabPaint'].update(baseRGBA=[240, 240, 240, 255])),
        ]
        for definition, change in mutations:
            row = chrome_case(definition=definition);self.reader.validate_chrome_edge_samples(row, row['actual'], row['under']);change(row)
            with self.subTest(definition=definition), self.assertRaises(ValueError):
                self.reader.validate_chrome_edge_samples(row, row['actual'], row['under'])

    def test_storage_definition_and_selected_text_are_not_replaced_to_make_pixels_pass(self):
        for change in (lambda v: v['state'].update(stored='{}'), lambda v: v['state']['appearance'].update(paneMode='square'),
                       lambda v: v['state'].update(activeOpacity='.5'), lambda v: v['state'].update(inactiveOpacity='.5'),
                       lambda v: v['state'].update(activeWeight='400'), lambda v: v['state']['paint'].pop('footer')):
            row = chrome_case();change(row)
            with self.assertRaises(ValueError):self.reader.validate_chrome_edge_samples(row, row['actual'], row['under'])


class NotebookHintKeyboard(unittest.TestCase):
    """Synthetic refusal cases for the actual installed keyboard ledger reader."""
    def fixture(self):
        import hashlib
        reader = load('mouse665-notebook-core')
        value = {'version': '6.0.65', 'platform': 'darwin', 'pid': 77, 'source': {'sha': 'a' * 40},
                 'execution': {'sha': 'a' * 40}, 'package': {'sha256': 'b' * 64}, 'installed': {'asarSha256': 'c' * 64},
                 'nativeInputs': [], 'keys': [], 'gestures': [], 'dialogs': []}
        counts = {'#notebook-button': 4, '#mouse-notebook [data-note-command="minimize"]': 5,
                  '#mouse-notebook [data-note-view="preview"]': 2, '#mouse-notebook [data-note-view="edit"]': 1,
                  '#mouse-notebook [data-note-command="copy"]': 1, '#mouse-notebook [data-note-command="find-next"]': 2,
                  '#local-preview-dialog [data-preview-action="copy"]': 1, '#local-preview-dialog [data-preview-action="edit"]': 1,
                  '#local-preview-dialog [data-preview-action="remove"]': 1, '#capture-dialog [data-tool="rect"]': 1,
                  '#capture-save-copy': 1, '#capture-close': 1, '#history-button': 1, '[data-library="captures"]': 1, '#library-close': 1}
        def event(kind):
            return {'type': kind, 'trusted': True, 'matches': True}
        for selector, count in counts.items():
            value['nativeInputs'] += [{'selector': selector, 'source': 'CGEvent', 'posted': True, 'pid': 77, 'events': [event('click')]} for _ in range(count)]
        def key(name, selector, text=''):
            row = {'name': name, 'selector': selector, 'source': 'CGEvent', 'posted': True, 'pid': 77,
                   'events': [event('input' if name == 'PASTE' else 'keydown')]}
            if name == 'SELECT_ALL':
                row.update(nativeEvents=[{'type': 'keyDown', 'code': 'KeyA', 'meta': True, 'control': False, 'alt': False, 'shift': False}],
                           selection={'focused': True, 'start': 0, 'end': 10, 'length': 10})
            if name == 'PASTE':
                row.update(textSha256=hashlib.sha256(text.encode()).hexdigest(), bytes=len(text.encode()))
            value['keys'].append(row)
        title, editor, find = '#mouse-notebook .notebook-title', '#mouse-notebook .notebook-editor', '#mouse-notebook .notebook-find input'
        for selector, text in [(title, reader.TITLE), (editor, reader.MARKDOWN)]:
            key('SELECT_ALL', selector); key('PASTE', selector, text)
        key('SAVE', editor); key('FIND', editor)
        for selector, text in [(find, 'needle'), (editor, reader.EDITED_ARCHIVE_TEXT)]:
            key('SELECT_ALL', selector); key('PASTE', selector, text)
        key('SAVE', editor)
        proof = {key: copy.deepcopy(value[key]) for key in ('pid', 'source', 'execution', 'package', 'installed')}
        proof.update(schema='mouse65-capture-preservation-native/v1', passed=True, actualInstalled=True, fixtureOnly=True,
                     physicalUserDeviceVerified=False, platform='darwin', arch='arm64', version='6.0.65', rows=[])
        for trigger, query in [('button', 'Первый запрос'), ('shortcut', 'Second query')]:
            key('SELECT_ALL', '.pane.active .pane-address input'); key('PASTE', '.pane.active .pane-address input', query)
            proof['rows'].append({'scene': 'hints', 'theme': 'light', 'selector': '#address-suggestions', 'trigger': trigger,
                'hints': {'query': query, 'expected': [{'title': query, 'value': 'https://owned.invalid/'}],
                          'ready': {'query': query, 'focused': True, 'expanded': 'true', 'open': True, 'visible': True,
                                    'rows': [{'id': 'address-option-0', 'role': 'option', 'title': query, 'value': 'https://owned.invalid/'}]}}})
        for selector in ['#mouse-notebook .notebook-resize', '#mouse-notebook .notebook-header', '#capture-canvas']:
            value['gestures'].append({'selector': selector, 'source': 'CGEvent', 'pid': 77,
                'posts': [{'phase': phase, 'posted': True, 'x': 1, 'y': 2} for phase in [0] + [1] * 8 + [2]],
                'events': [event(kind) for kind in ('pointerdown', 'pointermove', 'pointerup')]})
        chosen = {'source': 'Cocoa', 'pid': 77, 'enabled': True, 'title': 'Удалить локальные копии'}
        value['dialogs'] = [{'source': 'CGEvent', 'posted': True, 'pid': 77, 'chosen': chosen, 'buttons': [chosen]}]
        return reader, value, proof

    def test_exact_six_pastes_require_two_matching_capture_scenes_and_retain_legacy_contract(self):
        reader, value, proof = self.fixture()
        reader.validate_inputs(value, 'write', proof)
        with self.assertRaises(ValueError): reader.validate_inputs(value, 'write')
        old = copy.deepcopy(value); old['keys'] = old['keys'][:-4]
        with self.assertRaises(ValueError): reader.validate_inputs(old, 'write', proof)
        old['version'] = '6.0.64'; reader.validate_inputs(old, 'write')

    def test_capture_queries_require_exact_binding_order_and_actual_focused_rows(self):
        for field in ('pid', 'source', 'execution', 'package', 'installed'):
            reader, value, proof = self.fixture(); proof[field] = None
            with self.subTest(field=field), self.assertRaises(ValueError): reader.validate_inputs(value, 'write', proof)
        changes = [lambda p: p.update(passed=1), lambda p: p['rows'].pop(), lambda p: p['rows'].reverse(),
                   lambda p: p['rows'][0].update(selector='#different'), lambda p: p['rows'][0].update(trigger='shortcut'),
                   lambda p: p['rows'][0]['hints']['ready'].update(focused=False),
                   lambda p: p['rows'][0]['hints']['ready'].update(query='stale'),
                   lambda p: p['rows'][0]['hints']['ready']['rows'][0].update(value='https://foreign.invalid/')]
        for change in changes:
            reader, value, proof = self.fixture(); change(proof)
            with self.assertRaises(ValueError): reader.validate_inputs(value, 'write', proof)

    def test_hint_pair_cannot_drop_reorder_or_forge_input_and_query_bytes(self):
        changes = [lambda v: v['keys'].pop(), lambda v: v['keys'].append(copy.deepcopy(v['keys'][-1])),
                   lambda v: v['keys'].__setitem__(slice(-4, None), list(reversed(v['keys'][-4:]))),
                   lambda v: v['keys'][0].update(selector='#different'),
                   lambda v: v['keys'][-2].update(selector='#mouse-notebook .notebook-editor'),
                   lambda v: v['keys'][-1].update(textSha256='0' * 64), lambda v: v['keys'][-1].update(bytes=1),
                   lambda v: v['keys'][-1].update(posted=False), lambda v: v['keys'][-1].update(pid=78),
                   lambda v: v['keys'][-1]['events'][0].update(trusted=False),
                   lambda v: v['keys'][-2]['nativeEvents'][0].update(meta=False),
                   lambda v: v['keys'][-2]['selection'].update(end=9)]
        for change in changes:
            reader, value, proof = self.fixture(); change(value)
            with self.assertRaises(ValueError): reader.validate_inputs(value, 'write', proof)


if __name__ == '__main__':
    unittest.main()
