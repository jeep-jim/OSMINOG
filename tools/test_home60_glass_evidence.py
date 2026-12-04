"""Refuse native glass claims without measured pixels, geometry and exact scope."""
import copy
import hashlib
import struct
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('home60_native', Path(__file__).with_name('mouse660-android-native.py'))
native = importlib.util.module_from_spec(spec)
spec.loader.exec_module(native)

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
                observations=[dict(row,theme=theme,screenshot=f'home60-favicon-{theme}.png') for theme in ('light','dark')])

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
    return value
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

if __name__ == '__main__': unittest.main()
