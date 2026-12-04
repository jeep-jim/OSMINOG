'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../desktop/home-android/app/src/androidTest/assets/home54-flash-observe.js'),'utf8');
const keys=['sourcePreparationMs','connectionMs','iceGatherMs','authenticationMs','payloadMs','finalizationMs','nativeReadMs','nativeReadCalls','nativeWriteMs','nativeWriteCalls','nativeFinalizeMs','nativeFinalizeCalls','transferredBytes'];
function fixture(native=false){
  const elements=new Map(),intervals=[];let codecCalls=0;
  class Bytes extends Uint8Array{}
  Object.defineProperty(Bytes.prototype,'toBase64',{value:native?()=>{codecCalls++;throw Error('Passive snapshot must not encode');}:undefined});
  Object.defineProperty(Bytes,'fromBase64',{value:native?()=>{codecCalls++;throw Error('Passive snapshot must not decode');}:undefined});
  class Peer extends EventTarget{}
  const document={documentElement:{dataset:{}},getElementById(id){if(!elements.has(id))elements.set(id,{dataset:{},hidden:id.includes('canvas'),disabled:false,value:'',textContent:'',classList:{contains:()=>false},closest:()=>null,getClientRects:()=>[{}],addEventListener(){}});return elements.get(id);}};
  const context=vm.createContext({RTCPeerConnection:Peer,performance:{now:()=>100},document,getComputedStyle:()=>({visibility:'visible'}),TextEncoder,Uint8Array:Bytes,
    setInterval(fn,delay){intervals.push({fn,delay});},MouseFlashTransfer:{directCandidatePair(){throw Object.assign(Error(),{code:'RELAY_FORBIDDEN'});}}});
  vm.runInContext(source,context);return{snapshot:()=>JSON.parse(JSON.stringify(context.__home54.snapshot())),set:value=>{document.getElementById('transfer-timing').dataset.timing=value;},intervals,calls:()=>codecCalls};
}
const valid=()=>({schema:1,...Object.fromEntries(keys.map(key=>[key,key==='sourcePreparationMs'?null:key==='transferredBytes'?3340000:17])),completed:true});
test('passive file timing exports only bounded numeric fields and two actual codec availability booleans',()=>{
  for(const native of [false,true]){
    const f=fixture(native),value=valid();value.privateUrl='PRIVATE_URL_TOKEN';value.path='PRIVATE_PATH';f.set(JSON.stringify(value));
    const first=f.snapshot();assert.deepEqual(first.fileTiming,valid());assert.deepEqual(first.nativeCodec,{encode:native,decode:native});assert.equal(f.calls(),0);
    assert.equal(JSON.stringify(first.fileTiming).includes('PRIVATE'),false);assert.ok(JSON.stringify(first.fileTiming).length<1024);
    first.fileTiming.transferredBytes=1;assert.equal(f.snapshot().fileTiming.transferredBytes,3340000);
    assert.equal(f.intervals.length,1);assert.equal(f.intervals[0].delay,100,'Observation adds no new poll or wait');
  }
});
test('malformed, missing, oversized or nonnumeric timing data produces no diagnostic payload',()=>{
  const f=fixture();assert.equal(f.snapshot().fileTiming,null);
  for(const value of ['', '{', ' '.repeat(4097), JSON.stringify({...valid(),schema:2}), JSON.stringify({...valid(),completed:'true'}),
    ...[-1,.5,'PRIVATE',null,Number.MAX_SAFE_INTEGER+1].map(number=>JSON.stringify({...valid(),nativeReadCalls:number})),
    JSON.stringify({...valid(),nativeWriteMs:'PRIVATE'}),JSON.stringify({...valid(),transferredBytes:undefined})]){
    f.set(value);assert.equal(f.snapshot().fileTiming,null);
  }
});
