from pathlib import Path
import datetime,hashlib,json,os,shutil,subprocess,sys,time
ROOT=Path('/workspace/scratch/45f4a6378df3/mouse65-integration')
PARENT=Path('/workspace/scratch/45f4a6378df3/mouse64-root')
OUT=PARENT/'windows65-integration-node-recovery-attempt1'
OUT.mkdir(exist_ok=False)
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def pin(p):
 b=p.read_bytes();return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
def git(*args):return subprocess.check_output(['git',*args],cwd=ROOT,text=True)
old=json.loads((PARENT/'windows65-integration-gate-attempt1/execution.json').read_text())
assert old['verdict']=='FAIL' and old['commands'][0]['exitCode']==1
assert all(c['exitCode']==0 for c in old['commands'][1:])
expected=json.loads((PARENT/'windows65-integration-gate-attempt1/source-inputs-before.json').read_text())
before={p:pin(ROOT/p) for p in expected};assert before==expected
command=old['commands'][0]['actualArgv'];assert command[:2]==['node','--test'] and len(command)==45
assert not os.environ.get('ELECTRON_OVERRIDE_DIST_PATH')
record={'schema':1,'kind':'repeat-only-failed-mandatory-node-command-after-local-dependency-repair','startedAtUTC':now(),'reason':'Original actual browser module import failed because this isolated checkout lacked the locked installed electron package. Independently copied actual existing Electron44.5.0 package including its executable; no source/test changes or module mocks.','command':command,'cwd':str(ROOT/'desktop'),'runtime':{'nodeExecutable':shutil.which('node'),'nodeVersion':subprocess.check_output(['node','--version'],text=True).strip()},'sourceBase':git('rev-parse','HEAD').strip(),'preparedSourceCommit':'3a309c15bce642e8bb6ee45dd378a294cc421c99','previousFullGate':pin(PARENT/'windows65-integration-gate-attempt1/execution.json'),'electronDependencyRecord':pin(PARENT/'windows65-integration-electron-dependency.json'),'sourceFiles':len(before),'sourceBeforeEqualsOriginalGate':before==expected,'statusBefore':git('status','--short'),'passedPythonCommandsRepeated':False,'nativeExecuted':False,'hostedNode22Executed':False,'sourceAccepted':False,'publicationAllowed':False}
def save():(OUT/'execution.json').write_text(json.dumps(record,ensure_ascii=False,indent=2)+'\n')
save();print(json.dumps({'event':'started','commandFiles':43,'sourceFiles':len(before),'node':record['runtime']['nodeVersion']}),flush=True)
env=os.environ.copy();env['PYTHONDONTWRITEBYTECODE']='1';env['PYTHONUTF8']='1';start=time.monotonic()
with (OUT/'ui.log').open('xb') as log:result=subprocess.run(command,cwd=ROOT/'desktop',env=env,stdout=log,stderr=subprocess.STDOUT)
after={p:pin(ROOT/p) for p in before}
record.update({'endedAtUTC':now(),'elapsedSeconds':time.monotonic()-start,'exitCode':result.returncode,'originalLog':pin(OUT/'ui.log'),'sourceBytesUnchanged':after==before,'statusAfter':git('status','--short')});record['statusUnchanged']=record['statusBefore']==record['statusAfter'];record['verdict']='PASS' if result.returncode==0 and record['sourceBytesUnchanged'] and record['statusUnchanged'] else 'FAIL';save()
print(json.dumps({'event':'finished','verdict':record['verdict'],'exitCode':result.returncode,'sourceBytesUnchanged':record['sourceBytesUnchanged'],'statusUnchanged':record['statusUnchanged'],'originalLog':record['originalLog'],'execution':pin(OUT/'execution.json')}),flush=True)
sys.exit(0 if record['verdict']=='PASS' else 1)
