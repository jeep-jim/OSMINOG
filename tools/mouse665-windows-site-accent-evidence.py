"""Independent Windows65 site-color pixels, User32 input and own-HWND evidence."""
import collections
import hashlib
import importlib.util
import math
from pathlib import Path
import re
import struct
from urllib.parse import urlsplit
import zlib

THEMES = ('light', 'dark', 'glass')
KINDS = ('theme', 'favicon')
STATES = ('idle', 'close-hover')
COLORS = {'theme': '#20a559', 'favicon': '#bc3737'}
ROUTES = {'theme': '/site-accent-theme', 'favicon': '/site-accent-favicon', 'icon': '/site-accent-red.png'}
spec = importlib.util.spec_from_file_location('mouse665_site_accent_png', Path(__file__).with_name('mouse660-avatar-pixels.py'))
png = importlib.util.module_from_spec(spec)
spec.loader.exec_module(png)
spec = importlib.util.spec_from_file_location('mouse665_windows_site_accent_common', Path(__file__).with_name('mouse665-windows-common.py'))
C = importlib.util.module_from_spec(spec)
spec.loader.exec_module(C)
material_reader = C.load('mouse665-windows-theme-temperatures-evidence.py')


def need(value, message):
    if not value:
        raise ValueError('Windows65 site accent: ' + message)


def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def integer(value, minimum=0):
    return type(value) is int and value >= minimum


def rgba(value):
    need(type(value) is list and len(value) == 4 and all(integer(n) and n <= 255 for n in value), 'bounded RGBA required')
    return value


def rgb(value):
    return [int(value[i:i+2], 16) for i in (1, 3, 5)]


def luminance(color):
    values = [n/255/12.92 if n/255 <= .04045 else ((n/255+.055)/1.055)**2.4 for n in color]
    return sum(n*w for n, w in zip(values, (.2126, .7152, .0722)))


def contrast(first, second):
    a, b = luminance(first), luminance(second)
    return (max(a, b)+.05)/(min(a, b)+.05)


def composite(top, bottom):
    return [value*top[3]/255+bottom[i]*(1-top[3]/255) for i, value in enumerate(top[:3])]


def fixture_response(path):
    """Exact loopback resources; neither fixture derives its accent from body paint."""
    if path == ROUTES['icon']:
        def chunk(kind, data):
            return struct.pack('>I', len(data))+kind+data+struct.pack('>I', zlib.crc32(kind+data) & 0xffffffff)
        scan = b''.join(b'\0'+bytes(rgb(COLORS['favicon'])+[255])*24 for _ in range(24))
        body = b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR', struct.pack('>IIBBBBB', 24, 24, 8, 6, 0, 0, 0))+chunk(b'IDAT', zlib.compress(scan))+chunk(b'IEND', b'')
        return 'image/png', body
    kind = next((name for name in KINDS if path == ROUTES[name]), None)
    if kind is None:
        return None
    title = 'Green site' if kind == 'theme' else 'Red site'
    meta = '<meta name="theme-color" content="'+COLORS['theme']+'">' if kind == 'theme' else ''
    body = ('<!doctype html><meta charset="utf-8">'+meta+'<title>'+title+'</title>'
            '<link rel="icon" type="image/png" href="'+ROUTES['icon']+'">'
            '<style>body{background:#ececec;color:#111;font:24px sans-serif;padding:48px;min-height:200vh}</style>'
            '<h1>'+title+'</h1><p>Owned site-color fixture.</p><script>globalThis.mouse665SiteAccent="'+kind+'"</script>')
    return 'text/html; charset=utf-8', body.encode()


def fixed_names():
    return {mode+'-site-accent-'+theme+'-'+kind+'-'+state+'-'+image+'.png'
            for mode in ('write', 'read') for theme in THEMES for kind in KINDS
            for state in STATES for image in ('native', 'shell')}


