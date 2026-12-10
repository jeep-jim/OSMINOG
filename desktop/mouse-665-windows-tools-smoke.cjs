'use strict';
// Additional installed-Windows65 scenarios, isolated from the retained notebook
// ledgers. Input is actual User32; generated data stays in the owned CI profile.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function controls64({app,win,browser,extensions,globalCapture,config}){
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'win32');assert.equal(app.getVersion(),'6.0.65');assert.equal(app.isPackaged,true);
 assert.equal(path.resolve(app.getPath('userData')),path.resolve(process.env.MOUSE_TEST_PROFILE));assert.ok(process.argv.includes('--mouse-windows-smoke'));
 const native=require('./mouse-664-windows-input.cjs').createWindowsInput64(),{clipboard,dialog}=require('electron');
 const facts={platform:process.platform,arch:process.arch,schema:1,version:app.getVersion(),pid:process.pid,fixtureOnly:true,actualInstalled:true,physicalUserDeviceVerified:false,
  source:config.source,execution:config.execution,package:config.package,nativeInputs:[],keys:[],screenshots:[],passed:false};
 const save=()=>fs.writeFile(path.join(config.output,'tools64-controls.json'),JSON.stringify(facts)+'\n');
 const js=source=>win.webContents.executeJavaScript(source),until=async(check,label,ms=15000)=>{const end=Date.now()+ms;do{const value=await check();if(value)return value;await sleep(35);}while(Date.now()<end);throw Error('Tools64 timeout: '+label);};
 const inputProbe=require('./mouse-633-smoke-helpers.cjs').installInputProbe;
 const pageJS=(record,source)=>record.page.view.webContents.executeJavaScript(source);
 const click=async(selector,record)=>{
  if(!record){
   await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"nearest",inline:"nearest"});true');
   const helper=require('./mouse-645-account-smoke.cjs');
   return helper.postNativeClick({selector,win,nativeInput:native,js,until,ledger:facts.nativeInputs,settlePresentation:()=>helper.nativeClickPresentation({selector,win,browser,js})});
  }
  const page=record.page,wc=page.view.webContents;assert.equal(browser.tabs.get(record.id),page);assert.equal(wc.isDestroyed(),false);
  const execute=source=>pageJS(record,source);
  await execute('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"nearest",inline:"nearest"});true');
  const hit=await execute('('+require('./mouse-smoke-hit-target.cjs').nativeHitTarget.toString()+')(document.querySelector('+JSON.stringify(selector)+'))');assert.equal(hit.ready,true);
  const content=win.getContentBounds(),view=page.view.getBounds(),parent=page.clipView?.getBounds()||{x:0,y:0},zoom=wc.getZoomFactor();
  const point={x:content.x+view.x+parent.x+hit.x*zoom,y:content.y+view.y+parent.y+hit.y*zoom};
  assert.ok(point.x>=content.x&&point.y>=content.y&&point.x<content.x+content.width&&point.y<content.y+content.height);
  await execute('('+inputProbe.toString()+')();__mouse633Input.begin('+JSON.stringify(selector)+');');win.focus();wc.focus();
  const pointer=native.testPointer(point.x,point.y);assert.equal(pointer.postAccess,true);assert.equal(pointer.warpResult,0);const posted=native.testClick(point.x,point.y);assert.equal(posted,true);
  const events=await until(async()=>{const rows=await execute('__mouse633Input.read()');return rows.some(e=>e.type==='click'&&e.trusted&&e.matches)?rows:null;},'guest native click '+selector);
  const row={selector,pid:process.pid,source:'User32',webContentsId:wc.id,point,posted,events};facts.nativeInputs.push(row);return row;
 };
 const key=async(name,selector)=>{
  await js('__mouse633Input.begin('+JSON.stringify(selector)+');');assert.equal(win.isFocused(),true);assert.equal(win.webContents.isFocused(),true);
  const nativeEvents=[],observe=(_event,input)=>nativeEvents.push({type:input.type,key:input.key,code:input.code,meta:input.meta,control:input.control,alt:input.alt,shift:input.shift});win.webContents.on('before-input-event',observe);
  try{
   const posted=native.testKey(name);assert.equal(posted,true);
   const observed=await until(async()=>{const events=await js('__mouse633Input.read()');
    if(name==='SELECT_ALL'){
     const selection=await js(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});return{focused:document.activeElement===e,start:e.selectionStart,end:e.selectionEnd,length:e.value.length}})()`);
     return nativeEvents.some(e=>e.type==='keyDown'&&(e.code==='KeyA'||e.key==='a'||e.key==='A')&&e.control&&!e.meta&&!e.alt&&!e.shift)&&selection.focused&&selection.start===0&&selection.end===selection.length?{events,selection}:null;
    }
    return events.some(row=>row.trusted&&row.matches&&row.type===(name==='PASTE'?'input':'keydown'))?{events}:null;
   },'native key '+name);
   const row={selector,name,pid:process.pid,source:'User32',posted,nativeEvents,...observed};facts.keys.push(row);return row;
  }finally{win.webContents.removeListener('before-input-event',observe);}
 };
 const paste=async(selector,text)=>{
  await click(selector);await key('SELECT_ALL',selector);await clipboard.writeText(text);const row=await key('PASTE',selector);
  await until(()=>js('document.querySelector('+JSON.stringify(selector)+').value==='+JSON.stringify(text)),'actual pasted value');row.textSha256=sha(Buffer.from(text));row.bytes=Buffer.byteLength(text);return row;
 };
 const capture=async(name,options={})=>{
  if(options.extensionAttempt===true){assert.deepEqual(options,{extensionAttempt:true});assert.match(name,/^mouse-664-extensions-(dark|light|pinned)-attempt-(0[1-9]|1[0-9]|20)\.png$/);}
  else assert.deepEqual(options,{});if(!name.endsWith('.png'))name+='.png';assert.match(name,/^[a-z0-9-]+\.png$/);
  const contentBounds=win.getContentBounds(),shellZoom=win.webContents.getZoomFactor(),{captureOwnClient}=require('./mouse-665-windows-window-capture.cjs');
  const shot=await captureOwnClient(win,globalCapture);
  const bytes=shot.png;assert.deepEqual(win.getContentBounds(),contentBounds);assert.equal(win.webContents.getZoomFactor(),shellZoom);
  await fs.writeFile(path.join(config.output,name),bytes,{flag:'wx'});
  const row={name,size:bytes.length,sha256:sha(bytes),width:shot.width,height:shot.height,source:shot.source,pid:process.pid,hwnd:shot.window.hwnd,permissionRequested:false,
   bounds:{...contentBounds},contentBounds,shellZoom,nativeCapture:shot.window};
  if(options.extensionAttempt!==true)facts.screenshots.push(row);await save();return row;
 };
 const chooseTheme=async theme=>{await js('MouseTest.setTheme('+JSON.stringify(theme)+').then(()=>true)');await until(()=>js('MouseTest.model.theme==='+JSON.stringify(theme)),'fixture theme');};
 const fixture={js,until,pageJS,colorSample:{pageId:config.pageId,selector:'#mouse664-color-sample'}};
 try{
  await js('('+inputProbe.toString()+')()');
  const sample=browser.tabs.get(config.pageId);assert.ok(sample);assert.match(sample.view.webContents.getURL(),/^http:\/\/127\.0\.0\.1:\d+\//);
  // Reserve the top of this loopback page for both fixed ink probes. At 8% pane width
  // the heading wraps through the paper pixel (40, 180) without that space.
  const paperClear=await sample.view.webContents.executeJavaScript(`(()=>{document.body.style.cssText='margin:0;padding:220px 0 0;box-sizing:border-box;background:#edf1f7;min-height:240vh';const node=document.createElement('div');node.id='mouse664-color-sample';Object.assign(node.style,{position:'fixed',top:'24px',left:'24px',width:'128px',height:'128px',background:'#397ac5',zIndex:'2147483647',pointerEvents:'none'});document.body.append(node);return document.querySelector('h1').getBoundingClientRect().top>=220})()`);
  assert.equal(paperClear,true,'Owned page heading overlaps the avatar paper sample');
  await require('./mouse-665-windows-avatar-overlay-smoke.cjs')({app,win,browser,native,js,until,click,capture,facts,fixture,save});
  await require('./mouse-665-windows-appearance-smoke.cjs')({app,win,browser,native,js,until,click,key,paste,capture,clipboard,facts,report:facts,output:config.output,fixture,sample:fixture.colorSample,chooseTheme,save});
  await sample.view.webContents.executeJavaScript('document.querySelector("#mouse664-color-sample")?.remove();true');
  await require('./mouse-665-windows-extensions-smoke.cjs')({app,win,browser,extensions,dialog,fixture,click,capture,facts,save,directory:config.output});
  facts.passed=true;await save();return facts;
 }catch(error){facts.failure={name:error.name,message:error.message,stack:error.stack};await save();throw error;}
};

async function run(ctx){
 const {app,win,browser,store,desktopService,profileContext,chromeMaterial}=ctx;
 assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(process.env.CI,'true');assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.65');assert.ok(process.argv.includes('--mouse-windows-smoke'));
 const config=JSON.parse(await fs.readFile(process.env.MOUSE_664_WINDOWS_CONFIG,'utf8')),mode=process.argv.includes('--mouse-windows-tools-read')?'read':'write';
 assert.equal(config.schema,1);assert.equal(config.version,'6.0.65');assert.equal(config.fixtureOnly,true);assert.equal(path.resolve(config.profile),path.resolve(app.getPath('userData')));
 assert.deepEqual(config.execution,{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT});
 const raw=require('original-fs'),profile=await fs.realpath(config.profile);
 const report={schema:1,version:app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,mode,fixtureOnly:true,actualInstalled:true,physicalUserDeviceVerified:false,passed:false,
  source:config.source,execution:config.execution,package:config.package,fixtureId:config.fixtureId,profile,appPath:app.getAppPath(),executable:process.execPath,
  installed:{executableSha256:sha(await fs.readFile(process.execPath)),asarSha256:sha(raw.readFileSync(path.join(process.resourcesPath,'app.asar'))),nativeAddonSha256:sha(raw.readFileSync(path.join(process.resourcesPath,'app.asar.unpacked/mouse-platform.node')))}};
 const save=()=>fs.writeFile(path.join(config.output,'tools-'+mode+'.json'),JSON.stringify(report,null,2)+'\n');
 const js=source=>win.webContents.executeJavaScript(source),until=async(fn,label)=>{const end=Date.now()+15000;do{const value=await fn();if(value)return value;await sleep(35);}while(Date.now()<end);throw Error('Windows65 tools timeout: '+label);};
 try{
  const {screen}=require('electron'),work=screen.getPrimaryDisplay().workArea;assert.ok(work.width>=1072&&work.height>=600,'Actual display must fit the main and external native color fixture');
  win.setBounds({x:work.x,y:work.y,width:Math.min(1280,work.width),height:Math.min(900,work.height)});win.show();win.focus();win.webContents.focus();await until(()=>win.isFocused()&&win.webContents.isFocused(),'installed own foreground');
  await until(()=>js('document.documentElement.dataset.mouseReady==="true"&&!!globalThis.MouseTest'),'normal tools shell');
  await until(()=>config.pageIds.every(id=>{const page=browser.tabs.get(id);return page&&page.view.getVisible()&&!page.view.webContents.isDestroyed()&&/^http:\/\/127\.0\.0\.1:\d+\//.test(page.view.webContents.getURL());}),'two live owned pages');
  if(mode==='write'){
   await controls64({...ctx,config});
   report.checks={};
   const accentInput=require('./mouse-664-windows-input.cjs').createWindowsInput64(),clickHelper=require('./mouse-645-account-smoke.cjs');
   const accentClick=async(selector,ledger)=>{
    await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"nearest",inline:"nearest"});true');
    return clickHelper.postNativeClick({selector,win,nativeInput:accentInput,js,until,ledger,settlePresentation:()=>clickHelper.nativeClickPresentation({selector,win,browser,js})});
   };
   await require('./mouse-665-windows-site-accent-smoke.cjs')({mode,win,browser,js,click:accentClick,until,nativeInput:accentInput,globalCapture:ctx.globalCapture,output:config.output,config,report,persist:save,
    flush:async()=>{await browser.save();await browser.saveQueue;await desktopService.flush();await store.queue;}});
   const before=chromeMaterial.state(),native=require('./mouse-platform.node');report.material={before,cases:[],passed:false};
   try{for(const theme of ['dark','light'])for(const requested of [{top:true,bottom:true},{top:false,bottom:false}]){
    const state=chromeMaterial.set(theme,requested),observed=native.windowMaterialState(win.getNativeWindowHandle());assert.deepEqual(state.native,observed);assert.equal(state.native.pid,process.pid);
    const active=requested.top&&observed.backdropSupported&&observed.backdropHresult===0&&observed.compositionHresult===0&&observed.compositionEnabled&&observed.backdropType===3&&!state.reducedTransparency&&!state.highContrast;
    assert.deepEqual(state.effective,{top:!!active,bottom:!!active});assert.equal(state.material,active?'acrylic':null);report.material.cases.push({theme,requested,state,observed});
   }}finally{const restored=chromeMaterial.set(before.theme,before.requested);report.material.after=restored;assert.deepEqual(restored,before);}
   report.material.passed=true;
   await require('./mouse-665-windows-color-smoke.cjs')({...ctx,config,nativeInput:require('./mouse-664-windows-input.cjs').createWindowsInput64()});
  }
  report.security=await require('./mouse-665-windows-security-smoke.cjs')({...ctx,config,mode});
  if(mode==='read'){
   const prior=JSON.parse(await fs.readFile(path.join(config.output,'tools-write.json'),'utf8'));assert.equal(prior.passed,true);assert.notEqual(prior.pid,process.pid);assert.deepEqual(prior.installed,report.installed);
   report.restart={writePid:prior.pid,separateProcess:true,cipherUnchanged:report.security.denialsReadback.cipherUnchanged,vaultUnchanged:report.security.denialsReadback.vaultUnchanged};
  }
  await browser.save();await browser.saveQueue;await desktopService.flush();await store.queue;report.passed=true;await save();console.log('MOUSE_665_WINDOWS_TOOLS_'+mode.toUpperCase()+'_PASS');require('./mouse-smoke-exit.cjs')({app,win})(0);
 }catch(error){report.failure={name:error.name,message:error.message,stack:error.stack};await save();console.error('MOUSE_665_WINDOWS_TOOLS_FAILED',error);require('./mouse-smoke-exit.cjs')({app,win})(1);}
}
module.exports={run};
