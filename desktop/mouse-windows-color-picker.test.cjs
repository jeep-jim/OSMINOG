'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const {EventEmitter}=require('node:events'),{install}=require('./mouse-color-picker.cjs');

function serviceFixture({throws=false}={}){
 const handlers=new Map(),win=Object.assign(new EventEmitter(),{isDestroyed:()=>false,isVisible:()=>true,isMinimized:()=>false,isFocused:()=>true});
 const state={cancelCalls:0,pickCalls:0};let resolve;
 const service=install({win,ipcMain:{handle:(key,fn)=>handlers.set(key,fn),removeHandler:key=>handlers.delete(key)},trusted:()=>{},clipboard:{},
  pickColor:()=>{state.pickCalls++;return new Promise(done=>resolve=done);},cancelColor:()=>{state.cancelCalls++;if(throws)throw Error('owner already destroyed');}});
 return{handlers,win,state,service,finish:result=>resolve(result),pick:()=>handlers.get('mouse:pick-color')({})};
}
test('native focus is allowed while hide/minimize/closed cancel the one active request and reject late color',async()=>{
 for(const event of ['hide','minimize','closed']){
  const f=serviceFixture(),pending=f.pick();f.win.emit('blur');assert.equal(f.state.cancelCalls,0,'picker focus must not cancel itself');
  f.win.emit(event);f.win.emit(event);assert.equal(f.state.cancelCalls,1);assert.equal(f.service.busy,true);
  f.finish({color:'#397AC5'});assert.deepEqual(await pending,{cancelled:true});assert.equal(f.service.busy,false);
  if(event==='closed')assert.equal(f.handlers.size,0);
  else{const next=f.pick();f.finish({color:'#6E4FA3'});assert.deepEqual(await next,{color:'#6E4FA3'});}
  f.service.dispose();assert.equal(f.win.listenerCount('hide'),0);assert.equal(f.win.listenerCount('minimize'),0);assert.equal(f.win.listenerCount('closed'),0);
 }
});
test('cleanup remains idempotent when native owner destruction raced cancellation',async()=>{
 const f=serviceFixture({throws:true}),pending=f.pick();assert.doesNotThrow(()=>f.win.emit('closed'));
 f.service.dispose();assert.equal(f.state.cancelCalls,1);assert.equal(f.handlers.size,0);
 f.finish({color:'#ABCDEF'});assert.deepEqual(await pending,{cancelled:true});
 const idle=serviceFixture();idle.win.emit('hide');idle.service.dispose();assert.equal(idle.state.cancelCalls,0);
});

