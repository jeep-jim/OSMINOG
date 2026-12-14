'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),createDOM=require('./testfixtures/mouse-account-dom.cjs');
const source=fs.readFileSync(path.join(__dirname,'mouse/account-ui.js'),'utf8'),deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{resolve,reject,promise};},tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture({state={phase:'guest',available:true},account}={}){
 const document=createDOM();document.body.innerHTML='<section id="account"></section>';const model={locale:'ru',privateMode:false},calls=[],events=new Map();let emit,controlClosed;
 const N={account:async(action,payload)=>{calls.push({action,payload});return account?account(action,payload):state;},onAccount:fn=>emit=fn,onControlClosed:fn=>controlClosed=fn,profile:async()=>({})};
 const context={document,Intl,Date,setTimeout,clearTimeout,addEventListener(type,fn){if(!events.has(type))events.set(type,new Set());events.get(type).add(fn);},removeEventListener(type,fn){events.get(type)?.delete(fn);}};vm.createContext(context);vm.runInContext(source,context);const ui=context.createMouseAccountUI({N,model,container:document.querySelector('#account'),status(){}});
 return{ui,document,model,calls,context,emit:value=>emit(value),controlClosed:()=>controlClosed(),event:type=>{for(const fn of events.get(type)||[])fn({type});},$:s=>document.querySelector(s),click:s=>document.querySelector(s).onclick(),submit:s=>document.querySelector(s).onsubmit({preventDefault(){}})};
}
test('Mouse ID is optional and an unconfigured server never pretends login or sync works',async()=>{
 const f=fixture({state:{phase:'guest',available:false}});await f.ui.open();assert.equal(f.$('#mouse-account-intro').hidden,false);assert.equal(f.$('[data-account-mode="login"]').disabled,true);assert.match(f.$('#mouse-account-notice').textContent,/недоступен/);assert.equal(f.$('#mouse-sync-now').hidden,true);assert.match(f.$('#mouse-sync-exclusions').textContent,/Файлы, снимки, тексты страниц, cookie и пароли сайтов/);assert.equal(f.calls.length,1);
});
test('a completed native state read removes the loading notice and enables optional sign-in',async()=>{
 const response=deferred(),f=fixture({account:()=>response.promise}),opened=f.ui.open();
 assert.equal(f.$('#mouse-account-notice').hidden,false);assert.equal(f.$('#mouse-account-notice').textContent,'Проверяем Mouse ID…');assert.equal(f.$('[data-account-mode="login"]').disabled,true);
 response.resolve({phase:'guest',available:true});await opened;
 assert.equal(f.$('#mouse-account-notice').hidden,true);assert.equal(f.$('#mouse-account-notice').textContent,'');assert.equal(f.$('[data-account-mode="login"]').disabled,false);assert.equal(f.$('#mouse-account-intro').hidden,false);
});
test('registration validates a long password and requires matching confirmation before native IPC',async()=>{
 const f=fixture();await f.ui.open();f.click('[data-account-mode="register"]');f.$('#mouse-register-name').value='Лиса';f.$('#mouse-register-password').value='short';f.$('#mouse-register-confirm').value='short';f.submit('#mouse-account-register');assert.equal(f.calls.length,1);assert.match(f.$('#mouse-account-notice').textContent,/15 до 128/);
 f.$('#mouse-register-password').value='long phrase for Mouse';f.$('#mouse-register-confirm').value='another phrase for Mouse';f.submit('#mouse-account-register');assert.equal(f.calls.length,1);assert.match(f.$('#mouse-account-notice').textContent,/не совпадают/);
});
test('registration clears passwords before IPC and sends only the name and password; recovery is shown until acknowledgement',async()=>{
 const response=deferred();const f=fixture({account:(action)=>action==='register'?response.promise:{phase:'guest',available:true}});await f.ui.open();f.click('[data-account-mode="register"]');f.$('#mouse-register-name').value='First Mouse';f.$('#mouse-register-password').value=f.$('#mouse-register-confirm').value='long password phrase';f.submit('#mouse-account-register');assert.equal(f.$('#mouse-register-password').value,'');assert.equal(f.$('#mouse-register-confirm').value,'');assert.deepEqual(Object.keys(f.calls.at(-1).payload).sort(),['name','password']);assert.equal(f.calls.at(-1).payload.accountId,undefined);
 const key='one-time-recovery-key-with-more-than-24-characters';response.resolve({state:{phase:'authenticated',available:true,accountId:2,recoveryPending:true},recoveryKey:key});await tick();assert.equal(f.$('#mouse-account-recovery').hidden,false);assert.equal(f.$('#mouse-recovery-key').textContent,key);assert.equal(f.$('#mouse-account-details').hidden,true);await f.click('#mouse-recovery-ack');assert.equal(f.calls.at(-1).action,'ack-recovery');assert.equal(f.$('#mouse-recovery-key').textContent,'');
});
test('hiding during login preserves the number, clears the password and never reopens for a late reply',async()=>{
 const response=deferred(),f=fixture({account:action=>action==='login'?response.promise:{phase:'guest',available:true}});await f.ui.open();f.click('[data-account-mode="login"]');f.$('#mouse-login-id').value='2';f.$('#mouse-login-password').value='long password phrase';f.submit('#mouse-account-login');f.ui.close();assert.equal(f.calls.at(-1).action,'login');assert.equal(f.$('#mouse-login-password').value,'');assert.equal(f.$('#mouse-login-id').value,'2');response.resolve({phase:'authenticated',available:true,accountId:2});await tick();assert.equal(f.$('#account').hidden,true);assert.equal(f.ui.isOpen(),false);assert.equal(f.$('#mouse-recovery-key').textContent,'');
 await f.ui.open();assert.equal(f.$('#mouse-account-login').hidden,false);assert.equal(f.$('#mouse-login-id').value,'2');assert.equal(f.$('#mouse-login-password').value,'');
});

