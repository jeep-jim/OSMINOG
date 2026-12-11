'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {DesktopBank} = require('./mouse-desktops.cjs');
const {availableWindows, createReader} = require('./mouse-home-reader.cjs');

function fixture() {
  const bank = new DesktopBank(null, {}, 'darwin'), calls = [];
  const browser = {privateMode: false, session: {}, project: 'trader-os-main',
    mouseDesktops: {bank, previews: {}}, tabs: new Map()};
  function add(id, room = bank.active, placed = true, url = 'https://vehicle.test/path?vin=example#hash') {
    const wc = {
      session: browser.session, isDestroyed: () => false, isLoadingMainFrame: () => false,
      getURL: () => url, getTitle: () => url, mainFrame: {processId: 13, routingId: 29},
      executeJavaScriptInIsolatedWorld(world, [{code}], gesture) {
        calls.push({id, world, code, gesture});
        return Promise.resolve({text: 'Visible material', truncated: false});
      }
    };
    const tab = {id, project: browser.project, siteColorDocument: url, view: {webContents: wc}, navigationEpoch: 1};
    bank.members[id] = room;
    browser.tabs.set(id, tab);
    if (placed) bank.items.find(d => d.id === room).layout.slots[id] = id;
    return tab;
  }
  add('chat').lane = 'side';
  bank.current().layout.aiId = 'chat';
  const tab = add('car');
  add('other', 'desk-1');
  add('extra', 'desk-1', false);
  const grant = {active: true};
  const reader = (scope = 'room', ids, live = false) =>
    createReader(browser, {scope, ids, live, aiId: 'chat', valid: () => grant.active});
  return {browser, bank, add, tab, wc: tab.view.webContents, calls, reader, grant};
}

const ids = reader => reader.list().map(row => row.id);
function navigate(tab, url) {
  tab.navigationEpoch++;
  tab.view.webContents.getURL = () => url;
  tab.siteColorDocument = url;
}

test('live room and Home count occupied slots and follow eligible main windows including AI sites', async () => {
  const {reader, browser, add, bank, calls} = fixture();
  const room = reader('room', [], true), home = reader('home', [], true);
  assert.equal(room.total(), 1);
  assert.equal(home.total(), 2);
  const deep = add('deep', bank.active, true, 'https://chat.deepseek.com/a/chat/s/123');
  for (const host of ['chatgpt.com', 'claude.ai', 'gemini.google.com', 'grok.com']) {
    add(host, bank.active, true, 'https://' + host + '/chat/1');
  }
  add('login', bank.active, true, 'https://auth.example.org/detail');
  add('vk', bank.active, true, 'https://vk.ru/audio');
  add('protected').privateMode = true;
  const pending = add('pending');
  pending.siteColorPending = true;
  add('web');
  add('overflow', bank.active, false);
  add('new-room', 'desk-1');
  bank.current().layout.slots.empty = '';
  assert.equal(room.total(), 11);
  assert.equal(home.total(), 13);
  assert.deepEqual(ids(room), ['car', 'deep', 'chatgpt.com', 'claude.ai', 'gemini.google.com', 'grok.com', 'vk', 'web']);
  assert.equal(ids(home).length, 10);
  assert.ok(ids(home).includes('new-room'));
  pending.siteColorPending = false;
  assert.equal(ids(room).length, 9);
  const picker = availableWindows(browser, {live: true}).map(row => row.id);
  assert.ok(picker.includes('deep') && picker.includes('overflow'));
  assert.ok(!picker.includes('chat') && !picker.includes('login'));
  assert.ok(!availableWindows(browser).some(row => row.id === 'deep'));
  for (const id of ['chat', 'other', 'overflow', 'login', 'protected']) await assert.rejects(room.read(id));
  assert.deepEqual(calls, []);
  assert.equal((await room.read('deep')).site, 'chat.deepseek.com');
  navigate(deep, 'https://chat.deepseek.com/login');
  assert.ok(!ids(room).includes('deep'));
  navigate(deep, 'https://chat.deepseek.com/a/chat/s/345');
  assert.ok(ids(room).includes('deep'));
  delete bank.current().layout.slots.deep;
  bank.members.deep = 'desk-1';
  bank.items.find(item => item.id === 'desk-1').layout.slots.deep = 'deep';
  assert.equal(room.total(), 10);
  assert.equal(home.total(), 13);
  assert.ok(!ids(room).includes('deep') && ids(home).includes('deep'));
});

