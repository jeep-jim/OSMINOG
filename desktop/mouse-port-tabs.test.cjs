'use strict';

// Internal-tab lifecycle only: native grid compositing and macOS capture are
// intentionally not represented by these BrowserWorkspace doubles.
const test = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {install} = require('./mouse-port-tabs.cjs');

function fixture() {
  const originalTabs = [{id: 'site-a', url: 'https://example.test/', title: 'Existing site', lane: 'main'}];
  const calls = [], assignments = [], disposals = [], port = new EventEmitter();
  let session = null, emits = 0, saves = 0, stops = 0, portDisposals = 0;
  const sentinel = {disposed: true};
  Object.assign(port, {
    descriptor: () => session ? {id: session.id, portId: session.id, lane: 'main',
      url: 'mouse://port', title: 'Порт', internal: true, loading: false,
      back: false, forward: false, favicon: '', portStatus: session.status} : null,
    closeSession() { stops++; session = null; this.emit('change'); },
    dispose() { portDisposals++; session = null; }
  });
  const browser = {
    state: () => ({tabs: originalTabs, project: 'mouse', desktopId: 'desk3'}),
    async command(action, args) { calls.push({action, args}); return {passthrough: true}; },
    async save() { saves++; },
    emit() { emits++; },
    mouseAssignDesk(id) { assignments.push(id); },
    dispose(...args) { disposals.push({owner: this, args}); return sentinel; }
  };
  const adapter = install({browser, port});
  return {browser, port, adapter, calls, assignments, disposals, sentinel, originalTabs,
    setSession(value) { session = value; port.emit('change'); },
    counts: () => ({emits, saves, stops, portDisposals})};
}

test('a Port tab joins the current desktop once and exports placement without capture or pairing secrets', () => {
  const f = fixture();
  assert.deepEqual(f.browser.state().tabs, f.originalTabs);
  f.setSession({id: 'port-owned', status: 'connecting', captureId: 'capture-secret', sourceName: 'Sensitive title', qrPayload: 'pairing-secret'});
  const state = f.browser.state();
  assert.equal(state.project, 'mouse'); assert.equal(state.desktopId, 'desk3');
  assert.deepEqual(state.tabs[0], f.originalTabs[0]); assert.equal(f.originalTabs.length, 1);
  assert.equal(state.tabs[1].id, 'port-owned'); assert.equal(state.tabs[1].internal, true);
  assert.equal(state.tabs[1].url, 'mouse://port');
  for (const value of ['capture-secret', 'Sensitive title', 'pairing-secret']) assert.equal(JSON.stringify(state).includes(value), false);
  assert.deepEqual(f.assignments, ['port-owned']);
  f.setSession({id: 'port-owned', status: 'live'});
  f.port.emit('change'); f.port.emit('change');
  assert.deepEqual(f.assignments, ['port-owned']);
  assert.equal(f.counts().emits, 2, 'Same descriptor never churns BrowserWorkspace state');
});

test('grid visibility, pane layout and desktop moves preserve the capture session', async () => {
  const f = fixture(); f.setSession({id: 'port-owned', status: 'live'});
  for (const [action, args] of [['layout', {panels: []}], ['layout', {panels: [{id: 'port-owned', x: 10, y: 20, width: 500, height: 700}]}],
    ['activate', {id: 'port-owned'}], ['move', {id: 'port-owned', desktopId: 'desk2'}]]) {
    assert.deepEqual(await f.browser.command(action, args), {passthrough: true});
  }
  assert.equal(f.calls.length, 4); assert.equal(f.counts().stops, 0); assert.equal(f.counts().portDisposals, 0);
  assert.equal(f.browser.state().tabs.find(tab => tab.portId).portStatus, 'live');
});

test('website navigation and media commands cannot escape through the internal Port tab', async () => {
  const f = fixture(); f.setSession({id: 'port-owned', status: 'live'});
  await assert.rejects(f.browser.command('navigate', {id: 'port-owned', url: 'https://elsewhere.invalid/'}), /новой вкладке/);
  for (const action of ['back', 'forward', 'reload', 'mute']) {
    const result = await f.browser.command(action, {id: 'port-owned'});
    assert.equal(result.tabs.find(tab => tab.portId).portStatus, 'live');
  }
  assert.deepEqual(f.calls, []); assert.equal(f.counts().stops, 0);
  const args = {id: 'site-a', url: 'https://elsewhere.invalid/'};
  assert.deepEqual(await f.browser.command('navigate', args), {passthrough: true});
  assert.deepEqual(f.calls, [{action: 'navigate', args}]);
});

test('closing Port revokes its session and saves placement; stale close cannot close a new session', async () => {
  const f = fixture(); f.setSession({id: 'port-old', status: 'live'});
  assert.deepEqual((await f.browser.command('close', {id: 'port-old'})).tabs, f.originalTabs);
  assert.equal(f.counts().stops, 1); assert.equal(f.counts().saves, 1); assert.deepEqual(f.calls, []);
  f.setSession({id: 'port-new', status: 'idle'});
  assert.deepEqual(f.assignments, ['port-old', 'port-new']);
  await f.browser.command('close', {id: 'port-old'});
  assert.equal(f.counts().stops, 1); assert.equal(f.browser.state().tabs[1].id, 'port-new');
});

test('BrowserWorkspace disposal owns one Port cleanup and still reaches its original disposer', () => {
  const f = fixture(); f.setSession({id: 'port-owned', status: 'live'});
  f.browser.dispose(); f.browser.dispose();
  assert.equal(f.counts().portDisposals, 1); assert.equal(f.disposals.length, 1);
  assert.equal(f.disposals[0].owner, f.browser); assert.equal(f.port.listenerCount('change'), 0);
  const emitted = f.counts().emits;
  f.setSession({id: 'port-late', status: 'live'});
  assert.equal(f.counts().emits, emitted);
});

test('detaching change observation does not disable the original browser cleanup chain', () => {
  const f = fixture(); f.setSession({id: 'port-owned', status: 'live'});
  f.adapter.dispose();
  assert.equal(f.port.listenerCount('change'), 0);
  f.browser.dispose();
  assert.equal(f.disposals.length, 1);
  assert.equal(f.counts().portDisposals, 1);
});
