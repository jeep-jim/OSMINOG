#!/usr/bin/env python3
"""Frozen popup-return byte/closure review. No test suites or OS input."""
import ast,datetime,gzip,hashlib,json,re,subprocess
from pathlib import Path
R='/workspace/scratch/a374ff1d4465/mouse65'
C='214208843810124f664b561e8699d41b6f77e5f2'
B='4d664d3677bb49662e9d2eeecb906164f7aa5b69'
P='853b341ec533fa38c1fa3027869d51ccbb859e37'
D='docs/desktop/evidence/mouse665-source19-popup-return/'
FRAG=Path('/workspace/scratch/a374ff1d4465/source20-popup-recovery-fragments')
def git(*args):return subprocess.check_output(['git','-C',R,*args])
def blob(path,commit=C):return git('show',commit+':'+path)
def sha(data):return hashlib.sha256(data).hexdigest()
def git_blob(data):return hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
def obj(name):return json.loads(blob(D+name))
def batch(queries):
 data=subprocess.check_output(['git','-C',R,'cat-file','--batch'],input=('\n'.join(queries)+'\n').encode());pos=0;out=[]
 for _ in queries:
  end=data.index(b'\n',pos);h=data[pos:end].split();assert h[1]==b'blob';n=int(h[2]);out.append(data[end+1:end+n+1]);pos=end+n+2
 assert pos==len(data);return out
def row(path,data):return {'path':path,'bytes':len(data),'sha256':sha(data),'gitBlob':git_blob(data)}

tree=git('rev-parse',C+'^{tree}').decode().strip()
assert tree=='f3ee676171eb7d090752c6e8af54bfc38647a045'
git('merge-base','--is-ancestor',B,C)
author=obj('receipt.json')
assert len(blob(D+'receipt.json'))==4562 and sha(blob(D+'receipt.json'))=='67afb4f5ff7750935a873023592eefef4ec7cc019cbed3044ca1f9990062a0d1'
for item in author['files']:
 data=blob(D+item['path']);assert len(data)==item['bytes'] and sha(data)==item['sha256']
docs=git('ls-tree','-r','--name-only',C,'--',D).decode().splitlines()
assert len(docs)==18 and set(docs)=={D+x['path'] for x in author['files']}|{D+'receipt.json'}
sc=obj('source-check.json');code=[r['path'] for r in sc['changedCodePaths']]
assert len(code)==5 and set(git('diff','--name-only',B,C).decode().splitlines())==set(code+docs)
for r in sc['changedCodePaths']:
 for key,commit in [('before',B),('after',C)]:
  data=blob(r['path'],commit);e=r[key]
  assert len(data)==e['bytes'] and sha(data)==e['sha256'] and git_blob(data)==e['gitBlob']
 assert r['ownedSourceBound'] is True
assert sum(r['packagedRuntimeBound'] for r in sc['changedCodePaths'])==2

helper_path='desktop/mouse-665-extensions-smoke.cjs';new=blob(helper_path).decode();old=blob(helper_path,B).decode()
begin=new.index('function popupReturnHandleReadback(');end=new.index('module.exports=async function extensions64(ctx)',begin)
assert new[begin:end].strip()==(FRAG/'extensions-new-helpers.cjs.txt').read_text().strip()
rebuilt=new[:begin]+new[end:]
call="  google.popup.closeInput=await returnFromOwnedGooglePopup({win,browser,popup:googlePopup,google,native:require('./mouse-native-menu.node'),js,until:fixture.until,ledger:facts.nativeInputs,save,source:facts.source});\n  output.inputs.push(google.popup.closeInput);await save();"
assert rebuilt.count(call)==1
rebuilt=rebuilt.replace(call,"  google.popup.closeInput=await input('#mouse-extensions-button');await until(modalOpen,'ordinary manager click returns from Google popup');")
rebuilt=rebuilt.replace(',googlePopupReadback,popupReturnHandleReadback,returnFromOwnedGooglePopup};',',googlePopupReadback};')
assert rebuilt==old
account='desktop/mouse-645-account-smoke.cjs';new=blob(account).decode();old=blob(account,B).decode()
new=new.replace('platform = process.platform, absoluteDeadline}) {','platform = process.platform}) {',1)
extra="  // The installed65 popup-return sequence owns one earlier 12-second deadline.\n  // Its ordinary manager click may shorten this budget, never renew or extend it.\n  if (absoluteDeadline !== undefined) assert.ok(Number.isSafeInteger(absoluteDeadline) && absoluteDeadline > now()\n    && absoluteDeadline <= now() + 12000, 'Native click enclosing deadline must be current and bounded');\n"
assert new.count(extra)==1;new=new.replace(extra,'',1)
new=new.replace("  const mac = platform === 'darwin', deadline = Math.min(row.at + 12000, absoluteDeadline ?? Infinity);\n  if (absoluteDeadline !== undefined) row.absoluteDeadline = absoluteDeadline;\n","  const mac = platform === 'darwin', deadline = row.at + 12000;\n",1)
assert new==old
node='desktop/mouse-extensions-ui.test.cjs';assert blob(node).startswith(blob(node,B))
reader='tools/mouse665-controls-evidence.py';new=blob(reader).decode();old=blob(reader,B).decode()
start=new.index('def verify_google_popup_activation(');stop=new.index('def verify_default_google(',start)
assert new[start:stop].strip()==(FRAG/'reader-addition.py.txt').read_text().strip()
rebuilt=new[:start]+new[stop:]
assert rebuilt.count('    verify_google_popup_activation(popup, parent)\n')==1
rebuilt=rebuilt.replace('    verify_google_popup_activation(popup, parent)\n','',1)
assert rebuilt==old
pytests='tools/test_mouse665_controls_evidence.py'
def methods(data):
 out={}
 for cls in ast.parse(data).body:
  if isinstance(cls,ast.ClassDef):
   for n in cls.body:
    if isinstance(n,ast.FunctionDef) and n.name.startswith('test_'):out[cls.name+'.'+n.name]=ast.dump(n,include_attributes=False)
 return out
