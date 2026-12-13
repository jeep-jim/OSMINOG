'use strict';
const {randomUUID}=require('node:crypto');
const {isIP}=require('node:net');
const {GOOGLE_TRANSLATE}=require('./mouse-extension-defaults.cjs');
const {detectLanguage}=require('./mouse-translation-language.cjs');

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
// Private per-document state in the isolated world. Only text crosses the
// network; references to nodes, original whitespace and undo data stay local.
function inlinePage(op){
 const previous=globalThis.__mouseInlineTranslation;
 function restore(){
  if(!previous)return;
  for(const item of previous.nodes){
   const {node,original,written}=item;
   if(written!==undefined&&node.isConnected&&node.data===written&&node.parentElement===item.parent)node.data=original;
  }
  delete globalThis.__mouseInlineTranslation;
 }
 if(op.kind==='restore'){
  if(previous?.id!==op.id)return false;
  restore();return true;
 }
 const root=document.body;
 if(location.href!==op.url||!root||document.contentType!=='text/html'||document.designMode==='on'||
    document.querySelector('meta[name=google][content~=notranslate i],html[translate=no],body[translate=no]'))return null;
 const excluded='script,style,template,textarea,input,select,option,code,pre,kbd,samp,svg,noscript,iframe,'+
   '[hidden],[aria-hidden=true],[translate=no],.notranslate,[contenteditable],[role=textbox],[role=log],[role=searchbox],'+
   '[autocomplete],[data-private],[data-sensitive],[aria-live=assertive]';
 function eligible(el){
  if(!el||el.isContentEditable||el.closest(excluded))return false;
  if(el.closest('form')?.querySelector('input[type=password],input[autocomplete^="cc-"],input[autocomplete="one-time-code"]'))return false;
  if(el.checkVisibility?!el.checkVisibility({visibilityProperty:true,opacityProperty:true}):!el.getClientRects().length)return false;
  return getComputedStyle(el).webkitTextSecurity==='none';
 }
 if(op.kind==='collect'){
  // Only an explicit refresh reads newly visible text. Keep previous
  // translations in place and never submit our own output for translation.
  const refresh=!!op.refresh&&previous?.id===op.refresh;
  const nodes=refresh?previous.nodes.filter(item=>item.written!==undefined&&item.node.isConnected&&
    item.node.parentElement===item.parent&&item.node.data===item.written):[];
  if(!refresh)restore();
  const retained=nodes.length,known=new Set(nodes.map(item=>item.node));
  const texts=[],ids=new Map(),walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  let units=0,checked=0,visited=0,truncated=false;
  for(let node;(node=walker.nextNode());){
   if(++visited>32000||checked>=6500){truncated=true;break;}
   if(known.has(node))continue;
   if(nodes.length>=6500){truncated=true;break;}
   const original=node.data,parent=node.parentElement;
   if(original.length>96000){truncated=true;continue;}
   const raw=original.trim();
   if(!raw||!/[\p{L}]/u.test(raw))continue;
   checked++;
   if(!eligible(parent)||/(?:https?:\/\/|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\d[ -]?){13,19}|\b(?:bearer|password|token|api[_-]?key)\s*[:= ]\s*\S+|\b[\w-]{48,}\b)/i.test(raw))continue;
   if(units+raw.length>96000||texts.length>=2400){truncated=true;break;}
   units+=raw.length;
   const left=original.indexOf(raw),item={node,parent,original,left,end:left+raw.length,parts:[]};
   let rest=raw;
   while(rest){
    let stop=Math.min(rest.length,2700);
    if(stop<rest.length){
     const space=rest.lastIndexOf(' ',stop);
     if(space>1500)stop=space;
     if(/[\uD800-\uDBFF]/.test(rest[stop-1]))stop--;
    }
    const phrase=rest.slice(0,stop),suffix=rest.slice(stop),next=suffix.trimStart();
    if(!ids.has(phrase)){ids.set(phrase,texts.length);texts.push(phrase);}
    item.parts.push({index:ids.get(phrase),separator:suffix.slice(0,suffix.length-next.length)});
    rest=next;
   }
   nodes.push(item);
  }
  globalThis.__mouseInlineTranslation={id:op.id,nodes,values:[]};
  return {texts,truncated,retained};
 }
 if(op.kind!=='apply'||previous?.id!==op.id)return null;
 for(let i=0;i<op.lines.length;i++)previous.values[op.start+i]=op.lines[i];
 let count=0;
 for(const item of previous.nodes){
  if(item.written!==undefined||item.parts.some(p=>previous.values[p.index]===undefined))continue;
  const {node,original,left,end,parent}=item;
  if(!node.isConnected||node.parentElement!==parent||node.data!==original||!eligible(parent))continue;
  const body=item.parts.map(p=>previous.values[p.index]+p.separator).join('');
  item.written=original.slice(0,left)+body+original.slice(end);
  if(item.written!==original)node.data=item.written;
  count++;
 }
 return count;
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
 const input={kind,id:r.job,...(kind==='restore'?{}:{url:r.raw}),...data};
 return r.wc.executeJavaScriptInIsolatedWorld(1492,[{code:INLINE+'('+JSON.stringify(input)+')'}]);
}
// Runs in an isolated world. Do not read form values, editable text, messages
// or arbitrary page scripts. Bound traversal even on long feeds and SPAs.
function samplePage(){
 const root=document.body;
 if(!root||document.contentType!=='text/html'||document.designMode==='on'||
    document.querySelector('input[type=password],meta[name=google][content~=notranslate i],html[translate=no],body[translate=no]'))return null;
 let text='',seen=0,checks=0;
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 for(let node;seen++<1600&&checks<220&&text.length<6000&&(node=walker.nextNode());){
  const el=node.parentElement;
  if(!el||el.isContentEditable||el.closest('script,style,template,textarea,input,select,option,code,pre,kbd,samp,svg,noscript,[hidden],[aria-hidden=true],[translate=no],.notranslate,[role=textbox],[role=log]'))continue;
  const part=node.data.slice(0,900).trim();
  if(part.length<2)continue;
  checks++;
  if(el.checkVisibility?!el.checkVisibility({visibilityProperty:true,opacityProperty:true}):!el.getClientRects().length)continue;
  text+=part+' ';
 }
 return {text:text.slice(0,6000),declared:(document.documentElement.lang||'').slice(0,40)};
}
const SAMPLE='('+samplePage.toString()+')()';
function createPageTranslation({browser,extensions,available,locale,delay=400,late=1800,translate=withStaticFallback}){
 const records=new WeakMap();
 const enabled=()=>!browser.privateMode&&!browser.disposed&&available()&&extensions.chromiumId(GOOGLE_TRANSLATE.id)===GOOGLE_TRANSLATE.id;
 const language=()=>locale()==='en'?'en':'ru';
 function inspect(tab){
  if(!tab||tab.internal||tab.lane==='side'||tab.previewOf||tab.provider||tab.ephemeral||tab.managedExtension||
     tab.privateMode||tab.error||tab.project!==browser.project||browser.tabs.get(tab.id)!==tab||!enabled())return null;
  const bank=browser.mouseDesktops?.bank;
  if(bank&&(!bank.active||bank.members[tab.id]!==bank.active))return null;
  const wc=tab.view?.webContents;
  if(!wc||wc.isDestroyed()||wc.session!==browser.session||wc.isLoadingMainFrame?.())return null;
  const raw=wc.getURL();
  if(!publicPage(raw))return null;
  return {wc,raw,epoch:tab.navigationEpoch||0,frame:wc.mainFrame,room:bank?.active};
 }
 function matches(tab,binding){
  const now=inspect(tab);
  return !!now&&now.room===binding.room&&now.wc===binding.wc&&now.frame===binding.frame&&now.raw===binding.raw&&now.epoch===binding.epoch;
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
 function schedule(tab){
  if(!tab.visible||tab.loading)return;
  const previous=records.get(tab);
  if(previous&&matches(tab,previous))return;
  if(previous)clear(tab);
  const owner=inspect(tab);if(!owner)return;
  const r={...owner};records.set(tab,r);
  const alive=()=>records.get(tab)===r&&matches(tab,r)&&tab.visible;
  async function scan(second){
   if(!alive()){if(records.get(tab)===r)clear(tab);return;}
   try{
    const result=await r.wc.executeJavaScriptInIsolatedWorld(1492,[{code:SAMPLE}]);
    if(!alive()||!result||typeof result.text!=='string'||typeof result.declared!=='string')return;
    const text=result.text.slice(0,6000),declared=result.declared.slice(0,40);
    if(!second&&text.trim().length<180){
     r.timer=setTimeout(()=>scan(true),late);r.timer.unref?.();return;
    }
    // Hold language codes only. Switching the Mouse interface language does
    // not require a second pass over the document or a network operation.
    r.ru=detectLanguage(text,declared,'ru');r.en=detectLanguage(text,declared,'en');
    if(!r.ru&&!r.en)return;
    r.token=randomUUID();browser.pageStateChanged(tab);
   }catch{/* A document may be replaced, suspended, or closed mid-read. */}
   finally{if(records.get(tab)===r&&!tab.visible&&!r.token)clear(tab);}
  }
  r.timer=setTimeout(()=>scan(false),delay);r.timer.unref?.();
 }
 function attach(tab){
  const wc=tab.view.webContents;
  wc.on('did-start-navigation',(_event,_url,_same,main)=>{if(main)clear(tab);});
  wc.on('did-stop-loading',()=>schedule(tab));
  wc.on('did-navigate-in-page',(_e,_url,main)=>{if(main){clear(tab);schedule(tab);}});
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
   if(!current()){clear(tab);return;}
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
  const {wc,raw,epoch,frame,room}=binding;
  const r={wc,raw,epoch,frame,room,target:lang,locale:language(),refresh:refresh?old?.job:undefined,job:randomUUID(),abort:new AbortController()};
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

module.exports={widgetBatch,allowedWidgetURL,publicPage,requestBatch,samplePage,createPageTranslation};
