'use strict';
// Separate641 installed processes. Product actions use OS clicks/keys/drags;
// JavaScript prepares owned documents and only reads the resulting UI/state.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),fsSync=require('node:fs'),path=require('node:path'),http=require('node:http');
const {randomUUID,createHash}=require('node:crypto');
const VERSION=(['darwin','win32'].includes(process.platform)?'6.0.65':'6.0.46'),REPORT='mouse-641-workspace.json';
const sha=value=>createHash('sha256').update(value).digest('hex');

function inputProbe(selector){
 globalThis.__mouse641Input?.dispose();const expected=document.querySelector(selector),events=[],types=['pointerdown','pointermove','pointerup','click','contextmenu','input','change','keydown','keyup','dragstart','dragend','pointercancel'];
 const listener=event=>{if(events.length<300)events.push({type:event.type,trusted:event.isTrusted,matches:!!expected&&(event.target===expected||expected.contains(event.target)),at:Date.now(),x:event.clientX??null,y:event.clientY??null,key:event.key??null});};
 for(const type of types)document.addEventListener(type,listener,true);
 globalThis.__mouse641Input={target:expected,events,dispose(){for(const type of types)document.removeEventListener(type,listener,true);}};
}
function textInputReadback(selector){
 const input=document.querySelector(selector),active=document.activeElement,probe=globalThis.__mouse641Input;
 return{at:Date.now(),exists:!!input,focused:!!input&&active===input,sameTarget:!!input&&probe?.target===input,
  activeElement:active?{id:active.id||'',tagName:active.tagName||'',type:active.type||''}:null,
  value:typeof input?.value==='string'?input.value:null,selectionStart:input?.selectionStart??null,selectionEnd:input?.selectionEnd??null,selectionDirection:input?.selectionDirection??null,
  events:probe?.events.map(event=>({...event}))||[]};
}
async function enterShellText({selector,value,click,webContents,read,until,platform,record}){
 const row={selector,value,source:'native focus, webContents.sendInputEvent and insertText',stage:'click'};record(row);
 const snapshot=async()=>row.current=await read('('+textInputReadback.toString()+')('+JSON.stringify(selector)+')');
 const focused=state=>state.exists&&state.focused&&state.sameTarget;
 const keyIndex=(state,type,key,after=-1)=>state.events.findIndex((event,index)=>index>after&&event.type===type&&event.trusted&&event.matches&&String(event.key).toLowerCase()===key.toLowerCase());
 try{
  row.input=await click(selector);const deadline=Date.now()+12000;
  const wait=async(check,label)=>until(async()=>{const state=await snapshot();return Date.now()<=deadline&&check(state);},label,Math.max(0,deadline-Date.now()));
  row.stage='focus';await wait(focused,'641 text target focus');row.before=row.current;const eventStart=row.before.events.length-1;
  if(row.before.value===''){
   // A fresh control has nothing to clear. Queuing editing shortcuts here can
   // consume the shortcut in the native menu or delete text inserted later.
   row.source='native focus and webContents.insertText';row.preparation='already-empty';row.stage='empty-target';
   await wait(state=>focused(state)&&state.value===''&&state.selectionStart===0&&state.selectionEnd===0,'641 empty text target');row.prepared=row.current;
  }else{
   row.preparation='delivered-clear';row.stage='select-all';for(const type of ['keyDown','keyUp'])webContents.sendInputEvent({type,keyCode:'A',modifiers:[platform==='darwin'?'meta':'control']});
   await wait(state=>{const down=keyIndex(state,'keydown','a',eventStart),up=keyIndex(state,'keyup','a',down);return focused(state)&&down>eventStart&&up>down&&state.selectionStart===0&&state.selectionEnd===state.value.length;},'641 select-all delivered');row.selected=row.current;
   const selectedEnd=row.selected.events.length-1;row.stage='clear';for(const type of ['keyDown','keyUp'])webContents.sendInputEvent({type,keyCode:'Backspace'});
   // An empty field alone is insufficient once clearing keys were queued:
   // their actual delivery must finish before inserting the requested text.
   await wait(state=>{const down=keyIndex(state,'keydown','Backspace',selectedEnd),up=keyIndex(state,'keyup','Backspace',down);return focused(state)&&down>selectedEnd&&up>down&&state.value===''&&state.selectionStart===0&&state.selectionEnd===0;},'641 clearing keys delivered');row.cleared=row.current;row.prepared=row.current;
  }
  const preparedEnd=row.prepared.events.length;row.stage='insert';await webContents.insertText(value);
  await wait(state=>focused(state)&&state.value===value&&state.events.slice(preparedEnd).some(event=>event.type==='input'&&event.trusted&&event.matches),'641 entered text');row.after=row.current;row.events=row.after.events;row.stage='complete';return row;
 }catch(error){row.error={message:error.message,stack:error.stack};try{row.failure=await snapshot();}catch(diagnosticError){row.diagnosticError=diagnosticError.message;}throw error;}
}
function classicDocumentReadback(){return{url:location.href,readyState:document.readyState,index:globalThis.mouse631?.index??null};}
async function waitClassicNativePage({browser,active,expectedURL,index,nativePages,until,readPage}){
 const page=browser.tabs.get(active),wc=page?.view?.webContents;assert.ok(wc,'The activated classic tab must own an actual WebContents');
 const webContentsId=wc.id;let result;
 const actual=()=>{
  if(browser.tabs.get(active)!==page||page.view.webContents!==wc||wc.id!==webContentsId||wc.isDestroyed()||page.loading||page.error||wc.isLoadingMainFrame()||wc.getURL()!==expectedURL)return null;
  const rows=nativePages();return rows.length===1&&rows[0].id===active&&rows[0].webContentsId===webContentsId&&rows[0].url===expectedURL&&rows[0].visible===true&&rows[0].attached===true?rows:null;
 };
 const ready=value=>value?.url===expectedURL&&value.readyState==='complete'&&value.index===index;
 await until(async()=>{
  if(!actual())return false;
  const document=await readPage(page,'('+classicDocumentReadback.toString()+')()');if(!ready(document)||!actual())return false;
  // Readiness of the shell/new native view does not establish a committed
  // destination document. Wait for this exact page's own frames, then re-read
  // its real URL, loading state and native owner before recording/capturing.
  const framed=await readPage(page,'new Promise(resolve=>requestAnimationFrame(first=>requestAnimationFrame(second=>resolve({...('+classicDocumentReadback.toString()+')(),frameTimes:[first,second]}))))');
  const native=actual();if(!native||!ready(framed))return false;
  assert.ok(Array.isArray(framed.frameTimes)&&framed.frameTimes.length===2&&framed.frameTimes.every(Number.isFinite)&&framed.frameTimes[1]>=framed.frameTimes[0]);
  result={native,document:{webContentsId,...framed}};return true;
 },'641 committed classic destination '+expectedURL);
 return result;
}
function gridReadback(){
 const m=MouseTest.model,rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
 const visible=e=>!!e&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&getComputedStyle(e).visibility==='visible';
 return{tree:m.tree,slots:{...m.slots},pinnedPanes:{...m.pinnedPanes},active:m.active,desktopId:m.desktopId,classicTabId:m.classicTabId||'',
  mode:document.documentElement.dataset.viewMode||document.body.dataset.viewMode,
  panes:[...document.querySelectorAll('#stage .pane')].map(p=>{const head=p.querySelector('.pane-head'),address=p.querySelector('.pane-address input'),home=p.querySelector('.home-page');return{id:p.dataset.pane,view:p.dataset.view||'',bounds:rect(p),header:{bounds:rect(head),visible:visible(head),display:getComputedStyle(head).display,opacity:Number(getComputedStyle(head).opacity),visibility:getComputedStyle(head).visibility},address:{bounds:rect(address),visible:visible(address)},home:{visible:visible(home),search:visible(home?.querySelector('.home-query')),favorites:!!home?.querySelector('.favorites-grid'),tabs:[...p.querySelectorAll('.home-open-tabs [data-home-tab]')].map(row=>({id:row.dataset.homeTab,visible:visible(row),bounds:rect(row)}))}};}),
  returnVisible:visible(document.querySelector('#return-to-grid')),gaps:[...document.querySelectorAll('.mouse-drop-insert')].map(e=>({pane:e.dataset.pane,edge:e.dataset.insertEdge,bounds:rect(e),visible:visible(e)}))};
}
function surfaceReadback(){
 const style=e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect();return{backgroundColor:s.backgroundColor,backgroundImage:s.backgroundImage,color:s.color,opacity:Number(s.opacity),backdropFilter:s.backdropFilter,borderColor:s.borderLeftColor,bounds:{x:r.x,y:r.y,width:r.width,height:r.height}};};
 return{theme:MouseTest.model.theme,model:structuredClone(MouseTest.model.appearance),stored:JSON.parse(localStorage.getItem('mouseAppearance')),
  top:style(document.querySelector('.toolbar')),bottom:style(document.querySelector('#statusbar')),workspace:style(document.querySelector('#workspace')),
  settings:style(document.querySelector('#settings-dialog')),selectedPage:document.querySelector('.settings-nav-item[aria-current=page]')?.dataset.settingsPage,
  controls:[...document.querySelectorAll('#settings-dialog [data-surface-field]')].map(e=>({surface:e.dataset.surface,field:e.dataset.surfaceField,value:e.value}))};
}
function libraryReadback(){
 const panel=document.querySelector('#library-dialog'),s=getComputedStyle(panel),r=panel.getBoundingClientRect();
 return{open:panel.open,kind:panel.dataset.kind,theme:MouseTest.model.theme,title:document.querySelector('#library-title')?.textContent||'',
  surface:{backgroundColor:s.backgroundColor,backgroundImage:s.backgroundImage,color:s.color,backdropFilter:s.backdropFilter,borderColor:s.borderLeftColor},bounds:{x:r.x,y:r.y,width:r.width,height:r.height},
  tabs:[...panel.querySelectorAll('[data-library]')].map(e=>({id:e.dataset.library,tone:e.querySelector('.library-glyph')?.dataset.tone,viewBox:e.querySelector('svg')?.getAttribute('viewBox'),paths:e.querySelector('svg')?.children.length||0}))};
}
function logicalTabIds(state,owner){
 // state.tabs is scoped to the active room. Its same-snapshot room inventory
 // also includes internal start tabs and preserves every inactive room.
 assert.ok(owner&&typeof owner.desktopId==='string'&&owner.desktopId&&typeof owner.epoch==='string'&&owner.epoch,'Logical membership needs its original room and profile');
 assert.ok(state&&state.snapshot&&state.desktops&&Array.isArray(state.desktops.items)&&state.desktops.items.length,'Logical membership needs the complete room snapshot');
 assert.equal(state.snapshot.epoch,owner.epoch,'Logical membership keeps the original profile');
 assert.equal(state.desktopId,owner.desktopId,'Logical membership keeps the original room');
 assert.equal(state.desktops.active,state.desktopId,'Native room selection belongs to the same snapshot');
 const idsOf=rows=>{assert.ok(Array.isArray(rows),'Logical tabs must be an array');const ids=rows.map(tab=>{assert.ok(tab&&typeof tab.id==='string'&&tab.id,'Logical tab IDs must be nonempty strings');return tab.id;});assert.equal(new Set(ids).size,ids.length,'Logical tab IDs must be unique');return ids.sort();};
 const rooms=new Set(),all=new Set();let active;
 for(const room of state.desktops.items){
  assert.ok(room&&typeof room.id==='string'&&room.id&&!rooms.has(room.id),'Logical rooms need distinct nonempty IDs');rooms.add(room.id);
  assert.equal(room.active,room.id===state.desktopId,'Exactly the owned room is active');
  const ids=idsOf(room.tabs);for(const id of ids){assert.ok(!all.has(id),'A logical tab belongs to exactly one room');all.add(id);}
  if(room.active)active=ids;
 }
 assert.ok(active&&all.size,'The owned room and its logical membership must exist');
 assert.deepEqual(idsOf(state.tabs),active,'Active native state and full room membership agree');
 return[...all].sort();
}
function observeNativeRetention(browser,observation,references){
 // Keep the complete logical snapshot and every native-map row before testing
 // them: a refused observation is already attached to classic.pending.
 const state=browser.state(),items=state.desktops?.items;
 Object.assign(observation,{at:Date.now(),project:browser.project,nativeCount:browser.tabs.size,
  state:{desktopId:state.desktopId,snapshot:state.snapshot&&{epoch:state.snapshot.epoch,revision:state.snapshot.revision},
   tabs:Array.isArray(state.tabs)?state.tabs.map(tab=>({id:tab.id})):state.tabs,
   desktops:{active:state.desktops?.active,items:Array.isArray(items)?items.map(room=>({id:room.id,active:room.active,tabs:Array.isArray(room.tabs)?room.tabs.map(tab=>({id:tab.id,url:tab.url,internal:tab.internal===true,kind:browser.tabs.has(tab.id)?'native-page':tab.internal===true&&tab.url==='mouse://start'?'internal-start':'logical-only'})):room.tabs})):items}},pages:[]});
 observation.ids=(Array.isArray(items)?items:[]).flatMap(room=>(Array.isArray(room.tabs)?room.tabs:[]).map(tab=>tab.id)).sort();
 const rooms=new Map((Array.isArray(items)?items:[]).flatMap(room=>(Array.isArray(room.tabs)?room.tabs:[]).map(tab=>[tab.id,room.id]))),captured=new Map();
 for(const [key,page]of browser.tabs){
  const wc=page?.view?.webContents,reference=references?references.get(key):{page,wc};
  const row={key,id:page?.id,project:page?.project,roomId:rooms.get(key)??null,requestedURL:page?.url,
   webContentsId:wc?.id,navigationEpoch:page?.navigationEpoch===undefined?0:page.navigationEpoch,
   loading:page?.loading,error:page?.error,samePage:!!reference&&page===reference.page,sameWebContents:!!reference&&wc===reference.wc};
  observation.pages.push(row);captured.set(key,{page,wc});
  try{row.destroyed=wc.isDestroyed();row.url=row.destroyed?null:wc.getURL();row.mainFrameLoading=row.destroyed?null:wc.isLoadingMainFrame();}
  catch(error){row.observationError={message:error.message};throw error;}
 }
 observation.pages.sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);return captured;
}
function assertNativeObservation(observation,owner,scope){
 assert.deepEqual({platform:scope.platform,version:scope.version},{platform:'win32',version:'6.0.65'},'Native retention belongs to actual Windows65');
 assert.ok(Number.isSafeInteger(scope.pid)&&scope.pid>0&&Number.isSafeInteger(scope.shellWebContentsId)&&scope.shellWebContentsId>0,'Native retention needs the actual process and shell');
 const ids=logicalTabIds(observation.state,owner),rooms=new Map(observation.state.desktops.items.flatMap(room=>room.tabs.map(tab=>[tab.id,room.id]))),native=new Map();
 assert.ok(Number.isSafeInteger(observation.at)&&observation.at>0&&Number.isSafeInteger(observation.state.snapshot.revision)&&observation.state.snapshot.revision>0,'Native retention needs an actual same-snapshot observation');
 assert.equal(typeof observation.project,'string');assert.equal(observation.nativeCount,observation.pages.length);assert.ok(observation.pages.length>0,'The whole old native map is required');
 const contents=new Set();
 for(const row of observation.pages){
  assert.ok(typeof row.key==='string'&&row.key&&row.key===row.id&&!native.has(row.key),'Native map keys and page IDs are distinct and unchanged');native.set(row.key,row);
  assert.ok(Number.isSafeInteger(row.webContentsId)&&row.webContentsId>0&&row.webContentsId!==scope.shellWebContentsId&&!contents.has(row.webContentsId),'Native pages own distinct actual WebContents');contents.add(row.webContentsId);
  assert.ok(Number.isSafeInteger(row.navigationEpoch)&&row.navigationEpoch>=0,'Native navigation epoch is an actual integer');
  for(const key of ['loading','mainFrameLoading','destroyed','samePage','sameWebContents'])assert.equal(typeof row[key],'boolean','Actual native '+key+' is boolean');
  assert.equal(row.destroyed,false,'An old native WebContents must remain alive');assert.equal(row.samePage,true,'An old native page object was replaced');assert.equal(row.sameWebContents,true,'An old WebContents object was replaced');assert.equal(row.observationError,undefined);
  for(const key of ['project','requestedURL','url','error'])assert.equal(typeof row[key],'string','Actual native '+key+' is a string');assert.ok(row.requestedURL);
  assert.equal(row.roomId,rooms.get(row.key)??null,'Native page retains its observed room');
  if(row.project===observation.project)assert.ok(rooms.has(row.key),'Every current-project native page belongs to the complete logical inventory');
 }
 for(const room of observation.state.desktops.items)for(const tab of room.tabs){
  assert.equal(typeof tab.internal,'boolean');assert.equal(typeof tab.url,'string');
  assert.equal(tab.kind,native.has(tab.id)?'native-page':tab.internal&&tab.url==='mouse://start'?'internal-start':'logical-only','Logical/native classification comes from the actual map');
 }
 assert.deepEqual(observation.ids,ids);return native;
}
function beginNativeRetention(browser,owner,scope,ledger){
 Object.assign(ledger,{schema:1,source:'browser.tabs + same-snapshot desktop logical state',scope:{...scope},before:{},complete:false});
 const references=observeNativeRetention(browser,ledger.before),before=assertNativeObservation(ledger.before,owner,scope);
 return{owner,scope,ledger,references,before,last:'before'};
}
function checkNativeRetention(browser,retained,phase){
 assert.ok(['after','returned','cleanup'].includes(phase));const observation=retained.ledger[phase]={};
 observeNativeRetention(browser,observation,retained.references);
 const pages=assertNativeObservation(observation,retained.owner,retained.scope),previous=retained.ledger[retained.last];
 assert.deepEqual([...pages.keys()],[...retained.before.keys()],'Opening/returning/closing an internal start tab preserves every old native page');
 assert.equal(observation.project,previous.project);assert.ok(observation.at>=previous.at&&observation.state.snapshot.revision>previous.state.snapshot.revision,'Native retention observations keep their actual order');
 for(const old of previous.pages){
  const row=pages.get(old.key);
  for(const key of ['key','id','project','roomId','requestedURL','webContentsId','navigationEpoch','error'])assert.deepEqual(row[key],old[key],'Every old native page retains '+key);
  assert.ok(!row.mainFrameLoading||old.mainFrameLoading,'The new-tab action must not start another old-page navigation');
  // make() stores the requested target before loadURL. An already-running
  // main-frame load may publish that exact target without another navigation
  // epoch. Loading flags may settle; another URL, error or object is forbidden.
  if(row.url!==old.url)assert.ok(old.mainFrameLoading&&row.url===old.requestedURL,'Only an already-loading native page may complete its exact original target');
 }
 retained.last=phase;return observation;
}
function sameGrid(before,after){for(const key of ['tree','slots','pinnedPanes','desktopId'])assert.deepEqual(after[key],before[key],'Classic navigation preserves grid '+key);}
function assertClassic(value,id){assert.equal(value.classicTabId,id);assert.equal(value.mode,'classic');assert.equal(value.panes.length,1);assert.equal(value.panes[0].id,'p0');assert.equal(value.panes[0].view,'classic');assert.equal(value.returnVisible,true);}
function assertClassicNavigation(kind,before,state,placement){
 assertClassic(state,state.classicTabId);
 if(kind!=='new-tab'){assert.equal(placement,undefined);sameGrid(before,state);return;}
 assert.ok(placement,'The ordinary new tab needs its actual room placement readback');
 for(const [grid,snapshot]of [[before,placement.before],[state,placement.after]]){
  for(const [key,other]of [['tree','tree'],['slots','slots'],['pinnedPanes','pins'],['desktopId','desktopId'],['active','active'],['classicTabId','classic'],['mode','view']])assert.deepEqual(grid[key],snapshot[other],'The placement snapshot belongs to the actual classic navigation '+key);
 }
 placement.result=require('./mouse-665-windows-room-capacity-smoke.cjs').fixtures.assertTransition(placement.before,placement.after,state.classicTabId);
 assert.equal(placement.result.placed,true,'The owned two-pane room places its new third tab');
 assert.deepEqual(placement.idsAfter.slice().sort(),[...placement.idsBefore,state.classicTabId].sort(),'Only the ordinary new tab is created');
}

