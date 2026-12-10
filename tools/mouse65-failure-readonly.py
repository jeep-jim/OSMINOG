#!/usr/bin/env python3
"""Read one exact failed Source46 native artifact for two original failures; no acceptance or retry."""
import argparse, base64, hashlib, json, os, re, resource, stat, subprocess, sys, zipfile
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
W = '.github/workflows/mouse65-failure-readonly.yml'
T = dict(repo='jeep-jim/OSMINOG', operator='mouse/read-only-mac65-source46-native-failure',
 run=48439707977, attempt=1, sha='fd99a2ea1555281d8a14da04c6e559c000841617',
 branch='mouse/macos65-session-continuity', workflow='.github/workflows/mouse-macos-ui65.yml',
 job=148793490865, jobName='Mouse65 installed macOS arm64 session continuity', runner='macos-26',
 step=21, stepName='Verify actual signed-in published64 profile and v1 password vault migrate to65',
 notebookStep=14, notebookStepName='Verify native notebook, durable restart and full-resolution archive editing',
 upload=25, uploadName='Run actions/upload-artifact@v4',
 artifact=16352991501, artifactName='mouse65-macos-arm64-verification-1', size=39854691,
 sha256='010dc141cf5c07a4d16d74b8e86d5c2771347ce5561b7912435b93e673a5ac6b')
CONTROLS = 'mouse65-notebook/tools64-controls.json'
ACCOUNT = 'upgrades/account64/'
REQUIRED = (CONTROLS, ACCOUNT+'account665-upgrade.json', ACCOUNT+'account-upgrade-keychain.json',
 ACCOUNT+'account-upgrade65.log')
OPTIONAL = tuple(ACCOUNT+name for name in ('account-upgrade65.json', 'account-upgrade64.json', 'account-upgrade64.log',
 'account-upgrade64-register-app.log', 'account-upgrade64-signed-write-app.log',
 'account-upgrade65-signed-read-app.log', 'account-upgrade65-signed-read-startup.sample.txt',
 'account-upgrade-keychain-create.json', 'account-upgrade-keychain-admit.json', 'owner-fixture.log'))
