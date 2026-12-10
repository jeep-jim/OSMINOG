'use strict';
// The shipped locale module runs against its real DOM traversal contract.
// Saved room state is read-only; these checks never rewrite a user profile.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {DesktopBank}=require('./mouse-desktops.cjs'),L=require('./mouse/layout.js');
const source=fs.readFileSync(path.join(__dirname,'mouse/i18n.js'),'utf8');
function fixture(platform='darwin'){
 const elements=[],document={title:'Technical bundle title',documentElement:{lang:'ru'},body:{contains:node=>elements.includes(node)||elements.some(e=>e.text===node)}};
 function element(text,attributes={}){
  const attrs={...attributes},e={attrs,parentElement:null,text:{nodeType:3,data:text,parentElement:null},setAttribute(k,v){attrs[k]=String(v);},getAttribute:k=>attrs[k]??null,hasAttribute:k=>Object.hasOwn(attrs,k),closest(selector){return selector.includes('[data-mouse-literal-text]')&&this.hasAttribute('data-mouse-literal-text')?this:null;}};
  Object.defineProperty(e,'textContent',{get:()=>e.text.data,set:v=>{e.text.data=String(v);}});e.text.parentElement=e;elements.push(e);return e;
 }
 document.createTreeWalker=()=>{const nodes=elements.map(e=>e.text);return{nextNode:()=>nodes.shift()||null};};
 document.querySelectorAll=()=>elements.filter(e=>['title','aria-label','placeholder'].some(k=>e.hasAttribute(k)));
 const context={document,MouseNative:{platform},NodeFilter:{SHOW_TEXT:4},MutationObserver:class{observe(){}},queueMicrotask};
 vm.runInNewContext(source,context);return{document,element,locale:context.MouseLocale};
}
test('Mac visible rooms and Home labels survive Russian-English-Russian changes',()=>{
 const f=fixture(),rooms=f.element('Рабочие столы'),controls=f.element('Управление браузером',{'aria-label':'Закрыть браузер'}),history=f.element('История сетки');
 f.locale.apply('ru');assert.equal(rooms.textContent,'Комнаты');assert.equal(controls.textContent,'Управление Домом');assert.equal(controls.getAttribute('aria-label'),'Закрыть Дом');assert.equal(history.textContent,'История окон');assert.equal(f.document.title,'Дом Mouse');
 f.locale.apply('en');assert.equal(rooms.textContent,'Rooms');assert.equal(controls.textContent,'Home controls');assert.equal(controls.getAttribute('aria-label'),'Quit Home');assert.equal(history.textContent,'Window history');assert.equal(f.document.title,'Mouse Home');
 f.locale.apply('ru');assert.equal(rooms.textContent,'Комнаты');assert.equal(controls.getAttribute('aria-label'),'Закрыть Дом');assert.equal(history.textContent,'История окон');
});
test('only the exact saved default for the matching room id gets a display alias',()=>{
 const f=fixture(),saved={items:Array.from({length:5},(_,i)=>({id:'desk-'+(i+1),name:'Стол '+(i+1),layout:{slots:{p1:'tab-'+i}}}))},before=JSON.stringify(saved);
 for(const [i,room]of saved.items.entries()){assert.equal(f.locale.roomName(room),'Комната '+(i+1));assert.equal(f.locale.roomName(room,{platform:'darwin',locale:'en'}),'Room '+(i+1));}
 for(const room of [{id:'desk-1',name:'Стол 2'},{id:'desk-1',name:'Стол 1 '},{id:'desk-6',name:'Стол 6'},{id:'desk-3',name:'Моя комната'},{id:'desk-4',name:'Rooms'}])assert.equal(f.locale.roomName(room,{platform:'darwin',locale:'en'}),room.name);
 assert.equal(JSON.stringify(saved),before,'Names, ids and layouts are not migrated or saved by localization');
});
test('a real partial Mac bank creates localizable missing rooms and preserves its saved room across reload',()=>{
 const f=fixture(),preferences={tree:L.preset(2),slots:{p1:'owned-one',p2:'owned-two'},tabOrder:['owned-two','owned-one'],active:'p2',theme:'dark'};
 const seed=new DesktopBank(null,preferences,'darwin');seed.assign('owned-one');seed.assign('owned-two');
 const saved=seed.snapshot();saved.items=saved.items.filter(room=>room.id==='desk-3');saved.items[0].name='Mouse59 preserved room';const before=structuredClone(saved);
 const bank=new DesktopBank(saved,preferences,'darwin');assert.deepEqual(saved,before);assert.equal(bank.active,'desk-3');assert.deepEqual({...bank.members},before.members);assert.deepEqual(bank.items[0],before.items[0]);
 assert.deepEqual(bank.items.map(room=>room.id),['desk-3','desk-1','desk-2','desk-4','desk-5']);
 for(const room of bank.items){const number=room.id.slice(5),expected=room.id==='desk-3'?room.name:null;
  assert.equal(f.locale.roomName(room,{platform:'darwin',locale:'ru'}),expected||'Комната '+number);
  assert.equal(f.locale.roomName(room,{platform:'darwin',locale:'en'}),expected||'Room '+number);
 }
 const snapshot=bank.snapshot(),reloaded=new DesktopBank(snapshot,bank.preferences(),'darwin');assert.deepEqual(reloaded.snapshot(),snapshot);assert.deepEqual(reloaded.preferences(),bank.preferences());
});
test('padding never renames existing default-looking custom names or changes Windows/Linux defaults',()=>{
 const seed=new DesktopBank(null,{},'darwin').snapshot();seed.items=seed.items.filter(room=>['desk-1','desk-3'].includes(room.id));seed.items[0].name='Стол 2';seed.items[1].name='Комнаты';const before=structuredClone(seed);
 for(const platform of ['darwin','win32','linux']){
  const bank=new DesktopBank(seed,{},platform),f=fixture(platform);assert.deepEqual(seed,before);assert.deepEqual(bank.items.slice(0,2),before.items);assert.equal(bank.active,seed.active);
  assert.equal(f.locale.roomName(bank.items[0],{platform,locale:'en'}),'Стол 2');assert.equal(f.locale.roomName(bank.items[1],{platform,locale:'en'}),'Комнаты');
  const added=bank.items.slice(2);assert.deepEqual(added.map(room=>room.id),['desk-2','desk-4','desk-5']);
  assert.deepEqual(added.map(room=>room.name),platform==='darwin'?['Стол 2','Стол 4','Стол 5']:['Стол 3','Стол 4','Стол 5']);
  if(platform==='darwin')assert.deepEqual(added.map(room=>f.locale.roomName(room,{platform,locale:'en'})),['Room 2','Room 4','Room 5']);
 }
});
test('custom room names are literal even when they match product labels',()=>{
 const f=fixture();for(const name of ['Рабочие столы','История сетки','Mouse Browser','Home','Комнаты']){const node=f.element('');f.locale.literalText(node,name);f.locale.literalAttribute(node,'aria-label',name+' — текущая комната');f.locale.apply('en');assert.equal(node.textContent,name);assert.equal(node.getAttribute('aria-label'),name+' — текущая комната');f.locale.apply('ru');assert.equal(node.textContent,name);}
});
test('Windows and Linux keep their existing vocabulary and technical window title',()=>{
 for(const platform of ['win32','linux']){const f=fixture(platform),rooms=f.element('Рабочие столы'),controls=f.element('Управление браузером');f.locale.apply('ru');assert.equal(rooms.textContent,'Рабочие столы');f.locale.apply('en');assert.equal(rooms.textContent,'Desktops');assert.equal(controls.textContent,'Browser controls');assert.equal(f.document.title,'Technical bundle title');assert.equal(f.locale.roomName({id:'desk-1',name:'Стол 1'}),'Стол 1');}
});
test('window history descriptions and new appearance labels have complete English text',()=>{
 const f=fixture(),label=text=>f.locale.label(text,{platform:'darwin',locale:'en'});
 assert.equal(label('Предыдущая сетка · Размеры окон'),'Previous window arrangement · Window sizes');
 assert.equal(label('Повторить изменение · Режим стола'),'Redo window arrangement · Room mode');
 assert.equal(label('Комнаты и окна'),'Rooms and windows');assert.equal(label('Фон комнаты'),'Room background');
 assert.equal(label('Общие'),'General');assert.equal(label('Тема Дома'),'Home theme');assert.equal(label('Стекло'),'Glass');assert.equal(label('Насыщенность цвета'),'Color saturation');
 assert.equal(label('Ваши закладки и пароли из другого браузера.'),'Your bookmarks and passwords from another browser.');
 assert.equal(label('Установщик открыт. Перетащите Mouse Browser в «Программы».'),'Installer opened. Drag Mouse Browser to Applications.');
});
test('Files markup no longer loads a room-sharing viewer or capture controls',()=>{
 const flash=fs.readFileSync(path.join(__dirname,'mouse/flash/flash.js'),'utf8'),html=fs.readFileSync(path.join(__dirname,'mouse/flash/index.html'),'utf8');
 const scripts=[...html.matchAll(/<script\b[^>]*src="([^"]+)"/g)].map(match=>match[1]);
 assert.ok(scripts.includes('flash.js'));assert.ok(scripts.includes('transfer.js'));assert.equal(scripts.some(value=>/home-share|port-viewer/.test(value)),false);
 assert.doesNotMatch(html,/id="(?:home-mode|home-panel|home-session|port-toolbar)"/);assert.doesNotMatch(flash,/MouseHomeShare|MousePortNative|createHomeOutgoing|roomLabels\(/);
});
function roomPreview(){const context={MouseLayout:L};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'mouse/desktop-previews.js'),'utf8'),context);return context.MouseDesktopPreview;}
test('Home capacity keeps irregular leaf order and holes, with only outside main windows below',()=>{
 const preview=roomPreview(),tree={axis:'x',ratio:.23,a:{id:'p7'},b:{axis:'y',ratio:.76,a:{id:'p2'},b:{id:'p9'}}};
 const desk={id:'desk-2',tree,slots:{p7:'first',p9:'last'},tabs:[{id:'first',url:'https://first.test/',placed:false},{id:'outside',url:'https://outside.test/',placed:true},{id:'last',url:'https://last.test/'},{id:'side',lane:'side'},{id:'child',lane:'side',previewOf:'side'}],preview:{panes:[{pane:'p7',id:'first',url:'https://first.test/',src:'data:image/jpeg;base64,AA==',capturedAt:10},{pane:'p9',id:'last',url:'https://previous.test/',src:'data:image/jpeg;base64,AQ==',capturedAt:9}]}};
 const before=JSON.stringify(desk),result=preview.roomSlots(desk),positions=Array.from(result.positions,entry=>({position:entry.position,pane:entry.pane,id:entry.tab?.id||''}));
 assert.equal(positions.length,12);assert.deepEqual(positions.slice(0,3),[{position:0,pane:'p7',id:'first'},{position:1,pane:'p2',id:''},{position:2,pane:'p9',id:'last'}]);assert.ok(positions.slice(3).every(entry=>entry.pane===''&&entry.id===''));
 assert.deepEqual(Array.from(result.outside,tab=>tab.id),['outside']);assert.equal(result.positions[0].tab.src,'data:image/jpeg;base64,AA==');assert.equal(result.positions[2].tab.src,'','Changed page URLs cannot reuse an old image');assert.equal(JSON.stringify(desk),before,'Opening the overview does not rewrite a saved layout or tab');
});
test('Home empty capacity never promotes background windows and a full room does not duplicate them',()=>{
 const preview=roomPreview(),outside={id:'outside',url:'https://outside.test/'},empty={id:'desk-1',tree:L.preset(1),slots:{},tabs:[outside]},before=JSON.stringify(empty),result=preview.roomSlots(empty);
 assert.equal(result.positions.length,12);assert.ok(result.positions.every(position=>position.tab===null));assert.equal(result.positions[0].pane,'p1');assert.ok(result.positions.slice(1).every(position=>position.pane===''));assert.deepEqual(Array.from(result.outside,tab=>tab.id),['outside']);assert.equal(JSON.stringify(empty),before);
 const tree=L.preset(12),tabs=Array.from({length:12},(_,i)=>({id:'placed-'+i,url:'https://placed.test/'+i})),slots=Object.fromEntries(L.leaves(tree).map((pane,i)=>[pane,tabs[i].id])),full=preview.roomSlots({id:'desk-2',tree,slots,tabs:[...tabs,outside]});
 assert.equal(full.positions.filter(position=>position.tab).length,12);assert.deepEqual(Array.from(full.outside,tab=>tab.id),['outside']);assert.ok(full.positions.every(position=>position.tab.id!=='outside'));
});

