"""Read and bind completed Windows portable originals; no tests or apps execute."""
from collections import Counter
from datetime import datetime
import hashlib,json,os,re,shlex,stat,subprocess
from pathlib import Path,PurePosixPath
import yaml
ROOT=Path('/mouse65-artifacts/windows65-final');DATA=Path('/mouse65-artifacts/windows65-final-preflight-attempt3');OUT=Path(__file__).resolve().parent
HEAD='9b9c1087a3c90a0a7d6b7bc534664ff3ac3729da';TREE='95102b156d222ad5f110e683ef644b64ad6e8eb8'
WORKFLOW='.github/workflows/mouse-windows-ui65.yml'
def digest(b):return hashlib.sha256(b).hexdigest()
def fact(p):
 assert p.is_file() and not p.is_symlink(),str(p)
 b=p.read_bytes();return {'bytes':len(b),'sha256':digest(b)}
def read(n):return json.loads((DATA/n).read_bytes())
def git(*a):return subprocess.check_output(['git',*a],cwd=ROOT)
def stamp(s):return datetime.fromisoformat(s)
def write(name,value):
 p=OUT/name
 data=(json.dumps(value,ensure_ascii=False,indent=2)+'\n').encode()
 if p.exists():assert not p.is_symlink() and p.read_bytes()==data
 else:
  with p.open('xb') as f:f.write(data)
 return fact(p)
assert git('rev-parse','HEAD').decode().strip()==HEAD and git('rev-parse',HEAD+'^{tree}').decode().strip()==TREE
assert git('status','--porcelain=v1','--untracked-files=all')==b''
before,after,summary,manifest,preparation=(read(n) for n in ('before.json','after.json','summary.json','file-manifest.json','preparation.json'))
assert fact(DATA/'after.json')=={'bytes':522420,'sha256':'65d912e09229b953d79e9bda4897c0c557a06722c7d5c489b0752d07f8614439'}
assert fact(DATA/'summary.json')=={'bytes':7996,'sha256':'5b4148b932443da6c56333c5fac6419e6b6fa532a716d32dce963822eb5dd236'}
assert fact(DATA/'file-manifest.json')=={'bytes':4483,'sha256':'d13954c2b263126a01424e92b68b95b24e7accc8db9ebea0646f0ca8b3aa257f'}
assert manifest['source']==HEAD and manifest['tree']==TREE and manifest['memberCount']==len(manifest['members'])==26
originals={}
for row in manifest['members']:
 p=PurePosixPath(row['path']);assert not p.is_absolute() and '..' not in p.parts and row['path'] not in originals
 measured=fact(DATA/row['path']);assert measured=={k:row[k] for k in ('bytes','sha256')};originals[row['path']]=measured