test('recovery survives hiding through native state and Copy or TXT never acknowledge it',async()=>{
 const key='fixture-recovery-code-with-more-than-24-characters';let state={phase:'authenticated',available:true,accountId:9,recoveryPending:true,recoveryKey:key};
 const f=fixture({account:async action=>{if(action==='copy-recovery'||action==='download-recovery')return{ok:true};if(action==='ack-recovery')state={...state,recoveryPending:false,recoveryKey:undefined};return state;}});await f.ui.open();
 await f.click('#mouse-recovery-copy');assert.equal(f.$('#mouse-recovery-feedback').textContent,'Скопировано');assert.equal(f.$('#mouse-recovery-feedback').hidden,false);assert.equal(f.$('#mouse-recovery-key').textContent,key);
 await f.click('#mouse-recovery-download');assert.equal(f.$('#mouse-recovery-feedback').textContent,'Файл сохранён в загрузки');assert.equal(f.$('#mouse-account-recovery').hidden,false);
 assert.deepEqual(JSON.parse(JSON.stringify(f.calls.slice(1))),[{action:'copy-recovery',payload:{}},{action:'download-recovery',payload:{}}]);
 f.ui.close();assert.equal(f.$('#mouse-recovery-key').textContent,'');await f.ui.open();assert.equal(f.$('#mouse-recovery-key').textContent,key);assert.equal(f.$('#mouse-account-recovery').hidden,false);
 await f.click('#mouse-recovery-ack');assert.equal(f.$('#mouse-recovery-key').textContent,'');assert.equal(f.$('#mouse-account-recovery').hidden,true);
});

test('failed Copy or TXT reports failure without false success or acknowledgement',async()=>{
 const state={phase:'authenticated',available:true,accountId:9,recoveryPending:true,recoveryKey:'fixture-recovery-code-for-copy-failure'};
 const f=fixture({account:async action=>action==='state'?state:action==='copy-recovery'?{ok:false}:Promise.reject(Error('disk unavailable'))});await f.ui.open();
 await f.click('#mouse-recovery-copy');assert.equal(f.$('#mouse-recovery-feedback').hidden,true);assert.equal(f.$('#mouse-account-notice').dataset.error,'true');
 await f.click('#mouse-recovery-download');assert.equal(f.$('#mouse-account-notice').textContent,'disk unavailable');assert.equal(f.$('#mouse-recovery-feedback').hidden,true);assert.equal(f.$('#mouse-recovery-key').textContent,state.recoveryKey);assert.ok(f.calls.every(call=>call.action!=='ack-recovery'));
});

test('registration drafts survive hiding but visible secret fields are cleared and masked again',async()=>{
 const f=fixture();await f.ui.open();f.click('[data-account-mode="register"]');f.$('#mouse-register-name').value='Draft name';
 for(const id of ['mouse-register-password','mouse-register-confirm']){f.$('#'+id).value='fixture secret';f.click('[data-password-toggle="'+id+'"]');assert.equal(f.$('#'+id).type,'text');assert.equal(f.$('[data-password-toggle="'+id+'"]').getAttribute('aria-pressed'),'true');}
 f.ui.close();await f.ui.open();assert.equal(f.$('#mouse-account-register').hidden,false);assert.equal(f.$('#mouse-register-name').value,'Draft name');
 for(const input of f.document.querySelectorAll('[data-account-secret]')){assert.equal(input.value,'');assert.equal(input.type,'password');assert.equal(f.$('[data-password-toggle="'+input.id+'"]').getAttribute('aria-pressed'),'false');}
 f.model.privateMode=true;f.ui.sync();assert.equal(f.$('#mouse-register-name').value,'');
});

test('hiding a registration does not cancel its recoverable native result',async()=>{
 const reply=deferred();let state={phase:'guest',available:true};const f=fixture({account:async action=>action==='register'?reply.promise:state});await f.ui.open();f.click('[data-account-mode="register"]');f.$('#mouse-register-name').value='New user';f.$('#mouse-register-password').value=f.$('#mouse-register-confirm').value='long fixture password';f.submit('#mouse-account-register');f.ui.close();
 state={phase:'authenticated',available:true,accountId:12,recoveryPending:true,recoveryKey:'fixture-late-registration-recovery-code'};reply.resolve(state);f.emit(state);await tick();assert.equal(f.$('#account').hidden,true);assert.equal(f.$('#mouse-recovery-key').textContent,'');assert.ok(f.calls.every(call=>call.action!=='cancel'));
 await f.ui.open();assert.equal(f.$('#mouse-recovery-key').textContent,state.recoveryKey);assert.equal(f.$('#mouse-recovery-id').textContent,'Mouse ID: 12');
});

