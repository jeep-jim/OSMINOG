'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),{EventEmitter}=require('node:events');
const {GlobalCapture}=require('./mouse-global-capture.cjs');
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
function fixture(){
 const app=new EventEmitter(),win=new EventEmitter(),events=[],handlers=new Map();let callback;
 Object.assign(win,{isDestroyed:()=>false,webContents:{getZoomFactor:()=>1.5,send:(name,value)=>{if(name==='browser:error')events.push(['status-error',value]);}}});
 const electron={ipcMain:{handle:(name,fn)=>handlers.set(name,fn)},globalShortcut:{register:()=>true,unregister:()=>{}},systemPreferences:{getMediaAccessStatus:()=> 'granted'},screen:{getCursorScreenPoint:()=>({x:50,y:50}),getDisplayNearestPoint:()=>({id:1})},dialog:{showMessageBox:async()=>{events.push('modal');return{response:0};}}};
 const activity=[],native={capturePriorityInstall:fn=>{callback=fn;events.push('install');},capturePriorityConfigure:(rect,shortcut)=>events.push(['configure',rect,shortcut]),capturePriorityFinish:(serial,captured)=>events.push(['finish',serial,captured]),capturePriorityState:()=>({owned:true,menuCount:1,windowNumber:42,menuBeganAt:1000,screenAlreadyAllowed:true}),capturePriorityBusy:value=>activity.push(value),capturePriorityDispose:()=>events.push('dispose')};
 const service=new GlobalCapture({electron,app,mainWindow:win,store:{get:async()=>({}),set:async()=>{}},trusted:e=>{if(!e?.trusted)throw Error('Untrusted');},entryDirectory:'/app',test:true,platform:'darwin'});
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
 const f=fixture();await f.service.init();f.service.installNativePriority(f.native);f.service.acquire=async()=>{f.native.capturePriorityState=()=>({owned:false,menuCount:0,windowNumber:42,menuBeganAt:1000});return{base:'already changed'};};f.service.openEditor=async()=>assert.fail('changed source must not be shown');
 f.callback({serial:10,owned:true,tracking:true,trigger:'button'});while(f.service.busy)await new Promise(setImmediate);assert.match(f.service.lastError,/Меню изменилось/);assert.deepEqual(f.events.filter(row=>Array.isArray(row)&&row[0]==='finish'),[['finish',10,false]]);assert.equal(f.service.pending,null);f.service.dispose();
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
test('only a trusted bounded footer region is mapped from CSS zoom to the native content view',async()=>{
 const f=fixture();await f.service.init();f.service.installNativePriority(f.native);const call=f.handlers.get('mouse:global-capture-admin'),rect={x:900,y:720,width:30,height:30,viewportWidth:1000,viewportHeight:760};
 await assert.rejects(()=>call({},'button-region',rect),/Untrusted/);await call({trusted:true},'button-region',rect);assert.deepEqual(f.events.at(-1),['configure',{x:1350,y:1080,width:45,height:45,viewportWidth:1500,viewportHeight:1140},true]);
 for(const bad of [{...rect,x:NaN},{...rect,y:5},{...rect,width:400},{...rect,foreign:1}])await assert.rejects(()=>call({trusted:true},'button-region',bad),/Invalid/);
 await call({trusted:true},'enable',{enabled:false});assert.equal(f.events.at(-1)[2],false);f.service.dispose();
});