async function run(ctx){
 const {app,win,browser,store,globalCapture,settingsService,adBlock}=ctx,{screen,nativeImage,Menu}=require('electron');
 const {createFixture,pageHTML,bounded,sleep}=require('./mouse-631-smoke-helpers.cjs'),{screenCropGeometry}=require('./mouse-628-ui-smoke.cjs'),{nativeHitTarget}=require('./mouse-smoke-hit-target.cjs');
 const read=process.argv.includes('--mouse-641-workspace-read'),phase=read?'read':'write',budgetMs=read?90000:240000,startedAt=Date.now();
 const exit=require('./mouse-smoke-exit.cjs')({app,win});let fixture,nativeInput,server,error,part,httpHits,httpHTML,latestMasks=[];const originalMask=browser.mouseCornerMask;browser.mouseCornerMask=function(masks){latestMasks=structuredClone(masks);return originalMask.apply(this,arguments);};
 let facts={schema:1,version:app.getVersion(),platform:process.platform,arch:process.arch,packaged:app.isPackaged,pid:process.pid,profile:path.resolve(app.getPath('userData')),profileIsolated:false,physicalUserDeviceVerified:false,source:'Installed641 OS input, owned HTTP pages, actual display pixels and separate-process persistence',ok:false,restored:false,awaitingRestart:false};
 const save=()=>bounded(fs.writeFile(REPORT,JSON.stringify(facts,null,2)+'\n'),3000,'641 evidence write');
 const watchdog=setTimeout(()=>{facts.error={stage:facts.stage,message:'Mouse651 fixed native budget exceeded'};void save().finally(()=>exit(1));},budgetMs);
 const source=process.platform==='darwin'?'CGEvent':process.platform==='win32'?'User32':'XTest';
 const js=s=>bounded(win.webContents.executeJavaScript(s),10000,'641 shell readback');
 const until=async(check,label,ms=12000)=>{const end=Math.min(startedAt+budgetMs,Date.now()+ms);do{if(await check())return;await sleep(25);}while(Date.now()<end);throw Error('Mouse651 timeout: '+label);};
 const grid=()=>js('('+gridReadback.toString()+')()');
 const nativeScope={platform:process.platform,version:app.getVersion(),pid:process.pid,shellWebContentsId:win.webContents.id};
 const nativePages=()=>[...browser.tabs.values()].filter(page=>page.visible&&page.view.getVisible()).map(page=>({id:page.id,webContentsId:page.view.webContents.id,url:page.view.webContents.getURL(),bounds:{...page.bounds},visible:true,attached:win.contentView.children.includes(page.clipView||page.view)}));
 async function focus(wc=win.webContents){app.focus({steal:true});win.show();win.focus();wc.focus();await until(()=>win.isFocused(),'native641 focus');}
 async function hit(selector,record){const evaluate=record?s=>fixture.pageJS(record,s):js;await evaluate(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({block:'nearest',inline:'nearest'});true`);await fixture.frame();let value;await until(async()=>{value=await evaluate(`(${nativeHitTarget.toString()})(document.querySelector(${JSON.stringify(selector)}),{})`);return value.ready;},'visible641 hit '+selector);const origin=win.getContentBounds(),offset=record?fixture.nativeState(record).bounds:{x:0,y:0};return{x:Math.round(origin.x+offset.x+value.x),y:Math.round(origin.y+offset.y+value.y)};}
 async function click(selector,record){const evaluate=record?s=>fixture.pageJS(record,s):js;await focus(record?.page.view.webContents);const point=await hit(selector,record);await evaluate('('+inputProbe.toString()+')('+JSON.stringify(selector)+')');assert.equal(await nativeInput.testClick(point.x,point.y),true);const row={id:randomUUID(),selector,tabId:record?.id||null,pid:process.pid,source,action:'click',point,at:Date.now()};if(record&&['#ordinary-link','#new-tab-link'].includes(selector)){row.interceptedLink=true;row.linkURL=await evaluate('document.querySelector('+JSON.stringify(selector)+').href');}part.inputs.push(row);await until(async()=>{row.events=await evaluate('__mouse641Input.events');return row.events.some(e=>e.type===(row.interceptedLink?'pointerdown':'click')&&e.trusted&&e.matches);},'native641 click receipt');await fixture.frame();return row;}
 async function key(name){const linux={HOME:'Home',END:'End',ENTER:'Return',ESC:'Escape',DOWN:'Down',UP:'Up',RIGHT:'Right',LEFT:'Left'},at=Date.now();assert.equal(await nativeInput.testKey(process.platform==='linux'?linux[name]:name),true);await fixture.frame();return{key:name,source,pid:process.pid,at};}
 async function text(selector,value){return enterShellText({selector,value,click,webContents:win.webContents,read:js,until,platform:process.platform,record:row=>(part.textInputs||=[]).push(row)});}
 async function capture(scene,{synchronous=false}={}){await fixture.frame();const filename='mouse-641-'+phase+'-'+scene+'.png',display=screen.getDisplayMatching(win.getBounds()),contentBounds=win.getContentBounds();assert.equal(globalCapture.permission(),process.platform==='darwin'?'granted':'not-required');const frame=await bounded(globalCapture.acquire(display),4500,'641 native display');assert.equal(frame.kind,'screen');const full=Buffer.from(frame.base.slice(frame.base.indexOf(',')+1),'base64'),screenPixelSize={width:full.readUInt32BE(16),height:full.readUInt32BE(20)},geometry=screenCropGeometry(display.bounds,contentBounds,screenPixelSize),png=nativeImage.createFromBuffer(full).crop(geometry.cropPixels).toPNG({scaleFactor:1});const row={filename,displayFilename:filename.replace('.png','-display.png'),source:'globalCapture.acquire(display)',kind:frame.kind,backend:frame.backend,pid:process.pid,sha256:sha(png),displaySha256:sha(full),screenPixelSize,pixelSize:{width:png.readUInt32BE(16),height:png.readUInt32BE(20)},display:{bounds:display.bounds,workArea:display.workArea,scaleFactor:display.scaleFactor},contentBounds,...geometry};if(synchronous){fsSync.writeFileSync(filename,png);fsSync.writeFileSync(row.displayFilename,full);}else{await fs.writeFile(filename,png);await fs.writeFile(row.displayFilename,full);}part.captures.push(row);return filename;}
 function layoutStage(name,detail){facts.stage='workspace-layout/'+name;facts.layoutStages||=[];if(facts.layoutStages.length<40)facts.layoutStages.push({stage:name,pid:process.pid,at:Date.now(),...JSON.parse(JSON.stringify(detail))});console.error('MOUSE_641_LAYOUT_STAGE',JSON.stringify({stage:name,pid:process.pid,...detail}));fsSync.writeFileSync(REPORT,JSON.stringify(facts,null,2)+'\n');}
 async function closeSettings(){if(await js('document.querySelector("#settings-dialog").open'))await click('#settings-dialog [data-close-dialog]');}
 async function settings(page){if(!await js('document.querySelector("#settings-dialog").open'))await click('#settings-button');await click('.settings-nav-item[data-settings-page="'+page+'"]');await until(()=>js(`document.querySelector('.settings-nav-item[aria-current="page"]')?.dataset.settingsPage===${JSON.stringify(page)}`),'settings641 category '+page);}
 async function theme(value,label='641-surfaces'){return require('./mouse-665-windows-native-theme.cjs').select(value,{app,read:js,click,until,phase,label,budgetMs:12000,remainingMs:()=>startedAt+budgetMs-Date.now(),record:row=>(part.themeSequences||=[]).push(row)});}
 async function contextCheck(record,id){
  await focus(record.page.view.webContents);const selector='#blank-drag',point=await hit(selector,record),evaluate=s=>fixture.pageJS(record,s);await evaluate('('+inputProbe.toString()+')('+JSON.stringify(selector)+')');
  const original=Menu.prototype.popup,row={pid:process.pid,source,id,point,tabId:record.id,url:record.page.view.webContents.getURL(),items:[],keys:[],shownAt:null,closedAt:null};let menu;
  Menu.prototype.popup=function(options){if(options.window===win){menu=this;row.items=this.items.map(item=>({id:item.id||'',type:item.type,label:item.label,enabled:item.enabled,visible:item.visible,checked:item.checked}));this.once('menu-will-show',()=>{row.shownAt=Date.now();});this.once('menu-will-close',()=>{row.closedAt=Date.now();});}return original.apply(this,arguments);};
  try{assert.equal(await nativeInput.testRightClick(point.x,point.y),true);await until(()=>menu&&row.shownAt!==null,'actual641 context menu');row.events=await evaluate('__mouse641Input.events');assert.ok(row.events.some(e=>e.type==='contextmenu'&&e.trusted&&e.matches));const enabled=row.items.filter(item=>item.enabled&&item.visible&&item.type!=='separator'),index=enabled.findIndex(item=>item.id===id);assert.ok(index>=0);row.item=enabled[index];assert.equal(row.item.type,'checkbox');row.keys.push(await key('HOME'));for(let i=0;i<index;i++)row.keys.push(await key('DOWN'));row.keys.push(await key('ENTER'));await until(()=>row.closedAt!==null,'641 native context closes');return row;}finally{Menu.prototype.popup=original;if(menu&&row.closedAt===null)menu.closePopup(win);}
 }
 try{
  assert.equal(process.env.CI,'true');assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),VERSION);assert.equal(path.resolve(app.getPath('userData')),path.resolve(process.env.MOUSE_TEST_PROFILE||''));
  await until(()=>js('document.documentElement.dataset.mouseReady==="true"&&!!MouseTest'),'641 shell ready');
  if(read){facts=JSON.parse(await fs.readFile(REPORT));assert.equal(facts.version,VERSION);assert.equal(facts.awaitingRestart,true);assert.notEqual(facts.pid,process.pid);assert.equal(facts.profile,path.resolve(app.getPath('userData')));}
  facts.profileIsolated=true;part={pid:process.pid,budgetMs,startedAt,inputs:[],captures:[]};facts[read?'restart':'write']=part;
  const cacheBytes=await fs.readFile('mouse-641-adblock-cache.json'),cache=JSON.parse(cacheBytes);assert.equal(cache.synthetic,true);assert.equal(cache.version,VERSION);assert.equal(cache.profile,facts.profile);part.cache={seedSha256:sha(cacheBytes),records:[]};for(const record of cache.records){const raw=await fs.readFile(path.join(facts.profile,record.profileRelative));assert.equal(sha(raw),record.sha256);part.cache.records.push({source:record.source,sha256:sha(raw),textSha256:JSON.parse(raw).sha256});}
  nativeInput=ctx.nativeInput||(process.platform==='darwin'?require('./mouse-native-menu.node'):process.platform==='win32'?require('./mouse-windows-input.cjs').createWindowsInput():require('./mouse-linux-input.cjs').createLinuxInput());fixture=await createFixture({...ctx,nativeInput},'workspace641-'+phase,budgetMs);
  const hits=httpHits=[],html=httpHTML=new Map(),ads=require('./mouse-665-windows-retained-639-adblock-smoke.cjs').fixtures;let base,externalBase;
  server=http.createServer((request,response)=>{const url=new URL(request.url,base||'http://127.0.0.1'),index=/^\/page\/(\d+)\/$/.exec(url.pathname);response.setHeader('Cache-Control','no-store');let body,type='text/html';if(index){body=pageHTML(Number(index[1])).replace('</body>',`<a id="same-site-link" style="position:fixed;left:400px;top:185px" href="${base}/page/3/">Open section within this site</a><a id="ordinary-link" style="position:fixed;left:200px;top:185px" href="${externalBase}/page/3/">Open ordinary owned link</a><a id="new-tab-link" style="position:fixed;left:20px;top:185px" href="${externalBase}/page/2/" target="_blank">Open owned page in new tab</a><button id="window-open-link" style="position:fixed;left:20px;top:215px" onclick="window.open('${externalBase}/page/5/','_blank')">Open owned window</button><div id="blank-drag" style="position:fixed;left:30px;top:240px;width:150px;height:55px;background:#e1e7ed"></div></body>`);html.set(url.pathname,body);}else if(url.pathname===ads.PREFIX+'page'){body=ads.fixturePage().replace('</body>','<div id="blank-drag" style="position:fixed;left:300px;top:260px;width:140px;height:55px;background:#e1e7ed"></div></body>');html.set(url.pathname,body);}else if(url.pathname===ads.PREFIX+'allowed-script.js'){body=ads.SCRIPT.allowed;type='application/javascript';}else if(url.pathname===ads.PREFIX+'advertising-script.js'){body=ads.SCRIPT.advertising;type='application/javascript';}else{response.writeHead(404);response.end();return;}hits.push({sequence:hits.length+1,path:url.pathname,token:url.searchParams.get('token'),method:request.method,at:Date.now(),sha256:sha(body)});response.writeHead(200,{'Content-Type':type,'Content-Length':Buffer.byteLength(body)});response.end(body);});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;externalBase='http://localhost:'+server.address().port;part.origin=base;part.externalOrigin=externalBase;
  const exceptions=()=>js('MouseNative.adBlockExceptions("state")');
  if(read){
   part.surfaces=await js('({model:MouseTest.model.appearance,stored:JSON.parse(localStorage.getItem("mouseAppearance"))})');assert.deepEqual(part.surfaces.model,facts.write.persisted.appearance);assert.deepEqual(part.surfaces.stored,part.surfaces.model);
   part.exceptions=await exceptions();assert.deepEqual(part.exceptions.hosts,facts.write.persisted.exceptions.hosts);assert.equal(settingsService.state().blockAds,true);
   const token=randomUUID(),url=base+ads.PREFIX+'page?token='+token,record=await fixture.open(url,7,{prepare:false}),other=await fixture.open(base+'/page/1/',1);await fixture.setLayout([record,other]);let dom;
   await until(async()=>{dom=await fixture.pageJS(record,'('+ads.pageReadback.toString()+')()');return dom.token===token&&Object.values(dom.settled).every(value=>value!=='pending');},'restarted641 excluded script settles');
   const counts={page:hits.filter(row=>row.token===token&&row.path===ads.PREFIX+'page').length,allowed:hits.filter(row=>row.token===token&&row.path===ads.PREFIX+'allowed-script.js').length,advertising:hits.filter(row=>row.token===token&&row.path===ads.PREFIX+'advertising-script.js').length};ads.assertPage(dom,counts,false);part.network={token,url,dom,counts,native:fixture.nativeState(record)};part.capture=await capture('restored');
  }else{
   const records=[await fixture.open(base+'/page/0/',0),await fixture.open(base+'/page/1/',1)];await fixture.setLayout(records);part.initial=await grid();part.identitiesBefore=await Promise.all(records.map(fixture.identity));
   facts.stage='classic-navigation';const classic={cases:[]};part.classic=classic;
   for(const kind of ['link','blank-link','window-open','new-tab','top-tab']){
    const pending=kind==='new-tab'?{kind,stage:'before',newTabPlacement:{}}:null;if(pending)classic.pending=pending;
    const before=await grid(),beforeIds=new Set(browser.tabs.keys()),capacity=kind==='new-tab'?require('./mouse-665-windows-room-capacity-smoke.cjs').fixtures:null,placement=capacity?pending.newTabPlacement:undefined;
    if(placement){pending.before=before;placement.before=await js('('+capacity.readback.toString()+')()');}
    const retained=placement?beginNativeRetention(browser,placement.before,nativeScope,placement.nativeRetention={}):null;
    if(placement){placement.idsBefore=retained.ledger.before.ids;pending.stage='input';}
    const input=['link','blank-link','window-open'].includes(kind)?await click(kind==='link'?'#ordinary-link':kind==='blank-link'?'#new-tab-link':'#window-open-link',records[0]):await click(kind==='new-tab'?'#new-tab':'.tab-item[data-tab="'+records[1].id+'"] .tab-title');let state;
    if(pending){pending.input=input;pending.stage='after';}
    await until(async()=>{state=await grid();return state.classicTabId&&(kind!=='top-tab'||state.classicTabId===records[1].id);},'native641 classic '+kind);
    if(placement){pending.state=state;placement.after=await js('('+capacity.readback.toString()+')()');placement.idsAfter=checkNativeRetention(browser,retained,'after').ids;}assertClassicNavigation(kind,before,state,placement);
    const active=state.classicTabId;for(const page of browser.tabs.values())if(!beforeIds.has(page.id))fixture.created.push({id:page.id,index:2,desk:fixture.bank.active,page});
    let committed;const linkedIndex={link:3,'blank-link':2,'window-open':5}[kind];
    if(kind==='new-tab'){assert.equal(state.panes[0].home.visible,true);assert.equal(state.panes[0].home.search,true);assert.equal(state.panes[0].home.favorites,true);}
    else if(linkedIndex!==undefined)committed=await waitClassicNativePage({browser,active,expectedURL:externalBase+'/page/'+linkedIndex+'/',index:linkedIndex,nativePages,until,readPage:(page,script)=>fixture.pageJS({page,index:linkedIndex},script)});
    else await until(()=>nativePages().length===1&&nativePages()[0].id===active,'one actual641 native page');
    const row={kind,input,before,active,state,...(placement?{newTabPlacement:placement}:{}),native:committed?.native||nativePages(),document:committed?.document,capture:await capture('classic-'+kind),returnInput:await click(kind==='link'?'[data-window="minimize"]':'#return-to-grid')};if(pending){pending.case=row;pending.stage='returned';}await until(async()=>{row.returned=await grid();return row.returned.mode==='grid'&&!row.returned.classicTabId;},'native641 grid return');if(pending){pending.returned=row.returned;checkNativeRetention(browser,retained,'returned');}row.returnedWindow={visible:win.isVisible(),minimized:win.isMinimized()};assert.equal(row.returnedWindow.visible,true);assert.equal(row.returnedWindow.minimized,false);sameGrid(state,row.returned);row.identities=await Promise.all(records.map(fixture.identity));for(let i=0;i<records.length;i++)fixture.assertIdentity(part.identitiesBefore[i],row.identities[i]);classic.cases.push(row);
    if(placement){
     // After observing the real three-pane return, reset only this fixture's
     // new tab and layout before the independent native split/reorder case.
     pending.stage='cleanup';placement.cleanup={closedId:active};await js(`MouseTest.mutateDesktopTabs('close-tab',{id:${JSON.stringify(active)}})`);await until(()=>!logicalTabIds(browser.state(),placement.before).includes(active),'owned new tab closes');await fixture.setLayout(records);
     placement.cleanup.idsAfter=checkNativeRetention(browser,retained,'cleanup').ids;placement.cleanup.grid=await grid();placement.cleanup.identities=await Promise.all(records.map(fixture.identity));
     assert.deepEqual(placement.cleanup.idsAfter,placement.idsBefore);sameGrid(before,placement.cleanup.grid);for(let i=0;i<records.length;i++)fixture.assertIdentity(part.identitiesBefore[i],placement.cleanup.identities[i]);
     retained.ledger.complete=true;delete classic.pending;
    }
   }
   facts.stage='gap-insertion-and-empty-pane';part.layout=await require('./mouse-641-layout-flow.cjs')({ctx,fixture,records,part,grid,click,key,hit,capture,nativeInput,source,until,js,inputProbe,stage:layoutStage,remainingMs:()=>Math.max(1,startedAt+budgetMs-Date.now()),insertionMode:'placed-tab-reorder',selectTheme:value=>theme(value,'641-header'),ownerScope:{platform:process.platform,version:app.getVersion()}});
   facts.stage='site-exceptions';await closeSettings();const token=randomUUID(),adURL=base+ads.PREFIX+'page?token='+token,adRecord=await fixture.open(adURL,7,{prepare:false});await fixture.setLayout([adRecord,records[1]]);
   await settings('privacy');const enableInput=await click('[data-setting="blockAds"]');await settingsService.flush();await until(()=>adBlock.state().enabled&&adBlock.state().phase==='ready','641 synthetic filters ready',15000);await closeSettings();
   async function networkCase(name,blocked){const token=randomUUID(),url=base+ads.PREFIX+'page?token='+token;await browser.command('navigate',{id:adRecord.id,url});await until(()=>!adRecord.page.loading,'owned641 page load');let dom;await until(async()=>{dom=await fixture.pageJS(adRecord,'('+ads.pageReadback.toString()+')()');return dom.token===token&&Object.values(dom.settled).every(value=>value!=='pending');},'owned641 ad script settles');const counts={page:hits.filter(row=>row.token===token&&row.path===ads.PREFIX+'page').length,allowed:hits.filter(row=>row.token===token&&row.path===ads.PREFIX+'allowed-script.js').length,advertising:hits.filter(row=>row.token===token&&row.path===ads.PREFIX+'advertising-script.js').length};ads.assertPage(dom,counts,blocked);return{name,token,url,blocked,dom,counts,native:fixture.nativeState(adRecord),state:await exceptions(),capture:await capture('adblock-'+name)};}
   const exclusion={enableInput,cases:[await networkCase('blocked',true)]};part.exclusions=exclusion;
   exclusion.contextOff=await contextCheck(adRecord,'mouse-context-adblock');assert.equal(exclusion.contextOff.item.checked,true);await until(async()=>(await exceptions()).hosts.includes('127.0.0.1'),'native context excludes current site');exclusion.cases.push(await networkCase('context-excluded',false));
   exclusion.contextOn=await contextCheck(adRecord,'mouse-context-adblock');assert.equal(exclusion.contextOn.item.checked,false);await until(async()=>!(await exceptions()).hosts.includes('127.0.0.1'),'native context enables current site');exclusion.cases.push(await networkCase('context-enabled',true));
   await settings('privacy');exclusion.url=await text('#settings-adblock-exception-url','https://LOCALHOST:443/owned?path=one');exclusion.addURL=await click('#settings-adblock-exception-add');await until(async()=>(await exceptions()).hosts.includes('localhost'),'settings641 canonical URL exclusion');await closeSettings();exclusion.cases.push(await networkCase('host-isolation',true));await settings('privacy');
   exclusion.openChooser=await click('#settings-adblock-exception-tab');exclusion.chooseTab=await click('#choice-dialog [data-value="'+adRecord.id+'"]');exclusion.addTab=await click('#settings-adblock-exception-add-tab');await until(async()=>(await exceptions()).hosts.includes('127.0.0.1'),'settings641 chooses existing tab');exclusion.settingsCapture=await capture('adblock-settings');exclusion.saved=await exceptions();await closeSettings();exclusion.cases.push(await networkCase('settings-excluded',false));
   facts.stage='theme-surfaces-and-library';part.surfaces=[];part.library=[];let previousOther=null;
   for(const color of ['light','dark']){
    const themeSelection=await theme(color);await settings('surfaces');const row={theme:color,themeSelection,before:await js('('+surfaceReadback.toString()+')()'),inputs:[]};part.surfaces.push(row);
    for(const [name,preset,mode]of [['top','violet','gradient'],['bottom','forest','solid'],['workspace','sand','gradient']]){row.inputs.push(await click('[data-surface="'+name+'"][data-surface-preset="'+preset+'"]'));row.inputs.push(await click('[data-surface="'+name+'"][data-surface-mode="'+mode+'"]'));if(name!=='workspace'){const selector='#surface-'+name+'-opacity',input=await click(selector),keys=[await key('END')];for(let i=0;i<(color==='light'?2:4);i++)keys.push(await key('LEFT'));row.inputs.push({range:selector,input,keys});}}
    row.after=await js('('+surfaceReadback.toString()+')()');assert.equal(row.after.model.surfaces[color].top.mode,'gradient');assert.equal(row.after.model.surfaces[color].bottom.mode,'solid');assert.deepEqual(row.after.stored,row.after.model);if(previousOther)assert.deepEqual(row.after.model.surfaces.light,previousOther);previousOther=row.after.model.surfaces.light;row.capture=await capture('surfaces-'+color);await closeSettings();row.corners=await require('./mouse-641-surface-corners.cjs')({ctx,row,fixture,capture,js,until,masks:()=>latestMasks});
    for(const kind of ['bookmarks','history','downloads']){const input=await click(kind==='bookmarks'?'#footer-library [data-action=bookmarks]':kind==='history'?'#history-button':'#downloads-button');await until(()=>js('document.querySelector("#library-dialog").open'),'641 library opens');const state=await js('('+libraryReadback.toString()+')()');assert.equal(state.open,true);assert.equal(state.kind,kind);assert.ok(state.title.trim());assert.ok(state.tabs.every(tab=>tab.viewBox==='0 0 24 24'&&tab.paths>0&&tab.tone));part.library.push({theme:color,kind,input,state,settingsSurface:row.after.settings,capture:await capture('library-'+kind+'-'+color)});await click('#library-close');}
   }
   part.persisted={appearance:await js('MouseTest.model.appearance'),exceptions:await exceptions()};assert.deepEqual(part.persisted.exceptions.hosts,['127.0.0.1','localhost']);await settingsService.flush();await store.queue;
   // The regression is specifically an ordinary in-site section: actual OS
   // click must navigate the existing WebContents instead of allocating a tab.
   // Use an expendable owned page so the two original live pages keep identity.
   facts.stage='same-site-navigation';
   const local=await fixture.open(base+'/page/4/',4,{prepare:false});
   await fixture.setLayout([local,records[1]]);
   const beforeSameSite={id:local.id,url:local.page.view.webContents.getURL(),webContentsId:local.page.view.webContents.id,tabs:[...browser.tabs.keys()].sort()};
   await focus(local.page.view.webContents);
   const sameSitePoint=await hit('#same-site-link',local);
   assert.equal(await nativeInput.testClick(sameSitePoint.x,sameSitePoint.y),true);
   await until(()=>local.page.view.webContents.getURL()===base+'/page/3/'&&!local.page.loading,'native641 in-site section stays in its tab');
   assert.deepEqual([...browser.tabs.keys()].sort(),beforeSameSite.tabs,'In-site link must not create a new tab');
   assert.equal(local.page.view.webContents.id,beforeSameSite.webContentsId,'In-site link preserves WebContents');
   part.sameSite={before:beforeSameSite,after:{id:local.id,url:local.page.view.webContents.getURL(),webContentsId:local.page.view.webContents.id,tabs:[...browser.tabs.keys()].sort()},point:sameSitePoint,capture:await capture('same-site-section')};
  }
  facts.cleanup=await fixture.cleanup();fixture=null;
  if(!read){await js(`MouseTest.setAppearance(${JSON.stringify(part.persisted.appearance)});MouseFlush()`);await store.queue;assert.deepEqual((await store.get('mouseAppearance')).mouseAppearance,part.persisted.appearance,'The measured surfaces survive fixture cleanup in the native profile');}
  part.completedAt=Date.now();part.elapsedMs=part.completedAt-startedAt;facts.writeComplete=true;facts.awaitingRestart=!read;facts.ok=read;facts.restored=read;
 }catch(cause){error=cause;facts.ok=false;facts.error={stage:facts.stage,message:cause.message,stack:cause.stack};if(part?.classic?.pending){part.classic.pending.failed=true;part.classic.pending.failure={stage:part.classic.pending.stage,message:cause.message};}if(fixture){try{part.failureCapture=await capture('failure');}catch(e){facts.captureError=e.message;}try{facts.failureCleanup=await fixture.cleanup();}catch(e){facts.cleanupError=e.message;}}}
 finally{browser.mouseCornerMask=originalMask;if(server){const file='mouse-641-http-'+phase+'.json',raw=JSON.stringify({schema:1,synthetic:true,version:VERSION,pid:process.pid,origin:part.origin,hits:httpHits,html:Object.fromEntries(httpHTML)},null,2)+'\n';await fs.writeFile(file,raw);part.http={file,sha256:sha(raw)};server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}clearTimeout(watchdog);await save();}
 if(error){console.error('MOUSE_641_WORKSPACE_FAIL',error.stack);return exit(1);}console.log(read?'MOUSE_641_WORKSPACE_NATIVE_PASS':'MOUSE_641_WORKSPACE_WRITE_PASS');return exit(0);
}
module.exports=run;
module.exports.fixtures={inputProbe,textInputReadback,enterShellText,classicDocumentReadback,waitClassicNativePage,gridReadback,surfaceReadback,libraryReadback,logicalTabIds,observeNativeRetention,assertNativeObservation,beginNativeRetention,checkNativeRetention,sameGrid,assertClassic,assertClassicNavigation};
