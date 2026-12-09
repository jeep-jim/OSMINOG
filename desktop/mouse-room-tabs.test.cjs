'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Room=require('./mouse/room-tabs.js'),L=require('./mouse/layout.js'),createDOM=require('./testfixtures/mouse-account-dom.cjs');
const vm=require('node:vm'),{prepareLiteralRoomLocale}=require('../tools/mouse-room-tabs-ui-check.cjs');

test('installed drawer close waits for native teardown and the exact surviving renderer rows',async()=>{
 const fs=require('node:fs'),path=require('node:path'),source=fs.readFileSync(path.join(__dirname,'mouse-665-fullscreen-smoke.cjs'),'utf8'),browserSource=fs.readFileSync(path.join(__dirname,'browser.cjs'),'utf8');
 const begin=source.indexOf('  const last=facts.sidebar.end.rows.at(-1),target=browser.get(last.id)'),end=source.indexOf('\n  for(const [id,old]of originalPages)',begin);assert.ok(begin>=0&&end>begin);
 const closeLine=browserSource.split('\n').find(line=>line.startsWith("   case 'close':{")),destroyLine=browserSource.split('\n').find(line=>line.startsWith(' destroy(t){'));assert.ok(closeLine&&destroyLine);
 for(const mode of ['released-view','delayed-destruction','missing-destruction','foreign-current-contents','still-listed','delayed-renderer','stale-renderer','foreign-renderer']){
  let destroyed=false,released=false,closeCalls=0,clicks=0,polls=0,reads=0;const calls=[],keys=[],foreign={id:108,isDestroyed:()=>true};
  const contents={id:107,isDestroyed:()=>destroyed,close(options){assert.deepEqual({...options},{waitForBeforeUnload:false});closeCalls++;released=true;destroyed=['released-view','still-listed','delayed-renderer','stale-renderer','foreign-renderer'].includes(mode);}};
  // Source19's actual post-close property access was undefined. Model that
  // native-view lifetime while keeping the original WebContents object alive.
  const view={get webContents(){return released?(mode==='foreign-current-contents'?foreign:undefined):contents;}},page={id:'outside-last',project:'owned',view},other={id:'kept-account',project:'account',view:{webContents:{id:109,isDestroyed:()=>false,getURL:()=>'https://account.test'}}};
  const browser={tabs:new Map([[page.id,page],[other.id,other]]),get(id){return this.tabs.get(id);},win:{contentView:{removeChildView(value){assert.equal(value,view);calls.push('detach');}}},layoutPages:new Set([page]),save(){calls.push('save');},emit(){calls.push('emit');},state(){return{ids:[...this.tabs.keys()]};}};
  browser.destroy=vm.runInNewContext('({'+destroyLine+'}).destroy');
  const close=vm.runInNewContext('(function(args){switch("close"){'+closeLine+'}})');
  const rows=[{id:other.id,close:{y:300,bottom:340}},{id:page.id,close:{y:350,bottom:390}}],facts={sidebar:{before:{rows},end:{bounds:{y:10,bottom:400},rows}}},receipt={source:'fixture-boundary',selector:'.room-tab-row[data-tab="outside-last"] .room-tab-close'};
  let rendererRows=['delayed-renderer','stale-renderer'].includes(mode)?rows:mode==='foreign-renderer'?[rows[1]]:[rows[0]];
  const hundredIds=[...browser.tabs.keys()],hundredPages=new Map([[other.id,{page:other,wc:other.view.webContents,url:other.view.webContents.getURL(),epoch:0}]]);
  const click=async selector=>{assert.equal(selector,receipt.selector);clicks++;close.call(browser,{id:page.id});if(mode==='still-listed')browser.tabs.set(page.id,page);return receipt;};
  const until=async(check,label,...options)=>{assert.equal(label,'only the native-clicked last outside tab closes');assert.deepEqual(options,[],'Keep the existing fixture deadline');for(let n=0;n<2;n++){polls++;if(await check())return;if(mode==='delayed-destruction')destroyed=true;if(mode==='delayed-renderer')rendererRows=[rows[0]];}throw Error('fixture close remains incomplete');};
  // Native close and renderer delivery are separate asynchronous boundaries.
  // Source22 destroyed the selected page before its persisted IPC result had
  // removed that card from the drawer; a same-count foreign row must fail too.
  const js=async()=>{reads++;return{rows:rendererRows.map(row=>({...row}))};},drawerReadback=()=>({}),press=async key=>keys.push(key),nativeIdentities=()=>[...browser.tabs.keys()];
  const run=vm.runInNewContext('(async()=>{'+source.slice(begin,end)+'})',{facts,browser,click,until,js,drawerReadback,press,hundredIds,hundredPages,nativeIdentities,assert:{...assert,deepEqual:(a,b,message)=>assert.deepEqual(structuredClone(a),structuredClone(b),message)}});
  const passes=['released-view','delayed-destruction','delayed-renderer'].includes(mode);
  if(passes){await run();assert.deepEqual(facts.sidebar.after.rows.map(row=>row.id),[other.id]);assert.equal(facts.sidebar.exactlyOneClosed,true);assert.deepEqual(keys,['ESC']);}
  else await assert.rejects(run,/fixture close remains incomplete/);
  assert.deepEqual({...facts.sidebar.closed},{id:page.id,webContentsId:107});assert.equal(facts.sidebar.closeInput,receipt);assert.equal(clicks,1);assert.equal(closeCalls,1);assert.deepEqual(calls,['detach','save','emit']);assert.equal(browser.tabs.get(other.id),other);assert.equal(browser.layoutPages.has(page),false);
  assert.equal(polls,mode==='released-view'?1:2);
  assert.equal(reads,['delayed-renderer','stale-renderer','foreign-renderer'].includes(mode)?2:passes?1:0);
 }
});

