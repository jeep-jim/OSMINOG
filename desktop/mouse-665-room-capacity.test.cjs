'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const L=require('./mouse/layout.js'),Room=require('./mouse/room-tabs.js'),Appearance=require('./mouse/appearance.js'),TabOrder=require('./mouse/mouse-613-ui.js');
const source=fs.readFileSync('mouse/browser.js','utf8'),clone=value=>structuredClone(value),turn=()=>new Promise(resolve=>setImmediate(resolve));
function model(placed=0,outside=0,panes=Math.max(1,placed)){
 const tabs=Array.from({length:placed+outside},(_,i)=>({id:'old-'+i,lane:'main',url:'https://owned.test/'+i,draft:'retained draft '+i,webContentsId:i+100}));
 return{desktopId:'desk-3',tree:L.preset(panes),slots:Object.fromEntries(L.leaves(L.preset(panes)).map((pane,i)=>[pane,i<placed?tabs[i].id:''])),pinnedPanes:{},active:'p1',classicTabId:'',ready:true,switching:false,state:{desktopId:'desk-3',tabs,snapshot:{epoch:'owned-room',revision:1}}};
}
const size={width:1200,height:800,gap:6};
const add=(m,id)=>m.state.tabs.push({id,lane:'main',url:'mouse://start',internal:true});

test('new placement at zero in/eight outside fills only the new tab and is pure',()=>{
 const m=model(0,8);add(m,'new');const before=clone(m),next=Room.newPlacement(m,L,'new',size);
 assert.deepEqual(next,{tree:{id:'p1'},slots:{p1:'new'},active:'p1'});assert.deepEqual(m,before);
 assert.deepEqual(Room.partition({...m,...next},L,m.state.tabs).outside.map(tab=>tab.id),before.state.tabs.slice(0,8).map(tab=>tab.id));
});
test('automatic placement grows one through twelve and the thirteenth stays outside',()=>{
 const m=model();
 for(let i=1;i<=13;i++){
  const id='new-'+i;add(m,id);const before=clone(m),next=Room.newPlacement(m,L,id,size);
  if(i===13){assert.equal(next,null);assert.deepEqual(m,before);continue;}
  assert.ok(next);Object.assign(m,next);assert.equal(L.leaves(m.tree).length,i);assert.equal(Object.values(m.slots).filter(Boolean).length,i);assert.equal(m.slots[m.active],id);
  assert.deepEqual(Object.values(m.slots).sort(),Array.from({length:i},(_,n)=>'new-'+(n+1)).sort());
 }
 assert.equal(Room.partition(m,L,m.state.tabs).outside[0].id,'new-13');
});
test('split uses the largest actual unpinned leaf, not the current tiny classic selection',()=>{
 const m=model(2);m.tree={axis:'x',ratio:.8,a:{id:'p1'},b:{id:'p2'}};m.active='p2';m.classicTabId='old-1';add(m,'new');
 const next=Room.newPlacement(m,L,'new',size),expected=L.split(m.tree,'p1','x');
 assert.deepEqual(next.tree,expected.tree);assert.deepEqual(next.slots,{...m.slots,[expected.id]:'new'});
 m.pinnedPanes={p1:m.slots.p1};const pinned=Room.newPlacement(m,L,'new',size);
 assert.deepEqual(pinned.tree,L.split(m.tree,'p2','y').tree);assert.equal(L.preservesPins(m,pinned),true);
 const old=L.pixelLayout(m.tree,size.width,size.height,size.gap).panes.find(p=>p.id==='p1');
 assert.deepEqual(L.pixelLayout(pinned.tree,size.width,size.height,size.gap).panes.find(p=>p.id==='p1'),old);
 m.pinnedPanes.p2=m.slots.p2;assert.equal(Room.newPlacement(m,L,'new',size),null);
});
test('an empty twelfth pane fills without another split; an empty pin stays empty',()=>{
 const m=model(11,8,12);add(m,'new');const next=Room.newPlacement(m,L,'new',size);
 assert.deepEqual(next.tree,m.tree);assert.deepEqual(next.slots,{...m.slots,p12:'new'});
 m.pinnedPanes={p12:''};assert.equal(Room.newPlacement(m,L,'new',size),null);
});
test('automatic placement rejects stale/side/missing or already placed tabs and invalid split dimensions',()=>{
 const m=model(1);assert.equal(Room.newPlacement(m,L,'old-0',size),null);assert.equal(Room.newPlacement(m,L,'missing',size),null);
 m.state.tabs.push({id:'side',lane:'side'});assert.equal(Room.newPlacement(m,L,'side',size),null);
 add(m,'new');m.state.desktopId='desk-4';assert.equal(Room.newPlacement(m,L,'new',size),null);m.state.desktopId='desk-3';
 for(const dimensions of [{width:0,height:800},{width:NaN,height:800},{width:1200,height:0}])assert.throws(()=>Room.newPlacement(m,L,'new',dimensions),/размер|dimension|pixel/i);
});

