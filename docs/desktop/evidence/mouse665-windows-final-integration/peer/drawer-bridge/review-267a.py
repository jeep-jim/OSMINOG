"""Immutable Windows drawer coverage review; reads source/logs only, runs no suites."""
import ast, hashlib, json, re, subprocess
from pathlib import Path, PurePosixPath
ROOT=Path('/mouse65-artifacts/windows65-drawer-bridge');OUT=Path(__file__).resolve().parent
BASE='73ecf5d1a6d61be4b9db24b8ee6463084bc28de2';FINAL='267a38738ebc74df480c5495b8a43f70407fbbc0';TREE='dc3d8c852e53e9c5cc9ad696c7722d162fd8c92c';FULLER='f887a262505454e655b0a8ebf564a09d956a73e6'
PREFIX='docs/desktop/evidence/mouse665-windows-drawer-producer-bridge/'
CODE=['desktop/mouse-room-tabs.test.cjs','tools/mouse-room-tabs-ui-check.cjs','tools/test_mouse665_windows_renderer_evidence.py']
def git(*a):return subprocess.check_output(['git',*a],cwd=ROOT)
def raw(rev,p):return git('show',rev+':'+p)
def fact(b):return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
def tree(rev):
 out={}
 for line in git('ls-tree','-rz',rev).split(b'\0'):
  if line:
   meta,p=line.split(b'\t',1);mode,kind,blob=meta.decode().split();assert kind=='blob';out[p.decode()]={'mode':mode,'blob':blob}
 return out
def defs(data):
 s=data.decode(); top={};methods={}
 for n in ast.parse(s).body:
  if isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef)):top[n.name]=ast.get_source_segment(s,n)
  elif isinstance(n,ast.ClassDef):
   for m in n.body:
    if isinstance(m,(ast.FunctionDef,ast.AsyncFunctionDef)):methods[n.name+'.'+m.name]=ast.get_source_segment(s,m)
 return top,methods

def function(s,name,async_=False):
 start=s.index(('async ' if async_ else '')+'function '+name+'(');end=s.index('\n}\n',start)+3
 return s[start:end]
def save(name,value):
 p=OUT/name
 with p.open('x') as f:json.dump(value,f,ensure_ascii=False,indent=2);f.write('\n')
 return fact(p.read_bytes())
assert git('rev-parse','HEAD').decode().strip()==FINAL and git('rev-parse',FINAL+'^{tree}').decode().strip()==TREE
assert git('rev-list','--parents','-n','1',FINAL).decode().split()==[FINAL,BASE]
assert git('status','--porcelain=v1','--untracked-files=all')==b''
bt,ft=tree(BASE),tree(FINAL);modified=sorted(p for p in bt if p in ft and bt[p]!=ft[p]);added=sorted(set(ft)-set(bt))
assert modified==CODE and not(set(bt)-set(ft)) and len(added)==29 and all(p.startswith(PREFIX) for p in added)
producer='tools/mouse-room-tabs-ui-check.cjs';old_producer=raw(BASE,producer);new_producer=raw(FINAL,producer)
assert new_producer.count(b'module.exports={RoomHost,fixtureSource,prepareLiteralRoomLocale,drawerSurfaceReadback};')==1
assert new_producer.replace(b'module.exports={RoomHost,fixtureSource,prepareLiteralRoomLocale,drawerSurfaceReadback};',b'module.exports={RoomHost,fixtureSource,prepareLiteralRoomLocale};',1)==old_producer
old=raw(BASE,CODE[0]).decode();new=raw(FINAL,CODE[0]).decode();a=function(old,'windowsDrawerSurfaceFixture');b=function(new,'windowsDrawerSurfaceFixture')
reversed_fixture=b
for x,y in [("rowIds=Array.from({length:12},(_,i)=>String(i)),theme='dark',themeChoice=theme",''),("const cards=rowIds.map((id,i)=>{const card={dataset:{tab:id}","const cards=Array.from({length:12},(_,i)=>{const card={dataset:{tab:String(i)}"),("dataset:{theme,themeChoice}","dataset:{theme:'dark',themeChoice:'dark'}")]:
 assert reversed_fixture.count(x)==1;reversed_fixture=reversed_fixture.replace(x,y,1)
