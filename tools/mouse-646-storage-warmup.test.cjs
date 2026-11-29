'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),crypto=require('node:crypto');
const {nativeRoundtrip}=require('./mouse-646-storage-warmup.cjs');
function invoke(storage){return vm.runInNewContext('('+nativeRoundtrip.toString()+')()',{require:name=>name==='electron'?{safeStorage:storage}:require(name),Buffer});}
test('roundtrip emits only boolean and size metadata, with no synthetic nonce or ciphertext',()=>{
 let text,cipher;const calls=[];
 const storage={isEncryptionAvailable(){calls.push('available');assert.strictEqual(this,storage);return true;},encryptString(value){calls.push('encrypt');assert.strictEqual(this,storage);text=value;cipher=Buffer.from(value);return cipher;},decryptString(value){calls.push('decrypt');assert.strictEqual(this,storage);assert.strictEqual(value,cipher);return value.toString();}};
 const result=invoke(storage);assert.deepEqual(calls,['available','encrypt','decrypt']);assert.match(text,/^[a-f0-9]{64}$/);
 assert.deepEqual(JSON.parse(JSON.stringify(result)),{matches:true,encryptedBytes:64,nativeSafeStorage:true});assert.equal(JSON.stringify(result).includes(text),false);assert.ok(cipher.every(byte=>byte===0));
});
test('unavailable storage is rejected before encryption',()=>{
 assert.throws(()=>invoke({isEncryptionAvailable:()=>false,encryptString(){assert.fail('must not encrypt');}}),/Native encryption unavailable/);
});
test('mismatched decryption cannot complete and wipes the synthetic ciphertext',()=>{
 const cipher=crypto.randomBytes(80);assert.throws(()=>invoke({isEncryptionAvailable:()=>true,encryptString:()=>cipher,decryptString:()=>''}),/did not match/);assert.ok(cipher.every(byte=>byte===0));
});
test('native failure is not transformed into successful diagnostic metadata',()=>{
 const failure=Error('synthetic native rejection');assert.throws(()=>invoke({isEncryptionAvailable:()=>true,encryptString(){throw failure;}}),error=>error===failure);
});
