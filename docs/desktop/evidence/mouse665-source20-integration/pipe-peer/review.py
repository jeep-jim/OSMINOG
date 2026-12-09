#!/usr/bin/env python3
"""Read immutable Git bytes and retained originals; does not run test suites."""
import hashlib, json, re, subprocess
from pathlib import Path, PurePosixPath

REPO='/workspace/scratch/a374ff1d4465/mouse65'
BASE='4d664d3677bb49662e9d2eeecb906164f7aa5b69'
COMMIT='0b6348ee0a91de4ae506f12bac85b1c04a14aafd'
DOC='docs/desktop/evidence/mouse665-source20-pipe-inode/'
OUT=Path(__file__).parent
def git(*args): return subprocess.check_output(['git','-C',REPO,*args])
def blob(path, commit=COMMIT): return git('show',commit+':'+path)
def digest(data): return hashlib.sha256(data).hexdigest()
def obj(path): return json.loads(blob(DOC+path))
def file_row(path,data): return {'path':path,'bytes':len(data),'sha256':digest(data)}

tree=git('rev-parse',COMMIT+'^{tree}').decode().strip()
assert tree=='c0c892371c97cf3cdfad6c04d17dbb195c571816'
assert git('rev-parse',COMMIT+'^').decode().strip()=='5faf559d8ef78209dfba2ef073a30d388126c9d9'
assert git('rev-parse',COMMIT+'^^').decode().strip()==BASE
manifest=obj('manifest.json'); checked=[]
for row in manifest:
 p=PurePosixPath(row['path']); assert not p.is_absolute() and '..' not in p.parts
 data=blob(DOC+row['path']); assert len(data)==row['size'] and digest(data)==row['sha256']
 checked.append(file_row(row['path'],data))
paths=git('ls-tree','-r','--name-only',COMMIT,'--',DOC).decode().splitlines()
assert set(paths)=={DOC+r['path'] for r in manifest}|{DOC+'manifest.json'}
assert len(manifest)==24 and sum(r['size'] for r in manifest)==594027
assert digest(blob(DOC+'manifest.json'))=='309164225041fefb6b970be57e9b8e33ac4be7e6929145292eab7ffcea45600a'
assert digest(blob(DOC+'receipt.json'))=='767d48f7c56146a3e025e8b04efe0ba530dc9da64f147f4c12cc1782300f9aff'

primary=[]
for row in obj('primary/manifest.json'):
 data=blob(DOC+'primary/'+row['file'])
 assert len(data)==row['size'] and digest(data)==row['sha256']
 actual=hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
 assert actual==row['gitBlob']
 assert row['repository']=='nodejs/node' and row['ref']=='v22.23.5'
 assert row['commit']=='60553651579ec33ca1aef9e1eedab2c3855f1f7e'
 primary.append({'path':row['path'],'gitBlob':actual,'sha256':digest(data)})
assert len(primary)==7
ref=obj('primary/ref.json'); tag=obj('primary/tag.json')
assert ref['ref']=='refs/tags/v22.23.5' and ref['object']['sha']==tag['sha']=='7f419acfafbd284978a13f7d65487ed3f98f523f'
assert ref['object']['type']=='tag' and tag['object']['type']=='commit' and tag['object']['sha']=='60553651579ec33ca1aef9e1eedab2c3855f1f7e'

closure=obj('source-closure.json')
queries=[f'{c}:{r["path"]}' for r in closure for c in [BASE,COMMIT]]
raw=subprocess.check_output(['git','-C',REPO,'cat-file','--batch'],input=('\n'.join(queries)+'\n').encode())
pos=0; values=[]
for q in queries:
 end=raw.index(b'\n',pos); header=raw[pos:end].split(); assert header[1]==b'blob'
 size=int(header[2]); values.append(raw[end+1:end+1+size]); pos=end+size+2
assert pos==len(raw)
changed=[]
for i,r in enumerate(closure):
 before,after=values[2*i:2*i+2]
 assert digest(before)==r['beforeSHA256'] and digest(after)==r['afterSHA256']
 if before!=after: changed.append(r['path'])
 if r['packaged']: assert before==after
assert len(closure)==len({r['path'] for r in closure})==509
assert sum(r['packaged'] for r in closure)==226
expected=['tools/mouse665-keychain-consent.cjs','tools/mouse665-keychain-consent.test.cjs']
assert set(changed)==set(expected)
all_changes=git('diff','--name-only',BASE,COMMIT).decode().splitlines()
assert [p for p in all_changes if not p.startswith(DOC)]==expected
old=blob(expected[0],BASE); new=blob(expected[0])
start=b'function verifyEndpoint('; end=b'function consumeMaterial('
assert old.split(start)[0]==new.split(start)[0]
assert old.split(end)[1]==new.split(end)[1]
old_tests=blob(expected[1],BASE); new_tests=blob(expected[1]); assert new_tests.startswith(old_tests)
assert old_tests.count(b"test('")==10 and new_tests[len(old_tests):].count(b"test('")==3

