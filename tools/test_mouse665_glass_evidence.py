#!/usr/bin/env python3
"""Synthetic refusal regressions, not installed native acceptance."""
import binascii
import base64
import copy
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import struct
import tempfile
import unittest
import zlib

spec = importlib.util.spec_from_file_location('mouse665_glass_test_reader', Path(__file__).with_name('mouse665-glass-evidence.py'))
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)


def png(width, height, data):
    def chunk(kind, value):
        return struct.pack('>I', len(value))+kind+value+struct.pack('>I', binascii.crc32(kind+value)&0xffffffff)
    rows = b''.join(b'\0'+data[y*width*4:(y+1)*width*4] for y in range(height))
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR', struct.pack('>IIBBBBB', width,height,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(rows))+chunk(b'IEND',b'')


def fixture(root, scale=1, scrim=None, foreground=None):
    active = {'index': 0, 'active': True, 'hovered': False, 'background': 'rgba(0, 0, 0, 0)',
              'image': 'linear-gradient(rgba(25, 37, 50, 0.16) 50%, rgba(0, 0, 0, 0) calc(100% - 1px))',
              'alpha': 0, 'opacity': 1, 'backgroundRGBA': [0,0,0,0], 'paintRGBA': [25,37,50,41], 'fadeEndRGBA': [0,0,0,0],
              'origin': 'padding-box', 'borderTop': 1, 'borderBottom': 1, 'bounds': {'x':10,'y':4,'width':200,'height':32}, 'foreground':foreground or []}
    inactive = {'index': 1, 'active': False, 'hovered': False, 'background': 'rgba(25, 37, 50, 0.16)',
                'image':'none','alpha':41/255,'opacity':1,'backgroundRGBA':[25,37,50,41]}
    viewport, width, height = {'width':300,'height':60},300*scale,60*scale
    proof = {'schema':1,'source':'installed shell capturePage','pid':72,'webContentsId':9,'viewport':viewport,'activeIndex':0,'scrim':scrim,'samples':{}}
    color = [value*.5 if scrim else value for value in (25,37,50)]
    data = {phase:bytearray(bytes([50,60,70,180])*(width*height)) for phase in ('paint','under')}
    for key, point in R.sample_points(active,viewport,width,height).items():
        y = (point['y']+.5)/scale-active['bounds']['y']-1
        factor = max(0,min(1,(29-y)/14));alpha=.16*factor;under=[50,60,70,180]
        out_alpha=math.floor((alpha+180/255*(1-alpha))*255+.5)
        # Independently form integer compositor channels before straight PNG.
        actual=[math.floor(math.floor(color[i]*alpha+math.floor(under[i]*180/255+.5)*(1-alpha)+.5)*255/out_alpha+.5) for i in range(3)]+[out_alpha]
        if factor == 0: actual = list(under)
        offset=(point['y']*width+point['x'])*4;data['paint'][offset:offset+4]=bytes(actual)
        proof['samples'][key]={'point':point,'actual':actual,'under':under}
    def save(phase):
        raw=png(width,height,bytes(data[phase]));name='write-glass-tabs-1-'+phase+'.png';(root/name).write_bytes(raw)
        proof[phase]={'name':name,'size':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),'width':width,'height':height}
    save('paint');save('under')
    return {'tabs':[active,inactive],'tabPaint':proof},data,save


