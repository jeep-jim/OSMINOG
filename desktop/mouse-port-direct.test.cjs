'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {PortService} = require('./mouse-port.cjs');
function fixture(t, {companion} = {}) {
  let privateMode = false, count = 0, time = 1000, clipboard = 'Mac text';
  const sent = [], input = [], clips = [], stops = [], timers = new Map(), ai = [], links = [], wireless = [], displays = [];
  const android = new EventEmitter();
  Object.assign(android, {
    session: null,
    async devices() { return {devices: [{id: 'phone', name: 'Phone', authorized: true, state: 'device'}, {id: 'blocked', name: 'Phone 2', authorized: false, state: 'unauthorized'}], version: '5.0.1'}; },
    async connectDevice(value) { this.session = {...value}; return value; },
    async prepareWireless(deviceId) { wireless.push({action: 'setup', deviceId}); return {deviceId: '192.168.1.30:5555', devices: [{id: '192.168.1.30:5555', name: 'Phone', authorized: true, state: 'device', transport: 'tcp'}]}; },
    async reconnect(deviceId) { wireless.push({action: 'reconnect', deviceId}); return {deviceId: '192.168.1.31:5555', devices: [{id: '192.168.1.31:5555', name: 'Phone', authorized: true, state: 'device', transport: 'tcp'}]}; },
    async forget(deviceId) { wireless.push({action: 'forget', deviceId}); return {forgotten: true, savedDevices: []}; },
    async displayPower(value) { displays.push(value); return {queued: true, screenOff: value.off}; },
    async stop(reason) { stops.push(reason); this.session = null; }, async dispose() {},
    ack(value) { return value.sequence === 1; }, input(value) { input.push(value); return {queued: true}; },
    async clipboard(value) { clips.push(value); return value.direction === 'read' ? {text: 'Phone text'} : {acknowledged: true}; }, _cancelTouch() {},
    companionBridge() { return {owned: true}; },
  });
  const wc = new EventEmitter(); Object.assign(wc, {isDestroyed: () => false, getURL: () => 'file:///mouse/index.html', send: (...args) => sent.push(args)});
  const win = new EventEmitter(); Object.assign(win, {webContents: wc, isDestroyed: () => false});
  const service = new PortService({electron: {clipboard: {readText: () => clipboard, writeText: value => { clipboard = value; }}}, win,
    entry: 'file:///mouse/index.html', platform: 'darwin', android, companion, trusted() {}, isPrivate: () => privateMode, now: () => time,
    uuid: () => 'fixture-' + ++count, setTimer(fn, delay) { const key = {}; timers.set(key, {fn, delay}); return key; }, clearTimer: key => timers.delete(key),
    sendToAI: async value => { ai.push(value); },
    openLink: async value => { links.push(value); },
  });
  t.after(() => service.dispose());
  async function select(allowInput = true) { await service.command('android-devices'); return service.command('android-select', {deviceId: 'phone', quality: 'balanced', allowInput}); }
  async function live(allowInput = true) {
    const result = await select(allowInput), args = {id: result.session.id, captureId: result.captureId};
    await service.command('android-connect', args); android.emit('video', {captureId: args.captureId, type: 'frame', sequence: 1, keyFrame: true, pts: 0, data: Buffer.from([1])});
    await service.command('capture-started', {...args, width: 360, height: 640}); return args;
  }
  return {service, android, sent, input, clips, stops, timers, ai, links, wireless, displays, select, live, get clipboard() { return clipboard; }, private(value) { privateMode = value; service.invalidate('private'); }, advance(ms) { time += ms; }};
}
test('direct selection does not launch ADB or grant macOS display capture; live needs actual packet and renderer frame', async t => {
  const f = fixture(t), selected = await f.select(), args = {id: selected.session.id, captureId: selected.captureId};
  assert.equal(f.android.session, null); assert.equal(f.service.activeGrant(), null); assert.equal(selected.session.status, 'connecting');
  await assert.rejects(f.service.command('capture-started', {...args, width: 1, height: 1}));
  await f.service.command('android-connect', args); await assert.rejects(f.service.command('capture-started', {...args, width: 1, height: 1}));
  f.android.emit('video', {captureId: args.captureId, type: 'frame', sequence: 1, data: Buffer.from([1])});
  assert.equal(f.sent.at(-1)[0], 'mouse:port-video'); assert.equal(f.sent.at(-1)[1].id, args.id);
  await f.service.command('capture-started', {...args, width: 360, height: 640}); assert.equal(f.service.snapshot().sessions[0].status, 'live');
});
test('unauthorized, expired and unlisted devices are rejected before connecting', async t => {
  const f = fixture(t); await f.service.command('android-devices');
  for (const deviceId of ['blocked', 'invented']) await assert.rejects(f.service.command('android-select', {deviceId, quality: 'balanced', allowInput: true}));
  f.advance(61000); await assert.rejects(f.service.command('android-select', {deviceId: 'phone', quality: 'balanced', allowInput: true}));
  assert.equal(f.android.session, null);
});
test('input and clipboard require independent live-session consents; private transition revokes both', async t => {
  const f = fixture(t), args = await f.live(false);
  await assert.rejects(f.service.command('android-input', {...args, kind: 'key', key: 'back', sequence: 1}));
  await assert.rejects(f.service.command('clipboard', {...args, direction: 'to-phone'}));
  await f.service.command('consent', {...args, name: 'input', enabled: true}); await f.service.command('consent', {...args, name: 'clipboard', enabled: true});
  await f.service.command('android-input', {...args, kind: 'key', key: 'back', sequence: 1}); assert.equal(f.input.length, 1);
  await f.service.command('clipboard', {...args, direction: 'to-phone'}); assert.equal(f.clips[0].text, 'Mac text');
  await f.service.command('clipboard', {...args, direction: 'from-phone'}); assert.equal(f.clipboard, 'Phone text');
  await f.service.command('selection-ai', args); assert.deepEqual(f.ai, [{text: 'Phone text', site: undefined}]);
  f.private(true); assert.deepEqual(f.service.snapshot().sessions, []);
  await assert.rejects(f.service.command('clipboard', {...args, direction: 'from-phone'})); assert.equal(f.service.session.consents.clipboard, false);
});
test('a late clipboard read after revocation cannot write the Mac clipboard or open an AI site', async t => {
  const f = fixture(t), args = await f.live(); await f.service.command('consent', {...args, name: 'clipboard', enabled: true});
  let complete; f.android.clipboard = () => new Promise(resolve => { complete = resolve; });
  const work = f.service.command('clipboard', {...args, direction: 'from-phone'}), rejected = assert.rejects(work, /отменён/);
  f.private(true); complete({text: 'Late private phone text'}); await rejected; assert.equal(f.clipboard, 'Mac text');
});
test('stale frames and capture ACKs cannot revive a disconnected adapter', async t => {
  const f = fixture(t), args = await f.live(); f.service.invalidate('user'); const sent = f.sent.length;
  f.android.emit('video', {captureId: args.captureId, type: 'frame', sequence: 2, data: Buffer.from([1])}); assert.equal(f.sent.length, sent);
  assert.deepEqual(await f.service.command('android-frame-ack', {...args, sequence: 1}), {ok: false, stale: true});
  await assert.rejects(f.service.command('capture-started', {...args, width: 1, height: 1}));
});

