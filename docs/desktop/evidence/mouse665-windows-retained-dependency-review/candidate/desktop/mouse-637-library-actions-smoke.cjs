'use strict';
// Real OS file drags from the installed library into two retained Chromium
// panes. Only the isolated profile's owned image/text copies are involved.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),syncFS=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const {nativeImage,Menu,clipboard,screen}=require('electron');
const {sha256,sleep}=require('./mouse-631-smoke-helpers.cjs');
const {nativeHitTarget}=require('./mouse-smoke-hit-target.cjs');
const {metadata}=require('./mouse-637-library-actions.cjs');
const {createNativeDrag}=require('./mouse-637-native-drag.cjs');
const IMAGE_RGB=[218,55,96],DOWNLOAD_RGB=[37,143,191],TEXT='Mouse637 owned library text\nНастоящий текстовый файл — данные для переноса.';
const currentWindows64=scope=>scope?.platform==='win32'&&['6.0.64','6.0.65'].includes(scope?.version);

function assertFileMenu(entry,file,scope){
 const current=currentWindows64(scope),captures=file.kind==='captures';
 const actions=captures?['preview',...(current?['edit']:[]),'copy','remove']:['open','show','remove'];
 assert.deepEqual(entry.items.filter(item=>item.enabled&&item.type!=='separator').map(item=>item.id),actions.map(id=>'mouse-library-'+id));
 if(current&&captures){
  assert.equal(entry.items.length,8,'Current capture menu has exactly three metadata rows, a separator and four actions');
  assert.deepEqual(entry.items.slice(0,3).map(item=>item.id),['mouse-library-info-0','mouse-library-info-1','mouse-library-info-2']);
  for(const item of entry.items.slice(0,3)){assert.equal(item.type,'normal');assert.equal(item.visible,true);assert.equal(item.enabled,false);}
  assert.equal(entry.items[3].type,'separator');assert.equal(entry.items[3].visible,true);
  const labels=entry.locale==='en'?['Preview','Edit','Copy','Delete local copy']:['Просмотр','Редактировать','Копировать','Удалить локальную копию'];
  assert.deepEqual(entry.items.slice(4).map(item=>item.label),labels);
  for(const item of entry.items.slice(4)){assert.equal(item.type,'normal');assert.equal(item.visible,true);assert.equal(item.enabled,true);}
 }
}

function notebookTextReadback(hitTarget,scope){
 if(scope?.platform!=='win32'||!['6.0.64','6.0.65'].includes(scope?.version)||globalThis.MouseNative?.platform!==scope.platform||globalThis.MouseNative?.version!==scope.version)throw Error('Current Windows64 notebook owner mismatch');
 const panel=document.querySelector('#mouse-notebook'),editor=panel.querySelector('.notebook-editor'),title=panel.querySelector('.notebook-title'),close=panel.querySelector('[data-note-command=close]'),r=panel.getBoundingClientRect(),s=getComputedStyle(panel);
 return{route:scope.version==='6.0.65'?'windows65-notebook':'windows64-notebook',platform:MouseNative.platform,version:MouseNative.version,open:!panel.hidden&&s.display!=='none'&&s.visibility!=='hidden'&&Number(s.opacity)>0,role:panel.getAttribute('role'),modal:panel.getAttribute('aria-modal'),id:panel.dataset.noteId,view:panel.dataset.view,title:title.value,text:editor.value,nested:editor.children.length,editor:{tag:editor.tagName,hidden:editor.hidden,disabled:editor.disabled===true,readOnly:editor.readOnly===true},legacyPreviewOpen:document.querySelector('#local-preview-dialog').open,bounds:{x:r.x,y:r.y,width:r.width,height:r.height},expanded:document.querySelector('#notebook-button').getAttribute('aria-expanded'),close:{selector:'#mouse-notebook [data-note-command="close"]',label:close.getAttribute('aria-label'),hit:hitTarget(close,{})}};
}

function assertNotebookText(value,file,note,scope){
 assert.equal(currentWindows64(scope),true);assert.equal(value.route,scope.version==='6.0.65'?'windows65-notebook':'windows64-notebook');assert.equal(value.platform,scope.platform);assert.equal(value.version,scope.version);assert.equal(value.open,true);assert.equal(value.role,'dialog');assert.equal(value.modal,'false');assert.equal(value.view,'edit');assert.equal(value.expanded,'true');assert.equal(value.legacyPreviewOpen,false);
 assert.match(value.id,/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/);assert.equal(value.id,note.id);assert.equal(note.sourceId,file.id);assert.equal(note.title,file.title);assert.equal(note.text,TEXT);assert.equal(value.title,note.title);assert.equal(value.text,note.text);assert.equal(value.nested,0);assert.deepEqual(value.editor,{tag:'TEXTAREA',hidden:false,disabled:false,readOnly:false});
 assert.ok(value.bounds.width>0&&value.bounds.height>0);assert.ok(typeof value.close.label==='string'&&value.close.label.trim());assert.equal(value.close.selector,'#mouse-notebook [data-note-command="close"]');assert.equal(value.close.hit.ready,true,'The actual Notebook close control is exposed to native input');
}

