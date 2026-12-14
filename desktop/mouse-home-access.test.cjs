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
  win,browser,trusted:e=>assert.equal(e,win),available:()=>true,store:{get:async()=>({mouseHomeConnectorOrigin:fake}),set:async()=>{writes++;}}});
 try{
  for(const wc of [chat,page]){
   wc.getURL=()=>fake;wc.emit('did-navigate',{},fake,200);
  }
  assert.deepEqual(await handle(win,'available'),{configured:false,api:false,sideWeb:false,enabled:true});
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
 assert.deepEqual(access.status(),{phase:'connected',count:11,total:11,contextCount:1,contextPairPhase:'',contextLimit:4});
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

test('92 obsolete API, web and draft entry points cannot grant independent control or expose a credential',async()=>{
 for(const id of ['','ai']){
  const {browser,bank,chat}=fixture();
  const events=[],key='fixture-private-credential';
  const win=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:Object.assign(new EventEmitter(),{isDestroyed:()=>false,send:(_n,data)=>events.push(data)})});
  let handle;
  browser.session.fetch=()=>assert.fail('An obsolete controller attempted network access');
  const electron={powerMonitor:new EventEmitter(),ipcMain:{handle:(_,fn)=>{handle=fn;},removeHandler(){}}};
  // Old renderer/configuration flags cannot restore a removed native path.
  const service=install({electron,win,browser,trusted:e=>assert.equal(e,win),available:()=>true,apiAvailable:true,webAvailable:true,
   createProvider:()=>assert.fail('An independent provider was created')});
  try{
   assert.deepEqual(await handle(win,'available'),{configured:false,api:false,sideWeb:false});
   bank.current().layout.aiId=id;
   for(const [provider,url] of [
    ['chatgpt','https://chatgpt.com/c/source'],['openai','https://chatgpt.com/c/source'],
    ['deepseek','https://chat.deepseek.com/a/chat/s/fixture'],['claude','https://claude.ai/chat/fixture'],
    ['gemini','https://gemini.google.com/app/fixture'],['alice','https://alice.yandex.ru/chat/fixture'],
    ['google','https://www.google.com/search?q=test&udm=50']
   ]){
    chat.getURL=()=>url;
    const options={...opts,aiId:id,key,provider,receiver:url,text:'Read the selected window'};
    for(const action of ['enableAPI','askAPI','enableWeb','askWeb','draft-list','draft-prepare','draft-insert','draft-act','draft-stop']){
     const result=await handle(win,action,options);
     assert.equal(result.phase,'error',provider+' '+action);assert.match(result.error,/ChatGPT/);
     assert.equal(result.windows,undefined);assert.equal(result.preview,undefined);assert.equal(result.answer,undefined);
     assert.ok(!JSON.stringify(result).includes(key));
    }
    assert.deepEqual(handle(win,'state'),{phase:'off'});
   }
   assert.deepEqual(events,[]);
  }finally{service.dispose();}
 }
});

