#!/usr/bin/env python3
"""Read only the existing small diagnostic artifact; do not repeat native tests."""
import argparse, hashlib, json, os, resource, subprocess, zipfile
from pathlib import Path
REPO='jeep-jim/OSMINOG'
BRANCH='mouse/read-only-mac65-source42-notebook-failure'
RUN=48416965649
HEAD='c8d5fd14792d9ff865d48f52a565a02c1e67d60f'
ARTIFACT=16341381287
SIZE=2106804
DIGEST='72db16cca9fd9135137bb4f0657ea4d1e7070827f2acbf20bc2bc91b33acb603'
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
need(b['id']==ARTIFACT and b['name']=='mouse65-source42-notebook-failure-readonly-1' and b['size_in_bytes']==SIZE and b['digest']=='sha256:'+DIGEST and b['expired'] is False and w['id']==RUN and w['head_sha']==HEAD and w['repository_id']==r['repository']['id'],'Small diagnostic artifact differs')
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
 need(collection['collectionComplete'] is True and collection['acceptanceVerified'] is False and collection['publicationTriggered'] is False and collection['allMembersCRCVerified'] is True and collection['archive']=={'size':15233933,'sha256':'282a6bd88f47110d12a9ea13691e5b5de0dbdfd34a04133d7ba88f7a2952d261'},'Original fixed diagnostic ZIP collection differs')
 need(target['repo']==REPO and target['sha']=='82e2abb5e2b64d9bc829f401987898fc243c47e4' and target['run']==48411506250 and target['attempt']==1 and target['job']==148695270633 and target['step']==14 and target['upload']==15 and target['artifact']==16340675316 and collection['operator']['GITHUB_SHA']==HEAD,'Original completed-step collection binding differs')
 reportRaw=read('raw/tools64-controls.json',32*1024**2)
 need(identity(reportRaw)=={'size':10293665,'sha256':'051682a2218b943af1a65af7addb9aa20428c2c036e321a04ce163da2fedc5ce'},'Original controls report bytes differ')
 report=json.loads(reportRaw);need(report.get('passed') is False and report.get('fixtureOnly') is True and report.get('pid')==35539 and report.get('failure',{}).get('message')=='Tools64 timeout: native sampled color restored settings and released its visible helper','Original sampler failure differs')
 appearance=report.get('appearance');need(isinstance(appearance,dict),'Original appearance missing');samples=appearance.get('samples');need(isinstance(samples,list) and 1<=len(samples)<=2,'Original appearance samples missing')
 result={'originalReport':identity(reportRaw),'sourceRun':48411506250,'sourceAttempt':1,'source':report.get('source'),'execution':report.get('execution'),'pid':report['pid'],'failure':report['failure'],'appearanceKeys':list(appearance),'samples':samples,'acceptanceVerified':False,'publicationTriggered':False}
 raw=json.dumps(result,ensure_ascii=True,separators=(',',':'),allow_nan=False).encode();need(len(raw)<=1024**2,'Original sampler field subtree exceeds bound')
 (out/'detail.json').write_bytes(raw+b'\n');(out/'original-controls.json').write_bytes(reportRaw);(out/'original-collection.json').write_bytes(collectionRaw)
 print('MOUSE65_SAMPLER_SELECTION_DETAIL '+raw.decode())
 print('MOUSE65_SAMPLER_SELECTION_DETAIL_IDENTITY '+json.dumps(identity(raw+b'\n')))
