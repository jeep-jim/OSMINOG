'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Room=require('./mouse/room-tabs.js'),L=require('./mouse/layout.js'),createDOM=require('./testfixtures/mouse-account-dom.cjs');
const vm=require('node:vm'),{prepareLiteralRoomLocale}=require('../tools/mouse-room-tabs-ui-check.cjs');

function deferred(){let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};}
function model(){return{ready:true,desktopId:'desk-3',locale:'ru',theme:'dark',tree:L.preset(1),slots:{p1:'placed'},pinnedPanes:{},active:'p1',state:{desktopId:'desk-3',tabs:[{id:'placed',lane:'main',url:'https://placed.test'},{id:'outside',lane:'main',url:'https://outside.test'},{id:'side',lane:'side',url:'https://side.test'}],desktops:{items:[{id:'desk-3',name:'Стол 3'}]}}};}
function fixture({requestThumbnail,platform='darwin'}={}){
 const document=createDOM();document.addEventListener=()=>{};document.defaultView={addEventListener(){}};
 // Only the DOM operations the real drawer adds to the shared controller fixture.
 const prototype=Object.getPrototypeOf(document.body);
 prototype.contains=function(node){for(let current=node;current;current=current.parentElement)if(current===this)return true;return false;};
 prototype.remove=function(){if(this.parentElement){this.parentElement.children=this.parentElement.children.filter(child=>child!==this);this.parentElement=null;}};
 prototype.insertBefore=function(node,anchor){node.remove?.();const at=anchor?this.children.indexOf(anchor):this.children.length;node.parentElement=this;this.children.splice(at<0?this.children.length:at,0,node);};
 prototype.prepend=function(...nodes){for(let index=nodes.length-1;index>=0;index--)this.insertBefore(nodes[index],this.children[0]||null);};
 document.body.innerHTML='<button id="room-tabs-button"><span class="room-tabs-count"></span></button><div id="workspace"></div>';
 Object.defineProperty(prototype,'src',{configurable:true,get(){return this.getAttribute('src')||'';},set(value){this.setAttribute('src',value);}});
 const m=model(),started=deferred(),finish=deferred(),calls=[],errors=[];let clearPreviews;

 const api=Room.create({N:{platform,desktops:requestThumbnail,onPreviewsCleared:fn=>{clearPreviews=fn;}},model:m,L,tabs:()=>m.state.tabs,document,
  favicon:()=>{const image=document.createElement('img');image.className='favicon';return image;},
  openTab:async(id,desk)=>{calls.push({id,desk});started.resolve();await finish.promise;},
  placeTab(){assert.fail('Opening a row must not place it on the table');},closeTab(){assert.fail('Opening a row must not close its live tab');},
  beforeOpen:async()=>{},layout(){},status:message=>errors.push(message)});
 return{api,m,started,finish,calls,errors,clearPreviews:()=>clearPreviews(),document,panel:document.querySelector('#room-tabs-panel'),button:document.querySelector('#room-tabs-button')};
}