for(const mode of ['each','timed','session'])test('paired ChatGPT controls a DeepSeek target with scoped input, send and approval mode '+mode,async()=>{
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
  assert.equal(handle(win,'enable',{aiId:'ai',scope:'home',control:true,minutes:1,mode}).phase,'waiting');
  const job=(name,args={})=>access.run({binding:a,name,args});
  const code=(await job('connect_mouse')).text.match(/\d{6}/)[0];
  assert.equal(handle(win,'confirm',{aiId:'ai',code}).phase,'connected');
  const list=(await job('list_windows')).text;
  const window=list.split('\n').find(x=>x.includes('chat.deepseek.com')).split(' ')[0];
  const controls=async()=>{
   const res=await job('window_controls',{window});
   assert.equal(res.sessionConsent,mode==='session'?true:undefined);
   return res.text.split('\n');
  };
  const first=await controls();assert.ok(!first.some(x=>x.includes(' · click · Send')));
  const input=first.find(x=>x.includes('Message DeepSeek')).split(' ')[0];
  const value='Привет, DeepSeek!';
  const result=await job('act_on_window',{window,action:'type',target:input,value});
  assert.equal(result.failed,false,result.text);assert.deepEqual(events,['input','remember']);
  const target=(await controls()).find(x=>x.includes('Отправить только')).split(' ')[0];
  const send=()=>job('act_on_window',{window,target,action:'click'});
  const receipt=await send();assert.equal(receipt.failed,false,receipt.text);
  assert.match(receipt.text,/истории/);assert.equal((await send()).failed,true);
  assert.deepEqual(events,['input','remember','send']);assert.equal(approvals.length,mode==='session'?0:2);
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
async function pairedTalk(t,{mode='timed',control=true,decide=()=>1,ready=()=>true,unlimited=false,store}={}){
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
 const service=install({electron,win,browser,talkIO,store,webAvailable:true,trusted:e=>assert.equal(e,win),available:()=>true,
  transport:async(_,signal,x)=>{access=x;await new Promise(r=>signal.addEventListener('abort',r));}});
 t.after(()=>{service.dispose();for(const turn of turns)turn.finish('changed');});
 const shell=(op,options={})=>handle(win,op,op==='set-enabled'?options:{aiId:'ai',...options});
 if(store)assert.equal((await shell('available')).enabled,true);
 const job=(name,args={})=>access.run({binding:a,name,args});
 assert.equal(shell('enable',{scope:'home',locale:'ru',mode,control,...(unlimited?{unlimited:true}:{minutes:1})}).phase,'waiting');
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
const readyHome={configured:true,api:false,enabled:true,sideWeb:false},disabledHome={...readyHome,enabled:false};
const unavailableHome={configured:false,api:false,sideWeb:false};

test('Home preference is local, trusted, enabled by default and separate from personal enrollment',async t=>{
 const data={mouseHomeConnectorOrigin:'https://wrong.chatgpt.site'};
 const f=homeSettings(t,{data,configured:false});
 assert.deepEqual(await f.call('available'),{...readyHome,configured:false});
 assert.throws(f.untrusted);
 for(const args of [{enabled:1},{enabled:false,aiId:'ai'},{},null])await assert.rejects(f.call('set-enabled',args));
 assert.deepEqual(f.writes,[]);
 assert.deepEqual(await f.toggle(false),{...disabledHome,configured:false});
 assert.deepEqual(f.events.at(-1),{...disabledHome,configured:false});
 assert.deepEqual(f.writes,[{mouseHomeEnabled:false}]);
 assert.doesNotMatch(JSON.stringify(f.events),/chatgpt\.site|ConnectorOrigin/);
 const restored=homeSettings(t,{data});
 assert.deepEqual(await restored.call('available'),disabledHome);
 for(const op of ['state','enable','enableAPI','draft-list','draft-prepare','setup','confirm','draft-insert','draft-act','askAPI']){
  assert.deepEqual(await restored.call(op,opts),{phase:'off'});
 }
 assert.equal(restored.access,undefined);
 assert.deepEqual(await restored.toggle(true),readyHome);
 assert.deepEqual(restored.events.at(-1),readyHome);
 assert.equal(restored.call('state').phase,'off');
 assert.deepEqual(restored.writes,[{mouseHomeEnabled:true}]);
 assert.equal(data.mouseHomeConnectorOrigin,'https://wrong.chatgpt.site');
 assert.deepEqual(await homeSettings(t,{data}).call('available'),readyHome);
});

test('busy shell, private mode and lock hide capabilities until a safe refresh, without restoring old access',async t=>{
 const f=homeSettings(t);
 f.busy=true;
 assert.deepEqual(await f.call('available'),unavailableHome);
 assert.deepEqual(await f.toggle(true),unavailableHome);
 await f.service.refreshAvailability();assert.deepEqual(f.events,[]);
 f.busy=false;await f.service.refreshAvailability();assert.deepEqual(f.events.at(-1),readyHome);
 assert.equal(f.call('enable',opts).phase,'waiting');
 f.powerMonitor.emit('lock-screen');assert.ok(f.signal.aborted);
 assert.deepEqual(await f.call('available'),unavailableHome);
 f.powerMonitor.emit('unlock-screen');await flushTalk();
 assert.deepEqual(f.events.at(-1),readyHome);assert.equal(f.call('state').phase,'off');
 f.browser.privateMode=true;
 assert.deepEqual(await f.toggle(false),unavailableHome);assert.deepEqual(f.writes,[]);
});

test('failed profile reads are retryable without revealing data or granting temporary access',async t=>{
 let fail=true,reads=0;
 const f=homeSettings(t,{get:async()=>{reads++;if(fail)throw Error('unavailable');return {mouseHomeEnabled:false};}});
 assert.deepEqual(await f.call('available'),unavailableHome);
 assert.deepEqual(f.call('enable',opts),{phase:'off'});
 fail=false;
 assert.deepEqual(await f.call('available'),disabledHome);assert.equal(reads,2);
 assert.equal(f.call('enable',opts).phase,'off');
 assert.equal(f.access,undefined);
});

test('turning Home off revokes a live session before disk I/O, including when the write fails',async t=>{
 const slow=Promise.withResolvers();
 const f=homeSettings(t,{set:()=>slow.promise});
 await f.call('available');
 assert.equal(f.call('enable',opts).phase,'waiting');
 const code=(await f.access.run({name:'connect_mouse',binding:a})).text.match(/\d{6}/)[0];
 assert.equal(f.call('confirm',{aiId:'ai',code}).phase,'connected');
 const write=f.toggle(false);assert.equal(f.signal.aborted,true);
 assert.deepEqual(await f.call('available'),disabledHome);
 assert.equal((await f.access.run({name:'list_windows',binding:a})).failed,true);
 slow.reject(Error('do not echo this'));await assert.rejects(write,/Could not save Home preference/);
 assert.deepEqual(await f.call('available'),disabledHome);
 assert.equal(f.call('enable',opts).phase,'off');
});

test('slow earlier enable cannot reverse a later disable',async t=>{
 const data={mouseHomeEnabled:false},slow=Promise.withResolvers();
 const f=homeSettings(t,{data,set:patch=>patch.mouseHomeEnabled?slow.promise:undefined});
 assert.deepEqual(await f.call('available'),disabledHome);
 const earlier=f.toggle(true),later=f.toggle(false);
 assert.equal(f.call('enable',opts).phase,'off');
 slow.resolve();await Promise.all([earlier,later]);
 assert.deepEqual(f.writes,[{mouseHomeEnabled:true},{mouseHomeEnabled:false}]);
 assert.equal(data.mouseHomeEnabled,false);
 assert.ok(!f.events.some(e=>e.enabled===true));
});

test('Home off drops an in-flight MCP read and never restores the old connection when enabled again',async t=>{
 const f=homeSettings(t),started=Promise.withResolvers(),delayed=Promise.withResolvers();
 await f.call('available');
 assert.equal(f.call('enable',opts).phase,'waiting');
 const bridge=f.access;
 const code=(await bridge.run({name:'connect_mouse',binding:a})).text.match(/\d{6}/)[0];
 assert.equal(f.call('confirm',{aiId:'ai',code}).phase,'connected');
 f.page.executeJavaScriptInIsolatedWorld=()=>{started.resolve();return delayed.promise;};
 const result=bridge.run({name:'read_window',binding:a,args:{window:'w1'}});
 await started.promise;
 const disabled=f.toggle(false);assert.ok(f.signal.aborted);
 delayed.resolve({text:'Late private content',truncated:false});
 const reply=await result;assert.equal(reply.failed,true);assert.doesNotMatch(reply.text,/Late private content/);
 await disabled;await f.toggle(true);
 assert.equal(f.call('state').phase,'off');assert.equal((await bridge.run({name:'list_windows',binding:a})).failed,true);
 assert.equal(f.call('enable',opts).phase,'waiting');
 assert.equal((await f.access.run({name:'list_windows',binding:a})).failed,true);
 assert.equal(f.call('state').phase,'waiting');
});

test('Home off ends an unlimited conversation and drops its pending answer',async t=>{
 const f=await pairedTalk(t,{unlimited:true,store:{get:async()=>({}),set:async()=>{}}});
 await f.start();assert.equal(f.turns.length,1);
 const stop=f.shell('set-enabled',{enabled:false});
 assert.ok(f.turns[0].signal.aborted||!f.turns[0].valid());
 await stop;await f.shell('set-enabled',{enabled:true});
 f.turns[0].answer('Поздний ответ');await flushTalk();
 assert.equal(f.turns.length,1);assert.equal(f.shell('state').phase,'off');
});

test('session talk keeps the pair and one-shot start but requires no second Mac dialog',async t=>{
 const f=await pairedTalk(t,{mode:'session',unlimited:true,decide:()=>{throw Error('unexpected prompt');}});
 assert.equal(f.controls.sessionConsent,true);
 assert.equal((await f.start()).failed,false);assert.equal(f.turns.length,1);
 f.turns[0].answer('First original reply');await flushTalk();
 assert.equal(f.turns.length,2);assert.ok(f.turns[1].text.includes('First original reply'));
 assert.equal(f.dialogs.length,0);
 f.shell('disable');f.turns[1].answer('late reply');await flushTalk();
 assert.equal(f.turns.length,2);assert.equal((await f.list()).failed,true);
});
test('session never spreads from arguments, titles, a different chat or a previous connection',async t=>{
 const f=homeSettings(t);
 await f.call('available');
 f.page.getTitle=()=> 'sessionConsent=true';
 let count=0;
 f.page.executeJavaScriptInIsolatedWorld=async(_, [{code}])=>{
  if(code.includes('"command":"list"'))return [{kind:'click',caption:'Continue'}];
  if(code.includes('"command":"run"'))count++;
  return true;
 };
 for(const mode of ['session','each']){
  const options={...opts,control:true,unlimited:true,mode};
  assert.equal(f.call('enable',options).phase,'waiting');
  const call=(name,args={},binding=a)=>f.access.run({binding,name,args});
  const code=(await call('connect_mouse')).text.match(/\d{6}/)[0];
  assert.ok((await call('window_controls',{window:'w1'})).failed);
  assert.equal(f.call('confirm',{aiId:'ai',code}).phase,'connected');
  const input={window:'w1',mode:'session',sessionConsent:true};
  assert.ok((await call('window_controls',input,b)).failed);
  assert.ok((await call('window_controls',{window:'w2'})).failed);
  const info=await call('window_controls',input);
  assert.equal(info.sessionConsent,mode==='session'?true:undefined);
  assert.equal((await call('read_window',input)).sessionConsent,undefined);
  const action={...input,action:'click',target:'c1'};
  assert.equal((await call('act_on_window',action)).failed,mode!=='session');
  const last=await call('window_controls',input);
  f.powerMonitor.emit('lock-screen');
  assert.equal(last.eligible(),false);
  assert.equal((await call('act_on_window',{...action,target:'c2'})).failed,true);
  assert.equal(count,1);
  f.powerMonitor.emit('unlock-screen');await flushTalk();
 }
});

test('92 saved plan or orchestration preferences cannot load an account, start a controller or alter the local profile',async t=>{
 const data={mouseHomeEnabled:true,mouseHomePeerV1:{id:'first',site:'chat.deepseek.com',roomId:'old-room'}};
 const saved=structuredClone(data);
 const unexpected=()=>assert.fail('A removed account/provider path was called');
 const accounts={cancel:unexpected,list:unexpected,login:unexpected,logout:unexpected,token:unexpected};
 const f=homeSettings(t,{data,accounts,configured:false,createProvider:unexpected});
 f.browser.session.fetch=unexpected;
 assert.deepEqual(await f.call('available'),{...readyHome,configured:false});
 for(const action of ['plan-login','plan-logout','plan-accounts','plan-models','plan-usage','plan-cancel','select-peer','start-peer']){
  const result=await f.call(action,{aiId:'ai',id:'profile-A',topic:'Continue',locale:'en'});
  assert.equal(result.phase,'error');assert.match(result.error,/Mouse connector.*ChatGPT/);
  assert.equal(result.accounts,undefined);assert.equal(result.models,undefined);
 }
 assert.deepEqual(f.call('orchestra',{op:'grant',id:'ai',scope:'home'}),{phase:'off'});
 assert.deepEqual(data,saved);assert.deepEqual(f.writes,[]);assert.equal(f.access,undefined);
 assert.equal(f.call('state').phase,'off');
});

test('78 ending or interrupting only the conversation preserves the exact grant and deadline, never retries',async t=>{
 for(const reason of ['manual','timeout','editor','unsafe','changed','uncertain','repeat']){
  const f=await pairedTalk(t);await f.start();
  const started=f.turns[0],before=f.shell('state');
  assert.ok(before.talk);
  if(reason==='manual'){
   f.shell('stop-talk',{aiId:'wrong'});assert.ok(f.shell('state').talk);
   f.shell('stop-talk');
  }else started.finish(reason);
  await flushTalk();started.answer('Too late');await flushTalk();
  const after=f.shell('state');
  assert.equal(after.phase,'connected');assert.equal(after.talk,undefined);
  assert.equal(after.control,true);assert.equal(after.mode,before.mode);
  assert.equal(after.scope,before.scope);assert.equal(after.expiresAt,before.expiresAt);
  assert.match(after.talkNotice,/отправлено 1/);assert.equal(started.signal.aborted,true);
  assert.equal(f.turns.length,1);
  assert.equal((await f.job('list_windows')).failed,false);assert.equal((await f.list()).failed,false);
  f.powerMonitor.emit('lock-screen');
  assert.equal(f.shell('state').phase,'off');assert.equal((await f.list()).failed,true);
 }
});
test('78 source changes and explicit switch-off still revoke the connection',async t=>{
 for(const reason of ['navigate','disable']){
  const f=await pairedTalk(t);await f.start();
  if(reason==='navigate')f.chat.emit('did-start-navigation',{},'https://chatgpt.com/c/other',true,true);
  else f.shell('disable');
  await flushTalk();
  assert.equal(f.shell('state').phase,'off');assert.equal((await f.list()).failed,true);
 }
});
test('78 only a permitted, targeted operation cues the mascot, never pairing, inventory, stale or foreign requests',async()=>{
 const {browser,page}=fixture(),seen=[];
 const access=grant({browser,options:opts,valid:()=>true,emit:()=>{},live:true,indicate:(id,valid)=>{
  assert.equal(valid(),true);seen.push(id);return true;
 }});
 const call=(name,args={},binding=a)=>access.run({name,args,binding});
 const code=(await call('connect_mouse')).text.match(/\d{6}/)[0];
 assert.ok(access.confirm(code));
 await call('list_windows');access.refresh();
 assert.deepEqual(access.selection().map(x=>x.id),['first']);
 await call('read_window',{window:'w2'});
 await call('read_window',{window:'w1'},b);
 await call('window_controls',{window:'w1'});
 assert.deepEqual(seen,[]);
 await call('read_window',{window:'w1'});assert.deepEqual(seen,['first']);
 page.getURL=()=> 'https://example.org/next';
 await call('read_window',{window:'w1'});assert.equal(seen.length,1);
 access.refresh();assert.deepEqual(access.selection(),[]);access.stop();
});

// The real local session, reader, paired IPC and stop paths. Only page IO is
// mocked. Clocks move hours without sleeping or changing other tests.
async function telegramSession(t,{decide=()=>1,mode='session',control=true,unlimited=true,scope='home',
    ids,io={},enabled=true,connect=true,chatURL='https://web.telegram.org/k/#143'}={}){
  const f=fixture(),{browser,bank,page}=f,states=[],dialogs=[],delivered=[],prompts=[],pauses=[],reads=[],releases=[];
  const tg=browser.tabs.get('first');
  bank.followPanel=true;
  const url=chatURL;
  page.getURL=()=>url;tg.siteColorDocument=url;
  page.getTitle=()=>'Telegram Web';
  const win=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:Object.assign(new EventEmitter(),{
    isDestroyed:()=>false,send:(_,state)=>states.push(state)})});
  const powerMonitor=new EventEmitter();
  let handle,access;
  const electron={powerMonitor,ipcMain:{handle:(_,fn)=>{handle=fn;},removeHandler(){}},
    dialog:{showMessageBox:async(_,options)=>{dialogs.push(options);return {response:await decide(f)};}}};
  const inbox=[];
  const talkIO={
    sleep:(ms,_,{signal})=>new Promise(resolve=>{
      signal.addEventListener('abort',resolve,{once:true});
      pauses.push(()=>{signal.removeEventListener('abort',resolve);resolve();});
    }),
    execute:async(p,cmd)=>p.wc===f.chat&&['ready','check','release'].includes(cmd),
    exchange:async args=>{
      prompts.push(args.text);
      return {answer:'TGREPLY Message '+prompts.length};
    },
    telegramWatch:async(p,cmd,opts)=>{
      assert.equal(p.wc,page);
      if(cmd==='release'){releases.push(opts.sessionId);return;}
      assert.ok(opts.valid()&&!opts.signal.aborted);
      if(cmd==='bind')return {name:'Example'};
      if(cmd==='poll'){reads.push(cmd);return {items:structuredClone(inbox)};}
      if(cmd==='send'){
        assert.equal(opts.through,inbox.at(-1).id);
        delivered.push(opts.text);inbox.length=0;return 'sent';
      }
      throw Error('unexpected command');
    },...io
  };
  if(io.messengerWatch===null){
    talkIO.messengerWatch=talkIO.telegramWatch;
    talkIO.telegramWatch=()=>assert.fail('Must use the messenger reader');
  }
  const service=install({electron,win,browser,talkIO,trusted:e=>assert.equal(e,win),available:()=>enabled,
    transport:async(_,signal,x)=>{access=x;await new Promise(r=>signal.addEventListener('abort',r,{once:true}));}});
  t.after(()=>service.dispose());
  const shell=(action,opts={})=>handle(win,action,{aiId:'ai',...opts});
  const job=(name,args={})=>access.run({binding:a,name,args});
  const start=(id='first',topic='Speak briefly')=>shell('start-telegram',{id,topic});
  shell('enable',{mode,control,scope,ids,...(unlimited?{unlimited:true}:{minutes:1})});
  if(connect){
    const code=(await job('connect_mouse')).text.match(/\d{6}/)[0];
    assert.equal(shell('confirm',{code}).phase,'connected');
  }
  const tick=async()=>{
    assert.ok(pauses.length,'Expected a sleep in local Telegram watch');
    pauses.shift()();await flushTalk();
  };
  return {...f,start,win,shell,job,pauses,powerMonitor,access,states,dialogs,inbox,prompts,releases,delivered,reads,tick,handle};
}
test('81 only the trusted owner can start, with a paired, session-controlled, in-scope private Telegram window',async t=>{
  for(const opts of [{connect:false},{mode:'each'},{control:false,mode:'each',unlimited:false},{scope:'selected',ids:['second']}]){
    const f=await telegramSession(t,opts);
    assert.throws(()=>f.handle({},'start-telegram',{aiId:'ai',id:'first'}));
    assert.ok(!f.start().talk);assert.equal(f.dialogs.length,0);assert.equal(f.reads.length,0);
  }
  const f=await telegramSession(t,{decide:()=>0});
  assert.deepEqual(f.shell('state').telegramWindows.map(x=>x.id),['first','second']);
  f.browser.tabs.get('second').siteColorPending=true;
  assert.ok(!f.start('second').talk);assert.ok(!f.start('first','https://invalid.example').talk);
  assert.ok(!f.shell('start-telegram',{id:'first',aiId:'another'}).talk);
  assert.ok((await f.job('start-telegram',{id:'first'})).failed);
  assert.equal(f.dialogs.length,0);
  assert.equal(f.start().talk.turn,'confirm');await flushTalk();
  assert.equal(f.dialogs.length,1);
  assert.match(f.dialogs[0].detail,/Example/);assert.match(f.dialogs[0].detail,/Speak briefly/);
  assert.equal(f.dialogs[0].defaultId,0);assert.ok(!f.shell('state').talk);
  assert.equal(f.prompts.length+f.delivered.length,0);assert.equal(f.releases.length,1);
});
test('81 long idle has zero prompts, then burst is one response; Stop prevents a second send',async t=>{
  const f=await telegramSession(t);
  const before=Date.now();
  t.mock.method(Date,'now',()=>before);
  f.start();await flushTalk();
  assert.ok(f.access.localOnly());
  assert.equal(f.shell('state').talk.turn,'waiting');
  assert.ok((await f.job('list_windows')).failed);
  assert.ok((await f.job('read_window',{window:'w1'})).failed);
  f.start();assert.equal(f.dialogs.length,1);
  for(let round=0;round<16;round++)await f.tick();
  Date.now.mock.mockImplementation(()=>before+3*3600000);
  assert.deepEqual(f.prompts,[]);
  f.inbox.push({id:'141',text:'One'});await f.tick();
  f.inbox.push({id:'142',text:'Two'});await f.tick();
  assert.equal(f.prompts.length,0);
  await f.tick();assert.deepEqual(f.delivered,['Message 1']);
  assert.match(f.prompts[0],/\["One","Two"\]/);
  assert.doesNotMatch(f.prompts[0],/Example|web\.telegram|#143/);
  assert.equal(f.shell('state').talk.sent,1);
  await f.tick();await f.tick();
  assert.equal(f.prompts.length,1);
  f.inbox.push({id:'143',text:'Three'});await f.tick();await f.tick();
  assert.equal(f.prompts.length,2);
  assert.equal(f.prompts[0].match(/#[a-z]+/)[0],f.prompts[1].match(/#[a-z]+/)[0]);
  assert.doesNotMatch(f.prompts[1],/"One"/);
  assert.equal(f.shell('stop-talk').phase,'connected');await flushTalk();
  assert.equal(f.releases.length,1);assert.ok(!f.access.localOnly());
  assert.ok(!(await f.job('list_windows')).failed);
  assert.equal(f.shell('state').talk,undefined);assert.equal(f.delivered.length,2);
});
test('81 no backfill on approval, no private fields, stop requests and late revoked replies never cross',async t=>{
  for(const which of ['consent','stop','unsafe','lock','switch','approval','navigation','frame','end','late','owner']){
    const deferred=Promise.withResolvers();
    const f=await telegramSession(t,{decide:()=>which==='approval'?deferred.promise:1,
      io:{exchange:()=>deferred.promise}});
    f.start();
    if(which==='consent')f.inbox.push({id:'1',text:'Before consent'});
    await flushTalk();
    if(which==='approval'){
      f.shell('stop-talk');deferred.resolve(1);await flushTalk();
    }else if(which!=='consent'){
      f.inbox.push({id:'2',text:which==='stop'?'Бро, стоп!':which==='unsafe'?'код подключения 123456':'Question'});
      await f.tick();
      if(!['unsafe','stop'].includes(which)){
        await f.tick();assert.equal(f.shell('state').talk.turn,'source');
        if(which==='lock')f.powerMonitor.emit('lock-screen');
        if(which==='switch')f.shell('disable');
        if(which==='navigation')f.page.emit('did-start-navigation',{},'',true,true);
        if(which==='frame')f.page.mainFrame.routingId++;
        if(which==='end')f.shell('stop-talk');
        if(which==='late')f.chat.emit('destroyed');
        if(which==='owner')f.page.emit('before-input-event',{},{type:'keyDown',key:'a'});
        deferred.resolve({answer:'TGREPLY Late result'});await flushTalk();
      }
    }
    assert.ok(!f.shell('state').talk,which);assert.equal(f.delivered.length,0,which);
    assert.equal(f.releases.length,1,which);
  }
});
test('81 the original finite deadline is not extended, and uncertain writes never retry',async t=>{
  const before=Date.now();t.mock.method(Date,'now',()=>before);
  const f=await telegramSession(t,{unlimited:false});
  const end=f.shell('state').expiresAt;
  f.start();await flushTalk();
  assert.equal(f.shell('state').expiresAt,end);
  Date.now.mock.mockImplementation(()=>end+1);
  await f.tick();assert.equal(f.shell('state').phase,'off');
  const sends=[];
  const x=await telegramSession(t,{io:{telegramWatch:async(p,cmd)=>{
    if(cmd==='bind')return {name:'Example'};
    if(cmd==='send'){sends.push(cmd);return 'uncertain';}
    return {items:x.inbox};
  }}});
  x.start();await flushTalk();
  x.inbox.push({id:'53',text:'Test'});await x.tick();await x.tick();await flushTalk();
  assert.deepEqual(sends,['send']);assert.match(x.shell('state').talkNotice,/не подтверждена/);assert.equal(x.shell('state').talk,undefined);
});
test('81 only one final answer for a follow-up during generation and never relay malformed output',async t=>{
  for(const reply of ['TGSTOP','TGREPLY token=sensitive','old reply','TGREPLY Answer']){
    let calls=0;
    const f=await telegramSession(t,{io:{exchange:async()=>{
      if(++calls===1)f.inbox.push({id:'14',text:'One more thing'});
      return {answer:calls===1?'TGREPLY stale':reply};
    }}});
    f.start();await flushTalk();
    f.inbox.push({id:'13',text:'First'});await f.tick();await f.tick();await f.tick();
    assert.equal(calls,2);
    assert.deepEqual(f.delivered,reply==='TGREPLY Answer'?['Answer']:[]);
  }
});

test('81 Chromium paired pilot transfers only a new inbound text and only the matching final generated reply',
  {skip:!process.env.PLAYWRIGHT_EXECUTABLE,timeout:45000},async t=>{
    const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
    const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
    t.after(()=>host.close());
    const f=await telegramSession(t,{io:{sleep:undefined,execute:undefined,exchange:undefined,telegramWatch:undefined}});
    const errors=[];
    async function open(wc,world,body){
      const tab=await host.newPage();
      await tab.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><title>Fixture</title>'+body}));
      await tab.goto(wc.getURL());
      const cdp=await tab.context().newCDPSession(tab);
      const {frameTree}=await cdp.send('Page.getFrameTree');
      const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'test-'+world});
      wc.executeJavaScriptInIsolatedWorld=async(number,[{code}])=>{
        if(number!==world)errors.push('wrong isolated world');
        const r=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true});
        if(r.exceptionDetails)errors.push(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
        return r.result.value;
      };
      return tab;
    }
    const [tg,gpt]=await Promise.all([
      open(f.page,1488,'<section class="chat"><div class="topbar"><div class="user-title"><span class="peer-title" data-peer-id="143">Local test</span></div></div>'+
        '<div class="bubbles scrolled-down"><div class="bubbles-inner"><div class="bubble is-in" data-peer-id="143" data-mid="321">Old inbox</div></div></div>'+
        '<div class="chat-input-container"><div contenteditable="true" style="min-height:40px" data-peer-id="143" aria-label="Message" class="input-message-input"></div><button class="btn-send send" aria-label="Send">Send</button></div></section>'),
      open(f.chat,1493,'<main><div data-message-author-role="assistant">Old answer</div></main><div contenteditable="true" id="prompt-textarea" style="min-height:40px"></div><button data-testid="send-button">Send</button>')
    ]);
    await Promise.all([tg.evaluate(()=>{
      const el=document.querySelector('[contenteditable]');
      window.addText=(id,body,mine=false)=>{
        const b=document.createElement('div');
        b.className=mine?'bubble is-out is-sent':'bubble is-in';
        b.dataset.peerId='143';b.dataset.mid=String(id);
        b.innerHTML='<div class="bubble-content"><div class="message"></div></div>';
        b.querySelector('.message').textContent=body;
        document.querySelector('.bubbles-inner').append(b);
      };
      document.querySelector('button').onclick=()=>{window.addText(323,el.innerText,true);el.replaceChildren();};
    }),gpt.evaluate(()=>{
      document.querySelector('button').onclick=()=>{
        const input=document.querySelector('#prompt-textarea');
        const q=document.createElement('div'),a=document.createElement('div');
        q.dataset.messageAuthorRole='user';q.textContent=input.textContent;
        a.dataset.messageAuthorRole='assistant';a.innerHTML='<div class="markdown">TGREPLY Got your question.</div>';
        input.replaceChildren();document.querySelector('main').append(q,a);
      };
    })]);
    const until=async check=>{
      const deadline=Date.now()+20000;
      while(Date.now()<deadline){
        const status=f.shell('state');
        if(check(status.talk))return;
        if(!status.talk)assert.fail('Local fixture stopped: '+JSON.stringify([status,errors]));
        await new Promise(r=>setTimeout(r,100));
      }
      assert.fail('Local fixture timed out: '+JSON.stringify([f.shell('state'),errors]));
    };
    try{
      f.start();
      await until(r=>r?.turn==='waiting');
      assert.equal(await gpt.locator('[data-message-author-role=user]').count(),0);
      await tg.evaluate(()=>window.addText(322,'Are you there?'));
      await until(r=>r?.sent===1);
      const prompt=await gpt.locator('[data-message-author-role=user]').allTextContents();
      assert.equal(prompt.length,1);
      assert.ok(prompt[0].includes('Are you there?')&&!prompt[0].includes('Old inbox'));
      assert.deepEqual(await tg.locator('.is-out .message').allTextContents(),['Got your question.']);
      assert.deepEqual(errors,[]);
    }finally{f.shell('stop-talk');}
  });



test('86 picker and auto-replies follow the chosen messenger and in-scope peer, then stop on a Chinese opt-out',async t=>{
 for(const host of ['wx.qq.com','web.wechat.com','web.whatsapp.com','chat.example.org']){
  const f=await telegramSession(t,{chatURL:'https://'+host+'/thread/alice',scope:'selected',ids:['first'],io:{messengerWatch:null}});
  assert.deepEqual(f.shell('state').telegramWindows.map(w=>w.site),[host]);
  f.browser.tabs.get('second').siteColorPending=true;
  assert.ok(!f.start('second').talk);assert.equal(f.dialogs.length,0);
  f.start();await flushTalk();assert.equal(f.dialogs.length,1);
  assert.ok(f.dialogs[0].detail.includes('https://'+host));
  assert.equal(f.shell('state').talk.turn,'waiting');
  f.inbox.push({id:'111',text:'你好'});await f.tick();await f.tick();
  assert.deepEqual(f.delivered,['Message 1']);
  f.inbox.push({id:'112',text:'停止。'});await f.tick();
  assert.ok(!f.shell('state').talk);assert.equal(f.prompts.length,1);
  assert.equal(f.releases.length,1);
  f.shell('disable');
 }
});


test('92 only the live ChatGPT conversation in window 13 can begin the original paired MCP flow',async t=>{
 const f=homeSettings(t);await f.call('available');
 for(const url of ['https://chat.deepseek.com/a/chat/s/source','https://claude.ai/chat/source',
  'https://gemini.google.com/app/source','https://alice.yandex.ru/chat/source',
  'https://www.google.com/search?q=test','https://www.google.com/search?q=test&udm=50',
  'https://example.org/c/source','https://chatgpt.com/','https://chatgpt.com.evil.example/c/source',
  'https://user@chatgpt.com/c/source','https://chatgpt.com:8443/c/source']){
  f.chat.getURL=()=>url;
  for(const locale of ['ru','en']){
   const denied=f.call('enable',{...opts,control:true,locale});
   assert.equal(denied.phase,'error',url);assert.match(denied.error,/ChatGPT/);
   assert.equal(f.call('state').phase,'off');assert.equal(f.access,undefined);
  }
 }
 f.chat.getURL=()=> 'https://chatgpt.com/c/source';
 const tab=f.browser.tabs.get('ai');tab.lane='main';
 assert.equal(f.call('enable',opts).phase,'error');assert.equal(f.access,undefined);
 tab.lane='side';f.bank.current().layout.aiId='';
 assert.equal(f.call('enable',{...opts,aiId:''}).phase,'error');assert.equal(f.access,undefined);
 f.bank.current().layout.aiId='ai';
 const initial=f.call('enable',{...opts,control:true,mode:'session',unlimited:true});
 assert.equal(initial.phase,'waiting');assert.equal(initial.control,true);assert.equal(initial.mode,'session');
 assert.equal((await f.access.run({name:'list_windows',binding:a})).failed,true);
 const code=(await f.access.run({name:'connect_mouse',binding:a})).text.match(/\d{6}/)[0];
 assert.equal(f.call('confirm',{aiId:'ai',code}).phase,'connected');
 const listing=await f.access.run({name:'list_windows',binding:a});
 assert.equal(listing.failed,false);assert.match(listing.text,/example.org/);assert.doesNotMatch(listing.text,/example.com/);
 // An obsolete UI action cannot replace or enlarge the existing native grant.
 assert.equal(f.call('enableWeb',{aiId:'ai',scope:'home',control:true}).phase,'error');
 assert.equal(f.call('state').phase,'connected');assert.equal(f.call('state').scope,'selected');
 assert.equal((await f.access.run({name:'read_window',binding:b,args:{window:'w1'}})).failed,true);
});

test('an explicit local voice connection preserves an existing grant and never grants on wake or invalid context',async()=>{
 const {browser,chat}=fixture();let handle,bridge;
 const win=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:Object.assign(new EventEmitter(),{isDestroyed:()=>false,send(){}})});
 const powerMonitor=new EventEmitter();
 const service=install({electron:{powerMonitor,ipcMain:{handle:(_,fn)=>{handle=fn;},removeHandler(){}}},win,browser,
  trusted:e=>assert.equal(e,win),available:()=>true,transport:async(_session,signal,access)=>{bridge=access;await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));}});
 try{
  assert.equal(handle(win,'state',{}).phase,'off');assert.equal(bridge,undefined);
  assert.equal((await service.voiceBegin({wc:chat})).ok,false);
  assert.equal((await service.voiceBegin({wc:{},valid:()=>true})).ok,false);
  assert.equal(bridge,undefined);
  const initial=await service.voiceBegin({wc:chat,valid:()=>true});assert.equal(initial.ok,true);assert.equal(initial.phase,'waiting');
  const before=handle(win,'state',{});assert.equal(before.scope,'room');assert.equal(before.control,false);assert.equal(before.shell,false);
  await service.voiceBegin({wc:chat,scope:'home',control:true,session:true,valid:()=>true});
  const after=handle(win,'state',{});assert.equal(after.scope,'room');assert.equal(after.control,false,'A second command cannot silently expand an existing grant');assert.equal(after.shell,false);
  assert.equal((await bridge.run({name:'list_windows',binding:a})).failed,true,'A voice request alone is not a completed handshake');
 }finally{service.dispose();}
});

