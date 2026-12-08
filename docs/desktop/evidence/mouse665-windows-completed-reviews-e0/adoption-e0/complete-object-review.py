import ast,datetime,hashlib,json,re,subprocess
from pathlib import Path
O=Path('/workspace/scratch/45f4a6378df3/mouse65-integration-adoption-e0fbd757')
R='/workspace/scratch/f4e2983b5201/mouse65-windows-plus-boundary'
T='e0fbd757925a6efc433fb8212f8b53219c975efe';P='83ab96ff5770e1bb976314e34b3ad7611ac7be2e';F='d394d08cc28b57d78ee5c7929381d6fdc196a1c8';B='6edbf0608688e59168c2153cc1bd1811f29237e5'
E='docs/desktop/evidence/mouse665-windows-source6-finalization/'
TEST='desktop/mouse-665-windows-window-capture.test.cjs';FRAME='desktop/mouse-smoke-frames.cjs'
def g(*x):return subprocess.check_output(['git','--no-optional-locks','-C',R,*x])
def h(b):return hashlib.sha256(b).hexdigest()
def pin(p):
 b=p.read_bytes();return dict(path=str(p),bytes=len(b),sha256=h(b))
def put(n,j):
 p=O/n;assert not p.exists();p.write_text(json.dumps(j,ensure_ascii=False,indent=2)+'\n');return pin(p)
def tr(s):
 out={}
 for row in g('ls-tree','-rlz','--full-tree',s).split(b'\0'):
  if not row:continue
  a,p=row.split(b'\t',1);mode,kind,oid,size=a.decode().split();out[p.decode()]=dict(mode=mode,type=kind,blob=oid,bytes=int(size) if size!='-' else None)
 return out
def cm(s):
 x=g('show','-s','--format=%H%n%T%n%P%n%s',s).decode().splitlines();return dict(commit=x[0],tree=x[1],parents=x[2].split(),subject=x[3])
mb=(O/'adoption-identities.json').read_bytes();cb=(O/'cloud-receipt-before-offline.json').read_bytes()
assert len(mb)==58126 and h(mb)=='3fd4e9e0365e8e57985c4d818e775802493600a9f870d3d0c2432969a68a14e7'
assert len(cb)==5336 and h(cb)=='f405a1c464fcd2262ba7446645ca643f65aaea83e76be377caaa7133e0ce6c46'
m=json.loads(mb);c=json.loads(cb);refs=[T,P,F,B,c['target']['soleParent']]+[x['adoption'] for x in m['groups']]
commits={s:cm(s) for s in refs};trees={s:tr(s) for s in refs}
assert commits[T]['tree']==c['target']['tree'] and commits[T]['parents']==[c['target']['soleParent']]
assert commits[P]['parents']==[F] and commits[F]['parents']==[B]
assert commits[c['target']['soleParent']]['parents']==[P,'3be3fd9179bef4f51c083b4a8d33d51bbf9208d8']
for s in set(refs)-{T}:subprocess.run(['git','--no-optional-locks','-C',R,'merge-base','--is-ancestor',s,T],check=True)
afterbytes=g('show',P+':'+E+'first-complete-preflight/after.json');beforebytes=g('show',P+':'+E+'first-complete-preflight/before.json')
after=json.loads(afterbytes);before=json.loads(beforebytes)
assert len(afterbytes)==519804 and h(afterbytes)=='28f48ce9f219f01bc13778da768f60e410b44b1ccb78a2d0f6a6e8d4b82bc194'
assert len(beforebytes)==after['beforeRecord']['bytes'] and h(beforebytes)==after['beforeRecord']['sha256']
assert before['sourceFiles']==after['sourceFiles']==after['sourceFilesAfter'] and len(after['sourceFiles'])==2200
assert after['source']==after['head']==after['headAfter']==B and after['tree']==after['treeAfter']==commits[B]['tree']
proofpaths=g('diff-tree','--no-commit-id','--name-only','-r',P).decode().splitlines()
assert len(proofpaths)==27 and all(x.startswith(E) for x in proofpaths)
oids=set()
for row in m['files']:
 for s in [T,row['adoptionCommit']]:
  x=trees[s][row['path']];assert x['blob']==row['sourceBlob']==row['targetBlob'];oids.add(x['blob'])
