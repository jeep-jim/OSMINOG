#!/usr/bin/env python3
"""Windows65 owner capture provenance, retaining the exact643 pixel algorithm."""
import base64
import hashlib
import importlib.util
import math
from pathlib import Path
import re

def load(name):
    spec=importlib.util.spec_from_file_location('mouse665_owner_pixels_'+name.replace('-', '_'),Path(__file__).with_name(name))
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module

P=load('mouse665-windows-retained-631-acceptance.py')
C=load('mouse665-windows-common.py')
need=C.need

def image(read, name, digest, size):
    need(isinstance(name,str) and Path(name).name==name and '..' not in name,'ordinary archived shell PNG required')
    raw=read(name);need(hashlib.sha256(raw).hexdigest()==digest,'exact shell PNG bytes differ')
    result=P.decode_png(raw,name)
    need(size=={'width':result['width'],'height':result['height']},'shell PNG dimensions differ')
    return result


def native_capture(capture, pid):
    value=capture.get('window',{})
    C.verify_window_capture(value,pid=pid,hwnd=value.get('hwnd'),content=capture.get('contentBounds',value.get('contentBounds')),
        width=capture.get('width',capture.get('pixelSize',{}).get('width')),height=capture.get('height',capture.get('pixelSize',{}).get('height')),timeout_ms=3500)
    if 'displaySha256' in capture:
        need(capture['displaySha256']==value['sourceSha256'] and capture.get('screenPixelSize')==value['sourcePixelSize']
            and capture.get('cropPixels')==value['cropPixels'],'archived complete OS display/crop differs from independently observed HWND pixels')
    return value


