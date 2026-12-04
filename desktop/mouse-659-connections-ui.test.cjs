'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {EventEmitter}=require('node:events');
const createDOM=require('./testfixtures/mouse-account-dom.cjs');
const root=path.join(__dirname,'mouse'),html=fs.readFileSync(path.join(root,'flash/index.html'),'utf8');
const settle=async()=>{for(let i=0;i<5;i++)await new Promise(resolve=>setImmediate(resolve));};
const peer={accountId:42,deviceId:'b'.repeat(32),name:'Owned peer',deviceName:'Owned device',capabilities:['files','screen']};
async function fixture({surface='port',mode='home',incoming=[],contacts=[],devices=[peer],policy={codeOnlyUntil:0,declinedTargetCount:0},hooks={},nativeViewer=false}={}){
 const doc=createDOM(),calls=[],timers=[],events=new Map(),flow={busy:false,running:false,mode,hasSource:false,homeReady:false,localSharing:false},reply={incoming,outgoing:[],policy};
 doc.body.innerHTML=html.match(/<body>([\s\S]*?)<\/body>/)[1];doc.getElementById=id=>doc.querySelector('#'+id);
 const decorate=element=>{element.click=()=>{if(!element.disabled)element.dispatch('click');};return element;};for(const e of doc.querySelectorAll('*'))decorate(e);const make=doc.createElement;doc.createElement=tag=>decorate(make(tag));
 const $=id=>doc.getElementById(id),call=async(action,payload={})=>{calls.push({action,payload});
  if(hooks.call){const result=await hooks.call(action,payload);if(result!==undefined)return result;}
  if(action==='account-requests')return structuredClone(reply);if(action==='list-contacts')return structuredClone(contacts);if(action==='account-devices')return{devices:structuredClone(devices)};
  if(action==='account-request-create')return{requestId:'R'.repeat(43),status:'pending',expiresAt:Date.now()+300000,peer,policy:reply.policy};
  if(action==='account-request-decision')return{requestId:payload.requestId,status:payload.decision==='accept'?'accepted':'declined',policy:reply.policy};
  if(action==='viewer-state')return{fullscreen:false};if(action==='viewer-fullscreen')return{fullscreen:payload.enabled};return{ok:true};};
 const context={document:doc,window:{addEventListener:(name,fn)=>events.set(name,fn),removeEventListener:(name,fn)=>{if(events.get(name)===fn)events.delete(name);}},Date,setTimeout:fn=>{timers.push(fn);return timers.length;},clearTimeout(){},MouseChromeIcons:require('./mouse/chrome-icons.js'),MousePortNative:hooks.portNative};
 const ipc=new EventEmitter(),nativeChannel='mouse:port-native:'+'a'.repeat(32);
 if(nativeViewer){
  ipc.invoke=(channel,action,payload)=>{assert.equal(channel,nativeChannel);return call(action,payload);};
  context.process={isMainFrame:true,argv:['--mouse-port-channel='+nativeChannel]};
  context.require=name=>{assert.equal(name,'electron');return{ipcRenderer:ipc,contextBridge:{exposeInMainWorld:(name,api)=>{context[name]=api;}}};};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'mouse-port-home-preload.cjs'),'utf8'),context);
 }
 for(const file of ['connection-ui.js','port-viewer.js'])vm.runInNewContext(fs.readFileSync(path.join(root,'flash',file),'utf8'),context);
 let ui,viewer;const errors=[],pendingChanges=[],run=async fn=>{if(flow.busy)return;flow.busy=true;ui?.controls();try{await fn();}catch(error){if(error.code!=='CONNECTION_CANCELLED')errors.push(error.message);}finally{flow.busy=false;ui?.controls();viewer?.sync();}};
 const alive=lifecycle=>{if(lifecycle&&!lifecycle.isCurrent())throw Object.assign(Error('Подключение отменено.'),{code:'CONNECTION_CANCELLED'});};
 const config={surface,account:{accountId:7},connectionRequests:{version:1},locale:'ru'};
 ui=context.MouseConnectionUI.create({document:doc,config,call,run,state:()=>flow,
  prepare:async(p,purpose,requestId,lifecycle)=>{calls.push({action:'prepare',payload:{peer:p,purpose,requestId}});await hooks.prepare?.(lifecycle);alive(lifecycle);flow.running=true;return'synthetic-verified-invite';},
  bind:async requestId=>{await hooks.bind?.(requestId);},
  join:async(invite,p,purpose,requestId,lifecycle)=>{calls.push({action:'join',payload:{invite,peer:p,purpose,requestId},busy:flow.busy,pending:ui.hasPending()});await hooks.join?.(lifecycle);alive(lifecycle);flow.running=true;},
  stop:async()=>{calls.push({action:'stop'});flow.running=false;},selectFiles:async lifecycle=>{calls.push({action:'choose-files'});await hooks.selectFiles?.(lifecycle);alive(lifecycle);flow.hasSource=true;},onError:e=>errors.push(e.message),
  onPendingChange:()=>pendingChanges.push({pending:ui?.hasPending()??false,busy:flow.busy})});
 viewer=context.MousePortViewer.create({document:doc,config,call:nativeViewer?context.MousePortNative.call:call,run,state:()=>flow,stop:async()=>{flow.running=false;flow.homeReady=false;}});
 await settle();return{doc,$,calls,flow,reply,errors,pendingChanges,ui,viewer,events,ipc,nativeChannel,click:async id=>{$(id).click();await settle();},poll:async()=>{await timers.shift()?.();await settle();}};
}
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};}
test('one Mouse ID resolves a current device and sends a request without copying a code or approving RTC',async()=>{
 const f=await fixture();f.$('id-recipient').value='42';await f.click('id-send');
 const request=f.calls.find(c=>c.action==='account-request-create');assert.deepEqual(JSON.parse(JSON.stringify(request.payload)),{accountId:42,deviceId:peer.deviceId,purpose:'screen',intent:'send',invite:'synthetic-verified-invite'});
 assert.equal(f.calls.filter(c=>c.action==='prepare').length,1);assert.equal(f.calls.some(c=>/accept|home-share|identity-sign|copy/.test(c.action)),false);
 assert.equal(f.$('id-cancel').hidden,false);assert.equal(f.$('id-send').disabled,true);assert.deepEqual(f.errors,[]);
 await f.click('id-cancel');assert.ok(f.calls.some(c=>c.action==='account-request-cancel'));assert.equal(f.calls.some(c=>c.action==='account-request-decision'),false,'Cancellation is not recipient rejection');
});
test('a receiving device can request files before selecting any source and joins only a verified accepted reply',async()=>{
 const f=await fixture({surface:'files',mode:'receive'});f.$('id-recipient').value='42';await f.click('id-send');
 const request=f.calls.find(c=>c.action==='account-request-create');assert.equal(request.payload.intent,'receive');assert.equal(Object.hasOwn(request.payload,'invite'),false);assert.equal(f.calls.some(c=>c.action==='prepare'||c.action==='choose-files'||c.action==='join'),false);
 f.reply.outgoing=[{requestId:'R'.repeat(43),status:'accepted',responseInvite:'synthetic-verified-response'}];await f.poll();
 assert.equal(f.calls.filter(c=>c.action==='join').length,1);assert.equal(f.calls.find(c=>c.action==='join').payload.invite,'synthetic-verified-response');assert.equal(f.calls.some(c=>c.action==='choose-files'),false);
});
test('an incoming request needs an explicit click; the requested file source is selected only after accepting',async()=>{
 const item={requestId:'I'.repeat(43),purpose:'files',intent:'receive',expiresAt:Date.now()+300000,peer};const f=await fixture({surface:'files',mode:'send',incoming:[item]});
 assert.equal(f.calls.some(c=>c.action==='prepare'||c.action==='join'||c.action==='account-request-decision'),false);
 f.$('id-incoming-list').querySelector('.primary').click();await settle();
 assert.deepEqual(f.calls.filter(c=>['choose-files','prepare','account-request-decision'].includes(c.action)).map(c=>c.action),['choose-files','prepare','account-request-decision']);
 assert.equal(f.calls.find(c=>c.action==='account-request-decision').payload.invite,'synthetic-verified-invite');assert.deepEqual(f.errors,[]);
});
test('another feature is opened explicitly and never accepts or starts sharing inside Files',async()=>{
 const f=await fixture({surface:'files',incoming:[{requestId:'I'.repeat(43),purpose:'screen',intent:'send',invite:'synthetic',expiresAt:Date.now()+300000,peer}]});
 const button=f.$('id-incoming-list').querySelector('.primary');assert.equal(button.textContent,'Открыть Порт');button.click();await settle();
 assert.deepEqual(JSON.parse(JSON.stringify(f.calls.find(c=>c.action==='open-surface').payload)),{surface:'port'});assert.equal(f.calls.some(c=>c.action==='account-request-decision'||c.action==='join'),false);
});
test('server policy disables ID requests and recent peers still require fresh lookup when allowed',async()=>{
 const blocked=await fixture({policy:{codeOnlyUntil:Date.now()+86400000,declinedTargetCount:2}});assert.equal(blocked.$('id-send').disabled,true);assert.equal(blocked.$('id-policy').hidden,false);await blocked.click('id-send');assert.equal(blocked.calls.some(c=>c.action==='account-request-create'),false);
 const f=await fixture({contacts:[{...peer,deviceId:'c'.repeat(32)}]});f.$('id-recent-list').querySelector('.id-recent-peer').click();await settle();
 assert.equal(f.calls.find(c=>c.action==='account-devices').payload.accountId,42);assert.equal(f.calls.find(c=>c.action==='account-request-create').payload.deviceId,peer.deviceId,'Uses newly discovered live device, not a saved capability');
});
test('connected Port has real viewer-state controls, distinct fullscreen directions and clean disconnect state',async()=>{
 const f=await fixture();assert.equal(f.doc.documentElement.dataset.portConnected,'false');f.flow.homeReady=true;f.flow.running=true;f.viewer.sync();
 assert.equal(f.doc.documentElement.dataset.portConnected,'true');assert.equal(f.$('port-toolbar').hidden,false);assert.equal(f.doc.documentElement.dataset.portSelection,'peer');
 const initial=f.$('port-fullscreen').querySelector('path').getAttribute('d');await f.click('port-fullscreen');assert.equal(f.calls.find(c=>c.action==='viewer-fullscreen').payload.enabled,true);assert.equal(f.$('port-fullscreen').getAttribute('aria-pressed'),'true');assert.notEqual(f.$('port-fullscreen').querySelector('path').getAttribute('d'),initial);
 f.events.get('mouse-port-viewer-state')({detail:{fullscreen:false}});assert.equal(f.$('port-fullscreen').querySelector('path').getAttribute('d'),initial);
 await f.click('port-end');assert.equal(f.doc.documentElement.dataset.portConnected,'false');assert.equal(f.$('port-toolbar').hidden,true);assert.deepEqual(f.errors,[]);
});

