'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {registrationExpression,savePromptState,failureFrames}=require('./mouse665-account-upgrade.cjs');

test('published predecessor registration reads the nested account state without returning credentials',async()=>{
 const payload={password:'fixture-key-123',name:'Owned migration',email:'owned@example.invalid'};
 const calls=[];
 const value=await vm.runInNewContext(registrationExpression(payload),{MouseNative:{account:async(action,input)=>{
  calls.push({action,input});return{state:{phase:'authenticated',accountId:2,recoveryPending:true,recoveryKey:'private-recovery-code',busy:true},recoveryKey:'private-recovery-code'};
 }}});
 assert.deepEqual(JSON.parse(JSON.stringify(calls)),[{action:'register',input:payload}]);
 assert.deepEqual(JSON.parse(JSON.stringify(value)),{accountId:2,phase:'authenticated',recoveryPending:true});
 assert.equal(JSON.stringify(value).includes('private-recovery-code'),false);
});

test('flat or incomplete registration responses cannot silently become a signed predecessor',async()=>{
 for(const response of [{phase:'authenticated',accountId:2,recoveryPending:true},{state:{phase:'guest',accountId:null,recoveryPending:false}},{state:{phase:'authenticated',accountId:2,recoveryPending:false}},null]){
  await assert.rejects(vm.runInNewContext(registrationExpression({}),{MouseNative:{account:async()=>response}}),/nested authenticated state/);
 }
});

test('failed installed assertion records locations without exception values or private paths',()=>{
 const frames=failureFrames({stack:'AssertionError: private-recovery-code\n    at saveForm (/owned/private/account/mouse665-account-upgrade.cjs:104:3)\n    at async main (/owned/private/account/mouse665-account-upgrade.cjs:170:8)\n    at process.processTicksAndRejections (node:internal/process/task_queues:105:5)'});
 assert.deepEqual(frames,[{file:'mouse665-account-upgrade.cjs',line:104,column:3},{file:'mouse665-account-upgrade.cjs',line:170,column:8}]);
 for(const secret of ['private-recovery-code','/owned/private','task_queues'])assert.equal(JSON.stringify(frames).includes(secret),false);
});

const driverSource=fs.readFileSync(path.join(__dirname,'mouse665-account-upgrade.cjs'),'utf8');
const uiSource=fs.readFileSync(path.join(__dirname,'../desktop/mouse/passwords-ui.js'),'utf8');
const saveFormSource=driverSource.slice(driverSource.indexOf(' const saveForm=async('),driverSource.indexOf('\n try{\n  report.installedObserved'));
const untilSource=driverSource.slice(driverSource.indexOf('async function until('),driverSource.indexOf('\nasync function connect('));
// This is the shipped renderer function and subscription, including both awaits.
// The predecessor's presentOffer has the same code. Only OS/CDP boundaries below
// are doubles; the caller, its polling deadline and UI ordering execute directly.
const presentOfferSource=uiSource.slice(uiSource.indexOf(' async function presentOffer('),uiSource.indexOf('\n promptElement(\'#password-save-now\')'));
const subscriptionSource=uiSource.slice(uiSource.indexOf(' const unsubscribe=N.onPasswords?.('),uiSource.indexOf('\n translations();render();'));
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};};
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
function saveFixture(options={}){
 let clock=0,submitted=false,emitted=false,focused='',vaultReads=0;
 const stateGate=deferred(),showGate=deferred(),listeners=[],pageListeners=new Map(),clicks=[],waits=[],report={};
 const origin='http://127.0.0.1:49152',username='owned-website-user',secret='fixture-secret-never-in-receipts';
 const account={accountId:2,private:false,unlocked:true},prompt={open:false,hidden:false,querySelectorAll:()=>Array(options.inputs||0).fill({}),close(){this.open=false;}},manager={open:false};
 const button={hidden:options.buttonHidden===true,disabled:options.buttonDisabled===true,getBoundingClientRect:()=>({width:prompt.open?80:0,height:prompt.open?24:0})};
 const document={querySelector(selector){
  if(selector==='#password-save-prompt')return prompt;if(selector==='#password-save-now')return button;if(selector==='#mouse-password-dialog')return manager;
  if(selector==='dialog[open]:not([data-nonmodal])')return manager.open?manager:prompt.open?prompt:null;
  throw Error('Unexpected DOM selector: '+selector);
 }};
 const onPasswords=callback=>{listeners.push(callback);return()=>{const index=listeners.indexOf(callback);if(index>=0)listeners.splice(index,1);};};
 const shellContext=vm.createContext({document,doc:document,prompt,dialog:manager,N:{passwords:async action=>{assert.equal(action,'state');return stateGate.promise;},onPasswords},
  show:async value=>{await showGate.promise;value.open=true;manager.open=options.managerOpen===true;},render(){},status(){},tr:ru=>ru,
  MouseNative:{onPasswords,browser:async()=>true},MouseTest:{model:{tree:{id:'p1'},slots:{},active:'p1',classicTabId:null,focusPane:null,focusAI:false,aiOpen:false},openPage:async()=>({id:'owned-login-tab'}),renderTree(){},applySide(){},requestLayout(){},save:async()=>true},MouseFlush:async()=>true});
 vm.runInContext('let promptSequence=0,disposed=false,offer=null,state=null;'+presentOfferSource+subscriptionSource,shellContext);
 const pageContext=vm.createContext({document:{addEventListener(type,listener){const rows=pageListeners.get(type)||[];rows.push(listener);pageListeners.set(type,rows);}}});
 const emitPage=(type,id)=>{for(const callback of pageListeners.get(type)||[])callback({type,target:{id},isTrusted:true});};
 const advance=async()=>{
  if(submitted&&!emitted&&clock>=(options.offerAt??0)){emitted=true;for(const listener of [...listeners])listener({kind:'save',id:'owned-form-candidate',origin,username,accountLoginRequired:false});}
  if(clock>=(options.stateAt??100))stateGate.resolve(account);if(clock>=(options.showAt??200))showGate.resolve();await flush();
 };
 const realUntil=vm.runInNewContext('('+untilSource+')',{Date:{now:()=>clock},sleep:async ms=>{assert.equal(ms,100);clock+=ms;await advance();}});
 const shell={},pageClient={close(){},async send(method){assert.equal(method,'Input.insertText');emitPage('input',focused);}};
 const context=vm.createContext({assert,report,origin,live:{shell},savePromptState,
  vault:async()=>({unlocked:++vaultReads===1?(options.beforeUnlocked??true):(options.afterUnlocked??true),saveWithoutUnlock:true}),
  evaluate:async(client,expression)=>vm.runInContext(expression,client===shell?shellContext:pageContext),
  page:async()=>({client:pageClient}),save:async()=>{},
  until:async(read,label,ms)=>{waits.push({label,ms:ms??20000,startedAt:clock});return realUntil(read,label,ms);},
  click:async(client,selector)=>{
   if(client===shell){assert.equal(selector,'#password-save-now');assert.equal(prompt.open,true);assert.equal(button.disabled,false);clicks.push(clock);prompt.open=false;return;}
   if(selector==='#owned65-submit'){emitPage('submit','owned65-form');submitted=true;await advance();}else focused=selector.slice(1);
  }});
 let body=saveFormSource;
 if(options.source9){
  const begin=body.indexOf('   // The main-owned candidate event'),end=body.indexOf('   // The existing Save button');assert.ok(begin>=0&&end>begin);
  // Exact Source9 readiness ordering: event, then a separate immediate dialog read.
  body=body.slice(0,begin)+`   const offer=await until(()=>evaluate(live.shell,'globalThis.__mouse665SaveOffer'),'real page save candidate');
   const events=await evaluate(entry.client,'globalThis.__mouse665Input');
   const prompt=await evaluate(live.shell,'(()=>{const d=document.querySelector("#password-save-prompt");return{open:!!d?.open,inputs:d?.querySelectorAll("input").length,managerOpen:document.querySelector("#mouse-password-dialog")?.open===true};})()');assert.equal(prompt.open,true);
`+body.slice(end);
 }
 const run=vm.runInContext(body+'\n saveForm;',context);
 return{run:()=>run(username,secret,false),report,clicks,waits,get now(){return clock;},secret};
}

