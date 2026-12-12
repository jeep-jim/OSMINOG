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
      if (op.command==='list') return [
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

test('one confirmed command per listing and fresh opaque IDs, no tap by selector or cross-window reuse',async()=>{
  const {row,state,controls,list,act}=fixture();
  await assert.rejects(act({action:'reload'}),ControlError);
  assert.equal(await list(),'c1 · click · Next\nc2 · type · Сообщение');
  await assert.rejects(controls.perform({...row},{action:'click',target:'c1'}),ControlError);
  await assert.rejects(act({action:'click',target:'button'}),ControlError);
  await assert.rejects(act({action:'type',target:'c1',value:'user'}),ControlError);
  await assert.rejects(act({action:'click',target:'c2'}),ControlError);
  await assert.rejects(act({action:'eval',value:'document'}),ControlError);
  assert.equal(state.prompts.length,0);
  await list();
  await assert.rejects(act({action:'click',target:'c1'}),ControlError);
  state.approved='true';
  await assert.rejects(act({action:'click',target:'c3'}),ControlError);
  assert.deepEqual(state.runs,[]);
  state.approved=true;
  await assert.rejects(act({action:'click',target:'c3'}),ControlError);
  await list();
  await act({action:'click',target:'c5'});
  assert.deepEqual(state.runs,['click']);
  assert.deepEqual(state.prompts.at(-1),{site:row.site,title:row.title,action:'click',target:'Next',value:''});
  await assert.rejects(act({action:'click',target:'c5'}),ControlError);
});

test('revocation, cancelled consent, loading, changed URL, different frame or changed history prevent dispatch',async()=>{
  for (const mutate of [
    f=>{f.state.valid=false;},f=>{f.state.approved=false;}, f=>{f.wc.isLoadingMainFrame=()=>true;},
    f=>{f.state.url+='#new';},f=>{f.wc.mainFrame.routingId++;},f=>{f.state.prior='https://other.invalid/';}
  ]) {
    const f=fixture();
    await f.list();
    f.state.during=()=>mutate(f);
    await assert.rejects(f.act({action:'back'}),ControlError);
    assert.deepEqual(f.state.runs,[]);
    assert.equal(f.state.prompts.length,1);
  }
});

test('only plain single-line input and safe HTTPS, navigation, scrolling and history all require consent',async()=>{
  const {state,list,act}=fixture();
  await list();
  for (const value of ['javascript:alert(1)','http://insecure.invalid/','https://user:pw@site.invalid/',
    'https://site.invalid/login','https://site.invalid/?access_token=private','file:///tmp/no','data:text/plain,test']) {
    await assert.rejects(act({action:'navigate',value}),ControlError);
  }
  for (const value of ['text\nsend','123456','Password: private','4242 4242 4242 4242','x'.repeat(1001)]) {
    await assert.rejects(act({action:'type',target:'c2',value}),ControlError);
  }
  assert.deepEqual(state.prompts,[]);
  await act({action:'type',target:'c2',value:'Привет!'});
  assert.deepEqual(state.prompts.at(-1),{action:'type',target:'Сообщение',value:'Привет!',title:'Локальная страница',site:'controls.invalid'});
  for (const args of [{action:'scroll',value:'up'},{action:'scroll',target:'down'},{action:'back'},{action:'forward'},
    {action:'reload'},{action:'navigate',value:'https://example.org/'}]) {
    await list();await act(args);
  }
  assert.deepEqual(state.runs,['type','scroll','scroll','back','forward','reload','https://example.org/']);
  assert.equal(state.prompts.length,state.runs.length);
});

test('simultaneous approvals cannot queue a second action and failures never expose raw errors',async()=>{
  const {list,act,state,wc}=fixture();
  await list();
  let release;
  state.during=()=>new Promise(resolve=>{release=resolve;});
  const pending=act({action:'click',target:'c1'});
  await new Promise(resolve=>setImmediate(resolve));
  await assert.rejects(act({action:'reload'}),ControlError);
  await assert.rejects(list(),ControlError);
  release();await pending;
  assert.deepEqual(state.runs,['click']);
  wc.executeJavaScriptInIsolatedWorld=async()=>{throw Error('private page text');};
  await assert.rejects(list(),error=>error instanceof ControlError&&!error.message.includes('private'));
});

test('isolated Chromium controls exclude secrets, stale or covered nodes, and type only plain text into the approved field',
  {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
    const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
    const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
    t.after(()=>host.close());
    const page=await host.newPage();
    await page.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<!DOCTYPE html><body></body>'}));
    await page.goto(URL_PAGE);
    await page.setContent('<!doctype html><body style="height:2000px">'+
      '<button id="send" onclick="window.taps++">Send<span style="opacity:0">private</span></button><input id="search" type="search" placeholder="Search" value="draft">'+
      '<div contenteditable="true" class="input-message-input" aria-label="Сообщение" role="textbox">draft</div>'+
      '<input type="password" value="private"><input type="file"><input autocomplete="one-time-code" placeholder="private">'+
      '<label>Пароль<input type="text" placeholder="private"></label><input name="otpCode" placeholder="private">'+
      '<button formaction="javascript:void(0)">private</button><button style="color:transparent">private</button>'+
      '<input type="text" autocomplete="cc-number" value="private"><textarea aria-label="Notes">draft</textarea>'+
      '<form><input type="password"><button>private</button></form><button hidden>private</button>'+
      '<button style="opacity:0">private</button><button disabled>private</button>'+
      '<a href="javascript:void(0)">private</a><a href="https://safe.invalid/path?token=private">private</a>'+
      '<a href="https://safe.invalid/page">Docs</a><button>Оплатить</button><iframe srcdoc="<button>private</button>"></iframe>'+
      '<button style="position:absolute;top:1200px">private</button><script>window.taps=0;window.enters=0;'+
      'document.addEventListener("keydown",e=>{if(e.key==="Enter")window.enters++;});</script>');
    const cdp=await page.context().newCDPSession(page);
    const {frameTree}=await cdp.send('Page.getFrameTree');
    const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'mac-controls-test'});
    const {wc,state,list,act}=fixture();
    wc.executeJavaScriptInIsolatedWorld=async (world,[{code}])=>{
      const r=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true});
      assert.equal(r.exceptionDetails,undefined);
      return r.result.value;
    };
    const find=(text,needle)=>text.split('\n').find(line=>line.includes(needle))?.split(' ')[0];
    const first=await list();
    for(const caption of ['Send','Search','Сообщение','Notes','Docs → safe.invalid']) assert.match(first,new RegExp(caption));
    assert.doesNotMatch(first,/draft|private|оплатить|https:|secret/i);
    assert.equal(await page.evaluate(()=>typeof window.__mouseMacControls),'undefined');
    state.during=()=>page.evaluate(()=>{const b=document.querySelector('#send');b.replaceWith(b.cloneNode(true));});
    await assert.rejects(act({action:'click',target:find(first,'Send')}),ControlError);
    assert.equal(await page.evaluate(()=>window.taps),0);
    state.during=()=>page.evaluate(()=>document.body.insertAdjacentHTML('beforeend','<div id="shield" style="position:fixed;inset:0"></div>'));
    await assert.rejects(act({action:'click',target:find(await list(),'Send')}),ControlError);
    assert.equal(await page.evaluate(()=>window.taps),0);
    delete state.during;
    await page.evaluate(()=>document.querySelector('#shield').remove());
    await act({action:'click',target:find(await list(),'Send')});
    assert.equal(await page.evaluate(()=>window.taps),1);
    const value=' + Привет <b> ! ");window.taps=999;//';
    for(const [label,selector] of [['Search','#search'],['Сообщение','[contenteditable]'],['Notes','textarea']]){
      await act({action:'type',target:find(await list(),label),value});
      assert.equal(await page.locator(selector).evaluate(el=>el.isContentEditable?el.textContent:el.value),'draft'+value);
    }
    assert.equal(await page.evaluate(()=>window.taps),1);
    assert.equal(await page.evaluate(()=>window.enters),0);
    await list();await act({action:'scroll',value:'down'});
    assert.ok(await page.evaluate(()=>scrollY>0));
  });