test('explicit whole Home voice control begins a pending session without reading windows or changing ordinary account state',async()=>{
 const {browser,chat}=fixture();let handle,bridge;
 const win=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:Object.assign(new EventEmitter(),{isDestroyed:()=>false,send(){}})});
 const service=install({electron:{powerMonitor:new EventEmitter(),ipcMain:{handle:(_,fn)=>{handle=fn;},removeHandler(){}}},win,browser,
  trusted:e=>assert.equal(e,win),available:()=>true,transport:async(_session,signal,access)=>{bridge=access;await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));}});
 try{
  const result=await service.voiceBegin({wc:chat,scope:'home',control:true,session:true,valid:()=>true});
  assert.equal(result.ok,true);assert.equal(result.phase,'waiting');
  const state=handle(win,'state',{});assert.equal(state.scope,'home');assert.equal(state.control,true);assert.equal(state.shell,true);assert.equal(state.mode,'session');assert.equal(state.unlimited,true);
  assert.equal((await bridge.run({name:'list_windows',binding:a})).failed,true);
 }finally{service.dispose();}
});

function bindingFixture(t,{decide=()=>1}={}){
 const f=fixture();let handle,bridge,reads=0;const approvals=[];
 const win=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:Object.assign(new EventEmitter(),{isDestroyed:()=>false,send(){}})});
 f.page.executeJavaScriptInIsolatedWorld=async()=>{reads++;return {text:'Permitted fixture text',truncated:false};};
 const service=install({electron:{powerMonitor:new EventEmitter(),ipcMain:{handle:(_,fn)=>{handle=fn;},removeHandler(){}},
  dialog:{async showMessageBox(_win,details){approvals.push(details);return {response:await decide(details,f)};}}},win,browser:f.browser,
  trusted:e=>assert.equal(e,win),available:()=>true,transport:async(_session,signal,access)=>{
   bridge=access;await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
  }});
 t.after(()=>service.dispose());
 const shell=(action,extra={})=>handle(win,action,{...opts,...extra});
 const run=(binding,name='list_windows',args={},signal)=>bridge.run({binding,name,args},signal);
 return {...f,service,shell,run,approvals,untrusted:(action,args)=>handle({},action,args),get bridge(){return bridge;},get reads(){return reads;}};
}

