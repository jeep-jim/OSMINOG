'use strict';
// Real installed Windows menu, asynchronous User32 input and original desktop
// frames. Passive observation admits only the exact own captured native popup.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const {decodePNG}=require('./mouse-660-avatar-pixels.cjs');
const {runKeySequence}=require('./mouse-665-windows-capture-input.cjs');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function menuPixels(closed,first,second,actual,region){
 for(const image of [first,second,actual])assert.deepEqual([image.width,image.height],[closed.width,closed.height]);
 assert.ok(Object.values(region).every(Number.isSafeInteger)&&region.x>=0&&region.y>=0&&region.width>0&&region.height>0&&region.x+region.width<=closed.width&&region.y+region.height<=closed.height);
 const mask=Buffer.alloc(closed.width*closed.height),counts={stable:0,missing:0};
 for(let y=region.y;y<region.y+region.height;y++)for(let x=region.x;x<region.x+region.width;x++){
  const pixel=y*closed.width+x,i=pixel*4;if(first.data[i+3]!==255||second.data[i+3]!==255)continue;
  if(![0,1,2].some(k=>Math.abs(first.data[i+k]-closed.data[i+k])>8)||[0,1,2,3].some(k=>first.data[i+k]!==second.data[i+k]))continue;
  mask[pixel]=1;counts.stable++;if([0,1,2,3].some(k=>Math.abs(actual.data[i+k]-second.data[i+k])>2))counts.missing++;
 }
 return{algorithm:'stable-menu-difference/v1',region,differenceTolerance:8,frameTolerance:2,maskSha256:sha(mask),...counts,matched:counts.stable>=500&&counts.missing===0};
}
function assertMenuState(value,{pid,hwnd},before,shortcutEnabled=true){
 assert.equal(value.source,'User32-WH_GETMESSAGE');assert.equal(value.installed,true);assert.equal(value.owned,true);assert.equal(value.pid,pid);
 assert.ok(Number.isSafeInteger(value.windowNumber)&&String(value.windowNumber)===hwnd);assert.ok(Number.isSafeInteger(value.threadId)&&value.threadId>0);assert.equal(value.currentThreadId,value.threadId);
 assert.equal(value.menuCount,1);assert.ok(Number.isSafeInteger(value.captureWindow)&&value.captureWindow>0);assert.equal(value.buttonRegion,true);assert.equal(value.screenAlreadyAllowed,true);assert.equal(value.shortcutEnabled,shortcutEnabled);
 if(before)for(const key of ['pid','windowNumber','threadId','currentThreadId','menuCount','captureWindow','menuEpoch','menuBeganAt'])assert.equal(value[key],before[key],'The actual native menu survives source acquisition: '+key);
 return value;
}
async function menuChild(action,request,{runtime=process,execFile=require('node:child_process').execFile}={}){
 assert.equal(runtime.platform,'win32');assert.equal(runtime.env.CI,'true');assert.ok(runtime.argv.includes('--mouse-662-notebook-smoke'));
 const python=runtime.env.MOUSE_WINDOWS_TEST_PYTHON,driver=runtime.env.MOUSE_665_MENU_CAPTURE_DRIVER;
 assert.ok(path.win32.isAbsolute(python||'')&&path.win32.isAbsolute(driver||''));assert.equal(request.pid,runtime.pid);
 const args=action==='observe'?['--observe',JSON.stringify(request)]:['--input',action,JSON.stringify(request)];
 return new Promise((resolve,reject)=>execFile(python,[driver,...args],{env:runtime.env,encoding:'utf8',windowsHide:true,timeout:action==='observe'?3500:8000,maxBuffer:256*1024},(error,stdout,stderr)=>{
  try{
   assert.equal(String(stderr).trim(),'');const lines=String(stdout).trim().split(/\r?\n/);assert.equal(lines.length,1);const report=JSON.parse(lines[0]);
   if(error){const failure=Error('Owned native menu sidecar failed: '+error.message);failure.report=report;failure.raw=Buffer.from(stdout,'utf8');throw failure;}
   resolve({report,raw:Buffer.from(stdout,'utf8')});
  }catch(cause){reject(cause);}
 }));
}
module.exports=async function nativeMenuCapture({app,win,browser,globalCapture,config,installed,js,until,native,click}){
 const {Menu,screen}=require('electron');assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(app.getVersion(),'6.0.65');assert.ok(app.isPackaged&&process.env.CI==='true');assert.ok(process.argv.includes('--mouse-662-notebook-smoke'));
 assert.ok(!globalCapture.testFrame);assert.equal(globalCapture.permission(),'not-required');assert.equal(globalCapture.registered,true);
 const priority=globalCapture.nativePriority;assert.ok(priority&&typeof priority.capturePriorityState==='function');
 // Main-process Date.now uses V8's calibrated clock; native/Python milestones
 // use FILETIME. Sample their existing native clock at each receipt boundary.
 assert.equal(typeof priority.capturePriorityClock,'function');const wallNow=()=>{const value=priority.capturePriorityClock();assert.ok(Number.isSafeInteger(value)&&value>0);return value;};
 const handle=win.getNativeWindowHandle();assert.equal(handle.length,8);const owner={pid:process.pid,hwnd:handle.readBigUInt64LE().toString()};
 const proof={schema:'mouse65-native-menu-capture/v1',passed:false,actualInstalled:true,fixtureOnly:true,physicalUserDeviceVerified:false,platform:process.platform,arch:process.arch,version:app.getVersion(),...owner,source:config.source,execution:config.execution,package:config.package,installed,rows:[],negative:[]};
 const output=path.join(config.output,'native-menu-capture65.json'),save=()=>fs.writeFile(output,JSON.stringify(proof,null,2)+'\n');
 const file=async(name,bytes,source)=>{await fs.writeFile(path.join(config.output,name),bytes);const pixels=decodePNG(bytes);return{name,size:bytes.length,sha256:sha(bytes),width:pixels.width,height:pixels.height,pixelsSha256:sha(pixels.data),source};};
 const frames=()=>js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
 const live=()=>[...browser.tabs.values(),...browser.providers.values()].map(page=>({id:page.id,webContentsId:page.view.webContents.id,url:page.view.webContents.getURL(),epoch:page.navigationEpoch||0,visible:page.visible===true,bounds:page.view.getBounds()}));
 const room=()=>js('(({desktopId,tree,slots,active,state})=>({desktopId,tree,slots,active,ids:state.tabs.map(tab=>tab.id)}))(MouseTest.model)');
 const target=async selector=>{const rect=await js(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height}})()`),content=win.getContentBounds(),zoom=win.webContents.getZoomFactor(),point={x:Math.round(content.x+(rect.x+rect.width/2)*zoom),y:Math.round(content.y+(rect.y+rect.height/2)*zoom)};return{rect,content,zoom,point,physicalPoint:screen.dipToScreenPoint(point)};};
 const oldPopup=Menu.prototype.popup,oldAcquire=globalCapture.acquire,originalEnabled=globalCapture.enabled;let row=null,activeMenu=null,acquisition=null,capturing=false;
 Menu.prototype.popup=function(options){
  if(row&&!activeMenu&&this.items.some(item=>item.id==='mouse-context-layout-12')){
   assert.equal(options.window,win);activeMenu=this;row.menu={items:this.items.map(item=>({id:item.id||'',enabled:item.enabled,visible:item.visible})),shownAt:null,closedAt:null};
   this.once('menu-will-show',()=>{row.menu.shownAt=wallNow();});this.once('menu-will-close',()=>{row.menu.closedAt=wallNow();});
  }
  return Reflect.apply(oldPopup,this,arguments);
 };
 function request(display,state){
  assertMenuState(state,owner,row.menuState);
  return{schema:1,...owner,threadId:state.threadId,captureHwnd:String(state.captureWindow),clientBounds:screen.dipToScreenRect(win,win.getContentBounds()),displayBounds:screen.dipToScreenRect(win,display.bounds),point:row.target.physicalPoint};
 }
 const observeMenu=async(display,state)=>{const input=request(display,state),value=(await menuChild('observe',input)).report;assert.deepEqual(value.request,input);assert.equal(value.state.hwnd,owner.hwnd);assert.equal(value.state.pid,owner.pid);assert.equal(value.state.menu.capture.hwnd,input.captureHwnd);return value;};
 async function acquireMenu(display,choose,options){
  const startedAt=wallNow(),before=assertMenuState(priority.capturePriorityState(),owner,row.menuState),ownerBefore=await observeMenu(display,before);
  assert.equal(row.menu.closedAt,null);const frame=await oldAcquire.call(globalCapture,display,choose,options),completedAt=wallNow(),after=assertMenuState(priority.capturePriorityState(),owner,before),ownerAfter=await observeMenu(display,after);
  assert.equal(row.menu.closedAt,null,'First actual OS image exists before native menu dismissal');assert.deepEqual(ownerAfter.state,ownerBefore.state);
  assert.equal(frame.kind,'screen');assert.equal(frame.backend,'desktopCapturer');assert.deepEqual([frame.width,frame.height],[display.bounds.width,display.bounds.height]);
  const bytes=Buffer.from(frame.base.split(',')[1],'base64'),physicalBounds=screen.dipToScreenRect(win,display.bounds);assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[physicalBounds.width,physicalBounds.height]);
  return{frame,record:{before,after,ownerBefore,ownerAfter,startedAt,completedAt,observedAt:wallNow(),backend:frame.backend,display:{id:display.id,bounds:display.bounds,scaleFactor:display.scaleFactor,physicalBounds}},bytes};
 }
 globalCapture.acquire=async function(display,choose,options){
  if(!capturing)return oldAcquire.call(this,display,choose,options);assert.equal(acquisition,null);assert.equal(options?.preserveNativeMenu,true);
  assert.deepEqual(await room(),row.roomBefore);assert.deepEqual(live(),row.liveBefore);const value=await acquireMenu(display,choose,options);
  assert.deepEqual(await room(),row.roomBefore);assert.deepEqual(live(),row.liveBefore);acquisition=value;return value.frame;
 };
 const phaseUntil=async(predicate,label,deadline=Date.now()+6000)=>{do{if(await predicate())return;await new Promise(resolve=>setTimeout(resolve,25));}while(Date.now()<deadline);throw Error('Owned native key phase timed out: '+label);};
 function retainKeyPhaseFailure(error,phase,key,lastPredicateNative){
  // Snapshot synchronously before runKeySequence aborts and releases held keys.
  // These read-only diagnostics cannot acknowledge a phase or start a capture.
  const readErrors={},copy=value=>JSON.parse(JSON.stringify(value)),read=(name,fn)=>{try{return fn();}catch(cause){readErrors[name]={name:cause.name,message:cause.message};return null;}};
  const currentAcquisition=capturing?acquisition:null,editor=globalCapture.editor,editorState=editor?{id:editor.id,destroyed:read('editor.destroyed',()=>editor.isDestroyed())}:null;
  if(editorState&&editorState.destroyed===false){
   editorState.hwnd=read('editor.hwnd',()=>{const bytes=editor.getNativeWindowHandle();assert.ok(Buffer.isBuffer(bytes)&&bytes.length===8);return bytes.readBigUInt64LE().toString();});
   editorState.visible=read('editor.visible',()=>editor.isVisible());editorState.focused=read('editor.focused',()=>editor.isFocused());
   editorState.webContentsId=read('editor.webContentsId',()=>editor.webContents.id);editorState.webContentsDestroyed=read('editor.webContentsDestroyed',()=>editor.webContents.isDestroyed());
  }
  error.keyPhaseFailure={schema:'mouse65-native-menu-key-phase-failure/v1',diagnosticOnly:true,boundary:'before native input abort and cleanup',phase:copy(phase),predicateKey:key,expectedDown:phase.down,
   lastPredicateNative:read('lastPredicateNative',()=>copy(lastPredicateNative)),timeoutAt:read('timeoutAt',wallNow),timeoutNative:read('timeoutNative',()=>copy(priority.capturePriorityState())),
   capture:{requests:globalCapture.requests,captures:globalCapture.captureCount,busy:globalCapture.busy,registered:globalCapture.registered,enabled:globalCapture.enabled,lastError:globalCapture.lastError,editor:editorState},
   menu:read('menu',()=>copy(row.menu)),acquisition:read('acquisition',()=>currentAcquisition?copy(currentAcquisition.record):null),readErrors};
  if(currentAcquisition?.bytes)error.keyPhaseFailureFrame=read('acquisition.bytes',()=>Buffer.from(currentAcquisition.bytes));
 }
 async function sequence(order,{positive,disabled=false}={}){
  let sPosted=false,cancelled=false;
  return runKeySequence({window:win,native:priority,order,wallNow,onPhase:async phase=>{
   const key={CTRL:'controlDown',ALT:'altDown',S:'sDown'}[phase.key],label='actual dequeued '+phase.key+' '+phase.down,phaseDeadline=Date.now()+6000;let lastPredicateNative=null;
   try{await phaseUntil(()=>{lastPredicateNative=priority.capturePriorityState();return lastPredicateNative[key]===phase.down;},label,phaseDeadline);}
   catch(error){
    if(error.message==='Owned native key phase timed out: '+label)try{retainKeyPhaseFailure(error,phase,key,lastPredicateNative);}catch(cause){error.keyPhaseFailureRecorderError={name:cause.name,message:cause.message};}
    throw error;
   }
   if(phase.key==='S'&&phase.down)sPosted=true;
   if(positive&&sPosted)await phaseUntil(()=>globalCapture.editor&&!globalCapture.busy,'first original OS frame and editor');
   else if(phase.key==='ALT'&&((phase.down&&disabled)||(!phase.down&&!sPosted))){await phaseUntil(()=>row.menu.closedAt!==null,'ordinary native Alt dismissal');cancelled=true;}
   else if(!sPosted&&!cancelled){
    // Wait for this menu's modifier effect before acknowledging the next key.
    if(phase.key==='ALT'&&phase.down)await phaseUntil(()=>priority.capturePriorityState().altDeferred===true,'processed native-menu Alt deferral',phaseDeadline);
    assert.equal(row.menu.closedAt,null);const state=assertMenuState(priority.capturePriorityState(),owner,null,!disabled);if(phase.key==='ALT'&&phase.down)assert.equal(state.altDeferred,true);
   }
   return{native:priority.capturePriorityState(),menuClosedAt:row.menu.closedAt,requests:globalCapture.requests,captures:globalCapture.captureCount,editor:!!globalCapture.editor};
  }});
 }
 async function inputFile(prefix,value,raw){
  const bytes=raw||Buffer.from(JSON.stringify(value,null,2)+'\n'),name=prefix+'-input.json';await fs.writeFile(path.join(config.output,name),bytes);
  row.input.file={name,size:bytes.length,sha256:sha(bytes)};row.input.native=value;
 }
 try{
  await save();assert.equal(priority.capturePriorityState().installed,true);
  for(const trigger of ['button','shortcut','alt-ctrl-s','alt-repeat-ctrl-s']){
   row={scene:'layout-native',trigger};activeMenu=null;acquisition=null;
   const screenshot=await target('#screenshot-button'),layout=await target('#layout-menu-button'),display=screen.getDisplayNearestPoint(screenshot.point);row.target=screenshot;row.layoutTarget=layout;
   const pointer=native.testPointer(screenshot.point.x,screenshot.point.y);assert.equal(pointer.postAccess,true);assert.equal(pointer.warpResult,0);await frames();
   const prefix='capture65-native-menu-'+trigger,closedStarted=wallNow(),closedBefore=await require('./mouse-665-windows-capture-preservation-smoke.cjs').fixtures.observeOwnWindow(win,{wallNow}),closedFrame=await oldAcquire.call(globalCapture,display,false),closedCompleted=wallNow(),closedAfter=await require('./mouse-665-windows-capture-preservation-smoke.cjs').fixtures.observeOwnWindow(win,{wallNow});
   assert.equal(closedFrame.kind,'screen');assert.equal(closedFrame.backend,'desktopCapturer');assert.deepEqual(closedBefore.contentBounds,closedAfter.contentBounds);
   const closedBytes=Buffer.from(closedFrame.base.split(',')[1],'base64'),closed=decodePNG(closedBytes);row.closed=await file(prefix+'-closed.png',closedBytes,'original OS reference; production globalCapture.acquire');
   row.closedCapture={startedAt:closedStarted,completedAt:closedCompleted,observedAt:wallNow(),before:closedBefore,after:closedAfter,display:{id:display.id,bounds:display.bounds,scaleFactor:display.scaleFactor,physicalBounds:screen.dipToScreenRect(win,display.bounds)}};
   await click('#layout-menu-button');await until(()=>row.menu?.shownAt&&priority.capturePriorityState().menuCount===1,'real installed native layout menu');
   const parked=native.testPointer(screenshot.point.x,screenshot.point.y);assert.equal(parked.warpResult,0);await frames();await new Promise(resolve=>setTimeout(resolve,160));
   row.menuState=assertMenuState(priority.capturePriorityState(),owner);assert.equal(row.menu.closedAt,null);
   const first=await acquireMenu(display,false,{preserveNativeMenu:true});await new Promise(resolve=>setTimeout(resolve,60));const second=await acquireMenu(display,false,{preserveNativeMenu:true});
   row.referenceFirst=await file(prefix+'-menu-first.png',first.bytes,'original OS reference; production globalCapture.acquire');row.referenceSecond=await file(prefix+'-menu-second.png',second.bytes,'original OS reference; production globalCapture.acquire');row.firstCapture=first.record;row.secondCapture=second.record;
   row.roomBefore=await room();row.liveBefore=live();const requestCount=globalCapture.requests,captureCount=globalCapture.captureCount;
   capturing=true;row.startedAt=wallNow();row.input={source:'User32',trigger,pid:process.pid,pointer:parked};
   let input;
   try{
    if(trigger==='button'){input=await menuChild(trigger,request(display,priority.capturePriorityState()));await inputFile(prefix,input.report,input.raw);assert.equal(input.report.passed,true);assert.equal(input.report.released,true);assert.deepEqual(input.report.cleanup,[]);}
    else{input=await sequence(trigger==='shortcut'?'ctrl-alt-s':trigger,{positive:true});await inputFile(prefix,input);assert.equal(input.done.passed,true);assert.deepEqual(input.done.cleanup,[]);}
   }catch(error){if(error.raw)await inputFile(prefix,error.report,error.raw);else if(error.receipt)await inputFile(prefix,error.receipt);throw error;}
   await until(()=>globalCapture.editor&&!globalCapture.busy,'actual native menu screenshot editor');capturing=false;assert.ok(acquisition);assert.equal(globalCapture.requests,requestCount+1);assert.equal(globalCapture.captureCount,captureCount+1);
   row.input.requests={before:requestCount,after:globalCapture.requests};row.input.captures={before:captureCount,after:globalCapture.captureCount};row.acquisition=acquisition.record;row.screen=await file(prefix+'-screen.png',acquisition.bytes,'first production globalCapture.acquire(display) frame');
   const data=await globalCapture.editor.webContents.executeJavaScript('MouseCaptureTest.test.getFull().toDataURL("image/png")'),frozen=Buffer.from(data.split(',')[1],'base64');row.frozen=await file(prefix+'-frozen.png',frozen,'production capture editor original bitmap');assert.equal(row.frozen.pixelsSha256,row.screen.pixelsSha256);
   const popup=acquisition.record.ownerBefore.state.menu.bounds,physical=acquisition.record.display.physicalBounds,region={x:popup.x-physical.x,y:popup.y-physical.y,width:popup.width,height:popup.height};
   assert.deepEqual(first.record.ownerBefore.state.menu.bounds,popup);assert.deepEqual(second.record.ownerBefore.state.menu.bounds,popup);row.pixels=menuPixels(closed,decodePNG(first.bytes),decodePNG(second.bytes),decodePNG(acquisition.bytes),region);assert.equal(row.pixels.matched,true,'Actual first OS frame retains stable pixels from the owned native menu');
   await until(()=>row.menu.closedAt!==null,'native menu closes only after its OS frame');assert.ok(row.menu.closedAt>=acquisition.record.completedAt);row.completedNative=priority.capturePriorityState();row.menu.closedObservedAt=wallNow();
   const before=acquisition.record.before;assert.equal(before.lastTrigger,trigger==='button'?1:2);assert.equal(before.pending,true);assert.ok(before.deliveredAt>=row.startedAt&&before.deliveredAt<=acquisition.record.startedAt);assert.equal(acquisition.record.after.delivered,before.pendingSerial);assert.equal(row.completedNative.completed,before.pendingSerial);assert.equal(row.completedNative.lastCaptured,true);assert.equal(row.completedNative.menuCount,0);
   if(trigger!=='button'){assert.equal(before.altDeferredCount,row.menuState.altDeferredCount+1);assert.equal(row.completedNative.altReplayedCount,row.menuState.altReplayedCount);}
   row.cancel={source:'User32',key:'ESC',pid:process.pid,posted:native.testKey('ESC')};assert.equal(row.cancel.posted,true);await until(()=>!globalCapture.editor,'actual native menu capture cancellation');await frames();row.roomAfter=await room();row.liveAfter=live();assert.deepEqual(row.roomAfter,row.roomBefore);assert.deepEqual(row.liveAfter,row.liveBefore);row.completedAt=wallNow();proof.rows.push(row);await save();
  }
  for(const trigger of ['alt-only','ctrl-alt-no-s','disabled-ctrl-alt-s']){
   const disabled=trigger.startsWith('disabled-');if(disabled){globalCapture.enabled=false;globalCapture.register();assert.equal(globalCapture.registered,false);}
   row={scene:'layout-native',trigger};activeMenu=null;row.layoutTarget=await target('#layout-menu-button');
   await click('#layout-menu-button');await until(()=>row.menu?.shownAt&&priority.capturePriorityState().menuCount===1,'actual native menu for ordinary Alt');await frames();
   row.before=assertMenuState(priority.capturePriorityState(),owner,null,!disabled);row.roomBefore=await room();row.liveBefore=live();
   row.countsBefore={requests:globalCapture.requests,captures:globalCapture.captureCount};row.startedAt=wallNow();row.input={source:'User32',trigger,pid:process.pid};
   const prefix='capture65-native-menu-'+trigger;
   try{await inputFile(prefix,await sequence(disabled?'ctrl-alt-s':trigger,{positive:false,disabled}));}
   catch(error){if(error.receipt)await inputFile(prefix,error.receipt);throw error;}
   await until(()=>row.menu.closedAt!==null,'ordinary native Alt leaves screenshot inactive');row.after=priority.capturePriorityState();row.menu.closedObservedAt=wallNow();
   row.countsAfter={requests:globalCapture.requests,captures:globalCapture.captureCount};assert.deepEqual(row.countsAfter,row.countsBefore);assert.ok(!globalCapture.editor);
   assert.equal(row.after.altReplayedCount-row.before.altReplayedCount,disabled?0:1);assert.equal(row.after.serial,row.before.serial);
   row.roomAfter=await room();row.liveAfter=live();assert.deepEqual(row.roomAfter,row.roomBefore);assert.deepEqual(row.liveAfter,row.liveBefore);row.completedAt=wallNow();proof.negative.push(row);await save();
  }
  proof.passed=true;await save();return proof;
 }catch(error){
  proof.failure={name:error.name,message:error.message,current:row};
  if(error.keyPhaseFailureRecorderError)proof.failure.keyPhaseRecorderError=error.keyPhaseFailureRecorderError;
  if(error.keyPhaseFailure){
   proof.failure.keyPhase=error.keyPhaseFailure;
   if(error.keyPhaseFailureFrame)try{proof.failure.keyPhase.originalAcquisition=await file('capture65-native-menu-'+row.trigger+'-failure-screen.png',error.keyPhaseFailureFrame,'already acquired production OS frame retained after failed key acknowledgement');}
   catch(cause){proof.failure.keyPhase.frameSaveError={name:cause.name,message:cause.message};}
  }
  await save();throw error;
 }
 finally{capturing=false;Menu.prototype.popup=oldPopup;globalCapture.acquire=oldAcquire;if(activeMenu)try{activeMenu.closePopup(win);}catch{}globalCapture.enabled=originalEnabled;globalCapture.register();}
};
module.exports.fixtures={menuPixels,assertMenuState,menuChild};
