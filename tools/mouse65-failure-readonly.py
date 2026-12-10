#!/usr/bin/env python3
"""Read one exact failed Windows21 native artifact; no acceptance or retry."""
import argparse, base64, hashlib, json, os, re, resource, stat, subprocess, sys, zipfile
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
W = '.github/workflows/mouse65-failure-readonly.yml'
T = dict(repo='jeep-jim/OSMINOG', operator='mouse/read-only-windows65-source21-polish-failure',
 run=48439955853, attempt=1, sha='c94655db7332c26c33279e85b528a24a5a847c40',
 branch='mouse/windows65-session-continuity', workflow='.github/workflows/mouse-windows-ui65.yml',
 job=148793386995, jobName='Mouse65 installed Windows x64 editing tools', runner='windows-2022',
 step=11, stepName='Install exact bytes, prove both published56 upgrades and all retained and new native phases',
 upload=14, uploadName='Run actions/upload-artifact@v4',
 artifact=16352947528, artifactName='mouse65-windows-x64-verification-1', size=141118294,
 sha256='4dde46c708452d5fc9b24824290d67537710d4f9537a1e3b5dd9fb0300375084')
JOBS = {
 148788694685: ('Mouse65 Windows renderer and retained profile contracts', 'success', 'ubuntu-24.04'),
 148788695196: ('Mouse65 public identity and file rendezvous readiness', 'success', 'ubuntu-24.04'),
 148793386995: ('Mouse65 installed Windows x64 editing tools', 'failure', 'windows-2022'),
 148803710389: ('Mouse65 installed Windows x64 modern runner', 'skipped', 'windows-latest')}