test('Telegram notification changes preserve only the exact chat, target and locally typed draft',
  {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
    const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
    const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
    t.after(()=>host.close());
    const page=await host.newPage();
    // Local fixture only, every resource is intercepted. No Telegram account.
    const html=`<!doctype html><title>Telegram Web</title>
      <div class="topbar"><div class="user-title"><span class="peer-title" data-peer-id="71">Test Recipient</span></div></div>
      <div class="chat-input">
        <div class="input-message-input" data-peer-id="71" contenteditable="true" style="min-height:40px" aria-label="Message"></div>
        <button class="btn-send send" aria-label="Отправить" onclick="window.taps++">Отправить</button>
      </div>
      <button onclick="window.taps+=10">Отправить</button>
      <script>window.taps=0;</script>`;
    await page.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:html}));
    const cdp=await page.context().newCDPSession(page);
    async function open(url='https://web.telegram.org/k/#@test_peer') {
      await page.goto('about:blank');
      await page.goto(url);
      const {frameTree}=await cdp.send('Page.getFrameTree');
      const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'telegram-control-fixture'});
      const f=fixture({
        list:()=>[{kind:'click',description:'Mouse · Focus',action:'focus_window'}],
        prepare:()=>'',deadline:()=>Infinity,record(){},typed(){},
        perform:async(row,wc,op,valid)=>{assert.ok(valid());f.state.runs.push(op.action);return 'ok';}
      });
      f.state.url=url;
      f.row.site=new URL(url).hostname;
      f.wc.executeJavaScriptInIsolatedWorld=async (world,[{code}])=>{
        const r=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true});
        assert.equal(r.exceptionDetails,undefined);
        return r.result.value;
      };
      f.target=async caption=>{
        const rows=await f.list();
        assert.doesNotMatch(rows,/test_peer|Test Recipient|Привет|private|https:\/\//i);
        const matches=rows.split('\n').filter(s=>s.endsWith(' · '+caption));
        assert.equal(matches.length,1,rows);
        return matches[0].split(' ')[0];
      };
      f.type=async()=>f.act({action:'type',target:await f.target('Message'),value:'Привет 😄'});
      return f;
    }
    const f=await open();
    f.state.during=()=>page.evaluate(()=>{document.title='1 уведомление';});
    await f.type();
    assert.equal(await page.locator('[contenteditable]').textContent(),'Привет 😄');
    f.state.during=()=>page.evaluate(()=>{document.title='Telegram Web';});
    await f.act({action:'click',target:await f.target('Отправить')});
    assert.equal(await page.evaluate(()=>window.taps),1);
    assert.doesNotMatch(await f.list(),/Отправить/);
    f.state.during=()=>page.evaluate(()=>{document.title='2 уведомления';});
    await f.act({action:'click',target:await f.target('Mouse · Focus')});
    assert.deepEqual(f.state.runs,['focus_window']);
    assert.equal(await page.evaluate(()=>typeof window.__mouseTelegramDraft),'undefined');
    for (const change of [
      ()=>{document.title='Different person';},
      ()=>{location.hash='@another';},
      ()=>{document.querySelector('.peer-title').textContent='Someone else';},
      ()=>{document.querySelector('.peer-title').dataset.peerId='72';},
      ()=>{document.querySelector('[contenteditable]').dataset.peerId='72';},
      ()=>{document.querySelector('[contenteditable]').textContent='private';},
      ()=>{document.querySelector('[contenteditable]').dispatchEvent(new Event('input'));},
      ()=>{const b=document.querySelector('.btn-send');b.replaceWith(b.cloneNode(true));},
      ()=>{document.body.append(document.querySelector('.btn-send'));}
    ]) {
      const a=await open();
      await a.type();
      const target=await a.target('Отправить');
      a.state.during=async()=>{
        await page.evaluate(()=>{document.title='1 уведомление';});
        await page.evaluate(change);
      };
      await assert.rejects(a.act({action:'click',target}),ControlError);
      assert.equal(await page.evaluate(()=>window.taps),0);
    }
    const b=await open();
    await b.type();
    await page.evaluate(()=>{document.querySelector('[contenteditable]').textContent='private';});
    assert.doesNotMatch(await b.list(),/Отправить|Message|private/);
    for (const url of ['https://web.telegram.org/k/','https://controls.invalid/k/#@test_peer']) {
      const a=await open(url);
      a.state.during=()=>page.evaluate(()=>{document.title='1 notification';});
      await assert.rejects(a.act({action:'click',target:await a.target('Mouse · Focus')}),ControlError);
      assert.deepEqual(a.state.runs,[]);
    }
  });


