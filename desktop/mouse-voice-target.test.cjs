'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {activate,voice,copy,paste,media,ready,requestCode,endVoice,resetClipboard}=require('./mouse-voice-target.cjs');
const phrase='Я дома. Поздоровайся и спроси, чем помочь.';
const gpt='https://chatgpt.com/c/sample';
const ai='<section><textarea id="prompt-textarea"></textarea><button type=button aria-label="Send message">→</button></section>';
const transcript='<article data-role=user>Привет</article><article data-role=assistant>Ответ</article>';
const memory=()=>({value:'initial',writeText(v){this.value=v;},readText(){return this.value;}});
function stub(url=gpt){
  const wc={mainFrame:{},getURL:()=>url,isDestroyed:()=>false,isLoadingMainFrame:()=>false,
    executeJavaScriptInIsolatedWorld:async()=>{wc.calls++;return true;},calls:0};
  return {wc,valid:()=>true,clipboard:memory()};
}
test('exact HTTPS, no arbitrary site, restricted path, stale controller or implicit authority',async()=>{
  for(const url of ['http://chatgpt.com/','https://chatgpt.com.evil.test/','https://user@chatgpt.com/',
    'https://chatgpt.com:8443/','https://claude.ai/settings','https://chatgpt.com/login',
    'https://chatgpt.com/?token=demo','https://gemini.google.com/auth','javascript:void(0)']){
    const o=stub(url);
    assert.equal((await activate(o)).ok,false);
    assert.equal((await voice(o)).handedOff,false);
    assert.equal(o.wc.calls,0);
  }
  for(const update of [{valid:()=>false},{valid:()=>undefined},{signal:AbortSignal.abort()}]){
    const o={...stub(),...update};
    for(const fn of [activate,voice,copy,paste])assert.equal((await fn(o)).ok,false);
    assert.equal(o.wc.calls,0);
  }
});
test('copy rejects credentials, silently changed or revoked text and pending work on lock',async()=>{
  const o=stub();
  for(const value of ['123 456','код подтверждения 124546','12345 — код входа в чат','password: demo','API_KEY="example"',
    '1234 5678 9101 1213','javascript:alert(1)','\u200bhidden','sk-0123456789abcdef','x'.repeat(16385)]){
    o.wc.executeJavaScriptInIsolatedWorld=async()=>value;
    assert.equal((await copy(o)).ok,false);
    assert.equal(o.clipboard.value,'initial');
  }
  o.wc.executeJavaScriptInIsolatedWorld=async()=>'let answer = 42;';
  assert.equal((await copy(o)).ok,true);
  o.clipboard.value='tampered';
  assert.equal((await paste(o)).ok,false);
  assert.equal((await copy(o)).ok,true);
  resetClipboard();
  assert.equal((await paste(o)).ok,false);
  o.wc.executeJavaScriptInIsolatedWorld=async()=>{resetClipboard();return 'new';};
  assert.equal((await copy(o)).ok,false);
  assert.equal(o.clipboard.value,'let answer = 42;');
});
test('late cancellation, duplicate invocation, uncertain dispatch, no implicit retry',async()=>{
  const o=stub(),c=new AbortController();
  let release;
  o.wc.executeJavaScriptInIsolatedWorld=()=>new Promise(resolve=>{release=resolve;});
  const pending=voice({...o,signal:c.signal});
  assert.equal((await voice(o)).handedOff,false);
  c.abort();
  const result=await pending;
  assert.equal(result.ok,false);
  assert.equal(result.handedOff,true);
  release(true);
  const other=stub();
  other.wc.executeJavaScriptInIsolatedWorld=async()=>{other.wc.calls++;other.wc.mainFrame={};return true;};
  assert.equal((await activate(other)).ok,false);
  assert.equal(other.wc.calls,1);
});
test('requesting a Mouse code accepts only a live existing ChatGPT conversation',async()=>{
 for(const url of ['https://chatgpt.com/','https://chatgpt.com/login','https://claude.ai/new','https://chatgpt.com.evil.test/c/demo']){
  const o=stub(url);assert.equal((await requestCode(o)).ok,false);assert.equal(o.wc.calls,0);
 }
 const o={...stub(),signal:AbortSignal.abort()};assert.equal((await requestCode(o)).ok,false);assert.equal(o.wc.calls,0);
});

