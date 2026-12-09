#!/usr/bin/env python3
"""Read only the existing small diagnostic artifact; do not repeat native tests."""
import argparse, hashlib, json, os, resource, subprocess, zipfile
from pathlib import Path
REPO='jeep-jim/OSMINOG'
BRANCH='mouse/read-only-mac65-source42-owner-failure'
RUN=48418385455
HEAD='f590f93237a4bea55501fcc9ba81cea26067476f'
ARTIFACT=16340353647
SIZE=433995
DIGEST='ac5451ecc0ca6b5ec36638813c9b5ae35a9282ea53e5aa3d09c5207c903a6b31'
def need(ok,message):
 if not ok:raise ValueError(message)
def identity(raw):return {'size':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}
def get(endpoint,path,limit):
 def cap():resource.setrlimit(resource.RLIMIT_FSIZE,(limit+1,limit+1))
 with path.open('xb') as out,(path.parent/(path.name+'.stderr')).open('xb') as err:
  r=subprocess.run(['gh','api','--method','GET','-H','X-GitHub-Api-Version: 2022-11-28','repos/'+REPO+'/'+endpoint],stdout=out,stderr=err,timeout=180,preexec_fn=cap)
 need(r.returncode==0 and path.stat().st_size<=limit,'Fixed read failed')
p=argparse.ArgumentParser();p.add_argument('--target',choices=['mac'],required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args()
need(os.getenv('GITHUB_REPOSITORY')==REPO and os.getenv('GITHUB_REF')=='refs/heads/'+BRANCH and os.getenv('GITHUB_EVENT_NAME')=='push','Read-only operator binding differs')
a.output.mkdir(parents=True,exist_ok=False);out=a.output/'result';out.mkdir()
get('actions/runs/'+str(RUN)+'/attempts/1',out/'run.json',2*1024**2)
r=json.loads((out/'run.json').read_bytes())
need(r['id']==RUN and r['run_attempt']==1 and r['head_sha']==HEAD and r['head_branch']==BRANCH and r['repository']['full_name']==REPO and r['head_repository']['full_name']==REPO and r['path']=='.github/workflows/mouse65-failure-readonly.yml' and r['event']=='push' and r['status']=='completed' and r['conclusion']=='success','Diagnostic execution differs')
get('actions/artifacts/'+str(ARTIFACT),out/'artifact.json',2*1024**2)
b=json.loads((out/'artifact.json').read_bytes());w=b['workflow_run']
need(b['id']==ARTIFACT and b['name']=='mouse65-source42-owner-failure-readonly-1' and b['size_in_bytes']==SIZE and b['digest']=='sha256:'+DIGEST and b['expired'] is False and w['id']==RUN and w['head_sha']==HEAD and w['repository_id']==r['repository']['id'],'Small diagnostic artifact differs')
archive=a.output/'diagnostic.zip';get('actions/artifacts/'+str(ARTIFACT)+'/zip',archive,SIZE)
need(identity(archive.read_bytes())=={'size':SIZE,'sha256':DIGEST},'Small diagnostic ZIP bytes differ')
with zipfile.ZipFile(archive) as z:
 names=z.namelist();need(len(names)==len(set(names)) and len(names)<=32,'Diagnostic archive entry set differs')
 def read(name,limit):
  need(names.count(name)==1,'Exact original diagnostic member missing')
  info=z.getinfo(name);need(0<info.file_size<=limit and not info.is_dir(),'Diagnostic member bound differs')
  raw=z.read(name);need(len(raw)==info.file_size,'Member length differs');return raw
 entries=z.infolist();need(all(0<=e.file_size<=32*1024**2 and not (e.flag_bits&1) for e in entries) and sum(e.file_size for e in entries)<=512*1024**2,'Diagnostic expansion differs')
 need(z.testzip() is None,'Diagnostic CRC differs')
 collectionRaw=read('collection.json',1024**2);collection=json.loads(collectionRaw);target=collection['target']
 need(collection['collectionComplete'] is True and collection['acceptanceVerified'] is False and collection['publicationTriggered'] is False and collection['allMembersCRCVerified'] is True and collection['archive']=={'size':1873777,'sha256':'64aa70a9d98e3026a52075ec5121be41ed90dcab064e91eecb7c32ac2d42cd39'},'Original fixed diagnostic ZIP collection differs')
 need(target['repo']==REPO and target['sha']=='82e2abb5e2b64d9bc829f401987898fc243c47e4' and target['run']==48411506250 and target['attempt']==1 and target['job']==148695270633 and target['step']==18 and target['upload']==19 and target['artifact']==16339888320 and collection['operator']['GITHUB_SHA']==HEAD,'Original completed-step collection binding differs')
 reportRaw=read('raw/mouse665-gestures.json',32*1024**2)
 need(identity(reportRaw)=={'size':3454644,'sha256':'6f2dcd267d1dea9405328fc62365885fbebdd3816e94e7136a79012ebc1130bd'},'Original gestures report bytes differ')
 report=json.loads(reportRaw);need(report.get('passed') is False and report.get('fixtureOnly') is True and report.get('pid')==41942 and report.get('error',{}).get('message')=='The first moving frame must start within150ms of the actual click','Original Nora failure differs')
 nora=report.get('nora');need(isinstance(nora,dict) and isinstance(nora.get('trace'),dict) and isinstance(nora['trace'].get('frames'),list),'Original Nora trace missing')
 selected={key:nora[key] for key in ('captureCountBefore','click','trace','firstMovingDelayMs','motionMedia','nativeDuring') if key in nora}
 for phase in ('before','opened'):
  value=nora.get(phase);need(isinstance(value,dict) and isinstance(value.get('ui'),dict),'Original Nora phase missing')
  selected[phase]={'native':value.get('native'),'ui':{key:value['ui'][key] for key in ('at','performanceNow','timeOrigin','clock','nora','held','overlay') if key in value['ui']}}
 result={'originalReport':identity(reportRaw),'sourceRun':48411506250,'sourceAttempt':1,'source':report.get('source'),'execution':report.get('execution'),'pid':report['pid'],'error':report['error'],'reportKeys':list(report),'noraKeys':list(nora),'nora':selected,'pageCaptures':report.get('pageCaptures'),'nativeInputCount':len(report.get('nativeInputs',[])),'nativeClicks':[row for row in report.get('nativeInputs',[]) if isinstance(row,dict) and row.get('selector')=='#desktops-button'],'projectionOnly':True,'acceptanceVerified':False,'publicationTriggered':False}
 raw=json.dumps(result,ensure_ascii=True,separators=(',',':'),allow_nan=False).encode();need(len(raw)<=1024**2,'Original Nora field subtree exceeds bound')
 (out/'detail.json').write_bytes(raw+b'\n');(out/'original-gestures.json').write_bytes(reportRaw);(out/'original-collection.json').write_bytes(collectionRaw)
 print('MOUSE65_NORA_OPENING_DETAIL '+raw.decode())
 print('MOUSE65_NORA_OPENING_DETAIL_IDENTITY '+json.dumps(identity(raw+b'\n')))
