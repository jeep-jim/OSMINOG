'use strict';

const assert=require('node:assert/strict');
const test=require('node:test');
const {randomBytes}=require('node:crypto');
const {exchange}=require('./mouse-home-chat-adapter.cjs');
const token=()=>randomBytes(16).toString('hex');
const prompt=id=>'Mouse '+id+' · Покажи вторую комнату.\nReturn a single JSON object.\n';
const answer=id=>JSON.stringify({mouse:id,action:'preview_room',room:2,seconds:5});
const url='https://custom.test/chat/thread';
function args(run,options={}){
  const id=token();
  const wc={getURL:()=>url,mainFrame:{},isLoadingMainFrame:()=>false,isDestroyed:()=>false,executeJavaScriptInIsolatedWorld:run};
  return {wc,url,valid:()=>true,prompt:prompt(id),token:id,...options};
}

test('unavailable, changed, unsafe or revoked receivers never see a prompt',async()=>{
  let calls=0;
  const input=args(()=>{calls++;});
  for(const path of ['http://custom.test/','https://u:p@custom.test/','https://custom.test/auth','https://custom.test/chat?token=123','https://custom.test/chat/different']){
    await assert.rejects(exchange({...input,url:path}));
  }
  for(const suffix of ['api_key=xyz','Код подключения Mouse — 123456','Bearer abc','"password":"hidden"','sk-1234567890abcdefgh']){
    await assert.rejects(exchange({...input,prompt:input.prompt+' '+suffix}));
  }
  await assert.rejects(exchange({...input,signal:AbortSignal.abort()}));
  await assert.rejects(exchange({...input,valid:()=>false}));
  await assert.rejects(exchange({...input,token:'different'}));
  input.wc.mainFrame.detached=true;
  await assert.rejects(exchange(input));
  assert.equal(calls,0);
});

test('no repeated send, frame replacement, re-entrancy, cancellation, or leaking page errors',async()=>{
  for(const mode of ['abort','frame','uncertain','failure','revoked']){
    const control=new AbortController();
    let calls=0,sends=0,valid=true;
    const a=args(async(world,[{code}],gesture)=>{
      assert.equal(world,1494);assert.equal(gesture,false);
      calls++;
      if(code.includes('"op":"prepare"')){
        if(mode==='abort')setTimeout(()=>control.abort(),15);
        if(mode==='frame')a.wc.mainFrame={};
        if(mode==='revoked')valid=false;
        return true;
      }
      if(code.includes('"op":"send"')){
        sends++;
        if(mode==='failure')throw Error('private room text and secret');
        return null;
      }
      return true;
    },{signal:control.signal,valid:()=>valid});
    const result=exchange(a);
    await assert.rejects(exchange(a));
    await assert.rejects(result,err=>!String(err).includes('private room'));
    await assert.rejects(exchange(a));
    assert.ok(calls>=1);
    assert.equal(sends,['uncertain','failure'].includes(mode)?1:0);
  }
});