function notebookPanelState(){const panel=document.querySelector('#mouse-notebook');return{open:!panel.hidden,id:panel.dataset.noteId||'',view:panel.dataset.view||'',list:panel.dataset.list||''};}
async function snapshotNotebook(fixture){
 const book=fixture.notebookService?.book;assert.ok(book&&typeof book.get==='function'&&typeof book.setUI==='function','Current Windows64 fixture owns the actual notebook service');
 assert.equal(path.resolve(book.profile),path.resolve(fixture.app.getPath('userData')),'Notebook belongs to the isolated installed profile');
 await fixture.js('MouseFlush()');await book.flush();const state=await book.state(),notes=await Promise.all(state.notes.map(row=>book.get(row.id))),panel=await fixture.js('('+notebookPanelState.toString()+')()');
 if(panel.open)assert.ok(notes.some(note=>note.id===panel.id),'The already-open Notebook has its actual original note');
 return{state,notes,panel};
}
async function restoreOwnedNotebook(fixture,baseline,textFile){
 const book=fixture.notebookService.book,dialog=fixture.dialog,originalPrompt=dialog.showMessageBox,removed=[];
 await fixture.js('MouseFlush()');await book.flush();
 const owned=textFile?(await book.state()).notes.filter(row=>row.sourceId===textFile.id):[];
 assert.ok(owned.length<=1,'Only one note can belong to the owned random archive copy');
 try{
  for(const meta of owned){
   const note=await book.get(meta.id);assert.equal(baseline.notes.some(row=>row.id===note.id),false,'Never remove a pre-existing note');assert.equal(note.sourceId,textFile.id);assert.equal(note.title,textFile.title);assert.equal(note.text,TEXT);
   // Cleanup uses the real Notebook delete command, so its private records and
   // list are removed together. This narrowly owned cleanup consent is not
   // native-input evidence and never accepts a prompt for another note.
   dialog.showMessageBox=async function(owner,options){
    const actual=await book.get(note.id);assert.deepEqual(actual,note);
    if(owner!==fixture.win||options.message!=='Удалить заметку «'+note.title+'»?'||JSON.stringify(options.buttons)!==JSON.stringify(['Отмена','Удалить заметку']))return Reflect.apply(originalPrompt,this,arguments);
    assert.equal(options.defaultId,0);assert.equal(options.cancelId,0);assert.equal(options.detail,'Исходная копия из архива останется на месте.');return{response:1};
   };
   await fixture.js(`(async()=>{const panel=document.querySelector('#mouse-notebook'),id=${JSON.stringify(note.id)};if(panel.dataset.noteId!==id){const row=[...panel.querySelectorAll('.notebook-note')].find(row=>row.dataset.note===id);if(!row)throw Error('Owned notebook row missing during cleanup');await row.onclick();}if(panel.dataset.noteId!==id)throw Error('Owned notebook selection changed during cleanup');await panel.querySelector('[data-note-command="delete"]').onclick();await MouseFlush();})()`);
   assert.equal((await book.state()).notes.some(row=>row.id===note.id),false,'The actual Notebook delete command removed the owned note');removed.push(note.id);
  }
 }finally{dialog.showMessageBox=originalPrompt;}
 const originalId=baseline.panel.open?baseline.panel.id:baseline.state.ui.active;
 await fixture.js(`(async()=>{const panel=document.querySelector('#mouse-notebook'),id=${JSON.stringify(originalId)},ui=${JSON.stringify(baseline.state.ui)};if(id){const row=[...panel.querySelectorAll('.notebook-note')].find(row=>row.dataset.note===id);if(!row)throw Error('Original notebook row missing during cleanup');await row.onclick();if(panel.dataset.noteId!==id)throw Error('Original notebook selection not restored');}if(${JSON.stringify(baseline.panel.open)}&&panel.hidden)await document.querySelector('#notebook-button').onclick();panel.querySelector('[data-note-view="'+ui.view+'"]').onclick();if(panel.dataset.list&&panel.dataset.list!==String(ui.listOpen))await panel.querySelector('[data-note-command="list"]').onclick();if(!${JSON.stringify(baseline.panel.open)})await panel.querySelector('[data-note-command="close"]').onclick();await MouseFlush();})()`);
 // setUI merges preferences. An explicit undefined removes a rectangle that
 // did not exist before this owned fixture first opened the Notebook.
 await book.setUI({...baseline.state.ui,rect:baseline.state.ui.rect});await book.flush();const state=await book.state(),notes=await Promise.all(state.notes.map(row=>book.get(row.id))),panel=await fixture.js('('+notebookPanelState.toString()+')()');assert.deepEqual(notes,baseline.notes,'All original note entries are unchanged');assert.deepEqual(state,baseline.state,'Original Notebook metadata and UI are restored');assert.equal(panel.open,baseline.panel.open,'Notebook returns its original open/closed state');if(panel.open){assert.equal(panel.id,baseline.panel.id);assert.equal(panel.view,baseline.panel.view);assert.equal(panel.list,baseline.panel.list);}
 return{fixtureCleanupOnly:true,nativeInputClaimed:false,removedIds:removed,notesBefore:baseline.notes.map(note=>({id:note.id,sha256:sha256(Buffer.from(JSON.stringify(note)))})),notesAfter:notes.map(note=>({id:note.id,sha256:sha256(Buffer.from(JSON.stringify(note)))})),uiBefore:baseline.state.ui,uiAfter:state.ui,originalOpen:baseline.panel.open,restoredOpen:panel.open,restored:true};
}
async function waitForOwnedNotebook(fixture,file,scope){
 let result;
 await fixture.until(async()=>{
  const value=await fixture.js(`(${notebookTextReadback.toString()})(${nativeHitTarget.toString()},${JSON.stringify(scope)})`);
  if(!value.open||!value.id||value.title!==file.title||value.text!==TEXT)return false;
  const meta=(await fixture.notebookService.book.state()).notes.find(note=>note.id===value.id&&note.sourceId===file.id);if(!meta)return false;
  const note=await fixture.notebookService.book.get(value.id);if(note.sourceId!==file.id||note.title!==file.title||note.text!==TEXT)return false;
  assertNotebookText(value,file,note,scope);result={state:value,note};return true;
 },'single click archived text selects its own actual Notebook note');
 return result;
}

