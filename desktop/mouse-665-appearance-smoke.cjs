'use strict';
// Mac65 installed-app acceptance. Native pointer/key events operate the real
// controls and AppKit sampler; no picker result or input event is injected.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const rgb=hex=>hex.slice(1).match(/../g).map(value=>parseInt(value,16));

function settingsSnapshot(){
 const d=document.querySelector('#settings-dialog'),main=d.querySelector('.settings-main'),r=main.getBoundingClientRect(),m=MouseTest.model;
 return{open:d.open,theme:m.theme,appearance:m.appearance,scrollTop:main.scrollTop,scrollHeight:main.scrollHeight,clientHeight:main.clientHeight,
  picking:document.body.classList.contains('surface-color-picking'),visibility:getComputedStyle(d).visibility,
  dimDisplay:getComputedStyle(document.body,'::after').display,rect:{x:r.x,y:r.y,width:r.width,height:r.height},
  selected:document.querySelector('[data-settings-page][aria-current=page]')?.dataset.settingsPage,
  fields:[...d.querySelectorAll('[data-surface-hex]')].map(input=>({id:input.id,value:input.value,invalid:input.getAttribute('aria-invalid'),focused:document.activeElement===input})),
  sections:[...d.querySelectorAll('[data-settings-section]')].filter(section=>!section.hidden).map(section=>{const box=section.getBoundingClientRect();return{id:section.dataset.settingsSection,y:box.y,height:box.height,display:getComputedStyle(section).display,contentVisibility:getComputedStyle(section).contentVisibility};})};
}
function installSamplerReleaseWitness(){
 if(document.querySelector('#mouse665-sampler-release'))throw Error('Duplicate sampler input witness');
 const button=document.createElement('button');button.id='mouse665-sampler-release';button.type='button';button.textContent='Owned sampler input';
 Object.assign(button.style,{position:'fixed',left:'24px',top:'184px',width:'180px',height:'32px',zIndex:'2147483647'});
 globalThis.__mouse665SamplerRelease=[];button.addEventListener('click',event=>__mouse665SamplerRelease.push({trusted:event.isTrusted,type:event.type,target:event.target.id}));document.body.append(button);
 // The owned page retains the earlier password-input test. A default submit
 // button is a credential action, so this unrelated input witness must not
 // submit a form or ask the real password manager to offer a password save.
 return{id:button.id,tagName:button.tagName,type:button.type,formAssociated:button.form!==null};
}
function samplerRestoreTrace(action,request=0){
 const key='__mouse665SamplerRestoreTrace',prior=globalThis[key];
 if(action==='begin'){
  if(prior&&!prior.stopped)throw Error('Sampler restore observation already active');
  const dialog=document.querySelector('#settings-dialog'),picker=dialog?.querySelector('[data-surface="top"][data-surface-pick="color"]');
  if(!Number.isSafeInteger(request)||request<1||!dialog?.isConnected||!dialog.open||!picker)throw Error('Sampler restore observation context unavailable');
  const view=document.defaultView,origin=performance.timeOrigin,theme=MouseTest.model.theme;
  const trace={diagnosticOnly:true,source:'renderer MutationObserver and focus observation',requestSerial:request,timeOrigin:origin,theme,startedAt:Date.now(),startedPerformance:performance.now(),maxMilliseconds:15000,maxEvents:24,stopped:false,stopReason:'active',truncated:false,events:[]};
  let timer=0,observer;
  const copy=()=>({...trace,events:trace.events.map(row=>({...row}))});
  const record=(kind,extra={})=>{
   if(trace.stopped)return;
   if(performance.timeOrigin!==origin||!dialog.isConnected||MouseTest.model.theme!==theme){stop('document-context-changed');return;}
   if(trace.events.length>=trace.maxEvents){trace.truncated=true;stop('event-bound');return;}
   const active=document.activeElement;
   trace.events.push({kind,at:Date.now(),performanceAt:performance.now(),timeOrigin:origin,picking:document.body.classList.contains('surface-color-picking'),visibility:getComputedStyle(dialog).visibility,activePicker:active===picker,focusWithinSettings:!!active&&dialog.contains(active),connected:dialog.isConnected,...extra});
  };
  const mutations=rows=>{for(const row of rows){const oldPicking=String(row.oldValue||'').split(/\s+/).includes('surface-color-picking');if(row.target===document.body&&row.attributeName==='class'&&oldPicking!==document.body.classList.contains('surface-color-picking'))record('body-class-observed',{oldPicking});}};
  const focus=event=>{if(event.target===picker||dialog.contains(event.target))record(event.type,{trusted:event.isTrusted===true,pickerTarget:event.target===picker});};
  const pagehide=()=>stop('document-pagehide');
  function stop(reason){
   if(trace.stopped)return;
   trace.stopped=true;trace.stopReason=reason;trace.stoppedAt=Date.now();trace.stoppedPerformance=performance.now();
   observer?.disconnect();view.clearTimeout(timer);document.removeEventListener('focusin',focus,true);document.removeEventListener('focusout',focus,true);view.removeEventListener('pagehide',pagehide,true);
  }
  observer=new MutationObserver(mutations);observer.observe(document.body,{attributes:true,attributeFilter:['class'],attributeOldValue:true});
  document.addEventListener('focusin',focus,true);document.addEventListener('focusout',focus,true);view.addEventListener('pagehide',pagehide,true);
  globalThis[key]={get stopped(){return trace.stopped;},end(){if(!trace.stopped){mutations(observer.takeRecords());record('end-observed');stop('end');}return copy();},read:copy};
  timer=view.setTimeout(()=>stop('capture-bound-expired'),trace.maxMilliseconds);record('begin-observed');return copy();
 }
 if((action!=='read'&&action!=='end')||!prior)throw Error('Sampler restore observation has not begun');
 if(action==='read')return prior.read();
 const result=prior.end();delete globalThis[key];return result;
}

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const contains=(box,point)=>box&&['x','y','width','height'].every(key=>Number.isFinite(box[key]))&&box.width>0&&box.height>0&&point.x>=box.x&&point.y>=box.y&&point.x<box.x+box.width&&point.y<box.y+box.height;
const intersects=(a,b)=>a&&b&&['x','y','width','height'].every(key=>Number.isFinite(a[key])&&Number.isFinite(b[key]))&&a.width>0&&a.height>0&&b.width>0&&b.height>0&&a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height;
function samplerRequested(value,baseline){
 const before=baseline?.completion,current=value?.completion;
 return Number.isSafeInteger(before?.requestSerial)&&before.requestSerial>=0&&before.completedSerial===before.requestSerial
  &&current?.requestSerial===before.requestSerial+1&&current.completedSerial===before.completedSerial&&current.disposition==='pending';
}
function samplerFinished(value,baseline,disposition){
 const before=baseline?.completion,current=value?.completion;
 return samplerIdentity(value,baseline?.point)&&value.active===false&&Array.isArray(value.helpers)&&same(value.ownBounds,baseline.ownBounds)&&value.windowNumber===baseline.windowNumber
  &&['appKitBundlePath','appKitBundleIdentifier','appKitExecutablePath','expectedBundlePath','expectedBundleIdentifier','expectedExecutablePath'].every(key=>value[key]===baseline[key])
  &&Number.isSafeInteger(before?.requestSerial)&&before.requestSerial>=0&&current?.requestSerial===before.requestSerial+1
  &&current.completedSerial===current.requestSerial&&current.disposition===disposition&&Number.isFinite(current.at)&&current.at>0;
}
function samplerNeutralPoint(page,own,helpers,original){
 assert.ok(page?.bounds?.width>32&&page.bounds.height>32&&page.zoom===1);
 const left=own.x+page.bounds.x+(page.parent?.x||0),top=own.y+page.bounds.y+(page.parent?.y||0);
 const choices=[[8,8],[page.bounds.width-8,8],[8,page.bounds.height-8],[page.bounds.width-8,page.bounds.height-8]];
 const point=choices.map(([x,y])=>({x:Math.round(left+x),y:Math.round(top+y)})).find(p=>contains(own,p)&&!same(p,original)&&!helpers.some(helper=>contains(helper.bounds,p)));
 assert.ok(point,'A neutral owned-page point outside the observed loupe is required');return point;
}
function samplerIdentity(value,point){
 return value?.pid===process.pid&&Number.isSafeInteger(value.windowNumber)&&value.windowNumber>0&&same(value.point,point)&&contains(value.ownBounds,point)
  &&value.appKitBundleIdentifier==='com.apple.AppKit'&&typeof value.appKitBundlePath==='string'&&(value.appKitBundlePath==='/System/Library/Frameworks/AppKit.framework'||value.appKitBundlePath.startsWith('/System/Library/Frameworks/AppKit.framework/'))
  &&typeof value.expectedBundlePath==='string'&&value.expectedBundlePath.startsWith(value.appKitBundlePath+'/')
  &&typeof value.expectedBundleIdentifier==='string'&&value.expectedBundleIdentifier.startsWith('com.apple.')
  &&typeof value.expectedExecutablePath==='string'&&value.expectedExecutablePath.startsWith(value.expectedBundlePath+'/')&&value.expectedExecutableExists===true&&value.expectedResourceWithinAppKit===true&&value.captureAlreadyAllowed===true&&value.helpersQuerySucceeded===true&&value.helpersTruncated===false;
}
function samplerHelper(value,target,point,atPoint){
 return Number.isSafeInteger(target?.windowNumber)&&target.windowNumber>0&&target.windowNumber!==value.windowNumber
  &&Number.isSafeInteger(target.ownerPID)&&target.ownerPID>0&&target.ownerPID!==process.pid&&target.ownerExecutablePath===value.expectedExecutablePath&&target.ownerExecutableQuerySucceeded===true
  &&target.onScreen===true&&Number.isFinite(target.alpha)&&target.alpha>0&&intersects(target.bounds,target.bounds)&&(!atPoint||intersects(target.bounds,samplerRegion(value.ownBounds,point)));
}
function samplerPresented(value,point,baseline,atPoint=true){
 return samplerIdentity(value,point)&&samplerRequested(value,baseline)&&value.active===true&&(!atPoint||same(value.pointer,point))&&same(value.ownBounds,baseline.ownBounds)&&value.windowNumber===baseline.windowNumber
  &&['appKitBundlePath','appKitBundleIdentifier','appKitExecutablePath','expectedBundlePath','expectedBundleIdentifier','expectedExecutablePath'].every(key=>value[key]===baseline[key])
  &&Array.isArray(baseline.helpers)&&baseline.helpers.length===0&&Array.isArray(value.helpers)&&value.helpers.some(helper=>samplerHelper(value,helper,point,atPoint));
}
function samplerIdle(value,point,baseline){
 return samplerIdentity(value,point)&&value.active===false&&Array.isArray(value.helpers)&&value.helpers.length===0&&value.windowNumber===baseline.windowNumber&&same(value.ownBounds,baseline.ownBounds)
  &&['appKitBundlePath','appKitBundleIdentifier','appKitExecutablePath','expectedBundlePath','expectedBundleIdentifier','expectedExecutablePath'].every(key=>value[key]===baseline[key]);
}
function samplerRegion(own,point){
 assert.ok(contains(own,point));const left=Math.max(Math.ceil(own.x),point.x-128),top=Math.max(Math.ceil(own.y),point.y-128);
 return{x:left,y:top,width:Math.min(point.x+128,Math.floor(own.x+own.width))-left,height:Math.min(point.y+128,Math.floor(own.y+own.height))-top};
}
async function prepareSamplerInput({native,until,point,baseline,ledger,capture,name,save,onOpened=async()=>{}}){
 const proof=ledger.presentation={source:'public WindowServer observation at owned fixture point',baseline,deadlineAt:Date.now()+15000};
 const inspect=()=>native.testColorSamplerPresentation(point.x,point.y);
 assert.ok(samplerIdentity(baseline,point),'Installed AppKit helper identity must be resolved from the system bundle');
 assert.equal(baseline.active,false);assert.deepEqual(baseline.helpers,[]);assert.equal(baseline.target?.windowNumber,baseline.windowNumber);assert.equal(baseline.target?.ownerPID,process.pid);
 await until(()=>native.state().colorSamplerActive===true,'native sampler request active',Math.max(1,proof.deadlineAt-Date.now()));
 await onOpened();
 proof.shown=await until(()=>{const value=proof.lastObserved=inspect();return Date.now()<=proof.deadlineAt&&samplerPresented(value,point,baseline,false)?value:null;},'system sampler window is visible before pointer input',Math.max(1,proof.deadlineAt-Date.now()));proof.shownAt=Date.now();
 proof.pointerAt=Date.now();
 ledger.pointer=native.testPointer(point.x,point.y);assert.equal(ledger.pointer.postAccess,true);assert.equal(ledger.pointer.warpResult,0);
 proof.ready=await until(()=>{const value=proof.lastObserved=inspect();return Date.now()<=proof.deadlineAt&&samplerPresented(value,point,baseline)?value:null;},'system sampler window is visible at the owned fixture point',Math.max(1,proof.deadlineAt-Date.now()));
 proof.readyAt=Date.now();proof.helper=proof.ready.helpers.find(helper=>samplerHelper(proof.ready,helper,point,true));ledger.undimmed=await capture(name);assert.deepEqual(ledger.undimmed.contentBounds,proof.ready.ownBounds);
 const region=samplerRegion(proof.ready.ownBounds,point);
 proof.captureStartedAt=Date.now();proof.image=await capture(name+'-display',{region});proof.captureCompletedAt=Date.now();
 proof.before=inspect();proof.beforeAt=Date.now();assert.ok(samplerPresented(proof.before,point,baseline),'System sampler disappeared before input');
 assert.ok(proof.before.helpers.some(helper=>same(helper,proof.helper)),'System sampler identity or geometry changed during capture');await save();
 // The visible public WindowServer surface is an observed presentation gate,
 // not a private event-tap-ready signal. Only the real callback can pass.
 return proof;
}
async function samplerFailure({ledger,error,native,point,snapshot,readPage,color,capture,name,save}){
 ledger.failure={name:error.name,message:error.message};
 try{ledger.failureBeforeCleanup={settings:await snapshot(),page:await readPage(),color:await color(),native:native.state(),presentation:native.testColorSamplerPresentation(point.x,point.y),at:Date.now()};}catch(observation){ledger.failureObservationError={name:observation.name,message:observation.message};}
 try{
  const own=ledger.failureBeforeCleanup?.presentation?.ownBounds||ledger.presentation?.lastObserved?.ownBounds||ledger.presentation?.baseline?.ownBounds;
  const region=ledger.presentation?.image?.region||(own?samplerRegion(own,point):null);
  if(region)ledger.failureImage=await capture(name+'-failed-display',{region});
 }catch(observation){ledger.failureCaptureError={name:observation.name,message:observation.message};}
 await save();
}
async function selectNativeSampler({native,until,snapshot,readPage,color,capture,open,sampling,save=async()=>{},restoreTrace=null}){
 const selection=sampling.selection={source:sampling.source,pid:process.pid,point:{...sampling.point},passed:false};
 let clickTraceBegun=false,restoreTraceBegun=false;
 const inspect=()=>native.testColorSamplerPresentation(sampling.point.x,sampling.point.y),observe=async()=>({settings:await snapshot(),page:await readPage(),color:await color(),native:native.state(),presentation:inspect(),at:Date.now()});
 try{
  selection.baseline=await observe();assert.equal(selection.baseline.settings.open,true);assert.equal(selection.baseline.settings.picking,false);assert.equal(selection.baseline.native.colorSamplerActive,false);
  await open();sampling.before=await snapshot();assert.equal(sampling.before.picking,true);assert.equal(sampling.before.visibility,'hidden');assert.equal(sampling.before.dimDisplay,'none');
  await prepareSamplerInput({native,until,point:sampling.point,baseline:selection.baseline.presentation,ledger:selection,capture,name:'appearance-'+sampling.theme+'-sampling',save,onOpened:async()=>{selection.opened=await observe();}});
  sampling.nativeActive=selection.opened.native.colorSamplerActive;sampling.pointer=selection.pointer;sampling.undimmed=selection.undimmed;
  selection.before=await observe();assert.deepEqual(selection.before.settings,sampling.before);assert.deepEqual(selection.before.page,sampling.pageBefore);assert.equal(selection.before.native.colorSamplerActive,true);
  assert.ok(samplerPresented(selection.before.presentation,sampling.point,selection.baseline.presentation));assert.ok(selection.before.presentation.helpers.some(helper=>same(helper,selection.presentation.helper)));
   // Observe only this original selection. Missing/failed diagnosis never
   // substitutes for the selected callback, exact color or helper teardown.
   selection.clickTrace={diagnosticOnly:true};
   try{selection.clickTrace.begin=native.testSamplerEscapeTrace('click',selection.before.presentation.completion.requestSerial,selection.presentation.helper.windowNumber,sampling.point.x,sampling.point.y);clickTraceBegun=true;}
   catch(error){selection.clickTrace.beginError={name:error.name,message:error.message};}
   if(typeof restoreTrace==='function'){
    selection.restoreTrace={diagnosticOnly:true};
    try{selection.restoreTrace.begin=await restoreTrace('begin',selection.before.presentation.completion.requestSerial);restoreTraceBegun=true;}
    catch(error){selection.restoreTrace.beginError={name:error.name,message:error.message};}
   }
   await save();
  selection.postedAt=Date.now();selection.deadlineAt=selection.postedAt+15000;sampling.posted=selection.posted=native.testClick(sampling.point.x,sampling.point.y);assert.equal(selection.posted,true);
  selection.callback=await until(async()=>{const value={settings:await snapshot(),native:native.state(),presentation:inspect(),at:Date.now()};selection.lastObserved=value;return Date.now()<=selection.deadlineAt&&!value.settings.picking&&value.native.colorSamplerActive===false&&samplerFinished(value.presentation,selection.baseline.presentation,'selected')?value:null;},'native sampled color restored settings',Math.max(1,selection.deadlineAt-Date.now()));
  selection.callback.page=await readPage();selection.callback.color=await color();
  assert.ok(rgb(selection.callback.color).every((channel,index)=>Math.abs(channel-sampling.expectedRGB[index])<=2),'Sampler returns undimmed original pixels, allowing 8-bit color-space rounding');
  assert.deepEqual(selection.callback.page,sampling.pageBefore);assert.equal(selection.callback.settings.open,true);assert.equal(selection.callback.settings.visibility,'visible');assert.equal(selection.callback.settings.scrollTop,sampling.before.scrollTop);await save();
  // As with cancellation, observe one ordinary pointer movement only after
  // the real AppKit callback. A selected color or restored Settings cannot
  // replace the final proof that the system loupe has actually disappeared.
  const point=samplerNeutralPoint(selection.callback.page,selection.callback.presentation.ownBounds,selection.callback.presentation.helpers,sampling.point);
  assert.ok(Date.now()<=selection.deadlineAt,'Selection pointer observation stays within the original callback deadline');
  selection.postCallbackPointer={source:'CGEvent',pid:process.pid,point,at:Date.now(),pointer:native.testPointer(point.x,point.y)};
  assert.equal(selection.postCallbackPointer.pointer.postAccess,true);assert.equal(selection.postCallbackPointer.pointer.warpResult,0);
  selection.after=await until(async()=>{const value={settings:await snapshot(),native:native.state(),presentation:inspect(),at:Date.now()};selection.lastObserved=value;return Date.now()<=selection.deadlineAt&&!value.settings.picking&&value.native.colorSamplerActive===false&&samplerFinished(value.presentation,selection.baseline.presentation,'selected')&&same(value.presentation.pointer,point)&&samplerIdle(value.presentation,sampling.point,selection.baseline.presentation)?value:null;},'native sampled color restored settings and released its visible helper',Math.max(1,selection.deadlineAt-Date.now()));
  sampling.after=selection.after.settings;selection.after.page=sampling.pageAfter=await readPage();selection.after.color=sampling.color=await color();sampling.actualRGB=rgb(sampling.color);
  assert.deepEqual(selection.after.presentation.completion,selection.callback.presentation.completion);assert.deepEqual(selection.after.settings,selection.callback.settings);assert.deepEqual(selection.after.page,selection.callback.page);assert.equal(selection.after.color,selection.callback.color);
  assert.ok(sampling.actualRGB.every((channel,index)=>Math.abs(channel-sampling.expectedRGB[index])<=2),'Sampler returns undimmed original pixels, allowing 8-bit color-space rounding');
  assert.deepEqual(sampling.pageAfter,sampling.pageBefore);assert.equal(sampling.after.open,true);assert.equal(sampling.after.visibility,'visible');assert.equal(sampling.after.scrollTop,sampling.before.scrollTop);selection.passed=true;
 }catch(error){await samplerFailure({ledger:selection,error,native,point:sampling.point,snapshot,readPage,color,capture,name:'appearance-'+sampling.theme+'-select',save});throw error;}
 finally{
  if(clickTraceBegun)try{selection.clickTrace.end=native.testSamplerEscapeTrace('end');}catch(error){selection.clickTrace.endError={name:error.name,message:error.message};}
  if(restoreTraceBegun)try{selection.restoreTrace.end=await restoreTrace('end');}catch(error){selection.restoreTrace.endError={name:error.name,message:error.message};}
  await save();
 }
 return selection;
}
async function cancelNativeSampler({native,until,snapshot,readPage,color,capture,open,sampling,save=async()=>{}}){
 const cancellation=sampling.cancellation={source:'AppKit NSColorSampler cancelled by one CGEvent Escape',name:'ESC',pid:process.pid,point:{...sampling.point},passed:false};
 let escapeTraceBegun=false;
 const inspect=()=>native.testColorSamplerPresentation(sampling.point.x,sampling.point.y),observe=async()=>({settings:await snapshot(),page:await readPage(),color:await color(),native:native.state(),presentation:inspect(),at:Date.now()});
 const pending=value=>{
  assert.equal(value.native.colorSamplerActive,true);assert.equal(value.settings.open,true);assert.equal(value.settings.picking,true);
  assert.equal(value.settings.visibility,'hidden');assert.equal(value.settings.dimDisplay,'none');
  assert.deepEqual({...value.settings,picking:false,visibility:sampling.after.visibility,dimDisplay:sampling.after.dimDisplay},sampling.after);
  assert.deepEqual(value.page,sampling.pageAfter);assert.equal(value.color,sampling.color);
 };
 try{
  cancellation.baseline=await observe();assert.deepEqual(cancellation.baseline.settings,sampling.after);assert.deepEqual(cancellation.baseline.page,sampling.pageAfter);assert.equal(cancellation.baseline.color,sampling.color);assert.equal(cancellation.baseline.native.colorSamplerActive,false);
  await open();
  await prepareSamplerInput({native,until,point:sampling.point,baseline:cancellation.baseline.presentation,ledger:cancellation,capture,name:'appearance-'+sampling.theme+'-cancel-sampling',save,onOpened:async()=>{cancellation.opened=await observe();pending(cancellation.opened);}});
  cancellation.captureStartedAt=cancellation.presentation.captureStartedAt;cancellation.captureCompletedAt=cancellation.presentation.captureCompletedAt;
  cancellation.before=await observe();pending(cancellation.before);assert.ok(samplerPresented(cancellation.before.presentation,sampling.point,cancellation.baseline.presentation));assert.ok(cancellation.before.presentation.helpers.some(helper=>same(helper,cancellation.presentation.helper)));
  // Passive diagnosis of this original pair only. Unavailable observation
  // neither substitutes for nor changes the callback/helper-disappearance gate.
  cancellation.escapeTrace={diagnosticOnly:true};
  try{cancellation.escapeTrace.begin=native.testSamplerEscapeTrace('begin',cancellation.before.presentation.completion.requestSerial,cancellation.presentation.helper.windowNumber,sampling.point.x,sampling.point.y);escapeTraceBegun=true;}
  catch(error){cancellation.escapeTrace.beginError={name:error.name,message:error.message};}
  await save();
  cancellation.postedAt=Date.now();cancellation.deadlineAt=cancellation.postedAt+15000;cancellation.posted=native.testKey('ESC');assert.equal(cancellation.posted,true);
  cancellation.callback=await until(async()=>{
   const value={settings:await snapshot(),native:native.state(),presentation:inspect(),at:Date.now()};cancellation.lastObserved=value;
   return Date.now()<=cancellation.deadlineAt&&!value.settings.picking&&value.native.colorSamplerActive===false&&samplerFinished(value.presentation,cancellation.baseline.presentation,'cancelled')?value:null;
  },'native Escape cancels sampler',Math.max(1,cancellation.deadlineAt-Date.now()));
  cancellation.callback.page=await readPage();cancellation.callback.color=await color();
  assert.deepEqual(cancellation.callback.settings,sampling.after);assert.deepEqual(cancellation.callback.page,sampling.pageAfter);assert.equal(cancellation.callback.color,sampling.color);await save();
  // Observe the first ordinary pointer movement after the genuine nil-color
  // callback. This is not another Escape/click or a sampler retry. A loupe
  // which stays visible or follows this pointer still fails the idle gate.
  const point=samplerNeutralPoint(sampling.pageAfter,cancellation.callback.presentation.ownBounds,cancellation.callback.presentation.helpers,sampling.point);
  assert.ok(Date.now()<=cancellation.deadlineAt,'Cancellation pointer observation stays within the original callback deadline');
  cancellation.postCallbackPointer={source:'CGEvent',pid:process.pid,point,at:Date.now(),pointer:native.testPointer(point.x,point.y)};
  assert.equal(cancellation.postCallbackPointer.pointer.postAccess,true);assert.equal(cancellation.postCallbackPointer.pointer.warpResult,0);
  cancellation.after=await until(async()=>{
   const value={settings:await snapshot(),native:native.state(),presentation:inspect(),at:Date.now()};cancellation.lastObserved=value;
   return Date.now()<=cancellation.deadlineAt&&!value.settings.picking&&value.native.colorSamplerActive===false&&samplerFinished(value.presentation,cancellation.baseline.presentation,'cancelled')&&same(value.presentation.pointer,point)&&samplerIdle(value.presentation,sampling.point,cancellation.baseline.presentation)?value:null;
  },'native Escape cancels sampler and releases its visible helper',Math.max(1,cancellation.deadlineAt-Date.now()));
  cancellation.after.page=await readPage();cancellation.after.color=await color();
  assert.deepEqual(cancellation.after.settings,sampling.after);assert.deepEqual(cancellation.after.page,sampling.pageAfter);assert.equal(cancellation.after.color,sampling.color);
  sampling.cancelled=cancellation.after.settings;cancellation.passed=true;
 }catch(error){await samplerFailure({ledger:cancellation,error,native,point:sampling.point,snapshot,readPage,color,capture,name:'appearance-'+sampling.theme+'-cancel',save});throw error;}
 finally{
  if(escapeTraceBegun)try{cancellation.escapeTrace.end=native.testSamplerEscapeTrace('end');}catch(error){cancellation.escapeTrace.endError={name:error.name,message:error.message};}
  await save();
 }
 return cancellation;
}
module.exports=async function appearanceSmoke({app,win,browser,native,js,until,click,key,paste,capture,clipboard,facts,fixture,output,save=async()=>{}}){
 assert.equal(process.platform,'darwin');assert.equal(process.env.CI,'true');assert.equal(app.getVersion(),'6.0.65');assert.equal(app.isPackaged,true);
 assert.ok(path.isAbsolute(output));
 const proof=facts.appearance={schema:1,actualInstalled:true,fixtureOnly:true,physicalUserDeviceVerified:false,passed:false,themes:[],keys:[],samples:[],scrolling:[],lights:[]};
 const before=proof.before=await js('({theme:MouseTest.model.theme,appearance:MouseTest.model.appearance})');
 const snapshot=()=>js('('+settingsSnapshot.toString()+')()');
 const surface=(name,field)=>js(`MouseAppearance.getSurface(MouseTest.model.appearance,MouseTest.model.theme,${JSON.stringify(name)})[${JSON.stringify(field)}]`);
 const close=async()=>{if((await snapshot()).open){await click('#settings-dialog .settings-close');await until(async()=>!(await snapshot()).open,'settings closed');}};
 const readPage=async page=>({id:page.id,webContentsId:page.view.webContents.id,url:page.view.webContents.getURL(),bounds:page.view.getBounds(),parent:page.clipView?.getBounds()||null,zoom:page.view.webContents.getZoomFactor(),state:await page.view.webContents.executeJavaScript('({timeOrigin:performance.timeOrigin,width:innerWidth,height:innerHeight,x:scrollX,y:scrollY})')});
 try{
  await close();
  for(const theme of ['dark','light']){
   await js('MouseTest.setTheme('+JSON.stringify(theme)+',{preserveGlass:true})');
   await click('#settings-button');await until(async()=>(await snapshot()).open,'settings opened');await click('[data-settings-page="surfaces"]');
   const themeProof={theme,fields:[],passed:false};proof.themes.push(themeProof);
   for(const [index,name]of ['top','bottom','workspace'].entries()){
    await click('[data-surface="'+name+'"][data-surface-mode="gradient"]');
    const value=theme==='dark'?['#253149','#30455E','#182635'][index]:['#E5EDF8','#CCDDEF','#F3F5FA'][index],end=theme==='dark'?'#10151E':'#DEE6F1';
    const selector='#surface-'+name+'-color-value';await paste(selector,value);await until(async()=>await surface(name,'color')===value,'HEX keyboard paste applied');
    await clipboard.writeText(end);await click('[data-surface="'+name+'"][data-surface-paste="endColor"]');await until(async()=>await surface(name,'endColor')===end,'HEX paste button applied');
    await click('[data-surface="'+name+'"][data-surface-copy="color"]');assert.equal(await clipboard.readText(),value);
    themeProof.fields.push({name,color:value,endColor:end,keyboardPaste:true,buttonPaste:true,systemClipboard:value});
   }
   const prior=await surface('top','color');await paste('#surface-top-color-value','invalid');assert.equal(await surface('top','color'),prior);
   proof.keys.push(await key('ESC','#surface-top-color-value'));assert.equal((await snapshot()).open,true);assert.equal((await snapshot()).fields.find(row=>row.id==='surface-top-color-value').value,prior);
   themeProof.after=await snapshot();themeProof.screenshot=await capture('appearance-'+theme+'-hex');themeProof.passed=true;await save();

   // Chromium receives real wheel input. This records immediate first captures
   // and a settled comparison, without claiming a physical trackpad was tested.
   await click('[data-settings-page="surfaces"]');await click('#settings-page-title');
   await js(`(()=>{const main=document.querySelector('#settings-dialog .settings-main');globalThis.__mouse665SettingsWheel=[];globalThis.__mouse665SettingsWheelHandler=event=>{if(main.contains(event.target))__mouse665SettingsWheel.push({trusted:event.isTrusted,deltaY:event.deltaY,at:performance.now()});};main.addEventListener('wheel',__mouse665SettingsWheelHandler,true);return true})()`);
   const scrolling={theme,source:'Electron WebContents.sendInputEvent mouseWheel',syntheticNativeEvent:true,physicalTrackpadVerified:false,steps:[]};proof.scrolling.push(scrolling);
   for(let index=0;index<4;index++){
    const initial=await snapshot(),room=initial.scrollHeight-initial.clientHeight-initial.scrollTop;if(room<=1)break;
    const zoom=win.webContents.getZoomFactor(),event={type:'mouseWheel',x:Math.round((initial.rect.x+initial.rect.width*.82)*zoom),y:Math.round((initial.rect.y+initial.rect.height*.65)*zoom),deltaX:0,deltaY:-Math.min(440,room),hasPreciseScrollingDeltas:true,canScroll:true};
    win.webContents.sendInputEvent(event);
    const after=await until(async()=>{const value=await snapshot();return value.scrollTop>initial.scrollTop?value:null;},'settings wheel immediately moves the built content');
    const step={index,input:event,before:initial,after,immediate:await capture('appearance-'+theme+'-scroll-'+index+'-first')};scrolling.steps.push(step);
    await sleep(140);step.settled=await capture('appearance-'+theme+'-scroll-'+index+'-settled');step.final=await snapshot();assert.equal(step.final.scrollTop,after.scrollTop);assert.deepEqual(step.final.sections,after.sections);
    assert.ok(after.sections.length===4&&after.sections.every(section=>section.display!=='none'&&section.contentVisibility==='visible'));
   }
   scrolling.events=await js(`(()=>{const main=document.querySelector('#settings-dialog .settings-main');main.removeEventListener('wheel',__mouse665SettingsWheelHandler,true);const events=__mouse665SettingsWheel;delete globalThis.__mouse665SettingsWheel;delete globalThis.__mouse665SettingsWheelHandler;return events})()`);
   assert.ok(scrolling.steps.length>=2);assert.ok(scrolling.events.length>=scrolling.steps.length&&scrolling.events.every(event=>event.trusted&&event.deltaY>0));await save();

   const item=fixture.colorSample;assert.ok(item?.pageId&&item.selector,'An owned visible flat-color fixture is required');
   const page=browser.tabs.get(item.pageId);assert.ok(page&&!page.view.webContents.isDestroyed());assert.equal(new URL(page.view.webContents.getURL()).hostname,'127.0.0.1');
   const field=await page.view.webContents.executeJavaScript(`(()=>{const e=document.querySelector(${JSON.stringify(item.selector)}),r=e.getBoundingClientRect(),s=getComputedStyle(e);return{x:r.x+r.width/2,y:r.y+r.height/2,width:r.width,height:r.height,background:s.backgroundColor}})()`);
   assert.ok(field.width>=80&&field.height>=80);const pageBefore=await readPage(page),content=win.getContentBounds(),point={x:Math.round(content.x+pageBefore.bounds.x+(pageBefore.parent?.x||0)+field.x*pageBefore.zoom),y:Math.round(content.y+pageBefore.bounds.y+(pageBefore.parent?.y||0)+field.y*pageBefore.zoom)};
   assert.ok(point.x>=content.x&&point.y>=content.y&&point.x<content.x+content.width&&point.y<content.y+content.height);
   const pixel=await page.view.webContents.capturePage({x:Math.round(field.x),y:Math.round(field.y),width:1,height:1}),bitmap=pixel.toBitmap(),expected=[bitmap[2],bitmap[1],bitmap[0]];
   assert.ok(bitmap.length>=4);assert.equal(bitmap[3],255);
   const pixelBytes=pixel.toPNG(),pixelName='appearance-'+theme+'-source-pixel.png';await fs.writeFile(path.join(output,pixelName),pixelBytes,{flag:'wx',mode:0o600});
   const sourcePixel={name:pixelName,size:pixelBytes.length,sha256:createHash('sha256').update(pixelBytes).digest('hex'),width:pixelBytes.readUInt32BE(16),height:pixelBytes.readUInt32BE(20),source:'installed owned loopback WebContents.capturePage'};
   await click('[data-settings-page="surfaces"]');
   const sampling={theme,field,point,pageBefore,sourcePixel,expectedRGB:expected,source:'AppKit NSColorSampler selected by one CGEvent click'};proof.samples.push(sampling);
   const samplerOptions={native,until,snapshot,readPage:()=>readPage(page),color:()=>surface('top','color'),capture,sampling,save,open:()=>click('[data-surface="top"][data-surface-pick="color"]'),restoreTrace:(action,request=0)=>js('('+samplerRestoreTrace.toString()+')('+JSON.stringify(action)+','+JSON.stringify(request)+')')};
   await selectNativeSampler(samplerOptions);await cancelNativeSampler(samplerOptions);
   sampling.restored=await capture('appearance-'+theme+'-restored');await save();await close();
   const release=sampling.releasedInput={source:'one native guest click after cancelled sampler idle and ordinary Settings close',pid:process.pid,settingsBefore:await snapshot(),pageBefore:await readPage(page),colorBefore:await surface('top','color'),before:native.testColorSamplerPresentation(point.x,point.y)};
   assert.equal(release.settingsBefore.open,false);assert.deepEqual(release.pageBefore,sampling.pageAfter);assert.equal(release.colorBefore,sampling.color);assert.ok(samplerIdle(release.before,point,sampling.cancellation.baseline.presentation));
   try{
    release.control=await page.view.webContents.executeJavaScript('('+installSamplerReleaseWitness.toString()+')()');
    assert.deepEqual(release.control,{id:'mouse665-sampler-release',tagName:'BUTTON',type:'button',formAssociated:false});
    release.postedAt=Date.now();release.click=await click('#mouse665-sampler-release',{id:page.id,page});release.events=await page.view.webContents.executeJavaScript('__mouse665SamplerRelease');
    assert.deepEqual(release.events,[{trusted:true,type:'click',target:'mouse665-sampler-release'}]);release.after=native.testColorSamplerPresentation(point.x,point.y);
    release.pageAfter=await readPage(page);release.colorAfter=await surface('top','color');release.settingsAfter=await snapshot();
    assert.ok(samplerIdle(release.after,point,sampling.cancellation.baseline.presentation));assert.deepEqual(release.pageAfter,release.pageBefore);assert.equal(release.colorAfter,release.colorBefore);assert.deepEqual(release.settingsAfter,release.settingsBefore);release.completedAt=Date.now();release.passed=true;
   }finally{await page.view.webContents.executeJavaScript('document.querySelector("#mouse665-sampler-release")?.remove();delete globalThis.__mouse665SamplerRelease;true');await save();}

   const readLight=()=>js(`(()=>{const b=document.querySelector('.traffic-space [data-window="zoom"]'),s=getComputedStyle(b),g=b.querySelector('svg'),r=g.getBoundingClientRect(),p=g.querySelector('path').getBBox();return{color:s.color,opacity:Number(s.opacity),hover:b.closest('.traffic-space').matches(':hover'),path:g.querySelector('path').getAttribute('d'),viewBox:g.getAttribute('viewBox'),width:r.width,height:r.height,pathBounds:{x:p.x,y:p.y,width:p.width,height:p.height}}})()`);
   const position=selector=>js(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
   const move=async selector=>{const p=await position(selector),b=win.getContentBounds(),z=win.webContents.getZoomFactor();const out=native.testPointer(Math.round(b.x+p.x*z),Math.round(b.y+p.y*z));assert.equal(out.postAccess,true);assert.equal(out.warpResult,0);await until(()=>js(`document.querySelector(${JSON.stringify(selector)}).matches(':hover')`),'native hover '+selector);};
   await move('#settings-button');const idle=await readLight();assert.equal(idle.hover,false);assert.equal(idle.color,'rgba(0, 0, 0, 0)');assert.ok(idle.opacity<.8);
   await move('.traffic-space [data-window="zoom"]');const hover=await readLight();assert.equal(hover.hover,true);assert.equal(hover.opacity,1);assert.equal(hover.viewBox,'0 0 12 12');assert.equal(hover.width,10);assert.equal(hover.height,10);assert.ok(hover.pathBounds.width>=8&&hover.pathBounds.width<=9&&hover.pathBounds.height>=8&&hover.pathBounds.height<=9);
   proof.lights.push({theme,idle,hover,screenshot:await capture('appearance-'+theme+'-traffic-hover')});await save();
  }
 }finally{
  // Preserve the original error and original profile. Cleanup never retries a
  // failed selection and cannot turn the failed attempt into a passing one.
  if(native.state().colorSamplerActive)try{native.testKey('ESC');await until(()=>native.state().colorSamplerActive===false,'sampler cleanup');}catch{}
  try{await close();await js(`(()=>{MouseTest.model.appearance=MouseAppearance.normalize(${JSON.stringify(before.appearance)});MouseTest.setAppearance(MouseTest.model.appearance);return MouseTest.setTheme(${JSON.stringify(before.theme)},{preserveGlass:true})})()`);proof.restored=await js('({theme:MouseTest.model.theme,appearance:MouseTest.model.appearance})');assert.deepEqual(proof.restored,before);}finally{await save();}
 }
 proof.passed=true;await save();
 return proof;
};
module.exports.fixtures={settingsSnapshot,installSamplerReleaseWitness,samplerRestoreTrace,selectNativeSampler,cancelNativeSampler,samplerPresented};
