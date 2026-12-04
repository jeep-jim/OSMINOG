'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../desktop/home-android/app/src/main/assets/flash/native.js'),'utf8');
function bridge(port){const sent=[],context=vm.createContext({Uint8Array,ArrayBuffer,Map,Set,btoa,atob,setTimeout,clearTimeout,
 [port?'MousePortBridge':'MouseFlashBridge']:{post:raw=>sent.push(JSON.parse(raw))}});vm.runInContext(source,context);return{context,sent,api:context[port?'MousePortNative':'MouseFlashNative'],reply:context[port?'MousePortReply':'MouseFlashReply']};}
test('Android publishes exactly the facade of the native-owned surface',async()=>{
 for(const port of [false,true]){const b=bridge(port);assert.equal(b.context[port?'MouseFlashNative':'MousePortNative'],undefined);assert.equal(b.context[port?'MouseFlashReply':'MousePortReply'],undefined);
  const result=b.api.call('config'),request=b.sent.pop();assert.equal(request.action,'config');b.reply(request.id,{surface:port?'port':'files'},null);assert.equal((await result).surface,port?'port':'files');}
});
test('server policy errors retain only bounded typed metadata, while older string failures still work',async()=>{
 const b=bridge(true),request=b.api.call('account-request-create',{accountId:7});const message=b.sent.pop();
 b.reply(message.id,null,{message:'ID_REQUESTS_CODE_ONLY',code:'ID_REQUESTS_CODE_ONLY',status:429,serverTime:1900000000000,policy:{codeOnlyUntil:1900086400000,declinedTargetCount:2},secret:'never copied'});
 await assert.rejects(request,error=>error.code==='ID_REQUESTS_CODE_ONLY'&&error.status===429&&error.policy.declinedTargetCount===2&&error.policy.codeOnlyUntil===1900086400000&&error.secret===undefined);
 const old=b.api.call('config'),oldMessage=b.sent.pop();b.reply(oldMessage.id,null,'Cancelled');await assert.rejects(old,/Cancelled/);
 const bad=b.api.call('account-policy'),badMessage=b.sent.pop();b.reply(badMessage.id,null,{message:'Unavailable',code:'not safe!',status:999,serverTime:-1,policy:{codeOnlyUntil:'forever',declinedTargetCount:2}});
 await assert.rejects(bad,error=>error.code===undefined&&error.status===undefined&&error.serverTime===undefined&&error.policy===undefined);
});
