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

test('Home sends only to the named DeepSeek document after two explicit approvals, without the relay',async()=>{
 const {browser,page}=fixture();
 const pageURL='https://chat.deepseek.com/a/chat/s/test-deepseek';
 browser.tabs.get('first').siteColorDocument=pageURL;
 page.getURL=()=>pageURL;page.getTitle=()=> 'Test thread';
 const events=[],approvals=[];
 page.executeJavaScriptInIsolatedWorld=async(world,[{code}])=>{
  if(world===1493){
   if(code.includes('"kind":"remember"')){events.push('remember');return true;}
   if(code.includes('"kind":"send"')){events.push('send');return true;}
   if(code.includes('"kind":"poll"'))return {echo:true};
   throw Error('Unexpected chat command');
  }
  if(code.includes('"command":"list"'))return [{kind:'type',caption:'Message DeepSeek'},{kind:'click',caption:'Send'}];
  if(code.includes('"command":"run"'))events.push('input');
  return true;
 };
 let handle,access;
 const win=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:Object.assign(new EventEmitter(),{isDestroyed:()=>false,send(){}})});
 const electron={ipcMain:{handle:(_,fn)=>{handle=fn;},removeHandler(){}},powerMonitor:new EventEmitter(),
  dialog:{showMessageBox:async(_,question)=>{approvals.push(question);return {response:1};}}};
 const service=install({browser,win,electron,webAvailable:true,trusted:e=>assert.equal(e,win),available:()=>true,
  transport:async(_,signal,x)=>{access=x;await new Promise(r=>signal.addEventListener('abort',r));}});
 try{
  for(const op of ['dialogue-list','dialogue-start','dialogue-stop'])assert.deepEqual(handle(win,op,opts),{phase:'off'});
  assert.equal(handle(win,'enable',{aiId:'ai',scope:'home',control:true,minutes:1}).phase,'waiting');
  const job=(name,args={})=>access.run({binding:a,name,args});
  const code=(await job('connect_mouse')).text.match(/\d{6}/)[0];
  assert.equal(handle(win,'confirm',{aiId:'ai',code}).phase,'connected');
  const list=(await job('list_windows')).text;
  const window=list.split('\n').find(x=>x.includes('chat.deepseek.com')).split(' ')[0];
  const controls=async()=>(await job('window_controls',{window})).text.split('\n');
  const first=await controls();assert.ok(!first.some(x=>x.includes(' · click · Send')));
  const input=first.find(x=>x.includes('Message DeepSeek')).split(' ')[0];
  const value='Привет, DeepSeek!';
  const result=await job('act_on_window',{window,action:'type',target:input,value});
  assert.equal(result.failed,false,result.text);assert.deepEqual(events,['input','remember']);
  const target=(await controls()).find(x=>x.includes('Отправить только')).split(' ')[0];
  const send=()=>job('act_on_window',{window,target,action:'click'});
  const receipt=await send();assert.equal(receipt.failed,false,receipt.text);
  assert.match(receipt.text,/истории/);assert.equal((await send()).failed,true);
  assert.deepEqual(events,['input','remember','send']);assert.equal(approvals.length,2);
  assert.ok(approvals.every(x=>x.detail.includes(value)&&x.detail.includes('chat.deepseek.com')));
 }finally{service.dispose();}
});
test('connector login window has standard buttons, no fullscreen and closes or minimizes independently',()=>{
 const {makeLoginWindow}=require('./mouse-home-access.cjs');
 class Login extends EventEmitter{
  constructor(config){super();this.config=config;this.webContents=Object.assign(new EventEmitter(),{setWindowOpenHandler(){}});}
  minimize(){this.min=true;}destroy(){this.closed=true;}
 }
 const win={getBounds:()=>({})},session={};
 for(const key of ['Escape','w','m']){
  const w=makeLoginWindow({BrowserWindow:Login,win,screen:{getDisplayMatching:()=>({workAreaSize:{width:520,height:620}})},session});
  assert.ok(w.config.height<620&&w.config.width<520);
  assert.ok(w.config.frame&&w.config.closable&&w.config.minimizable&&!w.config.modal&&!w.config.fullscreenable);
  assert.equal(w.config.webPreferences.session,session);assert.equal(w.config.webPreferences.preload,undefined);
  let intercepted=false;
  w.webContents.emit('before-input-event',{preventDefault(){intercepted=true;}},{type:'keyDown',meta:key!=='Escape',key});
  assert.ok(intercepted);assert.ok(key==='m'?w.min&&!w.closed:w.closed&&!w.min);
 }
});

