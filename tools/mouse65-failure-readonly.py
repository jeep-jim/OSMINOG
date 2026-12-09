#!/usr/bin/env python3
"""One fixed read-only diagnostic download; never an acceptance decision."""
import argparse, hashlib, json, os, re, resource, stat, subprocess, sys, zipfile
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
W = '.github/workflows/mouse65-failure-readonly.yml'
T = {
 'mac': dict(repo='jeep-jim/OSMINOG', operator='mouse/read-only-mac65-source42-owner-failure',
  run=48411506250, attempt=1, sha='82e2abb5e2b64d9bc829f401987898fc243c47e4',
  branch='mouse/macos65-session-continuity', workflow='.github/workflows/mouse-macos-ui65.yml',
  job=148695270633, jobName='Mouse65 installed macOS arm64 session continuity', runner='macos-26', step=18,
  stepName='Verify installed owner continuity, keyless password saving, fullscreen and tab layout',
  upload=19, uploadName='Preserve owner continuity diagnostics',
  artifact=16339888320, artifactName='mouse65-macos-owner-failure-diagnostics-1', size=1873777,
  sha256='64aa70a9d98e3026a52075ec5121be41ed90dcab064e91eecb7c32ac2d42cd39',
  report='owner-write-failure.json', limit=32*1024**2,
  optional=['owner-summary.json','owner-write.json','owner-write.log',
   'owner-write-entry.json','owner-write-observed.json','owner-write-exit.json',
   'owner-write-termination.json','owner-write-welcome.json','owner-write-avatar.json',
   'account665-write.json','password65-write.json','mouse665-fullscreen.json','mouse665-gestures.json',
   'owner-fixture.log','display-preflight.json','python-display-preflight.json','package-inspection.json'])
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
  need(jobs.get('total_count')==len(jobs.get('jobs',[])),'Incomplete jobs');match=[j for j in jobs['jobs'] if j.get('id')==t['job']];need(len(match)==1,'Original native job missing');j=match[0]
  need(j.get('run_id')==t['run'] and j.get('run_attempt')==t['attempt'] and j.get('head_sha')==t['sha'] and j.get('name')==t['jobName'] and j.get('labels')==[t['runner']] and (j.get('status'),j.get('conclusion')) == ('completed','failure'),'Original native job differs')
  failed=[s for s in j.get('steps',[]) if s.get('number')==t['step']];need(len(failed)==1 and failed[0].get('conclusion')=='failure' and failed[0].get('name')==t['stepName'] and failed[0].get('status')=='completed' and failed[0].get('completed_at'),'Completed owner failure step differs')
  uploads=[s for s in j.get('steps',[]) if s.get('number')==t['upload']];need(len(uploads)==1,'Diagnostic upload step missing');upload=uploads[0]
  need(upload.get('name')==t['uploadName'] and upload.get('status')=='completed' and upload.get('conclusion')=='success' and upload.get('started_at') and upload.get('completed_at'),'Original diagnostic upload did not complete successfully')
  w=b.get('workflow_run',{})
  need(b.get('id')==t['artifact'] and b.get('name')==t['artifactName'] and b.get('size_in_bytes')==t['size'] and b.get('digest')=='sha256:'+t['sha256'] and b.get('expired') is False and w.get('id')==t['run'] and w.get('head_sha')==t['sha'] and w.get('head_branch')==t['branch'] and w.get('repository_id')==r['repository']['id'] and failed[0]['completed_at']<=upload['started_at']<=b['created_at']<=b['updated_at']<=upload['completed_at'],'Original artifact differs')
  archive=work/'native.zip';get(base+f'actions/artifacts/{t["artifact"]}/zip',archive,t['size'],work,calls);receipt['archive']=ident(archive);need(receipt['archive']=={k:t[k] for k in ('size','sha256')},'Original ZIP bytes differ')
  wanted=[t['report'],*t['optional']];selected=[];inventory=[]
  with zipfile.ZipFile(archive) as z:
   entries=z.infolist();names=[e.filename for e in entries];need(len(entries)<=2000 and len(names)==len(set(names)),'Duplicate or excessive ZIP entries');need(names.count(wanted[0])==1 and names.count('owner-summary.json')==1,'Exact owner failure and summary missing')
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
  for name in ['owner-summary.json',t['report'],'owner-write.json','account665-write.json','password65-write.json','mouse665-fullscreen.json','mouse665-gestures.json']:
   file=out/'raw'/name
   if not file.is_file():continue
   report=json.loads(file.read_bytes());need(isinstance(report,dict),'Original report shape differs')
   checks=report.get('checks',{});need(isinstance(checks,dict),'Original checks shape differs');keys=list(checks)
   failure=report.get('failure');error=report.get('error')
   def failure_detail(value):
    if isinstance(value,str):return value[:8192]
    if isinstance(value,dict):return {k:str(value[k])[:8192] for k in ('name','message','stack') if k in value}
    return clean(value)
   detail=dict(file=name,identity=ident(file),passed=report.get('passed'),source=report.get('source'),execution=report.get('execution'),reportKeys=[key(k) for k in report],checksInsertionOrder=[key(k) for k in keys],lastRecordedCheck=key(keys[-1]) if keys else None,completionNotInferredFromKeyPresence=True,failure=failure_detail(failure),error=failure_detail(error))
   for field in ('mode','phase','stage','completed','startedAt','completedAt','nativeInputs','inputs','failureDiagnostics','failedUI','restored','nora','cases'):
    if field in report:detail[field]=clean(report[field])
   if keys:detail['lastCheck']=clean(checks[keys[-1]])
   diagnostics.append(detail)
   console=dict(detail);encoded=json.dumps(console,ensure_ascii=True,allow_nan=False)
   if len(encoded)>120000:
    for field in ('lastCheck','nativeInputs','inputs','failureDiagnostics','failedUI','nora','cases'):console.pop(field,None)
    console['consoleBoundReached']=True;encoded=json.dumps(console,ensure_ascii=True,allow_nan=False)
   need(len(encoded)<=120000,'Bounded diagnostic console exceeded');print('MOUSE65_OWNER_FAILURE_DETAIL '+encoded)
  write(out/'diagnosis.json',diagnostics);receipt['collectionComplete']=True
 except Exception as error:
  receipt['error']=dict(name=type(error).__name__,messageSHA256=sha(str(error).encode()));print(json.dumps(dict(collectionComplete=False,error=receipt['error'])));return 1
 finally:
  receipt['completedAt']=now();write(out/'collection.json',receipt)
 return 0
if __name__=='__main__':sys.exit(main())
