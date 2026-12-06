'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),{execFile}=require('node:child_process'),{promisify}=require('node:util');
const execute=promisify(execFile),hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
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
 return kind==='image'&&value.image?.complete&&value.image.naturalWidth>0&&value.image.naturalHeight>0&&value.image.pixels.some((value,index)=>index%4!==3&&value>0);
}
module.exports=async function({app,win,browser,desktopService,documentService}){
 assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');assert.equal(process.env.CI,'true');assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.62');
 const config=JSON.parse(await fs.readFile(process.env.MOUSE_662_DOCUMENTS_CONFIG,'utf8'));
 assert.equal(config.schema,1);assert.equal(config.fixtureOnly,true);assert.equal(path.resolve(config.profile),path.resolve(process.env.MOUSE_TEST_PROFILE));assert.ok(path.isAbsolute(config.output)&&path.isAbsolute(config.driver));
 assert.deepEqual(config.execution,{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT});assert.equal(hash(await fs.readFile(config.driver)),config.driverSha256);
 const native=require('./mouse-native-menu.node'),report={schema:1,version:app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,fixtureOnly:true,actualInstalled:true,physicalOwnerMacVerified:false,source:config.source,execution:config.execution,package:config.package,
  installed:{executableSha256:hash(await fs.readFile(process.execPath)),asarSha256:hash(require('original-fs').readFileSync(path.join(process.resourcesPath,'app.asar')))},driverSha256:config.driverSha256,inputs:[],imageIO:[],drops:[],cancellations:[],nativeInputs:[],screenshots:[],pass:false};
 const output=path.join(config.output,'documents-native.json'),persist=()=>fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
 const js=source=>win.webContents.executeJavaScript(source),until=async(check,label,timeout=18000)=>{const end=Date.now()+timeout;do{const value=await check();if(value)return value;await new Promise(resolve=>setTimeout(resolve,40));}while(Date.now()<end);throw Error('Mac62 documents timeout: '+label);};
 const focus=()=>{app.focus({steal:true});if(win.isMinimized())win.restore();win.show();win.focus();win.webContents.focus();};
 const command=args=>driverCommand(config.driver,args,{onFailure:value=>{report.driverFailure=value;}});
 let restoredSelection=null;
 try{
  await until(()=>js('document.documentElement.dataset.mouseReady==="true"&&!!globalThis.MouseTest'),'installed shell');
  const {screen,nativeImage}=require('electron'),work=screen.getPrimaryDisplay().workArea;win.setBounds({x:work.x,y:work.y,width:Math.min(1280,work.width),height:Math.min(900,work.height)});focus();await until(()=>win.isFocused(),'Mouse focus');
  await js('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')()');await js('('+installDropProbe.toString()+')()');
  const click=selector=>require('./mouse-645-account-smoke.cjs').postNativeClick({selector,win,nativeInput:native,js,until,ledger:report.nativeInputs,settlePresentation:()=>require('./mouse-645-account-smoke.cjs').nativeClickPresentation({selector,win,browser,js})});
  const capture=async name=>{const png=(await win.webContents.capturePage()).toPNG(),image=nativeImage.createFromBuffer(png).getSize();assert.ok(png.length>10000&&image.width>=800&&image.height>=600);await fs.writeFile(path.join(config.output,name),png);report.screenshots.push({name,size:png.length,sha256:hash(png),...image});};
  const directory=await fs.realpath(await fs.mkdtemp(path.join(config.profile,'DropFiles-'))),fixtures=await require('./mouse-document-fixtures.cjs').createFixtures(directory);
  report.generated=await command(['--make-images',directory]);assert.equal(report.generated.generator,'ImageIO');assert.equal(report.generated.images.length,5);
  const original=new Map();
  for(const file of [...Object.values(fixtures.paths),...report.generated.images.map(value=>path.join(directory,value.name))]){const bytes=await fs.readFile(file),name='documents-fixture-'+path.basename(file);await fs.writeFile(path.join(config.output,name),bytes);const value={name,size:bytes.length,sha256:hash(bytes)};report.inputs.push(value);original.set(file,value);}
  for(const input of report.generated.images){
   const bytes=await fs.readFile(path.join(directory,input.name)),decoded=native.decodeImage(bytes,{maxWidth:480,maxHeight:320}),expected=input.name==='landscape.png'?{width:480,height:270}:{width:180,height:320};
   assert.ok(Buffer.isBuffer(decoded.png));assert.deepEqual(nativeImage.createFromBuffer(decoded.png).getSize(),expected);assert.equal(decoded.width,expected.width);assert.equal(decoded.height,expected.height);assert.equal(decoded.sourceWidth,input.width);assert.equal(decoded.sourceHeight,input.height);assert.equal(decoded.orientation,input.orientation);
   const name='documents-thumbnail-'+input.name+'.png';await fs.writeFile(path.join(config.output,name),decoded.png);report.imageIO.push({input:input.name,sourceWidth:decoded.sourceWidth,sourceHeight:decoded.sourceHeight,orientation:decoded.orientation,...expected,name,size:decoded.png.length,sha256:hash(decoded.png)});
  }
  // Node-API accepts Buffer and Uint8Array; a plain Array must fail the byte-input guard.
  assert.throws(()=>native.decodeImage(Buffer.from('not an image')),/image/i);assert.throws(()=>native.decodeImage([1]),/Buffer/);assert.throws(()=>native.decodeImage(new Uint8Array([1])),/image/i);assert.throws(()=>native.decodeImage(Buffer.from([1]),{maxWidth:20000}),/bounds|pixels/i);
  const baselineIds=[...browser.tabs.keys()].sort(),room=desktopService.bank.active,guest=browser.tabs.get(config.pageId);assert.ok(guest);
  async function showGuest(){
   focus();if(desktopService.bank.active!==room)await js('MouseTest.switchDesktop('+JSON.stringify(room)+').then(()=>true)');
   await js('MouseTest.showClassic('+JSON.stringify(config.pageId)+')');
   await until(async()=>{
    if(browser.panels.length!==1||browser.panels[0].id!==config.pageId||!guest.visible||!guest.view.getVisible()||guest.clipView?.getVisible()===false)return false;
    const dom=await js('(()=>{const r=document.querySelector("#stage .pane[data-pane=p0] .page-slot").getBoundingClientRect();return{x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.right)-Math.round(r.x),height:Math.round(r.bottom)-Math.round(r.y)}})()'),bounds=guest.view.getBounds(),parent=guest.clipView?.getBounds(),actual=parent?{...bounds,x:bounds.x+parent.x,y:bounds.y+parent.y}:bounds,viewport=await guest.view.webContents.executeJavaScript('({width:innerWidth,height:innerHeight,url:location.href,ready:document.readyState})');
    return ['x','y','width','height'].every(key=>actual[key]===dom[key])&&viewport.width===dom.width&&viewport.height===dom.height&&viewport.ready==='complete'&&viewport.url===config.url&&win.contentView.children.includes(guest.clipView||guest.view)&&(!guest.clipView||guest.clipView.children.includes(guest.view));
   },'the actual visible native guest');await guest.view.webContents.executeJavaScript('('+installDropProbe.toString()+')()');
  }
  async function drag(file,surface){
   await showGuest();const wc=surface==='guest'?guest.view.webContents:win.webContents,before=await wc.executeJavaScript('__mouse662Drops.length');
   const point=await js('(()=>{const r=document.querySelector('+JSON.stringify(surface==='guest'?'#stage .pane[data-pane=p0] .page-slot':'#tabstrip')+').getBoundingClientRect();return{x:r.x+r.width*.83,y:r.y+'+(surface==='guest'?'Math.min(120,r.height*.4)':'r.height/2')+'}})()'),bounds=win.getContentBounds(),zoom=win.webContents.getZoomFactor(),x=bounds.x+point.x*zoom,y=bounds.y+point.y*zoom;
   const startedAt=Date.now(),driver=await command(['--file',await fs.realpath(file),'--target-pid',String(process.pid),'--target-executable',process.execPath,'--target-x',String(x),'--target-y',String(y)]);
   assert.equal(driver.source,'Finder');assert.equal(driver.finder.bundleID,'com.apple.finder');assert.equal(driver.input.backend,'CGEvent');assert.equal(driver.input.postAccess,true);assert.equal(driver.input.mouseReleased,true);assert.equal(driver.input.posted,33);assert.equal(driver.target.pid,process.pid);assert.equal(driver.file.name,path.basename(file));
   const event=await until(async()=>{const values=await wc.executeJavaScript('__mouse662Drops.slice('+before+')');return values.find(value=>value.trusted&&value.files.length===1&&value.files[0].name===path.basename(file));},'a trusted Finder drop reaches the '+surface+' renderer');
   assert.equal(event.files[0].size,original.get(file).size);focus();return{surface,startedAt,driver,event};
  }
  for(const [kind,file,surface]of [['pdf',fixtures.paths.pdf,'guest'],['docx',fixtures.paths.docx,'shell'],['xlsx',fixtures.paths.xlsx,'guest'],['image',path.join(directory,'portrait.png'),'shell'],['image',path.join(directory,'portrait.tiff'),'guest'],['image',path.join(directory,'portrait.heic'),'shell']]){
   const dropped=await drag(file,surface),record=await until(()=>[...documentService.records.values()].find(value=>value.name===path.basename(file)),'opaque opened record');assert.equal(record.originalHash,original.get(file).sha256);assert.equal(record.private,false);assert.equal(record.dirty,false);assert.equal(record.kind,kind);
   const readback=await until(async()=>{const value=await js('('+readDocument.toString()+')('+JSON.stringify(record.id)+')');return validDocument(value,kind)?value:null;},'existing '+kind+' viewer contents');assert.equal(readback.name,path.basename(file));assert.deepEqual([...browser.tabs.keys()].sort(),baselineIds);
   if(kind==='image'){assert.equal(readback.image.naturalWidth,1080);assert.equal(readback.image.naturalHeight,1920);assert.ok(Math.abs(readback.image.width*1920-readback.image.height*1080)<=1920);assert.equal(readback.image.fit,'true');assert.ok(readback.image.width<=readback.image.viewportWidth&&readback.image.height<=readback.image.viewportHeight);}
   report.drops.push({...dropped,id:record.id,kind,input:path.basename(file),originalSha256:record.originalHash,readback});await capture('documents-'+path.basename(file)+'.png');
   if(path.basename(file)==='portrait.png'){
    await click('[data-image-original]');await until(()=>js('document.querySelector("[data-image-original]").getAttribute("aria-pressed")==="true"'),'native image 100%');const actual=await js('('+readDocument.toString()+')('+JSON.stringify(record.id)+')');assert.equal(actual.image.width,1080);assert.equal(actual.image.height,1920);
    await click('[data-image-fit]');await click('#temperature-button');await until(()=>js('document.querySelector("#temperature-panel").open'),'theme chooser');await click('[data-tone-theme="light"]');await until(()=>js('MouseTest.model.theme==="light"'),'light theme');await click('.document-heading');await until(()=>js('!document.querySelector("#temperature-panel").open'),'theme chooser dismissal');await capture('documents-image-light.png');
    const light=await js('('+readDocument.toString()+')('+JSON.stringify(record.id)+')');assert.ok(validDocument(light,'image'));report.imageViews={actual,light};
   }
   await click('#stage .pane[data-pane=p0] [data-pane-action=remove]');await until(()=>documentService.records.size===0,'ordinary document close');assert.equal(hash(await fs.readFile(file)),original.get(file).sha256);await persist();
  }
  // Delay only fixture I/O completion. The real drop, context changes, service
  // capability checks and commit all remain the packaged production paths.
  for(const reason of ['room','navigation']){
   const file=fixtures.paths.private,selected=documentService.selectedFile.bind(documentService);let release,started;
   const gate=new Promise(resolve=>{release=resolve;}),reached=new Promise(resolve=>{started=resolve;});
   documentService.selectedFile=async(...args)=>{const value=await selected(...args);if(await fs.realpath(args[0])===await fs.realpath(file)){started();await gate;}return value;};restoredSelection=()=>{documentService.selectedFile=selected;release();};
   const dropped=await drag(file,'guest');await Promise.race([reached,new Promise((_,reject)=>setTimeout(()=>reject(Error('Delayed read did not start')),5000))]);
   const from=desktopService.bank.active,epoch=guest.navigationEpoch||0;
   if(reason==='room'){await js('MouseTest.switchDesktop("",true).then(()=>true)');assert.notEqual(desktopService.bank.active,from);}else{guest.view.webContents.reload();await until(()=>guest.navigationEpoch>epoch,'real guest navigation epoch');}
   release();await documentService.queue;await until(()=>documentService.records.size===0,'stale drop has no document');assert.equal((await js('MouseNative.documents("state")')).documents.length,0);
   report.cancellations.push({reason,from,to:desktopService.bank.active,beforeNavigation:epoch,afterNavigation:guest.navigationEpoch||0,documents:0,fixtureReadBarrier:true,...dropped});restoredSelection();restoredSelection=null;
   if(reason==='navigation')await until(()=>guest.view.webContents.executeJavaScript('document.readyState==="complete"&&globalThis.mouse660Fixture===true'),'owned page after reload');await persist();
  }
  report.originalAfter=[];for(const [file,value]of original){const bytes=await fs.readFile(file),after={name:value.name,size:bytes.length,sha256:hash(bytes)};assert.deepEqual(after,value);report.originalAfter.push(after);}report.originalFilesUnchanged=true;report.documentsClosed=documentService.records.size===0;report.pass=true;report.completedAt=new Date().toISOString();await persist();console.log('MOUSE_662_DOCUMENTS_NATIVE_PASS');app.quit();
 }catch(error){report.error=error.stack||String(error);await persist();console.error('MOUSE_662_DOCUMENTS_NATIVE_FAIL',error.stack||error);app.exit(1);}finally{restoredSelection?.();}
};
module.exports.fixtures={installDropProbe,readDocument,validDocument,driverCommand};
