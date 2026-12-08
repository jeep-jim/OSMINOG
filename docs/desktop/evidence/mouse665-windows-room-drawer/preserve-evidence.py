from pathlib import Path
import subprocess,hashlib,json,re
REPO=Path('/workspace/scratch/45f4a6378df3/mouse65-windows-room-drawer')
PROOF=Path('/workspace/scratch/45f4a6378df3/mouse65-windows-room-drawer-proof')
PEER=Path('/workspace/scratch/45f4a6378df3/mouse65-room-drawer-root-peer')
PORT=Path('/workspace/scratch/45f4a6378df3/mouse65-room-drawer-css-portability')
CODE='c25d2da707660ce11dfe7de821b0533e5ff71a87'
BASE='e0fbd757925a6efc433fb8212f8b53219c975efe'
PREFIX='docs/desktop/evidence/mouse665-windows-room-drawer'
def git(*args):return subprocess.check_output(['git','-C',str(REPO),*args])
def pin(data):return {'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'blob':hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()}
def read_json(path):return json.loads(Path(path).read_text())
assert git('rev-parse','HEAD').decode().strip()==CODE and git('status','--porcelain').decode()==''
target=REPO/PREFIX;assert not target.exists();target.mkdir(parents=True)
draft=read_json(PROOF/'draft-manifest.json');runtime=read_json(PROOF/'runtime.json')
assert pin((PEER/'report.json').read_bytes())['sha256']=='7f063489af1ab0b7cbcdde4ebc3751f87cf888fbd45016e4bf1dff7d8aa76c9b'
assert pin((PEER/'closing-review.json').read_bytes())['sha256']=='e30f1a68aef0f22ab67ace17ce62f3a4ecd9af862ef5b51994dbd17b929d01e3'
node=(PROOF/'runs/01-node-selected/stdout.log').read_text()
python=(PROOF/'runs/02-python-drawer/stderr.log').read_text()
failure=read_json(PROOF/'runs/03-room-renderer/renderer-output/failure.json')
assert all(x in node for x in ['ℹ tests 3','ℹ pass 3','ℹ fail 0','ℹ skipped 0'])
assert re.search(r'Ran 3 tests in [0-9.]+s',python) and python.rstrip().endswith('OK')
assert failure['pass'] is False and failure['reports']==[] and failure['errors']==[]
assert "Executable doesn't exist" in failure['message']
receipts=[read_json(PROOF/'runs'/n/'execution.json') for n in ['01-node-selected','02-python-drawer','03-room-renderer']]
assert [r['exitCode'] for r in receipts]==[0,0,1]
for r in receipts:
 assert r['commit']==CODE and r['allTrackedInputsBeforeAndAfterExact'] is True
 for key in ('stdout','stderr','inputBefore','inputAfter'):
  data=Path(r[key]['path']).read_bytes()
  assert len(data)==r[key]['bytes'] and hashlib.sha256(data).hexdigest()==r[key]['sha256']
before=read_json(PROOF/'source-inputs-before-tests.json')
after=read_json(PROOF/'source-inputs-after-tests.json')
assert before['files']==after['files'] and len(before['files'])==3699
sources=[]
for name in ['assemble-port.py','candidate.patch','draft-manifest.json','frozen-code.json','run-focused.py','runtime.json','source-inputs-before-tests.json','source-inputs-after-tests.json','validation-summary.json','preservation-tool-error.json','preserve-evidence.py']:
 sources.append((PROOF/name,name,'Existing author preparation/execution or preservation record, copied byte-for-byte; individual provenance is retained.'))
run_files=sorted((PROOF/'runs').rglob('*'))
for path in run_files:
 if path.is_file():sources.append((path,str(path.relative_to(PROOF)),'Original one-attempt focused run output or input observation.'))
assert len([p for p in run_files if p.is_file()])==16
for name in ['report.json','inspection-attempts-original.json','verify-attempt1.py','verify.py','closing-review.json','close-review.py']:
 sources.append((PEER/name,'root-peer/'+name,'Original root review and preserved reviewer-inspector history; the root did not repeat project tests.'))
for name in ['report.json','source-pins.json','current-source-comparison.json','loaded-backdrop-rules.json']:
 sources.append((PORT/name,'portability/'+name,'Prior read-only portability source record; no Windows native failure or acceptance claim.'))
rows=[]
for source,rel,provenance in sources:
 data=source.read_bytes();data.decode('utf-8')
 dest=target/rel;dest.parent.mkdir(parents=True,exist_ok=True);assert not dest.exists();dest.write_bytes(data)
 rows.append({'path':PREFIX+'/'+rel,'source':str(source),**pin(data),'provenance':provenance})
readme="""# Windows65 opaque room drawer — scoped port and original checks

This packet preserves the six-path Windows adaptation of Mac commit dfd8e58e6cab3a5a2dbafeae54e5e3201daf792c.

## Immutable scope

- Windows code commit: c25d2da707660ce11dfe7de821b0533e5ff71a87.
- Sole code parent: e0fbd757925a6efc433fb8212f8b53219c975efe.
- All six preimages were also compared byte-for-byte at cb9a2d964be0a9cf63a55f0ae5115b2bc2a8a753.
- Coordination claim: 49e8688a4c6f36ac70b7280c27184ddb2bb31e55.
- candidate.patch changes exactly the six paths recorded in draft-manifest.json.
- The root static peer approved the frozen source before execution. Its original report, two reviewer-inspector failures and final output review are preserved under root-peer/.
- The final review is SCOPED_APPROVE_FOR_INTEGRATION_WITH_RENDERER_PENDING. It independently checked the originals and source bytes without repeating tests.

The shared room panel explicitly disables the generic dialog backdrop material. Its Windows selector still covers :root:is([data-platform=darwin],[data-platform=win32]). Dedicated installed readback records the original computed surface identity, RGB background, background image, animation opacity string, both filter observations and the actual CSS.supports boolean. The paired Python reader requires those same fields.

The prior full-card geometry, twelve-pane arrangement, page identities and timing budgets remain intact. The Windows native comparison still uses its original HWND-bound GDI/PrintWindow reference and full-region tolerance 2. Sixteen protected files, including all four separately owned swipe-proof files, remain byte-identical. No Mac alpha-underlay route or new screenshot/member names were added.

## Original execution results

| Command scope | Actual result | Original records |
|---|---|---|
| Three selected Node controls | 3 passed, 0 failed, 0 skipped; Node v24.22.3 on Linux | runs/01-node-selected/ |
| Three dedicated drawer-reader Python controls | 3 passed; Python 3.12.16 on Linux | runs/02-python-drawer/ |
| Existing Windows-aware room renderer component | Exit 1 before browser launch: Playwright's required Chromium headless executable was missing | runs/03-room-renderer/ |

Each command ran once. Exact argv, cwd, environment delta, runtime, process duration and full original stdout/stderr are in its execution.json. The renderer's original failure.json contains empty reports and errors arrays: no computed-style or renderer scenario assertion ran. The route stopped after that environment failure. Browser dependencies were not downloaded and chromiumSandbox:true was retained.

The Node and Python controls execute the actual changed functions. Their old geometry-only guard/reader literals are pinned to the unchanged Windows base and demonstrate the missing surface requirement with controlled rows. These are modeled boundary counterexamples, not installed/native observations.

All 3699 tracked inputs (103157887 bytes) were independently read before and after each command and remained exact. The two full inventories and each run's observations are preserved. Hosted Node22 and the actual installed Windows65 gate remain pending.

One later author preservation cell failed JavaScript parsing before execution because the derived README contained unescaped template-literal delimiters. Its exact tool error and scope are preserved in preservation-tool-error.json. The corrected preservation script did not change source bytes or repeat the completed tests.

## Adoption and acceptance boundary

The code is a selective six-file patch for the current Windows integration owner. Preserve later unrelated Windows work, especially the separately owned gesture proof. The proof child adds documentation only; do not substitute this older whole tree for a newer integrated source.

This packet does not establish a Windows native failure or show that native pixels are repaired. The computed CSS component has not executed successfully in this environment. Full source CI, installed Windows/native proof, Mac-first prerequisites and publication/public-byte verification remain required.

sourceAccepted=false, nativeAccepted=false, publicationAccepted=false, readiness=NOT_READY.

Existing originals retain their original bytes, including failures and pre-test statuses. This README and final-manifest.json are the derived handoff; no earlier result was rewritten as a later PASS.
"""
(target/'README.md').write_text(readme,encoding='utf-8')
readme_row={'path':PREFIX+'/README.md',**pin(readme.encode()),'provenance':'Derived truthful handoff and chronology.'}
manifest={'schema':1,'kind':'closed evidence packet for the scoped Windows65 opaque room drawer port','codeCommit':CODE,'codeTree':git('rev-parse',CODE+'^{tree}').decode().strip(),'soleCodeParent':BASE,'canonicalMac':'dfd8e58e6cab3a5a2dbafeae54e5e3201daf792c','ownershipClaim':'49e8688a4c6f36ac70b7280c27184ddb2bb31e55','prefix':PREFIX,'codeFiles':draft['files'],'protectedFiles':draft['protectedFiles'],'originalFiles':rows,'existingOriginalCount':len(rows),'derivedFiles':[readme_row,{'path':PREFIX+'/final-manifest.json','provenance':'This non-self-hashing derived manifest; commit/tree and external closure bind its full bytes.'}],'actualValidation':{'node':{'selected':3,'passed':3,'failed':0,'skipped':0},'python':{'selected':3,'passed':3,'failed':0},'renderer':{'processExitCode':1,'browserLaunched':False,'scenarioAssertionsExecuted':False,'status':'ENVIRONMENT_BLOCKED_BEFORE_LAUNCH','cause':"Playwright reports its required Chromium headless executable does not exist.",'attempts':1,'retryByAuthor':False}},'runtime':runtime,'stableTrackedInputs':{'count':3699,'totalBytes':103157887,'beforeAfterEachRunExact':True},'finalIndependentReview':'SCOPED_APPROVE_FOR_INTEGRATION_WITH_RENDERER_PENDING','sourceAccepted':False,'nativeAccepted':False,'publicationAccepted':False,'readiness':'NOT_READY','newArtifactsOrNativeRawMembersRequired':False}
(target/'final-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
paths=sorted(str(p.relative_to(REPO)) for p in target.rglob('*') if p.is_file())
assert len(paths)==len(rows)+2
for row in rows:assert (REPO/row['path']).read_bytes()==Path(row['source']).read_bytes()
for row in draft['files']:assert (REPO/row['path']).read_bytes()==git('show',CODE+':'+row['path'])
subprocess.run(['git','-C',str(REPO),'add','--',PREFIX],check=True)
assert sorted(git('diff','--cached','--name-only').decode().splitlines())==paths
assert all(x.startswith('A\t') for x in git('diff','--cached','--name-status').decode().splitlines())
subprocess.run(['git','-C',str(REPO),'-c','user.name=Codex','-c','user.email=codex@openai.com','commit','-m','Preserve scoped drawer controls and original renderer environment failure'],check=True,capture_output=True)
head=git('rev-parse','HEAD').decode().strip();tree=git('rev-parse','HEAD^{tree}').decode().strip()
assert git('rev-parse','HEAD^').decode().strip()==CODE and git('status','--porcelain').decode()==''
def tree_map(ref):
 result={}
 for line in git('ls-tree','-r','-z',ref).split(b'\0'):
  if not line:continue
  spec,path=line.split(b'\t',1);mode,kind,oid=spec.decode().split();result[path.decode()]={'mode':mode,'type':kind,'sha':oid}
 return result
old=tree_map(CODE);new=tree_map(head)
assert len(old)==3699 and all(new[p]==v for p,v in old.items()) and set(new)-set(old)==set(paths)
files=[]
for path in paths:
 data=git('show',head+':'+path);assert data==(REPO/path).read_bytes()
 files.append({'path':path,**pin(data)})
closure={'schema':1,'kind':'local frozen scoped drawer code and add-only evidence closure','repo':str(REPO),'codeCommit':CODE,'evidenceCommit':head,'evidenceTree':tree,'evidenceSoleParent':CODE,'codeBase':BASE,'codeFiles':6,'evidenceFiles':len(paths),'existingOriginals':len(rows),'derived':2,'evidenceBytes':sum(x['bytes'] for x in files),'allEvidenceFullGitReadbacksExact':True,'all3699CodeParentLeavesPreserved':True,'finalLeaves':len(new),'files':files,'finalManifest':{'path':PREFIX+'/final-manifest.json',**pin((target/'final-manifest.json').read_bytes())},'sourceAccepted':False,'nativeAccepted':False,'publicationAccepted':False,'readiness':'NOT_READY','testsRerunDuringEvidencePreservation':False,'remoteWrites':False,'clean':True}
out=PROOF/'closure.json';assert not out.exists();out.write_text(json.dumps(closure,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'closure':{'path':str(out),**pin(out.read_bytes())},'codeCommit':CODE,'evidenceCommit':head,'evidenceTree':tree,'evidenceFiles':len(paths),'existingOriginals':len(rows),'evidenceBytes':closure['evidenceBytes'],'finalLeaves':len(new),'finalManifest':closure['finalManifest']},ensure_ascii=False))
