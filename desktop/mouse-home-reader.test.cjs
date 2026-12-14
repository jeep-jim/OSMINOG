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

test('native room fixture rejects an explicit source-chat selection before granting its valid peers', async () => {
  const {grant} = require('./mouse-home-mcp.cjs');
  const f = fixture();
  // Keep the source as a real ordinary main-pane candidate, so the source
  // exclusion is not accidentally provided only by the side-panel filter.
  delete f.browser.tabs.get('chat').lane;
  const options = {scope: 'selected', ids: ['car', 'other'], aiId: 'chat', control: true};
  const context = {browser: f.browser, options, valid: () => true, emit: () => {},
    direct: true, live: true, approve: async () => true};
  assert.throws(() => grant({...context, options: {...options, ids: [...options.ids, 'chat']}}),
    {name: 'Error', message: 'Window unavailable'});
  assert.deepEqual(f.calls, []);
  const access = grant(context);
  try {
    const reply = await access.invoke('list_windows', {});
    assert.equal(reply.failed, false);
    assert.equal(access.status().count, 2);
    assert.equal(access.selection().some(row => row.id === 'chat'), false);
    assert.deepEqual(access.selection().map(row => row.id), options.ids);
    assert.deepEqual(f.calls, []);
  } finally { access.stop(); }
});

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

test('empty and hydrating pages retry only on the original document and the original live grant', async () => {
  const f = fixture();
  navigate(f.tab, 'https://chat.deepseek.com/a/chat/s/conversation');
  const reader = f.reader('room', [], true);
  let calls = 0;
  f.wc.executeJavaScriptInIsolatedWorld = async () => {
    calls++;
    if (calls === 1) return {text: 'History', truncated: false, message: null};
    return {text: 'History\nОтвет получен\nFooter', truncated: false, message: {role: 'markdown', suffix: 6, length: 14}};
  };
  const read = await reader.read('car');
  assert.match(read.text, /блок Markdown\]\nОтвет получен\n\[Конец блока\]\nFooter/);
  assert.equal(calls, 2);
  f.wc.executeJavaScriptInIsolatedWorld = async () => { calls++; return {text: '', truncated: false}; };
  assert.equal((await reader.read('car', read, {search:true})).text, '');
  assert.equal(calls, 3);
  for (const change of [() => f.tab.navigationEpoch++, () => { f.grant.active = false; }]) {
    const before = calls, pending = reader.read('car');
    await new Promise(resolve => setImmediate(resolve));
    change();
    await assert.rejects(pending, /Window unavailable/);
    assert.equal(calls, before + 1);
  }
});

test('empty text is not a successful read or a completed search of all windows', async () => {
  const f = fixture();
  const {grant} = require('./mouse-home-mcp.cjs');
  f.wc.executeJavaScriptInIsolatedWorld = async () => ({text: '', truncated: false});
  const access = grant({browser:f.browser, options:{scope:'room', aiId:'chat'},
    live:true, direct:true, valid:() => true, emit:() => {}});
  const missing = await access.invoke('read_window', {window:'w1'});
  assert.equal(missing.failed, true);
  assert.match(missing.text, /не нашёл доступного текста/);
  const empty = await access.invoke('search_windows', {query:'Visible'});
  assert.equal(empty.failed, true);
  f.add('real');
  const partial = await access.invoke('search_windows', {query:'Visible'});
  assert.match(partial.text, /1 из 2. Поиск неполный/);
  assert.match(partial.text, /Visible material/);
  access.stop();
});

