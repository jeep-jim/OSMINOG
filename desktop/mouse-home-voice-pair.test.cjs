'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {grant}=require('./mouse-home-mcp.cjs');
const {DesktopBank}=require('./mouse-desktops.cjs');
const {createVoicePairing}=require('./mouse-home-voice-pair.cjs');
async function fixture(){
  const bank=new DesktopBank(null,{},'darwin'),session={},browser={privateMode:false,project:'main',tabs:new Map(),session,mouseDesktops:{bank,previews:{}}};
  let url='https://chatgpt.com/c/pair-fixture',good=true,content='',connected=0,now=100;
  const wc={mainFrame:{processId:1,routingId:2},session,getURL:()=>url,isDestroyed:()=>false,isLoadingMainFrame:()=>false};
  const tab={id:'ai',project:'main',lane:'side',view:{webContents:wc}};
  browser.tabs.set('ai',tab);bank.members.ai=bank.active;bank.current().layout={aiOpen:true,aiId:'ai',slots:{}};
  const access=grant({browser,live:true,options:{aiId:'ai',scope:'home'},valid:()=>good,emit(){},now:()=>now});
  const owner={source:{wc},access,valid:()=>good};let current=owner;
  const pair=await access.run({name:'connect_mouse',binding:Buffer.alloc(32,7).toString('base64')});
  const code=pair.text.match(/\d{6}/)[0];let result=code,reading=null;
  const clipboard={writeText:text=>content=text,readText:()=>content};
  const voice=createVoicePairing({clipboard,current:()=>current,read:async()=>reading?await reading:result,connected:()=>connected++});
  return {wc,access,voice,code,clipboard,owner,run:action=>voice.run(action,{wc,valid:()=>good}),
    replace:()=>{current={...owner};},navigate:()=>{url='https://chatgpt.com/c/another';},expire:()=>{now+=300001;},
    invalidate:()=>{good=false;},read:value=>{result=value;},pause:promise=>{reading=promise;},get connected(){return connected;}};
}
test('local voice copy and paste completes the real pending Mouse handshake without already granted access',async()=>{
  const f=await fixture();assert.equal(f.access.status().phase,'confirm');
  assert.equal((await f.run('paste')).ok,false);
  assert.equal((await f.run('copy')).ok,true);assert.equal(f.clipboard.readText(),f.code);
  assert.equal(f.access.status().phase,'confirm','Copy alone does not connect');
  assert.equal((await f.run('paste')).ok,true);assert.equal(f.access.status().phase,'connected');assert.equal(f.connected,1);
  assert.equal(await f.run('paste'),null,'A consumed pairing cannot be replayed');
});
test('a different code is never copied and never spends the owner confirmation attempts',async()=>{
  const f=await fixture();f.clipboard.writeText('ordinary text');f.read(f.code==='000000'?'999999':'000000');
  for(let i=0;i<5;i++)assert.equal((await f.run('copy')).ok,false);
  assert.equal(f.clipboard.readText(),'ordinary text');assert.equal(f.access.status().phase,'confirm');
  f.read(f.code);assert.equal((await f.run('copy')).ok,true);assert.equal((await f.run('paste')).ok,true);
});
test('clipboard edits, expired grants, navigation and a replaced grant cannot reuse a copied code',async()=>{
  for(const change of [f=>f.clipboard.writeText('another'),f=>f.expire(),f=>f.navigate(),f=>f.replace(),f=>f.invalidate(),f=>f.voice.reset()]){
    const f=await fixture();assert.equal((await f.run('copy')).ok,true);change(f);
    const result=await f.run('paste');assert.notEqual(result?.ok,true);assert.equal(f.connected,0);
  }
});
test('a late DOM read after lock or document replacement cannot overwrite the clipboard',async()=>{
  for(const change of [f=>f.invalidate(),f=>f.navigate(),f=>f.voice.reset(),f=>{f.wc.mainFrame={processId:1,routingId:3};}]){
    const f=await fixture();let finish;f.pause(new Promise(resolve=>{finish=resolve;}));f.clipboard.writeText('keep');
    const pending=f.run('copy');change(f);finish(f.code);
    assert.equal((await pending).ok,false);assert.equal(f.clipboard.readText(),'keep');assert.equal(f.connected,0);
  }
});
test('an unrelated page and absent pending handshake return no local pairing operation',async()=>{
  const f=await fixture();assert.equal(await f.voice.run('copy',{wc:{},valid:()=>true}),null);
  f.access.stop();assert.equal(await f.run('copy'),null);assert.equal(f.clipboard.readText(),'');
});

test('94 additional-context voice copy only copies, and an explicit later paste confirms the armed context without replacing the first',async()=>{
 const f=await fixture();assert.equal(f.access.confirm(f.code),true);
 const original=Buffer.alloc(32,7).toString('base64'),voice=Buffer.alloc(32,8).toString('base64');
 assert.equal(f.access.beginContext(),true);
 const reply=await f.access.run({name:'connect_mouse',binding:voice}),extra=reply.text.match(/\d{6}/)[0];
 f.read(extra);assert.equal((await f.run('copy')).ok,true);
 assert.equal(f.access.status().contextCount,1);assert.equal(f.access.hasBinding(original),true);assert.equal(f.access.hasBinding(voice),false);
 assert.equal((await f.run('paste')).ok,true);assert.equal(f.access.status().contextCount,2);
 assert.equal(f.access.hasBinding(original),true);assert.equal(f.access.hasBinding(voice),true);assert.equal(await f.run('paste'),null);
});

test('Chromium reads only one complete Mouse pairing code from the latest visible assistant reply',{
 skip:!process.env.PLAYWRIGHT_EXECUTABLE
},async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE});t.after(()=>browser.close());
 const page=await browser.newPage();
 await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>'}));
 await page.goto('https://chatgpt.com/c/synthetic-mouse-pair');
 const {lastPairCode}=require('./mouse-home-voice-pair.cjs');
 const assistant=text=>'<article data-message-author-role="assistant"><div class="markdown">'+text+'</div></article>';
 for(const [html,expected] of [
   [assistant('Код подключения Mouse — <strong>000429</strong>.'),'000429'],
   [assistant('Mouse pairing code: <pre><code>000429</code></pre>'),'000429'],
   [assistant('Код дополнительного контекста Mouse — <strong>000429</strong>.'),'000429'],
   [assistant('Код входа в почту: 000429'), ''],
   [assistant('Код подключения Mouse: 000429 или 000430'), ''],
   [assistant('Код подключения Mouse: 000429')+'<article data-message-author-role="user">Запросил другой код</article>',''],
   [assistant('Код подключения Mouse: 000429')+'<button data-testid="stop-button">Остановить</button>',''],
   ['<div hidden>'+assistant('Код подключения Mouse: 000429')+'</div>',''],
   [assistant('Код подключения Mouse: 000429')+'<input type="password">','']
 ]){
  await page.evaluate(html=>{document.body.innerHTML=html;},html);
  const result=await page.evaluate(lastPairCode,{url:page.url(),until:Date.now()+2000});assert.equal(result,expected);
 }
 await page.goto('https://chatgpt.com.evil.invalid/c/synthetic');
 await page.evaluate(html=>{document.body.innerHTML=html;},assistant('Код подключения Mouse: 000429'));
 assert.equal(await page.evaluate(lastPairCode,{url:page.url(),until:Date.now()+2000}),'');
});
