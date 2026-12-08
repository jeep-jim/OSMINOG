"""Version65 must reject the historical held-snapshot Home presentation."""
import importlib.util
from pathlib import Path
import unittest


spec = importlib.util.spec_from_file_location('mouse665_home', Path(__file__).with_name('mouse665-macos-core.py'))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)


class LiveHomePresentation(unittest.TestCase):
    def test_live_native_presentation_accepts_only_no_hold_and_no_snapshot(self):
        value = {'kind': 'live-overlay', 'usesLivePages': True, 'holdsNative': False,
                 'heldToken': False, 'backdropImages': 0, 'domSnapshots': 0}
        reader.verify_home_presentation(value)
        mutations = [('kind', 'snapshot'), ('usesLivePages', False), ('usesLivePages', 1),
                     ('holdsNative', True), ('holdsNative', 0), ('heldToken', True),
                     ('backdropImages', 1), ('backdropImages', False), ('domSnapshots', 1),
                     ('domSnapshots', False), ('domSnapshots', '0')]
        for key, changed in mutations:
            with self.subTest(key=key, changed=changed), self.assertRaises((RuntimeError, ValueError)):
                reader.verify_home_presentation({**value, key: changed})
        for missing in value:
            with self.subTest(missing=missing), self.assertRaises((RuntimeError, ValueError)):
                reader.verify_home_presentation({key: item for key, item in value.items() if key != missing})
        with self.assertRaises((RuntimeError, ValueError)):
            reader.verify_home_presentation(None)


if __name__ == '__main__':
    unittest.main()