function section(start,end){const from=source.indexOf(start),to=source.indexOf(end,from+start.length);assert.ok(from>=0&&to>from,start);return source.slice(from,to);}
function deferred(){let resolve;return{promise:new Promise(done=>{resolve=done;}),resolve:value=>resolve(value)};}
function renderer({placed=0,outside=8,panes=Math.max(1,placed),classic=false,preview}={}){
 const m=model(placed,outside,panes);if(classic)m.classicTabId=m.state.tabs.at(-1)?.id||'';
 const requests=[],opens=[],renders=[],saves=[],nativeTabs=[...m.state.tabs];let revision=1,api;
 const state=()=>({desktopId:m.desktopId,tabs:[...nativeTabs],snapshot:{epoch:'owned-room',revision:++revision}});
 const N={browser:async(action,args)=>{
  requests.push({action,args});if(action==='open'){const gate=deferred(),id='new-'+(opens.length+1),desk=m.desktopId;nativeTabs.push({id,lane:'main',url:args.url,internal:true,webContentsId:1000+opens.length});opens.push({id,desk,...gate});api.stateReceiver.refresh(state(),desk);return gate.promise;}
  if(action==='state')return state();throw Error('Unexpected '+action);
 },window:async()=>true};
 const text=section(' function createStateReceiver(','\n const settingsOverlay')+'\n'+section(' function placementPane(','\n function setActive')+'\n'+section(' async function showClassic(','\n function returnToGrid')+'\n'+section(' async function openPage(','\n async function navigateStart')+'\nstateReceiver.init(m.state,m.desktopId);return{openPage,stateReceiver};';
 api=new Function('m','N','L','MouseRoomTabs','MouseAppearance','$','tab','renderTree','renderTabs','applySide','save','setStatus','rememberClassicPreview','restorePane','deskSwitch','MouseTabOrder','roomTabsUI',text)(
  m,N,L,Room,Appearance,selector=>{assert.equal(selector,'#stage');return{getBoundingClientRect:()=>size};},id=>m.state.tabs.find(t=>t.id===id),
  ()=>renders.push({kind:'tree',classic:m.classicTabId,order:clone(m.tabOrder)}),()=>renders.push({kind:'tabs',classic:m.classicTabId,order:clone(m.tabOrder)}),()=>{},reason=>saves.push({reason,slots:clone(m.slots),order:clone(m.tabOrder)}),()=>{},preview||(()=>Promise.resolve()),()=>{m.focusAI=false;m.focusPane='';},Promise.resolve(),TabOrder,{});
 return{...api,m,requests,opens,renders,saves,nativeTabs,resolve(index){const value=opens[index];value.resolve({id:value.id});}};
}

