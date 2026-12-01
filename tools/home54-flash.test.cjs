'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),assets=path.join(root,'desktop/home-android/app/src/main/assets/flash');
function bridge(){
 const sent=[],timers=new Set();
 const context=vm.createContext({Uint8Array,ArrayBuffer,Map,Set,btoa,atob,MouseFlashBridge:{post:raw=>sent.push(JSON.parse(raw))},setTimeout:fn=>{timers.add(fn);return fn;},clearTimeout:fn=>timers.delete(fn)});
 vm.runInContext(fs.readFileSync(path.join(assets,'native.js'),'utf8'),context);
 return {api:context.MouseFlashNative,reply:context.MouseFlashReply,sent,timers};
}
test('Android bridge transports a full desktop-sized binary block without changing its hash or capability',async()=>{
 const b=bridge(),data=crypto.randomBytes(1048576),digest=crypto.createHash('sha256').update(data).digest('hex');
 const write=b.api.call('write-block',{receiveId:'native-capability',fileId:'file-id',offset:1048576,data,sha256:digest});
 assert.equal(b.sent.length,1);assert.equal(b.sent[0].payload.data,data.toString('base64url'));assert.equal(b.sent[0].payload.receiveId,'native-capability');assert.equal(b.sent[0].payload.offset,1048576);
 b.reply(b.sent[0].id,{id:'file-id',offset:2097152},null);assert.equal((await write).offset,2097152);
 const read=b.api.call('read-block',{sourceId:'native-source',fileId:'file-id',offset:1048576,length:data.length});
 b.reply(b.sent[1].id,{data:data.toString('base64url'),sha256:digest},null);const result=await read;
 assert.ok(result.data instanceof Uint8Array);assert.equal(result.data.length,1048576);assert.equal(crypto.createHash('sha256').update(result.data).digest('hex'),digest);assert.equal(result.sha256,digest);assert.equal(b.timers.size,0);
});
test('bridge preserves byte-view boundaries and rejects noncanonical, oversized or nonbinary blocks',async()=>{
 const b=bridge(),source=Uint8Array.from([8,0,255,253,9]),view=source.subarray(1,4),write=b.api.call('write-block',{data:view});
 assert.equal(b.sent[0].payload.data,'AP_9');b.reply(b.sent[0].id,{ok:true},null);await write;
 for(const data of ['AP_9',new Uint8Array(1048577),{0:1,length:1}])await assert.rejects(b.api.call('write-block',{data}));
 assert.equal(b.sent.length,1);
 for(const data of ['AQ==','AR','!','A','A'.repeat(1398103),null]){
  const read=b.api.call('read-block',{}),message=b.sent.at(-1);b.reply(message.id,{data},null);await assert.rejects(read);
 }
 assert.equal(b.timers.size,0);
});
test('bridge bounds pending native work and ignores stale replies',async()=>{
 const b=bridge(),calls=Array.from({length:12},()=>b.api.call('config'));
 await assert.rejects(b.api.call('config'));assert.equal(b.sent.length,12);
 b.reply(999,{unexpected:true},null);
 b.sent.forEach(message=>b.reply(message.id,{ok:true},null));assert.ok((await Promise.all(calls)).every(item=>item.ok));assert.equal(b.timers.size,0);
});
test('Android carries the exact desktop crypto and transfer protocol, with an auditable presentation-only adaptation',()=>{
 const proof=JSON.parse(fs.readFileSync(path.join(assets,'provenance.json'))),hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
 for(const [name,item]of Object.entries(proof.files)){
  assert.equal(item.sha256,hash(fs.readFileSync(path.join(root,item.source))));assert.equal(item.packagedSha256||item.sha256,hash(fs.readFileSync(path.join(assets,name))));
 }
 for(const name of ['transfer.js','crypto.js'])assert.deepEqual(fs.readFileSync(path.join(assets,name)),fs.readFileSync(path.join(root,proof.files[name].source)));
 const activity=fs.readFileSync(path.join(root,'desktop/home-android/app/src/main/java/black/mouse/home/flash/FlashActivity.kt'),'utf8');
 assert.match(activity,/connect-src 'none'/);assert.match(activity,/allowFileAccess = false; allowContentAccess = false/);assert.match(activity,/shouldOverrideUrlLoading[\s\S]*?Boolean = true/);assert.match(activity,/WebView\.setWebContentsDebuggingEnabled\(BuildConfig\.DEBUG\)/);
 const flash=fs.readFileSync(path.join(assets,'flash.js'),'utf8');assert.match(flash,/typ relay/);assert.match(flash,/directCandidatePair/);assert.match(flash,/Подтвердить|Подтвердите/);
});