for p in after['sourceFiles']:assert trees[B][p]['type']=='blob';oids.add(trees[B][p]['blob'])
for p in proofpaths:assert trees[P][p]==trees[T][p];oids.add(trees[P][p]['blob'])
for s in [T,F,B]:
 for p in [TEST,FRAME]:oids.add(trees[s][p]['blob'])
ids=sorted(oids)
proc=subprocess.run(['git','--no-optional-locks','-C',R,'cat-file','--batch'],input=('\n'.join(ids)+'\n').encode(),stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True)
data=proc.stdout;at=0;blobs={};pins={}
for expected in ids:
 e=data.index(b'\n',at);oid,kind,n=data[at:e].decode().split();n=int(n);at=e+1;b=data[at:at+n];at+=n
 assert oid==expected and kind=='blob' and data[at:at+1]==b'\n';at+=1
 assert hashlib.sha1(b'blob '+str(n).encode()+b'\0'+b).hexdigest()==oid
 blobs[oid]=b;pins[oid]=dict(bytes=n,sha256=h(b),blob=oid)
assert at==len(data) and not proc.stderr
del data,proc
def content(s,p):return blobs[trees[s][p]['blob']]
def fp(s,p):return dict(commit=s,path=p,**pins[trees[s][p]['blob']])
rows=[]
for x in m['files']:
 a=content(T,x['path']);z=content(x['adoptionCommit'],x['path'])
 assert a==z and len(a)==x['sourceSize']==x['targetSize'] and h(a)==x['sourceSha256']==x['targetSha256']
 rows.append(dict(x,closingTargetFullBytesRead=True,closingAdoptionFullBytesRead=True,closingSha256Exact=True))
assert len(rows)==73 and sum(x['sourceSize'] for x in rows)==2771681
ap=put('closing-adoption-identities.json',dict(schema=1,target=T,readOnlyGitLocation=R,rows=rows))
ir=[]
for p,expected in after['sourceFiles'].items():
 x=fp(B,p);assert x['sha256']==expected;ir.append(x)
assert sum(x['bytes'] for x in ir)==58826601
ip=put('closing-preflight-source-inputs.json',dict(schema=1,source=B,paths=2200,totalBytes=58826601,allBeforeAfterAndGitSha256Equal=True,files=ir))
manifest=json.loads(content(P,E+'manifest.json'))
for x in manifest['files']:
 b=content(P,E+x['path']);assert len(b)==x['bytes'] and h(b)==x['sha256']
pp=put('closing-finalization-evidence.json',dict(schema=1,source=P,target=T,paths=27,allOriginalTargetBytesEqual=True,manifestRowsVerified=len(manifest['files']),files=[fp(P,p) for p in proofpaths]))
ui=content(P,E+'first-complete-preflight/mouse65-windows-unit-logs/ui.log').decode()
def counts(s):return {k:int(v) for k,v in re.findall(r'^\s*ℹ\s+(tests|suites|pass|fail|cancelled|skipped|todo)\s+(\d+)\s*$',s,re.M)}
nc=counts(ui)
assert nc==after['logs'][0]['reportedCounters']=={'tests':956,'suites':0,'pass':944,'fail':9,'cancelled':0,'skipped':3,'todo':0}
failed=[x for x in ui.split('✖ failing tests:',1)[0].splitlines() if x.startswith('✖ ')]
assert len(failed)==9 and ui.count("SyntaxError: Unexpected token 'function'")==9 and ui.count('at polishSourceFunctions (')==9
skips=[x for x in ui.splitlines() if '# SKIP' in x];assert len(skips)==3 and all(x['reportedReason'] is None for x in after['logs'][0]['skipEntries'])
assert after['exitCode']==after['runnerExitCode']==1 and len(after['logs'])==1 and len(after['commands'])==6
assert sum(x.startswith('python ') for x in after['commands'])==5
sh=content(P,E+'first-complete-preflight/step7.sh');assert len(sh)==after['script']['bytes'] and h(sh)==after['script']['sha256']
run=content(P,E+'first-complete-preflight/run.py').decode();calls=[]
for x in ast.walk(ast.parse(run)):
 if isinstance(x,ast.Call) and isinstance(x.func,ast.Attribute) and x.func.attr in ('Popen','run') and x.args and isinstance(x.args[0],(ast.List,ast.Tuple)):
  vals=x.args[0].elts
  if len(vals)>=2 and all(isinstance(z,ast.Constant) for z in vals[:2]) and [z.value for z in vals[:2]]==['bash','-e']:calls.append(dict(line=x.lineno,source=ast.get_source_segment(run,x)))
