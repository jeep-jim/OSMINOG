'use strict';
// Offline verification. Pass the desktop folder from 690ff57ef4b47a05ed3c76c3056095171d21b0b2.
// The fixture below matches mouse-home-access.test.cjs. No live OAuth or real model call.
const {test}=require('node:test');
const source = require('node:path').resolve(process.argv[2]);
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {install}=require(source+'/mouse-home-access.cjs');
const {DesktopBank}=require(source+'/mouse-desktops.cjs');

function fixture(){
  const bank=new DesktopBank(null,{},'darwin'),session={};
  const browser={privateMode:false,project:'main',tabs:new Map(),session,mouseDesktops:{bank,previews:{}}};
  function add(id,url,chat=false){
    const wc=Object.assign(new EventEmitter(),{session,getURL:()=>url,getTitle:()=>id,isDestroyed:()=>false,
      isLoadingMainFrame:()=>false,mainFrame:{processId:1,routingId:14},
      executeJavaScriptInIsolatedWorld:async()=>({text:'Allowed content '+id,truncated:false})});
    const tab={id,project:'main',siteColorDocument:url,view:{webContents:wc},lane:chat?'side':'main'};
    bank.members[id]=bank.active;browser.tabs.set(id,tab);
    return wc;
  }
  bank.current().layout={aiId:'ai',aiOpen:true,slots:{p1:'first',p2:'second'}};
  const chat=add('ai','https://chatgpt.com/g/g-p-1234/c/test-conversation',true);
  const page=add('first','https://example.org/first');
  add('second','https://example.com/second');
  return {browser,bank,chat,page};
}
const opts={aiId:'ai',scope:'selected',ids:['first']};
function homeSettings(t,{data={},get,set,configured=true,createProvider,accounts}={}){
 const f=fixture(),events=[],writes=[],powerMonitor=new EventEmitter();
 const win=Object.assign(new EventEmitter(),{isDestroyed:()=>false,
  webContents:Object.assign(new EventEmitter(),{isDestroyed:()=>false,send:(_,state)=>events.push(state)})});
 const store={get:get|| (async keys=>Object.fromEntries(keys.map(k=>[k,data[k]]))),
  set:async patch=>{writes.push(patch);await set?.(patch);Object.assign(data,patch);}};
 let handle;
 const electron={powerMonitor,ipcMain:{handle:(_,fn)=>{handle=fn;},removeHandler(){}}};
 const service=install({electron,win,browser:f.browser,store,webAvailable:true,apiAvailable:true,createProvider,accounts,
  trusted:e=>assert.equal(e,win),available:()=>!f.busy,
  transport:configured?async(_,signal,access)=>{f.access=access;f.signal=signal;await new Promise(r=>signal.addEventListener('abort',r));}:undefined});
 t.after(()=>service.dispose());
 return Object.assign(f,{events,writes,powerMonitor,service,call:(action,args)=>handle(win,action,args),
  toggle:enabled=>handle(win,'set-enabled',{enabled}),untrusted:()=>handle({},'set-enabled',{enabled:false})});
}

test('100 local Mouse clients in parallel, one chosen tab each', async t=>{
 const users=Array.from({length:100},(_,i)=>String(i).padStart(3,'0'));
 const hits=new Map(), unexpected=[];
 const original=global.fetch;
 t.after(()=>{global.fetch=original;});
 const reply=item=>new Response('data: '+JSON.stringify({
  type:'response.completed',response:{status:'completed',output:[item]}
 })+'\n\n',{headers:{'Content-Type':'text/event-stream'}});
 global.fetch=async (url,init)=>{
  const authorization=init.headers.Authorization;
  const id=authorization.match(/^Bearer test-client-(\d{3})$/)?.[1];
  assert.ok(users.includes(id));
  assert.equal(init.credentials,'omit');assert.equal(init.redirect,'error');
  const count=hits.get(id)||0;hits.set(id,count+1);
  if(!count){
   assert.equal(url,'https://api.openai.com/v1/models');
   return Response.json({models:[{slug:'model-'+id,visibility:'list'}]});
  }
  if(url!=='https://api.openai.com/v1/responses'){unexpected.push(url);throw Error('Unexpected endpoint');}
  await new Promise(r=>setImmediate(r));
  const b=JSON.parse(init.body);
  assert.equal(b.stream,true);assert.equal(b.store,false);
  assert.equal(b.model,'model-'+id);
  assert.doesNotMatch(init.body,/example\.com|test-client-/);
  assert.deepEqual([...new Set(init.body.match(/private-window-\d{3}/g)||[])],count===1?[]:['private-window-'+id]);
  if(count===1)return reply({type:'function_call',namespace:'mouse',name:'list_windows',arguments:'{}',call_id:'list'});
  if(count===2)return reply({type:'function_call',namespace:'mouse',name:'read_window',arguments:'{"window":"w1"}',call_id:'read'});
  assert.equal(count,3);assert.ok(b.input.at(-1).output.includes('page-content-'+id));
  return reply({type:'message',role:'assistant',content:[{type:'output_text',text:'result-'+id}]});
 };
 const clients=await Promise.all(users.map(async id=>{
  const info={id,label:'Test '+id,signedIn:true,connected:true};
  const accounts={list:async()=>[info],cancel(){},token:async account=>{
   assert.equal(account,id);return 'test-client-'+id;
  }};
  const f=homeSettings(t,{accounts,configured:Number(id)%2===0});
  await f.call('available');
  f.page.getTitle=()=> 'private-window-'+id;
  f.page.executeJavaScriptInIsolatedWorld=async()=>({text:'page-content-'+id,truncated:false});
  f.browser.session.fetch=()=>{unexpected.push('web relay');throw Error('relay');};
  const user={aiId:'ai',id};
  assert.deepEqual((await f.call('plan-accounts',user)).accounts,[info]);
  const {models}=await f.call('plan-models',user);
  assert.equal(models[0].id,'model-'+id);
  const input={...opts,provider:'chatgpt',account:id,model:models[0].id};
  assert.equal(f.call('enableAPI',{...input,account:'different'}).phase,'error');
  assert.equal(f.call('enableAPI',input).phase,'connected');
  return {f,id};
 }));
 await new Promise(r=>setTimeout(r,6200));
 assert.equal(hits.size,100);assert.ok([...hits.values()].every(n=>n===1));
 await Promise.all(clients.map(async({f,id})=>{
  const result=await f.call('askAPI',{aiId:'ai',text:'Read the selected window'});
  assert.deepEqual(result,{answer:'result-'+id});assert.equal(f.access,undefined);
  f.powerMonitor.emit('lock-screen');
  assert.equal(f.call('state').phase,'off');
  assert.equal((await f.call('askAPI',{aiId:'ai',text:'Read again'})).answer,undefined);
  assert.equal(hits.get(id),4);
  assert.doesNotMatch(JSON.stringify(f.events),/test-client-/);
 }));
 assert.deepEqual(unexpected,[]);
 console.log(JSON.stringify({profiles:clients.length,mockRequests:[...hits.values()].reduce((a,b)=>a+b),
  idleMs:6200,extraDuringIdle:0,unexpectedEndpoints:unexpected.length,afterLock:0}));
});
