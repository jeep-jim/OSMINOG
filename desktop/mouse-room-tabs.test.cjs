'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Room=require('./mouse/room-tabs.js'),L=require('./mouse/layout.js'),createDOM=require('./testfixtures/mouse-account-dom.cjs');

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