def validate_observation(ui, case):
    kind, state, ident = (case[key] for key in ('kind', 'state', 'id'))
    need(kind in KINDS and state in STATES and ui.get('choice') in THEMES, 'known appearance/color/state required')
    need(ui.get('activeId') == ident and type(ui.get('tabs')) is list and 3 <= len(ui['tabs']) <= 32, 'actual selected tab set required')
    tabs = ui['tabs']
    need(len({t.get('id') for t in tabs}) == len(tabs) and all(type(t.get('active')) is bool for t in tabs)
         and sum(t['active'] for t in tabs) == 1, 'one distinct selected tab required')
    tab = next((t for t in tabs if t.get('id') == ident), None)
    other = next((t for t in tabs if t.get('id') == case['otherId']), None)
    models = ui.get('models', [])
    need(type(models) is list and len(models) <= 32 and len({m.get('id') for m in models}) == len(models), 'bounded current native models required')
    model = next((m for m in models if m.get('id') == ident), None)
    need(tab and other and model and tab['active'] is True and other['active'] is False, 'owned color tabs missing')
    need(model.get('url') == case['origin']+ROUTES[kind] and model.get('siteColorPending') is False
         and integer(model.get('siteColorEpoch'), 1) and model.get('siteFaviconReady') is True
         and model.get('favicon') == case['origin']+ROUTES['icon'], 'committed native metadata provenance differs')
    need(type(model.get('siteThemeColor')) is str and model['siteThemeColor'].lower() == (COLORS['theme'] if kind == 'theme' else ''), 'native theme priority differs')
    if 'epoch' in case:
        need(integer(case['epoch'], 1) and model['siteColorEpoch'] == case['epoch'], 'document epoch changed')
    need(all(tab.get(key) is None for key in ('source', 'inkMode', 'accentEpoch'))
         and all(tab.get(key) == '' for key in ('surface', 'ink', 'hover')), 'website paint leaked into the selected tab')
    need(rgba(tab.get('backgroundRGBA')) == [0]*4 and re.fullmatch(r'linear-gradient[(].*50%.*1px.*', tab.get('image', ''))
         and number(tab.get('opacity')) and tab['opacity'] == 1, 'active tab must keep the built-in neutral fade')
    ink, surface = rgba(tab.get('themeInk')), rgba(tab.get('themeRGBA'))
    need(ink[3] == surface[3] == 255 and all(surface[:3] != rgb(value) for value in COLORS.values()), 'neutral theme palette required')
    title, close = tab.get('title', {}), tab.get('close', {})
    need(rgba(tab.get('rgba')) == rgba(title.get('rgba')) == rgba(close.get('rgba')) == ink
         and number(title.get('opacity')) and title['opacity'] == 1 and title.get('visible') is True
         and title.get('image') == 'none' and contrast(ink[:3], surface[:3]) >= 4.5, 'actual title foreground/contrast differs')
    need(tab.get('hovered') is (state == 'close-hover') and close.get('hovered') is (state == 'close-hover')
         and close.get('disabled') is False, 'actual pointer/close state differs')
    if state == 'close-hover':
        need(number(close.get('opacity')) and close['opacity'] == 1 and close.get('visible') is True
             and close.get('image') == 'none' and contrast(ink[:3], composite(rgba(close.get('backgroundRGBA')), surface)) >= 3,
             'hovered close glyph/backing contrast differs')
    inactive = [t for t in tabs if not t['active']]
    base = next((t for t in inactive if t['id'] != case['otherId']), other)
    need(len(inactive) >= 2, 'independent neutral neighbor required')
    for item in inactive:
        need(all(item.get(key) is None for key in ('source', 'inkMode', 'accentEpoch'))
             and all(item.get(key) == '' for key in ('surface', 'ink', 'hover'))
             and number(item.get('opacity')) and item['opacity'] == 1 and item.get('hovered') is False
             and item.get('background') == base.get('background') and item.get('image') == base.get('image')
             and rgba(item.get('rgba')) == rgba(base.get('rgba')), 'inactive tab did not retain the independent neutral surface/ink')
    icon = tab.get('icon', {})
    data = icon.get('source', '')
    need(icon.get('complete') is True and type(data) is str and data.startswith('data:image/png;base64,') and len(data) <= 180000,
         'actual bounded decoded favicon missing')
    import base64
    try:
        image = png.decode_png(base64.b64decode(data.split(',', 1)[1], validate=True))
    except Exception as error:
        raise ValueError('Windows65 site accent: invalid actual favicon PNG') from error
    need(image['width'] == image['height'] == 20 and icon.get('width') == icon.get('height') == 20,
         'actual owned favicon dimensions differ')
    need(bytes(image['data']) == bytes(rgb(COLORS['favicon'])+[255])*20*20, 'actual decoded icon is not the source-bound red fixture')
    return tab


