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
