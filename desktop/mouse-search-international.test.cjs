'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Search=require('./mouse-search.cjs'),Suggest=require('./mouse-search-suggestions.cjs');
const Sync=require('./mouse-sync-schema.cjs');
const IDS=['google','bing','duckduckgo','yandex','baidu','naver','seznam','coccoc','ecosia','brave','yahoo','yahoo-jp'];
const NEW_URLS={
 baidu:['www.baidu.com','/s','wd',{ie:'utf-8'}],
 naver:['search.naver.com','/search.naver','query',{where:'nexearch',ie:'utf-8'}],
 seznam:['search.seznam.cz','/','q',{}],
 coccoc:['coccoc.com','/search','query',{}],
 ecosia:['www.ecosia.org','/search','q',{}],
 brave:['search.brave.com','/search','q',{}],
 yahoo:['search.yahoo.com','/search','p',{}],
 'yahoo-jp':['search.yahoo.co.jp','/search','p',{ei:'UTF-8'}]
};
function store(initial={}){let data=structuredClone(initial);const writes=[];return{writes,get:async()=>structuredClone(data),set:async patch=>{writes.push(patch);data={...data,...patch};}};}
function syncState(engine){return{
 schema:1,desktops:{active:'desk1',items:[{id:'desk1',name:'Home',layout:{tree:{id:'p1'},slots:{p1:''},active:'p1',tabOrder:[],aiOpen:false,aiWidth:320,aiId:'',aiSessions:{},mode:'grid'}}],members:{}},
 tabs:[],bookmarks:[],preferences:{theme:'system',locale:'ru',libraryWidth:350,settingsWidth:400,aiSites:[]},appearance:{paneMode:'rounded',whiteTone:55},
 settings:Object.fromEntries(Sync.SETTINGS.map(key=>[key,false])),search:{engine}
};}

test('twelve local provider IDs retain the four-provider schema 1 wire boundary',()=>{
 assert.deepEqual(Search.ENGINES.map(x=>x.id),IDS);
 assert.deepEqual([...Sync.SEARCH_ENGINES].sort(),[...Search.SYNC_ENGINES].sort());
 for(const engine of Search.SYNC_ENGINES){const first=Sync.validateSyncState(syncState(engine));assert.equal(first.search.engine,engine);assert.deepEqual(Sync.validateSyncState(JSON.parse(JSON.stringify(first))),first);}
 for(const engine of [...Object.keys(NEW_URLS),'unknown','Yahoo','__proto__','https://evil.invalid/',null])assert.throws(()=>Sync.validateSyncState(syncState(engine)),{code:'SYNC_FORMAT'});
});

test('international queries remain UTF-8 values without injecting extra URL parameters',()=>{
 const query='сыр & cheese+ 東京 한글 Việt Nam ? # / % 🧀';
 for(const [engine,[host,path,key,fixed]]of Object.entries(NEW_URLS)){
  const result=Search.resolve(query,engine),url=new URL(result);
  assert.equal(url.protocol,'https:');assert.equal(url.hostname,host);assert.equal(url.pathname,path);assert.equal(url.hash,'');assert.equal(url.searchParams.get(key),query);
  assert.deepEqual([...url.searchParams.keys()].sort(),[key,...Object.keys(fixed)].sort());
  for(const [name,value]of Object.entries(fixed))assert.equal(url.searchParams.get(name),value);
  assert.equal(Search.isSearchURL(query,result),true);assert.equal(Search.isSearchURL(query,result+'&redirect=1'),false);
  assert.equal(Search.resolve('https://example.com/?q=private%26data',engine),'https://example.com/?q=private%26data');
 }
 assert.notEqual(new URL(Search.resolve('same query','yahoo')).host,new URL(Search.resolve('same query','yahoo-jp')).host);
});

test('regional recommendations are opt-in data and never migrate or overwrite saved preferences',async()=>{
 assert.deepEqual(Search.REGION_RECOMMENDATIONS,{CN:'baidu',KR:'naver',CZ:'seznam',VN:'coccoc',DE:'ecosia',JP:'yahoo-jp',US:'yahoo'});
 assert.deepEqual(Search.GLOBAL_RECOMMENDATIONS,['brave']);assert.equal(Search.recommendedEngine(' kr '),'naver');assert.equal(Search.recommendedEngine('RU'),null);assert.equal(Search.recommendedEngine('constructor'),null);
 for(const engine of IDS){const saved=store({mouseSearch:{engine},quadroStartPage:{searchEngine:'google'}}),service=await Search.create({store:saved,region:'CN'});assert.equal(service.state().engine,engine);assert.deepEqual(saved.writes,[]);}
 const blank=store();assert.equal((await Search.create({store:blank,region:'JP'})).state().engine,'google');assert.deepEqual(blank.writes,[]);
});

