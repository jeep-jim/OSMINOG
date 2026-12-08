'use strict';
(function(root){
 const globe='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 4 6 4 9s-1 6-4 9c-3-3-4-6-4-9s1-6 4-9Z"/></svg>';
 const search='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>';
 const imageData=value=>typeof value==='string'&&value.length<=175000&&/^data:image\/(png|jpeg|x-icon|vnd.microsoft.icon|svg\+xml);base64,[a-zA-Z0-9+/=]+$/.test(value);
 function create({request,document=root.document,watch=()=>{},platform='',now=Date.now}){
  const cache=new Map(),owners=new WeakMap(),queue=[];let running=0;
  function pump(){while(running<3&&queue.length){running++;const next=queue.shift();Promise.resolve().then(next.load).catch(()=>'').then(next.resolve).finally(()=>{running--;pump();});}}
  function cached(key,load){
   const old=cache.get(key);if(old&&now()-old.at<300000)return old.promise;
   if(cache.size>=600)cache.delete(cache.keys().next().value);
   let resolve;const promise=new Promise(done=>resolve=done);cache.set(key,{promise,at:now()});queue.push({load,resolve});pump();return promise;
  }
  function show(box,key,fallback,load){
   if(owners.get(box)?.key===key)return;
   const owner={key};owners.set(box,owner);box.innerHTML=fallback;
   Promise.resolve().then(load).then(src=>{
    if(!src||owners.get(box)!==owner)return;
    const image=document.createElement('img');image.alt='';image.draggable=false;image.decoding='async';
    image.addEventListener('load',()=>{if(box.isConnected&&owners.get(box)===owner)box.replaceChildren(image);},{once:true});
    // Keep the neutral icon if decoding fails; never show a broken image or
    // replace a newer provider with the result of an earlier async request.
    image.addEventListener('error',()=>{},{once:true});watch(image);image.src=src;
   }).catch(()=>{});
  }
  function site(item,box){
   let host='';try{host=new URL(item.url).hostname.replace(/^www\./,'');}catch{}
   if(platform==='darwin'&&host==='mouse.black')box.dataset.mouseSite='true';else delete box.dataset.mouseSite;
   const known=imageData(item.favicon)?item.favicon:'',key='site:'+item.url+'\0'+(item.favicon||'');
   show(box,key,globe,()=>known||cached(key,()=>request('icon',{url:item.url})));
  }
  function provider(id,box){
   id=typeof id==='string'&&id?id:'google';box.dataset.provider=id;
   show(box,'provider:'+id,search,()=>id==='google'?'search-providers/google.svg':cached('provider:'+id,()=>request('search-icon',{engine:id})));
  }
  return{site,provider};
 }
 const api={create,imageData};if(typeof module==='object'&&module.exports)module.exports=api;else root.MouseStartIcons=api;
})(globalThis);