assert sum(x['bytes'] for x in originals.values())==manifest['totalBytes']==1082767
inventory={p.relative_to(DATA).as_posix() for p in DATA.rglob('*') if p.is_file() or p.is_symlink()}
assert inventory==set(originals)|{'file-manifest.json'}
assert not list((DATA/'tmp').rglob('*')) and manifest['temporaryScratchFiles']==manifest['temporaryScratchBytes']==0
assert all(after[k]==v for k,v in before.items())
assert before['source']==before['head']==after['headAfter']==summary['source']==HEAD
assert before['tree']==after['treeAfter']==summary['tree']==TREE and before['trackedStatus']==after['trackedStatusAfter']==''
assert all(after[k] is True for k in ('sourceFilesUnchanged','headUnchanged','treeUnchanged','trackedStatusUnchanged','workflowUnchanged'))
assert after['sourceFilesAfter']==before['sourceFiles']==after['sourceFiles'] and len(before['sourceFiles'])==2202
assert before['environment']==after['environmentAfter'] and after['observationErrors']==[]
assert type(after['exitCode']) is int and after['exitCode']==0 and type(after['runnerExitCode']) is int and after['runnerExitCode']==0
assert after['exception'] is None and after['ownProcessGroupForcedCleanup'] is False and type(after['processId']) is int and after['processId']>0
assert after['beforeRecord']==fact(DATA/'before.json') and after['driverLog']==fact(DATA/'driver.log')
assert before['timeoutSeconds']==600 and 0<after['elapsedSeconds']<=600
assert abs((stamp(after['completedAtUTC'])-stamp(before['startedAtUTC'])).total_seconds()-after['elapsedSeconds'])<.05
workflow=git('show',HEAD+':'+WORKFLOW);assert workflow==(ROOT/WORKFLOW).read_bytes()
workflow_fact={'path':WORKFLOW,'bytes':len(workflow),'sha256':digest(workflow)}
assert before['workflow']==workflow_fact and after['workflowAfter']=={k:workflow_fact[k] for k in ('bytes','sha256')}
jobs=yaml.safe_load(workflow)['jobs'];choices=[(name,s) for name,j in jobs.items() for s in j.get('steps',[]) if s.get('name')=='Check shared Windows feature gates and strict evidence refusals']
assert len(choices)==1;job,step=choices[0];assert job=='ui-contracts' and step['working-directory']=='desktop'
script=step['run'].encode();assert script==(DATA/'step7.sh').read_bytes()==(DATA/'planned-step.sh').read_bytes()
assert before['script']==summary['script']==preparation['script']=={'bytes':len(script),'sha256':digest(script)}
commands=[s for s in step['run'].splitlines() if s.startswith(('node --test ','python -B -m unittest '))]
assert len(commands)==6 and commands==before['commands']==preparation['commands']
node_args=shlex.split(commands[0].split(' > ',1)[0]);assert node_args[:2]==['node','--test'];node_files=node_args[2:]
assert len(node_files)==len(set(node_files))==63 and node_files==preparation['nodeTestFileArguments'] and all(p.endswith('.test.cjs') for p in node_files)
reviewed=(DATA/'reviewed-runner-original.py').read_bytes();adapted=(DATA/'run.py').read_bytes()
assert fact(DATA/'reviewed-runner-original.py')=={'bytes':11515,'sha256':'2c6bc1165b5f59fa832ca9544ce491b793bb9011536fd9a77587384ff2d455cb'}
expected=reviewed.replace(b"ROOT = pathlib.Path('/mouse65-artifacts/windows65-integration')",b"ROOT = pathlib.Path('/mouse65-artifacts/windows65-final')",1).replace(b"ORIGINAL = pathlib.Path('/mouse65-artifacts/windows65-integrated-preflight/run.py')",b"ORIGINAL = pathlib.Path('/mouse65-artifacts/windows65-final/docs/desktop/evidence/mouse665-windows-integrated-preflight/run.py')",1)
assert adapted==expected and before['runner']==summary['runner']==preparation['runner']==fact(DATA/'run.py')
assert fact(DATA/'run.py')=={'bytes':11554,'sha256':'e82d719759ab120a7454d79b513b5d2672e6fc3b33f21ac56dd242ce581d8a61'}
for metadata,file in [(preparation['reviewedRunner'],'reviewed-runner-original.py'),(before['originalRunner'],'legacy-runner-original.py')]:
 path=Path(metadata['path']);relative=path.relative_to(ROOT).as_posix();assert path.read_bytes()==git('show',HEAD+':'+relative)==(DATA/file).read_bytes()
 assert fact(DATA/file)=={k:metadata[k] for k in ('bytes','sha256')}
