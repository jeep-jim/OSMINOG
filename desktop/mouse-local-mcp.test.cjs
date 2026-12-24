'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createLocalTools}=require('./mouse-local-mcp.cjs');
test('local transport exposes fixed tool schemas, never lets caller supply session binding or native IDs',async()=>{
 const jobs=[];
 const grant={usable:()=>true,run:async job=>{jobs.push(job);return {text:'ok',failed:false};}};
 const a=createLocalTools({getGrant:()=>grant}),b=createLocalTools({getGrant:()=>grant});
 const list=a.list();assert.equal(list.length,7);list.length=0;assert.equal(a.list().length,7);
 assert.equal((await a.call('read_window',{window:'native-id'})).isError,true);
 assert.equal((await a.call('list_windows',{binding:'forged'})).isError,true);
 assert.equal((await a.call('search_windows',{query:'x'.repeat(101)})).isError,true);
 assert.equal((await a.call('act_on_window',{window:'w1',action:'script'})).isError,true);
 assert.equal(jobs.length,0);
 await a.call('connect_mouse',{});await a.call('list_windows',{});await b.call('connect_mouse',{});
 assert.equal(jobs[0].binding,jobs[1].binding);assert.notEqual(jobs[0].binding,jobs[2].binding);
 assert.match(jobs[0].binding,/^[A-Za-z0-9+/]{43}=$/);
});
test('connection is denied without a native grant; pairing and read approval errors are preserved',async()=>{
 let g=null;
 const a=createLocalTools({getGrant:()=>g});
 assert.equal((await a.call('list_windows')).isError,true);
 g={usable:()=>true,run:async job=>({text:job.name==='connect_mouse'?'Pair in Mouse':'Not paired',failed:job.name!=='connect_mouse'})};
 assert.equal((await a.call('connect_mouse')).isError,false);
 assert.equal((await a.call('list_windows')).isError,true);
 a.close();assert.equal((await a.call('connect_mouse')).isError,true);
});
test('revocation, replacement and parallel calls suppress stale replies',async()=>{
 let release;
 let grant={usable:()=>true,run:()=>new Promise(r=>release=r)};
 const a=createLocalTools({getGrant:()=>grant});
 const pending=a.call('read_window',{window:'w1'});
 assert.equal((await a.call('list_windows')).isError,true);
 grant={...grant};
 release({text:'not deliverable',failed:false,eligible:()=>true});
 const result=await pending;assert.equal(result.isError,true);assert.doesNotMatch(result.content[0].text,/not deliverable/);
 const next=a.call('read_window',{window:'w1'});a.close();release({text:'private',failed:false});
 assert.equal((await next).isError,true);
});
test('invalid or non-click image replies and revoked eligibility are rejected',async()=>{
 let reply={text:'private',failed:false,eligible:()=>false};
 const grant={usable:()=>true,run:async ()=>reply};
 const a=createLocalTools({getGrant:()=>grant});
 assert.equal((await a.call('read_window',{window:'w1'})).isError,true);
 reply={text:'image',failed:false,preview:{mimeType:'image/png',data:'AAAA'},eligible:()=>true};
 assert.equal((await a.call('act_on_window',{window:'w1',action:'click'})).isError,true);
 assert.equal((await a.call('list_windows')).isError,true);
});
