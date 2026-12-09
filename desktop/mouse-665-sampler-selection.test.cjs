'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'mouse-665-appearance-smoke.cjs'),'utf8');

// Controlled callback/WindowServer observations reproduce Source7's completed
// selection with a still-visible system loupe. They are not native acceptance.
function fixture({callback='selected',lingers=false,afterMove=()=>{},expireAfterCallback=false,cancel=false,observerStatus='installed',observerThrows='',restoreThrows=''}={}){
 const clock={now:1700000000000},module={exports:{}};
 class Clock extends Date{static now(){return clock.now;}}
 new Function('module','require','process','Date','setTimeout','clearTimeout',source)(module,require,process,Clock,setTimeout,clearTimeout);
 const select=module.exports.fixtures[cancel?'cancelNativeSampler':'selectNativeSampler'],copy=value=>structuredClone(value);
 const point={x:88,y:193},own={x:0,y:31,width:1024,height:677};
 const page={id:'owned-page',webContentsId:7,url:'http://127.0.0.1:1234/fixture',bounds:{x:0,y:0,width:509,height:569},parent:{x:0,y:74,width:509,height:569},zoom:1,state:{timeOrigin:12345678,width:509,height:569,x:0,y:0}};
 const settings={open:true,theme:'dark',scrollTop:222,picking:false,visibility:'visible',dimDisplay:'block',fields:[{id:'surface-top-color-value',value:'#253149'}]};
 const appKit='/System/Library/Frameworks/AppKit.framework/Versions/C',bundle=appKit+'/XPCServices/ColorSampler.xpc',executable=bundle+'/Contents/MacOS/ColorSampler';
 const helper={windowNumber:166,ownerPID:process.pid+1000,ownerExecutablePath:executable,ownerExecutableQuerySucceeded:true,onScreen:true,alpha:1,layer:2147483631,bounds:{x:27,y:132,width:122,height:122}};
 const live={active:false,visible:false,helper:copy(helper),settings:copy(settings),page:copy(page),color:'#253149',pointer:{x:719,y:638},completion:{requestSerial:0,completedSerial:0,disposition:'none',at:0}};
 const calls=[],saves=[],waits=[],traceCalls=[],restoreCalls=[];
 const sampling={source:'AppKit NSColorSampler selected by one CGEvent click',theme:'dark',point,expectedRGB:[57,122,197],pageBefore:copy(page)};
 if(cancel)Object.assign(sampling,{after:copy(settings),pageAfter:copy(page),color:live.color});
 const presentation=()=>({pid:process.pid,windowNumber:123,point:copy(point),pointer:copy(live.pointer),ownBounds:copy(own),active:live.active,captureAlreadyAllowed:true,helpersQuerySucceeded:true,helpersTruncated:false,completion:copy(live.completion),
  appKitBundlePath:appKit,appKitBundleIdentifier:'com.apple.AppKit',appKitExecutablePath:appKit+'/AppKit',expectedBundlePath:bundle,expectedBundleIdentifier:'com.apple.appkit.xpc.ColorSampler',expectedExecutablePath:executable,expectedExecutableExists:true,expectedResourceWithinAppKit:true,target:{windowNumber:123,ownerPID:process.pid},helpers:live.visible?[copy(live.helper)]:[]});
 const options={sampling,native:{state:()=>({colorSamplerActive:live.active}),testColorSamplerPresentation:presentation,
  testPointer:(x,y)=>{calls.push({action:'pointer',x,y,completion:copy(live.completion)});live.pointer={x,y};if(live.completion.disposition===(cancel?'cancelled':'selected')){if(!lingers)live.visible=false;afterMove(live);}return{postAccess:true,warpResult:0};},
  testClick:()=>{calls.push({action:'click'});if(callback==='missing')return true;live.active=false;live.settings={...live.settings,picking:false,visibility:'visible',dimDisplay:'block'};live.color='#397AC5';live.settings.fields[0].value=live.color;if(callback!=='flag-only')live.completion={requestSerial:1,completedSerial:1,disposition:callback,at:++clock.now};return true;},
  testKey:name=>{calls.push({action:'key',name});if(!cancel)throw Error('No extra key may complete selection');assert.equal(name,'ESC');if(callback==='missing')return true;live.active=false;live.settings=copy(settings);if(callback!=='flag-only')live.completion={requestSerial:1,completedSerial:1,disposition:callback,at:++clock.now};return true;},
  testSamplerEscapeTrace:(...args)=>{traceCalls.push({args,at:clock.now,inputActions:calls.map(row=>row.action)});if(observerThrows===args[0])throw Error('diagnostic '+args[0]+' unavailable');return{schema:1,diagnosticOnly:true,status:observerStatus,stopped:args[0]==='end'||observerStatus!=='installed',resourcesReleased:args[0]==='end'||observerStatus!=='installed'};}},
  restoreTrace:async(action,request=0)=>{restoreCalls.push({action,request,at:clock.now,inputActions:calls.map(row=>row.action)});if(restoreThrows===action)throw Error('restore '+action+' unavailable');return{diagnosticOnly:true,requestSerial:request,stopped:action==='end',events:[]};},
  open:async()=>{calls.push({action:'open'});live.active=live.visible=true;live.completion={requestSerial:1,completedSerial:0,disposition:'pending',at:0};live.settings={...live.settings,picking:true,visibility:'hidden',dimDisplay:'none'};},
  until:async(check,label,budget)=>{waits.push({label,budget});for(let i=0;i<4;i++){clock.now++;const value=await check();if(value)return value;}throw Error('fixture timeout: '+label);},
  snapshot:async()=>copy(live.settings),readPage:async()=>copy(live.page),color:async()=>live.color,
  capture:async(name,options={})=>({name:name+'.png',pid:process.pid,windowNumber:123,contentBounds:copy(own),bounds:copy(own),shellZoom:1,...(options.region?{region:options.region}:{})}),
  save:async()=>{saves.push(copy(sampling));const ledger=cancel?sampling.cancellation:sampling.selection;if(expireAfterCallback&&ledger?.callback)clock.now=ledger.postedAt+15001;}};
 return{sampling,live,calls,saves,waits,traceCalls,restoreCalls,clock,start:()=>select(options)};
}

