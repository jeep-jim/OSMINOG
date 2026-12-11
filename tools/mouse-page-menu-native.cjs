'use strict';
// Ephemeral source-app diagnostic, separate from all installer acceptance tests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {app, webContents} = require('electron');
const {setTimeout: delay} = require('node:timers/promises');
const profile = process.env.MOUSE_TEST_PROFILE;
assert.equal(process.env.CI, 'true');
assert.equal(process.env.GITHUB_ACTIONS, 'true');
assert.equal(process.platform, 'darwin');
assert.equal(app.isPackaged, false);
assert.equal(app.getVersion(), '6.0.66');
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

module.exports = async ({win, browser}) => {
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
    app.focus({steal:true}); win.show(); win.focus(); shell.focus();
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
    guest.on('context-menu', (_event, params) => {
      if (params.linkURL === origin + '/destination') seen.guestMenu++;
      log('guest-context-menu', {ownedLink: seen.guestMenu === 1});
    });
    guest.focus();
    await until('guest focus', () => guest.isFocused());
    // Check the real link and first paint before the single right-click.
    await until('guest first painted link',async()=>{
      if(!visible(page)||!win.isFocused()||!guest.isFocused()||!await guest.executeJavaScript("document.hasFocus() && document.elementFromPoint(innerWidth/2,innerHeight/2)?.tagName==='A'"))return false;
      const im=await guest.capturePage();
      if(im.isEmpty())return false;
      const {width,height}=im.getSize(),b=im.crop({x:Math.floor(width/2),y:Math.floor(height/2),width:1,height:1}).toBitmap();
      return [103,44,165,255].every((n,i)=>Math.abs(b[i]-n)<=15);
    });
    await guest.executeJavaScript('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
    log('guest-ready',{view:page.view.getBounds(),focused:guest.isFocused(),above:win.contentView.children.indexOf(page.view)>win.contentView.children.indexOf(win.mouseShellView)});
    guest.on('before-input-event',(_e,v)=>{if(v.type==='mouseDown'||v.type==='mouseUp')log('guest-input',{type:v.type});});
    const size = page.view.getBounds();
    click(guest, {x:Math.round(size.width/2), y:Math.round(size.height/2)}, 'right');
    await until('guest context-menu event', () => seen.guestMenu === 1);
    await until('adjacent menu command', button);
    await delay(320);
    const onTop = () => win.contentView.children.indexOf(win.mouseShellView) > win.contentView.children.indexOf(page.view);
    seen.menuFocus = shell.isFocused() && await js("document.hasFocus() && document.activeElement.closest('#mouse-page-menu')!==null");
    seen.shellAboveGuest = visible(page) && onTop();
    log('before-capture', {...seen, ...await diagnostics()});
    assert.ok(seen.shellAboveGuest);
    log('scene',require('../mouse-shell.cjs').captureScene(win,browser).items.map(x=>[x.kind,x.wc.id===shell.id,x.wc.id===guest.id,x.geometry?.bounds]));
    log('dom',await js(`({url: document.body.className, html:document.documentElement.dataset.theme, menuBg:getComputedStyle(document.querySelector('#mouse-page-menu')).backgroundColor, layers:document.elementsFromPoint(520,320).slice(0,7).map(n=>[n.id,n.tagName, getComputedStyle(n).backgroundColor])})`));
    const box = await js(`(${commandBox})((${menuCommand})())`);
    box.guest=page.view.getBounds();[box.viewWidth,box.viewHeight]=win.getContentSize();
    log('menu-bounds',box);
    assert.ok(box.icon && box.w > 0 && box.h > 0);
    const before = await js('MouseCapturePriority.test.read().length');
    click(shell, await until('screenshot button', () => center('#screenshot-button')));
    await until('capture editor', () => js("MouseTest.capture.isOpen() && document.querySelector('#capture-dialog').open"));
    seen.trustedFooterPress = await js(`MouseCapturePriority.test.read().slice(${before}).some(
      e => e.type === 'pointerdown' && e.trusted && e.button === 0 && e.route === 'button')`);
    assert.equal(guest.getURL(),origin+'/source');
    const localFixture = await js("MouseTest.capture.test.getFull().toDataURL('image/png')");
    fs.writeFileSync(path.join(__dirname,'fixture.png'), Buffer.from(localFixture.split(',')[1], 'base64'));
    seen.bitmap = await js(`(${checkPixels})(${JSON.stringify(box)})`);
    log('editor', {...seen, ...await diagnostics()});
    assert.ok(seen.trustedFooterPress);
    seen.validImage=seen.bitmap.contrast > 70 && Math.min(seen.bitmap.dark, seen.bitmap.light) > 20;
    seen.editorFocus=webContents.getFocusedWebContents()?.id===shell.id;
    for (const type of ['keyDown', 'keyUp']) shell.sendInputEvent({type, keyCode:'Escape'});
    await until('same menu after Esc', async () => visible(page) && onTop() && await button() &&
      await js("!MouseTest.capture.isOpen() && !MouseCapturePriority.active()"));
    log('menu-restored', await diagnostics());
    click(shell, await button());
    await until('target picker', () => js("!!document.querySelector('#mouse-adjacent-link[open]')"));
    const end = await js(`(${point})(document.querySelector('#stage .pane'), .86)`);
    move(shell, end);
    await until('right preview', () => js(`!!document.querySelector('#mouse-adjacent-link .adjacent-preview[data-edge="right"]:not([hidden])')`));
    log('right-preview', await diagnostics());
    const old = new Set(browser.tabs.keys());
    click(shell, end);
    const next = await until('new guest on the right', () => [...browser.tabs.values()].find(item =>
      !old.has(item.id) && visible(item) && item.view.webContents.getURL() === origin + '/destination'));
    await until('native split', () => visible(page) &&
      page.view.getBounds().x + page.view.getBounds().width <= next.view.getBounds().x);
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
    assert.ok(seen.editorFocus,'editor lacks shell focus');
    assert.ok(seen.bitmap.samples.length>=4&&seen.bitmap.matches===seen.bitmap.samples.length,'live guest color missing');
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
require.cache[require.resolve('../mouse-665-fullscreen-smoke.cjs')] = module;
require('../mouse-main.cjs');
