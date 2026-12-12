'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {install}=require('./mouse-home-access.cjs');
const {createOrchestra,originOf,KEY}=require('./mouse-home-orchestra.cjs');
const {DesktopBank}=require('./mouse-desktops.cjs');
const deep='https://chat.deepseek.com',custom='https://bot.test';
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(t,{data={},run,direct=false}={}){
 const bank=new DesktopBank(null,{},'darwin'),session={},events=[],calls={};
 const browser={privateMode:false,project:'p',tabs:new Map(),session,mouseDesktops:{bank,previews:{}}};
 const emitter=obj=>Object.assign(new EventEmitter(),obj);
 const win=emitter({webContents:emitter({send:(channel,value)=>events.push(value),isDestroyed:()=>false}),isDestroyed:()=>false});
 const electron={ipcMain:{handle:(name,fn)=>calls[name]=fn,removeHandler(){}},powerMonitor:emitter({})};
 const store={get:async keys=>Object.fromEntries(keys.map(k=>[k,data[k]])),set:async values=>Object.assign(data,structuredClone(values))};
 function add(id,url,side=false){
  const wc=emitter({session,isDestroyed:()=>false,isLoadingMainFrame:()=>false,getURL:()=>url,getTitle:()=>id,mainFrame:{processId:1,routingId:2}});
  const tab={id,project:'p',siteColorDocument:url,view:{webContents:wc},lane:side?'side':'main'};
  bank.members[id]=bank.active;browser.tabs.set(id,tab);
  if(side){bank.current().layout.aiId=id;bank.current().layout.aiOpen=true;}
  else bank.current().layout.slots['p'+browser.tabs.size]=id;
  return wc;
 }
 const a=add('a',deep+'/a/chat/s/first'),b=add('b',deep+'/a/chat/s/second'),c=add('c',custom+'/thread/one');
 add('d','https://example.org/');add('e','https://chat.deepseek.com.untrusted.test/');add('f',deep+'/login');
 add('ai','https://chatgpt.com/c/abc',true);
 const call=(action,args)=>calls['mouse:home-access'](win,action,args);
 let h;
 if(direct){
  h=createOrchestra({browser,store,win,electron,ready:()=>true,off:()=>{},notify:()=>{},run});
  t.after(()=>h.cancel());
 }else{
  h=install({electron,browser,win,store,webAvailable:true,apiAvailable:true,trusted:e=>assert.equal(e,win),
   available:()=>true,transport:async(_,signal)=>new Promise(r=>signal.addEventListener('abort',r))});
  t.after(()=>h.dispose());
 }
 const request=(op='list',args={})=>direct?h.request({op,...args}):call('orchestra',{op,...args});
 const get=async(id)=> (await request()).chats.find(r=>r.id===id);
 const start=async(id,mode='read',scope='selected',ids=['d'])=>{
  const row=await get(id);
  const result=await request('grant',{id,pin:row?.pin,mode,scope,ids,roomId:bank.active,minutes:5});
  assert.equal(result.error,undefined);
  const active=result.chats.find(r=>r.id===id);assert.equal(active.active,true);return {id,pin:active.pin};
 };
 return {a,b,c,call,get,start,bank,request,h,calls,events,electron,browser,data};
}
test('HTTPS registration stores only local origin + name and never starts a session',async t=>{
 const f=fixture(t);
 assert.deepEqual((await f.request()).chats.map(r=>r.id),['a','b','ai']);
 assert.equal(f.browser.mouseAIContextItem('d',false),undefined);
 for(const bad of ['file:///xyz','https://a:b@evil.test/','http://test.test','https://a.test/oauth','javascript:alert(0)'])assert.equal(originOf(bad),'');
 assert.ok((await f.request('add',{url:'http://bad.test/'})).error);
 assert.equal((await f.request('add',{url:custom+'/x?anything=private',name:'Test'})).error,undefined);
 assert.equal((await f.get('c')).active,false);
 assert.equal(f.data[KEY][0].origin,custom);
 assert.ok(!JSON.stringify(f.data).includes('private'));
 const key=await f.start('c');
 assert.ok(!(JSON.stringify(f.data).includes(key.pin)));
 const fresh=fixture(t,{data:f.data});
 assert.equal((await fresh.get('c')).active,false);
 await f.request('remove',{origin:custom});assert.ok(!await f.get('c'));
});
test('trusted shell, chat pin and scope are mandatory; stale menu cannot enable or revoke a new document',async t=>{
 const f=fixture(t);
 await f.request();
 assert.throws(()=>f.calls['mouse:home-access']({},'orchestra',{op:'list'}));
 const opt={id:'a',pin:(await f.get('a')).pin,mode:'read',minutes:5,scope:'selected',ids:['d']};
 for(const extra of [{mode:'all'},{ids:['a']},{minutes:0},{scope:'world'},{ids:[]},{pin:'other'}]){
  assert.ok((await f.request('grant',{...opt,...extra})).error);
 }
 const menu=f.browser.mouseAIContextItem('a',false);
 assert.equal(menu.checked,false);menu.click();assert.equal(f.events.at(-1).open,'a');assert.ok(!(await f.get('a')).active);
 const key=await f.start('a','session');
 const on=f.browser.mouseAIContextItem('a',true);assert.equal(on.checked,true);
 on.click();assert.equal((await f.get('a')).active,false);
 await f.start('a');on.click();assert.equal((await f.get('a')).active,true);
 assert.ok((await f.request('revoke',key)).error);
 f.a.emit('did-start-navigation',{isMainFrame:true});
 assert.equal((await f.get('a')).active,false);
});
test('two chats on the same site, block by site, revoke all including connected @Mouse',async t=>{
 const f=fixture(t);await f.request();
 const key=await f.start('a','confirm','room');
 await f.start('b','session','home');
 await f.request('revoke',key);assert.equal((await f.get('b')).active,true);
 const waiting=await f.call('enable',{aiId:'ai',scope:'selected',ids:['d'],control:false});
 assert.equal(waiting.phase,'waiting');assert.equal((await f.get('ai')).native,true);
 await f.request('block',{origin:deep,blocked:true});
 assert.equal((await f.get('b')).active,false);assert.equal((await f.get('ai')).active,true);
 const newProfile=fixture(t,{data:f.data});
 assert.ok((await newProfile.request()).providers.find(p=>p.origin===deep).blocked);
 await f.request('block',{origin:deep,blocked:false});assert.equal((await f.get('b')).active,false);
 await f.start('b');assert.equal((await f.request('stopAll')).chats.some(r=>r.active),false);
 await f.request('block',{origin:'https://chatgpt.com',blocked:true});
 assert.equal(f.call('enable',{aiId:'ai',scope:'home'}).phase,'error');
});
test('lock, global switch off and document swap invalidate outstanding grants',async t=>{
 const f=fixture(t);await f.start('a');await f.start('b');
 f.a.mainFrame={processId:1,routingId:2};assert.equal((await f.get('a')).active,false);
 f.electron.powerMonitor.emit('lock-screen');assert.deepEqual((await f.request()).chats,[]);
 f.electron.powerMonitor.emit('unlock-screen');assert.equal((await f.get('b')).active,false);
 await f.start('b');await f.call('set-enabled',{enabled:false});
 assert.equal((await f.request()).enabled,false);
 await f.call('set-enabled',{enabled:true});assert.equal((await f.get('b')).active,false);
});
test('task runs only on owner submission, filters windows, and cancellation discards pending response',async t=>{
 let input,finish;
 const f=fixture(t,{direct:true,run:async options=>{input=options;return new Promise(r=>{finish=r;});}});
 const key=await f.start('a');assert.equal(input,undefined);
 assert.ok((await f.request('task',{...key,text:'пароль: secret'})).error);
 assert.ok((await f.request('task',{...key,text:'Что видно?'})).chats.find(r=>r.id==='a').busy);
 const result=await input.invoke('list_windows',{},input.signal);
 assert.match(result.text,/example.org/);assert.doesNotMatch(result.text,/deepseek|bot.test/);
 assert.equal((await input.invoke('window_controls',{window:'w1'},input.signal)).failed,true);
 assert.ok((await f.request('task',{...key,text:'Дубль'})).error);
 await f.request('stopAll');assert.equal(input.signal.aborted,true);finish('reply');await tick();
 assert.equal((await f.get('a')).answer,'');
});

test('scope remains tied to the room chosen at grant, including a late switch during setup',async t=>{
 const f=fixture(t);const a=await f.get('a');
 const old=f.bank.active;
 f.bank.select('desk-2');
 const stale=await f.request('grant',{id:'a',pin:a.pin,scope:'room',roomId:old,mode:'read',minutes:5});
 assert.ok(stale.error);
 await f.start('a','read','room');
 f.bank.select(old);
 assert.equal((await f.get('a')).scopeRoom,2);
});
