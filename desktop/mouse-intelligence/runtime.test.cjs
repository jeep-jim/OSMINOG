'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const {verify,allowed}=require('./runtime.cjs');
test('download origin policy rejects unknown hosts and plaintext',()=>{
 assert.equal(allowed('https://huggingface.co/a'),true);assert.equal(allowed('https://cas-bridge.xethub.hf.co/x'),true);
 for(const url of ['http://huggingface.co/a','https://huggingface.co.evil.test/','https://127.0.0.1/','https://u:p@huggingface.co/','https://github.com:81/x'])assert.equal(allowed(url),false);
});
test('cached weights are verified, tampered files not overwritten',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-asset-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const file=path.join(dir,'test.gguf'),s=new AbortController().signal,asset={file:'test.gguf',maxBytes:50,sha256:createHash('sha256').update('abc').digest('hex')};
 assert.equal(await verify(file,asset,s),false);await fs.writeFile(file,'abc');assert.equal(await verify(file,asset,s),true);await fs.writeFile(file,'abd');await assert.rejects(verify(file,asset,s),/Контрольная сумма/);assert.equal(await fs.readFile(file,'utf8'),'abd');
});

test('reclaimable mac memory counts only free, inactive, speculative pages',()=>{const {reclaimableMemory}=require('./runtime.cjs');assert.equal(reclaimableMemory('Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free: 100.\nPages inactive: 30.\nPages speculative: 20.\nPages wired down: 999999.',999999999,1),150*16384);});
