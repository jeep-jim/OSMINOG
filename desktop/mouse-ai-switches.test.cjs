'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const read=name=>fs.readFileSync(require.resolve('./mouse/'+name),'utf8');
test('AI switches stay in shell chrome across tiled and classic layouts, revoke and right click',async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:900,height:680}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>route.abort());
 await page.setContent('<!doctype html><body><main id="stage"><section class="pane" data-pane="p1"><div class="page-slot"></div></section><section class="pane" data-pane="p2"><div class="page-slot"></div></section></main><section id="ai-chat-pane"><div id="home-access"><input id="home-access-switch"></div><div id="ai-slot"></div></section></body>');
 for(const name of ['browser.css','settings-overlay.css','orchestration.css','ai-switches.css'])await page.addStyleTag({content:read(name)});
 await page.addStyleTag({content:'#stage {display:flex;width:800px;height:360px}.pane {width:280px;height:340px;display:flex;flex-direction:column}.page-slot{flex:1}#ai-chat-pane{width:290px}'});
 for(const name of ['context-menu.js','orchestration.js','ai-switches.js'])await page.addScriptTag({content:read(name)});
 await page.evaluate(()=>{
  const data={enabled:true,windows:[],providers:[{name:'DeepSeek',origin:'https://chat.deepseek.com'}],
   chats:[{id:'chat',room:3,origin:'https://chat.deepseek.com',name:'DeepSeek',pin:'xyz',title:'DeepSeek',active:false}]};
  const m=window.m={locale:'ru',aiId:'side',aiOpen:true,ready:true,desktopId:'room',privateMode:false,homeAccessEnabled:true,
   state:{tabs:[{id:'chat',url:'https://chat.deepseek.com/a/chat/s/hello'},{id:'normal',url:'https://example.org'},{id:'side',url:'https://chatgpt.com/c/abc'}]}};
  const N={platform:'darwin',onHomeAccess(fn){window.changed=fn;},onContextAction(fn){window.menu=fn;},
   async contextMenu(event){window.eventResult=event;},async homeAccess(action,args){
    window.last=args;
    if(args.op==='revoke')data.chats[0].active=false;
    return structuredClone(data);
   }};
  const show=async d=>{d.showModal();return true;};
  const switches=window.switches=createAISwitches({N,model:m,paneTabId:id=>id==='p2'?'normal':'chat',show,layout(){},status:console.error});
  window.start=()=>{data.chats[0].active=true;data.chats[0].mode='session';changed({orchestra:true});};
  createMouseContextMenu({N,model:m,show,status:console.error});
  switches.sync();
 });
 const toggle=page.locator('#stage button[role=switch]');
 await toggle.waitFor({timeout:2200});
 assert.equal(await toggle.count(),1);
 assert.equal(await page.locator('#ai-chat-pane button[role=switch]').count(),0);
 assert.equal(await toggle.getAttribute('aria-checked'),'false');
 assert.equal(await page.evaluate(()=>document.querySelector('.mouse-ai-strip').getBoundingClientRect().bottom<=document.querySelector('.page-slot').getBoundingClientRect().top),true);
 await toggle.click({timeout:2500});await page.waitForSelector('.orch-current',{timeout:2500});
 assert.equal(await page.evaluate(()=>last.op),'list');
 await page.keyboard.press('Escape');await page.waitForSelector('#mouse-orchestration',{state:'hidden'});
 await page.evaluate(()=>start());
 await page.waitForSelector('button[role=switch][aria-checked=true]',{timeout:2200});
 await toggle.click({timeout:2500});await page.waitForSelector('button[role=switch][aria-checked=false]',{timeout:2200});
 await page.evaluate(()=>{document.querySelector('.pane').dataset.pane='p0';switches.sync();changed({orchestra:true,open:'chat'});});
 await page.waitForSelector('.orch-current',{timeout:2500});await page.keyboard.press('Escape');
 await page.evaluate(()=>menu({action:'page-menu',serial:12,desk:'room',x:120,y:90,rows:[{aiSwitch:true,label:'Доступ коннектора ИИ',checked:true,enabled:true,command:3}]}));
 const item=page.locator('#mouse-page-menu .mouse-ai-menu-item');
 await item.waitFor({timeout:2200});
 assert.equal(await item.getAttribute('aria-checked'),'true');
 assert.equal(await item.locator('.mouse-ai-track').evaluate(e=>e.offsetWidth),30);
 await item.click();
 assert.deepEqual(await page.evaluate(()=>eventResult),{kind:'page-menu',command:3,serial:12});
 await page.evaluate(()=>{m.privateMode=true;switches.sync();});
 assert.equal(await toggle.count(),0);
 assert.deepEqual(errors,[]);
});