reversed_fixture=reversed_fixture.replace("controlPrefixedValue=prefixed?'none':'',}","controlPrefixedValue=prefixed?'none':''}",1)
assert reversed_fixture==a
bridge=function(new,'windowsDrawerRendererFixture',True)
marker="test('Windows drawer producer bridge carries actual host membership through all four surface observations',async()=>{"
start=new.index(marker);added_test=new[start:];assert added_test.rstrip().endswith('});') and added_test.count("test('")==1
old_rest=old.replace(a,'',1);new_rest=new.replace(b,'',1).replace(bridge,'',1).replace(added_test,'',1)
assert [line for line in old_rest.splitlines() if line.strip()]==[line for line in new_rest.splitlines() if line.strip()]
old_top,old_methods=defs(raw(BASE,CODE[2]));new_top,new_methods=defs(raw(FINAL,CODE[2]))
assert len(old_methods)==23 and all(new_methods[n]==s for n,s in old_methods.items()) and all(new_top[n]==s for n,s in old_top.items())
assert set(new_methods)-set(old_methods)=={'WindowsRendererEvidenceTest.test_actual_drawer_producer_bridge_reaches_the_current_source_bound_reader','WindowsRendererEvidenceTest.test_actual_drawer_producer_bridge_preserves_membership_and_control_type_refusals'}
assert set(new_top)-set(old_top)=={'drawer_producer_observations'}
for name in set(new_methods)-set(old_methods):assert 'patch' not in new_methods[name] and 'reader.verify_room_drawer' in new_methods[name]
assert "controlled Node fixture; no Chromium" in bridge and 'source.slice(begin,end)' in bridge and 'source.slice(summaryBegin,summaryEnd)' in bridge
assert "assert.equal(fn,capacity.readback)" in bridge and 'new RoomHost' in bridge and 'host.add({internal:true})' in bridge
assert 'pass:' not in bridge and 'schema:' not in bridge.replace("source.indexOf('  const summary={schema:1,')",'')
manifest=json.loads(raw(FINAL,PREFIX+'file-manifest.json'));assert len(manifest['files'])==28
artifact_rows=[]
for name,expected in manifest['files'].items():
 p=PurePosixPath(name);assert not p.is_absolute() and '..' not in p.parts
 data=raw(FINAL,PREFIX+name);assert data==(ROOT/PREFIX/name).read_bytes() and fact(data)==expected
 artifact_rows.append({'path':name,**fact(data)})
assert {PREFIX+n for n in manifest['files']}|{PREFIX+'file-manifest.json'}==set(added)
assert fact(raw(FINAL,PREFIX+'file-manifest.json'))['sha256']=='4078ce33b5610ec3ab6020ac31976027f3b80b00cd02042134437a52f6914b4e'
assert fact(raw(FINAL,PREFIX+'receipt.json'))=={'bytes':1655,'sha256':'514d211277c04f327538c2f37f8270a6111e9423ff83d50e58fa9a07b9e12e71'}
closure=json.loads(raw(FINAL,PREFIX+'source-closure.json'))
for p,v in closure['criticalUnchanged'].items():assert raw(BASE,p)==raw(FINAL,p) and fact(raw(FINAL,p))==v
for p,v in closure['modified'].items():assert fact(raw(BASE,p))==v['before'] and fact(raw(FINAL,p))==v['after']
scope_prefixes=('desktop/','tools/','shared/','services/mouse-identity/')
scope_exact={'infra/mouse-services/public-probe.py','infra/mouse-services/test_public_probe65.py','.github/workflows/mouse-windows-ui65.yml','docs/desktop/evidence/mouse665-source15-owner-header/mouse665-fullscreen.json'}
source=sorted(p for p in bt if p.startswith(scope_prefixes) or p in scope_exact)
assert len(source)==2202 and source==sorted(p for p in ft if p.startswith(scope_prefixes) or p in scope_exact)
for p in source:
 data=(ROOT/p).read_bytes();assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==ft[p]['blob']
 assert p in CODE or ft[p]==bt[p]
pins=closure['retainedExtraSourcePins'];assert len(pins)==3
for p in ('tools/mouse665-windows-renderer.cjs','tools/mouse665-windows-renderer-evidence.py'):
 data=raw(FINAL,p).decode();assert all(repr(pin) in data for pin in pins)
upstream_prefix='docs/desktop/evidence/mouse665-windows-drawer-controls/'
original_rows=[]
for p in added:
 rel=p.removeprefix(PREFIX)
 if rel.startswith('f887-originals/source/'):
  source_path=rel.removeprefix('f887-originals/source/');assert raw(FINAL,p)==raw(FULLER,source_path);original_rows.append(p)
 elif rel.startswith('f887-originals/authored-evidence/'):
  source_path=upstream_prefix+rel.removeprefix('f887-originals/authored-evidence/');assert raw(FINAL,p)==raw(FULLER,source_path);original_rows.append(p)
