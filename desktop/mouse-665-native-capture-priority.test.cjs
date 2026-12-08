'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),vm=require('node:vm'),{EventEmitter}=require('node:events');
const {GlobalCapture}=require('./mouse-global-capture.cjs');
test('the native menu clock preserves its fractional observation and refuses foreign or missing clock facts',()=>{
 const {nativeClockState}=require('./mouse-665-native-menu-capture-smoke.cjs');
 const original={clock:'NSDate.timeIntervalSince1970*1000',pid:process.pid,observedAt:1002.75};
 assert.equal(nativeClockState({capturePriorityState:()=>original}),original);
 for(const edit of [value=>{delete value.clock;},value=>{value.clock='Date.now';},value=>{value.pid++;},value=>{delete value.observedAt;},...([NaN,Infinity,0,-1,true].map(time=>value=>{value.observedAt=time;}))]){
  const value={...original};edit(value);assert.throws(()=>nativeClockState({capturePriorityState:()=>value}),{code:'ERR_ASSERTION'});
 }
});
test('the shipped menu acquisition brackets the first frame with one native clock and keeps strict fractional order',async()=>{
 const {nativeClockState}=require('./mouse-665-native-menu-capture-smoke.cjs'),source=fs.readFileSync(path.join(__dirname,'mouse-665-native-menu-capture-smoke.cjs'),'utf8');
 const start=source.indexOf(' globalCapture.acquire=async function('),end=source.indexOf('\n const capture=async(',start);assert.ok(start>0&&end>start);
 const delivery=1002.25,times=[1002.75,1003.125],events=[],base={clock:'NSDate.timeIntervalSince1970*1000',pid:process.pid,installed:true,owned:true,menuCount:1,pending:true,pendingSerial:7,delivered:7,lastTrigger:1,deliveredAt:delivery};
 const native={capturePriorityState:()=>{const observedAt=times.shift();events.push(observedAt);return{...base,observedAt};}},row={startedAt:1001.5,menu:{closedAt:null},roomBefore:{ids:['owned']},liveBefore:[{id:'owned'}],completedNative:{completed:7,lastCaptured:true}};
 const frame={kind:'screen',backend:'controlled-OS-boundary',base:'data:image/png;base64,AQID',capturedAt:1002};
 const context={assert,Buffer,row,trigger:'button',state:()=>nativeClockState(native),room:async()=>row.roomBefore,live:()=>row.liveBefore,globalCapture:{},oldAcquire:async()=>{events.push('first-frame');return frame;},observe:()=>{},returnedFrame:()=>{},describe:error=>({name:error.name,message:error.message}),Date:{now(){throw Error('Mixed JavaScript clock');}}};
 context.nativeRead=()=>({value:context.state()});
 vm.runInNewContext('let capturing=true,acquisition=null,acquireSerial=0,invokingRequest=1;'+source.slice(start,end)+';globalThis.readAcquisition=()=>acquisition;globalThis.runOrderCheck=()=>{'+source.split('\n').find(value=>value.includes("if(trigger==='button'){assert.equal(acquisition.before.lastTrigger,1)"))+'};',context);
 assert.equal(await context.globalCapture.acquire({id:1,bounds:{x:0,y:0,width:64,height:64},scaleFactor:1},false,{preserveNativeMenu:true}),frame);
 const acquisition=context.readAcquisition();assert.deepEqual(events,[1002.75,'first-frame',1003.125]);assert.equal(acquisition.startedAt,1002.75);assert.equal(acquisition.completedAt,1003.125);assert.equal(acquisition.before.deliveredAt,1002.25);
 context.runOrderCheck();acquisition.startedAt=1002;assert.throws(()=>context.runOrderCheck(),{code:'ERR_ASSERTION'},'The original mixed-precision counterexample still fails');
 acquisition.startedAt=1002.75;acquisition.before.deliveredAt=1002.875;assert.throws(()=>context.runOrderCheck(),{code:'ERR_ASSERTION'},'A truly late callback fails without any tolerance');
});
test('the installed request observer preserves this, arguments, Promise identity and original thrown errors',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'mouse-665-native-menu-capture-smoke.cjs'),'utf8'),start=source.indexOf(' globalCapture.request=function('),end=source.indexOf('\n globalCapture.acquire=async function(',start);assert.ok(start>0&&end>start);
 const stages=[],row={},service={},args=[false,{serial:7,owned:true,tracking:true,trigger:'button'}];let result=Promise.resolve('original'),calls=0,failure=null;
 const context={row,globalCapture:service,observe:(_row,stage,details)=>stages.push({stage,...details}),describe:error=>({name:error.name,message:error.message}),oldRequest:function(){calls++;assert.equal(this,service);assert.deepEqual([...arguments],args);if(failure)throw failure;return result;}};
 vm.runInNewContext('let capturing=true,requestSerial=0,invokingRequest=null;'+source.slice(start,end)+';globalThis.disarm=()=>{capturing=false;};',context);
 const first=service.request(...args);assert.equal(first,result);assert.equal(await first,'original');await Promise.resolve();assert.deepEqual(stages.map(row=>row.stage),['request-entry','request-return']);assert.equal(stages[0].route,'native-serial');assert.equal(stages[0].nativeRequest.serial,7);
 failure=Error('original synchronous failure');assert.throws(()=>service.request(...args),error=>error===failure);assert.equal(stages.at(-1).stage,'request-error');failure=null;
 const rejected=Error('original asynchronous failure');result=Promise.reject(rejected);assert.equal(service.request(...args),result);await assert.rejects(result,error=>error===rejected);await Promise.resolve();assert.equal(stages.at(-1).stage,'request-error');
 const count=stages.length;result=Promise.resolve('unarmed');context.disarm();assert.equal(service.request(...args),result);await result;assert.equal(stages.length,count);assert.equal(calls,4);
});