reviewed_peer=read('reviewed-runner-peer.json');assert reviewed_peer['runner']['sha256']==digest(reviewed)
launch,execution=read('launch.json'),read('execution.json');assert launch['command']==[before['environment']['runnerPython'],'-B',str(DATA/'run.py'),HEAD] and launch['cwd']==str(ROOT)
assert launch['automaticRetry'] is False and execution['automaticRetry'] is False and execution['source']==HEAD and execution['returncode']==0 and execution['error'] is None
assert stamp(launch['startedAt'])<=stamp(before['startedAtUTC'])<stamp(after['completedAtUTC'])<=stamp(execution['finishedAt'])
assert execution['elapsedSeconds']>=after['elapsedSeconds'] and execution['elapsedSeconds']<600
metadata_logs={r['path']:r for r in after['logs']};assert len(metadata_logs)==6
rows=[];method_rows=[];split_status=[];skip_rows=[]
for ordinal,command in enumerate(commands,1):
 match=re.search(r'> "\$RUNNER_TEMP/([^"\n]+)" 2>&1$',command);assert match;name=match[1];path=DATA/name;raw=path.read_bytes();text=raw.decode();record=metadata_logs[name]
 assert {k:record[k] for k in ('bytes','sha256')}==fact(path)==originals[name]
 if ordinal==1:
  pairs=re.findall(r'^(?:#|ℹ)\s+(tests|suites|pass|fail|cancelled|skipped|todo)\s+(\d+)\s*$',text,re.M)
  assert len(pairs)==7 and len(dict(pairs))==7;counts={k:int(v) for k,v in pairs}
  assert counts==record['reportedCounters']=={'tests':1023,'suites':0,'pass':1020,'fail':0,'cancelled':0,'skipped':3,'todo':0}
  for number,line in enumerate(text.splitlines(),1):
   if re.search(r'#\s*SKIP(?:\s+(.*))?$',line,re.I):
    m=re.fullmatch(r'\S+\s+(.+?)\s+\([0-9.]+ms\)\s+# SKIP(?:\s+(.*))?',line);assert m and m[2] is None
    selected=[]
    for filename in node_files:
     p='desktop/'+filename;s=git('show',HEAD+':'+p).decode();needle="test('"+m[1]+"',{skip:process.platform!=='win32'},"
     if needle in s:selected.append({'path':p,'line':s[:s.index(needle)].count('\n')+1,'sourceSHA256':digest(s.encode()),'condition':"process.platform !== 'win32'"})
    assert len(selected)==1
    skip_rows.append({'line':number,'raw':line,'reportedReason':None,'reasonWasReported':False,'sourceGuard':selected[0]})
  assert len(skip_rows)==3 and [{k:r[k] for k in ('line','raw','reportedReason','reasonWasReported')} for r in skip_rows]==record['skipEntries']
  result={'reportedExecutions':1023,'passed':1020,'failed':0,'skipped':3}
 else:
  footer=list(re.finditer(r'^Ran (\d+) tests? in ([0-9.]+)s$',text,re.M));assert len(footer)==1 and text[footer[0].end():].strip()=='OK'
  n=int(footer[0][1]);headers=list(re.finditer(r'^(\S+) \(([^)\n]+)\) \.\.\.(.*)$',text,re.M));assert len(headers)==n
  for index,h in enumerate(headers):
   end=headers[index+1].start() if index+1<len(headers) else text.index('\n----------------------------------------------------------------------',h.end())
   body=text[h.end():end];statuses=re.findall(r'^(ok|skipped[^\n]*)$',body,re.M);inline=h[3].strip()=='ok'
   assert h[1]==h[2].rsplit('.',1)[-1] and (inline and statuses==[] or not inline and statuses==['ok'])
   method_rows.append({'log':name,'method':h[2],'status':'ok'})
   if not inline:split_status.append({'log':name,'method':h[2],'inlinePayloadBytes':len(h[3].encode()),'separateStatus':'ok'})
  assert record['testExecutionsReported']==n and record['statusLine']=='OK' and record['footer']==footer[0][0] and record['skipEntries']==[]
  result={'reportedExecutions':n,'passed':n,'failed':0,'skipped':0}
 assert record['testExecutionsReported']==result['reportedExecutions']
 declared=summary['commandResults'][ordinal-1];assert declared['ordinal']==ordinal and declared['command']==command and declared['log']==name
 assert all(declared[k]==v for k,v in result.items()) and {k:declared[k] for k in ('bytes','sha256')}==fact(path)
 rows.append({'ordinal':ordinal,'command':command,'log':name,**fact(path),**result})
