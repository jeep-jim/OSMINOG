'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const createDOM=require('./testfixtures/mouse-account-dom.cjs');
const source=fs.readFileSync(require.resolve('./mouse/home-access.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const initial='https://chatgpt.com/g/g-foo/c/123e4567-e89b-12d3-a456-426614174000';

function fixture({platform='darwin',privateMode=false,url=initial,onCall,configured,api,version}={}){
 const document=createDOM();
 document.body.innerHTML='<section id="ai-chat-pane"><div id="ai-slot"><div class="empty"></div></div></section>';
 const slot=document.querySelector('#ai-slot');
 slot.before=panel=>{slot.parentElement.append(panel,slot);};
 const model={aiOpen:true,aiId:url?'chat':'',privateMode,locale:'ru',desktopId:'desk-1',state:{desktops:{items:[{id:'desk-1',name:'Моя комната'}]}}};
 model.homeConnectorConfigured=configured;model.homeAPIAvailable=api;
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

function apiFixture(options={}){
 return fixture({url:'',api:true,configured:false,...options,onCall:async(action,args)=>{
  const override=await options.onCall?.(action,args);
  if(override!==undefined)return override;
  if(action==='enableAPI')return {phase:'connected',aiId:args.aiId,api:true,provider:args.provider,
   scope:args.scope,ids:args.ids,control:args.control,count:5,total:11};
  if(action==='askAPI')return {answer:'<img src="https://invalid.example/"> synthetic answer'};
 }});
}

test('an unenrolled Mac can deliberately open a separate API chat only in the launcher or an allowed provider',async()=>{
 for(const options of [{url:'https://claude.ai.evil.invalid/'},{url:'http://chatgpt.com/c/example'},{url:'blob:https://claude.ai/chat/demo'},
  {url:'https://fake@chat.deepseek.com/'},{url:'https://example.org/'},{api:false},{platform:'win32'},{privateMode:true}]){
  const f=apiFixture(options);
  assert.equal(f.$('api-open'),null);
  assert.deepEqual(f.calls.filter(c=>c.action!=='hub-state'),[]);
 }
 for(const [url,id] of [['','openai'],[initial,'openai'],['https://claude.ai/chat/demo','claude'],
   ['https://gemini.google.com/app','gemini'],['https://chat.deepseek.com/','deepseek'],
   ['https://alice.yandex.ru/','alice'],['https://alisa.yandex.ru/','alice']]){
  const f=apiFixture({url});await flush();
  assert.equal(f.$('head').hidden,true);assert.equal(f.$('switch').disabled,true);
  assert.equal(f.$('api-open').hidden,false);
  f.$('api-open').dispatch('click');
  assert.equal(f.$('provider').value,id);
  assert.equal(f.$('api-key').type,'password');
  assert.equal(f.$('api-key').getAttribute('autocomplete'),'off');
  assert.equal(f.$('api-config').hidden,false);
  assert.equal(f.$('folder').hidden,id!=='alice');
  assert.equal(f.$('api-connect').disabled,true);
  assert.match(f.$('billing').textContent,/плату/);
  f.$('api-key').value='synthetic-fixture';f.$('api-key').dispatch('input');
  f.$('api-back').dispatch('click');
  assert.equal(f.$('api-key').value,'');
  assert.deepEqual(f.calls.filter(c=>c.action!=='hub-state'),[]);
 }
});

test('API key enters only the trusted enable call, answers stay literal, and disconnect erases form and history',async()=>{
 const f=apiFixture();
 f.$('api-open').dispatch('click');
 f.$('api-key').value='synthetic-fixture';f.$('provider').value='alice';f.$('provider').dispatch('change');
 assert.equal(f.$('api-key').value,'');
 f.$('api-key').value='synthetic-fixture';f.$('api-key').dispatch('input');
 assert.equal(f.$('api-connect').disabled,true);
 f.$('folder').value='test-folder';f.$('folder').dispatch('input');
 f.$('model').value='not a model';f.$('model').dispatch('input');
 assert.equal(f.$('api-connect').disabled,true);
 f.$('model').value='fixture-model';f.$('model').dispatch('input');
 f.$('control').checked=true;f.$('control').dispatch('change');
 assert.equal(f.$('api-connect').disabled,false);
 f.$('api-connect').dispatch('click');await flush();
 assert.equal(f.$('api-key').value,'');assert.equal(f.$('folder').value,'');assert.equal(f.$('model').value,'');
 assert.equal(f.$('api-chat').hidden,false);assert.equal(f.$('switch').checked,true);
 assert.equal(f.$('count').textContent,'5 из 11');assert.equal(f.$('pair').hidden,true);
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].action,'enableAPI');
 assert.equal(f.calls[0].args.control,true);assert.equal(f.calls[0].args.provider,'alice');
 assert.equal(f.calls[0].args.model,'fixture-model');assert.equal(f.calls[0].args.folder,'test-folder');
 f.$('text').value='test question';f.$('text').dispatch('input');f.$('send').dispatch('click');await flush();
 assert.deepEqual(f.calls[1],{action:'askAPI',args:{aiId:'',text:'test question'}});
 assert.equal(f.$('log').querySelector('img'),null);
 assert.match(f.$('log').textContent,/synthetic answer/);
 f.$('text').value='draft';f.toggle();await flush();
 assert.deepEqual(f.calls[2],{action:'disable',args:{aiId:''}});
 assert.equal(f.$('text').value,'');assert.equal(f.$('log').textContent,'');assert.equal(f.$('control').checked,false);
 assert.equal(f.$('api-chat').hidden,true);assert.equal(f.$('head').hidden,true);
});

test('API mode with no connector never shows late answers after a receiver change',async()=>{
 for(const change of [f=>{f.tab.url='https://chatgpt.com/c/another';},f=>{f.model.aiOpen=false;},f=>{f.model.desktopId='desk-2';},
   f=>{f.tab.url='https://chat.deepseek.com/';},f=>{f.model.privateMode=true;}]){
  let finish;
  const f=apiFixture({url:initial,configured:false,onCall:action=>action==='askAPI'?new Promise(resolve=>{finish=resolve;}):undefined});
  await flush();assert.equal(f.$('head').hidden,true);
  f.$('api-open').dispatch('click');
  assert.equal(f.$('head').hidden,true);
  f.$('api-key').value='synthetic-fixture';f.$('api-key').dispatch('input');f.$('api-connect').dispatch('click');
  await flush();f.$('text').value='hello';f.$('text').dispatch('input');
  f.$('text').dispatch('keydown',{key:'Enter',preventDefault(){}});await flush();
  assert.equal(f.$('send').disabled,true);change(f);f.ui.sync();
  finish({answer:'stale reply'});await flush();
  assert.equal(f.$('log').textContent,'');assert.equal(f.$('api-key').value,'');
  assert.deepEqual(f.calls.filter(c=>c.action==='disable'),[{action:'disable',args:{aiId:'chat'}}]);
 }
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
test('Mac website flow requires a user choice, a preview and a separate insertion, then clears on lock',async()=>{
 const f=fixture({version:'6.0.70',api:true,configured:false,url:'https://chat.deepseek.com/a/chat/s/receiver',onCall(action){
  if(action==='draft-list')return{windows:[{id:'page',site:'example.org',title:'Own page',room:'Test'}]};
  if(action==='draft-prepare')return{preview:'<test>Only this window',recipient:'chat.deepseek.com'};
  if(action==='draft-insert')return{inserted:true};
 }});
 await flush();assert.equal(f.$('snapshot').hidden,false);
 f.$('snapshot-toggle').dispatch('click');await flush();
 assert.equal(f.$('inspect').disabled,true);
 f.$('source').value='page';f.$('source').dispatch('change');f.$('inspect').dispatch('click');await flush();
 assert.deepEqual(f.calls.filter(c=>c.action!=='hub-state').map(c=>c.action),['draft-list','draft-prepare']);
 assert.equal(f.$('preview').value,'<test>Only this window');
 assert.match(f.$('notice').textContent,/chat.deepseek.com/);
 f.$('insert').dispatch('click');await flush();assert.equal(f.$('insert').hidden,true);
 assert.equal(f.$('act').hidden,true);
 f.hooks.changed({phase:'off',draft:true,clear:true});
 assert.equal(f.$('preview').value,'');assert.equal(f.$('snapshot-box').hidden,true);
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
 for(const id of ['snapshot','api-open','setup','rights'])assert.equal($(id).hidden,true,id);
 $('api-open').dispatch('click');$('snapshot-toggle').dispatch('click');$('setup').dispatch('click');
 assert.equal($('api-config').hidden,true);
 assert.ok(f.calls.every(c=>['state','hub-state'].includes(c.action)));
 f.toggle();await flush();assert.equal(f.calls.at(-1).args.control,false);
 f.hooks.changed({phase:'connected',aiId:'chat',count:2,total:2,control:false,scope:'room'});
 assert.equal($('quick').hidden,true);
 $('toggle').dispatch('click');await flush();assert.equal($('rights').hidden,false);
 f.toggle();await flush();$('toggle').dispatch('click');await flush();
 assert.equal($('setup').hidden,true);assert.equal($('snapshot').hidden,true);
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
test('fallback for a provider without the connector has no peer or preselected window',async()=>{
 const f=fixture({version:'6.0.72',api:true,configured:true,url:'https://chat.deepseek.com/a/chat/s/fixture',
  onCall:action=>action==='draft-list'?{windows:[{id:'site',room:'Room',site:'example.test'}]}:undefined});
 await flush();assert.equal(f.$('talk'),null);assert.equal(f.$('snapshot').hidden,false);
 f.$('snapshot-toggle').dispatch('click');await flush();
 assert.equal(f.$('inspect').disabled,true);assert.equal(f.$('source').value,'');
 assert.deepEqual(f.calls.map(x=>x.action),['draft-list']);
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
test('73 API, draft handoff, read only and older shells never send an unlimited request',async()=>{
 const f=apiFixture({version:'6.0.73'}),$=f.$;
 $('api-open').dispatch('click');$('control').checked=true;$('control').dispatch('change');
 assert.equal($('unlimited-choice').hidden,true);assert.equal($('unlimited').disabled,true);
 $('unlimited').checked=true;
 $('api-key').value='synthetic-fixture';$('api-key').dispatch('input');$('api-connect').dispatch('click');await flush();
 assert.equal(f.calls.at(-1).action,'enableAPI');assert.equal(f.calls.at(-1).args.minutes,5);
 assert.equal('unlimited' in f.calls.at(-1).args,false);
 const g=fixture({version:'6.0.73',api:true,configured:true,url:'https://chat.deepseek.com/a/chat/s/fixture'});
 await flush();g.$('unlimited').checked=true;g.$('snapshot-toggle').dispatch('click');await flush();
 assert.equal(g.calls.at(-1).action,'draft-list');assert.equal('unlimited' in g.calls.at(-1).args,false);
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
 assert.equal(f.$('api-open').hidden,true);assert.equal(f.$('snapshot').hidden,true);
 f.$('control').checked=true;f.$('control').dispatch('change');assert.equal(f.$('unlimited-choice').hidden,false);
 f.toggle();await flush();assert.equal(f.$('switch').checked,true);
 f.model.homeAccessEnabled=false;f.ui.sync();await flush();
 assert.equal(panel.hidden,true);assert.equal(f.ui.reveal(),false);
 assert.equal(f.calls.at(-1).action,'disable');
 f.model.homeAccessEnabled=true;f.ui.sync();await flush();assert.equal(f.ui.reveal(),true);
 assert.equal(panel.hidden,false);assert.equal(f.$('switch').checked,false);assert.equal(f.$('control').checked,false);
 assert.equal(f.calls.filter(x=>x.action==='enable').length,1);
});
test('an ordinary profile can start from Settings without enrollment, automatic reads, a personal endpoint or an API key',async()=>{
 for(const url of ['',initial,'https://chat.deepseek.com/a/chat/s/test']){
  const f=fixture({version:'6.0.75',configured:false,api:true,url});
  f.model.homeAccessEnabled=true;
  assert.equal(f.ui.reveal(),true);
  assert.equal(f.$('head').hidden,false);assert.equal(f.$('status').textContent,'Подключить ИИ к Дому');
  assert.equal(f.$('api-open').hidden,false);assert.equal(f.$('switch').checked,false);
  assert.equal(f.$('snapshot').hidden,!url);assert.equal(f.$('scopes').hidden,true);
  assert.deepEqual(f.calls.filter(c=>c.action!=='hub-state'),[]);
  f.$('api-open').dispatch('click');assert.equal(f.$('api-config').hidden,false);
  assert.equal(f.$('api-key').value,'');assert.equal(f.$('api-connect').disabled,true);
  f.$('api-key').value='not-a-secret';f.model.homeAccessEnabled=false;f.ui.sync();
  assert.equal(f.$('api-key').value,'');assert.deepEqual(f.calls.filter(c=>c.action!=='hub-state'),[]);
 }
});

test('77 web ChatGPT room preview needs explicit choice and insertion, never inherits single-window controls or follows rooms',async()=>{
 const f=fixture({version:'6.0.77',configured:false,api:true,onCall(action){
  if(action==='draft-list')return {windows:[
   {id:'a',site:'a.test',roomId:'desk-1',placed:true},{id:'b',site:'b.test',roomId:'desk-1',placed:true},
   {id:'out',site:'out.test',roomId:'desk-1',placed:false},{id:'other',site:'other.test',roomId:'desk-2',placed:true}
  ]};
  if(action==='draft-prepare')return {preview:'A + B',recipient:'chatgpt.com',truncated:true};
  if(action==='draft-insert')return {inserted:true};
 }});
 f.model.homeAccessEnabled=true;f.model.state.followPanel=true;
 assert.ok(f.ui.reveal());assert.equal(f.calls.filter(c=>c.action!=='hub-state').length,0);
 const $=f.$;
 assert.match($('snapshot-toggle').textContent,/комнаты/);
 $('snapshot-toggle').dispatch('click');await flush();
 assert.equal($('inspect').disabled,true);
 const room=$('source').children.find(o=>o.textContent.includes('Текущая комната'));
 assert.match(room.textContent,/2$/);
 $('allow').checked=true;$('source').value=room.value;$('source').dispatch('change');
 assert.equal($('allow').checked,false);assert.equal($('allow').disabled,true);
 assert.deepEqual(f.calls.filter(c=>c.action!=='hub-state').map(c=>c.action),['draft-list']);
 $('inspect').dispatch('click');await flush();
 assert.deepEqual(f.calls.at(-1),{action:'draft-prepare',args:{aiId:'chat',receiver:initial,locale:'ru',
  scope:'room',ids:['a','b'],roomId:'desk-1',control:false}});
 assert.equal($('preview').value,'A + B');assert.match($('notice').textContent,/сокращена/);
 $('insert').dispatch('click');await flush();
 assert.equal($('act').hidden,true);assert.equal($('insert').hidden,true);
 assert.deepEqual(f.calls.filter(c=>c.action!=='hub-state').map(c=>c.action),['draft-list','draft-prepare','draft-insert']);
 f.model.desktopId='desk-2';f.ui.sync();await flush();
 assert.equal($('preview').value,'');assert.equal(f.calls.filter(c=>c.action==='draft-stop').length,1);
 const enrolled=fixture({version:'6.0.77',configured:true,api:true});await flush();
 enrolled.ui.reveal();
 assert.equal(enrolled.$('switch').hidden,false);assert.equal(enrolled.$('snapshot').hidden,true);
});
async function homeControl76(){
 const f=fixture({version:'6.0.76',api:true,configured:true});
 await flush();f.$('toggle').dispatch('click');await flush();
 return f;
}
function setChoice($,name,checked=true){
 const field=$(name);
 assert.equal(field.disabled,false,name);
 field.checked=checked;field.dispatch('change');
}
test('76 session actions need a separate opt-in, disclose consequences, preserve duration and stop',async()=>{
 const f=await homeControl76(),$=f.$;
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
test('76 API providers support timed session consent, but no stale opt-in crosses provider changes or drafts',async()=>{
 const f=apiFixture({version:'6.0.76',onCall(action,args){
  if(action==='enableAPI')return {phase:'connected',aiId:'',scope:args.scope,api:true,provider:args.provider,control:args.control,mode:args.mode,minutes:args.minutes,expiresAt:Date.now()+300000};
 }}),$=f.$;
 $('api-open').dispatch('click');setChoice($,'control');setChoice($,'session');
 assert.equal($('unlimited-choice').hidden,true);
 assert.doesNotMatch($('control-note').textContent,/диалог двух ИИ/);
 $('provider').value='deepseek';$('provider').dispatch('change');
 assert.equal($('session').checked,false);assert.equal($('control').checked,false);
 setChoice($,'control');setChoice($,'session');
 $('api-key').value='synthetic-fixture';$('api-key').dispatch('input');$('api-connect').dispatch('click');await flush();
 assert.equal(f.calls.at(-1).action,'enableAPI');assert.equal(f.calls.at(-1).args.mode,'session');
 assert.equal(f.calls.at(-1).args.minutes,5);assert.equal('unlimited' in f.calls.at(-1).args,false);
 assert.match($('api-state').textContent,/Без повторных подтверждений/);
 assert.equal($('stop').hidden,false);
 $('stop').dispatch('click');await flush();
 assert.equal($('session').checked,false);assert.equal($('switch').checked,false);
 const g=fixture({version:'6.0.76',api:true,configured:false,url:'https://chat.deepseek.com/a/chat/s/receiver'});
 await flush();assert.equal(g.$('session-choice').hidden,true);
 g.$('snapshot-toggle').dispatch('click');await flush();
 assert.equal(g.calls.at(-1).action,'draft-list');
 assert.equal('mode' in g.calls.at(-1).args,false);
});

test('77 Direct ChatGPT signs in separately, needs an explicit scope grant and returns to the original web chat',async()=>{
 for(const configured of [false,true]){
  const f=fixture({version:'6.0.77',url:'https://chatgpt.com/',configured,api:true,onCall:async(action,args)=>{
   if(action==='plan-accounts')return {accounts:[]};
   if(action==='plan-login')return {id:'local',accounts:[{id:'local',label:'ChatGPT A',signedIn:true,connected:true}]};
   if(action==='plan-models')return {models:[{id:'model',label:'Model'}]};
   if(action==='enableAPI')return {phase:'connected',api:true,...args};
  }});
  f.model.homeAccessEnabled=true;await flush();
  const $=f.$;
  $('toggle').dispatch('click');await flush();
  assert.equal($('plan-open').hidden,false);
  $('plan-open').dispatch('click');await flush();
  assert.equal($('api-key').hidden,true);assert.equal($('plan-grant').hidden,true);
  assert.equal($('plan-login').hidden,false);assert.equal($('plan').hidden,false);
  $('plan-login').dispatch('click');await flush();
  assert.equal($('plan-grant').hidden,false);
  assert.equal($('plan-switch').checked,false);assert.equal($('plan-switch').disabled,false);
  assert.equal(f.calls.some(c=>c.action==='enable'||c.action==='enableAPI'),false);
  $('plan-switch').checked=true;$('plan-switch').dispatch('change');await flush();
  const last=f.calls.at(-1);assert.equal(last.action,'enableAPI');
  assert.equal(last.args.account,'local');assert.equal(last.args.provider,'chatgpt');
  assert.equal(last.args.model,'model');assert.equal(last.args.scope,'room');assert.equal(last.args.control,false);
  assert.equal('key' in last.args,false);assert.equal($('api-chat').hidden,false);assert.equal($('switch').checked,true);
  $('api-back').dispatch('click');await flush();
  assert.equal(f.calls.at(-1).action,'disable');assert.equal($('api-chat').hidden,true);
  assert.equal(f.tab.url,'https://chatgpt.com/');
 }
});

test('77 a signed-in account can be disconnected without plan permission',async()=>{
 const f=fixture({version:'6.0.77',url:'https://chatgpt.com/',configured:false,api:true,onCall:async action=>{
  if(action==='plan-accounts')return {accounts:[{id:'local',label:'Test',signedIn:true,connected:false}]};
  if(action==='plan-logout')return {accounts:[{id:'local',label:'Test',signedIn:false,connected:false}]};
 }});
 const $=f.$;await flush();$('toggle').dispatch('click');await flush();$('plan-open').dispatch('click');await flush();
 assert.equal($('plan-grant').hidden,true);
 assert.equal($('plan-logout').disabled,false);
 $('plan-logout').dispatch('click');await flush();
 assert.equal(f.calls.at(-1).action,'plan-logout');assert.equal($('plan-logout').disabled,true);
 assert.equal(f.calls.some(c=>c.action==='plan-models'||c.action==='enableAPI'),false);
});
test('77 new room refreshes models before grant and a rejected grant never opens the API key form',async()=>{
 const f=fixture({version:'6.0.77',url:'https://chatgpt.com/',configured:false,api:true,onCall:async action=>{
  if(action==='plan-accounts')return {accounts:[{id:'local',label:'Test',signedIn:true,connected:true}]};
  if(action==='plan-models')return {models:[{id:'model',label:'Model'}]};
  if(action==='enableAPI')return {phase:'error',api:true,error:'Choose again'};
 }});
 const $=f.$;await flush();$('toggle').dispatch('click');await flush();$('plan-open').dispatch('click');await flush();
 f.model.state.followPanel=true;f.model.desktopId='desk-3';f.ui.sync();await flush();
 assert.equal(f.calls.filter(c=>c.action==='plan-models').length,2);
 assert.equal($('plan-switch').disabled,false);
 $('plan-switch').checked=true;$('plan-switch').dispatch('change');await flush();
 assert.equal(f.calls.at(-1).action,'enableAPI');assert.equal($('api-config').hidden,true);
 assert.equal($('plan-open').hidden,false);assert.equal($('error').textContent,'Choose again');
});

test('78 permission details reflect the locked native selection and remain inspectable before and after pairing',async()=>{
 const f=fixture({version:'6.0.78',api:true,configured:true}),$=f.$;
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

test('78 active summary covers read-only, timer, session and direct API, without toggling any controls',async()=>{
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
 const f=fixture({version:'6.0.78',url:'https://chatgpt.com/',configured:false,api:true,onCall:async(action,args)=>{
   if(action==='plan-accounts')return {accounts:[{id:'a',label:'A',signedIn:true,connected:true}]};
   if(action==='plan-models')return {models:[{id:'model',label:'Model'}]};
   if(action==='enableAPI')return {phase:'connected',api:true,...args};
 }});
 await flush();const $=f.$;
 $('toggle').dispatch('click');await flush();$('plan-open').dispatch('click');await flush();
 $('plan-switch').checked=true;$('plan-switch').dispatch('change');await flush();
 $('toggle').dispatch('click');await flush();
 assert.equal($('api-chat').hidden,false);assert.equal($('api-key').hidden,true);
 assert.equal($('permissions').hidden,false);assert.match($('permissions').textContent,/Моя комната/);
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

test('81 only an active web session can offer Telegram auto-replies, with no implicit peer',async()=>{
 const f=fixture({version:'6.0.82'}),$=f.$;await flush();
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
 api.$('toggle').dispatch('click');api.$('api-open').dispatch('click');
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

test('82 an existing ChatGPT conversation never offers a separate login or starts it on a hidden click',async()=>{
 for(const configured of [true,false]){
  const f=fixture({version:'6.0.82',api:true,configured});
  await flush();f.$('toggle').dispatch('click');await flush();
  assert.equal(f.$('plan-open').hidden,true);
  f.$('plan-open').dispatch('click');f.$('plan-login').dispatch('click');await flush();
  assert.ok(!f.calls.some(c=>c.action.startsWith('plan-')));
  assert.equal(f.tab.url,initial);
  if(configured){
   assert.match(f.$('help').textContent,/@Mouse дай код подключения/);
   f.toggle();await flush();assert.equal(f.calls.at(-1).action,'enable');
   assert.equal(f.$('command').textContent,'@Mouse дай код подключения');
  }
 }
});
test('82 one explicit login, no duplicate after returning, model retry does not open a browser or grant access',async()=>{
 let finish,count=0;
 const f=fixture({version:'6.0.82',url:'',api:true,configured:false,onCall:async action=>{
  if(action==='plan-accounts')return {accounts:[]};
  if(action==='plan-login')return new Promise(resolve=>finish=resolve);
  if(action==='plan-models'&&++count===1)return {accounts:[{id:'a',label:'Local',connected:true,signedIn:true}],id:'a',error:'Model service unavailable'};
  if(action==='plan-models')return {models:[{id:'m',label:'Model'}]};
 }});
 const $=f.$;await flush();assert.equal($('plan-open').hidden,false);
 $('plan-open').dispatch('click');await flush();
 assert.equal($('plan-login').hidden,false);assert.match($('plan-working').textContent,/системный браузер/);
 $('plan-login').dispatch('click');$('plan-login').dispatch('click');await flush();
 assert.equal($('plan-login').hidden,true);assert.match($('plan-working').textContent,/вернитесь в Mouse/);
 assert.equal($('plan-usage').hidden,true);
 f.ui.sync();finish({accounts:[{id:'a',label:'Local',connected:true,signedIn:true}],id:'a'});await flush();
 assert.equal($('plan-login').hidden,true);assert.equal($('plan-reload').hidden,false);
 assert.equal($('plan-warning').textContent,'Model service unavailable');
 assert.equal(count,1);assert.equal($('plan-grant').hidden,true);
 $('plan-reload').dispatch('click');await flush();$('plan-login').dispatch('click');await flush();
 assert.equal(count,2);assert.equal(f.calls.filter(c=>c.action==='plan-login').length,1);
 assert.match($('plan-working').textContent,/Вход выполнен.*Показать мой Дом ИИ/);
 assert.equal($('plan-login').hidden,true);assert.equal($('plan-reload').hidden,true);
 assert.equal($('plan-warning').hidden,true);assert.equal($('plan-switch').checked,false);
 assert.ok(!f.calls.some(c=>c.action==='enableAPI'||c.action==='enable'));
});
test('82 an unconfirmed login remains explicit, Back clears a pending retry and old status',async()=>{
 const f=fixture({version:'6.0.82',url:'',api:true,configured:true,onCall:async action=>{
  if(action==='plan-accounts')return {accounts:[]};
  if(action==='plan-login')return {error:'Try again',retry:true};
 }});
 const $=f.$;await flush();$('plan-open').dispatch('click');await flush();
 $('plan-login').dispatch('click');await flush();f.ui.sync();
 assert.equal($('plan-warning').textContent,'Try again');assert.equal($('plan-warning').hidden,false);
 assert.equal($('plan-login').hidden,false);assert.equal($('plan-grant').hidden,true);
 $('api-back').dispatch('click');await flush();
 assert.equal(f.calls.at(-1).action,'plan-cancel');
 assert.equal(f.calls.filter(c=>c.action==='plan-login').length,1);
 assert.equal($('plan-warning').textContent,'');
});

test('82 Chromium keeps the active chat on the page and isolates the optional plan on the launcher',
 {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>host.close());
 const page=await host.newPage({viewport:{width:272,height:610}});
 await page.route('**/*',route=>route.abort());
 await page.setContent(`<!doctype html><style>
  *{box-sizing:border-box} [hidden]{display:none!important}
  body{margin:0;font:12px sans-serif;--text:#cbd5e1;--bg:#1b2636;--line:#567;--accent:#adcfff;--muted:#abc;background:var(--bg)}
  #ai-chat-pane{display:flex;flex-direction:column;height:610px}button{font:inherit}
  </style><section id=ai-chat-pane><div id=ai-slot><div class=empty></div></div></section>`);
 await page.addStyleTag({content:fs.readFileSync(require.resolve('./mouse/home-access.css'),'utf8')});
 await page.addScriptTag({content:source});
 await page.evaluate(url=>{
  const tab={id:'chat',lane:'side',url},calls=window.planCalls=[];
  const model={aiOpen:true,aiId:tab.id,locale:'ru',desktopId:'desk-1',homeAPIAvailable:true,homeConnectorConfigured:true,state:{desktops:{items:[]}}};
  const N={platform:'darwin',version:'6.0.82',onHomeAccess:()=>{},homeAccess:async action=>{
   calls.push(action);
   if(action==='plan-accounts')return {accounts:[]};
   if(action==='plan-login')return {id:'profile',accounts:[{id:'profile',label:'Test',connected:true,signedIn:true}]};
   if(action==='plan-models')return {models:[{id:'m',label:'Model'}]};
   return {phase:'off',windows:[]};
  }};
  const ui=window.createMouseHomeAccess({N,model,selected:()=>model.aiId?tab:null,layout(){}});
  ui.sync();window.goToLauncher=()=>{model.aiId='';ui.sync();};
 },initial);
 const ui=id=>page.locator('#home-access-'+id);
 await ui('toggle').click();
 assert.equal(await ui('plan-open').isVisible(),false);
 assert.match(await ui('help').innerText(),/@Mouse/);
 await page.evaluate(()=>window.goToLauncher());
 await ui('plan-open').click();
 await ui('plan-login').waitFor({state:'visible'});
 assert.match(await ui('plan-working').innerText(),/системный браузер/);
 await ui('plan-login').click();
 await ui('plan-switch').waitFor({state:'visible'});
 assert.match(await ui('plan-working').innerText(),/Вход выполнен/);
 assert.equal(await ui('plan-login').isVisible(),false);
 assert.equal(await ui('plan-switch').isChecked(),false);
 assert.equal(await ui('options').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 assert.deepEqual(await page.evaluate(()=>window.planCalls.filter(n=>/^plan-|^enable/.test(n))),['plan-accounts','plan-login','plan-models']);
});

test('85 keeps direct setup and existing Telegram controls alongside optional voice recognition',async()=>{
 const fresh=fixture({version:'6.0.85',url:'',api:true,configured:false});
 await flush();
 assert.equal(fresh.$('plan-open').hidden,false);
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

test('92 the visible Home switch and one disclosure preserve pairing and progress without peer forms',async()=>{
 const f=fixture({version:'6.0.92'});await flush();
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
