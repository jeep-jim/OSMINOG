'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {messengerWatch,messengerName}=require('./mouse-messenger-watch.cjs');
const opts={skip:!process.env.PLAYWRIGHT_EXECUTABLE};
test('messenger routing is HTTPS-only and separate from Telegram',()=>{
 for(const url of ['https://wx.qq.com/','https://web.wechat.com/'])assert.equal(messengerName(url),'WeChat');
 assert.equal(messengerName('https://web.whatsapp.com/'),'WhatsApp');
 assert.equal(messengerName('https://chat.invalid/direct'),'chat.invalid');
 for(const url of ['https://wx.qq.com/login','http://wx.qq.com/','https://web.telegram.org/k/#17','file:///etc/passwd','https://abc:w@wx.qq.com/'])assert.equal(messengerName(url),'');
});
const pages={
 'wx.qq.com':'<main id="chatArea"><div class="box_hd"><span class="title_name" data-username="amy">Amy</span></div><div class="chat_bd"></div><div class="box_ft"><div contenteditable id="editArea"></div><a class="btn_send" href="#">发送</a></div></main>',
 'web.whatsapp.com':'<main id="main"><header><span dir=auto title="Amy">Amy</span></header><div data-testid="conversation-panel-messages"></div><footer><div role=textbox contenteditable></div><button aria-label="Send"><span data-icon="send"></span></button></footer></main>',
 'vk.com':'<main class="im-page--history" data-peer-id="88"><div class="im-page--title-main">Amy</div><div class="im-page--chat-body"></div><div class="im-chat-input"><div class="im_editable" contenteditable></div><button class="im-send-btn_send">Отправить</button></div></main>',
 'chat.invalid':'<main data-chat-id="amy"><header><h1>Amy</h1></header><div role=log></div><footer><textarea></textarea><button>Send</button></footer></main>'
};
async function fixture(t){
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE});
 t.after(()=>browser.close());
 const ctx=await browser.newContext();
 return async(host='chat.invalid')=>{
   const page=await ctx.newPage(),url='https://'+host+'/';
   await page.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><style>[contenteditable],button{min-height:32px;min-width:60px}</style>'+pages[host]}));
   await page.goto(url);
   await page.evaluate(()=>{
     const list=document.querySelector('main>div:not(.box_hd,.im-page--title-main)');
     const input=document.querySelector('[contenteditable],textarea');
     let seq=0;
     window.appendMsg=(text,out=false)=>{
       const row=document.createElement('div');
       const id=String(++seq);
       if(location.hostname==='wx.qq.com'){
         row.className='message '+(out?'me':'you');row.dataset.msgId=id;
         row.innerHTML='<div class="bubble_cont"><div class="plain"><pre></pre></div></div>';
       }else if(location.hostname==='web.whatsapp.com'){
         row.className=out?'message-out':'message-in';row.dataset.id=String(out)+'_4321@c.us_'+id;
         row.innerHTML='<span class="selectable-text copyable-text"></span>'+(out?'<i data-icon=msg-check></i>':'');
       }else if(location.hostname==='vk.com'){
         row.className='im-mess'+(out?' im-mess_out':'');row.dataset.msgid=id;
         row.innerHTML='<div class="im-mess--text"></div>';
       }else{
         row.dataset.messageId=id;row.dataset.direction=out?'outgoing':'incoming';
         row.innerHTML='<span data-message-text></span>';
       }
       if(out&&location.hostname!=='web.whatsapp.com')row.dataset.status='delivered';
       row.querySelector('pre,span,.im-mess--text').textContent=text;
       list.append(row);
     };
     window.appendMsg('Sensitive history. Never share.');
     window.clicks=0;
     document.querySelector('a,button').onclick=e=>{
       e.preventDefault();window.clicks++;
       window.appendMsg(window.wrong?'incorrect':input.value??input.textContent,true);
       input.textContent='';input.value='';
     };
   });
   const cdp=await ctx.newCDPSession(page);
   const {frameTree}=await cdp.send('Page.getFrameTree');
   const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'mouse-local-test'});
   const wc={getURL:()=>url,isDestroyed:()=>false,isLoadingMainFrame:()=>false,mainFrame:{processId:4,routingId:2},
     async executeJavaScriptInIsolatedWorld(world,[{code}]){
       const r=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true});
       if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description);
       return r.result.value;
     }};
   let available=true;
   const call=(cmd,args={})=>messengerWatch({wc,url},cmd,{sessionId:'fixture1',until:Infinity,valid:()=>available,...args});
   const append=text=>page.evaluate(s=>window.appendMsg(s),text);
   const clicks=()=>page.evaluate(()=>window.clicks);
   return {page,call,append,clicks,revoke(){available=false;}};
 };
}
test('WeChat, WhatsApp, VK and identifiable custom messenger fixtures only answer new text on verified echo',opts,async t=>{
 const open=await fixture(t);
 for(const host of Object.keys(pages)){
   const {page,call,append,clicks}=await open(host);
   assert.deepEqual(await call('bind'),{name:'Amy'},host);
   assert.deepEqual(await call('poll'),{items:[]});
   await append('Hello');
   const data=await call('poll');
   assert.deepEqual(data,{items:[{text:'Hello',id:'1'}]},host);
   assert.deepEqual(await call('poll'),data);
   assert.equal(await clicks(),0);
   assert.equal(await call('send',{text:'Добрый день!',through:'1'}),'sent',host);
   assert.equal(await clicks(),1);
   assert.deepEqual(await call('poll'),{items:[]});
   await call('release');
   assert.equal(await call('poll'),'changed');
   await page.close();
 }
});
test('editing, navigation identity, secret text, ambiguous drafts, late incoming, revocation and bad echoes fail closed',opts,async t=>{
 const open=await fixture(t);
 for(const mode of ['peer','credential','edited','draft','revoke','wrong','new','ambiguous','attachment']){
   const {page,call,append,clicks,revoke}=await open();
   assert.deepEqual(await call('bind'),{name:'Amy'});
   await append(mode==='credential'?'password: 123456':'Hi');
   const poll=await call('poll');
   if(mode==='credential'){assert.equal(poll,'unsafe');await page.close();continue;}
   await page.evaluate(mode=>{
      if(mode==='peer')document.querySelector('main').dataset.chatId='bob';
      if(mode==='edited')document.querySelector('[role=log] > :last-child span').textContent='Edit';
      if(mode==='draft')document.querySelector('textarea').value='User draft';
      if(mode==='wrong')window.wrong=true;
      if(mode==='new')window.appendMsg('Wait');
      if(mode==='ambiguous')document.querySelector('footer').append(document.createElement('textarea'));
      if(mode==='attachment')document.querySelector('footer').insertAdjacentHTML('beforeend','<div class="attachment"></div>');
   },mode);
   if(mode==='revoke')revoke();
   const res=await call('send',{text:'Reply',through:poll.items[0].id});
   if(mode==='new')assert.equal(res,'new');
   else if(mode==='wrong')assert.equal(res,'uncertain');
   else assert.ok(['editor','changed'].includes(res),mode);
   assert.notEqual(await call('send',{text:'Reply',through:poll.items[0].id}),'sent');
   assert.equal(await clicks(),mode==='wrong'?1:0,mode);await page.close();
 }
});
