'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'mouse-665-appearance-smoke.cjs'),'utf8');

// Controlled callback/WindowServer observations reproduce Source7's completed
// selection with a still-visible system loupe. They are not native acceptance.
function fixture({callback='selected',lingers=false,afterMove=()=>{},expireAfterCallback=false,cancel=false,observerStatus='installed',observerThrows=''}={}){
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
 const calls=[],saves=[],waits=[],traceCalls=[];
 const sampling={source:'AppKit NSColorSampler selected by one CGEvent click',theme:'dark',point,expectedRGB:[57,122,197],pageBefore:copy(page)};
 if(cancel)Object.assign(sampling,{after:copy(settings),pageAfter:copy(page),color:live.color});
 const presentation=()=>({pid:process.pid,windowNumber:123,point:copy(point),pointer:copy(live.pointer),ownBounds:copy(own),active:live.active,captureAlreadyAllowed:true,helpersQuerySucceeded:true,helpersTruncated:false,completion:copy(live.completion),
  appKitBundlePath:appKit,appKitBundleIdentifier:'com.apple.AppKit',appKitExecutablePath:appKit+'/AppKit',expectedBundlePath:bundle,expectedBundleIdentifier:'com.apple.appkit.xpc.ColorSampler',expectedExecutablePath:executable,expectedExecutableExists:true,expectedResourceWithinAppKit:true,target:{windowNumber:123,ownerPID:process.pid},helpers:live.visible?[copy(live.helper)]:[]});
 const options={sampling,native:{state:()=>({colorSamplerActive:live.active}),testColorSamplerPresentation:presentation,
  testPointer:(x,y)=>{calls.push({action:'pointer',x,y,completion:copy(live.completion)});live.pointer={x,y};if(live.completion.disposition===(cancel?'cancelled':'selected')){if(!lingers)live.visible=false;afterMove(live);}return{postAccess:true,warpResult:0};},
  testClick:()=>{calls.push({action:'click'});if(callback==='missing')return true;live.active=false;live.settings={...live.settings,picking:false,visibility:'visible',dimDisplay:'block'};live.color='#397AC5';live.settings.fields[0].value=live.color;if(callback!=='flag-only')live.completion={requestSerial:1,completedSerial:1,disposition:callback,at:++clock.now};return true;},
  testKey:name=>{calls.push({action:'key',name});if(!cancel)throw Error('No extra key may complete selection');assert.equal(name,'ESC');if(callback==='missing')return true;live.active=false;live.settings=copy(settings);if(callback!=='flag-only')live.completion={requestSerial:1,completedSerial:1,disposition:callback,at:++clock.now};return true;},
  testSamplerEscapeTrace:(...args)=>{traceCalls.push({args,at:clock.now,inputActions:calls.map(row=>row.action)});if(observerThrows===args[0])throw Error('diagnostic '+args[0]+' unavailable');return{schema:1,diagnosticOnly:true,status:observerStatus,stopped:args[0]==='end'||observerStatus!=='installed',resourcesReleased:args[0]==='end'||observerStatus!=='installed'};}},
  open:async()=>{calls.push({action:'open'});live.active=live.visible=true;live.completion={requestSerial:1,completedSerial:0,disposition:'pending',at:0};live.settings={...live.settings,picking:true,visibility:'hidden',dimDisplay:'none'};},
  until:async(check,label,budget)=>{waits.push({label,budget});for(let i=0;i<4;i++){clock.now++;const value=await check();if(value)return value;}throw Error('fixture timeout: '+label);},
  snapshot:async()=>copy(live.settings),readPage:async()=>copy(live.page),color:async()=>live.color,
  capture:async(name,options={})=>({name:name+'.png',pid:process.pid,windowNumber:123,contentBounds:copy(own),bounds:copy(own),shellZoom:1,...(options.region?{region:options.region}:{})}),
  save:async()=>{saves.push(copy(sampling));const ledger=cancel?sampling.cancellation:sampling.selection;if(expireAfterCallback&&ledger?.callback)clock.now=ledger.postedAt+15001;}};
 return{sampling,live,calls,saves,waits,traceCalls,clock,start:()=>select(options)};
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
