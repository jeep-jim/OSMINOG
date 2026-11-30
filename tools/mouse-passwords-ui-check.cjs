'use strict';
// Real Chromium form events + shipped page/UI modules + real encrypted vault.
// Electron IPC, OS clipboard and native authentication are owned DI fixtures.
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),os=require('node:os'),http=require('node:http'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {PasswordVault}=require('../desktop/mouse-password-vault.cjs');
const {PasswordManager}=require('../desktop/mouse-password-manager.cjs');
const {createPasswordPageTools}=require('../desktop/mouse-password-page.cjs');
const {nativeHitTarget}=require('../desktop/mouse-smoke-hit-target.cjs');
const modulePath=process.env.PLAYWRIGHT_MODULE||(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'playwright'):'playwright');
const {chromium}=require(modulePath),root=path.resolve(__dirname,'../desktop/mouse'),output=path.resolve(process.env.MOUSE_PASSWORD_UI_OUTPUT||'mouse-password-ui-evidence');
const source=fs.readFileSync(path.join(root,'index.html'),'utf8'),links=[...source.matchAll(/<link[^>]+rel="stylesheet"[^>]*>/g)].map(m=>m[0]).join('');
const html=`<!doctype html><html data-theme="light" lang="ru"><head><meta charset="utf-8">${links}<style>body{padding:40px;display:block;background:#edf1fa}#owned-form{display:grid;gap:12px;width:320px;margin:30px}#owned-form input{padding:10px}#passwords-button{width:42px;height:34px}</style></head><body><button id="passwords-button">Ключ</button><h1>Owned sign-in acceptance fixture</h1><form id="owned-form" action="/"><input id="owned-user" autocomplete="username" aria-label="Username"><input id="owned-pass" type="password" autocomplete="current-password" aria-label="Password"><button id="owned-submit" type="submit">Войти</button></form><p id="owned-status"></p><script src="passwords-ui.js"></script><script src="owned-fixture.js"></script></body></html>`;
const fixture=`(() => {let language='ru';const listeners=new Set(),nativeListeners=new Set();window.ownedDeliver=(channel,value)=>{if(channel==='mouse:password-event')for(const fn of nativeListeners)fn(value);else for(const fn of listeners)fn(channel==='mouse:password-policy'?'policy':'fill',value);};const N={passwords:(action,args={})=>ownedCall(action,args),import:(action,args)=>ownedImport(action,args),onPasswords:fn=>{nativeListeners.add(fn);return()=>nativeListeners.delete(fn);}};window.ownedUI=createMousePasswordsUI({N,locale:()=>language,show:async d=>d.showModal(),status:text=>document.querySelector('#owned-status').textContent=text});window.ownedLanguage=value=>{language=value;ownedUI.sync();};})();`;
const pageFixture=`(() => {const listeners=new Set(),pending=new Set();window.ownedPageFlush=()=>Promise.all([...pending]);window.ownedDeliver=(channel,value)=>{for(const fn of listeners)fn(channel==='mouse:password-policy'?'policy':'fill',value);};window.ownedPage=(${createPasswordPageTools.toString()})().listen({document,window,send:(channel,value)=>{const task=ownedSend(channel,value);pending.add(task);void task.finally(()=>pending.delete(task));},subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}});document.querySelector('#owned-form').addEventListener('submit',event=>event.preventDefault());})();`;
async function main(){
 await fsp.mkdir(output,{recursive:true});const temp=await fsp.mkdtemp(path.join(os.tmpdir(),'mouse47-password-ui-'));let browser,page,formPage,manager,vault,server;const reports=[],errors=[],searchTransitions=[],contextTransitions=[],formContextEvidence=[],formNotifications=[],listCalls=[],heldLists=[],heldAuthorizations=[],shellMessages=new Set();let clipboardText='',holdLists=false,holdAuthorization=false;
 try{
  server=http.createServer((req,res)=>{const name=decodeURIComponent((req.url||'/').split('?')[0]);if(name==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);return;}if(['/form','/ordinary','/other-form'].includes(name)){res.setHeader('Content-Type','text/html; charset=utf-8');let body=html.replace('<script src="passwords-ui.js"></script>','').replace('owned-fixture.js','owned-page-fixture.js');if(name==='/ordinary')body=body.replace(/<input id="owned-pass"[^>]*>/,'');res.end(body);return;}if(name==='/owned-page-fixture.js'){res.setHeader('Content-Type','text/javascript; charset=utf-8');res.end(pageFixture);return;}if(name==='/owned-fixture.js'){res.setHeader('Content-Type','text/javascript; charset=utf-8');res.end(fixture);return;}const file=path.resolve(root,'.'+name);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':file.endsWith('.svg')?'image/svg+xml':'application/octet-stream');fs.createReadStream(file).pipe(res);});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url=`http://127.0.0.1:${server.address().port}/`;
  browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE||undefined});page=await browser.newPage({viewport:{width:1280,height:900}});await page.clock.install();page.on('pageerror',e=>errors.push(e.message));formPage=await browser.newPage();formPage.on('pageerror',e=>errors.push(e.message));
  const ipc=new EventEmitter();ipc.handle=()=>{};ipc.removeHandler=()=>{};const win=new EventEmitter();win.isDestroyed=()=>false;const shell=new EventEmitter();shell.isDestroyed=()=>false;shell.send=(channel,value)=>{if(channel==='mouse:password-event'&&value.kind==='form')formNotifications.push(structuredClone(value));const task=page.evaluate(({channel,value})=>window.ownedDeliver?.(channel,value),{channel,value}).catch(()=>{});shellMessages.add(task);void task.finally(()=>shellMessages.delete(task));};win.webContents=shell;
  const wc=new EventEmitter();wc.id=12;wc.mainFrame={url:url+'form'};wc.isDestroyed=()=>false;wc.getURL=()=>wc.mainFrame.url;wc.send=(channel,value)=>void formPage.evaluate(({channel,value})=>window.ownedDeliver?.(channel,value),{channel,value}).catch(()=>{});
  vault=new PasswordVault({file:path.join(temp,'mouse-credentials.enc'),namespace:temp,localAuth:{status:async()=>({available:false,touchIdAvailable:false,reason:'OWNED_NO_NATIVE_AUTH'}),cancel(){}},onChange:()=>void manager?.changed()});await vault.init();
  manager=new PasswordManager({vault,win,browser:{project:'mouse',mouseDesktops:{bank:{active:'a',members:{owned:'a'}}}},ipcMain:ipc,trusted:()=>{},clipboard:{readText:async()=>clipboardText,writeText:async value=>{clipboardText=value;},clear:async()=>{clipboardText='';}}});manager.track(wc,{id:'owned',project:'mouse',visible:true,title:'Owned form'});await manager.changed();
  await page.exposeBinding('ownedCall',async(_source,action,args)=>{if(action==='list'){listCalls.push({held:holdLists,queryLength:String(args.query||'').length});if(holdLists)await new Promise(resolve=>heldLists.push(resolve));}if(action==='authorize'&&holdAuthorization)await new Promise(resolve=>heldAuthorizations.push(resolve));return manager.call(action,args);});
  await formPage.exposeBinding('ownedSend',(_source,channel,value)=>{try{manager.receive(channel,{sender:wc,senderFrame:wc.mainFrame},value);return true;}catch{return false;}});
  await page.exposeBinding('ownedImport',async(_source,action,args)=>{assert.equal(action,'credentials/copy');await vault.withPassword(args.id,async password=>{clipboardText=password;});return{copied:true,clearAfterSeconds:30};});
  await page.goto(url);await formPage.goto(url+'form');await page.waitForFunction(()=>!!window.ownedUI);await page.locator('#passwords-button').click();await page.locator('#password-setup').waitFor({state:'visible'});
  await page.locator('#password-setup-form [name=password]').fill('owned master phrase 47');await page.locator('#password-setup-form [name=confirm]').fill('owned master phrase 47');await page.locator('#password-setup-form button').click();await page.locator('#password-recovery-code code').filter({hasText:'MOUSE47'}).waitFor();const recovery=await page.locator('#password-recovery-code code').textContent();assert.match(recovery,/^MOUSE47-/);
  await page.screenshot({path:path.join(output,'password-recovery-light.png')});await page.locator('[data-pw=ack-recovery]').click();await page.locator('#password-list-section').waitFor({state:'visible'});assert.equal(await page.locator('#password-recovery-code code').textContent(),'');reports.push('Real vault setup, recovery receipt and ACK');
  await page.locator('.password-close').click();await formPage.locator('#owned-user').fill('owned@example.test');await formPage.locator('#owned-pass').fill('OWNED-WEBSITE-SECRET-47');await formPage.locator('#owned-submit').click();await page.waitForFunction(()=>document.querySelector('#passwords-button').dataset.pending==='true');assert.equal((await vault.list()).total,0);
  await page.locator('#passwords-button').click();await page.locator('[data-pw=save]').click();await page.waitForFunction(()=>document.querySelectorAll('.password-entry').length===1);reports.push('Trusted form submit offers, explicit Save persists');
  const bytes=await fsp.readFile(path.join(temp,'mouse-credentials.enc'));assert.ok(!bytes.includes(Buffer.from('OWNED-WEBSITE-SECRET-47')));assert.ok(!bytes.includes(Buffer.from('owned@example.test')));reports.push('Persisted bytes contain no plaintext login/password');
  // Preserve the actual source policy/focus protocol across two live guests.
  // Only the owned Electron transport is delayed; no page focus or form event
  // is synthesized. Headless tab hasFocus behavior is not a native Mac proof.
  const otherPage=await browser.newPage(),otherWC=new EventEmitter(),otherURL=url.replace('127.0.0.1','localhost'),policies=[],otherFocus=[];
  otherPage.on('pageerror',error=>errors.push(error.message));
  otherWC.id=13;otherWC.mainFrame={url:otherURL+'ordinary'};otherWC.getURL=()=>otherWC.mainFrame.url;otherWC.isDestroyed=()=>false;otherWC.send=(channel,value)=>{if(channel==='mouse:password-policy')policies.push({channel,value});else void otherPage.evaluate(({channel,value})=>ownedDeliver(channel,value),{channel,value});};
  manager.browser.mouseDesktops.bank.members.other='a';manager.track(otherWC,{id:'other',project:'mouse',visible:true,title:'Owned second guest'});
  await otherPage.exposeBinding('ownedSend',(_source,channel,value)=>{manager.receive(channel,{sender:otherWC,senderFrame:otherWC.mainFrame},value);if(channel==='mouse:password-focus')otherFocus.push({hasPassword:value.hasPassword});return true;});
  const flushPage=async target=>{await target.evaluate(()=>ownedPageFlush());await Promise.all([...shellMessages]);};
  const deliverPolicy=async()=>{assert.ok(policies.length);await otherPage.evaluate(({channel,value})=>ownedDeliver(channel,value),policies.at(-1));await flushPage(otherPage);};
  const fillState=()=>page.locator('.password-entry .password-actions button:nth-child(1)').evaluate((element,fn)=>({disabled:element.disabled,hit:(0,eval)('('+fn+')')(element)}),nativeHitTarget.toString());
  await otherPage.goto(otherURL+'ordinary');await otherPage.evaluate(()=>new Promise(requestAnimationFrame));await flushPage(otherPage);await deliverPolicy();
  assert.equal(otherFocus.length,0,'BODY policy without a real field focus cannot select the ordinary guest');assert.equal(manager.current()?.wc.id,12);
  await currentSearch('owned@example.test',1);assert.equal((await fillState()).hit.ready,true);
  contextTransitions.push({kind:'ordinary-body-policy',policyFocusReports:otherFocus.length,activeWebContentsId:manager.current().wc.id,...await fillState()});
  // The corrected producer emits nothing for BODY policy. Preserve the owner
  // context test through a real trusted plain-field focus, which reports false
  // for that page while the manager must retain the other selected form.
  const beforePlain=formNotifications.length;await otherPage.locator('#owned-user').click();await flushPage(otherPage);
  assert.equal(otherFocus.length,1);assert.equal(otherFocus[0].hasPassword,false);assert.equal(formNotifications.length-beforePlain,1);
  assert.deepEqual(formNotifications.at(-1),{kind:'form',origin:url.slice(0,-1),hasPassword:true});
  await currentSearch('owned@example.test',1);assert.equal((await fillState()).hit.ready,true);
  formContextEvidence.push({case:'real plain sibling focus after ignored BODY policy',policyFocusReports:0,pageHasPassword:false,managerHasForm:manager.context().hasForm,emittedHasPassword:formNotifications.at(-1).hasPassword,fillEnabled:true});

  otherWC.mainFrame.url=otherURL+'other-form';otherWC.emit('did-start-navigation',{},otherWC.mainFrame.url,false,true);
  await otherPage.goto(otherWC.mainFrame.url);await otherPage.evaluate(()=>new Promise(requestAnimationFrame));await flushPage(otherPage);await deliverPolicy();assert.equal(otherFocus.length,1);
  await otherPage.locator('#owned-pass').click();await flushPage(otherPage);assert.equal(manager.current()?.wc.id,13);
  await formPage.locator('#owned-user').click();await formPage.locator('#owned-pass').click();await flushPage(formPage);assert.equal(manager.current()?.wc.id,12);
  const oldFocusedAt=manager.pages.get(13).focusedAt,oldFocusReports=otherFocus.length;
  await manager.changed();await deliverPolicy();await deliverPolicy();assert.equal(otherFocus.length,oldFocusReports);assert.equal(manager.pages.get(13).focusedAt,oldFocusedAt);assert.equal(manager.current()?.wc.id,12);
  await currentSearch('owned@example.test',1);assert.equal((await fillState()).hit.ready,true);
  contextTransitions.push({kind:'two-origins-policy-replay',newFocusReports:otherFocus.length-oldFocusReports,activeWebContentsId:manager.current().wc.id,...await fillState()});
  reports.push('Ordinary BODY and repeated two-origin policy cannot replace the last real field selection');
  // Keep the same rows/auth action while its actual authorize RPC is pending.
  // A new genuine form selection must update Fill eligibility even after the
  // busy wrapper restores the controls it disabled at action start.
  await page.locator('.password-entry .password-actions button:nth-child(3)').click();await page.locator('#password-auth-form [name=password]').fill('owned master phrase 47');
  const authLabel=await page.locator('#password-auth p').textContent();await page.evaluate(()=>{window.ownedFillRow=document.querySelector('.password-entry');});
  holdAuthorization=true;await page.locator('#password-auth-form button[type=submit]').click();
  for(let count=0;count<100&&!heldAuthorizations.length;count++)await new Promise(resolve=>setTimeout(resolve,10));assert.equal(heldAuthorizations.length,1);
  await otherPage.locator('#owned-user').click();await otherPage.locator('#owned-pass').click();await flushPage(otherPage);assert.equal(manager.current()?.wc.id,13);
  assert.equal(await page.locator('#password-auth').evaluate(element=>!element.hidden),true);assert.equal(await page.locator('#password-auth p').textContent(),authLabel);assert.equal(await page.evaluate(()=>ownedFillRow===document.querySelector('.password-entry')),true);
  holdAuthorization=false;for(const release of heldAuthorizations.splice(0))release();await page.waitForFunction(()=>document.querySelector('#password-auth').hidden);assert.equal(clipboardText,'OWNED-WEBSITE-SECRET-47');clipboardText='';
  assert.equal((await fillState()).disabled,true,'Busy-finally cannot restore Fill for another selected origin');assert.equal(await page.evaluate(()=>ownedFillRow===document.querySelector('.password-entry')),true);
  await formPage.locator('#owned-user').click();await formPage.locator('#owned-pass').click();await flushPage(formPage);assert.equal((await fillState()).hit.ready,true);
  contextTransitions.push({kind:'genuine-refocus-and-busy-completion',authPreserved:true,sameRow:true,activeWebContentsId:manager.current().wc.id,...await fillState()});
  await page.evaluate(()=>{delete window.ownedFillRow;});otherWC.emit('destroyed');delete manager.browser.mouseDesktops.bank.members.other;await otherPage.close();
  reports.push('Real form changes update Fill in place and preserve pending authentication through busy completion');
  await fsp.writeFile(path.join(output,'context-transitions.json'),JSON.stringify(contextTransitions,null,2)+'\n');
  // Freeze only the renderer clock to exercise the exact debounce boundary.
  // Pointer and form events come from Chromium; a held DI list RPC exposes a
  // stale search that would disable the authentication button mid-click.
  const rawClick=async selector=>{const point=await page.locator(selector).evaluate(element=>{const r=element.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};});await page.mouse.click(point.x,point.y);};
  async function currentSearch(query,expectedRows){
   await page.clock.pauseAt(await page.evaluate(()=>Date.now()+1000));const before=listCalls.length;
   try{await page.evaluate(()=>{window.ownedPreviousPasswordRow=document.querySelector('#password-entries').firstElementChild;});await page.locator('#password-search').fill(query);await page.clock.runFor(181);assert.equal(listCalls.length-before,1,'A current search must still issue exactly one list RPC');assert.equal(listCalls.at(-1).queryLength,query.length);}
   finally{await page.clock.resume();}
   await page.waitForFunction(count=>document.querySelectorAll('#password-entries .password-entry').length===count&&document.querySelector('#password-entries').firstElementChild!==ownedPreviousPasswordRow,expectedRows);await page.evaluate(()=>{delete window.ownedPreviousPasswordRow;});
  }
  async function searchTransition(kind){
   await page.clock.pauseAt(await page.evaluate(()=>Date.now()+1000));const before=listCalls.length;
   try{
    await page.locator('#password-search').fill(kind==='authenticate'?'owned@example':'owned');
    if(kind==='authenticate'){
     await rawClick('#password-entries .password-actions button:nth-child(3)');
     assert.equal(await page.locator('#password-auth').evaluate(element=>!element.hidden),true);
     await page.locator('#password-auth-form [name=password]').fill('owned master phrase 47');
    }else await rawClick('.password-close');
    holdLists=true;await page.clock.runFor(181);
    const observed=await page.evaluate(()=>({open:document.querySelector('#mouse-password-dialog').open,authVisible:!document.querySelector('#password-auth').hidden,submitDisabled:document.querySelector('#password-auth-form button[type=submit]').disabled}));
    const evidence={kind,debounceMs:180,advancedMs:181,newListCalls:listCalls.length-before,heldListCalls:heldLists.length,...observed};
    if(kind==='authenticate'){
     await page.evaluate(()=>{const events=[],handler=event=>{if(event.target.closest?.('#password-auth-form'))events.push({type:event.type,trusted:event.isTrusted,target:event.target.id||event.target.tagName});};window.ownedAuthClick={events,dispose(){for(const type of ['pointerdown','pointerup','mousedown','mouseup','click','submit'])window.removeEventListener(type,handler,true);}};for(const type of ['pointerdown','pointerup','mousedown','mouseup','click','submit'])window.addEventListener(type,handler,true);});
     await rawClick('#password-auth-form button[type=submit]');
     evidence.events=await page.evaluate(()=>{const result=ownedAuthClick.events.slice();ownedAuthClick.dispose();delete window.ownedAuthClick;return result;});
    }
    searchTransitions.push(evidence);await fsp.writeFile(path.join(output,'search-transitions.json'),JSON.stringify(searchTransitions,null,2)+'\n');
    assert.equal(evidence.newListCalls,0,'An obsolete debounced search must not send list RPC after '+kind);
    assert.equal(evidence.heldListCalls,0,'No stale list request may take over the action busy state');
    if(kind==='authenticate'){
     assert.equal(evidence.authVisible,true);assert.equal(evidence.submitDisabled,false,'Pending search must not disable the visible auth submit');
     assert.ok(evidence.events.some(event=>event.type==='click'&&event.trusted));assert.ok(evidence.events.some(event=>event.type==='submit'&&event.trusted));
    }else assert.equal(evidence.open,false);
   }finally{holdLists=false;for(const release of heldLists.splice(0))release();await page.clock.resume();}
   if(kind==='authenticate'){await page.waitForFunction(()=>document.querySelector('#password-auth').hidden);assert.equal(clipboardText,'OWNED-WEBSITE-SECRET-47');clipboardText='';}
   else{await page.locator('#passwords-button').click();await page.locator('#password-list-section').waitFor({state:'visible'});await page.locator('.password-entry').waitFor();}
  }
  await currentSearch('no-such-owned-entry',0);await currentSearch('owned@example.test',1);reports.push('Current debounced search filters the real vault and restores the matching entry');
  await searchTransition('authenticate');await searchTransition('close');reports.push('Pending search is cancelled before authentication or close; one trusted auth click reaches the real vault');
  const fillSelector='#password-entries .password-entry .password-actions button:nth-child(1)';
  // Context changes must reconcile the already-rendered control, without
  // another list query or bypassing busy/authentication/origin preferences.
  await page.evaluate(selector=>{window.ownedFillButton=document.querySelector(selector);},fillSelector);
  async function contextUpdate(origin,hasPassword,label,enabled){
   const before=listCalls.length;
   const observed=await page.evaluate(({selector,origin,hasPassword})=>{
    window.ownedDeliver('mouse:password-event',{kind:'form',origin,hasPassword});
    const button=document.querySelector(selector);return{disabled:button.disabled,sameButton:button===window.ownedFillButton};
   },{selector:fillSelector,origin,hasPassword});
   assert.equal(listCalls.length,before);assert.equal(observed.sameButton,true);assert.equal(!observed.disabled,enabled,label);
   formContextEvidence.push({case:label,fillEnabled:!observed.disabled,sameButton:observed.sameButton,newListCalls:0});
  }
  await contextUpdate('https://foreign-owned.example',true,'foreign selected origin',false);
  await contextUpdate('',false,'no selected password form',false);
  await contextUpdate(url.slice(0,-1),true,'valid context refreshes the existing row',true);
  await page.evaluate(()=>window.ownedDeliver('mouse:password-event',{kind:'state',state:{settings:{offerSave:true,fill:false}}}));
  await contextUpdate(url.slice(0,-1),true,'disabled fill preference stays disabled',false);
  await page.evaluate(()=>window.ownedDeliver('mouse:password-event',{kind:'state',state:{settings:{offerSave:true,fill:true}}}));
  await contextUpdate(url.slice(0,-1),true,'restored fill preference',true);
  holdLists=true;
  try{
   await page.clock.pauseAt(await page.evaluate(()=>Date.now()+1000));
   await page.locator('#password-search').fill('owned@example.test');await page.clock.runFor(181);
   assert.equal(heldLists.length,1,'The actual current list operation is pending');
   await contextUpdate(url.slice(0,-1),true,'context notification cannot enable Fill during a pending operation',false);
  }finally{holdLists=false;for(const release of heldLists.splice(0))release();await page.clock.resume();}
  await page.waitForFunction(selector=>!document.querySelector(selector).disabled,fillSelector);
  await page.evaluate(selector=>{window.ownedFillButton=document.querySelector(selector);},fillSelector);
  await page.locator(fillSelector).click();await page.locator('#password-auth').waitFor({state:'visible'});
  await contextUpdate(url.slice(0,-1),true,'context notification cannot enable Fill during authentication',false);
  await page.locator('[data-pw=cancel-auth]').click();await page.waitForFunction(()=>document.querySelector('#password-auth').hidden);
  await contextUpdate(url.slice(0,-1),true,'cancel returns the current Fill eligibility',true);
  await fsp.writeFile(path.join(output,'form-context.json'),JSON.stringify({schema:1,cases:formContextEvidence,scope:'Real two-page preload/manager notification; explicit DI context mutations for UI negatives; no native Mac acceptance'},null,2)+'\n');
  reports.push('Existing Fill controls follow exact origin, current context and preference while remaining disabled during work and authentication');

  await page.locator('.password-close').click();await formPage.locator('#owned-user').fill('');await formPage.locator('#owned-pass').fill('');await formPage.locator('#owned-pass').click();await page.locator('#passwords-button').click();await page.getByRole('button',{name:'Заполнить',exact:true}).click();await page.locator('#password-auth-form [name=password]').fill('incorrect master');await page.locator('#password-auth-form button[type=submit]').click();await page.waitForFunction(()=>document.querySelector('#password-notice').dataset.error==='true');assert.equal(await formPage.locator('#owned-pass').inputValue(),'');
  await page.locator('#password-auth-form [name=password]').fill('owned master phrase 47');await page.locator('#password-auth-form button[type=submit]').click();await page.waitForFunction(()=>!document.querySelector('#mouse-password-dialog').open);assert.equal(await formPage.locator('#owned-pass').inputValue(),'OWNED-WEBSITE-SECRET-47');assert.equal(await formPage.locator('#owned-user').inputValue(),'owned@example.test');reports.push('Fresh master authentication fills the actual selected form; wrong password does not');
  await page.locator('#passwords-button').click();await page.evaluate(()=>{document.documentElement.dataset.theme='dark';ownedLanguage('en');});await page.screenshot({path:path.join(output,'password-vault-dark.png')});await page.getByRole('button',{name:'Reveal',exact:true}).click();await page.locator('#password-auth-form [name=password]').fill('owned master phrase 47');await page.locator('#password-auth-form button[type=submit]').click();await page.locator('.password-revealed').waitFor();assert.equal(await page.locator('.password-revealed').inputValue(),'OWNED-WEBSITE-SECRET-47');await page.locator('.password-close').click();assert.equal(await page.locator('.password-revealed').count(),0);reports.push('English/dark presentation and explicit reveal clears on close');
  await page.locator('#passwords-button').click();await page.locator('[data-pw=lock]').click();await page.locator('#password-unlock').waitFor({state:'visible'});await page.locator('[data-pw=recovery-mode]').click();await page.locator('#password-recover-form [name=code]').fill(recovery);await page.locator('#password-recover-form [name=password]').fill('new owned master phrase 47');await page.locator('#password-recover-form [name=confirm]').fill('new owned master phrase 47');await page.locator('#password-recover-form button[type=submit]').click();await page.locator('#password-recovery-code code').filter({hasText:'MOUSE47'}).waitFor();assert.notEqual(await page.locator('#password-recovery-code code').textContent(),recovery);await page.locator('[data-pw=ack-recovery]').click();await page.locator('.password-entry').waitFor();assert.equal((await vault.list()).total,1);reports.push('Recovery changes the master key and retains the saved entry');
  await page.locator('.password-close').click();const before=manager.pending.size;await formPage.evaluate(()=>{const p=document.querySelector('#owned-pass');p.value='SYNTHETIC-DO-NOT-CAPTURE';p.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#owned-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));});await new Promise(resolve=>setTimeout(resolve,30));assert.equal(manager.pending.size,before);reports.push('Synthetic website submit/input cannot produce a capture');
  await formPage.evaluate(()=>{const p=document.querySelector('#owned-pass');p.autocomplete='one-time-code';});await formPage.locator('#owned-pass').fill('123456');await formPage.locator('#owned-submit').click();await new Promise(resolve=>setTimeout(resolve,30));assert.equal(manager.pending.size,before);reports.push('One-time code is excluded');
  assert.deepEqual(errors,[]);const result={schema:1,passed:reports.length,reports,searchTransitions,contextTransitions,formContextEvidence,engine:await browser.version(),limitations:['Electron IPC is a DI fixture','Search transition cases control the renderer clock and may hold list RPC','Context cases delay owned policy/authorize RPC and use two Chromium guests; explicit DI context mutations cover UI negatives; headless tab focus is not a native Mac proof','No physical Mac or native Touch ID','OS clipboard fixture, no real clipboard']};await fsp.writeFile(path.join(output,'summary.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
 }catch(error){if(page)await page.screenshot({path:path.join(output,'failure.png')}).catch(()=>{});await fsp.writeFile(path.join(output,'failure.json'),JSON.stringify({message:error.message,stack:error.stack,errors,reports,contextTransitions,formContextEvidence},null,2));throw error;}
 finally{holdAuthorization=false;for(const release of heldAuthorizations.splice(0))release();manager?.dispose();await manager?.flush();vault?.dispose();await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));await fsp.rm(temp,{recursive:true,force:true});}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
