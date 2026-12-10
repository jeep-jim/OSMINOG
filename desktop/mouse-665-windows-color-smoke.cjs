'use strict';
// Installed Windows65 proof. All select/cancel/restore input travels through
// User32; executeJavaScript observes state or installs owned fixture content.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex'),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const contains=(r,p)=>r&&r.width>0&&r.height>0&&p.x>=r.x&&p.y>=r.y&&p.x<r.x+r.width&&p.y<r.y+r.height;
const disjoint=(a,b)=>a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y;
const FILES=['mouse-665-windows-color-smoke.cjs','mouse-color-picker.cjs','mouse-main.cjs','mouse-preload.cjs','mouse-windows-input.cjs','mouse-platform.node','mouse-662-input-smoke.cjs','mouse/browser.js','mouse/appearance.js','mouse/appearance.css','mouse/chrome-surface-settings.js','mouse/chrome-surface-settings.css','mouse/settings-panel.js','mouse/settings-glass.css','mouse/settings-overlay.js','mouse/settings-overlay.css'];
function binding(value){return value&&/^[a-f0-9]{40}$/.test(value.sha)&&/^[1-9]\d*$/.test(value.runId)&&/^[1-9]\d*$/.test(value.attempt);}
function configValid(value,runtime=process){
 assert.equal(runtime.platform,'win32');assert.equal(runtime.env.CI,'true');assert.ok(runtime.argv.includes('--mouse-windows-smoke'));
 assert.equal(value?.schema,1);assert.equal(value.version,'6.0.65');assert.equal(value.fixtureOnly,true);assert.ok(binding(value.source)&&binding(value.execution));
 assert.ok(value.package&&/^[a-f0-9]{64}$/.test(value.package.sha256)&&Number.isSafeInteger(value.package.size)&&value.package.size>0&&typeof value.package.name==='string'&&value.package.name.endsWith('.exe'));
 for(const key of ['profile','output'])assert.ok(path.win32.isAbsolute(value[key]));assert.equal(path.win32.normalize(value.profile).toLowerCase(),path.win32.normalize(runtime.env.MOUSE_TEST_PROFILE||'').toLowerCase());
 assert.ok(Array.isArray(value.pageIds)&&value.pageIds.length===2&&new Set(value.pageIds).size===2&&value.pageIds.every(id=>typeof id==='string'&&id));return value;
}
function settingsState(){
 const dialog=document.querySelector('#settings-dialog'),main=dialog.querySelector('.settings-main'),r=main.getBoundingClientRect(),model=MouseTest.model;
 const button=dialog.querySelector('[data-surface="top"][data-surface-pick="color"]'),hint=dialog.querySelector('#surface-top-color-hint');
 const pickerHint={text:hint.textContent,height:hint.offsetHeight,gap:parseFloat(getComputedStyle(hint.parentElement).rowGap)};
 return{open:dialog.open,theme:model.theme,appearance:structuredClone(model.appearance),page:dialog.querySelector('[data-settings-page][aria-current=page]')?.dataset.settingsPage,
  scrollTop:main.scrollTop,scrollHeight:main.scrollHeight,clientHeight:main.clientHeight,rect:{x:r.x,y:r.y,width:r.width,height:r.height},
  picking:document.body.classList.contains('surface-color-picking'),visibility:getComputedStyle(dialog).visibility,dimDisplay:getComputedStyle(document.body,'::after').display,
  fields:[...dialog.querySelectorAll('[data-surface-hex]')].map(input=>({id:input.id,value:input.value})),
  pickerHint,pickerDisabled:button.disabled,pickerFocused:document.activeElement===button};
}
function activeState(value,baseline,point){
 return value?.schema===1&&value.source==='Win32/GDI'&&value.coordinateSpace==='physical-screen-pixels'&&value.pid===baseline.pid&&value.threadId===baseline.threadId&&value.owner===baseline.owner&&same(value.ownerBounds,baseline.ownerBounds)
  &&value.active===true&&value.ready===true&&value.popupExists===true&&value.popupVisible===true&&value.popup!=='0'&&value.popup!==value.owner&&value.foreground===value.popup&&value.captureWindow===value.popup
  &&value.requestSerial===baseline.requestSerial+1&&value.completedSerial===baseline.completedSerial&&value.mouseDowns===0&&value.mouseUps===0&&value.escapeKeys===0&&same(value.popupBounds,value.snapshotBounds)
  &&value.snapshotBounds.width>0&&value.snapshotBounds.height>0&&value.snapshotBytes===value.snapshotBounds.width*value.snapshotBounds.height*4&&value.snapshotBytes<=256*1024*1024
  &&value.paints>0&&value.snapshotAt>=baseline.at&&value.presentedAt>=value.snapshotAt&&value.at>=value.presentedAt
  &&(!point||(same(value.pointer,point)&&same(value.samplePoint,point)));
}
// Use the same live Win32 clock as snapshotAt/completedAt. Date.now in
// Electron may lag the native pre-input observation by several milliseconds.
function postPickerInput({inspect,input,baseline,before,disposition,point,dipPoint}){
 assert.ok(disposition==='selected'||disposition==='cancelled');
 const current=inspect();
 assert.ok(activeState(current,baseline,point)&&current.at>=before.at,'Picker must still own capture at the native input boundary');
 for(const key of ['popup','snapshotAt','presentedAt','sampleHex','requestSerial'])assert.equal(current[key],before[key]);
 const select=disposition==='selected';
 return{source:'User32',kind:select?'click':'ESC',point:select?point:null,at:current.at,
  posted:select?input.testClick(dipPoint.x,dipPoint.y):input.testKey('ESC')};
}
function finishedState(value,before,disposition,inputAt=before.at){
 return value?.active===false&&value.ready===false&&value.popup===before.popup&&value.popupExists===false&&value.popupVisible===false&&value.captureWindow!==before.popup&&value.foreground===value.owner
  &&value.owner===before.owner&&value.pid===before.pid&&value.threadId===before.threadId&&same(value.ownerBounds,before.ownerBounds)&&value.requestSerial===before.requestSerial&&value.completedSerial===before.requestSerial
  &&value.disposition===disposition&&value.completedAt>=inputAt&&inputAt>=before.at&&value.settledAt>=value.completedAt&&value.at>=value.settledAt
  &&same(value.snapshotBounds,before.snapshotBounds)&&value.snapshotBytes===before.snapshotBytes&&value.snapshotAt===before.snapshotAt&&value.presentedAt===before.presentedAt&&value.sampleHex===before.sampleHex&&same(value.samplePoint,before.samplePoint)
  &&(disposition==='selected'?value.reason==='left-button-up'&&value.mouseDowns===1&&value.mouseUps===1&&value.escapeKeys===0&&same(value.samplePoint,before.samplePoint):value.reason==='escape'&&value.mouseDowns===0&&value.mouseUps===0&&value.escapeKeys===1);
}
// The aria-live hint is a separate flex row. Verify the exact row and
// gap while preserving scroll position, viewport and every other field.
function pickerLayout(before,chosen){
 const visible={text:'Цвет выбран',height:14,gap:7},empty={text:'',height:0,gap:7};
 assert.deepEqual(before.pickerHint,chosen?empty:visible);
 assert.equal(before.pickerDisabled,false);
 const expected=structuredClone(before);
 expected.pickerHint=chosen?visible:empty;
 expected.scrollHeight+=(chosen?1:-1)*(visible.height+visible.gap);
 return expected;
}
function pendingSettings(before,active,selecting){
 const expected=selecting?structuredClone(before):pickerLayout(before,false);
 Object.assign(expected,{picking:true,visibility:'hidden',dimDisplay:'none',pickerFocused:false,pickerDisabled:true});
 assert.deepEqual(active,expected,'Native picker disables the control and clears only its hint while sampling');
}
function restoredSettings(before,after,theme,color){
 const expected=pickerLayout(before,!!color);expected.pickerFocused=true;
 if(color){expected.appearance.surfaces[theme].top.color=color;expected.fields.find(field=>field.id==='surface-top-color-value').value=color;}
 assert.deepEqual(after,expected,'Native picker restores the exact Settings view, scroll and unrelated colors');
}

