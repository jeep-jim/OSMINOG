'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {registrationExpression,revealExpression,saveFormPageState,observeSaveFormInput,saveFormNativeState,savePromptState,AVATAR_CONTROLS,accountAvatarState,accountAvatarObservation,predecessorAvatarStartup,settleAccountAvatar,failureFrames,startupObserverReceipt,observeStartupFailure}=require('./mouse666-account-upgrade.cjs');
require('./mouse666-keychain-consent.test.cjs');
const {EventEmitter}=require('node:events');
const {createPasswordPageTools}=require('../desktop/mouse-password-page.cjs');
const {PasswordManager}=require('../desktop/mouse-password-manager.cjs');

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

test('installed reveal expression requires the exact session authorization acknowledgement before reading a secret',async()=>{
 const entry={id:'owned-entry',origin:'https://owned.example'},secret='fixture-private-site-secret';
 for(const grant of [undefined,null,{}, {authorized:false},{authorized:1},{authorized:'true'}]){
  const calls=[];await assert.rejects(vm.runInNewContext(revealExpression(entry,secret),{MouseNative:{passwords:async(action,args)=>{calls.push({action,args});assert.equal(action,'authorize');return grant;}}}),/authorization was not granted/);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)),[{action:'authorize',args:{id:entry.id,purpose:'reveal',origin:entry.origin}}]);
 }
 const failure=Error('Original grant refusal');await assert.rejects(vm.runInNewContext(revealExpression(entry,secret),{MouseNative:{passwords:async action=>{assert.equal(action,'authorize');throw failure;}}}),error=>error===failure);
});

test('failed installed assertion records locations without exception values or private paths',()=>{
 const frames=failureFrames({stack:'AssertionError: private-recovery-code\n    at saveForm (/owned/private/account/mouse666-account-upgrade.cjs:104:3)\n    at async main (/owned/private/account/mouse666-account-upgrade.cjs:170:8)\n    at process.processTicksAndRejections (node:internal/process/task_queues:105:5)'});
 assert.deepEqual(frames,[{file:'mouse666-account-upgrade.cjs',line:104,column:3},{file:'mouse666-account-upgrade.cjs',line:170,column:8}]);
 for(const secret of ['private-recovery-code','/owned/private','task_queues'])assert.equal(JSON.stringify(frames).includes(secret),false);
});

