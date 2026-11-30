'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
// Shipped renderer controller with owned media doubles; no claim of native
// macOS window delivery or physical-phone capture.
const {createMousePortSessions} = require('./mouse/port-session.js');
const tick = () => new Promise(setImmediate);
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return {promise, resolve, reject};
};
class Track extends EventTarget {
  constructor(kind = 'video') { super(); this.kind = kind; this.readyState = 'live'; this.stops = 0; }
  stop() { this.stops++; this.readyState = 'ended'; }
  ended() { this.readyState = 'ended'; this.dispatchEvent(new Event('ended')); }
}
class Stream extends EventTarget {
  constructor(tracks = [new Track()]) { super(); this.tracks = tracks; }
  getTracks() { return this.tracks; }
  getVideoTracks() { return this.tracks.filter(track => track.kind === 'video'); }
  getAudioTracks() { return this.tracks.filter(track => track.kind === 'audio'); }
}
class Video extends EventTarget {
  constructor() { super(); this.callbacks = new Map(); this.next = 0; this.videoWidth = 0; this.videoHeight = 0;
    this.readyState = 0; this.srcObject = null; this.pauses = 0; this.removes = 0; this.playResult = Promise.resolve(); }
  setAttribute() {}
  play() { return this.playResult; }
  pause() { this.pauses++; }
  remove() { this.removes++; }
  requestVideoFrameCallback(callback) { const id = ++this.next; this.callbacks.set(id, callback); return id; }
  cancelVideoFrameCallback(id) { this.callbacks.delete(id); }
  frame(at = 0, count = 1, width = 1080, height = 1920) {
    this.videoWidth = width; this.videoHeight = height; this.readyState = 2;
    const pending = [...this.callbacks]; this.callbacks.clear();
    for (const [, callback] of pending) callback(at, {presentedFrames: count});
  }
}
function fixture(t, options = {}) {
  const captureQueue = [], videos = [], captures = [], notifications = [];
  const core = createMousePortSessions({
    capture: constraints => { captures.push(structuredClone(constraints)); return captureQueue.length ? captureQueue.shift() : Promise.resolve(new Stream()); },
    createVideo: () => { const video = new Video(); videos.push(video); return video; },
    notify: async (action, args) => { notifications.push({action, args}); return await options.notify?.(action, args); },
    now: () => 1000
  });
  t.after(() => core.destroy());
  return {core, captureQueue, videos, captures, notifications};
}
const info = captureId => ({id: 'port-owned', captureId});

test('capture requests video only; live status waits for an actual first frame and its native ACK', async t => {
  const ack = deferred();
  const f = fixture(t, {notify: action => action === 'capture-started' ? ack.promise : undefined});
  const record = await f.core.start(info('a'));
  assert.deepEqual(f.captures, [{video: true, audio: false}]);
  assert.equal(record.status, 'connecting'); assert.equal(record.started, false);
  assert.equal(f.notifications.length, 0); assert.equal(record.video.muted, true);
  record.video.frame();
  assert.equal(record.status, 'connecting');
  assert.deepEqual(f.notifications[0], {action: 'capture-started', args: {...info('a'), width: 1080, height: 1920}});
  ack.resolve({ok: true}); await tick(); assert.equal(record.status, 'live');
  record.video.frame(1000, 31); await tick();
  assert.deepEqual(record.stats, {width: 1080, height: 1920, fps: 30, measuredAt: 1000});
  assert.equal(f.notifications.filter(item => item.action === 'capture-started').length, 1);
  assert.deepEqual(f.notifications.at(-1), {action: 'capture-stats', args: {...info('a'), width: 1080, height: 1920, fps: 30}});
});

test('audio tracks are stopped and a denied or video-less stream never becomes live', async t => {
  const f = fixture(t), video = new Track(), audio = new Track('audio');
  f.captureQueue.push(Promise.resolve(new Stream([video, audio])));
  const record = await f.core.start(info('a'));
  assert.equal(audio.stops, 1); assert.equal(video.stops, 0);
  assert.equal(record.status, 'connecting');
  await f.core.stop(record.id);
  const invalid = new Track('audio'); f.captureQueue.push(Promise.resolve(new Stream([invalid])));
  await assert.rejects(f.core.start(info('b')), /нет видеопотока/);
  assert.equal(invalid.stops, 1); assert.equal(f.core.get('port-owned'), null);
  f.captureQueue.push(Promise.reject(Error('User denied owned capture')));
  await assert.rejects(f.core.start(info('c')), /User denied/);
  assert.equal(f.core.get('port-owned'), null);
  assert.equal(f.notifications.some(item => item.action === 'capture-started'), false);
});

