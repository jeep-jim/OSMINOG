'use strict';
// Windows643 test reference only. A client DC reads the visible OS raster;
// it is not a renderer snapshot or an isolated DWM surface. The independent
// full-display acquisition and exact shell/page assertions remain mandatory.
const assert=require('node:assert/strict'),path=require('node:path');
const SOURCE='User32.GetDC(hwnd)/GDI.BitBlt(SRCCOPY)';
async function captureWindowClient(win,regions,{runtime=process,screen,nativeImage,execFile=require('node:child_process').execFile,timeoutMs=3500}={}){
 if(runtime.platform!=='win32'||runtime.env.CI!=='true'||!path.win32.isAbsolute(runtime.env.MOUSE_TEST_PROFILE||''))throw Error('Windows client capture requires an isolated CI profile');
 const python=runtime.env.MOUSE_WINDOWS_TEST_PYTHON,driver=runtime.env.MOUSE_WINDOWS_TEST_DRIVER;
 if(!path.win32.isAbsolute(python||'')||!path.win32.isAbsolute(driver||''))throw Error('Windows client capture verifier paths are missing');
 if(!Number.isInteger(runtime.pid)||runtime.pid<=0||!Number.isFinite(timeoutMs)||timeoutMs<=0||timeoutMs>3500)throw Error('Invalid Windows client capture process or deadline');
 const electron=screen&&nativeImage?null:require('electron');screen||=electron.screen;nativeImage||=electron.nativeImage;
 const started=performance.now(),deadline=started+timeoutMs;
 function state(){
  if(win.isDestroyed()||win.webContents.isDestroyed()||!win.isVisible()||win.isMinimized()||!win.isFocused())throw Error('Windows client capture requires the live foreground window');
  const handle=win.getNativeWindowHandle();if(!Buffer.isBuffer(handle)||handle.length!==8)throw Error('Windows client capture requires the actual x64 HWND');
  const hwnd=handle.readBigUInt64LE().toString();if(hwnd==='0')throw Error('Windows client capture cannot use the screen HWND');
  const contentBounds=win.getContentBounds(),physicalBounds=screen.dipToScreenRect(win,contentBounds);
  for(const bounds of [contentBounds,physicalBounds])if(!bounds||!['x','y','width','height'].every(key=>Number.isFinite(bounds[key]))||bounds.width<=0||bounds.height<=0)throw Error('Invalid Windows client capture bounds');
  if(!Object.values(physicalBounds).every(Number.isSafeInteger)||physicalBounds.width*physicalBounds.height>16777216)throw Error('Invalid physical Windows client bitmap size');
  return{hwnd,contentBounds:{...contentBounds},physicalBounds:{...physicalBounds}};
 }
 const initial=state(),{contentBounds,physicalBounds,hwnd}=initial,scaleX=physicalBounds.width/contentBounds.width,scaleY=physicalBounds.height/contentBounds.height;
 if(!Array.isArray(regions)||!regions.length||regions.length>16)throw Error('Windows client capture requires the compared shell regions');
 const physicalRegions=regions.map(region=>{
  const b=region?.bounds;
  if(typeof region?.label!=='string'||!region.label||!b||!['x','y','width','height'].every(key=>Number.isFinite(b[key]))||b.x<0||b.y<0||b.width<=0||b.height<=0||b.x+b.width>contentBounds.width+.01||b.y+b.height>contentBounds.height+.01)throw Error('Invalid Windows client comparison region');
  const x=Math.ceil(b.x*scaleX),y=Math.ceil(b.y*scaleY),right=Math.floor((b.x+b.width)*scaleX),bottom=Math.floor((b.y+b.height)*scaleY);
  if(right<=x||bottom<=y||right>physicalBounds.width||bottom>physicalBounds.height)throw Error('Windows client comparison has no physical pixels');
  return{label:region.label,bounds:{x,y,width:right-x,height:bottom-y}};
 });
 const request={schema:1,pid:runtime.pid,hwnd,clientBounds:physicalBounds,regions:physicalRegions};
 const packet=await new Promise((resolve,reject)=>{
  let child,timer,done=false;
  function finish(error,value){if(done)return;done=true;clearTimeout(timer);win.removeListener('closed',closed);win.webContents.removeListener('destroyed',closed);if(error){child?.kill();reject(error);}else resolve(value);}
  const closed=()=>finish(Error('Window closed during native client capture'));
  win.once('closed',closed);win.webContents.once('destroyed',closed);
  const remaining=deadline-performance.now();if(remaining<=0){finish(Error('Windows client capture timed out'));return;}
  timer=setTimeout(()=>finish(Error('Windows client capture timed out')),remaining);
  try{
   child=execFile(python,[driver,'--input','window-capture',JSON.stringify(request)],{env:runtime.env,encoding:'utf8',windowsHide:true,timeout:Math.ceil(remaining),maxBuffer:physicalBounds.width*physicalBounds.height*6+1048576},(error,stdout,stderr)=>{
    if(done)return;
    try{
     if(error)throw Error('Windows client capture failed: '+(stderr||error.message));
     if(performance.now()>=deadline)throw Error('Windows client capture timed out');
     const lines=String(stdout).trim().split(/\r?\n/);if(lines.length!==2||lines[1]!=='MOUSE_WINDOWS_INPUT_OK'||!lines[0].startsWith('MOUSE_WINDOWS_WINDOW_CAPTURE '))throw Error('Windows client capture receipt is missing');
     finish(null,JSON.parse(lines[0].slice('MOUSE_WINDOWS_WINDOW_CAPTURE '.length)));
    }catch(failure){finish(failure);}
   });
  }catch(error){finish(error);}
 });
 assert.deepEqual(state(),initial,'Windows HWND and physical client geometry changed during capture');
 if(packet?.schema!==1||packet.source!==SOURCE||packet.pid!==runtime.pid||packet.hwnd!==hwnd||packet.format!=='opaque RGB from BGRX8 client DC'||packet.dpiAwareness!=='PER_MONITOR_AWARE_V2'||packet.ownershipChecks!==2)throw Error('Windows client capture provenance differs from the owned HWND');
 for(const phase of ['before','after'])assert.deepEqual(packet[phase],{hwnd,pid:runtime.pid,foreground:hwnd,visible:true,minimized:false,clientBounds:physicalBounds},'Native client owner, focus or physical bounds changed');
 assert.deepEqual(packet.regions,physicalRegions.map(region=>({...region,checkedPixels:region.bounds.width*region.bounds.height,foreignPixels:0})),'Native shell ownership must cover every compared physical pixel');
 if(!Number.isFinite(packet.elapsedMs)||packet.elapsedMs<0||packet.elapsedMs>timeoutMs||typeof packet.png!=='string'||!packet.png.length||!/^[A-Za-z0-9+/]+={0,2}$/.test(packet.png))throw Error('Invalid Windows client capture bytes or timing');
 const png=Buffer.from(packet.png,'base64');if(png.length<24||!png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||png.readUInt32BE(16)!==physicalBounds.width||png.readUInt32BE(20)!==physicalBounds.height)throw Error('Windows client PNG must retain its physical dimensions');
 const image=nativeImage.createFromBuffer(png);if(image.isEmpty()||JSON.stringify(image.getScaleFactors())!=='[1]')throw Error('Windows client PNG has invalid native scale');
 assert.deepEqual(image.getSize(1),{width:physicalBounds.width,height:physicalBounds.height});
 const data=image.toBitmap({scaleFactor:1});if(!Buffer.isBuffer(data)||data.length!==physicalBounds.width*physicalBounds.height*4)throw Error('Windows client bitmap byte count differs');
 if(performance.now()>=deadline)throw Error('Windows client capture timed out');
 const {png:encoded,...observed}=packet;
 return{width:physicalBounds.width,height:physicalBounds.height,data,png,source:SOURCE,window:{...observed,contentBounds,expectedPhysicalBounds:physicalBounds,scaleX,scaleY}};
}
module.exports={captureWindowClient,SOURCE};
