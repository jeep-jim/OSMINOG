'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createPasswordPageTools}=require('./mouse-password-page.cjs');

// Unit DOM collaborators only. Browser-generated trusted events are covered
// separately by the real Chromium password UI checker.
function fixture({start=true,href='https://owned.example/login'}={}){
 class Target{constructor(){this.listeners=new Map();}addEventListener(type,fn){if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(fn);}removeEventListener(type,fn){this.listeners.get(type)?.delete(fn);}emit(type,event={}){for(const fn of this.listeners.get(type)||[])fn(event);}}
 class Input{constructor(type,id){Object.assign(this,{localName:'input',type,id,name:id,autocomplete:type==='password'?'current-password':'username',isConnected:true,disabled:false,readOnly:false,events:[]});this._value='';}get value(){return this._value;}set value(value){this._value=value;}getBoundingClientRect(){return{width:100,height:30};}closest(){return this.form;}dispatchEvent(event){this.events.push(event.type);}}
 const document=new Target(),window=new Target(),sent=[];let receive,unsubscribed=false;
 const user=new Input('text','owned-user'),password=new Input('password','owned-password'),inputs=[user,password];
 const form={action:'https://owned.example/login',querySelectorAll:()=>inputs,closest(){return this;}};user.form=password.form=form;
 const body={localName:'body',querySelectorAll:()=>inputs,closest:()=>null};document.querySelectorAll=()=>inputs;document.activeElement=body;document.hasFocus=()=>true;
 Object.assign(window,{location:new URL(href),crypto:{getRandomValues:a=>require('node:crypto').webcrypto.getRandomValues(a),randomUUID:()=> 'owned-document'},getComputedStyle:()=>({visibility:'visible',display:'block'}),setTimeout:()=>0,HTMLInputElement:Input,Event:class{constructor(type){this.type=type;}}});
 const instance=start?createPasswordPageTools().listen({document,window,send:(channel,value)=>sent.push({channel,value}),subscribe:fn=>{receive=fn;return()=>{unsubscribed=true;};}}):null;
 const policy=(fill=true,nonce='native-nonce')=>receive('policy',{documentId:'owned-document',nonce,fill,offerSave:true});
 const focus=(element=password,trusted=true)=>{document.activeElement=element;document.emit('focusin',{target:element,isTrusted:trusted});};
 const reports=()=>sent.filter(row=>row.channel==='mouse:password-focus');
 return{document,window,sent,user,password,form,body,policy,focus,reports,receive:(kind,value)=>receive(kind,value),instance,unsubscribed:()=>unsubscribed};
}

async function shippedPreload(){
 // Execute the actual Windows beforePack contract without writing a generated
 // file into the checkout. Every embedded factory is the production one.
 let bundled;
 const mac={module:{exports:{}},__dirname,require(name){
  if(name==='node:fs')return{readFileSync:fs.readFileSync,writeFileSync(file,bytes){assert.equal(file,path.join(__dirname,'page-pointer-preload.cjs'));bundled=bytes;}};
  return require(name);
 }};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'mouse-build.cjs'),'utf8'),mac);
 const windows={module:{exports:{}},require:name=>name==='./mouse-build.cjs'?mac.module.exports:require(name)};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'mouse-windows-build.cjs'),'utf8'),windows);
 assert.equal(windows.module.exports.beforePack,mac.module.exports.beforePack);
 assert.ok(windows.module.exports.files.includes('page-pointer-preload.cjs'));
 await windows.module.exports.beforePack();assert.equal(typeof bundled,'string');return bundled;
}
function preloadFixture(source,{platform='win32',mainFrame=true,privateMode=false,loading=false,href}={}){
 const f=fixture({start:false,href}),ipc=new Map(),bridges=[];
 f.document.readyState=loading?'loading':'complete';
 // Unrelated bundled theme/activity observers get ordinary inert DOM
 // collaborators. Password code, its IPC subscription and lifecycle execute.
 Object.assign(f.window,{document:f.document,performance:{now:()=>0},clearTimeout(){},requestAnimationFrame:()=>0,cancelAnimationFrame(){},
  MutationObserver:class{observe(){}disconnect(){}},matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}})});
 const context={crypto:f.window.crypto,document:f.document,window:f.window,location:f.window.location,URL,
  process:{platform,isMainFrame:mainFrame,argv:privateMode?['--mouse-private-page']:[]},
  require(name){assert.equal(name,'electron');return{webFrame:{insertCSS(){}},contextBridge:{exposeInMainWorld:(name,api)=>bridges.push({name,keys:Object.keys(api)})},
   ipcRenderer:{send:(channel,value)=>f.sent.push({channel,value}),on:(channel,fn)=>ipc.set(channel,fn),removeListener:(channel,fn)=>{if(ipc.get(channel)===fn)ipc.delete(channel);},
    invoke:async channel=>channel==='mouse:page-theme-state'?{enabled:false,revision:0}:{documentToken:'owned-document'}}};}};
 vm.runInNewContext(source,context,{timeout:1000});
 return{...f,ipc,bridges,receiveNative:(channel,value)=>ipc.get(channel)?.({},value),passwordMessages:()=>f.sent.filter(row=>row.channel.startsWith('mouse:password-'))};
}

