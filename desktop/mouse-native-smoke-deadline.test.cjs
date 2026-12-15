'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {EventEmitter}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');
const {withDeadline,waitFor}=require('./mouse-668-gesture-smoke.cjs');
const {traceNativeClose}=require('./mouse-home-native-smoke.cjs');

test('an unresolved native renderer check fails at the host deadline with its phase',{timeout:1000},async()=>{
 let calls=0;
 await assert.rejects(waitFor(()=>{calls++;return new Promise(()=>{});},'mascot-painted',20),error=>{
  assert.equal(error.code,'MOUSE_NATIVE_PROOF_TIMEOUT');assert.equal(error.phase,'mascot-painted');return true;
 });
 assert.equal(calls,1);
});

test('a late renderer reply cannot restart polling after the deadline',{timeout:1000},async()=>{
 let release,calls=0;
 const reply=new Promise(resolve=>{release=resolve;});
 await assert.rejects(waitFor(()=>{calls++;return reply;},'mascot-painted',20),{code:'MOUSE_NATIVE_PROOF_TIMEOUT'});
 release(false);await delay(35);
 assert.equal(calls,1);
});

test('pending cleanup and renderer diagnostic work are both bounded without a renderer response',{timeout:1000},async()=>{
 for(const phase of ['home-cleanup-flush','renderer-diagnostic']){
  await assert.rejects(withDeadline(()=>new Promise(()=>{}),phase,15),error=>error.code==='MOUSE_NATIVE_PROOF_TIMEOUT'&&error.phase===phase);
 }
});

test('the actual AI cleanup phase cannot fold the panel after its state read times out',{timeout:1000},async()=>{
 const source=fs.readFileSync(require.resolve('./mouse-home-native-smoke.cjs'),'utf8');
 const phase=source.split('\n').find(line=>line.includes("await stage('home-cleanup-ai-panel'"));assert.ok(phase);
 let release;const pending=new Promise(resolve=>{release=resolve;}),calls=[];
 const operation=vm.runInNewContext('(async()=>{'+phase+'})()',{
  wasOpen:false,stage:(label,work)=>withDeadline(work,label,20),
  js:expression=>{calls.push(expression);return calls.length===1?pending:Promise.resolve(true);}
 });
 await assert.rejects(operation,{code:'MOUSE_NATIVE_PROOF_TIMEOUT'});
 release(true);await delay(35);
 assert.deepEqual(calls,['MouseTest.model.aiOpen']);
});

test('native waits retain successful values and original assertion failures',{timeout:1000},async()=>{
 const layer={visible:true};let calls=0;
 assert.equal(await waitFor(()=>++calls===1?false:layer,'mascot-visible',200),layer);
 const failure=new assert.AssertionError({message:'native assertion',actual:false,expected:true});
 await assert.rejects(withDeadline(()=>{throw failure;},'native-assertion',200),error=>error===failure);
});

function closeTraceFixture(){
 const calls=[],result=Promise.resolve({native:true}),failure={value:null};
 const native=function(...args){calls.push({receiver:this,args});if(failure.value)throw failure.value;return result;};
 const wc=new EventEmitter();Object.defineProperty(wc,'close',{value:native,writable:true,configurable:true});
 const view={webContents:wc},clipView=Object.create({removeChildView:native});
 const page={view,clipView},win={contentView:Object.create({removeChildView:native})},browser=Object.create({destroy:native});
 browser.tabs=new Map([['owned',page]]);
 return {browser,win,page,wc,native,calls,result,failure};
}