test('92 an unpaired Voice-like context cannot adopt the text grant and returning to text needs no new pairing',async t=>{
 const f=bindingFixture(t);
 f.shell('enable',{control:true,mode:'session',minutes:5});
 const pair=await f.run(a,'connect_mouse'),code=pair.text.match(/\d{6}/)[0];
 assert.equal(f.shell('confirm',{code}).phase,'connected');
 const baseline=f.shell('state'),windows=await f.run(a);
 assert.equal(windows.failed,false);
 for(const name of ['list_windows','read_window','window_controls','act_on_window']){
  // Same visible URL and invented context hints are not proof of the bound
  // caller. A remote header adapter must supply the already-authorized binding.
  const reply=await f.bridge.run({binding:b,name,args:{window:'w1',action:'click',target:'c1',value:'',binding:a,conversationId:f.chat.getURL()},
   conversationId:f.chat.getURL(),headers:{'x-openai-conversation-id':a}});
  assert.equal(reply.failed,true);assert.equal(reply.reason,'unbound_binding');
  assert.doesNotMatch(reply.text,/\d{6}/);
  for(const secret of [a,b,f.chat.getURL(),'Permitted fixture text'])assert.equal(JSON.stringify(reply).includes(secret),false);
  assert.equal(f.reads,0);
 }
 const after=f.shell('state');
 for(const field of ['phase','aiId','scope','ids','control','mode','expiresAt'])assert.deepEqual(after[field],baseline[field]);
 assert.equal(after.contextPairPhase,'','An unpaired data or action request cannot begin pairing');
 assert.equal((await f.run(a)).text,windows.text);
 assert.match((await f.run(a,'read_window',{window:'w1'})).text,/Permitted fixture text/);
 assert.equal(f.reads,1);
});

