'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../desktop/home-android/app/src/androidTest/assets/home54-flash-observe.js'),'utf8');
const keys=['sourcePreparationMs','connectionMs','iceGatherMs','authenticationMs','payloadMs','finalizationMs','nativeReadMs','nativeReadCalls','nativeWriteMs','nativeWriteCalls','nativeFinalizeMs','nativeFinalizeCalls','transferredBytes'];
function fixture(native=false,Peer=class extends EventTarget{}){
  const elements=new Map(),intervals=[];let codecCalls=0,now=100;
  class Bytes extends Uint8Array{}
  Object.defineProperty(Bytes.prototype,'toBase64',{value:native?()=>{codecCalls++;throw Error('Passive snapshot must not encode');}:undefined});
  Object.defineProperty(Bytes,'fromBase64',{value:native?()=>{codecCalls++;throw Error('Passive snapshot must not decode');}:undefined});
  const document={documentElement:{dataset:{}},getElementById(id){if(!elements.has(id))elements.set(id,{dataset:{},hidden:id.includes('canvas'),disabled:false,value:'',textContent:'',classList:{contains:()=>false},closest:()=>null,getClientRects:()=>[{}],addEventListener(){}});return elements.get(id);}};
  const context=vm.createContext({RTCPeerConnection:Peer,performance:{now:()=>now},document,getComputedStyle:()=>({visibility:'visible'}),TextEncoder,Uint8Array:Bytes,
    setInterval(fn,delay){intervals.push({fn,delay});},MouseFlashTransfer:{directCandidatePair(){throw Object.assign(Error(),{code:'RELAY_FORBIDDEN'});}}});
  vm.runInContext(source,context);return{context,snapshot:()=>JSON.parse(JSON.stringify(context.__home54.snapshot())),set:value=>{document.getElementById('transfer-timing').dataset.timing=value;},setNow:value=>{now=value;},intervals,calls:()=>codecCalls};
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

function transportFixture(){
  const pair={id:'pair',type:'candidate-pair',state:'succeeded',nominated:true,localCandidateId:'local',remoteCandidateId:'remote',
    bytesSent:1024,bytesReceived:512,requestsSent:4,requestsReceived:3,responsesSent:3,responsesReceived:4,consentRequestsSent:2,
    address:'PRIVATE_PAIR_ADDRESS',usernameFragment:'PRIVATE_UFRAG'};
  const transport={id:'PRIVATE_TRANSPORT_ID',type:'transport',selectedCandidatePairId:'pair',dtlsState:'connected',iceState:'connected',bytesSent:2048,bytesReceived:1024,
    localCertificateId:'PRIVATE_CERTIFICATE',tlsVersion:'PRIVATE_TLS'};
  let report=new Map([['transport',transport],['pair',pair],
    ['local',{id:'local',type:'local-candidate',candidateType:'host',address:'PRIVATE_LOCAL_ADDRESS',port:45678}],
    ['remote',{id:'remote',type:'remote-candidate',candidateType:'srflx',address:'PRIVATE_REMOTE_ADDRESS',port:45679}]]),failure=null;
  class Peer extends EventTarget{
    constructor(){super();this.connectionState='connected';this.iceConnectionState='connected';this.signalingState='stable';this.iceGatheringState='complete';this.statsReads=0;
      this.sctp={state:'connected',transport:{state:'connected',iceTransport:{state:'connected',getLocalCandidates(){throw Error('Must not inspect candidates');}},getRemoteCertificates(){throw Error('Must not inspect certificates');}}};}
    getConfiguration(){return{iceServers:[]};}
    async getStats(){this.statsReads++;if(failure)throw failure;return report;}
  }
  const f=fixture(false,Peer);f.context.MouseFlashTransfer=require('../desktop/mouse/flash/transfer.js');
  const pc=new f.context.RTCPeerConnection();
  return{...f,pc,pair,transport,setReport:value=>{report=value;},failStats:value=>{failure=value;},event:()=>pc.dispatchEvent(new Event('connectionstatechange'))};
}
test('RTC event diagnostics reuse the sole existing stats poll and label cached age without exporting transport identifiers',async()=>{
  const f=transportFixture();f.event();assert.equal(f.pc.statsReads,0);assert.equal(f.snapshot().rtcTimeline.at(-1).stats,null);
  f.setNow(200);await f.intervals[0].fn();assert.equal(f.pc.statsReads,1);
  f.setNow(450);f.event();const event=f.snapshot().rtcTimeline.at(-1);
  assert.deepEqual(event.transportState,{sctp:'connected',dtls:'connected',ice:'connected'});
  assert.deepEqual(event.stats,{sampleMs:100,ageMs:250,selection:'transport',
    pair:{state:'succeeded',nominated:true,bytesSent:1024,bytesReceived:512,requestsSent:4,requestsReceived:3,responsesSent:3,responsesReceived:4,consentRequestsSent:2},
    transport:{dtlsState:'connected',iceState:'connected',bytesSent:2048,bytesReceived:1024}});
  assert.equal(JSON.stringify(f.snapshot()).includes('PRIVATE_'),false);
  assert.equal(f.pc.statsReads,1,'Events and snapshots add no getStats calls');assert.equal(f.intervals.length,1);assert.equal(f.intervals[0].delay,100);
  const external=f.context.__home54.snapshot();external.rtcTimeline.at(-1).stats.pair.bytesSent=9999;external.rtcTimeline.at(-1).transportState.dtls='failed';
  assert.equal(f.snapshot().rtcTimeline.at(-1).stats.pair.bytesSent,1024);assert.equal(f.snapshot().rtcTimeline.at(-1).transportState.dtls,'connected');
  f.pair.bytesSent=2048;f.setNow(500);await f.intervals[0].fn();f.event();
  assert.equal(f.snapshot().rtcTimeline.at(-1).stats.pair.bytesSent,2048);assert.equal(f.snapshot().rtcTimeline.at(-2).stats.pair.bytesSent,1024,'Later reads do not rewrite earlier events');
});
test('RTC diagnostics retain events and cached age through missing fields, unsafe values and throwing getters or getStats',async()=>{
  const f=transportFixture();
  Object.assign(f.pair,{bytesSent:-1,bytesReceived:1.5,requestsSent:Number.MAX_SAFE_INTEGER+1,requestsReceived:'PRIVATE_COUNT',responsesSent:Infinity,responsesReceived:NaN,consentRequestsSent:null});
  f.transport.bytesSent=undefined;f.transport.bytesReceived=Number.MAX_SAFE_INTEGER;
  Object.defineProperty(f.transport,'dtlsState',{get(){throw Error('PRIVATE_GETTER');}});
  f.transport.iceState='PRIVATE_STATE';f.pc.sctp.state='PRIVATE_STATE';
  Object.defineProperty(f.pc.sctp.transport,'state',{get(){throw Error('PRIVATE_TRANSPORT_ERROR');}});
  f.pc.sctp.transport.iceTransport.state='disconnected';
  f.setNow(200);await f.intervals[0].fn();f.event();let event=f.snapshot().rtcTimeline.at(-1);
  assert.deepEqual(event.transportState,{sctp:null,dtls:null,ice:'disconnected'});
  assert.deepEqual(Object.values(event.stats.pair).slice(2),Array(7).fill(null));
  assert.deepEqual(event.stats.transport,{dtlsState:null,iceState:null,bytesSent:null,bytesReceived:Number.MAX_SAFE_INTEGER});
  f.failStats(Error('PRIVATE_STATS_ERROR'));f.setNow(600);await f.intervals[0].fn();f.event();event=f.snapshot().rtcTimeline.at(-1);
  assert.equal(event.stats.sampleMs,100);assert.equal(event.stats.ageMs,400,'Failed reads never relabel stale counters as fresh');
  f.failStats(null);f.setReport({values(){throw Error('PRIVATE_ITERATOR');}});f.context.MouseFlashTransfer={directCandidatePair(){return null;}};
  f.setNow(700);await f.intervals[0].fn();f.event();assert.equal(f.snapshot().rtcTimeline.at(-1).stats.ageMs,500);
  Object.defineProperty(f.pc,'sctp',{get(){throw Error('PRIVATE_SCTP');}});f.event();
  assert.deepEqual(f.snapshot().rtcTimeline.at(-1).transportState,{sctp:null,dtls:null,ice:null});
  assert.equal(f.pc.statsReads,3);assert.equal(f.intervals.length,1);assert.equal(JSON.stringify(f.snapshot()).includes('PRIVATE_'),false);
});
test('RTC diagnostics scan at most 64 stats rows and retain only 128 existing events with a dropped counter',async()=>{
  const f=transportFixture();let reads=0;
  const report={get:key=>key==='pair'?f.pair:null,values(){return{next(){reads++;if(reads>64)throw Error('Read beyond diagnostic scan cap');return{done:false,value:{type:'ignored',privateData:'PRIVATE_ROW'}};}};}};
  f.setReport(report);f.context.MouseFlashTransfer={directCandidatePair(value){if(value===report)return{pairId:'pair',local:'host',remote:'srflx'};throw Object.assign(Error(),{code:'RELAY_FORBIDDEN'});}};
  await f.intervals[0].fn();assert.equal(reads,64);f.event();
  assert.equal(f.snapshot().rtcTimeline.at(-1).stats.selection,'nominated');assert.equal(f.snapshot().rtcTimeline.at(-1).stats.transport,null);
  const before=f.snapshot().rtcTimeline.length;
  for(let i=0;i<140;i++){f.setNow(200+i);f.event();}
  const value=f.snapshot();assert.equal(value.rtcTimeline.length,128);assert.equal(value.rtcTimelineDropped,before+140-128);
  assert.equal(f.pc.statsReads,1);assert.equal(f.intervals.length,1);assert.equal(JSON.stringify(value).includes('PRIVATE_'),false);
  assert.ok(JSON.stringify(value.rtcTimeline).length<128*1200,'Allowlisted event payload stays bounded');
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
