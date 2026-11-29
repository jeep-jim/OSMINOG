"""Synthetic installation-binding rejection tests; no claim of native execution."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('mouse645_windows_runner', Path(__file__).with_name('mouse-645-windows-verify.py'))
S = importlib.util.module_from_spec(spec)
spec.loader.exec_module(S)


class Windows645Binding(unittest.TestCase):
    def test_requires_the_successful_exact_installed_binary(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            executable = root / 'installed fixture.exe'
            executable.write_bytes(b'synthetic binding contract only')
            record = {'ok': True, 'version': '6.0.45', 'platform': 'win32', 'arch': 'x64',
                      'checks': {'installation': {'executable': str(executable), 'executableSha256': S.sha(executable)}}}
            report = root / 'mouse-windows-verification.json'
            report.write_text(json.dumps(record), encoding='utf-8')
            self.assertEqual(S.installed_executable(root), executable)
            for key, value in [('ok', False), ('version', '6.0.42'), ('platform', 'darwin'), ('arch', 'arm64')]:
                report.write_text(json.dumps({**record, key: value}), encoding='utf-8')
                with self.assertRaises(ValueError):
                    S.installed_executable(root)
            report.write_text(json.dumps(record), encoding='utf-8')
            executable.write_bytes(b'changed since installation acceptance')
            with self.assertRaisesRegex(ValueError, 'no longer matches'):
                S.installed_executable(root)


if __name__ == '__main__':
    unittest.main()
