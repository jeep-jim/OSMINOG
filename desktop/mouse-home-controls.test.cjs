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

function captureInputs() {
  const commands=require('./mouse/home-shell.js'),prepared=[],performed=[];
  const items=commands.catalogue.filter(item=>['capture:region','capture:draw'].includes(item.id));
  const f=fixture({
    list:()=>items.map(item=>({...item,target:item.id,description:'Mouse · '+item.label})),
    prepare:(_wc,item,value)=>{prepared.push({target:item.target,value});return commands.request(item.target,value).value;},
    perform:async(_row,_wc,op,valid)=>{assert.equal(valid(),true);performed.push(op);return 'applied';},
    deadline:()=>Infinity,record(){}
  });
  const target=async id=>{
    const caption='Mouse · '+items.find(item=>item.id===id).label;
    const line=(await f.list()).split('\n').find(line=>line.endsWith(' · '+caption));
    assert.ok(line);return line.split(' · ')[0];
  };
  return Object.assign(f,{prepared,performed,target,
    input:async(id,value)=>f.act({action:'type',target:await target(id),value})});
}

test('capture coordinates retain full floating-point precision through approval and dispatch',async()=>{
  const f=captureInputs();
  // The installed fixture computes these percentages from a quarter-pixel
  // crop margin. Decimal digits are coordinates, not card-number text.
  const x=128.25/1040*100,y=96.25/760*100;
  const region=JSON.stringify([0,0,x,y]);
  const draw=JSON.stringify({tool:'line',points:[[x,y],[90-x,90-y]],color:'#ff0000',width:4});
  for(const [id,value] of [['capture:region',region],['capture:draw',draw]]){
    const handle=await f.target(id);
    assert.equal(await f.act({action:'type',target:handle,value}),'applied');
    assert.deepEqual(f.prepared.at(-1),{target:id,value});
    assert.deepEqual(f.performed.at(-1),{action:'apply_setting',target:id,value});
    assert.equal(f.state.prompts.at(-1).action,'apply_setting');
    assert.equal(f.state.prompts.at(-1).value,value);
    await assert.rejects(f.act({action:'type',target:handle,value}),ControlError);
  }
  assert.equal(f.state.prompts.length,2);assert.equal(f.performed.length,2);
  // The exception belongs only to validated native capture parameters.
  const page=fixture();await page.list();
  await assert.rejects(page.act({action:'type',target:'c2',value:region}),ControlError);
  assert.deepEqual(page.state.prompts,[]);
});

test('capture parameter validation keeps malformed geometry and sensitive annotation text out of approval',async()=>{
  const f=captureInputs(),point=[128.25/1040*100,96.25/760*100];
  for(const value of ['[0,0,0,20]','[0,0,101,20]','[90,0,20,20]',
    '[0,0,"12.33173076923077",20]','[0,0,null,20]','[0,0,1e999,20]',
    '[0,0,12.33173076923077,20,1]','[0,0,12.33173076923077,20']){
    await assert.rejects(f.input('capture:region',value),ControlError,value);
  }
  for(const text of ['4242424242424242','4242 4242 4242 4242','api key: private','Пароль: private']){
    await assert.rejects(f.input('capture:draw',JSON.stringify({tool:'text',points:[point],text})),ControlError);
  }
  const escaped=JSON.stringify({tool:'text',points:[point],text:'4'.repeat(16)}).replace('4'.repeat(16),'\\u0034'.repeat(16));
  await assert.rejects(f.input('capture:draw',escaped),ControlError);
  const duplicate='{"tool":"text","points":'+JSON.stringify([point])+',"text":"4242424242424242","text":"Note"}';
  await assert.rejects(f.input('capture:draw',duplicate),ControlError);
  for(const data of [
    {tool:'line',points:[point,[101,50]]},
    {tool:'line',points:[point,[50,50]],width:17},
    {tool:'line',points:[point,[50,50]],text:'hidden'},
    {tool:'text',points:[point],text:'Note',unexpected:4242424242424242}
  ])await assert.rejects(f.input('capture:draw',JSON.stringify(data)),ControlError);
  assert.deepEqual(f.state.prompts,[]);assert.deepEqual(f.performed,[]);
  const benign=JSON.stringify({tool:'text',points:[point],text:'Заметка',font:24});
  assert.equal(await f.input('capture:draw',benign),'applied');
  assert.equal(f.performed.at(-1).value,benign);
});

test('validated capture coordinates still require current context and explicit approval',async()=>{
  const value=JSON.stringify([0,0,128.25/1040*100,96.25/760*100]);
  for(const mutate of [f=>{f.state.approved=false;},f=>{f.state.valid=false;},
    f=>{f.state.url+='#changed';},f=>{f.wc.mainFrame.routingId++;}]){
    const f=captureInputs();f.state.during=()=>mutate(f);
    await assert.rejects(f.input('capture:region',value),ControlError);
    assert.equal(f.state.prompts.length,1);assert.deepEqual(f.performed,[]);
  }
});

