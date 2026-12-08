'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module'),{EventEmitter}=require('node:events');
const {createMouseCapturePriority}=require('./mouse/capture-priority.js');
function priorityFixture(){
 const handlers=new Map(),focusEvents=[];let remote,opened=0,cancelled=0,release;
 const rect={left:900,top:720,right:930,bottom:750,width:30,height:30};
 const button={id:'screenshot-button',contains:node=>node===button,getBoundingClientRect:()=>rect};
 const source={isConnected:true,selectionStart:2,selectionEnd:6,selectionDirection:'backward',focus(){focusEvents.push(['focus',scope.active()]);doc.activeElement=this;},setSelectionRange(...value){focusEvents.push(['selection',...value]);}};
 const dialogs=[],doc={activeElement:source,documentElement:{tagName:'HTML'},body:{tagName:'BODY'},querySelector:()=>button,querySelectorAll:selector=>{assert.equal(selector,'dialog[open]');return dialogs;}};
 const win={getComputedStyle:node=>({visibility:node.visibility||'visible',display:node.display||'block'}),addEventListener:(type,fn)=>handlers.set(type,fn),removeEventListener:type=>handlers.delete(type)};
 const scope=createMouseCapturePriority({N:{test:true,onCaptureSession:fn=>{remote=fn;return()=>{remote=null;};}},document:doc,window:win,open:()=>{opened++;release=scope.begin();},cancel:()=>{cancelled++;release?.();}});
 function event(type,target=button,args={}){const value={type,target,button:0,isPrimary:true,pointerId:3,detail:type==='click'?1:0,clientX:915,clientY:735,isTrusted:true,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;},...args};handlers.get(type)?.(value);return value;}
 return{scope,doc,source,button,rect,dialogs,handlers,focusEvents,event,remote:value=>remote(value),release:()=>release?.(),get opened(){return opened;},get cancelled(){return cancelled;}};
}
function modalNora({id='desktop-tray',covered=false,modal=true,open=true,...rest}={}){return{tagName:'DIALOG',id,open,hidden:false,matches:selector=>selector===':modal'&&modal,getBoundingClientRect:()=>covered?{left:800,top:700,right:1000,bottom:760}:{left:20,top:400,right:1000,bottom:700},...rest};}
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
test('HTML/BODY footer retarget wins before the actual Nora outside-dismiss handler only at the uncovered icon',()=>{
 const line=fs.readFileSync(path.join(__dirname,'mouse/desktops.js'),'utf8').split('\n').find(value=>value.includes("document.addEventListener('pointerdown',e=>{if(tray.hidden)return;"));assert.ok(line);
 for(const root of ['documentElement','body']){
  const f=priorityFixture(),tray=modalNora();f.dialogs.push(tray);let outside,closed=0;
  vm.runInNewContext(line,{document:{addEventListener:(_,fn)=>outside=fn},tray,button:{contains:()=>false,getBoundingClientRect:()=>({left:480,top:720,right:510,bottom:750})},motion:{goal:1},close:()=>{closed++;},open:()=>{throw Error('unexpected Nora reopen');}});
  const screenshot=f.event('pointerdown',f.doc[root]);if(!screenshot.stopped)outside(screenshot);
  assert.equal(f.opened,1,root);assert.equal(closed,0,root);assert.ok(screenshot.prevented&&screenshot.stopped);f.release();
  const ordinary=f.event('pointerdown',f.doc[root],{clientX:800});if(!ordinary.stopped)outside(ordinary);
  assert.equal(f.opened,1);assert.equal(closed,1,'normal footer outside-dismiss remains available');
 }
});
test('root retarget refuses a covered icon, other or additional modal, absent modal and dialog content',()=>{
 const cases=[
  {dialogs:[modalNora({covered:true})]},
  {dialogs:[modalNora({id:'settings-dialog'})]},
  {dialogs:[modalNora(),modalNora({id:'second-dialog'})]},
  {dialogs:[modalNora({modal:false})]},
  {dialogs:[]},
  {dialogs:[modalNora({open:false})]},
  {dialogs:[modalNora({hidden:true})]},
  {dialogs:[modalNora({visibility:'hidden'})]},
  {dialogs:[modalNora({display:'none'})]},
  {dialogs:[modalNora(),modalNora({id:'visible-nonmodal-cover',covered:true,modal:false})]},
  {dialogs:[modalNora()],target:{tagName:'DIV',id:'real-dialog-content'}},
  {dialogs:[modalNora()],target:{tagName:'BODY',id:'unrelated-node'}},
 ];
 for(const [index,value]of cases.entries())for(const root of ['documentElement','body']){
  const f=priorityFixture();f.dialogs.push(...value.dialogs);const event=f.event('pointerdown',value.target||f.doc[root]);
  assert.equal(f.opened,0,index+' / '+root);assert.equal(event.stopped,undefined);assert.equal(f.scope.active(),false);
 }
});
test('root retarget retains real screenshot visibility and bounds requirements',()=>{
 for(const change of [f=>{f.button.hidden=true;},f=>{f.button.disabled=true;},f=>{f.button.visibility='hidden';},f=>{f.button.display='none';},f=>{f.rect.width=0;}]){
  const f=priorityFixture();f.dialogs.push(modalNora());change(f);assert.equal(f.event('pointerdown',f.doc.documentElement).stopped,undefined);assert.equal(f.opened,0);
 }
});
test('renderer failure snapshot retains actual hit and modal geometry without field contents',()=>{
 const {captureInputState}=require('../tools/mouse665-capture-preservation-ui-check.cjs');
 const secret='private-field-content',root={tagName:'HTML',id:'',textContent:secret},button={tagName:'BUTTON',id:'screenshot-button',hidden:false,disabled:false,getBoundingClientRect:()=>({x:900,y:720,width:30,height:30})};
 const modal={tagName:'DIALOG',id:'desktop-tray',open:true,hidden:false,matches:selector=>selector===':modal',getBoundingClientRect:()=>({x:20,y:400,width:980,height:300}),innerHTML:secret};
 const context={Date:{now:()=>1234},document:{querySelector:()=>button,querySelectorAll:()=>[modal],elementFromPoint:(x,y)=>{assert.equal(x,915);assert.equal(y,735);return root;},activeElement:{id:'draft',tagName:'TEXTAREA',value:secret}},getComputedStyle:()=>({display:'block',visibility:'visible',bottom:'28px'}),MouseTest:{capture:{isOpen:()=>false}},MouseCapturePriority:{active:()=>false,test:{read:()=>[]}}};
 const value=JSON.parse(JSON.stringify(vm.runInNewContext('('+captureInputState.toString()+')()',context)));
 assert.deepEqual(value.hit,{id:'',tag:'HTML'});assert.equal(value.dialogs[0].modal,true);assert.equal(value.dialogs[0].backdropBottom,'28px');assert.equal(value.captureOpen,false);assert.equal(JSON.stringify(value).includes(secret),false);
});
test('actual renderer diagnostic listener retains pre-dismiss pointer target/path and excludes input values',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../tools/mouse665-capture-preservation-ui-check.cjs'),'utf8'),start=source.indexOf('  globalThis.__capturePointerEvents=[];'),end=source.indexOf('  // The native before-input/menu delivery',start);assert.ok(start>0&&end>start);
 const listeners=new Map(),root={tagName:'HTML',id:''},target={tagName:'BODY',id:'',value:'private-field-value',textContent:'private-field-value'};
 const context=vm.createContext({window:{addEventListener:(type,fn,capture)=>{assert.equal(capture,true);listeners.set(type,fn);}},document:{querySelectorAll:()=>[{id:'desktop-tray',matches:()=>true}]},Date:{now:()=>2468}});
 vm.runInContext(source.slice(start,end),context);listeners.get('pointerdown')({type:'pointerdown',target,isTrusted:true,button:0,pointerId:1,clientX:915,clientY:735,composedPath:()=>[target,root]});
 const [event]=JSON.parse(JSON.stringify(context.__capturePointerEvents));assert.deepEqual(event.target,{id:'',tag:'BODY'});assert.deepEqual(event.path,[{id:'',tag:'BODY'},{id:'',tag:'HTML'}]);assert.deepEqual(event.modalIds,['desktop-tray']);assert.equal(event.trusted,true);assert.equal(JSON.stringify(event).includes('private-field-value'),false);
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