test('live selected windows follow committed navigation and reload without inheriting a replacement', async () => {
  const {reader, browser, add, tab, wc, calls, bank} = fixture();
  const picks = ['car'], selected = reader('selected', picks, true);
  picks.push('other');
  add('later');
  assert.equal(selected.total(), 1);
  assert.deepEqual(ids(selected), ['car']);
  const original = selected.list()[0];
  wc.isLoadingMainFrame = () => true;
  assert.deepEqual(selected.list(), []);
  wc.isLoadingMainFrame = () => false;
  navigate(tab, 'https://vk.ru/audio?section=all');
  assert.equal(selected.isCurrent(original), false);
  await assert.rejects(selected.read('car', original));
  await assert.rejects(selected.read('later'));
  assert.deepEqual(calls, []);
  const vk = selected.list()[0];
  const page = await selected.read('car', vk);
  assert.ok(selected.isCurrent(page));
  assert.equal(page.site, 'vk.ru');
  assert.doesNotMatch(JSON.stringify(page), /section|https|navigationEpoch|routingId|processId/);
  navigate(tab, wc.getURL());
  assert.equal(selected.isCurrent(page), false);
  assert.ok((await selected.read('car')).text);
  wc.getURL = () => 'https://vk.ru/audio?section=playlists';
  assert.deepEqual(selected.list(), []);
  tab.siteColorDocument = wc.getURL();
  assert.deepEqual(ids(selected), ['car']);
  for (const path of ['/oauth', '/%6cogin', '/callback?code=one', '/?token=credential', '/#access_token=private']) {
    navigate(tab, 'https://vk.ru' + path);
    assert.deepEqual(ids(selected), []);
    await assert.rejects(selected.read('car'));
  }
  navigate(tab, 'https://vk.ru/audio');
  assert.deepEqual(ids(selected), ['car']);
  const replacement = add('car', bank.active, true, wc.getURL());
  assert.equal(browser.tabs.get('car'), replacement);
  assert.deepEqual(selected.list(), []);
  await assert.rejects(selected.read('car'));
});

test('response eligibility is bound to one document and one grant for both live and snapshot mode', async () => {
  for (const live of [false, true]) {
    const {reader, grant, tab, wc} = fixture();
    const active = reader('room', [], live), foreign = reader('room', [], live);
    const listed = active.list()[0];
    assert.ok(active.isCurrent(listed));
    assert.equal(active.isCurrent({...listed}), false);
    assert.equal(foreign.isCurrent(listed), false);
    await assert.rejects(foreign.read('car', listed));
    const read = await active.read('car', listed);
    assert.ok(active.isCurrent(read));
    navigate(tab, wc.getURL());
    assert.equal(active.isCurrent(read), false);
    assert.equal(active.isCurrent(listed), false);
    await assert.rejects(active.read('car', listed));
    assert.equal(active.list().length, live ? 1 : 0);
    grant.active = false;
    assert.equal(active.isCurrent(read), false);
    assert.throws(() => active.total());
  }
});

test('a room, the whole Home and explicit picks have separate read scopes and never gain new windows', async () => {
  const {reader, browser, add, calls} = fixture();
  const room = reader(), home = reader('home'), rows = ['extra'], picks = reader('selected', rows);
  rows.push('car');
  add('opened-later');
  assert.deepEqual(ids(room), ['car']);
  assert.deepEqual(ids(home), ['car', 'other']);
  assert.deepEqual(ids(picks), ['extra']);
  const picker = availableWindows(browser);
  assert.equal(picker.find(w => w.id === 'extra').placed, false);
  assert.deepEqual(picker.map(w => w.id), ['car', 'opened-later', 'other', 'extra']);
  assert.throws(() => reader('selected', []));
  assert.throws(() => reader('selected', ['car', 'chat']));
  assert.throws(() => reader('bogus'));
  await assert.rejects(room.read('other'));
  await assert.rejects(home.read('extra'));
  await assert.rejects(picks.read('car'));
  assert.deepEqual(calls, []);
  assert.equal((await picks.read('extra')).text, 'Visible material');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].id, 'extra');
  assert.ok(calls[0].world > 999);
  assert.equal(calls[0].gesture, false);
  assert.doesNotMatch(calls[0].code, /vehicle\.test|vin=example/);
});

