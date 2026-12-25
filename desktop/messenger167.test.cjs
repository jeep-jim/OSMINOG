'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createControls,ControlError}=require('./mouse-home-controls.cjs');
const URL_PAGE='https://controls.invalid/current';

function fixture(extras) {
  const row={site:'controls.invalid',title:'Локальная страница'};
  const state={valid:true,approved:true,url:URL_PAGE,prior:'https://controls.invalid/previous',
    next:'https://controls.invalid/next',runs:[],prompts:[],scripts:[]};
  const wc={
    mainFrame:{processId:7,routingId:2},isDestroyed:()=>false,isLoadingMainFrame:()=>false,getURL:()=>state.url,
    reload:()=>state.runs.push('reload'),
    loadURL:async url=>state.runs.push(url),
    navigationHistory:{
      canGoBack:()=>!!state.prior,canGoForward:()=>!!state.next,
      getActiveIndex:()=>1,getEntryAtIndex:i=>({url:i===0?state.prior:state.next}),
      goBack:()=>state.runs.push('back'),goForward:()=>state.runs.push('forward')
    },
    executeJavaScriptInIsolatedWorld:async (world,[{code}],gesture)=>{
      assert.equal(world,1488);assert.equal(gesture,false);
      const op=JSON.parse(code.slice(code.lastIndexOf(')({')+2,-1));
      state.scripts.push(op.command);
      if (op.command==='list') return state.rows||[
        {kind:'click',caption:'Next'}, {kind:'type',caption:'Сообщение'},
        {kind:'click',caption:'Password'}, {kind:'click',caption:'Secret',href:'javascript:alert()'},
        {kind:'click',caption:'Card',href:'https://example.org/?token=private'},
      ];
      if (op.command==='run') state.runs.push(op.action);
      return true;
    }
  };
  const controls=createControls({
    extras,
    resolve:r=>state.valid && r===row ? wc : null,
    approve:async input=>{state.prompts.push(input);await state.during?.();return state.approved;}
  });
  const list=()=>controls.list(row),act=args=>controls.perform(row,args);
  return {row,state,wc,controls,list,act};
}


test('167 controlled social composers, exact text and duplicate protection',async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE);
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage(),cdp=await page.context().newCDPSession(page);
 await page.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><title>(1) Chat</title><header data-conversation-id="p1">Test</header><form><textarea aria-label="Message"></textarea><button type=button aria-label="Send message">Send</button></form>'}));
 for(const site of ['web.whatsapp.com','vk.com','www.instagram.com','www.messenger.com','chatgpt.com','claude.ai']){
  const f=fixture({list:()=>[],deadline:()=>Infinity,record(){}});
  f.state.url='https://'+site+'/c/fixture';f.row.site=site;
  await page.goto(f.state.url);
  await page.evaluate(()=>{window.calls=[];document.querySelector('button').onclick=()=>{
    const n=document.createElement('div'),editor=document.querySelector('textarea');
    calls.push(editor.value);n.dataset.messageOutgoing='true';n.textContent=editor.value;document.body.append(n);editor.value='';
  }});
  const {frameTree}=await cdp.send('Page.getFrameTree');
  const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'chat-167'});
  f.wc.executeJavaScriptInIsolatedWorld=async(world,[{code}])=>{
    const r=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true,awaitPromise:true});
    assert(!r.exceptionDetails);return r.result.value;
  };
  const value='Тест!\n\nПривет 中文 👋';
  const input=(await f.list()).match(/^(c\d+) · type · Mouse · Message$/m);
  assert(input,site+' missing input');
  await f.act({action:'type',target:input[1],value});
  assert.equal(await page.locator('textarea').inputValue(),value);
  await page.evaluate(()=>document.title='(2) Chat');
  const send=(await f.list()).match(/^(c\d+) · click · Mouse · Отправить проверенный/m);
  assert(send,site+' missing send after unread counter');
  const op={action:'click',target:send[1],value:''};
  assert.match(await f.act(op),/появилось/);
  await assert.rejects(f.act(op));
  assert.deepEqual(await page.evaluate(()=>calls),[value]);
  const next=(await f.list()).match(/^(c\d+) · type · Mouse · Message$/m);
  await f.act({action:'type',target:next[1],value:'second draft'});
  const pending=(await f.list()).match(/^(c\d+) · click · Mouse · Отправить проверенный/m);
  assert(pending);
  await page.evaluate(()=>document.querySelector('header').dataset.conversationId='p2');
  await assert.rejects(f.act({...op,target:pending[1]}));
  assert.deepEqual(await page.evaluate(()=>calls),[value]);
  console.log('SOCIAL_SEND_ONCE',site);
 }
});

