'use strict';
// Installed-app proof. HTTP documents are owned fixtures; Fullscreen API,
// WebContents, CGEvent/User32 input and OS-composited display pixels are real.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {screen,nativeImage}=require('electron');
const {createFixture,pageHTML,bounded,sleep,sha256,closeFixtureServer,captureAttempts}=require('./mouse-631-smoke-helpers.cjs');
const {screenCropGeometry,cornerBackground}=require('./mouse-628-ui-smoke.cjs');
const {staticShellReadback,staticThemeProbe,nativeStaticFrameMatch}=require('./mouse-smoke-frames.cjs');
const {nativeHitTarget}=require('./mouse-smoke-hit-target.cjs');
const {installInputProbe}=require('./mouse-633-smoke-helpers.cjs');
const {assertEscapeObserved}=require('./mouse-665-escape-evidence.cjs');
const {windowClipGeometry}=require('./mouse-665-window-clip.cjs');
const L=require('./mouse/layout.js');
const FULL_RGB=[38,78,126],VIDEO_RGB=[44,102,70],CORNERS=[[213,47,71],[42,146,81],[47,103,209],[225,158,38]];
const clone=value=>structuredClone(value);

function fullscreenPage(index){
 return pageHTML(index).replace('</head>',`<link rel="icon" href="/icon.svg"><style>
 .mouse665-corner{position:fixed;width:96px;height:56px;z-index:20;pointer-events:none}.mouse665-corner:nth-of-type(1){left:0;top:0}.mouse665-corner:nth-of-type(2){right:0;top:0}.mouse665-corner:nth-of-type(3){left:0;bottom:0}.mouse665-corner:nth-of-type(4){right:0;bottom:0}
 #fullscreen-controls{position:fixed;left:16px;top:175px;display:flex;flex-wrap:wrap;max-width:calc(100vw - 32px);gap:12px;z-index:21}button{font:14px system-ui;padding:8px}
 .full-surface{position:fixed;left:16px;top:230px;width:240px;height:150px;background:rgb(${FULL_RGB});color:white;box-sizing:border-box;padding:45px 20px}
 #design-surface{left:280px} .full-surface:fullscreen{inset:0;width:100vw;height:100vh;margin:0;padding:80px;max-width:none;max-height:none}
 .full-surface button{position:absolute;left:40%;top:48%;display:none}.full-surface:fullscreen button{display:block}
 #owned-video{position:fixed;right:12px;top:230px;width:220px;height:150px;object-fit:fill;background:rgb(${VIDEO_RGB})}
 #owned-video:fullscreen{inset:0;width:100vw;height:100vh;margin:0;object-fit:fill;max-width:none;max-height:none}
 </style></head>`).replace('</body>',`
 <aside>${CORNERS.map((color,i)=>`<i class="mouse665-corner" data-corner="${i}" style="background:rgb(${color})"></i>`).join('')}</aside>
 <nav id="fullscreen-controls"><button id="site-full" type="button">Page fullscreen</button><button id="design-full" type="button">Design canvas fullscreen</button><button id="video-full" type="button">Video fullscreen</button></nav>
 <section id="site-surface" class="full-surface">Owned website surface<button id="site-exit">Exit page fullscreen</button></section>
 <section id="design-surface" class="full-surface">Owned Figma-style design canvas<button id="design-exit">Exit design fullscreen</button></section>
 <video id="owned-video" muted playsinline></video>
 <script>
 globalThis.mouse665={clicks:[],changes:[],errors:[],draws:0};
 if(${index}<=4){const video=document.querySelector('#owned-video'),canvas=document.createElement('canvas');canvas.width=640;canvas.height=360;const paint=canvas.getContext('2d');
 function draw(){paint.fillStyle='rgb(${VIDEO_RGB})';paint.fillRect(0,0,640,360);paint.fillStyle='#fff';paint.fillRect(300,150,(++mouse665.draws%30)+1,8);}draw();setInterval(draw,80);video.srcObject=canvas.captureStream(12);video.play().catch(error=>mouse665.errors.push(error.message));}
 for(const [button,target]of [['site-full','site-surface'],['design-full','design-surface'],['video-full','owned-video']])document.getElementById(button).addEventListener('click',event=>{mouse665.clicks.push({id:button,trusted:event.isTrusted,at:Date.now()});document.getElementById(target).requestFullscreen().catch(error=>mouse665.errors.push(error.message));});
 for(const button of ['site-exit','design-exit'])document.getElementById(button).addEventListener('click',event=>{mouse665.clicks.push({id:button,trusted:event.isTrusted,at:Date.now()});document.exitFullscreen().catch(error=>mouse665.errors.push(error.message));});
 document.addEventListener('fullscreenchange',event=>mouse665.changes.push({id:document.fullscreenElement?.id||'',trusted:event.isTrusted,at:Date.now()}));
 </script></body>`);
}
function pageReadback(){
 const element=document.fullscreenElement,video=document.querySelector('#owned-video'),r=element?.getBoundingClientRect();
 return{element:element?.id||'',bounds:r?{x:r.x,y:r.y,width:r.width,height:r.height}:null,viewport:{width:innerWidth,height:innerHeight},errors:mouse665.errors.slice(),clicks:mouse665.clicks.slice(),changes:mouse665.changes.slice(),video:{paused:video.paused,readyState:video.readyState,currentTime:video.currentTime,frames:video.getVideoPlaybackQuality().totalVideoFrames,draws:mouse665.draws}};
}
function chromeReadback(){
 const m=MouseTest.model,rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
 return{htmlFullscreen:document.body.classList.contains('html-fullscreen'),viewport:{width:innerWidth,height:innerHeight},room:{desktopId:m.desktopId,tree:structuredClone(m.tree),slots:structuredClone(m.slots),active:m.active,classicTabId:m.classicTabId,focusPane:m.focusPane,focusAI:m.focusAI},chrome:[...document.querySelectorAll('.toolbar,#statusbar,#tabstrip,.pane-head,#ai-panel,#library-dialog,#settings-dialog')].map(e=>({selector:e.id?'#'+e.id:'.'+e.classList[0],visibility:getComputedStyle(e).visibility,display:getComputedStyle(e).display,bounds:rect(e)}))};
}
function headerReadback(){
 const strip=document.querySelector('#tabstrip'),plus=document.querySelector('#new-tab'),rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};},button=rect(plus);
 const paint=value=>{const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const c=canvas.getContext('2d');c.clearRect(0,0,1,1);c.fillStyle=value;c.fillRect(0,0,1,1);return Array.from(c.getImageData(0,0,1,1).data);};
 const active=strip.querySelector('.tab-item.active'),inactive=strip.querySelector('.tab-item:not(.active)'),a=active&&getComputedStyle(active),b=inactive&&getComputedStyle(inactive);
 return{theme:document.documentElement.dataset.theme,single:strip.dataset.singleWindow,density:strip.dataset.density,bounds:rect(strip),scrollWidth:strip.scrollWidth,clientWidth:strip.clientWidth,scrollLeft:strip.scrollLeft,
  paint:a&&b?{activeBaseRGBA:paint(a.getPropertyValue('--mouse-active-tab-surface')),inactiveRGBA:paint(b.backgroundColor),activeBackground:a.backgroundImage,inactiveBackground:b.backgroundColor}:null,
  newTab:{count:document.querySelectorAll('#new-tab').length,action:plus.dataset.action,label:plus.getAttribute('aria-label'),bounds:button,order:[...strip.children].map(node=>node===plus?'+':node.dataset.tab||''),gap:parseFloat(getComputedStyle(strip).columnGap)||0,hit:plus.contains(document.elementFromPoint(button.x+button.width/2,button.y+button.height/2))},
  tabs:[...strip.querySelectorAll('.tab-item')].map(tab=>({id:tab.dataset.tab,group:tab.dataset.roomGroup,active:tab.classList.contains('active'),bounds:rect(tab),iconDisplay:getComputedStyle(tab.querySelector('.favicon')).display}))};
}
function assertHeader(value,count,{single=true,placed=12}={}){
 assert.equal(value.tabs.length,count);assert.equal(new Set(value.tabs.map(row=>row.id)).size,count);assert.equal(value.single,String(single));
 if(single){
  assert.ok(value.tabs.every(row=>row.bounds.width>=28-.5&&row.iconDisplay!=='none'),'Every single-window tab retains an actual favicon');
  const active=value.tabs.find(row=>row.active);assert.ok(active&&active.bounds.x>=value.bounds.x-.5&&active.bounds.right<=value.bounds.right+.5,'The active or new tab is already visible without a fixture scroll');
  assert.deepEqual(value.tabs.slice(0,placed).map(row=>row.group),Array(placed).fill('placed'));assert.ok(value.tabs.slice(placed).every(row=>row.group==='outside'));
  assert.deepEqual(value.paint.activeBaseRGBA,value.paint.inactiveRGBA,'The selected tab uses its neighbours’ base paint');assert.match(value.paint.activeBackground,/50%/);
 }
 const plus=value.newTab;assert.equal(plus.count,1);assert.equal(plus.action,'new-tab');assert.ok(plus.label);assert.equal(plus.hit,true);
 assert.deepEqual(plus.order,[...value.tabs.slice(0,placed).map(tab=>tab.id),'+',...value.tabs.slice(placed).map(tab=>tab.id)],'The existing + is the only boundary between room and outside tabs');
 assert.ok(plus.bounds.width>=27.5&&plus.bounds.x>=value.bounds.x-.5&&plus.bounds.right<=value.bounds.right+.5,'The boundary + remains visible after scrolling');
 if(count>placed&&placed){assert.ok(Math.abs(value.tabs[placed].bounds.x-value.tabs[placed-1].bounds.right-plus.bounds.width-2*plus.gap)<.6,'Only + and the ordinary tab gaps separate the groups');}
 const active=value.tabs.find(tab=>tab.active);if(active)assert.ok(active.bounds.right<=plus.bounds.x+.5||active.bounds.x>=plus.bounds.right-.5,'The boundary + does not cover the selected tab');
}
function drawerReadback(){
 const panel=document.querySelector('#room-tabs-panel'),style=getComputedStyle(panel),list=document.querySelector('.room-tabs-list'),rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
 return{open:panel.open,surface:{source:'getComputedStyle',selector:'#room-tabs-panel',tagName:panel.tagName,backgroundColor:style.backgroundColor,backgroundImage:style.backgroundImage,opacity:style.opacity,backdropFilter:style.backdropFilter,webkitBackdropFilter:style.getPropertyValue('-webkit-backdrop-filter'),webkitBackdropFilterSupported:CSS.supports('-webkit-backdrop-filter','none')},bounds:rect(list),scrollHeight:list.scrollHeight,clientHeight:list.clientHeight,scrollWidth:list.scrollWidth,clientWidth:list.clientWidth,scrollTop:list.scrollTop,overflowY:getComputedStyle(list).overflowY,
  controls:{source:'getComputedStyle',selector:'#room-tabs-panel :is(button,select)',webkitBackdropFilterSupported:CSS.supports('-webkit-backdrop-filter','none'),items:[...panel.querySelectorAll('button,select')].map((control,index)=>{const s=getComputedStyle(control);return{index,tagName:control.tagName,id:control.id,rowId:control.closest('.room-tab-row')?.dataset.tab||'',kind:control.id==='room-tabs-close'?'drawer-close':control.dataset.roomView?'view-'+control.dataset.roomView:control.hasAttribute('data-room-tab-open')?'open':control.hasAttribute('data-room-tab-place')?'place':control.hasAttribute('data-room-tab-close')?'close':'',bounds:rect(control),backdropFilter:s.backdropFilter,webkitBackdropFilter:s.getPropertyValue('-webkit-backdrop-filter')};})},
  rows:[...list.querySelectorAll('.room-tab-row')].map(card=>({id:card.dataset.tab,card:rect(card),actions:rect(card.querySelector('.room-tab-actions')),close:rect(card.querySelector('.room-tab-close'))}))};
}
function assertDrawer(value){
 const surface=value.surface;assert.equal(surface?.source,'getComputedStyle');assert.equal(surface.selector,'#room-tabs-panel');assert.equal(surface.tagName,'DIALOG');
 assert.equal(surface.backgroundImage,'none');assert.equal(typeof surface.opacity,'string');assert.match(surface.opacity,/^(?:0(?:\.\d+)?|1(?:\.0+)?)$/);assert.equal(surface.backdropFilter,'none','The opaque room drawer must not sample live pages through its rounded border');
 assert.equal(typeof surface.webkitBackdropFilterSupported,'boolean');assert.equal(surface.webkitBackdropFilter,surface.webkitBackdropFilterSupported?'none':'');
 const color=/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/.exec(surface.backgroundColor);assert.ok(color&&color.slice(1).every(channel=>Number(channel)<=255),'The actual drawer background remains opaque');
 assert.equal(value.open,true);assert.ok(value.rows.length>10&&value.scrollHeight>value.clientHeight);assert.ok(['auto','scroll'].includes(value.overflowY));assert.ok(value.scrollWidth<=value.clientWidth+1);
 for(const row of value.rows){assert.ok(row.close.width>=28&&row.close.height>=28);for(const name of ['actions','close']){const box=row[name],card=row.card;assert.ok(box.x>=card.x-.5&&box.y>=card.y-.5&&box.right<=card.right+.5&&box.bottom<=card.bottom+.5,'Complete '+row.id+' '+name+' fits inside its card');}}
 const controls=value.controls;assert.equal(controls?.source,'getComputedStyle');assert.equal(controls.selector,'#room-tabs-panel :is(button,select)');assert.equal(typeof controls.webkitBackdropFilterSupported,'boolean');
 assert.equal(controls.webkitBackdropFilterSupported,surface.webkitBackdropFilterSupported);
 const expected=[['','view-list'],['','view-grid'],['','drawer-close'],...value.rows.flatMap(row=>['open','place','close'].map(kind=>[row.id,kind]))];assert.equal(controls.items.length,expected.length);
 for(const [index,item]of controls.items.entries()){
  assert.equal(item.index,index);assert.equal(item.tagName,'BUTTON');assert.deepEqual([item.rowId,item.kind],expected[index]);assert.equal(item.id,item.kind==='drawer-close'?'room-tabs-close':'');
  assert.equal(item.backdropFilter,'none','Every opaque drawer control must avoid the generic live-backdrop filter');assert.equal(item.webkitBackdropFilter,controls.webkitBackdropFilterSupported?'none':'');
  const box=item.bounds;assert.ok(box&&['x','y','width','height','right','bottom'].every(key=>Number.isFinite(box[key]))&&box.width>0&&box.height>0&&box.right===box.x+box.width&&box.bottom===box.y+box.height,'Actual control bounds are required');
  if(item.rowId){const row=value.rows.find(row=>row.id===item.rowId),card=row.card;assert.ok(box.x>=card.x-.5&&box.y>=card.y-.5&&box.right<=card.right+.5&&box.bottom<=card.bottom+.5);if(item.kind==='close')assert.deepEqual(box,row.close);}
 }
}

