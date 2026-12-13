'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const fixture=async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:760,height:740}});
 page.setDefaultTimeout(2500);
 const errors=[];page.on('pageerror',error=>errors.push(error.message));t.after(()=>assert.deepEqual(errors,[]));
 await page.route('**/*',route=>route.abort());
 await page.setContent('<!DOCTYPE html><html lang="ru"><body></body></html>');
 for(const file of ['browser.css','orchestration.css'])await page.addStyleTag({content:fs.readFileSync(require.resolve('./mouse/'+file),'utf8')});
 await page.addScriptTag({content:fs.readFileSync(require.resolve('./mouse/orchestration.js'),'utf8')});
 await page.evaluate(()=>{
  const p={origin:'https://chat.deepseek.com',name:'DeepSeek',blocked:false};
  window.data={enabled:true,providers:[p,{name:'Other',origin:'https://example.org',custom:true}],
   chats:[{...p,id:'a',pin:'first',title:'<img src=x onerror=alert(1)>',room:3,active:false},
          {...p,id:'b',pin:'second',title:'Other chat',room:2,active:false}],
   windows:[{id:'a',room:3,site:'chat.deepseek.com',title:'My chat'},{id:'s',room:1,site:'example.test',title:'Page'}]};
  window.calls=[];
  window.model={locale:'ru',desktopId:'desk1'};
  window.N={homeAccess:async(action,args)=>{
   if(action!=='orchestra')throw Error();
   const {op,id,origin}=args,target=data.chats.find(c=>c.id===id);
   if(op!=='list')calls.push(args);
   if(op==='grant')Object.assign(target,args,{active:true,expiresAt:Date.now()+300000});
   if(op==='revoke')target.active=false;
   if(op==='task')target.busy=true;
   if(op==='block'){
    data.providers.find(p=>p.origin===origin).blocked=args.blocked;
    data.chats.filter(c=>c.origin===origin).forEach(c=>c.active=false);
   }
   if(op==='stopAll')data.chats.forEach(c=>c.active=false);
   if(op==='add')data.providers.push({name:args.name,origin:args.url,custom:true});
   if(op==='remove')data.providers=data.providers.filter(p=>p.origin!==origin);
   return structuredClone(data);
  }};
  window.ui=createMouseOrchestration({N,model,show:d=>d.showModal(),openPage:url=>window.opened=url});
 });
 return page;
};
const chromiumTest=(name,fn)=>test(name,{skip:!process.env.PLAYWRIGHT_EXECUTABLE},fn);
chromiumTest('per-chat scope, session consent, task, pin change and emergency stop',async t=>{
 const page=await fixture(t);
 await page.evaluate(()=>ui.open('a'));
 const grant=page.getByRole('button',{name:'Дать доступ'}),sw=page.getByRole('switch').first();
 assert.equal(await grant.isEnabled(),false);
 assert.equal(await page.locator('img').count(),0);
 assert.equal(await page.locator('[name=source]').count(),1);
 await page.locator('[name=source]').check();
 await page.locator('[data-choice=session]').click();
 assert.equal(await grant.isEnabled(),false);
 await page.locator('[name=automatic]').check();
 await page.evaluate(async()=>{data.windows[1].title='Streaming music';await ui.sync();});
 assert.equal(await page.locator('.orch-sources .orch-crop').textContent(),'Streaming music');
 await grant.click();
 assert.equal(await sw.isChecked(),true);
 assert.deepEqual(await page.evaluate(()=>calls[0]),{op:'grant',share:true,locale:'ru',id:'a',pin:'first',mode:'session',scope:'selected',ids:['s'],minutes:5});
 await page.evaluate(()=>{ui.close();return ui.open('a');});
 assert.equal(await page.evaluate(()=>document.activeElement.tagName),'TEXTAREA');
 await page.locator('textarea').fill('draft');
 await page.evaluate(async()=>{data.chats[1].title='Changed';await ui.sync();});
 assert.equal(await page.locator('textarea').inputValue(),'draft');
 await page.getByRole('button',{name:'Отправить'}).click();
 assert.deepEqual(await page.evaluate(()=>calls[1]),{op:'task',locale:'ru',id:'a',pin:'first',text:'draft'});
 await page.getByText('Остановить и отключить').click();
 assert.equal(await sw.isChecked(),false);
 await sw.click();
 assert.equal(await sw.isChecked(),false);
 await page.evaluate(async()=>{data.chats[0].pin='new';await ui.sync();});
 assert.equal(await page.locator('[name=source]').count(),0);
 assert.equal(await page.evaluate(()=>calls.length),3);
});
chromiumTest('custom AI origin, provider block, all-off, native row and private mode',async t=>{
 const page=await fixture(t);
 await page.evaluate(async()=>{model.locale='en';data.chats[0].native=true;data.chats[0].active=true;await ui.open('a');});
 assert.equal(await page.locator('textarea').count(),0);
 await page.getByText('Disconnect all').click();
 assert.equal(await page.evaluate(()=>calls[0].op),'stopAll');
 await page.getByText('+ Add AI').click();
 const url=page.locator('[name=url]'),add=page.getByRole('button',{name:'Add',exact:true});
 await url.fill('https://x:token@example.org/');
 await add.click();assert.equal(await page.evaluate(()=>calls.length),1);
 await url.fill('https://new.example.org/chat/123?private=1#abc');
 await page.locator('[name=name]').fill('<img src=x>');
 await add.click();
 assert.deepEqual(await page.evaluate(()=>calls[1]),{op:'add',locale:'en',url:'https://new.example.org',name:'<img src=x>'});
 assert.equal(await page.locator('img').count(),0);
 await page.getByRole('button',{name:'Block',exact:true}).first().click();
 assert.equal(await page.getByRole('switch').count(),0);
 await page.getByRole('button',{name:'Unblock',exact:true}).click();
 assert.equal(await page.getByRole('switch').count(),2);
 await page.getByRole('button',{name:'Remove <img src=x>'}).click();
 assert.equal(await page.evaluate(()=>calls.at(-1).op),'remove');
 await page.evaluate(async()=>{model.privateMode=true;await ui.sync();await ui.open();});
 assert.equal(await page.evaluate(()=>ui.isOpen()),false);
});
chromiumTest('desktop and narrow controls stay within trusted UI',async t=>{
 const page=await fixture(t);
 await page.evaluate(()=>ui.open('a'));
 await page.locator('[data-choice=session]').click();
 for(const width of [360,720]){
  await page.setViewportSize({width,height:640});
  assert.ok((await page.locator('.orch-toolbar .orch-note').boundingBox()).height<25);
  assert.deepEqual(await page.evaluate(()=>Array.from(document.querySelectorAll('#mouse-orchestration,.orch-body,.orch-form')).filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className)),[]);
 }
});

