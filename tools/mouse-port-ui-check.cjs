'use strict';

// Run shipped Port UI/CSS in real Chromium with an owned IPC fixture and an
// animated canvas MediaStream. This does not assert macOS TCC/phone delivery.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
// Usage: PLAYWRIGHT_EXECUTABLE=/path/to/chromium MOUSE_PORT_UI_OUTPUT=/tmp/port-ui
// node tools/mouse-port-ui-check.cjs (MOUSE_PORT_UI_MODE=all|followup|cancel|design|integration).
const playwrightModule = process.env.PLAYWRIGHT_MODULE || (process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES
  ? path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'playwright') : 'playwright');
const {chromium} = require(playwrightModule);
const root = path.resolve(__dirname, '../desktop/mouse');
const output = path.resolve(process.env.MOUSE_PORT_UI_OUTPUT || 'mouse-port-ui-evidence');
const mode = process.env.MOUSE_PORT_UI_MODE || 'all';
assert.ok(['all', 'followup', 'cancel', 'design', 'integration'].includes(mode), 'Unknown Port UI mode');
fs.mkdirSync(output, {recursive: true});

const fixtureScript = String.raw`
(() => {
  const clone = value => structuredClone(value);
  const listeners = new Set(), calls = [], streams = [], captures = [], activations = [];
  let count = 0, language = 'ru', captureMode = 'live', selectMode = 'live', pairingMode = 'live';
  let captureResolve = null, selectResolve = null, pairingResolve = null;
  let state = {available: true, private: false, locked: false, sessions: [], pairing: {
    available: false, status: 'unavailable', qrPayload: null, expiresAt: 0,
    message: 'Owned local UI fixture; no ADB transport is active.'
  }};
  const push = value => { state = clone(value); for (const listener of listeners) listener(clone(state)); };
  const stage = document.querySelector('#stage'), template = document.querySelector('#pane-template');
  stage.style.cssText = 'display:grid;grid-template-columns:1fr 1fr 380px;grid-template-rows:1fr;gap:10px;padding:10px;height:100%;position:relative';
  const slots = [];
  for (let i = 0; i < 3; i++) {
    const pane = template.content.firstElementChild.cloneNode(true); pane.dataset.pane = 'p' + (i + 1);
    pane.style.cssText = 'position:relative;min-width:0;min-height:0;height:100%';
    pane.querySelector('.pane-title').textContent = i === 2 ? 'Port' : i === 0 ? 'Рабочие заметки' : 'Страница проекта';
    const slot = pane.querySelector('.page-slot'); slot.style.position = 'relative';
    if (i < 2) {
      slot.replaceChildren(); const card = document.createElement('div');
      card.style.cssText = 'padding:28px;color:var(--text);font:14px/1.8 system-ui;background:var(--panel);height:100%';
      const title = document.createElement('h2'); title.textContent = i === 0 ? 'Рабочее пространство' : 'Материалы проекта';
      const label = document.createElement('p'); label.textContent = 'Соседняя панель · локальный макет для проверки размещения';
      card.append(title, label);
      for (let n = 0; n < 6; n++) { const line = document.createElement('div'); line.style.cssText = 'height:10px;margin:20px 0;border-radius:5px;background:var(--line);width:' + (n % 2 ? '70%' : '95%'); card.append(line); }
      slot.append(card);
    }
    stage.append(pane); slots.push(slot);
  }
  document.documentElement.dataset.mouseReady = 'true';
  document.documentElement.dataset.theme = 'light';
  const media = () => {
    const canvas = document.createElement('canvas'); canvas.width = 360; canvas.height = 640;
    const ctx = canvas.getContext('2d'); let frame = 0;
    const draw = () => {
      frame++; ctx.fillStyle = '#14362f'; ctx.fillRect(0, 0, 360, 640);
      ctx.fillStyle = '#79e2b6'; ctx.fillRect(25 + frame % 190, 170, 100, 100);
      ctx.fillStyle = '#e3fff1'; ctx.font = 'bold 24px sans-serif'; ctx.fillText('OWNED VIDEO TEST', 32, 84);
      ctx.font = '18px sans-serif'; ctx.fillText('Canvas MediaStream fixture', 32, 122);
      ctx.fillText('Frame ' + frame, 32, 330); ctx.fillText('360 × 640', 32, 370);
      ctx.fillText('No phone / macOS capture', 32, 520);
    };
    draw(); const timer = setInterval(draw, 30), stream = canvas.captureStream(30);
    const track = stream.getVideoTracks()[0], nativeStop = track.stop.bind(track), record = {stream, track, stops: 0, timer};
    track.stop = () => { record.stops++; clearInterval(timer); nativeStop(); };
    streams.push(record); return stream;
  };
  const N = {
    platform: 'darwin',
    onPort(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    async port(action, args = {}) {
      calls.push({action, args: clone(args), userActive: navigator.userActivation.isActive});
      if (action === 'state') return clone(state);
      if (action === 'pairing-check') {
        const oldState = clone(state);
        if (pairingMode === 'deferred') return await new Promise(resolve => { pairingResolve = () => resolve(oldState); });
        return oldState;
      }
      if (action === 'sources') return {permission: 'granted', sources: [{id: 'window:101:0', name: 'Owned receiver window', thumbnailDataUrl: ''}]};
      if (action === 'select-source') {
        const session = {id: 'port-owned', captureId: 'capture-' + (++count), title: 'Port', sourceName: 'Owned receiver window',
          status: 'connecting', capabilities: {video: true, input: false, notifications: false}, stats: {fps: null, width: null, height: null, rttMs: null}};
        push({...state, sessions: [session]});
        const result = {session: clone(session), captureId: session.captureId};
        if (selectMode === 'deferred') return await new Promise(resolve => { selectResolve = () => resolve(result); });
        return result;
      }
      if (action === 'capture-started') {
        const current = state.sessions.find(item => item.id === args.id && item.captureId === args.captureId);
        if (!current || state.private || state.locked) throw Error('Owned native stale capture rejection');
        push({...state, sessions: state.sessions.map(item => item === current ? {...item, status: 'live'} : item)});
        return {ok: true};
      }
      if (action === 'capture-stats') return {ok: true};
      if (action === 'capture-ended') {
        const current = state.sessions.find(item => item.id === args.id && item.captureId === args.captureId);
        if (current) push({...state, sessions: state.sessions.map(item => item === current ? {...item, status: 'stopped', captureId: ''} : item)});
        return {ok: !!current};
      }
      if (action === 'disconnect') { push({...state, sessions: []}); return clone(state); }
      if (action === 'pairing-stop') { push({...state, pairing: {...state.pairing, status: 'stopped', qrPayload: null, expiresAt: 0}}); return clone(state); }
      if (action === 'pairing-start') { push({...state, pairing: {available: true, status: 'awaiting',
        qrPayload: 'WIFI:T:ADB;S:owned-ui-fixture;P:synthetic-code;;', expiresAt: Date.now() + 60_000}}); return clone(state); }
      throw Error('Unexpected owned native action: ' + action);
    }
  };
  const item = () => ({id: 'port-owned', portId: 'port-owned', title: 'Port', internal: true});
  let ui;
  ui = createMousePortUI({N, locale: () => language, document,
    activate: async id => { activations.push(id); ui.mount([{slot: slots[2], item: item()}]); },
    hide: async () => ui.mount([]),
    mediaDevices: {getDisplayMedia(options) {
      captures.push({options: clone(options), userActive: navigator.userActivation.isActive});
      if (captureMode === 'denied') return Promise.reject(new DOMException('Owned capture denied', 'NotAllowedError'));
      if (captureMode === 'deferred') return new Promise(resolve => { captureResolve = () => resolve(media()); });
      return Promise.resolve(media());
    }}
  });
  window.fixture = {ui, calls, streams, captures, activations, slots, N,
    get state() { return clone(state); }, push,
    setCaptureMode(value) { captureMode = value; }, setSelectMode(value) { selectMode = value; },
    setPairingMode(value) { pairingMode = value; },
    resolveCapture() { const resolve = captureResolve; captureResolve = null; resolve?.(); },
    resolveSelect() { const resolve = selectResolve; selectResolve = null; resolve?.(); },
    resolvePairing() { const resolve = pairingResolve; pairingResolve = null; resolve?.(); },
    get pendingCapture() { return !!captureResolve; }, get pendingSelect() { return !!selectResolve; },
    get pendingPairing() { return !!pairingResolve; },
    setLocale(value) { language = value; document.documentElement.lang = value; return ui.sync(clone(state)); },
    park() { ui.mount([]); }, mount(index = 2) { ui.mount([{slot: slots[index], item: item()}]); },
    async cleanup() { await ui.destroy(); for (const entry of streams) { clearInterval(entry.timer); if (entry.track.readyState !== 'ended') entry.track.stop(); } }
  };
})();
`;
const sourceHTML = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const html = sourceHTML.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace('</body>',
  '<script src="port-vendor/qrcodegen.js"></script><script src="port-session.js"></script><script src="port-ui.js"></script><script src="fixture.js"></script></body>');
