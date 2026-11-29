'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {captureWindowClient,SOURCE}=require('./mouse-windows-shell-capture.cjs');
function fixture(){
 const f={calls:[],kills:0,bitmaps:new Map(),bounds:{x:-1200,y:100,width:32,height:24},physical:{x:-1760,y:150,width:40,height:30},hwnd:1234n,focus:true};
 const win=new EventEmitter(),contents=new EventEmitter();win.webContents=contents;
 Object.assign(contents,{isDestroyed:()=>false,capturePage(){throw Error('Must not read the renderer');},beginFrameSubscription(){throw Error('Must not read a renderer frame');}});
 Object.assign(win,{isDestroyed:()=>false,isVisible:()=>true,isMinimized:()=>false,isFocused:()=>f.focus,getContentBounds:()=>({...f.bounds}),getNativeWindowHandle:()=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(f.hwnd);return b;}});
 const regions=[{label:'.toolbar',bounds:{x:2,y:2,width:20,height:16}}],runtime={platform:'win32',pid:410,env:{CI:'true',MOUSE_TEST_PROFILE:'C:\\Temp\\Профиль Mouse',MOUSE_WINDOWS_TEST_PYTHON:'C:\\Python\\python.exe',MOUSE_WINDOWS_TEST_DRIVER:'C:\\Source files\\mouse-windows-verify.py'}};
 const screen={dipToScreenRect(window,bounds){assert.strictEqual(window,win);assert.deepEqual(bounds,f.bounds);return{...f.physical};}};
 const nativeImage={createFromBuffer(png){f.decoded=png;return{isEmpty:()=>false,getScaleFactors:()=>[1],getSize:()=>({width:png.readUInt32BE(16),height:png.readUInt32BE(20)}),toBitmap(options){assert.deepEqual(options,{scaleFactor:1});return f.badBitmap?Buffer.alloc(3):f.bitmaps.get(png.toString('base64'))||Buffer.alloc(png.readUInt32BE(16)*png.readUInt32BE(20)*4,255);},resize(){throw Error('Native pixels must not be resized');}};}};
 const execFile=(file,args,options,callback)=>{
  f.calls.push({file,args,options});f.callback=callback;
  const request=JSON.parse(args.at(-1)),state={hwnd:request.hwnd,pid:request.pid,foreground:request.hwnd,visible:true,minimized:false,clientBounds:request.clientBounds},png=Buffer.alloc(24);
  Buffer.from([137,80,78,71,13,10,26,10]).copy(png);png.writeUInt32BE(request.clientBounds.width,16);png.writeUInt32BE(request.clientBounds.height,20);
  const packet={schema:1,source:SOURCE,hwnd:request.hwnd,pid:request.pid,format:'opaque RGB from BGRX8 client DC',dpiAwareness:'PER_MONITOR_AWARE_V2',before:structuredClone(state),after:structuredClone(state),regions:request.regions.map(region=>({...region,checkedPixels:region.bounds.width*region.bounds.height,foreignPixels:0})),ownershipChecks:2,elapsedMs:1,png:png.toString('base64')};
  f.packet=packet;f.png=png;
  if(!f.hold)queueMicrotask(()=>{f.change?.(packet);callback(f.error||null,'MOUSE_WINDOWS_WINDOW_CAPTURE '+JSON.stringify(packet)+'\nMOUSE_WINDOWS_INPUT_OK\n',f.stderr||'');});
  return{kill(){f.kills++;}};
 };
 f.printPacket=packet=>{
  const width=f.physical.width,height=f.physical.height,fullWidth=width+4,fullHeight=height+6;
  const blank=Buffer.concat([Buffer.from(packet.png,'base64'),Buffer.from([1])]),fullPNG=Buffer.from(packet.png,'base64');fullPNG.writeUInt32BE(fullWidth,16);fullPNG.writeUInt32BE(fullHeight,20);
  const client=Buffer.alloc(width*height*4),original=Buffer.alloc(client.length),full=Buffer.alloc(fullWidth*fullHeight*4,19);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){const at=(y*width+x)*4;client[at]=x;client[at+1]=y;client[at+2]=128;client[at+3]=255;original[at+3]=255;}
  for(let y=0;y<height;y++)client.copy(full,((y+3)*fullWidth+2)*4,y*width*4,(y+1)*width*4);
  f.bitmaps.set(packet.png,client);f.bitmaps.set(blank.toString('base64'),original);f.bitmaps.set(fullPNG.toString('base64'),full);
  packet.source='User32.PrintWindow(hwnd,PW_RENDERFULLCONTENT)/client crop';packet.format='opaque RGB from BGRX8 PrintWindow client crop';
  packet.fallback={reason:'all-zero client DC',source:SOURCE,png:blank.toString('base64'),windowPNG:fullPNG.toString('base64'),windowBounds:{x:f.physical.x-2,y:f.physical.y-3,width:fullWidth,height:fullHeight},cropPixels:{x:2,y:3,width,height},flags:2,requestedRender:true};
 };
 f.win=win;f.regions=regions;f.options={runtime,screen,nativeImage,execFile};f.run=(extra={})=>captureWindowClient(win,regions,{...f.options,...extra});return f;
}
test('native window reference preserves physical client pixels and binds the actual mixed-DPI HWND',async()=>{
 const f=fixture(),result=await f.run(),call=f.calls[0],request=JSON.parse(call.args.at(-1));
 assert.equal(call.file,f.options.runtime.env.MOUSE_WINDOWS_TEST_PYTHON);assert.deepEqual(call.args.slice(0,3),[f.options.runtime.env.MOUSE_WINDOWS_TEST_DRIVER,'--input','window-capture']);assert.equal(call.options.windowsHide,true);assert.equal(call.options.shell,undefined);assert.ok(call.options.timeout<=3500);
 assert.deepEqual(request.clientBounds,f.physical);assert.equal(request.hwnd,'1234');assert.equal(request.pid,410);assert.deepEqual(request.regions,[{label:'.toolbar',bounds:{x:3,y:3,width:24,height:19}}]);
 assert.equal(result.source,SOURCE);assert.equal(result.width,40);assert.equal(result.height,30);assert.deepEqual(result.png,f.png);assert.deepEqual(f.decoded,f.png);assert.deepEqual(result.window.contentBounds,f.bounds);assert.deepEqual(result.window.expectedPhysicalBounds,f.physical);assert.equal(result.window.scaleX,1.25);assert.equal(result.window.scaleY,1.25);assert.equal(f.kills,0);assert.equal(f.win.listenerCount('closed'),0);assert.equal(f.win.webContents.listenerCount('destroyed'),0);
});
test('PrintWindow fallback preserves actual zero RGB evidence and the exact full-window client crop',async()=>{
 const f=fixture();f.change=p=>f.printPacket(p);const result=await f.run();
 assert.equal(result.source,'User32.PrintWindow(hwnd,PW_RENDERFULLCONTENT)/client crop');assert.equal(result.window.source,result.source);
 assert.deepEqual(result.window.fallback,f.packet.fallback);assert.deepEqual(result.data,f.bitmaps.get(f.packet.png));assert.deepEqual(result.png,f.png);
 assert.equal(f.calls[0].options.maxBuffer,(40*30+16777216)*6+1048576);assert.ok(f.calls[0].options.timeout<=3500);assert.equal(f.kills,0);
});
test('PrintWindow fallback rejects invented causes, nonzero original pixels, altered crop pixels and geometry',async()=>{
 const changes=[
  (p,f)=>delete p.fallback,
  (p,f)=>p.fallback.flags=3,
  (p,f)=>p.fallback.requestedRender=false,
  (p,f)=>p.fallback.reason='retry a mismatching frame',
  (p,f)=>p.fallback.source='screen DC',
  (p,f)=>p.fallback.extra=true,
  (p,f)=>f.bitmaps.get(p.fallback.png)[0]=1,
  (p,f)=>f.bitmaps.get(p.fallback.windowPNG)[((3*44)+2)*4]++,
  (p,f)=>p.fallback.cropPixels.x++,
  (p,f)=>p.fallback.windowBounds.width=16777217,
  (p,f)=>f.bitmaps.get(p.png).fill(0),
 ];
 for(const change of changes){const f=fixture();f.change=p=>{f.printPacket(p);change(p,f);};await assert.rejects(f.run(),/PrintWindow|all-zero/);}
 const unexpected=fixture();unexpected.change=p=>p.fallback={};await assert.rejects(unexpected.run(),/Unexpected PrintWindow/);
});
test('client capture rejects a foreign owner, changed geometry, occluded pixel or unverified ownership phase',async()=>{
 for(const change of [p=>p.pid++,p=>p.before.pid++,p=>p.after.foreground='999',p=>p.after.clientBounds.x++,p=>p.regions[0].checkedPixels--,p=>p.regions[0].foreignPixels=1,p=>p.ownershipChecks=1]){
  const f=fixture();f.change=change;await assert.rejects(f.run(),/provenance|owner|geometry|ownership|bounds/);assert.equal(f.decoded,undefined);
 }
});
test('client capture rejects a moved, replaced or unfocused BrowserWindow after the native observation',async()=>{
 for(const change of [f=>f.bounds.x++,f=>f.physical.width++,f=>f.hwnd++,f=>f.focus=false]){const f=fixture();f.change=()=>change(f);await assert.rejects(f.run(),/changed during capture|foreground/);assert.equal(f.decoded,undefined);}
});
test('native reference rejects altered PNG dimensions, missing pixels and late receipts',async()=>{
 const badPNG=fixture();badPNG.change=p=>{const png=Buffer.from(p.png,'base64');png.writeUInt32BE(1,16);p.png=png.toString('base64');};await assert.rejects(badPNG.run(),/physical dimensions/);
 const badBytes=fixture();badBytes.badBitmap=true;await assert.rejects(badBytes.run(),/byte count/);
 const late=fixture();late.change=p=>p.elapsedMs=3501;await assert.rejects(late.run(),/bytes or timing/);
});
test('a closed window or deadline kills the outstanding driver and removes all listeners',async()=>{
 for(const reason of ['closed','destroyed','timeout']){
  const f=fixture();f.hold=true;const pending=f.run({timeoutMs:reason==='timeout'?5:3500});
  if(reason==='closed')f.win.emit('closed');if(reason==='destroyed')f.win.webContents.emit('destroyed');
  await assert.rejects(pending,/closed|timed out/);assert.equal(f.kills,1);assert.equal(f.win.listenerCount('closed'),0);assert.equal(f.win.webContents.listenerCount('destroyed'),0);
  f.callback(null,'MOUSE_WINDOWS_WINDOW_CAPTURE '+JSON.stringify(f.packet)+'\nMOUSE_WINDOWS_INPUT_OK\n','');assert.equal(f.decoded,undefined,'A late driver cannot become accepted evidence');
 }
});
test('native driver failures preserve the cause and cannot become a bitmap',async()=>{
 const f=fixture();f.error=Error('exit 1');f.stderr='Compared native shell is occluded at (9, 4)';await assert.rejects(f.run(),/occluded at \(9, 4\)/);assert.equal(f.decoded,undefined);assert.equal(f.kills,1);
});
test('capture rejects ordinary profiles, screen HWND, invalid bounds and unbounded waits before spawning',async()=>{
 for(const change of [f=>f.options.runtime.env.CI='false',f=>f.options.runtime.platform='darwin',f=>f.hwnd=0n,f=>f.physical.width=1.5,f=>f.regions[0].bounds.width=100]){const f=fixture();change(f);await assert.rejects(f.run());assert.equal(f.calls.length,0);}
 for(const timeoutMs of [0,NaN,3501]){const f=fixture();await assert.rejects(f.run({timeoutMs}),/deadline/);assert.equal(f.calls.length,0);}
});