// As in mouse-home-chat-adapter.test.cjs, every URL is fulfilled locally.
// These pages exercise real Chromium events and isolated worlds, not accounts.
const chromiumTest={skip:!process.env.PLAYWRIGHT_EXECUTABLE};
async function browser(t){
  const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
  const host=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE});
  t.after(()=>host.close());
  return host;
}
async function fixture(host,url=gpt,html=ai){
  const page=await host.newPage();
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:
    '<!doctype html><meta charset=utf-8><style>textarea,[contenteditable]{width:420px;height:74px}button{min-width:36px;min-height:30px}</style>'+html}));
  await page.goto(url);
  await page.evaluate(()=>{
    window.sent=[];window.pressed=[];
    const field=()=>document.querySelector('textarea,[contenteditable]');
    const submit=()=>window.sent.push(field().value??field().textContent);
    document.addEventListener('submit',e=>{e.preventDefault();window.sent.push('unexpected form submission');});
    document.addEventListener('click',e=>{
      window.pressed.push(e.target.ariaLabel);
      if(['Send message','Отправить'].includes(e.target.ariaLabel))submit();
    });
    document.addEventListener('keydown',e=>{if(e.key==='Enter')submit();});
  });
  const cdp=await page.context().newCDPSession(page);
  const {frameTree}=await cdp.send('Page.getFrameTree');
  const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'voice-fixture'});
  const o=stub(url),errors=[];
  o.page=page;o.wc.getURL=()=>page.url();
  o.wc.executeJavaScriptInIsolatedWorld=async(world,[{code}],gesture)=>{
    if(world!==1495||gesture!==false)errors.push('world or gesture');
    const result=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true,awaitPromise:true});
    if(result.exceptionDetails)errors.push(result.exceptionDetails.exception.description);
    return result.result.value;
  };
  o.done=async()=>{await page.close();assert.deepEqual(errors,[]);};
  return o;
}
test('readiness distinguishes a streaming reply and a draft, while a fixed pairing prompt sends exactly once',chromiumTest,async t=>{
 const host=await browser(t),o=await fixture(host,gpt,transcript+ai);
 assert.equal((await ready(o)).ok,true);assert.deepEqual(await o.page.evaluate(()=>sent),[]);
 await o.page.fill('#prompt-textarea','Personal unsent draft');assert.equal((await ready(o)).reason,'draft');assert.equal((await requestCode(o)).ok,false);
 assert.equal(await o.page.inputValue('#prompt-textarea'),'Personal unsent draft');
 await o.page.fill('#prompt-textarea','');await o.page.evaluate(()=>{const b=document.createElement('button');b.dataset.testid='stop-button';b.textContent='Stop';document.body.append(b);});
 assert.equal((await ready(o)).reason,'busy');assert.equal((await requestCode(o)).ok,false);await o.page.locator('[data-testid=stop-button]').evaluate(b=>b.remove());
 assert.equal((await requestCode(o)).ok,true);assert.deepEqual(await o.page.evaluate(()=>sent),['@Mouse дай код подключения']);
 assert.equal((await requestCode(o)).ok,false);assert.equal((await o.page.evaluate(()=>sent)).length,1);await o.done();
});
test('return to local commands clicks only one explicit end-voice control, including inside a voice dialog',chromiumTest,async t=>{
 const host=await browser(t),o=await fixture(host,gpt,'<dialog open><button type="button" aria-label="End voice conversation">End voice conversation</button></dialog>');
 assert.equal((await endVoice(o)).ok,true);assert.deepEqual(await o.page.evaluate(()=>pressed),['End voice conversation']);
 await o.page.evaluate(()=>{const b=document.querySelector('button');b.ariaLabel='Close';b.textContent='Close';});assert.equal((await endVoice(o)).ok,false);
 await o.page.evaluate(()=>{const b=document.querySelector('button');b.ariaLabel='End voice conversation';b.textContent='End voice conversation';b.parentElement.append(b.cloneNode(true));});assert.equal((await endVoice(o)).ok,false);
 assert.equal((await o.page.evaluate(()=>pressed)).length,1);await o.done();
});
test('media rejects stale commands, wrong origin and arbitrary operations before dispatch',async()=>{
  const o=stub('https://vk.com/music'),options={...o,origin:'https://vk.com',operation:'play'};
  for(const override of [{origin:'https://vk.com.evil.test'},{origin:''},{operation:'send'},{valid:()=>false},
    {signal:AbortSignal.abort()},{...stub('https://vk.com/login')},{...stub('https://vk.com.evil.test/music')}]){
    const target={...options,...override};
    assert.equal((await media(target)).ok,false);
    assert.equal(target.wc.calls,0);
  }
  o.wc.executeJavaScriptInIsolatedWorld=async()=>{o.wc.mainFrame={};return true;};
  assert.equal((await media(options)).ok,false);
});
test('volume changes and playback affect only the single active HTML player',chromiumTest,async t=>{
  // In-memory PCM silence permits real playback without a microphone, network or site account.
  const wave=Buffer.alloc(8044,128);
  wave.write('RIFF',0);wave.writeUInt32LE(wave.length-8,4);wave.write('WAVEfmt ',8);
  wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);wave.writeUInt16LE(1,22);
  wave.writeUInt32LE(8000,24);wave.writeUInt32LE(8000,28);wave.writeUInt16LE(1,32);
  wave.writeUInt16LE(8,34);wave.write('data',36);wave.writeUInt32LE(wave.length-44,40);
  const host=await browser(t),url='https://music.example/player';
  const o=await fixture(host,url,'<audio loop src="data:audio/wav;base64,'+wave.toString('base64')+'"></audio>');
  const act=async operation=>(await media({...o,operation})).ok;
  await o.page.evaluate(async()=>{
    const a=document.querySelector('audio');a.volume=0.95;await a.play();
    document.body.append(a.cloneNode());
  });
  assert.equal(await act('louder'),true);
  assert.deepEqual(await o.page.evaluate(()=>[...document.querySelectorAll('audio')].map(a=>a.volume)),[1,1]);
  assert.equal(await act('quieter'),true);
  assert.deepEqual(await o.page.evaluate(()=>[...document.querySelectorAll('audio')].map(a=>a.volume)),[0.9,1]);
  assert.equal(await act('mute'),true);
  assert.equal(await o.page.evaluate(()=>document.querySelector('audio').muted),true);
  assert.equal(await act('unmute'),true);
  await o.page.evaluate(()=>document.querySelectorAll('audio')[1].play());
  assert.equal(await act('pause'),false);
  await o.page.evaluate(()=>document.querySelectorAll('audio')[1].remove());
  assert.equal(await act('pause'),true);
  assert.equal(await act('play'),true);
  assert.equal(await o.page.evaluate(()=>document.querySelector('audio').paused),false);
  await o.done();
});
test('VK Music clicks only a single visible play control without a form or link',chromiumTest,async t=>{
  const host=await browser(t),origin='https://vk.com',control='<button aria-label="Воспроизвести"></button>';
  const o=await fixture(host,origin+'/music',control);
  const act=()=>media({...o,origin,operation:'play'});
  assert.equal((await media({...o,operation:'play'})).ok,false);
  assert.deepEqual(await act().then(r=>[r.ok,!!r.message]),[true,true]);
  assert.deepEqual(await o.page.evaluate(()=>pressed),['Воспроизвести']);
  await o.page.evaluate(()=>{
    document.body.insertAdjacentHTML('beforeend','<div class="top_audio_player"><button aria-label="Play"></button></div>');
    window.pressed=[];
  });
  assert.equal((await act()).ok,true);
  assert.deepEqual(await o.page.evaluate(()=>pressed),['Play']);
  for(const html of [control+control,'<form>'+control+'</form>','<a href="/login">'+control+'</a>',
    '<button aria-label="Play">Send</button>',control.replace('button ','button disabled '),
    control+'<input type=password>',control+'<div style="position:fixed;inset:0"></div>']){
    await o.page.evaluate(s=>{document.body.innerHTML=s;window.pressed=[];},html);
    assert.equal((await act()).ok,false,html);
    assert.deepEqual(await o.page.evaluate(()=>[pressed,sent]),[[],[]]);
  }
  await o.done();
});
test('new and existing AI conversations receive exactly one fixed greeting',chromiumTest,async t=>{
  const host=await browser(t);
  for(const [url,html,registeredOrigin] of [
    [gpt,ai.replace('<textarea id="prompt-textarea"></textarea>','<div id="prompt-textarea" contenteditable=true><p><br></p></div>')],
    ['https://claude.ai/new',ai.replace('id="prompt-textarea"','data-testid=chat-input')],
    ['https://gemini.google.com/app',ai.replace('id="prompt-textarea"','class=ql-editor')],
    ['https://chat.deepseek.com/a/chat/s/sample','<section><textarea id=chat-input></textarea></section>'],
    ['https://assistant.test/',transcript+ai,'https://assistant.test']]){
    const o=await fixture(host,url,html);
    const result=await activate({...o,registeredOrigin,prompt:'ignored'});
    assert.equal(result.ok,true,url+' '+result.message);
    assert.deepEqual(await o.page.evaluate(()=>window.sent),[phrase]);
    assert.equal(o.clipboard.value,'initial');
    await o.done();
  }
});
test('draft, attachment, spoof, competing editor, cancellation and intervening edit prevent send',chromiumTest,async t=>{
  const host=await browser(t);
  for(const [url,html] of [[gpt,ai.replace('</textarea>','  </textarea>')],[gpt,ai+'<div data-testid=attachment hidden></div>'],
    [gpt,ai+'<input type=password hidden>'],[gpt,ai+ai],[gpt,ai+'<button aria-label="Stop generating"></button>'],
    [gpt,ai.replace('<textarea','<textarea aria-label="Код входа"')],['https://assistant.test/',ai],
    [gpt,ai.replace('</section>','<button aria-label="Send message"></button></section>')]]){
    const o=await fixture(host,url,html),before=await o.page.locator('textarea').first().inputValue();
    assert.equal((await activate({...o,registeredOrigin:'https://assistant.test'})).ok,false);
    assert.equal(await o.page.locator('textarea').first().inputValue(),before);
    assert.deepEqual(await o.page.evaluate(()=>window.sent),[]);
    await o.done();
  }
  for(const action of ['abort','type','attach','navigate']){
    const o=await fixture(host),c=new AbortController(),run=o.wc.executeJavaScriptInIsolatedWorld;
    o.wc.executeJavaScriptInIsolatedWorld=async(...args)=>{
      const prepared=await run(...args);
      if(action==='abort')c.abort();
      if(action==='type')await o.page.locator('textarea').fill('Мой черновик');
      if(action==='attach')await o.page.evaluate(()=>document.body.insertAdjacentHTML('beforeend','<i data-testid=attachment></i>'));
      if(action==='navigate')await o.page.evaluate(()=>history.pushState({},'', '/c/other'));
      return prepared;
    };
    assert.equal((await activate({...o,signal:c.signal})).ok,false);
    assert.deepEqual(await o.page.evaluate(()=>window.sent),[]);
    if(action==='type')assert.equal(await o.page.locator('textarea').inputValue(),'Мой черновик');
    await o.done();
  }
});
test('voice starts only a distinct visible voice or dictation control and does not submit',chromiumTest,async t=>{
  const host=await browser(t),o=await fixture(host);
  for(const [extra,expected] of [
    ['<button aria-label="Start voice mode"></button><button aria-label="Dictate"></button>','Start voice mode'],
    ['<button aria-label="Голосовой ввод"></button>','Голосовой ввод'],
    ['<button aria-label="Начать голосовой чат"></button>','Начать голосовой чат'],
    ['<button aria-label="Stop voice mode"></button>'],['<button aria-label="Dictate" disabled></button>'],
    ['<button aria-label="Start voice mode" aria-pressed=true></button>'],['<button aria-label="Dictate" hidden></button>'],
    ['<button aria-label="Dictate">Send</button>'],['<button aria-label="Dictate" data-testid=send-button></button>'],
    ['<button aria-label="Dictate"></button><button aria-label="Dictate"></button>'],
    ['<button aria-label="Dictate" style="position:absolute;top:-300px"></button>']]){
    await o.page.evaluate(extra=>{
      document.querySelectorAll('section button:not(:first-of-type)').forEach(n=>n.remove());
      document.querySelector('section').insertAdjacentHTML('beforeend',extra);window.pressed=[];
    },extra);
    const result=await voice(o);
    assert.equal(result.handedOff,!!expected,extra);
    assert.deepEqual(await o.page.evaluate(()=>window.pressed),expected?[expected]:[]);
    assert.deepEqual(await o.page.evaluate(()=>window.sent),[]);
  }
  for(const html of [
    '<form><textarea id="prompt-textarea"></textarea><button aria-label="Dictate"></button></form>',
    '<div><textarea id="prompt-textarea">Черновик</textarea><button aria-label="Dictate"></button></div>',
    '<div><textarea id="prompt-textarea"></textarea><button aria-label="Dictate" data-state="active"></button></div>'
  ]){
    await o.page.evaluate(html=>{document.body.innerHTML=html;window.pressed=[];},html);
    assert.equal((await voice(o)).handedOff,false);
    assert.deepEqual(await o.page.evaluate(()=>window.pressed),[]);
    assert.deepEqual(await o.page.evaluate(()=>window.sent),[]);
  }
  await o.done();
});
test('copy one latest visible answer or explicit selection, paste once at caret without Enter',chromiumTest,async t=>{
  const host=await browser(t),o=await fixture(host,gpt,transcript+
    '<article data-role=assistant><pre><code>let answer = 42;\nanswer++;</code></pre></article><p>Фраза</p>');
  const target=await fixture(host,'https://notes.test/','<form><textarea>Текст </textarea><button>Submit</button></form>');
  target.clipboard=o.clipboard;
  assert.equal((await copy(o)).ok,true);
  assert.equal(o.clipboard.value,'let answer = 42;\nanswer++;');
  await target.page.bringToFront();
  await target.page.locator('textarea').focus();
  await target.page.locator('textarea').evaluate(n=>n.setSelectionRange(n.value.length,n.value.length));
  assert.equal((await paste(target)).ok,true);
  assert.equal(await target.page.locator('textarea').inputValue(),'Текст '+o.clipboard.value);
  assert.equal((await paste(target)).ok,false);
  assert.deepEqual(await target.page.evaluate(()=>window.sent),[]);
  await o.page.bringToFront();
  await o.page.evaluate(()=>document.querySelector('pre').insertAdjacentHTML('afterend','<pre>другой</pre>'));
  assert.equal((await copy(o)).ok,false);
  await o.page.evaluate(()=>getSelection().selectAllChildren(document.querySelector('p')));
  assert.equal((await copy(o)).ok,true);assert.equal(o.clipboard.value,'Фраза');
  await o.page.evaluate(()=>{getSelection().removeAllRanges();document.querySelectorAll('pre')[1].remove();
    document.body.insertAdjacentHTML('beforeend','<p data-role=user>Новый вопрос</p>');});
  assert.equal((await copy(o)).ok,false);
  await o.done();await target.done();
});
test('sensitive, readonly, covered and non-caret fields reject paste',chromiumTest,async t=>{
  const host=await browser(t),o=await fixture(host,'https://notes.test/','<div></div>');
  const source=stub();source.clipboard=o.clipboard;
  source.wc.executeJavaScriptInIsolatedWorld=async()=>'обычный текст';
  for(const html of ['<input type=password>','<input autocomplete=one-time-code>','<label>Номер карты<input></label>',
    '<form action="/payment"><input></form>','<input style="-webkit-text-security:disc">','<input readonly>',
    '<input aria-labelledby="l"><span id="l">Verification code</span>','<input type=tel>',
    '<input autocomplete=username>','<input id=cardNumber>','<input name=otpValue>',
    '<input><div style="position:fixed;inset:0"></div>','<input value="не заменять">']){
    await o.page.evaluate(html=>{document.body.innerHTML=html;const n=document.querySelector('input');n.focus();n.select();},html);
    assert.equal((await copy(source)).ok,true);
    assert.equal((await paste(o)).ok,false,html);
    assert.equal(await o.page.locator('input').inputValue(),html.includes('не заменять')?'не заменять':'');
  }
  await o.done();
});