const browserTest={skip:!process.env.PLAYWRIGHT_EXECUTABLE};
async function openBrowser(t){
  const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
  const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
  t.after(()=>host.close());
  return host;
}
async function fixture(host,kind='custom',mode='normal'){
  const page=await host.newPage();
  const id=token();
  const deep=kind==='deep',gpt=kind==='gpt';
  const address=deep?'https://chat.deepseek.com/a/chat/s/sample':gpt?'https://chatgpt.com/c/sample':url;
  const input=gpt?'<div id="prompt-textarea" contenteditable="true"><p><br></p></div>':'<textarea id="'+(deep?'chat-input':'ask')+'"></textarea>';
  const send=deep?'':'<button data-testid="send-button" aria-label="Отправить">→</button>';
  await page.route('**/*',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:
    '<style>textarea,#prompt-textarea {height:72px;width:420px}</style><main></main><section>'+input+send+'</section>'}));
  await page.goto(address);
  await page.evaluate(({deep,gpt,mode,json})=>{
    const list=document.querySelector('main'),box=document.querySelector('textarea,[contenteditable]');
    const append=(role,text)=>{
      const p=document.createElement('article');
      if(deep){
        p.className='ds-message';
        if(role==='assistant')p.innerHTML='<aside class="ds-think-content"><div class="ds-markdown">thinking</div></aside><div class="ds-markdown"></div>';
      }else if(gpt)p.dataset.messageAuthorRole=role;
      else p.dataset.role=role;
      (p.lastElementChild||p).textContent=text;
      list.append(p);
      return p;
    };
    append('user','Previous');
    append('assistant',json);
    window.count=0;
    const send=()=>{
      window.count++;
      const text=gpt?box.innerText.trim():box.value;
      if(gpt)box.innerHTML='<p><br></p>';else box.value='';
      append('user',mode==='wrong-echo'?'Earlier':text);
      if(mode==='second-user'){append('user',json);return;}
      if(mode==='missing')return;
      if(mode==='long-reply'){append('assistant','Ответ. '.repeat(3000)+'Конец');return;}
      if(mode==='runner'){
        const mouse=text.match(/Маус ([a-f0-9]{32}) /)?.[1];
        append('assistant',window.count===1?'Маус '+mouse+' показать 2 5':
          text.includes('preview completed')?'Показал вторую и вернулся':'missing result');
        return;
      }
      if(mode==='thinking'){
        const shell=document.createElement('article');
        shell.className='ds-message';
        shell.innerHTML='<div class="ds-think-content">Не передавать рассуждения</div>';
        list.append(shell);
        setTimeout(()=>{
          const echo=shell.previousElementSibling;
          echo.replaceWith(echo.cloneNode(true));
          shell.replaceChildren();
          const output=document.createElement('div');
          output.className='ds-markdown';
          output.textContent='Начало ответа';
          shell.append(output);
          shell.setAttribute('aria-busy','true');
          setTimeout(()=>{
            output.innerHTML='<p>Вижу две комнаты.</p><p>Вторая — почта.</p>';
            shell.removeAttribute('aria-busy');
            shell.replaceWith(shell.cloneNode(true));
          },2500);
        },650);
        return;
      }
      const p=append('assistant',mode==='wrong-token'?json.replace(/"mouse":"[^"]+"/,'"mouse":"bad"'):json);
      if(mode==='multiple')append('assistant',json);
      if(mode==='draft-while-waiting')box.value='My pending message';
      if(mode==='stream'){
        p.setAttribute('aria-busy','true');
        setTimeout(()=>{p.textContent=json.replace('"seconds":5','"seconds":10');p.removeAttribute('aria-busy');},1650);
      }
      if(mode==='stale')history.pushState({},'',location.pathname+'/different');
    };
    if(deep)box.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();send();}});
    else document.querySelector('button').onclick=send;
    if(mode==='draft')box.value='  ';
    if(mode==='hidden-draft')box.innerHTML='<span hidden>План на день</span>';
    if(mode==='voice'||mode==='voice-only'){
      const button=document.querySelector('button');
      button.removeAttribute('data-testid');
      button.setAttribute('aria-label','Голос');
      if(mode==='voice')box.addEventListener('input',()=>setTimeout(()=>{
        button.setAttribute('aria-label','Отправить');
      },480));
    }
    if(mode==='duplicate')document.querySelector('section').append(document.createElement('textarea'));
    if(mode==='attachment')document.querySelector('section').insertAdjacentHTML('afterbegin','<span data-testid="attachment">File</span>');
    if(mode==='edit')box.addEventListener('input',()=>setTimeout(()=>{box.value='user was typing';},35));
  },{deep,gpt,mode,json:answer(id)});
  return bind(page,address,id);
}
async function bind(page,address,id){
  const cdp=await page.context().newCDPSession(page);
  const {frameTree}=await cdp.send('Page.getFrameTree');
  const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'mouse-chat-adapter-test'});
  const request=args(async(world,[{code}],gesture)=>{
    assert.equal(world,1494);assert.equal(gesture,false);
    const result=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true});
    assert.equal(result.exceptionDetails,undefined,result.exceptionDetails?.exception?.description);
    return result.result.value;
  },{url:address,token:id,prompt:prompt(id)});
  request.wc.getURL=()=>page.url();
  return {page,request};
}