function drawerSurfaceFixture({color='rgb(25, 33, 46)',opacity='1',backdrop='none',prefixed=false,prefixedValue=prefixed?'none':'',controlBackdrop='none',controlPrefixedValue=prefixed?'none':''}={}){
 const fs=require('node:fs'),path=require('node:path'),source=fs.readFileSync(path.join(__dirname,'mouse-665-fullscreen-smoke.cjs'),'utf8');
 const begin=source.indexOf('function drawerReadback(){'),end=source.indexOf('\n\nmodule.exports=async function fullscreenSmoke',begin);assert.ok(begin>=0&&end>begin);
 const rect=(x,y,width,height)=>({x,y,width,height,right:x+width,bottom:y+height});
 const controls=[],makeControl=(kind,card,bounds)=>{const item={tagName:'BUTTON',id:kind==='drawer-close'?'room-tabs-close':'',dataset:kind.startsWith('view-')?{roomView:kind.slice(5)}:{},getBoundingClientRect:()=>bounds,closest(selector){assert.equal(selector,'.room-tab-row');return card;},hasAttribute(name){return name==='data-room-tab-'+kind;}};controls.push(item);return item;};
 for(const kind of ['view-list','view-grid','drawer-close'])makeControl(kind,null,rect(controls.length*32,-36,28,28));
 const cards=Array.from({length:12},(_,i)=>{const card={dataset:{tab:String(i)},getBoundingClientRect:()=>rect(0,i*90,300,88)},open=makeControl('open',card,rect(2,i*90+2,220,84)),place=makeControl('place',card,rect(232,i*90+22,28,36)),close=makeControl('close',card,rect(266,i*90+20,32,40));card.querySelector=selector=>selector==='.room-tab-close'?close:{getBoundingClientRect:()=>rect(230,i*90+20,68,40)};return card;});
 const panel={open:true,tagName:'DIALOG',querySelectorAll(selector){assert.ok(['button,select','.room-tab-row'].includes(selector));return selector==='button,select'?controls:cards;}},list={scrollHeight:1080,clientHeight:400,scrollWidth:300,clientWidth:300,scrollTop:0,getBoundingClientRect:()=>rect(0,0,300,400),querySelectorAll(selector){assert.equal(selector,'.room-tab-row');return cards;}},ordinary={},ordinaryButton={},reads=[];
 const document={documentElement:{dataset:{theme:'dark',themeChoice:'dark'}},querySelector(selector){const elements={'#room-tabs-panel':panel,'.room-tabs-list':list,'#website-dialog':ordinary,'#website-dialog button':ordinaryButton};assert.ok(Object.hasOwn(elements,selector));return elements[selector];}};
 const getComputedStyle=node=>{reads.push(node===panel?'panel':node===list?'list':node===ordinary?'ordinary':node===ordinaryButton?'ordinary-button':'control-'+controls.indexOf(node));assert.ok([panel,list,ordinary,ordinaryButton].includes(node)||controls.includes(node));return node===list?{overflowY:'auto'}:{backgroundColor:color,backgroundImage:'none',opacity,borderRadius:'17px',backdropFilter:node===panel?backdrop:node===ordinary?'blur(22px) saturate(1.15)':node===ordinaryButton?'blur(14px) saturate(1.15)':controlBackdrop,getPropertyValue(name){assert.equal(name,'-webkit-backdrop-filter');return node===panel?prefixedValue:node===ordinaryButton?(prefixed?'blur(14px) saturate(1.15)':''):controlPrefixedValue;}};};
 const CSS={supports(name,value){assert.equal(name,'-webkit-backdrop-filter');assert.equal(value,'none');return prefixed;}};
 const api=vm.runInNewContext(source.slice(begin,end)+'\n({drawerReadback,assertDrawer})',{document,getComputedStyle,CSS,assert});
 return{api,reads,controls,environment:{document,getComputedStyle,CSS}};
}