function nativeViewerEvents(){
 const listeners=new Set();let removed=0;
 return{bridge:{onViewerState(listener){listeners.add(listener);return()=>{removed++;listeners.delete(listener);};}},emit(value){for(const listener of listeners)listener(value);},get count(){return listeners.size;},get removed(){return removed;}};
}
test('Port consumes delayed native fullscreen and green/Escape state without optimistic icons',async()=>{
 const native=nativeViewerEvents(),f=await fixture({hooks:{portNative:native.bridge,call:action=>action==='viewer-fullscreen'?{fullscreen:false}:undefined}});
 assert.equal(native.count,1);const initial=f.$('port-fullscreen').querySelector('path').getAttribute('d');await f.click('port-fullscreen');
 assert.equal(f.$('port-fullscreen').getAttribute('aria-pressed'),'false','An unfinished native transition is not advertised as fullscreen');
 native.emit({fullscreen:true});assert.equal(f.$('port-fullscreen').getAttribute('aria-pressed'),'true');assert.notEqual(f.$('port-fullscreen').querySelector('path').getAttribute('d'),initial);
 native.emit({fullscreen:false});assert.equal(f.$('port-fullscreen').getAttribute('aria-pressed'),'false');assert.equal(f.$('port-fullscreen').querySelector('path').getAttribute('d'),initial);
 native.emit({fullscreen:true});native.emit({fullscreen:false});assert.equal(f.calls.filter(row=>row.action==='viewer-fullscreen').length,1,'Native green/Escape events update UI without issuing another toggle');assert.deepEqual(f.errors,[]);
});
test('new native state wins over delayed startup and fullscreen IPC replies',async()=>{
 const native=nativeViewerEvents(),initial=deferred(),toggle=deferred(),f=await fixture({hooks:{portNative:native.bridge,call:action=>action==='viewer-state'?initial.promise:action==='viewer-fullscreen'?toggle.promise:undefined}});
 native.emit({fullscreen:true});initial.resolve({fullscreen:false});await settle();assert.equal(f.$('port-fullscreen').getAttribute('aria-pressed'),'true');
 native.emit({fullscreen:false});await f.click('port-fullscreen');native.emit({fullscreen:true});toggle.resolve({fullscreen:false});await settle();
 assert.equal(f.$('port-fullscreen').getAttribute('aria-pressed'),'true');native.emit({fullscreen:false});assert.equal(f.$('port-fullscreen').getAttribute('aria-pressed'),'false');assert.deepEqual(f.errors,[]);
});
test('Port removes native and Android state listeners and ignores pending state after page teardown',async()=>{
 const native=nativeViewerEvents(),initial=deferred(),f=await fixture({hooks:{portNative:native.bridge,call:action=>action==='viewer-state'?initial.promise:undefined}});
 const android=f.events.get('mouse-port-viewer-state');native.emit({fullscreen:true});f.viewer.destroy();f.viewer.destroy();
 assert.equal(native.count,0);assert.equal(native.removed,1);assert.equal(f.events.has('mouse-port-viewer-state'),false);
 initial.resolve({fullscreen:false});android({detail:{fullscreen:false}});native.emit({fullscreen:false});f.viewer.sync();await settle();
 assert.equal(f.$('port-fullscreen').getAttribute('aria-pressed'),'true');assert.equal(f.doc.documentElement.dataset.portConnected,undefined);
});

