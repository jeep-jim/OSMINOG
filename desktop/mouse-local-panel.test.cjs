'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {panel}=require('./mouse-local-panel.cjs');
test('native setup keeps descriptor out of IPC and stops on room change or revoke',async()=>{
 const browser={mouseDesktops:{bank:{active:1}}};let opts,closed=false,called=0;
 const p=panel({resources:'/test',browser,valid:()=>true,dialog:{showMessageBox:async()=>({response:2})},
  open:async options=>{called++;opts=options;return {state:()=>({phase:'waiting'}),descriptorPath:'/private/connection',close:async()=>{closed=true}}}});
 assert.equal((await p.request('start',{name:'unknown'})).phase,'error');
 assert.deepEqual(await p.request('start',{name:'Claude'}),{name:'Claude',phase:'waiting'});
 assert.equal(opts.options.webTools,true);assert.equal(opts.ownerValid(),true);
 await p.request('start',{name:'Qwen'});assert.equal(called,1);
 browser.mouseDesktops.bank.active=2;assert.equal(opts.ownerValid(),false);
 p.stop();assert.ok(opts.signal.aborted&&closed);
});
test('capture samples again after one second, retries OCR, rejects stale room and stops',async()=>{
 const {observeFrames}=require('./mouse-home-session.cjs');
 const browser={mouseDesktops:{bank:{active:1}}},ctrl=new AbortController();
 let count=0,reads=0,allowed=true;
 const observer=observeFrames({browser,signal:ctrl.signal,valid:()=>true,notify(){},
 rows:()=>allowed?[{id:'a',roomId:1,placed:true}]:[],grab:async()=>({ids:['a'],eligible:()=>true,png:Buffer.from(String(++count))}),
 ocr:async png=>{if(!reads++)throw Error();return [[String(png),0,0,1,1]]}});
 try{
  await new Promise(r=>setImmediate(r));assert.ok(observer.latest('a').ocrFailed);
  await new Promise(r=>setTimeout(r,1100));const frame=observer.latest('a');
  assert.equal(frame.words[0][0],'2');assert.ok(frame.current());
  browser.mouseDesktops.bank.active=2;assert.equal(frame.current(),false);
  browser.mouseDesktops.bank.active=1;allowed=false;assert.equal(observer.latest('a'),null);
 }finally{ctrl.abort();}
 assert.equal(observer.latest('a'),null);
});
