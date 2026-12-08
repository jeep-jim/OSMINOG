#!/usr/bin/env python3
"""Re-read Mac65 active Glass fade from actual installed-shell PNG bytes."""
import hashlib
import importlib.util
import math
from pathlib import Path
import re

spec = importlib.util.spec_from_file_location('mouse665_glass_png', Path(__file__).with_name('mouse660-avatar-pixels.py'))
png = importlib.util.module_from_spec(spec)
spec.loader.exec_module(png)
GRADIENT = re.compile(r'^linear-gradient\((?:(?:180deg(?: in srgb)?|in srgb),\s*)?(.+) 50%, (.+) calc\(100% - 1px\)\)$')


def need(value, message):
    if not value:
        raise ValueError('Mac65 Glass tabs: ' + message)


def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def rgba(value):
    need(type(value) is list and len(value) == 4 and all(type(n) is int and 0 <= n <= 255 for n in value), 'bounded RGBA bytes required')
    return value


def css_color(text):
    need(type(text) is str, 'actual computed CSS color required')
    match = re.fullmatch(r'rgba?\(([^()]+)\)', text)
    if match:
        values = [float(part.strip()) for part in match[1].split(',')]
        need(len(values) in (3, 4), 'computed RGB color differs')
        return values[:3] + [(values[3] if len(values) == 4 else 1) * 255]
    match = re.fullmatch(r'color\(srgb ([^()]+)\)', text)
    need(match is not None, 'unsupported computed Glass color')
    parts = match[1].split('/')
    values = [float(part) * 255 for part in parts[0].split()]
    need(len(values) == 3 and len(parts) in (1, 2), 'computed sRGB color differs')
    return values + [(float(parts[1]) if len(parts) == 2 else 1) * 255]


def compare_color(actual, expected, message):
    rgba(actual)
    need(all(number(n) and 0 <= n <= 255 for n in expected), 'bounded expected color required')
    need(abs(actual[3] - expected[3]) <= 1 and all(abs(actual[i]*actual[3]/255 - expected[i]*expected[3]/255) <= 1 for i in range(3)), message)


def validate_tabs(tabs):
    need(type(tabs) is list and len(tabs) > 0 and sum(tab.get('active') is True for tab in tabs) == 1, 'one actual active card required')
    need(len({tab.get('index') for tab in tabs}) == len(tabs), 'visible tab identities differ')
    for tab in tabs:
        need(type(tab.get('active')) is bool and type(tab.get('hovered')) is bool and type(tab.get('index')) is int and tab['index'] >= 0, 'tab state missing')
        need(tab.get('opacity') == 1, 'tab text/icons were dimmed')
        background = rgba(tab.get('backgroundRGBA'))
        need(number(tab.get('alpha')) and tab['alpha'] == background[3]/255, 'background alpha differs')
        compare_color(background, css_color(tab.get('background')), 'observed background differs from its CSS')
        if not tab['active']:
            need(0 < tab['alpha'] < 1 and tab.get('image') == 'none', 'inactive translucent Glass paint was lost')
            continue
        match = GRADIENT.fullmatch(tab.get('image', ''))
        need(tab['alpha'] == 0 and match is not None and tab.get('origin') == 'padding-box', 'active midpoint/final-row fade or backing differs')
        paint = rgba(tab.get('paintRGBA'))
        need(0 < paint[3] < 255 and tab.get('fadeEndRGBA') == [0, 0, 0, 0], 'active Glass endpoints differ')
        compare_color(paint, css_color(match[1]), 'active start differs from actual gradient CSS')
        compare_color(tab['fadeEndRGBA'], css_color(match[2]), 'active final color is not transparent')
        for neighbour in tabs:
            if not neighbour['active'] and neighbour['hovered'] == tab['hovered']:
                need(paint == neighbour.get('backgroundRGBA'), 'active upper color differs from its equally hovered neighbour')
    return next(tab for tab in tabs if tab['active'])


