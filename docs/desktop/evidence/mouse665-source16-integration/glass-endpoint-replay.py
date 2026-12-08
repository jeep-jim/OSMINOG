#!/usr/bin/env python3
"""Narrow independent replay of original15 and its two endpoint mutants."""
import binascii
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import struct
import subprocess
import tempfile
import zlib

root=Path('/workspace/scratch/14a9143b77c0/mouse65-account')
checkpoint='dfe347779cac67f798a6d88768a7656de257ca18'
parent='5cb1348acd86229655f1bf3fb77ac4a29f190c6f'
def git(*args): return subprocess.check_output(['git','-C',str(root),*args],text=True).strip()
assert git('rev-parse','HEAD')==checkpoint and git('rev-list','--parents','-n','1','HEAD').split()==[checkpoint,parent]
assert not git('status','--porcelain')
names=git('diff-tree','--no-commit-id','--name-only','-r','HEAD').splitlines()
assert set(names)=={'desktop/mouse-665-glass-tabs.cjs','desktop/mouse-665-glass-tabs.test.cjs','tools/mouse665-glass-evidence.py','tools/test_mouse665_glass_evidence.py'}
def sha(raw):return hashlib.sha256(raw).hexdigest()
spec=importlib.util.spec_from_file_location('endpoint_reader',root/'tools/mouse665-glass-evidence.py');R=importlib.util.module_from_spec(spec);spec.loader.exec_module(R)
directory=Path('/tmp/mouse65-source15-ui-failure/files')
raw_report=(directory/'installed-write.json').read_bytes();report=json.loads(raw_report);pending=report['pendingGlassTabs']
case={'tabs':pending['observation']['tabs'],'tabPaint':pending['proof']};pid=report['pid']
raws={phase:(directory/case['tabPaint'][phase]['name']).read_bytes() for phase in ('paint','under')}
R.verify(case,directory,'write',pid)
original_pngs={phase:{'size':len(raw),'sha256':sha(raw)} for phase,raw in raws.items()}
image=R.png.decode_png(raws['paint'])
def png(data):
    def chunk(kind,value):return struct.pack('>I',len(value))+kind+value+struct.pack('>I',binascii.crc32(kind+value)&0xffffffff)
    w,h=image['width'],image['height'];rows=b''.join(b'\0'+data[y*w*4:(y+1)*w*4] for y in range(h))
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(rows))+chunk(b'IEND',b'')
mutants=[];node_cases=[{'name':'original15','case':case}]
with tempfile.TemporaryDirectory(prefix='mouse65-endpoint-review-') as temporary:
    target=Path(temporary)
    for name,rgba in [('bottom-one-premul',[7,10,13,214]),('bottom-one-alpha',[7,8,13,215])]:
        changed=copy.deepcopy(case);proof=changed['tabPaint'];row=proof['samples']['bottom']
        assert row['actual']==row['under']==[7,8,13,214]
        compatible=R.premul_bytes(rgba)
        pixels=bytearray(image['data']);point=row['point'];offset=(point['y']*image['width']+point['x'])*4
        pixels[offset:offset+4]=bytes(rgba);raw=png(pixels);row['actual']=rgba
        proof['paint'].update(size=len(raw),sha256=sha(raw))
        (target/proof['paint']['name']).write_bytes(raw);(target/proof['under']['name']).write_bytes(raws['under'])
        try:R.verify(changed,target,'write',pid);raise AssertionError('Endpoint mutant accepted: '+name)
        except ValueError as error:
            assert 'transparent endpoint' in str(error)
            mutants.append({'name':name,'RGBA':rgba,'compatiblePremul':compatible,'updatedDeclaredSample':True,'updatedHash':True,'paintSHA256':sha(raw),'readerRefusal':str(error)})
        node_cases.append({'name':name,'case':changed})

node=r"""
const fs=require('node:fs'),input=JSON.parse(fs.readFileSync(0,'utf8')),C=require(input.module),rows=[];
for(const row of input.cases){const tab=row.case.tabs.find(t=>t.active);C.assertTabs(row.case.tabs);C.premulBytes(row.case.tabPaint.samples.bottom.actual);let accepted=true,reason=null;
try{C.assertPixels(tab,row.case.tabPaint);}catch(error){accepted=false;reason=error.message;}
rows.push({name:row.name,accepted,reason});}
process.stdout.write(JSON.stringify(rows));
"""
result=subprocess.run(['node','-e',node],input=json.dumps({'module':str(root/'desktop/mouse-665-glass-tabs.cjs'),'cases':node_cases}),text=True,capture_output=True,check=True)
js=json.loads(result.stdout)
assert js[0]['accepted'] is True and all(row['accepted'] is False and 'transparent endpoint' in row['reason'] for row in js[1:])
assert git('rev-parse','HEAD')==checkpoint and not git('status','--porcelain')
receipt={'schema':1,'decision':'APPROVE','scope':'Exact Glass endpoint observer/reader followup only; no new installed acceptance',
         'checkpoint':checkpoint,'soleParent':parent,'tree':git('rev-parse','HEAD^{tree}'),
         'fileHashes':{name:sha((root/name).read_bytes()) for name in names},
         'original15':{'source':report['source'],'originalFailure':report['failure'],'reportSHA256':sha(raw_report),'pngs':original_pngs,'independentReaderAccepted':True},
         'mutants':mutants,'js':js,
         'priorReview':{'path':'/tmp/mouse65-glass15-checkpoint-5cb-review.json','sha256':'9a489ff33dc8a3f94d0baffea1676004410a172ed6bfd85ddd2e6d64464cad13','Source8And9OriginalPositiveReplays':'previously verified; not repeated'},
         'unchanged':{'premulInterval':True,'CSSAndDither':True,'nonzeroFactorOneByteAlphaAndRGBBound':True,'rawPNGAndDeclaredSampleBinding':True},
         'observedFollowup':'Both readers derive factor from actual point/viewport/geometry then require exact RGBA equality when factor is zero',
         'workingTreeCleanBeforeAndAfter':True}
out=Path('/tmp/mouse65-glass15-endpoint-dfe-review.json');out.write_text(json.dumps(receipt,indent=2)+'\n')
print(json.dumps({'receipt':str(out),'bytes':out.stat().st_size,'sha256':sha(out.read_bytes()),'decision':receipt['decision'],'original15':'PASS','mutants':mutants,'js':js},indent=2))
