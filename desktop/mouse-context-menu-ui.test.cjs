'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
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

function footerMenuFixture(platform,{flush=async()=>{},rect={left:133.375,top:835,width:54,height:22}}={}){
 const source=fs.readFileSync(path.join(__dirname,'mouse/browser.js'),'utf8'),start=source.indexOf(' function syncLayoutControl('),end=source.indexOf('\n function setLocale(',start);assert.ok(start>=0&&end>start);
 const attrs=new Map([['aria-expanded','false']]),calls=[],titles=[],boundsReads=[],icon={replaceChildren(){}},label={dataset:{}},heading={};
 const button={dataset:{},getAttribute:name=>attrs.get(name)??null,setAttribute:(name,value)=>attrs.set(name,String(value)),getBoundingClientRect:()=>{boundsReads.push({...rect});return{...rect};}};
 Object.defineProperty(button,'title',{get:()=>attrs.get('title')||'',set:value=>{titles.push(String(value));attrs.set('title',String(value));}});
 let resolve,reject;const pending=new Promise((yes,no)=>{resolve=yes;reject=no;});
 const m={locale:'ru',tree:L.preset(2),switching:false},N={platform,contextMenu:value=>{calls.push({request:structuredClone(value),title:button.title,label:button.getAttribute('aria-label'),expanded:button.getAttribute('aria-expanded')});return pending;}};
 const elements={'#layout-menu-button':button,'#layout-current-icon':icon,'#layout-current-label':label,'#layout-control-title':heading};
 const context={L,m,N,$:selector=>elements[selector],document:{createElementNS:()=>({setAttribute(){},append(){}})},MouseFlush:async()=>{calls.push({flush:true});await flush();}};
 vm.runInNewContext(source.slice(start,end)+'\nglobalThis.api={syncLayoutControl,openLayoutMenu};',context,{filename:'mouse/browser.js footer menu fixture',timeout:1000});context.api.syncLayoutControl();
 return{...context.api,m,button,calls,titles,boundsReads,rect,resolve,reject};
}
test('Windows footer keeps the live accessible label without a hover popup before, during and after its native menu',async()=>{
 const f=footerMenuFixture('win32'),label=f.button.getAttribute('aria-label');assert.equal(f.button.title,'');assert.ok(label.includes('2 окна'));
 const opening=f.openLayoutMenu();await new Promise(setImmediate);assert.equal(f.calls.length,2);assert.equal(f.calls[0].flush,true);assert.deepEqual(f.calls[1],{request:{kind:'layout',x:133,y:813},title:'',label,expanded:'true'});
 await f.openLayoutMenu();assert.equal(f.calls.length,2,'An already open native menu must not be opened twice');
 f.m.tree=L.preset(3);f.syncLayoutControl();const next=f.button.getAttribute('aria-label');assert.notEqual(next,label);assert.equal(f.button.title,'','A layout update must not rearm the native tooltip while its menu is open');
 f.resolve();await opening;assert.equal(f.button.getAttribute('aria-expanded'),'false');assert.equal(f.button.title,'');assert.equal(f.button.getAttribute('aria-label'),next);assert.ok(f.titles.every(title=>title===''));
});
test('Windows footer keeps its accessible label and clears expansion when native menu transport rejects',async()=>{
 const f=footerMenuFixture('win32'),label=f.button.getAttribute('aria-label'),error=Error('declared native menu refusal'),opening=f.openLayoutMenu();const refused=assert.rejects(opening,cause=>cause===error);
 await new Promise(setImmediate);assert.equal(f.button.title,'');assert.equal(f.button.getAttribute('aria-label'),label);f.reject(error);await refused;
 assert.equal(f.button.getAttribute('aria-expanded'),'false');assert.equal(f.button.title,'');assert.equal(f.button.getAttribute('aria-label'),label);assert.ok(f.titles.every(title=>title===''));
});
test('Windows footer cannot arm a hover popup while layout flush is pending or locale and layout refresh',async()=>{
 let release;const held=new Promise(resolve=>{release=resolve;}),f=footerMenuFixture('win32',{flush:()=>held});
 const opening=f.openLayoutMenu();assert.equal(f.calls.length,1);assert.equal(f.calls[0].flush,true);assert.equal(f.button.title,'');assert.equal(f.button.getAttribute('aria-expanded'),'false');
 f.m.locale='en';f.m.tree=L.preset(3);f.syncLayoutControl();assert.equal(f.button.getAttribute('aria-label'),'Current room window arrangement: 3 windows');assert.equal(f.button.title,'');
 release();await new Promise(setImmediate);assert.equal(f.calls.length,2);assert.equal(f.calls[1].title,'');assert.equal(f.calls[1].label,'Current room window arrangement: 3 windows');
 f.resolve();await opening;f.m.tree=L.preset(4);f.syncLayoutControl();assert.equal(f.button.getAttribute('aria-label'),'Current room window arrangement: 4 windows');assert.equal(f.button.title,'');assert.ok(f.titles.every(title=>title===''));
});
test('other platforms retain their footer title during the native menu and switching still prevents opening',async()=>{
 for(const platform of ['darwin','linux']){
  const f=footerMenuFixture(platform),label=f.button.title;f.m.switching=true;await f.openLayoutMenu();assert.deepEqual(f.calls,[]);assert.equal(f.button.title,label);
  f.m.switching=false;const opening=f.openLayoutMenu();await new Promise(setImmediate);assert.equal(f.calls[1].title,label);assert.equal(f.calls[1].label,label);assert.equal(f.button.title,label);assert.deepEqual(f.calls[1].request,{kind:'layout',x:133,y:835});
  f.resolve();await opening;assert.equal(f.button.title,label);assert.equal(f.button.getAttribute('aria-expanded'),'false');
 }
});

