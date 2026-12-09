'use strict';
// The OS boundary below is a declared stub. These tests exercise the actual
// wrapper/placement contract and never produce an installed-native receipt.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{EventEmitter}=require('node:events');
const {postNewTabShortcut,assertTransition}=require('./mouse-665-windows-room-capacity-smoke.cjs').fixtures;
const L=require('./mouse/layout.js'),Room=require('./mouse/room-tabs.js');

function shortcutFixture({events=['new-tab'],posted=true,delayed=false}={}){
 let clock=1000,listener,unsubscribed=0,polls=0,focused=false;const calls=[],ledger=[],queue=[];
 const wc=Object.assign(new EventEmitter(),{id:99,focus(){focused=true;},isFocused(){return focused;}});
 const win={webContents:wc,show(){},focus(){},isFocused(){return true;}};
 const scope=vm.createContext({Date:{now:()=>++clock},MouseNative:{onMenu(callback){listener=callback;return()=>{listener=null;unsubscribed++;};}}});
 const js=async code=>vm.runInContext(code,scope);
 const until=async check=>{for(let i=0;i<4;i++){polls++;const value=await check();if(value)return value;queue.shift()?.();}throw Error('existing poll deadline');};
 const nativeInput={testKey(chord){calls.push(chord);const deliver=()=>{for(const name of events)listener?.(name);};if(posted){if(delayed)queue.push(deliver);else deliver();}return posted;}};
 return{args:{win,nativeInput,js,until,ledger,now:()=>++clock,pid:4242},calls,ledger,wc,scope,stats:()=>({unsubscribed,polls})};
}

test('Windows shortcut posts literal Ctrl+T once and observes the ordinary menu even without renderer keydown',async()=>{
 const fixture=shortcutFixture(),row=await postNewTabShortcut(fixture.args);
 assert.deepEqual(fixture.calls,['CTRL+T']);assert.equal(row.source,'User32');assert.equal(row.chord,'CTRL+T');assert.equal(row.pid,4242);assert.equal(row.webContentsId,99);
 assert.equal(row.menu.length,1);assert.equal(row.menu[0].name,'new-tab');assert.deepEqual(row.nativeEvents,[]);assert.equal(row.posted,true);assert.ok(row.observedAt>=row.menu[0].at);
 assert.equal(fixture.ledger[0],row);assert.equal(fixture.wc.listenerCount('before-input-event'),0);assert.equal(fixture.stats().unsubscribed,1);
 assert.equal(vm.runInContext('typeof __mouse665CapacityMenu',fixture.scope),'undefined');
});

test('one posted shortcut waits for its asynchronous menu delivery without another input or command',async()=>{
 const fixture=shortcutFixture({delayed:true}),row=await postNewTabShortcut(fixture.args);
 assert.deepEqual(fixture.calls,['CTRL+T']);assert.equal(row.menu.length,1);assert.ok(fixture.stats().polls>=3);
});

test('native refusal, missing menu, a foreign action or duplicate menu cannot pass and always detach observers',async()=>{
 for(const config of [{posted:false},{events:[]},{events:['next-desktop']},{events:['new-tab','new-tab']}]){
  const fixture=shortcutFixture(config);await assert.rejects(postNewTabShortcut(fixture.args));
  assert.deepEqual(fixture.calls,['CTRL+T']);assert.equal(fixture.ledger.length,1);assert.equal(fixture.wc.listenerCount('before-input-event'),0);assert.equal(fixture.stats().unsubscribed,1);
 }
});

