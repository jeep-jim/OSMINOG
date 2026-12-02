'use strict';

// These tests exercise the shipped main-process controller with owned Electron
// doubles. They do not establish macOS TCC, native capture or phone delivery.
const test = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {trustedFrame} = require('./trust.cjs');
const {PortService, SOURCE_TTL, GRANT_TTL, FIRST_FRAME_TTL} = require('./mouse-port.cjs');

const ENTRY = require('node:url').pathToFileURL(require('node:path').resolve('owned-Mouse', 'resources', 'app.asar', 'mouse', 'index.html')).href;
const SOURCE_ID = 'window:101:0';
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return {promise, resolve, reject};
};
const source = (id = SOURCE_ID, name = 'Owned receiver') => ({
  id, name, thumbnail: {toDataURL: () => 'data:image/png;base64,c3ludGhldGlj'}
});

function fixture(t, {platform = 'darwin', destroyedGetter = false} = {}) {
  let time = 100_000, nextTimer = 0, nextId = 0, privateMode = false, closing = false;
  const timers = new Map(), handlers = new Map(), discovery = [], requests = [], sent = [];
  const wc = new EventEmitter(), win = new EventEmitter(), powerMonitor = new EventEmitter();
  const shellSession = {
    setPermissionRequestHandler(fn) { this.permissionRequest = fn; },
    setPermissionCheckHandler(fn) { this.permissionCheck = fn; },
    setDisplayMediaRequestHandler(fn, options) { this.display = fn; this.displayOptions = options; }
  };
  Object.assign(wc, {
    destroyed: false, url: ENTRY,
    mainFrame: {processId: 13, routingId: 8, url: ENTRY, detached: false},
    session: shellSession,
    isDestroyed() { return this.destroyed; },
    getURL() { if (this.destroyed) throw Error('WebContents destroyed'); return this.url; },
    send(...args) { if (this.destroyed) throw Error('WebContents destroyed'); sent.push(args); }
  });
  Object.assign(win, {destroyed: false, isDestroyed() { return this.destroyed; }, getMediaSourceId: () => 'window:77:0'});
  Object.defineProperty(win, 'webContents', {get() {
    if (destroyedGetter && this.destroyed) throw Error('BrowserWindow has been destroyed');
    return wc;
  }});
  const pairing = {
    starts: 0, stops: [], disposals: 0,
    state: () => ({available: true, status: 'idle', qrPayload: null, expiresAt: 0}),
    async start() { this.starts++; },
    stop(reason) { this.stops.push(reason); },
    dispose() { this.disposals++; }
  };
  const ipcMain = {
    handle(name, fn) { assert.equal(handlers.has(name), false, 'IPC ownership must be unique'); handlers.set(name, fn); },
    removeHandler(name) { handlers.delete(name); }
  };
  const electron = {powerMonitor, systemPreferences: {getMediaAccessStatus: () => 'granted'}, desktopCapturer: {
    async getSources(options) {
      requests.push(structuredClone(options));
      const item = discovery.length ? discovery.shift() : [source()];
      if (item instanceof Error) throw item;
      return await item;
    }
  }};
  const service = new PortService({electron, win, entry: ENTRY, platform, pairing,
    trusted(event) { if (!trustedFrame(event, win, ENTRY)) throw Error('Untrusted frame'); },
    isPrivate: () => privateMode, isClosing: () => closing,
    now: () => time, uuid: () => 'owned-' + (++nextId),
    setTimer(fn, delay) { const id = {value: ++nextTimer, unref() {}}; timers.set(id, {fn, at: time + delay}); return id; },
    clearTimer(id) { timers.delete(id); }
  });
  t.after(() => { win.destroyed = false; wc.destroyed = false; service.dispose(); });
  const permission = (kind = 'media', overrides = {}, owner = wc) => service.permissionAllowed(owner, kind,
    {isMainFrame: true, requestingUrl: ENTRY, mediaTypes: [], ...overrides});
  const request = (overrides = {}) => ({frame: wc.mainFrame, videoRequested: true,
    audioRequested: false, userGesture: true, ...overrides});
  const grant = async (overrides = {}) => {
    const calls = [];
    await service.displayRequest(request(overrides), value => calls.push(value));
    assert.equal(calls.length, 1, 'Every completed native request must settle exactly once');
    return calls[0];
  };
  const select = async () => { await service.listSources(); return service.selectSource(SOURCE_ID); };
  const live = async () => {
    const selected = await select();
    assert.ok(await grant());
    const args = {id: selected.session.id, captureId: selected.captureId, width: 1080, height: 1920};
    service.captureStarted(args);
    return args;
  };
  function advance(ms) {
    time += ms;
    for (;;) {
      const next = [...timers].filter(([, item]) => item.at <= time).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      timers.delete(next[0]); next[1].fn();
    }
  }
  return {service, wc, win, shellSession, powerMonitor, handlers, ipcMain, pairing,
    discovery, requests, sent, timers, permission, request, grant, select, live, advance,
    setPrivate: value => { privateMode = value; }, setClosing: value => { closing = value; }};
}