const driverSource=fs.readFileSync(path.join(__dirname,'mouse666-account-upgrade.cjs'),'utf8');
const uiSource=fs.readFileSync(path.join(__dirname,'../desktop/mouse/passwords-ui.js'),'utf8');
const saveFormSource=driverSource.slice(driverSource.indexOf(' const saveForm=async('),driverSource.indexOf('\n try{\n  report.installedObserved'));
const untilSource=driverSource.slice(driverSource.indexOf('async function until('),driverSource.indexOf('\nasync function connect('));
const clickSource=driverSource.slice(driverSource.indexOf(' const click=async('),driverSource.indexOf('\n const closeAvatar=async('));
const mainSource=fs.readFileSync(path.join(__dirname,'../desktop/mouse-main.cjs'),'utf8');
const presentationSource=mainSource.slice(mainSource.indexOf("let signedUpgradeFocusedPage='';"),mainSource.indexOf('\nfunction observeStartupStorage('));
// This is the shipped renderer function and subscription, including both awaits.
// The predecessor's presentOffer has the same code. Only OS/CDP boundaries below
// are doubles; the caller, its polling deadline and UI ordering execute directly.
const presentOfferSource=uiSource.slice(uiSource.indexOf(' async function presentOffer('),uiSource.indexOf('\n promptElement(\'#password-save-now\')'));
const subscriptionSource=uiSource.slice(uiSource.indexOf(' const unsubscribe=N.onPasswords?.('),uiSource.indexOf('\n translations();render();'));
const closePromptSource=uiSource.slice(uiSource.indexOf(' function closePrompt(){'),uiSource.indexOf('\n async function dismissOffer('));
const closeSource=uiSource.slice(uiSource.indexOf(' function close(){'),uiSource.indexOf("dialog.addEventListener('close',onClose);"));
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};};
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
function nativePresentationFixture(now=()=>0,options={}){
 const owner={},calls=[],id='owned-login-tab',url='http://127.0.0.1:49152/fixture/upgrade-login';
 const state={visible:false,windowFocused:false,pageFocused:false,url,bounds:{x:10,y:80,width:1000,height:800}};
 const wc={isDestroyed:()=>false,getURL:()=>state.url,isFocused:()=>state.pageFocused&&now()>=(options.focusAt??0),focus(){calls.push('page-focus');state.pageFocused=true;}};
 const view={webContents:wc,getVisible:()=>state.visible,getBounds:()=>({...state.bounds})};
 const tab={id,project:'owned-project',view,get visible(){return state.visible;}};
 const win={isDestroyed:()=>false,webContents:{isDestroyed:()=>false},contentView:{children:[view]},isVisible:()=>true,isMinimized:()=>false,
  isFocused:()=>state.windowFocused&&now()>=(options.focusAt??0),show(){calls.push('show');},focus(){calls.push('window-focus');state.windowFocused=true;}};
 const browser={get:value=>{assert.equal(value,id);return tab;},tabs:new Map([[id,tab]]),project:'owned-project',disposed:false,
  mouseDesktops:{bank:{active:'owned-room',members:{[id]:'owned-room'}}},layoutPages:new Set(),panels:[]};
 const accountClient={phase:'authenticated',snapshot:()=>({accountId:2,name:'Owned fixture',avatar:null,certificate:null})};
 const context={trusted:event=>assert.equal(event,owner),test:true,isMac:true,process:{env:{CI:'true'},argv:[options.predecessor?'--mouse-665-signed-upgrade-probe':'--mouse-666-signed-upgrade-probe'],pid:77},
  app:{getVersion:()=>options.predecessor?'6.0.65':'6.0.66'},URL,accountClient,accountConfig:{origin:'http://127.0.0.1:49152'},privateMode:{current:null,busy:false},accountProfileLocked:false,
  exitController:{isClosing:()=>false},win,browser,profileContext:{active:2},Date:{now}};
 const read=vm.runInNewContext(presentationSource+'\nsignedUpgradePagePresentation;',context,{filename:'mouse-main.cjs actual signed upgrade presentation'});
 return{state,calls,context,tab,view,win,browser,owner,args:{id,url,focus:false},read:(args={})=>read(owner,{id,url,focus:false,...args}),rawRead:read,
  present(){state.visible=options.presented!==false;browser.layoutPages.add(tab);browser.panels=[{id}];},
  focused:()=>win.isFocused()&&wc.isFocused()};
}
function saveFixture(options={}){
 let clock=0,submitted=false,emitted=false,focused='',vaultReads=0,submitCount=0,credentialInputs=0,manager=null,receivePolicy=null;
 const stateGate=deferred(),showGate=deferred(),listeners=[],pageListeners=new Map(),windowListeners=new Map(),clicks=[],waits=[],report={},policyQueue=[],changedTasks=[];
 const native=options.installed66||options.predecessor?nativePresentationFixture(()=>clock,options):null,presentationCalls=[],pointerCommands=[],pageClicks=[],layoutCalls=[];
 const closeState={message:{hidden:false},search:{value:'pending'},entries:{cleared:false,replaceChildren(){this.cleared=true;}},searchCancelled:0,displayCleared:0,completedChanges:0};
 const origin='http://127.0.0.1:49152',url=origin+'/fixture/upgrade-login',username='owned-website-user',secret='fixture-secret-never-in-receipts';
 const account={accountId:2,private:false,unlocked:options.locked!==true,saveWithoutUnlock:true,settings:{offerSave:true,fill:true}};
 const prompt={open:false,hidden:false,querySelectorAll:()=>Array(options.inputs||0).fill({}),close(){this.open=false;}},managerDialog={open:false,close(){this.open=false;}};
 const button={hidden:options.buttonHidden===true,disabled:options.buttonDisabled===true,getBoundingClientRect:()=>({width:prompt.open?80:0,height:prompt.open?24:0})};
 const document={querySelector(selector){
  if(selector==='#password-save-prompt')return prompt;if(selector==='#password-save-now')return button;if(selector==='#mouse-password-dialog')return managerDialog;
  if(selector==='.pane[data-pane="p0"] .page-slot')return{getBoundingClientRect:()=>({x:10,y:80,width:1000,height:800})};
  if(selector==='dialog[open]:not([data-nonmodal])')return managerDialog.open?managerDialog:prompt.open?prompt:null;
  throw Error('Unexpected DOM selector: '+selector);
 }};
 const add=(map,type,listener)=>{const rows=map.get(type)||[];rows.push(listener);map.set(type,rows);};
 const onPasswords=callback=>{listeners.push(callback);return()=>{const index=listeners.indexOf(callback);if(index>=0)listeners.splice(index,1);};};
 const pageDocument={readyState:'complete',activeElement:null,
  get visibilityState(){return clock>=(options.visibleAt??0)?'visible':'hidden';},
  hasFocus(){return options.focused!==false&&(native?native.focused():!!this.activeElement)&&this.visibilityState==='visible';},
  addEventListener:(type,listener)=>add(pageListeners,type,listener),removeEventListener(){},
  getElementById:id=>fields[id]||null,querySelector:selector=>fields[selector.slice(1)]||null,
  elementFromPoint:(x,y)=>options.covered?{}:Object.values(fields).find(e=>{const r=e.getBoundingClientRect();return x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height;})||null
 };
 const form={id:'owned65-form',action:url,querySelectorAll:()=>[fields['owned65-user'],fields['owned65-password']],closest:()=>form};
 const fields={};for(const [index,id]of ['owned65-user','owned65-password','owned65-submit'].entries()){
  fields[id]={id,localName:index===2?'button':'input',type:index===0?'text':index===1?'password':'submit',
   autocomplete:index===0?'username':index===1?'current-password':'',name:id,value:'',textContent:index===2?'Sign in':'',
   isConnected:true,disabled:false,hidden:false,readOnly:false,form,closest:selector=>selector==='form'?form:fields[id],contains:value=>value===fields[id],
   scrollIntoView(){if(native&&id==='owned65-user'&&options.atPointer){options.atPointer({native,model,setClock:value=>{clock=value;}});}},
   getBoundingClientRect:()=>({x:20,y:20+index*50,width:200,height:32})};
 }
 const passwordContext=()=>manager?manager.context():{origin:focused&&clock>=(options.policyAt??0)?origin:'',hasForm:!!focused&&clock>=(options.policyAt??0)};
 const model={tree:{id:'p1'},slots:{},active:'p1',classicTabId:null,focusPane:null,focusAI:false,aiOpen:false};
 const shellContext=vm.createContext({document,doc:document,prompt,dialog:managerDialog,N:{passwords:async action=>{assert.equal(action,'state');return stateGate.promise;},onPasswords},
  show:async value=>{await showGate.promise;value.open=true;managerDialog.open=options.managerOpen===true;},render(){},status(){},tr:ru=>ru,
  promptElement:selector=>{assert.equal(selector,'#password-save-message');return closeState.message;},
  $:selector=>{assert.ok(['#password-search','#password-entries'].includes(selector));return selector==='#password-search'?closeState.search:closeState.entries;},
  cancelSearch(){closeState.searchCancelled++;},clearDisplayed(){closeState.displayCleared++;},
  MouseNative:{onPasswords,browser:async()=>true,passwords:async action=>{assert.equal(action,'state');return manager?manager.call('state'):{context:passwordContext()};},
   testSignedUpgradePage:async args=>{assert.ok(native,'The immutable65 path must not call the new65 operation');presentationCalls.push({...args,at:clock});return native.read(args);}},
  MouseTest:{model,openPage:async()=>{model.classicTabId='owned-login-tab';return{id:'owned-login-tab'};},renderTree(){},applySide(){},requestLayout(){},save:async()=>true,
   layoutNow:async()=>{assert.ok(native);layoutCalls.push({requestedAt:clock});clock=Math.max(clock,options.layoutAt??0);native.present();await advance();layoutCalls.at(-1).acknowledgedAt=clock;}},MouseFlush:async()=>true});
 vm.runInContext('let promptSequence=0,disposed=false,offer=null,state=null,epoch=0,auth=null,recoveryCode="",recoveryMode=false,bindingMode=false;'
  +(options.omitClosePrompt?'':closePromptSource)+closeSource+presentOfferSource+subscriptionSource,shellContext);
 const pageWindow={innerWidth:1000,innerHeight:800,location:{href:url,origin},crypto:{randomUUID:()=> 'owned-fixture-document'},
  setTimeout:()=>0,getComputedStyle:()=>({visibility:'visible',display:'block'}),
  addEventListener:(type,listener)=>add(windowListeners,type,listener),removeEventListener(){}};
 const pageContext=vm.createContext({document:pageDocument,window:pageWindow,location:pageWindow.location,performance:{timeOrigin:1},Date:{now:()=>clock}});
 const emitPage=(type,id,extra={})=>{const event={type,target:fields[id]||form,isTrusted:options.untrustedInput!==true,...extra};for(const callback of [...(pageListeners.get(type)||[])])callback(event);};
 if(options.realManager){
  const wc=Object.assign(new EventEmitter(),{id:31,mainFrame:{url},getURL:()=>url,isDestroyed:()=>false});
  const tab={id:'owned-login-tab',project:'owned-project',get visible(){return clock>=(options.nativeVisibleAt??options.visibleAt??0);}};
  const win=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:{isDestroyed:()=>false,send:(channel,value)=>{assert.equal(channel,'mouse:password-event');for(const listener of [...listeners])listener(value);}}});
  const ipcMain=Object.assign(new EventEmitter(),{handle(){},removeHandler(){}});
  wc.send=(channel,value)=>{assert.equal(channel,'mouse:password-policy');policyQueue.push(value);};
  manager=new PasswordManager({vault:{status:async()=>({...account}),state:()=>({...account})},win,browser:{project:'owned-project',disposed:false},
   ipcMain,trusted(){},now:()=>clock,setTimer:()=>({unref(){}}),clearTimer(){}});
  // Observe the actual manager's already-created asynchronous state notifications.
  // Rejections become failures of this fixture before its test completes.
  const actualChanged=manager.changed.bind(manager);
  manager.changed=(...args)=>{const task=actualChanged(...args);changedTasks.push(task.then(()=>({ok:true}),error=>({ok:false,error})));return task;};
  manager.track(wc,tab);
  createPasswordPageTools().listen({document:pageDocument,window:pageWindow,
   send:(channel,value)=>{if(options.wrongNonce&&channel!=='mouse:password-page-ready')value={...value,nonce:'foreign-nonce'};ipcMain.emit(channel,{sender:wc,senderFrame:wc.mainFrame},value);},
   subscribe:callback=>{receivePolicy=callback;return()=>{};}});
 }
 const advance=async()=>{
  if(clock>=(options.policyAt??0)&&receivePolicy)while(policyQueue.length)receivePolicy('policy',policyQueue.shift());
  if(!manager&&submitted&&!emitted&&clock>=(options.offerAt??0)){emitted=true;for(const listener of [...listeners])listener({kind:'save',id:'owned-form-candidate',origin,username,accountLoginRequired:false});}
  if(clock>=(options.stateAt??100))stateGate.resolve(account);if(clock>=(options.showAt??200))showGate.resolve();await flush();
 };
 const realUntil=vm.runInNewContext('('+untilSource+')',{Date:{now:()=>clock},sleep:async ms=>{assert.ok(ms>0&&ms<=100);clock+=ms;await advance();}});
 const shell={},pageClient={close(){},async send(method,args){
  if(method==='Input.insertText'){credentialInputs++;fields[focused].value+=args.text;emitPage('input',focused);return;}
  assert.equal(method,'Input.dispatchMouseEvent');pointerCommands.push({...args,at:clock});const e=pageDocument.elementFromPoint(args.x,args.y),delivered=native.state.visible&&native.focused();
  if(!delivered)return;if(args.type==='mousePressed'){emitPage('pointerdown',e.id,{clientX:args.x,clientY:args.y,button:0,pointerId:1});emitPage('mousedown',e.id,{clientX:args.x,clientY:args.y,button:0});if(e!==pageDocument.activeElement){focused=e.id;pageDocument.activeElement=e;emitPage('focusin',e.id);}await advance();}
  else{assert.equal(args.type,'mouseReleased');emitPage('pointerup',e.id,{clientX:args.x,clientY:args.y,button:0,pointerId:1});emitPage('mouseup',e.id,{clientX:args.x,clientY:args.y,button:0});emitPage('click',e.id,{clientX:args.x,clientY:args.y,button:0});pageClicks.push(e.id);if(e.id==='owned65-submit'){submitCount++;emitPage('submit','owned65-form');submitted=true;}await advance();}
 }};
 const context=vm.createContext({assert,report,origin,input:{mode:options.installed66?'read':options.predecessor?'write':'isolated-dialog',version:options.installed66?'6.0.66':'6.0.65'},live:{shell,pid:77},savePromptState,saveFormPageState,observeSaveFormInput,saveFormNativeState,Date:{now:()=>clock},
  vault:async()=>({unlocked:++vaultReads===1?(options.beforeUnlocked??account.unlocked):(options.afterUnlocked??account.unlocked),saveWithoutUnlock:true,context:passwordContext()}),
  evaluate:async(client,expression)=>vm.runInContext(expression,client===shell?shellContext:pageContext),
  page:async()=>({client:pageClient,targetId:'owned-page-target'}),save:async()=>{},
  until:async(read,label,ms,deadline)=>{waits.push({label,ms:ms??20000,deadline,startedAt:clock});return realUntil(read,label,ms,deadline);},
  click:async(client,selector)=>{
   if(client===shell){assert.equal(selector,'#password-save-now');assert.equal(prompt.open,true);assert.equal(button.disabled,false);clicks.push(clock);prompt.open=false;return;}
   if(selector==='#owned65-submit'){submitCount++;emitPage('submit','owned65-form');submitted=true;await advance();}
   else{focused=selector.slice(1);pageDocument.activeElement=fields[focused];emitPage('focusin',focused);await advance();}
  }});
 if(native){const actualClick=vm.runInContext('(()=>{'+clickSource+'\n return click;})()',context);const originalClick=context.click;context.click=(client,selector,guard)=>client===shell?originalClick(client,selector):actualClick(client,selector,guard);}
 let body=options.driverBody||saveFormSource;
 if(options.source9){
  const begin=body.indexOf('   // The main-owned candidate event'),end=body.indexOf('   // The existing Save button');assert.ok(begin>=0&&end>begin);
  body=body.slice(0,begin)+`   const offer=await until(()=>evaluate(live.shell,'globalThis.__mouse665SaveOffer'),'real page save candidate');
   const prompt=await evaluate(live.shell,'(()=>{const d=document.querySelector("#password-save-prompt");return{open:!!d?.open,inputs:d?.querySelectorAll("input").length,managerOpen:document.querySelector("#mouse-password-dialog")?.open===true};})()');assert.equal(prompt.open,true);
`+body.slice(end);
 }
 const run=vm.runInContext(body+'\n saveForm;',context);
 return{run:async()=>{try{return await run(username,secret,options.locked===true);}finally{
   const failures=[];for(const task of changedTasks){const result=await task;closeState.completedChanges++;if(!result.ok)failures.push(result.error);}
   if(failures.length)throw failures[0];
  }},report,clicks,waits,manager,closeState,native,presentationCalls,pointerCommands,pageClicks,layoutCalls,get now(){return clock;},get submits(){return submitCount;},get inputs(){return credentialInputs;},secret};
}

