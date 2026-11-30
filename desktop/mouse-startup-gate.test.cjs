'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {showStartupGate, holdStartupWindows} = require('./mouse-startup-gate.cjs');
const {MouseOnboarding} = require('./mouse-onboarding.cjs');
const lifecycle = require('./mouse-lifecycle.cjs');

const nextTurn = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return {promise, resolve};
}
function cancellable() {
  return {defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }};
}

// This models Electron's app/window event contract, not native acceptance.
// Electron 44.5's built-in window-all-closed listener quits only when it is
// the sole listener. Explicit app.quit follows before-quit -> will-quit -> quit
// and does not emit window-all-closed while closing its windows.
function fakeElectron(directory, {loadError} = {}) {
  const app = new EventEmitter(), handlers = new Map(), messages = [];
  let closingForQuit = false, nextWindowId = 0;
  Object.assign(app, {windows: new Set(), quitCalls: 0, terminated: false});
  app.getPath = () => directory;
  app.quit = () => {
    app.quitCalls++;
    if (app.terminated) return;
    const before = cancellable();
    app.emit('before-quit', before);
    if (before.defaultPrevented) return;
    closingForQuit = true;
    for (const win of [...app.windows]) win.close();
    closingForQuit = false;
    if (app.windows.size) return;
    const will = cancellable();
    app.emit('will-quit', will);
    if (will.defaultPrevented) return;
    app.terminated = true;
    app.emit('quit', {}, 0);
  };
  app.on('window-all-closed', () => {
    if (app.listenerCount('window-all-closed') === 1) app.quit();
  });
  class BrowserWindow extends EventEmitter {
    constructor(options = {}) {
      super();
      assert.equal(app.terminated, false, 'a terminated app cannot create the normal window');
      this.options = options; this.destroyed = false;
      this.webContents = new EventEmitter();
      this.webContents.mainFrame = {processId: 1, routingId: ++nextWindowId, detached: false, url: ''};
      this.webContents.setWindowOpenHandler = handler => { this.openHandler = handler; };
      app.windows.add(this);
    }
    async loadURL(url) {
      if (loadError) throw loadError;
      this.webContents.mainFrame.url = url;
    }
    show() { this.shown = true; }
    focus() { this.focused = true; }
    isDestroyed() { return this.destroyed; }
    isFullScreen() { return false; }
    isSimpleFullScreen() { return false; }
    close() {
      if (this.destroyed) return;
      const event = cancellable();
      this.emit('close', event);
      if (!event.defaultPrevented) this.destroy();
    }
    destroy() {
      if (this.destroyed) return;
      this.destroyed = true; app.windows.delete(this); this.emit('closed');
      if (!app.windows.size && !closingForQuit) app.emit('window-all-closed');
    }
  }
  return {app, BrowserWindow, handlers, messages,
    ipcMain: {
      handle(channel, handler) { assert.equal(handlers.has(channel), false); handlers.set(channel, handler); },
      removeHandler(channel) { handlers.delete(channel); }
    },
    clipboard: {}, dialog: {async showMessageBox(_window, message) { messages.push(message); }},
    invoke(channel, win, ...args) {
      return handlers.get(channel)({sender: win.webContents, senderFrame: win.webContents.mainFrame}, ...args);
    }
  };
}

async function fixture(t, options) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'mouse47-startup-gate-'));
  t.after(() => fs.rm(directory, {recursive: true, force: true}));
  const continued = [], guest = [];
  const account = {state: () => ({phase: 'guest', accountId: null})};
  const onboarding = new MouseOnboarding({directory, account,
    onContinue: async value => { continued.push(value); },
    onGuest: async value => { guest.push(value); }});
  await onboarding.prepare();
  return {electron: fakeElectron(directory, options), account, onboarding, continued, guest};
}

