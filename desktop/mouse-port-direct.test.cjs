'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {PortService} = require('./mouse-port.cjs');
const {AndroidPort} = require('./mouse-port-android.cjs');
const later = () => new Promise(resolve => setImmediate(resolve));
function fixture(t, {companion, android: suppliedAndroid} = {}) {
  let privateMode = false, count = 0, time = 1000, clipboard = 'Mac text';
  const sent = [], input = [], clips = [], stops = [], timers = new Map(), ai = [], links = [], wireless = [], displays = [];
  const android = suppliedAndroid || new EventEmitter();
  if (!suppliedAndroid) Object.assign(android, {
    session: null,
    async devices() { return {devices: [{id: 'phone', name: 'Phone', authorized: true, state: 'device', transport: 'usb'}, {id: 'blocked', name: 'Phone 2', authorized: false, state: 'unauthorized', transport: 'usb'}], version: '5.0.1'}; },
    async connectDevice(value) { this.session = {...value}; return value; },
    async prepareWireless(deviceId) { wireless.push({action: 'setup', deviceId}); return {deviceId: '192.168.1.30:5555', devices: [{id: '192.168.1.30:5555', name: 'Phone', authorized: true, state: 'device', transport: 'wifi'}]}; },
    async reconnect(deviceId) { wireless.push({action: 'reconnect', deviceId}); return {deviceId: '192.168.1.31:5555', devices: [{id: '192.168.1.31:5555', name: 'Phone', authorized: true, state: 'device', transport: 'wifi'}]}; },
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
    const connection = service.command('android-connect', args);
    android.emit('video', {captureId: args.captureId, type: 'frame', sequence: 1, keyFrame: true, pts: 0, data: Buffer.from([1])});
    await service.command('capture-started', {...args, width: 360, height: 640}); await connection; return args;
  }
  return {service, android, sent, input, clips, stops, timers, ai, links, wireless, displays, select, live, get clipboard() { return clipboard; }, private(value) { privateMode = value; service.invalidate('private'); }, advance(ms) { time += ms; }};
}
test('direct selection does not launch ADB or grant macOS display capture; live needs actual packet and renderer frame', async t => {
  const f = fixture(t), selected = await f.select(), args = {id: selected.session.id, captureId: selected.captureId};
  assert.equal(f.android.session, null); assert.equal(f.service.activeGrant(), null); assert.equal(selected.session.status, 'connecting');
  await assert.rejects(f.service.command('capture-started', {...args, width: 1, height: 1}));
  let connected = false;
  const connection = f.service.command('android-connect', args).then(value => { connected = true; return value; });
  await later(); assert.equal(connected, false); assert.equal(f.service.session.connectionStage, 'first-frame');
  await assert.rejects(f.service.command('capture-started', {...args, width: 1, height: 1}));
  f.android.emit('video', {captureId: args.captureId, type: 'frame', sequence: 1, data: Buffer.from([1])});
  assert.equal(f.sent.at(-1)[0], 'mouse:port-video'); assert.equal(f.sent.at(-1)[1].id, args.id);
  await later(); assert.equal(connected, false, 'receiving a packet does not prove the renderer painted it');
  await f.service.command('capture-started', {...args, width: 360, height: 640});
  assert.deepEqual(await connection, {connected: true, firstFrame: true});
  assert.equal(f.service.snapshot().sessions[0].status, 'live'); assert.equal(f.service.session.connectionStage, 'ready');
});
test('unauthorized, expired and unlisted devices are rejected before connecting', async t => {
  const f = fixture(t); await f.service.command('android-devices');
  for (const deviceId of ['blocked', 'invented']) await assert.rejects(f.service.command('android-select', {deviceId, quality: 'balanced', allowInput: true}));
  f.advance(61000); await assert.rejects(f.service.command('android-select', {deviceId: 'phone', quality: 'balanced', allowInput: true}));
  assert.equal(f.android.session, null);
});
test('active transport comes from device discovery and clears with the connection', async t => {
  const f = fixture(t);
  await f.service.command('android-devices');
  const usb = await f.service.command('android-select', {deviceId: 'phone', allowInput: true, transport: 'wifi'});
  assert.equal(usb.session.transport, 'usb', 'renderer cannot relabel USB as Wi-Fi');
  const wireless = await f.service.command('android-wireless-setup', {deviceId: 'phone'});
  const wifi = await f.service.command('android-select', {deviceId: wireless.deviceId, allowInput: true});
  assert.equal(wifi.session.transport, 'wifi');
  await f.service.command('disconnect', {id: wifi.session.id, captureId: wifi.captureId});
  assert.equal(f.service.snapshot().sessions[0].transport, null);
  f.android.devices = async () => ({devices: [{id: 'phone', name: 'Phone', state: 'device', authorized: true}]});
  await f.service.command('android-devices');
  const unknown = await f.service.command('android-select', {deviceId: 'phone', allowInput: true, transport: 'usb'});
  assert.equal(unknown.session.transport, null, 'missing discovery data is not advertised as a USB connection');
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

function backendFixture(t, operation) {
  const commands = [];
  const runner = {env: {}, spawn() { assert.fail('This owned regression must stop before starting a phone process.'); },
    async run(_executable, args, options) {
      commands.push([...args]);
      if (args.includes('devices')) return {stdout: 'List of devices attached\nphone device model:Owned_Phone\n', stderr: ''};
      return await operation(args, options) || {stdout: '', stderr: ''};
    }};
  const android = new AndroidPort({runner, resolveTools: async () => ({adb: '/owned/adb', server: '/owned/server.jar', version: '5.0.1'})});
  return {...fixture(t, {android}), commands};
}

test('real adapter setup faults survive cleanup and publish one terminal error without private diagnostics', async t => {
  for (const stage of ['push', 'forward']) await t.test(stage, async t => {
    const f = backendFixture(t, args => {
      if (args.includes(stage)) throw Error('owned secret serial/path/stderr must not leave this process');
    });
    const selected = await f.select(), args = {id: selected.session.id, captureId: selected.captureId};
    const states = []; f.service.on('change', state => states.push(state.sessions[0]));
    await assert.rejects(f.service.command('android-connect', args), error => error.code === 'android-' + stage + '-failed' && error.failure.stage === stage);
    await f.android.stopPromise;
    const terminal = states.filter(value => ['error', 'stopped'].includes(value.status));
    assert.equal(terminal.length, 1); assert.equal(terminal[0].status, 'error');
    assert.equal(f.service.session.captureId, ''); assert.equal(f.service.session.failure.stage, stage);
    assert.equal(f.service.session.message, f.service.session.failure.message);
    assert.equal(JSON.stringify(states).includes('owned secret'), false);
    assert.ok(f.commands.some(value => value.includes('rm')), 'the failed owned setup is still cleaned up');
  });
});

test('first-frame deadline settles the public request even when real ADB setup ignores abort', async t => {
  let finishPush;
  const f = backendFixture(t, args => args.includes('push') ? new Promise(resolve => { finishPush = resolve; }) : null);
  const selected = await f.select(), args = {id: selected.session.id, captureId: selected.captureId};
  const rejected = assert.rejects(f.service.command('android-connect', args), error => error.code === 'android-startup-timeout' && error.failure.stage === 'push');
  await later(); assert.equal(typeof finishPush, 'function'); assert.equal(f.service.session.connectionStage, 'push');
  const deadline = [...f.timers.values()].find(value => value.delay === 45000); assert.ok(deadline); deadline.fn();
  await rejected;
  const terminal = structuredClone(f.service.session); assert.equal(terminal.status, 'error');
  finishPush({stdout: '', stderr: ''}); await later(); await f.android.stopPromise;
  assert.deepEqual(f.service.session, terminal);
  assert.equal(f.commands.some(value => value.includes('tcp:0')), false, 'late setup cannot allocate the next transport');
});

test('replacement cancels a pending real setup and its late rejection cannot overwrite the new capture', async t => {
  let rejectPush;
  const f = backendFixture(t, args => args.includes('push') ? new Promise((_resolve, reject) => { rejectPush = reject; }) : null);
  const first = await f.select(), args = {id: first.session.id, captureId: first.captureId};
  const cancelled = assert.rejects(f.service.command('android-connect', args), error => error.code === 'android-cancelled');
  await later(); assert.equal(typeof rejectPush, 'function');
  const second = await f.select(); await cancelled;
  rejectPush(Error('late first-phone failure')); await later(); await f.android.stopPromise;
  assert.equal(f.service.session.captureId, second.captureId); assert.equal(f.service.session.status, 'connecting');
  assert.equal(f.service.session.failure, null); assert.equal(f.service.session.message, '');
  assert.equal(f.android.session, null);
});

test('a connected socket without a rendered frame times out and late frame ACK cannot revive it', async t => {
  const f = fixture(t), selected = await f.select(), args = {id: selected.session.id, captureId: selected.captureId};
  const rejected = assert.rejects(f.service.command('android-connect', args), error => error.code === 'android-startup-timeout');
  await later(); assert.equal(f.service.session.connectionStage, 'first-frame');
  const deadline = [...f.timers.values()].find(value => value.delay === 45000); deadline.fn(); await rejected;
  const terminal = structuredClone(f.service.session), count = f.sent.length;
  f.android.emit('video', {captureId: args.captureId, type: 'frame', sequence: 1, data: Buffer.from([1])});
  await assert.rejects(f.service.command('capture-started', {...args, width: 360, height: 640}));
  assert.deepEqual(f.service.session, terminal); assert.equal(f.sent.length, count);
});

test('a painted frame before control setup completes is acknowledged without premature live or connect success', async t => {
  const f = fixture(t); let finishSetup, connected = false;
  f.android.connectDevice = value => new Promise(resolve => { f.android.session = {...value}; finishSetup = resolve; });
  const selected = await f.select(), args = {id: selected.session.id, captureId: selected.captureId};
  const connection = f.service.command('android-connect', args).then(value => { connected = true; return value; });
  f.android.emit('video', {captureId: args.captureId, type: 'frame', sequence: 1, data: Buffer.from([1])});
  assert.deepEqual(await f.service.command('capture-started', {...args, width: 360, height: 640}), {ok: true});
  await later(); assert.equal(connected, false); assert.equal(f.service.session.status, 'connecting'); assert.equal(f.timers.size, 1);
  finishSetup({}); assert.deepEqual(await connection, {connected: true, firstFrame: true});
  assert.equal(f.service.session.status, 'live'); assert.equal(f.timers.size, 0);
});

test('renderer startup and decoder failures retain a terminal reason while explicit cancellation stays stopped', async t => {
  for (const reason of ['startup-timeout', 'decoder-failed', 'video-channel-failed', 'cancelled']) await t.test(reason, async t => {
    const f = fixture(t), selected = await f.select(), args = {id: selected.session.id, captureId: selected.captureId};
    const cancelled = reason === 'cancelled';
    const rejected = assert.rejects(f.service.command('android-connect', args), error => error.code === (cancelled ? 'android-cancelled' : 'android-' + reason));
    await later(); await f.service.command('capture-ended', {...args, reason}); await rejected;
    assert.equal(f.service.session.status, cancelled ? 'stopped' : 'error');
    if (cancelled) assert.equal(f.service.session.failure, null);
    else assert.equal(f.service.session.failure.code, 'android-' + reason);
  });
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
  const connection = f.service.command('android-connect', args);
  assert.equal(f.android.session.screenOff, false);
  f.android.emit('video', {captureId: args.captureId, type: 'frame', sequence: 1, data: Buffer.from([1])});
  await f.service.command('capture-started', {...args, width: 360, height: 640}); await connection;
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
