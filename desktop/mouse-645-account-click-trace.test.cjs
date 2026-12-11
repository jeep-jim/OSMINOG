'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {EventEmitter} = require('node:events');
const smoke = require('./mouse-645-account-smoke.cjs');
const {installInputProbe} = require('./mouse-633-smoke-helpers.cjs');

// Separate window/document listeners model the failure boundary. These tests
// prove observer isolation and retained predicates, not installed OS delivery.
function fixture(options = {}) {
  const selector = '[data-account-mode="register"]', windowListeners = new Map(), documentListeners = new Map();
  const timers = new Map(), ledger = [], calls = [], deadlineLabels = [];
  let timerId = 0, posts = 0, moves = 0, prevented = 0, noticeReadback, clock = 1000, releasePointerRead;
  const readbackStarted = new Promise(resolve => { noticeReadback = resolve; });
  const add = (map, type, callback) => { if (!map.has(type)) map.set(type, new Set()); map.get(type).add(callback); };
  const document = {visibilityState: 'visible', hasFocus: () => true,
    body: {className: 'settings-overlay-open sidebar-dimmed'}, documentElement: {className: ''},
    addEventListener: (type, callback) => add(documentListeners, type, callback),
    removeEventListener: (type, callback) => documentListeners.get(type)?.delete(callback)};
  const rect = {x: 790, y: 305, left: 790, top: 305, right: 830, bottom: 345, width: 40, height: 40};
  const settings = {open: true, matches: () => false};
  const button = {id: 'account-register-tab', tagName: 'BUTTON', ownerDocument: document, parentElement: null, disabled: false, isConnected: true,
    contains: value => value === button, closest: value => value === '#settings-dialog' ? settings : null,
    matches: () => false, getBoundingClientRect: () => rect, getClientRects: () => [rect]};
  for (const key of ['value', 'textContent', 'innerHTML']) Object.defineProperty(button, key, {get() { throw Error('A diagnostic read form contents'); }});
  const wrong = {id: 'wrong-target', tagName: 'BUTTON'};
  document.querySelector = value => value === selector ? button : value === '#settings-dialog' ? settings : null;
  document.elementFromPoint = () => button; document.activeElement = button;
  const scope = vm.createContext({document, innerWidth: 1200, innerHeight: 794, queueMicrotask, Date: {now: () => clock},
    MouseTest: {model: {settingsOpen: true}, settingsOverlay: {enabled: true}, overlays: {active: () => false}},
    getComputedStyle: () => ({display: 'block', visibility: 'visible', opacity: '1', pointerEvents: 'auto', webkitAppRegion: 'no-drag'}),
    addEventListener(type, callback, settings) {
      assert.deepEqual(JSON.parse(JSON.stringify(settings)), {capture: true, passive: true}); add(windowListeners, type, callback);
    }, removeEventListener(type, callback, capture) { assert.equal(capture, true); windowListeners.get(type)?.delete(callback); },
    setTimeout(callback, delay) { assert.equal(delay, 15000); timers.set(++timerId, callback); return timerId; },
    clearTimeout(id) { timers.delete(id); }});
  document.defaultView = scope; vm.runInContext('(' + installInputProbe.toString() + ')()', scope);
  const zoom = options.zoom || 1, origin = options.origin || {x: 4, y: 29};
  const expectedPoint = {x: Math.round(origin.x + 810 * zoom), y: Math.round(origin.y + 325 * zoom)};
  const expectedClient = {x: (expectedPoint.x - origin.x) / zoom, y: (expectedPoint.y - origin.y) / zoom};
  const coordinates = () => {const point = {x: Math.round(origin.x + (rect.x + rect.width / 2) * zoom), y: Math.round(origin.y + (rect.y + rect.height / 2) * zoom)};
    return {point, client: {x: (point.x - origin.x) / zoom, y: (point.y - origin.y) / zoom}};};
  const webContents = Object.assign(new EventEmitter(), {id: 9, getZoomFactor: () => zoom, isFocused: () => true});
  const shell = {webContents, getBounds: () => ({x: 0, y: 0, width: 1200, height: 794}), getVisible: () => true};
  const guest = {webContents: {id: 10}, getBounds: () => ({x: 0, y: 28, width: 600, height: 698}), getVisible: () => true};
  const win = {webContents, mouseShellView: shell, contentView: {children: [guest, shell]},
    getBounds: () => ({x: 4, y: 4, width: 1200, height: 819}),
    getContentBounds: () => ({...origin, width: 1200, height: 794}), isVisible: () => true, isFocused: () => true};
  function emit(type, detail = {}) {
    const event = {type, target: options.matches === false ? wrong : document.querySelector(selector), isTrusted: options.trusted !== false,
      clientX: coordinates().client.x, clientY: coordinates().client.y, button: 0, buttons: type.endsWith('down') ? 1 : 0, eventPhase: 1,
      defaultPrevented: false, preventDefault() { prevented++; this.defaultPrevented = true; }, ...detail};
    for (const callback of windowListeners.get(type) || []) callback(event);
    if (options.swallow && type === 'click') { event.defaultPrevented = true; return; }
    for (const callback of documentListeners.get(type) || []) callback(event);
  }
  const nativeInput = {testWindowPresentation: () => ({visible: true, key: true, hitClass: 'RenderWidgetHostViewCocoa'}),
    testPointer(x, y) {
      moves++; const current = coordinates(); assert.deepEqual({x, y}, current.point);
      if (options.pointerFailure) throw Error('owned pointer post failed');
      if (options.pointerDelivered !== false) emit('pointermove', {isTrusted: options.pointerTrusted !== false,
        target: options.pointerMatches === false ? wrong : document.querySelector(selector),
        clientX: current.client.x + (options.pointerDX || 0), clientY: current.client.y + (options.pointerDY || 0)});
      options.afterPointer?.(moves);
      return options.pointerResult || {warpResult: 0, postAccess: true};
    },
    testClick(x, y) {
      posts++; assert.deepEqual({x, y}, coordinates().point);
      assert.equal(webContents.listenerCount('before-mouse-event'), 1);
      assert.ok(scope.__mouse647AccountClick, 'Window observer exists before the one OS post');
      if (options.nativeDelivered !== false) for (const type of ['mouseDown', 'mouseUp']) {
        webContents.emit('before-mouse-event', {defaultPrevented: false, preventDefault() { prevented++; }},
          {type, x: coordinates().client.x, y: coordinates().client.y, globalX: x, globalY: y, button: 'left', clickCount: 1, value: 'do not retain this secret'});
      }
      if (options.delivered !== false) for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) emit(type);
      return true;
    }};
  const js = async source => {
    calls.push(source);
    if (source === 'globalThis.__mouse647AccountClick?.read()') {
      if (options.pointerReadFailure) throw Error('owned pointer read failed');
      const value = structuredClone(vm.runInContext(source, scope));
      if (options.deferPointerRead) await new Promise(resolve => { releasePointerRead = resolve; });
      clock += options.pointerReadElapsed || 0;
      return value;
    }
    if (options.readbackHang && source.includes('const trace=globalThis.__mouse647AccountClick')) {
      noticeReadback(); return new Promise(() => {});
    }
    if (options.readbackFailure && source.includes('const trace=globalThis.__mouse647AccountClick')) {
      vm.runInContext(source, scope); throw Object.assign(Error('redacted readback failure'), {name: 'RendererReadbackError'});
    }
    return structuredClone(vm.runInContext(source, scope));
  };
  const until = async (check, label, maximum = 12000) => {
    deadlineLabels.push({label, maximum});
    for (let i = 0; i < 3; i++) if (await check()) return;
    throw Error('Account fixture timeout: ' + label);
  };
  return {args: {selector, win, nativeInput, js, until, ledger, platform: options.platform || 'win32', now: () => clock}, scope, webContents, win, rect, emit, timers, ledger, calls, deadlineLabels, readbackStarted,
    posts: () => posts, moves: () => moves, prevented: () => prevented, expectedPoint, expectedClient,
    advance: milliseconds => { clock += milliseconds; }, pointerReadPending: () => !!releasePointerRead, releasePointerRead: () => releasePointerRead(),
    listeners: () => [...windowListeners.values()].reduce((sum, values) => sum + values.size, 0)};
}

