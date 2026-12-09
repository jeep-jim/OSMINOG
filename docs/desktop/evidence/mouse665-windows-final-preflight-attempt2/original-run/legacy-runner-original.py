#!/usr/bin/env python3
"""Execute the unchanged mandatory six-command portable step on one frozen tree."""
import datetime, hashlib, importlib.util, json, os, pathlib, platform, subprocess, sys, time
import yaml
root=pathlib.Path('/mouse65-artifacts/windows65-integration')
out=pathlib.Path(__file__).resolve().parent
expected=sys.argv[1]
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip()==expected
assert not subprocess.check_output(['git','status','--porcelain','--untracked-files=no'],cwd=root,text=True).strip()
def identity(raw):return {'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}
def save(name,value):
 target=out/name
 with target.open('x',encoding='utf-8') as file: file.write(json.dumps(value,ensure_ascii=False,indent=2)+'\n')
spec=importlib.util.spec_from_file_location('common65',root/'tools/mouse665-windows-common.py');C=importlib.util.module_from_spec(spec);spec.loader.exec_module(C)
workflow=root/'.github/workflows/mouse-windows-ui65.yml'
w=yaml.safe_load(workflow.read_text());steps=[step for job in w['jobs'].values() for step in job.get('steps',[]) if step.get('name')=='Check shared Windows feature gates and strict evidence refusals'];assert len(steps)==1
step=steps[0];assert step['working-directory']=='desktop'
commands=step['run'];assert len([line for line in commands.splitlines() if line.startswith(('node --test ','python -B -m unittest '))])==6
with (out/'step7.sh').open('x') as file:file.write(commands)
modules=pathlib.Path('/workspace/scratch/14a9143b77c0/OSMINOG/desktop/node_modules')
assert modules.is_dir()
local=root/'desktop/node_modules'
if not local.exists():local.symlink_to(modules,target_is_directory=True)
assert local.resolve()==modules.resolve()
source=C.fingerprints(root)
base={'schema':1,'source':expected,'tree':subprocess.check_output(['git','rev-parse','HEAD^{tree}'],cwd=root,text=True).strip(),'workflow':identity(workflow.read_bytes()),'script':identity(commands.encode()),'sourceFiles':source,'environment':{'host':platform.platform(),'node':subprocess.check_output(['node','--version'],text=True).strip(),'python':platform.python_version(),'CI':os.environ.get('CI'),'deps':str(modules),'localDependencyLink':str(local),'actualWindows':False,'nativeExecuted':False,'ciExecuted':False},'startedAtUTC':datetime.datetime.now(datetime.timezone.utc).isoformat()}
save('before.json',base)
env={**os.environ,'NODE_PATH':str(modules),'RUNNER_TEMP':str(out),'PYTHONDONTWRITEBYTECODE':'1','PYTHONUTF8':'1'}
start=time.monotonic()
with (out/'driver.log').open('x') as log: result=subprocess.run(['bash','-e',str(out/'step7.sh')],cwd=root/'desktop',env=env,stdout=log,stderr=subprocess.STDOUT,timeout=600)
after=C.fingerprints(root);logs={p.name:identity(p.read_bytes()) for p in sorted((out/'mouse65-windows-unit-logs').glob('*.log'))}
receipt={**base,'elapsedSeconds':round(time.monotonic()-start,3),'exitCode':result.returncode,'sourceFilesUnchanged':source==after,'headUnchanged':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip()==expected,'logs':logs,'completedAtUTC':datetime.datetime.now(datetime.timezone.utc).isoformat(),'scope':'Portable Linux preflight; no installed Windows or release acceptance.'}
save('after.json',receipt)
print(json.dumps({k:receipt[k] for k in ('source','elapsedSeconds','exitCode','sourceFilesUnchanged','headUnchanged','logs','scope')},indent=2),flush=True)
assert source==after and receipt['headUnchanged']
sys.exit(result.returncode)
