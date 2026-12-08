'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {registrationExpression}=require('./mouse665-account-upgrade.cjs');

test('published predecessor registration reads the nested account state without returning credentials',async()=>{
 const payload={password:'fixture-key-123',name:'Owned migration',email:'owned@example.invalid'};
 const calls=[];
 const value=await vm.runInNewContext(registrationExpression(payload),{MouseNative:{account:async(action,input)=>{
  calls.push({action,input});return{state:{phase:'authenticated',accountId:2,recoveryPending:true,recoveryKey:'private-recovery-code',busy:true},recoveryKey:'private-recovery-code'};
 }}});
 assert.deepEqual(JSON.parse(JSON.stringify(calls)),[{action:'register',input:payload}]);
 assert.deepEqual(JSON.parse(JSON.stringify(value)),{accountId:2,phase:'authenticated',recoveryPending:true});
 assert.equal(JSON.stringify(value).includes('private-recovery-code'),false);
});

test('flat or incomplete registration responses cannot silently become a signed predecessor',async()=>{
 for(const response of [{phase:'authenticated',accountId:2,recoveryPending:true},{state:{phase:'guest',accountId:null,recoveryPending:false}},{state:{phase:'authenticated',accountId:2,recoveryPending:false}},null]){
  await assert.rejects(vm.runInNewContext(registrationExpression({}),{MouseNative:{account:async()=>response}}),/nested authenticated state/);
 }
});