test('Windows waits for the main clock after the trusted click without posting or reading it twice', async () => {
  const f = fixture();
  f.scope.Date.now = () => 1002;
  let samples = 0;
  const row = await smoke.postNativeClick({...f.args, now: () => {
    if (f.calls.includes('__mouse633Input.read()') && ++samples === 2) f.advance(16);
    return f.args.now();
  }});
  assert.equal(row.events.find(event => event.type === 'click').at, 1002);
  assert.equal(row.observedAt, 1016);
  assert.equal(f.posts(), 1);
  assert.equal(f.calls.filter(s => s === '__mouse633Input.read()').length, 1);
  assert.equal(f.listeners(), 0);
});

test('Windows rejects a stalled or widely separated clock and preserves the raw target', async () => {
  for (const offset of [2, 51]) {
    const f = fixture();
    f.scope.Date.now = () => 1000 + offset;
    await assert.rejects(smoke.postNativeClick(f.args), /clock/i);
    assert.equal(f.ledger[0].events.find(event => event.type === 'click').at, 1000 + offset);
    assert.equal(f.ledger[0].observedAt, undefined);
    assert.equal(f.posts(), 1);
    assert.equal(f.listeners(), 0);
  }
});

test('account click trace observes one native post through both layers, actual shell ordering and redacted bounds', async () => {
  const f = fixture(), row = await smoke.postNativeClick(f.args);
  assert.equal(f.posts(), 1); assert.equal(f.prevented(), 0); assert.equal(row.posted, true);
  assert.deepEqual(row.delivery.nativeEvents.map(event => event.type), ['mouseDown', 'mouseUp']);
  assert.deepEqual(row.delivery.afterDOM.events.map(event => event.type), ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']);
  assert.equal(row.events.some(event => event.type === 'click' && event.trusted && event.matches), true);
  assert.equal(row.delivery.beforeNative.shellIndex, 1); assert.equal(row.delivery.beforeNative.rootChildCount, 2);
  assert.deepEqual(row.delivery.beforeNative.rootChildren.map(view => view.webContentsId), [10, 9]);
  assert.deepEqual(row.delivery.beforeNative.shellBounds, {x: 0, y: 0, width: 1200, height: 794});
  assert.equal(row.delivery.beforeDOM.targetInSettings, true); assert.equal(row.delivery.beforeDOM.model.settingsOpen, true);
  assert.equal(row.delivery.beforeDOM.targetStyle.webkitAppRegion, 'no-drag');
  assert.equal(row.delivery.afterNative.native.hitClass, 'RenderWidgetHostViewCocoa');
  assert.equal(row.delivery.nativeObserverInstalled, true); assert.equal(row.delivery.nativeObserverRemoved, true);
  assert.equal(f.listeners(), 0); assert.equal(f.webContents.listenerCount('before-mouse-event'), 0);
  assert.equal(f.timers.size, 0); assert.equal(f.scope.__mouse647AccountClick, undefined);
  assert.ok(f.deadlineLabels.every(value => value.maximum === 12000));
  assert.doesNotMatch(JSON.stringify(row.delivery), /do not retain this secret|value|textContent|innerHTML/);
});

test('passive pre-hit diagnostics distinguish disabled, missing and covered targets without posting input', async () => {
  for (const kind of ['disabled', 'missing', 'covered']) {
    const f = fixture({platform: 'darwin'}), readiness = [], button = f.scope.document.querySelector(f.args.selector);
    button.isConnected = true;
    if (kind === 'disabled') button.disabled = true;
    if (kind === 'missing') {
      const query = f.scope.document.querySelector;
      f.scope.document.querySelector = selector => selector === f.args.selector ? null : query(selector);
    }
    if (kind === 'covered') f.scope.document.elementFromPoint = () => ({tagName: 'DIV', className: 'private-text-not-to-retain'});
    await assert.rejects(smoke.postNativeClick({...f.args, readinessLedger: readiness}), /account native hit target/);
    assert.equal(f.posts(), 0);assert.equal(f.moves(), 0);assert.deepEqual(f.ledger, []);
    assert.equal(readiness.length, 1);assert.equal(readiness[0].samples, 3);assert.equal(readiness[0].completed, false);
    assert.equal(readiness[0].kind, 'pre-native-hit-readiness');assert.equal(readiness[0].diagnosticOnly, true);
    for (const sample of [readiness[0].first, readiness[0].last]) {
      assert.equal(sample.target.ready, false);
      assert.equal(sample.target.reason, kind === 'missing' ? 'missing' : kind === 'disabled' ? 'hidden or disabled' : 'covered or clipped');
      assert.equal(sample.target.present, kind !== 'missing');
      assert.equal(sample.target.disabled, kind === 'missing' ? null : kind === 'disabled');
      assert.equal(sample.target.point, null);
      assert.deepEqual(sample.target.viewport, {width: 1200, height: 794});
      if (kind === 'covered') assert.deepEqual(sample.target.clip, {left: 0, top: 0, right: 1200, bottom: 794});
      if (kind !== 'missing') assert.deepEqual(sample.target.bounds, {x: 790, y: 305, width: 40, height: 40});
    }
    assert.equal(f.calls.length, 3, 'Diagnostics piggyback each existing renderer hit read');
    assert.doesNotMatch(JSON.stringify(readiness), /private-text-not-to-retain|value|textContent|innerHTML/);
    assert.equal(f.listeners(), 0);assert.equal(f.timers.size, 0);
  }
});

test('bounded hit readiness preserves first failure and final success before exactly one existing native click', async () => {
  const f = fixture({platform: 'darwin'}), button = f.scope.document.querySelector(f.args.selector);
  const readiness = Array.from({length: 64}, (_, index) => ({older: index}));button.disabled = true;
  const until = async (check, label, ...rest) => {
    if (!label.startsWith('account native hit target')) return f.args.until(check, label, ...rest);
    assert.equal(rest.length, 0, 'The retained hit-target budget is not replaced');
    assert.equal(await check(), false);button.disabled = false;assert.equal(await check(), true);
  };
  const row = await smoke.postNativeClick({...f.args, until, readinessLedger: readiness});
  const record = readiness.at(-1);
  assert.equal(readiness.length, 64);assert.equal(readiness[0].older, 1);
  assert.equal(record.samples, 2);assert.equal(record.first.target.disabled, true);assert.equal(record.first.target.ready, false);
  assert.equal(record.last.target.disabled, false);assert.equal(record.last.target.ready, true);assert.equal(record.completed, true);
  assert.equal(f.moves(), 1);assert.equal(f.posts(), 1);assert.equal(f.ledger.length, 1);assert.equal(row.posted, true);
  assert.equal(row.pointerReadiness.budgetMs, 12000);assert.equal(row.pointerReadiness.completed, true);
});

test('a passive context diagnostic failure cannot change the hit gate or leak its error message', async () => {
  for (const disabled of [false, true]) {
    const f = fixture(), readiness = [];
    f.scope.document.querySelector(f.args.selector).disabled = disabled;
    const operation = smoke.postNativeClick({...f.args, readinessLedger: readiness,
      readinessContext: function () {throw Error('synthetic secret context');}});
    if (disabled) await assert.rejects(operation, /account native hit target/);else await operation;
    assert.equal(f.posts(), disabled ? 0 : 1);assert.equal(f.ledger.length, disabled ? 0 : 1);
    assert.equal(readiness[0].last.target.disabled, disabled);
    assert.equal(readiness[0].last.diagnosticError, 'readback-failed');
    assert.doesNotMatch(JSON.stringify(readiness), /synthetic secret context/);
  }
});

test('window capture retains a document-swallowed trusted click on timeout without satisfying or repeating the gate', async () => {
  const f = fixture({swallow: true});
  await assert.rejects(smoke.postNativeClick(f.args), /Account fixture timeout: account trusted native click/);
  const row = f.ledger[0], click = row.delivery.afterDOM.events.find(event => event.type === 'click');
  assert.deepEqual(row.events, []); assert.equal(row.observedAt, undefined); assert.equal(f.posts(), 1);
  assert.equal(click.trusted, true); assert.equal(click.matches, true); assert.equal(click.defaultPrevented, false);
  assert.equal(click.defaultPreventedAtRead, true); assert.equal(f.prevented(), 0);
  assert.equal(row.delivery.nativeEvents.length, 2); assert.equal(f.listeners(), 0); assert.equal(f.timers.size, 0);
  assert.equal(f.webContents.listenerCount('before-mouse-event'), 0);
});

test('trace separates no native delivery from native delivery without DOM delivery, preserving the same failed click predicate', async () => {
  for (const nativeDelivered of [false, true]) {
    const f = fixture({delivered: false, nativeDelivered});
    await assert.rejects(smoke.postNativeClick(f.args), /Account fixture timeout: account trusted native click/);
    const row = f.ledger[0];
    assert.equal(f.posts(), 1); assert.equal(row.delivery.nativeEvents.length, nativeDelivered ? 2 : 0);
    assert.deepEqual(row.delivery.afterDOM.events, []); assert.deepEqual(row.events, []);
    assert.equal(row.delivery.afterDOM.state.target.id, 'account-register-tab');
    assert.equal(f.listeners(), 0); assert.equal(f.webContents.listenerCount('before-mouse-event'), 0);
  }
});

test('diagnostic events never accept untrusted or different targets and cleanup failure cannot replace the click timeout', async () => {
  for (const options of [{trusted: false}, {matches: false}, {swallow: true, readbackFailure: true}]) {
    const f = fixture(options);
    await assert.rejects(smoke.postNativeClick(f.args), /Account fixture timeout: account trusted native click/);
    assert.equal(f.posts(), 1); assert.equal(f.ledger[0].observedAt, undefined); assert.equal(f.listeners(), 0);
    assert.equal(f.webContents.listenerCount('before-mouse-event'), 0);
    if (options.readbackFailure) assert.deepEqual(f.ledger[0].delivery.afterDOM, {error: 'RendererReadbackError'});
  }
});

test('destroyed native View getters and presentation diagnostics cannot prevent one click or mask its original result', async () => {
  const success = fixture();
  Object.defineProperty(success.win.contentView.children[0], 'webContents', {get() { throw Object.assign(Error('destroyed guest'), {name: 'DestroyedViewError'}); }});
  Object.defineProperty(success.args.nativeInput, 'testWindowPresentation', {get() { throw Object.assign(Error('destroyed native probe'), {name: 'NativeProbeError'}); }});
  const row = await smoke.postNativeClick(success.args);
  assert.equal(success.posts(), 1); assert.ok(row.observedAt);
  assert.deepEqual(row.delivery.beforeNative, {error: 'NativeProbeError'});
  assert.deepEqual(row.delivery.afterNative, {error: 'NativeProbeError'});
  const child = fixture();
  Object.defineProperty(child.win.contentView.children[0], 'webContents', {get() { throw Object.assign(Error('destroyed guest'), {name: 'DestroyedViewError'}); }});
  assert.deepEqual(smoke.accountClickNativeState(child.win, child.args.nativeInput).rootChildren[0], {error: 'DestroyedViewError'});
  const failure = fixture({swallow: true});
  Object.defineProperty(failure.win, 'mouseShellView', {get() { throw Object.assign(Error('destroyed shell'), {name: 'DestroyedViewError'}); }});
  await assert.rejects(smoke.postNativeClick(failure.args), /Account fixture timeout: account trusted native click/);
  assert.equal(failure.posts(), 1); assert.equal(failure.ledger[0].observedAt, undefined);
  assert.deepEqual(failure.ledger[0].delivery.afterNative, {error: 'DestroyedViewError'});
  assert.equal(failure.listeners(), 0); assert.equal(failure.webContents.listenerCount('before-mouse-event'), 0);
});

test('a hung renderer diagnostic ends at one second, preserves the original click timeout and leaves bounded self-cleanup', async t => {
  const f = fixture({swallow: true, readbackHang: true});
  t.mock.timers.enable({apis: ['setTimeout']});
  let settled = false;
  const result = smoke.postNativeClick(f.args).finally(() => { settled = true; });
  const rejected = assert.rejects(result, /Account fixture timeout: account trusted native click/);
  await f.readbackStarted;
  t.mock.timers.tick(999); await Promise.resolve(); assert.equal(settled, false);
  t.mock.timers.tick(1); await rejected;
  assert.equal(f.posts(), 1); assert.equal(f.webContents.listenerCount('before-mouse-event'), 0);
  assert.deepEqual(f.ledger[0].delivery.afterDOM, {error: 'DiagnosticTimeout'});
  for (const callback of [...f.timers.values()]) callback();
  assert.equal(f.listeners(), 0); assert.equal(f.timers.size, 0);
  f.scope.__mouse647AccountClick.dispose();
});

test('passive renderer trace caps records and self-removes listeners even when no readback arrives', () => {
  const f = fixture();
  smoke.installAccountClickTrace({selector: f.args.selector, point: {x: 810, y: 325}}, f.scope);
  for (let i = 0; i < 100; i++) f.emit('pointerdown');
  const trace = f.scope.__mouse647AccountClick, read = trace.read();
  assert.equal(read.events.length, 48); assert.equal(read.dropped, 52); assert.equal(f.prevented(), 0);
  for (const callback of [...f.timers.values()]) callback();
  assert.equal(f.listeners(), 0); assert.equal(f.timers.size, 0);
  assert.equal(trace.read().events.length, 48, 'Expiry retains the bounded evidence for later readback');
  trace.dispose(); assert.equal(f.scope.__mouse647AccountClick, undefined);
});

test('Mac observes one trusted native move before one unchanged click within the same absolute 12-second budget', async () => {
  const f = fixture({platform: 'darwin', pointerReadElapsed: 9000});
  const row = await smoke.postNativeClick(f.args), readiness = row.pointerReadiness;
  assert.equal(f.moves(), 1); assert.equal(f.posts(), 1); assert.equal(f.prevented(), 0);
  assert.equal(readiness.completed, true); assert.equal(readiness.deadlineAt, row.at + 12000);
  assert.equal(readiness.budgetMs, 12000); assert.equal(readiness.source, 'CGEvent');
  assert.deepEqual(readiness.clientPoint, f.expectedClient); assert.equal(readiness.events.length, 1);
  assert.equal(readiness.events[0].trusted, true); assert.equal(readiness.events[0].matches, true);
  assert.equal(row.events.some(event => event.type === 'click' && event.trusted && event.matches), true);
  assert.equal(f.deadlineLabels.find(value => value.label.startsWith('account trusted native pointer')).maximum, 12000);
  assert.equal(f.deadlineLabels.find(value => value.label.startsWith('account trusted native click')).maximum, 3000);
  assert.equal(f.listeners(), 0); assert.equal(f.webContents.listenerCount('before-mouse-event'), 0); assert.equal(f.timers.size, 0);
});

test('Mac pointer readiness rejects missing, untrusted, wrong-target and wrong-coordinate movement before any click', async () => {
  for (const options of [{pointerDelivered: false}, {pointerTrusted: false}, {pointerMatches: false}, {pointerDX: 2}, {pointerDY: 2}]) {
    const f = fixture({platform: 'darwin', ...options});
    await assert.rejects(smoke.postNativeClick(f.args), /Account fixture timeout: account trusted native pointer/);
    assert.equal(f.moves(), 1); assert.equal(f.posts(), 0); assert.equal(f.ledger[0].posted, false);
    assert.equal(f.ledger[0].pointerReadiness.completed, false); assert.equal(f.listeners(), 0);
    assert.equal(f.webContents.listenerCount('before-mouse-event'), 0); assert.equal(f.timers.size, 0);
  }
});

test('Mac movement receipt cannot replace missing, untrusted or wrong-target click acceptance', async () => {
  for (const options of [{delivered: false}, {trusted: false}, {matches: false}]) {
    const f = fixture({platform: 'darwin', ...options});
    await assert.rejects(smoke.postNativeClick(f.args), /Account fixture timeout: account trusted native click/);
    assert.equal(f.moves(), 1); assert.equal(f.posts(), 1); assert.equal(f.ledger[0].pointerReadiness.completed, true);
    assert.equal(f.ledger[0].observedAt, undefined); assert.equal(f.listeners(), 0);
  }
});

test('Mac pointer posting and observer errors propagate without clicking or retrying', async () => {
  for (const options of [{pointerResult: {warpResult: 1, postAccess: true}}, {pointerResult: {warpResult: 0, postAccess: false}},
    {pointerFailure: true}, {pointerReadFailure: true}]) {
    const f = fixture({platform: 'darwin', ...options});
    await assert.rejects(smoke.postNativeClick(f.args));
    assert.equal(f.moves(), 1); assert.equal(f.posts(), 0); assert.equal(f.listeners(), 0);
    assert.equal(f.webContents.listenerCount('before-mouse-event'), 0);
  }
});

test('Mac move coordinates come from the rounded screen point and accept only one native pixel of rounding', async () => {
  const settings = {platform: 'darwin', zoom: 1.25, origin: {x: 4.2, y: 29.3}};
  const f = fixture(settings), row = await smoke.postNativeClick(f.args);
  assert.deepEqual(row.pointerReadiness.clientPoint, f.expectedClient);
  assert.notDeepEqual(f.expectedClient, row.clientPoint); assert.equal(row.pointerReadiness.tolerance, .8);
  assert.equal(f.moves(), 1); assert.equal(f.posts(), 1);
  const wrong = fixture({...settings, pointerDX: 1});
  await assert.rejects(smoke.postNativeClick(wrong.args), /account trusted native pointer/);
  assert.equal(wrong.moves(), 1); assert.equal(wrong.posts(), 0);
});

test('Mac starts a fresh pointer trace and cannot use movement retained by an earlier action', async () => {
  const f = fixture({platform: 'darwin', pointerDelivered: false});
  smoke.installAccountClickTrace({selector: f.args.selector, point: f.expectedClient, observePointer: true}, f.scope);
  f.emit('pointermove'); assert.equal(f.scope.__mouse647AccountClick.read().events.length, 1);
  await assert.rejects(smoke.postNativeClick(f.args), /account trusted native pointer/);
  assert.equal(f.moves(), 1); assert.equal(f.posts(), 0); assert.equal(f.listeners(), 0);
});

test('Mac never clicks after a late asynchronous readiness read exhausts the shared deadline', async () => {
  const f = fixture({platform: 'darwin', deferPointerRead: true});
  const rejected = assert.rejects(smoke.postNativeClick(f.args), /account trusted native pointer/);
  while (!f.pointerReadPending()) await Promise.resolve();
  f.advance(12000); f.releasePointerRead(); await rejected;
  assert.equal(f.moves(), 1); assert.equal(f.posts(), 0); assert.equal(f.ledger[0].pointerReadiness.completed, false);
  assert.equal(f.listeners(), 0); assert.equal(f.timers.size, 0);
});

test('Mac readiness timeout cannot resume posting when its abandoned renderer read resolves later', async t => {
  const f = fixture({platform: 'darwin', deferPointerRead: true});
  t.mock.timers.enable({apis: ['setTimeout']});
  const rejected = assert.rejects(smoke.postNativeClick(f.args), /account trusted native pointer/);
  while (!f.pointerReadPending()) await Promise.resolve();
  f.advance(12000); t.mock.timers.tick(12000); await rejected;
  assert.equal(f.moves(), 1); assert.equal(f.posts(), 0); assert.equal(f.listeners(), 0);
  f.releasePointerRead(); for (let i = 0; i < 5; i++) await Promise.resolve();
  assert.equal(f.posts(), 0); assert.equal(f.ledger[0].observedAt, undefined);
});

test('Mac checks the outer field guard and absolute deadline immediately before every native post', async () => {
  for (const afterMove of [false, true]) {
    const f = fixture({platform: 'darwin'}); let guards = 0;
    f.args.beforePost = () => { if (++guards === (afterMove ? 2 : 1)) throw Error('owned outer field deadline'); };
    await assert.rejects(smoke.postNativeClick(f.args), /owned outer field deadline/);
    assert.equal(f.moves(), afterMove ? 1 : 0); assert.equal(f.posts(), 0); assert.equal(f.listeners(), 0);
  }
  const expired = fixture({platform: 'darwin'});
  expired.args.beforePost = () => expired.advance(12000);
  await assert.rejects(smoke.postNativeClick(expired.args), /account native pointer post/);
  assert.equal(expired.moves(), 0); assert.equal(expired.posts(), 0);
});

test('Windows retains one click with no pointer readiness or additional wait', async () => {
  const f = fixture({platform: 'win32'}), row = await smoke.postNativeClick(f.args);
  assert.equal(f.moves(), 0); assert.equal(f.posts(), 1); assert.equal(row.source, 'User32');
  assert.equal(row.pointerReadiness, undefined);
  assert.deepEqual(f.deadlineLabels.map(value => value.label), ['account native hit target ' + f.args.selector, 'account trusted native click ' + f.args.selector]);
});

test('Mac pointer trace stays bounded and releases pending event references on read and expiry', () => {
  const f = fixture({platform: 'darwin'});
  smoke.installAccountClickTrace({selector: f.args.selector, point: f.expectedClient, observePointer: true}, f.scope);
  for (let i = 0; i < 100; i++) f.emit('pointermove');
  const trace = f.scope.__mouse647AccountClick, read = trace.read();
  assert.equal(read.events.length, 48); assert.equal(read.dropped, 52);
  assert.ok(read.events.every(event => event.defaultPreventedAtRead === false));
  for (const callback of [...f.timers.values()]) callback();
  assert.equal(f.listeners(), 0); assert.equal(f.timers.size, 0); trace.dispose();
});

test('installed59 presentation refuses hidden documents, stale viewports and stale native shell bounds before any input', async () => {
  for (const change of [f => { f.scope.document.visibilityState = 'hidden'; },
    f => { f.scope.innerWidth = 1440; }, f => { f.win.mouseShellView.getBounds = () => ({x: 0, y: 0, width: 1440, height: 960}); }]) {
    const f = fixture({platform: 'darwin'}); change(f);
    f.args.settlePresentation = selector => smoke.nativeClickPresentation({...f.args, selector});
    await assert.rejects(smoke.postNativeClick(f.args), /account native hit target/);
    assert.equal(f.moves(), 0); assert.equal(f.posts(), 0); assert.deepEqual(f.ledger, []);
  }
});

test('installed59 presentation waits for actual native pane bounds, independently of the logical layout receipt', async () => {
  const f = fixture({platform: 'darwin'}), button = f.scope.document.querySelector(f.args.selector);
  const expected = {x: 0, y: 68, width: 509, height: 576}, old = {x: 0, y: 68, width: 717, height: 610};
  button.closest = selector => selector === '.pane' ? {dataset: {pane: 'p1'}, querySelector: () => ({getBoundingClientRect: () => expected})} : null;
  f.scope.MouseTest.paneTabId = () => 'owned-tab'; f.scope.MouseTest.model.state = {tabs: [{id: 'owned-tab', internal: false}]};
  let actual = old;
  const page = {bounds: expected, view: {getBounds: () => actual}}, browser = {tabs: new Map([['owned-tab', page]])};
  const read = () => smoke.nativeClickPresentation({...f.args, browser});
  const before = await read(); assert.equal(before.ready, false); assert.deepEqual(before.state.pane.native, old);
  actual = expected; const after = await read(); assert.equal(after.ready, true);
  page.bounds = old; assert.equal((await read()).ready, false);
  assert.equal(f.moves(), 0); assert.equal(f.posts(), 0);
});

test('installed59 acquires the new target only after the fullscreen document becomes visible and agrees with its native frame', async () => {
  const f = fixture({platform: 'darwin'}); let reads = 0;
  f.scope.document.visibilityState = 'hidden'; f.scope.innerWidth = 1440;
  f.args.settlePresentation = async selector => {
    const sample = await smoke.nativeClickPresentation({...f.args, selector});
    if (++reads === 1) {
      f.scope.document.visibilityState = 'visible'; f.scope.innerWidth = 1200;
      Object.assign(f.rect, {x: 582, left: 582, right: 622});
    }
    return sample;
  };
  const row = await smoke.postNativeClick(f.args);
  assert.equal(row.clientPoint.x, 602); assert.equal(row.presentationReadiness.initial.visibility, 'visible');
  assert.equal(row.presentationReadiness.initial.viewport.width, 1200);
  assert.equal(f.moves(), 1); assert.equal(f.posts(), 1); assert.equal(row.pointerReadiness.completed, true);
  assert.equal(row.presentationReadiness.retargets, 0);
});

test('installed59 remeasures a moved target after trusted pointer delivery and proves a fresh move before its one click', async () => {
  const options = {platform: 'darwin'}, f = fixture(options);
  f.args.settlePresentation = selector => smoke.nativeClickPresentation({...f.args, selector});
  options.afterPointer = count => { if (count === 1) Object.assign(f.rect, {x: 582, left: 582, right: 622}); };
  const row = await smoke.postNativeClick(f.args);
  assert.equal(f.moves(), 2); assert.equal(f.posts(), 1); assert.equal(row.presentationReadiness.retargets, 1);
  assert.equal(row.pointerAttempts.length, 1); assert.equal(row.pointerAttempts[0].clientPoint.x, 810);
  assert.equal(row.pointerAttempts[0].completed, false); assert.equal(row.pointerAttempts[0].events[0].matches, true);
  assert.equal(row.clientPoint.x, 602); assert.equal(row.pointerReadiness.clientPoint.x, 602);
  assert.equal(row.pointerReadiness.events[0].x, 602); assert.equal(row.pointerReadiness.completed, true);
  assert.equal(row.pointerReadiness.deadlineAt, row.at + 12000); assert.equal(row.events[0].matches, true);
  assert.equal(f.listeners(), 0); assert.equal(f.timers.size, 0);
});

test('installed59 replaced target at unchanged coordinates needs a new generation and fresh trusted move', async () => {
  const options = {platform: 'darwin'}, f = fixture(options);
  f.args.settlePresentation = selector => smoke.nativeClickPresentation({...f.args, selector});
  options.afterPointer = count => { if (count === 1) {
    const old = f.scope.document.querySelector(f.args.selector), replacement = {...old, id: 'new-owned-button'};
    replacement.contains = element => element === replacement;
    const query = f.scope.document.querySelector;
    f.scope.document.querySelector = selector => selector === f.args.selector ? replacement : query(selector);
    f.scope.document.elementFromPoint = () => replacement;
  } };
  const row = await smoke.postNativeClick(f.args);
  assert.equal(f.moves(), 2); assert.equal(f.posts(), 1); assert.equal(row.presentationReadiness.retargets, 1);
  assert.deepEqual(row.pointerAttempts[0].point, row.pointerReadiness.point);
  assert.equal(row.pointerReadiness.events[0].target.id, 'new-owned-button');
  assert.equal(row.events.some(event => event.type === 'click' && event.trusted && event.matches), true);
});

test('installed59 retargeting cannot extend the original pointer deadline or click after the deadline', async () => {
  const options = {platform: 'darwin'}, f = fixture(options);
  f.args.settlePresentation = selector => smoke.nativeClickPresentation({...f.args, selector});
  options.afterPointer = count => {
    if (count === 1) { Object.assign(f.rect, {x: 582, left: 582, right: 622}); f.advance(11000); }
    else f.advance(1000);
  };
  await assert.rejects(smoke.postNativeClick(f.args), /account native pointer post/);
  assert.equal(f.moves(), 2); assert.equal(f.posts(), 0);
  assert.equal(f.ledger[0].pointerReadiness.deadlineAt, f.ledger[0].at + 12000);
  assert.equal(f.ledger[0].posted, false); assert.equal(f.listeners(), 0); assert.equal(f.timers.size, 0);
});

function connectionFixture(options = {}) {
  const fs = require('node:fs'), path = require('node:path');
  const connections = require('./mouse-665-connections-smoke.cjs');
  const source = fs.readFileSync(path.join(__dirname, 'mouse-665-connections-smoke.cjs'), 'utf8');
  const inputOptions = {platform: 'darwin', ...options}, f = fixture(inputOptions);
  const state = {app: true, window: true, contents: true}, report = {nativeInputs: f.ledger, checks: {}}, calls = [];
  const app = {isActive: () => options.readActive?.(state, report) ?? state.app,
    focus() { calls.push('app.focus'); if (!options.neverFocused) state.app = true; }};
  f.win.isFocused = () => state.window;
  f.win.show = () => calls.push('window.show');
  f.win.focus = () => { calls.push('window.focus'); if (!options.neverFocused) state.window = true; };
  f.webContents.isFocused = () => state.contents;
  f.webContents.focus = () => { calls.push('contents.focus'); if (!options.neverFocused) state.contents = true; };
  const originalJS = f.args.js;
  const js = async script => {
    if (script.includes('?.scrollIntoView(')) return;
    const value = await originalJS(script);
    if (script.includes('targetCurrent:globalThis.__mouse647AccountClick')) await options.presentationRead?.(f, state, report);
    return value;
  };
  const originalClick = f.args.nativeInput.testClick;
  f.args.nativeInput.testClick = (...args) => {
    calls.push('native.click');
    // An unfocused post remains a real attempted post in the model; it cannot
    // manufacture delivery. The old caller must fail on the actual click gate.
    if (!(state.app && state.window && state.contents)) {
      const previous = {delivered: inputOptions.delivered, nativeDelivered: inputOptions.nativeDelivered};
      inputOptions.delivered = inputOptions.nativeDelivered = false;
      try { return originalClick(...args); } finally { Object.assign(inputOptions, previous); }
    }
    return originalClick(...args);
  };
  const originalUntil = f.args.until;
  const until = async (check, label, maximum) => {
    const value = await originalUntil(check, label, maximum);
    if (label === 'owned native focus') await options.focusCompleted?.(f, state, report);
    return value;
  };
  const focusSource = source.slice(source.indexOf(' async function focus('), source.indexOf(' async function click('));
  const focus = new Function('app', 'win', 'mainGeometry', 'flashService', 'until', focusSource + ';return focus;')(
    app, f.win, {checkpoint: name => calls.push(name)}, {}, until);
  const clickSource = source.slice(source.indexOf(' async function click('), source.indexOf(' async function installObserver('));
  const currentPost = args => connections.postConnectionClick({...args, platform: 'darwin', now: f.args.now});
  const click = new Function('app', 'focus', 'win', 'execute', 'browser', 'nativeInput', 'until', 'report', 'require',
    'postConnectionClick', 'labelConnectionInput', 'flashService', 'peer', clickSource + ';return click;')(
    app, focus, f.win, (_contents, script) => js(script), null, f.args.nativeInput, until, report,
    name => { assert.equal(name, './mouse-645-account-smoke.cjs'); return {...smoke, postNativeClick: args => smoke.postNativeClick({...args, platform: 'darwin', now: f.args.now})}; },
    currentPost, connections.labelConnectionInput, {}, null);
  return {...f, state, report, connectionCalls: calls, click: () => click(f.args.selector)};
}

test('installed65 connections rechecks native foreground after a late renderer await before its one trusted click', async () => {
  let blurred = false;
  const f = connectionFixture({presentationRead: async (f, state) => {
    if (f.moves() === 1 && !blurred) { blurred = true; state.app = state.window = state.contents = false; f.advance(200); }
  }});
  const row = await f.click();
  assert.equal(blurred, true); assert.equal(f.moves(), 1); assert.equal(f.posts(), 1);
  assert.equal(row.events.some(event => event.type === 'click' && event.trusted && event.matches), true);
  assert.equal(row.foregroundReadiness.firstUnfocused.phase, 'after-presentation');
  assert.equal(row.foregroundReadiness.firstUnfocused.windowFocused, false);
  assert.equal(row.foregroundReadiness.recoveryRequests, 1); assert.equal(row.foregroundReadiness.postChecks, 2);
  assert.equal(f.connectionCalls.filter(value => value === 'app.focus').length, 1);
  assert.deepEqual(row.presentationReadiness.final.foreground, {appActive: true, windowFocused: true, contentsFocused: true});
  assert.deepEqual(row.point, f.expectedPoint); assert.equal(row.surface, 'main');
  assert.equal(row.absoluteDeadline, row.foregroundReadiness.startedAt + 12000);
  assert.equal(row.pointerReadiness.deadlineAt, row.absoluteDeadline);
  assert.equal(f.listeners(), 0); assert.equal(f.webContents.listenerCount('before-mouse-event'), 0); assert.equal(f.timers.size, 0);
});

test('installed65 connections refuse a late native blur at the synchronous post boundary', async () => {
  const f = connectionFixture({readActive: (state, report) => report.checks.lastNativeForeground?.postChecks === 2 ? false : state.app});
  await assert.rejects(f.click(), /actual focused owner/);
  assert.equal(f.moves(), 1); assert.equal(f.posts(), 0); assert.equal(f.ledger[0].posted, false);
  assert.equal(f.ledger[0].foregroundReadiness.last.phase, 'before-native-post');
  assert.equal(f.ledger[0].foregroundReadiness.last.appActive, false);
  assert.equal(f.listeners(), 0); assert.equal(f.webContents.listenerCount('before-mouse-event'), 0);
});

test('installed65 connections recovery cannot renew the original 12-second deadline or accept absent focus', async () => {
  for (const expired of [false, true]) {
    let blurred = false;
    const f = connectionFixture({neverFocused: !expired, presentationRead: async (f, state) => {
      if (f.moves() === 1 && !blurred) { blurred = true; state.app = state.window = state.contents = false; }
    }, focusCompleted: (f, _state, report) => { if (report.checks.lastNativeForeground?.recoveryRequests === 1) f.advance(12000); }});
    await assert.rejects(f.click(), /timeout/);
    assert.equal(f.moves(), 1); assert.equal(f.posts(), 0); assert.equal(f.ledger[0].posted, false);
    assert.equal(f.ledger[0].absoluteDeadline, f.ledger[0].foregroundReadiness.startedAt + 12000);
    assert.equal(f.ledger[0].foregroundReadiness.recoveryRequests, 1);
    assert.equal(f.listeners(), 0); assert.equal(f.webContents.listenerCount('before-mouse-event'), 0); assert.equal(f.timers.size, 0);
  }
});

test('installed65 connections foreground does not replace the original click delivery or presentation gates', async () => {
  const f = connectionFixture({delivered: false});
  await assert.rejects(f.click(), /account trusted native click/);
  assert.equal(f.moves(), 1); assert.equal(f.posts(), 1); assert.equal(f.ledger[0].posted, true);
  assert.equal(f.ledger[0].events.some(event => event.type === 'click'), false);
  const hidden = connectionFixture(); hidden.scope.document.visibilityState = 'hidden';
  await assert.rejects(hidden.click(), /account native hit target/);
  assert.equal(hidden.moves(), 0); assert.equal(hidden.posts(), 0);
});

test('installed65 connections cannot post later when abandoned focus recovery resolves after the deadline', async t => {
  let blurred = false, releaseFocus;
  const f = connectionFixture({presentationRead: async (f, state) => {
    if (f.moves() === 1 && !blurred) { blurred = true; state.app = state.window = state.contents = false; }
  }, focusCompleted: async (_f, _state, report) => {
    if (report.checks.lastNativeForeground?.recoveryRequests === 1) await new Promise(resolve => { releaseFocus = resolve; });
  }});
  t.mock.timers.enable({apis: ['setTimeout']});
  const rejected = assert.rejects(f.click(), /timeout/);
  while (!releaseFocus) await Promise.resolve();
  f.advance(12000); t.mock.timers.tick(12000); await rejected;
  assert.equal(f.moves(), 1); assert.equal(f.posts(), 0); assert.equal(f.listeners(), 0);
  releaseFocus(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.posts(), 0); assert.equal(f.ledger[0].posted, false);
  assert.equal(f.ledger[0].foregroundReadiness.postChecks, 1);
});

function nativeFolderFixture(options = {}) {
  const fs = require('node:fs'), path = require('node:path'), {createHash} = require('node:crypto');
  const connections = require('./mouse-665-connections-smoke.cjs');
  const source = fs.readFileSync(path.join(__dirname, 'mouse-665-connections-smoke.cjs'), 'utf8');
  const config = {downloads: '/owned/downloads'}, folderCalls = [], folderHandoffs = [], calls = [];
  const bytes = Buffer.from('Mouse60 owned Flash receipt\n'.repeat(8192));
  const row = {id: 'flash:' + 'a'.repeat(32) + ':' + 'b'.repeat(32), source: 'flash', path: '/owned/downloads/receipt/mouse660-owned.txt',
    filename: 'mouse660-owned.txt', state: 'completed', received: bytes.length, total: bytes.length};
  let clock = 1000, readyAt = Infinity, front = {appActive: true, selfFrontmost: true, finderFrontmost: false}, reads = 0;
  const snapshot = () => ({at: clock, ...(clock >= readyAt ? options.finderState || {appActive: false, selfFrontmost: false, finderFrontmost: true} : front)});
  const nativeInput = {testWorkspaceFrontmost() { reads++; if (options.queryError) throw Error('workspace query failed'); return options.snapshot ? options.snapshot(snapshot()) : snapshot(); }};
  const oldOpenPath = async function(file) { assert.equal(this, shell); calls.push({kind: 'open', file}); if (options.actionError) throw Error('original open failed'); readyAt = clock + (options.delay ?? 80); return options.openResult ?? ''; };
  const oldShowItem = function(file) { assert.equal(this, shell); calls.push({kind: 'show', file}); if (options.actionError) throw Error('original show failed'); readyAt = clock + (options.delay ?? 80); };
  const shell = {openPath: oldOpenPath, showItemInFolder: oldShowItem};
  const wrappers = source.slice(source.indexOf('  shell.openPath=async file=>'), source.indexOf("\n  if(mode==='read')"));
  assert.ok(wrappers.includes('oldOpenPath.call(shell,file)') && wrappers.includes('oldShowItem.call(shell,file)'));
  new Function('shell', 'oldOpenPath', 'oldShowItem', 'config', 'path', 'folderCalls', 'assert', 'nativeInput', 'folderHandoffs', 'beginNativeFolderHandoff', wrappers)(
    shell, oldOpenPath, oldShowItem, config, path, folderCalls, assert, nativeInput, folderHandoffs, connections.beginNativeFolderHandoff);
  const untilSource = source.slice(source.indexOf(' const until=async'), source.indexOf(' const bounded=async'));
  const deadline = clock + 50000;
  const until = new Function('Date', 'deadline', 'pause', untilSource + ';return until;')(
    {now: () => clock}, deadline, async ms => { clock += ms; });
  const click = async selector => {
    calls.push({kind: 'click', selector});
    if (selector === '#downloads-button') { readyAt = Infinity; front = {appActive: true, selfFrontmost: true, finderFrontmost: false}; return; }
    if (selector === '#open-received-folder') { await shell.openPath(config.downloads); return; }
    if (selector.includes('.library-actions button:nth-child(2)')) { shell.showItemInFolder(row.path); return; }
    assert.equal(selector, '#library-close');
    assert.equal(snapshot().finderFrontmost, true, 'The actual history must observe Finder before its next focus/click');
    readyAt = Infinity; front = {appActive: true, selfFrontmost: true, finderFrontmost: false};
  };
  const historySource = source.slice(source.indexOf(' async function history('), source.indexOf('\n try{', source.indexOf(' async function history(')));
  const history = new Function('libraryService', 'fs', 'config', 'path', 'assert', 'sha', 'click', 'until', 'mainJS', 'folderCalls', 'screenshot',
    'nativeInput', 'nativeFolderHandoffReady', historySource + ';return history;')(
    {flush: async () => {}, library: {data: {downloads: [row]}}},
    {readFile: async file => { assert.equal(file, row.path); return bytes; }, stat: async file => { assert.equal(file, row.path); return {ino: 41, mtimeMs: 900}; }},
    config, path, assert, value => createHash('sha256').update(value).digest('hex'), click, until,
    async script => script.includes('row.querySelector') ? {name: row.filename, detail: 'Флэш', actions: ['Открыть', 'Открыть папку']} : true,
    folderCalls, async name => { calls.push({kind: 'screenshot', name}); }, nativeInput, connections.nativeFolderHandoffReady);
  const openStart = source.indexOf("const before=folderCalls.length;await click('#open-received-folder'");
  const openSource = source.slice(openStart, source.indexOf('\n    report.checks.flash=', openStart));
  const open = new Function('folderCalls', 'click', 'flashService', 'until', 'assert', 'nativeInput', 'nativeFolderHandoffReady',
    'return(async()=>{' + openSource + '})()');
  return {history, open: () => open(folderCalls, click, {}, until, assert, nativeInput, connections.nativeFolderHandoffReady),
    shell, folderCalls, folderHandoffs, calls, row, snapshot, reads: () => reads, clock: () => clock, deadline,
    front: state => { readyAt = Infinity; front = state; }};
}

test('installed65 actual history and receipt wait for Finder handoff before the next owned action', async () => {
  const f = nativeFolderFixture();
  const history = await f.history(false);
  assert.equal(f.calls.filter(row => row.kind === 'open').length, 0);
  assert.equal(f.calls.filter(row => row.kind === 'show').length, 1);
  assert.equal(f.calls.filter(row => row.kind === 'click' && row.selector === '#library-close').length, 1);
  assert.deepEqual(f.folderHandoffs.map(row => row.kind), ['show']);
  const open = nativeFolderFixture(); await open.open();
  assert.equal(open.snapshot().finderFrontmost, true); assert.equal(open.calls.filter(row => row.kind === 'open').length, 1);
  assert.deepEqual(open.folderHandoffs.map(row => row.kind), ['open']);
  for (const row of [...open.folderHandoffs, ...f.folderHandoffs]) {
    assert.equal(row.before.selfFrontmost, true); assert.equal(row.before.appActive, true); assert.equal(row.before.finderFrontmost, false);
    assert.equal(row.returned, true); assert.equal(row.completed, true); assert.ok(row.samples >= 3);
    assert.deepEqual({...row.last, at: 0}, {at: 0, appActive: false, selfFrontmost: false, finderFrontmost: true});
  }
  assert.equal(history.nativeFolderOpened, true);
  assert.equal('handoff' in history, false); assert.equal('nativeFolderHandoffs' in history, false);
  const restarted = await f.history(true);
  assert.deepEqual({...restarted, afterRelaunch: false}, history);
});

test('installed65 Finder wait retains the original action budget and refuses another application or an active Mouse', async () => {
  for (const finderState of [
    {appActive: false, selfFrontmost: false, finderFrontmost: false},
    {appActive: true, selfFrontmost: false, finderFrontmost: true}
  ]) {
    const f = nativeFolderFixture({finderState});
    await assert.rejects(f.history(false), /Installed connections timeout: native Downloads folder action/);
    assert.equal(f.clock(), 16000); assert.equal(f.deadline, 51000);
    assert.equal(f.calls.filter(row => row.kind === 'show').length, 1);
    assert.equal(f.calls.some(row => row.selector === '#library-close'), false);
    assert.equal(f.folderHandoffs[0].returned, true); assert.equal(f.folderHandoffs[0].completed, false);
  }
});

test('installed65 folder observation refuses nonowner or malformed state before the original owned call', async () => {
  for (const state of [
    {appActive: false, selfFrontmost: true, finderFrontmost: false},
    {appActive: false, selfFrontmost: false, finderFrontmost: true},
    {appActive: true, selfFrontmost: false, finderFrontmost: false}
  ]) {
    const f = nativeFolderFixture(); f.front(state);
    assert.throws(() => f.shell.showItemInFolder(f.row.path), /foreground Mouse process/);
    assert.equal(f.calls.length, 0); assert.equal(f.folderCalls.length, 0);
    assert.equal(f.folderHandoffs[0].returned, false);
  }
  for (const options of [{queryError: true}, {snapshot: state => ({...state, at: NaN})},
    {snapshot: state => ({...state, selfFrontmost: 'true'})}, {snapshot: state => ({...state, finderFrontmost: true})}]) {
    const f = nativeFolderFixture(options);
    await assert.rejects(f.shell.openPath('/owned/downloads'), /workspace|timestamp|selfFrontmost|frontmost/);
    assert.equal(f.calls.length, 0); assert.equal(f.folderCalls.length, 0);
  }
});

test('installed65 workspace observation preserves original folder errors and ignores unowned paths', async () => {
  const failed = nativeFolderFixture({actionError: true});
  assert.throws(() => failed.shell.showItemInFolder(failed.row.path), /original show failed/);
  await assert.rejects(failed.shell.openPath('/owned/downloads'), /original open failed/);
  assert.equal(failed.folderCalls.length, 0); assert.equal(failed.folderHandoffs.length, 2);
  assert.ok(failed.folderHandoffs.every(row => row.returned === false && row.completed === false));
  const foreign = nativeFolderFixture();
  assert.equal(await foreign.shell.openPath('/owned/downloads-other/file'), '');
  foreign.shell.showItemInFolder('/unowned/file');
  assert.equal(foreign.reads(), 0); assert.equal(foreign.folderCalls.length, 0); assert.equal(foreign.folderHandoffs.length, 0);
  assert.deepEqual(foreign.calls.map(row => row.kind), ['open', 'show']);
});
