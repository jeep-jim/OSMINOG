'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFunctionBridge,listFunctions}=require('./mouse-local-functions.cjs');
const call=(name,args={},format='object')=>({type:'function',function:{name,arguments:format==='json-string'?JSON.stringify(args):args}});
const fixture=()=>{
 let opens=0,closes=0,jobs=[];
 const cancel=new AbortController(),bridge=createFunctionBridge({descriptor:'/test/connect.json',signal:cancel.signal,connect:async descriptor=>{
  opens++;assert.equal(descriptor,'/test/connect.json');return {close(){closes++;},async call(name,args){jobs.push({name,args});return {isError:false,content:[{type:'text',text:'fixture reply'}]};}};
 }});
 return {bridge,cancel,jobs,get opens(){return opens;},get closes(){return closes;}};
};
test('same six schemas for MCP, Ollama object and compatible function JSON',async()=>{
 const a=fixture(),b=fixture();
 assert.equal(listFunctions().length,6);a.bridge.list()[0].function.name='fake';assert.equal(a.bridge.list()[0].function.name,'connect_mouse');
 for(const [f,format] of [[a,'object'],[b,'json-string']]){
  assert.equal(f.opens,0);
  assert.equal((await f.bridge.invoke(call('list_windows',{},format),format)).isError,true);
  assert.equal(f.opens,0);
  assert.equal((await f.bridge.invoke(call('connect_mouse',{},format),format)).isError,false);
  assert.equal((await f.bridge.invoke(call('read_window',{window:'w1'},format),format)).isError,false);
  assert.equal(f.opens,1);f.bridge.close();
 }
 assert.deepEqual(a.jobs,b.jobs);
});
test('prose, unknown tools, shell scripts, forged args, hidden binding and malformed formats have no effect',async()=>{
 const f=fixture();
 for(const message of ['connect_mouse()',call('exec',{command:'whoami'}),call('connect_mouse',{binding:'x'}),
  call('act_on_window',{window:'w1',action:'script'}),call('read_window',{window:'native-id'}),call('connect_mouse',[]),
  {function:{name:'connect_mouse',arguments:'{}'}},JSON.stringify(call('connect_mouse'))]){
  assert.equal((await f.bridge.invoke(message,'object')).isError,true);
 }
 assert.equal(f.opens,0);assert.equal(f.jobs.length,0);f.bridge.close();
});
test('abort closes local session and discards a late response',async()=>{
 let resolve,closes=0;const cancel=new AbortController();
 const f=createFunctionBridge({descriptor:'/test/connect.json',signal:cancel.signal,connect:async()=>({
  call:()=>new Promise(r=>resolve=r),close(){closes++;}
 })});
 const pending=f.invoke(call('connect_mouse'),'object');
 while(!resolve)await new Promise(r=>setImmediate(r));
 cancel.abort();resolve({isError:false,content:[{type:'text',text:'old data'}]});
 const r=await pending;assert.equal(r.isError,true);assert.doesNotMatch(JSON.stringify(r),/old data/);assert.equal(closes,1);
});