test('isolated chat reader keeps the latest rendered turn, crosses open slots and rejects private branches',
    {skip: !process.env.PLAYWRIGHT_EXECUTABLE}, async t => {
  const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const host = await chromium.launch({executablePath: process.env.PLAYWRIGHT_EXECUTABLE, headless: true});
  t.after(() => host.close());
  const page = await host.newPage();
  await page.route('**/*', r => r.abort());
  await page.setContent(`<!doctype html><style>
    body { margin: 0; color: transparent }
    main { display: contents; overflow: hidden }
    article { color: black }
  </style>
  <main contenteditable="false">
    <article>Начало ${'давно '.repeat(3000)}</article>
    <article class="ds-markdown">Предыдущее сообщение</article>
    <article id="app"><span>побе</span><b>да</b><span slot="unused">private</span></article>
    <article class="ds-markdown" hidden>private</article>
    <article class="ds-markdown" style="color:transparent">private</article>
    <article class="ds-markdown" contenteditable="true"><span contenteditable="false">private</span></article>
    <article class="ds-markdown" style="height:0;overflow:hidden">private</article>
    <article class="ds-markdown" aria-hidden="true">private</article>
    <article class="ds-markdown"><input value="private"><textarea>private</textarea><button>private</button></article>
    <article>Сервис может ошибаться</article>
  </main>
  <script>
    const shadow = document.getElementById('app').attachShadow({mode:'open'});
    shadow.innerHTML = '<div class="ds-markdown"><p>Ответ: <slot>private</slot>!</p>' +
      '<form>private</form><div hidden>private</div><span aria-hidden="true">private</span>' +
      '<textarea>private</textarea><div role="textbox">private</div></div>';
    window.getComputedStyle = () => { throw Error('page script called'); };
  </script>`);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const cdp = await page.context().newCDPSession(page);
  const {frameTree} = await cdp.send('Page.getFrameTree');
  const {executionContextId} = await cdp.send('Page.createIsolatedWorld', {frameId: frameTree.frame.id, worldName: 'reader-live-test'});
  const f = fixture();
  f.wc.executeJavaScriptInIsolatedWorld = async (world, [{code}], gesture) => {
    assert.equal(gesture, false);
    const result = await cdp.send('Runtime.evaluate', {expression: code, contextId: executionContextId, returnByValue: true});
    return result.result.value;
  };
  navigate(f.tab, 'https://chat.deepseek.com/a/chat/s/conversation');
  const reader = f.reader('room', [], true);
  const result = await reader.read('car');
  assert.equal(result.truncated, true);
  assert.match(result.text, /Предыдущее сообщение\n\[Последний видимый блок Markdown\]\nОтвет: победа!\n\[Конец блока\]\nСервис может ошибаться$/);
  assert.doesNotMatch(result.text, /private|Начало/);
  assert.ok(result.text.length <= 12000);
  const raw = await reader.read('car', result, {search:true});
  assert.match(raw.text, /Ответ: победа!/);
  assert.doesNotMatch(raw.text, /Конец блока|private/);
  await page.evaluate(() => {
    document.body.style.cssText='margin:0;height:0;overflow:hidden';
    document.body.innerHTML='<article style="position:fixed;inset:0" data-message-author-role="assistant">Готово!</article>' +
      '<div style="height:0;overflow:hidden">private</div>';
  });
  for (const site of ['chatgpt.com', 'claude.ai', 'gemini.google.com', 'chat.deepseek.com', 'grok.com', 'alice.yandex.ru']) {
    navigate(f.tab, 'https://' + site + '/chat/abc');
    const rendered = await reader.read('car');
    assert.match(rendered.text, /ответ по разметке чата\]\nГотово!\n\[Конец блока\]/);
    assert.doesNotMatch(rendered.text, /private/);
  }
  await page.evaluate(() => {
    document.body.style.cssText='';
    document.body.innerHTML='<article>' + 'ответ '.repeat(3000) + 'последнее слово</article>';
  });
  const long = await reader.read('car');
  assert.ok(long.truncated);
  assert.match(long.text, /последнее слово$/);
});

function pagedAccess(f,extra={}) {
  const {grant} = require('./mouse-home-mcp.cjs');
  const access = grant({browser:f.browser, options:{scope:'room',aiId:'chat',control:true},
    valid:()=>f.grant.active, emit:()=>{}, approve:async()=>true, live:true, direct:true, ...extra});
  return {access, list:()=>access.invoke('list_windows',{}), read:window=>access.invoke('read_window',{window})};
}
const tailName = text=>text.match(/\[read_window: конец (w\d+)\]/)[1];
const bodyOf = result=>result.text.slice(result.text.indexOf('\n')+1);
async function collectParts(read, name) {
  let full='', count=0;
  const seen=new Set();
  while(name){
    assert.ok(!seen.has(name)&&seen.size<50);
    seen.add(name);
    const result=await read(name);
    assert.equal(result.failed,false);
    const header=result.text.split('\n')[0], body=bodyOf(result);
    assert.ok(result.text.length<9800&&body.length>0&&body.length<=8000);
    assert.doesNotMatch(body,/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/);
    assert.ok(header.includes('часть '+(++count)+'/'));
    name=header.match(/далее (w\d+)/)?.[1];
    full+=body;
  }
  return full;
}
test('87 one row per window, direct tail, lossless Unicode parts, search and no control via aliases',async()=>{
  const f=fixture();
  const text='A'.repeat(7999)+'🚙'+('Данные на странице. '.repeat(900))+'В конце окна';
  let calls=0;
  f.wc.executeJavaScriptInIsolatedWorld=async()=>{calls++;return {text,truncated:false};};
  f.add('second');
  const {access,read,list}=pagedAccess(f);
  const rows=await list();
  assert.equal(calls,0);
  assert.equal(rows.text.split('\n').length,2);
  assert.match(rows.text,/^w1 · .*\nw2 · /);
  const tail=tailName(rows.text);
  assert.ok(rows.readHandles.includes(tail));
  const last=await read(tail);
  assert.match(last.text,/В конце окна$/);
  const first=last.text.match(/начало (w\d+)/)[1];
  assert.equal(await collectParts(read,first),text);
  assert.equal(await collectParts(read,'w1'),text);
  const fresh=await list();
  assert.ok(fresh.text.includes('[части: '+first+' '));
  for(const alias of [tail,first]){
    const before=calls;
    assert.equal((await access.invoke('window_controls',{window:alias})).failed,true);
    assert.equal((await access.invoke('act_on_window',{window:alias,action:'reload'})).failed,true);
    assert.equal(calls,before);
  }
  assert.match((await access.invoke('search_windows',{query:'В конце окна'})).text,/В конце окна/);
  access.stop();
  assert.equal((await read(tail)).failed,true);
});

