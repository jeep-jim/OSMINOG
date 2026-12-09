#!/usr/bin/env python3
"""Portable original-PNG replays and refusals, not installed native acceptance."""
import base64
import binascii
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


def encode_pixel(channels, alpha):
    # Independent PNG encoding of already quantized compositor storage.
    return [(510*value+alpha)//(2*alpha) for value in channels]+[alpha]


def stored_channels(value):
    result = []
    for channel in value[:3]:
        matches = [n for n in range(value[3]+1) if (510*n+value[3])//(2*value[3]) == channel]
        assert len(matches) == 1
        result.append(matches[0])
    return result


def original_source15(root):
    raw = json.loads((Path(__file__).parent/'fixtures/mouse665-glass-source15-scrim.json').read_text())
    case = raw['case']
    for phase in ('paint', 'under'):
        (root/case['tabPaint'][phase]['name']).write_bytes(base64.b64decode(raw['pngs'][phase]['data'], validate=True))
    return raw, case


def fixture(root, scale=1, scrim=None, foreground=None):
    active = {'index': 0, 'active': True, 'hovered': False, 'background': 'rgba(0, 0, 0, 0)',
              'image': 'linear-gradient(rgba(25, 37, 50, 0.16) 50%, rgba(0, 0, 0, 0) calc(100% - 1px))',
              'alpha': 0, 'opacity': 1, 'backgroundRGBA': [0,0,0,0], 'paintRGBA': [25,37,50,41], 'fadeEndRGBA': [0,0,0,0],
              'origin': 'padding-box', 'borderTop': 1, 'borderBottom': 1, 'bounds': {'x':10,'y':4,'width':200,'height':32}, 'foreground':foreground or []}
    inactive = {'index': 1, 'active': False, 'hovered': False, 'background': 'rgba(25, 37, 50, 0.16)',
                'image':'none','alpha':41/255,'opacity':1,'backgroundRGBA':[25,37,50,41]}
    viewport, width, height = {'width':300,'height':60},300*scale,60*scale
    proof = {'schema':1,'source':'installed shell capturePage','pid':72,'webContentsId':9,'viewport':viewport,'activeIndex':0,'scrim':scrim,'samples':{}}
    under = encode_pixel([35,42,49],180)
    data = {phase:bytearray(bytes(under)*(width*height)) for phase in ('paint','under')}
    for key, point in R.sample_points(active,viewport,width,height).items():
        y = (point['y']+.5)/scale-active['bounds']['y']-1
        factor = max(0,min(1,(29-y)/14));alpha=.16*factor
        out_alpha=math.floor((alpha+180/255*(1-alpha))*255+.5)
        stored=[math.floor(color*alpha*(.5 if scrim else 1)+[35,42,49][i]*(1-alpha)+.5) for i,color in enumerate([25,37,50])]
        actual=encode_pixel(stored,out_alpha)
        offset=(point['y']*width+point['x'])*4;data['paint'][offset:offset+4]=bytes(actual)
        proof['samples'][key]={'point':point,'actual':actual,'under':under}
    def save(phase):
        raw=png(width,height,bytes(data[phase]));name='write-glass-tabs-1-'+phase+'.png';(root/name).write_bytes(raw)
        proof[phase]={'name':name,'size':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),'width':width,'height':height}
    save('paint');save('under')
    return {'tabs':[active,inactive],'tabPaint':proof},data,save


class GlassEvidence(unittest.TestCase):
    def test_source8_and_source9_extracted_pixels_replay_without_increasing_one_byte_limit(self):
        rows=json.loads((Path(__file__).parent/'fixtures/mouse665-glass-source8-source9.json').read_text())['cases']
        self.assertEqual([row['sourceNumber'] for row in rows],[8,9])
        for row in rows:
            # Re-encode only the recorded failure samples in synthetic PNGs.
            # Full original PNGs are independently re-read in the investigation;
            # this regression is not a replacement installed acceptance receipt.
            with self.subTest(source=row['sourceNumber']),tempfile.TemporaryDirectory() as directory:
                root=Path(directory);case=copy.deepcopy(row);proof=case['tabPaint'];width,height=proof['paint']['width'],proof['paint']['height']
                buffers={phase:bytearray(width*height*4) for phase in ('paint','under')}
                for sample in proof['samples'].values():
                    at=(sample['point']['y']*width+sample['point']['x'])*4
                    buffers['paint'][at:at+4]=bytes(sample['actual']);buffers['under'][at:at+4]=bytes(sample['under'])
                def save(phase):
                    raw=png(width,height,buffers[phase]);(root/proof[phase]['name']).write_bytes(raw)
                    proof[phase].update(size=len(raw),sha256=hashlib.sha256(raw).hexdigest())
                save('paint');save('under');R.verify(case,root,'write',proof['pid'])
                sample=proof['samples']['fade'];stored=stored_channels(sample['actual']);stored[0]+=5;sample['actual']=encode_pixel(stored,sample['actual'][3])
                at=(sample['point']['y']*width+sample['point']['x'])*4;buffers['paint'][at:at+4]=bytes(sample['actual']);save('paint')
                with self.assertRaisesRegex(ValueError,'fade pixels'):R.verify(case,root,'write',proof['pid'])

    def test_source15_original_complete_scrim_pngs_at_unchanged_coordinates_and_bound(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);raw,case=original_source15(root);proof=case['tabPaint']
            self.assertEqual(raw['original']['source'],{'sha':'2c7708b3149533c07d11645795cb6e005ec77911','runId':'48010608593','attempt':'1'})
            self.assertIs(raw['original']['passed'],False);self.assertEqual(raw['original']['conditions'],{'top':True,'bottom':False})
            self.assertEqual(raw['original']['failure']['message'],'fade actual fade color differs')
            expected={'paint':(164564,'98d2c0bf86993c21594f9050b2b39922b4c5a8723aaa051a284c1fb024e0eb66'),
                      'under':(164364,'3c6179aa9fb70c19d0bcf72990ab1708ae1352e93d0cacd8addfa8db0a9ac258')}
            for phase in ('paint','under'):
                self.assertEqual(raw['pngs'][phase]['encoding'],'base64');data=(root/proof[phase]['name']).read_bytes()
                self.assertEqual((len(data),hashlib.sha256(data).hexdigest()),expected[phase])
                self.assertEqual((proof[phase]['size'],proof[phase]['sha256']),expected[phase])
                image=R.png.decode_png(data);self.assertEqual((image['width'],image['height']),(1024,678))
                for sample in proof['samples'].values():
                    at=(sample['point']['y']*image['width']+sample['point']['x'])*4
                    self.assertEqual(list(image['data'][at:at+4]),sample['actual' if phase=='paint' else 'under'])
            self.assertEqual([row['point'] for row in proof['samples'].values()],[{'x':160,'y':12},{'x':160,'y':28},{'x':160,'y':32},{'x':160,'y':35}])
            R.verify(case,root,'write',25956)
            # Replaying these bytes does not change the original failed run.
            sample=proof['samples']['fade'];alpha=.16*13/30;source=(33.00006*alpha+(10/255-.5))*.5
            old_error=abs(sample['actual'][1]*217/255-(source+sample['under'][1]*214/255*(1-alpha)))
            self.assertGreater(old_error,1);self.assertLess(old_error,1.07)
            self.assertEqual(proof['samples']['bottom']['actual'],proof['samples']['bottom']['under'])

    def test_source15_rehashed_visible_color_alpha_and_impossible_encoding_refusals(self):
        for change in ('visible-color','alpha','impossible'):
            with self.subTest(change=change),tempfile.TemporaryDirectory() as directory:
                root=Path(directory);_,case=original_source15(root);proof=case['tabPaint'];sample=proof['samples']['fade']
                image=R.png.decode_png((root/proof['paint']['name']).read_bytes());data=bytearray(image['data'])
                if change=='visible-color':
                    stored=stored_channels(sample['actual']);stored[1]+=5;sample['actual']=encode_pixel(stored,sample['actual'][3])
                elif change=='alpha':
                    sample['actual']=encode_pixel(stored_channels(sample['actual']),sample['actual'][3]-8)
                    self.assertGreater(abs(sample['actual'][3]-(.16*13/30+214/255*(1-.16*13/30))*255),1)
                else:
                    sample['actual'][1]=10
                at=(sample['point']['y']*image['width']+sample['point']['x'])*4;data[at:at+4]=bytes(sample['actual'])
                changed=png(image['width'],image['height'],data);(root/proof['paint']['name']).write_bytes(changed)
                proof['paint'].update(size=len(changed),sha256=hashlib.sha256(changed).hexdigest())
                message='no compatible integer premultiplied byte' if change=='impossible' else 'fade pixels'
                with self.assertRaisesRegex(ValueError,message):R.verify(case,root,'write',25956)

    def test_integer_reconstruction_requires_compatible_encoding_and_strict_rgba_bytes(self):
        # Pinned Skia e8efd15f SkSwizzler_opts.inc float32/nearest-even and
        # optional fast equations; this is not an ARM64 binary execution.
        def f32(value):return struct.unpack('<f',struct.pack('<f',value))[0]
        def arm(p,a):return round(f32(f32(f32(1/f32(a*f32(1/255)))*f32(p*f32(1/255)))*255))
        def fast(p,a):return int(min(255,f32(f32(p*f32(255/a))+.5)))
        self.assertEqual(arm(1,6),42);self.assertEqual(arm(5,6),212)
        for alpha in range(1,256):
            for stored in range(alpha+1):
                for encode in (arm,fast):
                    channel=encode(stored,alpha);self.assertEqual(R.premul_bytes([channel]*3+[alpha]),[stored]*3+[alpha])
        for value,expected in [([9,9,9,217],[8,8,8,217]),([10,10,10,214],[8,8,8,214]),([127,128,127,2],[1,1,1,2]),
                               ([255,0,0,1],[1,0,0,1]),([25,37,50,255],[25,37,50,255]),([0,0,0,0],[0,0,0,0])]:
            self.assertEqual(R.premul_bytes(value),expected)
        for value in [[1,0,0,128],[1,0,0,1],[1,0,0,0],[True,0,0,255],[0,0,0,True],[0,0,0,256],[.5,0,0,255]]:
            with self.subTest(value=value),self.assertRaises(ValueError):R.premul_bytes(value)

    def test_source15_zero_factor_endpoint_rejects_rehashed_one_byte_changes(self):
        for change,rgba in [('one-premultiplied-byte',[7,10,13,214]),('one-alpha-byte',[7,8,13,215])]:
            with self.subTest(change=change),tempfile.TemporaryDirectory() as directory:
                root=Path(directory);_,case=original_source15(root);proof=case['tabPaint'];sample=proof['samples']['bottom']
                self.assertEqual(sample['actual'],[7,8,13,214]);self.assertEqual(sample['actual'],sample['under'])
                R.premul_bytes(rgba)
                image=R.png.decode_png((root/proof['paint']['name']).read_bytes());data=bytearray(image['data'])
                offset=(sample['point']['y']*image['width']+sample['point']['x'])*4
                data[offset:offset+4]=bytes(rgba);sample['actual']=rgba
                changed=png(image['width'],image['height'],data);(root/proof['paint']['name']).write_bytes(changed)
                proof['paint'].update(size=len(changed),sha256=hashlib.sha256(changed).hexdigest())
                with self.assertRaisesRegex(ValueError,'transparent endpoint'):R.verify(case,root,'write',25956)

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
