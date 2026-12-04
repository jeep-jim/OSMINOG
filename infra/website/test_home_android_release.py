#!/usr/bin/env python3
"""Independent Android publication cannot alter the three desktop channel contracts."""
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

import release_catalog as catalog
from test_release_catalog import endpoints, manifest
from test_renderer import builder, seo


def home(version='6.0.54'):
    name = 'Mouse-Home-' + version + '-Android.apk'
    payload = ('synthetic APK transfer fixture ' + version).encode()
    return {'filename': name, 'url': catalog.DOWNLOAD_BASE + 'mouse-home-android-v' + version + '/' + name,
            'size': len(payload), 'sha256': hashlib.sha256(payload).hexdigest()}


def add_home_endpoints(values, item):
    version = catalog.filename_details(item['filename'])[1]
    values[catalog.RAW_BASE + catalog.ANDROID['feed']] = {
        'schema': 1, 'platform': 'android', 'arch': 'universal', 'version': version,
        'applicationId': 'black.mouse.home', 'versionCode': 654, 'minSdk': 26,
        'signerSha256': catalog.ANDROID_SIGNER, 'url': item['url'], 'size': item['size'],
        'digest': 'sha256:' + item['sha256'], 'publishedAt': '2026-12-01T00:00:00Z'}
    values[catalog.API_BASE + 'mouse-home-android-v' + version] = {
        'tag_name': 'mouse-home-android-v' + version, 'draft': False, 'prerelease': True,
        'published_at': '2026-12-01T00:00:00Z', 'assets': [{'name': item['filename'],
            'browser_download_url': item['url'], 'size': item['size'],
            'digest': 'sha256:' + item['sha256'], 'state': 'uploaded'}]}


class AndroidReleaseTests(unittest.TestCase):
    def test_first_home_release_preserves_desktop_and_roundtrips_public_catalog(self):
        current = manifest(); values = endpoints(current); item = home()
        add_home_endpoints(values, item)
        result, reports = catalog.resolve_releases(current, lambda url: deepcopy(values[url]))
        self.assertEqual(result['files'], current['files'])
        self.assertEqual(result['version'], current['version'])
        self.assertEqual(result['android'], item)
        self.assertIn('UPDATE android 6.0.54', reports)
        public = builder.public_downloads(result)
        self.assertEqual(len(public['files']), 3)
        self.assertEqual(public['android']['platform'], 'android')
        self.assertEqual(catalog.public_to_manifest(public), result)

    def test_wrong_signer_or_package_and_incomplete_asset_never_publish_home(self):
        current = manifest()
        for key, bad in [('signerSha256', '0' * 64), ('applicationId', 'black.mouse.port'), ('minSdk', 21)]:
            with self.subTest(key=key):
                values = endpoints(current); add_home_endpoints(values, home())
                values[catalog.RAW_BASE + catalog.ANDROID['feed']][key] = bad
                result, reports = catalog.resolve_releases(current, lambda url: deepcopy(values[url]))
                self.assertEqual(result, current)
                self.assertTrue(any(report.startswith('UNAVAILABLE android ') for report in reports))
        values = endpoints(current); add_home_endpoints(values, home())
        values[catalog.API_BASE + 'mouse-home-android-v6.0.54']['assets'][0]['digest'] = 'sha256:' + '0' * 64
        result, _ = catalog.resolve_releases(current, lambda url: deepcopy(values[url]))
        self.assertEqual(result, current)

    def test_no_home_downgrade_or_changed_same_version_bytes(self):
        current = manifest(); current['android'] = home()
        for item in (home('6.0.53'), {**home(), 'sha256': '0' * 64}):
            values = endpoints(manifest()); add_home_endpoints(values, item)
            result, _ = catalog.resolve_releases(current, lambda url: deepcopy(values[url]))
            self.assertEqual(result, current)

    def test_android_cannot_replace_desktop_or_escape_domain(self):
        value = manifest(); value['files'][0] = home()
        with self.assertRaises(ValueError): catalog.validate_manifest(value)
        value = manifest(); value['android'] = {**home(), 'url': 'https://example.test/app.apk'}
        with self.assertRaises(ValueError): catalog.validate_manifest(value)

    def test_actual_renderer_and_deployer_accept_only_bound_android_record(self):
        value = manifest(); value['android'] = home()
        original = deepcopy(value)
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary); source = path / 'downloads.json'; source.write_text(json.dumps(value))
            result = subprocess.run(['bash', str(Path(__file__).with_name('deploy.sh')), '--validate-downloads', str(source)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            output = path / 'site'; catalog_data = builder.load_catalog()
            builder.build(output, downloads=value, catalog=catalog_data)
            self.assertEqual(seo.Verifier(output, downloads=value, catalog=catalog_data).run(), 0)
            russian = (output / 'index.html').read_text()
            self.assertIn('data-home-download="android"', russian)
            self.assertIn('/downloads/' + value['android']['filename'], russian)
            self.assertIn('Mouse · Android', russian)
            self.assertNotIn('iOS и Android — скоро', russian)
            expected = builder.public_downloads(original)
            self.assertEqual(json.loads((output / 'downloads.json').read_text()), expected)
            self.assertEqual(value, original)
            pages = [output / 'index.html'] + [output / item['code'].lower() / 'index.html' for item in catalog_data['languages']]
            for page in pages:
                with self.subTest(page=page.relative_to(output)):
                    document = seo.Document(page.read_text())
                    android = [node for node in document.tags('a') if node.attrs.get('data-home-download') == 'android']
                    self.assertEqual(len(android), 1)
                    anchor = android[0]
                    names = [node for node in document.tags('span') if node.attrs.get('class') == 'download-name'
                             and any(parent is anchor for parent in node.ancestors())]
                    self.assertEqual([node.text() for node in names], ['Mouse · Android'])
                    self.assertIn('Mouse · Android ' + expected['android']['version'], anchor.attrs['aria-label'])
                    self.assertNotIn('Дом Мауса', anchor.attrs['aria-label'])
                    self.assertNotIn('Mouse Home', anchor.attrs['aria-label'])
                    self.assertEqual(anchor.attrs['href'], expected['android']['url'])
                    self.assertEqual(anchor.attrs['download'], expected['android']['filename'])
                    desktop = {node.attrs['data-platform']: (node.attrs['download'], node.attrs['href'])
                               for node in document.tags('a') if node.attrs.get('data-platform')}
                    self.assertEqual(desktop, {item['platform']: (item['filename'], item['url']) for item in expected['files']})


if __name__ == '__main__':
    unittest.main()
