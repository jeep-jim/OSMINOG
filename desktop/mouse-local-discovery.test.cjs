'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {publishDescriptor,discoverDescriptor}=require('./mouse-local-discovery.cjs');
const {serve}=require('./mouse-local-stdio.cjs');
const {PassThrough}=require('node:stream');
const {lineReader,send,REQUEST_MAX,REPLY_MAX}=require('./mouse-local-wire.cjs');
test('stable setup is owner-only, replaces pointer, holds no token, rejects symlinks and loose permissions',async t=>{
 const home=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'mouse-discovery-')));t.after(()=>fs.rm(home,{recursive:true,force:true}));
 const first=path.join(home,'one','connect.json'),second=path.join(home,'two','connect.json');
 await assert.rejects(discoverDescriptor({home}));
 await publishDescriptor(first,{home});assert.equal(await discoverDescriptor({home}),first);
 await publishDescriptor(second,{home});assert.equal(await discoverDescriptor({home}),second);
 const dir=path.join(home,'Library','Application Support','Mouse Connector'),file=path.join(dir,'active.json');
 assert.equal((await fs.lstat(dir)).mode&0o777,0o700);assert.equal((await fs.lstat(file)).mode&0o777,0o600);
 assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')),{version:1,descriptor:second});
 await fs.chmod(file,0o644);await assert.rejects(discoverDescriptor({home}));
 await fs.unlink(file);await fs.symlink(second,file);await assert.rejects(discoverDescriptor({home}));
 await publishDescriptor(first,{home});assert.equal(await discoverDescriptor({home}),first);
 await fs.chmod(dir,0o755);await assert.rejects(publishDescriptor(second,{home}));
});
test('fixed config only discovers on explicit pairing; a fresh user grant can replace a closed connection, never repeats old action',async()=>{
 const input=new PassThrough(),output=new PassThrough();let discover=0,opened=[],closed=false,descriptor='/first/connect.json',id=0,responses=[],waiters=[];
 lineReader(output,REPLY_MAX,v=>{responses.push(v);waiters.shift()?.();},()=>{throw Error('invalid response');});
 const bridge=serve({input,output,discover:async()=>{discover++;return descriptor;},connect:async p=>{opened.push(p);closed=false;return {isClosed:()=>closed,close(){closed=true;},async call(name){return {isError:false,content:[{type:'text',text:name}]};}};}});
 const req=async(method,params)=>{send(input,{jsonrpc:'2.0',id:++id,method,params},REQUEST_MAX);if(!responses.length)await new Promise(r=>waiters.push(r));return responses.shift();};
 try{
  await req('initialize',{protocolVersion:'2025-11-25'});send(input,{jsonrpc:'2.0',method:'notifications/initialized'},REQUEST_MAX);
  await req('tools/list',{});assert.equal(discover,0);
  assert.equal((await req('tools/call',{name:'list_windows'})).result.isError,true);assert.equal(discover,0);
  assert.equal((await req('tools/call',{name:'connect_mouse'})).result.isError,false);assert.equal(discover,1);
  closed=true;assert.equal((await req('tools/call',{name:'act_on_window'})).result.isError,true);
  assert.equal((await req('tools/call',{name:'connect_mouse'})).result.isError,true);assert.equal(opened.length,1);
  descriptor='/second/connect.json';assert.equal((await req('tools/call',{name:'connect_mouse'})).result.isError,false);assert.deepEqual(opened,['/first/connect.json','/second/connect.json']);
 }finally{bridge.close();}
});