test('Google AI Mode in a regular pane clears the strip synchronously on a same-origin SPA exit',async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(3000);
 await page.route('**/*',route=>route.abort());
 await page.setContent('<!doctype html><main id="stage"><section class="pane"><div class="page-slot"></div></section></main>');
 for(const name of ['orchestration.js','ai-switches.js'])await page.addScriptTag({content:read(name)});
 await page.evaluate(()=>{
  const origin='https://www.google.com',url=origin+'/search?q=test',name='Google AI Mode';
  const tab={id:'g',url},m={ready:true,locale:'ru',homeAccessEnabled:true,state:{tabs:[tab]}};
  const data={enabled:true,windows:[],providers:[{origin,name}],chats:[]};
  const show=async d=>{d.showModal();return true;};
  window.calls=[];
  const N={platform:'darwin',onHomeAccess(){},async homeAccess(_,args){
   calls.push(args.op);
   if(args.op==='strip'&&window.delayed)return new Promise(resolve=>{window.release=()=>resolve(structuredClone(data));});
   return structuredClone(data);
  }};
  const strip=createAISwitches({N,model:m,paneTabId:()=>'g',layout(){},show,openPage:url=>window.opened=url,status:console.error});
  window.catalog=()=>strip.open();
  window.visit=(ai,active=false,delayed=false)=>{
   window.delayed=delayed;
   tab.url=ai?url+'&udm=50':url;
   data.chats=ai?[{id:'g',origin,name,title:'Режим ИИ',pin:active?'old':'new',room:1,active,mode:'read'}]:[];
   strip.sync();return !!document.querySelector('.mouse-ai-strip');
  };
  strip.sync();
 });
 await page.evaluate(()=>catalog());
 await page.locator('.orch-provider').filter({hasText:'Google AI Mode'}).getByRole('button',{name:'Открыть'}).click();
 assert.equal(await page.evaluate(()=>opened),'https://www.google.com/search?udm=50');
 await page.evaluate(()=>visit(true,true));
 await page.waitForSelector('.mouse-ai-share');
 assert.equal(await page.evaluate(()=>visit(false,false,true)),false);
 await page.waitForFunction(()=>!!window.release);
 assert.equal(await page.locator('.mouse-ai-strip').count(),0);
 await page.evaluate(()=>{release();visit(true);});
 await page.waitForSelector('.mouse-ai-track[aria-checked=false]');
 assert.equal(await page.locator('.mouse-ai-share').count(),0);
 assert.equal(await page.evaluate(()=>calls.some(op=>!['list','strip'].includes(op))),false);
 assert.deepEqual(errors,[]);
});
test('footer AI hides and restores the same chat and preview, keeping Home live only until revoke',async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage(),errors=[];
 page.setDefaultTimeout(3000);
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>route.abort());
 await page.setContent(`<!doctype html><div id="workspace">
  <div id="ai-panel"><button data-action="ai-fullscreen"></button>
   <div id="ai-chat-pane"><div id="ai-slot" style="height:150px"><div class="empty"></div></div></div>
   <div id="ai-preview-slot" style="height:120px"></div></div>
  <div id="ai-divider"></div><div id="library-dialog"></div><div id="flash-dialog"></div><div id="settings-dialog"></div>
  <footer id="statusbar"><button id="ai-toggle" data-action="ai">ИИ</button></footer></div>`);
 await page.addStyleTag({content:read('ai-switches.css')});
 for(const name of ['home-access.js','ai-switches.js'])await page.addScriptTag({content:read(name)});
 const source=read('browser.js');
 const section=(from,until)=>source.slice(source.indexOf(from),source.indexOf(until,source.indexOf(from)));
 await page.addScriptTag({content:`
  const $=s=>document.querySelector(s),noop=()=>{},tab=id=>m.state.tabs.find(t=>t.id===id);
  const m={locale:'ru',desktopId:'room',aiWidth:360,aiId:'chat',aiPreviewId:'preview',aiOpen:true,
   homeAccessEnabled:true,homeAPIAvailable:true,state:{tabs:[{lane:'side',id:'chat',url:'https://chatgpt.com/c/abc'},
   {lane:'side',id:'preview',previewOf:'chat',url:'https://example.org/'}]}};
  const hooks=[],calls=[],chat={id:'chat',native:true,side:true,active:true,origin:'https://chatgpt.com'};
  const N={platform:'darwin',onHomeAccess:fn=>hooks.push(fn),async homeAccess(name){
   calls.push(name);
   if(name==='orchestra')return {enabled:true,providers:[],chats:[chat]};
   return {phase:chat.active?'connected':'off',aiId:'chat',scope:'room',count:1};
  },async browser(cmd,{panels}){if(cmd==='layout')window.panels=panels.map(p=>p.id);}};
  const createMouseOrchestration=globalThis.createMouseOrchestration=()=>({close:noop});
  const aiPanel=createMouseHomeAccess({N,model:m,selected:()=>tab(m.aiId),layout:noop});
  const accessSwitches=createAISwitches({N,model:m,layout:noop});
  const aiDivider=$('#ai-divider'),libraryDivider=document.createElement('div'),settingsDivider=document.createElement('div');
  const roomTabsUI=null,desktopUI=null,zoomUI=null,toneUI=null,inputLanguageUI=null,notebookUI=null,addressTools=null;
  const aiFocusBusy=false,htmlFullscreen=false,progressUI=null,chromeControls=null,browsing={bounds:noop},feedback={bounds:noop};
  const L={clamp:n=>n},MouseWindowIcons={renderFullscreen:noop},MouseAppearance={},settingsOverlay={enabled:true,sync:noop};
  const overlays={blocksPages:()=>false},snapPaneLayout=noop,syncAIPreview=noop,save=noop,requestLayout=noop;
  ${section(' function applySide()', ' let frame=0,')}
  ${section(' async function layoutNow()', ' function restorePane()')}
  ${section(' async function toggleAIPanel()', " document.querySelectorAll('[data-action]').forEach(b=>b.onclick=")}
  $('#ai-toggle').onclick=async()=>{await action('ai');await layoutNow();};
  applySide();layoutNow();
 `});
 const footer=page.locator('#ai-toggle');
 assert.deepEqual(errors,[]);
 await page.waitForSelector('#home-access[data-phase=connected]');
 for(const folded of [true,false,true]){
  await footer.click();
  assert.equal(await footer.getAttribute('aria-pressed'),String(!folded));
  assert.equal(await page.locator('#ai-panel').isHidden(),folded);
  assert.equal(await page.locator('#ai-divider').evaluate(e=>e.hidden),folded);
  assert.equal(await footer.evaluate(e=>e.hasAttribute('data-home-live')),folded);
  assert.deepEqual(await page.evaluate(()=>panels),folded?[]:['chat','preview']);
  assert.equal(await page.locator('#home-access-switch').isChecked(),true);
 }
 await page.evaluate(()=>{chat.active=false;hooks.forEach(fn=>fn({phase:'off',aiId:'chat'}));});
 await page.waitForSelector('#ai-toggle:not([data-home-live])');
 await footer.click();
 assert.equal(await page.locator('#home-access-switch').isChecked(),false);
 assert.deepEqual(await page.evaluate(()=>calls.filter(name=>name!=='orchestra')),['state']);
 assert.deepEqual(errors,[]);
});

