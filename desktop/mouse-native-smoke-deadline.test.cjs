'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {setTimeout:delay}=require('node:timers/promises');
const {withDeadline,waitFor}=require('./mouse-668-gesture-smoke.cjs');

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
