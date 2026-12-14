'use strict';
// Synthetic sites only. Exercise the real trusted IPC, native scope, runner
// and isolated editor. No provider API, connector enrollment or live chats.
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {DesktopBank}=require('./mouse-desktops.cjs');
const {install}=require('./mouse-home-access.cjs');

const browserTest={skip:!process.env.PLAYWRIGHT_EXECUTABLE};
const cases={
 DeepSeek:['https://chat.deepseek.com/a/chat/s/window13',
  '<main></main><section><textarea id="chat-input" placeholder="Message DeepSeek"></textarea></section>'],
 Alice:['https://alice.yandex.ru/chat/11111111-2222-4000-8000-000000000000/',
  '<main data-testid="alice-chat"></main><div class="AliceInput"><div class="AliceInput-TextareaWrapper">'+
  '<textarea data-testid="inputbase-textarea" placeholder="Спросите о чём угодно"></textarea></div>'+
  '<div class="AliceInput-Controls"><button type="button" data-testid="oknyx" aria-label="Алиса, начни слушать">●</button></div></div>'],
 Google:['https://www.google.com/search?q=weather&udm=50&hl=ru',
  '<main data-conversation-id="abc"><form data-composer role="search"><textarea placeholder="Задайте вопрос"></textarea>'+
  '<button type="button" aria-label="Отправить">→</button></form></main>']
};
async function within(task,ms=15000){
 let timer;
 try{return await Promise.race([task,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Fixture deadline')),ms);})]);}
 finally{clearTimeout(timer);}
}
async function openBrowser(t){
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>host.close());return host;
}
async function openChat(host,name){
 const [url,body]=cases[name],page=await host.newPage();
 await page.route('**/*',route=>route.request().url()===url?route.fulfill({contentType:'text/html; charset=utf-8',
  body:'<!doctype html><style>textarea{width:480px;height:70px}button{width:44px;height:44px}article,user-query,model-response{display:block}</style>'+body}):route.abort());
 await page.goto(url);
 await page.evaluate(name=>{
  const main=document.querySelector('main'),editor=document.querySelector('textarea'),button=document.querySelector('button');
  function append(user,text){
   const row=document.createElement(name==='Google'?(user?'user-query':'model-response'):'article');
   if(name==='DeepSeek'){
    row.className='ds-message';
    if(!user)row.innerHTML='<div class="ds-markdown"></div>';
   }else if(name==='Alice'){
    row.dataset.testid='alice-chat-message';
    row.innerHTML=user?'<div class="MessageBubble-UserRequest"></div>':'<div class="AliceTextBubble"></div>';
   }
   (row.lastElementChild||row).textContent=text;
   main.insertBefore(row,main.querySelector('form'));
  }
  append(true,'Что видишь?');
  append(false,'{"mouse":"00000000000000000000000000000000","action":"list_windows","args":{}}');
  window.sent=[];
  const send=()=>{
   if(name==='Alice'&&button.getAttribute('aria-label')!=='Отправить')throw Error('Voice button');
   const prompt=editor.value;
   window.sent.push(prompt);append(true,prompt);editor.value='';
   editor.dispatchEvent(new Event('input',{bubbles:true}));
   const token=prompt.match(/Маус ([a-f0-9]{32}) /)?.[1];
   const windowId=prompt.match(/^(w[1-9]\d*) · /m)?.[1];
   append(false,prompt.includes('готова выставка')?'В выбранной доске готова выставка.':
    token&&windowId?'Маус '+token+' читать '+windowId:'Не получил список выбранных окон.');
  };
  if(name==='Alice')editor.oninput=()=>button.setAttribute('aria-label',editor.value?'Отправить':'Алиса, начни слушать');
  if(button)button.onclick=send;
  else editor.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();send();}};
 },name);
 const cdp=await page.context().newCDPSession(page);
 const {frameTree}=await cdp.send('Page.getFrameTree');
 const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'window13-chat'});
 const evaluate=async(world,[{code}],gesture)=>{
  assert.equal(world,1494);assert.equal(gesture,false);
  const result=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true});
  assert.equal(result.exceptionDetails,undefined,result.exceptionDetails?.exception?.description);
  return result.result.value;
 };
 return {page,url,evaluate};
}
async function fixture(t,host,name){
 const {page,url,evaluate}=await openChat(host,name);
 const bank=new DesktopBank(null,{},process.platform==='win32'?'win32':'darwin');
 const browser={privateMode:false,project:'p',tabs:new Map(),session:{fetch:()=>assert.fail('Unexpected network request')},mouseDesktops:{bank,previews:{}}};
 const reads=[],states=[];
 let read=async()=>({text:'Состояние проекта: готова выставка.\npassword: privateValue',truncated:false});
 function pane(id,address,title,lane='main'){
  const slot=browser.tabs.size+1;
  const wc=Object.assign(new EventEmitter(),{session:browser.session,isDestroyed:()=>false,isLoadingMainFrame:()=>false,
   getURL:id==='chat'?()=>page.url():()=>address,getTitle:()=>title,mainFrame:{processId:1,routingId:slot},
   executeJavaScriptInIsolatedWorld:id==='chat'?evaluate:async(world,_scripts,gesture)=>{
    assert.equal(world,1487);assert.equal(gesture,false);reads.push(id);
    assert.equal(id,'selected','A page outside the selected scope was read');return read();
   }});
  const tab={id,project:'p',lane,navigationEpoch:0,siteColorDocument:address,view:{webContents:wc}};
  browser.tabs.set(id,tab);bank.members[id]=bank.active;
  if(lane==='main')bank.current().layout.slots['p'+slot]=id;
  return tab;
 }
 const chat=pane('chat',url,'Receiver itself','side');
 pane('selected','https://selected.example/board?filter=private-query','Выбранная доска');
 pane('hidden','https://hidden.example/','Скрытая доска');
 bank.current().layout.aiId='chat';bank.current().layout.aiOpen=true;
 const powerMonitor=new EventEmitter(),win=Object.assign(new EventEmitter(),{isDestroyed:()=>false,
  webContents:Object.assign(new EventEmitter(),{isDestroyed:()=>false,send:(_channel,state)=>states.push(state)})});
 let handle;
 const electron={powerMonitor,ipcMain:{handle:(_channel,fn)=>{handle=fn;},removeHandler(){}},
  dialog:{showMessageBox:()=>assert.fail('Read-only task requested control consent')}};
 const service=install({browser,win,electron,webAvailable:true,available:()=>true,
  trusted:event=>assert.equal(event,win),createProvider:()=>assert.fail('Unexpected provider API')});
 t.after(async()=>{service.dispose();await page.close();});
 const request=(action,options={})=>handle(win,action,{aiId:'chat',locale:'ru',...options});
 const enable=()=>request('enableWeb',{scope:'selected',ids:['selected'],control:false});
 const ask=()=>request('askWeb',{text:'Расскажи, что готово в выбранной доске.'});
 return {page,bank,browser,chat,reads,states,request,enable,ask,handle,win,setRead:fn=>{read=fn;}};
}