assert [r['reportedExecutions'] for r in rows]==[1023,369,12,10,9,11]
ids=Counter(r['method'] for r in method_rows);assert len(method_rows)==len(ids)==411 and all(v==1 for v in ids.values()) and len(split_status)==5
assert sum(r['reportedExecutions'] for r in rows)==summary['reportedExecutionSum']==after['executionCounts']['reportedTestExecutions']==1434
assert sum(r['passed'] for r in rows)==summary['passedExecutionSum']==1431 and sum(r['skipped'] for r in rows)==3
assert after['executionCounts']['uniqueTestCount'] is None and after['executionCounts']['crossSuiteDeduplicationClaimed'] is False
assert summary['status']=='PASS' and summary['mandatoryCommands']==summary['completedCommands']==6 and summary['oneCompleteAttempt'] is True
# Bind every tracked leaf to Git independently; scope source maps are both complete 2202-entry maps.
tracked={};source_current={}
for entry in git('ls-tree','-rz',HEAD).split(b'\0'):
 if not entry:continue
 meta,p=entry.split(b'\t',1);mode,kind,blob=meta.decode().split();name=p.decode();path=ROOT/name;s=path.lstat();assert kind=='blob'
 assert stat.S_ISLNK(s.st_mode) if mode=='120000' else stat.S_ISREG(s.st_mode)
 data=os.fsencode(os.readlink(path)) if mode=='120000' else path.read_bytes();assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==blob
 tracked[name]={'mode':mode,'blob':blob,'bytes':len(data),'sha256':digest(data)}
 if name in before['sourceFiles']:source_current[name]=digest(data)