def bounds(value):
    return (type(value) is dict and all(number(value.get(key)) for key in ('x', 'y', 'width', 'height'))
            and value['width'] > 0 and value['height'] > 0)


def sample_points(tab, viewport, width, height):
    r = tab.get('bounds', {})
    need(bounds(r) and r['width'] >= 36 and r['height'] >= 24 and r['x'] >= 0, 'complete actual colored card bounds required')
    need(all(number(viewport.get(k)) and viewport[k] > 0 for k in ('width', 'height')) and r['x']+r['width'] <= viewport['width'], 'complete actual viewport required')
    sx, sy = width/viewport['width'], height/viewport['height']
    need(.25 <= sx <= 4 and abs(sx-sy) <= 1/min(viewport.values()), 'actual pixel mapping differs')
    foreground = tab.get('foreground')
    need(type(foreground) is list and len(foreground) <= 100 and all(bounds(b) for b in foreground), 'actual foreground exclusion bounds required')
    rows = [math.floor((r['y']+r['height']*f)*sy) for f in (.25, .5, .75)]
    x, minimum = math.floor((r['x']+r['width']-12)*sx), math.ceil((r['x']+12)*sx)
    while x >= minimum:
        cx = (x+.5)/sx
        if all(cx < b['x']-2 or cx > b['x']+b['width']+2 or (y+.5)/sy < b['y']-2 or (y+.5)/sy > b['y']+b['height']+2 for y in rows for b in foreground):
            break
        x -= 1
    need(x >= minimum, 'actual colored card has no unobstructed paint column')
    return [{'x': x, 'y': y} for y in rows]


def pixel(image, x, y):
    need(0 <= x < image['width'] and 0 <= y < image['height'], 'sample outside actual PNG')
    at = (y*image['width']+x)*4
    return list(image['data'][at:at+4])


def near(first, second, tolerance=2):
    return all(abs(first[i]-second[i]) <= tolerance for i in range(3))


