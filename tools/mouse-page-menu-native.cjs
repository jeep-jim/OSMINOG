'use strict';
// Ephemeral source-app diagnostic, separate from all installer acceptance tests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {app, webContents, screen} = require('electron');
const {setTimeout: delay} = require('node:timers/promises');
const profile = process.env.MOUSE_TEST_PROFILE;
assert.equal(process.env.CI, 'true');
assert.equal(process.env.GITHUB_ACTIONS, 'true');
assert.equal(process.platform, 'win32');
assert.equal(process.arch, 'x64');
assert.equal(process.env.GITHUB_REF, 'refs/heads/mouse/check-page-menu-native-65');
assert.ok(process.argv.includes('--mouse-665-windows-documents-smoke'));
assert.ok(!require('../mouse-665-windows-welcome-smoke.cjs').enabled(), 'The unpackaged probe does not run the installer suite');
assert.equal(app.isPackaged, false);
assert.equal(app.getVersion(), '6.0.65');
assert.ok(path.isAbsolute(profile) && path.dirname(profile) === path.resolve(process.env.RUNNER_TEMP));
assert.deepEqual(fs.readdirSync(profile), []);
const log = (stage, details = {}) => console.log('MOUSE_MENU_PROBE ' + stage, JSON.stringify(details));
setTimeout(() => { log('timeout'); app.exit(1); }, 140000).unref();

// A normal close requests 'dismiss' on the real onboarding service.
const welcome = pathToFileURL(path.resolve(__dirname, '../mouse/welcome.html')).href;
app.on('browser-window-created', (_event, window) => window.once('show', () => {
  if (window.webContents?.getURL() === welcome) {
    log('dismiss-welcome');
    setImmediate(() => window.close());
  }
}));
async function until(label, read) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const result = await read();
    if (result) return result;
    await delay(55);
  }
  throw Error('Timeout: ' + label);
}
function point(node, fraction = 0.5) {
  const r = node?.getBoundingClientRect();
  if (!r?.width || !r.height || node.disabled || getComputedStyle(node).visibility !== 'visible') return;
  return {x: Math.round(r.x + fraction * r.width), y: Math.round(r.y + r.height / 2)};
}
function move(wc, p) { wc.sendInputEvent({type: 'mouseMove', ...p}); }
function click(wc, p, button = 'left') {
  move(wc, p);
  for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({type, ...p, button, clickCount: 1});
}
function menuCommand() {
  return [...document.querySelectorAll('#mouse-page-menu[open] button')].find(b =>
    /Открыть ссылку в окне рядом|Open link in an adjacent pane/.test(b.textContent));
}
function commandBox(node) {
  const span = node.children[1], range = document.createRange();
  range.selectNodeContents(span);
  const r = range.getBoundingClientRect();
  return {x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight,
    menu:node.closest('dialog').getBoundingClientRect().toJSON(), scroll:node.closest('dialog').scrollTop,
    labelColor:getComputedStyle(span).color, cursor:document.elementFromPoint(r.x+4,r.y+5)?.tagName, icon: !!node.querySelector('img')?.naturalWidth};
}
// Count contrasting text pixels at the measured label inside the captured
// bitmap. Inspect only the isolated local fixture, never the OS desktop.
function checkPixels(r) {
  const canvas = MouseTest.capture.test.getFull(), x = canvas.width / r.vw, y = canvas.height / r.vh;
  const data = canvas.getContext('2d').getImageData(Math.floor(r.x*x), Math.floor(r.y*y),
    Math.ceil(r.w*x), Math.ceil(r.h*y)).data;
  let min = 255, max = 0, dark = 0, light = 0;
  for (let i = 0; i < data.length; i += 4) {
    const c = (data[i] + data[i+1] + data[i+2]) / 3;
    min = Math.min(min, c); max = Math.max(max, c);
    if (c < 105) dark++;
    if (c > 150) light++;
  }
  const pixel=(u,v)=>[...canvas.getContext('2d').getImageData(Math.floor(u*x),Math.floor(v*y),1,1).data];
  const menuCheck=[];
  for(let i=6;i<r.menu.height-1;i+=12) {
    const line=canvas.getContext('2d').getImageData(Math.floor((r.menu.x+5)*x),Math.floor((r.menu.y+i)*y),Math.floor((r.menu.width-10)*x),1).data;
    let darkest=255, brightest=0;
    for(let j=0;j<line.length;j+=4){darkest=Math.min(darkest,line[j]);brightest=Math.max(brightest,line[j]);}
    menuCheck.push([i,darkest,brightest]);
  }
  // Test the unobscured guest in compositor coordinates, avoiding the menu
  // and its shadow. A previous blank frame must never count as page content.
  const samples = [], m = r.menu, g = r.guest;
  for (const fy of [.28,.5,.72]) for (const fx of [.16,.33,.5,.67,.84]) {
    const u=(g.x+fx*g.width)*r.vw/r.viewWidth, v=(g.y+fy*g.height)*r.vh/r.viewHeight;
    if(u >= m.left-40 && u <= m.right+40 && v >= m.top-40 && v <= m.bottom+40)continue;
    samples.push(pixel(u,v));
  }
  const matches=samples.filter(p=>[165,44,103,255].every((v,i)=>Math.abs(v-p[i])<=12)).length;
  return {samples,matches,width: canvas.width, height: canvas.height, contrast: Math.round(max-min), dark, light, first:pixel(r.x,r.y),mid:pixel(r.vw*.51,r.vh*.53),menuCheck};
}

