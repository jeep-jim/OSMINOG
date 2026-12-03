#!/usr/bin/env python3
"""Regression checks for current installers in static HTML and open-tab metadata."""
from contextlib import redirect_stderr, redirect_stdout
from copy import deepcopy
import importlib.util
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve().parent


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, HERE / filename)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


builder = load('mouse_site_builder', 'build-site.py')
seo = load('mouse_site_seo', 'verify-seo.py')


class RendererTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.catalog = builder.load_catalog()
        cls.baseline = json.loads((HERE / 'downloads.json').read_text())

    def candidate(self, versions):
        manifest = deepcopy(self.baseline)
        for item, version in zip(manifest['files'], versions):
            old = item['filename'].split('-')[2]
            item['filename'] = item['filename'].replace(old, version)
            item['url'] = item['url'].replace(old, version)
        manifest['version'] = max(versions, key=lambda value: tuple(map(int, value.split('.'))))
        return manifest

    def render(self, directory, manifest):
        # The persistent server has only Python; a catalog exported by the runner
        # must be enough for rendering every language and checking the result.
        with patch.object(builder.subprocess, 'check_output', side_effect=AssertionError('Node must not run on the server')):
            with redirect_stdout(io.StringIO()):
                builder.build(directory, downloads=manifest, catalog=self.catalog)
                result = seo.Verifier(directory, downloads=manifest, catalog=self.catalog).run()
        self.assertEqual(result, 0)
        self.assertEqual(len(list(directory.rglob('*.html'))), 74)
        self.assertEqual(len(list(directory.glob('*/index.html'))), 72)
        self.assertTrue((directory / 'tv/vidaa/index.html').is_file())

    def test_diagnostic_exception_retains_noindex_same_origin_and_exact_page_inventory(self):
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / 'site'
            self.render(output, self.baseline)
            path = output / 'tv/vidaa/index.html'
            original = path.read_text()
            for changed, expected in (
                (original.replace('content="noindex"', 'content="index"'), 'explicitly noindex'),
                (original.replace('</body>', '<script src="https://invalid.example/probe.js"></script></body>'), 'same-origin'),
                (original.replace('href="/#downloads"', 'href="/#downloads" download="fake.apk"', 1), 'impersonate an installer'),
            ):
                with self.subTest(expected=expected):
                    path.write_text(changed)
                    verifier = seo.Verifier(output, downloads=self.baseline, catalog=self.catalog)
                    with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
                        self.assertEqual(verifier.run(), 1)
                    self.assertTrue(any(expected in error for error in verifier.errors))
            path.write_text(original)
            (output / 'unreviewed.html').write_text(original)
            verifier = seo.Verifier(output, downloads=self.baseline, catalog=self.catalog)
            with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
                self.assertEqual(verifier.run(), 1)
            self.assertTrue(any('unreviewed.html' in error for error in verifier.errors))

    def test_complete_upgrade_replaces_every_published_version(self):
        manifest = self.candidate(['6.0.37'] * 3)
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / 'site'
            self.render(output, manifest)
            for path in output.rglob('*'):
                if path.is_file() and path.suffix in {'.html', '.js', '.json'}:
                    self.assertNotIn('6.0.36', path.read_text(), str(path))
            document = seo.Document((output / 'ru/index.html').read_text())
            downloads = [node for node in document.tags('a') if node.attrs.get('data-platform')]
            self.assertEqual({node.attrs['download'] for node in downloads}, {item['filename'] for item in manifest['files']})
            self.assertTrue(all(node.attrs['href'] == '/downloads/' + node.attrs['download'] for node in downloads))
            self.assertIn('Предварительная версия 6.0.37', (output / 'ru/index.html').read_text())
            public = json.loads((output / 'downloads.json').read_text())
            self.assertEqual([item['platform'] for item in public['files']], ['macos', 'windows', 'linux'])
            self.assertTrue(all(item['url'].startswith('/downloads/') for item in public['files']))
            self.assertNotIn('github', (output / 'downloads-current.js').read_text().lower())
        self.assertIn('{version}', self.catalog['messages']['ru']['releaseLabel'])

    def test_one_platform_advances_without_mislabeling_other_installers(self):
        manifest = self.candidate(['6.0.37', '6.0.36', '6.0.36'])
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / 'site'
            self.render(output, manifest)
            for code in ['ru', 'en', 'ar']:
                document = seo.Document((output / code / 'index.html').read_text())
                footer = next(node for node in document.elements if node.attrs.get('data-i18n') == 'releaseLabel')
                self.assertEqual(footer.text(), 'macOS 6.0.37 · Windows 6.0.36 · Linux 6.0.36')
                graph = json.loads(next(node.text() for node in document.tags('script') if node.attrs.get('type') == 'application/ld+json'))['@graph']
                software = [node for node in graph if node['@type'] == 'SoftwareApplication']
                self.assertEqual(len(software), 3)
                expected = {'macOS (Apple Silicon)': '6.0.37', 'Windows (x64)': '6.0.36', 'Linux (x64)': '6.0.36'}
                self.assertEqual({node['operatingSystem']: node['softwareVersion'] for node in software}, expected)

    def test_verifier_rejects_old_button_and_injected_public_script(self):
        manifest = self.candidate(['6.0.37'] * 3)
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / 'site'
            self.render(output, manifest)
            path = output / 'ru/index.html'
            path.write_text(path.read_text().replace('/downloads/Mouse-Browser-6.0.37-mac-arm64.dmg', '/downloads/Mouse-Browser-6.0.36-mac-arm64.dmg'))
            script = output / 'downloads-current.js'
            script.write_text(script.read_text() + 'window.location="https://invalid.example";\n')
            verifier = seo.Verifier(output, downloads=manifest, catalog=self.catalog)
            with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
                self.assertEqual(verifier.run(), 1)
            self.assertTrue(any('download' in error for error in verifier.errors))
            self.assertTrue(any('only the public JSON assignment' in error for error in verifier.errors))

    def test_workspace_demo_is_localized_and_retired_comparison_is_absent(self):
        manifest = self.candidate(['6.0.40'] * 3)
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / 'site'
            self.render(output, manifest)
            self.assertEqual(self.catalog['messages']['ru']['demoTitle'], 'Визуальный пример работы столов и сетки окон')
            self.assertFalse((output / 'browser-logos').exists())
            self.assertFalse((output / 'browser-comparison.js').exists())
            self.assertFalse((output / 'browser-comparison.css').exists())
            for code in self.catalog['messages']:
                document = seo.Document((output / code.lower() / 'index.html').read_text())
                heading = next(node for node in document.tags('h2') if node.attrs.get('id') == 'workspace-demo-heading')
                self.assertEqual(heading.text(), self.catalog['messages'][code]['demoTitle'])
                self.assertFalse(any('data-browser-choice' in node.attrs or 'data-browser-reference' in node.attrs for node in document.elements))
                self.assertFalse(any(key.startswith('compare') for key in self.catalog['messages'][code]))
            css = (output / 'showcase.css').read_text()
            self.assertIn('var(--display-font)', css.split('.workspace-demo-heading', 1)[1].split('}', 1)[0])

    def test_retired_comparison_links_and_controls_are_rejected(self):
        manifest = self.candidate(['6.0.40'] * 3)
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / 'site'
            self.render(output, manifest)
            path = output / 'ru/index.html'
            source_url = 'https://support.google.com/chrome/answer/16971124'
            injection = '<div id="comparison-evidence"><a class="comparison-source" href="' + source_url + '" target="_blank" rel="noopener noreferrer">Retired source</a><button data-browser-choice="chrome">Chrome</button></div>'
            path.write_text(path.read_text().replace('</body>', injection + '</body>'))
            verifier = seo.Verifier(output, downloads=manifest, catalog=self.catalog)
            with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
                self.assertNotEqual(verifier.run(), 0)
            self.assertTrue(any('external page link' in error for error in verifier.errors))
            self.assertTrue(any('retired browser comparison controls remain' in error for error in verifier.errors))

    def test_rejects_duplicate_platform_and_incorrect_global_version(self):
        for invalid in [self.candidate(['6.0.37', '6.0.36', '6.0.36']), self.candidate(['6.0.37'] * 3)]:
            if invalid['files'][1]['filename'].startswith('Mouse-Browser-6.0.36'):
                invalid['version'] = '6.0.36'
            else:
                invalid['files'][2] = deepcopy(invalid['files'][0])
            with self.assertRaises(AssertionError):
                builder.public_downloads(invalid)

    def test_install_help_exception_does_not_allow_external_downloads_or_assets(self):
        manifest = self.candidate(['6.0.37'] * 3)
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / 'site'
            self.render(output, manifest)
            path = output / 'ru/index.html'
            html = path.read_text()
            # Even an approved help URL cannot become a download. A lookalike
            # host, a link outside the help dialog, and an external image fail.
            html = html.replace('class="install-source"', 'download="setup.exe" class="install-source"', 1)
            html = html.replace('</body>', '''
<a class="install-source" href="https://support.apple.com.invalid.example/102445" target="_blank" rel="noopener noreferrer">Help</a>
<a class="install-source" href="https://support.apple.com/102445" target="_blank" rel="noopener noreferrer">Outside dialog</a>
<img src="https://support.apple.com/102445" alt="External asset">
</body>''')
            path.write_text(html)
            verifier = seo.Verifier(output, downloads=manifest, catalog=self.catalog)
            with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
                self.assertEqual(verifier.run(), 1)
            self.assertEqual(sum('external page link' in error for error in verifier.errors), 3)
            self.assertTrue(any('asset must use a root-absolute same-origin path' in error for error in verifier.errors))


if __name__ == '__main__':
    unittest.main()