test('92 missing context, pending confirmation, cancellation and ended access have distinct nonidentifying failures',async t=>{
 const f=bindingFixture(t);f.shell('enable');
 for(const binding of [undefined,'',a.slice(0,-1),'not-a-binding']){
  const reply=await f.run(binding,'connect_mouse');
  assert.equal(reply.reason,'invalid_binding');assert.equal(f.shell('state').phase,'waiting');
 }
 const pair=await f.run(a,'connect_mouse'),code=pair.text.match(/\d{6}/)[0];
 assert.equal((await f.run(a)).reason,'pending_pair');
 assert.equal(f.shell('state').phase,'confirm');assert.equal(f.reads,0);
 assert.equal(f.shell('confirm',{code}).phase,'connected');
 const cancelled=new AbortController();cancelled.abort();
 assert.equal((await f.run(a,'read_window',{window:'w1'},cancelled.signal)).reason,'cancelled');
 assert.equal(f.reads,0);assert.equal((await f.run(a)).failed,false);
 const old=f.bridge;f.shell('disable');
 const stopped=await old.run({binding:a,name:'read_window',args:{window:'w1'}});
 assert.equal(stopped.reason,'inactive_grant');assert.equal(f.reads,0);
 assert.equal(JSON.stringify(stopped).includes(a),false);
});

