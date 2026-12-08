'use strict';
// Installed65 Windows proof: owned User32 discrete wheel input and trusted
// Chromium events. No contact phases or physical touchpad release are claimed.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {screen,nativeImage,powerMonitor}=require('electron');
const {createFixture,pageHTML,bounded,sleep,sha256,closeFixtureServer,captureAttempts}=require('./mouse-631-smoke-helpers.cjs');
const {screenCropGeometry,cornerBackground}=require('./mouse-628-ui-smoke.cjs');
const {staticShellReadback,staticThemeProbe,nativeStaticFrameMatch}=require('./mouse-smoke-frames.cjs');
const {nativeHitTarget}=require('./mouse-smoke-hit-target.cjs');
const {installInputProbe}=require('./mouse-633-smoke-helpers.cjs');
const {EVENT}=require('./mouse-gesture-feedback.cjs');
const {EVENT:SWIPE_EVENT}=require('./mouse-gesture.cjs');
const {QUIET_MS,HORIZONTAL_THRESHOLD}=require('./mouse/desktop-wheel.js');
const {nativeNoraFrameMatch}=require('./mouse-665-smoke-frames.cjs');
function noraThemeProbe(scope=globalThis){
 const selector='#desktop-tray .desk-title > strong',tray=scope.document.querySelector('#desktop-tray'),heading=scope.document.querySelector(selector),motionState=scope.MouseTest.desktopUI.motion.sample()?.state;
 if(!tray?.open||tray.hidden||!tray.matches(':modal')||!heading?.textContent.trim()||motionState!=='open')throw Error('Nora theme witness requires the settled actual modal');
 const rect=element=>{const r=element.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};},elementBounds=rect(heading),style=scope.getComputedStyle(heading),css=style.color;
 const color=/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?))?\s*\)$/i.exec(String(css).trim());
 if(!color||!color.slice(1,4).map(Number).every(value=>Number.isInteger(value)&&value>=0&&value<=255)||color[4]!==undefined&&Number(color[4])!==1||style.backgroundImage!=='none')throw Error('Nora heading must have its actual opaque computed text colour');
 for(let element=heading;element;element=element.parentElement){const value=scope.getComputedStyle(element);if(value.display==='none'||value.visibility!=='visible'||Number(value.opacity)!==1)throw Error('Nora heading ancestor is hidden or translucent');}
 // The room arch may be an SVG gradient. Use the real opaque heading glyphs,
 // with its actual text Range, instead of assuming a solid panel or toolbar.
 const range=scope.document.createRange();range.selectNodeContents(heading);const bounds=rect(range);
 if(![elementBounds,bounds].every(value=>Object.values(value).every(Number.isFinite)&&value.width>0&&value.height>0)||bounds.x<0||bounds.y<0||bounds.x+bounds.width>scope.innerWidth||bounds.y+bounds.height>scope.innerHeight)throw Error('Actual Nora text range is outside its visible modal');
 const points=[[bounds.x+.5,bounds.y+.5],[bounds.x+bounds.width-.5,bounds.y+.5],[bounds.x+.5,bounds.y+bounds.height-.5],[bounds.x+bounds.width-.5,bounds.y+bounds.height-.5],[bounds.x+bounds.width/2,bounds.y+bounds.height/2]].map(([x,y])=>{const hit=scope.document.elementFromPoint(x,y),owned=hit===heading||heading.contains(hit);if(!owned)throw Error('Nora heading is covered or clipped');return{x,y,owned};});
 return{source:'computed opaque Nora heading',selector,theme:scope.document.documentElement.dataset.theme,css,paint:'foreground',inset:0,elementBounds,bounds,text:heading.textContent.trim(),motionState,ownerState:{open:tray.open,modal:tray.matches(':modal'),hidden:tray.hidden},points};
}
const noraCapture=name=>{if(name==='wheel-label')return false;if(['nora','nora-wheel'].includes(name))return true;throw Error('Unknown Windows65 gesture capture');};
const themeProbeFor=name=>noraCapture(name)?noraThemeProbe:staticThemeProbe;
const frameMatchFor=name=>noraCapture(name)?nativeNoraFrameMatch:nativeStaticFrameMatch;
function readUI(){
 const rect=e=>{if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};},ui=MouseTest.desktopUI,diagnostics=ui.gesture.diagnostics(),feedback=diagnostics.feedback,hud=document.querySelector('#desktop-gesture-status'),peek=document.querySelector('#desktop-gesture-peek'),m=MouseTest.model;
 return{at:Date.now(),performanceNow:performance.now(),timeOrigin:performance.timeOrigin,desktop:MouseTest.model.desktopId,private:MouseTest.model.privateMode,
   room:structuredClone({desktopId:m.desktopId,tree:m.tree,slots:m.slots,pinnedPanes:m.pinnedPanes,tabOrder:MouseTest.prefs().tabOrder,active:m.active,classicTabId:m.classicTabId,focusPane:m.focusPane,focusAI:m.focusAI,mode:document.body.dataset.viewMode,switching:m.switching===true}),gesture:{running:diagnostics.running,currentId:diagnostics.currentId,lastResult:diagnostics.lastResult},
  nora:{open:ui.isOpen,preparing:ui.isPreparing,presentation:ui.presentation,usesLivePages:ui.usesLivePages,holdsNative:ui.holdsNative,motion:ui.motion.sample(),diagnostics:ui.motion.diagnostics(),backdrop:ui.diagnostics()},
  feedback:feedback?{...feedback,packet:feedback.packet?{...feedback.packet,preview:undefined,hasCachedPreview:!!feedback.packet.preview}:null}:null,held:document.body.dataset.desktopGestureHeld==='true',overlay:document.body.classList.contains('desktop-overlay-open'),
  hud:hud?{hidden:hud.hidden,bounds:rect(hud),text:hud.textContent,opacity:Number(getComputedStyle(hud).opacity),state:hud.dataset.state}:null,
  peek:peek?{hidden:peek.hidden,bounds:rect(peek),room:peek.dataset.room,images:[...peek.querySelectorAll('.desk-page-image')].map(image=>({srcLength:(image.getAttribute('src')||'').length,complete:image.complete,width:image.naturalWidth,height:image.naturalHeight,bounds:rect(image),fit:getComputedStyle(image).objectFit,objectPosition:getComputedStyle(image).objectPosition}))}:null};
}
function observeSingleGridNative(browser,bank,records,references,observation){
 // Capture the whole actual map before checking it. Failed observations remain
 // in facts, including a replacement object that happens to reuse an ID.
 Object.assign(observation,{at:Date.now(),activeRoom:bank.active,project:browser.project,count:browser.tabs.size,pages:[]});
 const created=new Map(records.map(record=>[record.id,record]));
 for(const [id,page]of browser.tabs){
  const wc=page?.view?.webContents,old=references.get(id),record=created.get(id);
  const row={id,key:id,project:page?.project,desk:bank.members[id]??null,requestedURL:page?.url,webContentsId:wc?.id,navigationEpoch:page?.navigationEpoch===undefined?0:page.navigationEpoch,loading:page?.loading,error:page?.error,samePage:page===old?.page,sameWebContents:wc===old?.wc,recordSamePage:!record||record.page===page};observation.pages.push(row);
  row.destroyed=wc.isDestroyed();row.url=row.destroyed?null:wc.getURL();row.mainFrameLoading=row.destroyed?null:wc.isLoadingMainFrame();
 }
 observation.pages.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);return observation;
}
function assertSingleGridNative(before,value){
 assert.ok(Number.isSafeInteger(value.at)&&value.at>0);assert.equal(typeof value.activeRoom,'string');assert.equal(typeof value.project,'string');
 assert.ok(Array.isArray(value.pages)&&value.pages.length>0);assert.equal(value.count,value.pages.length);
 assert.equal(new Set(value.pages.map(row=>row.id)).size,value.count);assert.equal(new Set(value.pages.map(row=>row.webContentsId)).size,value.count);
 for(const row of value.pages){
  assert.ok(typeof row.id==='string'&&row.id&&row.key===row.id);assert.ok(row.desk===null||typeof row.desk==='string'&&row.desk);
  assert.ok(Number.isSafeInteger(row.webContentsId)&&row.webContentsId>0&&Number.isSafeInteger(row.navigationEpoch)&&row.navigationEpoch>=0);
  for(const key of ['project','requestedURL','url','error'])assert.equal(typeof row[key],'string');assert.ok(row.requestedURL);
  for(const key of ['samePage','sameWebContents','recordSamePage'])assert.equal(row[key],true,'Every actual Page/WebContents reference is retained');
  assert.equal(row.destroyed,false);for(const key of ['loading','mainFrameLoading'])assert.equal(typeof row[key],'boolean');
 }
 if(before){
  assert.ok(value.at>=before.at);assert.equal(value.project,before.project);assert.deepEqual(value.pages.map(row=>row.id),before.pages.map(row=>row.id));
  value.pages.forEach((row,index)=>{const old=before.pages[index];for(const key of ['key','id','project','desk','requestedURL','webContentsId','navigationEpoch','error'])assert.deepEqual(row[key],old[key]);
   assert.ok(!row.mainFrameLoading||old.mainFrameLoading,'No old native page starts a navigation');
   if(row.url!==old.url)assert.ok(old.mainFrameLoading&&row.url===old.requestedURL,'Only an already-loading original target may finish');
  });
 }
 return value;
}
function singleGridNativeState(win,records,bank){
 return{content:win.getContentBounds(),shellLast:win.contentView.children.at(-1)===win.mouseShellView,shellVisible:win.mouseShellView.getVisible(),pages:records.map(record=>{
  const page=record.page,root=page.clipView||page.view,view=page.view.getBounds(),parent=page.clipView?.getBounds()||null;
  return{tabId:page.id,index:record.index,desk:bank.members[page.id],webContentsId:page.view.webContents.id,bounds:{...page.bounds},viewBounds:view,parentBounds:parent,actualBounds:{x:view.x+(parent?.x||0),y:view.y+(parent?.y||0),width:view.width,height:view.height},visible:page.view.getVisible(),parentVisible:page.clipView?.getVisible()??true,cachedVisible:!!page.visible,attached:win.contentView.children.includes(root)};
 }),order:win.contentView.children.map(view=>view===win.mouseShellView?'shell':records.find(record=>(record.page.clipView||record.page.view)===view)?.id||'other')};
}
function assertSingleGridRoom(saved,value,classicTabId){
 assert.equal(value.desktop,saved.desktop);assert.equal(value.private,false);assert.equal(value.room.switching,false);assert.equal(value.nora.open,false);assert.equal(value.overlay,false);
 for(const key of ['desktopId','tree','slots','pinnedPanes','tabOrder','active','focusPane','focusAI'])assert.deepEqual(value.room[key],saved.room[key],'Single view preserves saved room '+key);
 assert.equal(value.room.classicTabId,classicTabId);assert.equal(value.room.mode,classicTabId?'classic':'grid');
}
function assertSingleGridViews(value,ids){
 assert.equal(value.shellVisible,true);assert.equal(value.pages.length,8);assert.equal(new Set(value.pages.map(row=>row.tabId)).size,8);
 for(const row of value.pages){
  const parent=row.parentBounds,view=row.viewBounds;
  assert.deepEqual(row.actualBounds,{x:view.x+(parent?.x||0),y:view.y+(parent?.y||0),width:view.width,height:view.height});assert.deepEqual(row.actualBounds,row.bounds);
  for(const key of ['visible','parentVisible','cachedVisible','attached'])assert.equal(typeof row[key],'boolean');
 }
 assert.deepEqual(value.pages.filter(row=>row.visible&&row.parentVisible&&row.cachedVisible&&row.attached).map(row=>row.tabId),ids);
}
function assertSingleGridRequest(row,requests){
 assert.equal(requests.length,1,'Exactly one actual main-process return request owns this stream');const {packet}=requests[0];
 assert.ok(typeof packet.id==='string'&&packet.id);assert.equal(packet.source,'trusted-wheel');assert.equal(packet.surface,'page');assert.equal(packet.direction,row.direction);
 assert.equal(packet.from,row.originRoom);assert.equal(packet.to,row.originRoom);assert.equal(packet.returnToGrid,true);assert.equal(packet.classicTabId,row.classicTabId);assert.equal(packet.tabId,row.classicTabId);
 assert.equal(packet.gesture.direction,row.direction);assert.equal(packet.gesture.axis,'x');assert.ok(packet.gesture.count>=2&&packet.gesture.distance>=HORIZONTAL_THRESHOLD);
 return packet;
}
function assertSingleGridInputStage(row,post,stage){
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),classic=same(post.preInput.native.pages,row.before.native.pages),grid=same(post.preInput.native.pages,row.baseline.native.pages);
 assert.ok(classic||grid,'Input uses the measured classic or saved-grid layout');assert.ok(stage.posts!==0||classic,'The first tested input starts in one actual native view');assert.ok(!stage.grid||grid,'A returned native grid cannot become classic again in this stream');
 stage.grid=stage.grid||grid;stage.posts++;
}
async function singleGridProof({facts,fixture,win,browser,records,rooms,focus,target,scroll,save}){
 const {js,pageJS,until,frame,bank}=fixture,references=new Map([...browser.tabs].map(([id,page])=>[id,{page,wc:page.view.webContents}]));
 const proof=facts.singleViewReturns={schema:1,scope:{platform:facts.platform,version:facts.version,pid:facts.pid,shellWebContentsId:win.webContents.id},phaseSource:'wheel-quiet',physicalReleaseObserved:false,quietMs:QUIET_MS,before:{},cases:[],complete:false};
 observeSingleGridNative(browser,bank,records,references,proof.before);proof.before.sequence=0;assertSingleGridNative(null,proof.before);let previousNative=proof.before,sequence=0;
 const observe=target=>{observeSingleGridNative(browser,bank,records,references,target);target.sequence=++sequence;assertSingleGridNative(previousNative,target);previousNative=target;return target;};
 const capture=async target=>{
  target.startedAt=Date.now();target.retention={};observe(target.retention);target.native=singleGridNativeState(win,records,bank);target.pages=[];
  await Promise.all(records.map(async(record,index)=>{target.pages[index]={...await fixture.identity(record),viewport:await pageJS(record,'({width:innerWidth,height:innerHeight})')};}));
  target.ui=await js(`(${readUI.toString()})()`);target.completedAt=Date.now();target.retentionAfter={};observe(target.retentionAfter);assert.equal(target.retentionAfter.activeRoom,target.ui.desktop);return target;
 };
 const samePages=(before,after)=>{assert.equal(after.length,8);before.forEach((value,index)=>fixture.assertIdentity(value,after[index]));};
 for(const [index,direction]of ['left','right'].entries()){
  const originRoom=rooms[index],record=records[index*4],row={direction,originRoom,adjacentRoom:rooms[1-index],classicTabId:record.id,startedAt:Date.now(),stage:'prepare',calibration:{},baseline:{},entry:{},before:{},posts:[],requestsStart:facts.swipeRequests.length,complete:false};proof.cases.push(row);
  await fixture.switchDesk(originRoom);await frame();await focus(record);
  const eventRead=async start=>({...await pageJS(record,`({at:Date.now(),identity:mouse631.identity,timeOrigin:performance.timeOrigin,start:${start},count:mouse665Wheels.length,events:mouse665Wheels.slice(${start})})`),tabId:record.id,webContentsId:record.page.view.webContents.id});
  let cursor=await pageJS(record,'mouse665Wheels.length');row.calibration.beforeCount=cursor;const where=await target('#gesture-pad',record);row.calibration.inputIndex=facts.nativeInputs.length;
  await scroll(where,2,0);await until(async()=>{row.calibration.ack=await eventRead(cursor);return row.calibration.ack.events.length>0;},'trusted single-view wheel calibration');
  const calibration=row.calibration.ack.events;assert.equal(calibration.length,1);assert.equal(calibration[0].trusted,true);assert.equal(calibration[0].target,'gesture-pad');assert.ok(Number.isFinite(calibration[0].deltaX)&&calibration[0].deltaX!==0);cursor++;
  await until(async()=>{row.calibration.quiet=await js(`(${readUI.toString()})()`);return row.calibration.quiet.at-calibration[0].at>QUIET_MS&&row.calibration.quiet.hud.hidden;},'calibration quiet before actual classic entry');
  const scale=calibration[0].deltaMode===1?16:calibration[0].deltaMode===2?Math.max(120,Math.min(800,await pageJS(record,'innerHeight'))):1,units=Math.max(1,Math.ceil(12/(Math.abs(calibration[0].deltaX)*scale/2))),deltaX=(direction==='left'?1:-1)*Math.sign(calibration[0].deltaX)*units;assert.ok(units<=1200);
  await js('MouseFlush()');await capture(row.baseline);assertSingleGridRoom(row.baseline.ui,row.baseline.ui,'');assertSingleGridViews(row.baseline.native,records.slice(index*4,index*4+4).map(record=>record.id));
  row.stage='classic-entry';row.entry.requestedAt=Date.now();row.entry.shown=await js(`MouseTest.showClassic(${JSON.stringify(record.id)})`);assert.equal(row.entry.shown,true);
  // sync() is the production renderer's awaited context IPC, not a fixture
  // assignment or a new runtime API. Its exact Windows handoff must be present.
  row.entry.context={startedAt:Date.now()};row.entry.context.accepted=await js('MouseTest.desktopUI.gesture.sync()');row.entry.context.completedAt=Date.now();assert.equal(row.entry.context.accepted,true);
  await until(()=>{row.entry.native=singleGridNativeState(win,records,bank);return row.entry.native.pages.filter(page=>page.visible&&page.parentVisible&&page.cachedVisible&&page.attached).map(page=>page.tabId).join()===record.id;},'one actual native classic view');
  await frame();await focus(record);await capture(row.before);assertSingleGridRoom(row.baseline.ui,row.before.ui,record.id);assertSingleGridViews(row.before.native,[record.id]);samePages(row.baseline.pages,row.before.pages);
  row.requestsStart=facts.swipeRequests.length;row.stage='native-stream';let returned=null,returnedError=null,tail=0,firstTailAt=0,lastEventAt=0;const inputStage={posts:0,grid:false};
  await until(async()=>{
   assert.ok(row.posts.length<48&&facts.nativeInputs.length<300,'The additional ordinary wheel stream stays bounded');
   const post={index:facts.nativeInputs.length,target:null,ack:null,state:null,retention:{}};row.posts.push(post);
   observe(post.retention);assert.equal(post.retention.activeRoom,originRoom);post.target=await target('#gesture-pad',record);
   post.preInput={at:Date.now(),native:singleGridNativeState(win,records,bank),retention:{}};observe(post.preInput.retention);
   assertSingleGridInputStage(row,post,inputStage);
   const selected=post.preInput.native.pages.find(page=>page.tabId===record.id);assert.ok(selected?.visible&&selected.parentVisible&&selected.cachedVisible&&selected.attached);assert.equal(selected.webContentsId,post.target.webContentsId);
   assert.deepEqual(post.target.viewOffset,selected.actualBounds,'Each native post uses its actual current Page view');assert.deepEqual(post.target.contentBounds,post.preInput.native.content);await scroll(post.target,deltaX,0);
   await until(async()=>{post.ack=await eventRead(cursor);return post.ack.events.length>0;},'actual trusted single-view wheel delivery');
   assert.equal(post.ack.events.length,1);const event=post.ack.events[0];cursor++;assert.equal(event.trusted,true);assert.equal(event.target,'gesture-pad');assert.ok((direction==='left'?1:-1)*event.deltaX>0&&event.deltaY===0);
   assert.ok(event.at>=facts.nativeInputs[post.index].at&&event.at<=post.ack.at);assert.equal(post.ack.identity,row.before.pages[index*4].identity);assert.equal(post.ack.timeOrigin,row.before.pages[index*4].timeOrigin);
   if(lastEventAt)assert.ok(event.at>=lastEventAt&&event.at-lastEventAt<=QUIET_MS,'No gap may turn the tail into a fresh gesture');lastEventAt=event.at;
   post.state=await js(`(${readUI.toString()})()`);post.native=singleGridNativeState(win,records,bank);post.bankActive=bank.active;post.requestsEnd=facts.swipeRequests.length;
   if(JSON.stringify(post.native.pages)===JSON.stringify(row.baseline.native.pages))inputStage.grid=true;
   assert.equal(post.state.desktop,originRoom);assert.equal(post.bankActive,originRoom);assert.ok(['',record.id].includes(post.state.room.classicTabId));assertSingleGridRoom(row.baseline.ui,post.state,post.state.room.classicTabId);
   if(post.state.gesture.lastResult?.returnedToGrid===true&&post.state.gesture.lastResult?.id!==row.before.ui.gesture.lastResult?.id&&!returned&&JSON.stringify(post.native.pages)===JSON.stringify(row.baseline.native.pages)){
    row.returned={};returned=capture(row.returned).then(()=>{row.returned.complete=true;}).catch(error=>{returnedError=error;});
   }
   if(returnedError)throw returnedError;
   if(row.returned?.complete&&event.at>=row.returned.ui.at){
    assertSingleGridRoom(row.baseline.ui,post.state,'');assertSingleGridViews(post.native,records.slice(index*4,index*4+4).map(record=>record.id));
    assert.deepEqual(post.native.pages,row.baseline.native.pages);post.afterReturn=true;if(!firstTailAt)firstTailAt=event.at;tail++;
   }
   return tail>=8&&event.at-firstTailAt>=QUIET_MS*2;
  },'both-direction same-room native return and continuing wheel tail');
  await returned;if(returnedError)throw returnedError;row.streamStoppedAt=Date.now();row.stage='quiet';row.requestsEnd=facts.swipeRequests.length;
  row.request=assertSingleGridRequest(row,facts.swipeRequests.slice(row.requestsStart,row.requestsEnd));assert.equal(row.returned.ui.gesture.lastResult.id,row.request.id);assert.equal(row.returned.ui.gesture.lastResult.returnedToGrid,true);assert.equal(row.returned.ui.gesture.lastResult.completed,false);
  assertSingleGridRoom(row.baseline.ui,row.returned.ui,'');assertSingleGridViews(row.returned.native,records.slice(index*4,index*4+4).map(record=>record.id));assert.deepEqual(row.returned.native.pages,row.baseline.native.pages);samePages(row.baseline.pages,row.returned.pages);row.baseline.pages.forEach((page,index)=>assert.deepEqual(row.returned.pages[index].viewport,page.viewport));
  row.quiet={};await until(async()=>{row.quiet.ack=await eventRead(cursor);row.quiet.observedAt=Date.now();return row.quiet.ack.at-lastEventAt>=QUIET_MS;},'actual wheel-quiet after the last trusted event');assert.deepEqual(row.quiet.ack.events,[]);
  row.after={};await capture(row.after);assertSingleGridRoom(row.baseline.ui,row.after.ui,'');assertSingleGridViews(row.after.native,records.slice(index*4,index*4+4).map(record=>record.id));assert.deepEqual(row.after.native.pages,row.baseline.native.pages);samePages(row.baseline.pages,row.after.pages);row.baseline.pages.forEach((page,index)=>assert.deepEqual(row.after.pages[index].viewport,page.viewport));
  assert.equal(facts.swipeRequests.length,row.requestsEnd,'Quiet cannot dispatch a delayed adjacent-room switch');assert.equal(row.after.ui.gesture.lastResult.id,row.request.id);assert.equal(row.after.ui.gesture.lastResult.returnedToGrid,true);
  row.stage='complete';row.complete=true;row.completedAt=Date.now();await save();
 }
 proof.after={};observe(proof.after);await fixture.switchDesk(rooms[0]);await frame();
 // Clear only the fixture page's recorded diagnostic events, after preserving
 // every new original row. The unchanged following grid calibration uses find.
 proof.observerReset=await pageJS(records[0],'(()=>{const before=mouse665Wheels.length,at=Date.now();mouse665Wheels.length=0;return{at,before,after:mouse665Wheels.length}})()');proof.observerReset.tabId=records[0].id;
 assert.equal(proof.observerReset.before,proof.cases[0].quiet.ack.count);assert.equal(proof.observerReset.after,0);proof.complete=true;proof.completedAt=Date.now();
}
function observeOpening(){
 globalThis.__mouse665Opening={click:null,frames:[],done:false};
 const handler=event=>{
  if(!event.target.closest?.('#desktops-button'))return;window.removeEventListener('click',handler,true);
  const report=globalThis.__mouse665Opening;report.click={trusted:event.isTrusted,at:performance.now(),timeOrigin:performance.timeOrigin};
  let opened=0;const frame=stamp=>{
   const ui=MouseTest.desktopUI,sample=ui.motion.sample(),panel=document.querySelector('#desktop-tray .desk-burrow-panel'),r=panel.getBoundingClientRect();
   report.frames.push({at:performance.now(),stamp,progress:sample?.progress??null,state:sample?.state||'closed',transform:getComputedStyle(panel).transform,bounds:{x:r.x,y:r.y,width:r.width,height:r.height},overlay:document.body.classList.contains('desktop-overlay-open'),holdsNative:ui.holdsNative});
   if(sample?.state==='open')opened++;if(opened>=2||report.frames.length>=240){report.done=true;return;}requestAnimationFrame(frame);
  };requestAnimationFrame(frame);
 };window.addEventListener('click',handler,true);
}
module.exports=async function gestureSmoke(ctx){
 const {app,win,browser,globalCapture}=ctx,config=ctx.config||JSON.parse(await fs.readFile(process.env.MOUSE_665_OWNER_CONFIG,'utf8'));
 assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(app.getVersion(),'6.0.65');assert.equal(app.isPackaged,true);assert.equal(process.env.CI,'true');assert.equal(config.schema,1);assert.equal(config.fixtureOnly,true);assert.ok(path.isAbsolute(config.output)&&path.isAbsolute(config.profile));assert.equal(path.resolve(process.env.MOUSE_TEST_PROFILE),path.resolve(config.profile));
 for(const key of ['source','execution','package','installed'])assert.ok(config[key]&&typeof config[key]==='object');
  const native=ctx.nativeInput||require('./mouse-665-windows-input.cjs').createWindowsInput65(),previousCwd=process.cwd(),facts={schema:1,version:app.getVersion(),mode:'write',fixtureOnly:true,actualInstalled:true,physicalUserDeviceVerified:false,platform:process.platform,arch:process.arch,pid:process.pid,profile:config.profile,source:config.source,execution:config.execution,package:config.package,installed:config.installed,startedAt:Date.now(),passed:false,nativeInputs:[],captures:[],feedbackEvents:[],swipeRequests:[],pageCaptures:[],phaseSource:'wheel-quiet',physicalReleaseObserved:false,limitations:['User32 posts ordinary wheel deltas without physical contact phases; quiet detection is not finger release','The label follows continuing wheel input and fades1000ms after wheel-quiet','Lock clearing dispatches the Electron lock-screen notification; it does not lock the CI desktop']};
 const save=()=>fs.writeFile(path.join(config.output,'mouse665-gestures.json'),JSON.stringify(facts,null,2)+'\n',{mode:0o600});let fixture,server,failure,cleaned=false;const restore=[],records=[];
  const send=win.webContents.send;win.webContents.send=function(channel,...args){if(channel===EVENT){const {preview,...packet}=args[0];facts.feedbackEvents.push({at:Date.now(),packet,hasCachedPreview:!!preview});}if(channel===SWIPE_EVENT)facts.swipeRequests.push({at:Date.now(),packet:structuredClone(args[0])});return send.call(this,channel,...args);};restore.push(()=>{win.webContents.send=send;});
 try{
  await fs.mkdir(config.output,{recursive:true});process.chdir(config.output);await save();fixture=await createFixture({...ctx,nativeInput:native},'665-gestures',240000);const {js,pageJS,until}=fixture;
  const originals=new Map([...browser.tabs.values()].map(page=>[page.id,{page,wc:page.view.webContents,url:page.view.webContents.getURL(),epoch:page.navigationEpoch||0}]));
  const originalRows=()=>[...originals].map(([id,before])=>{const page=browser.tabs.get(id);assert.equal(page,before.page);assert.equal(page.view.webContents,before.wc);assert.equal(page.view.webContents.getURL(),before.url);assert.equal(page.navigationEpoch||0,before.epoch);return{id,webContentsId:page.view.webContents.id,url:page.view.webContents.getURL(),navigationEpoch:page.navigationEpoch||0};});facts.originalPages=originalRows();
  server=http.createServer((request,response)=>{const match=/^\/page\/(\d+)\/$/.exec(request.url||'');if(!match){response.writeHead(404);response.end();return;}response.setHeader('Content-Type','text/html; charset=utf-8');response.setHeader('Cache-Control','no-store');response.end(pageHTML(Number(match[1])).replace('</body>','<div id="gesture-pad" style="position:fixed;right:14px;top:180px;width:160px;height:70px;background:#d9e8df">Owned scroll target</div><script>window.mouse665Wheels=[];addEventListener("wheel",e=>{mouse665Wheels.push({at:Date.now(),trusted:e.isTrusted,deltaX:e.deltaX,deltaY:e.deltaY,deltaMode:e.deltaMode,target:e.target.id});});</script></body>'));});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));facts.fixtureOrigin='http://127.0.0.1:'+server.address().port;const rooms=[];
  for(let room=0;room<2;room++){
   await js("MouseTest.switchDesktop('',true)");await until(()=>js('!MouseTest.model.switching'),'owned gesture room');const id=fixture.bank.active;assert.ok(!rooms.includes(id));rooms.push(id);assert.equal((await js('MouseTest.model.state.tabs')).length,0);
   await js(`MouseNative.desktops('rename',{id:${JSON.stringify(id)},name:${JSON.stringify(room?'65 Видео':'65 Работа')}})`);
   const group=[];for(let n=1;n<=4;n++){const index=room*4+n,record=await fixture.open(facts.fixtureOrigin+'/page/'+index+'/',index);records.push(record);group.push(record);}await fixture.setLayout(group);await js('MouseNative.desktops("previews",{preferences:MouseTest.prefs()})');
  }
  assert.equal(fixture.bank.items.findIndex(row=>row.id===rooms[1])-fixture.bank.items.findIndex(row=>row.id===rooms[0]),1);facts.rooms=rooms;
  await fixture.switchDesk(rooms[0]);await fixture.frame();await js('MouseTest.setTheme("light")');
  const identities=()=>Promise.all(records.map(async record=>({...await fixture.identity(record),viewport:await pageJS(record,'({width:innerWidth,height:innerHeight})')})));
  const retain=(before,after)=>{assert.equal(after.length,before.length);before.forEach((row,index)=>{fixture.assertIdentity(row,after[index]);assert.deepEqual(after[index].viewport,row.viewport);});};
  const nativeState=()=>({content:win.getContentBounds(),shellLast:win.contentView.children.at(-1)===win.mouseShellView,shellVisible:win.mouseShellView.getVisible(),pages:records.map(fixture.nativeState),order:win.contentView.children.map(view=>view===win.mouseShellView?'shell':records.find(record=>(record.page.clipView||record.page.view)===view)?.id||'other')});
  const snapshot=async()=>({native:nativeState(),pages:await identities(),ui:await js(`(${readUI.toString()})()`)});
  facts.initialPages=await identities();
  for(const page of browser.tabs.values()){const wc=page.view.webContents,original=wc.capturePage;wc.capturePage=function(...args){facts.pageCaptures.push({tabId:page.id,webContentsId:wc.id,at:Date.now()});return original.apply(this,args);};restore.push(()=>{if(!wc.isDestroyed())wc.capturePage=original;});}
  async function focus(record){win.show();win.focus();const wc=record?.page.view.webContents||win.webContents;wc.focus();await until(()=>win.isFocused()&&wc.isFocused(),'actual focused wheel owner');}
  async function target(selector,record){const evaluate=record?source=>pageJS(record,source):js;let hit;await until(async()=>{hit=await evaluate(`(${nativeHitTarget.toString()})(document.querySelector(${JSON.stringify(selector)}),{})`);return hit.ready;},'actual scroll hit '+selector);const contentBounds=win.getContentBounds(),viewOffset=record?fixture.nativeState(record).actualBounds:{x:0,y:0},zoom=record?record.page.view.webContents.getZoomFactor():win.webContents.getZoomFactor(),clientPoint={x:hit.x,y:hit.y};return{selector,tabId:record?.id||null,webContentsId:(record?.page.view.webContents||win.webContents).id,contentBounds,viewOffset,zoom,clientPoint,point:{x:Math.round(contentBounds.x+viewOffset.x+hit.x*zoom),y:Math.round(contentBounds.y+viewOffset.y+hit.y*zoom)}};}
  async function scroll(where,dx,dy){
   const row={action:'wheel',source:'User32',pid:process.pid,...where,deltaX:dx,deltaY:dy,phaseSource:'none',physical:false,at:Date.now(),posted:false};facts.nativeInputs.push(row);
   row.nativeReceipt=native.testWheel(win,where.point.x,where.point.y,dx,dy);row.posted=row.nativeReceipt.sent===1;assert.equal(row.posted,true);row.observedAt=Date.now();return row;
  }
  async function click(selector){await focus();const where=await target(selector);await js(`(${installInputProbe.toString()})();__mouse633Input.begin(${JSON.stringify(selector)})`);const row={action:'click',source:'User32',pid:process.pid,...where,at:Date.now(),posted:false};facts.nativeInputs.push(row);row.posted=native.testClick(where.point.x,where.point.y);assert.equal(row.posted,true);await until(async()=>{row.events=await js('__mouse633Input.read()');return row.events.some(event=>event.type==='click'&&event.trusted&&event.matches);},'trusted native click '+selector);row.observedAt=Date.now();return row;}
  async function capture(name,selectors){
   const startedAt=Date.now();
   const contentBounds=win.getContentBounds(),display=screen.getDisplayMatching(win.getBounds()),parkPoint={x:Math.round(contentBounds.x+contentBounds.width*.12),y:contentBounds.y+150},parking={point:parkPoint,result:native.testPointer(parkPoint.x,parkPoint.y)};assert.equal(parking.result.warpResult,0);assert.equal(parking.result.postAccess,true);await fixture.frame();parking.actual=screen.getCursorScreenPoint();const regions=await js(`(${JSON.stringify(selectors)}).map(selector=>{const r=document.querySelector(selector).getBoundingClientRect(),inset=selector==='#desktop-gesture-peek'?16:0,x=Math.max(0,r.x+Math.min(inset,2)),y=Math.max(0,r.y+inset);return{label:selector,bounds:{x,y,width:Math.min(innerWidth,r.right)-x,height:Math.min(innerHeight,r.bottom-inset)-y}}})`),theme=await js(`(${themeProbeFor(name).toString()})()`),background={...theme,...cornerBackground(theme.css)},begin=performance.now(),attempts=[];let last;
   for await(const sequence of captureAttempts(begin)){
    const reference=await bounded(staticShellReadback(win.webContents,{windowCapture:{win,regions:[...regions,{label:'current theme',bounds:background.bounds}]}}),3500,'owned Windows live overlay shell readback'),owned=await require('./mouse-665-windows-window-capture.cjs').captureOwnClient(win,globalCapture),frame={kind:'screen',backend:'desktopCapturer',base:'data:image/png;base64,'+owned.displayPng.toString('base64')};assert.deepEqual(owned.window.contentBounds,contentBounds);
    const full=Buffer.from(frame.base.slice(frame.base.indexOf(',')+1),'base64'),screenPixelSize={width:full.readUInt32BE(16),height:full.readUInt32BE(20)},geometry=screenCropGeometry(display.bounds,contentBounds,screenPixelSize),image=nativeImage.createFromBuffer(full).crop(geometry.cropPixels),png=image.toPNG({scaleFactor:1}),pixelSize={width:png.readUInt32BE(16),height:png.readUInt32BE(20)},match=frameMatchFor(name)({reference,candidate:{...pixelSize,data:image.toBitmap({scaleFactor:1})},viewport:{width:contentBounds.width,height:contentBounds.height},mapping:geometry.mapping,regions,background});
    const capturedAt=Date.now();attempts.push({sequence,elapsedMs:performance.now()-begin,accepted:match.accepted,match});last={full,png,reference,screenPixelSize,pixelSize,...geometry,match,backend:frame.backend,window:owned.window,capturedAt};if(match.accepted)break;
   }
   const filename='mouse665-gestures-'+name+'.png',displayFilename=filename.replace('.png','-display.png'),referenceFilename=filename.replace('.png','-shell.png');await fs.writeFile(filename,last.png);await fs.writeFile(displayFilename,last.full);await fs.writeFile(referenceFilename,last.reference.png);
   const row={filename,sha256:sha256(last.png),displayFilename,displaySha256:sha256(last.full),source:'globalCapture.acquire(display)',kind:'screen',pid:process.pid,startedAt,capturedAt:last.capturedAt,backend:last.backend,contentBounds,display:{id:display.id,bounds:display.bounds,scaleFactor:display.scaleFactor},screenPixelSize:last.screenPixelSize,pixelSize:last.pixelSize,cropPixels:last.cropPixels,mapping:last.mapping,attempts,parking,window:last.window,shell:{filename:referenceFilename,sha256:sha256(last.reference.png),source:last.reference.source,window:last.reference.window,regions,background,match:last.match}};facts.captures.push(row);await save();assert.equal(last.match.accepted,true);return filename;
  }
   await singleGridProof({facts,fixture,win,browser,records,rooms,focus,target,scroll,save});
   const gesture=facts.pageGesture={before:await snapshot(),captureCountBefore:facts.pageCaptures.length,phaseSource:'wheel-quiet',physicalReleaseObserved:false};assert.deepEqual(gesture.before.native.pages.filter(row=>row.visible&&row.parentVisible&&row.cachedVisible&&row.attached).map(row=>row.tabId),records.slice(0,4).map(row=>row.id));
  await focus(records[0]);const where=await target('#gesture-pad',records[0]);gesture.calibrationInput=await scroll(where,2,0);let calibration;
  await until(async()=>{calibration=(await pageJS(records[0],'mouse665Wheels')).find(row=>row.trusted&&row.deltaX);return calibration;},'actual trusted User32 wheel calibration');gesture.calibration=calibration;
  const scale=calibration.deltaMode===1?16:calibration.deltaMode===2?Math.max(120,Math.min(800,await pageJS(records[0],'innerHeight'))):1,sign=Math.sign(calibration.deltaX),units=Math.max(1,Math.ceil(12/(Math.abs(calibration.deltaX)*scale/2)));assert.ok(sign&&units<=1200);
  // A new fixture sequence begins only after the calibration wheel has gone
  // quiet. It retains the same live pages and invokes no synthetic UI event.
  await until(()=>js('!MouseTest.desktopUI.gesture.diagnostics().feedback?.held'),'calibration wheel finishes');
  gesture.small=await scroll(where,sign*units,0);await until(()=>js('MouseTest.desktopUI.gesture.diagnostics().feedback?.held'),'room label before threshold');gesture.first=await snapshot();assert.equal(gesture.first.ui.desktop,rooms[0]);assert.equal(gesture.first.ui.feedback.packet.physical,false);assert.equal(gesture.first.ui.feedback.packet.native,null);
  gesture.cadence=[];let streaming=true,streamError=null;const streamStart=Date.now();
  const stream=(async()=>{try{while(streaming){assert.ok(Date.now()-streamStart<20000,'Owned wheel stream remains bounded');gesture.cadence.push(await scroll(where,sign*units,0));await sleep(80);}}catch(error){streamError=error;}})();
  try{
   await sleep(2400);assert.equal(streamError,null);gesture.continuing=await snapshot();assert.equal(gesture.continuing.ui.feedback.held,true);assert.equal(gesture.continuing.ui.hud.opacity,1);assert.equal(gesture.continuing.ui.feedback.packet.physical,false);assert.equal(gesture.continuing.ui.feedback.packet.native,null);assert.equal(gesture.continuing.ui.peek.hidden,false);assert.equal(gesture.continuing.native.shellLast,true);retain(gesture.before.pages,gesture.continuing.pages);
   await until(()=>js(`!MouseTest.model.switching&&MouseTest.model.desktopId===${JSON.stringify(rooms[1])}`),'ordinary wheel selects one adjacent room');
   gesture.selected=await snapshot();assert.equal(gesture.selected.ui.feedback.packet.current,rooms[1]);assert.equal(gesture.selected.ui.feedback.packet.physical,false);assert.equal(facts.pageCaptures.length,gesture.captureCountBefore,'The wheel feedback path reuses cached RAM frames');
   assert.equal(gesture.selected.ui.peek.images.length,4);assert.ok(gesture.selected.ui.peek.images.every(row=>row.complete&&row.width>0&&row.height>0&&row.fit==='contain'));
   const peekSources=await js('[...document.querySelectorAll("#desktop-gesture-peek .desk-page-image")].map(image=>image.getAttribute("src"))');gesture.cached=[];
   for(let index=0;index<peekSources.length;index++){
    const image=gesture.selected.ui.peek.images[index],src=peekSources[index],entry=[...(ctx.desktopService||browser.mouseDesktops).previews.cache.entries()].find(([,value])=>value.src===src);assert.ok(entry&&entry[1].desk===rooms[1]);const [tabId,cached]=entry;assert.ok(cached.capturedAt<gesture.before.ui.at);const record=records.find(row=>row.id===tabId);assert.ok(record);const bytes=Buffer.from(src.split(',')[1],'base64'),filename='mouse665-gestures-peek-'+index+'.jpg';await fs.writeFile(filename,bytes);gesture.cached.push({filename,sha256:sha256(bytes),width:image.width,height:image.height,tabId,webContentsId:record.page.view.webContents.id,desk:cached.desk,url:cached.url,navigationEpoch:cached.epoch,capturedAt:cached.capturedAt});
   }
   gesture.capture=await capture('wheel-label',['#desktop-gesture-status','#desktop-gesture-peek']);
  }finally{streaming=false;await stream;}
  if(streamError)throw streamError;assert.ok(gesture.cadence.length>=20);gesture.streamStoppedAt=Date.now();
  await until(()=>js('MouseTest.desktopUI.gesture.diagnostics().feedback?.state==="released"'),'wheel quiet releases the indicator');gesture.released=await snapshot();assert.equal(gesture.released.ui.held,false);assert.equal(gesture.released.ui.feedback.packet.reason,'wheel-quiet');assert.equal(gesture.released.ui.feedback.packet.physical,false);assert.equal(gesture.released.ui.feedback.packet.native,null);
  const releasedAt=gesture.released.ui.feedback.packet.releasedAt,lastInputAt=gesture.released.ui.feedback.packet.lastInputAt;assert.ok(releasedAt-lastInputAt>=280&&releasedAt-lastInputAt<=400);
  await sleep(Math.max(0,releasedAt+700-Date.now()));gesture.at700=await js(`(${readUI.toString()})()`);assert.equal(gesture.at700.hud.hidden,false);assert.equal(gesture.at700.feedback.packet.releasedAt,releasedAt);assert.equal(fixture.bank.active,rooms[1]);
  await until(()=>js('document.querySelector("#desktop-gesture-status").hidden'),'one-second fade after wheel quiet');gesture.after=await snapshot();const hidden=gesture.after.ui.feedback.events.findLast(row=>row.state==='hidden');assert.ok(hidden.at-releasedAt>=1000&&hidden.at-releasedAt<=1200);retain(gesture.before.pages,gesture.after.pages);await save();
  await fixture.switchDesk(rooms[0]);await fixture.frame();const nora=facts.nora={before:await snapshot(),captureCountBefore:facts.pageCaptures.length};await js(`(${observeOpening.toString()})()`);nora.click=await click('#desktops-button');
  await until(()=>win.contentView.children.at(-1)===win.mouseShellView,'live shell compositor ACK');nora.nativeDuring=nativeState();await until(()=>js('__mouse665Opening.done&&!MouseTest.desktopUI.isPreparing'),'unchanged Nora animation completes');nora.opened=await snapshot();nora.trace=await js('__mouse665Opening');assert.equal(nora.trace.click.trusted,true);
  const first=nora.trace.frames.find(row=>row.progress>0&&row.progress<1),complete=nora.opened.ui.nora.diagnostics.events.findLast(row=>row.event==='complete'&&row.to===1);assert.ok(first&&complete);nora.firstMovingDelayMs=first.at-nora.trace.click.at;assert.ok(nora.firstMovingDelayMs>=0&&nora.firstMovingDelayMs<=150,'The first moving frame must start within150ms of the actual click');assert.ok(nora.trace.frames.filter(row=>row.progress>0&&row.progress<1).length>=3);assert.equal(first.overlay,true);assert.equal(first.holdsNative,false);
  assert.equal(nora.opened.ui.nora.presentation,'live-overlay');assert.equal(nora.opened.ui.nora.usesLivePages,true);assert.equal(nora.opened.ui.nora.holdsNative,false);assert.deepEqual(nora.opened.native.pages,nora.before.native.pages);assert.equal(nora.opened.native.shellLast,true);retain(nora.before.pages,nora.opened.pages);
  nora.captureCalls=facts.pageCaptures.slice(nora.captureCountBefore);assert.ok(nora.captureCalls.every(row=>row.at>=nora.trace.click.timeOrigin+complete.performanceNow-2),'Only post-animation thumbnails may capture live pages');nora.capture=await capture('nora',['#desktop-tray .desktop-list']);nora.close=await click('#desks-close');await until(()=>js('!MouseTest.desktopUI.isOpen&&!document.querySelector("#desktop-tray").open'),'Nora closed');await fixture.frame();nora.after=await snapshot();assert.deepEqual(nora.after.native,nora.before.native);retain(nora.before.pages,nora.after.pages);
  const wheel=facts.noraWheel={before:await snapshot()};wheel.open=await click('#desktops-button');await until(()=>js('MouseTest.desktopUI.isOpen&&!MouseTest.desktopUI.isPreparing'),'live Nora for ordinary wheel');await js('window.__mouse665ShellWheels=[];window.__mouse665ShellWheelListener=e=>__mouse665ShellWheels.push({trusted:e.isTrusted,deltaY:e.deltaY,deltaMode:e.deltaMode,at:Date.now()});addEventListener("wheel",__mouse665ShellWheelListener)');const list=await target('#desktop-tray .desktop-list');wheel.calibrationInput=await scroll(list,0,2);let observed;await until(async()=>{observed=(await js('__mouse665ShellWheels')).find(row=>row.trusted&&row.deltaY);return observed;},'trusted Nora wheel');wheel.calibration=observed;
  const shellScale=observed.deltaMode===1?16:observed.deltaMode===2?Math.max(48,await js('document.querySelector("#desktop-tray .desk-content").clientWidth')):1,verticalUnits=Math.max(1,Math.ceil(80/(Math.abs(observed.deltaY)*shellScale/2)));assert.ok(verticalUnits<=1200);wheel.input=await scroll(list,0,Math.sign(observed.deltaY)*verticalUnits);await until(()=>js(`MouseTest.desktopUI.isOpen&&!MouseTest.model.switching&&MouseTest.model.desktopId===${JSON.stringify(rooms[1])}`),'wheel selects adjacent room with Nora open');wheel.after=await snapshot();wheel.events=await js('__mouse665ShellWheels');wheel.slide=await js('MouseDesktopSlide.last');assert.equal(wheel.slide.strategy,'live');assert.equal(wheel.slide.snapshotCaptures,0);retain(wheel.before.pages,wheel.after.pages);wheel.capture=await capture('nora-wheel',['#desktop-tray .desktop-list']);wheel.close=await click('#desks-close');await until(()=>js('!document.querySelector("#desktop-tray").open'),'wheel Nora closes');
  // Production lock listeners are exercised, without locking the CI desktop.
  await fixture.switchDesk(rooms[0]);await focus(records[0]);const clearPoint=await target('#gesture-pad',records[0]);await scroll(clearPoint,sign*units,0);await until(()=>js('MouseTest.desktopUI.gesture.diagnostics().feedback?.held'),'lock-clear held label');facts.lock={before:await snapshot(),source:'Electron powerMonitor lock-screen notification dispatch'};powerMonitor.emit('lock-screen');await until(()=>js('document.querySelector("#desktop-gesture-status").hidden&&!document.querySelector("#desktop-tray").open'),'lock clears cached pixels and label');facts.lock.after=await snapshot();powerMonitor.emit('unlock-screen');
  assert.ok(ctx.privateMode);await click('#desktops-button');await until(()=>js('MouseTest.desktopUI.isOpen&&!MouseTest.desktopUI.isPreparing'),'Nora before private context');facts.privacy={before:await snapshot()};await js('MouseTest.save()');await ctx.privateMode.toggle();await until(()=>js('globalThis.MouseTest?.model.privateMode===true&&document.documentElement.dataset.mouseReady==="true"'),'actual private renderer');facts.privacy.private=await js(`(${readUI.toString()})()`);assert.equal(facts.privacy.private.hud.hidden,true);assert.equal(facts.privacy.private.nora.open,false);await ctx.privateMode.toggle();await until(()=>js('globalThis.MouseTest?.model.privateMode===false&&document.documentElement.dataset.mouseReady==="true"'),'normal renderer restored');await fixture.frame();facts.privacy.after=await snapshot();retain(facts.initialPages,facts.privacy.after.pages);assert.equal(facts.privacy.after.ui.hud.hidden,true);assert.equal(facts.privacy.after.ui.nora.open,false);
  for(const release of restore.splice(0).reverse())release();facts.cleanup=await fixture.cleanup();cleaned=true;facts.originalPagesAfter=originalRows();assert.deepEqual(facts.originalPagesAfter,facts.originalPages);facts.passed=true;facts.completedAt=Date.now();await save();console.log('MOUSE_665_GESTURES_PASS');
 }catch(error){failure=error;facts.error={message:error.message,stack:error.stack};await save().catch(()=>{});}
 finally{for(const release of restore.splice(0).reverse())release();if(ctx.privateMode?.current)try{await ctx.privateMode.toggle();}catch{}if(fixture&&!cleaned)try{facts.cleanup=await fixture.cleanup();}catch(error){facts.cleanupError=error.message;}if(server)await closeFixtureServer(server);await save().catch(()=>{});process.chdir(previousCwd);}
 if(failure)throw failure;if(!ctx.embedded)app.exit(0);return facts;
};
module.exports.readUI=readUI;
module.exports.observeOpening=observeOpening;
module.exports.themeProbeFor=themeProbeFor;
module.exports.frameMatchFor=frameMatchFor;
module.exports.singleGrid={observeSingleGridNative,assertSingleGridNative,singleGridNativeState,assertSingleGridRoom,assertSingleGridViews,assertSingleGridRequest,assertSingleGridInputStage,singleGridProof};