FOLDER = 'mouse65-native/retained/'
REPORT = FOLDER+'mouse-643-polish.json'
WRITTEN = FOLDER+'mouse-643-polish-write.json'
PROCESSES = FOLDER+'mouse-643-polish-processes.json'
REQUIRED = (REPORT, WRITTEN, PROCESSES)
OPTIONAL = tuple(FOLDER+name for name in ('mouse-643-polish-write.log', 'mouse-643-polish-read.log'))
# Exact original predicate from Source21 reader b8a84d9ac8d98528cb9d68c12453d365b26d7618.
# Its diagnostic match below is not a substitute for that independent reader.
ACTIVE_FADE_PATTERN = r'linear-gradient\((?:180deg )?in srgb, (.+) 50%, rgba\(0, 0, 0, 0\) calc\(100% - 1px\)\)'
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
  for name,ep in [('whole-run',f'actions/runs/{t["run"]}'),('run',f'actions/runs/{t["run"]}/attempts/{t["attempt"]}'),('jobs',f'actions/runs/{t["run"]}/attempts/{t["attempt"]}/jobs?per_page=100'),('artifact',f'actions/artifacts/{t["artifact"]}'),('artifacts',f'actions/runs/{t["run"]}/artifacts?per_page=100')]:
   file=out/(name+'.json');get(base+ep,file,4*1024**2,work,calls);data[name]=json.loads(file.read_bytes())
  r,jobs,b=data['run'],data['jobs'],data['artifact']
  receipt['metadataObservedAt']=now();listed=data['artifacts'].get('artifacts',[])
  need(data['artifacts'].get('total_count')==len(listed) and len({x.get('id') for x in listed})==len(listed),'Incomplete or duplicate artifact inventory')
  matches=[x for x in listed if x.get('name')==t['artifactName']]
  need(len(matches)==1 and matches[0]==b,'Unique original native artifact differs')
  for original in (data['whole-run'],r):
   need(original.get('id')==t['run'] and original.get('run_attempt')==t['attempt'] and original.get('head_sha')==t['sha'] and original.get('head_branch')==t['branch'] and original.get('path')==t['workflow'] and original.get('event')=='push' and original.get('repository',{}).get('full_name')==t['repo'] and original.get('head_repository',{}).get('full_name')==t['repo'] and original.get('status')=='completed' and original.get('conclusion')=='failure','Original failed run differs')
  need(jobs.get('total_count')==4==len(jobs.get('jobs',[])) and {j.get('id') for j in jobs['jobs']}==set(JOBS),'Incomplete original four jobs')
  for original in jobs['jobs']:
   name,conclusion,label=JOBS[original['id']]
   need(original.get('run_id')==t['run'] and original.get('run_attempt')==t['attempt'] and original.get('head_sha')==t['sha'] and original.get('name')==name and original.get('labels')==[label] and original.get('status')=='completed' and original.get('conclusion')==conclusion,'Original source job differs')
  match=[j for j in jobs['jobs'] if j.get('id')==t['job']];need(len(match)==1,'Original native job missing');j=match[0]
  need(j.get('run_id')==t['run'] and j.get('run_attempt')==t['attempt'] and j.get('head_sha')==t['sha'] and j.get('name')==t['jobName'] and j.get('labels')==[t['runner']] and j.get('status')=='completed' and j.get('conclusion')=='failure','Original native job differs')
  failed=[s for s in j.get('steps',[]) if s.get('conclusion')=='failure']
  need(len(failed)==1 and failed[0].get('number')==t['step'] and failed[0].get('status')=='completed' and failed[0].get('name')==t['stepName'],'Exact completed failed step differs')
  uploads=[s for s in j.get('steps',[]) if s.get('number')==t['upload']];need(len(uploads)==1,'Original upload missing');upload=uploads[0]
  need(upload.get('name')==t['uploadName'] and upload.get('status')=='completed' and upload.get('conclusion')=='success','Original diagnostic upload did not complete')
  w=b.get('workflow_run',{})
  need(b.get('id')==t['artifact'] and b.get('name')==t['artifactName'] and b.get('size_in_bytes')==t['size'] and b.get('digest')=='sha256:'+t['sha256'] and b.get('expired') is False and w.get('id')==t['run'] and w.get('head_sha')==t['sha'] and w.get('head_branch')==t['branch'] and w.get('repository_id')==r['repository']['id'],'Original artifact identity differs')
  need(j['started_at']<=failed[0]['started_at']<=failed[0]['completed_at']<=upload['started_at']<=b['created_at']<=b['updated_at']<=upload['completed_at']<=j['completed_at'],'Original job/upload/artifact chronology differs')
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
  reportFile=out/'raw'/REPORT;writtenFile=out/'raw'/WRITTEN;processesFile=out/'raw'/PROCESSES
  report=json.loads(reportFile.read_bytes());written=json.loads(writtenFile.read_bytes());processes=json.loads(processesFile.read_bytes())
  need(all(isinstance(value,dict) for value in (report,written,processes)),'Original polish report shape differs')
  need(processes.get('reportSha256')==ident(reportFile)['sha256'] and processes.get('write',{}).get('reportSha256')==ident(writtenFile)['sha256'],'Original process receipt hashes differ')
  rows=report.get('write',{}).get('chrome')
  need(isinstance(rows,list) and 0<len(rows)<=32 and all(isinstance(row,dict) for row in rows),'Original chrome observations missing')
  def fields(value,names):
   return {name:value[name] for name in names if name in value} if isinstance(value,dict) else value
  def paint_row(row,index,phase):
   state=row.get('state',{});need(isinstance(state,dict) and isinstance(state.get('tabs'),list),'Original chrome state shape differs')
   tabs=state['tabs'];need(len(tabs)<=256 and all(isinstance(tab,dict) for tab in tabs),'Original tab observations exceed bound')
   active=[tab for tab in tabs if tab.get('active') is True]
   measured=[]
   for tab in active:
    image=tab.get('image');match=re.fullmatch(ACTIVE_FADE_PATTERN,image) if isinstance(image,str) else None
    measured.append({**fields(tab,('id','active','image','background','color','opacity','titleWeight','radii')),
     'diagnosticOriginalPatternMatch':match is not None,'matchedFirstStop':match[1] if match is not None else None})
   return dict(index=index,phase=phase,theme=row.get('theme'),mode=row.get('mode'),
    renderer=state.get('renderer'),paintContext=state.get('paintContext'),toolbarPalette=state.get('toolbarPalette'),
    toolbar=fields(state.get('toolbar'),('background','image','color','opacity')),
    active=measured,inactive=[fields(tab,('id','active','image','background','color','opacity','titleWeight','radii')) for tab in tabs if tab.get('active') is not True],
    capture=fields(row.get('capture'),('file','sha256','size')))
  paints=[paint_row(row,index,'chrome') for index,row in enumerate(rows)]
  for index,row in enumerate(rows):
   if isinstance(row.get('hover'),dict) and isinstance(row['hover'].get('state'),dict):
    paints.append(paint_row({**row,**row['hover']},index,'hover'))
  diagnostic={'originalReport':ident(reportFile),'originalWrittenReport':ident(writtenFile),'originalProcesses':ident(processesFile),
   'source':{'sha':t['sha'],'run':t['run'],'attempt':t['attempt'],'job':t['job']},
   'reportIdentity':fields(report,('schema','version','platform','arch','pid','writePid','phase','ok','writeComplete','awaitingRestart','error')),
   'predicate':{'readerBlob':'b8a84d9ac8d98528cb9d68c12453d365b26d7618','function':'windows_active_tab_paint',
    'pattern':ACTIVE_FADE_PATTERN,'originalError':'current active tab does not have its exact two-stop downward sRGB fade','diagnosticOnly':True},
   'chromeRows':paints,'acceptanceVerified':False}
  need(len(canonical(diagnostic))<=2*1024**2,'Focused original paint subtree exceeds bound')
  write(out/'polish-diagnosis.json',diagnostic)
  # Every selected original remains byte-for-byte in the derived artifact. The
  # unchanged frozen chunk transport carries their exact bytes in base64.
  files={'polish-diagnosis.json':diagnostic,'native-inventory.json':inventoryResult}
  used=sum(len(canonical(value)) for value in files.values());need(used<=MAX_RESULT_BYTES,'Focused diagnosis exceeds console bound')
  for index,row in enumerate(selected):
   raw=(out/'raw'/row['path']).read_bytes();envelope={**row,'encoding':'base64','data':base64.b64encode(raw).decode('ascii')}
   size=len(canonical(envelope));need(used+size<=MAX_RESULT_BYTES,'All fixed original reports exceed console bound')
   files[f'native-file-{index:02d}.json']=envelope;used+=size
  receipt['consoleOriginalOmissions']=[]
  brief={'originalReport':ident(reportFile),'predicate':diagnostic['predicate'],'chromeRows':paints,'acceptanceVerified':False}
  if len(canonical(brief))>60000:brief={'originalReport':ident(reportFile),'diagnosis':ident(out/'polish-diagnosis.json'),'completeFieldsInFrozenChunks':True,'acceptanceVerified':False}
  print('MOUSE65_WINDOWS21_POLISH_PAINT '+json.dumps(brief,ensure_ascii=True,allow_nan=False))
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
