'use strict';
const {randomUUID}=require('node:crypto');
const {isIP}=require('node:net');
const {GOOGLE_TRANSLATE}=require('./mouse-extension-defaults.cjs');
const {detectLanguage}=require('./mouse-translation-language.cjs');
const {inlinePage,samplePage}=require('./mouse-translation-page.cjs');

const TARGETS=new Set('en ru uk hi fa tr pt kk uz ar ur id es it fr de zh-CN ms ja ko zh-TW az hy ka ky tg mn be pl cs sk ro hu bg sr hr sl lt lv et fi sv da no nl el he sw vi th bn ta te mr gu ml pa ne my km lo tl ca eu gl af sq mk is ga cy ps am'.split(' '));

// Restrict Google translation to eligible pages, even for a manual action.
function publicPage(value){
 try{
  if(typeof value!=='string'||value.length>4096)return '';
  const u=new URL(value),host=u.hostname.replace(/\.$/,'');
  if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.port||
     isIP(host)||!host.includes('.')||!/^([a-z\d-]+\.)+[a-z][a-z\d-]+$/.test(host)||
     /(?:^|\.)(?:localhost|local|internal|home|intranet|lan|arpa|test|invalid|onion|translate\.goog|translate\.googleusercontent\.com|web\.telegram\.org|web\.whatsapp\.com|chatgpt\.com|mail\.google\.com|claude\.ai|chat\.deepseek\.com|gemini\.google\.com|alice\.yandex\.ru|web2?\.wechat\.com|wx[28]?\.qq\.com|discord\.com|messenger\.com|docs\.google\.com|drive\.google\.com)$/i.test(host)||
     /(^|\.)(?:translate\.google\.|accounts\.|auth\.|login\.|mail\.|onlinebank\.)/i.test(host))return '';
  u.hash='';
  if(/(?:^|\/)(?:sign[-_]?in|log[-_]?in|logout|oauth2?|auth|authorize|sso|password|reset|callback|checkout|payment|account|profile|private|invite|messages|inbox|messenger|direct|im)(?:\/|$)/i.test(decodeURIComponent(u.pathname)))return '';
  for(const key of u.searchParams.keys())if(/(?:token|passw|secret|session|credential|api.?key|signature|^key$|^code$|^auth|^state$|^sid$|^sig$|^jwt$|^email$)/i.test(key))return '';
  return u.href;
 }catch{return '';}
}
async function requestBatch(texts,target,signal){
 if(!TARGETS.has(target)||!texts.length||texts.length>64)throw Error('Invalid translation batch');
 // No page address, cookies, HTML, form data, referrer or navigation. The
 // service returns one [translation, language] pair per q in input order.
 const url='https://translate.googleapis.com/translate_a/t?client=gtx&sl=auto&tl='+target;
 const response=await fetch(url,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',
  referrerPolicy:'no-referrer',body:new URLSearchParams(texts.map(text=>['q',text])),
  signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])});
 if(!response.ok||!response.body||!/^application\/json\b/i.test(response.headers.get('content-type')||''))throw Error('Translation unavailable');
 const reader=response.body.getReader(),decoder=new TextDecoder();
 let body='';
 while(true){
  const {done,value}=await reader.read();
  if(done)break;
  body+=decoder.decode(value,{stream:true});
  if(body.length>128000){await reader.cancel();throw Error('Translation too large');}
 }
 const pairs=JSON.parse(body+decoder.decode());
 if(!Array.isArray(pairs)||pairs.length!==texts.length)throw Error('Incomplete translation');
 return pairs.map(pair=>{
  if(!Array.isArray(pair)||typeof pair[0]!=='string'||!pair[0].trim()||pair[0].length>15000)throw Error('Unexpected translation');
  return pair[0];
 });
}