function readback(){
 const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height}},dialog=document.querySelector('#library-dialog');
 return{open:dialog.open,kind:dialog.dataset.kind,view:document.querySelector('#library-rows').dataset.view,theme:MouseTest.model.theme,query:document.querySelector('#library-query').value,
  rows:[...dialog.querySelectorAll('.library-row')].map(row=>{const open=row.querySelector('.library-file-open'),image=row.querySelector('.library-icon'),check=row.querySelector('.library-check');return{id:row.dataset.id,content:open?.textContent||'',tag:open?.tagName,aria:open?.getAttribute('aria-label'),title:open?.title,draggable:open?.draggable,
   controls:row.querySelectorAll('.library-actions button,.library-remove').length,open:open?rect(open):null,checkbox:check?{bounds:rect(check),checked:check.checked}:null,image:image?{bounds:rect(image),src:image.src,loaded:image.dataset.loaded==='true',width:image.naturalWidth,height:image.naturalHeight}:null};})};
}
function installReceiver(){
 globalThis.__mouse637LibraryReceiver?.dispose();const box=document.createElement('div'),drops=[],over=[],events=[],readErrors=[],types=['dragenter','dragover','dragleave','drop'];let pendingReads=0,observedEvents=0;box.id='mouse637-library-drop';box.textContent='Drop owned file';box.style.cssText='position:fixed;z-index:2147483000;left:18px;top:150px;width:160px;height:96px;box-sizing:border-box;padding:36px 5px;color:white;background:rgb(37,143,191);font:14px system-ui';document.body.append(box);
 const describe=node=>node?{tag:node.tagName||'',id:String(node.id||'').slice(0,160)}:null,rect=node=>{const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height}};
 const trace=event=>{const value={type:event.type,trusted:event.isTrusted,at:Date.now(),target:describe(event.target),receiver:box===event.target||box.contains(event.target),client:{x:event.clientX,y:event.clientY},screen:{x:event.screenX,y:event.screenY},types:[...(event.dataTransfer?.types||[])],effectAllowed:event.dataTransfer?.effectAllowed||'',dropEffect:event.dataTransfer?.dropEffect||'',defaultPrevented:event.defaultPrevented};observedEvents++;if(events.length<128)events.push(value);else events[127]=value;};
 const dragover=event=>{if(box===event.target||box.contains(event.target)){event.preventDefault();event.dataTransfer.dropEffect='copy';over.push({trusted:event.isTrusted,at:Date.now()});}},drop=async event=>{if(box!==event.target&&!box.contains(event.target))return;event.preventDefault();const items=[...event.dataTransfer.files],record={trusted:event.isTrusted,types:[...event.dataTransfer.types],at:Date.now(),files:[]};pendingReads++;try{for(const file of items)record.files.push({name:file.name,type:file.type,size:file.size,bytes:[...new Uint8Array(await file.arrayBuffer())]});drops.push(record);}catch(error){if(readErrors.length<16)readErrors.push({at:Date.now(),message:String(error.message||error).slice(0,500)});throw error;}finally{pendingReads--;}};
 for(const type of types)document.addEventListener(type,trace,true);document.addEventListener('dragover',dragover);document.addEventListener('drop',drop);
 globalThis.__mouse637LibraryReceiver={drops,over,reset(){drops.length=0;over.length=0;events.length=0;readErrors.length=0;observedEvents=0;},snapshot(){const point={x:98,y:198},hit=document.elementFromPoint(point.x,point.y),dim=document.querySelector('[data-mouse-sidebar-dim]');return{at:Date.now(),url:location.href,scroll:{x:scrollX,y:scrollY},viewport:{width:innerWidth,height:innerHeight},bounds:rect(box),point,hit:{...describe(hit),receiver:hit===box||box.contains(hit)},dim:dim?{bounds:rect(dim),pointerEvents:getComputedStyle(dim).pointerEvents,inert:dim.inert}:null,observedEvents,events:events.slice(),over:over.slice(),drops:drops.slice(),pendingReads,readErrors:readErrors.slice()};},dispose(){for(const type of types)document.removeEventListener(type,trace,true);document.removeEventListener('dragover',dragover);document.removeEventListener('drop',drop);box.remove();delete globalThis.__mouse637LibraryReceiver;}};
 return true;
}
async function observeTransfer({entry,records,fixture,stage}){
 const value={stage,at:Date.now(),pages:[]};entry.observations??=[];entry.observations.push(value);
 const attempt=async(target,key,read)=>{try{target[key]=await read();}catch(error){target[key+'Error']=String(error.message||error).slice(0,500);}};
 await attempt(value,'sourceEvents',()=>fixture.js('globalThis.__mouse637LibraryInput?.events.slice()||[]'));
 for(const record of records){const page={tabId:record.id};value.pages.push(page);await attempt(page,'native',()=>fixture.nativeState(record));await attempt(page,'identity',()=>fixture.identity(record));await attempt(page,'receiver',()=>fixture.pageJS(record,'globalThis.__mouse637LibraryReceiver?.snapshot()||null'));}
 return value;
}
function assertRows(state,files,view,theme){
 assert.equal(state.open,true);assert.equal(state.kind,'captures');assert.equal(state.view,view);assert.equal(state.theme,theme);assert.equal(state.rows.length,2);
 for(const file of files){const row=state.rows.find(item=>item.id===file.id);assert.ok(row);assert.equal(row.tag,'BUTTON');assert.equal(row.aria,file.title);assert.equal(row.title,file.title);assert.equal(row.draggable,true);assert.equal(row.controls,0);assert.ok(row.open.width>30&&row.open.height>30);assert.ok(row.checkbox.bounds.width>0&&row.checkbox.bounds.height>0);
  assert.equal(row.content,file.type==='text/plain'?TEXT:'');if(file.type==='image/png'){assert.equal(row.image.loaded,true);assert.equal(row.image.width,160);assert.equal(row.image.height,96);assert.equal(row.checkbox.checked,true);}
 }
}
function assertReceived(value,file,bytes){
 assert.equal(value.trusted,true);assert.ok(value.types.includes('Files'));assert.equal(value.files.length,1);const received=value.files[0];assert.equal(received.name,file.dragName);assert.equal(received.type,file.type);assert.equal(received.size,bytes.length);assert.deepEqual(Buffer.from(received.bytes),bytes);
}
function libraryGuestWitness(record,page){
 return{name:'owned library drop target',tabId:record.id,webContentsId:page.webContentsId,point:{x:page.bounds.x+98,y:page.bounds.y+230},expectedRGB:[37,143,191]};
}

