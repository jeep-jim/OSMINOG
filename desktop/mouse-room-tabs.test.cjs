'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Room=require('./mouse/room-tabs.js'),L=require('./mouse/layout.js'),createDOM=require('./testfixtures/mouse-account-dom.cjs');
const vm=require('node:vm'),{prepareLiteralRoomLocale}=require('../tools/mouse-room-tabs-ui-check.cjs');

function drawerSurfaceFixture({color='rgb(25, 33, 46)',opacity='1',backdrop='none',prefixed=false,prefixedValue=prefixed?'none':''}={}){
 const fs=require('node:fs'),path=require('node:path'),source=fs.readFileSync(path.join(__dirname,'mouse-665-fullscreen-smoke.cjs'),'utf8');
 const begin=source.indexOf('function drawerReadback(){'),end=source.indexOf('\n\nmodule.exports=async function fullscreenSmoke',begin);assert.ok(begin>=0&&end>begin);
 const rect=(x,y,width,height)=>({x,y,width,height,right:x+width,bottom:y+height});
 const cards=Array.from({length:12},(_,i)=>({dataset:{tab:String(i)},getBoundingClientRect:()=>rect(0,i*90,300,88),querySelector(selector){return{getBoundingClientRect:()=>selector==='.room-tab-close'?rect(266,i*90+20,32,40):rect(230,i*90+20,68,40)};}}));
 const panel={open:true,tagName:'DIALOG'},list={scrollHeight:1080,clientHeight:400,scrollWidth:300,clientWidth:300,scrollTop:0,getBoundingClientRect:()=>rect(0,0,300,400),querySelectorAll(selector){assert.equal(selector,'.room-tab-row');return cards;}},reads=[];
 const document={querySelector(selector){assert.ok(['#room-tabs-panel','.room-tabs-list'].includes(selector));return selector==='#room-tabs-panel'?panel:list;}};
 const getComputedStyle=node=>{reads.push(node===panel?'panel':'list');assert.ok(node===panel||node===list);return node===list?{overflowY:'auto'}:{backgroundColor:color,backgroundImage:'none',opacity,backdropFilter:backdrop,getPropertyValue(name){assert.equal(name,'-webkit-backdrop-filter');return prefixedValue;}};};
 const CSS={supports(name,value){assert.equal(name,'-webkit-backdrop-filter');assert.equal(value,'none');return prefixed;}};
 const api=vm.runInNewContext(source.slice(begin,end)+'\n({drawerReadback,assertDrawer})',{document,getComputedStyle,CSS,assert});
 return{api,reads};
}

test('installed drawer readback records actual computed paint and unsupported prefixed properties without normalizing them',()=>{
 for(const color of ['rgb(255, 255, 255)','rgb(25, 33, 46)','rgb(34, 42, 61)'])for(const prefixed of [false,true]){
  const f=drawerSurfaceFixture({color,prefixed}),row=f.api.drawerReadback();f.api.assertDrawer(row);
  assert.equal(row.surface.backgroundColor,color);assert.equal(row.surface.webkitBackdropFilterSupported,prefixed);assert.equal(row.surface.webkitBackdropFilter,prefixed?'none':'');assert.deepEqual(f.reads,['panel','list']);
 }
 const entering=drawerSurfaceFixture({opacity:'0.25'}),row=entering.api.drawerReadback();entering.api.assertDrawer(row);assert.equal(row.surface.opacity,'0.25','Passive paint proof preserves the existing opening animation');
});

test('installed drawer guard refuses the original generic dialog blur and altered opaque surface evidence',()=>{
 for(const options of [{backdrop:'blur(22px) saturate(1.15)'},{prefixed:true,prefixedValue:'blur(22px)'},{prefixed:false,prefixedValue:'none'},{prefixed:0},{color:'rgba(25, 33, 46, 0.9)'},{color:'rgb(256, 33, 46)'},{opacity:1},{opacity:''}]){
  const f=drawerSurfaceFixture(options);assert.throws(()=>f.api.assertDrawer(f.api.drawerReadback()));
 }
 const f=drawerSurfaceFixture(),row=f.api.drawerReadback();delete row.surface;assert.throws(()=>f.api.assertDrawer(row));
});