for(const platform of ['darwin','win32']) test('ordinary outside-tab preview closes its drawer without changing the saved table'+' · '+platform,async()=>{
 const f=fixture({platform}),before=structuredClone({tree:f.m.tree,slots:f.m.slots});await f.api.open();
 const action=f.panel.querySelector('[data-room-tab-open]').onclick();await f.started.promise;
 assert.equal(f.panel.open,true);f.finish.resolve();await action;
 assert.equal(f.panel.open,false);assert.equal(f.panel.hidden,true);assert.equal(f.button.getAttribute('aria-expanded'),'false');
 assert.deepEqual(f.calls,[{id:'outside',desk:'desk-3'}]);assert.deepEqual({tree:f.m.tree,slots:f.m.slots},before);assert.deepEqual(f.errors,[]);
});
for(const platform of ['darwin','win32']) test('a pending old row preview cannot close a newly reopened drawer in the same room'+' · '+platform,async()=>{
 const f=fixture({platform});await f.api.open();const action=f.panel.querySelector('[data-room-tab-open]').onclick();await f.started.promise;
 f.api.close();await f.api.open();assert.equal(f.panel.open,true);assert.equal(f.panel.hidden,false);
 f.finish.resolve();await action;
 assert.equal(f.panel.open,true);assert.equal(f.panel.hidden,false);assert.equal(f.button.getAttribute('aria-expanded'),'true');assert.deepEqual(f.errors,[]);
});
test('room count uses 99+ at one hundred and partition excludes side tabs and stale foreign-room snapshots',()=>{
 for(const [count,label]of [[0,'0'],[99,'99'],[100,'99+'],[150,'99+']])assert.equal(Room.countLabel(count),label);
 const m=model(),before=structuredClone(m),current=Room.partition(m,L,m.state.tabs);
 assert.deepEqual(current.placed.map(tab=>tab.id),['placed']);assert.deepEqual(current.outside.map(tab=>tab.id),['outside']);assert.deepEqual(m,before);
 m.state.desktopId='desk-2';assert.deepEqual(Room.partition(m,L,m.state.tabs),{placed:[],outside:[]});
});
test('placement fills empty unpinned panes, respects pins and cannot split beyond twelve',()=>{
 const m=model();m.tree=L.preset(2);m.slots={p1:'placed',p2:''};
 assert.deepEqual(Room.placement(m,L),{pane:'p2',split:false});
 m.pinnedPanes={p2:''};assert.deepEqual(Room.placement(m,L),{pane:'p1',split:true});
 m.pinnedPanes={p1:'placed',p2:''};assert.equal(Room.placement(m,L),null);
 m.tree=L.preset(12);m.slots=Object.fromEntries(L.leaves(m.tree).map((pane,index)=>[pane,'tab-'+index]));m.pinnedPanes={};m.state.tabs=Object.values(m.slots).map(id=>({id,lane:'main'}));
 assert.equal(Room.placement(m,L),null);
 const last=L.leaves(m.tree).at(-1);m.slots[last]='';assert.deepEqual(Room.placement(m,L),{pane:last,split:false});
 m.pinnedPanes={[last]:''};assert.equal(Room.placement(m,L),null);
});

