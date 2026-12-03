'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { start, directionalIndex, isOwnRegistration } = require('../../website/tv/vidaa/check.js');

const origin = 'https://mouse.example';
const scope = origin + '/tv/vidaa/';
const script = scope + 'sw.js';
const workerSource = fs.readFileSync(path.join(__dirname, '../../website/tv/vidaa/sw.js'), 'utf8');

function loadWorker({ registeredScope = scope, scriptURL = script } = {}) {
  const listeners = {};
  const calls = { claim: 0, skip: 0 };
  const self = {
    location: new URL(scriptURL),
    registration: { scope: registeredScope },
    addEventListener(type, handler) { listeners[type] = handler; },
    skipWaiting() { calls.skip += 1; return Promise.resolve(); },
    clients: { claim() { calls.claim += 1; return Promise.resolve(); } }
  };
  // No caches object is supplied: using one would fail this fixture.
  vm.runInNewContext(workerSource, { self, URL, Response, Promise });
  return {
    calls,
    lifecycle(type) { const waits = []; listeners[type]({ waitUntil(value) { waits.push(value); } }); return Promise.all(waits); },
    request(url, method = 'GET') {
      let result = null;
      listeners.fetch({ request: { url, method }, respondWith(value) { assert.equal(result, null); result = value; } });
      return result;
    }
  };
}

test('worker proves interception only for its exact own GET sentinel, including a fresh query', async () => {
  const worker = loadWorker();
  await worker.lifecycle('install');
  await worker.lifecycle('activate');
  assert.deepEqual(worker.calls, { claim: 1, skip: 1 });
  const response = await worker.request(scope + 'probe.txt?check=1234');
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'mouse-tv-vidaa-worker/v1\n');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.notEqual(fs.readFileSync(path.join(__dirname, '../../website/tv/vidaa/probe.txt'), 'utf8'), 'mouse-tv-vidaa-worker/v1\n');
});

test('worker leaves other websites, page loads, media, siblings and non-GET requests alone', () => {
  const worker = loadWorker();
  for (const url of [
    'https://another.example/tv/vidaa/probe.txt',
    origin + '/', scope, scope + 'index.html', scope + 'sample.mp4',
    origin + '/probe.txt', origin + '/tv/other/probe.txt', scope + 'probe.txt/child'
  ]) assert.equal(worker.request(url), null, url);
  for (const method of ['POST', 'PUT', 'HEAD', 'DELETE']) assert.equal(worker.request(scope + 'probe.txt', method), null, method);
});

test('worker refuses to claim clients or intercept if served or registered outside its exact diagnostic scope', async () => {
  for (const options of [{ registeredScope: origin + '/' }, { registeredScope: origin + '/tv/' }, { scriptURL: origin + '/sw.js' }]) {
    const worker = loadWorker(options);
    await worker.lifecycle('install');
    await worker.lifecycle('activate');
    assert.deepEqual(worker.calls, { claim: 0, skip: 0 });
    assert.equal(worker.request(scope + 'probe.txt'), null);
  }
});

test('cleanup ownership requires exact scope and every known worker script to belong to this test', () => {
  const own = { scriptURL: script };
  assert.equal(isOwnRegistration({ scope, active: own }, scope, script), true);
  assert.equal(isOwnRegistration({ scope, installing: own }, scope, script), true);
  assert.equal(isOwnRegistration({ scope, active: own, waiting: own }, scope, script), true);
  for (const registration of [
    null, { scope }, { scope: origin + '/', active: own },
    { scope: scope + 'other/', active: own },
    { scope, active: { scriptURL: origin + '/sw.js' } },
    { scope, active: own, waiting: { scriptURL: scope + 'different.js' } }
  ]) assert.equal(isOwnRegistration(registration, scope, script), false);
});

test('D-pad navigation follows the closest direction and does not wrap to unrelated controls', () => {
  const rectangle = (left, top, width = 100, height = 60) => ({ left, top, right: left + width, bottom: top + height });
  const current = rectangle(200, 200);
  const candidates = [current, rectangle(320, 200), rectangle(200, 290), rectangle(80, 200), rectangle(200, 100), rectangle(350, 380)];
  assert.equal(directionalIndex(current, candidates, 'right'), 1);
  assert.equal(directionalIndex(current, candidates, 'down'), 2);
  assert.equal(directionalIndex(current, candidates, 'left'), 3);
  assert.equal(directionalIndex(current, candidates, 'up'), 4);
  assert.equal(directionalIndex(current, [current, candidates[1]], 'up'), -1);
  assert.equal(directionalIndex(current, [], 'down'), -1);
});

test('diagnostic manifest stays in its own scope and names a test rather than a released browser', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../../website/tv/vidaa/manifest.json'), 'utf8'));
  assert.equal(manifest.scope, '/tv/vidaa/');
  assert.equal(new URL(manifest.start_url, origin).pathname, '/tv/vidaa/');
  assert.match(manifest.name, /Check/);
  for (const icon of manifest.icons) {
    const png = fs.readFileSync(path.join(__dirname, '../../website', icon.src));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    assert.equal(width, height);
    assert.equal(icon.sizes, width + 'x' + height);
    assert.ok(width === 192 || width === 512);
  }
});

