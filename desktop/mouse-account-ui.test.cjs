'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),createDOM=require('./testfixtures/mouse-account-dom.cjs');
const source=fs.readFileSync(path.join(__dirname,'mouse/account-ui.js'),'utf8'),deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{resolve,reject,promise};},tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture({state={phase:'guest',available:true},account}={}){
 const document=createDOM();document.body.innerHTML='<section id="account"></section>';const model={locale:'ru',privateMode:false},calls=[];let emit;
 const N={account:async(action,payload)=>{calls.push({action,payload});return account?account(action,payload):state;},onAccount:fn=>emit=fn,profile:async()=>({})};
 const context={document,Intl,Date};vm.createContext(context);vm.runInContext(source,context);const ui=context.createMouseAccountUI({N,model,container:document.querySelector('#account'),status(){}});
 return{ui,document,model,calls,emit:value=>emit(value),$:s=>document.querySelector(s),click:s=>document.querySelector(s).onclick(),submit:s=>document.querySelector(s).onsubmit({preventDefault(){}})};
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
test('password and owner activation code leave the DOM before registration starts; recovery is shown until acknowledgement',async()=>{
 const response=deferred();const f=fixture({account:(action)=>action==='register'?response.promise:{phase:'guest',available:true}});await f.ui.open();f.click('[data-account-mode="register"]');f.$('#mouse-register-name').value='First Mouse';f.$('#mouse-register-password').value=f.$('#mouse-register-confirm').value='long password phrase';f.$('#mouse-owner-code').value='owner-code';f.submit('#mouse-account-register');assert.equal(f.$('#mouse-register-password').value,'');assert.equal(f.$('#mouse-register-confirm').value,'');assert.equal(f.$('#mouse-owner-code').value,'');assert.equal(f.calls.at(-1).payload.ownerActivationCode,'owner-code');assert.equal(f.calls.at(-1).payload.accountId,undefined);
 const key='one-time-recovery-key-with-more-than-24-characters';response.resolve({state:{phase:'authenticated',available:true,accountId:1,recoveryPending:true},recoveryKey:key});await tick();assert.equal(f.$('#mouse-account-recovery').hidden,false);assert.equal(f.$('#mouse-recovery-key').textContent,key);assert.equal(f.$('#mouse-account-details').hidden,true);await f.click('#mouse-recovery-ack');assert.equal(f.calls.at(-1).action,'ack-recovery');assert.equal(f.$('#mouse-recovery-key').textContent,'');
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
 for(const id of ['mouse-register-password','mouse-register-confirm','mouse-owner-code']){f.$('#'+id).value='fixture secret';f.click('[data-password-toggle="'+id+'"]');assert.equal(f.$('#'+id).type,'text');assert.equal(f.$('[data-password-toggle="'+id+'"]').getAttribute('aria-pressed'),'true');}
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