test('actual bundled preload starts the same scoped password handshake on Mac, Windows and Linux',async()=>{
 const source=await shippedPreload();
 for(const platform of ['darwin','win32','linux'])for(const loading of [false,true]){
  const f=preloadFixture(source,{platform,loading});
  if(loading){assert.equal(f.passwordMessages().length,0);f.document.readyState='complete';f.document.emit('DOMContentLoaded');}
  const ready=f.passwordMessages();assert.equal(ready.length,1,platform+' ready handshake');assert.equal(ready[0].channel,'mouse:password-page-ready');assert.equal(ready[0].value.documentId,'owned-document');
  f.receiveNative('mouse:password-policy',{documentId:'owned-document',nonce:'first-nonce',fill:true,offerSave:true});
  f.focus(f.password,false);assert.equal(f.reports().length,0);f.focus();assert.equal(f.reports().length,1);assert.equal(f.reports()[0].value.nonce,'first-nonce');
  f.window.emit('pagehide');f.focus();assert.equal(f.reports().length,1);
  f.window.emit('pageshow');assert.equal(f.passwordMessages().filter(row=>row.channel==='mouse:password-page-ready').length,2);
  f.receiveNative('mouse:password-policy',{documentId:'owned-document',nonce:'next-nonce',fill:true,offerSave:true});assert.equal(f.reports().length,1);f.focus();assert.equal(f.reports().at(-1).value.nonce,'next-nonce');
  assert.deepEqual(f.bridges.map(row=>row.name),['browser']);assert.deepEqual(Array.from(f.bridges[0].keys),['setProgress']);
 }
});
test('bundled password listeners remain excluded from private, subframe and unsupported origins',async()=>{
 const source=await shippedPreload();
 for(const options of [{platform:'other'},{privateMode:true},{mainFrame:false},
                       {href:'http://untrusted.example/login'},{href:'file:///owned.html'}]){
  const f=preloadFixture(source,options);f.document.emit('DOMContentLoaded');f.window.emit('pageshow');f.focus();
  f.document.emit('submit',{target:f.form,isTrusted:true});
  assert.deepEqual(f.passwordMessages(),[],JSON.stringify(options));
  assert.equal(f.ipc.has('mouse:password-policy'),false);assert.equal(f.ipc.has('mouse:password-fill'),false);
 }
});
test('Windows bundled password submit and fill retain trusted-event, origin and nonce authority',async()=>{
 const f=preloadFixture(await shippedPreload());
 f.receiveNative('mouse:password-policy',{documentId:'owned-document',nonce:'native-nonce',fill:true,offerSave:true});f.focus();
 f.user.value='synthetic-user';f.password.value='synthetic-site-secret';
 f.document.emit('input',{target:f.password,isTrusted:false});f.document.emit('submit',{target:f.form,isTrusted:true});assert.equal(f.sent.filter(row=>row.channel==='mouse:password-submit').length,0);
 f.document.emit('input',{target:f.password,isTrusted:true});f.document.emit('submit',{target:f.form,isTrusted:false});assert.equal(f.sent.filter(row=>row.channel==='mouse:password-submit').length,0);
 f.form.action='https://other.example/login';f.document.emit('submit',{target:f.form,isTrusted:true});assert.equal(f.sent.filter(row=>row.channel==='mouse:password-submit').length,0);
 f.form.action='https://owned.example/login';f.document.emit('submit',{target:f.form,isTrusted:true});assert.equal(f.sent.filter(row=>row.channel==='mouse:password-submit').length,1);
 const targetId=f.reports().at(-1).value.targetId;f.user.value='';f.password.value='';
 const fill={documentId:'owned-document',nonce:'native-nonce',targetId,requestId:'synthetic-request',origin:'https://owned.example',username:'filled-user',password:'filled-secret'};
 for(const change of [{documentId:'other-document'},{nonce:'stale-nonce'},{origin:'https://other.example'},{targetId:'other-form'}]){f.receiveNative('mouse:password-fill',{...fill,...change});assert.equal(f.password.value,'');}
 f.receiveNative('mouse:password-fill',fill);assert.equal(f.user.value,'filled-user');assert.equal(f.password.value,'filled-secret');assert.equal(f.sent.at(-1).value.ok,true);
});