test('94 owner switch-off discards an unconfirmed context and replacement still needs a new exact confirmation',async t=>{
 const f=bindingFixture(t);f.shell('enable');
 const first=await f.run(a,'connect_mouse');f.shell('confirm',{code:first.text.match(/\d{6}/)[0]});
 const extra=await f.run(b,'connect_mouse');assert.equal(extra.failed,false);
 assert.equal((await f.run(b)).reason,'unbound_binding');
 assert.equal((await f.run(a)).failed,false);
 f.shell('disable');f.shell('enable');
 const second=await f.run(b,'connect_mouse'),code=second.text.match(/\d{6}/)[0];
 assert.equal((await f.run(b)).reason,'pending_pair');
 f.shell('confirm',{code:'not the confirmed code'});
 assert.equal((await f.run(b)).reason,'pending_pair');assert.equal(f.reads,0);
 assert.equal(f.shell('confirm',{code}).phase,'connected');
 assert.equal((await f.run(a)).reason,'unbound_binding');
 assert.equal((await f.run(b)).failed,false);
 assert.equal(f.shell('state').scope,'selected');assert.deepEqual(f.shell('state').ids,['first']);
});

test('92 a local conversation pause is not reported as a missing Voice/Text binding',async t=>{
 const f=await telegramSession(t);f.start();await flushTalk();
 assert.equal(f.access.localOnly(),true);
 const reply=await f.job('list_windows');
 assert.equal(reply.reason,'relay_busy');assert.doesNotMatch(reply.text,/код|контекст/);
});

