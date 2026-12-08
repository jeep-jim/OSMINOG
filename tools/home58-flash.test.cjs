'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const {createRequire}=require('node:module');
const root=path.resolve(__dirname,'..'),assets=path.join(root,'desktop/home-android/app/src/main/assets/flash');
const bridgeSource=fs.readFileSync(path.join(assets,'native.js'),'utf8');
const actualCodec=typeof Uint8Array.prototype.toBase64==='function'&&typeof Uint8Array.fromBase64==='function';
function bridge(mode){
  const sent=[],timers=new Set(),counts={encode:0,decode:0,btoa:0,atob:0};
  class Bytes extends Uint8Array{}
  Object.defineProperty(Bytes.prototype,'toBase64',{value:mode==='fallback'?undefined:function(options){
    counts.encode++;assert.equal(options.alphabet,'base64url');assert.equal(options.omitPadding,true);
    return mode==='native'?Uint8Array.prototype.toBase64.call(this,options):Buffer.from(this.buffer,this.byteOffset,this.byteLength).toString('base64url');
  }});
  Object.defineProperty(Bytes,'fromBase64',{value:mode==='fallback'?undefined:(value,options)=>{
    counts.decode++;assert.equal(options.alphabet,'base64url');assert.equal(options.lastChunkHandling,'loose');
    return mode==='native'?Uint8Array.fromBase64(value,options):new Bytes(Buffer.from(value,'base64url'));
  }});
  const context=vm.createContext({Uint8Array:Bytes,ArrayBuffer,Map,Set,
    btoa:value=>{counts.btoa++;return btoa(value);},atob:value=>{counts.atob++;return atob(value);},
    MouseFlashBridge:{post:raw=>sent.push(JSON.parse(raw))},setTimeout:fn=>{timers.add(fn);return fn;},clearTimeout:fn=>timers.delete(fn)});
  vm.runInContext(bridgeSource,context);return{api:context.MouseFlashNative,reply:context.MouseFlashReply,sent,timers,counts};
}
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
async function roundTrip(b,data){
  const expected=data.toString('base64url'),write=b.api.call('write-block',{receiveId:'cap',data});
  const encoded=b.sent.pop();assert.equal(encoded.payload.data,expected);b.reply(encoded.id,{ok:true},null);await write;
  const read=b.api.call('read-block',{sourceId:'cap'}),request=b.sent.pop();b.reply(request.id,{data:expected},null);
  const result=await read;assert.equal(hash(result.data),hash(data));assert.equal(b.timers.size,0);return result.data;
}

test('Android native and legacy codecs preserve every block boundary and reject bad canonical data before decoding',async()=>{
  for(const mode of ['fallback','contract',...(actualCodec?['native']:[])]){
    const b=bridge(mode);
    for(const length of [0,1,2,3,16383,16384,16385,1048575,1048576])await roundTrip(b,crypto.randomBytes(length));
    const backing=Buffer.allocUnsafeSlow(123);crypto.randomFillSync(backing);assert.equal(backing.byteOffset,0);
    await roundTrip(b,backing.subarray(0,53)); // zero-offset view must not include the backing suffix
    await roundTrip(b,backing.subarray(17,69)); // nonzero-offset view must not expose the backing prefix
    const decodes=b.counts.decode;
    for(const data of ['AR','AAF','A','AQ==','AA\n','AA+_','A'.repeat(1398103),null]){
      const pending=b.api.call('read-block',{}),request=b.sent.pop();b.reply(request.id,{data},null);await assert.rejects(pending);
    }
    assert.equal(b.counts.decode,decodes,'The native decoder cannot relax the canonical validation');
    assert.equal(b.timers.size,0);
    if(mode==='fallback'){assert.equal(b.counts.encode,0);assert.equal(b.counts.decode,0);assert.ok(b.counts.btoa>0&&b.counts.atob>0);}
    else{assert.ok(b.counts.encode>0&&b.counts.decode>0);assert.equal(b.counts.btoa,0);assert.equal(b.counts.atob,0);}
  }
});

