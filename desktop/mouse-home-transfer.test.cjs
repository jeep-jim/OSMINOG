'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createControls,ControlError}=require('./mouse-home-controls.cjs');
const {createSession}=require('./mouse-home-session.cjs');
const {createExtras}=require('./mouse-home-extras.cjs');

// All origins are served by a local fixture. No login, network request,
// external personal message or access to a user's clipboard occurs here.
const opt={skip:!process.env.PLAYWRIGHT_EXECUTABLE};
async function scenario(t){
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>host.close());
 const browser={tabs:new Map(),mouseDesktops:{bank:{items:[]}}},abort=new AbortController();
 const lease=createSession({control:true,mode:'session'});lease.start();
 const prompts=[],events=[];
 const electron={clipboard:{writeText:v=>events.push(v),readImage(){throw Error('no native reads');}}};
 const extras=createExtras({browser,scope:'selected',signal:abort.signal,lease,electron,rooms:()=>{}});
 const state={prompts,events,browser,abort};
 const controls=createControls({extras,resolve:row=>lease.valid()&&!abort.signal.aborted&&browser.tabs.get(row.id)?.view.webContents,
   approve:async details=>{prompts.push(details);await state.onApprove?.(details);return !state.deny&&lease.allows(details.action);}});
 const ctx=await host.newContext();
 async function tab(address,body){
  const page=await ctx.newPage();
  await page.route('**/*',r=>r.fulfill(Buffer.isBuffer(body)?{contentType:'image/png',body}:
    {contentType:'text/html; charset=utf-8',body:'<!doctype html><title>Test</title><body>'+body}));
  await page.goto(address);
  const cdp=await ctx.newCDPSession(page);
  const {frameTree}=await cdp.send('Page.getFrameTree');
  const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'transfer-test'});
  const row={id:'tab-'+browser.tabs.size,site:new URL(address).hostname,title:'Test'};
  const wc={getURL:()=>address,isLoadingMainFrame:()=>false,isDestroyed:()=>false,getZoomFactor:()=>1,
    mainFrame:{processId:1,routingId:browser.tabs.size+2,executeJavaScript:expr=>page.evaluate(expr)},
    capturePage:async rect=>{
      const png=await page.screenshot({clip:rect});
      return {toPNG:()=>png,isEmpty:()=>false};
    },
    executeJavaScriptInIsolatedWorld:async (world,[{code}])=>{
      const r=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true,awaitPromise:true});
      assert.equal(r.exceptionDetails,undefined);
      return r.result.value;
    }};
  browser.tabs.set(row.id,{id:row.id,view:{webContents:wc},navigationEpoch:1});
  // Ensure the fixture is foregrounded before starting the bounded inventory.
  const list=async()=>{await page.bringToFront();return controls.list(row);};
  const target=async match=>{
    const lines=await list();
    const found=lines.split('\n').filter(s=>match.test(s));
    assert.equal(found.length,1,lines);
    const [target,action]=found[0].split(' · ');
    return {target,action};
  };
  const run=(cmd,value='')=>controls.perform(row,{...cmd,value});
  const act=async(m,value)=>run(await target(m),value);
  return {page,row,list,target,run,act};
 }
 const source=await tab('https://www.figma.com/design/test/drawing',
   '<button>Copy as PNG ⇧ ⌘ C</button><p>Привет, мир!</p><canvas width="120" height="90"></canvas><img alt="Sun">'+
   '<script>const canvas=document.querySelector("canvas"),g=canvas.getContext("2d");g.fillStyle="gold";g.fillRect(0,0,120,90);document.querySelector("img").src=canvas.toDataURL();'+
   'document.querySelector("button").onclick=()=>canvas.toBlob(blob=>navigator.clipboard.write([new ClipboardItem({"image/png":blob})]));</script>');
 return Object.assign(state,{source,tab});
}