module.exports=async function colorSmoke(ctx){
 const {app,win,browser,globalCapture}=ctx,{BrowserWindow,screen,nativeImage}=require('electron'),config=configValid(ctx.config||JSON.parse(await fs.readFile(process.env.MOUSE_664_WINDOWS_CONFIG,'utf8')));
 assert.equal(app.getVersion(),'6.0.65');assert.equal(app.isPackaged,true);assert.equal(process.arch,'x64');
 const profile=await fs.realpath(config.profile);assert.equal((await fs.realpath(app.getPath('userData'))).toLowerCase(),profile.toLowerCase());
 assert.ok(globalCapture&&globalCapture.permission()==='not-required');
 const native=require('./mouse-platform.node'),input=ctx.nativeInput||require('./mouse-windows-input.cjs').createWindowsInput(),owner=win.getNativeWindowHandle();
 const js=source=>win.webContents.executeJavaScript(source),snapshot=()=>js('('+settingsState.toString()+')()'),inspect=()=>native.testColorSamplerState(owner);
 const until=async(check,label,ms=15000)=>{const deadline=Date.now()+ms;do{const value=await check();if(value)return value;await new Promise(resolve=>setTimeout(resolve,35));}while(Date.now()<deadline);throw Error('Windows65 color timeout: '+label);};
 const output=await fs.realpath(config.output),reportPath=path.join(output,'mouse-665-windows-colors.json');
 const report={schema:1,version:app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,actualInstalled:true,fixtureOnly:true,physicalUserDeviceVerified:false,passed:false,
  source:config.source,execution:config.execution,package:config.package,profile,installed:{appPath:app.getAppPath(),executable:process.execPath},files:{},themes:[],captures:[],inputs:[]};
 const save=()=>fs.writeFile(reportPath,JSON.stringify(report,null,2)+'\n');
 for(const file of FILES){const bytes=await fs.readFile(path.join(__dirname,file));report.files[file]={size:bytes.length,sha256:hash(bytes)};}
 const initial=report.initial={bounds:win.getBounds(),model:await js('({theme:MouseTest.model.theme,appearance:MouseTest.model.appearance})'),settings:await snapshot()};
 const pages=config.pageIds.map(id=>browser.tabs.get(id));assert.ok(pages.every(page=>page&&!page.view.webContents.isDestroyed()&&/^http:\/\/127\.0\.0\.1:\d+\//.test(page.view.webContents.getURL())));
 const preserve=require('./mouse-662-input-smoke.cjs').fixtures.requireCorrectionGridPreserved;
 const grid=async()=>({model:await js('({tree:MouseTest.model.tree,slots:MouseTest.model.slots,active:MouseTest.model.active,classic:MouseTest.model.classicTabId})'),ids:[...browser.tabs.keys()].sort(),
  order:win.contentView.children.filter(view=>pages.some(page=>(page.clipView||page.view)===view)).map(view=>pages.find(page=>(page.clipView||page.view)===view).id),
  pages:await Promise.all(pages.map(async page=>({id:page.id,webContentsId:page.view.webContents.id,url:page.view.webContents.getURL(),bounds:page.view.getBounds(),parentBounds:page.clipView?.getBounds()||null,cachedBounds:{...page.bounds},visible:page.view.getVisible(),parentVisible:page.clipView?.getVisible()??true,attached:win.contentView.children.includes(page.clipView||page.view)&&(!page.clipView||page.clipView.children.includes(page.view)),zoom:page.view.webContents.getZoomFactor(),page:await page.view.webContents.executeJavaScript('({url:location.href,timeOrigin:performance.timeOrigin,width:innerWidth,height:innerHeight,scrollX,scrollY})')})))});
 const stable=async()=>{let previous;return until(async()=>{const value=await grid();try{preserve(value,value);}catch{return null;}const ready=previous&&same(previous,value);previous=value;return ready?value:null;},'two attached native pages are stable');};
 const click=async selector=>{
  assert.equal(inspect().active,false);win.focus();win.webContents.focus();await until(()=>win.isFocused(),'Mouse foreground for control');
  await js('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"nearest"});true');
  const hit=await until(()=>js('('+require('./mouse-smoke-hit-target.cjs').nativeHitTarget.toString()+')(document.querySelector('+JSON.stringify(selector)+'))').then(value=>value.ready?value:null),'visible native control '+selector);
  const b=win.getContentBounds(),z=win.webContents.getZoomFactor(),point={x:Math.round(b.x+hit.x*z),y:Math.round(b.y+hit.y*z)};
  await js(`(()=>{globalThis.__mouse664ColorControl=[];const target=document.querySelector(${JSON.stringify(selector)});target.addEventListener('click',event=>__mouse664ColorControl.push({trusted:event.isTrusted,at:Date.now(),target:event.currentTarget.matches(${JSON.stringify(selector)})}),{once:true});return true})()`);
  const row={source:'User32',selector,point,at:Date.now(),posted:input.testClick(point.x,point.y)};report.inputs.push(row);assert.equal(row.posted,true);
  row.events=await until(()=>js('__mouse664ColorControl').then(events=>events.length?events:null),'real control click '+selector);assert.equal(row.events.length,1);assert.equal(row.events[0].trusted,true);assert.equal(row.events[0].target,true);return row;
 };
 const close=async()=>{if((await snapshot()).open){await click('#settings-dialog .settings-close');await until(async()=>!(await snapshot()).open,'Settings closed');}};
 function physical(rect){const a=screen.dipToScreenPoint({x:Math.round(rect.x),y:Math.round(rect.y)}),b=screen.dipToScreenPoint({x:Math.round(rect.x+rect.width),y:Math.round(rect.y+rect.height)});return{x:a.x,y:a.y,width:b.x-a.x,height:b.y-a.y};}
 let fixture=null,current=null,restorePage=null;
 const capture=async(name,region)=>{
  const display=screen.getDisplayMatching(region),frame=await globalCapture.acquire(display);assert.equal(frame.kind,'screen');assert.equal(frame.backend,'desktopCapturer');assert.equal(frame.width,display.bounds.width);assert.equal(frame.height,display.bounds.height);
  assert.match(frame.base,/^data:image\/png;base64,/);const source=Buffer.from(frame.base.slice(frame.base.indexOf(',')+1),'base64'),size={width:source.readUInt32BE(16),height:source.readUInt32BE(20)},displayPhysical=physical(display.bounds),bounds=physical(region);
  assert.deepEqual(size,{width:displayPhysical.width,height:displayPhysical.height});const crop={x:bounds.x-displayPhysical.x,y:bounds.y-displayPhysical.y,width:bounds.width,height:bounds.height};
  assert.ok(crop.x>=0&&crop.y>=0&&crop.width>0&&crop.height>0&&crop.x+crop.width<=size.width&&crop.y+crop.height<=size.height);
  const image=nativeImage.createFromBuffer(source).crop(crop),bytes=image.toPNG({scaleFactor:1});assert.equal(bytes.readUInt32BE(16),crop.width);assert.equal(bytes.readUInt32BE(20),crop.height);
  const row={name:'mouse-665-windows-colors-'+name+'.png',size:bytes.length,sha256:hash(bytes),source:'Windows desktopCapturer screen crop',backend:frame.backend,pid:process.pid,at:inspect().at,bounds:region,physicalBounds:bounds,
   display:{id:display.id,bounds:display.bounds,scaleFactor:display.scaleFactor,physicalBounds:displayPhysical},sourcePixelSize:size,sourceSha256:hash(source),cropPixels:crop,width:crop.width,height:crop.height};
  await fs.writeFile(path.join(output,row.name),bytes);report.captures.push(row);await save();return{row,image};
 };
 const observe=async()=>({native:inspect(),settings:await snapshot(),grid:await grid(),at:Date.now()});
 try{
  await close();const display=screen.getDisplayMatching(win.getBounds()),work=display.workArea;assert.ok(work.width>=1072&&work.height>=600,'External sampler fixture requires an actual supported display size');
  win.setBounds({x:work.x,y:work.y,width:work.width-272,height:Math.min(760,work.height)});win.focus();await stable();
  fixture=new BrowserWindow({show:false,x:work.x+work.width-256,y:work.y+32,width:256,height:256,frame:false,resizable:false,alwaysOnTop:true,skipTaskbar:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  const fixtureHTML='<!doctype html><meta charset="utf-8"><style>html,body{margin:0;width:100%;height:100%;background:#397AC5;overflow:hidden}button{position:fixed;inset:0;border:0;padding:0;background:#397AC5;color:#397AC5}</style><button type="button" id="external" aria-label="Owned external color fixture"></button><script>globalThis.colorFixtureClicks=[];document.querySelector("button").addEventListener("click",event=>colorFixtureClicks.push({trusted:event.isTrusted,at:Date.now()}));</script>';
  await fixture.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(fixtureHTML));fixture.showInactive();win.focus();await until(()=>fixture.isVisible()&&win.isFocused(),'owned external fixture visible without stealing focus');
  const externalBounds=fixture.getContentBounds(),externalPhysical=physical(externalBounds),dipPoint={x:externalBounds.x+32,y:externalBounds.y+32},point=screen.dipToScreenPoint(dipPoint);
  report.fixture={pid:process.pid,webContentsId:fixture.webContents.id,windowHandle:fixture.getNativeWindowHandle().readBigUInt64LE().toString(),bounds:externalBounds,physicalBounds:externalPhysical,point,dipPoint,color:'#397AC5',url:fixture.webContents.getURL(),sandbox:true};
  assert.ok(disjoint(inspect().ownerBounds,externalPhysical));assert.ok(contains(externalPhysical,point));
  const model=await js('({active:MouseTest.model.active,slots:MouseTest.model.slots})');restorePage=pages.find(page=>page.id===model.slots[model.active]);assert.ok(restorePage,'Post-cancel native input preserves the active pane');
  report.releaseControl=await restorePage.view.webContents.executeJavaScript(`(()=>{const button=document.createElement('button');button.type='button';button.id='mouse664-color-restore';button.textContent='Owned input after sampler';Object.assign(button.style,{position:'fixed',left:'24px',top:'24px',width:'180px',height:'40px',zIndex:'2147483647'});globalThis.__mouse664ColorRestore=[];button.addEventListener('click',event=>__mouse664ColorRestore.push({trusted:event.isTrusted,at:Date.now()}));document.body.append(button);return{id:button.id,type:button.type,formAssociated:button.form!==null}})()`);
  assert.deepEqual(report.releaseControl,{id:'mouse664-color-restore',type:'button',formAssociated:false});
  for(const theme of ['dark','light']){
   current={theme,passed:false};report.themes.push(current);await close();await js('MouseTest.setTheme('+JSON.stringify(theme)+',{preserveGlass:true})');await stable();
   await click('#settings-button');await until(async()=>(await snapshot()).open,'Settings opened');await click('[data-settings-page="surfaces"]');await click('[data-surface="top"][data-surface-mode="solid"]');
   const pickSelector='[data-surface="top"][data-surface-pick="color"]';await js('document.querySelector('+JSON.stringify(pickSelector)+').scrollIntoView({block:"nearest"});true');
   current.baseline=await observe();assert.equal(current.baseline.native.active,false);assert.equal(current.baseline.settings.theme,theme);assert.equal(current.baseline.settings.open,true);assert.equal(current.baseline.settings.picking,false);
   const reference=await capture(theme+'-external-baseline',externalBounds);current.externalBaseline=reference.row;
   const offset={x:point.x-externalPhysical.x,y:point.y-externalPhysical.y},pixel=reference.image.crop({x:offset.x,y:offset.y,width:1,height:1}).toBitmap();assert.deepEqual([...pixel.subarray(0,3)],[197,122,57]);current.expectedHex='#397AC5';
   for(const disposition of ['selected','cancelled']){
    const row=current[disposition]={baseline:await observe(),passed:false};assert.equal(row.baseline.native.active,false);row.open=await click(pickSelector);
    row.shown=await until(()=>{const value=inspect();row.lastObserved=value;return activeState(value,row.baseline.native)?value:null;},'native fullscreen picker shown');
    row.pointer={source:'User32',point,dipPoint,at:inspect().at,result:input.testPointer(dipPoint.x,dipPoint.y)};assert.equal(row.pointer.result.postAccess,true);assert.equal(row.pointer.result.warpResult,0);
    await until(()=>{const value=inspect();row.lastObserved=value;return activeState(value,row.baseline.native,point)?value:null;},'native picker observes external physical point');
    row.image=(await capture(theme+'-'+(disposition==='selected'?'select':'cancel'),externalBounds)).row;row.before=await observe();assert.ok(activeState(row.before.native,row.baseline.native,point));
    assert.equal(row.before.native.sampleHex,current.expectedHex);assert.ok(contains(externalPhysical,{x:row.before.native.loupeBounds.x,y:row.before.native.loupeBounds.y})&&contains(externalPhysical,{x:row.before.native.loupeBounds.x+row.before.native.loupeBounds.width-1,y:row.before.native.loupeBounds.y+row.before.native.loupeBounds.height-1}));
    pendingSettings(row.baseline.settings,row.before.settings,disposition==='selected');preserve(row.baseline.grid,row.before.grid);await save();
    row.input=postPickerInput({inspect,input,baseline:row.baseline.native,before:row.before.native,disposition,point,dipPoint});assert.equal(row.input.posted,true);
    row.after=await until(async()=>{const value=await observe();row.lastObserved=value;return finishedState(value.native,row.before.native,disposition,row.input.at)&&value.settings.picking===false?value:null;},'native '+disposition+' callback, popup and capture release');
    preserve(row.baseline.grid,row.after.grid);restoredSettings(row.baseline.settings,row.after.settings,theme,disposition==='selected'?current.expectedHex:null);
    row.externalClicks=await fixture.webContents.executeJavaScript('colorFixtureClicks');assert.deepEqual(row.externalClicks,[],'The sampled external window never receives the selection click');row.passed=true;await save();
   }
   current.restoredImage=(await capture(theme+'-restored',win.getContentBounds())).row;
   await close();
   // The dialog closes before asynchronous native layout lowers the shell.
   // Wait for the page to own input before posting the single control click.
   await until(()=>{
    const children=win.contentView.children,shell=children.indexOf(win.mouseShellView);
    return !ctx.settingsOverlay.opened&&shell>=0&&children.indexOf(restorePage.clipView||restorePage.view)>shell;
   },'native page above closed Settings');
   const release=current.release={before:await observe(),pageId:restorePage.id};await restorePage.view.webContents.executeJavaScript('__mouse664ColorRestore.length=0;true');
   const hit=await restorePage.view.webContents.executeJavaScript('('+require('./mouse-smoke-hit-target.cjs').nativeHitTarget.toString()+')(document.querySelector("#mouse664-color-restore"))');assert.equal(hit.ready,true);
   const bounds=restorePage.view.getBounds(),parent=restorePage.clipView?.getBounds()||{x:0,y:0},content=win.getContentBounds(),zoom=restorePage.view.webContents.getZoomFactor(),target={x:content.x+bounds.x+parent.x+hit.x*zoom,y:content.y+bounds.y+parent.y+hit.y*zoom};
   release.input={source:'User32',coordinateSpace:'electron-screen-dip',point:target,physicalPoint:screen.dipToScreenPoint({x:Math.round(target.x),y:Math.round(target.y)}),at:Date.now(),posted:input.testClick(target.x,target.y)};assert.equal(release.input.posted,true);
   release.events=await until(()=>restorePage.view.webContents.executeJavaScript('__mouse664ColorRestore').then(rows=>rows.length?rows:null),'real webpage input after cancellation');assert.equal(release.events.length,1);assert.equal(release.events[0].trusted,true);
   release.after=await observe();preserve(release.before.grid,release.after.grid);assert.deepEqual(release.after.settings,release.before.settings);assert.equal(release.after.native.active,false);assert.equal(release.after.native.popupExists,false);assert.equal(release.after.native.captureWindow,'0');current.passed=true;await save();
  }
 }catch(error){
  report.failure={name:error.name,message:error.message,stack:error.stack};
  try{report.failure.beforeCleanup=await observe();}catch(observation){report.failure.observationError=observation.message;}
  if(fixture&&!fixture.isDestroyed())try{report.failure.image=(await capture('failure-'+(current?.theme||'setup'),fixture.getContentBounds())).row;}catch(imageError){report.failure.imageError=imageError.message;}
  if(current)current.failure=report.failure;await save();throw error;
 }finally{
  // Diagnostic state above precedes cleanup. Cleanup cannot be the tested ESC
  // and cannot change a failed report to passed.
  try{
   if(inspect().active)native.cancelColorSampler(owner);
   if(fixture&&!fixture.isDestroyed())fixture.destroy();
   if(restorePage&&!restorePage.view.webContents.isDestroyed())await restorePage.view.webContents.executeJavaScript('document.querySelector("#mouse664-color-restore")?.remove();delete globalThis.__mouse664ColorRestore;true');
   await close();win.setBounds(initial.bounds);await js(`(()=>{MouseTest.model.appearance=MouseAppearance.normalize(${JSON.stringify(initial.model.appearance)});MouseTest.setAppearance(MouseTest.model.appearance);return MouseTest.setTheme(${JSON.stringify(initial.model.theme)},{preserveGlass:true})})()`);
   if(initial.settings.open){await click('#settings-button');if(initial.settings.page)await click('[data-settings-page='+JSON.stringify(initial.settings.page)+']');await js('document.querySelector("#settings-dialog .settings-main").scrollTop='+initial.settings.scrollTop+';true');}
   report.restored={bounds:win.getBounds(),model:await js('({theme:MouseTest.model.theme,appearance:MouseTest.model.appearance})')};assert.deepEqual(report.restored,{bounds:initial.bounds,model:initial.model});
  }catch(error){report.cleanupFailure={name:error.name,message:error.message};if(!report.failure)throw error;}
  finally{await save();}
 }
 report.passed=true;await save();return report;
};
module.exports.fixtures={FILES,configValid,activeState,postPickerInput,finishedState,pendingSettings,restoredSettings,contains,disjoint};