old_methods=methods(blob(pytests,B));new_methods=methods(blob(pytests))
assert len(old_methods)==20 and all(new_methods[k]==v for k,v in old_methods.items())

bindings=obj('original-source-bindings.json');assert bindings['counts']=={'source':509,'packaged':226} and len(bindings['files'])==735
source_bytes=batch([B+':'+r['sourcePath'] for r in bindings['files']])
for r,data in zip(bindings['files'],source_bytes):
 assert len(data)==r['bytes'] and sha(data)==r['sha256'] and git_blob(data)==r['gitBlob']
facts=obj('original-source19-facts.json');originals={}
for r in facts['originalObjects']:
 assert r['commit']==P
 data=blob(r['path'],P);assert len(data)==r['storedBytes'] and sha(data)==r['storedSHA256']
 raw=gzip.decompress(data) if r['path'].endswith('.gz') else data
 assert len(raw)==r['uncompressedBytes'] and sha(raw)==r['uncompressedSHA256']
 originals[r['path']]=json.loads(raw)
control=next(v for k,v in originals.items() if k.endswith('/tools64-controls.json.gz'))
notebook=next(v for k,v in originals.items() if k.endswith('/notebook-write.json.gz'))
assert control['source']==notebook['source']=={'sha':B,'runId':'48077834775','attempt':'1'}
assert control['passed'] is False and notebook['passed'] is False
failed=control['nativeInputs'][-1];assert failed['selector']=='#mouse-extensions-button' and failed['posted'] is False and not failed['events']
assert 'observedAt' not in failed and 'activation' not in control['extensions64']['defaultGoogle']['popup']
for stage in ['beforeNative','afterNative']:
 value=failed['delivery'][stage];assert value['windowFocused'] is False and value['webContentsFocused'] is False
 assert value['native']['keyWindow'] is False and value['native']['keyWindowNumber']==263
early=next(v for k,v in originals.items() if '/early-notebook/members.json' in k)
full=next(v for k,v in originals.items() if '/full-native/members.json' in k)
def member_map(v):
 if isinstance(v,dict):v=v.get('members',v.get('files'))
 return {r.get('name',r.get('path')):r for r in v}
em,fm=member_map(early),member_map(full);mapping=obj('original-early-full-binding.json')
assert len(em)==mapping['count']==len(mapping['members'])==92
for r in mapping['members']:
 a,b=em[r['early']],fm[r['full']]
 assert a.get('size',a.get('bytes'))==b.get('size',b.get('bytes'))==r['size']
 assert a['sha256']==b['sha256']==r['sha256']

