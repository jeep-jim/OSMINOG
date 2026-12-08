'use strict';
// CI-only passive screen observation. No window-source thumbnail, GetDC,
// PrintWindow, focus, repaint, resizing, permission request or capture fallback.
const assert=require('node:assert/strict'),path=require('node:path'),{createHash}=require('node:crypto');
const SOURCE='Windows desktopCapturer screen crop';
const OBSERVATION_SOURCE='User32 client geometry and bounded Z-order';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

function validateObservation(value,{pid,hwnd,physicalBounds}){
 assert.equal(value?.schema,1);assert.equal(value.source,OBSERVATION_SOURCE);
 assert.equal(value.dpiAwareness,'PER_MONITOR_AWARE_V2');assert.equal(value.ownershipChecks,2);
 assert.deepEqual(value.state,{hwnd,pid,foreground:hwnd,visible:true,minimized:false,cloaked:false,cloakedHresult:0,clientBounds:physicalBounds});
 assert.ok(Number.isFinite(value.elapsedMs)&&value.elapsedMs>=0&&value.elapsedMs<=1000);
 const z=value.zOrder;assert.deepEqual(Object.keys(z||{}).sort(),['above','cloakedAbove','limit','overlapping','reachedOwner','visibleAbove']);
 assert.equal(z.limit,512);assert.equal(z.overlapping,0);assert.equal(z.reachedOwner,true);
 for(const key of ['above','cloakedAbove','visibleAbove'])assert.ok(Number.isInteger(z[key])&&z[key]>=0&&z[key]<=512);
 assert.ok(z.cloakedAbove+z.visibleAbove<=z.above);return value;
}