test('new diagnostics and shorter polling are enabled on Mac only; source preparation excludes the file picker',async()=>{
  const filename=path.join(root,'desktop/mouse-flash.cjs'),source=fs.readFileSync(filename,'utf8');
  for(const platform of ['darwin','win32','linux']){
    let now=0;const exported={exports:{}};
    vm.runInNewContext(source,{module:exported,exports:exported.exports,require:createRequire(filename),process:{platform},performance:{now:()=>now}});
    const service=Object.create(exported.exports.FlashService.prototype);service.broker='https://mouse.black';service.stunServers=[];service.theme='dark';service.getLocale=()=> 'ru';service.surface=platform==='darwin'?'files':'legacy';
    const selected={sourceId:'scoped-source',manifest:{fixture:true},manifestHash:'a'.repeat(64)},calls=[];
    service.select=async()=>{calls.push('picker');now+=5000;return['selected-file'];};
    const context={identity:{identity:{fixture:true}},window:{},accounts:{snapshot:async()=>null},sourceIds:new Set(),receiveIds:new Set(),
      files:{prepareSource:async paths=>{assert.deepEqual(paths,['selected-file']);calls.push('prepare');now+=125;return selected;}}};
    const config=await service.dispatch(context,'config',{});
    assert.equal(config.flashPerformance?.version,platform==='darwin'?1:undefined);
    const result=await service.dispatch(context,'choose-source',{});assert.deepEqual(calls,['picker','prepare']);
    assert.equal(result.preparationMs,platform==='darwin'?125:undefined);
    if(platform!=='darwin')assert.equal(result,selected,'Other desktop platforms retain the exact return value');
  }
});

test('Android60 removes screen runtime while retaining exact pinned v1 file transport and crypto',()=>{
  const {derivePackaged,retainedSha256}=require('./home60-flash-bundle.cjs'),proof=JSON.parse(fs.readFileSync(path.join(assets,'provenance.json')));
  assert.equal(proof.generator,'tools/home60-flash-bundle.cjs');assert.equal(proof.schema,3);assert.deepEqual(proof.changedRuntimeAssets,['flash.js','connection-ui.js']);
  assert.deepEqual(proof.retainedBaseline.retainedAssets,['transfer.js','crypto.js','base.css']);
  assert.deepEqual(proof.removedRuntimeAssets,['home-share.js','home-share.css','port-viewer.js','port-viewer.css','../port/index.html','../port/peer.html','../port/peer.js','../port/zxing-LICENSE.txt']);
  assert.equal(proof.desktopEntry,undefined,'Android60 must not generate a desktop Port entry');
  for(const name of proof.removedRuntimeAssets)assert.equal(fs.existsSync(path.join(assets,name)),false,'Retired screen asset: '+name);
  for(const [name,item]of Object.entries(proof.files)){
    const original=fs.readFileSync(path.join(root,item.source)),packaged=fs.readFileSync(path.join(assets,name));
    assert.deepEqual(derivePackaged(name,original),packaged);assert.equal(hash(original),item.sha256);assert.equal(hash(packaged),item.packagedSha256||item.sha256);
    if(Object.hasOwn(retainedSha256,name))assert.throws(()=>derivePackaged(name,Buffer.concat([original,Buffer.from('\n')])),/retained file protocol\/baseline bytes changed/);
  }
  assert.throws(()=>derivePackaged('home-share.js',Buffer.from('retired')),/Unknown60 shared asset/);
  const html=fs.readFileSync(path.join(root,proof.files['index.html'].source));
  assert.throws(()=>derivePackaged('index.html',Buffer.from(html.toString().replace('<title>Mouse Flash</title>','<title>Changed</title>'))),/exactly once/);
});

test('native engine codec: measured 3 MB bridge and verification work, not network or device throughput',{skip:!actualCodec},async t=>{
  const data=Buffer.alloc(3000000);for(let i=0;i<data.length;i++)data[i]=(i*131+(i>>>8))&255;
  const pieces=[];for(let offset=0;offset<data.length;offset+=1048576)pieces.push(data.subarray(offset,offset+1048576));
  const timings={fallback:[],native:[]};
  for(let iteration=0;iteration<8;iteration++)for(const mode of (iteration%2?['native','fallback']:['fallback','native'])){
    const b=bridge(mode),start=performance.now();for(const piece of pieces)await roundTrip(b,piece);
    const elapsed=performance.now()-start;if(iteration)timings[mode].push(elapsed);
  }
  const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
  t.diagnostic(JSON.stringify({fixture:'host V8 codec, JSON and byte-hash assertions; no disk, RTC, Android WebView or Mac package',node:process.version,v8:process.versions.v8,bytes:data.length,
    rounds:7,medianMs:{fallback:Number(median(timings.fallback).toFixed(3)),native:Number(median(timings.native).toFixed(3))},hash:hash(data),timingsMs:timings}));
});
