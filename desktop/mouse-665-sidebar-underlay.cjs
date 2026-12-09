'use strict';
// Installed owner proof only. Original OS/guest PNGs are retained; this module
// never changes page paint, clipping, selection, capture retries or deadlines.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const {nativeBitmap}=require('./mouse-smoke-frames.cjs');
const {windowClipGeometry,fullyVisiblePixel}=require('./mouse-665-window-clip.cjs');
const L=require('./mouse/layout.js');
const SCHEMA='mouse665-sidebar-underlay/v1',ENCODING='BGRA8-premultiplied';
const sha256=value=>createHash('sha256').update(value).digest('hex'),number=value=>typeof value==='number'&&Number.isFinite(value);
const rect=value=>value&&['x','y','width','height'].every(key=>number(value[key]))&&value.width>0&&value.height>0;
const contains=(outer,inner)=>rect(outer)&&rect(inner)&&inner.x>=outer.x&&inner.y>=outer.y&&inner.x+inner.width<=outer.x+outer.width&&inner.y+inner.height<=outer.y+outer.height;
const rgba=(bitmap,x,y)=>{assert.ok(Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0&&x<bitmap.width&&y<bitmap.height);const i=(y*bitmap.width+x)*4;return[bitmap.data[i+2],bitmap.data[i+1],bitmap.data[i],bitmap.data[i+3]];};
const close=(a,b)=>a[3]===255&&b[3]===255&&a.slice(0,3).every((v,i)=>Math.abs(v-b[i])<=2);