test('90 window 13 DeepSeek, Alice and Google ask through trusted IPC; selected data and drafts remain scoped',browserTest,async t=>{
 const host=await openBrowser(t);
 for(const name of Object.keys(cases))await t.test(name,async sub=>{
  const f=await fixture(sub,host,name);
  const available=await f.request('available');assert.equal(available.configured,false);assert.equal(available.sideWeb,true);
  assert.throws(()=>f.handle({},'enableWeb',{aiId:'chat',scope:'selected',ids:['selected'],control:false}));
  for(const op of ['list','grant'])assert.deepEqual(f.request('orchestra',{op,id:'chat',share:true,scope:'home'}),{phase:'off'});
  assert.equal(await f.page.evaluate(()=>sent.length),0);assert.deepEqual(f.reads,[]);
  const connected=f.enable();assert.equal(connected.phase,'connected',JSON.stringify(connected));assert.equal(connected.web,true);
  assert.equal(f.request('state').phase,'connected');
  assert.equal(await f.page.evaluate(()=>sent.length),0);assert.deepEqual(f.reads,[]);
  const result=await within(f.ask());
  assert.equal(result.phase,'connected');assert.equal(result.task?.phase,'done',JSON.stringify(result));
  assert.equal(result.task.answer,'В выбранной доске готова выставка.');
  const prompts=await f.page.evaluate(()=>sent);assert.equal(prompts.length,2);assert.deepEqual(f.reads,['selected']);
  assert.match(prompts[0],/w1 · .*Выбранная доска.*selected\.example/);assert.doesNotMatch(prompts[0],/готова выставка/);
  assert.match(prompts[1],/готова выставка/);
  for(const prompt of prompts)assert.doesNotMatch(prompt,/hidden\.example|Скрытая доска|private-query|privateValue|Receiver itself|"mouse"\s*:|"action"\s*:/);
  const hub=f.request('hub-state');assert.ok(hub.activity.some(row=>row.label==='Ответ ИИ получен'&&row.phase==='done'));
  assert.doesNotMatch(JSON.stringify(hub.activity),/готова выставка|privateValue|selected\.example/);
  const draft='Мой незавершённый черновик';await f.page.locator('textarea').fill(draft);
  const blocked=await within(f.ask());assert.equal(blocked.task?.phase,'error',JSON.stringify(blocked));
  assert.equal(await f.page.locator('textarea').inputValue(),draft);
  assert.deepEqual(await f.page.evaluate(()=>sent),prompts);assert.deepEqual(f.reads,['selected']);
  assert.equal(f.request('disable').phase,'off');await f.page.locator('textarea').fill('');
  assert.equal((await f.ask()).phase,'off');assert.deepEqual(await f.page.evaluate(()=>sent),prompts);
 });
});

