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

test('Mac live grant keeps eleven windows visible across Telegram and VK SPA changes, with a fresh handle per document',async()=>{
 const {browser,bank,page}=fixture();
 const first=browser.tabs.get('first');
 const move=(tab,url)=>{
   tab.view.webContents.getURL=()=>url;
   tab.siteColorDocument=url;
   tab.navigationEpoch=(tab.navigationEpoch||0)+1;
 };
 move(first,'https://web.telegram.org/k/#alice');
 let now=1,reads=0,signals=0;
 const access=grant({browser,live:true,options:{aiId:'ai',scope:'room'},valid:()=>true,emit:()=>signals++,now:()=>now});
 const call=(name,args={})=>access.run({name,args,binding:a});
 const pair=await call('connect_mouse');
 assert.equal(access.confirm(pair.text.match(/\d{6}/)[0]),true);
 const original=await call('list_windows');
 assert.match(original.text,/w1 .*web.telegram.org/);
 for(let n=3;n<=11;n++){
  const id='added'+n;
  const tab={...first,id,view:{webContents:{...page,getTitle:()=>id}}};
  bank.members[id]=bank.active;
  bank.current().layout.slots['p'+n]=id;
  browser.tabs.set(id,tab);
  move(tab,n===11?'https://vk.ru/audio':'https://chat.deepseek.com/a/chat/s/'+n);
 }
 page.executeJavaScriptInIsolatedWorld=async()=>{reads++;return {text:'Fixture A',truncated:false};};
 now+=3600000;
 assert.equal(access.usable(),true);
 const before=signals;
 access.refresh();
 assert.equal(signals,before+1);
 assert.deepEqual(access.status(),{phase:'connected',count:11,total:11});
 assert.equal(reads,0);
 const old=await call('read_window',{window:'w1'});
 assert.equal(old.eligible(),true);
 move(first,'https://web.telegram.org/k/#bob');
 assert.equal(old.eligible(),false);
 assert.equal(original.eligible(),false);
 assert.equal((await call('read_window',{window:'w1'})).failed,true);
 assert.equal(reads,1);
 const recent=await call('list_windows');
 assert.equal(recent.text.split('\n').length,11);
 assert.match(recent.text,/chat.deepseek.com/);
 assert.match(recent.text,/vk.ru/);
 const newID=recent.text.split('\n').find(l=>l.includes('web.telegram.org')).split(' ')[0];
 assert.notEqual(newID,'w1');
 page.executeJavaScriptInIsolatedWorld=async()=>({text:'Fixture B',truncated:false});
 assert.match((await call('read_window',{window:newID})).text,/Fixture B/);
 assert.equal((await call('act_on_window',{window:newID,action:'reload'})).failed,true);
 assert.equal((await call('window_controls',{window:newID})).failed,true);
 page.isLoadingMainFrame=()=>true;access.refresh();
 assert.equal(access.status().count,10);
 page.isLoadingMainFrame=()=>false;access.refresh();
 assert.equal(access.status().count,11);
 move(first,'https://auth.example.com/login');access.refresh();
 assert.equal(access.status().count,10);
 move(first,'https://web.telegram.org/k/#third');access.refresh();
 assert.equal(access.status().count,11);
 access.stop();
 assert.equal(recent.eligible(),false);
 assert.equal((await call('list_windows')).failed,true);
});