test('65 selected callback with a visible loupe gets one ordinary movement and still requires actual helper disappearance',async()=>{
 const f=fixture(),result=await f.start();
 assert.equal(result.callback.presentation.completion.disposition,'selected');assert.equal(result.callback.presentation.helpers.length,1);
 assert.equal(result.after.presentation.helpers.length,0);assert.equal(result.passed,true);assert.equal(f.sampling.color,'#397AC5');
 assert.deepEqual(f.calls.map(row=>row.action),['open','pointer','click','pointer']);
 assert.equal(f.calls.at(-1).completion.disposition,'selected');assert.equal(f.calls.at(-1).completion.completedSerial,1);
 assert.ok(f.saves.some(row=>row.selection.callback&&!row.selection.postCallbackPointer),'raw callback is saved before ordinary movement');
 assert.ok(result.postedAt<=result.callback.presentation.completion.at&&result.callback.at<=result.postCallbackPointer.at&&result.postCallbackPointer.at<=result.after.at);
 assert.equal(result.deadlineAt,result.postedAt+15000);assert.ok(result.after.at<=result.deadlineAt);
 assert.deepEqual(result.after.page,result.callback.page);assert.deepEqual(result.after.settings,result.callback.settings);assert.equal(result.after.color,result.callback.color);
 assert.ok(f.waits.filter(row=>row.label.includes('native sampled color')).every(row=>row.budget>0&&row.budget<=15000));
});

test('65 selection cannot use movement instead of the exact genuine selected callback',async()=>{
 for(const callback of ['missing','flag-only','cancelled']){
  const f=fixture({callback});await assert.rejects(f.start(),/native sampled color/);
  assert.deepEqual(f.calls.map(row=>row.action),['open','pointer','click']);assert.equal(f.sampling.selection.passed,false);
 }
});

