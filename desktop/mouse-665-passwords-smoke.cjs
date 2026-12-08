'use strict';

// Installed-app acceptance. The account key is supplied transiently by the
// owned real-HTTP identity fixture; neither key nor site secret enters proof.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {postNativeClick, replaceAccountControlText, nativeClickPresentation} = require('./mouse-645-account-smoke.cjs');
const {installInputProbe} = require('./mouse-633-smoke-helpers.cjs');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const USER = 'mouse65-owned-sign-in', SECRET = 'Owned-website-fixture-65!';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

module.exports = async function password65(ctx) {
  const {app, win, browser, passwordVault, passwordManager, config} = ctx, mode = ctx.mode || config.mode;
  assert.equal(process.env.CI, 'true'); assert.equal(app.isPackaged, true); assert.equal(app.getVersion(), '6.0.65');
  assert.ok(['darwin', 'win32'].includes(process.platform)); assert.ok(['write', 'read'].includes(mode));
  assert.equal(typeof ctx.actualAccountKey, 'string'); assert.ok(ctx.actualAccountKey.length >= 15);
  assert.ok(passwordVault.state().accountId > 0); assert.equal(passwordVault.state().unlocked, false);
  const native = ctx.nativeInput || (process.platform === 'darwin' ? require('./mouse-native-menu.node') : require('./mouse-windows-input.cjs').createWindowsInput());
  const proof = {schema: 1, version: app.getVersion(), platform: process.platform, mode, pid: process.pid,
    fixtureOnly: true, actualInstalled: true, physicalUserDeviceVerified: false, source: config.source, execution: config.execution,
    package: config.package, installed: config.installed, accountId: passwordVault.state().accountId, userData: app.getPath('userData'),
    stateBefore: {unlocked: passwordVault.state().unlocked, saveWithoutUnlock: passwordVault.state().saveWithoutUnlock, accountId: passwordVault.state().accountId},
    startedAt: Date.now(), nativeInputs: [], fieldInputs: [], screenshots: [], checks: {}, passed: false};
  const output = path.join(config.output, 'password65-' + mode + '.json'), file = path.join(app.getPath('userData'), 'mouse-credentials.enc');
  const js = code => win.webContents.executeJavaScript(code);
  const until = async (check, label, ms = 15000) => { const deadline = Date.now() + ms; do { const value = await check(); if (value) return value; await sleep(30); } while (Date.now() < deadline); throw Error('Mouse65 password fixture timeout: ' + label); };
  const save = () => fs.writeFile(output, JSON.stringify(proof) + '\n');
  let server, created, original;
  const click = async (selector, record, options = {}) => {
    const wc = record?.page.view.webContents || win.webContents, read = source => wc.executeJavaScript(source);
    app.focus({steal: true}); win.show(); win.focus(); wc.focus();
    await until(() => win.isFocused() && wc.isFocused(), 'owned native field focus');
    await read('document.querySelector(' + JSON.stringify(selector) + ')?.scrollIntoView({block:"nearest",inline:"nearest"});true');
    const target = record ? {webContents: wc, getContentBounds() {
      const content = win.getContentBounds(), view = record.page.view.getBounds(), parent = record.page.clipView?.getBounds() || {x: 0, y: 0};
      return {x: content.x + parent.x + view.x, y: content.y + parent.y + view.y, width: view.width, height: view.height};
    }} : win;
    return postNativeClick({selector, win: target, nativeInput: native, js: read, until: options.until || until,
      beforePost: options.beforePost, ledger: proof.nativeInputs,
      ...(!record && process.platform === 'darwin' ? {settlePresentation: () => nativeClickPresentation({selector, win, browser, js})} : {})});
  };
  const type = (selector, value, record) => {
    const wc = record?.page.view.webContents || win.webContents;
    return replaceAccountControlText({selector, value, win: {webContents: wc}, js: source => wc.executeJavaScript(source), until,
      click: options => click(selector, record, options), proof,
      ...(record && process.platform === 'darwin' ? {nativeSelectAll: () => native.testKey('SELECT_ALL')} : {})});
  };
  const capture = async name => {
    const target = path.join(config.output, name), before = win.getBounds();
    if (process.platform === 'darwin') {
      const id = /^window:(\d+):/.exec(win.getMediaSourceId()); assert.ok(id);
      const nativeState = require('./mouse-645-account-smoke.cjs').accountClickNativeState(win, native);
      assert.equal(nativeState.native.captureAlreadyAllowed, true); assert.equal(nativeState.native.pid, process.pid);
      await require('node:util').promisify(require('node:child_process').execFile)('/usr/sbin/screencapture', ['-x', '-o', '-l', id[1], '-t', 'png', target], {timeout: 5000, maxBuffer: 32768});
      const bytes = await fs.readFile(target); assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
      proof.screenshots.push({name, source: 'macOS screencapture of owned NSWindow', pid: process.pid, windowNumber: Number(id[1]),
        size: bytes.length, sha256: digest(bytes), width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), visibleSecrets: false});
    } else {
      // Windows receipt explicitly identifies a compositor capture, not a
      // native desktop screenshot. The Windows owner gate adds its OS capture.
      const bytes = (await win.webContents.capturePage()).toPNG(); await fs.writeFile(target, bytes);
      proof.screenshots.push({name, source: 'Electron shell compositor', pid: process.pid, size: bytes.length, sha256: digest(bytes),
        width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), visibleSecrets: false});
    }
    assert.deepEqual(win.getBounds(), before);
  };
  try {
    await fs.mkdir(config.output, {recursive: true}); await js('(' + installInputProbe.toString() + ')()');
    await js('MouseTest.settingsUI.close();MouseTest.browsing.close();MouseTest.desktopUI.close({immediate:true});true');
    if (mode === 'write') {
      original = await js('({tree:MouseTest.model.tree,slots:MouseTest.model.slots,active:MouseTest.model.active,classicTabId:MouseTest.model.classicTabId,focusPane:MouseTest.model.focusPane,focusAI:MouseTest.model.focusAI,aiOpen:MouseTest.model.aiOpen,libraryOpen:MouseTest.model.libraryOpen})');
      const primary = await fs.readFile(file);
      server = http.createServer((_request, response) => { response.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}); response.end('<!doctype html><html><meta charset="utf-8"><title>Owned Mouse65 password form</title><style>body{font:16px system-ui;background:#f3f0e8;color:#17242d;margin:32px}form{display:grid;gap:16px;width:280px}input,button{font:inherit;min-height:36px}</style><h1>Owned sign-in fixture</h1><form><input id="owned65-user" name="username" autocomplete="username"><input id="owned65-password" name="password" type="password" autocomplete="current-password"><button id="owned65-submit" type="submit">Sign in</button></form><script>globalThis.owned65Submits=[];document.querySelector("form").addEventListener("submit",e=>{e.preventDefault();owned65Submits.push({trusted:e.isTrusted});});</script></html>'); });
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const url = 'http://127.0.0.1:' + server.address().port + '/owned65-login';
      const opened = await browser.command('open', {url, lane: 'main'}); created = {id: opened.id, page: browser.get(opened.id)};
      await until(() => created.page.view.webContents.getURL() === url && !created.page.loading, 'owned sign-in page loaded');
      await until(() => js('MouseTest.model.state.tabs.some(t=>t.id===' + JSON.stringify(created.id) + ')'), 'new native tab reaches shell');
      await js('MouseTest.showClassic(' + JSON.stringify(created.id) + ')'); await until(() => created.page.visible && created.page.bounds.width > 300, 'owned form is visible');
      await created.page.view.webContents.executeJavaScript('(' + installInputProbe.toString() + ')()');
      await type('#owned65-user', USER, created); await type('#owned65-password', SECRET, created); await click('#owned65-submit', created);
      await until(() => js('document.querySelector("#password-save-prompt").open'), 'actual save offer');
      const offered = await js('(()=>{const d=document.querySelector("#password-save-prompt");return{inputs:d.querySelectorAll("input").length,save:d.querySelector("#password-save-now").textContent,no:d.querySelector("#password-save-later").textContent,managerOpen:document.querySelector("#mouse-password-dialog").open}})()');
      assert.equal(offered.inputs, 0); assert.equal(offered.managerOpen, false); assert.equal(passwordVault.state().unlocked, false);
      proof.offer = offered; await capture('password65-save-confirmation.png'); await click('#password-save-now');
      await until(() => js('!document.querySelector("#password-save-prompt").open'), 'save acknowledgement'); await passwordManager.flush();
      const pending = await fs.readFile(file + '.pending'); assert.deepEqual(await fs.readFile(file), primary);
      for (const secret of [SECRET, ctx.actualAccountKey, USER]) assert.equal(pending.includes(Buffer.from(secret)), false);
      assert.equal(passwordVault.state().unlocked, false); assert.equal(passwordManager.pending.size, 0);
      proof.cipher = {primaryBytes: primary.length, primarySha256: digest(primary), pendingBytes: pending.length, pendingSha256: digest(pending), plaintextPresent: false};
      proof.checks = {actualWebsiteSubmit: await created.page.view.webContents.executeJavaScript('owned65Submits.some(e=>e.trusted)'),
        offeredWithoutKeyField: true, explicitYes: true, managerStayedClosed: true, savedWhileLocked: true, primaryVaultPreserved: true,
        pendingEncryptedAtRest: true, accountKeyNotStored: true, sameProcess: process.pid === proof.pid};
      assert.ok(Object.values(proof.checks).every(value => value === true));
    } else {
      const prior = JSON.parse(await fs.readFile(path.join(config.output, 'password65-write.json'), 'utf8'));
      assert.equal(prior.passed, true); assert.notEqual(prior.pid, process.pid);
      const pending = await fs.readFile(file + '.pending'), primary = await fs.readFile(file); assert.equal(digest(pending), prior.cipher.pendingSha256);
      assert.equal(digest(primary), prior.cipher.primarySha256); assert.equal(passwordVault.state().unlocked, false);
      proof.cipherBeforeView = {primaryBytes: primary.length, primarySha256: digest(primary), pendingBytes: pending.length, pendingSha256: digest(pending)};
      await click('#settings-button'); await until(() => js('document.querySelector("#settings-dialog").open'), 'settings opens');
      await click('.settings-nav-item[data-settings-page="imports"]'); await click('#settings-password-manager');
      await until(() => js('document.querySelector("#mouse-password-dialog").open&&!document.querySelector("#password-unlock").hidden'), 'view asks for the key');
      assert.equal(await js('document.querySelectorAll(".password-revealed").length'), 0); await capture('password65-view-key.png');
      await type('#password-unlock-form [name="password"]', ctx.actualAccountKey);
      proof.keyField = await js('(()=>{const e=document.querySelector("#password-unlock-form [name=password]");return{type:e.type,length:e.value.length,focused:document.activeElement===e}})()');
      assert.equal(proof.keyField.type, 'password'); assert.equal(proof.keyField.length, ctx.actualAccountKey.length);
      await click('#password-unlock-form button[type="submit"]');
      await until(() => js('!document.querySelector("#password-list-section").hidden&&document.querySelectorAll("#password-entries .password-entry").length>0'), 'explicit key opens saved entries');
      await type('#password-search', USER); await until(() => js('document.querySelectorAll("#password-entries .password-entry").length===1&&document.querySelector("#password-entries").getAttribute("aria-busy")==="false"'), 'owned saved entry');
      const fieldCount = proof.fieldInputs.length;
      await click('#password-entries .password-actions button:nth-child(2)');
      await until(() => js('document.querySelector(".password-revealed")?.value===' + JSON.stringify(SECRET)), 'saved secret matches after restart');
      assert.equal(await js('document.querySelector("#password-auth").hidden'), true); assert.equal(proof.fieldInputs.length, fieldCount);
      await click('#mouse-password-dialog .password-close'); await until(() => !passwordVault.state().unlocked, 'closing view locks display only');
      assert.equal(await js('document.querySelectorAll(".password-revealed").length'), 0);
      await passwordVault.upsert({origin: 'https://owned65-after-view.example', username: USER, password: SECRET, title: 'Owned after-view fixture'});
      assert.equal(passwordVault.state().unlocked, false); assert.equal(passwordVault.state().saveWithoutUnlock, true);
      await js('MouseTest.settingsUI.close();true'); await capture('password65-after-view-closed.png');
      proof.checks = {restartKeptEncryptedSave: true, primaryVaultPreservedUntilKey: true, viewRequiredKey: true,
        correctKeyOpenedSavedEntry: true, exactSecretAfterRestart: true, noRepeatedKeyForRow: true,
        closeHidSecrets: true, closeLockedViewing: true, saveStillAvailableAfterClose: true};
      proof.previousPid = prior.pid;
    }
    proof.stateAfter = {unlocked: passwordVault.state().unlocked, saveWithoutUnlock: passwordVault.state().saveWithoutUnlock, accountId: passwordVault.state().accountId};
    proof.passed = true; proof.completedAt = Date.now(); await save(); return proof;
  } catch (error) { proof.failure = {name: error.name, message: String(error.message).slice(0, 1000)}; proof.completedAt = Date.now(); await save(); throw error; }
  finally {
    if (created && !created.page.view.webContents.isDestroyed()) await browser.command('close', {id: created.id});
    if (original) await js('Object.assign(MouseTest.model,' + JSON.stringify(original) + ');MouseTest.renderTree();MouseTest.applySide();MouseTest.requestLayout();MouseTest.save()');
    if (server) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    await passwordManager.flush();
  }
};