const social='<form><input type="file" hidden><textarea placeholder="Комментарий"></textarea><input type=text placeholder="Nickname"></form>'+
 '<form><input type=password><textarea placeholder="Private"></textarea></form><div contenteditable aria-label="Post" style="height:40px"></div>'+
 '<script>window.pastes=[];document.addEventListener("paste",async e=>{e.preventDefault();const f=e.clipboardData.files[0];'+
  'window.pastes.push([e.target.getAttribute("aria-label"),f.type,f.size]);});</script>';

test('86 Figma outgoing Copy as PNG → explicit rich paste. No text leakage, OS reads or secret destinations',opt,async t=>{
 const {source,tab,prompts,events,abort}=await scenario(t);
 const comment=await tab('https://social.invalid/comment',social);
 assert.doesNotMatch(await comment.list(),/Вставить/);
 assert.match(await source.act(/Copy as PNG/),/PNG 120×90/);
 const offered=await comment.list();
 assert.match(offered,/Вставить PNG 120×90/);
 assert.doesNotMatch(offered,/Private|base64|image\/png/);
 await comment.act(/Вставить PNG .* → Post/);
 const [where,mime,size]=await comment.page.evaluate(()=>window.pastes[0]);
 assert.equal(where,'Post');assert.equal(mime,'image/png');assert.ok(size>50);
 assert.deepEqual(events,[]);assert.deepEqual(prompts.map(p=>p.action),['copy','type']);
 assert.equal(await source.page.evaluate(()=>Object.hasOwn(navigator.clipboard,'write')),false);
 const stale=await comment.target(/Вставить PNG .* → Post/);
 abort.abort();
 await assert.rejects(comment.run(stale),ControlError);
});

test('86 approved text supports comments, one-line and rich editors. Changed or revoked source pin cancels transfer',opt,async t=>{
 const f=await scenario(t),{source,tab,browser}=f;
 const comment=await tab('https://social.invalid/comment',social);
 await source.page.evaluate(()=>{const r=document.createRange();r.selectNodeContents(document.querySelector('p'));getSelection().addRange(r);});
 await source.act(/Скопировать выделенный текст/);
 await comment.act(/Вставить текст .* → Комментарий/);
 assert.equal(await comment.page.locator('[placeholder="Комментарий"]').inputValue(),'Привет, мир!');
 await source.act(/Скопировать текст в буфер/,'Иван');
 await comment.act(/Вставить текст .* → Nickname/);
 assert.equal(await comment.page.locator('[placeholder="Nickname"]').inputValue(),'Иван');
 await comment.act(/Вставить текст .* → Post/);
 assert.equal(await comment.page.locator('[aria-label="Post"]').innerText(),'Иван');
 assert.deepEqual(f.events,['Иван']);
 await source.act(/Скопировать изображение .*Sun/);
 f.onApprove=()=>browser.tabs.delete(source.row.id);
 await assert.rejects(comment.act(/Вставить PNG .* → Post/),ControlError);
 assert.deepEqual(await comment.page.evaluate(()=>window.pastes),[]);
 assert.doesNotMatch(await comment.list(),/Вставить PNG/);
});

test('86 consent refusal, invalid crop, covered canvas, then copy visible crop',opt,async t=>{
 const f=await scenario(t),{source}=f;
 f.deny=true;
 await assert.rejects(source.act(/Скопировать изображение/),ControlError);
 f.deny=false;
 await assert.rejects(source.act(/Скопировать область/,'[25,0,90,100]'),ControlError);
 const old=await source.target(/Скопировать область/);
 await source.page.evaluate(()=>{const e=document.createElement('input');e.type='password';e.style='position:fixed;left:15px;top:94px';document.body.append(e);});
 await assert.rejects(source.run(old,'[0,0,100,100]'),ControlError);
 await source.page.evaluate(()=>document.querySelector('input').remove());
 assert.match(await source.act(/Скопировать область/,'[0,0,50,100]'),/PNG 60×90/);
});