test('display-off uses its own control and remains a request rather than hardware proof', async t => {
  const f = fixture(t), args = await f.live();
  assert.equal(f.android.session.screenOff, true);
  assert.equal(f.service.session.phoneDisplay.verified, false);
  await f.service.command('android-display', {...args, off: false});
  assert.deepEqual(f.displays, [{captureId: args.captureId, off: false}]);
  assert.equal(f.input.length, 0, 'display action must not become a sleep key');
  assert.equal(f.service.session.screenOff, false);
  await assert.rejects(f.service.command('android-display', {...args, off: 'false'}));
  await f.service.command('consent', {...args, name: 'input', enabled: false});
  await assert.rejects(f.service.command('android-display', {...args, off: true}));
  assert.equal(f.displays.length, 1);
});

test('view-only capture keeps the physical display on even when screen-off is requested', async t => {
  const f = fixture(t); await f.service.command('android-devices');
  const selected = await f.service.command('android-select', {deviceId: 'phone', allowInput: false, screenOff: true});
  const args = {id: selected.session.id, captureId: selected.captureId};
  await f.service.command('android-connect', args);
  assert.equal(f.android.session.screenOff, false);
});

test('typed Unicode uses phone input only and cannot read or synchronize the Mac clipboard', async t => {
  const f = fixture(t), args = await f.live();
  assert.equal(f.service.session.consents.clipboard, false);
  await f.service.command('android-type', {...args, sequence: 7, text: 'Привет 👋', direction: 'read'});
  assert.deepEqual(f.input, [{captureId: args.captureId, sequence: 7, kind: 'unicode', text: 'Привет 👋'}]);
  assert.equal(f.clips.length, 0); assert.equal(f.clipboard, 'Mac text');
  await assert.rejects(f.service.command('android-paste', {...args, text: 'Unapproved paste'}));
  f.private(true);
  await assert.rejects(f.service.command('android-type', {...args, sequence: 8, text: 'Late'}));
  assert.equal(f.input.length, 1);
});