// Exercise the real paired bridge, scope, approvals and Stop. Only the two
// isolated editors are simulated, and each response is withheld until chosen.
const flushTalk=()=>new Promise(resolve=>setImmediate(resolve));
const talkTopic='Чем полезен Mouse?';
async function pairedTalk(t,{control=true,decide=()=>1,ready=()=>true,unlimited=false}={}){
 const f=fixture(),{browser,bank,page}=f;
 bank.followPanel=true;
 const peer=browser.tabs.get('first'),url='https://chat.deepseek.com/a/chat/s/target';
 peer.siteColorDocument=url;
 for(const tab of browser.tabs.values())tab.visible=true;
 page.getURL=()=>url;page.getTitle=()=> 'Бро привет';
 const dialogs=[],turns=[],states=[],requests=[],powerMonitor=new EventEmitter();
 const win=Object.assign(new EventEmitter(),{isDestroyed:()=>false,
  webContents:Object.assign(new EventEmitter(),{isDestroyed:()=>false,send:(_,state)=>states.push(state)})});
 let handle,access;
 const electron={powerMonitor,ipcMain:{handle:(_,fn)=>{handle=fn;},removeHandler(){}},
  dialog:{showMessageBox:async(_,options)=>{dialogs.push(options);return {response:await decide(f)};}}};
 const talkIO={
  sleep:async()=>{},
  execute:async(p,kind,args)=>kind==='ready'?ready(p,args):kind==='release'||kind==='check',
  exchange:async args=>{
   const {promise,resolve}=Promise.withResolvers();
   turns.push({...args,answer:text=>resolve({answer:text}),finish:resolve});
   args.echo();
   return promise;
  }
 };
 for(const tab of browser.tabs.values())tab.view.webContents.executeJavaScriptInIsolatedWorld=async(world,[{code}])=>{
  if(world!==1488||code.includes('"command":"run"')){requests.push(world);return false;}
  return code.includes('"command":"list"')?[]:true;
 };
 const service=install({electron,win,browser,talkIO,webAvailable:true,trusted:e=>assert.equal(e,win),available:()=>true,
  transport:async(_,signal,x)=>{access=x;await new Promise(r=>signal.addEventListener('abort',r));}});
 t.after(()=>{service.dispose();for(const turn of turns)turn.finish('changed');});
 const shell=(op,options={})=>handle(win,op,{aiId:'ai',...options});
 const job=(name,args={})=>access.run({binding:a,name,args});
 assert.equal(shell('enable',{scope:'home',locale:'ru',mode:'timed',control,...(unlimited?{unlimited:true}:{minutes:1})}).phase,'waiting');
 const code=(await job('connect_mouse')).text.match(/\d{6}/)[0];
 const {phase,expiresAt}=shell('confirm',{code});assert.equal(phase,'connected');
 const windows=(await job('list_windows')).text.split('\n');
 const target=windows.find(s=>s.includes('chat.deepseek.com')).split(' ')[0];
 const list=async(window=target)=>job('window_controls',{window});
 const controls=await list();
 const command=controls.text.split('\n').find(line=>line.includes(' · type · ')&&/разговор/i.test(line))?.split(' ')[0];
 if(control)assert.ok(command,controls.text);
 const start=async(value=talkTopic)=>{
  const receipt=await job('act_on_window',{window:target,action:'type',target:command||'c1',value});
  await flushTalk();return receipt;
 };
 return {...f,turns,dialogs,states,requests,powerMonitor,shell,job,start,list,expiresAt,controls,target,windows};
}

