/* Browser-provided frame context only; a request URL never grants an exception. */
(function(root){
 'use strict';
 const TYPES={main_frame:'mainFrame',sub_frame:'subFrame',script:'script',image:'image',stylesheet:'stylesheet',object:'object',xmlhttprequest:'xhr',media:'media',font:'font',websocket:'webSocket',ping:'ping',beacon:'ping',other:'other'};
 function host(value){try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.hostname.toLowerCase().replace(/\.$/,''):'';}catch{return '';}}
 class RequestContext{
  constructor(){this.current=new Map();this.pending=new Map();}
  before(d){if(d.frameId===0)this.pending.set(d.tabId,d.url);}
  committed(d){if(d.frameId===0){this.current.set(d.tabId,d.url);this.pending.delete(d.tabId);}}
  removed(id){this.current.delete(id);this.pending.delete(id);}
  top(d){
   if(d.type==='main_frame')return d.url;
   if(Array.isArray(d.frameAncestors)){const top=d.frameAncestors.find(f=>f.frameId===0);if(top&&typeof top.url==='string')return top.url;}
   if(d.frameId===0&&typeof d.documentUrl==='string')return d.documentUrl;
   if(this.pending.has(d.tabId))return '';
   return this.current.get(d.tabId)||'';
  }
  adapt(d){const source=d.originUrl||d.documentUrl||'';return {url:d.url,resourceType:TYPES[d.type],initiatorOrigin:source,referrer:d.documentUrl||'',frameUrl:d.documentUrl||'',topUrl:this.top(d)};}
 }
 function decision(engine,context,settings,d){
  if(!settings.enabled||!TYPES[d.type]||d.type==='main_frame')return false;
  const mapped=context.adapt(d),topHost=host(mapped.topUrl);
  if(topHost&&settings.hosts.has(topHost))return false;
  return engine.shouldBlock(mapped);
 }
 const api={TYPES,host,RequestContext,decision};root.MouseFilterAdapter=api;if(typeof module==='object')module.exports=api;
})(globalThis);
