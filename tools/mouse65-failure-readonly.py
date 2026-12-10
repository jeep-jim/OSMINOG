#!/usr/bin/env python3
"""One fixed read-only diagnostic download; never an acceptance decision."""
import argparse, base64, hashlib, json, os, re, resource, stat, subprocess, sys, zipfile
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
W = '.github/workflows/mouse65-failure-readonly.yml'
T = {
 'mac': dict(repo='jeep-jim/OSMINOG', operator='mouse/read-only-mac65-source46-notebook-failure',
  run=48439707977, attempt=1, sha='fd99a2ea1555281d8a14da04c6e559c000841617',
  branch='mouse/macos65-session-continuity', workflow='.github/workflows/mouse-macos-ui65.yml',
  job=148793490865, jobName='Mouse65 installed macOS arm64 session continuity', runner='macos-26', step=14,
  stepName='Verify native notebook, durable restart and full-resolution archive editing',
  upload=15, uploadName='Preserve notebook diagnostics immediately after a failed native scenario',
  artifact=16351099849, artifactName='mouse65-macos-notebook-failure-diagnostics-1', size=15107178,
  sha256='b67f99d75e7091deaa2c40abe1b7c8aed3d0a2b93cd5b85d7d141f2129680071',
  report='appearance-light-cancel-failed-display.png', limit=32*1024**2,
  optional=['tools64-controls.json'])
}
def need(ok, text):
 if not ok: raise ValueError(text)
def now(): return datetime.now(timezone.utc).isoformat()
def sha(raw): return hashlib.sha256(raw).hexdigest()
def ident(path):
 h=hashlib.sha256()
 with path.open('rb') as f:
  for b in iter(lambda:f.read(1024**2), b''): h.update(b)
 return dict(size=path.stat().st_size, sha256=h.hexdigest())
def write(path, value): path.write_text(json.dumps(value, ensure_ascii=True, indent=2, allow_nan=False)+'\n')
def get(endpoint, path, bound, work, calls):
 row=dict(method='GET',endpoint=endpoint,startedAt=now());calls.append(row)
 def cap(): resource.setrlimit(resource.RLIMIT_FSIZE,(bound+1,bound+1))
 try:
  with path.open('xb') as out, (work/(path.name+'.stderr')).open('xb') as err:
   r=subprocess.run(['gh','api','--method','GET','-H','Accept: application/vnd.github+json','-H','X-GitHub-Api-Version: 2022-11-28',endpoint],stdout=out,stderr=err,timeout=180,preexec_fn=cap)
  row['returncode']=r.returncode;need(r.returncode==0 and path.stat().st_size<=bound,'Fixed GET failed or exceeded bound')
 finally:
  row['completedAt']=now()
  if path.is_file():row['body']=ident(path)
def key(s): return s if re.fullmatch(r'[A-Za-z][A-Za-z0-9_]{0,63}',s) else 'sha256:'+sha(s.encode())
def clean(v, depth=0, field=''):
 if v is None or type(v) in (bool,int,float):return v
 if isinstance(v,str):
  if field=='selector' and len(v)<=400 and all(c.isalnum() or c in "#._[]=\"':>+()*/ -" for c in v):return v
  if field in ('phase','stage','mode') and v in ('before','after','opening','opened','closing','closed','read','write','complete','progress','opening-source'):return v
  if field=='message' and re.fullmatch(r'Expected values to be strictly equal:\s*(?:true|false|null|\d+)\s*!==\s*(?:true|false|null|\d+)\s*',v):return v
  return dict(redacted=True,length=len(v),sha256=sha(v.encode()))
 if depth>=6:return dict(type=type(v).__name__,length=len(v),depthBound=True)
 if isinstance(v,list):return dict(count=len(v),tail=[clean(x,depth+1) for x in v[-3:]])
 return {key(k):clean(x,depth+1,k) for k,x in list(v.items())[:64]}
MAX_RESULT_BYTES = 16 * 1024**2
CHUNK_CHARS = 4096
def require(value, message):
    if not value:
        raise ValueError(message)


def canonical(value):
    return (json.dumps(value, ensure_ascii=True, sort_keys=True, separators=(',', ':'),
                       allow_nan=False) + '\n').encode('ascii')


def digest(raw):
    return {'size': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}


