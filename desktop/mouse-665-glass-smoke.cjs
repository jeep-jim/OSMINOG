'use strict';
// Mac65 keeps the first actual NSWindow/frame/foreground material proof while
// measuring its current midpoint-fade tabs and live Nora presentation.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const execute=require('node:util').promisify(require('node:child_process').execFile);
const {createHash}=require('node:crypto');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const tabPaint=require('./mouse-665-glass-tabs.cjs');
function assertTabPaint(tabs,top){
 assert.ok(Array.isArray(tabs)&&tabs.length>=2,'Actual selected and neighboring top tabs are present');
 const inactive=tabs.filter(tab=>!tab.active),selected=tabs.filter(tab=>tab.active);assert.equal(selected.length,1);assert.ok(inactive.length);
 const base=inactive[0].background;assert.equal(typeof base,'string');
 for(const tab of tabs){assert.equal(typeof tab.active,'boolean');assert.equal(tab.hovered,false,'The native pointer is outside all measured tab cards');assert.equal(tab.opacity,1,'Tab text and icons retain full opacity');}
 for(const tab of inactive){assert.equal(tab.background,base);assert.equal(tab.image,'none');assert.ok(tab.alpha>0&&tab.alpha<=1);if(top)assert.ok(tab.alpha<1,'Inactive tab tint exposes actual native Glass');}
 const active=selected[0];assert.equal(active.alpha,0,'Only the selected card background is transparent below its gradient');
 const prefixes=['','in srgb, ','180deg, ','180deg in srgb, ','to bottom, ','to bottom in srgb, '];
 assert.ok(prefixes.some(prefix=>active.image==='linear-gradient('+prefix+base+' 50%, rgba(0, 0, 0, 0) calc(100% - 1px))'),'The selected card uses the actual neighbor base and exact midpoint-to-bottom fade');
 return tabs;
}
function nativeChildren(win){
 const read=view=>({shell:view===win.mouseShellView,id:view.webContents?.id??null,bounds:view.getBounds(),visible:view.getVisible(),children:(view.children||[]).map(read)});
 return win.contentView.children.map(read);
}
function assertLiveChildren(before,during,after){
 const pages=rows=>rows.filter(row=>!row.shell),shell=rows=>rows.find(row=>row.shell),visiblePage=(rows,parentVisible=true)=>rows.some(row=>parentVisible&&row.visible&&(row.id!==null||visiblePage(row.children||[],parentVisible&&row.visible)));
 assert.ok(before.length&&before.filter(row=>row.shell).length===1);assert.ok(during.length&&during.filter(row=>row.shell).length===1);
 assert.deepEqual(pages(during),pages(before),'Live Nora keeps every native page and clipping parent at its exact bounds and visibility');
 assert.deepEqual(shell(during),shell(before));assert.equal(during.at(-1).shell,true,'The actual shell is above all live native pages');
 assert.ok(visiblePage(pages(before)),'A real WebContents remains visible through every native clipping parent below Nora');
 if(after)assert.deepEqual(after,before,'Closing live Nora restores the exact native child order and nested geometry');
}
function matchFooterJoin({native,reference,viewport,drawer,footer}){
 assert.ok(Math.abs(drawer.y+drawer.height-footer.y)<.01,'Nora lower edge meets the actual footer top');
 const pixel=(image,x,y)=>{assert.ok(x>=0&&y>=0&&x<image.width&&y<image.height);const i=(y*image.width+x)*4;return[image.data[i+2],image.data[i+1],image.data[i],image.data[i+3]];};
 const difference=(a,b)=>Math.max(...a.slice(0,3).map((value,i)=>Math.abs(value-b[i])));
 const scan=image=>{
  assert.equal(image.data.length,image.width*image.height*4);const scaleX=image.width/viewport.width,scaleY=image.height/viewport.height;assert.ok(Math.abs(scaleX-scaleY)<.00001);
  const left=Math.ceil((drawer.x+drawer.width*.1)*scaleX),right=Math.floor((drawer.x+drawer.width*.9)*scaleX),lowerY=Math.ceil(footer.y*scaleY-1e-7),upperY=lowerY-1;
  assert.ok(right-left>=100);let maximumDelta=0,nonOpaque=0;
  for(let x=left;x<right;x++){const upper=pixel(image,x,upperY),lower=pixel(image,x,lowerY);maximumDelta=Math.max(maximumDelta,difference(upper,lower));if(upper[3]!==255||lower[3]!==255)nonOpaque++;}
  return{scaleX,scaleY,left,right,upperY,lowerY,compared:right-left,maximumDelta,nonOpaque};
 };
 const observed=scan(native),shell=scan(reference);let referenceMaximumDelta=0;
 for(let x=shell.left;x<shell.right;x++)for(const key of ['upperY','lowerY']){
  const nx=Math.floor((x+.5)/shell.scaleX*observed.scaleX),ny=observed[key];referenceMaximumDelta=Math.max(referenceMaximumDelta,difference(pixel(reference,x,shell[key]),pixel(native,nx,ny)));
 }
 return{schema:1,source:'original first NSWindow frame and later shell opaque footer join',material:'opaque-fallback',tolerance:2,drawer,footer,viewport,
  native:observed,reference:shell,referenceMaximumDelta,matched:observed.nonOpaque===0&&shell.nonOpaque===0&&observed.maximumDelta<=2&&shell.maximumDelta<=2&&referenceMaximumDelta<=2};
}

