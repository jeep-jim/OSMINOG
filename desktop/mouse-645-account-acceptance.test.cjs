'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {envelope} = require('./testfixtures/mouse-645-account-evidence.cjs');
const S = require('../tools/mouse-645-account-verify.cjs');
const smoke = require('./mouse-645-account-smoke.cjs');
test('synthetic Mac account evidence keeps its POSIX welcome URL under a Windows host URL default', () => {
  const filename = path.join(__dirname, '../tools/mouse-645-account-verify.cjs');
  const nativeRequire = require('node:module').createRequire(filename), url = require('node:url');
  const loaded = {exports: {}}, calls = [];
  const windowsDefaultRequire = name => name === 'node:url' ? {...url, pathToFileURL(file, options) {
    calls.push(options);
    return url.pathToFileURL(file, {windows: true, ...options});
  }} : nativeRequire(name);
  new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(filename, 'utf8').replace(/^#![^\n]*\n/, ''))(
    windowsDefaultRequire, loaded, loaded.exports, path.dirname(filename), filename);
  const fixture = envelope({platform: 'darwin'});
  assert.equal(loaded.exports.verify(fixture.read).status, 'PASS');
  assert.deepEqual(calls, [{windows: false}]);
});
test('native recovery clipboard validation awaits real text and completes owned cleanup',async()=>{
 const key='synthetic-recovery-code';let release,readCount=0,cleared=false,settled=false;
 const read=new Promise(resolve=>release=resolve),clipboard={readText:()=>++readCount===1?read:Promise.resolve(key),clear:async()=>{await new Promise(setImmediate);cleared=true;}};
 const checking=smoke.verifyRecoveryClipboard(clipboard,key);checking.then(()=>settled=true);await new Promise(setImmediate);
 assert.equal(settled,false);assert.equal(readCount,1);release(key);assert.equal(await checking,true);assert.equal(cleared,true);assert.equal(readCount,2);
});
test('native recovery clipboard validation rejects a mismatch without exposing either text',async()=>{
 let cleared=false;const expected='synthetic-expected-secret',actual='synthetic-actual-secret';
 await assert.rejects(smoke.verifyRecoveryClipboard({readText:async()=>actual,clear:()=>cleared=true},expected),error=>{
  assert.equal(error.message.includes(expected),false);assert.equal(error.message.includes(actual),false);return true;
 });assert.equal(cleared,false);
});
test('native recovery clipboard cleanup preserves a later copy from another app',async()=>{
 const key='synthetic-recovery-code';let reads=0,cleared=false;
 assert.equal(await smoke.verifyRecoveryClipboard({readText:async()=>++reads===1?key:'new copy',clear:()=>cleared=true},key),true);assert.equal(cleared,false);
});
test('startup diagnostics preserve relaunch and known crypto failures without exporting arbitrary messages or secrets', () => {
  const events = S.sanitizedStartupLog([
    '2026-11-29T01:00:00.000Z MOUSE_645_ACCOUNT_STARTUP '+JSON.stringify({pid:14,ownsProfile:true,accountId:2,isolated:true,secret:'do not export'}),
    'MOUSE_645_ACCOUNT_RELAUNCH '+JSON.stringify({pid:14,result:'false'}),
    'STARTUP_FAILED FlashIdentityError: OS protection could not unlock the device identity.',
    '    at decodeRecord (D:\\private\\mouse-flash-identity.cjs:91:17)',
    'STARTUP_FAILED Error: bearer do-not-export-this-session',
    'cookies=do-not-export-this-cookie', 'MOUSE_EXIT_SAVED'
  ].join('\n'));
  assert.equal(events.length,6);assert.ok(events.some(line=>line.includes('OS protection could not unlock')));
  assert.ok(events.includes('at mouse-flash-identity.cjs:91:17'));assert.ok(events.includes('STARTUP_FAILED [message omitted]'));
  assert.ok(!JSON.stringify(events).includes('do not export'));assert.ok(!JSON.stringify(events).includes('do-not-export'));assert.ok(!JSON.stringify(events).includes('private'));
});
test('startup log collection stays inside owned profile logs and refuses linked log files', async t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(),'mouse-645-startup-'));t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const profile=path.join(base,'profile'),output=path.join(base,'output'),account=path.join(profile,'mouse-accounts','2');
  fs.mkdirSync(account,{recursive:true});fs.mkdirSync(output);fs.writeFileSync(path.join(profile,'mouse-startup.log'),'MOUSE_READY ' + smoke.constants.VERSION + '\nsecret=not-exported');
  fs.writeFileSync(path.join(profile,'Local State'),'secret-state-never-read');
  const outside=path.join(base,'outside.log');fs.writeFileSync(outside,'MOUSE_APP_QUIT\n');fs.symlinkSync(outside,path.join(account,'mouse-startup.log'));
  const report=await S.collectStartupLogs([profile],output,'fixture-run');
  assert.equal(report.diagnosticOnly,true);assert.equal(report.logs.length,2);
  assert.deepEqual(report.logs[0].events,['MOUSE_READY ' + smoke.constants.VERSION]);assert.equal(report.logs[1].unavailable,true);
  const saved=fs.readFileSync(path.join(output,'mouse-645-account-startup-diagnostics.json'),'utf8');
  assert.ok(!saved.includes('secret'));assert.ok(!saved.includes('MOUSE_APP_QUIT'));assert.ok(!saved.includes('Local State'));
});
test('startup diagnostics retain filesystem error code and syscall without source or target paths', () => {
  const events=S.sanitizedStartupLog([
    "STARTUP_FAILED Error: EPERM: operation not permitted, link 'D:\\private-secret\\temp' -> 'D:\\private-secret\\Local State'",
    "STARTUP_FAILED Error: EACCES: permission denied, open '/private-secret/session.json'",
    'STARTUP_FAILED Error: account-token-do-not-export'
  ].join('\n'));
  assert.deepEqual(events,['STARTUP_FAILED EPERM link','STARTUP_FAILED EACCES open','STARTUP_FAILED [message omitted]']);
  assert.ok(!JSON.stringify(events).includes('private-secret'));assert.ok(!JSON.stringify(events).includes('account-token'));
});