node_log=blob(D+'recovered-focused-node.log');counts={k:int(v) for k,v in re.findall(r'^\s*ℹ (tests|pass|fail|skipped|todo|cancelled) (\d+)\s*$',node_log.decode(),re.M)}
assert counts=={'tests':6,'pass':6,'fail':0,'cancelled':0,'skipped':0,'todo':0}
py_log=blob(D+'recovered-focused-reader.log').decode()
assert len(re.findall(r'^test_\w+ .* \.\.\. ok$',py_log,re.M))==3 and re.search(r'\bRan 3 tests in ',py_log) and py_log.rstrip().endswith('OK')
negative=obj('geometry-negative-reconstructed.json');positive=obj('geometry-fixed-reconstructed.json')
assert negative['nativeExecuted'] is False and positive['nativeExecuted'] is False
assert negative['clickCount']==1 and positive['clickCount']==0 and negative['failure'] and positive['failure']
bridge=obj('actual-helper-portable-output.json');bridge_result=obj('producer-reader-result.json')
assert bridge['portableFixtureOnly'] is True and bridge['nativeExecuted'] is False and bridge_result['nativeExecuted'] is False
assert bridge['popup']['activation']['passed'] is True and len([p for p in bridge['posts'] if p['kind']=='click'])==2
assert bridge_result['originalSource19Refused']=='Mouse65 controls: Google popup ordinary native activation evidence missing'
recovery=obj('recovery.json')
assert recovery['claimedOldWipByteEquality'] is False and recovery['priorFinalPythonRedirectLogRecovered'] is False and recovery['priorFinalNodeRedirectLogRecovered'] is False
receipt={
 'schema':1,'reviewedAtUTC':datetime.datetime.now(datetime.timezone.utc).isoformat(),'verdict':'SCOPED_APPROVE',
 'scope':'Read-only frozen reconstructed Mac popup-return source/identity/closure review; no test-suite, native or OS-input execution',
 'commit':C,'tree':tree,'base':B,'authorReceiptSHA256':sha(blob(D+'receipt.json')),
 'codeFiles':[row(p,blob(p)) for p in code],
 'source':{'onlyFiveExistingCodePathsChanged':True,'newRuntimeFiles':0,'packagedRuntimeBound':2,'sourceOnlyPaths':3,'original509SourceAnd226PackageBindingsAllMatchedGit':True,'nativeAddonProductWorkflowAndMetadataUnchanged':True,'remainingHelperSourceExactlyReconstructed':True,'optionalDeadlineHunksOnlyInGenericHelper':True,'oldNodeTestFileExactPrefix':True,'twentyOriginalPythonTestMethodASTsIdentical':True,'oldReaderBytesExactExceptOneAddedFunctionAndMandatoryCall':True,'helperAndReaderMatchPeerRecoveredReviewedFragments':True},
 'inputContract':{'inertExistingParentHandleOnly':True,'ownChildSessionURLProcessAndCurrentNativeHitRequired':True,'freshNativeGeometryAfterLastDOMAwaitBeforeActivationClick':True,'singleActualCGEventActivationIntent':True,'activationClaimsTrustedDOM':False,'fourActualFocusBlurCloseDestroyObservationsRequired':True,'originalTrustedManagerClickStillRequired':True,'oneOriginalDeadlineMs':12000,'defaultGenericCallersPreserved':True,'noProgrammaticFocusEscapeOrNativeAddonChange':True},
 'evidence':{'all17ManifestMembersAndComplete18FileSetVerified':True,'manifestBytes':sum(r['bytes'] for r in author['files']),'eightImmutableOriginalObjectsStoredAndUncompressedHashesVerified':True,'originalPreservationCommit':P,'original92EarlyFullMemberMapEqual':True,'originalSource19RetainsFailureAndNoPostedManagerClick':True,'nodeLog':{'counts':counts,'sha256':sha(node_log)},'pythonLog':{'methods':3,'result':'OK','sha256':sha(py_log.encode())},'geometryControl':{'reconstructedOldOrderClicks':1,'fixedOrderClicks':0,'nativeExecuted':False},'portableHelperReaderBridgeReadAndHashedNotRerun':True},
 'reviewFindingsResolved':['Pre-freeze native state before awaited DOM read could admit stale-screen activation; final state read moved after that await, reconstructed negative1 click vs fixed0.','Pre-freeze new reader lacked scoped exact; final defines it locally and uses finite numeric comparison for derived half coordinates.'],
 'recovery':{'lostOriginalWipByteIdentityNotClaimed':True,'lostOriginalLogsNotFabricated':True,'newFocusedLogsExplicitlyFresh':True,'peerEarlierNodeFragmentWasExplicitlyPreFinal':True},
 'limits':['Actual installed macOS execution remains pending.','Original Source19 continues to fail; no passed/completed values inserted into its original report.','Portable EventEmitter/native fixtures and helper-reader output are not native acceptance.','No original log restored by invention, no suites repeated by reviewer, no remote ref/source activation/publication.']}
p=Path(__file__).with_name('receipt.json');p.write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'verdict':receipt['verdict'],'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p.read_bytes())},indent=2))