test('incognito still cancels a pending native sign-in and discards the account draft',async()=>{
 const reply=deferred(),f=fixture({account:async action=>action==='login'?reply.promise:{phase:'guest',available:true}});await f.ui.open();f.click('[data-account-mode="login"]');f.$('#mouse-login-id').value='14';f.$('#mouse-login-password').value='long fixture password';f.submit('#mouse-account-login');f.model.privateMode=true;f.ui.sync();assert.equal(f.calls.at(-1).action,'cancel');assert.equal(f.$('#mouse-login-id').value,'');reply.resolve({phase:'authenticated',available:true,accountId:14});await tick();assert.equal(f.$('#account').hidden,true);
});
test('incognito clears pending recovery, password fields and account details without exposing asynchronous replies',async()=>{
 const f=fixture({state:{phase:'authenticated',available:true,accountId:5,recoveryPending:true,recoveryKey:'private-recovery-key-long-enough-to-test'}});await f.ui.open();assert.ok(f.$('#mouse-recovery-key').textContent);f.model.privateMode=true;f.ui.sync();f.emit({phase:'authenticated',available:true,accountId:5,recoveryKey:'do-not-show-this-recovery-key-again'});assert.equal(f.$('#account').hidden,true);assert.equal(f.$('#mouse-recovery-key').textContent,'');
});
test('locked state offers only supported local Touch ID and displays native sync failures honestly',async()=>{
 const f=fixture({state:{phase:'locked',available:true,accountId:7,touchIdAvailable:true,touchIdEnabled:false}});await f.ui.open();assert.equal(f.$('#mouse-account-unlock').hidden,false);assert.equal(f.$('#mouse-touch-unlock').hidden,true);f.emit({phase:'locked',available:true,accountId:7,touchIdAvailable:true,touchIdEnabled:true});assert.equal(f.$('#mouse-touch-unlock').hidden,false);f.click('#mouse-touch-unlock');await tick();assert.deepEqual(JSON.parse(JSON.stringify(f.calls.at(-1).payload)),{touchId:true});f.emit({phase:'authenticated',available:true,accountId:7,sync:{phase:'error'}});assert.match(f.$('#mouse-sync-status').textContent,/не завершена/);
});
test('offline or rejected network credentials retain the account view and never open a password form automatically',async()=>{
 const state={phase:'authenticated',available:true,accountId:7,name:'Local owner',networkAuthenticated:false,sessionIssue:'authentication',connection:'offline'};
 const f=fixture({state});await f.ui.open();assert.equal(f.$('#mouse-account-details').hidden,false);assert.equal(f.$('#mouse-account-form-card').hidden,true);assert.equal(f.$('#mouse-account-unlock').hidden,true);
 assert.match(f.$('#mouse-account-title').textContent,/7/);assert.match(f.$('#mouse-sync-status').textContent,/остаёшься/);assert.equal(f.calls.length,1);
 f.emit({...state,connection:'unknown'});assert.equal(f.$('#mouse-account-form-card').hidden,true);assert.match(f.$('#mouse-sync-status').textContent,/Профиль открыт/);
 f.click('#mouse-account-reconnect');assert.equal(f.$('#mouse-account-unlock').hidden,false);assert.equal(f.calls.length,1,'only the explicit reconnect click opens a form, without starting authentication');
 f.emit({...state,busy:true});assert.equal(f.$('#mouse-account-unlock').hidden,false,'native state updates retain the deliberately opened reconnect form');
 f.ui.close();await f.ui.open();assert.equal(f.$('#mouse-account-unlock').hidden,true);
});
test('remote device names are plain text and disconnect targets only its exact native device id',async()=>{
 const f=fixture({state:{phase:'authenticated',available:true,accountId:3,devices:[{id:'local',name:'My Mac',current:true},{id:'other',name:'<img src=x onerror=alert(1)>',current:false}]}});await f.ui.open();const list=f.$('#mouse-account-devices');assert.equal(list.querySelectorAll('button').length,1);assert.equal(list.querySelectorAll('img').length,0);assert.match(list.textContent,/<img src=x/);await list.querySelector('button').onclick();assert.equal(f.calls.at(-1).action,'revoke-device');assert.equal(f.calls.at(-1).payload.deviceId,'other');
});