async function captureOwnClient(win,globalCapture,{runtime=process,screen,nativeImage,execFile=require('node:child_process').execFile,timeoutMs=3500,now=()=>performance.now()}={}){
 assert.equal(runtime.platform,'win32');assert.equal(runtime.env.CI,'true');
 assert.ok(runtime.argv.some(flag=>['--mouse-665-owner-write','--mouse-665-owner-read','--mouse-665-fullscreen-smoke','--mouse-665-gesture-smoke','--mouse-windows-smoke','--mouse-662-notebook-smoke'].includes(flag)));
 assert.ok(Number.isInteger(runtime.pid)&&runtime.pid>0&&path.win32.isAbsolute(runtime.env.MOUSE_TEST_PROFILE||''));
 const python=runtime.env.MOUSE_WINDOWS_TEST_PYTHON,driver=runtime.env.MOUSE_WINDOWS_TEST_DRIVER;
 assert.ok(path.win32.isAbsolute(python||'')&&path.win32.isAbsolute(driver||''));
 assert.ok(Number.isFinite(timeoutMs)&&timeoutMs>0&&timeoutMs<=3500);
 assert.equal(globalCapture?.platform,'win32');assert.equal(globalCapture.permission(),'not-required');
 if(!screen||!nativeImage){const electron=require('electron');screen||=electron.screen;nativeImage||=electron.nativeImage;}
 const started=now(),deadline=started+timeoutMs;
 function remaining(){const value=deadline-now();assert.ok(value>0,'Passive own-client capture exceeded its unchanged deadline');return value;}
 function rectangle(value,physical=false){
  assert.deepEqual(Object.keys(value||{}).sort(),['height','width','x','y']);
  assert.ok(Object.values(value).every(physical?Number.isSafeInteger:Number.isFinite)&&value.width>0&&value.height>0);
  if(physical)assert.ok(value.width*value.height<=16777216);return{...value};
 }
 function state(){
  assert.equal(win.isDestroyed(),false);assert.equal(win.webContents.isDestroyed(),false);assert.equal(win.isVisible(),true);assert.equal(win.isMinimized(),false);assert.equal(win.isFocused(),true);
  const handle=win.getNativeWindowHandle();assert.ok(Buffer.isBuffer(handle)&&handle.length===8);const hwnd=handle.readBigUInt64LE().toString();assert.notEqual(hwnd,'0');
  const contentBounds=rectangle(win.getContentBounds()),physicalBounds=rectangle(screen.dipToScreenRect(win,contentBounds),true);
  const current=screen.getDisplayMatching(contentBounds),bounds=rectangle(current.bounds),displayPhysical=rectangle(screen.dipToScreenRect(win,bounds),true);
  assert.ok(Number.isSafeInteger(current.id)&&Number.isFinite(current.scaleFactor)&&current.scaleFactor>0&&current.scaleFactor<=4);
  assert.ok(contentBounds.x>=bounds.x&&contentBounds.y>=bounds.y&&contentBounds.x+contentBounds.width<=bounds.x+bounds.width&&contentBounds.y+contentBounds.height<=bounds.y+bounds.height,'The complete own client must fit one actual display');
  return{pid:runtime.pid,hwnd,contentBounds,physicalBounds,display:{id:current.id,bounds,scaleFactor:current.scaleFactor,physicalBounds:displayPhysical}};
 }
 const initial=state(),request={schema:1,pid:runtime.pid,hwnd:initial.hwnd,clientBounds:initial.physicalBounds};
 async function observe(){
  assert.deepEqual(state(),initial,'Own HWND/display/geometry changed before passive observation');
  const packet=await new Promise((resolve,reject)=>{
   let child,done=false;
   const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);win.removeListener('closed',closed);win.webContents.removeListener('destroyed',closed);if(error){child?.kill();reject(error);}else resolve(value);};
   const closed=()=>finish(Error('Own window closed during passive capture'));
   const budget=remaining(),timer=setTimeout(()=>finish(Error('Passive own-window observation timed out')),budget);
   win.once('closed',closed);win.webContents.once('destroyed',closed);
   try{child=execFile(python,[driver,'--input','window-observe',JSON.stringify(request)],{env:{...runtime.env,MOUSE_664_WINDOWS_CAPTURE:'1'},encoding:'utf8',windowsHide:true,timeout:Math.ceil(budget),maxBuffer:65536},(error,stdout,stderr)=>{
    try{if(error)throw Error('Passive own-window observation failed: '+(stderr||error.message));
     const lines=String(stdout).trim().split(/\r?\n/);assert.equal(lines.length,2);assert.equal(lines[1],'MOUSE_WINDOWS_INPUT_OK');assert.ok(lines[0].startsWith('MOUSE_664_WINDOWS_WINDOW_OBSERVATION '));
     const packet=JSON.parse(lines[0].slice('MOUSE_664_WINDOWS_WINDOW_OBSERVATION '.length));validateObservation(packet,initial);finish(null,packet);
    }catch(failure){finish(failure);}
   });}catch(error){finish(error);}
  });
  remaining();assert.deepEqual(state(),initial,'Own HWND/display/geometry changed during passive observation');return packet;
 }
 const before=await observe(),display=screen.getDisplayMatching(initial.contentBounds);
 // acquire(display) uses the existing screen-only backend; it does not open
 // the capture editor or use the testFrame path of GlobalCapture.request().
 let timer;
 const frame=await Promise.race([globalCapture.acquire(display),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Passive screen acquisition timed out')),remaining());})]).finally(()=>clearTimeout(timer));
 remaining();assert.equal(frame?.kind,'screen');assert.equal(frame.backend,'desktopCapturer');assert.equal(frame.width,initial.display.bounds.width);assert.equal(frame.height,initial.display.bounds.height);
 assert.equal(typeof frame.base,'string');assert.match(frame.base,/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/);
 const source=Buffer.from(frame.base.slice(frame.base.indexOf(',')+1),'base64');assert.ok(source.length>=24&&source.length<=64*1024*1024);
 assert.equal(source.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(source.subarray(12,16).toString('ascii'),'IHDR');
 const sourcePixelSize={width:source.readUInt32BE(16),height:source.readUInt32BE(20)},physical=initial.physicalBounds,displayPhysical=initial.display.physicalBounds;
 assert.deepEqual(sourcePixelSize,{width:displayPhysical.width,height:displayPhysical.height},'Screen source must retain actual physical dimensions without scaling');
 const cropPixels={x:physical.x-displayPhysical.x,y:physical.y-displayPhysical.y,width:physical.width,height:physical.height};
 assert.ok(cropPixels.x>=0&&cropPixels.y>=0&&cropPixels.x+cropPixels.width<=sourcePixelSize.width&&cropPixels.y+cropPixels.height<=sourcePixelSize.height);
 const full=nativeImage.createFromBuffer(source);assert.equal(full.isEmpty(),false);assert.deepEqual(full.getScaleFactors(),[1]);assert.deepEqual(full.getSize(1),sourcePixelSize);
 const image=full.crop(cropPixels);assert.equal(image.isEmpty(),false);assert.deepEqual(image.getScaleFactors(),[1]);assert.deepEqual(image.getSize(1),{width:physical.width,height:physical.height});
 const png=image.toPNG({scaleFactor:1}),data=image.toBitmap({scaleFactor:1});assert.ok(Buffer.isBuffer(png)&&png.length>=24&&png.length<=16*1024*1024);
 assert.equal(png.readUInt32BE(16),physical.width);assert.equal(png.readUInt32BE(20),physical.height);assert.equal(data.length,physical.width*physical.height*4);
 for(let index=3;index<data.length;index+=4)assert.equal(data[index],255,'A desktop pixel must be opaque');
 const after=await observe();remaining();assert.deepEqual(state(),initial);
 return{width:physical.width,height:physical.height,data,png,displayPng:source,source:SOURCE,window:{schema:1,source:SOURCE,backend:'desktopCapturer',pid:runtime.pid,hwnd:initial.hwnd,
  format:'unscaled opaque screen crop',dpiAwareness:'PER_MONITOR_AWARE_V2',ownershipChecks:2,before,after,contentBounds:initial.contentBounds,expectedPhysicalBounds:physical,
  scaleX:physical.width/initial.contentBounds.width,scaleY:physical.height/initial.contentBounds.height,display:initial.display,sourcePixelSize,sourceSha256:hash(source),cropPixels,elapsedMs:now()-started}};
}
module.exports={captureOwnClient,SOURCE,validateObservation};