test('Source9 immediate dialog assertion rejects a still-pending shipped renderer offer',async()=>{
 const old=saveFixture({source9:true});await assert.rejects(old.run(),/false !== true/);assert.deepEqual(old.clicks,[]);assert.equal(old.now,0);
});

test('the actual save caller waits through shipped renderer state and overlay work before clicking',async()=>{
 const fixed=saveFixture();const result=await fixed.run();assert.deepEqual(fixed.clicks,[200]);assert.equal(result.saved,true);
 assert.deepEqual(JSON.parse(JSON.stringify(result.prompt)),{open:true,inputs:0,managerOpen:false});
 assert.equal(fixed.waits.length,2,'one candidate/readiness wait, then the existing save acknowledgement');assert.equal(fixed.waits[0].ms,20000);
 assert.equal(fixed.report.saveFormObservation.candidateReceived,true);assert.equal(fixed.report.saveFormObservation.saveReady,true);
 assert.equal(JSON.stringify(fixed.report).includes(fixed.secret),false);
});

test('a late candidate does not grant a second deadline for its asynchronous prompt',async()=>{
 const f=saveFixture({offerAt:19900,stateAt:19900,showAt:20100});await assert.rejects(f.run(),/real page save candidate and actual visible dialog/);
 assert.equal(f.now,20000);assert.equal(f.waits.length,1);assert.deepEqual(f.clicks,[]);assert.equal(f.report.saveFormObservation.candidateReceived,true);assert.equal(f.report.saveFormObservation.prompt.open,false);
});

test('missing overlay completion or an unavailable Save control expires without clicking',async()=>{
 for(const options of [{showAt:Infinity},{buttonHidden:true},{buttonDisabled:true}]){
  const f=saveFixture(options);await assert.rejects(f.run(),/real page save candidate and actual visible dialog/);assert.equal(f.now,20000);assert.equal(f.waits.length,1);assert.deepEqual(f.clicks,[]);
 }
});

test('readiness preserves the strict no-key and no-manager assertions',async()=>{
 for(const [options,message]of [[{inputs:1},/does not ask for the vault key/],[{managerOpen:true},/does not open the password manager/]]){
  const f=saveFixture(options);await assert.rejects(f.run(),message);assert.deepEqual(f.clicks,[]);assert.equal(f.now,200);
 }
});

test('before and after unlock mismatches retain distinguishable sanitized diagnostics',async()=>{
 const before=saveFixture({beforeUnlocked:false});await assert.rejects(before.run(),/starts with the expected vault unlock state/);assert.equal(before.report.saveFormObservation.stage,'vault-before');assert.deepEqual(before.clicks,[]);
 const after=saveFixture({afterUnlocked:false});await assert.rejects(after.run(),/preserves the vault unlock state/);assert.equal(after.report.saveFormObservation.stage,'vault-after');assert.equal(after.report.saveFormObservation.unlockedAfter,false);
 for(const f of [before,after])assert.equal(JSON.stringify(f.report).includes(f.secret),false);
});
