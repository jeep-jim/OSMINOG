'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createControls,ControlError}=require('./mouse-home-controls.cjs');
const {createExtras}=require('./mouse-home-extras.cjs');
const {createSession}=require('./mouse-home-session.cjs');
const opt={skip:!process.env.PLAYWRIGHT_EXECUTABLE};

// The HTTPS origins are intercepted before navigation. These are owned DOM
// fixtures, not live accounts or evidence of an external service's delivery.
async function fixture(t){
  const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
  const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
  t.after(()=>host.close());
  const ctx=await host.newContext({viewport:{width:1000,height:800}});
  const browser={tabs:new Map(),mouseDesktops:{bank:{items:[]}}},abort=new AbortController();
  const lease=createSession({control:true,mode:'session',minutes:60});lease.start();
  const state={browser,abort,prompts:[],deny:false};
  const extras=createExtras({browser,scope:'selected',signal:abort.signal,lease,rooms:()=>{},
    electron:{clipboard:{writeText(){},readImage(){throw Error('OS clipboard must not be read');}}}});
  const controls=createControls({extras,resolve:row=>!abort.signal.aborted&&lease.valid()&&browser.tabs.get(row.id)?.view.webContents,
    approve:async d=>{state.prompts.push(d);await state.onApprove?.(d);return !state.deny&&lease.allows(d.action);}});
  async function tab(url,body){
    const page=await ctx.newPage();
    await page.route('**/*',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><title>Owned composer fixture</title><body>'+body}));
    await page.goto(url);
    const session=await ctx.newCDPSession(page),{frameTree}=await session.send('Page.getFrameTree');
    const worlds=new Map();
    const row={id:'fixture-'+browser.tabs.size,site:new URL(url).hostname,title:'Owned composer fixture'};
    const wc={getURL:()=>page.url(),isDestroyed:()=>false,isLoadingMainFrame:()=>false,getZoomFactor:()=>1,
      mainFrame:{processId:1,routingId:browser.tabs.size+1,executeJavaScript:code=>page.evaluate(code)},
      sendInputEvent:event=>session.send('Input.dispatchMouseEvent',{type:{mouseMove:'mouseMoved',mouseDown:'mousePressed',mouseUp:'mouseReleased'}[event.type],
        x:event.x,y:event.y,button:event.button||'none',buttons:event.type==='mouseDown'||event.modifiers?.some(s=>s.endsWith('buttondown'))?(event.button==='right'?2:1):0,clickCount:event.clickCount||0}),
      capturePage:async rect=>{const png=await page.screenshot({clip:rect});return {isEmpty:()=>false,toPNG:()=>png};},
      executeJavaScriptInIsolatedWorld:async(world,[{code}])=>{
        if(!worlds.has(world))worlds.set(world,(await session.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'owned-'+world})).executionContextId);
        const r=await session.send('Runtime.evaluate',{expression:code,contextId:worlds.get(world),returnByValue:true,awaitPromise:true});
        assert.equal(r.exceptionDetails,undefined,JSON.stringify(r.exceptionDetails));return r.result.value;
      }};
    browser.tabs.set(row.id,{id:row.id,navigationEpoch:1,view:{webContents:wc}});
    const list=async()=>{await page.bringToFront();return controls.list(row);};
    const target=async regex=>{
      const rows=await list(),match=rows.split('\n').filter(s=>regex.test(s));assert.equal(match.length,1,rows);
      const [target,action]=match[0].split(' · ');return {target,action};
    };
    const run=(entry,value='')=>controls.perform(row,{...entry,value});
    return {page,row,wc,list,target,run,act:async(regex,value='')=>run(await target(regex),value)};
  }
  return Object.assign(state,{tab});
}

