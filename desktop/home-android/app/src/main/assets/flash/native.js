/* Native capability bridge exists only in the packaged, navigation-blocked view. */
(()=>{'use strict';let next=1;const pending=new Map(),appearance=new Set(),BLOCK=1048576,port=!!globalThis.MousePortBridge,bridge=port?globalThis.MousePortBridge:globalThis.MouseFlashBridge;
 function encode(value){
  const bytes=value instanceof ArrayBuffer?new Uint8Array(value):ArrayBuffer.isView(value)?new Uint8Array(value.buffer,value.byteOffset,value.byteLength):null;
  if(!bytes||bytes.length>BLOCK)throw Error('Недопустимый блок файла.');
  // Use the engine's bounded binary codec when available. Older Android
  // WebViews retain the same canonical, byte-for-byte compatible fallback.
  if(typeof bytes.toBase64==='function'){
   // A nonzero-offset view must never expose its backing buffer's prefix.
   // Keep the native input zero-based even on older engines with an early
   // implementation of this API. The copy is bounded by one 1 MiB block.
   const input=bytes.byteOffset===0?bytes:new Uint8Array(bytes);
   return input.toBase64({alphabet:'base64url',omitPadding:true});
  }
  let binary='';for(let at=0;at<bytes.length;at+=16384)binary+=String.fromCharCode(...bytes.subarray(at,at+16384));
  return btoa(binary).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
 }
 function decode(value){
  if(typeof value!=='string'||value.length>1398102||!/^[A-Za-z0-9_-]*$/.test(value))throw Error('Недопустимый блок файла.');
  const remainder=value.length%4,last='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'.indexOf(value.at(-1));
  if(remainder===1||(remainder===2&&(last&15)!==0)||(remainder===3&&(last&3)!==0))throw Error('Неполный блок файла.');
  if(typeof Uint8Array.fromBase64==='function'){
   const result=Uint8Array.fromBase64(value,{alphabet:'base64url',lastChunkHandling:'loose'});
   if(result.length>BLOCK||result.length!==Math.floor(value.length*3/4))throw Error('Неполный блок файла.');
   return result;
  }
  const binary=atob(value.replace(/-/g,'+').replace(/_/g,'/')),result=new Uint8Array(binary.length);
  // Uint8Array.from(string, callback) creates an iterator and calls JS once
  // per byte. A bounded indexed copy avoids that cost and a second full-size
  // re-encode; canonical padding bits were checked above.
  for(let i=0;i<binary.length;i++)result[i]=binary.charCodeAt(i);
  if(result.length>BLOCK)throw Error('Неполный блок файла.');
  return result;
 }
 globalThis[port?'MousePortNative':'MouseFlashNative']=Object.freeze({
  call(action,payload={}){return new Promise((resolve,reject)=>{
   if(pending.size>=12)return reject(Error('Слишком много запросов Флэш.'));
   try{if(action==='write-block')payload={...payload,data:encode(payload.data)};}catch(e){reject(e);return;}
   const id=next++,timer=setTimeout(()=>{pending.delete(id);reject(Error('Операция не завершилась. Попробуйте снова.'));},1800000);
   pending.set(id,{resolve,reject,timer,action});
   try{bridge.post(JSON.stringify({id,action,payload}));}catch(e){clearTimeout(timer);pending.delete(id);reject(e);}
  });},
  onAppearance(fn){appearance.add(fn);return()=>appearance.delete(fn);}
 });
 globalThis[port?'MousePortReply':'MouseFlashReply']=(id,value,error)=>{
  const job=pending.get(id);if(!job)return;pending.delete(id);clearTimeout(job.timer);
  if(error){
   const failure=Error(typeof error==='string'?error:typeof error.message==='string'?error.message:'Не удалось завершить действие.');
   if(error&&typeof error==='object'){
    if(typeof error.code==='string'&&/^[A-Z0-9_]{1,80}$/.test(error.code))failure.code=error.code;
    if(Number.isSafeInteger(error.status)&&error.status>=100&&error.status<=599)failure.status=error.status;
    if(Number.isSafeInteger(error.serverTime)&&error.serverTime>=0)failure.serverTime=error.serverTime;
    const policy=error.policy;
    if(policy&&Number.isSafeInteger(policy.codeOnlyUntil)&&policy.codeOnlyUntil>=0&&Number.isSafeInteger(policy.declinedTargetCount)&&policy.declinedTargetCount>=0)
     failure.policy={codeOnlyUntil:policy.codeOnlyUntil,declinedTargetCount:policy.declinedTargetCount};
   }
   job.reject(failure);return;
  }
  try{job.resolve(job.action==='read-block'?{...value,data:decode(value?.data)}:value);}catch(e){job.reject(e);}
 };
 globalThis[port?'MousePortAppearance':'MouseFlashAppearance']=theme=>{for(const fn of appearance)fn({theme});};
 globalThis.MouseFlashBackground=enabled=>{
  let status=document.getElementById('background-status');
  if(!status){status=document.createElement('p');status.id='background-status';status.className='quiet background-status';status.setAttribute('role','status');document.getElementById('progress-panel')?.append(status);}
  status.textContent=enabled?'Можно свернуть Флэш или выключить экран. Передача продолжится.':'Для передачи в фоне разрешите уведомления Mouse.';
 };
})();