test('Chromium custom, DeepSeek and ChatGPT editors correlate a fresh stable reply and send exactly once',browserTest,async t=>{
  const host=await openBrowser(t);
  await Promise.all(['custom','deep','gpt'].map(async kind=>{
    const {page,request}=await fixture(host,kind,kind==='custom'?'stream':'normal');
    const result=await exchange(request);
    assert.deepEqual(JSON.parse(result),{mouse:request.token,action:'preview_room',room:2,seconds:kind==='custom'?10:5});
    await assert.rejects(exchange(request));
    assert.equal(await page.evaluate(()=>window.count),1);
    await page.close();
  }));
});
test('Chromium refuses user drafts, attachments, ambiguous sources and unassociated replies',browserTest,async t=>{
  const host=await openBrowser(t);
  for(const modes of [['draft','duplicate','attachment','edit'],['second-user','wrong-echo','multiple','draft-while-waiting'],['missing','wrong-token','stale']]){
    await Promise.all(modes.map(async mode=>{
      const {page,request}=await fixture(host,'custom',mode);
      const timer=mode==='missing'?AbortSignal.timeout(2500):undefined;
      await assert.rejects(exchange({...request,signal:timer}),mode);
      assert.equal(await page.evaluate(()=>window.count),['draft','duplicate','attachment','edit'].includes(mode)?0:1,mode);
      if(mode==='draft'||mode==='edit')assert.equal(await page.locator('textarea').inputValue(),mode==='draft'?'  ':'user was typing');
      await page.close();
    }));
  }
});

test('the native runner round-trips a proposal and its simulated receipt through the same Chromium chat',browserTest,async t=>{
  const {runTask}=require('./mouse-home-chat-runner.cjs');
  const host=await openBrowser(t);
  const {page,request}=await fixture(host,'deep','runner');
  const visits=[];
  const result=await runTask({
    source:{wc:request.wc,url:request.url},signal:AbortSignal.timeout(18000),valid:()=>true,
    mode:'session',scope:'home',text:'Покажи комнату 2 на пять секунд и вернись.',
    invoke:()=>assert.fail('Unexpected request'),
    visit:async proposal=>{visits.push(proposal);return 'preview completed';}
  });
  assert.deepEqual(visits,[{room:2,seconds:5}]);
  assert.equal(result,'Показал вторую и вернулся');
  assert.equal(await page.evaluate(()=>window.count),2);
});

test('DeepSeek shares only a fresh authorized list, verifies the echo and ignores a stale JSON proposal',browserTest,async t=>{
 const {shareWindows}=require('./mouse-home-chat-runner.cjs');
 const host=await openBrowser(t);
 for(const mode of ['normal','draft','wrong-echo','stale','attachment']){
  const {page,request}=await fixture(host,'deep',mode);
  const calls=[];
  const run=()=>shareWindows({source:request,signal:AbortSignal.timeout(7000),valid:request.valid,t:ru=>ru,
   invoke:async (name,args)=>{calls.push([name,args]);return {text:'w1 · Комната 3 · Прайс 123456 · example.org'};}});
  if(mode==='normal'){
   await run();
   const sent=await page.locator('.ds-message').nth(2).textContent();
   assert.match(sent,/Комната 3 · Прайс/);assert.doesNotMatch(sent,/123456|"mouse"|action/);
  }else await assert.rejects(run());
  assert.deepEqual(calls,[['list_windows',{}]]);
  assert.equal(await page.evaluate(()=>window.count),['draft','attachment'].includes(mode)?0:1);
  await page.close();
 }
});

test('readable receives only the final DeepSeek reply after pending reasoning and rerendered turns',browserTest,async t=>{
 const host=await openBrowser(t),{page,request}=await fixture(host,'deep','thinking');
 const response=await exchange({...request,readable:true,signal:AbortSignal.timeout(12000)});
 assert.equal(response,'Вижу две комнаты.\nВторая — почта.');
 assert.equal(await page.evaluate(()=>window.count),1);
});

test('ChatGPT waits for the send control, preserves multiline text and refuses hidden drafts and voice buttons',browserTest,async t=>{
 const host=await openBrowser(t);
 await Promise.all(['voice','voice-only','hidden-draft','wrong-echo','second-user'].map(async mode=>{
  const {page,request}=await fixture(host,'gpt',mode);
  const text='Доступные окна\nКомната 3 · Обзор\nКомната 4 · Заметки';
  const call=exchange({...request,prompt:text,snapshot:true,signal:AbortSignal.timeout(6500)});
  if(mode==='voice'){
   assert.equal(await call,true);
   assert.equal((await page.locator('[data-message-author-role=user]').last().textContent()).replace(/\n+/g,'\n'),text);
  }else{
   const code=mode==='hidden-draft'?'DRAFT':mode==='voice-only'?'NO_SEND':'NO_ECHO';
   await assert.rejects(call,{code});
  }
  if(mode==='hidden-draft')assert.equal(await page.locator('#prompt-textarea').textContent(),'План на день');
  assert.equal(await page.evaluate(()=>window.count),['hidden-draft','voice-only'].includes(mode)?0:1);
  await page.close();
 }));
});