test('Port is available on Mac and Windows and pairing alone never claims a live stream or capture capability', async t => {
  const f = fixture(t);
  assert.deepEqual(f.service.snapshot().sessions, []);
  await f.service.command('pairing-start');
  assert.equal(f.pairing.starts, 1);
  assert.deepEqual(f.service.snapshot().sessions, []);
  assert.equal(f.requests.length, 0);
  const windows = fixture(t, {platform: 'win32'});
  assert.equal(windows.service.snapshot().available, true);
  await windows.service.command('pairing-start');
  assert.equal(windows.pairing.starts, 1);
  assert.deepEqual(windows.service.snapshot().sessions, []);
  assert.equal(windows.requests.length, 0, 'Pairing cannot grant Windows capture');
  for (const platform of ['linux']) {
    const other = fixture(t, {platform});
    assert.equal(other.service.snapshot().available, false);
    await assert.rejects(other.service.command('sources'), /доступен/);
    assert.equal(other.requests.length, 0);
  }
});

test('source discovery requests windows only, excludes Mouse and unsafe IDs, and never creates a grant', async t => {
  const f = fixture(t);
  f.discovery.push([source(), source('window:77:0'), source('screen:0:0'), source('window:1:2:3'),
    {...source('window:102:0'), thumbnail: {toDataURL: () => 'https://untrusted.invalid/thumbnail'}},
    {...source('window:103:0'), thumbnail: {toDataURL: () => 'data:image/png;base64,' + 'x'.repeat(300_000)}}]);
  const result = await f.service.listSources();
  assert.deepEqual(f.requests, [{types: ['window'], thumbnailSize: {width: 240, height: 160}, fetchWindowIcons: false}]);
  assert.deepEqual(result.sources.map(item => item.id), [SOURCE_ID, 'window:102:0', 'window:103:0']);
  assert.match(result.sources[0].thumbnailDataUrl, /^data:image\/png;base64,/);
  assert.equal(result.sources[1].thumbnailDataUrl, ''); assert.equal(result.sources[2].thumbnailDataUrl, '');
  assert.equal(result.permission, 'granted'); assert.equal(f.service.activeGrant(), null);
  assert.equal(f.service.descriptor(), null);
});

test('refresh and expiry revoke stale source choices before a new capture can start', async t => {
  const f = fixture(t);
  await f.service.listSources();
  f.discovery.push([source('window:202:0')]); await f.service.listSources();
  assert.throws(() => f.service.selectSource(SOURCE_ID), /Список окон изменился/);
  f.advance(SOURCE_TTL + 1);
  assert.throws(() => f.service.selectSource('window:202:0'), /Список окон изменился/);
  assert.equal(f.service.descriptor(), null); assert.equal(f.timers.size, 0);
});