test('Source9 immediate dialog assertion rejects a still-pending shipped renderer offer',async()=>{
 const old=saveFixture({source9:true});await assert.rejects(old.run(),/false !== true/);assert.deepEqual(old.clicks,[]);assert.equal(old.now,0);
});

test('the actual save caller waits through shipped renderer state and overlay work before clicking',async()=>{
 const fixed=saveFixture();const result=await fixed.run();assert.deepEqual(fixed.clicks,[200]);assert.equal(result.saved,true);
 assert.deepEqual(JSON.parse(JSON.stringify(result.prompt)),{open:true,inputs:0,managerOpen:false});
 assert.equal(fixed.waits.length,5,'three input readiness waits share the candidate deadline, followed by the existing save acknowledgement');assert.ok(fixed.waits.slice(0,4).every(row=>row.ms===20000&&row.deadline===20000));
 assert.equal(fixed.report.saveFormObservation.candidateReceived,true);assert.equal(fixed.report.saveFormObservation.saveReady,true);
 assert.equal(JSON.stringify(fixed.report).includes(fixed.secret),false);
});

test('a late candidate does not grant a second deadline for its asynchronous prompt',async()=>{
 const f=saveFixture({offerAt:19900,stateAt:19900,showAt:20100});await assert.rejects(f.run(),/real page save candidate and actual visible dialog/);
 assert.equal(f.now,20000);assert.equal(f.waits.length,4);assert.deepEqual(f.clicks,[]);assert.equal(f.report.saveFormObservation.candidateReceived,true);assert.equal(f.report.saveFormObservation.prompt.open,false);
});