function documentReadback(){
 const box=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
 const effects=e=>{const s=getComputedStyle(e);return{opacity:s.opacity,transform:s.transform,filter:s.filter,backdropFilter:s.backdropFilter,mixBlendMode:s.mixBlendMode,animationName:s.animationName,transitionDuration:s.transitionDuration,animations:e.getAnimations().length};};
 const corners=[...document.querySelectorAll('.mouse665-corner')].map(e=>{const s=getComputedStyle(e),ancestors=[];for(let p=e.parentElement;p;p=p.parentElement)ancestors.push(effects(p));return{index:Number(e.dataset.corner),bounds:box(e),backgroundColor:s.backgroundColor,backgroundImage:s.backgroundImage,position:s.position,display:s.display,visibility:s.visibility,zIndex:s.zIndex,borderRadius:s.borderRadius,effects:effects(e),ancestors};});
 return{index:mouse631.index,identity:mouse631.identity,timeOrigin:performance.timeOrigin,url:location.href,viewport:{width:innerWidth,height:innerHeight},scrollX,scrollY,corners};
}
function validateDocument(page){
 const d=page.document,n=page.native,b=n.actualBounds;
 assert.ok(typeof page.tabId==='string'&&page.tabId&&Number.isInteger(page.index)&&page.index>0&&Number.isInteger(page.webContentsId)&&page.webContentsId>0&&Number.isInteger(page.rendererPid)&&page.rendererPid>0);
 assert.ok(typeof page.url==='string'&&page.url===d.url&&page.zoom===1&&Number.isInteger(page.navigationEpoch)&&page.navigationEpoch>=0);
 assert.ok(d.index===page.index&&typeof d.identity==='string'&&d.identity.length>0&&number(d.timeOrigin)&&d.timeOrigin>0&&number(d.scrollX)&&number(d.scrollY));
 assert.ok(rect(b)&&Number.isInteger(b.x)&&Number.isInteger(b.y)&&Number.isInteger(b.width)&&Number.isInteger(b.height));
 assert.deepEqual(d.viewport,{width:b.width,height:b.height});
 assert.ok(n.tabId===page.tabId&&n.webContentsId===page.webContentsId&&n.index===page.index&&n.desk===page.desk);
 assert.ok(['visible','parentVisible','cachedVisible','attached'].every(key=>n[key]===true));
 const v=n.viewBounds,p=n.parentBounds;assert.ok(rect(v)&&(p===null||rect(p)));
 assert.deepEqual(b,{x:v.x+(p?.x||0),y:v.y+(p?.y||0),width:v.width,height:v.height});assert.deepEqual(n.bounds,b);
 assert.ok(page.captureGeometry&&[0,12].includes(page.captureGeometry.roundBottom));assert.deepEqual(page.captureGeometry.clip,p||b);
 assert.ok(Array.isArray(d.corners)&&d.corners.length===4);
 const noEffects=e=>e&&e.opacity==='1'&&e.transform==='none'&&e.filter==='none'&&e.backdropFilter==='none'&&e.mixBlendMode==='normal'&&e.animationName==='none'&&e.transitionDuration.split(',').every(v=>v.trim()==='0s')&&e.animations===0;
 d.corners.forEach((corner,index)=>{
  assert.equal(corner.index,index);assert.ok(rect(corner.bounds)&&corner.bounds.width===96&&corner.bounds.height===56);
  assert.deepEqual(corner.bounds,{x:index%2?b.width-96:0,y:index>=2?b.height-56:0,width:96,height:56});
  assert.ok(/^rgb\(\d+, \d+, \d+\)$/.test(corner.backgroundColor)&&corner.backgroundImage==='none'&&corner.position==='fixed'&&corner.display==='block'&&corner.visibility==='visible'&&corner.zIndex==='20'&&corner.borderRadius==='0px');
  assert.ok(noEffects(corner.effects)&&Array.isArray(corner.ancestors)&&corner.ancestors.length===3&&corner.ancestors.every(noEffects));
 });
}
function validateSnapshot(value,{panelOpen,pid,windowNumber}={}){
 assert.equal(value.schema,SCHEMA);assert.ok(Number.isInteger(value.pid)&&value.pid>0&&Number.isInteger(value.windowNumber)&&value.windowNumber>0&&number(value.observedAt));
 if(pid!==undefined)assert.equal(value.pid,pid);if(windowNumber!==undefined)assert.equal(value.windowNumber,windowNumber);
 assert.ok(rect(value.contentBounds)&&rect(value.windowBounds)&&value.nativeFullscreen===false);
 assert.deepEqual(value.panel,{open:panelOpen,hidden:!panelOpen});
 assert.ok(value.room&&value.room.classicTabId===''&&value.room.focusPane===''&&value.room.focusAI===false&&value.room.switching===false);
 const leaves=L.leaves(value.room.tree);assert.equal(leaves.length,12);assert.equal(Object.keys(value.room.slots).length,12);
 assert.ok(Array.isArray(value.pages)&&value.pages.length===12);
 assert.deepEqual(value.pages.map(p=>p.tabId),leaves.map(p=>value.room.slots[p]));
 assert.equal(new Set(value.pages.map(p=>p.tabId)).size,12);assert.equal(new Set(value.pages.map(p=>p.webContentsId)).size,12);
 assert.deepEqual(value.visibleTabIds,[...value.pages.map(p=>p.tabId)].sort());
 for(const p of value.pages){validateDocument(p);assert.equal(p.desk,value.room.desktopId);assert.ok(contains({x:0,y:0,width:value.contentBounds.width,height:value.contentBounds.height},p.native.actualBounds));}
 return value;
}
function sameSnapshot(before,after){
 validateSnapshot(before,{panelOpen:before.panel.open});validateSnapshot(after,{panelOpen:after.panel.open,pid:before.pid,windowNumber:before.windowNumber});
 assert.deepEqual({...after,observedAt:0,panel:null},{...before,observedAt:0,panel:null},'The current native underlay changed its live document, owner, layout or static corner paint');
}
function sampleOwner(snapshot,x,y,scale){
 assert.ok(number(scale)&&scale>0&&Number.isInteger(x)&&Number.isInteger(y));
 const css={x:x/scale,y:y/scale,width:1/scale,height:1/scale},pages=snapshot.pages.filter(page=>contains(page.native.actualBounds,css)&&contains(page.captureGeometry.clip,css));
 assert.equal(pages.length,1,'Every alpha pixel needs one current native page owner');
 const page=pages[0],b=page.native.actualBounds,local={...css,x:css.x-b.x,y:css.y-b.y};
 const corners=page.document.corners.filter(c=>contains(c.bounds,local));assert.equal(corners.length,1,'Underlay pixel must lie completely in an observed static fixture corner');
 assert.ok(Number.isInteger(b.x*scale)&&Number.isInteger(b.y*scale));
 return{tabId:page.tabId,index:page.index,webContentsId:page.webContentsId,rendererPid:page.rendererPid,corner:corners[0].index,x:x-b.x*scale,y:y-b.y*scale};
}
function alphaSamples(reference,regions,viewport,mapping,clip,snapshot){
 const sx=reference.width/viewport.width,sy=reference.height/viewport.height;assert.equal(sx,sy);assert.equal(sx,clip.backingScaleFactor);assert.equal(mapping.scaleX,sx);assert.equal(mapping.scaleY,sy);
 assert.equal(mapping.originX,0,'Current guest paint requires the same unshifted native pixel lattice');assert.equal(mapping.originY,0,'Current guest paint requires the same unshifted native pixel lattice');
 const samples=[];
 for(const region of regions){assert.equal(region.label,'#room-tabs-panel');const b=region.bounds;assert.ok(rect(b));const inset=Math.min(1,b.width/4,b.height/4);
  for(let y=Math.ceil((b.y+inset)*sy);y<Math.floor((b.y+b.height-inset)*sy);y++)for(let x=Math.ceil((b.x+inset)*sx);x<Math.floor((b.x+b.width-inset)*sx);x++){
   const a=rgba(reference,x,y);if(a[3]===255)continue;
   const actual={x:Math.floor(mapping.originX+(x+.5)/sx*mapping.scaleX),y:Math.floor(mapping.originY+(y+.5)/sy*mapping.scaleY)};
   assert.ok(fullyVisiblePixel(clip,{x,y,sx,sy,actual,mapping}),'Sidebar underlay may not skip a clipped alpha pixel');
   samples.push({x,y,actual,owner:sampleOwner(snapshot,x,y,sx)});
  }
 }
 assert.ok(samples.length>0&&samples.length<=4096,'Bounded real sidebar alpha pixels are required');
 return samples;
}
function validatePaint(underlay,before,after,samples,snapshot,scale){
 const byId=values=>new Map(values.map(v=>[v.page.tabId,v]));const b=byId(before),a=byId(after);
 const ids=[...new Set(samples.map(s=>s.owner.tabId))].sort();assert.deepEqual([...b.keys()].sort(),ids);assert.deepEqual([...a.keys()].sort(),ids);
 for(const sample of samples){
  assert.deepEqual(sample.owner,sampleOwner(snapshot,sample.x,sample.y,scale));
  const first=b.get(sample.owner.tabId),last=a.get(sample.owner.tabId),p=sample.owner;
  assert.deepEqual(first.page,last.page);assert.deepEqual(first.page,snapshot.pages.find(v=>v.tabId===p.tabId));
  for(const item of [first,last]){assert.equal(item.source,'capturePage');assert.equal(item.encoding,ENCODING);assert.equal(item.width,item.page.native.actualBounds.width*scale);assert.equal(item.height,item.page.native.actualBounds.height*scale);}
  const x=rgba(first,p.x,p.y),y=rgba(last,p.x,p.y),native=rgba(underlay,sample.actual.x,sample.actual.y);
  assert.deepEqual(x,y,'Actual current guest pixels changed across the native candidate');assert.ok(close(native,x),'Original before-open OS pixel is not the current owned guest paint');
  const css=first.page.document.corners[p.corner].backgroundColor.match(/\d+/g).map(Number);assert.deepEqual(x,[...css,255],'Current guest PNG does not show its observed static corner');
 }
 return{...underlay,source:'current owned native underlay',schema:SCHEMA,encoding:ENCODING,allowedPixels:new Set(samples.map(s=>s.x+','+s.y))};
}

