"""Independent frozen Source21 source/evidence comparison; no tests, app, publisher or API execution."""
import ast, fnmatch, hashlib, importlib.util, json, os, stat, subprocess, sys
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
import yaml
ROOT=Path('/mouse65-artifacts/source21-queue-recovery')
PUB=Path('/workspace/scratch/a374ff1d4465/mouse65-publisher')
OUT=Path(__file__).resolve().parent
HEAD='432635afa437f372660626c66fe4b3594ddd8801';TREE='a3bcca0dee331e6dfb3e32696b451d2789768738'
BASE='5340e422cf21f1052cba6e13e88152d6ca29462e';BASE_TREE='8f05395c1851893128875589c7bb6e6ab3179bdf'
PUBHEAD='366b99ebe8d1463cbac5f070b2baa5b3b315f4ae';PUBTREE='45b058e8f3384b4f57523830c2b75fcc25b93107'
PREFIX='docs/desktop/evidence/mouse665-source21-queue-recovery/';DOC=ROOT/PREFIX
WORKFLOW='.github/workflows/mouse-macos-ui65.yml'
COMMENT=b'# Source20 (48098884010/1): native cancelled; API showed no steps or assigned runner.\n# Cause unknown; a fresh complete invocation must supply all same-attempt proofs.\n'
ENV={**os.environ,'GIT_OPTIONAL_LOCKS':'0','GIT_NO_REPLACE_OBJECTS':'1'}
sys.dont_write_bytecode=True

def sha(b):return hashlib.sha256(b).hexdigest()
def blobsha(b):return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
def git(*args,root=ROOT,input=None):return subprocess.run(['git',*args],cwd=root,env=ENV,input=input,check=True,capture_output=True).stdout
def raw(p):
 assert p.is_file() and not p.is_symlink(),str(p)
 return p.read_bytes()
def ident(p):
 b=raw(p);return {'bytes':len(b),'sha256':sha(b)}
def jsonread(p):return json.loads(raw(p))
def safe(p):
 q=PurePosixPath(p);assert p and not q.is_absolute() and str(q)==p and not any(v in ('..','.git') for v in q.parts);return p
def leaves(ref):
 result={}
 for row in git('ls-tree','-rz','--full-tree',ref).split(b'\0'):
  if not row:continue
  h,n=row.split(b'\t',1);mode,kind,oid=h.decode().split();name=safe(n.decode());assert kind=='blob' and name not in result
  result[name]=(mode,oid)
 return result
def save(name,value):
 p=OUT/name
 with p.open('x') as f:json.dump(value,f,indent=2,ensure_ascii=False);f.write('\n')
 return {'path':str(p),**ident(p)}
def batch_blobs(ids):
 ordered=sorted(set(ids));wire=git('cat-file','--batch',input=('\n'.join(ordered)+'\n').encode());at=0;result={}
 for oid in ordered:
  nl=wire.index(b'\n',at);h=wire[at:nl].split();assert len(h)==3 and h[0].decode()==oid and h[1]==b'blob';size=int(h[2]);start=nl+1;b=wire[start:start+size]
  assert len(b)==size and wire[start+size:start+size+1]==b'\n' and blobsha(b)==oid;result[oid]=b;at=start+size+1
 assert at==len(wire);return result
assert git('rev-parse','HEAD').decode().strip()==HEAD and git('rev-parse',HEAD+'^{tree}').decode().strip()==TREE
assert git('rev-list','--parents','-n','1',HEAD).decode().split()==[HEAD,BASE]
assert git('rev-parse',BASE+'^{tree}').decode().strip()==BASE_TREE
assert git('status','--porcelain=v1','--untracked-files=all')==b''
index=Path(git('rev-parse','--path-format=absolute','--git-path','index').decode().strip());index_before=raw(index)
old=leaves(BASE);new=leaves(HEAD);assert set(old)<=set(new)
changed=[p for p in old if old[p]!=new[p]];added=set(new)-set(old)
assert changed==[WORKFLOW] and len(added)==40 and all(p.startswith(PREFIX) for p in added)
allnew=git('ls-tree','-rz','--full-tree',HEAD)
source_blobs=batch_blobs([v[1] for v in new.values() if v[0]!='120000'])
# Every saved source/evidence file remains byte-identical to its immutable Git leaf.
for p,(mode,oid) in new.items():
 q=ROOT/p
 if mode=='120000':assert q.is_symlink() and blobsha(os.readlink(os.fsencode(q)))==oid;continue
 b=raw(q);assert b==source_blobs[oid]
 assert ('100755' if q.stat().st_mode&0o111 else '100644')==mode
