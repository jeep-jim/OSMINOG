'use strict';
// Real DownloadItems, native BrowserViews, clipboard/file IPC and the native
// screenshot editor. The global editor uses an explicitly synthetic input frame.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http'),{createHash}=require('node:crypto');
const {nativeHitTarget}=require('./mouse-smoke-hit-target.cjs');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),sha=buffer=>createHash('sha256').update(buffer).digest('hex');
async function until(fn,label){for(let n=0;n<360;n++){if(await fn())return;await sleep(25);}throw Error('Mouse630 feedback timeout: '+label);}
function downloadRowSample(id,filename,hitTarget){
 const dialog=document.querySelector('#library-dialog'),row=[...document.querySelectorAll('#library-rows .library-row')].find(node=>node.dataset.id===id),button=row?.querySelector('.library-file-open');
 const value={open:MouseTest.browsing.isOpen(),kind:dialog?.dataset.kind||'',id:row?.dataset.id||'',contentOnly:row?.classList.contains('library-content-only')===true,control:button?{tag:button.tagName,disabled:button.disabled,aria:button.getAttribute('aria-label'),title:button.title,hit:hitTarget(button,{})}:null};
 value.ready=!!(value.open&&value.kind==='downloads'&&value.id===id&&value.contentOnly&&value.control?.tag==='BUTTON'&&value.control.disabled===false&&value.control.aria===filename&&value.control.title===filename&&value.control.hit.ready===true);return value;
}
async function waitForDownloadRow({js,id,filename}){
 // Showing the sidebar precedes its unread acknowledgement and async list render.
 // Completed files expose their name through the action's accessible label and
 // title; the content-only row deliberately does not repeat that name as text.
 let value;await until(async()=>{value=await js(`(${downloadRowSample.toString()})(${JSON.stringify(id)},${JSON.stringify(filename)},${nativeHitTarget.toString()})`);return value.ready;},'downloads library renders the completed native item');return value;
}
function downloadPaneSample(id,tabId=''){
 const input=MouseTest.downloadUI.snapshot(),activity=input.items.find(item=>item.id===id),task=MouseTest.downloadUI.tasks().find(item=>item.taskId===id),owner=activity?.tabId||tabId,panel=MouseTest.progressUI.panels().find(value=>value.tabId===owner),pane=panel?.element;
 const rect=e=>{if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};},candidate=pane?.querySelector('.mouse-download-pill'),ids=candidate?JSON.parse(candidate.dataset.downloadIds):[],node=ids.includes(id)?candidate:null,button=document.querySelector('#downloads-button'),meter=node?.querySelector('[role=progressbar]'),badge=button.querySelector('.mouse-download-badge'),ariaNow=meter?.getAttribute('aria-valuenow');
 return{activity,task,ui:{placement:'bottom',viewport:{width:innerWidth,height:innerHeight},footer:{state:button.dataset.downloadState,count:Number(button.dataset.downloadCount),bounds:rect(button),unreadCount:Number(button.dataset.unreadCount),badgeColor:getComputedStyle(badge).backgroundColor,badgeHidden:badge.hidden},pill:node?{bounds:rect(node),hidden:node.hidden,ariaNow,value:ariaNow===null?'…':Math.floor(Number(ariaNow))+'%',state:task.phase,tabId:node.dataset.tabId,downloadIds:ids,count:Number(node.dataset.downloadCount),downloadState:node.dataset.downloadState,indeterminate:node.dataset.indeterminate==='true',text:node.textContent,trackColor:getComputedStyle(node).backgroundColor,fillColor:getComputedStyle(node.querySelector('.mouse-download-fill')).backgroundColor,radius:getComputedStyle(node).borderRadius}:null,pane:rect(pane),head:rect(pane?.querySelector('.pane-head')),slot:rect(panel?.content),dock:rect(candidate?.parentElement),activeWidgetCount:candidate?1:0,topDownloadCount:pane?.querySelectorAll('.mouse-pane-progress [data-source=download]').length||0}};
}
function downloadNativeBounds(slot,rounded){
 return{x:Math.round(slot.x),y:Math.round(slot.y),width:rounded?Math.round(slot.x+slot.width)-Math.round(slot.x):Math.round(slot.width),height:rounded?Math.round(slot.y+slot.height)-Math.round(slot.y):Math.round(slot.height)};
}
function assertDownloadPaneGeometry(ui,before,active){
 const near=(a,b,label)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1/64,label+': '+a+' vs '+b);
 assert.equal(ui.placement,'bottom');assert.equal(ui.topDownloadCount,0);assert.ok(ui.slot&&ui.pane&&before?.slot);
 for(const key of ['x','y','width'])near(ui.slot[key],before.slot[key],'The owning page retains '+key);
 if(active){
  const pill=ui.pill;assert.ok(pill&&!pill.hidden);assert.equal(ui.activeWidgetCount,1);near(pill.bounds.x,ui.pane.x,'Full-width pill left');near(pill.bounds.width,ui.pane.width,'Full-width pill width');near(pill.bounds.height,16,'Pill height');near(pill.bounds.y-(ui.slot.y+ui.slot.height),6,'Space below the owning page');near(pill.bounds.y+pill.bounds.height,ui.pane.y+ui.pane.height,'Pill ends at its own pane bottom');near(before.slot.height-ui.slot.height,22,'Only this page reserves 16px + 6px');assert.equal(pill.text,'');assert.equal(pill.radius,'999px');assert.equal(pill.trackColor,'rgb(83, 207, 139)');assert.equal(pill.fillColor,'rgb(7, 130, 60)');
 }else{
  assert.equal(ui.pill,null);assert.equal(ui.activeWidgetCount,0);assert.equal(ui.dock,null);near(ui.slot.height,before.slot.height,'Terminal event restores the full original page height');
 }
}
function copyFeedbackPlateau(sample,reference=null){
 const animations=sample?.badgeAnimations?.filter(animation=>animation.animationName==='mouse-capture-confirm')||[],animation=animations[0];
 if(sample?.state!=='copy'||sample.hidden!==false||sample.reducedMotion!==false||sample.animationName!=='mouse-capture-confirm'||Number(sample.badgeOpacity)<.99||!Number.isFinite(Number(sample.badgeOpacity))||!Number.isFinite(sample.sampledAt)||!Number.isFinite(sample.timeOrigin)||animations.length!==1||!Number.isFinite(animation.startTime)||!Number.isFinite(animation.currentTime)||animation.playState!=='running'||animation.timing?.duration!==1400||animation.currentTime<1400*.16||animation.currentTime>1400*.76)return false;
 if(!reference)return true;
 const previous=reference.badgeAnimations?.find(value=>value.animationName==='mouse-capture-confirm');
 return copyFeedbackPlateau(reference)&&sample.timeOrigin===reference.timeOrigin&&sample.sampledAt>=reference.sampledAt&&animation.startTime===previous.startTime&&animation.currentTime>=previous.currentTime;
}
function captureFeedbackSample(){
 const stage=document.querySelector('.capture-stage'),node=stage.querySelector('.capture-shutter-feedback'),badge=node.querySelector('.capture-feedback-badge'),blade=node.querySelector('.capture-shutter-blade'),r=badge.getBoundingClientRect(),style=getComputedStyle(badge),bladeStyle=getComputedStyle(blade);
 return{state:stage.dataset.captureFeedback||null,hidden:node.hidden,reducedMotion:matchMedia('(prefers-reduced-motion:reduce)').matches,badgeBounds:{x:r.x,y:r.y,width:r.width,height:r.height},viewport:{width:innerWidth,height:innerHeight},sampledAt:performance.now(),timeOrigin:performance.timeOrigin,badgeOpacity:style.opacity,badgeAnimations:badge.getAnimations().map(animation=>({animationName:animation.animationName||null,currentTime:animation.currentTime,startTime:animation.startTime,playState:animation.playState,timing:animation.effect.getComputedTiming()})),animationName:style.animationName,bladeAnimationName:bladeStyle.animationName,bladeDisplay:bladeStyle.display,bladeTransform:bladeStyle.transform};
}
function createDownloadFixture({known,requests,canRetry,canFinishKnown}){
 let brokenAttempts=0;
 return(req,res)=>{
  if(!req.url.startsWith('/download/')){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Mouse630 feedback fixture</title><body style="background:#e8edf4;color:#25354c"><h1>Download feedback fixture</h1><p>Local native test page.</p>');return;}
  const name=req.url.split('/').at(-1),unknown=name.includes('unknown'),broken=name==='retry'&&!canRetry();
  // A truncated HTTP body is resumable in Chromium. Reject its subsequent
  // native retry with an actual 404 so done(interrupted) is terminal, then
  // allow a fresh user-requested retry only after the UI error was observed.
  const terminal=broken&&brokenAttempts++>0,record={case:name,at:Date.now(),range:req.headers.range||null,status:terminal?404:200,sentBytes:0,aborted:false};requests.push(record);
  if(terminal){res.writeHead(404,{'Content-Type':'text/plain','Content-Length':0,'Cache-Control':'no-store'});res.end();return;}
  res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="mouse630-'+name+'.bin"','Accept-Ranges':'bytes','Cache-Control':'no-store',...(!unknown?{'Content-Length':known.length}:{})});
  let offset=0;const timer=setInterval(()=>{if(res.destroyed){clearInterval(timer);return;}if(offset>=262144&&(unknown||name==='known'&&!canFinishKnown()))return;const end=Math.min(known.length,offset+8192);res.write(known.subarray(offset,end));offset=end;record.sentBytes=offset;if(broken&&offset>=65536){clearInterval(timer);record.aborted=true;res.destroy();}else if(offset===known.length){clearInterval(timer);res.end();}},25);res.on('close',()=>clearInterval(timer));
 };
}
module.exports=async({app,win,browser,store,libraryService,privateMode,globalCapture})=>{
 const {dialog,clipboard,nativeImage}=require('electron');
 assert.equal(process.env.CI,'true');assert.ok(process.env.MOUSE_TEST_PROFILE);assert.equal(path.resolve(app.getPath('userData')),path.resolve(process.env.MOUSE_TEST_PROFILE));assert.equal(privateMode.current,null);
 const js=source=>win.webContents.executeJavaScript(source),frame=async()=>{await js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');};
 await js('MouseTest.desktopUI.close({immediate:true});MouseTest.browsing.close();MouseTest.save()');await store.queue;
 const original=await js('({preferences:MouseTest.prefs(),focusPane:MouseTest.model.focusPane,focusAI:MouseTest.model.focusAI,libraryOpen:MouseTest.model.libraryOpen})');
 const bank=browser.mouseDesktops.bank,savedBank=bank.snapshot(),originalIds=new Set(browser.tabs.keys()),savedShow=dialog.showSaveDialog,savedTestFrame=globalCapture.testFrame;
 const facts={version:app.getVersion(),platform:process.platform,arch:process.arch,source:'actual Electron DownloadItem events and capture/export IPC',downloads:{nativeEvents:[],events:[],files:[],screenshots:[],httpRequests:[]},capture:{},restored:false};
 const save=()=>fs.writeFile('mouse-630-feedback-evidence.json',JSON.stringify(facts,null,2)+'\n');
 const attaches=[],createdFiles=new Set(),globalLoadOverrides=new Map(),downloadBaselines=new Map(),known=Buffer.alloc(1048576,71);let server,root='',allowRetry=false,finishKnown=false,debugAttached=false,globalDebugAttached=false,globalEditor=null,editorHook=null,failed;
 const motionQuery='matchMedia("(prefers-reduced-motion:reduce)").matches',motionMedia=async(wc,value)=>{await wc.debugger.sendCommand('Emulation.setEmulatedMedia',value?{features:[{name:'prefers-reduced-motion',value}]}:{media:'',features:[]});return wc.executeJavaScript(motionQuery);};
 const normalFeedback=value=>{assert.equal(value.reducedMotion,false);assert.equal(value.animationName,'mouse-capture-confirm');assert.equal(value.bladeAnimationName,'mouse-capture-shutter');assert.notEqual(value.bladeDisplay,'none');assert.notEqual(value.bladeTransform,'none');};
 function attach(target,service,scope){
  const setup=(_event,item)=>{
   if(!item.getURL().startsWith(root+'/download/'))return;const name=new URL(item.getURL()).pathname.split('/').at(-1),file=path.join(app.getPath('userData'),'mouse630-'+scope+'-'+name+'.bin');item.setSavePath(file);createdFiles.add(file);
  };
  const observe=(_event,item)=>{
   if(!item.getURL().startsWith(root+'/download/'))return;const name=new URL(item.getURL()).pathname.split('/').at(-1),id=service.library.data.downloads.find(row=>row.url===item.getURL())?.id;
   assert.ok(id);const record=(event,nativeState)=>facts.downloads.nativeEvents.push({case:name,scope,event,nativeState,at:Date.now(),received:item.getReceivedBytes(),total:item.getTotalBytes(),activity:service.activity.snapshot().items.find(row=>row.id===id)});
   record('will-download','progressing');item.on('updated',(_e,state)=>record('updated',state));item.once('done',(_e,state)=>record('done',state));
  };
  target.session.prependListener('will-download',setup);target.session.on('will-download',observe);attaches.push(()=>{target.session.removeListener('will-download',setup);target.session.removeListener('will-download',observe);});
 }
 const rendererSample=async(id,tabId='')=>js(`(${downloadPaneSample.toString()})(${JSON.stringify(id)},${JSON.stringify(tabId)})`);
 async function sample(name,id,state,service=libraryService,target=browser){
  // Input, derived task and painted DOM are one renderer observation. Wait for
  // the actual native layout to acknowledge that observation before retaining it.
  let retained;
  await until(async()=>{
   await js('MouseTest.downloadUI.refresh()');const next=await rendererSample(id);if(!next.activity||!next.task||next.task.downloadState!==state)return false;
   const page=target.tabs.get(next.activity.tabId),native={tabId:next.activity.tabId,bounds:page?.bounds?{...page.bounds}:null};
   const slot=next.ui.slot,pill=next.ui.pill;if(!page?.visible||!slot||!native.bounds)return false;
   if(next.task.phase==='running'&&(!pill||pill.hidden||pill.bounds.width<=0||pill.bounds.height<=0))return false;
   if(next.task.phase!=='running'&&(pill||next.ui.activeWidgetCount))return false;
   const expected=downloadNativeBounds(slot,target.mouseRoundedPanes);if(!['x','y','width','height'].every(key=>native.bounds[key]===expected[key]))return false;
   retained={...next,native};return true;
  },name+' '+state+' renderer and native bounds');
  const {activity,task,ui:view,native}=retained;
  assert.ok(activity);assert.ok(task);assert.equal(task.privateMode,target.privateMode===true);assert.equal(task.tabId,activity.tabId);assert.equal(task.desk,activity.desk);
  const expected=state==='completed'?100:activity.total>0?Math.min(100,activity.received/activity.total*100):null;assert.equal(task.percent,expected);
  if(view.pill)assert.equal(view.pill.ariaNow,expected===null?null:String(expected));
  const before=downloadBaselines.get(id);assertDownloadPaneGeometry(view,before?.ui,task.phase==='running');
  if(task.phase!=='running')assert.deepEqual(native.bounds,before.native.bounds,'Terminal event restores the exact acknowledged native viewport');
  const event={case:name,state,at:Date.now(),activity,task,ui:view,native,before};facts.downloads.events.push(event);return event;
 }
 async function baseline(name,page,target=browser,restored=null){
  if(restored){assert.equal(restored.native?.tabId,page.id,'The closed library returns the same native owner');assert.equal(restored.activity?.tabId,page.id,'The completed download belongs to the returning page');assert.ok(['x','y','width','height'].every(key=>Number.isFinite(restored.ui?.slot?.[key])&&Number.isFinite(restored.native?.bounds?.[key])),'The completed scene has finite DOM and native bounds');}
  let before;await until(async()=>{const value=await rendererSample(null,page.id),bounds=page.bounds?{...page.bounds}:null;if(!value.ui.slot||!page.visible||!bounds||value.ui.activeWidgetCount)return false;const expected=downloadNativeBounds(value.ui.slot,target.mouseRoundedPanes);if(!['x','y','width','height'].every(key=>bounds[key]===expected[key]))return false;
   // close() removes the dialog before its queued close event hides the
   // divider. Native acknowledgement alone can therefore describe that gap.
   // Reuse this original deadline until the actual pre-library scene returns.
   if(restored&&!['x','y','width','height'].every(key=>Number.isFinite(value.ui.slot[key])&&Math.abs(value.ui.slot[key]-restored.ui.slot[key])<=1/64&&bounds[key]===restored.native.bounds[key]))return false;
   before={ui:value.ui,native:{tabId:page.id,bounds}};return true;},name+' original page viewport');return before;
 }
 async function start(name,page,service=libraryService,target=browser,restored=null){const before=await baseline(name,page,target,restored),ids=new Set(service.library.data.downloads.map(row=>row.id));page.view.webContents.downloadURL(root+'/download/'+name);let row;await until(()=>{row=service.library.data.downloads.find(item=>!ids.has(item.id)&&item.url===root+'/download/'+name);return row;},name+' native DownloadItem');downloadBaselines.set(row.id,before);return row;}
 async function picture(file,target=win){const image=await target.capturePage(),png=image.toPNG();await fs.writeFile(file,png);return{file,source:'BrowserWindow.capturePage',pixelSize:{width:png.readUInt32BE(16),height:png.readUInt32BE(20)},sha256:sha(png)};}
 const feedback=async(run=js)=>run(`(${captureFeedbackSample.toString()})()`);
 try{
  server=http.createServer(createDownloadFixture({known,requests:facts.downloads.httpRequests,canRetry:()=>allowRetry,canFinishKnown:()=>finishKnown}));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));root='http://127.0.0.1:'+server.address().port;attach(browser,libraryService,'normal');
  await js(`MouseTest.restorePane();MouseTest.changeLayout(1);MouseTest.model.aiOpen=false;MouseTest.applySide();MouseTest.openPage(${JSON.stringify(root+'/fixture')},MouseTest.model.active)`);
  let normalPage;await until(()=>{normalPage=[...browser.tabs.values()].find(page=>page.url===root+'/fixture'&&!page.loading);return normalPage?.visible;},'normal owner page');
  const first=await start('known',normalPage);await until(()=>first.received>0&&first.state==='progressing','actual known bytes');
  await js(`MouseNative.library('download',{id:${JSON.stringify(first.id)},action:'pause'})`);await sample('known',first.id,'paused');await js(`MouseNative.library('download',{id:${JSON.stringify(first.id)},action:'resume'})`);
  await until(()=>first.received===262144&&first.state==='progressing','known transfer reaches its real HTTP hold before screenshots');
  for(const theme of ['light','dark']){
   await js(`MouseTest.setTheme(${JSON.stringify(theme)})`);await frame();const event=await sample('known',first.id,'downloading'),visible=event.ui;assert.ok(visible.pill&&!visible.pill.hidden);assert.ok(visible.head&&visible.slot);assert.equal(visible.slot.y,event.before.ui.slot.y);assert.equal(visible.pill.bounds.y-visible.slot.y-visible.slot.height,6);
   facts.downloads.screenshots.push({...await picture('mouse-630-download-'+theme+'.png'),theme,case:'known',ui:visible,native:event.native});
  }
  finishKnown=true;await until(()=>first.state==='completed','known download done');const knownComplete=await sample('known',first.id,'completed');const downloaded=await fs.readFile(first.path);assert.ok(downloaded.equals(known));facts.downloads.files.push({case:'known',bytes:downloaded.length,sha256:sha(downloaded),expectedBytes:known.length,expectedSha256:sha(known)});
  // Access is a real click on the existing shell download control.
  const point=await js('(()=>{const r=document.querySelector("#downloads-button").getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()');win.focus();win.webContents.focus();for(const type of ['mouseMove','mouseDown','mouseUp'])win.webContents.sendInputEvent({type,...point,button:'left',clickCount:1});const libraryRow=await waitForDownloadRow({js,id:first.id,filename:'mouse630-known.bin'});assert.equal(libraryRow.id,first.id);assert.equal(libraryRow.control.aria,first.filename);await js('MouseTest.browsing.close()');
  const unknown=await start('unknown',normalPage,libraryService,browser,knownComplete);await until(()=>unknown.received>0,'unknown-size bytes');const unknownEvent=await sample('unknown',unknown.id,'downloading');assert.equal(unknownEvent.task.percent,null);assert.equal(unknownEvent.ui.pill.ariaNow,null);assert.equal(unknownEvent.ui.pill.hidden,false,'A new transfer creates its own bottom widget without a manual Next click');assert.ok(unknownEvent.ui.pill.bounds.width>0&&unknownEvent.ui.pill.bounds.height>0);await js(`MouseNative.library('download',{id:${JSON.stringify(unknown.id)},action:'cancel'})`);await until(()=>unknown.state==='cancelled','unknown cancel');await sample('unknown',unknown.id,'cancelled');
  const broken=await start('retry',normalPage);await until(()=>broken.state==='interrupted'&&!libraryService.live.has(broken.id),'network break followed by HTTP 404 terminates');const brokenRequests=facts.downloads.httpRequests.filter(row=>row.case==='retry');assert.ok(brokenRequests.some(row=>row.status===200&&row.aborted&&row.sentBytes>0));assert.ok(brokenRequests.some(row=>row.status===404));assert.ok(facts.downloads.nativeEvents.some(row=>row.case==='retry'&&row.event==='done'&&row.nativeState==='interrupted'));await sample('retry',broken.id,'error');const previous=new Set(libraryService.library.data.downloads.map(row=>row.id));const retryBefore=await baseline('retry',normalPage);allowRetry=true;await js(`MouseNative.library('download',{id:${JSON.stringify(broken.id)},action:'retry'})`);let retried;await until(()=>{retried=libraryService.library.data.downloads.find(row=>!previous.has(row.id)&&row.url===root+'/download/retry');return retried;},'explicit retry creates its own native item');downloadBaselines.set(retried.id,retryBefore);await until(()=>retried.state==='completed','retry succeeds');await sample('retry',retried.id,'completed');const retryData=await fs.readFile(retried.path);assert.ok(retryData.equals(known));facts.downloads.files.push({case:'retry',bytes:retryData.length,sha256:sha(retryData),expectedBytes:known.length,expectedSha256:sha(known)});
  console.log('MOUSE_630_DOWNLOAD_ACTIVITY_PASS');
  // Keep a live normal task while entering private mode: the private renderer
  // must expose only its own ephemeral Library/DownloadItem collection.
  const background=await start('normal-unknown',normalPage);await until(()=>background.received>0,'background download');await js(`MouseNative.library('download',{id:${JSON.stringify(background.id)},action:'pause'})`);const before=await js('MouseNative.library("download-activity")');
  await privateMode.toggle();await until(()=>js('document.documentElement.dataset.mouseReady==="true"'),'private shell ready');const current=privateMode.current;attach(current.browser,current.libraryService,'private');await js(`MouseTest.openPage(${JSON.stringify(root+'/private-fixture')},MouseTest.model.active)`);let privatePage;await until(()=>{privatePage=[...current.browser.tabs.values()].find(page=>page.url===root+'/private-fixture'&&!page.loading);return privatePage?.visible;},'private owner page');
  const privateRow=await start('private-unknown',privatePage,current.libraryService,current.browser);await until(()=>privateRow.received>0,'private native download');await sample('private-unknown',privateRow.id,'downloading',current.libraryService,current.browser);const privateDuring=await js('MouseNative.library("download-activity")'),privateTasks=await js('MouseTest.downloadUI.tasks()');assert.equal(privateDuring.privateMode,true);assert.ok(privateDuring.items.every(row=>row.id!==background.id));assert.ok(privateTasks.every(task=>task.privateMode===true));
  await js(`MouseNative.library('download',{id:${JSON.stringify(privateRow.id)},action:'cancel'})`);await until(()=>privateRow.state==='cancelled','private cancel');await sample('private-unknown',privateRow.id,'cancelled',current.libraryService,current.browser);await privateMode.toggle();await until(()=>js('document.documentElement.dataset.mouseReady==="true"'),'normal shell ready again');const normalAfter=await js('MouseNative.library("download-activity")');assert.equal(normalAfter.privateMode,false);assert.ok(!normalAfter.items.some(row=>row.id===privateRow.id));assert.deepEqual(current.libraryService.activity.snapshot().items,[]);facts.privacy={normalIds:before.items.map(item=>item.id),before,privateDuring,privateTasks,normalAfter,privateDisposed:current.libraryService.activity.snapshot()};
  await js(`MouseNative.library('download',{id:${JSON.stringify(background.id)},action:'cancel'})`);await until(()=>background.state==='cancelled','normal background cleanup');await sample('normal-unknown',background.id,'cancelled');console.log('MOUSE_630_PRIVATE_DOWNLOAD_SCOPE_PASS');
  facts.capture.motionMedia={before:await js(motionQuery),normal:null,restored:null};assert.equal(win.webContents.debugger.isAttached(),false);win.webContents.debugger.attach('1.3');debugAttached=true;facts.capture.motionMedia.normal=await motionMedia(win.webContents,'no-preference');assert.equal(facts.capture.motionMedia.normal,false);
  // DownloadItem cancellation precedes the renderer's removal of its 22px
  // reservation. Retain the acknowledged terminal layout and its presented
  // frame before starting the one guarded capture; never retry a changed scene.
  await frame();facts.capture.readiness={at:Date.now(),sampledAt:performance.now(),window:{id:win.id,bounds:win.getBounds(),contentBounds:win.getContentBounds(),contentSize:win.getContentSize()},shellWebContentsId:win.webContents.id,downloadId:background.id,pages:[...browser.tabs.values(),...browser.providers.values()].filter(page=>page.visible&&!page.view.webContents.isDestroyed()).map(page=>({id:page.id,webContentsId:page.view.webContents.id,url:page.view.webContents.getURL(),navigationEpoch:page.navigationEpoch||0,bounds:{...page.bounds},captureGeometry:structuredClone(page.captureGeometry),viewVisible:page.view.getVisible(),actualBounds:page.view.getBounds()}))};await save();
  await js('MouseTest.capture.open("browser")');facts.capture.acquired=await feedback();assert.equal(facts.capture.acquired.state,'capture');assert.equal(facts.capture.acquired.hidden,false);normalFeedback(facts.capture.acquired);assert.equal(browser.panels.length,0,'Native pages are hidden while the modal editor paints shutter feedback');
  await js('document.querySelector("#capture-all").click()');await until(()=>js('!document.querySelector(".capture-stage").dataset.captureFeedback'),'capture feedback expires');
  const canvas=Buffer.from((await js('MouseTest.capture.test.getCanvas().toDataURL("image/png")')).split(',')[1],'base64');facts.capture.before=await picture('mouse-630-capture-before.png');await fs.writeFile('mouse-630-export-canvas.png',canvas);
  const beforeImage=nativeImage.createFromBuffer(await fs.readFile(facts.capture.before.file)),beforePixels=beforeImage.toBitmap(),copyAttempt=facts.capture.copyAttempt={source:'one actual copy export and one BrowserWindow.capturePage during the natural CSS visibility plateau',mainTimeOrigin:performance.timeOrigin,copyStartedAt:performance.now()};
  const copyResult=await js('MouseTest.capture.test.exportImage("copy")');copyAttempt.copyResolvedAt=performance.now();copyAttempt.result=copyResult;
  // Wait for the existing animation's fully visible interval. Neither this
  // observer nor its watchdog restarts the cue or changes its 1400ms lifetime.
  copyAttempt.barrier=await js(`new Promise((resolve,reject)=>{const read=${captureFeedbackSample.toString()},plateau=${copyFeedbackPlateau.toString()},samples=[];let raf=0,done=false;const finish=(reason,before)=>{if(done)return;done=true;cancelAnimationFrame(raf);clearTimeout(timer);resolve({reason,before,samples});},timer=setTimeout(()=>{try{finish('observation-timeout',read());}catch(error){reject(error);}},1500);function tick(){try{const current=read();if(samples.length<128)samples.push(current);if(plateau(current))return finish('plateau',current);const animation=current.badgeAnimations.find(value=>value.animationName==='mouse-capture-confirm');if(current.state!=='copy'||current.hidden)return finish('cue-ended',current);if(animation?.currentTime>1400*.76)return finish('plateau-missed',current);raf=requestAnimationFrame(tick);}catch(error){done=true;clearTimeout(timer);reject(error);}}tick();})`);
  const copiedFeedback=copyAttempt.barrier.before;if(copyAttempt.barrier.reason!=='plateau'||!copyFeedbackPlateau(copiedFeedback)){await save();assert.fail('Copy confirmation did not reach its natural visibility plateau: '+copyAttempt.barrier.reason);}
  copyAttempt.requestedAt=performance.now();const capturedImage=await win.capturePage();copyAttempt.receivedAt=performance.now();copyAttempt.after=await feedback();copyAttempt.afterSampledAt=performance.now();
  // This second DOM observation is immediately after the native readback,
  // before PNG encoding, disk writes or clipboard reads can consume the cue.
  const copiedPng=capturedImage.toPNG();copyAttempt.encodedAt=performance.now();const copiedFrame={file:'mouse-630-capture-feedback.png',source:'BrowserWindow.capturePage',pixelSize:{width:copiedPng.readUInt32BE(16),height:copiedPng.readUInt32BE(20)},sha256:sha(copiedPng),requestedAt:copyAttempt.requestedAt,receivedAt:copyAttempt.receivedAt,encodedAt:copyAttempt.encodedAt,mainTimeOrigin:copyAttempt.mainTimeOrigin};copyAttempt.frame=copiedFrame;await fs.writeFile(copiedFrame.file,copiedPng);
  const afterImage=nativeImage.createFromBuffer(copiedPng),afterPixels=afterImage.toBitmap(),size=afterImage.getSize(),viewport=copiedFeedback.viewport,r=copiedFeedback.badgeBounds,sx=size.width/viewport.width,sy=size.height/viewport.height,region={x:Math.max(0,Math.floor(r.x*sx)),y:Math.max(0,Math.floor(r.y*sy)),width:Math.min(size.width-Math.floor(r.x*sx),Math.ceil(r.width*sx)),height:Math.min(size.height-Math.floor(r.y*sy),Math.ceil(r.height*sy))};let changedPixels=0;
  for(let y=region.y;y<region.y+region.height;y++)for(let x=region.x;x<region.x+region.width;x++){const offset=(y*size.width+x)*4;if(beforePixels[offset]!==afterPixels[offset]||beforePixels[offset+1]!==afterPixels[offset+1]||beforePixels[offset+2]!==afterPixels[offset+2])changedPixels++;}Object.assign(copyAttempt,{changedPixels,changedRegion:region,changedRegionUnits:'pixels',changedTolerance:0,changedAlgorithm:'any RGB channel differs'});
  const clip=(await clipboard.read()).find(item=>item.types.includes('image/png')),clipData=clip?Buffer.from(await(await clip.getType('image/png')).arrayBuffer()):null;if(clipData)await fs.writeFile('mouse-630-export-clipboard.png',clipData);
  facts.capture.copied={result:copyResult,canvasFile:'mouse-630-export-canvas.png',clipboardFile:clipData?'mouse-630-export-clipboard.png':null,canvasSha256:sha(canvas),clipboardSha256:clipData?sha(clipData):null,canvasBitmapSha256:sha(nativeImage.createFromBuffer(canvas).toBitmap()),clipboardBitmapSha256:clipData?sha(nativeImage.createFromBuffer(clipData).toBitmap()):null,feedback:copiedFeedback,frame:copiedFrame,changedPixels,changedRegion:region,changedRegionUnits:'pixels',changedTolerance:0,changedAlgorithm:'any RGB channel differs'};
  await save();assert.ok(copyFeedbackPlateau(copyAttempt.after,copiedFeedback),'The same copy animation remains naturally visible through the single native readback');assert.equal(copiedFeedback.state,'copy');assert.equal(copiedFeedback.hidden,false);normalFeedback(copiedFeedback);assert.deepEqual(beforeImage.getSize(),size);assert.ok(changedPixels>20,'Actual rendered confirmation changes pixels outside the exported bitmap');assert.ok(clip);assert.ok(nativeImage.createFromBuffer(clipData).toBitmap().equals(nativeImage.createFromBuffer(canvas).toBitmap()));
  const pngFile=path.join(app.getPath('userData'),'mouse630-capture.png');createdFiles.add(pngFile);dialog.showSaveDialog=async()=>({canceled:false,filePath:pngFile});const savedResult=await js('MouseTest.capture.test.exportImage("save")'),savedFeedback=await feedback(),savedPng=await fs.readFile(pngFile);assert.ok(savedPng.equals(canvas));assert.equal(savedFeedback.state,'save');normalFeedback(savedFeedback);await fs.writeFile('mouse-630-export-saved.png',savedPng);facts.capture.saved={result:savedResult,savedFile:'mouse-630-export-saved.png',canvasSha256:sha(canvas),fileSha256:sha(savedPng),feedback:savedFeedback};
  dialog.showSaveDialog=async()=>({canceled:true});const cancelledResult=await js('MouseTest.capture.test.exportImage("save")');facts.capture.cancelled={result:cancelledResult,feedback:await feedback()};assert.equal(cancelledResult.canceled,true);assert.equal(facts.capture.cancelled.feedback.state,null);
  dialog.showSaveDialog=async()=>{throw Error('Mouse630 deliberate export failure');};const failedResult=await js('MouseTest.capture.test.exportImage("save")');facts.capture.failed={result:failedResult,feedback:await feedback()};assert.match(failedResult.error,/deliberate export failure/);assert.equal(facts.capture.failed.feedback.state,null);dialog.showSaveDialog=savedShow;
  assert.equal(await motionMedia(win.webContents,'reduce'),true);await js('MouseTest.capture.test.exportImage("copy")');const reduced=await feedback();facts.capture.reducedMotion={matches:await js(motionQuery),...reduced};assert.equal(facts.capture.reducedMotion.matches,true);assert.equal(reduced.animationName,'none');assert.equal(reduced.bladeDisplay,'none');
  await js('document.querySelector("#capture-close").click()');await until(()=>js('!MouseTest.capture.isOpen()'),'capture closes');
  assert.equal(globalCapture.editor,null,'The CI global editor starts closed');
  facts.capture.global={source:'synthetic input frame, real native editor and export IPC',motionMedia:{before:null,normal:null,restored:null},editorHook:[]};
  // The editor is a different WebContents. Measure its untouched hidden blank
  // document, then apply normal motion before loading its actual UI, so the
  // first acquisition cue is tested without replaying or fabricating feedback.
  editorHook=(_event,created)=>{
   if(created===win)return;
   if(facts.capture.global.editorHook.length<20)facts.capture.global.editorHook.push({event:'created',id:created.id});
   const loadURL=created.loadURL;globalLoadOverrides.set(created,loadURL);
   created.loadURL=async function(...args){
    this.loadURL=loadURL;globalLoadOverrides.delete(this);const captureEntry=args[0]===globalCapture.editorEntry,owner=globalCapture.editor===this;
    if(facts.capture.global.editorHook.length<20)facts.capture.global.editorHook.push({event:'load',id:this.id,captureEntry,owner});
    if(!captureEntry||!owner)return loadURL.apply(this,args);
    app.removeListener('browser-window-created',editorHook);editorHook=null;globalEditor=this;
    for(const [other,originalLoad]of globalLoadOverrides)if(!other.isDestroyed())other.loadURL=originalLoad;globalLoadOverrides.clear();
    await loadURL.call(this,'about:blank');facts.capture.global.motionMedia.before=await this.webContents.executeJavaScript(motionQuery);assert.equal(this.webContents.debugger.isAttached(),false);this.webContents.debugger.attach('1.3');globalDebugAttached=true;facts.capture.global.motionMedia.normal=await motionMedia(this.webContents,'no-preference');assert.equal(facts.capture.global.motionMedia.normal,false);return loadURL.apply(this,args);
   };
  };app.on('browser-window-created',editorHook);
  globalCapture.testFrame={base:'data:image/png;base64,'+canvas.toString('base64'),width:nativeImage.createFromBuffer(canvas).getSize().width,height:nativeImage.createFromBuffer(canvas).getSize().height,layers:[],kind:'screen'};await globalCapture.request();const editor=globalCapture.editor;assert.ok(editor?.isVisible());assert.equal(editor,globalEditor);const ej=source=>editor.webContents.executeJavaScript(source),initialFeedback=await feedback(ej);assert.equal(initialFeedback.state,'capture');normalFeedback(initialFeedback);await ej('document.querySelector("#capture-all").click()');dialog.showSaveDialog=async()=>({canceled:false,filePath:pngFile});await ej('MouseCaptureTest.test.exportImage("save")');const saveFeedback=await feedback(ej);assert.equal(saveFeedback.state,'save');normalFeedback(saveFeedback);Object.assign(facts.capture.global,{initialFeedback,saveFeedback});
  assert.equal(await motionMedia(editor.webContents,'reduce'),true);await ej('MouseCaptureTest.test.exportImage("copy")');facts.capture.global.reducedMotion={matches:await ej(motionQuery),...await feedback(ej)};assert.equal(facts.capture.global.reducedMotion.matches,true);assert.equal(facts.capture.global.reducedMotion.animationName,'none');assert.equal(facts.capture.global.reducedMotion.bladeDisplay,'none');facts.capture.global.motionMedia.restored=await motionMedia(editor.webContents,null);assert.equal(facts.capture.global.motionMedia.restored,facts.capture.global.motionMedia.before);editor.webContents.debugger.detach();globalDebugAttached=false;editor.close();await until(()=>!globalCapture.editor,'global editor closes');dialog.showSaveDialog=savedShow;
  console.log('MOUSE_630_CAPTURE_FEEDBACK_PASS');
 }catch(error){failed=error;facts.error={message:error.message,stack:error.stack};await picture('mouse-630-feedback-failure.png').catch(()=>{});throw error;}
 finally{
  let motionCleanupError;
  dialog.showSaveDialog=savedShow;globalCapture.testFrame=savedTestFrame;if(editorHook)app.removeListener('browser-window-created',editorHook);for(const [editor,loadURL]of globalLoadOverrides)if(!editor.isDestroyed())editor.loadURL=loadURL;globalLoadOverrides.clear();
  try{if(globalDebugAttached&&globalEditor&&!globalEditor.isDestroyed()){facts.capture.global.motionMedia.restored=await motionMedia(globalEditor.webContents,null);assert.equal(facts.capture.global.motionMedia.restored,facts.capture.global.motionMedia.before);}}catch(error){motionCleanupError=error;}finally{if(globalDebugAttached&&globalEditor&&!globalEditor.isDestroyed())globalEditor.webContents.debugger.detach();if(globalCapture.editor&&!globalCapture.editor.isDestroyed())globalCapture.editor.close();}
  try{if(debugAttached){facts.capture.motionMedia.restored=await motionMedia(win.webContents,null);assert.equal(facts.capture.motionMedia.restored,facts.capture.motionMedia.before);}}catch(error){motionCleanupError=motionCleanupError||error;}finally{if(debugAttached)win.webContents.debugger.detach();}
  if(motionCleanupError)facts.motionCleanupError={message:motionCleanupError.message,stack:motionCleanupError.stack};
  try{
   if(privateMode.current)await privateMode.toggle();await js('document.querySelector("#capture-dialog[open]")?.close();MouseTest.desktopUI.close({immediate:true});MouseTest.browsing.close()');
   for(const item of libraryService.live.values())if(item.getURL().startsWith(root+'/download/'))item.cancel();for(const cleanup of attaches)cleanup();
   for(const id of [...browser.tabs.keys()])if(!originalIds.has(id))await browser.command('close',{id});await js('globalThis.MouseFlush?.()');Object.assign(bank,new(require('./mouse-desktops.cjs').DesktopBank)(savedBank,original.preferences));browser.emit();
   await js(`(async()=>{const initial=await MouseNative.init();Object.assign(MouseTest.model,${JSON.stringify(original.preferences)},{focusPane:${JSON.stringify(original.focusPane)},focusAI:${JSON.stringify(original.focusAI)},libraryOpen:${JSON.stringify(original.libraryOpen)}});MouseTest.model.state=initial.state;MouseTest.setTheme(${JSON.stringify(original.preferences.theme)});MouseTest.renderTree();MouseTest.renderAISites();MouseTest.applySide();await MouseTest.save();MouseTest.requestLayout();})()`);await browser.save();await store.queue;assert.deepEqual(bank.snapshot(),savedBank);assert.deepEqual([...browser.tabs.keys()].sort(),[...originalIds].sort());
   libraryService.library.data.downloads=libraryService.library.data.downloads.filter(row=>!row.url?.startsWith(root+'/download/'));libraryService.activity.clear();await libraryService.flush();await js('MouseTest.downloadUI.refresh()');for(const file of createdFiles){await fs.unlink(file).catch(()=>{});await fs.unlink(file+'.crdownload').catch(()=>{});}facts.restored=true;
  }catch(error){facts.cleanupError={message:error.message,stack:error.stack};if(!failed)throw error;}
  finally{server?.closeAllConnections();server?.close();await save();}
  if(motionCleanupError&&!failed)throw motionCleanupError;
 }
};
module.exports.createDownloadFixture=createDownloadFixture;
module.exports.copyFeedbackPlateau=copyFeedbackPlateau;
module.exports.waitForDownloadRow=waitForDownloadRow;
module.exports.downloadRowSample=downloadRowSample;
module.exports.downloadPaneSample=downloadPaneSample;
module.exports.downloadNativeBounds=downloadNativeBounds;
module.exports.assertDownloadPaneGeometry=assertDownloadPaneGeometry;