function diagnosticDocument() {
  const nodes = new Map();
  const documentEvents = new Map();
  const windowEvents = new Map();
  const store = new Map();
  function node(id) {
    if (nodes.has(id)) return nodes.get(id);
    const attributes = new Map();
    const handlers = new Map();
    const result = {
      id, textContent: '', disabled: false, paused: true, ended: false,
      setAttribute(name, value) { attributes.set(name, String(value)); },
      removeAttribute(name) { attributes.delete(name); },
      hasAttribute(name) { return attributes.has(name); },
      addEventListener(type, callback) { handlers.set(type, callback); },
      click() { handlers.get('click')({}); }
    };
    if (['policy-notice', 'report-panel', 'video-panel', 'install-button'].includes(id)) attributes.set('hidden', '');
    nodes.set(id, result);
    return result;
  }
  const doc = {
    readyState: 'loading', documentElement: node('html'),
    getElementById: node, querySelectorAll() { return []; },
    addEventListener(type, callback) { documentEvents.set(type, callback); }
  };
  const win = {
    document: doc, location: { protocol: 'https:', host: 'mouse.example', pathname: '/tv/vidaa/', search: '?lang=en' },
    navigator: { language: 'en', userAgent: 'Diagnostic unit fixture' },
    isSecureContext: true, matchMedia() { return { matches: false }; },
    localStorage: { getItem(key) { return store.has(key) ? store.get(key) : null; }, setItem(key, value) { store.set(key, value); }, removeItem(key) { store.delete(key); } },
    addEventListener(type, callback) { windowEvents.set(type, callback); }
  };
  start(win);
  return {
    node, nodes,
    violation(event) { documentEvents.get('securitypolicyviolation')(event); },
    ready() { doc.readyState = 'interactive'; documentEvents.get('DOMContentLoaded')(); },
    report() { if (node('report-panel').hasAttribute('hidden')) node('report-button').click(); return JSON.parse(node('report-output').textContent); }
  };
}

test('an early manifest CSP violation survives DOM startup and own request/media blocks remain explicit after API failures', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../website/tv/vidaa/index.html'), 'utf8');
  assert.ok(html.indexOf('src="/tv/vidaa/check.js"') < html.indexOf('rel="manifest"'));
  assert.ok(html.indexOf('src="/tv/vidaa/check.js"') < html.indexOf('</head>'));
  const page = diagnosticDocument();
  assert.equal(page.nodes.has('start-button'), false, 'UI must wait until the document is ready');
  page.violation({ effectiveDirective: 'manifest-src', blockedURI: scope + 'manifest.json', disposition: 'enforce' });
  page.ready();
  assert.match(page.node('status-install').textContent, /Manifest blocked by site policy; TV installation support not assessed/);
  assert.equal(page.node('policy-notice').hasAttribute('hidden'), false);
  page.violation({ effectiveDirective: 'connect-src', blockedURI: scope + 'probe.txt?check=42', disposition: 'enforce' });
  page.node('start-button').click(); // API is absent in this fixture; that must not hide the known policy restriction.
  assert.match(page.node('status-worker').textContent, /Request blocked by site policy; TV support not assessed/);
  page.violation({ effectiveDirective: 'media-src', blockedURI: scope + 'sample.mp4', disposition: 'enforce' });
  assert.match(page.node('status-video').textContent, /Video blocked by site policy; TV support not assessed/);
  page.violation({ effectiveDirective: 'media-src', blockedURI: scope + 'sample.mp4', disposition: 'enforce' });
  const report = page.report();
  assert.equal(report.policyBlocks.length, 3, 'repeated events must not grow the report');
  assert.deepEqual(report.policyBlocks.map(item => item.blockedPath), ['/tv/vidaa/manifest.json', '/tv/vidaa/probe.txt', '/tv/vidaa/sample.mp4']);
  assert.equal(report.physicalTVModelVerified, false);
  assert.equal(report.arbitrarySiteAdBlockingTested, false);
  assert.equal(report.automaticReportUpload, false);
});

test('report-only, foreign and unrelated CSP violations cannot fabricate an own-asset block; missing enforcement stays uncertain', () => {
  const page = diagnosticDocument();
  page.violation({ effectiveDirective: 'media-src', blockedURI: scope + 'sample.mp4', disposition: 'report' });
  page.violation({ effectiveDirective: 'connect-src', blockedURI: 'https://other.example/tv/vidaa/probe.txt', disposition: 'enforce' });
  page.violation({ effectiveDirective: 'connect-src', blockedURI: origin + '/different.txt', disposition: 'enforce' });
  page.violation({ effectiveDirective: 'script-src', blockedURI: scope + 'manifest.json', disposition: 'enforce' });
  page.violation({ violatedDirective: "default-src 'none'", blockedURI: scope + 'manifest.json' });
  page.ready();
  assert.equal(page.node('policy-notice').hasAttribute('hidden'), true);
  assert.doesNotMatch(page.node('status-install').textContent, /blocked by site policy/);
  const report = page.report();
  assert.deepEqual(report.policyBlocks, [{ blockedPath: '/tv/vidaa/manifest.json', directive: 'default-src', capability: 'install', disposition: 'unknown' }]);
});