test('Mac Port subscribes through its production preload to native fullscreen entry, exit and traffic-light events',async()=>{
 let actual=false;
 const f=await fixture({nativeViewer:true,hooks:{call:action=>['viewer-state','viewer-fullscreen'].includes(action)?{fullscreen:actual}:undefined}});
 f.flow.homeReady=true;f.viewer.sync();const control=f.$('port-fullscreen'),initial=control.querySelector('path').getAttribute('d');
 await f.click('port-fullscreen');assert.equal(f.calls.find(c=>c.action==='viewer-fullscreen').payload.enabled,true);
 assert.equal(control.getAttribute('aria-pressed'),'false','The command returns the actual pre-transition state');
 actual=true;f.ipc.emit(f.nativeChannel+':viewer-state',{}, {fullscreen:actual});await settle();
 assert.equal(control.getAttribute('aria-pressed'),'true');assert.equal(control.getAttribute('aria-label'),'Вернуть окно');assert.notEqual(control.querySelector('path').getAttribute('d'),initial);
 assert.equal(f.ipc.listenerCount(f.nativeChannel+':viewer-state'),1);
 await f.click('port-fullscreen');assert.equal(f.calls.filter(c=>c.action==='viewer-fullscreen').at(-1).payload.enabled,false);
 actual=false;f.ipc.emit(f.nativeChannel+':viewer-state',{}, {fullscreen:actual});await settle();
 assert.equal(control.getAttribute('aria-pressed'),'false');assert.equal(control.querySelector('path').getAttribute('d'),initial);
 const calls=f.calls.length;actual=true;f.ipc.emit(f.nativeChannel+':viewer-state',{}, {fullscreen:actual});await settle();
 assert.equal(control.getAttribute('aria-pressed'),'true','The native traffic-light entry does not need a renderer command');assert.equal(f.calls.length,calls);
 actual=false;f.ipc.emit(f.nativeChannel+':viewer-state',{}, {fullscreen:actual});f.ipc.emit(f.nativeChannel+':viewer-state',{}, {fullscreen:'true'});await settle();
 assert.equal(control.getAttribute('aria-pressed'),'false','Invalid native values do not change the accepted state');
 f.viewer.destroy();assert.equal(f.ipc.listenerCount(f.nativeChannel+':viewer-state'),0);assert.equal(f.events.has('mouse-port-viewer-state'),false);
 f.ipc.emit(f.nativeChannel+':viewer-state',{}, {fullscreen:true});await settle();assert.equal(control.getAttribute('aria-pressed'),'false');assert.deepEqual(f.errors,[]);
});