function chat({host='deepseek',picker=false,old=false,failSend=false}={}){
  return `<style>form{position:fixed;bottom:10px;left:10px;width:700px;background:white}textarea,[contenteditable]{width:500px;height:70px}img{width:64px;height:32px}</style>
  <div id="transcript">${old?'<div data-message-author-role="user" data-message-id="old"><span data-message-text>Одинаковая реплика</span></div>':''}</div>
  <form data-composer onsubmit="return false">
    ${host==='chatgpt'?'<div id="prompt-textarea" contenteditable="true" aria-label="Message ChatGPT"></div>':'<textarea id="chat-input" placeholder="Message DeepSeek"></textarea>'}
    ${picker?'<input type="file" accept="image/png" style="display:none">':''}
    <button type="button" aria-label="Send message">Send</button>
  </form>
  <script>
  window.sends=0;window.pastes=0;window.uploads=0;
  const box=document.querySelector('form'),input=box.querySelector('textarea,[contenteditable]'),button=box.querySelector('button');
  const get=()=>input.value===undefined?input.innerText:input.value;
  const put=v=>{if(input.value===undefined)input.textContent=v;else input.value=v;};
  function attach(file){
    const chip=document.createElement('div');chip.dataset.attachment='owned';
    const image=document.createElement('img');image.src=URL.createObjectURL(file);chip.append(image);
    const remove=document.createElement('button');remove.type='button';remove.setAttribute('aria-label','Remove image');remove.textContent='Remove image';
    remove.onclick=()=>{chip.remove();const picker=box.querySelector('input[type=file]');if(picker)picker.value='';};chip.append(remove);box.append(chip);
  }
  box.addEventListener('paste',e=>{if(e.clipboardData.files.length){e.preventDefault();window.pastes++;attach(e.clipboardData.files[0]);}});
  box.querySelector('input[type=file]')?.addEventListener('change',e=>{if(e.target.files[0]){window.uploads++;attach(e.target.files[0]);}});
  button.onclick=()=>{
    window.sends++;if(${failSend})return;
    const node=document.createElement('div');node.setAttribute('data-message-author-role','user');node.dataset.messageId='new-'+window.sends;
    const message=document.createElement('span');message.dataset.messageText='';message.textContent=get();node.append(message);
    const picture=box.querySelector('img');if(picture)node.append(picture.cloneNode());
    document.querySelector('#transcript').append(node);put('');
    box.querySelectorAll('[data-attachment]').forEach(n=>n.remove());const picker=box.querySelector('input[type=file]');if(picker)picker.value='';
    input.dispatchEvent(new InputEvent('input',{bubbles:true}));
  };
  input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();button.click();}});
  </script>`;
}
const input=/ · type · Mouse · Message (?:DeepSeek|ChatGPT)$/m;
const send=/ · click · Mouse · Отправить проверенный черновик в этот чат$/m;
const paste=/ · click · Mouse · Вставить PNG .* → Message (?:DeepSeek|ChatGPT)$/m;

async function source(f){
  const page=await f.tab('https://www.google.com/search?q=owned+mouse&tbm=isch',
    '<canvas width="64" height="32" hidden></canvas><img alt="Mouse source" width="64" height="32"><script>const c=document.querySelector("canvas");c.getContext("2d").fillRect(0,0,64,32);document.querySelector("img").src=c.toDataURL();</script>');
  await page.act(/Скопировать изображение .*Mouse source/);return page;
}

test('94 composer stays reachable beyond 100 controls, accepts long multiline text, verifies one new echo and consumes send',opt,async t=>{
  const f=await fixture(t);
  for(const host of ['deepseek','chatgpt']){
    const noise='<div style="height:500px;overflow:auto">'+Array.from({length:180},(_,i)=>'<button>Old '+i+'</button>').join('')+'</div>';
    const page=await f.tab(host==='deepseek'?'https://chat.deepseek.com/a/chat/s/priority':'https://chatgpt.com/c/priority',noise+chat({host}));
    const rows=await page.list();assert.match(rows,input);assert.doesNotMatch(rows,send);
    const text='Первая строка\n'+('Длинное сообщение без обрезки. '.repeat(100))+'\nПоследняя строка';
    let inserted;
    try{inserted=await page.act(input,text);}catch(error){
      t.diagnostic(JSON.stringify(await page.page.evaluate(expected=>{const n=document.querySelector('textarea,[contenteditable]'),value=n.value===undefined?n.innerText:n.value;
        let different=0;while(different<expected.length&&value[different]===expected[different])different++;
        return {host:location.hostname,expectedLength:expected.length,length:value.length,different,actualCodes:[...value.slice(different,different+5)].map(c=>c.charCodeAt(0)),active:document.activeElement===n};},text)));
      throw error;
    }
    assert.match(inserted,/Содержимое поля проверено/);
    assert.equal(await page.page.evaluate(()=>{const n=document.querySelector('textarea,[contenteditable]');return n.value===undefined?n.innerText.replace(/\u00a0/g,' '):n.value;}),text);
    const entry=await page.target(send);assert.match(await page.run(entry),/появилось в истории/);
    await assert.rejects(page.run(entry),ControlError);assert.doesNotMatch(await page.list(),send);
    assert.equal(await page.page.evaluate(()=>window.sends),1);
    assert.equal(f.prompts.at(-1).action,'send');
  }
});

