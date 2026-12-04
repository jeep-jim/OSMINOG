'use strict';
// Shared with Android: new purpose-bound messages use the existing sealed
// invitation envelope, but independent signatures and canonical JSON.
const {createHash}=require('node:crypto');
const TTL=300000,SKEW=60000,REQUEST=/^[A-Za-z0-9_-]{43}$/,DEVICE=/^[a-f0-9]{32}$/;
const REQUEST_KEYS=['v','requestId','purpose','intent','fromCertificate','toAccountId','toDeviceId','issuedAt','expiresAt','invite'];
const RESPONSE_KEYS=[...REQUEST_KEYS.slice(0,7),'requestHash',...REQUEST_KEYS.slice(7)];
const need=(value,message)=>{if(!value)throw Error(message);};
function canonical(value){
 if(value===null||typeof value==='boolean'||typeof value==='string')return JSON.stringify(value);
 if(typeof value==='number'){need(Number.isSafeInteger(value),'Unsafe connection number');return String(value);}
 if(Array.isArray(value))return'['+value.map(canonical).join(',')+']';
 need(value&&typeof value==='object'&&Object.getPrototypeOf(value)!==Array.prototype,'Invalid connection value');
 return'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
}
function unsigned(value,response=false){
 const keys=response?RESPONSE_KEYS:REQUEST_KEYS;
 need(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length+(Object.hasOwn(value,'signature')?1:0)&&keys.every(key=>Object.hasOwn(value,key)),'Invalid signed connection fields');
 const output={};for(const key of keys)output[key]=value[key];return output;
}
function transcript(value,response=false){return createHash('sha256').update((response?'MouseConnectionResponse:v1:':'MouseConnectionRequest:v1:')+canonical(unsigned(value,response))).digest('hex');}
function validate(value,{response=false,now=Date.now()}={}){
 const payload=unsigned(value,response);
 need(payload.v===1&&REQUEST.test(payload.requestId)&&['files','screen'].includes(payload.purpose)&&['send','receive'].includes(payload.intent)&&!(payload.purpose==='screen'&&payload.intent==='receive'),'Invalid connection purpose');
 need(Number.isSafeInteger(payload.toAccountId)&&payload.toAccountId>0&&DEVICE.test(payload.toDeviceId),'Invalid connection recipient');
 need(Number.isSafeInteger(payload.issuedAt)&&Number.isSafeInteger(payload.expiresAt)&&payload.issuedAt<=now+SKEW&&payload.expiresAt>now&&payload.expiresAt>payload.issuedAt&&payload.expiresAt-payload.issuedAt<=TTL,'Expired connection request');
 need(payload.fromCertificate&&typeof payload.fromCertificate==='object'&&typeof value.signature==='string','Missing connection signature');
 if(response)need(/^[a-f0-9]{64}$/.test(payload.requestHash),'Invalid original request hash');
 const hasInvite=response?payload.intent==='receive':payload.intent==='send';
 need(hasInvite?typeof payload.invite==='string'&&payload.invite.length>0&&payload.invite.length<=8192:payload.invite===null,'Invalid connection invitation');
 need(Buffer.byteLength(canonical(payload))<=12000,'Oversized connection request');
 return payload;
}
module.exports={canonical,transcript,validate,unsigned,TTL,SKEW,REQUEST,DEVICE,REQUEST_KEYS,RESPONSE_KEYS};
