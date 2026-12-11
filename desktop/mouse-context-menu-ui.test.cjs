'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const L=require('./mouse/layout.js'),{target,createMouseContextMenu}=require('./mouse/context-menu.js');
function fixture(){
 const m={ready:true,switching:false,desktopId:'desk',tree:L.preset(2),slots:{p1:'first',p2:'second'},active:'p1',state:{tabs:[{id:'first'},{id:'second'},{id:'hidden'},{id:'side',lane:'side'}]}},events=[],listeners=new Map();let receiver;
 const ui=createMouseContextMenu({N:{onContextAction:fn=>{receiver=fn;return()=>{receiver=null;};},contextMenu:async value=>events.push(['menu',value])},model:m,L,document:{addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name)},flush:async()=>events.push(['flush']),activate:async({desk,id})=>{events.push(['activate',desk,id]);m.active=L.leaves(m.tree).find(pane=>m.slots[pane]===id)||m.active;},setActive:pane=>{m.active=pane;events.push(['active',pane]);},changeLayout:async(count,options)=>events.push(['layout',count,options]),split:async axis=>events.push(['split',axis,m.active]),restoreFocused:async()=>events.push(['restore']),status:message=>events.push(['error',message])});
 return{m,ui,events,listeners,receive:value=>receiver?.(value)};
}
test('context splits the clicked pane even when another pane is active',async()=>{const f=fixture();assert.equal(await f.ui.apply({desk:'desk',id:'second',pane:'p2',action:'split-y'}),true);assert.deepEqual(f.events,[['restore'],['activate','desk','second'],['split','y','p2']]);});
test('context grid preserves the clicked tab and supports two stacked windows',async()=>{const f=fixture();await f.ui.apply({desk:'desk',id:'second',action:'layout',count:2,axis:'y'});assert.deepEqual(f.events.at(-1),['layout',2,{axis:'y',firstTab:'second'}]);});
test('closed, side and invalid targets cannot redirect layout commands to another pane',async()=>{const f=fixture();for(const value of [{id:'closed',action:'split-x'},{id:'side',action:'split-x'},{pane:'p999',action:'split-x'},{id:'first',action:'quit'},{id:'first',action:'layout',count:100},{id:'first',action:'layout',count:2,axis:'z'}])assert.equal(await f.ui.apply({desk:'desk',...value}),false);assert.deepEqual(f.events,[]);f.m.switching=true;assert.equal(target(f.m,L,{desk:'desk',id:'first',action:'split-x'}),null);});
test('empty panes can split while a disposed listener cannot change a layout',async()=>{const f=fixture();delete f.m.slots.p2;assert.equal(await f.ui.apply({desk:'desk',id:'',pane:'p2',action:'split-x'}),true);assert.deepEqual(f.events.at(-1),['split','x','p2']);f.ui.dispose();assert.equal(f.listeners.size,0);assert.equal(await f.ui.apply({desk:'desk',id:'first',action:'split-x'}),false);});
test('shell context flushes the real layout before opening its native menu',async()=>{const f=fixture(),pane={dataset:{pane:'p2'}},node={closest:selector=>selector==='.pane'?pane:null};let prevented=false;f.listeners.get('contextmenu')({target:node,clientX:25.4,clientY:90.7,preventDefault(){prevented=true;}});await new Promise(resolve=>setImmediate(resolve));assert.equal(prevented,true);assert.deepEqual(f.events,[['flush'],['menu',{id:'second',pane:'p2',x:25,y:91}]]);});
test('footer layout preserves the current pane order instead of moving its active tab first',async()=>{const f=fixture();await f.ui.apply({desk:'desk',pane:'p2',action:'layout',count:4,preserveOrder:true});assert.deepEqual(f.events.at(-1),['layout',4,{axis:undefined}]);});
test('queued native actions reject missing or changed desk and changed pane binding',async()=>{
 const f=fixture();for(const desk of [undefined,42,'old-desk'])assert.equal(await f.ui.apply({desk,id:'',pane:'p1',action:'layout',count:4,preserveOrder:true}),false);
 assert.equal(await f.ui.apply({desk:'desk',id:'first',pane:'p2',action:'pin'}),false);assert.equal(await f.ui.apply({desk:'desk',id:'',pane:'p1',action:'pin'}),false);assert.equal(await f.ui.apply({desk:'desk',id:'',pane:'p1',action:'split-x'}),false);assert.deepEqual(f.events,[]);
});
test('empty-pane action is revalidated after restoring fullscreen before it can split new content',async()=>{
 const f=fixture();f.m.slots.p2='';let release;const held=new Promise(resolve=>{release=resolve;}),events=[];
 const ui=createMouseContextMenu({N:{onContextAction:()=>()=>{}},model:f.m,L,document:{addEventListener(){},removeEventListener(){}},restoreFocused:()=>held,activate:()=>events.push('activate'),setActive:()=>events.push('active'),split:()=>events.push('split'),status:()=>{}});
 const applying=ui.apply({desk:'desk',id:'',pane:'p2',action:'split-x'});f.m.slots.p2='second';release();assert.equal(await applying,false);assert.deepEqual(events,[]);ui.dispose();
});

