"""Synthetic refusal checks; these are not native or renderer acceptance."""
import copy
import importlib.util
from pathlib import Path
import unittest
import binascii
import struct
import zlib


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


R = load('mouse665-windows-start-evidence.py')

def PNG(width, height, data):
    def chunk(kind, value):
        return struct.pack('>I', len(value))+kind+value+struct.pack('>I', binascii.crc32(kind+value)&0xffffffff)
    rows = b''.join(b'\0'+data[y*width*4:(y+1)*width*4] for y in range(height))
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR', struct.pack('>IIBBBBB', width,height,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(rows))+chunk(b'IEND',b'')


def fixture():
    width, height = 240, 190
    data = bytearray(bytes((248, 250, 252, 255)) * width * height)
    colors = [(66, 133, 244), (52, 168, 83), (251, 188, 5), (234, 67, 53)]
    for index, color in enumerate(colors):
        for y in range(32, 48):
            for x in range(40 + index * 5, 44 + index * 5):
                offset = (y * width + x) * 4
                data[offset:offset + 4] = bytes((*color, 255))
    geometry = {'viewport': {'width': width, 'height': height}, 'form': {'x': 10, 'y': 10, 'width': 220, 'height': 60},
                'provider': {'x': 40, 'y': 30, 'width': 24, 'height': 24}}
    return geometry, data, lambda: PNG(width, height, data)


class StartPixels(unittest.TestCase):
    def test_independent_png_bytes_contain_both_the_opaque_search_and_all_four_logo_colors(self):
        geometry, _, encode = fixture()
        self.assertEqual(R.verify_start_pixels(encode(), geometry), {'googleColorPixels': [64, 64, 64, 64], 'opaqueSearchSamples': 5})

    def test_text_initial_gray_or_missing_brand_colors_cannot_pass_as_the_google_graphic(self):
        geometry, data, encode = fixture()
        for y in range(32, 48):
            for x in range(40, 44):
                offset = (y * 240 + x) * 4
                data[offset:offset + 4] = bytes((70, 70, 70, 255))
        with self.assertRaisesRegex(ValueError, 'four-color'):
            R.verify_start_pixels(encode(), geometry)

    def test_one_dark_or_transparent_search_sample_refuses_the_claimed_light_field(self):
        for rgba in ((20, 30, 40, 255), (248, 250, 252, 0)):
            geometry, data, encode = fixture()
            offset = (15 * 240 + 43) * 4
            data[offset:offset + 4] = bytes(rgba)
            with self.assertRaisesRegex(ValueError, 'opaque light'):
                R.verify_start_pixels(encode(), geometry)

    def test_resized_foreign_viewport_clipped_logo_and_bad_crc_are_refused(self):
        geometry, _, encode = fixture()
        for key, change in [('viewport', {'width': 241}), ('provider', {'x': -1}), ('form', {'height': 300})]:
            value = copy.deepcopy(geometry)
            value[key].update(change)
            with self.assertRaises(ValueError): R.verify_start_pixels(encode(), value)
        raw = bytearray(encode()); raw[-1] ^= 1
        with self.assertRaisesRegex(ValueError, 'checksum'): R.verify_start_pixels(bytes(raw), geometry)


if __name__ == '__main__':
    unittest.main()