module.exports.run = async ({win, browser}) => {
  const shell = win.webContents, js = source => shell.executeJavaScript(source);
  const center = selector => js(`(${point})(document.querySelector(${JSON.stringify(selector)}))`);
  const button = () => js(`(${point})((${menuCommand})())`);
  const visible = page => page?.visible && page.view.getVisible() && win.contentView.children.includes(page.view);
  const diagnostics = () => js(`({dialogs:[...document.querySelectorAll('dialog[open]')].map(n=>n.id),
    focus:document.hasFocus(),active:document.activeElement.id,panes:document.querySelectorAll('#stage .pane').length,
    classic:!!MouseTest.model.classicTabId,reason:MouseTest.model.saveReason})`);
  const server = http.createServer((req, res) => {
    if (req.url !== '/source' && req.url !== '/destination') { res.writeHead(404); res.end(); return; }
    res.writeHead(200, {'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store',
      'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'"});
    res.end('<style>body{background:#a52c67}a{position:fixed;inset:0;color:white}</style>' +
      (req.url === '/source' ? '<a href="/destination">Local fixture</a>' : 'Destination'));
  });
  const seen = {guestMenu: 0, trustedFooterPress: false};
  try {
    assert.equal(app.getPath('userData'), profile);
    assert.equal(win.mouseShellView.webContents, shell);
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const area = screen.getPrimaryDisplay().workArea;
    assert.ok(area.width >= 1024 && area.height >= 700);
    if (!win.isMaximized()) win.setBounds({x:area.x, y:area.y, width:Math.min(1280,area.width), height:Math.min(800,area.height)});
    win.show(); win.focus(); shell.focus();
    await until('shell focus', () => win.isFocused() && shell.isFocused());
    const skip = '#mouse-avatar-picker[open] .avatar-picker-footer [data-avatar-action="cancel"]';
    click(shell, await until('avatar picker', () => center(skip)));
    await until('avatar picker closed', () => js("!document.querySelector('dialog[open]')"));
    log('shell-ready', await diagnostics());
    const id = await js(`(async()=>{
      MouseTest.changeLayout(1);
      const tab = await MouseTest.openPage(${JSON.stringify(origin + '/source')}, MouseTest.model.active);
      await MouseTest.save();
      return tab.id;
    })()`);
    const page = browser.get(id), guest = page.view.webContents;
    await until('local link in guest', () => visible(page) && !guest.isLoading() &&
      guest.getURL() === origin + '/source' && guest.executeJavaScript("!!document.querySelector('a')"));
    // Observe only the existing preload subscription. No IPC replacements,
    // renderer handlers, menu commands or callbacks are called by the test.
    await js(`(()=>{
      const state = window.__menuProbe = {opens:0, closes:0, adjacent:0, serial:null, targetOK:false};
      MouseNative.onContextAction(value=>{
        if(value.action==='page-menu'){state.opens++;state.serial=value.serial;}
        if(value.action==='page-menu-close')state.closes++;
        if(value.action==='open-adjacent'){
          state.adjacent++;
          state.targetOK=value.id===${JSON.stringify(id)} && value.desk===MouseTest.model.desktopId &&
            value.url===${JSON.stringify(origin+'/destination')};
        }
      });
      return true;
    })()`);
    const ipc = () => js('({...window.__menuProbe})');
    const shellFocus = () => win.isFocused() && shell.isFocused() && webContents.getFocusedWebContents()?.id === shell.id;
    guest.on('context-menu', (_event, params) => {
      if (params.linkURL === origin + '/destination') seen.guestMenu++;
      log('guest-context-menu', {ownedLink: seen.guestMenu === 1});
    });
    guest.focus();
    await until('guest focus', () => guest.isFocused());
    await delay(350);
    const size = page.view.getBounds();
    click(guest, {x:Math.round(size.width/2), y:Math.round(size.height/2)}, 'right');
    await until('guest context-menu event', () => seen.guestMenu === 1);
    await until('adjacent menu command', button);
    await delay(320);
    const onTop = () => win.contentView.children.indexOf(win.mouseShellView) > win.contentView.children.indexOf(page.view);
    seen.ipc = await ipc();
    assert.equal(seen.ipc.opens, 1);
    assert.ok(Number.isSafeInteger(seen.ipc.serial));
    assert.equal(seen.ipc.adjacent, 0);
    await js('window.__menuNode = document.querySelector("#mouse-page-menu[open]"); true');
    seen.menuFocus = shellFocus() && await js("document.hasFocus() && document.activeElement.closest('#mouse-page-menu')!==null");
    seen.shellAboveGuest = visible(page) && onTop();
    log('before-capture', {...seen, ...await diagnostics()});
    assert.ok(seen.shellAboveGuest);
    const scene = require('../mouse-shell.cjs').captureScene(win, browser);
    const layers = scene.items.map(x=>[x.kind,x.wc.id===shell.id,x.wc.id===guest.id,x.geometry?.bounds,x.geometry?.clip]);
    log('scene', {width:scene.width, height:scene.height, layers});
    assert.deepEqual(scene.items.map(x=>x.wc.id),[guest.id,shell.id], 'allow only the local guest under the shell');
    assert.equal(guest.getURL(),origin+'/source');
    assert.equal(await guest.executeJavaScript('getComputedStyle(document.body).backgroundColor'), 'rgb(165, 44, 103)');
    log('dom',await js(`({url: document.body.className, html:document.documentElement.dataset.theme, menuBg:getComputedStyle(document.querySelector('#mouse-page-menu')).backgroundColor, layers:document.elementsFromPoint(520,320).slice(0,7).map(n=>[n.id,n.tagName, getComputedStyle(n).backgroundColor])})`));
    const box = await js(`(${commandBox})((${menuCommand})())`);
    box.guest = scene.items[0].geometry.clip;
    box.viewWidth = scene.width;
    box.viewHeight = scene.height;
    log('menu-bounds',box);
    assert.ok(box.icon && box.w > 0 && box.h > 0);
    const before = await js('MouseCapturePriority.test.read().length');
    click(shell, await until('screenshot button', () => center('#screenshot-button')));
    await until('capture editor', () => js("MouseTest.capture.isOpen() && document.querySelector('#capture-dialog').open"));
    seen.trustedFooterPress = await js(`MouseCapturePriority.test.read().slice(${before}).some(
      e => e.type === 'pointerdown' && e.trusted && e.button === 0 && e.route === 'button')`);
    assert.equal(guest.getURL(),origin+'/source');
    const localFixture = await js("MouseTest.capture.test.getFull().toDataURL('image/png')");
    assert.match(localFixture,/^data:image\/png;base64,/);
    fs.writeFileSync(path.join(__dirname,'fixture.png'), Buffer.from(localFixture.split(',')[1], 'base64'), {flag:'wx'});
    seen.bitmap = await js(`(${checkPixels})(${JSON.stringify(box)})`);
    log('editor', {...seen, ...await diagnostics()});
    assert.ok(seen.trustedFooterPress);
    seen.validImage=seen.bitmap.contrast > 70 && Math.min(seen.bitmap.dark, seen.bitmap.light) > 20;
    seen.editorFocus = shellFocus() && await js(`document.hasFocus() && MouseCapturePriority.active() &&
      !!document.activeElement.closest('#capture-dialog[open]') && window.__menuNode.open`);
    log('editor-focus', {focused: seen.editorFocus});
    for (const type of ['keyDown', 'keyUp']) shell.sendInputEvent({type, keyCode:'Escape'});
    await until('same menu after Esc', async () => visible(page) && onTop() && await button() &&
      await js("!MouseTest.capture.isOpen() && !MouseCapturePriority.active()"));
    assert.deepEqual(await ipc(), seen.ipc, 'menu was dismissed or reopened');
    seen.restoredFocus = shellFocus() && await js(`document.hasFocus() &&
      window.__menuNode===document.querySelector('#mouse-page-menu[open]') &&
      window.__menuNode.contains(document.activeElement)`);
    log('menu-restored', {...await diagnostics(), restoredFocus:seen.restoredFocus});
    click(shell, await button());
    await until('target picker', () => js("!!document.querySelector('#mouse-adjacent-link[open]')"));
    const end = await js(`(${point})(document.querySelector('#stage .pane'), .86)`);
    move(shell, end);
    await until('right preview', () => js(`!!document.querySelector('#mouse-adjacent-link .adjacent-preview[data-edge="right"]:not([hidden])')`));
    seen.choiceIPC = await ipc();
    assert.deepEqual(seen.choiceIPC, {...seen.ipc, adjacent:1, targetOK:true});
    assert.ok(visible(page) && onTop() && shellFocus(), 'preview must overlay a live guest');
    log('right-preview', {...await diagnostics(), ipc: seen.choiceIPC});
    const old = new Set(browser.tabs.keys());
    click(shell, end);
    const next = await until('new guest on the right', () => [...browser.tabs.values()].find(item =>
      !old.has(item.id) && visible(item) && item.view.webContents.getURL() === origin + '/destination'));
    await until('native split', () => visible(page) &&
      page.view.getBounds().x + page.view.getBounds().width <= next.view.getBounds().x);
    await until('destination document loaded', () => !next.view.webContents.isLoading() &&
      next.view.webContents.executeJavaScript("document.body?.textContent.includes('Destination')"));
    assert.ok(next.view.getBounds().width > 0 && page.view.getBounds().width > 0);
    assert.equal(guest.isDestroyed(), false);
    assert.notEqual(guest.id, next.view.webContents.id);
    assert.equal(browser.tabs.size, old.size + 1);
    assert.equal(browser.get(id).view.webContents, guest);
    assert.equal(guest.getURL(), origin + '/source');
    const state = await js(`({reason:MouseTest.model.saveReason, slots:Object.values(MouseTest.model.slots),
      classic: !!MouseTest.model.classicTabId})`);
    assert.equal(state.classic, false);
    assert.equal(state.slots.length, 2);
    assert.deepEqual(new Set(state.slots), new Set([id, next.id]));
    log('inserted', {reason:state.reason, left:page.view.getBounds(), right:next.view.getBounds()});
    assert.equal(state.reason, 'insert-tab');
    assert.ok(seen.restoredFocus, 'focus did not return to the same menu');
    assert.ok(seen.editorFocus,'editor lacks shell focus');
    assert.ok(seen.bitmap.samples.length >= 4 && seen.bitmap.matches === seen.bitmap.samples.length,
      'captured local page background missing outside the menu');
    assert.ok(seen.validImage, 'missing text in menu image');
    assert.ok(seen.menuFocus, 'the guest retained focus when the menu opened');
    console.log('MOUSE_MENU_PROBE_PASS');
    app.exit(0);
  } catch (error) {
    log('failure', {...seen, ...await diagnostics().catch(() => ({}))});
    console.error(error.stack);
    app.exit(1);
  } finally { server.close(); }
};

// Redirect only a test entry in this disposable CI process. mouse-main, preload,
// context-menu IPC, overlays, layout, editor and guest views load unchanged.
require.cache[require.resolve('../mouse-665-windows-documents-smoke.cjs')] = module;
require('../mouse-main.cjs');