const tg=`<div class="topbar"><div class="user-title"><span class="peer-title" data-peer-id="17">Recipient</span></div></div>
<div class="chat-input"><div class="input-message-input" data-peer-id="17" contenteditable style="min-height:40px" aria-label="Message"></div></div>
<script>
window.sends=0;
document.addEventListener('paste',e=>{
 e.preventDefault();
 const modal=document.createElement('div');modal.className='popup popup-send-photo popup-new-media';
 modal.innerHTML='<div class="popup-item popup-item-media"><img></div><div contenteditable style="min-height:20px"></div><button class="btn-primary simple-message-input-confirm" aria-label="Отправить">➤</button>';
 const img=modal.querySelector('img');
 img.src=URL.createObjectURL(e.clipboardData.files[0]);
 modal.querySelector('button').onclick=()=>window.sends++;
 document.body.append(modal);
});</script>`;

test('86 Telegram preview binds the original peer, exact PNG, one empty caption and one explicit send',opt,async t=>{
 const f=await scenario(t),{source,tab}=f;
 await source.act(/Copy as PNG/);
 for(const mode of ['caption','image','peer','overlay','paid','different','deny','success']){
   const chat=await tab('https://web.telegram.org/k/#17',tg);
   await chat.act(/Вставить PNG .* → Message/);
   await chat.page.evaluate(()=>document.querySelector('.popup img').decode());
   assert.equal(await chat.page.evaluate(()=>window.sends),0);
   if(mode==='different'){
     await chat.page.evaluate(async()=>{
       const img=document.querySelector('.popup img');
       const wrong=await (await fetch(img.src)).arrayBuffer();
       const altered=new Blob([wrong,'trailing bytes'],{type:'image/png'});
       img.src=URL.createObjectURL(altered);
       await img.decode();
     });
     assert.doesNotMatch(await chat.list(),/Отправить только это/);
     await chat.page.close();
     continue;
   }
   const send=await chat.target(/Telegram · Отправить только это/);
   assert.doesNotMatch(await chat.list(),/click · Отправить$/m);
   const cmd=await chat.target(/Telegram · Отправить только это/);
   await assert.rejects(chat.run(send),ControlError);
   f.deny=mode==='deny';
   f.onApprove=()=>chat.page.evaluate(mode=>{
    if(mode==='peer')document.querySelector('.peer-title').dataset.peerId='18';
    if(mode==='caption')document.querySelector('.popup [contenteditable]').textContent='changed';
    if(mode==='image')document.querySelector('.popup img').src='data:image/png;base64,abcd';
    if(mode==='paid')document.querySelector('.popup button').innerHTML='<span class="simple-message-input-confirm-inner">3</span>';
    if(mode==='overlay')document.querySelector('.popup').append(document.querySelector('.popup-item-media').cloneNode(true));
   },mode);
   if(mode==='success'){
      assert.match(await chat.run(cmd),/один раз/);
      assert.equal(f.prompts.at(-1).action,'send');
      await assert.rejects(chat.run(cmd),ControlError);
      assert.doesNotMatch(await chat.list(),/Отправить только это/);
   }else await assert.rejects(chat.run(cmd),ControlError,mode);
   assert.equal(await chat.page.evaluate(()=>window.sends),mode==='success'?1:0,mode);
   f.deny=false;f.onApprove=null;
   await chat.page.close();
 }
});

test('86 a standalone HTTPS PNG can be copied and pasted into a social post',opt,async t=>{
 const {source,tab}=await scenario(t);
 const bytes=await source.page.locator('canvas').screenshot();
 const viewer=await tab('https://images.invalid/gold.png',bytes);
 const post=await tab('https://social.invalid/post',social);
 assert.match(await viewer.act(/Скопировать изображение/),/PNG 120×90/);
 await post.act(/Вставить PNG .* → Post/);
 assert.equal(await post.page.evaluate(()=>window.pastes[0][1]),'image/png');
});

