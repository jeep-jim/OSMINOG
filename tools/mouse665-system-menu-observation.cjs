'use strict';
// Source-runtime diagnostic for the Alt dequeue / WH_MSGFILTER boundary.
// Real source addon, GlobalCapture shortcut lease and acknowledged User32 input.
// A diagnostic callback refuses acquisition. No pixels, editor or installed verdict.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const {performance}=require('node:perf_hooks');
const electron=require('electron');
const {app,BaseWindow,WebContentsView,Menu,globalShortcut,screen}=electron;
const BASE='4fe6cddcbfecd8651ae8eec240b799696e97ca1f';
const ORIGINAL_TRIGGERS=['ctrl-alt-s','alt-ctrl-s','alt-repeat-ctrl-s','alt-only','ctrl-alt-no-s','disabled-ctrl-alt-s'];
const EXTRA_ORDINARY_TRIGGERS=['disabled-alt-only','disabled-alt-repeat-ctrl-s'];
const BRANCH='refs/heads/mouse/windows65-system-menu-observation';
const source=process.env.MOUSE_54_SOURCE;
const profile=process.env.MOUSE_TEST_PROFILE;
const output=process.env.MOUSE_54_OUTPUT;
const configPath=process.env.MOUSE_665_OWNER_CONFIG;
const parent=path.resolve(process.env.RUNNER_TEMP||'.');
const identity=file=>{const bytes=fs.readFileSync(file);return{size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};};
const inside=file=>path.isAbsolute(file)&&path.relative(parent,file)!==''&&!path.relative(parent,file).startsWith('..')&&!path.isAbsolute(path.relative(parent,file));
assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');
assert.equal(process.env.CI,'true');assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.GITHUB_REF,BRANCH);assert.equal(process.env.MOUSE_54_BASE,BASE);
assert.ok(process.argv.includes('--mouse-665-owner-write'));
assert.ok(path.isAbsolute(source)&&inside(profile)&&inside(output)&&inside(configPath)&&inside(process.execPath));
assert.equal(path.basename(process.execPath),'Mouse Browser.exe');
assert.deepEqual(fs.readdirSync(profile),[]);
app.setPath('userData',profile);
const executable=identity(process.execPath);
fs.writeFileSync(configPath,JSON.stringify({schema:1,fixtureOnly:true,profile,installed:{executableSha256:executable.sha256}})+'\n',{flag:'wx'});
const fromSource=name=>require(path.join(source,'desktop',name));
const native=fromSource('mouse-platform.node');
const {GlobalCapture}=fromSource('mouse-global-capture.cjs');
const {runKeySequence}=fromSource('mouse-665-windows-capture-input.cjs');
const {assertSystem,dismissRefusedMenu}=fromSource('mouse-665-windows-system-menu-capture-smoke.cjs').fixtures;
// Local diagnostic observation of the actual native state. Production smoke
// helpers and the native key driver are loaded from the candidate unchanged.
async function observeMenuKey({phase,read,until,deferred=false}){
 const key={CTRL:'controlDown',ALT:'altDown',S:'sDown'}[phase.key];
 assert.ok(key&&typeof phase.down==='boolean');assert.ok(!deferred||phase.key==='ALT'&&phase.down);
 await until(()=>{const value=read();return value[key]===phase.down&&(!deferred||value.altDeferred===true);},
  'dequeued '+phase.key+' '+phase.down+(deferred?' and deferred by menu filter':''));
}
const report={schema:1,kind:'source-runtime-system-menu-diagnostic',completed:false,actualInstalled:false,
 diagnosticInstrumentation:false,nativeEscapeDispatchChanged:true,
 fixtureOnly:true,physicalUserDeviceVerified:false,acceptance:false,pixelsAcquired:false,editorVerified:false,
 base:BASE,diagnosticCommit:process.env.GITHUB_SHA,runner:process.env.MOUSE_54_RUNNER,platform:process.platform,arch:process.arch,pid:process.pid,
 versions:process.versions,electronReportsPackaged:app.isPackaged,executable,startedAt:Date.now(),pollIntervalMs:1,phaseDeadlineMs:4000,
 phaseObserver:'local diagnostic observation of actual GetKeyState and native deferral',
 sourceFiles:{},rows:[],deliveries:[],observedDequeueBeforeDeferred:0,
 ordinaryAltFallbackCount:0,ordinaryAltFallbackObserved:false,ordinaryAltFallbackCompletedCases:0,
 ordinaryEscapeFallbackCount:0,ordinaryEscapeFallbackObserved:false,ordinaryEscapeFallbackCompletedCases:0,
 caseCounts:{original:0,additionalOrdinaryAlt:0},limitations:[
  'The program is a minimal BaseWindow in a copied source Electron runtime.',
  'The exact Windows55 source is retained with the prepared native dispatched-Escape correction and its compiled regression; no diagnostic native instrumentation is present.',
  'The runtime executable is renamed without changing its bytes for the original driver identity check.',
  'Electron may report isPackaged for the renamed executable. That flag does not establish an installer test.',
  'The production request callback is replaced by an explicit Finish(serial,false) refusal.',
  'A local bounded observer awaits the actual dequeued key and menu deferral. It does not run the installed smoke suite.',
  'This checks native menu and key acknowledgements. No installer, pixels, capture editor or acceptance is tested.',
  'The scheduling race may not occur on every run. Its absence is recorded separately from completion.',
  'Zero ordinary Alt or Escape fallback counts do not establish execution of the corresponding dispatched-key recovery path.'
 ]};
