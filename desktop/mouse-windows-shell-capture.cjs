'use strict';
// Windows643 test reference only. The explicit PrintWindow fallback requests
// rendering only after an all-zero client DC. Independent full-display
// acquisition and exact shell/page assertions remain mandatory.
const assert=require('node:assert/strict'),path=require('node:path');
const SOURCE='User32.GetDC(hwnd)/GDI.BitBlt(SRCCOPY)';
const PRINT_SOURCE='User32.PrintWindow(hwnd,PW_RENDERFULLCONTENT)/client crop';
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
   child=execFile(python,[driver,'--input','window-capture',JSON.stringify(request)],{env:runtime.env,encoding:'utf8',windowsHide:true,timeout:Math.ceil(remaining),maxBuffer:(physicalBounds.width*physicalBounds.height+16777216)*6+1048576},(error,stdout,stderr)=>{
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
 const printed=packet?.source===PRINT_SOURCE;
 if(packet?.schema!==1||![SOURCE,PRINT_SOURCE].includes(packet.source)||packet.pid!==runtime.pid||packet.hwnd!==hwnd||packet.format!==(printed?'opaque RGB from BGRX8 PrintWindow client crop':'opaque RGB from BGRX8 client DC')||packet.dpiAwareness!=='PER_MONITOR_AWARE_V2'||packet.ownershipChecks!==2)throw Error('Windows client capture provenance differs from the owned HWND');
 for(const phase of ['before','after'])assert.deepEqual(packet[phase],{hwnd,pid:runtime.pid,foreground:hwnd,visible:true,minimized:false,clientBounds:physicalBounds},'Native client owner, focus or physical bounds changed');
 assert.deepEqual(packet.regions,physicalRegions.map(region=>({...region,checkedPixels:region.bounds.width*region.bounds.height,foreignPixels:0})),'Native shell ownership must cover every compared physical pixel');
 if(!Number.isFinite(packet.elapsedMs)||packet.elapsedMs<0||packet.elapsedMs>timeoutMs)throw Error('Invalid Windows client capture bytes or timing');
 function decode(encoded,width,height){
  if(typeof encoded!=='string'||!encoded.length||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw Error('Invalid Windows client capture bytes or timing');
  const png=Buffer.from(encoded,'base64');if(png.length<24||!png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||png.readUInt32BE(16)!==width||png.readUInt32BE(20)!==height)throw Error('Windows client PNG must retain its physical dimensions');
  const image=nativeImage.createFromBuffer(png);if(image.isEmpty()||JSON.stringify(image.getScaleFactors())!=='[1]')throw Error('Windows client PNG has invalid native scale');
  assert.deepEqual(image.getSize(1),{width,height});
  const data=image.toBitmap({scaleFactor:1});if(!Buffer.isBuffer(data)||data.length!==width*height*4)throw Error('Windows client bitmap byte count differs');
  return{png,data};
 }
 const {png,data}=decode(packet.png,physicalBounds.width,physicalBounds.height);
 function hasRGB(bytes){for(let index=0;index<bytes.length;index+=4)if(bytes[index]||bytes[index+1]||bytes[index+2])return true;return false;}
 if(!hasRGB(data))throw Error('Windows client capture returned an all-zero bitmap');
 if(printed){
  const fallback=packet.fallback;
  assert.deepEqual(Object.keys(fallback||{}).sort(),['reason','source','png','windowPNG','windowBounds','cropPixels','flags','requestedRender'].sort(),'PrintWindow fallback provenance is incomplete');
  if(fallback.reason!=='all-zero client DC'||fallback.source!==SOURCE||fallback.flags!==2||fallback.requestedRender!==true)throw Error('PrintWindow fallback cause or rendering flags differ');
  const full=fallback.windowBounds,crop=fallback.cropPixels;
  for(const bounds of [full,crop])if(!bounds||Object.keys(bounds).sort().join(',')!=='height,width,x,y'||!Object.values(bounds).every(Number.isSafeInteger)||bounds.width<=0||bounds.height<=0)throw Error('Invalid physical PrintWindow fallback geometry');
  if(full.width*full.height>16777216||crop.x<0||crop.y<0||crop.width!==physicalBounds.width||crop.height!==physicalBounds.height||crop.x+crop.width>full.width||crop.y+crop.height>full.height||full.x+crop.x!==physicalBounds.x||full.y+crop.y!==physicalBounds.y)throw Error('PrintWindow fallback client crop differs from the owned physical window');
  const original=decode(fallback.png,crop.width,crop.height);
  if(hasRGB(original.data))throw Error('PrintWindow fallback requires actual all-zero client DC pixels');
  const rendered=decode(fallback.windowPNG,full.width,full.height);
  for(let row=0;row<crop.height;row++){
   const start=((crop.y+row)*full.width+crop.x)*4;
   if(!rendered.data.subarray(start,start+crop.width*4).equals(data.subarray(row*crop.width*4,(row+1)*crop.width*4)))throw Error('PrintWindow client pixels differ from the original full-window crop');
  }
 }else if(packet.fallback!==undefined)throw Error('Unexpected PrintWindow fallback on a client DC capture');
 if(performance.now()>=deadline)throw Error('Windows client capture timed out');
 const {png:encoded,...observed}=packet;
 return{width:physicalBounds.width,height:physicalBounds.height,data,png,source:packet.source,window:{...observed,contentBounds,expectedPhysicalBounds:physicalBounds,scaleX,scaleY}};
}
module.exports={captureWindowClient,SOURCE};
