'use strict';
// Installed Windows acceptance: actual Explorer File drops reach the shipped
// shell/guest handlers. Fixtures and the two delayed-read barriers are explicit.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const {installDropProbe,readDocument,validDocument,driverCommand,createRendererDiagnostics,observeDocumentClose,readDocumentClose,documentCloseReady,readClassicSlot,isolateFinderFixtures}=require('./mouse-662-documents-smoke.cjs').fixtures;
const IMAGES=Object.freeze({'portrait.png':[1080,1920,1,180,320],'landscape.png':[1920,1080,1,480,270],'oriented.jpg':[1920,1080,6,180,320],'portrait.tiff':[1080,1920,1,180,320],'portrait.heic':[1080,1920,1,180,320]});
const DROPS=Object.freeze([['pdf','Mouse625-original.pdf','guest'],['docx','Mouse625-original.docx','shell'],['xlsx','Mouse625-original.xlsx','guest'],['image','portrait.png','shell'],['image','portrait.tiff','guest'],['image','portrait.heic','shell']]);
function configValid(config,runtime=process){
 assert.equal(runtime.platform,'win32');assert.equal(runtime.arch,'x64');assert.equal(runtime.env.CI,'true');assert.ok(runtime.argv.includes('--mouse-664-windows-documents-smoke'));
 assert.equal(config.schema,1);assert.equal(config.fixtureOnly,true);assert.equal(config.version,'6.0.64');
 for(const key of ['profile','output','driver','imageDirectory','powershell','executable','explorerExecutable'])assert.ok(path.win32.isAbsolute(config[key]),'Absolute owned '+key+' required');
 assert.equal(path.win32.normalize(config.profile).toLowerCase(),path.win32.normalize(runtime.env.MOUSE_TEST_PROFILE||'').toLowerCase());
 assert.equal(path.win32.basename(config.driver),'mouse664-windows-document-drop.ps1');assert.match(config.driverSha256,/^[a-f0-9]{64}$/);
 assert.equal(path.win32.basename(config.powershell).toLowerCase(),'powershell.exe');
 assert.equal(path.win32.basename(config.executable),'Mouse Browser.exe');assert.equal(path.win32.basename(config.explorerExecutable).toLowerCase(),'explorer.exe');
 for(const value of [config.source,config.execution]){assert.match(value?.sha||'',/^[a-f0-9]{40}$/);assert.match(value?.runId||'',/^[1-9]\d*$/);assert.match(value?.attempt||'',/^[1-9]\d*$/);}
 assert.deepEqual(config.execution,{sha:runtime.env.GITHUB_SHA,runId:runtime.env.GITHUB_RUN_ID,attempt:runtime.env.GITHUB_RUN_ATTEMPT});
 assert.equal(config.package?.name,'Mouse-Browser-6.0.64-Windows-x64.exe');assert.match(config.package.sha256,/^[a-f0-9]{64}$/);assert.ok(Number.isSafeInteger(config.package.size)&&config.package.size>0);
 const url=new URL(config.url);assert.equal(url.protocol,'http:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port&&!url.username&&!url.password);assert.ok(config.pageId);
 return config;
}
function nativeDropReady(driver,{pid,hwnd,executable,file,original,point}){
 const same=(a,b)=>path.win32.normalize(a).toLowerCase()===path.win32.normalize(b).toLowerCase();
 assert.equal(driver.ok,true);assert.equal(driver.fixtureOnly,true);assert.equal(driver.source,'Windows Explorer');assert.equal(driver.coordinateSpace,'physical-screen-pixels');
 assert.equal(driver.target?.pid,pid);assert.equal(driver.target.hwnd,hwnd);assert.ok(same(driver.target.executable,executable));assert.equal(driver.target.x,point.x);assert.equal(driver.target.y,point.y);
 assert.ok(same(driver.file?.path,file));assert.equal(driver.file.name,path.win32.basename(file));assert.equal(driver.file.size,original.size);assert.equal(driver.file.sha256,original.sha256);assert.equal(driver.file.folderItems,1);
 const explorer=driver.explorer,input=driver.input;assert.ok(Number.isSafeInteger(explorer?.pid)&&explorer.pid>0&&explorer.pid!==pid);assert.ok(Number.isSafeInteger(explorer.hwnd)&&explorer.hwnd>0&&explorer.hwnd!==hwnd);
 assert.equal(path.win32.basename(explorer.executable).toLowerCase(),'explorer.exe');assert.equal(explorer.newWindow,true);assert.equal(explorer.selectedCount,1);assert.ok(same(explorer.selectedPath,file));
 assert.equal(explorer.item?.processId,explorer.pid);assert.equal(explorer.item.offscreen,false);assert.equal(explorer.item.enabled,true);
 assert.equal(input?.backend,'User32');assert.equal(input.gesture,'one Explorer OLE drag');assert.equal(input.mouseDowns,1);assert.equal(input.mouseUps,1);assert.equal(input.pointerMoves,33);assert.equal(input.posted,2);assert.equal(input.mouseReleased,true);
 assert.equal(input.targetBefore,hwnd);assert.equal(input.targetBeforeRelease,hwnd);assert.deepEqual(input.to,point);assert.deepEqual(input.pointer,point);assert.equal(input.path.length,32);assert.deepEqual(input.path.at(-1),point);
 assert.ok(Number.isSafeInteger(driver.deadlineUnixMs)&&driver.deadlineUnixMs-driver.startedAt<=30000&&driver.finishedAt<=driver.deadlineUnixMs);assert.ok(input.beforeInputRemaining>6000&&input.beforeInputRemaining<=30000);
 assert.equal(driver.ownedExplorerClosed,true);assert.equal(driver.originalUnchanged,true);assert.equal(driver.emergencyRelease,undefined);assert.equal(driver.error,undefined);assert.equal(driver.cleanupError,undefined);
 return true;
}
async function run({app,win,browser,desktopService,documentService,privateMode}){
 const config=configValid(JSON.parse(await fs.readFile(process.env.MOUSE_664_WINDOWS_CONFIG,'utf8')));
 assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.64');assert.equal(path.resolve(app.getPath('userData')).toLowerCase(),path.resolve(config.profile).toLowerCase());assert.equal(!!privateMode?.current,false);
 assert.equal(hash(await fs.readFile(config.driver)),config.driverSha256);
 const report={schema:1,version:app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,profile:config.profile,packaged:true,fixtureOnly:true,actualInstalled:true,physicalUserDeviceVerified:false,source:config.source,execution:config.execution,package:config.package,
  installed:{executableSha256:hash(await fs.readFile(process.execPath)),asarSha256:hash(require('original-fs').readFileSync(path.join(process.resourcesPath,'app.asar'))),nativeAddonSha256:hash(require('original-fs').readFileSync(path.join(process.resourcesPath,'app.asar.unpacked/mouse-platform.node')))},driverSha256:config.driverSha256,inputs:[],imageCodecs:[],drops:[],cancellations:[],nativeInputs:[],screenshots:[],passed:false};
 const output=path.join(config.output,'documents-native.json'),persist=()=>fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
 let phase={stage:'installed-shell'},guest=null,restoredSelection=null;
 const renderer=createRendererDiagnostics({phase:()=>phase}),mark=(stage,details={})=>{phase={...phase,...details,stage};report.stage=phase;};
 const js=(source,label='shell-evaluation')=>renderer.evaluate(win.webContents,source,label,'shell'),guestJS=(source,label='guest-evaluation')=>renderer.evaluate(guest.view.webContents,source,label,'guest');
 const until=async(check,label,timeout=18000)=>{const end=Date.now()+timeout;do{const value=await check();if(value)return value;await new Promise(resolve=>setTimeout(resolve,40));}while(Date.now()<end);throw Error('Windows64 documents timeout: '+label);};
 const focus=async()=>{if(win.isMinimized())win.restore();win.show();win.focus();win.webContents.focus();await until(()=>win.isVisible()&&win.isFocused()&&win.webContents.isFocused(),'owned Mouse foreground');};
 const {screen,nativeImage}=require('electron'),nativeInput=require('./mouse-windows-input.cjs').createWindowsInput();
 const click=selector=>require('./mouse-645-account-smoke.cjs').postNativeClick({selector,win,nativeInput,js,until,ledger:report.nativeInputs,settlePresentation:()=>require('./mouse-645-account-smoke.cjs').nativeClickPresentation({selector,win,browser,js})});
 const capture=async name=>{const png=(await win.webContents.capturePage()).toPNG(),size=nativeImage.createFromBuffer(png).getSize();assert.ok(png.length>10000&&size.width>=800&&size.height>=600);await fs.writeFile(path.join(config.output,name),png);report.screenshots.push({name,size:png.length,sha256:hash(png),...size,source:'installed owned WebContents.capturePage',webContentsId:win.webContents.id,contentBounds:win.getContentBounds(),shellZoom:win.webContents.getZoomFactor()});};
 try{
  await until(()=>js('document.documentElement.dataset.mouseReady==="true"&&!!globalThis.MouseTest'),'installed shell');
  const work=screen.getDisplayMatching(win.getBounds()).workArea;assert.ok(work.width>=1072&&work.height>=700,'Actual work area must fit Mouse and the owned Explorer drag');
  win.setBounds({x:work.x,y:work.y,width:Math.min(1280,work.width),height:Math.min(900,work.height)});await focus();report.window={bounds:win.getBounds(),contentBounds:win.getContentBounds(),workArea:work};
  await js('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')()');await js('('+installDropProbe.toString()+')()');
  mark('create-fixtures');const directory=await fs.realpath(await fs.mkdtemp(path.join(config.profile,'DropFiles-'))),fixtures=await require('./mouse-document-fixtures.cjs').createFixtures(directory);
  const manifest=JSON.parse(await fs.readFile(path.join(config.imageDirectory,'documents-manifest.json'),'utf8'));assert.equal(manifest.schema,1);assert.equal(manifest.fixtureOnly,true);assert.deepEqual(Object.keys(manifest.files),Object.keys(IMAGES));
  report.imageFixtureManifest=manifest;const imageOriginals=new Map();
  for(const name of Object.keys(IMAGES)){const source=path.join(config.imageDirectory,name),stat=await fs.lstat(source),raw=await fs.readFile(source),proof=manifest.files[name];assert.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1);assert.equal(raw.length,proof.size);assert.equal(hash(raw),proof.sha256);const file=path.join(directory,name);await fs.writeFile(file,raw,{flag:'wx'});imageOriginals.set(name,file);}
  const isolated=await isolateFinderFixtures(directory,[...Object.values(fixtures.paths),...imageOriginals.values()]);report.fixtureIsolation=isolated.receipt;
  for(const [kind,file]of Object.entries(fixtures.paths))fixtures.paths[kind]=isolated.paths.get(file);
  const imagePaths=new Map([...imageOriginals].map(([name,file])=>[name,isolated.paths.get(file)])),original=new Map();
  for(const file of isolated.paths.values()){const bytes=await fs.readFile(file),name='documents-fixture-'+path.basename(file),proof={name,size:bytes.length,sha256:hash(bytes)};await fs.writeFile(path.join(config.output,name),bytes);report.inputs.push(proof);original.set(file,proof);}
  mark('image-codecs');const decodeImage=require('./mouse-windows-image-codec.cjs').decodeImage;
  for(const [input,expected]of Object.entries(IMAGES)){
   const decoded=await decodeImage(await fs.readFile(imagePaths.get(input)),{maxWidth:480,maxHeight:320}),[sourceWidth,sourceHeight,orientation,width,height]=expected;
   assert.ok(Buffer.isBuffer(decoded.png));assert.deepEqual(nativeImage.createFromBuffer(decoded.png).getSize(),{width,height});assert.deepEqual([decoded.sourceWidth,decoded.sourceHeight,decoded.orientation,decoded.width,decoded.height],expected);
   const name='documents-thumbnail-'+input+'.png';await fs.writeFile(path.join(config.output,name),decoded.png);report.imageCodecs.push({input,sourceWidth,sourceHeight,orientation,width,height,name,size:decoded.png.length,sha256:hash(decoded.png),decoder:decoded.decoder||'Windows Imaging Component'});
  }
  await assert.rejects(()=>decodeImage(Buffer.from('not an image')),/image|decode|codec/i);await assert.rejects(()=>decodeImage([1]),/Buffer/);await assert.rejects(()=>decodeImage(new Uint8Array([1])),/Buffer/);await assert.rejects(()=>decodeImage(Buffer.from([1]),{maxWidth:20000}),/bounds|pixels/i);report.invalidImageInputsRejected=true;
  const baselineIds=[...browser.tabs.keys()].sort(),room=desktopService.bank.active,originalPages=new Map(browser.tabs);guest=browser.tabs.get(config.pageId);assert.ok(guest);
  const baseline=await js('({room:MouseTest.model.desktopId,tabs:MouseTest.model.state.tabs.map(t=>t.id).sort()})','baseline-renderer-tabs');report.baseline=baseline;
  const hwnd=Number(win.getNativeWindowHandle().readBigUInt64LE());assert.ok(Number.isSafeInteger(hwnd)&&hwnd>0);
  report.nativeOwner={hwnd,executable:process.execPath,shellWebContentsId:win.webContents.id,guestWebContentsId:guest.view.webContents.id};
  async function showGuest(){
   mark('show-guest');await focus();if(desktopService.bank.active!==room)await js('MouseTest.switchDesktop('+JSON.stringify(room)+').then(()=>true)');
   await js('MouseTest.showClassic('+JSON.stringify(config.pageId)+')');
   await until(async()=>{if(browser.panels.length!==1||browser.panels[0].id!==config.pageId||!guest.visible||!guest.view.getVisible()||guest.clipView?.getVisible()===false)return false;const dom=await js('('+readClassicSlot.toString()+')()');if(!dom)return false;
    const bounds=guest.view.getBounds(),parent=guest.clipView?.getBounds(),actual=parent?{...bounds,x:bounds.x+parent.x,y:bounds.y+parent.y}:bounds,viewport=await guestJS('({width:innerWidth,height:innerHeight,url:location.href,ready:document.readyState})');
    return ['x','y','width','height'].every(key=>actual[key]===dom[key])&&viewport.width===dom.width&&viewport.height===dom.height&&viewport.ready==='complete'&&viewport.url===config.url&&win.contentView.children.includes(guest.clipView||guest.view)&&(!guest.clipView||guest.clipView.children.includes(guest.view));
   },'the actual visible native guest');await guestJS('('+installDropProbe.toString()+')()');
  }
  async function drag(file,surface){
   mark('prepare-drop',{input:path.basename(file),surface});await showGuest();const wc=surface==='guest'?guest.view.webContents:win.webContents,before=await renderer.evaluate(wc,'__mouse662Drops.length','drop-probe-before',surface);
   const point=await js('(()=>{const r=document.querySelector('+JSON.stringify(surface==='guest'?'#stage .pane[data-pane=p0] .page-slot':'#tabstrip')+').getBoundingClientRect();return{x:r.x+r.width*.83,y:r.y+'+(surface==='guest'?'Math.min(120,r.height*.4)':'r.height/2')+'}})()'),bounds=win.getContentBounds(),zoom=win.webContents.getZoomFactor();
   const dip={x:Math.round(bounds.x+point.x*zoom),y:Math.round(bounds.y+point.y*zoom)},physical=screen.dipToScreenPoint(dip),startedAt=Date.now();
   const real=await fs.realpath(file);mark('explorer-drag');
   const driver=await driverCommand(config.powershell,['-NoLogo','-NoProfile','-NonInteractive','-STA','-File',config.driver,'-File',real,'-TargetPid',String(process.pid),'-TargetExecutable',process.execPath,'-TargetHwnd',String(hwnd),'-TargetX',String(physical.x),'-TargetY',String(physical.y),'-DeadlineUnixMs',String(startedAt+30000)],{onFailure:value=>{report.driverFailure=value;}});
   nativeDropReady(driver,{pid:process.pid,hwnd,executable:process.execPath,file:real,original:original.get(file),point:physical});
   mark('trusted-drop-readback');const event=await until(async()=>{const values=await renderer.evaluate(wc,'__mouse662Drops.slice('+before+')','drop-probe-after',surface);return values.find(value=>value.trusted&&value.files.length===1&&value.files[0].name===path.basename(file));},'a trusted Explorer File reaches the '+surface+' renderer');
   assert.equal(event.files[0].size,original.get(file).size);await focus();return{surface,startedAt,observedAt:Date.now(),driver,event,target:{shellPoint:point,dip,physical,contentBounds:bounds,shellZoom:zoom,webContentsId:wc.id}};
  }
  const filesByName=new Map([...original.keys()].map(file=>[path.basename(file),file]));
  for(const [kind,name,surface]of DROPS){
   const file=filesByName.get(name),dropped=await drag(file,surface);mark('opened-record');const record=await until(()=>[...documentService.records.values()].find(value=>value.name===name),'opaque opened record');assert.equal(record.originalHash,original.get(file).sha256);assert.equal(record.private,false);assert.equal(record.dirty,false);assert.equal(record.kind,kind);
   mark('viewer-readback');const readback=await until(async()=>{const value=await js('('+readDocument.toString()+')('+JSON.stringify(record.id)+')');report.lastDocumentReadback={input:name,kind,surface,id:record.id,readback:value};return validDocument(value,kind)?value:null;},'existing '+kind+' viewer contents');assert.equal(readback.name,name);assert.deepEqual([...browser.tabs.keys()].sort(),baselineIds);
   if(kind==='image'){assert.equal(readback.image.naturalWidth,1080);assert.equal(readback.image.naturalHeight,1920);assert.ok(Math.abs(readback.image.width*1920-readback.image.height*1080)<=1920);assert.equal(readback.image.fit,'true');assert.ok(readback.image.width<=readback.image.viewportWidth&&readback.image.height<=readback.image.viewportHeight);}
   report.drops.push({...dropped,id:record.id,kind,input:name,originalSha256:record.originalHash,readback});await capture('documents-'+name+'.png');
   if(name==='portrait.png'){
    await click('[data-image-original]');await until(()=>js('document.querySelector("[data-image-original]").getAttribute("aria-pressed")==="true"'),'native image 100%');const actual=await js('('+readDocument.toString()+')('+JSON.stringify(record.id)+')');assert.equal(actual.image.width,1080);assert.equal(actual.image.height,1920);
    await click('[data-image-fit]');await click('#temperature-button');await until(()=>js('document.querySelector("#temperature-panel").open'),'theme chooser');await click('[data-tone-theme="light"]');await until(()=>js('MouseTest.model.theme==="light"'),'light theme');await click('.document-heading');await until(()=>js('!document.querySelector("#temperature-panel").open'),'theme chooser dismissal');await capture('documents-image-light.png');
    const light=await js('('+readDocument.toString()+')('+JSON.stringify(record.id)+')');assert.ok(validDocument(light,'image'));report.imageViews={actual,light};
   }
   mark('ordinary-close');const selector='#stage .pane[data-pane=p0] [data-pane-action=remove]';await js('('+observeDocumentClose.toString()+')('+JSON.stringify(selector)+')');await click(selector);
   const closed=await until(async()=>{if(documentService.records.size!==0)return false;const value=await js('('+readDocumentClose.toString()+')()');return documentCloseReady(value,baseline)?value:null;},'ordinary document close and renderer grid completion');
   report.drops.at(-1).closeReadiness=closed;assert.deepEqual([...browser.tabs.keys()].sort(),baselineIds);assert.equal(hash(await fs.readFile(file)),original.get(file).sha256);await persist();
  }
  for(const reason of ['room','navigation']){
   mark('stale-drop',{reason});const file=fixtures.paths.private,selected=documentService.selectedFile.bind(documentService);let release,started;
   const gate=new Promise(resolve=>{release=resolve;}),reached=new Promise(resolve=>{started=resolve;});
   documentService.selectedFile=async(...args)=>{const value=await selected(...args);if(await fs.realpath(args[0])===await fs.realpath(file)){started();await gate;}return value;};restoredSelection=()=>{documentService.selectedFile=selected;release();};
   const dropped=await drag(file,'guest');let timer;try{await Promise.race([reached,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Delayed fixture read did not start')),5000);})]);}finally{clearTimeout(timer);}
   const from=desktopService.bank.active,epoch=guest.navigationEpoch||0;if(reason==='room'){await js('MouseTest.switchDesktop("",true).then(()=>true)');assert.notEqual(desktopService.bank.active,from);}else{guest.view.webContents.reload();await until(()=>guest.navigationEpoch>epoch,'real guest navigation epoch');}
   release();await documentService.queue;await until(()=>documentService.records.size===0,'stale drop has no document');assert.equal((await js('MouseNative.documents("state")')).documents.length,0);
   report.cancellations.push({reason,from,to:desktopService.bank.active,beforeNavigation:epoch,afterNavigation:guest.navigationEpoch||0,documents:0,fixtureReadBarrier:true,...dropped});restoredSelection();restoredSelection=null;
   if(reason==='navigation')await until(()=>guestJS('document.readyState==="complete"&&globalThis.mouse660Fixture===true'),'owned page after reload');await persist();
  }
  mark('original-files');report.originalAfter=[];for(const [file,proof]of original){const bytes=await fs.readFile(file),after={name:proof.name,size:bytes.length,sha256:hash(bytes)};assert.deepEqual(after,proof);report.originalAfter.push(after);}
  for(const [id,page]of originalPages){assert.equal(browser.tabs.get(id),page);assert.equal(page.view.webContents.isDestroyed(),false);}assert.deepEqual([...browser.tabs.keys()].sort(),baselineIds);
  report.originalFilesUnchanged=true;report.originalPagesPreserved=true;report.documentsClosed=documentService.records.size===0;report.passed=true;report.completedAt=new Date().toISOString();renderer.dispose();await persist();console.log('MOUSE_664_WINDOWS_DOCUMENTS_NATIVE_PASS');app.quit();
 }catch(error){
  report.error={name:error.name,message:error.message,stack:error.stack};report.rendererFailure=renderer.snapshot();
  try{report.failureReadback={stage:phase,records:[...documentService.records.values()].map(row=>({id:row.id,name:row.name,kind:row.kind})),window:win.getBounds()};await capture('documents-failure.png');}catch(diagnosticError){report.diagnosticError=String(diagnosticError.message);}
  await persist();console.error('MOUSE_664_WINDOWS_DOCUMENTS_NATIVE_FAIL',error.stack||error);app.exit(1);
 }finally{renderer.dispose();restoredSelection?.();}
}
module.exports={run,fixtures:{IMAGES,DROPS,configValid,nativeDropReady}};
