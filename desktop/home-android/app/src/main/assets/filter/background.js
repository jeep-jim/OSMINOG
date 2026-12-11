/* No request history, page counters or private URL persistence. */
(()=>{
 'use strict';
 const SOURCES=[{id:'easylist',url:'https://easylist-downloads.adblockplus.org/easylist.txt'},{id:'ruadlist',url:'https://easylist-downloads.adblockplus.org/ruadlist.txt'}];
 const MAX_BYTES=8*1024*1024,INTERVAL=12*60*60*1000,context=new MouseFilterAdapter.RequestContext();
 let settings={enabled:true,hosts:new Set()},engine=MouseFilter.compile([MouseFilter.SEED_RULES]),port=null,texts=[],updating=false,ready=false,loading=null;
 // The Shorts fallback receives only the on/off decision for its own host.
 // Do not expose host lists, ports to native policy or a page-to-filter channel.
 let receivedPolicy=false;
 const youtubePorts=new Map();
 const protects=host=>receivedPolicy&&ready&&settings.enabled&&!settings.hosts.has(host);
 MouseYouTubeAds.install(browser.webRequest,protects);
 function publishYouTube(){
  for(const [target,host] of youtubePorts){
   try{target.postMessage({enabled:protects(host)});}catch{youtubePorts.delete(target);}
  }
 }
 // The geometry channel only distributes native chrome dimensions.
 // Content scripts cannot send native messages or change the filter policy.
 let pageInsets={type:'page-insets',top:0,bottom:0,width:1};const pagePorts=new Set();
 browser.runtime.onConnect.addListener(candidate=>{
  const sender=candidate.sender;
  if(sender?.id!==browser.runtime.id||sender?.frameId!==0){candidate.disconnect();return;}
  if(candidate.name==='mouse-youtube-shorts'){
   const host=MouseYouTubeAds.host(sender.url);
   if(!host||!Number.isSafeInteger(sender.tab?.id)||sender.tab.id<0){candidate.disconnect();return;}
   youtubePorts.set(candidate,host);
   candidate.onDisconnect.addListener(()=>youtubePorts.delete(candidate));
   try{candidate.postMessage({enabled:protects(host)});}catch{youtubePorts.delete(candidate);}
   return;
  }
  if(candidate.name!=='mouse-page-insets'){candidate.disconnect();return;}
  pagePorts.add(candidate);candidate.onDisconnect.addListener(()=>pagePorts.delete(candidate));
  try{candidate.postMessage(pageInsets);}catch{pagePorts.delete(candidate);}
 });
 const sha=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),x=>x.toString(16).padStart(2,'0')).join('');
 function valid(text){
  if(typeof text!=='string'||new TextEncoder().encode(text).length>MAX_BYTES||!/^\uFEFF?\[Adblock(?: Plus)? [\d.]+\]/.test(text)||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text))throw Error('Invalid filter list');
  const lines=text.split(/\r?\n/);if(lines.length<50||lines.length>250000||lines.some(x=>/^\s*%include\b/i.test(x)))throw Error('Incomplete filter list');return text;
 }
 function send(value){try{port?.postMessage(value);}catch{}}
 async function usable(text){valid(text);if((await MouseFilter.compileAsync([text])).blockCount<10)throw Error('Empty built-in subscription');return text;}
 let bundledManifest=null;
 async function bundled(source){
  if(!bundledManifest){
   const response=await fetch(browser.runtime.getURL('list-manifest.json'));if(!response.ok)throw Error('Bundled manifest unavailable');const value=await response.json();
   if(value?.schema!==1||!Array.isArray(value.lists)||value.lists.length!==SOURCES.length)throw Error('Invalid bundled manifest');
   for(const known of SOURCES){const entries=value.lists.filter(x=>x.id===known.id),item=entries[0];if(entries.length!==1||item.url!==known.url||item.file!==known.id+'.txt'||!Number.isSafeInteger(item.bytes)||item.bytes<1||item.bytes>MAX_BYTES||! /^[a-f0-9]{64}$/.test(item.sha256)||!Number.isFinite(Date.parse(item.updatedAt))||Date.parse(item.updatedAt)>Date.now()+300000)throw Error('Invalid bundled subscription');}
   bundledManifest=value;
  }
  const item=bundledManifest.lists.find(x=>x.id===source.id),response=await fetch(browser.runtime.getURL(item.file));if(!response.ok)throw Error('Bundled filter unavailable');const text=await response.text();
  if(new TextEncoder().encode(text).length!==item.bytes||await sha(text)!==item.sha256)throw Error('Bundled filter checksum mismatch');return usable(text);
 }
 async function load(){
  const cached=await browser.storage.local.get(['lists']),loaded=[];
  for(const source of SOURCES){
   const record=cached.lists?.[source.id];let text=null;
   try{if(record?.schema===1&&record.url===source.url&&Number.isFinite(record.updatedAt)&&record.updatedAt>0&&record.updatedAt<=Date.now()+300000&&record.sha256===await sha(record.text))text=await usable(record.text);}catch{}
   if(!text)text=await bundled(source);
   loaded.push(text);
  }
  // Desktop uses its seed only when no subscription is usable, never on top
  // of full EasyList/RU AdList. Keep successful policy semantics identical.
  const replacement=await MouseFilter.compileAsync(loaded);if(replacement.blockCount<10)throw Error('No network rules');
  texts=loaded;engine=replacement;ready=true;
 }
 async function update(){
  if(!ready||updating)return;updating=true;
  try{
   const old=await browser.storage.local.get(['lists','checkedAt']);if(Number.isFinite(old.checkedAt)&&Date.now()-old.checkedAt<INTERVAL)return;
   const replacements=[],records={};
   for(const source of SOURCES){
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);let reader;
    try{
     const response=await fetch(source.url,{credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal,headers:{Accept:'text/plain'}});
     if(!response.ok||!response.body||Number(response.headers.get('content-length'))>MAX_BYTES||! /^(text\/plain|application\/octet-stream)(;|$)/i.test(response.headers.get('content-type')||'text/plain'))throw Error('Filter update unavailable');
     reader=response.body.getReader();let size=0;const chunks=[];
     for(;;){const value=await reader.read();if(value.done)break;size+=value.value.byteLength;if(size>MAX_BYTES)throw Error('Filter update too large');chunks.push(value.value);}
     const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.length;}
     const text=await usable(new TextDecoder('utf-8',{fatal:true}).decode(bytes));replacements.push(text);records[source.id]={schema:1,url:source.url,text,sha256:await sha(text),updatedAt:Date.now()};
    }finally{clearTimeout(timeout);try{await reader?.cancel();}catch{}}
   }
   const replacement=await MouseFilter.compileAsync(replacements);if(replacement.blockCount<10)throw Error('No network rules');
   // Commit verified cache before changing the live policy. A failed update
   // leaves both the previous policy and previous complete cache intact.
   await browser.storage.local.set({lists:records,checkedAt:Date.now()});texts=replacements;engine=replacement;send({type:'updated',rules:engine.count});
  }catch{send({type:'update-failed'});}finally{updating=false;}
 }
 browser.webNavigation.onBeforeNavigate.addListener(d=>context.before(d));
 browser.webNavigation.onCommitted.addListener(d=>context.committed(d));
 browser.webNavigation.onHistoryStateUpdated.addListener(d=>context.committed(d));
 browser.tabs.onRemoved.addListener(id=>context.removed(id));
 browser.webRequest.onBeforeRequest.addListener(d=>({cancel:MouseFilterAdapter.decision(engine,context,settings,d)}),{urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},['blocking']);
 function connect(){
  try{
   port=browser.runtime.connectNative('mouse_filters');
   port.onMessage.addListener(async value=>{
    if(value?.type==='page-insets'&&['top','bottom','width'].every(k=>Number.isSafeInteger(value[k])&&value[k]>=0&&value[k]<=32768)&&value.width>0){
     pageInsets={type:'page-insets',top:value.top,bottom:value.bottom,width:value.width};
     for(const target of pagePorts)try{target.postMessage(pageInsets);}catch{pagePorts.delete(target);}
     return;
    }
    if(value?.type==='settings'&&Number.isSafeInteger(value.revision)&&value.revision>0&&typeof value.enabled==='boolean'&&Array.isArray(value.hosts)&&value.hosts.length<=500&&value.hosts.every(x=>typeof x==='string'&&MouseFilterAdapter.host('https://'+x)===x)){
     settings={enabled:value.enabled,hosts:new Set(value.hosts)};receivedPolicy=true;
     if(ready)publishYouTube();
     try{
      if(!ready){if(!loading)loading=load().finally(()=>{loading=null;});await loading;publishYouTube();}
      send({type:'ready',revision:value.revision,rules:engine.count});void update();
     }catch{send({type:'failed'});}
    }else if(value?.type==='update')void update();
   });
   port.onDisconnect.addListener(()=>{port=null;receivedPolicy=false;publishYouTube();setTimeout(connect,1000);});
   port.postMessage({type:'hello'});
  }catch{setTimeout(connect,1000);}
 }
 browser.alarms.create('mouse-filter-update',{periodInMinutes:720});browser.alarms.onAlarm.addListener(a=>{if(a.name==='mouse-filter-update')void update();});connect();
})();
