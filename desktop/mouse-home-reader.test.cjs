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
  const reader = (scope = 'room', ids) => createReader(browser, {scope, ids, aiId: 'chat', valid: () => grant.active});
  return {browser, bank, add, tab, wc: tab.view.webContents, calls, reader, grant};
}

const ids = reader => reader.list().map(row => row.id);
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
  for (const mutate of [
    f => f.tab.navigationEpoch++,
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
    const pending = f.reader().read('car');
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
  const active = reader();
  const result = await active.read('car');
  assert.equal(result.text, 'Объявление\nЦена | 1 000 000\nОписание');
  assert.equal(result.truncated, false);
  await page.evaluate(() => { document.body.textContent = 'a'.repeat(15000); });
  const long = await active.read('car');
  assert.equal(long.text.length, 12000);
  assert.equal(long.truncated, true);
});
