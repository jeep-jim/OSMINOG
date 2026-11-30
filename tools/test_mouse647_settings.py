import copy
import importlib.util
import unittest
from pathlib import Path


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(file))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


S = load('overlay647', 'mouse-647-settings-acceptance.py')
T = load('pixels647_unit', 'test_mouse640_settings.py')


def sample(theme='light'):
    # Synthetic unit evidence only. This is never an installed-app report.
    bounds = {'x': 0, 'y': 0, 'width': 16, 'height': 16}
    native = [{'tabId': n, 'webContentsId': n, 'bounds': bounds, 'viewBounds': bounds, 'parentBounds': None,
               'actualBounds': bounds, 'visible': True, 'parentVisible': True, 'cachedVisible': True, 'attached': True} for n in (1, 2)]
    identities = [{**{k: 'owned-' + str(n) for k in ('id', 'index', 'desk', 'webContentsId', 'url', 'navigationEpoch', 'identity', 'timeOrigin', 'field', 'scrollX', 'scrollY', 'cookie')}, 'ticks': 10} for n in (1, 2)]
    guest = {'viewport': {'width': 16, 'height': 16}, 'mask': None, 'author': {'filter': 'contrast(1)'}, 'clicks': [],
             'witness': {'point': {'x': 2, 'y': 5}, 'color': 'rgb(37, 143, 191)'}}
    shell = {'start': {'slotBounds': bounds}, 'overlay': True, 'settingsOpen': True, 'dimmed': True,
             'settings': {'backdropFilter': 'none'}, 'mask': {'backdropFilter': 'none', 'backgroundColor': 'rgba(255, 255, 255, 0.5)' if theme == 'light' else 'rgba(0, 0, 0, 0.5)'},
             'witness': {'point': {'x': 2, 'y': 20}, 'color': 'rgb(37, 143, 191)'},
             'chromeWitnesses': [{'id': name, 'point': {'x': 1, 'y': y}} for name, y in [('mouse-646-top-witness', 1), ('mouse-646-bottom-witness', 30)]]}
    row = {'native': native, 'guest': guest, 'readback': shell, 'identities': identities, 'clicks': [], 'outsideDismissed': {'readback': {'settingsOpen': False}}}
    return {'theme': theme, 'before': copy.deepcopy(row), 'settings': copy.deepcopy(row), 'after': copy.deepcopy(row)}


def capture(theme='light', color=None):
    value = sample(theme)
    expected = (146, 199, 223, 255) if theme == 'light' else (19, 72, 96, 255)
    blob = T.png(32, 32, lambda x, y: color or expected)
    name = 'mouse-637-sidebar-settings-' + theme + '.png'
    bounds = {'x': 0, 'y': 0, 'width': 32, 'height': 32}
    record = {'filename': name, 'displayFilename': name[:-4] + '-display.png', 'source': 'globalCapture.acquire(display)',
              'kind': 'screen', 'backend': 'synthetic-unit-only', 'sha256': S.P.digest(blob), 'displaySha256': S.P.digest(blob),
              'display': {'bounds': bounds}, 'contentBounds': bounds, 'cropPixels': bounds,
              'mapping': {'originX': 0, 'originY': 0, 'scaleX': 1, 'scaleY': 1}}
    files = {name: blob, record['displayFilename']: blob}
    return value, record, files


class SettingsOverlayTests(unittest.TestCase):
    def test_boundaries_reject_moved_hidden_reloaded_or_restyled_pages(self):
        for theme in ('light', 'dark'):
            S.geometry(sample(theme))
        mutations = [lambda s: s['settings']['native'][0]['bounds'].update(width=15),
                     lambda s: s['settings']['native'][0].update(visible=False),
                     lambda s: s['settings']['guest']['viewport'].update(width=14),
                     lambda s: s['settings']['identities'][0].update(timeOrigin='new-document'),
                     lambda s: s['settings']['readback']['mask'].update(backdropFilter='blur(6px)'),
                     lambda s: s['settings']['readback']['mask'].update(backgroundColor='rgba(0, 0, 0, 0.14)'),
                     lambda s: s['settings']['guest'].update(mask={'fake': True}),
                     lambda s: s['settings'].update(clicks=[{'trusted': True}])]
        for mutate in mutations:
            value = sample()
            mutate(value)
            with self.assertRaises(ValueError):
                S.geometry(value)

    def test_real_png_reader_uses_fixed_theme_colors_instead_of_claimed_success(self):
        for theme in ('light', 'dark'):
            value, record, files = capture(theme)
            self.assertEqual(S.native_pixels(files.__getitem__, record, value), record['filename'])
            for color in [(37, 143, 191, 255), (32, 123, 164, 255), (70, 70, 70, 255)]:
                value, record, files = capture(theme, color)
                with self.assertRaisesRegex(ValueError, '50 percent'):
                    S.native_pixels(files.__getitem__, record, value)

    def test_changed_hash_crop_or_mapping_is_rejected(self):
        for mutate in [lambda r: r.update(sha256='0' * 64), lambda r: r['cropPixels'].update(width=30),
                       lambda r: r['mapping'].update(scaleX=2)]:
            value, record, files = capture()
            mutate(record)
            with self.assertRaises(ValueError):
                S.native_pixels(files.__getitem__, record, value)


if __name__ == '__main__':
    unittest.main()