test('Mac Port native transitions cannot be overwritten by an older pending state or command response',async()=>{
 const initial=deferred(),command=deferred();
 const f=await fixture({nativeViewer:true,hooks:{call:action=>action==='viewer-state'?initial.promise:action==='viewer-fullscreen'?command.promise:undefined}});
 const control=f.$('port-fullscreen');f.ipc.emit(f.nativeChannel+':viewer-state',{}, {fullscreen:true});await settle();
 initial.resolve({fullscreen:false});await settle();assert.equal(control.getAttribute('aria-pressed'),'true');
 await f.click('port-fullscreen');assert.equal(f.calls.find(c=>c.action==='viewer-fullscreen').payload.enabled,false);
 f.ipc.emit(f.nativeChannel+':viewer-state',{}, {fullscreen:false});await settle();
 command.resolve({fullscreen:true});await settle();assert.equal(control.getAttribute('aria-pressed'),'false');assert.deepEqual(f.errors,[]);
 f.viewer.destroy();
});

test('accepted receive request waits for the action lane and cannot replace another running session',async()=>{
 const gate=deferred(),f=await fixture({surface:'files',mode:'receive',hooks:{join:()=>gate.promise}});f.$('id-recipient').value='42';await f.click('id-send');
 assert.equal(f.ui.hasPending(),true);assert.equal(f.flow.running,false);assert.ok(f.pendingChanges.some(value=>value.pending));
 f.reply.outgoing=[{requestId:'R'.repeat(43),status:'accepted',responseInvite:'synthetic-verified-response'}];
 f.flow.busy=true;await f.poll();assert.equal(f.calls.some(call=>call.action==='join'),false);assert.equal(f.ui.hasPending(),true);
 f.flow.busy=false;f.flow.running=true;await f.poll();assert.equal(f.calls.some(call=>call.action==='join'),false,'A pending receive request cannot reset an independently active RTC session');
 f.flow.running=false;const polling=f.poll();await settle();const join=f.calls.find(call=>call.action==='join');assert.equal(join.busy,true);assert.equal(join.pending,true);assert.equal(f.ui.hasPending(),true);assert.equal(f.$('id-send').disabled,true);
 gate.resolve();await polling;assert.equal(f.ui.hasPending(),false);assert.equal(f.flow.running,true);assert.equal(f.pendingChanges.at(-1).pending,false);assert.deepEqual(f.errors,[]);
});

