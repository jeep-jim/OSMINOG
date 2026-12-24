'use strict';
// Guest pixels only. Never sample the OS, shell, room thumbnail, or an ungranted
// webContents. Surfaces supplies the same bounds, clipping and readback budget
// as a room transition; these one-shot images do not enter its preview cache.
const {MAX_PIXELS,MAX_PAGES,MAX_CAPTURES,CAPTURE_MS}=require('./mouse-surfaces.cjs');
const MAX_OUTPUT=1950000,MAX_PNG=8*1024*1024,MAX_PREVIEW=262144,PREVIEW_SIDE=1024;
const pending=new WeakMap();
class CaptureError extends Error {constructor(reason){super('Room capture unavailable');this.reason=reason;}}
const denied=(reason='unavailable')=>{throw new CaptureError(reason);};
const sameBox=(a,b)=>a&&b&&['x','y','width','height'].every(k=>a[k]===b[k]);
const intersects=(a,b)=>a.x<b.x+b.width&&a.y<b.y+b.height&&a.x+a.width>b.x&&a.y+a.height>b.y;
const box=r=>r&&['x','y','width','height'].every(k=>Number.isSafeInteger(r[k]))&&r.width>0&&r.height>0;
// Track actual presentation only while a readback is pending. Home status
// updates request layout even when every native rectangle is identical. Those
// are safe; a real move and restoration (ABA) between capture callbacks is not.
// Native references stay in this process and never enter an image or receipt.
function presentation(browser){
 const {win}=browser,values=[...win.getContentSize(),browser.mouseSurfaceHold];
 const roots=win.contentView.children;
 values.push(roots.length,...roots);
 for(const page of browser.layoutPages){
  const {view,clipView}=page;
  values.push(page,view,clipView,view.webContents,page.visible,view.getVisible(),
   clipView?.getVisible(),JSON.stringify([page.bounds,page.captureGeometry,view.getBounds(),clipView?.getBounds()]));
  if(clipView)values.push(clipView.children.length,...clipView.children);
 }
 return values;
}
function presentationWitness(browser){
 let previous=presentation(browser),epoch=0;
 const observe=()=>{
  try{
   const next=presentation(browser);
   if(next.length!==previous.length||next.some((value,i)=>value!==previous[i]))epoch++;
   previous=next;
  }catch{epoch++;}
 };
 return {observe,current:()=>{observe();return epoch===0;}};
}
// The common BrowserWorkspace has only an optional callback, so platforms
// which do not ship Home capture gain no dependency on this macOS feature.
function observeRoomPresentation(browser){pending.get(browser)?.observe();}
function attached(win,page,pin){
 const {view,clipView}=page,root=clipView||view,{clip,bounds}=pin.geometry;
 if(!page.visible||!win.contentView.children.includes(root)||!view.getVisible()||!root.getVisible())return false;
 if(!clipView)return sameBox(view.getBounds(),bounds)&&sameBox(bounds,clip);
 return clipView.children.includes(view)&&sameBox(clipView.getBounds(),clip)&&
  sameBox(view.getBounds(),{...bounds,x:bounds.x-clip.x,y:bounds.y-clip.y});
}
function plan({browser,rows,valid,authorized=valid,signal,roomId}){
 const {win,mouseDesktops:desks,project,session}=browser;
 const {bank,surfaces}=desks,desk=bank.active;
 if(!desk||roomId!==undefined&&roomId!==desk||!project||!session||!Array.isArray(rows)||typeof valid!=='function')denied();
 const room=()=>bank.items.find(r=>r.id===desk);
 const signature=()=>JSON.stringify([room().layout.tree,room().layout.slots]);
 const layout=signature(),generation=surfaces.generation;
 const allowed=()=>!signal?.aborted&&browser.privateMode===false&&!browser.disposed&&browser.project===project&&
  browser.session===session&&browser.win===win&&!win.isDestroyed()&&browser.mouseDesktops===desks&&desks.bank===bank&&
  desks.surfaces===surfaces&&!surfaces.disposed&&!surfaces.locked&&!desks.previews?.locked&&!desks.previews?.disposed&&
  !!room()&&signature()===layout;
 const visible=()=>allowed()&&bank.active===desk&&surfaces.generation===generation&&
  !browser.mouseSurfaceHold&&!surfaces.held&&!browser.mouseHtmlFullscreen?.active&&browser.mouseCanCaptureRoom()===true&&
  win.isVisible()&&!win.isMinimized();
 if(!visible())denied();
 const [w,h]=win.getContentSize(),scale=surfaces.scaleFactor();
 if(!box({x:0,y:0,width:w,height:h})||w>32768||h>32768||!(scale>=1))denied();
 const pins=[],seen=new Set();
 function authorised(pin,check=valid){
  const {row,id,page,wc,frame}=pin;
  return row.id===id&&row.roomId===desk&&check(row)===true&&bank.members[id]===desk&&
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
 const witness=presentationWitness(browser);
 const current=()=>{
  try{
   if(!witness.current()||!visible()||!pins.every(p=>authorised(p)&&presented(p)))return false;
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
 // A copied bitmap can be edited in the trusted screenshot dialog after the
 // live views have been covered. This capability never permits another read.
 // Keep the original grant, document, room and profile checks on its bytes.
 const sourceEligible=()=>{try{return allowed()&&pins.every(pin=>authorised(pin,authorized));}catch{return false;}};
 const eligible=()=>{try{return sourceEligible()&&browser.mouseCanCaptureRoom()===true;}catch{return false;}};
 return {pins,current,eligible,sourceEligible,surfaces,scale,witness};
}
function canCaptureRoom(options){
 try{return !pending.has(options.browser)&&!!plan(options);}catch{return false;}
}
function captureRegion(value){
 if(value===undefined)return null;
 if(!Array.isArray(value)||value.length!==4||!value.every(n=>Number.isFinite(n)&&n>=0&&n<=100)||
    !value[2]||!value[3]||value[0]+value[2]>100||value[1]+value[3]>100)denied('invalid-region');
 return [...value];
}
// Crop the authorised composition, never the native desktop. Neutral pixels
// for unshared windows remain neutral; a region cannot acquire new pixels.
function cropBitmap(out,region){
 if(!region)return out;
 const [x,y,w,h]=region;
 const left=Math.floor(out.width*x/100),top=Math.floor(out.height*y/100);
 const right=Math.min(out.width,Math.ceil(out.width*(x+w)/100));
 const bottom=Math.min(out.height,Math.ceil(out.height*(y+h)/100));
 const width=right-left,height=bottom-top;
 if(width<1||height<1)denied('invalid-region');
 const data=Buffer.alloc(width*height*4);
 for(let row=0;row<height;row++){
  const start=((row+top)*out.width+left)*4;
  out.data.copy(data,row*width*4,start,start+width*4);
 }
 return {data,width,height};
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
function makeInputMap(pins,out,current){
 const rect=p=>{const c=p.geometry.clip;return [(c.x-out.x)*out.sx,(c.y-out.y)*out.sy,c.width*out.sx,c.height*out.sy]};
 function point(id,x,y){
  const p=pins.find(v=>v.id===id);
  if(!p||![x,y].every(v=>Number.isFinite(v)&&v>=0&&v<100))return null;
  const [l,t,w,h]=rect(p),{clip:c,bounds:b,roundTop,roundBottom}=p.geometry;
  const a=Math.floor((x*out.width/100-l)*c.width/w),d=Math.floor((y*out.height/100-t)*c.height/h);
  if(a<0||d<0||a>=c.width||d>=c.height)return null;
  const r=(d<c.height/2?roundTop:roundBottom)||0;
  if(Math.hypot(Math.max(0,r-Math.min(a,c.width-1-a)),Math.max(0,r-Math.min(d,c.height-1-d)))>r)return null;
  return {x:a+c.x-b.x,y:d+c.y-b.y};
 }
 function patchLocal(id,pos){
  const p=pins.find(v=>v.id===id),{bounds:b,clip:c}=p.geometry;
  const [l,t,w,h]=rect(p);
  let s='';
  for(let j=-4;j<=4;j+=2)for(let i=-4;i<=4;i+=2){
   const x=pos.x+b.x-c.x+i,y=pos.y+b.y-c.y+j;
   if(x>=0&&x<c.width&&y>=0&&y<c.height){
    const offset=4*(Math.floor(t+y*h/c.height)*out.width+Math.floor(l+x*w/c.width));
    s+=out.data.toString('hex',offset,offset+4);
   }
  }
  return s;
 }
 return {point,current,patchLocal,patch:(id,x,y)=>patchLocal(id,point(id,x,y))};
}
function draw(out,pin,image,scale){
 if(!image||image.isEmpty())denied('empty-readback');
 const scaleFactor=Math.max(...image.getScaleFactors());
 if(!Number.isFinite(scaleFactor)||scaleFactor<=0||scaleFactor>scale)denied('readback-scale');
 const {width:w,height:h}=image.getSize(scaleFactor),{clip:c,roundBottom,roundTop}=pin.geometry;
 if(!box({x:0,y:0,width:w,height:h})||w*h>pin.pixels||w<c.width-1||h<c.height-1||
    Math.abs(w/c.width-h/c.height)>.02)denied('readback-size');
 const bitmap=image.toBitmap({scaleFactor});
 if(!Buffer.isBuffer(bitmap)||bitmap.length!==w*h*4)denied('readback-bitmap');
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
function preview(image,full,width,height,current){
 // Re-encode only the composed, already authorised bitmap. No extra page or
 // system screenshot, clipboard read, remote upload or source-chat DOM read.
 let png=full,factor=Math.min(1,PREVIEW_SIDE/Math.max(width,height)),w=width,h=height;
 for(let attempt=0;attempt<5;attempt++){
  if(!current())denied('presentation-changed');
  if(factor<1){
   w=Math.max(1,Math.floor(width*factor));h=Math.max(1,Math.floor(height*factor));
   png=image.resize({width:w,height:h,quality:'good'}).toPNG();
  }
  if(!Buffer.isBuffer(png)||png.length<45||png.toString('hex',0,8)!=='89504e470d0a1a0a'||
     png.readUInt32BE(16)!==w||png.readUInt32BE(20)!==h)denied('preview-format');
  if(png.length<=MAX_PREVIEW&&Math.max(w,h)<=PREVIEW_SIDE)
   return {mimeType:'image/png',data:png.toString('base64')};
  factor*=Math.min(.75,Math.sqrt(MAX_PREVIEW/png.length)*.9);
 }
 denied('preview-budget');
}
async function captureRoom(options,nativeImage=require('electron').nativeImage){
 const {browser,signal}=options;
 const region=captureRegion(options.region);
 if(pending.has(browser))denied();
 const {pins,current,eligible,sourceEligible,surfaces,scale,witness}=plan(options);
 pending.set(browser,witness);
 const priorObserver=browser.mouseRoomPresentationObserver;
 browser.mouseRoomPresentationObserver=witness.observe;
 let timer,abort,stopped=false;
 try{
  const expires=performance.now()+CAPTURE_MS;
  const interrupted=new Promise((_,reject)=>{
   abort=()=>reject(new CaptureError(signal?.aborted?'cancelled':'readback-timeout'));
   timer=setTimeout(abort,CAPTURE_MS);
   signal?.addEventListener('abort',abort,{once:true});
  });
  const out=canvas(pins);
  async function sample(pin,release){
   const {clip,bounds}=pin.geometry;
   const region={x:clip.x-bounds.x,y:clip.y-bounds.y,width:clip.width,height:clip.height};
   // Reserve until native completion even if the caller stops waiting.
   const read=Promise.resolve().then(()=>{
    if(stopped||!current())denied('presentation-changed');
    if(performance.now()>=expires)denied('readback-timeout');
    return pin.wc.capturePage(region,{stayHidden:true,stayAwake:false}).catch(()=>denied('native-readback'));
   }).finally(release);
   const image=await Promise.race([read,interrupted]);
   if(stopped||!current())denied('presentation-changed');
   if(performance.now()>=expires)denied('readback-timeout');
   draw(out,pin,image,scale);
  }
  // Bound parallel reads by both the shared native pixel budget and count.
  for(let i=0;i<pins.length;){
   if(!current())denied('presentation-changed');
   if(performance.now()>=expires)denied('readback-timeout');
   const batch=[];
   while(i<pins.length&&batch.length<MAX_CAPTURES){
    const release=surfaces.reserveCapture(pins[i].pixels);
    if(!release)break;
    batch.push(sample(pins[i++],release));
   }
   if(!batch.length)denied('readback-capacity');
   await Promise.all(batch);
  }
  const output=cropBitmap(out,region),{width,height}=output;
  const image=nativeImage.createFromBitmap(output.data,{width,height,scaleFactor:1}),png=image.toPNG();
  if(!Buffer.isBuffer(png)||png.length<24||png.length>MAX_PNG||png.toString('hex',0,8)!=='89504e470d0a1a0a'||
     png.readUInt32BE(16)!==width||png.readUInt32BE(20)!==height)denied('encoding');
  const boundedPreview=options.preview===true?preview(image,png,width,height,current):undefined;
  if(performance.now()>=expires)denied('readback-timeout');
  if(!current())denied('presentation-changed');
  const pct=n=>Math.round(n*1000)/10;
  const boxes=pins.map(({id,geometry:{clip:c}})=>({id,rect:[pct((c.x-out.x)*out.sx/out.width),pct((c.y-out.y)*out.sy/out.height),pct(c.width*out.sx/out.width),pct(c.height*out.sy/out.height)]}));
  return {png,width,height,boxes,...(options.input===true?{inputMap:makeInputMap(pins,out,current)}:{}),ids:pins.map(p=>p.id),eligible,sourceEligible,...(boundedPreview?{preview:boundedPreview}:{})};
 }finally{
  stopped=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);pending.delete(browser);
  if(browser.mouseRoomPresentationObserver===witness.observe){
   if(priorObserver===undefined)delete browser.mouseRoomPresentationObserver;
   else browser.mouseRoomPresentationObserver=priorObserver;
  }
 }
}
module.exports={canCaptureRoom,captureRoom,observeRoomPresentation,CaptureError,capturePreview:preview};

// One already-authorized placed guest. No activation, OS capture or hidden siblings.
module.exports.background=async function(browser,row,allowed,signal){
 const bank=browser.mouseDesktops.bank,tab=browser.tabs.get(row.id),wc=tab?.view?.webContents;
 const current=()=>!signal.aborted&&browser.privateMode===false&&!browser.disposed&&
  bank.active!==row.roomId&&bank.members[row.id]===row.roomId&&row.placed&&
  bank.items.some(r=>r.id===row.roomId&&Object.values(r.layout.slots).includes(row.id))&&
  !!wc&&browser.tabs.get(row.id)===tab&&tab.view.webContents===wc&&!tab.visible&&
  !wc.isDestroyed()&&wc.session===browser.session&&allowed(row);
 if(!current())denied();
 const {width,height}=tab.view.getBounds();
 if(width<2||height<2||width*height>MAX_PIXELS)denied();
 const release=browser.mouseDesktops.surfaces.reserveCapture(Math.min(MAX_PIXELS,width*height*4));
 if(!release)denied();
 let timer;
 try{
  const read=Promise.resolve().then(()=>wc.capturePage(undefined,{stayHidden:true,stayAwake:false})).finally(release);
  let image=await Promise.race([read,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('capture timeout')),1000)})]);
  if(!current()||image.isEmpty())denied();
  const size=image.getSize();
  if(size.width<2||size.height<2)denied();
  if(size.width>1280)image=image.resize({width:1280,quality:'good'});
  const png=image.toPNG();
  if(!current()||png.length>MAX_PNG)denied();
  return {ids:[row.id],png,eligible:current,preview:preview(image,png,png.readUInt32BE(16),png.readUInt32BE(20),current)};
 }finally{clearTimeout(timer)}
};
