'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const {createCatalog,unpack,KEY}=require('./mouse/recommendation-cache.cjs');
const countries=require('./mouse/recommendation-countries.js');
const {MemoryStore}=require('./mouse-private-core.cjs');
const tile={id:'offer-1',label:'Магазин',category:'Товары',url:'https://example.com/path?ref=abc%2B2&mode=long#sales',icon:'🛒',partner:true};
const remote=c=>c.state().tiles.filter(t=>!t.id.startsWith('direct_'));
const next={...tile,id:'offer-2',label:'Объявления',icon:'AA'};
const data=(country='RU',scope='*',revision=1,tiles=[tile])=>({country,scope,revision,tiles});
async function fixture({region='RU',store=new MemoryStore({quadroStartPage:{showRecent:false},bookmarks:['one']}),available=true}={}) {
  const requests=[];
  const state={country:region,store,requests,available,clock:100,notifications:0,reply:()=>data()};
  state.catalog=await createCatalog({app:{getLocaleCountryCode:()=>state.country},store,
    origin:'https://mouse.black',notify:()=>state.notifications++,now:()=>state.clock,isAvailable:()=>state.available,
    request:async options=>{requests.push(options);return state.reply(options);}});
  return state;
}
test('the client accepts only canonical HTTPS destinations and display strings; no fetched icon URLs',()=>{
  assert.equal(countries.length,249);
  assert.deepEqual(unpack(data(),'RU'),data());
  for (const url of ['https://u:p@example.com/','http://example.com/', 'javascript:alert(1)', 'https://127.0.0.1/',
    'https://169.254.169.254/', 'https://[::1]/','https://localhost/','https://my.lan/','https://corp.local/','https://evil.example:8443/'])
    assert.equal(unpack(data('RU','RU',2,[{...tile,url}]),'RU'),null);
  for (const icon of ['https://example.com/favicon','data:image/svg+xml;base64,12345','data:image/png;base64,AABBCC']) {
    assert.equal(unpack(data('RU','RU',3,[{...tile,icon}]),'RU'),null);
  }
  assert.equal(unpack(data('RU','US',3),'RU'),null);
  assert.equal(unpack(data('US'),'RU'),null);
  assert.equal(unpack(data('RU','RU',2,[tile,tile]),'RU'),null);
  assert.equal(unpack(data('RU','RU',2,[{...tile,label:'<img>'}]),'RU'),null);
});
test('region and hidden items persist independently of favorites and language. Failed copies do not evict last valid data',async()=>{
  const f=await fixture(), c=f.catalog;
  assert.equal(c.state().country,'RU');assert.equal(f.requests.length,0);
  await c.update();await c.update();assert.equal(f.requests.length,1);
  assert.equal(f.requests[0].pathname,'/v1/accounts/recommendations/ru');
  assert.equal(f.requests[0].bearer,undefined);assert.equal(f.requests[0].body,undefined);
  f.reply=()=>{throw Error('offline');};await c.update(true);
  f.reply=()=>data('RU','RU',2,[{...tile,url:'file:///tmp/file'}]);await c.update(true);
  assert.deepEqual(remote(c),[tile]);
  await c.change('hide',{id:tile.id,scope:'*',revision:1});
  assert.deepEqual(remote(c),[]);assert.equal(c.state().hiddenCount,1);
  const ref=await fixture({region:'CN',store:f.store});
  assert.equal(ref.catalog.state().country,'RU');
  assert.deepEqual(remote(ref.catalog),[]);
  await ref.catalog.change('restore',{});
  assert.deepEqual(remote(ref.catalog),[tile]);
  const saved=await f.store.get(['quadroStartPage','bookmarks']);
  assert.equal(saved.quadroStartPage.showRecent,false);assert.deepEqual(saved.bookmarks,['one']);
  f.reply=()=>data('RU','RU',2,[]);
  await c.update(true);assert.deepEqual(remote(c),[]);
  assert.deepEqual((await f.store.get(KEY))[KEY].cache.tiles,[]);
});
test('country override ignores late replies, unavailable/private mode and disabled placements send no requests',async()=>{
  const f=await fixture(), c=f.catalog;
  let resolve;
  f.reply=()=>new Promise(done=>{resolve=done;});
  const pending=c.update();
  f.reply=()=>data('DE','DE',2,[next]);
  await c.change('region',{country:'DE'});
  resolve(data());
  await pending;
  assert.equal(c.state().country,'DE');assert.deepEqual(remote(c),[next]);
  assert.equal(f.requests[0].signal.aborted,true);
  await c.change('show',{enabled:false});await c.update(true);
  assert.deepEqual(c.state().tiles,[]);assert.equal(f.requests.length,2);
  assert.equal(await c.change('visit',{id:next.id,scope:'DE',revision:2}),false);
  f.available=false;
  assert.equal(await c.change('region',{country:'RU'}),false);
  await c.update(true);assert.equal(f.requests.length,2);
  c.dispose();await c.update(true);assert.equal(f.requests.length,2);
});
test('aggregate requests require explicit opt-in, visible live id and scope; no query, URL, device, token or Mouse ID is sent',async()=>{
  const f=await fixture({region:'unknown'}),c=f.catalog;
  f.reply=()=>data('*','*',6);await c.update();
  assert.equal(f.requests[0].pathname,'/v1/accounts/recommendations/global');
  const args={id:tile.id,scope:'*',revision:6,trackingId:'ignore-this'};
  await c.change('visit',args);
  assert.equal(f.requests.length,1);
  await c.change('analytics',{measure:true});
  await c.change('visit',{...args,revision:1});
  await c.change('visit',{...args,id:'unknown'});
  assert.equal(f.requests.length,1);
  await c.change('visit',args);
  assert.deepEqual(f.requests[1],{origin:'https://mouse.black',method:'POST',pathname:'/v1/accounts/recommendations/global/click',
    body:{id:tile.id,scope:'*',revision:6},timeout:3000});
  await c.change('hide',args);
  await c.change('visit',args);
  assert.equal(f.requests.length,2);
});
test('private and test installations cannot fetch recommendations or expose controls',async()=>{
  const vm=require('node:vm'),fs=require('node:fs');
  for(const options of [{privateMode:true},{test:true}]) {
    const module={exports:{}},handlers=new Map();
    const source=fs.readFileSync(require.resolve('./mouse-start.cjs'),'utf8');
    vm.runInNewContext(source,{module,require:id=>{
      if(id==='electron')return{nativeImage:{}};
      if(id==='./mouse/recommendation-cache.cjs')throw Error('Private mode initialized recommendations');
      return require(id);
    },process});
    const service=await module.exports.install({...options,app:{getPath:()=>'/tmp/test'},win:{webContents:{}},store:new MemoryStore({}),
      browser:{state:()=>({tabs:[]}),command(){},save(){}},recommendationsOrigin:'https://mouse.black',
      libraryService:{search:{state:()=>({})},library:{list:()=>[],data:{history:[]}}},ipcMain:{handle:(name,fn)=>handlers.set(name,fn)},trusted(){}});
    const listener=handlers.get('mouse:start');
    assert.equal((await listener({},'get')).recommendations,undefined);
    assert.equal(await listener({},'recommendations',{action:'show',enabled:true}),false);
    assert.equal(await service.refreshRecommendations(),undefined);
  }
});

test('same revision can grant and revoke an approved link while keeping local sites',async()=>{
 const f=await fixture(),c=f.catalog;
 const original={...tile,id:'site_12',partner:false,url:'https://example.com/'};
 const paid={...original,partner:true,url:'https://example.org/ref'};
 for(const entry of [original,paid,original]){
  f.reply=()=>data('RU','RU',1,[entry]);await c.update(true);
  assert.deepEqual(remote(c),[entry]);
  assert.ok(c.state().tiles.some(t=>t.id==='direct_google_com'));
 }
 const {isBuiltin}=require('./mouse/recommendation-cache.cjs');
 assert.ok(isBuiltin('https://google.com/'));
 for(const url of ['https://google.com/ref','https://google.com.example.org/',paid.url])assert.equal(isBuiltin(url),false);
});
