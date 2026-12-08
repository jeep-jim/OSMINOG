'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),{join}=require('node:path');
const read=f=>readFileSync(join(__dirname,f),'utf8');
test('the release base retains ordinary web AI and live desktop switching without the built-in Agent or experimental search',()=>{
 const html=read('mouse/index.html'),ui=read('mouse/browser.js'),main=read('mouse-main.cjs'),browser=read('browser.cjs');
 assert.doesNotMatch(html+ui+main+browser,/mouse-search-button|install\(\{app,win,browser,overlayGate,store,ipcMain,trusted,powerMonitor.*tileSearch|adoptSearchSource|createMouseSearchUI/);
 assert.doesNotMatch(html+ui+main,/createMouseAgentUI|MouseAgentBrand|mouse:agent|agentHost/);
 assert.match(ui,/async function openAI/);
 assert.match(ui,/switchDesktop/);
 assert.match(html,/<div id="mouse-extensions-tray"[^]*?<span id="layout-control-title"/);
 assert.doesNotMatch(html+ui+main,/mouse-media-widget|createMouseMediaWidget|mediaWidget|mediaPlayer/);
 for(const f of ['extensions']) assert.match(html,new RegExp(f+'\\.js"[^]*?browser\\.js"'));
});
test('641 retains extension startup and privacy cancellation with event-driven tab audio',async()=>{
 const ui=read('mouse/browser.js'),main=read('mouse-main.cjs'),browser=read('browser.cjs');
 assert.match(browser,/wc\.on\('audio-state-changed',/);assert.match(browser,/case 'mute':/);assert.match(ui,/data-tab-mute/);assert.doesNotMatch(ui+main,/media-player|media-widget|mediaPlayer|mediaWidget/);
 const registration=main.indexOf("require('./mouse-web-store.cjs').installMouseWebStore"),project=main.indexOf("await browser.command('project'"),desktops=main.indexOf("desktopService=await require('./mouse-desktops.cjs').install"),restore=main.indexOf('const extensionRestore=extensions.restore()');
 assert.ok(registration>0&&registration<project,'store preload is registered before restored pages load');
 assert.ok(project<desktops&&desktops<restore,'extension workers start only after their tabs can join a project and desktop');
 const start=main.indexOf('onPrivacyChange:()=>')+'onPrivacyChange:()=>'.length,end=main.indexOf('}});',start);
 assert.ok(start>0&&end>start,'the actual privacy callback is present');
 const calls=[],note=name=>(()=>{calls.push(name);}),flusher=name=>({flush:async()=>{calls.push(name+'.flush');}});
 const context={flashPanelWanted:true,connectionInbox:{clear:note('connections.clear')},passwordManager:{cancel:reason=>{assert.equal(reason,'private');calls.push('passwords.cancel');},...flusher('passwords')},accountClient:{operation:async action=>{calls.push('account.'+action);}},profileService:{cancelPending:note('profile.cancel'),...flusher('profile')},inputLanguage:{clear:note('input.clear')},workspaceGestures:{cancel:note('gesture.cancel')},extensionCompat:{suspend:note('extensions.suspend')},importService:{cancelPending:note('import.cancel'),...flusher('import')},documentService:{clear:note('document.clear')},progressBridge:{clear:note('progress.clear')},localCaptures:{privacyChanged:note('capture.private')},imageDrag:{cancel:note('drag.cancel')},clearDesktopPreviewUI:note('preview.clear'),adBlockExceptions:flusher('exceptions'),adBlock:flusher('adblock')};
 const callback=require('node:vm').runInNewContext('(()=>'+main.slice(start,end+1)+')',context),settled=callback();
 assert.equal(calls[0],'connections.clear','pending invitations are cleared synchronously before private-mode work can settle');assert.equal(calls.filter(name=>name==='connections.clear').length,1);assert.equal(context.flashPanelWanted,false);await settled;
 for(const name of ['connections.clear','passwords.cancel','account.cancel','profile.cancel','gesture.cancel','extensions.suspend','import.cancel','document.clear','capture.private','drag.cancel','preview.clear','passwords.flush','profile.flush','import.flush'])assert.ok(calls.includes(name),name);
 assert.deepEqual(calls.slice(0,3),['connections.clear','passwords.cancel','account.cancel']);assert.ok(calls.indexOf('passwords.cancel')<calls.indexOf('passwords.flush'));
 assert.equal(context.flashPanelWanted,false);assert.ok(calls.indexOf('extensions.suspend')<calls.indexOf('import.flush'));
 assert.match(browser,/if\(this\.disposed\|\|this\.privateMode\|\|!this\.project/);
});
test('retrying a partially completed account login activates its saved profile; locked logout rejects renderer mutations',async()=>{
 const main=read('mouse-main.cjs'),line=main.split('\n').find(row=>row.includes("ipcMain.handle('mouse:account',"));
 let callback;const activated=[],synced=[];
 const context={ipcMain:{handle:(_,fn)=>{callback=fn;}},trusted:()=>{},exitController:{isClosing:()=>false},accountProfileLocked:false,
  profileContext:{active:null},Buffer,accountClient:{recoveryPending:false,snapshot:()=>({accountId:2}),onActivate:async id=>{activated.push(id);},state:()=>({phase:'authenticated'}),operation:async()=>{throw Error('Unexpected account operation');}},
  accountSync:{tick:async()=>{synced.push(true);},state:()=>({pendingRemote:false})}};
 require('node:vm').runInNewContext(line,context);await callback({},'sync-now');
 assert.deepEqual(activated,[2]);assert.equal(synced.length,0,'guest workspace must not be uploaded to the authenticated account');
 context.profileContext.active=2;await callback({},'sync-now');assert.equal(synced.length,1);assert.equal(activated.length,1);
 context.accountProfileLocked=true;await assert.rejects(callback({},'sync-now'),/Переключение профиля/);
});