def sample_points(tab, viewport, width, height):
    bounds = tab.get('bounds', {})
    need(all(number(bounds.get(key)) for key in ('x', 'y', 'width', 'height')) and bounds['width'] >= 36 and bounds['height'] >= 24,
         'complete actual active geometry required')
    need(all(number(viewport.get(key)) and viewport[key] > 0 for key in ('width', 'height'))
         and bounds['x'] >= 0 and bounds['x'] + bounds['width'] <= viewport['width'], 'active card is not fully visible')
    need(all(number(tab.get(key)) and 0 <= tab[key] <= 2 for key in ('borderTop', 'borderBottom')), 'actual active border required')
    sx, sy = width/viewport['width'], height/viewport['height']
    need(.25 <= sx <= 4 and .25 <= sy <= 4 and abs(sx-sy) <= 1/min(viewport.values()), 'PNG does not map uniformly to actual viewport')
    rows = {key: math.floor((bounds['y'] + bounds['height']*fraction)*sy) for key, fraction in [('upper', .25), ('fade', .75), ('lower', .9)]}
    rows['bottom'] = math.ceil((bounds['y'] + bounds['height'] - tab['borderBottom'])*sy)-1
    foreground = tab.get('foreground')
    need(type(foreground) is list and len(foreground) <= 1000, 'actual visible foreground bounds required')
    for row in foreground:
        box = row.get('bounds', {})
        need(row.get('kind') in ('text','element') and all(number(box.get(key)) for key in ('x','y','width','height')) and box['width'] > 0 and box['height'] > 0,
             'actual title/favicon/control geometry differs')
    x, minimum = math.floor((bounds['x'] + bounds['width'] - 12)*sx), math.ceil((bounds['x']+12)*sx)
    while x >= minimum:
        cx = (x+.5)/sx
        if all(cx < row['bounds']['x']-2 or cx > row['bounds']['x']+row['bounds']['width']+2 or (y+.5)/sy < row['bounds']['y']-2 or (y+.5)/sy > row['bounds']['y']+row['bounds']['height']+2 for y in rows.values() for row in foreground):
            break
        x -= 1
    need(x >= minimum, 'no actual foreground-free paint column')
    points = {key: {'x': x, 'y': y} for key,y in rows.items()}
    need(all(0 <= point['x'] < width and 0 <= point['y'] < height for point in points.values()), 'sample outside actual PNG')
    return points


def scrim_gain(scrim):
    if scrim is None:
        return 1
    need(type(scrim) is dict and scrim.get('position') == 'fixed' and scrim.get('opacity') == 1
         and scrim.get('image') == 'none' and scrim.get('backdrop') == 'none'
         and all(scrim.get(edge) == '0px' for edge in ('top','right','bottom','left'))
         and scrim.get('background') == 'rgba(0, 0, 0, 0.5)' and scrim.get('rgba') == [0,0,0,128],
         'actual dark Settings scrim geometry/color differs')
    return 1-css_color(scrim['background'])[3]/255


def paint_color(tab, scrim):
    return [color*scrim_gain(scrim) for color in css_color(GRADIENT.fullmatch(tab['image'])[1])[:3]]


def dither_byte(point):
    # Independent replay of Skia's fixed GPU RGBA8 ordered-dither A8 LUT.
    # The offset changes premultiplied RGB before source-over; never alpha.
    # https://skia.googlesource.com/skia/+/084fa9d8601a7f7895fc64efad3035098107d319/src/gpu/DitherUtils.cpp
    x, y = point['x'], point['y']
    m = ((y&1)<<5)|((x&1)<<4)|((y&2)<<2)|((x&2)<<1)|((y&4)>>1)|((x&4)>>2)
    return math.floor((m+.5)*255/64+.5)/255-.5