def emit_chunks(files):
    """Each JSON log line is under 64 KiB; concatenated data restores file bytes."""
    encoded = {name: canonical(value) for name, value in files.items()}
    require(sum(len(raw) for raw in encoded.values()) <= MAX_RESULT_BYTES, 'Complete review logs exceed bound')
    manifest = {}
    require(all(re.fullmatch('[A-Za-z0-9-]+[.]json', name) for name in encoded), 'Unsafe review result name')
    for name, raw in encoded.items():
        text = raw.decode('ascii')
        parts = [text[start:start + CHUNK_CHARS] for start in range(0, len(text), CHUNK_CHARS)]
        manifest[name] = {**digest(raw), 'parts': len(parts), 'encoding': 'canonical-ascii-json'}
        print('MOUSE65_REVIEW_BEGIN ' + json.dumps({'name': name, **manifest[name]}, separators=(',', ':')), flush=True)
        for index, value in enumerate(parts):
            print('MOUSE65_REVIEW_PART ' + json.dumps({'name': name, 'index': index, 'data': value},
                  ensure_ascii=True, separators=(',', ':')), flush=True)
        print('MOUSE65_REVIEW_END ' + json.dumps({'name': name, **digest(raw)}, separators=(',', ':')), flush=True)
    print('MOUSE65_REVIEW_MANIFEST ' + json.dumps(manifest, sort_keys=True, separators=(',', ':')), flush=True)
    return encoded, manifest




