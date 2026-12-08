from pathlib import Path
import subprocess,os,sys,time,json,hashlib,datetime
root=Path('/workspace/scratch/45f4a6378df3/mouse65-windows-tone-upgrade')
proof=Path(sys.argv[1]);proof.mkdir(exist_ok=False)
node='/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node';env=dict(os.environ);env['PATH']=str(Path(node).parent)+os.pathsep+env['PATH'];env['PYTHONDONTWRITEBYTECODE']='1'
paths=subprocess.check_output(['git','ls-files','-z','--','desktop','tools','shared','services/mouse-identity','infra/mouse-services/public-probe.py','infra/mouse-services/test_public_probe65.py','.github/workflows/mouse-windows-ui65.yml','docs/desktop/evidence/mouse665-source15-owner-header/mouse665-fullscreen.json'],cwd=root).decode().split('\0')
paths=sorted(p for p in paths if p)
def identity(path):
 b=path.read_bytes();return {'size':len(b),'sha256':hashlib.sha256(b).hexdigest()}
def inventory():return {p:identity(root/p) for p in paths}
before=inventory();(proof/'inputs-before.json').write_text(json.dumps(before,indent=2)+'\n')
(proof/'candidate.patch').write_bytes(subprocess.check_output(['git','diff','HEAD','--binary','--'],cwd=root))
argv=[sys.executable,'-B','-m','unittest','-v',*sys.argv[2:]]
record={'schema':1,'startedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'argv':argv,'cwd':str(root/'tools'),'python':subprocess.check_output([sys.executable,'--version'],text=True).strip(),'node':subprocess.check_output([node,'--version'],text=True).strip(),'nodeExecutable':node,'base':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),'sourceInputCount':len(before),'nativeAcceptance':False,'scope':'Affected portable appearance migration/reader/identity controls only; modeled IPC and fixture records. No installed executable run.'}
(proof/'execution-start.json').write_text(json.dumps(record,ensure_ascii=False,indent=2)+'\n')
start=time.monotonic_ns()
with (proof/'stdout.log').open('xb') as stdout,(proof/'stderr.log').open('xb') as stderr:
 result=subprocess.run(argv,cwd=root/'tools',env=env,stdout=stdout,stderr=stderr,timeout=120)
record.update(returncode=result.returncode,elapsedMs=(time.monotonic_ns()-start)/1e6,completedAt=datetime.datetime.now(datetime.timezone.utc).isoformat())
after=inventory();(proof/'inputs-after.json').write_text(json.dumps(after,indent=2)+'\n');record['inputsStable']=after==before
record['artifacts']={p.name:identity(p) for p in proof.iterdir() if p.is_file()};(proof/'execution.json').write_text(json.dumps(record,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'execution':str(proof/'execution.json'),**identity(proof/'execution.json'),'returncode':result.returncode,'elapsedMs':record['elapsedMs'],'inputsStable':after==before,'count':len(before)}))
print((proof/'stderr.log').read_text()[-9000:])
sys.exit(result.returncode)