test('link placement chooses all four sides and previews exactly the half that Layout.place creates',()=>{
 const {adjacentHit}=require('./mouse/context-menu.js');
 const rect={left:0,top:0,width:705,height:309},model={tree:L.preset(1),slots:{p1:'first'}};
 for(const [x,y,edge]of [[50,150,'left'],[650,150,'right'],[350,20,'top'],[350,280,'bottom']]){
  for(const gap of [1,6]){
   const hit=adjacentHit(rect,x,y,gap);assert.equal(hit.edge,edge);
   const next=L.place(model,'new','p1',hit.edge);
   const pane=L.pixelLayout(next.tree,rect.width,rect.height,gap).panes.find(item=>item.id===next.active);
   assert.deepEqual(hit.box,{left:pane.x,top:pane.y,width:pane.width,height:pane.height});
   assert.equal(next.slots.p1,'first');assert.equal(next.slots[next.active],'new');
  }
 }
 assert.equal(adjacentHit(rect,-1,10,6),null);
});
function linkPicker(){
 const {EventEmitter}=require('node:events');
 const node=()=>{const e=new EventEmitter();Object.assign(e,{addEventListener:e.on,removeEventListener:e.off,style:{},dataset:{},setAttribute(){},append(...values){this.children=values;},close(){this.open=false;this.emit('close');},remove(){this.detached=true;}});return e;};
 const doc=node(),opened=[],m=fixture().m,item={action:'open-adjacent',id:'first',pane:'p1',desk:'desk',url:'https://example.test/'};
 m.appearance={};m.classicTabId='';m.locale='ru';
 doc.defaultView=node();doc.body=node();doc.createElement=node;
 doc.querySelectorAll=()=>['p1','p2'].map((pane,i)=>({dataset:{pane},getBoundingClientRect:()=>({left:410*i,top:10,width:400,height:300})}));
 const ui=createMouseContextMenu({N:{onContextAction:()=>()=>{}},model:m,L,document:doc,
  show:async(d,options)=>{d.open=options.isCurrent();return d.open;},openAdjacent:(url,placement)=>{opened.push([url,placement?.pane,placement?.edge]);return true;},
  returnToGrid:async()=>{m.classicTabId='';},showClassic:async id=>{m.classicTabId=id;}});
 return{m,doc,ui,item,opened,dialog:()=>doc.body.children[0]};
}
test('hover and Escape never open a link, click inserts at the indicated free pane, stale rooms cancel',async t=>{
 const prior=global.MouseAppearance;global.MouseAppearance=require('./mouse/appearance.js');
 t.after(()=>{if(prior)global.MouseAppearance=prior;else delete global.MouseAppearance;});
 for(const action of ['escape','click','stale','dispose']){
  const f=linkPicker();f.m.pinnedPanes={p1:'first'};if(action==='escape')f.m.classicTabId='first';
  const pending=f.ui.apply(f.item);await new Promise(setImmediate);const d=f.dialog(),preview=d.children[0];
  d.emit('click',{clientX:30,clientY:110,button:0});assert.equal(preview.hidden,true);
  const event={clientX:792,clientY:110,button:0};d.emit('pointermove',event);
  assert.equal(preview.hidden,false);assert.equal(preview.dataset.edge,'right');assert.deepEqual(f.opened,[]);
  if(action==='escape')f.doc.emit('keydown',{key:'Escape',preventDefault(){},stopImmediatePropagation(){}});
  else if(action==='dispose')f.ui.dispose();
  else{if(action==='stale')f.m.desktopId='another';d.emit('click',event);d.emit('click',event);}
  assert.equal(await pending,action==='click');
  assert.deepEqual(f.opened,action==='click'?[[f.item.url,'p2','right']]:[]);
  assert.equal(d.detached,true);assert.equal(f.doc.listenerCount('keydown'),0);
  if(action==='escape')assert.equal(f.m.classicTabId,'first');
 }
});
test('twelve panes use the new-tab path without changing slots, private URLs are refused',async()=>{
 const f=linkPicker();f.m.tree=L.preset(12);const before=structuredClone(f.m);
 for(const url of ['mouse://start','https://owner@host.test/','data:text/html,a'])assert.equal(await f.ui.apply({...f.item,url}),false);
 assert.equal(await f.ui.apply(f.item),true);assert.deepEqual(f.opened,[[f.item.url,undefined,undefined]]);assert.deepEqual(f.m,before);assert.equal(f.doc.body.children,undefined);
});
