'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const H=require('./mouse/flash/home-share.js');
const JPEG=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCcAIr3/9k=','base64');
// A real encoded 100x100 solid owned fixture, including its complete scan.
const JPEG100=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCABkAGQDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAT/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCRAVpQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH/9k=','base64');
const auth={peerDeviceId:'a'.repeat(32),transcriptHash:'b'.repeat(64),sessionHash:'c'.repeat(64)};
const frame=data=>({ready:true,width:2,height:2,images:[{x:0,y:0,width:2,height:2,data:(data||JPEG).toString('base64url')}]});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
const settled=async()=>{for(let i=0;i<18;i++)await new Promise(setImmediate);};
function largeJPEG(marker=77){
  const comments=Array.from({length:3},()=>{const data=Buffer.alloc(60004,marker);data[0]=255;data[1]=254;data.writeUInt16BE(60002,2);return data;});
  return Buffer.concat([JPEG.subarray(0,2),...comments,JPEG.subarray(2)]);
}
class Channel extends EventEmitter{
  constructor(){super();Object.assign(this,{ordered:true,maxRetransmits:null,maxPacketLifeTime:null,readyState:'open',bufferedAmount:0,sent:[],acks:[],binary:[],holdAcks:false,holdBinary:false,maxBuffered:0});}
  addEventListener(type,fn){this.on(type,fn);}removeEventListener(type,fn){this.off(type,fn);}
  deliver(data){queueMicrotask(()=>this.peer.emit('message',{data}));}
  send(value){
    assert.equal(this.readyState,'open');const data=typeof value==='string'?value:new Uint8Array(value).slice().buffer;this.sent.push(data);
    if(typeof data==='string'&&JSON.parse(data).type==='home-frame-ack'&&this.holdAcks){this.acks.push(data);return;}
    if(typeof data!=='string'&&this.holdBinary){this.binary.push(data);this.bufferedAmount+=data.byteLength;this.maxBuffered=Math.max(this.maxBuffered,this.bufferedAmount);return;}
    this.deliver(data);
  }
  flushBinary(){const queued=this.binary.splice(0);this.bufferedAmount=0;for(const data of queued)this.deliver(data);this.emit('bufferedamountlow');}
  flushAcks(){for(const data of this.acks.splice(0))this.deliver(data);}
}
async function pair(t,{performance=H.performanceCapabilities(),confirmedReceipts=false,leftNative,rightNative}={}){
  const channels=[new Channel(),new Channel()];channels[0].peer=channels[1];channels[1].peer=channels[0];
  const calls=[[],[]],events=[[],[]],natives=[leftNative,rightNative];
  const engines=channels.map((channel,index)=>new H.Share({channel,...auth,performance,confirmedReceipts,callNative:async(action,payload)=>{
    calls[index].push({action,payload});if(natives[index])return natives[index](action,payload);
    if(action==='home-share-start')return{grantId:'d'.repeat(32)};if(action==='home-share-frame')return frame();return{ok:true};
  },onEvent:event=>events[index].push(event)}));
  t.after(async()=>{await Promise.all(engines.map(engine=>engine.pause('Owned fixture finished',false)));});
  return{channels,engines,calls,events,accept:async()=>{await Promise.all(engines.map(engine=>engine.accept()));await settled();}};
}

test('new capability is exact, signed proof commits it, and absent negotiation preserves the legacy descriptor hash',async()=>{
  const home=H.descriptor('1'.repeat(32)),performance=H.performanceCapabilities();
  assert.equal(await H.proofManifestHash(home),await H.hashDescriptor(home));
  assert.deepEqual(H.validateDescriptor(home),{v:1,purpose:H.PURPOSE,nonce:'1'.repeat(32),maxBytes:131072,maxWidth:640,maxHeight:960,maxImages:12,fps:2});
  assert.notEqual(await H.proofManifestHash(home,performance),await H.hashDescriptor(home));
  assert.equal(await H.proofManifestHash(home,performance),await H.proofManifestHash(home,Object.fromEntries(Object.entries(performance).reverse())));
  for(const change of [{fps:11},{maxBytes:786433},{maxWidth:1921},{mode:'unreliable'},{input:true},{v:2}])assert.throws(()=>H.validatePerformance({...performance,...change}));
  assert.throws(()=>H.proofManifestHash(home,false));
  const data=largeJPEG(),wide={...frame(data),width:1920,height:1920,images:[{...frame(data).images[0],x:1918,y:1918}]};
  assert.throws(()=>H.nativeFrame(wide));const accepted=H.nativeFrame(wide,performance);assert.equal(accepted.data.length,data.length);assert.deepEqual(Buffer.from(H.renderFrame(accepted,performance).images[0].data),data);
  assert.throws(()=>H.nativeFrame({...wide,width:1921},performance));
  const overlapping={ready:true,width:100,height:100,images:new Array(3).fill({x:0,y:0,width:100,height:100,data:JPEG100.toString('base64url')})};
  H.nativeFrame({...overlapping,images:overlapping.images.slice(0,2)},performance);
  assert.throws(()=>H.nativeFrame(overlapping,performance),error=>error.code==='IMAGE_LIMIT','A highly compressed image list cannot request twelve full-canvas decodes');
});