test('missing overlay completion or an unavailable Save control expires without clicking',async()=>{
 for(const options of [{showAt:Infinity},{buttonHidden:true},{buttonDisabled:true}]){
  const f=saveFixture(options);await assert.rejects(f.run(),/real page save candidate and actual visible dialog/);assert.equal(f.now,20000);assert.equal(f.waits.length,4);assert.deepEqual(f.clicks,[]);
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


test('actual driver waits for visible native ownership and real password policy before one locked save submit',async()=>{
 const f=saveFixture({realManager:true,locked:true,visibleAt:300,nativeVisibleAt:300,policyAt:500});
 const result=await f.run();assert.equal(result.saved,true);assert.equal(f.submits,1);assert.equal(f.inputs,2);
 assert.equal(f.manager.pending.size,1,'Only the actual PasswordPage to PasswordManager submit creates a candidate');
 assert.equal(f.report.saveFormObservation.focusContext.origin,'http://127.0.0.1:49152');assert.equal(f.report.saveFormObservation.focusContext.hasForm,true);
 assert.ok(f.waits.slice(0,4).every(row=>row.deadline===20000));assert.ok(f.now>=500&&f.now<20000);
 assert.equal(f.report.saveFormObservation.events.filter(e=>e.type==='submit'&&e.trusted).length,1);
 assert.equal(JSON.stringify(f.report).includes(f.secret),false);
 assert.ok(f.closeState.completedChanges>0);assert.equal(f.closeState.message.hidden,true);
 assert.ok(f.closeState.searchCancelled>0);assert.ok(f.closeState.displayCleared>0);
 assert.equal(f.closeState.search.value,'');assert.equal(f.closeState.entries.cleared,true);
 const missing=saveFixture({realManager:true,locked:true,omitClosePrompt:true});
 await assert.rejects(missing.run(),/closePrompt is not defined/);
 assert.ok(missing.closeState.completedChanges>0,'The original missing collaborator must fail before this test returns');
});

test('hidden, unfocused, foreign-nonce and unavailable policy forms expire before credentials or submit',async()=>{
 for(const options of [{visibleAt:Infinity},{nativeVisibleAt:Infinity},{policyAt:Infinity},{focused:false},{covered:true},{wrongNonce:true}]){
  const f=saveFixture({realManager:true,locked:true,...options});
  await assert.rejects(f.run(),/actual visible owned login form|trusted owned form focus accepted by password manager/);
  assert.equal(f.now,20000);assert.equal(f.inputs,0);assert.equal(f.submits,0);assert.equal(f.manager.pending.size,0);assert.deepEqual(f.clicks,[]);
  assert.equal(JSON.stringify(f.report).includes(f.secret),false);
 }
});

test('missing candidate preserves the real input witness without starting a second prompt budget',async()=>{
 const f=saveFixture({offerAt:Infinity,visibleAt:300,policyAt:500});
 await assert.rejects(f.run(),/real page save candidate and actual visible dialog/);
 assert.equal(f.now,20000);assert.equal(f.inputs,2);assert.equal(f.submits,1);assert.equal(f.report.saveFormObservation.candidateReceived,false);
 assert.equal(f.report.saveFormObservation.events.filter(e=>e.type==='submit'&&e.trusted).length,1);
 assert.ok(f.waits.every(row=>row.deadline===20000));assert.deepEqual(f.clicks,[]);assert.equal(JSON.stringify(f.report).includes(f.secret),false);
});

test('installed66 actual save caller awaits native layout and one focus preparation before its first real CDP click',async()=>{
 const f=saveFixture({installed66:true,realManager:true,locked:true,layoutAt:300,focusAt:500});let result;
 try{result=await f.run();}catch(error){assert.fail(error.message+'; observed '+JSON.stringify({layoutAcknowledgements:f.layoutCalls.length,focusPreparations:f.presentationCalls.filter(row=>row.focus).length,pointerCommands:f.pointerCommands.map(({type,at})=>({type,at})),credentialInputs:f.inputs,submits:f.submits}));}
 assert.equal(result.saved,true);assert.equal(f.layoutCalls.length,1);assert.deepEqual(f.layoutCalls[0],{requestedAt:0,acknowledgedAt:300});
 assert.deepEqual(f.native.calls,['show','window-focus','page-focus']);assert.equal(f.presentationCalls.filter(row=>row.focus===true).length,1);
 assert.deepEqual(f.pageClicks,['owned65-user','owned65-password','owned65-submit']);assert.equal(f.pointerCommands.length,6);assert.equal(f.pointerCommands[0].at,500);assert.equal(f.pointerCommands[0].type,'mousePressed');
 assert.equal(f.submits,1);assert.equal(f.inputs,2);assert.equal(f.manager.pending.size,1);assert.ok(f.waits.slice(0,-1).every(row=>row.ms===20000&&row.deadline===20000));
 const observation=f.report.saveFormObservation,p=observation.presentation;assert.equal(p.layoutAcknowledgedAt,300);assert.equal(p.pointer.selector,'#owned65-user');assert.equal(p.pointer.pressedAt,500);assert.equal(p.pointer.releasedAt,500);
 assert.ok(observation.page.delivery.some(row=>row.type==='click'&&row.id==='owned65-user'&&row.trusted===true));assert.ok(observation.page.delivery.every(row=>!Object.hasOwn(row,'value')));
 assert.ok(observation.events.every(row=>['input','submit'].includes(row.type)));assert.equal(observation.events.filter(row=>row.type==='submit'&&row.trusted).length,1);assert.equal(JSON.stringify(f.report).includes(f.secret),false);
});

test('installed66 preparation cannot extend the shared20s deadline or post a late first pointer',async()=>{
 for(const [name,options,message]of [
  ['late-layout',{layoutAt:20000},/expired while awaiting owned native layout/],
  ['never-presented',{presented:false},/actual owned native page presentation/],
  ['never-focused',{focusAt:Infinity},/actual owned native window and page focus/],
  ['late-point',{atPointer:({setClock})=>setClock(20000)},/expired before the single pointer press/]
 ]){
  const f=saveFixture({installed66:true,realManager:true,locked:true,...options});await assert.rejects(f.run(),message,name);assert.equal(f.now,20000,name);assert.deepEqual(f.pointerCommands,[],name);assert.equal(f.inputs,0,name);assert.equal(f.submits,0,name);assert.equal(f.manager.pending.size,0,name);
  assert.equal(f.layoutCalls.length,1,name);assert.ok(f.presentationCalls.filter(row=>row.focus).length<=1,name);assert.ok(f.waits.every(row=>row.deadline===20000),name);assert.equal(JSON.stringify(f.report).includes(f.secret),false,name);
 }
});

test('installed66 first-pointer guard rejects a changed owner, selection, bounds or focus after coordinates are requested',async()=>{
 for(const [name,atPointer]of [
  ['process',({native})=>{native.context.process.pid=78;}],
  ['account',({native})=>{native.context.profileContext.active=3;native.context.accountClient.snapshot=()=>({accountId:3});}],
  ['selection',({model})=>{model.classicTabId='another-owned-tab';}],
  ['bounds',({native})=>{native.state.bounds.width--;}],
  ['focus',({native})=>{native.state.windowFocused=false;}]
 ]){
  const f=saveFixture({installed66:true,realManager:true,locked:true,atPointer});await assert.rejects(f.run(),/installed process|original account|remain current/,name);
  assert.deepEqual(f.pointerCommands,[],name);assert.equal(f.inputs,0,name);assert.equal(f.submits,0,name);assert.equal(f.manager.pending.size,0,name);assert.equal(f.presentationCalls.filter(row=>row.focus===true).length,1,name);
 }
});

test('actual installed66 main presentation gate uses the client phase and focuses only one valid owned native page',()=>{
 const f=nativePresentationFixture();f.present();assert.equal(Object.hasOwn(f.context.accountClient.snapshot(),'phase'),false,'Actual account snapshot contains identity, not the client lifecycle phase');
 const before=f.read();assert.equal(before.accountId,2);assert.equal(before.windowFocused,false);assert.equal(before.pageFocused,false);assert.equal(before.focusPrepared,false);
 const after=f.read({focus:true});assert.equal(after.windowFocused,true);assert.equal(after.pageFocused,true);assert.equal(after.focusPrepared,true);assert.deepEqual(f.calls,['show','window-focus','page-focus']);
 assert.throws(()=>f.read({focus:true}),/single focus preparation/);assert.equal(f.calls.length,3);
 for(const change of [x=>{x.context.test=false;},x=>{x.context.isMac=false;},x=>{x.context.process.env.CI='false';},x=>{x.context.app.getVersion=()=> '6.0.65';},x=>{x.context.process.argv=[];}]){
  const invalid=nativePresentationFixture();invalid.present();change(invalid);assert.throws(()=>invalid.read({focus:true}),/CI-only/);assert.deepEqual(invalid.calls,[]);
 }
 const sender=nativePresentationFixture();sender.present();assert.throws(()=>sender.rawRead({},sender.args));assert.deepEqual(sender.calls,[]);
 const foreign=nativePresentationFixture();foreign.present();assert.throws(()=>foreign.read({url:'http://127.0.0.1:49153/fixture/upgrade-login',focus:true}),/exact owned loopback/);assert.deepEqual(foreign.calls,[]);
 const hidden=nativePresentationFixture();hidden.present();hidden.state.bounds.width=0;assert.throws(()=>hidden.read({focus:true}),/single focus preparation/);assert.deepEqual(hidden.calls,[]);
});

const settingsSource=fs.readFileSync(path.join(__dirname,'../desktop/mouse/settings-panel.js'),'utf8');
const settingsButtons=new Set([...settingsSource.matchAll(/<button\b[^>]*\bid="([^"]+)"/g)].map(match=>'#'+match[1]));
const avatarSource=fs.readFileSync(path.join(__dirname,'../desktop/mouse/avatar-picker.js'),'utf8');
const functionBody=(source,start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const promptAvatarSource=functionBody(settingsSource,' async function promptAvatar(','\n async function refreshProfile(');
const avatarOpenSource=functionBody(avatarSource,' async function open(','\n async function save(');
const avatarSaveSource=functionBody(avatarSource,' async function save(','\n async function cancel(');
const avatarCancelSource=functionBody(avatarSource,' async function cancel(','\n for(const button of dialog.querySelectorAll');
const avatarHideSource=functionBody(avatarSource,' function hide(','\n async function load(');
function accountAvatarFixture(options={}){
 let clock=0,stateReads=0,skipCalls=0,selectCalls=0,settingsOpen=false,accountPage=false,editing=false,loaded=false;
 const initialState=deferred(),show=deferred(),skip=deferred(),inputs=[],receipt={version:options.version||'6.0.66',pid:1234};
 const preset='mouse-m01-max',profile={avatar:null,avatarPresetId:null,avatarChoicePending:options.pending!==false,name:'private fixture presentation',mouseId:options.signed?2:null};
 let context;
 const visible={settings:()=>!picker.open&&!settingsOpen,accountPage:()=>settingsOpen&&!picker.open,
  guestPicker:()=>settingsOpen&&accountPage&&!options.signed&&!picker.open,editProfile:()=>settingsOpen&&accountPage&&options.signed&&!picker.open,
  profilePicker:()=>settingsOpen&&editing&&!picker.open,skip:()=>picker.open,choose:()=>picker.open&&loaded,closeSettings:()=>settingsOpen&&!picker.open};
 const nodes=Object.fromEntries(Object.keys(AVATAR_CONTROLS).map((key,i)=>[key,{hidden:false,disabled:false,closest:()=>null,contains:()=>false,
  getBoundingClientRect:()=>({x:10,y:10+i*30,width:visible[key]()?100:0,height:visible[key]()?20:0})}]));
 const card={dataset:{presetId:preset,rarity:'common',locked:'false'},hidden:false,disabled:false,closest:()=>null,contains:()=>false,
  getBoundingClientRect:()=>({x:250,y:100,width:picker.open&&loaded?100:0,height:picker.open&&loaded?100:0})};
 const picker={open:options.open===true,isConnected:true,matches:()=>picker.open,close(){picker.open=false;},querySelector(selector){
  if(selector==='[tabindex="0"]')return null;
  if(selector==='.avatar-picker-item[aria-selected="true"]')return picker.open&&loaded&&vm.runInContext('selected',context)===preset?card:null;
  return nodes.skip;
 },querySelectorAll:()=>picker.open&&loaded?[card]:[]};
 const settings={get open(){return settingsOpen;},matches:()=>false};
 const doc={activeElement:null,get readyState(){return clock>=(options.readyAt??200)?'complete':'interactive';},documentElement:{dataset:{mouseReady:'true'},clientWidth:1000,clientHeight:700},
  querySelector(selector){
   if(selector==='#mouse-avatar-picker')return picker;if(selector==='#settings-dialog')return settings;
   if(selector==='dialog[open]:not([data-nonmodal])')return picker.open?picker:null;
   const key=Object.keys(AVATAR_CONTROLS).find(key=>AVATAR_CONTROLS[key]===selector);
   // Do not fabricate a Settings navigation item from the driver's table.
   // The predecessor's account entry must exist in the shipped button markup.
   if(key)return key==='accountPage'&&!settingsButtons.has(selector)?null:nodes[key];
   throw Error('Unexpected avatar selector: '+selector);
  },querySelectorAll:()=>[...(picker.open?[picker]:[]),...(settingsOpen?[settings]:[])],elementFromPoint(x,y){
   return [...Object.values(nodes),card].find(node=>{const r=node.getBoundingClientRect();return r.width>0&&x>=r.x&&x<=r.x+r.width&&y>=r.y&&y<=r.y+r.height;})||null;
  }};
 context=vm.createContext({MouseNative:{profile:async()=>structuredClone(profile)},MouseTest:{settingsUI:{isOpen:()=>settingsOpen,avatarPicker:{isOpen:()=>vm.runInContext('opened',context)}}},
  performance:{timeOrigin:1000},document:doc,doc,dialog:picker,m:{ready:true,privateMode:false},
  N:{profile:async action=>{
   if(action==='state')return ++stateReads===1?initialState.promise:structuredClone(profile);
   if(action==='skip-avatar'){skipCalls++;return skip.promise;}
   assert.equal(action,'select-avatar');selectCalls++;if(options.selectNever)return new Promise(()=>{});profile.avatar='data:image/png;base64,fixture';profile.avatarPresetId=preset;profile.avatarChoicePending=false;
   if(options.changeIdentity)profile.mouseId=3;return structuredClone(profile);
  }},
  show:async(d,{isCurrent})=>{if(options.showFailure&&stateReads===1&&!settingsOpen)throw Error('Settings document is navigating');await show.promise;if(!isCurrent())return false;d.open=true;return true;},
  profileValue:value=>value,renderProfile(){},render(){},notice(){},status(){},tr:ru=>ru,onChange(){},load:async()=>{loaded=true;vm.runInContext('items=[{presetId:"'+preset+'",rarity:"common"}];selected="'+preset+'";loading=false',context);return true;},
  $:()=>({querySelector:()=>null})});
 vm.runInContext('let avatarPrompted=false,profileSerial=0,profileState=null,profile=null,opened=false,opening=false,firstRun=false,busy=false,loading=false,serial=0,selected=null,filter="all",items=[],unlocked=new Set(),catalogue=null,anchor=null;const current=()=>items.find(item=>item.presetId===selected),allowed=item=>item?.rarity==="common";'+avatarHideSource+avatarOpenSource+avatarCancelSource+avatarSaveSource+promptAvatarSource+';const avatarPicker={open};',context);
 if(options.startup!==false)vm.runInContext('void promptAvatar()',context);
 const advance=async()=>{
  if(clock>=(options.profileAt??100))initialState.resolve(structuredClone(profile));
  if(clock>=(options.showAt??200))show.resolve();
  if(skipCalls&&clock>=(options.skipAt??300)){profile.avatarChoicePending=false;if(options.changeIdentity)profile.mouseId=3;skip.resolve(structuredClone(profile));}
  await flush();
 };
 const realUntil=vm.runInNewContext('('+untilSource+')',{Date:{now:()=>clock},sleep:async ms=>{clock+=ms;await advance();}});
 const read=async()=>{
  const value=accountAvatarObservation(await vm.runInContext('('+accountAvatarState.toString()+')('+JSON.stringify(AVATAR_CONTROLS)+')',context));
  if(options.version==='6.0.65'&&options.showFailure&&clock>=(options.readyAt??200)&&options.startupProof!==false)
   value.startup=predecessorAvatarStartup("Error occurred in handler for 'mouse:settings-overlay': Error: Settings document is navigating\n    at set (/owned/Applications/Mouse Browser.app/Contents/Resources/app.asar/mouse-settings-overlay.cjs:44:28)\nMOUSE_READY 6.0.65\n",{pid:1234,logName:'account-upgrade65-register-app.log'});
  return value;
 };
 const click=async selector=>{
  const step=Object.keys(AVATAR_CONTROLS).find(key=>AVATAR_CONTROLS[key]===selector)||'preset';inputs.push({at:clock,selector,step});
  if(step==='skip')void vm.runInContext('cancel()',context);
  else if(step==='settings')settingsOpen=true;
  else if(step==='accountPage')accountPage=true;
  else if(step==='editProfile')editing=true;
  else if(step==='guestPicker'||step==='profilePicker')void vm.runInContext('open({profile:'+JSON.stringify(profile)+',firstRun:false})',context);
  else if(step==='preset'){assert.equal(selector,'#mouse-avatar-grid .avatar-picker-item[data-preset-id="'+preset+'"]');vm.runInContext('selected="'+preset+'"',context);}
  else if(step==='choose')void vm.runInContext('save()',context);
  else if(step==='closeSettings')settingsOpen=false;
  else throw Error('Unexpected user input');
  await flush();return[{type:'click',trusted:options.trusted!==false&&step!==options.untrustedStep,selector}];
 };
 return{profile,picker,inputs,receipt,read,async tick(to){clock=to;await advance();},get now(){return clock;},get skipCalls(){return skipCalls;},get selectCalls(){return selectCalls;},
  run:()=>settleAccountAvatar({read,click,until:realUntil,receipt,now:()=>clock})};
}

test('an early closed avatar sample does not mean the shipped asynchronous first-run offer is settled',async()=>{
 const f=accountAvatarFixture();assert.equal((await f.read()).picker.open,false);
 await f.tick(100);await f.tick(200);assert.equal(f.picker.open,true);
 const prompt={open:false},ctx=vm.createContext({N:{passwords:async()=>({private:false})},dialog:{open:false},doc:{querySelector:()=>f.picker},
  prompt,show:async()=>{prompt.open=true;},render(){}});
 vm.runInContext('let promptSequence=0,disposed=false,offer={id:"owned-candidate"},state=null;'+presentOfferSource,ctx);
 await vm.runInContext('presentOffer("owned-candidate")',ctx);assert.equal(prompt.open,false,'The actual shipped offer declines while the later avatar modal owns the shell');
 assert.equal(f.inputs.length,0);
});

test('account initialization waits for the shipped avatar modal and persists one trusted Skip before form work',async()=>{
 const f=accountAvatarFixture();await f.run();
 assert.equal(f.receipt.initial.picker.open,false);assert.equal(f.receipt.before.picker.modal,true);assert.equal(f.receipt.complete,true);
 assert.equal(f.receipt.performed,true);assert.equal(f.inputs.length,1);assert.equal(f.skipCalls,1);assert.equal(f.inputs[0].at,200);
 assert.equal(f.receipt.after.profile.avatarChoicePending,false);assert.equal(f.receipt.after.picker.open,false);
 assert.equal(f.receipt.initial.profile.preservedSha256,f.receipt.after.profile.preservedSha256);assert.equal(f.now,300);
 assert.equal(JSON.stringify(f.receipt).includes('private fixture presentation'),false);
});

test('a completed avatar choice performs no click and an ordinary editor is never dismissed',async()=>{
 const done=accountAvatarFixture({pending:false,startup:false});await done.run();assert.equal(done.receipt.performed,false);assert.deepEqual(done.inputs,[]);
 const editor=accountAvatarFixture({pending:false,open:true,startup:false});await assert.rejects(editor.run(),/ordinary avatar editor/);assert.deepEqual(editor.inputs,[]);
});

test('avatar readiness and persistence share one20s deadline without repeating Skip',async()=>{
 const never=accountAvatarFixture({showAt:Infinity});await assert.rejects(never.run(),/offer or witnessed predecessor/);assert.equal(never.now,20000);assert.deepEqual(never.inputs,[]);
 const late=accountAvatarFixture({showAt:19900,skipAt:20100});await assert.rejects(late.run(),/Skip persists and closes/);assert.equal(late.now,20000);assert.equal(late.inputs.length,1);assert.equal(late.skipCalls,1);assert.equal(late.receipt.complete,false);
});

test('untrusted Skip and profile changes cannot complete account initialization',async()=>{
 const untrusted=accountAvatarFixture({trusted:false});await assert.rejects(untrusted.run(),/one trusted click/);assert.equal(untrusted.inputs.length,1);assert.equal(untrusted.receipt.complete,false);
 const changed=accountAvatarFixture({changeIdentity:true});await assert.rejects(changed.run(),/Skip persists and closes/);assert.equal(changed.inputs.length,1);assert.equal(changed.receipt.complete,false);
});

test('predecessor account entry uses the shipped profile card and its ordinary account handler',()=>{
 const selector=AVATAR_CONTROLS.accountPage;assert.ok(settingsButtons.has(selector),'Account entry must be a declared Settings button');
 const start=" $('"+selector+"').onclick=",source=functionBody(settingsSource,start,"\n $('#settings-profile-save')");assert.ok(source.startsWith(start));
 const button={},search={value:'old query'},main={scrollTop:200},events=[];
 const context={m:{privateMode:false},profileBusy:false,profileState:{},accountUI:{},selectedPage:'overview',
  $:value=>{const node={[selector]:button,'#settings-search':search,'.settings-main':main}[value];assert.ok(node);return node;},
  filter(){events.push('filter:'+context.selectedPage);},renderProfile(){events.push('renderProfile');}};
 vm.runInNewContext(source,context);assert.equal(typeof button.onclick,'function');button.onclick();
 assert.equal(context.selectedPage,'account');assert.equal(search.value,'');assert.equal(main.scrollTop,0);assert.deepEqual(events,['filter:account','renderProfile']);
});

test('published65 refused startup uses one visible guest Settings sequence and the shipped avatar save',async()=>{
 const f=accountAvatarFixture({version:'6.0.65',showFailure:true});await f.run();
 assert.equal(f.receipt.schema,2);assert.equal(f.receipt.path,'settings-common-avatar');assert.equal(f.receipt.accountRoute,'guest');
 assert.equal(f.receipt.before.picker.open,false);assert.equal(f.receipt.before.profile.avatarChoicePending,true);
 assert.equal(f.receipt.startup.rejectedBeforeReady,true);assert.equal(f.receipt.before.ui.readyState,'complete');
 assert.deepEqual(f.inputs.map(row=>row.step),['settings','accountPage','guestPicker','preset','choose','closeSettings']);
 assert.ok(f.inputs.every(row=>row.at>=200&&row.at<20000));assert.equal(f.selectCalls,1);assert.equal(f.skipCalls,0);
 assert.equal(f.receipt.after.profile.avatarChoicePending,false);assert.equal(f.receipt.after.profile.avatarPresent,true);
 assert.equal(f.receipt.after.profile.avatarPresetId,f.receipt.selectedPresetId);assert.equal(f.receipt.after.ui.settingsOpen,false);
 assert.equal(f.receipt.after.profile.preservedSha256,f.receipt.initial.profile.preservedSha256);
 assert.equal(JSON.stringify(f.receipt).includes('data:image/png'),false);assert.equal(JSON.stringify(f.receipt).includes('private fixture presentation'),false);
});

test('the visible signed65 profile route adds exactly its existing Name and photo control',async()=>{
 const f=accountAvatarFixture({version:'6.0.65',showFailure:true,signed:true});await f.run();
 assert.equal(f.receipt.accountRoute,'signed');assert.deepEqual(f.inputs.map(row=>row.step),['settings','accountPage','editProfile','profilePicker','preset','choose','closeSettings']);
 assert.equal(f.selectCalls,1);assert.equal(f.skipCalls,0);assert.equal(f.receipt.complete,true);
});

test('manual initialization requires the exact64 startup refusal and never masks a65 failure',async()=>{
 for(const options of [{version:'6.0.65',showFailure:true,startupProof:false},{version:'6.0.66',showFailure:true},{version:'6.0.65',showAt:Infinity}]){
  const f=accountAvatarFixture(options);await assert.rejects(f.run(),/offer or witnessed predecessor/);assert.equal(f.now,20000);assert.deepEqual(f.inputs,[]);assert.equal(f.receipt.complete,false);
 }
});

test('manual initialization never retries an untrusted input or a failed avatar write',async()=>{
 const steps=['settings','accountPage','guestPicker','preset','choose','closeSettings'];
 for(const untrustedStep of steps){const f=accountAvatarFixture({version:'6.0.65',showFailure:true,untrustedStep});await assert.rejects(f.run(),/one trusted click/);assert.equal(f.inputs.length,steps.indexOf(untrustedStep)+1);assert.equal(f.receipt.complete,false);}
 const f=accountAvatarFixture({version:'6.0.65',showFailure:true,selectNever:true});await assert.rejects(f.run(),/selection persists and closes/);
 assert.equal(f.now,20000);assert.equal(f.inputs.length,5);assert.equal(f.selectCalls,1);assert.equal(f.receipt.complete,false);
 const changed=accountAvatarFixture({version:'6.0.65',showFailure:true,changeIdentity:true});await assert.rejects(changed.run(),/selection persists and closes/);assert.equal(changed.inputs.length,5);assert.equal(changed.receipt.complete,false);
});

test('predecessor readiness parsing binds complete original lines, exact frame, and the owned process log',()=>{
 const refusal="Error occurred in handler for 'mouse:settings-overlay': Error: Settings document is navigating\n    at set (/owned/Applications/Mouse Browser.app/Contents/Resources/app.asar/mouse-settings-overlay.cjs:44:28)\n",ready='MOUSE_READY 6.0.65\n',owner={pid:1234,logName:'account-upgrade65-register-app.log'};
 const good=predecessorAvatarStartup(refusal+ready,owner);assert.equal(good.rejectedBeforeReady,true);assert.equal(good.rejectionLine,1);assert.equal(good.readyLine,3);
 for(const text of [ready+refusal,refusal+ready.trimEnd(),refusal.replace(':44:28',':39:28')+ready,refusal+ready.replace('65','66')])assert.equal(predecessorAvatarStartup(text,owner).rejectedBeforeReady,false);
 assert.throws(()=>predecessorAvatarStartup(refusal+ready,{...owner,logName:'other.log'}));assert.throws(()=>predecessorAvatarStartup('x'.repeat(65537),owner));
});

test('save readiness retains bounded whitelisted modal facts without copying private IDs or page text',()=>{
 const privateId='private-account-page-title',dialogs=Array.from({length:20},(_,i)=>({id:i?'unknown-'+privateId:'mouse-avatar-picker',matches:()=>true}));
 const context={document:{readyState:'complete',visibilityState:'visible',documentElement:{dataset:{mouseReady:'true'}},
  querySelectorAll:()=>dialogs,querySelector:selector=>selector==='#password-save-prompt'?{open:false,querySelectorAll:()=>[]}:
   selector==='#password-save-now'?{getBoundingClientRect:()=>({width:0,height:0})}:{open:false}},Date:{now:()=>1234}};
 const result=vm.runInNewContext('('+savePromptState.toString()+')()',context);assert.equal(result.ready,false);assert.equal(result.passive.openDialogCount,20);assert.equal(result.passive.openDialogs.length,16);
 assert.equal(result.passive.openDialogs[0].id,'mouse-avatar-picker');assert.equal(result.passive.openDialogs[1].id,'other');assert.equal(JSON.stringify(result).includes(privateId),false);
});

function startupFixture(){
 const crypto=require('node:crypto'),hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
 const root='/owned/runner/mouse665-signed-upgrade-abc',binary=Buffer.from('controlled compiled boundary'),source=fs.readFileSync(path.join(__dirname,'mouse665-startup-observer.swift'));
 const input={mode:'read',version:'6.0.66',state:root+'/private-state.json',executable:root+'/Applications/Mouse Browser.app/Contents/MacOS/Mouse Browser',
  startupObserver:{status:'prepared',executable:root+'/mouse665-startup-observer',sha256:hash(binary),sourceSha256:hash(source)}};
 const owned={closed:false,child:{pid:43277,spawnfile:input.executable,exitCode:null,signalCode:null}};
 const runtime={platform:'darwin',arch:'arm64',pid:90,getuid:()=>501,geteuid:()=>501,env:{CI:'true',GITHUB_ACTIONS:'true',RUNNER_OS:'macOS',RUNNER_TEMP:'/owned/runner'}};
 const stat={isFile:()=>true,isSymbolicLink:()=>false,uid:501,mode:0o100700,size:binary.length};
 const observation={schema:1,kind:'mouse665-startup-observer',diagnosticOnly:true,readOnly:true,readBudgetMs:3000,status:'observed',phase:'complete',targetRevalidated:true,systemOwners:[],axTrusted:false,
  target:{pid:43277,parentPID:90,uid:501,sameOwnedExecutable:true,executablePathSHA256:'a'.repeat(64)}};
 const calls=[],dependencies={runtime,fs:{realpath:async file=>file,lstat:async()=>stat,readFile:async file=>file.endsWith('.swift')?source:binary},
  execute:(...args)=>{calls.push(args);return JSON.stringify(observation)+'\n';}};
 return{input,owned,runtime,stat,observation,calls,dependencies,run:()=>observeStartupFailure(input,owned,dependencies)};
}

test('startup failure executes the precompiled owned helper once with bounded output and no descriptor',async()=>{
 const f=startupFixture(),value=await f.run();assert.equal(value.status,'observed');assert.equal(value.diagnosticOnly,true);assert.equal(f.calls.length,1);
 const [file,args,options]=f.calls[0];assert.equal(file,f.input.startupObserver.executable);
 assert.deepEqual(args,['--observe','43277','90','501',f.input.executable]);assert.equal(options.timeout,5000);assert.equal(options.maxBuffer,256*1024);assert.equal(options.killSignal,'SIGKILL');
 assert.equal(JSON.stringify(args).includes('private-state'),false);assert.equal(JSON.stringify(value).includes('/owned/runner'),false);
});

test('the existing shell deadline invokes observation only on failure, before the existing sample',()=>{
 const begin=driverSource.indexOf(' const startupDiagnostic=async'),end=driverSource.indexOf(' const launch=async');
 const code=driverSource.slice(begin,end);assert.match(code,/catch\(error\)\{await startupDiagnostic\(expectedPid\);throw error;\}/);
 assert.ok(code.indexOf('observeStartupFailure(input,owned)')<code.indexOf("'/usr/bin/sample'"));
 assert.match(untilSource,/ms=20000/);assert.equal((driverSource.match(/await observeStartupFailure\(/g)||[]).length,1);
});

test('predecessor and ordinary sessions cannot execute the diagnostic helper',async()=>{
 for(const change of [f=>f.input.mode='write',f=>f.input.version='6.0.65',f=>f.runtime.env.CI='false',f=>f.runtime.env.GITHUB_ACTIONS='false',f=>f.runtime.platform='linux']){
  const f=startupFixture();change(f);const value=await f.run();assert.notEqual(value.status,'observed');assert.equal(f.calls.length,0);
 }
});

test('foreign or exited child, unowned helper and source or binary changes fail without running',async()=>{
 for(const change of [f=>f.owned.closed=true,f=>f.owned.child.exitCode=0,f=>f.owned.child.spawnfile='/foreign/Mouse',f=>f.stat.uid=502,
  f=>f.stat.mode=0o100777,f=>f.stat.isSymbolicLink=()=>true,f=>f.input.startupObserver.executable='/foreign/helper',
  f=>f.input.startupObserver.sha256='0'.repeat(64),f=>f.input.startupObserver.sourceSha256='0'.repeat(64),f=>f.input.startupObserver.status='compile-failed']){
  const f=startupFixture();change(f);const value=await f.run();assert.equal(value.status,'unavailable');assert.equal(f.calls.length,0);
 }
});

test('own helper expiry retains its completed AX snapshot and excludes command errors and stderr',async()=>{
 for(const signal of ['SIGALRM','SIGKILL']){
  const f=startupFixture();f.observation.phase='windows-complete';f.observation.status='observing';
  f.dependencies.execute=(...args)=>{f.calls.push(args);throw Object.assign(Error('private-fixture-secret'),{stdout:JSON.stringify(f.observation)+'\n{"unfinished":',stderr:'private-fixture-secret',signal,status:null,code:signal==='SIGKILL'?'ETIMEDOUT':null});};
  const value=await f.run();assert.equal(value.status,'incomplete');assert.equal(value.observation.phase,'windows-complete');assert.equal(value.termination.signal,signal);assert.equal(value.termination.timeout,signal==='SIGKILL');
  assert.equal(JSON.stringify(value).includes('private-fixture-secret'),false);assert.equal(f.calls.length,1);
 }
});

test('foreign owner, changed target and untrusted AX receipts are rejected',()=>{
 const owner={pid:70,uid:501,bundleID:'com.apple.SecurityAgent',appleCodeVerified:true,axStatus:'untrusted-no-read'};
 for(const change of [f=>f.observation.target.pid++,f=>f.observation.target.uid++,f=>f.observation.target.parentPID++,
  f=>f.observation.systemOwners=[{...owner,uid:502}],f=>f.observation.systemOwners=[{...owner,bundleID:'foreign'}],
  f=>f.observation.systemOwners=[{...owner,appleCodeVerified:false}],f=>f.observation.systemOwners=[{...owner,axWindows:[]}],
  f=>{f.observation.axTrusted=true;f.observation.systemOwners=[{...owner,axWindows:[{ownerPID:70,referencesTargetName:false,texts:['foreign text']}]}];}]){
  const f=startupFixture();change(f);assert.throws(()=>startupObserverReceipt(JSON.stringify(f.observation)+'\n',{pid:43277,parentPid:90,uid:501}));
 }
 const f=startupFixture();f.observation.systemOwners=[owner];assert.equal(startupObserverReceipt(JSON.stringify(f.observation)+'\n',{pid:43277,parentPid:90,uid:501}).axTrusted,false);
});

test('observer errors and oversized or incomplete output cannot replace the original failure with a new exception',async()=>{
 for(const output of ['', '{"unterminated":', 'x'.repeat(256*1024+1), '{}\n']){
  const f=startupFixture();f.dependencies.execute=()=>output;const value=await f.run();assert.equal(value.status,'unavailable');assert.equal(value.observation,undefined);
 }
 const f=startupFixture();f.dependencies.fs.readFile=async()=>{throw Error('private-keychain-secret');};
 const value=await f.run();assert.equal(value.status,'unavailable');assert.equal(JSON.stringify(value).includes('private-keychain-secret'),false);
});

test('production profile activation yields exactly the owned signed65 selector and refuses another generation or storage',async()=>{
 const os=require('node:os'),base=fs.mkdtempSync(path.join(os.tmpdir(),'mouse666-selector-'));
 try{
  const {MouseProfileContext}=require('../desktop/mouse-profile-context.cjs');
  const {ownedBaseSelector}=require('./mouse666-account-upgrade.cjs');
  const ctx=new MouseProfileContext(base);await ctx.activate(2);
  const selector=JSON.parse(fs.readFileSync(ctx.marker,'utf8'));
  assert.equal(ownedBaseSelector(selector,2).selectedStorage,'base');
  const cold=new MouseProfileContext(base);assert.equal(cold.active,2);assert.equal(cold.directory,base);
  for(const change of [{v:4},{guestIsolated:false},{accountId:3},{guestGeneration:'0'.repeat(32)},{selectedStorage:'mouse-guest'},{bindings:[]},{bindings:[{accountId:3,storage:'base'}]}])
   assert.throws(()=>ownedBaseSelector({...selector,...change},2));
 }finally{fs.rmSync(base,{recursive:true,force:true});}
});

test('both packaged versions require their matching CI flag and real layout before credentials',async()=>{
 for(const predecessor of [true,false]){
  const f=nativePresentationFixture(()=>0,{predecessor});f.present();assert.equal(f.read().accountId,2);
  f.context.process.argv.push(predecessor?'--mouse-666-signed-upgrade-probe':'--mouse-665-signed-upgrade-probe');
  assert.throws(()=>f.read({focus:true}),/CI-only/);assert.deepEqual(f.calls,[]);
 }
 const f=saveFixture({predecessor:true,realManager:true,locked:false,layoutAt:300,focusAt:500});
 const result=await f.run();assert.equal(result.saved,true);assert.equal(f.inputs,2);assert.equal(f.submits,1);
 assert.equal(f.presentationCalls.filter(x=>x.focus).length,1);assert.equal(f.layoutCalls.length,1);
 assert.ok(f.pointerCommands[0].at>=500);assert.equal(result.lockedAfter,false);
});
