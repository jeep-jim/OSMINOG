'use strict';

// Mouse owns one preference for address-bar and start-page searches. Private
// workspaces receive its value at entry and keep any later choice in RAM only.
const DEFAULT='google';
const ENGINES=Object.freeze([
 Object.freeze({id:'google',name:'Google',home:'https://www.google.com/',search:'https://www.google.com/search?q='}),
 Object.freeze({id:'bing',name:'Bing',home:'https://www.bing.com/',search:'https://www.bing.com/search?q='}),
 Object.freeze({id:'duckduckgo',name:'DuckDuckGo',home:'https://duckduckgo.com/',search:'https://duckduckgo.com/?q='}),
 Object.freeze({id:'yandex',name:'Яндекс',home:'https://yandex.ru/',search:'https://yandex.ru/search/?text='}),
 Object.freeze({id:'baidu',name:'Baidu · 百度',home:'https://www.baidu.com/',search:'https://www.baidu.com/s?ie=utf-8&wd='}),
 Object.freeze({id:'naver',name:'Naver · 네이버',home:'https://www.naver.com/',search:'https://search.naver.com/search.naver?where=nexearch&ie=utf-8&query='}),
 Object.freeze({id:'seznam',name:'Seznam',home:'https://www.seznam.cz/',search:'https://search.seznam.cz/?q='}),
 Object.freeze({id:'coccoc',name:'Cốc Cốc',home:'https://coccoc.com/search',search:'https://coccoc.com/search?query='}),
 Object.freeze({id:'ecosia',name:'Ecosia',home:'https://www.ecosia.org/',search:'https://www.ecosia.org/search?q='}),
 Object.freeze({id:'brave',name:'Brave Search',home:'https://search.brave.com/',search:'https://search.brave.com/search?q='}),
 Object.freeze({id:'yahoo',name:'Yahoo',home:'https://search.yahoo.com/',search:'https://search.yahoo.com/search?p='}),
 Object.freeze({id:'yahoo-jp',name:'Yahoo! JAPAN',home:'https://search.yahoo.co.jp/',search:'https://search.yahoo.co.jp/search?ei=UTF-8&p='})
]);
// Suggestions for an explicit future region picker, not automatic defaults.
// Existing profiles and private workspaces never consult location or this map.
const REGION_RECOMMENDATIONS=Object.freeze({CN:'baidu',KR:'naver',CZ:'seznam',VN:'coccoc',DE:'ecosia',JP:'yahoo-jp',US:'yahoo'});
const GLOBAL_RECOMMENDATIONS=Object.freeze(['brave']);
function recommendedEngine(region){const key=typeof region==='string'?region.trim().toUpperCase():'';return Object.hasOwn(REGION_RECOMMENDATIONS,key)?REGION_RECOMMENDATIONS[key]:null;}
const known=id=>typeof id==='string'&&ENGINES.some(engine=>engine.id===id);
// Schema 1 is still deployed on older clients and the account service. New
// providers are device-local until the wire negotiates their capabilities.
const SYNC_ENGINES=Object.freeze(['google','bing','duckduckgo','yandex']);
const syncable=id=>SYNC_ENGINES.includes(id);
function selectionFor(data={}){
 const engine=[data.mouseSearch?.engine,data.quadroStartPage?.searchEngine,data.quadroPreferences?.searchEngine].find(known)||DEFAULT;
 const syncEngine=syncable(engine)?engine:[data.mouseSearch?.syncEngine,data.quadroStartPage?.searchEngine,data.quadroPreferences?.searchEngine].find(syncable)||DEFAULT;
 return syncable(engine)?{engine}:{engine,syncEngine};
}
function syncEngineFor(data={}){const selected=selectionFor(data);return selected.syncEngine||selected.engine;}
function importSyncedSearch(data,remote){
 if(!syncable(remote?.engine))throw Error('Несовместимый поисковик синхронизации');
 const local=selectionFor(data);
 return syncable(local.engine)?{engine:remote.engine}:{engine:local.engine,syncEngine:remote.engine};
}
function engineFor(id){if(!known(id))throw Error('Неизвестный поисковик');return ENGINES.find(engine=>engine.id===id);}
function searchURL(query,id=DEFAULT){return new URL(engineFor(id).search+encodeURIComponent(query)).href;}
function resolve(value,id=DEFAULT){
 const engine=engineFor(id),input=String(value??'').trim();
 if(input.length>8192)throw Error('Адрес или запрос слишком длинный');
 if(!input)return engine.home;
 // Keep the shared browser's address rules; search changes only plain queries.
 const candidate=/^[a-z][a-z\d+.-]*:/i.test(input)?input:/^[^\s/]+\.[^\s]+/.test(input)?'https://'+input:searchURL(input,id);
 const url=new URL(candidate);
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('Можно открыть только адрес HTTP или HTTPS без пароля');
 return url.href;
}
function isSearchURL(query,value){
 if(typeof query!=='string'||!query||query.length>8192||typeof value!=='string')return false;
 try{return ENGINES.some(engine=>value===searchURL(query,engine.id));}catch{return false;}
}
async function create({store,privateMode=false,inheritedEngine}={}){
 let engine=DEFAULT,queue=Promise.resolve();
 if(privateMode){if(known(inheritedEngine))engine=inheritedEngine;}
 else{
  const saved=await store.get(['mouseSearch','quadroStartPage','quadroPreferences']);
  // Retain a valid explicit choice if one was stored by a previous shell.
  const selected=selectionFor(saved);engine=selected.engine;
  if(!known(saved.mouseSearch?.engine)&&[saved.quadroStartPage?.searchEngine,saved.quadroPreferences?.searchEngine].some(known))await store.set({mouseSearch:selected});
 }
 const state=()=>({engine,name:engineFor(engine).name,engines:ENGINES.map(({id,name})=>({id,name})),private:privateMode});
 function set(id){
  engineFor(id);
  queue=queue.catch(()=>{}).then(async()=>{
   if(id!==engine){
    if(!privateMode){
     // Read the durable shadow again: a startup cloud apply may have refreshed
     // it since this service was created, without changing a local-only ID.
     const next=saved=>syncable(id)?{engine:id}:{engine:id,syncEngine:syncEngineFor(saved)};
     if(typeof store.mutate==='function')await store.mutate(saved=>{const oldValue=saved.mouseSearch,newValue=next(saved);saved.mouseSearch=newValue;return{mouseSearch:{oldValue,newValue}};});
     else await store.set({mouseSearch:next(await store.get(['mouseSearch','quadroStartPage','quadroPreferences']))});
    }
    engine=id;
   }
   return state();
  });
  return queue;
 }
 return{state,resolve:value=>resolve(value,engine),set,flush:()=>queue};
}
module.exports={DEFAULT,ENGINES,REGION_RECOMMENDATIONS,GLOBAL_RECOMMENDATIONS,recommendedEngine,known,SYNC_ENGINES,syncEngineFor,importSyncedSearch,resolve,isSearchURL,create};
