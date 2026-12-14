'use strict';
// Installed Mac92 acceptance in its disposable CI profile. The real shell,
// IPC, WebContents and consent UI are exercised against owned HTTPS pages and
// an in-process connector fixture. No live chat, key, account or relay is used.
const assert=require('node:assert/strict');
const {setTimeout:sleep}=require('node:timers/promises');

module.exports=async function run({app,win,browser,store,privateMode,homeAccess,trusted,homeAvailable,js,until,focus,target}){
 assert.equal(app.getVersion(),'6.0.92');assert.equal(app.isPackaged,true);
 assert.equal(process.env.CI,'true');assert.equal(process.env.GITHUB_ACTIONS,'true');
 assert.ok(process.argv.includes('--mouse-668-gesture-smoke'));
 assert.equal(require('node:path').resolve(app.getPath('userData')),require('node:path').resolve(process.env.MOUSE_TEST_PROFILE));
 const shell=win.webContents,electron=require('electron'),{install}=require('./mouse-home-access.cjs');
 const available=await js('MouseNative.homeAccess("available")');
 assert.deepEqual(available,{configured:false,api:false,sideWeb:false,enabled:true});
 const legacy=await js('MouseNative.homeAccess("orchestra",{op:"list"})');
 assert.equal(legacy.phase,'off');assert.equal(legacy.providers,undefined);assert.equal(legacy.chats,undefined);
 assert.equal(await js('!!document.querySelector(".mouse-ai-strip")'),false);
 const voice=await js('MouseNative.voiceHome("state")');
 assert.equal(voice.enabled,false);assert.equal(voice.phase,'off');
 assert.equal(await js('!!document.querySelector("#settings-voice-open") && !!document.querySelector("#mouse-voice-indicator[hidden]") && !document.querySelector("#voice-enable")?.checked'),true);
 console.log('MOUSE_692_VOICE_OFF_OK');
 const hit=async selector=>{
  await focus(shell);
  await js('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"center",behavior:"instant"})');
  await sleep(120);
  const point=await target(selector);
  shell.sendInputEvent({type:'mouseMove',...point});
  for(const type of ['mouseDown','mouseUp'])shell.sendInputEvent({type,...point,button:'left',clickCount:1});
 };
 const state=()=>js('MouseNative.homeAccess("state",{})');
 const absent=()=>js('!["api-open","api-key","provider","plan-open","plan-switch","draft-prepare","hub-text","hub-send","hub-peer","hub-start"].some(id=>document.querySelector("#home-access-"+id))');
 const wasOpen=await js('MouseTest.model.aiOpen');
 await js('MouseTest.settingsUI.open().then(()=>true)');
 await until(()=>js('document.querySelector("#settings-home-switch")?.checked&&MouseTest.settingsUI.isOpen()'),'Home setting on Overview');
 await hit('#settings-home-switch');
 await until(()=>js('MouseTest.model.homeAccessEnabled===false&&!document.querySelector("#settings-home-switch").disabled'),'Home off');
 assert.equal((await store.get('mouseHomeEnabled')).mouseHomeEnabled,false);
 await hit('#settings-home-switch');
 await until(()=>js('MouseTest.model.homeAccessEnabled===true&&MouseTest.model.aiOpen&&!MouseTest.settingsUI.isOpen()&&document.querySelector("#home-access-toggle")?.getClientRects().length>0'),'Open ChatGPT Home setup on a fresh profile');
 assert.equal((await store.get('mouseHomeEnabled')).mouseHomeEnabled,true);
 assert.equal(await absent(),true);
 assert.equal(await js('document.querySelector("#home-access-switch").disabled && !document.querySelector("#home-access-switch").checked'),true);
 assert.equal(await js('document.querySelectorAll("#home-access").length===1 && document.querySelectorAll("#home-access-toggle").length===1 && document.querySelector("#home-access-toggle").getAttribute("aria-expanded")==="true" && !!document.querySelector("#home-access-head > #home-access-switch") && !!document.querySelector("#home-access-head > #home-access-toggle #home-access-label") && !document.querySelector("#home-access-heading") && !document.querySelector(".mouse-ai-strip")'),true);
 assert.equal((await state()).phase,'off');
 console.log('MOUSE_692_WINDOW13_OK');

 const owned=new Set(),originalTabs=new Set(browser.tabs.keys()),bridges=[];
 const chat='https://chatgpt.com/c/mouse-native-692',other='https://chat.deepseek.com/a/chat/s/mouse-native-692';
 const ordinary='https://mouse-owned.example/native-692';
 const documents=new Map([[chat,'ChatGPT fixture'],[other,'Ordinary AI page fixture'],[ordinary,'Owned native Home target']]);
 let customProtocol=false,replaced=false;
 const reinstall=transport=>{
  homeAccess.dispose();
  Object.assign(homeAccess,install({electron,win,browser,store,trusted,
   available:homeAvailable,
   ...(transport?{transport}:{})}));
  return homeAccess.refreshAvailability();
 };
 try{
  await browser.session.protocol.handle('https',request=>{
   const label=documents.get(request.url);
   if(!label||request.method!=='GET')return new Response('Owned fixture only',{status:403});
   return new Response('<!doctype html><meta charset="utf-8"><title>'+label+'</title><link rel="icon" href="data:,"><main>'+label+'</main>',{
    headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'"}});
  });
  customProtocol=true;
  replaced=true;
  await reinstall((_session,signal,access)=>{
   bridges.push({signal,access});
   return new Promise(resolve=>signal.aborted?resolve():signal.addEventListener('abort',resolve,{once:true}));
  });
  const open=async url=>{
   const id=await js('MouseTest.openAI('+JSON.stringify(url)+').then(()=>MouseFlush()).then(()=>MouseTest.model.aiId)');
   assert.ok(!originalTabs.has(id));owned.add(id);
   await until(()=>{
    const wc=browser.tabs.get(id)?.view.webContents;
    return wc&&!wc.isDestroyed()&&wc.getURL()===url&&!wc.isLoadingMainFrame();
   },'owned side document');
   await js('MouseTest.renderAISites();MouseTest.applySide();MouseFlush().then(()=>true)');
   return id;
  };
  const targetId=await js('MouseTest.openPage('+JSON.stringify(ordinary)+',"p1").then(result=>MouseFlush().then(()=>result.id))');
  assert.ok(!originalTabs.has(targetId));owned.add(targetId);
  await until(()=>{
   const wc=browser.tabs.get(targetId)?.view.webContents;
   return wc&&!wc.isDestroyed()&&wc.getURL()===ordinary&&!wc.isLoadingMainFrame();
  },'owned main target document');
  const id=await open(chat);
  await until(()=>js('document.querySelector("#home-access-switch")?.disabled===false'),'ChatGPT native controller');
  if(await js('document.querySelector("#home-access-toggle").getAttribute("aria-expanded")!=="true"'))await hit('#home-access-toggle');
  await until(()=>js('document.querySelector("#home-access-control")?.getClientRects().length>0&&!document.querySelector("#home-access-control").disabled'),'native control consent');
  assert.equal(await js('document.querySelector("#home-access-control").checked || document.querySelector("#home-access-session").checked'),false);
  assert.equal(bridges.length,0);
  await hit('#home-access-control');
  await until(()=>js('!document.querySelector("#home-access-session").disabled'),'session consent available');
  await hit('#home-access-session');
  assert.equal(await js('document.querySelector("#home-access-session").checked && !document.querySelector("#home-access-control-note").hidden'),true);
  await hit('#home-access-switch');
  await until(async()=>bridges.length===1&&(await state()).phase==='waiting','explicit grant waiting for pairing');
  const bridge=bridges[0],binding=Buffer.alloc(32,92).toString('base64');
  const before=await bridge.access.run({name:'list_windows',binding});
  assert.equal(before.failed,true);
  const pair=await bridge.access.run({name:'connect_mouse',binding});
  assert.equal(pair.failed,false);
  const code=pair.text.match(/\b\d{6}\b/)?.[0];assert.ok(code);
  await until(()=>js('document.querySelector("#home-access-code")?.getClientRects().length>0'),'local pairing input');
  await hit('#home-access-code');
  await shell.insertText(code);
  await until(()=>js('!document.querySelector("#home-access-confirm").disabled'),'native pairing text entered');
  await hit('#home-access-confirm');
  await until(async()=>{const value=await state();return value.phase==='connected'&&value.aiId===id&&value.control===true&&value.mode==='session'&&value.expiresAt>Date.now();},'confirmed native session grant');
  const granted=await state();assert.equal(granted.actions,0);assert.equal(granted.api,undefined);
  const list=await bridge.access.run({name:'list_windows',binding});assert.equal(list.failed,false);
  assert.match(list.text,/Owned native Home target/);
  const foreign=await bridge.access.run({name:'list_windows',binding:Buffer.alloc(32,93).toString('base64')});assert.equal(foreign.failed,true);
  if(await js('document.querySelector("#home-access-toggle").getAttribute("aria-expanded")!=="true"'))await hit('#home-access-toggle');
  await until(()=>js('document.querySelector("#home-access-permissions")?.getClientRects().length>0 && document.querySelector("#home-access-permissions-rows")?.children.length>=4 && document.querySelector("#home-access-switch")?.checked'),'installed permission sheet');
  await hit('#home-access-toggle');
  await until(()=>js('document.querySelector("#home-access-hub").hidden'),'collapse native permissions');
  await hit('#home-access-toggle');
  await until(()=>js('!document.querySelector("#home-access-hub").hidden && document.querySelector("#home-access-permissions")?.getClientRects().length>0'),'reopen native permissions');
  const after=await state();
  assert.equal(after.phase,'connected');assert.equal(after.expiresAt,granted.expiresAt);
  assert.equal(after.mode,granted.mode);assert.equal(after.scope,granted.scope);
  console.log('MOUSE_692_PERMISSIONS_OK');
  await hit('#home-access-stop');
  await until(async()=>(await state()).phase==='off'&&bridge.signal.aborted&&await js('!document.querySelector("#home-access-session").checked && !document.querySelector("#home-access-control").checked'),'session cleared on Stop');
  assert.equal((await bridge.access.run({name:'list_windows',binding})).failed,true);
  console.log('MOUSE_692_SESSION_CONSENT_OK');
  const otherId=await open(other);
  await until(()=>js('!document.querySelector("#home-access")?.getClientRects().length'),'other AI has no Home controller');
  for(const action of ['enable','enableWeb','askWeb','enableAPI','askAPI','draft-prepare','draft-insert','draft-act','plan-connect']){
   const value=await js('MouseNative.homeAccess('+JSON.stringify(action)+','+JSON.stringify({aiId:otherId,scope:'home',control:true,provider:'deepseek',key:'fixture-unused',text:'fixture-unused'})+')');
   assert.ok(['off','error'].includes(value.phase));
   assert.equal((await state()).phase,'off');
  }
  assert.equal(bridges.length,1);assert.equal((await state()).phase,'off');
  assert.equal(await absent(),true);
  console.log('MOUSE_692_CHATGPT_ONLY_OK');
 }finally{
  if(replaced)await reinstall();
  for(const id of owned)if(browser.tabs.has(id))await browser.command('close',{id});
  if(customProtocol)await browser.session.protocol.unhandle('https');
  if(!wasOpen&&await js('MouseTest.model.aiOpen'))await js('Promise.resolve(MouseTest.action("ai")).then(()=>true)');
  await js('MouseFlush().then(()=>true)');
 }
};
