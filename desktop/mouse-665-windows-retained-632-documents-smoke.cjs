'use strict';
// Installed viewer proof using owned local files. Native UI entry is real;
// native chooser results are injected at the existing dialog boundary so this
// fixture never selects or writes a user's file.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {webContents}=require('electron');
const {createFixtures,hash}=require('./mouse-document-fixtures.cjs');
const {createFixture,pageHTML,bounded,sleep}=require('./mouse-631-smoke-helpers.cjs');
const {nativeHitTarget}=require('./mouse-smoke-hit-target.cjs');
const {readNativeSidebar,nativeSidebarReceipt,sidebarClickTarget,clickNativeSidebar}=require('./mouse-665-windows-retained-632-native-sidebar.cjs');
const {nativeOwnerScope,isCurrentRoomOwner,currentRoomAction}=require('./mouse-665-windows-retained-room-route.cjs');
const documentCategory='#settings-dialog .settings-nav-item[data-settings-page=documents]';

function viewerPDF(){
 const first='BT /F1 14 Tf 24 196 Td (Mouse632 PDF page one) Tj ET\n',second='BT /F1 14 Tf 24 196 Td (Mouse632 PDF page two) Tj ET\n';
 const stream=text=>`<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}endstream`,objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 360 240] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',stream(first),'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 360 240] /Resources << /Font << /F1 4 0 R >> >> /Contents 7 0 R >>',stream(second)];
 let value='%PDF-1.7\n';const offsets=[];for(const [i,object]of objects.entries()){offsets.push(Buffer.byteLength(value));value+=`${i+1} 0 obj\n${object}\nendobj\n`;}const xref=Buffer.byteLength(value);value+='xref\n0 8\n0000000000 65535 f \n'+offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;return Buffer.from(value);
}

// Passive event/handler tracing in the owned shell. It never dispatches input
// or opens a file; a trusted OS click must still reach the existing handler.
function installDocumentInputProbe(){
 if(globalThis.__mouse632DocumentInput)return;
 const events=[],button=document.querySelector('#documents-button'),original=button.onclick,types=['pointerdown','pointerup','mousedown','mouseup','click'],name=e=>e?e.tagName?.toLowerCase()+(e.id?'#'+e.id:''):null;
 function state(){
  const tray=document.querySelector('#desktop-tray'),nora=MouseTest.desktopUI;
  // These button/handler fields always describe the document picker control,
  // including snapshots taken around a click on Nora or another shell control.
  return{timeOrigin:performance.timeOrigin,ready:document.documentElement.dataset.mouseReady,active:name(document.activeElement),focused:document.hasFocus(),settingsOpen:document.querySelector('#settings-dialog').open,settingsModal:document.querySelector('#settings-dialog').matches(':modal'),buttonSelector:'#documents-button',buttonDisabled:button.disabled,buttonConnected:button.isConnected,handlerPresent:typeof original==='function',overlayActive:MouseTest.overlays.active(),documents:[...MouseTest.documentsUI.records.keys()],arrangement:MouseTest.arrangement?.inputDiagnostics?.()??null,nora:{open:tray?.open??null,hidden:tray?.hidden??null,motion:tray?.dataset.motion??null,goal:nora?.motion?.goal??null,isPreparing:nora?.isPreparing??null,holdsNative:nora?.holdsNative??null}};
 }
 function record(phase,event){events.push({phase,type:event.type,at:performance.now(),trusted:event.isTrusted,defaultPrevented:event.defaultPrevented,button:event.button,buttons:event.buttons,x:event.clientX,y:event.clientY,target:name(event.target),path:event.composedPath().slice(0,6).map(name)});if(events.length>80)events.shift();}
 const capture=event=>record('capture',event),bubble=event=>record('bubble',event);
 for(const type of types){document.addEventListener(type,capture,true);document.addEventListener(type,bubble);}
 const handler=function(event){record('handler',event);return original.call(this,event);};button.onclick=handler;
 globalThis.__mouse632DocumentInput={begin(){events.length=0;return state();},snapshot(){return{...state(),events:events.slice()};},dispose(){for(const type of types){document.removeEventListener(type,capture,true);document.removeEventListener(type,bubble);}if(button.onclick===handler)button.onclick=original;delete globalThis.__mouse632DocumentInput;}};
}