test('Mac79 Telegram preserves a single Tiptap commit and binds send to the exact composer and draft',
  {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
    const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
    const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
    t.after(()=>host.close());
    const page=await host.newPage();
    const cdp=await page.context().newCDPSession(page);
    const telegram='https://web.telegram.org/k/#@local_fixture';
    // Intercept the entire page, including subresources. No live Telegram account.
    await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
    const draft='Тест машины 😄';
    const sendIds=rows=>rows.split('\n').filter(s=>/ · click · .*?(?:Отправить|Send)/iu.test(s)).map(s=>s.split(' ')[0]);
    async function open({url=telegram,sibling=false,role=false,named=false,preexisting=false,commit=false,variantA=false}={}){
      await page.goto('about:blank');
      await page.goto(url);
      const glyph=role?'<span class="tgico">\ue900</span>':'<span><svg width="20" height="20"><path d="M1 1L19 10L1 19Z"/></svg></span>';
      const tag=role?'div':'button';
      const button=variantA?'<button type="button" class="main-button send" data-testid="composer-main-button" aria-label="Send (Enter)">Go</button>':`<${tag} role="button" class="btn-send send" ${named?'aria-label="Отправить"':''}>${glyph}</${tag}>`;
      await page.setContent(`<!doctype html><title>Telegram Web</title>
        <style>.input-message-input{min-height:40px}.btn-send{width:48px;height:48px;display:inline-block}</style>
        <div class="topbar"><div class="user-title"><span class="peer-title" data-peer-id="72">Fixture Peer</span></div></div>
        <div class="${variantA?'Composer':'chat-input-container'}"><div class="chat-input">
          <div ${variantA?'id="editable-message-text" data-testid="message-input"':''} ${commit?'data-chat-input-editor="tiptap"':''} class="input-message-input" contenteditable="true" data-peer-id="72" aria-label="Message">${preexisting?draft:''}</div>
          <input type="file" hidden>
          ${sibling?'':button}
        </div>${sibling?button:''}</div>
        <script>window.taps=0;window.enters=0;window.echoes=0;
          // Simulate the editor's commit in the next microtask. As in Web K,
          // the first input is intercepted and a synthetic update follows.
          const input=document.querySelector('[contenteditable]');
          if(input.dataset.chatInputEditor==='tiptap'){
            const send=document.querySelector('.btn-send');
            send.className='btn-send record';
            send.setAttribute('aria-label','Отправка голосовых');
            input.addEventListener('input',e=>{
              if(!e.isTrusted)return;
              e.stopImmediatePropagation();
              queueMicrotask(()=>{
                send.className='btn-send send';
                send.setAttribute('aria-label','Отправить');
                const p=document.createElement('p');
                p.textContent=input.textContent;
                const end=document.createElement('p');
                end.innerHTML='<br class="ProseMirror-trailingBreak">';
                input.replaceChildren(p,end);
                window.echoes++;
                input.dispatchEvent(new Event('input',{bubbles:true,cancelable:true}));
              });
            },true);
          }
          document.addEventListener('click',e=>{if(e.target.closest('.btn-send,.main-button'))window.taps++;});
          document.addEventListener('keydown',e=>{if(e.key==='Enter')window.enters++;});
        </script>`);
      const {frameTree}=await cdp.send('Page.getFrameTree');
      const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'telegram-icons'});
      const f=fixture();
      f.row.site=new URL(url).hostname;f.state.url=url;
      f.wc.executeJavaScriptInIsolatedWorld=async (world,[{code}])=>{
        assert.equal(world,1488);
        const r=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true});
        assert.equal(r.exceptionDetails,undefined);
        return r.result.value;
      };
      const before=await f.list();
      assert.deepEqual(sendIds(before),[]);
      assert.doesNotMatch(before,/Тест машины|Fixture Peer|local_fixture/);
      if(preexisting){assert.doesNotMatch(before,/ · type · /);return f;}
      const field=before.match(/^(c\d+) · type · /m);
      assert.ok(field,before);
      await f.act({action:'type',target:field[1],value:draft});
      assert.equal(await page.locator('[contenteditable]').textContent(),draft);
      return f;
    }
    async function sendTarget(f){
      const rows=await f.list(),ids=sendIds(rows);
      assert.doesNotMatch(rows,/Тест машины|Fixture Peer|local_fixture/);
      assert.equal(ids.length,1,rows);
      return ids[0];
    }
    // Check the same turn, a later identical echo, real edits, toggled AI
    // rewrite and recording, including failures during native approval.
    const active=await open({commit:true});
    assert.equal(await page.evaluate(()=>window.echoes),1);
    const commitButton=await sendTarget(active);
    await active.act({action:'click',target:commitButton});
    assert.deepEqual(await page.evaluate(()=>[window.taps,window.enters]),[1,0]);
    for(const kind of ['beforeinput','input','record','ai','paid','helper','rewrite']){
      const f=await open({commit:true}),target=await sendTarget(f);
      f.state.during=()=>page.evaluate(kind=>{
        const box=document.querySelector('.chat-input'),input=box.querySelector('[contenteditable]');
        if(kind==='record')box.classList.add('is-recording');
        else if(kind==='ai')box.querySelector('.btn-send').classList.add('has-ai-send-style');
        else if(kind==='paid')box.insertAdjacentHTML('beforeend','<div class="btn-send-stars-badge--active"></div>');
        else if(kind==='helper')box.classList.add('is-helper-active');
        else if(kind==='rewrite')input.querySelector('p').textContent='changed';
        else input.dispatchEvent(new Event(kind,{bubbles:true,cancelable:true}));
      },kind);
      await assert.rejects(f.act({action:'click',target}),ControlError,kind);
      assert.equal(await page.evaluate(()=>window.taps),0);
    }
    const a=await open({url:'https://web.telegram.org/a/#1234',variantA:true});
    await a.act({action:'click',target:await sendTarget(a)});
    assert.deepEqual(await page.evaluate(()=>[window.taps,window.enters]),[1,0]);
    await open({preexisting:true});
    for(const args of [{named:true},{},{sibling:true},{role:true}]){
      const f=await open(args);
      if(args.role)await page.evaluate(()=>{
        const img=document.createElement('img');
        img.className='emoji';img.alt='😄';
        document.querySelector('[contenteditable]').replaceChildren('Тест машины\u00a0',img);
      });
      const target=await sendTarget(f);
      f.state.during=()=>page.evaluate(()=>{document.title='1 уведомление';});
      await f.act({action:'click',target});
      await assert.rejects(f.act({action:'click',target}),ControlError);
      assert.deepEqual(await page.evaluate(()=>[window.taps,window.enters]),[1,0]);
      assert.deepEqual(sendIds(await f.list()),[]);
    }
    for(const state of ['record','edit','schedule','duplicate','file','reply','recipient','text']){
      const f=await open({sibling:true});
      const target=await sendTarget(f);
      f.state.during=()=>page.evaluate(state=>{
        const button=document.querySelector('.btn-send');
        if(state==='duplicate')button.after(button.cloneNode(true));
        else if(state==='file'){
          const data=new DataTransfer();
          data.items.add(new File(['local'],'sample.txt'));
          document.querySelector('input[type=file]').files=data.files;
        }else if(state==='reply')document.querySelector('.chat-input').insertAdjacentHTML('afterbegin','<div class="reply-wrapper active">Different message</div>');
        else if(state==='recipient')document.querySelector('.peer-title').dataset.peerId='73';
        else if(state==='text')document.querySelector('[contenteditable]').append('!');
        else button.className='btn-send '+state;
      },state);
      await assert.rejects(f.act({action:'click',target}),ControlError,state);
      assert.deepEqual(await page.evaluate(()=>[window.taps,window.enters]),[0,0],state);
      assert.deepEqual(sendIds(await f.list()),[],state);
    }
    const other=await open({url:'https://controls.invalid/k/#@local_fixture'});
    assert.deepEqual(sendIds(await other.list()),[]);
  });