test('Alice sends only through the matching composer, verifies a new echo and waits for a complete reply',browserTest,async t=>{
 const host=await openBrowser(t);
 await Promise.all(['normal','wrong-echo','attachment','voice-only'].map(async mode=>{
  const page=await host.newPage(),address='https://alice.yandex.ru/chat/ordinary/';
  let ownedDocuments=0;
  await page.route('**/*',route=>{
   const request=route.request();
   if(request.url()!==address||!request.isNavigationRequest()||request.frame()!==page.mainFrame())return route.abort();
   ownedDocuments++;
   return route.fulfill({contentType:'text/html; charset=utf-8',body:
    '<!doctype html><html data-mouse-fixture="alice-composer"><meta charset="utf-8"><body>'+
    '<button aria-label="Отправить" id="other">↗</button><main data-testid="alice-chat"></main>'+
    '<div class="AliceInput"><div class="AliceInput-TextareaWrapper"><div aria-hidden="true" data-touch-input-clone="true"></div>'+
    '<textarea data-testid="inputbase-textarea" class="AliceInput-Textarea" placeholder="Спросите о чём угодно"></textarea></div>'+
    '<div class="AliceInput-Controls"><button type="button" data-testid="oknyx" aria-label="Алиса, начни слушать">●</button></div></div></body></html>'});
  });
  // This fixture has no external resources. Its parsed composer is the
  // readiness boundary; a later page load event adds no adapter coverage.
  const response=await page.goto(address,{waitUntil:'commit'});
  assert.equal(response.status(),200);assert.equal(ownedDocuments,1);
  await page.locator('html[data-mouse-fixture="alice-composer"] .AliceInput textarea[data-testid="inputbase-textarea"]').waitFor({state:'visible'});
  await page.locator('.AliceInput-Controls button[data-testid="oknyx"]').waitFor({state:'visible'});
  await page.evaluate(mode=>{
   window.sent=[];
   const input=document.querySelector('textarea'),send=document.querySelector('[data-testid=oknyx]');
   document.querySelector('#other').onclick=()=>window.sent.push('outside');
   if(mode==='attachment')input.after(Object.assign(document.createElement('span'),{className:'StandaloneRichInput-Attachments',textContent:'photo.png'}));
   input.oninput=()=>{if(mode!=='voice-only')setTimeout(()=>send.setAttribute('aria-label','Отправить'),410);};
   send.onclick=()=>{
    window.sent.push(send.getAttribute('aria-label'));
    const text=input.value;
    setTimeout(()=>{
     input.value='';
     const append=(role,text)=>{
      const message=document.createElement('div');
      message.dataset.testid='alice-chat-message';
      const row=document.createElement('div');
      row.dataset.messageRole=role;
      row.innerHTML='<div class="Message-Date">13 декабря</div><h1>Беседа</h1>';
      const bubble=document.createElement('div');
      bubble.className='Message-Body';
      bubble.textContent=text;
      row.append(bubble);message.append(row);document.querySelector('main').append(message);
     };
     append('user',mode==='wrong-echo'?'Чужое сообщение':text);
     append('alice','У меня есть список окон.');
    },530);
   };
  },mode);
  const {request}=await bind(page,address,token());
  const job=exchange({...request,readable:true,signal:AbortSignal.timeout(7500)});
  if(mode==='normal')assert.equal(await job,'У меня есть список окон.');
  else await assert.rejects(job,{code:mode==='wrong-echo'?'NO_ECHO':mode==='voice-only'?'NO_SEND':'DRAFT'});
  assert.deepEqual(await page.evaluate(()=>window.sent),['normal','wrong-echo'].includes(mode)?['Отправить']:[]);
  await page.close();
 }));
});

