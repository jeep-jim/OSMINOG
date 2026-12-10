'use strict';
// Current Mac65 Home acceptance, inside the existing installed UI process.
// Preparation and cleanup use an isolated room; accepted actions are native.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const L=require('./mouse/layout.js'),copy=value=>JSON.parse(JSON.stringify(value)),sha=bytes=>createHash('sha256').update(bytes).digest('hex'),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function readHome(){
 const tray=document.querySelector('#desktop-tray'),content=tray.querySelector('.desk-content'),grid=tray.querySelector('.desk-preview-room-grid'),row=tray.querySelector('.desk-peek-tabs'),rect=node=>{const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};},style=getComputedStyle(grid),motion=MouseTest.desktopUI.motion.sample(),backdrop=MouseTest.desktopUI.diagnostics();
 return{theme:MouseTest.model.theme,active:MouseTest.model.desktopId,room:grid.dataset.room,open:tray.open,phase:tray.dataset.motion,viewport:{width:innerWidth,height:innerHeight},tray:rect(tray),fits:motion.fits,
  presentation:{kind:MouseTest.desktopUI.presentation,usesLivePages:MouseTest.desktopUI.usesLivePages,holdsNative:MouseTest.desktopUI.holdsNative,heldToken:backdrop.heldToken,backdropImages:backdrop.images,domSnapshots:document.querySelectorAll('.mouse-floating-snapshot').length},
  motion,content:{bounds:rect(content),clientHeight:content.clientHeight,scrollHeight:content.scrollHeight,scrollTop:content.scrollTop},trayScroll:{clientHeight:tray.clientHeight,scrollHeight:tray.scrollHeight,scrollTop:tray.scrollTop},
  grid:{bounds:rect(grid),display:style.display,columns:style.gridTemplateColumns,rows:style.gridTemplateRows},
  cells:Array.from(grid.children,cell=>{const image=cell.querySelector('.desk-page-image');return{position:Number(cell.dataset.position),pane:cell.dataset.pane,id:cell.dataset.tab,empty:cell.classList.contains('desk-cell-empty'),disabled:cell.disabled,aria:cell.getAttribute('aria-label'),text:cell.textContent.trim(),bounds:rect(cell),image:image?{src:image.getAttribute('src')||'',complete:image.complete,width:image.naturalWidth,height:image.naturalHeight,fit:getComputedStyle(image).objectFit,position:getComputedStyle(image).objectPosition,bounds:rect(image)}:null};}),
  chips:Array.from(row.children,chip=>({id:chip.dataset.tab,title:chip.title})),chipsHidden:row.hidden,
  small:Array.from(tray.querySelector('[data-desk="'+grid.dataset.room+'"] .desk-preview').querySelectorAll('.desk-cell'),cell=>{const image=cell.querySelector('.desk-page-image');return{pane:cell.dataset.pane,bounds:rect(cell),image:image?{complete:image.complete,width:image.naturalWidth,height:image.naturalHeight,fit:getComputedStyle(image).objectFit,position:getComputedStyle(image).objectPosition,bounds:rect(image)}:null}})};
}
async function waitForHome({read,until,record}){
 let previous;
 return until(async()=>{
  const value=await read(),checks={openPhase:value.phase==='open',fits:!!value.fits,minimumHeight:value.grid.bounds.height>=150,decodedPictures:value.cells.filter(cell=>cell.id).every(cell=>cell.image?.complete&&cell.image.width>0)},ready=Object.values(checks).every(Boolean),signature=JSON.stringify([value.tray,value.grid,value.cells.map(cell=>cell.bounds)]),stable=ready&&signature===previous;
  // Keep the actual final observation even if the bounded gate fails. It must
  // survive cleanup, which closes Home and removes these isolated fixture tabs.
  Object.assign(record,{diagnosticOnly:true,samples:(record.samples||0)+1,observedAt:Date.now(),checks:{...checks,stable},sample:copy(value)});
  previous=ready?signature:undefined;return stable?value:null;
 },'Home capacity settled and cached pictures decoded',15000);
}
function assertCapacity(value,layout,expectedOutside){
 const leaves=L.leaves(layout.tree),placed=leaves.map(pane=>layout.slots[pane]||'');
 assert.equal(value.open,true);assert.equal(value.phase,'open');assert.equal(value.fits,true);assert.equal(value.grid.display,'grid');
 assert.deepEqual(value.presentation,{kind:'live-overlay',usesLivePages:true,holdsNative:false,heldToken:false,backdropImages:0,domSnapshots:0});
 assert.equal(value.grid.columns.trim().split(/\s+/).length,6);assert.equal(value.grid.rows.trim().split(/\s+/).length,2);assert.equal(value.cells.length,12);assert.ok(value.grid.bounds.height>=150);
 assert.deepEqual(value.small.map(cell=>cell.pane),leaves,'Small cards retain the actual layout');
 assert.deepEqual(value.chips.map(chip=>chip.id),expectedOutside);assert.equal(value.chipsHidden,expectedOutside.length===0);
 const first=value.cells[0].bounds,second=value.cells[6].bounds;
 assert.ok(second.y>first.y+first.height);assert.ok(value.grid.bounds.y>=value.tray.y&&value.grid.bounds.y+value.grid.bounds.height<=value.tray.y+value.tray.height+1);
 for(const [index,cell]of value.cells.entries()){
  assert.equal(cell.position,index);assert.equal(cell.pane,leaves[index]||'');assert.equal(cell.id,placed[index]||'');assert.equal(cell.empty,!cell.id);assert.ok(cell.aria&&cell.aria.trim());
  assert.ok(Math.abs(cell.bounds.width-first.width)<1&&Math.abs(cell.bounds.height-first.height)<1,'Twelve equal cells');
  assert.ok(Math.abs(cell.bounds.y-(index<6?first.y:second.y))<1&&Math.abs(cell.bounds.x-value.cells[index%6].bounds.x)<1,'Exactly two rows of six cells');
  if(index%6)assert.ok(cell.bounds.x>=value.cells[index-1].bounds.x+value.cells[index-1].bounds.width);
  if(!cell.id){assert.equal(cell.text,'');assert.equal(cell.image,null);assert.equal(cell.disabled,false);}else assert.ok(!expectedOutside.includes(cell.id));
 }
}
function assertCreated(before,after,created,room,source){
 assert.equal(created.desk,room);assert.equal(created.position,11);assert.ok(!before.ids.includes(created.id));assert.deepEqual(after.ids,[...before.ids,created.id].sort());
 const old=before.layouts.find(item=>item.id===room),next=after.layouts.find(item=>item.id===room);
 assert.equal(L.leaves(next.tree).length,L.leaves(old.tree).length+1);assert.ok(!L.leaves(old.tree).includes(created.pane));assert.deepEqual(L.remove(next.tree,created.pane),old.tree);
 assert.deepEqual(next.slots,{...old.slots,[created.pane]:created.id});assert.deepEqual(next.pins,old.pins);assert.ok(L.preservesPins({...old,pinnedPanes:old.pins},{...next,pinnedPanes:next.pins}));assert.deepEqual(next.order,[...old.order,created.id]);
 assert.deepEqual(after.layouts.filter(item=>item.id!==room),before.layouts.filter(item=>item.id!==room));assert.deepEqual(after.pages,before.pages);
 assert.equal(before.active,source);assert.equal(after.active,room);assert.equal(after.ui.desktopId,room);assert.equal(after.ui.classic,created.id);assert.equal(after.ui.homeOpen,false);
 assert.deepEqual(after.members,{...before.members,[created.id]:room});
}
// Serialized into the installed renderer. This observes the actual pointer and
// DOM hit without changing capture, targets, layout or the product drag state.
function observeHomeDrag(from,to,hitTarget){
 const source=document.querySelector(from),destination=document.querySelector(to),a=hitTarget(source),b=hitTarget(destination);
 if(document.querySelectorAll(from).length!==1||document.querySelectorAll(to).length!==1||!a.ready||!b.ready)throw Error('Home drag endpoint is covered or ambiguous');
 const owner=source.closest('.desk-tab-chip[data-tab]');if(!owner)throw Error('Home drag source has no logical owner');
 const rect=node=>{const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
 const identity=node=>{const chip=node?.closest?.('.desk-tab-chip[data-tab]'),room=node?.closest?.('.desktop-card[data-desk]');return{tab:chip?.dataset.tab||'',room:room?.dataset.desk||'',tag:node?.tagName||'',connected:node?.isConnected===true};};
 const destinationIdentity=node=>{const chip=node?.closest?.('.desk-tab-chip[data-tab]');return chip?{kind:'tab',id:chip.dataset.tab}:{kind:'room',id:node?.dataset.desk||''};};
 const contains=(node,target)=>!!node&&!!target&&(node===target||node.contains(target));
 const witness={schema:1,installedAt:Date.now(),source:{tab:owner.dataset.tab,unique:true,connected:source.isConnected===true,bounds:rect(source)},destination:{...destinationIdentity(destination),unique:true,connected:destination.isConnected===true,bounds:rect(destination)}};
 globalThis.__mouse662HomeDrag?.dispose();const events=[],captures=[];let overflow=false;
 const record=e=>{
  if(events.length>=80){overflow=true;return;}
  const current=document.querySelector(to),hit=document.elementFromPoint(e.clientX,e.clientY),style=current?getComputedStyle(current):null;
  events.push({type:e.type,trusted:e.isTrusted,pointerId:e.pointerId,pointerType:e.pointerType,isPrimary:e.isPrimary,button:e.button,buttons:e.buttons,
   source:contains(owner,e.target),sourceTab:owner.dataset.tab,sourceConnected:owner.isConnected===true,
   sourceCurrent:document.querySelectorAll(from).length===1&&document.querySelector(from)?.closest('.desk-tab-chip[data-tab]')===owner,
   captured:owner.hasPointerCapture(e.pointerId),target:identity(e.target),hit:identity(hit),x:e.clientX,y:e.clientY,at:Date.now(),
   destination:{...destinationIdentity(current),unique:document.querySelectorAll(to).length===1,connected:current?.isConnected===true,
    enabled:!!current&&!current.disabled,visible:!!style&&style.display!=='none'&&style.visibility==='visible'&&Number(style.opacity)>0,
    bounds:current?rect(current):null,target:contains(current,e.target),hit:contains(current,hit)}});
 };
 const capture=e=>{if(captures.length>=20){overflow=true;return;}captures.push({type:e.type,trusted:e.isTrusted,pointerId:e.pointerId,source:contains(owner,e.target),sourceConnected:owner.isConnected===true,captured:owner.hasPointerCapture(e.pointerId),at:Date.now()});};
 for(const name of ['pointerdown','pointermove','pointerup'])document.addEventListener(name,record,true);
 for(const name of ['gotpointercapture','lostpointercapture'])document.addEventListener(name,capture,true);
 globalThis.__mouse662HomeDrag={events,read(){return{events:events.slice(),captureEvents:captures.slice(),overflow,readAt:Date.now()};},
  heldEndpoint(point,bounds,zoom){
   const downs=events.filter(event=>event.type==='pointerdown'),down=downs[0],event=events.at(-1),at=Date.now(),
    sourceCurrent=document.querySelectorAll(from).length===1&&document.querySelector(from)?.closest('.desk-tab-chip[data-tab]')===owner,
    sourceConnected=owner.isConnected===true,captured=!!down&&owner.hasPointerCapture(down.pointerId),released=events.some(event=>event.type==='pointerup');
   const ready=overflow===false&&downs.length===1&&!released&&sourceCurrent&&sourceConnected&&captured&&
    down.trusted===true&&Number.isSafeInteger(down.pointerId)&&down.pointerId>0&&down.pointerType==='mouse'&&down.isPrimary===true&&down.buttons===1&&down.button===0&&
    down.source===true&&down.sourceTab===owner.dataset.tab&&down.sourceCurrent===true&&down.sourceConnected===true&&
    event?.type==='pointermove'&&event.trusted===true&&event.pointerId===down.pointerId&&event.pointerType==='mouse'&&event.isPrimary===true&&event.buttons===1&&
    event.source===true&&event.sourceTab===owner.dataset.tab&&event.sourceCurrent===true&&event.sourceConnected===true&&event.captured===true&&
    event.target?.connected===true&&event.target.tab===owner.dataset.tab&&event.at>=down.at&&event.at<=at&&
    Math.round(bounds.x+event.x*zoom)===point.x&&Math.round(bounds.y+event.y*zoom)===point.y;
   return{at,ready,sourceCurrent,sourceConnected,captured,released,overflow,down:down||null,event:event||null};
  },dispose(){
  for(const name of ['pointerdown','pointermove','pointerup'])document.removeEventListener(name,record,true);
  for(const name of ['gotpointercapture','lostpointercapture'])document.removeEventListener(name,capture,true);
  delete globalThis.__mouse662HomeDrag;
 }};
 return{points:{a:{x:a.x,y:a.y},b:{x:b.x,y:b.y}},witness};
}
function assertHomeDrag(row,pid){
 const chip=/^\.desk-tab-chip\[data-tab="([a-zA-Z0-9_-]+)"\] \.desk-chip-select$/,
  source=chip.exec(row.from),tab=chip.exec(row.to),room=/^\[data-desk="(desk-[1-5])"\]$/.exec(row.to);
 assert.ok(source&&(tab||room),'Home drag logical endpoints');const destination={kind:tab?'tab':'room',id:(tab||room)[1]};
 const number=value=>typeof value==='number'&&Number.isFinite(value),integer=value=>Number.isSafeInteger(value),
  rectangle=value=>!!value&&['x','y','width','height'].every(key=>number(value[key]))&&value.width>0&&value.height>0,
  inside=(point,bounds)=>rectangle(bounds)&&number(point?.x)&&number(point?.y)&&point.x>=bounds.x&&point.x<bounds.x+bounds.width&&point.y>=bounds.y&&point.y<bounds.y+bounds.height;
 assert.equal(row.source,'CGEvent');assert.equal(row.pid,pid);assert.ok(integer(pid)&&pid>0);assert.ok(rectangle(row.contentBounds)&&number(row.zoom)&&row.zoom>0);
 const witness=row.witness;assert.equal(witness?.schema,1);assert.ok(integer(witness.installedAt)&&witness.installedAt>0&&integer(row.readAt)&&row.readAt>=witness.installedAt);assert.equal(row.overflow,false);
 assert.equal(witness.source?.tab,source[1]);assert.equal(witness.source.unique,true);assert.equal(witness.source.connected,true);assert.ok(inside(row.points?.a,witness.source.bounds));
 assert.equal(witness.destination?.kind,destination.kind);assert.equal(witness.destination.id,destination.id);assert.equal(witness.destination.unique,true);assert.equal(witness.destination.connected,true);assert.ok(inside(row.points?.b,witness.destination.bounds));
 const native=point=>({x:Math.round(row.contentBounds.x+point.x*row.zoom),y:Math.round(row.contentBounds.y+point.y*row.zoom)}),a=native(row.points.a),b=native(row.points.b);
 assert.equal(row.posted?.length,18);
 row.posted.forEach((post,index)=>{const fraction=Math.min(index,16)/16,point={x:Math.round(a.x+(b.x-a.x)*fraction),y:Math.round(a.y+(b.y-a.y)*fraction)};assert.equal(post.phase,index===0?0:index===17?2:1);assert.equal(post.posted,true);assert.equal(post.x,point.x);assert.equal(post.y,point.y);});
 const events=row.events,captures=row.captureEvents;assert.ok(Array.isArray(events)&&events.length>=3&&events.length<=80);assert.ok(Array.isArray(captures)&&captures.length<=20);
 let clock=witness.installedAt;for(const event of events){assert.ok(['pointerdown','pointermove','pointerup'].includes(event.type));assert.ok(integer(event.at)&&event.at>=clock&&event.at<=row.readAt);clock=event.at;}
 const downs=events.filter(event=>event.type==='pointerdown'),ups=events.filter(event=>event.type==='pointerup');assert.equal(downs.length,1);assert.equal(ups.length,1);
 const down=downs[0],up=ups[0],start=events.indexOf(down),end=events.indexOf(up),moves=events.slice(start+1,end);assert.ok(end>start+1&&moves.every(event=>event.type==='pointermove'));
 assert.ok(integer(down.pointerId)&&down.pointerId>0);const pointer=down.pointerId;
 for(const event of events){assert.equal(event.trusted,true);assert.equal(event.pointerId,pointer);assert.equal(event.pointerType,'mouse');assert.equal(event.isPrimary,true);assert.ok(number(event.x)&&number(event.y));assert.equal(event.sourceTab,source[1]);assert.equal(typeof event.source,'boolean');assert.equal(typeof event.captured,'boolean');}
 for(const event of events.slice(0,start).concat(events.slice(end+1))){assert.equal(event.type,'pointermove');assert.equal(event.buttons,0);}
 // Capture is requested by the product only after a move crosses its 6px
 // threshold. That triggering event still has its ordinary DOM hit target.
 let captureClock=witness.installedAt,captureState=false;
 for(const event of captures){
  assert.ok(['gotpointercapture','lostpointercapture'].includes(event.type),'Home capture event kind');
  assert.ok(integer(event.at)&&event.at>=captureClock&&event.at<=row.readAt,'Home capture chronology');
  assert.equal(event.trusted,true,'Home capture must be trusted');assert.equal(event.pointerId,pointer,'Home capture pointer');
  const acquired=event.type==='gotpointercapture';
  assert.equal(typeof event.source,'boolean','Home capture owner observation');assert.equal(typeof event.sourceConnected,'boolean','Home capture connection observation');
  if(acquired||event.at<up.at){assert.equal(event.source,true,'Home pressed capture owner');assert.equal(event.sourceConnected,true,'Home pressed capture owner connection');}
  // Loss after release may follow removal of the transferred chip; keep its
  // observed state without requiring that finished source node to stay attached.
  assert.equal(event.captured,acquired,'Home capture state');assert.notEqual(acquired,captureState,'Home capture transition');
  captureClock=event.at;captureState=acquired;
 }
 const firstCapture=captures.find(event=>event.type==='gotpointercapture');
 if(firstCapture)assert.ok(firstCapture.at>=down.at&&firstCapture.at<=up.at&&moves.some(event=>event.at<=firstCapture.at&&Math.hypot(event.x-down.x,event.y-down.y)>=6),'Home capture must follow an observed threshold move');
 const captureStatesAt=at=>{
  let state=false,states;
  for(const event of captures){if(event.at>at)break;if(event.at<at)state=event.captured;else{states??=new Set([state]);states.add(event.captured);}}
  return states||new Set([state]);
 };
 // Date.now has millisecond precision: a capture event and adjacent pointer
 // observation may share a timestamp, so retain either witnessed boundary state.
 for(const event of events)assert.ok(captureStatesAt(event.at).has(event.captured),'Home pointer capture state must have an actual capture event');
 for(const event of [down,...moves]){
  assert.equal(event.sourceCurrent,true,'Home pressed pointer owner changed');assert.equal(event.sourceConnected,true,'Home pressed pointer owner detached');
  assert.equal(event.target?.connected,true,'Home pressed pointer target detached');assert.equal(event.buttons,1,'Home pressed pointer button state');
  if(event===down||event.source||event.captured||(firstCapture&&event.at>firstCapture.at)){
   assert.equal(event.source,true,'Home captured pointer left its original chip owner');assert.equal(event.target.tab,source[1],'Home captured pointer target differs');
  }else{
   assert.ok(event.type==='pointermove'&&event.captured===false&&firstCapture&&event.at<=firstCapture.at,'Home outside move requires subsequent observed owner capture');
   assert.notEqual(event.target.tab,source[1],'Home pre-capture target contradicts source flag');assert.deepEqual(event.target,event.hit,'Home pre-capture move must retain its actual DOM hit');
  }
 }
 assert.equal(down.button,0);assert.equal(up.button,0);assert.equal(up.buttons,0);assert.deepEqual(native(down),a);assert.deepEqual(native(up),b);
 let lastPost=0;for(const event of moves){const point=native(event),index=row.posted.findIndex((post,index)=>index>=Math.max(1,lastPost)&&index<=16&&post.x===point.x&&post.y===point.y);assert.ok(index>=1,'Home pointer move differs from its native path');lastPost=index;}
 const current=up.destination;assert.equal(current?.kind,destination.kind);assert.equal(current.id,destination.id);for(const key of ['unique','connected','enabled','visible','hit'])assert.equal(current[key],true);assert.equal(typeof current.target,'boolean');assert.ok(inside(up,current.bounds));
 const key=destination.kind==='tab'?'tab':'room';assert.equal(up.hit?.[key],destination.id);assert.equal(up.hit.connected,true);assert.equal(up.target?.connected,true);
 if(up.captured)assert.equal(up.source,true,'Home captured release must target its original owner');
 if(up.source){assert.equal(up.sourceCurrent,true);assert.equal(up.sourceConnected,true);assert.equal(up.target.tab,source[1]);assert.equal(current.target,false);}
 else{assert.equal(current.target,true);assert.equal(up.target[key],destination.id);assert.notEqual(up.target.tab,source[1]);}
}
module.exports=async function homeSmoke({app,win,browser,desktopService,libraryService,js,until,nativeInput,capture,flush,config,mode,report,expectedVersion='6.0.65'}){
 assert.equal(process.platform,'darwin');assert.ok(['6.0.65'].includes(expectedVersion));assert.equal(app.getVersion(),expectedVersion);
 const bank=desktopService.bank,original=copy(bank.snapshot()),globals=copy(bank.global),originalPrefs=await js('MouseTest.prefs()'),room='desk-5',target='desk-1',initialIds=new Set(Object.keys(bank.members)),fixtureIds=[];
 const facts=report.checks.homeOverview={schema:1,fixtureOnly:true,actualCGEvent:true,afterRelaunch:mode==='read',room,source:original.active,views:[],cachedImages:[],nativeInputs:[],drags:[],contextMenus:[],lifecycle:{},restored:false};
 const driver=require('./mouse-645-account-smoke.cjs'),hit=require('./mouse-smoke-hit-target.cjs').nativeHitTarget;
 const click=async selector=>{await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"center",inline:"nearest"})');return driver.postNativeClick({selector,win,nativeInput,js,until,ledger:facts.nativeInputs,settlePresentation:()=>driver.nativeClickPresentation({selector,win,browser,js})});};
 const snapshot=async()=>{
  const state=browser.state(),tabs=state.desktops.items.flatMap(d=>d.tabs);
  const pages=[];for(const tab of [...browser.tabs.values()].sort((a,b)=>a.id.localeCompare(b.id)))pages.push({id:tab.id,webContentsId:tab.view.webContents.id,navigationEpoch:tab.navigationEpoch||0,...await tab.view.webContents.executeJavaScript('({url:location.href,timeOrigin:performance.timeOrigin,fixture:globalThis.mouse660Fixture===true})')});
  return{active:bank.active,ids:tabs.map(tab=>tab.id).sort(),members:Object.fromEntries(tabs.map(tab=>[tab.id,bank.members[tab.id]]).sort((a,b)=>a[0].localeCompare(b[0]))),pages,layouts:bank.items.map(d=>({id:d.id,tree:copy(d.layout.tree),slots:copy(d.layout.slots),pins:L.pins(d.layout),order:[...d.layout.tabOrder]})),ui:await js('(()=>{const m=MouseTest.model;return{desktopId:m.desktopId,classic:m.classicTabId,homeOpen:document.querySelector("#desktop-tray").open}})()')};
 };
 const roomLayout=value=>value.layouts.find(item=>item.id===room),chip=id=>'.desk-tab-chip[data-tab="'+id+'"]';
 const order=()=>js('Array.from(document.querySelectorAll(".desk-peek-tabs>.desk-tab-chip"),chip=>chip.dataset.tab)');
 const open=async()=>{await click('#desktops-button');await until(()=>js('document.querySelector("#desktop-tray").dataset.motion==="open"'),'Home motion settled');await click('[data-desk="'+room+'"] .desk-preview-button');await until(()=>js('document.querySelector(".desk-preview-room-grid")?.children.length===12'),'Home capacity grid visible');};
 const close=async()=>{await click('#desks-close');await until(()=>js('document.querySelector("#desktop-tray").hidden&&!MouseTest.desktopUI.holdsNative&&!document.querySelector(".mouse-floating-snapshot")'),'Home native surfaces released');};
 const readyHome=()=>waitForHome({read:()=>js('('+readHome.toString()+')()'),until,record:facts.readiness={}});
 async function failureDiagnostics(){
  // Read the already failed fixture before cleanup. No focus, input, layout,
  // recapture of guests or acceptance retry is permitted in this path.
  const diagnostics=facts.failureDiagnostics={diagnosticOnly:true,startedAt:Date.now()};
  const read=async(name,operation,limit=1500)=>{let timer,active=true;try{
   const value=await Promise.race([Promise.resolve().then(()=>operation(()=>active)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('Home failure diagnostic timed out: '+name),{name:'DiagnosticTimeout'})),limit);})]);
   if(active)diagnostics[name]=value;
  }catch(error){diagnostics[name]={error:{name:error.name,message:error.message}};}finally{active=false;clearTimeout(timer);}};
  await Promise.all([
   read('dom',()=>js('({home:('+readHome.toString()+')(),backdrop:MouseTest.desktopUI.diagnostics(),gesture:MouseTest.desktopUI.gesture?.diagnostics?.()})')),
   read('cache',()=>({active:bank.active,locked:desktopService.previews.locked,disposed:desktopService.previews.disposed,generation:desktopService.previews.generation,pending:desktopService.previews.pending.size,entries:fixtureIds.map(id=>{const entry=desktopService.previews.cache.get(id),tab=browser.tabs.get(id);return{id,room:bank.members[id]||'',live:!!tab,visible:tab?.visible===true,navigationEpoch:tab?.navigationEpoch||0,entry:entry?{valid:!!desktopService.previews.valid(id,entry),samePage:entry.page===tab,room:entry.desk,url:entry.url,epoch:entry.epoch,width:entry.width,height:entry.height,capturedAt:entry.capturedAt,bitmapBytes:entry.bitmap?.length||0,srcLength:entry.src?.length||0,srcSha256:entry.src?sha(Buffer.from(entry.src)):''}:null};})})),
   read('image',async active=>{const image=await win.webContents.capturePage();if(!active())return null;const bytes=image.toPNG(),size=image.getSize(),name=mode+'-home-failure.png';if(bytes.length>32*1024*1024)throw Error('Home failure PNG exceeds diagnostic limit');await fs.writeFile(path.join(config.output,name),bytes);return{name,size:bytes.length,sha256:sha(bytes),width:size.width,height:size.height,source:'installed shell WebContents.capturePage',diagnosticOnly:true};},3000)
  ]);
  diagnostics.finishedAt=Date.now();
 }
 async function inspectContext(selector,id,pane,expected){
  const service=libraryService.contextMenu,before=await snapshot(),previousMenu=service.lastMenu;let previous,presentation;
  await until(async()=>{presentation=await driver.nativeClickPresentation({selector,win,browser,js});const ready=presentation.ready&&presentation.signature===previous;previous=presentation.ready?presentation.signature:undefined;return ready;},'Home native context target readiness');
  await js(`(()=>{const owner=document.querySelector(${JSON.stringify(selector)}),events=[],record=e=>events.push({type:e.type,trusted:e.isTrusted,matches:owner===e.target||owner.contains(e.target),x:e.clientX,y:e.clientY});document.addEventListener('contextmenu',record,true);globalThis.__mouse662HomeContext={events,dispose(){document.removeEventListener('contextmenu',record,true);delete globalThis.__mouse662HomeContext;}};})()`);
  const bounds=win.getContentBounds(),zoom=win.webContents.getZoomFactor(),clientPoint={x:presentation.hit.x,y:presentation.hit.y},point={x:Math.round(bounds.x+clientPoint.x*zoom),y:Math.round(bounds.y+clientPoint.y*zoom)},row={selector,source:'CGEvent',pid:process.pid,clientPoint,point,contentBounds:bounds,zoom,expected,before,events:[]};facts.contextMenus.push(row);
  try{
   row.posted=nativeInput.testRightClick(point.x,point.y);assert.equal(row.posted,true);
   await until(()=>service.lastMenu!==previousMenu&&service.lastTarget?.id===id&&service.lastTarget?.pane===pane,'Home actual native context menu');
   row.events=await js('__mouse662HomeContext.events.slice()');assert.ok(row.events.some(event=>event.type==='contextmenu'&&event.trusted&&event.matches));row.target=service.lastTarget;
   const describe=item=>({id:item.id,label:item.label,type:item.type,checked:item.checked,enabled:item.enabled});row.items=service.lastMenu.items.filter(item=>item.type!=='separator').map(describe);
   row.layouts=service.lastMenu.getMenuItemById('mouse-context-grid').submenu.items.map(describe);
   const toggle=row.items.find(item=>item.id==='mouse-context-tray-notifications');assert.ok(toggle&&toggle.type==='checkbox'&&toggle.checked&&toggle.enabled);assert.equal(row.layouts.length,10);assert.deepEqual(row.layouts.filter(item=>item.checked).map(item=>item.id),[expected]);
   assert.equal(row.layouts.find(item=>item.id==='mouse-context-layout-custom').enabled,false);
  }finally{service.lastMenu?.closePopup(win);await js('__mouse662HomeContext.dispose();true');}
  row.after=await snapshot();assert.deepEqual(row.after,before);
 }
 async function drag(from,to){
  let previous;await until(async()=>{const state=await driver.nativeClickPresentation({selector:from,win,browser,js}),ready=state.ready&&state.signature===previous;previous=state.ready?state.signature:undefined;return ready;},'Home drag source readiness');
  const {points,witness}=await js(`(${observeHomeDrag.toString()})(${JSON.stringify(from)},${JSON.stringify(to)},${hit.toString()})`);
  const bounds=win.getContentBounds(),zoom=win.webContents.getZoomFactor(),row={from,to,source:'CGEvent',pid:process.pid,points,witness,contentBounds:bounds,zoom,posted:[],events:[]};facts.drags.push(row);
  const point=p=>({x:Math.round(bounds.x+p.x*zoom),y:Math.round(bounds.y+p.y*zoom)}),a=point(points.a),b=point(points.b),post=(p,phase)=>{const posted=nativeInput.testMouse(p.x,p.y,phase);row.posted.push({...p,phase,posted});assert.equal(posted,true);};
  // Posting the final drag and sleeping does not acknowledge its delivered
  // button state. Keep that actual endpoint and the release within one existing
  // 15s release budget; the finally block still sends exactly one mouse-up.
  const releaseBoundary=()=>{if(!row.releaseBoundary){const startedAt=Date.now();row.releaseBoundary={startedAt,budgetMs:15000,deadline:startedAt+15000};}return row.releaseBoundary;},
   withinRelease=async(check,label)=>{const boundary=releaseBoundary(),remaining=boundary.deadline-Date.now(),expired=()=>Error('Desktop native fixture timeout: '+label);if(remaining<=0)throw expired();return until(async()=>{if(Date.now()>=boundary.deadline)throw expired();const value=await check();if(Date.now()>=boundary.deadline)throw expired();return value;},label,remaining);};
  let failure;
  try{
   const pointer=nativeInput.testPointer(a.x,a.y);assert.equal(pointer.postAccess,true);assert.equal(pointer.warpResult,0);await until(()=>js('document.querySelector('+JSON.stringify(from)+').matches(":hover")'),'Home real drag hover');post(a,0);
   for(let index=1;index<=16;index++){post({x:Math.round(a.x+(b.x-a.x)*index/16),y:Math.round(a.y+(b.y-a.y)*index/16)},1);await sleep(25);if(index===2)await until(()=>js('!!document.querySelector(".desk-chip-ghost")'),'Home native drag ghost');}
   await withinRelease(async()=>{const observation=await js('__mouse662HomeDrag.heldEndpoint('+JSON.stringify(b)+','+JSON.stringify(bounds)+','+JSON.stringify(zoom)+')');row.releaseBoundary.lastEndpoint=observation;return observation.ready===true;},'Home delivered held drag endpoint');
   row.releaseBoundary.heldAt=Date.now();
  }catch(error){failure=error;}
  finally{
   const boundary=releaseBoundary();
   try{post(b,2);boundary.upPostedAt=Date.now();await withinRelease(()=>js('__mouse662HomeDrag.events.some(event=>event.type==="pointerup")'),'Home trusted drag release');}
   catch(error){boundary.releaseFailure={name:error.name,message:error.message};failure??=error;}
   finally{try{Object.assign(row,await js('(()=>{try{return __mouse662HomeDrag.read();}finally{__mouse662HomeDrag.dispose();}})()'));}catch(error){boundary.observationFailure={name:error.name,message:error.message};failure??=error;}}
  }
  if(failure)throw failure;
  assertHomeDrag(row,process.pid);
 }
 let failure;
 try{
  assert.equal(bank.items.find(item=>item.id===room).layout.tabOrder.length,0);assert.equal(bank.items.find(item=>item.id===target).layout.tabOrder.length,0);
  facts.original=await snapshot();await js('MouseTest.switchDesktop('+JSON.stringify(room)+')');
  for(let index=0;index<6;index++){const value=await js('MouseTest.openPage('+JSON.stringify(config.url+'#home-'+index)+')');fixtureIds.push(value.id);}
  await until(()=>fixtureIds.every(id=>{const tab=browser.tabs.get(id);return tab&&!tab.loading&&!tab.error;}),'Home owned HTTP pages loaded');
  for(const [index,id]of fixtureIds.entries()){const tab=browser.tabs.get(id);assert.equal(await tab.view.webContents.executeJavaScript('globalThis.mouse660Fixture===true'),true);await tab.view.webContents.executeJavaScript('document.title='+JSON.stringify('Mouse62 Home window '+index));}
  const tree={axis:'x',ratio:.63,a:{id:'p1'},b:{axis:'y',ratio:.39,a:{id:'p2'},b:{id:'p3'}}},slots=Object.fromEntries(['p1','p2','p3'].map((pane,index)=>[pane,fixtureIds[index]]));
  await js(`(()=>{const m=MouseTest.model;m.classicTabId='';m.tree=${JSON.stringify(tree)};m.slots=${JSON.stringify(slots)};m.active='p2';MouseTest.renderTree();MouseTest.applySide();return MouseTest.save()})()`);await flush();
  facts.prepared=await snapshot();facts.fixtureIds=[...fixtureIds];const removed=fixtureIds[0],removedPage=browser.tabs.get(removed).view.webContents;
  await click('.pane[data-pane="p1"] [data-pane-action="remove"]');await until(()=>removedPage.isDestroyed()&&!browser.tabs.has(removed),'Home pane close destroys only its page');await js('MouseTest.pinPane("p2",true)');await flush();
  const initial=await snapshot(),layout=roomLayout(initial),outside=fixtureIds.slice(3);assert.equal(L.leaves(layout.tree).length,2);assert.equal(layout.pins.p2,fixtureIds[1]);facts.lifecycle.paneClose={id:removed,destroyed:removedPage.isDestroyed(),after:initial};
  for(const theme of ['dark','light']){
   await js('MouseTest.setTheme('+JSON.stringify(theme)+')');await flush();const before=await snapshot();await open();
   const value=await readyHome();
   assert.equal(value.theme,theme);assert.equal(value.room,room);assertCapacity(value,layout,outside);
   for(const cell of value.cells.filter(cell=>cell.id)){
    const entry=desktopService.previews.cache.get(cell.id),native=browser.tabs.get(cell.id);assert.ok(entry&&desktopService.previews.valid(cell.id,entry));assert.equal(entry.page,native);assert.equal(entry.desk,room);assert.equal(cell.image.src,desktopService.previews.imageSource(cell.id,entry));assert.equal(cell.image.fit,'contain');assert.equal(cell.image.position,'50% 50%');
    const bytes=Buffer.from(cell.image.src.split(',')[1],'base64'),name=mode+'-home-'+theme+'-'+cell.position+'.jpg';assert.ok(bytes.length>0&&bytes.length<=512*1024);assert.equal(bytes.readUInt16BE(0),0xffd8);assert.equal(cell.image.width,entry.width);assert.equal(cell.image.height,entry.height);
    const cached={name,id:cell.id,room,url:entry.url,webContentsId:native.view.webContents.id,navigationEpoch:entry.epoch,capturedAt:entry.capturedAt,source:'DesktopPreviews RAM',size:bytes.length,sha256:sha(bytes),width:entry.width,height:entry.height};await fs.writeFile(path.join(config.output,name),bytes);facts.cachedImages.push(cached);cell.image.cache=name;cell.image.sha256=cached.sha256;delete cell.image.src;
   }
   const opened=await snapshot();assert.deepEqual(opened.layouts,before.layouts);assert.deepEqual(opened.members,before.members);assert.deepEqual(opened.pages,before.pages);assert.equal(opened.active,room);
   await capture('home-'+theme);await close();const after=await snapshot();assert.deepEqual(after,before);facts.views.push({theme,before,opened,after,view:value});
  }
  await js('MouseTest.setTheme("dark")');await inspectContext('.pane[data-pane="p2"] .pane-icon',fixtureIds[1],'p2','mouse-context-layout-custom');await open();const initialOrder=await order();assert.deepEqual(initialOrder,outside);
  await drag(chip(initialOrder.at(-1))+' .desk-chip-select',chip(initialOrder[0])+' .desk-chip-select');const reordered=[initialOrder.at(-1),...initialOrder.slice(0,-1)];await until(async()=>JSON.stringify(await order())===JSON.stringify(reordered),'Home outside chip order');
  facts.lifecycle.reorder={before:initialOrder,after:await order(),state:await snapshot()};assert.deepEqual(roomLayout(facts.lifecycle.reorder.state).tree,layout.tree);assert.deepEqual(roomLayout(facts.lifecycle.reorder.state).slots,layout.slots);assert.deepEqual(roomLayout(facts.lifecycle.reorder.state).pins,layout.pins);
  const moved=reordered.at(-1);await drag(chip(moved)+' .desk-chip-select','[data-desk="'+target+'"]');await until(()=>bank.members[moved]===target,'Home native chip transfer');await until(async()=>(await order()).length===2,'Transferred outside chip disappears');facts.lifecycle.transfer={id:moved,to:target,state:await snapshot(),order:await order()};assert.equal(bank.active,room);
  const closed=(await order())[0],closedPage=browser.tabs.get(closed).view.webContents;await click(chip(closed)+' .desk-chip-close');await until(()=>closedPage.isDestroyed()&&!browser.tabs.has(closed),'Home native chip close');await until(async()=>(await order()).length===1,'Closed outside chip disappears');facts.lifecycle.close={id:closed,destroyed:closedPage.isDestroyed(),state:await snapshot(),order:await order()};
  assert.deepEqual(roomLayout(facts.lifecycle.close.state).tree,layout.tree);assert.deepEqual(roomLayout(facts.lifecycle.close.state).slots,layout.slots);assert.deepEqual(roomLayout(facts.lifecycle.close.state).pins,layout.pins);assert.deepEqual(facts.lifecycle.close.state.pages,initial.pages.filter(page=>page.id!==closed));
  await close();await js('MouseTest.switchDesktop('+JSON.stringify(original.active)+')');await flush();const beforeCreate=await snapshot();await open();const createView=await readyHome();assertCapacity(createView,roomLayout(beforeCreate),facts.lifecycle.close.order);assert.equal(createView.active,original.active);
  // Position11 is a capacity placeholder, not a pre-created real pane.
  for(const cell of createView.cells)if(cell.image){cell.image.sha256=sha(Buffer.from(cell.image.src.split(',')[1],'base64'));delete cell.image.src;}
  await click('.desk-preview-room-grid>.desk-cell[data-position="11"]');await until(()=>js('MouseTest.model.desktopId==='+JSON.stringify(room)+'&&!!MouseTest.model.classicTabId&&!MouseTest.model.switching&&!document.querySelector("#desktop-tray").open'),'Home creates and opens the selected room window');await flush();
  const afterCreate=await snapshot(),createdId=afterCreate.ids.find(id=>!beforeCreate.ids.includes(id)),createdPane=Object.keys(roomLayout(afterCreate).slots).find(pane=>roomLayout(afterCreate).slots[pane]===createdId),created={id:createdId,desk:room,pane:createdPane,position:11};assertCreated(beforeCreate,afterCreate,created,room,original.active);fixtureIds.push(createdId);
  const tab=browser.state().tabs.find(tab=>tab.id===createdId);assert.equal(tab.internal,true);assert.equal(tab.url,'mouse://start');await capture('home-created');facts.creation={before:beforeCreate,view:createView,created,tab:{id:tab.id,internal:tab.internal,url:tab.url,lane:tab.lane},after:afterCreate};
  // The notification is emitted by an owned guest's real title and favicon events.
  // One native click must leave the open Home and activate this exact foreign tab.
  const notified=browser.tabs.get(moved),notificationTitle='(7) Mouse62 owned notification';
  await notified.view.webContents.executeJavaScript(`(()=>{const canvas=document.createElement('canvas');canvas.width=canvas.height=32;const ctx=canvas.getContext('2d');ctx.fillStyle='#c651d8';ctx.fillRect(0,0,32,32);ctx.fillStyle='#fff';ctx.fillRect(9,9,14,14);const link=document.createElement('link');link.rel='icon';link.href=canvas.toDataURL('image/png');document.head.append(link);document.title=${JSON.stringify(notificationTitle)};})()`);
  const notificationSelector='#mouse-notification-tray .notification-tray-window[data-tab="'+moved+'"]';
  await until(()=>js('document.querySelector('+JSON.stringify(notificationSelector)+')?.dataset.count==="7"'),'owned title notification reached tray');await open();
  const notification=await until(()=>js(`(()=>{const node=document.querySelector(${JSON.stringify(notificationSelector)}),image=node?.querySelector('.notification-tray-icon img'),r=node?.getBoundingClientRect(),home=document.querySelector('#desktops-button').getBoundingClientRect(),footer=document.querySelector('#statusbar').getBoundingClientRect(),badge=node?.querySelector('.notification-tray-count').getBoundingClientRect();if(!node||!image?.complete||image.naturalWidth<1||!image.getAttribute('src').startsWith('data:image/'))return null;return{room:node.dataset.room,id:node.dataset.tab,count:Number(node.dataset.count),badge:node.querySelector('.notification-tray-count').textContent,title:node.title,aria:node.getAttribute('aria-label'),image:{src:image.getAttribute('src'),width:image.naturalWidth,height:image.naturalHeight},bounds:{x:r.x,y:r.y,width:r.width,height:r.height},homeBounds:{x:home.x,y:home.y,width:home.width,height:home.height},footerBounds:{x:footer.x,y:footer.y,width:footer.width,height:footer.height},badgeBounds:{x:badge.x,y:badge.y,width:badge.width,height:badge.height},homeOpen:document.querySelector('#desktop-tray').open,insideHome:document.querySelector('#desktop-tray').contains(node),popover:node.parentElement.matches(':popover-open'),homePopover:node.parentElement.dataset.homePopover,iconLoaded:image.dataset.loaded==='true',homeBadgeHidden:document.querySelector('.desktop-total-badge').hidden,homeTitle:document.querySelector('#desktops-button').title}})()`),'owned tray favicon decoded');
  const expectedFavicon=await js('MouseNative.favicon('+JSON.stringify(moved)+')');assert.equal(notification.image.src,expectedFavicon);notification.image.sha256=sha(Buffer.from(notification.image.src));delete notification.image.src;
  assert.equal(notification.id,moved);assert.equal(notification.room,target);assert.equal(notification.count,7);assert.equal(notification.badge,'7');assert.ok(notification.homeOpen&&notification.homeBadgeHidden&&notification.insideHome&&notification.popover&&notification.iconLoaded);assert.equal(notification.homePopover,'true');assert.ok(notification.bounds.x>=notification.homeBounds.x+notification.homeBounds.width);assert.equal(notification.bounds.width,24);assert.equal(notification.bounds.height,24);assert.ok(notification.badgeBounds.y>=notification.footerBounds.y-1&&notification.badgeBounds.y+notification.badgeBounds.height<=notification.footerBounds.y+notification.footerBounds.height+1);
  const beforeNotification=await snapshot();await capture('home-notification');await click(notificationSelector);await until(()=>js('MouseTest.model.desktopId==='+JSON.stringify(target)+'&&MouseTest.model.classicTabId==='+JSON.stringify(moved)+'&&!MouseTest.model.switching&&!document.querySelector("#desktop-tray").open'),'one tray click opens the exact other room window');await flush();
  const afterNotification=await snapshot();assert.equal(afterNotification.active,target);assert.deepEqual(afterNotification.ids,beforeNotification.ids);assert.deepEqual(afterNotification.members,beforeNotification.members);assert.deepEqual(afterNotification.layouts,beforeNotification.layouts);assert.deepEqual(afterNotification.pages,beforeNotification.pages);
  facts.notification={id:moved,room:target,title:notificationTitle,actualGuestTitle:await notified.view.webContents.executeJavaScript('document.title'),selector:notificationSelector,view:notification,before:beforeNotification,after:afterNotification};
  await inspectContext('.pane[data-pane="p0"] .pane-icon',moved,'p1','mouse-context-layout-1');
 }catch(error){failure=error;facts.failure={name:error.name,message:error.message,stack:String(error.stack||'').slice(0,8192)};try{await failureDiagnostics();}catch(diagnosticError){facts.diagnosticFailure={name:diagnosticError.name,message:diagnosticError.message};}throw error;}
 finally{
  try{
   await js('MouseTest.desktopUI.close({immediate:true})');await js('MouseTest.switchDesktop('+JSON.stringify(room)+')');
   for(const pane of Object.keys(bank.current().layout.pinnedPanes||{}))await js('MouseTest.pinPane('+JSON.stringify(pane)+',false)');
   for(const id of fixtureIds)if(bank.members[id])await js('MouseTest.mutateDesktopTabs("close-tab",{id:'+JSON.stringify(id)+'})');
   await js('MouseTest.switchDesktop('+JSON.stringify(original.active)+')');await js('MouseTest.setTheme('+JSON.stringify(originalPrefs.theme)+')');
   bank.items=copy(original.items);bank.members=Object.assign(Object.create(null),original.members);bank.active=original.active;bank.global=copy(globals);bank.recovery=original.recovery?copy(original.recovery):null;bank.historyGroups.clear();bank.historyLiveKey='';desktopService.previews.clear();browser.emit();await flush();
   assert.deepEqual(bank.snapshot(),original);assert.deepEqual(new Set(Object.keys(bank.members)),initialIds);facts.after=await snapshot();assert.deepEqual(facts.after,facts.original);facts.restored=true;
  }catch(error){facts.cleanupFailure={name:error.name,message:error.message};if(!failure)throw error;}
 }
 return facts;
};
module.exports.fixtures={readHome,waitForHome,assertCapacity,assertCreated,observeHomeDrag,assertHomeDrag};