// The current room strip contains placed tabs only. An outside document is
// opened through its existing room row, then dragged from its real classic
// header. The production drag controller returns to the saved grid while held.
function currentDocumentState(ownerScope,id){
 if(ownerScope?.platform!=='win32'||ownerScope?.version!=='6.0.65'||globalThis.MouseNative?.platform!=='win32'||globalThis.MouseNative?.version!=='6.0.65')throw Error('Current document route requires the exact Windows65 owner and renderer');
 const m=MouseTest.model,rows=m.state?.tabs||[],source=rows.filter(row=>row.id===id);
 if(!m.ready||document.documentElement.dataset.mouseReady!=='true'||m.switching||m.state?.desktopId!==m.desktopId||source.length!==1||source[0].lane==='side')throw Error('Current document route lost its live room tab');
 const value=source[0];
 return{renderer:{platform:MouseNative.platform,version:MouseNative.version},desktopId:m.desktopId,private:!!m.privateMode,classicTabId:m.classicTabId||'',drag:!!m.swapDrag,prefs:MouseTest.prefs(),ids:rows.map(row=>row.id).sort(),source:{id:value.id,lane:value.lane||'main',documentId:value.documentId||'',url:value.url||'',private:!!value.private}};
}
function currentDocumentDragSource(ownerScope,id,hitTarget){
 if(ownerScope?.platform!=='win32'||ownerScope?.version!=='6.0.65'||globalThis.MouseNative?.platform!=='win32'||globalThis.MouseNative?.version!=='6.0.65')throw Error('Current document drag requires the exact Windows65 owner and renderer');
 if(MouseTest.model.classicTabId!==id||MouseTest.model.swapDrag)throw Error('The owned document must be the classic view before native drag');
 const selector='.pane[data-pane="p0"] .pane-icon',node=document.querySelector(selector),point=hitTarget(node);
 if(!point.ready)throw Error('The classic document header is not a visible native drag target');
 const hit=document.elementFromPoint(point.x,point.y);
 if(!hit||hit.closest('.pane')?.dataset.pane!=='p0'||!hit.closest('.pane-head')||hit.closest('button,input,form,select,a'))throw Error('The classic drag point is not an uncovered noninteractive pane header');
 return{selector,point};
}
async function dragOutsideDocument({ownerScope,id,pane,js,click,until,frame,native,win,facts,roomAction,delay=sleep}){
 const read=()=>js('('+currentDocumentState.toString()+')('+JSON.stringify(ownerScope)+','+JSON.stringify(id)+')'),before=await read();
 assert.equal(before.classicTabId,'');assert.equal(before.drag,false);
 assert.equal(Object.values(before.prefs.slots).includes(id),false,'This route starts with an outside live tab');
 assert.ok(Object.hasOwn(before.prefs.slots,pane),'The exact saved destination pane exists');
 assert.equal(Object.hasOwn(before.prefs.pinnedPanes||{},pane),false,'The destination is not pinned');
 const route=await roomAction({js,click,until,ownerScope,id,action:'open'}),opened=await read();
 assert.equal(opened.classicTabId,id);assert.equal(opened.desktopId,before.desktopId);assert.equal(opened.private,before.private);
 assert.deepEqual(opened.prefs,before.prefs);assert.deepEqual(opened.ids,before.ids);assert.deepEqual(opened.source,before.source);
 const from=await js('('+currentDocumentDragSource.toString()+')('+JSON.stringify(ownerScope)+','+JSON.stringify(id)+',('+nativeHitTarget.toString()+'))'),origin=win.getContentBounds();
 assert.equal(win.isFocused(),true,'Native document drag retains the owned window focus');
 const input={selector:from.selector,action:'drag-classic-tab-into-pane',pane,id,source:'User32',pid:process.pid,from:from.point,origin,route,before,opened,released:false};
 facts.nativeInputs.push(input);await js('__mouse632DocumentInput.begin()');
 const absolute=point=>({x:Math.round(origin.x+point.x),y:Math.round(origin.y+point.y)});
 const start=absolute(from.point),warm={x:from.point.x+12,y:from.point.y},warmScreen=absolute(warm);let release=warmScreen;
 assert.equal(native.testMouse(start.x,start.y,0),true);
 try{
  assert.equal(native.testMouse(warmScreen.x,warmScreen.y,1),true);input.warmup=warm;
  await until(()=>js('MouseTest.model.swapDrag===true&&!MouseTest.model.classicTabId'),'the actual classic-header drag exposes the saved grid while held');await frame();
  input.held=await read();assert.equal(input.held.drag,true);assert.equal(input.held.classicTabId,'');
  assert.equal(input.held.desktopId,before.desktopId);assert.equal(input.held.private,before.private);assert.deepEqual(input.held.prefs,before.prefs);assert.deepEqual(input.held.ids,before.ids);assert.deepEqual(input.held.source,before.source);
  assert.deepEqual(win.getContentBounds(),origin,'Drag coordinates retain the same owned content origin');
  const target=await js('(()=>{const e=document.querySelector('+JSON.stringify('.pane[data-pane="'+pane+'"]')+');if(!e)throw Error("Saved target pane is absent during held drag");const r=e.getBoundingClientRect();return{pane:e.dataset.pane,x:r.x+r.width/2,y:r.y+r.height/2,width:r.width,height:r.height};})()');
  assert.equal(target.pane,pane);assert.ok([target.x,target.y,target.width,target.height].every(Number.isFinite));assert.ok(target.width>68&&target.height>68,'The centre is outside every insertion-edge zone');input.to=target;release=absolute(target);
  for(let n=1;n<=10;n++){const point={x:warm.x+(target.x-warm.x)*n/10,y:warm.y+(target.y-warm.y)*n/10},screen=absolute(point);assert.equal(native.testMouse(screen.x,screen.y,1),true);await delay(25);}
 }finally{assert.equal(native.testMouse(release.x,release.y,2),true);input.released=true;}
 await until(()=>js('!MouseTest.model.swapDrag&&!MouseTest.model.switching&&MouseTest.model.slots['+JSON.stringify(pane)+']==='+JSON.stringify(id)),'native outside document is placed in '+pane);await frame();
 input.after=await read();assert.equal(input.after.classicTabId,'');assert.equal(input.after.drag,false);
 assert.equal(input.after.desktopId,before.desktopId);assert.equal(input.after.private,before.private);assert.deepEqual(input.after.ids,before.ids);assert.deepEqual(input.after.source,before.source);
 for(const key of ['tree','pinnedPanes','aiOpen','aiWidth','aiId','aiSessions'])assert.deepEqual(input.after.prefs[key],before.prefs[key],'Native placement preserves '+key);
 assert.deepEqual(input.after.prefs.slots,{...before.prefs.slots,[pane]:id});assert.equal(input.after.prefs.active,pane);
 input.events=(await js('__mouse632DocumentInput.snapshot()')).events;
 for(const [type,point]of [['pointerdown',from.point],['pointerup',input.to]])assert.ok(input.events.some(event=>event.phase==='capture'&&event.type===type&&event.trusted===true&&Math.abs(event.x-point.x)<=1&&Math.abs(event.y-point.y)<=1),'Actual trusted '+type+' reaches the owned shell point');
 return input;
}

async function closeCurrentDocument({ownerScope,id,js,click,until,roomAction}){
 const before=await js('('+currentDocumentState.toString()+')('+JSON.stringify(ownerScope)+','+JSON.stringify(id)+')');
 if(!Object.values(before.prefs.slots).includes(id))return roomAction({js,click,until,ownerScope,id,action:'close'});
 const selector='#tabstrip .tab-item[data-tab="'+id+'"] .tab-close';
 await click(selector);return{kind:'placed-document-close',id,selector,before};
}

