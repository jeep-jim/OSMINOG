'use strict';
// Real Chromium layout/DOM checks with an owned native IPC fixture. This does
// not prove Electron, macOS Keychain access, or authentication on a real server.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const runtime = process.env.PLAYWRIGHT_MODULE || (process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES ? path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'playwright') : 'playwright');
const {chromium} = require(runtime);
const root = path.resolve(__dirname, '../desktop/mouse');
const output = path.resolve(process.env.MOUSE_ONBOARDING_UI_OUTPUT || 'mouse-onboarding-ui-evidence');
fs.mkdirSync(output, {recursive: true});
const fixture = String.raw`
(() => {
 const kind = new URL(location.href).searchParams.get('mode') || 'first', clone = value => structuredClone(value);
 const states = new Set(), accounts = new Set(), calls = [];
 let state = {v:1,locale:'ru',languageChosen:kind!=='first',completed:false,required:true,blocked:kind==='network',busy:false,
  access:{allowed:kind!=='network',accountId:kind==='first'?null:7,reason:kind==='network'?'network':kind==='first'?'guest':'verified',retryable:kind==='network',offline:kind==='network'},
  account:{phase:kind==='network'?'locked':kind==='first'?'guest':'authenticated',accountId:kind==='first'?null:7,name:'Тестовый профиль',available:true,recoveryPending:false}};
 let held = false, release, accountState = {...state.account}, pending = false;
 const recovery = 'q'.repeat(43);
 const push = () => { for(const cb of states)cb(clone(state)); };
 window.MouseNative = {platform:'darwin',onOnboarding:fn=>{states.add(fn);return()=>states.delete(fn);},onAccount:fn=>{accounts.add(fn);return()=>accounts.delete(fn);},
  onboarding:async(action,payload={})=>{calls.push({channel:'onboarding',action,locale:payload.locale});
   if(action==='set-language'){state.locale=payload.locale;state.languageChosen=true;push();}
   if(action==='continue'&&!state.languageChosen)throw Error('Choose a language');
   if(action==='continue'&&state.blocked)throw Error('Protected profile remains blocked');
   if(['continue','guest','dismiss'].includes(action))return {...clone(state),closed:true,continuedAs:action==='guest'||action==='dismiss'&&state.blocked?'guest':'current'};
   return clone(state);},
  account:async(action,payload={})=>{calls.push({channel:'account',action,accountId:payload.accountId,passwordProvided:typeof payload.password==='string',secretFieldsEmpty:[...document.querySelectorAll('[data-secret]')].every(x=>!x.value)});
   if(action==='state'||action==='cancel')return clone(accountState);
   if(action==='login'){if(held){pending=true;return await new Promise(resolve=>release=()=>{pending=false;resolve({phase:'authenticated',accountId:payload.accountId,name:'Owned verified response',available:true});});}return {phase:'authenticated',accountId:payload.accountId,name:'Owned verified response',available:true};}
   if(action==='recover'){accountState={phase:'authenticated',accountId:payload.accountId,name:'Owned recovery response',available:true,recoveryPending:true,recoveryKey:recovery};return clone(accountState);}
   if(action==='copy-recovery'||action==='download-recovery')return {ok:true};
   if(action==='ack-recovery'){accountState={...accountState,recoveryPending:false};delete accountState.recoveryKey;return clone(accountState);}
   throw Error('Unsupported owned fixture action');}}
 window.QA={calls,get state(){return state;},get pending(){return pending;},hold:()=>held=true,release:()=>release(),
  push:patch=>{state={...state,...patch};push();},listeners:()=>({state:states.size,account:accounts.size})};
})();`;
const html = fs.readFileSync(path.join(root, 'welcome.html'), 'utf8').replace('<script src="onboarding-ui.js">', '<script src="qa-fixture.js"></script><script src="onboarding-ui.js">');
const server = http.createServer((request, response) => {
 const name = new URL(request.url, 'http://127.0.0.1').pathname;
 if (name === '/welcome.html') { response.setHeader('Content-Type','text/html'); response.end(html); return; }
 if (name === '/qa-fixture.js') { response.setHeader('Content-Type','text/javascript'); response.end(fixture); return; }
 const filename = path.resolve(root, '.' + name);
 if (!filename.startsWith(root + path.sep)) { response.writeHead(403); response.end(); return; }
 try { response.setHeader('Content-Type', {'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'}[path.extname(filename)] || 'application/octet-stream'); response.end(fs.readFileSync(filename)); }
 catch { response.writeHead(404); response.end(); }
});
(async () => {
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 const origin = 'http://127.0.0.1:' + server.address().port;
 const browser = await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE || undefined});
 const page = await browser.newPage({viewport:{width:1280,height:900},deviceScaleFactor:1}), errors = [], reports=[];
 page.on('pageerror', error => errors.push(error.message));
 await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
 const ob = name => page.locator('[data-ob="' + name + '"]');
 const record = name => {reports.push({name,pass:true});console.log('ONBOARDING_UI_PASS '+name);};
 async function fresh(mode='first') { await page.goto(origin+'/welcome.html?mode='+mode); await page.waitForFunction(()=>MouseWelcome.isOpen()&&document.querySelector('[data-ob="name"]').textContent); }
 async function shot(name) { await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))); await page.screenshot({path:path.join(output,name),animations:'disabled'}); }
 try {
  await fresh(); assert.equal(await page.locator('[data-page="language"]').isVisible(),true);
  assert.equal(await page.locator('[data-language="ru"]').getAttribute('aria-pressed'),'true');
  await shot('welcome-language-light.png');
  await page.locator('[data-language="en"]').click(); await ob('language-next').click();
  await page.waitForFunction(()=>QA.state.languageChosen&&document.querySelector('[data-page="language"]').hidden);
  assert.equal(await page.locator('html').getAttribute('lang'),'en'); assert.equal(await page.evaluate(()=>QA.state.locale),'en');
  assert.match(await page.locator('#mouse-onboarding-account-title').textContent(),/Welcome/);
  assert.equal(await page.evaluate(()=>localStorage.length),0);record('language-choice-goes-only-to-native-and-updates-the-whole-screen');

  await fresh('network'); assert.equal(await ob('continue').isVisible(),false); assert.equal(await ob('retry').isVisible(),true);
  assert.match(await ob('access').textContent(),/Нет связи/); await ob('retry').click();
  assert.equal(await page.evaluate(()=>QA.calls.some(x=>['guest','dismiss','continue'].includes(x.action))),false);
  await page.evaluate(()=>document.documentElement.dataset.theme='dark'); await shot('welcome-protected-dark.png');
  record('offline-saved-account-remains-labelled-and-blocked-with-an-explicit-retry');

  await ob('switch-user').click(); assert.equal(await page.locator('#onboarding-id').inputValue(),'');
  await page.evaluate(()=>QA.hold()); await page.locator('#onboarding-id').fill('7'); await page.locator('#onboarding-password').fill('Owned synthetic password phrase');
  await page.locator('[data-ob="login-form"] button[type="submit"]').click(); await page.waitForFunction(()=>QA.pending);
  assert.equal(await page.locator('#onboarding-password').inputValue(),'');
  assert.equal(await page.evaluate(()=>QA.calls.find(x=>x.action==='login').secretFieldsEmpty),true);
  await ob('dismiss').click(); await page.waitForFunction(()=>!MouseWelcome.isOpen()); await page.evaluate(()=>QA.release());
  await page.evaluate(()=>new Promise(requestAnimationFrame));
  assert.equal(await page.evaluate(()=>MouseWelcome.isOpen()),false);
  assert.deepEqual(await page.evaluate(()=>QA.calls.filter(x=>['cancel','dismiss'].includes(x.action)).map(x=>x.action)),['cancel','dismiss']);
  assert.equal(await page.evaluate(()=>document.querySelector('[data-ob="new-code"]').textContent),'');
  record('native-password-clears-before-IPC-and-close-cancels-late-login-without-reopening');

  await fresh('ready'); await page.keyboard.press('Escape'); await page.waitForFunction(()=>!MouseWelcome.isOpen());
  assert.equal(await page.evaluate(()=>QA.calls.filter(x=>x.action==='dismiss').length),1);
  assert.equal(await page.evaluate(()=>QA.calls.filter(x=>x.action==='guest').length),0);
  record('ordinary-Escape-uses-one-native-dismiss-and-never-requests-a-new-guest');

  await fresh('network'); await ob('show-login').click(); await ob('forgot').click();
  await page.locator('#onboarding-recover-id').fill('7'); await page.locator('#onboarding-recovery-code').fill('r'.repeat(43));
  await page.locator('#onboarding-new-password').fill('Owned new synthetic password'); await page.locator('#onboarding-confirm-password').fill('Different synthetic password');
  await page.locator('[data-ob="recover-form"] button[type="submit"]').click();
  assert.equal(await page.evaluate(()=>QA.calls.some(x=>x.action==='recover')),false);
  await page.locator('#onboarding-confirm-password').fill('Owned new synthetic password');
  await page.locator('[data-ob="recover-form"] button[type="submit"]').click(); await ob('recovery').waitFor();
  assert.equal(await page.evaluate(()=>[...document.querySelectorAll('[data-secret]')].every(x=>!x.value)),true);
  assert.equal(await ob('ack-recovery').isDisabled(),true);
  await ob('copy-recovery').click(); await ob('download-recovery').click();
  assert.equal(await page.evaluate(()=>QA.calls.some(x=>x.action==='ack-recovery')),false);
  await ob('saved-code').check(); await ob('ack-recovery').click();
  await page.waitForFunction(()=>!document.querySelector('[data-ob="new-code"]').textContent);
  assert.equal(await page.evaluate(()=>QA.calls.filter(x=>x.action==='ack-recovery').length),1);
  record('recovery-validates-confirmation-clears-secrets-and-requires-separate-code-ack');

  await fresh('network'); await page.setViewportSize({width:800,height:600}); await ob('show-login').click();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await ob('dismiss').isVisible(),true); await shot('welcome-login-800.png');
  await page.evaluate(()=>MouseWelcome.dispose());
  assert.deepEqual(await page.evaluate(()=>QA.listeners()),{state:0,account:0});
  assert.equal(await page.locator('#mouse-onboarding').count(),0);assert.deepEqual(errors,[]);
  record('minimum-native-window-is-readable-and-dispose-removes-listeners-and-secret-DOM');

  const names=['onboarding-ui.js','onboarding.css','welcome.html'];
  const summary={pass:true,scope:'real sandboxed Chromium; shipped UI/CSS/welcome HTML, owned native IPC fixture',browser:browser.version(),sandbox:true,
   nativeElectronAcceptance:false,realAccountAuthentication:false,realKeychainAccess:false,reports,pageErrors:errors,
   hashes:Object.fromEntries(names.map(name=>[name,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,name))).digest('hex')])),
   screenshots:['welcome-language-light.png','welcome-protected-dark.png','welcome-login-800.png']};
  fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify(summary,null,2)+'\n');console.log('ONBOARDING_UI_REVIEW_PASS '+reports.length);
 } catch(error) { await page.screenshot({path:path.join(output,'failure.png')}).catch(()=>{});fs.writeFileSync(path.join(output,'failure.json'),JSON.stringify({message:error.message,errors,reports},null,2)+'\n');throw error; }
 finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
