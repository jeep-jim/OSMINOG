'use strict';
// Called only by the installed Mac62 notebook fixture. Guest fields/text belong
// to its existing loopback pages. No user page, profile or clipboard is read.
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const sha=value=>createHash('sha256').update(value).digest('hex'),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const COMPOSITE_FRAMES=4,COMPOSITE_BUDGET=6000,COMPOSITE_SOURCE='Windows desktopCapturer screen crop';
function requireCorrectionCompositor(value){
 assert.equal(value.shell.quickOverlay,true,'Correction DOM overlay is not ready');
 assert.equal(value.native.shellTop,true,'Correction native shell is not raised');
}
function opaqueCorrectionPaint(chain){
 assert.ok(Array.isArray(chain)&&chain.length>0&&chain.length<16,'Complete computed paint ancestry required');
 // The element's opaque background is drawn after its own filtered backdrop.
 // Ancestor backdrop/filter effects and subtree opacity remain unsupported.
 // https://drafts.csswg.org/filter-effects-2/#BackdropFilterProperty
 for(const [index,node]of chain.entries())assert.ok(node.opacity==='1'&&node.visibility==='visible'&&node.display!=='none'&&node.filter==='none'&&(index===0||node.backdropFilter==='none')&&node.mixBlendMode==='normal','Correction witness has filtered or translucent paint');
 const match=/^rgb\((\d+), (\d+), (\d+)\)$/.exec(chain[0].background);assert.ok(match,'Opaque computed correction paint required');
 const rgb=match.slice(1).map(Number);assert.ok(rgb.every(value=>value>=0&&value<=255));return[...rgb,255];
}
function correctionCompositePixels(bitmap,binding){
 requireCorrectionCompositor(binding.snapshot);
 const {snapshot,window:w}=binding,{shell,guest,native}=snapshot,b=shell.rect,a=shell.style.accept.rect,r=shell.style.reject.rect,f=shell.suggestion.anchor.field;
 const scaleX=bitmap.width/w.bounds.width,scaleY=bitmap.height/w.bounds.height;
 assert.ok(scaleX>=.25&&scaleX<=4&&scaleY>=.25&&scaleY<=4&&Math.abs(scaleX-scaleY)<=1/Math.min(w.bounds.width,w.bounds.height),'Own window PNG scale differs');
 const targets=[['bubble',{x:b.x+24,y:b.y+b.height-18},shell.paint],['accept',{x:a.x+6,y:a.y+a.height/2},shell.style.accept.paint],['reject',{x:r.x+6,y:r.y+r.height/2},shell.style.reject.paint],['field',{x:f.x+f.width-16,y:f.y+f.height/2},guest.paint]];
 const points=targets.map(([label,css,paint])=>{
  const expected=opaqueCorrectionPaint(paint),x=Math.floor((w.content.x-w.bounds.x+css.x*native.shellZoom)*scaleX),y=Math.floor((w.content.y-w.bounds.y+css.y*native.shellZoom)*scaleY),samples=[];
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   const px=x+dx,py=y+dy;assert.ok(px>=0&&py>=0&&px<bitmap.width&&py<bitmap.height,'Correction witness lies outside its own window PNG');
   const at=(py*bitmap.width+px)*4,rgba=[bitmap.data[at+2],bitmap.data[at+1],bitmap.data[at],bitmap.data[at+3]];samples.push({x:px,y:py,rgba});
  }
  return{label,css,expected,samples,matched:samples.every(sample=>sample.rgba[3]===255&&sample.rgba.slice(0,3).every((value,i)=>Math.abs(value-expected[i])<=2))};
 });
 return{schema:1,scaleX,scaleY,tolerance:2,points,accepted:points.every(point=>point.matched)};
}
async function observeCorrectionComposite({proof,expected,read,capture,inspect,now=Date.now}){
 Object.assign(proof,{schema:1,source:COMPOSITE_SOURCE,maxFrames:COMPOSITE_FRAMES,timeoutMs:COMPOSITE_BUDGET,startedAt:now(),observations:[],passed:false});
 proof.deadlineAt=proof.startedAt+COMPOSITE_BUDGET;
 const live=()=>assert.ok(now()<proof.deadlineAt,'Correction composite exceeded its bounded observation');
 const bounded=async(operation,limit)=>{live();let timer;try{return await Promise.race([Promise.resolve().then(operation),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Correction composite observation timed out')),Math.min(limit,proof.deadlineAt-now()));})]);}finally{clearTimeout(timer);}};
 try{
  for(let sequence=1;sequence<=COMPOSITE_FRAMES;sequence++){
   live();const row={sequence,startedAt:now()};proof.observations.push(row);
   row.before=await bounded(read,1500);assert.deepEqual(row.before,expected,'Correction token/page/theme/geometry changed before capture');
   row.captureStartedAt=now();const frame=await bounded(()=>capture(row),2500);row.image=frame.image;row.captureCompletedAt=now();
   row.pixels=inspect(frame.png,row.before);live();row.after=await bounded(read,1500);
   assert.deepEqual(row.after,expected,'Correction token/page/theme/geometry changed during capture');
   row.accepted=row.pixels.accepted===true;
   if(row.accepted){live();proof.acceptedSequence=sequence;proof.image=row.image;proof.completedAt=now();proof.passed=true;return proof;}
  }
  throw Error('No painted correction and guest field in the bounded own-window frames');
 }catch(error){proof.completedAt=now();proof.failure={name:error.name,message:error.message};throw error;}
}
// Serialized into the owned guest. Its selector must be an explicit argument,
// not a reference to the main-process closure that builds the script.
function readGuestField(selector){
 const e=document.querySelector(selector),r=e.getBoundingClientRect(),n=document.querySelector('#nested'),paint=[];
 for(let node=e;node&&paint.length<16;node=node.parentElement){const s=getComputedStyle(node);paint.push({background:s.backgroundColor,opacity:s.opacity,visibility:s.visibility,display:s.display,filter:s.filter,backdropFilter:s.backdropFilter,mixBlendMode:s.mixBlendMode});}
 return{selector,value:e.isContentEditable?e.textContent:e.value,focused:document.activeElement===e,rect:{x:r.x,y:r.y,width:r.width,height:r.height},viewport:{width:innerWidth,height:innerHeight},url:location.href,timeOrigin:performance.timeOrigin,scrollX,scrollY,nestedScroll:n?.scrollTop||0,paint};
}
function readCorrectionShell(){
 const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
 const paint=e=>{const chain=[];for(let node=e;node&&chain.length<16;node=node.parentElement){const s=getComputedStyle(node);chain.push({background:s.backgroundColor,opacity:s.opacity,visibility:s.visibility,display:s.display,filter:s.filter,backdropFilter:s.backdropFilter,mixBlendMode:s.mixBlendMode});}return chain;};
 const e=document.querySelector('#input-correction-bubble'),s=getComputedStyle(e),button=name=>{const e=document.querySelector('[data-input-correction='+name+']'),s=getComputedStyle(e);return{text:e.textContent,background:s.backgroundColor,color:s.color,border:s.borderWidth,rect:rect(e),paint:paint(e)};};
 return{theme:document.documentElement.dataset.theme,quickOverlay:document.body.classList.contains('quick-overlay-open'),visible:!e.hidden,suggestion:MouseTest.inputLanguageUI.suggestion,rect:rect(e),placement:e.dataset.placement,paint:paint(e),style:{background:s.backgroundColor,color:s.color,border:s.borderWidth,accept:button('accept'),reject:button('reject')}};
}
function correctionGridGeometry(value){
 assert.ok(value&&Array.isArray(value.pages)&&value.pages.length>=2,'Complete native correction grid required');
 const rect=(value,label)=>{
  assert.ok(value&&typeof value==='object'&&!Array.isArray(value),'Native correction '+label+' missing');
  assert.deepEqual(Object.keys(value).sort(),['height','width','x','y'],'Exact native correction rectangle required');
  assert.ok(Object.values(value).every(Number.isFinite)&&value.width>0&&value.height>0,'Finite positive native correction rectangle required');
  return{...value};
 };
 return{...value,pages:value.pages.map(page=>{
  const view=rect(page.bounds,'view'),parent=page.parentBounds===null?null:rect(page.parentBounds,'parent'),cached=rect(page.cachedBounds,'cached bounds');
  const bounds={...view,x:view.x+(parent?.x||0),y:view.y+(parent?.y||0)},clip=parent||bounds;
  const x=Math.max(bounds.x,clip.x),y=Math.max(bounds.y,clip.y);
  const visibleBounds={x,y,width:Math.max(0,Math.min(bounds.x+bounds.width,clip.x+clip.width)-x),height:Math.max(0,Math.min(bounds.y+bounds.height,clip.y+clip.height)-y)};
  assert.deepEqual(bounds,cached,'Actual correction pane moved from its grid rectangle');
  assert.deepEqual(visibleBounds,cached,'Actual correction pane is clipped');
  // BrowserWorkspace retains a lazily created clipping host. Match the same
  // full-pane geometry required by nativeGridReady, not that internal topology.
  // Only an identity host is equivalent to a directly attached page here.
  if(parent){assert.equal(view.x,0);assert.equal(view.y,0);assert.deepEqual(parent,cached,'Restored correction host differs from its full pane');}
  for(const key of ['visible','parentVisible','attached'])assert.equal(page[key],true,'Native correction pane is hidden or detached');
  assert.equal(page.page?.width,bounds.width,'Native correction guest viewport width differs');
  assert.equal(page.page?.height,bounds.height,'Native correction guest viewport height differs');
  const {bounds:rawView,parentBounds:rawParent,...state}=page;
  return{state,bounds,visibleBounds};
 })};
}
function requireCorrectionGridPreserved(before,after){
 assert.deepEqual(correctionGridGeometry(after),correctionGridGeometry(before),'Native correction changed the actual grid, page identity, viewport or scroll');
}
// Passive CI observations of this fixture's five non-secret controls only.
// This function is serialized into its already-owned loopback guest.
function installCorrectionInputObservation(){
 try{globalThis.__mouse665InputObservation?.dispose();}catch{}
 const ids=new Set(['message','typing-control','typing-editable','editor','nested-message']),limit=128,rows=[],listeners=[];
 let total=0,disposed=false;
 const clock=()=>({wallAt:Date.now(),performanceNow:performance.now(),timeOrigin:performance.timeOrigin});
 const field=target=>{for(let node=target;node&&node!==document;node=node.parentElement)if(ids.has(node.id)&&document.getElementById(node.id)===node)return node;return null;};
 const state=e=>{
  if(!e)return null;
  const value=e.isContentEditable?e.textContent:e.value,selection={start:null,end:null,collapsed:null,inside:null};
  if(e.isContentEditable){const s=getSelection();if(s){selection.collapsed=s.isCollapsed;selection.inside=!!(s.anchorNode&&s.focusNode&&e.contains(s.anchorNode)&&e.contains(s.focusNode));if(selection.inside){selection.anchorOffset=s.anchorOffset;selection.focusOffset=s.focusOffset;}}}
  else{selection.start=Number.isInteger(e.selectionStart)?e.selectionStart:null;selection.end=Number.isInteger(e.selectionEnd)?e.selectionEnd:null;selection.collapsed=selection.start!==null&&selection.start===selection.end;}
  return{selector:'#'+e.id,focused:document.activeElement===e,documentFocused:document.hasFocus(),connected:e.isConnected===true,textLength:typeof value==='string'?value.length:null,sampleMatch:value==='ghbdtn vbh',selection};
 };
 const inputTypes=new Set(['insertText','insertReplacementText','insertFromPaste','insertCompositionText','deleteContentBackward','deleteContentForward','historyUndo','historyRedo']);
 const observe=event=>{
  if(disposed)return;
  try{const e=field(event.type==='selectionchange'?document.activeElement:event.target);if(!e)return;const row={sequence:++total,clock:clock(),event:event.type,trusted:event.isTrusted===true,defaultPrevented:event.defaultPrevented===true,composing:event.isComposing===true,inputType:typeof event.inputType==='string'?(inputTypes.has(event.inputType)?event.inputType:'other'):null,field:state(e)};rows.push(row);if(rows.length>limit)rows.shift();}
  catch{rows.push({sequence:++total,clock:clock(),event:event.type,readError:true});if(rows.length>limit)rows.shift();}
 };
 for(const name of ['beforeinput','input','selectionchange','focusin','focusout','compositionstart','compositionend']){document.addEventListener(name,observe,{passive:true});listeners.push(name);}
 const installedAt=clock();
 globalThis.__mouse665InputObservation={
  read(selector){try{return{schema:1,installedAt,readAt:clock(),limit,total,dropped:Math.max(0,total-limit),rows:rows.map(row=>structuredClone(row)),current:ids.has(selector?.slice(1))?state(document.getElementById(selector.slice(1))):null};}catch{return{schema:1,readAt:clock(),readError:true};}},
  dispose(){if(disposed)return;disposed=true;for(const name of listeners)try{document.removeEventListener(name,observe);}catch{}}
 };
}
function observeCorrectionInputMessages({ipcMain,win,browser,page,now=Date.now}){
 const {PROPOSAL,GEOMETRY,FOCUS,TOKEN}=require('./mouse-input-language.cjs'),wc=page.view.webContents,shell=win.webContents,limit=128,rows=[],readErrors=[],listeners=[];
 let total=0,errorCount=0,guestCopies=0,lastGuest=null,frozen=null,stopped=false;
 const error=label=>{errorCount++;if(readErrors.length<16)readErrors.push(label);};
 const read=(label,fn)=>{try{return fn();}catch{error(label);return null;}};
 const integer=value=>Number.isSafeInteger(value)?value:null;
 const rect=value=>value&&['x','y','width','height'].every(key=>Number.isFinite(value[key]))?Object.fromEntries(['x','y','width','height'].map(key=>[key,value[key]])):null;
 const context=()=>({pid:process.pid,pageId:page.id,webContentsId:wc.id,
  pageOwned:read('page-owned',()=>browser.tabs.get(page.id)===page&&page.view.webContents===wc),browserDisposed:browser.disposed===true,projectMatches:page.project===browser.project,
  managedExtension:page.managedExtension===true,ephemeral:page.ephemeral===true,pageVisible:page.visible===true,
  bankPresent:!!browser.mouseDesktops?.bank,deskAssigned:read('desk-assigned',()=>!!browser.mouseDesktops?.bank?.members[page.id]),activeDesk:read('active-desk',()=>!!browser.mouseDesktops?.bank&&browser.mouseDesktops.bank.members[page.id]===browser.mouseDesktops.bank.active),
  windowFocused:read('window-focus',()=>win.isFocused()),guestFocused:read('guest-focus',()=>wc.isFocused()),shellFocused:read('shell-focus',()=>shell.isFocused()),guestDestroyed:read('guest-destroyed',()=>wc.isDestroyed()),
  guestLoopback:read('guest-loopback',()=>new URL(wc.getURL()).hostname==='127.0.0.1'),navigationEpoch:integer(page.navigationEpoch),
  nativeVisible:read('native-visible',()=>page.view.getVisible()),parentVisible:read('parent-visible',()=>page.clipView?.getVisible()??true),
  attached:read('attached',()=>win.contentView.children.includes(page.clipView||page.view)&&(!page.clipView||page.clipView.children.includes(page.view))),
  shellTop:read('shell-top',()=>win.contentView.children.at(-1)===win.mouseShellView),view:read('view-bounds',()=>rect(page.view.getBounds())),parent:read('parent-bounds',()=>page.clipView?rect(page.clipView.getBounds()):null)
 });
 const payload=value=>{
  if(value===null)return{kind:'null'};
  if(!value||typeof value!=='object'||Array.isArray(value))return{kind:typeof value};
  const token=typeof value.token==='string'&&TOKEN.test(value.token)?value.token:null,anchor=value.anchor;
  return{kind:'object',keyCount:Object.keys(value).length,tokenSha256:token?sha(token):null,
   originalLength:typeof value.original==='string'?value.original.length:null,replacementLength:typeof value.replacement==='string'?value.replacement.length:null,
   from:['en','ru'].includes(value.from)?value.from:null,to:['en','ru'].includes(value.to)?value.to:null,
   anchor:anchor&&typeof anchor==='object'?Object.fromEntries(['x','y','width','height','viewportWidth','viewportHeight','offsetX','offsetY','scale'].map(key=>[key,Number.isFinite(anchor[key])?anchor[key]:null])):null};
 };
 for(const [channel,name]of [[PROPOSAL,'proposal'],[GEOMETRY,'geometry'],[FOCUS,'focus']]){
  const listener=(event,value)=>{
   if(stopped)return;
   try{
    const sender=event?.sender===wc?'guest':channel===FOCUS&&event?.sender===shell?'shell':null;if(!sender)return;
    rows.push({sequence:++total,wallAt:now(),message:name,sender,webContentsId:event.sender.id,mainFrame:event.senderFrame===event.sender.mainFrame,frameDetached:event.senderFrame?.detached===true,frameProcessId:integer(event.senderFrame?.processId),frameRoutingId:integer(event.senderFrame?.routingId),state:context(),payload:payload(value)});
    if(rows.length>limit)rows.shift();
   }catch{error('message-observation');}
  };
  // Production handlers are already installed. Append; never wrap, prevent,
  // reorder, or pretend these later observations are their refusal reasons.
  ipcMain.on(channel,listener);listeners.push([channel,listener]);
 }
 return{
  copyGuest(value){if(stopped)return;try{lastGuest={copySequence:++guestCopies,copiedAt:now(),value:structuredClone(value)};}catch{error('guest-copy');}},
  freeze(){
   if(frozen)return frozen;
   stopped=true;const frozenAt=now();for(const [channel,listener]of listeners)read('remove-listener',()=>ipcMain.removeListener(channel,listener));
   const finalState=read('final-state',context);
   frozen={schema:1,diagnosticOnly:true,observationOrder:'after existing IPC handlers',guestBoundary:'last existing guest read before cleanup',limit,total,dropped:Math.max(0,total-limit),rows:structuredClone(rows),guestCopies,lastGuest,frozenAt,finalState,readErrors:[...readErrors],readErrorCount:errorCount};return frozen;
  }
 };
}
module.exports=async function inputAnchorSmoke({win,browser,pageId,native,clipboard,globalCapture,js,until,click,capture,chooseTheme,stableGrid,report,output}){
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'win32');assert.ok(process.argv.includes('--mouse-662-notebook-smoke'));
 const page=browser.tabs.get(pageId),wc=page?.view.webContents;assert.ok(wc&&!wc.isDestroyed()&&page.visible);assert.equal(new URL(wc.getURL()).hostname,'127.0.0.1');
 const guest=source=>wc.executeJavaScript(source),originalBounds=win.getBounds(),originalZoom=wc.getZoomFactor(),osBefore=await js('MouseNative.inputLanguage("state")');
 assert.ok(originalBounds.width>=832,'The native fixture needs room for an actual 32px window resize');
 const before=await stableGrid('grid before input correction'),result={schema:1,actualInstalled:true,fixtureOnly:true,physicalUserDeviceVerified:false,pageId,webContentsId:wc.id,source:'installed controller/service/shell with User32 field input',sample:'ghbdtn vbh',replacement:'привет мир',next:'ghbdtn vbh gj;fkeqcnf',nextReplacement:'привет мир пожалуйста',nativeBefore:before,inputs:[],keys:[],cases:[],wheels:[],composites:[],osBefore};
 report.checks.inputCorrection=result;
 const observations=observeCorrectionInputMessages({ipcMain:require('electron').ipcMain,win,browser,page});
 const dom=async selector=>{const value=await guest('(()=>{const field=('+readGuestField.toString()+')('+JSON.stringify(selector)+');let observation=null;try{observation=globalThis.__mouse665InputObservation?.read('+JSON.stringify(selector)+')||null;}catch{}return{field,observation};})()');observations.copyGuest(value.observation);return value.field;};
 const nativeState=()=>{const b=page.view.getBounds(),parent=page.clipView?.getBounds()||null;return{id:page.id,webContentsId:wc.id,view:b,parent,visible:page.view.getVisible(),parentVisible:page.clipView?.getVisible()??true,attached:win.contentView.children.includes(page.clipView||page.view)&&(!page.clipView||page.clipView.children.includes(page.view)),shellTop:win.contentView.children.at(-1)===win.mouseShellView,zoom:wc.getZoomFactor(),shellZoom:win.webContents.getZoomFactor(),content:win.getContentBounds()};};
 const shell=()=>js('('+readCorrectionShell.toString()+')()');
 const snapshot=async selector=>({guest:await dom(selector),native:nativeState(),shell:await shell()});
 const ownWindow=()=>{
  assert.equal(win.isDestroyed(),false);assert.equal(win.isVisible(),true);assert.equal(win.isFocused(),true);assert.equal(win.isMinimized(),false);
  const handle=win.getNativeWindowHandle();assert.equal(handle.length,8);const hwnd=handle.readBigUInt64LE().toString();assert.notEqual(hwnd,'0');
  const content=win.getContentBounds(),physical=require('electron').screen.dipToScreenRect(win,content);
  return{pid:process.pid,hwnd,mediaSourceId:win.getMediaSourceId(),attached:true,visible:true,permissionRequired:false,permissionRequested:false,bounds:{...content},content,physicalBounds:physical,windowBounds:win.getBounds()};
 };
 const composite=async(theme,first)=>{
  const fs=require('node:fs/promises'),path=require('node:path'),execute=require('node:util').promisify(require('node:child_process').execFile),{decodePNG}=require('./mouse-660-avatar-pixels.cjs');
  assert.ok(path.isAbsolute(output));assert.equal(first.shell.theme,theme);
  const expected={snapshot:first,window:ownWindow()},proof={theme,pid:process.pid,pageId,webContentsId:wc.id,token:first.shell.suggestion.token,permissionRequested:false};
  result.composites.push(proof);
  return observeCorrectionComposite({proof,expected,read:async()=>({snapshot:await snapshot('#message'),window:ownWindow()}),
   capture:async row=>{
    const name='notebook-write-input-'+theme+'-window-'+String(row.sequence).padStart(2,'0')+'.png',file=path.join(output,name);
    row.image={name,source:COMPOSITE_SOURCE};
    try{await fs.lstat(file);throw Error('Composite evidence already exists');}catch(error){if(error.code!=='ENOENT')throw error;}
    const {captureOwnClient}=require('./mouse-665-windows-window-capture.cjs');
    const shot=await captureOwnClient(win,globalCapture,{timeoutMs:2000});
    assert.equal(shot.window.hwnd,row.before.window.hwnd);assert.deepEqual(shot.window.expectedPhysicalBounds,row.before.window.physicalBounds);
    row.nativeCapture=shot.window;await fs.writeFile(file,shot.png,{flag:'wx'});
    const stat=await fs.stat(file);assert.ok(stat.isFile()&&stat.size>24&&stat.size<=16*1024*1024,'Bounded own-window PNG required');
    const png=await fs.readFile(file);Object.assign(row.image,{size:png.length,sha256:sha(png)});
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(png.subarray(12,16).toString('ascii'),'IHDR');
    Object.assign(row.image,{width:png.readUInt32BE(16),height:png.readUInt32BE(20)});return{png,image:row.image};
   },inspect:(png,binding)=>correctionCompositePixels(decodePNG(png),binding)});
 };
 function geometry(value){
  // Visible DOM precedes the queued layout ACK and native shell elevation.
  // The bounded offer wait must observe both before freezing all paint fields.
  requireCorrectionCompositor(value);
  const {native:n,guest:g,shell:s}=value;assert.equal(n.visible,true);assert.equal(n.parentVisible,true);assert.equal(n.attached,true);assert.equal(s.visible,true);assert.equal(s.suggestion.pageId,pageId);assert.equal(s.suggestion.source,'page');
  const a=s.suggestion.anchor,v=a.viewport,b=s.rect,f=a.field;for(const key of ['x','y','width','height'])assert.ok(Number.isFinite(f[key]));
  const x=(n.view.x+(n.parent?.x||0)+g.rect.x*n.zoom)/n.shellZoom,y=(n.view.y+(n.parent?.y||0)+g.rect.y*n.zoom)/n.shellZoom;
  assert.ok(Math.abs(f.x-x)<=1&&Math.abs(f.y-y)<=1,'Bubble follows actual field CSS, guest zoom and native parent origin');
  assert.ok(b.x>=v.x+7&&b.y>=v.y+7&&b.x+b.width<=v.x+v.width-7&&b.y+b.height<=v.y+v.height-7,'Bubble remains inside its own WebContentsView');
  if(s.placement==='above')assert.ok(Math.abs(f.y-b.y-b.height-10)<=1);else if(s.placement==='below')assert.ok(Math.abs(b.y-f.y-f.height-10)<=1);else assert.equal(s.placement,'within');
  return value;
 }
 const offer=selector=>until(async()=>{const value=await snapshot(selector);result.lastSnapshot=value;if(!value.shell.visible||!value.shell.suggestion)return false;try{return geometry(value);}catch{return false;}},'actual anchored correction '+selector);
 const hidden=()=>until(()=>js('!MouseTest.inputLanguageUI.suggestion&&document.querySelector("#input-correction-bubble").hidden&&!document.body.classList.contains("quick-overlay-open")'),'correction lowered above unchanged native page');
 const close=async()=>{await js('MouseTest.inputLanguageUI.close().then(()=>true)');await hidden();};
 const guestClick=async selector=>{
  await guest(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest',inline:'nearest'});true`);await sleep(60);
  const r=await dom(selector),n=nativeState(),x=r.rect.x+r.rect.width/2,y=r.rect.y+r.rect.height/2;
  const point={x:Math.round(n.content.x+n.view.x+(n.parent?.x||0)+x*n.zoom),y:Math.round(n.content.y+n.view.y+(n.parent?.y||0)+y*n.zoom)};
  assert.equal(await guest(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),hit=document.elementFromPoint(${x},${y});return e===hit||e.contains(hit)})()`),true);
  await guest('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')();__mouse633Input.begin('+JSON.stringify(selector)+');');
  win.focus();wc.focus();const pointer=native.testPointer(point.x,point.y);assert.equal(pointer.postAccess,true);assert.equal(pointer.warpResult,0);const posted=native.testClick(point.x,point.y);assert.equal(posted,true);
  const events=await until(async()=>{const value=await guest('__mouse633Input.read()');return value.some(event=>event.type==='click'&&event.trusted&&event.matches)?value:null;},'User32 reaches guest '+selector);assert.equal((await dom(selector)).focused,true);
  const proof={selector,pid:process.pid,webContentsId:wc.id,source:'User32',point,posted,events};result.inputs.push(proof);return proof;
 };
 const paste=async(selector,text)=>{
  await hidden();await guestClick(selector);
  // A fresh empty field already satisfies 0..0 before Ctrl+A reaches the guest.
  // Start the existing probe and verify the nested fixture has a real selection to make.
  assert.equal(await guest(`(()=>{
   const selector=${JSON.stringify(selector)};__mouse633Input.begin(selector);
   if(selector!=='#nested-message')return true;
   const e=document.querySelector(selector);
   return document.activeElement===e&&document.hasFocus()&&e.value==='0'&&e.selectionStart===e.selectionEnd;
  })()`),true,'initial nested selection must be collapsed on the focused fixture');
  const selectAll=native.testKey('SELECT_ALL');assert.equal(selectAll,true);
  await until(()=>guest(`(()=>{
   const selector=${JSON.stringify(selector)},e=document.querySelector(selector);
   const keys=__mouse633Input.read().filter(event=>event.type==='keydown'&&event.trusted&&event.matches&&event.selector===selector);
   if(!e||document.activeElement!==e||!document.hasFocus()||keys[0]?.key!=='Control'||keys[1]?.key?.toLowerCase()!=='a')return false;
   if(selector==='#nested-message'&&e.value!=='0')return false;
   return e.isContentEditable?getSelection()?.toString()===e.textContent:e.selectionStart===0&&e.selectionEnd===e.value.length;
  })()`),'native guest Select All');
  await clipboard.writeText(text);const posted=native.testKey('PASTE');assert.equal(posted,true);const events=await until(async()=>{const events=await guest('__mouse633Input.read()'),state=await dom(selector);return state.value===text&&events.some(event=>event.type==='input'&&event.trusted&&event.matches)?events:null;},'native guest clipboard paste');
  const proof={selector,pid:process.pid,webContentsId:wc.id,source:'User32',selectAll,posted,textSha256:sha(Buffer.from(text)),bytes:Buffer.byteLength(text),events};result.keys.push(proof);return proof;
 };
 try{
  assert.equal(await guest('globalThis.mouse660Fixture===true'),true);
  await guest(`(()=>{document.body.innerHTML='<div style="height:340px"></div><textarea id="message" aria-label="Owned message"></textarea><div id="editor" contenteditable="true"><p></p></div><input id="password" type="password">';const style=document.createElement('style');style.textContent='html,body{margin:0!important;padding:0!important;background:#edf1f7!important;color:#172030!important;font:18px system-ui!important}body{height:1800px!important}textarea,[contenteditable],input{box-sizing:border-box;display:block;margin:0 24px 24px;width:calc(100% - 48px);height:56px;min-height:56px;background:#fff;color:#172030;border:1px solid #697385;font:18px system-ui}#editor{height:70px}#editor p{margin:0}';document.head.append(style);try{(${installCorrectionInputObservation.toString()})();}catch{globalThis.__mouse665InputObservation={read:()=>({schema:1,readError:true}),dispose(){}};}scrollTo(0,0);return true})()`);
  if(['6.0.63','6.0.65'].includes(report.version))await require('./mouse-665-windows-input-typing-smoke.cjs')({win,wc,native,guest,js,until,dom,nativeState,snapshot,geometry,close,hidden,chooseTheme,click,result});
  for(const theme of ['dark','light']){
   await close();wc.setZoomFactor(originalZoom);win.setBounds(originalBounds);await stableGrid('restored grid before '+theme+' input');await chooseTheme(theme);
   // Each theme owns a fresh fixture field. A prior explicit Cancel must keep
   // suppressing that same draft; changing the product rule to aid a test is wrong.
   await guest('(()=>{const old=document.querySelector("#message"),fresh=old.cloneNode(false);fresh.value="";old.replaceWith(fresh);scrollTo(0,0);return true})()');await paste('#message',result.sample);
   const first=await offer('#message');assert.equal(first.shell.placement,'above');assert.equal(first.shell.suggestion.original,result.sample);assert.equal(first.shell.suggestion.replacement,result.replacement);assert.equal(first.shell.style.border,'0px');assert.equal(first.shell.style.accept.text,'Применить');assert.equal(first.shell.style.reject.text,'Отменить');const screenshot=await capture('input-'+theme);screenshot.diagnosticOnly=true;const compositeCapture=await composite(theme,first);
   await guest('scrollBy(0,50);true');const scrolled=await until(async()=>{const v=await offer('#message');return v.guest.scrollY===50&&v.shell.suggestion.anchor.field.y<first.shell.suggestion.anchor.field.y?v:null;},'actual guest scroll updates bubble');assert.equal(scrolled.shell.suggestion.token,first.shell.suggestion.token);
   win.setBounds({...originalBounds,width:originalBounds.width-32});await until(()=>win.getBounds().width===originalBounds.width-32,'actual native window resize');const resized=await until(async()=>{const v=await offer('#message');return v.native.view.width!==scrolled.native.view.width?v:null;},'resized native pane updates bubble');
   wc.setZoomFactor(1.25);const zoomed=await until(async()=>{const v=await offer('#message');return v.native.zoom===1.25&&Math.abs(v.guest.viewport.width*1.25-v.native.view.width)<=2.5?v:null;},'guest zoom updates bubble');
   await click('[data-input-correction=accept]');await until(()=>dom('#message').then(v=>v.value===result.replacement),'native Apply edits exact guest field');await hidden();const accepted=await dom('#message');
   await paste('#message',result.sample);const rejected=await offer('#message');await click('[data-input-correction=reject]');await hidden();const rejectedText=(await dom('#message')).value;assert.equal(rejectedText,result.sample);
   await paste('#message',result.sample);await sleep(160);const sameText=await snapshot('#message');assert.equal(sameText.shell.visible,false);assert.equal(sameText.guest.value,result.sample);
   await paste('#message',result.next);const renewed=await offer('#message');assert.equal(renewed.shell.suggestion.replacement,result.nextReplacement);assert.notEqual(renewed.shell.suggestion.token,rejected.shell.suggestion.token);await click('[data-input-correction=accept]');await until(()=>dom('#message').then(v=>v.value===result.nextReplacement),'new draft can accept without clearing field');await hidden();const renewedAccepted=await dom('#message');
   // Put a scrollable child toward the right edge. At 125% a mistaken
   // division by guest zoom would send this wheel into the body instead.
   await guest(`(()=>{document.querySelector('#nested')?.remove();const n=document.createElement('div');n.id='nested';n.style.cssText='position:fixed;left:62%;top:22%;width:34%;height:65%;overflow:auto;background:#d5deec';n.innerHTML='<div style="height:80px"></div><textarea id="nested-message" aria-label="Owned nested message" style="width:100%;margin:0;height:44px;min-height:44px">0</textarea><div style="height:800px"></div>';document.body.append(n);globalThis.__mouse662Wheel=[];n.addEventListener('wheel',event=>__mouse662Wheel.push({trusted:event.isTrusted,x:event.clientX,y:event.clientY,deltaY:event.deltaY,inNested:n.contains(event.target)}),true);return true})()`);
   await paste('#nested-message',result.sample);const nestedBefore=await offer('#nested-message'),target=await guest(`(()=>{const r=document.querySelector('#nested').getBoundingClientRect();return{x:r.x+8,y:r.bottom-12}})()`),n=nativeState();
   const client={x:(n.view.x+(n.parent?.x||0)+target.x*n.zoom)/n.shellZoom,y:(n.view.y+(n.parent?.y||0)+target.y*n.zoom)/n.shellZoom};assert.ok(client.y>nestedBefore.shell.rect.y+nestedBefore.shell.rect.height);
   const wheel={source:'Electron WebContents.sendInputEvent mouseWheel',syntheticNativeEvent:true,physicalTrackpadVerified:false,client,deltaY:-40,before:nestedBefore};result.wheels.push(wheel);
   win.webContents.sendInputEvent({type:'mouseMove',x:Math.round(client.x*n.shellZoom),y:Math.round(client.y*n.shellZoom)});win.webContents.sendInputEvent({type:'mouseWheel',x:Math.round(client.x*n.shellZoom),y:Math.round(client.y*n.shellZoom),deltaX:0,deltaY:-40});
   wheel.after=await until(async()=>{const v=await offer('#nested-message');return v.guest.nestedScroll>nestedBefore.guest.nestedScroll?v:null;},'actual shell wheel reaches exact zoomed nested scroller');wheel.events=await guest('__mouse662Wheel');assert.ok(wheel.events.some(event=>event.trusted&&event.inNested&&event.deltaY>0));assert.equal(wheel.after.guest.scrollY,nestedBefore.guest.scrollY);assert.ok(wheel.after.shell.suggestion.anchor.field.y<nestedBefore.shell.suggestion.anchor.field.y);
   await click('[data-input-correction=reject]');await hidden();await guest('document.querySelector("#nested").remove();true');
   await paste('#editor',result.sample);const editable=await offer('#editor');await click('[data-input-correction=accept]');await until(()=>dom('#editor').then(v=>v.value===result.replacement),'native contenteditable Apply');await hidden();const editableAccepted=await dom('#editor');
   await paste('#password',result.sample);await sleep(160);const password=await snapshot('#password');assert.equal(password.shell.visible,false);assert.equal(password.guest.value,result.sample);
   result.cases.push({theme,first,scrolled,resized,zoomed,accepted,rejected,rejectedText,sameText,renewed,renewedAccepted,editable,editableAccepted,password,screenshot,composite:compositeCapture});
  }
 }finally{
  // Freeze the last existing guest read, not a later cleanup snapshot. No new
  // guest IPC, input, timer or frame is introduced at this failure boundary.
  result.inputObservations=observations.freeze();
  try{await close();wc.setZoomFactor(originalZoom);win.setBounds(originalBounds);}
  finally{await guest('globalThis.__mouse665InputObservation?.dispose();document.querySelector("#nested")?.remove();scrollTo(0,0);true');}
  await chooseTheme(before.ui.theme);if(osBefore.available&&osBefore.currentId)await js('MouseNative.inputLanguage("select",{id:'+JSON.stringify(osBefore.currentId)+'})');
 }
 result.osAfter=await js('MouseNative.inputLanguage("state")');assert.deepEqual(result.osAfter,osBefore);result.nativeAfter=await stableGrid('grid after input correction');requireCorrectionGridPreserved(before,result.nativeAfter);delete result.lastSnapshot;result.passed=true;return result;
};
module.exports.fixtures={readGuestField,observeCorrectionComposite,correctionCompositePixels,requireCorrectionCompositor,correctionGridGeometry,requireCorrectionGridPreserved,installCorrectionInputObservation,observeCorrectionInputMessages};
