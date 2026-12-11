'use strict';

// Packaged Apple Silicon preview only. The only sites used below are fixtures
// served in memory by this fresh CI session. No provider, account or live bridge.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {randomBytes} = require('node:crypto');
const {pathToFileURL} = require('node:url');
const {nativeHitTarget} = require('./mouse-smoke-hit-target.cjs');
const {installInputProbe} = require('./mouse-633-smoke-helpers.cjs');
const {availableWindows} = require('./mouse-home-reader.cjs');
const inputLog = [];
let welcomed = false;
let channel;

function transport(session, signal, access) {
  return new Promise((resolve, reject) => {
    if (!welcomed || channel || signal.aborted) return reject(Error('Invalid fixture channel'));
    channel = {session, signal, access};
    signal.addEventListener('abort', resolve, {once:true});
  });
}

function checkFixture(app, win, file) {
  assert.equal(process.env.CI, 'true');
  assert.equal(process.env.GITHUB_ACTIONS, 'true');
  assert.ok(process.argv.includes('--mouse-home-preview-smoke'));
  assert.equal(process.platform, 'darwin');
  assert.equal(process.arch, 'arm64');
  assert.equal(app.isPackaged, true);
  assert.equal(app.getVersion(), '6.0.67');
  const profile = process.env.MOUSE_TEST_PROFILE;
  assert.ok(path.isAbsolute(profile));
  assert.equal(path.dirname(profile), path.resolve(process.env.RUNNER_TEMP));
  assert.match(path.basename(profile), /^mouse-home-profile\.[a-zA-Z0-9]+$/);
  assert.equal(path.resolve(app.getPath('userData')), path.resolve(profile));
  assert.equal(win.webContents.getURL(), pathToFileURL(path.join(__dirname, 'mouse', file)).href);
}

async function until(check, description) {
  const end = Date.now() + 12000;
  do {
    const result = await check();
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 50));
  } while (Date.now() < end);
  throw Error('Preview timed out at ' + description);
}

function controls(app, win) {
  const wc = win.webContents;
  const js = source => wc.executeJavaScript(source);
  const frame = () => js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  async function click(selector) {
    app.focus({steal:true});
    win.show();
    win.focus();
    wc.focus();
    await until(() => win.isFocused() && wc.isFocused(), 'owned window focus');
    const key = JSON.stringify(selector);
    await until(() => js('!!document.querySelector(' + key + ')'), 'control ' + selector);
    await js('document.querySelector(' + key + ').scrollIntoView({block:"nearest",inline:"nearest"})');
    await frame();
    const point = await until(async () => {
      const hit = await js('(' + nativeHitTarget.toString() + ')(document.querySelector(' + key + '))');
      return hit.ready && {x:hit.x, y:hit.y};
    }, 'hit test ' + selector);
    await js('(' + installInputProbe.toString() + ')();__mouse633Input.begin(' + key + ')');
    wc.sendInputEvent({type:'mouseMove', ...point});
    for (const type of ['mouseDown','mouseUp']) {
      wc.sendInputEvent({type, ...point, button:'left', clickCount:1});
    }
    await until(() => js('__mouse633Input.read().some(e=>e.type==="click"&&e.trusted&&e.matches)'), 'trusted click ' + selector);
    inputLog.push(selector);
  }
  return {js, frame, click};
}

async function welcome({app, gate, onboarding, profileContext}) {
  checkFixture(app, gate, 'welcome.html');
  assert.equal(profileContext.active, null);
  assert.equal(onboarding.state().blocked, false);
  const {js, click} = controls(app, gate);
  await until(() => js('globalThis.MouseWelcome?.isOpen()===true'), 'welcome');
  await click('[data-language="ru"]');
  await click('[data-ob="language-next"]');
  await until(() => onboarding.state().languageChosen && !onboarding.state().busy, 'language saved');
  await click('[data-ob="dismiss"]');
  await until(() => onboarding.state().completed, 'welcome dismissed');
  welcomed = true;
  console.log('MOUSE_HOME_PREVIEW_WELCOME');
}

