import datetime,hashlib,json,os,pathlib,subprocess,sys,time
ROOT=pathlib.Path('/workspace/scratch/45f4a6378df3/mouse65-windows-641-native-retention')
OUT=pathlib.Path('/tmp/mouse65-641-native-retention-author/validation-attempt2')
OUT.mkdir(exist_ok=False)
TARGETS=['desktop/mouse-665-windows-retained-641-workspace-smoke.cjs','desktop/mouse-665-windows-room-capacity.test.cjs','tools/mouse665-windows-retained-641-workspace-acceptance.py','tools/test_mouse665_windows_retained_641_workspace.py']
DEPS=['desktop/browser.cjs','desktop/mouse-start.cjs','desktop/mouse-stability.cjs','desktop/mouse-desktops.cjs','desktop/mouse/room-tabs.js','desktop/mouse/layout.js','desktop/mouse-665-windows-room-capacity-smoke.cjs','desktop/mouse-631-smoke-helpers.cjs','tools/mouse665-windows-room-capacity-evidence.py','tools/mouse665-windows-retained-631-acceptance.py','tools/test_mouse641_workspace.py','tools/mouse-641-workspace-acceptance.py','tools/mouse-641-workspace-run.py','tools/mouse-631-acceptance.py']
def pin(path):
 data=path.read_bytes();return {'path':str(path.relative_to(ROOT)),'size':len(data),'sha256':hashlib.sha256(data).hexdigest()}
def write(name,data):
 path=OUT/name
 path.write_bytes(data)
 return {'path':name,'size':len(data),'sha256':hashlib.sha256(data).hexdigest()}
def git(*args):return subprocess.check_output(['git',*args],cwd=ROOT,text=True).strip()
start=datetime.datetime.now(datetime.timezone.utc).isoformat()
record={'schema':1,'startedAt':start,'cwd':str(ROOT),'baseCommit':git('rev-parse','HEAD'),'branch':git('branch','--show-current'),'statusBefore':git('status','--porcelain=v1'),'runtime':{'python':sys.version,'pythonExecutable':sys.executable,'node':subprocess.check_output(['node','--version'],text=True).strip()},'inputsBefore':[pin(ROOT/p) for p in TARGETS+DEPS],'commands':[],'nativeExecuted':False,'sourceAccepted':False,'publicationAllowed':False}
for p in TARGETS:
 data=(ROOT/p).read_bytes();q=OUT/'candidate'/p;q.parent.mkdir(parents=True,exist_ok=True);q.write_bytes(data)
(OUT/'execution-start.json').write_text(json.dumps(record,indent=2)+'\n')
env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'}
for name,command in [('node-room-capacity',['node','--test','desktop/mouse-665-windows-room-capacity.test.cjs']),('python-workspace',[sys.executable,'-m','unittest','discover','-s','tools','-p','test_mouse665_windows_retained_641_workspace.py','-v'])]:
 started=datetime.datetime.now(datetime.timezone.utc).isoformat();clock=time.monotonic()
 result=subprocess.run(command,cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
 entry={'name':name,'command':command,'startedAt':started,'finishedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'elapsedMs':round((time.monotonic()-clock)*1000),'exitCode':result.returncode,'stdout':write(name+'.stdout',result.stdout),'stderr':write(name+'.stderr',result.stderr),'combinedLog':write(name+'.log',result.stdout+result.stderr),'combinedLogOrder':'stdout then stderr; original streams retained separately'}
 record['commands'].append(entry)
 print(json.dumps(entry),flush=True)
record.update({'finishedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'inputsAfter':[pin(ROOT/p) for p in TARGETS+DEPS],'statusAfter':git('status','--porcelain=v1')})
record['inputsStable']=record['inputsBefore']==record['inputsAfter'];record['passed']=all(row['exitCode']==0 for row in record['commands']) and record['inputsStable']
(OUT/'execution.json').write_text(json.dumps(record,indent=2)+'\n')
print(json.dumps({'passed':record['passed'],'inputsStable':record['inputsStable'],'record':str(OUT/'execution.json')}))
sys.exit(0 if record['passed'] else 1)
