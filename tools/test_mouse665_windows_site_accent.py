"""Portable synthetic pixels exercise actual65 producer/reader; no native verdict."""
import base64
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import struct
import subprocess
import tempfile
import unittest
import zlib

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('mouse665_windows_site_accent_test_reader', Path(__file__).with_name('mouse665-windows-site-accent-evidence.py'))
READER = importlib.util.module_from_spec(spec)
spec.loader.exec_module(READER)
ORIGIN = 'http://127.0.0.1:8123'
EPOCH = '12345678-1234-1234-1234-123456789abc'


def encode(width, height, pixels):
    def chunk(kind, data):
        return struct.pack('>I', len(data))+kind+data+struct.pack('>I', zlib.crc32(kind+data) & 0xffffffff)
    scan = b''.join(b'\0'+bytes(pixels[y*width*4:(y+1)*width*4]) for y in range(height))
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0))+chunk(b'IDAT', zlib.compress(scan))+chunk(b'IEND', b'')


def fixture_ui(theme, kind, state, ident=None, document_epoch=2):
    ids = {'theme': 'green', 'favicon': 'red'}
    ident = ident or ids[kind]
    other = 'red' if ident == 'green' else 'green'
    icon = 'data:image/png;base64,'+base64.b64encode(encode(20, 20, bytes([188, 55, 55, 255])*400)).decode()
    tabs = []
    for index, name in enumerate(('green', 'red', 'original')):
        active = name == ident
        position = 40+index*220
        color = [239, 243, 248] if active else [230, 230, 230]
        ink = [0]*3
        box = {'x': position, 'y': 10, 'width': 200, 'height': 32}
        title = {'bounds': {'x': position+40, 'y': 14, 'width': 140, 'height': 20}, 'text': name+' site',
                 'rgba': ink+[255], 'color': 'rgb('+', '.join(map(str, ink))+')', 'backgroundRGBA': [0, 0, 0, 0],
                 'background': 'rgba(0, 0, 0, 0)', 'image': 'none', 'opacity': 1, 'visible': True, 'hovered': False, 'disabled': False}
        hovered = active and state == 'close-hover'
        close = dict(copy.deepcopy(title), bounds={'x': position+2, 'y': 12, 'width': 20, 'height': 28}, text='×', opacity=1 if hovered else 0, hovered=hovered)
        if hovered:
            close['backgroundRGBA'] = [200, 210, 220, 255]
            close['background'] = 'rgb('+', '.join(map(str, close['backgroundRGBA'][:3]))+')'
        tabs.append({'id': name, 'active': active, 'hovered': hovered, 'bounds': box, 'opacity': 1,
                     'source': None, 'inkMode': None, 'accentEpoch': None, 'surface': '', 'ink': '', 'hover': '',
                     'themeInk': ink+[255], 'themeRGBA': color+[255], 'backgroundRGBA': [0]*4 if active else color+[255],
                     'background': 'rgba(0,0,0,0)' if active else 'rgb(230,230,230)', 'color': title['color'],
                     'image': 'linear-gradient(rgb(239, 243, 248) 50%, transparent calc(100% - 1px))' if active else 'none',
                     'rgba': ink+[255], 'title': title, 'close': close,
                     'foreground': [{'x': position+40, 'y': 17, 'width': 70, 'height': 16}, close['bounds'], {'x': position+24, 'y': 18, 'width': 16, 'height': 16}],
                     'icon': {'source': icon, 'complete': True, 'width': 20, 'height': 20}})
    models = [{'id': name, 'url': ORIGIN+READER.ROUTES[k], 'favicon': ORIGIN+READER.ROUTES['icon'], 'siteColorPending': False,
               'siteColorEpoch': document_epoch if name == ident else 2, 'siteThemeColor': READER.COLORS['theme'].upper() if k == 'theme' else '', 'siteFaviconReady': True}
              for k, name in ids.items()]
    if ident == 'green' and kind == 'favicon':
        models[0].update(url=ORIGIN+READER.ROUTES['favicon'], siteThemeColor='')
    ui = {'shell': {'url': 'file:///owned/mouse/index.html', 'timeOrigin': 1000}, 'viewport': {'width': 800, 'height': 600},
          'theme': 'dark' if theme == 'glass' else theme, 'choice': theme, 'glassTop': str(theme == 'glass').lower(), 'glassBottom': str(theme == 'glass').lower(),
          'density': 'normal', 'activeId': ident, 'desktopId': 'desk', 'epoch': EPOCH, 'tabs': tabs, 'models': models}
    return ui, other


