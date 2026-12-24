'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{PassThrough}=require('node:stream');
const {serve}=require('./mouse-local-stdio.cjs');
const {lineReader,send,REQUEST_MAX,REPLY_MAX}=require('./mouse-local-wire.cjs');
function harness(connect){
 const input=new PassThrough(),output=new PassThrough(),responses=[],waiters=[];
 lineReader(output,REPLY_MAX,v=>{responses.push(v);waiters.shift()?.();},()=>{throw Error('malformed reply');});
 const bridge=serve({input,output,descriptor:'/selected/test/connect.json',connect});
 const sendMsg=m=>send(input,{jsonrpc:'2.0',...m},REQUEST_MAX);
 const sendReq=async(id,method,params)=>{sendMsg({id,method,params});if(!responses.length)await new Promise(r=>waiters.push(r));return responses.shift();};
 return {bridge,sendMsg,sendReq};
}
test('stdio advertises tools without opening native channel; explicit pairing required',async()=>{
 let opens=0,closes=0,calls=[];
 const h=harness(async descriptor=>{opens++;assert.equal(descriptor,'/selected/test/connect.json');return {close(){closes++;},async call(name,args){calls.push({name,args});return {isError:false,content:[{type:'text',text:'ok'}]};}};});
 try{
  assert.equal((await h.sendReq(1,'tools/list')).error.code,-32000);
  const init=await h.sendReq(2,'initialize',{protocolVersion:'2025-11-25'});
  assert.equal(init.result.protocolVersion,'2025-11-25');h.sendMsg({method:'notifications/initialized'});
  assert.equal((await h.sendReq(3,'tools/list')).result.tools.length,7);assert.equal(opens,0);
  assert.equal((await h.sendReq(4,'tools/call',{name:'list_windows'})).result.isError,true);assert.equal(opens,0);
  assert.equal((await h.sendReq(5,'tools/call',{name:'connect_mouse'})).result.isError,false);
  assert.equal((await h.sendReq(6,'tools/call',{name:'list_windows'})).result.isError,false);
  assert.equal(opens,1);assert.deepEqual(calls.map(x=>x.name),['connect_mouse','list_windows']);
 }finally{h.bridge.close();}
 assert.equal(closes,1);
});
test('stdio does not attempt reconnection after a failed pairing',async()=>{
 let attempts=0;const h=harness(async()=>{attempts++;throw Error('secret path should not leave process');});
 try{
  await h.sendReq(1,'initialize',{protocolVersion:'2025-06-18'});h.sendMsg({method:'notifications/initialized'});
  for(const id of [2,3]){
   const r=await h.sendReq(id,'tools/call',{name:'connect_mouse'});
   assert.equal(r.result.isError,true);assert.doesNotMatch(JSON.stringify(r),/secret path/);
  }
 }finally{h.bridge.close();}
 assert.equal(attempts,1);
});