test('87 stale text, scope loss and same-address reload invalidate continuation handles',async()=>{
  const f=fixture();
  let text='A'.repeat(25000)+' Вчера';
  f.wc.executeJavaScriptInIsolatedWorld=async()=>({text,truncated:false});
  const {access,read,list}=pagedAccess(f);
  const tail=tailName((await list()).text);
  const next=async()=> (await read('w1')).text.match(/далее (w\d+)/)[1];
  const stale=await next();
  text='B'.repeat(25000)+' Сегодня';
  const denied=await read(stale);
  assert.equal(denied.failed,true);
  assert.match(denied.text,/изменился/);
  assert.doesNotMatch(denied.text,/Сегодня/);
  assert.match((await read(tail)).text,/Сегодня$/);
  assert.equal((await read(stale)).failed,true);
  const renewed=await next();
  f.tab.navigationEpoch++;
  assert.equal((await read(renewed)).failed,true);
  assert.equal((await read(tail)).failed,true);
  const replacement=tailName((await list()).text);
  assert.notEqual(replacement,tail);
  delete f.bank.current().layout.slots.car;
  assert.equal((await read(replacement)).failed,true);
  access.stop();
});

test('87 masking precedes slicing and each part rechecks live consent after extraction',async()=>{
  const f=fixture();
  let text='row '.repeat(1997)+' password: never-show-this-value '+('visible '.repeat(1500));
  f.wc.executeJavaScriptInIsolatedWorld=async()=>({text,truncated:false});
  const {access,read}=pagedAccess(f);
  const full=await collectParts(read,'w1');
  assert.equal(full,text.replace('password: never-show-this-value','[…]').trim());
  const next=(await read('w1')).text.match(/далее (w\d+)/)[1];
  f.wc.executeJavaScriptInIsolatedWorld=async()=>{f.grant.active=false;return {text,truncated:false};};
  const cancelled=await read(next);
  assert.equal(cancelled.failed,true);
  assert.doesNotMatch(cancelled.text,/visible|never-show/);
  access.stop();
});

test('87 real windows and read-only aliases stay disjoint across allocation blocks',async()=>{
  const f=fixture();
  const {access,list,read}=pagedAccess(f);
  const seen=new Set();
  for(let i=0;i<110;i++){
    f.tab.navigationEpoch++;
    const rows=await list(), names=[rows.text.split(' ')[0],tailName(rows.text)];
    for(const name of names){
      assert.ok(!seen.has(name));
      seen.add(name);
      assert.equal((await read(name)).failed,false);
    }
  }
  access.stop();
});

