'use strict';
// Mac64 installed-app acceptance. Native pointer/key events operate the real
// controls and AppKit sampler; no picker result or input event is injected.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const rgb=hex=>hex.slice(1).match(/../g).map(value=>parseInt(value,16));

function settingsSnapshot(){
 const d=document.querySelector('#settings-dialog'),main=d.querySelector('.settings-main'),r=main.getBoundingClientRect(),m=MouseTest.model;
 return{open:d.open,theme:m.theme,appearance:m.appearance,scrollTop:main.scrollTop,scrollHeight:main.scrollHeight,clientHeight:main.clientHeight,
  picking:document.body.classList.contains('surface-color-picking'),visibility:getComputedStyle(d).visibility,
  dimDisplay:getComputedStyle(document.body,'::after').display,rect:{x:r.x,y:r.y,width:r.width,height:r.height},
  selected:document.querySelector('[data-settings-page][aria-current=page]')?.dataset.settingsPage,
  fields:[...d.querySelectorAll('[data-surface-hex]')].map(input=>({id:input.id,value:input.value,invalid:input.getAttribute('aria-invalid'),focused:document.activeElement===input})),
  sections:[...d.querySelectorAll('[data-settings-section]')].filter(section=>!section.hidden).map(section=>{const box=section.getBoundingClientRect();return{id:section.dataset.settingsSection,y:box.y,height:box.height,display:getComputedStyle(section).display,contentVisibility:getComputedStyle(section).contentVisibility};})};
}
async function cancelNativeSampler({native,until,snapshot,readPage,color,capture,sampling,save=async()=>{}}){
 const cancellation=sampling.cancellation={source:'AppKit NSColorSampler cancelled by one CGEvent Escape',name:'ESC',pid:process.pid,point:{...sampling.point},passed:false};
 const observe=async()=>({settings:await snapshot(),page:await readPage(),color:await color(),native:native.state(),at:Date.now()});
 const pending=value=>{
  assert.equal(value.native.colorSamplerActive,true);assert.equal(value.settings.open,true);assert.equal(value.settings.picking,true);
  assert.equal(value.settings.visibility,'hidden');assert.equal(value.settings.dimDisplay,'none');
  assert.deepEqual({...value.settings,picking:false,visibility:sampling.after.visibility,dimDisplay:sampling.after.dimDisplay},sampling.after);
  assert.deepEqual(value.page,sampling.pageAfter);assert.equal(value.color,sampling.color);
 };
 try{
  await until(()=>native.state().colorSamplerActive===true,'native sampler opens for cancel');
  cancellation.opened=await observe();pending(cancellation.opened);
  cancellation.pointer=native.testPointer(sampling.point.x,sampling.point.y);assert.equal(cancellation.pointer.postAccess,true);assert.equal(cancellation.pointer.warpResult,0);
  // showSamplerWithSelectionHandler returns without a presentation-ready signal.
  // Use the same real pointer/capture sequence as selection before one Escape.
  // This capture is an observation barrier, not a claim that AppKit exposes a
  // ready signal. Only its actual completion callback can pass the wait below.
  cancellation.captureStartedAt=Date.now();
  cancellation.undimmed=await capture('appearance-'+sampling.theme+'-cancel-sampling');
  cancellation.captureCompletedAt=Date.now();cancellation.before=await observe();pending(cancellation.before);await save();
  cancellation.postedAt=Date.now();cancellation.posted=native.testKey('ESC');assert.equal(cancellation.posted,true);
  cancellation.after=await until(async()=>{
   const value={settings:await snapshot(),native:native.state(),at:Date.now()};cancellation.lastObserved=value;
   return !value.settings.picking&&value.native.colorSamplerActive===false?value:null;
  },'native Escape cancels sampler');
  cancellation.after.page=await readPage();cancellation.after.color=await color();
  assert.deepEqual(cancellation.after.settings,sampling.after);assert.deepEqual(cancellation.after.page,sampling.pageAfter);assert.equal(cancellation.after.color,sampling.color);
  sampling.cancelled=cancellation.after.settings;cancellation.passed=true;
 }catch(error){cancellation.failure={name:error.name,message:error.message};throw error;}
 finally{await save();}
 return cancellation;
}
module.exports=async function appearanceSmoke({app,win,browser,native,js,until,click,key,paste,capture,clipboard,facts,fixture,output,save=async()=>{}}){
 assert.equal(process.platform,'darwin');assert.equal(process.env.CI,'true');assert.equal(app.getVersion(),'6.0.64');assert.equal(app.isPackaged,true);
 assert.ok(path.isAbsolute(output));
 const proof=facts.appearance={schema:1,actualInstalled:true,fixtureOnly:true,physicalUserDeviceVerified:false,passed:false,themes:[],keys:[],samples:[],scrolling:[],lights:[]};
 const before=proof.before=await js('({theme:MouseTest.model.theme,appearance:MouseTest.model.appearance})');
 const snapshot=()=>js('('+settingsSnapshot.toString()+')()');
 const surface=(name,field)=>js(`MouseAppearance.getSurface(MouseTest.model.appearance,MouseTest.model.theme,${JSON.stringify(name)})[${JSON.stringify(field)}]`);
 const close=async()=>{if((await snapshot()).open){await click('#settings-dialog .settings-close');await until(async()=>!(await snapshot()).open,'settings closed');}};
 const readPage=async page=>({id:page.id,webContentsId:page.view.webContents.id,url:page.view.webContents.getURL(),bounds:page.view.getBounds(),parent:page.clipView?.getBounds()||null,zoom:page.view.webContents.getZoomFactor(),state:await page.view.webContents.executeJavaScript('({timeOrigin:performance.timeOrigin,width:innerWidth,height:innerHeight,x:scrollX,y:scrollY})')});
 try{
  await close();
  for(const theme of ['dark','light']){
   await js('MouseTest.setTheme('+JSON.stringify(theme)+',{preserveGlass:true})');
   await click('#settings-button');await until(async()=>(await snapshot()).open,'settings opened');await click('[data-settings-page="surfaces"]');
   const themeProof={theme,fields:[],passed:false};proof.themes.push(themeProof);
   for(const [index,name]of ['top','bottom','workspace'].entries()){
    await click('[data-surface="'+name+'"][data-surface-mode="gradient"]');
    const value=theme==='dark'?['#253149','#30455E','#182635'][index]:['#E5EDF8','#CCDDEF','#F3F5FA'][index],end=theme==='dark'?'#10151E':'#DEE6F1';
    const selector='#surface-'+name+'-color-value';await paste(selector,value);await until(async()=>await surface(name,'color')===value,'HEX keyboard paste applied');
    await clipboard.writeText(end);await click('[data-surface="'+name+'"][data-surface-paste="endColor"]');await until(async()=>await surface(name,'endColor')===end,'HEX paste button applied');
    await click('[data-surface="'+name+'"][data-surface-copy="color"]');assert.equal(await clipboard.readText(),value);
    themeProof.fields.push({name,color:value,endColor:end,keyboardPaste:true,buttonPaste:true,systemClipboard:value});
   }
   const prior=await surface('top','color');await paste('#surface-top-color-value','invalid');assert.equal(await surface('top','color'),prior);
   proof.keys.push(await key('ESC','#surface-top-color-value'));assert.equal((await snapshot()).open,true);assert.equal((await snapshot()).fields.find(row=>row.id==='surface-top-color-value').value,prior);
   themeProof.after=await snapshot();themeProof.screenshot=await capture('appearance-'+theme+'-hex');themeProof.passed=true;await save();

   // Chromium receives real wheel input. This records immediate first captures
   // and a settled comparison, without claiming a physical trackpad was tested.
   await click('[data-settings-page="surfaces"]');await click('#settings-page-title');
   await js(`(()=>{const main=document.querySelector('#settings-dialog .settings-main');globalThis.__mouse664SettingsWheel=[];globalThis.__mouse664SettingsWheelHandler=event=>{if(main.contains(event.target))__mouse664SettingsWheel.push({trusted:event.isTrusted,deltaY:event.deltaY,at:performance.now()});};main.addEventListener('wheel',__mouse664SettingsWheelHandler,true);return true})()`);
   const scrolling={theme,source:'Electron WebContents.sendInputEvent mouseWheel',syntheticNativeEvent:true,physicalTrackpadVerified:false,steps:[]};proof.scrolling.push(scrolling);
   for(let index=0;index<4;index++){
    const initial=await snapshot(),room=initial.scrollHeight-initial.clientHeight-initial.scrollTop;if(room<=1)break;
    const zoom=win.webContents.getZoomFactor(),event={type:'mouseWheel',x:Math.round((initial.rect.x+initial.rect.width*.82)*zoom),y:Math.round((initial.rect.y+initial.rect.height*.65)*zoom),deltaX:0,deltaY:-Math.min(440,room),hasPreciseScrollingDeltas:true,canScroll:true};
    win.webContents.sendInputEvent(event);
    const after=await until(async()=>{const value=await snapshot();return value.scrollTop>initial.scrollTop?value:null;},'settings wheel immediately moves the built content');
    const step={index,input:event,before:initial,after,immediate:await capture('appearance-'+theme+'-scroll-'+index+'-first')};scrolling.steps.push(step);
    await sleep(140);step.settled=await capture('appearance-'+theme+'-scroll-'+index+'-settled');step.final=await snapshot();assert.equal(step.final.scrollTop,after.scrollTop);assert.deepEqual(step.final.sections,after.sections);
    assert.ok(after.sections.length===4&&after.sections.every(section=>section.display!=='none'&&section.contentVisibility==='visible'));
   }
   scrolling.events=await js(`(()=>{const main=document.querySelector('#settings-dialog .settings-main');main.removeEventListener('wheel',__mouse664SettingsWheelHandler,true);const events=__mouse664SettingsWheel;delete globalThis.__mouse664SettingsWheel;delete globalThis.__mouse664SettingsWheelHandler;return events})()`);
   assert.ok(scrolling.steps.length>=2);assert.ok(scrolling.events.length>=scrolling.steps.length&&scrolling.events.every(event=>event.trusted&&event.deltaY>0));await save();

   const item=fixture.colorSample;assert.ok(item?.pageId&&item.selector,'An owned visible flat-color fixture is required');
   const page=browser.tabs.get(item.pageId);assert.ok(page&&!page.view.webContents.isDestroyed());assert.equal(new URL(page.view.webContents.getURL()).hostname,'127.0.0.1');
   const field=await page.view.webContents.executeJavaScript(`(()=>{const e=document.querySelector(${JSON.stringify(item.selector)}),r=e.getBoundingClientRect(),s=getComputedStyle(e);return{x:r.x+r.width/2,y:r.y+r.height/2,width:r.width,height:r.height,background:s.backgroundColor}})()`);
   assert.ok(field.width>=80&&field.height>=80);const pageBefore=await readPage(page),content=win.getContentBounds(),point={x:Math.round(content.x+pageBefore.bounds.x+(pageBefore.parent?.x||0)+field.x*pageBefore.zoom),y:Math.round(content.y+pageBefore.bounds.y+(pageBefore.parent?.y||0)+field.y*pageBefore.zoom)};
   assert.ok(point.x>=content.x&&point.y>=content.y&&point.x<content.x+content.width&&point.y<content.y+content.height);
   const pixel=await page.view.webContents.capturePage({x:Math.round(field.x),y:Math.round(field.y),width:1,height:1}),bitmap=pixel.toBitmap(),expected=[bitmap[2],bitmap[1],bitmap[0]];
   assert.ok(bitmap.length>=4);assert.equal(bitmap[3],255);
   const pixelBytes=pixel.toPNG(),pixelName='appearance-'+theme+'-source-pixel.png';await fs.writeFile(path.join(output,pixelName),pixelBytes,{flag:'wx',mode:0o600});
   const sourcePixel={name:pixelName,size:pixelBytes.length,sha256:createHash('sha256').update(pixelBytes).digest('hex'),width:pixelBytes.readUInt32BE(16),height:pixelBytes.readUInt32BE(20),source:'installed owned loopback WebContents.capturePage'};
   await click('[data-settings-page="surfaces"]');await click('[data-surface="top"][data-surface-pick="color"]');
   const sampling={theme,field,point,pageBefore,sourcePixel,expectedRGB:expected,source:'AppKit NSColorSampler selected by one CGEvent click',before:await snapshot()};proof.samples.push(sampling);
   sampling.nativeActive=await until(()=>native.state().colorSamplerActive===true,'native color sampler API active');assert.equal(sampling.before.picking,true);assert.equal(sampling.before.visibility,'hidden');assert.equal(sampling.before.dimDisplay,'none');
   sampling.pointer=native.testPointer(point.x,point.y);assert.equal(sampling.pointer.postAccess,true);assert.equal(sampling.pointer.warpResult,0);
   sampling.undimmed=await capture('appearance-'+theme+'-sampling');sampling.posted=native.testClick(point.x,point.y);assert.equal(sampling.posted,true);
   sampling.after=await until(async()=>{const value=await snapshot();return !value.picking&&native.state().colorSamplerActive===false?value:null;},'native sampled color restored settings');
   sampling.color=await surface('top','color');sampling.actualRGB=rgb(sampling.color);assert.ok(sampling.actualRGB.every((channel,index)=>Math.abs(channel-expected[index])<=2),'Sampler returns undimmed original pixels, allowing 8-bit color-space rounding');
   sampling.pageAfter=await readPage(page);assert.deepEqual(sampling.pageAfter,pageBefore);assert.equal(sampling.after.open,true);assert.equal(sampling.after.visibility,'visible');assert.equal(sampling.after.scrollTop,sampling.before.scrollTop);
   await click('[data-surface="top"][data-surface-pick="color"]');
   await cancelNativeSampler({native,until,snapshot,readPage:()=>readPage(page),color:()=>surface('top','color'),capture,sampling,save});
   sampling.restored=await capture('appearance-'+theme+'-restored');await save();await close();

   const readLight=()=>js(`(()=>{const b=document.querySelector('.traffic-space [data-window="zoom"]'),s=getComputedStyle(b),g=b.querySelector('svg'),r=g.getBoundingClientRect(),p=g.querySelector('path').getBBox();return{color:s.color,opacity:Number(s.opacity),hover:b.closest('.traffic-space').matches(':hover'),path:g.querySelector('path').getAttribute('d'),viewBox:g.getAttribute('viewBox'),width:r.width,height:r.height,pathBounds:{x:p.x,y:p.y,width:p.width,height:p.height}}})()`);
   const position=selector=>js(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
   const move=async selector=>{const p=await position(selector),b=win.getContentBounds(),z=win.webContents.getZoomFactor();const out=native.testPointer(Math.round(b.x+p.x*z),Math.round(b.y+p.y*z));assert.equal(out.postAccess,true);assert.equal(out.warpResult,0);await until(()=>js(`document.querySelector(${JSON.stringify(selector)}).matches(':hover')`),'native hover '+selector);};
   await move('#settings-button');const idle=await readLight();assert.equal(idle.hover,false);assert.equal(idle.color,'rgba(0, 0, 0, 0)');assert.ok(idle.opacity<.8);
   await move('.traffic-space [data-window="zoom"]');const hover=await readLight();assert.equal(hover.hover,true);assert.equal(hover.opacity,1);assert.equal(hover.viewBox,'0 0 12 12');assert.equal(hover.width,10);assert.equal(hover.height,10);assert.ok(hover.pathBounds.width>=8&&hover.pathBounds.width<=9&&hover.pathBounds.height>=8&&hover.pathBounds.height<=9);
   proof.lights.push({theme,idle,hover,screenshot:await capture('appearance-'+theme+'-traffic-hover')});await save();
  }
 }finally{
  // Preserve the original error and original profile. Cleanup never retries a
  // failed selection and cannot turn the failed attempt into a passing one.
  if(native.state().colorSamplerActive)try{native.testKey('ESC');await until(()=>native.state().colorSamplerActive===false,'sampler cleanup');}catch{}
  try{await close();await js(`(()=>{MouseTest.model.appearance=MouseAppearance.normalize(${JSON.stringify(before.appearance)});MouseTest.setAppearance(MouseTest.model.appearance);return MouseTest.setTheme(${JSON.stringify(before.theme)},{preserveGlass:true})})()`);proof.restored=await js('({theme:MouseTest.model.theme,appearance:MouseTest.model.appearance})');assert.deepEqual(proof.restored,before);}finally{await save();}
 }
 proof.passed=true;await save();
 return proof;
};
module.exports.fixtures={settingsSnapshot,cancelNativeSampler};