function persistedLocalGlass(saved){
 // mouse:save persists appearance in its dedicated local key. DesktopBank
 // saves layout/theme separately and need not duplicate appearance there.
 assert.ok(saved&&saved.mouseAppearance&&typeof saved.mouseAppearance==='object','The restarted profile contains its local appearance');
 assert.deepEqual(saved.mouseAppearance.glass,{top:true,bottom:true},'The restarted profile retains both local Glass flags');
 return structuredClone(saved.mouseAppearance.glass);
}

module.exports=function create({mode,win,page,js,click,until,nativeInput,output,marker,report}){
 let tabPaintSerial=0;
 const snapshot=async()=>({webContentsId:page.view.webContents.id,bounds:page.view.getBounds(),cachedBounds:{...page.bounds},visible:page.view.getVisible(),
  page:await page.view.webContents.executeJavaScript('({width:innerWidth,height:innerHeight,scrollX,scrollY,token:mouse660UiToken,marker:localStorage.getItem("mouse660Owned")})')});
 const pageReady=async()=>{
  await page.view.webContents.executeJavaScript('globalThis.mouse660UiToken??=crypto.randomUUID();window.scrollTo(0,160)');
  await until(async()=>await page.view.webContents.executeJavaScript('scrollY===160'),'Glass fixture page scroll');
 };
 const colors=()=>js('(()=>{const {glass,...colors}=MouseAppearance.normalize(MouseTest.model.appearance);return colors})()');
 async function state(top,bottom){
  const value=await until(()=>js(`(()=>{const m=MouseTest.model,s=m.materialState,d=document.documentElement.dataset;return s&&s.requested.top===${top}&&s.requested.bottom===${bottom}&&s.effective.top===${top}&&s.effective.bottom===${bottom}&&d.glassTop===${JSON.stringify(String(top))}&&d.glassBottom===${JSON.stringify(String(bottom))}?{state:structuredClone(s),dataset:{nativeGlass:d.nativeGlass,glassTop:d.glassTop,glassBottom:d.glassBottom},choice:MouseAppearance.themeChoice(m.theme,m.appearance)}:null})()`),'actual Glass state follows trusted control');
  const contentBounds=win.getContentBounds(),point={x:Math.round(contentBounds.x+contentBounds.width-8),y:Math.round(contentBounds.y+contentBounds.height-8)},move=nativeInput.testPointer(point.x,point.y);
  assert.equal(move.warpResult,0);assert.equal(move.postAccess,true);const actual=require('electron').screen.getCursorScreenPoint();assert.deepEqual(actual,point);
  value.tabPointer={source:'CGEvent',pid:process.pid,contentBounds,point,actual,move};
  await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const observation=await js('('+tabPaint.observe.toString()+')()');value.tabs=observation.tabs;
  const pending=report.pendingGlassTabs={top,bottom,observation};
  assertTabPaint(value.tabs,top);
  if(top){tabPaint.assertTabs(value.tabs);value.tabPaint=await tabPaint.capture({win,js,output,name:mode+'-glass-tabs-'+(++tabPaintSerial),observation,record:pending});}
  const native=nativeInput.testMaterial();assert.equal(native.attached,true);assert.equal(native.pid,process.pid);assert.equal(native.truncated,false);assert.equal(native.reducedTransparency,false,'The native Glass exercise requires the prepared unreduced fixture');
  const views=native.views.filter(view=>view.underWindow);
  if(top||bottom){
   assert.equal(value.state.material,'under-window');assert.equal(value.dataset.nativeGlass,'true');assert.equal(views.length,1);
   const view=views[0],[width,height]=win.getContentSize();assert.equal(view.behindWindow,true);assert.equal(view.followsWindow,true);assert.equal(view.inMouseWindow,true);assert.equal(view.hidden,false);assert.equal(view.alpha,1);assert.equal(view.width,width);assert.equal(view.height,height);
  }else{assert.equal(value.state.material,null);assert.equal(value.dataset.nativeGlass,'false');assert.equal(views.length,0);}
  assert.equal(value.state.reducedTransparency,false);assert.equal(value.state.theme,'dark');assert.equal(value.state.colorScheme,'dark');
  delete report.pendingGlassTabs;
  return{...value,native};
 }
 async function openTemperature(){await click('#temperature-button');await until(()=>js('document.querySelector("#temperature-panel").open'),'Glass theme chooser visible');}
 async function closeTemperature(){await click('.pane.active .page-slot');await until(()=>js('!document.querySelector("#temperature-panel").open&&!document.body.classList.contains("quick-overlay-open")'),'Glass chooser closes with native outside click');}
 async function captureOwnWindow(native,baselineChildren){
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
   const ui=await js(`(()=>{const tray=document.querySelector('#desktop-tray'),rect=node=>{const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height}},canvas=document.createElement('canvas');canvas.width=canvas.height=1;const context=canvas.getContext('2d');return{open:MouseTest.desktopUI.isOpen,held:MouseTest.desktopUI.holdsNative,presentation:MouseTest.desktopUI.presentation,usesLivePages:MouseTest.desktopUI.usesLivePages,settled:MouseTest.desktopUI.motion.isSettled,viewport:{width:innerWidth,height:innerHeight},drawer:rect(tray),footer:rect(document.querySelector('#statusbar')),regions:['#desktop-tray .desk-title strong','#desk-modes-button'].map(selector=>{const node=document.querySelector(selector),style=getComputedStyle(node);context.clearRect(0,0,1,1);context.fillStyle=style.color;context.fillRect(0,0,1,1);return{selector,bounds:rect(node),foreground:[...context.getImageData(0,0,1,1).data],opacity:Number(style.opacity),visible:style.visibility==='visible'&&style.display!=='none'}})}})()`);
   assert.equal(ui.open,true);assert.equal(ui.held,false);assert.equal(ui.presentation,'live-overlay');assert.equal(ui.usesLivePages,true);assert.equal(ui.settled,true);assert.ok(ui.regions.every(r=>r.visible&&r.opacity===1));
   const zoom=win.webContents.getZoomFactor();assert.equal(ui.viewport.width*zoom,contentBounds.width);assert.equal(ui.viewport.height*zoom,contentBounds.height);
   const children=nativeChildren(win);assertLiveChildren(baselineChildren,children);
   assert.ok(children.some(view=>view.shell&&view.id===win.webContents.id&&view.visible));
   return{source,pid:process.pid,windowNumber:material.windowNumber,webContentsId:win.webContents.id,bounds,contentBounds,zoom,focused:win.isFocused(),children,baselineChildren,material,ui};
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
  const footerJoin=matchFooterJoin({native:pair.candidate,reference:pair.reference,viewport:record.before.ui.viewport,drawer:record.before.ui.drawer,footer:record.before.ui.footer});
  const value={...pair.candidate.proof,reference:pair.reference.proof,presentation:record,footerJoin};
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
   await pageReady();const before=await snapshot(),beforeChildren=nativeChildren(win),colorsBefore=await colors(),cases=[];
   await openTemperature();await click('[data-tone-theme="glass"]');const both=await state(true,true);assert.equal(both.choice,'glass');assert.deepEqual(await snapshot(),before);
   await closeTemperature();assert.deepEqual(await snapshot(),before);cases.push({name:'both',...both});
   await until(()=>JSON.stringify(nativeChildren(win))===JSON.stringify(beforeChildren),'actual quick-overlay release restores the complete native tree');await click('#desktops-button');
   const roomDrawer=await until(()=>js(`(()=>{const tray=document.querySelector('#desktop-tray'),footer=document.querySelector('#statusbar'),ui=MouseTest.desktopUI;if(ui.holdsNative||ui.presentation!=='live-overlay'||!ui.usesLivePages||!ui.isOpen||!ui.motion.isSettled||!tray.open||tray.dataset.roomSurface!=='opaque-fallback'||footer.dataset.roomSurface!=='opaque-fallback')return null;const masks=[...document.querySelectorAll('[data-room-cutout="true"]')].map(node=>({id:node.id,className:node.className,mask:getComputedStyle(node).maskImage}));return masks.length===0?{heldNative:ui.holdsNative,presentation:ui.presentation,usesLivePages:ui.usesLivePages,material:tray.dataset.roomSurface,footerMaterial:footer.dataset.roomSurface,masks,drawer:tray.getBoundingClientRect().toJSON(),footer:footer.getBoundingClientRect().toJSON()}:null})()`),'live Nora uses its honest matching opaque footer surface without hiding native pages');
   roomDrawer.beforeChildren=beforeChildren;roomDrawer.duringChildren=nativeChildren(win);assertLiveChildren(beforeChildren,roomDrawer.duringChildren);
   roomDrawer.beforePage=before;roomDrawer.duringPage=await snapshot();assert.deepEqual(roomDrawer.duringPage,before);
   const screenshot=await captureOwnWindow(both.native,beforeChildren);
   await click('#desks-close');await until(()=>js('!MouseTest.desktopUI.holdsNative&&!document.querySelector("#desktop-tray").open&&document.querySelectorAll("[data-room-cutout=true]").length===0'),'live Nora closes without leaving a material cutout');
   await until(async()=>JSON.stringify(await snapshot())===JSON.stringify(before),'room drawer restores the same live page');
   await until(()=>JSON.stringify(nativeChildren(win))===JSON.stringify(beforeChildren),'actual Nora release restores the complete native child order');
   roomDrawer.afterChildren=nativeChildren(win);assertLiveChildren(beforeChildren,roomDrawer.duringChildren,roomDrawer.afterChildren);roomDrawer.afterPage=await snapshot();assert.deepEqual(roomDrawer.afterPage,before);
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
module.exports.assertTabPaint=assertTabPaint;
module.exports.nativeChildren=nativeChildren;
module.exports.assertLiveChildren=assertLiveChildren;
module.exports.matchFooterJoin=matchFooterJoin;