const workspaceState=(extra={})=>({phase:'authenticated',available:true,accountId:11,workspaceRestore:{supported:true,revision:1},...extra});
const workspaceChoice={id:'a'.repeat(48),savedAt:1700000000000};
test('login displays a separate read-only workspace offer and never requests a restore automatically',async()=>{
 let signedIn=false;const f=fixture({account:async action=>{if(action==='login'){signedIn=true;return{state:workspaceState()};}if(action==='workspace-history')return{accountId:11,choices:[workspaceChoice]};return signedIn?workspaceState():{phase:'guest',available:true};}});
 await f.ui.open();f.click('[data-account-mode="login"]');f.$('#mouse-login-id').value='11';f.$('#mouse-login-password').value='workspace test password';f.submit('#mouse-account-login');await tick();
 assert.equal(f.$('#mouse-account-details').hidden,false);assert.equal(f.$('#mouse-workspace-restore').hidden,false);assert.match(f.$('#mouse-workspace-description').textContent,/Вход сохранил текущие окна/);assert.match(f.$('#mouse-workspace-description').textContent,/подтверждения и перезапуска/);assert.deepEqual(f.calls.map(row=>row.action),['state','login','workspace-history']);assert.equal(f.$('#mouse-workspace-choices').querySelectorAll('button').length,1);
});
test('only an explicit restore click sends an opaque choice; cancellation retains the current account',async()=>{
 const wait=deferred(),f=fixture({account:async action=>action==='workspace-history'?{accountId:11,choices:[workspaceChoice]}:action==='restore-workspace'?wait.promise:workspaceState()});await f.ui.open();await tick();
 const request=f.$('[data-workspace-choice]').onclick();assert.deepEqual(JSON.parse(JSON.stringify(f.calls.at(-1))),{action:'restore-workspace',payload:{choiceId:workspaceChoice.id,locale:'ru'}});assert.equal(f.$('[data-workspace-choice]').disabled,true);wait.resolve({canceled:true});await request;
 assert.equal(f.$('#mouse-account-details').hidden,false);assert.match(f.$('#mouse-account-title').textContent,/11/);assert.equal(f.$('#mouse-workspace-restore').hidden,false);assert.equal(f.$('[data-workspace-choice]').disabled,false);assert.match(f.$('#mouse-account-notice').textContent,/остаётся открытой/);assert.equal(f.calls.filter(row=>row.action==='restore-workspace').length,1);
});
test('Later hides the offer for the current panel and reopening reads history again without a switch',async()=>{
 const f=fixture({account:async action=>action==='workspace-history'?{accountId:11,choices:[workspaceChoice]}:workspaceState()});await f.ui.open();await tick();f.click('#mouse-workspace-later');assert.equal(f.$('#mouse-workspace-restore').hidden,true);f.emit(workspaceState());await tick();assert.equal(f.$('#mouse-workspace-restore').hidden,true);assert.equal(f.calls.length,2);
 f.ui.close();await f.ui.open();await tick();assert.equal(f.$('#mouse-workspace-restore').hidden,false);assert.equal(f.calls.filter(row=>row.action==='workspace-history').length,2);assert.ok(f.calls.every(row=>row.action!=='restore-workspace'));
});
test('a delayed A history response cannot reopen a closed panel or appear in owner B',async()=>{
 const first=deferred(),second=deferred();let historyCount=0;const f=fixture({account:async action=>action==='workspace-history'?(++historyCount===1?first.promise:second.promise):workspaceState()});await f.ui.open();f.ui.close();first.resolve({accountId:11,choices:[workspaceChoice]});await tick();assert.equal(f.$('#account').hidden,true);assert.equal(f.$('#mouse-workspace-choices').querySelectorAll('button').length,0);
 await f.ui.open();f.emit(workspaceState({accountId:22,workspaceRestore:{supported:false,revision:2}}));second.resolve({accountId:11,choices:[workspaceChoice]});await tick();assert.equal(f.$('#mouse-workspace-restore').hidden,true);assert.equal(f.$('#mouse-workspace-choices').querySelectorAll('button').length,0);assert.match(f.$('#mouse-account-title').textContent,/22/);
});
test('offline local owner can choose history without working network configuration',async()=>{
 const f=fixture({account:async action=>action==='workspace-history'?{accountId:11,choices:[workspaceChoice]}:workspaceState({available:false,networkAuthenticated:false,connection:'offline'})});f.model.locale='en';await f.ui.open();await tick();assert.equal(f.$('#mouse-workspace-restore').hidden,false);assert.equal(f.$('[data-workspace-choice]').disabled,false);assert.equal(f.$('#mouse-workspace-later').textContent,'Later');assert.match(f.$('#mouse-workspace-description').textContent,/current windows/);assert.ok(f.calls.every(row=>!['login','unlock','restore-workspace'].includes(row.action)));
});
test('foreign or failed history is never rendered as a selectable workspace; retry remains separate',async()=>{
 let calls=0;const f=fixture({account:async action=>action==='workspace-history'?(++calls===1?{accountId:22,choices:[workspaceChoice]}:{accountId:11,choices:[workspaceChoice]}):workspaceState()});await f.ui.open();await tick();assert.equal(f.$('#mouse-workspace-choices').querySelectorAll('button').length,0);assert.equal(f.$('#mouse-workspace-error').hidden,false);assert.equal(f.$('#mouse-workspace-refresh').hidden,false);f.click('#mouse-workspace-refresh');await tick();assert.equal(f.$('#mouse-workspace-error').hidden,true);assert.equal(f.$('#mouse-workspace-choices').querySelectorAll('button').length,1);assert.ok(f.calls.every(row=>row.action!=='restore-workspace'));
});
test('same-owner reauthentication revision discards old choices, including a delayed read',async()=>{
 const old=deferred(),next={id:'b'.repeat(48),savedAt:null};let calls=0;const f=fixture({account:async action=>action==='workspace-history'?(++calls===1?old.promise:{accountId:11,choices:[next]}):workspaceState()});await f.ui.open();f.emit(workspaceState({workspaceRestore:{supported:true,revision:2}}));await tick();assert.equal(f.$('[data-workspace-choice]').getAttribute('data-workspace-choice'),next.id);old.resolve({accountId:11,choices:[workspaceChoice]});await tick();assert.equal(f.$('[data-workspace-choice]').getAttribute('data-workspace-choice'),next.id);
});
test('restore errors preserve the account and require a fresh opaque history before retry',async()=>{
 const f=fixture({account:async action=>{if(action==='workspace-history')return{accountId:11,choices:[workspaceChoice]};if(action==='restore-workspace')throw Error('save failure');return workspaceState();}});await f.ui.open();await tick();await f.$('[data-workspace-choice]').onclick();assert.equal(f.$('#mouse-account-notice').textContent,'save failure');assert.equal(f.$('#mouse-account-details').hidden,false);assert.equal(f.$('#mouse-workspace-choices').querySelectorAll('button').length,0);assert.equal(f.$('#mouse-workspace-refresh').hidden,false);assert.equal(f.calls.filter(row=>row.action==='workspace-history').length,1);
});