const home65=require('./mouse-665-home-smoke.cjs').fixtures,{nativeHitTarget}=require('./mouse-smoke-hit-target.cjs');
// Portable DOM doubles execute the exact serialized observer. They do not
// represent native input; installed receipts still require actual CGEvent.
function observedHomeDrag({kind='room',retarget=false,covered=false,coalesced=false,manual=false}={}){
 const from='.desk-tab-chip[data-tab="source-tab"] .desk-chip-select',to=kind==='room'?'[data-desk="desk-1"]':'.desk-tab-chip[data-tab="destination-tab"] .desk-chip-select';
 const listeners=new Map(),style={display:'block',visibility:'visible',opacity:'1',pointerEvents:'auto',overflowX:'visible',overflowY:'visible'};
 let clock=1000,captured=false,pendingCapture=null;const document={defaultView:{innerWidth:1024,innerHeight:678,getComputedStyle:()=>style},
  addEventListener(type,fn,capture=false){const rows=listeners.get(type)||[];rows.push({fn,capture:capture===true});listeners.set(type,rows);},
  removeEventListener(type,fn){const rows=listeners.get(type)||[],index=rows.findIndex(row=>row.fn===fn);assert.ok(index>=0);rows.splice(index,1);if(!rows.length)listeners.delete(type);}};
 function element(tag,box,dataset={},parent=null){const node={tagName:tag,dataset,parentElement:parent,ownerDocument:document,isConnected:true,disabled:false,clientLeft:0,clientTop:0,clientWidth:box.width,clientHeight:box.height,style:{},classList:{add(){},remove(){}},
  getBoundingClientRect(){return{...box,left:box.x,top:box.y,right:box.x+box.width,bottom:box.y+box.height};},getClientRects(){return[this.getBoundingClientRect()];},
  matches(){return manual;},closest(selector){for(let current=this;current;current=current.parentElement){if(selector==='.desk-tab-chip[data-tab]'&&current.dataset.tab)return current;if(['.desktop-card[data-desk]','.desktop-card'].includes(selector)&&current.dataset.desk)return current;}return null;},
  contains(other){for(let current=other;current;current=current.parentElement)if(current===this)return true;return false;},hasPointerCapture(id){if(!manual)assert.equal(id,7);return this===owner&&captured&&id===7;},
  setPointerCapture(id){assert.equal(this,owner);assert.equal(id,7);assert.equal(captured,false);captured=true;pendingCapture='gotpointercapture';},
  releasePointerCapture(id){assert.equal(this,owner);assert.equal(id,7);assert.equal(captured,true);captured=false;pendingCapture='lostpointercapture';},
  cloneNode(){return element('DIV',box,{...dataset});},removeAttribute(name){if(name==='data-tab')delete this.dataset.tab;},setAttribute(){},remove(){this.isConnected=false;}};return node;}
 const sourceBounds=coalesced?{x:252.25,y:339.5,width:64.125,height:22}:{x:200,y:338,width:168,height:26},destinationBounds=kind==='room'?{x:251,y:418,width:168,height:134.890625}:{x:40,y:338,width:132,height:26};
 const owner=element('DIV',sourceBounds,{tab:'source-tab'}),source=element('BUTTON',sourceBounds,{},owner),destinationOwner=element(kind==='room'?'ARTICLE':'DIV',destinationBounds,kind==='room'?{desk:'desk-1'}:{tab:'destination-tab'}),destination=kind==='room'?destinationOwner:element('BUTTON',destinationBounds,{},destinationOwner),destinationChild=element('SPAN',destinationBounds,{},destination),foreign=element('DIV',{x:0,y:0,width:1024,height:678});
 const inside=(x,y,box)=>x>=box.x&&x<box.x+box.width&&y>=box.y&&y<box.y+box.height;
 let ghost;document.querySelector=selector=>selector===from?source:selector===to?destination:selector==='.desk-chip-ghost'&&ghost?.isConnected?ghost:null;document.querySelectorAll=selector=>document.querySelector(selector)?[document.querySelector(selector)]:[];
 let cover=false;document.elementFromPoint=(x,y)=>inside(x,y,destinationBounds)?(cover?foreign:destinationChild):inside(x,y,sourceBounds)?source:foreign;
 const tray=element('DIALOG',{x:0,y:0,width:1024,height:678});tray.append=node=>{ghost=node;};
 const peekRow=element('DIV',{x:0,y:338,width:950,height:26}),changes=[];
 const context=vm.createContext({document,window:{addEventListener(){}},getComputedStyle:()=>style,Date:{now:()=>manual?clock:++clock},performance:{now:()=>clock},
  tray,peek:{querySelector:()=>peekRow},peekId:'desk-5',chipDrag:null,suppressChipClick:0,changeTabs:(kind,args)=>changes.push({kind,args})});
 // Execute the shipped threshold, capture and release handlers. The observer
 // remains the production document-capture listener; native acceptance is separate.
 const runtime=fs.readFileSync(path.join(__dirname,'mouse/desktops.js'),'utf8'),begin=runtime.indexOf(' function clearChipDrag(){'),stop=runtime.indexOf(' const chipRow=peek.querySelector',begin);
 assert.ok(begin>=0&&stop>begin);vm.runInContext(runtime.slice(begin,stop),context);
 const observed=vm.runInContext('('+home65.observeHomeDrag.toString()+')('+JSON.stringify(from)+','+JSON.stringify(to)+','+nativeHitTarget.toString()+')',context);
 const row={from,to,source:'CGEvent',pid:26884,...JSON.parse(JSON.stringify(observed)),contentBounds:{x:0,y:30,width:1024,height:678},zoom:1,posted:[]},a={x:row.points.a.x,y:row.points.a.y+30},b={x:row.points.b.x,y:row.points.b.y+30};
 const dispatch=(type,event,capture)=>{for(const listener of listeners.get(type)||[])if(listener.capture===capture)listener.fn(event);};
 const flushCapture=()=>{if(!pendingCapture)return;const type=pendingCapture;pendingCapture=null;const event={type,target:owner,isTrusted:true,pointerId:7};dispatch(type,event,true);dispatch(type,event,false);};
 const emit=(type,point,buttons,button,overrides={})=>{
  flushCapture();const target=captured?owner:document.elementFromPoint(point.x,point.y),event={type,target,isTrusted:true,pointerId:7,pointerType:'mouse',isPrimary:true,buttons,button,clientX:point.x,clientY:point.y,preventDefault(){},...overrides};
  dispatch(type,event,true);if(type==='pointerdown')context.beginChipDrag(event,'source-tab','desk-5',owner);dispatch(type,event,false);
 };
 if(manual)return{context,row,owner,source,destination,document,emit,flushCapture,changes,get clock(){return clock;},advance(ms){clock+=ms;},releaseCapture(){if(captured)owner.releasePointerCapture(7);flushCapture();}};
 emit('pointermove',row.points.a,0,-1);emit('pointerdown',row.points.a,1,0);
 for(let index=0;index<18;index++){const fraction=Math.min(index,16)/16,post={x:Math.round(a.x+(b.x-a.x)*fraction),y:Math.round(a.y+(b.y-a.y)*fraction),phase:index===0?0:index===17?2:1,posted:true};row.posted.push(post);
  if(index>=1&&index<=16&&!(coalesced&&index===1))emit('pointermove',{x:post.x,y:post.y-30},1,-1);}
 cover=covered;if(retarget)owner.releasePointerCapture(7);emit('pointerup',row.points.b,0,0);flushCapture();
 Object.assign(row,JSON.parse(JSON.stringify(context.__mouse662HomeDrag.read())));context.__mouse662HomeDrag.dispose();assert.ok([...listeners.values()].flat().every(row=>!row.capture),'The observer releases only its own listeners');
 assert.deepEqual(JSON.parse(JSON.stringify(changes)),[{kind:'move',args:{id:'source-tab',desk:kind==='room'?'desk-1':'desk-5',...(kind==='tab'?{before:'destination-tab'}:{})}}]);
 return row;
}
test('Home native witness accepts captured source and independently hit destination releases for both drag kinds',()=>{
 for(const kind of ['room','tab'])for(const retarget of [false,true]){
  const row=observedHomeDrag({kind,retarget});home65.assertHomeDrag(row,26884);const up=row.events.at(-1);
  assert.equal(up.source,!retarget);assert.equal(up.destination.target,retarget);assert.equal(up.destination.hit,true);
  if(retarget)assert.equal(row.events.some(event=>event.type==='pointerup'&&event.trusted&&event.source),false,'The historical predicate refuses this otherwise completely witnessed release');
 }
});
test('Home release observer uses the current hit, not the product transfer outcome or desired selector',()=>{
 const row=observedHomeDrag({retarget:true,covered:true});assert.equal(row.events.at(-1).destination.hit,false);assert.throws(()=>home65.assertHomeDrag(row,26884));
});
test('Home pointer witness rejects foreign pointers, targets, geometry, buttons and untrusted releases',()=>{
 const positive=observedHomeDrag({retarget:true});
 const changes=[
  row=>row.events.at(-1).pointerId++,row=>row.events.at(-1).pointerId=true,row=>row.events.at(-1).trusted=false,
  row=>row.events[2].source=false,row=>row.events[2].sourceTab='foreign',row=>row.events.at(-1).pointerType='touch',
  row=>row.events.at(-1).target.room='desk-2',row=>row.events.at(-1).destination.target=false,
  row=>row.events.at(-1).hit.room='desk-2',row=>row.events.at(-1).destination.hit=false,
  row=>row.events.at(-1).destination.unique=false,row=>row.events.at(-1).destination.connected=false,
  row=>row.events.at(-1).destination.bounds.x=400,row=>row.events.at(-1).x++,row=>row.posted.at(-1).x++,
  row=>row.events.at(-1).button=2,row=>row.events.at(-1).buttons=1,row=>row.events.at(-1).buttons=false,
  row=>row.events.at(-1).at=row.readAt+1,row=>row.events.push({...row.events.at(-1)}),row=>row.overflow=true,
  row=>delete row.witness,row=>delete row.events.at(-1).destination,row=>row.witness.source.tab='foreign',
 ];
 for(const change of changes){const row=structuredClone(positive);change(row);assert.throws(()=>home65.assertHomeDrag(row,26884),String(change));}
});
test('Home witness does not accept an old source-false release without the new original evidence',()=>{
 const row=observedHomeDrag({retarget:true});delete row.witness;delete row.readAt;delete row.overflow;delete row.captureEvents;
 row.events=row.events.map(({type,trusted,source,x,y,at})=>({type,trusted,source,x,y,at}));assert.throws(()=>home65.assertHomeDrag(row,26884));
});