function createSidebarUnderlay({win,browser,fixture,records,globalCapture,native,screen,nativeImage,output,fixtureOrigin}){
 const {bounded}=require('./mouse-631-smoke-helpers.cjs'),{screenCropGeometry}=require('./mouse-628-ui-smoke.cjs');
 const {js,pageJS}=fixture;let original=null,latest=null;
 const serial=phase=>phase?{phase:phase.phase,sequence:phase.sequence,startedAt:phase.startedAt,completedAt:phase.completedAt,before:phase.before,after:phase.after,images:phase.images.map(({png,data,...v})=>({...v,bitmapSha256:sha256(data)}))}:null;
 async function snapshot(panelOpen){
  const raw=native.testWindowClip(),state=await js('(()=>{const m=MouseTest.model,p=document.querySelector("#room-tabs-panel");return{room:{desktopId:m.desktopId,tree:structuredClone(m.tree),slots:structuredClone(m.slots),classicTabId:m.classicTabId,focusPane:m.focusPane,focusAI:m.focusAI,switching:m.switching},panel:{open:p.open,hidden:p.hidden}}})()');
  const current=L.leaves(state.room.tree).map(p=>records.find(r=>r.id===state.room.slots[p]));assert.equal(current.length,12);assert.ok(current.every(Boolean));
  const pages=await Promise.all(current.map(async record=>{const page=browser.get(record.id);assert.equal(page,record.page);const wc=page.view.webContents,n=fixture.nativeState(record);assert.equal(wc.getURL(),fixtureOrigin+'/page/'+record.index+'/');return{tabId:record.id,index:record.index,desk:n.desk,webContentsId:wc.id,rendererPid:wc.getOSProcessId(),url:wc.getURL(),navigationEpoch:page.navigationEpoch||0,zoom:wc.getZoomFactor(),native:n,captureGeometry:structuredClone(page.captureGeometry),document:await pageJS(record,'('+documentReadback.toString()+')()')};}));
  const value={schema:SCHEMA,pid:process.pid,windowNumber:raw.windowNumber,observedAt:Date.now(),windowBounds:win.getBounds(),contentBounds:win.getContentBounds(),nativeFullscreen:win.isFullScreen(),...state,pages,visibleTabIds:[...browser.tabs.values()].filter(p=>p.visible&&p.view.getVisible()&&(p.clipView?.getVisible()??true)).map(p=>p.id).sort()};
  validateSnapshot(value,{panelOpen,pid:process.pid,windowNumber:raw.windowNumber});if(original)sameSnapshot(original.before,value);return value;
 }
 async function prepare(){
  assert.equal(process.platform,'darwin');const startedAt=Date.now(),before=await bounded(snapshot(false),1500,'sidebar underlay owner snapshot'),display=screen.getDisplayMatching(win.getBounds()),contentBounds=win.getContentBounds();
  const windowClip={startedAt:Date.now(),before:native.testWindowClip(),acquisitionStartedAt:Date.now()};
  const frame=await bounded(globalCapture.acquire(display),4500,'665 actual before-open sidebar underlay');windowClip.acquisitionCompletedAt=Date.now();windowClip.after=native.testWindowClip();windowClip.completedAt=Date.now();
  assert.equal(frame.kind,'screen');assert.ok(['ScreenCaptureKit','desktopCapturer'].includes(frame.backend));
  const full=Buffer.from(frame.base.slice(frame.base.indexOf(',')+1),'base64'),screenPixelSize={width:full.readUInt32BE(16),height:full.readUInt32BE(20)},geometry=screenCropGeometry(display.bounds,contentBounds,screenPixelSize),image=nativeImage.createFromBuffer(full).crop(geometry.cropPixels),png=image.toPNG({scaleFactor:1}),pixelSize={width:png.readUInt32BE(16),height:png.readUInt32BE(20)},bitmap=nativeBitmap(image,pixelSize);
  const filename='mouse665-fullscreen-sidebar-underlay.png',displayFilename='mouse665-fullscreen-sidebar-underlay-display.png';
  await fs.writeFile(path.join(output,filename),png,{flag:'wx'});await fs.writeFile(path.join(output,displayFilename),full,{flag:'wx'});
  original={schema:SCHEMA,source:'globalCapture.acquire(display)',kind:frame.kind,backend:frame.backend,pid:process.pid,startedAt,before,windowClip,contentBounds,display:{id:display.id,bounds:display.bounds,scaleFactor:display.scaleFactor},screenPixelSize,pixelSize,...geometry,filename,sha256:sha256(png),displayFilename,displaySha256:sha256(full),bitmapSha256:sha256(bitmap.data),encoding:ENCODING};
  const clip=windowClipGeometry(windowClip,{pid:process.pid,contentBounds,display});original.after=await bounded(snapshot(false),1500,'sidebar after-underlay owner snapshot');sameSnapshot(before,original.after);assert.equal(clip.windowNumber,before.windowNumber);original.completedAt=Date.now();
  return{receipt:original,bitmap:{...bitmap,fileSha256:original.sha256},clip};
 }
 async function readGuests(samples,phase,sequence){
  const startedAt=Date.now(),before=await snapshot(true),ids=[...new Set(samples.map(s=>s.owner.tabId))];assert.equal(ids.length,2,'Both lower sidebar corners require their two current native owners');
  latest={phase,sequence,startedAt,before,images:[]};
  const images=await Promise.all(ids.map(async id=>{const record=records.find(r=>r.id===id),page=before.pages.find(v=>v.tabId===id);assert.ok(record&&page&&browser.get(id)===record.page);const acquiredAt=Date.now(),image=await record.page.view.webContents.capturePage(),scales=image.getScaleFactors?.()||[1],scale=Math.max(...scales);assert.equal(scale,original.windowClip.before.backingScaleFactor);const png=image.toPNG({scaleFactor:scale}),size={width:png.readUInt32BE(16),height:png.readUInt32BE(20)},value={...nativeBitmap(image,size,scale),png,page,source:'capturePage',encoding:ENCODING,filename:'mouse665-fullscreen-sidebar-underlay-attempt-'+sequence+'-page-'+page.index+'-'+phase+'.png',sha256:sha256(png),startedAt:acquiredAt,completedAt:Date.now()};await fs.writeFile(path.join(output,value.filename),png,{flag:'wx'});latest.images.push(value);return value;}));
  const after=await snapshot(true);sameSnapshot(before,after);latest={phase,sequence,startedAt,completedAt:Date.now(),before,after,images};return latest;
 }
 async function publish(proof){
  return{schema:SCHEMA,encoding:ENCODING,original,referenceBitmapSha256:proof.referenceBitmapSha256,samples:proof.samples,before:serial(proof.before),after:serial(proof.after)};
 }
 return{prepare,snapshot,readGuests,publish,alphaSamples,validatePaint,diagnostics:()=>({original,latest:serial(latest)})};
}
module.exports={SCHEMA,ENCODING,documentReadback,validateDocument,validateSnapshot,sameSnapshot,sampleOwner,alphaSamples,validatePaint,createSidebarUnderlay};