module.exports=async function verifyLibraryActions({app,win,browser,libraryService,localCaptures,fixture,nativeInput,click,text,capture,theme,facts,records}){
 const report={schema:1,source:'Owned local files, native context menu and OS file drops into live panes',files:[],samples:[],menus:[],transfers:[],ok:false};facts.libraryActions=report;
 assert.equal(process.env.CI,'true');assert.equal(app.isPackaged,true);assert.equal(records.length,2);assert.equal(localCaptures.archive.enabled,false);
 const archive=localCaptures.archive,library=libraryService.library,archiveBefore=structuredClone(archive.items),downloadsBefore=structuredClone(library.data.downloads),readsBefore=archive.reads,ownedCaptureIds=[];
 const scope={platform:process.platform,version:app.getVersion()},current=currentWindows64(scope),originalDrag=win.webContents.startDrag,originalPopup=Menu.prototype.popup,source=process.platform==='darwin'?'CGEvent':process.platform==='win32'?'User32':'XTest';let folder,pendingDrag,pendingMenu,error,cleanupError,notebookBefore;
 const selector=id=>'.library-row[data-id='+JSON.stringify(id)+'] .library-file-open',state=()=>fixture.js(`(${readback.toString()})()`),identities=()=>Promise.all(records.map(fixture.identity));
 const raw=new Map(),fileByKey=key=>report.files.find(file=>file.key===key);
 const solid=rgb=>{const data=Buffer.alloc(160*96*4);for(let i=0;i<data.length;i+=4){data[i]=rgb[2];data[i+1]=rgb[1];data[i+2]=rgb[0];data[i+3]=255;}return nativeImage.createFromBitmap(data,{width:160,height:96}).toPNG();};
 async function focus(){app.focus({steal:true});win.show();win.focus();win.webContents.focus();await fixture.until(()=>win.isFocused(),'library native shell focus');}
 async function observe(target,eventsName){await fixture.js(`(()=>{globalThis.__mouse637LibraryInput?.dispose();const target=document.querySelector(${JSON.stringify(target)}),events=[],listener=e=>{const value={type:e.type,trusted:e.isTrusted,matches:e.target===target||target.contains(e.target),target:{tag:e.target?.tagName||'',id:String(e.target?.id||'').slice(0,160)},client:{x:e.clientX,y:e.clientY},screen:{x:e.screenX,y:e.screenY},types:[...(e.dataTransfer?.types||[])],effectAllowed:e.dataTransfer?.effectAllowed||'',dropEffect:e.dataTransfer?.dropEffect||'',at:Date.now()};if(events.length<100)events.push(value);else events[99]=value;};for(const type of ${JSON.stringify(eventsName)})document.addEventListener(type,listener,true);globalThis.__mouse637LibraryInput={events,dispose(){for(const type of ${JSON.stringify(eventsName)})document.removeEventListener(type,listener,true);delete globalThis.__mouse637LibraryInput;}};})()`);}
 async function hit(target){await fixture.js(`document.querySelector(${JSON.stringify(target)}).scrollIntoView({block:'nearest'});true`);await fixture.frame();const value=await fixture.js(`(${nativeHitTarget.toString()})(document.querySelector(${JSON.stringify(target)}),{})`);assert.equal(value.ready,true);const origin=win.getContentBounds();return{x:Math.round(origin.x+value.x),y:Math.round(origin.y+value.y)};}
 const guestWitness=()=>libraryGuestWitness(records[0],fixture.nativeState(records[0]));
 async function captureSample(view,color){
  await click('#library-'+view);await fixture.until(async()=>{const now=await state();return now.rows.find(row=>row.id===fileByKey('archive-image').id)?.image.loaded},'library actual owned image decoded');await fixture.frame();
  const value=await state();assertRows(value,report.files.filter(file=>file.kind==='captures'),view,color);const image=value.rows.find(row=>row.id===fileByKey('archive-image').id).image.bounds;
  const filename='mouse-637-library-captures-'+view+'-'+color+'.png',native=records.map(fixture.nativeState),entry={theme:color,view,state:value,native,capture:filename};report.samples.push(entry);
  await capture(filename,[{name:'owned archive thumbnail',entryId:fileByKey('archive-image').id,point:{x:image.x+image.width/2,y:image.y+image.height/2},expectedRGB:IMAGE_RGB},guestWitness()]);
 }
 win.webContents.startDrag=function(options){
  const observed=pendingDrag?.entry;if(pendingDrag){const data=syncFS.readFileSync(options.file);assert.ok(data.length<100000,'Only the small owned file fixture is observed');observed.nativeFile={name:path.basename(options.file),size:data.length,sha256:sha256(data),hasIcon:!options.icon.isEmpty(),keys:Object.keys(options).sort()};pendingDrag.signal(observed.nativeFile);observed.nativeCall={startedAt:Date.now()};}
  try{return Reflect.apply(originalDrag,this,arguments);}finally{if(observed?.nativeCall)observed.nativeCall.returnedAt=Date.now();}
 };
 Menu.prototype.popup=function(options){
  if(pendingMenu&&[localCaptures.fileActions.lastMenu,libraryService.fileActions.lastMenu].includes(this)){
   pendingMenu.popup={windowId:options.window.id,x:options.x,y:options.y};this.once('menu-will-show',()=>{pendingMenu.shownAt=Date.now();});const row=pendingMenu;this.once('menu-will-close',()=>{row.closedAt=Date.now();});
  }
  return Reflect.apply(originalPopup,this,arguments);
 };
 async function menu(file,{preview=false,captureName}={}){
  await focus();const target=selector(file.id),point=await hit(target);await observe(target,['contextmenu']);const entry={id:file.id,kind:file.kind,shownAt:null,closedAt:null,keys:[],items:[],state:await state(),contentBounds:win.getContentBounds()};report.menus.push(entry);pendingMenu=entry;
  assert.equal(await nativeInput.testRightClick(point.x,point.y),true);const service=file.kind==='captures'?localCaptures.fileActions:libraryService.fileActions;
  await fixture.until(()=>entry.shownAt!==null&&!!service.lastMenu,'actual native file menu shown');const popup=service.lastMenu;entry.items=popup.items.map(item=>({id:item.id||'',label:item.label||'',type:item.type,enabled:item.enabled,visible:item.visible}));
  const events=await fixture.js('__mouse637LibraryInput.events');assert.ok(events.some(event=>event.type==='contextmenu'&&event.trusted&&event.matches));entry.input={selector:target,action:'context-menu',pid:process.pid,source,point,at:Date.now(),events};facts.nativeInputs.push(entry.input);
  entry.locale=await fixture.js('MouseTest.model.locale');const expected=metadata({...file,type:file.archiveType},file.kind,entry.locale);entry.metadata=expected;assert.deepEqual(entry.items.slice(0,3).map(item=>item.label),expected.labels);assert.ok(entry.items.slice(0,3).every(item=>!item.enabled));
  assertFileMenu(entry,file,scope);
  if(captureName){entry.capture=captureName;entry.native=records.map(fixture.nativeState);await capture(captureName,[guestWitness()]);}
  for(const key of preview?['HOME','ENTER']:['ESC']){const linux={HOME:'Home',ENTER:'Return',ESC:'Escape'};assert.equal(await nativeInput.testKey(process.platform==='linux'?linux[key]:key),true);entry.keys.push({key,source,at:Date.now()});await sleep(45);}
  await fixture.until(()=>entry.closedAt!==null&&service.lastMenu===null,'native file menu closes');entry.previewSelected=preview;pendingMenu=null;await fixture.js('__mouse637LibraryInput.dispose()');
  if(preview){await fixture.until(()=>fixture.js('document.querySelector("#local-preview-dialog").open'),'native menu preview opens');const rendered=await fixture.js(`({title:document.querySelector('#local-preview-title').textContent,src:document.querySelector('.local-preview-body img')?.src})`);assert.equal(rendered.title,file.title);assert.deepEqual(nativeImage.createFromDataURL(rendered.src).toBitmap({scaleFactor:1}),nativeImage.createFromBuffer(raw.get(file.key)).toBitmap({scaleFactor:1}));entry.preview=rendered;await click('#local-preview-dialog header button');}
 }
 async function transfer(file,target,index){
  await focus();for(const record of records)await fixture.pageJS(record,'__mouse637LibraryReceiver.reset();true');const control=selector(file.id),from=await hit(control),nativeBefore=fixture.nativeState(target),bounds=nativeBefore.bounds,origin=win.getContentBounds(),to={x:Math.round(origin.x+bounds.x+98),y:Math.round(origin.y+bounds.y+198)};
  const before=await fixture.identity(target),clipBefore=sha256(Buffer.from(await clipboard.readText())),entry={fileKey:file.key,targetTabId:target.id,pane:'p'+(index+1),before,nativeBefore,clipboardBefore:clipBefore,sourceState:await state(),contentBounds:origin};report.transfers.push(entry);await observe(control,['pointerdown','dragstart','pointercancel','pointerup','dragenter','dragover','dragleave','drop','dragend']);
  await observeTransfer({entry,records,fixture,stage:'before'});
  const gesture=createNativeDrag({from,to,folder,file:{name:file.dragName,size:file.size,sha256:file.sha256},remainingMs:fixture.deadline-performance.now()},{screen});pendingDrag={entry,signal:gesture.signal};
  try{
   try{entry.gesture=await gesture.run();}finally{pendingDrag=null;}
   await fixture.until(()=>fixture.pageJS(target,'__mouse637LibraryReceiver.drops.length===1'),'OS file drop reached the intended live page');
  }catch(cause){if(cause.nativeDrag)entry.gesture=cause.nativeDrag;await observeTransfer({entry,records,fixture,stage:'failed'});throw cause;}
  const events=await fixture.js('__mouse637LibraryInput.events');await fixture.js('__mouse637LibraryInput.dispose()');assert.ok(events.some(e=>e.type==='pointerdown'&&e.trusted&&e.matches));assert.ok(events.some(e=>e.type==='dragstart'&&e.trusted&&e.matches));
  entry.input={selector:control,action:'file-drag',pid:process.pid,source,from,to,events};facts.nativeInputs.push(entry.input);entry.received=await fixture.pageJS(target,'__mouse637LibraryReceiver.drops[0]');entry.over=await fixture.pageJS(target,'__mouse637LibraryReceiver.over.slice()');assert.ok(entry.over.some(event=>event.trusted));assertReceived(entry.received,file,raw.get(file.key));
  assert.equal(entry.nativeFile.sha256,file.sha256);assert.equal(entry.nativeFile.size,file.size);assert.equal(entry.nativeFile.name,file.dragName);assert.equal(entry.nativeFile.hasIcon,true);assert.deepEqual(entry.nativeFile.keys,['file','icon']);
  entry.after=await fixture.identity(target);fixture.assertIdentity(before,entry.after);entry.nativeAfter=fixture.nativeState(target);entry.clipboardAfter=sha256(Buffer.from(await clipboard.readText()));assert.equal(entry.clipboardAfter,clipBefore);entry.libraryStillOpen=(await state()).open;assert.equal(entry.libraryStillOpen,true);
 }
 try{
  if(current)notebookBefore=await snapshotNotebook(fixture);
  await fixture.switchDesk(records[0].desk);await fixture.setLayout(records);report.pages={before:await identities()};for(const record of records)await fixture.pageJS(record,`(${installReceiver.toString()})()`);
  folder=await fs.mkdtemp(path.join(app.getPath('userData'),'mouse637-library-'));const query='Mouse637 owned library';report.query=query;
  for(const spec of [{key:'archive-image',kind:'captures',type:'image/png',title:query+' image',bytes:solid(IMAGE_RGB),filename:'mouse-637-library-source.png',rgb:IMAGE_RGB},{key:'archive-text',kind:'captures',type:'text/plain',title:query+' text',bytes:Buffer.from(TEXT),filename:'mouse-637-library-source.txt'},{key:'download-image',kind:'downloads',type:'image/png',title:query+' download.png',bytes:solid(DOWNLOAD_RGB),filename:'mouse-637-library-download.png',rgb:DOWNLOAD_RGB}]){
   let row;if(spec.kind==='captures'){row=await archive.add({type:spec.type==='text/plain'?'text':'image',data:spec.bytes,title:spec.title,source:'mouse637-owned-file-fixture'});assert.ok(row);ownedCaptureIds.push(row.id);}else{const file=path.join(folder,spec.title);await fs.writeFile(file,spec.bytes);row={id:'mouse637-'+randomUUID(),filename:spec.title,title:spec.title,path:file,state:'completed',received:spec.bytes.length,total:spec.bytes.length,at:Date.now()};library.data.downloads.unshift(row);}
   const bytes=spec.kind==='captures'?await require('./mouse-capture-archive.cjs').readBounded(path.join(archive.root,row.filename),100000):await fs.readFile(row.path);raw.set(spec.key,bytes);await fs.writeFile(spec.filename,bytes);
   report.files.push({key:spec.key,kind:spec.kind,id:row.id,type:spec.type,title:row.title,filename:row.filename,at:row.at,dragName:spec.kind==='captures'?path.parse(row.title).name+(spec.type==='text/plain'?'.txt':'.png'):row.filename,size:bytes.length,sha256:sha256(bytes),artifact:spec.filename,...(spec.rgb?{rgb:spec.rgb}:{}),archiveType:spec.type==='text/plain'?'text':'image'});
  }
  await libraryService.flush();win.webContents.send('mouse:library-changed');await click('#downloads-button');await click('[data-library=captures]');await text('#library-query',query);await click('.library-row[data-id='+JSON.stringify(fileByKey('archive-image').id)+'] .library-check');
  for(const color of ['light','dark']){
   await theme(color);await captureSample('list',color);await captureSample('grid',color);
   if(color==='light')await menu(fileByKey('archive-image'),{preview:true,captureName:'mouse-637-library-context.png'});
  }
  const textFile=fileByKey('archive-text');report.textPreview={input:await click(selector(textFile.id))};
  if(current){
   Object.assign(report.textPreview,await waitForOwnedNotebook(fixture,textFile,scope));assert.equal(notebookBefore.notes.some(note=>note.id===report.textPreview.note.id),false,'The selected random archive copy creates its own note');
   report.textPreview.closeInput=await click('#mouse-notebook [data-note-command="close"]');await fixture.until(()=>fixture.js('document.querySelector("#mouse-notebook").hidden&&document.querySelector("#notebook-button").getAttribute("aria-expanded")==="false"'),'native Notebook close keeps the archived text');
  }else{await fixture.until(()=>fixture.js('document.querySelector("#local-preview-dialog").open'),'single click text preview');report.textPreview.state=await fixture.js(`({title:document.querySelector('#local-preview-title').textContent,text:document.querySelector('.local-text-full').textContent,nested:document.querySelector('.local-text-full').children.length})`);assert.equal(report.textPreview.state.text,TEXT);assert.equal(report.textPreview.state.title,textFile.title);assert.equal(report.textPreview.state.nested,0);await click('#local-preview-dialog header button');}
  await click('#library-list');await transfer(fileByKey('archive-image'),records[0],0);await transfer(fileByKey('archive-text'),records[1],1);
  await click('[data-library=downloads]');await text('#library-query',query);await fixture.until(async()=>{const value=await state();return value.rows.length===1&&value.rows[0].image.loaded},'owned downloaded image ready');report.downloadState=await state();assert.equal(report.downloadState.rows[0].controls,0);await menu(fileByKey('download-image'));await transfer(fileByKey('download-image'),records[0],0);
  await click('#library-close');report.pages.after=await identities();for(let i=0;i<2;i++)fixture.assertIdentity(report.pages.before[i],report.pages.after[i]);report.pages.identityPreserved=true;
 }catch(e){error=e;report.error={message:String(e.message),stack:String(e.stack).slice(0,5000)};}
 finally{
  win.webContents.startDrag=originalDrag;Menu.prototype.popup=originalPopup;
  const cleanup=async fn=>{try{await fn();}catch(e){cleanupError||=e;}};
  await cleanup(async()=>{localCaptures.fileActions.lastMenu?.closePopup(win);libraryService.fileActions.lastMenu?.closePopup(win);await fixture.js('globalThis.__mouse637LibraryInput?.dispose();const p=document.querySelector("#local-preview-dialog");if(p.open)p.close();MouseTest.browsing.close();true');});
  if(current&&notebookBefore)await cleanup(async()=>{report.notebookCleanup=await restoreOwnedNotebook(fixture,notebookBefore,fileByKey('archive-text'));});
  for(const record of records)await cleanup(()=>fixture.pageJS(record,'globalThis.__mouse637LibraryReceiver?.dispose();true'));
  await cleanup(async()=>{await archive.remove(ownedCaptureIds);assert.deepEqual(archive.items,archiveBefore);assert.equal(archive.enabled,false);assert.equal(archive.reads,readsBefore);library.data.downloads=downloadsBefore;await libraryService.flush();report.restored={archiveEntries:true,downloads:true,collectorUnchanged:true};});
  if(folder)await cleanup(()=>fs.rm(folder,{recursive:true,force:true}));await cleanup(()=>fixture.setLayout(records));
  report.ok=!error&&!cleanupError;
 }
 if(error||cleanupError)throw error||cleanupError;return report;
};
module.exports.readback=readback;module.exports.installReceiver=installReceiver;module.exports.libraryGuestWitness=libraryGuestWitness;module.exports.observeTransfer=observeTransfer;module.exports.assertRows=assertRows;module.exports.assertReceived=assertReceived;module.exports.IMAGE_RGB=IMAGE_RGB;module.exports.DOWNLOAD_RGB=DOWNLOAD_RGB;module.exports.TEXT=TEXT;
module.exports.assertFileMenu=assertFileMenu;module.exports.notebookTextReadback=notebookTextReadback;module.exports.assertNotebookText=assertNotebookText;module.exports.currentWindows64=currentWindows64;module.exports.snapshotNotebook=snapshotNotebook;module.exports.restoreOwnedNotebook=restoreOwnedNotebook;module.exports.waitForOwnedNotebook=waitForOwnedNotebook;
