'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),{createHash}=require('node:crypto');
const Search=require('./mouse-search.cjs');
const {validateSyncState}=require('./mouse-sync-schema.cjs');
const {exportWorkspace,importWorkspace,MouseConfigSync,CACHE}=require('./mouse-config-sync.cjs');
const clone=value=>structuredClone(value);

// Exact deployed schema from ee6a2de3dac61a6409a2b97aea9a6e386331fb60,
// not a test reimplementation of its provider allowlist. Compile it in this
// realm with its original desktop-relative dependencies (plain-object checks).
const previousSource=fs.readFileSync(path.join(__dirname,'testfixtures/mouse-sync-schema-ee6a.cjs.fixture'));
assert.equal(createHash('sha1').update(Buffer.from('blob '+previousSource.length+'\0')).update(previousSource).digest('hex'),'b1b8175716e8a6c73415c85310b4199407122ac6');
const previousPath=path.join(__dirname,'mouse-sync-schema-before-international.cjs'),previousModule=new Module(previousPath,module);
previousModule.filename=previousPath;previousModule.paths=module.paths;previousModule._compile(previousSource.toString('utf8'),previousPath);
const previousValidate=previousModule.exports.validateSyncState;

class MemoryStore{
 constructor(value={}){this.value=clone(value);}
 async get(){return clone(this.value);}
 async set(patch){Object.assign(this.value,clone(patch));}
 async mutate(callback){return callback(this.value);}
}
function oldService(remote){
 const calls=[];
 return{calls,snapshot:()=>({accountId:2}),request:async(method,route,body)=>{
  calls.push({method,route,body:clone(body)});
  if(method==='GET'&&route==='/sync/revision')return{revision:remote.revision};
  assert.equal(route,'/sync');
  if(method==='GET')return clone(remote);
  assert.equal(method,'PUT');assert.equal(body.revision,remote.revision);
  remote.state=previousValidate(body.state);remote.revision++;return clone(remote);
 }};
}

test('the actual previous schema accepts all legacy exports and rejects all new IDs on the wire',()=>{
 for(const {id:engine}of Search.ENGINES){
  const state=exportWorkspace({mouseSearch:{engine}});
  assert.deepEqual(previousValidate(state),state);
  const direct={...state,search:{engine}};
  if(Search.SYNC_ENGINES.includes(engine))assert.deepEqual(previousValidate(direct),validateSyncState(direct));
  else{assert.throws(()=>previousValidate(direct),{code:'SYNC_FORMAT'});assert.throws(()=>validateSyncState(direct),{code:'SYNC_FORMAT'});}
 }
});

test('every new local choice survives legacy remote apply and restart without leaking its ID or shadow into schema 1',async()=>{
 for(const {id:engine}of Search.ENGINES.filter(row=>!Search.SYNC_ENGINES.includes(row.id))){
  const initial=exportWorkspace({mouseSearch:{engine:'bing'}}),store=new MemoryStore(importWorkspace({},initial));
  const search=await Search.create({store});await search.set(engine);
  assert.deepEqual(store.value.mouseSearch,{engine,syncEngine:'bing'});
  const exported=exportWorkspace(store.value);assert.deepEqual(exported.search,{engine:'bing'});assert.deepEqual(previousValidate(exported),exported);
  const remote={...clone(initial),search:{engine:'yandex'}};remote.preferences.theme='dark';
  store.value=importWorkspace(store.value,previousValidate(remote));
  assert.deepEqual(store.value.mouseSearch,{engine,syncEngine:'yandex'});assert.equal(store.value.quadroPreferences.theme,'dark');
  assert.deepEqual(exportWorkspace(store.value).search,{engine:'yandex'});
  const restarted=await Search.create({store});assert.equal(restarted.state().engine,engine);assert.equal(restarted.resolve('сыр 東京'),Search.resolve('сыр 東京',engine));
  await restarted.set('duckduckgo');assert.deepEqual(store.value.mouseSearch,{engine:'duckduckgo'});
  assert.deepEqual(previousValidate(exportWorkspace(store.value)).search,{engine:'duckduckgo'});
 }
});

