'use strict';
// Drive the unmodified installed application through its real preload and UI.
// The identity service, accounts, credentials, profile and keychain are CI-owned
// fixtures. No production endpoint, user credential or renderer IPC is replaced.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const cp=require('node:child_process'),net=require('node:net');
const {randomBytes,randomUUID,generateKeyPairSync,createHash}=require('node:crypto');
const {IdentityService}=require('../services/mouse-identity/service.cjs');
const {createIdentityServer}=require('../services/mouse-identity/http.cjs');
const {device,challenge}=require('../services/mouse-identity/test/helpers.cjs');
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
function fileIdentity(file){const info=fs.lstatSync(file);assert.ok(info.isFile()&&!info.isSymbolicLink());return{size:info.size,sha256:hash(fs.readFileSync(file))};}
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
 const requests=[],handlers=server.listeners('request');server.removeAllListeners('request');
 server.on('request',(req,res)=>{
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  // Only status and route are archived, never a body, token, query or header.
  const row={method:req.method,path:pathname,status:0,at:Date.now()};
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
  requests,inputs:[],startedAt:Date.now()};
 const persist=()=>fs.writeFileSync(path.join(output,'control-native.json'),JSON.stringify(facts,null,2)+'\n',{mode:0o600});
 let child,shell,exited,appOutput='',nativeExit,operation='launch',evaluation=0;
 const targets=async()=>{try{const response=await fetch('http://127.0.0.1:'+debugPort+'/json/list',{signal:AbortSignal.timeout(1000)});return response.ok?response.json():[];}catch{return[];}};
 const js=expression=>evaluate(shell,expression,++evaluation);
 const click=async(selector,label=selector)=>{
  const selected=JSON.stringify(selector);
  await until(()=>js('(()=>{const e=document.querySelector('+selected+');if(!e||e.disabled)return false;e.scrollIntoView({block:"center",inline:"center",behavior:"instant"});return true;})()'),'control '+label);
  await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  const point=await until(()=>js('(()=>{const e=document.querySelector('+selected+'),r=e?.getBoundingClientRect();if(!r||!r.width||!r.height)return false;const p={x:r.x+r.width/2,y:r.y+r.height/2},hit=document.elementFromPoint(p.x,p.y);return hit&&(e===hit||e.contains(hit))?p:false;})()'),'hit '+label);
  await js('(()=>{globalThis.__control91Input=[];const selector='+selected+';globalThis.__control91Observe=e=>{if(e.target.closest?.(selector))__control91Input.push({type:e.type,trusted:e.isTrusted});};document.addEventListener("click",__control91Observe,true);return true;})()');
  try{
   await shell.send('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
   for(const type of ['mousePressed','mouseReleased'])await shell.send('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});
   const events=await until(()=>js('__control91Input.some(e=>e.type==="click"&&e.trusted)?__control91Input:false'),'trusted click '+label);
   facts.inputs.push({label,selector,events,at:Date.now()});
  }finally{await js('document.removeEventListener("click",__control91Observe,true);delete globalThis.__control91Observe;delete globalThis.__control91Input;true').catch(()=>{});}
 };
 const type=async(selector,value)=>{
  await js('(()=>{const e=document.querySelector('+JSON.stringify(selector)+');if(!e||e.disabled)throw Error();e.focus();e.select();return true;})()');
  await shell.send('Input.insertText',{text:value});
 };
 const state=()=>js('MouseNative.account("state").then(s=>({phase:s.phase,accountId:s.accountId,recoveryPending:s.recoveryPending}))');
 const waitControl=()=>until(()=>js('!!document.querySelector("#mouse-control:not([hidden]) #mouse-control-exit")'),'Control mounted');
 const waitGraph=()=>until(async()=>{
  const value=await js('({count:document.querySelectorAll("#mouse-control-ops .ct-graph .ct-bar").length,failure:document.querySelector("#mouse-control-ops [data-failure]")?.dataset.failure||null})');
  if(value.failure)throw Error('Control overview '+value.failure+' failed in installed renderer');
  return value.count===7&&value;
 },'live chart');
 const assertPersonal=async()=>assert.deepEqual(await state(),{phase:'authenticated',accountId:2,recoveryPending:false});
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
  const session=path.join(profile,'mouse-account/session.json'),personalSession=fileIdentity(session);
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
   assert.deepEqual(fileIdentity(session),personalSession);
   facts.fullscreen.push({fullscreen,sessionRetained:true,draftRetained:true,personalSessionUnchanged:true,at:Date.now()});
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
  assert.deepEqual(fileIdentity(session),personalSession);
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
  await assertPersonal();assert.deepEqual(fileIdentity(session),personalSession);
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
  facts.viewer={role:'viewer',viewerId:2,entryWithoutOwnerCredentials:true,mutationsDenied:denied,revokedOnNextRequest:true,ordinarySessionRetained:true};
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
main().catch(error=>{console.error('Control native fixture failed: '+error.name);process.exitCode=1;});