// Observe the same document phase without changing native creation or teardown.
// A pre-existing unowned WebContents can retire; even a transient NEW one fails.
function observeDocumentWebContents({app,webContents,win,browser,runtime=process,now=()=>performance.now()}){
 const refs=new WeakMap(),tracked=new Map();let nextRef=0,finished=false,originalShell=null,originalOwned=[];
 const ref=value=>{if(!refs.has(value))refs.set(value,++nextRef);return refs.get(value);};
 const facts={schema:1,phase:'PDF/Word/Excel',source:'Electron web-contents-created and getAllWebContents',version:app.getVersion(),platform:runtime.platform,arch:runtime.arch,pid:runtime.pid,
  execution:{sha:runtime.env.GITHUB_SHA||'',runId:runtime.env.GITHUB_RUN_ID||'',attempt:runtime.env.GITHUB_RUN_ATTEMPT||''},startedAt:now(),created:[],retired:[],readErrors:[],disposed:false};
 const failed=error=>facts.readErrors.push(String(error?.message||error));
 const metadata=wc=>({id:wc.id,objectId:ref(wc),type:wc.getType(),url:wc.getURL(),sessionId:ref(wc.session),sessionStoragePath:wc.session.storagePath??null,destroyed:wc.isDestroyed()});
 function track(wc,origin){
  if(tracked.has(wc))return tracked.get(wc).contents;
  // Keep the first observed metadata: destroyed native getters are unavailable.
  const contents=metadata(wc),retired=()=>{try{facts.retired.push({event:'destroyed',at:now(),origin,contents:{...contents}});}catch(error){failed(error);}};
  tracked.set(wc,{contents,retired});wc.once('destroyed',retired);return contents;
 }
 const created=(_event,wc)=>{try{const at=now(),contents=track(wc,'created');facts.created.push({event:'web-contents-created',at,contents:{...contents}});}catch(error){failed(error);}};
 const owned=()=>[...['tabs','providers'].flatMap(collection=>[...(browser[collection]||new Map())].map(([key,page])=>({collection,key,tabId:page.id,pageObjectId:ref(page),webContentsId:page.view.webContents.id,objectId:ref(page.view.webContents),destroyed:page.view.webContents.isDestroyed()})))].sort((a,b)=>(a.collection+'\0'+a.key).localeCompare(b.collection+'\0'+b.key));
 function snapshot(origin){
  try{
   const registry=webContents.getAllWebContents().map(wc=>{track(wc,origin);return metadata(wc);}).sort((a,b)=>a.id-b.id);
   const shell={id:win.webContents.id,objectId:ref(win.webContents),destroyed:win.webContents.isDestroyed()},owners=owned();return{at:now(),registry,shell,owned:owners};
  }catch(error){failed(error);return{at:now(),registry:[],shell:null,owned:[]};}
 }
 // Install BEFORE the baseline read; keep the listener through the final read.
 app.on('web-contents-created',created);facts.before=snapshot('baseline');
 try{originalShell=win.webContents;originalOwned=['tabs','providers'].flatMap(collection=>[...(browser[collection]||new Map())].map(([key,page])=>({collection,key,page,wc:page.view.webContents})));}catch(error){failed(error);}
 function finish(boundary){
  if(finished)return facts;
  try{facts.after=snapshot('after');facts.objectReferencesRetained=!!originalShell&&win.webContents===originalShell&&!originalShell.isDestroyed()&&originalOwned.every(({collection,key,page,wc})=>browser[collection]?.get(key)===page&&page.view.webContents===wc&&!wc.isDestroyed());}catch(error){failed(error);}
  finally{
   facts.boundary=boundary;facts.finishedAt=now();facts.disposed=true;
   try{app.removeListener('web-contents-created',created);}catch(error){failed(error);facts.disposed=false;}
   for(const [wc,row]of tracked)try{wc.removeListener('destroyed',row.retired);}catch(error){failed(error);facts.disposed=false;}
   finished=true;
  }
  return facts;
 }
 return{facts,finish};
}

function assertDocumentWebContents(value){
 assert.equal(value.disposed,true);assert.equal(value.boundary,'two-panes');assert.deepEqual(value.readErrors,[]);assert.equal(value.objectReferencesRetained,true);
 assert.equal(value.created.length,0,'PDF/Word/Excel allocate no additional WebContents, including transient ones');
 const {before,after}=value;assert.deepEqual(after.shell,before.shell,'The original shell object remains alive');assert.equal(after.shell.destroyed,false);
 assert.deepEqual(after.owned,before.owned,'Every original tab/provider object and native WebContents stays owned and alive');
 for(const row of before.owned)assert.equal(row.destroyed,false);
 const key=row=>row.id+':'+row.objectId,prior=new Map(before.registry.map(row=>[key(row),row])),current=new Map(after.registry.map(row=>[key(row),row]));
 assert.equal(prior.size,before.registry.length);assert.equal(current.size,after.registry.length);
 const protectedKeys=new Set([key(before.shell),...before.owned.map(row=>key({id:row.webContentsId,objectId:row.objectId}))]);
 for(const id of protectedKeys){assert.ok(prior.has(id));assert.ok(current.has(id),'An original owned WebContents cannot disappear');}
 for(const [id,row]of current){assert.ok(prior.has(id),'No new WebContents can appear in the final registry');assert.equal(row.destroyed,false);for(const key of ['type','sessionId','sessionStoragePath'])assert.deepEqual(row[key],prior.get(id)[key],'The same WebContents retains '+key);}
 const retired=value.retired.map(row=>{const id=key(row.contents);assert.equal(row.event,'destroyed');assert.equal(row.origin,'baseline');assert.deepEqual(row.contents,prior.get(id));assert.equal(protectedKeys.has(id),false,'Owned WebContents cannot retire');return id;});
 assert.deepEqual([...new Set(retired)].sort(),[...prior.keys()].filter(id=>!current.has(id)).sort(),'Every departure has its actual destroyed event');assert.equal(new Set(retired).size,retired.length);
}