const integrationHTML = sourceHTML.replace('<script src="ai-icons.js">',
  '<script src="integration-fixture.js"></script><script src="ai-icons.js">');
const integrationScript = String.raw`
(() => {
  const events = new Map(), calls = [], layouts = [], streams = [], mediaRequests = [];
  let revision = 1, captureNumber = 0;
  let port = {available: true, private: false, locked: false, sessions: [], pairing: {
    available: false, status: 'unavailable', qrPayload: null, expiresAt: 0, message: 'Owned integration fixture; no ADB transport.'}};
  const emit = (name, value) => { for (const fn of events.get(name) || []) fn(structuredClone(value)); };
  const browserState = () => {
    const tabs = port.sessions.map(item => ({id: item.id, portId: item.id, lane: 'main', url: 'mouse://port', title: 'Порт',
      internal: true, loading: false, back: false, forward: false, favicon: '', portStatus: item.status}));
    return {tabs, providers: [], project: 'mouse', desktopId: 'desk3', snapshot: {epoch: 'owned-port-integration', revision},
      desktops: {active: 'desk3', items: [{id: 'desk3', name: 'Рабочий стол', mode: '', count: tabs.length,
        paneCount: tabs.length, hiddenCount: 0, tabs, unread: 0, tree: {id: 'p1'}, slots: {},
        aiOpen: false, aiId: '', history: {back: false, forward: false, entries: []}}]}};
  };
  const push = () => { revision++; emit('onPort', port); emit('onState', browserState()); };
  const home = {preferences: {background: 'plain', showRecent: false}, bookmarks: {items: [], total: 0}, recent: [],
    search: {engine: 'google', name: 'Google', engines: [{id: 'google', name: 'Google'}]}};
  const methods = {
    platform: 'darwin', arch: 'arm64', version: '6.0.46', test: true,
    init: async () => ({privateMode: false, state: browserState(), preferences: {desktopId: 'desk3', tree: {id: 'p1'}, slots: {}, theme: 'light', locale: 'ru'}}),
    chrome: async () => ({fullscreen: false, inset: 0}), settings: async () => ({blockAds: false}),
    theme: async () => true, appearance: async () => true, save: async value => { calls.push({method: 'save', value}); return true; },
    start: async () => structuredClone(home), globalCapture: async () => ({enabled: false, registered: false, pickerAvailable: false, permission: 'not-determined'}),
    zoom: async () => ({factor: 1}), progress: async () => ({tasks: []}),
    desktopGesture: async () => ({supported: false, learned: false}), overlay: async value => { calls.push({method: 'overlay', value}); return true; },
    inputLanguage: async () => ({available: false, layouts: [], currentId: '', currentName: ''}),
    update: async () => ({phase: 'idle', currentVersion: '6.0.46'}), archive: async () => ({enabled: false, count: 0}),
    library: async () => ({items: [], total: 0, downloads: []}), extensions: async () => [],
    adBlockState: async () => ({enabled: false, phase: 'off', lists: 0, rules: 0}),
    adBlockExceptions: async () => ({sites: []}), adBlockSubscriptions: async () => ({lists: []}),
    documents: async () => ({documents: [], items: []}), window: async () => true,
    favicon: async () => '', aiIcon: async () => '', address: async () => [],
    browser: async (action, args = {}) => {
      calls.push({method: 'browser', action, args});
      if (action === 'layout') { layouts.push(structuredClone(args)); return true; }
      if (action === 'close' && args.id === 'port-owned') { port = {...port, sessions: []}; push(); }
      return browserState();
    },
    desktops: async action => action === 'state' ? browserState().desktops : browserState(),
    port: async (action, args = {}) => {
      calls.push({method: 'port', action, args, userActive: navigator.userActivation.isActive});
      if (action === 'state' || action === 'pairing-check') return structuredClone(port);
      if (action === 'sources') return {permission: 'granted', sources: [{id: 'window:101:0', name: 'Owned receiver window', thumbnailDataUrl: ''}]};
      if (action === 'select-source') {
        const session = {id: 'port-owned', captureId: 'owned-' + (++captureNumber), title: 'Порт', sourceName: 'Owned receiver window',
          status: 'connecting', capabilities: {video: true, input: false, notifications: false}, stats: {width: null, height: null, fps: null, rttMs: null}};
        port = {...port, sessions: [session]}; push(); return {session: structuredClone(session), captureId: session.captureId};
      }
      if (action === 'capture-started') {
        if (!port.sessions.some(item => item.id === args.id && item.captureId === args.captureId)) throw Error('Owned stale capture');
        port = {...port, sessions: port.sessions.map(item => ({...item, status: 'live'}))}; push(); return {ok: true};
      }
      if (action === 'capture-stats') return {ok: true};
      if (action === 'capture-ended') {
        const current = port.sessions.some(item => item.id === args.id && item.captureId === args.captureId);
        if (current) { port = {...port, sessions: port.sessions.map(item => ({...item, status: 'stopped', captureId: ''}))}; push(); }
        return {ok: current};
      }
      if (action === 'disconnect') { port = {...port, sessions: []}; push(); return structuredClone(port); }
      if (action === 'pairing-stop') return structuredClone(port);
      throw Error('Unexpected owned Port action: ' + action);
    }
  };
  window.MouseNative = new Proxy(methods, {get(target, key) {
    if (typeof key === 'string' && /^on[A-Z]/.test(key)) return fn => {
      const set = events.get(key) || new Set(); set.add(fn); events.set(key, set); return () => set.delete(fn);
    };
    return target[key];
  }});
  Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', {configurable: true, value: async options => {
    mediaRequests.push(structuredClone(options));
    const canvas = document.createElement('canvas'); canvas.width = 360; canvas.height = 640;
    const ctx = canvas.getContext('2d'); let frame = 0;
    const draw = () => { frame++; ctx.fillStyle = '#14362f'; ctx.fillRect(0, 0, 360, 640); ctx.fillStyle = '#8ee8c1';
      ctx.fillRect(30 + frame % 160, 180, 100, 100); ctx.font = '22px sans-serif'; ctx.fillText('OWNED INTEGRATION', 20, 80); ctx.fillText('Frame ' + frame, 20, 420); };
    draw(); const timer = setInterval(draw, 30), stream = canvas.captureStream(30), track = stream.getVideoTracks()[0];
    const stop = track.stop.bind(track), record = {track, stream, stops: 0};
    track.stop = () => { record.stops++; clearInterval(timer); stop(); }; streams.push(record); return stream;
  }});
  window.integration = {calls, layouts, streams, mediaRequests, browserState};
})();
`;
const reports = [];
const server = http.createServer((req, res) => {
  const name = new URL(req.url, 'http://127.0.0.1').pathname;
  if (name === '/' || name === '/fixture.html') { res.setHeader('Content-Type', 'text/html'); res.end(html); return; }
  if (name === '/fixture.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(fixtureScript); return; }
  if (name === '/integration.html') { res.setHeader('Content-Type', 'text/html'); res.end(integrationHTML); return; }
  if (name === '/integration-fixture.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(integrationScript); return; }
  const file = path.resolve(root, '.' + name);
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  try { res.setHeader('Content-Type', ({'.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png'})[path.extname(file)] || 'application/octet-stream'); res.end(fs.readFileSync(file)); }
  catch { res.writeHead(404); res.end(); }
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({executablePath: process.env.PLAYWRIGHT_EXECUTABLE || undefined, headless: true, chromiumSandbox: true});
  const page = await browser.newPage({viewport: {width: 1440, height: 960}, deviceScaleFactor: 1});
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
  async function fresh() { await page.goto(origin + '/fixture.html'); await page.waitForFunction(() => window.fixture); }
  async function open() { await page.locator('#port-button').click(); await page.waitForFunction(() => document.querySelector('#port-dialog')?.open); await page.locator('.port-source-choice').waitFor(); }
  async function screenshot(name) { await page.screenshot({path: path.join(output, name)}); }
  async function record(name, details) { reports.push({name, pass: true, ...details}); console.log('PORT_UI_PASS ' + name); }
  try {
    if (mode === 'integration') {
      await page.goto(origin + '/integration.html');
      await page.waitForFunction(() => ['true', 'error'].includes(document.documentElement.dataset.mouseReady), undefined, {timeout: 15000});
      assert.equal(await page.evaluate(() => document.documentElement.dataset.mouseReady), 'true');
      assert.equal(await page.evaluate(() => !!window.MouseTest?.portUI), true);
      await page.locator('#port-button').click(); await page.locator('.port-source-choice').waitFor();
      assert.equal(await page.evaluate(() => integration.calls.some(item => item.method === 'overlay' && item.value.blocked)), true);
      await page.locator('.port-source-choice').click();
      await page.waitForFunction(() => MouseTest.portUI.sessions.get('port-owned')?.status === 'live');
      await page.waitForFunction(() => document.querySelector('.page-slot .port-video')?.videoWidth === 360);
      await page.evaluate(() => { window.fullVideo = MouseTest.portUI.sessions.get('port-owned').video; window.fullTrack = integration.streams[0].track; });
      assert.equal(await page.evaluate(() => Object.values(MouseTest.model.slots).includes('port-owned')), true);
      assert.equal(await page.evaluate(() => integration.layouts.some(item => item.panels?.some(panel => panel.id === 'port-owned'))), false);
      await page.locator('.port-hide').click();
      await page.waitForFunction(() => !Object.values(MouseTest.model.slots).includes('port-owned'));
      assert.equal(await page.evaluate(() => fullVideo.closest('.port-parking') !== null && fullTrack.readyState === 'live'), true);
      await page.locator('#port-button').click(); await page.locator('.port-session-show').click();
      await page.waitForFunction(() => Object.values(MouseTest.model.slots).includes('port-owned'));
      await page.evaluate(() => MouseTest.renderTree());
      assert.equal(await page.evaluate(() => MouseTest.portUI.sessions.get('port-owned').video === fullVideo && fullTrack.readyState === 'live'), true);
      assert.equal(await page.evaluate(() => integration.mediaRequests.length), 1);
      await screenshot('port-actual-shell-live.png');
      await page.locator('.tab-item[data-tab="port-owned"]').hover();
      await page.locator('.tab-item[data-tab="port-owned"] .tab-close').click();
      await page.waitForFunction(() => fullTrack.readyState === 'ended');
      assert.equal(await page.evaluate(() => MouseTest.portUI.sessions.records.size), 0);
      assert.deepEqual(errors, []);
      const summary = {pass: true, browser: browser.version(), sandbox: true, fixture: 'unchanged shipped Mouse index/scripts/browser.js; owned Native IPC and synthetic canvas media',
        scenarios: ['shell-init', 'footer-Port-modal-native-overlay-contract', 'select-place-live-in-grid', 'internal-Port-excluded-from-native-panels',
          'actual-hide-in-tray', 'actual-show-existing-session', 'renderTree-retains-video-and-track', 'actual-tab-close-stops-track'],
        actualMacCaptureVerified: false, pageErrors: errors,
        hashes: Object.fromEntries(['browser.js', 'port-ui.js', 'port-session.js', 'port.css'].map(name => [name, crypto.createHash('sha256').update(fs.readFileSync(path.join(root, name))).digest('hex')]))};
      fs.writeFileSync(path.join(output, 'summary-integration.json'), JSON.stringify(summary, null, 2) + '\n');
      console.log('PORT_UI_ACTUAL_SHELL_INTEGRATION_PASS ' + summary.scenarios.length); return;
    }
    if (mode === 'cancel') {
      await fresh(); await open(); await page.evaluate(() => fixture.setSelectMode('deferred'));
      await page.locator('.port-source-choice').click(); await page.waitForFunction(() => fixture.pendingSelect);
      await page.locator('.port-close').click(); await page.evaluate(() => fixture.resolveSelect());
      await page.waitForFunction(() => fixture.calls.some(item => item.action === 'capture-ended'));
      assert.equal(await page.evaluate(() => fixture.captures.length), 0);
      assert.equal(await page.evaluate(() => fixture.activations.length), 0);
      await record('menu-close-before-selection-reply-never-requests-media', {});
      await fresh(); await open(); await page.evaluate(() => fixture.setCaptureMode('deferred'));
      await page.locator('.port-source-choice').click(); await page.waitForFunction(() => fixture.pendingCapture);
      await page.locator('.port-close').click(); await page.evaluate(() => fixture.resolveCapture());
      await page.waitForFunction(() => fixture.streams.length && fixture.streams[0].track.readyState === 'ended');
      assert.equal(await page.evaluate(() => fixture.activations.length), 0);
      assert.equal(await page.evaluate(() => fixture.ui.sessions.records.size), 0);
      await record('menu-close-before-MediaStream-stops-late-track-without-placing', {});
      await fresh(); await open(); await page.locator('.port-source-choice').click();
      await page.waitForFunction(() => fixture.ui.sessions.get('port-owned')?.status === 'live');
      await page.evaluate(() => { window.keptVideo = fixture.ui.sessions.get('port-owned').video; window.keptTrack = fixture.streams[0].track; });
      await open(); await page.locator('.port-close').click();
      await page.evaluate(() => new Promise(requestAnimationFrame));
      assert.equal(await page.evaluate(() => fixture.ui.sessions.get('port-owned')?.video === keptVideo && keptTrack.readyState === 'live'), true);
      assert.equal(await page.evaluate(() => fixture.captures.length), 1);
      assert.equal(await page.evaluate(() => fixture.streams[0].stops), 0);
      await record('closing-menu-after-connection-preserves-live-video-and-track', {});
      assert.deepEqual(errors, []);
      fs.writeFileSync(path.join(output, 'summary-cancel.json'), JSON.stringify({pass: true, browser: browser.version(), sandbox: true,
        scope: 'targeted pending-selection/pending-media menu cancellation and live-session retention',
        reports, uiSHA256: crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'port-ui.js'))).digest('hex'), pageErrors: errors}, null, 2) + '\n');
      console.log('PORT_UI_CANCEL_REVIEW_PASS ' + reports.length); return;
    }
    if (mode === 'design') {
      await fresh(); await open();
      await page.evaluate(() => fixture.push({...fixture.state, pairing: {available: true, status: 'awaiting',
        qrPayload: 'WIFI:T:ADB;S:studio-0123456789abcdef0123456789abcdef;P:0123456789abcdef0123456789abcdef0123456789abcdef;;', expiresAt: Date.now() + 60_000,
        message: 'Тестовый QR — предпросмотр подключения. Устройство не сопряжено.'}}));
      await page.locator('.port-qr canvas').waitFor();
      assert.equal(await page.evaluate(() => fixture.captures.length), 0);
      assert.deepEqual(await page.evaluate(() => fixture.state.sessions), []);
      const bitmap = () => page.locator('.port-qr canvas').evaluate(node => {
        const data = node.getContext('2d').getImageData(0, 0, node.width, node.height).data;
        let dark = 0; for (let i = 0; i < data.length; i += 4) if (data[i] < 64 && data[i + 1] < 64 && data[i + 2] < 64 && data[i + 3] > 200) dark++;
        const style = getComputedStyle(node), rect = node.getBoundingClientRect();
        return {darkPixels: dark, width: node.width, height: node.height, opacity: style.opacity, visibility: style.visibility,
          display: style.display, filter: style.filter, rect: {x: rect.x, y: rect.y, width: rect.width, height: rect.height}};
      });
      const lightBitmap = await bitmap(); assert.ok(lightBitmap.darkPixels > 100);
      await screenshot('port-active-qr-light-1440.png');
      await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
      const darkBitmapBeforePaint = await bitmap();
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await screenshot('port-active-qr-dark-1440.png');
      const darkBitmap = await bitmap();
      assert.equal(darkBitmap.darkPixels, lightBitmap.darkPixels);
      const qr = await page.locator('.port-qr canvas').evaluate(node => ({width: node.width, height: node.height}));
      assert.ok(qr.width > 0 && qr.width === qr.height);
      fs.writeFileSync(path.join(output, 'summary-design.json'), JSON.stringify({pass: true, previewOnly: true,
        browser: browser.version(), sandbox: true, encoder: 'shipped qrcodegen', qr, payloadSynthetic: true,
        lightBitmap, darkBitmapBeforePaint, darkBitmap,
        devicePaired: false, mediaStarted: false, label: 'Тестовый QR — предпросмотр подключения. Устройство не сопряжено.',
        screenshots: ['port-active-qr-light-1440.png', 'port-active-qr-dark-1440.png'], pageErrors: errors}, null, 2) + '\n');
      assert.deepEqual(errors, []); console.log('PORT_UI_DESIGN_PREVIEW_PASS'); return;
    }
    if (mode === 'followup') {
      await fresh(); await open(); await page.evaluate(() => fixture.setLocale('en'));
      assert.equal(await page.locator('.port-source-caption small').textContent(), 'Show in grid');
      assert.equal(await page.locator('.port-methods').getAttribute('aria-label'), 'Phone');
      await page.locator('[data-port-method=iphone]').click();
      await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
      await page.setViewportSize({width: 800, height: 600});
      await screenshot('port-dark-800-en.png');
      await record('locale-refreshes-existing-source-and-accessible-method-labels', {});
      await page.setViewportSize({width: 1440, height: 960});
      await fresh(); await page.evaluate(() => fixture.setPairingMode('deferred')); await open();
      await page.waitForFunction(() => fixture.pendingPairing);
      await page.locator('.port-source-choice').click();
      await page.waitForFunction(() => fixture.ui.sessions.get('port-owned')?.status === 'live');
      await page.evaluate(() => { window.newestRecord = fixture.ui.sessions.get('port-owned'); fixture.resolvePairing(); });
      await page.evaluate(() => new Promise(requestAnimationFrame));
      assert.equal(await page.evaluate(() => fixture.ui.sessions.get('port-owned') === newestRecord), true);
      assert.equal(await page.evaluate(() => fixture.streams[0].stops), 0);
      assert.equal(await page.evaluate(() => fixture.ui.sessions.get('port-owned').status), 'live');
      await record('older-pairing-response-cannot-erase-new-capture', {});
      assert.deepEqual(errors, []);
      const hashes = Object.fromEntries(['port-ui.js', 'port-session.js', 'port.css'].map(name => [name, crypto.createHash('sha256').update(fs.readFileSync(path.join(root, name))).digest('hex')]));
      fs.writeFileSync(path.join(output, 'summary-followup.json'), JSON.stringify({pass: true, browser: browser.version(), sandbox: true,
        scope: 'targeted locale correction and stale pairing reply; supplements prior nine-group browser review',
        priorSummary: 'summary-first.json', priorSummarySHA256: crypto.createHash('sha256').update(fs.readFileSync(path.join(output, 'summary-first.json'))).digest('hex'),
        reports, hashes, pageErrors: errors}, null, 2) + '\n');
      console.log('PORT_UI_TARGETED_REVIEW_PASS ' + reports.length);
      return;
    }
    await fresh(); await open();
    assert.equal(await page.locator('.port-qr canvas, .port-qr img').count(), 0);
    assert.equal(await page.locator('.port-example-label').textContent(), 'Пример размещения');
    assert.equal(await page.locator('.port-alert-option input').isDisabled(), true);
    const layout = await page.evaluate(() => {
      const rect = document.querySelector('#port-dialog').getBoundingClientRect();
      return {left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
        width: innerWidth, height: innerHeight, scrollWidth: document.querySelector('#port-dialog').scrollWidth,
        clientWidth: document.querySelector('#port-dialog').clientWidth};
    });
    assert.ok(layout.left >= 0 && layout.right <= layout.width && layout.top >= 0 && layout.bottom <= layout.height);
    assert.ok(layout.scrollWidth <= layout.clientWidth + 1);
    await screenshot('port-light-1440.png'); await record('real-dialog-layout-and-unavailable-QR', {layout});
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await screenshot('port-dark-1440.png');
    await page.evaluate(() => fixture.setLocale('en'));
    assert.equal(await page.locator('#port-title').textContent(), 'Your phone, in your workspace');
    assert.equal(await page.locator('.port-source-caption small').textContent(), 'Show in grid');
    await page.locator('[data-port-method=iphone]').click();
    assert.equal(await page.locator('.port-pairing').isVisible(), false);
    assert.match(await page.locator('.port-method-note').textContent(), /QuickTime Player/);
    await page.setViewportSize({width: 800, height: 600});
    await screenshot('port-dark-800-en.png');
    const narrow = await page.locator('#port-dialog').evaluate(node => ({client: node.clientWidth, scroll: node.scrollWidth, rect: node.getBoundingClientRect().toJSON()}));
    assert.ok(narrow.scroll <= narrow.client + 1); assert.ok(narrow.rect.x >= 0 && narrow.rect.right <= 800);
    await record('locale-method-dark-and-minimum-Mac-viewport', {narrow});

    await page.setViewportSize({width: 1440, height: 960}); await fresh(); await open();
    await page.locator('.port-source-choice').click();
    await page.waitForFunction(() => fixture.ui.sessions.get('port-owned')?.status === 'live');
    await page.waitForFunction(() => !document.querySelector('#port-dialog').open);
    await page.evaluate(() => { window.originalVideo = fixture.ui.sessions.get('port-owned').video; window.originalTrack = fixture.streams[0].track; });
    assert.equal(await page.locator('.port-phone-navigation button').count(), 4);
    assert.equal(await page.locator('.port-phone-navigation button:enabled').count(), 0);
    assert.equal(await page.locator('.port-latency').textContent(), 'Задержка: —');
    const first = await page.evaluate(() => ({captures: fixture.captures, select: fixture.calls.find(item => item.action === 'select-source'),
      size: [originalVideo.videoWidth, originalVideo.videoHeight], trackState: originalTrack.readyState}));
    assert.deepEqual(first.captures[0].options, {video: true, audio: false});
    assert.equal(first.select.userActive, true); assert.equal(first.captures[0].userActive, true);
    assert.deepEqual(first.size, [360, 640]); assert.equal(first.trackState, 'live');
    await screenshot('port-live-grid.png');
    await page.evaluate(() => fixture.park());
    assert.equal(await page.evaluate(() => originalVideo.closest('.port-parking') !== null), true);
    assert.equal(await page.evaluate(() => fixture.streams[0].stops), 0);
    await page.evaluate(() => fixture.mount(1));
    assert.equal(await page.evaluate(() => originalVideo === fixture.ui.sessions.get('port-owned').video && originalTrack === fixture.streams[0].track), true);
    assert.equal(await page.evaluate(() => fixture.captures.length), 1);
    await page.waitForFunction(() => Number.isFinite(fixture.ui.sessions.get('port-owned')?.stats.fps));
    await record('actual-video-first-frame-ACK-persistent-reparent-and-measured-FPS', {first,
      stats: await page.evaluate(() => fixture.ui.sessions.get('port-owned').stats)});
    await page.evaluate(() => fixture.ui.disconnect('port-owned'));
    assert.equal(await page.evaluate(() => fixture.streams[0].track.readyState), 'ended');
    assert.equal(await page.evaluate(() => fixture.ui.sessions.records.size), 0);
    await record('explicit-disconnect-stops-live-track', {});

    await fresh(); await page.evaluate(() => fixture.setPairingMode('deferred')); await open();
    await page.waitForFunction(() => fixture.pendingPairing);
    await page.locator('.port-source-choice').click();
    await page.waitForFunction(() => fixture.ui.sessions.get('port-owned')?.status === 'live');
    await page.evaluate(() => { window.newestRecord = fixture.ui.sessions.get('port-owned'); fixture.resolvePairing(); });
    await page.evaluate(() => new Promise(requestAnimationFrame));
    assert.equal(await page.evaluate(() => fixture.ui.sessions.get('port-owned') === newestRecord), true);
    assert.equal(await page.evaluate(() => fixture.streams[0].stops), 0);
    assert.equal(await page.evaluate(() => fixture.ui.sessions.get('port-owned').status), 'live');
    await record('older-pairing-response-cannot-erase-new-capture', {});

    await fresh(); await open(); await page.evaluate(() => fixture.setCaptureMode('deferred'));
    await page.locator('.port-source-choice').click(); await page.waitForFunction(() => fixture.pendingCapture);
    await page.evaluate(() => { fixture.push({...fixture.state, private: true, sessions: []}); fixture.push({...fixture.state, private: false, sessions: []}); fixture.resolveCapture(); });
    await page.waitForFunction(() => fixture.streams.length && fixture.streams[0].track.readyState === 'ended');
    assert.equal(await page.evaluate(() => fixture.ui.sessions.records.size), 0);
    assert.equal(await page.evaluate(() => fixture.calls.some(item => item.action === 'capture-started')), false);
    assert.equal(await page.locator('#port-button').getAttribute('data-connected'), 'false');
    await record('late-MediaStream-after-privacy-and-unlock-is-stopped', {});

    await fresh(); await open(); await page.evaluate(() => fixture.setSelectMode('deferred'));
    await page.locator('.port-source-choice').click(); await page.waitForFunction(() => fixture.pendingSelect);
    await page.evaluate(() => { fixture.push({...fixture.state, private: true, sessions: []}); fixture.push({...fixture.state, private: false, sessions: []}); fixture.resolveSelect(); });
    await page.waitForFunction(() => fixture.calls.some(item => item.action === 'capture-ended'));
    assert.equal(await page.evaluate(() => fixture.captures.length), 0);
    await record('late-selection-after-privacy-does-not-request-media', {});

    await fresh(); await open(); await page.evaluate(() => fixture.setCaptureMode('denied'));
    await page.locator('.port-source-choice').click();
    await page.waitForFunction(() => document.querySelector('.port-dialog-status').textContent.includes('Owned capture denied'));
    assert.equal(await page.evaluate(() => fixture.ui.sessions.records.size), 0);
    assert.equal(await page.locator('#port-button').getAttribute('data-connected'), 'false');
    await record('capture-denial-remains-visible-and-disconnected', {});

    await page.evaluate(() => fixture.push({...fixture.state, pairing: {available: true, status: 'awaiting',
      qrPayload: 'WIFI:T:ADB;S:owned-ui-fixture;P:synthetic-code;;', expiresAt: Date.now() + 60_000}}));
    await page.locator('.port-qr canvas').waitFor();
    const qr = await page.locator('.port-qr canvas').evaluate(node => ({width: node.width, height: node.height}));
    assert.ok(qr.width > 0 && qr.width === qr.height);
    await page.evaluate(() => fixture.push({...fixture.state, pairing: {...fixture.state.pairing, expiresAt: Date.now() - 1}}));
    assert.equal(await page.locator('.port-qr canvas, .port-qr img').count(), 0);
    await record('QR-is-only-rendered-from-active-unexpired-backend-payload', {qr, payloadSynthetic: true});

    await page.evaluate(() => fixture.cleanup());
    assert.equal(await page.locator('#port-dialog, .port-parking').count(), 0);
    assert.deepEqual(errors, []);
    await record('UI-disposal-and-browser-console', {pageErrors: errors});
    const hashes = Object.fromEntries(['port-ui.js', 'port-session.js', 'port.css'].map(name => [name, crypto.createHash('sha256').update(fs.readFileSync(path.join(root, name))).digest('hex')]));
    const summary = {pass: true, browser: browser.version(), sandbox: true, fixture: 'shipped Port UI/CSS in owned shell skeleton',
      media: 'real animated canvas MediaStream; no physical phone or macOS TCC proof', reports, hashes, screenshots: fs.readdirSync(output).filter(name => name.endsWith('.png'))};
    fs.writeFileSync(path.join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
    console.log('PORT_UI_BROWSER_REVIEW_PASS ' + reports.length);
  } catch (error) {
    await page.screenshot({path: path.join(output, 'failure.png')}).catch(() => {});
    const integration = await page.evaluate(() => ({ready: document.documentElement.dataset.mouseReady,
      status: document.querySelector('#status')?.textContent, calls: window.integration?.calls?.slice(-12)})).catch(() => null);
    fs.writeFileSync(path.join(output, 'failure.json'), JSON.stringify({message: error.message, stack: error.stack, errors, reports, integration}, null, 2) + '\n');
    throw error;
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
