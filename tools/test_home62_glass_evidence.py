"""Refuse native glass claims without measured pixels, geometry and exact scope."""
import copy
import math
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

def system_bars(index=0, theme=None, width=480, height=800):
    theme = theme or ('light' if index % 2 == 0 else 'dark'); color = native.edge_color(theme)
    top, bottom = height // 20, height // 12
    return dict(theme=theme, expectedEdgeArgb=native.compositor_argb(color), statusDarkIcons=theme == 'light', navigationDarkIcons=theme == 'light',
                topLuminance=native.contrast_luminance(color), bottomLuminance=native.contrast_luminance(color),
                framesBefore=0, frames=0, samples=0, maxSamplePixels=0, systemTop=top, systemBottom=bottom,
                topExtentPx=native.edge_extent(height, top), bottomExtentPx=native.edge_extent(height, bottom))


def page_backdrop(width, height, tone):
    status = [0, 0, width, height // 20]; navigation = [0, height - height // 12, width, height]
    color = native.edge_color(tone); argb = native.compositor_argb(color); lum = native.contrast_luminance(color)
    def points(bounds, top):
        opaque = min(bounds[3] - bounds[1], int(native.edge_extent(height, bounds[3] - bounds[1]) / 2))
        start = bounds[1] if top else bounds[3] - opaque
        return [dict(y=start + opaque * (2 * i + 1) // 16, argb=argb) for i in range(8)]
    return dict(statusBounds=status, navigationBounds=navigation, x=width-4,
                topSamples=points(status,True), bottomSamples=points(navigation,False), topLuminance=lum, bottomLuminance=lum)


def contrast_fixture_row(theme, tone, index=2, width=480, height=800):
    backdrop = page_backdrop(width, height, theme); status = backdrop['statusBounds']; nav = backdrop['navigationBounds']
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
                systemBars=system_bars(index,theme,width,height), documentCenterArgb=-1 if tone == 'light' else -16777216,
                pageBackdrop=backdrop, systemBarPixels=dict(statusBounds=status, navigationBounds=nav,
                    backgroundArgb=native.compositor_argb(native.edge_color(theme)), hierarchy=f'home62-contrast-{theme}-{tone}.xml', glyphs=glyphs))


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
    background = bytes(native.edge_color(row['theme']))
    ink = bytes((0, 0, 0) if row['theme'] == 'light' else (255, 255, 255))
    pixels = bytearray(background * (width * height))
    center = ((height // 2) * width + width // 2) * 3
    pixels[center:center+3] = bytes((255,255,255) if row['pageTone']=='light' else (0,0,0))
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
    width,height=row['pageBounds'][2:];address=row['addressBounds'];bars=system_bars(0,row['theme'],width,height)
    bounds=[width//6,address[1]+8,width*5//6,address[3]-8];top=height//20;gap=32;bottom=height-address[1]+gap
    document=[0,top,width,address[1]-gap];surface=[0,0,width,height]
    value=dict(frameCommitted=True,screenshot='home62-page-'+row['theme']+'.png',referenceY=height//3,
        pageBands=[dict(y=y,samples=10,matched=10,ratio=1.) for y in (height*70//100,height*82//100,document[3]-8)],
        glassBounds=bounds,glassSampleY=bounds[1]+(bounds[3]-bounds[1])//8,
        glassSamples=[dict(x=width*p//100,argb=native.compositor_argb(rgb)) for p,rgb in ((35,(230,30,30)),(65,(30,30,230)))],
        surface=dict(viewBounds=surface,globalVisibleBounds=surface,rootBounds=row['pageBounds'],holderFrame=surface,clipBounds=None),
        documentBounds=document,browserInsets=dict(top=top,left=0,right=0,bottom=bottom,systemTop=top,systemLeft=0,systemRight=0,systemBottom=height//12,footerGap=gap),
        ime=dict(visible=False,bottom=0),viewport=dict(innerWidth=width,clientWidth=width,visualWidth=width,innerHeight=height-bottom,clientHeight=height-bottom,
            visualHeight=height-bottom,bodyHeight=height,scrollHeight=height,devicePixelRatio=1,scrollY=0,rootPaddingTop=top,rootPaddingBottom=bottom))
    rows=[]
    for i,pct in enumerate((12,17,22,27,73,78,83,88)):
        rows.append(dict(y=bounds[1]+(bounds[3]-bounds[1])*pct//100,samples=[dict(x=width*p//100,argb=native.compositor_argb(rgb)) for p,rgb in
                    ((35,(230,30+i*3,30)),(65,(30,30+i*3,230)))]))
    value['underbar2D']=dict(rows=rows,greenSpread=21.)
    edge=dict(schema='mouse-home62-edge-alpha/v1',theme=row['theme'],colorArgb=bars['expectedEdgeArgb'],topExtentPx=bars['topExtentPx'],bottomExtentPx=bars['bottomExtentPx'],
              edgeFrames=0,maxSamplePixels=0,barContrastSamples=0,passed=True,rows=[])
    for side in ('top','bottom'):
        extent=edge[side+'ExtentPx']
        for fraction in (.25,.625,.75,.875,1.1):
            offset=int(extent*fraction);y=offset if side=='top' else height-1-offset;distance=y+.5 if side=='top' else height-y-.5
            alpha=min(1,max(0,2*(1-distance/extent)));reference=math.floor(y-math.floor(y/48)*48+math.floor(height*.45/48)*48+.5)
            samples=[]
            for x in range(4,17):
                ref=(255,17,17) if x%2 else (17,17,255);actual=tuple(math.floor(a*(1-alpha)+b*alpha+.5) for a,b in zip(ref,native.edge_color(row['theme'])))
                samples.append(dict(x=x,referenceArgb=native.compositor_argb(ref),argb=native.compositor_argb(actual)))
            edge['rows'].append(dict(side=side,fraction=fraction,y=y,referenceY=reference,alpha=alpha,samples=samples,matched=13))
    value['edgeProof']=edge
    return value


def add_compositor_metadata(value):
    for row in value['themes']:
        row['compositorProof']=compositor_metadata(row);row['systemBars']=system_bars(0,row['theme'],*row['pageBounds'][2:])
    value['homeSystemBarsRestored']=dict(theme='dark',statusDarkIcons=False,navigationDarkIcons=False,samplesBefore=0,samplesAfter=0)
    return add_contrast_fixtures(value)


def synthetic_page(row, *, black_bottom=False, solid_capsule=False, sharp_capsule=False, flat_capsule=False, blurred_edges=False):
    """Explicit authored 2D texture/alpha unit fixture, never a device capture."""
    width,height=row['pageBounds'][2:];v=row['compositorProof'];red,blue=(255,17,17),(17,17,255)
    line=[red if width*25<=x*100<width*45 else blue if width*55<=x*100<width*75 else red if (x//2)%2==0 else blue for x in range(width)]
    blur=line
    if not sharp_capsule:
        for _ in range(3): blur=[tuple(sum(blur[min(width-1,max(0,x+d))][c] for d in range(-7,8))//15 for c in range(3)) for x in range(width)]
    def color(base,alpha):return tuple(round(base[c]*(1-alpha)+(255 if c==1 else 0)*alpha) for c in range(3))
    grid=[];bounds=v['glassBounds'];edge=v['edgeProof'];tint=native.edge_color(row['theme'])
    for y in range(height):
        green=.3 if y%48>=24 else 0
        current=[color(base,green) for base in line]
        if black_bottom and y>=height*5//8:current=[(0,0,0)]*width
        top_alpha=min(1,max(0,2*(1-(y+.5)/edge['topExtentPx'])))
        bottom_alpha=min(1,max(0,2*(1-(height-y-.5)/edge['bottomExtentPx'])))
        alpha=max(top_alpha,bottom_alpha)
        if alpha:
            if blurred_edges:current=[color(base,green) for base in blur]
            current=[tuple(math.floor(a*(1-alpha)+b*alpha+.5) for a,b in zip(rgb,tint)) for rgb in current]
        if bounds[1]<=y<bounds[3]:
            mixed=.15 if flat_capsule else sum(.3 if (y+d)%48>=24 else 0 for d in range(-7,8))/15
            material=[tuple(round(a*.9+255*.1) for a in color(base,mixed)) for base in blur]
            if solid_capsule:material=[(194,126,186)]*width
            current[bounds[0]:bounds[2]]=material[bounds[0]:bounds[2]]
        grid.append(current)
    def samples(y):return [dict(x=width*p//100,argb=native.compositor_argb(grid[y][width*p//100])) for p in (35,65)]
    v['glassSamples']=samples(v['glassSampleY']);means=[]
    for observed in v['underbar2D']['rows']:
        observed['samples']=samples(observed['y']);means.append(sum((p['argb']>>8)&255 for p in observed['samples'])/2)
    v['underbar2D']['greenSpread']=max(means)-min(means)
    for observed in edge['rows']:
        measured=[];count=0
        for point in observed['samples']:
            x=point['x'];ref=grid[observed['referenceY']][x];actual=grid[observed['y']][x]
            expected=tuple(math.floor(a*(1-observed['alpha'])+b*observed['alpha']+.5) for a,b in zip(ref,tint))
            count+=max(abs(a-b) for a,b in zip(actual,expected))<=20
            measured.append(dict(x=x,referenceArgb=native.compositor_argb(ref),argb=native.compositor_argb(actual)))
        observed.update(samples=measured,matched=13 if (blurred_edges or black_bottom) else count)
    return fixture_rgb_png(width,height,bytes(channel for line in grid for rgb in line for channel in rgb))


def small_page_proof(theme='light'):
    row = proof()['themes'][0]
    row.update(theme=theme, pageBounds=[0, 0, 480, 800], addressBounds=[0, 700, 480, 770], drawerBounds=[0, 100, 480, 770])
    row['compositorProof'] = compositor_metadata(row)
    row['systemBars'] = system_bars(0,theme)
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
                observations=[dict(row,theme=theme,screenshot=f'home62-favicon-{theme}.png',systemBars=system_bars(index,theme),pageBackdrop=page_backdrop(480,800,theme))
                              for index,theme in enumerate(('light','dark'))])

def proof():
    row=dict(pageBounds=[0,0,1080,2400],addressBounds=[32,2100,1048,2240],drawerBounds=[0,700,1080,2400],
             roomWindows=2,accountWindows=3,frames=5,framesBeforeTheme=0,samplePixels=60000,maxSamplePixels=73728,
             sourceRoughness=32.0,blurredRoughness=4.0)
    row.update(pageUrl='http://127.0.0.1:12345/glass',iconKind='fallback',httpIconUnavailable=True)
    for key in ('pageEdgesUseThemeAlpha','capsuleBackdropFromActual2DPage','documentSafeAreas','systemBarsTransparent','homeMenuHidden','tvPageControlsAbsent','addressIconVisible',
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

    def test_old_cropped_surface_cannot_pass_with_correct_interactive_bounds(self):
        row = small_page_proof()
        value = row['compositorProof']; page = row['pageBounds']
        for key in ('viewBounds', 'globalVisibleBounds'):
            value['surface'][key] = [value['browserInsets']['left'], value['browserInsets']['top'],
                                     page[2] - value['browserInsets']['right'], page[3]]
        value['surface']['holderFrame'] = [0, 0, page[2], page[3] - value['browserInsets']['top']]
        with self.assertRaisesRegex(ERROR, 'surface and holder'):
            C.validate_compositor_metadata(row)

    def test_interactive_bounds_must_not_apply_bottom_protection_twice(self):
        row = small_page_proof()
        row['compositorProof']['documentBounds'][3] -= row['compositorProof']['browserInsets']['bottom']
        with self.assertRaisesRegex(ERROR, 'interactive bounds'):
            C.validate_compositor_metadata(row)

    def test_system_bar_appearance_uses_theme_without_capturing_website_pixels(self):
        C.validate_system_bar_observation(system_bars(0), 0)
        for key, value in [('statusDarkIcons', False), ('navigationDarkIcons', False),
                           ('topLuminance', .2), ('bottomLuminance', float('nan')),
                           ('framesBefore', 1), ('frames', 1), ('samples', True), ('maxSamplePixels', 1025)]:
            value0 = system_bars(0); value0[key] = value
            with self.subTest(key=key), self.assertRaises(ERROR): C.validate_system_bar_observation(value0, 0)
        dark = system_bars(0,'dark')
        C.validate_system_bar_observation(dark, 0, expected_dark=False)
        dark['topLuminance'] = .8
        with self.assertRaises(ERROR): C.validate_system_bar_observation(dark, 0, expected_dark=False)

    def test_home_return_must_restore_appearance_and_stop_page_sampling(self):
        for key, value in [('theme', 'light'), ('statusDarkIcons', True), ('navigationDarkIcons', True),
                           ('samplesBefore', 1), ('samplesAfter', 13)]:
            value0 = proof(); value0['homeSystemBarsRestored'][key] = value
            with self.subTest(key=key), self.assertRaises(ERROR): VALIDATE(value0)


class GlassFailStop(unittest.TestCase):
    def test_actual_orchestrator_collects_all_ui_failures_before_stopping_and_archives_receipt(self):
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
                if class_name.endswith(('HomeGlassNativeTest','HomeChromeNativeTest','HomePageBoundaryNativeTest')) or 'HomeDesign62NativeTest#' in class_name:
                    raise AssertionError('actual independent UI fixture failure')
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
            self.assertEqual([name.rsplit('.',1)[-1] for name in classes],['HomeWelcomeNativeTest','HomeAvatarNativeTest','HomeGlassNativeTest',
                'HomeDesign62NativeTest#testHomeAlignmentMaterialAndRoomSwipes','HomeChromeNativeTest','HomePageBoundaryNativeTest'])
            self.assertEqual(classes[3].split(','), ['black.mouse.home.HomeLayoutNativeTest#' + method for method in (
                'test01ReferenceGridAndBothThemes','test02WindowsRoomsFormsAndPrivateBoundary','test03NarrowLargeTextAndKeyboard')] +
                ['black.mouse.home.HomeDesign62NativeTest#testHomeAlignmentMaterialAndRoomSwipes'])
            receipt=json.loads((output/'receipt.json').read_text())
            self.assertIs(receipt['passed'],False);self.assertEqual(receipt['failedStages'],['glass','layout','chrome','page-boundaries'])
            self.assertNotIn('actualSettingsUpdateVerified',receipt)
            self.assertNotIn('searchTests',receipt)
            for group in ('glass','layout','chrome','page-boundaries'):
                self.assertTrue((output/(group+'-failure.txt')).is_file())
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

    def test_https_system_edges_follow_theme_independently_of_author_palette(self):
        for theme in ('light', 'dark'):
            value = proof(); target = value['httpsFaviconProof']['observations'][0 if theme == 'light' else 1]
            VALIDATE(value)
            png = fixture_rgb_png(480,800,bytes(C.edge_color(theme)) * (480*800))
            actual = C.verify_page_backdrop_image(target,png)
            self.assertAlmostEqual(actual['bottomLuminance'],C.contrast_luminance(C.edge_color(theme)))
            target['systemBars']['navigationDarkIcons'] = theme != 'light'
            with self.assertRaises(ERROR): VALIDATE(value)

    def test_alpha_ramp_refuses_blur_strips_and_capsule_refuses_one_extended_row(self):
        for option in ('blurred_edges','flat_capsule'):
            row=small_page_proof();png=synthetic_page(row,**{option:True})
            with self.subTest(option=option),self.assertRaises(ERROR):C.verify_compositor_image(row,png)

    def test_every_controlled_case_requires_exact_owned_page_and_fresh_observations(self):
        mutations = [
            lambda p:p['pageContrastProof'].pop(),
            lambda p:p['pageContrastProof'].reverse(),
            lambda p:p['pageContrastProof'][0].update(pageUrl='http://example.com:12345/contrast/dark'),
            lambda p:p['pageContrastProof'][0].update(pageUrl='http://127.0.0.1:12346/contrast/dark'),
            lambda p:p['pageContrastProof'][0].update(frameCommitted=False),
            lambda p:p['pageContrastProof'][0].update(pageBounds=[0,0,1080,2100]),
            lambda p:p['pageContrastProof'][0].update(screenshot='home62-page-light.png'),
            lambda p:p['pageContrastProof'][0]['systemBars'].update(framesBefore=1),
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
            lambda r:r['pageBackdrop']['topSamples'][0].update(y=0),
            lambda r:r['pageBackdrop'].update(topLuminance=float('nan')),
        ]
        for index, mutate in enumerate(changes):
            changed = copy.deepcopy(row); mutate(changed)
            with self.subTest(mutation=index), self.assertRaises(ERROR):
                C.verify_controlled_contrast_image(changed, png, xml)
        changed = copy.deepcopy(row)
        changed['pageBackdrop']['topSamples'][0]['argb'] = -2
        with self.assertRaises(ERROR): C.verify_controlled_contrast_image(changed, png, xml)

    def test_theme_edge_rgb_uses_linear_srgb_median_and_rejects_mixed_icon_appearance(self):
        self.assertAlmostEqual(C.contrast_luminance((28,27,34)), .011462354939643739, places=12)
        row = contrast_fixture_row('dark', 'light')
        expected = C.validate_page_backdrop(row)
        self.assertEqual(expected, (False, False))
        C.validate_system_bar_observation(row['systemBars'], 0, expected_dark=expected)
        row['systemBars']['navigationDarkIcons'] = True
        with self.assertRaises(ERROR): C.validate_system_bar_observation(row['systemBars'], 0, expected_dark=expected)


if __name__ == '__main__': unittest.main()