test('local cancellation revokes a pending join guard before its native await resolves',async()=>{
 const gate=deferred(),f=await fixture({surface:'files',mode:'receive',hooks:{join:()=>gate.promise}});f.$('id-recipient').value='42';await f.click('id-send');
 f.reply.outgoing=[{requestId:'R'.repeat(43),status:'accepted',responseInvite:'synthetic-verified-response'}];const polling=f.poll();await settle();assert.equal(f.calls.filter(call=>call.action==='join').length,1);
 const cancelling=f.ui.cancelPending();assert.equal(f.ui.hasPending(),false,'Invalidation happens before server IO finishes');await cancelling;gate.resolve();await polling;
 assert.equal(f.flow.running,false);assert.equal(f.calls.filter(call=>call.action==='account-request-cancel').length,1);assert.deepEqual(f.errors,[]);assert.equal(f.$('id-request-status').textContent,'');
});

test('cancellation during create cancels the late server request without resurrecting local pending',async()=>{
 const gate=deferred(),f=await fixture({surface:'files',mode:'receive',hooks:{call:action=>action==='account-request-create'?gate.promise:undefined}});f.$('id-recipient').value='42';await f.click('id-send');
 assert.equal(f.flow.busy,true);await f.ui.cancelPending();gate.resolve({requestId:'R'.repeat(43),status:'pending',expiresAt:Date.now()+300000,peer,policy:f.reply.policy});await settle();
 assert.equal(f.ui.hasPending(),false);assert.equal(f.flow.running,false);assert.equal(f.calls.filter(call=>call.action==='account-request-cancel').length,1);assert.equal(f.$('id-cancel').hidden,true);assert.deepEqual(f.errors,[]);
});

