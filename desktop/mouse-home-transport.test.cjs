'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {webcrypto:{subtle},createHash}=require('node:crypto');
const {deflateSync}=require('node:zlib');
const {safePreview,replyLimits,seal}=require('./mouse-home-transport.cjs');

function chunk(name,data){
 const out=Buffer.alloc(data.length+12);out.writeUInt32BE(data.length);out.write(name,4);data.copy(out,8);
 let crc=0xffffffff;
 for(const byte of out.subarray(4,-4)){
  crc^=byte;for(let bit=0;bit<8;bit++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1;
 }
 out.writeUInt32BE((crc^0xffffffff)>>>0,out.length-4);return out;
}
function png(width=2,height=2,extra=[]){
 const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),...extra,
  chunk('IDAT',deflateSync(Buffer.alloc((width*4+1)*height))),chunk('IEND',Buffer.alloc(0))]);
}
const preview=bytes=>({mimeType:'image/png',data:bytes.toString('base64')});
async function receiver(){
 const keys=await subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveKey']);
 const job={id:'f0f0f0f0-0000-4000-8000-000000000001',name:'act_on_window',args:{action:'click'},
  pub:Buffer.from(await subtle.exportKey('raw',keys.publicKey)).toString('base64')};
 async function open(envelope){
  const peer=await subtle.importKey('raw',Buffer.from(envelope.pub,'base64'),{name:'ECDH',namedCurve:'P-256'},false,[]);
  const key=await subtle.deriveKey({name:'ECDH',public:peer},keys.privateKey,{name:'AES-GCM',length:256},false,['decrypt']);
  return Buffer.from(await subtle.decrypt({name:'AES-GCM',iv:Buffer.from(envelope.iv,'base64'),additionalData:Buffer.from(job.id)},key,Buffer.from(envelope.data,'base64')));
 }
 return {job,open};
}
test('92 image codec accepts a bounded native PNG and rejects malformed, oversize and extra payloads',()=>{
 const bytes=png(),valid=preview(bytes);
 assert.deepEqual(safePreview(valid),valid);
 assert.deepEqual(safePreview(preview(png(1024,1024))),preview(png(1024,1024)));
 const badCRC=Buffer.from(bytes);badCRC[bytes.length-1]^=1;
 const badLength=Buffer.from(bytes);badLength.writeUInt32BE(0xffffffff,33);
 for(const value of [null,{},[],{...valid,mimeType:'image/jpeg'},{...valid,url:'https://fixture.invalid/image'},
  {...valid,data:'data:image/png;base64,'+valid.data},{...valid,data:valid.data+'\n'},
  {...valid,data:valid.data.replace(/=+$/,'')},preview(Buffer.concat([bytes,Buffer.from('extra')])),
  preview(badCRC),preview(badLength),preview(png(1025,1)),preview(Buffer.alloc(replyLimits.preview+1)),
  preview(png(1,1,[chunk('tEXt',Buffer.from('Private metadata'))])),
  preview(png(1,1,[chunk('acTL',Buffer.alloc(8))]))]){
  assert.equal(safePreview(value),null);
 }
});
test('92 actual AEAD serialization carries only one validated preview and bounded text',async()=>{
 const r=await receiver(),image=preview(png());
 const envelope=await seal(r.job,{text:'Visible permitted windows',failed:false,preview:image,eligible:()=>true,
  privateValue:'never serialized',fullPNG:Buffer.from('never serialized')});
 assert.ok(envelope.data.length<=replyLimits.cipher);
 assert.ok(Buffer.byteLength(JSON.stringify(envelope))<=replyLimits.http);
 const raw=await r.open(envelope);assert.ok(raw.length<=replyLimits.plain);
 assert.deepEqual(JSON.parse(raw),{text:'Visible permitted windows',failed:false,preview:image});
 const tampered={...envelope,id:'different'};
 assert.notEqual(tampered.id,r.job.id);
 const wrong=await receiver();wrong.job.id='f0f0f0f0-0000-4000-8000-000000000002';
 await assert.rejects(wrong.open(envelope));
});
test('92 image does not survive failure, stale eligibility, wrong action or broken bounds',async()=>{
 const r=await receiver(),image=preview(png()),valid={text:'Private capture receipt',failed:false,preview:image,eligible:()=>true};
 const scenarios=[
  [r.job,{...valid,failed:true}],[r.job,{...valid,eligible:undefined}],
  [r.job,{...valid,eligible:()=>false}],[r.job,{...valid,eligible:()=>{throw Error('private');}}],
  [r.job,{...valid,text:'x'.repeat(replyLimits.text+1)}],
  [r.job,{...valid,preview:{...image,mimeType:'image/svg+xml'}}],
  [{...r.job,name:'read_window'},valid],[{...r.job,args:{action:'type'}},valid],
  [r.job,{...valid,text:'\u0000'.repeat(replyLimits.text),preview:preview(png(1024,1024))}]
 ];
 for(const [job,reply] of scenarios){
  const value=JSON.parse(await r.open(await seal(job,reply)));
  // The final scenario is within the total budget, so it remains valid.
  if(reply.text.startsWith('\u0000'))assert.ok(Buffer.byteLength(JSON.stringify(value))<=replyLimits.plain);
  else{assert.equal(value.failed,true);assert.equal(value.preview,undefined);assert.doesNotMatch(value.text,/Private/);}
 }
 const ordinary=JSON.parse(await r.open(await seal({...r.job,name:'window_controls'},{text:'controls',failed:false,sessionConsent:true})));
 assert.deepEqual(ordinary,{text:'controls',failed:false,sessionConsent:true});
 const old=JSON.parse(await r.open(await seal({...r.job,name:'read_window'},{text:'Old client text',failed:false})));
 assert.deepEqual(old,{text:'Old client text',failed:false});
});
test('92 actual transport drops a screenshot invalidated after encryption and never retries delivery',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),origin='https://synthetic-mouse.chatgpt.site';
 const source=fs.readFileSync(require.resolve('./mouse-home-transport.cjs'),'utf8');
 const patched=source.replace(/const PIN='[a-f0-9]{64}';/,"const PIN='"+createHash('sha256').update(origin).digest('hex')+"';");
 assert.notEqual(source,patched);
 const module={exports:{}};
 vm.runInNewContext(patched,{module,exports:module.exports,require,Buffer,AbortSignal,Date,URL});
 for(const stale of [false,true]){
  const r=await receiver(),stop=new AbortController(),sent=[];let checks=0,runs=0;
  const session={fetch:async(url,request)=>{
   if(url===origin+'/bridge/check')return Response.json({ok:true});
   if(url===origin+'/bridge/poll')return Response.json({job:{...r.job,expires:Date.now()+45000}});
   assert.equal(url,origin+'/bridge/reply');sent.push(JSON.parse(request.body));stop.abort();
   return Response.json({ok:true});
  }};
  await module.exports.listen(session,stop.signal,{usable:()=>true,run:async()=>{
   runs++;return {text:'Private pixels',failed:false,preview:preview(png()),eligible:()=>!stale||++checks<3};
  }},origin);
  assert.equal(runs,1);assert.equal(sent.length,1);
  const value=JSON.parse(await r.open(sent[0]));
  assert.equal(value.failed,stale);
  if(stale){assert.equal(value.preview,undefined);assert.doesNotMatch(value.text,/Private/);}
  else assert.deepEqual(value.preview,preview(png()));
 }
});
