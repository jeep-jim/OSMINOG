'use strict';
// Sharing is independent of personal workspace access. A worker has NO
// workspace tools, receives only signed explicitly public text tasks and
// cannot mint Cheese. Transport, authority keys and real ledger are separate.
const {verify,createPublicKey}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const MAX_TEXT=8000;
function verifiedPayload(envelope,key){
 if(!envelope||typeof envelope.payload!=='string'||envelope.payload.length>20000||typeof envelope.signature!=='string'||envelope.signature.length>128)throw Error('Invalid signed job');
 const signature=Buffer.from(envelope.signature,'base64');
 if(signature.length!==64||signature.toString('base64')!==envelope.signature||!verify(null,Buffer.from(envelope.payload),key,signature))throw Error('Untrusted job');
 return JSON.parse(envelope.payload);
}
function worker({brokerKey,deviceId,model,conditions,consent,now=Date.now}){
 const key=createPublicKey(brokerKey);
 if(key.asymmetricKeyType!=='ed25519'||typeof deviceId!=='string'||!deviceId||typeof model?.complete!=='function'||typeof conditions!=='function'||typeof consent!=='function')throw Error('Worker config');
 let active=false,completed=new Map(),running;
 function allowed(){
  try{const c=consent(),s=conditions();return c?.enabled===true&&c?.termsAccepted===true&&s?.onAC===true&&s?.idle===true&&s?.withinResourceBudget===true;}catch{return false;}
 }
 async function execute(envelope,{signal}={}){
  if(!allowed()||active||signal?.aborted)throw Error('Worker disabled or busy');
  const j=verifiedPayload(envelope,key);
  if(!j||Object.keys(j).sort().join(',')!=='deviceId,expiresAt,id,kind,publicText'||
   j.deviceId!==deviceId||j.kind!=='public-text'||typeof j.id!=='string'||!/^[a-zA-Z0-9_-]{16,80}$/.test(j.id)||completed.has(j.id)||
   !Number.isSafeInteger(j.expiresAt)||j.expiresAt<=now()||j.expiresAt>now()+120000||
   typeof j.publicText!=='string'||!j.publicText.trim()||j.publicText.length>MAX_TEXT)throw Error('Job not eligible');
  active=true;const cancel=new AbortController();running=cancel;
  const end=AbortSignal.any([cancel.signal,AbortSignal.timeout(Math.max(1,j.expiresAt-now())),...(signal?[signal]:[])]);
  const started=performance.now();
  const poll=setInterval(()=>{if(!allowed())cancel.abort();},250);poll.unref?.();
  try{
   const result=await model.complete([{role:'system',content:'Process only the public text task. Return JSON with the result. You have no tools or access to files, accounts, screens or private data.'},{role:'user',content:j.publicText}],{signal:end});
   if(end.aborted||!allowed()||now()>=j.expiresAt||typeof result!=='string'||result.length>12000)throw Error('Worker stopped');
   const receipt={jobId:j.id,deviceId,result,elapsedMs:Math.round(performance.now()-started)};
   // Prevent same-process duplicate execution; durable lease/credit dedupe is server responsibility.
   if(completed.size>=1024)completed.delete(completed.keys().next().value);
   completed.set(j.id,true);
   return receipt; // Not a reward receipt.
  }finally{clearInterval(poll);active=false;running=undefined;}
 }
 return Object.freeze({execute,stop:()=>running?.abort(),available:()=>!active&&allowed()});
}
module.exports={worker};