assert len(original_rows)==9
execution=json.loads(raw(FINAL,PREFIX+'execution.json'));assert len(execution['runs'])==2 and execution['nativeExecuted'] is False and execution['wholePreflight'] is False
for r in execution['runs']:
 assert type(r['returncode']) is int and r['returncode']==0
 assert r==json.loads(raw(FINAL,PREFIX+r['name']+'-execution.json'))
 assert fact(raw(FINAL,PREFIX+r['name']+'-focused.log'))==r['log']
node=raw(FINAL,PREFIX+'node-focused.log').decode();pairs=dict(re.findall(r'^# (tests|suites|pass|fail|cancelled|skipped|todo) (\d+)$',node,re.M))
assert pairs=={'tests':'1','suites':'0','pass':'1','fail':'0','cancelled':'0','skipped':'0','todo':'0'}
python=raw(FINAL,PREFIX+'python-focused.log').decode();matches=list(re.finditer(r'^Ran (\d+) tests in ([0-9.]+)s$',python,re.M));assert len(matches)==1 and matches[0][1]=='2' and python[matches[0].end():].strip()=='OK'
assert len(re.findall(r'^test_actual_drawer_producer_bridge_.* \.\.\. ok$',python,re.M))==2
assert git('status','--porcelain=v1','--untracked-files=all')==b'' and git('rev-parse','HEAD').decode().strip()==FINAL
map_fact=save('artifact-map-267a.json',{'originalManifestEntries':artifact_rows,'upstreamNineOriginalsExact':original_rows})
report={'schema':1,'decision':'SCOPED_IMPLEMENTATION_APPROVE','reviewer':'/root/owner_fullscreen_restore','commit':FINAL,'tree':TREE,'base':BASE,'recoveredPeer':FULLER,'changedCode':[{'path':p,'before':fact(raw(BASE,p)),'after':fact(raw(FINAL,p))} for p in CODE],'otherBaseLeavesAndModesUnchanged':len(bt)-3,'sourceClosure':{'sourcePaths':2202,'otherSourcePathsUnchanged':2199,'allCurrentGitBlobsVerified':True,'oldPythonClassMethodsExact':23,'oldTopLevelPythonFunctionsExact':True,'nodeOriginalNonblankCodeExactAfterOnlyFixtureReversal':True,'producerOnlyPassiveExport':True,'criticalUnchanged':closure['criticalUnchanged'],'retainedExtraSourcePins':pins},'bridgeFindings':['The test executes the current RoomHost/DesktopBank model and exported capacity observer, then the exact existing producer membership/appearance/summary fragments.','Both CSS support branches each supply four controlled surface observations with three independent outside IDs and twelve controls per state.','The unchanged source-bound verify_room_drawer reader is called directly without mocks; the original manually constructed fixtures and 23 old class methods remain unchanged.','Summary fields and source hashes come from the existing producer construction fragment with explicit controlled Node fixture; no Chromium label. The values are unit-test inputs, not installed acceptance evidence.'],'originalFocusedResults':{'node':1,'python':2,'fail':0,'skip':0,'execution':fact(raw(FINAL,PREFIX+'execution.json')),'nodeLog':fact(raw(FINAL,PREFIX+'node-focused.log')),'pythonLog':fact(raw(FINAL,PREFIX+'python-focused.log'))},'evidence':{'manifest':fact(raw(FINAL,PREFIX+'file-manifest.json')),'originalEntries':28,'newDocs':29,'upstreamOriginalsExact':9,'map':map_fact,'baselineFoundationReview':fact((OUT/'baseline-foundation-review.json').read_bytes())},'reviewerTestsExecuted':False,'nativeAccepted':False,'sourceAccepted':False,'publicationAllowed':False,'limits':['Read-only source/AST/original-log validation only; no test, model, browser, installed app or OS input executed by this reviewer.','The recorded 1 Node and 2 Python executions are author focused controls; they are not the full Windows preflight.','Actual Windows/native and combined source acceptance remain pending.'],'reviewScript':fact(Path(__file__).read_bytes())}
result=save('receipt-267a.json',report);print(json.dumps({'decision':report['decision'],'path':str(OUT/'receipt-267a.json'),**result,'oldPythonMethods':23,'sourcePaths':2202,'originalArtifacts':28},ensure_ascii=False))
