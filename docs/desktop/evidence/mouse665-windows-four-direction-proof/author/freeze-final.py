from pathlib import Path
import datetime,hashlib,json,os,subprocess

root=Path('/tmp/mouse65-windows-four-direction-proof')
proof=Path('/workspace/scratch/45f4a6378df3/mouse65-windows-four-direction-plan')
env={**os.environ,'GIT_OPTIONAL_LOCKS':'0'}
def git(*args): return subprocess.check_output(['git',*args],cwd=root,env=env)
def pin(data): return {'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'gitBlob':hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()}
def tree(commit):
    result={}
    for raw in git('ls-tree','-rz',commit).split(b'\0'):
        if not raw: continue
        meta,path=raw.split(b'\t',1); mode,kind,oid=meta.decode().split(); result[path.decode()]={'mode':mode,'kind':kind,'oid':oid}
    return result
base='e2dd2982c661eca9ef7b356be68dd6dca47c57c7'
head='5094b48dfa24f07a596105836c981d03b1fd102a'
adoption='d36cef7a1afe2d0beecb288d60b40e8408863d70'
canonical='c270bf3543abe9863277e0d9625c29d5b7b82cf3'
intermediate='66b5658d05a7cfccde745b5caef1beeae628274f'
assert git('rev-parse','HEAD').decode().strip()==head and not git('status','--porcelain')
assert git('show','-s','--format=%P',head).decode().strip()==adoption
preparation=json.loads((proof/'final-code/preparation.json').read_text()); paths=[row['path'] for row in preparation['files']]
old,current=tree(base),tree(head); modified=sorted(p for p in old if current.get(p)!=old[p]); added=sorted(set(current)-set(old))
assert modified==sorted(paths) and all(p.startswith('docs/desktop/evidence/mouse665-windows-single-grid-prefix/') for p in added) and len(added)==17
assert not set(old)-set(current)
files=[]
for row in preparation['files']:
    path=row['path']; data=git('show',head+':'+path)
    assert data==(root/path).read_bytes() and pin(data)['sha256']==row['sha256'] and len(data)==row['bytes']
    files.append({**row,'mode':current[path]['mode'],'immediatePreimage':pin(git('show',adoption+':'+path))})
canonical_originals=[]
for path in added:
    data=git('show',head+':'+path); assert data==git('show',canonical+':'+path)
    canonical_originals.append({'path':path,**pin(data)})
canonical_receipt=proof/'canonical-prefix/peer-originals/receipt-c270-approved.json'
receipt=json.loads(canonical_receipt.read_text()); assert receipt['head']==canonical and receipt['decision']=='APPROVE_SCOPED_WINDOWS_PROOF_INTEGRATION_NATIVE_PENDING'
assert pin(canonical_receipt.read_bytes())['sha256']=='95cca5560c1185ec7756970d789c7e5e5d98305d968d068f34ff33d1ad1fc878'
patch=git('diff','--binary',base,head,'--',*paths); patch_path=proof/'final-code/all-four-code.patch'; patch_path.write_bytes(patch)
manifest={'schema':'mouse65-windows-four-direction-code-freeze/v1','observedAtUTC':datetime.datetime.now(datetime.timezone.utc).isoformat(),
 'ownRepo':str(root),'codeCommit':head,'tree':git('rev-parse',head+'^{tree}').decode().strip(),'soleParent':adoption,'base':base,
 'lineage':[{'role':'producer/Node intermediate','commit':intermediate},{'role':'exact canonical2+17 adoption','commit':adoption,'source':canonical},{'role':'four-case paired reader/controls','commit':head}],
 'closedDeltaFromBase':{'modifiedCode':4,'addedCanonicalOriginals':17,'deleted':0,'unchangedBaseLeavesAndModes':len(old)-4,'baseLeaves':len(old),'candidateLeaves':len(current)},
 'finalCodeFiles':files,'finalCodeBytes':sum(row['bytes'] for row in files),'canonicalOriginals':canonical_originals,
 'codePatch':{'path':str(patch_path),**pin(patch)},'preparation':{'path':str(proof/'final-code/preparation.json'),**pin((proof/'final-code/preparation.json').read_bytes())},
 'canonicalPeer':{'path':str(canonical_receipt),**pin(canonical_receipt.read_bytes()),'decision':receipt['decision']},
 'intermediatePeer':{'path':'/workspace/scratch/45f4a6378df3/mouse65-four-direction-intermediate-peer/peer-report.json',**pin(Path('/workspace/scratch/45f4a6378df3/mouse65-four-direction-intermediate-peer/peer-report.json').read_bytes())},
 'contract':{'cases':['page left','page right','control up','control down'],'requestDirections':['left','right','right','left'],'surfaces':['page','page','control','control'],'inputAxes':['x','x','y','y'],
 'controlSelector':'#desktops-button','pageSelector':'#gesture-pad','inputPrefixBegins':0,'requestPrefixBegins':0,'firstLegacyInput':'pageGesture.calibrationInput','originalLegacyMinimum':25,'globalInputMaximum':300,'fixtureDeadlineMs':240000,'quietMs':280,'physicalReleaseObserved':False,
 'completeInputPartitionMandatoryInActualVerify':True,'nativeCaptureFilesUnchanged':True,'retainsAllEightFixturePagesAndOriginalNativeMap':True},
 'newControls':{'nodeAdditions':3,'pythonAdditions':2,'projectTestsExecuted':False,'executionPolicy':'Run with the final combined six-command gate only after frozen independent peer and parent GO'},
 'validation':{'nodeSyntaxOnly':'intermediate-two/syntax-only.json','pythonASTOnly':'final-code/preparation-tool-result.json','projectCodeImportedByAuthorChecks':False,'sourceAccepted':False,'nativeAccepted':False,'publicationAllowed':False},
 'peerStatus':'Final four-case independent review pending; canonical2 and producer/Node intermediate scoped approvals are separately preserved',
 'limits':['The modeled Python partition is not a Nora/PNG/full-native verifier fixture.','The exact generic input cap remains25..300; the canonical25-row floor still belongs to the original suffix.','No physical contact, finger release, AppKit phase or unchanged physical contact-point claim.','No tests, native app, source branch, CI or publication activation in this author task.']}
out=proof/'final-code/manifest.json'; out.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'manifest':{'path':str(out),**pin(out.read_bytes())},'codeCommit':head,'tree':manifest['tree'],'delta':manifest['closedDeltaFromBase'],'codeBytes':manifest['finalCodeBytes'],'testsExecuted':False},indent=2))