before=git('show',BASE+':'+WORKFLOW);after=raw(ROOT/WORKFLOW)
assert after.count(COMMENT)==1 and after.replace(COMMENT,b'',1)==before and len(after)-len(before)==len(COMMENT)
a=yaml.safe_load(before);b=yaml.safe_load(after);assert a==b and a['jobs']==b['jobs']
assert set(b['jobs'])=={'mouse-arm64','public-readiness','tv-contracts'} and b['jobs']['mouse-arm64']['runs-on']=='macos-26'
assert b['on']['push']['branches']==['mouse/macos65-session-continuity'] and 'workflow_dispatch' in b['on']
assert '.github/workflows/mouse-*65.yml' in b['on']['push']['paths'] and fnmatch.fnmatchcase(WORKFLOW,'.github/workflows/mouse-*65.yml')
# The actual source metadata entry point is imported for lists only; no main or verifier is invoked.
spec=importlib.util.spec_from_file_location('source21_peer_metadata',ROOT/'tools/mouse665-macos-native.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
owned=module.OWNED_FILES;packaged=module.packaged_source_files();assert len(owned)==len(set(owned))==509 and len(packaged)==len(set(packaged))==226
comp=jsonread(DOC/'source-comparison.json');assert [r['path'] for r in comp['owned']]==owned and [r['path'] for r in comp['packaged']]==packaged
for row in comp['owned']:
 p=row['path'];data=raw(ROOT/p);mode,oid=new[p]
 assert row['mode']==mode and row['baseGitBlob']==old[p][1] and row['proposalGitBlob']==oid and row['bytes']==len(data) and row['sha256']==sha(data)
 assert row['byteExactToBase'] is (p!=WORKFLOW)
 if p!=WORKFLOW:assert old[p]==new[p]
for row in comp['packaged']:
 p=row['path'];assert old[p]==new[p] and row['mode']==new[p][0] and row['baseGitBlob']==new[p][1] and row['bytes']==len(raw(ROOT/p)) and row['sha256']==sha(raw(ROOT/p))
manifest=jsonread(DOC/'manifest.json');assert ident(DOC/'manifest.json')=={'bytes':6815,'sha256':'60989b045843fa3e4a706943966bac57062fde0dbace0f717113414a8ef6d365'}
assert len(manifest['files'])==39 and {PREFIX+safe(r['name']) for r in manifest['files']}|{PREFIX+'manifest.json'}==added
for r in manifest['files']:assert ident(DOC/safe(r['name']))=={'bytes':r['bytes'],'sha256':r['sha256']}
originals=jsonread(DOC/'copied-originals.json');assert len(originals['files'])==30
originalmap=[]
for r in originals['files']:
 dest=DOC/safe(r['destination']);src=Path(r['source']);assert raw(src)==raw(dest) and r['byteExact'] is True and ident(dest)=={'bytes':r['bytes'],'sha256':r['sha256']}
 originalmap.append({'source':str(src),'saved':r['destination'],**ident(dest)})
native=DOC/'source20-native';nm=jsonread(native/'manifest.json');assert len(nm['files'])==22
assert {r['destination'] for r in originals['files'] if r['destination'].startswith('source20-native/')}=={'source20-native/'+r['name'] for r in nm['files']}|{'source20-native/manifest.json'}
for r in nm['files']:assert ident(native/safe(r['name']))=={'bytes':r['bytes'],'sha256':r['sha256']}
api=native/'api';run=jsonread(api/'cancel-run-api.json');jobs=jsonread(api/'cancel-full-jobs.json');job=jsonread(api/'cancel-native-job.json')
assert json.loads(jsonread(api/'cancel-run-response.json')['content'])==run
assert json.loads(jsonread(api/'cancel-full-jobs-response.json')['content'])==jobs
assert run['id']==48098884010 and run['run_attempt']==1 and run['head_sha']==BASE and run['status']=='completed' and run['conclusion']=='failure'
assert job==next(j for j in jobs['jobs'] if j['id']==147606235133)
assert job['run_id']==run['id'] and job['run_attempt']==1 and job['head_sha']==BASE and job['conclusion']=='cancelled'
assert job['steps']==[] and job['runner_id']==0 and job['runner_name']=='' and jsonread(api/'cancel-steps-response.json')['steps']==[]
assert len(jobs['jobs'])==3 and {j['id'] for j in jobs['jobs'] if j['conclusion']=='success'}=={147592434535,147592435171}
artifacts=jsonread(api/'cancel-artifacts-response.json')['artifacts'];assert {a['id'] for a in artifacts}=={16185458068,16185322215}
assert {a['name'] for a in artifacts}=={'mouse65-tv-contracts-1','mouse65-public-readiness-1'}
for v in artifacts:assert v['workflow_run']['id']==run['id'] and v['workflow_run']['head_sha']==BASE
seconds=(datetime.fromisoformat(job['completed_at'])-datetime.fromisoformat(job['created_at'])).total_seconds();assert seconds==902
# Bind exact publisher source and NOT_READY pin, without importing or invoking publisher code.
assert git('rev-parse','HEAD',root=PUB).decode().strip()==PUBHEAD and git('rev-parse',PUBHEAD+'^{tree}',root=PUB).decode().strip()==PUBTREE
publisher_status=git('status','--porcelain=v1','--untracked-files=all',root=PUB)
assert git('diff','--name-only',PUBHEAD,'--',root=PUB)==b''
pc=jsonread(DOC/'publisher-contract.json');pf=pc['sourceFile'];pr=raw(PUB/pf['path']);assert pr==git('show',PUBHEAD+':'+pf['path'],root=PUB)
assert ident(PUB/pf['path'])=={'bytes':pf['bytes'],'sha256':pf['sha256']} and blobsha(pr)==pf['gitBlob']
lines=pr.decode().splitlines(keepends=True);nodes={n.name:n for n in ast.parse(pr).body if isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef))}
for f in pc['functions']:
 node=nodes[f['name']];part=''.join(lines[node.lineno-1:node.end_lineno]);assert f['firstLine']==node.lineno and f['lastLine']==node.end_lineno and f['text']==part and f['sha256']==sha(part.encode())
