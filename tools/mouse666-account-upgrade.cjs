'use strict';

// The immutable predecessor is driven only through its existing trusted IPC
// and an owned loopback debugger. No ASAR/profile credential is patched. CDP
// input is explicitly distinct from the separate native CGEvent owner gate.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),sync=require('node:fs'),path=require('node:path');
const cp=require('node:child_process'),net=require('node:net'),crypto=require('node:crypto');
const fixtureConsent=require('./mouse666-keychain-consent.cjs');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const MAGIC='MOUSE-PASSWORD-VAULT-1\n';
const names={write:'account-upgrade65.json',read:'account-upgrade66.json'};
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
function slimRooms(value){return{active:value.active,items:value.items.map(row=>({id:row.id,name:row.name,tree:row.tree,slots:row.slots,aiOpen:row.aiOpen,aiId:row.aiId,tabs:row.tabs.map(tab=>({id:tab.id,url:tab.url,lane:tab.lane,placed:tab.placed}))}))};}
function sameDocuments(before,after){assert.deepEqual(after.map(({targetId,timeOrigin,...value})=>value),before.map(({targetId,timeOrigin,...value})=>value));}
function sameLiveDocuments(before,after){assert.deepEqual(after,before);}
function ownedBaseSelector(selector,accountId){
 assert.ok(Number.isSafeInteger(accountId)&&accountId>1);
 assert.deepEqual(selector,{v:5,accountId,guestIsolated:true,guestGeneration:null,bindings:[{accountId,storage:'base'}],selectedStorage:'base'},'Installed account must own the original profile');
 return selector;
}
function registrationState(response){
 const state=response?.state;
 if(!state||!Number.isSafeInteger(state.accountId)||state.accountId<=1||state.phase!=='authenticated'||state.recoveryPending!==true)throw Error('Published predecessor registration did not return its nested authenticated state');
 return{accountId:state.accountId,phase:state.phase,recoveryPending:state.recoveryPending};
}
function registrationExpression(payload){return'MouseNative.account("register",'+JSON.stringify(payload)+').then('+registrationState.toString()+')';}
function revealExpression(entry,secret){
 // Match the manager's session row action: one explicit key opens the vault,
 // then each reveal receives its own short-lived, single-use entry grant.
 const authorization={id:entry.id,purpose:'reveal',origin:entry.origin};
 return'MouseNative.passwords("authorize",'+JSON.stringify(authorization)+').then(async grant=>{if(grant?.authorized!==true)throw Error("Installed reveal authorization was not granted");const value=await MouseNative.passwords("reveal",'+JSON.stringify({id:entry.id})+');return{authorized:grant.authorized,matches:value.password==='+JSON.stringify(secret)+',length:value.password.length};})';
}
function saveFormPageState(){
 const names={user:'owned65-user',passwordField:'owned65-password',submit:'owned65-submit'},width=window.innerWidth,height=window.innerHeight;
 const controls={};
 for(const [name,id]of Object.entries(names)){
  const e=document.getElementById(id),r=e?.getBoundingClientRect(),x=r?r.x+r.width/2:0,y=r?r.y+r.height/2:0;
  const hit=r&&r.width>0&&r.height>0&&x>=0&&y>=0&&x<width&&y<height?document.elementFromPoint(x,y):null;
  controls[name]={present:!!e,connected:e?.isConnected===true,enabled:!!e&&!e.disabled&&!e.hidden,
   hit:!!e&&!!hit&&(e===hit||e.contains(hit)),active:document.activeElement===e};
 }
 const events=Array.isArray(globalThis.__mouse665Input)?globalThis.__mouse665Input.slice(0,16):[];
 return{url:location.href,timeOrigin:performance.timeOrigin,readyState:document.readyState,visibility:document.visibilityState,
  focused:document.hasFocus(),viewport:{width,height},controls,events,
  ...(Array.isArray(globalThis.__mouse665PointerFocus)?{delivery:globalThis.__mouse665PointerFocus.slice(0,32)}:{})};
}
function observeSaveFormInput(){
 const ids=new Set(['owned65-user','owned65-password','owned65-submit']),rows=[];globalThis.__mouse665PointerFocus=rows;
 const listener=event=>{if(rows.length>=32||!ids.has(event.target?.id))return;
  rows.push({type:event.type,id:event.target.id,trusted:event.isTrusted,at:Date.now(),focused:document.hasFocus(),
   activeId:ids.has(document.activeElement?.id)?document.activeElement.id:null,
   x:Number.isFinite(event.clientX)?event.clientX:null,y:Number.isFinite(event.clientY)?event.clientY:null,
   button:Number.isInteger(event.button)?event.button:null,pointerId:Number.isInteger(event.pointerId)?event.pointerId:null});};
 for(const type of ['pointerdown','pointerup','mousedown','mouseup','click','focusin','focusout'])document.addEventListener(type,listener,true);
 return true;
}
async function saveFormNativeState(id,url,focus){
 const native=await MouseNative.testSignedUpgradePage({id,url,focus}),r=document.querySelector('.pane[data-pane="p0"] .page-slot')?.getBoundingClientRect();
 return{native,selected:MouseTest.model.classicTabId===id,
  slot:r?{x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.x+r.width)-Math.round(r.x),height:Math.round(r.y+r.height)-Math.round(r.y)}:null};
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
const AVATAR_CONTROLS=Object.freeze({
 settings:'#settings-button',accountPage:'#settings-profile-open',
 guestPicker:'#mouse-account-choose-mouse',editProfile:'#mouse-account-edit-profile',profilePicker:'#settings-profile-mouse-choose',
 skip:'#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="cancel"]',
 choose:'#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="choose"]',closeSettings:'#settings-dialog .settings-close'
});
async function accountAvatarState(selectors){
 const profile=await MouseNative.profile('state'),picker=document.querySelector('#mouse-avatar-picker'),settings=document.querySelector('#settings-dialog');
 const ready=element=>{
  if(!element||element.hidden||element.disabled||element.closest('[hidden]'))return false;
  const rect=element.getBoundingClientRect(),x=rect.x+rect.width/2,y=rect.y+rect.height/2;
  if(!(rect.width>0&&rect.height>0&&x>=0&&y>=0&&x<document.documentElement.clientWidth&&y<document.documentElement.clientHeight))return false;
  const hit=document.elementFromPoint(x,y);return !!hit&&(element===hit||element.contains(hit));
 };
 const candidate=Array.from(picker?.querySelectorAll('.avatar-picker-item[data-rarity="common"][data-locked="false"]')||[]).find(ready);
 const selected=picker?.querySelector('.avatar-picker-item[aria-selected="true"]');
 const ui=globalThis.MouseTest?.settingsUI;
 return{profile,picker:{present:!!picker,open:picker?.open===true,modal:picker?.matches(':modal')===true,cancelReady:ready(document.querySelector(selectors.skip))},
  ui:{documentTimeOrigin:performance.timeOrigin,readyState:document.readyState,mouseReady:document.documentElement.dataset.mouseReady==='true',
   avatarRendererOpen:typeof ui?.avatarPicker?.isOpen==='function'?ui.avatarPicker.isOpen():null,
   settingsRendererOpen:typeof ui?.isOpen==='function'?ui.isOpen():null,settingsOpen:settings?.open===true,settingsModal:settings?.matches(':modal')===true,
   otherModalCount:Array.from(document.querySelectorAll('dialog[open]')).filter(value=>value!==picker&&value.matches(':modal')).length,
   controls:Object.fromEntries(Object.entries(selectors).map(([key,selector])=>[key,ready(document.querySelector(selector))])),
   candidate:candidate?{presetId:candidate.dataset.presetId,rarity:candidate.dataset.rarity,unlocked:candidate.dataset.locked==='false'}:null,
   selectedPresetId:selected?.dataset.presetId||null}};
}
function accountAvatarObservation(value){
 assert.ok(value?.profile&&typeof value.profile==='object'&&!Array.isArray(value.profile));
 const {avatarChoicePending,avatar,avatarPresetId,...preserved}=value.profile;assert.equal(typeof avatarChoicePending,'boolean');
 assert.ok(avatar===null||typeof avatar==='string');assert.ok(avatarPresetId===null||/^mouse-[mf]\d{2}-[a-z]+$/.test(avatarPresetId));
 assert.ok(value.picker&&['present','open','modal','cancelReady'].every(key=>typeof value.picker[key]==='boolean'));
 const ui=value.ui;assert.ok(ui&&Number.isFinite(ui.documentTimeOrigin)&&ui.documentTimeOrigin>0&&['loading','interactive','complete'].includes(ui.readyState));
 for(const key of ['mouseReady','avatarRendererOpen','settingsRendererOpen','settingsOpen','settingsModal'])assert.equal(typeof ui[key],'boolean');
 assert.ok(Number.isSafeInteger(ui.otherModalCount)&&ui.otherModalCount>=0&&ui.otherModalCount<=16);
 assert.deepEqual(Object.keys(ui.controls).sort(),Object.keys(AVATAR_CONTROLS).sort());for(const value of Object.values(ui.controls))assert.equal(typeof value,'boolean');
 if(ui.candidate)assert.ok(/^mouse-[mf]\d{2}-[a-z]+$/.test(ui.candidate.presetId)&&ui.candidate.rarity==='common'&&ui.candidate.unlocked===true);
 assert.ok(ui.selectedPresetId===null||/^mouse-[mf]\d{2}-[a-z]+$/.test(ui.selectedPresetId));
 const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
 return{profile:{avatarChoicePending,avatarPresent:avatar!==null,avatarPresetId,avatarSha256:avatar===null?null:sha(avatar),preservedSha256:sha(JSON.stringify(canonical(preserved)))},picker:{...value.picker},ui};
}
function predecessorAvatarStartup(stdout,{pid,logName}){
 assert.equal(typeof stdout,'string');assert.ok(Buffer.byteLength(stdout)<=65536);assert.ok(Number.isSafeInteger(pid)&&pid>1);
 assert.match(logName,/^account-upgrade65-(register|signed-write)-app\.log$/);
 const end=stdout.lastIndexOf('\n')+1,prefix=stdout.slice(0,end),lines=prefix.split('\n');lines.pop();
 const rejectionLine=lines.findIndex(line=>line==="Error occurred in handler for 'mouse:settings-overlay': Error: Settings document is navigating");
 const readyLine=lines.findIndex(line=>line==='MOUSE_READY 6.0.65');
 const originalFrame=rejectionLine>=0&&/\/Resources\/app\.asar\/mouse-settings-overlay\.cjs:44:28\)/.test(lines[rejectionLine+1]||'');
 return{schema:1,pid,logName,prefixBytes:Buffer.byteLength(prefix),prefixSha256:sha(prefix),rejectionLine:rejectionLine+1,readyLine:readyLine+1,
  originalFrame,rejectedBeforeReady:originalFrame&&readyLine>rejectionLine&&rejectionLine>=0};
}
async function settleAccountAvatar({read,click,until,receipt,now=Date.now}){
 assert.ok(['6.0.65','6.0.66'].includes(receipt.version));
 const startedAt=now(),deadline=startedAt+20000;
 Object.assign(receipt,{schema:2,method:'owned loopback CDP visible profile initialization',startedAt,deadlineAt:deadline,performed:false,complete:false,inputs:[]});
 const initial=receipt.initial=await read();assert.equal(initial.picker.present,true,'Installed account avatar picker must exist');
 const same=value=>{
  assert.equal(value.profile.preservedSha256,initial.profile.preservedSha256,'Avatar initialization changed unrelated profile fields');
  assert.equal(value.ui.documentTimeOrigin,initial.ui.documentTimeOrigin,'Avatar initialization changed the shell document');
 };
 const wait=(label,predicate,{changed=false}={})=>until(async()=>{
  const value=await read();receipt.lastObserved=value;same(value);
  if(!changed)assert.deepEqual(value.profile,initial.profile,'Profile changed before its one deliberate choice');
  return predicate(value)&&value;
 },label,20000,deadline);
 const documentReady=value=>value.ui.readyState==='complete'&&value.ui.mouseReady;
 const closed=value=>!value.picker.open&&!value.picker.modal&&!value.ui.avatarRendererOpen;
 const settingsClosed=value=>!value.ui.settingsOpen&&!value.ui.settingsRendererOpen&&!value.ui.settingsModal;
 const input=async(step,selector,before)=>{
  assert.ok(now()<deadline,'Avatar input stays within its one deadline');
  const row={step,selector,before,source:'CDP Input.dispatchMouseEvent',postedAt:now()};receipt.inputs.push(row);
  row.events=await click(selector);row.completedAt=now();assert.deepEqual(row.events,[{type:'click',trusted:true,selector}],'Each avatar initialization step requires one trusted click');
  assert.ok(now()<deadline,'Avatar input acknowledgement stays within its one deadline');receipt.performed=true;
 };
 if(!initial.profile.avatarChoicePending){
  receipt.path='already-initialized';assert.ok(closed(initial)&&settingsClosed(initial),'An ordinary avatar editor is not the first-run offer');
  receipt.after=await wait('initialized account profile document is complete',value=>documentReady(value)&&closed(value)&&settingsClosed(value)&&value.ui.otherModalCount===0);
 }else{
  assert.equal(initial.profile.avatarPresent,false,'An existing avatar must never be replaced as a first-run choice');
  receipt.before=await wait('initial account avatar offer or witnessed predecessor startup refusal',value=>documentReady(value)&&settingsClosed(value)&&value.ui.otherModalCount===0&&(
   value.picker.open&&value.picker.modal&&value.picker.cancelReady&&value.ui.avatarRendererOpen||
   receipt.version==='6.0.65'&&closed(value)&&value.ui.controls.settings&&value.startup?.pid===receipt.pid&&value.startup.rejectedBeforeReady===true));
  if(receipt.before.picker.open){
   receipt.path='first-run-skip';await input('skip',AVATAR_CONTROLS.skip,receipt.before);
   receipt.after=await wait('initial account avatar Skip persists and closes',value=>!value.profile.avatarChoicePending&&!value.profile.avatarPresent&&value.profile.avatarPresetId===initial.profile.avatarPresetId&&value.profile.avatarSha256===initial.profile.avatarSha256&&closed(value)&&settingsClosed(value)&&value.ui.otherModalCount===0,{changed:true});
  }else{
   // Published65's one-shot prompt can already have declined during startup.
   // Its owned log and completed document permit one normal UI choice; never a
   // second automatic prompt, forced show, profile write, or timeout fallback.
   receipt.path='settings-common-avatar';receipt.startup=receipt.before.startup;
   await input('settings',AVATAR_CONTROLS.settings,receipt.before);
   let value=await wait('visible predecessor Settings',value=>documentReady(value)&&closed(value)&&value.ui.settingsOpen&&value.ui.settingsRendererOpen&&!value.ui.settingsModal&&value.ui.controls.accountPage&&value.ui.otherModalCount===0);
   await input('accountPage',AVATAR_CONTROLS.accountPage,value);
   value=await wait('visible predecessor account avatar control',value=>closed(value)&&value.ui.settingsOpen&&value.ui.settingsRendererOpen&&!value.ui.settingsModal&&value.ui.otherModalCount===0&&(value.ui.controls.guestPicker!==value.ui.controls.editProfile));
   receipt.accountRoute=value.ui.controls.guestPicker?'guest':'signed';
   if(receipt.accountRoute==='signed'){
    await input('editProfile',AVATAR_CONTROLS.editProfile,value);
    value=await wait('visible predecessor profile avatar control',value=>closed(value)&&value.ui.settingsOpen&&value.ui.settingsRendererOpen&&value.ui.controls.profilePicker&&value.ui.otherModalCount===0);
   }
   const openStep=receipt.accountRoute==='guest'?'guestPicker':'profilePicker';await input(openStep,AVATAR_CONTROLS[openStep],value);
   value=await wait('visible predecessor common avatar collection',value=>value.picker.open&&value.picker.modal&&value.ui.avatarRendererOpen&&value.ui.candidate&&value.ui.controls.choose&&value.ui.otherModalCount===0);
   receipt.selectedPresetId=value.ui.candidate.presetId;
   const selector='#mouse-avatar-grid .avatar-picker-item[data-preset-id="'+receipt.selectedPresetId+'"]';
   await input('preset',selector,value);
   value=await wait('explicit predecessor common avatar selection',value=>value.picker.open&&value.picker.modal&&value.ui.selectedPresetId===receipt.selectedPresetId&&value.ui.controls.choose&&value.ui.otherModalCount===0);
   await input('choose',AVATAR_CONTROLS.choose,value);
   value=await wait('predecessor avatar selection persists and closes',value=>!value.profile.avatarChoicePending&&value.profile.avatarPresent&&value.profile.avatarPresetId===receipt.selectedPresetId&&value.profile.avatarSha256!==null&&closed(value)&&value.ui.settingsOpen&&value.ui.settingsRendererOpen&&value.ui.controls.closeSettings&&value.ui.otherModalCount===0,{changed:true});
   receipt.selected=value;await input('closeSettings',AVATAR_CONTROLS.closeSettings,value);
   receipt.after=await wait('predecessor Settings closes after the avatar choice',value=>closed(value)&&settingsClosed(value)&&value.ui.otherModalCount===0&&JSON.stringify(value.profile)===JSON.stringify(receipt.selected.profile),{changed:true});
  }
 }
 assert.ok(now()<deadline,'Avatar initialization stays within its one deadline');receipt.complete=true;receipt.completedAt=now();return receipt;
}
function failureFrames(error){
 // Retain the actual assertion location without copying an exception's values,
 // private paths or account data into the diagnostic frame list.
 return String(error?.stack||'').split('\n').slice(1).flatMap(line=>{
  const match=/([^/\\\s():]+\.c?js):(\d+):(\d+)\)?$/.exec(line);
  return match?[{file:match[1],line:Number(match[2]),column:Number(match[3])}]:[];
 }).slice(0,8);
}
function startupObserverReceipt(stdout,expected){
 // The helper emits bounded, complete snapshots before any potentially blocked
 // SecurityServer metadata call. A partial final line is not an observation.
 assert.equal(typeof stdout,'string');assert.ok(Buffer.byteLength(stdout)<=256*1024);
 const lines=stdout.split('\n');lines.pop();assert.ok(lines.length>0&&lines.length<=16);
 let result;
 for(const line of lines){
  assert.ok(Buffer.byteLength(line)<=64*1024);const value=JSON.parse(line);
  assert.equal(value.schema,1);assert.equal(value.kind,'mouse665-startup-observer');assert.equal(value.diagnosticOnly,true);assert.equal(value.readOnly,true);assert.equal(value.readBudgetMs,3000);
  assert.ok(Array.isArray(value.systemOwners)&&value.systemOwners.length<=4);
  if(value.target){assert.equal(value.target.pid,expected.pid);assert.equal(value.target.parentPID,expected.parentPid);assert.equal(value.target.uid,expected.uid);assert.equal(value.target.sameOwnedExecutable,true);assert.match(value.target.executablePathSHA256,/^[a-f0-9]{64}$/);}
  for(const owner of value.systemOwners){
   assert.equal(owner.appleCodeVerified,true);assert.equal(owner.uid,expected.uid);assert.ok(Number.isSafeInteger(owner.pid)&&owner.pid>1);
   assert.ok(['com.apple.SecurityAgent','com.apple.UserNotificationCenter'].includes(owner.bundleID));
   if(value.axTrusted!==true)assert.equal(owner.axWindows,undefined,'Untrusted AX may retain only WindowServer metadata');
   for(const window of owner.axWindows||[]){assert.equal(window.ownerPID,owner.pid);if(window.referencesTargetName!==true){assert.equal(window.texts,undefined);assert.equal(window.buttons,undefined);}}
  }
  if(value.status==='observed'){assert.ok(value.target);assert.equal(value.targetRevalidated,true);}
  result=value;
 }
 return result;
}
async function observeStartupFailure(input,owned,dependencies={}){
 const runtime=dependencies.runtime||process,io=dependencies.fs||fs,execute=dependencies.execute||cp.execFileSync;
 const diagnostic={diagnosticOnly:true,readOnly:true,status:'unavailable',outerTimeoutMs:5000,readBudgetMs:3000};
 // It is failure-only and successor-only. Successful startup never needs AX.
 if(input.mode!=='read'||input.version!=='6.0.66')return{...diagnostic,status:'not-applicable'};
 try{
  assert.equal(runtime.platform,'darwin');assert.equal(runtime.arch,'arm64');assert.ok(runtime.getuid()>0);assert.equal(runtime.geteuid(),runtime.getuid());
  assert.equal(runtime.env.CI,'true');assert.equal(runtime.env.GITHUB_ACTIONS,'true');assert.equal(runtime.env.RUNNER_OS,'macOS');
  assert.ok(owned&&!owned.closed&&Number.isSafeInteger(owned.child.pid)&&owned.child.pid>1);
  assert.equal(owned.child.spawnfile,input.executable);assert.equal(owned.child.exitCode,null);assert.equal(owned.child.signalCode,null);
  const helper=input.startupObserver;assert.equal(helper?.status,'prepared');assert.match(helper.sha256,/^[a-f0-9]{64}$/);assert.match(helper.sourceSha256,/^[a-f0-9]{64}$/);
  const runner=await io.realpath(runtime.env.RUNNER_TEMP),privateRoot=await io.realpath(path.dirname(input.state)),file=path.join(privateRoot,'mouse665-startup-observer');
  assert.ok(privateRoot.startsWith(runner+path.sep+'mouse665-signed-upgrade-'));assert.equal(helper.executable,file);assert.equal(await io.realpath(file),file);
  const stat=await io.lstat(file);assert.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.uid===runtime.getuid()&&(stat.mode&0o077)===0&&(stat.mode&0o100)!==0&&stat.size<=8*1024*1024);
  assert.equal(sha(await io.readFile(file)),helper.sha256);assert.equal(sha(await io.readFile(path.join(__dirname,'mouse665-startup-observer.swift'))),helper.sourceSha256);
  const expected={pid:owned.child.pid,parentPid:runtime.pid,uid:runtime.getuid()};
  assert.equal(owned.closed,false);
  const executable=await io.realpath(input.executable);let stdout='',termination;
  try{stdout=execute(file,['--observe',String(expected.pid),String(expected.parentPid),String(expected.uid),executable],{encoding:'utf8',env:runtime.env,timeout:5000,killSignal:'SIGKILL',maxBuffer:256*1024,stdio:['ignore','pipe','pipe']});}
  catch(error){
   stdout=typeof error.stdout==='string'?error.stdout:Buffer.isBuffer(error.stdout)?error.stdout.toString('utf8'):'';
   termination={status:Number.isInteger(error.status)?error.status:null,signal:['SIGALRM','SIGKILL','SIGTERM'].includes(error.signal)?error.signal:null,timeout:error.code==='ETIMEDOUT'};
  }
  assert.equal(owned.closed,false);
  const observation=startupObserverReceipt(stdout,expected);
  return{...diagnostic,status:termination||observation.status!=='observed'?'incomplete':'observed',helper:{sha256:helper.sha256,sourceSha256:helper.sourceSha256},observation,...(termination?{termination}:{})};
 }catch(error){return{...diagnostic,error:failureFrames(error).length?'observer-validation-or-read-failed':'observer-unavailable'};}
}
async function privateJSON(file,value){const handle=await fs.open(file,'w',0o600);try{await handle.writeFile(JSON.stringify(value)+'\n');await handle.sync();}finally{await handle.close();}}
function isGone(pid){try{process.kill(pid,0);return false;}catch(error){if(error.code==='ESRCH')return true;throw error;}}
async function main(){
 const input=JSON.parse(process.argv[2]||'{}');assert.equal(process.env.CI,'true');assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');assert.ok(process.getuid()>0);
 assert.ok(['write','read'].includes(input.mode));assert.equal(input.version,input.mode==='write'?'6.0.65':'6.0.66');
 for(const key of ['executable','profile','output','state','descriptor'])assert.ok(path.isAbsolute(input[key]||''),key+' must be absolute');
 const root=path.resolve(process.env.RUNNER_TEMP||'');for(const key of ['profile','state','descriptor'])assert.ok(path.resolve(input[key]).startsWith(root+path.sep));
 assert.equal(path.dirname(input.state),path.dirname(input.descriptor));assert.ok(!input.state.startsWith(path.resolve(input.output)+path.sep));
 const descriptorStat=await fs.lstat(input.descriptor);assert.ok(descriptorStat.isFile()&&!descriptorStat.isSymbolicLink()&&(descriptorStat.mode&0o077)===0);
 const fixture=JSON.parse(await fs.readFile(input.descriptor,'utf8'));assert.equal(fixture.fixtureOnly,true);assert.equal(new URL(fixture.origin).hostname,'127.0.0.1');assert.equal(new URL(fixture.controlURL).origin,fixture.origin);assert.equal(fixture.password.length,15);
 const prior=input.mode==='read'?JSON.parse(await fs.readFile(input.state,'utf8')):null;
 const report={schema:1,fixtureOnly:true,mode:input.mode,version:input.version,platform:process.platform,arch:process.arch,method:'actual installed application, trusted native IPC and owned loopback CDP input',physicalUserInputVerified:false,source:input.source,execution:input.execution,package:input.package,installed:input.installed,startedAt:Date.now(),ok:false};
 await fs.mkdir(input.output,{recursive:true});await fs.mkdir(input.profile,{recursive:true,mode:0o700});
 if(input.mode==='write'){const control=path.join(input.profile,'mouse-account');await fs.mkdir(control,{recursive:true,mode:0o700});await fs.writeFile(path.join(control,'onboarding.json'),JSON.stringify({v:1,locale:'ru',completed:true}),{flag:'wx',mode:0o600});}
 const port=await new Promise((resolve,reject)=>{const server=net.createServer();server.once('error',reject);server.listen(0,'127.0.0.1',()=>{const value=server.address().port;server.close(()=>resolve(value));});});
 const origin=fixture.pageOrigin||fixture.origin,env={...process.env,CI:'true',MOUSE_TEST_PROFILE:input.profile,MOUSE_ACCOUNT_ORIGIN:fixture.origin,MOUSE_ACCOUNT_PUBLIC_KEY:fixture.publicKey};
 for(const key of ['GH_TOKEN','GITHUB_TOKEN','ELECTRON_RUN_AS_NODE','APPIMAGE','APPDIR'])delete env[key];
 const controls=[],sessions=[],clients=[];let live,accountId=prior?.accountId,directory=prior?.directory,consentMaterial=null;
 const save=()=>privateJSON(path.join(input.output,names[input.mode]),report);
 const checkpoint=async phase=>{assert.match(phase,/^[a-z0-9:-]{1,80}$/);report.stage={phase,at:Date.now()};await save();};
 const control=async deny=>{const response=await fetch(fixture.controlURL,{method:'POST',headers:{Authorization:'Bearer '+fixture.controlToken,'Content-Type':'application/json'},body:JSON.stringify({deny})});assert.equal(response.ok,true);const value=await response.json();assert.equal(value.deny,deny);const row={deny,at:Date.now()};controls.push(row);return row;};
 const targets=async deadline=>{const remaining=deadline===undefined?1500:Math.min(1500,deadline-Date.now());assert.ok(remaining>0,'Original shell deadline expired');const response=await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(remaining)});assert.equal(response.ok,true);return response.json();};
 const debuggerPID=async()=>{const response=await fetch('http://127.0.0.1:'+port+'/json/version',{signal:AbortSignal.timeout(1500)});assert.equal(response.ok,true);const browser=await connect((await response.json()).webSocketDebuggerUrl);try{const list=(await browser.send('SystemInfo.getProcessInfo')).processInfo.filter(row=>row.type==='browser');assert.equal(list.length,1);assert.ok(Number.isSafeInteger(list[0].id)&&list[0].id>0);return list[0].id;}finally{browser.close();}};
 const processFact=async pid=>{const raw=cp.execFileSync('/bin/ps',['-p',String(pid),'-o','pid=','-o','ppid=','-o','comm=','-ww'],{encoding:'utf8',timeout:5000}).trim();const match=/^(\d+)\s+(\d+)\s+(.+)$/.exec(raw);assert.ok(match);assert.equal(Number(match[1]),pid);assert.equal(match[3],input.executable);return{pid,parentPid:Number(match[2]),executable:match[3],raw,observedAt:Date.now()};};
 const startupDiagnostic=async expectedPid=>{
  const diagnostic={at:Date.now(),readOnly:true,targets:[]};
  try{diagnostic.targets=(await targets()).slice(0,100).map(row=>({type:String(row.type||'').slice(0,32),page:/\/mouse\/index\.html$/.test(row.url)?'shell':/\/mouse\/welcome\.html$/.test(row.url)?'welcome':String(row.url||'').startsWith(origin+'/fixture/')?'owned-fixture':'other'}));}catch(error){diagnostic.targetReadError=error.name;}
  const owned=sessions.find(row=>row.child.pid===expectedPid&&!row.closed);
  if(owned){
   diagnostic.systemPrompt=await observeStartupFailure(input,owned);
   try{
    const fact=await processFact(expectedPid),uid=cp.execFileSync('/bin/ps',['-p',String(expectedPid),'-o','uid='],{encoding:'utf8',timeout:2000}).trim();assert.equal(uid,String(process.getuid()));
    const name='account-upgrade'+input.version.split('.').at(-1)+'-'+owned.label+'-startup.sample.txt';
    const sample=cp.execFileSync('/usr/bin/sample',[String(expectedPid),'1','1'],{encoding:'utf8',timeout:5000,maxBuffer:4*1024*1024});
    assert.equal(owned.closed,false);await processFact(expectedPid);
    await fs.writeFile(path.join(input.output,name),sample,{flag:'wx',mode:0o600});diagnostic.process={pid:fact.pid,sameOwnedExecutable:true,sameUID:true};diagnostic.sample={name,...await fileFact(path.join(input.output,name))};
   }catch(error){diagnostic.sampleError=error.name;}
  }
  report.startupDiagnostic=diagnostic;await save();
 };
 const attach=async(expectedPid,shellDeadline)=>{
  let target;try{target=await until(async()=>{const values=await targets(shellDeadline);return values.find(row=>/\/mouse\/index\.html$/.test(row.url));},'installed Mouse shell',20000,shellDeadline);}catch(error){await startupDiagnostic(expectedPid);throw error;}
  const shell=await connect(target.webSocketDebuggerUrl);clients.push(shell);
  await checkpoint('attach:shell-ready');
  await until(()=>evaluate(shell,'document.documentElement.dataset.mouseReady==="true"&&!!globalThis.MouseTest'),'installed shell ready');
  await checkpoint('attach:preload-identity');
  const identity=await evaluate(shell,'({version:MouseNative.version,platform:MouseNative.platform,arch:MouseNative.arch,test:MouseNative.test})');assert.deepEqual(identity,{version:input.version,platform:'darwin',arch:'arm64',test:true});
  const pid=await debuggerPID();if(expectedPid)assert.equal(pid,expectedPid);return{shell,identity,...await processFact(pid)};
 };
 const launch=async label=>{
  await checkpoint(label+':launch');
  const logName='account-upgrade'+input.version.split('.').at(-1)+'-'+label+'-app.log',log=sync.createWriteStream(path.join(input.output,logName),{flags:'wx'});
  const launchedAt=Date.now(),shellDeadline=launchedAt+20000;
  const child=cp.spawn(input.executable,['--remote-debugging-port='+port,'--remote-debugging-address=127.0.0.1',...(input.mode==='read'?['--mouse-666-signed-upgrade-probe']:label==='signed-write'?['--mouse-665-signed-upgrade-probe']:[])],{env,stdio:['ignore','pipe','pipe']});child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false});
  const row={label,child,log,logName,closed:false};row.exited=new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>{row.closed=true;row.exit={code,signal};resolve(row.exit);});});sessions.push(row);
  try{
   if(input.mode==='read'){
    assert.equal(label,'signed-read');
    row.consent=await fixtureConsent.begin({input,owned:row,material:consentMaterial,launchedAt,deadline:shellDeadline});consentMaterial=null;
   }
   live=await attach(child.pid,shellDeadline);
   if(row.consent){
    report.keychainConsent=await row.consent.finish;await save();
    assert.equal(report.keychainConsent.receipt.status,'allowed','The generated CI keychain received one ordinary OS consent');
    assert.deepEqual(report.keychainConsent.helperExit,{code:0,signal:null});
    assert.equal(report.keychainConsent.killedAtDeadline,false);assert.ok(report.keychainConsent.events);
    assert.equal(report.keychainConsent.receipt.target.pid,live.pid,'Actual migration remains in the consent-bound installed process');
   }
   row.observation=live;return row;
  }catch(error){if(row.consent){report.keychainConsent=await row.consent.stop();await save();}throw error;}
 };
 const waitExit=async row=>{let timer;const value=await Promise.race([row.exited,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Native installed lifecycle did not exit')),25000);})]).finally(()=>clearTimeout(timer));assert.deepEqual(value,{code:0,signal:null});await until(()=>isGone(row.child.pid),'native direct process exit',5000);return value;};
 const quit=async shell=>{await evaluate(shell,'MouseNative.window("quit")').catch(error=>{if(!/closed|redacted/i.test(error.message))throw error;});};
 const click=async(client,selector,guard)=>{
  const point=await evaluate(client,'(()=>{const e=document.querySelector('+JSON.stringify(selector)+');if(!e)return null;e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect();return r.width>0&&r.height>0?{x:r.x+r.width/2,y:r.y+r.height/2}:null;})()');assert.ok(point,'Fixture control visible');
  if(guard){Object.assign(guard.receipt,{selector,point,observedAt:Date.now()});await guard.beforePress(point);assert.ok(Date.now()<guard.deadline,'Original form deadline expired before the single pointer press');}
  await client.send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});if(guard)guard.receipt.pressedAt=Date.now();
  await client.send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});if(guard)guard.receipt.releasedAt=Date.now();
 };
 const closeAvatar=async()=>{
  const receipt={pid:live.pid,version:input.version};(report.initialAvatars??=[]).push(receipt);
  const trustedClick=async selector=>{
   await evaluate(live.shell,'(()=>{globalThis.__mouse665AvatarInput=[];const selector='+JSON.stringify(selector)+';globalThis.__mouse665AvatarInputListener=e=>{if(e.target.closest?.(selector))__mouse665AvatarInput.push({type:e.type,trusted:e.isTrusted,selector});};document.addEventListener("click",__mouse665AvatarInputListener,true);return true;})()');
   try{await click(live.shell,selector);return await evaluate(live.shell,'globalThis.__mouse665AvatarInput');}
   finally{await evaluate(live.shell,'document.removeEventListener("click",__mouse665AvatarInputListener,true);delete globalThis.__mouse665AvatarInputListener;delete globalThis.__mouse665AvatarInput;true');}
  };
  const read=async()=>{
   const value=accountAvatarObservation(await evaluate(live.shell,'('+accountAvatarState.toString()+')('+JSON.stringify(AVATAR_CONTROLS)+')'));
   if(input.version==='6.0.65'&&value.profile.avatarChoicePending&&!value.picker.open){
    const row=sessions.find(row=>row.child.pid===live.pid&&!row.closed);assert.ok(row,'Only the currently owned predecessor startup log may initialize its avatar');
    const file=path.join(input.output,row.logName),stat=await fs.lstat(file);assert.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<=65536);
    value.startup=predecessorAvatarStartup(await fs.readFile(file,'utf8'),{pid:live.pid,logName:row.logName});
   }
   return value;
  };
  try{return await settleAccountAvatar({read,click:trustedClick,until,receipt});}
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
 const selector=async()=>ownedBaseSelector(JSON.parse(await fs.readFile(path.join(input.profile,'mouse-account/active-profile.json'),'utf8')),accountId);
 const pidObservation=({pid,parentPid,executable,raw,observedAt})=>({pid,parentPid,executable,raw,observedAt});
 const signedState=async()=>{
  const value=await account();
  assert.deepEqual(value,{phase:'authenticated',accountId,recoveryPending:false,busy:false});
  return value;
 };
 const saveForm=async(username,password,locked)=>{
  const before=await vault();report.saveFormObservation={stage:'vault-before',expectedLocked:locked,unlockedBefore:before.unlocked===true,saveWithoutUnlock:before.saveWithoutUnlock===true};
  assert.equal(before.unlocked,!locked,'Save form starts with the expected vault unlock state');if(locked)assert.equal(before.saveWithoutUnlock,true,'Locked account supports saving without another key');
  assert.equal(before.context?.origin,'','Owned retained chat pages have no previously selected password origin');
  assert.equal(before.context?.hasForm,false,'Owned retained chat pages have no previously selected password form');
  const original=await evaluate(live.shell,'({tree:MouseTest.model.tree,slots:MouseTest.model.slots,active:MouseTest.model.active,classicTabId:MouseTest.model.classicTabId,focusPane:MouseTest.model.focusPane,focusAI:MouseTest.model.focusAI,aiOpen:MouseTest.model.aiOpen})');
  await evaluate(live.shell,'globalThis.__mouse665SaveOffer=null;globalThis.__mouse665SaveOff?.();globalThis.__mouse665SaveOff=MouseNative.onPasswords(e=>{if(e.kind==="save")globalThis.__mouse665SaveOffer={id:e.id,origin:e.origin,username:e.username,accountLoginRequired:e.accountLoginRequired};});true');
  const url=origin+'/fixture/upgrade-login',opened=await evaluate(live.shell,'MouseTest.openPage('+JSON.stringify(url)+')');assert.ok(opened?.id);const entry=await page(url);
  try{
   await evaluate(entry.client,'globalThis.__mouse665Input=[];document.addEventListener("input",e=>__mouse665Input.push({type:e.type,id:e.target.id,trusted:e.isTrusted}),true);document.addEventListener("submit",e=>__mouse665Input.push({type:e.type,id:e.target.id,trusted:e.isTrusted}),true);true');
   const deadline=Date.now()+20000,installedPresentation=(input.mode==='read'&&input.version==='6.0.66')||(input.mode==='write'&&input.version==='6.0.65');let documentTimeOrigin=null;
   if(installedPresentation)await evaluate(entry.client,'('+observeSaveFormInput.toString()+')()');
   const readPage=async stage=>{
    const value=await evaluate(entry.client,'('+saveFormPageState.toString()+')()');
    const selected=await evaluate(live.shell,'MouseTest.model.classicTabId==='+JSON.stringify(opened.id));
    report.saveFormObservation={...report.saveFormObservation,stage,deadlineAt:deadline,page:value,selectedOwnedTab:selected};
    assert.equal(value.url,url,'Only the original owned login document may receive credentials');
    assert.ok(Number.isFinite(value.timeOrigin)&&value.timeOrigin>0,'Owned login document identity is present');
    if(documentTimeOrigin===null)documentTimeOrigin=value.timeOrigin;else assert.equal(value.timeOrigin,documentTimeOrigin,'Owned login document must not change during form input');
    return value;
   };
   const ready=value=>value.readyState==='complete'&&value.visibility==='visible'&&value.viewport.width>0&&value.viewport.height>0&&Object.values(value.controls).every(c=>c.present&&c.connected&&c.enabled&&c.hit)&&report.saveFormObservation.selectedOwnedTab===true;
   await until(async()=>ready(await readPage('await-visible-form')),'actual visible owned login form',20000,deadline);
   let pointerGuard;
   if(installedPresentation){
    const presentation={layoutRequestedAt:Date.now()};report.saveFormObservation.presentation=presentation;
    await evaluate(live.shell,'MouseTest.layoutNow().then(()=>true)');presentation.layoutAcknowledgedAt=Date.now();
    assert.ok(Date.now()<deadline,'Original form deadline expired while awaiting owned native layout');
    let ownerAccount=null;
    const readNative=async focus=>{
     const value=await evaluate(live.shell,'('+saveFormNativeState.toString()+')('+JSON.stringify(opened.id)+','+JSON.stringify(url)+','+focus+')'),n=value.native;
     presentation.last=value;assert.equal(n.pid,live.pid,'Presentation belongs to the installed process');assert.equal(n.id,opened.id);assert.equal(n.url,url);
     assert.ok(Number.isSafeInteger(n.accountId)&&n.accountId>1);if(ownerAccount===null)ownerAccount=n.accountId;else assert.equal(n.accountId,ownerAccount,'Presentation retains its original account');
     return value;
    };
    const presented=(value,page,focused=false)=>{const n=value.native,r=value.slot;
     return ready(page)&&value.selected===true&&n.attached===true&&n.visible===true&&n.selected===true&&n.windowVisible===true&&n.minimized===false&&r&&
      ['x','y','width','height'].every(key=>Number.isFinite(r[key])&&n.bounds[key]===r[key])&&r.width>0&&r.height>0&&
      page.viewport.width===r.width&&page.viewport.height===r.height&&(!focused||n.focusPrepared===true&&n.windowFocused===true&&n.pageFocused===true&&page.focused===true);
    };
    await until(async()=>{const page=await readPage('await-native-presentation'),value=await readNative(false);return presented(value,page);},'actual owned native page presentation',20000,deadline);
    assert.ok(Date.now()<deadline,'Original form deadline expired before focus preparation');presentation.beforeFocus=presentation.last;
    presentation.focus=await readNative(true);
    await until(async()=>{const page=await readPage('await-native-focus'),value=await readNative(false);return presented(value,page,true);},'actual owned native window and page focus',20000,deadline);
    pointerGuard={deadline,receipt:presentation.pointer={},beforePress:async point=>{
     const page=await readPage('before-single-pointer'),value=await readNative(false),n=value.native,clip=n.clip;
     presentation.beforePointer={page,native:value};assert.ok(presented(value,page,true),'Owned presentation must remain current immediately before the single pointer press');
     const x=n.bounds.x+point.x,y=n.bounds.y+point.y;assert.ok(point.x>=0&&point.y>=0&&point.x<page.viewport.width&&point.y<page.viewport.height&&
      clip&&['x','y','width','height'].every(key=>Number.isFinite(clip[key]))&&x>=clip.x&&y>=clip.y&&x<clip.x+clip.width&&y<clip.y+clip.height,'The owned pointer point remains inside its actual native clip');
    }};
   }
   await click(entry.client,'#owned65-user',pointerGuard);
   await until(async()=>{
    const value=await readPage('await-focused-form'),context=await evaluate(live.shell,'MouseNative.passwords("state").then(value=>value.context)');
    report.saveFormObservation={...report.saveFormObservation,focusContext:context};
    return ready(value)&&value.focused&&value.controls.user.active&&context?.origin===origin&&context.hasForm===true;
   },'trusted owned form focus accepted by password manager',20000,deadline);
   assert.ok(Date.now()<deadline,'Original form candidate deadline expired before credential input');
   await entry.client.send('Input.insertText',{text:username});await click(entry.client,'#owned65-password');
   await until(async()=>{const value=await readPage('await-password-focus');return ready(value)&&value.focused&&value.controls.passwordField.active;},'actual owned password field focus',20000,deadline);
   await entry.client.send('Input.insertText',{text:password});
   const values=await evaluate(entry.client,'({usernameMatches:document.querySelector("#owned65-user").value==='+JSON.stringify(username)+',passwordMatches:document.querySelector("#owned65-password").value==='+JSON.stringify(password)+'})');
   report.saveFormObservation={...report.saveFormObservation,values};
   assert.equal(values.usernameMatches,true,'Real username input reached the owned form');
   assert.equal(values.passwordMatches,true,'Real password input reached the owned form without exposing its value');
   assert.ok(Date.now()<deadline,'Original form candidate deadline expired before submit');
   await click(entry.client,'#owned65-submit');
   const events=await evaluate(entry.client,'globalThis.__mouse665Input');report.saveFormObservation={...report.saveFormObservation,stage:'trusted-input',events};await save();
   assert.equal(events.filter(e=>e.type==='submit'&&e.trusted).length,1,'Exactly one real submitted form has a trusted submit event');
   for(const id of ['owned65-user','owned65-password'])assert.ok(events.some(e=>e.type==='input'&&e.id===id&&e.trusted),'Real submitted form has trusted input for '+id);
   // The main-owned candidate event precedes the renderer's asynchronous overlay
   // acquisition. Read both in one renderer turn, under the original single
   // candidate deadline; a candidate alone cannot authorize an early click.
   const shown=await until(async()=>{const value=await evaluate(live.shell,'('+savePromptState.toString()+')()');report.saveFormObservation={...report.saveFormObservation,stage:'await-prompt',candidateReceived:!!value.offer,prompt:value.prompt,saveReady:value.ready,passive:value.passive};return value.offer&&value.ready?value:null;},'real page save candidate and actual visible dialog',20000,deadline);
   const {offer,prompt}=shown;assert.equal(offer.origin,origin,'Save candidate has the owned origin');assert.equal(offer.username,username,'Save candidate has the submitted username');assert.equal(offer.accountLoginRequired,false,'Signed predecessor can offer password saving');
   assert.equal(prompt.open,true,'Actual save dialog is open');assert.equal(prompt.inputs,0,'Save offer does not ask for the vault key');assert.equal(prompt.managerOpen,false,'Save offer does not open the password manager');
   // The existing Save button consumes the main-owned form candidate through
   // real native IPC. Waiting for its dismissal also proves the write finished.
   await click(live.shell,'#password-save-now');await until(()=>evaluate(live.shell,'!document.querySelector("#password-save-prompt").open'),'explicit save acknowledgement');
   const after=await vault();report.saveFormObservation={...report.saveFormObservation,stage:'vault-after',unlockedAfter:after.unlocked===true};assert.equal(after.unlocked,!locked,'Saving preserves the vault unlock state');
   return{origin,username,events,prompt,lockedBefore:!before.unlocked,lockedAfter:!after.unlocked,saved:true,method:'trusted CDP page input and the real Save button'};
  }finally{entry.client.close();await evaluate(live.shell,'MouseNative.browser("close",{id:'+JSON.stringify(opened.id)+'})');await evaluate(live.shell,'Object.assign(MouseTest.model,'+JSON.stringify(original)+');MouseTest.renderTree();MouseTest.applySide();MouseTest.requestLayout();MouseTest.save().then(()=>MouseFlush()).then(()=>true)');}
 };
 try{
  report.installedObserved={executable:await fileFact(input.executable),asar:await fileFact(path.join(path.dirname(input.executable),'../Resources/app.asar')),nativeAddon:await fileFact(path.join(path.dirname(input.executable),'../Resources/app.asar.unpacked/mouse-native-menu.node'))};
  assert.equal(report.installedObserved.executable.sha256,input.installed.executableSha256);assert.equal(report.installedObserved.asar.sha256,input.installed.asarSha256);assert.equal(report.installedObserved.nativeAddon.sha256,input.installed.nativeAddonSha256);
  if(input.mode==='read')consentMaterial=fixtureConsent.consumeMaterial(input);
  else assert.equal(input.keychainConsent,undefined,'Immutable65 must never receive consent capability');
  let pages,marker;
  if(input.mode==='write'){
   const registration=await launch('register');await checkpoint('register:close-avatar');await closeAvatar();
   // Published 65 adopts the current profile in place. Exercise a real open
   // workspace before registration and check the same targets and drafts after it.
   pages=[];marker=crypto.randomBytes(24).toString('hex');
   await evaluate(live.shell,'MouseTest.changeLayout(4);true');
   for(let i=0;i<4;i++){
    const url=origin+'/fixture/chat?i='+i,opened=await evaluate(live.shell,'MouseTest.openPage('+JSON.stringify(url)+','+JSON.stringify('p'+(i+1))+')');
    assert.ok(opened?.id);pages.push({id:opened.id,url});const entry=await page(url);
    try{
     await evaluate(entry.client,'localStorage.setItem("mouse665upgrade",'+JSON.stringify(marker)+');document.cookie='+JSON.stringify('mouse665upgrade='+marker+'; Path=/; Max-Age=86400; SameSite=Lax')+';document.querySelector("#mouse665-draft").value='+JSON.stringify('owned-draft-'+i)+';true');
    }finally{entry.client.close();}
   }
   await evaluate(live.shell,'MouseTest.save().then(()=>MouseFlush()).then(()=>true)');
   const before=await snapshot(pages),workspace=await rooms(),guest=await account();
   assert.equal(guest.phase,'guest');assert.equal(guest.accountId,null);
   await checkpoint('register:account-request');
   const response=await evaluate(live.shell,registrationExpression({password:fixture.password,name:fixture.name,email:fixture.email}));accountId=response.accountId;
   await checkpoint('register:ack-recovery');
   await evaluate(live.shell,'MouseNative.account("ack-recovery").then(()=>true)');
   const authenticated=await signedState(),samePid=await debuggerPID();
   assert.equal(samePid,registration.child.pid,'Published65 registration stays in its original process');
   const after=await snapshot(pages),workspaceAfter=await rooms();
   sameLiveDocuments(before,after);assert.deepEqual(workspaceAfter,workspace);
   const binding=await selector(),registeredAt=Date.now();
   // Only the driver now requests a normal exit and starts a separate cold
   // predecessor. This is not a product-initiated re-launch during sign-in.
   await checkpoint('register:native-exit');
   await quit(live.shell);const originalExit=await waitExit(registration);
   const restart=await launch('restart'),reopened=await signedState();
   assert.notEqual(restart.child.pid,samePid);assert.deepEqual(await selector(),binding);
   assert.deepEqual(await rooms(),workspace);
   await quit(live.shell);const restartExit=await waitExit(restart);
   report.registration={accountId,original:pidObservation(registration.observation),originalExit,
    guest,authenticated,samePid,before,after,workspace,workspaceAfter,binding,registeredAt,
    relaunched:pidObservation(restart.observation),reopened,restartExit,relaunchedQuitObserved:true};
   directory=input.profile;
  }
  const run=await launch(input.mode==='write'?'signed-write':'signed-read');await checkpoint('signed:close-avatar');await closeAvatar();report.process={pid:live.pid,parentPid:live.parentPid,executable:live.executable,raw:live.raw,observedAt:live.observedAt};report.identity=live.identity;await checkpoint('signed:account-state');report.account=await account();assert.deepEqual(report.account,{phase:'authenticated',accountId,recoveryPending:false,busy:false});
  assert.equal(directory,input.profile);report.directory=directory;report.profileBase=input.profile;report.selector=await selector();
  const primary=path.join(directory,'mouse-credentials.enc');report.primaryBefore=await primaryFact(primary);assert.equal(report.primaryBefore.accountId,accountId);
  const state=await vault();assert.equal(state.accountId,accountId);assert.equal(state.configured,true);assert.equal(state.accountBound,true);assert.equal(state.unlocked,false);report.vaultBefore={configured:state.configured,accountBound:state.accountBound,accountId:state.accountId,unlocked:state.unlocked};
  if(input.mode==='write'){
   await checkpoint('write:four-chat-documents');
   report.before=await snapshot(pages);report.roomsBefore=await rooms();
   assert.deepEqual(report.roomsBefore,report.registration.workspaceAfter);
   const retained=rows=>rows.map(({targetId,timeOrigin,draftSha256,...value})=>value);
   assert.deepEqual(retained(report.before),retained(report.registration.after));
   await checkpoint('write:vault-unlock');await evaluate(live.shell,'MouseNative.passwords("unlock",'+JSON.stringify({method:'password',password:fixture.password})+').then(()=>true)');
   await checkpoint('write:save-real-site-form');
   const sitePassword=crypto.randomBytes(24).toString('base64url');report.saved=await saveForm('mouse665-upgrade-old',sitePassword,false);const list=await evaluate(live.shell,'MouseNative.passwords("list",{})');const entries=Array.isArray(list)?list:list.items;assert.ok(Array.isArray(entries));const old=entries.find(row=>row.username==='mouse665-upgrade-old'&&row.origin===origin);assert.ok(old?.id);
   await evaluate(live.shell,'MouseNative.passwords("lock").then(()=>true)');report.after=await snapshot(pages);sameLiveDocuments(report.before,report.after);report.roomsAfter=await rooms();assert.deepEqual(report.roomsAfter,report.roomsBefore);
   await privateJSON(input.state,{accountId,directory,pages,marker,sitePassword,entryId:old.id,origin,profile:input.profile,pid:live.pid,rooms:report.roomsAfter,pagesBefore:report.after});
  }else{
   await checkpoint('read:cold-retained-profile');
   assert.equal(prior.profile,input.profile);assert.equal(prior.origin,origin);assert.notEqual(prior.pid,live.pid);assert.deepEqual(report.primaryBefore,prior.primaryClosed);pages=prior.pages;marker=prior.marker;
   const tabRows=await nativeTabs();for(const entry of pages)assert.ok(tabRows.some(row=>row.id===entry.id&&row.url===entry.url),'Original account tab remains');
   report.cold=await snapshot(pages);sameDocuments(prior.pagesBefore,report.cold);report.coldRooms=await rooms();assert.deepEqual(report.coldRooms,prior.rooms);
   report.coldAt=Date.now();report.noAutomaticAuth=await evaluate(live.shell,'(()=>{const visible=e=>!!e&&!e.hidden&&e.getClientRects().length>0;return{login:visible(document.querySelector("#mouse-login-form")),unlock:visible(document.querySelector("#mouse-unlock-form"))};})()');
   report.noAutomaticAuth.welcomeTargets=(await targets()).filter(target=>/\/mouse\/welcome\.html$/.test(target.url)).length;assert.deepEqual(report.noAutomaticAuth,{login:false,unlock:false,welcomeTargets:0});
   report.networkEnabled=await control(false);assert.ok(report.networkEnabled.at>=report.coldAt);
   await checkpoint('read:save-while-locked');const newSecret=crypto.randomBytes(24).toString('base64url');report.savedWhileLocked=await saveForm('mouse665-upgrade-new',newSecret,true);report.primaryAfterLockedSave=await primaryFact(primary);assert.deepEqual(report.primaryAfterLockedSave,report.primaryBefore);
   const pending=await fs.readFile(primary+'.pending');for(const secret of [newSecret,prior.sitePassword,fixture.password,'mouse665-upgrade-new'])assert.equal(pending.includes(Buffer.from(secret)),false);report.pending={...await fileFact(primary+'.pending'),plaintextPresent:false};
   await checkpoint('read:explicit-key-and-reveal');await evaluate(live.shell,'MouseNative.passwords("unlock",'+JSON.stringify({method:'password',password:fixture.password})+').then(()=>true)');
   const list=await evaluate(live.shell,'MouseNative.passwords("list",{})'),entries=Array.isArray(list)?list:list.items;assert.ok(Array.isArray(entries));const old=entries.find(row=>row.id===prior.entryId&&row.username==='mouse665-upgrade-old'&&row.origin===origin),fresh=entries.find(row=>row.username==='mouse665-upgrade-new'&&row.origin===origin);assert.ok(old&&fresh&&old.id!==fresh.id);
   report.reveal=[];for(const [entry,secret]of [[old,prior.sitePassword],[fresh,newSecret],[old,prior.sitePassword]]){const result=await evaluate(live.shell,revealExpression(entry,secret));assert.equal(result.authorized,true);assert.equal(result.matches,true);assert.equal(result.length,secret.length);report.reveal.push({entryId:entry.id,username:entry.username,...result});}
   report.primaryAfterExplicitKey=await primaryFact(primary);assert.notEqual(report.primaryAfterExplicitKey.sha256,report.primaryBefore.sha256);report.singleExplicitUnlock=true;report.accountAfter=await account();assert.deepEqual(report.accountAfter,report.account);
   await evaluate(live.shell,'MouseNative.passwords("lock").then(()=>true)');report.after=await snapshot(pages);sameLiveDocuments(report.cold,report.after);report.roomsAfter=await rooms();assert.deepEqual(report.roomsAfter,prior.rooms);
  }
  report.markerSha256=sha(marker);for(const page of report.after){assert.equal(page.localSha256,sha(marker));assert.equal(page.cookieSha256,sha('mouse665upgrade='+marker));}
  await checkpoint('signed:save-and-native-quit');await evaluate(live.shell,'MouseTest.save().then(()=>MouseFlush()).then(()=>true)');await quit(live.shell);report.nativeExit=await waitExit(run);report.primaryClosed=await primaryFact(primary);report.workspaceClosed=await fileFact(path.join(directory,'workspace.json'));
  if(input.mode==='write'){const next=JSON.parse(await fs.readFile(input.state,'utf8'));next.primaryClosed=report.primaryClosed;await privateJSON(input.state,next);}
  report.controls=controls;report.ok=true;report.completedAt=Date.now();await save();console.log('MOUSE_666_SIGNED_UPGRADE_'+input.mode.toUpperCase()+'_PASS');
 }catch(error){report.failure={name:error.name,message:String(error.message).slice(0,800),frames:failureFrames(error)};report.completedAt=Date.now();await save();throw error;}
 finally{
  if(consentMaterial)consentMaterial.fill(0);
  for(const client of clients)client.close();
  for(const row of sessions){if(!row.closed){row.child.kill('SIGTERM');await Promise.race([row.exited,sleep(3000)]);if(!row.closed){row.child.kill('SIGKILL');await row.exited;}}if(!row.log.writableEnded)await new Promise(resolve=>row.log.end(resolve));}
  if(live?.pid&&!isGone(live.pid)){try{process.kill(live.pid,'SIGTERM');await until(()=>isGone(live.pid),'owned relaunch cleanup',5000);}catch{try{process.kill(live.pid,'SIGKILL');}catch{}}}
 }
}
module.exports={ownedBaseSelector,names,slimAccount,slimRooms,sameDocuments,sameLiveDocuments,primaryFact,registrationState,registrationExpression,revealExpression,saveFormPageState,observeSaveFormInput,saveFormNativeState,savePromptState,AVATAR_CONTROLS,accountAvatarState,accountAvatarObservation,predecessorAvatarStartup,settleAccountAvatar,failureFrames,startupObserverReceipt,observeStartupFailure};
if(require.main===module)main().catch(error=>{console.error(error.name+': '+error.message);process.exitCode=1;});
