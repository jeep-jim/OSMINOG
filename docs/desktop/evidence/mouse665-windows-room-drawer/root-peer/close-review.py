import json,pathlib,hashlib,subprocess,re,datetime
root=pathlib.Path('/workspace/scratch/45f4a6378df3');repo=root/'mouse65-windows-room-drawer';proof=root/'mouse65-windows-room-drawer-proof';out=root/'mouse65-room-drawer-root-peer'
def pin(p):
 b=p.read_bytes();return dict(path=str(p),bytes=len(b),sha256=hashlib.sha256(b).hexdigest())
before=json.loads((proof/'source-inputs-before-tests.json').read_text());after=json.loads((proof/'source-inputs-after-tests.json').read_text())
assert before['files']==after['files'];assert before['count']==3699 and before['totalBytes']==103157887
tree=subprocess.check_output(['git','-C',str(repo),'ls-tree','-rz','c25d2da707660ce11dfe7de821b0533e5ff71a87']).split(b'\0')
entries={}
for row in tree:
 if row:
  meta,name=row.split(b'\t');mode,kind,blob=meta.decode().split();entries[name.decode()]={'mode':mode,'kind':kind,'blob':blob}
assert set(entries)=={x['path'] for x in before['files']}
for row in before['files']:
 b=(repo/row['path']).read_bytes()
 assert len(b)==row['bytes'] and hashlib.sha256(b).hexdigest()==row['sha256']
 assert entries[row['path']]['blob']==row['blob']
 assert hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==row['blob']
runs=[]
for name in ['01-node-selected','02-python-drawer','03-room-renderer']:
 p=proof/'runs'/name;r=json.loads((p/'execution.json').read_text())
 assert r['commit']==before['commit'] and r['inputCount']==3699 and r['inputBytes']==103157887
 for k in ['stdout','stderr','inputBefore','inputAfter']:
  q=pathlib.Path(r[k]['path']);assert pin(q)['bytes']==r[k]['bytes'] and pin(q)['sha256']==r[k]['sha256']
 for n in ['input-before.json','input-after.json']:
  v=json.loads((p/n).read_text());assert v['allTrackedInputsExact'] and v['gitStatusPorcelain']==''
  assert v['canonicalRowsSHA256']=='95bbea6d10546e8e50e00f8a8d4b936ed592ab63e8fee3e34479df2acaa2cb57'
 stdout=(p/'stdout.log').read_text();stderr=(p/'stderr.log').read_text()
 if name=='01-node-selected':
  assert r['exitCode']==0
  counts={k:int(re.search(r'(?m)^ℹ '+k+r' (\d+)$',stdout).group(1)) for k in ['tests','pass','fail','cancelled','skipped','todo']}
  assert counts==dict(tests=3,**{'pass':3},fail=0,cancelled=0,skipped=0,todo=0)
 elif name=='02-python-drawer':
  assert r['exitCode']==0 and len(re.findall(r'(?m)^test_.*\.\.\. ok$',stderr))==3 and 'Ran 3 tests in 0.003s\n\nOK\n' in stderr
  counts=dict(tests=3,**{'pass':3},fail=0,skipped=0)
 else:
  f=json.loads((p/'renderer-output/failure.json').read_text())
  assert r['exitCode']==1 and 'Executable doesn\'t exist' in stderr and f['reports']==[] and f['errors']==[]
  counts={'executedAssertions':0,'state':'NOT_EXECUTED_MISSING_BROWSER','originalExitCode':1}
 runs.append(dict(name=name,execution=pin(p/'execution.json'),stdout=pin(p/'stdout.log'),stderr=pin(p/'stderr.log'),counts=counts))
report=dict(schema=1,kind='Independent root closing review of frozen room drawer code and original focused outputs',atUTC=datetime.datetime.now(datetime.timezone.utc).isoformat(),verdict='SCOPED_APPROVE_FOR_INTEGRATION_WITH_RENDERER_PENDING',code=before['commit'],tree='cbfba2982657456eb2d663bd1d21ea827c3d37c4',staticReview=pin(out/'report.json'),originalReviewerInspectionFailures=pin(out/'inspection-attempts-original.json'),sourceInputsBefore=pin(proof/'source-inputs-before-tests.json'),sourceInputsAfter=pin(proof/'source-inputs-after-tests.json'),independentlyRehashedTrackedInputs=3699,independentlyRehashedBytes=103157887,runs=runs,environmentLookup={'uid':1000,'user':'agent','launcher':'/usr/bin/chromium','launcherBytes':5064,'launcherSHA256':'2c8d32d29dc6781c35ae196ea83299d507ac88fc339301abe74672feda299779','versionExitCode':127,'actualBinary':'/usr/lib/chromium/chromium','actualBinaryExists':False,'componentRetry':False,'download':False,'sandboxChanges':False},testsExecutedByReviewer=False,rendererAccepted=False,nativeAccepted=False,sourceAccepted=False,publicationAccepted=False,limitations=['Three Node and three Python portable controls passed once; no complete source suite or installed Windows execution has run on this candidate.','The renderer command failed before browser launch and before its assertions; no computed Chromium/Windows/native rendering PASS is claimed.','Final combined source must pass its original renderer/native/pixel/identity gates.'])
b=(json.dumps(report,ensure_ascii=False,indent=2)+'\n').encode();(out/'closing-review.json').write_bytes(b);print(json.dumps(pin(out/'closing-review.json')))

