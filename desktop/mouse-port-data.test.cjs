'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const {createMousePortData, textMessage, fileOffer} = require('./mouse/port-data.js');
const Flash = require('./mouse/flash/transfer.js');
const id = value => value.toString(16).padStart(32, '0');
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return {promise, resolve, reject}; };
async function until(predicate, message = 'The causal fixture event did not arrive') {
  const end = Date.now() + 3000;
  while (!predicate()) { if (Date.now() >= end) throw Error(message); await new Promise(resolve => setTimeout(resolve, 1)); }
}
class Channel {
  constructor(label, options = {}) { Object.assign(this, {label, ordered: options.ordered !== false, maxRetransmits: null, maxPacketLifeTime: null, readyState: 'connecting', bufferedAmount: 0, sent: [], listeners: new Map()}); }
  addEventListener(name, fn) { if (!this.listeners.has(name)) this.listeners.set(name, new Set()); this.listeners.get(name).add(fn); }
  removeEventListener(name, fn) { this.listeners.get(name)?.delete(fn); }
  emit(name, value = {}) { this['on' + name]?.(value); for (const fn of [...this.listeners.get(name) || []]) fn(value); }
  open() { this.readyState = 'open'; this.emit('open'); }
  message(value) { this.emit('message', {data: typeof value === 'string' ? value : JSON.stringify(value)}); }
  send(value) { assert.equal(this.readyState, 'open'); this.sent.push(value); this.peer?.emit('message', {data: value}); }
  close() { if (this.readyState === 'closed') return; this.readyState = 'closed'; this.emit('close'); }
}
function stats(type = 'host') {
  return new Map([
    ['transport', {type: 'transport', selectedCandidatePairId: 'pair'}],
    ['pair', {id: 'pair', type: 'candidate-pair', state: 'succeeded', localCandidateId: 'local', remoteCandidateId: 'remote'}],
    ['local', {type: 'local-candidate', candidateType: type}], ['remote', {type: 'remote-candidate', candidateType: 'host'}],
  ]);
}
function fixture(t, options = {}) {
  let listener, unsubscribed = false;
  const calls = [], texts = [], changed = [], connections = [], intervals = new Set(), hooks = {};
  class RTC {
    constructor(config) { this.config = config; this.channels = []; this.ice = []; this.connectionState = 'new'; connections.push(this); }
    createDataChannel(label, value) { const channel = new Channel(label, value); this.channels.push(channel); return channel; }
    async createOffer() { return {type: 'offer', sdp: 'owned RTC scheduling fixture'}; }
    async setLocalDescription(value) { this.localDescription = value; this.onicecandidate?.({candidate: {toJSON: () => ({candidate: 'owned candidate', sdpMid: '0', sdpMLineIndex: 0})}}); }
    async setRemoteDescription(value) { this.remoteDescription = value; }
    async addIceCandidate(value) { this.ice.push(value); }
    async getStats() { return stats(options.route || 'host'); }
    close() { this.connectionState = 'closed'; for (const channel of this.channels) channel.close(); this.onconnectionstatechange?.(); }
  }
  const info = {id: 'port-one', captureId: 'capture-one', adapter: 'android-direct', status: 'live', consents: {clipboard: false, autoLinks: false}, companion: {status: 'ready', peerDeviceId: id(9), capabilities: {dataChannel: true}}};
  const state = {available: true, private: false, locked: false, sessions: [info]};
  const manager = createMousePortData({N: {onPortEvent(fn) { listener = fn; return () => { unsubscribed = true; }; }}, RTC, Flash, crypto: crypto.webcrypto,
    async notify(action, args) { calls.push({action, args}); return hooks.notify ? hooks.notify(action, args) : {ok: true}; },
    onChange: record => changed.push({status: record.status, phase: record.transferState?.phase}), onText: value => texts.push(value),
    setEvery(fn) { const item = {fn}; intervals.add(item); return item; }, clearEvery(item) { intervals.delete(item); },
  });
  manager.reconcile(state);
  const ready = async () => { await until(() => manager.get(info.id)?.offerSent); return manager.get(info.id); };
  const live = async () => { const record = await ready(); record.control.open(); await record.ready; return record; };
  const signal = (record, value) => listener({type: 'companion-signal', id: record.id, captureId: record.captureId, signal: {type: 'rtc', session: record.session, ...value}});
  t.after(async () => { await manager.destroy(); assert.equal(intervals.size, 0); assert.equal(unsubscribed, true); });
  return {manager, info, state, calls, texts, changed, connections, hooks, ready, live, signal};
}
async function selected(number = 1) {
  const manifest = {v: 1, transferId: id(100 + number), files: [{id: id(200 + number), path: 'phone.txt', size: 3}], directories: [], totalBytes: 3};
  return {sourceId: id(number), manifest, manifestHash: await Flash.hashManifest(manifest)};
}
function offer(source, changes = {}) { return {v: 1, type: 'file-offer', transferId: source.manifest.transferId, manifestHash: source.manifestHash, fileCount: source.manifest.files.length, directoryCount: 0, totalBytes: source.manifest.totalBytes, ...changes}; }