test('policy alone cannot select BODY or an input without an observed trusted focus',()=>{
 const f=fixture();f.policy();assert.equal(f.reports().length,0);
 f.document.activeElement=f.password;f.policy();assert.equal(f.reports().length,0);
 f.focus(f.password,false);f.policy();assert.equal(f.reports().length,0);f.instance.dispose();
});
test('one actual field focus may await the first nonce but policy cannot replay or restamp it',()=>{
 const f=fixture();f.focus();assert.equal(f.reports().length,0);f.policy();assert.equal(f.reports().length,1);
 const first=f.reports()[0];assert.equal(first.value.nonce,'native-nonce');assert.equal(first.value.hasPassword,true);
 f.policy();f.policy();assert.equal(f.reports().length,1);
 f.policy(true,'rotated-nonce');assert.equal(f.reports().length,1,'nonce rotation alone cannot restore a cancelled main selection');
 f.focus(f.user);assert.equal(f.reports().length,2);assert.equal(f.reports()[1].value.nonce,'rotated-nonce');f.instance.dispose();
});
test('first-handshake focus is discarded if its active field, form, connection or document focus changed',()=>{
 for(const change of [f=>{f.document.activeElement=f.body;},f=>{f.password.isConnected=false;},f=>{f.password.form={...f.form};},f=>{f.document.hasFocus=()=>false;},f=>f.window.emit('blur')]){
  const f=fixture();f.focus();change(f);f.policy();assert.equal(f.reports().length,0);f.instance.dispose();
 }
});
test('known disabled policy clears old focus and does not remember a focus made while disabled',()=>{
 const f=fixture();f.policy();f.focus();assert.equal(f.reports().length,1);
 f.policy(false);f.focus(f.user);f.policy(true);assert.equal(f.reports().length,1);
 f.focus(f.password);assert.equal(f.reports().length,2);f.instance.dispose();
});
test('pagehide and BFCache policy cannot restore an old selection without a new focus',()=>{
 const f=fixture();f.policy();f.focus();assert.equal(f.reports().length,1);
 f.window.emit('pagehide');f.window.emit('pageshow');f.policy(true,'bfcache-nonce');assert.equal(f.reports().length,1);
 f.focus();assert.equal(f.reports().length,2);assert.equal(f.reports()[1].value.nonce,'bfcache-nonce');f.instance.dispose();
});
test('authorized fill still reaches its exact remembered form while the shell owns focus',()=>{
 const f=fixture();f.policy();f.focus();const targetId=f.reports()[0].value.targetId;
 f.document.hasFocus=()=>false;
 f.receive('fill',{documentId:'owned-document',nonce:'native-nonce',targetId,requestId:'owned-request',origin:'https://owned.example',username:'owned-user',password:'owned-secret'});
 assert.equal(f.user.value,'owned-user');assert.equal(f.password.value,'owned-secret');assert.deepEqual(f.password.events,['input','change']);assert.equal(f.sent.at(-1).value.ok,true);
 f.instance.dispose();assert.equal(f.unsubscribed(),true);f.focus();f.policy();assert.equal(f.reports().length,1);
});

test('icon-only login asks once on real user action, eye button never offers',()=>{
 const f=fixture();f.policy();f.password.value='dummy';
 f.document.emit('input',{isTrusted:true,target:f.password});
 const press=(name,isTrusted)=>{const button={form:f.form,type:'button',getAttribute:()=>name,closest:()=>button};f.document.emit('click',{button:0,isTrusted,target:button});};
 const count=()=>f.sent.filter(x=>x.channel==='mouse:password-submit').length;
 press('Показать пароль',true);press('Sign in',false);assert.equal(count(),0);
 press('Sign in',true);assert.equal(count(),1);
});
