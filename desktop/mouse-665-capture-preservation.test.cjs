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
function nativeFooterFixture(root='documentElement'){
 const {readCaptureTarget,noraRootTarget}=require('./mouse-665-capture-preservation-smoke.cjs').fixtures;
 const rect={x:900,y:720,width:30,height:30},panelRect={x:20,y:400,width:980,height:300};
 const button={id:'screenshot-button',tagName:'BUTTON',hidden:false,disabled:false,display:'block',visibility:'visible',getBoundingClientRect:()=>rect,contains:node=>node===button};
 const dialog={id:'desktop-tray',tagName:'DIALOG',open:true,modal:true,hidden:false,display:'block',visibility:'visible',getBoundingClientRect:()=>panelRect,matches:selector=>selector===':modal'&&dialog.modal};
 const dialogs=[dialog],document={documentElement:{id:'',tagName:'HTML'},body:{id:'',tagName:'BODY'},activeElement:{value:'private-draft',focus(){throw Error('witness changed focus');}},querySelector:selector=>{assert.equal(selector,'#screenshot-button');return button;},querySelectorAll:selector=>{assert.equal(selector,'dialog[open]');return dialogs;}};
 let hit=document[root];document.elementFromPoint=(x,y)=>{assert.equal(x,915);assert.equal(y,735);return hit;};
 const before={panel:{selector:'#desktop-tray',open:true,hidden:false,visible:true,rect:panelRect},viewport:{width:1000,height:760}},context={document,innerWidth:1000,innerHeight:760,getComputedStyle:node=>({display:node.display,visibility:node.visibility})};
 const read=()=>JSON.parse(JSON.stringify(vm.runInNewContext('('+readCaptureTarget.toString()+')()',context)));
 return{read,accept:target=>noraRootTarget(target,before),before,button,dialog,dialogs,document,setHit:value=>{hit=value;}};
}
test('native footer witness observes exact root identity and visible Nora geometry without changing focus or UI',()=>{
 for(const root of ['documentElement','body']){
  const f=nativeFooterFixture(root),focus=f.document.activeElement,target=f.read();assert.equal(f.accept(target),true);assert.equal(target.rootRetarget.root,root);assert.equal(target.rootRetarget.dialogCount,1);assert.deepEqual(target.rootRetarget.dialogs[0].rect,f.before.panel.rect);
  assert.equal(f.document.activeElement,focus);assert.equal(f.dialog.open,true);assert.equal(f.dialog.hidden,false);assert.equal(JSON.stringify(target).includes('private-draft'),false);
  for(const hit of [{id:'',tagName:target.rootRetarget.tag},{id:'covered-control',tagName:'BUTTON'}]){f.setHit(hit);const foreign=f.read();assert.equal(foreign.rootRetarget,null);assert.equal(f.accept(foreign),false);}
 }
});
test('native root witness refuses booleans, foreign or extra modals, overlap, hidden buttons and stale geometry',()=>{
 const f=nativeFooterFixture(),original=f.read();
 const edits=[
  t=>{t.rootRetarget=true;},t=>{t.rootRetarget.root='foreign';},t=>{t.rootRetarget.tag='BODY';},t=>{t.hit='foreign-control';},
  t=>{t.rootRetarget.button.id='foreign-button';},t=>{t.rootRetarget.button.hidden=true;},t=>{t.rootRetarget.button.disabled=true;},t=>{t.rootRetarget.button.display='none';},t=>{t.rootRetarget.button.visibility='hidden';},
  t=>{t.rootRetarget.dialogs[0].id='settings-dialog';},t=>{t.rootRetarget.dialogs[0].open=false;},t=>{t.rootRetarget.dialogs[0].modal=false;},t=>{t.rootRetarget.dialogs[0].modal=1;},t=>{t.rootRetarget.dialogs[0].hidden=true;},t=>{t.rootRetarget.dialogs[0].visibility='hidden';},t=>{t.rootRetarget.dialogs[0].display='none';},
  t=>{t.rootRetarget.dialogs.push({...t.rootRetarget.dialogs[0],id:'second-modal'});t.rootRetarget.dialogCount++;},
  t=>{t.rootRetarget.dialogs.push({...t.rootRetarget.dialogs[0],id:'covering-dialog',modal:false,rect:{...t.rect}});t.rootRetarget.dialogCount++;},
  t=>{t.rootRetarget.dialogs[0].rect.height=350;},t=>{t.rootRetarget.dialogs[0].rect.width=true;},t=>{t.rootRetarget.dialogCount=true;},t=>{t.rootRetarget.dialogCount=2;},t=>{t.rootRetarget.viewport.width=true;},t=>{t.rootRetarget.viewport.width=1100;},t=>{t.rect.width=0;},t=>{t.x=true;},t=>{t.x++;},t=>{t.direct='true';},
 ];
 for(const [index,edit]of edits.entries()){const target=structuredClone(original);edit(target);assert.equal(f.accept(target),false,'refusal '+index);}
 const overlap=structuredClone(original),cover={...overlap.rootRetarget.dialogs[0],id:'covering-dialog',modal:false,rect:{...overlap.rect}};overlap.rootRetarget.dialogs.push(cover);overlap.rootRetarget.dialogCount=2;
 cover.hidden=true;assert.equal(f.accept(overlap),true);cover.hidden=false;cover.display='none';assert.equal(f.accept(overlap),true);
});
test('native hit observation retains direct button and actual dialog-backdrop routes',()=>{
 const f=nativeFooterFixture();f.setHit(f.button);const direct=f.read();assert.equal(direct.direct,true);assert.equal(direct.backdrop,false);assert.equal(direct.rootRetarget,null);
 f.setHit(f.dialog);const backdrop=f.read();assert.equal(backdrop.direct,false);assert.equal(backdrop.backdrop,true);assert.equal(backdrop.rootRetarget,null);
});
test('ordinary outside clicks, right buttons and finished sessions retain dismissal behavior',()=>{
 const f=priorityFixture(),other={closest:()=>null};assert.equal(f.event('pointerdown',other).stopped,undefined);assert.equal(f.event('pointerdown',f.button,{button:2}).stopped,undefined);
 f.event('pointerdown');assert.ok(f.event('pointerdown',other).stopped);f.release();assert.equal(f.event('pointerdown',other).stopped,undefined);
});
test('global capture lease ignores stale completion and never steals source focus',()=>{
 const f=priorityFixture();f.remote({id:1,active:true});f.remote({id:2,active:true});f.remote({id:1,active:false});assert.ok(f.scope.active());f.remote({id:2,active:false});assert.equal(f.scope.active(),false);assert.deepEqual(f.focusEvents,[]);f.scope.dispose();assert.equal(f.handlers.size,0);
});
test('the actual address window-blur listener preserves editing and hints only during capture',()=>{
 const source=fs.readFileSync(path.join(__dirname,'mouse/mouse-613-ui.js'),'utf8'),start=source.indexOf('  function endAddressEditing('),end=source.indexOf('  function swapTabs(',start);assert.ok(start>0&&end>start);
 let blur,hidden=0,editing=true,blurred=0;const f=priorityFixture(),input={blur(){blurred++;}},head={querySelector:()=>input,classList:{remove(){editing=false;}}};
 const context={root:{MouseCapturePriority:f.scope},hideHints:()=>{hidden++;},document:{activeElement:input,documentElement:{dataset:{}},querySelectorAll:()=>[head],addEventListener(){}},window:{addEventListener:(type,fn)=>{assert.equal(type,'blur');blur=fn;}}};
 vm.runInNewContext(source.slice(start,end),context);const release=f.scope.begin({restoreFocus:false});blur();assert.equal(hidden,0);assert.equal(blurred,0);assert.equal(editing,true);
 release();blur();assert.equal(hidden,1);assert.equal(blurred,1);assert.equal(editing,false);
});
function hintsFixture(){
 const source=fs.readFileSync(path.join(__dirname,'mouse/browsing.js'),'utf8'),start=source.indexOf(" const pop=make('div','address-suggestions')"),end=source.indexOf(' function bind(input)',start);assert.ok(start>0&&end>start);
 const f=priorityFixture();let queries=0,reply=async()=>[{kind:'history',title:'Original visible suggestion',value:'https://owned.invalid/page'}],restores=0;
 function make(tag,cls,text){return{tag,cls,text,style:{},children:[],attributes:{},open:false,setAttribute(name,value){this.attributes[name]=value;},removeAttribute(name){delete this.attributes[name];},append(...nodes){this.children.push(...nodes);for(const node of nodes)node.parentElement=this;},replaceChildren(...nodes){this.children=nodes;},matches(){return this.open;},showPopover(){this.open=true;},hidePopover(){this.open=false;}};}
 const body=make('body'),input={value:'Original',closest:()=>null,getBoundingClientRect:()=>({x:20,y:30,width:300,height:24,bottom:54}),setAttribute(name,value){this[name]=value;},removeAttribute(name){delete this[name];}},context={make,document:{body,activeElement:input},N:{library:async(action,args)=>{assert.equal(action,'suggest');queries++;return reply(args.query);}},restore:()=>{restores++;},innerWidth:1000,innerHeight:760,clearTimeout,MouseCapturePriority:f.scope};
 vm.createContext(context);vm.runInContext(source.slice(start,end)+';globalThis.hints={suggest,hideHints,pop};',context);
 return{scope:f.scope,hints:context.hints,input,context,setReply:fn=>reply=fn,get queries(){return queries;},get restores(){return restores;}};
}
test('a pending real suggestion completion cannot replace or empty the visible source during capture',async()=>{
 for(const result of [[],[{kind:'history',title:'Later different suggestion',value:'https://owned.invalid/new'}]]){
  const f=hintsFixture();await f.hints.suggest(f.input);const before=f.hints.pop.children.slice(),restores=f.restores;let resolve;f.setReply(()=>new Promise(done=>resolve=done));const pending=f.hints.suggest(f.input);assert.equal(f.queries,2);
  const release=f.scope.begin({restoreFocus:false});resolve(result);await pending;assert.equal(f.hints.pop.open,true);assert.deepEqual(f.hints.pop.children,before);assert.equal(f.restores,restores);assert.equal(f.input['aria-expanded'],'true');
  f.hints.hideHints();assert.equal(f.hints.pop.open,true);await f.hints.suggest(f.input);assert.equal(f.queries,2,'capture does not start a replacement request');
  release();f.setReply(async()=>[]);await f.hints.suggest(f.input);assert.equal(f.queries,3);assert.equal(f.hints.pop.open,false);assert.equal(f.input['aria-expanded'],'false','ordinary no-result dismissal resumes after capture');
 }
});
test('installed hints select a real matching query and refuse stale focus-query rows',()=>{
 const {Library}=require('./mouse-library.cjs'),{hintsFixtureQuery,hintsSourceReady}=require('./mouse-665-capture-preservation-smoke.cjs').fixtures;
 const library=new Library({}),record={id:'owned',url:'https://owned.invalid/native-page',title:'Owned native notebook page',at:1000};library.data={history:[record],bookmarks:[],searches:[]};
 assert.deepEqual(library.suggestions('Mouse screenshot fixture'),[],'the former arbitrary fixture phrase has no native library result');
 const query=hintsFixtureQuery(library.suggestions('')),expected=library.suggestions(query);assert.equal(query,record.title);assert.equal(expected.length,1);
 const ready={query,focused:true,expanded:'true',open:true,visible:true,rows:expected.map((row,index)=>({id:'address-option-'+index,role:'option',title:row.title,value:row.value}))};assert.equal(hintsSourceReady(ready,query,expected),true);
 const changes=[value=>{value.query=record.url;},value=>{value.rows[0].title='Old focus query';},value=>{value.rows[0].value='https://other.invalid/';},value=>{value.rows=[];},value=>{value.rows[0].id='address-option-1';},value=>{value.rows[0].role='listitem';},value=>{value.focused=false;},value=>{value.expanded='false';},value=>{value.open=false;},value=>{value.visible=false;}];
 for(const change of changes){const value=structuredClone(ready);change(value);assert.equal(hintsSourceReady(value,query,expected),false);}
 assert.equal(hintsSourceReady(ready,query,[]),false);assert.throws(()=>hintsFixtureQuery([]),/real owned history/);
});
test('installed hint readiness only reads the actual typed input and existing popup rows',()=>{
 const {readHintsSource,hintsSourceReady}=require('./mouse-665-capture-preservation-smoke.cjs').fixtures;
 const query='Owned history title',expected=[{title:query,value:'https://owned.invalid/'}],input={value:query,getAttribute:name=>{assert.equal(name,'aria-expanded');return 'true';}},row={id:'address-option-0',getAttribute:name=>{assert.equal(name,'role');return 'option';},querySelector:selector=>({textContent:selector==='.suggestion-title'?query:expected[0].value})};
 const panel={children:[row],getBoundingClientRect:()=>({width:500,height:61}),matches:selector=>{assert.equal(selector,':popover-open');return true;}};
 const document={activeElement:input,querySelector:selector=>selector==='#address-suggestions'?panel:input},context={document,getComputedStyle:()=>({display:'block',visibility:'visible'})};
 const ready=JSON.parse(JSON.stringify(vm.runInNewContext('('+readHintsSource.toString()+')('+JSON.stringify('.pane.active input')+')',context)));
 assert.equal(hintsSourceReady(ready,query,expected),true);assert.equal(document.activeElement,input);assert.deepEqual(panel.children,[row]);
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
 const source=fs.readFileSync(path.join(__dirname,'mouse/capture.js'),'utf8'),start=source.indexOf(" async function open(kind='browser',"),end=source.indexOf('\n async function openImage',start),body=source.slice(start,end);assert.ok(start>0&&end>start);
 for(const fail of [false,true]){
  const order=[];let resolve;const context=vm.createContext({N:{capture:()=>{order.push('read');return new Promise(r=>resolve=r);}},priority:{begin:()=>{order.push('begin');return()=>order.push('release');}},compose:async data=>{assert.equal(data,'frozen');order.push('compose');if(fail)throw Error('decode');return data;},show:async()=>order.push('show'),d:{},reset:()=>order.push('reset'),locale:()=> 'ru',c:{focus:()=>order.push('focus')},feedback:()=>order.push('feedback')});
  vm.runInContext('let busy=false,opened=false,full,releasePriority,session=0,homeSource="";const release=()=>{releasePriority?.();releasePriority=null;};'+body+';globalThis.open=open;',context);
  const pending=context.open();await Promise.resolve();assert.deepEqual(order,['begin','read']);resolve('frozen');if(fail){await assert.rejects(pending,/decode/);assert.deepEqual(order,['begin','read','compose','release']);}else{await pending;assert.deepEqual(order,['begin','read','compose','show','reset','focus','feedback']);}
 }
});

