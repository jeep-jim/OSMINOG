#!/usr/bin/env python3
"""Fresh read-only review after reset; never reconstruct lost raw review bytes."""
import datetime,difflib,hashlib,json,re,subprocess
from pathlib import Path
R='/workspace/scratch/a374ff1d4465/mouse65'
C='407ff5abea85a1a9544a826eb5707040cee47a43'
B='49d34dc335bc04d874d3d031bee902fc16dd2f6d'
F='50358d88cbac5623b4aadbfeaa352188af5a270c'
M='0bbb1602733ae731701a6bdf855c0d8dece5fc68'
D='docs/desktop/evidence/mouse665-windows-close-lifetime/'
def git(*a):return subprocess.check_output(['git','-C',R,*a])
def blob(p,c=C):return git('show',c+':'+p)
def sha(b):return hashlib.sha256(b).hexdigest()
def obj(p):return json.loads(blob(D+p))
assert git('rev-parse',C+'^').decode().strip()==B
tree=git('rev-parse',C+'^{tree}').decode().strip()
assert tree=='b1f659f54d0f891677361c6a088fba73aa70d331'
git('merge-base','--is-ancestor',C,F)
code=['desktop/mouse-665-windows-fullscreen-smoke.cjs','desktop/mouse-room-tabs.test.cjs']
assert not git('diff','--name-only',C,F,'--','desktop','tools')
later_workflows=git('diff','--name-only',C,F,'--','.github').decode().splitlines()
assert later_workflows==['.github/workflows/mouse-windows-ui65.yml']
assert [p for p in git('diff','--name-only',B,C).decode().splitlines() if not p.startswith(D)]==code
old,new=blob(code[0],B),blob(code[0]);rebuilt=new
for a,b in [(b',target=browser.get(last.id),targetContents=target.view.webContents;',b',target=browser.get(last.id);'),(b'webContentsId:targetContents.id',b'webContentsId:target.view.webContents.id'),(b'&&targetContents.isDestroyed()',b'&&target.view.webContents.isDestroyed()')]:
 assert rebuilt.count(a)==1;rebuilt=rebuilt.replace(a,b,1)
assert rebuilt==old
old_test,new_test=blob(code[1],B),blob(code[1]);assert new_test.startswith(old_test)
mac_old,mac_new=blob(code[1],M+'^'),blob(code[1],M)
ops=[o for o in difflib.SequenceMatcher(None,mac_old.splitlines(keepends=True),mac_new.splitlines(keepends=True),autojunk=False).get_opcodes() if o[0]!='equal']
assert len(ops)==1 and ops[0][0]=='insert'
_,_,_,j1,j2=ops[0];added=b''.join(mac_new.splitlines(keepends=True)[j1:j2]).strip(b'\n')
expected=b'\n'+added.replace(b'installed drawer close retains',b'installed Windows drawer close retains').replace(b"'mouse-665-fullscreen-smoke.cjs'",b"'mouse-665-windows-fullscreen-smoke.cjs'")+b'\n'
assert new_test[len(old_test):]==expected and len(expected.splitlines())==24
assert blob(D+'ported-test-block.cjs')==expected.lstrip(b'\n')
assert blob(D+'mac-origin-receipt.json')==blob('docs/desktop/evidence/mouse665-source19-owner-close/receipt.json',M)
manifest=obj('manifest.json')
for row in manifest:
 data=blob(D+row['path']);assert len(data)==row['size'] and sha(data)==row['sha256']
assert len(manifest)==9 and set(git('ls-tree','-r','--name-only',C,'--',D).decode().splitlines())=={D+r['path'] for r in manifest}|{D+'manifest.json'}
source=obj('source-after.json');assert len(source)==2202
queries=[f'{c}:{p}' for p in source for c in [B,C]]
raw=subprocess.check_output(['git','-C',R,'cat-file','--batch'],input=('\n'.join(queries)+'\n').encode());pos=0;values=[]
for _ in queries:
 end=raw.index(b'\n',pos);h=raw[pos:end].split();assert h[1]==b'blob';n=int(h[2]);values.append(raw[end+1:end+1+n]);pos=end+n+2
assert pos==len(raw)
changed=[]
for i,(p,row) in enumerate(source.items()):
 before,after=values[2*i:2*i+2];assert len(after)==row['bytes'] and sha(after)==row['sha256']
 if before!=after:changed.append(p)
assert changed==code
logs={}
for name,passes,fails in [('original-negative',0,1),('fixed-positive',1,0)]:
 data=blob(D+name+'.log');meta=obj(name+'.json');assert sha(data)==meta['logSHA256']
 counts={k:int(v) for k,v in re.findall(r'^\s*ℹ (tests|pass|fail|skipped|todo|cancelled) (\d+)\s*$',data.decode(),re.M)}
 assert counts=={'tests':1,'pass':passes,'fail':fails,'cancelled':0,'skipped':0,'todo':0}
 if name=='original-negative':assert b"Cannot read properties of undefined (reading 'isDestroyed')" in data
 logs[name]={'bytes':len(data),'sha256':sha(data),'counts':counts,'exitCode':meta['exitCode']}
receipt={
 'schema':1,'reviewedAtUTC':datetime.datetime.now(datetime.timezone.utc).isoformat(),'verdict':'SCOPED_APPROVE',
 'scope':'New read-only immutable review after executor reset; no suite/native execution',
 'commit':C,'tree':tree,'parent':B,'preservedByLaterCommit':F,'laterDesktopAndToolsBytesUnchanged':True,'laterWorkflowChange':{'path':later_workflows[0],'scope':'separate existing default-extension backend test additions; not part of lifetime patch','gitDiffSHA256':sha(git('diff',C,F,'--',later_workflows[0]))},'macOrigin':M,
 'priorReview':{'originalReceiptSHA256':'ce72cca8ceebbc64c71cfe8e20be2cf2bfa4e196c1546fbd30d0260f65ab0ad1','originalVerdictKnown':'SCOPED_APPROVE','lostOriginalReceiptRecovered':False,'thisReceiptIsFreshExecution':True},
 'producer':{'onlyThreeSubstitutions':True,'reverseReconstructsParentBytes':True,'retainsOriginalWebContentsBeforeSameNativeClick':True,'stillRequiresBothMapRemovalAndRetainedObjectDestroyed':True},
 'test':{'oldPrefixByteExact':True,'newTestBodyExactMacExceptWindowsFilenameAndTitle':True,'separatorBlankLineMovedForAppend':True,'fiveLifetimeModes':True,'usesActualProductionCloseDestroyMethods':True,'noMacHelperDependency':True},
 'source':{'count':2202,'allAfterHashesMatchedImmutableGit':True,'other2200BeforeAfterBytesEqual':True,'changedCodePaths':code,'sourceMapSHA256':sha(blob(D+'source-after.json')),'packagedCountRecordedInImmutableAuthorReceipt':622,'packagingMetadataUnchanged':True,'changedPackagedHelper':code[0]},
 'evidence':{'nineManifestEntriesAllMatched':True,'recursiveSetComplete':True,'manifestSHA256':sha(blob(D+'manifest.json')),'authorReceiptSHA256':sha(blob(D+'receipt.json')),'macOriginReceiptByteExact':True,'retainedLogsRecounted':logs},
 'limits':['Actual Windows execution remains pending.','Original Mac native failure and portable Windows reproduction are distinct.','No new native input, geometry, pixel, identity, deadline, reader, product, workflow, activation or publish changes.','No old erased raw log or receipt was fabricated.']}
p=Path(__file__).with_name('receipt.json');p.write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p.read_bytes()),'verdict':receipt['verdict']},indent=2))