test('native confirmed receipt happens only after both accepts and must finish before capture can start',async t=>{
  const receipt=deferred(),f=await pair(t,{confirmedReceipts:true,leftNative:async action=>action==='home-share-confirmed'?receipt.promise:action==='home-share-start'?{grantId:'d'.repeat(32)}:action==='home-share-frame'?frame():{ok:true}});
  await f.engines[0].accept();await settled();assert.equal(f.calls[0].some(call=>call.action==='home-share-confirmed'),false);
  await f.engines[1].accept();await settled();assert.equal(f.calls[0].filter(call=>call.action==='home-share-confirmed').length,1);assert.equal(f.engines[0].phase,'home-approval');
  await assert.rejects(f.engines[0].startSharing(),error=>error.code==='NOT_APPROVED');assert.equal(f.calls[0].some(call=>call.action==='home-share-frame'),false);
  receipt.resolve({ok:true});await settled();assert.equal(f.engines[0].phase,'home-ready');await f.engines[0].startSharing();await settled();
  for(const action of ['home-share-ready','home-share-confirmed','home-share-start'])assert.deepEqual(f.calls[0].find(call=>call.action===action).payload,{...auth,performance:H.performanceCapabilities()});
  assert.deepEqual(f.calls[0].find(call=>call.action==='home-share-frame').payload,{...auth,grantId:'d'.repeat(32),budgetBytes:786432});
});

test('a clipped grid plus overlapping pane is accepted in both directions while excessive decoded area rejects before allocation',async t=>{
  const f=await pair(t);await f.accept();f.engines[0].control('home-state',{active:true});await settled();
  const tile={x:0,y:0,width:100,height:100,data:JPEG100.toString('base64url')};
  const value={ready:true,width:200,height:100,images:[tile,{...tile,x:100},{...tile,x:50}]};
  const encoded=H.nativeFrame(value,H.performanceCapabilities());assert.equal(encoded.images.length,3);
  await f.engines[0].sendFrame(encoded,0);await settled();
  assert.deepEqual(f.events[1].find(event=>event.type==='remote-frame').frame.images.map(image=>[image.x,image.y,image.width,image.height]),[[0,0,100,100],[100,0,100,100],[50,0,100,100]]);
  const metadata=f.channels[0].sent.find(data=>typeof data==='string'&&JSON.parse(data).type==='home-frame'),forged=JSON.parse(metadata);forged.id++;forged.width=100;forged.images.forEach(image=>{image.x=0;});
  f.channels[0].send(JSON.stringify(forged));await settled();assert.equal(f.engines[1].stopped,true);assert.equal(f.events[1].filter(event=>event.type==='remote-frame').length,1);
});

test('a late native confirmation cannot reopen a stopped session and a failed receipt never becomes ready',async t=>{
  for(const stopFirst of [true,false]){
    const receipt=deferred(),f=await pair(t,{confirmedReceipts:true,leftNative:async action=>action==='home-share-confirmed'?receipt.promise:{ok:true}});
    await f.accept();if(stopFirst)await f.engines[0].pause('Stopped by owner',false);receipt.resolve(stopFirst?{ok:true}:{ok:false});await settled();
    assert.equal(f.engines[0].phase,'home-ended');assert.equal(f.events[0].some(event=>event.type==='ready'),false);assert.equal(f.calls[0].some(call=>call.action==='home-share-frame'),false);
  }
});