test('USB wireless setup requires a fresh selected device and exposes the verified connected endpoint', async t => {
  const f = fixture(t);
  await assert.rejects(f.service.command('android-wireless-setup', {deviceId: 'phone'}));
  await f.service.command('android-devices');
  await assert.rejects(f.service.command('android-wireless-setup', {deviceId: 'blocked'}));
  const result = await f.service.command('android-wireless-setup', {deviceId: 'phone'});
  assert.equal(result.deviceId, '192.168.1.30:5555');
  const selected = await f.service.command('android-select', {deviceId: result.deviceId, allowInput: true});
  assert.equal(selected.session.deviceId, result.deviceId);
  assert.deepEqual(f.wireless, [{action: 'setup', deviceId: 'phone'}]);
});

test('late Wi-Fi completion after private mode cannot expose devices or select a capture', async t => {
  const f = fixture(t); await f.service.command('android-devices'); let complete;
  f.android.prepareWireless = () => new Promise(resolve => { complete = resolve; });
  const pending = f.service.command('android-wireless-setup', {deviceId: 'phone'});
  const rejected = assert.rejects(pending, /отменено/);
  await assert.rejects(f.service.command('android-reconnect', {deviceId: 'saved-phone'}), /Дождитесь/);
  f.private(true); complete({deviceId: '192.168.1.30:5555', devices: [{id: '192.168.1.30:5555', authorized: true}]});
  await rejected;
  assert.equal(f.service.devices.has('192.168.1.30:5555'), false);
  assert.equal(f.service.androidSetupBusy, false);
});

test('saved-device reconnect and forgetting use stored identity, never arbitrary renderer shell arguments', async t => {
  const f = fixture(t);
  const result = await f.service.command('android-reconnect', {deviceId: 'saved-phone', endpoint: 'attacker.example:22'});
  assert.deepEqual(f.wireless, [{action: 'reconnect', deviceId: 'saved-phone'}]);
  assert.equal(result.deviceId, '192.168.1.31:5555');
  assert.deepEqual(await f.service.command('android-forget', {deviceId: 'saved-phone'}), {forgotten: true, savedDevices: []});
});

function companionFixture(t) {
  const companion = new EventEmitter(), signals = [];
  let state = {status: 'stopped', sas: null, peerDeviceId: 'b'.repeat(32), capabilities: {notifications: false, calls: false, dataChannel: false}, consents: {notifications: false, calls: false}};
  const change = values => { state = {...state, ...values}; companion.emit('change', structuredClone(state)); };
  Object.assign(companion, {
    active: null, state: () => structuredClone(state),
    async start() { this.active = {}; change({status: 'confirm', sas: '123456'}); },
    approve(sas) { assert.equal(sas, '123456'); change({status: 'ready', capabilities: {notifications: false, calls: false, dataChannel: true}}); },
    consent(request) { change({consents: {notifications: state.consents.notifications && request.notifications, calls: state.consents.calls && request.calls}}); },
    signal(value) { signals.push(value); return {queued: true}; },
    stop() { this.active = null; change({status: 'stopped', sas: null, capabilities: {notifications: false, calls: false, dataChannel: false}, consents: {notifications: false, calls: false}}); },
    dispose() { this.stop(); },
  });
  return Object.assign(fixture(t, {companion}), {companion, change, signals});
}
async function approved(f) {
  const args = await f.live(); await f.service.command('companion-start', args); await f.service.command('companion-approve', {...args, sas: '123456'}); return args;
}
async function dataReady(f, args) {
  const session = 'c'.repeat(32);
  await f.service.command('companion-signal', {...args, signal: {type: 'rtc', session, kind: 'offer', sdp: 'owned offer'}});
  await f.service.command('data-state', {...args, session, connected: true, localCandidate: 'host', remoteCandidate: 'host', rttMs: null}); return session;
}