test('the Mac approval is single-use, opt-in and lost on navigation, cancellation or lock',async()=>{
 for(const scenario of ['allow','cancel','navigate','lock','expire']){
  const {browser,page}=fixture();
  const prompts=[],powerMonitor=new EventEmitter();
  let handle,active,requests=0;
  const win=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:Object.assign(new EventEmitter(),{isDestroyed:()=>false,send(){}})});
  const electron={powerMonitor,ipcMain:{handle:(_,fn)=>{handle=fn;},removeHandler(){}},dialog:{
   async showMessageBox(parent,options){
    prompts.push(options);
    assert.equal(parent,win);assert.equal(options.defaultId,0);assert.equal(options.cancelId,0);
    if(scenario==='navigate'){
     const next='https://example.org/second-chat';
     page.getURL=()=>next;browser.tabs.get('first').siteColorDocument=next;
    }
    if(scenario==='lock')powerMonitor.emit('lock-screen');
    if(scenario==='expire')timeout.abort();
    return {response:scenario==='cancel'?0:1};
   }
  }};
  page.executeJavaScriptInIsolatedWorld=async(_world,[{code}])=>{
   if(code.includes('"command":"list"'))return [{kind:'click',caption:'Send'}];
   if(code.includes('"command":"run"'))requests++;
   return true;
  };
  const timeout=new AbortController();
  const service=install({electron,win,browser,trusted:e=>assert.equal(e,win),available:()=>true,
   transport:async(_session,signal,access)=>{active=access;await new Promise(r=>signal.addEventListener('abort',r));}});
  try{
   assert.equal(handle(win,'enable',{...opts,control:true}).control,true);
   const job=(name,args={})=>active.run({name,binding:a,args},timeout.signal);
   const code=(await job('connect_mouse')).text.match(/\d{6}/)[0];
   assert.equal(handle(win,'confirm',{aiId:'ai',code}).phase,'connected');
   const click=()=>job('act_on_window',{window:'w1',action:'click',target:'c1',value:''});
   assert.equal((await click()).failed,true);
   assert.equal(prompts.length,0);
   assert.match((await job('window_controls',{window:'w1'})).text,/c1 .*Send/);
   const result=await click();
   assert.equal(prompts.length,1);
   assert.match(prompts[0].detail,/example.org/);
   assert.equal(requests,scenario==='allow'?1:0);
   assert.equal(result.failed,scenario!=='allow');
   if(scenario==='allow'){
    assert.equal((await click()).failed,true);
    assert.equal(requests,1);
   }
  }finally{service.dispose();}
 }
});

test('direct API session is independent of the web connector, key is never echoed, revoked on closing the receiver',async()=>{
 for(const id of ['','ai']){
  const {browser,bank,chat}=fixture();
  const events=[],key='fixture-private-credential';
  const win=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:Object.assign(new EventEmitter(),{isDestroyed:()=>false,send:(_n,data)=>events.push(data)})});
  let handle,integration,calls=0;
  const electron={powerMonitor:new EventEmitter(),ipcMain:{handle:(_,fn)=>{handle=fn;},removeHandler(){}}};
  const service=install({electron,win,browser,trusted:e=>assert.equal(e,win),available:()=>true,apiAvailable:true,
   createProvider:config=>{
    assert.equal(config.key,key);assert.equal(config.control,false);integration=config;
    return {async send(){calls++;return (await config.invoke('list_windows',{})).text;}};
   }});
  try{
   assert.deepEqual(await handle(win,'available'),{configured:false,api:true});
   assert.equal(handle(win,'enable',opts).phase,'off');
   chat.getURL=()=> 'https://chat.deepseek.com/a/chat/s/fixture';
   bank.current().layout.aiId=id;
   const result=handle(win,'enableAPI',{aiId:id,key,scope:'room',provider:'deepseek'});
   assert.equal(result.phase,'connected');assert.equal(result.api,true);
   assert.equal(calls,0);
   assert.equal((await integration.invoke('connect_mouse',{})).failed,true);
   assert.equal((await integration.invoke('act_on_window',{action:'reload',window:'w1'})).failed,true);
   assert.match((await handle(win,'askAPI',{aiId:id,text:'List'})).answer,/example.org/);
   assert.equal(calls,1);
   assert.ok(!JSON.stringify([...events,result]).includes(key));
   bank.current().layout.aiOpen=false;
   assert.equal((await integration.invoke('list_windows',{})).failed,true);
   assert.equal(handle(win,'state').phase,'off');
   assert.equal(integration.signal.aborted,true);
   assert.equal(events.at(-1).api,true);
  }finally{service.dispose();}
 }
});
