'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {thread,createDialogue,exchange}=require('./mouse-home-dialogue.cjs');
const sleep=async()=>{},tick=()=>new Promise(resolve=>setImmediate(resolve));
test('private dialogue binds existing HTTPS threads only',()=>{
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
function fixture(){
 const session={},room={id:'d',name:'1',layout:{aiId:'a',aiOpen:true,slots:{left:'b'}}};
 const bank={active:'d',items:[room],members:{a:'d',b:'d'}};
 const browser={session,mouseDesktops:{bank},project:'main',privateMode:false,tabs:new Map()};
 function add(id,url){
  const wc=Object.assign(new EventEmitter(),{getTitle:()=>id,getURL:()=>url,isLoadingMainFrame:()=>false,isDestroyed:()=>false,session,mainFrame:{processId:4,routingId:6}});
  const tab={id,project:'main',lane:id==='a'?'side':'main',siteColorDocument:url,view:{webContents:wc}};
  browser.tabs.set(id,tab);
  return {wc,tab,room:'d',path:url};
 }
 const a=add('a','https://chatgpt.com/c/one'),b=add('b','https://chat.deepseek.com/a/chat/s/two');
 const trace=[],events=[];
 const electron={dialog:{showMessageBox:async()=>({response:1})}};
 const run=async(peer,op,data)=>{
  if(op==='send')trace.push([peer.wc===a.wc?'a':'b',data.text]);
  if(op==='poll')return {echo:true,reply:'reply '+trace.length};
  return true;
 };
 const d=createDialogue({browser,win:{},electron,safe:()=>true,side:()=>a,emit:s=>events.push(s),run,sleep});
 const key=d.list('a').windows[0].key;
 return {d,b,electron,trace,events,start:()=>d.start({key,aiId:'a',topic:'Тема',minutes:1,limit:2})};
}
test('only new replies are relayed in turn, with a receipt and a hard message limit',async()=>{
 const f=fixture();await f.start();await tick();
 assert.deepEqual(f.trace.map(x=>x[0]),['b','a']);assert.match(f.trace[1][1],/reply 1/);
 assert.equal(f.events.at(-1).sent,2);assert.equal(f.events.at(-1).reason,'limit');assert.equal(f.d.running(),false);
 assert.equal((await f.start()).reason,'invalid');
});
test('refusal, chat switch, manual stop or typing cancel even during approval',async()=>{
 for(const kind of ['deny','switch','stop','type']){
  const f=fixture();
  f.electron.dialog.showMessageBox=async()=>{
   if(kind==='switch')f.b.wc.getURL=()=> 'https://chat.deepseek.com/a/chat/s/other';
   if(kind==='stop')f.d.stop();
   if(kind==='type')f.b.wc.emit('before-input-event',{},{type:'keyDown'});
   return {response:kind==='deny'?0:1};
  };
  await f.start();await tick();assert.equal(f.trace.length,0);assert.equal(f.d.running(),false);
 }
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
  await page.close();
 }
});