test('companion approval, actual data connection and capture identity gate separate Stage 2 actions', async t => {
  const f = companionFixture(t), args = await f.live(); await f.service.command('companion-start', args);
  const signal = {type: 'rtc', session: 'c'.repeat(32), kind: 'offer', sdp: 'owned offer'};
  await assert.rejects(f.service.command('companion-signal', {...args, signal}), /не подтверждён/);
  await assert.rejects(f.service.command('file-native', {...args, action: 'choose-source'}), /прямой канал/);
  await f.service.command('companion-approve', {...args, sas: '123456'});
  await assert.rejects(f.service.command('file-native', {...args, action: 'choose-source'}), /прямой канал/);
  await f.service.command('companion-signal', {...args, signal});
  await assert.rejects(f.service.command('data-state', {...args, session: signal.session, connected: true, localCandidate: 'relay', remoteCandidate: 'host'}), /прямой путь/);
  await assert.rejects(f.service.command('data-state', {...args, captureId: 'previous', session: signal.session, connected: true, localCandidate: 'host', remoteCandidate: 'host'}));
  assert.equal(f.service.session.capabilities.files, false);
});

test('notification and call badges reflect consented event sources, while an initial snapshot is not a new alert', async t => {
  const f = companionFixture(t), args = await approved(f);
  const event = {type: 'notification', event: 'posted', key: 'one', packageName: 'fixture.phone', title: 'Phone title', text: 'Phone text', category: '', at: 1, initial: false};
  f.companion.emit('event', event); assert.deepEqual(f.service.session.events, []);
  await f.service.command('companion-consent', {...args, notifications: true, calls: true});
  assert.equal(f.service.session.consents.notifications, false);
  f.change({capabilities: {notifications: true, calls: true, dataChannel: true}, consents: {notifications: true, calls: true}});
  f.companion.emit('event', {...event, initial: true}); assert.equal(f.service.session.notificationCount, 0);
  f.companion.emit('event', event); assert.equal(f.service.session.notificationCount, 1);
  f.companion.emit('event', {type: 'call', state: 'ringing', subscription: 'default', at: 2}); assert.equal(f.service.session.notificationCount, 2);
  await f.service.command('events-read', args); assert.equal(f.service.session.notificationCount, 1);
  await f.service.command('companion-consent', {...args, notifications: false, calls: false});
  assert.equal(f.service.session.notificationCount, 0); assert.deepEqual(f.service.session.events, []); assert.equal(f.service.session.call, null);
  f.companion.emit('event', event); assert.deepEqual(f.service.session.events, []);
});

test('received clipboard, URL and AI draft actions keep independent opt-ins and cannot cross privacy or RTC boundaries', async t => {
  const f = companionFixture(t), args = await approved(f), session = await dataReady(f, args);
  const action = { ...args, session, text: 'Phone text' };
  await assert.rejects(f.service.command('accept-text', {...action, kind: 'clipboard'}), /не разрешён/);
  await f.service.command('consent', {...args, name: 'clipboard', enabled: true});
  await f.service.command('accept-text', {...action, kind: 'clipboard'}); assert.equal(f.clipboard, 'Phone text');
  await assert.rejects(f.service.command('accept-text', {...action, kind: 'url', text: 'https://example.test/'}), /Подтвердите/);
  await f.service.command('accept-text', {...action, kind: 'url', text: 'https://example.test/', confirmed: true});
  await assert.rejects(f.service.command('accept-text', {...action, kind: 'selection'}), /Подтвердите/);
  await f.service.command('accept-text', {...action, kind: 'selection', confirmed: true});
  assert.deepEqual(f.links, ['https://example.test/']); assert.deepEqual(f.ai, [{text: 'Phone text', site: undefined}]);
  await f.service.command('companion-signal', {...args, signal: {type: 'rtc', session, kind: 'close'}});
  assert.equal(f.service.session.capabilities.files, false);
  await assert.rejects(f.service.command('accept-text', {...action, kind: 'clipboard'}), /Недопустимый/);
  f.private(true); assert.deepEqual(f.service.snapshot().sessions, []); assert.equal(f.service.rtcSession, null);
});

test('late companion events after capture replacement cannot reveal the previous phone in the new session', async t => {
  const f = companionFixture(t), args = await approved(f);
  f.change({capabilities: {notifications: true, calls: true, dataChannel: true}, consents: {notifications: true, calls: true}});
  const replacement = await f.select(); assert.notEqual(replacement.captureId, args.captureId);
  f.companion.emit('event', {type: 'notification', event: 'posted', key: 'late', title: 'Old phone content', initial: false});
  f.companion.emit('signal', {type: 'rtc', session: 'c'.repeat(32), kind: 'answer', sdp: 'old answer'});
  assert.deepEqual(f.service.session.events, []); assert.equal(f.service.session.notificationCount, 0); assert.equal(f.service.session.consents.notifications, false);
});
