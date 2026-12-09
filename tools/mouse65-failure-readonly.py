#!/usr/bin/env python3
"""One fixed read-only diagnostic download; never an acceptance decision."""
import argparse, hashlib, json, os, re, resource, stat, subprocess, sys, zipfile
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
W = '.github/workflows/mouse65-failure-readonly.yml'
T = {
 'mac': dict(repo='jeep-jim/OSMINOG-Releases', operator='mouse/read-only-mac65-publisher4-failure',
  run=48396079372, attempt=1, sha='4dc2435227926661c6a6ef6becbc198687be6545',
  branch='mouse/publish65-macos-session', workflow='.github/workflows/publish-mouse665-macos.yml',
  job=148636794062, jobName='fresh-macos', runner='macos-26', step=13,
  artifact=16332513989, artifactName='mouse65-publisher-macos-1', size=53585601,
  sha256='ffa3a807fcc5ca525f284c0927e9479ddb3ef9c00e9ac56f726f13f3542a183a',
  folder='mouse65-native', report='installed-read.json', limit=64*1024**2,
  optional=['installed-write.json','installed-read.log','installed-write.log','summary.json']),
 'windows': dict(repo='jeep-jim/OSMINOG', operator='mouse/read-only-windows65-source17-failure',
  run=48396993406, attempt=1, sha='f440a1f716d2103edd5d08ddd574119b16cd2d02',
  branch='mouse/windows65-session-continuity', workflow='.github/workflows/mouse-windows-ui65.yml',
  job=148644318973, jobName='Mouse65 installed Windows x64 editing tools', runner='windows-2022', step=11,
  artifact=16335275908, artifactName='mouse65-windows-x64-verification-1', size=117827615,
  sha256='1e96bf2e8d6581bfcfcc540665626f5119fec19a910a44e426772768536c7ccf',
  folder='mouse65-native/retained', report='mouse-628-progress.json', limit=8*1024**2,
  optional=['mouse-windows-smoke-write.json','mouse-windows-smoke-write.log','mouse-windows-verification.json'])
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
  if field=='selector' and re.fullmatch(r'#[a-z][a-z0-9-]{0,79}',v):return v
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
  need(r.get('id')==t['run'] and r.get('run_attempt')==t['attempt'] and r.get('head_sha')==t['sha'] and r.get('head_branch')==t['branch'] and r.get('path')==t['workflow'] and r.get('event')=='push' and r.get('repository',{}).get('full_name')==t['repo'] and r.get('head_repository',{}).get('full_name')==t['repo'] and r.get('status')=='completed' and r.get('conclusion')=='failure','Original failed run differs')
  need(jobs.get('total_count')==len(jobs.get('jobs',[])),'Incomplete jobs');match=[j for j in jobs['jobs'] if j.get('id')==t['job']];need(len(match)==1,'Original native job missing');j=match[0]
  need(j.get('run_id')==t['run'] and j.get('run_attempt')==t['attempt'] and j.get('head_sha')==t['sha'] and j.get('name')==t['jobName'] and j.get('labels')==[t['runner']] and j.get('status')=='completed' and j.get('conclusion')=='failure','Original native job differs')
  failed=[s for s in j.get('steps',[]) if s.get('conclusion')=='failure'];need(failed and failed[0].get('number')==t['step'],'First failed step differs')
  w=b.get('workflow_run',{})
  need(b.get('id')==t['artifact'] and b.get('name')==t['artifactName'] and b.get('size_in_bytes')==t['size'] and b.get('digest')=='sha256:'+t['sha256'] and b.get('expired') is False and w.get('id')==t['run'] and w.get('head_sha')==t['sha'] and w.get('head_branch')==t['branch'] and w.get('repository_id')==r['repository']['id'] and j['started_at']<=b['created_at']<=b['updated_at']<=j['completed_at'],'Original artifact differs')
  archive=work/'native.zip';get(base+f'actions/artifacts/{t["artifact"]}/zip',archive,t['size'],work,calls);receipt['archive']=ident(archive);need(receipt['archive']=={k:t[k] for k in ('size','sha256')},'Original ZIP bytes differ')
  wanted=[t['folder']+'/'+n for n in [t['report'],*t['optional']]];selected=[];inventory=[]
  with zipfile.ZipFile(archive) as z:
   entries=z.infolist();names=[e.filename for e in entries];need(len(entries)<=2000 and len(names)==len(set(names)),'Duplicate or excessive ZIP entries');need(names.count(wanted[0])==1,'Exact current report missing')
   for e in entries:
    q=PurePosixPath(e.filename);need(not q.is_absolute() and '..' not in q.parts and '\\' not in e.filename and '\x00' not in e.filename and not stat.S_ISLNK(e.external_attr>>16),'Unsafe ZIP member')
    inventory.append(dict(path=e.filename,size=e.file_size,compressedSize=e.compress_size))
    if e.filename not in wanted:continue
    bound=t['limit'] if e.filename.endswith('.json') else 8*1024**2;need(not e.is_dir() and 0<=e.file_size<=bound,'Selected report exceeds bound')
    raw=z.read(e);need(len(raw)==e.file_size,'Original member length differs');dest=out/'raw'/q;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(raw);selected.append(dict(path=e.filename,size=len(raw),sha256=sha(raw)))
   write(out/'inventory.json',dict(entries=inventory,extracted=selected,missingOptional=[n for n in wanted[1:] if n not in names]))
  report=json.loads((out/'raw'/wanted[0]).read_bytes());checks=report.get('checks',{});need(isinstance(checks,dict),'Checks shape differs');keys=list(checks)
  diagnostic=dict(reportKeys=[key(k) for k in report],checksInsertionOrder=[key(k) for k in keys],lastRecordedCheck=key(keys[-1]) if keys else None,completionNotInferredFromKeyPresence=True,checks=clean(checks),failure=clean(report.get('failure')),error=clean(report.get('error')))
  for name in ('noraHold','nativeInputs','inputs','screenshots','captures','failedUI','restored'):
   if name in report:diagnostic[name]=clean(report[name])
  write(out/'diagnosis.json',diagnostic);receipt['collectionComplete']=True
  encoded=json.dumps(diagnostic,ensure_ascii=True)
  if len(encoded)<=120000:print(encoded)
  else:
   minimal=dict(diagnosis=ident(out/'diagnosis.json'),checksInsertionOrder=diagnostic['checksInsertionOrder'][:256],consoleBoundReached=True,noraFlags=clean(report.get('noraHold',{}).get('lastObservation',{}).get('nora',{})))
   line=json.dumps(minimal,ensure_ascii=True);print(line if len(line)<=120000 else json.dumps(dict(diagnosis=ident(out/'diagnosis.json'),consoleBoundReached=True)))
 except Exception as error:
  receipt['error']=dict(name=type(error).__name__,messageSHA256=sha(str(error).encode()));print(json.dumps(dict(collectionComplete=False,error=receipt['error'])));return 1
 finally:
  receipt['completedAt']=now();write(out/'collection.json',receipt)
 return 0
if __name__=='__main__':sys.exit(main())
