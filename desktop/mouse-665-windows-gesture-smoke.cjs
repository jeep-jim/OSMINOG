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
const {QUIET_MS,HORIZONTAL_THRESHOLD,CONTROL_THRESHOLD}=require('./mouse/desktop-wheel.js');
const {nativeNoraFrameMatch}=require('./mouse-665-smoke-frames.cjs');
// Renderer, User32 and main-process clocks can differ by several ms. Wait
// for the actual receiving clock, without shifting any recorded timestamp.
// GetSystemTimeAsFileTime can advance in 10-16 ms ticks. Keep four waits,
// each at most 50 ms, and observe the clock after the final existing wait.
// https://learn.microsoft.com/en-us/windows/desktop/SysInfo/acquiring-high-resolution-time-stamps
async function afterRead(at,now=Date.now,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 if(!Number.isSafeInteger(at)||at<=0)throw Error('A raw observation timestamp is required');
 for(let attempt=0;attempt<=4;attempt++){
  const current=now(),gap=at-current;
  if(gap<=0)return current;
  if(!(gap<=50))throw Error('Clock separation exceeds the bounded observation');
  if(attempt===4)break;
  await pause(Math.max(16,gap));
 }
 throw Error('The receiving clock did not reach the original observation');
}
// A guest ACK and the next UI observation belong to different renderer
// clocks. Run the bounded barrier on the receiving shell before reading the
// room once. No input is repeated, and neither clock nor evidence is edited.
function stateAfterAckSource(at,read=readUI){
 assert.ok(Number.isSafeInteger(at)&&at>0,'A real wheel ACK is required');
 return '(async()=>{await ('+afterRead.toString()+')('+at+');return ('+read.toString()+')();})()';
}
async function wheelCadence({gesture,driver,prepare,post,observe,now=Date.now,pause=sleep}){
 let active=true,worker,failure;
 try{
  await prepare();gesture.cadence=[];const start=now();
  worker=(async()=>{
   try{
    while(active){
     const tick=now();
     assert.ok(tick-start<20000&&gesture.cadence.length<250,'Owned wheel stream remains bounded');
     gesture.cadence.push(await post(driver));
     await pause(Math.max(1,80-(now()-tick)));
    }
   }catch(error){failure=error;}
  })();
  while(gesture.cadence.length<20||now()-start<2400){
   if(failure)throw failure;
   await pause(20);
  }
  if(failure)throw failure;
  await observe();
 }finally{
  active=false;await worker;await driver.close();
 }
 if(failure)throw failure;
 assert.ok(gesture.cadence.length>=20);
 gesture.streamStoppedAt=now();
}
function wheelParking(point,content,regions){
 const x=point.x-content.x,y=point.y-content.y;
 assert.ok(x>=0&&x<content.width&&y>=0&&y<content.height);
 for(const {bounds:b}of regions)assert.ok(x<b.x||x>=b.x+b.width||y<b.y||y>=b.y+b.height,'Native wheel point cannot cover the observed indicator');
}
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
const noraCapture=name=>{if(name==='wheel-grid')return false;if(['nora','nora-wheel'].includes(name))return true;throw Error('Unknown Windows65 gesture capture');};
const themeProbeFor=name=>noraCapture(name)?noraThemeProbe:staticThemeProbe;
const frameMatchFor=name=>noraCapture(name)?nativeNoraFrameMatch:nativeStaticFrameMatch;
function installNoraWheelObserver(scope=globalThis){
 scope.__mouse665NoraWheelObserver?.stop();
 const events=scope.__mouse665ShellWheels=[],limit=64,startedAt=Date.now();let active=true,total=0,dropped=0,stoppedAt=null;
 const listener=event=>{if(!active)return;total++;if(events.length<limit)events.push({trusted:event.isTrusted,deltaY:event.deltaY,deltaMode:event.deltaMode,at:Date.now(),...(event.target?.closest?.('#desktops-button')?{target:'desktops-button',deltaX:event.deltaX,clientX:event.clientX,clientY:event.clientY}:{})});else dropped++;};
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
async function transitionPrivacyDocument({privateMode,js,until,webContents,receipt,expected,previousAt}){
 assert.equal(typeof expected,'boolean');Object.assign(receipt,{schema:1,expectedPrivate:expected,webContentsId:webContents.id,startedAt:await afterRead(previousAt)});
 await privateMode.toggle();receipt.toggledAt=Date.now();
 await until(()=>js(`globalThis.MouseTest?.model.privateMode===${expected}&&document.documentElement.dataset.mouseReady==="true"`),expected?'actual private renderer':'normal renderer restored');
 receipt.readyAt=Date.now();receipt.owner=await js(`(async()=>{await (${afterRead.toString()})(${receipt.readyAt});return (${readShellClock.toString()})(${webContents.id});})()`);receipt.completedAt=await afterRead(receipt.owner.clock.wallAt);
 assert.equal(receipt.owner.webContentsId,receipt.webContentsId);assert.equal(receipt.owner.private,expected);assert.equal(receipt.owner.ready,true);
}
function readUI(){
 const rect=e=>{if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};},ui=MouseTest.desktopUI,diagnostics=ui.gesture.diagnostics(),feedback=diagnostics.feedback,hud=document.querySelector('#desktop-gesture-status'),peek=document.querySelector('#desktop-gesture-peek'),m=MouseTest.model;
 const performanceBefore=performance.now(),at=Date.now(),performanceNow=performance.now(),timeOrigin=performance.timeOrigin,clock={wallAt:at,performanceBefore,performanceAfter:performanceNow,timeOrigin};
 return{at,performanceNow,timeOrigin,clock,desktop:MouseTest.model.desktopId,private:MouseTest.model.privateMode,
   room:structuredClone({desktopId:m.desktopId,tree:m.tree,slots:m.slots,pinnedPanes:m.pinnedPanes,tabOrder:MouseTest.prefs().tabOrder,active:m.active,classicTabId:m.classicTabId,focusPane:m.focusPane,focusAI:m.focusAI,mode:document.body.dataset.viewMode,switching:m.switching===true}),gesture:{running:diagnostics.running,currentId:diagnostics.currentId,lastResult:diagnostics.lastResult},
  nora:{open:ui.isOpen,preparing:ui.isPreparing,presentation:ui.presentation,usesLivePages:ui.usesLivePages,holdsNative:ui.holdsNative,motion:ui.motion.sample(),diagnostics:ui.motion.diagnostics(),backdrop:ui.diagnostics()},
  feedback:feedback?{...feedback,packet:feedback.packet?{...feedback.packet,preview:undefined,hasCachedPreview:!!feedback.packet.preview}:null}:null,held:document.body.dataset.desktopGestureHeld==='true',overlay:document.body.classList.contains('desktop-overlay-open'),
  gridControls:{'#tabstrip':rect(document.querySelector('#tabstrip')),'#desktops-button':rect(document.querySelector('#desktops-button'))},
  hud:hud?{hidden:hud.hidden,bounds:rect(hud),text:hud.textContent,opacity:Number(getComputedStyle(hud).opacity),state:hud.dataset.state}:null,
  peek:peek?{hidden:peek.hidden,bounds:rect(peek),room:peek.dataset.room,images:[...peek.querySelectorAll('.desk-page-image')].map(image=>({srcLength:(image.getAttribute('src')||'').length,complete:image.complete,width:image.naturalWidth,height:image.naturalHeight,bounds:rect(image),fit:getComputedStyle(image).objectFit,objectPosition:getComputedStyle(image).objectPosition}))}:null};
}
function noGesturePreview(ui){
 assert.equal(ui.held,false);assert.equal(ui.feedback,null);assert.equal(ui.hud,null);assert.equal(ui.peek,null);
}
function directGrid(value,room){
 noGesturePreview(value.ui);
 assert.equal(value.ui.desktop,room);assert.equal(value.ui.nora.open,false);assert.equal(value.ui.overlay,false);
 assert.equal(value.ui.room.mode,'grid');assert.equal(value.ui.room.switching,false);assert.equal(value.ui.gesture.running,false);
 assert.equal(value.native.shellLast,false);assert.equal(value.native.order[0],'shell');
}
function directResult(value,request,from,to,source){
 const {packet}=request;
 assert.equal(packet.source,source);assert.equal(packet.from,from);assert.equal(packet.to,to);
 assert.equal(packet.returnToGrid,undefined);assert.equal(packet.classicTabId,undefined);
 assert.deepEqual(value.ui.gesture.lastResult,{id:packet.id,from,to,completed:true});
}
function noraImages(id){
 const card=[...document.querySelectorAll('#desktop-tray .desktop-list .desktop-card')].find(row=>row.dataset.desk===id);
 if(!card||card.getAttribute('aria-current')!=='false')return null;
 const images=[...card.querySelectorAll('.desk-page-image')];
 if(images.length!==4||images.some(image=>!image.complete||!image.naturalWidth||!image.naturalHeight))return null;
 return{at:Date.now(),room:card.dataset.desk,images:images.map(image=>{
  const r=image.getBoundingClientRect(),style=getComputedStyle(image);
  return{src:image.getAttribute('src'),complete:image.complete,width:image.naturalWidth,height:image.naturalHeight,
   bounds:{x:r.x,y:r.y,width:r.width,height:r.height},fit:style.objectFit,objectPosition:style.objectPosition};
 })};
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
 const children=win.contentView.children,order=children.map(view=>view===win.mouseShellView?'shell':records.find(record=>(record.page.clipView||record.page.view)===view)?.id||'other');
 const others=children.filter((view,index)=>order[index]==='other').map(view=>({visible:view.getVisible(),bounds:view.getBounds()}));
 return{content:win.getContentBounds(),shellLast:children.at(-1)===win.mouseShellView,shellVisible:win.mouseShellView.getVisible(),order,others,pages:records.map(record=>{
  const page=record.page,root=page.clipView||page.view,view=page.view.getBounds(),parent=page.clipView?.getBounds()||null;
  return{tabId:page.id,index:record.index,desk:bank.members[page.id],webContentsId:page.view.webContents.id,bounds:{...page.bounds},viewBounds:view,parentBounds:parent,actualBounds:{x:view.x+(parent?.x||0),y:view.y+(parent?.y||0),width:view.width,height:view.height},visible:page.view.getVisible(),parentVisible:page.clipView?.getVisible()??true,cachedVisible:!!page.visible,attached:win.contentView.children.includes(root)};
 })};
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
function singleGridCase(inputDirection){
 assert.ok(['left','right','up','down'].includes(inputDirection),'Only the four supported input directions are proof cases');
 const axis=['up','down'].includes(inputDirection)?'y':'x',surface=axis==='x'?'page':'control',direction=['left','down'].includes(inputDirection)?'left':'right';
 return{inputDirection,axis,surface,direction,index:direction==='left'?0:1};
}
function readSingleGridControl(point,webContentsId){
 const element=document.querySelector('#desktops-button'),r=element?.getBoundingClientRect(),hit=document.elementFromPoint(point.x,point.y),style=element&&getComputedStyle(element);
 return{at:Date.now(),source:'actual shell DOM hit test',selector:'#desktops-button',webContentsId,timeOrigin:performance.timeOrigin,
  point:{x:point.x,y:point.y},bounds:r?{x:r.x,y:r.y,width:r.width,height:r.height}:null,enabled:!!element&&!element.disabled,
  visible:!!r&&r.width>0&&r.height>0&&style.display!=='none'&&style.visibility==='visible'&&Number(style.opacity)>0,
  hitOwned:!!element&&(hit===element||element.contains(hit))};
}
function assertSingleGridTarget(row,target,native,controlOwner,control){
 // Closed-grid input uses the ordinary shell at index zero. Only a live
 // overlay raises it. Verify the actual point against the visible guests.
 assert.deepEqual(target.contentBounds,native.content);assert.equal(native.shellVisible,true);assert.equal(native.shellLast,false);
 assert.equal(native.order[0],'shell');assert.equal(native.order.filter(id=>id==='shell').length,1);
 assert.deepEqual(native.order.slice(1).filter(id=>id!=='other').sort(),native.pages.filter(page=>page.attached).map(page=>page.tabId).sort());
 const x=target.point.x-native.content.x,y=target.point.y-native.content.y;
 const contains=b=>x>=b.x&&x<b.x+b.width&&y>=b.y&&y<b.y+b.height;
 assert.ok(x>=0&&x<native.content.width&&y>=0&&y<native.content.height);
 assert.equal(native.others.length,native.order.filter(id=>id==='other').length);
 for(const other of native.others){assert.equal(typeof other.visible,'boolean');if(other.visible)assert.equal(contains(other.bounds),false);}
 const hits=native.pages.filter(page=>page.attached&&page.visible&&page.parentVisible&&contains(page.actualBounds)&&(!page.parentBounds||contains(page.parentBounds)));
 assert.deepEqual(hits.map(page=>page.tabId),row.surface==='page'?[row.classicTabId]:[],'The actual wheel point must expose only its intended view');
 if(row.surface==='page'){
  const selected=native.pages.find(page=>page.tabId===row.classicTabId);
  assert.ok(selected?.visible&&selected.parentVisible&&selected.cachedVisible&&selected.attached);assert.equal(target.selector,'#gesture-pad');assert.equal(target.tabId,row.classicTabId);assert.equal(selected.webContentsId,target.webContentsId);
  assert.deepEqual(target.viewOffset,selected.actualBounds,'Each native post uses its actual current Page view');
 }else{
  assert.equal(row.surface,'control');assert.equal(target.selector,'#desktops-button');assert.equal(target.tabId,null);assert.equal(target.webContentsId,controlOwner.webContentsId);assert.deepEqual(target.viewOffset,{x:0,y:0});
  assert.equal(control.source,'actual shell DOM hit test');assert.equal(control.selector,target.selector);assert.equal(control.webContentsId,controlOwner.webContentsId);assert.equal(control.timeOrigin,controlOwner.timeOrigin);assert.deepEqual(control.point,target.clientPoint);
  assert.equal(control.enabled,true);assert.equal(control.visible,true);assert.equal(control.hitOwned,true);const b=control.bounds;
  assert.ok(b&&[b.x,b.y,b.width,b.height].every(Number.isFinite)&&b.width>0&&b.height>0);
  assert.ok(target.clientPoint.x>=b.x&&target.clientPoint.x<b.x+b.width&&target.clientPoint.y>=b.y&&target.clientPoint.y<b.y+b.height,'The native control point must remain inside its fresh actual button');
 }
}
function assertSingleGridRequest(row,requests){
 const spec=singleGridCase(row.inputDirection);for(const key of ['axis','surface','direction'])assert.equal(row[key],spec[key]);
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
function assertSingleGridInputPartition(facts){
 const inputs=facts.nativeInputs,proof=facts.singleViewReturns,gesture=facts.pageGesture,nora=facts.nora,wheel=facts.noraWheel;
 const partition=facts.inputPartition={schema:1,begin:0,singleViewEnd:proof.inputEnd,legacyBegin:gesture.inputBegin,end:inputs.length,rows:[],complete:false};let next=0;
 const take=(label,index,value)=>{partition.rows.push({label,index});assert.equal(index,next,'Every native input belongs to the exact contiguous scenario partition');assert.equal(inputs[index],value,'The scenario must retain its original posted input object');next++;};
 assert.equal(proof.inputBegin,0);assert.deepEqual(proof.cases.map(row=>row.inputDirection),['left','right','up','down']);
 for(const row of proof.cases){
  take(row.inputDirection+':calibration',row.calibration.inputIndex,inputs[row.calibration.inputIndex]);
  for(const [index,post]of row.posts.entries())take(row.inputDirection+':post:'+index,post.index,inputs[post.index]);
 }
 assert.equal(proof.inputEnd,next);assert.equal(gesture.inputBegin,next);
 const suffix=[['page:calibration',gesture.calibrationInput],['page:first',gesture.small],...gesture.cadence.map((value,index)=>['page:cadence:'+index,value]),
  ['button:calibration',facts.buttonGesture.calibrationInput],['button:input',facts.buttonGesture.input],
  ['nora:open',nora.click],['nora:close',nora.close],['nora-wheel:open',wheel.open],['nora-wheel:calibration',wheel.calibrationInput],['nora-wheel:input',wheel.input],['nora-wheel:close',wheel.close],
  ['lock:wheel',facts.lock.input],['privacy:open',facts.privacy.open]];
 for(const [label,value]of suffix)take(label,next,value);
 assert.equal(next,inputs.length,'No extra native input may be hidden before, between or after the existing scenarios');assert.ok(inputs.length<=300);partition.complete=true;return partition;
}
async function singleGridProof({facts,fixture,win,browser,records,rooms,focus,target,scroll,save}){
 const {js,pageJS,until,frame,bank}=fixture,references=new Map([...browser.tabs].map(([id,page])=>[id,{page,wc:page.view.webContents}]));
 const proof=facts.singleViewReturns={schema:1,scope:{platform:facts.platform,version:facts.version,pid:facts.pid,shellWebContentsId:win.webContents.id},phaseSource:'wheel-quiet',physicalReleaseObserved:false,quietMs:QUIET_MS,inputBegin:facts.nativeInputs.length,before:{},cases:[],complete:false};
 assert.equal(proof.inputBegin,0);observeSingleGridNative(browser,bank,records,references,proof.before);proof.before.sequence=0;assertSingleGridNative(null,proof.before);let previousNative=proof.before,sequence=0;
 const observe=value=>{observeSingleGridNative(browser,bank,records,references,value);value.sequence=++sequence;assertSingleGridNative(previousNative,value);previousNative=value;return value;};
 const capture=async value=>{
  value.startedAt=Date.now();value.retention={};observe(value.retention);value.native=singleGridNativeState(win,records,bank);value.pages=[];
  await Promise.all(records.map(async(record,index)=>{value.pages[index]={...await fixture.identity(record),viewport:await pageJS(record,'({width:innerWidth,height:innerHeight})')};}));
  value.ui=await js('('+readUI.toString()+')()');value.completedAt=await afterRead(value.ui.at);value.retentionAfter={};observe(value.retentionAfter);assert.equal(value.retentionAfter.activeRoom,value.ui.desktop);return value;
 };
 const samePages=(before,after)=>{assert.equal(after.length,8);before.forEach((value,index)=>fixture.assertIdentity(value,after[index]));};
 proof.controlOwner=await js(`(${readShellClock.toString()})(${win.webContents.id})`);
 await js("window.__mouse665ReturnWheels=[];window.__mouse665ReturnListener=e=>{if(e.target.closest?.('#desktops-button'))__mouse665ReturnWheels.push({at:Date.now(),trusted:e.isTrusted,deltaX:e.deltaX,deltaY:e.deltaY,deltaMode:e.deltaMode,target:'desktops-button',clientX:e.clientX,clientY:e.clientY});};addEventListener('wheel',__mouse665ReturnListener)");
 let primaryError;try{
 for(const inputDirection of ['left','right','up','down']){
  const {axis,surface,direction,index}=singleGridCase(inputDirection),originRoom=rooms[index],record=records[index*4],row={inputDirection,axis,surface,direction,originRoom,adjacentRoom:rooms[1-index],classicTabId:record.id,startedAt:Date.now(),stage:'prepare',calibration:{},baseline:{},entry:{},before:{},posts:[],requestsStart:facts.swipeRequests.length,complete:false};proof.cases.push(row);
  const selectedRecord=surface==='page'?record:undefined,evaluate=surface==='page'?source=>pageJS(record,source):js,eventArray=surface==='page'?'mouse665Wheels':'__mouse665ReturnWheels',owner=surface==='page'?{id:record.id,webContentsId:record.page.view.webContents.id}: {...proof.controlOwner,id:null},selector=surface==='page'?'#gesture-pad':'#desktops-button',eventTarget=surface==='page'?'gesture-pad':'desktops-button';
  const eventRead=async start=>({...await evaluate('({at:Date.now(),identity:'+(surface==='page'?'mouse631.identity':JSON.stringify(owner.identity))+',timeOrigin:performance.timeOrigin,start:'+start+',count:'+eventArray+'.length,events:'+eventArray+'.slice('+start+')})'),tabId:owner.id,webContentsId:owner.webContentsId});
  const preInput=async value=>{
   value.at=Date.now();value.native=singleGridNativeState(win,records,bank);value.retention={};observe(value.retention);
   if(surface==='control')value.control=await js('('+readSingleGridControl.toString()+')('+JSON.stringify(value.target.clientPoint)+','+win.webContents.id+')');
   if(value.control)await afterRead(value.control.at);
   assertSingleGridTarget(row,value.target,value.native,proof.controlOwner,value.control);
  };
  await fixture.switchDesk(originRoom);await frame();await focus(selectedRecord);
  let cursor=await evaluate(eventArray+'.length');row.calibration.beforeCount=cursor;row.calibration.target=await target(selector,selectedRecord);row.calibration.inputIndex=facts.nativeInputs.length;row.calibration.preInput={target:row.calibration.target};await preInput(row.calibration.preInput);
  await scroll(row.calibration.target,axis==='x'?2:0,axis==='y'?2:0);await until(async()=>{row.calibration.ack=await eventRead(cursor);return row.calibration.ack.events.length>0;},'trusted single-view wheel calibration');
  const calibration=row.calibration.ack.events,deltaKey=axis==='x'?'deltaX':'deltaY',otherDelta=axis==='x'?'deltaY':'deltaX';assert.equal(calibration.length,1);assert.equal(calibration[0].trusted,true);assert.equal(calibration[0].target,eventTarget);assert.ok(Number.isFinite(calibration[0][deltaKey])&&calibration[0][deltaKey]!==0);assert.ok(calibration[0][otherDelta]===0,'No cross-axis wheel movement');cursor++;
  if(surface==='control'){assert.equal(row.calibration.ack.identity,proof.controlOwner.identity);assert.equal(row.calibration.ack.timeOrigin,proof.controlOwner.timeOrigin);for(const [key,pointKey]of [['clientX','x'],['clientY','y']])assert.ok(Number.isFinite(calibration[0][key])&&Math.abs(calibration[0][key]-row.calibration.target.clientPoint[pointKey])<=2);}
  await until(async()=>{row.calibration.quiet=await js('('+readUI.toString()+')()');noGesturePreview(row.calibration.quiet);return row.calibration.quiet.at-calibration[0].at>QUIET_MS;},'calibration quiet before actual classic entry');
  const scale=calibration[0].deltaMode===1?16:calibration[0].deltaMode===2?Math.max(120,Math.min(800,await evaluate('innerHeight'))):1,units=Math.max(1,Math.ceil(12/(Math.abs(calibration[0][deltaKey])*scale/2))),delta=(direction==='left'?1:-1)*Math.sign(calibration[0][deltaKey])*units;assert.ok(units<=1200);
  await afterRead(row.calibration.quiet.at);await js('MouseFlush()');await capture(row.baseline);assertSingleGridRoom(row.baseline.ui,row.baseline.ui,'');assertSingleGridViews(row.baseline.native,records.slice(index*4,index*4+4).map(record=>record.id));
  row.stage='classic-entry';row.entry.requestedAt=Date.now();row.entry.shown=await js('MouseTest.showClassic('+JSON.stringify(record.id)+')');assert.equal(row.entry.shown,true);
  // The actual renderer IPC acknowledges the classic context before any input.
  row.entry.context={startedAt:Date.now()};row.entry.context.accepted=await js('MouseTest.desktopUI.gesture.sync()');row.entry.context.completedAt=Date.now();assert.equal(row.entry.context.accepted,true);
  await until(()=>{row.entry.native=singleGridNativeState(win,records,bank);return row.entry.native.pages.filter(page=>page.visible&&page.parentVisible&&page.cachedVisible&&page.attached).map(page=>page.tabId).join()===record.id;},'one actual native classic view');
  await frame();await focus(row.surface==='control'?undefined:record);await capture(row.before);assertSingleGridRoom(row.baseline.ui,row.before.ui,record.id);assertSingleGridViews(row.before.native,[record.id]);samePages(row.baseline.pages,row.before.pages);
  row.requestsStart=facts.swipeRequests.length;row.stage='native-stream';let returned=null,returnedError=null,tail=0,firstTailAt=0,lastEventAt=0;const inputStage={posts:0,grid:false};
  await until(async()=>{
   assert.ok(row.posts.length<48&&facts.nativeInputs.length<300,'The additional ordinary wheel stream stays bounded');
   const post={index:facts.nativeInputs.length,target:null,ack:null,state:null,retention:{}};row.posts.push(post);
   observe(post.retention);assert.equal(post.retention.activeRoom,originRoom);post.target=await target(selector,selectedRecord);
   post.preInput={target:post.target};await preInput(post.preInput);assertSingleGridInputStage(row,post,inputStage);
   await scroll(post.target,axis==='x'?delta:0,axis==='y'?delta:0);
   await until(async()=>{post.ack=await eventRead(cursor);return post.ack.events.length>0;},'actual trusted single-view wheel delivery');
   assert.equal(post.ack.events.length,1);const event=post.ack.events[0];cursor++;assert.equal(event.trusted,true);assert.equal(event.target,eventTarget);assert.ok((direction==='left'?1:-1)*event[deltaKey]>0&&event[otherDelta]===0);
   assert.ok(event.at>=facts.nativeInputs[post.index].at&&event.at<=post.ack.at);assert.equal(post.ack.identity,surface==='page'?row.before.pages[index*4].identity:proof.controlOwner.identity);assert.equal(post.ack.timeOrigin,surface==='page'?row.before.pages[index*4].timeOrigin:row.before.ui.timeOrigin);
   if(surface==='control')for(const [key,pointKey]of [['clientX','x'],['clientY','y']])assert.ok(Number.isFinite(event[key])&&Math.abs(event[key]-post.target.clientPoint[pointKey])<=2);
   if(lastEventAt)assert.ok(event.at>=lastEventAt&&event.at-lastEventAt<=QUIET_MS,'No gap may turn the tail into a fresh gesture');lastEventAt=event.at;
   post.state=await js(stateAfterAckSource(post.ack.at));assert.ok(post.state.at>=post.ack.at,'Shell clock moved back after the wheel ACK');post.native=singleGridNativeState(win,records,bank);post.bankActive=bank.active;post.requestsEnd=facts.swipeRequests.length;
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
  },'four-direction same-room native return and continuing wheel tail');
  await returned;if(returnedError)throw returnedError;row.streamStoppedAt=await afterRead(row.posts.at(-1).ack.at);row.stage='quiet';row.requestsEnd=facts.swipeRequests.length;
  row.request=assertSingleGridRequest(row,facts.swipeRequests.slice(row.requestsStart,row.requestsEnd));assert.equal(row.returned.ui.gesture.lastResult.id,row.request.id);assert.equal(row.returned.ui.gesture.lastResult.returnedToGrid,true);assert.equal(row.returned.ui.gesture.lastResult.completed,false);
  assertSingleGridRoom(row.baseline.ui,row.returned.ui,'');assertSingleGridViews(row.returned.native,records.slice(index*4,index*4+4).map(record=>record.id));assert.deepEqual(row.returned.native.pages,row.baseline.native.pages);samePages(row.baseline.pages,row.returned.pages);row.baseline.pages.forEach((page,index)=>assert.deepEqual(row.returned.pages[index].viewport,page.viewport));
  row.quiet={};await until(async()=>{row.quiet.ack=await eventRead(cursor);row.quiet.observedAt=await afterRead(row.quiet.ack.at);return row.quiet.ack.at-lastEventAt>=QUIET_MS;},'actual wheel-quiet after the last trusted event');assert.deepEqual(row.quiet.ack.events,[]);
  row.after={};await capture(row.after);assertSingleGridRoom(row.baseline.ui,row.after.ui,'');assertSingleGridViews(row.after.native,records.slice(index*4,index*4+4).map(record=>record.id));assert.deepEqual(row.after.native.pages,row.baseline.native.pages);samePages(row.baseline.pages,row.after.pages);row.baseline.pages.forEach((page,index)=>assert.deepEqual(row.after.pages[index].viewport,page.viewport));
  assert.equal(facts.swipeRequests.length,row.requestsEnd,'Quiet cannot dispatch a delayed adjacent-room switch');assert.equal(row.after.ui.gesture.lastResult.id,row.request.id);assert.equal(row.after.ui.gesture.lastResult.returnedToGrid,true);
  row.stage='complete';row.complete=true;row.completedAt=Date.now();await save();
 }
 proof.after={};observe(proof.after);await fixture.switchDesk(rooms[0]);await frame();
 // Preserve every new row before clearing the old page diagnostic observer.
 proof.observerReset=await pageJS(records[0],'(()=>{const before=mouse665Wheels.length,at=Date.now();mouse665Wheels.length=0;return{at,before,after:mouse665Wheels.length}})()');proof.observerReset.tabId=records[0].id;
 assert.equal(proof.observerReset.before,proof.cases[0].quiet.ack.count);assert.equal(proof.observerReset.after,0);proof.inputEnd=facts.nativeInputs.length;proof.complete=true;proof.completedAt=await afterRead(proof.observerReset.at);
 }catch(error){primaryError=error;throw error;}finally{
  try{proof.controlObserverRemoved=await js("(()=>{removeEventListener('wheel',window.__mouse665ReturnListener);delete window.__mouse665ReturnListener;return true;})()");assert.equal(proof.controlObserverRemoved,true);}
  catch(error){proof.controlObserverRemovalError={message:String(error.message).slice(0,2000)};if(!primaryError)throw error;}
 }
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
 // Main stamps each CDP ACK; let the receiving renderer reach it before its one environment read.
 const debug=webContents.debugger,read=async after=>({webContentsId:webContents.id,...await js(after===undefined?`(${readNoraMotionEnvironment.toString()})()`:stateAfterAckSource(after,readNoraMotionEnvironment))});let owned=false;
 Object.assign(receipt,{schema:1,scope:'nora-opening',method:'Emulation.setEmulatedMedia',feature:{name:'prefers-reduced-motion',value:'no-preference'}});
 return{async begin(){
  receipt.before=await read();await afterRead(receipt.before.at);assertClosedNoraMotion(receipt.before);receipt.debuggerBefore=debug.isAttached();assert.equal(receipt.debuggerBefore,false,'Nora fixture cannot take an already-owned debugger');
  debug.attach('1.3');owned=true;await debug.sendCommand(receipt.method,{features:[receipt.feature]});receipt.appliedAt=Date.now();
  receipt.scoped=await read(receipt.appliedAt);await afterRead(receipt.scoped.at);receipt.debuggerScoped=debug.isAttached();assert.equal(receipt.debuggerScoped,true);assertClosedNoraMotion(receipt.scoped);assert.equal(receipt.scoped.reduced,false);
  assert.equal(receipt.scoped.timeOrigin,receipt.before.timeOrigin);assert.equal(receipt.scoped.motion.current.generation,receipt.before.motion.current.generation);
 },async restore(){
  if(!owned)return;owned=false;let failure;
  try{await debug.sendCommand('Emulation.setEmulatedMedia',{media:'',features:[]});receipt.clearedAt=Date.now();}catch(error){failure=error;}
  try{debug.detach();}catch(error){failure??=error;}
  try{receipt.debuggerAfter=debug.isAttached();receipt.restored=await read(receipt.clearedAt);assert.equal(receipt.debuggerAfter,false);assert.equal(receipt.restored.timeOrigin,receipt.before.timeOrigin);assert.equal(receipt.restored.reduced,receipt.before.reduced,'Nora fixture restores the inherited motion preference');}catch(error){failure??=error;}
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
 assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(app.getVersion(),'6.0.65');assert.equal(app.isPackaged,true);assert.equal(process.env.CI,'true');assert.equal(config.schema,1);assert.equal(config.fixtureOnly,true);assert.ok(path.isAbsolute(config.output)&&path.isAbsolute(config.profile));assert.equal(path.resolve(process.env.MOUSE_TEST_PROFILE),path.resolve(config.profile));
 for(const key of ['source','execution','package','installed'])assert.ok(config[key]&&typeof config[key]==='object');
  const native=ctx.nativeInput||require('./mouse-665-windows-input.cjs').createWindowsInput65(),previousCwd=process.cwd(),facts={schema:1,version:app.getVersion(),mode:'write',fixtureOnly:true,actualInstalled:true,physicalUserDeviceVerified:false,platform:process.platform,arch:process.arch,pid:process.pid,profile:config.profile,source:config.source,execution:config.execution,package:config.package,installed:config.installed,startedAt:Date.now(),passed:false,nativeInputs:[],captures:[],feedbackEvents:[],swipeRequests:[],pageCaptures:[],phaseSource:'wheel-quiet',physicalReleaseObserved:false,limitations:['User32 posts ordinary wheel deltas without physical contact phases; quiet detection is not finger release','Direct room changes have no gesture overlay; Nora alone displays cached room thumbnails','Lock clearing dispatches the Electron lock-screen notification; it does not lock the CI desktop']};
 let restoreNoraMotion=null;
 const save=()=>fs.writeFile(path.join(config.output,'mouse665-gestures.json'),JSON.stringify(facts)+'\n',{mode:0o600});let fixture,server,failure,cleaned=false;const restore=[],records=[];
  const previews=(ctx.desktopService||browser.mouseDesktops).previews,peek=previews.peek,peekDescriptor=Object.getOwnPropertyDescriptor(previews,'peek');
  facts.previewReads=[];assert.equal(typeof peek,'function');
  previews.peek=function(room){facts.previewReads.push({room,at:Date.now()});return peek.call(this,room);};
  restore.push(()=>{if(peekDescriptor)Object.defineProperty(previews,'peek',peekDescriptor);else delete previews.peek;});
  const send=win.webContents.send;win.webContents.send=function(channel,...args){if(channel===EVENT){const {preview,...packet}=args[0];facts.feedbackEvents.push({at:Date.now(),packet,hasCachedPreview:!!preview});}if(channel===SWIPE_EVENT)facts.swipeRequests.push({at:Date.now(),packet:structuredClone(args[0])});return send.call(this,channel,...args);};restore.push(()=>{win.webContents.send=send;});
 try{
  await fs.mkdir(config.output,{recursive:true});process.chdir(config.output);await save();fixture=await createFixture({...ctx,nativeInput:native},'665-gestures',240000);const {js,pageJS,until}=fixture;
  // An unconfigured isolated profile exposes the native capability probe
  // without attaching a connector UI or requesting access to any window.
  assert.ok(ctx.privateMode&&!ctx.privateMode.current&&!ctx.privateMode.busy);
  facts.homeAccess=await js('MouseNative.homeAccess("available").then(value=>({configured:value.configured,panelAbsent:document.querySelector("#home-access")===null,private:MouseTest.model.privateMode,at:Date.now()}))');
  assert.equal(facts.homeAccess.private,false);assert.equal(facts.homeAccess.configured,false);assert.equal(facts.homeAccess.panelAbsent,true);
  await afterRead(facts.homeAccess.at);
  const originals=new Map([...browser.tabs.values()].map(page=>[page.id,{page,wc:page.view.webContents,url:page.view.webContents.getURL(),epoch:page.navigationEpoch||0}]));
  const originalRows=()=>[...originals].map(([id,before])=>{const page=browser.tabs.get(id);assert.equal(page,before.page);assert.equal(page.view.webContents,before.wc);assert.equal(page.view.webContents.getURL(),before.url);assert.equal(page.navigationEpoch||0,before.epoch);return{id,webContentsId:page.view.webContents.id,url:page.view.webContents.getURL(),navigationEpoch:page.navigationEpoch||0};});facts.originalPages=originalRows();
  server=http.createServer((request,response)=>{const match=/^\/page\/(\d+)\/$/.exec(request.url||'');if(!match){response.writeHead(404);response.end();return;}response.setHeader('Content-Type','text/html; charset=utf-8');response.setHeader('Cache-Control','no-store');response.end(pageHTML(Number(match[1])).replace('</body>','<div id="gesture-pad" style="position:fixed;right:14px;top:180px;width:160px;height:70px;background:#d9e8df">Owned scroll target</div><script>window.mouse665Wheels=[];addEventListener("wheel",e=>{mouse665Wheels.push({at:Date.now(),trusted:e.isTrusted,deltaX:e.deltaX,deltaY:e.deltaY,deltaMode:e.deltaMode,target:e.target.id});});</script></body>'));});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));facts.fixtureOrigin='http://127.0.0.1:'+server.address().port;const rooms=[];
  for(let room=0;room<2;room++){
   await js("MouseTest.switchDesktop('',true)");await until(()=>js('!MouseTest.model.switching'),'owned gesture room');const id=fixture.bank.active;assert.ok(!rooms.includes(id));rooms.push(id);assert.equal((await js('MouseTest.model.state.tabs')).length,0);
   await js(`MouseNative.desktops('rename',{id:${JSON.stringify(id)},name:${JSON.stringify(room?'65 Видео':'65 Работа')}})`);
   const group=[];for(let n=1;n<=4;n++){const index=room*4+n,record=await fixture.open(facts.fixtureOrigin+'/page/'+index+'/',index);records.push(record);group.push(record);}await fixture.setLayout(group);
   // A previews IPC can return while the bounded capture queue is still
   // working. Do not hide the room until all four real thumbnails exist.
   await until(async()=>{
    assert.equal(fixture.bank.active,id);
    if(!group.some(record=>previews.pending.has(record.id)))await js('MouseNative.desktops("previews",{preferences:MouseTest.prefs()}).then(()=>true)');
    return group.every(record=>{
     const entry=previews.cache.get(record.id);
     return entry?.desk===id&&entry.page===record.page&&entry.url===record.page.view.webContents.getURL()&&entry.epoch===(record.page.navigationEpoch||0)&&!!entry.src;
    });
   },'four complete cached thumbnails while the room remains visible');
  }
  assert.equal(fixture.bank.items.findIndex(row=>row.id===rooms[1])-fixture.bank.items.findIndex(row=>row.id===rooms[0]),1);facts.rooms=rooms;
  await fixture.switchDesk(rooms[0]);await fixture.frame();await js('MouseTest.setTheme("light")');
  const identities=()=>Promise.all(records.map(async record=>({...await fixture.identity(record),viewport:await pageJS(record,'({width:innerWidth,height:innerHeight})')})));
  const retain=(before,after)=>{assert.equal(after.length,before.length);before.forEach((row,index)=>{fixture.assertIdentity(row,after[index]);assert.deepEqual(after[index].viewport,row.viewport);});};
  const nativeState=()=>({content:win.getContentBounds(),shellLast:win.contentView.children.at(-1)===win.mouseShellView,shellVisible:win.mouseShellView.getVisible(),pages:records.map(fixture.nativeState),order:win.contentView.children.map(view=>view===win.mouseShellView?'shell':records.find(record=>(record.page.clipView||record.page.view)===view)?.id||'other')});
  const snapshot=async()=>{const value={native:nativeState(),pages:await identities(),ui:await js(`(${readUI.toString()})()`)};await afterRead(value.ui.at);return value;};
  facts.initialPages=await identities();
  for(const page of browser.tabs.values()){const wc=page.view.webContents,original=wc.capturePage;wc.capturePage=function(...args){facts.pageCaptures.push({tabId:page.id,webContentsId:wc.id,at:Date.now()});return original.apply(this,args);};restore.push(()=>{if(!wc.isDestroyed())wc.capturePage=original;});}
  async function focus(record){win.show();win.focus();const wc=record?.page.view.webContents||win.webContents;wc.focus();await until(()=>win.isFocused()&&wc.isFocused(),'actual focused wheel owner');}
  async function target(selector,record){const evaluate=record?source=>pageJS(record,source):js;let hit;await until(async()=>{hit=await evaluate(`(${nativeHitTarget.toString()})(document.querySelector(${JSON.stringify(selector)}),{})`);return hit.ready;},'actual scroll hit '+selector);const contentBounds=win.getContentBounds(),viewOffset=record?fixture.nativeState(record).actualBounds:{x:0,y:0},zoom=record?record.page.view.webContents.getZoomFactor():win.webContents.getZoomFactor(),clientPoint={x:hit.x,y:hit.y};return{selector,tabId:record?.id||null,webContentsId:(record?.page.view.webContents||win.webContents).id,contentBounds,viewOffset,zoom,clientPoint,point:{x:Math.round(contentBounds.x+viewOffset.x+hit.x*zoom),y:Math.round(contentBounds.y+viewOffset.y+hit.y*zoom)}};}
  async function scroll(where,dx,dy,driver){
   const row={action:'wheel',source:'User32',pid:process.pid,...where,deltaX:dx,deltaY:dy,phaseSource:'none',physical:false,at:Date.now(),posted:false};facts.nativeInputs.push(row);
   if(driver)await afterRead(row.at,()=>globalCapture.nativePriority.capturePriorityClock());
   row.nativeReceipt=driver?await driver.post():native.testWheel(win,where.point.x,where.point.y,dx,dy);
   row.posted=row.nativeReceipt.sent===1;assert.equal(row.posted,true);assert.ok(row.nativeReceipt.postedAt>=row.at);
   row.observedAt=await afterRead(row.nativeReceipt.completedAt);return row;
  }
  async function click(selector){await focus();const where=await target(selector);await js(`(${installInputProbe.toString()})();__mouse633Input.begin(${JSON.stringify(selector)})`);const row={action:'click',source:'User32',pid:process.pid,...where,at:Date.now(),posted:false};facts.nativeInputs.push(row);row.posted=native.testClick(where.point.x,where.point.y);assert.equal(row.posted,true);await until(async()=>{row.events=await js('__mouse633Input.read()');return row.events.some(event=>event.type==='click'&&event.trusted&&event.matches);},'trusted native click '+selector);row.observedAt=await afterRead(row.events.findLast(event=>event.type==='click').at);return row;}
  async function capture(name,selectors,stationaryPoint){
   const startedAt=Date.now();
   const contentBounds=win.getContentBounds(),display=screen.getDisplayMatching(win.getBounds()),parkPoint=stationaryPoint||{x:Math.round(contentBounds.x+contentBounds.width*.12),y:contentBounds.y+150},parking={point:parkPoint,result:native.testPointer(parkPoint.x,parkPoint.y)};assert.equal(parking.result.warpResult,0);assert.equal(parking.result.postAccess,true);await fixture.frame();parking.actual=screen.getCursorScreenPoint();const regions=await js(`(${JSON.stringify(selectors)}).map(selector=>{const r=document.querySelector(selector).getBoundingClientRect(),x=Math.max(0,r.x),y=Math.max(0,r.y);return{label:selector,bounds:{x,y,width:Math.min(innerWidth,r.right)-x,height:Math.min(innerHeight,r.bottom)-y}}})`),theme=await js(`(${themeProbeFor(name).toString()})()`),background={...theme,...cornerBackground(theme.css)},begin=performance.now(),attempts=[];let last;
   assert.ok(Math.abs(parking.actual.x-parkPoint.x)<=1&&Math.abs(parking.actual.y-parkPoint.y)<=1,'Actual parked pointer must remain at its target');
   if(stationaryPoint)wheelParking(stationaryPoint,contentBounds,regions);
   for await(const sequence of captureAttempts(begin)){
    const reference=await bounded(staticShellReadback(win.webContents,{windowCapture:{win,regions:[...regions,{label:'current theme',bounds:background.bounds}]}}),3500,'owned Windows live overlay shell readback'),owned=await require('./mouse-665-windows-window-capture.cjs').captureOwnClient(win,globalCapture),frame={kind:'screen',backend:'desktopCapturer',base:'data:image/png;base64,'+owned.displayPng.toString('base64')};assert.deepEqual(owned.window.contentBounds,contentBounds);
    const full=Buffer.from(frame.base.slice(frame.base.indexOf(',')+1),'base64'),screenPixelSize={width:full.readUInt32BE(16),height:full.readUInt32BE(20)},geometry=screenCropGeometry(display.bounds,contentBounds,screenPixelSize),image=nativeImage.createFromBuffer(full).crop(geometry.cropPixels),png=image.toPNG({scaleFactor:1}),pixelSize={width:png.readUInt32BE(16),height:png.readUInt32BE(20)},match=frameMatchFor(name)({reference,candidate:{...pixelSize,data:image.toBitmap({scaleFactor:1})},viewport:{width:contentBounds.width,height:contentBounds.height},mapping:geometry.mapping,regions,background});
    const capturedAt=Date.now();attempts.push({sequence,elapsedMs:performance.now()-begin,accepted:match.accepted,match});last={full,png,reference,screenPixelSize,pixelSize,...geometry,match,backend:frame.backend,window:owned.window,capturedAt};if(match.accepted)break;
   }
   const filename='mouse665-gestures-'+name+'.png',displayFilename=filename.replace('.png','-display.png'),referenceFilename=filename.replace('.png','-shell.png');await fs.writeFile(filename,last.png);await fs.writeFile(displayFilename,last.full);await fs.writeFile(referenceFilename,last.reference.png);
   const row={filename,sha256:sha256(last.png),displayFilename,displaySha256:sha256(last.full),source:'globalCapture.acquire(display)',kind:'screen',pid:process.pid,startedAt,capturedAt:last.capturedAt,backend:last.backend,contentBounds,display:{id:display.id,bounds:display.bounds,scaleFactor:display.scaleFactor},screenPixelSize:last.screenPixelSize,pixelSize:last.pixelSize,cropPixels:last.cropPixels,mapping:last.mapping,attempts,parking,window:last.window,shell:{filename:referenceFilename,sha256:sha256(last.reference.png),source:last.reference.source,window:last.reference.window,regions,background,match:last.match}};facts.captures.push(row);await save();assert.equal(last.match.accepted,true);return filename;
  }
   await singleGridProof({facts,fixture,win,browser,records,rooms,focus,target,scroll,save});
   const gesture=facts.pageGesture={inputBegin:facts.nativeInputs.length,before:await snapshot(),captureCountBefore:facts.pageCaptures.length,phaseSource:'wheel-quiet',physicalReleaseObserved:false};assert.deepEqual(gesture.before.native.pages.filter(row=>row.visible&&row.parentVisible&&row.cachedVisible&&row.attached).map(row=>row.tabId),records.slice(0,4).map(row=>row.id));
  await focus(records[0]);const where=await target('#gesture-pad',records[0]);gesture.calibrationInput=await scroll(where,2,0);let calibration;
  await until(async()=>{calibration=(await pageJS(records[0],'mouse665Wheels')).find(row=>row.trusted&&row.deltaX);return calibration;},'actual trusted User32 wheel calibration');gesture.calibration=calibration;
  const scale=calibration.deltaMode===1?16:calibration.deltaMode===2?Math.max(120,Math.min(800,await pageJS(records[0],'innerHeight'))):1,sign=Math.sign(calibration.deltaX),units=Math.max(1,Math.ceil(12/(Math.abs(calibration.deltaX)*scale/2)));assert.ok(sign&&units<=1200);
  // A calibration sample must finish before the measured page burst. Observe
  // the actual guest and shell without mounting a feedback surface.
  const changed=async room=>fixture.bank.active===room&&await js('!MouseTest.model.switching&&!MouseTest.desktopUI.gesture.diagnostics().running&&MouseTest.model.desktopId==='+JSON.stringify(room));
  await until(async()=>{gesture.quietBefore=await js('('+readUI.toString()+')()');return gesture.quietBefore.at-calibration.at>QUIET_MS;},'actual horizontal calibration quiet');
  noGesturePreview(gesture.quietBefore);await afterRead(gesture.quietBefore.at);
  const requestStart=facts.swipeRequests.length;assert.equal(requestStart,4);
  const driver=await native.openWheelCadence(win,where.point.x,where.point.y,sign*units);
  await wheelCadence({gesture,driver,post:stream=>scroll(where,sign*units,0,stream),prepare:async()=>{
   gesture.small=await scroll(where,sign*units,0);
   gesture.firstEvent=await until(()=>pageJS(records[0],'mouse665Wheels[1]'),'trusted first horizontal movement');
   assert.equal(gesture.firstEvent.trusted,true);assert.equal(gesture.firstEvent.target,'gesture-pad');assert.ok(gesture.firstEvent.deltaX>0);
   await afterRead(gesture.firstEvent.at);
   gesture.first=await snapshot();directGrid(gesture.first,rooms[0]);assert.equal(facts.swipeRequests.length,requestStart);
  },observe:async()=>{
   await until(async()=>facts.swipeRequests.length>requestStart&&await changed(rooms[1])&&
    await pageJS(records[0],'mouse665Wheels.slice(2).some(e=>e.trusted&&e.deltaX>0&&e.target==="gesture-pad")'),'trusted horizontal wheel selects one adjacent room');
   gesture.continuing=await snapshot();directGrid(gesture.continuing,rooms[1]);retain(gesture.before.pages,gesture.continuing.pages);
   gesture.selected=await snapshot();directGrid(gesture.selected,rooms[1]);assert.equal(facts.pageCaptures.length,gesture.captureCountBefore);
   assert.equal(facts.swipeRequests.length,requestStart+1);
   directResult(gesture.selected,facts.swipeRequests[requestStart],rooms[0],rooms[1],'trusted-wheel');
   gesture.slide=await js('MouseDesktopSlide.last');assert.equal(gesture.slide.strategy,'live');assert.equal(gesture.slide.snapshotCaptures,0);
   gesture.capture=await capture('wheel-grid',['#tabstrip','#desktops-button'],where.point);
  }});
  const readWheels=async()=>Promise.all(records.map(async record=>({tabId:record.id,webContentsId:record.page.view.webContents.id,
   ...await pageJS(record,'({identity:mouse631.identity,timeOrigin:performance.timeOrigin,events:mouse665Wheels.slice(),at:Date.now()})')})));
  // Some pages received earlier single-tab calibration events. Retain the
  // complete raw ledgers so replay can distinguish that prefix by its times.
  await until(async()=>{
   gesture.delivery=await readWheels();
   const latest=Math.max(gesture.streamStoppedAt,...gesture.delivery.flatMap(row=>row.events.map(event=>event.at)));
   return gesture.delivery.every(row=>row.at-latest>=QUIET_MS);
  },'quiet on all eight live guest clocks');
  await afterRead(Math.max(...gesture.delivery.map(row=>row.at)));
  gesture.released=await snapshot();directGrid(gesture.released,rooms[1]);
  const releasedAt=gesture.released.ui.at;
  await sleep(Math.max(0,releasedAt+700-Date.now()));gesture.at700=await js('('+readUI.toString()+')()');noGesturePreview(gesture.at700);
  await sleep(Math.max(0,releasedAt+1010-Date.now()));gesture.after=await snapshot();directGrid(gesture.after,rooms[1]);
  assert.equal(facts.swipeRequests.length,requestStart+1);retain(gesture.before.pages,gesture.after.pages);await save();
  // Return via the ordinary closed picker button, with a separate real
  // calibration and trusted vertical event, rather than a fixture selection.
  const button=facts.buttonGesture={before:await snapshot()};await focus();
  await withNoraWheelObservation({js,receipt:button},async()=>{
   const control=await target('#desktops-button');
   button.calibrationInput=await scroll(control,0,2);
   const observed=button.calibration=await until(()=>js('__mouse665ShellWheels[0]'),'real closed picker wheel calibration');
   assert.ok(observed.trusted&&observed.target==='desktops-button'&&observed.deltaY);
   const scale=observed.deltaMode===1?16:observed.deltaMode===2?Math.max(120,Math.min(800,await js('innerHeight'))):1;
   const amount=Math.max(1,Math.ceil(80/(Math.abs(observed.deltaY)*scale/2)));assert.ok(amount<=1200);
   await until(async()=>{button.quiet=await js('('+readUI.toString()+')()');return button.quiet.at-observed.at>QUIET_MS;},'closed picker calibration quiet');
   noGesturePreview(button.quiet);assert.equal(facts.swipeRequests.length,requestStart+1);await afterRead(button.quiet.at);
   button.input=await scroll(await target('#desktops-button'),0,-Math.sign(observed.deltaY)*amount);
   await until(()=>changed(rooms[0]),'trusted button wheel directly selects preceding room');
   button.after=await snapshot();directGrid(button.after,rooms[0]);
   button.slide=await js('MouseDesktopSlide.last');assert.equal(button.slide.strategy,'live');assert.equal(button.slide.snapshotCaptures,0);
   directResult(button.after,facts.swipeRequests[requestStart+1],rooms[1],rooms[0],'trusted-wheel');
   assert.equal(facts.swipeRequests.length,requestStart+2);assert.equal(facts.pageCaptures.length,gesture.captureCountBefore);
  });
  assert.equal(button.events.length,2);assert.ok(button.events[1].trusted&&button.events[1].deltaY<0);
  await fixture.frame();const nora=facts.nora={before:await snapshot(),captureCountBefore:facts.pageCaptures.length,motionMedia:{}};
  // This case measures normal motion. Scope the inherited preference exactly
  // as the retained630 fixture does, without changing the product's policy.
  const motionScope=createNoraMotionScope({webContents:win.webContents,js,receipt:nora.motionMedia});restoreNoraMotion=()=>motionScope.restore();await motionScope.begin();
  await js(`(${observeOpening.toString()})()`);nora.click=await click('#desktops-button');
  await until(()=>win.contentView.children.at(-1)===win.mouseShellView,'live shell compositor ACK');nora.nativeDuring=nativeState();await until(()=>js('__mouse665Opening.done&&!MouseTest.desktopUI.isPreparing'),'unchanged Nora animation completes');nora.opened=await snapshot();nora.trace=await js('__mouse665Opening');assert.equal(nora.trace.click.trusted,true);
  const first=nora.trace.frames.find(row=>row.progress>0&&row.progress<1),complete=nora.opened.ui.nora.diagnostics.events.findLast(row=>row.event==='complete'&&row.to===1);assert.ok(first&&complete);nora.firstMovingDelayMs=first.at-nora.trace.click.at;assert.ok(nora.firstMovingDelayMs>=0&&nora.firstMovingDelayMs<=150,'The first moving frame must start within150ms of the actual click');assert.ok(nora.trace.frames.filter(row=>row.progress>0&&row.progress<1).length>=3);assert.equal(first.overlay,true);assert.equal(first.holdsNative,false);
  assert.equal(nora.opened.ui.nora.presentation,'live-overlay');assert.equal(nora.opened.ui.nora.usesLivePages,true);assert.equal(nora.opened.ui.nora.holdsNative,false);assert.deepEqual(nora.opened.native.pages,nora.before.native.pages);assert.equal(nora.opened.native.shellLast,true);retain(nora.before.pages,nora.opened.pages);
  // Measure decoded previews inside the real open picker, where they still
  // belong. Every original JPEG remains bound to its own cached live tab.
  nora.preview=await until(()=>js('('+noraImages.toString()+')('+JSON.stringify(rooms[1])+')'),'four decoded cached Nora room thumbnails');
  await afterRead(nora.preview.at);nora.cached=[];
  for(const [index,image]of nora.preview.images.entries()){
   const {src}=image;image.srcLength=src.length;delete image.src;
   const entry=[...previews.cache.entries()].find(([,value])=>value.src===src);
   assert.ok(entry&&entry[1].desk===rooms[1]);const [tabId,cached]=entry;
   assert.ok(cached.capturedAt<gesture.before.ui.at);const record=records.find(row=>row.id===tabId);assert.ok(record);
   const bytes=Buffer.from(src.split(',')[1],'base64'),filename='mouse665-gestures-nora-preview-'+index+'.jpg';
   await fs.writeFile(filename,bytes);nora.cached.push({filename,sha256:sha256(bytes),width:image.width,height:image.height,
    tabId,webContentsId:record.page.view.webContents.id,desk:cached.desk,url:cached.url,navigationEpoch:cached.epoch,capturedAt:cached.capturedAt});
  }
  nora.captureCalls=facts.pageCaptures.slice(nora.captureCountBefore);assert.ok(nora.captureCalls.every(row=>row.at>=complete.clock.wallAt-2),'Only post-animation thumbnails may capture live pages');nora.capture=await capture('nora',['#desktop-tray .desktop-list']);nora.close=await click('#desks-close');await until(()=>js('!MouseTest.desktopUI.isOpen&&!document.querySelector("#desktop-tray").open'),'Nora closed');await fixture.frame();nora.after=await snapshot();assert.deepEqual(nora.after.native,nora.before.native);retain(nora.before.pages,nora.after.pages);await restoreNoraMotion();restoreNoraMotion=null;
  const wheel=facts.noraWheel={before:await snapshot()};wheel.open=await click('#desktops-button');await until(()=>js('MouseTest.desktopUI.isOpen&&!MouseTest.desktopUI.isPreparing'),'live Nora for ordinary wheel');await withNoraWheelObservation({js,receipt:wheel},async()=>{const list=await target('#desktop-tray .desktop-list');wheel.calibrationInput=await scroll(list,0,2);let observed;await until(async()=>{observed=(await js('__mouse665ShellWheels')).find(row=>row.trusted&&row.deltaY);return observed;},'trusted Nora wheel');wheel.calibration=observed;
  const shellScale=observed.deltaMode===1?16:observed.deltaMode===2?Math.max(48,await js('document.querySelector("#desktop-tray .desk-content").clientWidth')):1,verticalUnits=Math.max(1,Math.ceil(80/(Math.abs(observed.deltaY)*shellScale/2)));assert.ok(verticalUnits<=1200);wheel.input=await scroll(list,0,Math.sign(observed.deltaY)*verticalUnits);await until(()=>js(`MouseTest.desktopUI.isOpen&&!MouseTest.model.switching&&MouseTest.model.desktopId===${JSON.stringify(rooms[1])}`),'wheel selects adjacent room with Nora open');await until(()=>changed(rooms[1]),'Nora accepted the actual request');wheel.after=await snapshot();directResult(wheel.after,facts.swipeRequests[requestStart+2],rooms[0],rooms[1],'nora-wheel');wheel.events=await js('__mouse665ShellWheels');wheel.slide=await js('MouseDesktopSlide.last');assert.equal(wheel.slide.strategy,'live');assert.equal(wheel.slide.snapshotCaptures,0);retain(wheel.before.pages,wheel.after.pages);wheel.capture=await capture('nora-wheel',['#desktop-tray .desktop-list']);wheel.close=await click('#desks-close');await until(()=>js('!document.querySelector("#desktop-tray").open'),'wheel Nora closes');
  });
  // Production lock listeners are exercised, without locking the CI desktop.
  await fixture.switchDesk(rooms[0]);await focus(records[0]);const clearPoint=await target('#gesture-pad',records[0]);
  facts.lock={inputIndex:facts.nativeInputs.length};const cursor=await pageJS(records[0],'mouse665Wheels.length');
  facts.lock.input=await scroll(clearPoint,sign*units,0);
  facts.lock.event=await until(()=>pageJS(records[0],'mouse665Wheels['+cursor+']'),'actual page wheel before lock');
  assert.ok(facts.lock.event.trusted&&facts.lock.event.target==='gesture-pad'&&facts.lock.event.deltaX>0);
  await afterRead(facts.lock.event.at);facts.lock.before=await snapshot();directGrid(facts.lock.before,rooms[0]);
  facts.lock.cachedBefore=previews.cache.size;assert.ok(facts.lock.cachedBefore>=4);
  facts.lock.source='Electron powerMonitor lock-screen notification dispatch';powerMonitor.emit('lock-screen');
  facts.lock.cachedAfter=previews.cache.size;assert.equal(facts.lock.cachedAfter,0);
  await until(()=>js('!document.querySelector("#desktop-gesture-status")&&!document.querySelector("#desktop-gesture-peek")&&!document.querySelector("#desktop-tray").open'),'lock clears cached pixels');
  facts.lock.after=await snapshot();directGrid(facts.lock.after,rooms[0]);powerMonitor.emit('unlock-screen');
  assert.ok(ctx.privateMode);facts.privacy={inputIndex:facts.nativeInputs.length,enter:{},leave:{}};facts.privacy.open=await click('#desktops-button');await until(()=>js('MouseTest.desktopUI.isOpen&&!MouseTest.desktopUI.isPreparing'),'Nora before private context');facts.privacy.before=await snapshot();await js('MouseTest.save()');await transitionPrivacyDocument({privateMode:ctx.privateMode,js,until,webContents:win.webContents,receipt:facts.privacy.enter,expected:true,previousAt:facts.privacy.before.ui.at});facts.privacy.private=await js(`(${readUI.toString()})()`);noGesturePreview(facts.privacy.private);assert.equal(facts.privacy.private.nora.open,false);await transitionPrivacyDocument({privateMode:ctx.privateMode,js,until,webContents:win.webContents,receipt:facts.privacy.leave,expected:false,previousAt:facts.privacy.private.at});await fixture.frame();facts.privacy.after=await snapshot();retain(facts.initialPages,facts.privacy.after.pages);noGesturePreview(facts.privacy.after.ui);assert.equal(facts.privacy.after.ui.nora.open,false);
  assert.equal(facts.swipeRequests.length,7);assert.deepEqual(facts.feedbackEvents,[]);assert.deepEqual(facts.previewReads,[]);
  assertSingleGridInputPartition(facts);for(const release of restore.splice(0).reverse())release();facts.cleanup=await fixture.cleanup();cleaned=true;facts.originalPagesAfter=originalRows();assert.deepEqual(facts.originalPagesAfter,facts.originalPages);facts.passed=true;facts.completedAt=Date.now();await save();console.log('MOUSE_665_GESTURES_PASS');
 }catch(error){failure=error;facts.error={message:error.message,stack:error.stack};await save().catch(()=>{});}
 finally{if(restoreNoraMotion)try{await restoreNoraMotion();}catch(error){if(!failure)failure=error;}for(const release of restore.splice(0).reverse())release();if(ctx.privateMode?.current)try{await ctx.privateMode.toggle();}catch{}if(fixture&&!cleaned)try{facts.cleanup=await fixture.cleanup();}catch(error){facts.cleanupError=error.message;}if(server)await closeFixtureServer(server);await save().catch(()=>{});process.chdir(previousCwd);}
 if(failure)throw failure;if(!ctx.embedded)app.exit(0);return facts;
};
module.exports.cadence={afterRead,stateAfterAckSource,wheelCadence,wheelParking};
module.exports.readUI=readUI;
module.exports.direct={noGesturePreview,directGrid,directResult,noraImages};
module.exports.documentClock={readShellClock,transitionPrivacyDocument};
module.exports.observeOpening=observeOpening;
module.exports.noraMotion={readNoraMotionEnvironment,createNoraMotionScope};
module.exports.noraWheelObservation={installNoraWheelObserver,withNoraWheelObservation};
module.exports.themeProbeFor=themeProbeFor;
module.exports.frameMatchFor=frameMatchFor;
module.exports.singleGrid={singleGridCase,readSingleGridControl,assertSingleGridTarget,assertSingleGridInputPartition,observeSingleGridNative,assertSingleGridNative,singleGridNativeState,assertSingleGridRoom,assertSingleGridViews,assertSingleGridRequest,assertSingleGridInputStage,singleGridProof};