test('65 selection refuses a still-visible or pointer-following helper without retries',async()=>{
 for(const follows of [false,true]){
  const f=fixture({lingers:true,afterMove:live=>{if(follows)live.helper.bounds={x:live.pointer.x-61,y:live.pointer.y-61,width:122,height:122};}});
  await assert.rejects(f.start(),/native sampled color/);
  assert.deepEqual(f.calls.map(row=>row.action),['open','pointer','click','pointer']);assert.equal(f.sampling.selection.passed,false);
  assert.equal(f.sampling.selection.failureBeforeCleanup.presentation.helpers.length,1);
 }
});

test('65 post-selection observation must retain the color, exact settings and live document',async()=>{
 for(const change of [live=>{live.color='#000000';},live=>{live.settings.scrollTop=0;},live=>{live.page.state.timeOrigin++;}]){
  const f=fixture({afterMove:change});await assert.rejects(f.start());assert.equal(f.sampling.selection.passed,false);
  assert.deepEqual(f.calls.map(row=>row.action),['open','pointer','click','pointer']);
 }
});

test('65 selection never grants another 15 seconds after the real callback',async()=>{
 const f=fixture({expireAfterCallback:true});await assert.rejects(f.start(),/original callback deadline/);
 assert.deepEqual(f.calls.map(row=>row.action),['open','pointer','click']);assert.equal(f.sampling.selection.passed,false);
});

test('65 cancellation observes the same original Escape and stops its diagnostic trace after the strict helper gate',async()=>{
 const f=fixture({cancel:true,callback:'cancelled'}),result=await f.start();
 assert.equal(result.passed,true);assert.deepEqual(f.calls.map(row=>row.action),['open','pointer','key','pointer']);assert.equal(f.calls[2].name,'ESC');
 assert.deepEqual(f.traceCalls.map(row=>row.args),[['begin',1,166,88,193],['end']]);
 assert.deepEqual(f.traceCalls[0].inputActions,['open','pointer']);assert.deepEqual(f.traceCalls[1].inputActions,['open','pointer','key','pointer']);
 assert.ok(f.saves.some(row=>row.cancellation.escapeTrace?.begin&&!row.cancellation.postedAt),'observer setup uses the existing pre-post persistence');
 assert.equal(result.deadlineAt,result.postedAt+15000);assert.ok(result.after.at<=result.deadlineAt);assert.equal(result.after.presentation.helpers.length,0);
 assert.equal(result.escapeTrace.diagnosticOnly,true);assert.equal(result.escapeTrace.end.resourcesReleased,true);
 assert.ok(f.waits.filter(row=>row.label.includes('native Escape')).every(row=>row.budget>0&&row.budget<=15000));
});

test('65 unavailable or throwing diagnostic observation neither replaces nor blocks functional cancellation',async()=>{
 for(const observer of [{observerStatus:'listen-access-unavailable'},{observerStatus:'tap-unavailable'},{observerStatus:'tap-not-enabled'},{observerThrows:'begin'},{observerThrows:'end'}]){
  const f=fixture({cancel:true,callback:'cancelled',...observer}),result=await f.start();
  assert.equal(result.passed,true);assert.deepEqual(f.calls.map(row=>row.action),['open','pointer','key','pointer']);assert.equal(result.deadlineAt,result.postedAt+15000);
  if(observer.observerThrows)assert.match(result.escapeTrace[observer.observerThrows+'Error'].message,/diagnostic .* unavailable/);
  assert.equal(f.traceCalls.length,observer.observerThrows==='begin'?1:2);
 }
});

test('65 observed or unavailable Escape never permits a lingering visible helper; the original error survives diagnostic cleanup',async()=>{
 for(const observer of [{},{observerStatus:'tap-unavailable'},{observerThrows:'end'}]){
  const f=fixture({cancel:true,callback:'cancelled',lingers:true,...observer});
  await assert.rejects(f.start(),/native Escape cancels sampler and releases its visible helper/);
  const result=f.sampling.cancellation;assert.equal(result.passed,false);assert.equal(result.failureBeforeCleanup.presentation.helpers.length,1);
  assert.deepEqual(f.calls.map(row=>row.action),['open','pointer','key','pointer']);assert.deepEqual(f.traceCalls.at(-1).args,['end']);assert.equal(result.deadlineAt,result.postedAt+15000);
 }
});

