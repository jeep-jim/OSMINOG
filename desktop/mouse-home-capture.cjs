'use strict';
// Guest pixels only. Never sample the OS, shell, room thumbnail, or an ungranted
// webContents. Surfaces supplies the same bounds, clipping and readback budget
// as a room transition; these one-shot images do not enter its preview cache.
const {MAX_PIXELS,MAX_PAGES,MAX_CAPTURES,CAPTURE_MS}=require('./mouse-surfaces.cjs');
const MAX_OUTPUT=1950000,MAX_PNG=8*1024*1024;
const pending=new WeakSet();
const denied=()=>{throw Error('Room capture unavailable');};
const sameBox=(a,b)=>a&&b&&['x','y','width','height'].every(k=>a[k]===b[k]);
const intersects=(a,b)=>a.x<b.x+b.width&&a.y<b.y+b.height&&a.x+a.width>b.x&&a.y+a.height>b.y;
const box=r=>r&&['x','y','width','height'].every(k=>Number.isSafeInteger(r[k]))&&r.width>0&&r.height>0;
function attached(win,page,pin){
 const {view,clipView}=page,root=clipView||view,{clip,bounds}=pin.geometry;
 if(!page.visible||!win.contentView.children.includes(root)||!view.getVisible()||!root.getVisible())return false;
 if(!clipView)return sameBox(view.getBounds(),bounds)&&sameBox(bounds,clip);
 return clipView.children.includes(view)&&sameBox(clipView.getBounds(),clip)&&
  sameBox(view.getBounds(),{...bounds,x:bounds.x-clip.x,y:bounds.y-clip.y});
}
function plan({browser,rows,valid,signal,roomId}){
 const {win,mouseDesktops:desks,project,session}=browser;
 const {bank,surfaces}=desks,desk=bank.active;
 if(!desk||roomId!==undefined&&roomId!==desk||!project||!session||!Array.isArray(rows)||typeof valid!=='function')denied();
 const room=()=>bank.items.find(r=>r.id===desk);
 const signature=()=>JSON.stringify([room().layout.tree,room().layout.slots]);
 const layout=signature(),generation=surfaces.generation,calls=browser.mouseLayoutCalls;
 const allowed=()=>!signal?.aborted&&browser.privateMode===false&&!browser.disposed&&browser.project===project&&
  browser.session===session&&browser.win===win&&!win.isDestroyed()&&browser.mouseDesktops===desks&&desks.bank===bank&&
  desks.surfaces===surfaces&&!surfaces.disposed&&!surfaces.locked&&!desks.previews?.locked&&!desks.previews?.disposed&&
  !!room()&&signature()===layout;
 const visible=()=>allowed()&&bank.active===desk&&surfaces.generation===generation&&browser.mouseLayoutCalls===calls&&
  !browser.mouseSurfaceHold&&!surfaces.held&&!browser.mouseHtmlFullscreen?.active&&browser.mouseCanCaptureRoom()===true&&
  win.isVisible()&&!win.isMinimized();
 if(!visible())denied();
 const [w,h]=win.getContentSize(),scale=surfaces.scaleFactor();
 if(!box({x:0,y:0,width:w,height:h})||w>32768||h>32768||!(scale>=1))denied();
 const pins=[],seen=new Set();
 function authorised(pin){
  const {row,id,page,wc,frame}=pin;
  return row.id===id&&row.roomId===desk&&valid(row)===true&&bank.members[id]===desk&&
   Object.values(room().layout.slots).includes(id)&&page.id===id&&browser.tabs.get(id)===page&&
   page.project===project&&!page.internal&&!page.ephemeral&&!page.privateMode&&!page.managedExtension&&
   !page.provider&&!page.previewOf&&(!page.lane||page.lane==='main')&&!page.loading&&!page.error&&
   page.view.webContents===wc&&!wc.isDestroyed()&&wc.session===session&&!wc.isLoadingMainFrame()&&
   wc.mainFrame===frame&&!frame.detached&&frame.processId===pin.pid&&frame.routingId===pin.rid&&
   wc.getURL()===pin.url&&page.siteColorDocument===pin.url&&!page.siteColorPending&&
   (page.navigationEpoch||0)===pin.epoch;
 }
 function presented(pin){
  const {id,page}=pin;
  return browser.layoutPages.has(page)&&browser.panels.some(p=>p.id===id)&&surfaces.valid(pin)&&
   (pin.geometry.roundTop||0)===(page.captureGeometry?.roundTop===12&&pin.geometry.clip.y===pin.bounds.y?12:0)&&
   attached(win,page,pin);
 }
 for(const row of rows){
  if(!row||row.roomId!==desk||!row.placed)continue;
  const page=browser.tabs.get(row.id);
  if(!page?.visible||!browser.layoutPages.has(page))continue;
  // DesktopSurfaces.live delegates to mouse/capture-core.js layerGeometry.
  const pin=surfaces.live(row.id);
  if(!pin||seen.has(row.id)||pins.length>=MAX_PAGES)denied();
  const frame=pin.wc.mainFrame;
  Object.assign(pin,{row,frame,pid:frame.processId,rid:frame.routingId});
  const {bounds,clip}=pin.geometry;
  if(!box(clip)||!box(bounds)||clip.x<0||clip.y<0||clip.x+clip.width>w||clip.y+clip.height>h||
     !presented(pin)||!authorised(pin))denied();
  pin.pixels=Math.ceil(clip.width*scale)*Math.ceil(clip.height*scale);
  if(!Number.isSafeInteger(pin.pixels)||pin.pixels>MAX_PIXELS)denied();
  seen.add(row.id);pins.push(pin);
 }
 if(!pins.length)denied();
 const current=()=>{
  try{
   if(!visible()||!pins.every(p=>authorised(p)&&presented(p)))return false;
   // A second guest, including a non-shared guest, may obscure a pane. Never
   // recover content from behind it or guess a native stacking order.
   for(const other of browser.layoutPages){
    if(!other.visible)continue;
    const clip=other.captureGeometry?.clip;
    if(!box(clip)||pins.some(p=>p.page!==other&&intersects(clip,p.geometry.clip)))return false;
   }
   return true;
  }catch{return false;}
 };
 if(!current())denied();
 // Delivery may be to a chat in another room. No further pixels are read
 // after capture. Revalidate the exact original documents and grant there.
 const eligible=()=>{try{return allowed()&&browser.mouseCanCaptureRoom()===true&&pins.every(authorised);}catch{return false;}};
 return {pins,current,eligible,surfaces,scale};
}
function canCaptureRoom(options){
 try{return !pending.has(options.browser)&&!!plan(options);}catch{return false;}
}
function canvas(pins){
 const clips=pins.map(p=>p.geometry.clip);
 const x=Math.min(...clips.map(c=>c.x)),y=Math.min(...clips.map(c=>c.y));
 const w=Math.max(...clips.map(c=>c.x+c.width))-x,h=Math.max(...clips.map(c=>c.y+c.height))-y;
 const factor=Math.min(1,Math.sqrt(MAX_OUTPUT/(w*h)),3840/Math.max(w,h));
 const width=Math.floor(w*factor),height=Math.floor(h*factor);
 if(!width||!height||width*height>MAX_OUTPUT)denied();
 // Unshared areas remain a neutral, opaque background.
 const data=Buffer.alloc(width*height*4,Buffer.from([242,242,242,255]));
 return {data,width,height,x,y,sx:width/w,sy:height/h};
}
function draw(out,pin,image,scale){
 if(!image||image.isEmpty())denied();
 const scaleFactor=Math.max(...image.getScaleFactors());
 if(!Number.isFinite(scaleFactor)||scaleFactor<=0||scaleFactor>scale)denied();
 const {width:w,height:h}=image.getSize(scaleFactor),{clip:c,roundBottom,roundTop}=pin.geometry;
 if(!box({x:0,y:0,width:w,height:h})||w*h>pin.pixels||w<c.width-1||h<c.height-1||
    Math.abs(w/c.width-h/c.height)>.02)denied();
 const bitmap=image.toBitmap({scaleFactor});
 if(!Buffer.isBuffer(bitmap)||bitmap.length!==w*h*4)denied();
 const left=Math.round((c.x-out.x)*out.sx),right=Math.round((c.x+c.width-out.x)*out.sx);
 const top=Math.round((c.y-out.y)*out.sy),bottom=Math.round((c.y+c.height-out.y)*out.sy);
 if(right<=left||bottom<=top)denied();
 const radiusLimit=Math.min(c.width/2,roundBottom&&roundTop?c.height/2:c.height);
 const lower=Math.min(roundBottom||0,radiusLimit),upper=Math.min(roundTop||0,radiusLimit);
 const src=new Uint32Array(bitmap.buffer,bitmap.byteOffset,w*h);
 const dst=new Uint32Array(out.data.buffer,out.data.byteOffset,out.width*out.height);
 for(let y=top;y<bottom;y++){
  const fy=(y-top+.5)/(bottom-top),sy=Math.floor(fy*h)*w;
  const radius=fy*c.height<upper?upper:lower,dy=radius-(fy*c.height<upper?fy:1-fy)*c.height;
  for(let x=left;x<right;x++){
   const fx=(x-left+.5)/(right-left),dx=radius-Math.min(fx,1-fx)*c.width;
   if(dx>0&&dy>0&&dx*dx+dy*dy>radius*radius)continue;
   const i=sy+Math.floor(fx*w);
   if(bitmap[i*4+3]===255)dst[y*out.width+x]=src[i];
  }
 }
}
async function captureRoom(options,nativeImage=require('electron').nativeImage){
 const {browser,signal}=options;
 if(pending.has(browser))denied();
 const {pins,current,eligible,surfaces,scale}=plan(options);
 pending.add(browser);
 let timer,abort,stopped=false;
 try{
  const expires=performance.now()+CAPTURE_MS;
  const interrupted=new Promise((_,reject)=>{
   abort=()=>reject(Error('Room capture cancelled'));
   timer=setTimeout(abort,CAPTURE_MS);
   signal?.addEventListener('abort',abort,{once:true});
  });
  const out=canvas(pins);
  async function sample(pin,release){
   const {clip,bounds}=pin.geometry;
   const region={x:clip.x-bounds.x,y:clip.y-bounds.y,width:clip.width,height:clip.height};
   // Reserve until native completion even if the caller stops waiting.
   const read=Promise.resolve().then(()=>{
    if(stopped||!current()||performance.now()>=expires)denied();
    return pin.wc.capturePage(region,{stayHidden:true,stayAwake:false});
   }).finally(release);
   const image=await Promise.race([read,interrupted]);
   if(stopped||!current()||performance.now()>=expires)denied();
   draw(out,pin,image,scale);
  }
  // Bound parallel reads by both the shared native pixel budget and count.
  for(let i=0;i<pins.length;){
   if(!current()||performance.now()>=expires)denied();
   const batch=[];
   while(i<pins.length&&batch.length<MAX_CAPTURES){
    const release=surfaces.reserveCapture(pins[i].pixels);
    if(!release)break;
    batch.push(sample(pins[i++],release));
   }
   if(!batch.length)denied();
   await Promise.all(batch);
  }
  const {width,height}=out;
  const png=nativeImage.createFromBitmap(out.data,{width,height,scaleFactor:1}).toPNG();
  if(!Buffer.isBuffer(png)||png.length<24||png.length>MAX_PNG||png.toString('hex',0,8)!=='89504e470d0a1a0a'||
     png.readUInt32BE(16)!==width||png.readUInt32BE(20)!==height||performance.now()>=expires||!current())denied();
  return {png,width,height,ids:pins.map(p=>p.id),eligible};
 }finally{
  stopped=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);pending.delete(browser);
 }
}
module.exports={canCaptureRoom,captureRoom};