test('Stop revokes the prepared session immediately even when server cancellation is delayed or fails',async()=>{
 const gate=deferred(),f=await fixture({hooks:{call:action=>action==='account-request-cancel'?gate.promise:undefined}});f.$('id-recipient').value='42';await f.click('id-send');assert.equal(f.flow.running,true);
 await f.click('id-cancel');assert.equal(f.ui.hasPending(),false);assert.equal(f.flow.running,false);assert.equal(f.calls.filter(call=>call.action==='stop').length,1);
 gate.reject(Error('Owned fixture API offline'));await settle();assert.equal(f.flow.busy,false);assert.deepEqual(f.errors,['Owned fixture API offline']);assert.equal(f.calls.some(call=>call.action==='account-request-decision'),false,'Local cancellation never becomes recipient rejection');
});

test('destroy invalidates an incoming acceptance and never joins its late reply',async()=>{
 const gate=deferred(),item={requestId:'I'.repeat(43),purpose:'screen',intent:'send',invite:'synthetic-verified',expiresAt:Date.now()+300000,peer};
 const f=await fixture({incoming:[item],hooks:{call:action=>action==='account-request-decision'?gate.promise:undefined}});f.$('id-incoming-list').querySelector('.primary').click();await settle();
 assert.equal(f.calls.filter(call=>call.action==='account-request-decision').length,1);f.ui.destroy();gate.resolve({status:'accepted',policy:f.reply.policy});await settle();
 assert.equal(f.calls.some(call=>call.action==='join'),false);assert.equal(f.flow.running,false);assert.deepEqual(f.errors,[]);
});

test('native lifecycle cancellation reaches source selection before any request or source is created',async()=>{
 const gate=deferred(),f=await fixture({surface:'files',mode:'send',hooks:{selectFiles:()=>gate.promise}});f.$('id-recipient').value='42';await f.click('id-send');
 assert.equal(f.calls.filter(call=>call.action==='choose-files').length,1);f.ui.destroy();gate.resolve();await settle();
 assert.equal(f.flow.hasSource,false);assert.equal(f.calls.some(call=>call.action==='prepare'||call.action==='account-request-create'),false);assert.deepEqual(f.errors,[]);
});

test('a declined receive request never stops an unrelated active session',async()=>{
 const f=await fixture({surface:'files',mode:'receive'});f.$('id-recipient').value='42';await f.click('id-send');f.flow.running=true;
 f.reply.outgoing=[{requestId:'R'.repeat(43),status:'declined'}];await f.poll();assert.equal(f.ui.hasPending(),false);assert.equal(f.flow.running,true);assert.equal(f.calls.some(call=>call.action==='stop'),false);assert.deepEqual(f.errors,[]);
});

test('a failed native binding cancels the request and stops only its prepared session',async()=>{
 const f=await fixture({hooks:{bind:async()=>{throw Error('Owned fixture binding refused');}}});f.$('id-recipient').value='42';await f.click('id-send');
 assert.equal(f.ui.hasPending(),false);assert.equal(f.flow.running,false);assert.equal(f.calls.filter(call=>call.action==='account-request-cancel').length,1);assert.equal(f.calls.filter(call=>call.action==='stop').length,1);assert.deepEqual(f.errors,['Owned fixture binding refused']);
});
