'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const createDOM=require('./testfixtures/mouse-account-dom.cjs');
const source=fs.readFileSync(require.resolve('./mouse/home-access.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const initial='https://chatgpt.com/g/g-foo/c/123e4567-e89b-12d3-a456-426614174000';

function fixture({platform='darwin',privateMode=false,url=initial,onCall,configured,api,sideWeb,version}={}){
 const document=createDOM();
 document.body.innerHTML='<section id="ai-chat-pane"><div id="ai-slot"><div class="empty"></div></div></section>';
 const slot=document.querySelector('#ai-slot');
 slot.before=panel=>{slot.parentElement.append(panel,slot);};
 const model={aiOpen:true,aiId:url?'chat':'',privateMode,locale:'ru',desktopId:'desk-1',state:{desktops:{items:[{id:'desk-1',name:'Моя комната'}]}}};
 model.homeConnectorConfigured=configured;model.homeAPIAvailable=api;model.homeSideWebAvailable=sideWeb;
 const tab={id:'chat',lane:'side',url};
 const windows=[{id:'alpha',roomId:'desk-1',room:'Моя комната',title:'<img src="https://example.invalid/">',site:'example.org'},{id:'beta',roomId:'desk-2',room:'Работа',title:'Article',site:'research.example.org'}];
 const calls=[],hooks={};
 const N={platform,version,onHomeAccess:cb=>hooks.changed=cb,homeAccess:async(action,args)=>{
  calls.push({action,args:structuredClone(args)});
  if(onCall){const result=await onCall(action,args);if(result!==undefined)return result;}
  if(action==='state')return{phase:'off',windows};
  if(action==='enable')return{phase:'waiting',...args};
  if(action==='confirm')return{phase:'connected',aiId:args.aiId,count:1,scope:'selected'};
  return{phase:'off'};
 }};
 const env={document,URL,MouseLocale:{onChange:cb=>hooks.locale=cb}};
 vm.runInNewContext(source,env);
 const ui=env.createMouseHomeAccess({N,model,selected:()=>model.aiId?tab:null,layout(){}});
 ui?.sync();
 const $=id=>document.querySelector('#home-access-'+id);
 const choose=option=>{const radio=document.querySelector('input[type=radio][value='+option+']');radio.checked=true;radio.dispatch('change');};
 const toggle=()=>{assert.equal($('switch').disabled,false);$('switch').checked=!$('switch').checked;$('switch').dispatch('change');};
 return {document,ui,tab,model,calls,hooks,$,choose,toggle};
}

test('only a conversation in the Mac side panel can request access, even if an unsupported host mimics the chat URL',async()=>{
 for(const options of [{platform:'win32'},{privateMode:true},{url:'https://chatgpt.com.untrusted.invalid/c/some-id'},{url:'https://chatgpt.com@other.invalid/c/id'}]){
  const f=fixture(options);
  assert.equal(f.$('switch'),null);assert.deepEqual(f.calls.filter(c=>c.action!=='hub-state'),[]);
 }
 const f=fixture({url:''});
 assert.equal(f.$('switch').disabled,true);assert.equal(f.$('switch').checked,false);assert.equal(f.$('options').hidden,false);
 assert.equal(f.document.querySelector('input[value=room]').checked,true);
 assert.equal(f.$('setup').hidden,true);f.$('setup').dispatch('click');await flush();assert.deepEqual(f.calls.filter(c=>c.action!=='hub-state'),[]);
 f.model.aiId='chat';f.tab.url='https://chatgpt.com/';f.ui.sync();
 assert.equal(f.$('switch').disabled,true);assert.match(f.$('note').textContent,/первое сообщение/);
 f.tab.url=initial;f.ui.sync();await flush();assert.equal(f.$('switch').disabled,false);
 assert.equal(f.$('switch').checked,false);assert.equal(f.$('options').hidden,true);
 assert.ok(f.calls.every(c=>c.action==='state'||c.action==='setup'));
});

test('explicit window selection, pairing, read indicator, language and revoke use only the shell controls',async()=>{
 const f=fixture();await flush();f.$('toggle').dispatch('click');await flush();f.choose('selected');await flush();
 assert.equal(f.$('switch').disabled,true);
 const picker=f.$('windows');
 assert.equal(picker.querySelector('img'),null);assert.match(picker.textContent,/<img/);
 const first=picker.querySelector('input');first.checked=true;first.dispatch('change');f.toggle();await flush();
 assert.deepEqual(f.calls.at(-1),{action:'enable',args:{aiId:'chat',scope:'selected',locale:'ru',control:false,ids:['alpha']}});
 assert.match(f.$('note').textContent,/@Mouse/);
 f.hooks.changed({phase:'confirm',aiId:'chat'});
 assert.equal(f.$('pair').hidden,false);assert.equal(f.$('confirm').disabled,true);
 f.$('code').value='429';f.$('code').dispatch('input');f.$('confirm').dispatch('click');assert.equal(f.calls.at(-1).action,'enable');
 f.$('code').value='000429';f.$('code').dispatch('input');f.$('confirm').dispatch('click');await flush();
 assert.deepEqual(f.calls.at(-1),{action:'confirm',args:{aiId:'chat',code:'000429'}});
 assert.equal(f.$('code').value,'');assert.equal(f.$('options').hidden,true);assert.match(f.$('label').textContent,/Подключено/);
 f.hooks.changed({phase:'reading',aiId:'chat',count:1});assert.match(f.$('label').textContent,/Читает/);
 f.model.locale='en';f.hooks.locale();assert.match(f.$('label').textContent,/Reading/);
 f.hooks.changed({phase:'off',aiId:'other'});assert.equal(f.$('switch').checked,true);
 f.toggle();await flush();assert.equal(f.calls.at(-1).action,'disable');assert.equal(f.$('switch').checked,false);
});

test('94 the existing control choice grants Mouse functions on new pairing without additional visible controls',async()=>{
 const f=fixture({version:'6.0.94',configured:true}),$=f.$;await flush();
 $('toggle').dispatch('click');await flush();
 for(const name of ['shell','shell-choice','context-add','context-code','context-confirm'])assert.equal($(name),null);
 assert.equal($('control').checked,false);assert.equal($('control-label').textContent,'Управление Mouse');
 $('control').checked=true;$('control').dispatch('change');
 assert.match($('control-note').textContent,/панели, настройки оформления и языка, блокнот и скриншотер/);
 f.toggle();await flush();
 const enable=f.calls.find(call=>call.action==='enable');assert.equal(enable.args.shell,true);assert.equal(enable.args.control,true);
 f.hooks.changed({phase:'connected',aiId:'chat',scope:'room',control:true,shell:true,mode:'each',minutes:5,count:1,total:1,contextCount:1,contextLimit:4});
 assert.equal($('options').hidden,false);assert.equal($('permissions').hidden,false);assert.equal($('rights').hidden,false);
 assert.match($('permissions-rows').textContent,/Управление Mouse/);
 assert.doesNotMatch($('permissions-rows').textContent,/Функции Mouse/);
 assert.equal($('control-choice').hidden,true);assert.equal($('control').disabled,true);
});

test('94 editing rights leaves the active grant visible, retains a draft across reads and applies only through explicit review',async()=>{
 let native={phase:'off'};
 const rows=[{id:'alpha',roomId:'desk-1',room:'Моя комната',title:'One',site:'example.org'},
  {id:'beta',roomId:'desk-2',room:'Работа',title:'Two',site:'research.example.org'}];
 const f=fixture({version:'6.0.94',configured:true,onCall:async(action,args)=>{
  if(action==='state'&&native.phase!=='off')return {...native,windows:rows};
  if(action==='change-permissions'){native={...native,...args,permissionsChanged:true,count:1,total:1};return native;}
 }}),$=f.$;await flush();
 native={phase:'connected',aiId:'chat',scope:'home',ids:[],control:true,shell:false,mode:'session',minutes:5,
  expiresAt:Date.now()+300000,count:2,total:2,contextCount:2,contextLimit:4};f.hooks.changed(native);
 const prior=f.calls.length;$('rights').dispatch('click');await flush();
 assert.equal($('scopes').hidden,false);assert.equal($('control').disabled,false);assert.equal($('switch').checked,true);
 assert.ok(f.calls.slice(prior).every(call=>['state','hub-state'].includes(call.action)));
 f.choose('selected');await flush();
 const check=$('windows').querySelector('input');check.checked=true;check.dispatch('change');
 f.hooks.changed({...native,phase:'reading'});assert.equal($('permission-apply').disabled,true);
 f.hooks.changed({...native,phase:'connected'});
 assert.equal($('control').checked,true);assert.equal(f.document.querySelector('input[value=selected]').checked,true);
 assert.match($('permissions-rows').textContent,/Весь Дом/);assert.match($('permissions-rows').textContent,/Управление разрешёнными окнами/);
 assert.doesNotMatch($('permissions-rows').textContent,/Управление Mouse/);
 assert.equal(native.shell,false);assert.equal(f.calls.some(call=>call.action==='change-permissions'),false);
 assert.equal($('permission-apply').disabled,false);$('permission-apply').dispatch('click');await flush();
 const update=f.calls.find(call=>call.action==='change-permissions');assert.equal(update.args.scope,'selected');
 assert.deepEqual(update.args.ids,['alpha']);assert.equal(update.args.shell,true);assert.equal(update.args.mode,'session');
 assert.equal($('permission-actions').hidden,true);assert.equal($('scopes').hidden,true);assert.equal($('rights').hidden,false);
 assert.ok(f.calls.every(call=>!['disable','enable','confirm'].includes(call.action)));
});

test('94 canceling a permissions draft restores current values without revoking or changing access',async()=>{
 const native={phase:'connected',aiId:'chat',scope:'room',control:true,shell:false,mode:'each',minutes:5,count:1,total:1};
 const f=fixture({version:'6.0.94',configured:true,onCall:action=>action==='state'?native:undefined}),$=f.$;await flush();
 $('rights').dispatch('click');await flush();f.choose('home');$('control').checked=false;$('control').dispatch('change');
 $('permission-cancel').dispatch('click');await flush();
 assert.equal($('control').checked,true);assert.equal(f.document.querySelector('input[value=room]').checked,true);
 assert.equal(native.shell,false);assert.match($('permissions-rows').textContent,/Управление разрешёнными окнами/);
 assert.doesNotMatch($('control-note').textContent,/Управление Mouse также включает/);
 assert.equal($('switch').checked,true);assert.equal($('permission-actions').hidden,true);
 assert.ok(f.calls.every(call=>['state','hub-state'].includes(call.action)));
});

test('94 an additional context uses the existing code and confirmation without toggling or widening the primary grant',async()=>{
 let native={phase:'connected',aiId:'chat',scope:'selected',ids:['alpha'],control:true,shell:false,mode:'session',unlimited:true,
  count:1,total:1,contextCount:1,contextLimit:4,contextPairPhase:''};
 const f=fixture({version:'6.0.94',configured:true,onCall:(action,args)=>{
  if(action==='state')return native;
  if(action==='confirm'){assert.equal(args.code,'012345');native={...native,contextPairPhase:'',contextCount:2};return native;}
 }}),$=f.$;await flush();
 assert.equal($('pair').hidden,true);assert.equal($('context-add'),null);
 native={...native,contextPairPhase:'confirm'};f.hooks.changed(native);
 assert.equal($('pair').hidden,false);assert.equal($('confirm').disabled,true);assert.equal($('switch').checked,true);
 assert.match($('help').textContent,/те же окна, права и срок; текущее продолжает работать/);
 $('code').value='01x2345';$('code').dispatch('input');assert.equal($('code').value,'012345');
 f.hooks.changed({...native,phase:'reading'});assert.equal($('confirm').disabled,true);
 f.hooks.changed(native);assert.equal($('confirm').disabled,false);
 $('confirm').dispatch('click');await flush();
 assert.equal($('code').value,'');assert.equal($('pair').hidden,true);assert.equal($('switch').checked,true);
 assert.equal(native.contextCount,2);assert.equal(native.shell,false);
 assert.deepEqual(f.calls.filter(call=>!['state','hub-state'].includes(call.action)),[{action:'confirm',args:{aiId:'chat',code:'012345'}}]);
});

test('94 Chromium keeps the reused pairing input focused across reads and clears it when the pending request ends',
 {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>host.close());
 for(const width of [228,460]){
  const page=await host.newPage({viewport:{width,height:620}});page.setDefaultTimeout(3500);
  await page.route('**/*',route=>route.abort());
  await page.setContent(`<!doctype html>
   <style>*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;font:12px sans-serif;--text:#123;--bg:white;--line:#ddd;--accent:blue;--muted:#456}
   #ai-chat-pane{display:flex;flex-direction:column;height:620px}button{font:inherit}</style>
   <section id="ai-chat-pane"><div id="ai-slot"><div class="empty"></div></div></section>`);
  await page.addStyleTag({content:fs.readFileSync(require.resolve('./mouse/home-access.css'),'utf8')});
  await page.addScriptTag({content:source});
  await page.evaluate(url=>{
   const tab={id:'chat',lane:'side',url},model={aiOpen:true,aiId:'chat',homeConnectorConfigured:true,
    locale:'ru',desktopId:'desk-1',state:{desktops:{items:[{id:'desk-1',name:'Моя комната'}]}}};
   let native={phase:'connected',aiId:'chat',scope:'room',control:true,shell:true,mode:'session',minutes:60,
    expiresAt:Date.now()+3600000,count:1,total:1,contextCount:1,contextLimit:4,contextPairPhase:'',telegramWindows:[]};
   globalThis.contextOperations=[];
   const N={platform:'darwin',version:'6.0.94',onHomeAccess:cb=>{globalThis.contextState=changes=>{
    native={...native,...changes};cb(native);
   };},homeAccess:async(action,args)=>{
    if(action==='hub-state')return{activity:[]};
    if(action==='state')return native;
    contextOperations.push({action,args});
    if(action==='confirm'&&args.code==='012345')native={...native,contextPairPhase:'',contextCount:2};
    else throw Error('Unexpected context fixture operation');
    return native;
   }};
   createMouseHomeAccess({N,model,selected:()=>tab,layout(){}}).sync();
  },initial);
  const node=id=>page.locator('#home-access-'+id),code=node('code');
  const enter=async text=>{
   await code.scrollIntoViewIfNeeded();const box=await code.boundingBox();assert.ok(box);
   await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
   assert.equal(await code.evaluate(el=>document.activeElement===el),true);
   await page.keyboard.insertText(text);
  };
  assert.equal(await node('context-add').count(),0);assert.equal(await node('shell').count(),0);
  await page.evaluate(()=>contextState({contextPairPhase:'confirm'}));
  await enter('012');
  for(const phase of ['reading','connected','reading','connected']){
   await page.evaluate(phase=>contextState({phase}),phase);
   assert.equal(await code.evaluate(el=>document.activeElement===el),true);
   assert.equal(await code.inputValue(),'012');
   assert.equal(await node('confirm').isDisabled(),true);
   assert.equal(await node('switch').isChecked(),true);
  }
  await page.keyboard.insertText('345');
  assert.equal(await code.inputValue(),'012345');
  assert.equal(await node('confirm').isDisabled(),false);
  await page.evaluate(()=>{contextState({phase:'reading'});contextState({phase:'connected'});});
  assert.equal(await code.evaluate(el=>document.activeElement===el),true);
  assert.equal(await code.inputValue(),'012345');
  assert.equal(await node('confirm').isDisabled(),false);
  await page.evaluate(()=>contextState({contextPairPhase:''}));
  await code.waitFor({state:'hidden'});assert.equal(await code.inputValue(),'');
  assert.equal(await node('switch').isChecked(),true);
  await page.evaluate(()=>contextState({contextPairPhase:'confirm'}));
  assert.equal(await code.inputValue(),'');
  await enter('012345');await node('confirm').click();
  await code.waitFor({state:'hidden'});assert.equal(await code.inputValue(),'');
  assert.equal(await node('switch').isChecked(),true);
  assert.deepEqual(await page.evaluate(()=>contextOperations.map(op=>op.action)),
   ['confirm']);
  await page.close();
 }
});

test('hiding native views for an overlay does not revoke. Switching chats, changing rooms or closing AI revokes a pending grant',async()=>{
 for(const change of [f=>{f.tab.url='https://chatgpt.com/c/another';},f=>{f.model.aiOpen=false;},f=>{f.model.desktopId='desk-3';},f=>{f.tab.url='https://claude.ai/';}]){
  let complete;
  const f=fixture({onCall:async(action)=>{if(action==='enable')return new Promise(resolve=>{complete=resolve;});}});
  await flush();f.toggle();f.model.settingsOpen=true;f.ui.sync();assert.equal(f.calls.at(-1).action,'enable');
  change(f);f.ui.sync();assert.deepEqual(f.calls.filter(c=>c.action==='disable'),[{action:'disable',args:{aiId:'chat'}}]);
  complete({phase:'connected',aiId:'chat',count:3});await flush();
  assert.notEqual(f.$('label').textContent,'Подключено · Моя комната');
  assert.equal(f.$('switch').checked,false);
 }
});

test('an ungranted picker selection follows the launcher into its first chat but never into a second chat',async()=>{
 const f=fixture({url:''});
 f.choose('selected');await flush();
 const item=f.$('windows').querySelector('input');item.checked=true;item.dispatch('change');
 assert.equal(f.$('switch').disabled,true);
 f.model.aiId='chat';f.tab.url='https://chatgpt.com/';f.ui.sync();await flush();
 f.tab.url=initial;f.ui.sync();await flush();
 assert.equal(f.$('windows').closest('.empty'),null);
 assert.equal(f.$('windows').querySelector('input').checked,true);
 assert.equal(f.$('switch').checked,false);assert.equal(f.$('switch').disabled,false);
 assert.equal(f.$('options').hidden,false);
 f.tab.url='https://chatgpt.com/c/other';f.ui.sync();await flush();
 assert.equal(f.$('windows').querySelector('input').checked,false);
 assert.equal(f.document.querySelector('input[value=room]').checked,true);
 assert.equal(f.$('switch').checked,false);
 assert.ok(f.calls.every(call=>['state','hub-state'].includes(call.action)));
});

test('an outstanding connection can be cancelled and its late response cannot re-enable the switch',async()=>{
 let complete;
 const f=fixture({onCall:async action=>{if(action==='enable')return new Promise(resolve=>{complete=resolve;});}});
 await flush();f.toggle();f.toggle();await flush();
 assert.equal(f.calls.at(-1).action,'disable');
 complete({phase:'waiting',aiId:'chat'});await flush();
 assert.equal(f.$('switch').checked,false);
 assert.equal(f.$('toggle').closest('#home-access').dataset.phase,'off');
});

test('collapsing the flat picker names the scope without granting access',async()=>{
 const f=fixture();await flush();
 const click=async()=>{f.$('toggle').dispatch('click');await flush();};
 await click();f.choose('home');await click();
 assert.equal(f.$('options').hidden,true);
 assert.equal(f.$('label').textContent,'Показать ИИ весь Дом');
 assert.equal(f.$('switch').checked,false);
 await click();f.choose('selected');await flush();
 const item=f.$('windows').querySelector('input');
 item.checked=true;item.dispatch('change');await click();
 assert.equal(f.$('label').textContent,'Показать ИИ 1 окно');
 f.model.locale='en';f.hooks.locale();
 assert.equal(f.$('label').textContent,'Share 1 window');
 assert.ok(f.calls.every(call=>['state','hub-state'].includes(call.action)));
});

test('the two pairing steps show the exact prompt, code instructions and live scope before confirmation',async()=>{
 for(const [scope,expected] of [['home',/новых окнах всего Дома/],['room',/новых окнах этой комнаты/],['selected',/только в выбранных окнах/]]){
  const f=fixture();await flush();
  f.$('toggle').dispatch('click');await flush();
  f.choose(scope);await flush();
  if(scope==='selected'){
   const item=f.$('windows').querySelector('input');
   item.checked=true;item.dispatch('change');
  }
  const disclosure=f.$('disclosure');
  assert.equal(disclosure.hidden,false);
  assert.match(disclosure.textContent,expected);
  if(scope==='selected')assert.doesNotMatch(disclosure.textContent,/новых окнах/);
  f.$('options').scrollTop=360;
  f.toggle();await flush();
  assert.equal(f.$('options').scrollTop,0);
  assert.match(f.$('label').textContent,/Шаг 1/);
  assert.equal(f.$('command').textContent,'@Mouse дай код подключения');
  assert.equal(f.$('pair').hidden,true);
  const pending={phase:'confirm',aiId:'chat',scope,count:1,total:1};
  f.hooks.changed(pending);
  assert.match(f.$('label').textContent,/Шаг 2/);
  assert.equal(f.$('command').hidden,true);
  assert.match(f.$('note').textContent,/6 цифр/);
  assert.equal(f.$('count').hidden,true);
  for(const expectedText of [expected,/ИИ-чатов/,/перехода/,/Приватные окна/,/защищённые страницы/,/блокировки Mac/,/1 из 1/]){
   assert.match(disclosure.textContent,expectedText);
  }
  f.$('code').value='012';f.$('code').dispatch('input');
  f.$('toggle').dispatch('click');
  f.hooks.changed({...pending,count:0});
  assert.equal(f.$('options').hidden,true);
  assert.equal(f.$('code').value,'012');
  assert.equal(f.calls.some(c=>c.action==='confirm'),false);
 }
});

test('actions require a distinct opt-in per connection, with a new prompt for each action',async()=>{
 const f=fixture();await flush();f.$('toggle').dispatch('click');await flush();
 assert.equal(f.$('control').checked,false);
 f.$('control').checked=true;f.$('control').dispatch('change');
 assert.match(f.$('control-note').textContent,/каждым действием/);
 f.toggle();await flush();assert.equal(f.calls.at(-1).args.control,true);
 assert.equal(f.$('control').disabled,true);
 f.hooks.changed({phase:'confirm',aiId:'chat',control:true});
 assert.match(f.$('note').textContent,/5 минут/);
 f.hooks.changed({phase:'connected',aiId:'chat',control:true});
 f.toggle();await flush();
 assert.equal(f.$('control').checked,false);
 f.toggle();await flush();assert.equal(f.calls.at(-1).args.control,false);
});

test('live availability includes zero, refreshes without granting new scope, and clears on revoke',async()=>{
 const f=fixture();await flush();
 assert.equal(f.$('count').hidden,true);
 const active={phase:'connected',aiId:'chat',scope:'room',room:'Комната 3',total:11,count:5};
 f.hooks.changed(active);
 assert.equal(f.$('count').hidden,false);
 assert.equal(f.$('count').textContent,'5 из 11');
 assert.match(f.$('toggle').getAttribute('aria-label'),/Комната 3.*5 из 11/);
 assert.match(f.$('label').textContent,/Комната 3/);assert.match(f.$('count').title,/5 из 11/);
 f.hooks.changed({...active,phase:'reading',count:11});
 assert.equal(f.$('count').textContent,'11 из 11');
 f.hooks.changed({...active,count:0});
 assert.equal(f.$('count').textContent,'0 из 11');
 f.hooks.changed({...active,scope:'selected',ids:['alpha'],count:0,total:1});
 assert.equal(f.$('count').textContent,'0 из 1');
 assert.match(f.$('label').textContent,/Выбранные окна/);
 f.model.locale='en';f.hooks.locale();
 assert.equal(f.$('count').textContent,'0 of 1');
 assert.match(f.$('disclosure').textContent,/only in selected windows/);
 f.hooks.changed({...active,scope:'home',count:0,total:0});
 assert.equal(f.$('count').textContent,'0 of 0');
 assert.match(f.$('disclosure').textContent,/new windows across your Home/);
 f.hooks.changed({phase:'off',aiId:'chat'});
 assert.equal(f.$('count').hidden,true);
 assert.equal(f.$('count').textContent,'');
 assert.ok(f.calls.every(call=>['state','hub-state'].includes(call.action)));
});

test('same live receiver preserves a pending code and a connected room across Mac room changes',async()=>{
 const f=fixture({version:'6.0.70',api:true});await flush();
 f.model.state.followPanel=true;
 f.toggle();await flush();
 const grant={aiId:'chat',scope:'room',roomId:'desk-1',room:'Моя комната',count:2,total:2};
 f.hooks.changed({...grant,phase:'confirm'});f.$('code').value='012';f.$('code').dispatch('input');
 f.model.desktopId='desk-2';f.ui.sync();await flush();
 assert.equal(f.$('code').value,'012');
 f.hooks.changed({...grant,phase:'connected'});
 f.model.desktopId='desk-3';f.ui.sync();await flush();
 assert.equal(f.$('switch').checked,true);assert.match(f.$('target').textContent,/Моя комната/);
 assert.equal(f.calls.some(c=>c.action==='disable'),false);
 f.tab.url='https://chatgpt.com/c/replacement';f.ui.sync();await flush();
 assert.equal(f.$('switch').checked,false);
 assert.equal(f.calls.filter(c=>c.action==='disable').length,1);
});

test('72 keeps access in one disclosure, no auto-grant, clear stop and time controls',async()=>{
 const f=fixture({version:'6.0.72',api:true});await flush();
 const $=f.$;
 assert.equal($('quick').hidden,true);assert.equal($('control').checked,false);
 $('toggle').dispatch('click');await flush();assert.equal($('control-choice').hidden,false);
 assert.match($('control-label').textContent,/Разрешить управление комнатами и окнами/);
 $('control').checked=true;$('control').dispatch('change');
 $('minutes').value='0';$('minutes').dispatch('input');assert.equal($('switch').disabled,true);
 $('minutes').value='1';$('timed').checked=true;$('timed').dispatch('change');f.toggle();await flush();
 assert.equal(f.calls.at(-1).args.minutes,1);assert.equal(f.calls.at(-1).args.mode,'timed');
 f.hooks.changed({phase:'connected',control:true,aiId:'chat',mode:'timed',minutes:1,expiresAt:Date.now()+60000});
 assert.equal($('stop').hidden,false);assert.equal($('clock').hidden,false);
 $('stop').dispatch('click');await flush();assert.equal(f.calls.at(-1).action,'disable');
 assert.equal($('control').checked,false);
 if($('mic').hidden){$('toggle').dispatch('click');await flush();}
 assert.equal($('mic').hidden,false);$('mic').dispatch('click');assert.equal(f.calls.at(-1).action,'microphone');
});
test('72 Home has no peer picker, no setup link after pairing, no manual snapshot or API prompt',async()=>{
 const f=fixture({version:'6.0.72',api:true,configured:true}),$=f.$;await flush();
 for(const id of ['peer','topic','talk','begin','relay','report'])assert.equal($(id),null);
 assert.equal($('head').hidden,false);assert.equal($('quick').hidden,true);
 $('toggle').dispatch('click');await flush();
 for(const id of ['snapshot','api-open','api-config'])assert.equal($(id),null,id);
 for(const id of ['setup','rights'])assert.equal($(id).hidden,true,id);
 $('setup').dispatch('click');
 assert.ok(f.calls.every(c=>['state','hub-state'].includes(c.action)));
 f.toggle();await flush();assert.equal(f.calls.at(-1).args.control,false);
 f.hooks.changed({phase:'connected',aiId:'chat',count:2,total:2,control:false,scope:'room'});
 assert.equal($('quick').hidden,true);
 $('toggle').dispatch('click');await flush();assert.equal($('rights').hidden,false);
 f.toggle();await flush();$('toggle').dispatch('click');await flush();
 assert.equal($('setup').hidden,true);assert.equal($('snapshot'),null);
 assert.ok(!f.calls.some(c=>/dialogue-|draft-/.test(c.action)));
});
test('login action appears for a failed auth check only, and clears on next attempt',async()=>{
 const f=fixture({version:'6.0.72',api:true,configured:true});await flush();
 f.hooks.changed({phase:'error',aiId:'chat',error:'network'});
 assert.equal(f.$('setup').hidden,true);
 f.hooks.changed({phase:'error',aiId:'chat',needsLogin:true,error:'sign in'});
 assert.equal(f.$('setup').hidden,false);f.$('setup').dispatch('click');await flush();
 assert.equal(f.calls.at(-1).action,'setup');assert.equal(f.$('setup').hidden,true);
 f.toggle();await flush();assert.equal(f.$('setup').hidden,true);
});

async function homeControl73(){
 const f=fixture({version:'6.0.73',api:true,configured:true});
 await flush();f.$('toggle').dispatch('click');await flush();
 assert.equal(f.$('unlimited-choice').hidden,true);
 assert.equal(f.$('unlimited').checked,false);
 f.$('control').checked=true;f.$('control').dispatch('change');
 return f;
}
test('73 only an explicit control grant can remove the time limit. Minutes and navigation remain independent',async()=>{
 const f=await homeControl73(),$=f.$;
 assert.equal($('unlimited-choice').hidden,false);
 assert.equal($('unlimited').getAttribute('role'),'switch');
 assert.equal($('unlimited').disabled,false);
 assert.equal($('unlimited-label').textContent,'Без ограничения времени');
 assert.equal($('minutes').hidden,false);assert.equal($('minutes').value,'5');
 $('minutes').value='0';$('minutes').dispatch('input');assert.equal($('switch').disabled,true);
 $('unlimited').checked=true;$('unlimited').dispatch('change');
 assert.equal($('minutes-choice').hidden,true);assert.equal($('minutes').hidden,true);
 assert.equal($('minutes').disabled,true);assert.equal($('switch').disabled,false);
 assert.equal($('timed').checked,false);
 assert.match($('control-note').textContent,/закрытия чата/);
 assert.match($('control-note').textContent,/одного подтверждения/);
 assert.match($('control-note').textContent,/от вашего имени/);
 assert.doesNotMatch($('control-note').textContent,/0 мин/);
 $('unlimited').checked=false;$('unlimited').dispatch('change');
 assert.equal($('minutes-choice').hidden,false);assert.equal($('switch').disabled,true);
 $('unlimited').checked=true;$('unlimited').dispatch('change');
 $('control').checked=false;$('control').dispatch('change');
 assert.equal($('unlimited').checked,false);assert.equal($('unlimited-choice').hidden,true);
 $('control').checked=true;$('control').dispatch('change');
 $('minutes').value='8';$('minutes').dispatch('input');
 f.toggle();await flush();
 assert.deepEqual(f.calls.at(-1),{action:'enable',args:{aiId:'chat',scope:'room',ids:[],locale:'ru',control:true,minutes:8,mode:'each'}});
});
test('73 unlimited pairing and a live exchange follow the same panel. Stop revokes the grant and resets controls',async()=>{
 const f=await homeControl73(),$=f.$;
 f.model.state.followPanel=true;
 $('unlimited').checked=true;$('unlimited').dispatch('change');$('timed').checked=true;$('timed').dispatch('change');
 f.toggle();await flush();
 assert.deepEqual(f.calls.at(-1),{action:'enable',args:{aiId:'chat',scope:'room',ids:[],locale:'ru',control:true,unlimited:true,mode:'timed'}});
 assert.equal($('stop').hidden,true);assert.equal($('unlimited').disabled,true);
 const grant={aiId:'chat',control:true,mode:'timed',unlimited:true,expiresAt:0,scope:'room',room:'Моя комната',roomId:'desk-1',count:2,total:4};
 f.hooks.changed({...grant,phase:'confirm'});
 $('code').value='123';$('code').dispatch('input');
 f.model.desktopId='desk-2';f.ui.sync();
 assert.equal($('code').value,'123');assert.equal($('stop').hidden,true);
 f.hooks.changed({...grant,phase:'connected'});
 assert.equal($('options').hidden,true);assert.equal($('quick').hidden,false);
 assert.equal($('clock').textContent,'Без лимита');assert.equal($('clock').hidden,false);
 assert.equal($('count').textContent,'2 из 4');
 assert.equal($('stop').hidden,false);assert.equal($('rights').hidden,true);
 for(const [turn,label] of [['waiting',/Ожидание/],['peer',/собеседник/],['source',/Отвечает ChatGPT/]]){
  f.hooks.changed({...grant,phase:'reading',talk:{site:'chat.deepseek.com',turn,sent:4}});
  assert.match($('status').textContent,/DeepSeek/);
  assert.match($('target').textContent,label);
  assert.equal($('count').textContent,'↑ 4');
  assert.match($('toggle').getAttribute('aria-label'),/DeepSeek/);assert.match($('count').title,/Отправлено реплик — 4/);
  assert.match($('disclosure').textContent,/приостановлен/);
  assert.match($('help').textContent,/не прервёт разговор/);
  assert.doesNotMatch($('toggle').title,/Доступно окон/);
  assert.equal($('stop').hidden,false);assert.equal($('clock').textContent,'Без лимита');
 }
 f.model.desktopId='desk-3';f.ui.sync();
 assert.equal(f.calls.some(c=>c.action==='disable'),false);
 assert.equal($('switch').checked,true);assert.match($('status').textContent,/DeepSeek/);
 assert.equal($('count').textContent,'↑ 4');
 f.model.locale='en';f.hooks.locale();assert.equal($('clock').textContent,'No time limit');
 assert.equal($('stop').textContent,'Stop');
 $('stop').dispatch('click');await flush();
 assert.deepEqual(f.calls.at(-1),{action:'disable',args:{aiId:'chat'}});
 for(const key of ['control','unlimited','timed','switch'])assert.equal($(key).checked,false);
 assert.equal($('minutes').value,'5');assert.equal($('clock').hidden,true);assert.equal($('stop').hidden,true);
 f.toggle();await flush();assert.equal(f.calls.at(-1).args.control,false);assert.equal('unlimited' in f.calls.at(-1).args,false);
});
test('73 timed conversations keep their deadline. Peer labels and stop notices are plain text in a compact header',async()=>{
 const f=await homeControl73(),$=f.$;
 const event={phase:'connected',aiId:'chat',control:true,minutes:5,mode:'each',expiresAt:Date.now()+300000,total:3,count:1};
 f.hooks.changed({...event,talk:{site:'<img src="x">',sent:0,turn:'waiting'}});
 assert.equal($('status').querySelector('img'),null);assert.match($('status').textContent,/<img/);
 assert.match($('clock').textContent,/^[45]:\d{2}$/);assert.equal($('stop').hidden,false);
 f.hooks.changed(event);assert.equal($('count').textContent,'1 из 3');assert.doesNotMatch($('status').textContent,/<img/);
 $('toggle').dispatch('click');assert.equal($('options').hidden,false);
 f.hooks.changed({phase:'off',aiId:'chat',notice:'Чат закрыт <script>test</script>'});
 assert.equal($('options').hidden,true);assert.equal($('quick').hidden,true);
 assert.equal($('status').querySelector('script'),null);assert.match($('status').textContent,/Чат закрыт/);
 assert.match($('toggle').title,/Чат закрыт/);
 assert.equal($('switch').checked,false);assert.equal($('clock').hidden,true);
 $('toggle').dispatch('click');await flush();
 assert.equal($('status').textContent,'Показать мой Дом ИИ');
});
test('73 switching chat or closing the panel clears an unlimited session even with room following enabled',async()=>{
 for(const replace of [f=>{f.tab.url='https://chatgpt.com/c/other';},f=>{f.model.aiOpen=false;}]){
  const f=await homeControl73(),$=f.$;
  f.model.state.followPanel=true;
  $('unlimited').checked=true;$('unlimited').dispatch('change');
  f.toggle();await flush();assert.equal(f.calls.at(-1).args.mode,'each');
  f.hooks.changed({phase:'connected',aiId:'chat',unlimited:true,control:true,expiresAt:0,mode:'each'});
  replace(f);f.ui.sync();await flush();
  assert.equal(f.calls.filter(c=>c.action==='disable').length,1);
  assert.equal($('unlimited').checked,false);
  f.model.aiOpen=true;f.ui.sync();await flush();
  assert.equal($('control').checked,false);assert.equal($('switch').checked,false);
  assert.equal($('clock').hidden,true);
 }
});
test('73 read only and older shells never send an unlimited request',async()=>{
 for(const version of ['6.0.71','6.0.72','6.0.73']){
  const other=fixture({version,api:true,configured:true});await flush();
  other.$('control').checked=version!=='6.0.73';other.$('control').dispatch('change');
  assert.equal(other.$('unlimited-choice').hidden,true);
  other.$('unlimited').checked=true;other.toggle();await flush();
  assert.equal('unlimited' in other.calls.at(-1).args,false);
 }
});

test('profile Home preference restores the actual chat switch above the existing page and clears the previous grant',async()=>{
 const f=fixture({version:'6.0.75',configured:true,api:true});
 await flush();f.model.homeAccessEnabled=true;assert.equal(f.ui.reveal(),true);
 const panel=f.document.querySelector('#home-access'),slot=f.document.querySelector('#ai-slot');
 const siblings=Array.from(slot.parentElement.children);
 assert.equal(siblings.indexOf(panel)+1,siblings.indexOf(slot));
 assert.equal(f.$('head').hidden,false);assert.equal(f.$('switch').disabled,false);assert.equal(f.$('switch').checked,false);
 assert.equal(f.$('status').textContent,'Показать мой Дом ИИ');assert.equal(f.$('options').hidden,false);
 assert.equal(f.$('api-open'),null);assert.equal(f.$('snapshot'),null);
 f.$('control').checked=true;f.$('control').dispatch('change');assert.equal(f.$('unlimited-choice').hidden,false);
 f.toggle();await flush();assert.equal(f.$('switch').checked,true);
 f.model.homeAccessEnabled=false;f.ui.sync();await flush();
 assert.equal(panel.hidden,true);assert.equal(f.ui.reveal(),false);
 assert.equal(f.calls.at(-1).action,'disable');
 f.model.homeAccessEnabled=true;f.ui.sync();await flush();assert.equal(f.ui.reveal(),true);
 assert.equal(panel.hidden,false);assert.equal(f.$('switch').checked,false);assert.equal(f.$('control').checked,false);
 assert.equal(f.calls.filter(x=>x.action==='enable').length,1);
});
for(const version of ['6.0.92','6.0.93'])test(version+' an unconfigured profile shows connector setup without API, plan, draft or automatic access',async()=>{
 for(const url of ['',initial,'https://chatgpt.com/']){
  const f=fixture({version,configured:false,api:true,sideWeb:true,url});
  f.model.homeAccessEnabled=true;
  assert.equal(f.ui.reveal(),true);await flush();
  assert.equal(f.$('head').hidden,false);assert.equal(f.$('status').textContent,'Показать мой Дом ИИ');
  assert.match(f.$('help').textContent,/личный коннектор Mouse/);
  assert.equal(f.$('switch').checked,false);assert.equal(f.$('switch').disabled,true);
  for(const id of ['api-open','api-key','api-connect','provider','plan-open','plan-login','snapshot','hub-text','hub-send'])assert.equal(f.$(id),null);
  f.$('switch').checked=true;f.$('switch').dispatch('change');await flush();
  f.hooks.changed({phase:'connected',aiId:f.model.aiId,api:true,provider:'chatgpt',control:true});
  f.hooks.changed({phase:'connected',aiId:f.model.aiId,web:true,control:true});
  assert.equal(f.$('switch').checked,false);assert.equal(f.$('control').checked,false);
  assert.ok(f.calls.every(c=>['state','hub-state'].includes(c.action)));
  assert.equal(f.tab.url,url);
 }
});
async function homeControl76(version='6.0.76'){
 const f=fixture({version,api:true,configured:true});
 await flush();f.$('toggle').dispatch('click');await flush();
 return f;
}
function setChoice($,name,checked=true){
 const field=$(name);
 assert.equal(field.disabled,false,name);
 field.checked=checked;field.dispatch('change');
}
for(const version of ['6.0.76','6.0.93'])test(version+' session actions need a separate opt-in, disclose consequences, preserve duration and stop',async()=>{
 const f=await homeControl76(version),$=f.$;
 assert.equal($('session-choice').hidden,true);
 assert.equal($('session').checked,false);
 assert.equal($('session').disabled,true);
 setChoice($,'control');
 assert.equal($('session-label').textContent,'Без повторных подтверждений Mouse');
 assert.equal($('session').getAttribute('role'),'switch');
 assert.equal($('session').getAttribute('autocomplete'),'off');
 assert.equal($('session-choice').hidden,false);
 assert.equal($('session').checked,false);
 setChoice($,'timed');
 setChoice($,'session');
 assert.equal($('timed-choice').hidden,true);
 assert.equal($('timed').checked,false);
 assert.equal($('timed').disabled,true);
 assert.equal($('minutes').disabled,false);
 assert.equal($('unlimited').checked,false);
 assert.equal($('unlimited').disabled,false);
 assert.equal($('switch').checked,false);
 assert.ok(f.calls.every(c=>['state','hub-state'].includes(c.action)));
 const note=$('control-note').textContent;
 for(const term of ['от вашего имени','загружать файлы','диалог двух ИИ','Стоп','сайт'])assert.ok(note.includes(term),term);
 assert.doesNotMatch(note,/каждый раз|одного подтверждения/);
 $('minutes').value='0';$('minutes').dispatch('input');assert.equal($('switch').disabled,true);
 $('minutes').value='3';$('minutes').dispatch('input');assert.equal($('switch').disabled,false);
 $('toggle').dispatch('click');assert.match($('status').textContent,/Без подтверждений/);
 f.toggle();await flush();
 assert.deepEqual(f.calls.at(-1),{action:'enable',args:{aiId:'chat',scope:'room',locale:'ru',ids:[],control:true,minutes:3,mode:'session'}});
 assert.equal($('session').disabled,true);
 assert.equal($('stop').hidden,true);
 const grant={aiId:'chat',control:true,mode:'session',minutes:3,scope:'room',roomId:'desk-1',room:'Моя комната',count:1,total:3};
 f.hooks.changed({...grant,phase:'confirm'});
 assert.equal($('pair').hidden,false);assert.match($('control-note').textContent,/от вашего имени/);
 f.hooks.changed({...grant,phase:'connected',expiresAt:Date.now()+180000});
 assert.equal($('options').hidden,true);
 assert.equal($('status').textContent,'Без подтверждений');assert.match($('target').textContent,/Моя комната/);
 assert.equal($('stop').hidden,false);assert.equal($('clock').hidden,false);
 f.model.locale='en';f.hooks.locale();
 assert.match($('toggle').getAttribute('aria-label'),/No repeat approvals in Mouse/);assert.equal($('status').textContent,'No prompts');
 assert.match($('control-note').textContent,/on your behalf/);
 $('stop').dispatch('click');await flush();
 assert.deepEqual(f.calls.at(-1),{action:'disable',args:{aiId:'chat'}});
 for(const field of ['control','session','switch','unlimited','timed'])assert.equal($(field).checked,false,field);
 f.toggle();await flush();
 assert.equal(f.calls.at(-1).args.control,false);
 assert.equal('mode' in f.calls.at(-1).args,false);
});
test('76 enabled session follows its original grant, never another chat or a new connection',async()=>{
 const f=await homeControl76(),$=f.$;
 f.model.state.followPanel=true;
 f.choose('selected');await flush();
 const first=$('windows').querySelector('input');first.checked=true;first.dispatch('change');
 setChoice($,'control');setChoice($,'session');setChoice($,'unlimited');
 assert.equal($('minutes-choice').hidden,true);
 f.toggle();await flush();
 assert.deepEqual(f.calls.at(-1),{action:'enable',args:{aiId:'chat',scope:'selected',ids:['alpha'],locale:'ru',control:true,unlimited:true,mode:'session'}});
 const grant={phase:'connected',scope:'selected',ids:['alpha'],control:true,aiId:'chat',mode:'session',unlimited:true,expiresAt:0};
 f.hooks.changed(grant);
 f.model.desktopId='desk-2';f.ui.sync();await flush();
 assert.equal(f.calls.filter(c=>c.action==='disable').length,0);
 assert.equal($('clock').textContent,'Без лимита');assert.equal($('stop').hidden,false);
 assert.match($('target').textContent,/Выбранные окна/);
 assert.equal($('status').textContent,'Без подтверждений');
 f.tab.url='https://chatgpt.com/c/other';f.ui.sync();await flush();
 assert.equal(f.calls.filter(c=>c.action==='disable').length,1);
 for(const field of ['control','session','unlimited','switch'])assert.equal($(field).checked,false,field);
 assert.equal($('stop').hidden,true);
});
test('76 separate opt-out returns to per-action consent, timer alone never enables session actions',async()=>{
 for(const mode of ['each','timed']){
  const f=await homeControl76(),$=f.$;
  setChoice($,'control');setChoice($,'session');
  setChoice($,'control',false);assert.equal($('session').checked,false);
  setChoice($,'control');setChoice($,'session');setChoice($,'session',false);
  assert.equal($('timed-choice').hidden,false);
  if(mode==='timed')setChoice($,'timed');
  setChoice($,'unlimited');f.toggle();await flush();
  assert.equal(f.calls.at(-1).args.mode,mode);
  assert.equal(f.calls.at(-1).args.unlimited,true);
  f.hooks.changed({phase:'error',aiId:'chat',error:'Disconnected'});
  assert.equal($('control').checked,false);
  assert.equal($('session').checked,false);
 }
 const old=fixture({version:'6.0.75',api:true,configured:true});await flush();
 setChoice(old.$,'control');assert.equal(old.$('session-choice').hidden,true);
 old.$('session').checked=true;old.toggle();await flush();
 assert.equal(old.calls.at(-1).args.mode,'each');
});

for(const version of ['6.0.78','6.0.93'])test(version+' permission details reflect the locked native selection and remain inspectable before and after pairing',async()=>{
 const f=fixture({version,api:true,configured:true}),$=f.$;
 await flush();
 const initialGrant={aiId:'chat',scope:'selected',ids:['alpha'],control:true,mode:'timed',unlimited:true,
   count:1,total:1,selectedWindows:[{id:'alpha',title:'My post',site:'example.org',roomId:'desk-1',room:'Первая'}]};
 for(const phase of ['waiting','confirm','connected','reading']){
  f.hooks.changed({...initialGrant,phase});
  if($('options').hidden)$('toggle').dispatch('click');
  const calls=f.calls.filter(c=>c.action!=='hub-state').length;
  assert.equal($('permissions').hidden,false);
  assert.equal($('switch').checked,true);assert.equal($('rights').hidden,true);
  assert.match($('permissions-title').textContent,/После подключения|Действующие разрешения/);
  for(const text of ['Выбранные окна','Без ограничения времени','прокрутки','Чтение и управление','1 из 1'])assert.ok($('permissions-rows').textContent.includes(text));
  assert.match($('permissions-list').textContent,/My post · example.org · Первая/);
  assert.doesNotMatch($('permissions-list').textContent,/research/);
  if(phase==='confirm'){$('code').value='234';$('code').dispatch('input');}
  $('toggle').dispatch('click');$('toggle').dispatch('click');await flush();
  if(phase==='confirm')assert.equal($('code').value,'234');
  assert.equal(f.calls.filter(c=>c.action!=='hub-state').length,calls);assert.equal($('switch').checked,true);
 }
 f.hooks.changed({...initialGrant,phase:'connected',selectedWindows:[],count:0});
 assert.equal($('permissions-list').hidden,true);assert.doesNotMatch($('permissions').textContent,/My post/);
 f.hooks.changed({phase:'off',aiId:'chat'});
 assert.equal($('permissions').hidden,true);assert.equal($('permissions-list').textContent,'');
});

test('78 active summary covers read-only, timer and session without toggling any controls',async()=>{
 for(const mode of ['read','each','session']){
  const f=fixture({version:'6.0.78',api:true,configured:true}),$=f.$;await flush();
  f.hooks.changed({phase:'connected',aiId:'chat',scope:'home',mode,control:mode!=='read',minutes:15,count:23,total:25});
  $('toggle').dispatch('click');await flush();
  const text=$('permissions-rows').textContent;
  assert.match(text,/Весь Дом/);assert.match(text,/23 из 25/);
  assert.match(text,mode==='read'?/Только чтение/:mode==='each'?/На каждое действие/:/Без повторных подтверждений Mouse/);
  if(mode!=='read')assert.match(text,/15 мин/);
  assert.equal(f.calls.some(c=>c.action==='disable'||c.action==='enable'),false);
 }

});

test('78 ending the conversation keeps the original grant, Stop still revokes it',async()=>{
 const grant={phase:'connected',aiId:'chat',scope:'home',control:true,unlimited:true,mode:'session'};
 const f=fixture({version:'6.0.78',configured:true,api:true,onCall:async action=>{
  if(action==='stop-talk')return {...grant,talkNotice:'Диалог завершён · отправлено 2'};
 }});
 const $=f.$;await flush();
 f.hooks.changed({...grant,talk:{site:'chat.deepseek.com',sent:2,turn:'source'}});
 assert.equal($('end-dialog').hidden,false);assert.equal($('stop').textContent,'Отключить всё');
 $('end-dialog').dispatch('click');await flush();
 assert.equal(f.calls.at(-1).action,'stop-talk');assert.equal($('switch').checked,true);
 assert.equal($('end-dialog').hidden,true);assert.equal($('dialog-report').hidden,false);
 assert.match($('dialog-report').textContent,/отправлено 2/);
 $('stop').dispatch('click');await flush();assert.equal(f.calls.at(-1).action,'disable');
 assert.equal($('switch').checked,false);assert.equal($('dialog-report').hidden,true);
});

const tgRow={id:'tg-1',roomId:'desk-1',room:'Дом',title:'<img onerror=alert(1)>',site:'web.telegram.org'};
const tgGrant={phase:'connected',aiId:'chat',scope:'home',control:true,unlimited:true,mode:'session',telegramWindows:[tgRow]};
const tgTalk={telegram:true,site:'Telegram · Ольга',turn:'waiting',sent:0};
function selectTelegram(f,id=tgRow.id){
 f.$('telegram-window').value=id;
 f.$('telegram-window').dispatch('change');
}

for(const version of ['6.0.82','6.0.93'])test(version+' only an active web session can offer Telegram auto-replies, with no implicit peer',async()=>{
 const f=fixture({version}),$=f.$;await flush();
 const count=f.calls.length;
 for(const change of [{phase:'waiting'},{phase:'confirm'},{mode:'timed'},{mode:'each'},{control:false},
    {unlimited:false,expiresAt:Date.now()-1},{telegramWindows:undefined},{talk:{site:'chat.deepseek.com',sent:0,turn:'peer'}}]){
  f.hooks.changed({...tgGrant,...change});
  assert.equal($('telegram').hidden,true);assert.equal($('telegram-open').hidden,true);
  $('telegram-open').dispatch('click');$('telegram-start').dispatch('click');
 }
 assert.equal(f.calls.filter(c=>c.action!=='hub-state').length,count);
 f.hooks.changed(tgGrant);assert.equal($('telegram-open').hidden,false);
 $('telegram-open').dispatch('click');assert.equal($('options').hidden,false);
 const choice=$('telegram-window');
 assert.equal(choice.value,'');assert.equal($('telegram-start').disabled,true);
 assert.equal(choice.querySelector('img'),null);assert.match(choice.textContent,/<img/);
 assert.match($('telegram-note').textContent,/ChatGPT.*новые входящие.*от вашего имени.*окнам/);
 $('telegram-start').dispatch('click');assert.equal(f.calls.filter(c=>c.action!=='hub-state').length,count);
 selectTelegram(f);
 $('telegram-topic').value='пробная тема';
 f.hooks.changed({...tgGrant,phase:'reading',telegramWindows:undefined});
 assert.equal($('telegram-start').disabled,true);$('telegram-start').dispatch('click');
 f.hooks.changed(tgGrant);
 assert.equal($('telegram-topic').value,'пробная тема');assert.equal($('telegram-start').disabled,false);
 for(const title of ['Telegram Web','1 уведомление','2 уведомления','13 уведомлений','1 notification','43 notifications','Telegram Web K']){
  f.hooks.changed({...tgGrant,telegramWindows:[{...tgRow,title}]});
  assert.equal(choice.value,tgRow.id);assert.equal($('telegram-topic').value,'пробная тема');
  assert.match(choice.textContent,/Дом · Telegram Web/);
 }
 f.hooks.changed({...tgGrant,telegramWindows:[{...tgRow,roomId:'other'}]});
 assert.equal(choice.value,'');assert.equal($('telegram-topic').value,'');
 assert.equal($('telegram-start').disabled,true);
 f.hooks.changed({...tgGrant,telegramWindows:[{...tgRow,site:'not.telegram.org'}]});
 assert.equal($('telegram-picker').hidden,true);assert.match($('telegram-note').textContent,/Откройте/);
 assert.equal(f.calls.filter(c=>c.action!=='hub-state').length,count);
 const old=fixture({version:'6.0.80'});await flush();
 old.hooks.changed(tgGrant);assert.equal(old.$('telegram').hidden,true);
 const api=fixture({version:'6.0.82',configured:false,api:true});await flush();
 api.$('toggle').dispatch('click');assert.equal(api.$('api-open'),null);
 api.hooks.changed({...tgGrant,api:true,provider:'openai'});
 assert.equal(api.$('telegram').hidden,true);
});

test('81 Telegram asks the Mac to confirm a chosen window exactly once, preserves separate Stop and Disconnect',async()=>{
 let resolve;
 const f=fixture({version:'6.0.82',onCall:action=>{
  if(action==='start-telegram')return new Promise(r=>{resolve=r;});
  if(action==='stop-talk')return {...tgGrant,talkNotice:'Автоответы остановлены · отправлено 3'};
 }}),$=f.$;await flush();
 f.hooks.changed({...tgGrant,telegramWindows:[tgRow,{...tgRow,id:'other'}]});
 $('telegram-open').dispatch('click');selectTelegram(f,'other');
 const topic=$('telegram-topic'),start=$('telegram-start');
 topic.value='а'.repeat(241);topic.dispatch('input');start.dispatch('click');
 assert.equal(start.disabled,true);assert.equal(f.calls.length,1);
 topic.value='  Отвечай кратко  ';topic.dispatch('input');
 start.dispatch('click');start.dispatch('click');
 assert.deepEqual(f.calls.slice(1),[{action:'start-telegram',args:{aiId:'chat',id:'other',topic:'Отвечай кратко'}}]);
 f.hooks.changed({...tgGrant,talk:{...tgTalk,turn:'confirm'}});
 assert.match($('status').textContent,/Проверка чата/);assert.equal($('options').hidden,true);
 assert.equal($('telegram').hidden,true);assert.equal(topic.value,'');
 assert.equal($('telegram-window').value,'');
 f.hooks.changed({...tgGrant,talk:tgTalk});
 resolve(tgGrant);await flush();
 assert.match($('status').textContent,/Жду сообщения/);
 assert.equal($('dialog-report').textContent,'Telegram · Ольга');
 assert.equal($('dialog-report').hidden,false);
 for(const [turn,label] of [['source','ChatGPT отвечает'],['peer','Отправка'],['waiting','Жду сообщения']]){
  f.hooks.changed({...tgGrant,talk:{...tgTalk,turn,site:'Telegram · <img>\u202e',sent:3}});
  assert.equal($('status').textContent,label);assert.equal($('count').textContent,'↑ 3');
  assert.equal($('dialog-report').textContent,'Telegram · <img>');assert.equal($('dialog-report').querySelector('img'),null);
  assert.equal($('end-dialog').hidden,false);assert.equal($('stop').hidden,false);
  assert.equal($('options').hidden,true);assert.equal($('quick').hidden,false);
 }
 f.model.locale='en';f.hooks.locale();
 assert.equal($('status').textContent,'Waiting for messages');
 assert.equal($('stop').textContent,'Disconnect all');assert.equal($('end-dialog').textContent,'Stop replies');
 $('end-dialog').dispatch('click');await flush();
 assert.deepEqual(f.calls.at(-1),{action:'stop-talk',args:{aiId:'chat'}});
 assert.equal($('switch').checked,true);assert.match($('dialog-report').textContent,/отправлено 3/);
 $('telegram-open').dispatch('click');assert.equal($('telegram-window').value,'');
 assert.match($('telegram-title').textContent,/auto-replies/);
 $('stop').dispatch('click');await flush();
 assert.equal(f.calls.at(-1).action,'disable');assert.equal($('switch').checked,false);
 assert.equal($('dialog-report').hidden,true);assert.equal($('telegram').hidden,true);
});

test('81 Telegram topic never crosses a receiver change and late confirmation cannot restore access',async()=>{
 let finish;
 const f=fixture({version:'6.0.82',onCall:action=>{
  if(action==='start-telegram')return new Promise(r=>{finish=r;});
 }}),$=f.$;await flush();
 f.hooks.changed({...tgGrant,unlimited:false,expiresAt:Date.now()+300000});
 $('telegram-open').dispatch('click');selectTelegram(f);
 $('telegram-start').dispatch('click');
 assert.deepEqual(f.calls.at(-1),{action:'start-telegram',args:{aiId:'chat',id:'tg-1',topic:''}});
 f.tab.url='https://chatgpt.com/c/other';f.ui.sync();await flush();
 assert.equal(f.calls.filter(c=>c.action==='disable').length,1);
 finish({...tgGrant,talk:tgTalk});await flush();
 assert.equal($('switch').checked,false);assert.equal($('end-dialog').hidden,true);
 assert.equal($('telegram-topic').value,'');assert.equal($('telegram-window').value,'');
});

test('81 Chromium keeps native Telegram controls inspectable under the Home access header',
 {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>host.close());
 const page=await host.newPage();page.setDefaultTimeout(3500);
 await page.route('**/*',route=>route.abort());
 await page.setContent(`<!doctype html>
  <style>*{box-sizing:border-box} [hidden]{display:none!important} body{margin:0;font:12px sans-serif;--text:#123;--bg:white;--line:#ddd;--accent:blue;--muted:#456}
  #ai-chat-pane{display:flex;flex-direction:column;height:620px}button{font:inherit}</style>
  <section id=ai-chat-pane><div id=ai-slot><div class=empty></div></div></section>`);
 await page.addStyleTag({content:fs.readFileSync(require.resolve('./mouse/home-access.css'),'utf8')});
 await page.addScriptTag({content:source});
 await page.evaluate(({url,grant,talk})=>{
  const tab={id:'chat',lane:'side',url};
  const model={aiOpen:true,aiId:tab.id,locale:'ru',desktopId:'desk-1',state:{desktops:{items:[]}}};
  const N={platform:'darwin',version:'6.0.82',onHomeAccess:cb=>window.pushStateForTest=cb,
   homeAccess:async action=>{
    if(action==='state')return grant;
    if(action==='start-telegram')return {...grant,talk};
    if(action==='stop-talk')return {...grant,talkNotice:'Остановлено'};
    return {phase:'off'};
   }};
  window.createMouseHomeAccess({N,model,selected:()=>tab,layout(){}}).sync();
 },{url:initial,grant:tgGrant,talk:tgTalk});
 const node=name=>page.locator('#home-access-'+name);
 for(const width of [228,460]){
  await page.setViewportSize({width,height:620});
  if(await node('hub').isHidden())await node('toggle').click();
  if(await node('telegram-open').isVisible())await node('telegram-open').click();
  assert.equal(await node('telegram-start').isDisabled(),true);
  assert.equal(await node('options').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await node('telegram-window').selectOption(tgRow.id);
  await node('telegram-topic').fill('Краткие ответы');
  await node('telegram-start').click();
  await node('hub').waitFor({state:'hidden'});await node('toggle').click();
  for(const id of ['status','count','dialog-report','end-dialog','stop']){
   await node(id).scrollIntoViewIfNeeded();const box=await node(id).boundingBox();
   assert.ok(box&&box.width>0&&box.x>=0&&box.x+box.width<=width+1&&box.height>0&&box.y+box.height<=620,id+' '+JSON.stringify(box));
  }
  assert.equal(await node('head').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await node('end-dialog').click();
  assert.equal(await node('switch').isChecked(),true);
 }
 await node('stop').click();assert.equal(await node('switch').isChecked(),false);
});

test('92 an existing ChatGPT conversation has no separate login or API chat',async()=>{
 for(const configured of [true,false]){
  const f=fixture({version:'6.0.82',api:true,configured});
  await flush();f.$('toggle').dispatch('click');await flush();
  assert.equal(f.$('plan-open'),null);assert.equal(f.$('plan-login'),null);assert.equal(f.$('api-open'),null);
  assert.ok(!f.calls.some(c=>c.action.startsWith('plan-')));
  assert.equal(f.tab.url,initial);
  if(configured){
   assert.match(f.$('help').textContent,/@Mouse дай код подключения/);
   f.toggle();await flush();assert.equal(f.calls.at(-1).action,'enable');
   assert.equal(f.$('command').textContent,'@Mouse дай код подключения');
  }
 }
});

test('92 keeps connector setup and existing Telegram controls alongside optional voice recognition',async()=>{
 const fresh=fixture({version:'6.0.85',url:'',api:true,configured:false});
 await flush();
 assert.equal(fresh.$('plan-open'),null);assert.equal(fresh.$('switch').disabled,true);assert.match(fresh.$('help').textContent,/личный коннектор Mouse/);
 const session=fixture({version:'6.0.85'});await flush();
 session.hooks.changed(tgGrant);
 assert.equal(session.$('telegram-open').hidden,false);
});

test('86 eligible messenger windows require an explicit choice and never carry the topic across sites',async()=>{
 const f=fixture({version:'6.0.86'}),$=f.$;await flush();
 const wechat={...tgRow,site:'wx.qq.com',id:'wx',room:'Работа',title:'WeChat'};
 const rows=[tgRow,wechat,{...tgRow,id:'user',site:'custom.test',title:'<img src=x>'},
   {...tgRow,id:'chat',site:'chatgpt.com'},{...tgRow,id:'bad',site:'bad.test/invalid'}];
 f.hooks.changed({...tgGrant,telegramWindows:rows});
 $('telegram-open').dispatch('click');
 const pick=$('telegram-window');
 assert.equal(pick.hidden,true);assert.equal(pick.value,'');
 assert.match(pick.textContent,/wx\.qq\.com · Работа · WeChat/);
 assert.match(pick.textContent,/web\.telegram\.org · Дом/);
 assert.match(pick.textContent,/custom\.test/);assert.doesNotMatch(pick.textContent,/chatgpt|invalid/);
 assert.equal($('telegram-start').disabled,true);
 selectTelegram(f,'wx');$('telegram-topic').value='topic';
 f.hooks.changed({...tgGrant,telegramWindows:[{...wechat,site:'web.whatsapp.com'}]});
 assert.equal(pick.value,'');assert.equal($('telegram-topic').value,'');
 assert.equal($('telegram-start').disabled,true);
 assert.equal(f.calls.some(c=>c.action==='start-telegram'),false);
});

test('86 messenger dropdown displays local icons, title and room, supports keyboard and pointer, and retains the existing start contract',
 {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>host.close());
 const page=await host.newPage({viewport:{width:238,height:710}});
 const errors=[],requests=[];page.setDefaultTimeout(3000);
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>{requests.push(r.request().url());return r.abort();});
 await page.setContent(`<!doctype html><style>*{box-sizing:border-box} [hidden]{display:none!important}body{margin:0;font:12px sans-serif;--text:#123;--bg:white;--line:#ddd;--accent:blue;--muted:#456}#ai-chat-pane{display:flex;flex-direction:column;height:695px}</style>
  <section id=ai-chat-pane><div id=ai-slot><div class=empty></div></div></section>`);
 await page.addStyleTag({content:fs.readFileSync(require.resolve('./mouse/home-access.css'),'utf8')});
 await page.addScriptTag({content:source});
 await page.evaluate(({url,grant})=>{
  const tab={id:'chat',lane:'side',url};
  const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const model={aiOpen:true,aiId:tab.id,locale:'ru',desktopId:'desk-1',state:{desktops:{items:[]},tabs:[
   {id:'wx',url:'https://wx.qq.com/',favicon:'https://wx.qq.com/favicon.ico'},
   {id:'other',url:'https://chat.example.org/',favicon:png}]}};
  window.ops=[];
  const N={platform:'darwin',version:'6.0.86',onHomeAccess:cb=>window.pushForTest=cb,homeAccess:async(action,args)=>{
   if(!['state','hub-state'].includes(action))ops.push({action,args});return grant;
  }};
  window.createMouseHomeAccess({N,model,selected:()=>tab,layout(){}}).sync();
 },{url:initial,grant:{...tgGrant,telegramWindows:[tgRow,{...tgRow,site:'wx.qq.com',id:'wx',title:'WeChat'},
  {...tgRow,site:'chat.example.org',id:'other',title:'Long title '.repeat(16)}]}});
 const node=name=>page.locator('#home-access-'+name);
 const choose=node('messenger-choose'),list=node('messenger-list');
 if(await node('hub').isHidden())await node('toggle').click();
  if(await node('telegram-open').isVisible())await node('telegram-open').click();
 assert.equal(await choose.innerText(),'Выберите окно мессенджера…');
 await choose.click();
 assert.equal(await list.getByRole('option').count(),3);
 assert.equal(await list.locator('img').count(),0);
 assert.equal(await list.locator('[data-brand="web.telegram.org"]').count(),1);
 assert.equal(await list.locator('[data-brand="wx.qq.com"]').evaluate(el=>el.style.getPropertyValue('--mouse-messenger-tab-icon')),'');
 assert.match(await list.locator('[data-brand="chat.example.org"]').evaluate(el=>el.style.getPropertyValue('--mouse-messenger-tab-icon')),/data:image\/png/);
 assert.equal(await node('options').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 await page.keyboard.press('Escape');
 assert.equal(await list.isHidden(),true);
 await choose.press('ArrowDown');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
 assert.equal(await node('telegram-window').inputValue(),'wx');
 assert.match(await choose.innerText(),/WeChat.*wx\.qq\.com · Дом/s);
 await choose.click();await list.getByRole('option').first().click();
 assert.equal(await node('telegram-window').inputValue(),'tg-1');
 await choose.click();await list.getByRole('option').nth(1).click();
 assert.deepEqual(await page.evaluate(()=>ops),[]);
 await node('telegram-topic').fill('Кратко');await node('telegram-start').click();
 assert.deepEqual(await page.evaluate(()=>ops),[{action:'start-telegram',args:{aiId:'chat',id:'wx',topic:'Кратко'}}]);
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
});

for(const version of ['6.0.92','6.0.93'])test(version+' the visible Home switch and one disclosure preserve pairing and progress without peer forms',async()=>{
 const f=fixture({version});await flush();
 assert.equal(f.$('status').textContent,'Показать мой Дом ИИ');
 assert.equal(f.$('switch').parentElement,f.$('head'));
 assert.equal(f.$('toggle').parentElement,f.$('head'));
 assert.equal(f.$('switch').closest('#home-access-hub'),null);
 assert.equal(f.$('head').hidden,false);assert.equal(f.$('hub').hidden,true);
 assert.equal(f.$('switch').disabled,false);assert.equal(f.$('switch').checked,false);
 assert.equal(f.$('toggle').getAttribute('aria-controls'),'home-access-hub');
 assert.equal(f.$('toggle').getAttribute('aria-expanded'),'false');
 assert.equal(f.$('heading'),null);assert.equal(f.$('access-choice'),null);
 f.ui.reveal();await flush();
 for(const id of ['hub-peer','hub-topic','hub-start','hub-ai'])assert.equal(f.$(id),null);
 assert.match(f.$('hub-guide').textContent,/в чате ниже/);
 assert.equal(f.$('hub-progress').hidden,true,'Empty activity does not occupy the chat panel');
 assert.equal(f.$('switch').checked,false);
 assert.ok(!f.calls.some(c=>['enable','start-peer','select-peer'].includes(c.action)));
 f.toggle();await flush();assert.equal(f.calls.at(-1).action,'enable');
 assert.equal(f.calls.at(-1).args.control,false,'Opening connection settings never enables control implicitly');
 f.hooks.changed({phase:'confirm',aiId:'chat'});assert.equal(f.$('pair').hidden,false);
 assert.equal(f.$('code').value,'');
 f.hooks.changed({phase:'connected',aiId:'chat',scope:'home',control:true,mode:'session',unlimited:true,count:2,total:3});
 assert.equal(f.$('hub').hidden,true);assert.equal(f.$('switch').checked,true);
 const calls=f.calls.filter(c=>!['state','hub-state'].includes(c.action)).length;
 f.$('toggle').dispatch('click');f.$('toggle').dispatch('click');f.ui.sync();await flush();
 assert.equal(f.$('switch').checked,true);assert.equal(f.$('head').hidden,false);
 assert.equal(f.calls.filter(c=>!['state','hub-state'].includes(c.action)).length,calls);
 f.toggle();await flush();assert.equal(f.calls.at(-1).action,'disable');
});


for(const version of ['6.0.92','6.0.93'])test(version+' other AI websites remain ordinary pages even if legacy controller capabilities are advertised',async()=>{
 for(const url of ['https://claude.ai/chat/test','https://gemini.google.com/app/test',
  'https://chat.deepseek.com/a/chat/s/test','https://alice.yandex.ru/chat/test/',
  'https://alisa.yandex.ru/','https://aistudio.google.com/prompts/test',
  'https://www.google.com/search?q=weather&udm=50','https://custom-ai.example/chat/test',
  'https://chatgpt.com/auth/login','https://chatgpt.com/settings','https://chatgpt.com.evil.invalid/c/test']){
  const f=fixture({version,url,configured:true,api:true,sideWeb:true});await flush();
  assert.equal(f.ui.reveal(),false);assert.equal(f.$('switch'),null);assert.deepEqual(f.calls,[]);
  assert.equal(f.tab.url,url);
 }
});

for(const version of ['6.0.92','6.0.93'])test(version+' late API or web-controller events cannot replace the explicit ChatGPT grant',async()=>{
 const f=fixture({version,configured:true,api:true,sideWeb:true});await flush();
 for(const stale of [{api:true,provider:'openai'},{api:true,provider:'deepseek'},{web:true}]){
  f.hooks.changed({phase:'connected',aiId:'chat',control:true,scope:'home',mode:'session',unlimited:true,...stale});
  assert.equal(f.$('switch').checked,false);assert.equal(f.$('control').checked,false);
 }
 f.toggle();await flush();
 assert.equal(f.calls.at(-1).action,'enable');assert.equal(f.$('pair').hidden,true);
 f.hooks.changed({phase:'confirm',aiId:'chat',scope:'room',control:false});
 assert.equal(f.$('pair').hidden,false);f.$('code').value='006321';f.$('code').dispatch('input');f.$('confirm').dispatch('click');await flush();
 assert.deepEqual(f.calls.at(-1),{action:'confirm',args:{aiId:'chat',code:'006321'}});
 assert.equal(f.$('switch').checked,true);
 const before=f.$('permissions-rows').textContent;
 f.hooks.changed({phase:'connected',aiId:'chat',api:true,provider:'deepseek',control:true,scope:'home',mode:'session'});
 assert.equal(f.$('permissions-rows').textContent,before);assert.equal(f.$('control').checked,false);
 assert.ok(f.calls.every(c=>['state','hub-state','enable','confirm'].includes(c.action)));
});

test('148 labeled settings leave control off until the existing switch is explicitly enabled', async()=>{
 const f=fixture({version:'6.0.148',configured:true}),$=f.$;await flush();
 assert.equal($('settings-label').hidden,false);
 assert.equal($('settings-label').textContent,'Настройки');
 $('toggle').dispatch('click');await flush();
 assert.equal($('settings-label').textContent,'Свернуть');
 assert.equal($('switch').checked,false);
 assert.equal($('control').checked,false);
 assert.equal(f.calls.some(c=>c.action==='enable'),false);
 $('toggle').dispatch('click');
 assert.equal($('settings-label').textContent,'Настройки');
});

test('148 active settings report confirmed native permissions and preserve them while collapsed',async()=>{
 const f=fixture({version:'6.0.148',configured:true}),$=f.$;await flush();
 f.hooks.changed({phase:'connected',aiId:'chat',scope:'home',control:true,shell:true,mode:'session',unlimited:true,count:19,total:20});
 assert.equal($('hub').hidden,false);
 assert.equal($('permissions').hidden,false);
 assert.match($('permissions-rows').textContent,/Весь Дом/);
 assert.match($('permissions-rows').textContent,/Без повторных подтверждений Mouse/);
 assert.match($('permissions-rows').textContent,/Без ограничения времени/);
 assert.match($('permissions-rows').textContent,/19 из 20/);
 $('toggle').dispatch('click');
 assert.equal($('settings-label').textContent,'Настройки');
 assert.equal($('hub').hidden,true);
 assert.match($('toggle').title,/Без лимита/);
 $('toggle').dispatch('click');await flush();
 assert.equal($('permissions').hidden,false);
 assert.match($('permissions-rows').textContent,/19 из 20/);
 assert.equal(f.calls.some(c=>['enable','disable','change-permissions'].includes(c.action)),false);
});

test('148 launcher preserves the personal connector without enabling access',async()=>{
 const f=fixture({version:'6.0.148',configured:false,url:''}),$=f.$;await flush();
 assert.equal($('setup').hidden,false);
 assert.match($('setup').textContent,/ChatGPT · личный коннектор/);
 assert.equal($('switch').checked,false);
 $('setup').dispatch('click'); await flush();
 assert.equal(f.calls.at(-1).action,'personal-setup');
 assert.equal(f.calls.some(c=>c.action==='enable'),false);
});

test('149 successor retains the permission summary without another patch allowlist entry',async()=>{
 const f=fixture({version:'6.0.149',configured:true}),$=f.$;await flush();
 f.hooks.changed({phase:'connected',aiId:'chat',scope:'room',control:true,shell:true,mode:'each',minutes:5,count:1,total:3});
 assert.equal($('permissions').hidden,false);
 assert.match($('permissions-rows').textContent,/На каждое действие/);
 assert.equal($('rights').hidden,false);
 assert.equal($('settings-label').textContent,'Свернуть');
});

test('148 shows real frame counters and distinguishes permitted tools from an active task',async()=>{
 const f=fixture({version:'6.0.148',configured:true}),$=f.$;await flush();
 const grant={phase:'connected',aiId:'chat',scope:'home',control:true,shell:true,mode:'session',unlimited:true,count:19,total:20};
 f.hooks.changed(grant);
 assert.match($('permissions-rows').textContent,/Нет подтверждённых кадров/);
 assert.match($('permissions-rows').textContent,/АвтодиалогНе запущен/);
 f.hooks.changed({...grant,frames134:{frames:12,errors:1}});
 assert.match($('permissions-rows').textContent,/Кадров получено: 12 · ошибок: 1/);
 assert.match($('permissions-rows').textContent,/Доступны в рамках разрешений/);
 f.hooks.changed({phase:'off',aiId:'chat'});
 assert.equal($('permissions').hidden,true);
 assert.equal($('permissions-rows').textContent,'');
});

test('151 standalone connector is visible without ChatGPT and copy/update require a click',async()=>{
 const f=fixture({version:'6.0.151',url:'https://chat.deepseek.com/chat',configured:true,onCall:(action,args)=>action==='local-mcp'?{phase:'off',notice:args.operation}:undefined});
 await flush();assert.equal(f.$('head').hidden,true);assert.equal(f.$('local').hidden,false);assert.deepEqual(f.calls,[]);
 for(const op of ['copy','update']){f.$('local-'+op).dispatch('click');await flush();assert.equal(f.calls.at(-1).action,'local-mcp');assert.equal(f.calls.at(-1).args.operation,op);}
 f.tab.url=initial;f.ui.sync();await flush();assert.equal(f.$('head').hidden,false);assert.equal(f.$('switch').checked,false);
 f.model.privateMode=true;f.ui.sync();assert.equal(f.document.querySelector('#home-access').hidden,true);
});

test('152 compact header, explicit connection choice, pending code and live disconnect',async()=>{
 let local={phase:'off'};
 const f=fixture({version:'6.0.152',configured:true,onCall:(action,args)=>{
  if(action!=='local-mcp')return;
  if(args.operation==='start')local={phase:'waiting',name:args.name,control:true};
  if(args.operation==='confirm')local={...local,phase:args.code==='123456'?'connected':'confirm',...(args.code==='123456'?{}:{error:'Проверьте код'})};
  if(args.operation==='stop')local={phase:'off'};
  return local;
 }}),$=f.$;
 await flush();
 const panel=f.document.querySelector('#home-access');
 assert.equal($('local').hidden,true);assert.equal($('choice').hidden,true);
 assert.equal($('hub').hidden,true);assert.equal($('switch').checked,false);
 $('toggle').dispatch('click');await flush();assert.equal($('choice').hidden,false);
 assert.equal($('local').hidden,true);assert.equal($('hub').hidden,false);
 $('app-mode').dispatch('click');assert.equal($('hub').hidden,true);assert.equal($('local').hidden,false);
 assert.equal($('local-code').hidden,true);assert.equal($('local-stop').hidden,true);
 $('local-start').dispatch('click');await flush();
 assert.equal(panel.dataset.phase,'waiting');assert.equal($('switch').checked,true);assert.equal($('choice').hidden,true);
 assert.equal($('local-start').hidden,true);assert.equal($('local-code').hidden,true);
 $('toggle').dispatch('click');assert.equal($('local').hidden,true);assert.equal($('choice').hidden,true);
 // Stop is available from the single compact switch itself.
 f.toggle();await flush();assert.equal(panel.dataset.phase,'off');assert.equal($('switch').checked,false);
 assert.equal(f.calls.filter(c=>c.action==='enable').length,0);
});

test('152 personal ChatGPT pending switch and permission flow are preserved',async()=>{
 const f=fixture({version:'6.0.152',configured:true}),$=f.$;await flush();
 f.toggle();await flush();assert.equal(f.document.querySelector('#home-access').dataset.phase,'waiting');
 assert.equal($('local').hidden,true);assert.equal($('choice').hidden,true);
 f.hooks.changed({phase:'confirm',aiId:'chat',scope:'room'});assert.equal($('pair').hidden,false);
 assert.equal(f.document.querySelector('#home-access').dataset.phase,'confirm');
 f.hooks.changed({phase:'connected',aiId:'chat',scope:'room',control:false,count:1,total:1});assert.equal($('permissions').hidden,false);
 assert.equal(f.document.querySelector('#home-access').dataset.phase,'connected');
 $('toggle').dispatch('click');assert.equal($('hub').hidden,true);assert.equal($('local').hidden,true);
 f.toggle();await flush();assert.equal($('switch').checked,false);
});

test('152 local-only view has one compact header and no misleading web AI names',async()=>{
 const f=fixture({version:'6.0.152',configured:true,url:'https://chat.deepseek.com/chat'}),$=f.$;await flush();
 assert.equal($('head').hidden,false);assert.equal($('local').hidden,true);assert.equal($('choice').hidden,true);
 $('toggle').dispatch('click');assert.equal($('local').hidden,false);assert.equal($('hub').hidden,true);
 assert.doesNotMatch($('model').textContent,/ChatGPT|DeepSeek|Gemini/);
 assert.equal($('local-advanced').open,false);
});

test('152 local code can be retried and only the native connected phase turns the switch green',async()=>{
 let native={phase:'off'};
 const f=fixture({version:'6.0.152',configured:true,onCall:(action,args)=>{
  if(action!=='local-mcp')return;
  if(args.operation==='start')native={phase:'waiting',control:true};
  if(args.operation==='confirm'){
   if(args.code==='234567')native={phase:'connected',control:true};
   else return {...native,error:'Проверьте код'};
  }
  return native;
 }}),$=f.$;
 await flush();$('toggle').dispatch('click');await flush();$('app-mode').dispatch('click');$('local-start').dispatch('click');await flush();
 native={phase:'confirm',control:true};
 $('toggle').dispatch('click');$('toggle').dispatch('click');await flush();
 assert.equal($('local-code').hidden,false);assert.equal($('local-confirm').disabled,true);
 $('local-code').value='123456';$('local-code').dispatch('input');$('local-confirm').dispatch('click');await flush();
 assert.equal(f.document.querySelector('#home-access').dataset.phase,'confirm');
 assert.match($('local-status').textContent,/Проверьте код/);
 $('local-code').value='234567';$('local-code').dispatch('input');$('local-confirm').dispatch('click');await flush();
 assert.equal(f.document.querySelector('#home-access').dataset.phase,'connected');
 assert.equal($('local-code').hidden,true);assert.equal($('local-stop').hidden,false);
 assert.match($('local-guide').textContent,/с подтверждением действий/);
});

test('154 web experiment only starts from explicit local panel action and preserves old connector',async()=>{
 const f=fixture({version:'6.0.154',configured:true,url:'https://chat.deepseek.com/a/chat/s/demo',onCall:(action,args)=>{
  if(action==='experiment-web'){assert.equal(args.aiId,'chat');assert.equal(args.operation,'start');assert.equal(args.text,'test note');return {phase:'done',notice:'Test answer'};}
 }});await flush();f.$('toggle').dispatch('click');await flush();
 assert.equal(f.$('experiment').hidden,false);assert.equal(f.calls.some(c=>c.action==='experiment-web'),false);
 f.$('experiment-task').value='test note';f.$('experiment-start').dispatch('click');await flush();
 assert.equal(f.$('experiment-status').textContent,'Test answer');
 const old=fixture({version:'6.0.153',configured:true,url:'https://chat.deepseek.com/a/chat/s/demo'});await flush();old.$('toggle').dispatch('click');await flush();
 assert.equal(old.$('experiment').hidden,true);
});