async function installedPlacedTabFlow({insertionMode='placed-tab-reorder',platform='win32'}={}){
 // Execute the shipped installed flow across a controlled input boundary. The
 // visible source is selected by the actual production room partition; split
 // and drop use the real layout model. Native OS delivery remains a CI gate.
 const fs=require('node:fs'),module={exports:{}},document=createDOM(),events=new Map(),actions=[];
 document.addEventListener=(type,fn)=>{if(!events.has(type))events.set(type,new Set());events.get(type).add(fn);};
 document.removeEventListener=(type,fn)=>events.get(type)?.delete(fn);
 const records=[{id:'a',index:0},{id:'b',index:1}],third={id:'c',index:4},all=[...records,third];
 const m={...model(),tree:L.preset(2),slots:{p1:'a',p2:'b'},active:'p1',classicTabId:'',swapDrag:false,drag:false,switching:false};
 m.state.tabs=all.map(record=>({...record,lane:'main'}));let down=false,sourceId=null,sourceNode=null;
 document.body.classList={contains:()=>m.swapDrag};
 document.body.innerHTML='<div id="tabstrip"></div><div id="mouse-drag-label"></div><div id="mouse-insert-indicator" data-axis="x"><span class="insert-badge"><svg></svg>Insert</span></div><div class="mouse-drop-insert" data-pane="p2" data-insert-edge="left"></div><div class="mouse-drop-neighbor" data-pane="p1"></div>';
 const render=()=>{document.querySelector('#tabstrip').innerHTML=Room.partition(m,L,m.state.tabs).placed.map(row=>'<div class="tab-item" data-tab="'+row.id+'"><button class="tab-title">'+row.id+'</button></div>').join('');};render();
 const context=vm.createContext({document,MouseTest:{model:m},getComputedStyle:()=>({visibility:'visible'}),Date});
 const js=async script=>structuredClone(vm.runInContext(script,context));
 const grid=async()=>({...structuredClone(m),panes:L.pixelLayout(m.tree,1200,700).panes.map(pane=>({id:pane.id,bounds:pane,home:{visible:!m.slots[pane.id],search:true,favorites:true,tabs:all.map(row=>({id:row.id,visible:true}))}}))});
 const input=(selector,action='click')=>({selector,action,events:[{type:action==='click'?'click':'pointerdown',trusted:true,matches:true}]});
 const click=async selector=>{
  actions.push(selector);let match;
  if((match=/^\.pane\[data-pane="(p[12])"\] \.pane-address input$/.exec(selector)))m.active=match[1];
  else if(selector==='#footer-left [data-action="split-x"]'){const next=L.split(m.tree,m.active,'x');m.tree=next.tree;m.slots[next.id]='';m.active=next.id;}
  else if((match=/^\.pane\[data-pane="(p\d+)"\] \[data-home-tab="c"\]$/.exec(selector))){assert.equal(m.slots[match[1]],'');m.slots[match[1]]=third.id;}
  else assert.fail('Unexpected action before the held insertion: '+selector);
  render();return input(selector);
 };
 const emit=type=>{for(const listener of events.get(type)||[])listener({type,isTrusted:true,target:sourceNode,clientX:500,clientY:20});};
 const nativeInput={async testMouse(x,y,phase){
  actions.push({phase,x,y});
  if(phase===0){down=true;emit('pointerdown');}
  else if(phase===1){assert.equal(down,true);m.swapDrag=true;emit('pointermove');}
  else{assert.equal(phase,2);assert.equal(down,true);emit('pointerup');Object.assign(m,L.place(m,sourceId,'p2','left'));m.swapDrag=false;down=false;render();}
  return true;
 }};
 const native={primaryDown:()=>down},stop=new Error('Insertion segment completed');
 new Function('require','module','process','setTimeout',fs.readFileSync(require.resolve('./mouse-641-layout-flow.cjs'),'utf8'))(
  name=>name==='./mouse-platform.node'?native:name==='./mouse/layout.js'?L:require(name),module,{platform,pid:864},fn=>{queueMicrotask(fn);});
 const identity=async record=>({id:record.id,index:record.index,webContentsId:100+record.index,url:'http://owned/page/'+record.index,navigationEpoch:1,identity:'live-'+record.id,timeOrigin:1000+record.index,field:'saved-'+record.id,scrollX:0,scrollY:20,cookie:'cookie-'+record.id,desk:m.desktopId});
 const fixture={open:async()=>third,identity,assertIdentity:(before,after)=>assert.deepEqual(after,before),frame:async()=>{},async setLayout(value){actions.push('setLayout');m.tree=L.preset(value.length);m.slots=Object.fromEntries(value.map((record,index)=>['p'+(index+1),record.id]));render();}};
 const part={origin:'http://owned',inputs:[]},until=async(check,label)=>assert.equal(await check(),true,label);
 const args={ctx:{app:{getVersion:()=> '6.0.64',focus(){}},win:{focus(){},webContents:{focus(){}},getContentBounds:()=>({x:0,y:0})},browser:{}},fixture,records,part,grid,click,nativeInput,source:'User32',until,js,
  inputProbe:require('./mouse-664-windows-retained-641-workspace-smoke.cjs').fixtures.inputProbe,
  async hit(selector){sourceNode=document.querySelector(selector);assert.ok(sourceNode,'The shipped room strip has no placed drag source: '+selector);sourceId=sourceNode.parentElement.dataset.tab;actions.push({hit:selector,placed:Room.partition(m,L,m.state.tabs).placed.map(row=>row.id)});return{x:500,y:20};},
  capture:async name=>{if(name==='insert-gap-held')assert.equal(down,true);return name;},stage:name=>{if(name==='blank-drag-setup')throw stop;},insertionMode};
 let error;try{await module.exports(args);}catch(cause){error=cause;}
 return{actions,part,error,stop,model:m};
}
test('the Windows64 installed drag retains the native chooser placement so its source remains in the real room strip',async()=>{
 const f=await installedPlacedTabFlow();assert.equal(f.error,f.stop);
 const {empty,chooser,insertion}=f.part.layout;
 assert.deepEqual(f.actions.filter(row=>typeof row==='string'),['.pane[data-pane="p2"] .pane-address input','#footer-left [data-action="split-x"]','.pane[data-pane="p3"] [data-home-tab="c"]']);
 const order=value=>L.leaves(value.tree).map(id=>value.slots[id]||'');
 assert.deepEqual(order(empty.before),['a','b']);assert.deepEqual(order(empty.after),['a','b','']);assert.deepEqual(order(chooser.after),['a','b','c']);
 assert.deepEqual(f.actions.find(row=>row.hit)?.placed,['a','b','c']);assert.deepEqual(insertion.before,chooser.after);
 assert.equal(insertion.mode,'placed-tab-reorder');assert.deepEqual(insertion.beforeOrder,['a','b','c']);assert.deepEqual(insertion.afterOrder,['a','c','b']);
 assert.deepEqual(insertion.identitiesBefore.map(row=>row.id),['a','b','c']);assert.deepEqual(insertion.identitiesAfter,insertion.identitiesBefore);
 assert.equal(insertion.input.released,true);assert.equal(insertion.whileHeld.active,true);assert.ok(insertion.input.events.some(row=>row.type==='pointerdown'&&row.trusted&&row.matches));
 const caller=require('node:fs').readFileSync(require.resolve('./mouse-664-windows-retained-641-workspace-smoke.cjs'),'utf8');assert.match(caller,/insertionMode:'placed-tab-reorder'/);
});
test('the legacy fixture reset reproduces the missing drag source under the current placed-only room strip',async()=>{
 const f=await installedPlacedTabFlow({insertionMode:'unplaced-tab'});
 assert.match(f.error?.message||'',/no placed drag source/);assert.equal(f.part.layout.insertion,undefined);
 assert.equal(f.actions.includes('setLayout'),true);assert.equal(f.actions.some(row=>row.phase===0),false,'Missing targets never receive native down');
 assert.deepEqual(Room.partition(f.model,L,f.model.state.tabs).outside.map(row=>row.id),['c']);
});