function observationPNG(){
 // A tiny controlled PNG is only a wrapper/file-persistence fixture. It does
 // not constitute an OS capture or satisfy the native menu pixel acceptance.
 const crc=bytes=>{let value=0xffffffff;for(const byte of bytes){value^=byte;for(let bit=0;bit<8;bit++)value=(value>>>1)^((value&1)?0xedb88320:0);}return(value^0xffffffff)>>>0;};
 const chunk=(name,payload)=>{const type=Buffer.from(name),out=Buffer.alloc(payload.length+12);out.writeUInt32BE(payload.length);type.copy(out,4);payload.copy(out,8);out.writeUInt32BE(crc(Buffer.concat([type,payload])),8+payload.length);return out;};
 const header=Buffer.alloc(13);header.writeUInt32BE(1);header.writeUInt32BE(1,4);header[8]=8;header[9]=6;
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',require('node:zlib').deflateSync(Buffer.from([0,45,90,135,255]))),chunk('IEND',Buffer.alloc(0))]);
}
async function nativeMenuObservationFixture(t,{mode,route='native-serial',writeFailure=false}){
 const output=fs.mkdtempSync(path.join(os.tmpdir(),'mouse65-native-menu-observation-'));t.after(()=>fs.rmSync(output,{recursive:true,force:true}));
 const source=fs.readFileSync(path.join(__dirname,'mouse-665-native-menu-capture-smoke.cjs'),'utf8'),localRequire=require('node:module').createRequire(__filename),f=fixture(),service=f.service,win=service.main,png=observationPNG(),frame={kind:'screen',backend:'controlled-OS-boundary',base:'data:image/png;base64,'+png.toString('base64')};
 const timeout=Error('Notebook native fixture timeout: actual menu screenshot editor'),osFailure=Error('controlled original OS read rejection'),room={desktopId:'owned-room',tree:{leaf:'owned-pane'},slots:{'owned-pane':'owned-page'},active:'owned-pane',ids:['owned-page']};
 let tick=1000,menu=null,menuCount=0,menuBeganAt=0,pending=false,serial=0,delivered=0,completed=0,lastCaptured=false,queuedAt=0,deliveredAt=0,completedAt=0,writeBlocked=false,registeredCallback,inputCalls=0,originalAcquires=0;
 const cleanupReads=[],display={id:1,bounds:{x:0,y:0,width:800,height:700},size:{width:800,height:700},scaleFactor:1};
 class Menu extends EventEmitter{
  constructor(){super();this.items=['1','2-x','2-y','3','4','6','8','9','12','custom'].map(id=>({id:'mouse-context-layout-'+id,enabled:true,visible:true}));}
  popup(){menu=this;menuCount=1;menuBeganAt=tick+=.25;this.emit('menu-will-show');return 'original popup result';}
  closePopup(owner){assert.equal(owner,win);const name=path.join(output,'native-menu-capture65.json');cleanupReads.push(fs.existsSync(name)?JSON.parse(fs.readFileSync(name,'utf8')):null);if(menuCount){menuCount=0;this.emit('menu-will-close');}}
 }
 Object.assign(win,{id:42,getContentBounds:()=>display.bounds,getMediaSourceId:()=> 'window:209:0'});Object.assign(win.webContents,{id:43,getZoomFactor:()=>1});
 Object.assign(f.native,{capturePriorityState:()=>({clock:'NSDate.timeIntervalSince1970*1000',pid:process.pid,observedAt:tick+=.25,installed:true,owned:true,pending,shortcutEnabled:true,screenAlreadyAllowed:true,buttonRegion:true,menuCount,windowNumber:209,serial,pendingSerial:pending?serial:0,delivered,completed,queuedAt,deliveredAt,completedAt,menuBeganAt,lastTrigger:1,lastCaptured}),capturePriorityFinish:(id,captured)=>{completed=id;lastCaptured=captured;completedAt=tick+=.25;pending=false;if(captured)menu.closePopup(win);},testPointer:()=>({postAccess:true,warpResult:0})});
 service.e.screen.getDisplayNearestPoint=()=>display;service.e.globalShortcut.register=(_chord,callback)=>{registeredCallback=callback;return true;};
 await service.init();service.enabled=true;service.register();service.installNativePriority(f.native);
 service.acquire=async function(actual,choose,options){assert.equal(this,service);assert.equal(actual,display);assert.equal(choose,false);originalAcquires++;if(options?.preserveNativeMenu){if(mode==='acquire-pending'||mode==='request-burst')return new Promise(()=>{});if(mode==='acquire-error')throw osFailure;if(mode==='postflight-error')menu.closePopup(win);}this.captureCount++;return frame;};
 service.openEditor=async()=>{service.editor={id:54,isDestroyed:()=>false,webContents:{id:55},destroy(){service.editor=null;}};return new Promise(()=>{});};
 const oldRequest=service.request,oldAcquire=service.acquire,oldPopup=Menu.prototype.popup;
 f.native.testClick=()=>{inputCalls++;writeBlocked=writeFailure;serial=7;pending=true;queuedAt=tick+=.25;if(mode==='queued-only')return true;delivered=7;deliveredAt=tick+=.25;if(mode==='request-burst')for(let i=0;i<80;i++)registeredCallback();else if(route==='serial-zero')registeredCallback();else f.callback({serial:7,owned:true,tracking:true,trigger:'button'});return true;};f.native.testKey=()=>assert.fail('A failed first case must not synthesize further input');
 const syncFS=writeFailure?{...fs,writeFileSync(filename,...args){if(writeBlocked&&filename.endsWith('native-menu-capture65.json.tmp'))throw Error('controlled observation write failure');return fs.writeFileSync(filename,...args);}}:fs;
 const mod={exports:{}},fakeProcess={platform:'darwin',arch:'arm64',pid:process.pid,env:{CI:'true'}};
 vm.runInNewContext(source,{module:mod,exports:mod.exports,require:id=>id==='electron'?{Menu,screen:{getDisplayNearestPoint:()=>display}}:id==='node:fs'?syncFS:localRequire(id),process:fakeProcess,Buffer,setTimeout,clearTimeout,console},{filename:path.join(__dirname,'mouse-665-native-menu-capture-smoke.cjs')});
 const js=async value=>value.includes('getBoundingClientRect')?{x:100,y:650,width:30,height:30}:value.includes('MouseTest.model')?room:null;
 const until=async(check,label)=>{if(label==='actual menu screenshot editor'){for(let i=0;i<6;i++)await new Promise(setImmediate);throw timeout;}const result=await check();assert.ok(result,label);return result;};
 let actualError;try{await mod.exports({app:{getVersion:()=> '6.0.65',isPackaged:true},win,browser:{tabs:new Map(),providers:new Map()},globalCapture:service,config:{output,source:{sha:'a'.repeat(40),runId:'123',attempt:'1'},execution:{sha:'a'.repeat(40),runId:'123',attempt:'1'},package:{asarSha256:'b'.repeat(64)}},installed:{executableSha256:'c'.repeat(64)},js,until,native:f.native,click:async selector=>{assert.equal(selector,'#layout-menu-button');new Menu().popup({window:win});}});}catch(error){actualError=error;}
 assert.equal(actualError,timeout,'Diagnostic errors must not replace the original editor timeout');assert.equal(service.request,oldRequest);assert.equal(service.acquire,oldAcquire);assert.equal(Menu.prototype.popup,oldPopup);assert.equal(inputCalls,1);
 const report=JSON.parse(fs.readFileSync(path.join(output,'native-menu-capture65.json'),'utf8'));return{report,service,png,frame,output,cleanupReads,originalAcquires,osFailure};
}
test('durable installed helper observes queued native state before cleanup even when no request runs',async t=>{
 const f=await nativeMenuObservationFixture(t,{mode:'queued-only'}),events=f.report.failure.current.observation.events,last=events.at(-1);
 assert.equal(f.report.passed,false);assert.equal(last.stage,'failure-before-cleanup');assert.equal(last.native.pending,true);assert.equal(last.native.serial,7);assert.equal(last.native.delivered,0);assert.equal(last.capture.requests,0);assert.equal(last.capture.busy,false);assert.deepEqual(last.capture.editor,{present:false});assert.equal(last.owner.pid,process.pid);assert.equal(last.owner.windowNumber,209);assert.equal(last.native.pid,process.pid);assert.equal(last.native.clock,'NSDate.timeIntervalSince1970*1000');assert.equal(events.some(event=>event.stage==='request-entry'),false);assert.equal(f.originalAcquires,3);
 assert.deepEqual(f.cleanupReads.at(-1).failure,f.report.failure,'Failure state was durable before closePopup');assert.equal(f.report.failure.current.menu.closedAt,null);
});
test('durable installed helper distinguishes entered acquisition from a returned OS frame',async t=>{
 const f=await nativeMenuObservationFixture(t,{mode:'acquire-pending'}),events=f.report.failure.current.observation.events,entry=events.find(event=>event.stage==='request-entry'),acquire=events.find(event=>event.stage==='acquire-entry');
 assert.equal(entry.route,'native-serial');assert.equal(entry.nativeRequest.serial,7);assert.equal(acquire.requestId,entry.requestId);assert.equal(acquire.native.delivered,7);assert.equal(events.some(event=>event.stage==='acquire-return'),false);assert.equal(events.at(-1).capture.busy,true);assert.equal(events.at(-1).capture.requests,1);assert.equal(f.report.failure.current.screen,undefined);assert.equal(f.originalAcquires,4);
});
test('durable installed helper saves the original first frame before an editor timeout on either request route',async t=>{
 for(const route of ['native-serial','serial-zero'])await t.test(route,async t=>{
  const f=await nativeMenuObservationFixture(t,{mode:'editor-pending',route}),row=f.report.failure.current;assert.ok(row.screen,'The first returned PNG must survive the subsequent editor timeout');const events=row.observation.events;
  assert.equal(events.find(event=>event.stage==='request-entry').route,route);assert.equal(events.some(event=>event.stage==='request-return'),false);assert.equal(events.at(-1).capture.busy,true);assert.equal(events.at(-1).capture.editor.id,54);assert.equal(events.at(-1).capture.editor.webContentsId,55);assert.equal(events.at(-1).capture.pending,true);
  assert.deepEqual(fs.readFileSync(path.join(f.output,row.screen.name)),f.png);assert.equal(row.screen.sha256,require('node:crypto').createHash('sha256').update(f.png).digest('hex'));assert.equal(row.screen.pixelsSha256,require('node:crypto').createHash('sha256').update(require('./mouse-660-avatar-pixels.cjs').decodePNG(f.png).data).digest('hex'));
  assert.equal(row.returnedFrame.diagnosticOnly,true);assert.equal(f.report.passed,false);assert.equal(f.report.rows.length,0);assert.ok(events.findIndex(event=>event.stage==='acquire-return')<events.findIndex(event=>event.stage==='first-frame-written'));assert.equal(f.cleanupReads[0].inProgress.screen.sha256,row.screen.sha256,'Original PNG existed before product menu dismissal');assert.equal(f.cleanupReads.at(-1).failure.message,f.report.failure.message);assert.equal(f.originalAcquires,4);
 });
});
test('durable installed helper keeps original OS errors and frames rejected by later assertions distinct',async t=>{
 for(const mode of ['acquire-error','postflight-error'])await t.test(mode,async t=>{
  const f=await nativeMenuObservationFixture(t,{mode}),row=f.report.failure.current,events=row.observation.events,error=events.find(event=>event.stage==='acquire-error');
  assert.equal(events.find(event=>event.stage==='request-return').requestId,1);assert.equal(events.at(-1).capture.busy,false);assert.equal(events.at(-1).capture.requests,1);assert.equal(f.originalAcquires,4);
  if(mode==='acquire-error'){assert.equal(error.phase,'original-acquire');assert.equal(error.error.message,f.osFailure.message);assert.equal(events.at(-1).capture.lastError,f.osFailure.message);assert.equal(row.screen,undefined);assert.equal(events.some(event=>event.stage==='acquire-return'),false);}
  else{assert.equal(error.phase,'postflight');assert.equal(events.some(event=>event.stage==='acquire-return'),true);assert.deepEqual(fs.readFileSync(path.join(f.output,row.screen.name)),f.png);assert.equal(row.acquisition,undefined);assert.equal(f.report.passed,false);}
 });
});
test('durable installed helper cannot replace an original timeout with an observation write error',async t=>{
 const f=await nativeMenuObservationFixture(t,{mode:'queued-only',writeFailure:true});assert.equal(f.report.passed,false);assert.equal(f.service.requests,0);assert.equal(f.originalAcquires,3);
});
test('durable installed helper bounds its event history while always retaining the latest pre-cleanup failure state',async t=>{
 const f=await nativeMenuObservationFixture(t,{mode:'request-burst'}),observation=f.report.failure.current.observation;
 assert.equal(observation.events.length,64);assert.ok(observation.omittedEvents>0);assert.equal(observation.failureBeforeCleanup.stage,'failure-before-cleanup');assert.equal(observation.failureBeforeCleanup.capture.requests,80);assert.equal(observation.failureBeforeCleanup.capture.busy,true);assert.equal(observation.failureBeforeCleanup.native.menuCount,1);assert.equal(f.originalAcquires,4);assert.equal(f.report.passed,false);assert.deepEqual(f.cleanupReads.at(-1).failure,f.report.failure);
});
test('the actual bridge rectangle declarations compile with the platform global Rect type',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-capture-native-types-'));
 try{
  const bridge=fs.readFileSync(path.join(__dirname,'mouse-native/capture-priority-napi.h'),'utf8');
  // Compile the declarations from the bridge, so a regression in that file
  // cannot be hidden by a separately handwritten qualified example.
  const region=bridge.match(/static [\w:]+ region;/)?.[0];
  const next=bridge.match(/shortcutEnabled=enabled;([\w:]+ nextRegion;)/)?.[1];
  const assignment=bridge.match(/region=validInput&&valid\(nextRegion\)\?nextRegion:[\w:]+\{\};/)?.[0];
  assert.ok(region&&next&&assignment,'Native rectangle binding declarations are present');
  const source=path.join(dir,'types.cc'),binary=path.join(dir,process.platform==='win32'?'types.exe':'types');
  fs.writeFileSync(source,`#include <cassert>
#if defined(__APPLE__)
#include <MacTypes.h>
#else
struct Rect { short top,left,bottom,right; };
#endif
#include "capture-priority-policy.h"
namespace mouse_capture_native {
using namespace mouse_capture_priority;
${region}
void configure(bool validInput){
 ${next}
 nextRegion={650,750,36,36,1200,800};
 ${assignment}
 assert(validInput?valid(region):region.width==0);
}
}
int main(){::Rect platformRect{};(void)platformRect;mouse_capture_native::configure(true);mouse_capture_native::configure(false);}
`);
  const compiler=process.platform==='win32'?'g++':process.env.CXX||'c++';
  cp.execFileSync(compiler,['-std=c++17','-Wall','-Wextra','-Werror','-I',path.join(__dirname,'mouse-native'),source,'-o',binary],{stdio:'pipe',timeout:30000});
  cp.execFileSync(binary,[],{stdio:'pipe',timeout:5000});
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('compiled native dequeue policy consumes only the owned screenshot event and its paired release',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mouse65-capture-policy-'));
 try{
  const header=path.join(__dirname,'mouse-native/capture-priority-policy.h').replaceAll('\\','/');
  fs.writeFileSync(path.join(dir,'check.cc'),`#include <cassert>
#include "${header}"
using namespace mouse_capture_priority;
int main(){
 Rect r{900,720,30,30,1000,760};Scope s{true,true,true,true,true,1000,760};Event down{Kind::leftDown,915,735};Held h;
 assert(valid(r));assert(decide(down,s,r,h)==Decision::button);assert(h.button);h.pending=true;
 assert(decide(down,s,r,h)==Decision::pass);assert(decide({Kind::leftDrag,10,10},s,r,h)==Decision::consume);
 s.menu=false;s.active=false;assert(decide({Kind::leftUp},s,r,h)==Decision::consume);assert(!h.button);assert(decide({Kind::leftUp},s,r,h)==Decision::pass);
 s={true,true,true,true,true,1000,760};h={};
 for(int guard=0;guard<7;guard++){Scope bad=s;Rect rectangle=r;Event event=down;Held held;
  if(guard==0){bad.active=false;}if(guard==1){bad.menu=false;}if(guard==2){bad.ready=false;}if(guard==3){bad.buttonUncovered=false;}if(guard==4){bad.height=800;}if(guard==5){event.x=930;}if(guard==6){event.modifiers=command;}
  assert(decide(event,bad,rectangle,held)==Decision::pass);assert(!held.button);
 }
 Event key{Kind::keyDown,0,0,0,control,false};assert(decide(key,s,r,h)==Decision::shortcut);assert(h.key);h.pending=true;key.repeat=true;assert(decide(key,s,r,h)==Decision::consume);
 assert(decide({Kind::keyUp,0,0,1},s,r,h)==Decision::pass);assert(decide({Kind::keyUp,0,0,0},s,r,h)==Decision::consume);assert(!h.key);
 for(unsigned modifier: {0u,control|shift,control|option,control|command,command}){Held held;key.repeat=false;key.modifiers=modifier;assert(decide(key,s,r,held)==Decision::pass);}
 h={};key.modifiers=control;s.shortcutEnabled=false;assert(decide(key,s,r,h)==Decision::pass);s.shortcutEnabled=true;key.key=1;assert(decide(key,s,r,h)==Decision::pass);
 assert(!valid({0,0,30,30,1000,760}));assert(!valid({900,720,200,30,1000,760}));assert(!valid({900,720,NAN,30,1000,760}));
}`);
  const compiler=process.platform==='win32'?'g++':process.env.CXX||'c++',binary=path.join(dir,process.platform==='win32'?'check.exe':'check');
  cp.execFileSync(compiler,['-std=c++17','-Wall','-Wextra','-Werror','-include','initializer_list',path.join(dir,'check.cc'),'-o',binary]);cp.execFileSync(binary);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
function fixture(platform='darwin'){
 const app=new EventEmitter(),win=new EventEmitter(),events=[],handlers=new Map();let callback;
 Object.assign(win,{isDestroyed:()=>false,webContents:{getZoomFactor:()=>1.5,send:(name,value)=>{if(name==='browser:error')events.push(['status-error',value]);}}});
 const electron={ipcMain:{handle:(name,fn)=>handlers.set(name,fn)},globalShortcut:{register:()=>true,unregister:()=>{}},systemPreferences:{getMediaAccessStatus:()=> 'granted'},screen:{getCursorScreenPoint:()=>({x:50,y:50}),getDisplayNearestPoint:()=>({id:1})},dialog:{showMessageBox:async()=>{events.push('modal');return{response:0};}}};
 const activity=[],native={capturePriorityInstall:fn=>{callback=fn;events.push('install');},capturePriorityConfigure:(rect,shortcut)=>events.push(['configure',rect,shortcut]),capturePriorityFinish:(serial,captured)=>events.push(['finish',serial,captured]),capturePriorityState:()=>({owned:true,menuCount:1,windowNumber:42,menuBeganAt:1000,screenAlreadyAllowed:true}),capturePriorityBusy:value=>activity.push(value),capturePriorityDispose:()=>events.push('dispose')};
 const service=new GlobalCapture({electron,app,mainWindow:win,store:{get:async()=>({}),set:async()=>{}},trusted:e=>{if(!e?.trusted)throw Error('Untrusted');},entryDirectory:'/app',test:true,platform});
 return{service,native,events,activity,handlers,callback:value=>callback(value)};
}
test('a native footer request acquires the original OS bitmap before ending menu tracking or showing the editor',async()=>{
 const f=fixture();await f.service.init();f.service.installNativePriority(f.native);let finish;
 f.service.acquire=()=>{f.events.push('acquire');return new Promise(resolve=>finish=resolve);};f.service.openEditor=async()=>f.events.push('editor');
 f.callback({serial:7,owned:true,tracking:true,trigger:'button'});assert.equal(f.service.requests,1);assert.ok(f.events.includes('acquire'));assert.ok(!f.events.some(row=>Array.isArray(row)&&row[0]==='finish'));
 finish({base:'actual'});while(f.service.busy)await new Promise(setImmediate);
 assert.deepEqual(f.events.slice(-3),['acquire',['finish',7,true],'editor']);assert.deepEqual(f.activity,[false,true,false]);f.service.dispose();
});
test('failed acquisition releases the request without dismissing its native source menu',async()=>{
 const f=fixture();await f.service.init();f.service.installNativePriority(f.native);f.service.acquire=async()=>{throw Error('failed original OS acquisition');};f.service.openEditor=async()=>assert.fail('must not show an editor');
 f.callback({serial:9,owned:true,tracking:true,trigger:'button'});while(f.service.busy)await new Promise(setImmediate);
 assert.deepEqual(f.events.filter(row=>Array.isArray(row)&&row[0]==='finish'),[['finish',9,false]]);assert.deepEqual(f.activity,[false,true,false]);f.service.dispose();
});
test('foreign, ended and duplicate native requests never acquire a frame',async()=>{
 const f=fixture();await f.service.init();f.service.installNativePriority(f.native);f.service.acquire=async()=>assert.fail('unowned request');
 f.callback({serial:1,owned:false,tracking:true});f.callback({serial:2,owned:true,tracking:false});f.service.busy=true;f.callback({serial:3,owned:true,tracking:true});f.service.busy=false;
 assert.equal(f.service.requests,0);assert.deepEqual(f.events.filter(row=>Array.isArray(row)&&row[0]==='finish'),[["finish",1,false],["finish",2,false],["finish",3,false]]);f.service.dispose();
});
test('a menu that changes during the OS read cannot be passed off as a preserved capture',async()=>{
 for(const after of [{owned:false,menuCount:0,windowNumber:42,menuBeganAt:1000},{owned:true,menuCount:1,windowNumber:42,menuBeganAt:2000}]){
  const f=fixture();f.service.test=false;await f.service.init();f.service.installNativePriority(f.native);f.service.acquire=async()=>{f.native.capturePriorityState=()=>({...after});return{base:'already changed'};};f.service.openEditor=async()=>assert.fail('changed source must not be shown');
  f.callback({serial:10,owned:true,tracking:true,trigger:'button'});while(f.service.busy)await new Promise(setImmediate);assert.match(f.service.lastError,/Меню изменилось/);assert.deepEqual(f.events.filter(row=>Array.isArray(row)&&row[0]==='finish'),[['finish',10,false]]);assert.equal(f.service.pending,null);assert.equal(f.events.includes('modal'),false);f.service.dispose();
 }
});
test('a new own menu during a serial-zero OS read is preserved without completion, editor or modal error',async t=>{
 for(const platform of ['darwin','win32'])await t.test(platform,async()=>{
  const f=fixture(platform);f.service.test=false;await f.service.init();
  // Isolate the shared request method with its native state boundary. Actual
  // adapter installation and OS delivery remain separate platform gates.
  f.service.nativePriority=f.native;
  let state={owned:true,menuCount:0,windowNumber:42,menuBeganAt:0,screenAlreadyAllowed:true},release;
  f.native.capturePriorityState=()=>({...state});
  f.native.capturePriorityFinish=(serial,captured)=>{f.events.push(['finish',serial,captured]);if(captured)state={...state,menuCount:0};};
  f.service.acquire=()=>new Promise(resolve=>{release=resolve;});f.service.openEditor=async()=>f.events.push('editor');
  const pending=f.service.request();assert.equal(f.service.busy,true);assert.equal(typeof release,'function');
  state={...state,menuCount:1,menuBeganAt:2000};release({base:'completed OS read'});await pending;
  assert.match(f.service.lastError,/Меню изменилось/);assert.equal(state.menuCount,1);assert.equal(state.menuBeganAt,2000);
  assert.equal(f.events.some(row=>Array.isArray(row)&&row[0]==='finish'),false);assert.equal(f.events.includes('editor'),false);assert.equal(f.events.includes('modal'),false);
  assert.equal(f.events.filter(row=>Array.isArray(row)&&row[0]==='status-error').length,1);
  assert.equal(f.service.pending,null);assert.equal(f.service.busy,false);assert.equal(f.service.activeSession,0);f.service.dispose();
 });
});
test('an OS read rejection preserves a newly opened own menu and reports only status',async t=>{
 for(const platform of ['darwin','win32'])await t.test(platform,async()=>{
  const f=fixture(platform);f.service.test=false;await f.service.init();f.service.nativePriority=f.native;
  let state={owned:true,menuCount:0,windowNumber:42,menuBeganAt:0,screenAlreadyAllowed:true},reject;
  f.native.capturePriorityState=()=>({...state});
  f.service.acquire=()=>new Promise((resolve,no)=>{reject=no;});f.service.openEditor=async()=>f.events.push('editor');
  const pending=f.service.request();assert.equal(typeof reject,'function');
  state={...state,menuCount:1,menuBeganAt:2000};reject(Error('controlled OS acquisition failure'));await pending;
  assert.equal(f.service.lastError,'controlled OS acquisition failure');assert.equal(state.menuCount,1);
  assert.equal(f.events.some(row=>Array.isArray(row)&&row[0]==='finish'),false);assert.equal(f.events.includes('editor'),false);assert.equal(f.events.includes('modal'),false);
  assert.equal(f.events.filter(row=>Array.isArray(row)&&row[0]==='status-error').length,1);
  assert.equal(f.service.pending,null);assert.equal(f.service.busy,false);assert.equal(f.service.activeSession,0);f.service.dispose();
 });
});
test('ordinary no-menu and external-desktop reads still open their original frame',async t=>{
 for(const platform of ['darwin','win32'])for(const state of [null,{owned:true,menuCount:0},{owned:false,menuCount:0},{owned:false,menuCount:1}])await t.test(platform+'/'+JSON.stringify(state),async()=>{
  const f=fixture(platform);f.service.test=false;await f.service.init();
  if(state){f.service.nativePriority=f.native;f.native.capturePriorityState=()=>({...state,windowNumber:42,menuBeganAt:1000});}
  const frame={base:'original external or no-menu frame'};let release;
  f.service.acquire=()=>new Promise(resolve=>{release=resolve;});f.service.openEditor=async()=>{assert.equal(f.service.pending,frame);f.events.push('editor');};
  const pending=f.service.request();release(frame);await pending;
  assert.equal(f.service.lastError,'');assert.equal(f.events.includes('editor'),true);assert.equal(f.events.includes('modal'),false);
  assert.deepEqual(f.events.filter(row=>Array.isArray(row)&&row[0]==='finish'),state?[['finish',0,true]]:[]);assert.equal(f.service.busy,false);f.service.dispose();
 });
});
test('missing screen consent preserves an explicit native footer or registered shortcut request without capture or a modal picker',async()=>{
 for(const trigger of ['button','shortcut','registered-os-shortcut']){
  const f=fixture();await f.service.init();f.service.installNativePriority(f.native);f.native.capturePriorityState=()=>({owned:true,menuCount:1,windowNumber:42,menuBeganAt:1000,screenAlreadyAllowed:false});
  f.service.acquire=async()=>assert.fail('permission denial must precede every pixel backend');f.service.openEditor=async()=>assert.fail('no captured pixels');
  if(trigger==='registered-os-shortcut')await f.service.request();else f.callback({serial:11,owned:true,tracking:true,trigger});
  while(f.service.busy)await new Promise(setImmediate);
  assert.equal(f.service.requests,1);assert.equal(f.service.captureCount,0);assert.equal(f.native.capturePriorityState().menuCount,1);assert.equal(f.service.activeSession,0);assert.equal(f.events.includes('modal'),false);assert.match(f.service.lastError,/разрешите Mouse запись экрана/);
  assert.deepEqual(f.events.filter(row=>Array.isArray(row)&&row[0]==='finish'),trigger==='registered-os-shortcut'?[]:[['finish',11,false]]);
  assert.equal(f.events.filter(row=>Array.isArray(row)&&row[0]==='status-error').length,1);f.service.dispose();
 }
});
test('a native menu read never falls back to consent UI when a granted backend subsequently denies access',async()=>{
 const f=fixture();let pickerCalls=0;f.service.nativeCapture={status:()=>({granted:true,pickerAvailable:true}),capture:async(_id,choose)=>{if(choose){pickerCalls++;return null;}throw Object.assign(Error('revoked'),{code:'SCREEN_PERMISSION_DENIED'});}};
 f.service.legacyFrame=async()=>{throw Object.assign(Error('revoked'),{code:'SCREEN_PERMISSION_DENIED'});};
 await assert.rejects(()=>f.service.acquire({id:1},false,{preserveNativeMenu:true}),error=>error.code==='SCREEN_PERMISSION_DENIED');assert.equal(pickerCalls,0);
});
test('the actual backend fallback chain refuses a picker when an own menu opens during either failed OS read',async t=>{
 for(const phase of ['legacy','native'])await t.test(phase,async()=>{
  const f=fixture();f.service.test=false;await f.service.init();f.service.nativePriority=f.native;
  let state={owned:true,menuCount:0,windowNumber:42,menuBeganAt:0,screenAlreadyAllowed:true},rejectRead;const backends=[];
  f.native.capturePriorityState=()=>({...state});
  f.service.legacyFrame=async()=>{backends.push('legacy');if(phase==='legacy')return new Promise((resolve,reject)=>{rejectRead=reject;});throw Error('controlled legacy failure');};
  f.service.nativeCapture={status:()=>({granted:true,pickerAvailable:true}),cancel(){},capture:async(_id,choose)=>{backends.push(choose?'picker':'native');if(choose)return null;if(phase==='native')return new Promise((resolve,reject)=>{rejectRead=reject;});throw Error('controlled native failure');}};
  f.service.openEditor=async()=>f.events.push('editor');
  // request, acquire and acquireFrame are the actual product methods. Only
  // OS backend boundaries and the observed menu state are controlled here.
  const pending=f.service.request();for(let attempt=0;!rejectRead&&attempt<20;attempt++)await new Promise(setImmediate);assert.equal(typeof rejectRead,'function');state={...state,menuCount:1,menuBeganAt:2000};rejectRead(Error('controlled in-flight OS failure'));await pending;
  assert.deepEqual(backends,['legacy','native'],'no consent UI may replace the new own menu');assert.equal(state.menuCount,1);assert.equal(state.menuBeganAt,2000);
  assert.equal(f.events.some(row=>Array.isArray(row)&&row[0]==='finish'),false);assert.equal(f.events.includes('editor'),false);assert.equal(f.events.includes('modal'),false);assert.match(f.service.lastError,/Меню изменилось/);
  assert.equal(f.events.filter(row=>Array.isArray(row)&&row[0]==='status-error').length,1);assert.equal(f.service.captureCount,0);assert.equal(f.service.pending,null);assert.equal(f.service.busy,false);assert.equal(f.service.activeSession,0);f.service.dispose();
 });
});
test('actual no-menu and foreign desktop consent requests retain picker and cancellation behavior',async t=>{
 for(const choose of [false,true])for(const state of [null,{owned:true,menuCount:0},{owned:false,menuCount:1}])await t.test(JSON.stringify({choose,state}),async()=>{
  const f=fixture();f.service.test=false;await f.service.init();if(state){f.service.nativePriority=f.native;f.native.capturePriorityState=()=>({...state,windowNumber:42,menuBeganAt:1000});}const backends=[];
  f.service.legacyFrame=async()=>{backends.push('legacy');throw Error('controlled legacy failure');};
  f.service.nativeCapture={status:()=>({granted:true,pickerAvailable:true}),cancel(){},capture:async(_id,picker)=>{backends.push(picker?'picker':'native');if(!picker)throw Error('controlled native failure');return null;}};f.service.openEditor=async()=>f.events.push('editor');
  await f.service.request(choose);assert.deepEqual(backends,choose?['picker']:['legacy','native','picker']);assert.equal(f.events.includes('modal'),false);assert.equal(f.events.includes('editor'),false);
  assert.equal(f.events.some(row=>Array.isArray(row)&&['finish','status-error'].includes(row[0])),false);assert.equal(f.service.lastError,'');assert.equal(f.service.captureCount,0);assert.equal(f.service.pending,null);assert.equal(f.service.busy,false);assert.equal(f.service.activeSession,0);f.service.dispose();
 });
});
test('only a trusted bounded footer region is mapped from CSS zoom to the native content view',async()=>{
 const f=fixture();await f.service.init();f.service.installNativePriority(f.native);const call=f.handlers.get('mouse:global-capture-admin'),rect={x:900,y:720,width:30,height:30,viewportWidth:1000,viewportHeight:760};
 await assert.rejects(()=>call({},'button-region',rect),/Untrusted/);await call({trusted:true},'button-region',rect);assert.deepEqual(f.events.at(-1),['configure',{x:1350,y:1080,width:45,height:45,viewportWidth:1500,viewportHeight:1140},true]);
 for(const bad of [{...rect,x:NaN},{...rect,y:5},{...rect,width:400},{...rect,foreign:1}])await assert.rejects(()=>call({trusted:true},'button-region',bad),/Invalid/);
 await call({trusted:true},'enable',{enabled:false});assert.equal(f.events.at(-1)[2],false);f.service.dispose();
});
