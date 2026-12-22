"""Temporary directory tests only: do not reach production."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import release_catalog as catalog

spec = importlib.util.spec_from_file_location('retention_sync', Path(__file__).with_name('sync-releases.py'))
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)

def item(platform, version):
    definition = catalog.ALL_PLATFORMS[platform]
    name = definition.get('prefix', 'Mouse-Browser-') + version + '-' + definition['suffix']
    payload = name.encode()
    return {'filename': name, 'size': len(payload), 'sha256': hashlib.sha256(payload).hexdigest(),
            'url': catalog.DOWNLOAD_BASE + definition['tag'].format(version=version) + '/' + name}

def public(private):
    def record(i):
        platform, version = catalog.filename_details(i['filename'])
        return {**i, 'platform': platform, 'version': version, 'url': '/downloads/' + i['filename']}
    return {'schema': 1, 'version': private['version'], 'files': [record(i) for i in private['files']],
            **{key:record(private[key]) for key in catalog.OPTIONAL_PLATFORMS if key in private}}

class RetentionTests(unittest.TestCase):
    def setUp(self):
        self.folder=tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        root=Path(self.folder.name).resolve()
        self.base,self.public=root/'own',root/'public'
        self.identity='1'*40
        self.manifest={'version':'6.0.148','files':[item('macos','6.0.148'),item('windows','6.0.143'),item('linux','6.0.143')],
                       'android':item('android','6.0.72'),'androidTv':item('androidTv','1.0.1')}
        self.old=[]
        self.keep=[]
        for path in (self.base,self.public):
            downloads=path/'downloads'
            downloads.mkdir(parents=True)
            active=path/'releases'/self.identity
            active.mkdir(parents=True)
            (active/'downloads.json').write_text(json.dumps(public(self.manifest)))
            (path/'current').symlink_to('releases/'+self.identity)
            history=path/'releases'/('2'*40)/'downloads'
            history.mkdir(parents=True)
            for platform,current in catalog.platform_files(self.manifest).items():
                dest=downloads/current['filename']
                dest.write_bytes(dest.name.encode())
                self.keep.append(dest)
                version='1.0.0' if platform=='androidTv' else '6.0.1'
                prior=downloads/item(platform,version)['filename']
                prior.write_bytes(b'old')
                linked=history/prior.name
                os.link(prior,linked)
                self.old.extend([prior,linked])
            for name in (item('macos','6.0.150')['filename'],'unrelated.zip'):
                extra=downloads/name
                extra.write_bytes(b'keep')
                self.keep.append(extra)
        (self.base/'downloads'/'manifest.json').write_text(json.dumps(self.manifest))
        self.patch=patch.multiple(sync,BASE=self.base,PUBLIC=self.public)
        self.patch.start()
        self.addCleanup(self.patch.stop)

    def test_removes_only_strictly_older_installer_links_all_platforms(self):
        with patch.object(sync,'retention_public_check') as live:
            self.assertEqual(sync.retain_installers(self.manifest,self.identity),20)
        self.assertEqual(live.call_count,2)
        self.assertTrue(all(p.exists() for p in self.keep))
        self.assertTrue(all(not p.exists() for p in self.old))

    def test_failed_public_check_preserves_every_old_package(self):
        with patch.object(sync,'retention_public_check',side_effect=ValueError('unavailable')):
            with self.assertRaisesRegex(ValueError,'unavailable'):
                sync.retain_installers(self.manifest,self.identity)
        self.assertTrue(all(p.exists() for p in self.old))

    def test_corrupted_current_bytes_preserve_every_old_package(self):
        self.keep[0].write_bytes(b'bad')
        with patch.object(sync,'retention_public_check') as live:
            with self.assertRaisesRegex(ValueError,'size mismatch'):
                sync.retain_installers(self.manifest,self.identity)
        self.assertTrue(all(p.exists() for p in self.old))
        live.assert_not_called()

    def test_old_named_symlink_is_refused_not_followed(self):
        self.old[0].unlink()
        self.old[0].symlink_to(self.keep[0])
        with patch.object(sync,'retention_public_check'):
            with self.assertRaisesRegex(ValueError,'Unsafe installer path'):
                sync.retain_installers(self.manifest,self.identity)
        self.assertTrue(all(p.exists() for p in self.old))
