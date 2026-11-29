'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),crypto=require('node:crypto');
const {nativeRoundtrip,packagedIdentity}=require('./mouse-646-storage-warmup.cjs');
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
test('packaged identity hashes exact archive bytes without Electron virtual ASAR filesystem',()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mouse646-asar-'));
 try{
  const executable=path.join(root,'Mouse'),archive=Buffer.from('synthetic raw ASAR archive bytes');
  fs.writeFileSync(executable,'synthetic executable');fs.writeFileSync(path.join(root,'app.asar'),archive);
  const modules=[];
  const result=vm.runInNewContext('('+packagedIdentity.toString()+')()',{
   process:{pid:43210,execPath:executable,resourcesPath:root},
   require:name=>{modules.push(name);if(name==='node:fs')throw Error('Electron ASAR virtual filesystem cannot read the archive itself');
    if(name==='original-fs')return fs;
    if(name==='electron')return{app:{isPackaged:true,getVersion:()=> '6.0.46',getPath:()=>root}};
    return require(name);}
  });
  assert.ok(modules.includes('original-fs'));assert.ok(!modules.includes('node:fs'));
  assert.equal(result.asarSHA256,crypto.createHash('sha256').update(archive).digest('hex'));
  assert.equal(result.executableSHA256,crypto.createHash('sha256').update('synthetic executable').digest('hex'));
  assert.equal(result.executable,fs.realpathSync(executable));
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
