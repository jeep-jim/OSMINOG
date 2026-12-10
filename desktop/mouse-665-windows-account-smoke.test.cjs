'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {stageRestartConflict,snapshotLiveBaseline,sameLive}=require('./mouse-665-windows-account-smoke.cjs');
const {exportWorkspace,importWorkspace,mergeWorkspace,restoreWorkspaceAtStartup,MouseConfigSync,CACHE}=require('./mouse-config-sync.cjs');
const {validateSyncState}=require('./mouse-sync-schema.cjs'),L=require('./mouse/layout.js');
const clone=value=>structuredClone(value);
const {fixtureRequest,fixtureControl}=require('./mouse-665-windows-account-smoke.cjs');
const accountFixture={controlToken:'test-only'},controls=[],order=[];
const service=require('node:http').createServer((req,res)=>{
 if(req.url!=='/__mouse665/control'||req.headers.authorization!=='Bearer '+accountFixture.controlToken){res.writeHead(403);res.end();return;}
 order.push(req.method);
 if(req.method==='HEAD'){res.writeHead(204,{'x-mouse-fixture-at':String(Date.now())});res.end();return;}
 let raw='';req.on('data',chunk=>raw+=chunk);req.on('end',()=>{
  const {deny}=JSON.parse(raw);controls.push({deny,at:Date.now()});res.end(JSON.stringify({ok:true,deny}));
 });
});
test.before(async()=>{
 await new Promise(resolve=>service.listen(0,'127.0.0.1',resolve));
 accountFixture.origin='http://127.0.0.1:'+service.address().port;accountFixture.controlURL=accountFixture.origin+'/__mouse665/control';
});
test.after(async()=>{service.closeAllConnections();await new Promise(resolve=>service.close(resolve));});
test('the real local control request is bounded by two independent clock observations',async()=>{
 const start=Date.now(),deny=await fixtureControl(accountFixture,true),restore=await fixtureControl(accountFixture,false);
 assert.deepEqual(order,['HEAD','POST','HEAD','HEAD','POST','HEAD']);
 assert.deepEqual(controls.map(row=>row.deny),[true,false]);
 assert.ok(start<=controls[0].at&&controls[0].at<=deny.at&&deny.at<=controls[1].at&&controls[1].at<=restore.at&&restore.at<=Date.now());
 let sent=false;
 for(const change of [{controlToken:'wrong'},{controlURL:accountFixture.origin+'/foreign'},{origin:'https://example.invalid'}]){
  await assert.rejects(fixtureRequest({...accountFixture,...change},async()=>{sent=true;}));
 }
 assert.equal(sent,false);assert.equal(controls.length,2);
});
function debouncedLayout(){
 const vm=require('node:vm'),source=require('node:fs').readFileSync(require('node:path').join(__dirname,'mouse/browser.js'),'utf8');
 const save=source.split('\n').find(line=>line.trimStart().startsWith('function save(reason='));
 const flush=source.split('\n').find(line=>line.trimStart().startsWith('globalThis.MouseFlush='));
 assert.ok(save&&flush,'Exercise the actual renderer debounce and flush implementation');
 const tree=L.preset(4),panes=L.leaves(tree),ids=Array.from({length:4},()=>randomUUID()),active='desk-3',order=[];
 const current={tree,slots:Object.fromEntries(panes.map((pane,index)=>[pane,ids[index]])),active:panes[3]};
 let persisted={tree:clone(tree),slots:{[panes[0]]:ids[0],[panes[1]]:ids[1]},active:panes[1]},pending=null;
 const context={m:{ready:true,switching:false,saveTimer:0},structuredClone,prefs:()=>clone(current),safe:fn=>fn(),
  setTimeout(callback,delay){pending={callback,delay};return 1;},clearTimeout(){pending=null;},
  N:{async save(value){order.push('renderer-save');persisted=clone(value);return true;}},
  notebookUI:null,deskSwitch:Promise.resolve(),arrangement:null,endDrag(){}};
 vm.createContext(context);vm.runInContext(save+'\n'+flush+'\nglobalThis.scheduleLayout=save',context);context.scheduleLayout('place-tab');
 const browser={async save(){order.push('browser-save');},session:{cookies:{async flushStore(){order.push('cookies-flush');}},flushStorageData(){order.push('storage-flush');}}};
 const desktopService={async flush(){order.push('desktop-flush');}};
 const snapshot=async()=>{order.push('snapshot');return{pid:process.pid,directory:'/owned/profile',sessionStoragePath:'/owned/profile/Partitions/mouse',
  pages:ids.map((tabId,index)=>({tabId,webContentsId:index+2,timeOrigin:1000+index,draft:'unsent '+index})),
  rooms:{active,items:[{id:active,name:'Owned room',layout:clone(persisted)}],members:Object.fromEntries(ids.map(id=>[id,active]))},cookies:[]};};
 return{panes,ids,browser,desktopService,snapshot,order,current,js:code=>vm.runInContext(code,context),pending:()=>pending};
}
test('owner baseline waits for actual renderer preferences before observing the main room bank',async()=>{
 const f=debouncedLayout();assert.equal(f.pending().delay,200);
 await f.browser.save();await f.desktopService.flush();const stale=await f.snapshot();
 assert.equal(stale.rooms.items[0].layout.active,f.panes[1]);assert.equal(Object.keys(stale.rooms.items[0].layout.slots).length,2);
 f.order.length=0;const before=await snapshotLiveBaseline(f);
 assert.deepEqual(f.order,['renderer-save','browser-save','desktop-flush','cookies-flush','storage-flush','snapshot']);
 assert.equal(f.pending(),null);assert.deepEqual(before.rooms.items[0].layout,f.current);
 sameLive(before,clone(before));assert.throws(()=>sameLive(stale,before),/Authentication does not replace live rooms/);
});
test('an unaccepted flush or stale pane identity cannot become the native account baseline',async()=>{
 const rejected=debouncedLayout();rejected.js=async()=>false;
 await assert.rejects(snapshotLiveBaseline(rejected),/renderer submits/);assert.deepEqual(rejected.order,[]);
 for(const change of [
  row=>{delete row.rooms.items[0].layout.slots.p4;},
  row=>{row.rooms.items[0].layout.slots.p4=row.rooms.items[0].layout.slots.p3;},
  row=>{row.rooms.items[0].layout.active='p2';},
  row=>{row.rooms.items[0].layout.tree=L.preset(2);},
  row=>{row.rooms.members[row.pages[3].tabId]='desk-2';},
  row=>{row.pages[3].tabId=randomUUID();},
 ]){
  const f=debouncedLayout(),snapshot=f.snapshot;f.snapshot=async()=>{const row=await snapshot();change(row);return row;};
  await assert.rejects(snapshotLiveBaseline(f),{code:'ERR_ASSERTION'});
 }
});
function fixture({pinned=false,single=false}={}){
 const state=exportWorkspace({}),room=state.desktops.items.find(item=>item.id===state.desktops.active),ids=Array.from({length:4},()=>randomUUID());
 state.tabs=ids.map((id,index)=>({id,url:'http://127.0.0.1:2345/fixture/chat?i='+index,lane:'main'}));state.desktops.members=Object.fromEntries(ids.map(id=>[id,room.id]));
 room.layout.tree=L.preset(single?1:4);room.layout.slots=Object.fromEntries(L.leaves(room.layout.tree).map((pane,index)=>[pane,ids[index]]));room.layout.tabOrder=ids;room.layout.active='p1';
 if(pinned)room.layout.pinnedPanes={p1:ids[0]};
 const store={value:importWorkspace({},state),async get(){return clone(this.value);},async set(value){Object.assign(this.value,clone(value));},async mutate(callback){return callback(this.value);}};
 const remote={revision:0,state:null},requests=[],accountId=100001;
 const accountService={snapshot:()=>({accountId}),async request(method,route,body){
  requests.push({method,route,body:clone(body)});
  if(method==='GET'&&route==='/sync/revision')return{revision:remote.revision};
  assert.equal(route,'/sync');if(method==='GET')return clone(remote);
  assert.equal(method,'PUT');assert.equal(body.revision,remote.revision);remote.revision++;remote.state=validateSyncState(body.state);return clone(remote);
 }};
 const accountSync=new MouseConfigSync({store,account:accountService});
 const snapshot=async()=>({pid:process.pid,directory:'/owned/profile',sessionStoragePath:'/owned/profile/Partitions/mouse',
  pages:ids.map((tabId,index)=>({tabId,webContentsId:index+2,timeOrigin:1000+index,draft:'unsent '+index})),rooms:exportWorkspace(await store.get()).desktops,cookies:[{name:'mouse665_session',valueHash:'a'.repeat(64)}]});
 return{accountFixture,store,accountService,accountSync,snapshot,accountId,requests,remote};
}
test('installed65 conflict helper uses real sync polling and accepted revision before the cold boundary',async()=>{
 const f=fixture(),proof=await stageRestartConflict(f),data=await f.store.get(),cache=data[CACHE];
 assert.deepEqual(f.requests.map(({method,route})=>[method,route]),[['GET','/sync/revision'],['GET','/sync'],['PUT','/sync'],['GET','/sync'],['PUT','/sync'],['GET','/sync/revision'],['GET','/sync']]);
 assert.equal(proof.put.baseRevision,1);assert.equal(proof.stagedRevision,2);assert.equal(proof.syncState.pendingRemote,true);
 assert.deepEqual(proof.before,proof.after);assert.deepEqual(proof.cache.local,proof.stagedLocal);assert.deepEqual(proof.cache.cloud,proof.stagedRemote);
 const restored=restoreWorkspaceAtStartup(data,cache.local,cache.cloud);
 assert.deepEqual(restored.data.mouseDesktopsV1,data.mouseDesktopsV1);assert.deepEqual(restored.data.browserSessions,data.browserSessions);assert.deepEqual(restored.baseline,cache.local);
 // This is the exact pre-fix startup formula. It applies the remote grid,
 // name and pins even though all four account tabs remain in the session.
 const old=importWorkspace(data,mergeWorkspace(cache.local,exportWorkspace(data),cache.cloud));
 assert.deepEqual(exportWorkspace(old).tabs,proof.stagedLocal.tabs);
 assert.throws(()=>assert.deepEqual(exportWorkspace(old).desktops,proof.stagedLocal.desktops),{code:'ERR_ASSERTION'});
});
test('both an existing pin and a single-pane baseline receive a different valid remote layout',async()=>{
 const f=fixture({pinned:true,single:true}),proof=await stageRestartConflict(f),target=proof.targetDesktopId;
 const old=proof.stagedLocal.desktops.items.find(room=>room.id===target),remote=proof.stagedRemote.desktops.items.find(room=>room.id===target);
 assert.equal(L.leaves(old.layout.tree).length,1);assert.equal(L.leaves(remote.layout.tree).length,2);assert.equal(remote.layout.pinnedPanes,undefined);assert.notEqual(old.name,remote.name);
 assert.deepEqual(validateSyncState(proof.stagedRemote),proof.stagedRemote);
});
test('an unbound accepted revision cannot become staged native proof',async()=>{
 const f=fixture(),request=f.accountService.request.bind(f.accountService);
 f.accountService.request=async(method,route,body)=>{const value=await request(method,route,body);if(method==='PUT'&&body.revision===1)value.revision+=1;return value;};
 await assert.rejects(stageRestartConflict(f),{code:'ERR_ASSERTION'});
});
test('a pending flag cannot replace the actual persisted cloud/local conflict',async()=>{
 const f=fixture(),tick=f.accountSync.tick.bind(f.accountSync);let polls=0;
 f.accountSync.tick=async()=>{const state=await tick();if(++polls===2)f.store.value[CACHE].cloud=clone(f.store.value[CACHE].local);return state;};
 await assert.rejects(stageRestartConflict(f),{code:'ERR_ASSERTION'});
});
