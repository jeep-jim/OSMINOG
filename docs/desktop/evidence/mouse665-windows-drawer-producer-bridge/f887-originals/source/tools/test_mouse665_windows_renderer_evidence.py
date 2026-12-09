import copy
import importlib.util
from functools import lru_cache
import json
from pathlib import Path
import re
import subprocess
import tempfile
import unittest
from unittest.mock import patch


def load(name):
    spec = importlib.util.spec_from_file_location('test_windows_' + name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


reader = load('mouse665-windows-renderer-evidence.py')
fixtures = load('test_mouse662_renderer_evidence.py')
BINDING = {'sha': 'a'*40, 'runId': '123', 'attempt': '1'}


@lru_cache(maxsize=1)
def drawer_observations():
    # Load only existing fixture declarations, without registering Node tests.
    # Actual RoomHost/DesktopBank, capacity.readback, the installed producer's
    # membership block and exported computed-style observer all execute. DOM,
    # Chromium transport and CSS serialization are modeled and source-bound.
    program = r"""
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict');
const file=path.resolve('desktop/mouse-room-tabs.test.cjs'),source=fs.readFileSync(file,'utf8'),end=source.indexOf('\ntest(');
assert.ok(end>0&&source.slice(0,end).includes('async function drawerRendererFixture('));
const prefix=source.slice(0,end).replace("const test=require('node:test'),assert=require('node:assert/strict');","const assert=require('node:assert/strict');");
assert.ok(!prefix.includes("require('node:test')"));
const fixtureModule=new Module(file,module);fixtureModule.filename=file;fixtureModule.paths=Module._nodeModulePaths(path.dirname(file));
fixtureModule._compile(prefix+'\nmodule.exports={drawerRendererFixture};',file);
(async()=>{const rows=[];for(const prefixed of [false,true])rows.push(await fixtureModule.exports.drawerRendererFixture({prefixed}));process.stdout.write(JSON.stringify(rows));})().catch(error=>{process.stderr.write(error.stack+'\n');process.exitCode=1;});
"""
    result = subprocess.run(['node', '-'], input=program, text=True, capture_output=True,
                            cwd=Path(__file__).resolve().parents[1], timeout=20)
    if result.returncode != 0:
        raise AssertionError('Actual drawer producer fixture failed:\n' + result.stdout + result.stderr)
    rows = json.loads(result.stdout)
    if type(rows) is not list or len(rows) != 2:
        raise AssertionError('Both actual CSS feature-support branches are required')
    return rows


class WindowsRendererEvidenceTest(unittest.TestCase):
    def room_dispatch_fixture(self):
        # Source3 emitted these real producer calls before the independent
        # reader rejected their order. Derive the order from that producer,
        # never from the reader's own expected matrix.
        producer = Path(__file__).with_name('mouse-room-tabs-ui-check.cjs').read_text()
        names = []
        for call in re.finditer(r"\brecord\('([^']+)'(\+theme)?\s*[,)]", producer):
            names.extend([call[1]+'light', call[1]+'dark'] if call[2] else [call[1]])
        self.assertEqual(len(names), 20)
        self.assertEqual(len(set(names)), 20)
        rows = [{'name': name} for name in names]
        by_name = {row['name']: row for row in rows}
        by_name['cached-page-preview-list-grid-and-room-wording'].update(
            fixturePreview=True, views=[{'mode': mode, 'dimensions': [{'width': 200, 'overflow': False}]*2}
                                       for mode in ('list', 'grid')])
        by_name['twelve-visible-panes-outside-preview-close-and-native-viewport-preservation'].update(
            initial=3, afterClose=2, visibleHeaderTabs=14, roomPaneLimit=12)
        by_name['right-edge-counter-with-one-tab-and-window-resize'].update(
            widths=[1440, 900, 1440], rightGaps=[126, 126, 126])
        by_name['zero-ninety-nine-one-hundred-counter-boundaries'].update(
            counts=[0, 99, 100], lastLabel='99+', lastRows=100)
        by_name['serialized-production-room-bank-and-all-tab-ids-survive-shell-relaunch'].update(tabs=15, roomOrder=15)
        observed = copy.deepcopy(drawer_observations()[0])
        by_name['ordinary-new-tab-and-outside-dismissal-preserve-table']['drawerMembership'] = observed['membership']
        by_name['light-dark-sidebar-screenshots-and-bounded-layout']['drawerSurfaces'] = observed['surfaces']
        return {'schema': 1, 'pass': True, 'pageErrors': [], 'reports': rows, 'producerSha256': 'b'*64,
                'sourceHashes': {name: 'b'*64 for name in reader.ROOM_SOURCES}}

    def verify_room_dispatch(self, value, capacity_error=None):
        # Only dispatch/order is under test here; real source hashes, complete
        # room facts and PNG decoding are replayed separately from Source3's
        # original artifact. No synthetic native/browser PASS is claimed.
        with patch.object(reader, 'regular', return_value=self.directory/'summary.json'), \
                patch.object(reader, 'read', return_value=value), patch.object(reader, 'family'), \
                patch.object(reader, 'digest', return_value='b'*64), \
                patch.object(reader, 'decode', return_value={'width': 1440, 'height': 960}), \
                patch.object(reader, 'verify_room_capacity', return_value={'passed': True}, side_effect=capacity_error) as capacity, \
                patch.object(reader, 'verify_room_scroll') as scroll, patch.object(reader, 'verify_room_header') as header:
            result = reader.verify_rooms(self.directory, self.directory, BINDING)
            return result, capacity.call_args_list, scroll.call_args_list, header.call_args_list

    def test_room_matrix_and_dispatch_follow_actual_producer_record_order(self):
        value = self.room_dispatch_fixture()
        result, capacity, scroll, header = self.verify_room_dispatch(value)
        self.assertEqual(result['scenarioCount'], 20)
        self.assertEqual(capacity[0].args[0], value['reports'][:5])
        self.assertEqual([call.args[0]['name'] for call in scroll], [
            'outside-card-scroll-keeps-close-actions-light', 'outside-card-scroll-keeps-close-actions-dark'])
        self.assertEqual(header[0].args[0]['name'],
                         'hundred-tab-header-placement-groups-favicon-compression-new-tab-reveal-and-real-drag')

    def test_room_matrix_keeps_exact_order_cardinality_and_unique_names(self):
        def old_preview_first(rows):
            rows.insert(0, rows.pop(5))
        for mutation in (lambda rows: rows.pop(), lambda rows: rows.append(copy.deepcopy(rows[0])),
                         lambda rows: rows.__setitem__(1, copy.deepcopy(rows[0])),
                         lambda rows: rows.reverse(), old_preview_first,
                         lambda rows: rows[0].update(name='unverified-case')):
            value = self.room_dispatch_fixture(); mutation(value['reports'])
            with self.subTest(mutation=mutation), self.assertRaisesRegex(ValueError, 'all current room/100-tab/sidebar scenarios'):
                self.verify_room_dispatch(value)

    def test_room_dispatch_retains_capacity_preview_and_original_geometry_refusals(self):
        value = self.room_dispatch_fixture()
        with self.assertRaisesRegex(ValueError, 'actual capacity refusal'):
            self.verify_room_dispatch(value, ValueError('actual capacity refusal'))
        for name, fields, error in (
                ('cached-page-preview-list-grid-and-room-wording', {'fixturePreview': False}, 'both room preview'),
                ('twelve-visible-panes-outside-preview-close-and-native-viewport-preservation', {'visibleHeaderTabs': 12}, 'complete classic header'),
                ('right-edge-counter-with-one-tab-and-window-resize', {'rightGaps': [0, 0, 0]}, 'reserved window controls'),
                ('zero-ninety-nine-one-hundred-counter-boundaries', {'lastRows': 99}, 'counter boundaries'),
                ('serialized-production-room-bank-and-all-tab-ids-survive-shell-relaunch', {'tabs': 0}, 'durable room restart')):
            value = self.room_dispatch_fixture()
            next(row for row in value['reports'] if row['name'] == name).update(fields)
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, error):
                self.verify_room_dispatch(value)

    def test_drawer_surfaces_use_actual_producer_and_closed_host_transition(self):
        for observed in drawer_observations():
            transition = {'name': 'ordinary-new-tab-and-outside-dismissal-preserve-table',
                          'drawerMembership': observed['membership']}
            result = reader.verify_drawer_surfaces({'drawerSurfaces': observed['surfaces']}, transition)
            self.assertEqual(result, {'appearanceCount': 4, 'controlCounts': [12, 12, 12, 12]})
            self.assertEqual(observed['membership']['opened']['outside'],
                             ['fixture-new-1', 'room-a-extra-1', 'room-a-extra-3'])
        value = self.room_dispatch_fixture()
        self.assertEqual(self.verify_room_dispatch(value)[0]['scenarioCount'], 20)

    def test_drawer_surfaces_refuse_card_omissions_reordering_and_foreign_membership(self):
        original = copy.deepcopy(drawer_observations()[0])
        def keep_cards(value, count):
            for surface in value['surfaces']:
                surface['rowIds'] = surface['rowIds'][:count]
                surface['controls']['items'] = surface['controls']['items'][:3+3*count]
        def reverse_cards(value):
            for surface in value['surfaces']:
                surface['rowIds'].reverse()
                items = surface['controls']['items']
                cards = [items[index:index+3] for index in range(3, len(items), 3)]
                items[3:] = [item for card in reversed(cards) for item in card]
                for index, item in enumerate(items):
                    item['index'] = index
        mutations = [lambda value: keep_cards(value, 0), lambda value: keep_cards(value, 1), reverse_cards,
                     lambda value: value['membership']['before'].update(count=True),
                     lambda value: value['membership']['opened'].update(count=3.0),
                     lambda value: value['membership']['opened'].update(classic='room-a-extra-1'),
                     lambda value: value['membership']['afterDismiss'].update(classic='fixture-new-1'),
                     lambda value: value['membership']['afterDismiss'].update(epoch='another-host'),
                     lambda value: value['membership']['afterDismiss'].update(desktopId='desk-4'),
                     lambda value: value['membership']['host'].update(desktopId='desk-4'),
                     lambda value: value['membership']['host']['main'].pop(),
                     lambda value: value['membership']['host']['slots'].pop(next(iter(value['membership']['host']['slots']))),
                     lambda value: value['membership']['opened']['outside'].reverse(),
                     lambda value: value['membership'].pop('host'),
                     lambda value: value['membership'].update(source='DOM-only')]
        for mutation in mutations:
            value = copy.deepcopy(original); mutation(value)
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                reader.verify_drawer_surfaces({'drawerSurfaces': value['surfaces']},
                    {'name': 'ordinary-new-tab-and-outside-dismissal-preserve-table', 'drawerMembership': value['membership']})
        value = self.room_dispatch_fixture()
        del value['reports'][7]['drawerMembership']
        with self.assertRaisesRegex(ValueError, 'room host/model membership'):
            self.verify_room_dispatch(value)

    def test_drawer_surfaces_preserve_material_types_bounds_and_complete_four_state_matrix(self):
        original = copy.deepcopy(drawer_observations()[1])
        mutations = [lambda rows: rows.pop(), lambda rows: rows.reverse(),
                     lambda rows: rows[0].update(theme='dark'), lambda rows: rows[0].update(open=1),
                     lambda rows: rows[0].update(backgroundColor='rgba(255, 255, 255, 0.9)'),
                     lambda rows: rows[0].update(backgroundColor='rgb(256, 0, 0)'),
                     lambda rows: rows[0].update(backdropFilter='blur(22px) saturate(1.15)'),
                     lambda rows: rows[0].update(ordinaryDialogBackdrop='none'),
                     lambda rows: rows[0].update(ordinaryButtonBackdrop='none'),
                     lambda rows: rows[0].update(ordinaryButtonWebkitBackdrop=''),
                     lambda rows: rows[0].update(webkitBackdropFilterSupported=1),
                     lambda rows: rows[0]['controls'].update(webkitBackdropFilterSupported=1),
                     lambda rows: rows[0]['controls'].update(source='expected-style'),
                     lambda rows: rows[0]['controls'].update(selector='button'),
                     lambda rows: rows[0].pop('controls'),
                     lambda rows: rows[0]['controls']['items'].pop(),
                     lambda rows: rows[0]['controls']['items'][3].update(index=True),
                     lambda rows: rows[0]['controls']['items'][3].update(index=3.0),
                     lambda rows: rows[0]['controls']['items'][3].update(rowId='foreign'),
                     lambda rows: rows[0]['controls']['items'][3].update(kind='close'),
                     lambda rows: rows[0]['controls']['items'][3].update(tagName='DIV'),
                     lambda rows: rows[0]['controls']['items'][3].update(id='room-tabs-close'),
                     lambda rows: rows[0]['controls']['items'][3].update(backdropFilter='blur(14px) saturate(1.15)'),
                     lambda rows: rows[0]['controls']['items'][3].update(webkitBackdropFilter='blur(14px)'),
                     lambda rows: rows[0]['controls']['items'][3]['bounds'].update(width=True),
                     lambda rows: rows[0]['controls']['items'][3]['bounds'].update(width=0),
                     lambda rows: rows[0]['controls']['items'][3]['bounds'].update(right=-10)]
        for mutation in mutations:
            value = copy.deepcopy(original); mutation(value['surfaces'])
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                reader.verify_drawer_surfaces({'drawerSurfaces': value['surfaces']},
                    {'name': 'ordinary-new-tab-and-outside-dismissal-preserve-table', 'drawerMembership': value['membership']})

    def test_drawer_component_source_closure_requires_loaded_generic_css_and_actual_producer(self):
        self.assertIn('mac-polish.css', reader.ROOM_SOURCES)
        checker = Path(__file__).with_name('mouse-room-tabs-ui-check.cjs').read_text()
        self.assertIn("'mac-polish.css'", checker)
        self.assertIn("producerSha256:crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex')", checker)
        for mutation in (lambda value: value['sourceHashes'].pop('mac-polish.css'),
                         lambda value: value['sourceHashes'].update({'mac-polish.css': 'c'*64}),
                         lambda value: value.update(producerSha256='c'*64),
                         lambda value: value.pop('producerSha256'), lambda value: value.update(schema=True)):
            value = self.room_dispatch_fixture(); mutation(value)
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                self.verify_room_dispatch(value)

    def fractional_header_fixture(self):
        # Only the newly emitted measured-width contract is synthesized here.
        # The existing complete tab-list validator is tested independently.
        def box(x, y, width, height):
            return dict(x=x, y=y, width=width, height=height, right=x+width, bottom=y+height)
        ident = 'room-a-extra-88'
        return {'hundred': {}, 'newest': {}, 'explicitlyClosedNewTab': 'fixture-new-1',
                'roomPaneLimit': 12, 'iconHit': {'id': ident, 'close': False, 'title': True},
                'drag': {'id': ident, 'pane': 'p1', 'source': {'id': ident, 'title': True, 'control': False,
                         'down': {'trusted': True, 'button': 0, 'id': ident, 'title': True, 'control': False},
                         'point': {'x': 98, 'y': 20}, 'closeBounds': box(100, 0, 14, 14)}},
                'fractionalWidths': [{'total': total, 'width': width, 'endPadding': 1,
                                     'strip': box(100, 0, width-200, 32), 'active': box(width-129, 0, 28, 32),
                                     'scrollLeft': 2801-(width-200), 'scrollWidth': 2801, 'clientWidth': width-200}
                                    for total in (100, 101) for width in (1000, 1015, 1016, 1017, 1024, 1440)]}

    def test_fractional_header_width_matrix_is_read_by_actual_header_validator(self):
        value = self.fractional_header_fixture()
        with patch.object(reader, 'verify_classic_header') as classic:
            reader.verify_room_header(value)
            self.assertEqual([call.args[1:] for call in classic.call_args_list],
                             [(100, 'room-a-extra-88'), (101, 'fixture-new-1')])

    def test_fractional_header_matrix_requires_all_widths_real_padding_and_visible_edges(self):
        def shift_edge(value, amount):
            box = value['fractionalWidths'][0]['active']; box['x'] += amount; box['right'] += amount
        for change in (
                lambda value: value.pop('fractionalWidths'),
                lambda value: value['fractionalWidths'].pop(),
                lambda value: value['fractionalWidths'].append(copy.deepcopy(value['fractionalWidths'][0])),
                lambda value: value['fractionalWidths'].reverse(),
                lambda value: value['fractionalWidths'].__setitem__(1, copy.deepcopy(value['fractionalWidths'][0])),
                lambda value: value['fractionalWidths'][0].update(total=100.0),
                lambda value: value['fractionalWidths'][0].update(width=1000.0),
                lambda value: value['fractionalWidths'][0].update(endPadding=0),
                lambda value: value['fractionalWidths'][0].update(endPadding=True),
                lambda value: value['fractionalWidths'][0].update(scrollWidth=2801.0),
                lambda value: value['fractionalWidths'][0].update(clientWidth=2801),
                lambda value: value['fractionalWidths'][0].update(scrollLeft=True),
                lambda value: shift_edge(value, 1.02),
                lambda value: shift_edge(value, -772)):
            value = self.fractional_header_fixture(); change(value)
            with self.subTest(change=change), patch.object(reader, 'verify_classic_header'), self.assertRaises(ValueError):
                reader.verify_room_header(value)

    def test_actual_settings_entry_accepts_the65_runner_version_and_preserves_old_guards(self):
        # Execute the exact shipped admission statement, before Chromium exists.
        # Source1 reached this entry from the65 runner and rejected6.0.65.
        program = r'''
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const file=fs.readFileSync('tools/mouse-settings-overlay-ui-check.cjs','utf8');
const start=file.indexOf('const fixtureVersion='),end=file.indexOf('\n',start);
assert.ok(start>=0&&end>start);
const entry=file.slice(start,end)+'\nfixtureVersion';
for(const version of ['6.0.61','6.0.62','6.0.63','6.0.64','6.0.65'])
 assert.equal(vm.runInNewContext(entry,{assert,process:{env:{MOUSE_UI_VERSION:version}}}),version);
assert.equal(vm.runInNewContext(entry,{assert,process:{env:{}}}),'6.0.61');
for(const version of ['6.0.60','6.0.66','6.0.650','win32',''])
 if(version)assert.throws(()=>vm.runInNewContext(entry,{assert,process:{env:{MOUSE_UI_VERSION:version}}}),/unsupported settings fixture version/);
'''
        result = subprocess.run(['node', '-'], input=program, text=True, capture_output=True,
                                cwd=Path(__file__).resolve().parents[1], timeout=10)
        self.assertEqual(result.returncode, 0, result.stderr)

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.directory = Path(self.temp.name)
        self.value = {'schema': 'mouse65-windows-renderer-run/v1', 'passed': True, 'source': BINDING,
                      'rendererPlatform': 'win32', 'actualNative': False, 'actualInstalledWindows': False,
                      'fixtureOnly': True, 'chromiumSandbox': True, 'sourceFiles': {'owned.js': {'size': 1, 'sha256': 'b'*64}},
                      'steps': [{'name': name, 'script': script, 'args': ['--test', script] if name == 'room-raster' else [script],
                                 'status': 0, 'signal': None, 'log': name+'.log'} for name, script in reader.STEPS]}
        for name, _script in reader.STEPS:
            (self.directory/(name+'.log')).write_text('Owned unit fixture; not browser/native evidence.\n')
        self.refresh_members()

    def tearDown(self):
        self.temp.cleanup()

    def refresh_members(self):
        self.value['members'] = reader.file_map(self.directory, [name for name in reader.ordinary_files(self.directory) if name != 'windows-renderer.json'])
        self.write(self.value)

    def write(self, value):
        (self.directory/'windows-renderer.json').write_text(json.dumps(value))

    def verify_manifest(self):
        with patch.object(reader, 'source_map', return_value=self.value['sourceFiles']):
            return reader.verify_manifest(self.directory, self.directory, BINDING)

    def test_manifest_requires_every_step_and_all_member_bytes(self):
        self.assertEqual(self.verify_manifest()['memberCount'], len(reader.STEPS))
        for mutation in (lambda value: value['steps'].pop(), lambda value: value['steps'][0].update(status=1),
                         lambda value: value['steps'][0].update(args=['--no-sandbox']),
                         lambda value: value['steps'][0].update(signal='SIGKILL'),
                         lambda value: value['members'].pop('ui.log'), lambda value: value.update(passed=False)):
            value = copy.deepcopy(self.value); mutation(value); self.write(value)
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                self.verify_manifest()
        self.write(self.value)
        (self.directory/'ui.log').write_text('changed actual bytes')
        with self.assertRaisesRegex(ValueError, 'member map'):
            self.verify_manifest()

    def test_platform_source_sandbox_and_native_claim_cannot_be_relabelled(self):
        for fields in ({'rendererPlatform': 'darwin'}, {'rendererPlatform': None}, {'actualNative': True},
                       {'actualInstalledWindows': True}, {'chromiumSandbox': False}, {'source': {**BINDING, 'attempt': '2'}},
                       {'sourceFiles': {}}, {'error': 'Earlier failure'}):
            self.write({**self.value, **fields})
            with self.subTest(fields=fields), self.assertRaises(ValueError):
                self.verify_manifest()
        for platform in ('darwin', None, 'linux'):
            with self.subTest(platform=platform), self.assertRaises(ValueError):
                reader.family({'rendererPlatform': platform, 'actualNative': False, 'source': BINDING, 'chromiumSandbox': True}, BINDING)

    def test_rehashed_png_must_still_have_valid_crc_and_complete_payload(self):
        (self.directory/'avatars').mkdir()
        file = self.directory/'avatars/owned.png'
        file.write_bytes(fixtures.fixture_png(30, 40)); self.refresh_members()
        self.assertEqual(self.verify_manifest()['pngCount'], 1)
        raw = bytearray(file.read_bytes()); raw[-5] ^= 1; file.write_bytes(raw); self.refresh_members()
        with self.assertRaises(ValueError):
            self.verify_manifest()

    def test_unlisted_files_mixed_failures_and_symlinks_are_refused(self):
        (self.directory/'ui').mkdir(); (self.directory/'ui/failure.json').write_text('{}'); self.refresh_members()
        with self.assertRaisesRegex(ValueError, 'failure'):
            self.verify_manifest()
        (self.directory/'ui/failure.json').unlink(); self.refresh_members()
        (self.directory/'ui/late.json').write_text('{}')
        with self.assertRaisesRegex(ValueError, 'member map'):
            self.verify_manifest()
        (self.directory/'ui/link').symlink_to(self.directory/'room-tabs.log')
        with self.assertRaisesRegex(ValueError, 'links'):
            reader.ordinary_files(self.directory)

    def test_runner_and_reader_hash_the_same_actual_source_closure(self):
        tree = Path(__file__).resolve().parents[1]
        command = ['node', '-e', "console.log(JSON.stringify(require('./tools/mouse665-windows-renderer.cjs').sourceFiles()))"]
        result = subprocess.run(command, cwd=tree, check=True, capture_output=True, text=True)
        self.assertEqual(reader.source_map(tree), json.loads(result.stdout))

    def test_windows_orchestrator_forwards_real_platform_to_retained_readers(self):
        with patch.object(reader, 'verify_manifest', return_value={'passed': True}), \
                patch.object(reader.shared, 'verify', return_value={'passed': True}) as shared, \
                patch.object(reader.start65, 'verify_start_page', return_value={'passed': True}) as start, \
                patch.object(reader.preservation65, 'verify_renderer', return_value={'passed': True}) as preservation, \
                patch.object(reader, 'verify_rooms', return_value={'passed': True}), \
                patch.object(reader, 'verify_settings', return_value={'passed': True}), \
                patch.object(reader, 'verify_avatars', return_value={'passed': True}), \
                patch.object(reader, 'verify_room_raster', return_value={'passed': True}):
            result = reader.verify(self.directory, self.directory, BINDING)
            shared.assert_called_once_with(self.directory, self.directory, BINDING, 'win32')
            start.assert_called_once_with(self.directory/'start-page', self.directory, BINDING)
            preservation.assert_called_once_with(self.directory/'capture-preservation65', self.directory, BINDING)
            self.assertEqual(result['schema'], 'mouse65-windows-renderer-acceptance/v1')
            self.assertIs(result['actualNative'], False)
            self.assertIs(result['actualInstalledWindows'], False)

    def test_settings_panel_hash_reads_actual_alpha_and_crop_not_a_pass_label(self):
        image = reader.pixels.decode_png(fixtures.fixture_png(30, 40))
        crop = {'x': 2, 'y': 3, 'width': 5, 'height': 7}
        data = bytes([30, 90, 180, 255])*35
        proof = {'crop': crop, 'pixels': 35, 'nonopaque': 0, 'firstNonopaque': None, 'sha256': reader.hashlib.sha256(data).hexdigest()}
        reader.panel_hash(image, proof)
        for change in (lambda value: value['crop'].update(x=29), lambda value: value.update(nonopaque=1),
                       lambda value: value.update(sha256='0'*64), lambda value: value['crop'].update(width=True)):
            invalid = copy.deepcopy(proof); change(invalid)
            with self.subTest(change=change), self.assertRaises(ValueError):
                reader.panel_hash(image, invalid)
        rgba = bytearray(image['data']); rgba[((3*30)+2)*4+3] = 128
        with self.assertRaises(ValueError):
            reader.panel_hash({**image, 'data': bytes(rgba)}, proof)

    def test_room_capacity_replays_production_model_and_requires_actual_reply_and_room_boundaries(self):
        # Production Room.newPlacement supplies the portable input states;
        # these synthetic ledgers are not renderer/native acceptance.
        capacity_fixture = load('test_mouse665_windows_room_capacity_evidence.py')
        produced = json.loads(subprocess.check_output(['node', '-e', capacity_fixture.FIXTURE],
                             cwd=Path(__file__).resolve().parents[1], text=True))['proof']
        cases = produced['cases']
        order, resolution = ['rapid-'+str(i) for i in range(5)], [4, 1, 0, 3, 2]
        remap = {'new-'+str(i+1): order[j] for i, j in enumerate(resolution)}
        after = copy.deepcopy(cases[4]['after'])
        for key in ('ids', 'main', 'placed', 'outside', 'header'):
            after[key] = [remap.get(id_, id_) for id_ in after[key]]
        after['slots'] = {key: remap.get(id_, id_) for key, id_ in after['slots'].items()}
        after['classic'] = order[4]
        after['active'] = next(key for key, value in after['slots'].items() if value == after['classic'])
        other = {**copy.deepcopy(produced['original']), 'desktopId': 'desk-4'}
        rows = [
            {'name': reader.ROOM_CAPACITY_CASES[0], 'initial': produced['initial'], 'growth': cases[:13]},
            {'name': reader.ROOM_CAPACITY_CASES[1], 'case': cases[13]},
            {'name': reader.ROOM_CAPACITY_CASES[2], 'allPinned': cases[14], 'sibling': cases[15]},
            {'name': reader.ROOM_CAPACITY_CASES[3], 'before': produced['initial'], 'after': after,
             'creationOrder': order, 'replyOrder': [order[i] for i in resolution], 'resolutionOrder': resolution},
            {'name': reader.ROOM_CAPACITY_CASES[4], 'pendingId': 'late-owned-tab', 'owner': 'desk-3', 'otherRoom': other, 'after': copy.deepcopy(other)},
        ]
        self.assertTrue(reader.verify_room_capacity(rows)['passed'])
        mutations = [lambda x: x.pop(), lambda x: x[0]['growth'].pop(),
                     lambda x: x[0]['growth'][0]['after']['slots'].update(p1='page-a'),
                     lambda x: x[1]['case']['after'].update(tree={'id': 'p1'}),
                     lambda x: x[2]['allPinned']['placement'].update(placed=True),
                     lambda x: x[3]['replyOrder'].reverse(), lambda x: x[3].pop('creationOrder'),
                     lambda x: x[3]['after'].update(classic=order[0]),
                     lambda x: x[3]['after']['outside'].append(order[0]),
                     lambda x: x[4]['after'].update(desktopId='desk-3'),
                     lambda x: x[4].update(owner='desk-4')]
        for index, mutation in enumerate(mutations):
            invalid = copy.deepcopy(rows); mutation(invalid)
            with self.subTest(mutation=index), self.assertRaises(ValueError):
                reader.verify_room_capacity(invalid)


if __name__ == '__main__':
    unittest.main()