test('capture diagnostics retain transient opening errors and trusted input without changing source UI',()=>{
 const {sourceDiagnostics}=require('./mouse-665-capture-preservation-smoke.cjs').fixtures,handlers=new Map();let observer,disconnected=false;
 const box={x:20,y:500,width:900,height:280},make=(id,values={})=>Object.freeze({id,tagName:'DIALOG',open:false,hidden:true,isConnected:true,textContent:'',matches:()=>false,getBoundingClientRect:()=>box,...values});
 const tray=make('desktop-tray'),status={...make('status',{tagName:'DIV'}),textContent:''},focus=make('desktops-button',{tagName:'BUTTON'});
 const document={activeElement:focus,querySelector:selector=>selector==='#status'?status:selector==='#desktop-tray'?tray:null,querySelectorAll:()=>[tray]},scope={document,Date,getComputedStyle:()=>({display:'none',visibility:'visible',opacity:'1'}),MutationObserver:class{constructor(fn){observer=fn;}observe(node){assert.equal(node,status);}disconnect(){disconnected=true;}},MouseTest:{desktopUI:{isOpen:false,isPreparing:false,presentation:'live-overlay',motion:{sample:()=>null,diagnostics:()=>({events:[]})},diagnostics:()=>({presentation:'live-overlay'})}}};
 scope.window={addEventListener:(type,fn,options)=>{assert.equal(options.capture,true);assert.equal(options.passive,true);handlers.set(type,fn);},removeEventListener:(type,fn,capture)=>{assert.equal(capture,true);assert.equal(handlers.get(type),fn);handlers.delete(type);}};
 vm.createContext(scope);vm.runInContext('globalThis.observe='+sourceDiagnostics.toString(),scope);scope.observe({action:'install'});
 status.textContent='fixture opening rejected';observer();status.textContent='';observer();
 const event={type:'click',isTrusted:true,button:0,clientX:470,clientY:780,composedPath:()=>[focus],preventDefault(){throw Error('observer consumed input');},stopImmediatePropagation(){throw Error('observer stopped input');}};
 handlers.get('click')(event);const result=scope.observe({selector:'#desktop-tray'});
 assert.equal(result.panel.open,false);assert.equal(result.panel.hidden,true);assert.equal(result.panel.display,'none');assert.equal(result.nora.motion,null);assert.equal(result.statuses[0].text,'fixture opening rejected');assert.equal(result.inputs[0].trusted,true);assert.equal(result.inputs[0].path[0],'desktops-button');assert.equal(document.activeElement,focus);
 for(let index=0;index<60;index++){status.textContent='error-'+index;observer();handlers.get('click')(event);}
 const bounded=scope.observe({selector:'#desktop-tray'});assert.equal(bounded.statuses.length,48);assert.equal(bounded.inputs.length,48);assert.equal(bounded.statuses[0].text,'error-12');
 scope.observe({action:'dispose'});assert.equal(disconnected,true);assert.equal(handlers.size,0);assert.equal(scope.__mouse65CaptureDiagnostics,undefined);assert.equal(tray.open,false);assert.equal(tray.hidden,true);
});