const guest={phase:'guest',available:true};
const personal={phase:'authenticated',accountId:2,available:true,networkAuthenticated:true};
const dashboard=(patch={})=>({accountId:1,name:'Маус',serverTime:1700000000000,expiresAt:1700000300000,accounts:47,devices:51,sessions:12,controlSessions:2,audit:[{at:1700000000000,event:'login'}],...patch});
function enter(f,id){
 const input=f.$('#mouse-login-id');input.value=id;input.dispatch('input');
}
function signInControl(f){
 enter(f,'1');f.$('#mouse-login-password').value='fixture';f.$('#mouse-login-key').value='x'.repeat(43);f.submit('#mouse-account-login');
}
test('ordinary login and registration do not expose control; the exact ID adds a fresh masked key only',async()=>{
 const f=fixture();await f.ui.open();
 for(const action of ['register','login']){
  f.click('[data-account-mode="'+action+'"]');assert.doesNotMatch(f.$('#account').textContent,/владельц|ключ доступа|Mouse Control/i);
  assert.equal(f.$('#mouse-login-key'),null);
 }
 for(const id of ['01','1 ',' 1','10','123','-1']){enter(f,id);assert.equal(f.$('#mouse-login-key'),null);}
 f.$('#mouse-login-password').value='previous draft';enter(f,'1');
 const key=f.$('#mouse-login-key');
 assert.equal(key.type,'password');assert.equal(key.getAttribute('autocomplete'),'off');assert.equal(key.value,'');
 assert.equal(f.$('#mouse-login-password').value,'');
 key.value='short';f.$('#mouse-login-password').value='fixture';f.submit('#mouse-account-login');
 assert.equal(key.value,'');assert.equal(f.$('#mouse-login-password').value,'');assert.deepEqual(f.calls.map(c=>c.action),['state']);
 key.value='unused';f.$('#mouse-login-password').value='fixture';enter(f,'2');
 assert.equal(key.value,'');assert.equal(f.$('#mouse-login-key'),null);assert.equal(f.$('#mouse-login-password').value,'');
 f.$('#mouse-login-password').value='fixture';f.submit('#mouse-account-login');await tick();
 assert.equal(f.calls.at(-1).action,'login');assert.equal(f.calls.at(-1).payload.accountId,2);
});
test('control sign-in is isolated, mounts each tool once, refreshes facts and disposes on exit',async t=>{
 const replies={'control-login':dashboard(),'control-dashboard':dashboard({sessions:9,devices:null}),'control-profile':dashboard({name:'Новый'}),'control-revoke-others':dashboard({controlSessions:1})};
 const f=fixture({account:async action=>action==='state'?guest:replies[action]});
 t.after(()=>f.ui.close());
 const mounted=[],disposed=[];
 const mount=(node,call)=>{assert.equal(typeof call,'function');mounted.push(node.id);return()=>disposed.push(node.id);};
 f.context.MouseOps={mount,people:mount};f.context.MouseTilesEditor={mount};
 await f.ui.open({mode:'login'});signInControl(f);
 assert.equal(f.$('#mouse-login-password').value,'');assert.equal(f.$('#mouse-login-key').value,'');
 assert.deepEqual(JSON.parse(JSON.stringify(f.calls.at(-1))),{action:'control-login',payload:{id:1,password:'fixture',key:'x'.repeat(43)}});
 await tick();assert.equal(f.$('#mouse-control').hidden,false);assert.equal(f.$('#mouse-account-details').hidden,true);
 assert.equal(f.$('#mouse-control-accounts').textContent,'47');assert.match(f.$('#mouse-control-audit').textContent,/Вход/);
 assert.deepEqual(mounted,['mouse-control-ops']);assert.equal(f.$('#mouse-login-key'),null);
 f.click('#mouse-control-tab-people');f.click('#mouse-control-tab-tiles');f.click('#mouse-control-tab-overview');
 f.click('#mouse-control-tab-people');f.click('#mouse-control-tab-overview');
 assert.deepEqual(mounted,['mouse-control-ops','mouse-control-people','mouse-control-tiles']);
 f.$('#mouse-control-name').value='Новый';await f.click('#mouse-control-refresh');
 assert.equal(f.$('#mouse-control-sessions').textContent,'9');assert.equal(f.$('#mouse-control-devices').textContent,'—');
 assert.equal(f.$('#mouse-control-name').value,'Новый');f.submit('#mouse-control-profile');await tick();
 assert.equal(f.calls.at(-1).payload.name,'Новый');
 f.click('#mouse-control-revoke');f.click('#mouse-control-cancel');assert.equal(f.calls.at(-1).action,'control-profile');
 f.click('#mouse-control-revoke');await f.click('#mouse-control-accept');
 assert.equal(f.$('#mouse-control-revoke').disabled,true);assert.deepEqual(disposed,[]);
 f.click('#mouse-control-exit');assert.equal(f.$('#mouse-control').textContent,'');assert.deepEqual(disposed,mounted);
 assert.equal(f.$('#mouse-account-intro').hidden,false);assert.equal(f.$('#mouse-login-id').value,'');
 assert.deepEqual(f.calls.map(c=>c.action),['state','control-login','control-dashboard','control-profile','control-revoke-others','control-logout']);
});
test('closing during sign-in cancels the control request and a late response cannot reopen it',async()=>{
 const pending=deferred(),f=fixture({account:async action=>action==='control-login'?pending.promise:guest});
 await f.ui.open({mode:'login'});signInControl(f);f.ui.close();assert.equal(f.calls.at(-1).action,'control-logout');
 await f.ui.open();pending.resolve(dashboard());await tick();assert.equal(f.$('#mouse-control').textContent,'');
 assert.equal(f.$('#mouse-login-id').value,'');assert.equal(f.$('#mouse-login-key'),null);
});
test('a denied request never echoes native details and requires both fields again',async()=>{
 const f=fixture({account:async action=>{if(action==='control-login')throw Error('fixture-sensitive-value');return guest;}});
 await f.ui.open({mode:'login'});signInControl(f);await tick();
 assert.doesNotMatch(f.$('#account').textContent,/fixture-sensitive-value/);assert.equal(f.$('#mouse-login-password').value,'');assert.equal(f.$('#mouse-login-key').value,'');
 assert.equal(f.$('#mouse-control').hidden,true);assert.equal(f.$('#mouse-account-login').hidden,false);f.ui.close();
});
test('a signed in personal profile can enter and leave control without touching its own session',async t=>{
 const f=fixture({account:async action=>action==='control-login'?dashboard():personal});
 t.after(()=>f.ui.close());
 await f.ui.open();f.click('#mouse-account-another');assert.equal(f.$('#mouse-account-login').hidden,false);
 enter(f,'22');f.$('#mouse-login-password').value='fixture';f.submit('#mouse-account-login');
 assert.match(f.$('#mouse-account-notice').textContent,/выйди/);assert.equal(f.$('#mouse-login-password').value,'');
 signInControl(f);await tick();f.emit(personal);
 assert.equal(f.$('#mouse-control').hidden,false);assert.equal(f.$('#mouse-account-details').hidden,true);
 f.click('#mouse-control-exit');assert.equal(f.$('#mouse-account-details').hidden,false);assert.match(f.$('#mouse-account-title').textContent,/2/);
 assert.equal(f.calls.some(c=>['login','logout','unlock'].includes(c.action)),false);
 f.click('#mouse-account-another');signInControl(f);await tick();f.emit({...personal,accountId:3});
 assert.equal(f.$('#mouse-control').textContent,'');assert.ok(f.calls.some(c=>c.action==='control-logout'));
});
test('a control session expires by server duration with an absolute five-minute limit',async()=>{
 let now=0,callback;const f=fixture({account:async action=>action==='control-login'?dashboard({expiresAt:1700010000000}):guest});
 f.context.Date={now:()=>now};f.context.setTimeout=fn=>{callback=fn;return 123;};f.context.clearTimeout=()=>{};
 await f.ui.open({mode:'login'});signInControl(f);await tick();assert.equal(f.$('#mouse-control-time').textContent,'5:00');
 now=300001;callback();assert.equal(f.$('#mouse-control').textContent,'');assert.equal(f.calls.at(-1).action,'control-logout');
});
test('benefits are scoped to the active personal profile and notices are rendered as text only',async()=>{
 const benefit=id=>({id,plan:'pro',cheese:73,notices:[{seq:1,at:1700000000000,text:'<img src=x> привет'}]});
 const late=deferred();let n=0;
 const f=fixture({account:async action=>action==='state'?personal:action==='benefits'?(++n===1?benefit(2):late.promise):guest});
 await f.ui.open();await tick();const card=f.$('#mouse-account-benefits');assert.equal(card.hidden,false);assert.match(card.textContent,/73.*Pro.*привет/);assert.equal(card.querySelector('img'),null);
 f.emit({...personal,accountId:3});assert.equal(card.hidden,true);assert.equal(card.textContent,'');
 late.resolve(benefit(2));await tick();assert.equal(card.hidden,true);f.ui.close();
});
test('benefits remain silent when unavailable and after the profile is closed',async()=>{
 const reply=deferred();let n=0;const f=fixture({account:async action=>action==='state'?personal:++n===1?Promise.reject(Error('offline')):reply.promise});
 await f.ui.open();await tick();assert.equal(f.$('#mouse-account-benefits').hidden,true);assert.equal(f.$('#mouse-account-notice').hidden,true);
 f.ui.close();await f.ui.open();f.ui.close();reply.resolve({id:2,plan:'free',cheese:3,notices:[]});await tick();
 assert.equal(f.$('#mouse-account-benefits').textContent,'');
});
test('closing Control disposes late tool callbacks and never forwards them to the next session',async t=>{
 const f=fixture({account:async action=>action==='control-login'?dashboard():guest});
 t.after(()=>f.ui.close());
 let call;f.context.MouseOps={mount:(_,fn)=>{call=fn;}};
 await f.ui.open({mode:'login'});signInControl(f);await tick();
 const previous=call;f.click('#mouse-control-exit');f.click('[data-account-mode="login"]');signInControl(f);await tick();
 await assert.rejects(previous('control-overview'),/Сеанс завершён/);
 assert.equal(f.calls.filter(c=>c.action==='control-overview').length,0);
 assert.equal(f.$('#mouse-control').hidden,false);
 f.model.privateMode=true;f.ui.sync();assert.equal(f.$('#mouse-control').textContent,'');assert.equal(f.calls.at(-1).action,'control-logout');
});
test('a server-revoked tool session immediately clears the dashboard and restores the signed in profile',async t=>{
 const f=fixture({account:async action=>{if(action==='control-login')return dashboard();if(action==='control-overview')throw Error('Сеанс завершён. Войди снова.');return personal;}});
 t.after(()=>f.ui.close());
 let call;f.context.MouseOps={mount:(_,fn)=>{call=fn;}};
 await f.ui.open();f.click('#mouse-account-another');signInControl(f);await tick();
 await assert.rejects(call('control-overview'),/Сеанс завершён/);
 assert.equal(f.$('#mouse-control').textContent,'');assert.match(f.$('#mouse-account-title').textContent,/2/);
 assert.equal(f.$('#mouse-account-details').hidden,false);assert.equal(f.calls.filter(c=>c.action==='control-logout').length,1);
});

