'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {PasswordManager}=require('./mouse-password-manager.cjs');
const tick=()=>new Promise(setImmediate);
function fixture(){
 const ipc=new EventEmitter(),handlers=new Map();ipc.handle=(key,fn)=>handlers.set(key,fn);ipc.removeHandler=key=>handlers.delete(key);
 const shell=new EventEmitter(),events=[];shell.isDestroyed=()=>false;shell.send=(channel,value)=>events.push({channel,value});
 const win=new EventEmitter();win.webContents=shell;win.isDestroyed=()=>false;
 const browser={project:'mouse',disposed:false,mouseDesktops:{bank:{active:'a',members:{page:'a'}}}};
 const power=new EventEmitter(),timers=new Set();let privateMode=false,clock=100000,clipboardText='',writeGate;
 const clipboard={async readText(){return clipboardText;},async clear(){clipboardText='';},async writeText(value){if(writeGate)await writeGate;clipboardText=value;}};
 const writes=[],auth=[];const vault={state:{available:true,configured:true,unlocked:true,recoveryAcknowledged:true,settings:{offerSave:true,fill:true}},async status(){return {...this.state};},lock(){this.state.unlocked=false;},async upsert(value){writes.push({...value});return{action:'saved'};},async authorize(value){auth.push({...value});return{authorized:true};},async fill({origin},writer){return writer({origin,username:'owned-user',password:'owned-secret'});},async flush(){}};
 const manager=new PasswordManager({vault,win,browser,ipcMain:ipc,trusted:e=>{assert.equal(e.sender,shell);},powerMonitor:power,clipboard,isPrivate:()=>privateMode,now:()=>clock,setTimer(fn){const timer={fn,unref(){}};timers.add(timer);return timer;},clearTimer(timer){timers.delete(timer);}});
 const wc=new EventEmitter();wc.id=10;wc.mainFrame={url:'https://login.example/path'};wc.getURL=()=>wc.mainFrame.url;wc.isDestroyed=()=>false;const messages=[];wc.send=(channel,value)=>messages.push({channel,value});
 const tab={id:'page',project:'mouse',visible:true,title:'Owned site'};manager.track(wc,tab);
 const event={sender:wc,senderFrame:wc.mainFrame};const send=(channel,payload={})=>manager.receive('mouse:password-'+channel,event,{documentId:'owned-document',nonce:manager.pages.get(wc.id).nonce,...payload});
 send('page-ready');
 return{manager,vault,win,browser,ipc,handlers,power,wc,tab,event,send,events,messages,writes,auth,timers,private:()=>{privateMode=true;manager.cancel('private');},advance:ms=>{clock+=ms;},clipboard(value){if(value!==undefined)clipboardText=value;return clipboardText;},deferWrite(){writeGate=new Promise(resolve=>this.releaseWrite=resolve);},dispose(){manager.dispose();}};
}
function secondPage(f){
 const wc=new EventEmitter();wc.id=11;wc.mainFrame={url:'https://second.example/login'};wc.getURL=()=>wc.mainFrame.url;wc.isDestroyed=()=>false;wc.send=()=>{};
 const tab={id:'second',project:'mouse',visible:true};f.browser.mouseDesktops.bank.members.second='a';f.manager.track(wc,tab);
 const send=(channel,payload={})=>f.manager.receive('mouse:password-'+channel,{sender:wc,senderFrame:wc.mainFrame},{documentId:'second-document',nonce:f.manager.pages.get(wc.id).nonce,...payload});
 send('page-ready');return{wc,tab,send};
}
test('form and state notifications describe the authoritative selected password form',async()=>{
 const f=fixture(),other=secondPage(f);await f.manager.changed();f.send('focus',{targetId:'form-a',hasPassword:true});f.advance(10);
 other.send('focus',{targetId:'ordinary-text',hasPassword:false});
 assert.deepEqual(f.manager.context(),{origin:'https://login.example',hasForm:true});
 assert.deepEqual(f.events.at(-1).value,{kind:'form',origin:'https://login.example',hasPassword:true});
 await f.manager.changed();assert.deepEqual(f.events.at(-1).value.state.context,f.manager.context());
 f.advance(10);other.send('focus',{targetId:'form-b',hasPassword:true});assert.deepEqual(f.events.at(-1).value,{kind:'form',origin:'https://second.example',hasPassword:true});
 await f.manager.changed();assert.deepEqual(f.events.at(-1).value.state.context,f.manager.context());f.dispose();
});
test('switching the actual selected origin still cancels an already awaited fill',async()=>{
 const f=fixture(),other=secondPage(f);await f.manager.changed();f.send('focus',{targetId:'form-a',hasPassword:true});let release;
 f.vault.fill=async({origin},writer)=>{await new Promise(resolve=>release=resolve);return writer({origin,username:'u',password:'secret'});};
 const pending=f.manager.call('fill',{id:'credential'});await tick();f.advance(10);other.send('focus',{targetId:'form-b',hasPassword:true});release();
 await assert.rejects(pending,{code:'MOUSE_PASSWORD_CANCELLED'});assert.equal(f.messages.filter(row=>row.channel==='mouse:password-fill').length,0);f.dispose();
});
test('document replacement, navigation, renderer exit and destruction publish the cleared context',async()=>{
 for(const invalidate of [f=>f.send('page-ready'),f=>f.wc.emit('did-start-navigation',{},'https://login.example/next',false,true),f=>f.wc.emit('render-process-gone'),f=>f.wc.emit('destroyed')]){
  const f=fixture();await f.manager.changed();f.send('focus',{targetId:'form-a',hasPassword:true});invalidate(f);
  assert.deepEqual(f.manager.context(),{origin:'',hasForm:false});assert.deepEqual(f.events.at(-1).value,{kind:'form',origin:'',hasPassword:false});f.dispose();
 }
});
test('only an owned main frame with the current native nonce can offer a login; metadata excludes secrets',async()=>{
 const f=fixture();await f.manager.changed();
 for(const event of [{sender:f.wc,senderFrame:{url:f.wc.mainFrame.url}},{sender:{id:10},senderFrame:f.wc.mainFrame}])assert.throws(()=>f.manager.receive('mouse:password-submit',event,{documentId:'owned-document',nonce:f.manager.pages.get(10).nonce,username:'u',password:'p'}));
 assert.throws(()=>f.send('submit',{nonce:'stale',username:'u',password:'p'}));
 f.send('submit',{username:'owned-user',password:'NEVER-EMIT-THIS'});
 const offer=f.events.find(e=>e.value.kind==='save').value;assert.equal(offer.origin,'https://login.example');assert.ok(!JSON.stringify(f.events).includes('NEVER-EMIT-THIS'));assert.equal(f.writes.length,0);
 await f.manager.call('save',{id:offer.id});assert.equal(f.writes.length,1);assert.equal(f.writes[0].password,'NEVER-EMIT-THIS');assert.equal(f.manager.pending.size,0);f.dispose();
});
test('a guest receives only an account-required offer and cannot retain or save the site password',async()=>{
 const f=fixture(),state={...f.vault.state,accountId:null,configured:false,unlocked:false};
 f.vault.state=()=>state;f.vault.status=async()=>({...state});
 f.manager.bindAccount=(args,guard)=>require('./mouse-password-account.cjs').bindAccountVault({vault:f.vault,account:{snapshot:()=>null},accountId:null,...args,guard});
 await f.manager.changed();f.send('submit',{username:'guest-user',password:'GUEST-SECRET-NOT-RETAINED'});
 const offer=f.events.find(row=>row.value.kind==='save').value;
 assert.equal(offer.accountLoginRequired,true);assert.equal(offer.origin,'https://login.example');
 assert.equal(f.manager.pending.size,0);assert.equal(f.timers.size,0);assert.equal(f.writes.length,0);
 assert.equal(JSON.stringify(f.events).includes('GUEST-SECRET-NOT-RETAINED'),false);
 await assert.rejects(f.manager.call('save',{id:offer.id}),{code:'MOUSE_PASSWORD_ACCOUNT'});
 await assert.rejects(f.manager.call('configure',{password:'A separate password must not create a vault'}),{code:'MOUSE_PASSWORD_ACCOUNT'});
 assert.equal(f.writes.length,0);f.dispose();
});
test('candidate TTL, no-save preference, private mode and OS lock revoke pending values',async()=>{
 const f=fixture();await f.manager.changed();f.send('submit',{username:'u',password:'p'});const id=[...f.manager.pending.keys()][0];f.advance(120001);await assert.rejects(f.manager.call('save',{id}),/истекло/);
 f.vault.state.settings.offerSave=false;await f.manager.changed();f.send('submit',{username:'new',password:'new'});assert.equal(f.manager.pending.size,1);
 f.power.emit('lock-screen');assert.equal(f.manager.pending.size,0);assert.equal(f.manager.usernames.size,0);assert.deepEqual(await f.manager.call('state'),{available:false,private:true,configured:false,unlocked:false});
 f.power.emit('unlock-screen');await tick();assert.equal(f.vault.state.unlocked,false);f.private();assert.throws(()=>f.send('submit',{username:'x',password:'x'}));f.dispose();
});
test('fill authorization uses the actual focused origin and one current form ACK',async()=>{
 const f=fixture();await f.manager.changed();f.send('focus',{targetId:'form-1',hasPassword:true});
 await f.manager.call('authorize',{id:'credential',purpose:'fill',origin:'https://spoof.example',password:'master'});assert.equal(f.auth[0].origin,'https://login.example');
 const promise=f.manager.call('fill',{id:'credential'});await tick();const msg=f.messages.find(m=>m.channel==='mouse:password-fill').value;
 assert.equal(msg.username,'owned-user');f.send('filled',{requestId:msg.requestId,targetId:'wrong',ok:true});assert.equal(f.manager.fills.size,1);
 f.send('filled',{requestId:msg.requestId,targetId:'form-1',ok:true});assert.deepEqual(await promise,{filled:true});f.dispose();
});
test('form notifications retain the authoritative selected form when another pane reports a plain input',async()=>{
 const f=fixture();await f.manager.changed();f.send('focus',{targetId:'login-form',hasPassword:true});
 const other=new EventEmitter();other.id=11;other.mainFrame={url:'https://plain.example/'};other.getURL=()=>other.mainFrame.url;other.isDestroyed=()=>false;other.send=()=>{};
 f.browser.mouseDesktops.bank.members.other='a';f.manager.track(other,{id:'other',project:'mouse',visible:true});
 const event={sender:other,senderFrame:other.mainFrame};f.manager.receive('mouse:password-page-ready',event,{documentId:'other-document'});
 const send=(hasPassword)=>f.manager.receive('mouse:password-focus',event,{documentId:'other-document',nonce:f.manager.pages.get(11).nonce,targetId:'other-form',hasPassword});
 f.advance(1);send(false);
 assert.deepEqual(f.manager.context(),{origin:'https://login.example',hasForm:true});
 assert.deepEqual(f.events.at(-1).value,{kind:'form',origin:'https://login.example',hasPassword:true});
 await f.manager.call('authorize',{id:'credential',purpose:'fill',origin:'https://plain.example',password:'master'});
 assert.equal(f.auth.at(-1).origin,'https://login.example');
 f.advance(1);send(true);
 assert.deepEqual(f.events.at(-1).value,{kind:'form',origin:'https://plain.example',hasPassword:true});
 f.browser.mouseDesktops.bank.members.other='b';send(false);
 assert.deepEqual(f.events.at(-1).value,{kind:'form',origin:'https://login.example',hasPassword:true});
 f.send('focus',{targetId:'login-form',hasPassword:false});
 assert.deepEqual(f.manager.context(),{origin:'',hasForm:false});
 assert.deepEqual(f.events.at(-1).value,{kind:'form',origin:'',hasPassword:false});
 await assert.rejects(f.manager.call('authorize',{id:'credential',purpose:'fill',password:'master'}),/выберите поле/);f.dispose();
});
test('navigation, desktop changes and a replaced document cannot receive an awaited secret',async()=>{
 const f=fixture();await f.manager.changed();f.send('focus',{targetId:'form-1',hasPassword:true});let release;
 f.vault.fill=async({origin},writer)=>{await new Promise(resolve=>release=resolve);return writer({origin,username:'u',password:'secret'});};
 const pending=f.manager.call('fill',{id:'credential'});await tick();f.browser.mouseDesktops.bank.active='b';release();await assert.rejects(pending,{code:'MOUSE_PASSWORD_CANCELLED'});assert.equal(f.messages.filter(m=>m.channel==='mouse:password-fill').length,0);
 f.browser.mouseDesktops.bank.active='a';f.wc.emit('did-start-navigation',{},'https://other.example',false,true);assert.equal(f.manager.context().hasForm,false);assert.throws(()=>f.send('focus',{nonce:'old',targetId:'form-1',hasPassword:true}));f.dispose();
});
test('BFCache-style page-ready replaces the nonce and rejects a pending fill immediately',async()=>{
 const f=fixture();await f.manager.changed();f.send('focus',{targetId:'form-1',hasPassword:true});const pending=f.manager.call('fill',{id:'credential'});await tick();const old=f.manager.pages.get(10).nonce;f.send('page-ready');await assert.rejects(pending,{code:'MOUSE_PASSWORD_CANCELLED'});assert.notEqual(f.manager.pages.get(10).nonce,old);assert.equal(f.manager.context().hasForm,false);f.dispose();
});
test('suspend and screen lock are independent; resume cannot unblock a locked screen',async()=>{
 const f=fixture();f.power.emit('lock-screen');f.power.emit('suspend');f.power.emit('resume');assert.equal(f.manager.allowed(),false);f.power.emit('unlock-screen');await tick();assert.equal(f.manager.allowed(),true);assert.equal(f.vault.state.unlocked,false);f.dispose();
});
test('a cancelled asynchronous recovery copy is cleared, but later user clipboard is preserved',async()=>{
 const f=fixture();f.manager.lastRecovery='OWNED-RECOVERY';f.deferWrite();const copied=f.manager.call('copy-recovery');await tick();f.private();f.releaseWrite();await assert.rejects(copied,{code:'MOUSE_PASSWORD_CANCELLED'});await f.manager.flush();assert.equal(f.clipboard(),'');f.dispose();
 const g=fixture();g.manager.lastRecovery='OWNED-RECOVERY';await g.manager.call('copy-recovery');assert.equal(g.clipboard(),'OWNED-RECOVERY');g.clipboard('user text');g.manager.cancel('user');await g.manager.flush();assert.equal(g.clipboard(),'user text');g.dispose();
});
test('disposal removes page, power and IPC listeners without preserving recovery or login candidates',async()=>{
 const f=fixture();f.manager.lastRecovery='r';f.send('submit',{username:'u',password:'s'});f.dispose();await f.manager.flush();assert.equal(f.handlers.size,0);assert.equal(f.wc.listenerCount('did-start-navigation'),0);assert.equal(f.power.listenerCount('resume'),0);assert.equal(f.manager.pages.size,0);assert.equal(f.manager.pending.size,0);assert.equal(f.manager.lastRecovery,'');assert.equal(f.timers.size,0);
});