test('one acknowledged frame crosses bounded chunks; blocked bytes never queue stale captures and the next picture is fresh',async t=>{
  let captures=0;const pictures=[largeJPEG(61),largeJPEG(62)],f=await pair(t,{leftNative:async action=>action==='home-share-start'?{grantId:'d'.repeat(32)}:action==='home-share-frame'?frame(pictures[Math.min(captures++,1)]):{ok:true}});
  await f.accept();f.channels[0].holdBinary=true;f.channels[1].holdAcks=true;await f.engines[0].startSharing();await settled();
  assert.equal(captures,1);assert.ok(f.channels[0].binary.length>0);assert.ok(f.channels[0].maxBuffered<=65536+H.FRAME_BYTES);assert.equal(f.engines[0].stopped,false);
  for(let i=0;i<10&&!f.engines[0].inFlight?.complete;i++){f.channels[0].flushBinary();await settled();}
  f.channels[0].flushBinary();await settled();assert.equal(f.engines[0].inFlight.complete,true);assert.equal(f.channels[1].acks.length,1);
  for(let i=0;i<3;i++)await f.engines[0].tick(f.engines[0].generation);
  assert.equal(captures,1,'A pending receipt does not capture or accumulate pictures');
  const received=f.events[1].filter(event=>event.type==='remote-frame');assert.equal(received.length,1);assert.deepEqual(Buffer.from(received[0].frame.images[0].data),pictures[0]);
  assert.ok(f.channels[0].sent.filter(value=>typeof value!=='string').every(value=>value.byteLength<=H.FRAME_BYTES));
  f.channels[0].holdBinary=false;f.channels[1].flushAcks();await settled();await f.engines[0].tick(f.engines[0].generation);await settled();
  assert.equal(captures,2);assert.deepEqual(Buffer.from(f.events[1].filter(event=>event.type==='remote-frame')[1].frame.images[0].data),pictures[1]);
  assert.equal(f.events.flat().some(event=>event.type==='error'),false);
});

test('ordinary local backpressure skips capture and owner stop remains usable without QUEUE_LIMIT',async t=>{
  const f=await pair(t);await f.accept();f.channels[0].bufferedAmount=2*H.MAX_BYTES;
  await f.engines[0].startSharing();await settled();assert.equal(f.calls[0].some(call=>call.action==='home-share-frame'),false);assert.equal(f.engines[0].stopped,false);
  f.channels[0].bufferedAmount=0;await f.engines[0].tick(f.engines[0].generation);await settled();assert.ok(f.events[1].some(event=>event.type==='remote-frame'));
  f.channels[0].bufferedAmount=4*H.MAX_BYTES;await f.engines[0].stopSharing();await settled();assert.equal(f.engines[0].localSharing,false);assert.equal(f.engines[1].remoteSharing,false);assert.equal(f.events.flat().some(event=>event.type==='error'),false);
});

test('owner stop immediately releases a partial-frame drain without waiting for the network timeout',async t=>{
  const f=await pair(t,{leftNative:async action=>action==='home-share-start'?{grantId:'d'.repeat(32)}:action==='home-share-frame'?frame(largeJPEG()):{ok:true}});
  await f.accept();f.channels[0].holdBinary=true;await f.engines[0].startSharing();await settled();
  assert.equal(f.engines[0].captureBusy,true);assert.equal(f.engines[0].waits.size,1);assert.equal(f.engines[0].inFlight.complete,false);
  await f.engines[0].stopSharing();await settled();
  assert.equal(f.engines[0].waits.size,0);assert.equal(f.engines[0].captureBusy,false);assert.equal(f.engines[0].inFlight,null);assert.equal(f.engines[0].stopped,false);
  assert.equal(f.channels[0].listenerCount('bufferedamountlow'),0);assert.equal(f.events[0].some(event=>event.type==='error'),false);
});

test('late ACKs from two owner-cancelled complete frames are consumed once and replay still rejects',async t=>{
  const f=await pair(t);await f.accept();f.channels[1].holdAcks=true;
  for(let count=0;count<2;count++){await f.engines[0].startSharing();await settled();assert.equal(f.engines[0].inFlight.complete,true);await f.engines[0].stopSharing();await settled();}
  assert.equal(f.channels[1].acks.length,2);assert.equal(f.engines[0].retiredAcks.size,2);const replay=f.channels[1].acks[0];
  f.channels[1].flushAcks();await settled();assert.equal(f.engines[0].retiredAcks.size,0);assert.equal(f.engines[0].ackCount,0);assert.equal(f.engines[0].stopped,false);
  f.channels[1].holdAcks=false;f.channels[1].send(replay);await settled();assert.equal(f.engines[0].stopped,true);
});

