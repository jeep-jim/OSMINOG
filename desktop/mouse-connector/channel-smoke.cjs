'use strict';
// Real socket + exact client executable, synthetic native grant (no user data).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process');
const {createLocalChannel}=require('../mouse-local-channel.cjs');
const {publishDescriptor}=require('../mouse-local-discovery.cjs');
const {lineReader,send,REQUEST_MAX,REPLY_MAX}=require('../mouse-local-wire.cjs');
test('packaged binary claims only a fresh local grant and stops on revoke', {timeout:25000},async t=>{
 const home=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'mouse-sdk-test-')));t.after(()=>fs.rm(home,{recursive:true,force:true}));
 let paired=false,grants=0,actions=0;
 const channel=await createLocalChannel({createGrant:({signal})=>{grants++;return {usable:()=>!signal.aborted, stop(){}, async run(job){
  if(job.name==='connect_mouse')return {text:'fixture code',failed:false};
  if(!paired)return {text:'pair first',failed:true};
  if(job.name==='act_on_window')actions++;
  return {text:'fixture content',failed:false};
 }};}});t.after(()=>channel.close());
 await publishDescriptor(channel.descriptorPath,{home});
 const exe=process.env.MOUSE_CONNECTOR_EXECUTABLE;assert.ok(exe,'set path to exact executable');
 const p=spawn(exe,['--auto'],{env:{...process.env,HOME:home},stdio:['pipe','pipe','inherit']});t.after(()=>{p.kill();});
 let i=0,queue=[],waiters=[];const fail=()=>{for(const w of waiters.splice(0))w(undefined);};
 lineReader(p.stdout,REPLY_MAX,v=>{if(waiters.length)waiters.shift()(v);else queue.push(v);},fail);p.on('error',fail);p.on('exit',fail);
 const request=async(method,params)=>{assert.equal(send(p.stdin,{jsonrpc:'2.0',id:++i,method,params},REQUEST_MAX),true);
 const res=queue.length?queue.shift():await new Promise(r=>waiters.push(r));assert.ok(res,'client exited');assert.equal(res.id,i);return res.result;};
 await request('initialize',{protocolVersion:'2025-11-25'});send(p.stdin,{jsonrpc:'2.0',method:'notifications/initialized'},REQUEST_MAX);
 assert.deepEqual((await request('tools/list',{})).tools.map(t=>t.name),['connect_mouse','visual_context','list_windows','read_window','search_windows','window_controls','act_on_window']);assert.equal(grants,0);
 assert.equal((await request('tools/call',{name:'list_windows'})).isError,true);assert.equal(grants,0);
 assert.equal((await request('tools/call',{name:'connect_mouse'})).isError,false);assert.equal(grants,1);
 assert.equal((await request('tools/call',{name:'list_windows'})).isError,true);paired=true;
 assert.equal((await request('tools/call',{name:'list_windows'})).isError,false);
 assert.equal((await request('tools/call',{name:'act_on_window',arguments:{window:'w1',action:'click',target:'x'}})).isError,false);assert.equal(actions,1);
 await channel.close();assert.equal((await request('tools/call',{name:'act_on_window',arguments:{window:'w1',action:'click',target:'x'}})).isError,true);assert.equal(actions,1);
});
