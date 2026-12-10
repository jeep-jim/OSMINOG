'use strict';
// Installed65 only. Real User32 presses invoke the production footer and the
// registered Ctrl+Alt+S shortcut. Acquisition wrappers only observe and call
// the original method once; they never substitute pixels or change UI state.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const {decodePNG}=require('./mouse-660-avatar-pixels.cjs');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
async function observeOwnWindow(win,{runtime=process,screen,execFile=require('node:child_process').execFile,now=()=>performance.now(),wallNow=Date.now}={}){
 assert.equal(runtime.platform,'win32');assert.equal(runtime.env.CI,'true');assert.ok(runtime.argv.includes('--mouse-662-notebook-smoke'));
 assert.ok(Number.isSafeInteger(runtime.pid)&&runtime.pid>0);
 for(const key of ['MOUSE_TEST_PROFILE','MOUSE_WINDOWS_TEST_PYTHON','MOUSE_WINDOWS_TEST_DRIVER'])assert.ok(path.win32.isAbsolute(runtime.env[key]||''));
 screen||=require('electron').screen;const startedAt=wallNow(),started=now();
 const state=()=>{
  assert.equal(win.isDestroyed(),false);assert.equal(win.isVisible(),true);assert.equal(win.isMinimized(),false);assert.equal(win.isFocused(),true);
  const handle=win.getNativeWindowHandle();assert.ok(Buffer.isBuffer(handle)&&handle.length===8);const hwnd=handle.readBigUInt64LE().toString();assert.notEqual(hwnd,'0');
  const contentBounds=win.getContentBounds(),physicalBounds=screen.dipToScreenRect(win,contentBounds);
  for(const box of [contentBounds,physicalBounds]){assert.deepEqual(Object.keys(box).sort(),['height','width','x','y']);assert.ok(Object.values(box).every(Number.isFinite)&&box.width>0&&box.height>0);}
  assert.ok(Object.values(physicalBounds).every(Number.isSafeInteger));return{pid:runtime.pid,hwnd,contentBounds,physicalBounds};
 };
 const initial=state(),request={schema:1,pid:runtime.pid,hwnd:initial.hwnd,clientBounds:initial.physicalBounds};
 const observation=await new Promise((resolve,reject)=>execFile(runtime.env.MOUSE_WINDOWS_TEST_PYTHON,[runtime.env.MOUSE_WINDOWS_TEST_DRIVER,'--input','window-observe',JSON.stringify(request)],{env:{...runtime.env,MOUSE_664_WINDOWS_CAPTURE:'1'},encoding:'utf8',windowsHide:true,timeout:3500,maxBuffer:65536},(error,stdout,stderr)=>{
  try{if(error)throw Error('Actual source-window observation failed: '+(stderr||error.message));const lines=String(stdout).trim().split(/\r?\n/);assert.equal(lines.length,2);assert.equal(lines[1],'MOUSE_WINDOWS_INPUT_OK');assert.ok(lines[0].startsWith('MOUSE_664_WINDOWS_WINDOW_OBSERVATION '));const value=JSON.parse(lines[0].slice('MOUSE_664_WINDOWS_WINDOW_OBSERVATION '.length));require('./mouse-665-windows-window-capture.cjs').validateObservation(value,initial);resolve(value);}catch(cause){reject(cause);}
 }));
 const elapsedMs=now()-started;assert.ok(elapsedMs>=0&&elapsedMs<=3500);assert.deepEqual(state(),initial,'Own window changed during the original shell acquisition');
 return{schema:1,...initial,observation,startedAt,completedAt:wallNow(),elapsedMs};
}
async function captureOriginalScreen({win,globalCapture,display,choose,options,acquire,capture=require('./mouse-665-windows-window-capture.cjs').captureOwnClient}){
 let frame=null,calls=0,acquiredAt=null;
 const captured=await capture(win,{platform:globalCapture.platform,permission:()=>globalCapture.permission(),acquire:async observedDisplay=>{
  assert.deepEqual({id:observedDisplay.id,bounds:observedDisplay.bounds,scaleFactor:observedDisplay.scaleFactor},{id:display.id,bounds:display.bounds,scaleFactor:display.scaleFactor},'Passive observer must acquire the original requested display');
  assert.equal(++calls,1,'The observer cannot request a second production screen frame');frame=await acquire.call(globalCapture,display,choose,options);acquiredAt=Date.now();return frame;
 }});
 assert.equal(calls,1);assert.equal(frame?.kind,'screen');assert.equal(frame.backend,'desktopCapturer');
 const bytes=Buffer.from(frame.base.split(',')[1],'base64');assert.ok(Buffer.isBuffer(captured.displayPng));assert.ok(captured.displayPng.equals(bytes),'Passive observation cannot replace the original production screen bytes');
 return{frame,captured,acquiredAt};
}
const SCENES=[['settings','light','#settings-button','#settings-dialog'],['room-tabs','dark','#room-tabs-button','#room-tabs-panel'],['nora','dark','#desktops-button','#desktop-tray'],['temperature','light','#temperature-button','#temperature-panel'],['address-menu','dark','.pane.active .pane-address-menu','#mouse-address-pages'],['hints','light','.pane.active .pane-address input','#address-suggestions'],['library','dark','#history-button','#library-dialog']];
function hintsFixtureQuery(rows){
 assert.ok(Array.isArray(rows)&&rows.length>0&&rows.length<=8,'real owned history must provide an address suggestion');
 const first=rows[0];assert.ok(first&&typeof first.title==='string'&&typeof first.value==='string'&&first.value.trim());
 const query=(first.title.trim()||first.value.trim()).slice(0,2000);assert.ok(query&&!/[\r\n]/.test(query),'owned suggestion query must be a single input line');return query;
}
function readHintsSource(entry){
 const input=document.querySelector(entry),panel=document.querySelector('#address-suggestions'),r=panel.getBoundingClientRect(),style=getComputedStyle(panel);
 return{query:input.value,focused:document.activeElement===input,expanded:input.getAttribute('aria-expanded'),open:panel.matches(':popover-open'),visible:r.width>0&&r.height>0&&style.visibility==='visible'&&style.display!=='none',rows:[...panel.children].map(row=>({id:row.id,role:row.getAttribute('role'),title:row.querySelector('.suggestion-title')?.textContent,value:row.querySelector('.suggestion-url')?.textContent}))};
}
function hintsSourceReady(value,query,expected){
 if(!value||value.query!==query||value.focused!==true||value.expanded!=='true'||value.open!==true||value.visible!==true||!Array.isArray(expected)||!expected.length||expected.length>8||!Array.isArray(value.rows)||value.rows.length!==expected.length)return false;
 return expected.every((row,index)=>row&&typeof row.title==='string'&&typeof row.value==='string'&&row.value.length>0&&value.rows[index]?.id==='address-option-'+index&&value.rows[index]?.role==='option'&&value.rows[index]?.title===row.title&&value.rows[index]?.value===row.value);
}
function sourceDiagnostics({action='read',selector=''}={}){
 const key='__mouse65CaptureDiagnostics';
 if(action==='install'){
  globalThis[key]?.dispose();const statuses=[],inputs=[],node=document.querySelector('#status');
  const append=(rows,value)=>{rows.push(value);if(rows.length>48)rows.shift();};
  const status=()=>{const value=node?.textContent?.trim().slice(0,320);if(value&&statuses.at(-1)?.text!==value)append(statuses,{at:Date.now(),text:value});};
  const observer=new MutationObserver(status);if(node)observer.observe(node,{subtree:true,childList:true,characterData:true});status();
  const pointer=event=>append(inputs,{at:Date.now(),type:event.type,trusted:event.isTrusted===true,button:event.button,x:event.clientX,y:event.clientY,path:event.composedPath().slice(0,12).map(node=>node.id||node.tagName||'').filter(Boolean)});
  const types=['pointerdown','pointerup','click'];for(const type of types)window.addEventListener(type,pointer,{capture:true,passive:true});
  globalThis[key]={statuses,inputs,dispose(){observer.disconnect();for(const type of types)window.removeEventListener(type,pointer,true);delete globalThis[key];}};return;
 }
 if(action==='dispose'){globalThis[key]?.dispose();return;}
 const box=node=>{if(!node)return null;const r=node.getBoundingClientRect(),css=getComputedStyle(node);return{id:node.id,tag:node.tagName,open:node.open===true,popover:node.matches('[popover]')?node.matches(':popover-open'):null,hidden:node.hidden,connected:node.isConnected,rect:{x:r.x,y:r.y,width:r.width,height:r.height},display:css.display,visibility:css.visibility,opacity:css.opacity};};
 const ui=globalThis.MouseTest?.desktopUI,ledger=globalThis[key];
 return{panel:box(document.querySelector(selector)),status:box(document.querySelector('#status')),statuses:ledger?.statuses.slice()||[],inputs:ledger?.inputs.slice()||[],focus:{id:document.activeElement?.id,tag:document.activeElement?.tagName},nora:ui?{open:ui.isOpen,preparing:ui.isPreparing,presentation:ui.presentation,motion:ui.motion?.sample(),motionDiagnostics:ui.motion?.diagnostics(),backdrop:ui.diagnostics?.()}:null,dialogs:[...document.querySelectorAll('dialog')].slice(0,32).map(box),calls:globalThis.integration?.calls?.slice(-40)||null};
}
function readCaptureTarget(){
 const rect=node=>{const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};},inside=(r,x,y)=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height;
 const button=document.querySelector('#screenshot-button'),r=rect(button),x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);
 const root=hit===document.documentElement?'documentElement':hit===document.body?'body':null;
 let rootRetarget=null;
 if(root){
  const style=getComputedStyle(button),opened=[...document.querySelectorAll('dialog[open]')];
  rootRetarget={root,id:hit.id||'',tag:hit.tagName,button:{id:button.id,tag:button.tagName,hidden:button.hidden,disabled:button.disabled,display:style.display,visibility:style.visibility},viewport:{width:innerWidth,height:innerHeight},dialogCount:opened.length,
   dialogs:opened.slice(0,32).map(dialog=>{const css=getComputedStyle(dialog);return{id:dialog.id,tag:dialog.tagName,open:dialog.open,modal:dialog.matches(':modal'),hidden:dialog.hidden,display:css.display,visibility:css.visibility,rect:rect(dialog)};})};
 }
 return{rect:r,x,y,hit:hit?.id||hit?.tagName,direct:hit===button||button.contains(hit),backdrop:hit?.tagName==='DIALOG'&&hit.open===true&&!inside(rect(hit),x,y),rootRetarget};
}
// A root hit is evidence only with the actual visible Nora modal and uncovered
// footer geometry. Never accept a caller-supplied root boolean as a hit proof.
function noraRootTarget(target,before){
 const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value),rectangle=(value,positive=true)=>object(value)&&['x','y','width','height'].every(k=>Number.isFinite(value[k]))&&(positive?value.width>0&&value.height>0:value.width>=0&&value.height>=0),inside=(r,x,y)=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height;
 if(!object(target)||target.direct!==false||target.backdrop!==false||!rectangle(target.rect)||!Number.isFinite(target.x)||!Number.isFinite(target.y))return false;
 const w=target.rootRetarget,b=w?.button,v=w?.viewport;
 if(!object(w)||!((w.root==='documentElement'&&w.tag==='HTML')||(w.root==='body'&&w.tag==='BODY'))||typeof w.id!=='string'||target.hit!==(w.id||w.tag))return false;
 if(!object(b)||b.id!=='screenshot-button'||b.tag!=='BUTTON'||b.hidden!==false||b.disabled!==false||typeof b.display!=='string'||!b.display||b.display==='none'||b.visibility!=='visible')return false;
 if(!object(v)||!Number.isFinite(v.width)||!Number.isFinite(v.height)||v.width<=0||v.height<=0||v.width!==before?.viewport?.width||v.height!==before?.viewport?.height)return false;
 if(target.x!==target.rect.x+target.rect.width/2||target.y!==target.rect.y+target.rect.height/2||target.x<0||target.y<0||target.x>=v.width||target.y>=v.height)return false;
 if(!Array.isArray(w.dialogs)||!Number.isInteger(w.dialogCount)||w.dialogCount!==w.dialogs.length||w.dialogCount<1||w.dialogCount>32)return false;
 if(w.dialogs.some(d=>!object(d)||d.tag!=='DIALOG'||typeof d.id!=='string'||d.open!==true||typeof d.modal!=='boolean'||typeof d.hidden!=='boolean'||typeof d.display!=='string'||!d.display||typeof d.visibility!=='string'||!d.visibility||!rectangle(d.rect,false)))return false;
 const modals=w.dialogs.filter(d=>d.modal),nora=modals[0],panel=before?.panel;
 if(modals.length!==1||nora.id!=='desktop-tray'||nora.hidden||nora.display==='none'||nora.visibility!=='visible'||!rectangle(nora.rect)||panel?.selector!=='#desktop-tray'||panel.open!==true||panel.hidden!==false||panel.visible!==true||!rectangle(panel.rect)||!['x','y','width','height'].every(k=>nora.rect[k]===panel.rect[k]))return false;
 return !w.dialogs.some(d=>!d.hidden&&d.display!=='none'&&d.visibility==='visible'&&inside(d.rect,target.x,target.y));
}
function readSource(selector){
 const node=document.querySelector(selector),r=node.getBoundingClientRect(),style=getComputedStyle(node),focus=document.activeElement,rect=r=>({x:r.x,y:r.y,width:r.width,height:r.height});
 const witnesses=[];
 for(const element of node.querySelectorAll('strong,h1,h2,h3,label,button,span,small')){
  if(witnesses.length>=8)break;if(![...element.childNodes].some(child=>child.nodeType===3&&child.textContent.trim()))continue;
  const css=getComputedStyle(element),color=/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*(1(?:\.0+)?))?\s*\)$/.exec(css.color);if(!color||css.visibility!=='visible'||css.display==='none')continue;
  const range=document.createRange();range.selectNodeContents(element);const b=range.getBoundingClientRect();if(b.width<10||b.height<8||b.x<r.x||b.y<r.y||b.right>r.right+.1||b.bottom>r.bottom+.1||b.x<0||b.y<0||b.right>innerWidth||b.bottom>innerHeight)continue;
  let opaque=true;for(let parent=element;parent;parent=parent.parentElement)if(Number(getComputedStyle(parent).opacity)!==1){opaque=false;break;}if(!opaque)continue;
  witnesses.push({bounds:rect(b),color:color.slice(1,4).map(Number)});
 }
 return{panel:{selector,open:node.matches('[popover]')?node.matches(':popover-open'):node.open===true,hidden:node.hidden,visible:r.width>0&&r.height>0&&style.visibility!=='hidden'&&style.display!=='none',rect:rect(r)},focus:{id:focus.id,tag:focus.tagName,start:typeof focus.selectionStart==='number'?focus.selectionStart:null,end:typeof focus.selectionEnd==='number'?focus.selectionEnd:null},workspace:{desktopId:MouseTest.model.desktopId,tree:MouseTest.model.tree,slots:MouseTest.model.slots,active:MouseTest.model.active,ids:MouseTest.model.state.tabs.map(page=>page.id)},viewport:{width:innerWidth,height:innerHeight},witnesses,captureOpen:MouseTest.capture.isOpen()};
}
function opaquePanelMatch(reference,actual,rect,viewport){
 assert.equal(reference.width,actual.width);assert.equal(reference.height,actual.height);const sx=reference.width/viewport.width,sy=reference.height/viewport.height;let opaque=0,mismatched=0;
 for(let y=Math.ceil(rect.y*sy);y<Math.floor((rect.y+rect.height)*sy);y++)for(let x=Math.ceil(rect.x*sx);x<Math.floor((rect.x+rect.width)*sx);x++){
  assert.ok(x>=0&&y>=0&&x<reference.width&&y<reference.height);const i=(y*reference.width+x)*4;if(reference.data[i+3]!==255)continue;opaque++;if(!reference.data.subarray(i,i+4).equals(actual.data.subarray(i,i+4)))mismatched++;
 }
 return{opaque,mismatched,matched:opaque>=64&&mismatched===0};
}
function screenForegroundMatch(reference,actual,ui,window,zoom){
 const sx=reference.width/ui.viewport.width,sy=reference.height/ui.viewport.height,p=window.expectedPhysicalBounds,d=window.display.physicalBounds,screenX=p.width/window.contentBounds.width,screenY=p.height/window.contentBounds.height,rows=[];
 for(const witness of ui.witnesses){let ink=0,missing=0;const {bounds:r,color}=witness;
  for(let y=Math.ceil(r.y*sy);y<Math.floor((r.y+r.height)*sy);y++)for(let x=Math.ceil(r.x*sx);x<Math.floor((r.x+r.width)*sx);x++){
   const i=(y*reference.width+x)*4,a=reference.data.subarray(i,i+4);if(a[3]!==255||![a[2],a[1],a[0]].every((value,index)=>Math.abs(value-color[index])<=2))continue;
   ink++;const px=Math.floor(p.x-d.x+(x+.5)/sx*zoom*screenX),py=Math.floor(p.y-d.y+(y+.5)/sy*zoom*screenY);
   if(px<0||py<0||px>=actual.width||py>=actual.height){missing++;continue;}const j=(py*actual.width+px)*4,b=actual.data.subarray(j,j+4);if(b[3]!==255||![0,1,2].every(k=>Math.abs(b[k]-a[k])<=2))missing++;
  }
  rows.push({...witness,ink,missing,eligible:ink>=16});
 }
 const eligible=rows.filter(row=>row.eligible);return{tolerance:2,minimumInk:16,rows,matched:eligible.length>=2&&eligible.every(row=>row.missing===0)};
}
module.exports=async function preservation({app,win,browser,globalCapture,config,installed,js,until,native,click,paste,chooseTheme}){
 const {screen}=require('electron');assert.equal(process.env.CI,'true');assert.equal(process.platform,'win32');assert.equal(app.getVersion(),'6.0.65');assert.equal(process.arch,'x64');assert.equal(app.isPackaged,true);assert.ok(process.argv.includes('--mouse-662-notebook-smoke'));assert.ok(path.isAbsolute(config.output));assert.equal(globalCapture.permission(),'not-required');assert.equal(globalCapture.registered,true);assert.ok(!globalCapture.testFrame);
 const proof={schema:'mouse65-capture-preservation-native/v1',passed:false,actualInstalled:true,fixtureOnly:true,physicalUserDeviceVerified:false,platform:process.platform,arch:process.arch,version:app.getVersion(),pid:process.pid,hwnd:win.getNativeWindowHandle().readBigUInt64LE().toString(),source:config.source,execution:config.execution,package:config.package,installed,rows:[]};
 const save=()=>fs.writeFile(path.join(config.output,'capture-preservation65.json'),JSON.stringify(proof,null,2)+'\n');
 const file=async(name,bytes,source)=>{await fs.writeFile(path.join(config.output,name),bytes);const pixels=decodePNG(bytes);return{name,size:bytes.length,sha256:sha(bytes),width:pixels.width,height:pixels.height,pixelsSha256:sha(pixels.data),source};};
 const frames=()=>js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
 const nativeState=()=>[...browser.tabs.values(),...browser.providers.values()].map(page=>({id:page.id,webContentsId:page.view.webContents.id,epoch:page.navigationEpoch||0,visible:page.visible===true,viewVisible:page.view.getVisible(),bounds:page.view.getBounds(),parentBounds:page.clipView?.getBounds()||null,parentVisible:page.clipView?.getVisible()??true,attached:win.contentView.children.includes(page.clipView||page.view)}));
 let current=null,capturing=false,raw=null;const oldCapture=win.capturePage,oldAcquire=globalCapture.acquire,theme=await js('MouseTest.model.theme');
 const read=()=>js(`(${readSource.toString()})(${JSON.stringify(current.selector)})`);
 const equalSource=(before,after)=>assert.deepEqual(after,before,'The first acquisition retains the source panel, focus, draft and room');
 win.capturePage=async function(...args){
  if(!capturing||current.trigger!=='button')return oldCapture.apply(this,args);assert.equal(raw,null,'Exactly one unchanged source shell acquisition');
  const startedAt=Date.now(),before=await read();equalSource(current.before,before);const ownerBefore=await observeOwnWindow(win),image=await oldCapture.apply(this,args),bytes=image.toPNG(),ownerAfter=await observeOwnWindow(win);const after=await read();equalSource(before,after);assert.deepEqual(ownerAfter.contentBounds,ownerBefore.contentBounds);assert.deepEqual(ownerAfter.physicalBounds,ownerBefore.physicalBounds);assert.equal(ownerAfter.hwnd,ownerBefore.hwnd);raw={before,after,startedAt,completedAt:Date.now(),nativeOwner:{before:ownerBefore,after:ownerAfter},shell:bytes};return image;
 };
 globalCapture.acquire=async function(display,choose,options){
  if(!capturing||current.trigger!=='shortcut')return oldAcquire.call(this,display,choose,options);assert.equal(raw,null,'Exactly one actual global frame acquisition');
  const startedAt=Date.now(),before=await read();equalSource(current.before,before);const {frame,captured,acquiredAt}=await captureOriginalScreen({win,globalCapture:this,display,choose,options,acquire:oldAcquire});const completedAt=Date.now(),bytes=Buffer.from(frame.base.split(',')[1],'base64'),after=await read();equalSource(before,after);
  // The accepted OS frame is immutable before this diagnostic shell readback.
  const shellStartedAt=Date.now(),shell=(await oldCapture.call(win,undefined,{stayHidden:true,stayAwake:false})).toPNG(),shellCompletedAt=Date.now(),afterShell=await read();equalSource(after,afterShell);
  raw={before,after,afterShell,startedAt,completedAt,acquiredAt,shellStartedAt,shellCompletedAt,screen:bytes,client:captured.png,shell,nativeWindow:captured.window,backend:frame.backend,display:{id:display.id,bounds:display.bounds,scaleFactor:display.scaleFactor},contentBounds:win.getContentBounds(),zoom:win.webContents.getZoomFactor()};return frame;
 };
 const closeSource=async()=>{
  const closers={settings:'#settings-dialog .settings-close','room-tabs':'#room-tabs-close',nora:'#desks-close',temperature:'#temperature-panel .mouse-quick-close',library:'#library-close'};
  if(closers[current.scene])await click(closers[current.scene]);else{const posted=native.testKey('ESC');assert.equal(posted,true);}
  await until(async()=>!(await read()).panel.open,'ordinary source panel close');await frames();
 };
 try{
  await save();
  for(const [scene,targetTheme,entry,selector]of SCENES)for(const trigger of ['button','shortcut']){
   current={scene,theme:targetTheme,trigger,selector};raw=null;await js(`(${sourceDiagnostics.toString()})({action:'install'})`);await chooseTheme(targetTheme);
   if(scene==='hints'){
    // The real library filters existing records. An arbitrary new phrase has
    // no result and can briefly expose the previous focus query's popup.
    const query=hintsFixtureQuery(await js("MouseNative.library('suggest',{query:''})")),expected=await js(`MouseNative.library('suggest',{query:${JSON.stringify(query)}})`);
    assert.ok(Array.isArray(expected)&&expected.length>0,'selected owned query must have real matching records');await paste(entry,query);
    const ready=await until(async()=>{const value=await js(`(${readHintsSource.toString()})(${JSON.stringify(entry)})`);return hintsSourceReady(value,query,expected)?value:null;},'actual address suggestions match the typed owned query');current.hints={query,expected,ready};
   }else await click(entry);
   await until(async()=>{const value=await read();return value.panel.open&&value.panel.visible&&!value.panel.hidden;},'source '+scene+' visibly open');
   if(scene==='nora')await until(()=>js('MouseTest.desktopUI.motion.sample()?.state==="open"'),'settled live Nora');await frames();
   current.before=await read();current.nativeBefore=nativeState();assert.equal(current.before.captureOpen,false);const requestCount=globalCapture.requests,captureCount=globalCapture.captureCount,eventsBefore=await js('MouseCapturePriority.test.read().length');
   capturing=true;const startedAt=Date.now();
   if(trigger==='button'){
    const target=await js(`(${readCaptureTarget.toString()})()`);current.input={source:'User32',type:'button',pid:process.pid,target};
    assert.ok(target.direct===true||scene==='nora'&&(target.backdrop===true||noraRootTarget(target,current.before)),'actual uncovered footer hit required');const content=win.getContentBounds(),zoom=win.webContents.getZoomFactor(),point={x:Math.round(content.x+target.x*zoom),y:Math.round(content.y+target.y*zoom)},pointer=native.testPointer(point.x,point.y);assert.equal(pointer.postAccess,true);assert.equal(pointer.warpResult,0);
    const physicalPoint=screen.dipToScreenPoint(point);current.input={source:'User32',type:'button',pid:process.pid,target,point,physicalPoint,content,zoom,pointer,posted:native.testClick(point.x,point.y),cursorAfter:screen.dipToScreenPoint(screen.getCursorScreenPoint())};assert.equal(current.input.posted,true);assert.deepEqual(current.input.cursorAfter,physicalPoint);
    await until(()=>js('MouseTest.capture.isOpen()'),'actual footer capture editor');current.input.events=await js(`MouseCapturePriority.test.read().slice(${eventsBefore})`);assert.ok(current.input.events.some(event=>event.type==='pointerdown'&&event.trusted&&event.route==='button'&&event.button===0&&Math.abs(event.x-target.x)<=1&&Math.abs(event.y-target.y)<=1));
   }else{
    current.input={source:'User32',type:'shortcut',key:'CTRL+ALT+S',pid:process.pid,posted:native.testKey('CTRL+ALT+S')};assert.equal(current.input.posted,true);await until(()=>globalCapture.editor&&!globalCapture.busy,'real Ctrl+Alt+S editor');assert.equal(globalCapture.requests,requestCount+1);assert.equal(globalCapture.captureCount,captureCount+1);assert.ok(!globalCapture.testFrame);current.input.requests={before:requestCount,after:globalCapture.requests};current.input.captures={before:captureCount,after:globalCapture.captureCount};
   }
   assert.ok(raw);capturing=false;current.startedAt=startedAt;current.acquisition={...raw};delete current.acquisition.screen;delete current.acquisition.shell;delete current.acquisition.client;
   const prefix='capture65-'+scene+'-'+trigger,reference=decodePNG(raw.shell);current.shell=await file(prefix+'-shell.png',raw.shell,trigger==='button'?'original production shell acquisition':'shell readback after immutable first OS acquisition');
   const evaluate=trigger==='button'?js:source=>globalCapture.editor.webContents.executeJavaScript(source),bitmap=await evaluate((trigger==='button'?'MouseTest.capture':'MouseCaptureTest')+'.test.getFull().toDataURL("image/png")'),bytes=Buffer.from(bitmap.split(',')[1],'base64'),frozen=decodePNG(bytes);current.frozen=await file(prefix+'-frozen.png',bytes,'production capture editor original bitmap');
   if(trigger==='button'){current.pixels=opaquePanelMatch(reference,frozen,current.before.panel.rect,current.before.viewport);assert.equal(current.pixels.matched,true,'Local capture retains opaque pixels from the visible source panel over native pages');assert.equal(globalCapture.requests,requestCount);}
   else{current.screen=await file(prefix+'-screen.png',raw.screen,'first production globalCapture.acquire(display) frame');current.client=await file(prefix+'-client.png',raw.client,'unscaled own HWND crop of first production OS frame');assert.equal(current.frozen.pixelsSha256,current.screen.pixelsSha256);current.pixels=screenForegroundMatch(reference,decodePNG(raw.screen),current.before,raw.nativeWindow,raw.zoom);assert.equal(current.pixels.matched,true,'Actual first OS frame contains the still-open panel glyphs');}
   const suspended=await read();assert.ok(suspended.panel.open&&!suspended.panel.hidden);assert.deepEqual(suspended.workspace,current.before.workspace);current.suspended=suspended;
   current.cancel={source:'User32',key:'ESC',pid:process.pid,posted:native.testKey('ESC')};assert.equal(current.cancel.posted,true);await until(()=>!globalCapture.editor&&js('!MouseTest.capture.isOpen()&&!MouseCapturePriority.active()'),'capture cancellation');await frames();
   current.restored=await read();equalSource(current.before,current.restored);await until(()=>JSON.stringify(nativeState())===JSON.stringify(current.nativeBefore),'same live native pages restored after capture');current.nativeAfter=nativeState();
   await closeSource();current.closed=await read();current.completedAt=Date.now();proof.rows.push(current);await save();
  }
  await chooseTheme(theme);proof.nativeMenus=await require('./mouse-665-windows-native-menu-capture-smoke.cjs')({app,win,browser,globalCapture,config,installed,js,until,native,click});proof.passed=true;proof.completedAt=Date.now();await save();return proof;
 }catch(error){const diagnostics=await js(`(${sourceDiagnostics.toString()})(${JSON.stringify({selector:current?.selector||'#desktop-tray'})})`).catch(reason=>({error:reason.message}));proof.failure={name:error.name,message:error.message,diagnostics,current:{...current,acquisition:raw?{before:raw.before,after:raw.after,startedAt:raw.startedAt,completedAt:raw.completedAt}:null}};await save();throw error;}
 finally{capturing=false;win.capturePage=oldCapture;globalCapture.acquire=oldAcquire;await js(`(${sourceDiagnostics.toString()})({action:'dispose'})`).catch(()=>{});}
};
module.exports.fixtures={SCENES,hintsFixtureQuery,readHintsSource,hintsSourceReady,readSource,readCaptureTarget,noraRootTarget,sourceDiagnostics,opaquePanelMatch,screenForegroundMatch,observeOwnWindow,captureOriginalScreen};
