"""Exercise the real receive/install code with only its fixed roots rebased.

These are local filesystem publication fixtures, not a claim about live nginx.
The archive and installer operations, hardlinks, immutable checks, and current
switches run unchanged. No root account, service changes, or network is used.
"""
import ast
from contextlib import redirect_stdout
import copy
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import patch

from test_download_publication import DEPLOY, catalog, home_item, mixed, source, tv_item


class AndroidDownloadRoute(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='mouse-apk-route-')
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.own = self.root / 'own'
        self.public = self.root / 'public'
        self.downloads = self.own / 'downloads'
        self.downloads.mkdir(parents=True)
        self.public.mkdir()
        self.host = self.root / 'nginx-existing.conf'
        self.host.write_text('# Existing host is only detected, never changed.\n')
        self.desktop = mixed()
        for entry in self.desktop['files']:
            path = self.downloads / entry['filename']
            path.write_bytes(b'installer bytes used only in isolated regression')
            path.chmod(0o644)
        self.manifest = copy.deepcopy(self.desktop)
        android = home_item(b'')
        # Larger than the static MAX_FILE limit: a repeated deployment must
        # hash the APK as a stream, without placing it in the static payload.
        digest = hashlib.sha256()
        size = 0
        with (self.downloads / android['filename']).open('wb') as output:
            block = b'PK\x03\x04' + bytes(range(256)) * 4096
            for _ in range(11):
                output.write(block)
                digest.update(block)
                size += len(block)
        (self.downloads / android['filename']).chmod(0o644)
        android.update(size=size, sha256=digest.hexdigest())
        self.manifest['android'] = android
        replacements = {
            '/opt/osminog/website': str(self.own),
            '/opt/osminog/website/downloads': str(self.downloads),
            '/var/www/mouse.black': str(self.public),
            '/etc/nginx/conf.d/mouse.black.conf': str(self.host),
        }

        class RebaseRoots(ast.NodeTransformer):
            def visit_Constant(self, node):
                if isinstance(node.value, str) and node.value in replacements:
                    return ast.copy_location(ast.Constant(replacements[node.value]), node)
                return node

        tree = RebaseRoots().visit(ast.parse(source))
        self.receive_code = compile(ast.fix_missing_locations(tree), str(DEPLOY), 'exec')
        self.packages = {}

    def package(self, identity, manifest):
        if identity not in self.packages:
            site = self.root / ('site-' + identity)
            site.mkdir()
            (site / 'index.html').write_text('<html><body>Isolated APK publication fixture</body></html>')
            (site / 'downloads.json').write_text(json.dumps(catalog(manifest)))
            archive = self.root / (identity + '.tar.gz')
            result = subprocess.run(['bash', str(DEPLOY), '--package', str(site), identity, str(archive)],
                                    capture_output=True, text=True, check=False)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            with tarfile.open(archive) as entries:
                self.assertFalse(any(entry.name.startswith('downloads/') for entry in entries))
            self.packages[identity] = archive
        return self.packages[identity]

    def receive(self, identity, manifest):
        archive = self.package(identity, manifest)
        (self.downloads / 'manifest.json').write_text(json.dumps(manifest))
        argv = ['deploy', '--receive', identity, str(archive), hashlib.sha256(archive.read_bytes()).hexdigest()]
        real_read = Path.read_bytes

        def no_apk_read_bytes(path):
            self.assertNotEqual(path.suffix.lower(), '.apk', 'APK must be hashed as a bounded stream')
            return real_read(path)

        output = io.StringIO()
        with patch.object(sys, 'argv', argv), patch.object(Path, 'read_bytes', no_apk_read_bytes), redirect_stdout(output):
            exec(self.receive_code, {'__name__': '__main__'})
        self.assertIn('deployment_status=CONTENT_PUBLISHED', output.getvalue())

    def point_to(self, root, identity):
        link = root / '.fixture-current'
        link.symlink_to('releases/' + identity)
        os.replace(link, root / 'current')

    def test_real_receive_exposes_only_catalog_apk_before_switch_and_reuses_large_hardlink(self):
        old, new = 'a' * 40, 'b' * 40
        self.receive(old, self.desktop)
        desktop_inodes = {entry['filename']: (self.public / 'downloads' / entry['filename']).stat().st_ino
                          for entry in self.desktop['files']}
        entry = self.manifest['android']
        self.assertGreater(entry['size'], 10 * 1024 * 1024)
        real_replace = os.replace
        switches = []

        def observed_replace(source_path, destination):
            destination = Path(destination)
            if destination.name == 'current':
                root = destination.parent
                incoming = Path(source_path).resolve(strict=True)
                apk = incoming / 'downloads' / entry['filename']
                self.assertTrue(apk.is_file())
                self.assertFalse(apk.is_symlink())
                self.assertTrue(apk.samefile(root / 'downloads' / entry['filename']))
                switches.append(root)
            return real_replace(source_path, destination)

        with patch.object(os, 'replace', observed_replace):
            self.receive(new, self.manifest)
        self.assertEqual(switches, [self.own, self.public])
        published = self.public / 'current/downloads' / entry['filename']
        original = published.stat()
        with published.open('rb') as stream:
            digest = hashlib.file_digest(stream, 'sha256').hexdigest()
        self.assertEqual((published.stat().st_size, digest), (entry['size'], entry['sha256']))
        self.assertEqual([path.name for path in published.parent.iterdir()], [entry['filename']])
        self.assertEqual(json.loads((self.public / 'current/downloads.json').read_text()), catalog(self.manifest))
        self.receive(new, self.manifest)
        self.assertEqual((published.stat().st_ino, published.stat().st_mtime_ns), (original.st_ino, original.st_mtime_ns))
        self.assertEqual(desktop_inodes, {name: (self.public / 'downloads' / name).stat().st_ino for name in desktop_inodes})
        self.assertEqual(self.host.read_text(), '# Existing host is only detected, never changed.\n')

    def test_corrupt_public_source_never_switches_public_current(self):
        old, new = 'a' * 40, 'b' * 40
        self.receive(old, self.desktop)
        entry = self.manifest['android']
        bad = self.public / 'downloads' / entry['filename']
        shutil.copyfile(self.downloads / entry['filename'], bad)
        with bad.open('r+b') as stream:
            stream.write(b'BAD!')
        with self.assertRaisesRegex(SystemExit, 'installer checksum differs'):
            self.receive(new, self.manifest)
        self.assertEqual((self.public / 'current').readlink().as_posix(), 'releases/' + old)
        self.assertFalse((self.public / 'releases' / new).exists())

    def test_release_download_directory_symlink_is_rejected(self):
        old, new = 'a' * 40, 'b' * 40
        self.receive(old, self.desktop)
        self.receive(new, self.manifest)
        release = self.public / 'releases' / new
        (release / 'downloads').rename(release / 'unsafe-target')
        (release / 'downloads').symlink_to('unsafe-target', target_is_directory=True)
        self.point_to(self.public, old)
        with self.assertRaisesRegex(SystemExit, 'existing release has a symlink'):
            self.receive(new, self.manifest)
        self.assertEqual((self.public / 'current').readlink().as_posix(), 'releases/' + old)

    def test_equal_bytes_are_insufficient_without_the_verified_hardlink(self):
        old, new = 'a' * 40, 'b' * 40
        self.receive(old, self.desktop)
        self.receive(new, self.manifest)
        entry = self.manifest['android']
        apk = self.public / 'releases' / new / 'downloads' / entry['filename']
        apk.unlink()
        shutil.copyfile(self.public / 'downloads' / entry['filename'], apk)
        self.point_to(self.public, old)
        with self.assertRaisesRegex(SystemExit, 'not the verified hardlink'):
            self.receive(new, self.manifest)
        self.assertEqual((self.public / 'current').readlink().as_posix(), 'releases/' + old)

    def test_unlisted_apk_cannot_be_added_to_an_immutable_release(self):
        old, new = 'a' * 40, 'b' * 40
        self.receive(old, self.desktop)
        self.receive(new, self.manifest)
        extra = self.public / 'releases' / new / 'downloads/Mouse-Home-6.0.55-Android.apk'
        extra.write_bytes(b'unlisted installer fixture')
        self.point_to(self.public, old)
        with self.assertRaisesRegex(SystemExit, 'existing immutable release differs'):
            self.receive(new, self.manifest)
        self.assertEqual((self.public / 'current').readlink().as_posix(), 'releases/' + old)

    def test_tv_only_and_both_apks_are_verified_hardlinks_before_current_switch(self):
        content = b'Synthetic separate TV APK bytes'
        television = tv_item(content)
        (self.downloads / television['filename']).write_bytes(content)
        (self.downloads / television['filename']).chmod(0o644)
        for include_home, identity in ((False, 'c' * 40), (True, 'd' * 40)):
            manifest = copy.deepcopy(self.manifest if include_home else self.desktop)
            manifest['androidTv'] = television
            expected = [television] + ([manifest['android']] if include_home else [])
            real_replace = os.replace
            switches = []

            def observed_replace(source_path, destination):
                destination = Path(destination)
                if destination.name == 'current':
                    root = destination.parent
                    incoming = Path(source_path).resolve(strict=True)
                    for entry in expected:
                        apk = incoming / 'downloads' / entry['filename']
                        self.assertTrue(apk.is_file())
                        self.assertTrue(apk.samefile(root / 'downloads' / entry['filename']))
                    switches.append(root)
                return real_replace(source_path, destination)

            with self.subTest(home=include_home), patch.object(os, 'replace', observed_replace):
                self.receive(identity, manifest)
            self.assertEqual(switches, [self.own, self.public])
            self.assertEqual({path.name for path in (self.public / 'current/downloads').iterdir()},
                             {entry['filename'] for entry in expected})
            self.assertEqual(json.loads((self.public / 'current/downloads.json').read_text()), catalog(manifest))
            before = (self.public / 'current/downloads' / television['filename']).stat().st_ino
            self.receive(identity, manifest)
            self.assertEqual((self.public / 'current/downloads' / television['filename']).stat().st_ino, before)


if __name__ == '__main__':
    unittest.main(verbosity=2)