test('65 diagnostic observer cannot supply a missing nil-color callback or extend the original deadline',async()=>{
 for(const callback of ['missing','flag-only','selected']){
  const f=fixture({cancel:true,callback});await assert.rejects(f.start(),/native Escape cancels sampler/);
  assert.equal(f.sampling.cancellation.passed,false);assert.deepEqual(f.calls.map(row=>row.action),['open','pointer','key']);assert.deepEqual(f.traceCalls.at(-1).args,['end']);
 }
 const f=fixture({cancel:true,callback:'cancelled',expireAfterCallback:true});await assert.rejects(f.start(),/original callback deadline/);
 assert.deepEqual(f.calls.map(row=>row.action),['open','pointer','key']);assert.equal(f.sampling.cancellation.passed,false);assert.deepEqual(f.traceCalls.at(-1).args,['end']);
});


test('65 selection observes only its original click and renderer restore and always disposes both diagnostics',async()=>{
 const f=fixture(),result=await f.start();
 assert.deepEqual(f.traceCalls.map(row=>row.args),[['click',1,166,88,193],['end']]);
 assert.deepEqual(f.restoreCalls.map(({action,request})=>({action,request})),[{action:'begin',request:1},{action:'end',request:0}]);
 assert.deepEqual(f.traceCalls[0].inputActions,['open','pointer']);assert.deepEqual(f.restoreCalls[0].inputActions,['open','pointer']);
 assert.deepEqual(f.calls.map(row=>row.action),['open','pointer','click','pointer']);
 assert.ok(f.saves.some(row=>row.selection.clickTrace?.begin&&row.selection.restoreTrace?.begin&&!row.selection.postedAt));
 assert.equal(result.clickTrace.end.resourcesReleased,true);assert.equal(result.restoreTrace.end.stopped,true);
 assert.equal(result.deadlineAt,result.postedAt+15000);assert.equal(result.passed,true);
});

test('65 unavailable selection diagnostics cannot replace or delay callback and visible-helper acceptance',async()=>{
 for(const diagnostic of [{observerStatus:'tap-unavailable'},{observerThrows:'click'},{observerThrows:'end'},{restoreThrows:'begin'},{restoreThrows:'end'}]){
  const good=fixture(diagnostic),result=await good.start();assert.equal(result.passed,true);
  assert.deepEqual(good.calls.map(row=>row.action),['open','pointer','click','pointer']);
  assert.equal(result.deadlineAt,result.postedAt+15000);
  const bad=fixture({...diagnostic,lingers:true});
  await assert.rejects(bad.start(),/released its visible helper/);
  assert.equal(bad.sampling.selection.passed,false);assert.equal(bad.sampling.selection.failureBeforeCleanup.presentation.helpers.length,1);
  assert.deepEqual(bad.calls.map(row=>row.action),['open','pointer','click','pointer']);
  if(diagnostic.observerThrows!=='click')assert.deepEqual(bad.traceCalls.at(-1).args,['end']);
  if(diagnostic.restoreThrows!=='begin')assert.equal(bad.restoreCalls.at(-1).action,'end');
 }
 for(const callback of ['missing','flag-only','cancelled']){
  const f=fixture({callback});await assert.rejects(f.start(),/native sampled color/);
  assert.equal(f.sampling.selection.passed,false);assert.deepEqual(f.calls.map(row=>row.action),['open','pointer','click']);
  assert.deepEqual(f.traceCalls.at(-1).args,['end']);assert.equal(f.restoreCalls.at(-1).action,'end');
 }
});

