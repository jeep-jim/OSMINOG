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

spec = importlib.util.spec_from_file_location('home60_native', Path(__file__).with_name('mouse660-android-native.py'))
native = importlib.util.module_from_spec(spec)
spec.loader.exec_module(native)

def system_bars(index):
    return dict(statusDarkIcons=True, navigationDarkIcons=True, topLuminance=.95, bottomLuminance=.96,
                framesBefore=index * 2, frames=index * 2 + 1, samples=1024, maxSamplePixels=1024)


def compositor_metadata(row):
    width, height = row['pageBounds'][2:]
    address = row['addressBounds']
    bounds = [width // 6, address[1] + 8, width * 5 // 6, address[3] - 8]
    value = dict(frameCommitted=True, screenshot='home60-page-' + row['theme'] + '.png', referenceY=height // 3,
                 pageBands=[dict(y=y, samples=10, matched=10, ratio=1.0) for y in (height * 70 // 100, height * 82 // 100, height - 8)],
                 glassBounds=bounds, glassSampleY=bounds[1] + (bounds[3] - bounds[1]) // 8,
                 glassSamples=[dict(x=width * 35 // 100, argb=-32768), dict(x=width * 65 // 100, argb=-8355585)],
                 surface={key: list(row['pageBounds']) for key in ('viewBounds', 'globalVisibleBounds', 'rootBounds', 'holderFrame')},
                 ime=dict(visible=False, bottom=0), viewport=dict(innerWidth=width, innerHeight=height,
                 clientWidth=width, clientHeight=height, bodyHeight=140, scrollHeight=height,
                 visualHeight=height, devicePixelRatio=1, scrollY=0))
    value['surface']['clipBounds'] = None
    return value


def add_compositor_metadata(value):
    for index,row in enumerate(value['themes']):
        row['compositorProof'] = compositor_metadata(row)
        row['systemBars'] = dict(system_bars(index),statusDarkIcons=False,navigationDarkIcons=False,topLuminance=.14,bottomLuminance=.14)
    value['homeSystemBarsRestored'] = dict(theme='dark',statusDarkIcons=False,navigationDarkIcons=False,samplesBefore=12,samplesAfter=12)
    return value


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
        if bounds[1] <= y < bounds[3]:
            current[bounds[0]:bounds[2]] = glass[bounds[0]:bounds[2]]
        if y == row['compositorProof']['glassSampleY']:
            samples = [dict(x=x, argb=(0xff000000 | current[x][0] << 16 | current[x][1] << 8 | current[x][2]) - 2**32)
                       for x in (width * 35 // 100, width * 65 // 100)]
        scanlines.append(b'\0' + bytes(channel for rgb in current for channel in rgb))
    row['compositorProof']['glassSamples'] = samples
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
                observations=[dict(row,theme=theme,screenshot=f'home60-favicon-{theme}.png',systemBars=system_bars(index))
                              for index,theme in enumerate(('light','dark'))])

def proof():
    row=dict(pageBounds=[0,0,1080,2400],addressBounds=[32,2100,1048,2240],drawerBounds=[0,700,1080,2400],
             roomWindows=2,accountWindows=3,frames=5,framesBeforeTheme=0,samplePixels=60000,maxSamplePixels=73728,
             sourceRoughness=32.0,blurredRoughness=4.0)
    row.update(pageUrl='http://127.0.0.1:12345/glass',iconKind='fallback',httpIconUnavailable=True)
    for key in ('pageEdgeToEdge','systemBarsTransparent','homeMenuHidden','tvPageControlsAbsent','addressIconVisible',
                'roomCountMatches','drawerOpensUpward','blurPixelsVerified'):row[key]=True
    value=dict(schema='mouse-home60-glass/v1',fixture=True,physicalPhoneVerified=False,passed=True,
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
                          ('screenshot','home60-page-light.png')]:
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
            def observed_command(*args,**kwargs):
                commands.append(args)
                value=''
                if args[-1:] == ('ro.kernel.qemu',):value='1\n'
                elif args[-1:] == ('ro.build.version.sdk',):value='35\n'
                elif 'start' in args:value='Status: ok\n'
                return SimpleNamespace(stdout=value,returncode=0)
            def observed_group(output,package,class_name,file_name,expected,minimum=False):
                classes.append(class_name)
                if class_name.endswith('HomeGlassNativeTest'):raise AssertionError('actual compositor fixture failure')
                return expected
            with mock.patch('sys.argv',['native','--apks',str(apks),'--output',str(output)]), \
                 mock.patch.object(native,'prepare_emulator'),mock.patch.object(native,'command',side_effect=observed_command), \
                 mock.patch.object(native,'instrument_group',side_effect=observed_group), \
                 mock.patch.object(native.subprocess,'run',return_value=SimpleNamespace(stdout=b'\x89PNG\r\n\x1a\nfixture',returncode=0)), \
                 contextlib.redirect_stdout(io.StringIO()),self.assertRaisesRegex(AssertionError,'before remaining required groups'):
                native.main()
            self.assertEqual([name.rsplit('.',1)[-1] for name in classes],['HomeWelcomeNativeTest','HomeAvatarNativeTest','HomeGlassNativeTest'])
            receipt=json.loads((output/'receipt.json').read_text())
            self.assertIs(receipt['passed'],False);self.assertEqual(receipt['failedStages'],['glass'])
            self.assertNotIn('actualSettingsUpdateVerified',receipt)
            self.assertTrue((output/'glass-failure.txt').is_file())
            self.assertTrue((output/'final-window.xml').is_file())
            self.assertTrue(any(args[:2]==('adb','pull') for args in commands))
            self.assertTrue(any(args[:3]==('adb','shell','dumpsys') for args in commands))

if __name__ == '__main__': unittest.main()