assert len(calls)==1
fx=json.loads(content(P,E+'test-loader-fix/focused-execution.json'));fl=content(P,E+'test-loader-fix/focused-after.log');fc=counts(fl.decode())
assert fc=={'tests':15,'suites':0,'pass':15,'fail':0,'cancelled':0,'skipped':0,'todo':0}
assert len(fl)==fx['log']['bytes'] and h(fl)==fx['log']['sha256'] and fx['exitCode']==0 and fx['headAfter']==B
assert fx['input']==fx['inputAfter'] and fx['shared']==fx['sharedAfter']
fixed=content(F,TEST);old=content(B,TEST);cur=content(T,TEST)
assert len(fixed)==fx['input']['bytes'] and h(fixed)==fx['input']['sha256']
assert len(content(F,FRAME))==fx['shared']['bytes'] and h(content(F,FRAME))==fx['shared']['sha256']
def factory(b):
 start=b.index(b'function polishSourceFunctions(){');end=b.index(b'\nfunction ',start+len(b'function polishSourceFunctions(){'));return start,end,b[start:end]
oa,oz,ob=factory(old);fa,fz,fb=factory(fixed);ca,cz,cf=factory(cur)
assert old[:oa]==fixed[:fa] and old[oz:]==fixed[fz:] and fb==cf
assert len(fb)==1787 and h(fb)=='01869aee79e2f5baca762aad4196819baf24645b777ffff6bcc11960286b17b3'
assert len(re.findall(rb'^test\(',old,re.M))==len(re.findall(rb'^test\(',fixed,re.M))==15
assert g('diff-tree','--no-commit-id','--name-only','-r',F).decode().splitlines()==[TEST]
assert content(B,FRAME)==content(F,FRAME)
fr=content(B,FRAME);start=fr.index(b'function staticThemeProbe(');end=fr.index(b'\nfunction nativeStaticFrameMatch(',start);old_slice=fr[start:end]
assert old_slice==content(P,E+'test-loader-fix/old-boundary-included-neighbor.js.txt') and b'\nfunction premultipliedSourceOver(' in old_slice
correction=dict(commit=F,soleParent=B,path=TEST,changedFiles=1,insertions=5,deletions=1,oldFile=fp(B,TEST),fixedFile=fp(F,TEST),currentTargetFile=fp(T,TEST),onlyFactoryChangedAtD394=True,all15TestBodiesAndOutsideFactoryBytesExact=True,factoryPreservedAtTarget=True,factoryBytes=1787,factorySha256=h(fb),oldSliceBytes=len(old_slice),oldSliceSha256=h(old_slice),oldSliceIncludesNeighbor=True,sharedHelperUnchangedByFix=True,focusedExecution=fx,focusedOriginalCounters=fc,focusedOriginalLog=fp(P,E+'test-loader-fix/focused-after.log'),focusedCodeBinding='Executed candidate bytes later committed as d394; actual execution still records HEAD6ed.',targetRuntimeAcceptanceClaimed=False)
ep=put('closing-original-execution-review.json',dict(schema=1,originalProof=P,beforeAfterMapsAndAll2200SourceHashesVerified=True,originalWholePreflight=dict(source=B,exitCode=1,elapsedSeconds=after['elapsedSeconds'],rawCounters=nc,allNineSameSyntaxError=True,failedRows=failed,skipRows=skips,skipReasonsReported=False,pythonCommandsExecuted=0,commands=after['commands'],actualShellCall=calls[0],uiLog=fp(P,E+'first-complete-preflight/mouse65-windows-unit-logs/ui.log'),runtime=after['environment']),loaderCorrection=correction,newTestsExecuted=0,newNativeExecuted=False))
prior=O/'report-before-source-object-recovery.json';assert len(prior.read_bytes())==12459 and h(prior.read_bytes())=='9aad468d6f8b95892fb2cfff2d39d026ebd2a5c0f8d05ce293efb85a793f4c75'
now=datetime.datetime.now(datetime.timezone.utc).isoformat()
final=dict(schema=2,kind='completed read-only frozen Windows65 adoption and original preflight review',completedAtUTC=now,verdict='SCOPED_ADOPTION_AND_ORIGINAL_EVIDENCE_VERIFIED',target=commits[T],summary=dict(exactAdoptionPaths=73,codePaths=14,originalProofPaths=59,bytes=2771681,allTargetAndAdoptionContentsReReadAfterReconnect=True,allExpectedOriginalsPreserved=True,groups=m['groups'],extraFinalizationProofFiles=27,sourcePreflightInputsRehashed=2200,sourcePreflightInputBytes=58826601),history=list(commits.values()),adoptionAncestorsIndependentlyChecked=True,originalWholePreflight=dict(source=B,result='FAILURE',counts=nc,elapsedSeconds=30.329,pythonCommandsExecuted=0,allNineFailureCause="SyntaxError: Unexpected token 'function' in oldTheme VM slice including adjacent premultipliedSourceOver declaration",originalRuntime=dict(host='Linux',node='v24.22.3',python='3.12.16'),fullRawCountersParsedIndependently=True,all2200BeforeAfterSourceHashesEqualImmutableGit=True),loaderCorrection=dict(commit=F,changedFiles=1,insertions=5,deletions=1,all15CaseBodiesUnchangedByFix=True,factoryBytes=1787,factorySha256=h(fb),factoryExactAtTarget=True,actualFocusedCounts=fc,actualFocusedElapsedSeconds=fx['elapsedSeconds'],focusedInputMatchesD394=True,executionRecordedHead=B,fullTargetGreenClaimed=False),artifacts=dict(originalMatrix=pin(O/'adoption-identities.json'),originalCloudReceipt=pin(O/'cloud-receipt-before-offline.json'),historicalLimitedReport=pin(prior),closingAdoption=ap,closingPreflightInputs=ip,closingFinalizationProof=pp,closingOriginalExecution=ep,verificationScript=pin(Path(__file__).resolve()),firstVerificationScript=pin(O/'complete-object-review-attempt1.py'),firstVerificationRecord=pin(O/'closing-verification-execution.json'),firstVerificationStderr=pin(O/'closing-verification.stderr')),environmentRecovery=dict(oldSourceWorktree='/tmp/mouse65-windows-release',oldSourceWorktreePresent=Path('/tmp/mouse65-windows-release').is_dir(),recoveredReadOnlyGitLocation=R,commonGitDirectory=g('rev-parse','--git-common-dir').decode().strip(),immutableObjectsActuallyRead=True,earlierUnavailableClaimIsHistoricalAndSuperseded=True,currentMovingBranchHeadRead=False,foreignWorkingFilesIndexOrRefsWritten=False),limits=['Frozen e0fbd757 and original records only, not a moving current source or new execution.','First complete preflight remains failed. Targeted15/15 cannot establish combined e0fbd757 success.','Original cloud receipt and first reconnect report remain unchanged historical records; later object recovery closes their source/numeric-parser limits.','No project tests, native runs, CI, downloads or remote writes were performed.'],verificationWriteAttempt=dict(tool='apply_patch',result='Failed to write derived audit script; left zero-byte own scratch file.',scriptHadNotExecuted=True,sourceChanges=False,recovery='Direct own-scratch script write; no foreign cleanup.',firstVerificationAttempt='Python parse failure from reserved keyword pass in two dict() calls; no Git/project/native command started. Exact original script/record/stderr retained; corrected only to dictionary literal syntax plus this provenance binding.'),testRuns=0,nativeRuns=0,remoteWrites=0,sourceAccepted=False,publicationAllowed=False,readiness='NOT_READY')
path=O/'report.json';assert path.read_bytes()==prior.read_bytes()
path.write_text(json.dumps(final,ensure_ascii=False,indent=2)+'\n')
assert (O/'adoption-identities.json').read_bytes()==mb and (O/'cloud-receipt-before-offline.json').read_bytes()==cb
print(json.dumps(dict(report=pin(path),matrix=pin(O/'adoption-identities.json'),closingAdoption=ap,originalCounts=nc,focusedCounts=fc,all2200InputHashesExact=True,testsRun=0),ensure_ascii=False))
