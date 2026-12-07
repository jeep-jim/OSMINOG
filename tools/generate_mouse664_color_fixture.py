"""Reproducible owned SDR reference: LittleCMS, independent of the JS ICC writer.

Run on a host with liblcms2 and Pillow. No user photographs or external assets.
The HEIC bytes and reference pixels originate in our existing synthetic fixture.
"""
import ctypes as C
import ctypes.util
import hashlib
import io
import json
import subprocess
from pathlib import Path
from PIL import Image, ImageCms


class xyY(C.Structure):
    _fields_ = [('x', C.c_double), ('y', C.c_double), ('Y', C.c_double)]


class Triple(C.Structure):
    _fields_ = [('Red', xyY), ('Green', xyY), ('Blue', xyY)]


def main():
    root = Path(__file__).resolve().parent / 'fixtures/mouse664-windows-images'
    cms = C.CDLL(ctypes.util.find_library('lcms2'))
    cms.cmsBuildTabulatedToneCurve16.argtypes = [C.c_void_p, C.c_uint32, C.POINTER(C.c_uint16)]
    cms.cmsBuildTabulatedToneCurve16.restype = C.c_void_p
    cms.cmsCreateRGBProfile.argtypes = [C.POINTER(xyY), C.POINTER(Triple), C.POINTER(C.c_void_p)]
    cms.cmsCreateRGBProfile.restype = C.c_void_p
    cms.cmsSetProfileVersion.argtypes = [C.c_void_p, C.c_double]
    cms.cmsSaveProfileToMem.argtypes = [C.c_void_p, C.c_void_p, C.POINTER(C.c_uint32)]
    cms.cmsCloseProfile.argtypes = [C.c_void_p]
    cms.cmsFreeToneCurve.argtypes = [C.c_void_p]
    table = (C.c_uint16 * 4096)(*[round((x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4) * 65535) for x in (i / 4095 for i in range(4096))])
    curve = cms.cmsBuildTabulatedToneCurve16(None, 4096, table)
    curves = (C.c_void_p * 3)(curve, curve, curve)
    white = xyY(.3127, .3290, 1)
    primaries = Triple(xyY(.68, .32, 1), xyY(.265, .69, 1), xyY(.15, .06, 1))
    profile = cms.cmsCreateRGBProfile(C.byref(white), C.byref(primaries), curves)
    assert profile and curve
    try:
        cms.cmsSetProfileVersion(profile, 2.1)
        size = C.c_uint32()
        assert cms.cmsSaveProfileToMem(profile, None, C.byref(size))
        buffer = C.create_string_buffer(size.value)
        assert cms.cmsSaveProfileToMem(profile, buffer, C.byref(size))
        icc = bytearray(buffer.raw[:size.value])
        # Fixed date in an otherwise unchanged generated profile.
        for i, value in enumerate([2026, 12, 7, 0, 0, 0]):
            icc[24 + i * 2:26 + i * 2] = value.to_bytes(2, 'big')
        (root / 'display-p3-lcms.icc').write_bytes(icc)
    finally:
        cms.cmsCloseProfile(profile)
        cms.cmsFreeToneCurve(curve)
    # Raw decoded pixels are produced by the exact WASM decoder in the same
    # synthetic fixture; color conversion itself is independently LittleCMS.
    decoded = subprocess.check_output(['node', '-e', "const fs=require('node:fs');process.stdout.write(require('./mouse-heif-decode.cjs').decodeHeif(fs.readFileSync('../tools/fixtures/mouse664-windows-images/portrait.heic')).png)"], cwd=Path(__file__).resolve().parents[1] / 'desktop')
    raw = Image.open(io.BytesIO(decoded)).convert('RGB')
    converted = ImageCms.profileToProfile(raw, ImageCms.ImageCmsProfile(io.BytesIO(icc)), ImageCms.createProfile('sRGB'), outputMode='RGB')
    points = [(150, 150), (480, 780), (870, 1590), (540, 960)]
    report = {'schema': 1, 'fixtureOnly': True, 'generator': Path(__file__).name,
              'reference': 'LittleCMS matrix/TRC Display P3 D65 with sRGB transfer to sRGB',
              'inputHeicSha256': hashlib.sha256((root / 'portrait.heic').read_bytes()).hexdigest(),
              'iccSha256': hashlib.sha256(icc).hexdigest(), 'iccSize': len(icc),
              'samples': [{'x': x, 'y': y, 'sourceRGB': list(raw.getpixel((x, y))), 'sRGB': list(converted.getpixel((x, y)))} for x, y in points]}
    (root / 'color-reference.json').write_text(json.dumps(report, indent=2) + '\n')


if __name__ == '__main__':
    main()