test('Windows footer placement clears the taskbar in the recorded Electron 44.5 native geometry',async()=>{
 // Original diagnostic run48481992511/1: the complete popup includes shadow.
 // Pinned Chromium152 above-anchor geometry is x=anchor.x-24 and
 // y=anchor.y-outerHeight+36; these are independent of the product policy.
 const actualPopup={x:109,y:519,width:279,height:352},taskbar={x:0,y:860,width:1440,height:40};
 const above=anchor=>({x:anchor.x-24,y:anchor.y-actualPopup.height+36,width:actualPopup.width,height:actualPopup.height});
 const overlap=(a,b)=>({width:Math.max(0,Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)),height:Math.max(0,Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y))});
 assert.deepEqual(above({x:133,y:835}),actualPopup);assert.deepEqual(overlap(actualPopup,taskbar),{width:279,height:11});
 const f=footerMenuFixture('win32'),opening=f.openLayoutMenu();await new Promise(setImmediate);
 const placed=above(f.calls[1].request);assert.deepEqual(overlap(placed,taskbar),{width:279,height:0});assert.equal(placed.y+placed.height,849);assert.ok(placed.y>=0);
 f.resolve();await opening;
});

test('Windows footer measures the current button after the pending layout flush before positioning one native menu',async()=>{
 let release;const held=new Promise(resolve=>{release=resolve;}),f=footerMenuFixture('win32',{flush:()=>held});
 const opening=f.openLayoutMenu();assert.deepEqual(f.boundsReads,[]);assert.equal(f.calls.length,1);assert.equal(f.button.title,'');
 Object.assign(f.rect,{left:37.6,top:417.6,height:28.2});release();await new Promise(setImmediate);
 assert.deepEqual(f.boundsReads,[{left:37.6,top:417.6,width:54,height:28.2}]);assert.deepEqual(f.calls[1].request,{kind:'layout',x:38,y:389});
 await f.openLayoutMenu();assert.equal(f.calls.length,2);assert.equal(f.boundsReads.length,1);assert.equal(f.button.title,'');
 f.resolve();await opening;assert.equal(f.button.getAttribute('aria-expanded'),'false');
});

test('Windows footer placement keeps a nonnegative client anchor when the control is close to the top',async()=>{
 const f=footerMenuFixture('win32',{rect:{left:9.6,top:10,height:22,width:54}}),opening=f.openLayoutMenu();await new Promise(setImmediate);
 assert.deepEqual(f.calls[1].request,{kind:'layout',x:10,y:0});assert.equal(f.button.title,'');
 f.resolve();await opening;assert.equal(f.button.getAttribute('aria-expanded'),'false');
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