test('ordinary + from classic or grid fills the room and shows only the new classic tab',async()=>{
 for(const classic of [false,true]){
  const f=renderer({classic}),old=[...f.m.state.tabs],before=clone(old),pending=f.openPage('mouse://start');await turn();assert.equal(f.opens.length,1);f.resolve(0);await pending;
  assert.equal(f.m.classicTabId,'new-1');assert.deepEqual(f.m.slots,{p1:'new-1'});assert.equal(f.m.active,'p1');assert.equal(f.saves.length,1);
  assert.deepEqual(f.m.state.tabs.slice(0,8),before);for(let i=0;i<8;i++)assert.equal(f.m.state.tabs[i],old[i]);
  assert.deepEqual(Room.partition(f.m,L,f.m.state.tabs).outside.map(t=>t.id),before.map(t=>t.id));
  assert.equal(f.m.tabOrder[0],'new-1');assert.deepEqual(f.saves.at(-1).order,f.m.tabOrder);
 }
});
test('retained641 follows actual new-tab placement and rejects its historical unchanged-grid assertion',async()=>{
 const retained=require('./mouse-665-windows-retained-641-workspace-smoke.cjs').fixtures;
 for(const classic of [false,true]){
  const f=renderer({placed:2,outside:3,classic});
  const snapshot=()=>{const m=f.m,main=m.state.tabs.filter(t=>t.lane!=='side').map(t=>t.id).sort(),placed=Object.values(m.slots).filter(id=>main.includes(id)).sort();return clone({desktopId:m.desktopId,epoch:m.state.snapshot.epoch,tree:m.tree,slots:m.slots,pins:m.pinnedPanes,active:m.active,classic:m.classicTabId,ids:m.state.tabs.map(t=>t.id).sort(),main,placed,outside:main.filter(id=>!placed.includes(id)),count:main.length-placed.length,header:m.classicTabId?main:placed,view:m.classicTabId?'classic':'grid',home:!!m.classicTabId,workspace:size});};
  const grid=value=>clone({tree:value.tree,slots:value.slots,pinnedPanes:value.pins,desktopId:value.desktopId,active:value.active,classicTabId:value.classic,mode:value.view,returnVisible:!!value.classic,panes:value.classic?[{id:'p0',view:'classic'}]:L.leaves(value.tree).map(id=>({id,view:'grid'}))});
  const before=snapshot(),idsBefore=[...before.ids,'different-room-live-tab'].sort(),pending=f.openPage('mouse://start');await turn();f.resolve(0);await pending;
  const after=snapshot(),placement={before,after,idsBefore,idsAfter:[...idsBefore,'new-1'].sort()};
  assert.throws(()=>retained.sameGrid(grid(before),grid(after)),/Classic navigation preserves grid/,'The exact previous installed predicate rejects the real new production placement');
  retained.assertClassicNavigation('new-tab',grid(before),grid(after),placement);assert.equal(placement.result.placed,true);assert.equal(after.placed.length,3);assert.equal(after.outside.length,3);
  for(const change of [p=>p.after.slots.p1='new-1',p=>p.after.pins.p1='old-0',p=>p.after.epoch='another-owner',p=>p.idsAfter.pop(),p=>p.after.classic='old-0']){
   const bad=clone(placement);change(bad);assert.throws(()=>retained.assertClassicNavigation('new-tab',grid(before),grid(after),bad));
  }
  assert.throws(()=>retained.assertClassicNavigation('new-tab',grid(before),grid(after)),/actual room placement/);
  assert.throws(()=>retained.assertClassicNavigation('top-tab',grid(before),grid(after),placement));
 }
});

