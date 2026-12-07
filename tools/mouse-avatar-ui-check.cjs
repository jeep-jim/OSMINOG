'use strict';
// Real Chromium exercises of the shipped renderer and bundled avatar images.
// The owned IPC fixture below is not native/server or installed-app evidence.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const rendererPlatform=process.env.MOUSE_UI_PLATFORM||'darwin';assert.ok(['darwin','win32'].includes(rendererPlatform),'unsupported renderer fixture platform');
const runtime=process.env.PLAYWRIGHT_MODULE||(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'playwright'):'playwright');
const {chromium}=require(runtime),root=path.resolve(__dirname,'../desktop/mouse'),assets=path.resolve(__dirname,'../shared/mouse-avatars');
const output=path.resolve(process.env.MOUSE_AVATAR_UI_OUTPUT||'mouse-avatar-ui-evidence');fs.mkdirSync(output,{recursive:true});
const manifest=JSON.parse(fs.readFileSync(path.join(assets,'manifest.json'),'utf8'));
const fixture=String.raw`(()=>{
const mode=new URL(location.href).searchParams.get('mode')||'first',copy=value=>structuredClone(value),calls=[],accountListeners=[];
const oldPhoto='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5xkAAAAASUVORK5CYII=';
let profile={name:'Мой профиль',avatar:mode==='photo'?oldPhoto:null,avatarPresetId:null,avatarChoicePending:!['photo','skipped'].includes(mode),mouseId:7,verified:true},unlock=false,refuse=false,hold=false,release,available=true;
const model={ready:true,theme:'light',locale:'ru',privateMode:false,appearance:MouseAppearance.normalize(),tree:MouseLayout.preset(1),aiWidth:300,controlSettings:{}};
const N={platform:document.documentElement.dataset.platform,version:'6.0.64',settings:async()=>({}),zoom:async()=>({factor:1}),update:async()=>({phase:'idle'}),archive:async()=>({enabled:false,count:0}),import:async()=>({bookmarksCount:0,passwords:{available:false,count:0}}),onZoom(){},onUpdate(){},onSettings(){},onLibrary(){},onAccount:cb=>accountListeners.push(cb),
 profile:async(action,payload={})=>{calls.push({action,payload:copy(payload)});
  if(action==='state')return copy(profile);
  if(action==='avatar-catalog'){const manifest=await fetch('/avatars/manifest.json').then(r=>r.json());return {...manifest,available,unlockedPresetIds:manifest.items.filter(item=>item.rarity==='common'||unlock).map(item=>item.presetId),achievements:[{id:'two-devices',unlocked:unlock,progress:unlock?2:1,target:2}]};}
  if(action==='skip-avatar'){profile.avatarChoicePending=false;return copy(profile);}
  if(action==='choose-avatar'){profile.avatar=oldPhoto;profile.avatarPresetId=null;profile.avatarChoicePending=false;return copy(profile);}
  if(action==='select-avatar'){
   if(hold)await new Promise(resolve=>release=resolve);if(refuse)throw Error('Owned refusal');
   const manifest=await fetch('/avatars/manifest.json').then(r=>r.json()),item=manifest.items.find(item=>item.presetId===payload.presetId);if(!item||item.rarity==='rare'&&!unlock)throw Error('Owned missing grant');
   const bytes=new Uint8Array(await fetch('/avatars/'+item.path).then(r=>r.arrayBuffer()));let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
   profile={...profile,avatar:'data:image/png;base64,'+btoa(binary),avatarPresetId:item.presetId,avatarChoicePending:false};return copy(profile);
  }throw Error('Unexpected fixture action '+action);
 }};
const show=async dialog=>{calls.push({action:'native-overlay-hold',payload:{}});dialog.showModal();};
const ui=createMouseSettings({N,model,show,action(){},setTheme(){},setLocale(){},setAppearance(){},changeLayout(){},applySide(){},save(){},zoom(){},onSidebar(){},status:message=>calls.push({action:'status',payload:{message}})});
window.QA={ui,model,calls,get profile(){return profile;},unlock:()=>unlock=true,refuse:value=>refuse=value,hold:()=>hold=true,release:()=>{hold=false;release?.();},offline:()=>available=false,private:()=>{model.privateMode=true;ui.sync();},theme:value=>{model.theme=value;document.documentElement.dataset.theme=value;ui.sync();},locale:value=>{model.locale=value;ui.sync();}};
})();`;
const html='<!doctype html><html lang="ru" data-platform="'+rendererPlatform+'" data-theme="light"><head><meta charset="utf-8"><link rel="stylesheet" href="/browser.css"><link rel="stylesheet" href="/settings-glass.css"><link rel="stylesheet" href="/mouse-645.css"><link rel="stylesheet" href="/avatar-picker.css"><style>body{margin:0;background:#e8eef8;font-family:system-ui}#workspace{height:100vh}#settings-dialog{width:760px}#settings-button{position:fixed;left:12px;top:12px}</style></head><body><main id="workspace"></main><button id="settings-button">Настройки</button><dialog id="settings-dialog"><header></header><div class="dialog-content"></div></dialog>'+['appearance','layout','temperature','chrome-surface-settings','avatar-picker','settings-panel'].map(name=>'<script src="/'+name+'.js"></script>').join('')+'<script src="/fixture.js"></script></body></html>';
const server=http.createServer((request,response)=>{
 const pathname=new URL(request.url,'http://127.0.0.1').pathname;
 if(pathname==='/'){response.setHeader('Content-Type','text/html');response.end(html);return;}
 if(pathname==='/fixture.js'){response.setHeader('Content-Type','text/javascript');response.end(fixture);return;}
 const base=pathname.startsWith('/avatars/')?assets:root,relative=pathname.startsWith('/avatars/')?pathname.slice('/avatars/'.length):pathname.slice(1),file=path.resolve(base,relative);
 if(!file.startsWith(base+path.sep)){response.writeHead(403);response.end();return;}
 try{response.setHeader('Content-Type',{'.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'}[path.extname(file)]||'application/octet-stream');response.end(fs.readFileSync(file));}catch{response.writeHead(404);response.end();}
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE||undefined});
 const page=await browser.newPage({viewport:{width:1180,height:880}}),errors=[],checks=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
 const picker=page.locator('#mouse-avatar-picker'),choose=()=>picker.locator('[data-avatar-action="choose"]'),card=id=>picker.locator('[data-preset-id="'+id+'"]');
 const passed=name=>{checks.push({name,passed:true});console.log('AVATAR_UI_PASS '+name);};
 async function fresh(mode='first'){await page.goto(origin+'/?mode='+mode);await page.waitForFunction(()=>!!globalThis.QA);}
 async function prompt(){return page.evaluate(()=>QA.ui.promptAvatar());}
 async function imageReady(){await page.waitForFunction(()=>[...document.querySelectorAll('#mouse-avatar-grid img')].length>0&&[...document.querySelectorAll('#mouse-avatar-grid img')].every(image=>image.complete&&image.naturalWidth===256));}
 async function renderedGeometry(viewport){
  const value=await picker.evaluate(element=>{const r=element.getBoundingClientRect(),grid=element.querySelector('#mouse-avatar-grid');
   return{x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,scrollWidth:element.scrollWidth,clientWidth:element.clientWidth,gridScroll:grid.scrollHeight>grid.clientHeight,
    cards:[...grid.querySelectorAll('[data-preset-id]')].map(card=>{const c=card.getBoundingClientRect(),p=card.querySelector('.avatar-picker-item-portrait').getBoundingClientRect(),n=card.querySelector('.avatar-picker-item-name').getBoundingClientRect();return{id:card.dataset.presetId,height:c.height,portraitWidth:p.width,portraitHeight:p.height,nameHeight:n.height,portraitBottom:p.bottom-c.y,nameTop:n.y-c.y,nameBottom:n.bottom-c.y};})};});
  assert.ok(value.x>=0&&value.y>=0&&value.right<=viewport.width&&value.bottom<=viewport.height,JSON.stringify(value));
  assert.equal(value.scrollWidth,value.clientWidth);assert.equal(value.gridScroll,true);assert.equal(value.cards.length,30);
  for(const card of value.cards){assert.ok(card.height>=118&&card.portraitWidth>=64&&card.portraitHeight>=64&&Math.abs(card.portraitWidth-card.portraitHeight)<=1&&card.nameHeight>=12&&card.nameTop>=card.portraitBottom&&card.nameBottom<=card.height-4,JSON.stringify(card));}
  return value;
 }
 try{
  await fresh();assert.equal(await prompt(),true);await imageReady();assert.equal(await picker.isVisible(),true);assert.equal(await picker.locator('[role="option"]').count(),30);
  assert.equal(await picker.locator('#mouse-avatar-title').textContent(),'Выбери своего Мауса.');assert.equal(await picker.locator('#mouse-avatar-description').textContent(),'Он будет жить в твоем Доме');
  assert.equal(await page.evaluate(()=>QA.calls.filter(call=>call.action==='native-overlay-hold').length),1);passed('first-run-opens-once-through-native-overlay-hold-and-loads-all-30-bundled-images');
  await card('mouse-m10-lev').click();assert.equal(await choose().isDisabled(),true);assert.match(await picker.locator('#mouse-avatar-detail').textContent(),/двух устройствах/);assert.equal(await picker.locator('#mouse-avatar-progress').textContent(),'Устройств: 1 / 2');
  await choose().dispatchEvent('click');assert.equal(await page.evaluate(()=>QA.calls.some(call=>call.action==='select-avatar')),false);
  await picker.locator('[data-avatar-filter="rare"]').click();assert.equal(await picker.locator('[role="option"]').count(),2);passed('locked-rare-portraits-remain-browsable-with-real-condition-and-cannot-submit');
  await picker.locator('[data-avatar-filter="all"]').click();await card('mouse-m01-erik').click();await page.keyboard.press('ArrowRight');assert.equal(await card('mouse-m02-tobi').getAttribute('aria-selected'),'true');assert.equal(await page.evaluate(()=>document.activeElement.dataset.presetId),'mouse-m02-tobi');
  await choose().click();await picker.waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>QA.profile.avatarPresetId),'mouse-m02-tobi');assert.deepEqual(await page.evaluate(()=>QA.calls.filter(call=>call.action==='select-avatar').map(call=>call.payload)),[{presetId:'mouse-m02-tobi'}]);assert.equal(await prompt(),false);passed('keyboard-selection-submits-only-preset-id-and-completed-first-run-does-not-repeat');
  await page.evaluate(()=>QA.ui.open());await page.locator('#settings-profile-open').click();await page.locator('#settings-profile-mouse-choose').click();await picker.waitFor();assert.equal(await card('mouse-m02-tobi').getAttribute('aria-selected'),'true');
  await picker.locator('.avatar-picker-footer [data-avatar-action="cancel"]').click();assert.equal(await page.evaluate(()=>QA.calls.filter(call=>call.action==='skip-avatar').length),0);await page.locator('#settings-profile-avatar-choose').click();assert.equal(await page.evaluate(()=>QA.calls.filter(call=>call.action==='choose-avatar').length),1);passed('settings-reopens-current-character-and-keeps-custom-photo-action');
  await fresh();await prompt();await page.keyboard.press('Escape');await picker.waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>QA.calls.filter(call=>call.action==='skip-avatar').length),1);assert.equal(await page.evaluate(()=>QA.profile.avatarChoicePending),false);passed('first-run-Escape-is-one-persisted-skip-without-selecting-a-character');
  for(const mode of ['photo','skipped']){await fresh(mode);assert.equal(await prompt(),false);assert.equal(await picker.isVisible(),false);assert.equal(await page.evaluate(()=>QA.calls.some(call=>call.action==='avatar-catalog')),false);}passed('existing-photo-and-previous-skip-are-preserved-without-an-automatic-picker');
  await fresh();await prompt();await card('mouse-m10-lev').click();await page.evaluate(()=>QA.unlock());await picker.locator('[data-avatar-action="refresh"]').click();await page.waitForFunction(()=>!document.querySelector('[data-avatar-action="choose"]').disabled);assert.equal(await picker.locator('#mouse-avatar-rarity').textContent(),'Редкий · открыт');
  await page.evaluate(()=>QA.refuse(true));await choose().click();await page.waitForFunction(()=>document.querySelector('#mouse-avatar-notice').dataset.error==='true');assert.equal(await picker.isVisible(),true);assert.equal(await page.evaluate(()=>QA.profile.avatar),null);assert.match(await picker.locator('#mouse-avatar-notice').textContent(),/Прежний аватар/);passed('grant-refresh-enables-rare-selection-and-refusal-keeps-dialog-and-previous-avatar');
  await page.screenshot({path:path.join(output,'avatar-save-refused.png'),animations:'disabled'});
  await page.evaluate(()=>{QA.refuse(false);QA.theme('dark');});await card('mouse-m10-lev').click();await imageReady();assert.equal(await picker.locator('#mouse-avatar-notice').isVisible(),false);await page.screenshot({path:path.join(output,'avatar-dark.png'),animations:'disabled'});const normalGeometry=await renderedGeometry({width:1180,height:880});
  await page.setViewportSize({width:800,height:600});await page.evaluate(()=>QA.theme('light'));await imageReady();assert.equal(await picker.locator('#mouse-avatar-notice').isVisible(),false);await page.screenshot({path:path.join(output,'avatar-light-800x600.png'),animations:'disabled'});const geometry=await renderedGeometry({width:800,height:600});
  await card('mouse-f15-kira').click();await imageReady();const scroll=await picker.locator('#mouse-avatar-grid').evaluate(grid=>{const g=grid.getBoundingClientRect(),r=grid.querySelector('[aria-selected=true]').getBoundingClientRect();return{top:grid.scrollTop,selectedTop:r.top-g.top,selectedBottom:r.bottom-g.top,height:g.height};});assert.ok(scroll.top>0&&scroll.selectedTop>=0&&scroll.selectedBottom<=scroll.height,JSON.stringify(scroll));await renderedGeometry({width:800,height:600});await card('mouse-m10-lev').click();
  passed('dark-and-light-layouts-keep-all-30-circular-portraits-and-readable-names-with-scrolling-at-normal-and-800x600-sizes');
  await page.evaluate(()=>QA.locale('en'));assert.equal(await picker.locator('#mouse-avatar-title').textContent(),'Choose your Mouse.');assert.match(await picker.locator('#mouse-avatar-detail').textContent(),/two devices/);passed('English-copy-updates-without-changing-selected-character');
  await page.evaluate(()=>QA.hold());await choose().click();await page.waitForFunction(()=>document.querySelector('[data-avatar-action="choose"]').disabled);await page.evaluate(()=>QA.private());assert.equal(await picker.isVisible(),false);await page.evaluate(()=>QA.release());await page.waitForTimeout(50);assert.equal(await picker.isVisible(),false);assert.equal(await page.locator('#settings-profile-photo').getAttribute('src'),null);passed('private-mode-closes-picker-and-a-late-selection-reply-cannot-reveal-the-profile');
  assert.deepEqual(errors,[]);assert.equal(manifest.items.length,30);
  fs.writeFileSync(path.join(output,'avatar-ui-result.json'),JSON.stringify({passed:true,rendererPlatform,actualNative:false,chromiumSandbox:true,source:process.env.GITHUB_SHA?{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT}:null,fixture:'owned IPC, real Chromium renderer and bundled PNGs',checks,errors,geometry,normalGeometry,scroll},null,2));
 }finally{await browser.close();server.close();}
})().catch(error=>{fs.writeFileSync(path.join(output,'avatar-ui-error.txt'),String(error.stack||error));console.error(error);server.close();process.exitCode=1;});