test('94 one PNG and text can be composed in either order, using exactly one upload path and a verified new echo',opt,async t=>{
  const f=await fixture(t);await source(f);
  for(const picker of [false,true])for(const first of ['text','png']){
    const page=await f.tab('https://chat.deepseek.com/a/chat/s/picture-'+picker+'-'+first,chat({picker}));
    if(first==='text')await page.act(input,'Текст с изображением');
    assert.match(await page.act(paste),/PNG прикреплён/);
    if(first==='png')await page.act(input,'Текст с изображением');
    const rows=await page.list();assert.match(rows,send);assert.doesNotMatch(rows,/ · click · Send/);
    assert.match(await page.act(send),/появилось в истории/);
    assert.deepEqual(await page.page.evaluate(()=>[window.sends,window.pastes,window.uploads]),[1,picker?0:1,picker?1:0]);
    assert.equal(await page.page.locator('#transcript img').count(),1);
  }
});

test('94 explicit clear text, individual attachment and whole draft never change sent history',opt,async t=>{
  const f=await fixture(t);await source(f);
  const page=await f.tab('https://chat.deepseek.com/a/chat/s/clear',chat({old:true}));
  await page.act(input,'Удаляемый текст');await page.act(paste);
  assert.match(await page.act(/Очистить неотправленный текст$/),/очищена/);
  assert.equal(await page.page.locator('textarea').inputValue(),'');assert.equal(await page.page.locator('form img').count(),1);
  await page.act(input,'Оставшийся текст');
  assert.match(await page.act(/Удалить неотправленное вложение №1$/),/очищена/);
  assert.equal(await page.page.locator('textarea').inputValue(),'Оставшийся текст');assert.equal(await page.page.locator('form img').count(),0);
  await page.act(paste);await page.act(/Очистить весь неотправленный черновик$/);
  assert.equal(await page.page.locator('textarea').inputValue(),'');assert.equal(await page.page.locator('form img').count(),0);
  assert.equal(await page.page.locator('#transcript [data-message-author-role=user]').count(),1);
  assert.equal(await page.page.locator('#transcript').innerText(),'Одинаковая реплика');
  assert.equal(await page.page.evaluate(()=>window.sends),0);
});

test('94 stale clear/send, changed recipient, source revocation and denied approval cannot dispatch',opt,async t=>{
  const f=await fixture(t),src=await source(f);
  for(const scenario of ['edit','recipient','denied','source']){
    const page=await f.tab('https://chat.deepseek.com/a/chat/s/guard-'+scenario,chat());
    await page.act(input,'Проверяемая реплика');if(scenario==='source')await page.act(paste);
    const entry=await page.target(send);
    if(scenario==='edit')await page.page.locator('textarea').fill('Новый пользовательский черновик');
    if(scenario==='recipient')await page.page.evaluate(()=>document.querySelector('form').dataset.conversationId='different');
    if(scenario==='denied')f.deny=true;
    if(scenario==='source')f.browser.tabs.delete(src.row.id);
    await assert.rejects(page.run(entry),ControlError);assert.equal(await page.page.evaluate(()=>window.sends),0);
    f.deny=false;
  }
  const page=await f.tab('https://chat.deepseek.com/a/chat/s/stale-clear',chat());
  await page.act(input,'Первый черновик');const clear=await page.target(/Очистить неотправленный текст$/);
  await page.page.locator('textarea').fill('Сохранить');await assert.rejects(page.run(clear),ControlError);
  assert.equal(await page.page.locator('textarea').inputValue(),'Сохранить');
});