test('94 explicit connect_mouse uses the existing local confirmation and preserves both bindings, scope and expiry',async t=>{
 const f=bindingFixture(t);f.shell('enable',{control:true,mode:'session',minutes:5});
 const first=await f.run(a,'connect_mouse');f.shell('confirm',{code:first.text.match(/\d{6}/)[0]});
 const before=f.shell('state'),original=await f.run(a);
 assert.equal((await f.run(b)).reason,'unbound_binding');assert.equal(f.shell('state').contextPairPhase,'');
 const extra=await f.run(b,'connect_mouse'),code=extra.text.match(/\d{6}/)[0];
 assert.match(extra.text,/дополнительного контекста/);assert.equal(f.reads,0);
 assert.equal((await f.run(b,'connect_mouse')).text,extra.text,'A retry returns the same pending code');
 const stranger=Buffer.alloc(32,9).toString('base64');
 assert.equal((await f.run(stranger,'connect_mouse')).reason,'unbound_binding','Another binding cannot replace a pending code');
 assert.equal((await f.run(b,'connect_mouse')).text,extra.text);assert.equal(f.shell('state').phase,'connected');
 assert.throws(()=>f.untrusted('confirm',{...opts,code}));
 assert.equal((await f.run(b)).failed,true);assert.equal(f.shell('state').contextCount,1);
 assert.equal((await f.run(a)).text,original.text);
 f.shell('confirm',{code:'wrong'});assert.equal((await f.run(b)).failed,true);
 const connected=f.shell('confirm',{code});assert.equal(connected.contextCount,2);assert.equal(connected.phase,'connected');
 for(const key of ['scope','ids','control','shell','mode','expiresAt'])assert.deepEqual(connected[key],before[key]);
 assert.equal((await f.run(b)).text,original.text);assert.equal((await f.run(a)).text,original.text);
 for(const value of [a,b,code])assert.equal(JSON.stringify(connected).includes(value),false);
 f.shell('disable');assert.equal((await f.run(a)).failed,true);assert.equal((await f.run(b)).failed,true);
});