test('installed drawer readback records actual computed paint and unsupported prefixed properties without normalizing them',()=>{
 for(const color of ['rgb(255, 255, 255)','rgb(25, 33, 46)','rgb(34, 42, 61)'])for(const prefixed of [false,true]){
  const f=drawerSurfaceFixture({color,prefixed}),row=f.api.drawerReadback();f.api.assertDrawer(row);
  assert.equal(row.surface.backgroundColor,color);assert.equal(row.surface.webkitBackdropFilterSupported,prefixed);assert.equal(row.surface.webkitBackdropFilter,prefixed?'none':'');assert.deepEqual(f.reads,['panel','list',...f.controls.map((_,i)=>'control-'+i)]);assert.equal(row.controls.items.length,3+3*12);assert.equal(row.controls.items.at(-3).rowId,'11');assert.equal(row.controls.items.at(-3).bounds.y,992,'Offscreen controls are observed too');
 }
 const entering=drawerSurfaceFixture({opacity:'0.25'}),row=entering.api.drawerReadback();entering.api.assertDrawer(row);assert.equal(row.surface.opacity,'0.25','Passive paint proof preserves the existing opening animation');
});

test('drawer control guard refuses the remaining generic button blur and incomplete or foreign control receipts',()=>{
 for(const options of [{controlBackdrop:'blur(14px) saturate(1.15)'},{prefixed:true,controlPrefixedValue:'blur(14px)'},{prefixed:false,controlPrefixedValue:'none'}]){const f=drawerSurfaceFixture(options);assert.throws(()=>f.api.assertDrawer(f.api.drawerReadback()));}
 const f=drawerSurfaceFixture(),original=f.api.drawerReadback();
 for(const change of [row=>delete row.controls,row=>row.controls.items.pop(),row=>row.controls.items[0].index=false,row=>row.controls.items[5].rowId='foreign',row=>row.controls.items[3].kind='close',row=>row.controls.webkitBackdropFilterSupported=0,row=>row.controls.items[3].bounds.right+=1,row=>row.controls.items[3].bounds.x=-10,row=>row.controls.items[5].bounds.y+=1]){const row=JSON.parse(JSON.stringify(original));change(row);assert.throws(()=>f.api.assertDrawer(row));}
});