test('native visibility, blur and resize retain Control, tool drafts and its original expiry',async t=>{
 let now=0,timer,disposed=0;const f=fixture({account:async action=>action==='control-login'?dashboard():personal});
 t.after(()=>f.ui.close());f.context.Date=class extends Date{static now(){return now;}};f.context.setTimeout=fn=>{timer=fn;return 123;};f.context.clearTimeout=()=>{};
 f.context.MouseOps={mount:host=>{const input=f.document.createElement('input');input.value='unsaved graph selection';host.append(input);return()=>{disposed++;};}};
 await f.ui.open();f.click('#mouse-account-another');signInControl(f);await tick();
 const draft=f.$('#mouse-control-ops input'),panel=f.$('#mouse-control');f.$('#mouse-control-name').value='Unsaved name';
 f.$('#mouse-register-password').type='text';f.document.hidden=true;f.event('visibilitychange');f.event('blur');f.event('resize');
 now=1000;timer();f.document.hidden=false;f.event('visibilitychange');f.ui.sync();
 assert.equal(f.$('#mouse-register-password').type,'password');assert.equal(f.$('#mouse-control'),panel);assert.equal(panel.hidden,false);
 assert.equal(f.$('#mouse-control-ops input'),draft);assert.equal(draft.value,'unsaved graph selection');assert.equal(f.$('#mouse-control-name').value,'Unsaved name');
 assert.equal(f.$('#mouse-control-time').textContent,'4:59');assert.equal(disposed,0);assert.equal(f.calls.some(c=>c.action==='control-logout'),false);
 f.event('pagehide');assert.equal(panel.textContent,'');assert.equal(disposed,1);assert.equal(f.calls.filter(c=>c.action==='control-logout').length,1);
 assert.equal(f.$('#mouse-account-details').hidden,false);assert.match(f.$('#mouse-account-title').textContent,/2/);
});
test('the actual green-button capture and click handlers keep Control open while blank-space dismissal still revokes it',async t=>{
 const f=fixture({account:async action=>action==='control-login'?dashboard():personal});t.after(()=>f.ui.close());
 const toolbar=f.document.createElement('header');toolbar.className='toolbar';toolbar.innerHTML='<button data-window="zoom"><svg><path></path></svg></button><button data-action="privacy"></button>';
 const outside=f.document.createElement('main');outside.id='workspace';f.document.body.append(toolbar,outside);
 const listeners={},windowActions=[],browser=fs.readFileSync(path.join(__dirname,'mouse/browser.js'),'utf8');
 f.document.addEventListener=(name,fn)=>listeners[name]=fn;Object.assign(f.model,{settingsOpen:true,flashOpen:false});
 const scope={document:f.document,m:f.model,N:{onSidebarDismiss(){},window:action=>windowActions.push(action)},overlays:{active:()=>false},capturePriority:{active:()=>false},safe:fn=>fn(),returnClassicWithPreview(){},settingsUI:{close(){f.model.settingsOpen=false;f.ui.close();}},flashUI:{close(){}}};
 const start=browser.indexOf(' function dismissSidebar('),end=browser.indexOf(' new ResizeObserver(',start);assert.ok(start>=0&&end>start);
 vm.runInNewContext(browser.slice(start,end),scope);
 vm.runInNewContext(browser.match(/ document\.querySelectorAll\('\[data-window\]'\)[^\n]+/)[0],scope);
 const press=target=>{let prevented=false;listeners.pointerdown({button:0,target,preventDefault(){prevented=true;},stopImmediatePropagation(){}});return prevented;};
 await f.ui.open();f.click('#mouse-account-another');signInControl(f);await tick();
 for(let i=0;i<2;i++){
  assert.equal(press(toolbar.querySelector('path')),false);toolbar.querySelector('[data-window=zoom]').onclick();
  assert.equal(f.model.settingsOpen,true);assert.equal(f.$('#mouse-control').hidden,false);assert.equal(f.calls.some(c=>c.action==='control-logout'),false);
 }
 assert.deepEqual(windowActions,['zoom','zoom']);
 assert.equal(press(outside),true);assert.equal(f.model.settingsOpen,false);assert.equal(f.$('#mouse-control').textContent,'');assert.equal(f.calls.at(-1).action,'control-logout');
});
test('an explicit native close clears active and pending Control without signing out the personal account',async()=>{
 for(const pending of [false,true]){
  const reply=deferred(),f=fixture({account:async action=>action==='control-login'?(pending?reply.promise:dashboard()):personal});
  await f.ui.open();f.click('#mouse-account-another');signInControl(f);await tick();
  f.controlClosed();if(pending){reply.resolve(dashboard());await tick();}
  assert.equal(f.$('#mouse-control').textContent,'');assert.equal(f.$('#mouse-login-password').value,'');assert.equal(f.$('#mouse-login-key'),null);
  assert.equal(f.$('#mouse-account-details').hidden,false);assert.match(f.$('#mouse-account-title').textContent,/2/);
  assert.equal(f.calls.some(c=>['login','logout','unlock'].includes(c.action)),false);
  f.click('#mouse-account-another');enter(f,'1');assert.equal(f.$('#mouse-login-password').value,'');assert.equal(f.$('#mouse-login-key').value,'');f.ui.close();
 }
});

