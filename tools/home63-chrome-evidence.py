#!/usr/bin/env python3
"""Read actual Android63 component captures; the caller binds the one native test.

read_image(name) returns the exact PNG bytes. decode_png(raw) is the unchanged
bounded compositor decoder and returns width, height and canonical RGBA8 data.
This is component evidence, never physical-device or account acceptance.
"""
import hashlib


SCHEMA = 'mouse-home62-chrome/v1'
SCOPE = 'Android component fixture: real Compose input/rendering, no account or physical-device acceptance'
THEMES = ('light', 'dark')
TARGETS = ('plain', 'icon', 'text')
PROVIDERS = ('google', 'yandex', 'duckduckgo', 'bing', 'baidu', 'naver',
             'seznam', 'coccoc', 'ecosia', 'brave', 'yahoo', 'yahoo-jp')
BACKGROUND = (90, 140, 124, 255)
PHOTO = (231, 107, 158, 255)


def need(condition, message):
    if not condition:
        raise ValueError('Mouse63 chrome: ' + message)


def argb(rgba):
    value = rgba[3] << 24 | rgba[0] << 16 | rgba[1] << 8 | rgba[2]
    return value if value < 2**31 else value - 2**32


def pixel(image, x, y):
    offset = (y * image['width'] + x) * 4
    return tuple(image['data'][offset:offset + 4])


def near(left, right):
    return all(abs(a - b) <= 2 for a, b in zip(left, right))


def corners(image):
    w, h = image['width'], image['height']
    return [pixel(image, x, y) for x, y in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1))]


def changed(left, right):
    need((left['width'], left['height']) == (right['width'], right['height']), 'paired capture dimensions differ')
    a, b = left['data'], right['data']
    return sum(a[i:i + 4] != b[i:i + 4] for i in range(0, len(a), 4))


def exact_rows(rows, field, values, where):
    need(type(rows) is list and len(rows) == len(values), where + ': wrong case count')
    need(all(type(row) is dict for row in rows), where + ': object cases required')
    need([row.get(field) for row in rows] == list(values), where + ': missing, duplicate or reordered cases')
    return rows