test('94 uncertain send is not retried and an old identical echo does not confirm it',opt,async t=>{
  const f=await fixture(t),page=await f.tab('https://chat.deepseek.com/a/chat/s/uncertain',chat({old:true,failSend:true}));
  await page.act(input,'Одинаковая реплика');
  assert.match(await page.act(send),/не подтверждено/);
  assert.doesNotMatch(await page.list(),send);assert.equal(await page.page.evaluate(()=>window.sends),1);
});

test('94 semantic menu items, Telegram chat rows and Figma layer rows are listed without exposing secret controls',opt,async t=>{
  const f=await fixture(t),page=await f.tab('https://web.telegram.org/k/',
    '<div role="menuitem" onclick="window.chosen=1">Избранное</div><div class="chatlist-chat" onclick="window.chosen=2">Тестовый чат</div>'+
    '<div role="treeitem" onclick="window.chosen=3">Слой мыши</div><div role="menuitem">Пароль</div>');
  const rows=await page.list();assert.match(rows,/Избранное/);assert.match(rows,/Тестовый чат/);assert.match(rows,/Слой мыши/);assert.doesNotMatch(rows,/Пароль/);
  await page.act(/ · click · Избранное$/);assert.equal(await page.page.evaluate(()=>window.chosen),1);
});