test('candidate ordering and an early phone ping wait for the direct-route native acknowledgement', async t => {
  const f = fixture(t), record = await f.ready(), ack = deferred();
  f.hooks.notify = (action, args) => action === 'data-state' && args.rttMs === null ? ack.promise : {ok: true};
  assert.deepEqual(f.calls.filter(value => value.action === 'companion-signal').map(value => value.args.signal.kind), ['offer', 'candidate']);
  const candidate = {candidate: 'remote candidate', sdpMid: '0', sdpMLineIndex: 0};
  f.signal(record, {kind: 'candidate', candidate}); await record.signals; assert.equal(record.pc.ice.length, 0);
  f.signal(record, {kind: 'answer', sdp: 'owned answer'}); await record.signals; assert.deepEqual(record.pc.ice, [candidate]);
  record.control.open(); record.control.message({v: 1, type: 'ping', id: id(30)});
  await until(() => f.calls.some(value => value.action === 'data-state'));
  assert.equal(record.status, 'connecting'); assert.equal(record.control.sent.length, 0);
  ack.resolve({ok: true}); await record.ready; await record.controlSerial;
  assert.equal(record.status, 'connected'); assert.ok(record.control.sent.map(JSON.parse).some(value => value.type === 'pong' && value.id === id(30)));
  assert.deepEqual(record.pc.config.iceServers, []);
});

test('a selected relay route fails before data actions and does not silently retry the SAS session', async t => {
  const f = fixture(t, {route: 'relay'}), record = await f.ready();
  record.control.open(); await assert.rejects(record.ready, /закрыт/); await until(() => record.closed);
  assert.equal(record.status, 'error'); assert.equal(f.calls.some(value => value.action === 'data-state'), false);
  f.manager.reconcile(f.state); await new Promise(resolve => setImmediate(resolve)); assert.equal(f.connections.length, 1);
  assert.throws(() => f.manager.sendText(f.info.id, 'url', 'https://example.test/'), /закрыт/);
});

test('a late stop acknowledgement cannot overwrite a newer explicit data retry', async t => {
  const f = fixture(t), old = await f.live(), close = deferred();
  f.hooks.notify = (action, args) => action === 'companion-signal' && args.signal.kind === 'close' && args.signal.session === old.session ? close.promise : {ok: true};
  const middle = f.manager.retry(f.info); await until(() => old.closed);
  const newest = await f.manager.retry(f.info); await until(() => newest?.offerSent);
  close.resolve({ok: true}); await middle;
  assert.equal(f.manager.get(f.info.id), newest); assert.notEqual(newest.session, old.session); assert.equal(old.pc.connectionState, 'closed');
});

test('incoming clipboard and URL effects require their separate consents; selected text stays a user offer', async t => {
  const f = fixture(t), record = await f.live();
  const text = (number, kind, value) => record.control.message({v: 1, type: 'text', requestId: id(number), kind, text: value});
  text(1, 'clipboard', 'phone clipboard'); text(2, 'url', 'https://example.test/path'); text(3, 'selection', 'Selected phone text'); await record.controlSerial;
  assert.equal(f.calls.some(value => value.action === 'accept-text'), false); assert.deepEqual(f.texts.map(value => value.kind), ['url', 'selection']);
  await f.manager.acceptText(f.texts[1]); assert.equal(f.calls.at(-1).args.confirmed, true);
  f.info.consents.clipboard = true; f.info.consents.autoLinks = true; f.manager.reconcile(f.state);
  text(4, 'clipboard', 'explicitly permitted'); text(5, 'url', 'https://example.test/allowed'); await record.controlSerial;
  assert.deepEqual(f.calls.filter(value => value.action === 'accept-text').map(value => value.args.kind), ['selection', 'clipboard', 'url']);
  f.manager.reconcile({...f.state, private: true, sessions: []});
  await assert.rejects(f.manager.acceptText(f.texts[0]), /прежнему/); assert.equal(record.closed, true);
});

