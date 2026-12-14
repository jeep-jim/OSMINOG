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
 const N={platform:'darwin',version:'6.0.92',onHomeAccess:cb=>hooks.event=cb,homeAccess:async(action,args)=>{
  calls.push({action,args:structuredClone(args)});
  if(onCall){const result=await onCall(action,args);if(result!==undefined)return result;}
  if(action==='state')return {phase:'off',windows:[...peers,{id:'article',title:'Article',site:'example.org',room:'Дом',roomId:'desk-1'}]};
  if(action==='hub-clear')hub.activity=[];
  if(action==='hub-state'||action==='hub-clear')return structuredClone(hub);
  if(action==='enableWeb')return {...base,...args};
  if(action==='disable')return {phase:'off',aiId:args.aiId};
  return {...base};
 }};
 const env={document,URL};vm.runInNewContext(source,env);
 const ui=env.createMouseHomeAccess({N,model,selected:()=>tab,layout(){}});ui.sync();
 const $=id=>document.querySelector('#home-access-'+id);
 return{document,model,tab,calls,hooks,hub,ui,$};
}
test('91 ordinary source windows have no access UI or per-window controller',async()=>{
 const f=fixture({lane:'main'});await tick();
 assert.equal(f.$('toggle'),null);assert.deepEqual(f.calls,[]);
 for(const file of ['ai-switches.js','ai-switches.css','orchestration.js','orchestration.css'])assert.equal(fs.existsSync(require('node:path').join(__dirname,'mouse',file)),false);
 assert.doesNotMatch(fs.readFileSync(require.resolve('./mouse/index.html'),'utf8'),/ai-switches\.(?:js|css)|src="orchestration\.js"|href="orchestration\.css"/);
 assert.doesNotMatch(fs.readFileSync(require.resolve('./mouse/browser.js'),'utf8'),/createMouseAISwitches|accessSwitches/);
});
test('92 any HTTPS AI in window 13 keeps the Home switch in the header and an explicit web grant',async()=>{
 for(const url of ['https://chat.deepseek.com/a/chat/s/test','https://aistudio.google.com/prompts/test','https://custom-ai.example/chat/test']){
  const f=fixture({url});await tick();
  assert.equal(f.$('heading'),null);assert.equal(f.$('hub').hidden,true);
  assert.equal(f.$('status').textContent,'Показать мой Дом ИИ');
  assert.equal(f.$('switch').parentElement,f.$('head'));assert.equal(f.$('switch').closest('#home-access-hub'),null);
  assert.equal(f.calls.some(c=>c.action==='enableWeb'),false);
  f.$('toggle').dispatch('click');await tick();
  assert.equal(f.$('hub').hidden,false);assert.equal(f.$('switch').disabled,false);
  assert.equal(f.$('hub-send').disabled,true);assert.equal(f.$('switch').checked,false);assert.equal(f.$('control').checked,false);
  for(const id of ['hub-ai','hub-peer','hub-peer-note','hub-topic','hub-start'])assert.equal(f.$(id),null);
  assert.equal(f.$('access-label'),null);
  assert.equal(f.$('control-label').textContent,'Разрешить управление комнатами и окнами?');
  assert.ok(f.calls.every(c=>['state','hub-state'].includes(c.action)));
  f.$('switch').checked=true;f.$('switch').dispatch('change');await tick();
  assert.deepEqual(f.calls.find(c=>c.action==='enableWeb'),{action:'enableWeb',args:{aiId:'side',scope:'room',ids:[],locale:'ru',control:false}});
  assert.equal(f.$('switch').checked,true);assert.equal(f.$('hub').hidden,false);
  assert.equal(f.$('pair').hidden,true);assert.equal(f.$('command').hidden,true);
 }
});
test('91 ChatGPT fallback waits for a formed conversation before granting access or sending a task',async()=>{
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
test('91 compact hub reflects the current provider and actual rights without peer forms or implicit actions',async()=>{
 const f=fixture();f.tab.title='Исследование <img src=x>';f.ui.sync();f.ui.reveal();await tick();
 assert.equal(f.$('hub-current').textContent,'DeepSeek · Исследование <img src=x>');assert.equal(f.$('hub-current').querySelector('img'),null);
 assert.match(f.$('hub-guide').textContent,/поручения в чате ниже/);
 for(const id of ['hub-ai','hub-peer','hub-peer-note','hub-topic','hub-start'])assert.equal(f.$(id),null);
 f.hooks.event({...base,scope:'home',control:false,mode:'each',unlimited:false});
 assert.equal(f.$('permissions').hidden,false);assert.equal(f.$('permissions-title').textContent,'Действующие разрешения');
 assert.match(f.$('permissions-rows').textContent,/Весь Дом/);assert.match(f.$('permissions-rows').textContent,/Только чтение/);
 assert.doesNotMatch(f.$('permissions-rows').textContent,/Чтение и управление|Без повторных подтверждений Mouse/);
 f.$('toggle').dispatch('click');f.ui.reveal();await tick();
 assert.ok(f.calls.every(c=>['state','hub-state'].includes(c.action)));
 f.hooks.event({...base,talk:{sourceName:'DeepSeek',peerName:'Gemini <img src=x>',site:'gemini.google.com',turn:'peer',sent:2}});
 assert.match(f.$('status').textContent,/Gemini <img src=x> ↔ DeepSeek/);assert.equal(f.$('hub-text').disabled,true);
 assert.equal(f.$('hub-dialogue').hidden,false);assert.equal(f.$('hub-dialogue-status').textContent,'Диалог: Gemini <img src=x>');
 assert.equal(f.$('hub-dialogue').querySelector('img'),null);assert.equal(f.$('hub-stop').textContent,'Остановить диалог');
 assert.match(f.$('permissions-rows').textContent,/Чтение и управление/);assert.match(f.$('permissions-rows').textContent,/Без повторных подтверждений Mouse/);
 f.$('hub-stop').dispatch('click');await tick();
 assert.deepEqual(f.calls.filter(c=>!['state','hub-state'].includes(c.action)),[{action:'stop-talk',args:{aiId:'side'}}]);
 assert.equal(f.$('switch').checked,true);assert.equal(f.$('hub-dialogue').hidden,true);assert.equal(f.$('hub-text').disabled,false);
});
test('91 web tasks are explicit, expose working/errors and discard stale replies on receiver change',async()=>{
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
test('91 progress is native, literal and local, clear does not revoke or send',async()=>{
 const f=fixture();await tick();f.hooks.event(base);f.ui.reveal();await tick();
 assert.match(f.$('hub-activity').textContent,/Задач пока нет/);
 assert.equal(f.$('hub-progress').hidden,true);assert.equal(f.$('hub-progress-label').textContent,'Ход задач');
 f.hub.activity=[{id:1,at:Date.now(),phase:'working',label:'Чтение окна'},{id:2,at:Date.now(),phase:'error',label:'<img src=x> Не подтверждено'}];
 f.hooks.event({hub:true});await tick();
 assert.equal(f.$('hub-progress').hidden,false);
 assert.equal(f.$('hub-activity').querySelector('img'),null);assert.match(f.$('hub-activity').textContent,/Чтение окна/);
 assert.equal(f.$('hub-activity').querySelector('[data-phase=error]').textContent.includes('Не подтверждено'),true);
 const before=f.calls.length;f.$('hub-clear').dispatch('click');await tick();
 assert.equal(f.calls.slice(before).filter(c=>!['hub-clear','hub-state'].includes(c.action)).length,0);
 assert.equal(f.$('switch').checked,true);assert.equal(f.$('hub-progress').hidden,true);assert.match(f.$('hub-activity').textContent,/Задач пока нет/);
 f.model.privateMode=true;f.ui.sync();await tick();assert.equal(f.$('hub-text').value,'');
});
const chromiumTest=(name,fn)=>test(name,{skip:!process.env.PLAYWRIGHT_EXECUTABLE},fn);
chromiumTest('92 saved providers and the Home switch stay in the header, with accessible narrow permission details',async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const shell=fs.readFileSync(require.resolve('./mouse/browser.js'),'utf8');
 const openStart=shell.indexOf(' async function openAI('),openEnd=shell.indexOf('\n const aiIcons=',openStart);
 const pickerStart=shell.indexOf(' function renderAISites('),pickerEnd=shell.indexOf('\n async function showDialog(',pickerStart);
 assert.ok(openStart>=0&&openEnd>openStart&&pickerStart>=0&&pickerEnd>pickerStart);
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:470,height:720}});page.setDefaultTimeout(3500);
 const errors=[],network=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>{network.push(route.request().url());return route.abort();});
 await page.setContent(`<!DOCTYPE html><style>
 *{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;font:12px sans-serif;--text:#d6dfec;--bg:#1b2636;--panel:#18222e;--line:#52647c;--accent:#adcfff;--muted:#9eafc8;color:var(--text);background:var(--bg)}
 #ai-chat-pane{display:flex;flex-direction:column;height:700px}#ai-slot{flex:1}button{font:inherit}#ai-select{max-width:100%}
 </style><section id="ai-chat-pane"><select id="ai-select"><option value="https://chat.deepseek.com/">DeepSeek</option><option value="https://aistudio.google.com/">Google AI Studio</option><option value="custom">Другой ИИ по ссылке…</option></select><div id="ai-slot"><div class="empty"></div></div></section><button id="ai-toggle">ИИ</button>`);
 await page.addStyleTag({content:fs.readFileSync(require.resolve('./mouse/browser.css'),'utf8')});
 await page.addStyleTag({content:fs.readFileSync(require.resolve('./mouse/settings-glass.css'),'utf8')});
 await page.addStyleTag({content:'body{display:block}'});await page.evaluate(()=>{document.documentElement.dataset.theme='dark';document.documentElement.dataset.platform='darwin';});
 await page.addStyleTag({content:fs.readFileSync(require.resolve('./mouse/home-access.css'),'utf8')});await page.addScriptTag({content:source});
 await page.evaluate(({grant})=>{
  window.ops=[];window.browserOps=[];window.saved=[];
  window.model=window.m={aiOpen:true,aiId:'side',aiSites:[],aiSessions:{'https://chat.deepseek.com/':'side','https://aistudio.google.com/':'google'},locale:'ru',desktopId:'desk-1',homeAccessEnabled:true,homeConnectorConfigured:false,homeSideWebAvailable:true,
   state:{tabs:[{id:'side',lane:'side',url:'https://chat.deepseek.com/a/chat/s/keep-deepseek'},
    {id:'google',lane:'side',url:'https://aistudio.google.com/prompts/keep-google'},
    {id:'article',lane:'main',url:'https://example.org/keep-article'}],desktops:{items:[{id:'desk-1',name:'Дом'}]}}};
  window.tab=id=>m.state.tabs.find(row=>row.id===id);
  window.$=selector=>document.querySelector(selector);
  window.el=(tag,cls,text)=>{const node=document.createElement(tag);node.className=cls;node.textContent=text;return node;};
  window.presets=[{url:'https://chat.deepseek.com/',name:'DeepSeek'},{url:'https://aistudio.google.com/',name:'Google AI Studio'}];
  window.safe=fn=>{window.headerJob=fn();};window.setStatus=()=>{};
  window.syncAIIcon=()=>ui.sync();window.applySide=()=>ui.sync();
  window.save=()=>saved.push(structuredClone({aiId:m.aiId,aiSessions:m.aiSessions}));
  window.hub={activity:[],peer:null};window.active={phase:'off',windows:grant.peerWindows};
  window.N={platform:'darwin',version:'6.0.92',onHomeAccess:cb=>window.push=cb,
   browser:async(action,args)=>{browserOps.push({action,args});throw Error('A saved service must not be opened or navigated again');},
   homeAccess:async(action,args)=>{
   ops.push({action,args});
   if(action==='state')return !active.aiId||active.aiId===args.aiId?active:{phase:'off',windows:grant.peerWindows};
   if(action==='enableWeb'){active={...grant,...args};return active;}
   if(action==='hub-state')return structuredClone(hub);
   if(action==='askWeb'){active={...active,task:{phase:'done',answer:'Страницы прочитаны'}};hub.activity=[{id:1,at:Date.now(),phase:'done',label:'Ответ ИИ получен'}];return active;}
   if(action==='disable'){active={phase:'off',aiId:args.aiId};return active;}
   return active;
  }};
  window.ui=createMouseHomeAccess({N,model,selected:()=>tab(m.aiId),layout(){}});ui.sync();
 },{grant:base});
 // Reuse the shipped provider picker and saved-chat selection, not a second orchestration dropdown.
 await page.addScriptTag({content:shell.slice(openStart,openEnd)+'\n'+shell.slice(pickerStart,pickerEnd)});
 await page.evaluate(()=>renderAISites());
 const node=id=>page.locator('#home-access-'+id);
 const header=page.locator('#ai-select');
 assert.equal(await header.count(),1);assert.equal(await header.evaluate(el=>!!el.closest('#home-access')),false);
 for(const id of ['hub-ai','hub-peer','hub-peer-note','hub-topic','hub-start'])assert.equal(await node(id).count(),0);
 assert.equal(await node('toggle').innerText(),'Показать мой Дом ИИ');assert.equal(await node('switch').isVisible(),true);
 const switchBox=await node('switch').boundingBox();assert.ok(switchBox&&switchBox.width===32&&switchBox.height===18);
 if(process.env.MOUSE_HEADER_SCREENSHOT)await page.screenshot({path:process.env.MOUSE_HEADER_SCREENSHOT});
 assert.equal(await header.inputValue(),'https://chat.deepseek.com/');
 assert.equal(await page.evaluate(()=>ops.some(c=>!['state','hub-state'].includes(c.action))),false);
 for(const width of [228,470]){
  await page.setViewportSize({width,height:720});await node('toggle').click();
  assert.equal(await node('hub').isVisible(),true);
  assert.equal(await node('hub').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  const grants=await page.evaluate(()=>ops.filter(c=>c.action==='enableWeb').length);
  for(const [url,id,conversation,name] of [['https://aistudio.google.com/','google','https://aistudio.google.com/prompts/keep-google','aistudio.google.com'],
   ['https://chat.deepseek.com/','side','https://chat.deepseek.com/a/chat/s/keep-deepseek','DeepSeek']]){
   await header.selectOption(url);await page.evaluate(()=>headerJob);
   assert.equal(await page.evaluate(()=>m.aiId),id);assert.equal(await page.evaluate(()=>tab(m.aiId).url),conversation);
   assert.equal(await header.inputValue(),url);assert.equal(await page.evaluate(()=>saved.at(-1).aiId),id);
   assert.equal(await node('hub').isVisible(),false);await node('toggle').click();
   assert.equal(await node('hub-current').innerText(),name);assert.equal(await node('switch').isChecked(),false);
   assert.equal(await node('hub-send').isEnabled(),false);assert.equal(await node('permissions').isVisible(),false);
  }
  await node('control').check();await node('session').check();
  assert.equal(await page.evaluate(()=>ops.filter(c=>c.action==='enableWeb').length),grants);
  assert.match(await node('control-note').innerText(),/без подтверждений Mouse/);
  await node('switch').check();
  assert.deepEqual(await page.evaluate(()=>ops.filter(c=>c.action==='enableWeb').at(-1)),{action:'enableWeb',args:{aiId:'side',scope:'room',locale:'ru',ids:[],control:true,minutes:5,mode:'session'}});
  assert.equal(await node('permissions').isVisible(),true);
  assert.match(await node('permissions-rows').innerText(),/Чтение и управление/);assert.match(await node('permissions-rows').innerText(),/Без повторных подтверждений Mouse/);
  await node('hub-text').fill('Прочитай открытые страницы');await node('hub-send').click();
  assert.match(await node('hub-task-state').textContent(),/Страницы прочитаны/);
  await page.evaluate(()=>push({hub:true}));await node('hub-progress').waitFor();
  if(!await node('hub-progress').evaluate(el=>el.open))await node('hub-progress-label').click();
  await node('hub-activity').getByText('Ответ ИИ получен').waitFor();
  if(width===470&&process.env.MOUSE_HUB_SCREENSHOT){await node('hub').evaluate(el=>{el.scrollTop=0;});await page.screenshot({path:process.env.MOUSE_HUB_SCREENSHOT});}
  await node('toggle').click();assert.equal(await node('hub').isVisible(),false);
  const box=await page.locator('#home-access').boundingBox();assert.ok(box&&box.height<=40&&box.width<=width);
  assert.equal(await node('switch').isVisible(),true);assert.equal(await node('switch').isChecked(),true);
  const beforeResize=await page.evaluate(()=>ops.filter(c=>!['state','hub-state'].includes(c.action)).length);
  await page.setViewportSize({width:1100,height:860});await page.evaluate(()=>ui.sync());
  await page.setViewportSize({width,height:720});await page.evaluate(()=>ui.sync());
  assert.equal(await node('switch').isChecked(),true);assert.equal(await node('hub').isVisible(),false);
  assert.equal(await page.evaluate(()=>ops.filter(c=>!['state','hub-state'].includes(c.action)).length),beforeResize);
  await node('switch').uncheck();
  if(await node('hub').isVisible())await node('toggle').click();
 }
 assert.deepEqual(await page.evaluate(()=>browserOps),[]);
 assert.deepEqual(await page.evaluate(()=>m.aiSessions),{'https://chat.deepseek.com/':'side','https://aistudio.google.com/':'google'});
 assert.equal(await page.evaluate(()=>tab('article').url),'https://example.org/keep-article');
 assert.equal(await page.evaluate(()=>ops.some(c=>['select-peer','start-peer'].includes(c.action))),false);
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
});
