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
