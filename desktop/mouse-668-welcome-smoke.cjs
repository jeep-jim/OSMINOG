'use strict';

// First-run gesture tests cross the actual welcome controls on their own
// temporary profile. No completed markers or global input injection.
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {nativeHitTarget} = require('./mouse-smoke-hit-target.cjs');
const {installInputProbe} = require('./mouse-633-smoke-helpers.cjs');

function checkFixture(app, win, file) {
  assert.equal(process.env.CI, 'true');
  assert.equal(process.env.GITHUB_ACTIONS, 'true');
  assert.ok(process.argv.includes('--mouse-668-gesture-smoke'));
  assert.equal(process.platform, 'darwin');
  assert.equal(process.arch, 'arm64');
  assert.equal(app.isPackaged, true);
  assert.ok(['6.0.68','6.0.69','6.0.70','6.0.71','6.0.72','6.0.73','6.0.74','6.0.75','6.0.76','6.0.77','6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94','6.0.99','6.0.100','6.0.103','6.0.106'].includes(app.getVersion()));
  const profile = process.env.MOUSE_TEST_PROFILE;
  assert.ok(path.isAbsolute(profile));
  assert.equal(path.dirname(profile), path.resolve(process.env.RUNNER_TEMP));
  assert.match(path.basename(profile), /^mouse-gesture-profile\.[a-zA-Z0-9]+$/);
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
  throw Error('Gesture fixture timed out at ' + description);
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
  }
  return {js, frame, click};
}

async function welcome({app, gate, onboarding, profileContext}) {
  if (!process.argv.includes('--mouse-668-gesture-smoke')) return false;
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
  console.log('MOUSE_668_WELCOME_OK');
}

module.exports = welcome;