test('Home threshold-crossing move retains its real pre-capture DOM target',()=>{
 const row=observedHomeDrag({coalesced:true}),down=row.events.find(event=>event.type==='pointerdown'),first=row.events[row.events.indexOf(down)+1],got=row.captureEvents.find(event=>event.type==='gotpointercapture');
 assert.equal(first.type,'pointermove');assert.equal(first.source,false);assert.equal(first.captured,false);assert.equal(first.target.tab,'');
 assert.ok(first.y>=row.witness.source.bounds.y+row.witness.source.bounds.height);assert.ok(got.at>first.at);
 assert.ok(row.events.filter(event=>event.at>got.at&&event.buttons===1).every(event=>event.captured&&event.source));
 home65.assertHomeDrag(row,26884);
});
test('Home pre-capture exception requires the actual capture lifecycle and unchanged native guards',()=>{
 const positive=observedHomeDrag({coalesced:true}),first=positive.events.findIndex(event=>event.type==='pointermove'&&event.buttons===1);
 const changes=[
  row=>row.captureEvents=[],row=>row.captureEvents[0].trusted=false,row=>row.captureEvents[0].pointerId++,
  row=>row.captureEvents[0].source=false,row=>row.captureEvents[0].sourceConnected=false,row=>row.captureEvents[0].captured=false,
  row=>row.captureEvents[0].at=row.events[first].at-1,row=>row.captureEvents[0].at=row.events[first+1].at+1,
  row=>row.captureEvents.splice(1,0,{...row.captureEvents[0]}),
  row=>row.events[first].trusted=false,row=>row.events[first].pointerId++,row=>row.events[first].sourceCurrent=false,
  row=>row.events[first].sourceConnected=false,row=>row.events[first].target.connected=false,
  row=>row.events[first].target.tab='foreign',row=>row.events[first].buttons=0,
  row=>row.events[first+1].source=false,row=>row.events[first+1].captured=false,
  row=>row.events.at(-1).destination.hit=false,row=>row.posted.at(-1).x++,
 ];
 for(const change of changes){const row=structuredClone(positive);change(row);assert.throws(()=>home65.assertHomeDrag(row,26884),String(change));}
 const release=structuredClone(positive),up=release.events.at(-1);assert.equal(up.captured,true);up.source=false;up.target={...up.hit};up.destination.target=true;
 assert.throws(()=>home65.assertHomeDrag(release,26884),/Home captured release must target its original owner/);
});