test('87 Chromium: complete article and latest chat across two origins with hidden branches excluded',
    {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
  const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
  const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
  t.after(()=>host.close());
  const f=fixture();
  const lines=Array.from({length:620},(_,i)=>'Строка '+i+' • новый автомобиль 🚘, проверка чтения длинного текста');
  const article=lines.map(s=>'<p>'+s+'</p>').join('');
  const blocked='<div hidden>private</div><form>private</form><textarea>private</textarea>'+
    '<div contenteditable>private</div><iframe srcdoc="private"></iframe>';
  const cases=[
    [f.tab,'https://article.test/story',article+blocked+'<p>Финиш статьи</p>'],
    [f.add('chat2'),'https://chat.deepseek.com/a/chat/s/long',article+blocked+
      '<article data-message-author-role="assistant">Последний ответ в чате</article>']
  ];
  const pages=[];
  for(const [tab,url,html] of cases){
    const page=await host.newPage();
    await page.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><body>'+html}));
    await page.goto(url);
    navigate(tab,url);
    const cdp=await page.context().newCDPSession(page);
    const {frameTree}=await cdp.send('Page.getFrameTree');
    const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'read-parts'});
    tab.view.webContents.executeJavaScriptInIsolatedWorld=async(world,[{code}],gesture)=>{
      assert.equal(gesture,false);
      const result=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true});
      return result.result.value;
    };
    pages.push(page);
  }
  const {access,list,read}=pagedAccess(f);
  const rows=(await list()).text.split('\n');
  assert.equal(rows.length,2);
  const tail=tailName(rows[0]), chatTail=tailName(rows[1]);
  assert.match((await read(tail)).text,/Финиш статьи$/);
  const expected=lines.join('\n');
  assert.equal(await collectParts(read,'w1'),expected+'\nФиниш статьи');
  const newest=await read(chatTail);
  assert.match(newest.text,/Последний ответ в чате\n\[Конец блока\]$/);
  assert.equal(bodyOf(await read('w2')),bodyOf(newest));
  const start=newest.text.match(/начало (w\d+)/)[1];
  assert.equal(await collectParts(read,start),expected+'\n[Последний видимый ответ по разметке чата]\nПоследний ответ в чате\n[Конец блока]');
  for(const page of pages)assert.equal(await page.evaluate(()=>window.scrollY),0);
  await pages[0].evaluate(()=>{document.body.textContent='row '.repeat(63000)+'Предел текста';});
  const clipped=await read('w1');
  assert.match(clipped.text,/конец не прочитан/);
  const end=await read(tail);
  assert.match(end.text,/начало не прочитано/);
  assert.match(end.text,/Предел текста$/);
  access.stop();
});

test('87 Google AI Mode defaults to the complete latest reply with lossless previous parts',async()=>{
 const f=fixture(),url='https://www.google.com/search?q=demo&udm=50';
 f.tab.siteColorDocument=url;f.wc.getURL=()=>url;
 const last='Последняя реплика '+('世界'.repeat(3800))+' конец.';
 const text='Строка из предыдущего ответа. '.repeat(300)+'\n'+last;
 f.wc.executeJavaScriptInIsolatedWorld=async()=>({text,truncated:false});
 const {read}=pagedAccess(f);
 const result=await read('w1');
 assert.ok(bodyOf(result).endsWith(last));
 const start=result.text.match(/начало (w\d+)/)[1];
 assert.equal(await collectParts(read,start),text);
});

async function collectStream(read,name){
 const seen=new Set();let text='';
 while(name){
  assert.ok(!seen.has(name)&&seen.size<1200,'Continuation must advance without a duplicate handle');seen.add(name);
  const part=await read(name);assert.equal(part.failed,false,part.text);
  const body=bodyOf(part);assert.ok(body.length>0&&body.length<=8000);
  assert.doesNotMatch(body,/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/);
  text+=body;name=part.text.split('\n')[0].match(/далее (w\d+)/)?.[1];
 }
 return text;
}

test('94 opaque segment handles traverse a long transcript chronologically without overlap and reject a changed snapshot',async()=>{
 const f=fixture(),url='https://chat.deepseek.com/a/chat/s/long-window';
 f.tab.siteColorDocument=url;f.wc.getURL=()=>url;
 const text='Начало диалога\n'+('Длинный ответ с Unicode 🚘. '.repeat(26000))+'\nПоследняя реплика';
 let changed=false;
 f.wc.executeJavaScriptInIsolatedWorld=async(_world,[{code}])=>{
  const raw=code.match(/\{"key":"[a-f0-9]{32}","rawLimit":\d+,"skip":\d+,"fresh":(?:true|false)\}/)?.[0];
  if(!raw)return {text:text.slice(-239928),truncated:true,message:null};
  const request=JSON.parse(raw);if(changed&&!request.fresh)return {changed:true};
  const available=Math.min(request.rawLimit,text.length),prefix=text.slice(-available),end=prefix.length-request.skip;
  const begin=Math.max(0,end-240000),piece=prefix.slice(begin,end),nextSkip=request.skip+piece.length;
  const more=available<text.length||nextSkip<prefix.length;
  return {text:piece,truncated:more,message:null,window:{key:request.key,rawLimit:request.rawLimit,skip:request.skip,
   more,nextSkip,nextRawLimit:available<text.length?request.rawLimit+240000:request.rawLimit,reverse:true,limited:false}};
 };
 const {access,read}=pagedAccess(f);
 let name='w1',part=await read(name);assert.match(part.text,/Последняя реплика$/);
 for(;;){
  const previous=part.text.split('\n')[0].match(/раньше (w\d+)/)?.[1];
  if(!previous)break;name=previous;part=await read(name);assert.equal(part.failed,false,part.text);
 }
 const beginning=part.text.split('\n')[0].match(/начало (w\d+)/)?.[1]||name;
 assert.equal(await collectStream(read,beginning),text);
 const alias=(await read('w1')).text.match(/раньше (w\d+)/)[1];
 assert.equal((await access.invoke('window_controls',{window:alias})).failed,true);
 changed=true;const stale=await read(alias);assert.equal(stale.failed,true);assert.match(stale.text,/Текст изменился/);
 assert.doesNotMatch(stale.text,/Последняя реплика|Начало диалога/);access.stop();
});