const viewerBenefits=(id=2,canViewControl=true)=>({id,plan:'free',cheese:0,notices:[],canViewControl});
test('only a current granted personal ID sees view access; readonly Control returns to the same profile',async t=>{
 const f=fixture({account:async action=>action==='benefits'?viewerBenefits():action==='control-view-login'||action==='control-dashboard'?dashboard({role:'viewer',viewerId:2}):personal});
 t.after(()=>f.ui.close());const mounts=[],callbacks=[];
 const mount=(node,call,options)=>{mounts.push([node.id,options.role]);callbacks.push(call);return()=>{};};
 f.context.MouseOps={mount,people:mount};f.context.MouseTilesEditor={mount};
 await f.ui.open();await tick();assert.ok(f.$('#mouse-account-control-view'));assert.equal(f.$('#mouse-login-key'),null);
 f.click('#mouse-account-control-view');await tick();assert.equal(f.$('#mouse-control').hidden,false);assert.equal(f.$('#mouse-account-details').hidden,true);
 assert.equal(f.$('#mouse-control-profile'),null);assert.equal(f.$('#mouse-control-revoke'),null);assert.match(f.$('#mouse-control-role').textContent,/просмотр/);
 assert.equal(f.$('#mouse-control-name').textContent,'Маус');assert.equal(f.$('#mouse-login-key'),null);
 f.click('#mouse-control-tab-people');f.click('#mouse-control-tab-tiles');assert.deepEqual(mounts.map(x=>x[1]),['viewer','viewer','viewer']);
 for(const action of ['control-profile','control-operate','control-edit','control-revoke-others'])await assert.rejects(callbacks[0](action,{}),/просмотр/);
 assert.equal(f.calls.some(c=>['control-profile','control-operate','control-edit','control-revoke-others'].includes(c.action)),false);
 await f.click('#mouse-control-refresh');assert.equal(f.$('#mouse-control').hidden,false);
 f.click('#mouse-control-exit');await tick();assert.equal(f.$('#mouse-account-details').hidden,false);assert.match(f.$('#mouse-account-title').textContent,/2/);
 assert.equal(f.calls.some(c=>['login','logout','unlock','control-login'].includes(c.action)),false);
 assert.deepEqual(JSON.parse(JSON.stringify(f.calls.find(c=>c.action==='control-view-login').payload)),{});
});
test('view grants never leak across IDs, revoked access or late pending entry',async()=>{
 for(const grant of [false,undefined]){
  const f=fixture({account:async action=>action==='benefits'?{...viewerBenefits(),canViewControl:grant}:personal});await f.ui.open();await tick();assert.equal(f.$('#mouse-account-control-view'),null);f.ui.close();
 }
 const login=deferred(),benefits=deferred();let n=0;
 const f=fixture({account:async action=>action==='benefits'?(++n===1?viewerBenefits():benefits.promise):action==='control-view-login'?login.promise:personal});
 await f.ui.open();await tick();const oldButton=f.$('#mouse-account-control-view');oldButton.onclick();f.emit({...personal,accountId:3});
 login.resolve(dashboard({role:'viewer',viewerId:2}));benefits.resolve(viewerBenefits(2));await tick();
 assert.equal(f.$('#mouse-control').textContent,'');assert.equal(f.$('#mouse-account-control-view'),null);oldButton.onclick();assert.equal(f.calls.filter(c=>c.action==='control-view-login').length,1);
 assert.match(f.$('#mouse-account-title').textContent,/3/);f.ui.close();
 let revoked=false;const refused=fixture({account:async action=>{if(action==='benefits')return viewerBenefits(2,!revoked);if(action==='control-view-login'){revoked=true;throw Error('revoked');}return personal;}});
 await refused.ui.open();await tick();refused.click('#mouse-account-control-view');await tick();assert.equal(refused.$('#mouse-control').textContent,'');assert.equal(!!refused.$('#mouse-account-control-view'),false);assert.equal(refused.$('#mouse-login-key'),null);assert.equal(refused.$('#mouse-account-details').hidden,false);refused.ui.close();
});