async function retainedSearchBoundary(ownerScope,{classic=false}={}){
 const vm=require('node:vm'),text=fs.readFileSync(require.resolve('./mouse-625-search-smoke.cjs'),'utf8'),module={exports:{}};
 new Function('require','module','exports',text)(id=>id==='electron'?{}:require(id),module,module.exports);
 const retained=module.exports,f=renderer({placed:1,outside:3,classic}),facts={},snapshot=()=>{
  const m=f.m,main=m.state.tabs.filter(t=>t.lane!=='side').map(t=>t.id).sort(),placed=Object.values(m.slots).filter(id=>main.includes(id)).sort();
  return clone({desktopId:m.desktopId,epoch:m.state.snapshot.epoch,tree:m.tree,slots:m.slots,pins:m.pinnedPanes,active:m.active,classic:m.classicTabId,ids:m.state.tabs.map(t=>t.id).sort(),main,placed,outside:main.filter(id=>!placed.includes(id)),count:main.length-placed.length,header:m.classicTabId?main:placed,view:m.classicTabId?'classic':'grid',home:!!m.classicTabId,workspace:size});
 },before=snapshot(),grid=value=>clone({tree:value.tree,slots:value.slots,active:value.active});
 const js=async code=>clone(vm.runInNewContext(code,{MouseTest:{model:f.m,paneTabId:pane=>pane==='p0'?f.m.classicTabId:f.m.slots[pane]},document:{querySelector(selector){assert.equal(selector,'.pane.active');return{dataset:{pane:f.m.classicTabId?'p0':f.m.active},querySelector(selector){assert.equal(selector,'.pane-address input');return{value:''};}};}}}));
 const home=async()=>{const pending=f.openPage('mouse://start');await turn();f.resolve(0);await pending;return f.m.classicTabId;};
 // Execute the installed driver's actual pre-submit boundary with its existing
 // room model and openPage. The home/address native event paths stay unchanged.
 const start=text.indexOf('async function submitBoth(engine,label){'),end=text.indexOf("  probe={route:'home',query};",start);assert.ok(start>0&&end>start);
 const prepare=new Function('js','home','picker','readRoom','ownerScope','searchPaneReadback','isRoomPlacementSearchOwner','searchGridBeforeSubmit','assert','token','privateMode','captures','facts',
  'return '+text.slice(start,end)+'return {grid,id};}')(
  js,home,async()=>{},async()=>snapshot(),ownerScope,retained.searchPaneReadback,retained.isRoomPlacementSearchOwner,retained.searchGridBeforeSubmit,assert,'owned-search',{current:null},[],facts);
 const result=await prepare('google','owned search'),after=snapshot();return{retained,before,after,grid,result,facts,ownerScope};
}

test('retained625 searches preserve the independently verified post-home Windows65 grid',async()=>{
 for(const classic of [false,true]){
  const f=await retainedSearchBoundary({platform:'win32',version:'6.0.65'},{classic}),{retained,before,after,grid,result,facts,ownerScope}=f;
  const selected=url=>({pane:'p0',id:result.id,classicTabId:result.id,url,grid:grid(after)});
  assert.equal(after.active,'p2');assert.equal(after.slots.p2,result.id);assert.equal(L.leaves(after.tree).length,2);
  assert.throws(()=>retained.assertSearchPane(selected('http://127.0.0.1/home'),result.id,grid(before),'http://127.0.0.1/home'),/preserve the saved grid/,'The original pre-home comparison rejects legitimate actual new-tab placement');
  // On the exact parent this call fails with the native failure's original
  // unchanged-grid assertion, rather than merely a missing new helper export.
  for(const route of ['home','address']){
   const url='http://127.0.0.1/'+route,state=selected(url);retained.assertSearchPane(state,result.id,result.grid,url);
   for(const mutate of [v=>v.grid.tree.ratio=.7,v=>v.grid.slots.p1=result.id,v=>v.grid.active='p1',v=>v.id='old-0',v=>v.classicTabId='old-0',v=>v.pane='p2',v=>v.url+='-other']){
    const bad=clone(state);mutate(bad);assert.throws(()=>retained.assertSearchPane(bad,result.id,result.grid,url),'Search must not change its grid, selection or actual destination');
   }
  }
  assert.deepEqual(result.grid,grid(after));assert.equal(facts.currentWindows65HomePlacements.length,1);
  const proof=facts.currentWindows65HomePlacements[0];assert.deepEqual(proof.before,before);assert.deepEqual(proof.after,after);assert.deepEqual(proof.result,{placed:true,pane:'p2'});
  for(const mutate of [p=>p.after.tree.ratio=.7,p=>p.after.slots.p1=result.id,p=>p.after.active='p1',p=>p.after.pins.p1='old-0',p=>p.after.epoch='foreign',p=>p.after.ids.push('extra'),p=>p.before.active='p2',p=>p.beforeSubmit.grid.slots.p1=result.id]){
   const bad=clone(proof);mutate(bad);assert.throws(()=>retained.searchGridBeforeSubmit(ownerScope,grid(before),result.id,bad.beforeSubmit,bad),'Opening must obey the existing exact room-placement contract');
  }
  assert.throws(()=>retained.searchGridBeforeSubmit(ownerScope,grid(before),result.id,proof.beforeSubmit,null),/actual native new-tab placement/);
 }
});