class GlassEvidence(unittest.TestCase):
    def test_original_failed_native_pngs_replay_without_retargeting_or_larger_tolerance(self):
        recorded = json.loads((Path(__file__).parent / 'fixtures/mouse665-glass-quantization.json').read_text())
        self.assertFalse(recorded['nativeAcceptance'])
        self.assertEqual(recorded['source'], '50c75ef2f89255d0b113bad7c91be3b14a817415')
        self.assertEqual(recorded['archiveSha256'], 'c3d3bcb6bb741937d58e7f7332de6da4617f064c362f3473881ec60c6d627a14')
        case = recorded['case']; proof = case['tabPaint']; tab = next(row for row in case['tabs'] if row['active'])
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for phase in ('paint', 'under'):
                raw = base64.b64decode(recorded['pngs'][phase], validate=True); fact = proof[phase]
                self.assertEqual(len(raw), fact['size']); self.assertEqual(hashlib.sha256(raw).hexdigest(), fact['sha256'])
                (root / fact['name']).write_bytes(raw)
            self.assertEqual(R.sample_points(tab, proof['viewport'], 1024, 678),
                             {'upper': {'x':160,'y':12}, 'fade': {'x':160,'y':28}, 'lower': {'x':160,'y':32}, 'bottom': {'x':160,'y':35}})
            sample = proof['samples']['fade']; alpha = 41/255*((31-24.5)/15)
            old_error = abs(sample['actual'][0]*sample['actual'][3]/255-(25*alpha+sample['under'][0]*sample['under'][3]/255*(1-alpha)))
            self.assertGreater(old_error, 1, 'Previous math reproduces the actual failed fixed witness')
            R.verify(case, root, 'write', recorded['pid'])
            forged = copy.deepcopy(case); forged['tabPaint']['samples']['fade']['actual'][0] += 5
            with self.assertRaisesRegex(ValueError, 'raw PNG bytes'): R.verify(forged, root, 'write', recorded['pid'])

    def test_transparent_final_row_cannot_hide_a_byte_change_in_premultiplication(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);case,data,save=fixture(root);row=case['tabPaint']['samples']['bottom'];point=row['point'];offset=(point['y']*300+point['x'])*4
            row['actual'][0]+=1;data['paint'][offset:offset+4]=bytes(row['actual']);save('paint')
            with self.assertRaisesRegex(ValueError, 'final row'): R.verify(case,root,'write',72)

    def test_upper_scrim_and_visible_foreground_are_independently_replayed(self):
        scrim={'background':'rgba(0, 0, 0, 0.5)','rgba':[0,0,0,128],'image':'none','opacity':1,'position':'fixed','top':'0px','right':'0px','bottom':'0px','left':'0px','backdrop':'none'}
        foreground=[{'kind':'element','bounds':{'x':193,'y':7,'width':14,'height':14}},{'kind':'text','bounds':{'x':40,'y':12,'width':120,'height':14}}]
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);case,_,_=fixture(root,scrim=scrim,foreground=foreground);R.verify(case,root,'write',72)
            self.assertLess(case['tabPaint']['samples']['upper']['point']['x'],191)
            for change in [lambda c:c['tabPaint'].update(scrim=None),lambda c:c['tabPaint']['scrim'].update(backdrop='blur(6px)'),
                           lambda c:c['tabs'][0].update(foreground=[{'kind':'element','bounds':c['tabs'][0]['bounds']}])]:
                bad=copy.deepcopy(case);change(bad)
                with self.assertRaises(ValueError):R.verify(bad,root,'write',72)

    def test_reads_actual_png_pair_and_exact_fade_at_both_scales(self):
        for scale in (1,2):
            with self.subTest(scale=scale),tempfile.TemporaryDirectory() as directory:
                root=Path(directory);case,_,_=fixture(root,scale);used=set()
                R.verify(case,root,'write',72,used)
                self.assertEqual(len(used),2)
                self.assertEqual(case['tabPaint']['samples']['bottom']['actual'],case['tabPaint']['samples']['bottom']['under'])
                with self.assertRaisesRegex(ValueError,'another material state'):R.verify(case,root,'write',72,used)

    def test_preserves_inactive_translucency_and_requires_the65_gradient(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);case,_,_=fixture(root)
            changes=[lambda c:c['tabs'][0].update(image='none'),lambda c:c['tabs'][0].update(image=c['tabs'][0]['image'].replace('50%','40%')),
                     lambda c:c['tabs'][0].update(opacity=.5),lambda c:c['tabs'][0].update(paintRGBA=[255,255,255,41]),
                     lambda c:c['tabs'][1].update(alpha=1,backgroundRGBA=[25,37,50,255]),lambda c:c['tabs'][1].update(image=c['tabs'][0]['image'])]
            for change in changes:
                bad=copy.deepcopy(case);change(bad)
                with self.assertRaises(ValueError):R.verify(bad,root,'write',72)

    def test_rehashing_changed_pixels_cannot_turn_a_flat_active_fill_into_a_fade(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);case,data,save=fixture(root)
            row=case['tabPaint']['samples']['bottom'];point=row['point'];offset=(point['y']*300+point['x'])*4
            row['actual']=case['tabPaint']['samples']['upper']['actual'];data['paint'][offset:offset+4]=bytes(row['actual']);save('paint')
            with self.assertRaisesRegex(ValueError,'fade pixels'):R.verify(case,root,'write',72)

    def test_rejects_claimed_samples_wrong_process_wrong_geometry_and_changed_archive_bytes(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);case,_,_=fixture(root)
            for change in [lambda c:c['tabPaint'].update(pid=73),lambda c:c['tabPaint']['samples']['upper']['actual'].__setitem__(0,200),
                           lambda c:c['tabPaint']['samples']['fade']['point'].__setitem__('y',20),lambda c:c['tabPaint']['paint'].update(sha256='f'*64)]:
                bad=copy.deepcopy(case);change(bad)
                with self.assertRaises(ValueError):R.verify(bad,root,'write',72)


if __name__=='__main__':unittest.main()
