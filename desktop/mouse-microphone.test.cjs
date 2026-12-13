'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {createMicrophone} = require('./mouse-microphone.cjs');

const origin = 'https://chatgpt.com';
const href = origin + '/c/keep-private?conversation=private';
const source = {requestingUrl: href, securityOrigin: origin + '/', isMainFrame: true};
const audio = {...source, mediaTypes: ['audio']};
const check = {...source, mediaType: 'audio'};

function fixture(initial = 'not-determined', {platform = 'darwin', privateMode = false} = {}) {
  const f = {
    mac: initial, available: true, answers: [], questions: [], macRequests: [], external: [],
    allow: true, locale: 'ru', visible: true, room: {layout: {aiOpen: true, aiId: 'chat'}}
  };
  const win = {on() {}, webContents: {on() {}}, isDestroyed: () => false,
    isVisible: () => f.visible, isMinimized: () => false, isFocused: () => f.focused !== false};
  const session = {
    on() {},
    setPermissionCheckHandler(fn) { this.check = fn; },
    setPermissionRequestHandler(fn) { this.request = fn; }
  };
  const electron = {
    systemPreferences: {
      getMediaAccessStatus(kind) { assert.equal(kind, 'microphone'); return f.mac; },
      async askForMediaAccess(kind) {
        f.macRequests.push(kind);
        if (f.onMac) await f.onMac();
        f.mac = f.allow ? 'granted' : 'denied';
        return f.allow;
      }
    },
    shell: {async openExternal(url) { f.external.push(url); }},
    dialog: {async showMessageBox(parent, details) {
      assert.equal(parent, win);
      f.questions.push(details);
      if (f.onDialog) await f.onDialog();
      return {response: f.answers.shift() ?? 0};
    }}
  };
  // Exercise the actual BrowserWorkspace callbacks with a fake native session.
  const scope = {process: {platform}, module: {}, URL, require(id) {
    if (id === 'electron') return electron;
    if (id === './connection-diagnostics.cjs') return {ConnectionDiagnostics: class { attach() {} }};
    if (id === './page-context.cjs' || id === './network.cjs') return {};
    return require(id);
  }};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'browser.cjs'), 'utf8'), scope);
  const browser = new scope.module.exports.BrowserWorkspace(win, null, {session, privateMode});
  browser.project = 'active';
  browser.mouseDesktops = {bank: {current: () => f.room, preferences: () => ({locale: f.locale})}};
  const wc = {session, mainFrame: {url: href, origin}, getURL: () => href,
    isLoadingMainFrame: () => false, isDestroyed: () => false};
  const tab = {id: 'chat', lane: 'side', navigationEpoch: 2, project: 'active',
    visible: true, view: {webContents: wc, getVisible: () => true}};
  browser.tabs.set('chat', tab);
  if (['darwin','win32'].includes(platform) && !privateMode) {
    browser.mouseMicrophone = createMicrophone({electron, browser, win, platform, available: () => f.available});
  }
  f.request = async (info = audio, target = wc, permission = 'media') => {
    const calls = [];
    await session.request(target, permission, result => calls.push(result), info);
    assert.equal(calls.length, 1);
    return calls[0];
  };
  f.check = (info = check, target = wc, from = origin) => session.check(target, 'media', from, info);
  return Object.assign(f, {browser, mic: browser.mouseMicrophone, session, wc, tab, electron});
}

