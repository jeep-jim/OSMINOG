'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {thread,exchange,execute}=require('./mouse-home-dialogue.cjs');
const sleep=async()=>{};
test('sending in Home recognizes existing HTTPS threads only',()=>{
 for(const url of ['http://chatgpt.com/c/1','https://chatgpt.com.attacker.example/c/1','https://x@chatgpt.com/c/id','https://chat.deepseek.com/a/chat','https://claude.ai/login','https://gemini.google.com/app'])assert.equal(thread(url),false);
 for(const url of ['https://chat.deepseek.com/a/chat/s/abc-123','https://chatgpt.com/g/g-abc/c/thread','https://claude.ai/chat/123','https://gemini.google.com/app/ab123'])assert.equal(thread(url),true);
});
test('no duplicate send after ambiguous receipt, unchanged draft or expiry',async()=>{
 for(const scenario of ['no echo','cancel','has draft','busy','stale','secret']){
  let sends=0,valid=true;
  const run=async(_,op)=>{
   if(op==='send')sends++;
   if(op==='prepare'&&scenario==='cancel')valid=false;
   if(op==='prepare'&&scenario==='has draft')return false;
   if(op==='poll')return {echo:scenario!=='no echo',reply:scenario==='secret'?'token=abc':'test',busy:scenario==='busy',interrupted:scenario==='stale'};
   return true;
  };
  const result=await exchange({text:'hello',valid:()=>valid,until:Date.now()+10000,run,sleep});
  assert.equal(sends,['has draft','cancel'].includes(scenario)?0:1);
  assert.equal(result,({'no echo':'uncertain',cancel:'editor','has draft':'editor',busy:'timeout',stale:'changed',secret:'unsafe'})[scenario]);
 }
});
test('a prepared Home send never inserts a second time, requires a draft handle and does not return chat text',async()=>{
 const steps=[];
 const run=async(_,op)=>{steps.push(op);return op==='poll'?{echo:true,reply:'never return this'}:true;};
 const args={prepared:true,reply:false,valid:()=>true,text:'hello',until:Date.now()+5000,run,sleep};
 assert.equal(await exchange(args),'editor');assert.deepEqual(steps,[]);
 assert.equal(await exchange({...args,draftId:'fake'}),'sent');assert.deepEqual(steps,['send','poll']);
 assert.equal(await exchange({...args,draftId:'next',run:async()=>null}),'uncertain');
});
test('Chromium isolated chat editors use a labelled send or exactly one Enter and ignore stale answers',
 {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>host.close());
 for(const deep of [true,false]){
  const page=await host.newPage();
  const url=deep?'https://chat.deepseek.com/a/chat/s/fixture':'https://chatgpt.com/c/fixture';
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:
    '<textarea id="'+(deep?'chat-input':'prompt-textarea')+'"></textarea>'+
    (deep?'':'<button data-testid="send-button">Send</button>')+
    '<p data-message-author-role="assistant">old</p>'}));
  await page.goto(url);
  await page.evaluate(deep=>{
   const input=document.querySelector('textarea');
   const submit=()=>{
    window.count=(window.count||0)+1;
    for(const [role,text] of [['user',input.value],['assistant','New reply!']]){
     const p=document.createElement('div');
     if(deep){p.className='ds-message';if(role==='assistant')p.innerHTML='<div class="ds-markdown"></div>';}
     else p.dataset.messageAuthorRole=role;
     (p.firstElementChild||p).textContent=text;document.body.append(p);
    }
    input.value='';
   };
   if(deep)input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();submit();}});
   else document.querySelector('button').onclick=submit;
  },deep);
  const cdp=await page.context().newCDPSession(page);
  const {frameTree}=await cdp.send('Page.getFrameTree');
  const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'mouse-dialogue-test'});
  const wc={executeJavaScriptInIsolatedWorld:async(_,[{code}])=>{
   const r=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true});
   return r.result.value;
  }};
  const result=await exchange({peer:{wc,url},text:'Привет 😀',valid:()=>true,until:Date.now()+10000,sleep});
  assert.deepEqual(result,{answer:'New reply!'});assert.equal(await page.evaluate(()=>window.count),1);
  const peer={wc,url},text='Точный текст',until=Date.now()+12000;
  await page.evaluate(text=>{const input=document.querySelector('textarea');input.focus();input.value=text;},text);
  const draftId='submitted';
  assert.equal(await execute(peer,'remember',{until,text,draftId}),true);
  const command={peer,text,draftId,until,valid:()=>true,prepared:true,reply:false,sleep};
  assert.equal(await exchange(command),'sent');
  assert.equal(await exchange(command),'editor');
  assert.equal(await page.evaluate(()=>window.count),2);
  for(const mutation of ['whitespace','restore','replace']){
   await page.evaluate(text=>{const input=document.querySelector('textarea');input.focus();input.value=text;},text);
   const draftId='draft-'+mutation;
   assert.equal(await execute(peer,'remember',{until,text,draftId}),true);
   await page.evaluate(mode=>{
    const input=document.querySelector('textarea');
    if(mode==='whitespace')input.value+=' ';
    if(mode==='restore')input.dispatchEvent(new Event('input'));
    if(mode==='replace'){
     const clone=input.cloneNode(true);clone.value=input.value;input.replaceWith(clone);clone.focus();
    }
   },mutation);
   const args={peer,text,draftId,until,valid:()=>true,prepared:true,reply:false,sleep};
   assert.equal(await exchange(args),'editor');assert.equal(await page.evaluate(()=>window.count),2);
  }
  await page.close();
 }
});