test('without startup ownership, completing the sole welcome window reproduces default quit', {timeout: 5000}, async t => {
  const f = await fixture(t), {app} = f.electron;
  const result = await showStartupGate({...f, onReady: async gate => {
    await f.electron.invoke('mouse:onboarding', gate, 'set-language', {locale: 'en'});
    await f.electron.invoke('mouse:onboarding', gate, 'continue');
  }});
  assert.equal(result.reason, 'continue');
  assert.equal(f.onboarding.saved.completed, true);
  assert.equal(app.windows.size, 0);
  assert.equal(app.quitCalls, 1);
  assert.equal(app.terminated, true);
});

for (const action of ['continue', 'dismiss']) {
  test(`startup ownership survives ${action} and the async zero-window gap, then hands closing to the save lifecycle`, {timeout: 5000}, async t => {
    const f = await fixture(t), {app} = f.electron;
    const originalContinue = f.onboarding.onContinue, observed = [];
    const release = holdStartupWindows(app);
    t.after(release);
    const result = await showStartupGate({...f, onWindow: win => observed.push(win), onReady: async gate => {
      assert.equal(app.windows.size, 1, 'only the welcome window exists before continuing');
      if (action === 'continue') {
        await f.electron.invoke('mouse:onboarding', gate, 'set-language', {locale: 'en'});
        await f.electron.invoke('mouse:onboarding', gate, 'continue');
      } else {
        gate.close(); // Exercise the real close -> onboarding.dismiss callback.
      }
    }});
    assert.equal(result.reason, action);
    assert.equal(f.continued.length, 1); assert.deepEqual(f.guest, []);
    assert.deepEqual(JSON.parse(await fs.readFile(f.onboarding.filename)),
      {v: 1, locale: action === 'continue' ? 'en' : 'ru', completed: true});
    assert.equal(f.onboarding.onContinue, originalContinue);
    assert.equal(f.electron.handlers.size, 0); assert.deepEqual(f.electron.messages, []);
    assert.equal(observed.length, 2); assert.equal(observed[0].isDestroyed(), true); assert.equal(observed[1], null);
    assert.equal(app.windows.size, 0); assert.equal(app.quitCalls, 0);
    await nextTurn(); // Main can await profile/preferences work before creating its window.
    assert.equal(app.windows.size, 0); assert.equal(app.terminated, false); assert.equal(app.quitCalls, 0);

    const win = new f.electron.BrowserWindow(), flushStarted = deferred(), allowFlush = deferred();
    const trace = [], errors = [];
    const controller = lifecycle.install({app, win,
      prepare: async () => { trace.push('prepare'); },
      flush: async () => { trace.push('flush'); flushStarted.resolve(); await allowFlush.promise; trace.push('flushed'); },
      log: message => trace.push(message), onError: error => errors.push(error)});
    release(); // No asynchronous gap between installing the permanent owner and release.
    assert.equal(app.listenerCount('window-all-closed'), 2, 'only Electron and the normal lifecycle remain');
    assert.equal(app.listenerCount('quit'), 0);
    win.close();
    await flushStarted.promise;
    assert.equal(win.isDestroyed(), false); assert.equal(app.quitCalls, 0);
    assert.deepEqual(trace, ['prepare', 'flush']);
    allowFlush.resolve(); await controller.request();
    assert.deepEqual(trace, ['prepare', 'flush', 'flushed', 'MOUSE_EXIT_SAVED']);
    assert.deepEqual(errors, []); assert.equal(app.quitCalls, 1); assert.equal(app.terminated, true);
    assert.equal(win.isDestroyed(), true); assert.equal(app.windows.size, 0);
  });
}

