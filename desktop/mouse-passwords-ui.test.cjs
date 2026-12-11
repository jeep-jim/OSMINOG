'use strict';
// Execute the shipped renderer controller. This scoped DOM fixture tests
// requests and lifecycle only; real Settings/native clicks stay in installed CI.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'mouse/passwords-ui.js'),'utf8');
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const flush=async()=>{for(let i=0;i<8;i++)await new Promise(setImmediate);};
const clone=value=>JSON.parse(JSON.stringify(value));
function documentFixture(){
 const doc=require('./testfixtures/mouse-account-dom.cjs')(),prototype=Object.getPrototypeOf(doc.body);
 const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
 function simple(node,selector){
  if(node.nodeType!==1)return false;
  const negatives=[...selector.matchAll(/:not\(([^)]+)\)/g)].map(row=>row[1]);selector=selector.replace(/:not\([^)]+\)/g,'');if(negatives.some(row=>simple(node,row)))return false;
  const ordinal=/:nth-child\((\d+)\)/.exec(selector);if(ordinal){const children=node.parentElement?.children.filter(child=>child.nodeType===1)||[];if(children.indexOf(node)!==Number(ordinal[1])-1)return false;selector=selector.replace(/:nth-child\(\d+\)/g,'');}
  const plain=selector.replace(/\[[^\]]*\]/g,''),tag=/^[a-z][\w-]*/i.exec(plain);if(tag&&node.tagName!==tag[0].toUpperCase())return false;
  for(const match of plain.matchAll(/([.#])([\w-]+)/g))if(match[1]==='#'?node.id!==match[2]:!node.className.split(/\s+/).includes(match[2]))return false;
  for(const match of selector.matchAll(/\[([\w-]+)(?:=["']?([^\]"']*)["']?)?\]/g))if(match[2]===undefined?!node.hasAttribute(match[1]):node.getAttribute(match[1])!==match[2])return false;
  return true;
 }
 function matches(node,selector){return selector.split(',').some(part=>{
  const adjacent=part.trim().split(/\s+\+\s+/);if(adjacent.length===2){const siblings=node.parentElement?.children.filter(child=>child.nodeType===1)||[],index=siblings.indexOf(node);return simple(node,adjacent[1])&&index>0&&matches(siblings[index-1],adjacent[0]);}
  const pieces=part.trim().split(/\s+(?![^[]*\])/);if(!simple(node,pieces.pop()))return false;
  for(const piece of pieces.reverse()){let parent=node.parentElement;while(parent&&!simple(parent,piece))parent=parent.parentElement;if(!parent)return false;node=parent;}return true;
 });}
 prototype.querySelectorAll=function(selector){return descendants(this).filter(node=>matches(node,selector));};
 prototype.querySelector=function(selector){return this.querySelectorAll(selector)[0]||null;};
 prototype.closest=function(selector){for(let node=this;node;node=node.parentElement)if(matches(node,selector))return node;return null;};
 prototype.after=function(...nodes){const parent=this.parentElement;assert.ok(parent);const index=parent.children.indexOf(this);for(const node of nodes)node.remove?.();parent.children.splice(index+1,0,...nodes);for(const node of nodes)node.parentElement=parent;};
 prototype.remove=function(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(node=>node!==this);this.parentElement=null;};
 prototype.showModal=function(){this.open=true;};
 prototype.reset=function(){for(const input of this.querySelectorAll('input'))input.value='';};
 prototype.reportValidity=function(){return this.querySelectorAll('input[required]').every(input=>input.disabled||input.value.length>0);};
 Object.defineProperty(prototype,'elements',{get(){return Object.fromEntries(this.querySelectorAll('[name]').map(node=>[node.getAttribute('name'),node]));}});
 const entry=doc.createElement('button');entry.id='settings-password-manager';doc.body.append(entry);return doc;
}
const GUEST={available:true,private:false,accountId:null,accountLoginRequired:true,accountBound:false,configured:false,unlocked:false,recoveryAcknowledged:false,count:0,settings:{offerSave:true,fill:true,autoLockMinutes:5},context:{hasForm:true,origin:'https://login.example'}};
const ACCOUNT={...GUEST,accountId:234,accountLoginRequired:false,accountBound:true,configured:true,unlocked:true,recoveryAcknowledged:true};
async function fixture(initial=ACCOUNT){
 const document=documentFixture(),calls=[],accounts=[],management=[],shown=[],messages=[],timers=new Set();let state=clone(initial),listener,unsubscribed=false,nextState,nextShow;
 const N={async passwords(action,args){calls.push({action,args:args===undefined?undefined:clone(args)});
  if(action==='state'){if(nextState){const promise=nextState;nextState=null;return promise;}return clone(state);}
  if(action==='list')return{items:[],offset:0,total:0};
  if(action==='bind-account'){state={...state,accountBound:true,migrationRequired:false,configured:true,unlocked:true,recoveryAcknowledged:true};return{state:clone(state)};}
  if(action==='unlock'){state.unlocked=true;return clone(state);}if(action==='save')return{action:'saved'};if(action==='dismiss')return{dismissed:true};
  throw Error('Unexpected renderer action: '+action);
 },onPasswords(callback){listener=callback;return()=>{unsubscribed=true;};}};
 const context=vm.createContext({document,FormData:class{constructor(form){this.rows=form.querySelectorAll('[name]').filter(node=>!node.disabled).map(node=>[node.getAttribute('name'),node.value]);}[Symbol.iterator](){return this.rows[Symbol.iterator]();}},
  setTimeout(callback){const timer={callback};timers.add(timer);return timer;},clearTimeout(timer){timers.delete(timer);}});
 vm.runInContext(source,context,{filename:'mouse/passwords-ui.js'});
 const ui=context.createMousePasswordsUI({N,document,locale:()=> 'ru',status:value=>messages.push(value),onAccount:async mode=>accounts.push(mode),onManage:async()=>management.push('settings'),
  show:async dialog=>{shown.push(dialog.id);if(nextShow){const promise=nextShow;nextShow=null;await promise;}dialog.showModal();}});
 const $=selector=>document.querySelector(selector);
 await flush();
 return{ui,N,document,calls,accounts,management,shown,messages,timers,$,
  state(value){state=clone(value);},emit(value){listener(value);},holdState(promise){nextState=promise;},holdShow(promise){nextShow=promise;},get unsubscribed(){return unsubscribed;},
  async click(selector){const target=$(selector);assert.ok(target,selector);assert.equal(target.disabled,false,'enabled: '+selector);const event={target,preventDefault(){}};target.onclick?.(event);for(let node=target;node;node=node.parentElement)node.dispatch?.('click',event);await flush();},
  async submit(selector){const form=$(selector);assert.ok(form,selector);form.onsubmit({target:form,preventDefault(){}});await flush();},
  close(){ui.destroy();}};
}
const offer=(id='owned-offer',accountLoginRequired=false)=>({kind:'save',id,origin:'https://login.example',username:'owned-user',expiresAt:120000,accountLoginRequired});

test('guest offer explains local storage and routes Create/Login without save or separate setup',async()=>{
 for(const [selector,mode]of [['#password-save-register','register'],['#password-save-login','login']]){
  const f=await fixture(GUEST);try{
   f.emit(offer('guest',true));await flush();assert.equal(f.$('#password-save-prompt').open,true);
   assert.match(f.$('#password-save-explanation').textContent,/только на этом устройстве/);assert.match(f.$('#password-save-explanation').textContent,/паролем Mouse ID/);
   assert.equal(f.$('#password-save-now').hidden,true);assert.equal(f.$('#password-setup-form').hidden,true);
   assert.equal(f.$('#password-save-prompt').querySelectorAll('input').length,0);assert.equal(f.$('#password-save-site').textContent,'https://login.example · owned-user');
   await f.click(selector);assert.deepEqual(f.accounts,[mode]);assert.equal(f.$('#password-save-prompt').open,false);
   assert.deepEqual(f.calls.filter(row=>row.action!=='state').map(row=>row.action),['dismiss']);
   assert.ok(f.calls.every(row=>!['save','configure','bind-account','recover','change-password','rotate-recovery'].includes(row.action)));
  }finally{f.close();}
 }
});
test('authenticated offer saves only after the explicit action and sends only the opaque candidate ID',async()=>{
 const f=await fixture();try{
  f.emit(offer());await flush();assert.equal(f.$('#password-save-prompt').open,true);assert.equal(f.$('#password-save-register').hidden,true);assert.equal(f.$('#password-save-login').hidden,true);
  assert.equal(f.calls.some(row=>row.action==='save'),false);await f.click('#password-save-now');
  assert.deepEqual(f.calls.filter(row=>row.action==='save'),[{action:'save',args:{id:'owned-offer'}}]);assert.equal(f.$('#password-save-prompt').open,false);assert.deepEqual(f.accounts,[]);
  assert.ok(f.calls.every(row=>!['configure','bind-account','change-password','recover'].includes(row.action)));
 }finally{f.close();}
});
test('a signed-in locked vault saves by yes/no without opening Settings or requesting a key',async()=>{
 const f=await fixture({...ACCOUNT,unlocked:false,saveWithoutUnlock:true});try{
  f.emit(offer());await flush();assert.equal(f.$('#password-save-now').textContent,'Да, сохранить');assert.equal(f.$('#password-save-later').textContent,'Нет');
  assert.equal(f.$('#password-save-prompt').querySelectorAll('input').length,0);await f.click('#password-save-now');
  assert.deepEqual(f.management,[]);assert.deepEqual(f.calls.filter(row=>row.action==='save'),[{action:'save',args:{id:'owned-offer'}}]);
  assert.equal(f.calls.some(row=>['unlock','authorize','configure','bind-account'].includes(row.action)),false);assert.equal(f.$('#password-save-prompt').open,false);
 }finally{f.close();}
});
test('one explicit view session authorizes row actions without another key and closing revokes viewing',async()=>{
 const f=await fixture({...ACCOUNT,revealSession:true,saveWithoutUnlock:true});
 const native=f.N.passwords.bind(f.N),actions=[];
 f.N.passwords=async(action,args)=>{
  if(action==='list')return{items:[{id:'owned-entry',origin:'https://login.example',username:'owned-user'}],total:1,offset:0};
  if(['authorize','reveal','lock-view'].includes(action)){actions.push({action,args});return action==='reveal'?{password:'owned-visible-secret'}:{authorized:true};}
  return native(action,args);
 };
 try{
  await f.ui.open();await flush();await f.click('#password-entries .password-actions button:nth-child(2)');
  assert.equal(f.$('#password-auth').hidden,true);assert.equal(f.$('.password-revealed').value,'owned-visible-secret');
  assert.deepEqual(clone(actions[0]),{action:'authorize',args:{id:'owned-entry',purpose:'reveal',origin:'https://login.example'}});
  assert.equal(actions.some(row=>row.args&&Object.hasOwn(row.args,'password')),false);
  f.ui.close();await flush();assert.equal(f.$('.password-revealed'),null);assert.equal(actions.filter(row=>row.action==='lock-view').length,1);
 }finally{f.close();}
});
test('a real PasswordManager state-read notification lets the same locked account or guest open management',async()=>{
 for(const initial of [{...ACCOUNT,unlocked:false},GUEST]){
  const f=await fixture(initial),{EventEmitter}=require('node:events'),{PasswordManager}=require('./mouse-password-manager.cjs');
  const ipc=new EventEmitter();ipc.handle=()=>{};ipc.removeHandler=()=>{};
  const win=new EventEmitter();win.isDestroyed=()=>false;win.webContents={isDestroyed:()=>false,send(channel,event){assert.equal(channel,'mouse:password-event');f.emit(event);}};
  const native=new PasswordManager({vault:{status:async()=>clone(initial),lock(){}},win,browser:{disposed:false},ipcMain:ipc,trusted(){},bindAccount:async()=>{throw Error('State read must never bind credentials');}});
  const request=f.N.passwords.bind(f.N);f.N.passwords=(action,args)=>action==='state'?native.call(action,args):request(action,args);
  try{
   await f.ui.open();await flush();assert.equal(f.$('#mouse-password-dialog').open,true);
   assert.equal(f.$('#password-setup-form').hidden,!initial.accountId);assert.equal(f.$('#password-unlock').hidden,!initial.accountId);
   assert.equal(f.$('#password-account-required').hidden,!!initial.accountId);assert.equal(f.shown.filter(id=>id==='mouse-password-dialog').length,1);
  }finally{f.close();native.dispose();}
 }
});
test('a pending guest dismissal cannot route Create/Login after a private lock or account replacement',async()=>{
 for(const boundary of ['private','account']){
  const f=await fixture(GUEST),gate=deferred();try{
   f.emit(offer('guest',true));await flush();const native=f.N.passwords.bind(f.N);
   f.N.passwords=async(action,args)=>{const result=await native(action,args);if(action==='dismiss')await gate.promise;return result;};
   await f.click('#password-save-register');
   if(boundary==='private')f.emit({kind:'locked',reason:'private'});else{f.state(ACCOUNT);f.emit({kind:'state',state:clone(ACCOUNT)});}
   gate.resolve();await flush();assert.deepEqual(f.accounts,[],boundary);assert.equal(f.$('#password-save-prompt').open,false);
  }finally{f.close();}
 }
});
test('late offer state and show completions cannot reopen after private mode, account change or disposal',async()=>{
 for(const phase of ['state','show'])for(const boundary of ['private','account','dispose']){
  const f=await fixture(),gate=deferred();try{
   phase==='state'?f.holdState(gate.promise):f.holdShow(gate.promise);const prompt=f.$('#password-save-prompt');f.emit(offer());await flush();
   if(boundary==='dispose')f.ui.destroy();else{const next=boundary==='private'?{...ACCOUNT,private:true,unlocked:false}:{...ACCOUNT,accountId:235};f.state(next);f.emit({kind:'state',state:next});}
   gate.resolve(phase==='state'?clone(ACCOUNT):undefined);await flush();assert.equal(prompt.open,false,phase+' / '+boundary);assert.equal(f.calls.some(row=>row.action==='save'),false);
   if(boundary==='dispose')assert.equal(f.unsubscribed,true);
  }finally{f.close();}
 }
});
test('management opening cannot survive a real lock, private mode, account replacement or disposal during awaited state/show work',async()=>{
 for(const phase of ['state','show'])for(const boundary of ['private','account','lock','dispose']){
  const f=await fixture(),gate=deferred();try{
   phase==='state'?f.holdState(gate.promise):f.holdShow(gate.promise);const dialog=f.$('#mouse-password-dialog'),pending=f.ui.open();await flush();
   if(boundary==='dispose')f.ui.destroy();else{const next=boundary==='private'?{...ACCOUNT,private:true,unlocked:false}:boundary==='account'?{...ACCOUNT,accountId:235}:{...ACCOUNT,unlocked:false};f.state(next);f.emit({kind:'state',state:next});}
   gate.resolve(phase==='state'?clone(ACCOUNT):undefined);await pending;await flush();assert.equal(dialog.open,false,phase+' / '+boundary);
  }finally{f.close();}
 }
});
test('existing recovery submits only the current Mouse ID password and old code, then clears both fields',async()=>{
 const f=await fixture({...ACCOUNT,accountBound:false,migrationRequired:true,unlocked:false});try{
  await f.ui.open();assert.equal(f.$('#password-account-binding').hidden,false);await f.click('[data-pw="bind-recovery"]');assert.equal(f.$('#password-recover').hidden,false);
  assert.equal(f.$('#password-recover-form').querySelectorAll('input').length,2);
  assert.match(f.$('#password-recover-form label:nth-child(2) span').textContent,/Текущий пароль Mouse ID/);
  f.$('#password-recover-form input[name="code"]').value='OWNED-EXISTING-RECOVERY';f.$('#password-recover-form input[name="password"]').value='Owned current Mouse ID password';
  await f.submit('#password-recover-form');assert.deepEqual(f.calls.filter(row=>row.action==='bind-account'),[{action:'bind-account',args:{password:'Owned current Mouse ID password',auth:{recoveryCode:'OWNED-EXISTING-RECOVERY'}}}]);
  for(const node of f.$('#password-recover-form').querySelectorAll('input'))assert.equal(node.value,'');
  assert.ok(f.calls.every(row=>!['recover','configure','change-password','rotate-recovery','ack-recovery'].includes(row.action)));assert.equal(f.$('#password-recover').hidden,true);
 }finally{f.close();}
});
test('private lock clears displayed credentials and prevents a late offer from the previous context',async()=>{
 const f=await fixture();try{
  await f.ui.open();f.$('#password-unlock-form input').value='Owned pending Mouse ID input';const revealed=f.document.createElement('input');revealed.className='password-revealed';revealed.value='Owned revealed site password';f.$('#password-entries').append(revealed);
  f.emit({kind:'locked',reason:'private'});assert.equal(f.$('#mouse-password-dialog').open,false);assert.equal(f.$('#password-entries').querySelectorAll('.password-revealed').length,0);assert.equal(f.$('#password-unlock-form input').value,'');
  f.state({...ACCOUNT,private:true,unlocked:false});f.emit(offer('late'));await flush();assert.equal(f.$('#password-save-prompt').open,false);assert.equal(f.calls.some(row=>row.action==='save'),false);
 }finally{f.close();}
});

async function listFixture(){
 const f=await fixture(),requests=[],queued=[];
 const item={id:'owned-entry',origin:ACCOUNT.context.origin,username:'owned-user'};
 let items=[item],total=1;
 const native=f.N.passwords.bind(f.N);
 f.N.passwords=(action,args)=>{
  if(action!=='list')return native(action,args);
  requests.push(clone(args));return queued.length?queued.shift().promise:Promise.resolve({items:clone(items),offset:args.offset,total});
 };
 f.document.hasFocus=()=>true;
 await f.ui.open();await flush();
 return Object.assign(f,{item,requests,
  nextList(){const gate=deferred();queued.push(gate);return gate;},
  results(next,nextTotal=next.length){items=next;total=nextTotal;},
  query(value){const input=f.$('#password-search');input.value=value;input.oninput();},
  async fireSearch(){assert.equal(f.timers.size,1);const [timer]=f.timers;f.timers.delete(timer);timer.callback();await flush();},
  readiness(expected=item.username,index=1){return vm.runInNewContext('('+require('./mouse-656-vault-smoke.cjs').vaultListReadiness.toString()+')('+JSON.stringify(expected)+','+index+')',{document:f.document});}
 });
}
function pending(f,expected){
 assert.equal(f.$('#password-entries').getAttribute('aria-busy'),String(expected));assert.equal(f.$('#password-search-status').hidden,!expected);
 if(expected){assert.ok(f.$('#password-entries').querySelectorAll('button').every(button=>button.disabled));assert.equal(f.$('[data-pw="more"]').disabled,true);}
}
test('search marks old results unavailable immediately, then exposes only the settled current row to the actual native reader',async()=>{
 const f=await listFixture();try{
  f.$('#password-search').value=f.item.username;assert.equal(f.readiness().ready,true);
  const oldFill=f.$('#password-entries .password-actions button');
  const gate=f.nextList();f.query(f.item.username);pending(f,true);assert.equal(f.readiness().ready,false);assert.equal(oldFill.disabled,true);
  await f.fireSearch();pending(f,true);assert.equal(f.$('#password-entries .password-actions button'),oldFill);assert.equal(f.readiness().ready,false);
  gate.resolve({items:[f.item],offset:0,total:1});await flush();pending(f,false);
  assert.notEqual(f.$('#password-entries .password-actions button'),oldFill);assert.equal(f.readiness().ready,true);assert.equal(JSON.stringify(f.readiness()).includes(f.item.username),false);
  assert.ok(f.$('#password-entries').querySelectorAll('button').every(button=>!button.disabled));
  oldFill.disabled=false;oldFill.onclick();await flush();assert.equal(f.$('#password-auth').hidden,true,'a detached old row cannot start authentication');
 }finally{f.close();}
});
test('overlapping searches issue the latest query while the previous read is unresolved and ignore its late success or failure',async()=>{
 for(const oldFails of [false,true]){
  const f=await listFixture();try{
   const old=f.nextList();f.query('older-query');await f.fireSearch();
   const next=f.nextList();f.query('newest-query');await f.fireSearch();assert.deepEqual(f.requests.slice(-2).map(row=>row.query),['older-query','newest-query']);pending(f,true);
   const latest={...f.item,id:'latest-entry',username:'newest-query'};
   if(oldFails){next.resolve({items:[latest],offset:0,total:1});await flush();old.reject(Error('Obsolete list error'));await flush();}
   else{old.resolve({items:[{...f.item,username:'older-query'}],offset:0,total:1});await flush();pending(f,true);assert.notEqual(f.$('#password-entries .password-entry span').textContent,'older-query');next.resolve({items:[latest],offset:0,total:1});await flush();}
   pending(f,false);assert.equal(f.readiness('newest-query').ready,true);assert.notEqual(f.$('#password-notice').dataset.error,'true');
  }finally{f.close();}
 }
});
test('close, lock, private mode and disposal revoke debounced or in-flight list work without reviving results',async()=>{
 for(const phase of ['debounce','request'])for(const boundary of ['close','lock','private','dispose']){
  const f=await listFixture();try{
   const gate=f.nextList(),box=f.$('#password-entries'),loading=f.$('#password-search-status'),dialog=f.$('#mouse-password-dialog');
   f.query('cancelled-query');const [timer]=f.timers;if(phase==='request')await f.fireSearch();pending(f,true);
   if(boundary==='dispose')f.ui.destroy();else if(boundary==='close')f.ui.close();else f.emit({kind:'locked',reason:boundary==='private'?'private':'manual'});
   const requests=f.requests.length;assert.equal(box.getAttribute('aria-busy'),'false');assert.equal(loading.hidden,true);assert.equal(box.querySelectorAll('.password-entry').length,0);
   if(phase==='debounce'){timer.callback();await flush();assert.equal(f.requests.length,requests,'a cancelled timer cannot read results');}
   else{gate.resolve({items:[{...f.item,username:'cancelled-query'}],offset:0,total:1});await flush();}
   assert.equal(box.getAttribute('aria-busy'),'false');assert.equal(box.querySelectorAll('.password-entry').length,0);if(boundary!=='lock')assert.equal(dialog.open,false);
  }finally{f.close();}
 }
});
test('state refresh owns loading through its list response and re-derives every result action after a global command',async()=>{
 const f=await listFixture();try{
  const stale=f.nextList();f.query(f.item.username);await f.fireSearch();
  const state=deferred(),fresh=f.nextList();f.holdState(state.promise);
  const native=f.N.passwords.bind(f.N);f.N.passwords=(action,args)=>action==='settings'?Promise.resolve({state:clone(ACCOUNT)}):native(action,args);
  const control=f.$('#password-save-enabled');control.checked=false;control.onchange({target:control});await flush();pending(f,true);
  stale.resolve({items:[{...f.item,username:'obsolete-result'}],offset:0,total:1});await flush();pending(f,true);
  state.resolve(clone(ACCOUNT));await flush();pending(f,true);assert.equal(f.requests.at(-1).query,f.item.username);
  fresh.resolve({items:[f.item],offset:0,total:1});await flush();pending(f,false);assert.equal(f.readiness().ready,true);
  assert.ok(f.$('#password-entries').querySelectorAll('button').every(button=>!button.disabled),'no disabled snapshot survives from the old query');
 }finally{f.close();}
});
test('late cancelled list completion cannot remove the busy state of a new authentication action',async()=>{
 const f=await listFixture();try{
  const stale=f.nextList();f.query('old-query');await f.fireSearch();f.ui.close();await f.ui.open();await flush();
  await f.click('#password-entries .password-actions button:nth-child(2)');assert.equal(f.$('#password-auth').hidden,false);
  const authorization=deferred(),native=f.N.passwords.bind(f.N);
  f.N.passwords=(action,args)=>action==='authorize'?authorization.promise:action==='reveal'?Promise.resolve({password:'Owned local test value'}):native(action,args);
  f.$('#password-auth-form input').value='Owned current Mouse ID password';await f.submit('#password-auth-form');
  const submit=f.$('#password-auth-form button[type="submit"]');assert.equal(submit.disabled,true);
  stale.resolve({items:[{...f.item,username:'old-query'}],offset:0,total:1});await flush();assert.equal(submit.disabled,true);assert.equal(f.$('#password-auth').hidden,false);assert.equal(f.$('#password-entries .password-entry span').textContent,f.item.username);
  authorization.resolve({authorized:true});await flush();assert.equal(f.$('#password-auth').hidden,true);assert.equal(f.$('.password-revealed').value,'Owned local test value');
 }finally{f.close();}
});
test('failed and superseded queries cannot reuse the prior pagination offset or leave old actions available',async()=>{
 const f=await listFixture();try{
  f.results([f.item],2);f.ui.sync();await flush();assert.equal(f.$('[data-pw="more"]').hidden,false);
  const append=f.nextList();await f.click('[data-pw="more"]');pending(f,true);assert.equal(f.requests.at(-1).offset,1);
  const search=f.nextList();f.query('new-query');await f.fireSearch();pending(f,true);assert.equal(f.requests.at(-1).offset,0);assert.equal(f.$('[data-pw="more"]').hidden,true);
  append.resolve({items:[{...f.item,id:'old-page-two'}],offset:1,total:2});await flush();pending(f,true);
  search.reject(Error('Owned current search failure'));await flush();pending(f,false);assert.equal(f.$('#password-entries').querySelectorAll('.password-entry').length,0);assert.equal(f.$('[data-pw="more"]').hidden,true);assert.equal(f.$('[data-pw="more"]').disabled,true);assert.equal(f.readiness('new-query').ready,false);
  const recovered=f.nextList();f.query(f.item.username);await f.fireSearch();assert.equal(f.requests.at(-1).offset,0);recovered.resolve({items:[f.item],offset:0,total:1});await flush();assert.equal(f.readiness().ready,true);assert.equal(f.$('#password-notice').dataset.error,'false');
 }finally{f.close();}
});

async function observedVaultReadiness(){
 const f=await listFixture(),{waitForVaultList}=require('./mouse-656-vault-smoke.cjs');let clock=1796206853561;
 const proof={startedAt:clock};
 try{
  for(const index of [1,2]){
   const gate=f.nextList();f.query(f.item.username);
   const read=async code=>{const result=vm.runInNewContext(code,{document:f.document,Date:{now:()=>clock+14+index}});clock++;return result;};
   const until=async check=>{
    assert.equal(await check(),false,'the real debounce state is pending');await f.fireSearch();
    assert.equal(await check(),false,'the unresolved real list response is pending');gate.resolve({items:[f.item],offset:0,total:1});await flush();
    assert.equal(await check(),true,'the current, enabled result is ready');
   };
   await waitForVaultList(read,until,f.item.username,index,proof,()=>clock);clock+=20;
  }
  proof.completedAt=clock;return proof;
 }finally{f.close();}
}
test('actual vault list observations keep renderer clock skew diagnostic and bracket replies with one main clock',async()=>{
 const {assertResultReadiness}=require('./mouse-656-vault-smoke.cjs'),proof=await observedVaultReadiness();
 assert.doesNotThrow(()=>assertResultReadiness(proof));
 assert.deepEqual(proof.resultReadiness.map(row=>row.samples.at(-1).rendererAt-row.completedAt),[14,15]);
 for(const row of proof.resultReadiness){assert.deepEqual(row.samples.map(sample=>sample.ready),[false,false,true]);for(const sample of row.samples){assert.ok(sample.requestedAt>=row.startedAt&&sample.receivedAt>=sample.requestedAt&&sample.receivedAt<=row.completedAt);assert.equal(Object.hasOwn(sample,'at'),false);}}
 assert.equal(JSON.stringify(proof).includes('owned-user'),false);
});
test('vault readiness refuses out-of-bracket, reordered, unready and expired observations without clock tolerance',async()=>{
 const {assertResultReadiness}=require('./mouse-656-vault-smoke.cjs'),baseline=await observedVaultReadiness();
 const mutations=[
  p=>{p.resultReadiness[0].samples[0].requestedAt=p.resultReadiness[0].startedAt-1;},
  p=>{p.resultReadiness[0].samples.at(-1).receivedAt=p.resultReadiness[0].completedAt+1;},
  p=>{p.resultReadiness[0].samples[0].receivedAt=p.resultReadiness[0].samples[0].requestedAt-1;},
  p=>{p.resultReadiness[0].samples[1].requestedAt=p.resultReadiness[0].samples[0].receivedAt-1;},
  p=>{delete p.resultReadiness[0].samples[0].rendererAt;},
  p=>{p.resultReadiness[0].samples.at(-1).ready=false;},
  p=>{p.resultReadiness[0].samples.at(-1).targetEnabled=false;},
  p=>{p.resultReadiness[0].completedAt=p.resultReadiness[0].startedAt+10000;p.completedAt=p.resultReadiness[0].completedAt+1;},
  p=>{p.resultReadiness.pop();}
 ];
 for(const mutate of mutations){const proof=clone(baseline);mutate(proof);assert.throws(()=>assertResultReadiness(proof));}
});
test('a ready renderer reply at the existing ten-second deadline cannot advance to a native vault action',async()=>{
 const {waitForVaultList}=require('./mouse-656-vault-smoke.cjs');
 for(const elapsed of [9999,10000]){
  const f=await listFixture();let clock=1000;const proof={startedAt:clock};
  try{
   f.$('#password-search').value=f.item.username;
   const read=async code=>{const state=vm.runInNewContext(code,{document:f.document,Date:{now:()=>clock+15}});clock=1000+elapsed;return state;};
   const until=async check=>{const ready=await check();if(elapsed===10000){assert.equal(ready,false);throw Error('Owned observation deadline');}assert.equal(ready,true);clock=11000;};
   await assert.rejects(waitForVaultList(read,until,f.item.username,1,proof,()=>clock));
   assert.equal(f.calls.some(row=>row.action==='authorize'),false);
  }finally{f.close();}
 }
});
test('final vault validation persists safe failure evidence and excludes secret-bearing or malformed receipts',async()=>{
 const {validateAndSaveVaultProof}=require('./mouse-656-vault-smoke.cjs'),dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'mouse-vault-final-')),file=path.join(dir,'receipt.json');
 const save=receipt=>fs.promises.writeFile(file,JSON.stringify(receipt));
 try{
  const safe={schema:1,version:'invalid-owned-version',completed:true,stage:'private-mode-boundary',resultReadiness:(await observedVaultReadiness()).resultReadiness,preservation:{workspaceRestored:true}};
  await assert.rejects(validateAndSaveVaultProof(safe,save),/receipt validation failed; sanitized raw receipt/);
  const stored=JSON.parse(fs.readFileSync(file,'utf8'));assert.equal(stored.completed,false);assert.deepEqual(stored.failure,{stage:'final-validation',type:'AssertionError'});assert.deepEqual(stored.resultReadiness,safe.resultReadiness);assert.equal(stored.preservation.workspaceRestored,true);assert.equal(Object.hasOwn(stored.failure,'message'),false);
  for(const key of ['password','accountPassword','masterPassword','recoveryCode','credential','expected','value']){
   const marker='Owned forbidden bytes '+key,proof={schema:1,completed:true,nested:{[key]:marker}};
   await assert.rejects(validateAndSaveVaultProof(proof,save),/sanitized raw receipt/);const raw=fs.readFileSync(file,'utf8');assert.equal(raw.includes(marker),false);assert.deepEqual(JSON.parse(raw),{schema:1,version:'6.0.56',completed:false,failure:{stage:'final-validation',type:'UnsafeReceipt'}});
  }
  await assert.rejects(validateAndSaveVaultProof(null,save),/sanitized raw receipt/);assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).failure.type,'UnsafeReceipt');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

function windowsSearchReadiness(f,index=1){
 const {vaultSearchReadiness}=require('./mouse-665-windows-retained-656-vault-smoke.cjs');
 return vm.runInNewContext('('+vaultSearchReadiness.toString()+')('+JSON.stringify(f.item.username)+','+index+')',{document:f.document});
}
test('Windows waits for the real unlock list response before reading search coordinates',async()=>{
 const f=await listFixture(),{waitForVaultSearch}=require('./mouse-665-windows-retained-656-vault-smoke.cjs');
 try{
  f.ui.close();f.state({...ACCOUNT,unlocked:false,count:1});await f.ui.open();
  const list=f.nextList();await f.submit('#password-unlock-form');
  assert.equal(f.$('#password-unlock').hidden,true);assert.equal(f.$('#password-list-section').hidden,false);
  assert.equal(f.$('#password-search').disabled,false);assert.equal(f.$('#password-search').value,'');pending(f,true);
  let clock=1000,reads=0;const proof={};
  const read=async code=>{reads++;const state=vm.runInNewContext(code,{document:f.document,Date:{now:()=>clock+15}});clock+=2;return state;};
  const until=async check=>{for(let attempt=0;attempt<4;attempt++){const ready=await check();if(ready)return ready;if(attempt===1){list.resolve({items:[f.item],offset:0,total:1});await flush();}clock+=20;}throw Error('Owned readiness deadline');};
  await waitForVaultSearch(read,until,f.item.username,1,proof,()=>clock);
  assert.equal(reads,3);assert.deepEqual(proof.searchReadiness[0].samples.map(row=>row.ready),[false,false,true]);
  assert.equal(proof.searchReadiness[0].samples.at(-1).targetEnabled,true);
  assert.equal(f.$('#password-search').value,'');assert.ok(f.requests.every(row=>row.query===''));
  assert.equal(JSON.stringify(proof).includes(f.item.username),false);assert.equal(f.calls.some(row=>row.action==='authorize'),false);
  assert.equal(Object.hasOwn(proof,'resultReadiness'),false,'the existing post-search observations remain separate');
 }finally{f.close();}
});
test('Windows pre-search readiness rejects stale, hidden, disabled, missing and authenticated controls',async()=>{
 const mutations=[
  f=>{f.$('#mouse-password-dialog').open=false;},f=>{f.$('#password-list-section').hidden=true;},
  f=>{f.$('#password-entries').setAttribute('aria-busy','true');},f=>{f.$('#password-search-status').hidden=false;},
  f=>{f.$('#password-search-status').remove();},f=>{f.$('#password-auth').hidden=false;},f=>{f.$('#password-auth').remove();},
  f=>{f.$('#password-search').disabled=true;},f=>{f.$('#password-search').readOnly=true;},f=>{f.$('#password-search').hidden=true;},f=>{f.$('#password-search').remove();},
  f=>{f.$('#password-entries .password-entry span').textContent='obsolete-owned-entry';},
  f=>{f.$('#password-entries .password-actions button').disabled=true;},f=>{f.$('#password-entries .password-entry').remove();}
 ];
 for(const mutate of mutations){const f=await listFixture(),originalNodes=['#password-search-status','#password-auth','#password-search','#password-entries .password-entry'].map(selector=>{const node=f.$(selector);return{node,parent:node.parentElement};});try{
  const query=f.$('#password-search').value;assert.equal(windowsSearchReadiness(f).ready,true);mutate(f);assert.equal(windowsSearchReadiness(f).ready,false);
  if(f.$('#password-search'))assert.equal(f.$('#password-search').value,query);
 }finally{for(const {node,parent}of originalNodes)if(!node.isConnected)parent.append(node);f.close();}}
});
test('Windows cannot reach search after an in-flight list is revoked by closing the vault',async()=>{
 const f=await listFixture(),{waitForVaultSearch}=require('./mouse-665-windows-retained-656-vault-smoke.cjs');
 try{
  const list=f.nextList();f.ui.sync();await flush();pending(f,true);let clock=1000;const proof={};
  const read=async code=>vm.runInNewContext(code,{document:f.document,Date:{now:()=>clock}});
  const until=async check=>{for(let attempt=0;attempt<3;attempt++){assert.equal(await check(),false);if(attempt===0){f.ui.close();list.resolve({items:[f.item],offset:0,total:1});await flush();}clock+=25;}throw Error('Owned readiness deadline');};
  await assert.rejects(waitForVaultSearch(read,until,f.item.username,1,proof,()=>clock),/Owned readiness deadline/);
  assert.ok(proof.searchReadiness[0].samples.every(row=>row.ready===false));assert.equal(Object.hasOwn(proof.searchReadiness[0],'completedAt'),false);
  assert.equal(f.$('#password-search').value,'');assert.equal(f.$('#password-entries').querySelectorAll('.password-entry').length,0);
 }finally{f.close();}
});
test('Windows pre-search observation stays within its existing ten-second wait and retains at most sixteen samples',async()=>{
 const {waitForVaultSearch}=require('./mouse-665-windows-retained-656-vault-smoke.cjs');
 for(const elapsed of [9999,10000]){const f=await listFixture();let clock=1000;const proof={};try{
  const read=async code=>{const state=vm.runInNewContext(code,{document:f.document,Date:{now:()=>clock+15}});clock=1000+elapsed;return state;};
  const until=async check=>{const ready=await check();if(elapsed===10000){assert.equal(ready,false);throw Error('Owned observation deadline');}assert.equal(ready,true);clock=11000;};
  await assert.rejects(waitForVaultSearch(read,until,f.item.username,1,proof,()=>clock));assert.equal(f.$('#password-search').value,'');
 }finally{f.close();}}
 const f=await listFixture();let clock=1000;const proof={};try{
  f.$('#password-entries').setAttribute('aria-busy','true');
  const read=async code=>vm.runInNewContext(code,{document:f.document,Date:{now:()=>clock}});
  const until=async check=>{for(let attempt=0;attempt<20;attempt++){assert.equal(await check(),false);clock+=25;}throw Error('Owned readiness deadline');};
  await assert.rejects(waitForVaultSearch(read,until,f.item.username,1,proof,()=>clock));assert.equal(proof.searchReadiness[0].samples.length,16);
  assert.equal(proof.searchReadiness[0].samples[0].requestedAt,1100);assert.equal(f.$('#password-search').value,'');
 }finally{f.close();}
});
