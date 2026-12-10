'use strict';

// The immutable predecessor is driven only through its existing trusted IPC
// and an owned loopback debugger. No ASAR/profile credential is patched. CDP
// input is explicitly distinct from the separate native User32 owner gate.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),sync=require('node:fs'),path=require('node:path');
const cp=require('node:child_process'),net=require('node:net'),crypto=require('node:crypto');
const {avatarStartupMonitor,validateAvatarPrompt}=require('./mouse665-windows-profile-upgrade.cjs');
const appearanceUpgrade=require('./mouse665-windows-appearance-upgrade.cjs');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const MAGIC='MOUSE-PASSWORD-VAULT-1\n';
const names={write:'account-upgrade56.json',read:'account-upgrade65.json'};
async function until(read,label,ms=20000,deadline){
 const end=deadline===undefined?Date.now()+ms:deadline;let last='not ready';
 while(Date.now()<end){
  try{const value=await read();if(Date.now()>=end)break;if(value)return value;}catch(error){last=error.name;}
  const remaining=end-Date.now();if(remaining<=0)break;await sleep(Math.min(100,remaining));
 }
 throw Error(label+' ('+last+')');
}
async function connect(url){
 assert.match(url,/^ws:\/\/127\.0\.0\.1:\d+\//);const socket=new WebSocket(url),pending=new Map();let sequence=0;
 await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
 socket.addEventListener('message',event=>{const value=JSON.parse(event.data),entry=pending.get(value.id);if(!entry)return;pending.delete(value.id);clearTimeout(entry.timer);value.error?entry.reject(Error('Owned debugger command failed')):entry.resolve(value.result);});
 socket.addEventListener('close',()=>{for(const entry of pending.values()){clearTimeout(entry.timer);entry.reject(Error('Owned debugger closed'));}pending.clear();});
 return{close:()=>socket.close(),send:(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('Owned debugger command timed out: '+method));},10000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));})};
}
async function evaluate(client,expression){const result=await client.send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw Error('Installed fixture expression rejected (contents redacted)');return result.result.value;}
async function fileFact(file){const stat=await fs.lstat(file);assert.ok(stat.isFile()&&!stat.isSymbolicLink());const bytes=await fs.readFile(file);return{size:bytes.length,sha256:sha(bytes)};}
async function primaryFact(file){const stat=await fs.lstat(file);assert.ok(stat.isFile()&&!stat.isSymbolicLink());const bytes=await fs.readFile(file);assert.equal(bytes.subarray(0,MAGIC.length).toString(),MAGIC);const doc=JSON.parse(bytes.subarray(MAGIC.length).toString());return{size:bytes.length,sha256:sha(bytes),format:1,accountId:doc.accountId??null};}
function slimAccount(value){return{phase:value.phase,accountId:value.accountId,recoveryPending:value.recoveryPending,busy:value.busy};}
function registrationExpression(payload){return'MouseNative.account("register",'+JSON.stringify(payload)+').then(({state:s})=>({accountId:s.accountId,phase:s.phase,recoveryPending:s.recoveryPending}))';}
function revealExpression(entry,secret){
 // Match the manager's session row action: one explicit key opens the vault,
 // then each reveal receives its own short-lived, single-use entry grant.
 const authorization={id:entry.id,purpose:'reveal',origin:entry.origin};
 return'MouseNative.passwords("authorize",'+JSON.stringify(authorization)+').then(async grant=>{if(grant?.authorized!==true)throw Error("Installed reveal authorization was not granted");const value=await MouseNative.passwords("reveal",'+JSON.stringify({id:entry.id})+');return{authorized:grant.authorized,matches:value.password==='+JSON.stringify(secret)+',length:value.password.length};})';
}
function savePromptState(){
 const dialog=document.querySelector('#password-save-prompt'),button=document.querySelector('#password-save-now'),rect=button?.getBoundingClientRect();
 let passive;
 try{
  const known=new Set(['mouse-avatar-picker','settings-dialog','choice-dialog','mouse-account-dialog','mouse-welcome-dialog','mouse-password-dialog','password-save-prompt']);
  const dialogs=document.querySelectorAll('dialog[open]'),choice=(value,allowed)=>allowed.includes(value)?value:null;
  passive={schema:1,observedAt:Date.now(),readyState:choice(document.readyState,['loading','interactive','complete']),
   mouseReady:choice(document.documentElement.dataset.mouseReady,['true','false','error']),visibility:choice(document.visibilityState,['visible','hidden']),
   openDialogCount:dialogs.length,openDialogs:Array.from(dialogs).slice(0,16).map(value=>({id:known.has(value.id)?value.id:'other',modal:value.matches(':modal')}))};
 }catch{passive={schema:1,unavailable:true};}
 return{offer:globalThis.__mouse665SaveOffer||null,
  prompt:{open:dialog?.open===true,inputs:dialog?.querySelectorAll('input').length,managerOpen:document.querySelector('#mouse-password-dialog')?.open===true},
  ready:dialog?.open===true&&!dialog.hidden&&!!button&&!button.hidden&&!button.disabled&&rect?.width>0&&rect?.height>0,passive};
}
async function accountAvatarState(){
 const profile=await MouseNative.profile('state'),picker=document.querySelector('#mouse-avatar-picker');
 const button=picker?.querySelector('.avatar-picker-footer [data-avatar-action="cancel"]'),rect=button?.getBoundingClientRect();
 return{profile,picker:{present:!!picker,open:picker?.open===true,modal:picker?.matches(':modal')===true,
  cancelReady:!!button&&!button.hidden&&!button.disabled&&rect?.width>0&&rect?.height>0}};
}
function accountAvatarObservation(value){
 assert.ok(value?.profile&&typeof value.profile==='object'&&!Array.isArray(value.profile));
 const {avatarChoicePending,...preserved}=value.profile;assert.equal(typeof avatarChoicePending,'boolean');
 assert.ok(value.picker&&['present','open','modal','cancelReady'].every(key=>typeof value.picker[key]==='boolean'));
 const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
 return{profile:{avatarChoicePending,avatarPresent:value.profile.avatar!==null,preservedSha256:sha(JSON.stringify(canonical(preserved)))},picker:{...value.picker}};
}
async function settleAccountAvatar({read,click,until,receipt,now=Date.now}){
 const selector='#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="cancel"]',startedAt=now(),deadline=startedAt+20000;
 Object.assign(receipt,{schema:1,method:'owned loopback CDP first-run Skip',startedAt,deadlineAt:deadline,performed:false,complete:false});
 const initial=receipt.initial=await read();assert.equal(initial.picker.present,true,'Installed account avatar picker must exist');
 if(!initial.profile.avatarChoicePending){
  assert.equal(initial.picker.open,false,'An ordinary avatar editor is not the first-run offer');assert.equal(initial.picker.modal,false);
  receipt.after=await read();assert.deepEqual(receipt.after,initial);assert.ok(now()<deadline,'Initial avatar observation stays within its one deadline');receipt.complete=true;receipt.completedAt=now();return receipt;
 }
 assert.equal(initial.profile.avatarPresent,false,'An existing avatar must never be dismissed as a first-run offer');
 // mouseReady precedes the shipped promptAvatar profile read and modal show.
 // Observe that single pending offer; never call promptAvatar or showModal.
 receipt.before=await until(async()=>{const value=await read();receipt.lastObserved=value;assert.deepEqual(value.profile,initial.profile);
  return value.picker.present&&value.picker.open&&value.picker.modal&&value.picker.cancelReady&&value;
 },'initial account avatar offer is visible',20000,deadline);
 assert.ok(now()<deadline,'Initial avatar Skip stays within its one deadline');
 receipt.input={selector,source:'CDP Input.dispatchMouseEvent',postedAt:now()};receipt.input.events=await click(selector);receipt.input.completedAt=now();
 assert.deepEqual(receipt.input.events,[{type:'click',trusted:true,selector}],'One trusted first-run Skip click is required');receipt.performed=true;
 receipt.after=await until(async()=>{const value=await read();receipt.lastObserved=value;
  assert.equal(value.profile.preservedSha256,initial.profile.preservedSha256,'First-run Skip changed account profile presentation or identity');
  return !value.profile.avatarChoicePending&&!value.profile.avatarPresent&&value.picker.present&&!value.picker.open&&!value.picker.modal&&value;
 },'initial account avatar Skip persists and closes',20000,deadline);
 receipt.complete=true;receipt.completedAt=now();return receipt;
}
// The installed fixture owns the single User32 Skip. CDP only observes it.
// Attach the marker monitor at spawn: the click may predate CDP attachment.
async function observeSignedAvatar({session,profile,read,receipt,wait=until,now=Date.now}){
 const {pid}=receipt,startedAt=now(),deadlineAt=startedAt+20000;
 assert.equal(session.label,'signed-read');assert.equal(session.child.pid,pid);
 Object.assign(receipt,{schema:1,method:'installed User32 first-run Skip',startedAt,deadlineAt,performed:false,complete:false});
 await wait(()=>!session.closed&&session.avatarStartup.completed(),'installed signed-in avatar startup marker',20000,deadlineAt);
 receipt.mainCompleted=true;
 const file=path.join(profile,'mouse-660-avatar-prompt-'+pid+'.json');
 const stat=await fs.lstat(file);
 assert.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1&&stat.size>0&&stat.size<=1024*1024);
 const raw=await fs.readFile(file);assert.equal(raw.length,stat.size);
 receipt.native=validateAvatarPrompt(JSON.parse(raw),pid);
 receipt.performed=true;
 receipt.after=await read();
 assert.equal(receipt.after.profile.avatarChoicePending,false);assert.equal(receipt.after.profile.avatarPresent,false);
 assert.deepEqual(receipt.after.picker,{present:true,open:false,modal:false,cancelReady:false});
 assert.deepEqual(await read(),receipt.after,'Closed signed-in avatar state must remain stable');
 receipt.completedAt=now();assert.ok(!session.closed&&receipt.completedAt<deadlineAt);
 receipt.complete=true;return receipt;
}
function slimRooms(value){return{active:value.active,items:value.items.map(row=>({id:row.id,name:row.name,tree:row.tree,slots:row.slots,aiOpen:row.aiOpen,aiId:row.aiId,tabs:row.tabs.map(tab=>({id:tab.id,url:tab.url,lane:tab.lane,placed:tab.placed}))}))};}
function sameDocuments(before,after){assert.deepEqual(after.map(({targetId,timeOrigin,...value})=>value),before.map(({targetId,timeOrigin,...value})=>value));}
function sameLiveDocuments(before,after){assert.deepEqual(after,before);}
async function privateJSON(file,value){const handle=await fs.open(file,'w',0o600);try{await handle.writeFile(JSON.stringify(value)+'\n');await handle.sync();}finally{await handle.close();}}
function nativeProcess(value){const {shell,identity,...fact}=value;return fact;}
async function main(){
 const input=JSON.parse(process.argv[2]||'{}');assert.equal(process.env.CI,'true');assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');
 assert.ok(['write','read'].includes(input.mode));assert.equal(input.version,input.mode==='write'?'6.0.56':'6.0.65');
 for(const key of ['executable','profile','output','state','descriptor'])assert.ok(path.isAbsolute(input[key]||''),key+' must be absolute');
 const root=path.resolve(process.env.RUNNER_TEMP||'');for(const key of ['profile','state','descriptor'])assert.ok(path.resolve(input[key]).startsWith(root+path.sep));
 assert.equal(path.dirname(input.state),path.dirname(input.descriptor));assert.ok(!input.state.startsWith(path.resolve(input.output)+path.sep));
 const descriptorStat=await fs.lstat(input.descriptor);assert.ok(descriptorStat.isFile()&&!descriptorStat.isSymbolicLink()&&descriptorStat.size<=262144);
 const fixture=JSON.parse(await fs.readFile(input.descriptor,'utf8'));assert.equal(fixture.fixtureOnly,true);assert.equal(new URL(fixture.origin).hostname,'127.0.0.1');assert.equal(new URL(fixture.controlURL).origin,fixture.origin);assert.equal(fixture.password.length,15);
 const prior=input.mode==='read'?JSON.parse(await fs.readFile(input.state,'utf8')):null;
 const report={schema:1,fixtureOnly:true,mode:input.mode,version:input.version,platform:process.platform,arch:process.arch,method:'actual installed application, trusted native IPC and owned loopback CDP input',physicalUserInputVerified:false,source:input.source,execution:input.execution,package:input.package,installed:input.installed,startedAt:Date.now(),ok:false};
 await fs.mkdir(input.output,{recursive:true});await fs.mkdir(input.profile,{recursive:true,mode:0o700});
 if(input.mode==='write'){const control=path.join(input.profile,'mouse-account');await fs.mkdir(control,{recursive:true,mode:0o700});await fs.writeFile(path.join(control,'onboarding.json'),JSON.stringify({v:1,locale:'ru',completed:true}),{flag:'wx',mode:0o600});}
 const port=await new Promise((resolve,reject)=>{const server=net.createServer();server.once('error',reject);server.listen(0,'127.0.0.1',()=>{const value=server.address().port;server.close(()=>resolve(value));});});
 const origin=fixture.pageOrigin||fixture.origin,env={...process.env,CI:'true',MOUSE_TEST_PROFILE:input.profile,MOUSE_ACCOUNT_ORIGIN:fixture.origin,MOUSE_ACCOUNT_PUBLIC_KEY:fixture.publicKey};
 for(const key of ['GH_TOKEN','GITHUB_TOKEN','ELECTRON_RUN_AS_NODE','APPIMAGE','APPDIR'])delete env[key];
 const controls=[],sessions=[],clients=[];let live,accountId=prior?.accountId,directory=prior?.directory;
 const save=()=>privateJSON(path.join(input.output,names[input.mode]),report);
 const control=async deny=>{const response=await fetch(fixture.controlURL,{method:'POST',headers:{Authorization:'Bearer '+fixture.controlToken,'Content-Type':'application/json'},body:JSON.stringify({deny})});assert.equal(response.ok,true);const value=await response.json();assert.equal(value.deny,deny);const row={deny,at:Date.now()};controls.push(row);return row;};
 const targets=async()=>{const response=await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1500)});assert.equal(response.ok,true);return response.json();};
 const debuggerPID=async()=>{const response=await fetch('http://127.0.0.1:'+port+'/json/version',{signal:AbortSignal.timeout(1500)});assert.equal(response.ok,true);const browser=await connect((await response.json()).webSocketDebuggerUrl);try{const list=(await browser.send('SystemInfo.getProcessInfo')).processInfo.filter(row=>row.type==='browser');assert.equal(list.length,1);assert.ok(Number.isSafeInteger(list[0].id)&&list[0].id>0);return list[0].id;}finally{browser.close();}};
 const processFact=async(pid,label)=>{
  assert.ok(['register','relaunched','signed-write','signed-read'].includes(label));
  const name='account-upgrade'+input.version.split('.').at(-1)+'-'+label;
  const requestFile=name+'-entry.json',requestPath=path.join(input.output,requestFile);
  const request={schema:1,version:input.version,mode:input.mode,label,pid,executable:input.executable,profile:input.profile,source:input.source,execution:input.execution,package:input.package,installed:input.installed,requestedAt:Date.now()};
  const data=JSON.stringify(request)+'\n',temporary=requestPath+'.tmp';const handle=await fs.open(temporary,'wx',0o600);try{await handle.writeFile(data);await handle.sync();}finally{await handle.close();}await fs.rename(temporary,requestPath);
  const observed=await until(async()=>{try{return JSON.parse(await fs.readFile(path.join(input.output,name+'-observed.json'),'utf8'));}catch(error){if(error.code==='ENOENT')return null;throw error;}},'held Windows kernel process observation',10000);
  assert.equal(observed.source,'Windows GetProcessTimes held handle');assert.equal(observed.ownerScope.version,'6.0.65');assert.equal(observed.ownerScope.platform,'win32');
  assert.equal(observed.pid,pid);assert.equal(observed.executable,input.executable);assert.equal(observed.profile,input.profile);assert.equal(observed.entrySha256,sha(data));assert.equal(observed.handleHeld,true);assert.equal(observed.label,label);
  assert.equal(observed.processIdentity.pid,pid);assert.match(observed.processIdentity.creationTime100ns,/^[1-9][0-9]{0,19}$/);assert.equal(observed.processIdentity.userSID,observed.process.userSID);
  return observed;
 };
 const witnessedExit=async fact=>{
  const name='account-upgrade'+input.version.split('.').at(-1)+'-'+fact.label+'-termination.json';
  const value=await until(async()=>{try{return JSON.parse(await fs.readFile(path.join(input.output,name),'utf8'));}catch(error){if(error.code==='ENOENT')return null;throw error;}},'original Windows kernel handle termination',25000);
  assert.equal(value.source,'Windows GetProcessTimes held handle');assert.deepEqual(value.processIdentity,fact.processIdentity);assert.equal(value.entrySha256,fact.entrySha256);assert.equal(value.observed,true);assert.equal(value.exitCode,0);assert.equal(value.handleHeld,true);assert.equal(value.terminationUsed,false);
  return value;
 };
 const attach=async(expectedPid,label)=>{
  const target=await until(async()=>{const values=await targets();return values.find(row=>/\/mouse\/index\.html$/.test(row.url));},'installed Mouse shell');const shell=await connect(target.webSocketDebuggerUrl);clients.push(shell);
  await until(()=>evaluate(shell,'document.documentElement.dataset.mouseReady==="true"&&!!globalThis.MouseTest'),'installed shell ready');
  const identity=await evaluate(shell,'({version:MouseNative.version,platform:MouseNative.platform,arch:MouseNative.arch,test:MouseNative.test})');assert.deepEqual(identity,{version:input.version,platform:'win32',arch:'x64',test:true});
  const pid=await debuggerPID();if(expectedPid)assert.equal(pid,expectedPid);return{shell,identity,...await processFact(pid,label)};
 };
 const launch=async label=>{
  const logName='account-upgrade'+input.version.split('.').at(-1)+'-'+label+'-app.log',log=sync.createWriteStream(path.join(input.output,logName),{flags:'wx'});
  const child=cp.spawn(input.executable,['--remote-debugging-port='+port,'--remote-debugging-address=127.0.0.1'],{env,stdio:['ignore','pipe','pipe']});child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false});
  const row={label,child,log,logName,closed:false};
  if(label==='signed-read')row.avatarStartup=avatarStartupMonitor(child);
  row.exited=new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>{row.closed=true;row.exit={code,signal};resolve(row.exit);});});sessions.push(row);live=await attach(child.pid,label);row.observation=live;return row;
 };
 const waitExit=async row=>{let timer;const value=await Promise.race([row.exited,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Native installed lifecycle did not exit')),25000);})]).finally(()=>clearTimeout(timer));assert.deepEqual(value,{code:0,signal:null});await witnessedExit(row.observation);return value;};
 const quit=async shell=>{await evaluate(shell,'MouseNative.window("quit")').catch(error=>{if(!/closed|redacted/i.test(error.message))throw error;});};
 const click=async(client,selector)=>{
  const point=await evaluate(client,'(()=>{const e=document.querySelector('+JSON.stringify(selector)+');if(!e)return null;e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect();return r.width>0&&r.height>0?{x:r.x+r.width/2,y:r.y+r.height/2}:null;})()');assert.ok(point,'Fixture control visible');
  await client.send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});await client.send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});
 };
 const closeAvatar=async()=>{
  const receipt={pid:live.pid,version:input.version};(report.initialAvatars??=[]).push(receipt);
  if(input.version==="6.0.56"){
   // Published56 predates the avatar picker. Never introduce a65 setup action into its immutable runtime.
   try{receipt.pickerPresent=await evaluate(live.shell,'!!document.querySelector("#mouse-avatar-picker")');assert.equal(receipt.pickerPresent,false);receipt.method="published56 picker absence observation";receipt.performed=false;receipt.complete=true;return receipt;}finally{await save();}
  }
  assert.equal(input.version,"6.0.65");
  try{return await observeSignedAvatar({session:sessions.at(-1),profile:input.profile,receipt,
   read:async()=>accountAvatarObservation(await evaluate(live.shell,'('+accountAvatarState.toString()+')()'))});}
  finally{await save();}
 };
 const account=async()=>slimAccount(await evaluate(live.shell,'MouseNative.account("state")'));
 const vault=()=>evaluate(live.shell,'MouseNative.passwords("state")');
 const page=async url=>{const target=await until(async()=>(await targets()).find(row=>row.url===url),'committed owned fixture page');const client=await connect(target.webSocketDebuggerUrl);clients.push(client);await until(()=>evaluate(client,'location.href==='+JSON.stringify(url)+'&&document.readyState==="complete"'),'fixture document commit');return{client,targetId:target.id};};
 const snapshot=async pages=>{
  const out=[];for(const {id,url}of pages){const target=await page(url),value=await evaluate(target.client,'({url:location.href,fixture:globalThis.mouse665ChatFixture===true,timeOrigin:performance.timeOrigin,local:localStorage.getItem("mouse665upgrade"),draft:document.querySelector("#mouse665-draft")?.value,cookie:document.cookie})');assert.equal(value.fixture,true);const cookie=value.cookie.split(';').map(s=>s.trim()).find(s=>s.startsWith('mouse665upgrade='));assert.ok(cookie);out.push({id,targetId:target.targetId,url:value.url,timeOrigin:value.timeOrigin,localSha256:sha(value.local||''),cookieSha256:sha(cookie),draftSha256:sha(value.draft||'')});target.client.close();}
  return out;
 };
 const rooms=async()=>slimRooms(await evaluate(live.shell,'MouseNative.desktops("state")'));
 const nativeTabs=async()=>{const state=await evaluate(live.shell,'MouseNative.browser("state")');return state.tabs.map(({id,url})=>({id,url}));};
 const saveForm=async(username,password,locked)=>{
  const before=await vault();report.saveFormObservation={stage:'vault-before',expectedLocked:locked,unlockedBefore:before.unlocked===true,saveWithoutUnlock:before.saveWithoutUnlock===true};
  assert.equal(before.unlocked,!locked,'Save form starts with the expected vault unlock state');if(locked)assert.equal(before.saveWithoutUnlock,true,'Locked account supports saving without another key');
  const original=await evaluate(live.shell,'({tree:MouseTest.model.tree,slots:MouseTest.model.slots,active:MouseTest.model.active,classicTabId:MouseTest.model.classicTabId,focusPane:MouseTest.model.focusPane,focusAI:MouseTest.model.focusAI,aiOpen:MouseTest.model.aiOpen})');
  await evaluate(live.shell,'globalThis.__mouse665SaveOffer=null;globalThis.__mouse665SaveOff?.();globalThis.__mouse665SaveOff=MouseNative.onPasswords(e=>{if(e.kind==="save")globalThis.__mouse665SaveOffer={id:e.id,origin:e.origin,username:e.username,accountLoginRequired:e.accountLoginRequired};});true');
  const url=origin+'/fixture/upgrade-login',opened=await evaluate(live.shell,'MouseTest.openPage('+JSON.stringify(url)+')');assert.ok(opened?.id);const entry=await page(url);
  try{
   await evaluate(entry.client,'globalThis.__mouse665Input=[];document.addEventListener("input",e=>__mouse665Input.push({type:e.type,id:e.target.id,trusted:e.isTrusted}),true);document.addEventListener("submit",e=>__mouse665Input.push({type:e.type,id:e.target.id,trusted:e.isTrusted}),true);true');
   await click(entry.client,'#owned65-user');await entry.client.send('Input.insertText',{text:username});await click(entry.client,'#owned65-password');await entry.client.send('Input.insertText',{text:password});await click(entry.client,'#owned65-submit');
   // The main-owned candidate event precedes the renderer's asynchronous overlay
   // acquisition. Read both in one renderer turn, under the original single
   // candidate deadline; a candidate alone cannot authorize an early click.
   const shown=await until(async()=>{const value=await evaluate(live.shell,'('+savePromptState.toString()+')()');report.saveFormObservation={...report.saveFormObservation,stage:'await-prompt',candidateReceived:!!value.offer,prompt:value.prompt,saveReady:value.ready,passive:value.passive};return value.offer&&value.ready?value:null;},'real page save candidate and actual visible dialog');
   const {offer,prompt}=shown;assert.equal(offer.origin,origin,'Save candidate has the owned origin');assert.equal(offer.username,username,'Save candidate has the submitted username');assert.equal(offer.accountLoginRequired,false,'Signed predecessor can offer password saving');
   const events=await evaluate(entry.client,'globalThis.__mouse665Input');report.saveFormObservation={...report.saveFormObservation,stage:'trusted-input',events};await save();assert.ok(events.some(e=>e.type==='submit'&&e.trusted),'Real submitted form has a trusted submit event');for(const id of ['owned65-user','owned65-password'])assert.ok(events.some(e=>e.type==='input'&&e.id===id&&e.trusted),'Real submitted form has trusted input for '+id);
   assert.equal(prompt.open,true,'Actual save dialog is open');assert.equal(prompt.inputs,0,'Save offer does not ask for the vault key');assert.equal(prompt.managerOpen,false,'Save offer does not open the password manager');
   // The existing Save button consumes the main-owned form candidate through
   // real native IPC. Waiting for its dismissal also proves the write finished.
   await click(live.shell,'#password-save-now');await until(()=>evaluate(live.shell,'!document.querySelector("#password-save-prompt").open'),'explicit save acknowledgement');
   const after=await vault();report.saveFormObservation={...report.saveFormObservation,stage:'vault-after',unlockedAfter:after.unlocked===true};assert.equal(after.unlocked,!locked,'Saving preserves the vault unlock state');
   return{origin,username,events,prompt,lockedBefore:!before.unlocked,lockedAfter:!after.unlocked,saved:true,method:'trusted CDP page input and the real Save button'};
  }finally{entry.client.close();await evaluate(live.shell,'MouseNative.browser("close",{id:'+JSON.stringify(opened.id)+'})');await evaluate(live.shell,'Object.assign(MouseTest.model,'+JSON.stringify(original)+');MouseTest.renderTree();MouseTest.applySide();MouseTest.requestLayout();MouseTest.save().then(()=>MouseFlush()).then(()=>true)');}
 };
 try{
  report.installedObserved={executable:await fileFact(input.executable),asar:await fileFact(path.join(path.dirname(input.executable),'resources/app.asar')),nativeAddon:await fileFact(path.join(path.dirname(input.executable),'resources/app.asar.unpacked/mouse-platform.node'))};
  assert.equal(report.installedObserved.executable.sha256,input.installed.executableSha256);assert.equal(report.installedObserved.asar.sha256,input.installed.asarSha256);assert.equal(report.installedObserved.nativeAddon.sha256,input.installed.nativeAddonSha256);
  if(input.mode==='write'){
   const registration=await launch('register');await closeAvatar();
   const response=await evaluate(live.shell,registrationExpression({password:fixture.password,name:fixture.name,email:fixture.email}));assert.ok(Number.isSafeInteger(response.accountId)&&response.accountId>1);assert.equal(response.recoveryPending,true);accountId=response.accountId;
   await evaluate(live.shell,'MouseNative.account("ack-recovery").then(()=>true)').catch(error=>{if(!/closed|redacted/.test(error.message))throw error;});
   const registrationExit=await waitExit(registration);const originalPid=registration.child.pid;
   await until(()=>debuggerPID(),'actual predecessor relaunch');const relaunched=await attach(undefined,'relaunched');live=relaunched;assert.notDeepEqual(live.processIdentity,registration.observation.processIdentity);assert.deepEqual(await account(),{phase:'authenticated',accountId,recoveryPending:false,busy:false});
   await quit(live.shell);await witnessedExit(relaunched);report.registration={accountId,original:nativeProcess(registration.observation),originalExit:registrationExit,relaunched:nativeProcess(relaunched),relaunchedQuitObserved:true};
   directory=path.join(input.profile,'mouse-accounts',String(accountId));
  }
  const run=await launch(input.mode==='write'?'signed-write':'signed-read');report.process=nativeProcess(live);report.identity=live.identity;
  report.appearanceMigration=appearanceUpgrade.begin('signed-account',input.mode,input.version);
  // launch already awaited the actual ready API and held-process identity.
  // Observe cold appearance before even this fixture's avatar cancel input.
  if(input.mode==='read')await appearanceUpgrade.cold(expression=>evaluate(live.shell,expression),report.appearanceMigration,prior.appearanceMigration);
  await closeAvatar();report.account=await account();assert.deepEqual(report.account,{phase:'authenticated',accountId,recoveryPending:false,busy:false});
  report.directory=directory;report.profileBase=input.profile;const selector=JSON.parse(await fs.readFile(path.join(input.profile,'mouse-account/active-profile.json'),'utf8'));assert.equal(selector.accountId,accountId);report.selector={version:selector.v,accountId};
  const primary=path.join(directory,'mouse-credentials.enc');report.primaryBefore=await primaryFact(primary);assert.equal(report.primaryBefore.accountId,accountId);
  const state=await vault();assert.equal(state.accountId,accountId);assert.equal(state.configured,true);assert.equal(state.accountBound,true);assert.equal(state.unlocked,false);report.vaultBefore={configured:state.configured,accountBound:state.accountBound,accountId:state.accountId,unlocked:state.unlocked};
  let pages,marker;
  if(input.mode==='write'){
   await appearanceUpgrade.seed(expression=>evaluate(live.shell,expression),report.appearanceMigration);
   pages=[];marker=crypto.randomBytes(24).toString('hex');await evaluate(live.shell,'MouseTest.changeLayout(4);true');
   for(let i=0;i<4;i++){const url=origin+'/fixture/chat?i='+i,opened=await evaluate(live.shell,'MouseTest.openPage('+JSON.stringify(url)+','+JSON.stringify('p'+(i+1))+')');assert.ok(opened?.id);pages.push({id:opened.id,url});const entry=await page(url);await evaluate(entry.client,'localStorage.setItem("mouse665upgrade",'+JSON.stringify(marker)+');document.cookie='+JSON.stringify('mouse665upgrade='+marker+'; Path=/; Max-Age=86400; SameSite=Lax')+';document.querySelector("#mouse665-draft").value="";true');entry.client.close();}
   await evaluate(live.shell,'MouseTest.save().then(()=>MouseFlush()).then(()=>true)');report.before=await snapshot(pages);report.roomsBefore=await rooms();
   await evaluate(live.shell,'MouseNative.passwords("unlock",'+JSON.stringify({method:'password',password:fixture.password})+').then(()=>true)');
   const sitePassword=crypto.randomBytes(24).toString('base64url');report.saved=await saveForm('mouse665-upgrade-old',sitePassword,false);const list=await evaluate(live.shell,'MouseNative.passwords("list",{})');const entries=Array.isArray(list)?list:list.items;assert.ok(Array.isArray(entries));const old=entries.find(row=>row.username==='mouse665-upgrade-old'&&row.origin===origin);assert.ok(old?.id);
   await evaluate(live.shell,'MouseNative.passwords("lock").then(()=>true)');report.after=await snapshot(pages);sameLiveDocuments(report.before,report.after);report.roomsAfter=await rooms();assert.deepEqual(report.roomsAfter,report.roomsBefore);
   await privateJSON(input.state,{accountId,directory,pages,marker,sitePassword,entryId:old.id,origin,profile:input.profile,pid:live.pid,processIdentity:live.processIdentity,rooms:report.roomsAfter,pagesBefore:report.after});
  }else{
   assert.equal(prior.profile,input.profile);assert.equal(prior.origin,origin);assert.notDeepEqual(prior.processIdentity,live.processIdentity);assert.deepEqual(report.primaryBefore,prior.primaryClosed);pages=prior.pages;marker=prior.marker;
   const tabRows=await nativeTabs();for(const entry of pages)assert.ok(tabRows.some(row=>row.id===entry.id&&row.url===entry.url),'Original account tab remains');
   report.cold=await snapshot(pages);sameDocuments(prior.pagesBefore,report.cold);report.coldRooms=await rooms();assert.deepEqual(report.coldRooms,prior.rooms);
   report.coldAt=Date.now();report.noAutomaticAuth=await evaluate(live.shell,'(()=>{const visible=e=>!!e&&!e.hidden&&e.getClientRects().length>0;return{login:visible(document.querySelector("#mouse-login-form")),unlock:visible(document.querySelector("#mouse-unlock-form"))};})()');
   report.noAutomaticAuth.welcomeTargets=(await targets()).filter(target=>/\/mouse\/welcome\.html$/.test(target.url)).length;assert.deepEqual(report.noAutomaticAuth,{login:false,unlock:false,welcomeTargets:0});
   report.networkEnabled=await control(false);assert.ok(report.networkEnabled.at>=report.coldAt);
   const newSecret=crypto.randomBytes(24).toString('base64url');report.savedWhileLocked=await saveForm('mouse665-upgrade-new',newSecret,true);report.primaryAfterLockedSave=await primaryFact(primary);assert.deepEqual(report.primaryAfterLockedSave,report.primaryBefore);
   const pending=await fs.readFile(primary+'.pending');for(const secret of [newSecret,prior.sitePassword,fixture.password,'mouse665-upgrade-new'])assert.equal(pending.includes(Buffer.from(secret)),false);report.pending={...await fileFact(primary+'.pending'),plaintextPresent:false};
   await evaluate(live.shell,'MouseNative.passwords("unlock",'+JSON.stringify({method:'password',password:fixture.password})+').then(()=>true)');
   const list=await evaluate(live.shell,'MouseNative.passwords("list",{})'),entries=Array.isArray(list)?list:list.items;assert.ok(Array.isArray(entries));const old=entries.find(row=>row.id===prior.entryId&&row.username==='mouse665-upgrade-old'&&row.origin===origin),fresh=entries.find(row=>row.username==='mouse665-upgrade-new'&&row.origin===origin);assert.ok(old&&fresh&&old.id!==fresh.id);
   report.reveal=[];for(const [entry,secret]of [[old,prior.sitePassword],[fresh,newSecret],[old,prior.sitePassword]]){const result=await evaluate(live.shell,revealExpression(entry,secret));assert.equal(result.authorized,true);assert.equal(result.matches,true);assert.equal(result.length,secret.length);report.reveal.push({entryId:entry.id,username:entry.username,...result});}
   report.primaryAfterExplicitKey=await primaryFact(primary);assert.notEqual(report.primaryAfterExplicitKey.sha256,report.primaryBefore.sha256);report.singleExplicitUnlock=true;report.accountAfter=await account();assert.deepEqual(report.accountAfter,report.account);
   await evaluate(live.shell,'MouseNative.passwords("lock").then(()=>true)');report.after=await snapshot(pages);sameLiveDocuments(report.cold,report.after);report.roomsAfter=await rooms();assert.deepEqual(report.roomsAfter,prior.rooms);
  }
  report.markerSha256=sha(marker);for(const page of report.after){assert.equal(page.localSha256,sha(marker));assert.equal(page.cookieSha256,sha('mouse665upgrade='+marker));}
  // Cold account/vault/document/room checks above complete before the first
  // deliberate current-theme edit; their original observations stay intact.
  if(input.mode==='read')await appearanceUpgrade.firstEdit(expression=>evaluate(live.shell,expression),report.appearanceMigration);
  await evaluate(live.shell,'MouseTest.save().then(()=>MouseFlush()).then(()=>true)');await appearanceUpgrade.saved(expression=>evaluate(live.shell,expression),report.appearanceMigration);await quit(live.shell);report.nativeExit=await waitExit(run);report.primaryClosed=await primaryFact(primary);report.workspaceClosed=await fileFact(path.join(directory,'workspace.json'));
  if(input.mode==='write'){const next=JSON.parse(await fs.readFile(input.state,'utf8'));next.primaryClosed=report.primaryClosed;next.appearanceMigration=report.appearanceMigration;await privateJSON(input.state,next);}
  report.controls=controls;report.ok=true;report.completedAt=Date.now();await save();console.log('MOUSE_665_WINDOWS_SIGNED_UPGRADE_'+input.mode.toUpperCase()+'_PASS');
 }catch(error){report.failure={name:error.name,message:String(error.message).slice(0,800)};report.completedAt=Date.now();await save();throw error;}
 finally{
  for(const client of clients)client.close();
  for(const row of sessions){if(!row.closed){row.child.kill('SIGTERM');await Promise.race([row.exited,sleep(3000)]);if(!row.closed){row.child.kill('SIGKILL');await row.exited;}}if(!row.log.writableEnded)await new Promise(resolve=>row.log.end(resolve));}
  // Python retains the original kernel handle for every observed main process.
  // Failure cleanup uses those identities; it never selects a process by PID alone.
 }
}
module.exports={names,slimAccount,slimRooms,sameDocuments,sameLiveDocuments,primaryFact,registrationExpression,revealExpression,savePromptState,accountAvatarState,accountAvatarObservation,settleAccountAvatar,observeSignedAvatar};
if(require.main===module)main().catch(error=>{console.error(error.name+': '+error.message);process.exitCode=1;});
