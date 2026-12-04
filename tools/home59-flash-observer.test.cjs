'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../desktop/home-android/app/src/androidTest/assets/home54-flash-observe.js'),'utf8');
const keys=['sourcePreparationMs','connectionMs','iceGatherMs','authenticationMs','payloadMs','finalizationMs','nativeReadMs','nativeReadCalls','nativeWriteMs','nativeWriteCalls','nativeFinalizeMs','nativeFinalizeCalls','transferredBytes'];
function fixture(native=false,Peer=class extends EventTarget{}){
  const elements=new Map(),intervals=[];let codecCalls=0;
  class Bytes extends Uint8Array{}
  Object.defineProperty(Bytes.prototype,'toBase64',{value:native?()=>{codecCalls++;throw Error('Passive snapshot must not encode');}:undefined});
  Object.defineProperty(Bytes,'fromBase64',{value:native?()=>{codecCalls++;throw Error('Passive snapshot must not decode');}:undefined});
  const document={documentElement:{dataset:{}},getElementById(id){if(!elements.has(id))elements.set(id,{dataset:{},hidden:id.includes('canvas'),disabled:false,value:'',textContent:'',classList:{contains:()=>false},closest:()=>null,getClientRects:()=>[{}],addEventListener(){}});return elements.get(id);}};
  const context=vm.createContext({RTCPeerConnection:Peer,performance:{now:()=>100},document,getComputedStyle:()=>({visibility:'visible'}),TextEncoder,Uint8Array:Bytes,
    setInterval(fn,delay){intervals.push({fn,delay});},MouseFlashTransfer:{directCandidatePair(){throw Object.assign(Error(),{code:'RELAY_FORBIDDEN'});}}});
  vm.runInContext(source,context);return{context,snapshot:()=>JSON.parse(JSON.stringify(context.__home54.snapshot())),set:value=>{document.getElementById('transfer-timing').dataset.timing=value;},intervals,calls:()=>codecCalls};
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
test('prewarmed host and receiver peers retain native calls while their real channels and selected pairs are observed',async()=>{
  const config={iceServers:[{urls:['stun:127.0.0.1:3478']}],iceTransportPolicy:'all',iceCandidatePoolSize:1};
  class Channel extends EventTarget{
    constructor(){super();this.readyState='open';this.bufferedAmount=0;this.originalSends=[];}
    send(value){this.originalSends.push(value);}
  }
  class Peer extends EventTarget{
    constructor(configuration){super();this.configuration=configuration;this.connectionState='connected';this.iceConnectionState='connected';this.signalingState='stable';this.iceGatheringState='complete';this.nativeChannels=[];this.nativeDescriptions=[];this.descriptionResult=Promise.resolve();this.statsReads=0;}
    createDataChannel(...arguments_){const channel=new Channel();this.nativeChannels.push({arguments_,channel});return channel;}
    setRemoteDescription(...arguments_){this.nativeDescriptions.push(arguments_);if(arguments_[0]?.failure)throw arguments_[0].failure;return this.descriptionResult;}
    getConfiguration(){return this.configuration;}
    async getStats(){this.statsReads++;return new Map([
      ['pair',{id:'pair',type:'candidate-pair',state:'succeeded',nominated:true,localCandidateId:'local',remoteCandidateId:'remote'}],
      ['local',{id:'local',type:'local-candidate',candidateType:'host',address:'PRIVATE_ADDRESS'}],
      ['remote',{id:'remote',type:'remote-candidate',candidateType:'srflx',address:'PRIVATE_REMOTE_ADDRESS'}],
    ]);}
  }
  // These are deliberately constructed before the test observer is installed,
  // matching Port's production ICE prewarm at native-surface initialization.
  const host=new Peer(config),receiver=new Peer(config),f=fixture(false,Peer);
  f.context.MouseFlashTransfer=require('../desktop/mouse/flash/transfer.js');
  const options={ordered:true,protocol:'PRIVATE_CHANNEL_PROTOCOL'},description={type:'offer',sdp:'PRIVATE_SDP'};
  const channel=host.createDataChannel('PRIVATE_CHANNEL_LABEL',options);
  assert.equal(channel,host.nativeChannels[0].channel);assert.equal(host.nativeChannels.length,1);
  assert.deepEqual(host.nativeChannels[0].arguments_,['PRIVATE_CHANNEL_LABEL',options]);
  assert.equal(receiver.setRemoteDescription(description),receiver.descriptionResult,'Original native promise is returned unchanged');
  assert.equal(receiver.nativeDescriptions.length,1);assert.equal(receiver.nativeDescriptions[0][0],description);
  const incoming=new Channel();receiver.dispatchEvent(Object.assign(new Event('datachannel'),{channel:incoming}));
  assert.equal(f.context.__home54.pcs.length,2);assert.equal(f.context.__home54.channels.length,2);
  assert.equal(f.snapshot().sent,0);assert.equal(f.snapshot().received,0,'Observation alone sends no payload');
  const sent=new Uint8Array(17),received=new Uint8Array(23);
  channel.send(sent);incoming.dispatchEvent(Object.assign(new Event('message'),{data:received}));
  assert.equal(channel.originalSends.length,1);assert.equal(channel.originalSends[0],sent);
  await f.intervals[0].fn();
  const observed=f.snapshot();assert.deepEqual(observed.direct,[{pairId:'pair',local:'host',remote:'srflx'},{pairId:'pair',local:'host',remote:'srflx'}]);
  assert.equal(observed.openChannels,2);assert.equal(observed.sent,17);assert.equal(observed.received,23);
  assert.equal(observed.stunOnly,true);assert.equal(observed.relayRejected,'RELAY_FORBIDDEN');
  assert.equal(host.statsReads,1);assert.equal(receiver.statsReads,1);
  assert.equal(JSON.stringify(observed).includes('PRIVATE_'),false,'No SDP, address, label or protocol is exported');
  const failure=Error('PRIVATE_NATIVE_ERROR');assert.throws(()=>receiver.setRemoteDescription({failure}),error=>error===failure);
  assert.equal(f.context.__home54.pcs.length,2,'Repeated native calls do not duplicate peer observation');
  const cold=new f.context.RTCPeerConnection(config);const coldChannel=cold.createDataChannel('PRIVATE_COLD_CHANNEL',options);
  assert.equal(f.context.__home54.pcs.length,3);assert.equal(f.context.__home54.channels.length,3);
  assert.equal(cold.nativeChannels[0].channel,coldChannel);assert.equal(cold.configuration,config);
  assert.equal(f.intervals.length,1);assert.equal(f.intervals[0].delay,100,'No additional polling or pacing change');
});