test('session exchange gates each newly stabilised reply and does not return a late replacement',async()=>{
 const {unsafe}=require('./mouse-home-dialogue.cjs');
 for(const s of ['Дом', 'Подключить Mouse', 'Промахи в 12 окнах?', 'Да! 😎'])assert.equal(unsafe(s),false);
 for(const s of ['Код подключения Mouse — 123456', 'пароль: abc', 'token=abcdefg', 'secret=x'])assert.equal(unsafe(s),true);
 const options={until:Infinity,sessionId:'session',valid:()=>true,text:'Тема',sleep};
 for(const scenario of ['real','late','interrupt','long','secret','input']){
  let sent=0,polls=0,finished=0;
  const run=async(_peer,op,data)=>{
   if(op==='prepare')return true;
   if(op==='send'){sent++;return true;}
   assert.equal(op,'poll');
   const state={echo:true,busy:++polls<10,reply:polls<10?'partial':'finished'};
   if(scenario==='interrupt')state.interrupted=true;
   if(scenario==='long')state.reply='x'.repeat(1601);
   if(scenario==='secret')state.reply='Код подключения Mouse — 654321';
   if(data.commit!==undefined){
    finished++;assert.equal(data.commit,'finished');
    if(scenario==='late')state.reply='different';
   }
   return state;
  };
  const result=await exchange({...options,text:scenario==='input'?'token=abc':options.text,run});
  assert.equal(sent,scenario==='input'?0:1);
  assert.equal(finished,['real','late'].includes(scenario)?1:0);
  assert.deepEqual(result,scenario==='real'?{answer:'finished'}:['late','interrupt'].includes(scenario)?'changed':'unsafe');
 }
});

test('unlimited exchanges wait through long live generations and fail closed on dropped echoes',async()=>{
 for(const mode of ['stream','missing','lost','abort','idle']){
  let polls=0,valid=true;
  const result=await exchange({sessionId:'active',until:Infinity,valid:()=>valid,text:'Mouse',sleep,
   run:async(_,op)=>{
    if(op!=='poll')return true;
    ++polls;
    if(polls>500)valid=false;
    if(mode==='missing'||mode==='lost'&&polls>260)return {echo:false};
    if(mode==='abort'&&polls>260)valid=false;
    if(mode==='idle')return {echo:true,busy:false};
    return {echo:true,busy:polls<300,reply:'final'};
   }});
  assert.deepEqual(result,({stream:{answer:'final'},missing:'uncertain',lost:'uncertain',abort:'changed',idle:'timeout'})[mode]);
 }
});