# These definitions are copied unchanged from the frozen review transport at
# OSMINOG-Releases/9759817556043950ddabf10e691b3edf43533c1e.
MAX_RESULT_BYTES = 16 * 1024**2
CHUNK_CHARS = 4096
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
 p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);a=p.parse_args();t=T
 need(os.getenv('GITHUB_REPOSITORY')==t['repo'] and os.getenv('GITHUB_REF')=='refs/heads/'+t['operator'] and os.getenv('GITHUB_EVENT_NAME')=='push' and os.getenv('GITHUB_WORKFLOW_REF')==t['repo']+'/'+W+'@refs/heads/'+t['operator'],'Operator binding differs')
 a.output.mkdir(parents=True,exist_ok=False);out=a.output/'result';work=a.output/'work';out.mkdir();work.mkdir()
 calls=[];receipt=dict(target=t,acceptanceVerified=False,publicationTriggered=False,collectionComplete=False,requests=calls,startedAt=now(),operator={k:os.getenv(k) for k in ('GITHUB_SHA','GITHUB_RUN_ID','GITHUB_RUN_ATTEMPT')})
 try:
  base='repos/'+t['repo']+'/';data={}
  for name,ep in [('run',f'actions/runs/{t["run"]}/attempts/{t["attempt"]}'),('jobs',f'actions/runs/{t["run"]}/attempts/{t["attempt"]}/jobs?per_page=100'),('artifact',f'actions/artifacts/{t["artifact"]}'),('artifacts',f'actions/runs/{t["run"]}/artifacts?per_page=100')]:
   file=out/(name+'.json');get(base+ep,file,4*1024**2,work,calls);data[name]=json.loads(file.read_bytes())
  r,jobs,b=data['run'],data['jobs'],data['artifact']
  receipt['metadataObservedAt']=now();listed=data['artifacts'].get('artifacts',[])
  need(data['artifacts'].get('total_count')==len(listed) and len({x.get('id') for x in listed})==len(listed),'Incomplete or duplicate artifact inventory')
  matches=[x for x in listed if x.get('name')==t['artifactName']]
  need(len(matches)==1 and matches[0]==b,'Unique original native artifact differs')
  need(r.get('id')==t['run'] and r.get('run_attempt')==t['attempt'] and r.get('head_sha')==t['sha'] and r.get('head_branch')==t['branch'] and r.get('path')==t['workflow'] and r.get('event')=='push' and r.get('repository',{}).get('full_name')==t['repo'] and r.get('head_repository',{}).get('full_name')==t['repo'] and r.get('status')=='completed' and r.get('conclusion')=='failure','Original failed run differs')
  need(jobs.get('total_count')==3==len(jobs.get('jobs',[])),'Incomplete original three jobs')
  match=[j for j in jobs['jobs'] if j.get('id')==t['job']];need(len(match)==1,'Original native job missing');j=match[0]
  need(j.get('run_id')==t['run'] and j.get('run_attempt')==t['attempt'] and j.get('head_sha')==t['sha'] and j.get('name')==t['jobName'] and j.get('labels')==[t['runner']] and j.get('status')=='completed' and j.get('conclusion')=='failure','Original native job differs')
  failed=[s for s in j.get('steps',[]) if s.get('conclusion')=='failure']
  need([s.get('number') for s in failed]==[t['notebookStep'],t['step']] and all(s.get('status')=='completed' for s in failed) and failed[0].get('name')==t['notebookStepName'] and failed[1].get('name')==t['stepName'],'Exact two completed failed steps differ')
  uploads=[s for s in j.get('steps',[]) if s.get('number')==t['upload']];need(len(uploads)==1,'Original upload missing');upload=uploads[0]
  need(upload.get('name')==t['uploadName'] and upload.get('status')=='completed' and upload.get('conclusion')=='success','Original diagnostic upload did not complete')
  w=b.get('workflow_run',{})
  need(b.get('id')==t['artifact'] and b.get('name')==t['artifactName'] and b.get('size_in_bytes')==t['size'] and b.get('digest')=='sha256:'+t['sha256'] and b.get('expired') is False and w.get('id')==t['run'] and w.get('head_sha')==t['sha'] and w.get('head_branch')==t['branch'] and w.get('repository_id')==r['repository']['id'],'Original artifact identity differs')
  need(j['started_at']<=failed[0]['started_at']<=failed[0]['completed_at']<=failed[1]['started_at']<=failed[1]['completed_at']<=upload['started_at']<=b['created_at']<=b['updated_at']<=upload['completed_at']<=j['completed_at'],'Original job/upload/artifact chronology differs')
  archive=work/'native.zip';get(base+f'actions/artifacts/{t["artifact"]}/zip',archive,t['size'],work,calls)
  receipt['archive']=ident(archive);need(receipt['archive']=={k:t[k] for k in ('size','sha256')},'Original ZIP bytes differ')
  required=list(REQUIRED);wanted=required+list(OPTIONAL);selected=[];inventory=[]
  with zipfile.ZipFile(archive) as z:
   entries=z.infolist();names=[e.filename for e in entries]
   need(len(entries)<=2000 and len(names)==len(set(names)) and all(names.count(name)==1 for name in required),'Missing, duplicate or excessive ZIP members')
   need(all(0<=e.file_size<=64*1024**2 and not(e.flag_bits&1) for e in entries) and sum(e.file_size for e in entries)<=512*1024**2,'Original ZIP expansion exceeds bound')
   for e in entries:
    q=PurePosixPath(e.filename)
    need(not q.is_absolute() and '..' not in q.parts and '\\' not in e.filename and '\x00' not in e.filename and not stat.S_ISLNK(e.external_attr>>16),'Unsafe ZIP member')
    inventory.append(dict(path=e.filename,size=e.file_size,compressedSize=e.compress_size,crc32=f'{e.CRC:08x}'))
   write(out/'inventory.json',dict(entries=inventory))
   need(z.testzip() is None,'Original ZIP CRC differs');receipt['allMembersCRCVerified']=True
   for name in wanted:
    if name not in names:continue
    e=z.getinfo(name);need(not e.is_dir() and e.file_size<=(32*1024**2 if name.endswith('.json') else 8*1024**2),'Selected original exceeds bound')
    raw=z.read(e);need(len(raw)==e.file_size,'Original member length differs')
    dest=out/'raw'/name;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(raw);selected.append(dict(path=name,**digest(raw)))
  inventoryResult=dict(entries=inventory,extracted=selected,missingOptional=[name for name in wanted if name not in names])
  write(out/'inventory.json',inventoryResult)
  controlsFile=out/'raw'/CONTROLS
  need(ident(controlsFile)=={'size':10535941,'sha256':'f58a27894e761ebf197cb1050774a1dd00ad31f3d8e7d34f4e10d92664a41de5'},'Previously collected original controls bytes differ')
  controls=json.loads(controlsFile.read_bytes())
  need(controls.get('passed') is False and controls.get('source')=={'sha':t['sha'],'runId':str(t['run']),'attempt':str(t['attempt'])},'Original controls source differs')
  appearance=controls.get('appearance');need(isinstance(appearance,dict) and isinstance(appearance.get('samples'),list),'Original appearance samples missing')
  sampler={'originalReport':ident(controlsFile),'source':controls.get('source'),'execution':controls.get('execution'),'pid':controls.get('pid'),
   'failure':controls.get('failure'),'appearanceKeys':list(appearance),'samples':appearance['samples'],'acceptanceVerified':False}
  need(len(canonical(sampler))<=2*1024**2,'Focused original sampler subtree exceeds bound')
  def read_account(name):
   file=out/'raw'/ACCOUNT/name
   return json.loads(file.read_bytes()) if file.is_file() else None
  summary=read_account('account665-upgrade.json');keychain=read_account('account-upgrade-keychain.json');report=read_account('account-upgrade65.json')
  need(isinstance(summary,dict) and isinstance(keychain,dict) and (report is None or isinstance(report,dict)),'Original account report shape differs')
  diagnostics={'source':summary.get('source'),'execution':summary.get('execution'),'summaryFailure':summary.get('failure'),
   'keychainScope':summary.get('keychainScope'),'keychainNativeExit':summary.get('keychainNativeExit'),
   'keychainNativeCleanup':summary.get('keychainNativeCleanup'),'keychain':keychain,'accountReportPresent':report is not None,
   'account':({k:report[k] for k in ('mode','version','ok','stage','failure','nativeExit','process','identity','keychainConsent','startupDiagnostic','completedAt') if k in report} if report is not None else None),
   'acceptanceVerified':False}
  write(out/'sampler-diagnosis.json',sampler);write(out/'account-diagnosis.json',diagnostics)
  # Original files remain byte-for-byte in the artifact. The frozen JSON chunk
  # transport wraps their original bytes in base64, including JSON and log files.
  files={'sampler-diagnosis.json':sampler,'account-diagnosis.json':diagnostics,'native-inventory.json':inventoryResult}
  used=sum(len(canonical(value)) for value in files.values());need(used<=MAX_RESULT_BYTES,'Focused diagnosis exceeds console bound')
  omitted=[]
  for index,row in enumerate(selected):
   if row['path']==CONTROLS:
    omitted.append({**row,'reason':'full-controls-retained-in-derived-artifact; exact-original-samples-emitted'});continue
   raw=(out/'raw'/row['path']).read_bytes()
   envelope={**row,'encoding':'base64','data':base64.b64encode(raw).decode('ascii')}
   size=len(canonical(envelope))
   if used+size<=MAX_RESULT_BYTES:
    files[f'native-file-{index:02d}.json']=envelope;used+=size
   else:omitted.append(row)
  receipt['consoleOriginalOmissions']=omitted
  brief={'accountFailure':report.get('failure') if report else None,'accountStage':report.get('stage') if report else None,
   'summaryFailure':summary.get('failure'),'keychainCleanupErrors':keychain.get('cleanupErrors'),'samplerFailure':controls.get('failure')}
  print('MOUSE65_NATIVE_FAILURE_DETAIL '+json.dumps(brief,ensure_ascii=True,allow_nan=False))
  encoded,manifest=emit_chunks(files)
  write(out/'console-manifest.json',manifest);receipt['collectionComplete']=True
 except Exception as error:
  receipt['error']=dict(name=type(error).__name__,messageSHA256=sha(str(error).encode()))
  print(json.dumps(dict(collectionComplete=False,error=receipt['error'])))
  return 1
 finally:
  receipt['completedAt']=now();write(out/'collection.json',receipt)
 return 0
if __name__=='__main__':sys.exit(main())
