'use strict';
// Installed Mac and Windows proof. Owned HTTP fixtures stand in for remote content;
// input, native pages, clipboard, media queries and display pixels are real.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {createFixture,pageHTML,bounded,sleep,sha256,closeFixtureServer}=require('./mouse-631-smoke-helpers.cjs');
const {screen,nativeImage,nativeTheme,clipboard}=require('electron');
const {screenCropGeometry,cornerBackground}=require('./mouse-628-ui-smoke.cjs');
const {staticShellReadback,staticThemeProbe,nativeStaticFrameMatch}=require('./mouse-smoke-frames.cjs');
const {nativeHitTarget}=require('./mouse-smoke-hit-target.cjs');
const {installInputProbe}=require('./mouse-633-smoke-helpers.cjs');
const REPORT='mouse-643-polish.json',VERSION=(['darwin','win32'].includes(process.platform)?'6.0.65':'6.0.46'),QUERY='mouse browser',SUGGESTION='mouse browser tips';
const CUSTOM={light:{top:{mode:'solid',color:'#EACB92',endColor:'#EACB92',opacity:100,angle:0}},dark:{top:{mode:'solid',color:'#1D4B5C',endColor:'#1D4B5C',opacity:100,angle:0}}};
async function observeNativeHover({post,readEvents,until,dispose}){
 try{
  const delivery=await post();if(delivery?.warpResult!==0||delivery?.postAccess!==true)throw Error('643 native hover was not posted');let events;
  // Cursor warping and queued CGEventPost do not prove the renderer has
  // received a mouse move. Observe that single trusted input before styling.
  await until(async()=>{events=await readEvents();return events.some(e=>e.type==='pointermove'&&e.trusted&&e.matches);},'643 observed native traffic hover');
  return{delivery,events};
 }finally{await dispose();}
}
async function withRestoredClipboard(clipboard,report,work){
 const previous=await clipboard.readText();report.clipboardRestored=false;
 try{return await work();}
 finally{await clipboard.writeText(previous);report.clipboardRestored=(await clipboard.readText())===previous;if(!report.clipboardRestored)throw Error('643 original clipboard was not restored');}
}
async function readCopiedAddress(clipboard,expected,until){
 let actual;await until(async()=>{actual=await clipboard.readText();return actual===expected;},'643 actual clipboard address');return actual;
}
async function releaseNativeDrag({release,readEvents,until,dispose}){
 try{
  if(await release()!==true)throw Error('643 native drag release was not posted');
  // CGEventPost only queues the event. Keep the observer alive until the
  // renderer has actually received the trusted release, using its fixed wait.
  await until(async()=>{const events=await readEvents();return events.some(e=>e.type==='pointerup'&&e.trusted);},'643 observed native drag release');
  return await readEvents();
 }finally{await dispose();}
}
function polishThemeProbe(ownerScope,scope=globalThis){
 if(!ownerScope||ownerScope.platform!=='win32'||ownerScope.version!=='6.0.65'||scope.MouseNative?.platform!==ownerScope.platform||scope.MouseNative?.version!==ownerScope.version)throw Error('643 toolbar paint requires the actual installed Windows65 owner and renderer');
 const doc=scope.document,root=doc.documentElement,theme=root.dataset.theme,top=scope.MouseTest?.model?.appearance?.surfaces?.[theme]?.top,expected=theme==='light'?'#EACB92':theme==='dark'?'#1D4B5C':null;
 if(root.dataset.platform!=='win32'||scope.MouseTest?.model?.theme!==theme||root.dataset.surfaceTop!=='custom'||root.dataset.glassTop==='true'||!expected||!top||top.mode!=='solid'||top.color!==expected||top.endColor!==expected||top.opacity!==100||top.angle!==0)throw Error('643 toolbar paint must be the unchanged current custom solid surface');
 const toolbar=doc.querySelector('.toolbar'),strip=doc.querySelector('.toolbar #tabstrip');
 if(!toolbar||!strip||strip.parentElement!==toolbar||!toolbar.isConnected||!strip.isConnected)throw Error('643 toolbar paint owner is missing');
 const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};},valid=r=>Object.values(r).every(Number.isFinite)&&r.width>0&&r.height>0,inside=(a,b)=>a.x>=b.x&&a.y>=b.y&&a.x+a.width<=b.x+b.width&&a.y+a.height<=b.y+b.height,intersects=(a,b)=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;
 const elementBounds=rect(toolbar),stripBounds=rect(strip),viewport={x:0,y:0,width:scope.innerWidth,height:scope.innerHeight};
 if(!valid(elementBounds)||!valid(stripBounds)||!valid(viewport)||!inside(elementBounds,viewport)||!inside(stripBounds,elementBounds))throw Error('643 toolbar paint geometry is invalid');
 const ts=scope.getComputedStyle(toolbar),ss=scope.getComputedStyle(strip),alpha=css=>{const m=/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?))?\s*\)$/i.exec(String(css));return m&&m.slice(1,4).every(v=>Number.isInteger(+v)&&+v>=0&&+v<=255)?{rgb:m.slice(1,4).map(Number),alpha:m[4]===undefined?1:+m[4]}:null;};
 const paint=alpha(ts.backgroundColor),transparent=alpha(ss.backgroundColor),rgb=expected.slice(1).match(/../g).map(v=>parseInt(v,16));
 if(!paint||paint.alpha!==1||!paint.rgb.every((v,i)=>v===rgb[i])||ts.backgroundImage!=='none'||!transparent||transparent.alpha!==0||ss.backgroundImage!=='none'||ss.boxShadow!=='none')throw Error('643 toolbar paint is not the measured opaque solid under a transparent strip');
 for(const e of [root,doc.body,toolbar,strip]){
  const s=scope.getComputedStyle(e);if(s.display==='none'||s.visibility!=='visible'||Number(s.opacity)!==1||s.filter!=='none')throw Error('643 toolbar paint is hidden, filtered or translucent');
 }
 for(const e of [toolbar,strip])for(const pseudo of ['::before','::after']){const s=scope.getComputedStyle(e,pseudo);if(s.content!=='none'&&s.content!=='normal'&&s.display!=='none')throw Error('643 toolbar paint has a generated overlay');}
 // Production fit() gives the strip exactly the width occupied by its tabs.
 // Measure a real toolbar gap outside all visible descendants; never invent
 // spare space inside that fitted strip or change the page to create a witness.
 const observed=[...toolbar.querySelectorAll('*')].map(e=>({e,bounds:rect(e),style:scope.getComputedStyle(e)})).filter(r=>valid(r.bounds)&&r.style.display!=='none'&&r.style.visibility==='visible'&&Number(r.style.opacity)>0);
 const inset=8,y=elementBounds.y+(elementBounds.height-8)/2,interior={x:elementBounds.x+inset,y:elementBounds.y+4,width:elementBounds.width-inset*2,height:elementBounds.height-8};
 const candidates=[interior.x,...observed.map(r=>r.bounds.x+r.bounds.width+inset)].sort((a,b)=>a-b).map(x=>({x,y,width:16,height:8}));
 const bounds=candidates.find(box=>inside(box,interior)&&!observed.some(r=>intersects(r.bounds,{x:box.x-inset,y:box.y,width:box.width+inset*2,height:box.height})));
 if(stripBounds.height<16||!bounds)throw Error('643 toolbar has no unpainted owned gap');
 const points=[[bounds.x+.5,bounds.y+.5],[bounds.x+bounds.width-.5,bounds.y+.5],[bounds.x+.5,bounds.y+bounds.height-.5],[bounds.x+bounds.width-.5,bounds.y+bounds.height-.5],[bounds.x+bounds.width/2,bounds.y+bounds.height/2]];
 if(!points.every(([x,y])=>doc.elementFromPoint(x,y)===toolbar))throw Error('643 toolbar gap is covered or clipped');
 return{source:'computed opaque custom toolbar between its fitted controls',selector:'.toolbar',theme,renderer:{platform:scope.MouseNative.platform,version:scope.MouseNative.version},surface:{...top},elementBounds,stripBounds,inset,bounds,css:ts.backgroundColor,hitCount:points.length,observed:observed.map(r=>({tag:r.e.tagName,id:r.e.id||'',bounds:r.bounds}))};
}
function polishCaptureRegion(selector,scope=globalThis,ownerScope=null){
 const current=ownerScope?.platform==='win32'&&ownerScope?.version==='6.0.65';if(current&&(scope.MouseNative?.platform!==ownerScope.platform||scope.MouseNative?.version!==ownerScope.version||scope.document.documentElement.dataset.platform!=='win32'))throw Error('643 capture region renderer differs from its installed owner');
 const node=scope.document.querySelector(selector);if(!node)throw Error('643 capture region is missing: '+selector);
 const windows=scope.MouseNative?.platform==='win32'||scope.document.documentElement?.dataset?.platform==='win32';
 const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};},box=rect(node),chrome=selector==='.toolbar'||selector==='.traffic-space',insetX=selector==='.toolbar'?(windows?2:8):selector==='.traffic-space'?(windows?3:6):2,insetY=windows&&(selector==='.traffic-space'||(current&&selector==='.toolbar'&&scope.document.documentElement.dataset.paneMode==='square'&&scope.document.documentElement.dataset.viewMode==='grid'))?0:2;
 if(!Object.values(box).every(Number.isFinite)||box.width<=insetX*2||box.height<=insetY*2)throw Error('643 capture region has invalid bounds');
 // Native Mac root corners have a12px mask. The observed pixel(3,3) is
 // exterior antialiasing, absent from the DOM readback. Keep the full controls
 // inside one measured rectangle; Windows retains all three full40x32 controls.
 // Reference/native pixel equality is identical on both platforms.
 const bounds={x:box.x+insetX,y:box.y+insetY,width:box.width-insetX*2,height:box.height-insetY*2},region={label:selector,bounds};
 if(chrome){
  region.controls=[...node.querySelectorAll('button,input,select,.tab-item,.mouse-window-drag-handle')].map(e=>({e,bounds:rect(e),style:scope.getComputedStyle(e)})).filter(row=>row.bounds.width>0&&row.bounds.height>0&&row.style.display!=='none'&&row.style.visibility==='visible').map(({e,bounds})=>({tag:e.tagName,id:e.id||'',action:e.dataset?.window||e.dataset?.action||'',tab:e.dataset?.tab||'',bounds}));
  if(!region.controls.length)throw Error('643 capture region has no visible controls');
  for(const control of region.controls){const r=control.bounds;if(!Object.values(r).every(Number.isFinite)||r.x<bounds.x-.01||r.y<bounds.y-.01||r.x+r.width>bounds.x+bounds.width+.01||r.y+r.height>bounds.y+bounds.height+.01)throw Error('643 capture region would clip a visible control: '+(control.id||control.action||control.tag));}
 }
 return region;
}
function chromeReadback(){
 const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
 const style=e=>{const s=getComputedStyle(e);return{bounds:rect(e),background:s.backgroundColor,image:s.backgroundImage,color:s.color,radii:[s.borderTopLeftRadius,s.borderTopRightRadius,s.borderBottomRightRadius,s.borderBottomLeftRadius],appRegion:s.webkitAppRegion,outline:s.outlineWidth,opacity:s.opacity};};
 const currentPaint=MouseNative.platform==='win32'&&MouseNative.version==='6.0.65'?(()=>{const root=document.documentElement,s=getComputedStyle(document.querySelector('.toolbar'));return{paintContext:{theme:root.dataset.theme,viewMode:root.dataset.viewMode,glassTop:root.dataset.glassTop??null,surfaceTop:root.dataset.surfaceTop??null},toolbarPalette:{panel:s.getPropertyValue('--panel').trim(),text:s.getPropertyValue('--text').trim()}};})():{};
 return{renderer:{platform:MouseNative.platform,version:MouseNative.version},...currentPaint,theme:MouseTest.model.theme,appearance:structuredClone(MouseTest.model.appearance),platform:document.documentElement.dataset.platform,mode:document.documentElement.dataset.paneMode,rootPanel:getComputedStyle(document.documentElement).getPropertyValue('--panel').trim(),rootText:getComputedStyle(document.documentElement).getPropertyValue('--text').trim(),
  toolbar:style(document.querySelector('.toolbar')),workspace:style(document.querySelector('#workspace')),traffic:[...document.querySelectorAll('.traffic-space button')].map(e=>({action:e.dataset.window,...style(e)})),
  tabs:[...document.querySelectorAll('#tabstrip .tab-item')].map(e=>({id:e.dataset.tab,active:e.classList.contains('active'),title:e.title,text:e.querySelector('.tab-title').textContent,tooltip:e.querySelector('.tab-title').title,titleWeight:getComputedStyle(e.querySelector('.tab-title')).fontWeight,buttons:[...e.children].map(b=>style(b)),...style(e)})),
  flowCount:document.querySelectorAll('.mouse-tab-flow').length,panes:[...document.querySelectorAll('#stage .pane')].map(e=>({id:e.dataset.pane,tab:MouseTest.model.slots[e.dataset.pane],...style(e)})),
  dividers:[...document.querySelectorAll('#stage .divider')].map(e=>({path:e.dataset.path,axis:e.dataset.axis,guide:(()=>{const g=getComputedStyle(e,'::before');return{width:g.width,height:g.height,left:g.left,top:g.top,transform:g.transform,borderRadius:g.borderRadius}})(),...style(e)})),slots:structuredClone(MouseTest.model.slots),tree:structuredClone(MouseTest.model.tree)};
}
function polishHomeMark(ownerScope,expectedTheme,scope=globalThis){
 const doc=scope.document,img=doc.querySelector('.pane.active .pane-icon .favicon.mouse-logo'),mark={src:img?.getAttribute('src'),filter:img?scope.getComputedStyle(img).filter:null},current=ownerScope?.platform==='win32'&&ownerScope?.version==='6.0.65';
 if(current){
  const root=doc.documentElement,native=scope.MouseNative,model=scope.MouseTest?.model;
  if(native?.platform!==ownerScope.platform||native?.version!==ownerScope.version||root.dataset.platform!=='win32'||!['light','dark'].includes(expectedTheme)||root.dataset.theme!==expectedTheme||model?.theme!==expectedTheme||root.dataset.private!=='false'||model?.privateMode!==false||!img?.isConnected)throw Error('643 home mark requires the actual ordinary Windows65 renderer and selected theme');
  // start.css deliberately inverts the normal Mouse mark in dark desktop UI.
  // Read the current cascade; keep the historical platform/version contract.
  if(mark.src!=='mouse-head.svg'||mark.filter!==(expectedTheme==='dark'?'invert(1)':'none'))throw Error('643 home mark differs from the current selected theme');
  return{...mark,renderer:{platform:native.platform,version:native.version},theme:root.dataset.theme};
 }
 if(mark.src!=='mouse-head.svg'||mark.filter!=='none')throw Error('643 ordinary home mark differs from the retained contract');
 return mark;
}
function schemeReadback(){return{dark:matchMedia('(prefers-color-scheme: dark)').matches,light:matchMedia('(prefers-color-scheme: light)').matches,initial:globalThis.mouse643Scheme.initial,changes:[...mouse643Scheme.changes],background:getComputedStyle(document.querySelector('#scheme')).backgroundColor,identity:mouse631.identity,timeOrigin:performance.timeOrigin,url:location.href};}
function polishCanonicalReadback(ownerScope,scope=globalThis){
 const root=scope.document?.documentElement,model=scope.MouseTest?.model,native=scope.MouseNative;
 if(ownerScope?.platform!=='win32'||ownerScope?.version!=='6.0.65'||native?.platform!==ownerScope.platform||native?.version!==ownerScope.version||root?.dataset.platform!=='win32'||model?.privateMode!==false||root.dataset.private!=='false')throw Error('643 canonical appearance requires the actual ordinary Windows65 owner and renderer');
 // The dedicated runner refuses a nonempty profile before WRITE. Preserve its
 // original baseline across fixture cleanup and process restart, rather than
 // allowing a stale renderer cache to become the expected saved appearance.
 const exactDefault=value=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')==='paneMode,whiteTone'&&value.paneMode==='rounded'&&value.whiteTone===55;
 if(!exactDefault(scope.MouseAppearance?.DEFAULTS)||!exactDefault(model.appearance)||model.theme!=='light'||root.dataset.theme!=='light'||root.dataset.surfaceTop==='custom'||root.dataset.glassTop==='true')throw Error('643 fresh-profile canonical appearance was not restored');
 return{renderer:{platform:native.platform,version:native.version},theme:model.theme,privateMode:model.privateMode,appearance:JSON.parse(JSON.stringify(model.appearance))};
}
async function polishCanonicalSnapshot(js,store,ownerScope){
 const observed=await js(`(${polishCanonicalReadback.toString()})(${JSON.stringify(ownerScope)})`);await store.queue;
 const nativeAppearance=(await store.get('mouseAppearance')).mouseAppearance;
 assert.deepEqual(nativeAppearance,observed.appearance,'643 canonical store and actual renderer must agree');
 return{...observed,nativeAppearance};
}
function polishRestoredThemeProbe(ownerScope,scope=globalThis,readCanonical=polishCanonicalReadback,readProbe=staticThemeProbe){
 const canonical=readCanonical(ownerScope,scope),probe=readProbe(scope);
 if(probe.source!=='computed opaque toolbar button'||probe.selector!=='.toolbar #new-tab'||probe.theme!==canonical.theme)throw Error('643 restored capture must observe its canonical ordinary toolbar');
 return{...probe,renderer:canonical.renderer,canonicalAppearance:canonical.appearance};
}
module.exports=async ctx=>{
 const {app,win,browser,store,privateMode,startService,globalCapture}=ctx,read=process.argv.includes('--mouse-643-polish-read'),started=Date.now(),budget=read?90000:270000,exit=require('./mouse-smoke-exit.cjs')({app,win});
 let facts={schema:1,version:app.getVersion(),platform:process.platform,arch:process.arch,packaged:app.isPackaged,profile:path.resolve(app.getPath('userData')),pid:process.pid,writePid:process.pid,phase:read?'read':'write',ok:false,writeComplete:false,awaitingRestart:false,physicalUserDeviceVerified:false,nativeInputs:[],drags:[],captures:[]},fixture,native,server,base,error,wrappedWC,originalLoad,originalMake;
 const ownerScope={platform:process.platform,version:app.getVersion()},currentWindows65=ownerScope.platform==='win32'&&ownerScope.version==='6.0.65';
 // WRITE measures CUSTOM; cleanup restores the owned empty-profile baseline.
 // READ binds that canonical state before measuring its unchanged static probe.
 const readThemeProbe=()=>fixture.js(currentWindows65?(read?`(${polishRestoredThemeProbe.toString()})(${JSON.stringify(ownerScope)},globalThis,(${polishCanonicalReadback.toString()}),(${staticThemeProbe.toString()}))`:`(${polishThemeProbe.toString()})(${JSON.stringify(ownerScope)})`):`(${staticThemeProbe.toString()})()`);
 const httpHits=[],save=()=>bounded(fs.writeFile(REPORT,JSON.stringify(facts,null,2)+'\n'),2500,'643 receipt');
 const watchdog=setTimeout(()=>{facts.error={stage:facts.stage,message:'643 fixed native budget exceeded'};void save().finally(()=>exit(1));},budget);
 const stage=async(name,work)=>{facts.stage=name;await save();console.log('MOUSE_643_POLISH_STAGE '+name);return work();};
 async function focus(){app.focus({steal:true});win.show();win.focus();win.webContents.focus();await fixture.until(()=>win.isFocused()&&win.webContents.isFocused(),'643 shell focus');}
 async function click(selector){
  await focus();await fixture.js(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({block:'nearest',inline:'nearest'});true`);await fixture.frame();let hit;
  await fixture.until(async()=>{hit=await fixture.js(`(${nativeHitTarget.toString()})(document.querySelector(${JSON.stringify(selector)}),{})`);return hit.ready;},'643 hit '+selector);
  await fixture.js(`if(!globalThis.__mouse633Input)(${installInputProbe.toString()})();__mouse633Input.begin(${JSON.stringify(selector)})`);
  const b=win.getContentBounds(),point={x:Math.round(b.x+hit.x),y:Math.round(b.y+hit.y)},row={selector,pid:process.pid,source:process.platform==='win32'?'User32':'CGEvent',point,at:Date.now()};facts.nativeInputs.push(row);assert.equal(await native.testClick(point.x,point.y),true);
  await fixture.until(async()=>{row.events=await fixture.js('__mouse633Input.read()');return row.events.some(e=>e.type==='click'&&e.trusted&&e.matches);},'643 native click '+selector);await fixture.frame();return row;
 }
 async function theme(value){await click('#temperature-button');await click('#temperature-panel [data-tone-theme='+value+']');await fixture.until(()=>fixture.js(`MouseTest.model.theme===${JSON.stringify(value)}`),'643 actual selected theme');await click('#temperature-panel .mouse-quick-close');assert.equal(nativeTheme.themeSource,value);assert.equal(nativeTheme.shouldUseDarkColors,value==='dark');}
 async function capture(name,selector,records,{keepPointer=false}={}){
  const filename='mouse-643-'+name+'.png';await fixture.frame();const regions=await fixture.js(`[(${polishCaptureRegion.toString()})(${JSON.stringify(selector)},globalThis,${JSON.stringify(ownerScope)})]`);let shot;
  if(records)shot=await fixture.captureContent(filename,records,{shellRegions:regions,shellWindowCapture:process.platform==='win32',...(currentWindows65?{shellThemeProbe:readThemeProbe}:{})});
  else{
   const display=screen.getDisplayMatching(win.getBounds()),contentBounds=win.getContentBounds(),probe=await readThemeProbe(),background={...probe,...cornerBackground(probe.css)},attempts=[];let png,full,reference;
   if(!keepPointer)await native.testPointer(contentBounds.x+contentBounds.width-3,contentBounds.y+contentBounds.height-3);await fixture.frame();
   for(let attempt=1;attempt<=6;attempt++){
    assert.deepEqual(win.getContentBounds(),contentBounds);reference=await bounded(staticShellReadback(win.webContents,{windowCapture:process.platform==='win32'?{win,regions:[...regions,{label:'current opaque theme',bounds:background.bounds}]}:null}),3500,'643 shell reference');const frame=await bounded(globalCapture.acquire(display),4500,'643 OS display');assert.equal(frame.kind,'screen');assert.ok(frame.backend);
    full=Buffer.from(frame.base.slice(frame.base.indexOf(',')+1),'base64');const screenPixelSize={width:full.readUInt32BE(16),height:full.readUInt32BE(20)},geometry=screenCropGeometry(display.bounds,contentBounds,screenPixelSize),image=nativeImage.createFromBuffer(full).crop(geometry.cropPixels);png=image.toPNG({scaleFactor:1});const pixelSize={width:png.readUInt32BE(16),height:png.readUInt32BE(20)},match=nativeStaticFrameMatch({reference,candidate:{...pixelSize,data:image.toBitmap({scaleFactor:1})},viewport:{width:contentBounds.width,height:contentBounds.height},mapping:geometry.mapping,regions,background});attempts.push({attempt,accepted:match.accepted,shellMatch:match});
    shot={filename,displayFilename:filename.replace(/\.png$/,'-display.png'),sha256:sha256(png),displaySha256:sha256(full),source:'globalCapture.acquire(display)',kind:'screen',backend:frame.backend,screenPixelSize,pixelSize,contentBounds,display:{id:display.id,bounds:display.bounds,workArea:display.workArea,scaleFactor:display.scaleFactor},...geometry,probes:[],native:[],content:[],attempts,shellOnly:true};if(match.accepted)break;await sleep(50);
   }
   await fs.writeFile(filename,png);await fs.writeFile(shot.displayFilename,full);const referenceFilename=filename.replace(/\.png$/,'-shell-reference.png');await fs.writeFile(referenceFilename,reference.png);shot.shell={filename:referenceFilename,sha256:sha256(reference.png),pixelSize:{width:reference.width,height:reference.height},readback:{source:reference.source,...(reference.window?{window:reference.window}:{})},regions,background,match:attempts.at(-1).shellMatch};assert.equal(attempts.at(-1).accepted,true);
  }
  shot.pid=process.pid;facts.captures.push(shot);await save();return filename;
 }
 async function drag(selector,toPoint,records,expect){
  const grid=()=>fixture.js('({ratio:MouseTest.model.tree?.ratio??null,tree:structuredClone(MouseTest.model.tree),slots:structuredClone(MouseTest.model.slots),active:MouseTest.model.active,dragActive:!!MouseTest.model.drag,swapDragActive:!!MouseTest.model.swapDrag})');
  await focus();const hit=await fixture.js(`(${nativeHitTarget.toString()})(document.querySelector(${JSON.stringify(selector)}),{yFraction:.15})`);assert.equal(hit.ready,true);
  await fixture.js(`(()=>{const target=document.querySelector(${JSON.stringify(selector)}),events=[],fn=e=>events.push({type:e.type,trusted:e.isTrusted,matches:e.target===target||target.contains(e.target),x:e.clientX,y:e.clientY});for(const type of ['pointerdown','pointermove','pointerup'])document.addEventListener(type,fn,true);globalThis.__mouse643Drag={events,dispose(){for(const type of ['pointerdown','pointermove','pointerup'])document.removeEventListener(type,fn,true)}}})()`);
  const b=win.getContentBounds(),from={x:Math.round(b.x+hit.x),y:Math.round(b.y+hit.y)},to={x:Math.round(b.x+toPoint.x),y:Math.round(b.y+toPoint.y)},row={selector,pid:process.pid,source:process.platform==='win32'?'User32':'CGEvent',from,to,before:await Promise.all(records.map(fixture.identity)),beforeGrid:await grid(),completed:false};facts.drags.push(row);await save();
  try{assert.equal(await native.testMouse(from.x,from.y,0),true);for(let i=1;i<=12;i++){assert.equal(await native.testMouse(Math.round(from.x+(to.x-from.x)*i/12),Math.round(from.y+(to.y-from.y)*i/12),1),true);await sleep(18);}}
  finally{try{row.events=await releaseNativeDrag({release:()=>native.testMouse(to.x,to.y,2),readEvents:async()=>row.events=await fixture.js('__mouse643Drag.events'),until:fixture.until,dispose:()=>fixture.js('__mouse643Drag.dispose();delete globalThis.__mouse643Drag')});}finally{row.afterGrid=await grid();await save();}}
  await fixture.until(()=>fixture.js('!MouseTest.model.drag&&!MouseTest.model.swapDrag'),'643 native drag settled');await fixture.until(expect,'643 drag changed actual state');row.afterGrid=await grid();row.after=await Promise.all(records.map(fixture.identity));row.before.forEach((v,i)=>fixture.assertIdentity(v,row.after[i]));for(const type of ['pointerdown','pointermove','pointerup'])assert.ok(row.events.some(e=>e.type===type&&e.trusted&&(type!=='pointerdown'||e.matches)));row.completed=true;await save();return row;
 }
 const media=record=>fixture.pageJS(record,'('+schemeReadback.toString()+')()');
 try{
  assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),VERSION);assert.ok((process.platform==='darwin'&&process.arch==='arm64')||(process.platform==='win32'&&process.arch==='x64'),'Supported installed platform/architecture');assert.equal(process.env.CI,'true');assert.equal(facts.profile,path.resolve(process.env.MOUSE_TEST_PROFILE||''));
  if(read){const previous=JSON.parse(await fs.readFile(REPORT,'utf8'));assert.equal(previous.writeComplete,true);assert.equal(previous.awaitingRestart,true);assert.notEqual(previous.pid,process.pid);assert.equal(previous.profile,facts.profile);facts={...previous,phase:'read',ok:false,restart:{pid:process.pid,startedAt:Date.now(),initialNative:{source:nativeTheme.themeSource,dark:nativeTheme.shouldUseDarkColors},initialRenderer:await win.webContents.executeJavaScript('({theme:MouseTest.model.theme,dark:matchMedia("(prefers-color-scheme: dark)").matches})')}};}
  if(read&&currentWindows65){facts.restart.canonicalAppearance=await polishCanonicalSnapshot(source=>win.webContents.executeJavaScript(source),store,ownerScope);assert.deepEqual(facts.restart.canonicalAppearance,facts.write.canonicalAppearance?.after,'643 restart must restore the saved canonical baseline');}
  native=process.platform==='win32'?require('./mouse-windows-input.cjs').createWindowsInput():require('./mouse-native-menu.node');fixture=await createFixture({...ctx,nativeInput:native},'polish643-'+(read?'read':'write'),budget-15000);
  const icon=nativeImage.createFromBitmap(Buffer.alloc(16*16*4,180),{width:16,height:16,scaleFactor:1}).toPNG();
  server=http.createServer((req,res)=>{const url=new URL(req.url,base||'http://127.0.0.1'),index=/^\/page\/(\d+)\/$/.exec(url.pathname);httpHits.push({path:url.pathname,query:url.searchParams.get('q'),method:req.method,at:Date.now()});res.setHeader('Cache-Control','no-store');if(url.pathname==='/suggest'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify([url.searchParams.get('q'),[SUGGESTION,'mouse browser tabs']]));return;}if(url.pathname==='/icon.png'){res.setHeader('Content-Type','image/png');res.end(icon);return;}if(!index){res.writeHead(404);res.end();return;}res.setHeader('Content-Type','text/html; charset=utf-8');res.end(pageHTML(Number(index[1])).replace('</head>','<link rel="icon" href="/icon.png"><style>#scheme{position:fixed;left:20px;top:230px;width:120px;height:40px;background:rgb(241,244,249)}@media(prefers-color-scheme:dark){#scheme{background:rgb(27,41,55)}}</style></head>').replace('</body>','<div id="scheme">Actual page theme</div><script>globalThis.mouse643Scheme={initial:matchMedia("(prefers-color-scheme:dark)").matches,changes:[]};matchMedia("(prefers-color-scheme:dark)").addEventListener("change",e=>mouse643Scheme.changes.push(e.matches));</script></body>'));});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;if(read)facts.restart.fixtureOrigin=base;else facts.fixtureOrigin=base;
  const first=await fixture.open(base+'/page/0/',0),second=await fixture.open(base+'/page/1/',1),records=[first,second];await fixture.setLayout(records);
  if(read){
   await stage('actual-restored-native-theme',async()=>{facts.restart.media=await media(first);facts.restart.appearance=await fixture.js('structuredClone(MouseTest.model.appearance)');if(currentWindows65)assert.deepEqual(facts.restart.appearance,facts.write.canonicalAppearance.after.appearance);assert.equal(facts.restart.initialNative.source,'light');assert.equal(facts.restart.initialNative.dark,false);assert.equal(facts.restart.initialRenderer.theme,'light');assert.equal(facts.restart.initialRenderer.dark,false);assert.equal(facts.restart.media.initial,false);assert.equal(facts.restart.media.dark,false);facts.restart.capture=await capture('restored','.toolbar',records);facts.restart.completedAt=Date.now();});
  }else{
   facts.write={pid:process.pid,startedAt:Date.now(),chrome:[],search:[],scheme:[],address:{},fixtureOnly:true,fixtureOrigin:base,externalSearchProviderVerified:false};
   if(currentWindows65)facts.write.canonicalAppearance={before:await polishCanonicalSnapshot(fixture.js,store,ownerScope)};
   await stage('native-theme-and-custom-header',async()=>{
    await fixture.js(`MouseTest.setAppearance({surfaces:${JSON.stringify(CUSTOM)}})`);
    for(const mode of ['rounded','square']){
     await fixture.js(`MouseTest.setAppearance({paneMode:${JSON.stringify(mode)}})`);await fixture.setLayout(records);
     for(const color of ['light','dark']){await theme(color);await fixture.until(async()=>{const r=await media(first);return r.dark===(color==='dark');},'643 existing page media query');const row={mode,theme:color,state:await fixture.js('('+chromeReadback.toString()+')()'),pages:await Promise.all(records.map(fixture.identity)),media:await media(first),native:{source:nativeTheme.themeSource,dark:nativeTheme.shouldUseDarkColors}};assert.equal(row.state.mode,mode);assert.equal(row.state.flowCount,0);assert.equal(row.state.traffic.length,3);if(mode==='square')assert.ok(row.state.tabs.every(t=>t.radii.every(r=>parseFloat(r)===0)));facts.write.chrome.push(row);await save();row.capture=await capture('chrome-'+mode+'-'+color,'.toolbar',records);if(mode==='square'){const b=win.getContentBounds(),action=process.platform==='win32'?'quit':'minimize',target=row.state.traffic.find(control=>control.action===action).bounds,point={x:Math.round(b.x+target.x+target.width/2),y:Math.round(b.y+target.y+target.height/2)};
      await fixture.js(`(()=>{const target=document.querySelector(${JSON.stringify('.traffic-space [data-window="'+action+'"]')}),events=[],listener=e=>{events.push({type:e.type,trusted:e.isTrusted,matches:target===e.target||target.contains(e.target),x:e.clientX,y:e.clientY});if(events.length>16)events.shift();};document.addEventListener('pointermove',listener,true);globalThis.__mouse643Hover={events,dispose(){document.removeEventListener('pointermove',listener,true);}};})()`);
      const observed=await observeNativeHover({post:()=>native.testPointer(point.x,point.y),readEvents:()=>fixture.js('__mouse643Hover.events'),until:fixture.until,dispose:()=>fixture.js('__mouse643Hover.dispose();delete globalThis.__mouse643Hover')});await fixture.frame();row.hover={action,point,...observed,actual:screen.getCursorScreenPoint(),state:await fixture.js('('+chromeReadback.toString()+')()')};row.hover.capture=await capture('traffic-'+color,'.traffic-space',null,{keepPointer:true});}}
    }
    const before=await fixture.js('('+chromeReadback.toString()+')()'),divider=before.dividers[0],ratio=before.tree.ratio;facts.write.divider={before,drag:await drag('.divider[data-path=""]',{x:divider.bounds.x+28,y:divider.bounds.y+divider.bounds.height*.15},records,()=>fixture.js(`Math.abs(MouseTest.model.tree.ratio-${ratio})>.005`)),after:await fixture.js('('+chromeReadback.toString()+')()')};
    const panes=facts.write.divider.after.panes,target=panes[1],source=panes[0];facts.write.tabDrag={sourceTab:source.tab,targetPane:target.id,drag:await drag('.tab-item[data-tab="'+source.tab+'"] .tab-title',{x:target.bounds.x+target.bounds.width/2,y:target.bounds.y+target.bounds.height/2},records,()=>fixture.js(`MouseTest.model.slots[${JSON.stringify(target.id)}]===${JSON.stringify(source.tab)}`))};facts.write.tabDrag.after=await fixture.js('('+chromeReadback.toString()+')()');
    const after=facts.write.tabDrag.after,dragSource=after.panes.find(p=>p.tab===source.tab),dragTarget=after.panes.find(p=>p.id!==dragSource.id);facts.write.faviconDrag={sourceTab:source.tab,targetPane:dragTarget.id,drag:await drag('.pane[data-pane="'+dragSource.id+'"] .pane-icon',{x:dragTarget.bounds.x+dragTarget.bounds.width/2,y:dragTarget.bounds.y+dragTarget.bounds.height/2},records,()=>fixture.js(`MouseTest.model.slots[${JSON.stringify(dragTarget.id)}]===${JSON.stringify(source.tab)}`))};facts.write.faviconDrag.after=await fixture.js('('+chromeReadback.toString()+')()');await fixture.setLayout(records);
   });
   await stage('address-copy-and-other-desktop-favicon',async()=>{
    const desk=fixture.bank.active,otherDesk=fixture.bank.items.find(x=>x.id!==desk).id;await fixture.switchDesk(otherDesk);const other=await fixture.open(base+'/page/2/',2);await fixture.js(`MouseTest.showClassic(${JSON.stringify(other.id)})`);await fixture.switchDesk(desk);await fixture.setLayout(records);
    const row=facts.write.address;row.before=await fixture.identity(first);row.otherBefore=await fixture.identity(other);
    await withRestoredClipboard(clipboard,row,async()=>{
     await click('.pane[data-pane="p1"] .pane-address input');row.copy=await click('.pane[data-pane="p1"] .pane-address-copy');row.copied=await readCopiedAddress(clipboard,row.before.url,fixture.until);row.afterCopy=await fixture.identity(first);fixture.assertIdentity(row.before,row.afterCopy);
     row.open=await click('.pane[data-pane="p1"] .pane-address-menu');await fixture.until(()=>fixture.js(`!!document.querySelector('#mouse-address-page-list .mouse-address-page[data-tab="${other.id}"] img[src^="data:image/"]')`),'643 actual other-desktop favicon');row.rows=await fixture.js(`Array.from(document.querySelectorAll('#mouse-address-page-list .mouse-address-page'),e=>({id:e.dataset.tab||'',desk:e.dataset.desk||'',kind:e.dataset.kind,title:e.title,text:e.textContent,icon:e.querySelector('img').src}))`);row.capture=await capture('address-pages','#mouse-address-page-list');row.choose=await click('.mouse-address-page[data-tab="'+other.id+'"][data-desk="'+otherDesk+'"]');await fixture.until(()=>fixture.bank.active===otherDesk&&other.page.visible,'643 existing other desktop page activated');row.otherAfter=await fixture.identity(other);row.activeDesk=fixture.bank.active;fixture.assertIdentity(row.otherBefore,row.otherAfter);await fixture.switchDesk(desk);await fixture.setLayout(records);
    });
   });
   await stage('native-new-tab-provider-suggestions',async()=>{
    assert.equal(typeof startService.withSuggestionTransportForTest,'function');
    for(const color of ['light','dark']){
     await theme(color);const savedGrid=await fixture.js('({tree:structuredClone(MouseTest.model.tree),slots:structuredClone(MouseTest.model.slots),active:MouseTest.model.active})');
     const room=currentWindows65?require('./mouse-665-windows-room-capacity-smoke.cjs').fixtures:null,searchFixture=currentWindows65?require('./mouse-625-search-smoke.cjs'):null;
     const homePlacement=currentWindows65?{owner:ownerScope,beforeGrid:savedGrid,before:await fixture.js('('+room.readback.toString()+')()')}:null,otherBefore=currentWindows65?await Promise.all(records.map(fixture.identity)):null;
     const homeInput=await click('#new-tab');await fixture.until(()=>fixture.js('!!document.querySelector(".pane.active .home-query")'),'643 real new tab');const homeId=await fixture.js('MouseTest.model.classicTabId');assert.equal(startService.tabs.has(homeId),true);assert.equal(browser.tabs.has(homeId),false);
     const row={theme:color,query:QUERY,suggestion:SUGGESTION,tabId:homeId,home:{id:homeId,internal:true,hadNativePage:false},savedGrid,otherBefore:otherBefore||await Promise.all(records.map(fixture.identity)),transport:[],loads:[],externalProviderVerified:false,...(homePlacement?{homePlacement}:{})};facts.write.search.push(row);
     if(homePlacement){homePlacement.input=homeInput;homePlacement.after=await fixture.js('('+room.readback.toString()+')()');homePlacement.beforeSubmit=await fixture.js('('+searchFixture.searchPaneReadback.toString()+')()');row.savedGrid=searchFixture.searchGridBeforeSubmit(ownerScope,savedGrid,homeId,homePlacement.beforeSubmit,homePlacement);}
     let homePage,wc;
     await click('.pane.active .home-search-engine');await click('#start-search-engine-dialog [data-search-engine="google"]');row.homeMark=await fixture.js(`(${polishHomeMark.toString()})(${JSON.stringify(ownerScope)},${JSON.stringify(color)})`);row.provider=await fixture.js(`(()=>{const form=document.querySelector('.pane.active .home-search'),button=form.querySelector('.home-search-engine'),query=form.querySelector('.home-query'),a=button.getBoundingClientRect(),b=query.getBoundingClientRect();return{engine:button.dataset.searchEngine||'',label:button.getAttribute('aria-label')||button.title,inside:button.parentElement===form,first:form.firstElementChild===button,icon:!!button.querySelector('.home-search-provider-icon'),button:{x:a.x,y:a.y,width:a.width,height:a.height},query:{x:b.x,y:b.y,width:b.width,height:b.height}}})()`);assert.equal(row.provider.inside,true);assert.equal(row.provider.first,true);assert.equal(row.provider.icon,true);
     const actualURL=base+'/page/3/',requestedURL=browser.mouseSearch.resolve(SUGGESTION);row.requestedURL=requestedURL;row.actualURL=actualURL;originalMake=browser.make;browser.make=function(url,...args){assert.equal(String(url),requestedURL);assert.equal(row.loads.length,0);row.loads.push({requestedURL:String(url),actualURL,at:Date.now()});homePage=originalMake.call(this,actualURL,...args);wc=homePage.view.webContents;return homePage;};
     try{await startService.withSuggestionTransportForTest(async(url,{signal}={})=>{const request=new URL(url),q=request.searchParams.get('q');row.transport.push({url:String(url),query:q,at:Date.now()});assert.equal(q,QUERY);const response=await fetch(base+'/suggest?q='+encodeURIComponent(q),{signal});assert.equal(response.status,200);return response.text();},async()=>{
      row.input=await click('.pane.active .home-query');await fixture.js(`(()=>{const e=document.querySelector('.pane.active .home-query');globalThis.__mouse643SearchInputs=[];e.addEventListener('input',event=>__mouse643SearchInputs.push({trusted:event.isTrusted,value:e.value}));})()`);await win.webContents.insertText(QUERY);await fixture.until(()=>fixture.js(`document.querySelector('.pane.active .home-query').value===${JSON.stringify(QUERY)}`),'643 native query text');
      await fixture.until(()=>fixture.js(`Array.from(document.querySelectorAll('.pane.active .home-search-suggestion .suggestion-title')).some(e=>e.textContent===${JSON.stringify(SUGGESTION)})`),'643 real suggestion response rendered');row.options=await fixture.js(`Array.from(document.querySelectorAll('.pane.active .home-search-suggestion .suggestion-title'),e=>e.textContent)`);row.typed=await fixture.js('__mouse643SearchInputs');row.capture=await capture('search-'+color,'.pane.active .home-search-suggestions');row.submit=await click('.pane.active .home-search-suggestion');await fixture.until(()=>homePage&&!homePage.loading&&!homePage.error&&wc.getURL()===actualURL,'643 suggestion committed to existing tab',15000);
     });row.after={id:homePage.id,webContentsId:wc.id,url:wc.getURL(),sameHomeTab:homePage.id===homeId,newNativePage:browser.get(homeId)===homePage&&!startService.tabs.has(homeId)};assert.equal(row.loads.length,1);assert.equal(row.after.sameHomeTab,true);assert.equal(row.after.newNativePage,true);row.afterGrid=await fixture.js('({tree:structuredClone(MouseTest.model.tree),slots:structuredClone(MouseTest.model.slots),active:MouseTest.model.active})');assert.deepEqual(row.afterGrid,row.savedGrid);row.otherAfter=await Promise.all(records.map(fixture.identity));row.otherBefore.forEach((v,i)=>fixture.assertIdentity(v,row.otherAfter[i]));fixture.created.push({id:homeId,index:3,desk:fixture.bank.active,page:homePage});}
     finally{browser.make=originalMake;originalMake=null;}
     await fixture.js(`MouseNative.desktops('close-tab',{id:${JSON.stringify(homeId)}})`);await fixture.setLayout(records);
    }
   });
   await stage('existing-future-private-real-page-scheme',async()=>{
    const identity=await fixture.identity(first);for(const color of ['dark','light']){await theme(color);await fixture.until(async()=>{const v=await media(first);return v.dark===(color==='dark');},'643 page responds to actual theme');const future=await fixture.open(base+'/page/'+(color==='dark'?4:5)+'/',color==='dark'?4:5);const row={theme:color,native:{source:nativeTheme.themeSource,dark:nativeTheme.shouldUseDarkColors},existing:await media(first),future:await media(future),before:identity,after:await fixture.identity(first)};fixture.assertIdentity(identity,row.after);assert.equal(row.future.initial,color==='dark');facts.write.scheme.push(row);await fixture.setLayout(records);}
    const before=await fixture.identity(first);await privateMode.enter();assert.ok(privateMode.current);await fixture.js('MouseTest.setTheme("dark")');const privateBrowser=privateMode.current.browser,result=await privateBrowser.command('open',{url:base+'/page/6/',lane:'main'}),privatePage=privateBrowser.get(result.id);await fixture.until(()=>!privatePage.loading&&!privatePage.error,'643 private owned page');const privateMedia=await privatePage.view.webContents.executeJavaScript('('+schemeReadback.toString()+')()');assert.equal(privateMedia.initial,true);assert.equal(privateMedia.dark,true);assert.equal(nativeTheme.shouldUseDarkColors,true);await privateMode.leave();await fixture.until(async()=>!(await media(first)).dark,'643 normal native theme restored');facts.write.privateScheme={private:privateMedia,normalBefore:before,normalAfter:await fixture.identity(first),normalMedia:await media(first),native:{source:nativeTheme.themeSource,dark:nativeTheme.shouldUseDarkColors}};fixture.assertIdentity(before,facts.write.privateScheme.normalAfter);assert.equal(facts.write.privateScheme.native.source,'light');
   });
  }
 }catch(cause){error=cause;facts.error={stage:facts.stage,message:cause.message,stack:cause.stack};if(cause.capture)facts.captures.push(cause.capture);}
 finally{
  if(wrappedWC&&!wrappedWC.isDestroyed())wrappedWC.loadURL=originalLoad;if(originalMake)browser.make=originalMake;
  try{if(privateMode.current)await privateMode.leave();if(fixture)facts.cleanup=await fixture.cleanup();}catch(cause){facts.cleanupError={message:cause.message};error||=cause;}
  if(server)await closeFixtureServer(server);if(!read&&facts.write)facts.write.httpHits=httpHits;else if(read)facts.restart.httpHits=httpHits;
 }
 if(!error){try{if(!read){await win.webContents.executeJavaScript('MouseTest.setTheme("light").then(()=>MouseFlush()).then(()=>true)');await store.queue;if(currentWindows65){const restored=facts.write.canonicalAppearance;restored.after=await polishCanonicalSnapshot(fixture.js,store,ownerScope);assert.deepEqual(restored.after,restored.before,'643 cleanup must restore the original canonical appearance');}facts.write.persistedTheme='light';facts.write.completedAt=Date.now();facts.writeComplete=true;facts.awaitingRestart=true;}else{facts.ok=true;facts.awaitingRestart=false;}}catch(cause){if(!currentWindows65)throw cause;error=cause;facts.error={stage:'canonical-appearance-restored',message:cause.message,stack:cause.stack};}}
 if(!error){facts.elapsedMs=Date.now()-started;await save();clearTimeout(watchdog);console.log(read?'MOUSE_643_POLISH_NATIVE_PASS':'MOUSE_643_POLISH_WRITE_PASS');return exit(0);}
 facts.elapsedMs=Date.now()-started;await save();clearTimeout(watchdog);console.error(error);return exit(1);
};
module.exports.chromeReadback=chromeReadback;module.exports.schemeReadback=schemeReadback;module.exports.polishThemeProbe=polishThemeProbe;module.exports.polishCaptureRegion=polishCaptureRegion;
module.exports.polishCanonicalReadback=polishCanonicalReadback;module.exports.polishCanonicalSnapshot=polishCanonicalSnapshot;module.exports.polishRestoredThemeProbe=polishRestoredThemeProbe;