def painted(ui):
    width, height = 800, 600
    data = bytearray(bytes([210, 210, 210, 255])*width*height)
    # Deliberate synthetic entropy keeps the original >10000B PNG boundary.
    value = 17
    for y in range(100, 120):
        for x in range(width):
            value = (value*1664525+1013904223) & 0xffffffff
            at = (y*width+x)*4
            data[at:at+4] = bytes([value & 255, value >> 8 & 255, value >> 16 & 255, 255])
    def fill(r, color):
        for y in range(r['y'], r['y']+r['height']):
            for x in range(r['x'], r['x']+r['width']):
                data[(y*width+x)*4:(y*width+x)*4+4] = bytes(color)
    for tab in ui['tabs']:
        fill(tab['bounds'], tab['themeRGBA'])
        title = tab['title']
        fill({'x': title['bounds']['x']+5, 'y': 20, 'width': 50, 'height': 3}, title['rgba'])
        if tab['close']['hovered']:
            fill(tab['close']['bounds'], tab['close']['backgroundRGBA'])
            fill({'x': tab['close']['bounds']['x']+8, 'y': 18, 'width': 4, 'height': 12}, tab['close']['rgba'])
    return encode(width, height, data)


def page(ident, kind, time_origin=2000):
    return {'id': ident, 'webContentsId': 2 if ident == 'green' else 3,
            'page': {'url': ORIGIN+READER.ROUTES[kind], 'timeOrigin': time_origin,
                     'theme': READER.COLORS['theme'] if kind == 'theme' else '', 'icon': ORIGIN+READER.ROUTES['icon'], 'fixture': kind}}


def native_capture(raw):
    # Controlled passive-capture provenance; this fixture is not a Windows run.
    bounds = {'x': 0, 'y': 0, 'width': 800, 'height': 600}
    state = {'hwnd': '7', 'pid': 100, 'foreground': '7', 'visible': True, 'minimized': False,
             'cloaked': False, 'cloakedHresult': 0, 'clientBounds': bounds}
    observation = {'schema': 1, 'source': 'User32 client geometry and bounded Z-order', 'state': state,
                   'dpiAwareness': 'PER_MONITOR_AWARE_V2', 'ownershipChecks': 2,
                   'zOrder': {'limit': 512, 'above': 0, 'visibleAbove': 0, 'cloakedAbove': 0,
                              'overlapping': 0, 'reachedOwner': True}, 'elapsedMs': 1}
    return {'schema': 1, 'source': 'Windows desktopCapturer screen crop', 'backend': 'desktopCapturer',
            'pid': 100, 'hwnd': '7', 'format': 'unscaled opaque screen crop', 'dpiAwareness': 'PER_MONITOR_AWARE_V2',
            'ownershipChecks': 2, 'before': copy.deepcopy(observation), 'after': copy.deepcopy(observation),
            'contentBounds': bounds, 'expectedPhysicalBounds': bounds, 'scaleX': 1, 'scaleY': 1,
            'display': {'id': 1, 'bounds': bounds, 'scaleFactor': 1, 'physicalBounds': bounds},
            'sourcePixelSize': {'width': 800, 'height': 600}, 'sourceSha256': hashlib.sha256(raw).hexdigest(),
            'cropPixels': bounds, 'elapsedMs': 2}