test('page image crop validates numeric geometry before requesting approval',async()=>{
  const f=fixture({list:()=>[],deadline:()=>Infinity,record(){}});
  f.state.rows=[{kind:'type',caption:'Picture region',role:'crop'}];
  f.state.approved=false;
  for(const value of ['[0,0,"12.33173076923077",20]','[0,0,0,20]','[90,0,20,20]']){
    const target=(await f.list()).split(' · ')[0];
    await assert.rejects(f.act({action:'type',target,value}),ControlError);
  }
  assert.deepEqual(f.state.prompts,[]);
  const value=JSON.stringify([0,0,128.25/1040*100,96.25/760*100]);
  const target=(await f.list()).split(' · ')[0];
  await assert.rejects(f.act({action:'type',target,value}),error=>error instanceof ControlError&&/не подтвердил/.test(error.message));
  assert.equal(f.state.prompts.length,1);assert.equal(f.state.prompts[0].value,value);
  assert.deepEqual(f.state.runs,[]);
});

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

test('Mac80 Telegram explicit send survives delayed Tiptap commits, rechecks consent and never sends ordinary typing',
  {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
    const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
    const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
    t.after(()=>host.close());
    const page=await host.newPage(),cdp=await page.context().newCDPSession(page);
    // Local, fully intercepted Web K surface. No login, site scripts or network.
    await page.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html>'}));
    const url='https://web.telegram.org/k/#107';
    const message='Здравствуйте! Какой у вас бюджет на автомобиль под ключ?';
    const target=/^(c\d+) · type · Mouse · Telegram · Написать и отправить в этот чат$/m;
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    async function open({address=url,preexisting=false,change=''}={}){
      await page.goto('about:blank');
      await page.goto(address);
      await page.setContent(`<!doctype html><title>Telegram Web</title>
        <style>.input-message-input{min-height:45px;width:340px}.btn-send{width:42px;height:42px}p{margin:0}</style>
        <div class="chat">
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
          stats.clicks.push([editor.dataset.peerId,editor.textContent,stats.commits]);
          if(change==='unknown')return; // No acknowledgement and no retry.
          const bubble=document.createElement('div');
          bubble.className='bubble is-out';
          bubble.dataset.mid='114';
          bubble.innerHTML='<div class="bubble-content"><div class="message"></div></div>';
          bubble.querySelector('.message').textContent=editor.textContent;
          document.querySelector('.bubbles-inner').append(bubble);
          editor.replaceChildren();
        });
        editor.addEventListener('input',e=>{
          if(!e.isTrusted)return;
          e.stopImmediatePropagation();
          stats.inserts++;
          const content=editor.textContent;
          const commit=()=>{
            // Recreate the text nodes, not the recipient or editor. Match
            // Tiptap's non-breaking spaces and technical empty paragraph.
            const p=document.createElement('p'),end=document.createElement('p');
            p.textContent=content.replace(' ','\u00a0');
            end.innerHTML='<br class="ProseMirror-trailingBreak">';
            editor.replaceChildren(p,end);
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
  });

test('Mac81 native Telegram watch cannot escape its lease, document or session, or retry an uncertain commit',async()=>{
  const {telegramWatch}=require('./mouse-home-controls.cjs');
  for(const scenario of ['success','expired','changed-frame','revoked','timeout','unknown-echo','changed-url','new','bad-id','unsafe','manual']){
    const {wc,state}=fixture(),peer={wc,url:state.url='https://web.telegram.org/k/#107'};
    const controller=new AbortController(),sessionId='watch-'+scenario;
    const opts={sessionId,until:Infinity,valid:()=>state.valid,signal:controller.signal};
    const doStep=(command,data)=>telegramWatch(peer,command,{...opts,...data});
    let clicks=0,checks=0;
    wc.executeJavaScriptInIsolatedWorld=async (world,[{code}])=>{
      assert.equal(world,1488);
      const op=JSON.parse(code.slice(code.lastIndexOf('({"url"')>=0?code.lastIndexOf('({"url"')+1:code.lastIndexOf('({"command"')+1,-1));
      assert.equal(op.watchId,sessionId);
      state.scripts.push(op.command);
      switch(op.command){
        case 'watch-bind':return {name:'Local fixture'};
        case 'watch-poll':return {items:[{id:'1',text:scenario==='unsafe'?'пароль: secret':'Когда?'}]};
        case 'watch-prepare':return scenario==='new'?'new':true;
        case 'run':
          if(scenario==='revoked')controller.abort();
          if(scenario==='changed-frame')wc.mainFrame.routingId++;
          if(scenario==='changed-url')state.url+='_5';
          return true;
        case 'telegram-review':return scenario==='manual'?'text':++checks===1?'pending':'ready';
        case 'telegram-commit':clicks++;return scenario==='timeout'?null:'clicked';
        case 'watch-echo':return scenario==='unknown-echo'?'changed':'sent';
        case 'watch-release':return true;
        default:throw Error('unexpected step');
      }
    };
    assert.deepEqual(await doStep('bind'),{name:'Local fixture'});
    assert.equal(await doStep('poll',{sessionId:'other'}),'changed');
    const observed=await doStep('poll');
    if(scenario==='unsafe'){assert.equal(observed,'unsafe');continue;}
    assert.deepEqual(observed,{items:[{id:'1',text:'Когда?'}]});
    const data={through:scenario==='bad-id'?'2':'1',text:'Сейчас.'};
    if(scenario==='expired')data.until=1;
    const outcome=await doStep('send',data);
    if(scenario==='new')assert.equal(outcome,'new');
    else if(scenario==='success')assert.equal(outcome,'sent');
    else if(['timeout','unknown-echo'].includes(scenario))assert.equal(outcome,'uncertain');
    else assert.ok(['changed','editor'].includes(outcome),scenario);
    assert.equal(await doStep('send',data),'changed');
    assert.equal(clicks,['success','timeout','unknown-echo'].includes(scenario)?1:0,scenario);
    assert.equal(state.scripts.filter(s=>s==='watch-release').length,1,scenario);
  }
});

test('Mac81 Chromium direct Telegram K and A wake only on new, visible incoming text and require a positive outgoing receipt',
  {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
    const {telegramWatch}=require('./mouse-home-controls.cjs');
    const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
    const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
    t.after(()=>host.close());
    const page=await host.newPage(),cdp=await page.context().newCDPSession(page),errors=[];
    // All resources are intercepted, no Telegram connection or credentials.
    await page.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><title>Telegram Web</title>'}));
    page.on('pageerror',error=>errors.push(error.message));
    async function open(variant='k',mode='success'){
      const {wc,state}=fixture(),k=variant==='k';
      const url=state.url='https://web.telegram.org/'+variant+'/#107';
      await page.goto('about:blank');
      await page.goto(url);
      await page.evaluate(({k,mode})=>{
        const chat=document.createElement('div');
        document.body.append(chat);
        chat.className=k?'chat':'middle-column';
        if(!k)chat.id='MiddleColumn';
        chat.innerHTML=k?
          '<div class="topbar"><div class="user-title"><span class="peer-title" data-peer-id="107">Local fixture</span></div></div><div class="bubbles scrolled-down"><div class="bubbles-inner bubbles-remover"></div><div class="bubbles-inner active-thread"></div></div>':
          '<div data-testid="chat-header-info"><div class="title">Local fixture</div></div><div class="MessageList active-thread"></div>';
        const composer=document.createElement('div');
        composer.className=k?'chat-input-container':'Composer';
        composer.innerHTML='<div aria-label="Message" role="textbox" contenteditable="true" style="min-height:40px" '+
          (k?'class="input-message-input" data-peer-id="107" data-chat-input-editor="tiptap"':'id="editable-message-text" data-testid="message-input"')+
          '></div><button aria-label="Send" '+(k?'class="btn-send send"':'class="main-button send" data-testid="composer-main-button"')+'>Send</button>';
        chat.append(composer);
        const list=chat.querySelector('.active-thread'),input=composer.firstChild;
        window.stats={clicks:0,inserts:0};
        window.add=(id,body,out=false)=>{
          const b=document.createElement('div');
          if(k){
            b.dataset.peerId='107';
            b.dataset.mid=id;
            b.className=out?'bubble is-out is-sent':'bubble is-in';
            b.innerHTML='<div class="bubble-content"><div class="message spoilers-container"></div></div>';
          }else{
            list.querySelector('.last-in-list')?.classList.remove('last-in-list');
            b.dataset.messageId=id;
            b.className='Message message-list-item last-in-list'+(out?' own':'');
            b.innerHTML='<div class="message-content"><div class="text-content"></div></div>';
          }
          const content=b.firstChild.firstChild;
          content.textContent=body;
          content.insertAdjacentHTML('beforeend',k?'<span class="time">10:14</span><span class="reply">Old quote</span>':
            '<span class="MessageMeta">10:14'+(out?'<span class="MessageOutgoingStatus" data-status="succeeded"></span>':'')+'</span>');
          list.append(b);return b;
        };
        window.add('10','Historical text');
        window.add('11','Previously sent',true);
        input.addEventListener('input',e=>{
          if(!e.isTrusted)return;
          window.stats.inserts++;
          if(mode==='arrival')window.add('13','Точнее?');
          if(mode==='peer')setTimeout(()=>{chat.querySelector('.peer-title').dataset.peerId='208';},40);
          if(mode==='amend')setTimeout(()=>{list.lastChild.firstChild.firstChild.textContent='Edited question';},40);
        });
        composer.querySelector('button').onclick=()=>{
          window.stats.clicks++;
          const answer=input.textContent;
          input.replaceChildren();
          const bubble=window.add('17',mode==='wrong'?'Different reply':answer,true);
          if(k){
            bubble.classList.remove('is-sent');bubble.classList.add('is-sending');
            setTimeout(()=>{bubble.classList.remove('is-sending');bubble.classList.add('is-sent');},190);
          }
          if(mode==='success')window.add('18','Ещё вопрос?');
        };
      },{k,mode});
      const {frameTree}=await cdp.send('Page.getFrameTree');
      const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'telegram-watch-fixture'});
      wc.executeJavaScriptInIsolatedWorld=async(world,[{code}])=>{
        if(world!==1488)errors.push('unexpected world');
        const r=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true});
        if(r.exceptionDetails)errors.push(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
        return r.result.value;
      };
      const sessionId='telegram-'+variant+mode;
      return (command,data={})=>telegramWatch({wc,url},command,{sessionId,until:Infinity,valid:()=>true,...data});
    }
    for(const variant of ['k','a']){
      const watch=await open(variant);
      assert.deepEqual(await watch('bind'),{name:'Local fixture'});
      assert.equal(await page.evaluate(()=>typeof window.__mouseTelegramWatch),'undefined');
      assert.deepEqual(await watch('poll'),{items:[]});
      await page.evaluate(()=>{
        document.title='1 notification';
        const list=document.querySelector('.active-thread');
        list.firstChild.firstChild.firstChild.textContent='Old edit';
        list.prepend(window.add('9','Backfill'));
        if(list.classList.contains('MessageList'))list.lastChild.classList.add('last-in-list');
      });
      assert.deepEqual(await watch('poll'),{items:[]});
      await page.evaluate(()=>{window.add('12','Первый вопрос');});
      const first={id:'12',text:'Первый вопрос'};
      assert.deepEqual(await watch('poll'),{items:[first]});
      await page.evaluate(()=>{window.add('13','Второй вопрос');});
      assert.equal(await watch('send',{through:'12',text:'Устаревший ответ'}),'new');
      assert.deepEqual(await page.evaluate(()=>window.stats),{clicks:0,inserts:0});
      const batch={items:[first,{id:'13',text:'Второй вопрос'}]};
      assert.deepEqual(await watch('poll'),batch);
      assert.deepEqual(await watch('poll'),batch);
      assert.equal(await watch('send',{through:'13',text:'Ответ на оба вопроса'}),'sent');
      assert.deepEqual(await page.evaluate(()=>window.stats),{clicks:1,inserts:1});
      assert.deepEqual(await watch('poll'),{items:[{id:'18',text:'Ещё вопрос?'}]});
      await watch('release');
      assert.equal(await watch('poll'),'changed');
    }
    for(const mode of ['wrong','peer','arrival','amend','draft','out','secret','old-thread','editor','url','edit-and-undo']){
      const watch=await open('k',mode);
      if(mode==='draft')await page.evaluate(()=>{document.querySelector('[contenteditable]').textContent='my draft';});
      if(mode==='old-thread')await page.evaluate(()=>{document.querySelector('.bubbles').classList.remove('scrolled-down');});
      if(mode==='draft'||mode==='old-thread'){assert.equal(typeof await watch('bind'),'string');continue;}
      assert.deepEqual(await watch('bind'),{name:'Local fixture'});
      await page.evaluate(mode=>{
        window.add('12',mode==='secret'?'Код доступа 234567':'Пример',mode==='out');
        const e=document.querySelector('[contenteditable]');
        if(mode==='editor')e.replaceWith(e.cloneNode(true));
        if(mode==='url')location.hash='#208';
        if(mode==='edit-and-undo'){
          e.dispatchEvent(new InputEvent('beforeinput',{bubbles:true,data:'a'}));
          e.textContent='a';e.textContent='';
        }
      },mode);
      const polled=await watch('poll');
      if(['wrong','peer','arrival','amend'].includes(mode)){
        assert.deepEqual(polled,{items:[{id:'12',text:'Пример'}]});
        const send=()=>watch('send',{through:'12',text:'Ответ'});
        const result=await send();
        assert.notEqual(result,'sent',mode);
        assert.equal(await send(),'changed');
      }else assert.equal(typeof polled,'string',mode);
      assert.equal(await page.evaluate(()=>window.stats.clicks),mode==='wrong'?1:0,mode);
    }
    assert.deepEqual(errors,[]);
  });
