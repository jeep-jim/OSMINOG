'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Room=require('./mouse/room-tabs.js'),L=require('./mouse/layout.js'),createDOM=require('./testfixtures/mouse-account-dom.cjs');

function deferred(){let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};}
function model(){return{ready:true,desktopId:'desk-3',locale:'ru',theme:'dark',tree:L.preset(1),slots:{p1:'placed'},pinnedPanes:{},active:'p1',state:{desktopId:'desk-3',tabs:[{id:'placed',lane:'main',url:'https://placed.test'},{id:'outside',lane:'main',url:'https://outside.test'},{id:'side',lane:'side',url:'https://side.test'}],desktops:{items:[{id:'desk-3',name:'Стол 3'}]}}};}
function fixture(){
 const document=createDOM();document.addEventListener=()=>{};document.defaultView={addEventListener(){}};
 // Only the DOM operations the real drawer adds to the shared controller fixture.
 const prototype=Object.getPrototypeOf(document.body);
 prototype.contains=function(node){for(let current=node;current;current=current.parentElement)if(current===this)return true;return false;};
 prototype.remove=function(){if(this.parentElement){this.parentElement.children=this.parentElement.children.filter(child=>child!==this);this.parentElement=null;}};
 prototype.insertBefore=function(node,anchor){node.remove?.();const at=anchor?this.children.indexOf(anchor):this.children.length;node.parentElement=this;this.children.splice(at<0?this.children.length:at,0,node);};
 prototype.prepend=function(...nodes){for(let index=nodes.length-1;index>=0;index--)this.insertBefore(nodes[index],this.children[0]||null);};
 document.body.innerHTML='<button id="room-tabs-button"><span class="room-tabs-count"></span></button><div id="workspace"></div>';
 const m=model(),started=deferred(),finish=deferred(),calls=[],errors=[];
 const api=Room.create({N:{platform:'darwin'},model:m,L,tabs:()=>m.state.tabs,document,
  favicon:()=>{const image=document.createElement('img');image.className='favicon';return image;},
  openTab:async(id,desk)=>{calls.push({id,desk});started.resolve();await finish.promise;},
  placeTab(){assert.fail('Opening a row must not place it on the table');},closeTab(){assert.fail('Opening a row must not close its live tab');},
  beforeOpen:async()=>{},layout(){},status:message=>errors.push(message)});
 return{api,m,started,finish,calls,errors,panel:document.querySelector('#room-tabs-panel'),button:document.querySelector('#room-tabs-button')};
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
