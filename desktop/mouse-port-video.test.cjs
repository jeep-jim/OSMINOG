'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const {createMousePortAndroidSessions, configuration, nalUnits} = require('./mouse/port-android.js');
const config = Uint8Array.from(Buffer.from('000000016742001e0000000168ce06e2', 'hex'));
const picture = Uint8Array.from(Buffer.from('0000000165b8', 'hex'));
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture(extra = {}) {
  const calls = [], decoders = [], paints = [], frames = new Map(); let id = 0;
  class Decoder extends EventTarget {
    static async isConfigSupported() { return {supported: true}; }
    constructor(init) { super(); this.init = init; this.state = 'unconfigured'; this.decodeQueueSize = 0; this.chunks = []; decoders.push(this); }
    configure(options) { this.options = options; this.state = 'configured'; }
    decode(chunk) { this.chunks.push(chunk); }
    close() { this.state = 'closed'; }
    output(width = 360, height = 640) { const frame = {displayWidth: width, displayHeight: height, closed: 0, close() { this.closed++; }}; this.init.output(frame); return frame; }
  }
  const sessions = createMousePortAndroidSessions({
    VideoDecoder: Decoder, EncodedVideoChunk: class { constructor(value) { Object.assign(this, value); } },
    createCanvas: () => ({width: 0, height: 0, removed: false, getContext() { return {drawImage(...args) { paints.push(args); }}; }, remove() { this.removed = true; }}),
    notify: async (action, args) => { calls.push({action, args}); if (extra.notify) return extra.notify(action, args); },
    requestFrame: callback => { frames.set(++id, callback); return id; }, cancelFrame: key => frames.delete(key), ...extra,
  });
  return {sessions, calls, decoders, paints, paint(at = 1) { for (const [key, callback] of [...frames]) { frames.delete(key); callback(at); } }};
}
const info = {id: 'port-1', captureId: 'capture-1', adapter: 'android-direct'};
async function packets(f, target = info) {
  f.sessions.receive({...target, sequence: 1, type: 'session', width: 360, height: 640});
  f.sessions.receive({...target, sequence: 2, type: 'config', data: config});
  f.sessions.receive({...target, sequence: 3, type: 'frame', data: picture, keyFrame: true, pts: 42});
  await tick(); await tick();
}
test('actual decoder output is painted before live acknowledgement; Annex B key contains parameter sets', async () => {
  const f = fixture(), record = await f.sessions.start(info); await packets(f);
  assert.equal(record.status, 'connecting'); assert.equal(f.calls.filter(v => v.action === 'capture-started').length, 0);
  assert.equal(f.decoders[0].options.codec, 'avc1.42001e'); assert.equal(f.decoders[0].options.description, undefined);
  assert.deepEqual([...nalUnits(f.decoders[0].chunks[0].data)].map(v => v[0] & 31), [7, 8, 5]);
  const frame = f.decoders[0].output(); assert.equal(record.status, 'connecting');
  f.paint(); await tick(); assert.equal(frame.closed, 1); assert.equal(f.paints.length, 1); assert.equal(record.status, 'live');
  assert.deepEqual(f.calls.filter(v => v.action === 'android-frame-ack').map(v => v.args.sequence), [1, 2, 3]);
  await f.sessions.destroy(); assert.equal(record.video.width, 1); assert.equal(f.decoders[0].state, 'closed');
});
test('stale decoder output and failed start acknowledgement cannot terminate replacement', async () => {
  let reject;
  const f = fixture({notify: async action => { if (action === 'capture-started') await new Promise((_, r) => { reject = r; }); }});
  await f.sessions.start(info); await packets(f); const old = f.decoders[0]; old.output(); f.paint(); await tick();
  const next = await f.sessions.start({...info, captureId: 'capture-2'}); const late = old.output(); assert.equal(late.closed, 1);
  reject(Error('Old grant revoked')); await tick(); assert.equal(f.sessions.get(info.id), next); assert.equal(next.status, 'connecting');
  await f.sessions.destroy();
});
test('privacy and missing sequence clear pixels and pending decoder work; hidden placement does not exist in transport', async () => {
  const f = fixture(), record = await f.sessions.start(info); await packets(f); const frame = f.decoders[0].output();
  f.sessions.reconcile({available: true, private: true, sessions: []}); await tick();
  assert.equal(frame.closed, 1); assert.equal(record.video.width, 1); assert.equal(f.sessions.records.size, 0); f.paint(); assert.equal(f.paints.length, 0);
  await f.sessions.start({...info, captureId: 'capture-2'});
  f.sessions.receive({...info, captureId: 'capture-2', type: 'session', sequence: 2, width: 360, height: 640});
  await tick(); assert.equal(f.sessions.records.size, 0); await f.sessions.destroy();
});
test('rotation closes old codec and the next generation needs its own config and key frame', async () => {
  const f = fixture(); await f.sessions.start(info); await packets(f); const old = f.decoders[0];
  f.sessions.receive({...info, sequence: 4, type: 'session', width: 640, height: 360});
  f.sessions.receive({...info, sequence: 5, type: 'config', data: config});
  f.sessions.receive({...info, sequence: 6, type: 'frame', data: picture, keyFrame: false, pts: 100});
  f.sessions.receive({...info, sequence: 7, type: 'frame', data: picture, keyFrame: true, pts: 101}); await tick(); await tick();
  assert.equal(old.state, 'closed'); assert.equal(f.decoders[1].chunks.length, 1); assert.equal(f.decoders[1].chunks[0].timestamp, 101);
  await f.sessions.destroy();
});
test('H.264 parser rejects malformed configurations instead of guessing a codec', () => {
  assert.throws(() => nalUnits(Uint8Array.from([1, 2, 3]))); assert.throws(() => configuration(Uint8Array.from([7]), Uint8Array.from([8])));
});
test('LAN phone pause blanks pixels without ending the paired session; resume uses fresh generation', async () => {
  const f=fixture(), lan={...info,adapter:'android-lan',status:'connecting',screenState:'streaming'};
  const original=await f.sessions.start(lan);await packets(f,lan);const old=f.decoders[0];old.output();f.paint();await tick();
  assert.equal(original.status,'live');
  f.sessions.reconcile({available:true,sessions:[{...lan,status:'paused',screenState:'locked',phoneControl:{locked:true}}]});await tick();
  assert.equal(f.sessions.records.size,0);assert.equal(original.video.width,1);assert.equal(original.video.height,1);assert.equal(old.state,'closed');
  assert.equal(f.calls.some(call=>call.action==='capture-ended'),false);
  const fresh={...lan,captureId:'resume-2'}, resumed=await f.sessions.start(fresh);await packets(f,fresh);
  const late=old.output();assert.equal(late.closed,1);assert.equal(resumed.status,'connecting');
  f.decoders[1].output();f.paint();await tick();assert.equal(resumed.status,'live');assert.notEqual(resumed.video,original.video);
  await f.sessions.destroy();
});
test('private boundary ends LAN even when the phone was also paused', async () => {
  const f=fixture(), lan={...info,adapter:'android-lan'};await f.sessions.start(lan);await packets(f,lan);
  f.sessions.reconcile({available:true,private:true,sessions:[{...lan,status:'paused',screenState:'locked'}]});await tick();
  assert.equal(f.sessions.records.size,0);assert.equal(f.calls.find(call=>call.action==='capture-ended').args.reason,'private');await f.sessions.destroy();
});
