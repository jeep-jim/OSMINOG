/* Native capability bridge exists only in the packaged, navigation-blocked view. */
(()=>{'use strict';let next=1;const pending=new Map(),appearance=new Set(),BLOCK=1048576;
 function encode(value){
  const bytes=value instanceof ArrayBuffer?new Uint8Array(value):ArrayBuffer.isView(value)?new Uint8Array(value.buffer,value.byteOffset,value.byteLength):null;
  if(!bytes||bytes.length>BLOCK)throw Error('Недопустимый блок файла.');
  let binary='';for(let at=0;at<bytes.length;at+=16384)binary+=String.fromCharCode(...bytes.subarray(at,at+16384));
  return btoa(binary).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
 }
 function decode(value){
  if(typeof value!=='string'||value.length>1398102||!/^[A-Za-z0-9_-]*$/.test(value))throw Error('Недопустимый блок файла.');
  const result=Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  if(result.length>BLOCK||encode(result)!==value)throw Error('Неполный блок файла.');
  return result;
 }
 globalThis.MouseFlashNative=Object.freeze({
  call(action,payload={}){return new Promise((resolve,reject)=>{
   if(pending.size>=12)return reject(Error('Слишком много запросов Флэш.'));
   try{if(action==='write-block')payload={...payload,data:encode(payload.data)};}catch(e){reject(e);return;}
   const id=next++,timer=setTimeout(()=>{pending.delete(id);reject(Error('Операция не завершилась. Попробуйте снова.'));},1800000);
   pending.set(id,{resolve,reject,timer,action});
   try{MouseFlashBridge.post(JSON.stringify({id,action,payload}));}catch(e){clearTimeout(timer);pending.delete(id);reject(e);}
  });},
  onAppearance(fn){appearance.add(fn);return()=>appearance.delete(fn);}
 });
 globalThis.MouseFlashReply=(id,value,error)=>{
  const job=pending.get(id);if(!job)return;pending.delete(id);clearTimeout(job.timer);
  if(error){job.reject(Error(error));return;}
  try{job.resolve(job.action==='read-block'?{...value,data:decode(value?.data)}:value);}catch(e){job.reject(e);}
 };
 globalThis.MouseFlashAppearance=theme=>{for(const fn of appearance)fn({theme});};
})();