module.exports = async function preview({app, win, browser, privateMode}) {
  checkFixture(app, win, 'index.html');
  assert.equal(welcomed, true);
  assert.ok(!privateMode.current && !privateMode.busy);
  const {js, frame, click} = controls(app, win);
  const output = process.env.MOUSE_HOME_PREVIEW_PROOF;
  assert.equal(output, path.join(process.env.GITHUB_WORKSPACE, 'desktop', 'preview-proof'));
  await until(() => js('document.querySelector("#mouse-avatar-picker")?.open'), 'new profile avatar prompt');
  await click('#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="cancel"]');
  await until(() => js('!document.querySelector("#mouse-avatar-picker").open'), 'skip avatar');
  if (!await js('MouseTest.model.aiOpen')) await click('#ai-toggle');
  await until(() => js('document.querySelector("#home-access-options")?.getClientRects().length>0'), 'visible Home controls');
  assert.ok(await js('document.querySelector("#home-access-switch").disabled && !document.querySelector("#home-access-switch").checked'));
  assert.ok(await js('document.querySelector("#home-access-scopes input:checked").value==="room"'));
  console.log('MOUSE_HOME_PREVIEW_DEFAULT_DENY');

  // Capture just the trusted panel on the empty service chooser before the
  // fixture pages exist. Never capture a chat, a pairing secret or page text.
  for (const theme of ['light','dark']) {
    await js('Promise.resolve(MouseTest.setTheme(' + JSON.stringify(theme) + ')).then(()=>true)');
    await frame();
    assert.equal(await js('document.documentElement.dataset.theme'), theme);
    const bounds = await js('(()=>{const el=document.querySelector("#ai-panel"),r=el.getBoundingClientRect();return {x:Math.ceil(r.x),y:Math.ceil(r.y),width:Math.floor(r.width),height:Math.floor(r.height)}})()');
    assert.ok(bounds.width > 180 && bounds.height > 220);
    const image = await win.webContents.capturePage(bounds);
    assert.ok(!image.isEmpty());
    await fs.writeFile(path.join(output, 'home-' + theme + '.png'), image.toPNG());
  }

  const article = 'https://example.org/mouse-preview';
  const chat = 'https://chatgpt.com/c/12345678-1234-4000-a000-123456789abc';
  const pages = new Map([
    [article, '<title>Example</title><main>Visible document 731</main><form><p>Private 904</p><input value="Private 905"></form><p hidden>Private 906</p>'],
    [chat, '<title>Offline test conversation</title><main>Fixture only</main>'],
  ]);
  await browser.session.protocol.handle('https', request => new Response(pages.get(request.url) || '', {
    status:pages.has(request.url) ? 200 : 404, headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'},
  }));
  const page = await js('MouseTest.openPage(' + JSON.stringify(article) + ', "p1")');
  await until(() => availableWindows(browser).some(item => item.id === page.id), 'eligible rendered page');
  await js('MouseTest.openAI(' + JSON.stringify(chat) + ')');
  const side = await until(async () => {
    const tab = browser.tabs.get(await js('MouseTest.model.aiId'));
    return tab?.lane === 'side' && tab.visible && tab.view.webContents.getURL() === chat &&
      !tab.view.webContents.isLoadingMainFrame() && tab;
  }, 'offline conversation in the 13th pane');
  await js('MouseFlush().then(()=>true)');
  assert.equal(await side.view.webContents.executeJavaScript('typeof globalThis.MouseNative'), 'undefined');
  await until(() => js('document.querySelector("#home-access-switch")?.disabled===false'), 'chat recognized');
  assert.equal(await js('document.querySelector("#home-access-switch").checked'), false);
  if (await js('document.querySelector("#home-access-options").hidden')) await click('#home-access-toggle');
  await until(() => js('document.querySelector("#home-access-selected input").matches(":enabled")'), 'scope controls enabled');
  await click('#home-access-selected');
  const box = '#home-access-windows input[value="' + page.id + '"]';
  await until(() => js('document.querySelector(' + JSON.stringify(box) + ')?.matches(":enabled")'), 'window picker');
  assert.ok(await js('!document.querySelector(\'#home-access-windows input[value="' + side.id + '"]\')'));
  await click('#home-access-windows label:has(input[value="' + page.id + '"])');
  await until(() => js('document.querySelector(' + JSON.stringify(box) + ')?.checked'), 'selected document');
  assert.equal(await js('document.querySelector("#home-access-switch").checked'), false);
  console.log('MOUSE_HOME_PREVIEW_PICKER');

  // The only replacement is the outbound connection. All IPC, the switch,
  // pairing, the status indicator and the document reader are from this DMG.
  const a = randomBytes(32).toString('base64'), b = randomBytes(32).toString('base64');
  const phase = value => until(() => js('document.querySelector("#home-access").dataset.phase===' + JSON.stringify(value)), 'phase ' + value);
  await js(`(()=>{
    const panel = document.querySelector('#home-access');
    const phases = window.__homePreviewPhases = [];
    new MutationObserver(changes=>{
      for (const change of changes) if(change.oldValue)phases.push(change.oldValue);
      phases.push(panel.dataset.phase);
    }).observe(panel,{attributes:true,attributeFilter:['data-phase'],attributeOldValue:true});
  })()`);
  assert.equal(channel, undefined);
  await click('#home-access-switch');
  await phase('waiting');
  await until(() => channel, 'offline connector channel');
  assert.equal(channel.session, browser.session);
  const {access, signal} = channel;
  const call = (name, args = {}, binding = a) => access.run({name, args, binding});
  assert.equal((await call('list_windows')).failed, true);
  const pair = await call('connect_mouse');
  assert.equal(pair.failed, false);
  const code = pair.text.match(/[0-9]{6}/)?.[0];
  assert.equal(typeof code, 'string');
  assert.equal((await call('list_windows')).failed, true);
  await phase('confirm');
  await click('#home-access-code');
  await win.webContents.insertText(code);
  await click('#home-access-confirm');
  await phase('connected');
  assert.equal((await call('list_windows', {}, b)).failed, true);
  const list = await call('list_windows');
  assert.equal(list.eligible(), true);
  assert.match(list.text, /example\.org/);
  assert.doesNotMatch(list.text, /chatgpt\.com/);
  assert.equal((await call('read_window', {window:side.id})).failed, true);
  const document = await call('read_window', {window:'w1'});
  assert.equal(document.eligible(), true);
  assert.match(document.text, /Visible document 731/);
  assert.doesNotMatch(document.text, /Private 90[456]/);
  const result = await call('search_windows', {query:'731'});
  assert.equal(result.eligible(), true);
  assert.match(result.text, /Visible document 731/);
  await until(() => js('window.__homePreviewPhases.includes("reading")'), 'reading indicator');
  await phase('connected');
  await click('#home-access-switch');
  await phase('off');
  assert.equal(signal.aborted, true);
  const phases = await js('Array.from(new Set(window.__homePreviewPhases))');
  assert.equal(result.eligible(), false);
  assert.equal((await call('read_window', {window:'w1'})).failed, true);
  await fs.writeFile(path.join(output, 'verified.json'), JSON.stringify({
    version:app.getVersion(), source:process.env.GITHUB_SHA, run:process.env.GITHUB_RUN_ID,
    arch:process.arch, packaged:app.isPackaged, trustedElectronClicks:inputLog,
    isolatedFixtures:true, liveProviderTested:false, defaultOff:true, selectedWindow:true,
    localToolPhases:phases, otherConversationDenied:true,
    omittedFormAndHiddenText:true, readAfterStopDenied:true,
  }, null, 2) + '\n');
  console.log('MOUSE_HOME_PREVIEW_PASS');
  app.quit();
};
module.exports.welcome = welcome;
module.exports.transport = transport;
