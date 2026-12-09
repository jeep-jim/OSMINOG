'use strict';
// Installed Mac62 notebook/capture acceptance. Fixture text and images belong
// only to the isolated CI profile. UI actions use actual native mouse/key input.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// Electron 44 clipboard reads/writes are asynchronous; images use ClipboardItem.
// https://github.com/electron/electron/blob/v44.5.0/docs/api/clipboard.md
// https://github.com/electron/electron/blob/v44.5.0/lib/browser/api/clipboard.ts
async function readCopiedText(clipboard,expected){
 const text=await clipboard.readText();
 return text===expected?{source:'Electron clipboard.readText after CGEvent Copy',sha256:sha(Buffer.from(text)),bytes:Buffer.byteLength(text)}:null;
}
async function readClipboardPNG(clipboard){
 const item=(await clipboard.read()).find(item=>item.types.includes('image/png'));
 return item?Buffer.from(await(await item.getType('image/png')).arrayBuffer()):null;
}
function nativeSelectAllObserved(events,selection,platform=process.platform){
 assert.ok(['darwin','win32'].includes(platform));
 return events.some(event=>event.type==='keyDown'&&(event.code==='KeyA'||platform==='win32'&&event.code===''&&['a','A'].includes(event.key))
  &&(platform==='darwin'?event.meta===true&&event.control===false:event.control===true&&event.meta===false)
  &&event.alt===false&&event.shift===false)&&selection.focused===true&&selection.start===0
  &&Number.isSafeInteger(selection.length)&&selection.length>=0&&selection.end===selection.length;
}
module.exports=async function notebookSmoke({app,win,browser,store,desktopService,notebookService,localCaptures,extensions,globalCapture,expectedVersion='6.0.65'}){
 const mode=process.argv.includes('--mouse-662-notebook-read')?'read':'write';
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');assert.equal(app.isPackaged,true);assert.ok(['6.0.65'].includes(expectedVersion));assert.equal(app.getVersion(),expectedVersion);
 assert.ok(path.isAbsolute(process.env.MOUSE_TEST_PROFILE||'')&&path.isAbsolute(process.env.MOUSE_662_NOTEBOOK_CONFIG||''));
 const config=JSON.parse(await fs.readFile(process.env.MOUSE_662_NOTEBOOK_CONFIG,'utf8'));
 assert.equal(config.schema,1);assert.equal(config.fixtureOnly,true);assert.equal(config.profile,path.resolve(process.env.MOUSE_TEST_PROFILE));assert.equal(app.getPath('userData'),config.profile);assert.ok(path.isAbsolute(config.output));
 assert.deepEqual(config.execution,{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT});assert.match(config.source.sha,/^[a-f0-9]{40}$/);assert.equal(notebookService.book.file,path.join(config.profile,'mouse-notebook','notes.json'));assert.equal(localCaptures.archive.root,path.join(config.profile,'capture-archive-test'));
 const report={schema:1,mode,version:app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,actualInstalled:true,packaged:true,fixtureOnly:true,physicalUserDeviceVerified:false,source:config.source,execution:config.execution,package:config.package,
  installed:{executableSha256:sha(await fs.readFile(process.execPath)),asarSha256:sha(require('original-fs').readFileSync(path.join(process.resourcesPath,'app.asar'))),nativeAddonSha256:sha(require('original-fs').readFileSync(path.join(process.resourcesPath,'app.asar.unpacked/mouse-native-menu.node')))},nativeInputs:[],keys:[],gestures:[],dialogs:[],screenshots:[],files:[],checks:{},passed:false};
 // Native input ledgers retain every observation; compact whitespace keeps the
 // full report within the unchanged 32 MiB independent-reader bound.
 const persist=()=>fs.writeFile(path.join(config.output,'notebook-'+mode+'.json'),JSON.stringify(report)+'\n');
 const js=source=>win.webContents.executeJavaScript(source),until=async(check,label,limit=15000)=>{const end=Date.now()+limit;do{const value=await check();if(value)return value;await sleep(50);}while(Date.now()<end);throw Error('Notebook native fixture timeout: '+label);};
 const failureDiagnostics=async()=>{
  // Observe the already failed isolated fixture. No input, focus, layout or
  // retry is allowed here, and these bytes never satisfy an acceptance check.
  const diagnostics=report.failureDiagnostics={diagnosticOnly:true,startedAt:Date.now(),nativeInputIndex:report.nativeInputs.length-1};
  const last=report.nativeInputs.at(-1),selector=last?.selector||'#mouse-notebook',point=last?.clientPoint||null;
  const read=async(name,operation,limit=1500)=>{let timer,active=true;try{
   const value=await Promise.race([Promise.resolve().then(()=>operation(()=>active)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('Notebook failure diagnostic timed out: '+name),{name:'DiagnosticTimeout'})),limit);})]);
   if(active)diagnostics[name]=value;
  }catch(error){diagnostics[name]={error:{name:error.name,message:error.message}};}finally{active=false;clearTimeout(timer);}};
  await read('native',()=>require('./mouse-645-account-smoke.cjs').accountClickNativeState(win,require('./mouse-native-menu.node')),1000);
  // Keep the first OS pixels before capturePage, which can wake renderer paint.
  // Both acquisitions are one-shot diagnostics after failure, never acceptance
  // or a retry of the rejected click. No picker or permission request is used.
  await read('windowServer',async active=>{
   const native=diagnostics.native?.native,{screen}=require('electron'),source=win.getMediaSourceId(),match=/^window:(\d+):/.exec(source);
   assert.equal(native?.captureAlreadyAllowed,true,'Failure capture requires pre-existing screen permission');assert.equal(native.pid,process.pid);assert.equal(native.attached,true);
   const windowNumber=native.pointer?.windowNumber;assert.ok(Number.isSafeInteger(windowNumber)&&windowNumber>0);assert.ok(match);assert.equal(Number(match[1]),windowNumber,'Failure capture is bound to the own installed NSWindow');
   const display=screen.getPrimaryDisplay();assert.equal(screen.getDisplayMatching(win.getBounds()).id,display.id,'Notebook fixture remains on the primary CI display');
   const result={diagnosticOnly:true,afterFailure:true,permissionRequested:false,pid:process.pid,windowNumber,mediaSourceId:source,windowBounds:win.getBounds(),contentBounds:win.getContentBounds(),display:{id:display.id,bounds:display.bounds,scaleFactor:display.scaleFactor},images:[]};
   const temporary=await fs.mkdtemp(path.join(require('node:os').tmpdir(),'mouse662-notebook-failure-')),execute=require('node:util').promisify(require('node:child_process').execFile);
   try{
    for(const [kind,args,imageSource]of [['display',['-x','-m'],'macOS screencapture of primary CI display'],['window',['-x','-o','-l',String(windowNumber)],'macOS screencapture of owned NSWindow']]){
     if(!active())break;const name='notebook-'+mode+'-failure-'+kind+'.png',file=path.join(temporary,name),image={name,source:imageSource,diagnosticOnly:true,startedAt:Date.now()};result.images.push(image);
     try{
      await execute('/usr/sbin/screencapture',[...args,'-t','png',file],{timeout:2000,killSignal:'SIGKILL',maxBuffer:32768});
      const stat=await fs.stat(file);assert.ok(stat.isFile()&&stat.size>24&&stat.size<=32*1024*1024,'Failure OS PNG size is bounded');const bytes=await fs.readFile(file);
      assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(bytes.subarray(12,16).toString('ascii'),'IHDR');
      const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);assert.ok(width>0&&width<=16384&&height>0&&height<=16384);
      if(!active())break;await fs.writeFile(path.join(config.output,name),bytes,{flag:'wx',mode:0o600});Object.assign(image,{size:bytes.length,sha256:sha(bytes),width,height,completedAt:Date.now()});
     }catch(error){image.error={name:error.name,message:String(error.message).slice(0,300)};}
    }
    return result;
   }finally{await fs.rm(temporary,{recursive:true,force:true});}
  },5500);
  await Promise.all([
   read('dom',()=>js(`(()=>{const selector=${JSON.stringify(selector)},point=${JSON.stringify(point)},rect=node=>{const r=node?.getBoundingClientRect();return r?{x:r.x,y:r.y,width:r.width,height:r.height}:null},node=value=>{if(!value)return null;const s=getComputedStyle(value);return{tag:value.tagName,id:value.id,connected:value.isConnected,hidden:value.hidden===true,bounds:rect(value),style:{display:s.display,visibility:s.visibility,opacity:s.opacity,pointerEvents:s.pointerEvents,zIndex:s.zIndex,webkitAppRegion:s.webkitAppRegion}}};return{at:Date.now(),selector,point,visibility:document.visibilityState,focused:document.hasFocus(),viewport:{width:innerWidth,height:innerHeight,devicePixelRatio},quickOverlay:document.body.classList.contains('quick-overlay-open'),workspace:rect(document.querySelector('#workspace')),notebook:node(document.querySelector('#mouse-notebook')),target:node(document.querySelector(selector)),activeElement:node(document.activeElement),elementAtPoint:point?node(document.elementFromPoint(point.x,point.y)):null,pages:[...document.querySelectorAll('.pane .page-slot')].slice(0,12).map(slot=>({pane:slot.closest('.pane')?.dataset.pane,bounds:rect(slot)}))}})()`)),
   read('image',async active=>{const image=await win.webContents.capturePage();if(!active())return null;const bytes=image.toPNG(),size=image.getSize(),name='notebook-'+mode+'-failure.png';if(bytes.length>32*1024*1024)throw Error('Notebook failure PNG exceeds diagnostic limit');await fs.writeFile(path.join(config.output,name),bytes);return{name,size:bytes.length,sha256:sha(bytes),width:size.width,height:size.height,source:'installed shell WebContents.capturePage',diagnosticOnly:true};},3000)
  ]);
  diagnostics.finishedAt=Date.now();
 };
 try{
  const {screen,clipboard,nativeImage}=require('electron'),native=require('./mouse-native-menu.node'),archive=localCaptures.archive,book=notebookService.book;
  const work=screen.getPrimaryDisplay().workArea;assert.ok(work.width>=800&&work.height>=600);win.setBounds({x:work.x,y:work.y,width:Math.min(1280,work.width),height:Math.min(900,work.height)});
  app.focus({steal:true});if(win.isMinimized())win.restore();win.show();win.focus();win.webContents.focus();
  await until(()=>win.isVisible()&&win.isFocused()&&win.webContents.isFocused(),'focused installed notebook window');
  await until(()=>js('document.documentElement.dataset.mouseReady==="true"&&!!document.querySelector("#notebook-button")&&!!globalThis.MouseTest'),'normal notebook shell');
  await js('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')()');
  const click=async selector=>{await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"center"})');const helper=require('./mouse-645-account-smoke.cjs');return helper.postNativeClick({selector,win,nativeInput:native,js,until,ledger:report.nativeInputs,settlePresentation:()=>helper.nativeClickPresentation({selector,win,browser,js})});};
  const file=async(name,bytes,source)=>{await fs.writeFile(path.join(config.output,name),bytes);const value={name,size:bytes.length,sha256:sha(bytes),source};report.files.push(value);return value;};
  const capture=async name=>{const image=await win.webContents.capturePage(),bytes=image.toPNG(),size=image.getSize();assert.ok(bytes.length>10000&&size.width>=800&&size.height>=600);const value={name:'notebook-'+mode+'-'+name+'.png',size:bytes.length,sha256:sha(bytes),width:size.width,height:size.height,source:'installed shell WebContents.capturePage'};await fs.writeFile(path.join(config.output,value.name),bytes);report.screenshots.push(value);return value;};
  const flush=async()=>{await js('MouseFlush().then(()=>true)');await notebookService.flush();await archive.queue;await browser.save();await browser.saveQueue;await desktopService.flush();await store.queue;};
  const pageSnapshot=async id=>{const tab=browser.tabs.get(id);return{id,webContentsId:tab.view.webContents.id,bounds:tab.view.getBounds(),cachedBounds:{...tab.bounds},visible:tab.view.getVisible(),parentBounds:tab.clipView?.getBounds()||null,parentVisible:tab.clipView?.getVisible()??true,attached:win.contentView.children.includes(tab.clipView||tab.view)&&(!tab.clipView||tab.clipView.children.includes(tab.view)),page:await tab.view.webContents.executeJavaScript('({url:location.href,timeOrigin:performance.timeOrigin,width:innerWidth,height:innerHeight,scrollX,scrollY})')};};
  const workspace=async()=>({ui:await js('(()=>{const m=MouseTest.model;return{desktopId:m.desktopId,theme:m.theme,appearance:m.appearance,tree:m.tree,slots:m.slots,active:m.active,classic:m.classicTabId}})()'),ids:[...browser.tabs.keys()].sort(),pages:await Promise.all(browser.panels.map(({id})=>pageSnapshot(id)))});
  const {readGridLayout,waitForNativeGrid}=require('./mouse-660-ui-smoke.cjs').fixtures;
  const stableGrid=async label=>{const expected=(await js('('+readGridLayout.toString()+')()')).layout;return waitForNativeGrid({expected,until,label,read:async()=>({dom:await js('('+readGridLayout.toString()+')()'),before:await workspace()})});};
  const readNotebook=()=>js(`(()=>{const panel=document.querySelector('#mouse-notebook'),editor=panel.querySelector('.notebook-editor'),preview=panel.querySelector('.notebook-preview'),r=panel.getBoundingClientRect(),area=document.querySelector('#workspace').getBoundingClientRect();return{open:!panel.hidden,id:panel.dataset.noteId,view:panel.dataset.view,title:panel.querySelector('.notebook-title').value,text:editor.value,save:panel.querySelector('.notebook-save-state').textContent,error:panel.querySelector('.notebook-save-state').dataset.error==='true',rect:{x:r.x-area.x,y:r.y-area.y,width:r.width,height:r.height},selection:{start:editor.selectionStart,end:editor.selectionEnd},preview:{visible:!preview.hidden,heading:preview.querySelector('h1')?.textContent||'',strong:[...preview.querySelectorAll('strong')].map(node=>node.textContent),tasks:preview.querySelectorAll('.note-task input:checked').length,tableRows:preview.querySelectorAll('table tr').length,scripts:preview.querySelectorAll('script,iframe,img').length},count:document.querySelector('#notebook-button').dataset.count}})()`);
  const openNotebook=async()=>{await click('#notebook-button');return until(async()=>{const value=await readNotebook();return value.open&&value.id?value:null;},'notebook opens above native pages');};
  const minimize=async()=>{await click('#mouse-notebook [data-note-command="minimize"]');await until(()=>js('document.querySelector("#mouse-notebook").hidden&&document.querySelector("#notebook-button").getAttribute("aria-expanded")==="false"'),'notebook minimized with saved text');};
  const key=async(name,selector)=>{
   assert.equal(win.isFocused(),true);assert.equal(win.webContents.isFocused(),true);await js('__mouse633Input.begin('+JSON.stringify(selector)+')');
   // The shell deliberately consumes Cmd+A in before-input-event. Cocoa can
   // likewise deliver Paste through its menu role without a DOM keydown.
   // Observe their real effect and native receipt instead of demanding an
   // event the product intentionally prevents from reaching the document.
   const nativeEvents=[],observe=(_event,input)=>{if(nativeEvents.length<12)nativeEvents.push({type:input.type,key:input.key,code:input.code,meta:input.meta===true,control:input.control===true,alt:input.alt===true,shift:input.shift===true});};
   win.webContents.on('before-input-event',observe);
   try{
    const posted=native.testKey(name);assert.equal(posted,true);
    const observed=await until(async()=>{
     const events=await js('__mouse633Input.read()');
     if(name==='SELECT_ALL'){
      const selection=await js(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});return{focused:document.activeElement===input,start:input.selectionStart,end:input.selectionEnd,length:input.value.length}})()`);
      return nativeSelectAllObserved(nativeEvents,selection)?{events,selection}:null;
     }
     return events.some(event=>event.type===(name==='PASTE'?'input':'keydown')&&event.trusted&&event.matches)?{events}:null;
    },'native key '+name+' reaches '+selector);
    const value={name,selector,source:'CGEvent',posted,pid:process.pid,nativeEvents,...observed};report.keys.push(value);return value;
   }finally{win.webContents.removeListener('before-input-event',observe);}
  };
  const paste=async(selector,text)=>{
   await click(selector);await key('SELECT_ALL',selector);await until(()=>js(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});return document.activeElement===input&&input.selectionStart===0&&input.selectionEnd===input.value.length})()`),'native select-all');
   await clipboard.writeText(text);const value=await key('PASTE',selector);await until(()=>js(`document.querySelector(${JSON.stringify(selector)}).value===${JSON.stringify(text)}`),'actual native paste text');
   value.events=await js('__mouse633Input.read()');assert.ok(value.events.some(event=>event.type==='input'&&event.trusted&&event.matches));value.textSha256=sha(Buffer.from(text));value.bytes=Buffer.byteLength(text);return value;
  };
  const drag=async(selector,dx,dy,{x=.5,y=.5}={})=>{
   const origin=await js(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width*${x},y:r.y+r.height*${y}}})()`),content=win.getContentBounds(),zoom=win.webContents.getZoomFactor();
   const screenPoint=p=>({x:content.x+p.x*zoom,y:content.y+p.y*zoom}),from=screenPoint(origin),to=screenPoint({x:origin.x+dx,y:origin.y+dy});
   for(const p of [from,to])assert.ok(p.x>=content.x&&p.y>=content.y&&p.x<content.x+content.width&&p.y<content.y+content.height);
   await js(`(()=>{globalThis.__mouse662Gesture?.dispose();const element=document.querySelector(${JSON.stringify(selector)}),events=[],observe=event=>{events.push({type:event.type,trusted:event.isTrusted,matches:event.target===element||element.contains(event.target),x:event.clientX,y:event.clientY});};for(const type of ['pointerdown','pointermove','pointerup'])document.addEventListener(type,observe,true);globalThis.__mouse662Gesture={events,dispose(){for(const type of ['pointerdown','pointermove','pointerup'])document.removeEventListener(type,observe,true);}};return true})()`);
   const value={selector,source:'CGEvent',pid:process.pid,from,to,dx,dy,posts:[],events:[]};report.gestures.push(value);const post=(point,phase)=>{const posted=native.testMouse(point.x,point.y,phase);value.posts.push({...point,phase,posted});assert.equal(posted,true);};
   const pointer=native.testPointer(from.x,from.y);assert.equal(pointer.postAccess,true);assert.equal(pointer.warpResult,0);
   try{post(from,0);await until(()=>js('__mouse662Gesture.events.some(event=>event.type==="pointerdown"&&event.trusted&&event.matches)'),'actual native drag begins');for(let step=1;step<=8;step++){post({x:from.x+(to.x-from.x)*step/8,y:from.y+(to.y-from.y)*step/8},1);await sleep(25);}}
   finally{post(to,2);}
   value.events=await until(async()=>{const events=await js('__mouse662Gesture.events');return events.some(event=>event.type==='pointerup'&&event.trusted&&event.matches)?events:null;},'actual native drag ends');await js('__mouse662Gesture.dispose();true');return value;
  };
  const chooseTheme=async theme=>{await click('#temperature-button');await until(()=>js('document.querySelector("#temperature-panel").open'),'native theme chooser');await click('[data-tone-theme="'+theme+'"]');await until(()=>js(`MouseTest.model.theme===${JSON.stringify(theme)}&&document.documentElement.dataset.nativeGlass==='false'`),'native notebook theme');await click('.pane.active .page-slot');await until(()=>js('!document.querySelector("#temperature-panel").open'),'native theme dismissal');};
  const openArchive=async()=>{await click('#history-button');await until(()=>js('document.querySelector("#library-dialog").open'),'native library');await click('[data-library="captures"]');await until(()=>js('!document.querySelector("#library-capture-settings").hidden'),'native archive');};
  const openImage=async id=>{await click('#library-rows [data-id="'+id+'"] .library-name');return until(()=>js(`(()=>{const d=document.querySelector('#local-preview-dialog'),image=d.querySelector('.local-preview-body img');return d.open&&image?.complete&&image.naturalWidth?{open:true,width:image.naturalWidth,height:image.naturalHeight,actions:[...d.querySelectorAll('[data-preview-action]')].map(button=>button.dataset.previewAction)}:null})()`),'actual archived image preview');};
  const bitmap=image=>{const decoded=require('./mouse-660-avatar-pixels.cjs').decodePNG(image.toPNG({scaleFactor:1}));return{width:decoded.width,height:decoded.height,pixelsSha256:sha(decoded.data)};};
  const archiveFile=async(id,name)=>{const item=archive.items.find(item=>item.id===id);assert.ok(item);const bytes=await fs.readFile(path.join(archive.root,item.file)),proof=await file(name,bytes,'actual owned CaptureArchive file');return{...proof,id,type:item.type,sourceKind:item.source,...(item.type==='image'?bitmap(nativeImage.createFromBuffer(bytes)):{}),text:item.type==='text'?bytes.toString('utf8'):undefined};};
  const confirmDelete=async()=>{
   const buttons=await until(()=>{const buttons=native.testDialogButtons();return buttons.some(button=>button.title==='Удалить локальные копии'&&button.enabled&&button.pid===process.pid)?buttons:null;},'actual owned native archive deletion confirmation');
   const button=buttons.find(button=>button.title==='Удалить локальные копии'),point={x:button.bounds.x+button.bounds.width/2,y:button.bounds.y+button.bounds.height/2},pointer=native.testPointer(point.x,point.y);assert.equal(pointer.postAccess,true);assert.equal(pointer.warpResult,0);const posted=native.testClick(point.x,point.y);assert.equal(posted,true);const value={source:'CGEvent',pid:process.pid,buttons,chosen:button,point,posted};report.dialogs.push(value);return value;
  };
  assert.equal(archive.enabled,false);report.before=await book.state();const archiveBefore=archive.state();report.checks.archiveDefaultDisabled=true;
  const stable=await stableGrid('native pages before notebook'),layoutBefore={desktopId:stable.ui.desktopId,tree:stable.ui.tree,slots:stable.ui.slots,active:stable.ui.active};
  if(mode==='write'){
   assert.deepEqual(report.before.notes,[]);assert.equal(archive.items.length,0);
   const inputPath=path.join(config.output,'owned-archive-source.png'),input=await fs.readFile(inputPath);assert.equal(sha(input),config.image.sha256);assert.equal(input.length,config.image.size);const sourceImage=nativeImage.createFromBuffer(input);assert.deepEqual(sourceImage.getSize(1),{width:1600,height:1000});
   const image=await archive.add({type:'image',data:input,title:'Mouse62 owned screenshot.png',source:'native-notebook-fixture'}),text=await archive.add({type:'text',data:Buffer.from(config.archiveText),title:'Mouse62 owned archive text',source:'native-notebook-fixture'});assert.ok(image&&text);
   report.fixture={imageId:image.id,textId:text.id,image:await archiveFile(image.id,'notebook-write-original.png'),text:await archiveFile(text.id,'notebook-write-original.txt')};assert.equal(report.fixture.image.pixelsSha256,bitmap(sourceImage).pixelsSha256);
   const opened=await openNotebook(),noteId=opened.id;assert.deepEqual(await workspace(),stable);await paste('#mouse-notebook .notebook-title',config.title);await paste('#mouse-notebook .notebook-editor',config.markdown);await key('SAVE','#mouse-notebook .notebook-editor');
   await until(async()=>{const note=await book.get(noteId);return note.title===config.title&&note.text===config.markdown?note:null;},'typed Markdown is durably accepted');await notebookService.flush();const saved=await readNotebook();assert.equal(saved.error,false);await capture('dark-edit');
   await key('FIND','#mouse-notebook .notebook-editor');await until(()=>js('!document.querySelector("#mouse-notebook .notebook-find").hidden'),'native find shortcut');await paste('#mouse-notebook .notebook-find input','needle');await click('#mouse-notebook [data-note-command="find-next"]');const first=(await readNotebook()).selection;await click('#mouse-notebook [data-note-command="find-next"]');const second=(await readNotebook()).selection;assert.deepEqual(first,{start:config.markdown.indexOf('needle'),end:config.markdown.indexOf('needle')+6});assert.deepEqual(second,{start:config.markdown.indexOf('needle',first.end),end:config.markdown.indexOf('needle',first.end)+6});await click('#mouse-notebook [data-note-command="find-close"]');
   const beforeDrag=(await readNotebook()).rect;await drag('#mouse-notebook .notebook-resize',-32,-24);const resized=await until(async()=>{const value=await readNotebook();return value.rect.width===beforeDrag.width-32&&value.rect.height===beforeDrag.height-24?value.rect:null;},'notebook resized by native drag');await drag('#mouse-notebook .notebook-header',16,12,{x:.2});const moved=await until(async()=>{const value=await readNotebook();return value.rect.x===resized.x+16&&value.rect.y===resized.y+12?value.rect:null;},'notebook moved by native drag');assert.deepEqual(await workspace(),stable);
   await click('#mouse-notebook .notebook-menu summary');await click('#mouse-notebook [data-note-command="copy"]');report.checks.textCopy=await until(()=>readCopiedText(clipboard,config.markdown),'actual notebook copy reaches system clipboard');
   await minimize();assert.deepEqual(await workspace(),stable);const restored=await openNotebook();assert.equal(restored.text,config.markdown);assert.equal(restored.title,config.title);assert.deepEqual(restored.rect,moved);await click('#mouse-notebook [data-note-view="preview"]');const rendered=await readNotebook();assert.equal(rendered.preview.heading,'Mouse 62 native notebook');assert.ok(rendered.preview.strong.includes('Bold fixture'));assert.equal(rendered.preview.tasks,1);assert.equal(rendered.preview.tableRows,2);assert.equal(rendered.preview.scripts,0);await capture('dark-preview');
   await minimize();await chooseTheme('light');await openNotebook();await capture('light-preview');await click('#mouse-notebook [data-note-view="edit"]');await capture('light-edit');await minimize();await chooseTheme('dark');
   report.checks.notebook={id:noteId,saved,find:{first,second},beforeDrag,moved,resized,restored,rendered,nativeBefore:stable,nativeAfter:await stableGrid('native pages after notebook interaction')};assert.deepEqual(report.checks.notebook.nativeAfter,stable);
   await openArchive();await click('#library-rows [data-id="'+text.id+'"] .library-name');const archiveNote=await until(async()=>{const value=await readNotebook();return value.open&&value.text===config.archiveText?value:null;},'archived text opens as an independent notebook copy');assert.notEqual(archiveNote.id,noteId);assert.equal((await book.get(archiveNote.id)).sourceId,text.id);await paste('#mouse-notebook .notebook-editor',config.editedArchiveText);await key('SAVE','#mouse-notebook .notebook-editor');await minimize();
   await until(async()=>{const note=await book.get(archiveNote.id);return note.text===config.editedArchiveText?note:null;},'archived notebook edit saved');assert.equal(await fs.readFile(path.join(archive.root,archive.items.find(item=>item.id===text.id).file),'utf8'),config.archiveText);
   const preview=await openImage(image.id);assert.deepEqual(preview,{open:true,width:1200,height:750,actions:['copy','edit','remove']});await capture('image-preview');await click('#local-preview-dialog [data-preview-action="copy"]');const imageCopy=await until(async()=>{const bytes=await readClipboardPNG(clipboard);if(!bytes)return null;const value=nativeImage.createFromBuffer(bytes);return !value.isEmpty()&&value.getSize(1).width===1600?bitmap(value):null;},'actual full-resolution image copy');assert.equal(imageCopy.pixelsSha256,report.fixture.image.pixelsSha256);
   await click('#local-preview-dialog [data-preview-action="edit"]');const editor=await until(()=>js(`(()=>{const d=document.querySelector('#capture-dialog'),canvas=d.querySelector('#capture-canvas'),save=d.querySelector('#capture-save-copy');return d.open&&!save.hidden&&canvas.width===1600&&canvas.height===1000?{open:true,width:canvas.width,height:canvas.height,saveCopyVisible:true}:null})()`),'full-resolution archive image opens in editor');
   if(expectedVersion==='6.0.65')await require('./mouse-665-capture-smoke.cjs')({app,win,browser,js,until,native,clipboard,output:config.output});
   await click('#capture-dialog [data-tool="rect"]');const canvas=await js('(()=>{const r=document.querySelector("#capture-canvas").getBoundingClientRect();return{width:r.width,height:r.height}})()');await drag('#capture-canvas',canvas.width*.25,canvas.height*.25,{x:.2,y:.2});await until(()=>js('MouseTest.capture.test.getOps().length===1'),'actual rectangle annotation');await capture('image-editor');
   await click('#capture-save-copy');const edited=await until(()=>archive.items.find(item=>item.source==='edited-copy'&&item.id!==image.id),'new immutable edited archive copy');const editedProof=await archiveFile(edited.id,'notebook-write-edited.png');assert.equal(editedProof.width,1600);assert.equal(editedProof.height,1000);assert.notEqual(editedProof.sha256,report.fixture.image.sha256);assert.notEqual(editedProof.pixelsSha256,report.fixture.image.pixelsSha256);assert.equal(sha(await fs.readFile(path.join(archive.root,archive.items.find(item=>item.id===image.id).file))),report.fixture.image.sha256);
   await click('#capture-close');await until(()=>js('!document.querySelector("#capture-dialog").open'),'close annotated image');await openImage(edited.id);await click('#local-preview-dialog [data-preview-action="remove"]');const deletion=await confirmDelete();await until(()=>!archive.items.some(item=>item.id===edited.id),'native confirmation deletes only edited copy');await until(()=>js('!document.querySelector("#local-preview-dialog").open'),'deleted preview closes');assert.ok(archive.items.some(item=>item.id===image.id));assert.equal(archive.items.length,2);await assert.rejects(fs.stat(path.join(archive.root,edited.file)),{code:'ENOENT'});
   report.checks.archive={noteId:archiveNote.id,textSourcePreserved:true,preview,imageCopy,editor,edited:editedProof,deletedId:edited.id,deletion,originalAfter:await archiveFile(image.id,'notebook-write-original-after.png')};assert.equal(report.checks.archive.originalAfter.sha256,report.fixture.image.sha256);
   await click('#library-close');await until(()=>js('!document.querySelector("#library-dialog").open'),'close native archive');await openNotebook();await click('#mouse-notebook [data-note="'+noteId+'"]');await click('#mouse-notebook [data-note-view="preview"]');await minimize();
   report.checks.inputCorrection=await require('./mouse-665-input-smoke.cjs')({win,browser,pageId:config.pageId,native,clipboard,js,until,click,capture,chooseTheme,stableGrid,report,output:config.output});
   if(expectedVersion==='6.0.65')await require('./mouse-665-tools-smoke.cjs')({app,win,browser,extensions,config});
   if(expectedVersion==='6.0.65')await require('./mouse-665-capture-preservation-smoke.cjs')({app,win,browser,globalCapture,config,installed:report.installed,js,until,native,click,paste,chooseTheme});
  }else{
   const prior=JSON.parse(await fs.readFile(path.join(config.output,'notebook-write.json'),'utf8'));assert.equal(prior.passed,true);assert.notEqual(prior.pid,process.pid);assert.deepEqual(prior.source,config.source);assert.deepEqual(prior.execution,config.execution);assert.deepEqual(prior.after,report.before);
   const persistedRect=require('./mouse-notebook.cjs').preferences({rect:prior.checks.notebook.moved}).rect;assert.deepEqual(prior.checks.notebook.persistedRect,persistedRect);assert.deepEqual(report.before.ui.rect,persistedRect);
   report.fixture=prior.fixture;const noteId=prior.checks.notebook.id,archiveNoteId=prior.checks.archive.noteId;const restored=await openNotebook();assert.equal(restored.id,noteId);assert.equal(restored.title,config.title);assert.equal(restored.text,config.markdown);assert.deepEqual(restored.rect,persistedRect);assert.equal(restored.preview.heading,'Mouse 62 native notebook');await capture('restart-preview');
   await click('#mouse-notebook [data-note="'+archiveNoteId+'"]');const archiveNote=await readNotebook();assert.equal(archiveNote.text,config.editedArchiveText);assert.equal((await book.get(archiveNoteId)).sourceId,prior.fixture.textId);await capture('restart-archive-note');await click('#mouse-notebook [data-note="'+noteId+'"]');await minimize();
   const original=await archiveFile(prior.fixture.imageId,'notebook-read-original.png'),text=await archiveFile(prior.fixture.textId,'notebook-read-original.txt');assert.equal(original.sha256,prior.fixture.image.sha256);assert.equal(text.sha256,prior.fixture.text.sha256);assert.equal(archive.items.length,2);assert.ok(!archive.items.some(item=>item.id===prior.checks.archive.deletedId));
   report.checks.restart={separateProcess:true,writePid:prior.pid,restored,archiveNote,original,text,deletedCopyStayedDeleted:true};
  }
  await flush();report.after=await book.state();report.notes=await Promise.all(report.after.notes.map(note=>book.get(note.id)));report.archiveAfter=archive.state();assert.equal(report.archiveAfter.enabled,false);assert.equal(report.archiveAfter.count,2);assert.equal(archiveBefore.enabled,false);assert.equal(report.after.notes.length,2);
  if(mode==='write'){
   // Preserve the fractional DOM samples, but bind restart to the actual
   // integer rectangle that Notebook.preferences persists in notes.json.
   assert.deepEqual(report.after.ui.rect,require('./mouse-notebook.cjs').preferences({rect:report.checks.notebook.moved}).rect);
   report.checks.notebook.persistedRect={...report.after.ui.rect};
  }
  const layout=await js('(()=>{const m=MouseTest.model;return{desktopId:m.desktopId,tree:m.tree,slots:m.slots,active:m.active}})()');assert.deepEqual(layout,layoutBefore);report.checks.savedLayoutPreserved=true;
  await file('notebook-'+mode+'-profile.json',await fs.readFile(book.file),'actual isolated notes.json after flush');report.passed=true;await persist();console.log('MOUSE_662_NOTEBOOK_'+mode.toUpperCase()+'_PASS');
 }catch(error){
  report.failure={name:error.name,message:error.message,stack:error.stack};await persist();
  try{await failureDiagnostics();await persist();}catch(diagnosticError){console.error('MOUSE_662_NOTEBOOK_DIAGNOSTIC_FAILED',diagnosticError.name,diagnosticError.message);}
  console.error('MOUSE_662_NOTEBOOK_FAILED',mode,error.name,error.message);app.exit(1);return;
 }
 app.exit(0);
};
module.exports.fixtures={readCopiedText,readClipboardPNG,nativeSelectAllObserved};
