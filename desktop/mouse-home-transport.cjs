'use strict';
// Personal preview, pinned to the owner's private ChatGPT app. Only the
// native shell opens this connection. No inbound port or model API keys.
const {webcrypto:{subtle}, randomBytes} = require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const ORIGIN='https://mouse-home-mac-a86d.mav90909090.chatgpt.site';
async function seal(job,reply){
  const remote=await subtle.importKey('raw',Buffer.from(job.pub,'base64'),{name:'ECDH',namedCurve:'P-256'},false,[]);
  const keys=await subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveKey']);
  const secret=await subtle.deriveKey({name:'ECDH',public:remote},keys.privateKey,{name:'AES-GCM',length:256},false,['encrypt']);
  const iv=randomBytes(12);
  const body=Buffer.from(JSON.stringify({text:reply.text,failed:reply.failed}));
  const data=await subtle.encrypt({name:'AES-GCM',iv,additionalData:Buffer.from(job.id)},secret,body);
  return {id:job.id,iv:iv.toString('base64'),data:Buffer.from(data).toString('base64'),
          pub:Buffer.from(await subtle.exportKey('raw',keys.publicKey)).toString('base64')};
}
async function post(session,op,signal,body={}){
  const r=await session.fetch(ORIGIN+'/bridge/'+op,{
    method:'POST',credentials:'include',redirect:'manual',cache:'no-store',bypassCustomProtocolHandlers:true,
    headers:{'Content-Type':'application/json','X-Mouse-Home':'1','Origin':ORIGIN},
    body:JSON.stringify(body),signal:AbortSignal.any([signal,AbortSignal.timeout(12500)])
  });
  if(!r.ok||!r.headers.get('content-type')?.includes('application/json')){
    await r.body?.cancel();
    throw Error(r.status===0||[200,301,302,303,307,308,401,403].includes(r.status)?'auth':'server');
  }
  const source=await r.text();
  if(source.length>5000)throw Error('server');
  return JSON.parse(source);
}
async function listen(session,signal,access){
  if(!(await post(session,'check',signal)).ok)throw Error('auth');
  let retries=0;
  while(!signal.aborted&&access.usable()){
    let request;
    try{
      request=await post(session,'poll',signal);
      retries=0;
    }catch(error){
      if(signal.aborted)return;
      if(error.message==='auth'||++retries>2)throw error;
      await delay(700*retries,undefined,{signal});
      continue;
    }
    const job=request.job;
    if(!job)continue;
    if(typeof job.id!=='string'||!/^[a-f0-9-]{36}$/.test(job.id)||typeof job.pub!=='string'||job.pub.length!==88)throw Error('server');
    if(!access.usable()||signal.aborted)return;
    const answer=await access.run(job);
    if(!access.usable()||signal.aborted)return;
    let envelope=await seal(job,answer);
    if(answer.eligible&&!answer.eligible())envelope=await seal(job,{text:'Окно больше недоступно.',failed:true});
    if(signal.aborted||!access.usable())return;
    await post(session,'reply',signal,envelope);
  }
}
module.exports={listen,ORIGIN};