def main():
 p=argparse.ArgumentParser();p.add_argument('--target',choices=T,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();t=T[a.target]
 need(os.getenv('GITHUB_REPOSITORY')==t['repo'] and os.getenv('GITHUB_REF')=='refs/heads/'+t['operator'] and os.getenv('GITHUB_EVENT_NAME')=='push' and os.getenv('GITHUB_WORKFLOW_REF')==t['repo']+'/'+W+'@refs/heads/'+t['operator'],'Own-repository operator binding differs')
 a.output.mkdir(parents=True,exist_ok=False);out=a.output/'result';work=a.output/'work';out.mkdir();work.mkdir()
 calls=[];receipt=dict(target=t,acceptanceVerified=False,publicationTriggered=False,collectionComplete=False,requests=calls,startedAt=now(),operator={k:os.getenv(k) for k in ('GITHUB_SHA','GITHUB_RUN_ID','GITHUB_RUN_ATTEMPT')})
 receipt['additionalOriginalArchiveReadAuthorized']=True
 receipt['repeatReadReason']='Root-authorized additional read of the original notebook archive solely for the previously omitted pre-cleanup appearance PNG and its byte-identical controls binding. The archive was already read in collector48443328571; this is not a first acquisition or a native rerun.'
 try:
  base='repos/'+t['repo']+'/';data={}
  for name,ep in [('run',f'actions/runs/{t["run"]}/attempts/{t["attempt"]}'),('jobs',f'actions/runs/{t["run"]}/attempts/{t["attempt"]}/jobs?per_page=100'),('artifact',f'actions/artifacts/{t["artifact"]}'),('artifacts',f'actions/runs/{t["run"]}/artifacts?per_page=100')]:
   f=out/(name+'.json');get(base+ep,f,4*1024**2,work,calls);data[name]=json.loads(f.read_bytes())
  r,jobs,b=data['run'],data['jobs'],data['artifact']
  observed=now();receipt['metadataObservedAt']=observed
  inventory=data['artifacts'];listed=inventory.get('artifacts',[])
  need(inventory.get('total_count')==len(listed) and len({x.get('id') for x in listed})==len(listed),'Incomplete or duplicate artifact inventory')
  matched=[x for x in listed if x.get('name')==t['artifactName']]
  need(len(matched)==1 and matched[0]==b,'Unique original diagnostic artifact differs')
  need(r.get('id')==t['run'] and r.get('run_attempt')==t['attempt'] and r.get('head_sha')==t['sha'] and r.get('head_branch')==t['branch'] and r.get('path')==t['workflow'] and r.get('event')=='push' and r.get('repository',{}).get('full_name')==t['repo'] and r.get('head_repository',{}).get('full_name')==t['repo'] and (r.get('status'),r.get('conclusion')) in (('in_progress',None),('completed','failure')),'Original run identity or diagnostic state differs')
  need(jobs.get('total_count')==len(jobs.get('jobs',[])),'Incomplete jobs');match=[j for j in jobs['jobs'] if j.get('id')==t['job']];need(len(match)==1,'Original native job missing');j=match[0]
  need(j.get('run_id')==t['run'] and j.get('run_attempt')==t['attempt'] and j.get('head_sha')==t['sha'] and j.get('name')==t['jobName'] and j.get('labels')==[t['runner']] and (j.get('status'),j.get('conclusion')) in (('in_progress',None),('completed','failure')),'Original native job differs')
  failed=[s for s in j.get('steps',[]) if s.get('conclusion')=='failure'];need(failed and failed[0].get('number')==t['step'] and failed[0].get('name')==t['stepName'] and failed[0].get('status')=='completed' and failed[0].get('completed_at'),'First completed failed step differs')
  uploads=[s for s in j.get('steps',[]) if s.get('number')==t['upload']];need(len(uploads)==1,'Diagnostic upload step missing');upload=uploads[0]
  need(upload.get('name')==t['uploadName'] and upload.get('status')=='completed' and upload.get('conclusion')=='success' and upload.get('started_at') and upload.get('completed_at'),'Original diagnostic upload did not complete successfully')
  w=b.get('workflow_run',{})
  need(b.get('id')==t['artifact'] and b.get('name')==t['artifactName'] and b.get('size_in_bytes')==t['size'] and b.get('digest')=='sha256:'+t['sha256'] and b.get('expired') is False and w.get('id')==t['run'] and w.get('head_sha')==t['sha'] and w.get('head_branch')==t['branch'] and w.get('repository_id')==r['repository']['id'],'Original artifact differs')
  # Diagnostic collection can precede job completion. Bound metadata by this actual observation.
  def utc(value):
   d=datetime.fromisoformat(value.replace('Z','+00:00'));need(d.tzinfo is not None,'Missing UTC observation timezone');return d.astimezone(timezone.utc)
  need(utc(failed[0]['completed_at'])<=utc(upload['started_at'])<=utc(upload['completed_at'])<=utc(observed) and utc(failed[0]['completed_at'])<=utc(b['created_at'])<=utc(b['updated_at'])<=utc(observed),'Completed step or observed artifact chronology differs')
  archive=work/'native.zip';get(base+f'actions/artifacts/{t["artifact"]}/zip',archive,t['size'],work,calls);receipt['archive']=ident(archive);need(receipt['archive']=={k:t[k] for k in ('size','sha256')},'Original ZIP bytes differ')
  wanted=[t['report'],*t['optional']];selected=[];inventory=[]
  with zipfile.ZipFile(archive) as z:
   entries=z.infolist();names=[e.filename for e in entries];need(len(entries)<=2000 and len(names)==len(set(names)),'Duplicate or excessive ZIP entries');need(names.count(wanted[0])==1,'Exact current report missing')
   need(all(0<=e.file_size<=32*1024**2 and not (e.flag_bits&1) for e in entries) and sum(e.file_size for e in entries)<=512*1024**2,'Original diagnostic expansion exceeds bound')
   need(z.testzip() is None,'Original ZIP CRC differs');receipt['allMembersCRCVerified']=True
   for e in entries:
    q=PurePosixPath(e.filename);need(not q.is_absolute() and '..' not in q.parts and '\\' not in e.filename and '\x00' not in e.filename and not stat.S_ISLNK(e.external_attr>>16),'Unsafe ZIP member')
    inventory.append(dict(path=e.filename,size=e.file_size,compressedSize=e.compress_size))
    if e.filename not in wanted:continue
    bound=t['limit'] if e.filename.endswith(('.json','.png')) else 8*1024**2;need(not e.is_dir() and 0<=e.file_size<=bound,'Selected report exceeds bound')
    raw=z.read(e);need(len(raw)==e.file_size,'Original member length differs');dest=out/'raw'/q;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(raw);selected.append(dict(path=e.filename,size=len(raw),sha256=sha(raw)))
   write(out/'inventory.json',dict(entries=inventory,extracted=selected,missingOptional=[n for n in wanted[1:] if n not in names]))
  controlsFile=out/'raw'/'tools64-controls.json'
  need(ident(controlsFile)=={'size':10535941,'sha256':'f58a27894e761ebf197cb1050774a1dd00ad31f3d8e7d34f4e10d92664a41de5'},'Original controls bytes differ')
  controls=json.loads(controlsFile.read_bytes())
  expectedSource={'sha':t['sha'],'runId':str(t['run']),'attempt':str(t['attempt'])}
  error='Tools64 timeout: native Escape cancels sampler and releases its visible helper'
  need(controls.get('passed') is False and controls.get('source')==expectedSource and controls.get('execution')==expectedSource and controls.get('pid')==29655 and controls.get('failure',{}).get('message')==error,'Original sampler failure binding differs')
  appearance=controls.get('appearance');need(isinstance(appearance,dict) and isinstance(appearance.get('samples'),list),'Original sampler samples missing')
  samples=[s for s in appearance['samples'] if isinstance(s,dict) and s.get('theme')=='light']
  need(len(samples)==1,'Unique original light sample missing')
  cancellation=samples[0].get('cancellation');need(isinstance(cancellation,dict) and cancellation.get('passed') is False and cancellation.get('failure',{}).get('message')==error,'Original cancellation differs')
  recorded=cancellation.get('failureImage')
  need(isinstance(recorded,dict) and recorded.get('name')==t['report'] and recorded.get('pid')==29655 and recorded.get('windowNumber')==215 and recorded.get('permissionRequested') is False,'Original pre-cleanup PNG observation differs')
  png=out/'raw'/t['report'];pngRaw=png.read_bytes()
  pngIdentity={'size':12756,'sha256':'6d50e16ec6ff8c1d71e0af151281f448db4a6144d63d47ef90d6925a1a9104e8'}
  need(ident(png)==pngIdentity and {k:recorded.get(k) for k in ('size','sha256')}==pngIdentity,'Original pre-cleanup PNG bytes differ')
  need(pngRaw[:8]==b'\x89PNG\r\n\x1a\n' and pngRaw[12:16]==b'IHDR' and int.from_bytes(pngRaw[16:20],'big')==216 and int.from_bytes(pngRaw[20:24],'big')==256 and recorded.get('width')==216 and recorded.get('height')==256,'Original PNG header or dimensions differ')
  before=cancellation.get('failureBeforeCleanup');endTrace=cancellation.get('escapeTrace',{}).get('end')
  need(isinstance(before,dict) and isinstance(endTrace,dict) and before.get('at')==1796863473996 and endTrace.get('observedAt')==1796863474168.399,'Original observed capture-order bounds differ')
  receipt['repeatOriginalArchiveRead']=True
  picture={'path':t['report'],**pngIdentity,'width':216,'height':256,'encoding':'base64','data':base64.b64encode(pngRaw).decode('ascii'),'observation':recorded,'acceptanceVerified':False}
  diagnostic={'source':expectedSource,'execution':controls['execution'],'pid':controls['pid'],'originalControls':ident(controlsFile),'failure':controls['failure'],'image':{k:v for k,v in picture.items() if k!='data'},
   'failureBeforeCleanup':{'at':before['at'],'presentation':before.get('presentation')},
   'escapeTraceEndObservedAt':endTrace['observedAt'],
   'captureTimingNote':'The image has no separate capture timestamp. The actual driver captures it after failureBeforeCleanup and before escapeTrace.end; these original observations bound the operation.',
   'repeatOriginalArchiveRead':True,'acceptanceVerified':False,'publicationTriggered':False}
  files={'sampler-precleanup-png.json':picture,'sampler-precleanup-diagnosis.json':diagnostic}
  encoded,manifest=emit_chunks(files)
  for name,raw in encoded.items():(out/name).write_bytes(raw)
  write(out/'console-manifest.json',manifest)
  print('MOUSE65_PRE_CLEANUP_PNG '+json.dumps({k:v for k,v in picture.items() if k!='data'},ensure_ascii=True,allow_nan=False))
  receipt['collectionComplete']=True
 except Exception as error:
  receipt['error']=dict(name=type(error).__name__,messageSHA256=sha(str(error).encode()));print(json.dumps(dict(collectionComplete=False,error=receipt['error'])));return 1
 finally:
  receipt['completedAt']=now();write(out/'collection.json',receipt)
 return 0
if __name__=='__main__':sys.exit(main())
