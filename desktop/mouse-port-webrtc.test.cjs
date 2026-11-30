'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const {once} = require('node:events');
const Wire = require('./mouse/port-rtc-wire.js');
const {ScrcpyWebRTC} = require('./mouse-port-webrtc.cjs');
const packet = (data = new Uint8Array([0,0,0,1,0x65])) => ({id:'pane-1',captureId:'capture-1',sequence:1,type:'frame',pts:1000,keyFrame:true,data});

test('WebRTC envelopes retain exact compressed H264 across SCTP-sized chunks', () => {
  const data = new Uint8Array(150000).map((_, i) => i % 251), original = packet(data), assembler = new Wire.Assembler();
  const chunks = [...Wire.encode(original, 1).chunks()]; assert.ok(chunks.length > 2);
  let result; for (const chunk of chunks) result = assembler.push(chunk);
  assert.deepEqual(result, original);
  const session = {id:'pane-1',captureId:'capture-1',sequence:2,type:'session',width:640,height:360};
  assert.deepEqual(assembler.push([...Wire.encode(session, 2).chunks()][0]), session);
});

test('video envelopes reject skipped fragments, stale identity, oversize and post-close data', () => {
  const chunks = [...Wire.encode(packet(new Uint8Array(50000)), 1).chunks()];
  assert.throws(() => new Wire.Assembler().push(chunks[1]), /missing/);
  const a = new Wire.Assembler(); a.push(chunks[0]); assert.throws(() => a.push(chunks[0]), /order/);
  const huge = chunks[0].slice(); new DataView(huge.buffer).setUint32(8, 0xffffffff);
  assert.throws(() => new Wire.Assembler().push(huge), /envelope/);
  const stale = chunks[0].slice(); new DataView(stale.buffer).setUint32(4, 2);
  assert.throws(() => new Wire.Assembler().push(stale), /envelope/);
  const closed = new Wire.Assembler(); closed.close(); assert.throws(() => closed.push(chunks[0]), /chunk/);
});

test('real ICE/DTLS/SCTP peers deliver H264 bytes and guarded control without STUN or media re-encode', {timeout:20000}, async t => {
  const {RTCPeerConnection} = require('werift');
  let allowed = true; const commands = [], faults = [];
  const bridge = new ScrcpyWebRTC({id:'pane-1',captureId:'capture-1', isAllowed:()=>allowed,
    command:async (action,args)=>{commands.push({action,args});return {queued:true};}});
  bridge.on('fault', error => faults.push(error));
  const peer = new RTCPeerConnection({iceServers:[],iceUseDefaultStunServer:false,iceUseIpv6:false,iceUseTcp:false,iceInterfaceAddresses:{udp4:'127.0.0.1'}});
  t.after(async()=>{await bridge.close();await peer.close();});
  const received = [], replies = [], assembler = new Wire.Assembler(); let channel;
  peer.ondatachannel = event => {
    channel=event.channel;
    channel.onmessage=event=>{
      if(typeof event.data==='string')replies.push(JSON.parse(event.data));
      else {const value=assembler.push(new Uint8Array(event.data));if(value)received.push(value);}
    };
  };
  const offer=await bridge.offer();
  assert.match(offer.sdp,/a=ice-lite/); assert.match(offer.sdp,/127\.0\.0\.1/);
  assert.ok(offer.sdp.indexOf('\r\na=ice-lite\r\n') < offer.sdp.indexOf('\r\nm='),
    'Chromium requires the ICE-lite attribute at session level (RFC 8839 section 5.3)');
  assert.equal(offer.sdp.split(/\r?\n/).filter(line=>line==='a=ice-lite').length,1);
  const candidateLines=offer.sdp.split(/\r?\n/).filter(line=>line.startsWith('a=candidate:'));
  assert.ok(candidateLines.length>0);
  for(const candidate of candidateLines)assert.match(candidate,/^a=candidate:\S+ 1 udp \d+ 127\.0\.0\.1 \d+ typ host\b/);
  assert.equal(offer.sdp.includes(' typ srflx'),false);assert.equal(offer.sdp.includes(' typ relay'),false);
  await peer.setRemoteDescription(offer);await peer.setLocalDescription(await peer.createAnswer());
  await bridge.answer({type:'answer',sdp:peer.localDescription.sdp});await bridge.waitReady();
  const until=async fn=>{const end=Date.now()+5000;while(!fn()){assert.ok(Date.now()<end,'RTC delivery deadline');await new Promise(r=>setTimeout(r,10));}};
  await until(()=>channel?.readyState==='open');
  const original=packet(new Uint8Array(100000).fill(103));bridge.sendVideo(original);await until(()=>received.length===1);assert.deepEqual(received[0],original);
  const args={id:'pane-1',captureId:'capture-1',sequence:1,text:'Привет 👋'};
  channel.send(JSON.stringify({type:'command',requestId:1,action:'android-type',args}));await until(()=>replies.length===1);
  assert.deepEqual(commands,[{action:'android-type',args}]);assert.deepEqual(replies[0],{type:'result',requestId:1,result:{queued:true}});
  assert.deepEqual(faults,[]);
  channel.send(JSON.stringify({type:'command',requestId:2,action:'android-input',args:{...args,captureId:'old'}}));
  await until(()=>bridge.closed);assert.equal(commands.length,1);assert.equal(faults.length,1);
  allowed=false;assert.throws(()=>bridge.sendVideo(original),/закрыт/);
});