def verify_pixels(case, images, ui):
    tab = validate_observation(ui, case)
    other = next(t for t in ui['tabs'] if t['id'] == case['otherId'])
    proof = case.get('pixels', {})
    need(type(proof.get('samples')) is dict and set(proof['samples']) == {'native', 'reference'}, 'both original capture pixel samples required')
    for name, image in images.items():
        points = sample_points(tab, ui['viewport'], image['width'], image['height'])
        expected = [{'point': p, 'rgba': pixel(image, p['x'], p['y'])} for p in points]
        need(proof['samples'].get(name) == expected and
             all((row['rgba'][3] == 255 or (name == 'reference' and ui.get('glassTop') == 'true')) and
                 all(not near(row['rgba'], rgb(value)) for value in COLORS.values()) for row in expected),
             'actual native/shell contains site color or differs from reported samples')
        if ui.get('glassTop') != 'true':
            need(near(expected[0]['rgba'], tab['themeRGBA']), 'neutral top stop differs from toolbar paint')
    native, reference = images['native'], images['reference']
    scale = {'referenceX': reference['width']/ui['viewport']['width'], 'referenceY': reference['height']/ui['viewport']['height'],
             'nativeX': native['width']/ui['viewport']['width'], 'nativeY': native['height']/ui['viewport']['height']}
    need(abs(scale['referenceX']-scale['referenceY']) < .00001 and abs(scale['nativeX']-scale['nativeY']) < .00001, 'foreground scale differs')
    def samples(r):
        need(bounds(r), 'actual glyph bounds missing')
        for y in range(math.ceil(r['y']*scale['referenceY']), math.floor((r['y']+r['height'])*scale['referenceY'])):
            for x in range(math.ceil(r['x']*scale['referenceX']), math.floor((r['x']+r['width'])*scale['referenceX'])):
                yield (pixel(reference, x, y), pixel(native, math.floor((x+.5)/scale['referenceX']*scale['nativeX']), math.floor((y+.5)/scale['referenceY']*scale['nativeY'])))
    regions = []
    for item in (tab, other):
        title, ink = item['title'], rgba(item['title']['rgba'])
        need(ink[3] == 255 and title.get('visible') is True and number(title.get('opacity')) and title['opacity'] == 1, 'opaque actual title required')
        row = {'selector': '.tab-item[data-tab="'+item['id']+'"] .tab-title', 'bounds': title['bounds'], 'foreground': ink,
               'minimumInk': 16, 'minimumContrast': 16, 'referenceInk': 0, 'missingInk': 0, 'contrastSamples': 0, 'contrastMismatches': 0}
        for a, b in samples(title['bounds']):
            if a[3] == 255 and near(a, ink):
                row['referenceInk'] += 1
                if b[3] != 255 or not near(b, a):
                    row['missingInk'] += 1
            elif not near(a, ink, 32):
                row['contrastSamples'] += 1
                if b[3] == 255 and near(b, ink):
                    row['contrastMismatches'] += 1
        row['matched'] = row['referenceInk'] >= 16 and row['contrastSamples'] >= 16 and row['missingInk'] == row['contrastMismatches'] == 0
        need(row['matched'], 'first native frame lacks the actual two-title glyph pattern')
        regions.append(row)
    expected = {'schema': 1, 'source': 'first native frame compared with later opaque shell foreground', 'matched': True,
                'tolerance': 2, 'viewport': ui['viewport'], 'scale': scale, 'regions': regions}
    need(proof.get('foreground') == expected, 'reported foreground counts differ from original PNGs')
    close = None
    if case['state'] == 'close-hover':
        control = tab['close']
        bg = composite(control['backgroundRGBA'], tab['themeRGBA'])
        close = {'ink': 0, 'background': 0, 'missingInk': 0, 'missingBackground': 0}
        for a, b in samples(control['bounds']):
            if a[3] == 255 and near(a, control['rgba']):
                close['ink'] += 1
                if b[3] != 255 or not near(a, b):
                    close['missingInk'] += 1
            elif a[3] == 255 and near(a, bg):
                close['background'] += 1
                if b[3] != 255 or not near(a, b):
                    close['missingBackground'] += 1
        need(close['ink'] > 0 and close['background'] > 0 and close['missingInk'] == close['missingBackground'] == 0, 'first native hovered close glyph/backing differs')
    need(proof.get('close') == close, 'reported hovered close pixels differ')


def verify_page(row, ident, url, kind, origin):
    page = row.get('page', {})
    need(row.get('id') == ident and integer(row.get('webContentsId'), 1) and page.get('url') == url
         and number(page.get('timeOrigin')) and page['timeOrigin'] > 0 and page.get('fixture') == kind
         and page.get('theme') == (COLORS['theme'] if kind == 'theme' else '') and page.get('icon') == origin+ROUTES['icon'], 'actual owned guest document/metadata differs')


