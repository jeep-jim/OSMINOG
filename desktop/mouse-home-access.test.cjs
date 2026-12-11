'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {install}=require('./mouse-home-access.cjs');
const {grant}=require('./mouse-home-mcp.cjs');
const {DesktopBank}=require('./mouse-desktops.cjs');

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
const a=Buffer.alloc(32,4).toString('base64'),b=Buffer.alloc(32,5).toString('base64');
const opts={aiId:'ai',scope:'selected',ids:['first']};
test('a log-in alone gives no access, binding and grants expire independently',async()=>{
 const {browser}=fixture();
 let now=5;
 const access=grant({browser,options:opts,valid:()=>true,emit:()=>{},now:()=>now});
 const call=(name,binding=a,args={})=>access.run({name,binding,args});
 assert.equal((await call('list_windows')).failed,true);
 assert.equal((await call('connect_mouse','')).failed,true);
 const pair=await call('connect_mouse');
 const code=pair.text.match(/\d{6}/)[0];
 assert.equal((await call('connect_mouse',b)).failed,true);
 assert.equal((await call('list_windows')).failed,true);
 assert.equal(access.confirm('bad'),false);
 assert.equal(access.confirm(code),true);
 assert.equal((await call('list_windows',b)).failed,true);
 assert.equal((await call('read_window',a,{window:'second'})).failed,true);
 const result=await call('search_windows',a,{query:'content'});
 assert.equal(result.eligible(),true);
 assert.match(result.text,/Allowed content first/);
 assert.doesNotMatch(result.text,/second/);
 now+=1800000;
 assert.equal(result.eligible(),false);
 assert.equal((await call('list_windows')).failed,true);
});
test('untrusted web callers cannot enable access and changing chat, locking or closing aborts an in-flight operation',async()=>{
 for(const action of ['lock','switch','off','profile','hide']){
  const {browser,chat,page,bank}=fixture();
  const win=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:Object.assign(new EventEmitter(),{isDestroyed:()=>false,send(){}})});
  let handle,active,aborted=false,finish;
  const powerMonitor=new EventEmitter(),electron={powerMonitor,ipcMain:{handle:(_,fn)=>{handle=fn;},removeHandler:()=>{}}};
  const service=install({electron,win,browser,trusted:e=>assert.equal(e,win),available:()=>true,
    transport:async(_session,signal,access)=>{active=access;await new Promise(r=>signal.addEventListener('abort',()=>{aborted=true;r();}));}});
  assert.throws(()=>handle({},'enable',opts));
  assert.equal(handle(win,'state',{}).phase,'off');
  assert.equal(active,undefined);
  assert.equal(handle(win,'enable',opts).phase,'waiting');
  const code=(await active.run({name:'connect_mouse',binding:a})).text.match(/\d{6}/)[0];
  assert.equal(handle(win,'confirm',{aiId:'ai',code}).phase,'connected');
  page.executeJavaScriptInIsolatedWorld=()=>new Promise(r=>{finish=r;});
  const job=active.run({name:'read_window',binding:a,args:{window:'w1'}});
  assert.equal(handle(win,'state',{}).phase,'reading');
  if(action==='lock')powerMonitor.emit('lock-screen');
  if(action==='switch')chat.emit('did-start-navigation',{},'https://chatgpt.com/c/other',true,true);
  if(action==='off')handle(win,'disable',opts);
  if(action==='profile')service.cancel();
  if(action==='hide')bank.current().layout.aiOpen=false;
  finish({text:'Never deliver this response',truncated:false});
  const result=await job;
  assert.equal(result.failed,true);
  assert.doesNotMatch(result.text,/Never deliver/);
  assert.equal(handle(win,'state',{}).phase,'off');
  assert.equal(aborted,true);
  service.dispose();
 }
});

test('public update has no default connector, ignores arbitrary sites and never opens a transport on install',async()=>{
 const {browser,chat,page}=fixture();
 const win=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:Object.assign(new EventEmitter(),{isDestroyed:()=>false,send(){}})});
 const fake='https://untrusted.chatgpt.site';
 let writes=0,calls=0,handle;
 browser.session.fetch=()=>{calls++;throw Error('Unexpected network access');};
 const service=install({electron:{powerMonitor:new EventEmitter(),ipcMain:{handle:(_,fn)=>{handle=fn;},removeHandler:()=>{}}},
  win,browser,trusted:e=>assert.equal(e,win),available:()=>true,store:{get:async key=>({[key]:fake}),set:async()=>{writes++;}}});
 try{
  for(const wc of [chat,page]){
   wc.getURL=()=>fake;wc.emit('did-navigate',{},fake,200);
  }
  assert.deepEqual(await handle(win,'available'),{configured:false});
  for(const action of ['state','setup','enable'])assert.deepEqual(await handle(win,action,opts),{phase:'off'});
  assert.equal(writes,0);assert.equal(calls,0);
 }finally{service.dispose();}
});
