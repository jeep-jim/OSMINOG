'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../desktop/home-android/app/src/main/assets/flash/native.js'),'utf8');
function bridge(port){const sent=[],context=vm.createContext({Uint8Array,ArrayBuffer,Map,Set,btoa,atob,setTimeout,clearTimeout,
 [port?'MousePortBridge':'MouseFlashBridge']:{post:raw=>sent.push(JSON.parse(raw))}});vm.runInContext(source,context);return{context,sent,api:context[port?'MousePortNative':'MouseFlashNative'],reply:context[port?'MousePortReply':'MouseFlashReply']};}
test('Android exposes files only even when a retired native bridge is offered',async()=>{
 const b=bridge(false);assert.equal(b.context.MousePortNative,undefined);assert.equal(b.context.MousePortReply,undefined);assert.equal(b.context.MousePortAppearance,undefined);
 const result=b.api.call('config'),request=b.sent.pop();b.reply(request.id,{surface:'files'},null);assert.equal((await result).surface,'files');
 const retired=bridge(true);assert.equal(retired.context.MousePortNative,undefined);assert.equal(retired.context.MousePortReply,undefined);
 await assert.rejects(retired.context.MouseFlashNative.call('config'));
 assert.equal(retired.sent.length,0,'A retired Port bridge must never receive a native message');
});
test('server policy errors retain only bounded typed metadata, while older string failures still work',async()=>{
 const b=bridge(false),request=b.api.call('account-request-create',{accountId:7});const message=b.sent.pop();
 b.reply(message.id,null,{message:'ID_REQUESTS_CODE_ONLY',code:'ID_REQUESTS_CODE_ONLY',status:429,serverTime:1900000000000,policy:{codeOnlyUntil:1900086400000,declinedTargetCount:2},secret:'never copied'});
 await assert.rejects(request,error=>error.code==='ID_REQUESTS_CODE_ONLY'&&error.status===429&&error.policy.declinedTargetCount===2&&error.policy.codeOnlyUntil===1900086400000&&error.secret===undefined);
 const old=b.api.call('config'),oldMessage=b.sent.pop();b.reply(oldMessage.id,null,'Cancelled');await assert.rejects(old,/Cancelled/);
 const bad=b.api.call('account-policy'),badMessage=b.sent.pop();b.reply(badMessage.id,null,{message:'Unavailable',code:'not safe!',status:999,serverTime:-1,policy:{codeOnlyUntil:'forever',declinedTargetCount:2}});
 await assert.rejects(bad,error=>error.code===undefined&&error.status===undefined&&error.serverTime===undefined&&error.policy===undefined);
});
