'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const execute=require('node:util').promisify(require('node:child_process').execFile);
const {createHash}=require('node:crypto');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

module.exports=function create({mode,win,page,js,click,until,nativeInput,output,marker,report}){
 const snapshot=async()=>({webContentsId:page.view.webContents.id,bounds:page.view.getBounds(),cachedBounds:{...page.bounds},visible:page.view.getVisible(),
  page:await page.view.webContents.executeJavaScript('({width:innerWidth,height:innerHeight,scrollX,scrollY,token:mouse659UiToken,marker:localStorage.getItem("mouse659Owned")})')});
 const pageReady=async()=>{
  await page.view.webContents.executeJavaScript('globalThis.mouse659UiToken??=crypto.randomUUID();window.scrollTo(0,160)');
  await until(async()=>await page.view.webContents.executeJavaScript('scrollY===160'),'Glass fixture page scroll');
 };
 const colors=()=>js('(()=>{const {glass,...colors}=MouseAppearance.normalize(MouseTest.model.appearance);return colors})()');
 async function state(top,bottom){
  const value=await until(()=>js(`(()=>{const m=MouseTest.model,s=m.materialState,d=document.documentElement.dataset;return s&&s.requested.top===${top}&&s.requested.bottom===${bottom}&&s.effective.top===${top}&&s.effective.bottom===${bottom}&&d.glassTop===${JSON.stringify(String(top))}&&d.glassBottom===${JSON.stringify(String(bottom))}?{state:structuredClone(s),dataset:{nativeGlass:d.nativeGlass,glassTop:d.glassTop,glassBottom:d.glassBottom},choice:MouseAppearance.themeChoice(m.theme,m.appearance)}:null})()`),'actual Glass state follows trusted control');
  value.tabs=await js(`(()=>{const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const context=canvas.getContext('2d');return[...document.querySelectorAll('#tabstrip .tab-item')].filter(tab=>{const r=tab.getBoundingClientRect();return r.width>0&&r.height>0&&r.right>0&&r.left<innerWidth}).map(tab=>{const style=getComputedStyle(tab);context.clearRect(0,0,1,1);context.fillStyle=style.backgroundColor;context.fillRect(0,0,1,1);return{background:style.backgroundColor,image:style.backgroundImage,alpha:context.getImageData(0,0,1,1).data[3]/255,opacity:Number(style.opacity)}})})()`);
  assert.ok(value.tabs.length>0,'Actual visible top tabs are present');
  if(top)for(const tab of value.tabs){assert.ok(tab.alpha>0&&tab.alpha<1,'Each visible top tab uses a translucent Glass tint');assert.equal(tab.image,'none');assert.equal(tab.opacity,1,'Tab text and icons retain full opacity');}
  const native=nativeInput.testMaterial();assert.equal(native.attached,true);assert.equal(native.pid,process.pid);assert.equal(native.truncated,false);assert.equal(native.reducedTransparency,false,'The native Glass exercise requires an unreduced fixture; no OS setting is changed');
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
  const name=mode+'-glass-native.png',file=path.join(output,name);
  // Exact own NSWindow only. Never capture a display, other apps or a picker.
  await execute('/usr/sbin/screencapture',['-x','-o','-l',String(native.windowNumber),'-t','png',file],{timeout:5000,maxBuffer:32768});
  const bytes=await fs.readFile(file);assert.ok(bytes.length>10000&&bytes.length<64*1024*1024);
  const image=require('electron').nativeImage.createFromBuffer(bytes),size=image.getSize();assert.ok(!image.isEmpty()&&size.width>=800&&size.height>=600);
  const value={name,sha256:sha(bytes),size:bytes.length,width:size.width,height:size.height,source:'macOS screencapture of owned NSWindow',windowNumber:native.windowNumber,pid:process.pid};
  (report.materialScreenshots??=[]).push(value);return value;
 }
 return{
  async startup(saved){
   await pageReady();const before=await snapshot();assert.equal(before.page.marker,marker);
   const restored=mode==='read',initial=await state(restored,restored);
   if(restored){
    assert.deepEqual(saved.mouseAppearance.glass,{top:true,bottom:true});assert.deepEqual(saved.quadroPreferences.appearance.glass,{top:true,bottom:true});
    await openTemperature();await click('[data-tone-theme="dark"]');await state(false,false);await closeTemperature();assert.deepEqual(await snapshot(),before);
   }
   return{afterRelaunch:restored,initial,unchangedPage:true};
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
