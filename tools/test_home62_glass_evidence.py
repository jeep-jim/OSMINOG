"""Refuse native glass claims without measured pixels, geometry and exact scope."""
import copy
import hashlib
import struct
import importlib.util
from pathlib import Path
import unittest
import zlib
import contextlib
import io
import json
import tempfile
from types import SimpleNamespace
from unittest import mock

spec = importlib.util.spec_from_file_location('home62_native', Path(__file__).with_name('mouse662-android-native.py'))
native = importlib.util.module_from_spec(spec)
spec.loader.exec_module(native)

def system_bars(index):
    return dict(statusDarkIcons=True, navigationDarkIcons=True, topLuminance=.95, bottomLuminance=.96,
                framesBefore=index * 2, frames=index * 2 + 1, samples=1024, maxSamplePixels=1024)


def page_backdrop(width, height, tone):
    status = [0, 0, width, height // 20]
    navigation = [0, height - height // 12, width, height]
    argb, lum = (-1, 1.0) if tone == 'light' else (-16777216, 0.0)
    points = lambda bounds: [dict(y=bounds[1] + (bounds[3] - bounds[1]) * (2 * i + 1) // 16, argb=argb) for i in range(8)]
    return dict(statusBounds=status, navigationBounds=navigation, x=width-4,
                topSamples=points(status), bottomSamples=points(navigation), topLuminance=lum, bottomLuminance=lum)


def contrast_fixture_row(theme, tone, index=2, width=480, height=800):
    backdrop = page_backdrop(width, height, tone); status = backdrop['statusBounds']; nav = backdrop['navigationBounds']
    definitions = [
        ('status-clock', 'com.android.systemui:id/clock', [8, 4, 80, status[3] - 4]),
        ('status-icons', 'com.android.systemui:id/system_icons', [width - 100, 4, width - 8, status[3] - 4]),
        ('navigation-back', 'com.android.launcher3:id/back', [width // 4 - 16, nav[1] + 8, width // 4 + 16, height - 8]),
        ('navigation-home', 'com.android.launcher3:id/home', [width // 2 - 16, nav[1] + 8, width // 2 + 16, height - 8]),
        ('navigation-recents', 'com.android.launcher3:id/recent_apps', [width * 3 // 4 - 16, nav[1] + 8, width * 3 // 4 + 16, height - 8]),
    ]
    glyphs = []
    for role, resource, bounds in definitions:
        area = (bounds[2] - bounds[0]) * (bounds[3] - bounds[1])
        glyphs.append(dict(role=role, resourceId=resource, bounds=bounds, sampledPixels=area, inkPixels=16, backgroundPixels=area - 16))
    return dict(theme=theme, pageTone=tone, pageUrl='http://127.0.0.1:12345/contrast/' + tone,
                frameCommitted=True, pageBounds=[0, 0, width, height], screenshot=f'home62-contrast-{theme}-{tone}.png',
                systemBars=dict(system_bars(index), statusDarkIcons=tone == 'light', navigationDarkIcons=tone == 'light',
                                topLuminance=1.0 if tone == 'light' else 0.0, bottomLuminance=1.0 if tone == 'light' else 0.0),
                pageBackdrop=backdrop, systemBarPixels=dict(statusBounds=status, navigationBounds=nav,
                    backgroundArgb=-1 if tone == 'light' else -16777216, hierarchy=f'home62-contrast-{theme}-{tone}.xml', glyphs=glyphs))


def add_contrast_fixtures(value):
    width, height = value['themes'][0]['pageBounds'][2:]
    value['pageContrastProof'] = [contrast_fixture_row(theme, tone, index + 2, width, height)
                                 for index, (theme, tone) in enumerate((('light', 'dark'), ('light', 'light'), ('dark', 'dark'), ('dark', 'light')))]
    return value


def fixture_rgb_png(width, height, pixels):
    def chunk(kind, payload):
        return struct.pack('>I', len(payload)) + kind + payload + struct.pack('>I', zlib.crc32(kind + payload))
    rows = b''.join(b'\0' + pixels[y * width * 3:(y + 1) * width * 3] for y in range(height))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)) + \
        chunk(b'IDAT', zlib.compress(rows, 0)) + chunk(b'IEND', b'')


def solid_fixture_png(width, height, tone):
    rgb = bytes((255, 255, 255) if tone == 'light' else (0, 0, 0))
    return fixture_rgb_png(width, height, rgb * (width * height))


def controlled_fixture_pixels(row, *, missing_ink=False, opaque_plate=False):
    """Explicit synthetic glyph rectangles, never an alleged device screenshot."""
    width, height = row['pageBounds'][2:]
    background = bytes((255, 255, 255) if row['pageTone'] == 'light' else (0, 0, 0))
    ink = bytes((0, 0, 0) if row['pageTone'] == 'light' else (255, 255, 255))
    pixels = bytearray(background * (width * height))
    xml_nodes = []
    for glyph in row['systemBarPixels']['glyphs']:
        left, top, right, bottom = glyph['bounds']
        if opaque_plate:
            for y in range(top, bottom):
                for x in range(left, right):
                    offset = (y * width + x) * 3; pixels[offset:offset+3] = b'\x80\x80\x80'
        if not missing_ink:
            for y in range(top + 2, top + 6):
                for x in range(left + 2, left + 6):
                    offset = (y * width + x) * 3; pixels[offset:offset+3] = ink
        resource = glyph['resourceId']
        xml_nodes.append(f'<node package="{resource.split(":")[0]}" resource-id="{resource}" visible-to-user="true" bounds="[{left},{top}][{right},{bottom}]"/>')
    xml = ('<hierarchy rotation="0">' + ''.join(xml_nodes) + '</hierarchy>').encode()
    return fixture_rgb_png(width, height, pixels), xml


def compositor_metadata(row):
    width, height = row['pageBounds'][2:]
    address = row['addressBounds']
    bounds = [width // 6, address[1] + 8, width * 5 // 6, address[3] - 8]
    top, fade = height // 30, 32
    document = [0, top, width, address[1] - fade]
    surface = document[:]
    value = dict(frameCommitted=True, screenshot='home62-page-' + row['theme'] + '.png', referenceY=height // 3,
                 pageBands=[dict(y=y, samples=10, matched=10, ratio=1.0) for y in (height * 70 // 100, height * 82 // 100, document[3] - 8)],
                 glassBounds=bounds, glassSampleY=bounds[1] + (bounds[3] - bounds[1]) // 8,
                 glassSamples=[dict(x=width * 35 // 100, argb=-32768), dict(x=width * 65 // 100, argb=-8355585)],
                 surface=dict(viewBounds=surface,globalVisibleBounds=surface,rootBounds=row['pageBounds'],holderFrame=[0,0,width,document[3]-top]),
                 documentBounds=document,
                 browserInsets=dict(top=top,left=0,right=0,bottom=height-address[1]+fade,systemTop=top,systemLeft=0,systemRight=0,fade=fade),
                 edgeProof=dict(fadePx=fade,clearY=document[3]-8,topY=max(1,top//8),edgeY=(height+address[3])//2,
                                sampleLeft=width*10//100,sampleRight=width*22//100,fixturePaletteVerified=True,
                                clearRoughness=20.,edgeRoughness=1.,topRoughness=1.,edgeFrames=1,maxSamplePixels=90000,passed=True),
                 ime=dict(visible=False, bottom=0), viewport=dict(innerWidth=width, innerHeight=document[3]-top,
                 clientWidth=width, clientHeight=document[3]-top, bodyHeight=140, scrollHeight=document[3]-top,
                 visualHeight=document[3]-top, devicePixelRatio=1, scrollY=0))
    value['surface']['clipBounds'] = None
    return value


def add_compositor_metadata(value):
    for index,row in enumerate(value['themes']):
        row['compositorProof'] = compositor_metadata(row)
        row['systemBars'] = dict(system_bars(index),statusDarkIcons=False,navigationDarkIcons=False,topLuminance=.14,bottomLuminance=.14)
    value['homeSystemBarsRestored'] = dict(theme='dark',statusDarkIcons=False,navigationDarkIcons=False,samplesBefore=12,samplesAfter=12)
    return add_contrast_fixtures(value)


def synthetic_page(row, *, black_bottom=False, solid_capsule=False, sharp_capsule=False):
    """Small explicit unit fixture, never an alleged device capture."""
    width, height = row['pageBounds'][2:]
    red, blue = (255, 17, 17), (17, 17, 255)
    line = [red if (width * 25 <= x * 100 < width * 45) else
            blue if (width * 55 <= x * 100 < width * 75) else
            red if (x // 8) % 2 == 0 else blue for x in range(width)]
    blurred = line
    if not sharp_capsule:
        for _ in range(3):
            blurred = [tuple(sum(blurred[min(width - 1, max(0, x + d))][channel] for d in range(-7, 8)) // 15
                             for channel in range(3)) for x in range(width)]
    alpha, tint = (.46, (255, 255, 255)) if row['theme'] == 'light' else (.48, (41, 40, 47))
    glass = [tuple(round(value * (1 - alpha) + tint[channel] * alpha) for channel, value in enumerate(rgb)) for rgb in blurred]
    if solid_capsule:
        glass = [(194, 126, 186)] * width
    bounds = row['compositorProof']['glassBounds']
    scanlines = []
    samples = None
    for y in range(height):
        current = [(0, 0, 0)] * width if black_bottom and y >= height * 5 // 8 else list(line)
        if y < row['compositorProof']['browserInsets']['top'] or y >= row['compositorProof']['documentBounds'][3]:
            current = list(blurred)
        if bounds[1] <= y < bounds[3]:
            current[bounds[0]:bounds[2]] = glass[bounds[0]:bounds[2]]
        if y == row['compositorProof']['glassSampleY']:
            samples = [dict(x=x, argb=(0xff000000 | current[x][0] << 16 | current[x][1] << 8 | current[x][2]) - 2**32)
                       for x in (width * 35 // 100, width * 65 // 100)]
        scanlines.append(b'\0' + bytes(channel for rgb in current for channel in rgb))
    row['compositorProof']['glassSamples'] = samples
    edge = row['compositorProof']['edgeProof']
    def roughness(y):
        values = scanlines[y][1:]
        left,right = edge['sampleLeft'],edge['sampleRight']
        return sum(abs(values[x*3+c]-values[(x-1)*3+c]) for x in range(left+1,right) for c in range(3))/((right-left-1)*3)
    edge.update(clearRoughness=roughness(edge['clearY']),topRoughness=roughness(edge['topY']),edgeRoughness=roughness(edge['edgeY']))
    def chunk(kind, payload):
        return struct.pack('>I', len(payload)) + kind + payload + struct.pack('>I', zlib.crc32(kind + payload))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)) + \
        chunk(b'IDAT', zlib.compress(b''.join(scanlines), 0)) + chunk(b'IEND', b'')


def small_page_proof(theme='light'):
    row = proof()['themes'][0]
    row.update(theme=theme, pageBounds=[0, 0, 480, 800], addressBounds=[0, 700, 480, 770], drawerBounds=[0, 100, 480, 770])
    row['compositorProof'] = compositor_metadata(row)
    row['systemBars'] = dict(system_bars(0 if theme == 'light' else 1),statusDarkIcons=False,navigationDarkIcons=False,topLuminance=.14,bottomLuminance=.14)
    return row


def favicon_payloads():
    # Valid tiny ICO/ARGB contract fixtures. They are not native screenshots.
    pixels = b'\xff\x80\x20\x40' * (16 * 16)
    dib = struct.pack('<IiiHHIIiiII', 40, 16, 32, 1, 32, 0, 16 * 16 * 4, 0, 0, 0, 0)
    dib += b'\x40\x20\x80\xff' * (16 * 16) + b'\0' * (4 * 16)
    ico = struct.pack('<HHHBBBBHHII', 0, 1, 1, 16, 16, 0, 0, 1, 32, len(dib), 22) + dib
    return {native.FAVICON_FILES[0]: ico, native.FAVICON_FILES[1]: pixels}

def favicon_proof():
    files = favicon_payloads()
    row = dict(currentUrl=native.HTTPS_PAGE, securePage=True, frameCommitted=True, pageBounds=[0,0,480,800],
               faviconBounds=[32,704,72,744], drawnSizePx=32, sampledPixels=128, matchedPixels=120, matchRatio=120/128)
    return dict(pageUrl=native.HTTPS_PAGE,currentUrl=native.HTTPS_PAGE,iconUrl=native.HTTPS_ICON,httpStatus=200,mime='image/x-icon',
                networkBytes=len(files[native.FAVICON_FILES[0]]),networkSha256=hashlib.sha256(files[native.FAVICON_FILES[0]]).hexdigest(),
                bitmapWidth=16,bitmapHeight=16,bitmapPixelsSha256=hashlib.sha256(files[native.FAVICON_FILES[1]]).hexdigest(),
                bitmapMatchesNetworkIcon=True,securePage=True,redirectsFollowed=False,
                observations=[dict(row,theme=theme,screenshot=f'home62-favicon-{theme}.png',systemBars=system_bars(index),pageBackdrop=page_backdrop(480,800,'light'))
                              for index,theme in enumerate(('light','dark'))])

def proof():
    row=dict(pageBounds=[0,0,1080,2400],addressBounds=[32,2100,1048,2240],drawerBounds=[0,700,1080,2400],
             roomWindows=2,accountWindows=3,frames=5,framesBeforeTheme=0,samplePixels=60000,maxSamplePixels=73728,
             sourceRoughness=32.0,blurredRoughness=4.0)
    row.update(pageUrl='http://127.0.0.1:12345/glass',iconKind='fallback',httpIconUnavailable=True)
    for key in ('pageEdgeBackdropFromSurface','documentSafeAreas','systemBarsTransparent','homeMenuHidden','tvPageControlsAbsent','addressIconVisible',
                'roomCountMatches','drawerOpensUpward','blurPixelsVerified'):row[key]=True
    value=dict(schema='mouse-home62-glass/v1',fixture=True,physicalPhoneVerified=False,passed=True,
               themes=[dict(row,theme='light'),dict(row,theme='dark',frames=10,framesBeforeTheme=5)],searchProviderCount=12,passwordDialogFlags=8192,
               httpsFaviconProof=favicon_proof())
    for key in ('passwordEyeVerified','passwordMaskedOnBackground','passwordWindowSecure','passwordDialogSecure','searchCatalogVerified','portComponentsAbsent'):value[key]=True
    return add_compositor_metadata(value)
class GlassEvidence(unittest.TestCase):
    def test_complete_measured_both_theme_fixture(self):
        native.verify_glass_proof(proof())

    def test_boolean_claim_cannot_replace_actual_blur_measurements(self):
        for key, value in [('sourceRoughness', float('nan')), ('sourceRoughness', True),
                           ('sourceRoughness', 0), ('blurredRoughness', float('inf')),
                           ('blurredRoughness', 12), ('blurredRoughness', -1),
                           ('frames', 0), ('framesBeforeTheme', 5), ('framesBeforeTheme', True), ('samplePixels', 0), ('maxSamplePixels', 73729)]:
            data = proof(); data['themes'][0][key] = value
            with self.subTest(key=key, value=value), self.assertRaises(AssertionError):
                native.verify_glass_proof(data)

    def test_cropped_page_wrong_room_count_and_drawer_are_refused(self):
        for key, value in [('pageBounds', [0, 140, 1080, 2400]),
                           ('pageBounds', [0, 0, 1080, 2100]), ('drawerBounds', [0, 2200, 1080, 2400]),
                           ('accountWindows', 2), ('roomWindows', 0), ('roomWindows', True)]:
            data = proof(); data['themes'][0][key] = value
            with self.subTest(key=key), self.assertRaises(AssertionError):
                native.verify_glass_proof(data)

    def test_theme_scope_password_and_search_cannot_be_omitted(self):
        data = proof(); data['themes'].pop()
        with self.assertRaises(AssertionError): native.verify_glass_proof(data)
        for key, value in [('physicalPhoneVerified', True), ('searchProviderCount', 11),
                           ('passwordMaskedOnBackground', False), ('passwordWindowSecure', False), ('passwordDialogSecure', False), ('passwordDialogFlags', 0)]:
            data = proof(); data[key] = value
            with self.subTest(key=key), self.assertRaises(AssertionError): native.verify_glass_proof(data)

    def test_http_fallback_cannot_claim_a_loaded_favicon_or_remote_fixture(self):
        for key,value in [('addressFaviconVisible',True),('addressIconVisible',False),('httpIconUnavailable',False),
                          ('iconKind','bitmap'),('pageUrl','https://127.0.0.1:12345/glass'),('pageUrl','http://example.com:12345/glass')]:
            p=proof();p['themes'][0][key]=value
            with self.subTest(key=key),self.assertRaises(AssertionError):native.verify_glass_proof(p)
    def test_https_favicon_requires_original_tls_origin_and_actual_network_bitmap(self):
        for key,value in [('securePage',False),('redirectsFollowed',True),('bitmapMatchesNetworkIcon',False),
                          ('pageUrl','http://www.google.com/robots.txt'),('currentUrl','https://example.com/'),
                          ('iconUrl','https://example.com/favicon.ico'),('httpStatus',302),('networkBytes',262145),
                          ('networkSha256','0'),('bitmapPixelsSha256',None),('bitmapWidth',0),('mime','text/html')]:
            p=proof();p['httpsFaviconProof'][key]=value
            with self.subTest(key=key),self.assertRaises(AssertionError):native.verify_glass_proof(p)
    def test_favicon_native_pixels_both_themes_and_geometry_cannot_be_replaced_with_flags(self):
        p=proof();p['httpsFaviconProof']['observations'].pop()
        with self.assertRaises(AssertionError):native.verify_glass_proof(p)
        for key,value in [('securePage',False),('frameCommitted',False),('faviconBounds',[0,0,481,20]),('drawnSizePx',41),('sampledPixels',0),
                          ('sampledPixels',True),('matchedPixels',129),('matchRatio',float('nan')),('matchRatio',.7),('matchRatio',1.0),
                          ('screenshot','home62-page-light.png')]:
            p=proof();p['httpsFaviconProof']['observations'][0][key]=value
            with self.subTest(key=key),self.assertRaises(AssertionError):native.verify_glass_proof(p)
    def test_favicon_archived_network_and_argb_bytes_must_match_observed_digests(self):
        payloads=favicon_payloads();p=proof()
        self.assertEqual(len(native.verify_favicon_files(p,payloads.__getitem__)),2)
        for name in native.FAVICON_FILES:
            damaged=dict(payloads);damaged[name]+=b'changed'
            with self.subTest(name=name),self.assertRaises(AssertionError):native.verify_favicon_files(p,damaged.__getitem__)

C=native
ERROR=AssertionError
VALIDATE=native.verify_glass_proof

class CompositorRefusals(unittest.TestCase):
    def test_actual_final_png_bands_spatial_capsule_and_blur(self):
        for theme in ('light', 'dark'):
            row = small_page_proof(theme); data = synthetic_page(row)
            with self.subTest(theme=theme):
                measured = C.verify_compositor_image(row, data)
                self.assertEqual([b['matched'] for b in measured['pageBands']], [10, 10, 10])
                self.assertLess(measured['glassAdjacentRgbMean'], measured['referenceAdjacentRgbMean'] * .35)

    def test_black_former_ime_region_fails_despite_full_geometry_and_fresh_metrics(self):
        row = small_page_proof(); data = synthetic_page(row, black_bottom=True)
        # A plausible sampler receipt cannot conceal black pixels in the final display.
        row['compositorProof']['edgeProof'].update(clearRoughness=20., edgeRoughness=1., topRoughness=1.)
        with self.assertRaisesRegex(ERROR, 'Actual page pixels stop'):
            C.verify_compositor_image(row, data)

    def test_solid_fill_and_unblurred_tinted_stripes_are_both_refused(self):
        for option in ('solid_capsule', 'sharp_capsule'):
            row = small_page_proof(); data = synthetic_page(row, **{option: True})
            with self.subTest(option=option), self.assertRaises(ERROR):
                C.verify_compositor_image(row, data)

    def test_raw_counts_argb_and_crc_cannot_be_replaced_with_pass_flags(self):
        row = small_page_proof(); data = synthetic_page(row)
        bad = copy.deepcopy(row); bad['compositorProof']['pageBands'][0].update(matched=9, ratio=.9)
        with self.assertRaisesRegex(ERROR, 'Reported page counts'):
            C.verify_compositor_image(bad, data)
        bad = copy.deepcopy(row); bad['compositorProof']['glassSamples'][0]['argb'] -= 1
        with self.assertRaisesRegex(ERROR, 'Reported capsule pixels'):
            C.verify_compositor_image(bad, data)
        damaged = bytearray(data); damaged[-1] ^= 1
        with self.assertRaisesRegex(ERROR, 'PNG CRC'):
            C.verify_compositor_image(row, bytes(damaged))

    def test_owned_surface_viewport_ime_and_capsule_sampling_cannot_be_substituted(self):
        row = small_page_proof()
        changes = [('frameCommitted', False), ('referenceY', 0), ('glassSampleY', 1),
                   ('glassBounds', [0, 0, 480, 30]), ('screenshot', 'unrelated.png')]
        for key, value in changes:
            bad = copy.deepcopy(row); bad['compositorProof'][key] = value
            with self.subTest(key=key), self.assertRaises(ERROR): C.validate_compositor_metadata(bad)
        for group, key, value in [('surface', 'holderFrame', [0, 0, 480, 500]),
                                   ('surface', 'clipBounds', [0, 0, 480, 500]),
                                   ('ime', 'visible', True), ('ime', 'bottom', 301),
                                   ('viewport', 'innerHeight', 500), ('viewport', 'visualHeight', 500),
                                   ('viewport', 'devicePixelRatio', float('nan'))]:
            bad = copy.deepcopy(row); bad['compositorProof'][group][key] = value
            with self.subTest(group=group,key=key), self.assertRaises(ERROR): C.validate_compositor_metadata(bad)

    def test_full_surface_behind_permanent_chrome_cannot_pass_with_a_correct_document_claim(self):
        row = small_page_proof()
        value = row['compositorProof']; page = row['pageBounds']
        for key in ('viewBounds', 'globalVisibleBounds'):
            value['surface'][key] = [value['browserInsets']['left'], value['browserInsets']['top'],
                                     page[2] - value['browserInsets']['right'], page[3]]
        value['surface']['holderFrame'] = [0, 0, page[2], page[3] - value['browserInsets']['top']]
        with self.assertRaisesRegex(ERROR, 'surface/holder'):
            C.validate_compositor_metadata(row)

    def test_document_must_equal_the_physical_clear_surface_without_double_inset(self):
        row = small_page_proof()
        row['compositorProof']['documentBounds'][3] -= row['compositorProof']['browserInsets']['bottom']
        with self.assertRaisesRegex(ERROR, 'visible document'):
            C.validate_compositor_metadata(row)

    def test_system_bar_contrast_uses_fresh_bounded_website_samples(self):
        C.validate_system_bar_observation(system_bars(0), 0)
        for key, value in [('statusDarkIcons', False), ('navigationDarkIcons', False),
                           ('topLuminance', .2), ('bottomLuminance', float('nan')),
                           ('framesBefore', 1), ('frames', 0), ('samples', True), ('maxSamplePixels', 1025)]:
            value0 = system_bars(0); value0[key] = value
            with self.subTest(key=key), self.assertRaises(ERROR): C.validate_system_bar_observation(value0, 0)
        dark = dict(system_bars(0), statusDarkIcons=False, navigationDarkIcons=False, topLuminance=.14, bottomLuminance=.14)
        C.validate_system_bar_observation(dark, 0, expected_dark=False)
        dark['topLuminance'] = .8
        with self.assertRaises(ERROR): C.validate_system_bar_observation(dark, 0, expected_dark=False)

    def test_home_return_must_restore_appearance_and_stop_page_sampling(self):
        for key, value in [('theme', 'light'), ('statusDarkIcons', True), ('navigationDarkIcons', True),
                           ('samplesBefore', 0), ('samplesAfter', 13)]:
            value0 = proof(); value0['homeSystemBarsRestored'][key] = value
            with self.subTest(key=key), self.assertRaises(ERROR): VALIDATE(value0)


class GlassFailStop(unittest.TestCase):
    def test_actual_orchestrator_stops_early_but_archives_a_failed_receipt(self):
        with tempfile.TemporaryDirectory() as temporary:
            folder=Path(temporary);apks=folder/'apks';apks.mkdir();output=folder/'output'
            (apks/'app-debug.apk').write_bytes(b'explicit unit APK placeholder')
            (apks/'app-debug-androidTest.apk').write_bytes(b'explicit unit instrumentation placeholder')
            commands=[];classes=[]
            environment=mock.Mock()
            environment.stop.return_value={'errors':[]}
            environment_class=mock.Mock(return_value=environment)
            def observed_command(*args,**kwargs):
                commands.append(args)
                value=''
                if args[-1:] == ('ro.kernel.qemu',):value='1\n'
                elif args[-1:] == ('ro.build.version.sdk',):value='36\n'
                elif 'start' in args:value='Status: ok\n'
                return SimpleNamespace(stdout=value,returncode=0)
            def observed_group(output,package,class_name,file_name,expected,minimum=False):
                classes.append(class_name)
                if class_name.endswith('HomeGlassNativeTest'):raise AssertionError('actual compositor fixture failure')
                return expected
            with mock.patch('sys.argv',['native','--apks',str(apks),'--output',str(output)]), \
                 mock.patch.object(native,'prepare_emulator'),mock.patch.object(native,'command',side_effect=observed_command), \
                 mock.patch.object(native,'instrument_group',side_effect=observed_group), \
                 mock.patch.object(native,'native_environment_helper',return_value=SimpleNamespace(NativeEnvironmentCapture=environment_class)), \
                 mock.patch.object(native.subprocess,'run',return_value=SimpleNamespace(stdout=b'\x89PNG\r\n\x1a\nfixture',returncode=0)), \
                 mock.patch.object(native.subprocess,'Popen',side_effect=AssertionError('Unit orchestrator cannot start external processes')), \
                 contextlib.redirect_stdout(io.StringIO()),self.assertRaisesRegex(AssertionError,'before remaining required groups'):
                native.main()
            environment_class.assert_called_once_with(output/'environment',serial='emulator-5554')
            environment.start.assert_called_once_with()
            environment.stop.assert_called_once_with()
            self.assertEqual([name.rsplit('.',1)[-1] for name in classes],['HomeWelcomeNativeTest','HomeAvatarNativeTest','HomeGlassNativeTest'])
            receipt=json.loads((output/'receipt.json').read_text())
            self.assertIs(receipt['passed'],False);self.assertEqual(receipt['failedStages'],['glass'])
            self.assertNotIn('actualSettingsUpdateVerified',receipt)
            self.assertTrue((output/'glass-failure.txt').is_file())
            self.assertTrue((output/'final-window.xml').is_file())
            self.assertTrue(any(args[:2]==('adb','pull') for args in commands))
            self.assertTrue(any(args[:3]==('adb','shell','dumpsys') for args in commands))

class ControlledContrastRefusals(unittest.TestCase):
    def test_both_real_pixel_tones_in_both_app_themes_and_native_glyph_ownership(self):
        value = proof()
        VALIDATE(value)
        for index, (theme, tone) in enumerate((('light', 'dark'), ('light', 'light'), ('dark', 'dark'), ('dark', 'light'))):
            row = contrast_fixture_row(theme, tone, index + 2)
            png, xml = controlled_fixture_pixels(row)
            with self.subTest(theme=theme, tone=tone):
                measured = C.verify_controlled_contrast_image(row, png, xml)
                self.assertEqual([glyph['inkPixels'] for glyph in measured['glyphs']], [16] * 5)
                self.assertEqual(measured['hierarchySha256'], hashlib.sha256(xml).hexdigest())

    def test_https_palette_follows_actual_pixels_independently_of_app_theme(self):
        for theme in ('light', 'dark'):
            for tone in ('light', 'dark'):
                value = proof()
                target = value['httpsFaviconProof']['observations'][0 if theme == 'light' else 1]
                target['pageBackdrop'] = page_backdrop(480, 800, tone)
                target['systemBars'].update(statusDarkIcons=tone == 'light', navigationDarkIcons=tone == 'light',
                                            topLuminance=1.0 if tone == 'light' else 0.0, bottomLuminance=1.0 if tone == 'light' else 0.0)
                with self.subTest(theme=theme, tone=tone):
                    VALIDATE(value)
                    actual = C.verify_page_backdrop_image(target, solid_fixture_png(480, 800, tone))
                    self.assertEqual(actual['bottomLuminance'], 1.0 if tone == 'light' else 0.0)
                    target['systemBars']['navigationDarkIcons'] = tone != 'light'
                    with self.assertRaises(ERROR): VALIDATE(value)

    def test_every_controlled_case_requires_exact_owned_page_and_fresh_observations(self):
        mutations = [
            lambda p:p['pageContrastProof'].pop(),
            lambda p:p['pageContrastProof'].reverse(),
            lambda p:p['pageContrastProof'][0].update(pageUrl='http://example.com:12345/contrast/dark'),
            lambda p:p['pageContrastProof'][0].update(pageUrl='http://127.0.0.1:12346/contrast/dark'),
            lambda p:p['pageContrastProof'][0].update(frameCommitted=False),
            lambda p:p['pageContrastProof'][0].update(pageBounds=[0,0,1080,2100]),
            lambda p:p['pageContrastProof'][0].update(screenshot='home62-page-light.png'),
            lambda p:p['pageContrastProof'][0]['systemBars'].update(framesBefore=0),
            lambda p:p['pageContrastProof'][1]['systemBars'].update(frames=5),
            lambda p:p['pageContrastProof'][0]['systemBars'].update(maxSamplePixels=1025),
            lambda p:p['homeSystemBarsRestored'].update(samplesBefore=10,samplesAfter=10),
        ]
        for index, mutate in enumerate(mutations):
            value = proof(); mutate(value)
            with self.subTest(mutation=index), self.assertRaises(ERROR): VALIDATE(value)

    def test_requested_flags_cannot_replace_visible_system_ink_or_transparent_background(self):
        for option in ('missing_ink', 'opaque_plate'):
            row = contrast_fixture_row('dark', 'dark'); png, xml = controlled_fixture_pixels(row, **{option: True})
            with self.subTest(option=option), self.assertRaises(ERROR):
                C.verify_controlled_contrast_image(row, png, xml)

    def test_glyph_rectangles_must_match_unique_visible_original_native_nodes(self):
        row = contrast_fixture_row('light', 'light'); png, xml = controlled_fixture_pixels(row)
        variants = [
            xml.replace(b'visible-to-user="true"', b'visible-to-user="false"', 1),
            xml.replace(b'package="com.android.systemui"', b'package="black.mouse.home"', 1),
            xml.replace(b'bounds="[8,4]', b'bounds="[9,4]', 1),
            xml.replace(b'com.android.systemui:id/clock', b'black.mouse.home:id/clock', 1),
            xml.replace(b'</hierarchy>', xml[xml.index(b'<node'):xml.index(b'/>')+2] + b'</hierarchy>'),
            b'<!DOCTYPE hierarchy><hierarchy/>',
            b' ' * (256 * 1024 + 1),
        ]
        for index, changed in enumerate(variants):
            with self.subTest(mutation=index), self.assertRaises(ERROR):
                C.verify_controlled_contrast_image(row, png, changed)

    def test_declared_counts_and_backdrop_samples_are_independently_recomputed(self):
        row = contrast_fixture_row('light', 'light'); png, xml = controlled_fixture_pixels(row)
        changes = [
            lambda r:r['systemBarPixels']['glyphs'][0].update(inkPixels=17),
            lambda r:r['systemBarPixels']['glyphs'][0].update(backgroundPixels=r['systemBarPixels']['glyphs'][0]['backgroundPixels']-1),
            lambda r:r['systemBarPixels']['glyphs'][0].update(bounds=[0,0,100,100]),
            lambda r:r['systemBarPixels']['glyphs'][0].update(sampledPixels=True),
            lambda r:r['systemBarPixels'].update(hierarchy='unrelated.xml'),
            lambda r:r['pageBackdrop'].update(x=470),
            lambda r:r['pageBackdrop']['topSamples'][0].update(y=1),
            lambda r:r['pageBackdrop'].update(topLuminance=float('nan')),
        ]
        for index, mutate in enumerate(changes):
            changed = copy.deepcopy(row); mutate(changed)
            with self.subTest(mutation=index), self.assertRaises(ERROR):
                C.verify_controlled_contrast_image(changed, png, xml)
        changed = copy.deepcopy(row)
        changed['pageBackdrop']['topSamples'][0]['argb'] = -2
        with self.assertRaises(ERROR): C.verify_controlled_contrast_image(changed, png, xml)

    def test_dark_google_rgb_uses_linear_srgb_median_and_per_edge_contrast(self):
        self.assertAlmostEqual(C.contrast_luminance((28,27,34)), .011462354939643739, places=12)
        row = contrast_fixture_row('dark', 'light')
        row['pageBackdrop']['bottomSamples'] = page_backdrop(480,800,'dark')['bottomSamples']
        row['pageBackdrop']['bottomLuminance'] = 0.0
        expected = C.validate_page_backdrop(row)
        self.assertEqual(expected, (True, False))
        bars = dict(row['systemBars'], navigationDarkIcons=False, bottomLuminance=0.0)
        C.validate_system_bar_observation(bars, 0, expected_dark=expected)
        bars['navigationDarkIcons'] = True
        with self.assertRaises(ERROR): C.validate_system_bar_observation(bars, 0, expected_dark=expected)


if __name__ == '__main__': unittest.main()
