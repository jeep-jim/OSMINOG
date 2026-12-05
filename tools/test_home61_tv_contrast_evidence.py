"""Synthetic pixel/refusal cases, never an Android runtime or physical-TV claim."""
import copy
import importlib.util
from pathlib import Path
import struct
import unittest
import zlib


def load(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module

R=load('tv_contrast_reader','home61-tv-contrast-evidence.py')
N=load('tv_contrast_png','mouse661-android-native.py')


def png(pixels):
    def chunk(kind,raw):return struct.pack('>I',len(raw))+kind+raw+struct.pack('>I',zlib.crc32(kind+raw))
    raw=b''.join(b'\0'+pixels[y*16*3:(y+1)*16*3] for y in range(16))
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',16,16,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b'')


def fixture():
    rows=[];files={}
    for theme in ('light','dark'):
        foreground=(0xff1d1b20 if theme=='light' else 0xffe6e0e9)-2**32
        background=R.GRADIENTS[theme][0]
        pixels=bytes(R.rgb(foreground))*16+bytes(R.rgb(background))*240
        for tag in R.TAGS:
            name=f'home61-tv-{theme}-{tag.removeprefix("tv_")}.png';files[name]=png(pixels)
            rows.append({'theme':theme,'tag':tag,'darkConfiguration':theme=='dark','textArgb':foreground,
                'gradientArgb':list(R.GRADIENTS[theme]),'gradientContrast':[R.contrast(foreground,c)for c in R.GRADIENTS[theme]],
                'bounds':[0,0,16,16],'screenshot':name,'screenshotWidth':16,'screenshotHeight':16,
                'sampledPixels':256,'inkPixels':16,'backgroundArgb':background,'backgroundPixels':240,
                'contrast':R.contrast(foreground,background)})
    return {'schema':'mouse-home61-tv-contrast/v1','fixture':True,'physicalPhoneVerified':False,'physicalTvVerified':False,
            'observations':rows,'passed':True},files


class TvContrastEvidence(unittest.TestCase):
    def test_all_actual_pixel_counts_and_both_themes_are_recomputed(self):
        proof,files=fixture();result=R.verify_contrast(proof,files.__getitem__,N.decode_compositor_png)
        self.assertEqual(result['observationCount'],12);self.assertEqual(len(result['screenshots']),12)

    def test_original_black_on_dark_or_white_on_light_regression_is_rejected(self):
        for theme,color in (('dark',0xff000000-2**32),('light',-1)):
            proof,files=fixture();row=next(row for row in proof['observations']if row['theme']==theme)
            row['textArgb']=color;row['gradientContrast']=[R.contrast(color,c)for c in R.GRADIENTS[theme]]
            with self.subTest(theme=theme),self.assertRaises(ValueError):R.verify_contrast(proof,files.__getitem__,N.decode_compositor_png)

    def test_flags_or_counts_cannot_replace_the_real_glyph_pixels(self):
        for change in ('ink','background','pixels','contrast'):
            proof,files=fixture();row=proof['observations'][0]
            if change=='ink':row['inkPixels']+=1
            elif change=='background':row['backgroundPixels']+=1
            elif change=='contrast':row['contrast']+=1
            else:files[row['screenshot']]=png(bytes(R.rgb(row['backgroundArgb']))*256)
            with self.subTest(change=change),self.assertRaises(ValueError):R.verify_contrast(proof,files.__getitem__,N.decode_compositor_png)

    def test_missing_theme_wrong_configuration_or_duplicate_tag_is_rejected(self):
        for edit in (lambda p:p['observations'].pop(),lambda p:p['observations'][6].update(darkConfiguration=False),
                     lambda p:p['observations'].__setitem__(1,copy.deepcopy(p['observations'][0]))):
            proof,files=fixture();edit(proof)
            with self.subTest(edit=edit),self.assertRaises(ValueError):R.verify_contrast(proof,files.__getitem__,N.decode_compositor_png)


if __name__=='__main__':unittest.main()
