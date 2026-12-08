'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const execute=require('node:util').promisify(require('node:child_process').execFile);
const {createHash}=require('node:crypto');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

function persistedLocalGlass(saved){
 // mouse:save persists appearance in its dedicated local key. DesktopBank
 // saves layout/theme separately and need not duplicate appearance there.
 assert.ok(saved&&saved.mouseAppearance&&typeof saved.mouseAppearance==='object','The restarted profile contains its local appearance');
 assert.deepEqual(saved.mouseAppearance.glass,{top:true,bottom:true},'The restarted profile retains both local Glass flags');
 return structuredClone(saved.mouseAppearance.glass);
}

module.exports=function create({mode,win,page,js,click,until,nativeInput,output,marker,report}){
 const snapshot=async()=>({webContentsId:page.view.webContents.id,bounds:page.view.getBounds(),cachedBounds:{...page.bounds},visible:page.view.getVisible(),
  page:await page.view.webContents.executeJavaScript('({width:innerWidth,height:innerHeight,scrollX,scrollY,token:mouse660UiToken,marker:localStorage.getItem("mouse660Owned")})')});
 const pageReady=async()=>{
  await page.view.webContents.executeJavaScript('globalThis.mouse660UiToken??=crypto.randomUUID();window.scrollTo(0,160)');
  await until(async()=>await page.view.webContents.executeJavaScript('scrollY===160'),'Glass fixture page scroll');
 };
 const colors=()=>js('(()=>{const {glass,...colors}=MouseAppearance.normalize(MouseTest.model.appearance);return colors})()');
 async function state(top,bottom){
  const value=await until(()=>js(`(()=>{const m=MouseTest.model,s=m.materialState,d=document.documentElement.dataset;return s&&s.requested.top===${top}&&s.requested.bottom===${bottom}&&s.effective.top===${top}&&s.effective.bottom===${bottom}&&d.glassTop===${JSON.stringify(String(top))}&&d.glassBottom===${JSON.stringify(String(bottom))}?{state:structuredClone(s),dataset:{nativeGlass:d.nativeGlass,glassTop:d.glassTop,glassBottom:d.glassBottom},choice:MouseAppearance.themeChoice(m.theme,m.appearance)}:null})()`),'actual Glass state follows trusted control');
  value.tabs=await js(`(()=>{const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const context=canvas.getContext('2d');return[...document.querySelectorAll('#tabstrip .tab-item')].filter(tab=>{const r=tab.getBoundingClientRect();return r.width>0&&r.height>0&&r.right>0&&r.left<innerWidth}).map(tab=>{const style=getComputedStyle(tab);context.clearRect(0,0,1,1);context.fillStyle=style.backgroundColor;context.fillRect(0,0,1,1);return{background:style.backgroundColor,image:style.backgroundImage,alpha:context.getImageData(0,0,1,1).data[3]/255,opacity:Number(style.opacity)}})})()`);
  assert.ok(value.tabs.length>0,'Actual visible top tabs are present');
  if(top)for(const tab of value.tabs){assert.ok(tab.alpha>0&&tab.alpha<1,'Each visible top tab uses a translucent Glass tint');assert.equal(tab.image,'none');assert.equal(tab.opacity,1,'Tab text and icons retain full opacity');}
  const native=nativeInput.testMaterial();assert.equal(native.attached,true);assert.equal(native.pid,process.pid);assert.equal(native.truncated,false);assert.equal(native.reducedTransparency,false,'The native Glass exercise requires the prepared unreduced fixture');
  const views=native.views.filter(view=>view.underWindow);
  if(top||bottom){
   assert.equal(value.state.material,'under-window');assert.equal(value.dataset.nativeGlass,'true');assert.equal(views.length,1);
   const view=views[0],[width,height]=win.getContentSize();assert.equal(view.behindWindow,true);assert.equal(view.followsWindow,true);assert.equal(view.inMouseWindow,true);assert.equal(view.hidden,false);assert.equal(view.alpha,1);assert.equal(view.width,width);assert.equal(view.height,height);
  }else{assert.equal(value.state.material,null);assert.equal(value.dataset.nativeGlass,'false');assert.equal(views.length,0);}
  assert.equal(value.state.reducedTransparency,false);assert.equal(value.state.theme,'dark');assert.equal(value.state.colorScheme,'dark');
  return{...value,native};
 }
 async function openTemperature(){await click('#temperature-button');await until(()=>js('document.querySelector("#temperature-panel").open'),'Glass theme chooser visible');}
 async function closeTemperature(){await click('.pane.active .page-slot');await until(()=>js('!document.querySelector("#temperature-panel").open&&!document.body.classList.contains("quick-overlay-open")'),'Glass chooser closes with native outside click');}
 async function captureOwnWindow(native){
  assert.equal(native.captureAlreadyAllowed,true,'Native window capture must already be authorized; this fixture never requests or changes a permission');
  assert.ok(Number.isSafeInteger(native.windowNumber)&&native.windowNumber>0);assert.equal(native.pid,process.pid);
  const {matchForeground,captureFirstNativePair}=require('./mouse-660-glass-capture.cjs'),{nativeImage}=require('electron');
  const name=mode+'-glass-native.png',file=path.join(output,name),record=report.pendingGlassCapture={};
  const bitmap=image=>{const scale=Math.max(...image.getScaleFactors()),png=image.toPNG({scaleFactor:scale}),width=png.readUInt32BE(16),height=png.readUInt32BE(20),data=image.toBitmap({scaleFactor:scale});assert.equal(data.length,width*height*4);return{width,height,data,png};};
  const scene=async()=>{
   const material=nativeInput.testMaterial(),source=win.getMediaSourceId(),match=/^window:(\d+):/.exec(source);
   assert.equal(material.pid,process.pid);assert.equal(material.windowNumber,native.windowNumber);assert.ok(match);assert.equal(Number(match[1]),material.windowNumber,'Only the installed app own NSWindow is captured');
   assert.equal(material.captureAlreadyAllowed,true);assert.equal(win.isVisible(),true);
   const bounds=win.getBounds(),contentBounds=win.getContentBounds();assert.deepEqual(contentBounds,bounds,'Owned frameless window capture has no title offset');
   const ui=await js(`(()=>{const tray=document.querySelector('#desktop-tray'),rect=node=>{const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height}},canvas=document.createElement('canvas');canvas.width=canvas.height=1;const context=canvas.getContext('2d');return{open:MouseTest.desktopUI.isOpen,held:MouseTest.desktopUI.holdsNative,settled:MouseTest.desktopUI.motion.isSettled,viewport:{width:innerWidth,height:innerHeight},drawer:rect(tray),regions:['#desktop-tray .desk-title strong','#desk-modes-button'].map(selector=>{const node=document.querySelector(selector),style=getComputedStyle(node);context.clearRect(0,0,1,1);context.fillStyle=style.color;context.fillRect(0,0,1,1);return{selector,bounds:rect(node),foreground:[...context.getImageData(0,0,1,1).data],opacity:Number(style.opacity),visible:style.visibility==='visible'&&style.display!=='none'}})}})()`);
   assert.equal(ui.open,true);assert.equal(ui.held,true);assert.equal(ui.settled,true);assert.ok(ui.regions.every(r=>r.visible&&r.opacity===1));
   const zoom=win.webContents.getZoomFactor();assert.equal(ui.viewport.width*zoom,contentBounds.width);assert.equal(ui.viewport.height*zoom,contentBounds.height);
   const children=win.contentView.children.map(view=>({shell:view===win.mouseShellView,id:view.webContents?.id??null,bounds:view.getBounds(),visible:view.getVisible()}));
   assert.ok(children.some(view=>view.shell&&view.id===win.webContents.id&&view.visible));assert.ok(children.filter(view=>!view.shell&&view.id!==null).every(view=>!view.visible),'Nora holds every own native page hidden');
   return{source,pid:process.pid,windowNumber:material.windowNumber,webContentsId:win.webContents.id,bounds,contentBounds,zoom,focused:win.isFocused(),children,material,ui};
  };
  const pair=await captureFirstNativePair({scene,record,frames:()=>js('new Promise(resolve=>requestAnimationFrame(first=>requestAnimationFrame(second=>resolve([first,second]))))'),native:async remaining=>{
   // Keep the first exact own-window image before any renderer capture. No
   // display capture, permission request, retry or replacement frame is used.
   await execute('/usr/sbin/screencapture',['-x','-o','-l',String(native.windowNumber),'-t','png',file],{timeout:Math.floor(remaining),maxBuffer:32768});
   const bytes=await fs.readFile(file);assert.ok(bytes.length>10000&&bytes.length<64*1024*1024);const image=nativeImage.createFromBuffer(bytes),size={width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)};assert.ok(!image.isEmpty()&&size.width>=800&&size.height>=600);assert.deepEqual(image.getSize(1),size);
   const proof={name,sha256:sha(bytes),size:bytes.length,width:size.width,height:size.height,source:'macOS screencapture of owned NSWindow',windowNumber:native.windowNumber,pid:process.pid};record.native=proof;const data=image.toBitmap({scaleFactor:1});assert.equal(data.length,size.width*size.height*4);return{...size,data,proof};
  },shell:async()=>{
   const image=await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:false}),pixels=bitmap(image),name=mode+'-glass-shell-reference.png';
   await fs.writeFile(path.join(output,name),pixels.png);const proof={name,sha256:sha(pixels.png),size:pixels.png.length,width:pixels.width,height:pixels.height,source:'owned shell capturePage after first native frame',webContentsId:win.webContents.id};record.reference=proof;return{...pixels,proof};
  }});
  const comparison=matchForeground({reference:pair.reference,native:pair.candidate,viewport:record.before.ui.viewport,regions:record.before.ui.regions});record.comparison=comparison;
  // The final verifier requires this match after all four installed processes.
  // Recording a mismatch here must not prevent independent Port/Flash evidence.
  const value={...pair.candidate.proof,reference:pair.reference.proof,presentation:record};
  (report.materialScreenshots??=[]).push(value);return value;
 }
 return{
  async startup(saved){
   await pageReady();const before=await snapshot();assert.equal(before.page.marker,marker);
   const restored=mode==='read',initial=await state(restored,restored);
   const persisted=restored?persistedLocalGlass(saved):null;
   if(restored){
    await openTemperature();await click('[data-tone-theme="dark"]');await state(false,false);await closeTemperature();assert.deepEqual(await snapshot(),before);
   }
   return{afterRelaunch:restored,initial,unchangedPage:true,...(restored?{persistedLocalGlass:persisted}:{})};
  },
  async exercise(){
   await pageReady();const before=await snapshot(),colorsBefore=await colors(),cases=[];
   await openTemperature();await click('[data-tone-theme="glass"]');const both=await state(true,true);assert.equal(both.choice,'glass');assert.deepEqual(await snapshot(),before);
   await closeTemperature();assert.deepEqual(await snapshot(),before);cases.push({name:'both',...both});
   await click('#desktops-button');
   const roomDrawer=await until(()=>js(`(()=>{const tray=document.querySelector('#desktop-tray'),footer=document.querySelector('#statusbar');if(!MouseTest.desktopUI.holdsNative||!MouseTest.desktopUI.isOpen||!MouseTest.desktopUI.motion.isSettled||!tray.open||tray.dataset.roomSurface!=='glass'||footer.dataset.roomSurface!=='glass')return null;const masks=[...document.querySelectorAll('[data-room-cutout="true"]')].map(node=>({id:node.id,className:node.className,mask:getComputedStyle(node).maskImage}));return masks.some(node=>node.id==='workspace')&&masks.some(node=>node.id==='mouse-dock-scrim')&&masks.every(node=>node.mask!=='none')?{heldNative:true,material:'glass',masks,drawer:tray.getBoundingClientRect().toJSON(),footer:footer.getBoundingClientRect().toJSON()}:null})()`),'native room drawer exposes the same Glass material');
   const screenshot=await captureOwnWindow(both.native);
   await click('#desks-close');await until(()=>js('!MouseTest.desktopUI.holdsNative&&!document.querySelector("#desktop-tray").open&&document.querySelectorAll("[data-room-cutout=true]").length===0'),'room Glass mask releases with its native hold');
   await until(async()=>JSON.stringify(await snapshot())===JSON.stringify(before),'room drawer restores the same live page');
   await click('#settings-button');await until(()=>js('document.querySelector("#settings-dialog").open'),'Glass settings visible');
   await click('.settings-nav-item[data-settings-page="surfaces"]');await until(()=>js('!document.querySelector("[data-settings-section=surface-top]").hidden'),'Glass panel controls visible');
   for(const [selector,top,bottom,name]of [['#surface-top-glass',false,true,'bottom'],['#surface-bottom-glass',false,false,'opaque'],['#surface-top-glass',true,false,'top'],['#surface-bottom-glass',true,true,'both-restored']]){
    await click(selector);const value=await state(top,bottom);assert.deepEqual(await snapshot(),before);cases.push({name,...value});
   }
   await click('#settings-dialog .settings-close');await until(()=>js('!document.querySelector("#settings-dialog").open&&!document.body.classList.contains("settings-overlay-open")'),'Glass settings dismiss');
   const after=await snapshot(),final=await state(true,true),colorsAfter=await colors();assert.deepEqual(after,before);assert.deepEqual(colorsAfter,colorsBefore);
   return{actualCGEvent:true,nativeMaterialObserved:true,colorsPreserved:true,colorsBefore,colorsAfter,before,after,cases,final,roomDrawer,screenshot};
  }
 };
};
module.exports.persistedLocalGlass=persistedLocalGlass;