test('native close tracing preserves receivers, arguments, promises and once-listener order',async()=>{
 const f=closeTraceFixture(),marks=[],lifecycle=[],descriptor=Object.getOwnPropertyDescriptor(f.wc,'close');
 const persistent=()=>lifecycle.push('persistent');
 f.wc.once('destroyed',()=>lifecycle.push('once'));f.wc.on('destroyed',persistent);
 const restore=traceNativeClose({...f,ordinal:1,mark:value=>{marks.push(value);if(value.phase==='close-destroyed-event')lifecycle.push(value.event);}});
 const receiver={},argument={waitForBeforeUnload:false};
 assert.equal(f.browser.destroy.call(receiver,f.page,argument),f.result);
 assert.equal(f.win.contentView.removeChildView(f.page.clipView,argument),f.result);
 assert.equal(f.page.clipView.removeChildView(f.page.view,argument),f.result);
 assert.equal(f.wc.close(argument),f.result);
 assert.equal(f.calls[0].receiver,receiver);assert.equal(f.calls[0].args[0],f.page);assert.equal(f.calls[0].args[1],argument);
 assert.equal(f.calls[1].receiver,f.win.contentView);assert.equal(f.calls[1].args[0],f.page.clipView);
 assert.equal(f.calls[2].receiver,f.page.clipView);assert.equal(f.calls[2].args[0],f.page.view);
 assert.equal(f.calls[3].receiver,f.wc);assert.equal(f.calls[3].args[0],argument);
 const count=marks.length;
 f.browser.destroy({unrelated:true});f.win.contentView.removeChildView({unrelated:true});f.page.clipView.removeChildView({unrelated:true});
 assert.equal(marks.length,count,'Unrelated close or view actions must not enter the selected trace');
 f.wc.emit('destroyed');f.wc.emit('destroyed');
 assert.deepEqual(lifecycle,['enter','once','persistent','exit','enter','persistent','exit']);
 restore();restore();
 assert.equal(Object.hasOwn(f.browser,'destroy'),false);assert.equal(Object.hasOwn(f.win.contentView,'removeChildView'),false);
 assert.equal(Object.hasOwn(f.page.clipView,'removeChildView'),false);
 assert.deepEqual(Object.getOwnPropertyDescriptor(f.wc,'close'),descriptor);assert.deepEqual(f.wc.listeners('destroyed'),[persistent]);
 assert.ok(marks.every(value=>Object.keys(value).sort().join(',')==='event,ordinal,phase'&&value.ordinal===1));
 const quiet=traceNativeClose({...f,ordinal:1,mark:()=>{throw Error('diagnostic sink unavailable');}});
 assert.equal(f.wc.close(argument),f.result);quiet();
});

test('the actual owned-tab cleanup restores wrappers and rethrows the original close failure',async()=>{
 const f=closeTraceFixture(),failure=Error('native close failed');f.failure.value=failure;
 f.browser.command=()=>f.browser.destroy(f.page);
 const source=fs.readFileSync(require.resolve('./mouse-home-native-smoke.cjs'),'utf8');
 const start=source.indexOf('  for(const id of owned)if(browser.tabs.has(id)){'),end=source.indexOf('  if(customProtocol)',start);
 assert.ok(start>=0&&end>start);
 const operation=vm.runInNewContext('(async()=>{let index=0;'+source.slice(start,end)+'})()',{
  owned:new Set(['owned']),browser:f.browser,win:f.win,traceNativeClose,stage:(_label,work)=>work(),console:{log:()=>{}}
 });
 await assert.rejects(operation,error=>error===failure);
 assert.equal(f.browser.destroy,f.native);assert.equal(Object.hasOwn(f.browser,'destroy'),false);
 assert.equal(Object.hasOwn(f.win.contentView,'removeChildView'),false);assert.equal(Object.hasOwn(f.page.clipView,'removeChildView'),false);
 assert.equal(f.wc.close,f.native);assert.equal(f.wc.listenerCount('destroyed'),0);
});

test('partial trace installation restores earlier wrappers before propagating failure',()=>{
 const f=closeTraceFixture();Object.defineProperty(f.wc,'close',{writable:false,configurable:false});
 assert.throws(()=>traceNativeClose({...f,ordinal:1,mark:()=>{}}),TypeError);
 assert.equal(Object.hasOwn(f.browser,'destroy'),false);assert.equal(Object.hasOwn(f.win.contentView,'removeChildView'),false);
 assert.equal(Object.hasOwn(f.page.clipView,'removeChildView'),false);assert.equal(f.wc.close,f.native);
 assert.equal(f.wc.listenerCount('destroyed'),0);
});
