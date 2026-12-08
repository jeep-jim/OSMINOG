import importlib.util
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('mouse_identity65_install', Path(__file__).with_name('install65-identity.py'))
install = importlib.util.module_from_spec(spec)
spec.loader.exec_module(install)


def existing(root):
    current = root / 'current'
    return f'''[Unit]
Description=Mouse identity
[Service]
WorkingDirectory={current}
ExecStart={current}/runtime/bin/node --max-old-space-size=96 {current}/services/mouse-identity/main.cjs
Environment=MOUSE_ID_DATA_DIR={root}/identity
Environment=MOUSE_ID_PORT=8788
Environment=MOUSE_ID_TRUST_LOOPBACK_PROXY=1
MemoryMax=256M
NoNewPrivileges=yes
'''


class IdentityOnlyInstallTests(unittest.TestCase):
    def test_changes_only_existing_identity_entry_point(self):
        root = install.ROOT
        before = existing(root)
        release = root / 'releases' / ('1' * 40)
        after = install.identity_unit(before, release)
        self.assertEqual(after, before.replace(str(root / 'current'), str(release)))
        self.assertNotIn('mouse-flash', after)
        second = root / 'releases' / ('2' * 40)
        self.assertEqual(install.identity_unit(after, second), before.replace(str(root / 'current'), str(second)))

    def test_foreign_or_ambiguous_identity_units_are_rejected_before_writing(self):
        root = install.ROOT
        source = existing(root)
        for value in [source.replace('/current/runtime/bin/node', '/current/runtime/bin/sh'), source + 'ExecStart=/bin/true\n', source.replace('MOUSE_ID_PORT=8788', 'MOUSE_ID_PORT=8888'), source.replace('/identity\n', '/foreign\n'), source.replace(str(root / 'current'), '/other/current'), source.replace(' --max-old-space-size=96 ', ' ')]:
            with self.subTest(unit=value):
                with self.assertRaises(RuntimeError):
                    install.identity_unit(value, root / 'releases' / ('1' * 40))
        for release in [root / 'current', root / 'releases' / 'latest', Path('/other/releases') / ('1' * 40)]:
            with self.assertRaises(RuntimeError):
                install.identity_unit(source, release)

    def test_private_atomic_replacement_keeps_other_files_and_owner(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            broker = root / 'mouse-flash-broker.service'
            broker.write_bytes(b'untouched broker')
            unit = root / 'mouse-identity.service'
            install.atomic_private(unit, b'old')
            install.atomic_private(unit, b'new')
            self.assertEqual(unit.read_bytes(), b'new')
            self.assertEqual(unit.stat().st_mode & 0o777, 0o600)
            install.own_path(unit, private=True)
            self.assertEqual(broker.read_bytes(), b'untouched broker')
            linked = root / 'linked'
            linked.symlink_to(unit)
            with self.assertRaises(RuntimeError):
                install.own_path(linked)

    def test_running_release_requires_exact_process_arguments_and_every_reviewed_file(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = '1' * 40
            release = root / 'releases' / source
            units = root / 'units'
            units.mkdir()
            files = {}
            for name in ['runtime/bin/node', 'services/mouse-identity/main.cjs'] + ['services/mouse-identity/fixture' + str(i) + '.cjs' for i in range(38)]:
                file = release / name
                file.parent.mkdir(parents=True, exist_ok=True)
                data = name.encode()
                install.atomic_private(file, data)
                files[name] = {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
            manifest = {'schema': 1, 'source': source, 'features': install.FEATURES, 'files': files}
            install.atomic_private(release / 'manifest.json', json.dumps(manifest).encode())
            unit = install.identity_unit(existing(root), release, root)
            install.atomic_private(units / 'mouse-identity.service', unit.encode())
            snapshot = {'units': {'mouse-identity': {'MainPID': '123'}}, 'public': {'persistentDeviceSessions': 1}}
            original_read = Path.read_bytes
            argv = [str(release / 'runtime/bin/node').encode(), b'--max-old-space-size=96', str(release / 'services/mouse-identity/main.cjs').encode()]

            def read(file):
                return b'\0'.join(argv) + b'\0' if str(file) == '/proc/123/cmdline' else original_read(file)

            with patch.object(install.os, 'readlink', return_value=str(release / 'runtime/bin/node')), patch.object(Path, 'read_bytes', read):
                proof = install.verify_running_release(snapshot, source, root, units)
                self.assertEqual(proof['identityVerifiedFiles'], 40)
                self.assertEqual(proof['identitySource'], source)
                self.assertEqual((units / 'mouse-identity.service').read_text(), unit)
                argv[2] = b'/another/main.cjs'
                with self.assertRaises(RuntimeError):
                    install.verify_running_release(snapshot, source, root, units)
                argv[2] = str(release / 'services/mouse-identity/main.cjs').encode()
                (release / 'services/mouse-identity/main.cjs').write_bytes(b'changed')
                with self.assertRaises(RuntimeError):
                    install.verify_running_release(snapshot, source, root, units)


if __name__ == '__main__':
    unittest.main()