test('Electron 44 media[] and 45 display video require a fresh exact shell main-frame grant', async t => {
  const f = fixture(t);
  assert.equal(f.permission(), false);
  await f.select();
  assert.equal(f.permission(), true);
  assert.equal(f.permission('display-capture', {mediaTypes: ['video']}), true);
  for (const [kind, details] of [['media', {mediaTypes: ['video']}], ['media', {mediaTypes: ['audio']}],
    ['media', {mediaTypes: ['audio', 'video']}], ['media', {mediaTypes: undefined}],
    ['display-capture', {mediaTypes: ['video', 'audio']}], ['notifications', {}]]) {
    assert.equal(f.permission(kind, details), false, JSON.stringify({kind, details}));
  }
  for (const details of [{isMainFrame: false}, {isMainFrame: undefined}, {requestingUrl: 'https://foreign.invalid/'},
    {requestingUrl: ENTRY + '?foreign'}, {requestingUrl: undefined}]) assert.equal(f.permission('media', details), false);
  assert.equal(f.permission('media', {}, {...f.wc}), false);
  f.wc.url = 'file:///foreign.html'; assert.equal(f.permission(), false); f.wc.url = ENTRY;
  f.advance(GRANT_TTL + 1); assert.equal(f.permission(), false);
});

test('installed IPC calls retain actual trusted-frame validation and deny missing or foreign callers', async t => {
  const f = fixture(t); f.service.install(f.ipcMain);
  const invoke = f.handlers.get('mouse:port');
  const valid = {sender: f.wc, senderFrame: {...f.wc.mainFrame}};
  assert.deepEqual(await invoke(valid, 'state'), f.service.snapshot());
  for (const event of [{...valid, sender: {}}, {...valid, senderFrame: null},
    {...valid, senderFrame: {...valid.senderFrame, routingId: 99}},
    {...valid, senderFrame: {...valid.senderFrame, detached: true}},
    {...valid, senderFrame: {...valid.senderFrame, url: 'file:///foreign.html'}}]) {
    assert.throws(() => invoke(event, 'sources'), /Untrusted frame/);
  }
  await assert.rejects(invoke(valid, 'sources', []), /Недействительный/);
  assert.deepEqual(f.shellSession.displayOptions, {useSystemPicker: false});
  await f.select();
  let allowed;
  f.shellSession.permissionRequest(f.wc, 'media', value => { allowed = value; },
    {isMainFrame: true, requestingUrl: ENTRY, mediaTypes: []});
  assert.equal(allowed, true);
  // PermissionCheck uses singular mediaType in Electron 44; denying that
  // preflight lets the subsequent request carry its precise mediaTypes list.
  assert.equal(f.shellSession.permissionCheck(f.wc, 'media', 'file://',
    {isMainFrame: true, requestingUrl: ENTRY, mediaType: 'unknown'}), false);
  assert.equal(f.shellSession.permissionCheck(f.wc, 'media', 'file://',
    {isMainFrame: true, requestingUrl: ENTRY, mediaType: 'video'}), false);
});

test('display capture rejects wrong frames, missing user gesture, audio and non-video without discovery', async t => {
  const f = fixture(t); await f.select();
  const discovered = f.requests.length;
  for (const overrides of [{frame: null}, {frame: {...f.wc.mainFrame}}, {userGesture: false},
    {audioRequested: true}, {videoRequested: false}]) assert.equal(await f.grant(overrides), null);
  assert.equal(f.requests.length, discovered);
  assert.equal(f.permission(), true, 'Rejected callers cannot consume the owner grant');
  assert.deepEqual(await f.grant(), {video: {id: SOURCE_ID, name: 'Owned receiver'}});
  assert.deepEqual(f.requests.at(-1), {types: ['window'], thumbnailSize: {width: 0, height: 0}, fetchWindowIcons: false});
  assert.equal(f.permission(), false);
});

