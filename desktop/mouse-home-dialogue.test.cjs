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