function presentationFixture({presentsWorkspace = true, ignoreBounds = false, neverReady = false, neverViewport = false, zoomFactor = 1} = {}) {
  const {fixtureWindowBounds} = require('./mouse-631-smoke-helpers.cjs');
  const workArea = {x: 0, y: 25, width: 1600, height: 850}, minimum = [800, 600], report = {}, persisted = [];
  let bounds = {x: 80, y: 25, width: 1440, height: 960}, focused = false, visible = false, frames = 0, reads = 0;
  const win = {isFullScreen: () => false, isMaximized: () => false, isMinimized: () => false,
    getBounds: () => ({...bounds}), getContentBounds: () => ({...bounds}), getMinimumSize: () => minimum,
    setBounds: next => { if (!ignoreBounds) bounds = {...next}; }, show: () => { visible = true; }, focus: () => { focused = true; },
    isVisible: () => visible, isFocused: () => focused, webContents: {focus() {}, isFocused: () => focused, getZoomFactor: () => zoomFactor}};
  const args = {app: {focus() {}}, win, screen: {getDisplayMatching: () => ({id: 1, bounds: {x: 0, y: 0, width: 1600, height: 900}, workArea, scaleFactor: 1})},
    nativeDesktopId: () => 'desk-1', presentsWorkspace, report, persist: async () => { persisted.push(structuredClone(report)); },
    readState: async () => { reads++; return {ready: true, markerReady: true, switching: reads < 3,
      desktopSliding: false, desktopId: neverReady ? 'desk-2' : 'desk-1', stateDesktopId: 'desk-1', visible: 'visible', focused: true,
      viewport: reads < 4 || neverViewport ? {innerWidth: 1440, innerHeight: 960} : {innerWidth: Math.floor(bounds.width / zoomFactor), innerHeight: Math.floor(bounds.height / zoomFactor)}}; },
    frame: async () => { frames++; }, until: async check => { for (let i = 0; i < 4; i++) if (await check()) return; throw Error('fixed preparation budget exhausted'); }};
  return {args, report, persisted, frames: () => frames, expectedBounds: fixtureWindowBounds(workArea, minimum)};
}
test('installed account preparation uses retained geometry and waits for settled renderer/native selection before the writer frame', async () => {
  const fixture = presentationFixture(); await smoke.prepareAccountWindow(fixture.args);
  assert.equal(fixture.report.geometry.before.window.height, 960);
  assert.deepEqual(fixture.report.geometry.requestedBounds, fixture.expectedBounds);
  assert.deepEqual(fixture.report.geometry.after.window, fixture.expectedBounds);
  assert.deepEqual(fixture.report.geometry.after.content, fixture.expectedBounds);
  assert.equal(fixture.report.initial.switching, true); assert.equal(fixture.report.settled.switching, false);
  assert.equal(fixture.report.settled.desktopId, fixture.report.settled.nativeDesktopId);
  assert.equal(fixture.report.geometry.zoomFactor, 1);
  assert.equal(fixture.report.settled.viewport.innerWidth, fixture.expectedBounds.width);
  assert.equal(fixture.report.settled.viewport.innerHeight, fixture.expectedBounds.height);
  assert.equal(fixture.frames(), 1); assert.equal(fixture.report.frameBoundary, true);
  assert.equal(fixture.persisted[0].geometry.before.window.height, 960);
});
test('account state readers require no animation while unfitted windows or mismatched desktop readiness still fail', async () => {
  const reader = presentationFixture({presentsWorkspace: false}); await smoke.prepareAccountWindow(reader.args);
  assert.equal(reader.frames(), 0); assert.equal(reader.report.frameBoundary, false);
  const unfitted = presentationFixture({ignoreBounds: true});
  await assert.rejects(smoke.prepareAccountWindow(unfitted.args), /fit the display work area/); assert.equal(unfitted.frames(), 0);
  const mismatch = presentationFixture({neverReady: true});
  await assert.rejects(smoke.prepareAccountWindow(mismatch.args), /fixed preparation budget/); assert.equal(mismatch.frames(), 0);
  const stale = presentationFixture({neverViewport: true});
  await assert.rejects(smoke.prepareAccountWindow(stale.args), /fixed preparation budget/); assert.equal(stale.frames(), 0);
  const zoomed = presentationFixture({zoomFactor: 1.25}); await smoke.prepareAccountWindow(zoomed.args);
  assert.equal(zoomed.report.geometry.zoomFactor, 1.25); assert.equal(zoomed.frames(), 1);
  assert.equal(zoomed.report.settled.viewport.innerWidth, zoomed.expectedBounds.width / 1.25);
});
test('account diagnostics passively observe the actual desktop presentation hook, bound trace size and restore the previous collector', async () => {
  const vm = require('node:vm'), previous = {owned: true}; let now = 0;
  const scope = {__mouse631Frames: previous, MouseNative: {test: true}, performance: {now: () => ++now},
    requestAnimationFrame: callback => { queueMicrotask(() => callback(++now)); return now; }, cancelAnimationFrame() {}, setTimeout, clearTimeout};
  smoke.installPresentationTrace(scope);
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'mouse/desktop-slide.js'), 'utf8'), scope);
  assert.equal(await scope.MouseDesktopSlide.presented(), true);
  assert.deepEqual(scope.__mouse645PresentationTrace.read().map(row => row.phase), ['present.raf1', 'present.raf2']);
  for (let i = 0; i < 300; i++) scope.__mouse631Frames.switchTrace.record('layout.end', i);
  const trace = scope.__mouse645PresentationTrace.read(); assert.equal(trace.length, 256); assert.equal(trace.at(-1).frameTime, 299);
  scope.__mouse645PresentationTrace.dispose(); assert.equal(scope.__mouse631Frames, previous); assert.equal(scope.__mouse645PresentationTrace, undefined);
});
test('presentation readback distinguishes a current CSS viewport and themed pseudo-element from an old native surface without changing DOM', () => {
  const sizes = Object.freeze({clientWidth: 1200, clientHeight: 794, scrollWidth: 1200, scrollHeight: 794});
  const rects = {'.toolbar': {x: 0, y: 0, width: 1200, height: 40}, '#workspace': {x: 0, y: 40, width: 1200, height: 730},
    '#statusbar': {x: 0, y: 770, width: 1200, height: 24}, '#new-tab': {x: 150, y: 2, width: 28, height: 28}};
  const elements = Object.fromEntries(Object.entries(rects).map(([key, value]) => [key, Object.freeze({getBoundingClientRect: () => Object.freeze(value)})]));
  const style = Object.freeze({display: 'flex', visibility: 'visible', opacity: '1'}), pseudo = Object.freeze({display: 'none', position: 'absolute', width: '28px', height: '28px'});
  const scope = {innerWidth: 1200, innerHeight: 794, visualViewport: {width: 1200, height: 794, offsetLeft: 0, offsetTop: 0, pageLeft: 0, pageTop: 0, scale: 1},
    getComputedStyle: (_element, type) => type === '::before' ? pseudo : style,
    document: Object.freeze({visibilityState: 'visible', hasFocus: () => true,
      documentElement: Object.freeze({...sizes, dataset: Object.freeze({mouseReady: 'true', theme: 'light'})}), body: sizes,
      querySelector: selector => elements[selector] || null}),
    MouseTest: {model: {ready: true, desktopId: 'desk-2', state: {desktopId: 'desk-2'}}}};
  const read = smoke.presentationReadback(scope);
  assert.equal(read.rootTheme, 'light'); assert.deepEqual(read.documentSize, sizes); assert.deepEqual(read.bodySize, sizes);
  assert.equal(read.viewport.innerWidth, 1200); assert.equal(read.viewport.innerHeight, 794); assert.equal(read.viewport.visualViewport.scale, 1);
  assert.deepEqual(read.regions.statusbar.bounds, rects['#statusbar']); assert.equal(read.regions.statusbar.display, 'flex');
  assert.equal(read.regions.statusbar.visibility, 'visible'); assert.equal(read.regions.statusbar.opacity, '1');
  assert.deepEqual(read.newTab.before, pseudo); assert.deepEqual(read.newTab.region.bounds, rects['#new-tab']);
  assert.deepEqual(read.longTasks, {supported: false, entries: []});
});
test('long-task diagnostics use an optional bounded PerformanceObserver, drain pending entries and dispose without a heartbeat timer', () => {
  let instance, observeOptions, disconnects = 0;
  class Observer {
    static supportedEntryTypes = ['longtask'];
    constructor(callback) { this.callback = callback; this.pending = []; instance = this; }
    observe(value) { observeOptions = value; }
    takeRecords() { return this.pending.splice(0); }
    disconnect() { disconnects++; }
  }
  const previous = {untouched: true}, scope = {PerformanceObserver: Observer, __mouse631Frames: previous, performance: {now: () => 1},
    setTimeout() { assert.fail('Passive long-task observation must not schedule a heartbeat'); }, setInterval() { assert.fail('No timer'); }};
  smoke.installPresentationTrace(scope); assert.deepEqual(observeOptions, {type: 'longtask', buffered: false});
  instance.pending.push({entryType: 'longtask', startTime: 100, duration: 1600, attribution: [{secret: 'never retained'}]});
  assert.deepEqual(scope.__mouse645PresentationTrace.longTasks(), {supported: true, entries: [{startTime: 100, duration: 1600}]});
  instance.callback({getEntries: () => Array.from({length: 100}, (_, i) => ({entryType: 'longtask', startTime: 1800 + i * 60, duration: 51}))});
  const read = scope.__mouse645PresentationTrace.longTasks(); assert.equal(read.entries.length, 64); assert.ok(disconnects > 0);
  assert.equal(JSON.stringify(read).includes('attribution'), false); const before = disconnects;
  scope.__mouse645PresentationTrace.dispose(); assert.equal(disconnects, before + 1); assert.equal(scope.__mouse631Frames, previous);
  const unsupported = {performance: {now: () => 1}}; smoke.installPresentationTrace(unsupported);
  assert.deepEqual(unsupported.__mouse645PresentationTrace.longTasks(), {supported: false, entries: []}); unsupported.__mouse645PresentationTrace.dispose();
});
test('native presentation observation is bounded, cleans up and preserves a single switch result or original rejection', async () => {
  for (const reject of [false, true]) {
    const report = {}, original = Error('actual switch failed'); let interval, active = false, operations = 0, reads = 0, settle;
    const pending = new Promise((resolve, fail) => { settle = () => reject ? fail(original) : resolve('selected'); });
    const observed = smoke.observeNativePresentation({report, probe() { reads++; if (reads === 2) throw Error('probe unavailable'); return {occlusionVisible: true}; },
      operation: () => { operations++; return pending; }, timers: {setInterval(fn, ms) { assert.equal(ms, 125); interval = fn; active = true; return 7; },
        clearInterval(id) { assert.equal(id, 7); active = false; }}, now: () => reads});
    for (let i = 0; i < 25; i++) interval();
    assert.equal(active, false); assert.equal(report.samples.length, 16); assert.equal(reads, 16);
    assert.equal(report.samples[1].error, 'probe unavailable'); assert.equal(operations, 1);
    settle();
    if (reject) await assert.rejects(observed, error => error === original); else assert.equal(await observed, 'selected');
    assert.equal(active, false); assert.equal(operations, 1); assert.equal(report.diagnosticOnly, true);
  }
  const short = {}, cleared = [];
  assert.equal(await smoke.observeNativePresentation({report: short, probe: () => ({visible: true}), operation: async () => 42,
    timers: {setInterval: () => 8, clearInterval: id => cleared.push(id)}}), 42);
  assert.deepEqual(short.samples.map(row => row.phase), ['before', 'after']); assert.deepEqual(cleared, [8]);
});
function nativeSelectionFixture({trusted = true, matches = true, failed = false} = {}) {
  const vm = require('node:vm'), target = 'desk-2', listeners = new Map(), inputs = [];
  let posts = 0, moves = 0, pending = null, nativeDesk = 'desk-1';
  const platform = process.platform === 'win32' ? 'win32' : 'darwin';
  const content = {inert: true}, tray = {open: false, hidden: true, dataset: {motion: 'closed'}, querySelector: () => content};
  const model = {ready: true, desktopId: nativeDesk, state: {desktopId: nativeDesk}, switching: false, desktopSliding: false};
  const ui = {isOpen: false, isPreparing: false, holdsNative: false, motion: {isSettled: true}};
  const scope = {innerWidth: 1200, innerHeight: 794, MouseTest: {model, desktopUI: ui}, MouseDesktopSlide: {last: null},
    performance: {now: () => 500}, getComputedStyle: () => ({display: 'block', visibility: 'visible', opacity: '1', pointerEvents: 'auto'}),
    __mouse645PresentationTrace: {read: () => scope.MouseDesktopSlide.last ? [{phase: 'present.raf1', at: 530, frameTime: 529},
      ...(!failed ? [{phase: 'present.raf2', at: 550, frameTime: 549}] : [])] : [], longTasks: () => ({supported: false, entries: []})}};
  const document = {defaultView: scope, visibilityState: 'visible', hasFocus: () => true,
    documentElement: {dataset: {mouseReady: 'true', theme: 'light'}}, body: {},
    addEventListener(type, callback) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(callback); },
    removeEventListener(type, callback) { listeners.get(type)?.delete(callback); }};
  function button(id, x, y) {
    const rect = {x, y, left: x, top: y, width: 20, height: 20, right: x + 20, bottom: y + 20};
    const element = {id, tagName: 'BUTTON', ownerDocument: document, parentElement: null, disabled: false,
      getBoundingClientRect: () => rect, getClientRects: () => [rect], matches: () => false,
      contains: value => value === element}; return element;
  }
  const open = button('desktops-button', 20, 20), go = button('', 60, 60), wrong = button('wrong', 100, 100);
  document.querySelector = selector => selector === '#desktops-button' ? open
    : selector === smoke.desktopSelectionSelector(target) ? go : selector === '#desktop-tray' ? tray : null;
  document.elementFromPoint = (x, y) => x < 50 && y < 50 ? open : go;
  scope.document = document;
  scope.addEventListener = document.addEventListener; scope.removeEventListener = document.removeEventListener;
  vm.createContext(scope);
  const js = async source => { const value = vm.runInContext(source, scope); return value === undefined ? undefined : JSON.parse(JSON.stringify(value)); };
  const until = async check => { for (let i = 0; i < 4; i++) {
    if (await check()) return; if (pending) { const deliver = pending; pending = null; deliver(); }
  } throw Error('unchanged native input budget exhausted'); };
  const win = {getContentBounds: () => ({x: 4, y: 29, width: 1200, height: 794}),
    webContents: {id: 71, getZoomFactor: () => 1}};
  const nativeInput = {testPointer(x, y) {
    moves++; const element = document.elementFromPoint(x - 4, y - 29);
    pending = () => { for (const listener of listeners.get('pointermove') || []) listener({type: 'pointermove', isTrusted: true,
      target: element, clientX: x - 4, clientY: y - 29}); };
    return {warpResult: 0, postAccess: true};
  }, testClick(x, y) {
    posts++; const element = document.elementFromPoint(x - 4, y - 29);
    pending = () => {
      for (const listener of listeners.get('click') || []) listener({type: 'click', isTrusted: trusted,
        target: matches ? element : wrong, clientX: x - 4, clientY: y - 29});
      if (!trusted || !matches) return;
      if (element === open) { tray.open = true; tray.hidden = false; tray.dataset.motion = 'open'; content.inert = false; ui.isOpen = true; ui.holdsNative = true; }
      else { tray.open = false; tray.hidden = true; ui.isOpen = false; ui.holdsNative = false;
        model.desktopId = target; model.state.desktopId = target; nativeDesk = target;
        scope.MouseDesktopSlide.last = {strategy: 'live', phase: failed ? 'failed' : 'complete', presented: !failed,
          startedAt: 500, selectedAt: 520, layoutAt: 522, totalDurationMs: 60, layoutCalls: 1, snapshotCaptures: 0, borrowedHold: false,
          ...(failed ? {error: 'actual unchanged presentation deadline failed'} : {})}; }
    }; return true;
  }};
  const report = {target, before: {...smoke.presentationReadback(scope), nativeDesktopId: nativeDesk}};
  return {scope, js, until, win, nativeInput, target, report, inputs, posts: () => posts, moves: () => moves,
    args: {target, win, nativeInput, js, until, report, platform, nativeDesktopId: () => nativeDesk, probe: () => ({visible: true})}};
}
test('account native desktop route posts exactly two native clicks and observes delayed trusted targets before accepting the actual live transition', async () => {
  const fixture = nativeSelectionFixture(), startedAt = Date.now();
  await smoke.selectNativeDesktop(fixture.args);
  assert.equal(fixture.posts(), 2);
  assert.equal(fixture.moves(), fixture.args.platform === 'darwin' ? 2 : 0);
  assert.deepEqual(fixture.report.nativeInputs.map(row => row.selector), ['#desktops-button', '.desktop-card[data-desk="desk-2"] .desk-open']);
  const platform = process.platform === 'win32' ? 'win32' : 'darwin';
  const expected = {pid: process.pid, startedAt, completedAt: Date.now(), target: fixture.target, platform};
  assert.equal(smoke.assertDesktopSelection(fixture.report, expected), true);
  assert.throws(() => smoke.assertDesktopSelection(fixture.report, {...expected, platform: platform === 'win32' ? 'darwin' : 'win32'}));
  assert.equal(fixture.scope.__mouse633Input, undefined, 'The passive input listeners are removed');
});
test('native account input rejects untrusted or wrong targets after one post and never retries a swallowed product presentation failure', async () => {
  for (const options of [{trusted: false}, {matches: false}]) {
    const fixture = nativeSelectionFixture(options);
    await assert.rejects(smoke.selectNativeDesktop(fixture.args), /unchanged native input budget/);
    assert.equal(fixture.posts(), 1); assert.equal(fixture.report.nativeInputs.length, 1);
    assert.equal(fixture.scope.__mouse633Input, undefined);
  }
  const failed = nativeSelectionFixture({failed: true});
  await assert.rejects(smoke.selectNativeDesktop(failed.args), /actual unchanged presentation deadline failed/);
  assert.equal(failed.posts(), 2); assert.equal(failed.report.after.desktopId, 'desk-2');
  assert.equal(failed.report.after.transition.phase, 'failed'); assert.equal(failed.scope.__mouse633Input, undefined);
});
test('read-only AppKit presentation probe is restricted to exact account CI and does not reuse mutating native state', () => {
  const vm = require('node:vm'), code = fs.readFileSync(path.join(__dirname, 'mouse-native-menu.mm'), 'utf8');
  const guard = code.match(/static bool nativePresentationProbeAllowed\(\)\{([\s\S]*?)\n\}/)[1];
  const expression = guard.match(/return ([\s\S]*?);/)[1].replace('std::strcmp(ci,"true")==0', 'ci==="true"')
    .replace(/\[NSProcessInfo\.processInfo\.arguments containsObject:@"([^"]+)"\]/g, (_, flag) => 'args.includes(' + JSON.stringify(flag) + ')');
  const allowed = vm.runInNewContext('(ci,profile,args)=>!!(' + expression + ')');
  assert.equal(allowed('true', '/owned/profile', [smoke.constants.FLAG]), true);
  for (const flag of ['--mouse-662-notebook-smoke', '--mouse-662-notebook-read']) {
    assert.equal(allowed('true', '/owned/profile', [flag]), true);
    assert.equal(allowed('false', '/owned/profile', [flag]), false);
    assert.equal(allowed('true', 'relative', [flag]), false);
    assert.equal(allowed('true', '/owned/profile', [flag + '-extra']), false);
  }
  for (const ci of [null, '', 'false', 'TRUE', '1']) assert.equal(allowed(ci, '/owned/profile', [smoke.constants.FLAG]), false);
  for (const profile of [null, '', 'relative', 'C:\\profile']) assert.equal(allowed('true', profile, [smoke.constants.FLAG]), false);
  for (const args of [[], ['--mouse-645-smoke'], ['--mouse-645-account-smoke-extra'], ['--mouse-645-account-smoke=1']]) assert.equal(allowed('true', '/owned/profile', args), false);
  const body = code.match(/static napi_value testWindowPresentation\([^\n]+\{([\s\S]*?)\n\}/)[1];
  assert.match(body, /!nativePresentationProbeAllowed\(\)\|\|!NSThread.isMainThread/);
  assert.match(body, /NSWindowOcclusionStateVisible/);
  assert.doesNotMatch(body, /\b(?:state|suppressTitleChrome|setNeedsDisplay|setFrame|setHidden|makeKeyAndOrderFront)\s*\(/);
  const traversal = code.match(/static void presentationViews\([^\n]+\{([\s\S]*?)\n\}/)[1];
  assert.match(traversal, /depth>6\|\|count>=64/);
  assert.doesNotMatch(traversal, /\b(?:setNeedsDisplay|setFrame|setHidden|setAlphaValue)\b/);
  assert.match(body, /NSEvent\.mouseLocation/); assert.match(body, /view&&depth<8/);
  assert.doesNotMatch(body, /CGEventPost|CGWarpMouseCursorPosition|sendEvent:|makeFirstResponder:/);
  const metadata = code.match(/static napi_value presentationWindowMetadata\([^\n]+\{([\s\S]*?)\n\}/)[1];
  assert.match(metadata, /windowNumber<=0\|\|static_cast<unsigned long long>\(windowNumber\)>UINT32_MAX/);
  assert.match(metadata, /CGWindowListCopyWindowInfo\(kCGWindowListOptionIncludingWindow,static_cast<CGWindowID>\(windowNumber\)\)/);
  assert.match(metadata, /rows\.count!=1/); assert.match(metadata, /integerValue\]!=windowNumber/);
  assert.match(metadata, /kCGWindowOwnerPID/); assert.match(metadata, /MIN\(owner\.length,\(NSUInteger\)128\)/);
  assert.doesNotMatch(metadata, /kCGWindowName\b|kCGNullWindowID|kCGWindowListOptionAll|kCGWindowListOptionOnScreenOnly|CGRequest\w*Access|CGEventPost|CGWarpMouseCursorPosition|setHidden|makeKeyAndOrderFront|\.title\b/);
  assert.match(body, /"windowServerOwn",presentationWindowMetadata\(e,w\?w.windowNumber:0\)/);
  assert.match(body, /"windowServerTarget",presentationWindowMetadata\(e,targetWindowNumber\)/);
  assert.match(body, /"opaque",w\.opaque/); assert.match(body, /"ignoresMouseEvents",w\.ignoresMouseEvents/);
  const monitor = code.match(/static void observeAccountMouse\(\)\{([\s\S]*?)\n\}/)[1];
  assert.match(monitor, /clearAccountMouseMonitor\(\);\s*if\(!nativePresentationProbeAllowed\(\)\)return;/);
  assert.match(monitor, /NSEventMaskLeftMouseDown\|NSEventMaskLeftMouseUp/);
  assert.match(monitor, /if\(mouseWindow&&accountMouseEvents\.count<128\)/);
  assert.doesNotMatch(monitor, /if\(event\.window==mouseWindow/);
  assert.match(monitor, /@"matchesMouseWindow":@\(window==mouseWindow\)/);
  assert.match(monitor, /@"nilWindow":@\(window==nil\)/);
  assert.match(monitor, /global=quartz\?CGEventGetLocation\(quartz\):CGPointMake\(point\.x,top-point\.y\)/);
  assert.match(monitor, /@"quartzType":@\(quartz\?static_cast<int64_t>\(CGEventGetType\(quartz\)\):-1\)/);
  assert.match(monitor, /return event;\s*\}\];/);
  assert.doesNotMatch(monitor, /return nil|CGEventPost|CGWarpMouseCursorPosition|sendEvent:|makeFirstResponder:|characters|keyCode|setLocation|setType/);
  const cleanup = code.match(/static void clearAccountMouseMonitor\(\)\{([\s\S]*?)\n\}/)[1];
  assert.match(cleanup, /\[NSEvent removeMonitor:accountMouseMonitor\]/);
  assert.match(code, /NSWindowWillCloseNotification[^\n]+clearAccountMouseMonitor\(\)/);
});
test('optional Quartz observation is own-PID listen-only, never requests access and releases its common-mode source', () => {
  const code = fs.readFileSync(path.join(__dirname, 'mouse-native-menu.mm'), 'utf8');
  const monitor = code.match(/static void observeAccountMouse\(\)\{([\s\S]*?)\n\}/)[1];
  const tap = code.match(/static CGEventRef observeAccountQuartz\([^\n]+\{([\s\S]*?)\n\}/)[1];
  const cleanup = code.match(/static void clearAccountMouseMonitor\(\)\{([\s\S]*?)\n\}/)[1];
  assert.match(monitor, /accountQuartzListenAllowed=CGPreflightListenEventAccess\(\);\s*if\(!accountQuartzListenAllowed\)\{accountQuartzStatus="listen-access-unavailable";return;\}\s*accountQuartzTap=CGEventTapCreateForPid\(NSProcessInfo\.processInfo\.processIdentifier,kCGTailAppendEventTap,kCGEventTapOptionListenOnly,CGEventMaskBit\(kCGEventLeftMouseDown\)\|CGEventMaskBit\(kCGEventLeftMouseUp\),observeAccountQuartz,nullptr\)/);
  assert.match(monitor, /if\(!accountQuartzTap\)\{accountQuartzStatus="tap-unavailable";return;\}/);
  assert.match(monitor, /if\(!accountQuartzSource\)\{CFMachPortInvalidate\(accountQuartzTap\);CFRelease\(accountQuartzTap\);accountQuartzTap=nullptr;accountQuartzStatus="runloop-source-unavailable";return;\}/);
  assert.match(monitor, /CFRunLoopAddSource\(CFRunLoopGetMain\(\),accountQuartzSource,kCFRunLoopCommonModes\)/);
  assert.match(tap, /accountQuartzEvents\.count<128&&\(type==kCGEventLeftMouseDown\|\|type==kCGEventLeftMouseUp\)/);
  assert.deepEqual([...tap.matchAll(/\breturn\s+([^;]+);/g)].map(match => match[1]), ['event', 'event', 'event']);
  assert.match(tap, /type==kCGEventTapDisabledByTimeout\)\{accountQuartzStatus="disabled-timeout";return event;/);
  assert.match(tap, /type==kCGEventTapDisabledByUserInput\)\{accountQuartzStatus="disabled-user-input";return event;/);
  assert.doesNotMatch(monitor + tap, /CGRequest\w*Access|CGEventTapEnable|CGEventPost|CGWarpMouseCursorPosition|CGEventSet\w*|CGEventSourceSet\w*|sendEvent:|makeFirstResponder:|characters|keyCode|window\.title|URL/);
  assert.match(cleanup, /if\(accountQuartzSource\)CFRunLoopRemoveSource\(CFRunLoopGetMain\(\),accountQuartzSource,kCFRunLoopCommonModes\);\s*if\(accountQuartzTap\)CFMachPortInvalidate\(accountQuartzTap\);\s*if\(accountQuartzSource\)\{CFRelease\(accountQuartzSource\);accountQuartzSource=nullptr;\}\s*if\(accountQuartzTap\)\{CFRelease\(accountQuartzTap\);accountQuartzTap=nullptr;\}/);
  assert.match(cleanup, /accountQuartzEvents=nil;accountQuartzListenAllowed=NO;accountQuartzStatus="not-installed"/);
});
test('post-attempt diagnostics preserve the original single Quartz sequence and cannot claim delivery from access or global counters', () => {
  const code = fs.readFileSync(path.join(__dirname, 'mouse-native-menu.mm'), 'utf8');
  const click = code.match(/static napi_value testClick\([^\n]+\{([\s\S]*?)\n\}/)[1];
  const presentation = code.match(/static napi_value testWindowPresentation\([^\n]+\{([\s\S]*?)\n\}/)[1];
  assert.match(click, /CGError warpResult=CGWarpMouseCursorPosition\(p\)/);
  assert.match(click, /const bool observe=nativePresentationProbeAllowed\(\)&&accountMousePosts&&accountMousePosts\.count<=125/);
  assert.match(click, /for\(CGEventType type : \{kCGEventMouseMoved,kCGEventLeftMouseDown,kCGEventLeftMouseUp\}\)\{CGEventRef event=CGEventCreateMouseEvent\(nullptr,type,p,kCGMouseButtonLeft\);if\(event\)\{CGEventSetIntegerValueField\(event,kCGMouseEventClickState,1\);CGEventPost\(kCGHIDEventTap,event\);if\(observe\)emitted\[emittedIndex\]=\(CGEventRef\)CFRetain\(event\);CFRelease\(event\);\}emittedIndex\+\+;\}/);
  assert.equal((click.match(/CGEventPost\(/g) || []).length, 1);
  assert.ok(click.indexOf('if(observe){') > click.indexOf('emittedIndex++;}'), 'Diagnostic formatting starts after all three original posts');
  assert.match(click, /@"created":@\(event!=nullptr\),@"postAttempted":@\(event!=nullptr\),@"postReturned":@\(event!=nullptr\)/);
  assert.match(click, /@"type":@\(event\?static_cast<int64_t>\(CGEventGetType\(event\)\):-1\)/);
  assert.match(click, /@"sourceStateId":@\(event\?CGEventGetIntegerValueField\(event,kCGEventSourceStateID\):-999\)/);
  assert.doesNotMatch(click, /CGEventCreateSourceFromEvent|CGEventSourceCreate|CGEventSourceGetSourceStateID|CFRelease\(source\)/);
  assert.match(click, /if\(event\)CFRelease\(event\)/);
  assert.match(click, /napi_get_boolean\(e,CGPreflightPostEventAccess\(\),&value\);return value;/);
  assert.doesNotMatch(click, /CGEventSourceSet\w*|CGEventSetTimestamp|CGEventPostToPid|CGRequest\w*Access|\bsleep\s*\(|\busleep\s*\(|dispatch_after|makeKeyAndOrderFront|makeFirstResponder:|sendEvent:|\bwhile\s*\(/);
  assert.match(presentation, /sourceState : \{kCGEventSourceStateCombinedSessionState,kCGEventSourceStateHIDSystemState\}/);
  for (const type of ['LeftMouseDown', 'LeftMouseUp', 'MouseMoved']) assert.ok(presentation.includes('CGEventSourceCounterForEventType(sourceState,kCGEvent' + type + ')'));
  assert.match(presentation, /"quartzGlobalStateCounters",counters/);
  assert.match(presentation, /"currentEventType",NSApp\.currentEvent\?static_cast<NSInteger>\(NSApp\.currentEvent\.type\):-1/);
  assert.doesNotMatch(presentation, /CGEventSourceSet\w*|CGEventSet\w*|CGEventPost|CGWarpMouseCursorPosition/);
});
test('synthetic verifier contract never replaces the required trusted target click with successful Quartz diagnostics', () => {
  const fixture = envelope();
  fixture.edit(smoke.reportName(0), row => {
    row.accountControls.nativeInputs[0].delivery = {afterNative: {native: {
      quartzPostAttempts: [5, 1, 2].map(type => ({requestedType: type, type, created: true, postAttempted: true, postReturned: true})),
      quartzOwnProcessTap: {status: 'listen-access-unavailable', installed: false, events: []},
      quartzGlobalStateCounters: [{sourceStateId: 0, leftDown: 25, leftUp: 25}, {sourceStateId: 1, leftDown: 25, leftUp: 25}]
    }}};
  });
  assert.equal(S.verify(fixture.read).status, 'PASS', 'Unavailable optional observers do not change valid retained evidence');
  fixture.edit(smoke.reportName(0), row => {
    const input = row.accountControls.nativeInputs[0];
    input.events = [];
    input.delivery.afterNative.native.quartzOwnProcessTap = {status: 'installed', installed: true, enabled: true,
      events: [{type: 1, targetPid: row.pid}, {type: 2, targetPid: row.pid}]};
  });
  assert.throws(() => S.verify(fixture.read), undefined, 'Post attempts, own-PID observation and global counters cannot prove the DOM target was clicked');
});
test('failure capture uses one bounded OS acquisition only for failed writer stages and never writes after a late timeout', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mouse645-failure-capture-unit-'));
  t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
  for (const index of [2, 4, 5, 6, 7, 8, 9, 10, 11, 12]) assert.equal(await smoke.captureWriterFailure({failed: true, index}), null);
  for (const index of [0, 1, 3]) assert.equal(await smoke.captureWriterFailure({failed: false, index}), null);
  let captures = 0, late;
  t.mock.timers.enable({apis: ['setTimeout']});
  const promise = smoke.captureWriterFailure({failed: true, index: 0, output: directory,
    win: {getBounds: () => ({x: 0, y: 0, width: 1, height: 1}), getContentBounds: () => ({x: 0, y: 0, width: 1, height: 1})},
    screen: {getDisplayMatching: () => ({id: 1, bounds: {x: 0, y: 0, width: 1, height: 1}, scaleFactor: 1})},
    globalCapture: {acquire() { captures++; return new Promise(resolve => { late = resolve; }); }}});
  const rejected = assert.rejects(promise, /failure OS display \(4500 ms\)/);
  t.mock.timers.tick(4500); await rejected;
  late({kind: 'screen', backend: 'late diagnostic fixture', base: 'unused'}); await Promise.resolve();
  assert.equal(captures, 1); assert.deepEqual(fs.readdirSync(directory), []);
});

test('profile pixel rejection preserves all six comparisons and the exact final images before the unchanged assertion', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mouse645-profile-readback-unit-'));
  t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
  // These bytes exercise evidence persistence only, never native acceptance.
  const png = Buffer.alloc(32, 4), referencePNG = Buffer.alloc(32, 9);
  for (const bytes of [png, referencePNG]) { bytes.writeUInt32BE(1200, 16); bytes.writeUInt32BE(794, 20); }
  const attempts = Array.from({length: 6}, (_, index) => ({attempt: index + 1, accepted: false,
    match: {accepted: false, tolerance: 2, regions: [{label: '#settings-profile', mismatched: 1,
      firstMismatch: {referenceRGBA: [250, 250, 250, 248], nativeRGBA: [250, 250, 250, 255]}}]}}));
  const metadata = {pid: 17, capturedAt: 1000, source: 'globalCapture.acquire(display)', kind: 'screen', backend: 'synthetic contract',
    contentBounds: {x: 4, y: 29, width: 1200, height: 794}, screenPixelSize: {width: 1600, height: 900},
    cropPixels: {x: 4, y: 29, width: 1200, height: 794}, mapping: {scaleX: 1, scaleY: 1, originX: 0, originY: 0},
    regions: [{label: '#settings-profile', bounds: {x: 700, y: 200, width: 100, height: 100}}],
    background: {css: 'rgb(27, 38, 56)', rgb: [27, 38, 56]}, attempts};
  const proof = {}, reference = {png: referencePNG, width: 1200, height: 794, source: 'capturePage'};
  await assert.rejects(smoke.persistAccountProfileCapture({output: directory, png, reference, metadata, proof}),
    /The OS screenshot contains the current synthetic profile controls/);
  assert.equal(proof.capture.comparisonAccepted, false);assert.equal(proof.capture.diagnosticOnly, true);
  assert.equal(proof.capture.filename, 'mouse-645-account-profile-rejected.png');
  assert.equal(fs.existsSync(path.join(directory, 'mouse-645-account-profile.png')), false);
  assert.deepEqual(fs.readFileSync(path.join(directory, proof.capture.filename)), png);
  assert.deepEqual(fs.readFileSync(path.join(directory, proof.capture.reference.filename)), referencePNG);
  const saved = JSON.parse(fs.readFileSync(path.join(directory, proof.capture.comparisonFilename), 'utf8'));
  assert.deepEqual(saved.attempts, attempts);assert.deepEqual(saved.regions, metadata.regions);assert.deepEqual(saved.background, metadata.background);
  assert.deepEqual(saved.mapping, metadata.mapping);assert.deepEqual(saved.cropPixels, metadata.cropPixels);
  assert.equal(saved.sha256, createHash('sha256').update(png).digest('hex'));
  assert.equal(saved.reference.sha256, createHash('sha256').update(referencePNG).digest('hex'));
});

test('accepted profile capture keeps the required filename and refuses to overwrite existing evidence', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mouse645-profile-accepted-unit-'));
  t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
  const png = Buffer.alloc(24);png.writeUInt32BE(1200, 16);png.writeUInt32BE(794, 20);
  const args = {output: directory, png, reference: {png, width: 1200, height: 794, source: 'capturePage'},
    metadata: {attempts: [{attempt: 1, accepted: true, match: {accepted: true}}]}, proof: {}};
  const capture = await smoke.persistAccountProfileCapture(args);
  assert.equal(capture.filename, 'mouse-645-account-profile.png');assert.equal(capture.comparisonAccepted, true);
  assert.equal(capture.diagnosticOnly, false);assert.equal(args.proof.capture, capture);
  await assert.rejects(smoke.persistAccountProfileCapture(args), error => error.code === 'EEXIST');
  assert.deepEqual(fs.readFileSync(path.join(directory, capture.filename)), png);
});

test('account acceptance checks a complete synthetic envelope only as a verifier contract, not native execution', () => {
  const fixture = envelope(), value = S.verify(fixture.read);
  assert.equal(value.status, 'PASS'); assert.equal(value.physicalUserDeviceVerified, false);
  assert.equal(value.logicalDevices, 2); assert.equal(value.installedProcesses, 14);
  assert.ok(value.checks.includes('native-recovery-copy-txt-and-hidden-panel-state'));
  assert.ok(value.checks.includes('native-password-eyes-and-inline-profile-editor'));
});
test('account acceptance rejects missing recovery UX, false download success and synthetic control clicks', () => {
  for (const edit of [
    row => { delete row.accountControls; }, row => { row.accountControls.eyeRevealed = false; },
    row => { row.accountControls.hiddenSecretsCleared = false; }, row => { row.accountControls.registrationDraftRestored = false; },
    row => { row.recoveryControls.clipboardMatched = false; }, row => { row.recoveryControls.copyFeedback = false; },
    row => { row.recoveryControls.pendingAfterCopyAndDownload = false; }, row => { row.recoveryControls.sameCodeAfterReopen = false; },
    row => { row.recoveryControls.download.inDefaultFolder = false; }, row => { row.recoveryControls.download.permission = '0644'; },
    row => { row.recoveryControls.download.filename = 'Mouse-ID-3-Recovery.txt'; }, row => { row.recoveryControls.download.bounceObserved = false; },
    row => { row.recoveryControls.download.completionDelta = 0; }, row => { row.recoveryControls.download.content = 'must not escape'; },
    row => { row.recoveryControls.nativeInputs[0].posted = false; }, row => { row.recoveryControls.nativeInputs[0].events[0].trusted = false; }
  ]) { const fixture = envelope(); fixture.edit(smoke.reportName(0), edit); assert.throws(() => S.verify(fixture.read)); }
});
test('account acceptance requires inline profile persistence and a current secret-free OS screenshot', () => {
  for (const edit of [
    row => { row.profileControls.editorBesideAction = false; }, row => { row.profileControls.avatarAboveName = false; },
    row => { row.profileControls.draftAfterReopen = false; }, row => { row.profileControls.savedToAccount = false; },
    row => { row.profileControls.fixtureNameRestored = false; }, row => { row.profileControls.capture.secretFree = false; },
    row => { row.profileControls.capture.capturedAt = row.startedAt - 1; }, row => { row.profileControls.capture.sha256 = '0'.repeat(64); },
    row => { row.profileControls.capture.attempts[0].match.regions[0].mismatched = 1; },
    row => { row.profileControls.capture.attempts[0].match.regions.pop(); },
    row => { row.profileControls.capture.attempts[0].match.regions[2].mismatched = 1; },
    row => { row.profileControls.nativeInputs[0].events[0].matches = false; }
  ]) { const fixture = envelope(); fixture.edit(smoke.reportName(1), edit); assert.throws(() => S.verify(fixture.read)); }
  const offline = envelope(); offline.edit('mouse-645-account-server.json', row => { row.requests = row.requests.filter(request => request.method !== 'PUT'); });
  assert.throws(() => S.verify(offline.read), /real account service/);
});
test('Windows account evidence requires real Windows process records, native input and OS-encrypted credentials', () => {
  const fixture = envelope({platform: 'win32'}), value = S.verify(fixture.read);
  assert.equal(value.platform, 'win32'); assert.equal(value.arch, 'x64'); assert.equal(value.installedProcesses, 14);
  for (const [name, edit] of [
    [smoke.reportName(0, '-observed'), row => { row.source = 'ps'; }],
    [smoke.reportName(0, '-observed'), row => { const raw = JSON.parse(row.raw); raw.ProcessId++; row.raw = JSON.stringify(raw); }],
    [smoke.reportName(0, '-observed'), row => { const raw = JSON.parse(row.raw); raw.ExecutablePath = 'C:\\another\\Mouse Browser.exe'; row.raw = JSON.stringify(raw); }],
    [smoke.reportName(0), row => { row.desktopSelection.nativeInputs[0].source = 'CGEvent'; }],
    [smoke.reportName(1), row => { row.credentials.permission = '0600'; }],
    [smoke.reportName(1), row => { row.credentials.realSafeStorage = false; }],
    ['mouse-645-account-processes.json', row => { row.arch = 'arm64'; }]
  ]) {
    const changed = envelope({platform: 'win32'}); changed.edit(name, edit);
    assert.throws(() => S.verify(changed.read), undefined, name);
  }
});
test('Windows PID observation refuses null, relative paths, arrays and unrelated executables', () => {
  const executable = 'C:\\Program Files\\Mouse\\Mouse Browser.exe';
  const raw = JSON.stringify({ProcessId: 712, ParentProcessId: 610, ExecutablePath: executable.toLowerCase()});
  assert.deepEqual(S.parseWindowsProcess(raw, 712, executable), {pid: 712, ppid: 610, executable});
  for (const value of ['null', '[]', '{}', '{',
    JSON.stringify({ProcessId: 712, ParentProcessId: 610, ExecutablePath: 'Mouse Browser.exe'})])
    assert.throws(() => S.parseWindowsProcess(value, 712, executable));
});
test('independent account reader rejects invented native clicks, stale selected IDs, missing real RAF2 and presentation after the unchanged deadline', () => {
  const edits = [
    value => { delete value.desktopSelection; },
    value => { value.desktopSelection.nativeInputs[1].events[0].trusted = false; },
    value => { value.desktopSelection.nativeInputs[1].events[0].matches = false; },
    value => { value.desktopSelection.nativeInputs[1].source = 'DOM click'; },
    value => { value.desktopSelection.nativeInputs[1].posted = false; },
    value => { value.desktopSelection.nativeInputs[1].selector = '#wrong-target'; },
    value => { value.desktopSelection.nativeInputs.push(value.desktopSelection.nativeInputs[1]); },
    value => { value.desktopSelection.after.nativeDesktopId = 'wrong-desktop'; },
    value => { value.desktopSelection.after.trayOpen = true; },
    value => { value.desktopSelection.after.transition.phase = 'failed'; },
    value => { value.desktopSelection.after.transition.presented = false; },
    value => { value.desktopSelection.after.transition.strategy = 'nora-snapshot'; },
    value => { value.desktopSelection.before.transition = {...value.desktopSelection.after.transition}; },
    value => { value.desktopSelection.after.trace.pop(); },
    value => { const state = value.desktopSelection.after; state.trace[1].at = state.transition.layoutAt + 1501;
      state.trace[1].frameTime = state.trace[1].at - 1; state.transition.totalDurationMs = 2000; }
  ];
  for (const edit of edits) { const fixture = envelope(); fixture.edit(smoke.reportName(0), edit); assert.throws(() => S.verify(fixture.read)); }
});
test('account acceptance rejects leaked cookies, local content, incorrect guest restoration and retained credentials', () => {
  for (const [name, edit] of [
    [smoke.reportName(8), value => { value.restored.local.cookie = 'fixture-A'; }],
    [smoke.reportName(8), value => { value.restored.privateMarker.file = 'copied-file'; }],
    [smoke.reportName(4), value => { value.cleanGuest.workspace.theme = 'dark'; }],
    [smoke.reportName(2), value => { value.credentials.present = true; }],
    [smoke.reportName(2), value => { value.cleanGuest.before.state.bookmarks.push({id: 'leak', url: 'https://example.org/', title: 'leak', at: 1}); }],
    ['mouse-645-account-server.json', value => { value.cloud[0].state.files = ['unexpected']; }],
    ['mouse-645-account-server.json', value => { value.normalLogout.activeSessions = 1; }],
    ['mouse-645-account-server.json', value => { value.immediateLogoutSync.state.preferences.theme = 'dark'; }],
    [smoke.reportName(1), value => { value.logoutEdit.syncInvokedAfterEdit = true; }]
  ]) { const fixture = envelope(); fixture.edit(name, edit); assert.throws(() => S.verify(fixture.read), undefined, name); }
});
test('account acceptance rejects pre-window account exposure, forged account certificates and missing recovery acknowledgement', () => {
  for (const [name, edit] of [
    [smoke.reportName(12, '-guard'), value => { value.windowCount = 2; }],
    [smoke.reportName(12, '-guard'), value => { value.phase = 'authenticated'; }],
    [smoke.reportName(1), value => { value.certificate.signature = Buffer.alloc(64).toString('base64'); }],
    [smoke.reportName(0), value => { value.registration.recoveryShown = false; }],
    [smoke.reportName(1), value => { value.credentials.realSafeStorage = false; }],
    [smoke.reportName(8), value => { value.profile.avatarSha256 = null; }]
  ]) { const fixture = envelope(); fixture.edit(name, edit); assert.throws(() => S.verify(fixture.read), undefined, name); }
});
test('Mac startup guard requires one explicit trusted guest action and preserves protected bytes even when all receipt hashes are rebound', () => {
  const guardName = smoke.reportName(12, '-guard'), entryName = smoke.reportName(12, '-guard-entry');
  const actionName = smoke.reportName(12, '-guard-action'), exitName = smoke.reportName(12, '-guard-exit');
  const digest = value => createHash('sha256').update(value).digest('hex');
  for (const [name, edit] of [
    [guardName, value => { value.selectedAccountId = null; }],
    [guardName, value => { value.nonGateWebContents = 1; }],
    [guardName, value => { value.gateSessionPersistent = true; }],
    [guardName, value => { value.accessAllowed = true; }],
    [guardName, value => { value.gateURL = value.gateURL.replace('welcome.html', 'index.html'); }],
    [actionName, value => { value.nativeInputs[0].events[0].trusted = false; }],
    [actionName, value => { value.nativeInputs.push(structuredClone(value.nativeInputs[0])); }],
    [actionName, value => { value.nativeInputs[0].webContentsId++; }],
    [actionName, value => { value.selectedAccountIdBeforeTransition = null; }],
    [actionName, value => { value.callbackBlockedUntilTrustedReceipt = false; }],
    [actionName, value => { value.nativeInputs[0].at = value.startedAt; }],
    [exitName, value => { value.retainedFiles.cookies.sha256 = '0'.repeat(64); }],
    [exitName, value => { value.selectedAccountId = 2; }]
  ]) {
    const fixture = envelope(); fixture.edit(name, edit);
    // Keep byte/provenance hashes coherent so these are actual behavioral
    // rejections rather than an incidental mismatch between duplicated JSON.
    fixture.files.set(entryName, Buffer.from(fixture.read(guardName)));
    const entrySHA = digest(fixture.read(entryName));
    fixture.edit(smoke.reportName(12, '-guard-observed'), value => { value.entrySha256 = entrySHA; });
    fixture.edit(actionName, value => { value.entrySha256 = entrySHA; });
    fixture.edit(exitName, value => { value.actionSha256 = digest(fixture.read(actionName)); });
    assert.throws(() => S.verify(fixture.read), undefined, name);
  }
});
test('account acceptance requires distinct real process/exit bindings and pinned loopback service', () => {
  for (const [name, edit] of [
    [smoke.reportName(5, '-observed'), value => { value.raw = '42 999 /Applications/Other.app/Contents/MacOS/Other'; }],
    [smoke.reportName(5, '-exit'), value => { value.code = 1; }],
    [smoke.reportName(5, '-entry'), value => { value.pid = 1234; }],
    ['mouse-645-account-processes.json', value => { value.identityOrigin = 'https://mouse.black'; }],
    ['mouse-645-account-server.json', value => { value.serverPublicKey = 'wrong pinned issuer'; }]
  ]) { const fixture = envelope(); fixture.edit(name, edit); assert.throws(() => S.verify(fixture.read), undefined, name); }
  assert.equal(S.loopback('http://127.0.0.1:1234'), true);
  for (const origin of ['http://127.0.0.1', 'http://localhost:1234', 'http://127.0.0.1:1234/path', 'https://example.org', 'http://127.0.0.1.evil:1234']) assert.equal(S.loopback(origin), false);
  assert.deepEqual(S.parseProcess(' 12 1 /Applications/Mouse.app/Contents/MacOS/Mouse\n', 12, '/Applications/Mouse.app/Contents/MacOS/Mouse'), {pid: 12, ppid: 1, executable: '/Applications/Mouse.app/Contents/MacOS/Mouse'});
  assert.throws(() => S.parseProcess('12 1 /Applications/Other', 12, '/Applications/Mouse'));
});
test('account receipt summaries never expose response tokens, passwords or recovery material', () => {
  const summary = smoke.stateSummary({phase: 'authenticated', accountId: 2, name: 'A', available: true,
    recoveryPending: true, recoveryKey: 'recovery-secret', accessToken: 'access-secret', refreshToken: 'refresh-secret', password: 'password-secret'});
  for (const text of ['recovery-secret', 'access-secret', 'refresh-secret', 'password-secret']) assert.equal(JSON.stringify(summary).includes(text), false);
});
test('account UI readback exports visibility and empty flags without DOM passwords, key or drafts', () => {
  const document = require('./testfixtures/mouse-account-dom.cjs')();
  document.body.innerHTML = '<dialog id="settings-dialog" open><section id="settings-account-panel"><code id="mouse-recovery-key"></code><input id="fixture-password" data-account-secret type="text"><button data-password-toggle="fixture-password" aria-pressed="true"></button><input id="mouse-register-name"><div id="settings-profile-editor"></div></section></dialog>';
  document.querySelector('#mouse-recovery-key').textContent = 'fixture-recovery-material-never-exported';
  document.querySelector('#fixture-password').value = 'fixture-password-never-exported';
  document.querySelector('#mouse-register-name').value = 'fixture-private-name-never-exported';
  const readback = smoke.accountControlsReadback({document, getComputedStyle: () => ({display: 'block'})}), output = JSON.stringify(readback);
  assert.equal(readback.secrets[0].empty, false); assert.equal(readback.secrets[0].shown, true); assert.ok(readback.recoveryLength > 0);
  for (const marker of ['fixture-recovery-material-never-exported', 'fixture-password-never-exported', 'fixture-private-name-never-exported']) assert.equal(output.includes(marker), false);
});
test('installed grid comparison accepts native omitted empties but rejects changed real pane assignments', () => {
  const {DesktopBank} = require('./mouse-desktops.cjs'), L = require('./mouse/layout.js');
  const bank = new DesktopBank(), id = 'feed0000-1111-4222-8333-abcdef123456', tree = L.preset(2);
  const preferences = {...bank.preferences(), tree, slots: {p1: id, p2: ''}};
  bank.assign(id, bank.active);
  const live = bank.liveLayout(preferences, bank.active, [{id, lane: 'main'}]);
  assert.deepEqual(live.slots, {p1: id}, 'Production native layout omits an empty pane');
  assert.deepEqual(smoke.slotOccupancy(tree, preferences.slots), smoke.slotOccupancy(tree, live.slots));
  assert.deepEqual(smoke.slotOccupancy(tree, {}), {p1: '', p2: ''});
  assert.notDeepEqual(smoke.slotOccupancy(tree, {p1: id}), smoke.slotOccupancy(tree, {}));
  assert.notDeepEqual(smoke.slotOccupancy(tree, {p1: id}), smoke.slotOccupancy(tree, {p2: id}));
  assert.throws(() => smoke.slotOccupancy(tree, {p3: id}));
  assert.throws(() => smoke.slotOccupancy(tree, {p1: null}));
  const fixture = envelope(); fixture.edit(smoke.reportName(0), value => { value.written.workspace.placedTabIds = []; });
  assert.throws(() => S.verify(fixture.read));
});
test('account finalize hashes every consumed receipt and rejects linked files or escaped fixture passwords', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mouse645-account-acceptance-unit-'));
  t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
  const fixture = envelope(); for (const [name, bytes] of fixture.files) fs.writeFileSync(path.join(directory, name), bytes);
  const result = S.finalize(directory);
  const release = require('../tools/mouse-645-account-manifest.cjs').bind(directory, 'darwin', 'arm64');
  assert.equal(release.logicalDevices, 2); assert.equal(release.installedProcesses, 14);
  assert.equal(result.artifacts.length, fixture.files.size);
  for (const item of result.artifacts) { const value = fixture.files.get(item.file); assert.equal(item.bytes, value.length); assert.equal(item.sha256, createHash('sha256').update(value).digest('hex')); }
  const log = path.join(directory, 'mouse-645-account-run-0.log');
  fs.writeFileSync(log, smoke.constants.PASSWORDS.A); assert.throws(() => S.finalize(directory), /password/);
  assert.throws(() => require('../tools/mouse-645-account-manifest.cjs').bind(directory, 'darwin', 'arm64'));
  fs.unlinkSync(log); fs.symlinkSync(path.join(directory, 'mouse-645-account-run-1.log'), log);
  assert.throws(() => S.finalize(directory), /linked/);
});
test('Mac release requires the installed account gate, its independent manifest and retained UI gates', () => {
  const workflow = fs.readFileSync(path.join(__dirname, '../.github/workflows/mouse-macos.yml'), 'utf8');
  for (const name of ['MOUSE_645_ACCOUNT_ACCEPTANCE_PASS', 'mouse-645-account-acceptance.json',
    'mouse-645-account-manifest.cjs', 'account645', 'MOUSE_645_UI_NATIVE_PASS', 'mouse-645-manifest.cjs']) assert.ok(workflow.includes(name), name);
  const runner = fs.readFileSync(path.join(__dirname, '../tools/mouse-verify.py'), 'utf8');
  assert.match(runner, /mouse-645-account-verify\.cjs/); assert.match(runner, /account_result\.returncode/);
  assert.match(runner, /identity_runner\.run/);
});
test('external account fixture starts the real loopback HTTP and SQLite service with owner one reserved', async () => {
  const fixture = await S.serviceFixture();
  try {
    assert.equal(S.loopback(fixture.identityOrigin), true); assert.equal(S.loopback(fixture.browserOrigin), true);
    assert.equal(fixture.service.get('SELECT status FROM accounts WHERE id=1').status, 'reserved');
    assert.equal(fixture.service.get('PRAGMA journal_mode').journal_mode, 'wal');
    assert.equal((await fetch(fixture.identityOrigin + '/health')).status, 200);
    const page = await fetch(fixture.browserOrigin + '/page/A/'); assert.equal(page.status, 200);
    assert.match(await page.text(), /mouse645AccountFixture=true/);
    assert.equal((await fetch(fixture.browserOrigin + '/external')).status, 404);
    assert.equal(fixture.sessionCounts().activeSessions, 0);
  } finally { await fixture.close(); }
});
test('failed account coordinator reaps a detached child that ignores TERM and preserves its raw evidence', {skip: process.platform === 'win32'}, async t => {
  const {execFile} = require('node:child_process'), {promisify} = require('node:util');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mouse645-account-cleanup-'));
  const receipt = path.join(directory, 'native-failure.json'), log = path.join(directory, 'native.log');
  let pid;
  t.after(() => {
    if (pid) { try { process.kill(pid, 'SIGKILL'); } catch {} }
    fs.rmSync(directory, {recursive: true, force: true});
  });
  const raw = JSON.stringify({completed: false, error: {message: 'owned native input fixture failed'}}) + '\n';
  const native = `const fs=require('node:fs');process.on('SIGTERM',()=>{});fs.writeFileSync(${JSON.stringify(receipt)},${JSON.stringify(raw)});console.log('NATIVE_FAILURE_EVIDENCE');setInterval(()=>{},1000);`;
  const coordinator = `
    const fs=require('node:fs'),assert=require('node:assert/strict'),{spawn}=require('node:child_process');
    const runner=require(${JSON.stringify(path.resolve(__dirname, '../tools/mouse-645-account-verify.cjs'))});
    (async()=>{
      const fixture=await runner.serviceFixture();
      const fd=fs.openSync(${JSON.stringify(log)},'wx',0o600);
      const child=spawn(process.execPath,['-e',${JSON.stringify(native)}],{detached:true,stdio:['ignore',fd,fd]});fs.closeSync(fd);
      console.log('OWNED_CHILD '+child.pid);
      try {
        const deadline=Date.now()+2000;
        while(!fs.existsSync(${JSON.stringify(receipt)})&&Date.now()<deadline)await new Promise(r=>setTimeout(r,10));
        assert.equal(fs.readFileSync(${JSON.stringify(receipt)},'utf8'),${JSON.stringify(raw)});
        assert.equal((await fetch(fixture.identityOrigin+'/health')).status,200);
        assert.equal((await fetch(fixture.browserOrigin+'/page/A/')).status,200);
        child.kill('SIGTERM');await new Promise(r=>setTimeout(r,50));await fixture.close();
        await new Promise(setImmediate);
        assert.equal(fixture.service.closed,true);assert.equal(child.exitCode,null);assert.equal(child.signalCode,null);
        const resources=process.getActiveResourcesInfo();
        assert.ok(resources.includes('ProcessWrap'));assert.ok(!resources.includes('TCPServerWrap'));
        console.log('REMAINING_CHILD_RESOURCE '+JSON.stringify(resources));
        throw Error('owned native input fixture failed');
      } finally {
        const executable=fs.realpathSync(process.execPath),options={};
        if(process.platform==='linux')options.observe=async(pid,expected)=>{
          assert.equal(pid,child.pid);assert.equal(fs.readlinkSync('/proc/'+pid+'/exe'),expected);
          return {pid,executable:expected};
        };
        try {console.log('CLEANUP_REPORT '+JSON.stringify(await runner.terminateOwnedProcesses([child.pid],executable,options)));}
        finally {child.unref();await fixture.close();}
      }
    })().catch(error=>{console.error('MOUSE_645_ACCOUNT_ACCEPTANCE_FAIL: '+error.message);process.exitCode=1;});
  `;
  const began = Date.now();
  await assert.rejects(promisify(execFile)(process.execPath, ['-e', coordinator], {timeout: 10000, maxBuffer: 16384}), error => {
    pid = Number(/OWNED_CHILD (\d+)/.exec(error.stdout || '')?.[1]);
    assert.ok(Number.isSafeInteger(pid) && pid > 0);assert.equal(error.code,1);assert.equal(error.killed,false);
    assert.match(error.stdout,/REMAINING_CHILD_RESOURCE .*ProcessWrap/);
    const cleanup=JSON.parse(/^CLEANUP_REPORT (.+)$/m.exec(error.stdout)?.[1] || 'null');
    assert.equal(cleanup?.completed,true);assert.equal(cleanup.budgetMs,10000);
    assert.equal(cleanup.processes.length,1);assert.equal(cleanup.processes[0].pid,pid);
    assert.equal(cleanup.processes[0].gone,true);assert.deepEqual(cleanup.processes[0].signals,['SIGTERM','SIGKILL']);
    assert.match(error.stderr,/MOUSE_645_ACCOUNT_ACCEPTANCE_FAIL: owned native input fixture failed/);
    assert.doesNotMatch(error.stdout + error.stderr,/MOUSE_645_ACCOUNT_ACCEPTANCE_PASS/);
    return true;
  });
  assert.ok(Date.now()-began<8000,'The failure must return before the subprocess timeout');
  assert.throws(()=>process.kill(pid,0),error=>error.code==='ESRCH');pid=undefined;
  assert.equal(fs.readFileSync(receipt,'utf8'),raw);assert.equal(fs.readFileSync(log,'utf8'),'NATIVE_FAILURE_EVIDENCE\n');
});
