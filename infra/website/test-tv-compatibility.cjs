'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { directionalIndex, isOwnRegistration } = require('../../website/tv/vidaa/check.js');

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
