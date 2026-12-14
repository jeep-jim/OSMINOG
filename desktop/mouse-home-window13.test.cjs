'use strict';
// Synthetic sites only. Verify the retired controller paths cannot read or
// insert anything into ordinary AI pages. ChatGPT MCP grant tests live in
// mouse-home-access.test.cjs; this test uses no personal chats or network.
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
 const service=install({browser,win,electron,webAvailable:true,apiAvailable:true,available:()=>true,
  transport:()=>assert.fail('A non-ChatGPT source cannot start a connector poller'),
  trusted:event=>assert.equal(event,win),createProvider:()=>assert.fail('Unexpected provider API')});
 t.after(async()=>{service.dispose();await page.close();});
 const request=(action,options={})=>handle(win,action,{aiId:'chat',locale:'ru',...options});
 const enable=()=>request('enableWeb',{scope:'selected',ids:['selected'],control:false});
 const ask=()=>request('askWeb',{text:'Расскажи, что готово в выбранной доске.'});
 return {page,bank,browser,chat,reads,states,request,enable,ask,handle,win,setRead:fn=>{read=fn;}};
}

test('92 other AI pages reject retired controller routes without reading Home or replacing a draft',browserTest,async t=>{
 const host=await openBrowser(t);
 for(const name of Object.keys(cases))await t.test(name,async sub=>{
  const f=await fixture(sub,host,name);
  const available=await f.request('available');
  assert.equal(available.configured,true);assert.equal(available.sideWeb,false);assert.equal(available.api,false);
  assert.throws(()=>f.handle({},'enableWeb',{aiId:'chat',scope:'selected',ids:['selected'],control:false}));
  const draft='Мой незавершённый черновик';await f.page.locator('textarea').fill(draft);
  for(const action of ['enable','enableWeb','askWeb','enableAPI','askAPI','draft-list','draft-prepare','draft-insert','draft-act',
   'plan-accounts','plan-login','plan-models','select-peer','start-peer']){
   const rejected=await within(f.request(action,{scope:'selected',ids:['selected'],control:true,
    mode:'session',unlimited:true,provider:'deepseek',text:'Прочитай выбранную доску'}));
   assert.equal(rejected.phase,'error',action+' '+JSON.stringify(rejected));
   assert.equal(f.request('state').phase,'off');
   assert.equal(await f.page.locator('textarea').inputValue(),draft);
   assert.equal(await f.page.evaluate(()=>sent.length),0);assert.deepEqual(f.reads,[]);
  }
  for(const op of ['list','grant','shareWindows','task'])assert.deepEqual(f.request('orchestra',{op,id:'chat',share:true,scope:'home'}),{phase:'off'});
  const hub=f.request('hub-state');assert.deepEqual(hub.activity,[]);
  assert.ok(!f.states.some(state=>['waiting','confirm','connected','reading'].includes(state.phase)));
 });
});

test('92 ordinary main windows cannot become a controller through legacy IPC',browserTest,async t=>{
 const host=await openBrowser(t),f=await fixture(t,host,'DeepSeek');
 f.chat.lane='main';f.bank.current().layout.slots.p1='chat';
 for(const action of ['enable','enableWeb','enableAPI']){
  const rejected=await f.request(action,{scope:'home',control:true});assert.equal(rejected.phase,'error');
 }
 assert.equal(f.request('state').phase,'off');
 for(const op of ['list','grant','shareWindows','task'])assert.deepEqual(f.request('orchestra',{op,id:'chat',share:true,scope:'home'}),{phase:'off'});
 assert.equal((await f.ask()).phase,'error');assert.equal(await f.page.evaluate(()=>sent.length),0);assert.deepEqual(f.reads,[]);
});

test('92 navigation never reactivates a retired controller or sends its page any data',browserTest,async t=>{
 const host=await openBrowser(t),f=await fixture(t,host,'DeepSeek');
 assert.equal(f.enable().phase,'error');assert.equal(f.request('disable').phase,'off');
 await f.page.evaluate(()=>history.pushState({},'',location.pathname+'-changed'));
 f.chat.siteColorDocument=f.page.url();f.chat.navigationEpoch++;
 f.chat.view.webContents.emit('did-start-navigation',{isMainFrame:true,isSameDocument:true,url:f.page.url()});
 assert.equal(f.enable().phase,'error');assert.equal((await f.ask()).phase,'error');
 assert.equal(f.request('state').phase,'off');assert.deepEqual(f.reads,[]);
 assert.equal(await f.page.evaluate(()=>sent.length),0);
 assert.ok(!f.states.some(state=>state.task?.phase==='done'));
});