test('86 Figma menu item exports one PNG. Telegram draft status never shifts copy targets',opt,async t=>{
 const {source,tab}=await scenario(t);
 await source.page.evaluate(()=>{
   const b=document.querySelector('button'),menu=document.createElement('div');
   menu.setAttribute('role','menuitem');menu.textContent='Скопировать как PNG';
   menu.onclick=b.onclick;
   b.replaceWith(menu);
   const other=menu.cloneNode(true);
   other.textContent='Other menu item';
   menu.after(other);
 });
 // 94 exposes semantic editor menus for explicit layer/mask operations.
 assert.match(await source.list(),/Other menu item/);
 assert.match(await source.act(/Скопировать как PNG/),/PNG 120×90/);
 const chat=await tab('https://web.telegram.org/k/#17',tg+
  '<canvas width="75" height="39"></canvas><canvas width="180" height="81"></canvas>');
 await chat.act(/type · Message$/,'Черновик');
 const rows=await chat.list();
 assert.match(rows,/Отправка недоступна/);
 assert.match(await chat.act(/Скопировать холст .*75×39/),/PNG 75×39/);
});

// Served only by Playwright interception. No account, upload endpoint,
// disk file, physical clipboard, external click or network is involved.
const googleFixture=(picker=false)=>`
<header data-account-id="test"><span role="tab" aria-selected="true">Режим ИИ</span></header>
<main data-conversation-id="first">
  <form data-composer>
    <textarea placeholder="Задайте вопрос"></textarea>
    ${picker?'<input type="file" accept="image/jpeg, image/png" hidden>':''}
    <div id=preview></div>
    <button type="button" aria-label="Отправить" disabled>Отправить</button>
  </form>
</main>
<script>
const input=document.querySelector('textarea'),file=document.querySelector('input'),button=document.querySelector('button');
window.trace={clicks:0,pastes:0,files:0};
const draw=async item=>{
  if(!item||item.type!=='image/png'||item.name!=='Mouse.png')throw Error('unexpected attachment');
  const img=new Image();
  if(file){
    const reader=new FileReader();reader.onload=()=>{img.src=reader.result;};reader.readAsDataURL(item);
  }else img.src=URL.createObjectURL(item);
  document.querySelector('#preview').append(img);
  button.disabled=false;
};
input.addEventListener('paste',e=>{
  e.preventDefault();trace.pastes++;
  draw(e.clipboardData.files[0]);
});
if(file)file.addEventListener('change',()=>{trace.files++;draw(file.files[0]);});
button.onclick=()=>trace.clicks++;
</script>`;
const googlePrompt=/Вставить PNG .* → Задайте вопрос · Google AI/;
const googlePhoto=/Google AI · Отправить только это проверенное изображение/;
const googleUrl='https://www.google.com/search?udm=50&q=weather';

test('87 Google AI supports exactly one in-memory PNG via a single route, then a separate one-use Send',opt,async t=>{
 const f=await scenario(t),{source,tab}=f;
 await source.act(/Copy as PNG/);
 for(const picker of [false,true]){
   const chat=await tab(picker?'https://google.com/search?q=test':googleUrl,googleFixture(picker));
   assert.match(await chat.act(googlePrompt),/Отправка не выполнялась/);
   await chat.page.waitForFunction(()=>document.querySelector('#preview img')?.naturalWidth===120);
   const state={pastes:picker?0:1,files:picker?1:0,clicks:0};
   assert.deepEqual(await chat.page.evaluate(()=>trace),state);
   assert.doesNotMatch(await chat.list(),/click · Отправить$/m);
   const send=await chat.target(googlePhoto);
   assert.equal(f.prompts.at(-1).action,'type');
   assert.match(await chat.run(send),/один раз/);
   assert.equal(f.prompts.at(-1).action,'send');
   assert.deepEqual(await chat.page.evaluate(()=>trace),{...state,clicks:1});
   await assert.rejects(chat.run(send),ControlError);
   const after=await chat.list();
   assert.doesNotMatch(after,googlePhoto);assert.doesNotMatch(after,/click · Отправить$/m);
   await chat.page.close();
 }
 assert.deepEqual(f.events,[]);
});