test('Home post-release capture loss may observe the transferred chip already removed',()=>{
 const row=observedHomeDrag({coalesced:true}),lost=row.captureEvents.at(-1),up=row.events.find(event=>event.type==='pointerup');
 assert.equal(lost.type,'lostpointercapture');assert.ok(lost.at>up.at);lost.source=false;lost.sourceConnected=false;
 home65.assertHomeDrag(row,26884);lost.at=up.at-1;assert.throws(()=>home65.assertHomeDrag(row,26884),/pressed capture owner/);
});

// Run the shipped nested producer, serialized DOM observer and product drag
// handlers with controlled native delivery. The delayed final native event is
// not delivered just because testMouse returned or the 25ms sleep completed.
function homeDragProducer(options={}){
 const dom=observedHomeDrag({manual:true,coalesced:true}),body=fs.readFileSync(process.env.MOUSE_TEST_HOME_DRAG_SOURCE||path.join(__dirname,'mouse-665-home-smoke.cjs'),'utf8'),
  observerStart=body.indexOf('function observeHomeDrag('),observerEnd=body.indexOf('module.exports=async function homeSmoke',observerStart),
  dragStart=body.indexOf(' async function drag(from,to){'),dragEnd=body.indexOf('\n let failure;',dragStart),
  ui=fs.readFileSync(path.join(__dirname,'mouse-665-ui-smoke.cjs'),'utf8'),untilStart=ui.indexOf(' const until=async('),untilEnd=ui.indexOf('\n const js=',untilStart);
 assert.ok(observerStart>=0&&observerEnd>observerStart&&dragStart>=0&&dragEnd>dragStart&&untilStart>=0&&untilEnd>untilStart);
 const calls=[],sleeps=[],facts={drags:[]};let pending,dragPosts=0,heldAt=null,upBeforeHeld=null,upCalls=0,pointerCalls=0;
 const plain=value=>value===undefined?undefined:JSON.parse(JSON.stringify(value)),css=point=>({x:point.x,y:point.y-30});
 function deliverFinal(buttons){
  if(!pending)return;const point=pending.point;pending=null;
  if(buttons===0)dom.releaseCapture();
  dom.emit('pointermove',options.wrongEndpoint?{x:point.x-1,y:point.y}:point,buttons,-1,options.eventOverrides);
  if(buttons===1){heldAt=dom.clock;options.mutateEndpoint?.(dom);}
 }
 const js=async script=>{
  if(script.startsWith('__mouse662HomeDrag.heldEndpoint(')&&pending&&!options.neverEndpoint&&dom.clock>=pending.due)deliverFinal(1);
  const result=await vm.runInContext(script,dom.context);
  if(script.startsWith('__mouse662HomeDrag.heldEndpoint(')&&result.ready&&options.lateEndpointReply)dom.advance(options.lateEndpointReply);
  return plain(result);
 };
 const nativeInput={
  testPointer(x,y){pointerCalls++;dom.emit('pointermove',css({x,y}),0,-1);return{postAccess:true,warpResult:0};},
  testMouse(x,y,phase){
   calls.push({x,y,phase,at:dom.clock});const point=css({x,y});
   if(phase===0)dom.emit('pointerdown',point,1,0);
   else if(phase===1){dragPosts++;if(dragPosts===16)pending={point,due:dom.clock+(options.endpointDelay??75)};else if(dragPosts!==5)dom.emit('pointermove',point,1,-1);}
   else{
    upCalls++;upBeforeHeld=heldAt===null;if(options.upError)throw Error('controlled native up failure');
    // Counterexample to the old producer: the queued final move can be read
    // after release, with current buttons=0, before the pointerup callback.
    if(pending&&!options.neverEndpoint)deliverFinal(0);
    if(!options.neverRelease){dom.emit('pointerup',point,0,0);dom.flushCapture();}else dom.releaseCapture();
   }
   return true;
  }
 };
 const context=vm.createContext({assert,Date:{now:()=>dom.clock},process:{pid:26884},facts,driver:{nativeClickPresentation:async()=>({ready:true,signature:'same-owned-source'})},
  win:{getContentBounds:()=>({x:0,y:30,width:1024,height:678}),webContents:{getZoomFactor:()=>1}},browser:{},js,nativeInput,hit:nativeHitTarget,
  sleep:async ms=>{sleeps.push(ms);dom.advance(ms);}});
 vm.runInContext(ui.slice(untilStart,untilEnd)+'\n'+body.slice(observerStart,observerEnd),context);
 const drag=vm.runInContext('('+body.slice(dragStart,dragEnd)+')',context);
 return{run:()=>drag(dom.row.from,dom.row.to),get row(){return plain(facts.drags[0]);},get clock(){return dom.clock;},get disposed(){return !dom.context.__mouse662HomeDrag;},
  summary:()=>({calls:plain(calls),pointerCalls,upCalls,heldAt,upBeforeHeld,sleeps:plain(sleeps),boundary:plain(facts.drags[0]?.releaseBoundary),events:plain(facts.drags[0]?.events)})};
}
function assertOneHomeDragInput(f){
 const summary=f.summary(),row=f.row;assert.equal(summary.pointerCalls,1);assert.equal(summary.upCalls,1);assert.equal(summary.calls.length,18);
 assert.deepEqual(summary.calls.map(value=>value.phase),[0,...Array(16).fill(1),2]);assert.equal(summary.sleeps.filter(ms=>ms===25).length,16);
 const native=point=>({x:Math.round(row.contentBounds.x+point.x*row.zoom),y:Math.round(row.contentBounds.y+point.y*row.zoom)}),a=native(row.points.a),b=native(row.points.b);
 summary.calls.forEach((call,index)=>{const fraction=Math.min(index,16)/16;assert.equal(call.x,Math.round(a.x+(b.x-a.x)*fraction));assert.equal(call.y,Math.round(a.y+(b.y-a.y)*fraction));});
 assert.equal(f.disposed,true,'The actual observer is disposed even after refusal');return summary;
}
test('Home producer waits for its actual held endpoint before the one release',async t=>{
 const f=homeDragProducer();
 try{await f.run();}finally{const s=f.summary();t.diagnostic(JSON.stringify({nativePosts:s.calls.length,upCalls:s.upCalls,upBeforeHeld:s.upBeforeHeld,heldAt:s.heldAt,lastBeforeUp:s.events?.at(-2),releaseBoundary:s.boundary}));}
 const summary=assertOneHomeDragInput(f),row=f.row;assert.equal(summary.upBeforeHeld,false);assert.ok(summary.calls.at(-1).at>=summary.heldAt);
 assert.equal(row.releaseBoundary.lastEndpoint.ready,true);assert.equal(row.releaseBoundary.lastEndpoint.event.buttons,1);assert.equal(row.releaseBoundary.lastEndpoint.event.captured,true);
 assert.ok(row.events.filter(event=>event.type==='pointermove'&&event.buttons===1).length<16,'Native delivery may coalesce intermediate moves');
 assert.equal(row.releaseBoundary.deadline-row.releaseBoundary.startedAt,15000);home65.assertHomeDrag(row,26884);
});
test('Home held endpoint refuses stale or foreign evidence and still cleans up once in the original budget',async()=>{
 const changes=[
  {neverEndpoint:true},{wrongEndpoint:true},{eventOverrides:{isTrusted:false}},{eventOverrides:{pointerId:8}},
  {eventOverrides:{buttons:0}},{eventOverrides:{pointerType:'touch'}},{eventOverrides:{isPrimary:false}},
  {mutateEndpoint:dom=>{dom.owner.isConnected=false;}},
  {mutateEndpoint:dom=>{const original=dom.document.querySelectorAll;dom.document.querySelectorAll=selector=>selector===dom.row.from?[dom.source,dom.source]:original(selector);}},
  {mutateEndpoint:dom=>dom.releaseCapture()},
  {mutateEndpoint:dom=>{dom.context.__mouse662HomeDrag.events.push({...dom.context.__mouse662HomeDrag.events.at(-1),x:0});}},
 ];
 for(const options of changes){const f=homeDragProducer(options);await assert.rejects(f.run(),/Home delivered held drag endpoint/);const summary=assertOneHomeDragInput(f);assert.equal(f.clock,f.row.releaseBoundary.deadline);assert.equal(f.row.releaseBoundary.budgetMs,15000);assert.equal(summary.boundary.heldAt,undefined);}
});
test('Home endpoint and release share one deadline including late replies and cleanup failures',async()=>{
 const late=homeDragProducer({lateEndpointReply:15000});await assert.rejects(late.run(),/Home delivered held drag endpoint/);assertOneHomeDragInput(late);assert.equal(late.row.releaseBoundary.heldAt,undefined);assert.ok(late.clock>=late.row.releaseBoundary.deadline);
 const release=homeDragProducer({endpointDelay:10025,neverRelease:true});await assert.rejects(release.run(),/Home trusted drag release/);const summary=assertOneHomeDragInput(release);
 assert.equal(release.clock,release.row.releaseBoundary.deadline);assert.ok(summary.calls.at(-1).at>release.row.releaseBoundary.startedAt+9000);assert.ok(summary.calls.at(-1).at<release.row.releaseBoundary.deadline);assert.equal(summary.upBeforeHeld,false);
 const cleanup=homeDragProducer({neverEndpoint:true,upError:true});await assert.rejects(cleanup.run(),/Home delivered held drag endpoint/);const failed=assertOneHomeDragInput(cleanup);
 assert.equal(failed.boundary.releaseFailure.message,'controlled native up failure');assert.equal(cleanup.clock,cleanup.row.releaseBoundary.deadline);
});
