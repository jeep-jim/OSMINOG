'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createPasswordPageTools}=require('./mouse-password-page.cjs');

// Unit DOM collaborators only. Browser-generated trusted events are covered
// separately by the real Chromium password UI checker.
function fixture(){
 class Target{constructor(){this.listeners=new Map();}addEventListener(type,fn){if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(fn);}removeEventListener(type,fn){this.listeners.get(type)?.delete(fn);}emit(type,event={}){for(const fn of this.listeners.get(type)||[])fn(event);}}
 class Input{constructor(type,id){Object.assign(this,{localName:'input',type,id,name:id,autocomplete:type==='password'?'current-password':'username',isConnected:true,disabled:false,readOnly:false,events:[]});this._value='';}get value(){return this._value;}set value(value){this._value=value;}getBoundingClientRect(){return{width:100,height:30};}closest(){return this.form;}dispatchEvent(event){this.events.push(event.type);}}
 const document=new Target(),window=new Target(),sent=[];let receive,unsubscribed=false;
 const user=new Input('text','owned-user'),password=new Input('password','owned-password'),inputs=[user,password];
 const form={action:'https://owned.example/login',querySelectorAll:()=>inputs,closest(){return this;}};user.form=password.form=form;
 const body={localName:'body',querySelectorAll:()=>inputs,closest:()=>null};document.querySelectorAll=()=>inputs;document.activeElement=body;document.hasFocus=()=>true;
 Object.assign(window,{location:{href:'https://owned.example/login',origin:'https://owned.example'},crypto:{randomUUID:()=> 'owned-document'},getComputedStyle:()=>({visibility:'visible',display:'block'}),setTimeout:()=>0,HTMLInputElement:Input,Event:class{constructor(type){this.type=type;}}});
 const instance=createPasswordPageTools().listen({document,window,send:(channel,value)=>sent.push({channel,value}),subscribe:fn=>{receive=fn;return()=>{unsubscribed=true;};}});
 const policy=(fill=true,nonce='native-nonce')=>receive('policy',{documentId:'owned-document',nonce,fill,offerSave:true});
 const focus=(element=password,trusted=true)=>{document.activeElement=element;document.emit('focusin',{target:element,isTrusted:trusted});};
 const reports=()=>sent.filter(row=>row.channel==='mouse:password-focus');
 return{document,window,sent,user,password,form,body,policy,focus,reports,receive:(kind,value)=>receive(kind,value),instance,unsubscribed:()=>unsubscribed};
}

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
