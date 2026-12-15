'use strict';
// Test-only helpers for the isolated 6.0.31 installed-app process. No public
// service, user profile or external account is involved in these HTTP fixtures.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const {screen,nativeImage}=require('electron');
const {screenCropGeometry,cornerBackground}=require('./mouse-628-ui-smoke.cjs');
const {staticShellReadback,staticThemeProbe,nativeStaticFrameMatch}=require('./mouse-smoke-frames.cjs');
const clone=value=>structuredClone(value);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const colorFor=(index,part)=>[40+(index*47+part*101)%160,55+(index*71+part*37)%150,65+(index*29+part*83)%140];
const pageRegion={top:78,height:34};

function containsRect(outer,inner){
 return [outer,inner].every(rect=>rect&&['x','y','width','height'].every(key=>Number.isFinite(rect[key]))&&rect.width>0&&rect.height>0)&&inner.x>=outer.x&&inner.y>=outer.y&&inner.x+inner.width<=outer.x+outer.width&&inner.y+inner.height<=outer.y+outer.height;
}
function fixtureWindowBounds(work,minimum){
 assert.ok(work&&['x','y','width','height'].every(key=>Number.isFinite(work[key]))&&work.width>0&&work.height>0,'Actual display work area is finite and positive');
 assert.ok(Array.isArray(minimum)&&minimum.length===2&&minimum.every(value=>Number.isFinite(value)&&value>=0),'Actual BrowserWindow minimum is available');
 const area={x:Math.ceil(work.x),y:Math.ceil(work.y),width:Math.floor(work.x+work.width)-Math.ceil(work.x),height:Math.floor(work.y+work.height)-Math.ceil(work.y)};
 assert.ok(area.width>=minimum[0]&&area.height>=minimum[1],'Display work area must contain the actual BrowserWindow minimum: '+JSON.stringify({work,minimum}));
 const width=Math.max(1,minimum[0],Math.min(1200,area.width-8)),height=Math.max(1,minimum[1],Math.min(820,area.height-8));
 const bounds={x:area.x+Math.min(4,Math.floor((area.width-width)/2)),y:area.y+Math.min(4,Math.floor((area.height-height)/2)),width,height};
 assert.ok(containsRect(work,bounds),'Requested fixture window remains inside the actual display work area');return bounds;
}