test('a concurrent second capture cannot reuse the selection while native discovery is pending', async t => {
  const f = fixture(t); await f.select();
  const wait = deferred(); f.discovery.push(wait.promise);
  const calls = [], first = f.service.displayRequest(f.request(), value => calls.push(value));
  assert.equal(f.permission(), false);
  assert.equal(await f.grant(), null);
  assert.equal(f.requests.length, 2);
  wait.resolve([source(SOURCE_ID, 'Current receiver title')]); await first;
  assert.deepEqual(calls, [{video: {id: SOURCE_ID, name: 'Current receiver title'}}]);
});

test('disconnect settles Chromium immediately while native source discovery remains pending', async t => {
  const f = fixture(t); await f.select();
  const wait = deferred(); f.discovery.push(wait.promise); const calls = [];
  const pending = f.service.displayRequest(f.request(), value => calls.push(value));
  try {
    assert.deepEqual(calls, []);
    await f.service.command('disconnect');
    assert.deepEqual(calls, [null], 'Cancellation must not wait for the native discovery promise');
  } finally {
    wait.resolve([source()]); await pending;
  }
  assert.deepEqual(calls, [null], 'A late native result cannot invoke completion twice');
});

test('selected window must still exist in fresh native discovery; no first-window fallback is granted', async t => {
  const f = fixture(t); const selected = await f.select();
  f.discovery.push([source('window:999:0')]);
  assert.equal(await f.grant(), null);
  assert.throws(() => f.service.captureStarted({id: selected.session.id, captureId: selected.captureId,
    width: 1080, height: 1920}), /изменился/);
  assert.equal(f.service.snapshot().sessions[0].status, 'connecting');
});

test('native discovery error settles denial and never supplies a source', async t => {
  const f = fixture(t); await f.select(); f.discovery.push(Error('Owned capture failure'));
  assert.equal(await f.grant(), null);
  assert.equal(f.permission(), false);
});

test('a callback exception cannot invoke the native completion twice', async t => {
  const f = fixture(t); await f.select(); let calls = 0;
  const failure = Error('Owned native callback no longer usable');
  await f.service.displayRequest(f.request(), () => { calls++; throw failure; })
    .catch(error => assert.equal(error, failure));
  assert.equal(calls, 1);
});

test('a detached requesting main frame cannot receive a window grant', async t => {
  const f = fixture(t); await f.select();
  const wait = deferred(); f.discovery.push(wait.promise); const pending = f.grant();
  f.wc.mainFrame.detached = true;
  wait.resolve([source()]);
  assert.equal(await pending, null);
});

test('pending window discovery cannot restore source choices after disconnect, privacy or closing', async t => {
  for (const reason of ['disconnect', 'private', 'closing']) {
    const f = fixture(t), wait = deferred(); f.discovery.push(wait.promise);
    const pending = f.service.listSources();
    if (reason === 'disconnect') f.service.invalidate(reason);
    if (reason === 'private') f.setPrivate(true);
    if (reason === 'closing') f.setClosing(true);
    wait.resolve([source()]); await assert.rejects(pending, /отменён/);
    assert.equal(f.service.sources.size, 0);
    assert.equal(f.service.activeGrant(), null);
  }
});

test('pending capture callback is denied after stop, privacy, main navigation, lock, suspension or expiry', async t => {
  for (const reason of ['stop', 'private', 'navigation', 'lock-screen', 'suspend', 'expiry', 'renderer-gone']) {
    const f = fixture(t); f.service.install(f.ipcMain); await f.select();
    const wait = deferred(); f.discovery.push(wait.promise); const calls = [];
    const pending = f.service.displayRequest(f.request(), value => calls.push(value));
    if (reason === 'stop') f.service.invalidate('disconnected');
    if (reason === 'private') f.setPrivate(true);
    if (reason === 'navigation') f.wc.emit('did-start-navigation', {}, 'file:///other.html', false, true);
    if (reason === 'lock-screen' || reason === 'suspend') f.powerMonitor.emit(reason);
    if (reason === 'expiry') f.advance(GRANT_TTL + 1);
    if (reason === 'renderer-gone') f.wc.emit('render-process-gone', {}, {reason: 'crashed'});
    wait.resolve([source()]); await pending;
    assert.deepEqual(calls, [null], reason);
    assert.equal(f.service.activeGrant(), null, reason);
  }
});

