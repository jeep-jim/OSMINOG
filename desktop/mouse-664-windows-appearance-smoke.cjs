'use strict';
// Windows64 installed-app acceptance. Native pointer/key events operate the real
// surface controls; the separate Windows native sampler phase; no picker result or input event is injected.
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
function windowsControlsState(){
 const root=document.querySelector('.traffic-space');
 return{platform:MouseNative.platform,hover:root.matches(':hover'),buttons:[...root.querySelectorAll('[data-window]')].map(button=>{
  const r=button.getBoundingClientRect(),s=getComputedStyle(button);
  return{action:button.dataset.window,disabled:button.disabled,visible:s.display!=='none'&&s.visibility==='visible'&&Number(s.opacity)>0,width:r.width,height:r.height,aria:button.getAttribute('aria-label'),color:s.color};
 })};
}
function validateWindowsControls(value){
 assert.equal(value.platform,'win32');assert.deepEqual(value.buttons.map(button=>button.action),['minimize','zoom','quit']);
 assert.ok(value.buttons.every(button=>!button.disabled&&button.visible&&button.width>=20&&button.height>=20&&button.aria));
 return value;
}
module.exports=async function appearanceSmoke({app,win,browser,native,js,until,click,key,paste,capture,clipboard,facts,fixture,output,save=async()=>{}}){
 assert.equal(process.platform,'win32');assert.equal(process.env.CI,'true');assert.equal(app.getVersion(),'6.0.64');assert.equal(app.isPackaged,true);
 assert.ok(path.isAbsolute(output));
 const proof=facts.appearance={schema:1,actualInstalled:true,fixtureOnly:true,physicalUserDeviceVerified:false,passed:false,themes:[],keys:[],scrolling:[],windowsControls:[]};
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

   await close();
   const position=selector=>js(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
   const controls=()=>js('('+windowsControlsState.toString()+')()');
   const move=async selector=>{const p=await position(selector),b=win.getContentBounds(),z=win.webContents.getZoomFactor(),point={x:Math.round(b.x+p.x*z),y:Math.round(b.y+p.y*z)},pointer=native.testPointer(point.x,point.y);assert.equal(pointer.postAccess,true);assert.equal(pointer.warpResult,0);await until(()=>js(`document.querySelector(${JSON.stringify(selector)}).matches(':hover')`),'native Windows control hover');return{point,pointer,pid:process.pid,source:'User32'};};
   const idlePointer=await move('#settings-button'),idle=await controls();assert.equal(idle.hover,false);
   const hoverPointer=await move('.traffic-space [data-window="zoom"]'),hover=await controls();assert.equal(hover.hover,true);
   for(const value of [idle,hover])validateWindowsControls(value);
   proof.windowsControls.push({theme,idle,hover,idlePointer,hoverPointer,screenshot:await capture('appearance-'+theme+'-windows-hover')});await save();

  }
 }finally{
  // Preserve the original error and original profile. Cleanup never retries a
  // failed selection and cannot turn the failed attempt into a passing one.
  try{await close();await js(`(()=>{MouseTest.model.appearance=MouseAppearance.normalize(${JSON.stringify(before.appearance)});MouseTest.setAppearance(MouseTest.model.appearance);return MouseTest.setTheme(${JSON.stringify(before.theme)},{preserveGlass:true})})()`);proof.restored=await js('({theme:MouseTest.model.theme,appearance:MouseTest.model.appearance})');assert.deepEqual(proof.restored,before);}finally{await save();}
 }
 proof.passed=true;await save();
 return proof;
};
module.exports.fixtures={settingsSnapshot,windowsControlsState,validateWindowsControls};
