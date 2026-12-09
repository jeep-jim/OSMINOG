'use strict';
// The installed product's layout menu, real Quartz button / Control+A, and
// original OS frames. No menu item callback or capture frame is substituted.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),syncFS=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {decodePNG}=require('./mouse-660-avatar-pixels.cjs');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const CLOCK='NSDate.timeIntervalSince1970*1000';
function nativeClockState(native,pid=process.pid){
 const value=native.capturePriorityState();assert.equal(value.clock,CLOCK);assert.equal(value.pid,pid);assert.ok(Number.isFinite(value.observedAt)&&value.observedAt>0);return value;
}
function readDequeueObservation(native,action,{pid,windowNumber,menuBeganAt,token=null}){
 if(action!=='begin')assert.ok(Number.isSafeInteger(token)&&token>0,'Native dequeue observation token unavailable');
 const value=action==='begin'?native.testCapturePriorityObservation(action):native.testCapturePriorityObservation(action,token);
 assert.equal(value.schema,'mouse65-native-capture-dequeue/v1');assert.equal(value.clock,CLOCK);assert.equal(value.pid,pid);assert.equal(value.windowNumber,windowNumber);assert.equal(value.menuBeganAt,menuBeganAt);
 assert.equal(value.diagnosticOnly,true);assert.equal(value.fixtureOnly,true);assert.ok(Number.isSafeInteger(value.token)&&value.token>0);if(token!==null)assert.equal(value.token,token);
 assert.ok(Number.isFinite(value.startedAt)&&value.startedAt>=menuBeganAt&&Number.isFinite(value.observedAt)&&value.observedAt>=value.startedAt&&Number.isFinite(value.deadlineAt));assert.equal(value.deadlineAt-value.startedAt,20000);
 for(const key of ['active','captureBusy','deliveryReady','pending','heldKey','heldButton','owned'])assert.equal(typeof value[key],'boolean');
 if(action==='begin')assert.equal(value.active,true);if(action==='end')assert.equal(value.active,false);
 assert.equal(value.eventLimit,16);assert.ok(Array.isArray(value.events)&&value.events.length<=value.eventLimit);
 for(const key of ['returns','irrelevant','foreignWindow','omitted','errors'])assert.ok(Number.isSafeInteger(value[key])&&value[key]>=0);
 return value;
}
function menuPixels(closed,first,second,actual,region){
 for(const image of [first,second,actual])assert.equal(image.width*image.height,closed.width*closed.height);
 const mask=Buffer.alloc(closed.width*closed.height),counts={stable:0,missing:0};
 for(let y=region.y;y<region.y+region.height;y++)for(let x=region.x;x<region.x+region.width;x++){
  const pixel=y*closed.width+x,i=pixel*4;if(first.data[i+3]!==255||second.data[i+3]!==255)continue;
  if(![0,1,2].some(k=>Math.abs(first.data[i+k]-closed.data[i+k])>8)||[0,1,2,3].some(k=>first.data[i+k]!==second.data[i+k]))continue;
  mask[pixel]=1;counts.stable++;if([0,1,2,3].some(k=>Math.abs(actual.data[i+k]-second.data[i+k])>2))counts.missing++;
 }
 return{algorithm:'stable-menu-difference/v1',region,differenceTolerance:8,frameTolerance:2,maskSha256:sha(mask),...counts,matched:counts.stable>=500&&counts.missing===0};
}
module.exports=async function nativeMenuCapture({app,win,browser,globalCapture,config,installed,js,until,native,click}){
 const {Menu,screen}=require('electron');assert.equal(process.platform,'darwin');assert.equal(app.getVersion(),'6.0.65');assert.ok(app.isPackaged&&process.env.CI==='true');assert.ok(!globalCapture.testFrame);assert.equal(globalCapture.permission(),'granted');
 const proof={schema:'mouse65-native-menu-capture/v2',clock:CLOCK,passed:false,actualInstalled:true,fixtureOnly:true,physicalUserDeviceVerified:false,platform:process.platform,arch:process.arch,version:app.getVersion(),pid:process.pid,source:config.source,execution:config.execution,package:config.package,installed,rows:[]};
 // All milestones use the native clock that records deliveredAt. Preserve its
 // fractional milliseconds, exact PID, and original before/after observations.
 const state=()=>nativeClockState(native),stamp=()=>{const {clock,pid,observedAt}=state();return{clock,pid,observedAt};};
 // A nested native menu can prevent the editor from ever becoming ready. Save
 // small, atomic observations at the actual method boundaries, not afterwards.
 // These diagnostic fields never replace the independent PNG acceptance gate.
 const output=path.join(config.output,'native-menu-capture65.json'),save=()=>{const bytes=JSON.stringify(proof,null,2)+'\n';assert.ok(Buffer.byteLength(bytes)<=2*1024*1024,'Bounded native menu report');syncFS.writeFileSync(output+'.tmp',bytes,{mode:0o600});syncFS.renameSync(output+'.tmp',output);};
 const file=async(name,bytes,source)=>{await fs.writeFile(path.join(config.output,name),bytes);const pixels=decodePNG(bytes);return{name,size:bytes.length,sha256:sha(bytes),width:pixels.width,height:pixels.height,pixelsSha256:sha(pixels.data),source};};
 const frames=()=>js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
 const live=()=>[...browser.tabs.values(),...browser.providers.values()].map(page=>({id:page.id,webContentsId:page.view.webContents.id,url:page.view.webContents.getURL(),epoch:page.navigationEpoch||0,visible:page.visible===true,bounds:page.view.getBounds()}));
 const room=()=>js('(({desktopId,tree,slots,active,state})=>({desktopId,tree,slots,active,ids:state.tabs.map(tab=>tab.id)}))(MouseTest.model)');
 const target=async selector=>{const rect=await js(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height}})()`),content=win.getContentBounds(),zoom=win.webContents.getZoomFactor();return{rect,content,zoom,point:{x:Math.round(content.x+(rect.x+rect.width/2)*zoom),y:Math.round(content.y+(rect.y+rect.height/2)*zoom)}};};
 const oldPopup=Menu.prototype.popup,oldAcquire=globalCapture.acquire,oldRequest=globalCapture.request;let row=null,activeMenu=null,acquisition=null,capturing=false,observing=true,requestSerial=0,acquireSerial=0,invokingRequest=null,dequeueAttempted=false,dequeueIdentity=null;
 const describe=error=>({name:String(error?.name||'Error').slice(0,80),message:String(error?.message||error).slice(0,1500)});
 const nativeRead=()=>{try{return{value:state()};}catch(error){return{error};}};
 const observationError=(value,error)=>{if(value.errors.length<8)value.errors.push(describe(error));else value.omittedErrors++;};
 const observe=(observedRow,stage,details={},nativeObservation=null)=>{
  if(!observing||!observedRow)return;
  const value=observedRow.observation||(observedRow.observation={schema:'mouse65-native-menu-observation/v1',diagnosticOnly:true,eventLimit:64,events:[],omittedEvents:0,errors:[],omittedErrors:0});
  try{
   if(value.events.length>=value.eventLimit&&stage!=='failure-before-cleanup'){value.omittedEvents++;return;}
   const event={sequence:value.events.length+1,stage,...details},read=nativeObservation||nativeRead();
   if(read.error)event.nativeError=describe(read.error);else event.native=read.value;
   try{const editor=globalCapture.editor;event.capture={requests:globalCapture.requests,captureCount:globalCapture.captureCount,busy:globalCapture.busy,enabled:globalCapture.enabled,registered:globalCapture.registered,shortcut:globalCapture.shortcut,lastError:String(globalCapture.lastError||'').slice(0,1500),activeSession:globalCapture.activeSession,pending:!!globalCapture.pending,editor:editor?{present:true,id:editor.id,destroyed:editor.isDestroyed(),webContentsId:editor.webContents?.id}: {present:false}};}catch(error){event.captureError=describe(error);}
   try{const mediaSourceId=win.getMediaSourceId(),match=/^window:([1-9][0-9]*):[0-9]+$/.exec(mediaSourceId);event.owner={pid:process.pid,browserWindowId:win.id,webContentsId:win.webContents.id,destroyed:win.isDestroyed(),mediaSourceId,windowNumber:match?Number(match[1]):null};}catch(error){event.ownerError=describe(error);}
   // Read the bounded native witness only at these three stage boundaries.
   // Failure retains the latest original state before any popup cleanup.
   if(dequeueAttempted&&['input-before','input-after','failure-before-cleanup'].includes(stage)){
    try{event.dequeue=readDequeueObservation(native,'read',dequeueIdentity);}catch(error){event.dequeueError=describe(error);}
   }
   if(stage==='failure-before-cleanup')value.failureBeforeCleanup=event;
   if(value.events.length<value.eventLimit)value.events.push(event);else value.omittedEvents++;
   save();return event;
  }catch(error){observationError(value,error);}
 };
 const beginDequeue=()=>{
  row.dequeueObservation={diagnosticOnly:true};dequeueAttempted=true;
  try{
   const source=state(),match=/^window:([1-9][0-9]*):[0-9]+$/.exec(win.getMediaSourceId());assert.ok(match);assert.equal(source.windowNumber,Number(match[1]));
   dequeueIdentity={pid:process.pid,windowNumber:source.windowNumber,menuBeganAt:source.menuBeganAt};
   const value=readDequeueObservation(native,'begin',dequeueIdentity);dequeueIdentity.token=value.token;row.dequeueObservation.begin=value;
  }catch(error){row.dequeueObservation.beginError=describe(error);}
 };
 const endDequeue=()=>{
  if(!dequeueAttempted)return;
  try{row.dequeueObservation.end=readDequeueObservation(native,'end',dequeueIdentity);}catch(error){row.dequeueObservation.endError=describe(error);}
  finally{dequeueAttempted=false;dequeueIdentity=null;}
 };
 const returnedFrame=(observedRow,frame)=>{
  if(!observing||!observedRow||observedRow.returnedFrame||!frame||typeof frame.base!=='string')return;
  try{
   assert.ok(frame.base.startsWith('data:image/png;base64,')&&frame.base.length<=24*1024*1024,'Bounded original returned PNG');
   const bytes=Buffer.from(frame.base.slice(frame.base.indexOf(',')+1),'base64'),name='capture65-native-menu-'+observedRow.trigger+'-screen.png';
   // Write exactly the original returned bytes before decoding or later menu,
   // room, editor, and pixel assertions can reject this acquisition.
   syncFS.writeFileSync(path.join(config.output,name),bytes,{mode:0o600});
   const source='first production globalCapture.acquire(display) frame',record={name,size:bytes.length,sha256:sha(bytes),source};
   observedRow.returnedFrame={...record,diagnosticOnly:true};observe(observedRow,'first-frame-written',{file:record});
   const pixels=decodePNG(bytes);observedRow.screen={...record,width:pixels.width,height:pixels.height,pixelsSha256:sha(pixels.data)};observe(observedRow,'first-frame-decoded',{file:observedRow.screen});
  }catch(error){observe(observedRow,'first-frame-observation-error',{error:describe(error)});}
 };
 Menu.prototype.popup=function(options){
  if(row&&!activeMenu&&this.items.some(item=>item.id==='mouse-context-layout-12')){
   activeMenu=this;row.menu={items:this.items.map(item=>({id:item.id||'',enabled:item.enabled,visible:item.visible})),shownAt:null,closedAt:null};
   this.once('menu-will-show',()=>{row.menu.shown=stamp();row.menu.shownAt=row.menu.shown.observedAt;});this.once('menu-will-close',()=>{row.menu.closed=stamp();row.menu.closedAt=row.menu.closed.observedAt;});
  }
  return Reflect.apply(oldPopup,this,arguments);
 };
 globalCapture.request=function(){
  const observedRow=capturing?row:null;if(!observedRow)return Reflect.apply(oldRequest,this,arguments);
  const requestId=++requestSerial,nativeRequest=arguments[1],details={requestId,choose:arguments.length?arguments[0]:false,route:nativeRequest?'native-serial':'serial-zero',nativeRequest:nativeRequest?{serial:nativeRequest.serial,trigger:nativeRequest.trigger,owned:nativeRequest.owned,tracking:nativeRequest.tracking}:null};
  observe(observedRow,'request-entry',details);const previous=invokingRequest;invokingRequest=requestId;
  let result;try{result=Reflect.apply(oldRequest,this,arguments);}catch(error){observe(observedRow,'request-error',{requestId,error:describe(error)});throw error;}finally{invokingRequest=previous;}
  // Keep the actual request's value/Promise and rejection identity. This side
  // observer does not wait before returning it or make a second request.
  if(result&&typeof result.then==='function')result.then(()=>observe(observedRow,'request-return',{requestId}),error=>observe(observedRow,'request-error',{requestId,error:describe(error)}));
  else observe(observedRow,'request-return',{requestId});
  return result;
 };
 globalCapture.acquire=async function(display,choose,options){
  if(!capturing)return oldAcquire.call(this,display,choose,options);
  const observedRow=row,acquireId=++acquireSerial,requestId=invokingRequest;let phase='preflight';observe(observedRow,'acquire-entry',{acquireId,requestId,choose,preserveNativeMenu:options?.preserveNativeMenu});
  try{
   assert.equal(acquisition,null);assert.equal(observedRow.menu.closedAt,null);assert.equal(options?.preserveNativeMenu,true);
   const before=state(),startedAt=before.observedAt;assert.ok(before.installed&&before.owned&&before.menuCount>0);assert.deepEqual(await room(),observedRow.roomBefore);assert.deepEqual(live(),observedRow.liveBefore);
   phase='original-acquire';const frame=await oldAcquire.call(this,display,choose,options),afterObservation=nativeRead();phase='postflight';
   observe(observedRow,'acquire-return',{acquireId,requestId,frame:frame?{kind:frame.kind,backend:frame.backend,hasBase:typeof frame.base==='string'}:null},afterObservation);returnedFrame(observedRow,frame);
   if(afterObservation.error)throw afterObservation.error;const after=afterObservation.value,completedAt=after.observedAt;
   assert.ok(frame&&frame.kind==='screen'&&frame.backend);assert.equal(observedRow.menu.closedAt,null,'The first actual OS image precedes native menu dismissal');assert.ok(after.owned&&after.menuCount>0);assert.deepEqual(await room(),observedRow.roomBefore);assert.deepEqual(live(),observedRow.liveBefore);
   acquisition={before,after,startedAt,completedAt,backend:frame.backend,display:{id:display.id,bounds:display.bounds,scaleFactor:display.scaleFactor},bytes:Buffer.from(frame.base.split(',')[1],'base64')};observedRow.acquisition={...acquisition};delete observedRow.acquisition.bytes;observe(observedRow,'acquire-checks-complete',{acquireId,requestId});return frame;
  }catch(error){observe(observedRow,'acquire-error',{acquireId,requestId,phase,error:describe(error)});throw error;}
 };
 const capture=async(label,display)=>{const frame=await oldAcquire.call(globalCapture,display,false);assert.ok(frame?.kind==='screen'&&frame.backend);const bytes=Buffer.from(frame.base.split(',')[1],'base64');return{pixels:decodePNG(bytes),file:await file(label,bytes,'original OS reference; production globalCapture.acquire'),backend:frame.backend};};
 try{
  await save();assert.equal(state().installed,true);
  for(const trigger of ['button','shortcut']){
   row={scene:'layout-native',trigger};proof.inProgress=row;activeMenu=null;acquisition=null;
   const screenshot=await target('#screenshot-button'),layout=await target('#layout-menu-button'),display=screen.getDisplayNearestPoint(screenshot.point);row.target=screenshot;row.layoutTarget=layout;
   let pointer=native.testPointer(screenshot.point.x,screenshot.point.y);assert.equal(pointer.postAccess,true);assert.equal(pointer.warpResult,0);await frames();
   const prefix='capture65-native-menu-'+trigger,closed=await capture(prefix+'-closed.png',display);
   await click('#layout-menu-button');await until(()=>row.menu?.shownAt&&state().menuCount>0,'real installed native layout menu');
   pointer=native.testPointer(screenshot.point.x,screenshot.point.y);assert.equal(pointer.warpResult,0);await frames();await new Promise(resolve=>setTimeout(resolve,160));
   row.menuState=state();assert.ok(row.menuState.owned&&row.menuState.menuCount>0&&row.menuState.buttonRegion&&row.menuState.screenAlreadyAllowed);assert.equal(row.menu.closedAt,null);
   const first=await capture(prefix+'-menu-first.png',display);await new Promise(resolve=>setTimeout(resolve,60));const second=await capture(prefix+'-menu-second.png',display);
   row.closed=closed.file;row.referenceFirst=first.file;row.referenceSecond=second.file;row.roomBefore=await room();row.liveBefore=live();const requestCount=globalCapture.requests,captureCount=globalCapture.captureCount;
   beginDequeue();capturing=true;row.inputStarted=stamp();row.startedAt=row.inputStarted.observedAt;observe(row,'input-before',{requests:requestCount,captures:captureCount});row.input={source:'CGEvent',trigger,pid:process.pid,pointer,posted:trigger==='button'?native.testClick(screenshot.point.x,screenshot.point.y):native.testKey('CAPTURE')};observe(row,'input-after',{input:row.input});assert.equal(row.input.posted,true);
   await until(()=>globalCapture.editor&&!globalCapture.busy,'actual menu screenshot editor');capturing=false;assert.ok(acquisition);assert.equal(globalCapture.requests,requestCount+1);assert.equal(globalCapture.captureCount,captureCount+1);
   row.input.requests={before:requestCount,after:globalCapture.requests};row.input.captures={before:captureCount,after:globalCapture.captureCount};assert.ok(row.screen,'Original returned OS frame was persisted before editor readiness');
   const data=await globalCapture.editor.webContents.executeJavaScript('MouseCaptureTest.test.getFull().toDataURL("image/png")'),frozen=Buffer.from(data.split(',')[1],'base64');row.frozen=await file(prefix+'-frozen.png',frozen,'production capture editor original bitmap');assert.equal(row.frozen.pixelsSha256,row.screen.pixelsSha256);
   const scaleX=second.pixels.width/display.bounds.width,scaleY=second.pixels.height/display.bounds.height,left=Math.max(0,Math.floor((layout.point.x-16-display.bounds.x)*scaleX)),top=Math.max(0,Math.floor((layout.point.y-600-display.bounds.y)*scaleY)),right=Math.min(second.pixels.width,Math.ceil((layout.point.x+380-display.bounds.x)*scaleX)),bottom=Math.min(second.pixels.height,Math.floor((layout.point.y-16-display.bounds.y)*scaleY));
   row.pixels=menuPixels(closed.pixels,first.pixels,second.pixels,decodePNG(acquisition.bytes),{x:left,y:top,width:right-left,height:bottom-top});assert.equal(row.pixels.matched,true,'Actual first OS bitmap retains stable native menu pixels');
   await until(()=>row.menu.closedAt!==null,'native tracking ends only after OS frame');assert.ok(row.menu.closedAt>=acquisition.completedAt);row.completedNative=state();
   if(trigger==='button'){assert.equal(acquisition.before.lastTrigger,1);assert.equal(acquisition.before.pending,true);assert.ok(acquisition.before.deliveredAt>=row.startedAt);assert.ok(acquisition.before.deliveredAt<=acquisition.startedAt);assert.equal(acquisition.after.delivered,acquisition.before.pendingSerial);assert.equal(row.completedNative.completed,acquisition.before.pendingSerial);assert.equal(row.completedNative.lastCaptured,true);}
   endDequeue();row.cancel={source:'CGEvent',key:'ESC',pid:process.pid,posted:native.testKey('ESC')};assert.equal(row.cancel.posted,true);await until(()=>!globalCapture.editor,'actual menu capture cancellation');await frames();row.roomAfter=await room();row.liveAfter=live();assert.deepEqual(row.roomAfter,row.roomBefore);assert.deepEqual(row.liveAfter,row.liveBefore);row.completed=stamp();row.completedAt=row.completed.observedAt;proof.rows.push(row);await save();
  }
  delete proof.inProgress;proof.passed=true;await save();return proof;
 }catch(error){proof.failure={name:error.name,message:error.message,current:row};observe(row,'failure-before-cleanup',{error:describe(error)});endDequeue();try{await save();}catch(writeError){if(row?.observation)observationError(row.observation,writeError);}throw error;}
 finally{endDequeue();observing=false;capturing=false;Menu.prototype.popup=oldPopup;globalCapture.acquire=oldAcquire;globalCapture.request=oldRequest;if(activeMenu)try{activeMenu.closePopup(win);}catch{}}
};
module.exports.menuPixels=menuPixels;
module.exports.nativeClockState=nativeClockState;
module.exports.readDequeueObservation=readDequeueObservation;
