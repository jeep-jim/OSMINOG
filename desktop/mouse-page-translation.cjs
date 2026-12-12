'use strict';
const {randomUUID}=require('node:crypto');
const {isIP}=require('node:net');
const {GOOGLE_TRANSLATE}=require('./mouse-extension-defaults.cjs');
const {detectLanguage}=require('./mouse-translation-language.cjs');

// Google Translate 2.0.18 handles selections. Its website service takes a
// public URL, never a copy of the DOM or the page's session credentials.
function publicPage(value){
 try{
  if(typeof value!=='string'||value.length>4096)return '';
  const u=new URL(value),host=u.hostname.replace(/\.$/,'');
  if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.port||
     isIP(host)||!host.includes('.')||!/^([a-z\d-]+\.)+[a-z][a-z\d-]+$/.test(host)||
     /(?:^|\.)(?:localhost|local|internal|home|intranet|lan|arpa|test|invalid|onion|translate\.goog|translate\.googleusercontent\.com|web\.telegram\.org|web\.whatsapp\.com|chatgpt\.com|mail\.google\.com|docs\.google\.com|drive\.google\.com)$/i.test(host)||
     /(^|\.)(?:translate\.google\.|accounts\.|auth\.|login\.|mail\.|onlinebank\.)/i.test(host))return '';
  u.hash='';
  if(/(?:^|\/)(?:sign[-_]?in|log[-_]?in|logout|oauth2?|auth|authorize|sso|password|reset|callback|checkout|payment|account|profile|private|invite)(?:\/|$)/i.test(decodeURIComponent(u.pathname)))return '';
  for(const key of u.searchParams.keys())if(/(?:token|passw|secret|session|credential|api.?key|signature|^key$|^code$|^auth|^state$|^sid$|^sig$|^jwt$|^email$)/i.test(key))return '';
  return u.href;
 }catch{return '';}
}
function translateURL(value,locale){
 const page=publicPage(value);
 if(!page||!['ru','en'].includes(locale))return '';
 const url=new URL('https://translate.google.com/translate');
 url.search=new URLSearchParams({sl:'auto',tl:locale,hl:locale,u:page}).toString();
 return url.href;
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
function createPageTranslation({browser,extensions,available,locale,delay=400,late=1800}){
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
 function clear(tab){
  const r=records.get(tab);
  if(!r)return;
  clearTimeout(r.timer);records.delete(tab);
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
  wc.once('destroyed',()=>{const r=records.get(tab);clearTimeout(r?.timer);records.delete(tab);});
 }
 function snapshot(tab){
  const r=records.get(tab);
  if(!r?.token||!matches(tab,r))return {};
  return {translationId:r.token,translationRu:r.ru,translationEn:r.en};
 }
 function refresh(){
  for(const tab of browser.tabs.values()){
   if(!enabled())clear(tab);else schedule(tab);
  }
 }
 function open(tab,binding,lang){
  if(!tab.visible||!matches(tab,binding)||language()!==lang||typeof browser.mouseOpenFrom!=='function')return false;
  const target=translateURL(binding.raw,lang);
  if(!target)return false;
  const r=records.get(tab);if(r?.token){r.token='';browser.pageStateChanged(tab);}
  browser.mouseOpenFrom(tab,target);
  return true;
 }
 function contextItem(tab){
  const owner=inspect(tab);if(!owner)return null;
  const lang=language();
  return {id:'mouse-context-translate',label:lang==='en'?'Translate page to English':'Перевести страницу на русский',
   click:()=>open(tab,owner,lang)};
 }
 function respond({id,token,action,target}={}){
  const tab=browser.tabs.get(id),r=records.get(tab);
  if(!r?.token||r.token!==token||!matches(tab,r)||!tab.visible||target!==language()||!r[target])return false;
  const bank=browser.mouseDesktops?.bank;
  if(bank&&bank.members[id]!==bank.active)return false;
  if(action==='translate')return open(tab,r,target);
  if(action!=='dismiss')return false;
  r.token='';browser.pageStateChanged(tab);return true;
 }
 return {attach,schedule,snapshot,contextItem,respond,refresh};
}
module.exports={publicPage,translateURL,samplePage,createPageTranslation};
