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
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:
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
      if(mode==='runner'){
        const mouse=text.match(/"mouse":"([a-f0-9]+)"/)?.[1];
        const response=window.count===1?{mouse,action:'preview_room',args:{room:2,seconds:5}}:
          {mouse,action:'done',answer:text.includes('preview completed')?'Показал вторую и вернулся':'missing result'};
        append('assistant',JSON.stringify(response));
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
    if(mode==='duplicate')document.querySelector('section').append(document.createElement('textarea'));
    if(mode==='attachment')document.querySelector('section').insertAdjacentHTML('afterbegin','<span data-testid="attachment">File</span>');
    if(mode==='edit')box.addEventListener('input',()=>setTimeout(()=>{box.value='user was typing';},35));
  },{deep,gpt,mode,json:answer(id)});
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