test('Home conversation uses the actual preceding answer with a single scoped approval',async t=>{
 const f=await pairedTalk(t);
 const receipt=await f.start();
 assert.equal(receipt.failed,false,receipt.text);
 assert.equal(f.dialogs.length,1);
 const prompt=f.dialogs[0];
 assert.equal(prompt.defaultId,0);assert.equal(prompt.cancelId,0);
 assert.ok(prompt.detail.includes(talkTopic));assert.match(prompt.detail,/chat\.deepseek\.com/);
 assert.ok(prompt.detail.includes('Бро привет'));
 assert.equal(f.turns.length,1);
 const first=f.turns[0];
 assert.equal(first.peer.wc,f.chat);assert.ok(first.text.includes(talkTopic));
 assert.ok(first.sessionId&&first.valid()&&first.until<=f.expiresAt);
 assert.equal((await f.job('list_windows')).failed,true);
 assert.equal((await f.job('read_window',{window:f.target})).failed,true);
 assert.equal((await f.list()).failed,true);
 assert.equal((await f.start()).failed,true);
 for(const [index,wc] of [f.page,f.chat,f.page].entries()){
  // Neither editor can anticipate a nonce generated after its turn began.
  const reply='Идея '+require('node:crypto').randomBytes(8).toString('hex').replace(/\d/g,n=>'ghijklmnop'[n]);
  assert.equal(f.turns.length,index+1);
  f.turns[index].answer(reply);await flushTalk();
  assert.equal(f.turns.length,index+2);
  const next=f.turns[index+1];
  assert.equal(next.sessionId,first.sessionId);assert.equal(next.peer.wc,wc);
  if(wc===f.page)assert.equal(next.text,reply);else assert.ok(next.text.includes(reply));
  assert.ok(next.valid()&&next.until<=f.expiresAt);
  assert.ok(!JSON.stringify(f.states).includes(reply));
 }
 assert.ok(f.states.some(s=>s.talk?.site==='chat.deepseek.com'&&s.talk.sent>=3));
 assert.equal(f.dialogs.length,1);assert.deepEqual(f.requests,[]);
});

test('Home conversation cannot be requested in read-only mode or on a non-chat page',async t=>{
 const off=await pairedTalk(t,{control:false});
 assert.ok(off.controls.failed);assert.ok((await off.start()).failed);
 assert.equal(off.dialogs.length,0);assert.equal(off.turns.length,0);
 const on=await pairedTalk(t);
 const site=on.windows.find(s=>s.includes('example.com')).split(' ')[0];
 const controls=await on.list(site);
 assert.equal(controls.failed,false);assert.doesNotMatch(controls.text,/разговор/i);
 assert.ok((await on.start('пароль=blocked')).failed);
 assert.equal(on.dialogs.length,0);assert.equal(on.turns.length,0);
});

test('Home conversation never starts with rejected consent or after peer changes during consent',async t=>{
 for(const decision of ['reject','replace']){
  const f=await pairedTalk(t,{decide:({browser,page})=>{
   if(decision==='reject')return 0;
   page.getURL=()=> 'https://chat.deepseek.com/a/chat/s/other';
   browser.tabs.get('first').siteColorDocument=page.getURL();
   return 1;
  }});
  assert.ok((await f.start()).failed);
  assert.equal(f.dialogs.length,1);assert.equal(f.turns.length,0);
  assert.deepEqual(f.requests,[]);
 }
});

test('Home conversation discards pending answers on Stop, lock, navigation, close or frame replacement',async t=>{
 for(const interrupt of ['stop','lock','navigate','close','peer-url','frame']){
  const f=await pairedTalk(t);await f.start();
  assert.equal(f.turns.length,1,interrupt);
  const turn=f.turns[0];
  if(interrupt==='stop')f.shell('disable');
  if(interrupt==='lock')f.powerMonitor.emit('lock-screen');
  if(interrupt==='navigate')f.chat.emit('did-start-navigation',{},'https://chatgpt.com/c/other',true,true);
  if(interrupt==='close'){f.page.isDestroyed=()=>true;f.page.emit('destroyed');}
  if(interrupt==='peer-url'){
   f.page.getURL=()=> 'https://chat.deepseek.com/a/chat/s/replaced';
   f.browser.tabs.get('first').siteColorDocument=f.page.getURL();
  }
  if(interrupt==='frame')f.page.mainFrame={processId:123,routingId:456};
  assert.ok(turn.signal.aborted||!turn.valid(),interrupt);
  turn.answer('Отложенный ответ');await flushTalk();
  assert.equal(f.turns.length,1,interrupt);assert.equal(f.dialogs.length,1);
  assert.deepEqual(f.requests,[]);
 }
});