test('a visible web chat requires site approval, then macOS, then the same live document', async () => {
  const f = fixture();
  assert.equal(f.check(), false);
  assert.equal(await f.request(), false);
  assert.deepEqual(f.macRequests, []);
  assert.equal(f.questions[0].defaultId, 0);
  assert.equal(f.questions[0].cancelId, 0);
  assert.match(f.questions[0].message, /https:\/\/chatgpt\.com/);
  assert.doesNotMatch(JSON.stringify(f.questions), /keep-private|conversation/);
  f.answers.push(1);
  assert.equal(await f.request(), true);
  assert.deepEqual(f.macRequests, ['microphone']);
  assert.equal(f.check(), true);
  assert.equal(f.check({...check, securityOrigin: undefined}), true);
  // Electron 44 GetPermissionResultForCurrentDocument sets embeddingOrigin
  // even on a top-level navigator.permissions.query({name: 'microphone'}).
  const query = {requestingUrl: href, mediaType: 'audio', isMainFrame: true, embeddingOrigin: origin + '/'};
  assert.equal(f.check(query), true);
  assert.equal(f.check({...query, isMainFrame: false}), false);
  assert.equal(await f.request(), true);
  assert.equal(f.questions.length, 2);
  for (const other of [{mediaType: 'video'}, {mediaType: 'unknown'}, {isMainFrame: false},
    {embeddingOrigin: 'https://other.test'}, {securityOrigin: 'https://other.test'}]) {
    assert.equal(f.check({...check, ...other}), false);
  }
  assert.equal(f.check(check, f.wc, 'https://other.test'), false);
  const wc2 = {...f.wc};
  f.browser.tabs.set('second', {...f.tab, view: {...f.tab.view, webContents: wc2}});
  assert.equal(f.check(check, wc2), false);
  f.tab.navigationEpoch++;
  assert.equal(f.check(), false);
  assert.equal(await f.request(), false);
});

test('verified voice covers a single audio request, in either event order', async () => {
  for (const early of [false, true]) {
    const f = fixture('granted');
    const decide = f.mic.prepareVoice(f.wc, () => true);
    assert.equal(f.check(), false);
    if (!early) decide(true);
    const request = f.request();
    if (early) decide(true);
    assert.equal(await request, true);
    assert.deepEqual(f.questions, []);
    assert.deepEqual(f.macRequests, []);
    assert.equal(f.check(), false);
    assert.equal(await f.request(), false);
    assert.equal(f.questions.length, 1);
  }
});

test('a racing microphone request fails on cancellation, failed click or changed context', async () => {
  for (const change of [
    f => f.mic.cancelVoice(), f => f.focused = false, f => f.optIn = false,
    f => f.mac = 'denied', f => f.available = false, f => f.tab.visible = false,
    f => f.tab.navigationEpoch++, f => f.wc.mainFrame = {...f.wc.mainFrame}, null
  ]) {
    const f = fixture('granted');
    f.optIn = true;
    const decide = f.mic.prepareVoice(f.wc, () => f.optIn);
    const request = f.request();
    change?.(f);
    decide(change !== null);
    assert.equal(await request, false);
    assert.equal(f.check(), false);
    assert.deepEqual(f.macRequests, []);
  }
});

test('an unused voice decision expires', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const f = fixture('granted');
  f.mic.prepareVoice(f.wc, () => true)(true);
  t.mock.timers.tick(8001);
  assert.equal(await f.request(), false);
  assert.equal(f.questions.length, 1);
});

test('voice permission cannot spread to other tabs, frames, devices or similar hosts', async () => {
  const f = fixture('granted');
  const other = {...f.wc};
  f.browser.tabs.set('other', {...f.tab, id: 'other', view: {...f.tab.view, webContents: other}});
  f.mic.prepareVoice(f.wc, () => true)(true);
  assert.equal(await f.request({...audio, isMainFrame: false}), false);
  assert.equal(await f.request({...audio, mediaTypes: ['audio', 'video']}), false);
  assert.equal(await f.request(audio, other), false);
  f.mic.cancelVoice();
  for (const site of ['https://chatgpt.com.example.org', 'https://chatgpt.com:8443', 'https://chat.deepseek.com']) {
    const x = fixture('granted');
    x.wc.getURL = () => site + '/';
    x.wc.mainFrame = {url: x.wc.getURL(), origin: site};
    x.mic.prepareVoice(x.wc, () => true)?.(true);
    assert.equal(await x.request({...audio, requestingUrl: x.wc.getURL(), securityOrigin: site}), false);
    assert.equal(x.questions.length, 1);
  }
});