test('real sync against the previous validator converges while a local-only choice survives remote search changes',async()=>{
 const initial=exportWorkspace({mouseSearch:{engine:'bing'}}),remote={revision:1,state:clone(initial)};
 const account=oldService(remote),store=new MemoryStore(importWorkspace({},initial)),sync=new MouseConfigSync({store,account});
 await sync.tick({apply:true});assert.equal(sync.state().phase,'synced');
 const search=await Search.create({store});await search.set('naver');
 await sync.tick();assert.equal(sync.state().phase,'synced');assert.equal(sync.state().pendingRemote,false);assert.equal(remote.revision,1);
 remote.state.search.engine='yandex';remote.state.preferences.theme='dark';remote.revision++;
 await sync.tick();assert.equal(sync.state().phase,'pending');assert.equal(store.value.mouseSearch.engine,'naver');
 await sync.tick({apply:true});assert.equal(sync.state().phase,'synced');assert.deepEqual(store.value.mouseSearch,{engine:'naver',syncEngine:'yandex'});
 assert.equal(store.value.quadroPreferences.theme,'dark');assert.deepEqual(store.value[CACHE].local.search,{engine:'yandex'});
 // Reusing the service created before apply must retain the freshly received
 // legacy value when the next explicit choice is another local-only engine.
 await search.set('brave');assert.deepEqual(store.value.mouseSearch,{engine:'brave',syncEngine:'yandex'});
 for(let i=0;i<4;i++)await sync.tick();
 assert.equal(remote.revision,2);assert.equal(sync.state().phase,'synced');assert.equal(account.calls.filter(call=>call.method==='PUT').length,0);
 assert.equal((await Search.create({store})).state().engine,'brave');
 await search.set('duckduckgo');await sync.tick();assert.equal(sync.state().phase,'synced');assert.equal(remote.revision,3);assert.equal(remote.state.search.engine,'duckduckgo');
 const writes=account.calls.filter(call=>call.method==='PUT');assert.equal(writes.length,1);
 assert.deepEqual(writes[0].body.state.search,{engine:'duckduckgo'});assert.equal(JSON.stringify(writes).includes('syncEngine'),false);
 assert.equal(JSON.stringify(writes).includes('naver'),false);assert.equal(JSON.stringify(writes).includes('brave'),false);
 for(let i=0;i<4;i++)await sync.tick();assert.equal(remote.revision,3);assert.equal(sync.state().pendingRemote,false);
});

test('missing or invalid local shadow remains wire-safe without replacing the actual selected provider',async()=>{
 for(const syncEngine of [undefined,'naver','unknown','__proto__']){
  const store=new MemoryStore({mouseSearch:{engine:'yahoo-jp',...(syncEngine===undefined?{}:{syncEngine})}});
  assert.equal((await Search.create({store})).state().engine,'yahoo-jp');
  const wire=exportWorkspace(store.value);assert.deepEqual(previousValidate(wire).search,{engine:'google'});
  store.value=importWorkspace(store.value,{...wire,search:{engine:'bing'}});
  assert.deepEqual(store.value.mouseSearch,{engine:'yahoo-jp',syncEngine:'bing'});
 }
});

test('a failed local choice write cannot change the engine or its compatible sync shadow',async()=>{
 const initial={mouseSearch:{engine:'naver',syncEngine:'yandex'}};
 const store={get:async()=>clone(initial),set:async()=>{throw Error('write failed');}},search=await Search.create({store});
 await assert.rejects(()=>search.set('brave'),/write failed/);assert.equal(search.state().engine,'naver');assert.deepEqual(initial.mouseSearch,{engine:'naver',syncEngine:'yandex'});
});

test('a queued remote apply and a new local selection preserve the newest shadow in the real profile store',async()=>{
 const {Store}=require('./storage.cjs'),directory=await fs.promises.mkdtemp(path.join(require('node:os').tmpdir(),'mouse-search-sync-'));
 try{
  const durable=new Store(directory);await durable.set({mouseSearch:{engine:'naver',syncEngine:'bing'}});
  let applyBeforeChoice=false;
  const applyRemote=()=>durable.mutate(data=>{
   const oldValue=data.mouseSearch,remote=exportWorkspace(data);remote.search.engine='yandex';
   data.mouseSearch=importWorkspace(data,previousValidate(remote)).mouseSearch;
   return{mouseSearch:{oldValue,newValue:data.mouseSearch}};
  });
  const store={
   get:async keys=>{const snapshot=await durable.get(keys);if(applyBeforeChoice){applyBeforeChoice=false;await applyRemote();}return snapshot;},
   set:patch=>durable.set(patch),
   mutate:operation=>{if(applyBeforeChoice){applyBeforeChoice=false;applyRemote();}return durable.mutate(operation);}
  };
  const search=await Search.create({store});applyBeforeChoice=true;await search.set('brave');
  assert.deepEqual((await durable.get('mouseSearch')).mouseSearch,{engine:'brave',syncEngine:'yandex'});
  assert.equal((await Search.create({store:durable})).state().engine,'brave');
 }finally{await fs.promises.rm(directory,{recursive:true,force:true});}
});