def verify_chrome(proof, read_image, decode_png):
    need(type(proof) is dict and proof.get('schema') == SCHEMA and proof.get('scope') == SCOPE,
         'wrong schema or component scope')
    need(proof.get('passed') is True and proof.get('physicalDeviceAcceptance') is False,
         'component success and physical limitation required')
    need(type(proof.get('nativeTestMethods')) is int and proof['nativeTestMethods'] == 1,
         'one native test method required')
    need(type(proof.get('versionCode')) is int and proof['versionCode'] == 663,
         'wrong application version')
    need(proof.get('package') == 'black.mouse.home.debug'
         and type(proof.get('sdk')) is int and proof['sdk'] >= 26, 'wrong native package or SDK')
    screenshots = []
    seen = set()

    def capture(record, name):
        need(type(record) is dict and set(record) == {'file', 'size', 'sha256', 'width', 'height'},
             name + ': complete PNG binding required')
        need(record['file'] == name and name not in seen, name + ': duplicate or unexpected filename')
        need(type(record['size']) is int and 8 < record['size'] <= 16 * 1024**2,
             name + ': bounded PNG size required')
        raw = read_image(name)
        need(type(raw) is bytes and len(raw) == record['size']
             and hashlib.sha256(raw).hexdigest() == record['sha256'], name + ': exact PNG bytes differ')
        image = decode_png(raw)
        need(type(image) is dict and all(type(image.get(k)) is int for k in ('width', 'height')),
             name + ': decoded dimensions required')
        w, h = image['width'], image['height']
        need(1 <= w <= 8192 and 1 <= h <= 8192 and w * h * 4 <= 64 * 1024**2
             and type(image.get('data')) is bytes and len(image['data']) == w * h * 4,
             name + ': complete bounded RGBA image required')
        need(type(record['width']) is int and type(record['height']) is int
             and (record['width'], record['height']) == (w, h), name + ': reported dimensions differ')
        seen.add(name)
        screenshots.append({'name': name, 'width': w, 'height': h})
        return image

    presses = proof.get('presses')
    need(type(presses) is list and len(presses) == 6, 'six held press cases required')
    need([(r.get('theme'), r.get('target')) for r in presses if type(r) is dict]
         == [(theme, target) for theme in THEMES for target in TARGETS], 'held press cases differ')
    for row in presses:
        label = f"home62-press-{row['theme']}-{row['target']}"
        need(row.get('held') is True and type(row.get('releaseClicks')) is int and row['releaseClicks'] == 1,
             label + ': actual held interaction and one release click required')
        before = capture(row.get('before'), label + '-before.png')
        during = capture(row.get('during'), label + '-held.png')
        measured = changed(before, during)
        need(type(row.get('changedPixels')) is int and row['changedPixels'] == measured == 0,
             label + ': held press paints changed pixels')

    for row in exact_rows(proof.get('artwork'), 'theme', THEMES, 'artwork'):
        theme = row['theme']
        need(type(row.get('backgroundArgb')) is int and row['backgroundArgb'] == argb(BACKGROUND),
             'artwork: contrasting fixture background differs')
        for logo in exact_rows(row.get('logos'), 'provider', PROVIDERS, theme + ' logos'):
            provider = logo['provider']
            image = capture(logo.get('image'), f'home62-logo-{theme}-{provider}.png')
            need(all(near(value, BACKGROUND) for value in corners(image)), provider + ': square backing visible')
            need(logo.get('cornerArgb') == [argb(value) for value in corners(image)], provider + ': corner measurement differs')
            w, h = image['width'], image['height']
            xs = [x for y in range(h) for x in range(w) if not near(pixel(image, x, y), BACKGROUND)]
            need(xs and logo.get('inkPixels') == len(xs) and logo.get('inkLeft') == min(xs)
                 and logo.get('inkRight') == max(xs), provider + ': visible mark measurement differs')
            if provider == 'google':
                need(max(xs) - min(xs) + 1 >= w * .88, 'google: old inner padding remains')
        capture(row.get('panel'), f'home62-artwork-{theme}.png')
        empty = capture(row.get('defaultAvatar'), f'home62-avatar-{theme}-default.png')
        selected = capture(row.get('selectedAvatar'), f'home62-avatar-{theme}-selected.png')
        w, h = empty['width'], empty['height']
        need(w == h and (selected['width'], selected['height']) == (w, h), 'avatar size differs')
        need(all(near(value, BACKGROUND) for value in corners(empty)), 'default avatar has a backing')
        clear = {'x': w // 2, 'y': h // 4, 'argb': argb(pixel(empty, w // 2, h // 4))}
        need(row.get('defaultClearProbe') == clear and near(pixel(empty, clear['x'], clear['y']), BACKGROUND),
             'default avatar has circular fill between ears')
        ears = [{'x': x, 'y': h // 8, 'argb': argb(pixel(empty, x, h // 8))}
                for x in (w // 12, w - 1 - w // 12)]
        need(row.get('defaultEarProbes') == ears
             and all(not near(pixel(empty, point['x'], point['y']), BACKGROUND) for point in ears),
             'default avatar is hidden or circularly clipped')
        need(all(near(value, BACKGROUND) for value in corners(selected)), 'selected avatar lost its circle')
        need(row.get('selectedCenterArgb') == argb(PHOTO) and near(pixel(selected, w // 2, h // 2), PHOTO),
             'selected avatar image is missing')

    for row in exact_rows(proof.get('focus'), 'theme', THEMES, 'keyboard focus'):
        theme = row['theme']
        before = capture(row.get('before'), f'home62-focus-{theme}-before.png')
        after = capture(row.get('after'), f'home62-focus-{theme}-after.png')
        measured = changed(before, after)
        need(row.get('focused') is True and type(row.get('changedPixels')) is int
             and row['changedPixels'] == measured and measured > 0, 'keyboard focus indication is absent')
    need(len(seen) == 46, 'exact 46 unique image filenames required')
    return {'schema': 'mouse-home62-chrome-review/v1', 'passed': True, 'scope': SCOPE,
            'nativeTestMethods': 1, 'physicalDeviceAcceptance': False, 'heldPressCases': 6,
            'logoCases': 24, 'avatarCases': 4, 'visibleFocusCases': 2, 'screenshots': screenshots}