test('ordinary HTTPS pages and interactive provider tabs also need explicit consent', async () => {
  for (const provider of [false, true]) {
    const f = fixture('granted');
    f.tab.lane = 'main';
    if (provider) {
      f.browser.tabs.clear();
      f.browser.providers.set('manual', f.tab);
    }
    const url = 'https://voice.example:8443/talk';
    f.wc.getURL = () => url;
    f.wc.mainFrame.url = url;
    f.wc.mainFrame.origin = new URL(url).origin;
    f.answers.push(1);
    assert.equal(await f.request({...audio, requestingUrl: url, securityOrigin: 'https://voice.example:8443'}), true);
    assert.match(f.questions[0].message, /voice\.example:8443/);
    assert.deepEqual(f.macRequests, []);
  }
});

test('untrusted media, frames, schemes and unavailable tabs fail closed without a native dialog', async () => {
  const f = fixture('granted');
  for (const mediaTypes of [undefined, [], ['video'], ['video', 'audio'], ['audio', 'other'], 'audio']) {
    assert.equal(await f.request({...audio, mediaTypes}), false);
  }
  for (const other of [{requestingUrl: 'https://another.test'}, {securityOrigin: 'https://another.test'},
    {requestingUrl: 'https://name:secret@chatgpt.com'}, {embeddingOrigin: 'https://other.test'},
    {isMainFrame: false}, {isMainFrame: undefined}, {requestingUrl: undefined}]) {
    assert.equal(await f.request({...audio, ...other}), false);
  }
  assert.equal(await f.request(audio, null), false);
  assert.equal(await f.request(audio, {...f.wc}), false);
  assert.equal(await f.request(audio, f.wc, 'display-capture'), false);
  assert.equal(f.questions.length, 0);
  for (const change of [
    x => x.available = false, x => x.visible = false, x => x.tab.visible = false,
    x => x.tab.ephemeral = true, x => x.tab.previewOf = 'other', x => x.tab.managedExtension = 'managed',
    x => x.tab.project = 'other', x => x.browser.disposed = true, x => x.wc.isDestroyed = () => true,
    x => x.wc.isLoadingMainFrame = () => true, x => x.wc.session = {}, x => x.wc.mainFrame.detached = true,
    x => x.tab.view.getVisible = () => false, x => x.wc.mainFrame.url = 'https://other.test',
    x => x.wc.mainFrame.origin = 'null'
  ]) {
    const x = fixture('granted');
    change(x);
    assert.equal(await x.request(), false);
    assert.equal(x.questions.length, 0);
  }
  for (const url of ['http://example.net', 'file:///tmp/private', 'about:blank', 'data:text/html,hi']) {
    const x = fixture('granted');
    x.wc.getURL = () => url;
    x.wc.mainFrame.url = url;
    assert.equal(await x.request({...audio, requestingUrl: url, securityOrigin: url}), false);
    assert.equal(x.questions.length, 0);
  }
  const priv = fixture('granted', {privateMode: true});
  assert.equal(await priv.request(), false);
  assert.equal(priv.questions.length, 0);
});

test('menu can request OS permission before a site calls getUserMedia, even with an empty System Settings list', async () => {
  const f = fixture();
  assert.equal(await f.mic.settings(), 'not-determined');
  assert.deepEqual(f.macRequests, []);
  f.answers.push(1, 0);
  assert.equal(await f.mic.settings(), 'granted');
  assert.deepEqual(f.macRequests, ['microphone']);
  assert.equal(f.check(), false);
  assert.match(f.questions.at(-1).detail, /chatgpt\.com/);
  f.answers.push(1);
  assert.equal(await f.mic.settings(), 'granted');
  assert.equal(f.check(), true);
  f.mac = 'denied';
  assert.equal(f.check(), false);
  f.answers.push(1);
  await f.mic.settings();
  assert.deepEqual(f.external, ['x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone']);
  assert.deepEqual(f.macRequests, ['microphone']);
});

test('settings never silently grant a replaced or hidden chat', async () => {
  const f = fixture('granted');
  f.answers.push(1);
  f.onDialog = () => f.room.layout.aiId = 'other';
  await f.mic.settings();
  assert.equal(f.check(), false);
  f.locale = 'en';
  await f.mic.settings();
  assert.match(f.questions.at(-1).detail, /Sound → Input/);
  assert.deepEqual(f.questions.at(-1).buttons, ['OK']);
});

