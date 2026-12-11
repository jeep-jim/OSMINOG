'use strict';
// Actual Alt+Space system menu, current-thread capture and original OS pixels.
// This is separate from the shipped Views layout-menu gate and its observer.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const {decodePNG}=require('./mouse-660-avatar-pixels.cjs');
const {runKeySequence}=require('./mouse-665-windows-capture-input.cjs');
const popupProof=require('./mouse-665-windows-native-menu-capture-smoke.cjs');
const menuPixels=popupProof.menuPixels||popupProof.fixtures?.menuPixels;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function assertSystem(value,owner,before){
 assert.equal(value.installed,true);assert.equal(value.owned,true);assert.equal(value.systemMenu,true);assert.equal(value.systemMenuLive,true);
 assert.equal(value.pid,owner.pid);assert.equal(String(value.windowNumber),owner.hwnd);assert.equal(value.nativeMenuOwner,value.windowNumber);
 assert.ok(Number.isSafeInteger(value.threadId)&&value.threadId>0);assert.equal(value.currentThreadId,value.threadId);
 assert.equal(value.menuCount,1);assert.ok(Number.isSafeInteger(value.nativeMenuFlags)&&(value.nativeMenuFlags&4));
 if(before)for(const key of ['pid','windowNumber','threadId','menuEpoch','menuBeganAt','nativeMenuEnterCount','nativeMenuExitCount','nativeMenuCancelCount'])assert.equal(value[key],before[key],key+' remains stable through OS acquisition');
 return value;
}
async function systemObserver(request,{runtime=process,execFile=require('node:child_process').execFile}={}){
 assert.equal(runtime.platform,'win32');assert.equal(runtime.env.CI,'true');assert.equal(request.pid,runtime.pid);
 const python=runtime.env.MOUSE_WINDOWS_TEST_PYTHON,base=runtime.env.MOUSE_WINDOWS_TEST_DRIVER;
 assert.ok(path.win32.isAbsolute(python||'')&&path.win32.isAbsolute(base||''));
 const driver=path.win32.join(path.win32.dirname(base),'mouse665-windows-system-menu-source.py');
 return new Promise((resolve,reject)=>execFile(python,[driver,'--observe',JSON.stringify(request)],{env:runtime.env,encoding:'utf8',windowsHide:true,timeout:5000,maxBuffer:256*1024},(error,stdout,stderr)=>{
  try{if(error)throw error;assert.equal(String(stderr).trim(),'');const lines=String(stdout).trim().split(/\r?\n/);assert.equal(lines.length,1);const report=JSON.parse(lines[0]);assert.deepEqual(report.request,request);resolve(report);}catch(error){reject(error);}
 }));
}
// Keep the menu owner's message loop free while the isolated driver checks
// the exact HMENU, the parked cursor, the down and the matching release.
async function systemButton(reference,{runtime=process,execFile=require('node:child_process').execFile}={}){
 const {request}=reference;
 assert.ok(runtime.platform==='win32'&&runtime.env.CI==='true'&&runtime.argv.includes('--mouse-665-owner-write'));
 assert.equal(request.pid,runtime.pid);
 const python=runtime.env.MOUSE_WINDOWS_TEST_PYTHON,base=runtime.env.MOUSE_WINDOWS_TEST_DRIVER;
 assert.ok(path.win32.isAbsolute(python||'')&&path.win32.isAbsolute(base||''));
 const driver=path.win32.join(path.win32.dirname(base),'mouse665-windows-system-menu-button.py');
 return new Promise((resolve,reject)=>execFile(python,[driver,'--button',JSON.stringify(request)],{env:runtime.env,encoding:'utf8',windowsHide:true,timeout:10000,maxBuffer:256*1024},(error,stdout,stderr)=>{
  try{
   if(error)throw Error('Windows system menu button: '+String(stdout||stderr||error.message).slice(-1600));
   assert.equal(String(stderr).trim(),'');const lines=String(stdout).trim().split(/\r?\n/);assert.equal(lines.length,1);
   const report=JSON.parse(lines[0]);assert.equal(report.schema,1);assert.equal(report.trigger,'button');
   assert.equal(report.source,'User32 SendInput');assert.equal(report.physicalUserDeviceVerified,false);
   assert.equal(report.passed,true);assert.equal(report.released,true);assert.deepEqual(report.cleanup,[]);
   assert.deepEqual(report.request,request);assert.deepEqual(report.cursorBefore,request.point);
   assert.deepEqual(report.observations.before.request,request);assert.deepEqual(report.observations.before.state,reference.state);
   assert.deepEqual(report.phases.map(p=>[p.name,p.key,p.down,p.sent]),[['buttonDown','LBUTTON',true,1],['buttonUp','LBUTTON',false,1]]);
   resolve(report);
  }catch(cause){reject(cause);}
 }));
}
// Escape may unwind the popup before the parent menu loop exits. A second
// press is only valid inside the exact same live User32 menu lifetime.
async function dismissRefusedMenu({row,owner,status,post}){
 row.escapeSequences=[];
 for(let index=0;index<2;index++){
  const state=assertSystem(status(),owner,row.menuState);
  assert.equal(state.pending,false);assert.equal(state.escapeDown,false);
  const receipt=await post();
  assert.equal(receipt.done.passed,true);assert.deepEqual(receipt.done.cleanup,[]);
  row.escapeSequences.push(receipt);
  const after=status();
  if(!after.systemMenuLive){
   assert.equal(after.menuCount,0);assert.equal(after.nativeMenuExitCount,row.menuState.nativeMenuExitCount+1);
   assert.equal(after.nativeMenuEnterCount,row.menuState.nativeMenuEnterCount);
   assert.equal(after.nativeMenuCancelCount,row.menuState.nativeMenuCancelCount);
   assert.equal(after.menuEpoch,row.menuState.menuEpoch+1);assert.equal(after.menuEndedAt,row.menu.closedAt);
   assert.equal(after.escapeDown,false);assert.ok(row.menu.closedAt>=row.refusalObservedAt);
   return{source:'User32',pid:owner.pid,key:'ESC',posted:true};
  }
 }
 throw Error('Windows did not exit the original system menu after the acknowledged Escape releases');
}
// GetKeyState can acknowledge a dequeued modifier before WH_MSGFILTER
// has consumed it. Observe both stages on the owning thread before the next
// SendInput phase. The menu, capture and deferred-key assertions remain exact.
async function awaitMenuKey({phase,read,until,deferred=false}){
 const key={CTRL:'controlDown',ALT:'altDown',S:'sDown'}[phase.key];
 assert.ok(key&&typeof phase.down==='boolean');
 assert.ok(!deferred||phase.key==='ALT'&&phase.down);
 await until(()=>{const state=read();return state[key]===phase.down&&(!deferred||state.altDeferred===true);},
  'dequeued '+phase.key+' '+phase.down+(deferred?' and deferred by menu filter':''));
}
async function run({app,win,browser,globalCapture,config,wallNow}){
 const {Menu,screen}=require('electron'),platform=require('./mouse-platform.node');
 const input=require('./mouse-windows-input.cjs').createWindowsInput({screen});
 assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(app.getVersion(),'6.0.65');assert.ok(app.isPackaged&&process.env.CI==='true');
 assert.ok(process.argv.includes('--mouse-665-owner-write'));assert.equal(config.profile,path.resolve(process.env.MOUSE_TEST_PROFILE));
 assert.ok(!globalCapture.testFrame&&globalCapture.nativePriority&&typeof menuPixels==='function');assert.equal(globalCapture.registered,true);assert.equal(typeof wallNow,'function');
 const handle=win.getNativeWindowHandle();assert.equal(handle.length,8);const owner={pid:process.pid,hwnd:handle.readBigUInt64LE().toString()};
 const js=script=>win.webContents.executeJavaScript(script);
 const until=async(predicate,label)=>{const end=Date.now()+8000;do{if(await predicate())return;await delay(25);}while(Date.now()<end);throw Error('Windows system-menu capture timed out: '+label);};
 const frames=()=>js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
 const native=()=>platform.capturePriorityState();
 const live=()=>[...browser.tabs.values(),...browser.providers.values()].map(page=>({id:page.id,webContentsId:page.view.webContents.id,url:page.view.webContents.getURL(),epoch:page.navigationEpoch||0,visible:page.visible===true,bounds:page.view.getBounds()}));
 const room=()=>js('(({desktopId,tree,slots,active,state})=>({desktopId,tree,slots,active,ids:state.tabs.map(tab=>tab.id)}))(MouseTest.model)');
 const target=async()=>{const rect=await js('(()=>{const r=document.querySelector("#screenshot-button").getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height}})()'),content=win.getContentBounds(),zoom=win.webContents.getZoomFactor(),point={x:Math.round(content.x+(rect.x+rect.width/2)*zoom),y:Math.round(content.y+(rect.y+rect.height/2)*zoom)};return{rect,content,zoom,point,physicalPoint:screen.dipToScreenPoint(point)};};
 const proof={schema:'mouse65-windows-system-menu-capture/v1',passed:false,actualInstalled:true,fixtureOnly:true,physicalUserDeviceVerified:false,platform:process.platform,arch:process.arch,version:app.getVersion(),...owner,source:config.source,execution:config.execution,package:config.package,installed:config.installed,startedAt:Date.now(),rows:[],negative:[]};
 const output=path.join(config.output,'windows-system-menu-capture65.json'),save=()=>fs.writeFile(output,JSON.stringify(proof,null,2)+'\n');
 const file=async(name,bytes,source)=>{await fs.writeFile(path.join(config.output,name),bytes);const image=decodePNG(bytes);return{name,size:bytes.length,sha256:sha(bytes),width:image.width,height:image.height,pixelsSha256:sha(image.data),source};};
 const oldAcquire=globalCapture.acquire,originalEnabled=globalCapture.enabled;
 let row=null,acquisition=null,capturing=false,expectedFailure=false,acquireStage='idle',acquireError=null;
 const status=()=>{const state=native();if(row?.menu&&state.nativeMenuExitCount>row.menu.entered.nativeMenuExitCount)row.menu.closedAt=state.menuEndedAt;return state;};
 const observe=async(display,state)=>systemObserver({schema:1,...owner,threadId:state.threadId,clientBounds:screen.dipToScreenRect(win,win.getContentBounds()),displayBounds:screen.dipToScreenRect(win,display.bounds),point:row.target.physicalPoint});
 async function acquireMenu(display,choose,options){
  const before=assertSystem(status(),owner,row.menuState),ownerBefore=await observe(display,before),startedAt=wallNow();
  assert.equal(row.menu.closedAt,null);
  const frame=await oldAcquire.call(globalCapture,display,choose,options),completedAt=wallNow(),after=assertSystem(status(),owner,before),ownerAfter=await observe(display,after);
  assert.equal(row.menu.closedAt,null);assert.deepEqual(ownerAfter.state,ownerBefore.state);
  assert.ok(frame?.kind==='screen'&&frame.backend==='desktopCapturer');const bytes=Buffer.from(frame.base.split(',')[1],'base64'),physicalBounds=screen.dipToScreenRect(win,display.bounds),pixels=decodePNG(bytes);
  assert.deepEqual([pixels.width,pixels.height],[physicalBounds.width,physicalBounds.height]);
  return{frame,bytes,pixels,record:{before,after,ownerBefore,ownerAfter,startedAt,completedAt,observedAt:wallNow(),backend:frame.backend,display:{id:display.id,bounds:display.bounds,scaleFactor:display.scaleFactor,physicalBounds}}};
 }
 globalCapture.acquire=async function(display,choose,options){
  if(!capturing)return oldAcquire.call(this,display,choose,options);
  try{
   acquireStage='before';assert.equal(options?.preserveNativeMenu,true);assert.deepEqual(await room(),row.roomBefore);assert.deepEqual(live(),row.liveBefore);
   if(expectedFailure)throw Error('Mouse65 isolated system-menu acquisition refusal');
   acquireStage='original';assert.equal(acquisition,null);acquisition=await acquireMenu(display,choose,options);
   acquireStage='after';assert.deepEqual(await room(),row.roomBefore);assert.deepEqual(live(),row.liveBefore);
   acquireStage='returned';return acquisition.frame;
  }catch(error){acquireError=String(error.stack||error.message).slice(0,2200);throw error;}
 };
 async function openMenu(){
  acquireStage='idle';acquireError=null;acquisition=null;
  assert.equal(native().menuCount,0);const before=native();assert.equal(win.isMenuBarVisible(),false);
  row.opening={applicationMenuAssigned:!!Menu.getApplicationMenu(),applicationBarVisible:false,before};
  let spacePosted=false;
  row.opening.input=await runKeySequence({window:win,native:platform,order:'alt-space',wallNow,onPhase:async phase=>{
   const key={ALT:'altDown',SPACE:'spaceDown'}[phase.key];await until(()=>native()[key]===phase.down,'dequeued opener '+phase.key);
   if(phase.key==='SPACE'&&phase.down)spacePosted=true;
   if(spacePosted)await until(()=>native().systemMenuLive,'real own Alt+Space menu');
   assert.equal(win.isMenuBarVisible(),false);
   return{native:native(),applicationBarVisible:win.isMenuBarVisible()};
  }});
  const state=assertSystem(native(),owner);assert.equal(state.nativeMenuEnterCount,before.nativeMenuEnterCount+1);assert.equal(state.nativeMenuExitCount,before.nativeMenuExitCount);
  row.menu={shownAt:state.menuBeganAt,closedAt:null,entered:state};row.menuState=state;await frames();await delay(100);
 }
 async function sequence(order,{positive,disabled=false}){
  let sPosted=false,cancelled=false;
  return runKeySequence({window:win,native:platform,order,wallNow,onPhase:async phase=>{
   await awaitMenuKey({phase,read:native,until,deferred:!disabled&&!sPosted&&!cancelled&&phase.key==='ALT'&&phase.down});
   if(phase.key==='S'&&phase.down)sPosted=true;
   if(positive&&sPosted)await until(()=>globalCapture.editor&&!globalCapture.busy,'actual editor after S');
   else if(!disabled&&phase.key==='ALT'&&!phase.down&&!sPosted){await until(()=>!status().systemMenuLive&&row.menu.closedAt!==null,'ordinary held Alt release');cancelled=true;}
   else if(!disabled&&!sPosted&&!cancelled){assertSystem(status(),owner,row.menuState);assert.equal(row.menu.closedAt,null);if(phase.key==='ALT'&&phase.down)assert.equal(native().altDeferred,true);}
   return{native:status(),menuClosedAt:row.menu.closedAt,requests:globalCapture.requests,captures:globalCapture.captureCount,editor:!!globalCapture.editor};
  }});
 }
 const cancel=async()=>{const receipt={source:'User32',pid:process.pid,key:'ESC',posted:input.testKey('ESC')};assert.equal(receipt.posted,true);return receipt;};
 try{
  await save();assert.equal(native().installed,true);
  for(const trigger of ['button','ctrl-alt-s','alt-ctrl-s','alt-repeat-ctrl-s']){
   row={scene:'system-native',trigger,target:await target()};acquisition=null;const display=screen.getDisplayNearestPoint(row.target.point),prefix='capture65-windows-system-menu-'+trigger;
   row.pointer=input.testPointer(row.target.point.x,row.target.point.y);assert.deepEqual(row.pointer,{warpResult:0,postAccess:true});await frames();
   const closed=await oldAcquire.call(globalCapture,display,false),closedBytes=Buffer.from(closed.base.split(',')[1],'base64');assert.equal(closed.backend,'desktopCapturer');row.closed=await file(prefix+'-closed.png',closedBytes,'original OS reference; production globalCapture.acquire');
   await openMenu();const first=await acquireMenu(display,false,{preserveNativeMenu:true});await delay(60);const second=await acquireMenu(display,false,{preserveNativeMenu:true});row.references={first:first.record,second:second.record};
   row.referenceFirst=await file(prefix+'-menu-first.png',first.bytes,'original OS reference; production globalCapture.acquire');row.referenceSecond=await file(prefix+'-menu-second.png',second.bytes,'original OS reference; production globalCapture.acquire');
   row.roomBefore=await room();row.liveBefore=live();row.countsBefore={requests:globalCapture.requests,captures:globalCapture.captureCount};row.startedAt=wallNow();capturing=true;
   if(trigger==='button'){
    row.buttonInput=await systemButton(second.record.ownerAfter);
    row.input={source:'User32',pid:process.pid,trigger,posted:row.buttonInput.passed};
   }else row.input=await sequence(trigger,{positive:true});
   await until(()=>globalCapture.editor&&!globalCapture.busy,'actual system-menu capture editor');capturing=false;assert.ok(acquisition);
   row.countsAfter={requests:globalCapture.requests,captures:globalCapture.captureCount};assert.equal(row.countsAfter.requests,row.countsBefore.requests+1);assert.equal(row.countsAfter.captures,row.countsBefore.captures+1);
   row.acquisition=acquisition.record;row.screen=await file(prefix+'-screen.png',acquisition.bytes,'first production globalCapture.acquire(display) frame');
   const data=await globalCapture.editor.webContents.executeJavaScript('MouseCaptureTest.test.getFull().toDataURL("image/png")');row.frozen=await file(prefix+'-frozen.png',Buffer.from(data.split(',')[1],'base64'),'production capture editor original bitmap');assert.equal(row.frozen.pixelsSha256,row.screen.pixelsSha256);
   const box=second.record.ownerAfter.state.menu.bounds,physical=second.record.display.physicalBounds;
   row.pixels=menuPixels(decodePNG(closedBytes),first.pixels,second.pixels,acquisition.pixels,{x:box.x-physical.x,y:box.y-physical.y,width:box.width,height:box.height});assert.equal(row.pixels.matched,true);
   await until(()=>status().nativeMenuExitCount>row.menuState.nativeMenuExitCount&&!status().systemMenuLive,'system menu exits only after its actual frame');row.completedNative=status();
   assert.ok(row.menu.closedAt>=acquisition.record.completedAt);assert.equal(row.completedNative.nativeMenuCancelCount,row.menuState.nativeMenuCancelCount+1);assert.equal(row.completedNative.lastNativeCancelRequested,true);
   assert.equal(row.completedNative.completed,acquisition.record.before.pendingSerial);assert.equal(row.completedNative.lastCaptured,true);assert.ok(acquisition.record.before.pending);
   row.cancel=await cancel();await until(()=>!globalCapture.editor,'actual editor Escape');await frames();row.roomAfter=await room();row.liveAfter=live();assert.deepEqual(row.roomAfter,row.roomBefore);assert.deepEqual(row.liveAfter,row.liveBefore);row.completedAt=wallNow();proof.rows.push(row);await save();
  }
  for(const trigger of ['alt-only','ctrl-alt-no-s','disabled-ctrl-alt-s']){
   const disabled=trigger.startsWith('disabled-');if(disabled){globalCapture.enabled=false;globalCapture.register();assert.equal(globalCapture.registered,false);}
   row={scene:'system-native',trigger,target:await target()};await openMenu();row.before=native();row.roomBefore=await room();row.liveBefore=live();row.countsBefore={requests:globalCapture.requests,captures:globalCapture.captureCount};row.startedAt=wallNow();
   row.input=await sequence(trigger.replace(/^disabled-/,''),{positive:false,disabled});
   await until(()=>!status().systemMenuLive&&row.menu.closedAt!==null,'ordinary system-menu Alt dismissal');row.after=status();row.countsAfter={requests:globalCapture.requests,captures:globalCapture.captureCount};assert.deepEqual(row.countsAfter,row.countsBefore);assert.ok(!globalCapture.editor);
   assert.equal(row.after.nativeAltCancelCount-row.before.nativeAltCancelCount,disabled?0:1);assert.equal(row.after.nativeMenuCancelCount,row.before.nativeMenuCancelCount);
   row.roomAfter=await room();row.liveAfter=live();assert.deepEqual(row.roomAfter,row.roomBefore);assert.deepEqual(row.liveAfter,row.liveBefore);row.completedAt=wallNow();proof.negative.push(row);await save();
  }
  globalCapture.enabled=originalEnabled;globalCapture.register();row={scene:'system-native',trigger:'acquisition-refusal',target:await target()};
  row.pointer=input.testPointer(row.target.point.x,row.target.point.y);assert.deepEqual(row.pointer,{warpResult:0,postAccess:true});await frames();
  await openMenu();row.before=native();row.roomBefore=await room();row.liveBefore=live();row.countsBefore={requests:globalCapture.requests,captures:globalCapture.captureCount};row.startedAt=wallNow();
  const display=screen.getDisplayNearestPoint(row.target.point);row.ownerBefore=await observe(display,native());capturing=true;expectedFailure=true;
  row.buttonInput=await systemButton(row.ownerBefore);
  row.input={source:'User32',pid:process.pid,trigger:'button',posted:row.buttonInput.passed};
  await until(()=>globalCapture.requests===row.countsBefore.requests+1&&!globalCapture.busy,'acquisition refusal status');capturing=false;expectedFailure=false;row.after=assertSystem(status(),owner,row.before);row.ownerAfter=await observe(display,row.after);assert.deepEqual(row.ownerAfter.state,row.ownerBefore.state);
  row.error=globalCapture.lastError;assert.equal(row.error,'Mouse65 isolated system-menu acquisition refusal');assert.equal(row.after.pending,false);assert.equal(row.after.lastCaptured,false);assert.ok(!globalCapture.editor);assert.equal(row.menu.closedAt,null);
  row.refusalObservedAt=wallNow();
  row.countsAfter={requests:globalCapture.requests,captures:globalCapture.captureCount};assert.equal(row.countsAfter.captures,row.countsBefore.captures);
  row.cancel=await dismissRefusedMenu({row,owner,status,post:()=>runKeySequence({
   window:win,native:platform,order:'system-menu-escape',wallNow,onPhase:async phase=>{
    await until(()=>native().escapeDown===phase.down,'dequeued menu Escape '+phase.down);
    if(!phase.down)await delay(100);
    const value=status();
    assert.equal(value.escapeDown,phase.down);assert.equal(value.owned,true);
    assert.equal(globalCapture.requests,row.countsAfter.requests);assert.equal(globalCapture.captureCount,row.countsAfter.captures);
    assert.ok(!globalCapture.editor&&!globalCapture.busy);
    return{native:value,menuClosedAt:row.menu.closedAt,requests:globalCapture.requests,captures:globalCapture.captureCount,editor:!!globalCapture.editor};
   }
  })});
  await frames();row.roomAfter=await room();row.liveAfter=live();assert.deepEqual(row.roomAfter,row.roomBefore);assert.deepEqual(row.liveAfter,row.liveBefore);row.completedAt=wallNow();proof.failureCase=row;
  proof.passed=true;proof.completedAt=Date.now();await save();return proof;
 }catch(error){
  const read=fn=>{try{return fn();}catch(e){return{unavailable:e.message};}};
  proof.failure={name:error.name,message:error.message,current:row,stack:String(error.stack||'').slice(0,2200),
   at:read(wallNow),native:read(status),cursor:read(()=>screen.getCursorScreenPoint()),acquireStage,acquireError,
   acquisition:acquisition?.record||null,requests:globalCapture.requests,captures:globalCapture.captureCount,
   busy:globalCapture.busy,registered:globalCapture.registered,enabled:globalCapture.enabled,shortcutSuspended:globalCapture.shortcutSuspended,
   lastError:globalCapture.lastError,buttonRegion:globalCapture.buttonRegion,editor:!!globalCapture.editor,
   live:read(live),keyPhase:error.receipt||null};
  await save();throw error;
 }
 finally{
  capturing=false;expectedFailure=false;globalCapture.acquire=oldAcquire;
  if(native().systemMenuLive)try{await cancel();}catch{}
  globalCapture.enabled=originalEnabled;globalCapture.register();
 }
}
module.exports=run;module.exports.fixtures={awaitMenuKey,assertSystem,systemObserver,systemButton,dismissRefusedMenu};
