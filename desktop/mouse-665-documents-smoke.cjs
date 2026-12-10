'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),{execFile}=require('node:child_process'),{promisify}=require('node:util');
const execute=promisify(execFile),hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
async function isolateFinderFixtures(directory,files){
 const root=path.resolve(directory),directoryStat=await fs.lstat(root);
 assert.ok(path.isAbsolute(directory)&&directory===root&&path.basename(root).startsWith('DropFiles-')&&directoryStat.isDirectory()&&!directoryStat.isSymbolicLink(),'An owned DropFiles directory is required');
 assert.equal(await fs.realpath(root),root,'The fixture directory must not contain symlinks');
 assert.equal(files.length,9);assert.equal(new Set(files).size,9);assert.equal(new Set(files.map(file=>path.basename(file))).size,9);
 const absent=async file=>{try{await fs.lstat(file);return false;}catch(error){if(error.code==='ENOENT')return true;throw error;}},plans=[];
 // Preflight every original and destination before moving anything. Finder then
 // sees one real file, including when it hides the extensions of equal stems.
 for(const [index,file]of files.entries()){
  assert.ok(path.isAbsolute(file)&&file===path.resolve(file)&&path.dirname(file)===root,'Each original must be directly inside the owned directory');
  const stat=await fs.lstat(file);assert.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.size>0&&stat.size<=32*1024*1024,'A bounded regular original is required');assert.equal(stat.nlink,1);
  assert.equal(await fs.realpath(file),file,'A fixture original must not be a symlink');
  const folder=path.join(root,path.basename(root)+'-'+String(index+1).padStart(2,'0')),name=path.basename(file);
  assert.equal(await absent(folder),true,'A fixture destination must not already exist');
  plans.push({file,folder,name,to:path.join(folder,name),stat,sha256:hash(await fs.readFile(file))});
 }
 for(const plan of plans){await fs.mkdir(plan.folder,{mode:0o700});assert.deepEqual(await fs.readdir(plan.folder),[]);}
 const paths=new Map(),records=[];
 for(const plan of plans){
  assert.equal(await absent(plan.to),true);await fs.rename(plan.file,plan.to);
  const stat=await fs.lstat(plan.to);assert.ok(stat.isFile()&&!stat.isSymbolicLink());assert.equal(stat.dev,plan.stat.dev);assert.equal(stat.ino,plan.stat.ino);assert.equal(stat.nlink,1);assert.equal(stat.size,plan.stat.size);
  assert.equal(hash(await fs.readFile(plan.to)),plan.sha256);assert.equal(await fs.realpath(plan.to),plan.to);assert.equal(await absent(plan.file),true);assert.deepEqual(await fs.readdir(plan.folder),[plan.name]);
  paths.set(plan.file,plan.to);records.push({folder:path.basename(plan.folder),name:plan.name,size:stat.size,sha256:plan.sha256,sameFile:true,originalRemoved:true,entries:1});
 }
 return{paths,receipt:{method:'rename',files:records}};
}
async function driverCommand(driver,args,{run=execute,onFailure=()=>{},now=Date.now}={}){
 const timeout=35000,maxBuffer=1024*1024,limit=128*1024,started=now();let result;
 try{
  result=await run(driver,args,{timeout,maxBuffer});const value=JSON.parse(result.stdout);assert.equal(value.ok,true,result.stderr);return value;
 }catch(error){
  const output=(value,tail=false)=>{const bytes=Buffer.isBuffer(value)?value:Buffer.from(typeof value==='string'?value:'');return{text:(tail?bytes.subarray(Math.max(0,bytes.length-limit)):bytes.subarray(0,limit)).toString('utf8'),bytes:bytes.length,truncated:bytes.length>limit,retained:tail?'tail':'head'};};
  const stdout=output(error?.stdout??result?.stdout),stderr=output(error?.stderr??result?.stderr,true);let driverJSON=null;
  if(!stdout.truncated)try{driverJSON=JSON.parse(stdout.text);}catch{}
  const failure={args:[...args],code:typeof error?.code==='number'||typeof error?.code==='string'?error.code:null,signal:typeof error?.signal==='string'?error.signal:null,killed:error?.killed===true,
   timeoutMs:timeout,elapsedMs:Math.max(0,now()-started),timeoutReported:typeof error?.timedOut==='boolean'?error.timedOut:null,maxBuffer,outputLimitBytes:limit,stdout,stderr,driverJSON};
  try{onFailure(failure);}catch{}throw error;
 }
}
function createRendererDiagnostics({phase=()=>({}),now=Date.now}={}){
 const state={diagnosticOnly:true,last:null,failure:null,console:[],droppedConsole:0},listeners=new Map();let sequence=0;
 const text=(value,limit)=>{const bytes=Buffer.from(typeof value==='string'?value:String(value??''));return{text:bytes.subarray(0,limit).toString('utf8'),bytes:bytes.length,truncated:bytes.length>limit};};
 const errorInfo=error=>({name:text(error?.name,128).text,message:text(error?.message??error,8192).text,stack:text(error?.stack,16384).text});
 function observe(wc,surface){
  if(listeners.has(wc))return;
  const listener=details=>{try{const row={at:now(),surface,webContentsId:wc.id,phase:{...phase()},level:text(details.level,32).text,lineNumber:Number.isInteger(details.lineNumber)?details.lineNumber:null,message:text(details.message,8192),source:text(details.sourceId,2048)};
   if(state.console.length===32){state.console.shift();state.droppedConsole++;}state.console.push(row);
  }catch{}};
  wc.on('console-message',listener);listeners.set(wc,listener);
 }
 async function evaluate(wc,source,label,surface){
  observe(wc,surface);const record={sequence:++sequence,at:now(),surface,webContentsId:wc.id,label,phase:{...phase()},script:{...text(source,65536),sha256:hash(source)}};state.last=record;
  try{const result=await wc.executeJavaScript(source);record.completedAt=now();record.ok=true;return result;}
  catch(error){record.completedAt=now();record.ok=false;record.error=errorInfo(error);if(!state.failure)state.failure=record;throw error;}
 }
 return{evaluate,snapshot:()=>JSON.parse(JSON.stringify(state)),dispose:()=>{for(const [wc,listener]of listeners)wc.removeListener('console-message',listener);listeners.clear();}};
}
function readDocumentsForeground(){
 const value=globalThis.MouseDesktopSlide?.last,slide=value?Object.fromEntries(['strategy','phase','startedAt','selectedAt','layoutAt','presented','layoutCalls','totalDurationMs','error'].filter(key=>Object.hasOwn(value,key)).map(key=>[key,key==='error'?String(value[key]).slice(0,2048):value[key]])):null;
 return{visibility:document.visibilityState,hasFocus:document.hasFocus(),ready:document.documentElement.dataset.mouseReady,slide};
}
function readNativeDocumentsForeground(win){
 const read=operation=>{try{return operation();}catch(error){return{error:{name:String(error.name).slice(0,128),message:String(error.message).slice(0,2048)}};}};
 return{windowVisible:read(()=>win.isVisible()),windowMinimized:read(()=>win.isMinimized()),windowFocused:read(()=>win.isFocused()),
  shellFocused:read(()=>win.webContents.isFocused()),shellBackgroundThrottling:read(()=>win.webContents.getBackgroundThrottling()),
  shellVisible:read(()=>win.mouseShellView.getVisible()),shellAttached:read(()=>win.contentView.children.includes(win.mouseShellView))};
}
async function focusDocuments({app,win,js,until,observe=()=>{},now=Date.now}){
 const proof={startedAt:now(),before:{at:now(),native:readNativeDocumentsForeground(win)},activationRequested:false,shellFocusRequested:false,first:null,last:null,ready:false};observe(proof);
 try{
  app.focus({steal:true});if(win.isMinimized())win.restore();win.show();win.focus();proof.activationRequested=true;
  await until(async()=>{
   const beforeShell=readNativeDocumentsForeground(win),foreground=beforeShell.windowVisible===true&&beforeShell.windowMinimized===false&&beforeShell.windowFocused===true;
   // A shell focus request made before the native window becomes foreground can
   // be ignored. Request it once after that acknowledgement, within this wait.
   if(foreground&&!proof.shellFocusRequested){win.webContents.focus();proof.shellFocusRequested=true;proof.shellFocusRequestedAt=now();}
   const shell=await js('('+readDocumentsForeground.toString()+')()','documents-foreground'),native=readNativeDocumentsForeground(win),value={at:now(),beforeShell,native,shell};
   if(!proof.first)proof.first=value;proof.last=value;
   return native.windowVisible===true&&native.windowMinimized===false&&native.windowFocused===true&&shell.visibility==='visible'?value:null;
  },'foreground Mouse shell after Finder');
  proof.ready=true;proof.completedAt=now();return proof;
 }catch(error){proof.failedAt=now();proof.error={name:String(error.name).slice(0,128),message:String(error.message).slice(0,2048)};throw error;}
}
function observeDocumentClose(selector){
 const node=document.querySelector(selector),original=node?.onclick;if(typeof original!=='function')throw Error('The document close handler is absent');
 globalThis.__mouse662Close?.restore();
 const receipt={selector,observed:false,trusted:false,invocations:0,returnedPromise:false,completed:false,startedAt:null,completedAt:null,error:null};
 const errorInfo=error=>({name:String(error?.name||'Error').slice(0,128),message:String(error?.message||error).slice(0,2048)});
 const restore=()=>{if(node.onclick===wrapped)node.onclick=original;};
 function wrapped(event){
  receipt.observed=true;receipt.trusted=event.isTrusted===true;receipt.invocations++;receipt.startedAt=Date.now();let result;
  try{result=original.call(this,event);}catch(error){receipt.error=errorInfo(error);restore();throw error;}
  receipt.returnedPromise=!!result&&typeof result.then==='function';
  if(receipt.returnedPromise)Promise.resolve(result).then(()=>{receipt.completed=true;receipt.completedAt=Date.now();restore();},error=>{receipt.error=errorInfo(error);receipt.completedAt=Date.now();restore();});
  else{receipt.error={name:'MissingPromise',message:'The original close handler did not return its completion promise'};restore();}
  return result;
 }
 node.onclick=wrapped;globalThis.__mouse662Close={receipt,restore};return{...receipt};
}
function readDocumentClose(){
 const m=globalThis.MouseTest?.model;return{probe:globalThis.__mouse662Close?.receipt||null,room:m?.desktopId||'',tabs:(m?.state?.tabs||[]).map(tab=>tab.id).sort(),switching:!!m?.switching,
  classic:m?.classicTabId||'',view:document.body.dataset.viewMode||'',classicPane:!!document.querySelector('#stage .pane[data-pane=p0]'),documents:document.querySelectorAll('#stage .document-pane').length};
}
function documentCloseReady(value,baseline){
 const probe=value?.probe;return!!probe&&probe.observed===true&&probe.trusted===true&&probe.invocations===1&&probe.returnedPromise===true&&probe.completed===true&&probe.error===null
  &&value.room===baseline.room&&JSON.stringify(value.tabs)===JSON.stringify(baseline.tabs)&&value.switching===false&&value.classic===''&&value.view==='grid'&&value.classicPane===false&&value.documents===0;
}
function readClassicSlot(){
 const slot=document.querySelector('#stage .pane[data-pane=p0] .page-slot');if(!slot)return null;const r=slot.getBoundingClientRect();
 return{x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.right)-Math.round(r.x),height:Math.round(r.bottom)-Math.round(r.y)};
}
function installDropProbe(){
 if(globalThis.__mouse662Drops)return;
 globalThis.__mouse662Drops=[];window.addEventListener('drop',event=>{globalThis.__mouse662Drops.push({trusted:event.isTrusted,url:location.href,files:[...event.dataTransfer?.files||[]].map(file=>({name:file.name,size:file.size,type:file.type})),at:Date.now()});},true);
}
function readDocument(id){
 const pane=document.querySelector('.document-pane[data-document-id="'+id+'"]');if(!pane)return null;
 const box=pane.getBoundingClientRect(),image=pane.querySelector('.document-image-stage img'),canvas=pane.querySelector('.document-pdf-base');
 const imageBox=image?.getBoundingClientRect(),viewport=pane.querySelector('.document-image-scroll');let pixels=[];
 if(image?.complete&&image.naturalWidth){const sample=document.createElement('canvas');sample.width=sample.height=4;const context=sample.getContext('2d');context.drawImage(image,0,0,4,4);pixels=[...context.getImageData(0,0,4,4).data];}
 return{id,kind:pane.dataset.kind,readOnly:pane.dataset.readOnly==='true',busy:pane.getAttribute('aria-busy'),name:pane.querySelector('.document-name').textContent,
  visible:box.width>0&&box.height>0&&getComputedStyle(pane).visibility==='visible',width:box.width,height:box.height,notice:pane.querySelector('.document-notice').textContent,
  text:pane.textContent.slice(0,5000),wordReadOnly:pane.querySelectorAll('.word-readonly').length,
  sheet:pane.querySelector('.mouse-sheet-editor')?.dataset.readOnly||'',cells:Object.fromEntries(['A1','A2','B1','D1'].map(ref=>[ref,pane.querySelector('[data-cell="'+ref+'"]')?.textContent.trim()||''])),
  pdf:canvas?{width:canvas.width,height:canvas.height,text:pane.querySelector('.document-pdf-text-layer')?.textContent||''}:null,
  image:image?{complete:image.complete,naturalWidth:image.naturalWidth,naturalHeight:image.naturalHeight,width:imageBox.width,height:imageBox.height,viewportWidth:viewport.clientWidth,viewportHeight:viewport.clientHeight,fit:pane.querySelector('[data-image-fit]').getAttribute('aria-pressed'),source:image.getAttribute('src')?.slice(0,24)||'',pixels}:null};
}
function validDocument(value,kind){
 if(!value||!value.visible||!value.readOnly||value.busy!=='false'||value.kind!==kind)return false;
 if(kind==='pdf')return value.pdf?.width>0&&value.pdf.height>0&&value.pdf.text.includes('Mouse625 PDF fixture');
 if(kind==='docx')return value.wordReadOnly>0&&value.text.includes('Mouse625 body original')&&value.text.includes('Mouse625 table retained');
 if(kind==='xlsx')return value.sheet==='true'&&value.cells.A1==='2'&&value.cells.A2==='3'&&value.cells.B1==='Shared original retained'&&value.cells.D1==='5';
 return kind==='image'&&value.image?.complete&&value.image.naturalWidth>0&&value.image.naturalHeight>0&&['true','false'].includes(value.image.fit)&&value.image.pixels.some((value,index)=>index%4!==3&&value>0);
}
module.exports=async function({app,win,browser,desktopService,documentService,expectedVersion='6.0.65'}){
 assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');assert.equal(process.env.CI,'true');assert.equal(app.isPackaged,true);assert.ok(['6.0.65'].includes(expectedVersion));assert.equal(app.getVersion(),expectedVersion);
 const config=JSON.parse(await fs.readFile(process.env.MOUSE_662_DOCUMENTS_CONFIG,'utf8'));
 assert.equal(config.schema,1);assert.equal(config.fixtureOnly,true);assert.equal(path.resolve(config.profile),path.resolve(process.env.MOUSE_TEST_PROFILE));assert.ok(path.isAbsolute(config.output)&&path.isAbsolute(config.driver));
 assert.deepEqual(config.execution,{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT});assert.equal(hash(await fs.readFile(config.driver)),config.driverSha256);
 const native=require('./mouse-native-menu.node'),report={schema:1,version:app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,fixtureOnly:true,actualInstalled:true,physicalOwnerMacVerified:false,source:config.source,execution:config.execution,package:config.package,
  installed:{executableSha256:hash(await fs.readFile(process.execPath)),asarSha256:hash(require('original-fs').readFileSync(path.join(process.resourcesPath,'app.asar')))},driverSha256:config.driverSha256,inputs:[],imageIO:[],drops:[],cancellations:[],nativeInputs:[],screenshots:[],pass:false};
 const output=path.join(config.output,'documents-native.json'),persist=()=>fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
 let phase={stage:'installed-shell'},diagnosticGuest=null;const renderer=createRendererDiagnostics({phase:()=>phase}),mark=(stage,details={})=>{phase={...phase,...details,stage};};
 const js=(source,label='shell-evaluation')=>renderer.evaluate(win.webContents,source,label,'shell'),guestJS=(source,label)=>renderer.evaluate(diagnosticGuest.view.webContents,source,label,'guest');
 const until=async(check,label,timeout=18000)=>{const end=Date.now()+timeout;do{const value=await check();if(value)return value;await new Promise(resolve=>setTimeout(resolve,40));}while(Date.now()<end);throw Error('Mac62 documents timeout: '+label);};
 const focus=()=>focusDocuments({app,win,js,until,observe:proof=>{proof.phase={...phase};const rows=report.foreground??=[];rows.push(proof);if(rows.length>32)rows.shift();}});
 const command=args=>driverCommand(config.driver,args,{onFailure:value=>{report.driverFailure=value;}});
 async function failureDiagnostics(){
  const details=report.failureDiagnostics={diagnosticOnly:true,phase:{...phase},startedAt:Date.now()};
  const read=async(name,operation)=>{let timer,active=true;try{const value=await Promise.race([Promise.resolve().then(operation),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Document diagnostic timed out: '+name)),1000);})]);if(active)details[name]=value;}
   catch(error){details[name]={error:{name:String(error.name).slice(0,128),message:String(error.message).slice(0,2048)}};}finally{active=false;clearTimeout(timer);}};
  await Promise.all([
   read('foreground',async()=>({native:readNativeDocumentsForeground(win),shell:await win.webContents.executeJavaScript('('+readDocumentsForeground.toString()+')()')})),
   read('shell',()=>win.webContents.executeJavaScript('(()=>{const m=globalThis.MouseTest?.model,slot=document.querySelector("#stage .pane[data-pane=p0] .page-slot"),r=slot?.getBoundingClientRect();return{ready:document.documentElement.dataset.mouseReady,view:document.body.dataset.viewMode,room:m?.desktopId,classic:m?.classicTabId,switching:m?.switching,request:m?.viewRequest,tabs:(m?.state?.tabs||[]).slice(0,32).map(t=>({id:t.id,documentId:t.documentId||null})),panes:[...document.querySelectorAll("#stage .pane")].slice(0,16).map(p=>p.dataset.pane),documents:[...document.querySelectorAll("#stage .document-pane")].slice(0,16).map(p=>({id:p.dataset.documentId,kind:p.dataset.kind,busy:p.getAttribute("aria-busy")})),slot:r?{x:r.x,y:r.y,width:r.width,height:r.height}:null,close:globalThis.__mouse662Close?.receipt||null}})()')),
   read('guest',()=>diagnosticGuest?.view.webContents.executeJavaScript('({url:location.href,ready:document.readyState,visibility:document.visibilityState,width:innerWidth,height:innerHeight,probeExists:Array.isArray(globalThis.__mouse662Drops),probeCount:globalThis.__mouse662Drops?.length??null,drops:Array.isArray(globalThis.__mouse662Drops)?globalThis.__mouse662Drops.slice(-4):null})')||null),
   read('native',()=>{const guest=diagnosticGuest,view=guest?.view,clip=guest?.clipView;return{room:desktopService.bank.active,panels:browser.panels.slice(0,16),records:[...documentService.records.values()].slice(0,16).map(r=>({id:r.id,name:r.name,kind:r.kind})),guest:guest?{id:guest.id,navigationEpoch:guest.navigationEpoch,visible:guest.visible,webContentsId:view.webContents.id,destroyed:view.webContents.isDestroyed(),bounds:view.getBounds(),viewVisible:view.getVisible(),parent:clip?.getBounds()||null,parentVisible:clip?.getVisible()??null,attached:win.contentView.children.includes(clip||view),childAttached:!clip||clip.children.includes(view)}:null};})
  ]);details.renderer=renderer.snapshot();details.finishedAt=Date.now();
 }
 let restoredSelection=null;
 try{
  await until(()=>js('document.documentElement.dataset.mouseReady==="true"&&!!globalThis.MouseTest','installed-shell-ready'),'installed shell');
  const {screen,nativeImage}=require('electron'),work=screen.getPrimaryDisplay().workArea;win.setBounds({x:work.x,y:work.y,width:Math.min(1280,work.width),height:Math.min(900,work.height)});await focus();
  await js('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')()');await js('('+installDropProbe.toString()+')()');
  const click=selector=>require('./mouse-645-account-smoke.cjs').postNativeClick({selector,win,nativeInput:native,js,until,ledger:report.nativeInputs,settlePresentation:()=>require('./mouse-645-account-smoke.cjs').nativeClickPresentation({selector,win,browser,js})});
  const capture=async name=>{const png=(await win.webContents.capturePage()).toPNG(),image=nativeImage.createFromBuffer(png).getSize();assert.ok(png.length>10000&&image.width>=800&&image.height>=600);await fs.writeFile(path.join(config.output,name),png);report.screenshots.push({name,size:png.length,sha256:hash(png),...image});};
  mark('create-fixtures');const directory=await fs.realpath(await fs.mkdtemp(path.join(config.profile,'DropFiles-'))),fixtures=await require('./mouse-document-fixtures.cjs').createFixtures(directory);
  report.generated=await command(['--make-images',directory]);assert.equal(report.generated.generator,'ImageIO');assert.equal(report.generated.images.length,5);
  const imageOriginals=new Map(report.generated.images.map(value=>[value.name,path.join(directory,value.name)])),isolated=await isolateFinderFixtures(directory,[...Object.values(fixtures.paths),...imageOriginals.values()]);
  for(const [kind,file]of Object.entries(fixtures.paths))fixtures.paths[kind]=isolated.paths.get(file);
  const imagePaths=new Map([...imageOriginals].map(([name,file])=>[name,isolated.paths.get(file)]));report.fixtureIsolation=isolated.receipt;
  const original=new Map();
  for(const file of isolated.paths.values()){const bytes=await fs.readFile(file),name='documents-fixture-'+path.basename(file);await fs.writeFile(path.join(config.output,name),bytes);const value={name,size:bytes.length,sha256:hash(bytes)};report.inputs.push(value);original.set(file,value);}
  mark('image-codecs');for(const input of report.generated.images){
   const bytes=await fs.readFile(imagePaths.get(input.name)),decoded=native.decodeImage(bytes,{maxWidth:480,maxHeight:320}),expected=input.name==='landscape.png'?{width:480,height:270}:{width:180,height:320};
   assert.ok(Buffer.isBuffer(decoded.png));assert.deepEqual(nativeImage.createFromBuffer(decoded.png).getSize(),expected);assert.equal(decoded.width,expected.width);assert.equal(decoded.height,expected.height);assert.equal(decoded.sourceWidth,input.width);assert.equal(decoded.sourceHeight,input.height);assert.equal(decoded.orientation,input.orientation);
   const name='documents-thumbnail-'+input.name+'.png';await fs.writeFile(path.join(config.output,name),decoded.png);report.imageIO.push({input:input.name,sourceWidth:decoded.sourceWidth,sourceHeight:decoded.sourceHeight,orientation:decoded.orientation,...expected,name,size:decoded.png.length,sha256:hash(decoded.png)});
  }
  // Node-API accepts Buffer and Uint8Array; a plain Array must fail the byte-input guard.
  assert.throws(()=>native.decodeImage(Buffer.from('not an image')),/image/i);assert.throws(()=>native.decodeImage([1]),/Buffer/);assert.throws(()=>native.decodeImage(new Uint8Array([1])),/image/i);assert.throws(()=>native.decodeImage(Buffer.from([1]),{maxWidth:20000}),/bounds|pixels/i);
  const baselineIds=[...browser.tabs.keys()].sort(),room=desktopService.bank.active,guest=browser.tabs.get(config.pageId);assert.ok(guest);diagnosticGuest=guest;
  const baseline=await js('({room:MouseTest.model.desktopId,tabs:MouseTest.model.state.tabs.map(t=>t.id).sort()})','baseline-renderer-tabs');
  async function showGuest(){
   mark('show-guest');await focus();if(desktopService.bank.active!==room)await js('MouseTest.switchDesktop('+JSON.stringify(room)+').then(()=>true)','restore-fixture-room');
   await js('MouseTest.showClassic('+JSON.stringify(config.pageId)+')','show-classic');
   await until(async()=>{
    if(browser.panels.length!==1||browser.panels[0].id!==config.pageId||!guest.visible||!guest.view.getVisible()||guest.clipView?.getVisible()===false)return false;
    const dom=await js('('+readClassicSlot.toString()+')()','classic-slot-bounds');if(!dom)return false;
    const bounds=guest.view.getBounds(),parent=guest.clipView?.getBounds(),actual=parent?{...bounds,x:bounds.x+parent.x,y:bounds.y+parent.y}:bounds,viewport=await guestJS('({width:innerWidth,height:innerHeight,url:location.href,ready:document.readyState})','guest-viewport');
    return ['x','y','width','height'].every(key=>actual[key]===dom[key])&&viewport.width===dom.width&&viewport.height===dom.height&&viewport.ready==='complete'&&viewport.url===config.url&&win.contentView.children.includes(guest.clipView||guest.view)&&(!guest.clipView||guest.clipView.children.includes(guest.view));
   },'the actual visible native guest');await guestJS('('+installDropProbe.toString()+')()','install-guest-drop-probe');
  }
  async function drag(file,surface){
   mark('prepare-drop',{input:path.basename(file),surface});await showGuest();const wc=surface==='guest'?guest.view.webContents:win.webContents,before=await renderer.evaluate(wc,'__mouse662Drops.length','drop-probe-before',surface);
   const point=await js('(()=>{const r=document.querySelector('+JSON.stringify(surface==='guest'?'#stage .pane[data-pane=p0] .page-slot':'#tabstrip')+').getBoundingClientRect();return{x:r.x+r.width*.83,y:r.y+'+(surface==='guest'?'Math.min(120,r.height*.4)':'r.height/2')+'}})()','drop-target-point'),bounds=win.getContentBounds(),zoom=win.webContents.getZoomFactor(),x=bounds.x+point.x*zoom,y=bounds.y+point.y*zoom;
   mark('finder-drag');
   const startedAt=Date.now(),driver=await command(['--file',await fs.realpath(file),'--target-pid',String(process.pid),'--target-executable',process.execPath,'--target-x',String(x),'--target-y',String(y)]);
   assert.equal(driver.source,'Finder');assert.equal(driver.finder.bundleID,'com.apple.finder');assert.equal(driver.input.backend,'CGEvent');assert.equal(driver.input.postAccess,true);assert.equal(driver.input.mouseReleased,true);assert.equal(driver.input.posted,33);assert.equal(driver.target.pid,process.pid);assert.equal(driver.file.name,path.basename(file));
   mark('trusted-drop-readback');const event=await until(async()=>{const values=await renderer.evaluate(wc,'__mouse662Drops.slice('+before+')','drop-probe-after',surface);return values.find(value=>value.trusted&&value.files.length===1&&value.files[0].name===path.basename(file));},'a trusted Finder drop reaches the '+surface+' renderer');
   assert.equal(event.files[0].size,original.get(file).size);await focus();return{surface,startedAt,driver,event};
  }
  for(const [kind,file,surface]of [['pdf',fixtures.paths.pdf,'guest'],['docx',fixtures.paths.docx,'shell'],['xlsx',fixtures.paths.xlsx,'guest'],['image',imagePaths.get('portrait.png'),'shell'],['image',imagePaths.get('portrait.tiff'),'guest'],['image',imagePaths.get('portrait.heic'),'shell']]){
   const dropped=await drag(file,surface);mark('opened-record');const record=await until(()=>[...documentService.records.values()].find(value=>value.name===path.basename(file)),'opaque opened record');assert.equal(record.originalHash,original.get(file).sha256);assert.equal(record.private,false);assert.equal(record.dirty,false);assert.equal(record.kind,kind);
   mark('viewer-readback');const readback=await until(async()=>{const value=await js('('+readDocument.toString()+')('+JSON.stringify(record.id)+')','document-readback');report.lastDocumentReadback={input:path.basename(file),kind,surface,id:record.id,readback:value};return validDocument(value,kind)?value:null;},'existing '+kind+' viewer contents');assert.equal(readback.name,path.basename(file));assert.deepEqual([...browser.tabs.keys()].sort(),baselineIds);
   if(kind==='image'){assert.equal(readback.image.naturalWidth,1080);assert.equal(readback.image.naturalHeight,1920);assert.ok(Math.abs(readback.image.width*1920-readback.image.height*1080)<=1920);assert.equal(readback.image.fit,'true');assert.ok(readback.image.width<=readback.image.viewportWidth&&readback.image.height<=readback.image.viewportHeight);}
   report.drops.push({...dropped,id:record.id,kind,input:path.basename(file),originalSha256:record.originalHash,readback});mark('viewer-screenshot');await capture('documents-'+path.basename(file)+'.png');
   if(path.basename(file)==='portrait.png'){
    await click('[data-image-original]');await until(()=>js('document.querySelector("[data-image-original]").getAttribute("aria-pressed")==="true"'),'native image 100%');const actual=await js('('+readDocument.toString()+')('+JSON.stringify(record.id)+')');assert.equal(actual.image.width,1080);assert.equal(actual.image.height,1920);
    await click('[data-image-fit]');await click('#temperature-button');await until(()=>js('document.querySelector("#temperature-panel").open'),'theme chooser');await click('[data-tone-theme="light"]');await until(()=>js('MouseTest.model.theme==="light"'),'light theme');await click('.document-heading');await until(()=>js('!document.querySelector("#temperature-panel").open'),'theme chooser dismissal');await capture('documents-image-light.png');
    const light=await js('('+readDocument.toString()+')('+JSON.stringify(record.id)+')');assert.ok(validDocument(light,'image'));report.imageViews={actual,light};
   }
   mark('ordinary-close');const selector='#stage .pane[data-pane=p0] [data-pane-action=remove]';
   // Service deletion precedes the original close handler's returnToGrid().
   // Observe its real promise; the native event still invokes it exactly once.
   await js('('+observeDocumentClose.toString()+')('+JSON.stringify(selector)+')','observe-original-close-handler');
   await click(selector);const closed=await until(async()=>{if(documentService.records.size!==0)return false;const value=await js('('+readDocumentClose.toString()+')()','original-close-completion');return documentCloseReady(value,baseline)?value:null;},'ordinary document close and renderer grid completion');
   report.drops.at(-1).closeReadiness=closed;assert.deepEqual([...browser.tabs.keys()].sort(),baselineIds);assert.equal(hash(await fs.readFile(file)),original.get(file).sha256);await persist();
  }
  // Delay only fixture I/O completion. The real drop, context changes, service
  // capability checks and commit all remain the packaged production paths.
  for(const reason of ['room','navigation']){
   mark('stale-drop',{reason});
   const file=fixtures.paths.private,selected=documentService.selectedFile.bind(documentService);let release,started;
   const gate=new Promise(resolve=>{release=resolve;}),reached=new Promise(resolve=>{started=resolve;});
   documentService.selectedFile=async(...args)=>{const value=await selected(...args);if(await fs.realpath(args[0])===await fs.realpath(file)){started();await gate;}return value;};restoredSelection=()=>{documentService.selectedFile=selected;release();};
   const dropped=await drag(file,'guest');await Promise.race([reached,new Promise((_,reject)=>setTimeout(()=>reject(Error('Delayed read did not start')),5000))]);
   const from=desktopService.bank.active,epoch=guest.navigationEpoch||0;
   if(reason==='room'){await js('MouseTest.switchDesktop("",true).then(()=>true)');assert.notEqual(desktopService.bank.active,from);}else{guest.view.webContents.reload();await until(()=>guest.navigationEpoch>epoch,'real guest navigation epoch');}
   release();await documentService.queue;await until(()=>documentService.records.size===0,'stale drop has no document');assert.equal((await js('MouseNative.documents("state")')).documents.length,0);
   report.cancellations.push({reason,from,to:desktopService.bank.active,beforeNavigation:epoch,afterNavigation:guest.navigationEpoch||0,documents:0,fixtureReadBarrier:true,...dropped});restoredSelection();restoredSelection=null;
   if(reason==='navigation')await until(()=>guestJS('document.readyState==="complete"&&globalThis.mouse660Fixture===true','owned-page-after-reload'),'owned page after reload');await persist();
  }
  mark('original-files');report.originalAfter=[];for(const [file,value]of original){const bytes=await fs.readFile(file),after={name:value.name,size:bytes.length,sha256:hash(bytes)};assert.deepEqual(after,value);report.originalAfter.push(after);}report.originalFilesUnchanged=true;report.documentsClosed=documentService.records.size===0;report.pass=true;report.completedAt=new Date().toISOString();renderer.dispose();await persist();console.log('MOUSE_662_DOCUMENTS_NATIVE_PASS');app.quit();
 }catch(error){report.error=error.stack||String(error);try{await failureDiagnostics();}catch(diagnosticError){report.diagnosticError={name:String(diagnosticError.name),message:String(diagnosticError.message).slice(0,2048)};report.rendererFailure=renderer.snapshot();}renderer.dispose();await persist();console.error('MOUSE_662_DOCUMENTS_NATIVE_FAIL',error.stack||error);app.exit(1);}finally{renderer.dispose();restoredSelection?.();}
};
module.exports.fixtures={focusDocuments,readDocumentsForeground,readNativeDocumentsForeground,installDropProbe,readDocument,validDocument,driverCommand,createRendererDiagnostics,observeDocumentClose,readDocumentClose,documentCloseReady,readClassicSlot,isolateFinderFixtures};