module.exports=async ctx=>{
 const {app,win,browser,store,documentService,privateMode}=ctx,native=ctx.nativeInput||(process.platform==='win32'?require('./mouse-windows-input.cjs').createWindowsInput():require('./mouse-native-menu.node'));
 const readNative=()=>readNativeSidebar(ctx),nativeState=()=>nativeSidebarReceipt(readNative()),ownerScope=nativeOwnerScope(app,process.platform);
 const facts={ok:false,version:app.getVersion(),platform:process.platform,arch:process.arch,budgetMs:120000,physicalUserDeviceVerified:false,restored:false,entry:{nora:false,settings:false,nativePicker:false,cancelPreserved:false,pickerSelection:'owned test dialog response'},formats:[],text:[],guards:{draftRejected:false,saveRejected:false,noSaveDialogs:false,noUnsavedPrompts:false,originalHashesUnchanged:false,rejections:[],originalFiles:[]},captures:[],nativeInputs:[],settingsBarriers:[]};
 const save=()=>fs.writeFile('mouse-632-documents.json',JSON.stringify(facts,null,2)+'\n');
 let fixture,server,directory,error,cleanupError,contentsProbe,step='initialization';const originalDialog=documentService?.dialog,openChoices=[],ownedDocuments=new Set(),files=[],dialogCalls={open:0,save:0,message:0};
 const describe=id=>documentService.state().documents.find(document=>document.id===id);
 let lastClick=null;
 try{
  assert.ok(documentService&&privateMode);assert.equal(documentService.readOnly,true);assert.equal(documentService.state().documents.length,0);assert.equal(privateMode.current,null);
  fixture=await createFixture({...ctx,nativeInput:native},'documents632',facts.budgetMs);const {js,until,frame}=fixture;
  const ready=()=>until(()=>js('document.documentElement.dataset.mouseReady==="true"&&!!MouseTest.documentsUI').catch(()=>false),'document viewer shell is ready');
  facts.shellBefore=nativeState();
  documentService.dialog={...originalDialog,async showOpenDialog(_win,options){dialogCalls.open++;assert.ok(openChoices.length,'Only an explicitly queued fixture file can be opened');facts.entry.nativePicker=true;facts.entry.filters=options.filters;return openChoices.shift();},async showSaveDialog(){dialogCalls.save++;throw Error('A view-only document must never request a Save dialog');},async showMessageBox(){dialogCalls.message++;throw Error('A view-only document must never ask to save changes');}};
  directory=await fs.mkdtemp(path.join(app.getPath('userData'),'mouse632-viewer-fixture-'));const office=await createFixtures(directory),pdf=path.join(directory,'Mouse632-view.pdf');await fs.writeFile(pdf,viewerPDF(),{flag:'wx'});
  const inputs={pdf,docx:office.paths.docx,xlsx:office.paths.xlsx};
  for(const [extension,text]of Object.entries({txt:'Mouse632 plain text\nСтрока только для просмотра\n',md:'# Mouse632 Markdown\n\nТекст для чтения.\n',csv:'name,value\nMouse632,17\n',tsv:'name\tvalue\nMouse632\t23\n',json:'{"fixture":"Mouse632","readOnly":true}\n'})){inputs[extension]=path.join(directory,'Mouse632-original.'+extension);await fs.writeFile(inputs[extension],text,{flag:'wx'});}
  const privateMarker='PRIVATE_MOUSE632_VIEWER_SENTINEL_9c2b',privateFile=path.join(directory,'Mouse632-private.txt');await fs.writeFile(privateFile,privateMarker+'\n',{flag:'wx'});
  for(const file of [...Object.values(inputs),privateFile])files.push({file,name:path.basename(file),beforeSHA256:hash(await fs.readFile(file))});
  server=http.createServer((req,res)=>{const match=new URL(req.url,'http://localhost').pathname.match(/^\/page\/(\d+)\/$/);if(!match){res.writeHead(204);res.end();return;}res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(pageHTML(Number(match[1])));});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port,live=[];for(let i=0;i<2;i++)live.push(await fixture.open(base+'/page/'+i+'/',i));await fixture.setLayout(live);
  await js('MouseTest.model.tree.ratio=.42;MouseTest.renderTree();MouseTest.requestLayout();MouseTest.save()');await frame();const baseline=await js('MouseTest.prefs()'),identities=await Promise.all(live.map(record=>fixture.identity(record))),nativeIDs=[...browser.tabs.keys()].sort();
  contentsProbe=observeDocumentWebContents({app,webContents,win,browser});facts.webContentsPhase=contentsProbe.facts;const contentsBefore=contentsProbe.facts.before.registry.map(row=>row.id);
  async function click(selector,{navigates=false}={}){
   step='native click '+selector;await ready();app.focus({steal:true});win.show();win.focus();win.webContents.focus();await until(()=>win.isFocused(),'viewer window focus');
   const parent=await js(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing control '+${JSON.stringify(selector)});const tab=e.closest('.tab-item');(tab||e).scrollIntoView({block:'nearest',inline:'nearest'});if(!tab)return null;const r=tab.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);
   if(parent){const origin=win.getContentBounds(),hover=native.testPointer(Math.round(origin.x+parent.x),Math.round(origin.y+parent.y));assert.equal(hover.warpResult,0);assert.equal(hover.postAccess,true);await sleep(150);}
   const sidebarInput=selector===documentCategory||selector==='#documents-button';
   if(sidebarInput){
    lastClick={selector,point:null,origin:null,before:null,readiness:{}};facts.nativeInputs.push(lastClick);
    await clickNativeSidebar({readNative,until,fixtureDeadline:fixture.deadline,report:lastClick.readiness,label:'visible and uncovered '+selector,
     prepare:async()=>{await js(`(${installDocumentInputProbe.toString()})()`);return lastClick.before=await js('__mouse632DocumentInput.begin()');},
     readDOM:()=>js(`(${sidebarClickTarget.toString()})(${JSON.stringify(selector)},(${nativeHitTarget.toString()}))`),
     onReady:({dom,native:state})=>{lastClick.point=dom.point;lastClick.origin=state.contentBounds;lastClick.before=dom.input;lastClick.nativeBefore=state;assert.equal(state.gate.blocked,false,'Settings keeps native pages live');assert.equal(dom.sidebar.modal,false);if(selector===documentCategory)facts.settingsBarriers.push({...state,sidebar:dom.sidebar});},
     click:(point,origin)=>native.testClick(Math.round(origin.x+point.x),Math.round(origin.y+point.y))});
   }else{
    let point;await until(async()=>{point=await js(`(${nativeHitTarget.toString()})(document.querySelector(${JSON.stringify(selector)}))`);return point.ready;},'visible and uncovered '+selector);const origin=win.getContentBounds();await js(`(${installDocumentInputProbe.toString()})()`);lastClick={selector,point,origin,before:await js('__mouse632DocumentInput.begin()')};facts.nativeInputs.push(lastClick);assert.equal(native.testClick(Math.round(origin.x+point.x),Math.round(origin.y+point.y)),true);
   }
   // Privacy replaces this JS context. Its callers await the native transition
   // and the new shell's readiness, never an rAF promise in the old document.
   if(!navigates){await frame();lastClick.after=await js('__mouse632DocumentInput.snapshot()');if(selector==='#documents-button'){await until(async()=>{lastClick.after=await js('__mouse632DocumentInput.snapshot()');return lastClick.after.events.some(event=>event.phase==='handler'&&event.type==='click'&&event.trusted===true);},'trusted native document click reaches its existing handler',2000);}if(sidebarInput)lastClick.nativeAfter=nativeState();}
  }
  async function openSettings(){
   await click('#desktops-button');await until(()=>js('document.querySelector("#desktop-tray")?.dataset.motion==="open"'),'Nora is fully open');facts.entry.nora=true;
   assert.equal(await js('!!document.querySelector("#desk-settings")'),false,'Nora has no settings gear');await click('#desks-close');await until(()=>js('!MouseTest.desktopUI.holdsNative&&!document.querySelector("#desktop-tray").open'),'Nora closes before footer settings');
   await click('#settings-button');await until(()=>js('document.querySelector("#settings-dialog").open'),'footer settings dialog opens');facts.entry.settings=true;
   await click(documentCategory);await until(()=>js('!document.querySelector("[data-settings-section=documents]").hidden'),'document category exposes its actual picker control');
  }
  const paneSelector=id=>'.document-pane[data-document-id="'+id+'"]';
  async function viewerReady(id){
   const kind=describe(id)?.kind,selector={pdf:'.document-pdf-base',docx:'.mouse-word-editor',xlsx:'.mouse-sheet-editor',text:'.document-text'}[kind];
   await until(()=>js(`(()=>{const r=MouseTest.documentsUI.records.get(${JSON.stringify(id)}),node=document.querySelector(${JSON.stringify(paneSelector(id))});return !!r&&!!node&&node.isConnected&&r.editor&&!r.loading&&r.loadedRevision===r.revision&&!r.host.inert&&!!node.querySelector(${JSON.stringify(selector)});})()`),'loaded '+kind+' viewer');await frame();
   assert.equal(describe(id).readOnly,true);assert.equal(describe(id).dirty,false);assert.equal(describe(id).revision,0);
   assert.equal(await js(`document.querySelector(${JSON.stringify(paneSelector(id))}).dataset.readOnly`),'true');
   assert.equal(await js(`!!document.querySelector(${JSON.stringify(paneSelector(id)+' .document-save, '+paneSelector(id)+' .document-save-as, '+paneSelector(id)+' [data-pdf-tool], '+paneSelector(id)+' .document-pdf-ink, '+paneSelector(id)+' .word-format-bar, '+paneSelector(id)+' .mouse-sheet-apply')})`),false,'The viewer exposes no editing or saving control');
  }
  async function open(file,kind){await openSettings();const previous=new Set(documentService.state().documents.map(record=>record.id));openChoices.push({canceled:false,filePaths:[file]});await click('#documents-button');let record;await until(()=>{record=documentService.state().documents.find(value=>!previous.has(value.id));return!!record;},'native file selection opens '+kind);assert.equal(record.kind,kind);ownedDocuments.add(record.id);await viewerReady(record.id);assert.equal(await js('document.querySelector("#settings-dialog").open'),false);return record.id;}
  async function returnToGrid(){if(await js('!!MouseTest.model.classicTabId')){await click('#return-to-grid');await until(()=>js('!MouseTest.model.classicTabId'),'document viewer returns to saved grid');}}
  async function activateTab(id,pane=baseline.active){
   //641 top-tab clicks open a single-page view. Explicit placement uses the
   // same native drag a user uses, retaining the two-document grid contract.
   await returnToGrid();if(await js('MouseTest.model.slots['+JSON.stringify(pane)+']==='+JSON.stringify(id)))return;
   if(isCurrentRoomOwner(ownerScope)&&!await js('Object.values(MouseTest.model.slots).includes('+JSON.stringify(id)+')'))return dragOutsideDocument({ownerScope,id,pane,js,click,until,frame,native,win,facts,roomAction:currentRoomAction});
   const selector='#tabstrip .tab-item[data-tab="'+id+'"] .tab-title';
   await js('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"nearest",inline:"nearest"})');await frame();
   const from=await js('('+nativeHitTarget.toString()+')(document.querySelector('+JSON.stringify(selector)+'))');assert.equal(from.ready,true);
   const to=await js('(()=>{const r=document.querySelector('+JSON.stringify('.pane[data-pane="'+pane+'"]')+').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()'),origin=win.getContentBounds();
   const input={selector,action:'drag-tab-into-pane',pane,id,source:process.platform==='darwin'?'CGEvent':process.platform==='win32'?'User32':'XTest',from,to,origin};facts.nativeInputs.push(input);
   assert.equal(native.testMouse(Math.round(origin.x+from.x),Math.round(origin.y+from.y),0),true);
   try{for(let n=1;n<=10;n++){assert.equal(native.testMouse(Math.round(origin.x+from.x+(to.x-from.x)*n/10),Math.round(origin.y+from.y+(to.y-from.y)*n/10),1),true);await sleep(25);}}
   finally{assert.equal(native.testMouse(Math.round(origin.x+to.x),Math.round(origin.y+to.y),2),true);}
   await until(()=>js('!MouseTest.model.swapDrag&&MouseTest.model.slots['+JSON.stringify(pane)+']==='+JSON.stringify(id)),'native document tab is placed in '+pane);await frame();input.after=await js('MouseTest.prefs()');
  }
  async function restorePages(label){await returnToGrid();for(const [pane,id]of Object.entries(baseline.slots))await activateTab(id,pane);await click('.pane[data-pane="'+baseline.active+'"] .pane-icon');await until(()=>live.every(record=>record.page.visible),'retained webpages return');const current=await js('MouseTest.prefs()');for(const key of ['tree','slots','active','aiOpen','aiWidth','aiId','aiSessions'])assert.deepEqual(current[key],baseline[key],label+' keeps '+key);assert.deepEqual([...browser.tabs.keys()].sort(),nativeIDs);for(let i=0;i<live.length;i++)fixture.assertIdentity(identities[i],await fixture.identity(live[i]));}
  async function close(id){if(isCurrentRoomOwner(ownerScope))(facts.roomRoutes??=[]).push(await closeCurrentDocument({ownerScope,id,js,click,until,roomAction:currentRoomAction}));else await click('#tabstrip .tab-item[data-tab="'+id+'"] .tab-close');await until(()=>!describe(id),'clean viewer closes without a prompt');ownedDocuments.delete(id);assert.equal(dialogCalls.message,0);}
  async function guard(id){
   for(const action of ['draft','save']){
    const args=action==='draft'?{id,expectedRevision:0,draft:{forbidden:'must not be retained'}}:{id,expectedRevision:0,saveAs:true,bytes:new Uint8Array([1,2,3])};
    const nativeResult=await documentService.handle(action,args).then(()=>({rejected:false}),cause=>({rejected:true,code:cause.code||null,message:cause.message}));assert.equal(nativeResult.rejected,true);assert.equal(nativeResult.code,'MOUSE_DOCUMENT_READ_ONLY');
    const invocation=action==='draft'?`{id:${JSON.stringify(id)},expectedRevision:0,draft:{forbidden:'must not be retained'}}`:`{id:${JSON.stringify(id)},expectedRevision:0,saveAs:true,bytes:new Uint8Array([1,2,3])}`;
    const ipc=await js(`MouseNative.documents(${JSON.stringify(action)},${invocation}).then(()=>({rejected:false}),error=>({rejected:true,code:error.code||null,message:error.message}))`);assert.equal(ipc.rejected,true);assert.match(ipc.message,/только для просмотра/);facts.guards.rejections.push({id,kind:describe(id).kind,action,native:nativeResult,ipc});
   }
   assert.equal(describe(id).dirty,false);assert.equal(documentService.records.get(id).draft,null);
  }
  async function attemptTyping(selector,read){await click(selector);const before=await js(read);await win.webContents.insertText('FORBIDDEN_MOUSE632_EDIT');await frame();const after=await js(read);assert.deepEqual(after,before,'Native text insertion cannot change a view-only document');assert.ok(documentService.state().documents.every(record=>!record.dirty&&record.revision===0));return{before,after,nativeInputSource:'native pointer click + webContents.insertText'};}
  async function capture(kind,theme,id){await js(`MouseTest.setTheme(${JSON.stringify(theme)})`);await frame();await sleep(100);const image=await win.capturePage(),png=image.toPNG(),filename='mouse-632-documents-'+kind+'-'+theme+'.png';assert.ok(!image.isEmpty());await fs.writeFile(filename,png);const bounds=await js(`(()=>{const e=document.querySelector(${JSON.stringify(paneSelector(id))}),r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};})()`);facts.captures.push({filename,sha256:hash(png),kind,theme,pixelSize:{width:png.readUInt32BE(16),height:png.readUInt32BE(20)},bounds,source:'BrowserWindow.capturePage (shell document viewer)',nativeInputSource:process.platform==='win32'?'User32 fixture input':process.platform==='linux'?'XTest fixture input':'CGEvent fixture input'});}
  async function bothThemes(kind,id){for(const theme of ['light','dark'])await capture(kind,theme,id);}
  await openSettings();openChoices.push({canceled:true,filePaths:[]});await click('#documents-button');await until(()=>openChoices.length===0&&documentService.state().documents.length===0,'cancelled chooser keeps documents empty');await restorePages('Cancelled picker');facts.entry.cancelPreserved=true;

  step='PDF viewer';const pdfId=await open(inputs.pdf,'pdf');facts.formats.push('pdf');await guard(pdfId);
  const pdfState=()=>js(`(()=>{const r=MouseTest.documentsUI.records.get(${JSON.stringify(pdfId)}),p=r.node,c=p.querySelector('.document-pdf-base'),pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let dark=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]>200&&Math.max(pixels[i],pixels[i+1],pixels[i+2])<150)dark++;return{width:c.width,height:c.height,dark,workerOffMainThread:c.dataset.workerOffMainThread==='true',text:p.querySelector('.document-pdf-text-layer').textContent,view:r.editor.getView()};})()`);
  await until(async()=>{const state=await pdfState();return state.dark>50&&state.text.includes('Mouse632 PDF page one');},'actual PDF canvas and text layer render');const firstPDF=await pdfState();assert.equal(firstPDF.workerOffMainThread,true);
  const textSelector=paneSelector(pdfId)+' .document-pdf-text-layer span';await js(`document.querySelector(${JSON.stringify(textSelector)}).scrollIntoView({block:'nearest',inline:'nearest'})`);const rect=await js(`(()=>{const r=document.querySelector(${JSON.stringify(textSelector)}).getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};})()`),origin=win.getContentBounds(),from={x:Math.round(origin.x+rect.x),y:Math.round(origin.y+rect.y+rect.height/2)},to={x:Math.round(origin.x+rect.x+rect.width),y:from.y};
  assert.equal(native.testMouse(from.x,from.y,0),true);try{for(let n=1;n<=8;n++){assert.equal(native.testMouse(from.x+(to.x-from.x)*n/8,from.y,1),true);await sleep(20);}}finally{assert.equal(native.testMouse(to.x,to.y,2),true);}await frame();const selection=await js('getSelection().toString()');assert.match(selection,/Mouse632 PDF page/);
  await click(paneSelector(pdfId)+' [data-pdf=next]');await until(async()=>(await pdfState()).text.includes('page two'),'PDF next page');const secondPDF=await pdfState();assert.equal(secondPDF.view.page,2);await click(paneSelector(pdfId)+' [data-pdf=prev]');await until(async()=>(await pdfState()).view.page===1&&(await pdfState()).text.includes('page one'),'PDF previous page');
  await click(paneSelector(pdfId)+' [data-pdf=plus]');await until(async()=>{const value=await pdfState();return value.width>firstPDF.width&&value.dark>50&&value.text.includes('Mouse632 PDF page one');},'PDF view zoom finishes painting canvas and text');const zoomed=await pdfState();await click(paneSelector(pdfId)+' [data-pdf=rotate]');await until(async()=>{const value=await pdfState();return value.view.rotation===90&&value.height>value.width&&value.text.includes('page one');},'PDF view rotation');const rotated=await pdfState();
  facts.pdf={workerOffMainThread:true,canvasPainted:true,textSelected:true,pageNavigation:true,zoom:true,viewRotation:true,readOnly:true,selection,first:firstPDF,second:secondPDF,zoomed,rotated};await bothThemes('pdf',pdfId);await close(pdfId);await restorePages('PDF view operations');await save();

  step='Word viewer';const wordId=await open(inputs.docx,'docx');facts.formats.push('docx');await guard(wordId);const wordSelector=paneSelector(wordId)+' .word-document-paper';
  await until(()=>js(`(()=>{const p=document.querySelector(${JSON.stringify(paneSelector(wordId))}),image=p.querySelector('.word-inline-image');return p.textContent.includes('Mouse625 body original')&&p.textContent.includes('Mouse625 table retained')&&image?.complete&&image.naturalWidth===1;})()`),'Word text, table and actual embedded image');
  assert.equal(await js(`!!document.querySelector(${JSON.stringify(paneSelector(wordId)+' [contenteditable="plaintext-only"], '+paneSelector(wordId)+' [contenteditable="true"]')})`),false);
  const wordTyping=await attemptTyping(wordSelector+' > .word-paragraph .word-text',`document.querySelector(${JSON.stringify(wordSelector)}).textContent`);facts.docx={text:true,table:true,image:true,readOnly:true,typingBlocked:true,typing:wordTyping};await bothThemes('docx',wordId);await restorePages('Word viewing');

  step='Excel viewer';const sheetId=await open(inputs.xlsx,'xlsx');facts.formats.push('xlsx');await guard(sheetId);const sheetSelector=paneSelector(sheetId);
  await click(sheetSelector+' td[data-cell=D1] .mouse-sheet-cell-button');const formulaRead=`document.querySelector(${JSON.stringify(sheetSelector+' .mouse-sheet-formula')}).value`;assert.equal(await js(formulaRead),'=SUM(A1,A2)');assert.equal(await js(`document.querySelector(${JSON.stringify(sheetSelector+' .mouse-sheet-formula')}).readOnly`),true);assert.equal(await js(`document.querySelector(${JSON.stringify(sheetSelector+' td[data-cell=D1] .mouse-sheet-cell-button')}).textContent`),'5');
  const sheetTyping=await attemptTyping(sheetSelector+' .mouse-sheet-formula',formulaRead);await js(`(()=>{const select=document.querySelector(${JSON.stringify(sheetSelector+' .mouse-sheet-select')});select.value='Keep';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);await until(()=>js(`document.querySelector(${JSON.stringify(sheetSelector+' .mouse-sheet-editor')}).dataset.sheet==='Keep'&&document.querySelector(${JSON.stringify(sheetSelector+' td[data-cell=A1] .mouse-sheet-cell-button')}).textContent==='Second sheet retained'`),'Excel second sheet contents');
  facts.xlsx={cells:true,formulaVisible:true,sheetNavigation:true,readOnly:true,typingBlocked:true,typing:sheetTyping,secondSheet:await js(`document.querySelector(${JSON.stringify(sheetSelector+' td[data-cell=A1] .mouse-sheet-cell-button')}).textContent`)};await bothThemes('xlsx',sheetId);
  await activateTab(wordId,'p1');await viewerReady(wordId);await activateTab(sheetId,'p2');await viewerReady(sheetId);assert.equal(await js('document.querySelectorAll(".page-slot>.document-pane").length'),2);assert.equal(await js('!!document.querySelector("#mouse-documents")'),false);assert.deepEqual([...browser.tabs.keys()].sort(),nativeIDs);
  facts.webContentsPhase=contentsProbe.finish('two-panes');const contentsAfter=facts.webContentsPhase.after.registry.map(row=>row.id);assertDocumentWebContents(facts.webContentsPhase);
  await js(`void(globalThis.__mouse632Viewers=[MouseTest.documentsUI.records.get(${JSON.stringify(wordId)}).editor,MouseTest.documentsUI.records.get(${JSON.stringify(sheetId)}).editor])`);const beforeBounds=await js('Array.from(document.querySelectorAll(".document-pane"),e=>{const r=e.getBoundingClientRect();return{id:e.dataset.documentId,x:r.x,y:r.y,width:r.width,height:r.height}})'),divider=await js('(()=>{const r=document.querySelector("#stage>.split>.divider").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()'),content=win.getContentBounds(),start={x:Math.round(content.x+divider.x),y:Math.round(content.y+divider.y)};
  assert.equal(native.testMouse(start.x,start.y,0),true);try{for(let i=1;i<=8;i++){assert.equal(native.testMouse(start.x+48*i/8,start.y,1),true);await sleep(20);}}finally{assert.equal(native.testMouse(start.x+48,start.y,2),true);}await frame();const afterBounds=await js('Array.from(document.querySelectorAll(".document-pane"),e=>{const r=e.getBoundingClientRect();return{id:e.dataset.documentId,x:r.x,y:r.y,width:r.width,height:r.height}})');assert.ok(afterBounds.find(p=>p.id===wordId).width>beforeBounds.find(p=>p.id===wordId).width+20);assert.equal(await js(`MouseTest.documentsUI.records.get(${JSON.stringify(wordId)}).editor===__mouse632Viewers[0]&&MouseTest.documentsUI.records.get(${JSON.stringify(sheetId)}).editor===__mouse632Viewers[1]`),true);
  facts.twoPanes={ordinaryTabs:true,noExtraWebContents:true,simultaneous:true,resizePreserved:true,nodeCount:2,documentIds:[wordId,sheetId],webContentsCountBefore:contentsBefore.length,webContentsCountAfter:contentsAfter.length,webContentsIdsBefore:contentsBefore,webContentsIdsAfter:contentsAfter,beforeBounds,afterBounds};await capture('two-panes','dark',wordId);
  await js(`MouseTest.model.tree.ratio=${JSON.stringify(baseline.tree.ratio)};MouseTest.renderTree();MouseTest.requestLayout();delete globalThis.__mouse632Viewers`);await close(wordId);await close(sheetId);await restorePages('Two document panes');await save();

  for(const extension of ['txt','md','csv','tsv','json']){
   step='Text viewer '+extension;const id=await open(inputs[extension],'text');facts.formats.push(extension);await guard(id);const selector=paneSelector(id)+' .document-text',read=`document.querySelector(${JSON.stringify(selector)}).value`,expected=await fs.readFile(inputs[extension],'utf8');assert.equal(await js(read),expected);assert.equal(await js(`document.querySelector(${JSON.stringify(selector)}).readOnly`),true);const typing=await attemptTyping(selector,read);facts.text.push({extension,readOnly:true,typingBlocked:true,typing});if(extension==='txt')await bothThemes('text',id);await close(id);await restorePages(extension+' viewer');
  }
  step='Private viewer lifecycle';const normalId=await open(inputs.txt,'text');await click('#private-button',{navigates:true});await until(()=>!!privateMode.current&&!privateMode.busy,'enter private viewer session');await ready();assert.equal(documentService.state().documents.length,0);assert.equal(await js(`MouseNative.documents('read',{id:${JSON.stringify(normalId)}}).then(()=>false,()=>true)`),true);ownedDocuments.delete(normalId);
  const privateId=await open(privateFile,'text');assert.equal(describe(privateId).private,true);assert.equal(await js(`document.querySelector(${JSON.stringify(paneSelector(privateId)+' .document-text')}).value`),privateMarker+'\n');await guard(privateId);await click('#private-button',{navigates:true});await until(()=>!privateMode.current&&!privateMode.busy,'leave private viewer session');await ready();assert.equal(documentService.state().documents.length,0);assert.equal(await js(`MouseNative.documents('read',{id:${JSON.stringify(privateId)}}).then(()=>false,()=>true)`),true);ownedDocuments.delete(privateId);await restorePages('Private viewer return');await browser.save();await browser.saveQueue;await store.queue;const profile=await fs.readFile(store.file||path.join(app.getPath('userData'),'workspace.json'),'utf8');assert.ok(!profile.includes(privateMarker));assert.ok(!profile.includes(privateId));
  facts.privacy={normalIdsCleared:true,privateIdCleared:true,privateTextAbsentFromProfile:true,normalId,privateId,documentsAfter:documentService.state().documents.length,normalProfileContainsPrivateText:false,normalProfileContainsPrivateId:false};facts.browser={layoutPreserved:true,pageIdentityPreserved:true,before:identities,after:await Promise.all(live.map(record=>fixture.identity(record))),tree:baseline.tree,slots:baseline.slots};
  for(const file of files){const afterSHA256=hash(await fs.readFile(file.file));assert.equal(afterSHA256,file.beforeSHA256);facts.guards.originalFiles.push({name:file.name,beforeSHA256:file.beforeSHA256,afterSHA256});}
  assert.equal(openChoices.length,0);assert.equal(dialogCalls.save,0);assert.equal(dialogCalls.message,0);Object.assign(facts.guards,{draftRejected:true,saveRejected:true,noSaveDialogs:true,noUnsavedPrompts:true,originalHashesUnchanged:true,dialogCalls});facts.elapsedMs=performance.now()-fixture.started;
 }catch(cause){error=cause;if(contentsProbe)facts.webContentsPhase=contentsProbe.finish('error');facts.error={step,message:cause.message,stack:cause.stack,lastClick,dialogCalls:{...dialogCalls},pendingOpenChoices:openChoices.length};if(fixture){facts.error.native=nativeState();facts.error.viewer=await fixture.js('({private:MouseTest.model.privateMode,documents:[...MouseTest.documentsUI.records.values()].map(r=>({id:r.id,name:r.name,loading:!!r.loading,editor:!!r.editor,visible:r.visible})),notice:document.querySelector(".pane.active .document-notice")?.textContent})').catch(()=>null);facts.error.input=await fixture.js('globalThis.__mouse632DocumentInput?.snapshot()').catch(()=>null);}await win.capturePage().then(image=>fs.writeFile('mouse-632-documents-failure.png',image.toPNG())).catch(()=>{});await save();}
 finally{
  if(contentsProbe)facts.webContentsPhase=contentsProbe.finish('error');
  if(fixture)try{
   await documentService.queue;for(const info of documentService.state().documents)if(ownedDocuments.has(info.id))await documentService.closeDocument(info.id,()=>{throw Error('Read-only cleanup cannot export');});if(privateMode.current)await privateMode.leave();await fixture.until(()=>fixture.js('document.documentElement.dataset.mouseReady==="true"').catch(()=>false),'normal viewer shell returns for cleanup');await fixture.js('globalThis.__mouse632DocumentInput?.dispose();document.querySelector("#settings-dialog[open]")?.close();delete globalThis.__mouse632Viewers');facts.cleanup=await bounded(fixture.cleanup(),22000,'documents viewer fixture cleanup');facts.restored=true;
  }catch(cause){cleanupError=cause;facts.cleanupError={message:cause.message,stack:cause.stack};}
  if(documentService)documentService.dialog=originalDialog;
  if(server){server.closeAllConnections();await bounded(new Promise(resolve=>server.close(resolve)),2000,'viewer HTTP shutdown').catch(cause=>{cleanupError??=cause;facts.serverCleanupError=cause.message;});}
  if(directory)await fs.rm(directory,{recursive:true,force:true}).catch(cause=>{cleanupError??=cause;facts.filesCleanupError=cause.message;});
  facts.ok=!error&&!cleanupError&&facts.restored;await save();
 }
 if(error)throw error;if(cleanupError)throw cleanupError;console.log('MOUSE_632_DOCUMENTS_VIEW_ONLY_PASS');
};
module.exports.viewerPDF=viewerPDF;
module.exports.fixtures={currentDocumentState,currentDocumentDragSource,dragOutsideDocument,closeCurrentDocument,observeDocumentWebContents,assertDocumentWebContents};
