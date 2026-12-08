'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module'),{EventEmitter}=require('node:events');
const {createMouseCapturePriority}=require('./mouse/capture-priority.js');
function priorityFixture(){
 const handlers=new Map(),focusEvents=[];let remote,opened=0,cancelled=0,release;
 const rect={left:900,top:720,right:930,bottom:750,width:30,height:30};
 const button={id:'screenshot-button',contains:node=>node===button,getBoundingClientRect:()=>rect};
 const source={isConnected:true,selectionStart:2,selectionEnd:6,selectionDirection:'backward',focus(){focusEvents.push(['focus',scope.active()]);doc.activeElement=this;},setSelectionRange(...value){focusEvents.push(['selection',...value]);}};
 const doc={activeElement:source,querySelector:()=>button};
 const win={getComputedStyle:()=>({visibility:'visible'}),addEventListener:(type,fn)=>handlers.set(type,fn),removeEventListener:type=>handlers.delete(type)};
 const scope=createMouseCapturePriority({N:{test:true,onCaptureSession:fn=>{remote=fn;return()=>{remote=null;};}},document:doc,window:win,open:()=>{opened++;release=scope.begin();},cancel:()=>{cancelled++;release?.();}});
 function event(type,target=button,args={}){const value={type,target,button:0,isPrimary:true,pointerId:3,detail:type==='click'?1:0,clientX:915,clientY:735,isTrusted:true,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;},...args};handlers.get(type)?.(value);return value;}
 return{scope,doc,source,button,rect,handlers,focusEvents,event,remote:value=>remote(value),release:()=>release?.(),get opened(){return opened;},get cancelled(){return cancelled;}};
}
test('the source screenshot press wins before outside dismissal, focus and its later click',()=>{
 const f=priorityFixture(),down=f.event('pointerdown');assert.ok(down.prevented&&down.stopped);assert.equal(f.opened,1);assert.equal(f.doc.activeElement,f.source);assert.ok(f.scope.active());
 const up=f.event('pointerup',{closest:()=>({id:'capture-dialog'})});assert.ok(up.stopped);const click=f.event('click');assert.ok(click.stopped);assert.equal(f.opened,1);
 assert.deepEqual(f.scope.test.read().map(e=>[e.type,e.trusted,e.route,e.button]),[['pointerdown',true,'button',0]]);
 f.release();assert.equal(f.scope.active(),false);assert.deepEqual(f.focusEvents,[['focus',true],['selection',2,6,'backward']]);f.release();assert.equal(f.focusEvents.length,2);
});
test('keyboard activation and Escape belong only to the capture editor',()=>{
 const f=priorityFixture();f.event('click',f.button,{detail:0});assert.equal(f.opened,1);
 const editor={closest:selector=>selector==='#capture-dialog'?{}:null},escape=f.event('keydown',editor,{key:'Escape',isComposing:false});assert.ok(escape.stopped&&escape.prevented);assert.equal(f.cancelled,1);assert.equal(f.scope.active(),false);
});
test('visible screenshot icon under a modal backdrop works without accepting covered dialog controls',()=>{
 for(const covered of [false,true]){
  const f=priorityFixture(),modal={tagName:'DIALOG',id:'desktop-tray',open:true,getBoundingClientRect:()=>covered?{left:800,top:700,right:1000,bottom:760}:{left:20,top:400,right:1000,bottom:700}};
  f.event('pointerdown',modal);assert.equal(f.opened,covered?0:1);f.release();
 }
});
test('ordinary outside clicks, right buttons and finished sessions retain dismissal behavior',()=>{
 const f=priorityFixture(),other={closest:()=>null};assert.equal(f.event('pointerdown',other).stopped,undefined);assert.equal(f.event('pointerdown',f.button,{button:2}).stopped,undefined);
 f.event('pointerdown');assert.ok(f.event('pointerdown',other).stopped);f.release();assert.equal(f.event('pointerdown',other).stopped,undefined);
});
test('global capture lease ignores stale completion and never steals source focus',()=>{
 const f=priorityFixture();f.remote({id:1,active:true});f.remote({id:2,active:true});f.remote({id:1,active:false});assert.ok(f.scope.active());f.remote({id:2,active:false});assert.equal(f.scope.active(),false);assert.deepEqual(f.focusEvents,[]);f.scope.dispose();assert.equal(f.handlers.size,0);
});
test('a detached editor that rejects caret restoration cannot retain the capture lease',()=>{
 const f=priorityFixture();f.source.setSelectionRange=()=>{throw Error('changed input type');};f.event('pointerdown');assert.throws(()=>f.release(),/changed input type/);assert.equal(f.scope.active(),false);f.release();
});
test('the actual Settings screenshot action preserves its panel while other navigation still closes it',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'mouse/settings-panel.js'),'utf8'),line=source.split('\n').find(line=>line.includes("d.addEventListener('click',e=>{const page="));assert.ok(line);
 for(const name of ['screenshot','history']){
  const order=[];let listener,task;vm.runInNewContext(line,{d:{addEventListener:(_type,fn)=>listener=fn},close:()=>order.push('close'),action:async value=>order.push(value),run:fn=>task=fn()});
  listener({target:{closest:selector=>selector==='[data-settings-action]'?{dataset:{settingsAction:name}}:null}});await task;assert.deepEqual(order,name==='screenshot'?['screenshot']:['close','history']);
 }
});
const localRequire=createRequire(path.join(__dirname,'mouse-shell.cjs')),host={exports:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'mouse-shell.cjs'),'utf8'),{module:host,exports:host.exports,require:id=>id==='electron'?{}:localRequire(id),Buffer,URL,AbortSignal});
function image(w,h){const bytes=Buffer.alloc(24);Buffer.from('89504e470d0a1a0a','hex').copy(bytes);bytes.writeUInt32BE(w,16);bytes.writeUInt32BE(h,20);return{isEmpty:()=>false,toPNG:()=>bytes};}
function sceneFixture(){
 const calls=[],make=(name,bounds)=>{const wc=Object.assign(new EventEmitter(),{isDestroyed:()=>false,getURL:()=>name,capturePage:async()=>{calls.push(name);return image(bounds.width,bounds.height);}});return{children:[],webContents:wc,getBounds:()=>({...bounds}),getVisible:()=>true};};
 const shell=make('shell',{x:0,y:0,width:1000,height:760}),page=make('page',{x:0,y:60,width:800,height:660}),flash=make('flash',{x:800,y:60,width:200,height:660}),root={children:[page,flash,shell]};
 const item={view:page,visible:true,navigationEpoch:1,bounds:page.getBounds(),captureGeometry:{clip:page.getBounds(),roundBottom:12}};
 const win={mouseShellView:shell,contentView:root,webContents:shell.webContents,getContentSize:()=>[1000,760],isDestroyed:()=>false,capturePage:()=>shell.webContents.capturePage()},browser={tabs:new Map([['page',item]]),providers:new Map()};
 return{win,browser,shell,page,flash,root,calls};
}
test('actual View order places raised Settings/Nora shell over native pages and Flash',async()=>{
 const f=sceneFixture(),result=await host.exports.captureBrowser(f.win,f.browser);assert.equal(result.shellIndex,2);assert.equal(result.shellVisible,true);assert.equal(result.layers.length,2);assert.equal(result.layers[1].x,800);assert.equal(result.layers[0].roundBottom,12);assert.deepEqual(f.calls,['shell','page','flash']);
 f.root.children=[f.shell,f.page,f.flash];const normal=await host.exports.captureBrowser(f.win,f.browser);assert.equal(normal.shellIndex,0);
});
test('a changed actual native stack or sidebar navigation refuses a mixed frame',async()=>{
 for(const change of ['order','navigation']){
  const f=sceneFixture();let finish;f.page.webContents.capturePage=()=>new Promise(resolve=>finish=resolve);const pending=host.exports.captureBrowser(f.win,f.browser);while(!finish)await new Promise(setImmediate);
  if(change==='order')f.root.children=[f.shell,f.page,f.flash];else f.flash.webContents.emit('did-start-navigation');finish(image(800,660));await assert.rejects(pending,/Окно изменилось/);assert.equal(f.flash.webContents.listenerCount('did-start-navigation'),0);
 }
});
test('production editor reads a frozen frame before any show or focus and releases failures',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'mouse/capture.js'),'utf8'),start=source.indexOf(" async function open(kind='browser')"),end=source.indexOf('\n async function openImage',start),body=source.slice(start,end);assert.ok(start>0&&end>start);
 for(const fail of [false,true]){
  const order=[];let resolve;const context=vm.createContext({N:{capture:()=>{order.push('read');return new Promise(r=>resolve=r);}},priority:{begin:()=>{order.push('begin');return()=>order.push('release');}},compose:async data=>{assert.equal(data,'frozen');order.push('compose');if(fail)throw Error('decode');return data;},show:async()=>order.push('show'),d:{},reset:()=>order.push('reset'),locale:()=> 'ru',c:{focus:()=>order.push('focus')},feedback:()=>order.push('feedback')});
  vm.runInContext('let busy=false,opened=false,full,releasePriority;const release=()=>{releasePriority?.();releasePriority=null;};'+body+';globalThis.open=open;',context);
  const pending=context.open();assert.deepEqual(order,['begin','read']);resolve('frozen');if(fail){await assert.rejects(pending,/decode/);assert.deepEqual(order,['begin','read','compose','release']);}else{await pending;assert.deepEqual(order,['begin','read','compose','show','reset','focus','feedback']);}
 }
});