test('stale first capture cannot displace an explicit newer selection or end its session', async t => {
  const f = fixture(t); const old = await f.select(), wait = deferred(); f.discovery.push(wait.promise);
  const pending = f.grant();
  const current = f.service.selectSource(SOURCE_ID);
  wait.resolve([source()]); assert.equal(await pending, null);
  assert.deepEqual(f.service.captureEnded({id: old.session.id, captureId: old.captureId}), {ok: false, stale: true});
  assert.equal(f.service.snapshot().sessions[0].captureId, current.captureId);
  assert.ok(await f.grant());
});

test('first frame requires granted current capture and real positive dimensions; timeout remains an error', async t => {
  const f = fixture(t); const selected = await f.select();
  const args = {id: selected.session.id, captureId: selected.captureId, width: 1080, height: 1920};
  assert.throws(() => f.service.captureStarted(args), /изменился/);
  assert.ok(await f.grant());
  for (const bad of [{width: 0}, {height: -1}, {width: NaN}, {height: 1.5}, {width: 32769}, {captureId: 'foreign'}]) {
    assert.throws(() => f.service.captureStarted({...args, ...bad}), /изменился/);
  }
  assert.equal(f.service.snapshot().sessions[0].status, 'connecting');
  f.advance(FIRST_FRAME_TTL);
  const timedOut = f.service.snapshot().sessions[0];
  assert.equal(timedOut.status, 'error'); assert.match(timedOut.message, /не передало видеокадры/);
  assert.deepEqual(timedOut.stats, {fps: null, width: null, height: null, rttMs: null});
  assert.equal(timedOut.captureId, ''); assert.equal(f.timers.size, 0);
  assert.throws(() => f.service.captureStarted(args), /изменился/);
});

test('live measurements preserve unknown RTT and disabled phone capabilities without tab-change events', async t => {
  const f = fixture(t), args = await f.live(), before = f.sent.length;
  let changed = 0; f.service.on('change', () => { changed++; });
  assert.deepEqual(f.service.captureStats({...args, fps: 29.97, rttMs: 1}), {ok: true});
  const state = f.service.snapshot().sessions[0];
  assert.equal(state.status, 'live');
  assert.deepEqual(state.stats, {fps: 29.97, width: 1080, height: 1920, rttMs: null});
  assert.deepEqual(state.capabilities, {video: true, input: false, notifications: false,
    clipboard: false, files: false, links: false, ai: false});
  assert.equal(state.notificationCount, 0); assert.equal(changed, 0); assert.equal(f.sent.length, before);
  assert.equal(f.timers.size, 0);
  f.advance(FIRST_FRAME_TTL + 1); assert.equal(f.service.snapshot().sessions[0].status, 'live');
  for (const fps of [-1, Infinity, NaN, '30', 241]) assert.throws(() => f.service.captureStats({...args, fps}), /Недействительные/);
  assert.deepEqual(f.service.captureStats({...args, fps: null}), {ok: true});
  state.capabilities.input = true; state.stats.rttMs = 4;
  assert.equal(f.service.snapshot().sessions[0].capabilities.input, false);
  assert.equal(f.service.snapshot().sessions[0].stats.rttMs, null);
});

