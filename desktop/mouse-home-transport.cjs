'use strict';
// Personal preview, pinned to the owner's private ChatGPT app. Only the
// native shell opens this connection. No inbound port or model API keys.
const {webcrypto:{subtle}, randomBytes} = require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
// Do not distribute the personal endpoint or connect another profile to
// it on install. A visit to the pinned site may expose an OFF switch only.
const PIN='e91c5eac92b4bcac6e13346e618b8090faf545cb28ab119ae6f6b0dfa9cc6e79';
// Mirrored by the personal relay. The full PNG remains in the Mac's private
// transfer buffer. Only one bounded PNG preview can enter a tool result.
const replyLimits=Object.freeze({text:26000,preview:262144,side:1024,pixels:1048576,
  plain:393216,cipher:524312,http:525336});
const crcTable=Uint32Array.from({length:256},(_,n)=>{
  for(let bit=0;bit<8;bit++)n=n&1?0xedb88320^(n>>>1):n>>>1;
  return n>>>0;
});
function safePreview(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==2||
    value.mimeType!=='image/png'||typeof value.data!=='string'||value.data.length>4*Math.ceil(replyLimits.preview/3)||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value.data))return null;
  const png=Buffer.from(value.data,'base64');
  if(png.length<57||png.length>replyLimits.preview||png.toString('base64')!==value.data||
    !png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||
    png.readUInt32BE(8)!==13||png.toString('ascii',12,16)!=='IHDR')return null;
  const width=png.readUInt32BE(16),height=png.readUInt32BE(20),depth=png[24],color=png[25];
  if(!width||!height||width>replyLimits.side||height>replyLimits.side||width*height>replyLimits.pixels||
    !({0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]}[color]?.includes(depth))||
    png[26]!==0||png[27]!==0||png[28]>1)return null;
  // Reject malformed chunks, extra payloads and animation. A fresh native
  // bitmap needs no text or arbitrary metadata in the ChatGPT preview.
  const chunks=new Set(['IHDR','IDAT','IEND','PLTE','tRNS','sRGB','gAMA','cHRM','pHYs','sBIT']);
  let pixels=false;
  for(let offset=8;offset<png.length;){
    if(offset+12>png.length)return null;
    const size=png.readUInt32BE(offset),end=offset+12+size,kind=png.toString('ascii',offset+4,offset+8);
    if(end>png.length||!chunks.has(kind)||kind==='IHDR'&&offset!==8)return null;
    let crc=0xffffffff;
    for(let i=offset+4;i<end-4;i++)crc=crcTable[(crc^png[i])&255]^(crc>>>8);
    if(((crc^0xffffffff)>>>0)!==png.readUInt32BE(end-4))return null;
    if(kind==='IDAT')pixels=true;
    if(kind==='IEND')return size===0&&pixels&&end===png.length?Object.freeze({mimeType:'image/png',data:value.data}):null;
    offset=end;
  }
  return null;
}
const unavailable=()=>({text:'Окно больше недоступно или снимок не прошёл проверку.',failed:true});
function eligible(reply){
  try{return !reply.eligible||reply.eligible()===true;}catch{return false;}
}
function encodedReply(job,reply){
  if(!reply||typeof reply.text!=='string'||reply.text.length>replyLimits.text||typeof reply.failed!=='boolean'||!eligible(reply))reply=unavailable();
  let preview;
  if(Object.hasOwn(reply,'preview')){
    preview=reply.failed===false&&(job.name==='visual_context'||job.name==='act_on_window'&&job.args?.action==='click')&&
      typeof reply.eligible==='function'?safePreview(reply.preview):null;
    if(!preview)reply=unavailable();
  }
  const consent=job.name==='window_controls'&&reply.failed===false&&reply.sessionConsent===true;
  const body=Buffer.from(JSON.stringify({text:reply.text,failed:reply.failed,
    ...(consent?{sessionConsent:true}:{}),...(preview?{preview}:{})}));
  return body.length<=replyLimits.plain?body:Buffer.from(JSON.stringify(unavailable()));
}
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
  // Key derivation is asynchronous. Revalidate immediately before encoding,
  // and listen() rechecks again after encryption and before delivery.
  const body=encodedReply(job,reply);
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
  // A 20k type argument may occupy up to 120k JSON characters after escaping.
  // Keep the legacy bound for every other response.
  if(source.length>(op==='poll'?126000:5000))throw Error('server');
  const response=JSON.parse(source);
  if(source.length>5000){
    const job=response?.job,a=job?.args;
    if(job?.name!=='act_on_window'||a?.action!=='type'||typeof a.value!=='string'||a.value.length>20000||
       JSON.stringify({...response,job:{...job,args:{...a,value:''}}}).length>5000)throw Error('server');
  }
  return response;
}
async function listen(session,signal,access,origin,personal){
  if(personal){
    const helper=require('./mouse-personal.cjs');
    if(!helper.saved(personal)||personal.origin!==origin)throw Error('auth');
    const checked=await helper.verify(origin,personal.seed,body=>post(session,origin,'check',signal,body));
    if(checked.owner!==personal.owner)throw Error('auth');
  }else{
    if(!origin||pinnedOrigin(origin)!==origin)throw Error('auth');
    if(!(await post(session,origin,'check',signal)).ok)throw Error('auth');
  }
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
    if(job.name==='act_on_window'||job.name==='visual_context'){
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
    if(!eligible(answer))answer=unavailable();
    let envelope=await seal(job,answer);
    if(!eligible(answer))envelope=await seal(job,unavailable());
    if(signal.aborted||!access.usable())return;
    await post(session,origin,'reply',signal,envelope);
  }
}
module.exports={post,listen,pinnedOrigin,safePreview,replyLimits,seal};
