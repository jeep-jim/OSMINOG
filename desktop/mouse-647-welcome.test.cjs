'use strict';
// Synthetic raw receipts are confined to rejection tests. They neither launch
// Electron nor establish installed/native acceptance.
const test=require('node:test'),assert=require('node:assert/strict');
const {createHash,generateKeyPairSync,randomBytes,sign}=require('node:crypto');
const {pathToFileURL}=require('node:url');
const smoke=require('./mouse-647-welcome-smoke.cjs'),reader=require('../tools/mouse-647-welcome-verify.cjs');
const proof=require('./mouse-account-proof.cjs');
const sha=v=>createHash('sha256').update(v).digest('hex'),clone=v=>JSON.parse(JSON.stringify(v));
function fixture(){
 const files=new Map(),now=Date.now(),runId='a'.repeat(32),source='b'.repeat(40),executable='/Applications/Mouse.app/Contents/MacOS/Mouse Browser';
 const profiles=['/owned/guest','/owned/dismiss','/owned/account'],issuer=generateKeyPairSync('ed25519'),device=generateKeyPairSync('ed25519');
 const serverPublicKey=issuer.publicKey.export({type:'spki',format:'der'}).toString('base64'),publicKey=device.publicKey.export({type:'spki',format:'der'}).toString('base64');
 const claims=proof.certificateClaims({v:1,issuerKeyId:proof.publicKey(serverPublicKey).keyId,registryId:randomBytes(32).toString('base64url'),accountId:2,deviceId:proof.publicKey(publicKey).keyId.slice(0,32),publicKey,name:'Synthetic welcome account',avatarHash:null,issuedAt:now-1000,expiresAt:now+3600000});
 const certificate={claims,signature:sign(null,proof.certificateSigningBytes(claims),issuer.privateKey).toString('base64')};
 const write=(file,value)=>files.set(file,Buffer.from(JSON.stringify(value))),read=file=>files.get(file),json=file=>JSON.parse(read(file));
 const p={schema:1,version:'6.0.47',platform:'darwin',arch:'arm64',source,workflowSource:source,fixtureOnly:true,physicalUserDeviceVerified:false,runId,startedAt:now,completed:true,completedAt:now+50000,executable,executableSha256:sha('synthetic unit binary'),profiles,identityOrigin:'http://127.0.0.1:33123',issuerSha256:sha(serverPublicKey),launches:[]};
 const server={schema:1,version:'6.0.47',runId,fixtureOnly:true,productionAccountsUsed:false,identityOrigin:p.identityOrigin,serverPublicKey,database:'sqlite',passwordHasher:'scrypt',ownerReserved:true,accounts:[{id:2,passwordProtected:true,recoveryProtected:true}],devices:[{accountId:2,count:2}],requests:[]};
 const empty={v:3,accountId:null,guestIsolated:false,guestGeneration:null},account={v:3,accountId:2,guestIsolated:true,guestGeneration:null};
 const retained=['mouse-647-retained.txt','mouse-accounts/2/mouse-647-retained.txt','mouse-guests/'+('d'.repeat(32))+'/mouse-647-retained.txt'].map(relative=>({relative,bytes:127,sha256:sha(relative)}));
 const cookie={relative:'mouse-accounts/2/Partitions/osminog-browser/Network/Cookies',bytes:4096,sha256:sha('synthetic account cookie file')};
 for(const spec of smoke.CASES){
  const start=now+spec.index*10000+100,pid=1000+spec.index*2,npid=spec.relaunch?pid+1:pid,profile=profiles[Math.min(spec.index,2)],metadata={schema:1,version:'6.0.47',platform:'darwin',arch:'arm64',packaged:true,runId,index:spec.index,name:spec.name,pid,executable,executableSha256:p.executableSha256,profileBase:profile};
  const initial={exists:spec.index>=3,...clone(spec.index>=3?account:empty)},selected=spec.newGuest?{v:3,accountId:null,guestIsolated:true,guestGeneration:String(spec.index+1).repeat(32)}:spec.accountId===2?clone(account):clone(empty);
  const kept=clone([...retained,...(spec.index===4?[cookie]:[])]),gate={...metadata,startedAt:start,completed:true,completedAt:start+2000,
   state:{required:true,blocked:spec.index===4,languageChosen:spec.index>=3,completed:spec.index===4,access:{allowed:spec.index!==4,reason:spec.index===4?'authentication':spec.index===3?'verified':'guest'}},selector:initial,retained:kept,
   gateURL:pathToFileURL('/Applications/Mouse.app/Contents/Resources/app.asar/mouse/welcome.html').href,gateWebContentsId:5,gateSessionPersistent:false,windowCount:1,otherWebContents:0,otherWebContentsAtTransition:0,
   initialUI:{open:true,visible:true,focused:true,languagePage:spec.index<3,accountPage:spec.index>=3,dismissVisible:true,continueVisible:spec.index===3,guestVisible:true,viewport:{width:1120,height:752}},
   languageRecord:{v:1,locale:spec.locale,completed:spec.index===4},beforeTransitionSelector:clone(initial),afterUI:{lang:spec.locale,secrets:Array.from({length:4},(_,i)=>({id:'secret'+i,empty:true,type:'password'}))},
   transition:{callback:spec.mode==='login'?'onActivate':spec.newGuest?'onGuest':'onContinue',action:spec.mode==='locked-dismiss'?'dismiss':spec.mode==='guest'?'continue':spec.mode,accountId:spec.mode==='login'?2:null,heldUntilTrustedReceipt:true},nativeInputs:[],fieldInputs:[]};
  for(const [i,selector]of reader.expectedSelectors(spec).entries()){const at=start+100+i*150;gate.nativeInputs.push({selector,source:'CGEvent',action:'click',posted:true,pid,webContentsId:5,point:{x:120,y:230},clientPoint:{x:100,y:200},contentBounds:{x:20,y:30},zoom:1,at,observedAt:at+40,events:[{type:'click',trusted:true,matches:true,selector,at:at+20}]});}
  if(spec.mode==='login'){
   gate.authenticatedBeforeActivation=true;
   for(const [i,selector]of ['#onboarding-id','#onboarding-password'].entries()){const at=start+500+i*150,v={present:true,focused:true,documentFocused:true,disabled:false,readOnly:false,matchesExpected:true,valueLength:i===0?1:smoke.PASSWORD.length};gate.fieldInputs.push({selector,completed:true,phase:'verified',budgetMs:12000,startedAt:at,deadlineAt:at+12000,elapsedMs:100,cleanupAttempted:true,cleanupAcknowledged:true,initiallyEmpty:true,observed:v,events:[{...v,type:'input',trusted:true,inputType:'insertText'}],snapshots:[]});}
   server.requests.push({method:'POST',pathname:'/v1/accounts/challenge',status:200,at:start+1400},{method:'POST',pathname:'/v1/accounts/login',status:200,at:start+1600});
  }
  const normal={...metadata,pid:npid,startedAt:start+2100,completed:true,completedAt:start+3000,selector:{exists:spec.index!==1,...selected},userData:spec.newGuest?profile+'/mouse-guests/'+selected.guestGeneration:spec.accountId===2?profile+'/mouse-accounts/2':profile,
   onboarding:{required:false,completed:true,languageChosen:true,locale:spec.locale},retained:clone(kept),normalUI:{ready:'true',lang:spec.locale,url:pathToFileURL('/Applications/Mouse.app/Contents/Resources/app.asar/mouse/index.html').href},
   account:spec.accountId===2?{accountId:2,name:claims.name,avatar:null,certificate:clone(certificate)}:null,
   credentials:spec.accountId===2?{present:true,storage:'os',permission:'0600',realSafeStorage:true,plaintextSecretsAbsent:true,protectedSessionMatches:true,accountId:2}:{present:false},cookie:{name:smoke.COOKIE,count:spec.accountId===2?1:0,matchesRun:spec.accountId===2},...(spec.accountId===2?{cookieStore:clone(cookie)}:{})};
  const log=smoke.reportName(spec.index,'run.log');files.set(log,Buffer.from('MOUSE_647_WELCOME_GATE_PASS '+spec.index+'\n'));
  const launch={index:spec.index,name:spec.name,profileBase:profile,flag:smoke.FLAG,executable,pid,gatePid:pid,normalPid:npid,exitCode:0,startedAt:start-50,completedAt:start+3200,log,logSha256:sha(files.get(log)),retainedBefore:clone(kept),retainedAfter:clone(kept),setup:null};
  if(spec.index===3)launch.setup={kind:'repeat-owned-welcome',previousOnboarding:{v:1,locale:'en',completed:true},writtenOnboarding:{v:1,locale:'en',completed:false},selector:clone(account)};
  if(spec.index===4)launch.setup={kind:'owned-credential-loss',removedSession:{relative:'mouse-account/session.json',bytes:1200,sha256:sha('synthetic encrypted record')},credentialsAbsent:true,selector:clone(account),onboarding:{v:1,locale:'en',completed:true}};
  write(smoke.reportName(spec.index,'gate.json'),gate);normal.gateSha256=sha(files.get(smoke.reportName(spec.index,'gate.json')));write(smoke.reportName(spec.index,'normal.json'),normal);
  for(const [phase,row]of [['gate',gate],['normal',normal]]){
   const entry={...clone(row),completed:false};delete entry.completedAt;const entryName=smoke.reportName(spec.index,phase+'-entry.json');write(entryName,entry);
   write(smoke.reportName(spec.index,phase+'-entry-observed.json'),{schema:1,runId,index:spec.index,phase,pid:row.pid,ppid:999,executable,command:['/bin/ps','-p',String(row.pid),'-o','pid=','-o','ppid=','-o','comm=','-ww'],raw:' '+row.pid+' 999 '+executable+'\n',observedAt:row.startedAt+10,entrySha256:sha(files.get(entryName))});
   write(smoke.reportName(spec.index,phase+'-exit.json'),{schema:1,runId,index:spec.index,pid:row.pid,code:0,endedAt:phase==='gate'&&spec.relaunch?start+2050:start+3100,selector:clone(selected),onboarding:{v:1,locale:spec.locale,completed:true},proofSha256:sha(files.get(smoke.reportName(spec.index,phase+'.json')))});
  }
  p.launches.push(launch);
 }
 write(reader.PROCESS,p);write(reader.SERVER,server);
 function mutate(file,fn){const value=json(file);fn(value);write(file,value);}
 // Rebind transport integrity after each semantic mutation: rejection must be
 // due to the predicate, not merely a stale JSON hash.
 function rebind(){for(const spec of smoke.CASES){mutate(smoke.reportName(spec.index,'normal.json'),v=>{v.gateSha256=sha(files.get(smoke.reportName(spec.index,'gate.json')));});for(const phase of ['gate','normal']){mutate(smoke.reportName(spec.index,phase+'-exit.json'),v=>{v.proofSha256=sha(files.get(smoke.reportName(spec.index,phase+'.json')));});mutate(smoke.reportName(spec.index,phase+'-entry-observed.json'),v=>{v.entrySha256=sha(files.get(smoke.reportName(spec.index,phase+'-entry.json')));});}}}
 return{read,write,json,mutate,rebind,p};
}
test('independent welcome reader accepts the complete synthetic contract only (not native proof)',()=>{
 const f=fixture(),r=reader.verify(f.read,{source:f.p.source,executableSha256:f.p.executableSha256});assert.equal(r.nativeWelcomeVerified,true);assert.equal(r.checks.length,6);assert.equal(r.files.length,47);assert.equal(r.physicalUserDeviceVerified,false);
});
const mutations=[
 ['trusted click',f=>f.mutate(smoke.reportName(0,'gate.json'),v=>{v.nativeInputs[0].events[0].trusted=false;}),/trusted target/],
 ['native coordinate',f=>f.mutate(smoke.reportName(0,'gate.json'),v=>{v.nativeInputs[0].point.x++;}),/coordinates/],
 ['persistent page before approval',f=>f.mutate(smoke.reportName(4,'gate.json'),v=>{v.otherWebContentsAtTransition=1;}),/protected pages/],
 ['implicit guest selector',f=>f.mutate(smoke.reportName(4,'gate.json'),v=>{v.beforeTransitionSelector.accountId=null;}),/before the held/],
 ['saved language',f=>f.mutate(smoke.reportName(0,'normal.json'),v=>{v.onboarding.locale='ru';}),/language\/completion/],
 ['same guest generation',f=>f.mutate(smoke.reportName(4,'gate.json'),v=>{v.selector.guestGeneration='5'.repeat(32);v.beforeTransitionSelector=clone(v.selector);}),/fresh isolated/],
 ['locked account exposure',f=>f.mutate(smoke.reportName(4,'gate.json'),v=>{v.initialUI.continueVisible=true;}),/locked account/],
 ['false OS protection',f=>f.mutate(smoke.reportName(2,'normal.json'),v=>{v.credentials.realSafeStorage=false;}),/OS protection/],
 ['account cookie isolation',f=>f.mutate(smoke.reportName(4,'normal.json'),v=>{v.cookie.count=1;v.cookie.matchesRun=true;}),/cookie/],
 ['server login absence',f=>f.mutate(reader.SERVER,v=>{v.requests=v.requests.filter(r=>r.pathname!=='/v1/accounts/login');}),/real HTTP/],
 ['native input deadline extension',f=>f.mutate(smoke.reportName(2,'gate.json'),v=>{v.fieldInputs[1].budgetMs=20000;v.fieldInputs[1].deadlineAt=v.fieldInputs[1].startedAt+20000;}),/unchanged deadline/],
 ['untrusted inserted value',f=>f.mutate(smoke.reportName(2,'gate.json'),v=>{v.fieldInputs[1].events[0].trusted=false;}),/trusted input/],
 ['normal exit failure',f=>f.mutate(smoke.reportName(3,'normal-exit.json'),v=>{v.code=1;}),/actual process exit/],
 ['foreign observed process',f=>f.mutate(smoke.reportName(1,'gate-entry-observed.json'),v=>{v.raw=' '+v.pid+' 999 /Applications/Other.app/Contents/MacOS/Other\n';}),/observed PID/],
 ['old account file changed after guest',f=>f.mutate(reader.PROCESS,v=>{v.launches[4].retainedAfter[0].sha256=sha('changed');}),/changed retained/],
 ['unsigned account certificate',f=>f.mutate(smoke.reportName(2,'normal.json'),v=>{v.account.certificate.signature=Buffer.alloc(64).toString('base64');}),/not signed/],
 ['foreign platform',f=>f.mutate(reader.PROCESS,v=>{v.platform='win32';}),/foreign native coordinator/],
 ['foreign retained path',f=>f.mutate(smoke.reportName(4,'gate.json'),v=>{v.retained[0].relative='/outside-profile';}),/retained file descriptor/]
];
for(const[label,change,message]of mutations)test('welcome reader rejects '+label+' after valid integrity rebinding',()=>{const f=fixture();change(f);f.rebind();assert.throws(()=>reader.verify(f.read),message);});
test('welcome reader enforces caller source and installed executable pins',()=>{const f=fixture();assert.throws(()=>reader.verify(f.read,{source:'c'.repeat(40)}),/source differs/);assert.throws(()=>reader.verify(f.read,{executableSha256:sha('other binary')}),/executable differs/);});
module.exports={fixture};
