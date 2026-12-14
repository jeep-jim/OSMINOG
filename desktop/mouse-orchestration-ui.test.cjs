'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const createDOM=require('./testfixtures/mouse-account-dom.cjs');
const source=fs.readFileSync(require.resolve('./mouse/home-access.js'),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const peers=[{id:'peer-ai',title:'Исследование <img src=x>',site:'gemini.google.com',roomId:'desk-1',room:'Дом'},
 {id:'peer-chat',title:'Ольга',site:'web.telegram.org',roomId:'desk-1',room:'Дом'}];
const base={phase:'connected',aiId:'side',web:true,control:true,mode:'session',scope:'room',unlimited:true,
 roomId:'desk-1',room:'Дом',peerWindows:peers,count:3,total:3};
function fixture({lane='side',url='https://chat.deepseek.com/a/chat/s/test',sideWeb=true,onCall}={}){
 const document=createDOM();document.body.innerHTML='<section id="ai-chat-pane"><div id="ai-slot"><div class="empty"></div></div></section>';
 const slot=document.querySelector('#ai-slot');slot.before=panel=>slot.parentElement.append(panel,slot);
 const model={aiOpen:true,aiId:'side',homeAccessEnabled:true,homeConnectorConfigured:false,homeSideWebAvailable:sideWeb,
  locale:'ru',desktopId:'desk-1',state:{desktops:{items:[{id:'desk-1',name:'Дом'}]}}};
 const tab={id:'side',lane,url},calls=[],hooks={},hub={activity:[],peer:null};
 const N={platform:'darwin',version:'6.0.90',onHomeAccess:cb=>hooks.event=cb,homeAccess:async(action,args)=>{
  calls.push({action,args:structuredClone(args)});
  if(onCall){const result=await onCall(action,args);if(result!==undefined)return result;}
  if(action==='state')return {phase:'off',windows:[...peers,{id:'article',title:'Article',site:'example.org',room:'Дом',roomId:'desk-1'}]};
  if(action==='hub-state'||action==='hub-clear')return structuredClone(hub);
  if(action==='select-peer'){hub.peer=peers.find(peer=>peer.id===args.id);return structuredClone(hub);}
  if(action==='enableWeb')return {...base,...args};
  if(action==='disable')return {phase:'off',aiId:args.aiId};
  return {...base};
 }};
 const env={document,URL};vm.runInNewContext(source,env);
 const ui=env.createMouseHomeAccess({N,model,selected:()=>tab,layout(){}});ui.sync();
 const $=id=>document.querySelector('#home-access-'+id);
 return{document,model,tab,calls,hooks,hub,ui,$};
}
test('90 ordinary source windows have no access UI or per-window controller',async()=>{
 const f=fixture({lane:'main'});await tick();
 assert.equal(f.$('toggle'),null);assert.deepEqual(f.calls,[]);
 for(const file of ['ai-switches.js','ai-switches.css','orchestration.js','orchestration.css'])assert.equal(fs.existsSync(require('node:path').join(__dirname,'mouse',file)),false);
 assert.doesNotMatch(fs.readFileSync(require.resolve('./mouse/index.html'),'utf8'),/ai-switches\.(?:js|css)|src="orchestration\.js"|href="orchestration\.css"/);
 assert.doesNotMatch(fs.readFileSync(require.resolve('./mouse/browser.js'),'utf8'),/createMouseAISwitches|accessSwitches/);
});
test('90 any HTTPS AI in window 13 uses one disclosure and explicit web grant',async()=>{
 for(const url of ['https://chat.deepseek.com/a/chat/s/test','https://aistudio.google.com/prompts/test','https://custom-ai.example/chat/test']){
  const f=fixture({url});await tick();
  assert.equal(f.$('heading').textContent,'Оркестрация');assert.equal(f.$('hub').hidden,true);
  assert.equal(f.$('switch').closest('#home-access-hub'),f.$('hub'));
  assert.equal(f.calls.some(c=>c.action==='enableWeb'),false);
  f.$('toggle').dispatch('click');await tick();
  assert.equal(f.$('hub').hidden,false);assert.equal(f.$('switch').disabled,false);
  assert.equal(f.$('hub-send').disabled,true);assert.equal(f.$('hub-start').disabled,true);
  f.$('switch').checked=true;f.$('switch').dispatch('change');await tick();
  assert.deepEqual(f.calls.find(c=>c.action==='enableWeb'),{action:'enableWeb',args:{aiId:'side',scope:'room',ids:[],locale:'ru',control:false}});
  assert.equal(f.$('switch').checked,true);assert.equal(f.$('hub').hidden,false);
  assert.equal(f.$('pair').hidden,true);assert.equal(f.$('command').hidden,true);
 }
});
test('90 ChatGPT fallback waits for a formed conversation before granting access or sending a task',async()=>{
 for(const [locale,hint] of [['ru',/Начните беседу обычным сообщением/],['en',/Start the conversation with a normal message/]]){
  const f=fixture({url:'https://chatgpt.com/'});f.model.locale=locale;f.ui.reveal();await tick();
  assert.equal(f.model.homeConnectorConfigured,false);assert.equal(f.model.homeSideWebAvailable,true);
  assert.equal(f.$('switch').disabled,true);assert.equal(f.$('hub-text').disabled,true);
  assert.equal(f.$('hub-send').disabled,true);assert.match(f.$('hub-task-hint').textContent,hint);
  assert.match(f.$('help').textContent,hint);assert.equal(f.$('hub-task-state').textContent,'');
  f.$('switch').checked=true;f.$('switch').dispatch('change');
  f.$('hub-text').value='Прочитай окна';f.$('hub-text').dispatch('input');f.$('hub-send').dispatch('click');await tick();
  assert.equal(f.calls.some(c=>['enable','enableWeb','askWeb'].includes(c.action)),false);
  f.tab.url='https://chatgpt.com/c/formed-conversation';f.ui.sync();f.ui.reveal();await tick();
  assert.equal(f.$('switch').disabled,false);assert.equal(f.$('switch').checked,false);
  f.$('switch').checked=true;f.$('switch').dispatch('change');await tick();
  assert.deepEqual(f.calls.find(c=>c.action==='enableWeb'),{action:'enableWeb',args:{aiId:'side',scope:'room',ids:[],locale,control:false}});
  assert.equal(f.calls.some(c=>c.action==='enable'),false);assert.equal(f.$('hub-text').disabled,false);
  assert.equal(f.$('pair').hidden,true);assert.equal(f.$('command').hidden,true);
 }
});
test('90 choosing a peer only saves a default; starting is separate and uses native eligible peers',async()=>{
 const f=fixture();await tick();f.hooks.event(base);f.ui.reveal();await tick();
 assert.doesNotMatch(f.$('hub-peer').textContent,/Article/);
 assert.equal(f.$('hub-peer').querySelector('img'),null);assert.match(f.$('hub-peer').textContent,/<img/);
 f.$('hub-peer').value='peer-ai';f.$('hub-peer').dispatch('change');await tick();
 assert.deepEqual(f.calls.filter(c=>!['state','hub-state'].includes(c.action)),[{action:'select-peer',args:{aiId:'side',id:'peer-ai'}}]);
 assert.equal(f.$('hub-start').disabled,true);assert.match(f.$('hub-peer-note').textContent,/Выбор не отправляет сообщений/);
 f.$('hub-topic').value='Обсуди результат';f.$('hub-topic').dispatch('input');
 assert.equal(f.$('hub-start').disabled,false);f.$('hub-start').dispatch('click');await tick();
 assert.deepEqual(f.calls.find(c=>c.action==='start-peer'),{action:'start-peer',args:{aiId:'side',id:'peer-ai',topic:'Обсуди результат'}});
 f.hooks.event({...base,talk:{sourceName:'DeepSeek',peerName:'Gemini',site:'gemini.google.com',turn:'peer',sent:2}});
 assert.match(f.$('status').textContent,/Gemini ↔ DeepSeek/);assert.equal(f.$('hub-text').disabled,true);
 assert.match(f.$('hub-peer-note').textContent,/Сейчас ведётся диалог с Gemini/);assert.equal(f.$('hub-stop').hidden,false);
 assert.equal(f.$('hub-peer').disabled,true);f.$('hub-stop').dispatch('click');await tick();
 assert.equal(f.calls.at(-1).action,'stop-talk');assert.equal(f.$('switch').checked,true);
});
test('90 web tasks are explicit, expose working/errors and discard stale replies on receiver change',async()=>{
 let finish;const f=fixture({onCall:action=>action==='askWeb'?new Promise(resolve=>{finish=resolve;}):undefined});
 await tick();f.hooks.event(base);f.ui.reveal();await tick();
 const input=f.$('hub-text');input.value='Прочитай открытые страницы';input.dispatch('input');
 assert.equal(f.calls.some(c=>c.action==='askWeb'),false);f.$('hub-send').dispatch('click');await tick();
 assert.deepEqual(f.calls.find(c=>c.action==='askWeb'),{action:'askWeb',args:{aiId:'side',text:'Прочитай открытые страницы'}});
 f.hooks.event({...base,task:{phase:'working',message:'ИИ читает окна'}});
 assert.equal(input.disabled,true);assert.match(f.$('hub-task-state').textContent,/ИИ читает окна/);
 f.hooks.event({...base,task:{phase:'error',message:'Отправка не подтверждена. Проверьте беседу.'}});
 assert.match(f.$('hub-task-state').textContent,/не подтверждена/);
 f.tab.url='https://aistudio.google.com/prompts/another';f.ui.sync();finish({...base,task:{phase:'done',answer:'late reply'}});await tick();
 assert.equal(f.$('switch').checked,false);assert.equal(input.value,'');assert.doesNotMatch(f.$('hub-task-state').textContent,/late reply/);
 assert.equal(f.calls.filter(c=>c.action==='disable').length,1);
});
test('90 progress is native, literal and local, clear does not revoke or send',async()=>{
 const f=fixture();await tick();f.hooks.event(base);f.ui.reveal();await tick();
 assert.match(f.$('hub-activity').textContent,/Задач пока нет/);
 f.hub.activity=[{id:1,at:Date.now(),phase:'working',label:'Чтение окна'},{id:2,at:Date.now(),phase:'error',label:'<img src=x> Не подтверждено'}];
 f.hooks.event({hub:true});await tick();
 assert.equal(f.$('hub-activity').querySelector('img'),null);assert.match(f.$('hub-activity').textContent,/Чтение окна/);
 assert.equal(f.$('hub-activity').querySelector('[data-phase=error]').textContent.includes('Не подтверждено'),true);
 const before=f.calls.length;f.$('hub-clear').dispatch('click');await tick();
 assert.equal(f.calls.slice(before).filter(c=>!['hub-clear','hub-state'].includes(c.action)).length,0);
 assert.equal(f.$('switch').checked,true);
 f.model.privateMode=true;f.ui.sync();await tick();assert.equal(f.$('hub-text').value,'');
});
const chromiumTest=(name,fn)=>test(name,{skip:!process.env.PLAYWRIGHT_EXECUTABLE},fn);
chromiumTest('90 one orchestration header, explicit task flow and narrow layout in Chromium',async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:470,height:720}});page.setDefaultTimeout(3500);
 const errors=[],network=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>{network.push(route.request().url());return route.abort();});
 await page.setContent(`<!DOCTYPE html><style>
 *{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;font:12px sans-serif;--text:#d6dfec;--bg:#1b2636;--panel:#18222e;--line:#52647c;--accent:#adcfff;--muted:#9eafc8;color:var(--text);background:var(--bg)}
 #ai-chat-pane{display:flex;flex-direction:column;height:700px}#ai-slot{flex:1}button{font:inherit}#ai-select{max-width:100%}
 </style><section id="ai-chat-pane"><select id="ai-select"><option value="https://chat.deepseek.com/">DeepSeek</option><option value="https://aistudio.google.com/">Google AI Studio</option><option value="custom">Другой ИИ по ссылке…</option></select><div id="ai-slot"><div class="empty"></div></div></section><button id="ai-toggle">ИИ</button>`);
 await page.addStyleTag({content:fs.readFileSync(require.resolve('./mouse/browser.css'),'utf8')});
 await page.addStyleTag({content:'body{display:block}'});await page.evaluate(()=>document.documentElement.dataset.theme='dark');
 await page.addStyleTag({content:fs.readFileSync(require.resolve('./mouse/home-access.css'),'utf8')});await page.addScriptTag({content:source});
 await page.evaluate(({grant})=>{
  window.ops=[];window.tab={id:'side',lane:'side',url:'https://chat.deepseek.com/a/chat/s/test'};
  window.model={aiOpen:true,aiId:'side',locale:'ru',desktopId:'desk-1',homeAccessEnabled:true,homeConnectorConfigured:false,homeSideWebAvailable:true,state:{desktops:{items:[{id:'desk-1',name:'Дом'}]}}};
  window.hub={activity:[],peer:null};window.active={phase:'off',windows:grant.peerWindows};
  document.querySelector('#ai-select').onchange=e=>{window.switchedTo=e.target.value;};
  const N={platform:'darwin',version:'6.0.90',onHomeAccess:cb=>window.push=cb,homeAccess:async(action,args)=>{
   ops.push({action,args});
   if(action==='state')return active;
   if(action==='enableWeb'){active={...grant,...args};return active;}
   if(action==='hub-state')return structuredClone(hub);
   if(action==='select-peer'){hub.peer=grant.peerWindows.find(p=>p.id===args.id);return structuredClone(hub);}
   if(action==='askWeb'){active={...active,task:{phase:'done',answer:'Страницы прочитаны'}};hub.activity=[{id:1,at:Date.now(),phase:'done',label:'Ответ ИИ получен'}];return active;}
   if(action==='disable'){active={phase:'off',aiId:'side'};return active;}
   return active;
  }};
  window.ui=createMouseHomeAccess({N,model,selected:()=>tab,layout(){}});ui.sync();
 },{grant:base});
 const node=id=>page.locator('#home-access-'+id);
 assert.equal(await node('toggle').innerText(),'Оркестрация');assert.equal(await node('switch').isVisible(),false);
 for(const width of [228,470]){
  await page.setViewportSize({width,height:720});await node('toggle').click();
  assert.equal(await node('hub').isVisible(),true);
  assert.equal(await node('hub').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await node('hub-ai').selectOption('https://aistudio.google.com/');assert.equal(await page.evaluate(()=>switchedTo),'https://aistudio.google.com/');
  await node('hub-ai').selectOption('https://chat.deepseek.com/');
  await node('control').check();await node('session').check();await node('switch').check();
  await node('hub-peer').selectOption('peer-ai');await node('hub-topic').fill('Проверка диалога');
  assert.equal(await page.evaluate(()=>ops.some(c=>c.action==='start-peer')),false);
  await node('hub-text').fill('Прочитай открытые страницы');await node('hub-send').click();
  assert.match(await node('hub-task-state').textContent(),/Страницы прочитаны/);
  await page.evaluate(()=>push({hub:true}));await node('hub-activity').getByText('Ответ ИИ получен').waitFor();
  if(width===470&&process.env.MOUSE_HUB_SCREENSHOT){await node('hub').evaluate(el=>{el.scrollTop=0;});await page.screenshot({path:process.env.MOUSE_HUB_SCREENSHOT});}
  await node('toggle').click();assert.equal(await node('hub').isVisible(),false);
  const box=await page.locator('#home-access').boundingBox();assert.ok(box&&box.height<=40&&box.width<=width);
  await node('toggle').click();await node('switch').uncheck();await node('toggle').click();
 }
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
});
