'use strict';
// Shared bounded page functions and a private, typed preload transport.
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
   const firstPhrase=texts.length;
   let rest=raw;
   while(rest){
    let stop=Math.min(rest.length,2700);
    if(stop<rest.length){
     const space=rest.lastIndexOf(' ',stop);
     if(space>1500)stop=space;
     if(/[\uD800-\uDBFF]/.test(rest[stop-1]))stop--;
    }
    const phrase=rest.slice(0,stop),suffix=rest.slice(stop),next=suffix.trimStart();
    if(!ids.has(phrase)){
     if(texts.length>=2400){
      // A node is atomic: keep earlier phrases valid and leave this entire
      // node unchanged when its remaining chunks cannot fit the limit.
      truncated=true;for(const added of texts.splice(firstPhrase))ids.delete(added);
      break;
     }
     ids.set(phrase,texts.length);texts.push(phrase);
    }
    item.parts.push({index:ids.get(phrase),separator:suffix.slice(0,suffix.length-next.length)});
    rest=next;
   }
   if(rest)break;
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

function validOperation(op,url){
 if(!op||typeof op!=='object'||Array.isArray(op))return false;
 const allowed={sample:['kind'],collect:['kind','id','url','refresh'],apply:['kind','id','url','start','lines'],restore:['kind','id','url']};
 if(typeof op.kind!=='string'||!Object.hasOwn(allowed,op.kind))return false;
 const keys=allowed[op.kind];if(Object.keys(op).some(key=>!keys.includes(key)))return false;
 if(op.kind==='sample')return Object.keys(op).length===1;
 if(typeof op.id!=='string'||!/^[a-z0-9-]{1,80}$/i.test(op.id)||op.url!==url)return false;
 if(op.kind==='collect')return op.refresh===undefined||typeof op.refresh==='string'&&/^[a-z0-9-]{1,80}$/i.test(op.refresh);
 if(op.kind==='restore')return true;
 return Number.isSafeInteger(op.start)&&op.start>=0&&op.start<=2400&&Array.isArray(op.lines)&&op.lines.length>0&&op.lines.length<=64&&op.lines.every(line=>typeof line==='string'&&line.length<=15000)&&JSON.stringify(op).length<=1100000;
}
function install({ipcRenderer,webFrame,window,document,location,crypto}){
 const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);
 const documentToken=Array.from(bytes,value=>value.toString(16).padStart(2,'0')).join('');
 let active=true,disposed=false;
 const eligible=()=>active&&!disposed&&/^https?:$/.test(location.protocol);
 const announce=()=>{if(eligible())ipcRenderer.send('mouse:translation-document',{documentToken,url:location.href});};
 const hide=()=>{active=false;},show=()=>{active=true;announce();};
 const evaluate=async(_event,packet)=>{
  if(!eligible()||!packet||typeof packet!=='object'||Array.isArray(packet)||Object.keys(packet).some(key=>!['requestId','documentToken','url','op'].includes(key))||packet.documentToken!==documentToken||packet.url!==location.href||typeof packet.url!=='string'||packet.url.length>4096||typeof packet.requestId!=='string'||!/^[a-z0-9-]{1,80}$/i.test(packet.requestId))return;
  const {requestId,url,op}=packet;
  const reply=(ok,value)=>{if(eligible()&&location.href===url)ipcRenderer.send('mouse:translation-result',{requestId,documentToken,url,ok,value});};
  if(!validOperation(op,url)){reply(false,null);return;}
  // Only these two owned functions can run, only in the existing private world.
  // The IPC message never supplies executable code or an isolated-world ID.
  const code=op.kind==='sample'?'('+samplePage.toString()+')()':'('+inlinePage.toString()+')('+JSON.stringify(op)+')';
  try{const value=await webFrame.executeJavaScriptInIsolatedWorld(1492,[{code}],false);reply(true,value);}catch{reply(false,null);}
 };
 ipcRenderer.on('mouse:translation-probe',announce);
 ipcRenderer.on('mouse:translation-evaluate',evaluate);
 document.addEventListener('DOMContentLoaded',announce);
 window.addEventListener('pagehide',hide);window.addEventListener('pageshow',show);
 // A document identity can be published before DOMContentLoaded; the bounded
 // sampler can already read rendered text while other resources remain pending.
 announce();
 return()=>{disposed=true;ipcRenderer.removeListener('mouse:translation-probe',announce);ipcRenderer.removeListener('mouse:translation-evaluate',evaluate);document.removeEventListener('DOMContentLoaded',announce);window.removeEventListener('pagehide',hide);window.removeEventListener('pageshow',show);};
}
function bundlePagePreload(source){
 return '{\nconst MouseTranslationPage=(()=>{\n'+[inlinePage,samplePage,validOperation,install].map(fn=>fn.toString()).join('\n')+'\nreturn {install};\n})();\n'+source+'\n}\n';
}
module.exports={inlinePage,samplePage,install,bundlePagePreload};
