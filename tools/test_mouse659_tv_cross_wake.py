import copy
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest


SPEC = importlib.util.spec_from_file_location('mouse659_cross', Path(__file__).with_name('mouse659-tv-cross.py'))
CROSS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(CROSS)


def observation():
    activity = {'className': 'black.mouse.home.tv.TvActivity', 'identity': 42, 'stage': 'RESUMED',
                'finishing': False, 'destroyed': False, 'windowFocused': True,
                'decorAttached': True, 'decorShown': True,
                'controller': {'visible': True, 'initialized': True, 'resumePairPresent': False,
                               'clientPresent': False, 'epoch': 4}}
    node = {'className': 'android.widget.Button', 'resourceName': 'tv_saved', 'bounds': [0, 0, 200, 80],
            'visible': True, 'clickable': True, 'enabled': True}
    snapshot = {'phase': 'failed-before-cleanup', 'elapsedMs': 71000, 'activitiesTruncated': False,
                'activities': [activity], 'screenOn': True, 'powerInteractive': True, 'keyguardLocked': False,
                'deviceLocked': False, 'secureConfigured': True, 'activeWindowPresent': True,
                'nodesTruncated': False, 'nodes': [node]}
    return {'schema': 'mouse659-cross-wake-ui/v1', 'fixtureOnly': True, 'passive': True,
            'lifecycleLimit': 32, 'snapshotLimit': 2, 'activityLimit': 4, 'nodeLimit': 128,
            'depthLimit': 16, 'byteLimit': 262144, 'lifecycleTruncated': False,
            'lifecycle': [dict(copy.deepcopy(activity), elapsedMs=60000)], 'snapshots': [snapshot]}


class Phone:
    package = 'black.mouse.home.debug'

    def __init__(self, value):
        self.raw = json.dumps(value).encode()

    def remote_dir(self, nonce):
        assert nonce == 'a' * 32
        return '/owned/tv-cross/' + nonce

    def private_path(self, path):
        return path

    def adb(self, *args, **kwargs):
        assert args == ('exec-out', 'run-as', self.package, 'cat', '/owned/tv-cross/' + 'a' * 32 + '/phone-wake-diagnostics.json')
        assert kwargs == {'timeout': 5, 'check': False}
        return self.raw


class WakeDiagnosticAllowlistTest(unittest.TestCase):
    def test_retains_only_actual_lifecycle_flags_and_structural_ui_observation(self):
        value = observation()
        with tempfile.TemporaryDirectory() as directory:
            name = CROSS.export_wake_diagnostics(Phone(value), 'a' * 32, Path(directory))
            self.assertEqual(json.loads((Path(directory) / name).read_text()), value)

    def test_rejects_credentials_text_endpoints_or_pair_contents_at_every_level(self):
        for location, key in [('root', 'pin'), ('activity', 'endpoint'), ('controller', 'pair'),
                              ('snapshot', 'description'), ('node', 'text')]:
            with self.subTest(location=location), tempfile.TemporaryDirectory() as directory:
                value = observation()
                target = {'root': value, 'activity': value['snapshots'][0]['activities'][0],
                          'controller': value['lifecycle'][0]['controller'], 'snapshot': value['snapshots'][0],
                          'node': value['snapshots'][0]['nodes'][0]}[location]
                target[key] = 'PRIVATE_FIXTURE_VALUE'
                with self.assertRaises(AssertionError):
                    CROSS.export_wake_diagnostics(Phone(value), 'a' * 32, Path(directory))
                self.assertEqual(list(Path(directory).iterdir()), [])

    def test_refuses_unbounded_or_mistyped_metadata_and_unknown_resources(self):
        for mutation in ('size', 'nodes', 'activities', 'lifecycle', 'epoch', 'resource', 'bounds', 'elapsed'):
            with self.subTest(mutation=mutation), tempfile.TemporaryDirectory() as directory:
                value = observation()
                if mutation == 'nodes': value['snapshots'][0]['nodes'] *= 129
                elif mutation == 'activities': value['snapshots'][0]['activities'] *= 5
                elif mutation == 'lifecycle': value['lifecycle'] *= 33
                elif mutation == 'epoch': value['lifecycle'][0]['controller']['epoch'] = True
                elif mutation == 'resource': value['snapshots'][0]['nodes'][0]['resourceName'] = 'unowned.app:id/pin'
                elif mutation == 'bounds': value['snapshots'][0]['nodes'][0]['bounds'][0] = 65537
                elif mutation == 'elapsed': value['snapshots'][0]['elapsedMs'] = -1
                phone = Phone(value)
                if mutation == 'size': phone.raw = b' ' * 262145
                with self.assertRaises(AssertionError):
                    CROSS.export_wake_diagnostics(phone, 'a' * 32, Path(directory))
                self.assertEqual(list(Path(directory).iterdir()), [])


if __name__ == '__main__':
    unittest.main()
