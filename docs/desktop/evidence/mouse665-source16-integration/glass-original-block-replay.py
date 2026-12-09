#!/usr/bin/env python3
"""Read only original archives; temporary PNG mutants are never acceptance."""
import base64
import binascii
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import struct
import subprocess
import tempfile
import zipfile
import zlib

ROOT = Path('/workspace/scratch/14a9143b77c0/mouse65-account')
CHECKPOINT = '5cb1348acd86229655f1bf3fb77ac4a29f190c6f'
def git(*args):
    return subprocess.check_output(['git', '-C', str(ROOT), *args], text=True).strip()
assert git('rev-parse', 'HEAD') == CHECKPOINT
assert not git('status', '--porcelain')
spec = importlib.util.spec_from_file_location('review_glass', ROOT/'tools/mouse665-glass-evidence.py')
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)

def sha(value): return hashlib.sha256(value).hexdigest()
def encode_png(width, height, rgba):
    def chunk(kind, data):
        return struct.pack('>I',len(data))+kind+data+struct.pack('>I',binascii.crc32(kind+data)&0xffffffff)
    rows = b''.join(b'\0'+rgba[y*width*4:(y+1)*width*4] for y in range(height))
    return (b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',width,height,8,6,0,0,0))
            +chunk(b'IDAT',zlib.compress(rows))+chunk(b'IEND',b''))

def checked(case, directory, pid):
    try:
        R.verify(case, directory, 'write', pid)
        return {'accepted': True}
    except (ValueError, AssertionError) as error:
        return {'accepted': False, 'reason': str(error)}

receipt = {'schema':1, 'scope':'Independent original PNG replays and controlled mutations; never installed acceptance',
           'checkpoint':CHECKPOINT, 'parent':git('rev-parse','HEAD^'), 'tree':git('rev-parse','HEAD^{tree}'),
           'changedFiles':git('diff-tree','--no-commit-id','--name-only','-r','HEAD').splitlines(),
           'fileHashes':{}, 'originals':[], 'mutants':[]}
for name in receipt['changedFiles']:
    receipt['fileHashes'][name] = sha((ROOT/name).read_bytes())

with tempfile.TemporaryDirectory(prefix='mouse65-glass-review-') as temporary:
    temp = Path(temporary)
    source9 = temp/'source9'; source9.mkdir()
    with zipfile.ZipFile('/tmp/mouse65-source9-native/artifact.zip') as archive:
        for name in ('installed-write.json','write-glass-tabs-1-paint.png','write-glass-tabs-1-under.png'):
            (source9/name).write_bytes(archive.read('mouse65-native/'+name))
    originals = [(8,Path('/tmp/mouse65-source8-ui-failure/files')), (9,source9), (15,Path('/tmp/mouse65-source15-ui-failure/files'))]
    saved15 = None
    for number,directory in originals:
        raw_report = (directory/'installed-write.json').read_bytes(); report=json.loads(raw_report)
        pending=report['pendingGlassTabs']; case={'tabs':pending['observation']['tabs'],'tabPaint':pending['proof']}
        images={phase:(directory/case['tabPaint'][phase]['name']).read_bytes() for phase in ('paint','under')}
        receipt['originals'].append({'number':number,'source':report['source'],'reportSHA256':sha(raw_report),
                                    'originalFailure':report.get('failure'), 'reader':checked(case,directory,report['pid']),
                                    'pngs':{phase:{'size':len(data),'sha256':sha(data)} for phase,data in images.items()}})
        if number==15: saved15=(case,images,report['pid'])
    case,images,pid=saved15
    fixture=json.loads((ROOT/'tools/fixtures/mouse665-glass-source15-scrim.json').read_text())
    receipt['committedFixtureMatchesOriginal'] = fixture['case']==case and all(base64.b64decode(fixture['pngs'][phase]['data'],validate=True)==images[phase] for phase in images)
    paint=R.png.decode_png(images['paint'])
    for kind in ('sample-only','raw-unrehashed','fade-visible-color','fade-alpha','fade-impossible-encoding','bottom-one-premul','bottom-one-alpha'):
        changed=copy.deepcopy(case); proof=changed['tabPaint']; row=proof['samples']['bottom' if kind.startswith('bottom-') else 'fade']
        before=list(row['actual']); a=before[3]; channels=[(2*c*a+255)//510 for c in before[:3]]
        if kind in ('sample-only','raw-unrehashed','fade-visible-color'): channels[1]+=5
        elif kind=='fade-alpha': a-=8
        elif kind=='bottom-one-premul': channels[1]+=1
        elif kind=='bottom-one-alpha': a+=1
        row['actual']=[(510*p+a)//(2*a) for p in channels]+[a]
        if kind=='fade-impossible-encoding': row['actual'][1]=10
        target=temp/kind;target.mkdir(); new=images['paint']
        if kind!='sample-only':
            pixels=bytearray(paint['data']);point=row['point'];offset=(point['y']*paint['width']+point['x'])*4
            pixels[offset:offset+4]=bytes(row['actual']);new=encode_png(paint['width'],paint['height'],pixels)
            if kind!='raw-unrehashed': proof['paint'].update(size=len(new),sha256=sha(new))
        (target/proof['paint']['name']).write_bytes(new);(target/proof['under']['name']).write_bytes(images['under'])
        receipt['mutants'].append({'mutation':kind,'originalRGBA':before,'changedRGBA':row['actual'],'underRGBA':row['under'],
                                   'PNGChanged':new!=images['paint'],'updatedHash':kind not in ('sample-only','raw-unrehashed'),
                                   'paintSHA256':sha(new),'reader':checked(changed,target,pid)})

assert git('rev-parse','HEAD')==CHECKPOINT and not git('status','--porcelain')
receipt['decision']='BLOCK' if any(item['reader']['accepted'] for item in receipt['mutants']) else 'APPROVE'
path=Path('/tmp/mouse65-glass15-checkpoint-5cb-review.json')
path.write_text(json.dumps(receipt,indent=2)+'\n')
print(json.dumps({'receipt':str(path),'bytes':path.stat().st_size,'sha256':sha(path.read_bytes()),'decision':receipt['decision'],
                 'originals':[{k:v for k,v in item.items() if k in ('number','reader')} for item in receipt['originals']],
                 'committedFixtureMatchesOriginal':receipt['committedFixtureMatchesOriginal'],
                 'mutants':[{k:v for k,v in item.items() if k in ('mutation','reader','changedRGBA')} for item in receipt['mutants']]},indent=2))