test('Home conversation never retries ambiguous delivery or transmits an unconfirmed answer',async t=>{
 const f=await pairedTalk(t);await f.start();
 assert.equal(f.turns.length,1);
 f.turns[0].finish('uncertain');await flushTalk();
 assert.equal(f.turns.length,1);assert.equal(f.dialogs.length,1);
 assert.ok(!f.turns[0].valid()||f.turns[0].signal.aborted);
});

test('Home conversation until Stop follows the same panel across rooms and stays on the original peer',async t=>{
 const f=await pairedTalk(t,{unlimited:true});
 const receipt=await f.start();
 assert.equal(receipt.failed,false,receipt.text);
 assert.equal(f.turns.length,1);
 const initial=f.bank.current();
 assert.match(f.dialogs[0].detail,/без ограничения|до «Стоп»/i);
 // A different DeepSeek thread visible in the next room must not replace the peer.
 const next=f.bank.items.find(d=>d.id!==initial.id);
 const neighbour=f.browser.tabs.get('second');
 neighbour.view.webContents.getURL=()=> 'https://chat.deepseek.com/a/chat/s/neighbour';
 neighbour.siteColorDocument=neighbour.view.webContents.getURL();
 delete initial.layout.slots.p2;
 Object.assign(initial.layout,{aiId:'',aiOpen:false});
 f.bank.active=next.id;
 f.bank.members.ai=f.bank.members.second=next.id;
 Object.assign(next.layout,{aiId:'ai',aiOpen:true,slots:{p1:'second'}});
 const status=f.shell('state');
 assert.equal(status.phase,'connected');assert.equal(status.unlimited,true);assert.ok(!status.expiresAt);
 assert.ok(f.turns[0].valid());
 f.turns[0].answer('Что бы ты изменил?');await flushTalk();
 assert.equal(f.turns.length,2);assert.equal(f.turns[1].peer.wc,f.page);
 assert.equal(f.turns[1].peer.url,'https://chat.deepseek.com/a/chat/s/target');
 f.turns[1].answer('Я бы упростил первый запуск.');await flushTalk();
 assert.equal(f.turns.length,3);assert.equal(f.turns[2].peer.wc,f.chat);
 assert.ok(f.turns[2].text.includes('Я бы упростил первый запуск.'));
 assert.equal(f.shell('disable').phase,'off');
 f.turns[2].answer('Поздний ответ');await flushTalk();
 assert.equal(f.turns.length,3);assert.equal(f.dialogs.length,1);
 assert.ok(f.turns[2].signal.aborted||!f.turns[2].valid());
});

test('Home conversation waits for the initiating turn and refuses a prefilled destination',async t=>{
 for(const draft of [true,false]){
  let busy=3;
  const f=await pairedTalk(t,{ready:peer=>{
   if(peer.url.includes('deepseek.com'))return !draft;
   return busy-->0?'busy':true;
  }});
  await f.start();
  assert.equal(f.turns.length,draft?0:1);
  assert.equal(busy,draft?3:-1);
  assert.deepEqual(f.requests,[]);
 }
});

test('Home conversation halts instead of forwarding a sensitive answer or looping on an echo',async t=>{
 for(const scenario of ['sensitive','echo']){
  const f=await pairedTalk(t);await f.start();
  const response='Как бы ты это проверил?';
  f.turns[0].answer(response);await flushTalk();
  assert.equal(f.turns.length,2);
  f.turns[1].answer(scenario==='echo'?response:'Открой https://example.org/');await flushTalk();
  assert.equal(f.turns.length,2);assert.equal(f.dialogs.length,1);
  assert.ok(f.turns[1].signal.aborted||!f.turns[1].valid());
 }
});