test('new choices survive restart and legacy migration while private choices stay in RAM',async()=>{
 for(const engine of Object.keys(NEW_URLS)){
  const saved=store(),normal=await Search.create({store:saved});await normal.set(engine);assert.equal((await Search.create({store:saved})).state().engine,engine);
  const legacy=store({quadroStartPage:{searchEngine:engine}});assert.equal((await Search.create({store:legacy})).state().engine,engine);assert.deepEqual(legacy.writes,[{mouseSearch:{engine,syncEngine:'google'}}]);
  const forbidden={get(){throw Error('private profile read');},set(){throw Error('private profile write');}};
  const privateSearch=await Search.create({store:forbidden,privateMode:true,inheritedEngine:engine});assert.equal(privateSearch.state().engine,engine);await privateSearch.set('brave');await privateSearch.flush();assert.equal(normal.state().engine,engine);
 }
});

const SUGGEST_TARGETS={
 baidu:['www.baidu.com','/su','wd'],naver:['ac.search.naver.com','/nx/ac','q'],seznam:['suggest.seznam.cz','/fulltext_ff','phrase'],coccoc:['coccoc.com','/composer/autocomplete','q'],ecosia:['ac.ecosia.org','/autocomplete','q'],brave:['search.brave.com','/api/suggest','q'],yahoo:['search.yahoo.com','/sugg/os','command']
};
test('each new autocomplete uses only its chosen provider and does not forward account metadata',async()=>{
 const query='сыр 東京 한글 Việt Nam & C++';
 for(const [engine,[host,path,key]]of Object.entries(SUGGEST_TARGETS)){
  const calls=[],service=Suggest.create({search:{state:()=>({engine})},transport:async(url,options)=>{calls.push({url,options});return JSON.stringify([query,[query+' поиск']]);}});
  const result=await service.suggest({client:'home-one',engine,query,locale:'en',history:['private history'],cookie:'private cookie',accountId:2});
  assert.deepEqual(result,{engine,suggestions:[query+' поиск']});assert.equal(calls.length,1);
  const url=new URL(calls[0].url);assert.equal(url.protocol,'https:');assert.equal(url.hostname,host);assert.equal(url.pathname,path);assert.equal(url.searchParams.get(key),query);assert.equal(url.hash,'');
  assert.equal(calls[0].url.includes('private'),false);assert.equal(calls[0].url.includes('firefox'),false);assert.equal(url.searchParams.has('utm_source'),false);
 }
});

test('unsupported, private, URL and mismatched requests make zero autocomplete network calls',async()=>{
 let calls=0;
 for(const engine of IDS){
  const service=Suggest.create({privateMode:true,search:{state:()=>({engine})},transport:async()=>{calls++;return '[]';}});
  assert.deepEqual((await service.suggest({client:'home-one',engine,query:'private search'})).suggestions,[]);
 }
 for(const engine of ['yahoo-jp','unknown']){
  const service=Suggest.create({search:{state:()=>({engine})},transport:async()=>{calls++;return '[]';}});
  assert.equal(Suggest.supportsSuggestions(engine),false);assert.deepEqual(await service.suggest({client:'home-one',engine,query:'日本 検索'}),{engine,suggestions:[]});
 }
 const service=Suggest.create({search:{state:()=>({engine:'naver'})},transport:async()=>{calls++;return '[]';}});
 for(const args of [{engine:'baidu',query:'plain search'},{engine:'naver',query:'https://private.example/?token=secret'}])await service.suggest({client:'home-one',...args});
 assert.equal(calls,0);assert.throws(()=>Suggest.suggestionURL('yahoo-jp','日本 検索'));assert.throws(()=>Suggest.suggestionURL('constructor','plain search'));
});

test('failed international providers do not fall back to another engine',async()=>{
 for(const engine of Object.keys(SUGGEST_TARGETS)){
  const calls=[],service=Suggest.create({search:{state:()=>({engine})},transport:async url=>{calls.push(url);throw Error('provider unavailable');}});
  assert.deepEqual(await service.suggest({client:'home-one',engine,query:'mouse browser'}),{engine,suggestions:[]});assert.equal(calls.length,1);assert.equal(new URL(calls[0]).hostname,SUGGEST_TARGETS[engine][0]);
 }
});

test('late Naver data cannot repaint a selection changed to Yahoo Japan',async()=>{
 let engine='naver',finish,calls=0;
 const service=Suggest.create({search:{state:()=>({engine})},transport:()=>{calls++;return new Promise(resolve=>finish=resolve);}});
 const first=service.suggest({client:'home-one',engine,query:'mouse browser'});engine='yahoo-jp';
 assert.deepEqual(await service.suggest({client:'home-one',engine,query:'mouse browser'}),{engine:'yahoo-jp',suggestions:[]});
 finish('["mouse browser",["late Naver suggestion"]]');assert.deepEqual((await first).suggestions,[]);assert.equal(calls,1);
});