const INLINE='('+inlinePage.toString()+')';
function inPage(r,kind,data={}){
 const input={kind,id:r.job,url:r.raw,...data};
 if(r.execute)return r.execute(input);
 return r.wc.executeJavaScriptInIsolatedWorld(1492,[{code:INLINE+'('+JSON.stringify(input)+')'}]);
}
const SAMPLE='('+samplePage.toString()+')()';
// Electron's WebContents execution wrapper waits for did-stop-loading. The
// private, typed preload route calls the same isolated-world API in renderer
// instead. Bind every operation to its real frame and per-document nonce.
function createPageExecutor(wc,{acceptDocument=()=>true,onDocument=()=>{},timeout=5000}={}){
 const pending=new Map();let document=null,disposed=false;
 const current=(binding,raw=binding?.raw)=>!!binding&&!!document&&!disposed&&!wc.isDestroyed()&&
  document.documentToken===binding.documentToken&&document.frame===binding.frame&&
  wc.mainFrame===binding.frame&&wc.getURL()===raw;
 function settle(id,ok,value){
  const item=pending.get(id);if(!item)return;
  pending.delete(id);clearTimeout(item.timer);
  if(ok)item.resolve(value);else item.reject(Error('Page translation document unavailable'));
 }
 function invalidate(){document=null;for(const id of pending.keys())settle(id,false);}
 function receiveDocument(event,packet){
  if(disposed||wc.isDestroyed()||!acceptDocument()||event.sender!==wc||event.senderFrame!==wc.mainFrame||
     !packet||typeof packet.documentToken!=='string'||!/^[a-f0-9]{32}$/.test(packet.documentToken)||
     typeof packet.url!=='string'||packet.url!==wc.getURL()||!publicPage(packet.url))return;
  const same=current(document)&&document.raw===packet.url&&document.documentToken===packet.documentToken;
  if(!same){invalidate();document={frame:event.senderFrame,raw:packet.url,documentToken:packet.documentToken};}
  onDocument(!same);
 }
 function receiveResult(event,packet){
  const item=packet&&pending.get(packet.requestId);
  if(!item||event.sender!==wc||event.senderFrame!==item.binding.frame||
     packet.documentToken!==item.binding.documentToken||packet.url!==item.raw)return;
  if(!current(item.binding,item.raw)){settle(packet.requestId,false);return;}
  let bounded=false;
  try{bounded=(JSON.stringify(packet.value)?.length||0)<=1100000;}catch{}
  settle(packet.requestId,packet.ok===true&&bounded,packet.value);
 }
 function run(binding,op){
  const raw=op.kind==='restore'?wc.getURL():binding.raw;
  if(!current(binding,raw)||pending.size>=8)return Promise.reject(Error('Page translation document unavailable'));
  const requestId=randomUUID(),input=op.kind==='restore'?{...op,url:raw}:op;
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>settle(requestId,false),timeout);timer.unref?.();
   pending.set(requestId,{binding,raw,timer,resolve,reject});
   try{binding.frame.send('mouse:translation-evaluate',{requestId,documentToken:binding.documentToken,url:raw,op:input});}
   catch{settle(requestId,false);}
  });
 }
 function probe(){try{if(!disposed&&!wc.isDestroyed())wc.mainFrame.send('mouse:translation-probe');}catch{}}
 function dispose(){
  if(disposed)return;disposed=true;invalidate();
  wc.ipc.removeListener('mouse:translation-document',receiveDocument);wc.ipc.removeListener('mouse:translation-result',receiveResult);
  wc.removeListener('destroyed',dispose);
 }
 wc.ipc.on('mouse:translation-document',receiveDocument);wc.ipc.on('mouse:translation-result',receiveResult);wc.once('destroyed',dispose);
 return {get document(){return current(document)&&document.raw===wc.getURL()?document:null;},run,probe,invalidate,dispose};
}
function createPageTranslation({browser,extensions,available,locale,delay=400,late=1800,translate=withStaticFallback}){
 const records=new WeakMap(),transports=new WeakMap(),attached=new WeakSet(),navigating=new WeakSet();
 const enabled=()=>!browser.privateMode&&!browser.disposed&&available()&&extensions.chromiumId(GOOGLE_TRANSLATE.id)===GOOGLE_TRANSLATE.id;
 const language=()=>locale()==='en'?'en':'ru';
 function inspect(tab){
  if(!tab||tab.internal||tab.lane==='side'||tab.previewOf||tab.provider||tab.ephemeral||tab.managedExtension||
     tab.privateMode||tab.error||navigating.has(tab)||tab.project!==browser.project||browser.tabs.get(tab.id)!==tab||!enabled())return null;
  const bank=browser.mouseDesktops?.bank;
  if(bank&&(!bank.active||bank.members[tab.id]!==bank.active))return null;
  const wc=tab.view?.webContents;
  if(!wc||wc.isDestroyed()||wc.session!==browser.session)return null;
  const raw=wc.getURL();
  if(!publicPage(raw))return null;
  const transport=transports.get(tab),document=transport?.document;
  if(wc.ipc&&!document)return null;
  return {wc,raw,epoch:tab.navigationEpoch||0,frame:wc.mainFrame,room:bank?.active,
   ...(document?{documentToken:document.documentToken,execute:op=>transport.run(document,op)}:{})};
 }
 function matches(tab,binding){
  const now=inspect(tab);
  return !!now&&now.room===binding.room&&now.wc===binding.wc&&now.frame===binding.frame&&now.raw===binding.raw&&now.epoch===binding.epoch&&now.documentToken===binding.documentToken;
 }
 async function undo(r){
  try{if(r.job&&!r.wc.isDestroyed()&&r.wc.mainFrame===r.frame)await inPage(r,'restore');}catch{/* A replaced document has no nodes to restore. */}
 }
 function clear(tab){
  const r=records.get(tab);
  if(!r)return;
  clearTimeout(r.timer);records.delete(tab);r.abort?.abort();void undo(r);
  if(r.token&&!browser.disposed)browser.pageStateChanged(tab);
 }
 function schedule(tab,resample=false){
  if(!tab.visible)return;
  const previous=records.get(tab);
  if(previous&&matches(tab,previous)&&(!resample||previous.token!==undefined||previous.status))return;
  if(previous)clear(tab);
  const owner=inspect(tab);if(!owner)return;
  const r={...owner};records.set(tab,r);
  const alive=()=>records.get(tab)===r&&matches(tab,r)&&tab.visible;
  async function scan(attempt=0){
   if(!alive()){if(records.get(tab)===r)clear(tab);return;}
   try{
    const result=await (r.execute?r.execute({kind:'sample'}):r.wc.executeJavaScriptInIsolatedWorld(1492,[{code:SAMPLE}]));
    if(!alive()||!result||typeof result.text!=='string'||typeof result.declared!=='string')return;
    const text=result.text.slice(0,6000),declared=result.declared.slice(0,40);
    // Hold language codes only. Switching the Mouse interface language does
    // not require a second pass over the document or a network operation.
    r.ru=detectLanguage(text,declared,'ru');r.en=detectLanguage(text,declared,'en');
    if(!r.ru&&!r.en)return;
    r.token=randomUUID();browser.pageStateChanged(tab);
   }catch{/* A document may be replaced, suspended, or closed mid-read. */}
   finally{
    if(records.get(tab)===r&&!tab.visible&&!r.token)clear(tab);
    // Initial parser/SPA content can be sparse. Keep retries bounded and
    // restart only on document-ready/load milestones, never after dismissal.
    else if(alive()&&r.token===undefined&&attempt<4){r.timer=setTimeout(()=>scan(attempt+1),late);r.timer.unref?.();}
   }
  }
  r.timer=setTimeout(()=>scan(),delay);r.timer.unref?.();
 }
 function attach(tab){
  if(attached.has(tab))return;attached.add(tab);
  const wc=tab.view.webContents;
  if(wc.ipc){
   const transport=createPageExecutor(wc,{acceptDocument:()=>!navigating.has(tab),onDocument:changed=>{
    if(changed)clear(tab);schedule(tab,true);
   }});
   transports.set(tab,transport);transport.probe();
  }
  const ready=()=>{navigating.delete(tab);transports.get(tab)?.probe();schedule(tab,true);};
  wc.on('did-start-navigation',(_event,_url,inPlace,main)=>{
   if(!main)return;
   navigating.add(tab);
   // A hash/SPA commit keeps the same DOM. Restore after its new URL is
   // known, so queued preload IPC cannot lose the undo to the URL change.
   if(!inPlace){clear(tab);transports.get(tab)?.invalidate();}
  });
  wc.on('did-navigate',ready);
  wc.on('dom-ready',()=>{transports.get(tab)?.probe();schedule(tab,true);});
  wc.on('did-stop-loading',ready);
  wc.on('did-navigate-in-page',(_e,_url,main)=>{if(main){clear(tab);ready();}});
  wc.once('destroyed',()=>{const r=records.get(tab);clearTimeout(r?.timer);records.delete(tab);r?.abort?.abort();});
 }
 function snapshot(tab){
  const r=records.get(tab);
  if(!r?.token||!matches(tab,r))return {};
  if(r.status)return {translationId:r.token,translationStatus:r.status,translationTarget:r.target};
  return {translationId:r.token,translationRu:r.ru,translationEn:r.en};
 }
 function refresh(){
  for(const tab of browser.tabs.values()){
   if(!enabled())clear(tab);else schedule(tab);
  }
 }
 function display(tab,r,state){
  if(records.get(tab)!==r)return;
  r.status=state;r.token=randomUUID();
  if(!browser.disposed)browser.pageStateChanged(tab);
 }
 async function run(tab,r){
  const current=()=>records.get(tab)===r&&!r.abort.signal.aborted&&matches(tab,r)&&tab.visible&&r.locale===language();
  const check=()=>{if(!current())throw Error('Translation cancelled');};
  let count=0;
  try{
   check();
   const result=await inPage(r,'collect',{refresh:r.refresh});check();
   count=result?.retained||0;
   if(count&&!result.texts.length){display(tab,r,result.truncated?'partial':'done');return;}
   if(!result?.texts?.length){display(tab,r,'empty');return;}
   const texts=result.texts;let index=0;
   async function worker(){
    for(;;){
     check();
     if(index>=texts.length)return;
     const start=index;
     let size=0;
     while(index<texts.length&&index-start<64&&size+texts[index].length<=3200)size+=texts[index++].length;
     if(start===index)throw Error('Text too long');
     const lines=await translate(texts.slice(start,index),r.target,r.abort.signal);
     check();
     const applied=await inPage(r,'apply',{start,lines});
     check();
     if(!Number.isInteger(applied))throw Error('Document changed');
     count+=applied;
    }
   }
   await Promise.all([worker(),worker(),worker()]);
   check();
   display(tab,r,!count?'empty':result.truncated?'partial':'done');
  }catch{
   if(records.get(tab)!==r)return;
   if(!current()){
    // A same-document transition has not committed its new URL yet. Stop
    // batches now, but let the commit handler restore any written nodes.
    if(navigating.has(tab)){r.abort.abort();return;}
    clear(tab);return;
   }
   r.abort.abort();
   // A provider failure must not leave a partially translated document
   // without a reliable way back to the original.
   await undo(r);
   display(tab,r,'error');
  }
 }
 function start(tab,binding,lang,refresh=false){
  if(!tab.visible||!matches(tab,binding)||!TARGETS.has(lang))return false;
  const old=records.get(tab);
  if(old?.status==='working')return false;
  clearTimeout(old?.timer);old?.abort?.abort();
  const {wc,raw,epoch,frame,room,documentToken,execute}=binding;
  const r={wc,raw,epoch,frame,room,documentToken,execute,target:lang,locale:language(),refresh:refresh?old?.job:undefined,job:randomUUID(),abort:new AbortController()};
  records.set(tab,r);display(tab,r,'working');void run(tab,r);
  return true;
 }
 function contextItem(tab){
  const owner=inspect(tab);if(!owner)return null;
  const lang=language(),r=records.get(tab);
  const reset=r&&matches(tab,r)&&['done','partial','working'].includes(r.status);
  const label=reset?r.status==='working'?(lang==='en'?'Cancel translation':'Отменить перевод'):
   (lang==='en'?'Show original':'Показать оригинал'):(lang==='en'?'Translate page to English':'Перевести страницу на русский');
  return {id:'mouse-context-translate',label,click:()=>{
   if(!tab.visible||!matches(tab,owner)||lang!==language()||records.get(tab)!==r)return false;
   if(!reset)return start(tab,owner,lang);
   clear(tab);return true;
  }};
 }
 function respond({id,token,action,target,language:chosen}={}){
  const tab=browser.tabs.get(id),r=records.get(tab);
  if(!r?.token||r.token!==token||!matches(tab,r)||!tab.visible||target!==language())return false;
  const offered=!r.status&&!!r[target],retry=['error','empty'].includes(r.status);
  const active=['done','partial'].includes(r.status);
  if(action==='translate'&&(retry||offered))return start(tab,r,retry?r.target:target);
  if(action==='language'&&(retry||offered||active)&&TARGETS.has(chosen))return start(tab,r,chosen,active&&chosen===r.target);
  if(action==='refresh'&&active)return start(tab,r,r.target,true);
  if(action==='original'&&['done','partial','working'].includes(r.status)){clear(tab);return true;}
  if(action!=='dismiss')return false;
  r.token='';browser.pageStateChanged(tab);return true;
 }
 return {attach,schedule,snapshot,contextItem,respond,refresh};
}
// Adapted from jeep-jim/margelet index.html. Use the free GTranslate static
// widget on a detached, ephemeral text-only page. No preload, site privileges,
// cookies, real URL, markup or contact with the visible document.
const WIDGET='https://cdn.gtranslate.net/widgets/latest/dropdown.js';
const LIB='https://cdn.gtranslate.net/widgets/latest/lib.min.js';
const STATIC='data:text/html;charset=utf-8,'+encodeURIComponent('<!doctype html><html><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src https://cdn.gtranslate.net/widgets/latest/; style-src \'unsafe-inline\'; connect-src https://translate-pa.googleapis.com; base-uri \'none\'; form-action \'none\'"></head><body><div class="gtranslate_wrapper notranslate"></div><main></main></body></html>');
function allowedWidgetURL(url,type,method){
 if(type==='mainFrame')return url===STATIC;
 if(type==='script')return method==='GET'&&(url===WIDGET||url===LIB);
 try{
  const u=new URL(url);
  return (method==='POST'||method==='OPTIONS')&&type==='xhr'&&!u.username&&!u.password&&
   u.origin==='https://translate-pa.googleapis.com'&&u.pathname==='/v1/translateHtml';
 }catch{return false;}
}
function translateStatic({texts,target,src}){
 const main=document.querySelector('main');
 const rows=texts.map(text=>{const p=document.createElement('p');p.textContent=text;main.appendChild(p);return p;});
 window.gtranslateSettings={default_language:'auto',native_language_names:true,
  languages:[...new Set(['en','ru','uk','hi','fa','tr','pt','kk','uz','ar','ur','id','es','it','fr','de','zh-CN','ms',target])],
  wrapper_selector:'.gtranslate_wrapper'};
 return new Promise(resolve=>{
  const script=document.createElement('script');
  script.src=src;
  const timer=setInterval(()=>{
   const translator=window.__GT?.translator;
   if(!translator?.finished&&!translator?.error)return;
   clearInterval(timer);
   resolve(translator.error?null:rows.map(n=>n.textContent));
  },120);
  script.onerror=()=>{clearInterval(timer);resolve(null);};
  script.onload=()=>window.doGTranslate('auto|'+target);
  document.body.append(script);
 });
}
let widgetSession;
async function widgetBatch(texts,target,signal,runtime){
 if(!TARGETS.has(target)||!texts.length||texts.length>64||signal.aborted)throw Error('Cancelled');
 const {session,WebContentsView}=runtime||require('electron');
 if(!widgetSession){
  const isolated=session.fromPartition('mouse-static-'+randomUUID(),{cache:false});
  isolated.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
  isolated.setPermissionCheckHandler(()=>false);
  isolated.on('will-download',e=>e.preventDefault());
  isolated.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!allowedWidgetURL(d.url,d.resourceType,d.method)}));
  widgetSession=isolated;
 }
 const view=new WebContentsView({webPreferences:{session:widgetSession,sandbox:true,contextIsolation:true,
  nodeIntegration:false,webSecurity:true,webviewTag:false,backgroundThrottling:false,disableDialogs:true}});
 const wc=view.webContents;
 let cancel;
 const stop=AbortSignal.any([signal,AbortSignal.timeout(14000)]);
 try{
  wc.setWindowOpenHandler(()=>({action:'deny'}));
  wc.on('will-navigate',e=>e.preventDefault());
  wc.on('will-attach-webview',e=>e.preventDefault());
  const result=await Promise.race([
   new Promise(resolve=>{cancel=()=>resolve(null);stop.addEventListener('abort',cancel,{once:true});}),
   (async()=>{
     await wc.loadURL(STATIC);
     if(stop.aborted||wc.getURL()!==STATIC)return null;
     return wc.executeJavaScript('('+translateStatic.toString()+')('+JSON.stringify({texts,target,src:WIDGET})+')');
   })()
  ]);
  if(stop.aborted||!Array.isArray(result)||result.length!==texts.length||
     result.some(t=>typeof t!=='string'||!t.trim()||t.length>15000))throw Error('Incomplete static translation');
  return result;
 }finally{
  stop.removeEventListener('abort',cancel);
  if(!wc.isDestroyed())wc.close({waitForBeforeUnload:false});
 }
}
async function withStaticFallback(texts,target,signal){
 try{return await requestBatch(texts,target,signal);}
 catch(error){
  if(signal.aborted||!TARGETS.has(target))throw error;
  return widgetBatch(texts,target,signal);
 }
}

module.exports={widgetBatch,allowedWidgetURL,publicPage,requestBatch,samplePage,createPageExecutor,createPageTranslation};
