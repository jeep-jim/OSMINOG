from pathlib import Path
import subprocess,hashlib,json,sys,os,time,datetime
REPO=Path('/workspace/scratch/45f4a6378df3/mouse65-windows-room-drawer')
PROOF=Path('/workspace/scratch/45f4a6378df3/mouse65-windows-room-drawer-proof')
COMMIT='c25d2da707660ce11dfe7de821b0533e5ff71a87'
NODE=os.environ['CODEX_PRIMARY_RUNTIME_NODE']
def pin(path):
 p=Path(path);b=p.read_bytes();return {'path':str(p),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
def write(path,value):
 p=Path(path);assert not p.exists();p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def git(*args):return subprocess.check_output(['git','-C',str(REPO),*args]).decode()
baseline_path=PROOF/'source-inputs-before-tests.json'
baseline=json.loads(baseline_path.read_text())
expected=baseline['files']
def observe():
 assert git('rev-parse','HEAD').strip()==COMMIT
 rows=[]
 for name in git('ls-files','-z').split('\0'):
  if not name:continue
  p=REPO/name;data=p.readlink().as_posix().encode() if p.is_symlink() else p.read_bytes()
  rows.append({'path':name,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'blob':hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()})
 assert rows==expected, 'tracked source inputs changed'
 canonical=json.dumps(rows,ensure_ascii=False,separators=(',',':')).encode()
 return {'observedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'commit':COMMIT,'count':len(rows),'totalBytes':sum(x['bytes'] for x in rows),'canonicalRowsSHA256':hashlib.sha256(canonical).hexdigest(),'exactlyMatches':pin(baseline_path),'gitStatusPorcelain':git('status','--porcelain'),'allTrackedInputsExact':True},rows
runtime={'nodePath':NODE,'nodeVersion':subprocess.check_output([NODE,'--version'],text=True).strip(),'pythonPath':sys.executable,'pythonVersion':sys.version,'platform':sys.platform}
write(PROOF/'runtime.json',runtime)
def run(name,argv,cwd,extra_env=None):
 folder=PROOF/'runs'/name;assert not folder.exists();folder.mkdir(parents=True)
 before,_=observe();write(folder/'input-before.json',before)
 env=os.environ.copy();env.update(extra_env or {})
 stdout=folder/'stdout.log';stderr=folder/'stderr.log';started=datetime.datetime.now(datetime.timezone.utc).isoformat();begin=time.perf_counter()
 with stdout.open('wb') as out,stderr.open('wb') as err:
  process=subprocess.run(argv,cwd=cwd,env=env,stdout=out,stderr=err)
 elapsed=time.perf_counter()-begin;ended=datetime.datetime.now(datetime.timezone.utc).isoformat()
 after,_=observe();write(folder/'input-after.json',after)
 receipt={'schema':1,'kind':'original focused drawer-port execution','name':name,'commit':COMMIT,'argv':argv,'cwd':str(cwd),'environmentDelta':extra_env or {},'runtime':runtime,'startedAt':started,'endedAt':ended,'elapsedSeconds':elapsed,'exitCode':process.returncode,'stdout':pin(stdout),'stderr':pin(stderr),'inputBefore':pin(folder/'input-before.json'),'inputAfter':pin(folder/'input-after.json'),'inputCount':before['count'],'inputBytes':before['totalBytes'],'allTrackedInputsBeforeAndAfterExact':True,'nativeExecution':False,'sourceAccepted':False,'publicationAccepted':False}
 write(folder/'execution.json',receipt)
 print(json.dumps({'execution':pin(folder/'execution.json'),'name':name,'exitCode':process.returncode,'elapsedSeconds':elapsed,'stdout':pin(stdout),'stderr':pin(stderr)},ensure_ascii=False),flush=True)
 return receipt
runs=[]
runs.append(run('01-node-selected',[NODE,'--test','--test-name-pattern=Windows65 installed drawer|room drawer keeps an opaque root panel palette','mouse-room-tabs.test.cjs'],REPO/'desktop'))
runs.append(run('02-python-drawer',[sys.executable,'-B','-m','unittest','test_mouse665_windows_owner_foundation.DrawerSurfaceContracts','-v'],REPO/'tools'))
if all(r['exitCode']==0 for r in runs):
 folder=PROOF/'runs'/'03-room-renderer'
 runs.append(run('03-room-renderer',[NODE,'tools/mouse-room-tabs-ui-check.cjs'],REPO,{'MOUSE_UI_PLATFORM':'win32','MOUSE_ROOM_TABS_UI_OUTPUT':str(folder/'renderer-output')}))
else:
 write(PROOF/'renderer-not-started.json',{'reason':'A preceding focused candidate control failed; no renderer execution was attempted.','sourceAccepted':False})
closing,rows=observe()
write(PROOF/'source-inputs-after-tests.json',{'schema':1,'kind':'complete tracked input inventory after focused controls','commit':COMMIT,'files':rows,'count':len(rows),'totalBytes':sum(x['bytes'] for x in rows),'observation':closing})
summary={'schema':1,'kind':'original one-attempt focused validation summary','commit':COMMIT,'runs':[{'name':r['name'],'exitCode':r['exitCode'],'execution':pin(PROOF/'runs'/r['name']/'execution.json')} for r in runs],'runtime':runtime,'inputBefore':pin(baseline_path),'inputAfter':pin(PROOF/'source-inputs-after-tests.json'),'all3699TrackedInputsStable':True,'nativeExecution':False,'sourceAccepted':False,'publicationAccepted':False,'noDependencyDownload':True,'chromiumSandboxWeakened':False}
write(PROOF/'validation-summary.json',summary)
print(json.dumps({'summary':pin(PROOF/'validation-summary.json'),'runResults':summary['runs']},ensure_ascii=False),flush=True)
raise SystemExit(0 if all(r['exitCode']==0 for r in runs) else 1)