test('only a click in the authorised web chat strip shares windows, preserving Ask and access settings',async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(2500);
 await page.route('**/*',r=>r.abort());
 await page.setContent('<!doctype html><main id="stage"><section class="pane" style="width:520px"><div class="page-slot"></div></section></main>');
 await page.addStyleTag({content:read('ai-switches.css')});
 await page.addScriptTag({content:read('ai-switches.js')});
 await page.evaluate(()=>{
  const origin='https://chat.deepseek.com';
  const row={origin,name:'DeepSeek',id:'deep',pin:'test',active:false};
  const m=window.m={locale:'ru',homeAccessEnabled:true,state:{tabs:[{id:'deep',url:origin+'/a/chat/s/sample'}]}};
  window.createMouseOrchestration=()=>({open:id=>window.opened=id,close(){}});
  window.sent=[];
  const N={platform:'darwin',onHomeAccess(fn){window.notify=fn;},async homeAccess(name,args){
   if(args.op==='shareWindows'){
    sent.push(args);
    return new Promise(resolve=>{window.finish=resolve;});
   }
   return {enabled:true,providers:[],chats:[structuredClone(row)]};
  }};
  const strip=createAISwitches({N,model:m,paneTabId:()=>'deep',layout(){},status:message=>window.notice=message});
  window.change=values=>{Object.assign(row,values);notify({orchestra:true});};
  strip.sync();
 });
 await page.waitForSelector('.mouse-ai-track');
 const share=page.locator('.mouse-ai-share'),task=page.locator('.mouse-ai-task');
 assert.equal(await share.count(),0);
 await page.evaluate(()=>change({active:true}));
 await share.waitFor();
 assert.equal(await share.innerText(),'Показать окна');
 assert.match(await share.getAttribute('aria-label'),/Отправить в этот чат список разрешённых окон · DeepSeek · https:\/\/chat\.deepseek\.com/);
 assert.equal(await page.evaluate(()=>sent.length),0);
 await share.click();
 await page.waitForSelector('.mouse-ai-share:disabled');
 await share.evaluate(e=>e.click());
 assert.deepEqual(await page.evaluate(()=>sent),[{op:'shareWindows',id:'deep',pin:'test',locale:'ru'}]);
 await page.evaluate(()=>{change({busy:true});finish({});});
 await page.waitForSelector('.mouse-ai-share[data-share=ready]:disabled');
 await page.evaluate(()=>change({shared:true,busy:false}));
 await page.waitForSelector('[data-share=shared]');
 assert.match(await share.innerText(),/Обновить окна/);
 await page.evaluate(()=>{document.querySelector('.pane').style.width='202px';m.locale='en';change({});});
 assert.equal(await share.locator('svg').isVisible(),true);
 assert.equal(await task.locator('svg').isVisible(),true);
 assert.equal(await page.locator('.mouse-ai-strip').evaluate(e=>e.scrollWidth<=e.clientWidth),true);
 assert.match(await task.getAttribute('aria-label'),/Use Ask/);
 await task.click();assert.equal(await page.evaluate(()=>opened),'deep');
 await page.evaluate(()=>{window.opened='';change({shareFailed:true,shared:false});});
 await page.waitForSelector('[data-share=failed]');
 assert.match(await share.getAttribute('aria-label'),/Share windows/);
 await page.locator('.mouse-ai-label').click();
 assert.equal(await page.evaluate(()=>opened),'deep');
 await share.click();await page.evaluate(()=>finish({error:'Check access'}));
 await page.waitForFunction(()=>window.notice==='Check access');
 await page.evaluate(()=>change({native:true}));
 await share.waitFor({state:'detached'});
 await page.evaluate(()=>change({native:false,active:false}));
 await task.waitFor({state:'detached'});
 for(const [provider,origin] of [['Claude','https://claude.ai'],['Gemini','https://gemini.google.com'],['Алиса','https://alice.yandex.ru'],
   ['ChatGPT','https://chatgpt.com'],['<img src=x>','https://custom.test']]){
  await page.evaluate(({provider,origin})=>{
   m.state.tabs[0].url=origin+'/chat';
   change({origin,name:provider,active:true,native:false,shareFailed:false,pin:origin});
  },{provider,origin});
  await page.waitForFunction(site=>document.querySelector('.mouse-ai-share')?.title.includes(site),origin);
  assert.ok((await share.getAttribute('aria-label')).includes(provider));
  assert.equal(await page.locator('img').count(),0);
 }
 await page.evaluate(()=>{m.state.tabs[0].url='https://other.test/chat';change({});});
 await share.waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>sent.length),2);
 assert.deepEqual(errors,[]);
});

