'use strict';
// Cross-platform footer actions through real renderer pointer input. The only
// public destination is redirected to an owned HTTP fixture for this test.
const assert=require('node:assert/strict'),http=require('node:http');
const roomRoute64=require('./mouse-664-windows-retained-room-route.cjs');
module.exports=async({win,browser,js,click,until,ownerScope})=>{
 const nativeScope=roomRoute64.nativeOwnerScope(require('electron').app,process.platform,ownerScope),roomRoute=nativeScope.platform==='win32'&&nativeScope.version==='6.0.65'?require('./mouse-665-windows-retained-room-route.cjs'):roomRoute64;
 const original=await js('JSON.parse(JSON.stringify({preferences:MouseTest.prefs(),classicTabId:MouseTest.model.classicTabId,focusPane:MouseTest.model.focusPane,focusAI:MouseTest.model.focusAI,libraryOpen:MouseTest.model.libraryOpen}))');
 const pages=new Map(browser.state().tabs.map(t=>[t.id,{id:t.id,url:t.url,internal:!!t.internal,page:browser.tabs.get(t.id),wc:browser.tabs.get(t.id)?.view.webContents,epoch:browser.tabs.get(t.id)?.navigationEpoch||0}]));
 const startId=original.classicTabId;assert.ok(typeof startId==='string'&&startId&&pages.get(startId)?.internal,'Footer632 starts from its existing classic start tab');
 const ids=()=>browser.state().tabs.map(t=>t.id).sort(),beforeIds=ids(),command=browser.command;
 let requested=0,websiteId='',server,roomReturn;
 const layout=()=>js('JSON.stringify((({mode,tree,slots,active,tabOrder,aiId,aiSessions,aiOpen,aiWidth})=>({mode,tree,slots,active,tabOrder,aiId,aiSessions,aiOpen,aiWidth}))(MouseTest.prefs()))');
 function retainedPages(){for(const [id,record]of pages){const current=browser.state().tabs.find(t=>t.id===id);assert.ok(current,'Existing tab survives a footer action');assert.equal(current.url,record.url);assert.equal(!!current.internal,record.internal);if(record.wc){const page=browser.tabs.get(id);assert.equal(page,record.page);assert.equal(page.view.webContents,record.wc);assert.equal(page.navigationEpoch||0,record.epoch);assert.equal(record.wc.isDestroyed(),false);}}}
 async function openSettings(){
  await click('#desktops-button');await until(()=>js('document.querySelector("#desktop-tray").dataset.motion==="open"'),'footer632 Nora ready');assert.equal(await js('!!document.querySelector("#desk-settings")'),false,'Nora has no settings gear');await click('#desks-close');await until(()=>js('!MouseTest.desktopUI.holdsNative&&!document.querySelector("#desktop-tray").open'),'footer632 Nora closed');
  await click('#settings-button');await until(()=>js('document.querySelector("#settings-dialog").open'),'footer632 settings visible');
 }
 try{
  server=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end('<!doctype html><title>Mouse632 website offer fixture</title><h1>Owned website destination</h1>');});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+server.address().port+'/website-offer';
  browser.command=function(action,args={}){if(action==='open'&&args.url==='https://mouse.black'){requested++;return command.call(this,action,{...args,url});}return command.call(this,action,args);};
  const beforeCancel=await layout();await click('#statusbar [data-action="website"]');await until(()=>js('document.querySelector("#website-dialog").open'),'footer632 logo opens the website offer');assert.equal(await js('document.querySelector("#settings-dialog").open'),false);assert.equal(requested,0);
  await click('#website-dialog footer [data-close-dialog]');await until(()=>js('!document.querySelector("#website-dialog").open'),'footer632 offer cancelled');assert.equal(requested,0);assert.deepEqual(ids(),beforeIds);assert.equal(await layout(),beforeCancel);retainedPages();
  await click('#statusbar [data-action="website"]');await until(()=>js('document.querySelector("#website-dialog").open'),'footer632 offer reopened');await click('[data-action="open-website"]');
  await until(()=>{const tab=browser.state().tabs.find(t=>!pages.has(t.id));websiteId=tab?.id||'';return requested===1&&tab?.url===url&&!tab.loading;},'footer632 confirmation opens the owned native page');assert.equal(ids().length,beforeIds.length+1);assert.equal(await js('document.querySelector("#website-dialog").open'),false);retainedPages();
  const websiteOffer={cancelledWithoutNavigation:true,settingsDistinct:true,confirmedUrl:'https://mouse.black',confirmedAsNewTab:true,existingTabsPreserved:true};
  await browser.command('close',{id:websiteId});websiteId='';await until(()=>ids().length===beforeIds.length,'footer632 destination cleanup');
  await js(`(async()=>{Object.assign(MouseTest.model,${JSON.stringify(original.preferences)});MouseTest.model.state=await MouseNative.browser('state');MouseTest.renderTree();MouseTest.renderAISites();MouseTest.applySide();await MouseTest.save();})()`);
  //641 keeps New Tab outside the saved grid. Return to that same owned tab
  // through the supplied renderer-pointer helper after restoring preferences.
  if(nativeScope.platform==='win32'&&nativeScope.version==='6.0.65')roomReturn=await roomRoute.openRetainedRoomTab({js,click,until,ownerScope:nativeScope,id:startId});
  else if(roomRoute.isCurrentRoomOwner(nativeScope))roomReturn=await roomRoute.currentRoomAction({js,click,until,ownerScope:nativeScope,id:startId,action:'open'});
  else await click('#tabstrip .tab-item[data-tab='+JSON.stringify(startId)+'] .tab-title');
  await until(()=>js(`(()=>{const m=MouseTest.model,id=${JSON.stringify(startId)},selected=m.state.tabs.find(t=>t.id===id),pane=document.querySelector('.pane.active'),home=pane?.querySelector('.home-page'),bounds=home?.getBoundingClientRect();return m.classicTabId===id&&selected?.internal===true&&pane?.dataset.pane==='p0'&&home?.isConnected===true&&bounds.width>0&&bounds.height>0&&getComputedStyle(home).display!=='none'&&getComputedStyle(home).visibility!=='hidden';})()`),'footer632 ordinary start page');
  assert.equal(await layout(),beforeCancel,'Selecting the retained start tab preserves the saved grid');retainedPages();
  const beforeSettings=await layout();await openSettings();await click('#settings-dialog [data-close-dialog]');await until(()=>js('!MouseTest.model.settingsOpen'),'browser settings close');assert.equal(await layout(),beforeSettings,'Settings keeps the complete browser layout');retainedPages();
  await js('MouseTest.save()');const frameIdentity=async()=>{const frame=win.webContents.mainFrame;return{processId:frame.processId,routingId:frame.routingId,frameToken:frame.frameToken,detached:frame.detached,timeOrigin:await js('performance.timeOrigin')};},shellFrameBefore=await frameIdentity();
  const loaded=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Mouse632 shell reload timed out')),12000);win.webContents.once('did-finish-load',()=>{clearTimeout(timer);resolve();});});win.webContents.reload();await loaded;
  await until(()=>js('document.documentElement.dataset.mouseReady==="true"&&!!globalThis.MouseTest'),'footer632 shell reloaded');retainedPages();assert.deepEqual(ids(),beforeIds);
  const shellFrameAfter=await frameIdentity();assert.ok(shellFrameAfter.timeOrigin>shellFrameBefore.timeOrigin,'A full shell reload creates a new document');
  const workspaceReload={pagesPreserved:true,layoutPreserved:true,shellFrames:{before:shellFrameBefore,after:shellFrameAfter}};assert.equal(await layout(),beforeSettings);
  console.log('MOUSE_632_WEBSITE_OFFER_NEW_TAB_PASS');
  return{websiteOffer,workspaceReload,...(roomReturn?{roomReturn}:{})};
 }finally{
  browser.command=command;
  await js('document.querySelector("#website-dialog").close();document.querySelector("#settings-dialog").close();MouseTest.desktopUI.close({immediate:true})').catch(()=>{});
  if(websiteId)await browser.command('close',{id:websiteId}).catch(()=>{});
  try{await js(`(async()=>{Object.assign(MouseTest.model,${JSON.stringify(original.preferences)},{focusPane:${JSON.stringify(original.focusPane)},focusAI:${JSON.stringify(original.focusAI)},libraryOpen:${JSON.stringify(original.libraryOpen)}});MouseTest.model.state=await MouseNative.browser('state');MouseTest.renderTree();MouseTest.renderAISites();MouseTest.applySide();await MouseTest.save();})()`);}
  finally{if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}}
 }
};
