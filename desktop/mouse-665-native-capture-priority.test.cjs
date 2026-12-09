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
async function nativeMenuObservationFixture(t,{mode,route='native-serial',writeFailure=false,nativeWitness=null,witnessFailure=null,sourceText=null}){
 const output=fs.mkdtempSync(path.join(os.tmpdir(),'mouse65-native-menu-observation-'));t.after(()=>fs.rmSync(output,{recursive:true,force:true}));
 const source=sourceText??fs.readFileSync(path.join(__dirname,'mouse-665-native-menu-capture-smoke.cjs'),'utf8'),localRequire=require('node:module').createRequire(__filename),f=fixture(),service=f.service,win=service.main,png=observationPNG(),frame={kind:'screen',backend:'controlled-OS-boundary',base:'data:image/png;base64,'+png.toString('base64')};
 const timeout=Error('Notebook native fixture timeout: actual menu screenshot editor'),osFailure=Error('controlled original OS read rejection'),room={desktopId:'owned-room',tree:{leaf:'owned-pane'},slots:{'owned-pane':'owned-page'},active:'owned-pane',ids:['owned-page']};
 let tick=1000,menu=null,menuCount=0,menuBeganAt=0,pending=false,serial=0,delivered=0,completed=0,lastCaptured=false,queuedAt=0,deliveredAt=0,completedAt=0,writeBlocked=false,registeredCallback,inputCalls=0,originalAcquires=0;
 const cleanupReads=[],witnessCalls=[],display={id:1,bounds:{x:0,y:0,width:800,height:700},size:{width:800,height:700},scaleFactor:1};
 class Menu extends EventEmitter{
  constructor(){super();this.items=['1','2-x','2-y','3','4','6','8','9','12','custom'].map(id=>({id:'mouse-context-layout-'+id,enabled:true,visible:true}));}
  popup(){menu=this;menuCount=1;menuBeganAt=tick+=.25;this.emit('menu-will-show');return 'original popup result';}
  closePopup(owner){assert.equal(owner,win);const name=path.join(output,'native-menu-capture65.json');cleanupReads.push(fs.existsSync(name)?JSON.parse(fs.readFileSync(name,'utf8')):null);if(menuCount){menuCount=0;this.emit('menu-will-close');}}
 }
 Object.assign(win,{id:42,getContentBounds:()=>display.bounds,getMediaSourceId:()=> 'window:209:0'});Object.assign(win.webContents,{id:43,getZoomFactor:()=>1});
 Object.assign(f.native,{capturePriorityState:()=>({clock:'NSDate.timeIntervalSince1970*1000',pid:process.pid,observedAt:tick+=.25,installed:true,owned:true,pending,shortcutEnabled:true,screenAlreadyAllowed:true,buttonRegion:true,menuCount,windowNumber:209,serial,pendingSerial:pending?serial:0,delivered,completed,queuedAt,deliveredAt,completedAt,menuBeganAt,lastTrigger:1,lastCaptured}),capturePriorityFinish:(id,captured)=>{completed=id;lastCaptured=captured;completedAt=tick+=.25;pending=false;if(captured)menu.closePopup(win);},testPointer:()=>({postAccess:true,warpResult:0})});
 if(nativeWitness){
  let startedAt=0,armed=false;
  f.native.testCapturePriorityObservation=(action,token)=>{
   assert.equal(token,action==='begin'?undefined:1);
   witnessCalls.push({action,menuCount,inputCalls});if(action===witnessFailure)throw Error('controlled native witness '+action+' error');
   if(action==='begin'){assert.equal(armed,false);assert.equal(menuCount,1);armed=true;startedAt=tick+=.25;}else assert.equal(armed,true);
   if(action==='end')armed=false;
   return{schema:'mouse65-native-capture-dequeue/v1',clock:'NSDate.timeIntervalSince1970*1000',source:'original NSApplication.nextEventMatchingMask return',diagnosticOnly:true,fixtureOnly:true,pid:process.pid,windowNumber:209,menuBeganAt,token:1,startedAt,deadlineAt:startedAt+20000,observedAt:tick+=.25,active:armed,captureBusy:nativeWitness.busy,deliveryReady:true,pending,heldKey:false,heldButton:false,owned:true,eventLimit:16,returns:inputCalls,irrelevant:0,foreignWindow:0,omitted:0,errors:0,events:inputCalls?nativeWitness.events:[]};
  };
 }
 service.e.screen.getDisplayNearestPoint=()=>display;registeredCallback=()=>f.callback({kind:'global-shortcut'});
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
 const report=JSON.parse(fs.readFileSync(path.join(output,'native-menu-capture65.json'),'utf8'));return{report,service,png,frame,output,cleanupReads,originalAcquires,osFailure,witnessCalls};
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
test('the dequeue read binds its native clock, process, window, epoch, token and bounded numeric facts',()=>{
 const {readDequeueObservation}=require('./mouse-665-native-menu-capture-smoke.cjs'),identity={pid:process.pid,windowNumber:209,menuBeganAt:1000.125,token:7};
 const sample={schema:'mouse65-native-capture-dequeue/v1',clock:'NSDate.timeIntervalSince1970*1000',diagnosticOnly:true,fixtureOnly:true,pid:process.pid,windowNumber:209,menuBeganAt:1000.125,token:7,startedAt:1001.25,observedAt:1002.75,deadlineAt:21001.25,active:true,captureBusy:false,deliveryReady:true,pending:false,heldKey:false,heldButton:false,owned:true,eventLimit:16,returns:1,irrelevant:0,foreignWindow:0,omitted:0,errors:0,events:[]};
 assert.equal(readDequeueObservation({testCapturePriorityObservation:()=>sample},'read',identity),sample);
 for(const token of [null,0,true,7.5,Number.MAX_SAFE_INTEGER+1]){
  let called=false;assert.throws(()=>readDequeueObservation({testCapturePriorityObservation:()=>{called=true;return sample;}},'end',{...identity,token}),{code:'ERR_ASSERTION'});assert.equal(called,false);
 }
 for(const change of [value=>{value.pid++;},value=>{value.windowNumber++;},value=>{value.menuBeganAt++;},value=>{value.token++;},value=>{value.clock='Date.now';},value=>{value.startedAt=999;},value=>{value.observedAt=1000;},value=>{value.deadlineAt=String(value.deadlineAt);},value=>{value.captureBusy=0;},value=>{value.returns=true;},value=>{value.events=Array(17).fill({});},value=>{value.omitted=-1;},value=>{value.errors=Infinity;}]){
  const altered=structuredClone(sample);change(altered);assert.throws(()=>readDequeueObservation({testCapturePriorityObservation:()=>altered},'read',identity),{code:'ERR_ASSERTION'});
 }
 assert.throws(()=>readDequeueObservation({testCapturePriorityObservation:()=>sample},'end',identity),{code:'ERR_ASSERTION'});
});
test('installed helper persists the actual pre-policy busy/refusal witness before closing the original menu',async t=>{
 const nativeWitness={busy:true,events:[{at:1005.125,type:10,keyCode:0,flags:'262144',mask:'18446744073709551615',captureBusy:true,deliveryReady:true,decision:0,reason:'policy-not-ready'}]};
 const f=await nativeMenuObservationFixture(t,{mode:'queued-only',nativeWitness}),row=f.report.failure.current,last=row.observation.failureBeforeCleanup;
 assert.deepEqual(f.witnessCalls.map(value=>value.action),['begin','read','read','read','end']);assert.ok(f.witnessCalls.every(value=>value.menuCount===1));
 assert.equal(row.dequeueObservation.begin.captureBusy,true);assert.equal(row.dequeueObservation.end.active,false);assert.equal(last.capture.busy,false);assert.equal(last.dequeue.captureBusy,true);assert.deepEqual(last.dequeue.events,nativeWitness.events);
 assert.deepEqual(f.cleanupReads.at(-1).failure.current.observation.failureBeforeCleanup.dequeue,last.dequeue);assert.equal(f.originalAcquires,3);assert.equal(f.service.requests,0);assert.equal(row.screen,undefined);assert.equal(f.report.passed,false);
});
test('native dequeue witness errors preserve the original input, timeout and menu cleanup',async t=>{
 for(const witnessFailure of ['begin','read','end'])await t.test(witnessFailure,async t=>{
  const f=await nativeMenuObservationFixture(t,{mode:'queued-only',nativeWitness:{busy:false,events:[]},witnessFailure}),row=f.report.failure.current;
  assert.equal(f.report.failure.message,'Notebook native fixture timeout: actual menu screenshot editor');assert.equal(f.service.requests,0);assert.equal(f.originalAcquires,3);assert.equal(f.report.passed,false);assert.equal(row.screen,undefined);
  const error=witnessFailure==='read'?row.observation.failureBeforeCleanup.dequeueError:row.dequeueObservation[witnessFailure+'Error'];assert.match(error.message,/controlled native witness/);
  assert.equal(f.witnessCalls.filter(value=>value.action==='end').length,witnessFailure==='begin'?0:1);assert.equal(f.witnessCalls.at(-1).menuCount,1);
 });
});
test('the frozen Source17 helper is a negative control for missing pre-policy evidence, not an accepted capture',async t=>{
 const file=path.join(__dirname,'../docs/desktop/evidence/mouse665-source17-native-menu/original-helper.cjs.txt'),raw=fs.readFileSync(file);
 assert.equal(require('node:crypto').createHash('sha256').update(raw).digest('hex'),'c8d3d3e51e7ba02ca15731080e755f8e9c9b5bcfe514d6b3f36531702e400b8b');
 const f=await nativeMenuObservationFixture(t,{mode:'queued-only',nativeWitness:{busy:true,events:[]},sourceText:raw.toString('utf8')});
 assert.deepEqual(f.witnessCalls,[]);assert.equal(f.report.failure.current.observation.failureBeforeCleanup.dequeue,undefined);assert.equal(f.report.failure.current.dequeueObservation,undefined);assert.equal(f.report.passed,false);assert.equal(f.service.requests,0);assert.equal(f.originalAcquires,3);
});
test('the original Source17 failed shortcut remains source-bound without invented request or first-frame evidence',()=>{
 const raw=fs.readFileSync(path.join(__dirname,'../docs/desktop/evidence/mouse665-source17-native-menu/native-menu-capture65.json'));
 assert.equal(require('node:crypto').createHash('sha256').update(raw).digest('hex'),'1efaa5872a9a170e6c5fe144d509133cfab249fb73eeb3bef07947bf98d1b848');
 const proof=JSON.parse(raw),row=proof.failure.current;assert.equal(proof.source.sha,'3be3fd9179bef4f51c083b4a8d33d51bbf9208d8');assert.equal(proof.source.runId,'48039342857');assert.equal(proof.passed,false);assert.equal(row.trigger,'shortcut');
 assert.deepEqual(row.observation.events.map(value=>value.stage),['input-before','input-after','failure-before-cleanup']);assert.equal(row.observation.omittedEvents,0);assert.deepEqual(row.observation.errors,[]);
 for(const event of row.observation.events){assert.equal(event.capture.requests,8);assert.equal(event.capture.captureCount,14);assert.equal(event.native.serial,1);assert.equal(event.native.delivered,1);assert.equal(event.native.pending,false);assert.equal(event.native.menuCount,1);assert.equal(event.native.windowNumber,86);assert.equal(event.native.owned,true);}
 assert.equal(row.acquisition,undefined);assert.equal(row.screen,undefined);assert.equal(row.menu.closedAt,null);
 const receipt=JSON.parse(fs.readFileSync(path.join(__dirname,'../docs/desktop/evidence/mouse665-source17-native-menu/diagnosis.json'),'utf8'));
 assert.equal(receipt.acceptance.source17,'FAIL');assert.equal(receipt.acceptance.runtimeShortcutFixClaimed,false);assert.deepEqual(receipt.source,proof.source);assert.deepEqual(receipt.package,proof.package);assert.deepEqual(receipt.installed,proof.installed);
 assert.equal(receipt.shortcut.elapsedObservedMilliseconds,row.observation.events.at(-1).native.observedAt-row.observation.events[0].native.observedAt);
 for(const file of receipt.frozenFiles){const bytes=fs.readFileSync(path.join(__dirname,'../docs/desktop/evidence/mouse665-source17-native-menu',file.name));assert.equal(require('node:crypto').createHash('sha256').update(bytes).digest('hex'),file.sha256);if(file.bytes!==undefined)assert.equal(bytes.length,file.bytes);}
});
test('compiled numeric dequeue recorder binds token and menu epoch, expires and bounds evidence without changing the policy',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mouse65-dequeue-recorder-'));
 try{
  const header=path.join(__dirname,'mouse-native/capture-priority-observation.h').replaceAll('\\','/'),source=path.join(dir,'check.cc'),binary=path.join(dir,process.platform==='win32'?'check.exe':'check');
  fs.writeFileSync(source,[
   '#include <cassert>', '#include <cstring>', '#include <limits>', '#include "'+header+'"',
   'using namespace mouse_capture_observation;using namespace mouse_capture_priority;',
   'int main(){Recorder r;Row row;row.at=1002.75;row.mask=UINT64_MAX;row.flags=UINT64_MAX;row.reason=Reason::notReady;',
   'assert(!r.begin(0,20,86,900,1000));assert(!r.begin(1,1,86,900,1000));assert(!r.begin(1,20,0,900,1000));assert(!r.begin(1,20,86,1100,1000));assert(!r.begin(1,20,86,900,NAN));',
   'assert(r.begin(1,20,86,900,1000));assert(!r.begin(2,20,86,900,1001));assert(r.checkOwnershipInterval(20,86,900,true,1001));assert(r.ownsToken(1)&&!r.ownsToken(0)&&!r.ownsToken(1.5)&&!r.ownsToken(NAN)&&!r.ownsToken(INFINITY)&&!r.ownsToken(9007199254740992.0));',
   'for(unsigned i=0;i<21;i++){r.append(1,row);}assert(r.count==16&&r.omitted==5&&r.rows[0].at==1002.75&&r.rows[0].mask==UINT64_MAX);',
   'r.end(Stop::ended,1003);r.append(1,row);assert(r.count==16);assert(r.begin(2,20,86,1004,1005));assert(!r.ownsToken(1)&&r.ownsToken(2));r.append(1,row);assert(r.count==0);r.append(2,row);assert(r.count==0);row.at=1006;r.append(2,row);assert(r.count==1);',
   'assert(!r.checkOwnershipInterval(20,86,1005,true,1007)&&r.stop==Stop::menuChanged);r.append(2,row);assert(r.count==1);',
   'for(int changed=0;changed<4;changed++){Recorder x;assert(x.begin(1,20,86,900,1000));assert(!x.checkOwnershipInterval(changed==0?21:20,changed==1?87:86,900,changed!=2,changed==3?21000:1001));assert(!x.active);assert(x.stop==(changed==3?Stop::expired:Stop::ownerChanged));}',
   'Recorder expired;assert(expired.begin(1,20,86,900,1000));row.at=expired.deadlineAt;expired.append(1,row);assert(expired.count==0);assert(!expired.checkOwnershipInterval(20,86,900,true,999));',
   'const Rect rect{900,720,30,30,1000,760};',
   'for(unsigned bits=0;bits<256;bits++)for(unsigned modifiers=0;modifiers<16;modifiers++)for(Kind kind:{Kind::keyDown,Kind::keyUp}){',
   'Scope scope{bool(bits&1),bool(bits&2),bool(bits&4),true,bool(bits&8),1000,760};Held before{bool(bits&16),bool(bits&32),bool(bits&64)},without=before,with=before;Event event{kind,0,0,0,modifiers,bool(bits&128)};',
   'const Decision expected=decide(event,scope,rect,without),actual=decide(event,scope,rect,with);const unsigned heldBefore=heldBits(before),heldAfter=heldBits(with);const Reason reason=policyReason(actual,event,scope,before);',
   'assert(expected==actual&&heldBits(without)==heldAfter&&heldBits(before)==heldBefore);assert(reasonName(reason)[0]);if(actual==Decision::shortcut)assert(reason==Reason::shortcut);if(actual==Decision::consume)assert(reason==Reason::consumed);',
   'if(actual==Decision::pass&&scope.active&&scope.menu&&!scope.ready)assert(reason==Reason::notReady);',
   '}',
   '}'
  ].join('\n'));
  const compiler=process.platform==='win32'?'g++':process.env.CXX||'c++';cp.execFileSync(compiler,['-std=c++17','-Wall','-Wextra','-Werror','-include','initializer_list',source,'-o',binary],{stdio:'pipe',timeout:30000});cp.execFileSync(binary,[],{stdio:'pipe',timeout:5000});
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('the recorder preserves the Apple check macro and rejects the frozen conflicting declaration',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mouse65-apple-check-'));
 try{
  const evidence=path.join(__dirname,'../docs/desktop/evidence/mouse665-source18-native-macro'),original=fs.readFileSync(path.join(evidence,'original-observation.h.txt'));
  const proof=JSON.parse(fs.readFileSync(path.join(evidence,'apple-header-reproduction.json'),'utf8'));
  assert.equal(require('node:crypto').createHash('sha256').update(original).digest('hex'),proof.originalObservation.sha256);
  const previous=path.join(dir,'previous.h');fs.writeFileSync(previous,original);
  // Exact conflicting declaration from the preserved Apple primary source;
  // the full original-header negative/positive compile is bound in the receipt.
  const macro='#define check(assertion)  __Check(assertion)\n';assert.equal(proof.appleHeader.conflictingDefinition,macro.trim());
  const source=path.join(dir,'check.cc'),binary=path.join(dir,process.platform==='win32'?'check.exe':'check'),compiler=process.platform==='win32'?'g++':process.env.CXX||'c++',include=path.join(__dirname,'mouse-native');
  fs.writeFileSync(source,macro+'#include "'+previous.replaceAll('\\','/')+'"\nint main(){mouse_capture_observation::Recorder value;return value.active;}\n');
  const failed=cp.spawnSync(compiler,['-std=c++17','-I',include,'-fsyntax-only',source],{encoding:'utf8',timeout:30000});assert.notEqual(failed.status,0);assert.match(failed.stderr,/macro/);assert.match(failed.stderr,/check/);
  fs.writeFileSync(source,macro+'#include <cassert>\n#include "capture-priority-observation.h"\n#ifndef check\n#error The Apple macro was removed\n#endif\nint main(){mouse_capture_observation::Recorder value;assert(value.begin(1,20,86,900,1000));assert(value.checkOwnershipInterval(20,86,900,true,1001));assert(!value.checkOwnershipInterval(20,87,900,true,1002));}\n');
  cp.execFileSync(compiler,['-std=c++17','-Wall','-Wextra','-Werror','-I',include,source,'-o',binary],{stdio:'pipe',timeout:30000});cp.execFileSync(binary,[],{stdio:'pipe',timeout:5000});
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('native observation is bound to the actual Notebook WRITE argument and never installs a hotkey or input handler',()=>{
 const bridge=fs.readFileSync(path.join(__dirname,'mouse-native/capture-priority-observation-napi.h'),'utf8'),driver=fs.readFileSync(path.join(__dirname,'../tools/mouse665-notebook-core.py'),'utf8'),binding=fs.readFileSync(path.join(__dirname,'mouse-native/capture-priority-napi.h'),'utf8'),native=fs.readFileSync(path.join(__dirname,'mouse-native-menu.mm'),'utf8');
 const write=driver.match(/for mode, flag, timeout in \[\('write', '([^']+)'/)[1],read=driver.match(/\('read', '([^']+)'/)[1],guard=bridge.match(/static bool captureObservationAllowed\(\)\{([\s\S]*?)\n\}/)[1];
 assert.ok(guard.includes(write)&&!guard.includes(read));assert.match(guard,/nativeInputProbeAllowed\(\)&&NSThread\.isMainThread/);assert.match(guard,/isEqualToString:@"6\.0\.65"/);
 assert.match(native,/include "mouse-native\/capture-priority-napi\.h"/);assert.match(binding,/include "capture-priority-observation-napi\.h"/);assert.match(binding,/"testCapturePriorityObservation",0,testCapturePriorityObservation/);
 assert.doesNotMatch(bridge,/\b(?:InstallEventHandler|InstallApplicationEventHandler|RegisterEventHotKey|UnregisterEventHotKey|CGEventPost|CGEventTapCreate|CGEventSet\w+)\s*\(|addLocalMonitorForEvents|addGlobalMonitorForEvents|charactersIgnoringModifiers|\.characters\b|\.data[12]\b/);
 assert.match(bridge,/if\(!NSThread\.isMainThread\|\|app!=NSApp\|\|!captureObservation\.active\)return/);assert.match(bridge,/eventWindow&&eventWindow!=mouseWindow/);assert.match(bridge,/captureObservation\.append\(token,row\)/);
 assert.ok(bridge.indexOf('!captureObservation.ownsToken(expectedToken)')<bridge.indexOf('if(end)captureObservation.end('));
 assert.ok(binding.indexOf('original(app,method,mask,date,mode,dequeue)')<binding.indexOf('CaptureDequeueObservation observation(app,event,mask,mode,dequeue)'));
});
test('the actual bridge rectangle declarations compile with the platform global Rect type',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-capture-native-types-'));
 try{
  const bridge=fs.readFileSync(path.join(__dirname,'mouse-native/capture-priority-napi.h'),'utf8');
  // Compile the declarations from the bridge, so a regression in that file
  // cannot be hidden by a separately handwritten qualified example.
  const region=bridge.match(/static [\w:]+ region;/)?.[0];
  const next=bridge.match(/shortcutEnabled=[^;]+;([\w:]+ nextRegion;)/)?.[1];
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
test('compiled shortcut lease parks before the first menu key and restores only after the paired release',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mouse65-shortcut-lease-'));
 try{
  const header=path.join(__dirname,'mouse-native/capture-priority-policy.h').replaceAll('\\','/'),source=path.join(dir,'lease.cc'),binary=path.join(dir,process.platform==='win32'?'lease.exe':'lease');
  fs.writeFileSync(source,[
   '#include <cassert>','#include "'+header+'"','using namespace mouse_capture_priority;',
   'int main(){int registered=0,released=0,acquireStatus=0,releaseStatus=0;bool osLease=false;',
   'auto acquire=[&](){registered++;if(!acquireStatus){assert(!osLease);osLease=true;}return acquireStatus;};',
   'auto release=[&](){released++;if(!releaseStatus){assert(osLease);osLease=false;}return releaseStatus;};',
   'ShortcutLease s;s.configure(true,false,acquire,release);assert(s.registered&&s.available()&&osLease&&registered==1);',
   's.reconcile(true,acquire,release);assert(!osLease&&!s.registered&&s.suspended&&s.available()&&released==1);',
   's.reconcile(true,acquire,release);assert(released==1&&registered==1);',
   'Scope scope{true,true,true,false,true,1024,768};Rect rect;Held held;Event down{Kind::keyDown,0,0,0,control,false};',
   'assert(decide(down,scope,rect,held)==Decision::shortcut&&held.key);',
   'scope.menu=false;s.reconcile(held.key,acquire,release);assert(!osLease&&s.suspended);',
   'down.repeat=true;assert(decide(down,scope,rect,held)==Decision::consume);',
   'Event up{Kind::keyUp,0,0,0,0,false};assert(decide(up,scope,rect,held)==Decision::consume&&!held.key);',
   's.reconcile(held.key,acquire,release);assert(osLease&&s.registered&&!s.suspended&&registered==2);',
   's.reconcile(false,acquire,release);assert(registered==2);',
   's.reconcile(true,acquire,release);s.configure(false,true,acquire,release);s.reconcile(false,acquire,release);assert(!s.available()&&!osLease&&registered==2);',
   's.configure(true,true,acquire,release);assert(s.suspended&&!osLease&&registered==3);',
   's.dispose(release);s.reconcile(false,acquire,release);s.configure(true,false,acquire,release);assert(!s.enabled&&!osLease&&registered==3);',
   'ShortcutLease failed;acquireStatus=-9878;failed.configure(true,false,acquire,release);const int failedAttempts=registered;assert(!failed.available()&&!failed.registered&&failed.status==-9878);',
   'failed.reconcile(true,acquire,release);failed.reconcile(false,acquire,release);assert(registered==failedAttempts);',
   'acquireStatus=0;failed.configure(true,false,acquire,release);releaseStatus=-50;failed.configure(false,false,acquire,release);assert(failed.registered&&osLease&&!failed.enabled&&!failed.available()&&failed.status==-50);',
   'releaseStatus=0;failed.configure(false,false,acquire,release);assert(!failed.registered&&!osLease);',
   'failed.configure(true,false,acquire,release);failed.reconcile(true,acquire,release);acquireStatus=-9878;failed.reconcile(false,acquire,release);const int restoreAttempts=registered;',
   'assert(!failed.registered&&!failed.suspended&&!failed.available()&&failed.status==-9878);failed.reconcile(false,acquire,release);assert(registered==restoreAttempts);',
   'acquireStatus=0;failed.configure(true,true,acquire,release);scope.menu=true;down.repeat=false;assert(decide(down,scope,rect,held)==Decision::shortcut);',
   'failed.configure(false,true,acquire,release);scope.shortcutEnabled=false;scope.menu=false;assert(held.key&&!failed.available()&&!osLease);',
   'assert(decide(up,scope,rect,held)==Decision::consume&&!held.key);const int disabledAttempts=registered;failed.reconcile(false,acquire,release);assert(registered==disabledAttempts&&!osLease);',
   'failed.dispose(release);assert(!osLease);','}'
  ].join('\n'));
  const compiler=process.platform==='win32'?'g++':process.env.CXX||'c++';cp.execFileSync(compiler,['-std=c++17','-Wall','-Wextra','-Werror',source,'-o',binary],{stdio:'pipe',timeout:30000});cp.execFileSync(binary,[],{stdio:'pipe',timeout:5000});
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('compiled layout mapping and lease preserve the resolved shortcut and the original held release across layout changes',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mouse65-shortcut-layout-'));
 try{
  const header=path.join(__dirname,'mouse-native/capture-priority-policy.h').replaceAll('\\','/'),source=path.join(dir,'layout.cc'),binary=path.join(dir,process.platform==='win32'?'layout.exe':'layout');
  fs.writeFileSync(source,`#include <cassert>
#include <array>
#include "${header}"
using namespace mouse_capture_priority;
int main(){
 std::array<LayoutCharacter,128> table{};auto translate=[&](unsigned key){assert(key<128);return table[key];};
 assert(shortcutKeyForLayout(translate)==0);
 table[0]={'a',false};assert(shortcutKeyForLayout(translate)==0);
 table[0]={'q',false};table[12]={'a',false};assert(shortcutKeyForLayout(translate)==12);
 table[3]={'a',true};assert(shortcutKeyForLayout(translate)==12);
 table[9]={'a',false};assert(shortcutKeyForLayout(translate)==9);
 ShortcutLease lease;unsigned osKey=999,acquisitions=0,releases=0;bool osLease=false;int releaseStatus=0,acquireStatus=0;
 auto acquire=[&](){acquisitions++;assert(!osLease);if(!acquireStatus){osLease=true;osKey=lease.key;}return acquireStatus;};
 auto release=[&](){releases++;assert(osLease);if(!releaseStatus)osLease=false;return releaseStatus;};
 lease.rebind(12,false,acquire,release);assert(lease.key==12&&acquisitions==0);
 lease.configure(true,false,acquire,release);assert(osLease&&osKey==12&&lease.available());
 lease.rebind(9,false,acquire,release);assert(osLease&&osKey==9&&acquisitions==2&&releases==1);
 lease.rebind(9,false,acquire,release);assert(acquisitions==2&&releases==1);
 lease.reconcile(true,acquire,release);Scope scope{true,true,true,false,true,1024,768,9};Rect rect;Held held;
 Event down{Kind::keyDown,0,0,9,control,false};assert(decide(down,scope,rect,held)==Decision::shortcut&&held.keyCode==9);
 lease.rebind(12,true,acquire,release);scope.shortcutKey=lease.key;assert(lease.suspended&&lease.available()&&!osLease&&held.keyCode==9);
 assert(decide({Kind::keyUp,0,0,12},scope,rect,held)==Decision::pass&&held.key);
 assert(decide({Kind::keyDown,0,0,12,control,false},scope,rect,held)==Decision::pass&&held.keyCode==9);
 down.repeat=true;assert(decide(down,scope,rect,held)==Decision::consume);
 scope.menu=false;lease.reconcile(held.key,acquire,release);assert(!osLease);
 assert(decide({Kind::keyUp,0,0,9},scope,rect,held)==Decision::consume&&!held.key);
 lease.reconcile(false,acquire,release);assert(osLease&&osKey==12&&acquisitions==3);
 lease.reconcile(true,acquire,release);scope.menu=true;
 assert(decide({Kind::keyDown,0,0,0,control,false},scope,rect,held)==Decision::pass);
 assert(decide({Kind::keyDown,0,0,12,control,false},scope,rect,held)==Decision::shortcut&&held.keyCode==12);
 assert(decide({Kind::keyUp,0,0,12},scope,rect,held)==Decision::consume);lease.reconcile(false,acquire,release);
 releaseStatus=-50;lease.rebind(0,false,acquire,release);assert(lease.key==12&&osKey==12&&osLease&&lease.registered&&!lease.available()&&lease.status==-50);
 releaseStatus=0;acquireStatus=-9878;lease.rebind(0,false,acquire,release);assert(lease.key==0&&!osLease&&!lease.available()&&lease.status==-9878);
 const unsigned failedAttempts=acquisitions;lease.rebind(12,false,acquire,release);assert(!osLease&&acquisitions==failedAttempts);
 lease.configure(false,false,acquire,release);lease.rebind(0,false,acquire,release);assert(lease.key==0&&!lease.available()&&acquisitions==failedAttempts);
 lease.dispose(release);lease.rebind(12,false,acquire,release);assert(lease.key==0&&acquisitions==failedAttempts);
}`);
  const compiler=process.platform==='win32'?'g++':process.env.CXX||'c++';cp.execFileSync(compiler,['-std=c++17','-Wall','-Wextra','-Werror',source,'-o',binary],{stdio:'pipe',timeout:30000});cp.execFileSync(binary,[],{stdio:'pipe',timeout:5000});
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
function fixture(platform='darwin'){
 const app=new EventEmitter(),win=new EventEmitter(),events=[],handlers=new Map();let callback;
 Object.assign(win,{isDestroyed:()=>false,webContents:{getZoomFactor:()=>1.5,send:(name,value)=>{if(name==='browser:error')events.push(['status-error',value]);}}});
 const electron={ipcMain:{handle:(name,fn)=>handlers.set(name,fn)},globalShortcut:{register:()=>true,unregister:()=>{}},systemPreferences:{getMediaAccessStatus:()=> 'granted'},screen:{getCursorScreenPoint:()=>({x:50,y:50}),getDisplayNearestPoint:()=>({id:1})},dialog:{showMessageBox:async()=>{events.push('modal');return{response:0};}}};
 const activity=[],native={capturePriorityInstall:fn=>{callback=fn;events.push('install');},capturePriorityShortcut:enabled=>({shortcutRegistered:enabled,shortcutSuspended:false,shortcutAvailable:enabled,shortcutRegistrationStatus:0}),capturePriorityConfigure:(rect,shortcut)=>events.push(['configure',rect,shortcut]),capturePriorityFinish:(serial,captured)=>events.push(['finish',serial,captured]),capturePriorityState:()=>({owned:true,menuCount:1,windowNumber:42,menuBeganAt:1000,screenAlreadyAllowed:true}),capturePriorityBusy:value=>activity.push(value),capturePriorityDispose:()=>events.push('dispose')};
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
