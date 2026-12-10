'use strict';
// Installed65 macOS proof: real Quartz wheel phases observed by AppKit and
// trusted Chromium events. Physical hardware and an actual OS lock are separate.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {screen,nativeImage,powerMonitor}=require('electron');
const {createFixture,pageHTML,bounded,sleep,sha256,closeFixtureServer,captureAttempts}=require('./mouse-631-smoke-helpers.cjs');
const {screenCropGeometry,cornerBackground}=require('./mouse-628-ui-smoke.cjs');
const {staticShellReadback,staticThemeProbe,nativeStaticFrameMatch}=require('./mouse-smoke-frames.cjs');
const {nativeHitTarget}=require('./mouse-smoke-hit-target.cjs');
const {installInputProbe}=require('./mouse-633-smoke-helpers.cjs');
const {EVENT}=require('./mouse-gesture-feedback.cjs');
const {EVENT:SWIPE_EVENT}=require('./mouse-gesture.cjs');
const {QUIET_MS,HORIZONTAL_THRESHOLD,CONTROL_THRESHOLD}=require('./mouse/desktop-wheel.js');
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
const themeProbeFor=name=>name==='held'?staticThemeProbe:noraThemeProbe;
const frameMatchFor=name=>name==='held'?nativeStaticFrameMatch:nativeNoraFrameMatch;
function installNoraWheelObserver(scope=globalThis){
 scope.__mouse665NoraWheelObserver?.stop();
 const events=scope.__mouse665ShellWheels=[],limit=64,startedAt=Date.now();let active=true,total=0,dropped=0,stoppedAt=null;
 const listener=event=>{if(!active)return;total++;if(events.length<limit)events.push({trusted:event.isTrusted,deltaY:event.deltaY,at:Date.now()});else dropped++;};
 const read=()=>({schema:1,capture:true,passive:true,limit,active,total,dropped,startedAt,stoppedAt,events:events.map(row=>({...row}))});
 const stop=()=>{if(active){scope.removeEventListener('wheel',listener,true);active=false;stoppedAt=Date.now();}return read();};
 // Nora's accepted picker wheel stops bubbling at .desk-content. Observe the
 // original event before that handler, without changing its default action.
 scope.addEventListener('wheel',listener,{capture:true,passive:true});
 scope.__mouse665NoraWheelObserver={read,stop};return read();
}
async function withNoraWheelObservation({js,receipt},run){
 try{receipt.observation=await js(`(${installNoraWheelObserver.toString()})()`);return await run();}
 finally{try{const value=await js('globalThis.__mouse665NoraWheelObserver?.stop()||null');receipt.observation=value;if(value)receipt.events=value.events;}catch(error){receipt.observationError=String(error?.message||error).slice(0,512);}}
}
function readShellClock(webContentsId){
 const performanceBefore=performance.now(),wallAt=Date.now(),performanceAfter=performance.now(),timeOrigin=performance.timeOrigin;
 return{webContentsId,identity:'shell:'+webContentsId,timeOrigin,clock:{wallAt,performanceBefore,performanceAfter,timeOrigin},private:globalThis.MouseTest?.model.privateMode===true,ready:document.documentElement.dataset.mouseReady==='true'};
}
async function transitionPrivacyDocument({privateMode,js,until,webContents,receipt,expected}){
 assert.equal(typeof expected,'boolean');Object.assign(receipt,{schema:1,expectedPrivate:expected,webContentsId:webContents.id,startedAt:Date.now()});
 await privateMode.toggle();receipt.toggledAt=Date.now();
 await until(()=>js(`globalThis.MouseTest?.model.privateMode===${expected}&&document.documentElement.dataset.mouseReady==="true"`),expected?'actual private renderer':'normal renderer restored');
 receipt.readyAt=Date.now();receipt.owner=await js(`(${readShellClock.toString()})(${webContents.id})`);receipt.completedAt=Date.now();
 assert.equal(receipt.owner.webContentsId,receipt.webContentsId);assert.equal(receipt.owner.private,expected);assert.equal(receipt.owner.ready,true);
}
function readUI(){
 const rect=e=>{if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};},ui=MouseTest.desktopUI,diagnostics=ui.gesture.diagnostics(),feedback=diagnostics.feedback,hud=document.querySelector('#desktop-gesture-status'),peek=document.querySelector('#desktop-gesture-peek'),m=MouseTest.model;
 const performanceBefore=performance.now(),at=Date.now(),performanceNow=performance.now(),timeOrigin=performance.timeOrigin,clock={wallAt:at,performanceBefore,performanceAfter:performanceNow,timeOrigin};
 return{at,performanceNow,timeOrigin,clock,desktop:MouseTest.model.desktopId,private:MouseTest.model.privateMode,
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
 assert.equal(value.held,false);assert.equal(value.hud.hidden,true);assert.equal(value.peek.hidden,true);assert.deepEqual(value.peek.images,[]);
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
 assert.ok(typeof packet.id==='string'&&packet.id);assert.equal(packet.source,'trusted-wheel');assert.equal(packet.surface,row.surface);assert.equal(packet.direction,row.direction);
 assert.equal(packet.from,row.originRoom);assert.equal(packet.to,row.originRoom);assert.equal(packet.returnToGrid,true);assert.equal(packet.classicTabId,row.classicTabId);assert.equal(packet.tabId,row.surface==='page'?row.classicTabId:'');
 assert.equal(packet.gesture.direction,row.direction);assert.equal(packet.gesture.axis,row.axis);assert.ok(packet.gesture.count>=(row.axis==='x'?2:1)&&packet.gesture.distance>=(row.axis==='x'?HORIZONTAL_THRESHOLD:CONTROL_THRESHOLD));
 return packet;
}
function assertSingleGridInputStage(row,post,stage){
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),classic=same(post.preInput.native.pages,row.before.native.pages),grid=same(post.preInput.native.pages,row.baseline.native.pages);
 assert.ok(classic||grid,'Input uses the measured classic or saved-grid layout');assert.ok(stage.posts!==0||classic,'The first tested input starts in one actual native view');assert.ok(!stage.grid||grid,'A returned native grid cannot become classic again in this stream');
 stage.grid=stage.grid||grid;stage.posts++;
}
function assertSingleGridPhase(action,first){
 const before=action.nativeBefore,after=action.nativeAfter;
 assert.equal(action.source,'CGEvent');assert.equal(action.posted,true);assert.equal(after.attached,true);
 assert.equal(after.phase,action.phase);assert.equal(after.momentum,action.momentum);assert.equal(after.held,['began','changed'].includes(action.phase));
 assert.ok(Number.isSafeInteger(after.serial)&&after.serial>before.serial);assert.ok(Number.isSafeInteger(after.gesture)&&after.gesture>0);
 if(action.phase==='began')assert.equal(after.gesture,before.gesture+1,'A distinct actual AppKit began starts this gesture');
 if(first){assert.equal(after.gesture,first.nativeAfter.gesture,'Held and momentum posts retain the same AppKit gesture');assert.equal(after.windowNumber,first.nativeAfter.windowNumber);}
}
function assertMomentumHandoff(end,began){
 assert.equal(end.phase,'ended');assert.equal(end.momentum,'none');assert.equal(end.posted,true);
 assert.equal(began.phase,'none');assert.equal(began.momentum,'began');assert.equal(began.posted,true);
 assert.deepEqual(began.nativeBefore,end.nativeAfter,'Momentum continues the actual recorded physical end');
 const before=end.nativeAfter,after=began.nativeAfter;
 assert.equal(before.attached,true);assert.equal(before.phase,'ended');assert.equal(before.momentum,'none');assert.equal(before.held,false);
 assert.equal(after.attached,true);assert.equal(after.phase,'none');assert.equal(after.momentum,'began');assert.equal(after.held,false);assert.equal(after.serial,before.serial+1);
 for(const key of ['gesture','windowNumber','releasedAt'])assert.equal(after[key],before[key]);
 // Date.now is integer ms; AppKit's NSDate observation retains fractional ms.
 assert.ok(began.at>=before.at-1&&began.at-before.at<100,'Momentum is posted within the native handoff');
 assert.ok(after.at>before.at&&after.at-before.at<100,'Native momentum begins before Chromium dispatches its 100ms pending end');
 assert.ok(after.timestamp>before.timestamp&&after.timestamp-before.timestamp<.1,'Native event timestamps retain the same prompt momentum handoff');
}
async function singleGridProof({facts,fixture,win,browser,records,rooms,focus,target,scroll,readNativePhase,save}){
 const {js,pageJS,until,frame,bank}=fixture,references=new Map([...browser.tabs].map(([id,page])=>[id,{page,wc:page.view.webContents}]));
 const proof=facts.singleViewReturns={schema:1,scope:{platform:facts.platform,version:facts.version,pid:facts.pid,shellWebContentsId:win.webContents.id},phaseSource:'AppKit-scroll-phases',nativeReleaseObserved:true,physicalUserDeviceVerified:false,holdMs:2400,quietMs:QUIET_MS,before:{},cases:[],complete:false};
 observeSingleGridNative(browser,bank,records,references,proof.before);proof.before.sequence=0;assertSingleGridNative(null,proof.before);let previousNative=proof.before,sequence=0;
 const observe=value=>{observeSingleGridNative(browser,bank,records,references,value);value.sequence=++sequence;assertSingleGridNative(previousNative,value);previousNative=value;return value;};
 const capture=async value=>{
  value.startedAt=Date.now();value.retention={};observe(value.retention);value.native=singleGridNativeState(win,records,bank);value.nativePhase=readNativePhase();value.pages=[];
  await Promise.all(records.map(async(record,index)=>{value.pages[index]={...await fixture.identity(record),viewport:await pageJS(record,'({width:innerWidth,height:innerHeight})')};}));
  value.ui=await js(`(${readUI.toString()})()`);value.completedAt=Date.now();value.retentionAfter={};observe(value.retentionAfter);assert.equal(value.retentionAfter.activeRoom,value.ui.desktop);return value;
 };
 const samePages=(before,after)=>{assert.equal(after.length,8);before.forEach((value,index)=>fixture.assertIdentity(value,after[index]));};
 proof.controlOwner=await js(`(${readShellClock.toString()})(${win.webContents.id})`);
 await js(`window.__mouse665ReturnWheels=[];window.__mouse665ReturnListener=e=>{if(e.target.closest?.('#desktops-button'))__mouse665ReturnWheels.push({at:Date.now(),trusted:e.isTrusted,deltaX:e.deltaX,deltaY:e.deltaY,deltaMode:e.deltaMode,target:'desktops-button'});};addEventListener('wheel',__mouse665ReturnListener)`);
 try{
 for(const inputDirection of ['left','right','up','down']){
  const axis=['up','down'].includes(inputDirection)?'y':'x',surface=axis==='x'?'page':'control',direction=['left','down'].includes(inputDirection)?'left':'right',index=direction==='left'?0:1;
  const originRoom=rooms[index],record=records[index*4],visible=records.slice(index*4,index*4+4).map(record=>record.id),row={inputDirection,axis,surface,direction,originRoom,adjacentRoom:rooms[1-index],classicTabId:record.id,startedAt:Date.now(),stage:'prepare',calibration:{},baseline:{},entry:{},before:{},posts:[],requestsStart:facts.swipeRequests.length,complete:false};proof.cases.push(row);
  await fixture.switchDesk(originRoom);await frame();await focus(surface==='page'?record:undefined);
  const evaluate=surface==='page'?source=>pageJS(record,source):js,eventArray=surface==='page'?'mouse665Wheels':'__mouse665ReturnWheels',owner=surface==='page'?{id:record.id,webContentsId:record.page.view.webContents.id}: {...proof.controlOwner,id:null},selector=surface==='page'?'#gesture-pad':'#desktops-button',eventTarget=surface==='page'?'gesture-pad':'desktops-button';
  const eventRead=async start=>({...await evaluate(`({at:Date.now(),identity:${surface==='page'?'mouse631.identity':JSON.stringify(owner.identity)},timeOrigin:performance.timeOrigin,start:${start},count:${eventArray}.length,events:${eventArray}.slice(${start})})`),tabId:owner.id,webContentsId:owner.webContentsId});
  let cursor=await evaluate(eventArray+'.length');row.calibration.beforeCount=cursor;const where=await target(selector,surface==='page'?record:undefined);row.calibration.inputIndex=facts.nativeInputs.length;
  await scroll(where,axis==='x'?2:0,axis==='y'?2:0,'none');await until(async()=>{row.calibration.ack=await eventRead(cursor);return row.calibration.ack.events.length>0;},'trusted single-view wheel calibration');
  const calibration=row.calibration.ack.events;assert.equal(calibration.length,1);assert.equal(calibration[0].trusted,true);assert.equal(calibration[0].target,eventTarget);assert.ok(Number.isFinite(calibration[0][axis==='x'?'deltaX':'deltaY'])&&calibration[0][axis==='x'?'deltaX':'deltaY']!==0);cursor++;
  await until(async()=>{row.calibration.quiet=await js(`(${readUI.toString()})()`);return row.calibration.quiet.at-calibration[0].at>QUIET_MS&&row.calibration.quiet.hud.hidden;},'calibration quiet before actual classic entry');
  const deltaKey=axis==='x'?'deltaX':'deltaY',scale=calibration[0].deltaMode===1?16:calibration[0].deltaMode===2?Math.max(120,Math.min(800,await evaluate('innerHeight'))):1,units=Math.max(1,Math.ceil((axis==='x'?56:32)/(Math.abs(calibration[0][deltaKey])*scale/2))),delta=(direction==='left'?1:-1)*Math.sign(calibration[0][deltaKey])*units;assert.ok(units<=256);
  await js('MouseFlush()');await capture(row.baseline);assertSingleGridRoom(row.baseline.ui,row.baseline.ui,'');assertSingleGridViews(row.baseline.native,visible);
  row.stage='classic-entry';row.entry.requestedAt=Date.now();row.entry.shown=await js(`MouseTest.showClassic(${JSON.stringify(record.id)})`);assert.equal(row.entry.shown,true);
  // Await the shipped context IPC before the first native post. A snapshot of
  // renderer-only classicTabId is not an accepted main-process precondition.
  row.entry.context={startedAt:Date.now()};row.entry.context.accepted=await js('MouseTest.desktopUI.gesture.sync()');row.entry.context.completedAt=Date.now();assert.equal(row.entry.context.accepted,true);
  await until(()=>{row.entry.native=singleGridNativeState(win,records,bank);return row.entry.native.pages.filter(page=>page.visible&&page.parentVisible&&page.cachedVisible&&page.attached).map(page=>page.tabId).join()===record.id;},'one actual native classic view');
  await frame();await focus(surface==='page'?record:undefined);await capture(row.before);assertSingleGridRoom(row.baseline.ui,row.before.ui,record.id);assertSingleGridViews(row.before.native,[record.id]);samePages(row.baseline.pages,row.before.pages);
  row.requestsStart=facts.swipeRequests.length;row.stage='native-stream';const inputStage={posts:0,grid:false};let first=null,lastRecognitionAt=0;
  const post=async(role,phase,momentum='none',zero=false)=>{
   assert.ok(row.posts.length<24&&facts.nativeInputs.length<128,'Additional phased native inputs stay bounded');
   const value={role,index:facts.nativeInputs.length,target:null,ack:null,state:null,retention:{}};row.posts.push(value);observe(value.retention);assert.equal(value.retention.activeRoom,originRoom);
   value.target=await target(selector,surface==='page'?record:undefined);value.preInput={at:Date.now(),native:singleGridNativeState(win,records,bank),retention:{}};observe(value.preInput.retention);assertSingleGridInputStage(row,value,inputStage);
   const selected=value.preInput.native.pages.find(page=>page.tabId===record.id);assert.ok(selected?.visible&&selected.parentVisible&&selected.cachedVisible&&selected.attached);assert.equal(value.target.webContentsId,owner.webContentsId);
   assert.deepEqual(value.target.viewOffset,surface==='page'?selected.actualBounds:{x:0,y:0});assert.deepEqual(value.target.contentBounds,value.preInput.native.content);
   const action=await scroll(value.target,!zero&&axis==='x'?delta:0,!zero&&axis==='y'?delta:0,phase,momentum,role==='end');assertSingleGridPhase(action,first);if(!first){assert.deepEqual(action.nativeBefore,row.before.nativePhase);first=action;}
   // Physical end must hand off promptly to momentum Began. Retain its actual
   // zero-event read and state checks; only terminal momentum-end waits frames.
   if(zero){if(role!=='end')await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');value.ack=await eventRead(cursor);assert.ok(value.ack.events.length<=1);}
   else await until(async()=>{value.ack=await eventRead(cursor);return value.ack.events.length>0;},'actual trusted phased page wheel');
   assert.equal(value.ack.count,cursor+value.ack.events.length);assert.equal(value.ack.identity,surface==='page'?row.before.pages[index*4].identity:owner.identity);assert.equal(value.ack.timeOrigin,surface==='page'?row.before.pages[index*4].timeOrigin:owner.timeOrigin);
   if(!zero)assert.equal(value.ack.events.length,1);
   // WheelEvent may retain -0 on the inactive axis; require numeric zero
   // without rewriting the original event or accepting any cross-axis motion.
   for(const event of value.ack.events){assert.equal(event.trusted,true);assert.equal(event.target,eventTarget);assert.ok(event[axis==='x'?'deltaY':'deltaX']===0,'No cross-axis wheel movement');assert.ok(zero?event[deltaKey]===0:(direction==='left'?1:-1)*event[deltaKey]>0);assert.ok(event.at>=action.at&&event.at<=value.ack.at);}
   if(role==='recognition'){const at=value.ack.events[0].at;if(lastRecognitionAt)assert.ok(at-lastRecognitionAt<=QUIET_MS,'Threshold inputs remain one recognition burst');lastRecognitionAt=at;}
   cursor=value.ack.count;value.state=await js(`(${readUI.toString()})()`);value.native=singleGridNativeState(win,records,bank);value.bankActive=bank.active;value.requestsEnd=facts.swipeRequests.length;
   assert.equal(value.state.desktop,originRoom);assert.equal(value.bankActive,originRoom);assert.ok(['',record.id].includes(value.state.room.classicTabId));assertSingleGridRoom(row.baseline.ui,value.state,value.state.room.classicTabId);
   if(JSON.stringify(value.native.pages)===JSON.stringify(row.baseline.native.pages))inputStage.grid=true;
   if(role!=='recognition'){value.afterReturn=true;assertSingleGridRoom(row.baseline.ui,value.state,'');assertSingleGridViews(value.native,visible);assert.deepEqual(value.native.pages,row.baseline.native.pages);assert.equal(value.requestsEnd,row.requestsStart+1);}
   return value;
  };
  await until(async()=>{
   await post('recognition',row.posts.length?'changed':'began');
   return row.posts.at(-1).state.gesture.lastResult?.returnedToGrid===true&&row.posts.at(-1).state.gesture.lastResult?.id!==row.before.ui.gesture.lastResult?.id&&JSON.stringify(row.posts.at(-1).native.pages)===JSON.stringify(row.baseline.native.pages);
  },'native same-room return to the saved grid');
  row.returned={};await capture(row.returned);row.returned.complete=true;row.request=assertSingleGridRequest(row,facts.swipeRequests.slice(row.requestsStart));assert.equal(row.returned.ui.gesture.lastResult.id,row.request.id);assert.equal(row.returned.ui.gesture.lastResult.completed,false);
  // A real AppKit held phase, including a pause longer than wheel quiet and
  // native freshness, must keep ownership after the classic-to-grid result.
  row.holdStartedAt=Date.now();await sleep(proof.holdMs);row.stationary={};await capture(row.stationary);
  assert.equal(row.stationary.nativePhase.held,true);assert.equal(row.stationary.nativePhase.gesture,first.nativeAfter.gesture);assert.equal(row.stationary.nativePhase.serial,facts.nativeInputs[row.posts.at(-1).index].nativeAfter.serial);
  for(let n=0;n<3;n++)await post('held-tail','changed');
  await post('end','ended','none',true);
  await post('momentum','none','began');
  for(let n=0;n<3;n++){await sleep(350);await post('momentum','none','changed');}
  await post('momentum-end','none','ended',true);row.streamStoppedAt=Date.now();row.requestsEnd=facts.swipeRequests.length;
  assertSingleGridRequest(row,facts.swipeRequests.slice(row.requestsStart,row.requestsEnd));
  row.quiet={};await until(async()=>{row.quiet.ack=await eventRead(cursor);row.quiet.observedAt=Date.now();return row.quiet.ack.at-row.streamStoppedAt>=1100;},'native ended and inertia settle before a distinct grid gesture');assert.deepEqual(row.quiet.ack.events,[]);
  row.after={};await capture(row.after);
  for(const value of [row.returned,row.stationary,row.after]){assertSingleGridRoom(row.baseline.ui,value.ui,'');assertSingleGridViews(value.native,visible);assert.deepEqual(value.native.pages,row.baseline.native.pages);samePages(row.baseline.pages,value.pages);row.baseline.pages.forEach((page,index)=>assert.deepEqual(value.pages[index].viewport,page.viewport));assert.equal(value.ui.gesture.lastResult.id,row.request.id);assert.equal(value.ui.gesture.lastResult.returnedToGrid,true);}
  assert.equal(facts.swipeRequests.length,row.requestsEnd);row.stage='complete';row.complete=true;row.completedAt=Date.now();await save();
 }
 proof.after={};observe(proof.after);await fixture.switchDesk(rooms[0]);await frame();
 // Preserve the new raw events before resetting only this fixture diagnostic
 // array. The unchanged following grid scenario calibrates with Array.find.
 proof.observerReset=await pageJS(records[0],'(()=>{const before=mouse665Wheels.length,at=Date.now();mouse665Wheels.length=0;return{at,before,after:mouse665Wheels.length}})()');proof.observerReset.tabId=records[0].id;
 assert.equal(proof.observerReset.before,proof.cases[0].quiet.ack.count);assert.equal(proof.observerReset.after,0);proof.nextGridRequestIndex=facts.swipeRequests.length;proof.complete=true;proof.completedAt=Date.now();
 }finally{await js("removeEventListener('wheel',__mouse665ReturnListener);delete window.__mouse665ReturnListener;delete window.__mouse665ReturnWheels").catch(()=>{});}
}
function readNoraMotionEnvironment(scope=globalThis){
 const ui=scope.MouseTest.desktopUI,tray=scope.document.querySelector('#desktop-tray'),panel=tray?.querySelector('.desk-burrow-panel'),motion=ui.motion;
 const performanceBefore=scope.performance.now(),at=scope.Date.now(),performanceNow=scope.performance.now(),timeOrigin=scope.performance.timeOrigin,clock={wallAt:at,performanceBefore,performanceAfter:performanceNow,timeOrigin};
 return{at,performanceNow,timeOrigin,clock,reduced:scope.matchMedia('(prefers-reduced-motion: reduce)').matches,animateType:typeof panel?.animate,
  motion:{active:motion.active,goal:motion.goal,progress:motion.progress,settled:motion.isSettled,open:ui.isOpen,preparing:ui.isPreparing,trayOpen:tray?.open,trayHidden:tray?.hidden,current:motion.diagnostics().current}};
}
function assertClosedNoraMotion(value){
 assert.equal(typeof value.reduced,'boolean');assert.equal(value.animateType,'function','Nora animation requires the actual panel.animate API');
 const motion=value.motion,current=motion.current;
 for(const key of ['active','open','preparing','trayOpen'])assert.equal(motion[key],false,'Nora motion baseline '+key);
 for(const key of ['settled','trayHidden'])assert.equal(motion[key],true,'Nora motion baseline '+key);
 assert.equal(motion.goal,0);assert.equal(motion.progress,0);assert.equal(current.goal,0);assert.equal(current.preparing,false);assert.equal(current.phase,'closed');assert.equal(current.movement,null);assert.equal(current.shade,null);
}
function createNoraMotionScope({webContents,js,receipt}){
 const debug=webContents.debugger,read=async()=>({webContentsId:webContents.id,...await js(`(${readNoraMotionEnvironment.toString()})()`)});let owned=false;
 Object.assign(receipt,{schema:1,scope:'nora-opening',method:'Emulation.setEmulatedMedia',feature:{name:'prefers-reduced-motion',value:'no-preference'}});
 return{async begin(){
  receipt.before=await read();assertClosedNoraMotion(receipt.before);receipt.debuggerBefore=debug.isAttached();assert.equal(receipt.debuggerBefore,false,'Nora fixture cannot take an already-owned debugger');
  debug.attach('1.3');owned=true;await debug.sendCommand(receipt.method,{features:[receipt.feature]});receipt.appliedAt=Date.now();
  receipt.scoped=await read();receipt.debuggerScoped=debug.isAttached();assert.equal(receipt.debuggerScoped,true);assertClosedNoraMotion(receipt.scoped);assert.equal(receipt.scoped.reduced,false);
  assert.equal(receipt.scoped.timeOrigin,receipt.before.timeOrigin);assert.equal(receipt.scoped.motion.current.generation,receipt.before.motion.current.generation);
 },async restore(){
  if(!owned)return;owned=false;let failure;
  try{await debug.sendCommand('Emulation.setEmulatedMedia',{media:'',features:[]});receipt.clearedAt=Date.now();}catch(error){failure=error;}
  try{debug.detach();}catch(error){failure??=error;}
  try{receipt.debuggerAfter=debug.isAttached();receipt.restored=await read();assert.equal(receipt.debuggerAfter,false);assert.equal(receipt.restored.timeOrigin,receipt.before.timeOrigin);assert.equal(receipt.restored.reduced,receipt.before.reduced,'Nora fixture restores the inherited motion preference');}catch(error){failure??=error;}
  if(failure){receipt.cleanupError={message:failure.message,stack:failure.stack};throw failure;}
 }};
}
function observeOpening(){
 globalThis.__mouse665Opening={click:null,frames:[],done:false};
 const readClock=()=>{const performanceBefore=performance.now(),wallAt=Date.now(),performanceAfter=performance.now();return{wallAt,performanceBefore,performanceAfter,timeOrigin:performance.timeOrigin};};
 const handler=event=>{
  if(!event.target.closest?.('#desktops-button'))return;window.removeEventListener('click',handler,true);
  const report=globalThis.__mouse665Opening,clock=readClock();report.click={trusted:event.isTrusted,at:clock.performanceBefore,timeOrigin:clock.timeOrigin,clock};
  let opened=0;const frame=stamp=>{
   const ui=MouseTest.desktopUI,sample=ui.motion.sample(),panel=document.querySelector('#desktop-tray .desk-burrow-panel'),r=panel.getBoundingClientRect();
   const clock=readClock();report.frames.push({at:clock.performanceBefore,clock,stamp,progress:sample?.progress??null,state:sample?.state||'closed',transform:getComputedStyle(panel).transform,bounds:{x:r.x,y:r.y,width:r.width,height:r.height},overlay:document.body.classList.contains('desktop-overlay-open'),holdsNative:ui.holdsNative});
   if(sample?.state==='open')opened++;if(opened>=2||report.frames.length>=240){report.done=true;return;}requestAnimationFrame(frame);
  };requestAnimationFrame(frame);
 };window.addEventListener('click',handler,true);
}
module.exports=async function gestureSmoke(ctx){
 const {app,win,browser,globalCapture}=ctx,config=ctx.config||JSON.parse(await fs.readFile(process.env.MOUSE_665_OWNER_CONFIG,'utf8'));
 assert.equal(process.platform,'darwin');assert.equal(app.getVersion(),'6.0.65');assert.equal(app.isPackaged,true);assert.equal(process.env.CI,'true');assert.equal(config.schema,1);assert.equal(config.fixtureOnly,true);assert.ok(path.isAbsolute(config.output)&&path.isAbsolute(config.profile));assert.equal(path.resolve(process.env.MOUSE_TEST_PROFILE),path.resolve(config.profile));
 for(const key of ['source','execution','package','installed'])assert.ok(config[key]&&typeof config[key]==='object');
 const native=ctx.nativeInput||require('./mouse-native-menu.node'),previousCwd=process.cwd(),facts={schema:1,version:app.getVersion(),mode:'write',fixtureOnly:true,actualInstalled:true,physicalUserDeviceVerified:false,platform:process.platform,arch:process.arch,pid:process.pid,profile:config.profile,source:config.source,execution:config.execution,package:config.package,installed:config.installed,startedAt:Date.now(),passed:false,nativeInputs:[],captures:[],feedbackEvents:[],swipeRequests:[],pageCaptures:[],limitations:['Quartz posted trackpad phases; no physical user trackpad was exercised','Lock clearing dispatches the Electron lock-screen notification; it does not lock the CI desktop']};
 let readGridDelivery=null,stopGridDelivery=null,restoreNoraMotion=null;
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
  async function focus(record){app.focus({steal:true});win.show();win.focus();const wc=record?.page.view.webContents||win.webContents;wc.focus();await until(()=>win.isFocused()&&wc.isFocused(),'actual focused wheel owner');}
  async function target(selector,record){const evaluate=record?source=>pageJS(record,source):js;let hit;await until(async()=>{hit=await evaluate(`(${nativeHitTarget.toString()})(document.querySelector(${JSON.stringify(selector)}),{})`);return hit.ready;},'actual scroll hit '+selector);const contentBounds=win.getContentBounds(),viewOffset=record?fixture.nativeState(record).actualBounds:{x:0,y:0},zoom=record?record.page.view.webContents.getZoomFactor():win.webContents.getZoomFactor(),clientPoint={x:hit.x,y:hit.y};return{selector,tabId:record?.id||null,webContentsId:(record?.page.view.webContents||win.webContents).id,contentBounds,viewOffset,zoom,clientPoint,point:{x:Math.round(contentBounds.x+viewOffset.x+hit.x*zoom),y:Math.round(contentBounds.y+viewOffset.y+hit.y*zoom)}};}
  async function scroll(where,dx,dy,phase,momentum='none',deferSave=false){
   const end=momentum==='began'?facts.nativeInputs.at(-1):null;
   assert.ok(!deferSave||momentum==='none'&&dy===0&&(phase==='ended'&&dx===0||phase==='changed'&&Math.abs(dx)===56),'Only the physical end or the two adjacent-room changes defer persistence');
   if(momentum==='began')assert.ok(end,'Momentum Began requires its preceding recorded physical end');
   const row={action:'scroll',source:'CGEvent',pid:process.pid,...where,deltaX:dx,deltaY:dy,phase,momentum,at:Date.now(),nativeBefore:native.wheelState(),posted:false};facts.nativeInputs.push(row);
   if(end){assert.equal(end.phase,'ended');assert.equal(end.momentum,'none');assert.deepEqual(row.nativeBefore,end.nativeAfter);assert.ok(row.at>=end.nativeAfter.at-1&&row.at-end.nativeAfter.at<100,'Post momentum Began before the native handoff expires');}
   row.posted=native.testScroll(where.point.x,where.point.y,dx,dy,phase,momentum);assert.equal(row.posted,true);
   await until(()=>{row.nativeAfter=native.wheelState();return row.nativeAfter.serial>row.nativeBefore.serial;},'AppKit observes actual scroll phase');assert.equal(row.nativeAfter.phase,phase);assert.equal(row.nativeAfter.momentum,momentum);row.observedAt=Date.now();if(end)assertMomentumHandoff(end,row);if(!deferSave)await save();return row;
  }
  async function click(selector){await focus();const where=await target(selector);await js(`(${installInputProbe.toString()})();__mouse633Input.begin(${JSON.stringify(selector)})`);const row={action:'click',source:'CGEvent',pid:process.pid,...where,at:Date.now(),posted:false};facts.nativeInputs.push(row);row.posted=native.testClick(where.point.x,where.point.y);assert.equal(row.posted,true);await until(async()=>{row.events=await js('__mouse633Input.read()');return row.events.some(event=>event.type==='click'&&event.trusted&&event.matches);},'trusted native click '+selector);row.observedAt=Date.now();return row;}
  async function capture(name,selectors){
   const startedAt=Date.now();
   const contentBounds=win.getContentBounds(),display=screen.getDisplayMatching(win.getBounds()),parkPoint={x:Math.round(contentBounds.x+contentBounds.width*.12),y:contentBounds.y+150},parking={point:parkPoint,result:native.testPointer(parkPoint.x,parkPoint.y)};assert.equal(parking.result.warpResult,0);assert.equal(parking.result.postAccess,true);await fixture.frame();parking.actual=screen.getCursorScreenPoint();const regions=await js(`(${JSON.stringify(selectors)}).map(selector=>{const r=document.querySelector(selector).getBoundingClientRect(),inset=selector==='#desktop-gesture-peek'?16:0,x=Math.max(0,r.x+Math.min(inset,2)),y=Math.max(0,r.y+inset);return{label:selector,bounds:{x,y,width:Math.min(innerWidth,r.right)-x,height:Math.min(innerHeight,r.bottom-inset)-y}}})`),theme=await js(`(${themeProbeFor(name).toString()})()`),background={...theme,...cornerBackground(theme.css)},begin=performance.now(),attempts=[];let last;
   for await(const sequence of captureAttempts(begin)){
    const reference=await bounded(staticShellReadback(win.webContents),3500,'live overlay shell readback'),frame=await bounded(globalCapture.acquire(display),4500,'actual live overlay OS pixels');assert.equal(frame.kind,'screen');
    const full=Buffer.from(frame.base.slice(frame.base.indexOf(',')+1),'base64'),screenPixelSize={width:full.readUInt32BE(16),height:full.readUInt32BE(20)},geometry=screenCropGeometry(display.bounds,contentBounds,screenPixelSize),image=nativeImage.createFromBuffer(full).crop(geometry.cropPixels),png=image.toPNG({scaleFactor:1}),pixelSize={width:png.readUInt32BE(16),height:png.readUInt32BE(20)},match=frameMatchFor(name)({reference,candidate:{...pixelSize,data:image.toBitmap({scaleFactor:1})},viewport:{width:contentBounds.width,height:contentBounds.height},mapping:geometry.mapping,regions,background});
    const capturedAt=Date.now();attempts.push({sequence,elapsedMs:performance.now()-begin,accepted:match.accepted,match});last={full,png,reference,screenPixelSize,pixelSize,...geometry,match,backend:frame.backend,capturedAt};if(match.accepted)break;
   }
   const filename='mouse665-gestures-'+name+'.png',displayFilename=filename.replace('.png','-display.png'),referenceFilename=filename.replace('.png','-shell.png');await fs.writeFile(filename,last.png);await fs.writeFile(displayFilename,last.full);await fs.writeFile(referenceFilename,last.reference.png);
   const row={filename,sha256:sha256(last.png),displayFilename,displaySha256:sha256(last.full),source:'globalCapture.acquire(display)',kind:'screen',pid:process.pid,startedAt,capturedAt:last.capturedAt,backend:last.backend,contentBounds,display:{id:display.id,bounds:display.bounds,scaleFactor:display.scaleFactor},screenPixelSize:last.screenPixelSize,pixelSize:last.pixelSize,cropPixels:last.cropPixels,mapping:last.mapping,attempts,parking,shell:{filename:referenceFilename,sha256:sha256(last.reference.png),source:last.reference.source,regions,background,match:last.match}};facts.captures.push(row);await save();assert.equal(last.match.accepted,true);return filename;
  }
  await singleGridProof({facts,fixture,win,browser,records,rooms,focus,target,scroll,readNativePhase:()=>native.wheelState(),save});
  const gesture=facts.pageGesture={before:await snapshot(),captureCountBefore:facts.pageCaptures.length};assert.deepEqual(gesture.before.native.pages.filter(row=>row.visible&&row.parentVisible&&row.cachedVisible&&row.attached).map(row=>row.tabId),records.slice(0,4).map(row=>row.id));
  gesture.delivery={pageId:records[0].id,pageWebContentsId:records[0].page.view.webContents.id,shellWebContentsId:win.webContents.id};
  await js('window.__mouse665GridWheels=[];window.__mouse665GridWheelCount=0;window.__mouse665GridWheelListener=e=>{__mouse665GridWheelCount++;if(__mouse665GridWheels.length<128)__mouse665GridWheels.push({at:Date.now(),trusted:e.isTrusted,deltaX:e.deltaX,deltaY:e.deltaY,deltaMode:e.deltaMode,target:e.target.id});};addEventListener("wheel",__mouse665GridWheelListener,{capture:true,passive:true})');
  stopGridDelivery=()=>js('removeEventListener("wheel",__mouse665GridWheelListener,true);delete window.__mouse665GridWheelListener;delete window.__mouse665GridWheels;delete window.__mouse665GridWheelCount');
  readGridDelivery=async label=>{const value=gesture.delivery[label]={startedAt:Date.now()};[value.page,value.shell]=await Promise.all([pageJS(records[0],'({at:Date.now(),identity:mouse631.identity,timeOrigin:performance.timeOrigin,count:mouse665Wheels.length,events:mouse665Wheels.slice(0,128)})'),js('({at:Date.now(),timeOrigin:performance.timeOrigin,count:__mouse665GridWheelCount,events:__mouse665GridWheels.slice()})')]);value.completedAt=Date.now();};
  await readGridDelivery('before');await focus(records[0]);const where=await target('#gesture-pad',records[0]);gesture.begin=await scroll(where,2,0,'began');let calibration;
  await until(async()=>{calibration=(await pageJS(records[0],'mouse665Wheels')).find(row=>row.trusted&&row.deltaX);return calibration;},'actual trusted wheel calibration');gesture.calibration=calibration;const sign=Math.sign(calibration.deltaX);assert.ok(sign);
  gesture.small=await scroll(where,sign*8,0,'changed');await until(()=>js('MouseTest.desktopUI.gesture.diagnostics().feedback?.held'),'room label before threshold');gesture.first=await snapshot();assert.equal(gesture.first.ui.desktop,rooms[0]);assert.equal(gesture.first.ui.feedback.packet.physical,true);
  await sleep(2400);gesture.stationary=await snapshot();assert.equal(gesture.stationary.ui.feedback.held,true);assert.equal(gesture.stationary.ui.hud.opacity,1);assert.equal(gesture.stationary.ui.peek.hidden,false);assert.equal(gesture.stationary.ui.peek.room,rooms[1]);assert.equal(gesture.stationary.native.shellLast,true);assert.deepEqual(gesture.stationary.native.pages,gesture.before.native.pages);retain(gesture.before.pages,gesture.stationary.pages);assert.equal(facts.pageCaptures.length,gesture.captureCountBefore);
  assert.equal(gesture.stationary.ui.peek.images.length,4);assert.ok(gesture.stationary.ui.peek.images.every(row=>row.complete&&row.width>0&&row.height>0&&row.fit==='contain'));
  const peekSources=await js('[...document.querySelectorAll("#desktop-gesture-peek .desk-page-image")].map(image=>image.getAttribute("src"))');gesture.cached=[];
  for(let index=0;index<peekSources.length;index++){
   const image=gesture.stationary.ui.peek.images[index],src=peekSources[index],entry=[...(ctx.desktopService||browser.mouseDesktops).previews.cache.entries()].find(([,value])=>value.src===src);assert.ok(entry&&entry[1].desk===rooms[1]);const [tabId,cached]=entry;assert.ok(cached.capturedAt<gesture.before.ui.at);const record=records.find(row=>row.id===tabId);assert.ok(record);const bytes=Buffer.from(src.split(',')[1],'base64'),filename='mouse665-gestures-peek-'+index+'.jpg';await fs.writeFile(filename,bytes);gesture.cached.push({filename,sha256:sha256(bytes),width:image.width,height:image.height,tabId,webContentsId:record.page.view.webContents.id,desk:cached.desk,url:cached.url,navigationEpoch:cached.epoch,capturedAt:cached.capturedAt});
  }
  // Keep both original wheel receipts in RAM until the existing room ACK. A
  // full-report stringify/write here can stall the main-process wheel consumer.
  gesture.capture=await capture('held',['#desktop-gesture-status','#desktop-gesture-peek']);gesture.changes=[await scroll(where,sign*56,0,'changed','none',true),await scroll(where,sign*56,0,'changed','none',true)];await until(()=>js(`!MouseTest.model.switching&&MouseTest.model.desktopId===${JSON.stringify(rooms[1])}`),'one adjacent room selected');await save();
  await readGridDelivery('selected');gesture.selected=await snapshot();retain(gesture.before.pages,gesture.selected.pages);gesture.extra=await scroll(where,sign*200,0,'changed');await sleep(100);assert.equal(fixture.bank.active,rooms[1]);gesture.end=await scroll(where,0,0,'ended','none',true);
  gesture.momentum=await scroll(where,sign*80,0,'none','began');
  await until(()=>js('MouseTest.desktopUI.gesture.diagnostics().feedback?.state==="released"'),'physical release reaches indicator');gesture.released=await snapshot();assert.equal(gesture.released.ui.held,false);assert.equal(gesture.released.ui.feedback.packet.native.held,false);const releasedAt=gesture.released.ui.feedback.packet.releasedAt;
  assert.ok(Math.abs(releasedAt-gesture.end.nativeAfter.at)<=1);await sleep(Math.max(0,releasedAt+700-Date.now()));gesture.at700=await js(`(${readUI.toString()})()`);assert.equal(gesture.at700.hud.hidden,false);assert.equal(gesture.at700.feedback.packet.releasedAt,releasedAt);assert.equal(fixture.bank.active,rooms[1]);await scroll(where,0,0,'none','ended');
  await until(()=>js('document.querySelector("#desktop-gesture-status").hidden'),'fade after native end');gesture.after=await snapshot();const hidden=gesture.after.ui.feedback.events.findLast(row=>row.state==='hidden');assert.ok(hidden.at-releasedAt>=1000&&hidden.at-releasedAt<=1200);retain(gesture.before.pages,gesture.after.pages);const next=facts.swipeRequests[facts.singleViewReturns.nextGridRequestIndex];assert.equal(next.packet.from,rooms[0]);assert.equal(next.packet.to,rooms[1]);assert.equal(next.packet.returnToGrid,undefined);assert.equal(gesture.after.ui.gesture.lastResult.id,next.packet.id);assert.equal(gesture.after.ui.gesture.lastResult.completed,true);assert.ok(gesture.begin.nativeAfter.gesture>facts.nativeInputs[facts.singleViewReturns.cases.at(-1).posts.at(-1).index].nativeAfter.gesture);await save();
  await readGridDelivery('after');await stopGridDelivery();readGridDelivery=stopGridDelivery=null;
  await fixture.switchDesk(rooms[0]);await fixture.frame();const nora=facts.nora={before:await snapshot(),captureCountBefore:facts.pageCaptures.length,motionMedia:{}};
  // This case measures normal motion. Scope the inherited preference exactly
  // as the retained630 fixture does, without changing the product's policy.
  const motionScope=createNoraMotionScope({webContents:win.webContents,js,receipt:nora.motionMedia});restoreNoraMotion=()=>motionScope.restore();await motionScope.begin();
  await js(`(${observeOpening.toString()})()`);nora.click=await click('#desktops-button');
  await until(()=>win.contentView.children.at(-1)===win.mouseShellView,'live shell compositor ACK');nora.nativeDuring=nativeState();await until(()=>js('__mouse665Opening.done&&!MouseTest.desktopUI.isPreparing'),'unchanged Nora animation completes');nora.opened=await snapshot();nora.trace=await js('__mouse665Opening');assert.equal(nora.trace.click.trusted,true);
  const first=nora.trace.frames.find(row=>row.progress>0&&row.progress<1),complete=nora.opened.ui.nora.diagnostics.events.findLast(row=>row.event==='complete'&&row.to===1);assert.ok(first&&complete);nora.firstMovingDelayMs=first.at-nora.trace.click.at;assert.ok(nora.firstMovingDelayMs>=0&&nora.firstMovingDelayMs<=150,'The first moving frame must start within150ms of the actual click');assert.ok(nora.trace.frames.filter(row=>row.progress>0&&row.progress<1).length>=3);assert.equal(first.overlay,true);assert.equal(first.holdsNative,false);
  assert.equal(nora.opened.ui.nora.presentation,'live-overlay');assert.equal(nora.opened.ui.nora.usesLivePages,true);assert.equal(nora.opened.ui.nora.holdsNative,false);assert.deepEqual(nora.opened.native.pages,nora.before.native.pages);assert.equal(nora.opened.native.shellLast,true);retain(nora.before.pages,nora.opened.pages);
  nora.captureCalls=facts.pageCaptures.slice(nora.captureCountBefore);assert.ok(nora.captureCalls.every(row=>row.at>=complete.clock.wallAt-2),'Only post-animation thumbnails may capture live pages');nora.capture=await capture('nora',['#desktop-tray .desktop-list']);nora.close=await click('#desks-close');await until(()=>js('!MouseTest.desktopUI.isOpen&&!document.querySelector("#desktop-tray").open'),'Nora closed');await fixture.frame();nora.after=await snapshot();assert.deepEqual(nora.after.native,nora.before.native);retain(nora.before.pages,nora.after.pages);await restoreNoraMotion();restoreNoraMotion=null;
  const wheel=facts.noraWheel={before:await snapshot()};wheel.open=await click('#desktops-button');await until(()=>js('MouseTest.desktopUI.isOpen&&!MouseTest.desktopUI.isPreparing'),'live Nora for ordinary wheel');await withNoraWheelObservation({js,receipt:wheel},async()=>{const list=await target('#desktop-tray .desktop-list');wheel.calibrationInput=await scroll(list,0,2,'none');let observed;await until(async()=>{observed=(await js('__mouse665ShellWheels')).find(row=>row.trusted&&row.deltaY);return observed;},'trusted Nora wheel');wheel.calibration=observed;
  wheel.input=await scroll(list,0,Math.sign(observed.deltaY)*80,'none');await until(()=>js(`MouseTest.desktopUI.isOpen&&!MouseTest.model.switching&&MouseTest.model.desktopId===${JSON.stringify(rooms[1])}`),'wheel selects adjacent room with Nora open');wheel.after=await snapshot();wheel.events=await js('__mouse665ShellWheels');wheel.slide=await js('MouseDesktopSlide.last');assert.equal(wheel.slide.strategy,'live');assert.equal(wheel.slide.snapshotCaptures,0);retain(wheel.before.pages,wheel.after.pages);wheel.capture=await capture('nora-wheel',['#desktop-tray .desktop-list']);wheel.close=await click('#desks-close');await until(()=>js('!document.querySelector("#desktop-tray").open'),'wheel Nora closes');
  });
  // Production lock listeners are exercised, without locking the CI desktop.
  await fixture.switchDesk(rooms[0]);await focus(records[0]);const clearPoint=await target('#gesture-pad',records[0]);await scroll(clearPoint,sign*8,0,'began');await until(()=>js('MouseTest.desktopUI.gesture.diagnostics().feedback?.held'),'lock-clear held label');facts.lock={before:await snapshot(),source:'Electron powerMonitor lock-screen notification dispatch'};powerMonitor.emit('lock-screen');await until(()=>js('document.querySelector("#desktop-gesture-status").hidden&&!document.querySelector("#desktop-tray").open'),'lock clears cached pixels and label');facts.lock.after=await snapshot();powerMonitor.emit('unlock-screen');await scroll(clearPoint,0,0,'cancelled');
  assert.ok(ctx.privateMode);await click('#desktops-button');await until(()=>js('MouseTest.desktopUI.isOpen&&!MouseTest.desktopUI.isPreparing'),'Nora before private context');facts.privacy={before:await snapshot(),enter:{},leave:{}};await js('MouseTest.save()');await transitionPrivacyDocument({privateMode:ctx.privateMode,js,until,webContents:win.webContents,receipt:facts.privacy.enter,expected:true});facts.privacy.private=await js(`(${readUI.toString()})()`);assert.equal(facts.privacy.private.hud.hidden,true);assert.equal(facts.privacy.private.nora.open,false);await transitionPrivacyDocument({privateMode:ctx.privateMode,js,until,webContents:win.webContents,receipt:facts.privacy.leave,expected:false});await fixture.frame();facts.privacy.after=await snapshot();retain(facts.initialPages,facts.privacy.after.pages);assert.equal(facts.privacy.after.ui.hud.hidden,true);assert.equal(facts.privacy.after.ui.nora.open,false);
  for(const release of restore.splice(0).reverse())release();facts.cleanup=await fixture.cleanup();cleaned=true;facts.originalPagesAfter=originalRows();assert.deepEqual(facts.originalPagesAfter,facts.originalPages);facts.passed=true;facts.completedAt=Date.now();await save();console.log('MOUSE_665_GESTURES_PASS');
 }catch(error){failure=error;facts.error={message:error.message,stack:error.stack};if(readGridDelivery)try{await readGridDelivery('failure');}catch(readError){facts.pageGesture.delivery.readError=readError.message;}await save().catch(()=>{});}
 finally{if(restoreNoraMotion)try{await restoreNoraMotion();}catch(error){if(!failure)failure=error;}if(stopGridDelivery)try{await stopGridDelivery();}catch{}for(const release of restore.splice(0).reverse())release();if(ctx.privateMode?.current)try{await ctx.privateMode.toggle();}catch{}if(fixture&&!cleaned)try{facts.cleanup=await fixture.cleanup();}catch(error){facts.cleanupError=error.message;}if(server)await closeFixtureServer(server);await save().catch(()=>{});process.chdir(previousCwd);}
 if(failure)throw failure;if(!ctx.embedded)app.exit(0);return facts;
};
module.exports.readUI=readUI;
module.exports.documentClock={readShellClock,transitionPrivacyDocument};
module.exports.observeOpening=observeOpening;
module.exports.noraMotion={readNoraMotionEnvironment,createNoraMotionScope};
module.exports.noraWheelObservation={installNoraWheelObserver,withNoraWheelObservation};
module.exports.themeProbeFor=themeProbeFor;
module.exports.frameMatchFor=frameMatchFor;
module.exports.singleGrid={observeSingleGridNative,assertSingleGridNative,singleGridNativeState,assertSingleGridRoom,assertSingleGridViews,assertSingleGridRequest,assertSingleGridInputStage,assertSingleGridPhase,assertMomentumHandoff};