originals=[]; raw_dir=Path('/mouse65-artifacts/source19/full-native/files/upgrades/account64')
for name in ['account-upgrade65.json','account-upgrade65.log','account-upgrade-keychain.json','account-upgrade-keychain-admit.json']:
 data=blob(DOC+'original-'+name); assert data==(raw_dir/name).read_bytes()
 originals.append(file_row(name,data))
report=obj('original-account-upgrade65.json'); keychain=obj('original-account-upgrade-keychain.json'); admit=obj('original-account-upgrade-keychain-admit.json')
assert report['ok'] is False and report['failure']['message']=='Inherited private endpoint identity changed'
assert admit['status']=='authenticated' and keychain['cleanupSucceeded'] is False
pipe=keychain['consentPipeBinding']; assert pipe==obj('receipt.json')['originalNative']['parentPipeBinding']
mapping=[]
for name,endpoint in pipe['endpoints'].items():
 u=int(endpoint['inode']); s=u if u<2**63 else u-2**64
 assert 0<=u<2**64 and -2**63<=s<2**63 and s%(2**64)==u
 mapping.append({'endpoint':name,'pythonUnsigned':str(u),'derivedNodeSigned':str(s),'exactUnsignedBits':str(s%(2**64))})
job=Path('/mouse65-artifacts/source19/final-api/native-job.log').read_bytes()
assert len(job)==321886 and digest(job)=='4be1022f7b4c83a0367d993af207456377d5d8982f4c6a50e7b5dc46a9c2b6a3'
node_lines=[{'line':i+1,'text':line} for i,line in enumerate(job.decode().splitlines()) if '22.23.5' in line]
assert node_lines
summaries={}
for prefix,log in [('original','original-with-new-regressions.log'),('fixed','fixed-regressions.log')]:
 data=blob(DOC+log); rec=obj(prefix+'-regressions.json')
 assert len(data)==rec['logBytes'] and digest(data)==rec['logSHA256']
 counts={k:int(v) for k,v in re.findall(r'^\s*ℹ (tests|pass|fail|skipped|todo|cancelled) (\d+)\s*$',data.decode(),re.M)}
 assert counts['tests']==13
 assert counts['pass']==(11 if prefix=='original' else 13) and counts['fail']==(2 if prefix=='original' else 0)
 assert all(counts[k]==0 for k in ['skipped','todo','cancelled'])
 summaries[prefix]={'counts':counts,'exitCode':rec['exitCode'],'sha256':digest(data)}

result={
 'schema':1,'verdict':'SCOPED_APPROVE','scope':'Read-only exact source/identity/original evidence review; no test-suite or native execution',
 'commit':COMMIT,'tree':tree,'base':BASE,
 'manifest':{'files':len(checked),'bytes':sum(r['bytes'] for r in checked),'allImmutableGitBytesMatched':True,'recursiveSetComplete':True,'entries':checked},
 'primary':{'repository':'nodejs/node','tag':ref['ref'],'tagObject':tag['sha'],'commit':tag['object']['sha'],'sevenGitBlobAndSHA256Matches':primary,'provenance':'Retained official API ref/tag and original files, no new network fetch'},
 'source':{'ownedCount':509,'packagedCount':226,'onlyChangedCode':changed,'other507SourceBytesIdentical':True,'all226PackagedBytesIdentical':True,'onlyVerifyEndpointChanged':True,'allTenOldTestBytesExactPrefix':True,'threeAddedTests':True},
 'identity':{'acceptedRawDomain':'BigInt in [-2^63,2^64)','expectedDomain':'canonical decimal uint64 string; no leading zero alias','mapping':'modulo 2^64 within that bounded domain; exactly same64 bits, no truncation of out-of-range values','unchangedGuards':['owned CI read65 admission','Python pipe creator PID/UID','independent materialRead/packetRead/packetWrite expected device+inode','FIFO','uid','nlink0','direction','nonblocking mode','one-use material','original20s deadline','nonce file/directory device+inode','closed64/candidate identity','private transport','source hashes'], 'failureDiagnostic':'endpoint name and numeric metadata only; no payload/secret read before verify','originalInodeCalculations':mapping},
 'originals':originals,'actualNodeVersionEvidence':{'bytes':len(job),'sha256':digest(job),'lines':node_lines},
 'retainedTestLogsIndependentlyRecounted':summaries,
 'limits':['Raw Node fstat inode was not recorded in Source19. Signed values are exact source-supported derivations, not native observations.','Portable internal Stats replay uses Linux Node24, explicitly not Darwin Node22 execution.','Source19 signed65 launch failed at materialRead guard; original cleanup false retained.','No original failure changed, no new native acceptance, no suites run, no production/auth/reader/workflow changes.']}
(OUT/'receipt.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'verdict':result['verdict'],'receipt':str(OUT/'receipt.json'),'bytes':(OUT/'receipt.json').stat().st_size,'sha256':digest((OUT/'receipt.json').read_bytes()),'sourceCount':509,'packagedCount':226,'manifestCount':24,'primaryCount':7},indent=2))