def material_fixture(supported=True, restricted=False):
    cases = []
    for theme in ('dark', 'light'):
        for enabled in (True, False):
            active = enabled and supported and not restricted
            requested = dict(top=enabled, bottom=enabled)
            observed = dict(pid=100, windowHandle='0x7', compositionEnabled=True, compositionHresult=0,
                            backdropSupported=supported, backdropHresult=0 if supported else -2147024809,
                            backdropType=(3 if active else 1) if supported else None)
            state = dict(platform='win32', theme=theme, colorScheme=theme, requested=requested.copy(),
                         effective=dict(top=active, bottom=active), native=observed.copy(),
                         material='acrylic' if active else None, highContrast=False, reducedTransparency=restricted)
            cases.append(dict(theme=theme, requested=requested, observed=observed, state=state))
    return dict(passed=True, cases=cases, before=copy.deepcopy(cases[1]['state']), after=copy.deepcopy(cases[1]['state']))


def full_fixture(directory):
    report = {'mode': 'write', 'pid': 100, 'source': {'sha': 'a'*40}, 'execution': {'sha': 'a'*40}, 'package': {'sha256': 'b'*64},
              'installed': {'asarSha256': 'c'*64}, 'material': material_fixture()}
    original = {'desktopId': 'desk', 'epoch': EPOCH, 'ids': ['original'], 'theme': 'dark', 'appearance': {}, 'tree': {'id': 'p1'}, 'slots': {'p1': 'original'}, 'active': 'p1', 'classic': '', 'tabOrder': ['original'], 'pinnedPanes': {}, 'storedAppearance': '{}'}
    proof = {key: copy.deepcopy(report[key]) for key in ('pid', 'source', 'execution', 'package', 'installed')}
    proof.update(schema=1, version='6.0.65', fixtureOnly=True, actualInstalled=True, passed=True, originalURL=ORIGIN+'/owned-profile', origin=ORIGIN,
                 original=original, restored=copy.deepcopy(original), retainedBefore=[{'id': 'original', 'webContentsId': 10}], retainedAfter=[{'id': 'original', 'webContentsId': 10}],
                 created=[{'id': ident, 'kind': kind, 'url': ORIGIN+READER.ROUTES[kind]} for kind, ident in [('theme', 'green'), ('favicon', 'red')]], cases=[], inputs=[], events=[], returns=[])
    proof['headerSetup'] = {'anchorId': 'original', 'selector': '.tab-item[data-tab="original"] .tab-title',
                            'after': {'desktopId': original['desktopId'], 'epoch': original['epoch'], 'classic': 'original',
                                      'tree': copy.deepcopy(original['tree']), 'slots': copy.deepcopy(original['slots']), 'header': ['original', 'green', 'red']}}
    for theme in READER.THEMES:
        for kind in READER.KINDS:
            for state in READER.STATES:
                ui, other = fixture_ui(theme, kind, state)
                case = {'theme': theme, 'kind': kind, 'state': state, 'id': ui['activeId'], 'otherId': other, 'origin': ORIGIN, 'epoch': 2, 'ui': ui, 'page': page(ui['activeId'], kind)}
                scene = {'pid': 100, 'webContentsId': 1, 'hwnd': '7', 'visible': True, 'focused': True,
                         'bounds': {'x': 0, 'y': 0, 'width': 800, 'height': 600}, 'contentBounds': {'x': 0, 'y': 0, 'width': 800, 'height': 600}, 'zoom': 1,
                         'ui': copy.deepcopy(ui), 'pages': [page('green', 'theme'), page('red', 'favicon')]}
                presentation = {'clock': 'node performance.now milliseconds', 'budgetMs': 5000, 'framesSource': 'renderer requestAnimationFrame after settled active tab', 'rendererFrames': [10, 26]}
                presentation.update({key: n*10 for n, key in enumerate(('startedAt', 'framesStartedAt', 'framesCompletedAt', 'nativeStartedAt', 'nativeCompletedAt', 'shellStartedAt', 'shellCompletedAt', 'finishedAt'))})
                presentation.update({key: copy.deepcopy(scene) for key in ('before', 'afterFrames', 'afterNative', 'afterShell')})
                raw = painted(ui)
                for key, suffix in [('native', 'native'), ('reference', 'shell')]:
                    name = 'write-site-accent-'+theme+'-'+kind+'-'+state+'-'+suffix+'.png'
                    (directory/name).write_bytes(raw)
                    row = {'name': name, 'size': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(), 'width': 800, 'height': 600,
                           'source': 'Windows desktopCapturer screen crop' if key == 'native' else 'owned shell capturePage after first native frame'}
                    row.update({'pid': 100, 'hwnd': '7', 'nativeCapture': native_capture(raw)} if key == 'native' else {'webContentsId': 1})
                    presentation[key] = row
                case['presentation'] = presentation
                point = {'x': 792, 'y': 592}
                selector = None
                if state == 'close-hover':
                    r = next(t for t in ui['tabs'] if t['active'])['close']['bounds']
                    point = {'x': r['x']+r['width']//2, 'y': r['y']+r['height']//2}
                    selector = '.tab-item[data-tab="'+ui['activeId']+'"] .tab-close'
                case['pointer'] = {'source': 'User32', 'pid': 100, 'selector': selector, 'bounds': scene['bounds'], 'zoom': 1, 'point': point, 'actual': point, 'native': {'postAccess': True, 'warpResult': 0}}
                case['_syntheticPNG'] = base64.b64encode(raw).decode()
                proof['cases'].append(case)
        ui, other = fixture_ui(theme, 'theme', 'idle')
        proof['returns'].append({'theme': theme, 'kind': 'theme', 'state': 'idle', 'id': 'green', 'otherId': other, 'origin': ORIGIN, 'ui': ui})
    proof['events'] = [{'id': 'green', 'webContentsId': 2, 'event': 'did-change-theme-color', 'value': '#20A559', 'url': ORIGIN+READER.ROUTES['theme'], 'at': 100},
                       {'id': 'green', 'webContentsId': 2, 'event': 'page-favicon-updated', 'value': [ORIGIN+READER.ROUTES['icon']], 'url': ORIGIN+READER.ROUTES['theme'], 'at': 101},
                       {'id': 'red', 'webContentsId': 3, 'event': 'page-favicon-updated', 'value': [ORIGIN+READER.ROUTES['icon']], 'url': ORIGIN+READER.ROUTES['favicon'], 'at': 102},
                       {'id': 'green', 'webContentsId': 2, 'event': 'did-change-theme-color', 'value': None, 'url': ORIGIN+READER.ROUTES['favicon'], 'at': 103}]
    ui, other = fixture_ui('glass', 'favicon', 'idle', ident='green', document_epoch=3)
    proof['sameOrigin'] = {'kind': 'favicon', 'state': 'idle', 'id': 'green', 'otherId': other, 'origin': ORIGIN,
                           'before': page('green', 'theme'), 'after': page('green', 'favicon', 3000), 'beforeEpoch': 2, 'eventStart': 3, 'eventEnd': 4, 'ui': ui}
    selectors = ['.tab-item[data-tab="original"] .tab-title']
    for theme in READER.THEMES:
        selectors += ['#temperature-button', '[data-tone-theme="'+theme+'"]', '.pane.active .page-slot', '.tab-item[data-tab="green"] .tab-title', '.tab-item[data-tab="red"] .tab-title', '.tab-item[data-tab="green"] .tab-title']
    proof['inputs'] = [{'source': 'User32', 'action': 'click', 'pid': 100, 'posted': True, 'selector': selector,
                        'events': [{'type': 'click', 'trusted': True, 'matches': True, 'selector': selector}]} for selector in selectors]
    script = '''const fs=require('node:fs'),path=require('node:path'),driver=process.argv[1],F=require(driver).fixtures;
const {decodePNG}=require(path.join(path.dirname(driver),'mouse-660-avatar-pixels.cjs'));
const proof=JSON.parse(fs.readFileSync(0,'utf8'));
for(const row of proof.cases){F.validateObservation(row.ui,row);const image=decodePNG(Buffer.from(row._syntheticPNG,'base64'));row.pixels=F.comparePixels({...row,native:image,reference:image});delete row._syntheticPNG;}
process.stdout.write(JSON.stringify(proof));'''
    result = subprocess.run(['node', '-e', script, str(ROOT/'desktop/mouse-665-windows-site-accent-smoke.cjs')], input=json.dumps(proof), text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
    return json.loads(result.stdout), report


class SiteAccent(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temporary = tempfile.TemporaryDirectory(prefix='mouse665-windows-site-accent-portable-')
        cls.directory = Path(cls.temporary.name)
        cls.proof, cls.report = full_fixture(cls.directory)

    @classmethod
    def tearDownClass(cls):
        cls.temporary.cleanup()

    def test_actual_producer_pixel_accounting_replays_in_independent_reader(self):
        self.assertEqual(len(READER.verify(self.proof, self.report, self.directory, ORIGIN+'/owned-profile')), 24)

    def test_glass_choice_with_unavailable_dwm_keeps_all_neutral_tab_checks(self):
        proof = copy.deepcopy(self.proof)
        for row in [*proof['cases'], *proof['returns'], proof['sameOrigin']]:
            if row['ui']['choice'] == 'glass':
                row['ui'].update(glassTop='false', glassBottom='false')
                if 'presentation' in row:
                    for phase in ('before', 'afterFrames', 'afterNative', 'afterShell'):
                        row['presentation'][phase]['ui'] = copy.deepcopy(row['ui'])
        fallback = dict(self.report, material=material_fixture(False))
        self.assertEqual(len(READER.verify(proof, fallback, self.directory, ORIGIN+'/owned-profile')), 24)
        with self.assertRaisesRegex(ValueError, 'DWM cascade'):
            READER.verify(proof, self.report, self.directory, ORIGIN+'/owned-profile')
        with self.assertRaisesRegex(ValueError, 'DWM cascade'):
            READER.verify(self.proof, fallback, self.directory, ORIGIN+'/owned-profile')
        for changes in ({'image': 'none'}, {'image': 'linear-gradient(white 75%, transparent calc(100% - 1px))'},
                        {'backgroundRGBA': [0, 0, 0, 255]}, {'surface': '#20A559'}):
            case = copy.deepcopy(proof['cases'][8])
            case['ui']['tabs'][0].update(changes)
            with self.assertRaises(ValueError):
                READER.validate_observation(case['ui'], case)

    def test_only_same_window_ordered_dwm_matrix_can_authorize_glass_or_fallback(self):
        scene = self.proof['cases'][0]['presentation']['before']
        for supported, restricted in ((True, False), (False, False), (True, True)):
            matrix = READER.material_matrix(dict(material=material_fixture(supported, restricted)), scene)
            for theme in ('light', 'dark'):
                self.assertEqual(matrix[theme, True], dict(top=supported and not restricted, bottom=supported and not restricted))
                self.assertEqual(matrix[theme, False], dict(top=False, bottom=False))
        for change in (lambda m: m.pop('before'), lambda m: m['after'].update(highContrast=True),
                       lambda m: m['cases'].pop(), lambda m: m['cases'].reverse(),
                       lambda m: m['cases'][0]['state'].update(failure='apply-failed'),
                       lambda m: m['cases'][1]['requested'].update(top=0),
                       lambda m: m['cases'][2]['state']['effective'].update(bottom=False),
                       lambda m: m['cases'][3]['observed'].update(windowHandle='0x8')):
            material = material_fixture()
            change(material)
            with self.assertRaises(ValueError):
                READER.material_matrix(dict(material=material), scene)
        for changes in (dict(pid=101), dict(windowHandle='0x8'), dict(backdropType=1),
                        dict(backdropSupported=False), dict(compositionHresult=-1)):
            material = material_fixture()
            case = material['cases'][0]
            case['observed'].update(changes)
            case['state']['native'].update(changes)
            with self.assertRaises(ValueError):
                READER.material_matrix(dict(material=material), scene)
        fallback = READER.material_matrix(dict(material=material_fixture(False)), scene)
        for changes in (dict(choice='dark'), dict(theme='light'), dict(glassTop='true'),
                        dict(glassBottom='true'), dict(glassTop=False)):
            ui = dict(choice='glass', theme='dark', glassTop='false', glassBottom='false')
            ui.update(changes)
            with self.assertRaises(ValueError):
                READER.verify_theme(ui, 'glass', fallback)

    def test_original_visible_header_setup_requires_native_click_and_unchanged_grid(self):
        mutations = [lambda p: p['headerSetup'].update(anchorId='green'),
                     lambda p: p['headerSetup']['after'].update(classic=''),
                     lambda p: p['headerSetup']['after']['header'].remove('green'),
                     lambda p: p['headerSetup']['after']['slots'].update(p1='green'),
                     lambda p: p['inputs'].pop(0), lambda p: p['inputs'][0].update(action='keydown'),
                     lambda p: p['inputs'][0].update(source='synthetic'),
                     lambda p: p['inputs'][0]['events'][0].update(trusted=False)]
        for change in mutations:
            altered = copy.deepcopy(self.proof)
            change(altered)
            with self.assertRaisesRegex(ValueError, 'setup|first trusted native click'):
                READER.verify(altered, self.report, self.directory, ORIGIN+'/owned-profile')

    def test_source_priority_ownership_stale_epoch_and_contrast_refusals(self):
        mutations = [lambda p: p.update(schema=True), lambda p: p['cases'][0]['ui']['models'][0].update(siteColorEpoch=True),
                     lambda p: p['cases'][0]['ui']['models'][0].update(siteColorPending=True),
                     lambda p: p['cases'][0]['ui']['models'][0].update(url='https://foreign.invalid/'),
                     lambda p: p['cases'][0]['ui']['tabs'][0].update(source='theme'),
                     lambda p: p['cases'][0]['ui']['tabs'][0].update(surface='#20A559'),
                     lambda p: p['cases'][0]['ui']['tabs'][0].update(image='none'),
                     lambda p: p['cases'][0]['ui']['tabs'][1].update(source='favicon'),
                     lambda p: p['cases'][0]['ui']['tabs'][0]['title'].update(rgba=[32, 165, 89, 255]),
                     lambda p: p['cases'][1]['ui']['tabs'][0]['close'].update(backgroundRGBA=[0, 0, 0, 255]),
                     lambda p: p['cases'][0]['presentation']['before'].update(webContentsId=True),
                     lambda p: p['cases'][0]['presentation'].update(shellStartedAt=1),
                     lambda p: p['cases'][0]['presentation']['native'].update(hwnd='8'),
                     lambda p: p['cases'][0]['pixels']['foreground']['regions'][0].update(minimumInk=1),
                     lambda p: p['sameOrigin']['after']['page'].update(timeOrigin=2000),
                     lambda p: p['sameOrigin'].update(eventStart=0),
                     lambda p: p['inputs'][0]['events'][0].update(trusted=False),
                     lambda p: p.update(cleanupError={'message': 'not restored'}),
                     lambda p: p['retainedAfter'][0].update(webContentsId=99), lambda p: p.update(eventsDropped=True)]
        for mutation in mutations:
            with self.subTest(mutation=mutation):
                value = copy.deepcopy(self.proof)
                mutation(value)
                with self.assertRaises((ValueError, KeyError, TypeError)):
                    READER.verify(value, self.report, self.directory, ORIGIN+'/owned-profile')

    def test_changed_first_native_pixels_refused_even_with_updated_identity(self):
        proof = copy.deepcopy(self.proof)
        image = proof['cases'][0]['presentation']['native']
        target = self.directory/image['name']
        original = target.read_bytes()
        try:
            decoded = READER.png.decode_png(original)
            p = proof['cases'][0]['pixels']['samples']['native'][0]['point']
            data = bytearray(decoded['data'])
            at = (p['y']*decoded['width']+p['x'])*4
            data[at:at+4] = bytes([230, 230, 230, 255])
            changed = encode(decoded['width'], decoded['height'], data)
            target.write_bytes(changed)
            image.update(size=len(changed), sha256=hashlib.sha256(changed).hexdigest())
            with self.assertRaisesRegex(ValueError, 'site color'):
                READER.verify(proof, self.report, self.directory, ORIGIN+'/owned-profile')
        finally:
            target.write_bytes(original)

    def test_exact_loopback_routes_and_additive_capture_names(self):
        green = READER.fixture_response(READER.ROUTES['theme'])[1]
        red = READER.fixture_response(READER.ROUTES['favicon'])[1]
        self.assertIn(b'<meta name="theme-color" content="#20a559">', green)
        self.assertNotIn(b'name="theme-color"', red)
        self.assertIn(b'href="/site-accent-red.png"', green)
        self.assertIn(b'href="/site-accent-red.png"', red)
        icon = READER.png.decode_png(READER.fixture_response(READER.ROUTES['icon'])[1])
        self.assertEqual((icon['width'], icon['height']), (24, 24))
        self.assertEqual(bytes(icon['data']), bytes([188, 55, 55, 255])*24*24)
        self.assertIsNone(READER.fixture_response('/owned-profile'))
        self.assertEqual(len(READER.fixed_names()), 48)
        extra = self.directory/'write-site-accent-light-theme-foreign-native.png'
        try:
            extra.write_bytes(b'controlled unexpected file; not native evidence')
            with self.assertRaisesRegex(ValueError, 'unexpected or missing'):
                READER.verify(self.proof, self.report, self.directory, ORIGIN+'/owned-profile')
        finally:
            extra.unlink()

    def test_windows_provenance_rejects_foreign_hwnd_repaint_focus_occlusion_and_legacy_input(self):
        mutations = [lambda p: p['cases'][0]['presentation']['native']['nativeCapture'].update(hwnd='8'),
                     lambda p: p['cases'][0]['presentation']['native']['nativeCapture'].update(backend='PrintWindow'),
                     lambda p: p['cases'][0]['presentation']['native']['nativeCapture']['before']['state'].update(foreground='8'),
                     lambda p: p['cases'][0]['presentation']['native']['nativeCapture']['after']['state'].update(cloaked=True),
                     lambda p: p['cases'][0]['presentation']['native']['nativeCapture']['after']['zOrder'].update(overlapping=1),
                     lambda p: p['cases'][0]['presentation']['native']['nativeCapture'].update(elapsedMs=3501),
                     lambda p: p['cases'][0]['pointer'].update(source='CGEvent'),
                     lambda p: p['inputs'][0].update(source='CGEvent')]
        for mutation in mutations:
            with self.subTest(mutation=mutation):
                proof = copy.deepcopy(self.proof)
                mutation(proof)
                with self.assertRaises(ValueError):
                    READER.verify(proof, self.report, self.directory, ORIGIN+'/owned-profile')
        with self.assertRaisesRegex(ValueError, 'original HTTP origin'):
            READER.verify(self.proof, self.report, self.directory, 'http://127.0.0.1:8124/owned-profile')


if __name__ == '__main__':
    unittest.main()
