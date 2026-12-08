'use strict';
// The installed product's layout menu, real Quartz button / Control+A, and
// original OS frames. No menu item callback or capture frame is substituted.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const {decodePNG}=require('./mouse-660-avatar-pixels.cjs');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const CLOCK='NSDate.timeIntervalSince1970*1000';
function nativeClockState(native,pid=process.pid){
 const value=native.capturePriorityState();assert.equal(value.clock,CLOCK);assert.equal(value.pid,pid);assert.ok(Number.isFinite(value.observedAt)&&value.observedAt>0);return value;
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
 const output=path.join(config.output,'native-menu-capture65.json'),save=()=>fs.writeFile(output,JSON.stringify(proof,null,2)+'\n');
 const file=async(name,bytes,source)=>{await fs.writeFile(path.join(config.output,name),bytes);const pixels=decodePNG(bytes);return{name,size:bytes.length,sha256:sha(bytes),width:pixels.width,height:pixels.height,pixelsSha256:sha(pixels.data),source};};
 const frames=()=>js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
 const live=()=>[...browser.tabs.values(),...browser.providers.values()].map(page=>({id:page.id,webContentsId:page.view.webContents.id,url:page.view.webContents.getURL(),epoch:page.navigationEpoch||0,visible:page.visible===true,bounds:page.view.getBounds()}));
 const room=()=>js('(({desktopId,tree,slots,active,state})=>({desktopId,tree,slots,active,ids:state.tabs.map(tab=>tab.id)}))(MouseTest.model)');
 const target=async selector=>{const rect=await js(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height}})()`),content=win.getContentBounds(),zoom=win.webContents.getZoomFactor();return{rect,content,zoom,point:{x:Math.round(content.x+(rect.x+rect.width/2)*zoom),y:Math.round(content.y+(rect.y+rect.height/2)*zoom)}};};
 const oldPopup=Menu.prototype.popup,oldAcquire=globalCapture.acquire;let row=null,activeMenu=null,acquisition=null,capturing=false;
 Menu.prototype.popup=function(options){
  if(row&&!activeMenu&&this.items.some(item=>item.id==='mouse-context-layout-12')){
   activeMenu=this;row.menu={items:this.items.map(item=>({id:item.id||'',enabled:item.enabled,visible:item.visible})),shownAt:null,closedAt:null};
   this.once('menu-will-show',()=>{row.menu.shown=stamp();row.menu.shownAt=row.menu.shown.observedAt;});this.once('menu-will-close',()=>{row.menu.closed=stamp();row.menu.closedAt=row.menu.closed.observedAt;});
  }
  return Reflect.apply(oldPopup,this,arguments);
 };
 globalCapture.acquire=async function(display,choose,options){
  if(!capturing)return oldAcquire.call(this,display,choose,options);assert.equal(acquisition,null);assert.equal(row.menu.closedAt,null);assert.equal(options?.preserveNativeMenu,true);
  const before=state(),startedAt=before.observedAt;assert.ok(before.installed&&before.owned&&before.menuCount>0);assert.deepEqual(await room(),row.roomBefore);assert.deepEqual(live(),row.liveBefore);
  const frame=await oldAcquire.call(this,display,choose,options),after=state(),completedAt=after.observedAt;assert.ok(frame&&frame.kind==='screen'&&frame.backend);assert.equal(row.menu.closedAt,null,'The first actual OS image precedes native menu dismissal');assert.ok(after.owned&&after.menuCount>0);assert.deepEqual(await room(),row.roomBefore);assert.deepEqual(live(),row.liveBefore);
  acquisition={before,after,startedAt,completedAt,backend:frame.backend,display:{id:display.id,bounds:display.bounds,scaleFactor:display.scaleFactor},bytes:Buffer.from(frame.base.split(',')[1],'base64')};return frame;
 };
 const capture=async(label,display)=>{const frame=await oldAcquire.call(globalCapture,display,false);assert.ok(frame?.kind==='screen'&&frame.backend);const bytes=Buffer.from(frame.base.split(',')[1],'base64');return{pixels:decodePNG(bytes),file:await file(label,bytes,'original OS reference; production globalCapture.acquire'),backend:frame.backend};};
 try{
  await save();assert.equal(state().installed,true);
  for(const trigger of ['button','shortcut']){
   row={scene:'layout-native',trigger};activeMenu=null;acquisition=null;
   const screenshot=await target('#screenshot-button'),layout=await target('#layout-menu-button'),display=screen.getDisplayNearestPoint(screenshot.point);row.target=screenshot;row.layoutTarget=layout;
   let pointer=native.testPointer(screenshot.point.x,screenshot.point.y);assert.equal(pointer.postAccess,true);assert.equal(pointer.warpResult,0);await frames();
   const prefix='capture65-native-menu-'+trigger,closed=await capture(prefix+'-closed.png',display);
   await click('#layout-menu-button');await until(()=>row.menu?.shownAt&&state().menuCount>0,'real installed native layout menu');
   pointer=native.testPointer(screenshot.point.x,screenshot.point.y);assert.equal(pointer.warpResult,0);await frames();await new Promise(resolve=>setTimeout(resolve,160));
   row.menuState=state();assert.ok(row.menuState.owned&&row.menuState.menuCount>0&&row.menuState.buttonRegion&&row.menuState.screenAlreadyAllowed);assert.equal(row.menu.closedAt,null);
   const first=await capture(prefix+'-menu-first.png',display);await new Promise(resolve=>setTimeout(resolve,60));const second=await capture(prefix+'-menu-second.png',display);
   row.closed=closed.file;row.referenceFirst=first.file;row.referenceSecond=second.file;row.roomBefore=await room();row.liveBefore=live();const requestCount=globalCapture.requests,captureCount=globalCapture.captureCount;
   capturing=true;row.inputStarted=stamp();row.startedAt=row.inputStarted.observedAt;row.input={source:'CGEvent',trigger,pid:process.pid,pointer,posted:trigger==='button'?native.testClick(screenshot.point.x,screenshot.point.y):native.testKey('CAPTURE')};assert.equal(row.input.posted,true);
   await until(()=>globalCapture.editor&&!globalCapture.busy,'actual menu screenshot editor');capturing=false;assert.ok(acquisition);assert.equal(globalCapture.requests,requestCount+1);assert.equal(globalCapture.captureCount,captureCount+1);
   row.input.requests={before:requestCount,after:globalCapture.requests};row.input.captures={before:captureCount,after:globalCapture.captureCount};row.acquisition={...acquisition};delete row.acquisition.bytes;row.screen=await file(prefix+'-screen.png',acquisition.bytes,'first production globalCapture.acquire(display) frame');
   const data=await globalCapture.editor.webContents.executeJavaScript('MouseCaptureTest.test.getFull().toDataURL("image/png")'),frozen=Buffer.from(data.split(',')[1],'base64');row.frozen=await file(prefix+'-frozen.png',frozen,'production capture editor original bitmap');assert.equal(row.frozen.pixelsSha256,row.screen.pixelsSha256);
   const scaleX=second.pixels.width/display.bounds.width,scaleY=second.pixels.height/display.bounds.height,left=Math.max(0,Math.floor((layout.point.x-16-display.bounds.x)*scaleX)),top=Math.max(0,Math.floor((layout.point.y-600-display.bounds.y)*scaleY)),right=Math.min(second.pixels.width,Math.ceil((layout.point.x+380-display.bounds.x)*scaleX)),bottom=Math.min(second.pixels.height,Math.floor((layout.point.y-16-display.bounds.y)*scaleY));
   row.pixels=menuPixels(closed.pixels,first.pixels,second.pixels,decodePNG(acquisition.bytes),{x:left,y:top,width:right-left,height:bottom-top});assert.equal(row.pixels.matched,true,'Actual first OS bitmap retains stable native menu pixels');
   await until(()=>row.menu.closedAt!==null,'native tracking ends only after OS frame');assert.ok(row.menu.closedAt>=acquisition.completedAt);row.completedNative=state();
   if(trigger==='button'){assert.equal(acquisition.before.lastTrigger,1);assert.equal(acquisition.before.pending,true);assert.ok(acquisition.before.deliveredAt>=row.startedAt);assert.ok(acquisition.before.deliveredAt<=acquisition.startedAt);assert.equal(acquisition.after.delivered,acquisition.before.pendingSerial);assert.equal(row.completedNative.completed,acquisition.before.pendingSerial);assert.equal(row.completedNative.lastCaptured,true);}
   row.cancel={source:'CGEvent',key:'ESC',pid:process.pid,posted:native.testKey('ESC')};assert.equal(row.cancel.posted,true);await until(()=>!globalCapture.editor,'actual menu capture cancellation');await frames();row.roomAfter=await room();row.liveAfter=live();assert.deepEqual(row.roomAfter,row.roomBefore);assert.deepEqual(row.liveAfter,row.liveBefore);row.completed=stamp();row.completedAt=row.completed.observedAt;proof.rows.push(row);await save();
  }
  proof.passed=true;await save();return proof;
 }catch(error){proof.failure={name:error.name,message:error.message,current:row};await save();throw error;}
 finally{capturing=false;Menu.prototype.popup=oldPopup;globalCapture.acquire=oldAcquire;if(activeMenu)try{activeMenu.closePopup(win);}catch{}}
};
module.exports.menuPixels=menuPixels;
module.exports.nativeClockState=nativeClockState;