test('privacy followed by unlock cannot resurrect a pending capture; late tracks stop exactly once', async t => {
  const f = fixture(t), wait = deferred(), track = new Track(); f.captureQueue.push(wait.promise);
  const pending = f.core.start(info('a'));
  f.core.reconcile({available: true, private: true, locked: false, sessions: []});
  f.core.reconcile({available: true, private: false, locked: false, sessions: [{...info('a'), status: 'connecting'}]});
  wait.resolve(new Stream([track])); assert.equal(await pending, null);
  assert.equal(track.stops, 1); assert.equal(f.core.get('port-owned'), null);
  assert.equal(f.captures.length, 1);
  assert.equal(f.notifications.filter(item => item.action === 'capture-ended').length, 1);
  assert.equal(f.notifications.some(item => item.action === 'capture-started'), false);
});

test('source-ended and inactive converge on one cleanup even when end notification fails', async t => {
  const f = fixture(t, {notify: action => { if (action === 'capture-ended') throw Error('IPC unavailable'); }});
  const record = await f.core.start(info('a')), track = record.stream.getVideoTracks()[0], stream = record.stream;
  track.ended(); stream.dispatchEvent(new Event('inactive')); await tick();
  assert.equal(f.core.get('port-owned'), null); assert.equal(track.stops, 1);
  assert.equal(record.video.srcObject, null); assert.equal(record.video.callbacks.size, 0);
  assert.equal(f.notifications.filter(item => item.action === 'capture-ended').length, 1);
  assert.equal(await f.core.stop('port-owned'), false);
});

test('a stale first-frame rejection cannot stop a replacement capture', async t => {
  const ack = deferred();
  const f = fixture(t, {notify: (action, args) => action === 'capture-started' && args.captureId === 'a' ? ack.promise : undefined});
  const old = await f.core.start(info('a')); old.video.frame();
  const replacement = await f.core.start(info('b')), track = replacement.stream.getVideoTracks()[0];
  ack.reject(Error('Old capture was invalidated')); await tick();
  assert.equal(f.core.get('port-owned'), replacement);
  assert.equal(track.stops, 0);
  assert.equal(f.notifications.some(item => item.action === 'capture-ended' && item.args.captureId === 'b'), false);
});

test('obsolete end ACK neither delays a new capture nor overrides its later replacement', async t => {
  const ended = deferred();
  const f = fixture(t, {notify: (action, args) => action === 'capture-ended' && args.captureId === 'a' ? ended.promise : undefined});
  await f.core.start(info('a'));
  const middle = f.core.start(info('b')); await tick();
  const middleRecord = f.core.get('port-owned');
  assert.equal(middleRecord?.captureId, 'b', 'Capture creation is not blocked by obsolete end IPC');
  const middleTrack = middleRecord.stream.getVideoTracks()[0];
  const latest = await f.core.start(info('c')), track = latest.stream.getVideoTracks()[0];
  ended.resolve({ok: true}); await middle;
  assert.equal(f.core.get('port-owned'), latest);
  assert.equal(track.stops, 0);
  assert.equal(middleTrack.stops, 1);
  assert.equal(f.captures.length, 3, 'Each explicit capture request starts once');
});

test('destroy stops pending results and rejects future starts without another capture request', async t => {
  const f = fixture(t), wait = deferred(), track = new Track(); f.captureQueue.push(wait.promise);
  const pending = f.core.start(info('a'));
  await f.core.destroy(); await f.core.destroy();
  wait.resolve(new Stream([track])); assert.equal(await pending, null);
  assert.equal(track.stops, 1); assert.equal(f.core.records.size, 0);
  await assert.rejects(f.core.start(info('b')), /закрыт/);
  assert.equal(f.captures.length, 1);
  assert.equal(f.notifications.filter(item => item.action === 'capture-ended').length, 1);
});