test('retained625 keeps its legacy pre-home grid contract outside exact Windows65',async()=>{
 for(const owner of [{platform:'win32',version:'6.0.64'},{platform:'darwin',version:'6.0.65'},{platform:'win32',version:'6.0.650'}]){
  const {retained,before,after,grid,result,facts}=await retainedSearchBoundary(owner);
  assert.deepEqual(result.grid,grid(before));assert.equal(facts.currentWindows65HomePlacements,undefined);
  assert.throws(()=>retained.assertSearchPane({pane:'p0',id:result.id,classicTabId:result.id,url:'owned',grid:grid(after)},result.id,result.grid,'owned'),/preserve the saved grid/);
 }
});
test('new tabs sit beside the room boundary on either side, including late outside replies',async()=>{
 for(const placed of [11,12]){
  const f=renderer({placed,outside:8,classic:true}),before=f.m.state.tabs.map(tab=>tab.id),pending=f.openPage('mouse://start');await turn();f.resolve(0);await pending;
  const header=TabOrder.headerTabs(f.m,L,TabOrder.ordered(f.m.state.tabs,f.m.tabOrder),true),boundary=header.placedIds.length;
  assert.equal(header.tabs[placed===11?boundary-1:boundary].id,'new-1');assert.deepEqual(f.m.tabOrder.filter(id=>id!=='new-1'),before);
  assert.deepEqual(f.saves.at(-1).order,f.m.tabOrder);assert.equal(L.leaves(f.m.tree).length,12);
 }
 const f=renderer({placed:12,outside:8,classic:true}),before=f.m.state.tabs.map(tab=>tab.id),pending=[f.openPage('mouse://start'),f.openPage('mouse://start')];await turn();
 f.resolve(1);await pending[1];f.resolve(0);await pending[0];
 assert.equal(f.m.classicTabId,'new-2');assert.equal(f.m.tabOrder[12],'new-1');assert.deepEqual(f.m.tabOrder.filter(id=>!id.startsWith('new-')),before);
 assert.equal(f.renders.at(-1).kind,'tabs');assert.deepEqual(f.renders.at(-1).order,f.m.tabOrder);assert.deepEqual(f.saves.at(-1).order,f.m.tabOrder);assert.equal(L.leaves(f.m.tree).length,12);
});
test('rapid + requests all create/place their tab even when responses finish out of order',async()=>{
 const f=renderer({placed:1,outside:8,classic:true});f.m.pinnedPanes={p1:'old-0'};f.m.tree=L.preset(2);f.m.slots.p2='';
 const before=clone(f.m),pending=Array.from({length:5},()=>f.openPage('mouse://start'));await turn();assert.equal(f.opens.length,5);
 for(const index of [4,1,0,3,2]){f.resolve(index);await pending[index];}
 assert.equal(f.m.classicTabId,'new-5');assert.equal(f.m.slots[f.m.active],'new-5');assert.equal(f.saves.length,5);
 assert.equal(L.preservesPins(before,f.m),true);assert.deepEqual(Object.values(f.m.slots).filter(id=>id.startsWith('new-')).sort(),['new-1','new-2','new-3','new-4','new-5']);
 assert.deepEqual(Room.partition(f.m,L,f.m.state.tabs).outside.map(t=>t.id),before.state.tabs.slice(1).map(t=>t.id));
});
test('a later view change prevents stale focus but does not lose a newly created room placement',async()=>{
 const f=renderer({placed:1,outside:1}),pending=f.openPage('mouse://start');await turn();f.m.viewRequest++;f.m.classicTabId='old-1';const active=f.m.active;f.resolve(0);await pending;
 assert.equal(f.m.classicTabId,'old-1');assert.equal(f.m.active,active);assert.ok(Object.values(f.m.slots).includes('new-1'));assert.equal(f.saves.length,1);
});
test('room and snapshot changes refuse stale placement without touching another room',async()=>{
 for(const kind of ['room','epoch']){
  const f=renderer({placed:1}),pending=f.openPage('mouse://start');await turn();
  if(kind==='room'){f.m.desktopId='desk-4';f.m.state.desktopId='desk-4';}else f.m.state.snapshot.epoch='another-profile';
  const before=clone({tree:f.m.tree,slots:f.m.slots,active:f.m.active,classic:f.m.classicTabId});f.resolve(0);const result=await pending;
  assert.equal(result.id,'new-1');assert.deepEqual({tree:f.m.tree,slots:f.m.slots,active:f.m.active,classic:f.m.classicTabId},before);assert.equal(f.saves.length,0);assert.equal(f.opens[0].desk,'desk-3');
 }
 const waiting=deferred(),f=renderer({preview:()=>waiting.promise}),pending=f.openPage('mouse://start');await turn();f.m.desktopId='desk-4';f.m.state.desktopId='desk-4';waiting.resolve();assert.equal(await pending,null);assert.equal(f.opens.length,0);
});
test('explicit pane replacement and explicit classic p0 keep their previous semantics',async()=>{
 for(const pane of ['p1','p0']){
  const f=renderer({placed:1,outside:1}),tree=clone(f.m.tree),pending=f.openPage('mouse://start',pane);await turn();f.resolve(0);await pending;
  assert.deepEqual(f.m.tree,tree);assert.equal(f.m.slots.p1,pane==='p1'?'new-1':'old-0');assert.equal(f.m.classicTabId,pane==='p0'?'new-1':'');assert.ok(f.m.state.tabs.some(t=>t.id==='old-0'));
 }
 for(const pane of ['p1','p0']){
  const gate=deferred(),f=renderer({placed:1,preview:()=>gate.promise}),pending=f.openPage('mouse://start',pane);await turn();f.m.viewRequest++;gate.resolve();
  assert.equal(await pending,null);assert.equal(f.opens.length,0,'A cancelled explicit pane request must retain its old pre-creation guard');
 }
});

