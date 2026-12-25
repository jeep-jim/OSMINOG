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
