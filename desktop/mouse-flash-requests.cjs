'use strict';
const {randomBytes}=require('node:crypto');
const C=require('./mouse-flash-request-crypto.cjs');
const {RequestStore}=require('./mouse-flash-request-store.cjs');
const {verify}=require('./mouse-flash-identity.cjs');
const {parseInvite,normalizeBrokerURL}=require('./mouse-flash-crypto.js');
const need=(value,message)=>{if(!value)throw Error(message);};
const STATES=new Set(['pending','accepted','declined','cancelled','expired']);
const supported=provider=>['createConnectionRequest','connectionRequests','connectionRequest','decideConnectionRequest','cancelConnectionRequest'].every(key=>typeof provider?.[key]==='function');
const peer=claims=>({accountId:claims.accountId,deviceId:claims.deviceId,name:claims.name,avatar:null});
function policy(value){need(value&&Number.isSafeInteger(value.codeOnlyUntil)&&value.codeOnlyUntil>=0&&Number.isSafeInteger(value.declinedTargetCount)&&value.declinedTargetCount>=0,'Invalid connection policy');return{codeOnlyUntil:value.codeOnlyUntil,declinedTargetCount:value.declinedTargetCount};}
function row(value){
 need(value&&C.REQUEST.test(value.requestId)&&['files','screen'].includes(value.purpose)&&STATES.has(value.status)&&[value.fromAccountId,value.recipientAccountId].every(n=>Number.isSafeInteger(n)&&n>0)&&[value.fromDeviceId,value.recipientDeviceId].every(id=>C.DEVICE.test(id))&&[value.createdAt,value.expiresAt,value.updatedAt].every(Number.isSafeInteger)&&value.expiresAt>value.createdAt&&value.expiresAt-value.createdAt<=C.TTL&&value.updatedAt>=value.createdAt,'Invalid connection request');
 return value;
}
class ConnectionRequests{
 constructor({accounts,directory}){this.accounts=accounts;this.provider=accounts.provider;this.identity=accounts.identity;this.store=new RequestStore({directory,identity:this.identity});this.operations=new Map();this.latest=null;this.fetching=null;}
 live(){this.accounts.assertLive();}
 async own(){const own=await this.accounts.snapshot();need(own,'Войдите в Mouse ID в настройках.');return own;}
 boundRow(item,request,own,incoming){
  row(item);need(item.requestId===request.requestId&&item.purpose===request.purpose&&item.createdAt<=request.issuedAt+C.SKEW&&request.issuedAt<=item.createdAt+C.SKEW,'Connection request binding changed');
  const claims=request.fromCertificate.claims;
  need(item.fromAccountId===claims.accountId&&item.fromDeviceId===claims.deviceId&&item.recipientAccountId===request.toAccountId&&item.recipientDeviceId===request.toDeviceId,'Connection participants changed');
  need(incoming?item.recipientAccountId===own.accountId&&item.recipientDeviceId===own.deviceId:item.fromAccountId===own.accountId&&item.fromDeviceId===own.deviceId,'Connection belongs to another account');
  return item;
 }
 invite(value,{owned=false,expiresAt=0}={}){
  const parsed=parseInvite(value);need(normalizeBrokerURL(parsed.broker)===normalizeBrokerURL(this.accounts.broker)&&parsed.expiresAt>=expiresAt,'Connection invitation expired or uses another service');
  if(owned)need(this.accounts.ownsInvite(parsed),'This invitation does not belong to the active connection session');return parsed;
 }
 async verified(value,{own,response=false,original=null}={}){
  const payload=C.validate(value,{response}),claims=await this.accounts.claims(payload.fromCertificate);this.live();
  need(payload.expiresAt<=claims.expiresAt,'Connection outlives its signed certificate');
  verify({identity:{deviceId:claims.deviceId,publicKey:claims.publicKey,name:claims.name},transcriptHash:C.transcript(value,response),signature:value.signature});
  need(payload.toAccountId===own.accountId&&payload.toDeviceId===own.deviceId&&payload.expiresAt<=own.certificate.claims.expiresAt,'Connection recipient does not match this device');
  if(payload.invite)this.invite(payload.invite,{expiresAt:payload.expiresAt});
  if(response){need(original&&payload.requestId===original.requestId&&payload.purpose===original.purpose&&payload.intent===original.intent&&payload.requestHash===C.transcript(original)&&claims.accountId===original.toAccountId&&claims.deviceId===original.toDeviceId&&payload.expiresAt<=original.expiresAt,'Connection response does not match the original request');}
  return{payload,claims};
 }
 async outgoing(record,own){
  need(record?.kind==='outgoing','Missing original connection request');const request=record.request;C.validate(request);
  const claims=await this.accounts.claims(request.fromCertificate,{deviceId:own.deviceId,publicKey:this.identity.identity.publicKey});
  need(claims.accountId===own.accountId&&request.expiresAt<=claims.expiresAt,'Stored connection belongs to another account');
  verify({identity:this.identity.identity,transcriptHash:C.transcript(request),signature:request.signature});return record;
 }
 async fetch({fresh=false}={}){
  if(!fresh&&this.latest&&this.latest.revision===(this.provider.connectionRevision||0)&&Date.now()-this.latest.at<1000)return this.latest.value;
  if(this.fetching)return this.fetching;
  const operation=(async()=>{const value=await this.provider.connectionRequests();this.live();need(value&&Array.isArray(value.incoming)&&value.incoming.length<=64&&Array.isArray(value.outgoing)&&value.outgoing.length<=64&&Number.isSafeInteger(value.serverTime),'Invalid connection inbox');policy(value.policy);this.latest={at:Date.now(),revision:this.provider.connectionRevision||0,value};return value;})();
  this.fetching=operation;try{return await operation;}finally{if(this.fetching===operation)this.fetching=null;}
 }
 async policy(){await this.own();return policy((await this.fetch()).policy);}
 async list(){
  const own=await this.own(),value=await this.fetch(),records=await this.store.all(),incoming=[],outgoing=[];
  for(const item of value.incoming){
   let persisting=false;
   try{
    row(item);if(item.status!=='pending'||item.expiresAt<=Date.now())continue;
    need(item.envelope&&Buffer.byteLength(JSON.stringify(item.envelope))<=16384,'Missing sealed connection request');
    const request=this.identity.openInvitation(item.envelope),verified=await this.verified(request,{own});this.boundRow(item,request,own,true);
    const previous=records.get(item.requestId);if(previous)need(previous.kind==='incoming'&&C.transcript(previous.request)===C.transcript(request),'Stored connection identity changed');
    const record=previous||{kind:'incoming',request,row:{requestId:item.requestId,purpose:item.purpose,status:item.status,fromAccountId:item.fromAccountId,fromDeviceId:item.fromDeviceId,recipientAccountId:item.recipientAccountId,recipientDeviceId:item.recipientDeviceId,createdAt:item.createdAt,expiresAt:item.expiresAt,updatedAt:item.updatedAt}};
    if(!previous){persisting=true;await this.store.put(record);}records.set(item.requestId,record);
    incoming.push({requestId:item.requestId,purpose:request.purpose,intent:request.intent,...(request.invite?{invite:request.invite}:{}),expiresAt:Math.min(request.expiresAt,item.expiresAt),peer:peer(verified.claims)});
   }catch(error){if(persisting)throw error;/* Invalid, replayed or foreign-purpose mail provides no capability. */}
  }
  for(const item of value.outgoing){
   let persisting=false;
   try{
    row(item);const record=await this.outgoing(records.get(item.requestId),own);this.boundRow(item,record.request,own,false);
    const target=await this.accounts.claims(record.targetCertificate,{deviceId:record.request.toDeviceId});need(target.accountId===record.request.toAccountId,'Stored recipient changed');
    let responseInvite,acceptedResponse=record.acceptedResponse;
    if(item.status==='accepted'){
     need(item.responseEnvelope&&Buffer.byteLength(JSON.stringify(item.responseEnvelope))<=16384,'Recipient has not provided a signed acceptance');
     const response=this.identity.openInvitation(item.responseEnvelope),accepted=await this.verified(response,{own,response:true,original:record.request});
     acceptedResponse=response;if(accepted.payload.invite)responseInvite=accepted.payload.invite;
    }
    if(record.serverStatus!==item.status||acceptedResponse&&!record.acceptedResponse){persisting=true;await this.store.put({...record,serverStatus:item.status,...(acceptedResponse?{acceptedResponse}:{})});}
    outgoing.push({requestId:item.requestId,status:item.status,purpose:record.request.purpose,intent:record.request.intent,...(responseInvite?{responseInvite}:{}),expiresAt:Math.min(record.request.expiresAt,item.expiresAt),peer:peer(target)});
   }catch(error){if(persisting)throw error;/* Server acceptance alone cannot establish a peer or start RTC. */}
  }
  this.live();return{incoming,outgoing,policy:policy(value.policy)};
 }
 create(input){
  need(input&&typeof input==='object','Invalid connection request');
  return this.serialized('create:'+input.accountId+':'+input.deviceId+':'+input.purpose+':'+input.intent,()=>this.createOnce(input));
 }
 async createOnce(input){
  need(input&&Object.keys(input).every(key=>['accountId','deviceId','purpose','intent','invite'].includes(key))&&['files','screen'].includes(input.purpose)&&['send','receive'].includes(input.intent)&&!(input.purpose==='screen'&&input.intent==='receive'),'Invalid connection request');
  const own=await this.own();need(Number.isSafeInteger(input.accountId)&&input.accountId>0&&C.DEVICE.test(input.deviceId),'Invalid connection recipient');
  const target=this.accounts.choices.get(input.deviceId);need(target&&target.accountId===input.accountId&&target.expiresAt>Date.now()&&target.capabilities?.includes(input.purpose),'Найдите устройство ещё раз: нужное подключение недоступно.');
  const invite=input.intent==='send'?input.invite:null;need(input.intent==='send'?typeof invite==='string':input.invite===undefined||input.invite===null,'Invalid receive request');
  const parsed=invite?this.invite(invite,{owned:true}):null,now=Date.now(),expiresAt=Math.min(now+C.TTL,own.certificate.claims.expiresAt,target.certificate.claims.expiresAt,parsed?.expiresAt||Infinity);need(expiresAt>now,'Connection invitation expired');
  const records=await this.store.all();let record;
  for(const candidate of records.values())if(candidate.kind==='outgoing'&&(!candidate.serverStatus||candidate.serverStatus==='pending')&&candidate.request.toAccountId===input.accountId&&candidate.request.toDeviceId===input.deviceId&&candidate.request.purpose===input.purpose&&candidate.request.intent===input.intent&&candidate.request.invite===invite){try{record=await this.outgoing(candidate,own);break;}catch{}}
  if(!record){
   const request={v:1,requestId:randomBytes(32).toString('base64url'),purpose:input.purpose,intent:input.intent,fromCertificate:own.certificate,toAccountId:input.accountId,toDeviceId:input.deviceId,issuedAt:now,expiresAt,invite};request.signature=this.identity.sign(C.transcript(request)).signature;
   const envelope=this.identity.sealInvitation({recipientDeviceId:input.deviceId,recipientEncryptionKey:target.encryptionKey,payload:request});record={kind:'outgoing',request,envelope,targetCertificate:target.certificate};
   await this.store.put(record);this.live();
  }
  const value=await this.provider.createConnectionRequest({requestId:record.request.requestId,recipientAccountId:input.accountId,recipientDeviceId:input.deviceId,purpose:input.purpose,envelope:record.envelope});this.live();this.latest=null;
  this.boundRow(value.request,record.request,own,false);need(Number.isSafeInteger(value.serverTime),'Invalid connection server time');
  let acceptedResponse;
  if(value.request.status==='accepted'){
   need(value.request.responseEnvelope,'Recipient has not provided a signed acceptance');
   acceptedResponse=this.identity.openInvitation(value.request.responseEnvelope);await this.verified(acceptedResponse,{own,response:true,original:record.request});
  }
  await this.store.put({...record,serverStatus:value.request.status,...(acceptedResponse?{acceptedResponse}:{})});this.live();
  return{requestId:record.request.requestId,status:value.request.status,expiresAt:Math.min(record.request.expiresAt,value.request.expiresAt),peer:{accountId:target.accountId,deviceId:target.deviceId,name:target.name,avatar:target.avatar},policy:policy(value.policy)};
 }
 serialized(id,operation){const old=this.operations.get(id)||Promise.resolve(),work=old.catch(()=>{}).then(operation);this.operations.set(id,work);return work.finally(()=>{if(this.operations.get(id)===work)this.operations.delete(id);});}
 async decision(input,{purpose=null}={}){
  need(input&&Object.keys(input).every(key=>['requestId','decision','invite'].includes(key))&&C.REQUEST.test(input.requestId)&&['accept','decline'].includes(input.decision),'Invalid connection decision');
  return this.serialized(input.requestId,async()=>{
   const own=await this.own(),records=await this.store.all();let record=records.get(input.requestId);
   if(!record){await this.list();record=(await this.store.all()).get(input.requestId);}
   need(record?.kind==='incoming','Подключение истекло. Попросите новое приглашение.');const request=record.request,verified=await this.verified(request,{own});this.boundRow(record.row,request,own,true);
   if(input.decision==='accept'&&purpose)need(request.purpose===purpose,'Откройте нужное окно подключения.');
   if(record.decision)need(record.decision===input.decision&&record.response?.invite===(input.invite??null),'Решение по подключению уже отправлено.');
   if(!record.decision){
    if(input.decision==='accept'){
     const invite=request.intent==='receive'?input.invite:null;need(request.intent==='receive'?typeof invite==='string':input.invite===undefined||input.invite===null,'Invalid acceptance invitation');
     const parsed=invite?this.invite(invite,{owned:true}):null,now=Date.now(),expiresAt=Math.min(request.expiresAt,own.certificate.claims.expiresAt,verified.claims.expiresAt,parsed?.expiresAt||Infinity);need(expiresAt>now,'Connection request expired');
     const response={v:1,requestId:request.requestId,purpose:request.purpose,intent:request.intent,fromCertificate:own.certificate,toAccountId:verified.claims.accountId,toDeviceId:verified.claims.deviceId,requestHash:C.transcript(request),issuedAt:now,expiresAt,invite};response.signature=this.identity.sign(C.transcript(response,true)).signature;
     record={...record,decision:'accept',response,responseEnvelope:this.identity.sealInvitation({recipientDeviceId:verified.claims.deviceId,recipientEncryptionKey:verified.claims.encryptionKey,payload:response})};
    }else{need(input.invite===undefined||input.invite===null,'A declined request cannot include an invitation');record={...record,decision:'decline',response:{invite:null}};}
    await this.store.put(record);this.live();
   }
   const value=await this.provider.decideConnectionRequest(request.requestId,{decision:record.decision,...(record.responseEnvelope?{responseEnvelope:record.responseEnvelope}:{})});this.live();this.latest=null;this.boundRow(value.request,request,own,true);need(Number.isSafeInteger(value.serverTime),'Invalid connection server time');
   await this.store.put({...record,serverStatus:value.request.status});this.live();
   return{requestId:request.requestId,status:value.request.status,policy:policy(value.policy)};
  });
 }
 async cancel(input){
  need(input&&Object.keys(input).length===1&&C.REQUEST.test(input.requestId),'Invalid connection cancellation');
  return this.serialized(input.requestId,async()=>{const own=await this.own(),record=await this.outgoing((await this.store.all()).get(input.requestId),own),value=await this.provider.cancelConnectionRequest(input.requestId);this.live();this.latest=null;this.boundRow(value.request,record.request,own,false);need(Number.isSafeInteger(value.serverTime),'Invalid connection server time');return{requestId:input.requestId,status:value.request.status,policy:policy(value.policy)};});
 }
 async bind(input,{roomId,peerPublicKey,purpose=null}={}){
  need(input&&Object.keys(input).length===3&&C.REQUEST.test(input.requestId)&&C.DEVICE.test(input.peerDeviceId)&&/^[a-f0-9]{64}$/.test(input.transcriptHash),'Invalid connection session binding');
  const own=await this.own();let record=(await this.store.all()).get(input.requestId);need(record,'Missing original connection request');
  const request=record.request;let claims,invite;
  if(record.kind==='outgoing'){
   await this.outgoing(record,own);
   if(record.serverStatus!=='accepted'||!record.acceptedResponse){
    const value=await this.provider.connectionRequest(request.requestId);this.live();this.boundRow(value.request,request,own,false);need(value.request.status==='accepted'&&value.request.responseEnvelope,'Подключение ещё не принято получателем.');
    const acceptedResponse=this.identity.openInvitation(value.request.responseEnvelope);await this.verified(acceptedResponse,{own,response:true,original:request});
    record={...record,serverStatus:'accepted',acceptedResponse};await this.store.put(record);this.live();
   }
   const accepted=await this.verified(record.acceptedResponse,{own,response:true,original:request});claims=accepted.claims;invite=request.intent==='receive'?accepted.payload.invite:request.invite;
  }else{
   need(record.kind==='incoming'&&record.decision==='accept'&&record.response,'Подключение ещё не принято владельцем.');
   const original=await this.verified(request,{own});claims=original.claims;
   const recipient={accountId:claims.accountId,deviceId:claims.deviceId,certificate:request.fromCertificate};await this.verified(record.response,{own:recipient,response:true,original:request});
   if(record.serverStatus!=='accepted'){const value=await this.provider.connectionRequest(request.requestId);this.live();this.boundRow(value.request,request,own,true);need(value.request.status==='accepted','Подключение ещё не принято владельцем.');record={...record,serverStatus:'accepted'};await this.store.put(record);}
   invite=request.intent==='receive'?record.response.invite:request.invite;
  }
  need(!purpose||request.purpose===purpose,'Connection purpose does not match this surface');
  need(claims.deviceId===input.peerDeviceId&&claims.publicKey===peerPublicKey,'Connection peer does not match the proven RTC device');
  const parsed=this.invite(invite,{expiresAt:Math.min(request.expiresAt,record.response?.expiresAt||record.acceptedResponse?.expiresAt||Infinity)});need(parsed.roomId===roomId,'Connection invitation does not match the native RTC room');
  this.live();return{ok:true};
 }
}
module.exports={ConnectionRequests,supported,policy,row};