test('picker omits non-web, login, secret-bearing, private, preview, extension and chat windows', () => {
  const {browser, add, bank, calls, reader} = fixture();
  for (const [index, url] of ['file:///tmp/private', 'data:text/html,text', 'mouse://start', 'chrome-extension://a/',
    'https://user:pass@vehicle.test', 'https://vehicle.test/?token=value', 'https://vehicle.test/#access_token=credential',
    'https://vehicle.test/authorize', 'https://vehicle.test/a/%6cogin', 'https://vehicle.test/auth/callback?code=pkce',
    'https://vehicle.test/' + 'a'.repeat(2200), 'https://chatgpt.com./c/abc', 'https://chat.deepseek.com/',
    'https://claude.ai/', 'https://gemini.google.com/'].entries()) add('url' + index, bank.active, true, url);
  for (const key of ['internal', 'managedExtension', 'privateMode', 'provider', 'ephemeral', 'error', 'previewOf', 'siteColorPending']) add(key)[key] = true;
  add('wrong-session').view.webContents.session = {};
  add('detached').view.webContents.mainFrame.detached = true;
  add('old-project').project = 'old-project';
  add('pending').view.webContents.isLoadingMainFrame = () => true;
  add('hidden-side').lane = 'side';
  add('stored-chat');
  bank.current().layout.aiSessions['https://example.test'] = 'stored-chat';
  assert.deepEqual(availableWindows(browser).map(row => row.id), ['car', 'other', 'extra']);
  assert.doesNotMatch(JSON.stringify(reader().list()), /https:|vin=example|#hash/);
  assert.deepEqual(calls, []);
  browser.privateMode = true;
  assert.deepEqual(availableWindows(browser), []);
  assert.throws(() => reader());
});

test('a denied or revoked conversation cannot enumerate names or race a read', async () => {
  const {grant, calls, reader} = fixture();
  const active = reader();
  grant.active = false;
  assert.throws(() => active.list());
  await assert.rejects(active.read('car'));
  assert.deepEqual(calls, []);
  grant.active = true;
  const pending = reader().read('car');
  assert.equal(calls.length, 1);
  grant.active = false;
  await assert.rejects(pending, /Window unavailable/);
});

test('all document/profile pins are checked after awaiting the isolated world', async () => {
  for (const live of [false, true]) for (const mutate of [
    f => f.tab.navigationEpoch++,
    f => navigate(f.tab, 'https://vk.ru/audio'),
    f => { f.wc.getURL = () => 'https://vehicle.test/different'; },
    f => { f.wc.mainFrame.routingId++; },
    f => { f.wc.mainFrame.processId++; },
    f => { f.wc.isDestroyed = () => true; },
    f => { f.tab.view.webContents = {...f.wc}; },
    f => { f.browser.tabs.set('car', {...f.tab}); },
    f => { f.browser.project = 'another'; },
    f => { f.browser.session = f.wc.session = {}; },
    f => { f.browser.privateMode = true; },
    f => { f.browser.mouseDesktops.previews.locked = true; },
    f => { f.browser.disposed = true; },
    f => { f.bank.active = 'desk-1'; },
    f => { f.bank.members.car = 'desk-1'; },
    f => { delete f.bank.current().layout.slots.car; }
  ]) {
    const f = fixture();
    const pending = f.reader('room', [], live).read('car');
    assert.equal(f.calls.length, 1);
    mutate(f);
    await assert.rejects(pending, /Window unavailable/, String(mutate));
  }
});

test('no raw renderer errors, URLs or extra return fields cross the result boundary', async () => {
  const {reader, wc} = fixture(), active = reader();
  wc.executeJavaScriptInIsolatedWorld = async () => { throw Error('private error'); };
  await assert.rejects(active.read('car'), {message: 'Window unavailable'});
  wc.executeJavaScriptInIsolatedWorld = async () => ({text: 'a'.repeat(12001), truncated: false});
  await assert.rejects(active.read('car'));
  wc.getTitle = () => 'Foo https://vehicle.test/?private';
  wc.executeJavaScriptInIsolatedWorld = async () => ({text: 'API_KEY=private Bearer private https://vehicle.test/private', truncated: false, fields: ['private']});
  assert.doesNotMatch(JSON.stringify(await active.read('car')), /private/);
});

test('isolated Chromium page returns visible table data without controls, hidden text or embedded frames',
    {skip: !process.env.PLAYWRIGHT_EXECUTABLE}, async t => {
  const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const host = await chromium.launch({executablePath: process.env.PLAYWRIGHT_EXECUTABLE, headless: true});
  t.after(() => host.close());
  const page = await host.newPage();
  await page.route('**/*', r => r.abort());
  await page.setContent(`<!doctype html>
    <h1>Объявление</h1><table><tr><td>Цена</td><td>1 000 000</td></tr></table>
    <a href="https://private.test/">Описание</a>
    <form>private<input name="address" value="private"></form>
    <input type="password" value="private"><textarea>private</textarea><select><option>private</option></select>
    <div contenteditable="true"><span>private</span></div><div role="textbox">private</div>
    <span style="display:none">private</span><span aria-hidden="true">private</span><span hidden>private</span>
    <span style="visibility:hidden">private</span><span style="opacity:0">private</span>
    <span style="position:absolute;left:-99999px">private</span><span style="color:transparent">private</span>
    <span style="-webkit-text-security:disc">private</span><div style="height:0;overflow:hidden">private</div>
    <iframe srcdoc="private"></iframe><details>private</details>
    <script>window.getComputedStyle = () => { throw Error('page script called'); };</script>`);
  const cdp = await page.context().newCDPSession(page);
  const {frameTree} = await cdp.send('Page.getFrameTree');
  const {executionContextId} = await cdp.send('Page.createIsolatedWorld', {frameId: frameTree.frame.id, worldName: 'reader-test'});
  const {wc, reader} = fixture();
  wc.executeJavaScriptInIsolatedWorld = async (world, [{code}]) => {
    const response = await cdp.send('Runtime.evaluate', {expression: code, contextId: executionContextId, returnByValue: true});
    return response.result.value;
  };
  const active = reader('room', [], true);
  const result = await active.read('car');
  assert.equal(result.text, 'Объявление\nЦена | 1 000 000\nОписание');
  assert.equal(result.truncated, false);
  await page.evaluate(() => { document.body.textContent = 'a'.repeat(15000); });
  const long = await active.read('car');
  assert.equal(long.text.length, 12000);
  assert.equal(long.truncated, true);
});