pininfo=pc['currentPin'];pinpath=PUB/pininfo['path'];pinraw=raw(pinpath);assert pinraw==git('show',PUBHEAD+':'+pininfo['path'],root=PUB)
pin=json.loads(pinraw);assert pin['template'] is True and pin['readiness']=='NOT_READY' and sha(pinraw)=='ffc1ee02a7a21e268452c3794cbcd3712119d53af03274697770f4e4c29c65c0'
assert ident(DOC/'proposal-receipt.json')=={'bytes':3929,'sha256':'f29d83185e9630ddba98203150524192fd7913d3312bf7a2fbe99d95cfe7acb3'}
assert git('status','--porcelain=v1','--untracked-files=all')==b'' and raw(index)==index_before and git('rev-parse','HEAD').decode().strip()==HEAD
assert publisher_status==git('status','--porcelain=v1','--untracked-files=all',root=PUB) and raw(PUB/pf['path'])==pr and raw(pinpath)==pinraw
origmap=save('original-bindings.json',{'source':HEAD,'originals':originalmap,'evidenceManifest':ident(DOC/'manifest.json')})
receipt={'schema':1,'decision':'SCOPED_APPROVE_FOR_ONE_FRESH_COMPLETE_SOURCE_INVOCATION','source':HEAD,'tree':TREE,'parent':BASE,'parentTree':BASE_TREE,'workflow':{'path':WORKFLOW,'before':{'bytes':len(before),'sha256':sha(before)},'after':{'bytes':len(after),'sha256':sha(after)},'addedDocumentaryLines':2,'allOtherOriginalWorkflowBytesIdentical':True,'parsedWorkflowAndAllJobsIdentical':True,'runnerLabelsTimeoutsCommandsGatesPermissionsConcurrencyUnchanged':True},'sourceClosure':{'existingFilesChanged':[WORKFLOW],'addedEvidenceFiles':40,'allOtherBaseLeavesUnchanged':len(old)-1,'allTrackedWorkingFilesMatchExactGit':len(new),'owned':509,'otherOwnedBytesModesExact':508,'packagedBytesModesExact':226,'indexBytesUnchanged':True,'strictClean':True},'originalEvidence':{'nativeFilesIncludingManifest':23,'nativeManifestEntries':22,'allCopiedOriginalFiles':30,'source20Run':48098884010,'source20Attempt':1,'wholeRunConclusion':'failure','nativeJob':147606235133,'nativeConclusion':'cancelled','observedSteps':[],'runnerId':0,'createdToCompletedSeconds':902,'publicAndRendererJobsSuccess':True,'onlyTwoObservedArtifacts':True,'nativeProofAndCandidateAbsentInObservedList':True,'cause':'UNKNOWN','cancellingActor':'UNKNOWN','productResultInferred':False,'bindings':origmap},'publisher':{'source':PUBHEAD,'tree':PUBTREE,'sourceFile':{'path':pf['path'],**ident(PUB/pf['path'])},'notReadyPinUnchanged':True,'requiredSuccessfulSameSourceRunAttemptJobs':3,'requiredDistinctArtifacts':4,'wholeRunMustSucceed':True,'artifactCreationMustMatchSuccessfulJobInterval':True,'nativeOnlyRerunDoesNotSatisfyClosedContract':True,'publisherWasNotInvoked':True},'capabilities':{'observation':ident(OUT/'capabilities-observed.json'),'wholeRerunOrDispatchCallableObserved':False,'partialRerunToolsAreNotUsed':True},'reviewerActions':{'projectTests':0,'rendererRuns':0,'nativeRuns':0,'appOrOSInput':0,'publisherRuns':0,'networkCalls':0,'gitWrites':0},'limits':['This approval covers the documentary successor and one parent-controlled fresh complete source workflow; it is not source acceptance or publication.','The cancellation cause and actor remain unknown; the proposal does not claim to repair that cause or guarantee runner allocation.','All original Source20 failures and successes remain attributed to Source20. Fresh source jobs and all same-attempt evidence are required.','No native-only rerun, runner/timeout changes, acceptance relaxation, pin changes or publication actions were made.'],'reviewScript':ident(Path(__file__))}
f=save('receipt.json',receipt);print(json.dumps({'decision':receipt['decision'],**f,'source':HEAD,'tree':TREE,'changedExisting':1,'addedDocs':40,'owned':509,'packaged':226,'originals':30}))
