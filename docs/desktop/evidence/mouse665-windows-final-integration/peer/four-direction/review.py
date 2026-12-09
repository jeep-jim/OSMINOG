"""Read immutable Git/docs only; no project tests or OS execution."""
import ast, hashlib, json, subprocess
from pathlib import Path, PurePosixPath
ROOT=Path('/mouse65-artifacts/windows65-four-direction-selective')
OUT=Path(__file__).resolve().parent
BASE='73ecf5d1a6d61be4b9db24b8ee6463084bc28de2'
CODE='bcaa741c6bb5c4fd2d14b1f494c28f7a7c958710'
FINAL='6d3efa8548899dfe5b95767ff17ace7a3fd3fd8a'
TREE='314fa0119c462a221e414bc1a6f4046051c66aa5'
FULLER='f887a262505454e655b0a8ebf564a09d956a73e6'
CANONICAL='c270bf3543abe9863277e0d9625c29d5b7b82cf3'
PREFIX='docs/desktop/evidence/mouse665-windows-four-direction-proof/'
OWN='docs/desktop/evidence/mouse665-windows-selective-six/'
SIX=['.github/workflows/mouse-windows-ui65.yml','desktop/mouse-614.test.cjs','desktop/mouse-665-windows-gesture-smoke.cjs','desktop/mouse-665-windows-owner.test.cjs','tools/mouse665-windows-gestures-evidence.py','tools/test_mouse665_windows_owner_evidence.py']
def git(*a):return subprocess.check_output(['git',*a],cwd=ROOT)
def raw(rev,path):return git('show',rev+':'+path)
def identity(data):return {'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'gitBlob':hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()}
def tree(rev):
 out={}
 for line in git('ls-tree','-rz',rev).split(b'\0'):
  if line:
   meta,path=line.split(b'\t',1); mode,kind,blob=meta.decode().split(); assert kind=='blob';out[path.decode()]={'mode':mode,'blob':blob}
 return out
def definitions(data):
 s=data.decode(); out={}
 for n in ast.parse(s).body:
  if isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef)):out[n.name]=ast.get_source_segment(s,n)
  elif isinstance(n,ast.ClassDef):
   for m in n.body:
    if isinstance(m,(ast.FunctionDef,ast.AsyncFunctionDef)):out[n.name+'.'+m.name]=ast.get_source_segment(s,m)
 return out
def safe(name):
 p=PurePosixPath(name);assert not p.is_absolute() and '..' not in p.parts

def save(name,value):
 p=OUT/name
 with p.open('x') as f:json.dump(value,f,ensure_ascii=False,indent=2);f.write('\n')
 return identity(p.read_bytes())
assert git('rev-parse','HEAD').decode().strip()==FINAL
assert git('rev-parse',FINAL+'^{tree}').decode().strip()==TREE
assert git('rev-list','--parents','-n','1',FINAL).decode().split()==[FINAL,CODE]
assert git('rev-list','--parents','-n','1',CODE).decode().split()==[CODE,BASE]
assert git('status','--porcelain=v1','--untracked-files=all')==b''
bt,ft,pt=tree(BASE),tree(FINAL),tree(FULLER)
modified=[p for p in bt if p in ft and bt[p]!=ft[p]]
added=sorted(set(ft)-set(bt));assert sorted(modified)==SIX and not(set(bt)-set(ft))
assert len(added)==60 and all(p.startswith((PREFIX,OWN)) for p in added)
assert all(p.startswith(OWN) for p in git('diff','--name-only',CODE,FINAL).decode().splitlines())
file_facts=[]
shared='tools/test_mouse665_windows_owner_evidence.py'
for p in SIX:
 data=raw(FINAL,p);assert ft[p]['mode']==bt[p]['mode']==pt[p]['mode']
 assert (ROOT/p).read_bytes()==data
 if p!=shared:assert data==raw(FULLER,p)
 file_facts.append({'path':p,**identity(data),'exactFuller':data==raw(FULLER,p)})
