#!/usr/bin/env python3
"""Synthetic TV channel fixtures; never publishes an APK or claims device acceptance."""
from copy import deepcopy
import json
from pathlib import Path
import tempfile
import unittest

import release_catalog as catalog
from test_download_publication import DEPLOY_NS, VERIFY_NS, tv_item
from test_home_android_release import add_home_endpoints, home
from test_release_catalog import endpoints, manifest
from test_renderer import builder, seo


def current_downloads():
    value = manifest({'macos': '6.0.56', 'windows': '6.0.56', 'linux': '6.0.42'})
    value['android'] = home('6.0.57')
    return value


def tv(version='1.0.0'):
    return tv_item(('Synthetic TV APK fixture ' + version).encode(), version)


def channel_endpoints(current, item=None):
    values = endpoints({'version': current['version'], 'files': current['files']})
    if 'android' in current:
        add_home_endpoints(values, current['android'])
    if item is None:
        return values
    version = catalog.filename_details(item['filename'])[1]
    published = '2026-12-03T00:00:00Z'
    values[catalog.RAW_BASE + catalog.ANDROID_TV['feed']] = {
        'schema': 1, 'platform': 'android', 'arch': 'universal', 'version': version,
        'applicationId': 'black.mouse.tv', 'versionCode': 1, 'minSdk': 26,
        'signerSha256': catalog.ANDROID_SIGNER, 'url': item['url'], 'size': item['size'],
        'digest': 'sha256:' + item['sha256'], 'publishedAt': published,
        'physicalTvVerified': False, 'fullAcceptance': False,
    }
    tag = 'mouse-tv-android-v' + version
    values[catalog.API_BASE + tag] = {
        'tag_name': tag, 'draft': False, 'prerelease': True, 'published_at': published,
        'assets': [{'name': item['filename'], 'browser_download_url': item['url'],
                    'size': item['size'], 'digest': 'sha256:' + item['sha256'], 'state': 'uploaded'}],
    }
    return values