const microtasks=()=>new Promise(resolve=>setImmediate(resolve));
const cachedFrame=url=>({url,capturedAt:123,src:'data:image/jpeg;base64,YQ=='});
for(const platform of ['darwin','win32']) test('late cached frames cannot repopulate a closed, navigated or privacy-cleared room drawer'+' · '+platform,async()=>{
 const requests=[],f=fixture({platform,requestThumbnail:async(action,args)=>{assert.equal(action,'room-thumbnail');const pending=deferred();requests.push({args,...pending});return pending.promise;}});
 await f.api.open();await microtasks();assert.equal(requests.length,1);
 const oldImage=f.panel.querySelector('.room-tab-image');f.api.close();await f.api.open();await microtasks();
 assert.equal(requests.length,2);const currentImage=f.panel.querySelector('.room-tab-image');
 requests[0].resolve(cachedFrame('https://outside.test'));await microtasks();
 assert.equal(oldImage.src,'');assert.equal(currentImage.src,'');
 requests[1].resolve(cachedFrame('https://outside.test'));await microtasks();
 assert.equal(currentImage.src,cachedFrame('').src);assert.equal(currentImage.hidden,false);
 f.m.state.tabs.find(tab=>tab.id==='outside').url='https://changed.test';f.api.sync();await microtasks();
 assert.equal(currentImage.src,'');assert.equal(requests.length,3);
 requests[2].resolve(cachedFrame('https://outside.test'));await microtasks();assert.equal(currentImage.src,'');
 f.api.setView('list');f.api.setView('grid');await microtasks();assert.equal(requests.length,4);
 f.clearPreviews();assert.equal(f.panel.open,false);requests[3].resolve(cachedFrame('https://changed.test'));await microtasks();
 assert.equal(currentImage.src,'');assert.equal(f.panel.querySelectorAll('.room-tab-image').length,0);assert.deepEqual(f.errors,[]);
});
for(const platform of ['darwin','win32']) test('list view reads no frames and tile requests remain bounded without changing room membership or placement'+' · '+platform,async()=>{
 const requests=[],f=fixture({platform,requestThumbnail:async(action,args)=>{const pending=deferred();requests.push({action,args,...pending});return pending.promise;}});
 for(let i=0;i<20;i++)f.m.state.tabs.push({id:'extra-'+i,lane:'main',url:'https://extra-'+i+'.test'});
 const before=structuredClone(f.m);f.api.setView('list');await f.api.open();await microtasks();
 assert.equal(requests.length,0);assert.equal(f.panel.querySelectorAll('.room-tab-row').length,21);
 assert.equal(f.panel.querySelector('#room-tabs-inside-label').textContent,'В комнате');
 assert.equal(f.panel.querySelector('#room-tabs-outside-label').textContent,'За комнатой');
 assert.equal(f.panel.querySelector('[data-room-tab-place]').textContent,'В комнату');
 f.api.setView('grid');await microtasks();assert.equal(requests.length,2);
 f.api.setView('list');requests[0].resolve(cachedFrame('https://outside.test'));requests[1].resolve(cachedFrame('https://extra-0.test'));await microtasks();
 assert.equal(requests.length,2);assert.equal(f.panel.querySelectorAll('.room-tab-image').every(image=>image.src===''),true);
 assert.deepEqual(f.m,before);f.api.close();assert.deepEqual(f.errors,[]);
});

