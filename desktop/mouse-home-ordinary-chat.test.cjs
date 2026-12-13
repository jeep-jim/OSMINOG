'use strict';
// Local DOM fixtures only. Use the real permission, list, runner and isolated
// editor code, with a normal tiled WebContents, never a provider API or side tab.
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {setTimeout:wait}=require('node:timers/promises');
const {DesktopBank}=require('./mouse-desktops.cjs');
const {createOrchestra}=require('./mouse-home-orchestra.cjs');

const cases={
 DeepSeek:['https://chat.deepseek.com/a/chat/s/ordinary',
  '<main></main><section><textarea id="chat-input" placeholder="Message DeepSeek"></textarea></section>'],
 Alice:['https://alice.yandex.ru/chat/11111111-2222-4000-8000-000000000000/',
  '<main data-testid="alice-chat"></main><div class="AliceInput"><div class="AliceInput-TextareaWrapper">'+
  '<textarea data-testid="inputbase-textarea" placeholder="Спросите о чём угодно"></textarea></div>'+
  '<div class="AliceInput-Controls"><button type="button" data-testid="oknyx" aria-label="Алиса, начни слушать">●</button></div></div>'],
 Google:['https://www.google.com/search?q=weather&udm=50&hl=ru',
  '<main data-conversation-id="abc"><form data-composer role="search"><textarea placeholder="Задайте вопрос"></textarea>'+
  '<button type="button" aria-label="Отправить">→</button></form></main>']
};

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
  append(true,'Что видишь?');append(false,'Только чат.');
  window.sent=[];
  const send=()=>{
   if(name==='Alice'&&button.getAttribute('aria-label')!=='Отправить')throw Error('Voice button');
   window.sent.push(editor.value);append(true,editor.value);editor.value='';
   editor.dispatchEvent(new Event('input',{bubbles:true}));
   append(false,'{"mouse":"00000000000000000000000000000000","action":"list_windows","args":{}}');
  };
  if(name==='Alice')editor.oninput=()=>button.setAttribute('aria-label',editor.value?'Отправить':'Алиса, начни слушать');
  if(button)button.onclick=send;
  else editor.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();send();}};
 },name);
 const cdp=await page.context().newCDPSession(page);
 const {frameTree}=await cdp.send('Page.getFrameTree');
 const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'ordinary-chat'});
 const evaluate=async(world,[{code}],gesture)=>{
  assert.equal(world,1494);assert.equal(gesture,false);
  const result=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true});
  assert.equal(result.exceptionDetails,undefined,result.exceptionDetails?.exception?.description);
  return result.result.value;
 };
 return {page,url,evaluate};
}

async function exercise(t,host,name){
 const {page,url,evaluate}=await openChat(host,name);
 const bank=new DesktopBank(null,{},process.platform==='win32'?'win32':'darwin');
 const browser={privateMode:false,project:'p',tabs:new Map(),session:{},mouseDesktops:{bank,previews:{}}};
 let tasks=0,reads=0;
 function pane(id,address,title){
  const slot=browser.tabs.size+1;
  const wc=Object.assign(new EventEmitter(),{session:browser.session,isDestroyed:()=>false,isLoadingMainFrame:()=>false,
   getURL:id==='chat'?()=>page.url():()=>address,getTitle:()=>title,mainFrame:{processId:1,routingId:slot},
   executeJavaScriptInIsolatedWorld:id==='chat'?evaluate:async()=>{reads++;throw Error('Unexpected page read');}});
  browser.tabs.set(id,{id,project:'p',lane:'main',siteColorDocument:address,view:{webContents:wc}});
  bank.members[id]=bank.active;bank.current().layout.slots['p'+slot]=id;return wc;
 }
 pane('chat',url,'Receiver itself');
 const selected=pane('d','https://selected.example/board?filter=private-query','Выбранная доска');
 pane('e','https://hidden.example/','Скрытая доска');
 const h=createOrchestra({browser,ready:()=>true,notify(){},off(){},win:{},electron:{},run:async()=>{tasks++;}});
 t.after(async()=>{h.cancel();await page.close();});
 const request=(op,opts={})=>h.request({op,...opts});
 const chat=state=>state.chats.find(c=>c.id==='chat');
 const settled=async()=>{
  const end=Date.now()+14000;
  do{
   const row=chat(await request('list'));
   if(!row.busy)return row;
   await wait(40);
  }while(Date.now()<end);
  assert.fail('Delivery did not settle for '+name);
 };
 const row=chat(await request('strip'));
 assert.equal(row.side,false);assert.equal(row.active,false);
 const key={id:row.id,pin:row.pin};
 const grant=await request('grant',{...key,share:true,mode:'read',scope:'selected',ids:['d'],roomId:bank.active,minutes:5});
 assert.equal(grant.error,undefined);assert.ok(chat(grant).active);
 const first=await settled();
 assert.equal(first.shared,true,first.error);assert.equal(first.shareFailed,false);
 assert.equal(await page.evaluate(()=>sent.length),1);
 selected.getTitle=()=>'Обновлённая доска';
 assert.equal((await request('shareWindows',key)).error,undefined);
 const second=await settled();assert.equal(second.shared,true,second.error);
 const prompts=await page.evaluate(()=>sent);
 assert.equal(prompts.length,2);
 assert.match(prompts[0],/Выбранная доска/);assert.match(prompts[1],/Обновлённая доска/);
 for(const prompt of prompts){
  assert.match(prompt,/selected\.example/);
  assert.doesNotMatch(prompt,/hidden\.example|Скрытая доска|private-query|Receiver itself|"mouse"\s*:|"action"\s*:/);
 }
 assert.equal(tasks,0);assert.equal(reads,0);
 assert.ok((await request('sharePage',{...key,windowId:'e'})).error);
 assert.equal(reads,0);
 selected.executeJavaScriptInIsolatedWorld=async()=>{reads++;return {text:'Состояние проекта: готова выставка.\npassword: privateValue',truncated:false};};
 assert.equal((await request('sharePage',{...key,windowId:'d'})).error,undefined);
 const excerpt=await settled();assert.equal(excerpt.shared,true,excerpt.error);
 const data=await page.evaluate(()=>sent[2]);
 assert.match(data,/готова выставка/);
 assert.doesNotMatch(data,/privateValue|hidden.example|private-query|read_window|"action"/);
 prompts.push(data);
 const draft='Мой черновик';
 await page.locator('textarea').fill(draft);
 assert.equal((await request('shareWindows',key)).error,undefined);
 const blocked=await settled();
 assert.ok(blocked.shareFailed);assert.equal(blocked.shared,false);
 assert.equal(await page.locator('textarea').inputValue(),draft);
 assert.equal(chat(await request('revoke',key)).active,false);
 await page.locator('textarea').fill('');
 assert.ok((await request('shareWindows',key)).error);
 assert.deepEqual(await page.evaluate(()=>sent),prompts);
 assert.equal(tasks,0);assert.equal(reads,1);
}

test('ordinary windows share only the selected list on grant and refresh, preserve drafts and revoke',async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>host.close());
 for(const name of Object.keys(cases))await t.test(name,sub=>exercise(sub,host,name));
});
