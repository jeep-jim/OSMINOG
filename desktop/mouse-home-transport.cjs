'use strict';
// Personal preview, pinned to the owner's private ChatGPT app. Only the
// native shell opens this connection. No inbound port or model API keys.
const {webcrypto:{subtle}, randomBytes} = require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
// Do not distribute the personal endpoint or connect another profile to
// it on install. A visit to the pinned site may expose an OFF switch only.
const PIN='e91c5eac92b4bcac6e13346e618b8090faf545cb28ab119ae6f6b0dfa9cc6e79';
function pinnedOrigin(target){
  if(typeof target!=='string'||target.length>4096||!target.startsWith('https://'))return '';
  try{
    const url=new URL(target);
    if(url.username||url.password||url.port||!url.hostname.endsWith('.chatgpt.site'))return '';
    return require('node:crypto').createHash('sha256').update(url.origin).digest('hex')===PIN?url.origin:'';
  }catch{return '';}
}
async function seal(job,reply){
  const remote=await subtle.importKey('raw',Buffer.from(job.pub,'base64'),{name:'ECDH',namedCurve:'P-256'},false,[]);
  const keys=await subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveKey']);
  const secret=await subtle.deriveKey({name:'ECDH',public:remote},keys.privateKey,{name:'AES-GCM',length:256},false,['encrypt']);
  const iv=randomBytes(12);
  const consent=job.name==='window_controls'&&reply.failed===false&&reply.sessionConsent===true;
  const body=Buffer.from(JSON.stringify({text:reply.text,failed:reply.failed,...(consent?{sessionConsent:true}:{})}));
  const data=await subtle.encrypt({name:'AES-GCM',iv,additionalData:Buffer.from(job.id)},secret,body);
  return {id:job.id,iv:iv.toString('base64'),data:Buffer.from(data).toString('base64'),
          pub:Buffer.from(await subtle.exportKey('raw',keys.publicKey)).toString('base64')};
}
async function post(session,ORIGIN,op,signal,body={}){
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
async function listen(session,signal,access,origin){
  if(!origin||pinnedOrigin(origin)!==origin)throw Error('auth');
  if(!(await post(session,origin,'check',signal)).ok)throw Error('auth');
  let retries=0;
  const actions=new Map();
  while(!signal.aborted&&access.usable()){
    // A Telegram watch belongs to two local editors only. Let an already
    // outstanding poll finish, but do not keep polling the connector during
    // a long idle interval, or send chat data via the connector.
    if(access.localOnly?.()){
      await delay(1000,undefined,{signal});
      continue;
    }
    let request;
    try{
      request=await post(session,origin,'poll',signal);
      retries=0;
    }catch(error){
      if(signal.aborted)return;
      if(access.localOnly?.()&&error.message!=='auth')continue;
      if(error.message==='auth'||++retries>2)throw error;
      await delay(700*retries,undefined,{signal});
      continue;
    }
    const job=request.job;
    if(!job)continue;
    if(typeof job.id!=='string'||!/^[a-f0-9-]{36}$/.test(job.id)||typeof job.pub!=='string'||job.pub.length!==88)throw Error('server');
    if(!access.usable()||signal.aborted)return;
    let answer;
    if(job.name==='act_on_window'){
      const now=Date.now();
      for(const [id,expires] of actions)if(expires<=now)actions.delete(id);
      if(!Number.isSafeInteger(job.expires)||job.expires<=now+3000||job.expires>now+60000||actions.has(job.id)){
        answer={text:'Запрос истёк или уже обработан. Проверьте результат в окне.',failed:true};
      }else{
        actions.set(job.id,job.expires);
        const deadline=AbortSignal.timeout(job.expires-now-2500);
        answer=await access.run(job,AbortSignal.any([deadline,signal]));
      }
    }else answer=await access.run(job);
    if(!access.usable()||signal.aborted)return;
    let envelope=await seal(job,answer);
    if(answer.eligible&&!answer.eligible())envelope=await seal(job,{text:'Окно больше недоступно.',failed:true});
    if(signal.aborted||!access.usable())return;
    await post(session,origin,'reply',signal,envelope);
  }
}
module.exports={listen,pinnedOrigin};
