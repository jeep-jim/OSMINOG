'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const net = require('node:net'), C = require('node:crypto');
const {PortCompanion, rtcMessage, eventMessage} = require('./mouse-port-companion.cjs');
const protocol = 'mouse-port-companion-v1';
function wait(client, predicate) {
  if (predicate(client.state())) return Promise.resolve(client.state());
  return new Promise((resolve, reject) => {
    const listener = value => { if (predicate(value)) { clearTimeout(timer); client.removeListener('change', listener); resolve(value); } };
    const timer = setTimeout(() => { client.removeListener('change', listener); reject(Error('Companion fixture deadline')); }, 2500);
    client.on('change', listener);
  });
}
async function fixture(t, {lan = false} = {}) {
  const cleanup = [], raw = [], messages = [], sockets = [];
  const phone = {keys: null, incoming: 0, outgoing: 0, socket: null, sas: null};
  const iv = (tag, seq) => { const b = Buffer.alloc(12); b.write(tag); b.writeBigUInt64BE(BigInt(seq), 4); return b; };
  phone.send = value => {
    const seq = ++phone.outgoing, cipher = C.createCipheriv('aes-256-gcm', phone.keys.subarray(32), iv('MPC2', seq));
    cipher.setAAD(Buffer.from(protocol + ':s2c:' + seq)); const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final(), cipher.getAuthTag()]);
    phone.last = JSON.stringify({v: 1, seq, data: encrypted.toString('base64url')}) + '\n'; phone.socket.write(phone.last);
  };
  const server = net.createServer(socket => {
    sockets.push(socket); phone.socket = socket; socket.on('error', () => {}); let buffer = '';
    socket.on('data', data => {
      raw.push(data.toString()); buffer += data.toString();
      for (;;) {
        const end = buffer.indexOf('\n'); if (end < 0) break;
        const packet = JSON.parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1);
        if (packet.type === 'hello') {
          const key = C.createECDH('prime256v1'); key.generateKeys(); const remote = C.randomBytes(32), local = Buffer.from(packet.nonce, 'base64url');
          const secret = key.computeSecret(Buffer.from(packet.publicKey, 'base64url'));
          const salt = C.createHash('sha256').update(Buffer.concat([Buffer.from(protocol + '\0'), local, remote])).digest();
          phone.keys = Buffer.from(C.hkdfSync('sha256', secret, salt, protocol + ':keys', 64)); secret.fill(0);
          phone.sas = String(C.createHmac('sha256', phone.keys).update(protocol + ':sas').digest().readUInt32BE() % 1000000).padStart(6, '0');
          const line = Buffer.from(JSON.stringify({v: 1, type: 'hello', nonce: remote.toString('base64url'), publicKey: key.getPublicKey().toString('base64url'), label: 'Port'}) + '\n');
          socket.write(line.subarray(0, 13)); socket.write(line.subarray(13));
        } else {
          assert.equal(packet.seq, ++phone.incoming);
          const data = Buffer.from(packet.data, 'base64url'), decipher = C.createDecipheriv('aes-256-gcm', phone.keys.subarray(0, 32), iv('MPC1', packet.seq));
          decipher.setAAD(Buffer.from(protocol + ':c2s:' + packet.seq)); decipher.setAuthTag(data.subarray(-16));
          messages.push(JSON.parse(Buffer.concat([decipher.update(data.subarray(0, -16)), decipher.final()]).toString()));
        }
      }
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  const client = new PortCompanion(); const bridge = {launch: async () => {}, forward: async () => port, removeForward: async value => cleanup.push(value)};
  t.after(async () => { client.dispose(); for (const socket of sockets) socket.destroy(); await new Promise(resolve => server.close(resolve)); });
  async function verified() {
    if (lan) {
      const socket = await new Promise((resolve,reject) => { const s = net.connect({host:'127.0.0.1',port},()=>{s.pause();resolve(s);});s.once('error',reject); });
      client.accept(socket);
    } else await client.start(bridge);
    await wait(client, value => value.status === 'verify'); assert.equal(client.state().sas, phone.sas); return client.state();
  }
  async function ready() {
    await verified(); phone.send({type: 'approve'}); client.approve(phone.sas);
    phone.send({type: 'ready', version: 1, capabilities: {notifications: true, calls: true, dataChannel: true}, consents: {notifications: false, calls: false}});
    return wait(client, value => value.status === 'ready');
  }
  return {client, phone, raw, messages, cleanup, port, verified, ready};
}
test('independent ECDH/GCM peer agrees on SAS, both approvals gate capability and wire hides private payload', async t => {
  const f = await fixture(t); const ready = await f.ready();
  assert.equal(ready.sas, null); assert.equal(ready.consents.notifications, false); assert.match(ready.peerDeviceId, /^[a-f0-9]{32}$/);
  f.client.consent({notifications: true, calls: false});
  f.phone.send({type: 'capabilities', version: 1, capabilities: {notifications: true, calls: true, dataChannel: true}, consents: {notifications: true, calls: false}});
  await wait(f.client, value => value.consents.notifications);
  const event = {type: 'notification', event: 'posted', key: 'a'.repeat(64), package: 'fixture.app', app: 'Fixture', title: 'Private title', text: 'Private text', category: 'msg', ongoing: false, at: 123};
  const received = new Promise(resolve => f.client.once('event', resolve)); f.phone.send(event); assert.deepEqual(await received, event);
  assert.equal(f.raw.join('').includes('Private text'), false); assert.equal(f.phone.last.includes('Private text'), false);
  const material = f.client.active.keys; f.client.stop(); assert.ok(material.every(value => value === 0)); assert.deepEqual(f.cleanup, [f.port]);
});
test('ready before both visible approvals fails closed and clears credentials', async t => {
  const f = await fixture(t); await f.verified();
  f.phone.send({type: 'ready', version: 1, capabilities: {notifications: false, calls: false, dataChannel: true}, consents: {notifications: false, calls: false}});
  const error = await wait(f.client, value => value.status === 'error'); assert.equal(error.sas, null); assert.equal(error.capabilities.dataChannel, false);
});
test('replayed ciphertext closes the channel; late/unrequested grants cannot enable events', async t => {
  const f = await fixture(t); await f.ready(); f.phone.socket.write(f.phone.last);
  await wait(f.client, value => value.status === 'error');
  const g = await fixture(t); await g.ready();
  const events = []; g.client.on('event', value => events.push(value));
  g.phone.send({type: 'capabilities', version: 1, capabilities: {notifications: true, calls: false, dataChannel: true}, consents: {notifications: true, calls: false}});
  g.phone.send({type: 'notification', event: 'removed', key: 'b'.repeat(64), at: 1});
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(g.client.state().status, 'ready'); assert.equal(g.client.state().consents.notifications, false); assert.deepEqual(events, []);
});
test('stopping during a late ADB forward removes only the returned owned port', async () => {
  let resolve; const removed = [], client = new PortCompanion();
  const start = client.start({launch: async () => {}, forward: () => new Promise(done => { resolve = done; }), removeForward: async port => removed.push(port)});
  const rejected = assert.rejects(start, /отменено/); await new Promise(done => setImmediate(done)); client.stop('private'); resolve(45678); await rejected;
  assert.deepEqual(removed, [45678]); assert.equal(client.state().status, 'stopped'); client.dispose();
});
test('event and SDP schemas reject excess fields, impossible grants and path-bearing messages', () => {
  assert.throws(() => rtcMessage({type: 'rtc', kind: 'candidate', session: 'a'.repeat(32), candidate: {candidate: 'x', path: '/private'}}));
  assert.throws(() => rtcMessage({type: 'rtc', kind: 'answer', session: 'a'.repeat(32), sdp: 'x'.repeat(65537)}));
  assert.throws(() => eventMessage({type: 'call', state: 'ringing', subscription: 'default', at: 1, number: '+1000'}));
  assert.throws(() => eventMessage({type: 'notification', event: 'removed', key: '../x', at: 1}));
});

const control = (extra={}) => ({type:'control-state',available:true,consent:true,enabled:true,locked:false,screenReady:true,needsScreenPermission:false,keepAwake:false,...extra});
async function inputPacket(f) {
  const end = Date.now()+1500;
  while(Date.now()<end) { const packet=f.messages.find(v=>v.type==='input');if(packet)return packet;await new Promise(resolve=>setTimeout(resolve,5)); }
  throw Error('Owned peer did not receive input');
}
test('LAN input requires a phone grant and resolves only the correlated encrypted phone result',async t=>{
  const f=await fixture(t,{lan:true});await f.ready();
  assert.throws(()=>f.client.input({kind:'text',text:'Привет 🐭'}));
  f.phone.send(control());await wait(f.client,v=>v.control?.enabled);
  let resolved=false;const pending=f.client.input({kind:'text',text:'Привет 🐭'}).then(v=>{resolved=true;return v;});
  const packet=await inputPacket(f);assert.equal(packet.text,'Привет 🐭');assert.equal(resolved,false);
  f.phone.send({type:'input-result',id:'f'.repeat(32),ok:true,reason:'ok'});
  await new Promise(resolve=>setTimeout(resolve,10));assert.equal(resolved,false);
  f.phone.send({type:'input-result',id:packet.id,ok:true,reason:'ok'});assert.equal((await pending).ok,true);
  assert.equal(f.raw.join('').includes('Привет'),false);
});
test('phone lock cancels pending input, preserves the pair, and permits a fresh resume request',async t=>{
  const f=await fixture(t,{lan:true});await f.ready();f.phone.send(control());await wait(f.client,v=>v.control?.enabled);
  const pending=f.client.input({kind:'key',key:'home'});const rejected=assert.rejects(pending,/приостановлено/);const packet=await inputPacket(f);
  f.phone.send(control({enabled:false,locked:true,screenReady:false}));await rejected;
  assert.equal(f.client.state().status,'ready');assert.throws(()=>f.client.input({kind:'key',key:'home'}));
  f.phone.send({type:'input-result',id:packet.id,ok:false,reason:'cancelled'});
  f.phone.send({type:'screen-state',state:'permission-required',needsPermission:true});await wait(f.client,v=>v.screen?.needsPermission);
  assert.deepEqual(f.client.screenResume(),{requested:true});assert.equal(f.client.state().status,'ready');
});
test('a phone denial is returned as denial, never fabricated as a successful action',async t=>{
  const f=await fixture(t,{lan:true});await f.ready();f.phone.send(control());await wait(f.client,v=>v.control?.enabled);
  const pending=f.client.input({kind:'text',text:'owned input'}),packet=await inputPacket(f);
  f.phone.send({type:'input-result',id:packet.id,ok:false,reason:'secure-field'});
  assert.deepEqual(await pending,{type:'input-result',id:packet.id,ok:false,reason:'secure-field'});
});
