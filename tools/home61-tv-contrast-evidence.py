#!/usr/bin/env python3
"""Recompute phone-remote text contrast from source-bound native PNG evidence."""
import hashlib
import math


TAGS = ('tv_intro_title', 'tv_intro_body', 'tv_mouse_title', 'tv_mouse_body', 'tv_other_title', 'tv_other_body')
GRADIENTS = {'light': (0xFFF8ECEE - 2**32, 0xFFD2DFEC - 2**32),
             'dark': (0xFF25272B - 2**32, 0xFF292534 - 2**32)}


def need(value, message):
    if not value:
        raise ValueError(message)


def rgb(argb):
    need(type(argb) is int and -(2**31) <= argb < 0 and argb & 0xff000000 == 0xff000000,
         'Opaque original native ARGB required')
    return ((argb >> 16) & 255, (argb >> 8) & 255, argb & 255)


def luminance(argb):
    channels = [value / 255 for value in rgb(argb)]
    linear = [value / 12.92 if value <= .04045 else ((value + .055) / 1.055) ** 2.4 for value in channels]
    return sum(value * factor for value, factor in zip(linear, (.2126, .7152, .0722)))


def contrast(first, second):
    a, b = luminance(first), luminance(second)
    return (max(a,b) + .05) / (min(a,b) + .05)


def measured_ratio(reported, first, second):
    actual = contrast(first, second)
    need(type(reported) in (int,float) and math.isfinite(reported) and abs(reported - actual) <= 1e-6
         and actual >= 4.5, 'Measured text must retain at least4.5 contrast against its actual background')


def verify_contrast(proof, read_bytes, decode_png):
    need(type(proof) is dict and set(proof) == {'schema','fixture','physicalPhoneVerified','physicalTvVerified','observations','passed'}
         and proof['schema'] == 'mouse-home61-tv-contrast/v1' and proof['fixture'] is True and proof['passed'] is True
         and proof['physicalPhoneVerified'] is False and proof['physicalTvVerified'] is False,
         'Exact successful installed phone-remote fixture required; no physical device claim')
    rows = proof['observations']
    need(type(rows) is list and len(rows) == 12, 'All six headings/body labels in both themes are required')
    expected = {(theme,tag) for theme in GRADIENTS for tag in TAGS}
    seen, files = set(), []
    fields = {'theme','tag','darkConfiguration','textArgb','gradientArgb','gradientContrast','bounds','screenshot',
              'screenshotWidth','screenshotHeight','sampledPixels','inkPixels','backgroundArgb','backgroundPixels','contrast'}
    for row in rows:
        need(type(row) is dict and set(row) == fields, 'Closed actual text-layout and screenshot observation required')
        key = row['theme'], row['tag']
        need(key in expected and key not in seen and row['darkConfiguration'] is (row['theme'] == 'dark'),
             'Exact distinct native appearance and text tag required')
        seen.add(key)
        foreground = row['textArgb']; color = rgb(foreground)
        need(row['gradientArgb'] == list(GRADIENTS[row['theme']]) and type(row['gradientContrast']) is list
             and len(row['gradientContrast']) == 2, 'Both actual phone-remote gradient endpoints required')
        for background, reported in zip(row['gradientArgb'], row['gradientContrast']):
            measured_ratio(reported, foreground, background)
        bounds = row['bounds']
        need(type(bounds) is list and len(bounds) == 4 and all(type(value) is int for value in bounds)
             and 0 <= bounds[0] < bounds[2] <= 8192 and 0 <= bounds[1] < bounds[3] <= 8192,
             'Actual text must own a bounded nonempty native rectangle')
        filename = 'home61-tv-' + row['theme'] + '-' + row['tag'].removeprefix('tv_') + '.png'
        need(row['screenshot'] == filename, 'Only the exact owned native screenshot may be read')
        raw = read_bytes(filename)
        need(type(raw) is bytes and 0 < len(raw) <= 16 * 1024**2, 'Bounded complete native PNG required')
        image = decode_png(raw)
        need(type(row['screenshotWidth']) is int and type(row['screenshotHeight']) is int
             and [row['screenshotWidth'],row['screenshotHeight']] == [image['width'],image['height']]
             and bounds[2] <= image['width'] and bounds[3] <= image['height'], 'Text rectangle must fit the actual screenshot')
        ink, backgrounds = 0, {}
        for y in range(bounds[1], bounds[3]):
            for x in range(bounds[0], bounds[2]):
                offset = (y * image['width'] + x) * 4
                pixel = image['data'][offset:offset+4]
                need(len(pixel) == 4 and pixel[3] == 255, 'Actual compositor pixels must be opaque')
                if max(abs(pixel[index] - color[index]) for index in range(3)) <= 18:
                    ink += 1
                else:
                    argb = (0xff000000 | pixel[0] << 16 | pixel[1] << 8 | pixel[2]) - 2**32
                    backgrounds[argb] = backgrounds.get(argb,0) + 1
        need(ink >= 8 and backgrounds, 'Real screenshot glyph ink and background are both required')
        background = max(backgrounds,key=backgrounds.get)
        measured = {'sampledPixels':(bounds[2]-bounds[0])*(bounds[3]-bounds[1]),'inkPixels':ink,
                    'backgroundArgb':background,'backgroundPixels':backgrounds[background]}
        need(measured['backgroundPixels'] >= 8 and all(type(row[name]) is int and row[name] == value for name,value in measured.items()),
             'Reported ink/background counts must equal every independently decoded text-rectangle pixel')
        measured_ratio(row['contrast'], foreground, background)
        files.append({'file':filename,'size':len(raw),'sha256':hashlib.sha256(raw).hexdigest()})
    need(seen == expected, 'Every light/dark text observation must be present')
    return {'schema':'mouse-home61-tv-contrast-review/v1','passed':True,'observationCount':12,
            'physicalPhoneVerified':False,'physicalTvVerified':False,'screenshots':files}