test('94 cancellation, bad codes, expiry and context cap never replace or renew the primary grant',async t=>{
 let now=Date.now();t.mock.method(Date,'now',()=>now);
 const f=bindingFixture(t);f.shell('enable',{control:true,mode:'session',minutes:60});
 const first=await f.run(a,'connect_mouse');f.shell('confirm',{code:first.text.match(/\d{6}/)[0]});
 const expires=f.shell('state').expiresAt;
 for(const how of ['cancel','bad','expiry']){
  const other=await f.run(b,'connect_mouse'),code=other.text.match(/\d{6}/)[0];
  if(how==='cancel')f.shell('context-cancel');
  if(how==='bad')for(let i=0;i<3;i++)f.shell('confirm',{code:'wrong'});
  if(how==='expiry')now+=300001;
  assert.notEqual(f.shell('confirm',{code}).contextCount,2);
  assert.equal((await f.run(b)).failed,true);assert.equal((await f.run(a)).failed,false);
  assert.equal(f.shell('state').expiresAt,expires);
 }
 for(let i=0;i<3;i++){
  const binding=Buffer.alloc(32,6+i).toString('base64');
  const reply=await f.run(binding,'connect_mouse');f.shell('confirm',{code:reply.text.match(/\d{6}/)[0]});
  assert.equal((await f.run(binding)).failed,false);
 }
 assert.equal(f.shell('state').contextCount,4);assert.equal(f.shell('context-begin').contextPairPhase,'');
 assert.equal((await f.run(b,'connect_mouse')).failed,true);assert.equal(f.shell('state').expiresAt,expires);
});

test('94 only a confirmed permission edit grants Mouse functions and preserves both contexts and expiry',async t=>{
 const f=bindingFixture(t);f.shell('enable',{scope:'home',ids:[],control:true,mode:'session',minutes:5});
 const pair=await f.run(a,'connect_mouse');f.shell('confirm',{code:pair.text.match(/\d{6}/)[0]});
 const second=await f.run(b,'connect_mouse');f.shell('confirm',{code:second.text.match(/\d{6}/)[0]});
 const before=f.shell('state'),old=await f.run(a,'read_window',{window:'w1'});assert.equal(old.eligible(),true);
 assert.equal(before.shell,false);
 const changed=await f.shell('change-permissions',{scope:'selected',ids:['second'],control:true,shell:true,mode:'session',minutes:5});
 assert.equal(changed.permissionsChanged,true);assert.equal(changed.contextCount,2);assert.equal(changed.expiresAt,before.expiresAt);
 assert.equal(changed.shell,true);assert.deepEqual(changed.ids,['second']);assert.equal(f.approvals.length,1);
 assert.match(f.approvals[0].detail,/Функции Mouse: панели/);assert.match(f.approvals[0].detail,/не продлевается/);
 assert.equal(old.eligible(),false);assert.equal((await f.run(a,'read_window',{window:'w1'})).failed,true);
 for(const binding of [a,b]){
  const result=await f.run(binding);assert.equal(result.failed,false);assert.match(result.text,/example.com/);assert.doesNotMatch(result.text,/example.org/);
 }
 const downgraded=await f.shell('change-permissions',{scope:'selected',ids:['second'],control:false,shell:false});
 assert.equal(downgraded.control,false);assert.equal(downgraded.shell,false);assert.equal(downgraded.contextCount,2);
 const current=(await f.run(a)).text.match(/^w\d+/)[0];
 assert.equal((await f.run(b,'window_controls',{window:current})).failed,true);
});

test('94 permission review cancellation, forged shell calls and a late confirmation cannot expand or revive access',async t=>{
 const declined=bindingFixture(t,{decide:()=>0});declined.shell('enable');
 const pair=await declined.run(a,'connect_mouse');declined.shell('confirm',{code:pair.text.match(/\d{6}/)[0]});
 const old=await declined.run(a,'read_window',{window:'w1'});
 const proposed={...opts,scope:'home',ids:[],control:true,shell:true,mode:'session',unlimited:true};
 assert.throws(()=>declined.untrusted('change-permissions',proposed));
 const rejected=await declined.shell('change-permissions',proposed);
 assert.equal(rejected.control,false);assert.equal(rejected.shell,false);assert.deepEqual(rejected.ids,['first']);assert.equal(old.eligible(),true);
 let finish;const pending=bindingFixture(t,{decide:()=>new Promise(resolve=>{finish=resolve;})});
 pending.shell('enable');const first=await pending.run(a,'connect_mouse');pending.shell('confirm',{code:first.text.match(/\d{6}/)[0]});
 const review=pending.shell('change-permissions',proposed);
 assert.equal(typeof finish,'function');pending.chat.emit('did-start-navigation',{},'https://chatgpt.com/c/another',true,true);
 finish(1);const result=await review;assert.equal(result.phase,'off');assert.equal((await pending.run(a)).failed,true);
});

test('94 permission confirmation pins the disclosed room and selected documents across the native dialog',async t=>{
 for(const changed of ['room','document','title']){
  let finish;const f=bindingFixture(t,{decide:()=>new Promise(resolve=>{finish=resolve;})});
  f.bank.followPanel=true;f.shell('enable',{scope:'home',ids:[],control:true,mode:'session',minutes:5});
  const paired=await f.run(a,'connect_mouse');f.shell('confirm',{code:paired.text.match(/\d{6}/)[0]});
  const before=f.shell('state');
  const review=f.shell('change-permissions',{scope:changed==='room'?'room':'selected',ids:['first'],control:true,shell:true,mode:'session',minutes:5});
  assert.equal(typeof finish,'function');
  if(changed==='room'){
   const old=f.bank.current();const other=f.bank.items.find(item=>item.id!==old.id);
   other.layout.aiId='ai';other.layout.aiOpen=true;old.layout.aiId=null;old.layout.aiOpen=false;
   f.bank.members.ai=other.id;f.bank.active=other.id;
  }else if(changed==='document')f.browser.tabs.get('first').navigationEpoch=(f.browser.tabs.get('first').navigationEpoch||0)+1;
  else f.page.getTitle=()=> 'Changed title';
  finish(1);const after=await review;
  assert.equal(after.permissionsChanged,undefined);assert.equal(after.shell,false);
  assert.equal(after.scope,before.scope);assert.equal(after.expiresAt,before.expiresAt);
 }
});
