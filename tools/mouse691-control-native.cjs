'use strict';
// Drive the unmodified installed application through its real preload and UI.
// The identity service, accounts, credentials, profile and keychain are CI-owned
// fixtures. No production endpoint, user credential or renderer IPC is replaced.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const cp=require('node:child_process'),net=require('node:net');
const {isDeepStrictEqual}=require('node:util');
const {randomBytes,randomUUID,generateKeyPairSync,createHash}=require('node:crypto');
const {IdentityService}=require('../services/mouse-identity/service.cjs');
const {createIdentityServer}=require('../services/mouse-identity/http.cjs');
const {device,challenge}=require('../services/mouse-identity/test/helpers.cjs');
const accountProof=require('../desktop/mouse-account-proof.cjs');
const {avatarHash}=require('../desktop/mouse-profile.cjs');
const hash=value=>createHash('sha256').update(value).digest('hex');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(read,label,ms=20000){
 const deadline=Date.now()+ms;
 while(Date.now()<deadline){const value=await read();if(value)return value;await sleep(60);}
 throw Error('Control native timeout: '+label);
}
async function connect(url){
 assert.match(url,/^ws:\/\/127\.0\.0\.1:\d+\//);
 const socket=new WebSocket(url),pending=new Map();let serial=0;
 await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
 socket.addEventListener('message',event=>{
  const message=JSON.parse(event.data),entry=pending.get(message.id);if(!entry)return;
  pending.delete(message.id);clearTimeout(entry.timer);
  message.error?entry.reject(Error('Owned Control debugger rejected a command')):entry.resolve(message.result);
 });
 socket.addEventListener('close',()=>{for(const entry of pending.values()){clearTimeout(entry.timer);entry.reject(Error('Owned Control debugger closed'));}pending.clear();});
 return{close:()=>socket.close(),send:(method,params={})=>new Promise((resolve,reject)=>{
  const id=++serial,timer=setTimeout(()=>{pending.delete(id);reject(Error('Owned Control debugger timeout: '+method));},15000);
  pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));
 })};
}
async function evaluate(client,expression,sequence){
 const result=await client.send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
 if(result.exceptionDetails){
  const observed=result.exceptionDetails.exception?.className;
  const kind=['Error','TypeError','ReferenceError','RangeError','SyntaxError','DOMException'].includes(observed)?observed:'Error';
  throw Error('Installed Control expression #'+sequence+' failed ('+kind+'); contents withheld');
 }
 return result.result.value;
}
async function settledPoint(read,move,trace){
 let pointer='',previous='',stableAt=0;
 // Native fullscreen chrome may release its inset after 700 ms away from
 // the menu, sampled every 100 ms. Stay inside the existing 20 s hit budget.
 return until(async()=>{
  const sample=await read();trace.samples++;trace.geometry=sample;
  if(!sample||!sample.hit){previous='';stableAt=0;return false;}
  const nextPointer=JSON.stringify(sample.point);
  if(pointer!==nextPointer){
   await move(sample.point);pointer=nextPointer;trace.hoverMoves++;trace.phase='hover';
   previous='';stableAt=0;return false;
  }
  if(!sample.focused||!sample.consistent){previous='';stableAt=0;return false;}
  const signature=JSON.stringify(sample);
  if(signature!==previous){previous=signature;stableAt=Date.now();return false;}
  if(Date.now()-stableAt<900)return false;
  const fresh=await read();trace.samples++;trace.geometry=fresh;
  if(!fresh||JSON.stringify(fresh)!==signature){previous='';stableAt=0;return false;}
  trace.phase='settled';trace.stableMilliseconds=Date.now()-stableAt;
  return fresh.point;
 },'stable hit '+trace.label);
}
function fileIdentity(file){const info=fs.lstatSync(file);assert.ok(info.isFile()&&!info.isSymbolicLink());return{size:info.size,sha256:hash(fs.readFileSync(file))};}
function personalNeed(value,code){if(!value)throw Error('Ordinary profile continuity: '+code);}
function privateRecord(file){
 try{const stat=fs.lstatSync(file);personalNeed(stat.isFile()&&!stat.isSymbolicLink()&&stat.size>0&&stat.size<=1024*1024,'private file shape');
  const bytes=fs.readFileSync(file);return{value:JSON.parse(bytes),identity:{size:bytes.length,sha256:hash(bytes)}};
 }catch{throw Error('Ordinary profile continuity: private record unavailable');}
}
const recordDigest=value=>hash(JSON.stringify({account:value.account,certificate:value.certificate}));
function issuedResponse(service,row,value,observations){
 // These witnesses never leave process memory. They bind a persisted signed
 // record to a real successful response without archiving a token or body.
 const accessHash=hash('access:'+value.accessToken);
 const session=service.get('SELECT * FROM sessions WHERE access_hash=?',accessHash);
 personalNeed(session?.account_id===2,'issued response account');
 observations.issued.set(recordDigest(value),{request:row,accessHash,refreshCount:session.refresh_count});
}
function ordinaryLedger(requests){
 const registered=requests.filter(row=>row.path==='/v1/accounts/register'&&row.method==='POST');
 personalNeed(registered.length===1&&registered[0].status===200,'registration count');
 const forbidden=new Set(['/login','/recover','/logout','/claim-owner','/password','/recovery-code'].map(route=>'/v1/accounts'+route));
 personalNeed(!requests.some(row=>forbidden.has(row.path)||row.method==='DELETE'&&/^\/v1\/accounts\/devices(?:\/|$)/.test(row.path)),'forbidden account transition');
 return requests.filter(row=>row.method==='POST'&&row.path==='/v1/accounts/refresh'&&row.status===200).length;
}
function personalSnapshot(profile,service,requests,observations){
 const directory=path.join(profile,'mouse-account'),saved=privateRecord(path.join(directory,'session.json'));
 for(const name of ['registration.json','signed-out.json','session-rejected.json'])personalNeed(!fs.existsSync(path.join(directory,name)),'account intent marker');
 const signing=privateRecord(path.join(profile,'mouse-flash/identity/mouse-flash-identity.json'));
 const encryption=privateRecord(path.join(profile,'mouse-flash/identity/mouse-flash-encryption.json'));
 const selected=privateRecord(path.join(directory,'active-profile.json'));
 const record=saved.value;
 personalNeed(isDeepStrictEqual(Object.keys(record).sort(),['account','certificate','ciphertext','recoveryPending','storage','v'])
  &&record.v===1&&record.storage==='os'&&record.recoveryPending===false&&typeof record.ciphertext==='string'&&record.ciphertext.length>0,'persisted record shape');
 let claims;
 try{const deviceId=accountProof.publicKey(signing.value.publicKey).keyId.slice(0,32);
  claims=accountProof.verifyAccountCertificate({certificate:record.certificate,serverPublicKey:service.serverPublicKey,deviceId,now:service.now()}).claims;
 }catch{throw Error('Ordinary profile continuity: signed certificate rejected');}
 personalNeed(claims.v===2&&claims.accountId===2&&claims.registryId===service.registryId
  &&claims.publicKey===signing.value.publicKey&&claims.encryptionKey===encryption.value.publicKey
  &&record.account?.id===claims.accountId&&record.account.name===claims.name
  &&avatarHash(record.account.avatar??null)===claims.avatarHash
  &&isDeepStrictEqual(record.account,service.publicAccount(service.account(2)))&&selected.value.accountId===2,'account certificate binding');
 const sessions=service.all('SELECT * FROM sessions WHERE account_id=?',2),devices=service.all('SELECT * FROM devices WHERE account_id=?',2);
 personalNeed(sessions.length===1&&devices.length===1,'single ordinary session and device');
 const row=sessions[0],dev=devices[0];
 personalNeed(row.revoked_at===null&&dev.revoked_at===null&&row.account_id===2&&row.device_id===claims.deviceId
  &&dev.device_id===claims.deviceId&&dev.public_key===claims.publicKey&&dev.encryption_key===claims.encryptionKey
  &&row.persistent===1&&row.refresh_expires===Number.MAX_SAFE_INTEGER&&row.access_expires>service.now()
  &&Number.isSafeInteger(row.refresh_count)&&row.refresh_count>=0,'active ordinary family');
 const issued=observations.issued.get(recordDigest(record)),successfulRefreshes=ordinaryLedger(requests);
 personalNeed(!observations.error&&issued,'observed issued record');
 const pick=(value,keys)=>Object.fromEntries(keys.map(key=>[key,value[key]]));
 return{record:{v:record.v,account:record.account,storage:record.storage,recoveryPending:record.recoveryPending},
  claims:pick(claims,['v','issuerKeyId','registryId','accountId','deviceId','publicKey','encryptionKey','name','avatarHash']),
  protectedFiles:{signing:signing.identity,encryption:encryption.identity,selection:selected.identity},sessionBytes:saved.identity,
  family:pick(row,['id','account_id','device_id','refresh_hash','created_at','refresh_expires','persistent']),
  device:pick(dev,['account_id','device_id','public_key','encryption_key','name','created_at']),
  accessHash:row.access_hash,updatedAt:row.updated_at,issuedAt:claims.issuedAt,refreshCount:row.refresh_count,successfulRefreshes,completedRequests:requests.length,
  ready:issued.request.status===200&&issued.accessHash===row.access_hash&&issued.refreshCount===row.refresh_count&&successfulRefreshes===row.refresh_count};
}
function personalContinuity(baseline,previous,current){
 personalNeed(current.ready,'persisted response is pending');
 for(const field of ['record','claims','protectedFiles','family','device'])personalNeed(isDeepStrictEqual(current[field],baseline[field]),'changed '+field);
 const refreshDelta=current.refreshCount-previous.refreshCount,successfulRefreshDelta=current.successfulRefreshes-previous.successfulRefreshes;
 const sessionBytesChanged=!isDeepStrictEqual(current.sessionBytes,previous.sessionBytes);
 personalNeed(refreshDelta>=0&&refreshDelta===successfulRefreshDelta&&current.updatedAt>=previous.updatedAt&&current.issuedAt>=previous.issuedAt,'refresh progression');
 personalNeed(!sessionBytesChanged||refreshDelta>0,'unexplained persisted bytes');
 personalNeed((current.accessHash===previous.accessHash)===(refreshDelta===0),'unexplained access rotation');
 return{accountId:2,personalIdentityPreserved:true,sameSessionFamily:true,certificateVerified:true,protectedKeysUnchanged:true,
  activeProfileUnchanged:true,activeSessionCount:1,activeDeviceCount:1,intentMarkersAbsent:true,latestIssuedRecordPersisted:true,
  refreshCount:current.refreshCount,successfulRefreshes:current.successfulRefreshes,refreshDelta,successfulRefreshDelta,sessionBytesChanged,completedRequests:current.completedRequests};
}
function roomIdentity(value){return{active:value.active,items:value.items.map(row=>({id:row.id,name:row.name,tree:row.tree,slots:row.slots,aiOpen:row.aiOpen,aiId:row.aiId,tabs:row.tabs.map(tab=>({id:tab.id,url:tab.url,lane:tab.lane,placed:tab.placed}))}))};}
async function main(){
 const [rootArgument,outputArgument]=process.argv.slice(2),root=path.resolve(rootArgument),output=path.resolve(outputArgument);
 assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');
 assert.equal(process.env.CI,'true');assert.equal(process.env.GITHUB_ACTIONS,'true');
 assert.ok(root.startsWith(path.resolve(process.env.RUNNER_TEMP)+path.sep));
 const info=fs.lstatSync(root);assert.ok(info.isDirectory()&&!info.isSymbolicLink());assert.equal(info.uid,process.getuid());assert.equal(info.mode&0o077,0);
 const executable=path.join(root,'Applications/Mouse Browser.app/Contents/MacOS/Mouse Browser');
 const profile=path.join(root,'Profile'),directory=path.join(root,'Identity');
 fs.mkdirSync(profile,{mode:0o700});fs.mkdirSync(path.join(profile,'mouse-account'),{mode:0o700});
 // This contains only an onboarding choice, never an account or credential.
 fs.writeFileSync(path.join(profile,'mouse-account/onboarding.json'),JSON.stringify({v:1,locale:'ru',completed:true}),{mode:0o600,flag:'wx'});
 const issuerPrivateKey=generateKeyPairSync('ed25519').privateKey;
 let service=new IdentityService({directory,issuerPrivateKey});
 const password=randomBytes(24).toString('base64url'),ordinaryPassword=randomBytes(24).toString('base64url');
 const owner=generateKeyPairSync('ed25519'),key=owner.privateKey.export({format:'der',type:'pkcs8'}).subarray(-32).toString('base64url');
 const hashed=await service.passwords.hash(password);
 fs.writeFileSync(path.join(directory,'control-owner.json'),JSON.stringify({v:1,passwordSalt:hashed.salt.toString('base64'),passwordHash:hashed.digest.toString('base64'),publicKey:owner.publicKey.export({format:'der',type:'spki'}).toString('base64')}),{mode:0o600,flag:'wx'});
 service.close();service=new IdentityService({directory,issuerPrivateKey});
 const server=createIdentityServer({service,allowInsecureLoopback:true});
 const requests=[],observations={issued:new Map(),benefits:new WeakMap(),error:false},handlers=server.listeners('request');server.removeAllListeners('request');
 server.on('request',(req,res)=>{
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  // Only status and route are archived, never a body, token, query or header.
  const row={method:req.method,path:pathname,status:0,at:Date.now()};
  if(req.method==='GET'&&pathname==='/v1/accounts/benefits'&&typeof req.headers.authorization==='string')observations.benefits.set(row,hash('access:'+req.headers.authorization.slice(7)));
  if(req.method==='POST'&&['/v1/accounts/register','/v1/accounts/refresh'].includes(pathname)){
   const end=res.end;res.end=function(bytes,...args){
    if(res.statusCode===200){try{personalNeed(Buffer.isBuffer(bytes)&&bytes.length<=1024*1024,'issued response size');issuedResponse(service,row,JSON.parse(bytes),observations);}catch{observations.error=true;}}
    return end.call(this,bytes,...args);
   };
  }
  res.once('finish',()=>{row.status=res.statusCode;requests.push(row);});
  for(const handler of handlers)handler.call(server,req,res);
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 const debugPort=await new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const port=s.address().port;s.close(()=>resolve(port));});});
 const env=Object.fromEntries(Object.entries(process.env).filter(([name])=>!name.endsWith('_TOKEN')&&!name.endsWith('_SECRET')&&!name.endsWith('_PASSWORD')&&!['NODE_OPTIONS','ELECTRON_RUN_AS_NODE','APPIMAGE','APPDIR'].includes(name)));
 Object.assign(env,{CI:'true',MOUSE_TEST_PROFILE:profile,MOUSE_ACCOUNT_ORIGIN:origin,MOUSE_ACCOUNT_PUBLIC_KEY:service.serverPublicKey});
 const facts={schema:1,version:'6.0.91',source:process.env.MOUSE_691_SOURCE||process.env.GITHUB_SHA,sourceRun:process.env.MOUSE_691_SOURCE_RUN||process.env.GITHUB_RUN_ID,sourceAttempt:process.env.MOUSE_691_SOURCE_ATTEMPT||process.env.GITHUB_RUN_ATTEMPT,
  execution:{source:process.env.GITHUB_SHA,run:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT},fixtureOnly:true,physicalUserDeviceVerified:false,passed:false,method:'Installed normal Mouse, trusted CDP input, real native IPC and loopback IdentityService',
  installed:{executable:fileIdentity(executable),asar:fileIdentity(path.join(executable,'../../Resources/app.asar')),nativeAddon:fileIdentity(path.join(executable,'../../Resources/app.asar.unpacked/mouse-native-menu.node'))},
  requests,inputs:[],dispatches:[],personal:{schema:1,checkpoints:[]},startedAt:Date.now()};
 const persist=()=>fs.writeFileSync(path.join(output,'control-native.json'),JSON.stringify(facts,null,2)+'\n',{mode:0o600});
 let child,shell,exited,appOutput='',nativeExit,operation='launch',evaluation=0;
 const targets=async()=>{try{const response=await fetch('http://127.0.0.1:'+debugPort+'/json/list',{signal:AbortSignal.timeout(1000)});return response.ok?response.json():[];}catch{return[];}};
 const js=expression=>evaluate(shell,expression,++evaluation);
 const click=async(selector,label=selector)=>{
  const selected=JSON.stringify(selector);
  const trace={label,selector,phase:'locating',at:Date.now(),hoverMoves:0,samples:0};facts.dispatches.push(trace);
  const geometry=()=>js('(async()=>{const chrome=await MouseNative.chrome(),e=document.querySelector('+selected+'),r=e?.getBoundingClientRect();if(!r||!r.width||!r.height||e.disabled)return null;const point={x:r.x+r.width/2,y:r.y+r.height/2},hit=document.elementFromPoint(point.x,point.y),inset=parseFloat(getComputedStyle(document.body).getPropertyValue("--chrome-inset")),zoom=e.matches(".traffic-space [data-window=zoom]"),pressed=e.getAttribute("aria-pressed"),icon=e.querySelector("[data-fullscreen-icon]")?.dataset.fullscreenIcon;return{point,bounds:{x:r.x,y:r.y,width:r.width,height:r.height},viewport:{width:innerWidth,height:innerHeight},chrome:{fullscreen:chrome.fullscreen,inset:chrome.inset,domInset:inset},focused:document.hasFocus(),hit:!!hit&&(e===hit||e.contains(hit)),consistent:Number.isFinite(inset)&&inset===Math.ceil(chrome.inset)&&(!zoom||(pressed===String(chrome.fullscreen)&&icon===(chrome.fullscreen?"restore":"expand")))};})()');
  await until(()=>js('(()=>{const e=document.querySelector('+selected+');if(!e||e.disabled)return false;e.scrollIntoView({block:"center",inline:"center",behavior:"instant"});return true;})()'),'control '+label);
  await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  const point=await settledPoint(geometry,point=>shell.send('Input.dispatchMouseEvent',{type:'mouseMoved',...point}),trace);
  await js('(()=>{globalThis.__control91Input=[];const selector='+selected+';globalThis.__control91Observe=e=>{if(e.target.closest?.(selector))__control91Input.push({type:e.type,trusted:e.isTrusted});};document.addEventListener("click",__control91Observe,true);return true;})()');
  try{
   // Exactly one down/up pair after hover and the final fresh hit-test.
   for(const type of ['mousePressed','mouseReleased']){trace.phase=type;await shell.send('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});}
   const events=await until(()=>js('__control91Input.some(e=>e.type==="click"&&e.trusted)?__control91Input:false'),'trusted click '+label);
   facts.inputs.push({label,selector,events,at:Date.now()});trace.phase='confirmed';
  }catch(error){trace.failureAfterPhase=trace.phase;trace.phase='failed';trace.after=await geometry().catch(()=>null);throw error;
  }finally{await js('document.removeEventListener("click",__control91Observe,true);delete globalThis.__control91Observe;delete globalThis.__control91Input;true').catch(()=>{});}
 };
 const type=async(selector,value)=>{
  await js('(()=>{const e=document.querySelector('+JSON.stringify(selector)+');if(!e||e.disabled)throw Error();e.focus();e.select();return true;})()');
  await shell.send('Input.insertText',{text:value});
 };
 const state=()=>js('MouseNative.account("state").then(s=>({phase:s.phase,accountId:s.accountId,recoveryPending:s.recoveryPending,networkAuthenticated:s.networkAuthenticated,sessionIssue:s.sessionIssue}))');
 const waitControl=()=>until(()=>js('!!document.querySelector("#mouse-control:not([hidden]) #mouse-control-exit")'),'Control mounted');
 const waitGraph=()=>until(async()=>{
  const value=await js('({count:document.querySelectorAll("#mouse-control-ops .ct-graph .ct-bar").length,failure:document.querySelector("#mouse-control-ops [data-failure]")?.dataset.failure||null})');
  if(value.failure)throw Error('Control overview '+value.failure+' failed in installed renderer');
  return value.count===7&&value;
 },'live chart');
 const assertPersonal=async()=>personalNeed(isDeepStrictEqual(await state(),{phase:'authenticated',accountId:2,recoveryPending:false,networkAuthenticated:true,sessionIssue:''}),'native authenticated state');
 let personalBaseline,personalPrevious;
 const checkpoint=label=>until(async()=>{
  const before=requests.length;
  personalNeed(await js('MouseNative.account("benefits").then(value=>value.id===2)'),'native benefits account');
  await assertPersonal();
  const current=personalSnapshot(profile,service,requests,observations);
  // A refresh response may precede its encrypted atomic write. Wait for its
  // exact signed record and the accepted current bearer, never race a timer.
  const currentBearerRequest=requests.findIndex((row,index)=>index>=before&&row.method==='GET'&&row.path==='/v1/accounts/benefits'&&row.status===200&&observations.benefits.get(row)===current.accessHash);
  if(!current.ready||currentBearerRequest<0)return false;
  const result=personalContinuity(personalBaseline||current,personalPrevious||current,current);
  personalBaseline||=current;personalPrevious=current;
  facts.personal.checkpoints.push({label,at:Date.now(),...result,currentBearerRequest,currentBearerAccepted:true,networkAuthenticated:true});return true;
 },'ordinary profile checkpoint '+label);
 try{
  child=cp.spawn(executable,['--remote-debugging-port='+debugPort,'--remote-debugging-address=127.0.0.1'],{env,stdio:['ignore','pipe','pipe']});
  const collect=chunk=>{appOutput=(appOutput+chunk.toString()).slice(-512*1024);};child.stdout.on('data',collect);child.stderr.on('data',collect);
  exited=new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>{nativeExit={code,signal};resolve(nativeExit);});});
  const target=await until(async()=>(await targets()).find(row=>/\/mouse\/index\.html$/.test(row.url)),'installed shell',30000);
  shell=await connect(target.webSocketDebuggerUrl);
  operation='await-ready';
  // CDP may expose the file target before its document element exists.
  await until(()=>js('globalThis.document?.documentElement?.dataset.mouseReady==="true"&&!!globalThis.MouseTest&&!!globalThis.MouseNative'),'shell initialized');
  operation='native-identity';
  facts.native={pid:child.pid,identity:await js('({version:MouseNative.version,platform:MouseNative.platform,arch:MouseNative.arch,test:MouseNative.test})')};
  assert.deepEqual(facts.native.identity,{version:'6.0.91',platform:'darwin',arch:'arm64',test:true});
  const observed=cp.execFileSync('/bin/ps',['-p',String(child.pid),'-o','uid=','-o','comm=','-ww'],{encoding:'utf8'}).trim();
  const processInfo=/^(\d+)\s+(.+)$/.exec(observed);assert.ok(processInfo);
  assert.equal(Number(processInfo[1]),process.getuid());assert.equal(processInfo[2],executable);facts.native.sameOwnedExecutable=true;
  operation='control-scenario';
  await until(()=>js('document.querySelector("#mouse-avatar-picker")?.open'),'fresh avatar');
  await click('#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="cancel"]','initial-avatar-cancel');
  await until(()=>js('!document.querySelector("#mouse-avatar-picker").open'),'avatar dismissed');
  const registered=await js('MouseNative.account("register",'+JSON.stringify({name:'Mouse91 owned Control fixture',password:ordinaryPassword,email:'control91@example.invalid'})+').then(r=>({phase:r.state.phase,id:r.state.accountId,recoveryPending:r.state.recoveryPending}))');
  assert.deepEqual(registered,{phase:'authenticated',id:2,recoveryPending:true});
  await js('MouseNative.account("ack-recovery").then(()=>true)');await assertPersonal();
  await checkpoint('baseline');
  const rooms=roomIdentity(await js('MouseNative.desktops("state")'));
  await click('#settings-button','settings-open');
  await click('#settings-profile-open','account-open');
  await until(()=>js('!!document.querySelector("#mouse-account-another:not([hidden])")'),'other ID entry');
  await click('#mouse-account-another','owner-entry');
  await type('#mouse-login-id','1');
  await until(()=>js('!!document.querySelector("#mouse-login-key")'),'owner key');
  await type('#mouse-login-password',password);await type('#mouse-login-key',key);
  await click('#mouse-account-login button[type="submit"]','owner-sign-in');
  await waitControl();facts.ownerChart=await waitGraph();
  const dashboard=await js('MouseNative.account("control-dashboard").then(d=>({accountId:d.accountId,role:d.role,expiresAt:d.expiresAt,accounts:d.accounts}))');
  assert.equal(dashboard.role,'owner');assert.equal(dashboard.accountId,1);assert.equal(dashboard.accounts,1);
  await type('#mouse-control-name','Unsaved native Control draft');
  const loginsBefore=requests.filter(r=>r.path==='/v1/accounts/control/login').length;
  const logoutsBefore=requests.filter(r=>r.path==='/v1/accounts/control/logout').length;
  facts.fullscreen=[];
  for(const fullscreen of [true,false]){
   await click('.traffic-space [data-window="zoom"]',fullscreen?'enter-fullscreen':'leave-fullscreen');
   await until(()=>js('MouseNative.chrome().then(s=>s.fullscreen==='+fullscreen+')'),'native fullscreen '+fullscreen);
   await waitControl();await waitGraph();await assertPersonal();
   const after=await js('MouseNative.account("control-dashboard").then(d=>({accountId:d.accountId,role:d.role,expiresAt:d.expiresAt,accounts:d.accounts}))');
   assert.deepEqual(after,dashboard);
   assert.equal(await js('document.querySelector("#mouse-control-name").value'),'Unsaved native Control draft');
   await checkpoint(fullscreen?'fullscreen-enter':'fullscreen-leave');
   facts.fullscreen.push({fullscreen,sessionRetained:true,draftRetained:true,personalIdentityPreserved:true,sameSessionFamily:true,at:Date.now()});
  }
  assert.equal(requests.filter(r=>r.path==='/v1/accounts/control/login').length,loginsBefore);
  assert.equal(requests.filter(r=>r.path==='/v1/accounts/control/logout').length,logoutsBefore);
  facts.owner={loginCount:loginsBefore,unintendedLogoutCount:0,ordinaryId:2,accountId:1,role:'owner'};
  const user=await js('MouseNative.account("control-user",{id:2}).then(u=>({id:u.id,revision:u.revision,canViewControl:u.canViewControl}))');
  assert.equal(user.canViewControl,false);
  const granted=await js('MouseNative.account("control-operate",'+JSON.stringify({id:2,revision:user.revision,request:randomUUID(),action:'control-view',value:true})+').then(u=>({id:u.id,revision:u.revision,canViewControl:u.canViewControl}))');
  assert.equal(granted.canViewControl,true);
  await click('#mouse-control-exit','owner-exit');
  await until(()=>js('document.querySelector("#mouse-control").hidden'),'owner closed');await assertPersonal();
  await checkpoint('owner-exit');
  // Reopen the account section to refresh its public benefits/permission state.
  await click('#settings-dialog .settings-close','settings-close');
  await click('#settings-button','settings-reopen');await click('#settings-profile-open','account-reopen');
  await until(()=>js('!!document.querySelector("#mouse-account-control-view")'),'viewer entry');
  await click('#mouse-account-control-view','viewer-enter');await waitControl();facts.viewerChart=await waitGraph();
  const viewed=await js('MouseNative.account("control-dashboard").then(d=>({accountId:d.accountId,viewerId:d.viewerId,role:d.role}))');
  assert.deepEqual(viewed,{accountId:1,viewerId:2,role:'viewer'});
  assert.equal(await js('!!document.querySelector("#mouse-control-role")&&!document.querySelector("#mouse-control-profile")&&!document.querySelector("#mouse-control-revoke")'),true);
  const denied=[];
  for(const [action,payload] of [
   ['control-profile',{name:'Not permitted'}],['control-revoke-others',{}],
   ['control-operate',{id:2,revision:granted.revision,request:randomUUID(),action:'control-view',value:false}],
   ['control-edit',{country:'*',action:'publish',revision:0,tiles:[],request:randomUUID()}],
  ]){
   const result=await js('MouseNative.account('+JSON.stringify(action)+','+JSON.stringify(payload)+').then(()=>false,()=>true)');assert.equal(result,true);denied.push(action);
  }
  await click('#mouse-control-tab-people','viewer-people');
  await type('#ct-user-id','2');await click('#mouse-control-people form button[type="submit"]','viewer-user-find');
  await until(()=>js('document.querySelector("#mouse-control-people .ct-stack")?.textContent.includes("Mouse ID 2")'),'viewer user details');
  assert.equal(await js('[...document.querySelectorAll("#mouse-control-people button")].every(b=>b.type==="submit")'),true);
  await click('#mouse-control-tab-tiles','viewer-recommendations');
  await until(()=>js('!!document.querySelector("#mouse-control-tiles select")'),'viewer recommendations');
  assert.equal(await js('!document.querySelector("#mouse-control-tiles input, #mouse-control-tiles textarea")'),true);
  await checkpoint('viewer-read');
  assert.deepEqual(roomIdentity(await js('MouseNative.desktops("state")')),rooms);
  await click('#mouse-control-tab-overview','viewer-overview');await waitGraph();
  // A second, independent owner session revokes the grant through real HTTP.
  const ownerDevice=device('Independent fixture owner'),context={ip:'127.0.0.1'};
  const c=challenge(service,ownerDevice,'login',{id:1,context});
  const keySignature=require('node:crypto').sign(null,Buffer.from('MouseControl/v1:'+c.challengeId),owner.privateKey).toString('base64');
  const response=await fetch(origin+'/v1/accounts/control/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({challengeId:c.challengeId,signature:c.signature,password,keySignature})});
  assert.equal(response.status,200);const ownerSession=await response.json();
  const revoked=await fetch(origin+'/v1/accounts/control/operate',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+ownerSession.accessToken},body:JSON.stringify({id:2,revision:granted.revision,request:randomUUID(),action:'control-view',value:false})});
  assert.equal(revoked.status,200);assert.equal((await revoked.json()).canViewControl,false);
  await click('#mouse-control-refresh','viewer-refresh-after-revoke');
  await until(()=>js('document.querySelector("#mouse-control").hidden'),'revoked viewer closed');await assertPersonal();
  await checkpoint('viewer-revoked');
  facts.viewer={role:'viewer',viewerId:2,entryWithoutOwnerCredentials:true,mutationsDenied:denied,revokedOnNextRequest:true,personalIdentityPreserved:true,sameSessionFamily:true};
  await js('MouseNative.window("quit")').catch(()=>{});
  await until(()=>!!nativeExit,'native exit');assert.deepEqual(await exited,{code:0,signal:null});
  facts.native.exit=nativeExit;facts.passed=true;facts.completedAt=Date.now();persist();
  console.log('MOUSE_691_CONTROL_NATIVE_OK');
 }catch(error){facts.failure={type:error.name,operation,evaluation,stage:error.message.replaceAll(password,'[redacted]').replaceAll(key,'[redacted]').replaceAll(ordinaryPassword,'[redacted]').slice(0,500)};persist();throw error;}
 finally{
  shell?.close();
  if(child&&!nativeExit){child.kill('SIGTERM');await Promise.race([exited,sleep(5000)]);if(!nativeExit){child.kill('SIGKILL');await Promise.race([exited,sleep(5000)]);}}
  server.closeAllConnections();await new Promise(resolve=>server.close(resolve));service.close();
  const sanitized=appOutput.replaceAll(password,'[redacted]').replaceAll(key,'[redacted]').replaceAll(ordinaryPassword,'[redacted]');
  fs.writeFileSync(path.join(output,'control-native-app.log'),sanitized,{mode:0o600});
 }
}
module.exports={issuedResponse,ordinaryLedger,personalSnapshot,personalContinuity};
if(require.main===module)main().catch(error=>{console.error('Control native fixture failed: '+error.name);process.exitCode=1;});
