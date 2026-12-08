#!/usr/bin/env python3
"""Independent Windows65 start-page source and actual PNG verification."""
from pathlib import Path
import importlib.util
import math
import re


def load(filename):
    spec = importlib.util.spec_from_file_location('windows65_start_' + filename.replace('-', '_').replace('.', '_'), Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


base = load('mouse665-windows-renderer-shared.py')


START_CASES = [('dark-wide', 'dark', 'dusk', 1400, 1000), ('light-wide', 'light', 'dusk', 1400, 1000),
               ('dark-plain', 'dark', 'plain', 960, 850), ('light-narrow', 'light', 'plain', 380, 720),
               ('dark-room-tile', 'dark', 'dusk', 240, 190)]


def verify_start_pixels(raw, geometry):
    pixels = load('mouse-631-acceptance.py')
    bitmap = pixels.decode_png(raw, 'new-tab renderer screenshot')
    viewport = geometry.get('viewport', {})
    base.need((bitmap['width'], bitmap['height']) == (viewport.get('width'), viewport.get('height')),
              'new-tab screenshot must keep its actual viewport and scale')
    def rect(name):
        value = geometry.get(name, {})
        base.need(set(value) == {'x', 'y', 'width', 'height'} and all(base.number(n) for n in value.values())
                  and value['width'] > 0 and value['height'] > 0 and value['x'] >= 0 and value['y'] >= 0
                  and value['x'] + value['width'] <= bitmap['width'] + .01 and value['y'] + value['height'] <= bitmap['height'] + .01,
                  'new-tab control must remain inside its actual viewport')
        return value
    form, provider = rect('form'), rect('provider')
    for fraction in (.15, .33, .5, .66, .85):
        rgba = pixels.pixel(bitmap, math.floor(form['x'] + form['width'] * fraction), math.floor(form['y'] + 5))
        base.need(all(abs(a - b) <= 2 for a, b in zip(rgba, (248, 250, 252, 255))), 'new-tab search lost its opaque light surface')
    colors = [(66, 133, 244), (52, 168, 83), (251, 188, 5), (234, 67, 53)]
    counts = [0] * len(colors)
    for y in range(math.ceil(provider['y']), math.floor(provider['y'] + provider['height'])):
        for x in range(math.ceil(provider['x']), math.floor(provider['x'] + provider['width'])):
            rgba = pixels.pixel(bitmap, x, y)
            for index, color in enumerate(colors):
                if rgba[3] == 255 and all(abs(a - b) <= 2 for a, b in zip(rgba[:3], color)): counts[index] += 1
    base.need(all(count >= 2 for count in counts), 'new-tab screenshot does not contain the four-color Google graphic')
    return {'googleColorPixels': counts, 'opaqueSearchSamples': 5}


def verify_start_page(directory, tree, binding):
    directory, tree = Path(directory), Path(tree)
    value = base.read(base.regular(directory, 'start-ui.json'))
    base.renderer_identity(value, 'win32')
    base.need(value.get('chromiumSandbox') is True, 'new-tab Chromium sandbox must remain enabled')
    sheets = re.findall(r'<link rel="stylesheet" href="([\w-]+\.css)">', (tree / 'desktop/mouse/index.html').read_text())
    names = ['tools/mouse-start-ui-check.cjs', 'desktop/mouse/index.html', 'desktop/mouse/start.js', 'desktop/mouse/start-icons.js',
             'desktop/mouse/search-suggestions.js', 'desktop/mouse/icon-contrast.js', 'desktop/mouse/search-providers/google.svg'] + ['desktop/mouse/' + name for name in sheets]
    hashes = {name: base.digest(tree / name) for name in names}
    base.need(value.get('schema') == 1 and value.get('passed') is True and value.get('fixtureOnly') is True
              and value.get('realRenderer') is True and value.get('actualNative') is False and value.get('source') == binding
              and value.get('sourceFiles') == hashes, 'new-tab renderer source, stylesheet order or run binding differs')
    rows, screenshots = value.get('cases', []), value.get('screenshots', [])
    base.need(len(rows) == len(screenshots) == len(START_CASES), 'all new-tab themes and narrow room geometries are required')
    verified = []
    for row, proof, (name, theme, background, width, height) in zip(rows, screenshots, START_CASES):
        geometry, interaction = row.get('geometry', {}), row.get('interaction', {})
        base.need((row.get('name'), row.get('theme'), row.get('background')) == (name, theme, background)
                  and row.get('passed') is True and geometry.get('rendererPlatform') == geometry.get('hostPlatform') == 'win32'
                  and geometry.get('viewport') == {'width': width, 'height': height}, 'new-tab scenario or actual host/DOM platform differs')
        form = geometry.get('form', {})
        base.need(base.number(form.get('height')) and form['height'] >= 50 and base.number(geometry.get('radius'))
                  and geometry['radius'] >= form['height'] / 2 and base.number(geometry.get('overflow')) and geometry['overflow'] <= 1
                  and geometry.get('input', {}).get('width', 0) >= 70, 'new-tab field is cramped or horizontally clipped')
        if width >= 960:
            base.need(form.get('height') == 60 and form.get('width', 0) >= 700 and geometry.get('font') == 16, 'wide new-tab search must retain its generous size')
        base.need(geometry.get('surface') == 'rgb(248, 250, 252)' and geometry.get('ink') == 'rgb(51, 65, 85)'
                  and geometry.get('google') == 'search-providers/google.svg' and '<svg' in geometry.get('fallback', '')
                  and geometry.get('cardBackground') not in (None, '', 'transparent', 'rgba(0, 0, 0, 0)')
                  and len(geometry.get('images', [])) == 8 and all(image == {'decoded': True, 'filter': 'none'} for image in geometry['images']),
                  'new-tab graphic icons, legible cards or unmodified favicon colors differ')
        base.need(interaction.get('navigations') == [{'value': 'мышь browser', 'pane': 'p1'}] and interaction.get('errors') == []
                  and interaction.get('choices') == ([{'id': 'open-a', 'pane': 'p1'}] if width >= 960 else [])
                  and interaction.get('engine') == ('bing' if width >= 960 else 'google')
                  and interaction.get('keyboardFocusRestored') is (True if width >= 960 else None)
                  and interaction.get('iconOnlineRecovered') is (True if width >= 960 else None),
                  'new-tab direct search, provider selection, keyboard focus or open-tab action differs')
        file = base.exact(directory, proof, name + '.png')
        verified.append({'name': name, 'screenshot': base.identity(directory, name + '.png'), 'pixels': verify_start_pixels(file.read_bytes(), geometry)})
    return {'schema': 1, 'passed': True, 'fixtureOnly': True, 'actualNative': False, 'rendererPlatform': 'win32', 'source': binding,
            'sourceFiles': hashes, 'cases': verified, 'summary': base.identity(directory, 'start-ui.json')}