assert source_current==before['sourceFiles']==after['sourceFilesAfter'] and len(source_current)==2202
prefixes=('desktop/','tools/','shared/','services/mouse-identity/');extra={'infra/mouse-services/public-probe.py','infra/mouse-services/test_public_probe65.py',WORKFLOW,'docs/desktop/evidence/mouse665-source15-owner-header/mouse665-fullscreen.json'}
assert set(source_current)=={p for p in tracked if p.startswith(prefixes) or p in extra}
life,link_before=read('dependency-link-lifecycle.json'),read('dependency-link-before.json')
assert life['source']==HEAD and life['tree']==TREE and life['beforeRecord']==fact(DATA/'dependency-link-before.json')
assert life['validatedExactOriginalLink'] is True and life['linkPresentAfter'] is False and life['strictClean'] is True and life['sourceUnchanged'] is True and life['noForcedRemoval'] is True
assert life['targetDirectoryIdentityBefore']==life['targetDirectoryIdentityAfter']==link_before['targetIdentity']
assert stamp(life['removedAt'])>stamp(execution['finishedAt']) and life['fullGitStatusBeforeCleanup']=='?? desktop/node_modules' and life['fullGitStatusAfterCleanup']==''
assert life['path']==str(ROOT/'desktop/node_modules') and life['target']==link_before['target'] and not os.path.lexists(ROOT/'desktop/node_modules')
s=Path(life['target']).stat();assert {'device':s.st_dev,'inode':s.st_ino,'mode':s.st_mode}==life['targetDirectoryIdentityAfter']
assert summary['dependencyLinkLifecycle']==fact(DATA/'dependency-link-lifecycle.json') and summary['strictCleanAfterBorrowedLinkRemoval'] is True
assert git('status','--porcelain=v1','--untracked-files=all')==b'' and git('rev-parse','HEAD').decode().strip()==HEAD
assert all(before['environment'][k] is False and summary[k] is False for k in ('actualWindows','nativeExecuted','ciExecuted'))
assert before['environment']['commands']['node']['version']=='v24.22.3' and before['environment']['runnerPythonVersion']=='3.12.16'
counts_fact=write('independent-counts.json',{'commands':rows,'nodeSkips':skip_rows,'pythonMethodExecutions':411,'distinctReportedPythonMethodIDs':411,'pythonMethods':method_rows,'pythonSplitStatusEntries':split_status,'reportedExecutionTotal':1434,'passedExecutionTotal':1431,'skipped':3,'globallyUniqueTestCount':None,'countBoundary':'Each original framework footer counted once. Embedded JSON positive/refusal counts and console copies are not additional methods. Node/framework totals remain executions; no global unique-test count claimed.'})
map_fact=write('original-artifact-map.json',{'members':originals,'manifest':fact(DATA/'file-manifest.json')})
receipt={'schema':1,'decision':'APPROVE_PORTABLE_PREFLIGHT_WITH_RECORDED_PLATFORM_SKIPS','reviewer':'/root/owner_fullscreen_restore','source':HEAD,'tree':TREE,'sourceRoot':str(ROOT),'originalOutput':str(DATA),'originalAfter':fact(DATA/'after.json'),'originalSummary':fact(DATA/'summary.json'),'originalArtifacts':{'members':26,'bytes':1082767,'allSizeSHA256AndSafePathsVerified':True,'map':map_fact},'exactWorkflow':{'path':WORKFLOW,**{k:workflow_fact[k] for k in ('bytes','sha256')},'job':job,'commands':6,'scriptBytes':len(script),'scriptSHA256':digest(script),'nodeTestFileArguments':63,'noFiltersRetriesOrTimeoutChanges':True},'runner':{'adapted':fact(DATA/'run.py'),'reviewedOriginal':fact(DATA/'reviewed-runner-original.py'),'legacyOriginal':fact(DATA/'legacy-runner-original.py'),'onlyTwoPathAdaptations':True,'originalTimeoutSeconds':600},'sourceIntegrity':{'wholeTrackedGitLeavesVerified':len(tracked),'sourceFingerprints':2202,'before':fact(DATA/'before.json'),'actualAfterMapEqualsBefore':True,'allCurrentGitBlobsMatched':True,'strictFullClean':True,'headStillFrozen':True},'outcomes':{'commandsCompleted':6,'commandAndRunnerExit':0,'nodeExecutions':1023,'nodePassed':1020,'nodeSkipped':3,'pythonMethodExecutions':411,'distinctReportedPythonMethodIDs':411,'pythonPassed':411,'failed':0,'reportedExecutionTotal':1434,'passedExecutionTotal':1431,'globalUniqueTestCount':None,'details':counts_fact},'skipBoundary':'All three original Node entries say SKIP without a reason string. Their exact selected source files guard these cases with process.platform !== win32. They remain skipped, not passed, in this Linux-only result.','runtime':before['environment'],'timing':{'startedAtUTC':before['startedAtUTC'],'completedAtUTC':after['completedAtUTC'],'runnerSeconds':after['elapsedSeconds'],'wrapperSeconds':execution['elapsedSeconds']},'dependencyLifecycle':{'original':fact(DATA/'dependency-link-lifecycle.json'),'onlyBorrowedLinkRemovedAfterRun':True,'targetDirectoryIdentityRetained':True,'reviewerModifiedLinkOrTarget':False},'reviewerExecutedTests':False,'reviewerExecutedRendererOrApp':False,'actualWindowsAccepted':False,'publicationAccepted':False,'limits':['No tests, renderer, browser, installed application or native OS input were repeated by this reviewer.','The separate prior failed attempts remain original failures; this receipt covers only attempt3.','Raw resource snapshots are retained; no peak-memory or causal OOM conclusion is drawn.','Portable Linux success with three recorded platform skips does not establish actual Windows, CI, accepted Mac ancestry or release acceptance.'],'reviewScript':fact(Path(__file__))}
r=write('receipt.json',receipt);print(json.dumps({'decision':receipt['decision'],'path':str(OUT/'receipt.json'),**r,'trackedFiles':len(tracked),'sourceFingerprints':2202,'nodePass':1020,'nodeSkip':3,'pythonPass':411,'totalReportedExecutions':1434},ensure_ascii=False))