test('87 ordinary Google search, ambiguous or nonempty fields, incompatible file input, stale target and existing media do not get a PNG',opt,async t=>{
 const f=await scenario(t),{source,tab}=f;
 await source.act(/Copy as PNG/);
 for(const mode of ['search','ordinary','duplicate','draft','accept','file','old','race']){
   const chat=await tab(mode==='search'?'https://www.google.com/search?q=test':googleUrl,googleFixture(true));
   await chat.page.evaluate(mode=>{
     if(mode==='search')document.querySelector('header').remove();
     if(mode==='ordinary')input.placeholder='Поиск';
     if(mode==='duplicate')input.after(input.cloneNode());
     if(mode==='draft')input.value='unsent';
     if(mode==='accept')file.accept='application/pdf';
     if(mode==='file'){
       const d=new DataTransfer();d.items.add(new File(['old'],'previous.png'));file.files=d.files;
     }
     if(mode==='old')input.before(document.createElement('img'));
   },mode);
   if(mode==='race'){
     f.onApprove=()=>chat.page.evaluate(()=>{document.querySelector('main').dataset.conversationId='other';});
     await assert.rejects(chat.act(googlePrompt),ControlError);
     f.onApprove=null;
   }else assert.doesNotMatch(await chat.list(),/Вставить PNG/,mode);
   assert.deepEqual(await chat.page.evaluate(()=>trace),{pastes:0,files:0,clicks:0});
   await chat.page.close();
 }
});

test('87 Google AI send blocked on changed bytes, recipient, button, draft, caption, denial or source revocation',opt,async t=>{
 const f=await scenario(t),{source,tab}=f;
 await source.act(/Copy as PNG/);
 for(const mode of ['wrong','two','disabled','chat','account','draft','button','url','denied','source']){
   const chat=await tab(googleUrl,googleFixture());
   await chat.act(googlePrompt);
   await chat.page.evaluate(()=>document.querySelector('#preview img').decode());
   if(['wrong','two','disabled'].includes(mode)){
     await chat.page.evaluate(async mode=>{
       const img=document.querySelector('#preview img');
       if(mode==='wrong'){
         const other=new Blob([await (await fetch(img.src)).arrayBuffer(),'x'],{type:'image/png'});
         img.src=URL.createObjectURL(other);await img.decode();
       }
       if(mode==='two')img.after(img.cloneNode());
       if(mode==='disabled')button.disabled=true;
     },mode);
     const rows=await chat.list();
     assert.doesNotMatch(rows,googlePhoto);assert.doesNotMatch(rows,/click · Отправить$/m);
   }else{
     const cmd=await chat.target(googlePhoto);
     f.deny=mode==='denied';
     f.onApprove=async()=>{
       if(mode==='source')f.browser.tabs.delete(source.row.id);
       await chat.page.evaluate(mode=>{
         if(mode==='chat')document.querySelector('main').dataset.conversationId='other';
         if(mode==='account')document.querySelector('header').dataset.accountId='other';
         if(mode==='draft')input.value='unrelated';
         if(mode==='button')button.replaceWith(button.cloneNode(true));
         if(mode==='url')history.replaceState({},'',location.pathname+'?udm=50&q=another');
       },mode);
     };
     await assert.rejects(chat.run(cmd),ControlError,mode);
     f.onApprove=null;f.deny=false;
   }
   assert.equal(await chat.page.evaluate(()=>trace.clicks),0,mode);
   await chat.page.close();
 }
});