test('room drawer keeps an opaque root panel palette for light dark and glass temperature extremes',()=>{
 const A=require('./mouse/appearance.js');
 for(const theme of ['light','dark'])for(const glass of [false,true])for(const n of [-100,0,100]){
  const value=A.normalize({glass:{top:glass,bottom:glass},themeTones:{light:{whiteTemperature:n},dark:{blackTemperature:n,blackTone:n===-100?0:n===100?100:55},glass:{whiteTemperature:n,blackTemperature:n,blackTone:55}}});
  const palette=A.themePalette(value,theme),panel=palette?.panel||(theme==='light'?'#FFFFFF':'#19212E');assert.match(panel,/^#[0-9A-F]{6}$/);
 }
});

function deferred(){let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};}
function model(){return{ready:true,desktopId:'desk-3',locale:'ru',theme:'dark',tree:L.preset(1),slots:{p1:'placed'},pinnedPanes:{},active:'p1',state:{desktopId:'desk-3',tabs:[{id:'placed',lane:'main',url:'https://placed.test'},{id:'outside',lane:'main',url:'https://outside.test'},{id:'side',lane:'side',url:'https://side.test'}],desktops:{items:[{id:'desk-3',name:'Стол 3'}]}}};}
function fixture({requestThumbnail}={}){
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

 const api=Room.create({N:{platform:'darwin',desktops:requestThumbnail,onPreviewsCleared:fn=>{clearPreviews=fn;}},model:m,L,tabs:()=>m.state.tabs,document,
  favicon:()=>{const image=document.createElement('img');image.className='favicon';return image;},
  openTab:async(id,desk)=>{calls.push({id,desk});started.resolve();await finish.promise;},
  placeTab(){assert.fail('Opening a row must not place it on the table');},closeTab(){assert.fail('Opening a row must not close its live tab');},
  beforeOpen:async()=>{},layout(){},status:message=>errors.push(message)});
 return{api,m,started,finish,calls,errors,clearPreviews:()=>clearPreviews(),document,panel:document.querySelector('#room-tabs-panel'),button:document.querySelector('#room-tabs-button')};
}

test('ordinary outside-tab preview closes its drawer without changing the saved table',async()=>{
 const f=fixture(),before=structuredClone({tree:f.m.tree,slots:f.m.slots});await f.api.open();
 const action=f.panel.querySelector('[data-room-tab-open]').onclick();await f.started.promise;
 assert.equal(f.panel.open,true);f.finish.resolve();await action;
 assert.equal(f.panel.open,false);assert.equal(f.panel.hidden,true);assert.equal(f.button.getAttribute('aria-expanded'),'false');
 assert.deepEqual(f.calls,[{id:'outside',desk:'desk-3'}]);assert.deepEqual({tree:f.m.tree,slots:f.m.slots},before);assert.deepEqual(f.errors,[]);
});
test('a pending old row preview cannot close a newly reopened drawer in the same room',async()=>{
 const f=fixture();await f.api.open();const action=f.panel.querySelector('[data-room-tab-open]').onclick();await f.started.promise;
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

const microtasks=()=>new Promise(resolve=>setImmediate(resolve));
const cachedFrame=url=>({url,capturedAt:123,src:'data:image/jpeg;base64,YQ=='});
test('late cached frames cannot repopulate a closed, navigated or privacy-cleared room drawer',async()=>{
 const requests=[],f=fixture({requestThumbnail:async(action,args)=>{assert.equal(action,'room-thumbnail');const pending=deferred();requests.push({args,...pending});return pending.promise;}});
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
test('list view reads no frames and tile requests remain bounded without changing room membership or placement',async()=>{
 const requests=[],f=fixture({requestThumbnail:async(action,args)=>{const pending=deferred();requests.push({action,args,...pending});return pending.promise;}});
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