test('only Darwin opaque drawer controls override the shared button material',()=>{
 const fs=require('node:fs'),path=require('node:path'),css=fs.readFileSync(path.join(__dirname,'mouse/room-tabs.css'),'utf8'),shared=fs.readFileSync(path.join(__dirname,'mouse/mac-polish.css'),'utf8');
 const rule=css.match(/:root\[data-platform=darwin\] #room-tabs-panel :is\(button,select\)\{([^}]+)\}/);assert.ok(rule);assert.equal(rule[1],'backdrop-filter:none;-webkit-backdrop-filter:none');
 assert.match(shared,/button,select\{[^}]*backdrop-filter:blur\(14px\) saturate\(1\.15\);-webkit-backdrop-filter:blur\(14px\) saturate\(1\.15\)/);assert.match(shared,/dialog\{[^}]*backdrop-filter:blur\(22px\) saturate\(1\.15\)/);
});

test('existing renderer appearance probe observes every drawer control and retains the ordinary button material',async()=>{
 const fs=require('node:fs'),path=require('node:path'),source=fs.readFileSync(path.join(__dirname,'../tools/mouse-room-tabs-ui-check.cjs'),'utf8'),begin=source.indexOf('async function drawerSurfaceReadback(page,expectedIds){'),end=source.indexOf('\nasync function drawerScrollReadback',begin);assert.ok(begin>=0&&end>begin);const expectedIds=Array.from({length:12},(_,i)=>String(i));
 for(const prefixed of [false,true]){const f=drawerSurfaceFixture({prefixed}),read=vm.runInNewContext(source.slice(begin,end)+'\ndrawerSurfaceReadback',{...f.environment,assert}),value=await read({evaluate:async fn=>fn()},expectedIds);assert.equal(value.controls.items.length,39);assert.equal(value.ordinaryButtonBackdrop,'blur(14px) saturate(1.15)');assert.equal(f.reads.filter(name=>name.startsWith('control-')).length,39);}
 for(const options of [{controlBackdrop:'blur(14px) saturate(1.15)'},{prefixed:0}]){const f=drawerSurfaceFixture(options),read=vm.runInNewContext(source.slice(begin,end)+'\ndrawerSurfaceReadback',{...f.environment,assert});await assert.rejects(()=>read({evaluate:async fn=>fn()},expectedIds));}
 const f=drawerSurfaceFixture(),read=vm.runInNewContext(source.slice(begin,end)+'\ndrawerSurfaceReadback',{...f.environment,assert});for(const ids of [[],expectedIds.slice(1),expectedIds.map(id=>id==='0'?'foreign':id)])await assert.rejects(()=>read({evaluate:async fn=>fn()},ids));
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

function installedRoomCloseFixture(change={}){
 const fs=require('node:fs'),path=require('node:path'),Order=require('./mouse/mouse-613-ui.js'),source=fs.readFileSync(path.join(__dirname,'mouse-665-ui-smoke.cjs'),'utf8');
 const begin=source.indexOf('const added=await state()'),end=source.indexOf("await click('#room-tabs-close');await until(()=>js('!document.querySelector(\"#room-tabs-panel\").open'),'close outside drawer after removal');",begin);
 assert.ok(begin>=0&&end>begin);
 const first='11111111-1111-4111-8111-111111111111',second='22222222-2222-4222-8222-222222222222',outside='33333333-3333-4333-8333-333333333333',fresh='44444444-4444-4444-8444-444444444444',ids=[first,second,outside];
 const m={desktopId:'desk-3',tree:L.preset(2),slots:{p1:first,p2:second},pinnedPanes:{},active:'p1',classicTabId:'',tabOrder:[...ids],state:{desktopId:'desk-3',tabs:ids.map(id=>({id,lane:'main'}))}};
 const state=()=>({layout:{tree:structuredClone(m.tree),slots:{...m.slots},active:m.active,pins:{...m.pinnedPanes}},desktopId:m.desktopId,ids:m.state.tabs.map(tab=>tab.id).sort(),order:[...m.tabOrder],classic:m.classicTabId,count:Room.partition(m,L,Order.ordered(m.state.tabs,m.tabOrder)).outside.length,header:Order.headerTabs(m,L,Order.ordered(m.state.tabs,m.tabOrder),true).tabs.map(tab=>tab.id)});
 const before=state();m.state.tabs.push({id:fresh,lane:'main'});const placement=Room.newPlacement(m,L,fresh,{width:1024,height:570,gap:8});assert.ok(placement);
 m.tree=placement.tree;m.slots=placement.slots;m.active=placement.active;m.classicTabId=fresh;
 m.tabOrder=Order.insertAtRoomBoundary(m.state.tabs,m.tabOrder,fresh,L.leaves(m.tree).map(pane=>m.slots[pane]));
 assert.deepEqual(m.tabOrder,[first,second,fresh,outside],'Use the real product boundary insertion, which puts the retained outside tab last');
 if(change.classic)m.classicTabId=change.classic==='old'?outside:change.classic;
 if(change.lost)m.state.tabs=m.state.tabs.filter(tab=>tab.id!==outside);
 if(change.extra)m.state.tabs.push({id:'55555555-5555-4555-8555-555555555555',lane:'main'});
 const browser={tabs:new Map(m.state.tabs.map(tab=>[tab.id,tab]))},closed=[],calls=[];let opened=false;
 const rows=()=>Room.partition(m,L,Order.ordered(m.state.tabs,m.tabOrder)).outside.map(tab=>{const row={dataset:{tab:tab.id}};row.close={closest:()=>row};return row;});
 const document={querySelectorAll(selector){
  if(selector==='#room-tabs-panel .room-tab-row:last-child')return rows().slice(-1);
  const id=/\[data-tab=("(?:\\.|[^"])*")\]/.exec(selector);assert.ok(id,selector);if(change.missing)return[];
  return rows().filter(row=>row.dataset.tab===(change.foreign?outside:JSON.parse(id[1]))).map(row=>selector.endsWith('[data-room-tab-close]')?row.close:row);
 },querySelector(selector){if(selector==='#room-tabs-button')return{dataset:{count:String(state().count)}};return this.querySelectorAll(selector)[0]||null;}};
 const context=vm.createContext({m,L,document,before,state,browser,config:{outsideId:outside},desktopService:{bank:{members:Object.fromEntries(m.state.tabs.map(tab=>[tab.id,'desk-3']))}},tab:id=>m.state.tabs.find(tab=>tab.id===id),reconcile(){},renderTree(){},save(){},applySide(){},restorePane(){assert.fail('No fullscreen fixture')},assert:{...assert,deepEqual:(a,b,message)=>assert.deepEqual(structuredClone(a),structuredClone(b),message)},
  open:async()=>{opened=true;calls.push('open');},
  click:async selector=>{calls.push(selector);if(selector==='#return-to-grid'){m.classicTabId='';return;}assert.equal(opened,true);const matches=document.querySelectorAll(selector);assert.equal(matches.length,1);const id=matches[0].closest('.room-tab-row').dataset.tab;closed.push(id);browser.tabs.delete(id);m.state.tabs=m.state.tabs.filter(tab=>tab.id!==id);m.tabOrder=m.tabOrder.filter(tab=>tab!==id);},
  until:async(read,label)=>{const value=await read();assert.ok(value,label);return value;}
 });
 context.js=code=>vm.runInContext(code,context);
 const browserSource=fs.readFileSync(path.join(__dirname,'mouse/browser.js'),'utf8'),layout=browserSource.split('\n').find(line=>line.startsWith(' function changeLayout('));assert.ok(layout);
 vm.runInContext(layout+'\nglobalThis.MouseTest={model:m,changeLayout};',context);
 return{run:()=>vm.runInContext('(async()=>{'+source.slice(begin,end)+'})()',context),before,state,closed,calls,fresh,outside};
}

test('installed room close follows the new live ID instead of the last outside row',async()=>{
 const f=installedRoomCloseFixture();await f.run();assert.deepEqual(f.closed,[f.fresh]);assert.ok(f.state().ids.includes(f.outside));assert.deepEqual(f.state().ids,f.before.ids);
 assert.equal(f.calls.at(-1),'#room-tabs-panel .room-tab-row[data-tab="'+f.fresh+'"] [data-room-tab-close]');
 for(const change of [{classic:'old'},{lost:true},{extra:true},{missing:true},{foreign:true}]){
  const invalid=installedRoomCloseFixture(change);await assert.rejects(invalid.run());assert.deepEqual(invalid.closed,[],'Invalid identity or row must be refused before the real close input');
 }
});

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
