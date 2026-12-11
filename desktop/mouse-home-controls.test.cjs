'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createControls,ControlError}=require('./mouse-home-controls.cjs');
const URL_PAGE='https://controls.invalid/current';

function fixture() {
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