function placementFixture(){
 const model={desktopId:'desk-3',state:{desktopId:'desk-3',tabs:['old-a','old-b','old-c'].map(id=>({id,lane:'main'}))},tree:{id:'p1'},slots:{p1:''},pinnedPanes:{},active:'p1',classicTabId:''};
 const workspace={width:1200,height:800,gap:6};
 const read=()=>{const main=model.state.tabs.map(row=>row.id).sort(),placed=Object.values(model.slots).filter(Boolean).sort();return structuredClone({desktopId:model.desktopId,epoch:'owned-epoch',tree:model.tree,slots:model.slots,pins:model.pinnedPanes,active:model.active,classic:model.classicTabId,ids:main,main,placed,outside:main.filter(id=>!placed.includes(id)),count:main.length-placed.length,header:model.classicTabId?main:placed,view:model.classicTabId?'classic':'grid',home:!!model.classicTabId,workspace});};
 return{model,workspace,read,open(id){const before=read();model.state.tabs.push({id,lane:'main'});const next=Room.newPlacement(model,L,id,workspace);if(next)Object.assign(model,next);model.classicTabId=id;const after=read();return{before,after,placement:assertTransition(before,after,id)};}};
}

test('actual production placement fills the new tab, grows to twelve, and retains the thirteenth outside',()=>{
 const fixture=placementFixture();for(let index=1;index<=13;index++){
  const {after,placement}=fixture.open('new-'+index);assert.equal(after.placed.length,Math.min(index,12));assert.equal(placement.placed,index<=12);
  assert.deepEqual(after.outside.filter(id=>id.startsWith('old-')),['old-a','old-b','old-c']);
 }
 assert.equal(L.leaves(fixture.model.tree).length,12);assert.ok(fixture.read().outside.includes('new-13'));
});

test('the producer rejects the legacy outside auto-fill and any changes to pinned content or its geometry',()=>{
 const fixture=placementFixture(),row=fixture.open('new-1'),legacy=structuredClone(row.after);legacy.slots.p1='old-a';
 assert.throws(()=>assertTransition(row.before,legacy,'new-1'));
 fixture.model.pinnedPanes={p1:'new-1'};const pinned=fixture.open('new-2');assert.equal(pinned.placement.placed,false);
 const changed=structuredClone(pinned.after);changed.slots.p1='new-2';assert.throws(()=>assertTransition(pinned.before,changed,'new-2'));
});

async function installedStartOwnership(){
 const vm=require('node:vm'),module={exports:{}},pages=Array.from({length:3},(_,i)=>{const page={id:'retained-'+i,project:'unit-project',lane:'main',url:'http://127.0.0.1/owned-'+i,loading:false,error:'',navigationEpoch:1};page.view={webContents:{id:100+i,isDestroyed:()=>false,getURL:()=>page.url,isLoadingMainFrame:()=>false}};return page;});
 let saved={},desk='desk-3',epoch='owned-start-map',revision=0;const native=new Map(pages.map(page=>[page.id,page]));
 const browser={tabs:native,project:'unit-project',state:()=>({desktopId:desk,snapshot:{epoch,revision:++revision},tabs:pages.map(({id,lane,url})=>({id,lane,url}))}),save:async()=>{},command:async()=>{throw Error('Original native pages must not be closed');},emit(){}};
 // Execute the real start-page owner. Only Electron/IPC/persistence are fixtures;
 // its internal Map, browser.state/open/close wrappers and persisted IDs are real.
 vm.runInNewContext(fs.readFileSync(require.resolve('./mouse-start.cjs'),'utf8'),{module,exports:module.exports,require:id=>id==='electron'?{nativeImage:{}}:require(id)});
 const service=await module.exports.install({app:{getPath:()=>'/tmp/mouse665-capacity-start-unit'},win:{isDestroyed:()=>false,webContents:{send(){}}},browser,
  store:{get:async()=>saved,set:async value=>{saved=structuredClone(value);}},libraryService:{library:{},search:{}},ipcMain:{handle(){}},trusted(){}});
 return{browser,service,pages,original:{ids:pages.map(p=>p.id),desktopId:desk,epoch},saved:()=>saved,room(value){desk=value;},epoch(value){epoch=value;}};
}