test('90 ordinary main windows cannot enable web access and legacy orchestra is inert',browserTest,async t=>{
 const host=await openBrowser(t),f=await fixture(t,host,'DeepSeek');
 f.chat.lane='main';f.bank.current().layout.slots.p1='chat';
 const rejected=f.enable();assert.equal(rejected.phase,'error');assert.equal(f.request('state').phase,'off');
 for(const op of ['list','grant','shareWindows','task'])assert.deepEqual(f.request('orchestra',{op,id:'chat',share:true,scope:'home'}),{phase:'off'});
 assert.equal((await f.ask()).phase,'off');assert.equal(await f.page.evaluate(()=>sent.length),0);assert.deepEqual(f.reads,[]);
});

test('90 revocation or source navigation prevents a late read from returning to the sidebar chat',browserTest,async t=>{
 const host=await openBrowser(t);
 for(const mode of ['disable','navigate'])await t.test(mode,async sub=>{
  const f=await fixture(sub,host,'DeepSeek');
  const started=Promise.withResolvers(),pending=Promise.withResolvers();
  f.setRead(()=>{started.resolve();return pending.promise;});
  assert.equal(f.enable().phase,'connected');
  const job=f.ask();await within(started.promise);
  assert.equal(await f.page.evaluate(()=>sent.length),1);assert.deepEqual(f.reads,['selected']);
  if(mode==='disable')assert.equal(f.request('disable').phase,'off');
  else{
   await f.page.evaluate(()=>history.pushState({},'',location.pathname+'-changed'));
   f.chat.siteColorDocument=f.page.url();f.chat.navigationEpoch++;
   f.chat.view.webContents.emit('did-start-navigation',{isMainFrame:true,isSameDocument:true,url:f.page.url()});
  }
  pending.resolve({text:'Never deliver this late private content',truncated:false});
  const result=await within(job);assert.equal(result.phase,'off');assert.equal(f.request('state').phase,'off');
  assert.equal(await f.page.evaluate(()=>sent.length),1);
  assert.doesNotMatch(JSON.stringify(await f.page.evaluate(()=>sent)),/late private content/);
  assert.ok(!f.states.some(state=>state.task?.phase==='done'));
  assert.equal((await f.ask()).phase,'off');assert.deepEqual(f.reads,['selected']);
 });
});