old=raw(BASE,shared).decode(); new=raw(FINAL,shared).decode(); peer=raw(FULLER,shared).decode()
marker='class OwnerFeatureContracts(unittest.TestCase):'
fixture=old[old.index('def drawer_fixture():'):old.index(marker)]
start=old.index('    def test_drawer_controls_bind_all_native_outside_identities_and_material(')
follow='    def test_source15_original_fractional_header_remains_refused_by_windows_reader('
method=old[start:old.index(follow,start)]
assert new==peer.replace(marker,fixture+marker,1).replace(follow,method+follow,1)
assert new.replace(fixture,'',1).replace(method,'',1)==peer
before_defs=definitions(old.encode());after_defs=definitions(new.encode())
owner_methods=[n for n in before_defs if n.startswith('OwnerFeatureContracts.')]
assert all(before_defs[n]==after_defs[n] for n in owner_methods)
reader='tools/mouse665-windows-gestures-evidence.py'; final_reader=raw(FINAL,reader).decode()
can=definitions(raw(CANONICAL,reader));base_defs=definitions(raw(BASE,reader));cur=definitions(final_reader.encode())
unchanged=[n for n in can if n in cur and cur[n]==can[n]]
assert len(unchanged)==18 and all(cur[n]==base_defs[n] for n in unchanged)
assert cur['verify'].replace('    complete_input_partition(facts, native_inputs)\n','',1)==can['verify']==base_defs['verify']
assert cur['inputs']==can['inputs']==base_defs['inputs'] and '25 <= len(values) <= 300' in cur['inputs']
diff=git('diff','--unified=0',CANONICAL+'^',CANONICAL,'--',reader).decode()
critical=[s[1:] for s in diff.splitlines() if s.startswith('+') and not s.startswith('+++')]
assert len(critical)==16
positions=[final_reader.splitlines().index(line) for line in critical];assert positions==sorted(positions)
floor='SingleGridGestureContracts.test_single_grid_retains_old_suffix_floor_first_input_and_global_cap'
assert after_defs[floor]==definitions(raw(CANONICAL,shared))[floor]
workflow='.github/workflows/mouse-windows-ui65.yml';wf=raw(FINAL,workflow)
assert wf.count(b'node --test mouse-613.test.cjs mouse-614.test.cjs ')==1
assert wf.replace(b'node --test mouse-613.test.cjs mouse-614.test.cjs ',b'node --test mouse-613.test.cjs ',1)==raw(BASE,workflow)
assert raw(FINAL,'desktop/mouse-614.test.cjs')==raw('b0a4f945480dbcd811c5ab3c9c717cc9f41aca48','desktop/mouse-614.test.cjs')
historical=json.loads(raw(FINAL,PREFIX+'manifest.json'));originals=[]
assert len(historical['files'])==50
for row in historical['files']:
 p=row['path'];safe(p);assert p.startswith(PREFIX)
 data=raw(FINAL,p);assert data==raw(FULLER,p)==(ROOT/p).read_bytes()
 assert identity(data)=={k:row[k] for k in ('bytes','sha256','gitBlob')}
 originals.append({'path':p,**identity(data)})
p=PREFIX+'manifest.json';assert raw(FINAL,p)==raw(FULLER,p);originals.append({'path':p,**identity(raw(FINAL,p))})
assert set(r['path'] for r in originals)=={p for p in ft if p.startswith(PREFIX)} and len(originals)==51
freeze=json.loads(raw(FINAL,PREFIX+'author/final-code/manifest.json'))
retained=[]
for row in freeze['canonicalOriginals']:
 p=row['path'];data=raw(FINAL,p);assert data==raw(BASE,p)==raw(FULLER,p)==raw(CANONICAL,p)
 assert identity(data)=={k:row[k] for k in ('bytes','sha256','gitBlob')};retained.append({'path':p,**identity(data)})
assert len(retained)==17
binding=json.loads(raw(FINAL,PREFIX+'canonical-peer/baseline-80-binding.json'));deps=[]
for row in binding['embeddedRuntimeSixVerified']:
 p=row['path'];data=raw(FINAL,p);assert data==raw(BASE,p)==raw(FULLER,p)
 assert identity(data)['sha256']==row['requiredEmbedded']['sha256'];deps.append({'path':p,**identity(data)})
assert len(deps)==6
own_manifest=json.loads(raw(FINAL,OWN+'manifest.json'));own_facts=[]
assert own_manifest['codeCommit']==CODE and len(own_manifest['files'])==8
for row in own_manifest['files']:
 safe(row['path']);p=OWN+row['path'];data=raw(FINAL,p)
 assert data==(ROOT/p).read_bytes() and identity(data)=={k:row[k] for k in ('bytes','sha256','gitBlob')}
 own_facts.append({'path':p,**identity(data)})
