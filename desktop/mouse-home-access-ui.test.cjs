'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const createDOM=require('./testfixtures/mouse-account-dom.cjs');
const source=fs.readFileSync(require.resolve('./mouse/home-access.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const initial='https://chatgpt.com/g/g-foo/c/123e4567-e89b-12d3-a456-426614174000';

function fixture({platform='win32',privateMode=false,url=initial,onCall}={}){
 const document=createDOM();
 document.body.innerHTML='<section id="ai-chat-pane"><div id="ai-slot"><div class="empty"></div></div></section>';
 const slot=document.querySelector('#ai-slot');
 slot.before=panel=>{slot.parentElement.append(panel,slot);};
 const model={aiOpen:true,aiId:url?'chat':'',privateMode,locale:'ru',desktopId:'desk-1',state:{desktops:{items:[{id:'desk-1',name:'Моя комната'}]}}};
 const tab={id:'chat',lane:'side',url};
 const windows=[{id:'alpha',roomId:'desk-1',room:'Моя комната',title:'<img src="https://example.invalid/">',site:'example.org'},{id:'beta',roomId:'desk-2',room:'Работа',title:'Article',site:'research.example.org'}];
 const calls=[],hooks={};
 const N={platform,onHomeAccess:cb=>hooks.changed=cb,homeAccess:async(action,args)=>{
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

test('only a conversation in the desktop side panel can request access, even if an unsupported host mimics the chat URL',async()=>{
 for(const options of [{platform:'linux'},{privateMode:true},{url:'https://chatgpt.com.untrusted.invalid/c/some-id'},{url:'https://chatgpt.com@other.invalid/c/id'}]){
  const f=fixture(options);
  assert.equal(f.$('switch'),null);assert.deepEqual(f.calls,[]);
 }
 const f=fixture({url:''});
 assert.equal(f.$('switch').disabled,true);assert.equal(f.$('switch').checked,false);assert.equal(f.$('options').hidden,false);
 assert.equal(f.document.querySelector('input[value=room]').checked,true);
 f.$('setup').dispatch('click');await flush();assert.deepEqual(f.calls.map(call=>call.action),['setup']);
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
 assert.deepEqual(f.calls.at(-1),{action:'enable',args:{aiId:'chat',scope:'selected',locale:'ru',ids:['alpha']}});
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
 assert.ok(f.calls.every(call=>call.action==='state'));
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
 assert.ok(f.calls.every(call=>call.action==='state'));
});

test('the Home bridge is available only to the opted-in desktop shell main frame and never requests access on startup',async()=>{
 const preload=fs.readFileSync(require.resolve('./mouse-preload.cjs'),'utf8');
 for(const platform of ['win32','darwin','linux'])for(const isMainFrame of [true,false])for(const link of [true,false]){
  let native;
  const calls=[],listeners=new Map();
  const electron={
   contextBridge:{exposeInMainWorld:(key,api)=>{assert.equal(key,'MouseNative');native=api;}},
   ipcRenderer:{invoke:async(...args)=>{calls.push(args);},on:(key,cb)=>listeners.set(key,cb),
    removeListener:(key,cb)=>{assert.equal(listeners.get(key),cb);listeners.delete(key);}}
  };
  vm.runInNewContext(preload,{require:name=>{assert.equal(name,'electron');return electron;},
   process:{platform,arch:'x64',isMainFrame,argv:link?['--mouse-home-link']:[]}});
  assert.deepEqual(calls,[]);assert.equal(listeners.size,0);
  if(!isMainFrame||!link||platform==='linux'){
   assert.equal(native?.homeAccess,undefined);assert.equal(native?.onHomeAccess,undefined);continue;
  }
  const unsubscribe=native.onHomeAccess(()=>{});
  assert.ok(listeners.has('mouse:home-access-state'));
  await native.homeAccess('available');
  assert.deepEqual(calls,[['mouse:home-access','available',undefined]]);
  unsubscribe();assert.equal(listeners.size,0);
 }
});