test('94 Telegram Saved Messages opens through a dynamic menu, refreshes the document handle and confirms one outgoing echo',opt,async t=>{
  const f=await fixture(t),page=await f.tab('https://web.telegram.org/k/',
    `<button id="more">Ещё</button><script>document.querySelector('button').onclick=()=>{
      const item=document.createElement('div');item.setAttribute('role','menuitem');item.textContent='Избранное';
      item.onclick=()=>{history.replaceState(null,'','#107');document.body.innerHTML=
        '<div class="chat"><div class="topbar"><div class="user-title"><span class="peer-title" data-peer-id="107">Избранное</span></div></div>'+
        '<div class="bubbles"><div class="bubbles-inner"></div></div><div class="chat-input"><div class="chat-input-container">'+
        '<div class="input-message-input" data-peer-id="107" contenteditable="true" aria-label="Message" style="min-height:50px;width:450px"></div>'+
        '<button class="btn-send send" aria-label="Отправить">Отправить</button></div></div></div>';
        window.sends=0;const input=document.querySelector('[contenteditable]');document.querySelector('button').onclick=()=>{
          window.sends++;const bubble=document.createElement('div');bubble.className='bubble is-out is-sent';bubble.dataset.mid='114';
          bubble.innerHTML='<div class="bubble-content"><div class="message"></div></div>';bubble.querySelector('.message').textContent=input.textContent;
          document.querySelector('.bubbles-inner').append(bubble);input.textContent='';};
      };document.body.append(item);
    };</script>`);
  await page.act(/ · click · Ещё$/);await page.act(/ · click · Избранное$/);
  assert.match(page.page.url(),/#107$/);
  const entry=await page.target(/ · type · Mouse · Telegram · Написать и отправить в этот чат$/);
  assert.match(await page.run(entry,'Проверка Mouse 94 в Избранном'),/Новая реплика подтверждена/);
  await assert.rejects(page.run(entry,'Проверка Mouse 94 в Избранном'),ControlError);
  assert.equal(await page.page.evaluate(()=>window.sends),1);
  assert.equal(await page.page.locator('.bubbles-inner .message').innerText(),'Проверка Mouse 94 в Избранном');
});

test('94 Google five PNGs paste into the pinned Figma canvas, keep old layers, expose layers and mask menu, never Color',opt,async t=>{
  const f=await fixture(t);
  const google=await f.tab('https://www.google.com/search?q=owned+mice&tbm=isch',
    '<div id="images"></div><script>for(let i=1;i<=5;i++){const c=document.createElement("canvas");c.width=64;c.height=32;c.getContext("2d").fillRect(0,0,i*10,32);const img=document.createElement("img");img.src=c.toDataURL();img.alt="Mouse "+i;document.querySelector("#images").append(img);}</script>');
  const figma=await f.tab('https://www.figma.com/design/owned/mouse',
    `<div id="layers"><div role="treeitem" data-id="old">Existing layer</div></div>
    <input aria-label="Color" value="#ffffff"><canvas width="300" height="200"></canvas>
    <div role="menuitem" id="mask">Use as Mask</div>
    <script>window.imports=[];const canvas=document.querySelector('canvas');
      canvas.addEventListener('paste',async e=>{e.preventDefault();const files=[...e.clipboardData.files];
        if(files.length!==1||files[0].type!=='image/png')throw Error('unexpected file');
        const bytes=new Uint8Array(await files[0].arrayBuffer());window.imports.push([...bytes]);
        const layer=document.createElement('div');layer.setAttribute('role','treeitem');layer.dataset.id='image-'+window.imports.length;layer.textContent='Image '+window.imports.length;
        layer.onclick=()=>window.selected=layer.dataset.id;document.querySelector('#layers').append(layer);
      });document.querySelector('#mask').onclick=()=>window.masked=window.selected;</script>`);
  for(let i=1;i<=5;i++){
    await google.act(new RegExp('Скопировать изображение .*Mouse '+i+'$'));
    const rows=await figma.list();assert.doesNotMatch(rows,/Вставить PNG .* → Color/);
    await figma.page.locator('input').focus();
    const entry=await figma.target(/ · click · Mouse · Figma · Вставить PNG на холст/);
    assert.match(await figma.run(entry),/появился один новый слой/);
    await assert.rejects(figma.run(entry),ControlError);
  }
  assert.equal(await figma.page.locator('[role=treeitem]').count(),6);
  assert.equal(await figma.page.locator('[data-id=old]').innerText(),'Existing layer');
  assert.equal(await figma.page.locator('input').inputValue(),'#ffffff');
  assert.equal(await figma.page.evaluate(()=>window.imports.length),5);
  await figma.act(/ · click · Image 5$/);await figma.act(/ · click · Use as Mask$/);
  assert.equal(await figma.page.evaluate(()=>window.masked),'image-5');
});

test('94 Qwen and Claude keep multiline composers; local user files and disabled Send are never silently adopted',opt,async t=>{
  const f=await fixture(t);
  for(const url of ['https://chat.qwen.ai/c/owned','https://claude.ai/chat/owned']){
    const page=await f.tab(url,chat({host:'chatgpt'}).replace(' data-composer',''));
    await page.act(input,'Первая строка\nВторая строка');assert.match(await page.act(send),/появилось в истории/);
    const target=await page.target(input);await assert.rejects(page.run(target,'x'.repeat(20001)),ControlError);
  }
  const page=await f.tab('https://chat.deepseek.com/a/chat/s/local-file',chat({picker:true}));
  await page.page.locator('input[type=file]').setInputFiles({name:'User.png',mimeType:'image/png',
    buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64')});
  await page.act(input,'Этот файл выбрал пользователь');assert.doesNotMatch(await page.list(),send);
  await page.act(/Очистить весь неотправленный черновик$/);await page.act(input,'Новая реплика');
  await page.page.evaluate(()=>document.querySelector('[aria-label="Send message"]').disabled=true);
  assert.doesNotMatch(await page.list(),send);assert.equal(await page.page.evaluate(()=>window.sends),0);
  await page.page.evaluate(()=>document.querySelector('[aria-label="Send message"]').disabled=false);
  assert.match(await page.act(send),/появилось в истории/);
});

test('94 scoped Figma pointer events create a shape and open its mask menu; a covered path never receives native input',opt,async t=>{
  const f=await fixture(t),page=await f.tab('https://www.figma.com/design/owned/native',
    `<button id="rectangle">Rectangle</button><div id="layers"><div role="treeitem" data-id="old">Existing layer</div></div>
    <canvas width="400" height="240" tabindex="0" style="display:block"></canvas>
    <script>window.events=[];window.shapes=0;let start=null;const canvas=document.querySelector('canvas');
      document.querySelector('#rectangle').onclick=()=>window.tool='rectangle';
      for(const type of ['pointerdown','pointermove','pointerup'])canvas.addEventListener(type,e=>{
        window.events.push([type,e.isTrusted,e.buttons,e.clientX,e.clientY]);
        if(type==='pointerdown'&&e.button===0)start=[e.clientX,e.clientY];
        if(type==='pointerup'&&e.button===0&&start){if(window.tool==='rectangle'&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>5){
          window.shapes++;const layer=document.createElement('div');layer.setAttribute('role','treeitem');layer.dataset.id='shape-'+window.shapes;layer.textContent='Rectangle '+window.shapes;document.querySelector('#layers').append(layer);
        }start=null;}
      });
      canvas.addEventListener('contextmenu',e=>{e.preventDefault();const menu=document.createElement('div');menu.setAttribute('role','menuitem');menu.textContent='Use as Mask';
        menu.onclick=()=>{document.querySelector('[data-id="shape-1"]').dataset.mask='true';menu.remove();};document.body.append(menu);});
    </script>`);
  await page.act(/ · click · Rectangle$/);
  assert.match(await page.act(/ · type · Mouse · Figma · Перетащить на холст/,'[[20,20],[70,70]]'),/перетаскивание/);
  assert.equal(await page.page.evaluate(()=>window.shapes),1);
  assert.equal(await page.page.locator('[data-id=old]').innerText(),'Existing layer');
  await page.act(/ · type · Mouse · Figma · Меню холст/,'[30,30]');
  await page.act(/ · click · Use as Mask$/);
  assert.equal(await page.page.locator('[data-id="shape-1"]').getAttribute('data-mask'),'true');
  const events=await page.page.evaluate(()=>window.events);assert.ok(events.length>4);assert.ok(events.every(e=>e[1]===true));
  const stale=await page.target(/ · type · Mouse · Figma · Нажать на холст/);
  f.onApprove=()=>page.page.evaluate(()=>{const r=document.querySelector('canvas').getBoundingClientRect(),cover=document.createElement('input');cover.id='covered';cover.style='position:fixed;z-index:999;left:'+r.x+'px;top:'+r.y+'px;width:'+r.width+'px;height:'+r.height+'px;box-sizing:border-box';document.body.append(cover);});
  await assert.rejects(page.run(stale,'[50,50]'),ControlError);
  assert.equal(await page.page.evaluate(()=>window.events.length),events.length);
});

test('94 Figma rejects integer native coordinates that round outside the pinned canvas at page zoom',opt,async t=>{
  const f=await fixture(t),page=await f.tab('https://www.figma.com/design/owned/rounding',
    `<style>canvas{position:fixed;left:100px;top:100px;width:100px;height:100px}input{position:fixed;left:200px;top:100px;width:100px;height:100px;border:0;padding:0}</style>
    <input aria-label="Color" value="unchanged"><canvas width="100" height="100"></canvas>
    <script>window.canvasClicks=0;window.inputEvents=0;document.querySelector('canvas').onclick=()=>window.canvasClicks++;
    for(const name of ['pointermove','pointerdown','pointerup','click'])document.querySelector('input').addEventListener(name,()=>window.inputEvents++);</script>`);
  const original=page.wc.sendInputEvent,events=[];let scale=.5;
  page.wc.getZoomFactor=()=>scale;
  // CDP consumes CSS coordinates while the production Electron bridge consumes
  // zoomed integer coordinates. Convert only at this native fixture boundary.
  page.wc.sendInputEvent=e=>{events.push(e);return original({...e,x:e.x/scale,y:e.y/scale});};
  for(const zoom of [.5,1.25,1.5,2]){
    scale=zoom;
    await assert.rejects(page.act(/ · type · Mouse · Figma · Нажать на холст/,'[99.9,50]'),ControlError);
    assert.equal(events.length,0,'A rounded point outside the canvas cannot dispatch even mouseMove');
  }
  assert.equal(await page.page.evaluate(()=>window.inputEvents),0);assert.equal(await page.page.locator('input').inputValue(),'unchanged');
  scale=.5;await page.act(/ · type · Mouse · Figma · Нажать на холст/,'[50,50]');
  assert.equal(await page.page.evaluate(()=>window.canvasClicks),1);assert.equal(await page.page.evaluate(()=>window.inputEvents),0);
  assert.ok(events.every(e=>Number.isInteger(e.x)&&Number.isInteger(e.y)));
});

test('94 PNG ownership never follows a detached file picker or a picker replaced during upload or approval',opt,async t=>{
  const f=await fixture(t);await source(f);
  const during=await f.tab('https://chat.deepseek.com/a/chat/s/picker-during',chat({picker:true}));
  await during.page.evaluate(()=>{
    const old=document.querySelector('input[type=file]'),picker=old.cloneNode();old.replaceWith(picker);
    picker.addEventListener('input',()=>{window.detached=picker;picker.remove();});
  });
  assert.match(await during.act(paste),/Проверить вложение автоматически не удалось/);
  assert.equal(await during.page.evaluate(()=>window.detached.files.length),1,'A detached picker still retains FileList');
  assert.doesNotMatch(await during.list(),send);assert.equal(await during.page.evaluate(()=>window.sends),0);
  for(const timing of ['before-list','during-approval']){
    const page=await f.tab('https://chat.deepseek.com/a/chat/s/picker-'+timing,chat({picker:true}));
    assert.match(await page.act(paste),/PNG прикреплён/);
    // File ownership is already verified, but the blob preview can still be
    // loading. Pin Send after decode so this case exercises picker replacement
    // rather than an image becoming ready between listing and approval.
    await page.page.locator('form img').evaluate(image=>image.decode());
    const entry=await page.target(send);
    const detach=()=>page.page.evaluate(()=>{
      const picker=document.querySelector('input[type=file]');window.detached=picker;
      picker.replaceWith(picker.cloneNode());document.querySelectorAll('[data-attachment]').forEach(n=>n.remove());
    });
    if(timing==='before-list'){await detach();assert.doesNotMatch(await page.list(),send);}
    else {
      let approvals=0;f.onApprove=async()=>{approvals++;await detach();};
      await assert.rejects(page.run(entry),ControlError);f.onApprove=undefined;
      assert.equal(approvals,1,'The picker must be replaced during approval, after the initial freshness check');
    }
    assert.equal(await page.page.evaluate(()=>window.detached.files.length),1);assert.equal(await page.page.evaluate(()=>window.sends),0);
  }
  const changed=await f.tab('https://chat.deepseek.com/a/chat/s/changed-preview',chat({picker:true}));
  assert.match(await changed.act(paste),/PNG прикреплён/);
  await changed.page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=c.height=8;const x=c.getContext('2d');x.fillStyle='red';x.fillRect(0,0,8,8);
    document.querySelector('form img').src=c.toDataURL('image/png');
  });
  assert.equal(await changed.page.evaluate(()=>document.querySelector('input[type=file]').files.length),1);
  assert.doesNotMatch(await changed.list(),send);assert.equal(await changed.page.evaluate(()=>window.sends),0);
});

test('ProseMirror plain paste preserves paragraphs, code and blank lines exactly once',opt,async t=>{
 const f=await fixture(t);
 const p=await f.tab('https://chatgpt.com/g/g-project/c/review',chat({host:'chatgpt'}));
 await p.page.evaluate(()=>{
  const n=document.querySelector('#prompt-textarea');
  n.className='ProseMirror';n.innerHTML='<p><br class="ProseMirror-trailingBreak"></p>';
  n.addEventListener('paste',e=>{
   e.preventDefault();window.pastes++;
   n.replaceChildren(...e.clipboardData.getData('text/plain').split('\n').map(v=>{
    const line=document.createElement('p');line.textContent=v;return line;
   }));
  });
 });
 const text='Проверь только текст\r\n\r\nconst x = "<b>";\r\n'+'строка '.repeat(200);
 assert.match(await p.act(input,text),/Содержимое поля проверено/);
 assert.deepEqual(await p.page.evaluate(()=>[window.pastes,window.sends]),[1,0]);
 assert.match(await p.list(),send);
});