test('macOS denial, restricted access and errors never lead to site approval', async () => {
  for (const state of ['denied', 'restricted', 'unknown', 'not-determined']) {
    const f = fixture(state);
    f.allow = false;
    f.answers.push(1, 0);
    assert.equal(await f.request(), false);
    assert.equal(f.check(), false);
    assert.match(f.questions.at(-1).detail, /Конфиденциальность и безопасность.*Микрофон/);
    assert.deepEqual(f.macRequests, state === 'not-determined' ? ['microphone'] : []);
    assert.deepEqual(f.external, []);
  }
  const f = fixture();
  f.answers.push(1, 0);
  f.onMac = () => { throw Error('Native error'); };
  assert.equal(await f.request(), false);
  f.onDialog = () => { throw Error('No dialog'); };
  assert.equal(await f.request(), false);
});

test('tab replacement, navigation, or closure during either prompt invalidates a pending grant', async () => {
  for (const at of ['onDialog', 'onMac']) {
    for (const change of [
      x => x.tab.navigationEpoch++, x => x.wc.mainFrame = {...x.wc.mainFrame},
      x => x.browser.tabs.clear(), x => x.available = false, x => x.wc.isDestroyed = () => true
    ]) {
      const f = fixture();
      f.answers.push(1);
      f[at] = () => change(f);
      assert.equal(await f.request(), false);
      assert.equal(f.check(), false);
      if (at === 'onDialog') assert.deepEqual(f.macRequests, []);
    }
  }
});

test('a second request cannot pile up behind an outstanding prompt', async () => {
  const f = fixture('granted');
  let resolve;
  f.onDialog = () => new Promise(done => { resolve = done; });
  f.answers.push(1);
  const first = f.request();
  assert.equal(await f.request(), false);
  await f.mic.settings();
  assert.equal(f.questions.length, 1);
  resolve();
  assert.equal(await first, true);
});

test('other permission handlers keep fullscreen policy and the legacy Linux media flow', async () => {
  const f = fixture();
  f.browser.mouseHtmlFullscreen = {canEnter: (_, tab) => tab === f.tab};
  assert.equal(f.session.check(f.wc, 'fullscreen'), true);
  assert.equal(await f.request({}, f.wc, 'fullscreen'), true);
  assert.equal(await f.request({}, f.wc, 'usb'), false);
  assert.equal(await f.request({}, f.wc, 'mediaKeySystem'), false);
  assert.deepEqual(f.questions, []);
  const pc = fixture('granted', {platform: 'linux'});
  pc.answers.push(1);
  assert.equal(await pc.request(), true);
  assert.match(pc.questions[0].message, /media/);
  assert.deepEqual(pc.macRequests, []);
});

test('Windows microphone requires separate site consent on the same live document and never requests macOS permission', async () => {
  const f = fixture('granted', {platform:'win32'});
  assert.equal(f.check(), false);
  assert.equal(await f.request(), false);
  f.answers.push(1);
  assert.equal(await f.request(), true);
  assert.match(f.questions[1].detail, /Windows/);
  assert.equal(f.check(), true);
  assert.equal(await f.request({...audio, mediaTypes:['video']}), false);
  f.tab.navigationEpoch++;
  assert.equal(f.check(), false);
  f.answers.push(1);
  f.onDialog=()=>f.tab.navigationEpoch++;
  assert.equal(await f.request(), false);
  assert.deepEqual(f.macRequests, []);
  const priv = fixture('granted', {platform:'win32',privateMode:true});
  priv.answers.push(1);
  assert.equal(await priv.request(), false);
  assert.deepEqual(priv.questions, []);
});
test('Windows denied or unknown microphone status cannot be elevated by the site or AI', async () => {
  for (const state of ['denied','restricted','unknown','not-determined']) {
    const f = fixture(state,{platform:'win32'});
    f.answers.push(1,1);
    assert.equal(await f.request(),false);
    assert.equal(f.check(),false);
    assert.deepEqual(f.external,['ms-settings:privacy-microphone']);
    assert.deepEqual(f.macRequests,[]);
    assert.match(f.questions[1].detail,/Windows/);
  }
});