test('Windows capacity cleanup closes all twenty internal start fixtures absent from the native WebContents map',async()=>{
 const {closeCreatedTabs}=require('./mouse-665-windows-room-capacity-smoke.cjs').fixtures,f=await installedStartOwnership(),created=new Set(),actions=[];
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

test('Windows capacity cleanup refuses original IDs and a changed room or profile before closing anything',async()=>{
 const {closeCreatedTabs}=require('./mouse-665-windows-room-capacity-smoke.cjs').fixtures;
 for(const kind of ['original','room','epoch']){
  const f=await installedStartOwnership(),id=(await f.browser.command('open',{url:'mouse://start'})).id,created=new Set([id]);let calls=0;
  if(kind==='original')created.add(f.original.ids[0]);else if(kind==='room')f.room('desk-4');else f.epoch('another-profile');
  await assert.rejects(closeCreatedTabs({browser:f.browser,created,original:f.original,close:async()=>{calls++;}}),assert.AssertionError);
  assert.equal(calls,0);assert.equal(f.service.tabs.has(id),true);assert.equal(f.browser.tabs.size,3);
 }
});

test('Windows capacity cleanup rejects an acknowledged close that leaves its logical start tab present',async()=>{
 const {closeCreatedTabs}=require('./mouse-665-windows-room-capacity-smoke.cjs').fixtures,f=await installedStartOwnership(),id=(await f.browser.command('open',{url:'mouse://start'})).id;let calls=0;
 await assert.rejects(closeCreatedTabs({browser:f.browser,created:new Set([id]),original:f.original,close:async()=>{calls++;return true;}}),/must be closed through its ordinary desktop action/);
 assert.equal(calls,1);assert.equal(f.service.tabs.has(id),true);assert.equal(f.browser.tabs.size,3);
});

async function installedClassicMembership(){
 const f=await installedStartOwnership(),{DesktopBank}=require('./mouse-desktops.cjs'),bank=new DesktopBank(undefined,{},'win32');
 for(const [index,page]of f.pages.entries())bank.assign(page.id,index===2?'desk-4':'desk-3');
 const rawState=f.browser.state.bind(f.browser);f.browser.mouseAssignDesk=id=>bank.assign(id,bank.active);
 // Use the real room-state wrapper as well as the real internal start owner.
 // The native/IPC boundary stays synthetic; neither Map is replaced by IDs.
 const source=fs.readFileSync(require.resolve('./mouse-desktops.cjs'),'utf8'),begin=source.indexOf(' function state(){const raw=rawLiveState();'),end=source.indexOf('\n browser.state=state;',begin);
 assert.ok(begin>=0&&end>begin);
 f.browser.state=new Function('rawLiveState','bank','stateEpoch','let stateRevision=0;'+source.slice(begin,end)+';return state;')(
  ()=>{const value=structuredClone(rawState());bank.reconcile(value.tabs);return value;},bank,'owned-classic-start-map');
 bank.select('desk-4');const foreign=(await f.browser.command('open',{url:'mouse://start'})).id;
 bank.select('desk-3');const outside=(await f.browser.command('open',{url:'mouse://start'})).id;
 const model={desktopId:bank.active,tree:L.preset(2),slots:{p1:f.pages[0].id,p2:f.pages[1].id},pinnedPanes:{},active:'p1',classicTabId:''},workspace={width:1200,height:740,gap:6};
 const read=()=>{const state=f.browser.state(),ids=state.tabs.map(tab=>tab.id).sort(),main=state.tabs.filter(tab=>tab.lane!=='side').map(tab=>tab.id).sort(),placed=Object.values(model.slots).filter(Boolean).sort();return structuredClone({desktopId:model.desktopId,epoch:state.snapshot.epoch,tree:model.tree,slots:model.slots,pins:model.pinnedPanes,active:model.active,classic:model.classicTabId,ids,main,placed,outside:main.filter(id=>!placed.includes(id)),count:main.length-placed.length,header:model.classicTabId?main:placed,view:model.classicTabId?'classic':'grid',home:!!model.classicTabId,workspace});};
 const grid=value=>structuredClone({tree:value.tree,slots:value.slots,pinnedPanes:value.pins,desktopId:value.desktopId,active:value.active,classicTabId:value.classic,mode:value.view,returnVisible:!!value.classic,panes:value.classic?[{id:'p0',view:'classic'}]:L.leaves(value.tree).map(id=>({id,view:'grid'}))});
 return{...f,bank,foreign,outside,model,read,grid,async open(){const result=await f.browser.command('open',{url:'mouse://start'});model.state=f.browser.state();const next=Room.newPlacement(model,L,result.id,workspace);assert.ok(next);Object.assign(model,next,{classicTabId:result.id});return result.id;}};
}

test('retained641 literal collectors include the real internal start owner and preserve every other room',async()=>{
 const f=await installedClassicMembership(),file=require.resolve('./mouse-665-windows-retained-641-workspace-smoke.cjs'),source=fs.readFileSync(file,'utf8'),retained=require(file).fixtures;
 const begin=source.indexOf("    const pending=kind==='new-tab'?"),end=source.indexOf('    const input=',begin),afterBegin=source.indexOf('    if(placement){pending.state=',end),afterEnd=source.indexOf('    const active=',afterBegin);
 assert.ok(begin>=0&&end>begin&&afterBegin>end&&afterEnd>afterBegin);
 const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
 const collectBefore=new AsyncFunction('grid','browser','js','kind','require','classic','nativeScope','beginNativeRetention',source.slice(begin,end)+';return {before,beforeIds,capacity,placement,pending,retained};');
 const runAfter=new AsyncFunction('browser','js','placement','capacity','state','before','kind','assertClassicNavigation','pending','retained','checkNativeRetention',source.slice(afterBegin,afterEnd));
 const beforeValue=f.read(),beforeGlobal=f.browser.state().desktops.items.flatMap(room=>room.tabs.map(tab=>tab.id)).sort(),nativeBefore=[...f.browser.tabs.entries()];
 assert.ok(beforeGlobal.includes(f.foreign)&&beforeGlobal.includes(f.pages[2].id));assert.ok(!beforeValue.ids.includes(f.foreign)&&!beforeValue.ids.includes(f.pages[2].id),'The actual renderer state filters the other room');
 const classic={cases:[]},scope={platform:'win32',version:'6.0.65',pid:4242,shellWebContentsId:99};
 const context=await collectBefore(()=>f.grid(beforeValue),f.browser,async()=>beforeValue,'new-tab',require,classic,scope,retained.beginNativeRetention),active=await f.open(),afterValue=f.read(),state=f.grid(afterValue);
 assert.equal(f.browser.tabs.has(active),false);assert.equal(f.service.tabs.has(active),true,'The ordinary start owner retains the new logical tab without a WebContents');
 await runAfter(f.browser,async()=>afterValue,context.placement,context.capacity,state,context.before,'new-tab',retained.assertClassicNavigation,context.pending,context.retained,retained.checkNativeRetention);
 assert.equal(classic.pending.newTabPlacement,context.placement);retained.checkNativeRetention(f.browser,context.retained,'returned');
 assert.deepEqual(context.placement.idsBefore,beforeGlobal);assert.deepEqual(context.placement.idsAfter,[...beforeGlobal,active].sort());assert.deepEqual([...f.browser.tabs.entries()],nativeBefore);
 const predicate=source.match(/await until\(\(\)=>([^\n]+?),'owned new tab closes'\)/)?.[1],cleanup=source.match(/placement\.cleanup\.idsAfter=([^;\n]+);/)?.[1];assert.ok(predicate&&cleanup);
 const closed=new Function('browser','active','placement','logicalTabIds','return '+predicate),cleanupIds=new Function('browser','retained','checkNativeRetention','return '+cleanup);
 assert.equal(closed(f.browser,active,context.placement,retained.logicalTabIds),false,'A missing native-map entry is not a closed start tab');
 await f.browser.command('close',{id:active});assert.equal(closed(f.browser,active,context.placement,retained.logicalTabIds),true);
 assert.deepEqual(cleanupIds(f.browser,context.retained,retained.checkNativeRetention),beforeGlobal);assert.deepEqual([...f.browser.tabs.entries()],nativeBefore);
 assert.equal(f.service.tabs.has(f.foreign),true);assert.equal(f.service.tabs.has(f.outside),true);
});

test('retained641 logical membership refuses mixed ownership, duplicate IDs and incomplete active-room snapshots',async()=>{
 const f=await installedClassicMembership(),{logicalTabIds}=require('./mouse-665-windows-retained-641-workspace-smoke.cjs').fixtures,owner=f.read(),initial=f.browser.state();
 assert.deepEqual(logicalTabIds(initial,owner),initial.desktops.items.flatMap(room=>room.tabs.map(tab=>tab.id)).sort());
 const active=value=>value.desktops.items.find(room=>room.id===value.desktopId),other=value=>value.desktops.items.find(room=>room.id==='desk-4');
 for(const change of [
  value=>value.snapshot.epoch='another-profile',value=>value.desktopId='desk-4',value=>value.desktops.active='desk-4',
  value=>value.desktops.items=[],value=>value.desktops.items.push(structuredClone(value.desktops.items[0])),
  value=>value.desktops.items[0].id='',value=>active(value).active=1,value=>other(value).active=true,
  value=>active(value).tabs[0].id='',value=>active(value).tabs.push({...active(value).tabs[0]}),
  value=>other(value).tabs.push({...active(value).tabs[0]}),value=>value.tabs.pop(),value=>value.tabs.push({...value.tabs[0]}),
  value=>active(value).tabs.pop(),
 ]){const bad=structuredClone(initial);change(bad);assert.throws(()=>logicalTabIds(bad,owner),assert.AssertionError);}
 const foreign=structuredClone(owner);foreign.epoch='';assert.throws(()=>logicalTabIds(initial,foreign),assert.AssertionError);
});

// Exact b360 installed collector fragments, not a reimplementation.
const OLD_641_COLLECTORS={"before": "    const before=await grid(),beforeIds=new Set(browser.tabs.keys()),capacity=kind==='new-tab'?require('./mouse-665-windows-room-capacity-smoke.cjs').fixtures:null,placement=capacity?{before:await js('('+capacity.readback.toString()+')()')}:undefined;\n    if(placement)placement.idsBefore=logicalTabIds(browser.state(),placement.before);\n", "after": "    if(placement){placement.after=await js('('+capacity.readback.toString()+')()');placement.idsAfter=logicalTabIds(browser.state(),placement.before);}assertClassicNavigation(kind,before,state,placement);\n"};
const OLD_641_COLLECTORS_SHA256={"before": "c85c4d9a1589532a9f6ca29f837de05da1bee9591c4cc0d97b73dd5b0ccfdd65", "after": "94cb72009293faa04f158daf3ce03b7a07086abec632d3d7b10ad659e1cb2277"};

function native641Blocks(){
 const file=require.resolve('./mouse-665-windows-retained-641-workspace-smoke.cjs'),source=fs.readFileSync(file,'utf8'),proof=require(file).fixtures,AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
 const begin=source.indexOf("    const pending=kind==='new-tab'?"),end=source.indexOf('    const input=',begin),after=source.indexOf('    if(placement){pending.state=',end),last=source.indexOf('    const active=',after);
 assert.ok(begin>=0&&end>begin&&after>end&&last>after);
 return{proof,source,
  before:new AsyncFunction('grid','browser','js','kind','require','classic','nativeScope','beginNativeRetention',source.slice(begin,end)+';return {before,beforeIds,capacity,placement,pending,retained};'),
  after:new AsyncFunction('browser','js','placement','capacity','state','before','kind','assertClassicNavigation','pending','retained','checkNativeRetention',source.slice(after,last))};
}
const NATIVE_641_SCOPE={platform:'win32',version:'6.0.65',pid:4242,shellWebContentsId:99};

test('retained641 native observation spans every room and permits only completion of the same already-running page',async()=>{
 const f=await installedClassicMembership(),{proof}=native641Blocks(),owner=f.read(),page=f.pages[2],wc=page.view.webContents;
 let currentURL='',loading=true;page.loading=true;wc.getURL=()=>currentURL;wc.isLoadingMainFrame=()=>loading;
 // This extra actual Map entry belongs to another project, so it is absent
 // from the current DesktopBank inventory. Its object still must survive.
 const foreign={...f.pages[1],id:'other-project-page',project:'other-project',view:{webContents:{...f.pages[1].view.webContents,id:190}}};f.browser.tabs.set(foreign.id,foreign);
 const ledger={},retained=proof.beginNativeRetention(f.browser,owner,NATIVE_641_SCOPE,ledger);
 assert.equal(ledger.before.pages.length,4);assert.equal(ledger.before.pages.find(row=>row.key===foreign.id).roomId,null);
 const native=ledger.before.pages.find(row=>row.key===page.id);assert.equal(native.roomId,'desk-4');assert.equal(native.mainFrameLoading,true);assert.equal(native.url,'');
 const id=await f.open();currentURL=page.url;loading=false;page.loading=false;
 proof.checkNativeRetention(f.browser,retained,'after');proof.checkNativeRetention(f.browser,retained,'returned');
 await f.browser.command('close',{id});proof.checkNativeRetention(f.browser,retained,'cleanup');
 assert.equal(ledger.after.pages.find(row=>row.key===page.id).url,page.url);assert.deepEqual(ledger.cleanup.ids,ledger.before.ids);
 assert.equal(ledger.after.state.desktops.items.find(row=>row.active).tabs.find(row=>row.id===id).kind,'internal-start');
 assert.equal(ledger.after.pages.some(row=>row.id===id),false);assert.equal(f.browser.tabs.get(foreign.id),foreign);
});

test('retained641 all-map object, epoch, error, URL and ownership refusals include an inactive native page',async()=>{
 const {proof}=native641Blocks();
 const changes={
  page:f=>f.browser.tabs.set(f.pages[2].id,{...f.pages[2]}),
  webContents:f=>f.pages[2].view.webContents={...f.pages[2].view.webContents},
  missing:f=>f.browser.tabs.delete(f.pages[2].id),
  extra:f=>f.browser.tabs.set('extra',{...f.pages[2],id:'extra'}),
  duplicateWC:f=>f.pages[2].view.webContents.id=f.pages[0].view.webContents.id,
  destroyed:f=>f.pages[2].view.webContents.isDestroyed=()=>true,
  epoch:f=>f.pages[2].navigationEpoch++,
  malformedEpoch:f=>f.pages[2].navigationEpoch=NaN,
  requestedURL:f=>f.pages[2].url='https://unexpected.test/',
  observedURL:f=>f.pages[2].view.webContents.getURL=()=>'https://unexpected.test/',
  newNavigation:f=>f.pages[2].view.webContents.isLoadingMainFrame=()=>true,
  failedLoad:f=>{f.pages[2].error='ERR_FAILED';f.pages[2].loading=false;},
  movedRoom:f=>{const tabs=f.browser.state().desktops.items.flatMap(room=>room.tabs),moved=f.bank.move(f.pages[2].id,'desk-3',undefined,tabs);assert.equal(moved.from,'desk-4');assert.equal(f.bank.members[f.pages[2].id],'desk-3');},
  changedProject:f=>f.pages[2].project='other-project',
  wrongMapKey:f=>{f.browser.tabs.delete(f.pages[2].id);f.browser.tabs.set('wrong',f.pages[2]);},
 };
 for(const [name,change]of Object.entries(changes)){
  const f=await installedClassicMembership(),ledger={},retained=proof.beginNativeRetention(f.browser,f.read(),NATIVE_641_SCOPE,ledger);
  change(f);assert.throws(()=>proof.checkNativeRetention(f.browser,retained,'after'),assert.AssertionError,name);
  assert.ok(ledger.after.state&&Array.isArray(ledger.after.ids)&&Array.isArray(ledger.after.pages),'The refused actual observation remains serializable: '+name);
 }
 for(const change of [scope=>scope.version='6.0.64',scope=>scope.platform='darwin',scope=>scope.pid=0,scope=>scope.shellWebContentsId=100]){
  const f=await installedClassicMembership(),scope={...NATIVE_641_SCOPE};change(scope);assert.throws(()=>proof.beginNativeRetention(f.browser,f.read(),scope,{}),assert.AssertionError);
 }
 for(const mutation of ['third-url','epoch','error']){
  const f=await installedClassicMembership(),page=f.pages[2],wc=page.view.webContents;let loading=true,url='';page.loading=true;wc.isLoadingMainFrame=()=>loading;wc.getURL=()=>url;
  const ledger={},retained=proof.beginNativeRetention(f.browser,f.read(),NATIVE_641_SCOPE,ledger);loading=false;page.loading=false;url=mutation==='third-url'?'https://different.test/':page.url;
  if(mutation==='epoch')page.navigationEpoch++;if(mutation==='error')page.error='render-process-gone';
  assert.throws(()=>proof.checkNativeRetention(f.browser,retained,'after'),assert.AssertionError,mutation);
 }
});

test('retained641 exact old collector misses same-ID native replacement while the installed guard preserves failed observations',async()=>{
 const f=await installedClassicMembership(),blocks=native641Blocks(),{proof}=blocks,classic={cases:[]},before=f.read();
 const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
 for(const key of ['before','after'])assert.equal(require('node:crypto').createHash('sha256').update(OLD_641_COLLECTORS[key]).digest('hex'),OLD_641_COLLECTORS_SHA256[key]);
 const oldBefore=new AsyncFunction('grid','browser','js','kind','require','logicalTabIds',OLD_641_COLLECTORS.before+';return {before,beforeIds,capacity,placement};');
 const oldAfter=new AsyncFunction('browser','js','placement','capacity','state','before','kind','assertClassicNavigation','logicalTabIds',OLD_641_COLLECTORS.after);
 const old=await oldBefore(()=>f.grid(before),f.browser,async()=>before,'new-tab',require,proof.logicalTabIds);
 const current=await blocks.before(()=>f.grid(before),f.browser,async()=>before,'new-tab',require,classic,NATIVE_641_SCOPE,proof.beginNativeRetention);
 const id=await f.open(),after=f.read(),state=f.grid(after),page=f.pages[2];f.browser.tabs.set(page.id,{...page});
 await oldAfter(f.browser,async()=>after,old.placement,old.capacity,state,old.before,'new-tab',proof.assertClassicNavigation,proof.logicalTabIds);
 assert.equal(old.placement.result.placed,true,'Exact old installed logical gate accepts the unchanged IDs despite a replaced native page');
 await assert.rejects(blocks.after(f.browser,async()=>after,current.placement,current.capacity,state,current.before,'new-tab',proof.assertClassicNavigation,current.pending,current.retained,proof.checkNativeRetention),/old native page object was replaced/);
 const observed=classic.pending.newTabPlacement.nativeRetention.after;
 assert.ok(observed.ids.includes(id));assert.equal(observed.pages.find(row=>row.key===page.id).samePage,false);
 assert.equal(observed.pages.find(row=>row.key===page.id).sameWebContents,true);assert.deepEqual(classic.pending.state,state);assert.deepEqual(current.placement.after,after);
 const begin=blocks.source.indexOf('if(part?.classic?.pending){'),end=blocks.source.indexOf('if(fixture)',begin);assert.ok(begin>=0&&end>begin);
 const markFailure=new Function('part','cause',blocks.source.slice(begin,end));classic.pending.stage='after';const cause=Error('actual controlled identity refusal');
 markFailure({classic},cause);assert.equal(classic.pending.failed,true);assert.deepEqual(classic.pending.failure,{stage:'after',message:cause.message});
 assert.doesNotThrow(()=>JSON.stringify({classic}));assert.equal(classic.cases.length,0,'The failed current placement was not fabricated as a completed case');
});

test('retained641 pending ledger is attached even when an actual native getter refuses the first snapshot',async()=>{
 const f=await installedClassicMembership(),blocks=native641Blocks(),classic={cases:[]},before=f.read(),page=f.pages[0];
 page.view.webContents.getURL=()=>{throw Error('controlled disposed WebContents getter');};
 await assert.rejects(blocks.before(()=>f.grid(before),f.browser,async()=>before,'new-tab',require,classic,NATIVE_641_SCOPE,blocks.proof.beginNativeRetention),/controlled disposed WebContents getter/);
 const observed=classic.pending.newTabPlacement.nativeRetention.before;
 assert.ok(observed.ids.includes(f.foreign));assert.equal(observed.pages[0].observationError.message,'controlled disposed WebContents getter');
 assert.equal(classic.pending.stage,'before');assert.equal(classic.pending.newTabPlacement.nativeRetention.complete,false);assert.doesNotThrow(()=>JSON.stringify({classic}));
});

test('retained641 stores the actual returned scene before unchanged return assertions can refuse it',async()=>{
 const f=await installedClassicMembership(),blocks=native641Blocks(),{proof}=blocks,classic={cases:[]},before=f.read();
 const context=await blocks.before(()=>f.grid(before),f.browser,async()=>before,'new-tab',require,classic,NATIVE_641_SCOPE,proof.beginNativeRetention);
 const active=await f.open(),after=f.read(),state=f.grid(after);
 await blocks.after(f.browser,async()=>after,context.placement,context.capacity,state,context.before,'new-tab',proof.assertClassicNavigation,context.pending,context.retained,proof.checkNativeRetention);
 const start=blocks.source.indexOf('    const row={kind,input,before,active,state,'),end=blocks.source.indexOf('\n    if(placement){',start);assert.ok(start>=0&&end>start);
 const returned={...structuredClone(state),mode:'grid',classicTabId:'',slots:{...state.slots,p1:'wrong-returned-page'}};
 const host={kind:'new-tab',input:{controlled:true},before:context.before,active,state,placement:context.placement,committed:undefined,
  nativePages:()=>[],capture:async()=> 'controlled.png',click:async()=>({controlled:true}),until:async check=>{assert.equal(await check(),true);},grid:async()=>returned,
  win:{isVisible:()=>true,isMinimized:()=>false},sameGrid:proof.sameGrid,fixture:{identity:async()=>({}),assertIdentity(){}},records:[],part:{identitiesBefore:[]},classic,
  pending:context.pending,browser:f.browser,retained:context.retained,checkNativeRetention:proof.checkNativeRetention,assert};
 const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor,run=new AsyncFunction(...Object.keys(host),blocks.source.slice(start,end));
 await assert.rejects(run(...Object.values(host)),/Classic navigation preserves grid slots/);
 assert.equal(classic.pending.stage,'returned');assert.equal(classic.pending.case.returned,returned);assert.equal(classic.pending.returned,returned);
 assert.equal(classic.pending.case.newTabPlacement,context.placement);assert.ok(context.placement.nativeRetention.returned.ids.includes(active));
 assert.equal(classic.cases.length,0);assert.doesNotThrow(()=>JSON.stringify({classic}));
});
