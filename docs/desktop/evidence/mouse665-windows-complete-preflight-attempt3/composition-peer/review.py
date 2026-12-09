"""Read-only composition review; no suites, renderer, browser or native input."""
import fnmatch, hashlib, json, os, re, subprocess
from pathlib import Path
import yaml
ROOT=Path('/mouse65-artifacts/windows65-final');OUT=Path(__file__).resolve().parent
BASE='73ecf5d1a6d61be4b9db24b8ee6463084bc28de2';PREVIOUS='e506581b040346f1984347676adb61b12e59f2d6';CODE='19b725167a2d2fa705bf5ad8f92193b96baab396';HEAD='9b9c1087a3c90a0a7d6b7bc534664ff3ac3729da';TREE='95102b156d222ad5f110e683ef644b64ad6e8eb8'
NATIVE='6d3efa8548899dfe5b95767ff17ace7a3fd3fd8a';DRAWER='267a38738ebc74df480c5495b8a43f70407fbbc0';VM='b702ac38267be3aebdd7e89dfb535d084c921b6a'
PREFIX='docs/desktop/evidence/mouse665-windows-final-integration/'
def git(*a):return subprocess.check_output(['git',*a],cwd=ROOT)
def raw(rev,path):return git('show',rev+':'+path)
def fact(data):return {'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'gitBlob':hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()}
def tree(rev):
 out={}
 for line in git('ls-tree','-rz',rev).split(b'\0'):
  if line:
   meta,p=line.split(b'\t',1);mode,kind,blob=meta.decode().split();assert kind=='blob';out[p.decode()]={'mode':mode,'blob':blob}
 return out
def write(name,value):
 p=OUT/name
 with p.open('x') as f:json.dump(value,f,ensure_ascii=False,indent=2);f.write('\n')
 return fact(p.read_bytes())
assert git('rev-parse','HEAD').decode().strip()==HEAD and git('rev-parse',HEAD+'^{tree}').decode().strip()==TREE
assert git('rev-list','--parents','-n','1',HEAD).decode().split()==[HEAD,CODE]
bt,pt,ct,ft=map(tree,(BASE,PREVIOUS,CODE,HEAD));vm_path='tools/test_mouse665_windows_native_contracts.py'
assert [p for p in bt if pt.get(p)!=bt[p] and not p.startswith('docs/')]==[vm_path]
assert raw(HEAD,vm_path)==raw(PREVIOUS,vm_path)==raw(VM,vm_path)
authored={};author_counts=[]
for rev,expected in [(NATIVE,66),(DRAWER,32)]:
 at=tree(rev);paths=git('diff','--name-only',BASE,rev).decode().splitlines();assert len(paths)==expected
 for p in paths:
  assert p not in authored and at[p]==ct[p]==ft[p];authored[p]={'author':rev,**fact(raw(HEAD,p))}
 author_counts.append({'commit':rev,'paths':len(paths)})
assert len(authored)==98
assert not(set(pt)-set(ct)) and all(ct[p]==v for p,v in pt.items() if p not in authored)
assert set(ct)-set(pt)=={p for p in authored if p not in pt}
changed_code=sorted(p for p in pt if pt[p]!=ct[p]);assert len(changed_code)==9 and all(p in authored for p in changed_code)
assert all(ct[p]==ft[p] for p in ct)
new_docs=sorted(set(ft)-set(ct));assert len(new_docs)==10 and all(p.startswith(PREFIX) for p in new_docs)
root_receipt=json.loads(raw(HEAD,PREFIX+'receipt.json'));closure=json.loads(raw(HEAD,PREFIX+'source-closure.json'))
assert fact(raw(HEAD,PREFIX+'receipt.json'))['sha256']=='fb6c3389a18e77a95abc4125fd9bd362d491d7a92b664b41f5817797bfa4b66e'
assert fact(raw(HEAD,PREFIX+'source-closure.json'))=={'bytes':713672,'sha256':'92cec713989dd634edc30ec2c2d497b9382cec0d6098497b92de763e5c79bd65','gitBlob':root_receipt['sourceClosure']['gitBlob']}
assert closure['headBeforeDocs']==CODE and closure['sourceCount']==2202 and closure['packagedCount']==622 and closure['rendererCount']==309
assert root_receipt['source']==CODE and root_receipt['previous']==PREVIOUS
source_prefixes=('desktop/','tools/','shared/','services/mouse-identity/')
source_exact={'infra/mouse-services/public-probe.py','infra/mouse-services/test_public_probe65.py','.github/workflows/mouse-windows-ui65.yml','docs/desktop/evidence/mouse665-source15-owner-header/mouse665-fullscreen.json'}
source_names=sorted(p for p in bt if p.startswith(source_prefixes) or p in source_exact)
assert len(source_names)==2202 and source_names==sorted(closure['source'])==sorted(p for p in ft if p.startswith(source_prefixes) or p in source_exact)
for p,row in closure['source'].items():
 data=(ROOT/p).read_bytes();assert fact(data)=={k:row[k] for k in ('bytes','sha256','gitBlob')}
 assert row['mode']==ft[p]['mode'] and row['gitBlob']==ft[p]['blob'] and type(row['packaged']) is bool and type(row['changedSince73']) is bool
 assert row['changedSince73']==(ft[p]!=bt[p])
# Require only inert metadata/source-identity exports. Neither module's run entry executes.
observed=json.loads(subprocess.check_output(['node','-e',"process.stdout.write(JSON.stringify({patterns:require('./desktop/mouse665-windows-build.cjs').files,renderer:require('./tools/mouse665-windows-renderer.cjs').sourceFiles()}))"],cwd=ROOT))
assert observed['renderer']==closure['renderer'] and len(observed['renderer'])==309
patterns=observed['patterns']
def matches(name,pattern):return fnmatch.fnmatchcase(name,pattern) or '/**/' in pattern and fnmatch.fnmatchcase(name,pattern.replace('/**/','/'))
packaged=[]
for p in source_names:
 if not p.startswith('desktop/'):continue
 n=p.removeprefix('desktop/')
 if n in ('package.json','page-pointer-preload.cjs') or n.endswith('.node'):continue
 if any(matches(n,x) for x in patterns if not x.startswith('!')) and not any(matches(n,x[1:]) for x in patterns if x.startswith('!')):packaged.append(p)
assert len(packaged)==622 and packaged==[p for p in source_names if closure['source'][p]['packaged']]
assert closure['changedCodeSince73']==sorted(changed_code+[vm_path])
assert closure['changedPackageSince73']==[p for p in packaged if ft[p]!=bt[p]]==['desktop/mouse-665-windows-gesture-smoke.cjs']
peers=[]
assert len(root_receipt['independentPeerFiles'])==7
for row in root_receipt['independentPeerFiles']:
 p=PREFIX+row['path'];data=raw(HEAD,p);assert data==Path(row['original']).read_bytes() and fact(data)=={k:row[k] for k in ('bytes','sha256','gitBlob')};peers.append({'path':p,**fact(data)})
assert fact(raw(HEAD,PREFIX+'freeze-integration.py'))==root_receipt['script']
workflow='.github/workflows/mouse-windows-ui65.yml';wf=raw(HEAD,workflow);assert wf==raw(NATIVE,workflow)
assert wf.replace(b'node --test mouse-613.test.cjs mouse-614.test.cjs ',b'node --test mouse-613.test.cjs ',1)==raw(BASE,workflow)
job=yaml.safe_load(wf)['jobs']['ui-contracts'];steps=[s for s in job['steps'] if 'run' in s and ('--test ' in s['run'] or '-m unittest ' in s['run'])]
assert len(steps)==1 and steps[0]['working-directory']=='desktop';script=steps[0]['run'];commands=[s for s in script.splitlines() if '--test ' in s or '-m unittest ' in s]
assert len(commands)==6
critical=['desktop/mouse-665-windows-fullscreen-smoke.cjs','tools/mouse665-windows-fullscreen-evidence.py','tools/mouse665-windows-renderer-evidence.py','tools/mouse665-windows-renderer.cjs','desktop/mouse/room-tabs.css','tools/test_mouse665_windows_owner_foundation.py']
assert all(raw(HEAD,p)==raw(BASE,p) for p in critical)
status=git('status','--porcelain=v1','--untracked-files=all').decode();link=ROOT/'desktop/node_modules'
assert git('status','--porcelain=v1','--untracked-files=no')==b''
assert status in ('','?? desktop/node_modules\n')
dependency={'present':link.is_symlink(),'reviewerChanged':False}
if status:
 assert link.is_symlink() and os.readlink(link)=='/workspace/scratch/14a9143b77c0/OSMINOG/desktop/node_modules'
 dependency.update(path=str(link),target=os.readlink(link),status='Root-owned borrowed dependency link retained for the running portable gate; full worktree is not claimed clean.')
assert git('rev-parse','HEAD').decode().strip()==HEAD
map_fact=write('composition-map.json',{'authored98Paths':authored,'preservedPeer7Files':peers,'criticalUnchanged':[{'path':p,**fact(raw(HEAD,p))} for p in critical]})
receipt={'schema':1,'decision':'SCOPED_COMPOSITION_APPROVE','reviewer':'/root/owner_fullscreen_restore','commit':HEAD,'tree':TREE,'codeIntegration':CODE,'previous':PREVIOUS,'baseline':BASE,'authors':author_counts,'exactAuthoredPaths':98,'exactCodePaths':changed_code,'allOtherPreviousGitLeavesAndModesUnchanged':True,'previousLeavesRetained':len(pt),'vmFixture':{'author':VM,'path':vm_path,**fact(raw(HEAD,vm_path)),'exactB702AndE506':True},'docsOnlyFinalFiles':10,'sourceClosure':{'sourceCount':2202,'packagedCount':622,'rendererCount':309,'allSourceCurrentGitBlobsVerified':True,'readonlyMetadataAndRendererIdentityCollectorsMatched':True,'changedSince73':closure['changedCodeSince73'],'changedPackagedSince73':closure['changedPackageSince73'],'rootMap':fact(raw(HEAD,PREFIX+'source-closure.json'))},'workflow':{'path':workflow,**fact(wf),'portableJob':'ui-contracts','portableBlocks':1,'portableCommands':6,'script':fact(script.encode()),'onlyExisting614ArgumentAdded':True,'nativeJobCommandNotCountedAsPortable':True},'originalEvidence':{'allAuthoredFilesExact':True,'allPreviousFilesPreserved':True,'historical51AndCanonical17RemainBoundByPriorPeer':True,'sevenPeerOriginalsExact':True,'map':map_fact},'untrackedDependency':dependency,'trackedWorktreeClean':True,'reviewerTestsExecuted':False,'readonlyCollectorsExecuted':True,'nativeAccepted':False,'sourceAccepted':False,'publicationAllowed':False,'limits':['No test suites, renderer run, browser, native app or OS input were executed by this reviewer.','The separate third portable attempt is owned by Glass; this composition receipt does not accept its outcome.','Actual Windows and accepted Mac ancestry/publication gates remain pending.'],'reviewScript':fact(Path(__file__).read_bytes())}
r=write('receipt.json',receipt);print(json.dumps({'decision':receipt['decision'],'path':str(OUT/'receipt.json'),**r,'authoredPaths':98,'sourceCount':2202,'packagedCount':622,'rendererCount':309},ensure_ascii=False))
