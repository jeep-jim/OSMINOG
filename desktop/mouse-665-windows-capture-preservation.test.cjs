'use strict';
// Native APIs/image encoding are controlled boundaries here. The real shipped
// GlobalCapture.acquire and passive HWND observer execute; CI owns real pixels.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{createRequire}=require('node:module');
const {captureOriginalScreen,observeOwnWindow}=require('./mouse-665-windows-capture-preservation-smoke.cjs').fixtures;
const {captureOwnClient}=require('./mouse-665-windows-window-capture.cjs');
const {GlobalCapture}=require('./mouse-global-capture.cjs');
function fixture(){
 const file=require.resolve('./mouse-665-windows-window-capture.test.cjs'),source=fs.readFileSync(file,'utf8'),end=source.indexOf("test('passive capture brackets");assert.ok(end>0);
 const f=new Function('require',source.slice(0,end)+'\nreturn fixture();')(createRequire(file));
 f.options.runtime.argv=['--mouse-662-notebook-smoke'];f.display.size={width:f.display.bounds.width,height:f.display.bounds.height};
 const original=f.globalCapture.acquire;let fullFrame;
 const electron={desktopCapturer:{async getSources(options){f.events.push('desktopCapturer');assert.deepEqual(options,{types:['screen'],thumbnailSize:{width:200,height:160},fetchWindowIcons:false});fullFrame=await original.call(f.globalCapture,f.display);f.events.pop();return[{display_id:String(f.display.id),thumbnail:{isEmpty:()=>false,toDataURL:()=>fullFrame.base}}];}}};
 const globalCapture=new GlobalCapture({electron,app:{},mainWindow:f.win,store:{},trusted(){},entryDirectory:__dirname,platform:'win32'});
 f.service=globalCapture;f.capture=(win,service)=>captureOwnClient(win,service,f.options);
 f.run=(capture=f.capture,display=structuredClone(f.display))=>captureOriginalScreen({win:f.win,globalCapture,display,choose:false,acquire:GlobalCapture.prototype.acquire,capture});return f;
}

test('production Windows acquisition runs once between the actual passive HWND checks and returns the original frame',async()=>{
 const f=fixture(),result=await f.run();assert.deepEqual(f.events,['observe','desktopCapturer','crop','observe']);assert.equal(f.service.captureCount,1);
 assert.equal(result.frame.backend,'desktopCapturer');assert.equal(result.captured.window.pid,42);assert.equal(result.captured.window.hwnd,'12');
 assert.ok(result.captured.displayPng.equals(Buffer.from(result.frame.base.split(',')[1],'base64')));assert.deepEqual(result.captured.window.cropPixels,{x:8,y:8,width:40,height:24});
 assert.equal(result.captured.window.display.bounds.x,-100);assert.ok(Number.isInteger(result.acquiredAt));
});

test('wrong original display, second acquisition or substituted screen bytes cannot become preservation proof',async()=>{
 for(const mode of ['display','second','substitute']){
  const f=fixture(),capture=async(win,service)=>{
   if(mode==='display')return f.capture(win,{...service,acquire:display=>service.acquire({...display,id:display.id+1})});
   const value=await f.capture(win,service);if(mode==='second')await service.acquire(f.display);else value.displayPng=Buffer.from('substituted');return value;
  };
  await assert.rejects(f.run(capture),/display|second|replace/);assert.equal(f.service.captureCount,mode==='display'?0:1);
 }
});

test('foreign or obscured HWND observations fail instead of accepting or reacquiring a different screen',async()=>{
 for(const mutation of [(row)=>row.state.pid++,(row)=>row.state.foreground='99',(row)=>row.zOrder.overlapping=1]){
  const f=fixture();f.change=mutation;await assert.rejects(f.run());assert.equal(f.service.captureCount,0);assert.deepEqual(f.events,['observe']);
 }
 const moved=fixture();moved.change=(row,index)=>{if(index===2)row.state.clientBounds.x++;};await assert.rejects(moved.run());assert.equal(moved.service.captureCount,1);assert.deepEqual(moved.events,['observe','desktopCapturer','crop','observe']);
});

test('local source observation measures the same native owner without asking for pixels or changing focus',async()=>{
 const f=fixture(),value=await observeOwnWindow(f.win,f.options);assert.equal(value.pid,42);assert.equal(value.hwnd,'12');assert.deepEqual(value.contentBounds,f.content);
 assert.deepEqual(value.physicalBounds,{x:-192,y:8,width:40,height:24});assert.deepEqual(f.events,['observe']);assert.equal(f.service.captureCount,0);
 assert.equal(f.calls[0].options.env.MOUSE_664_WINDOWS_CAPTURE,'1');assert.equal(f.calls[0].options.timeout,3500);
 for(const mutation of [row=>row.state.foreground='99',row=>row.zOrder.overlapping=1,row=>row.state.clientBounds.width++]){
  const bad=fixture();bad.change=mutation;await assert.rejects(observeOwnWindow(bad.win,bad.options));assert.equal(bad.service.captureCount,0);
 }
 for(const mutate of [f=>f.options.runtime.argv=[],f=>f.options.runtime.env.CI='false',f=>f.options.runtime.platform='darwin',f=>f.options.runtime.pid=true]){
  const bad=fixture();mutate(bad);await assert.rejects(observeOwnWindow(bad.win,bad.options));assert.deepEqual(bad.events,[]);
 }
});

test('source observation samples an injected wall clock while keeping its monotonic duration independent',async()=>{
 const f=fixture(),wall=[1796883442360,1796883442625],ticks=[100,107];
 const value=await observeOwnWindow(f.win,{...f.options,wallNow:()=>wall.shift(),now:()=>ticks.shift()});
 assert.equal(value.startedAt,1796883442360);assert.equal(value.completedAt,1796883442625);assert.equal(value.elapsedMs,7);
 assert.deepEqual(wall,[]);assert.deepEqual(ticks,[]);assert.deepEqual(f.events,['observe']);assert.equal(f.service.captureCount,0);assert.equal(f.calls[0].options.timeout,3500);
});
