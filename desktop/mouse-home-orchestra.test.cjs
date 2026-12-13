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
 let h,channel;
 if(direct){
  h=createOrchestra({browser,store,win,electron,ready:()=>true,off:()=>{},notify:()=>{},run});
  t.after(()=>h.cancel());
 }else{
  h=install({electron,browser,win,store,webAvailable:true,apiAvailable:true,trusted:e=>assert.equal(e,win),
   available:()=>true,transport:async(_,signal,access)=>{channel=access;await new Promise(r=>signal.addEventListener('abort',r));}});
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
 return {add,a,b,c,call,get,start,bank,request,h,calls,events,electron,browser,data,get channel(){return channel;}};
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
test('Google AI Mode appears in ordinary panes only for a definite AI route, separately from Gemini and voice',async t=>{
 const f=fixture(t);
 const google='https://www.google.com';
 assert.equal((await f.request()).providers.find(p=>p.origin===google).name,'Google AI Mode');
 const yes=[google+'/search?udm=50',google+'/search?q=private-query&udm=50&hl=ru',
  'https://google.com/aimode','https://www.google.kz/aimode/?hl=ru',
  'https://www.google.co.uk/search?hl=en&udm=50&q='+'a'.repeat(2150),'https://google.ru/?udm=50'];
 const no=['/','/search?q=udm%3D50','/search?q=AI+Mode','/search?udm=2','/search?udm=50&udm=2',
  '/search?udm=50&udm=50','/aimode?udm=7','/search?udm=50&UDM=2','/search?tbm=isch&udm=50',
  '/search#udm=50','/search?udm=50#login','/url?udm=50','/maps?udm=50','/aimode/auth'].map(path=>google+path);
 no.push('https://www.google.com.evil.test/search?udm=50','https://evil.google.com/aimode',
  'https://www.google.fake/aimode','https://www.google.com:8080/aimode','http://google.ru/aimode',
  'https://user@google.ru/aimode','https://accounts.google.com/aimode');
 yes.forEach((url,i)=>f.add('ok'+i,url));no.forEach((url,i)=>f.add('no'+i,url));
 f.add('gemini','https://gemini.google.com/app/example');
 const state=await f.request('strip');
 for(const [i,url] of yes.entries()){
  const chat=state.chats.find(c=>c.id==='ok'+i);
  assert.equal(chat.name,'Google AI Mode');assert.equal(chat.side,false);assert.equal(chat.active,false);
  assert.equal(chat.origin,new URL(url).origin);
  assert.equal(state.providers.filter(p=>p.origin===chat.origin).length,1);
  assert.equal(f.browser.mouseAIContextItem(chat.id,false).checked,false);
 }
 for(const [i,url] of no.entries()){
  assert.equal(state.chats.some(c=>c.id==='no'+i),false,url);
  assert.equal(f.browser.mouseAIContextItem('no'+i,false),undefined,url);
 }
 assert.equal(state.chats.find(c=>c.id==='gemini').name,'Gemini');
 assert.equal(JSON.stringify(state.chats).includes('private-query'),false);
 assert.equal(f.h.voiceProviders().some(p=>p.origin===google),false);
});
test('Google SPA entry, exit and a return to the same URL require a fresh grant and a fresh pin',async t=>{
 const f=fixture(t),search='https://www.google.com/search?q=Mouse',ai=search+'&udm=50';
 const wc=f.add('g',search),tab=f.browser.tabs.get('g');
 function navigate(url){
  wc.emit('did-start-navigation',{isMainFrame:true},url,true,true);
  tab.navigationEpoch=(tab.navigationEpoch||0)+1;tab.siteColorDocument=url;wc.getURL=()=>url;
 }
 assert.equal(await f.get('g'),undefined);
 navigate(ai);const opt=await f.start('g');
 assert.equal(f.browser.mouseAIContextItem('g',false).checked,true);
 navigate(search);assert.equal(await f.get('g'),undefined);
 assert.ok((await f.request('shareWindows',opt)).error);
 navigate(ai);
 const current=await f.get('g');
 assert.notEqual(current.pin,opt.pin);assert.equal(current.active,false);
 assert.ok((await f.request('grant',{...opt,mode:'read',scope:'selected',ids:['d'],minutes:5})).error);
 await f.start('g');
 // A changed URL invalidates the grant even before the shell delivers its navigation event.
 wc.getURL=()=>ai+'&q=another';tab.siteColorDocument=wc.getURL();
 assert.equal((await f.get('g')).active,false);
});
test('Google blocking applies across regional origins, and old custom origins cannot authorise web search',async t=>{
 const origin='https://www.google.ru',other='https://www.google.com';
 const f=fixture(t,{data:{[KEY]:[{origin,name:'Old Google',custom:true,blocked:false}]}});
 f.add('reg',origin+'/search?udm=50&q=test');f.add('all',other+'/aimode');f.add('web',origin+'/search?q=test');
 assert.equal(await f.get('web'),undefined);
 assert.ok((await f.request('add',{url:origin,name:'Google'})).error);
 assert.ok((await f.request('add',{url:origin+':8080',name:'Google'})).error);
 await f.start('reg');await f.start('all');await f.start('a');
 const after=await f.request('block',{origin,blocked:true});
 assert.equal(after.error,undefined);assert.equal((await f.get('a')).active,true);
 for(const id of ['reg','all']){
  const item=await f.get(id);assert.equal(item.active,false);
  assert.ok(after.providers.find(p=>p.origin===item.origin).blocked);
  assert.ok((await f.request('grant',{id,pin:item.pin,mode:'read',scope:'selected',ids:['d'],minutes:5})).error);
 }
 assert.deepEqual(f.data[KEY].map(p=>p.origin),[other]);
 const fresh=fixture(t,{data:f.data});fresh.add('reg',origin+'/aimode');
 assert.ok((await fresh.request()).providers.find(p=>p.origin===origin).blocked);
 await fresh.request('block',{origin,blocked:false});await fresh.start('reg');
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

function footer(f){
 const source=require('node:fs').readFileSync(require.resolve('./mouse/browser.js'),'utf8');
 const layout=f.bank.current().layout,m={aiOpen:layout.aiOpen,aiId:layout.aiId,desktopId:f.bank.active};
 const panel={hidden:false};
 const toggle=require('node:vm').runInNewContext(
  source.slice(source.indexOf(' async function toggleAIPanel()'),source.indexOf(' async function action(name)'))+'\ntoggleAIPanel',
  {m,$:()=>panel,applySide(){panel.hidden=!!m.aiFolded||!m.aiOpen;},save(){layout.aiOpen=m.aiOpen;layout.aiId=m.aiId;}});
 return async hidden=>{await toggle();assert.equal(panel.hidden,hidden);assert.equal(layout.aiOpen,true);};
}
test('folding preserves the bound @Mouse connection and deadline, never reauthorises after revoke or restart',async t=>{
 const f=fixture(t),toggle=footer(f),binding=Buffer.alloc(32,3).toString('base64');
 await f.request();
 const options={aiId:'ai',scope:'selected',ids:['d'],control:true,mode:'session',minutes:1};
 assert.equal((await f.call('enable',options)).phase,'waiting');
 const run=name=>f.channel.run({name,binding,args:{}});
 const code=(await run('connect_mouse')).text.match(/\d{6}/)[0];
 const state=await f.call('confirm',{aiId:'ai',code});
 assert.equal(state.phase,'connected');assert.ok(state.expiresAt>Date.now());
 for(const folded of [true,false,true]){
  await toggle(folded);
  assert.equal((await run('list_windows')).eligible(),true);
  const current=await f.call('state',{});
  assert.equal(current.expiresAt,state.expiresAt);assert.deepEqual(current.ids,['d']);
 }
 const restarted=fixture(t,{data:f.data});
 assert.equal((await restarted.call('state',{})).phase,'off');
 await f.call('disable',{aiId:'ai'});await toggle(false);
 assert.equal((await run('list_windows')).failed,true);
 assert.equal((await f.call('state',{})).phase,'off');
});
test('folded web chat keeps the same grant until expiry, revoke, navigation or explicit close',async t=>{
 const clock=Date.now;
 let now=clock();
 t.mock.method(Date,'now',()=>now);
 for(const stop of ['expiry','revoke','navigate','close']){
  const f=fixture(t),toggle=footer(f),grant=await f.start('ai','session');
  const before=await f.get('ai');
  for(const folded of [true,false,true]){
   await toggle(folded);
   const row=await f.get('ai');
   assert.equal(row.pin,grant.pin);assert.equal(row.active,true);
   assert.equal(row.expiresAt,before.expiresAt);
  }
  assert.equal((await fixture(t,{data:f.data}).get('ai')).active,false);
  if(stop==='expiry')now=before.expiresAt+1;
  if(stop==='revoke')await f.request('revoke',grant);
  if(stop==='navigate')f.browser.tabs.get('ai').view.webContents.emit('did-start-navigation',{},'https://chatgpt.com/c/other',true,true);
  if(stop==='close')f.bank.current().layout.aiOpen=false;
  assert.ok(!(await f.get('ai'))?.active);
  await toggle(false);
  assert.equal((await f.get('ai')).active,false);
 }
});


test('Only the granted DeepSeek document can share a list. Never process a web reply as a new task',async t=>{
 const f=fixture(t,{direct:true,run:()=>assert.fail('no action loop')});
 const a=await f.start('a'),b=await f.get('b');
 assert.ok((await f.request('shareWindows',{...a,pin:b.pin})).error);
 assert.ok((await f.request('shareWindows',{id:'b',pin:b.pin})).error);
 const chat=await f.start('ai');
 assert.ok((await f.request('shareWindows',{...chat,pin:a.pin})).error);
 const pending=await f.request('shareWindows',a);
 assert.equal(pending.chats.find(x=>x.id==='a').busy,true);
 assert.equal(pending.chats.find(x=>x.id==='b').busy,false);
 await tick();
 const after=await f.get('a');
 assert.equal(after.shared,false);assert.equal(after.shareFailed,true);
 assert.equal(after.active,true);
 await f.request('revoke',a);assert.ok((await f.request('shareWindows',a)).error);
});

test('Pinned connector routes ordinary ChatGPT project tabs and window 13 independently',async t=>{
 const f=fixture(t),{randomBytes}=require('node:crypto');
 const wc=f.add('gpt1','https://chatgpt.com/g/g-p-project/c/ordinary-one');
 f.add('gpt2','https://chatgpt.com/c/ordinary-two');
 const a=randomBytes(32).toString('base64'),b=randomBytes(32).toString('base64'),c=randomBytes(32).toString('base64');
 await f.request();
 assert.equal(f.call('enable',{aiId:'ai',scope:'selected',ids:['a']}).phase,'waiting');
 const channel=f.channel;
 const call=(binding,name='list_windows',args={})=>channel.run({binding,name,args});
 const code=async binding=>(await call(binding,'connect_mouse')).text.match(/\d{6}/)[0];
 assert.equal(f.call('confirm',{aiId:'ai',code:await code(a)}).phase,'connected');
 const x=await f.start('gpt1','read','selected',['d']),y=await f.start('gpt2','read','selected',['b']);
 assert.equal(f.channel,channel);assert.equal((await f.get('gpt2')).connector,'busy');
 assert.ok((await call(b)).failed);
 const pin=await code(b);
 assert.equal((await f.get('gpt1')).connector,'confirm');
 assert.ok((await f.request('pair',{...y,code:pin})).error);
 assert.ok((await f.request('pair',{...x,code:'wrong'})).error);
 assert.ok((await call(b)).failed);
 assert.equal((await f.request('pair',{...x,code:pin})).error,undefined);
 assert.equal((await f.get('gpt1')).connector,'connected');
 assert.equal((await f.request('pair',{...y,code:await code(c)})).error,undefined);
 const data=await call(b);assert.equal(data.failed,false);assert.match(data.text,/example.org/);assert.doesNotMatch(data.text,/deepseek/);
 assert.match((await call(c)).text,/deepseek/);assert.match((await call(a)).text,/deepseek/);
 assert.ok((await call(b,'window_controls',{window:'w1'})).failed);
 wc.emit('did-start-navigation',{isMainFrame:true});
 assert.equal(data.eligible(),false);assert.ok((await call(b)).failed);
 assert.equal((await call(a)).failed,false);
 f.call('disable',{aiId:'ai'});
 assert.ok((await call(a)).failed);assert.equal((await call(c)).failed,false);
 await f.request('stopAll');assert.ok((await call(c)).failed);assert.equal(channel.usable(),false);
});