test('ended capture clears source, metrics and grant exactly once and cannot implicitly restart', async t => {
  const f = fixture(t), args = await f.live();
  assert.deepEqual(f.service.captureEnded(args), {ok: true});
  assert.deepEqual(f.service.captureEnded(args), {ok: false, stale: true});
  const ended = f.service.snapshot().sessions[0];
  assert.equal(ended.status, 'stopped'); assert.equal(ended.sourceName, ''); assert.equal(ended.captureId, '');
  assert.deepEqual(ended.stats, {fps: null, width: null, height: null, rttMs: null});
  assert.deepEqual(f.pairing.stops, ['ended']);
  assert.equal(f.service.activeGrant(), null); assert.equal(await f.grant(), null);
  f.service.closeSession(); assert.equal(f.service.descriptor(), null);
  assert.deepEqual(f.service.snapshot().sessions, []);
});

test('lock hides private state, stops pending work and unlocking does not restart capture or pairing', async t => {
  const f = fixture(t); f.service.install(f.ipcMain); await f.live();
  f.powerMonitor.emit('lock-screen');
  assert.deepEqual(f.service.snapshot().sessions, []);
  assert.equal(f.service.snapshot().pairing.qrPayload, null);
  assert.equal(f.service.snapshot().pairing.available, false);
  await assert.rejects(f.service.command('sources'), /доступен/);
  const discoveries = f.requests.length;
  f.powerMonitor.emit('suspend'); f.powerMonitor.emit('resume');
  assert.equal(f.service.snapshot().locked, true, 'Resume is not screen unlock');
  assert.deepEqual(f.service.snapshot().sessions, []);
  await assert.rejects(f.service.command('sources'), /доступен/);
  f.powerMonitor.emit('unlock-screen');
  assert.equal(f.service.snapshot().sessions[0].status, 'stopped');
  assert.equal(f.requests.length, discoveries); assert.equal(f.pairing.starts, 0);
  assert.equal(f.service.activeGrant(), null);
});

test('subframe navigation and in-page shell navigation do not terminate an unrelated live capture', async t => {
  const f = fixture(t); f.service.install(f.ipcMain); await f.live();
  f.wc.emit('did-start-navigation', {}, 'https://subframe.invalid/', false, false);
  f.wc.emit('did-start-navigation', {}, ENTRY + '#pane', true, true);
  assert.equal(f.service.snapshot().sessions[0].status, 'live');
  assert.deepEqual(f.pairing.stops, []);
});

test('dispose removes IPC ownership and listeners, restores deny handlers and settles pending discovery', async t => {
  const f = fixture(t); f.service.install(f.ipcMain); await f.select();
  const wait = deferred(); f.discovery.push(wait.promise); const pending = f.grant();
  f.service.dispose(); f.service.dispose();
  wait.resolve([source()]); assert.equal(await pending, null);
  assert.equal(f.handlers.has('mouse:port'), false);
  assert.equal(f.shellSession.display, null);
  let permission; f.shellSession.permissionRequest(f.wc, 'media', value => { permission = value; }, {});
  assert.equal(permission, false); assert.equal(f.shellSession.permissionCheck(), false);
  for (const event of ['lock-screen', 'unlock-screen', 'suspend', 'resume']) assert.equal(f.powerMonitor.listenerCount(event), 0);
  for (const event of ['did-start-navigation', 'render-process-gone']) assert.equal(f.wc.listenerCount(event), 0);
  assert.equal(f.win.listenerCount('closed'), 0); assert.equal(f.timers.size, 0);
  assert.equal(f.pairing.disposals, 1); assert.equal(f.service.descriptor(), null);
  assert.equal(f.service.snapshot().available, false);
});

test('window-closed cleanup never dereferences BrowserWindow.webContents after destruction', async t => {
  const f = fixture(t, {destroyedGetter: true}); f.service.install(f.ipcMain); await f.select();
  f.win.destroyed = true; f.wc.destroyed = true;
  assert.doesNotThrow(() => f.win.emit('closed'));
  assert.equal(f.service.disposed, true); assert.equal(f.handlers.has('mouse:port'), false);
  assert.equal(f.wc.listenerCount('render-process-gone'), 0); assert.equal(f.pairing.disposals, 1);
});