module.exports=async function fullscreenSmoke(ctx){
 const {app,win,browser,paneFocus,globalCapture}=ctx,config=ctx.config||JSON.parse(await fs.readFile(process.env.MOUSE_665_OWNER_CONFIG,'utf8'));
 assert.equal(config.schema,1);assert.equal(config.fixtureOnly,true);assert.ok(path.isAbsolute(config.output)&&path.isAbsolute(config.profile));assert.equal(app.getVersion(),'6.0.65');assert.equal(app.isPackaged,true);assert.ok(['darwin','win32'].includes(process.platform));assert.equal(process.env.CI,'true');assert.equal(path.resolve(process.env.MOUSE_TEST_PROFILE),path.resolve(config.profile));
 for(const key of ['source','execution','package','installed'])assert.ok(config[key]&&typeof config[key]==='object','Installed binding '+key+' is required');
 const output=config.output,previousCwd=process.cwd(),filename='mouse665-fullscreen.json',facts={schema:1,version:app.getVersion(),mode:'write',fixtureOnly:true,actualInstalled:true,physicalUserDeviceVerified:false,platform:process.platform,arch:process.arch,pid:process.pid,profile:config.profile,source:config.source,execution:config.execution,package:config.package,installed:config.installed,startedAt:Date.now(),passed:false,cases:[],nativeInputs:[],captures:[],events:[],tabs:{},sidebar:{},limitations:['Owned local site, video and design fixtures; no live Figma account was exercised','Physical user device verification remains separate']};
 const native=ctx.nativeInput||(process.platform==='darwin'?require('./mouse-native-menu.node'):require('./mouse-windows-input.cjs').createWindowsInput());
 let fixture,server,newInternal='',failure,cleaned=false,sidebarUnderlay=null,sidebarSource=null;const listeners=[];
 const save=()=>fs.writeFile(path.join(output,filename),JSON.stringify(facts,null,2)+'\n',{mode:0o600});
 const listen=(emitter,event,handler)=>{emitter.on(event,handler);listeners.push(()=>emitter.removeListener(event,handler));};
 try{
  await fs.mkdir(output,{recursive:true});process.chdir(output);await save();
  fixture=await createFixture({...ctx,nativeInput:native},'665-fullscreen',300000);
  const {js,pageJS,until}=fixture,records=[];
  const pageFrames=record=>pageJS(record,'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const currentFrames=()=>win.mouseHtmlFullscreen?.active?pageFrames(records.find(row=>row.id===win.mouseHtmlFullscreen.state().tabId)):fixture.frame();
  async function focus(record){app.focus({steal:true});win.show();win.focus();const wc=record?record.page.view.webContents:win.webContents;wc.focus();await until(()=>win.isFocused()&&wc.isFocused(),'665 actual native focus');}
  async function click(selector,record){
   await focus(record);const evaluate=record?source=>pageJS(record,source):js;let hit;
   await until(async()=>{hit=await evaluate(`(${nativeHitTarget.toString()})(document.querySelector(${JSON.stringify(selector)}),{})`);return hit.ready;},'665 native target '+selector);
   await evaluate(`(${installInputProbe.toString()})();__mouse633Input.begin(${JSON.stringify(selector)})`);
   const content=win.getContentBounds(),offset=record?fixture.nativeState(record).actualBounds:{x:0,y:0},zoom=record?record.page.view.webContents.getZoomFactor():win.webContents.getZoomFactor();
   const point={x:Math.round(content.x+offset.x+hit.x*zoom),y:Math.round(content.y+offset.y+hit.y*zoom)},row={action:'click',selector,tabId:record?.id||null,webContentsId:(record?record.page.view.webContents:win.webContents).id,source:process.platform==='darwin'?'CGEvent':'User32',pid:process.pid,point,clientPoint:{x:hit.x,y:hit.y},contentBounds:content,viewOffset:offset,zoom,at:Date.now(),posted:false};facts.nativeInputs.push(row);await save();
   row.posted=await native.testClick(point.x,point.y);assert.equal(row.posted,true);
   await until(async()=>{row.events=await evaluate('__mouse633Input.read()');return row.events.some(event=>event.type==='click'&&event.trusted&&event.matches);},'665 trusted click '+selector);row.observedAt=Date.now();await save();return row;
  }
  async function press(key,record){
   await focus(record);const row={action:'key',key,tabId:record?.id||null,webContentsId:(record?record.page.view.webContents:win.webContents).id,source:process.platform==='darwin'?'CGEvent':'User32',pid:process.pid,at:Date.now(),posted:false};facts.nativeInputs.push(row);
   const observe=process.platform==='darwin'&&key==='ESC'&&!!record;let active=false;
   try{
    if(observe){native.testEscapeTrace('begin');active=true;}
    row.at=Date.now();row.posted=await native.testKey(key);assert.equal(row.posted,true);
    if(observe)await until(()=>{row.nativeKey=native.testEscapeTrace('read');return row.nativeKey.events.length===2;},'actual AppKit Escape down/up delivery');
   }finally{if(active)row.nativeKey=native.testEscapeTrace('end');row.observedAt=Date.now();await save();}
   return row;
  }
  async function park(){const b=win.getContentBounds(),point={x:Math.floor(b.x+b.width*.25),y:Math.floor(b.y+b.height*.72)},result=await native.testPointer(point.x,point.y);assert.equal(result.warpResult,0);assert.equal(result.postAccess,true);await currentFrames();return{point,result,actual:screen.getCursorScreenPoint()};}
  async function capture(name,{expectedRGB,regions=[],extraProbes=[]}={}){
   assert.equal(globalCapture.permission(),process.platform==='darwin'?'granted':'not-required');const parking=await park(),contentBounds=win.getContentBounds(),display=screen.getDisplayMatching(win.getBounds()),theme=regions.length?await js(`(${staticThemeProbe.toString()})()`):null,background=theme?{...theme,...cornerBackground(theme.css)}:null;
   const attempts=[],begin=performance.now();let last;
   for await(const sequence of captureAttempts(begin)){
    const windowClip=process.platform==='darwin'?{startedAt:Date.now(),before:native.testWindowClip()}:null;
    assert.deepEqual(win.getContentBounds(),contentBounds);const reference=regions.length?await bounded(staticShellReadback(win.webContents,{windowCapture:process.platform==='win32'?{win,regions:[...regions,{label:'current theme',bounds:background.bounds}]}:null}),3500,'665 shell reference'):null;
    let composition=null;
    if(name==='sidebar-preview'&&sidebarUnderlay){
     const state=await bounded(sidebarUnderlay.snapshot(true),1500,'665 current sidebar underlay owners'),samples=sidebarUnderlay.alphaSamples(reference,regions,contentBounds,sidebarSource.receipt.mapping,sidebarSource.clip,state);
     composition={samples,referenceBitmapSha256:sha256(reference.data),before:await bounded(sidebarUnderlay.readGuests(samples,'before',sequence),1500,'665 current before-candidate guest paint')};
    }
    if(windowClip)windowClip.acquisitionStartedAt=Date.now();
    const frame=await bounded(globalCapture.acquire(display),4500,'665 actual OS display');assert.equal(frame.kind,'screen');assert.ok(frame.backend);
    if(windowClip){windowClip.acquisitionCompletedAt=Date.now();windowClip.after=native.testWindowClip();windowClip.completedAt=Date.now();}
    const full=Buffer.from(frame.base.slice(frame.base.indexOf(',')+1),'base64');let clipGeometry=null;
    try{clipGeometry=windowClip?windowClipGeometry(windowClip,{pid:process.pid,contentBounds,display}):null;}
    catch(error){const filename='mouse665-fullscreen-'+name+'-clip-failure-display.png';await fs.writeFile(filename,full);facts.clipFailure={name,sequence,windowClip,filename,sha256:sha256(full),contentBounds,display:{id:display.id,bounds:display.bounds,scaleFactor:display.scaleFactor}};await save();throw error;}
    const screenPixelSize={width:full.readUInt32BE(16),height:full.readUInt32BE(20)},geometry=screenCropGeometry(display.bounds,contentBounds,screenPixelSize),image=nativeImage.createFromBuffer(full).crop(geometry.cropPixels),png=image.toPNG({scaleFactor:1}),pixelSize={width:png.readUInt32BE(16),height:png.readUInt32BE(20)},bitmap=image.toBitmap({scaleFactor:1});
    const points=expectedRGB?[[3,3],[contentBounds.width/2,3],[contentBounds.width-4,3],[3,contentBounds.height/2],[contentBounds.width-4,contentBounds.height/2],[3,contentBounds.height-4],[contentBounds.width/2,contentBounds.height-4],[contentBounds.width-4,contentBounds.height-4]].map(([x,y])=>({cssPoint:{x,y},expectedRGB,tolerance:3})):[];
    const probes=[...points,...extraProbes].map(probe=>{const x=Math.floor(geometry.mapping.originX+probe.cssPoint.x*geometry.mapping.scaleX),y=Math.floor(geometry.mapping.originY+probe.cssPoint.y*geometry.mapping.scaleY);assert.ok(x>=0&&y>=0&&x<pixelSize.width&&y<pixelSize.height);const at=(y*pixelSize.width+x)*4;return{...probe,x,y,actualRGBA:[bitmap[at+2],bitmap[at+1],bitmap[at],bitmap[at+3]]};});
    let observedUnderlay=null;
    let match=null;
    try{
     if(composition){
      assert.deepEqual(clipGeometry,sidebarSource.clip);assert.deepEqual(geometry.mapping,sidebarSource.receipt.mapping);assert.deepEqual(pixelSize,sidebarSource.receipt.pixelSize);
      composition.after=await bounded(sidebarUnderlay.readGuests(composition.samples,'after',sequence),1500,'665 current after-candidate guest paint');
      observedUnderlay=sidebarUnderlay.validatePaint(sidebarSource.bitmap,composition.before.images,composition.after.images,composition.samples,composition.before.before,clipGeometry.backingScaleFactor);
      composition=await sidebarUnderlay.publish(composition);
     }
     match=reference?nativeStaticFrameMatch({reference,candidate:{...pixelSize,data:bitmap},viewport:{width:contentBounds.width,height:contentBounds.height},mapping:geometry.mapping,regions,background,windowClip:clipGeometry,underlay:observedUnderlay}):null;
    }catch(error){
     if(sidebarUnderlay&&name==='sidebar-preview'){
      const failed='mouse665-fullscreen-sidebar-underlay-failure';await fs.writeFile(failed+'-display.png',full);await fs.writeFile(failed+'-shell.png',reference.png);await fs.writeFile(failed+'.png',png);
      facts.underlayFailure={error:String(error?.message||error),diagnostics:sidebarUnderlay.diagnostics(),files:[failed+'.png',failed+'-display.png',failed+'-shell.png'].map((filename,i)=>({filename,sha256:sha256([png,full,reference.png][i])}))};await save();
     }
     throw error;
    }
    const accepted=(!match||match.accepted)&&probes.every(probe=>probe.actualRGBA[3]===255&&probe.actualRGBA.slice(0,3).every((channel,i)=>Math.abs(channel-probe.expectedRGB[i])<=probe.tolerance));attempts.push({sequence,elapsedMs:performance.now()-begin,accepted,match,...(windowClip?{windowClip}:{})});last={full,png,reference,screenPixelSize,pixelSize,...geometry,probes,backend:frame.backend,match,windowClip,composition};if(accepted)break;
   }
   assert.ok(last);const file='mouse665-fullscreen-'+name+'.png',displayFile=file.replace('.png','-display.png');await fs.writeFile(file,last.png);await fs.writeFile(displayFile,last.full);
   const row={filename:file,sha256:sha256(last.png),displayFilename:displayFile,displaySha256:sha256(last.full),source:'globalCapture.acquire(display)',kind:'screen',backend:last.backend,pid:process.pid,display:{id:display.id,bounds:display.bounds,workArea:display.workArea,scaleFactor:display.scaleFactor},contentBounds,screenPixelSize:last.screenPixelSize,pixelSize:last.pixelSize,cropPixels:last.cropPixels,mapping:last.mapping,probes:last.probes,attempts,parking,...(last.windowClip?{windowClip:last.windowClip}:{})};
   if(last.reference){const referenceFile=file.replace('.png','-shell.png');await fs.writeFile(referenceFile,last.reference.png);row.shell={filename:referenceFile,sha256:sha256(last.reference.png),source:last.reference.source,regions,background,match:last.match};}
   if(last.composition)row.underlay=last.composition;
   facts.captures.push(row);await save();assert.equal(attempts.at(-1).accepted,true,'Actual OS pixels show the current fullscreen page or Mouse controls');return file;
  }
  const shellRegion=selector=>js(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect();return{label:${JSON.stringify(selector)},bounds:{x:r.x,y:r.y,width:r.width,height:r.height}}})()`);
  async function identities(list=records.slice(0,4)){return Promise.all(list.map(fixture.identity));}
  function retained(before,after){before.forEach((value,index)=>fixture.assertIdentity(value,after[index]));}
  const originalPages=new Map([...browser.tabs.values()].map(page=>[page.id,{page,wc:page.view.webContents,url:page.view.webContents.getURL(),epoch:page.navigationEpoch||0}]));
  facts.originalPages=[...originalPages].map(([id,value])=>({id,webContentsId:value.wc.id,url:value.url,navigationEpoch:value.epoch}));
  // These header frames retain the neutral midpoint fade. The separate
  // site-accent fixture verifies chromatic favicon/theme priority natively.
  server=http.createServer((request,response)=>{response.setHeader('Cache-Control','no-store');if(request.url==='/icon.svg'){response.setHeader('Content-Type','image/svg+xml');response.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="#686868"/><circle cx="8" cy="8" r="4" fill="white"/></svg>');return;}const match=/^\/page\/(\d+)\/$/.exec(request.url||'');if(!match){response.writeHead(404);response.end();return;}response.setHeader('Content-Type','text/html; charset=utf-8');response.end(fullscreenPage(Number(match[1])));});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));facts.fixtureOrigin='http://127.0.0.1:'+server.address().port;
  await js("MouseTest.switchDesktop('',true)");await until(()=>js('!MouseTest.model.switching'),'owned empty fixture room');facts.fixtureRoom=fixture.bank.active;assert.equal((await js('MouseTest.model.state.tabs')).filter(tab=>tab.lane!=='side').length,0);
  for(let index=1;index<=4;index++)records.push(await fixture.open(facts.fixtureOrigin+'/page/'+index+'/',index));
  await fixture.setLayout(records);const baselineIdentities=await identities();facts.initialPages=baselineIdentities;
  for(const record of records){for(const event of ['enter-html-full-screen','leave-html-full-screen'])listen(record.page.view.webContents,event,()=>facts.events.push({event,tabId:record.id,webContentsId:record.page.view.webContents.id,at:Date.now()}));listen(record.page.view.webContents,'before-input-event',(_event,input)=>{if(input.key==='Escape')facts.events.push({event:'before-input-event',tabId:record.id,webContentsId:record.page.view.webContents.id,type:input.type,key:input.key,at:Date.now()});});}
  for(const event of ['enter-full-screen','leave-full-screen'])listen(win,event,()=>facts.events.push({event,at:Date.now(),bounds:win.getBounds(),contentBounds:win.getContentBounds()}));
  const noTransition=()=>!paneFocus.returnState&&!paneFocus.windowReturnState&&!paneFocus.exitRequested;
  async function runFullscreen(name,record,{button='site-full',element='site-surface',exit='site',nativeBefore=false,paneBefore=false}={}){
   await until(()=>noTransition(),'prior native fullscreen frame returned');
   const normalBounds=win.getBounds(),normalContent=win.getContentBounds();
   if(nativeBefore){const before=facts.events.length;paneFocus.setWindowFullscreen(true);await until(()=>win.isFullScreen()&&facts.events.slice(before).some(row=>row.event==='enter-full-screen'),'preexisting native fullscreen ACK');await fixture.frame();}
   if(paneBefore){const eventStart=facts.events.length;await js(`MouseTest.togglePaneFullscreen(${JSON.stringify(L.leaves((await js('MouseTest.model.tree')))[records.indexOf(record)])})`);await until(()=>win.isFullScreen()&&paneFocus.active&&facts.events.slice(eventStart).some(event=>event.event==='enter-full-screen'),'preexisting focused pane native ACK');await fixture.frame();}
   await focus(record);await until(()=>js(`MouseTest.model.classicTabId===${JSON.stringify(record.id)}||MouseTest.model.slots[MouseTest.model.active]===${JSON.stringify(record.id)}`),'owning page focus is reflected in the room');await fixture.frame();
   const before={window:win.getBounds(),content:win.getContentBounds(),native:records.slice(0,4).map(fixture.nativeState),shell:await js(`(${chromeReadback.toString()})()`),pages:await identities(),nativeFullscreen:win.isFullScreen(),paneFocus:paneFocus.active},start=facts.events.length;
   const row={name,tabId:record.id,webContentsId:record.page.view.webContents.id,element,before,startedAt:Date.now()};facts.cases.push(row);await save();
   row.enterInput=await click('#'+button,record);
   await until(async()=>{row.page=await pageJS(record,`(${pageReadback.toString()})()`);return row.page.element===element&&win.mouseHtmlFullscreen?.state()?.tabId===record.id&&win.isFullScreen()&&facts.events.slice(start).some(event=>event.event==='enter-html-full-screen'&&event.tabId===record.id)&&(before.nativeFullscreen||facts.events.slice(start).some(event=>event.event==='enter-full-screen'));},'actual HTML and native fullscreen entry');
   await pageFrames(record);await until(()=>{const b=record.page.bounds,[width,height]=win.getContentSize();return b?.x===0&&b.y===0&&b.width===width&&b.height===height;},'owning native view fills content');
   row.full={window:win.getBounds(),content:win.getContentBounds(),native:records.slice(0,4).map(fixture.nativeState),shell:await js(`(${chromeReadback.toString()})()`),page:await pageJS(record,`(${pageReadback.toString()})()`),shellVisible:win.mouseShellView.getVisible(),captureGeometry:clone(record.page.captureGeometry),visibleNativeChildrenCount:win.contentView.children.filter(view=>view.getVisible?.()===true).length,paneFocus:paneFocus.active,ownsNative:win.mouseHtmlFullscreen.owner.ownsNative};
   assert.deepEqual(row.full.page.errors,[]);assert.equal(row.full.shell.htmlFullscreen,true);assert.equal(row.full.shellVisible,false);assert.ok(row.full.shell.chrome.every(control=>control.visibility==='hidden'));assert.deepEqual(row.full.shell.room,before.shell.room);
   const own=row.full.native.find(page=>page.tabId===record.id);assert.deepEqual(own.actualBounds,{x:0,y:0,width:row.full.content.width,height:row.full.content.height});assert.equal(record.page.captureGeometry.roundBottom,0);assert.ok(row.full.native.filter(page=>page.tabId!==record.id).every(page=>!page.cachedVisible&&(!page.visible||!page.parentVisible)));
   assert.equal(win.contentView.children.filter(view=>view.getVisible?.()===true).length,1);assert.equal(row.full.ownsNative,!before.nativeFullscreen);
   row.full.pages=await identities();retained(before.pages,row.full.pages);row.capture=await capture(name,{expectedRGB:element==='owned-video'?VIDEO_RGB:FULL_RGB});
   if(element==='owned-video'){const old=row.full.page.video;await until(async()=>{row.playing=await pageJS(record,`(${pageReadback.toString()})()`);return !row.playing.video.paused&&row.playing.video.currentTime>old.currentTime&&row.playing.video.frames>old.frames;},'actual fullscreen video advances');}
   row.exitInput=exit==='escape'?await press('ESC',record):await click(element==='design-surface'?'#design-exit':'#site-exit',record);
   await until(async()=>!win.mouseHtmlFullscreen.active&&(await pageJS(record,'document.fullscreenElement===null')),'HTML fullscreen exit');
   if(!before.nativeFullscreen)await until(()=>!win.isFullScreen()&&noTransition()&&JSON.stringify(win.getBounds())===JSON.stringify(before.window),'exact native frame restoration');
   await fixture.frame();await until(()=>JSON.stringify(records.slice(0,4).map(fixture.nativeState))===JSON.stringify(before.native),'exact four-page native geometry restoration');
   row.after={window:win.getBounds(),content:win.getContentBounds(),native:records.slice(0,4).map(fixture.nativeState),shell:await js(`(${chromeReadback.toString()})()`),pages:await identities(),nativeFullscreen:win.isFullScreen(),paneFocus:paneFocus.active,shellVisible:win.mouseShellView.getVisible(),events:facts.events.slice(start)};
   assert.deepEqual(row.after.window,before.window);assert.deepEqual(row.after.content,before.content);assert.deepEqual(row.after.shell.room,before.shell.room);assert.equal(row.after.shell.htmlFullscreen,false);assert.equal(win.mouseShellView.getVisible(),true);assert.equal(row.after.nativeFullscreen,before.nativeFullscreen);assert.equal(row.after.paneFocus,before.paneFocus);retained(before.pages,row.after.pages);
   assert.ok(row.after.events.some(event=>event.event==='leave-html-full-screen'&&event.tabId===record.id));if(before.nativeFullscreen)assert.equal(row.after.events.some(event=>event.event==='leave-full-screen'),false);
   if(exit==='escape')assertEscapeObserved({platform:process.platform,pid:process.pid,input:row.exitInput,events:row.after.events,tabId:record.id,webContentsId:record.page.view.webContents.id});row.passed=true;await save();
   if(paneBefore){await js('MouseTest.restorePane();MouseNative.window("pane-restore")');}else if(nativeBefore)paneFocus.setWindowFullscreen(false);
   if(paneBefore||nativeBefore){await until(()=>!win.isFullScreen()&&noTransition()&&JSON.stringify(win.getBounds())===JSON.stringify(normalBounds),'restore outer native presentation');await fixture.frame();assert.deepEqual(win.getContentBounds(),normalContent);}
  }
  await runFullscreen('website',records[0]);
  await runFullscreen('video-escape',records[1],{button:'video-full',element:'owned-video',exit:'escape'});
  await runFullscreen('design-in-window-fullscreen',records[2],{button:'design-full',element:'design-surface',nativeBefore:true});
  await runFullscreen('design-in-pane-fullscreen',records[3],{button:'design-full',element:'design-surface',exit:'escape',paneBefore:true});
  retained(baselineIdentities,await identities());

  async function gridTwelve(){const tree=L.preset(12),leaves=L.leaves(tree),slots=Object.fromEntries(leaves.map((pane,i)=>[pane,records[i].id]));await js(`Object.assign(MouseTest.model,{tree:${JSON.stringify(tree)},slots:${JSON.stringify(slots)},active:${JSON.stringify(leaves[0])},classicTabId:'',focusPane:'',focusAI:false});MouseTest.renderTree();MouseTest.applySide();MouseTest.requestLayout();MouseTest.save()`);await until(()=>records.slice(0,12).every(record=>record.page.visible),'twelve real room pages');await fixture.frame();return{tree,slots};}
  for(let index=5;index<=13;index++)records.push(await fixture.open(facts.fixtureOrigin+'/page/'+index+'/',index));
  const room=await gridTwelve();facts.tabs.room=room;await js(`MouseTest.showClassic(${JSON.stringify(records[12].id)})`);await until(()=>records[12].page.visible,'13th actual visible outside page');await fixture.frame();
  facts.tabs.thirteen=await js(`(${headerReadback.toString()})()`);assertHeader(facts.tabs.thirteen,13);
  facts.tabs.paint=[];
  for(const theme of ['light','dark']){await js(`MouseTest.setTheme(${JSON.stringify(theme)})`);await fixture.frame();const value=await js(`(${headerReadback.toString()})()`);assertHeader(value,13);value.capture=await capture('thirteen-'+theme,{regions:[await shellRegion('.toolbar')]});facts.tabs.paint.push(value);}
  // Capture the previous visible outside document before another tab hides it.
  const previewRecord=records[12],previewViewport=clone(previewRecord.page.bounds);
  for(let index=14;index<=100;index++)records.push(await fixture.open(facts.fixtureOrigin+'/page/'+index+'/',index));
  await js(`MouseTest.showClassic(${JSON.stringify(records[99].id)})`);await until(()=>records[99].page.visible&&!previewRecord.page.visible,'100th outside page takes the existing classic viewport');await fixture.frame();
  facts.tabs.hundred=await js(`(${headerReadback.toString()})()`);assertHeader(facts.tabs.hundred,100);assert.equal(facts.tabs.hundred.density,'icons');assert.ok(facts.tabs.hundred.scrollWidth>facts.tabs.hundred.clientWidth);facts.tabs.hundred.capture=await capture('hundred',{regions:[await shellRegion('.toolbar')]});
  const hundredIds=[...browser.tabs.keys()],hundredPages=new Map([...browser.tabs].map(([id,page])=>[id,{page,wc:page.view.webContents,url:page.view.webContents.getURL(),epoch:page.navigationEpoch||0}]));
  const nativeIdentities=()=>[...browser.tabs].map(([id,page])=>({id,webContentsId:page.view.webContents.id,url:page.view.webContents.getURL(),navigationEpoch:page.navigationEpoch||0}));facts.tabs.identitiesBefore=nativeIdentities();
  facts.tabs.newTabInput=await click('#new-tab');await until(async()=>{newInternal=await js('MouseTest.model.classicTabId');return newInternal&&!hundredIds.includes(newInternal);},'actual new tab selected');await fixture.frame();facts.tabs.newest=await js(`(${headerReadback.toString()})()`);assertHeader(facts.tabs.newest,101);assert.equal(facts.tabs.newest.tabs.find(tab=>tab.active).id,newInternal);assert.equal(facts.tabs.newest.tabs[12].id,newInternal,'A new outside tab sits immediately after +');
  await js(`MouseNative.desktops('close-tab',{id:${JSON.stringify(newInternal)}})`);newInternal='';await js(`MouseTest.showClassic(${JSON.stringify(records[99].id)})`);await fixture.frame();
  const dragId=records[99].id,selector='#tabstrip .tab-item[data-tab="'+dragId+'"] .tab-title';await focus();const hit=await js(`(${nativeHitTarget.toString()})(document.querySelector(${JSON.stringify(selector)}),{})`);assert.equal(hit.ready,true);
  await js(`(()=>{const target=document.querySelector(${JSON.stringify(selector)}),events=[],listener=e=>events.push({type:e.type,trusted:e.isTrusted,matches:target===e.target||target.contains(e.target),x:e.clientX,y:e.clientY});for(const type of ['pointerdown','pointermove','pointerup'])document.addEventListener(type,listener,true);globalThis.__mouse665Drag={events,dispose(){for(const type of ['pointerdown','pointermove','pointerup'])document.removeEventListener(type,listener,true)}}})()`);
  const b=win.getContentBounds(),from={x:Math.round(b.x+hit.x),y:Math.round(b.y+hit.y)},drag=facts.tabs.drag={tabId:dragId,source:process.platform==='darwin'?'CGEvent':'User32',pid:process.pid,from,before:await identities()};let to={x:from.x,y:from.y+12};
  try{assert.equal(await native.testMouse(from.x,from.y,0),true);assert.equal(await native.testMouse(to.x,to.y,1),true);await until(()=>js('MouseTest.model.swapDrag&&!MouseTest.model.classicTabId'),'actual header drag restores room');const target=await js('(()=>{const r=document.querySelector(".pane[data-pane=p1] .page-slot").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()');to={x:Math.round(b.x+target.x),y:Math.round(b.y+target.y)};for(let i=1;i<=12;i++){assert.equal(await native.testMouse(Math.round(from.x+(to.x-from.x)*i/12),Math.round(from.y+(to.y-from.y)*i/12),1),true);await sleep(18);}}
  finally{assert.equal(await native.testMouse(to.x,to.y,2),true);}
  await until(()=>js(`MouseTest.model.slots.p1===${JSON.stringify(dragId)}&&!MouseTest.model.swapDrag`),'native header drag places the same tab');await fixture.frame();drag.to=to;drag.events=await js('__mouse665Drag.events');await js('__mouse665Drag.dispose();delete globalThis.__mouse665Drag');for(const type of ['pointerdown','pointermove','pointerup'])assert.ok(drag.events.some(event=>event.type===type&&event.trusted&&(type!=='pointerdown'||event.matches)));drag.after=await identities();retained(drag.before,drag.after);drag.placed=await js('({tree:MouseTest.model.tree,slots:MouseTest.model.slots})');assert.deepEqual(drag.placed.tree,room.tree);for(const pane of L.leaves(room.tree).slice(1))assert.equal(drag.placed.slots[pane],room.slots[pane]);
  facts.tabs.grid=await js(`(${headerReadback.toString()})()`);assertHeader(facts.tabs.grid,12,{single:false});assert.deepEqual([...browser.tabs.keys()],hundredIds);drag.passed=true;
  if(process.platform==='darwin'){await park();sidebarUnderlay=require('./mouse-665-sidebar-underlay.cjs').createSidebarUnderlay({win,browser,fixture,records,globalCapture,native,screen,nativeImage,output,fixtureOrigin:facts.fixtureOrigin});sidebarSource=await sidebarUnderlay.prepare();facts.sidebar.underlay=sidebarSource.receipt;await save();}
  facts.sidebar.openInput=await click('#room-tabs-button');await until(()=>js('document.querySelector("#room-tabs-panel").open'),'outside room drawer opens');await fixture.frame();facts.sidebar.before=await js(`(${drawerReadback.toString()})()`);assertDrawer(facts.sidebar.before);
  const imageSelector='.room-tab-row[data-tab="'+previewRecord.id+'"] .room-tab-image';
  await until(()=>js(`document.querySelector(${JSON.stringify(imageSelector)})?.naturalWidth>0`),'cached previously visible outside-page preview');
  const preview=await js(`(()=>{const e=document.querySelector(${JSON.stringify(imageSelector)}),r=e.getBoundingClientRect();return{src:e.src,width:e.naturalWidth,height:e.naturalHeight,fit:getComputedStyle(e).objectFit,bounds:{x:r.x,y:r.y,width:r.width,height:r.height}}})()`);assert.equal(preview.fit,'contain');assert.ok(Math.abs(preview.width/preview.height-previewViewport.width/previewViewport.height)<2/preview.height);
  const bytes=Buffer.from(preview.src.slice(preview.src.indexOf(',')+1),'base64'),jpegFile='mouse665-fullscreen-outside-preview.jpg';await fs.writeFile(jpegFile,bytes);const decoded=nativeImage.createFromBuffer(bytes),bitmap=decoded.toBitmap({scaleFactor:1}),scale=Math.min(preview.bounds.width/preview.width,preview.bounds.height/preview.height),fitted={x:preview.bounds.x+(preview.bounds.width-preview.width*scale)/2,y:preview.bounds.y+(preview.bounds.height-preview.height*scale)/2,width:preview.width*scale,height:preview.height*scale};
  const cornerProbes=[[.03,.03],[.97,.03],[.03,.97],[.97,.97]].map(([x,y],i)=>{const px=Math.floor(preview.width*x),py=Math.floor(preview.height*y),at=(py*preview.width+px)*4,expectedRGB=[bitmap[at+2],bitmap[at+1],bitmap[at]];assert.ok(expectedRGB.every((channel,k)=>Math.abs(channel-CORNERS[i][k])<=3),'Cached JPEG retains complete corner '+i);return{label:'preview corner '+i,cssPoint:{x:fitted.x+fitted.width*x,y:fitted.y+fitted.height*y},expectedRGB,tolerance:3};});
  facts.sidebar.preview={tabId:previewRecord.id,filename:jpegFile,sha256:sha256(bytes),width:preview.width,height:preview.height,fit:preview.fit,bounds:preview.bounds,fitted,previousNativeBounds:previewViewport};facts.sidebar.capture=await capture('sidebar-preview',{regions:[await shellRegion('#room-tabs-panel')],extraProbes:cornerProbes});
  // Give the existing scrollport a fixture focus target; actual End is posted
  // through the OS. No scrollTop/scrollIntoView or click handler is substituted.
  await js('(()=>{const list=document.querySelector(".room-tabs-list");list.tabIndex=-1;list.focus({preventScroll:true});globalThis.__mouse665Scroll={events:[]};list.addEventListener("scroll",e=>__mouse665Scroll.events.push({trusted:e.isTrusted,top:list.scrollTop,at:Date.now()}));})()');
  facts.sidebar.scrollInput=await press('END');await until(()=>js('(()=>{const l=document.querySelector(".room-tabs-list");return l.scrollTop>0&&l.scrollHeight-l.clientHeight-l.scrollTop<=1})()'),'native End scroll reaches final complete card');await fixture.frame();facts.sidebar.end=await js(`(${drawerReadback.toString()})()`);assertDrawer(facts.sidebar.end);facts.sidebar.scrollEvents=await js('__mouse665Scroll.events');assert.ok(facts.sidebar.scrollEvents.some(event=>event.trusted&&event.top>0));
  const last=facts.sidebar.end.rows.at(-1),target=browser.get(last.id),targetContents=target.view.webContents,remainingDrawerIds=facts.sidebar.end.rows.filter(row=>row.id!==last.id).map(row=>row.id);assert.ok(last.close.y>=facts.sidebar.end.bounds.y&&last.close.bottom<=facts.sidebar.end.bounds.bottom+.5);facts.sidebar.closed={id:last.id,webContentsId:targetContents.id};facts.sidebar.closeInput=await click('.room-tab-row[data-tab="'+last.id+'"] .room-tab-close');
  // Native destruction precedes the persisted close-tab result and renderer
  // reconciliation. Observe both within the same existing close deadline.
  await until(async()=>{if(browser.tabs.has(last.id)||!targetContents.isDestroyed())return false;facts.sidebar.after=await js(`(${drawerReadback.toString()})()`);return facts.sidebar.after.rows.length===remainingDrawerIds.length&&facts.sidebar.after.rows.every((row,index)=>row.id===remainingDrawerIds[index]);},'only the native-clicked last outside tab closes');
  assert.deepEqual([...browser.tabs.keys()],hundredIds.filter(id=>id!==last.id));for(const [id,old]of hundredPages)if(id!==last.id){const current=browser.get(id);assert.equal(current,old.page);assert.equal(current.view.webContents,old.wc);assert.equal(current.view.webContents.getURL(),old.url);assert.equal(current.navigationEpoch||0,old.epoch);}facts.sidebar.identitiesAfter=nativeIdentities();facts.sidebar.exactlyOneClosed=true;assert.equal(facts.sidebar.after.rows.length,facts.sidebar.before.rows.length-1);assert.deepEqual(facts.sidebar.after.rows.map(row=>row.id),remainingDrawerIds);await press('ESC');
  for(const [id,old]of originalPages){const current=browser.get(id);assert.equal(current,old.page);assert.equal(current.view.webContents,old.wc);assert.equal(current.view.webContents.getURL(),old.url);assert.equal(current.navigationEpoch||0,old.epoch);}facts.originalPagesPreserved=true;
  facts.cleanup=await fixture.cleanup();cleaned=true;facts.originalPagesAfter=nativeIdentities();assert.deepEqual(facts.originalPagesAfter,facts.originalPages);await closeFixtureServer(server);server=null;facts.passed=true;facts.completedAt=Date.now();await save();console.log('MOUSE_665_FULLSCREEN_PASS');
 }catch(error){failure=error;facts.error={name:error.name,message:error.message,stack:error.stack};if(sidebarUnderlay)facts.underlayDiagnostics=sidebarUnderlay.diagnostics();await save().catch(()=>{});}
 finally{
  for(const remove of listeners)remove();
  if(win.mouseHtmlFullscreen?.active)await win.mouseHtmlFullscreen.requestExit().catch(()=>{});
  if(newInternal&&fixture)await fixture.js(`MouseNative.desktops('close-tab',{id:${JSON.stringify(newInternal)}})`).catch(()=>{});
  if(fixture&&!cleaned)try{facts.cleanup=await fixture.cleanup();}catch(error){facts.cleanupError=error.message;failure||=error;}
  if(server)await closeFixtureServer(server).catch(error=>{failure||=error;});
  await save().catch(()=>{});process.chdir(previousCwd);
 }
 if(failure){if(!ctx.embedded)app.exit(1);throw failure;}if(!ctx.embedded)app.exit(0);return facts;
};
module.exports.fixtures={fullscreenPage,pageReadback,chromeReadback,headerReadback,assertHeader,drawerReadback,assertDrawer,FULL_RGB,VIDEO_RGB,CORNERS};