test('delayed renderer host replies preserve creation-room ownership and real captured reply order',async()=>{
 const {RoomHost}=require('../tools/mouse-room-tabs-ui-check.cjs'),host=new RoomHost({placed:0,panes:1,extra:8});host.holdOpens=true;
 const pending=Array.from({length:3},()=>host.invoke('browser',{action:'open',payload:{url:'mouse://start',lane:'main'}}));
 assert.equal(host.pendingOpens.length,3);const created=host.pendingOpens.map(row=>row.id);
 host.bank.select('desk-4');for(const index of [2,0,1])host.pendingOpens[index].resolve();
 const replies=await Promise.all(pending);assert.deepEqual(replies.map(reply=>reply.value.id),created);
 assert.ok(replies.every(reply=>reply.state.desktopId==='desk-3'));assert.ok(created.every(id=>host.bank.members[id]==='desk-3'));
 assert.equal(host.state().tabs.some(tab=>created.includes(tab.id)),false);assert.equal(host.tabs.filter(tab=>created.includes(tab.id)).length,3);
});

// Actual Windows shortcut delivery is checked by the Windows65 capacity helper
// and its platform-specific regression, not by the Mac Cmd+T addon.

async function installedStartOwnership(){
 const vm=require('node:vm'),module={exports:{}},pages=Array.from({length:3},(_,i)=>({id:'retained-'+i,lane:'main',url:'http://127.0.0.1/owned-'+i,view:{webContents:{id:100+i}}}));
 let saved={},desk='desk-3',epoch='owned-start-map',revision=0;const native=new Map(pages.map(page=>[page.id,page]));
 const browser={tabs:native,state:()=>({desktopId:desk,snapshot:{epoch,revision:++revision},tabs:pages.map(({id,lane,url})=>({id,lane,url}))}),save:async()=>{},command:async()=>{throw Error('Original native pages must not be closed');},emit(){}};
 // Execute the real start-page owner. Only Electron/IPC/persistence are fixtures;
 // its internal Map, browser.state/open/close wrappers and persisted IDs are real.
 vm.runInNewContext(fs.readFileSync(require.resolve('./mouse-start.cjs'),'utf8'),{module,exports:module.exports,require:id=>id==='electron'?{nativeImage:{}}:require(id)});
 const service=await module.exports.install({app:{getPath:()=>'/tmp/mouse665-capacity-start-unit'},win:{isDestroyed:()=>false,webContents:{send(){}}},browser,
  store:{get:async()=>saved,set:async value=>{saved=structuredClone(value);}},libraryService:{library:{},search:{}},ipcMain:{handle(){}},trusted(){}});
 return{browser,service,pages,original:{ids:pages.map(p=>p.id),desktopId:desk,epoch},saved:()=>saved,room(value){desk=value;},epoch(value){epoch=value;}};
}