test('bidirectional ten-frame bursts fit frame headers plus ACK control budget; unsolicited ACK still rejects',async t=>{
  const f=await pair(t);await f.accept();for(const engine of f.engines)engine.control('home-state',{active:true});await settled();
  const image=H.nativeFrame(frame(),H.performanceCapabilities());
  for(let i=0;i<10;i++){await Promise.all(f.engines.map(engine=>engine.sendFrame(image,engine.generation)));await settled();}
  assert.deepEqual(f.engines.map(engine=>engine.ackCount),[10,10]);assert.deepEqual(f.events.map(events=>events.filter(event=>event.type==='remote-frame').length),[10,10]);assert.ok(f.engines.every(engine=>!engine.stopped));
  f.channels[1].send(JSON.stringify({v:1,type:'home-frame-ack',session:auth.sessionHash,id:999}));await settled();assert.equal(f.engines[0].stopped,true);assert.ok(f.events[0].some(event=>event.type==='error'));
});

test('actual acknowledgement turnaround adapts cadence within negotiated bounds without accumulating frames',async t=>{
  const f=await pair(t);await f.accept();let clock=0;f.engines[0].now=()=>clock;f.channels[1].holdAcks=true;f.engines[0].control('home-state',{active:true});await settled();
  const image=H.nativeFrame(frame(),H.performanceCapabilities());await f.engines[0].sendFrame(image,0);await settled();clock=800;f.channels[1].flushAcks();await settled();const slow=f.engines[0].frameInterval;
  assert.ok(slow>100&&slow<=1000);clock=900;await f.engines[0].sendFrame(image,0);await settled();clock=950;f.channels[1].flushAcks();await settled();
  assert.ok(f.engines[0].frameInterval<slow&&f.engines[0].frameInterval>=100);assert.equal(f.engines[0].inFlight,null);
  assert.equal(f.events[0].filter(event=>event.type==='performance').length,2);assert.equal(f.events[0].some(event=>event.type==='error'),false);
});

test('measured delivery reduces the next native byte budget, then recovers gradually without changing negotiated caps',async t=>{
  let captures=0;const f=await pair(t,{leftNative:async action=>action==='home-share-start'?{grantId:'d'.repeat(32)}:action==='home-share-frame'?frame(++captures===1?largeJPEG():JPEG):{ok:true}});
  await f.accept();let clock=0;f.engines[0].now=()=>clock;f.channels[1].holdAcks=true;await f.engines[0].startSharing();await settled();
  assert.equal(f.calls[0].find(call=>call.action==='home-share-frame').payload.budgetBytes,786432);
  clock=2000;f.channels[1].flushAcks();await settled();const reduced=f.engines[0].captureBudget;
  assert.equal(reduced,Math.max(32768,Math.floor(largeJPEG().length*400/2000)));
  await f.engines[0].tick(f.engines[0].generation);await settled();assert.equal(f.calls[0].filter(call=>call.action==='home-share-frame')[1].payload.budgetBytes,reduced);
  clock=2050;f.channels[1].flushAcks();await settled();assert.ok(f.engines[0].captureBudget>reduced&&f.engines[0].captureBudget<=reduced+16384);
  assert.deepEqual(f.engines[0].performance,H.performanceCapabilities());assert.ok(f.events[0].filter(event=>event.type==='performance').every(event=>event.budgetBytes>=32768&&event.budgetBytes<=786432));
});

test('stopping and restarting during a native capture drops its stale image and schedules the new grant',async t=>{
  const pending=deferred();let captures=0;const stale=largeJPEG(63),fresh=largeJPEG(64);
  const f=await pair(t,{leftNative:async action=>action==='home-share-start'?{grantId:'d'.repeat(32)}:action==='home-share-frame'?(++captures===1?pending.promise:frame(fresh)):{ok:true}});
  await f.accept();await f.engines[0].startSharing();await settled();await f.engines[0].stopSharing();await f.engines[0].startSharing();pending.resolve(frame(stale));await settled();
  const deadline=Date.now()+1000;while(captures<2&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));await settled();
  assert.ok(captures>=2);const first=f.events[1].find(event=>event.type==='remote-frame');assert.ok(first);assert.deepEqual(Buffer.from(first.frame.images[0].data),fresh);
});

test('without optional negotiation both directions retain old limits, control messages and native auth shape',async t=>{
  const f=await pair(t,{performance:null});await f.accept();await Promise.all(f.engines.map(engine=>engine.startSharing()));await settled();
  assert.ok(f.engines.every(engine=>engine.frameInterval===500));assert.ok(f.channels.every(channel=>!channel.sent.some(value=>typeof value==='string'&&JSON.parse(value).type==='home-frame-ack')));
  assert.ok(f.calls.every(calls=>!calls.some(call=>Object.hasOwn(call.payload,'performance')||Object.hasOwn(call.payload,'budgetBytes')||call.action==='home-share-confirmed')));
  assert.ok(f.events.every(events=>events.some(event=>event.type==='remote-frame')));
});