test('standard ChatGPT pairs only on explicit six-digit submission, independently of ordinary tasks',async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(3000);
 await page.route('**/*',r=>r.abort());
 await page.setContent('<!doctype html><main id="stage"><section class="pane" style="width:480px"><div class="page-slot"></div></section></main>');
 for(const css of ['orchestration.css','ai-switches.css'])await page.addStyleTag({content:read(css)});
 for(const js of ['orchestration.js','ai-switches.js'])await page.addScriptTag({content:read(js)});
 await page.evaluate(()=>{
  const chat={origin:'https://chatgpt.com',id:'regular',pin:'first',name:'ChatGPT',active:true,connector:'waiting',mode:'read',scope:'home'};
  const m={locale:'ru',homeAccessEnabled:true,state:{tabs:[{id:chat.id,url:chat.origin+'/c/abc'}]}};
  window.ops=[];
  const N={platform:'darwin',onHomeAccess(fn){window.notify=fn;},async homeAccess(name,args){
   if(!['list','strip'].includes(args.op))ops.push(args);
   if(args.op==='pair')chat.connector='connected';
   if(args.op==='reconnect')chat.connector='waiting';
   return {enabled:true,providers:[{origin:chat.origin,name:chat.name}],windows:[],chats:[structuredClone(chat)]};
  }};
  const create=window.createMouseOrchestration;
  window.createMouseOrchestration=opts=>window.ui=create(opts);
  const strip=createAISwitches({N,model:m,paneTabId:()=>chat.id,layout(){},show:d=>d.showModal()});
  window.change=async args=>{
   Object.assign(chat,args);m.state.tabs[0].url=chat.origin+'/c/abc';
   notify({orchestra:true});await ui.sync();
  };
  strip.sync();
 });
 const details=page.locator('.mouse-ai-label'),code=page.locator('[name=mouse-pair-code]');
 await details.waitFor();
 assert.equal(await details.innerText(),'@Mouse · нужен код');
 await details.click();
 await page.getByText('В этом чате запросите @Mouse дай код подключения').waitFor();
 await page.getByRole('button',{name:'Показать окна',exact:true}).waitFor();
 await page.locator('textarea').fill('draft');
 await page.evaluate(()=>change({connector:'busy'}));
 assert.equal(await code.count(),0);
 await page.evaluate(()=>change({connector:'confirm'}));
 assert.equal(await details.innerText(),'Код @Mouse');
 assert.equal(await page.locator('textarea').inputValue(),'draft');
 await code.fill('12345');await code.press('Enter');
 await code.fill('01234z');await code.press('Enter');
 assert.deepEqual(await page.evaluate(()=>ops),[]);
 await code.fill('000372');
 await page.evaluate(()=>change({title:'changed'}));
 assert.equal(await code.inputValue(),'000372');
 await code.press('Enter');
 await page.getByText('@Mouse подключён к этому чату').waitFor();
 assert.deepEqual(await page.evaluate(()=>ops),[{op:'pair',id:'regular',pin:'first',code:'000372',locale:'ru'}]);
 assert.equal(await code.count(),0);
 assert.equal(await details.innerText(),'@Mouse · подключён');
 await page.evaluate(()=>change({connector:'reading'}));
 assert.equal(await details.innerText(),'@Mouse · чтение');
 await page.evaluate(()=>change({connector:'error'}));
 await page.getByRole('button',{name:'Подключить @Mouse заново'}).click();
 assert.deepEqual(await page.evaluate(()=>ops[1]),{op:'reconnect',id:'regular',pin:'first',locale:'ru'});
 await page.evaluate(()=>change({connector:'confirm'}));await code.fill('123456');
 await page.evaluate(()=>change({pin:'second'}));assert.equal(await code.count(),0);
 for(const edit of [{native:true},{native:false,active:false},{active:true,origin:'https://chatgpt.com.example.org'},{origin:'https://chatgpt.com',connector:''}]){
  await page.evaluate(async edit=>{await change(edit);await ui.open('regular');},edit);
  assert.equal(await code.count(),0);
 }
 assert.equal(await page.evaluate(()=>ops.length),2);
 assert.deepEqual(errors,[]);
});