chromiumTest('many providers can be filtered while global stop stays available',async t=>{
 const page=await fixture(t);
 await page.evaluate(()=>{
  for(let i=0;i<20;i++)data.providers.push({origin:'https://ai'+i+'.example.org',name:'Chat '+i});
  data.chats[0].active=true;
  return ui.open();
 });
 await page.locator('[name=filter]').fill('ai17.example');
 assert.equal(await page.locator('.orch-provider:visible').count(),1);
 await page.getByText('Отключить всех').click();
 assert.equal(await page.evaluate(()=>data.chats[0].active),false);
});

chromiumTest('86 bundled logos are offline, origin-specific, visible even in a narrow dark panel',async t=>{
 const page=await fixture(t);
 const map=[["https://chatgpt.com","openai"],["https://chat.deepseek.com","deepseek"],["https://claude.ai","claude"],["https://gemini.google.com","gemini"],["https://alice.yandex.ru","alice"],["https://alisa.yandex.ru","alice"],["https://chat.qwen.ai","qwen"],["https://chat.qwenlm.ai","qwen"],["https://copilot.microsoft.com","copilot"],["https://chat.mistral.ai","mistral"],["https://grok.com","grok"],["https://www.perplexity.ai","perplexity"],["https://perplexity.ai","perplexity"],["https://kimi.com","kimi"],["https://www.kimi.com","kimi"],["https://poe.com","poe"]];
 await page.evaluate(async rows=>{
  data.providers=rows.map(([origin,name])=>({name,origin}));
  data.providers.push({name:'ChatGPT',origin:'https://chatgpt.com.example.org',custom:true});
  data.chats=[];document.documentElement.dataset.theme='dark';await ui.open();
 },map);
 await page.setViewportSize({width:390,height:790});
 const icons=await page.locator('.orch-mark').evaluateAll(list=>Promise.all(list.map(async el=>{
  const src=getComputedStyle(el).backgroundImage.slice(5,-2);
  const im=new Image();im.src=src;await im.decode();
  return [el.dataset.brand,im.naturalWidth,el.textContent,el.offsetWidth>0,src.startsWith('data:image/png')];
 })));
 assert.deepEqual(icons,[...map.map(x=>x[1]),'web'].map(n=>[n,64,'',true,true]));
});
chromiumTest('grant without sending is distinct from the explicit handoff button',async t=>{
 const page=await fixture(t);
 await page.evaluate(()=>ui.open('a'));
 const only=page.getByRole('button',{name:'Только разрешить'});
 assert.equal(await only.isEnabled(),false);
 await page.locator('[name=source]').check();
 await only.click();
 assert.deepEqual(await page.evaluate(()=>calls),[{op:'grant',locale:'ru',id:'a',pin:'first',mode:'read',scope:'selected',ids:['s'],minutes:5}]);
});