def window_reference(capture, pid, read=None):
    """Bind a Windows653 client reference to its actual window and capture API.

    The retained PNG/display comparisons below still decode and compare every
    required shell pixel. This adds the native owner and geometry provenance;
    it does not treat a window-DC success flag as pixel acceptance.
    """
    client_source = 'User32.GetDC(hwnd)/GDI.BitBlt(SRCCOPY)'
    print_source = 'User32.PrintWindow(hwnd,PW_RENDERFULLCONTENT)/client crop'
    shell = capture.get('shell', {})
    readback = shell
    value = shell.get('window', {})
    source = value.get('source')
    hwnd = value.get('hwnd')
    need(type(pid) is int and pid > 0 and capture.get('pid') == pid
         and readback.get('source') == source and source in (client_source, print_source)
         and value.get('schema') == 1 and value.get('pid') == pid
         and isinstance(hwnd, str) and re.fullmatch(r'[1-9][0-9]{0,19}', hwnd)
         and int(hwnd) < 2**64, 'Windows shell reference is not the owned native window')
    expected_format = ('opaque RGB from BGRX8 client DC' if source == client_source
                       else 'opaque RGB from BGRX8 PrintWindow client crop')
    need(value.get('format') == expected_format
         and value.get('dpiAwareness') == 'PER_MONITOR_AWARE_V2'
         and type(value.get('ownershipChecks')) is int and value['ownershipChecks'] == 2
         and P.finite(value.get('elapsedMs')) and 0 <= value['elapsedMs'] < 3500,
         'Windows client capture format, physical coordinates or bounded ownership checks differ')
    bounds = P.rectangle(capture.get('contentBounds'), 'Windows shell content')
    physical = value.get('expectedPhysicalBounds')
    need(value.get('contentBounds') == bounds and isinstance(physical, dict)
         and set(physical) == {'x', 'y', 'width', 'height'}
         and all(type(v) is int for v in physical.values())
         and physical['width'] > 0 and physical['height'] > 0
         and physical['width'] * physical['height'] <= 16777216,
         'Windows client capture no longer belongs to the measured content bounds')
    need(shell.get('pixelSize') == {key: physical[key] for key in ('width', 'height')},
         'Windows client reference was resized from its actual physical bitmap')
    expected = {'hwnd': hwnd, 'pid': pid, 'foreground': hwnd, 'visible': True,
                'minimized': False, 'clientBounds': physical}
    need(value.get('before') == value.get('after') == expected,
         'Windows native owner, foreground or client geometry changed during capture')
    sx, sy = physical['width'] / bounds['width'], physical['height'] / bounds['height']
    need(all(P.finite(value.get(key)) and abs(value[key] - wanted) < 1e-8
             for key, wanted in (('scaleX', sx), ('scaleY', sy))),
         'Windows client reference scale differs from its original physical pixels')
    regions, background = shell.get('regions'), shell.get('background', {})
    need(isinstance(regions, list) and 1 <= len(regions) <= 4 and isinstance(background, dict),
         'Windows native reference is missing its compared feature or opaque theme')
    expected_regions = []
    for region in [*regions, {'label': 'current theme', 'bounds': background.get('bounds')}]:
        need(isinstance(region, dict) and isinstance(region.get('label'), str) and region['label'],
             'Windows native ownership region has no actual feature label')
        box = P.rectangle(region.get('bounds'), 'Windows client ownership')
        need(box['x'] >= 0 and box['y'] >= 0 and box['x'] + box['width'] <= bounds['width'] + .01
             and box['y'] + box['height'] <= bounds['height'] + .01,
             'Windows compared ownership region is outside its client')
        left, top = math.ceil(box['x'] * sx), math.ceil(box['y'] * sy)
        right, bottom = math.floor((box['x'] + box['width']) * sx), math.floor((box['y'] + box['height']) * sy)
        need(right > left and bottom > top and right <= physical['width'] and bottom <= physical['height'],
             'Windows compared ownership region has no original physical pixels')
        expected_regions.append({'label': region['label'],
            'bounds': {'x': left, 'y': top, 'width': right - left, 'height': bottom - top},
            'checkedPixels': (right - left) * (bottom - top), 'foreignPixels': 0})
    need(value.get('regions') == expected_regions,
         'Windows native ownership does not cover every compared feature and theme pixel')
    if source == client_source:
        need('fallback' not in value, 'a client DC reference cannot conceal a different capture API')
        return
    fallback = value.get('fallback')
    need(isinstance(fallback, dict) and set(fallback) == {
            'reason', 'source', 'png', 'windowPNG', 'windowBounds', 'cropPixels', 'flags', 'requestedRender'}
         and fallback.get('reason') == 'all-zero client DC' and fallback.get('source') == client_source
         and type(fallback.get('flags')) is int and fallback['flags'] == 2
         and fallback.get('requestedRender') is True,
         'PrintWindow fallback must declare its original empty DC and requested-render API')
    def embedded_png(key, label):
        encoded = fallback.get(key)
        need(isinstance(encoded, str) and 0 < len(encoded) <= 24 * 1024**2,
             label + ' bytes are missing or oversized')
        try:
            raw = base64.b64decode(encoded, validate=True)
        except (ValueError, TypeError) as error:
            raise ValueError('Mouse653 polish: invalid ' + label + ' base64') from error
        result = P.decode_png(raw, label)
        need(result['channels'] == 3, label + ' must retain the actual opaque RGB bitmap')
        return result
    empty = embedded_png('png', 'original empty client DC')
    need((empty['width'], empty['height']) == (physical['width'], physical['height'])
         and not any(empty['pixels']), 'PrintWindow fallback did not follow an actual all-zero client DC')
    window = fallback.get('windowBounds')
    need(isinstance(window, dict) and set(window) == {'x', 'y', 'width', 'height'}
         and all(type(n) is int for n in window.values())
         and 0 < window['width'] and 0 < window['height']
         and window['width'] * window['height'] <= 16777216,
         'PrintWindow full physical bounds are invalid')
    crop = {'x': physical['x'] - window['x'], 'y': physical['y'] - window['y'],
            'width': physical['width'], 'height': physical['height']}
    need(fallback.get('cropPixels') == crop and min(crop['x'], crop['y']) >= 0
         and crop['x'] + crop['width'] <= window['width']
         and crop['y'] + crop['height'] <= window['height'],
         'PrintWindow crop is not the measured physical client rectangle')
    rendered = embedded_png('windowPNG', 'original PrintWindow framebuffer')
    need((rendered['width'], rendered['height']) == (window['width'], window['height'])
         and any(rendered['pixels']) and callable(read),
         'PrintWindow requires its nonempty original framebuffer and final client PNG')
    client = image(read, shell.get('filename'), shell.get('sha256'), shell.get('pixelSize'))
    need(client['channels'] == 3, 'PrintWindow client PNG changed its original RGB format')
    # Compare complete original scanlines, not an inferred border or a resized
    # thumbnail. The separate full-display/theme/page comparisons still apply.
    stride = crop['width'] * 3
    for y in range(crop['height']):
        start = ((y + crop['y']) * rendered['width'] + crop['x']) * 3
        need(client['pixels'][y * stride:(y + 1) * stride] == rendered['pixels'][start:start + stride],
             'PrintWindow client PNG differs from its unscaled original window crop')



def wheel_observation(value, pid, hwnd, bounds):
    need(type(value) is dict and set(value)=={'schema','source','state','dpiAwareness','ownershipChecks','zOrder','elapsedMs'}
        and value.get('schema')==1 and value.get('source')=='User32 client geometry and bounded Z-order'
        and value.get('dpiAwareness')=='PER_MONITOR_AWARE_V2' and value.get('ownershipChecks')==2,
        'actual wheel User32 owner observation missing')
    need(value.get('state')=={'hwnd':hwnd,'pid':pid,'foreground':hwnd,'visible':True,'minimized':False,'cloaked':False,'cloakedHresult':0,'clientBounds':bounds},
        'wheel owner HWND/focus/client changed')
    order=value.get('zOrder',{})
    need(set(order)=={'above','cloakedAbove','limit','overlapping','reachedOwner','visibleAbove'} and order.get('limit')==512
        and order.get('overlapping')==0 and order.get('reachedOwner') is True
        and all(type(order.get(key)) is int and 0<=order[key]<=512 for key in ('above','cloakedAbove','visibleAbove'))
        and order['cloakedAbove']+order['visibleAbove']<=order['above'], 'wheel posted into an obscured or unowned native window')
    need(type(value.get('elapsedMs')) in (int,float) and math.isfinite(value['elapsedMs']) and 0<=value['elapsedMs']<=1000,
        'wheel ownership observation exceeded its unchanged native budget')