test('complete-shell capture transport has live Nora overlay and gesture acknowledgements',async()=>{
 const {RoomHost,fixtureSource}=require('../tools/mouse-room-tabs-ui-check.cjs');
 for(const platform of ['darwin','win32']){
  const host=new RoomHost({placed:2,extra:3,platform}),scope={structuredClone,URLSearchParams,location:{search:'?platform='+platform},navigator:{mediaDevices:{}},__mouseRoomHost:(operation,args)=>operation==='desktops'&&args.action==='previews'?{value:host.bank.describe(host.tabs)}:host.invoke(operation,args)};scope.window=scope;
  vm.createContext(scope);vm.runInContext(fixtureSource(),scope);
  assert.equal(await scope.MouseNative.overlay({sequence:1,blocked:false}),true);
  assert.equal(await scope.MouseNative.settingsOverlay({open:true,anchor:{x:470,y:780}}),true);
  assert.equal((await scope.MouseNative.desktopGesture('state')).supported,false);
  assert.equal((await scope.MouseNative.desktopGesture('context',{open:true})).supported,false);
  assert.equal((await scope.MouseNative.desktops('previews',{preferences:{}})).items.length,5);
  assert.equal((await scope.MouseNative.init()).state.desktopId,'desk-3');
 }
});

test('page menu stays underneath the capture editor on footer click and second activation',()=>{
 for(const id of ['mouse-page-menu','mouse-adjacent-link'])for(const route of ['body','documentElement','dialog']){
  const f=priorityFixture(),modal=modalNora({id});f.dialogs.push(modal);
  const source=route==='dialog'?modal:f.doc[route];
  for(let i=1;i<=2;i++){
   const down=f.event('pointerdown',source);
   assert.ok(down.prevented&&down.stopped);assert.ok(f.scope.active());
   assert.ok(f.event('pointerup',source).stopped);assert.ok(f.event('click',source).stopped);
   assert.equal(f.opened,i);f.release();assert.ok(modal.open);
  }
  assert.equal(f.event('pointerdown',source,{clientX:800}).stopped,undefined);
 }
 const f=priorityFixture();f.dialogs.push(modalNora({id:'mouse-page-menu',covered:true}));
 assert.equal(f.event('pointerdown',f.doc.body).stopped,undefined);assert.equal(f.opened,0);
});