test('Chromium exchanges fresh messages between two mocked AI editors, detects out-of-band changes and releases both',
 {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>host.close());
 const options={until:Infinity,sessionId:'test-pair'};
 const peers=[];
 for(const deep of [true,false]){
  const page=await host.newPage();
  const url=deep?'https://chat.deepseek.com/a/chat/s/fixture':'https://chatgpt.com/c/fixture';
  const html='<main><p data-message-author-role="assistant">Old <span class="ds-file-card">Previous upload</span></p></main>'+
      '<button data-testid="attachment-button">Attach</button>'+
      (deep?'<textarea id="chat-input"></textarea>':
       '<div id="prompt-textarea" contenteditable="true"><p><br></p></div><button data-testid="send-button">Send</button>');
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:html}));
  await page.goto(url);
  await page.evaluate(deep=>{
   const input=document.querySelector(deep?'textarea':'#prompt-textarea');
   window.sent=[];
   const submit=()=>{
    const line=deep?input.value:input.innerText.trim();
    window.sent.push(line);
    const list=document.querySelector('main');
    const user=document.createElement('div'),bot=document.createElement('div');
    if(deep){
     user.className=bot.className='ds-message';
     bot.innerHTML='<aside class="ds-think-content"><div class="ds-markdown">thinking</div></aside><div class="ds-markdown"></div>';
    }else{
     user.dataset.messageAuthorRole='user';
     bot.dataset.messageAuthorRole='assistant';
     bot.innerHTML='<div class="markdown"></div>';
    }
    user.textContent=line;
    const body=bot.lastElementChild;
    const strong=document.createElement('strong');strong.textContent=deep?'DS':'GPT';
    body.append(strong,document.createTextNode('('+line+')'));
    body.insertAdjacentHTML('beforeend','<button>Copy</button><span aria-hidden="true">Skip</span><span style="opacity:0">Hidden</span>');
    list.append(user,bot);
    if(deep)input.value='';else input.innerHTML='<p><br></p>';
   };
   if(deep)input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();submit();}});
   else document.querySelector('[data-testid=send-button]').onclick=submit;
  },deep);
  const cdp=await page.context().newCDPSession(page);
  const {frameTree}=await cdp.send('Page.getFrameTree');
  const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'mouse-dialogue-test'});
  const wc={executeJavaScriptInIsolatedWorld:async(_,[{code}])=>{
   const r=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true});
   return r.result.value;
  }};
  const peer={wc,url,page};
  await page.evaluate(()=>document.querySelector('main').insertAdjacentHTML('beforeend','<button data-testid="stop-button">Stop</button>'));
  assert.equal(await execute(peer,'ready',options),'busy');
  await page.evaluate(()=>document.querySelector('[data-testid=stop-button]').remove());
  await page.evaluate(()=>document.querySelector('main').insertAdjacentHTML('beforeend','<span class="ds-file-card">Upload</span>'));
  assert.equal(await execute(peer,'ready',options),false);
  await page.evaluate(()=>document.querySelector('main > .ds-file-card').remove());
  assert.equal(await execute(peer,'ready',options),true);
  assert.equal(await execute(peer,'ready',{...options,sessionId:'different'}),false);
  peers.push(peer);
 }
 const first='Mouse '+require('node:crypto').randomBytes(4).toString('hex');
 let text=first;
 for(const i of [0,1,0]){
  const peer=peers[i];
  assert.equal(await execute(peer,'check',options),true);
  const result=await exchange({...options,peer,text,valid:()=>true,sleep});
  assert.deepEqual(result,{answer:(i?'GPT':'DS')+'('+text+')'});
  text=result.answer;
 }
 assert.deepEqual(await peers[0].page.evaluate(()=>window.sent),[first,'GPT(DS('+first+'))']);
 assert.deepEqual(await peers[1].page.evaluate(()=>window.sent),['DS('+first+')']);
 await peers[0].page.evaluate(()=>document.querySelector('main').insertAdjacentHTML('beforeend','<div class="ds-message">Interruption</div>'));
 await peers[1].page.evaluate(()=>document.querySelector('#prompt-textarea').textContent='User draft');
 for(const peer of peers){
  assert.equal(await execute(peer,'check',options),false);
  assert.equal(await exchange({...options,peer,text,valid:()=>true,sleep}),'editor');
  assert.equal(await execute(peer,'release',{...options,sessionId:'different'}),false);
  assert.equal(await execute(peer,'release',options),true);
  assert.equal(await execute(peer,'check',options),false);
 }
 assert.equal(await peers[1].page.evaluate(()=>document.querySelector('#prompt-textarea').textContent),'User draft');
});