test('167 dense Telegram Telegram explicit send survives delayed Tiptap commits, rechecks consent and never sends ordinary typing',
  {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
    const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
    const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
    t.after(()=>host.close());
    const page=await host.newPage(),cdp=await page.context().newCDPSession(page);
    // Local, fully intercepted Web K surface. No login, site scripts or network.
    await page.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html>'}));
    const url='https://web.telegram.org/k/#107';
    let message='Здравствуйте! Какой у вас бюджет на автомобиль под ключ?';
    const target=/^(c\d+) · type · Mouse · Telegram · Написать и отправить в этот чат$/m;
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    async function open({address=url,preexisting=false,change=''}={}){
      await page.goto('about:blank');
      await page.goto(address);
      await page.setContent(`<!doctype html><title>Telegram Web</title>
        <style>.input-message-input{min-height:45px;max-height:120px;overflow:auto;width:340px}.btn-send{width:42px;height:42px}p{margin:0}</style>
        <aside> ${'<button class="chatlist-chat" style="width:24px;height:20px">A</button>'.repeat(130)}</aside><div class="chat">
          <div class="topbar"><div class="user-title"><span class="peer-title" data-peer-id="107">Избранное</span></div></div>
          <div class="bubbles"><div class="bubbles-inner"></div></div>
          <div class="chat-input"><div class="chat-input-container"><div class="rows-wrapper">
            <div class="new-message-wrapper">
              <div class="input-message-container">
                <div class="input-message-input ProseMirror tiptap" role="textbox" aria-label="Message" data-chat-input-editor="tiptap" data-peer-id="107" contenteditable="true"></div>
              </div>
              <div class="btn-send-container">
                <button class="btn-send record" aria-label="Отправка голосовых"><span class="btn-send-icon-send"></span><span class="btn-send-icon-record"></span></button>
              </div>
            </div>
          </div></div></div>
        </div>`);
      await page.evaluate(({message,preexisting,change})=>{
        const editor=document.querySelector('[contenteditable]'),button=document.querySelector('.btn-send');
        const stats=window.stats={clicks:[],enters:0,inserts:0,commits:0};
        if(preexisting)editor.textContent=message;
        document.addEventListener('keydown',e=>{if(e.key==='Enter')stats.enters++;});
        document.addEventListener('click',e=>{
          if(!e.target.closest('button'))return;
          stats.clicks.push([editor.dataset.peerId,message.includes('\n')?[...editor.children].map(p=>p.textContent).join('\n'):editor.textContent,stats.commits]);
          if(change==='unknown')return; // No acknowledgement and no retry.
          const bubble=document.createElement('div');
          bubble.className='bubble is-out';
          bubble.dataset.mid='114';
          bubble.innerHTML='<div class="bubble-content"><div class="message"></div></div>';
          bubble.querySelector('.message').textContent=stats.clicks.at(-1)[1];
          document.querySelector('.bubbles-inner').append(bubble);
          editor.replaceChildren();
        });
        editor.addEventListener('input',e=>{
          if(!e.isTrusted)return;
          e.stopImmediatePropagation();
          stats.inserts++;
          const content=editor.innerText;
          const commit=()=>{
            // Recreate the text nodes, not the recipient or editor. Match
            // Tiptap's non-breaking spaces and technical empty paragraph.
            const p=document.createElement('p'),end=document.createElement('p');
            p.textContent=content.replace(' ','\u00a0');
            end.innerHTML='<br class="ProseMirror-trailingBreak">';
            if(content.includes('\n'))editor.replaceChildren(...content.split('\n').map(s=>{const p=document.createElement('p');p.textContent=s;return p}));
            else editor.replaceChildren(p,end);
            button.className='btn-send send';
            button.setAttribute('aria-label','Отправить');
            document.title='2 уведомления';
            stats.commits++;
            editor.dispatchEvent(new Event('input',{bubbles:true,cancelable:true}));
          };
          queueMicrotask(commit);
          setTimeout(commit,15);
          setTimeout(()=>{
            commit();
            if(change==='peer'){
              editor.dataset.peerId='208';
              document.querySelector('.peer-title').dataset.peerId='208';
            }else if(change==='text')editor.querySelector('p').append('!');
            else if(change==='editAndUndo'){
              editor.dispatchEvent(new InputEvent('beforeinput',{bubbles:true,inputType:'insertText',data:'x'}));
              editor.textContent='x';editor.textContent=content;
            }else if(change==='field')editor.replaceWith(editor.cloneNode(true));
            else if(change==='duplicate')button.after(button.cloneNode(true));
            else if(change==='paid')button.insertAdjacentHTML('afterend','<div class="btn-send-stars-badge--active">1</div>');
            else if(change==='schedule'||change==='edit'||change==='record')button.className='btn-send '+change;
            else if(change==='rewrite')button.classList.add('has-ai-send-style');
            else if(change==='reply')document.querySelector('.chat').classList.add('is-helper-active');
          },45);
        },true);
      },{message,preexisting,change});
      const {frameTree}=await cdp.send('Page.getFrameTree');
      const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'telegram-explicit-send'});
      const f=fixture({list:()=>[],typed(){},deadline:()=>f.expiry,record(){}});
      f.expiry=Infinity;f.state.url=address;f.row.site=new URL(address).hostname;
      f.wc.executeJavaScriptInIsolatedWorld=async(world,[{code}])=>{
        if(world!==1488)errors.push('wrong isolated world');
        const r=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true,awaitPromise:true});
        if(r.exceptionDetails)errors.push(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
        if(['abort','frame','timer'].includes(change)&&!f.interrupted&&await page.evaluate(()=>window.stats.inserts>0)){
          f.interrupted=true;
          if(change==='abort')f.state.valid=false;
          if(change==='frame')f.wc.mainFrame.routingId++;
          if(change==='timer')await new Promise(resolve=>setTimeout(resolve,Math.max(0,f.expiry-Date.now()+10)));
        }
        return r.result.value;
      };
      f.wc.sendInputEvent=()=>{};f.wc.getZoomFactor=()=>1;
      const listing=await f.list();
      assert.ok(!listing.includes(message),'no draft in controls');
      if(preexisting||address!==url){assert.doesNotMatch(listing,target);return;}
      assert.match(listing,target);
      assert.equal(listing.split('\n').filter(line=>target.test(line)).length,1);
      f.command={action:'type',target:listing.match(target)[1],value:message};
      f.field=listing.match(/^(c\d+) · type · Message$/m)[1];
      return f;
    }
    const stats=()=>page.evaluate(()=>window.stats);
    const invoke=async f=>{
      try{return await f.act(f.command);}
      catch(e){assert.ok(e instanceof ControlError);return e.message;}
    };
    await open({preexisting:true});
    await open({address:'https://controls.invalid/k/#107'});
    const typed=await open();
    await typed.act({...typed.command,target:typed.field});
    await page.waitForFunction(()=>window.stats.commits===3);
    assert.equal(typed.state.prompts[0].action,'type');
    const normalDraft=await typed.list();
    assert.match(normalDraft,/ · click · Отправить$/m);
    assert.doesNotMatch(normalDraft,target);
    assert.deepEqual((await stats()).clicks,[]);
    for(const change of ['success','unknown','denied','duringApproval','abort','frame','timer','peer','field','text','editAndUndo',
      'duplicate','paid','schedule','edit','record','rewrite','reply']){
      const f=await open({change});
      if(change==='denied')f.state.approved=false;
      if(change==='duringApproval')f.state.during=()=>page.evaluate(()=>{location.hash='#208';});
      if(change==='timer')f.expiry=Date.now()+400;
      await invoke(f);
      assert.deepEqual(f.state.prompts.map(p=>[p.action,p.value]),[['send',message]],change);
      await assert.rejects(f.act(f.command),ControlError,change);
      const observed=await stats();
      if(change==='abort'||change==='frame'||change==='timer')assert.ok(f.interrupted,change);
      if(change==='denied'||change==='duringApproval')assert.equal(observed.inserts,0,change);
      if(change==='success'||change==='unknown'){
        assert.equal(observed.inserts,1);
        assert.deepEqual(observed.clicks.map(([peer,text,n])=>[peer,text.replace(/\u00a0/g,' '),n]),[['107',message,3]],change);
      }else assert.deepEqual(observed.clicks,[],change);
      assert.equal(observed.enters,0,change);
      assert.deepEqual(errors,[],change);
    }
    for(const content of ['Длинный текст 中文 '.repeat(90).trim(), 'Привет!\n\nВторая строка 👋','Текст <b>пример</b> & данные\n第二行']){
      message=content;
      const f=await open({change:'success'});
      const result=await invoke(f);console.log('MULTILINE_CHECK',content.length,result);
      assert.equal((await stats()).clicks.length,1,result);
      assert.equal((await stats()).clicks[0][1].replace(/\u00a0/g,' '),message);
      assert.match(result,/подтверждена/,result);
    }
  });