class MouseTvReleaseTests(unittest.TestCase):
    def resolve(self, current, values):
        return catalog.resolve_releases(current, lambda url: deepcopy(values[url]))

    def test_absent_optional_feed_preserves_all_published_downloads(self):
        current = current_downloads()
        result, reports = self.resolve(current, channel_endpoints(current))
        self.assertEqual(result, current)
        self.assertTrue(any(report.startswith('UNAVAILABLE androidTv ') for report in reports))

    def test_first_tv_release_roundtrips_without_affecting_existing_versions(self):
        current, item = current_downloads(), tv()
        result, reports = self.resolve(current, channel_endpoints(current, item))
        self.assertEqual(result, {**current, 'androidTv': item})
        self.assertIn('UPDATE androidTv 1.0.0', reports)
        public = builder.public_downloads(result)
        self.assertEqual(public['version'], '6.0.56')
        self.assertEqual(public['android']['version'], '6.0.57')
        self.assertEqual(public['androidTv']['version'], '1.0.0')
        self.assertEqual(len(public['files']), 3)
        self.assertEqual(catalog.public_to_manifest(public), result)
        self.assertEqual(DEPLOY_NS['parse_downloads'](json.dumps(result).encode()), result)
        self.assertEqual(DEPLOY_NS['public_downloads'](result), public)
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / 'downloads.json'
            path.write_text(json.dumps(result))
            self.assertEqual(VERIFY_NS['read_download_manifest'](path), (result, public))

    def test_wrong_package_signer_platform_or_asset_does_not_publish_tv(self):
        current = current_downloads()
        for field, invalid in (('applicationId', 'black.mouse.home'), ('signerSha256', '0' * 64),
                               ('platform', 'androidTv'), ('arch', 'arm64'), ('minSdk', 21),
                               ('versionCode', True), ('url', tv()['url'].replace('/OSMINOG-Releases/', '/wrong/'))):
            with self.subTest(field=field):
                values = channel_endpoints(current, tv())
                values[catalog.RAW_BASE + catalog.ANDROID_TV['feed']][field] = invalid
                result, reports = self.resolve(current, values)
                self.assertEqual(result, current)
                self.assertTrue(any(report.startswith('UNAVAILABLE androidTv ') for report in reports))
        values = channel_endpoints(current, tv())
        values[catalog.API_BASE + 'mouse-tv-android-v1.0.0']['assets'][0]['digest'] = 'sha256:' + '0' * 64
        self.assertEqual(self.resolve(current, values)[0], current)

    def test_tv_is_retained_on_absence_downgrade_or_same_version_mutation(self):
        current = {**current_downloads(), 'androidTv': tv('1.0.1')}
        for item in (None, tv(), {**tv('1.0.1'), 'sha256': '0' * 64}):
            with self.subTest(item=item):
                self.assertEqual(self.resolve(current, channel_endpoints(current, item))[0], current)
        next_desktop = current_downloads()
        next_desktop['files'] = manifest({'macos': '6.0.57', 'windows': '6.0.56', 'linux': '6.0.42'})['files']
        next_desktop['version'] = '6.0.57'
        self.assertEqual(self.resolve(current, channel_endpoints(next_desktop))[0],
                         {**next_desktop, 'androidTv': current['androidTv']})

    def test_tv_cannot_occupy_home_or_desktop_slot(self):
        for location in ('desktop', 'android', 'androidTv'):
            value = current_downloads()
            if location == 'desktop':
                value['files'][0] = tv()
            elif location == 'android':
                value['android'] = tv()
            else:
                value['androidTv'] = value['android']
            with self.subTest(location=location):
                with self.assertRaises(ValueError):
                    catalog.validate_manifest(value)
                with self.assertRaises(SystemExit):
                    DEPLOY_NS['parse_downloads'](json.dumps(value).encode())

    def test_all_languages_have_exact_tv_card_only_when_verified_record_exists(self):
        catalog_data = builder.load_catalog()
        for present in (False, True):
            downloads = current_downloads()
            if present:
                downloads['androidTv'] = tv()
            original = deepcopy(downloads)
            with self.subTest(tv=present), tempfile.TemporaryDirectory() as temporary:
                output = Path(temporary) / 'site'
                builder.build(output, downloads=downloads, catalog=catalog_data)
                self.assertEqual(seo.Verifier(output, downloads=downloads, catalog=catalog_data).run(), 0)
                self.assertEqual(downloads, original)
                public = builder.public_downloads(downloads)
                self.assertEqual(json.loads((output / 'downloads.json').read_text()), public)
                pages = [output / 'index.html'] + [output / language['code'].lower() / 'index.html'
                                                   for language in catalog_data['languages']]
                self.assertEqual(len(pages), 73)
                for page in pages:
                    html = page.read_text()
                    document = seo.Document(html)
                    links = [node for node in document.tags('a') if node.attrs.get('data-tv-download') == 'androidTv']
                    pickers = [node for node in document.tags('details') if node.attrs.get('class') == 'tv-platform-picker']
                    vidaa_links = [node for node in document.tags('a') if node.attrs.get('data-tv-platform') == 'vidaa']
                    self.assertEqual(len(links), int(present), page)
                    self.assertEqual(len(pickers), int(present), page)
                    self.assertEqual(len(vidaa_links), int(present), page)
                    self.assertIn('platform-icon android-icon', html)
                    if present:
                        language = document.tags('html')[0].attrs['lang']
                        russian = language == 'ru'
                        summary = next(node for node in document.tags('summary') if node.parent is pickers[0])
                        self.assertIn('Mouse TV', summary.text())
                        self.assertIn('Выбрать платформу' if russian else 'Choose platform', summary.text())
                        self.assertNotIn('open', pickers[0].attrs)
                        self.assertNotIn('href', summary.attrs)
                        self.assertIn(pickers[0], list(links[0].ancestors()))
                        self.assertIn(pickers[0], list(vidaa_links[0].ancestors()))
                        self.assertEqual(links[0].attrs['class'], 'download')
                        self.assertEqual(links[0].attrs['href'], public['androidTv']['url'])
                        self.assertEqual(links[0].attrs['download'], public['androidTv']['filename'])
                        self.assertIn('Android TV / Google TV', links[0].text())
                        self.assertIn('Mouse TV', links[0].text())
                        self.assertIn('Mouse TV 1.0.0', links[0].attrs['aria-label'])
                        self.assertIn('Mouse TV {version}', links[0].attrs['data-tv-aria-template'])
                        self.assertNotIn('VIDAA', links[0].text())
                        versions = [node for node in document.tags('span') if 'data-tv-version' in node.attrs]
                        self.assertEqual(len(versions), 1)
                        self.assertEqual(versions[0].text(), 'v' + public['androidTv']['version'])
                        self.assertIs(versions[0].parent.parent, links[0].parent)
                        self.assertEqual(vidaa_links[0].attrs['href'], '/tv/vidaa/?lang=' + ('ru' if russian else 'en'))
                        self.assertIn('VIDAA', vidaa_links[0].text())
                        self.assertIn('Проверка совместимости' if russian else 'Compatibility check', vidaa_links[0].text())
                        self.assertNotIn('download', vidaa_links[0].attrs)
                        self.assertNotIn('APK', vidaa_links[0].text())
                    else:
                        self.assertNotIn('Mouse-TV-', html)


if __name__ == '__main__':
    unittest.main(verbosity=2)