test('94 a traversal bound is reported as unread text without pretending the connection ended',async()=>{
 const f=fixture();
 f.wc.executeJavaScriptInIsolatedWorld=async(_world,[{code}])=>{
  const raw=code.match(/\{"key":"[a-f0-9]{32}","rawLimit":\d+,"skip":\d+,"fresh":(?:true|false)\}/)?.[0];
  if(!raw)return {text:'Partial rendered data',truncated:true};
  const request=JSON.parse(raw);
  return {text:'',truncated:true,message:null,window:{key:request.key,rawLimit:request.rawLimit,skip:0,more:true,
   nextSkip:0,nextRawLimit:request.rawLimit+240000,reverse:false,limited:false}};
 };
 const {access,read}=pagedAccess(f),reply=await read('w1');
 assert.equal(reply.failed,true);assert.match(reply.text,/предел обхода/);assert.match(reply.text,/Подключение сохранено/);
 assert.equal(access.usable(),true);
 f.wc.executeJavaScriptInIsolatedWorld=async()=>({text:'Now rendered',truncated:false});
 assert.equal((await read('w1')).failed,false);access.stop();
});

test('94 Chromium reads beyond 240k in bounded windows, preserves the last reply and restarts on DOM mutation',
 {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});t.after(()=>host.close());
 const page=await host.newPage();
 const prefix='Первое сообщение\n'+('Текст длинного диалога с Unicode 🚘 и пробелами. '.repeat(14000));
 const reply='Последний полный ответ 94';
 await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html; charset=utf-8',
  body:'<!doctype html><style>#history{white-space:nowrap;font:10px monospace}</style><body><div id="history"></div><article data-message-author-role="assistant"></article></body>'}):r.abort());
 const url='https://chat.deepseek.com/a/chat/s/large-reader';await page.goto(url,{waitUntil:'domcontentloaded'});
 await page.evaluate(({prefix,reply})=>{document.querySelector('#history').textContent=prefix;
  document.querySelector('article').textContent=reply;},{prefix,reply});
 const f=fixture();navigate(f.tab,url);
 const cdp=await page.context().newCDPSession(page),{frameTree}=await cdp.send('Page.getFrameTree');
 const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'large-reader94'});
 let largest=0;
 f.wc.executeJavaScriptInIsolatedWorld=async(_world,[{code}],gesture)=>{
  assert.equal(gesture,false);
  const result=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true});
  assert.equal(result.exceptionDetails,undefined,JSON.stringify(result.exceptionDetails));
  largest=Math.max(largest,result.result.value?.text?.length||0);return result.result.value;
 };
 const {access,read}=pagedAccess(f);t.after(()=>access.stop());
 let name='w1',part=await read(name);assert.equal(part.failed,false,part.text);assert.match(part.text,new RegExp(reply));
 let segments=1;
 while(part.text.split('\n')[0].match(/раньше (w\d+)/)){
  name=part.text.split('\n')[0].match(/раньше (w\d+)/)[1];part=await read(name);
  assert.equal(part.failed,false,part.text);assert.ok(++segments<10);
 }
 assert.ok(segments>=3);const first=part.text.split('\n')[0].match(/начало (w\d+)/)?.[1]||name;
 const full=await collectStream(read,first);
 const expected=prefix.replace(/\s+/g,' ').trim()+'\n[Последний видимый ответ по разметке чата]\n'+reply+'\n[Конец блока]';
 assert.equal(full,expected);assert.ok(largest<=240000);
 const current=await read('w1'),next=current.text.match(/раньше (w\d+)/)[1];
 await page.evaluate(()=>document.querySelector('#history').firstChild.appendData(' Изменено после чтения.'));
 const stale=await read(next);assert.equal(stale.failed,true);assert.match(stale.text,/Текст изменился/);
 const fresh=await read('w1');assert.equal(fresh.failed,false);assert.match(fresh.text,/Изменено после чтения/);
});
