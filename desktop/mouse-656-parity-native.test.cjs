'use strict';
// Synthetic unit inputs exercise refusal of incomplete evidence. They are not
// a Windows execution receipt and cannot replace the installed native gate.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {verify}=require('../tools/mouse656-parity-native.cjs');
const hash=character=>character.repeat(64);
function fixture(){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mouse656-parity-reader-'));
 const executable='C:\\Owned\\Mouse Browser.exe',runId='a'.repeat(32),executableSha256=hash('c');
 const source={sha:'a'.repeat(40),runId:'101',attempt:1},execution={sha:'b'.repeat(40),runId:'102',attempt:2};
 const input=(selector,pid)=>({selector,pid,source:'User32',posted:true,webContentsId:4,at:150,observedAt:160,
  events:[{selector,type:'click',trusted:true,matches:true}]});
 const report=(phase,pid)=>({schema:1,version:'6.0.56',platform:'win32',arch:'x64',packaged:true,completed:true,
  phase,pid,runId,executableSha256,startedAt:120,completedAt:1000,
  physicalUsbPhoneVerified:false,physicalWirelessPhoneVerified:false,actualPhoneInstallVerified:false,
  shell:{ownedView:true,sandbox:true,contextIsolation:true,nodeIntegration:false,portAvailable:true},
  portUI:{open:true,platform:'Windows',android:true,iphoneHidden:true,nativePlatform:'win32'},
  nativeInputs:['#port-button','#port-dialog .port-close'].map(selector=>input(selector,pid)),
  tools:{source:source.sha,sourceSHA256:'45f4d63113e895ebde0c90f194099a4676b6ac653bd28d54314a9e022bbc1a99',
   nativeAdbExecuted:true,noticesPresent:true,adbVersion:'Android Debug Bridge version 1.0.41\nVersion 37.0.1-12345',
   binaries:['adb.exe','AdbWinApi.dll','AdbWinUsbApi.dll'].map((name,index)=>({name,bytes:100+index,sha256:hash(String(index)),peMachine:332})),
   scrcpy:{bytes:733930,sha256:'764eb6f79811d5211fe9df341120882ba9994c7a61b897d7bf3fb662e53bc536'}},
  dpapi:{decryptionMatched:true,plaintextAbsent:true,cipherBytes:100,cipherSha256:hash('d'),acl:{private:true,protected:true,links:1}},
  migration:{sameId:true,accountBound:true,exactSecretRecovered:true,wrongPasswordRejected:true,oneShotRejected:true,plaintextAbsent:true,
   engineFixture:true,accountUiEvidence:'mouse-645-account-01-vault.json',legacyBytesSha256:hash('e'),vaultSha256:hash('f'),legacyId:'12345678-1234-1234-1234-123456789abc'},
  signer:{scheme:'v2',signatureVerified:true,identityCreated:phase==='write',unsignedBytes:100,signedBytes:200,
   unsignedSha256:hash('1'),signedSha256:hash('2'),certificateSha256:hash('3'),publicKeySha256:hash('4'),identitySha256:hash('5')},
  vaultLockedAtEnd:true,portStopped:true});
 const first=report('write',201),second=report('read',202);second.dpapi.previousPid=first.pid;
 first.denials=Object.fromEntries(['everyoneReadRejected','signerRefusedBroadAcl','identityPreserved','fixtureAclRestored',
  'hardlinkRejected','hardlinkBytesPreserved','junctionAncestorRejected','fdPathMismatchRejected','allProtectedBytesPreserved'].map(key=>[key,true]));
 second.denialsReadback={originalIdentityUnchanged:true,protectedBytesUnchanged:true,privateAcl:true};
 const processReceipt={schema:1,version:'6.0.56',platform:'win32',arch:'x64',completed:true,source,execution,runId,executable,executableSha256,
  launches:[first,second].map(row=>({phase:row.phase,pid:row.pid,code:0,signal:null,startedAt:100,endedAt:1100,
   observed:{source:'Win32_Process',pid:row.pid,ppid:10,executable,observedAt:200,
    raw:JSON.stringify({ProcessId:row.pid,ParentProcessId:10,ExecutablePath:executable})}}))};
 const welcome={completed:true,version:'6.0.56',platform:'win32',pid:first.pid,executableSha256,nonGateWebContents:0,
  before:{languageChosen:false,completed:false},after:{languageChosen:true,completed:true},action:'dismiss',
  selectorBefore:{accountId:null},selectorAfter:{accountId:null},
  nativeInputs:['[data-language="ru"]','[data-ob="language-next"]','[data-ob="dismiss"]'].map(selector=>input(selector,first.pid))};
 const files={'mouse-656-parity-process.json':processReceipt,'mouse-656-parity-write.json':first,
  'mouse-656-parity-read.json':second,'mouse-656-welcome-receipt.json':welcome,
  'mouse-656-parity-write.log':'MOUSE_656_PARITY_NATIVE_PASS write\n','mouse-656-parity-read.log':'MOUSE_656_PARITY_NATIVE_PASS read\n'};
 return{directory,files,first,second,processReceipt,welcome,verify(){for(const [name,value]of Object.entries(files))fs.writeFileSync(path.join(directory,name),typeof value==='string'?value:JSON.stringify(value));return verify(directory);},
  close(){fs.rmSync(directory,{recursive:true,force:true});}};
}
function refuses(cases){for(const [mutate,pattern]of cases){const f=fixture();try{mutate(f);assert.throws(()=>f.verify(),pattern);}finally{f.close();}}}
test('parity reader binds both process receipts while keeping physical and account UI limits explicit',()=>{
 const f=fixture();try{const result=f.verify();assert.equal(result.status,'PASS');assert.deepEqual(result.processes.map(row=>row.pid),[201,202]);assert.deepEqual(result.source,f.processReceipt.source);assert.deepEqual(result.execution,f.processReceipt.execution);
  assert.equal(result.physicalUsbPhoneVerified,false);assert.equal(result.physicalWirelessPhoneVerified,false);assert.equal(result.actualPhoneInstallVerified,false);assert.equal(result.accountUiEvidenceRequired,'mouse-645-account-01-vault.json');assert.equal(result.artifacts.length,6);for(const row of result.artifacts)assert.match(row.sha256,/^[a-f0-9]{64}$/);
 }finally{f.close();}
});
test('parity reader independently refuses absent, mismatched or recycled process observations',()=>refuses([
 [f=>delete f.processReceipt.launches[0].observed.raw,/Raw Windows/],
 [f=>f.processReceipt.launches[0].observed.raw=JSON.stringify({ProcessId:999,ParentProcessId:10,ExecutablePath:f.processReceipt.executable}),/observed Windows PID/],
 [f=>f.processReceipt.launches[0].observed.ppid=11,/parent process/],
 [f=>f.processReceipt.launches[1].code=1,/installed process mismatch/],
 [f=>f.second.completedAt=1201,/process interval/],
 [f=>f.second.dpapi.previousPid=999,/different actual process/],
 [f=>{f.second.pid=f.first.pid;f.second.nativeInputs.forEach(row=>row.pid=f.first.pid);const row=f.processReceipt.launches[1];row.pid=row.observed.pid=f.first.pid;row.observed.raw=JSON.stringify({ProcessId:f.first.pid,ParentProcessId:10,ExecutablePath:f.processReceipt.executable});},/different actual process/]
]));
test('parity reader refuses incomplete native controls, security denials and invented physical acceptance',()=>refuses([
 [f=>f.first.nativeInputs[0].events[0].trusted=false,/trusted click/],
 [f=>f.first.shell.sandbox=false,/shell\/security/],
 [f=>f.first.denials.everyoneReadRejected=false,/native negative/],
 [f=>delete f.first.denials.junctionAncestorRejected,/native negative/],
 [f=>f.second.denialsReadback.originalIdentityUnchanged=false,/preservation/],
 [f=>f.first.dpapi.acl.links=2,/DPAPI or file ACL/],
 [f=>f.first.actualPhoneInstallVerified=true,/physical Android/],
 [f=>f.files['mouse-656-parity-read.log']='MOUSE_656_PARITY_NATIVE_FAIL read\n',/terminal marker/]
]));
test('parity reader refuses changed source tools, protected ciphertext and signing identity',()=>refuses([
 [f=>f.first.tools.source='f'.repeat(40),/Pinned Windows tools/],
 [f=>f.first.tools.binaries.pop(),/both DLLs/],
 [f=>f.first.tools.binaries[0].peMachine=34404,/pinned PE/],
 [f=>f.second.tools.binaries[1].sha256=hash('a'),/tools changed/],
 [f=>f.second.dpapi.cipherSha256=hash('a'),/Protected data changed/],
 [f=>f.second.migration.legacyBytesSha256=hash('a'),/Protected data changed/],
 [f=>f.second.migration.legacyId='abcdefab-1234-1234-1234-123456789abc',/Protected data changed/],
 [f=>f.second.signer.certificateSha256=hash('a'),/identity changed/]
]));
test('parity reader requires native language selection without an implicit profile change',()=>refuses([
 [f=>f.welcome.before.completed=true,/first-start/],
 [f=>f.welcome.selectorAfter={accountId:2},/selected profile/],
 [f=>f.welcome.nativeInputs.pop(),/welcome action sequence/],
 [f=>f.welcome.nativeInputs[1].events[0].trusted=false,/actual native input/],
 [f=>f.welcome.nonGateWebContents=1,/first-start/]
]));
