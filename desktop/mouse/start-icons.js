'use strict';
(function(root){
 const globe='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 4 6 4 9s-1 6-4 9c-3-3-4-6-4-9s1-6 4-9Z"/></svg>';
 const search='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>';
 const imageData=value=>typeof value==='string'&&value.length<=175000&&/^data:image\/(png|jpeg|x-icon|vnd.microsoft.icon|svg\+xml);base64,[a-zA-Z0-9+/=]+$/.test(value),ttl=300000;
 function create({request,document=root.document,watch=()=>{},platform='',now=Date.now}){
  const cache=new Map(),owners=new WeakMap(),queue=[];let running=0;
  function pump(){while(running<3&&queue.length){running++;const next=queue.shift();Promise.resolve().then(next.load).catch(()=>'').then(next.resolve).finally(()=>{running--;pump();});}}
  function cached(key,load){
   const old=cache.get(key);if(old&&(!old.settled||now()-old.at<ttl))return old.promise;
   if(cache.size>=600)cache.delete(cache.keys().next().value);
   let resolve;const promise=new Promise(done=>resolve=done),entry={promise,at:now(),settled:false};cache.set(key,entry);promise.then(()=>{entry.settled=true;});queue.push({load,resolve});pump();return promise;
  }
  function refresh(boxes,{force=false}={}){
   const owned=[...boxes].map(box=>({box,owner:owners.get(box)})).filter(({box,owner})=>box.isConnected&&owner);
   if(force)for(const {owner}of owned)if(owner.phase==='pending')owner.retryAfterPending=true;
   const retry=owned.filter(({owner})=>owner.phase==='failed'&&(force||now()>=owner.retryAt));
   // Invalidate each failed key before scheduling any retries. Shared icons
   // still use one queued request, including after an image decode failure.
   for(const key of new Set(retry.map(({owner})=>owner.key)))if(cache.get(key)?.settled)cache.delete(key);
   for(const {box,owner}of retry)show(box,owner.key,owner.fallback,owner.load,true);
  }
  function show(box,key,fallback,load,retry=false){
   const previous=owners.get(box),same=previous?.key===key;
   if(same&&!retry){if(previous.phase==='failed'&&now()>=previous.retryAt)refresh([box]);return;}
   const owner={key,fallback,load,phase:'pending'};owners.set(box,owner);if(!same)box.innerHTML=fallback;
   const failed=()=>{if(owners.get(box)===owner){owner.phase='failed';owner.retryAt=now()+ttl;if(owner.retryAfterPending)queueMicrotask(()=>{if(owners.get(box)===owner)refresh([box],{force:true});});}};
   Promise.resolve().then(()=>load(retry)).then(src=>{
    if(owners.get(box)!==owner)return;if(!src){failed();return;}
    const image=document.createElement('img');image.alt='';image.draggable=false;image.decoding='async';
    image.addEventListener('load',()=>{if(owners.get(box)!==owner)return;owner.phase='ready';if(box.isConnected)box.replaceChildren(image);},{once:true});
    // Keep the neutral icon if decoding fails; never show a broken image or
    // replace a newer provider with the result of an earlier async request.
    image.addEventListener('error',failed,{once:true});watch(image);image.src=src;
   }).catch(failed);
  }
  function site(item,box){
   let host='';try{host=new URL(item.url).hostname.replace(/^www\./,'');}catch{}
   if(['darwin','win32'].includes(platform)&&host==='mouse.black')box.dataset.mouseSite='true';else delete box.dataset.mouseSite;
   const known=imageData(item.favicon)?item.favicon:'',key='site:'+item.url+'\0'+(item.favicon||'');
   show(box,key,globe,retry=>known||cached(key,()=>request('icon',{url:item.url,...(retry?{retry:true}:{})})));
  }
  function provider(id,box){
   id=typeof id==='string'&&id?id:'google';box.dataset.provider=id;
   show(box,'provider:'+id,search,retry=>id==='google'?'search-providers/google.svg':cached('provider:'+id,()=>request('search-icon',{engine:id,...(retry?{retry:true}:{})})));
  }
  return{site,provider,refresh};
 }
 const api={create,imageData};if(typeof module==='object'&&module.exports)module.exports=api;else root.MouseStartIcons=api;
})(globalThis);
