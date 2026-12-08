import importlib.util
from pathlib import Path
import tempfile
import unittest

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


if __name__ == '__main__':
    unittest.main()