test('capacity cleanup closes all twenty internal start fixtures absent from the native WebContents map',async()=>{
 const {closeCreatedTabs}=require('./mouse-665-room-capacity-smoke.cjs').fixtures,f=await installedStartOwnership(),created=new Set(),actions=[];
 for(let i=0;i<5;i++)created.add((await f.browser.command('open',{url:'mouse://start'})).id);
 for(let i=0;i<16;i++){const id=(await f.browser.command('open',{url:'mouse://start'})).id;created.add(id);actions.push(id);}
 assert.equal(f.browser.tabs.has(actions[11]),false);assert.equal(f.browser.state().tabs.some(tab=>tab.id===actions[11]),true,'The twelfth logical tab is still open without a native WebContents entry');
 await f.browser.command('close',{id:actions[11]});
 assert.equal(f.browser.state().tabs.some(tab=>tab.id===actions[11]),false);
 assert.equal(f.browser.tabs.size,3);assert.equal(f.browser.state().tabs.length,23);assert.equal(f.service.tabs.size,20);assert.equal(f.saved().quadroStartTabs.length,20);
 assert.equal([...created].filter(id=>f.browser.tabs.has(id)).length,0,'The old native-only guard skips every remaining internal fixture');
 const closed=[];await closeCreatedTabs({browser:f.browser,created,original:f.original,close:async id=>{closed.push(id);await f.browser.command('close',{id});}});
 assert.equal(closed.length,20);assert.deepEqual(closed.slice().sort(),[...created].filter(id=>id!==actions[11]).sort());
 assert.deepEqual(Array.from(f.browser.state().tabs,tab=>tab.id),f.original.ids);assert.equal(f.service.tabs.size,0);assert.equal(f.saved().quadroStartTabs.length,0);
 assert.deepEqual([...f.browser.tabs.keys()],f.original.ids);for(const page of f.pages)assert.equal(f.browser.tabs.get(page.id),page);
});

test('capacity cleanup refuses original IDs and a changed room or profile before closing anything',async()=>{
 const {closeCreatedTabs}=require('./mouse-665-room-capacity-smoke.cjs').fixtures;
 for(const kind of ['original','room','epoch']){
  const f=await installedStartOwnership(),id=(await f.browser.command('open',{url:'mouse://start'})).id,created=new Set([id]);let calls=0;
  if(kind==='original')created.add(f.original.ids[0]);else if(kind==='room')f.room('desk-4');else f.epoch('another-profile');
  await assert.rejects(closeCreatedTabs({browser:f.browser,created,original:f.original,close:async()=>{calls++;}}),assert.AssertionError);
  assert.equal(calls,0);assert.equal(f.service.tabs.has(id),true);assert.equal(f.browser.tabs.size,3);
 }
});

test('capacity cleanup rejects an acknowledged close that leaves its logical start tab present',async()=>{
 const {closeCreatedTabs}=require('./mouse-665-room-capacity-smoke.cjs').fixtures,f=await installedStartOwnership(),id=(await f.browser.command('open',{url:'mouse://start'})).id;let calls=0;
 await assert.rejects(closeCreatedTabs({browser:f.browser,created:new Set([id]),original:f.original,close:async()=>{calls++;return true;}}),/must be closed through its ordinary desktop action/);
 assert.equal(calls,1);assert.equal(f.service.tabs.has(id),true);assert.equal(f.browser.tabs.size,3);
});
