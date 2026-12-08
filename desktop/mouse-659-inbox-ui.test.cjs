'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),createDOM=require('./testfixtures/mouse-account-dom.cjs');
const source=fs.readFileSync(path.join(__dirname,'mouse/connections-inbox.js'),'utf8'),settle=async()=>{for(let i=0;i<5;i++)await new Promise(resolve=>setImmediate(resolve));};
const item=(id,purpose='files')=>({requestId:id.repeat(43),purpose,intent:'send',expiresAt:Date.now()+300000,peer:{name:'Owned peer '+id,accountId:id==='a'?7:8,deviceId:'1'.repeat(32)}});
async function fixture({focused=true,privateMode=false,incoming=[item('a')]}={}){
 const document=createDOM(),make=document.createElement,events=new Map(),calls=[],errors=[];let receive,opens=0,state={available:true,incoming};
 function decorate(e){e.prepend=(...nodes)=>{const old=[...e.children];e.replaceChildren(...nodes,...old);};e.remove=()=>{if(e.parentElement)e.parentElement.children=e.parentElement.children.filter(x=>x!==e);e.parentElement=null;};return e;}
 document.createElement=tag=>decorate(make(tag));document.hasFocus=()=>focused;
 const footer=document.createElement('div');footer.id='footer-right';document.body.append(footer);
 const model={ready:true,privateMode,locale:'ru'},N={platform:'darwin',onConnectionRequests:fn=>{receive=fn;return()=>{receive=null;};},connectionInbox:async(action,payload)=>{
  calls.push({action,payload});if(action==='state')return state;
  if(action==='decline'){state={...state,incoming:state.incoming.filter(x=>x.requestId!==payload.requestId)};receive(state);return{requestId:payload.requestId,status:'declined'};}
  if(action==='open-surface')return{opened:true};throw Error('Unexpected fixture action');
 }};
 const context={document,window:{addEventListener:(name,fn)=>events.set(name,fn),removeEventListener:name=>events.delete(name)},MouseChromeIcons:require('./mouse/chrome-icons.js'),Date};
 vm.runInNewContext(source,context);const ui=context.createMouseConnectionInbox({N,model,show:async d=>{opens++;d.show();},status:message=>errors.push(message),changed(){}});await settle();
 return{ui,calls,errors,model,document,events,dialog:document.querySelector('dialog'),button:document.querySelector('#connection-requests-button'),emit:s=>{state=s;receive?.(s);},opens:()=>opens,focus:async()=>{focused=true;events.get('focus')?.();await settle();}};
}
test('a foreground incoming request shows verified identity without accepting or enabling any capability',async()=>{
 const f=await fixture();assert.equal(f.opens(),1);assert.equal(f.dialog.open,true);assert.match(f.dialog.textContent,/Mouse ID 7/);assert.deepEqual(f.calls.map(x=>x.action),['state']);
 f.dialog.querySelector('#connection-inbox-close').dispatch('click');assert.equal(f.dialog.open,false);assert.equal(f.calls.some(x=>x.action==='decline'),false);
 await f.focus();assert.equal(f.opens(),1,'A dismissed request does not immediately reopen');
 f.button.dispatch('click');await settle();assert.equal(f.opens(),2);
 f.dialog.querySelector('li button').dispatch('click');await settle();assert.deepEqual(JSON.parse(JSON.stringify(f.calls.at(-1))),{action:'open-surface',payload:{surface:'files'}});assert.equal(f.dialog.open,false);
 assert.equal(f.calls.some(x=>/accept|capture|share|join/.test(x.action)),false);assert.deepEqual(f.errors,[]);
});
test('explicit rejection removes only that request and keeps the remaining inbox state',async()=>{
 const f=await fixture({incoming:[item('a'),item('b','files')]});const row=f.dialog.querySelector('li');row.querySelectorAll('button')[1].dispatch('click');await settle();
 assert.equal(f.dialog.querySelectorAll('li').length,1);assert.match(f.dialog.textContent,/Mouse ID 8/);assert.equal(f.button.hidden,false);
 assert.deepEqual(JSON.parse(JSON.stringify(f.calls.filter(x=>x.action==='decline'))),[{action:'decline',payload:{requestId:'a'.repeat(43)}}]);
 f.dialog.querySelector('li button').dispatch('click');await settle();assert.equal(f.calls.at(-1).payload.surface,'files');assert.deepEqual(f.errors,[]);
});
test('background and private Home never auto-open requests; outside dismissal is not a refusal',async()=>{
 const f=await fixture({focused:false});assert.equal(f.opens(),0);assert.equal(f.button.hidden,false);await f.focus();assert.equal(f.opens(),1);
 f.dialog.dispatch('click',{target:f.dialog,clientX:0,clientY:0});assert.equal(f.dialog.open,false);assert.equal(f.calls.some(x=>x.action==='decline'),false);
 f.model.privateMode=true;f.emit({available:true,incoming:[item('b')]});await settle();assert.equal(f.button.hidden,true);assert.equal(f.dialog.open,false);assert.equal(f.opens(),1);
 const privateHome=await fixture({privateMode:true});assert.equal(privateHome.opens(),0);assert.equal(privateHome.button.hidden,true);
});

test('a stale screen request never opens a dialog or creates an actionable Port row',async()=>{
 const screen=item('s','screen'),f=await fixture({incoming:[screen]});assert.equal(f.opens(),0);assert.equal(f.button.hidden,true);assert.equal(f.dialog.querySelectorAll('li').length,0);
 f.emit({available:true,incoming:[screen,item('a','files')]});await settle();assert.equal(f.opens(),1);assert.equal(f.dialog.querySelectorAll('li').length,1);assert.match(f.dialog.textContent,/Mouse ID 7/);assert.equal(f.dialog.textContent.includes('Порт'),false);
 f.dialog.querySelector('li button').dispatch('click');await settle();assert.deepEqual(JSON.parse(JSON.stringify(f.calls.at(-1))),{action:'open-surface',payload:{surface:'files'}});assert.deepEqual(f.errors,[]);
});