test('manual save requires unlocked, acknowledged account and a bare HTTPS origin',async()=>{
 const f=fixture(),state={...f.vault.state,accountId:'2',accountBound:true};
 f.vault.state=()=>state;f.vault.status=async()=>({...state});
 const data={site:'example.org',username:'test',password:'dummy'};
 for(const site of ['http://example.org','https://u@example.org','example.org/path'])await assert.rejects(f.manager.call('manual',{...data,site}));
 for(const k of ['accountBound','recoveryAcknowledged','unlocked']){
  state[k]=false;await assert.rejects(f.manager.call('manual',data));state[k]=true;
 }
 assert.equal(f.writes.length,0);await f.manager.call('manual',data);
 assert.equal(f.writes[0].origin,'https://example.org');f.manager.dispose();
});

test('local prompt needs affirmative consent and private transition invalidates it',async()=>{
 for(const choice of ['accept','reject','private']){
  const f=fixture();let respond;
  f.manager.confirmLocalSave=site=>{assert.equal(site,'https://login.example');return new Promise(resolve=>respond=resolve);};
  await f.manager.changed();f.send('submit',{username:'example',password:'dummy'});
  if(choice==='private')f.private();
  respond(choice!=='reject');await tick();
  assert.equal(f.writes.length,choice==='accept'?1:0);
  assert.equal(f.manager.pending.size,0);f.manager.dispose();
 }
});
