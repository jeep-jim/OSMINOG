"""Refuse native glass claims without measured pixels, geometry and exact scope."""
import copy
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('home60_native', Path(__file__).with_name('mouse660-android-native.py'))
native = importlib.util.module_from_spec(spec)
spec.loader.exec_module(native)

def proof():
    row = dict(pageBounds=[0, 0, 1080, 2400], addressBounds=[32, 2100, 1048, 2240],
               drawerBounds=[0, 700, 1080, 2400], roomWindows=2, accountWindows=3,
               frames=5, framesBeforeTheme=0, samplePixels=60000, maxSamplePixels=73728,
               sourceRoughness=32.0, blurredRoughness=4.0)
    for key in ('pageEdgeToEdge', 'systemBarsTransparent', 'homeMenuHidden', 'tvPageControlsAbsent',
                'addressFaviconVisible', 'roomCountMatches', 'drawerOpensUpward', 'blurPixelsVerified'):
        row[key] = True
    value = dict(schema='mouse-home60-glass/v1', fixture=True, physicalPhoneVerified=False, passed=True,
                 themes=[dict(row, theme='light'), dict(row, theme='dark', frames=10, framesBeforeTheme=5)], searchProviderCount=12, passwordDialogFlags=8192)
    for key in ('passwordEyeVerified', 'passwordMaskedOnBackground', 'passwordWindowSecure', 'passwordDialogSecure',
                'searchCatalogVerified', 'portComponentsAbsent'):
        value[key] = True
    return value

class GlassEvidence(unittest.TestCase):
    def test_complete_measured_both_theme_fixture(self):
        native.verify_glass_proof(proof())

    def test_boolean_claim_cannot_replace_actual_blur_measurements(self):
        for key, value in [('sourceRoughness', float('nan')), ('sourceRoughness', True),
                           ('sourceRoughness', 0), ('blurredRoughness', float('inf')),
                           ('blurredRoughness', 12), ('blurredRoughness', -1),
                           ('frames', 0), ('framesBeforeTheme', 5), ('framesBeforeTheme', True), ('samplePixels', 0), ('maxSamplePixels', 73729)]:
            data = proof(); data['themes'][0][key] = value
            with self.subTest(key=key, value=value), self.assertRaises(AssertionError):
                native.verify_glass_proof(data)

    def test_cropped_page_wrong_room_count_and_drawer_are_refused(self):
        for key, value in [('pageBounds', [0, 140, 1080, 2400]),
                           ('pageBounds', [0, 0, 1080, 2100]), ('drawerBounds', [0, 2200, 1080, 2400]),
                           ('accountWindows', 2), ('roomWindows', 0), ('roomWindows', True)]:
            data = proof(); data['themes'][0][key] = value
            with self.subTest(key=key), self.assertRaises(AssertionError):
                native.verify_glass_proof(data)

    def test_theme_scope_password_and_search_cannot_be_omitted(self):
        data = proof(); data['themes'].pop()
        with self.assertRaises(AssertionError): native.verify_glass_proof(data)
        for key, value in [('physicalPhoneVerified', True), ('searchProviderCount', 11),
                           ('passwordMaskedOnBackground', False), ('passwordWindowSecure', False), ('passwordDialogSecure', False), ('passwordDialogFlags', 0)]:
            data = proof(); data[key] = value
            with self.subTest(key=key), self.assertRaises(AssertionError): native.verify_glass_proof(data)

if __name__ == '__main__': unittest.main()