function restoreObservationFixture(){
 const vm=require('node:vm'),trace=require('./mouse-665-appearance-smoke.cjs').fixtures.samplerRestoreTrace;
 let time=20,picking=true,callback,observer,pending=[],timer;
 const picker={},foreign={},listeners=new Map(),windowListeners=new Map(),timers=[];
 const body={classList:{contains:name=>name==='surface-color-picking'&&picking}};
 const dialog={isConnected:true,open:true,querySelector:()=>picker,contains:target=>target===picker||target===dialog};
 const view={setTimeout:(fn,ms)=>{timer=fn;timers.push(ms);return 1;},clearTimeout:id=>{if(id===1)timer=null;},addEventListener:(type,fn)=>windowListeners.set(type,fn),removeEventListener:(type,fn)=>{assert.equal(windowListeners.get(type),fn);windowListeners.delete(type);}};
 const document={body,defaultView:view,activeElement:null,querySelector:()=>dialog,addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener:(type,fn)=>{assert.equal(listeners.get(type),fn);listeners.delete(type);}};
 class Observer{constructor(fn){callback=fn;observer=this;this.disconnected=false;}observe(target,options){assert.equal(target,body);assert.deepEqual(JSON.parse(JSON.stringify(options)),{attributes:true,attributeFilter:['class'],attributeOldValue:true});}takeRecords(){const rows=pending;pending=[];return rows;}disconnect(){this.disconnected=true;}}
 class Clock extends Date{static now(){return 10000+time;}}
 const context=vm.createContext({document,MouseTest:{model:{theme:'light'}},performance:{timeOrigin:1000,now:()=>time},MutationObserver:Observer,Date:Clock,getComputedStyle:()=>({visibility:picking?'hidden':'visible'})});
 const call=(action,request=0)=>JSON.parse(JSON.stringify(vm.runInContext('('+trace.toString()+')('+JSON.stringify(action)+','+request+')',context)));
 return{call,context,document,dialog,picker,foreign,listeners,windowListeners,timers,get observer(){return observer;},
  restore(){time+=5;picking=false;document.activeElement=picker;listeners.get('focusin')({type:'focusin',target:picker,isTrusted:true});time++;pending=[{target:body,attributeName:'class',oldValue:'surface-color-picking'}];},
  flush(){const rows=pending;pending=[];callback(rows);},expire(){time+=15000;timer();},foreignFocus(){listeners.get('focusin')({type:'focusin',target:foreign,isTrusted:true});}};
}

test('65 renderer restore witness records real observation order and stops without changing Settings or focus',()=>{
 const f=restoreObservationFixture(),begin=f.call('begin',3);assert.equal(begin.requestSerial,3);assert.equal(begin.events[0].picking,true);assert.deepEqual(f.timers,[15000]);
 assert.throws(()=>f.call('begin',4),/already active/);f.foreignFocus();assert.equal(f.call('read').events.length,1);
 f.restore();const end=f.call('end');
 assert.deepEqual(end.events.map(row=>row.kind),['begin-observed','focusin','body-class-observed','end-observed']);
 assert.equal(end.events[1].activePicker,true);assert.equal(end.events[1].picking,false);assert.equal(end.events[1].visibility,'visible');assert.equal(end.events[1].trusted,true);
 assert.ok(end.events.every(row=>row.timeOrigin===1000));assert.ok(end.events[1].performanceAt<end.events[2].performanceAt);
 assert.equal(end.stopped,true);assert.equal(end.stopReason,'end');assert.equal(f.observer.disconnected,true);assert.equal(f.listeners.size,0);assert.equal(f.windowListeners.size,0);
 assert.equal(f.document.activeElement,f.picker);assert.throws(()=>f.call('read'),/has not begun/);
 const expired=restoreObservationFixture();expired.call('begin',5);expired.expire();const out=expired.call('end');
 assert.equal(out.stopReason,'capture-bound-expired');assert.equal(expired.listeners.size,0);assert.equal(expired.observer.disconnected,true);
 const stale=restoreObservationFixture();stale.call('begin',6);stale.dialog.isConnected=false;stale.restore();const stopped=stale.call('end');
 assert.equal(stopped.stopReason,'document-context-changed');assert.equal(stale.listeners.size,0);assert.equal(stale.observer.disconnected,true);
});