assert identity(raw(FINAL,OWN+'receipt.json'))['sha256']=='53e9ff6f9d3e6613c454cfefc6b3115b2d972572187b9d225e2d949381ba697a'
assert identity(raw(FINAL,OWN+'manifest.json'))['sha256']=='8244f2c5a49f0a35f4e0247b0797e36c6b2187f473800f15b5231e503236833d'
source=json.loads(raw(FINAL,OWN+'source-map.json'))
assert len(source['sourcePaths'])==len(source['fingerprints'])==2202 and len(source['packagedPaths'])==622
assert len(set(source['sourcePaths']))==2202 and set(source['packagedPaths'])<=set(source['sourcePaths'])
for row in source['fingerprints']:
 p=row['path'];data=(ROOT/p).read_bytes();assert identity(data)=={k:row[k] for k in ('bytes','sha256','gitBlob')}
 assert ft[p]['blob']==row['gitBlob']
assert {r['path'] for r in source['fingerprints']}==set(source['sourcePaths'])
assert set(SIX)&set(source['packagedPaths'])=={'desktop/mouse-665-windows-gesture-smoke.cjs'}
assert git('status','--porcelain=v1','--untracked-files=all')==b'' and git('rev-parse','HEAD').decode().strip()==FINAL
map_fact=save('original-evidence-map.json',{'historical51':originals,'canonical17':retained,'authorManifest8':own_facts,'runtime6':deps})
report={'schema':1,'decision':'SCOPED_PRE_EXECUTION_APPROVE','reviewer':'/root/owner_fullscreen_restore','commit':FINAL,'tree':TREE,'codeCommit':CODE,'base':BASE,'recoveredPeer':FULLER,'canonicalPrefix':CANONICAL,'changedCode':file_facts,'otherBaseLeavesAndModesUnchanged':len(bt)-6,'addedDocs':len(added),'composition':{'fiveFilesExactFuller':True,'sharedTestOnlyTwoExactCanonicalDrawerInsertions':True,'preservedOwnerMethods':owner_methods,'fixture':identity(fixture.encode()),'method':identity(method.encode()),'unchangedReaderFunctions':unchanged,'canonical16AddedLinesExactInOrder':critical,'globalInput25To300Exact':True,'legacySuffixFloorFirstInputAndPostPrefixTimeGuardsRetained':True,'originalSuffixFloorCapTestExact':True,'verifyOnlyAddsMandatoryPartitionCall':True,'workflowOnlyAddsExisting614Argument':True,'fixture614ExactReviewedMacB0':True},'sourceClosure':{'sourcePaths':2202,'packagedPaths':622,'allCurrentFilesAndGitBlobsVerified':True,'onlyChangedPackagedPath':'desktop/mouse-665-windows-gesture-smoke.cjs'},'originalEvidence':{'historical':51,'retainedCanonical':17,'ownManifestMembers':8,'map':map_fact},'staticFindings':['The new four-case prefix covers actual page left/right and actual shell-control up/down; each keeps original live-document/native geometry ownership, one same-room request, continuing tail and quiet checks.','The complete partition binds every prefix calibration/post and every retained legacy suffix input by original position/value; no hidden additional input can satisfy the old suffix minimum.','No producer or reader frame/pixel/deadline/identity boundary was removed by this selective composition.'], 'reviewerTestsExecuted':False,'nativeAccepted':False,'sourceAccepted':False,'publicationAllowed':False,'limits':['Read-only Git/source/AST/evidence comparison only; no project suite, renderer, installed app or OS input was executed.','The 51 historical artifacts include pre-execution author/peer work, not new actual Windows execution.','The candidate still requires its combined portable and actual installed Windows gates.'],'reviewScript':identity(Path(__file__).read_bytes())}
fact=save('receipt.json',report)
print(json.dumps({'decision':report['decision'],'path':str(OUT/'receipt.json'),**fact,'originals':51,'canonicalOriginals':17,'unchangedReaderFunctions':len(unchanged),'codePaths':6},ensure_ascii=False))