async function bounded(operation,ms,label){
 let timer;
 try{return await Promise.race([Promise.resolve(operation),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Mouse631 timeout: '+label+' ('+ms+' ms)')),ms);})]);}
 finally{clearTimeout(timer);}
}

function closeFixtureServer(server){
 // Call only after the owned pages and assertions have finished. Chromium can
 // leave a preconnected socket with no HTTP request; server.close alone waits
 // for that socket and can exhaust the native proof's unchanged deadline.
 return new Promise((resolve,reject)=>{
  server.close(error=>error?reject(error):resolve());
  // Stop accepting first so no new connection can race the final cleanup.
  // This affects this fixture server only, never a browser session or service.
  server.closeAllConnections();
 });
}

function recordFixtureResponse(receipt,response){
 receipt.requests=Math.min(99,(receipt.requests||0)+1);let finished=false;
 response.once('finish',()=>{finished=true;receipt.finished=Math.min(99,(receipt.finished||0)+1);receipt.status=response.statusCode;});
 response.once('close',()=>{if(!finished)receipt.aborted=Math.min(99,(receipt.aborted||0)+1);});
}

// Optional, passive diagnostics for one owned loopback navigation. Capture the
// new contents before make() calls loadURL; publish only the returned owner's
// record. No URL, renderer evaluation, response body or persistent observer.
function observeFixtureLoad({app,browser,url,index,requests=()=>({}),emit=row=>console.error('MOUSE_NATIVE_HTTP_LOAD '+JSON.stringify(row))}){
 const expected=new URL(url);
 assert.ok(expected.protocol==='http:'&&expected.hostname==='127.0.0.1'&&expected.port&&
  !expected.username&&!expected.password&&!expected.search&&!expected.hash&&Number.isInteger(index)&&index>0&&index<=100&&expected.pathname==='/page/'+index+'/');
 const original=browser.make,descriptor=Object.getOwnPropertyDescriptor(browser,'make'),candidates=new Map();
 let making=false,stopped=false,selected=null,page=null,resultMatchesCreated=false;
 const read=fn=>{try{return fn();}catch{return null;}};
 const code=value=>String(value||'').slice(0,1024).match(/\bERR_[A-Z0-9_]{1,64}\b/)?.[0]||'';
 const classify=value=>{
  if(value===url)return 'expected';if(!value)return 'empty';if(value==='about:blank')return 'about-blank';
  try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)?u.hostname==='127.0.0.1'?'other-loopback':'other-http':'other-scheme';}catch{return 'invalid';}
 };
 const detach=row=>{for(const [name,fn]of row.listeners)row.wc.removeListener(name,fn);row.listeners=[];};
 function observe(wc,creationEventObserved){
  const row={wc,creationEventObserved,listeners:[],events:[],failedLoad:null,preloadError:null,rendererGone:null};candidates.set(wc,row);
  const record=(event,detail={})=>{row.events.push({event,...detail});if(row.events.length>16)row.events.shift();};
  const on=(name,fn)=>{wc.on(name,fn);row.listeners.push([name,fn]);};
  for(const event of ['did-start-loading','did-stop-loading','did-finish-load','destroyed'])on(event,()=>record(event));
  for(const event of ['did-start-navigation','did-redirect-navigation'])on(event,(_e,next,inPlace,main)=>{
   if(main)record(event,{urlMatches:next===url,urlClass:classify(next),inPlace:!!inPlace});
  });
  on('did-navigate',(_e,next,status)=>record('did-navigate',{urlMatches:next===url,urlClass:classify(next),status:Number.isInteger(status)&&status>=0&&status<=999?status:null}));
  for(const event of ['did-fail-load','did-fail-provisional-load'])on(event,(_e,errorCode,description,next,main)=>{
   if(!main)return;row.failedLoad={event,code:Number.isInteger(errorCode)?errorCode:null,errorCode:code(description),urlMatches:next===url,urlClass:classify(next)};record(event,row.failedLoad);
  });
  on('preload-error',(_e,_path,error)=>{row.preloadError={errorCode:code(error?.code),name:['Error','TypeError','SyntaxError','ReferenceError'].includes(error?.name)?error.name:'other'};record('preload-error',row.preloadError);});
  on('render-process-gone',(_e,detail)=>{row.rendererGone={reason:['clean-exit','abnormal-exit','killed','crashed','oom','launch-failed','integrity-failure'].includes(detail?.reason)?detail.reason:'other',exitCode:Number.isInteger(detail?.exitCode)?detail.exitCode:null};record('render-process-gone',row.rendererGone);});
  return row;
 }
 function created(_event,wc){
  if(!making||stopped||read(()=>wc.session)!==browser.session||candidates.has(wc)||candidates.size>=4)return;
  observe(wc,true);
 }
 function select(value){
  page=value;const wc=read(()=>value.view.webContents);
  // Constructor notification may precede session availability. The exact
  // returned owner's current state is still useful; do not invent its history.
  selected=candidates.get(wc)||(wc?observe(wc,false):null);
  for(const row of candidates.values())if(row!==selected)detach(row);
 }
 function make(...args){
  const owned=!stopped&&this===browser&&args[0]===url&&args[1]===browser.project&&args[2]!==true,previous=making;
  if(owned)making=true;
  try{const value=Reflect.apply(original,this,args);if(owned)select(value);return value;}
  finally{making=previous;}
 }
 app.on('web-contents-created',created);browser.make=make;
 function report(phase){
  try{
   const wc=selected?.wc,alive=!!wc&&read(()=>!wc.isDestroyed())===true,current=alive?read(()=>wc.getURL()):null;
   const http=read(requests)||{},count=key=>Number.isInteger(http[key])?Math.max(0,Math.min(99,http[key])):0;
   emit({phase,index,contentsObserved:!!wc,creationEventObserved:selected?.creationEventObserved||false,webContentsId:Number.isInteger(wc?.id)?wc.id:null,
    resultMatchesCreated,samePage:!!page&&browser.tabs.get(page.id)===page,sameContents:!!wc&&read(()=>page.view.webContents===wc)===true,
    loading:page?!!page.loading:null,errorPresent:page?!!page.error:null,errorCode:code(page?.error),
    urlMatches:current===url,urlClass:classify(current),destroyed:wc?!alive:null,
    nativeLoading:alive?read(()=>wc.isLoading()):null,nativeMainFrameLoading:alive?read(()=>wc.isLoadingMainFrame()):null,
    http:{requests:count('requests'),finished:count('finished'),aborted:count('aborted'),status:Number.isInteger(http.status)&&http.status>=100&&http.status<=599?http.status:null},
    failedLoad:selected?.failedLoad||null,preloadError:selected?.preloadError||null,rendererGone:selected?.rendererGone||null,events:selected?.events||[]});
  }catch{ /* A diagnostic must never replace the original native failure. */ }
 }
 return {bind(value){resultMatchesCreated=value===page;},report,stop(){
  if(stopped)return;stopped=true;app.removeListener('web-contents-created',created);
  if(browser.make===make){if(descriptor)Object.defineProperty(browser,'make',descriptor);else delete browser.make;}
  for(const row of candidates.values())detach(row);
 }};
}

async function* captureAttempts(begin,{now=()=>performance.now(),wait=sleep}={}){
 // Native tooltip dismissal can still be compositing after pointer parking.
 // Spread failed frames over the existing acquisition-start window. A passing
 // frame exits immediately; each acquisition keeps its own original timeout.
 for(let sequence=1;sequence<=10&&now()-begin<4000;sequence++){
  const delay=begin+(sequence-1)*400-now();if(delay>0)await wait(delay);
  if(now()-begin>=4000)break;
  yield sequence;
 }
}

function pageHTML(index,{slowImage=false}={}){
 const token=randomUUID(),colors=[colorFor(index,0),colorFor(index,1)];
 return `<!doctype html><html><head><meta charset="utf-8"><title>Mouse631 page ${index}</title>
 <style>html{background:#f3f0e8;color:#17242d;font:14px system-ui}body{margin:0;min-height:1800px}header{position:fixed;inset:0 0 auto;background:#f3f0e8;padding:7px 14px;height:60px;box-sizing:border-box}h1{font-size:15px;margin:0 0 5px}input{width:75%;box-sizing:border-box}.region{position:fixed;top:${pageRegion.top}px;width:36%;height:${pageRegion.height}px;border:0}#region-a{left:8%;background:rgb(${colors[0]})}#region-b{left:56%;background:rgb(${colors[1]})}main{padding:140px 20px 0}p{max-width:48em;line-height:1.5}#site-progress{position:fixed;left:8%;top:120px;width:84%;height:14px}#stream-status{position:fixed;left:8%;top:142px;font-size:11px;background:#f3f0e8}</style></head><body>
 <header><h1>Desktop fixture · live page ${index}</h1><input id="field" aria-label="Preserved form value" value="initial-${index}"></header>
 <div id="region-a" class="region" aria-label="Page ${index} first content region"></div><div id="region-b" class="region" aria-label="Page ${index} second content region"></div>
 <main><p>This is an owned local test document with a real renderer, form state, cookie and scrolling content. Page ${index} must stay alive while other desktops are visible.</p><p id="ordinary-busy" aria-busy="true">An ordinary busy region is not a browser task.</p><progress id="ordinary-progress" max="100" value="23"></progress></main><output id="stream-status">No stream started</output>
 ${slowImage?'<img src="/hold-image" width="1" height="1" alt="">':''}
 <script>
 globalThis.mouse631={index:${index},identity:${JSON.stringify(token)},ticks:0,stream:null};
 document.cookie='mouse631_${index}=${token}; SameSite=Lax; Path=/page/${index}/';
 setInterval(()=>{mouse631.ticks++;},100);
 globalThis.mouse631Stream=async function(id){
   if(mouse631.stream)throw Error('Fixture stream must never restart');
   const state=mouse631.stream={id,requests:1,chunks:[],done:false,error:null,startedAt:performance.now()};
   const status=document.querySelector('#stream-status');
   try{
     await browser.setProgress(null,'Owned HTTP stream '+id,{taskId:'stream-'+id,phase:'running'});
     const response=await fetch('/stream/'+id);if(!response.ok)throw Error('Stream HTTP '+response.status);
     const reader=response.body.getReader(),decoder=new TextDecoder();let text='';
     for(;;){const next=await reader.read();if(next.done)break;text+=decoder.decode(next.value,{stream:true});let end;
       while((end=text.indexOf('\\n'))>=0){const line=text.slice(0,end);text=text.slice(end+1);if(!line)continue;const item=JSON.parse(line);if(item.done){state.expected=item.count;state.done=true;state.finishedAt=performance.now();await browser.setProgress(100,'Owned HTTP stream complete',{taskId:'stream-'+id,phase:'completed'});}else{state.chunks.push(item.value);status.textContent='Received '+state.chunks.length+' chunks · '+id;}}
     }
     if(!state.done||state.chunks.length!==state.expected)throw Error('Incomplete stream');
   }catch(error){state.error=String(error.message);}
 };
 </script></body></html>`;
}

async function createFixture(ctx,name,budgetMs){
 const {app,win,browser,store,globalCapture}=ctx;
 assert.equal(process.env.CI,'true');assert.ok(process.env.MOUSE_TEST_PROFILE);
 assert.equal(path.resolve(app.getPath('userData')),path.resolve(process.env.MOUSE_TEST_PROFILE));
 const started=performance.now(),deadline=started+budgetMs,created=[],bank=browser.mouseDesktops.bank;
 const js=source=>bounded(win.webContents.executeJavaScript(source),12000,name+' shell JS');
 const pageJS=(record,source)=>bounded(record.page.view.webContents.executeJavaScript(source),12000,name+' page '+record.index+' JS');
 const originalBounds=win.getBounds(),fullscreen=win.isFullScreen(),maximized=win.isMaximized();
 await js('MouseTest.desktopUI.close({immediate:true});MouseTest.save()');await store.queue;
 const original=await js('({preferences:MouseTest.prefs(),focusPane:MouseTest.model.focusPane,focusAI:MouseTest.model.focusAI,libraryOpen:MouseTest.model.libraryOpen})');
 const savedBank=bank.snapshot(),originalPages=new Map([...browser.tabs.values()].map(page=>[page.id,{page,wc:page.view.webContents,url:page.view.webContents.getURL(),epoch:page.navigationEpoch||0}]));
 async function until(check,label,ms=10000){
  const limit=Math.min(deadline,performance.now()+ms);let last;
  do{last=await check();if(last)return last;await sleep(25);}while(performance.now()<limit);
  throw Error('Mouse631 '+name+' timeout: '+label);
 }
 const frame=()=>js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
 if(fullscreen){win.setFullScreen(false);await until(()=>!win.isFullScreen(),'leave fullscreen');}
 if(maximized)win.unmaximize();
 await js('MouseTest.restorePane();MouseNative.window("pane-restore")');
 const geometryFile='mouse-631-'+name+'-geometry.json',geometry={version:app.getVersion(),name,requiredPageRegionBottom:pageRegion.top+pageRegion.height};
 async function recordGeometry(phase){
  const display=screen.getDisplayMatching(win.getBounds());Object.assign(geometry,{phase,display:{id:display.id,bounds:clone(display.bounds),workArea:clone(display.workArea),scaleFactor:display.scaleFactor},minimumSize:win.getMinimumSize(),windowBounds:win.getBounds(),contentBounds:win.getContentBounds()});
  await fs.writeFile(geometryFile,JSON.stringify(geometry,null,2)+'\n');return clone(geometry);
 }
 await recordGeometry('before-fit');
 try{geometry.requestedBounds=fixtureWindowBounds(geometry.display.workArea,geometry.minimumSize);}
 catch(error){await recordGeometry('fit-rejected');error.message+='; native geometry: '+JSON.stringify(geometry);throw error;}
 win.setBounds(geometry.requestedBounds);
 app.focus({steal:true});win.show();win.focus();await until(()=>win.isFocused(),'native fixture window focus');await frame();
 await recordGeometry('fitted');
 assert.ok(containsRect(geometry.display.workArea,geometry.windowBounds)&&containsRect(geometry.display.workArea,geometry.contentBounds),'Actual fixture window and content fit the work area: '+JSON.stringify(geometry));

 async function switchDesk(id,options){
  assert.ok(bank.items.some(item=>item.id===id),'Only an existing owned desktop is selected');
  await bounded(js(`MouseTest.switchDesktop(${JSON.stringify(id)},false,${JSON.stringify(options||{})})`),12000,'switch '+id);
  await until(()=>js(`!MouseTest.model.switching&&MouseTest.model.desktopId===${JSON.stringify(id)}`),'settled desktop '+id);
  assert.equal(bank.active,id);
 }
 async function preparePage(record){
  const index=record.index;
  await until(()=>pageJS(record,'!!globalThis.mouse631'),'real page script '+index+' runs',15000);
  await pageJS(record,`document.querySelector('#field').value=${JSON.stringify('preserved-'+index+'-данные')};scrollTo(0,${130+index});true`);
  await until(()=>pageJS(record,`scrollY===${130+index}`),'page '+index+' scroll state');
  record.before=await identity(record);return record;
 }
 async function open(url,index,{waitLoad=true,prepare=true,diagnostics=null}={}){
  const observed=diagnostics?observeFixtureLoad({...diagnostics,app,browser,url,index}):null;let record;
  try{
   observed?.report('start');
   const result=await browser.command('open',{url,lane:'main'});record={id:result.id,index,desk:bank.active,page:browser.get(result.id)};created.push(record);
   observed?.bind(record.page);observed?.report('opened');
   if(waitLoad)await until(()=>!record.page.loading&&!record.page.error&&record.page.view.webContents.getURL()===url,'HTTP page '+index+' loads',15000);
   observed?.report(waitLoad?'loaded':'wait-skipped');
  }catch(error){observed?.report('failed');throw error;}
  finally{observed?.stop();}
  return prepare?preparePage(record):record;
 }
 async function setLayout(records){
  assert.ok(records.length===2||records.length===4);assert.ok(records.every(record=>record.desk===bank.active));
  const tree=require('./mouse/layout.js').preset(records.length),leaves=require('./mouse/layout.js').leaves(tree),slots=Object.fromEntries(leaves.map((id,i)=>[id,records[i].id]));
  await js(`Object.assign(MouseTest.model,{tree:${JSON.stringify(tree)},slots:${JSON.stringify(slots)},active:${JSON.stringify(leaves[0])},classicTabId:'',aiOpen:false,libraryOpen:false,focusPane:'',focusAI:false});MouseTest.renderTree();MouseTest.renderAISites();MouseTest.applySide();MouseTest.requestLayout();MouseTest.save()`);
  await until(()=>records.every(record=>record.page.visible&&record.page.bounds?.width>80&&record.page.bounds?.height>100),'native split panes appear');await frame();
  geometry.native=records.map(nativeState);await recordGeometry('split-panes');
  // Both fixed page regions end at this CSS-derived position. The unchanged
  // capture gate below still reads their actual DOM bounds and all ten pixels.
  assert.ok(geometry.native.every(page=>page.bounds.height>=pageRegion.top+pageRegion.height&&containsRect({x:0,y:0,width:geometry.contentBounds.width,height:geometry.contentBounds.height},page.bounds)),'Every split pane and complete fixture region is visible: '+JSON.stringify(geometry));
  return{tree,slots,active:leaves[0]};
 }
 async function identity(record){
  const page=browser.get(record.id),wc=page.view.webContents;
  return{id:page.id,index:record.index,desk:bank.members[page.id],webContentsId:wc.id,url:wc.getURL(),navigationEpoch:page.navigationEpoch||0,...await pageJS(record,'({identity:mouse631.identity,timeOrigin:performance.timeOrigin,field:document.querySelector("#field").value,scrollX,scrollY,cookie:document.cookie,ticks:mouse631.ticks,stream:mouse631.stream})')};
 }
 function assertIdentity(before,after){
  for(const key of ['id','index','desk','webContentsId','url','navigationEpoch','identity','timeOrigin','field','scrollX','scrollY','cookie'])assert.deepEqual(after[key],before[key],'Live page keeps '+key);
  assert.ok(after.ticks>=before.ticks,'Live page timer never restarts');
 }
 function nativeState(record){
  const page=record.page,root=page.clipView||page.view,view=page.view.getBounds(),parent=page.clipView?.getBounds()||null,bounds=clone(page.bounds),actual={x:view.x+(parent?.x||0),y:view.y+(parent?.y||0),width:view.width,height:view.height};
  assert.deepEqual(actual,bounds,'Actual native View hierarchy keeps the recorded page geometry');
  return{tabId:page.id,index:record.index,desk:bank.members[page.id],webContentsId:page.view.webContents.id,bounds,viewBounds:view,parentBounds:parent,actualBounds:actual,visible:page.view.getVisible(),parentVisible:page.clipView?.getVisible()??true,cachedVisible:!!page.visible,attached:win.contentView.children.includes(root)};
 }
 async function parkPointerForShellCapture(record,state,contentBounds){
  // A native title tooltip is present in the OS capture but not capturePage().
  // Move off the chrome into this owned page without clicking or altering UI.
  const bounds=state.bounds,zoom=record.page.view.webContents.getZoomFactor();assert.ok(Number.isFinite(zoom)&&zoom>0);
  const point={x:Math.floor(contentBounds.x+bounds.x+bounds.width/2),y:Math.floor(contentBounds.y+bounds.y+bounds.height-24)};
  const local={x:(point.x-contentBounds.x-bounds.x)/zoom,y:(point.y-contentBounds.y-bounds.y)/zoom};
  const target=await pageJS(record,`(()=>{const p=${JSON.stringify(local)},hit=document.elementFromPoint(p.x,p.y);return{index:mouse631.index,identity:mouse631.identity,inside:p.x>0&&p.y>0&&p.x<innerWidth&&p.y<innerHeight,tag:hit?.tagName||null,neutral:!!hit&&!hit.closest('[title],a,button,input,textarea,select,[contenteditable],[role="button"]')};})()`);
  assert.equal(target.index,record.index);assert.equal(target.identity,record.before.identity);assert.ok(target.inside&&target.neutral,'Native pointer target is title-free owned fixture content');
  const native=ctx.nativeInput||(process.platform==='darwin'?require('./mouse-native-menu.node'):process.platform==='win32'?require('./mouse-windows-input.cjs').createWindowsInput():require('./mouse-linux-input.cjs').createLinuxInput());
  const before=screen.getCursorScreenPoint(),result=await native.testPointer(point.x,point.y);assert.equal(result?.warpResult,0);assert.equal(result?.postAccess,true);
  await frame();const actual=screen.getCursorScreenPoint();assert.ok(Math.abs(actual.x-point.x)<=1&&Math.abs(actual.y-point.y)<=1,'Actual native pointer reached the owned fixture page');
  return{tabId:record.id,webContentsId:state.webContentsId,point,local,zoom,tag:target.tag,before,actual,native:result};
 }
 async function captureContent(filename,records,{shellRegions=[],shellWindowCapture=false}={}){
  assert.equal(globalCapture.permission(),process.platform==='darwin'?'granted':'not-required');
  const contentBounds=win.getContentBounds(),display=screen.getDisplayMatching(win.getBounds()),states=records.map(nativeState);
  geometry.native=states;const fixtureGeometry=await recordGeometry('capture '+filename);
  assert.ok(containsRect(display.workArea,contentBounds),'Actual captured content remains inside the display work area: '+JSON.stringify(fixtureGeometry));
  assert.ok(states.every(state=>state.visible&&state.parentVisible&&state.cachedVisible&&state.attached));
  const content=[];
  for(const record of records){const dom=await pageJS(record,'({index:mouse631.index,identity:mouse631.identity,regions:["a","b"].map(part=>{const element=document.querySelector("#region-"+part),r=element.getBoundingClientRect();return{part,bounds:{x:r.x,y:r.y,width:r.width,height:r.height},color:getComputedStyle(element).backgroundColor};})})');assert.equal(dom.index,record.index);assert.equal(dom.identity,record.before.identity);content.push({tabId:record.id,...dom});}
  const pointerParking=shellRegions.length?await parkPointerForShellCapture(records[0],states[0],contentBounds):null;
  const themeProbe=shellRegions.length?await js(`(${staticThemeProbe.toString()})()`):null;
  const background=themeProbe?{...themeProbe,...cornerBackground(themeProbe.css)}:null;
  const attempts=[],begin=performance.now();let last;
  for await(const sequence of captureAttempts(begin)){
   assert.deepEqual(win.getContentBounds(),contentBounds);assert.deepEqual(records.map(nativeState),states,'The native owners and bounds stay fixed during OS readback');
   const reference=shellRegions.length?await bounded(staticShellReadback(win.webContents,{windowCapture:shellWindowCapture?{win,regions:[...shellRegions,{label:'current opaque theme',bounds:background.bounds}]}:null}),3500,'static task pill readback'):null;
   const frame=await bounded(globalCapture.acquire(display),4500,'OS display acquisition');assert.equal(frame.kind,'screen');assert.ok(frame.backend);
   const full=Buffer.from(frame.base.slice(frame.base.indexOf(',')+1),'base64'),screenPixelSize={width:full.readUInt32BE(16),height:full.readUInt32BE(20)},image=nativeImage.createFromBuffer(full),geometry=screenCropGeometry(display.bounds,contentBounds,screenPixelSize),cropped=image.crop(geometry.cropPixels),png=cropped.toPNG({scaleFactor:1}),pixelSize={width:png.readUInt32BE(16),height:png.readUInt32BE(20)},bitmap=cropped.toBitmap({scaleFactor:1});
   assert.equal(bitmap.length,pixelSize.width*pixelSize.height*4);
   const probes=[];
   for(let i=0;i<records.length;i++)for(const region of content[i].regions){
    const local=region.bounds,native=states[i];assert.ok(local.x>=0&&local.y>=0&&local.x+local.width<=native.bounds.width&&local.y+local.height<=native.bounds.height);
    const expectedRGB=colorFor(records[i].index,region.part==='a'?0:1);assert.equal(region.color,'rgb('+expectedRGB.join(', ')+')');
    for(const [dx,dy]of [[0,0],[-6,0],[6,0],[0,-6],[0,6]]){
     const cssPoint={x:native.bounds.x+local.x+local.width/2+dx,y:native.bounds.y+local.y+local.height/2+dy},x=Math.floor(geometry.mapping.originX+cssPoint.x*geometry.mapping.scaleX),y=Math.floor(geometry.mapping.originY+cssPoint.y*geometry.mapping.scaleY);
     assert.ok(x>=0&&y>=0&&x<pixelSize.width&&y<pixelSize.height);const at=(y*pixelSize.width+x)*4,actualRGBA=[bitmap[at+2],bitmap[at+1],bitmap[at],bitmap[at+3]];
     probes.push({tabId:native.tabId,index:records[i].index,webContentsId:native.webContentsId,desk:native.desk,region:region.part,localBounds:local,offset:{x:dx,y:dy},cssPoint,x,y,expectedRGB,actualRGBA,tolerance:3});
    }
   }
   const shellMatch=reference?nativeStaticFrameMatch({reference,candidate:{...pixelSize,data:bitmap},viewport:{width:contentBounds.width,height:contentBounds.height},mapping:geometry.mapping,regions:shellRegions,background}):null;
   const accepted=(!shellMatch||shellMatch.accepted)&&probes.every(probe=>probe.actualRGBA[3]===255&&probe.actualRGBA.slice(0,3).every((channel,i)=>Math.abs(channel-probe.expectedRGB[i])<=3));
   attempts.push({sequence,elapsedMs:performance.now()-begin,accepted,shellMatch,mismatches:probes.filter(probe=>probe.actualRGBA[3]!==255||probe.actualRGBA.slice(0,3).some((channel,i)=>Math.abs(channel-probe.expectedRGB[i])>3))});
   last={png,full,kind:frame.kind,backend:frame.backend,screenPixelSize,...geometry,pixelSize,probes,reference,shellMatch};if(accepted)break;
  }
  assert.ok(last,'OS capture produced a frame');const displayFilename=filename.replace(/\.png$/,'-display.png');await fs.writeFile(filename,last.png);await fs.writeFile(displayFilename,last.full);
  const result={filename,sha256:sha256(last.png),displayFilename,displaySha256:sha256(last.full),source:'globalCapture.acquire(display)',kind:last.kind,backend:last.backend,display:{id:display.id,bounds:display.bounds,workArea:display.workArea,scaleFactor:display.scaleFactor},contentBounds,fixtureGeometry,screenPixelSize:last.screenPixelSize,cropPixels:last.cropPixels,mapping:last.mapping,pixelSize:last.pixelSize,native:states,content,probes:last.probes,attempts,...(pointerParking?{pointerParking}:{})};
  if(last.reference){const referenceFilename=filename.replace(/\.png$/,'-shell-reference.png');await fs.writeFile(referenceFilename,last.reference.png);result.shell={filename:referenceFilename,sha256:sha256(last.reference.png),pixelSize:{width:last.reference.width,height:last.reference.height},readback:{source:last.reference.source,...(last.reference.window?{window:last.reference.window}:{})},regions:shellRegions,background,match:last.shellMatch};}
  if(!attempts.at(-1).accepted){const rejected=attempts.at(-1),reasons=[];if(rejected.mismatches.length)reasons.push('live page probes differ ('+rejected.mismatches.length+'/'+last.probes.length+')');if(rejected.shellMatch&&!rejected.shellMatch.accepted)reasons.push('static shell: '+rejected.shellMatch.reasons.join('; '));throw Object.assign(Error('Mouse631 actual OS capture failed: '+reasons.join(' | ')),{capture:result});}
  return result;
 }
 async function cleanup(){
  const errors=[];
  try{await js('MouseTest.desktopUI.close({immediate:true})');}catch(error){errors.push(error);}
  // The ordinary close command deliberately rejects another desktop's tab.
  // Use the same scoped close-tab action as Nora to remove only fixture IDs.
  for(const record of created)try{if(browser.tabs.has(record.id))await js(`MouseNative.desktops('close-tab',{id:${JSON.stringify(record.id)}})`);}catch(error){errors.push(error);}
  try{
   await js('globalThis.MouseFlush?.()');Object.assign(bank,new(require('./mouse-desktops.cjs').DesktopBank)(savedBank,original.preferences));browser.emit();
   await js(`(async()=>{const initial=await MouseNative.init();Object.assign(MouseTest.model,${JSON.stringify(original.preferences)},{focusPane:${JSON.stringify(original.focusPane)},focusAI:${JSON.stringify(original.focusAI)},libraryOpen:${JSON.stringify(original.libraryOpen)}});MouseTest.model.state=initial.state;MouseTest.setTheme(${JSON.stringify(original.preferences.theme)});MouseTest.renderTree();MouseTest.renderAISites();MouseTest.applySide();await MouseTest.save();MouseTest.requestLayout();})()`);
   await browser.save();await store.queue;assert.deepEqual(bank.snapshot(),savedBank);assert.deepEqual([...browser.tabs.keys()].sort(),[...originalPages.keys()].sort());
   for(const [id,before]of originalPages){const current=browser.get(id);assert.equal(current,before.page);assert.equal(current.view.webContents,before.wc);assert.equal(current.view.webContents.getURL(),before.url);assert.equal(current.navigationEpoch||0,before.epoch);}
  }catch(error){errors.push(error);}
  try{if(win.isFullScreen())win.setFullScreen(false);win.setBounds(originalBounds);if(maximized)win.maximize();if(fullscreen)win.setFullScreen(true);await frame();}catch(error){errors.push(error);}
  if(errors.length)throw new AggregateError(errors,'Mouse631 fixture cleanup failed');
  return{restored:true,ownedPagesClosed:created.length,originalPagesPreserved:originalPages.size,desktopStateRestored:true};
 }
 return{...ctx,name,started,deadline,js,pageJS,until,frame,bank,created,switchDesk,open,preparePage,setLayout,identity,assertIdentity,nativeState,captureContent,cleanup};
}

module.exports={createFixture,pageHTML,colorFor,bounded,sleep,sha256,fixtureWindowBounds,containsRect,captureAttempts,closeFixtureServer,recordFixtureResponse,observeFixtureLoad};