function literalLocalePage({host,localeError,waitError}={}){
 const calls=[],model={locale:'ru',state:{tabs:[]}},integration={roomHost(operation,args){calls.push({operation,args:structuredClone(args)});return host();}};
 const context=vm.createContext({integration,MouseTest:{model,setLocale(locale){calls.push({locale});if(localeError)throw localeError;model.locale=locale;}}});
 const run=fn=>vm.runInContext('('+fn.toString()+')()',context);
 const page={
  async evaluate(fn){const value=run(fn);assert.ok(!value||typeof value.then!=='function','The driver must observe plain values rather than return an async task to CDP');return structuredClone(value);},
  async waitForFunction(fn,...options){
   assert.deepEqual(options,[],'The driver retains the page default timeout without overrides');if(waitError)throw waitError;
   for(let turn=0;turn<100;turn++){if(run(fn))return;await microtasks();}
   throw Error('Test fixture predicate did not settle');
  }
 };
 return{page,calls,model,integration};
}
test('locale fixture driver retains its pending host task and waits for the exact tab before changing locale once',async()=>{
 const gate=deferred(),f=literalLocalePage({host:()=>gate.promise}),action=prepareLiteralRoomLocale(f.page);
 await microtasks();assert.equal(f.integration.literalLocaleFixture.status,'pending');assert.equal(typeof f.integration.literalLocaleFixture.promise.then,'function');
 assert.deepEqual(f.calls,[{operation:'fixture-add',args:{id:'room-a-literal',title:'Настройки'}}]);assert.equal(f.model.locale,'ru');
 gate.resolve({id:'room-a-literal'});await microtasks();assert.equal(f.integration.literalLocaleFixture.status,'fulfilled');assert.equal(f.model.locale,'ru');
 f.model.state.tabs.push({id:'room-a-literal',title:'Wrong title'});await microtasks();assert.equal(f.model.locale,'ru');
 f.model.state.tabs[0].title='Настройки';await action;
 assert.deepEqual(f.calls,[{operation:'fixture-add',args:{id:'room-a-literal',title:'Настройки'}},{locale:'en'}]);
 assert.equal(f.model.locale,'en');assert.equal(f.integration.literalLocaleFixture,undefined);
});
test('locale fixture driver propagates a delayed host rejection without retrying or changing locale',async()=>{
 let reject;const pending=new Promise((resolve,no)=>{reject=no;}),failure=new Error('Owned host rejected fixture'),f=literalLocalePage({host:()=>pending});
 const action=prepareLiteralRoomLocale(f.page),rejected=assert.rejects(action,{name:failure.name,message:failure.message,stack:failure.stack});
 await microtasks();reject(failure);await rejected;
 assert.equal(f.calls.length,1);assert.equal(f.model.locale,'ru');assert.equal(f.integration.literalLocaleFixture.status,'rejected');
 assert.equal(f.integration.literalLocaleFixture.error.message,failure.message);
});
test('locale fixture driver propagates synchronous host and locale errors without retrying',async()=>{
 const hostError=new Error('Owned host threw'),host=literalLocalePage({host:()=>{throw hostError;}});
 await assert.rejects(prepareLiteralRoomLocale(host.page),{message:hostError.message,stack:hostError.stack});assert.equal(host.calls.length,1);assert.equal(host.model.locale,'ru');
 const localeError=new Error('Owned locale threw'),locale=literalLocalePage({host:()=>({id:'room-a-literal'}),localeError});
 locale.model.state.tabs.push({id:'room-a-literal',title:'Настройки'});
 await assert.rejects(prepareLiteralRoomLocale(locale.page),error=>error===localeError);
 assert.deepEqual(locale.calls,[{operation:'fixture-add',args:{id:'room-a-literal',title:'Настройки'}},{locale:'en'}]);assert.equal(locale.model.locale,'ru');
});
test('locale fixture driver cannot treat a pending task timeout or wrong host acknowledgement as success',async()=>{
 const waitError=new Error('page.waitForFunction: Timeout 20000ms exceeded.'),pending=literalLocalePage({host:()=>new Promise(()=>{}),waitError});
 await assert.rejects(prepareLiteralRoomLocale(pending.page),error=>error===waitError);assert.equal(pending.calls.length,1);assert.equal(pending.model.locale,'ru');assert.equal(pending.integration.literalLocaleFixture.status,'pending');
 const wrong=literalLocalePage({host:()=>({id:'another-tab'})});
 await assert.rejects(prepareLiteralRoomLocale(wrong.page),{name:'AssertionError'});assert.equal(wrong.calls.length,1);assert.equal(wrong.model.locale,'ru');
});