test('Google never writes to ordinary search and sends only from a unique labelled AI composer',browserTest,async t=>{
 const host=await openBrowser(t);
 await Promise.all(['normal','search','mixed','unlabelled','duplicate','external'].map(async mode=>{
  const page=await host.newPage();
  const address='https://www.google.com/search?q=example'+(mode==='search'?'':mode==='mixed'?'&udm=2&udm=50':'&udm=50');
  await page.route('**/*',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:
   '<main data-conversation-id="xyz"><form role="search" data-composer><textarea placeholder="Задайте вопрос"></textarea>'+
   '<button type="button" aria-label="Отправить">→</button></form></main>'}));
  await page.goto(address);
  await page.evaluate(mode=>{
   window.sent=[];
   const input=document.querySelector('textarea'),button=document.querySelector('button');
   if(mode==='external')input.form.action='https://other.example/search';
   if(mode==='unlabelled')input.placeholder='Поиск';
   if(mode==='duplicate')input.after(input.cloneNode(true));
   button.onclick=()=>{
    window.sent.push(input.value);
    const echo=document.createElement('user-query');
    echo.textContent=input.value;input.value='';
    const reply=document.createElement('model-response');
    reply.textContent='Виден только выбранный список.';
    document.querySelector('main').append(echo,reply);
   };
  },mode);
  const {request}=await bind(page,address,token());
  const job=exchange({...request,readable:true,signal:AbortSignal.timeout(6500)});
  if(mode==='normal')assert.equal(await job,'Виден только выбранный список.');
  else await assert.rejects(job,{code:['search','mixed'].includes(mode)?'BLOCKED':'NO_INPUT'});
  assert.deepEqual(await page.evaluate(()=>window.sent),mode==='normal'?[request.prompt]:[]);
  assert.equal(await page.locator('textarea').first().inputValue(),'');
  await page.close();
 }));
});

test('ChatGPT development briefs: one complete echo per request',browserTest,async t=>{
 const host=await openBrowser(t);
 for(const n of [5000,10000,20000,23000]){
  const {page,request}=await fixture(host,'gpt','voice');
  const line='# Mouse · Пример 中文 — مرحبا https://example.org/abc\n```js\nconst x = 42;\n```\n';
  const text=line.repeat(Math.ceil(n/line.length)).slice(0,n-1)+'!';
  assert.equal(await exchange({...request,prompt:text,snapshot:true,signal:AbortSignal.timeout(15000)}),true);
  assert.equal(await page.evaluate(()=>window.count),1);
  assert.equal((await page.locator('[data-message-author-role=user]').last().textContent()).replace(/\n+/g,'\n'),text);
  await page.close();
 }
});

test('12 concurrent isolated chat editors do not cross-post or retry',browserTest,async t=>{
 const host=await openBrowser(t);
 const targets=await Promise.all(Array.from({length:12},(_,i)=>fixture(host,i%2?'deep':'gpt','normal')));
 await Promise.all(targets.map(async({page,request},i)=>{
  const text='Test brief '+i+' — окно '+i;
  assert.equal(await exchange({...request,prompt:text,snapshot:true,signal:AbortSignal.timeout(18000)}),true);
  assert.equal(await page.evaluate(()=>window.count),1);
  assert.equal(await page.locator('main article').nth(2).textContent(),text);
 }));
});

test('MCP composer keeps existing drafts and isolates ChatGPT callers and URLs',browserTest,async t=>{
 const host=await openBrowser(t),{page}=await fixture(host,'gpt','normal');
 const source=require('./mouse-home-composer.cjs').composerAdapter.toString();
 await page.addScriptTag({content:'window.createAdapter='+source});
 const results=await page.evaluate(async()=>{
  const input=document.querySelector('#prompt-textarea'),run=async(operation,draftOwner,value)=>{
   const bridge=createAdapter({visible:n=>n.checkVisibility(),blocked:'[inert]',protectedField:/password/i,telegram:false});
   const entry=bridge.entries().find(x=>x.target.operation===operation);
   return entry?bridge.run(entry.target,{draftOwner,value,until:Date.now()+2500,receiptId:'fixture'}):'absent';
  };
  input.textContent='My unsent draft';
  const old=await run('input','a','one'),saved=input.textContent;
  input.textContent='';
  const typed=await run('input','a','New brief');
  const cross=await run('send','b');
  history.pushState({},'', '/c/elsewhere');
  const moved=await run('send','a');
  return {old,saved,typed,cross,moved,count:window.count};
 });
 assert.deepEqual(results,{old:'composer-existing',saved:'My unsent draft',typed:'composer-typed',cross:'composer-owner',moved:'absent',count:0});
});

test('ChatGPT: complete long readable reply including last line',browserTest,async t=>{
 const host=await openBrowser(t),{request}=await fixture(host,'gpt','long-reply');
 assert.equal(await exchange({...request,readable:true,signal:AbortSignal.timeout(15000)}),'Ответ. '.repeat(3000)+'Конец');
});