def material_matrix(report, scene):
    """Resolve effective Glass from the independent on/off DWM reads for this window."""
    material = report.get('material')
    need(type(material) is dict and material.get('passed') is True and type(material.get('before')) is dict
         and material_reader.exact(material['before'], material.get('after')), 'missing or unrestored DWM observation')
    cases = material.get('cases')
    expected = [(theme, enabled) for theme in ('dark', 'light') for enabled in (True, False)]
    need(type(cases) is list and len(cases) == len(expected), 'both DWM themes and both panel settings are required')
    effective = {}
    for row, (theme, enabled) in zip(cases, expected):
        requested = {'top': enabled, 'bottom': enabled}
        need(type(row) is dict and row.get('theme') == theme and material_reader.exact(row.get('requested'), requested),
             'DWM theme or requested panels differ')
        state, observed = row.get('state'), row.get('observed')
        # Independently require the capture's PID and HWND, typed state, successful
        # setter, and type 3 whenever composition and accessibility permit Acrylic.
        material_reader.windows_material(state, observed, scene)
        need(state['theme'] == theme and material_reader.exact(state['requested'], requested)
             and 'material' in state and 'backdropType' in observed, 'DWM request or readback is incomplete')
        effective[theme, enabled] = state['effective']
    return effective


def verify_theme(ui, choice, effective):
    # Selecting Glass keeps the previous base theme (dark in the ordered matrix).
    theme = 'dark' if choice == 'glass' else choice
    panels = effective[theme, choice == 'glass']
    need(ui.get('choice') == choice and ui.get('theme') == theme
         and ui.get('glassTop') == str(panels['top']).lower()
         and ui.get('glassBottom') == str(panels['bottom']).lower(), 'actual theme/Glass differs from the native DWM cascade')


