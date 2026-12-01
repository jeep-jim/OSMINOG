/* No request history, page counters or private URL persistence. */
(()=>{
 'use strict';
 const SOURCES=[{id:'easylist',url:'https://easylist-downloads.adblockplus.org/easylist.txt'},{id:'ruadlist',url:'https://easylist-downloads.adblockplus.org/ruadlist.txt'}];
 const MAX_BYTES=8*1024*1024,INTERVAL=12*60*60*1000,context=new MouseFilterAdapter.RequestContext();
 let settings={enabled:true,hosts:new Set()},engine=MouseFilter.compile([MouseFilter.SEED_RULES]),port=null,texts=[],updating=false,ready=false,loading=null;
 const sha=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),x=>x.toString(16).padStart(2,'0')).join('');
 function valid(text){
  if(typeof text!=='string'||new TextEncoder().encode(text).length>MAX_BYTES||!/^\uFEFF?\[Adblock(?: Plus)? [\d.]+\]/.test(text)||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text))throw Error('Invalid filter list');
  const lines=text.split(/\r?\n/);if(lines.length<50||lines.length>250000||lines.some(x=>/^\s*%include\b/i.test(x)))throw Error('Incomplete filter list');return text;
 }
 function send(value){try{port?.postMessage(value);}catch{}}
 async function load(){
  const cached=await browser.storage.local.get(['lists']),loaded=[];
  for(const source of SOURCES){
   const record=cached.lists?.[source.id];let text=null;
   try{if(record?.url===source.url&&record.updatedAt<=Date.now()+300000&&record.sha256===await sha(record.text))text=valid(record.text);}catch{}
   if(!text){const response=await fetch(browser.runtime.getURL(source.id+'.txt'));if(!response.ok)throw Error('Bundled filter unavailable');text=valid(await response.text());}
   loaded.push(text);
  }
  const replacement=await MouseFilter.compileAsync([MouseFilter.SEED_RULES,...loaded]);if(replacement.blockCount<1)throw Error('No network rules');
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
     const text=valid(new TextDecoder('utf-8',{fatal:true}).decode(bytes));replacements.push(text);records[source.id]={url:source.url,text,sha256:await sha(text),updatedAt:Date.now()};
    }finally{clearTimeout(timeout);try{await reader?.cancel();}catch{}}
   }
   const replacement=await MouseFilter.compileAsync([MouseFilter.SEED_RULES,...replacements]);if(replacement.blockCount<1)throw Error('No network rules');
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
    if(value?.type==='settings'&&Number.isSafeInteger(value.revision)&&value.revision>0&&typeof value.enabled==='boolean'&&Array.isArray(value.hosts)&&value.hosts.length<=500&&value.hosts.every(x=>typeof x==='string'&&MouseFilterAdapter.host('https://'+x)===x)){
     settings={enabled:value.enabled,hosts:new Set(value.hosts)};
     try{
      if(!ready){if(!loading)loading=load().finally(()=>{loading=null;});await loading;}
      send({type:'ready',revision:value.revision,rules:engine.count});void update();
     }catch{send({type:'failed'});}
    }else if(value?.type==='update')void update();
   });
   port.onDisconnect.addListener(()=>{port=null;setTimeout(connect,1000);});
   port.postMessage({type:'hello'});
  }catch{setTimeout(connect,1000);}
 }
 browser.alarms.create('mouse-filter-update',{periodInMinutes:720});browser.alarms.onAlarm.addListener(a=>{if(a.name==='mouse-filter-update')void update();});connect();
})();