test('production physical-pixel DIB bounds handle negative monitors and reject overflow; a complete click or cancellation settles once',{skip:process.platform==='win32'},()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-color-bounds-'));
 try{
  const source=path.join(root,'contract.cc'),executable=path.join(root,'contract');
  fs.writeFileSync(source,`
#include "color-sampler-bounds.h"
#include <cassert>
#include <cstdint>
#include <initializer_list>
#include <limits>
int main(){
 using namespace mouse_color;CapturePlan p{};size_t at=0;
 assert(plan(-3840,-2160,7680,4320,p));assert(p.bytes==size_t(7680)*4320*4);
 assert(offset(p,-3840,-2160,at)&&at==0);
 assert(offset(p,3839,2159,at)&&at==p.bytes-4);
 assert(offset(p,0,0,at)&&at==(size_t(2160)*7680+3840)*4);
 for(const auto x:{int64_t(-3841),int64_t(3840),std::numeric_limits<int64_t>::max()})assert(!offset(p,x,0,at));
 for(const auto y:{int64_t(-2161),int64_t(2160),std::numeric_limits<int64_t>::max()})assert(!offset(p,0,y,at));
 assert(!plan(0,0,0,1,p));assert(!plan(0,0,-1,1,p));assert(!plan(0,0,1,32769,p));
 assert(!plan(INT32_MAX,0,1,1,p));assert(!plan(0,INT32_MAX,1,1,p));
 assert(!plan(int64_t(INT32_MIN)-1,0,1,1,p));assert(!plan(0,int64_t(INT32_MIN)-1,1,1,p));
 assert(plan(INT32_MIN,INT32_MIN,8192,8192,p));assert(p.bytes==256u*1024*1024);
 assert(!plan(0,0,8192,8193,p));assert(!plan(0,0,32768,32768,p));
 p.bytes=0;assert(!offset(p,INT32_MIN,INT32_MIN,at));
 Gesture click;assert(!click.down());assert(!click.up());click.ready=true;
 assert(!click.up());assert(click.down());assert(click.up());assert(!click.up());assert(!click.down());assert(!click.cancel());
 Gesture cancel;cancel.ready=true;assert(cancel.down());assert(cancel.cancel());assert(!cancel.up());assert(!cancel.cancel());
 Gesture failBeforePresentation;assert(failBeforePresentation.cancel());failBeforePresentation.ready=true;assert(!failBeforePresentation.down());
}
`);
  cp.execFileSync('g++',['-std=c++17','-Wall','-Wextra','-Werror','-I',path.join(__dirname,'mouse-native'),source,'-o',executable],{stdio:'pipe'});
  cp.execFileSync(executable,[],{stdio:'pipe'});
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('native picker uses an owned physical desktop image and consumes the complete native click without global hooks',()=>{
 const source=fs.readFileSync(path.join(__dirname,'mouse-native/color-sampler-windows.cc'),'utf8');
 assert.match(source,/pid==GetCurrentProcessId\(\)&&thread==GetCurrentThreadId\(\)&&GetAncestor\(window,GA_ROOT\)==window/);
 assert.match(source,/DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2/);assert.match(source,/~DpiScope\(\)\{if\(previous\)SetThreadDpiAwarenessContext\(previous\);\}/);
 assert.match(source,/GetPhysicalCursorPos/);assert.match(source,/CreateDIBSection/);assert.match(source,/ReleaseDC\(nullptr,screen\)/);
 assert.ok(source.indexOf('captureDesktop(*request)')<source.indexOf('CreateWindowExW('));
 assert.match(source,/WS_EX_TOOLWINDOW\|WS_EX_TOPMOST/);assert.match(source,/SRCCOPY\|CAPTUREBLT/);
 assert.match(source,/WM_LBUTTONUP[\s\S]*request->gesture.up\(\)[\s\S]*finish\(request,false,"left-button-up"\)/);
 assert.match(source,/WM_KEYDOWN&&wParam==VK_ESCAPE[\s\S]*finish\(request,true,"escape"\)/);
 assert.ok(source.indexOf('DestroyWindow(popup)')<source.indexOf('napi_call_threadsafe_function'));
 assert.match(source,/if\(active==request\)active.reset\(\)/);assert.match(source,/napi_add_env_cleanup_hook/);
 assert.doesNotMatch(source,/SetWindowsHookEx|GetAsyncKeyState|SendInput|SetCursorPos|mouse_event|keybd_event|SetProcessDpiAwareness|ChangeDisplaySettings|ShellExecute|system\s*\(/);
 const probe=source.slice(source.indexOf('bool probeAllowed'),source.indexOf('\nvoid number'));
 assert.match(probe,/std::wcscmp\(ci,L"true"\)!=0/);assert.match(probe,/std::strcmp\(text,"--mouse-windows-smoke"\)==0/);
 assert.doesNotMatch(probe,/wcsstr|strstr/);assert.match(probe,/FILE_ATTRIBUTE_DIRECTORY/);
});
test('actual Windows addon rejects malformed or foreign owner handles before showing a sampler',{skip:process.platform!=='win32'},()=>{
 const native=require('./mouse-platform.node');
 for(const value of [undefined,null,1,'1',{},Buffer.alloc(0),Buffer.alloc(4),Buffer.alloc(8)])assert.throws(()=>native.pickColor(value));
 const foreign=Buffer.alloc(8);foreign.writeBigUInt64LE(1n);assert.throws(()=>native.pickColor(foreign));assert.equal(native.cancelColorSampler(foreign),false);
 assert.throws(()=>native.testColorSamplerState(foreign));
});

test('Windows65 binds a single picker action to Win32 even when the JS clock is four milliseconds behind',()=>{
 const {postPickerInput,finishedState}=require('./mouse-665-windows-color-smoke.cjs').fixtures;
 const baseline={pid:12,threadId:34,owner:'100',ownerBounds:{x:0,y:0,width:800,height:600},requestSerial:5,completedSerial:5,at:100};
 const point={x:900,y:200},dipPoint={x:450,y:100},before={...baseline,schema:1,source:'Win32/GDI',coordinateSpace:'physical-screen-pixels',active:true,ready:true,popupExists:true,popupVisible:true,
  popup:'200',foreground:'200',captureWindow:'200',requestSerial:6,snapshotBounds:{x:0,y:0,width:1280,height:900},popupBounds:{x:0,y:0,width:1280,height:900},snapshotBytes:1280*900*4,
  paints:1,snapshotAt:101,presentedAt:102,at:110,pointer:point,samplePoint:point,sampleHex:'#397AC5',mouseDowns:0,mouseUps:0,escapeKeys:0};
 for(const disposition of ['selected','cancelled']){
  const clicks=[],select=disposition==='selected',input={testClick:(x,y)=>!!clicks.push([x,y]),testKey:key=>!!clicks.push(key)};
  const run=delta=>postPickerInput({inspect:()=>({...before,at:111,...delta}),input,baseline,before,disposition,point,dipPoint});
  for(const delta of [{at:109},{captureWindow:'0'},{popupVisible:false},{sampleHex:'#FFFFFF'}])assert.throws(()=>run(delta));
  assert.deepEqual(clicks,[]);
  const result=run({});assert.deepEqual(clicks,[select?[450,100]:'ESC']);assert.equal(result.at,111);
  const after={...before,active:false,ready:false,popupExists:false,popupVisible:false,captureWindow:'0',foreground:'100',completedSerial:6,disposition,
   completedAt:130,settledAt:131,at:132,reason:select?'left-button-up':'escape',mouseDowns:+select,mouseUps:+select,escapeKeys:+!select};
  assert.equal(finishedState(after,before,disposition,before.at-4),false);
  assert.equal(finishedState(after,before,disposition,result.at),true);
 }
});

test('installed driver refuses input before actual popup/capture/physical-point observation and rejects stale completions',()=>{
 const {activeState,finishedState}=require('./mouse-664-windows-color-smoke.cjs').fixtures;
 const baseline={pid:12,threadId:34,owner:'100',ownerBounds:{x:0,y:0,width:800,height:600},requestSerial:5,completedSerial:5,at:100};
 const point={x:900,y:200},before={...baseline,schema:1,source:'Win32/GDI',coordinateSpace:'physical-screen-pixels',active:true,ready:true,popupExists:true,popupVisible:true,
  popup:'200',foreground:'200',captureWindow:'200',requestSerial:6,snapshotBounds:{x:0,y:0,width:1280,height:900},popupBounds:{x:0,y:0,width:1280,height:900},snapshotBytes:1280*900*4,
  paints:1,snapshotAt:101,presentedAt:102,at:110,pointer:point,samplePoint:point,sampleHex:'#397AC5',mouseDowns:0,mouseUps:0,escapeKeys:0};
 assert.equal(activeState(before,baseline,point),true);
 for(const change of [v=>v.active=false,v=>v.popupVisible=false,v=>v.captureWindow='0',v=>v.foreground='100',v=>v.threadId=55,v=>v.mouseDowns=1,v=>v.completedSerial=6,v=>v.samplePoint={x:1,y:1}]){
  const value=structuredClone(before);change(value);assert.equal(activeState(value,baseline,point),false);
 }
 for(const disposition of ['selected','cancelled']){
  const after={...structuredClone(before),active:false,ready:false,popupExists:false,popupVisible:false,captureWindow:'0',foreground:'100',completedSerial:6,disposition,
   completedAt:130,settledAt:131,at:132,reason:disposition==='selected'?'left-button-up':'escape',mouseDowns:disposition==='selected'?1:0,mouseUps:disposition==='selected'?1:0,escapeKeys:disposition==='cancelled'?1:0};
  assert.equal(finishedState(after,before,disposition,120),true);
  for(const change of [v=>v.disposition='unknown',v=>v.completedSerial=5,v=>v.popupExists=true,v=>v.captureWindow='200',v=>v.settledAt=0,v=>v.completedAt=119,v=>v.mouseDowns=2,v=>v.sampleHex='#000000']){
   const value=structuredClone(after);change(value);assert.equal(finishedState(value,before,disposition,120),false);
  }
 }
});

test('Windows64 color proof guard binds the exact installed profile and flag and preserves unrelated Settings values',()=>{
 const {configValid,restoredSettings}=require('./mouse-664-windows-color-smoke.cjs').fixtures;
 const source={sha:'a'.repeat(40),runId:'12',attempt:'1'},config={schema:1,version:'6.0.64',fixtureOnly:true,source,execution:source,
  package:{name:'Mouse-Browser-6.0.64-Windows-x64.exe',size:123,sha256:'b'.repeat(64)},profile:'C:\\owned\\profile',output:'C:\\owned\\proof',pageIds:['owned1','owned2']};
 const runtime={platform:'win32',env:{CI:'true',MOUSE_TEST_PROFILE:config.profile},argv:['Mouse Browser.exe','--mouse-windows-smoke']};
 assert.equal(configValid(config,runtime),config);
 for(const change of [r=>r.platform='darwin',r=>r.env.CI='TRUE',r=>r.env.MOUSE_TEST_PROFILE='C:\\other',r=>r.argv=['--mouse-windows-smoke-write'],r=>r.argv=['--mouse-windows-smoke=1']]){
  const value=structuredClone(runtime);change(value);assert.throws(()=>configValid(config,value));
 }
 const before={open:true,picking:false,scrollTop:220,pickerFocused:false,appearance:{surfaces:{dark:{top:{color:'#123456'},bottom:{color:'#234567'}}}},fields:[{id:'surface-top-color-value',value:'#123456'},{id:'surface-bottom-color-value',value:'#234567'}]};
 const selected=structuredClone(before);selected.pickerFocused=true;selected.appearance.surfaces.dark.top.color='#397AC5';selected.fields[0].value='#397AC5';
 restoredSettings(before,selected,'dark','#397AC5');
 for(const change of [v=>v.scrollTop++,v=>v.picking=true,v=>v.appearance.surfaces.dark.bottom.color='#000000',v=>v.fields[1].value='#000000']){
  const value=structuredClone(selected);change(value);assert.throws(()=>restoredSettings(before,value,'dark','#397AC5'));
 }
});