def verify(proof, report, directory, expected_url):
    need(type(proof) is dict and type(proof.get('schema')) is int and proof['schema'] == 1
         and proof.get('version') == '6.0.65' and proof.get('pid') == report['pid'] and integer(proof.get('pid'), 1)
         and all(proof.get(k) is True for k in ('passed', 'fixtureOnly', 'actualInstalled'))
         and all(proof.get(k) == report.get(k) for k in ('source', 'execution', 'package', 'installed'))
         and 'failure' not in proof and 'cleanupError' not in proof, 'installed source/process/package scope differs')
    original, origin = proof.get('original', {}), proof.get('origin')
    url = proof.get('originalURL', '')
    parsed = urlsplit(url)
    need(parsed.scheme == 'http' and parsed.hostname == '127.0.0.1' and parsed.port and not parsed.username and not parsed.password
         and origin == parsed.scheme+'://'+parsed.netloc and url == expected_url, 'owned original HTTP origin differs')
    need(type(original.get('epoch')) is str and re.fullmatch(r'[a-f0-9-]{36}', original['epoch']) and type(original.get('desktopId')) is str and original['desktopId'], 'original room ownership missing')
    need(original == proof.get('restored') and proof.get('retainedBefore') == proof.get('retainedAfter') and proof.get('retainedBefore'), 'original preferences/native pages were not restored')
    created = proof.get('created', [])
    need(type(created) is list and [r.get('kind') for r in created] == list(KINDS)
         and len({r.get('id') for r in created}) == 2 and all(r.get('id') not in original.get('ids', []) and r.get('url') == origin+ROUTES[r['kind']] for r in created), 'exact two owned fixture tabs required')
    ids = {r['kind']: r['id'] for r in created}
    setup = proof.get('headerSetup', {})
    anchor = original.get('classic') or original.get('slots', {}).get(original.get('active'))
    header_selector = '.tab-item[data-tab="'+str(anchor)+'"] .tab-title'
    after = setup.get('after', {})
    need(type(anchor) is str and anchor in original.get('ids', []) and setup.get('anchorId') == anchor and setup.get('selector') == header_selector
         and after.get('classic') == anchor and after.get('desktopId') == original['desktopId'] and after.get('epoch') == original['epoch']
         and after.get('tree') == original.get('tree') and after.get('slots') == original.get('slots')
         and type(after.get('header')) is list and len(after['header']) == len(set(after['header']))
         and all(ident in after['header'] for ident in [anchor, *ids.values()]), 'native original-tab setup did not expose fixture headers without changing the grid')
    inputs = proof.get('inputs', [])
    need(type(inputs) is list and inputs and inputs[0].get('selector') == header_selector and inputs[0].get('action') == 'click'
         and inputs[0].get('source') == 'User32' and inputs[0].get('pid') == report['pid'] and inputs[0].get('posted') is True
         and any(event.get('type') == 'click' and event.get('trusted') is True and event.get('matches') is True and event.get('selector') == header_selector
                 for event in inputs[0].get('events', [])), 'original visible tab must be the first trusted native click')
    cases = proof.get('cases', [])
    matrix = [(theme, kind, state) for theme in THEMES for kind in KINDS for state in STATES]
    need(type(cases) is list and [(r.get('theme'), r.get('kind'), r.get('state')) for r in cases] == matrix, 'complete ordered additive appearance/color/hover matrix required')
    mode, used, owners, epochs, page_owners = report['mode'], set(), {}, {}, {}
    for case in cases:
        need(case.get('origin') == origin and case.get('id') == ids[case['kind']] and case.get('otherId') == ids[KINDS[1-KINDS.index(case['kind'])]], 'scenario tab ownership differs')
        validate_observation(case.get('ui', {}), case)
        verify_page(case.get('page', {}), case['id'], origin+ROUTES[case['kind']], case['kind'], origin)
        epochs.setdefault(case['id'], case['epoch'])
        need(epochs[case['id']] == case['epoch'], 'matrix reloaded a fixture document')
        presentation = case.get('presentation', {})
        need(presentation.get('clock') == 'node performance.now milliseconds' and type(presentation.get('budgetMs')) is int and presentation['budgetMs'] == 5000
             and presentation.get('framesSource') == 'renderer requestAnimationFrame after settled active tab', 'first-native capture contract differs')
        times = [presentation.get(key) for key in ('startedAt', 'framesStartedAt', 'framesCompletedAt', 'nativeStartedAt', 'nativeCompletedAt', 'shellStartedAt', 'shellCompletedAt', 'finishedAt')]
        need(all(number(t) for t in times) and times == sorted(times) and times[1] < times[2] and times[3] < times[4] and times[5] < times[6] and times[-1]-times[0] < 5000, 'first native frame ordering/deadline differs')
        frames = presentation.get('rendererFrames', [])
        need(type(frames) is list and len(frames) == 2 and all(number(t) for t in frames) and frames[1] > frames[0], 'two actual settled frame boundaries required')
        scene = presentation.get('before', {})
        need(scene and scene == presentation.get('afterFrames') == presentation.get('afterNative') == presentation.get('afterShell'), 'actual scene changed during first-frame capture')
        need(scene.get('pid') == report['pid'] and integer(scene.get('webContentsId'), 1)
             and type(scene.get('hwnd')) is str and re.fullmatch(r'[1-9][0-9]*', scene['hwnd']) and int(scene['hwnd']) < 2**64
             and scene.get('visible') is True and scene.get('focused') is True
             and bounds(scene.get('bounds')) and bounds(scene.get('contentBounds')), 'actual owned Windows HWND differs')
        ui = scene.get('ui', {})
        validate_observation(ui, case)
        need(case['ui'] == ui and ui.get('desktopId') == original['desktopId'] and ui.get('epoch') == original['epoch'], 'observed scene escaped the original room/document context')
        if not owners:
            effective = material_matrix(report, scene)
        verify_theme(ui, case['theme'], effective)
        owner = (scene['webContentsId'], scene['hwnd'], ui.get('shell', {}).get('url'), ui.get('shell', {}).get('timeOrigin'))
        if owners:
            need(owners['owner'] == owner, 'shell document/window replaced during accent matrix')
        else:
            need(number(owner[3]) and owner[3] > 0, 'actual shell document identity missing')
            owners['owner'] = owner
        need(number(scene.get('zoom')) and scene['zoom'] > 0 and all(abs(ui['viewport'][key]*scene['zoom']-scene['contentBounds'][key]) < .01 for key in ('width', 'height')), 'actual viewport/window scale differs')
        pages = scene.get('pages', [])
        need([p.get('id') for p in pages] == [r['id'] for r in created], 'both original owned guests must remain present')
        for page, item in zip(pages, created):
            verify_page(page, item['id'], item['url'], item['kind'], origin)
            page_owners.setdefault(item['id'], page)
            need(page_owners[item['id']] == page, 'fixture guest was replaced during the matrix')
        need(case['page'] == page_owners[case['id']], 'scenario guest snapshot differs from native capture scene')
        pointer = case.get('pointer', {})
        selector = '.tab-item[data-tab="'+case['id']+'"] .tab-close' if case['state'] == 'close-hover' else None
        need(pointer.get('source') == 'User32' and pointer.get('pid') == report['pid'] and pointer.get('selector') == selector
             and pointer.get('bounds') == scene['contentBounds'] and pointer.get('zoom') == scene['zoom']
             and pointer.get('native', {}).get('postAccess') is True and type(pointer['native'].get('warpResult')) is int and pointer['native']['warpResult'] == 0, 'actual native hover input differs')
        b = scene['contentBounds']
        if selector:
            control = next(t for t in ui['tabs'] if t['id'] == case['id'])['close']['bounds']
            point = {'x': math.floor(b['x']+(control['x']+control['width']/2)*scene['zoom']+.5), 'y': math.floor(b['y']+(control['y']+control['height']/2)*scene['zoom']+.5)}
        else:
            point = {'x': math.floor(b['x']+b['width']-8+.5), 'y': math.floor(b['y']+b['height']-8+.5)}
        need(pointer.get('point') == pointer.get('actual') == point, 'actual cursor did not reach the observed control')
        images = {}
        for key, suffix in (('native', 'native'), ('reference', 'shell')):
            image = presentation.get(key, {})
            expected = mode+'-site-accent-'+case['theme']+'-'+case['kind']+'-'+case['state']+'-'+suffix+'.png'
            need(image.get('name') == expected and expected in fixed_names() and expected not in used, 'exact distinct site capture name required')
            used.add(expected)
            file = Path(directory)/expected
            need(file.is_file() and not file.is_symlink() and 10000 < file.stat().st_size <= 16*1024**2, 'ordinary bounded original site PNG required')
            raw = file.read_bytes()
            need(len(raw) == image.get('size') and hashlib.sha256(raw).hexdigest() == image.get('sha256'), 'site capture bytes changed')
            decoded = png.decode_png(raw)
            need(decoded['width'] == image.get('width') and decoded['height'] == image.get('height') and 800 <= decoded['width'] <= 8192 and 600 <= decoded['height'] <= 8192, 'site capture dimensions differ')
            if key == 'native':
                need(image.get('source') == 'Windows desktopCapturer screen crop' and image.get('pid') == report['pid'] and image.get('hwnd') == scene['hwnd'], 'first native capture ownership differs')
                C.verify_window_capture(image.get('nativeCapture'), pid=report['pid'], hwnd=scene['hwnd'], content=scene['contentBounds'],
                                        width=decoded['width'], height=decoded['height'], timeout_ms=3500)
            else:
                need(image.get('source') == 'owned shell capturePage after first native frame' and image.get('webContentsId') == scene['webContentsId'], 'later shell capture ownership differs')
            images[key] = decoded
        verify_pixels(case, images, ui)
    returns = proof.get('returns', [])
    need([r.get('theme') for r in returns] == list(THEMES), 'each theme must return to the original green tab')
    for row in returns:
        need(row.get('kind') == 'theme' and row.get('state') == 'idle' and row.get('id') == ids['theme'] and row.get('otherId') == ids['favicon'] and row.get('origin') == origin, 'native reselection identity differs')
        validate_observation(row.get('ui', {}), row)
        verify_theme(row['ui'], row['theme'], effective)
    events = proof.get('events', [])
    need(type(events) is list and 1 <= len(events) <= 64 and integer(proof.get('eventsDropped', 0)) and proof.get('eventsDropped', 0) == 0, 'complete bounded native metadata ledger required')
    for item in events:
        need(item.get('id') in ids.values() and integer(item.get('webContentsId'), 1) and integer(item.get('at'), 1)
             and item.get('webContentsId') == page_owners[item['id']]['webContentsId']
             and item.get('event') in ('did-change-theme-color', 'page-favicon-updated') and item.get('url') in {origin+ROUTES[k] for k in KINDS}, 'foreign/unbounded native metadata event')
        value = item.get('value')
        need((value is None or type(value) is str and re.fullmatch(r'#[0-9a-fA-F]{6}', value)) if item['event'] == 'did-change-theme-color'
             else type(value) is list and value == [origin+ROUTES['icon']], 'native metadata event payload differs')
    need(any(e['id'] == ids['theme'] and e['event'] == 'did-change-theme-color' and type(e['value']) is str and e['value'].lower() == COLORS['theme'] for e in events), 'actual native green theme event missing')
    for ident in ids.values():
        need(any(e['id'] == ident and e['event'] == 'page-favicon-updated' for e in events), 'actual native favicon event missing')
    same = proof.get('sameOrigin', {})
    need(same.get('id') == ids['theme'] and same.get('otherId') == ids['favicon'] and same.get('origin') == origin and same.get('kind') == 'favicon' and same.get('state') == 'idle', 'same-origin real navigation identity differs')
    validate_observation(same.get('ui', {}), same)
    verify_theme(same['ui'], THEMES[-1], effective)
    verify_page(same.get('before', {}), ids['theme'], origin+ROUTES['theme'], 'theme', origin)
    verify_page(same.get('after', {}), ids['theme'], origin+ROUTES['favicon'], 'favicon', origin)
    need(same['before'] == page_owners[ids['theme']], 'same-origin transition does not start at the measured original document')
    need(same['before']['webContentsId'] == same['after']['webContentsId'] and same['before']['page']['timeOrigin'] != same['after']['page']['timeOrigin']
         and integer(same.get('beforeEpoch'), 1) and same['beforeEpoch'] == epochs[ids['theme']]
         and next(m for m in same['ui']['models'] if m['id'] == ids['theme'])['siteColorEpoch'] > same['beforeEpoch'], 'actual document replacement/epoch missing')
    start, end = same.get('eventStart'), same.get('eventEnd')
    need(integer(start) and integer(end) and 0 < start <= end == len(events)
         and not any(e['id'] == ids['theme'] and e['event'] == 'page-favicon-updated' for e in events[start:end]), 'unchanged same-origin favicon was not actually deduplicated')
    inputs = proof.get('inputs', [])
    expected = collections.Counter({'#temperature-button': 3, '.pane.active .page-slot': 3,
                                    '.tab-item[data-tab="'+ids['theme']+'"] .tab-title': 6,
                                    '.tab-item[data-tab="'+ids['favicon']+'"] .tab-title': 3})
    expected.update({'[data-tone-theme="'+theme+'"]': 1 for theme in THEMES})
    expected.update({header_selector: 1})
    need(type(inputs) is list and len(inputs) == 19 and collections.Counter(e.get('selector') for e in inputs) == expected, 'exact additive native selection/theme controls differ')
    for event in inputs:
        need(event.get('source') == 'User32' and event.get('action') == 'click' and event.get('pid') == report['pid'] and event.get('posted') is True
             and any(row.get('type') == 'click' and row.get('trusted') is True and row.get('matches') is True and row.get('selector') == event.get('selector') for row in event.get('events', [])), 'native site-tab input was not trusted at its actual target')
    need(used == {name for name in fixed_names() if name.startswith(mode+'-')}, 'complete exact per-process site PNG inventory required')
    need({p.name for p in Path(directory).glob(mode+'-site-accent-*.png')} == used, 'unexpected or missing site-accent capture')
    return used