test('an old file cancellation and its delayed native pause cannot erase a new accepted transfer', async t => {
  const f = fixture(t), record = await f.live(), first = await selected(1), second = await selected(2), paused = deferred(), entered = deferred();
  f.hooks.notify = async (action, args) => {
    if (action === 'file-native' && args.action === 'pause' && args.payload.sourceId === first.sourceId) { entered.resolve(); return paused.promise; }
    return {ok: true};
  };
  await f.manager.offerSource(f.info.id, first); record.control.message({v: 1, type: 'file-answer', transferId: first.manifest.transferId, accepted: true}); await record.controlSerial;
  const oldTransfer = record.transfer; const cancel = f.manager.cancelFile(f.info.id); await entered.promise;
  await f.manager.offerSource(f.info.id, second); record.control.message({v: 1, type: 'file-answer', transferId: second.manifest.transferId, accepted: true}); await record.controlSerial;
  const nextTransfer = record.transfer, nextChannel = record.fileChannel;
  assert.notEqual(nextTransfer, oldTransfer); assert.equal(record.offer.transferId, second.manifest.transferId);
  paused.resolve({ok: true}); await cancel; await new Promise(resolve => setImmediate(resolve));
  assert.equal(record.transfer, nextTransfer); assert.equal(record.fileChannel, nextChannel); assert.equal(record.offer.transferId, second.manifest.transferId);
  assert.equal(nextChannel.readyState, 'connecting'); assert.equal(record.status, 'connected');
  assert.equal(f.calls.filter(value => value.action === 'file-native' && value.args.action === 'pause' && value.args.payload.sourceId === first.sourceId).length, 1);
});

test('a file metadata offer cannot silently expand when the real Flash manifest arrives', async t => {
  const f = fixture(t), record = await f.live(), source = await selected(1);
  record.control.message(offer(source, {fileCount: 2})); await record.controlSerial; f.manager.answerFile(f.info.id, true);
  const channel = new Channel('mouse-port-file-v1:' + source.manifest.transferId); channel.open(); record.pc.ondatachannel({channel});
  const transfer = record.transfer;
  channel.message({v: 1, type: 'manifest-start', manifestHash: source.manifestHash, transferId: source.manifest.transferId, totalBytes: 3, fileCount: 1, directoryCount: 0});
  channel.message({v: 1, type: 'manifest-files', index: 0, items: source.manifest.files}); channel.message({v: 1, type: 'manifest-end'});
  await transfer.serial; await until(() => transfer.stopped);
  assert.equal(record.manifest, null); assert.equal(record.status, 'connected');
  assert.equal(f.calls.some(value => value.action === 'file-native' && value.args.action === 'choose-destination'), false);
});

test('peer file cancellation is scoped to its transfer ID and keeps the control channel usable', async t => {
  const f = fixture(t), record = await f.live(), source = await selected();
  record.control.message(offer(source)); await record.controlSerial;
  record.control.message({v: 1, type: 'file-cancel', transferId: id(999)}); await record.controlSerial; assert.equal(record.offer.transferId, source.manifest.transferId);
  record.control.message({v: 1, type: 'file-cancel', transferId: source.manifest.transferId}); await record.controlSerial; assert.equal(record.offer, null);
  const result = f.manager.sendText(f.info.id, 'selection', 'Still connected'); assert.equal(result.queued, true); assert.equal(record.control.readyState, 'open');
});

test('control validators reject arbitrary URL actions, extra fields, oversized text and expanded file offers', () => {
  const text = {v: 1, type: 'text', kind: 'url', requestId: id(1), text: 'https://example.test/'};
  for (const value of ['javascript:alert(1)', 'file:///private/user', 'https://user:password@example.test/']) assert.throws(() => textMessage({...text, text: value}));
  assert.throws(() => textMessage({...text, unexpected: true})); assert.throws(() => textMessage({...text, kind: 'selection', text: '😃'.repeat(16385)}));
  const file = {v: 1, type: 'file-offer', transferId: id(2), manifestHash: 'a'.repeat(64), fileCount: 1, directoryCount: 0, totalBytes: 3};
  assert.throws(() => fileOffer({...file, fileCount: 1001})); assert.throws(() => fileOffer({...file, totalBytes: 100000000001})); assert.throws(() => fileOffer({...file, path: '/private/user'}));
});