for(const name of ['mouse-native/capture-priority-windows.cc','mouse-native/capture-priority-windows-policy.h','mouse-windows-native-menu-alt.test.cjs',
 'mouse-windows-capture-priority.cjs','mouse-global-capture.cjs','mouse-665-windows-capture-input.cjs',
 'mouse-665-windows-system-menu-capture-smoke.cjs','mouse-platform.node'])report.sourceFiles['desktop/'+name]=identity(path.join(source,'desktop',name));
for(const name of ['mouse665-windows-capture-input.py','mouse665-windows-retained.py'])report.sourceFiles['tools/'+name]=identity(path.join(source,'tools',name));
const save=()=>{
 report.ordinaryAltFallbackCount=report.rows.reduce((sum,row)=>sum+(row.ordinaryAlt?.delta||0),0);
 report.ordinaryAltFallbackObserved=report.ordinaryAltFallbackCount>0;
 report.ordinaryAltFallbackCompletedCases=report.rows.filter(row=>row.complete&&row.ordinaryAlt?.delta===1).length;
 report.ordinaryEscapeFallbackCount=report.rows.reduce((sum,row)=>sum+(row.ordinaryEscape?.delta||0),0);
 report.ordinaryEscapeFallbackObserved=report.ordinaryEscapeFallbackCount>0;
 report.ordinaryEscapeFallbackCompletedCases=report.rows.filter(row=>row.complete&&row.ordinaryEscape?.delta===1).length;
 fs.writeFileSync(path.join(output,'system-menu-observation.json'),JSON.stringify(report,null,2)+'\n');
};
const log=(stage,value)=>console.log('MOUSE_SYSTEM_MENU_OBSERVATION '+stage+' '+JSON.stringify(value));
let window,view,capture,current,owner,fatal=null;
const wallNow=()=>native.capturePriorityClock();
const rawState=()=>native.capturePriorityState();
const safeState=()=>{try{return rawState();}catch(error){return{error:error.message};}};
function status(){
 const state=rawState();
 if(current?.ordinaryAlt){
  current.ordinaryAlt.after=state.nativeOrdinaryAltCancelCount;
  current.ordinaryAlt.delta=current.ordinaryAlt.after-current.ordinaryAlt.before;
 }
 if(current?.ordinaryEscape){
  current.ordinaryEscape.after=state.nativeOrdinaryEscapeCancelCount;
  current.ordinaryEscape.delta=current.ordinaryEscape.after-current.ordinaryEscape.before;
 }
 if(current?.menu&&current.menu.closedAt===null&&!state.systemMenuLive&&state.nativeMenuExitCount>current.menuState.nativeMenuExitCount)current.menu.closedAt=state.menuEndedAt;
 return state;
}
async function until(predicate,label,timeout=4000){
 const deadline=performance.now()+timeout;
 do{if(fatal)throw fatal;if(await predicate())return;await delay(1);}while(performance.now()<deadline);
 const error=Error('Diagnostic observation timed out '+label);error.native=safeState();throw error;
}
function keysReleased(state){
 for(const key of ['controlDown','altDown','sDown','spaceDown','escapeDown'])assert.equal(state[key],false,key+' remains held');
}
function ownMenu(state,before=current?.menuState){return assertSystem(state,owner,before);}
function lease(inMenu,enabled){
 assert.equal(capture.enabled,enabled);assert.equal(capture.windowsMenuScope,inMenu);
 assert.equal(capture.registered,enabled&&!inMenu);assert.equal(capture.shortcutSuspended,enabled&&inMenu);
 assert.equal(globalShortcut.isRegistered(capture.shortcut),enabled&&!inMenu);
 assert.equal(rawState().shortcutEnabled,enabled);
}
async function openMenu(){
 const before=status();keysReleased(before);assert.equal(before.menuCount,0);assert.equal(before.pending,false);
 await until(()=>window.isFocused()&&rawState().owned,'focused diagnostic HWND');
 let spacePosted=false;
 current.opening={before,applicationMenuAssigned:!!Menu.getApplicationMenu(),applicationBarVisible:window.isMenuBarVisible()};
 current.opening.input=await runKeySequence({window,native,order:'alt-space',wallNow,onPhase:async phase=>{
  const key={ALT:'altDown',SPACE:'spaceDown'}[phase.key];
  await until(()=>rawState()[key]===phase.down,'dequeued opener '+phase.key);
  if(phase.key==='SPACE'&&phase.down)spacePosted=true;
  if(spacePosted)await until(()=>rawState().systemMenuLive,'actual Alt+Space system HMENU');
  assert.equal(window.isMenuBarVisible(),false);
  return{native:rawState(),applicationBarVisible:window.isMenuBarVisible()};
 }});
 const state=ownMenu(status(),null);
 assert.equal(state.nativeMenuEnterCount,before.nativeMenuEnterCount+1);assert.equal(state.nativeMenuExitCount,before.nativeMenuExitCount);
 current.menuState=state;current.menu={shownAt:state.menuBeganAt,closedAt:null};keysReleased(state);
 assert.ok(Number.isSafeInteger(state.nativeOrdinaryAltCancelCount)&&state.nativeOrdinaryAltCancelCount>=0);
 current.ordinaryAlt={before:state.nativeOrdinaryAltCancelCount,after:state.nativeOrdinaryAltCancelCount,delta:0};
 assert.ok(Number.isSafeInteger(state.nativeOrdinaryEscapeCancelCount)&&state.nativeOrdinaryEscapeCancelCount>=0);
 current.ordinaryEscape={before:state.nativeOrdinaryEscapeCancelCount,after:state.nativeOrdinaryEscapeCancelCount,delta:0};
 await delay(30);ownMenu(status());lease(true,current.enabled);
}
async function sequence(order,{positive,disabled}){
 let sPosted=false,cancelled=false;
 return runKeySequence({window,native,order,wallNow,onPhase:async phase=>{
  const expectDeferred=!disabled&&!sPosted&&!cancelled&&phase.key==='ALT'&&phase.down;
  const observed={phase:phase.index,key:phase.key,down:phase.down,expectDeferred,
   startedAt:wallNow(),samples:[],firstDequeued:null,firstDeferred:null};
  current.keyObservations.push(observed);
  const key={CTRL:'controlDown',ALT:'altDown',S:'sDown'}[phase.key];
  let last='';
  const read=()=>{
   const state=status(),sample={at:wallNow(),elapsedMs:performance.now()-start,native:state};
   const signature=JSON.stringify(state);
   if(signature!==last&&observed.samples.length<32){observed.samples.push(sample);last=signature;}
   if(state[key]===phase.down&&!observed.firstDequeued)observed.firstDequeued=sample;
   if(expectDeferred&&state.altDown&&state.altDeferred&&!observed.firstDeferred)observed.firstDeferred=sample;
   if(expectDeferred&&state.altDown&&!state.altDeferred&&!observed.dequeuedBeforeDeferred){
    observed.dequeuedBeforeDeferred=sample;report.observedDequeueBeforeDeferred++;
   }
   return state;
  };
  const start=performance.now();
  await observeMenuKey({phase,read,until,deferred:expectDeferred});
  if(phase.key==='S'&&phase.down)sPosted=true;
  if(positive&&sPosted){
   await until(()=>current.deliveries.length===1&&!rawState().pending,'actual callback and explicit refusal');
   ownMenu(status());assert.equal(rawState().lastCaptured,false);assert.equal(current.menu.closedAt,null);
  }else if(!disabled&&phase.key==='ALT'&&!phase.down&&!sPosted){
   await until(()=>!status().systemMenuLive&&current.menu.closedAt!==null,'ordinary held Alt release');cancelled=true;
  }else if(!disabled&&!sPosted&&!cancelled){
   ownMenu(status());assert.equal(current.menu.closedAt,null);
   if(expectDeferred)assert.equal(rawState().altDeferred,true);
  }
  observed.completedAt=wallNow();observed.final=status();
  return{native:observed.final,menuClosedAt:current.menu.closedAt,deliveries:current.deliveries.length,
   diagnosticOnly:true,firstDequeued:observed.firstDequeued,firstDeferred:observed.firstDeferred};
 }});
}
async function closeRefusedMenu(){
 current.refusalObservedAt=wallNow();
 current.close=await dismissRefusedMenu({row:current,owner,status,post:()=>runKeySequence({
  window,native,order:'system-menu-escape',wallNow,onPhase:async phase=>{
   await until(()=>rawState().escapeDown===phase.down,'dequeued menu Escape '+phase.down);
   if(!phase.down)await delay(100);
   const state=status();assert.equal(state.escapeDown,phase.down);assert.equal(state.owned,true);
   assert.equal(state.pending,false);assert.equal(capture.editor,null);
   return{native:state,menuClosedAt:current.menu.closedAt,deliveries:current.deliveries.length};
  }
 })});
}
async function runCase(round,trigger){
 const disabled=trigger.startsWith('disabled-'),order=trigger.replace(/^disabled-/,''),positive=!disabled&&['ctrl-alt-s','alt-ctrl-s','alt-repeat-ctrl-s'].includes(order);
 capture.enabled=!disabled;capture.register();lease(false,!disabled);
 current={round,trigger,order,enabled:!disabled,positive,additionalOrdinaryAlt:EXTRA_ORDINARY_TRIGGERS.includes(trigger),startedAt:wallNow(),keyObservations:[],deliveries:[]};
 report.rows.push(current);save();
 await openMenu();
 current.input=await sequence(order,{positive,disabled});keysReleased(status());
 if(positive){
  assert.equal(current.deliveries.length,1);const delivery=current.deliveries[0];
  assert.equal(delivery.request.trigger,'shortcut');assert.ok(['User32-WH_GETMESSAGE','User32-WH_MSGFILTER'].includes(delivery.request.source));
  assert.equal(delivery.before.lastInputBoundary,delivery.request.source);
  assert.equal(delivery.request.systemMenu,true);assert.equal(delivery.request.tracking,true);assert.equal(delivery.request.owned,true);
  assert.equal(delivery.request.menuEpoch,current.menuState.menuEpoch);
  assert.equal(delivery.before.pending,true);assert.equal(delivery.before.pendingSerial,delivery.request.serial);
  assert.equal(delivery.after.completed,delivery.request.serial);assert.equal(delivery.after.pending,false);
  ownMenu(status());assert.equal(status().lastCaptured,false);
  await closeRefusedMenu();
 }else{
  await until(()=>!status().systemMenuLive&&current.menu.closedAt!==null,'ordinary Alt dismisses menu');
  assert.equal(current.deliveries.length,0);
 }
 // Let the owned fixture paint twice after all releases, then observe whether
 // an Alt-up/SC_KEYMENU or repeated down opened another native menu.
 assert.equal(await view.webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))'),true);
 await delay(100);current.releaseSettledAt=wallNow();
 const after=status();keysReleased(after);assert.equal(after.pending,false);assert.equal(after.menuCount,0);
 assert.equal(after.nativeMenuEnterCount,current.menuState.nativeMenuEnterCount);
 assert.equal(after.nativeMenuExitCount,current.menuState.nativeMenuExitCount+1);
 assert.equal(after.nativeMenuCancelCount,current.menuState.nativeMenuCancelCount);
 assert.equal(after.nativeAltCancelCount-current.menuState.nativeAltCancelCount,positive||disabled?0:1);
 assert.equal(capture.editor,null);lease(false,!disabled);
 assert.ok(Number.isSafeInteger(current.ordinaryAlt.delta));
 assert.ok(current.ordinaryAlt.delta>=0&&current.ordinaryAlt.delta<=(disabled?1:0));
 assert.ok(Number.isSafeInteger(current.ordinaryEscape.delta));
 assert.ok(current.ordinaryEscape.delta>=0&&current.ordinaryEscape.delta<=(positive?1:0));
 assert.equal(window.isMenuBarVisible(),false);
 current.after=after;current.completedAt=wallNow();current.complete=true;
 save();log('case',{round,trigger,deliveries:current.deliveries.length,ordinaryAlt:current.ordinaryAlt,ordinaryEscape:current.ordinaryEscape,raceObservations:report.observedDequeueBeforeDeferred});
}
async function run(){
 await app.whenReady();assert.equal(app.getVersion(),'6.0.65');assert.equal(app.getPath('userData'),profile);
 Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'Diagnostic',submenu:[{label:'Isolated fixture',enabled:false}]}]));
 const area=screen.getPrimaryDisplay().workArea;
 window=new BaseWindow({title:'Mouse system menu diagnostic',width:Math.min(900,area.width),height:Math.min(620,area.height),
  x:area.x,y:area.y,frame:false,show:false,autoHideMenuBar:true,backgroundColor:'#182a37'});
 view=new WebContentsView({webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true}});
 window.contentView.addChildView(view);const [width,height]=window.getContentSize();view.setBounds({x:0,y:0,width,height});
 Object.defineProperty(window,'webContents',{get:()=>view.webContents});
 await view.webContents.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('<!doctype html><meta charset="utf-8"><title>Isolated system menu diagnostic</title><style>body{background:#182a37;color:white;font:18px system-ui;padding:40px}</style><p>Owned Windows system menu diagnostic</p><p>No application data or screen pixels are read.</p>'));
 window.setMenuBarVisibility(false);window.show();window.focus();view.webContents.focus();
 await until(()=>window.isFocused()&&view.webContents.isFocused(),'own fixture focus');
 const handle=window.getNativeWindowHandle();assert.equal(handle.length,8);owner={pid:process.pid,hwnd:handle.readBigUInt64LE().toString()};report.owner=owner;
 capture=new GlobalCapture({electron,app,mainWindow:window,entryDirectory:path.join(source,'desktop'),
  store:{get:async()=>({}),set:async()=>{}},trusted:()=>{throw Error('The probe does not call renderer capture IPC');}});
 capture.request=async(choose,request)=>{
  try{
   assert.equal(choose,false);assert.ok(current?.positive&&request);assert.equal(current.deliveries.length,0);
   const before=ownMenu(rawState()),delivery={request,at:wallNow(),before,completion:'diagnostic refusal',captured:false};
   current.deliveries.push(delivery);report.deliveries.push({round:current.round,trigger:current.trigger,serial:request.serial});
   capture.finishNativePriority(request.serial,false);delivery.after=rawState();
   assert.equal(delivery.after.pending,false);assert.equal(delivery.after.lastCaptured,false);ownMenu(delivery.after);
  }catch(error){fatal=error;try{if(request?.serial)capture.finishNativePriority(request.serial,false);}catch{}}
 };
 await capture.init();capture.installNativePriority();
 await until(()=>rawState().owned&&capture.registered,'real CapturePriority and global shortcut');
 report.initial=rawState();keysReleased(report.initial);lease(false,true);save();
 for(let round=0;round<8;round++)for(const trigger of [...ORIGINAL_TRIGGERS,...EXTRA_ORDINARY_TRIGGERS])await runCase(round,trigger);
 report.caseCounts={original:report.rows.filter(row=>!row.additionalOrdinaryAlt).length,additionalOrdinaryAlt:report.rows.filter(row=>row.additionalOrdinaryAlt).length};
 assert.deepEqual(report.caseCounts,{original:48,additionalOrdinaryAlt:16});
 assert.equal(report.rows.length,64);assert.equal(report.deliveries.length,24);assert.ok(report.rows.every(row=>row.complete));
 capture.enabled=true;capture.register();lease(false,true);
 report.final=status();report.completed=true;report.completedAt=Date.now();save();
 log('complete',{cases:report.rows.length,caseCounts:report.caseCounts,deliveries:report.deliveries.length,ordinaryAltFallbackCount:report.ordinaryAltFallbackCount,ordinaryAltFallbackObserved:report.ordinaryAltFallbackObserved,ordinaryAltFallbackCompletedCases:report.ordinaryAltFallbackCompletedCases,observedDequeueBeforeDeferred:report.observedDequeueBeforeDeferred,acceptance:false});
 console.log('MOUSE_SYSTEM_MENU_OBSERVATION_COMPLETE');
}
const watchdog=setTimeout(()=>{
 report.failure={message:'Source-runtime diagnostic deadline',native:safeState(),at:Date.now(),current:current?.trigger};
 try{save();}catch{}app.exit(1);
},240000);watchdog.unref();
run().then(()=>finish(0),error=>{
 report.failure={name:error.name,message:error.message,stack:error.stack,at:Date.now(),native:safeState(),keyPhase:error.receipt||null};
 try{save();}catch{}log('failed',report.failure);finish(1);
});
function finish(code){
 clearTimeout(watchdog);
 try{capture?.dispose();}catch(error){log('dispose-error',{message:error.message});code=1;}
 try{if(view&&!view.webContents.isDestroyed())view.webContents.close();if(window&&!window.isDestroyed())window.destroy();}catch{}
 app.exit(code);
}
