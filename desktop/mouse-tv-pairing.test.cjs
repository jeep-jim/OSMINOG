'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomBytes,createCipheriv,createDecipheriv}=require('node:crypto');
const {MouseTvPairing,KEY}=require('./mouse-tv-pairing.cjs');
const value={endpoint:{host:'192.168.1.7',port:40000,pairId:'00112233445566778899aabbccddeeff',key:randomBytes(32).toString('base64url')},device:{id:'abcdef0123456789abcdef0123456789',name:'Living room'}};
function fixture(){
 const data={},key=randomBytes(32),writes=[];
 const store={get:async()=>structuredClone(data),set:async patch=>{writes.push(patch);Object.assign(data,structuredClone(patch));}};
 const safeStorage={isEncryptionAvailable:()=>true,encryptString:text=>{const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,cipher.update(text,'utf8'),cipher.final(),cipher.getAuthTag()]);},decryptString:bytes=>{const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));cipher.setAuthTag(bytes.subarray(-16));return Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]).toString('utf8');}};
 return{data,writes,store,safeStorage};
}
test('remembered TV credentials persist only as OS-protected ciphertext and are scoped to the injected profile store',async()=>{
 const f=fixture(),pairing=new MouseTvPairing(f);assert.equal(await pairing.save(value.endpoint,value.device),true);
 const raw=JSON.stringify(f.data);for(const secret of [value.endpoint.key,value.endpoint.pairId,value.endpoint.host,value.device.name])assert.ok(!raw.includes(secret));
 const restored=new MouseTvPairing(f);assert.deepEqual(await restored.load(),value);assert.deepEqual(restored.summary(),{storage:'protected',remembered:true,device:value.device});
 const separate=new MouseTvPairing({...f,store:{get:async()=>({}),set:async()=>{throw Error('no writes');}}});assert.equal(await separate.load(),null);
 await restored.forget();assert.equal(f.data[KEY],null);assert.equal(restored.summary().remembered,false);
});
test('unavailable OS protection is session-only and never writes plaintext or an application-key fallback',async()=>{
 const f=fixture();f.safeStorage.isEncryptionAvailable=()=>false;f.safeStorage.encryptString=()=>{throw Error('must not encrypt');};
 const pairing=new MouseTvPairing(f);assert.equal(await pairing.load(),null);assert.equal(await pairing.save(value.endpoint,value.device),false);assert.equal(f.writes.length,0);assert.equal(pairing.summary().storage,'session');assert.deepEqual(await pairing.load(),value);
 pairing.clear();assert.equal(pairing.summary().remembered,false);assert.equal(await pairing.load(),null);
});
test('corrupt protected pairing is not silently replaced and private boundaries deny reading and writing',async()=>{
 const f=fixture(),pairing=new MouseTvPairing(f);await pairing.save(value.endpoint,value.device);f.data[KEY].ciphertext='invalid';
 const corrupt=new MouseTvPairing(f);await assert.rejects(corrupt.load(),{code:'pairing-storage-unavailable'});assert.equal(f.writes.length,1);
 const locked=new MouseTvPairing({...f,isAllowed:()=>false});await assert.rejects(locked.load(),{code:'unavailable'});await assert.rejects(locked.save(value.endpoint,value.device),{code:'unavailable'});assert.equal(f.writes.length,1);
});
