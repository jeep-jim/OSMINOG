#!/usr/bin/env python3
"""One fixed read-only diagnostic download; never an acceptance decision."""
import argparse, hashlib, json, os, re, resource, stat, subprocess, sys, zipfile
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
W = '.github/workflows/mouse65-failure-readonly.yml'
T = {
 'mac': dict(repo='jeep-jim/OSMINOG', operator='mouse/read-only-mac65-source47-renderer-failure',
  run=48448017789, attempt=1, sha='08c4c3947a3f26939af5f7e5b82712604735410a',
  branch='mouse/macos65-session-continuity', workflow='.github/workflows/mouse-macos-ui65.yml',
  job=148816680417, jobName='Mouse65 glass chrome and retained profile contracts', runner='ubuntu-24.04', step=5,
  stepName='Verify Mac65 account, keyless saving, fullscreen, gestures and release readers',
  upload=10, uploadName='Run actions/upload-artifact@v4',
  artifact=16355836243, artifactName='mouse65-tv-contracts-1', size=69795,
  sha256='d0d5b473b8b4269c613b50304865661b48d625bb4f08aecfc824b953642ad5ce',
  report='update65-driver.log', limit=2*1024**2, optional=['owner65-contracts.log', 'theme-temperature65-contracts.log', 'room-capacity65-contracts.log', 'gesture65-contracts.log', 'editing-tools-contracts.log'])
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
def main():
 p=argparse.ArgumentParser();p.add_argument('--target',choices=T,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();t=T[a.target]
 need(os.getenv('GITHUB_REPOSITORY')==t['repo'] and os.getenv('GITHUB_REF')=='refs/heads/'+t['operator'] and os.getenv('GITHUB_EVENT_NAME')=='push' and os.getenv('GITHUB_WORKFLOW_REF')==t['repo']+'/'+W+'@refs/heads/'+t['operator'],'Own-repository operator binding differs')
 a.output.mkdir(parents=True,exist_ok=False);out=a.output/'result';work=a.output/'work';out.mkdir();work.mkdir()
 calls=[];receipt=dict(target=t,acceptanceVerified=False,publicationTriggered=False,collectionComplete=False,requests=calls,startedAt=now(),operator={k:os.getenv(k) for k in ('GITHUB_SHA','GITHUB_RUN_ID','GITHUB_RUN_ATTEMPT')})
 try:
  base='repos/'+t['repo']+'/';data={}
  for name,ep in [('run',f'actions/runs/{t["run"]}/attempts/{t["attempt"]}'),('jobs',f'actions/runs/{t["run"]}/attempts/{t["attempt"]}/jobs?per_page=100'),('artifact',f'actions/artifacts/{t["artifact"]}')]:
   f=out/(name+'.json');get(base+ep,f,4*1024**2,work,calls);data[name]=json.loads(f.read_bytes())
  r,jobs,b=data['run'],data['jobs'],data['artifact']
  need(r.get('id')==t['run'] and r.get('run_attempt')==t['attempt'] and r.get('head_sha')==t['sha'] and r.get('head_branch')==t['branch'] and r.get('path')==t['workflow'] and r.get('event')=='push' and r.get('repository',{}).get('full_name')==t['repo'] and r.get('head_repository',{}).get('full_name')==t['repo'] and (r.get('status'),r.get('conclusion')) == ('completed','failure'),'Original run identity or diagnostic state differs')
  need(jobs.get('total_count')==len(jobs.get('jobs',[])),'Incomplete jobs');match=[j for j in jobs['jobs'] if j.get('id')==t['job']];need(len(match)==1,'Original renderer job missing');j=match[0]
  need(j.get('run_id')==t['run'] and j.get('run_attempt')==t['attempt'] and j.get('head_sha')==t['sha'] and j.get('name')==t['jobName'] and j.get('labels')==[t['runner']] and (j.get('status'),j.get('conclusion')) == ('completed','failure'),'Original renderer job differs')
  failed=[s for s in j.get('steps',[]) if s.get('number')==t['step']];need(len(failed)==1 and failed[0].get('conclusion')=='failure' and failed[0].get('name')==t['stepName'] and failed[0].get('status')=='completed' and failed[0].get('completed_at'),'Completed renderer failure step differs')
  uploads=[s for s in j.get('steps',[]) if s.get('number')==t['upload']];need(len(uploads)==1,'Diagnostic upload step missing');upload=uploads[0]
  need(upload.get('name')==t['uploadName'] and upload.get('status')=='completed' and upload.get('conclusion')=='success' and upload.get('started_at') and upload.get('completed_at'),'Original diagnostic upload did not complete successfully')
  w=b.get('workflow_run',{})
  need(b.get('id')==t['artifact'] and b.get('name')==t['artifactName'] and b.get('size_in_bytes')==t['size'] and b.get('digest')=='sha256:'+t['sha256'] and b.get('expired') is False and w.get('id')==t['run'] and w.get('head_sha')==t['sha'] and w.get('head_branch')==t['branch'] and w.get('repository_id')==r['repository']['id'] and failed[0]['completed_at']<=upload['started_at']<=b['created_at']<=b['updated_at']<=upload['completed_at'],'Original artifact differs')
  archive=work/'native.zip';get(base+f'actions/artifacts/{t["artifact"]}/zip',archive,t['size'],work,calls);receipt['archive']=ident(archive);need(receipt['archive']=={k:t[k] for k in ('size','sha256')},'Original ZIP bytes differ')
  wanted=[t['report'],*t['optional']];selected=[];inventory=[]
  with zipfile.ZipFile(archive) as z:
   entries=z.infolist();names=[e.filename for e in entries];need(len(entries)<=2000 and len(names)==len(set(names)),'Duplicate or excessive ZIP entries');need(all(names.count(name)==1 for name in wanted),'Exact original contract logs missing')
   need(all(0<=e.file_size<=32*1024**2 and not (e.flag_bits&1) for e in entries) and sum(e.file_size for e in entries)<=512*1024**2,'Original diagnostic expansion exceeds bound')
   need(z.testzip() is None,'Original ZIP CRC differs');receipt['allMembersCRCVerified']=True
   for e in entries:
    q=PurePosixPath(e.filename);need(not q.is_absolute() and '..' not in q.parts and '\\' not in e.filename and '\x00' not in e.filename and not stat.S_ISLNK(e.external_attr>>16),'Unsafe ZIP member')
    inventory.append(dict(path=e.filename,size=e.file_size,compressedSize=e.compress_size))
    if e.filename not in wanted:continue
    bound=t['limit'] if e.filename.endswith(('.json','.png')) else 8*1024**2;need(not e.is_dir() and 0<=e.file_size<=bound,'Selected report exceeds bound')
    raw=z.read(e);need(len(raw)==e.file_size,'Original member length differs');dest=out/'raw'/q;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(raw);selected.append(dict(path=e.filename,size=len(raw),sha256=sha(raw)))
   write(out/'inventory.json',dict(entries=inventory,extracted=selected,missingOptional=[n for n in wanted[1:] if n not in names]))
  diagnostics=[]
  for name in wanted:
   file=out/'raw'/name;raw=file.read_bytes()
   need(len(raw)<=1024**2,'Original contract log exceeds console bound')
   detail=dict(file=name,identity=ident(file),originalLog=raw.decode('utf-8'),acceptanceVerified=False)
   encoded=json.dumps(detail,ensure_ascii=True,allow_nan=False)
   need(len(encoded)<=2*1024**2,'Encoded original contract log exceeds console bound')
   diagnostics.append(dict(file=name,identity=ident(file)))
   print('MOUSE65_RENDERER_FAILURE_LOG '+encoded)
  write(out/'diagnosis.json',diagnostics);receipt['collectionComplete']=True
 except Exception as error:
  receipt['error']=dict(name=type(error).__name__,messageSHA256=sha(str(error).encode()));print(json.dumps(dict(collectionComplete=False,error=receipt['error'])));return 1
 finally:
  receipt['completedAt']=now();write(out/'collection.json',receipt)
 return 0
if __name__=='__main__':sys.exit(main())