def premul_bytes(value):
    rgba(value)
    alpha = value[3]
    if alpha == 0:
        need(value == [0, 0, 0, 0], 'transparent PNG has no premultiplied color')
        return [0, 0, 0, 0]
    # The integer nearest-encoding interval allows either half-tie direction:
    # pinned ARM64 Skia float32/nearest-even differs from scalar half-up there.
    # A channel outside that interval cannot represent the recovered byte.
    result = []
    for channel in value[:3]:
        byte = math.floor(channel*alpha/255+.5)
        need(2*abs(channel*alpha-255*byte) <= alpha, 'PNG color has no compatible integer premultiplied byte')
        result.append(byte)
    return result + [alpha]


def verify(case, directory, mode, pid, used=None):
    tab = validate_tabs(case.get('tabs'))
    proof = case.get('tabPaint', {})
    need(proof.get('schema') == 1 and proof.get('source') == 'installed shell capturePage' and proof.get('pid') == pid
         and type(proof.get('webContentsId')) is int and proof['webContentsId'] > 0 and proof.get('activeIndex') == tab['index'],
         'installed process/tab capture binding missing')
    images = {}
    for phase in ('paint', 'under'):
        row = proof.get(phase, {})
        name = row.get('name', '')
        need(re.fullmatch(re.escape(mode) + r'-glass-tabs-[1-9][0-9]*-' + phase + r'\.png', name), 'capture filename differs')
        file = Path(directory)/name
        need(file.is_file() and not file.is_symlink() and 8 < file.stat().st_size <= 16*1024**2, 'ordinary bounded capture required')
        raw = file.read_bytes()
        need(len(raw) == row.get('size') and hashlib.sha256(raw).hexdigest() == row.get('sha256'), 'capture bytes differ')
        image = png.decode_png(raw)
        need(image['width'] == row.get('width') and image['height'] == row.get('height'), 'PNG dimensions differ')
        if used is not None:
            need(name not in used, 'one capture cannot replace another material state')
            used.add(name)
        images[phase] = image
    need(proof['paint']['name'].removesuffix('-paint.png') == proof['under']['name'].removesuffix('-under.png'), 'capture pair identities differ')
    width, height = images['paint']['width'], images['paint']['height']
    need(width == images['under']['width'] and height == images['under']['height'], 'capture pair dimensions differ')
    viewport = proof.get('viewport', {})
    need('scrim' in proof, 'actual upper compositor observation missing')
    color, gain = css_color(GRADIENT.fullmatch(tab['image'])[1]), scrim_gain(proof['scrim'])
    points = sample_points(tab, viewport, width, height)
    need(set(proof.get('samples', {})) == set(points), 'complete fade pixel samples required')
    paint_height = tab['bounds']['height']-tab['borderTop']-tab['borderBottom']
    start, end = paint_height*.5, paint_height-1
    for key, point in points.items():
        sample = proof['samples'][key]
        need(sample.get('point') == point, 'sample position differs from actual active bounds')
        offset = (point['y']*width+point['x'])*4
        actual, under = ([*images[phase]['data'][offset:offset+4]] for phase in ('paint', 'under'))
        need(sample.get('actual') == actual and sample.get('under') == under, 'declared samples differ from raw PNG bytes')
        y = (point['y']+.5)/(height/viewport['height'])-tab['bounds']['y']-tab['borderTop']
        factor = max(0, min(1, (end-y)/(end-start)))
        need(factor != 0 or actual == under, 'actual midpoint fade pixels differ at transparent endpoint: ' + key)
        alpha, below = color[3]/255*factor, under[3]/255
        out_alpha = alpha+below*(1-alpha)
        source = [max(0, min(alpha*255, value*alpha+dither_byte(point)))*gain for value in color[:3]]
        actual_bytes, under_bytes = premul_bytes(actual), premul_bytes(under)
        need(abs(actual[3]-out_alpha*255) <= 1 and all(abs(actual_bytes[i] - (source[i]+under_bytes[i]*(1-alpha))) <= 1 for i in range(3)),
             'actual midpoint fade pixels differ: ' + key)
    return proof