test('explicit app.quit during the actual welcome gate is not blocked and releases startup ownership', {timeout: 5000}, async t => {
  const f = await fixture(t), {app} = f.electron, events = [];
  const release = holdStartupWindows(app); t.after(release);
  for (const name of ['before-quit', 'window-all-closed', 'will-quit', 'quit']) app.on(name, () => events.push(name));
  const processStopped = new Error('fake process stopped after explicit quit');
  await assert.rejects(showStartupGate({...f, onReady: async () => {
    app.quit();
    // The fake cannot terminate the test runner: unwind the pending gate once
    // final quit has been emitted, without pretending this is a native receipt.
    throw processStopped;
  }}), error => error === processStopped);
  assert.deepEqual(events, ['before-quit', 'will-quit', 'quit']);
  assert.equal(app.terminated, true); assert.equal(app.quitCalls, 1); assert.equal(app.windows.size, 0);
  assert.equal(app.listenerCount('window-all-closed'), 2, 'Electron and the unrelated observer remain');
  assert.equal(app.listenerCount('quit'), 1, 'the unrelated quit observer remains');
  assert.equal(f.electron.handlers.size, 0); assert.deepEqual(f.continued, []); assert.deepEqual(f.guest, []);
  assert.equal(f.onboarding.saved.completed, false);
});

test('a cancelled will-quit preserves startup ownership until a final quit', () => {
  const {app} = fakeElectron(os.tmpdir());
  const release = holdStartupWindows(app), cancel = event => event.preventDefault();
  app.on('will-quit', cancel);
  app.quit();
  assert.equal(app.terminated, false);
  assert.equal(app.listenerCount('window-all-closed'), 2);
  assert.equal(app.listenerCount('quit'), 1);
  app.emit('window-all-closed');
  assert.equal(app.quitCalls, 1, 'the cancelled quit did not expose the zero-window gap');
  app.removeListener('will-quit', cancel);
  app.quit();
  assert.equal(app.terminated, true);
  assert.equal(app.listenerCount('window-all-closed'), 1);
  assert.equal(app.listenerCount('quit'), 0);
  release();
  assert.equal(app.listenerCount('window-all-closed'), 1);
});

test('release is idempotent and removes only its own listeners, including with overlapping ownership', () => {
  const {app} = fakeElectron(os.tmpdir());
  const unrelatedClosed = () => {}, unrelatedQuit = () => {};
  app.on('window-all-closed', unrelatedClosed); app.on('quit', unrelatedQuit);
  const beforeClosed = app.listeners('window-all-closed'), beforeQuit = app.listeners('quit');
  const first = holdStartupWindows(app), second = holdStartupWindows(app);
  first(); first();
  assert.equal(app.listenerCount('window-all-closed'), beforeClosed.length + 1);
  assert.equal(app.listenerCount('quit'), beforeQuit.length + 1);
  second(); second();
  assert.deepEqual(app.listeners('window-all-closed'), beforeClosed);
  assert.deepEqual(app.listeners('quit'), beforeQuit);
  app.removeListener('window-all-closed', unrelatedClosed);
  app.emit('window-all-closed');
  assert.equal(app.terminated, true, 'Electron default behaviour is restored after release');
});

for (const failureAt of ['loadURL', 'onReady']) {
  test(`startup ${failureAt} rejection destroys the gate before error cleanup releases ownership`, {timeout: 5000}, async t => {
    const failure = new Error(`owned ${failureAt} failure`);
    const f = await fixture(t, failureAt === 'loadURL' ? {loadError: failure} : undefined);
    const {app} = f.electron, originalContinue = f.onboarding.onContinue, observed = [];
    const release = holdStartupWindows(app); t.after(release);
    await assert.rejects(showStartupGate({...f, onWindow: win => observed.push(win),
      onReady: async () => { throw failure; }}), error => error === failure);
    assert.equal(observed.length, 2); assert.equal(observed[0].isDestroyed(), true); assert.equal(observed[1], null);
    assert.equal(app.windows.size, 0); assert.equal(app.quitCalls, 0); assert.equal(app.terminated, false);
    assert.equal(f.electron.handlers.size, 0); assert.equal(app.listenerCount('before-quit'), 0);
    assert.equal(f.onboarding.onContinue, originalContinue);
    assert.equal(f.onboarding.saved.completed, false);
    release(); release(); // Main's startup-error handler releases before app.exit(1).
    assert.equal(app.listenerCount('window-all-closed'), 1); assert.equal(app.listenerCount('quit'), 0);
    app.emit('window-all-closed');
    assert.equal(app.terminated, true); assert.equal(app.quitCalls, 1);
  });
}
