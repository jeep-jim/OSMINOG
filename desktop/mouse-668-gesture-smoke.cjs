'use strict';
// Exercise the packaged renderer, actual page preload, main process and room
// bank. Chromium receives trusted test wheel input, not a physical trackpad.
const assert=require('node:assert/strict');
const path=require('node:path');
const {setTimeout:sleep}=require('node:timers/promises');
const {nativeHitTarget}=require('./mouse-smoke-hit-target.cjs');
const {EVENT}=require('./mouse-gesture.cjs');

async function withDeadline(work,phase,timeout=12000){
 const abort=new AbortController();let timer;
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{
  const error=Error('Native proof timed out: '+phase);error.code='MOUSE_NATIVE_PROOF_TIMEOUT';error.phase=phase;
  reject(error);abort.abort(error);
 },timeout);});
 try{return await Promise.race([Promise.resolve().then(()=>work(abort.signal)),deadline]);}
 finally{clearTimeout(timer);abort.abort();}
}
async function waitFor(check,phase,timeout=12000){
 return withDeadline(async signal=>{
  while(!signal.aborted){
   const value=await check();if(signal.aborted)return;
   if(value)return value;
   await sleep(24,undefined,{signal});
  }
 },phase,timeout);
}

module.exports=async function run({app,win,browser,store,desktopService,privateMode,homeAccess,trusted,homeAvailable}){
 const profile=process.env.MOUSE_TEST_PROFILE;
 assert.equal(process.env.CI,'true');assert.equal(process.env.GITHUB_ACTIONS,'true');
 assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');
 assert.ok(app.isPackaged&&process.argv.includes('--mouse-668-gesture-smoke'));
 assert.ok(['6.0.68','6.0.69','6.0.70','6.0.71','6.0.72','6.0.73','6.0.74','6.0.75','6.0.76','6.0.77','6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion()));
 assert.equal(path.dirname(profile),path.resolve(process.env.RUNNER_TEMP));
 assert.match(path.basename(profile),/^mouse-gesture-profile\.[a-zA-Z0-9]+$/);
 assert.equal(path.resolve(app.getPath('userData')),path.resolve(profile));
 assert.ok(!privateMode.current&&!privateMode.busy);
 const shell=win.webContents,js=expression=>shell.executeJavaScript(expression),bank=desktopService.bank;
 const until=waitFor;
 async function stage(phase,work){
  const started=Date.now();console.log('MOUSE_NATIVE_STAGE '+JSON.stringify({phase,event:'start'}));
  try{const value=await withDeadline(work,phase);console.log('MOUSE_NATIVE_STAGE '+JSON.stringify({phase,event:'done',elapsedMs:Date.now()-started}));return value;}
  catch(error){console.error('MOUSE_NATIVE_STAGE '+JSON.stringify({phase,event:error?.code==='MOUSE_NATIVE_PROOF_TIMEOUT'?'timeout':'failed',elapsedMs:Date.now()-started}));throw error;}
 }
 async function focus(wc,signal){
  app.focus({steal:true});win.show();win.focus();
  await until(()=>win.isFocused(),'window focus');signal?.throwIfAborted();wc.focus();await until(()=>wc.isFocused(),'contents focus');
 }
 const target=async selector=>until(async()=>{
  const hit=await js('('+nativeHitTarget.toString()+')(document.querySelector('+JSON.stringify(selector)+'))');
  return hit.ready&&{x:Math.round(hit.x),y:Math.round(hit.y)};
 },selector);
 await focus(shell);
 await until(()=>js('document.querySelector("#mouse-avatar-picker")?.open'),'guest avatar');
 const cancel=await target('#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="cancel"]');
 shell.sendInputEvent({type:'mouseMove',...cancel});
 for(const type of ['mouseDown','mouseUp'])shell.sendInputEvent({type,...cancel,button:'left',clickCount:1});
 await until(()=>js('!document.querySelector("#mouse-avatar-picker").open'),'dismiss avatar');
 if(['6.0.92','6.0.93','6.0.94'].includes(app.getVersion())){
  await require('./mouse-home-native-smoke.cjs')({app,win,browser,store,privateMode,homeAccess,trusted,homeAvailable,js,until,focus,target,stage});
 }else{
 const available=await js('MouseNative.homeAccess("available")');
 assert.equal(available.configured,false);
 if(['6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion())){
  if(['6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion())){
   const legacy=await js('MouseNative.homeAccess("orchestra",{op:"list"})');
   assert.equal(legacy.phase,'off');assert.equal(legacy.providers,undefined);assert.equal(legacy.chats,undefined);
   const hub=await js('MouseNative.homeAccess("hub-state")');
   assert.deepEqual(hub.activity,[]);assert.equal(hub.peer,null);
   // The panel is attached only when window 13 is actually opened below.
   assert.equal(await js('!!document.querySelector(".mouse-ai-strip")'),false);
  }else{
  // Verify that the packaged shell reaches the registry on its original IPC.
  // A provider in this fresh guest's list must not confer any window access.
  const registry=await js('MouseNative.homeAccess("orchestra",{op:"list"})');
  assert.equal(registry.enabled,true);
  assert.ok(Array.isArray(registry.providers)&&Array.isArray(registry.chats)&&Array.isArray(registry.windows));
  assert.ok(registry.providers.some(p=>p.origin==='https://chat.deepseek.com'&&p.name==='DeepSeek'&&
   p.custom===false&&p.blocked===false));
  assert.ok(!registry.chats.some(chat=>chat.active||chat.grant));
  }
  if(['6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion())){
   const fresh=await js('MouseNative.voiceHome("state")');
   assert.equal(fresh.enabled,false);assert.equal(fresh.phase,'off');
   assert.ok(await js('!!document.querySelector("#settings-voice-open") && !!document.querySelector("#mouse-voice-indicator[hidden]") && !document.querySelector("#voice-enable")?.checked'));
   console.log(app.getVersion()==='6.0.94'?'MOUSE_694_VOICE_OFF_OK':app.getVersion()==='6.0.93'?'MOUSE_693_VOICE_OFF_OK':app.getVersion()==='6.0.92'?'MOUSE_692_VOICE_OFF_OK':app.getVersion()==='6.0.91'?'MOUSE_691_VOICE_OFF_OK':app.getVersion()==='6.0.90'?'MOUSE_690_VOICE_OFF_OK':app.getVersion()==='6.0.89'?'MOUSE_689_VOICE_OFF_OK':app.getVersion()==='6.0.88'?'MOUSE_688_VOICE_OFF_OK':app.getVersion()==='6.0.87'?'MOUSE_687_VOICE_OFF_OK':app.getVersion()==='6.0.86'?'MOUSE_686_VOICE_OFF_OK':'MOUSE_685_VOICE_OFF_OK');
  }
  if(!['6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion()))console.log(app.getVersion()==='6.0.89'?'MOUSE_689_ORCHESTRA_OK':app.getVersion()==='6.0.88'?'MOUSE_688_ORCHESTRA_OK':app.getVersion()==='6.0.87'?'MOUSE_687_ORCHESTRA_OK':app.getVersion()==='6.0.86'?'MOUSE_686_ORCHESTRA_OK':app.getVersion()==='6.0.85'?'MOUSE_685_ORCHESTRA_OK':'MOUSE_684_ORCHESTRA_OK');
 }
 if(['6.0.69','6.0.70','6.0.71','6.0.72','6.0.73','6.0.74','6.0.75','6.0.76','6.0.77','6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion()))assert.equal(available.api,true);
 assert.equal(await js(`(()=>{
  const control=document.querySelector('#home-access-switch');
  return !control || (control.disabled && !control.checked && !!control.closest('[hidden]') && control.getClientRects().length===0);
 })()`),true);
 // This guest profile has no owner endpoint and no API key. Use actual
 // settings controls, never a real provider, to exercise local preference IPC.
 if(['6.0.75','6.0.76','6.0.77','6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion())){
  assert.equal(available.enabled,true);
  const hit=async selector=>{
   await focus(shell);
   await js('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"center",behavior:"instant"})');
   await sleep(120);
   const point=await target(selector);
   shell.sendInputEvent({type:'mouseMove',...point});
   for(const type of ['mouseDown','mouseUp'])shell.sendInputEvent({type,...point,button:'left',clickCount:1});
  };
  const wasOpen=await js('MouseTest.model.aiOpen');
  await js('MouseTest.settingsUI.open().then(()=>true)');
  await until(()=>js('document.querySelector("#settings-home-switch")?.checked&&MouseTest.settingsUI.isOpen()'),'Home setting on Overview');
  await hit('#settings-home-switch');
  await until(()=>js('MouseTest.model.homeAccessEnabled===false&&!document.querySelector("#settings-home-switch").disabled'),'Home off');
  assert.equal((await store.get('mouseHomeEnabled')).mouseHomeEnabled,false);
  assert.equal((await js('MouseNative.homeAccess("available")')).enabled,false);
  await hit('#settings-home-switch');
  await until(()=>js('MouseTest.model.homeAccessEnabled===true&&MouseTest.model.aiOpen&&!MouseTest.settingsUI.isOpen()&&document.querySelector("#home-access-api-open")?.getClientRects().length>0'),'Open Home on a fresh profile');
  assert.equal((await store.get('mouseHomeEnabled')).mouseHomeEnabled,true);
  if(['6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion())){
   assert.equal(await js('MouseTest.model.aiOpen===true && document.querySelectorAll("#home-access").length===1 && document.querySelectorAll("#home-access-toggle").length===1 && document.querySelector("#home-access-toggle").getClientRects().length>0 && document.querySelector("#home-access-toggle").getAttribute("aria-expanded")==="true" && !document.querySelector(".mouse-ai-strip")'),true);
   if(['6.0.92','6.0.93','6.0.94'].includes(app.getVersion())){
    assert.equal(await js('!!document.querySelector("#home-access-head > #home-access-switch") && !!document.querySelector("#home-access-head > #home-access-toggle #home-access-label") && document.querySelector("#home-access-toggle").getAttribute("aria-controls")==="home-access-hub" && !document.querySelector("#home-access-heading") && !document.querySelector("#home-access-access-choice")'),true);
   }else{
    assert.equal(await js('/^(Оркестрация|Orchestration)$/.test(document.querySelector("#home-access-heading").textContent)'),true);
   }
   console.log(app.getVersion()==='6.0.93'?'MOUSE_693_WINDOW13_OK':app.getVersion()==='6.0.92'?'MOUSE_692_WINDOW13_OK':app.getVersion()==='6.0.91'?'MOUSE_691_WINDOW13_OK':'MOUSE_690_WINDOW13_OK');
  }
  const idle=await js('MouseNative.homeAccess("state",{})');
  assert.equal(idle.phase,'off');
  assert.equal(await js('document.querySelector("#home-access-api-key").value'), '');
  if(['6.0.76','6.0.77','6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion())){
   // The provider constructor is local and lazy. No calls to askAPI, no
   // real keys or account. Check the installed renderer -> IPC -> lease
   // and its revocation in this isolated, disposable profile.
   await js('MouseFlush().then(()=>true)');
   if(['6.0.77','6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion())){
    await hit('#home-access-plan-open');
    await until(()=>js('document.querySelector("#home-access-plan-login")?.getClientRects().length && document.querySelector("#home-access-plan-working")?.getClientRects().length && /системный браузер|system browser/i.test(document.querySelector("#home-access-plan-working").textContent)'),'show system browser notice before optional ChatGPT sign-in');
    assert.equal(await js('document.querySelector("#home-access-plan-switch").disabled && document.querySelector("#home-access-api-key").hidden && document.querySelector("#home-access-plan-login").textContent.length>0'),true);
    assert.equal((await js('MouseNative.homeAccess("state",{})')).phase,'off');
    await hit('#home-access-api-back');
    await until(()=>js('document.querySelector("#home-access-api-open")?.getClientRects().length'),'return to available chats');
    console.log(app.getVersion()==='6.0.94'?'MOUSE_694_LOCAL_PLAN_OK':app.getVersion()==='6.0.93'?'MOUSE_693_LOCAL_PLAN_OK':app.getVersion()==='6.0.92'?'MOUSE_692_LOCAL_PLAN_OK':app.getVersion()==='6.0.91'?'MOUSE_691_LOCAL_PLAN_OK':app.getVersion()==='6.0.90'?'MOUSE_690_LOCAL_PLAN_OK':app.getVersion()==='6.0.89'?'MOUSE_689_LOCAL_PLAN_OK':app.getVersion()==='6.0.88'?'MOUSE_688_LOCAL_PLAN_OK':app.getVersion()==='6.0.87'?'MOUSE_687_LOCAL_PLAN_OK':app.getVersion()==='6.0.86'?'MOUSE_686_LOCAL_PLAN_OK':app.getVersion()==='6.0.85'?'MOUSE_685_LOCAL_PLAN_OK':app.getVersion()==='6.0.84'?'MOUSE_684_LOCAL_PLAN_OK':app.getVersion()==='6.0.83'?'MOUSE_683_LOCAL_PLAN_OK':app.getVersion()==='6.0.82'?'MOUSE_682_LOCAL_PLAN_OK':app.getVersion()==='6.0.81'?'MOUSE_681_LOCAL_PLAN_OK':app.getVersion()==='6.0.80'?'MOUSE_680_LOCAL_PLAN_OK':app.getVersion()==='6.0.79'?'MOUSE_679_LOCAL_PLAN_OK':app.getVersion()==='6.0.78'?'MOUSE_678_LOCAL_PLAN_OK':'MOUSE_677_LOCAL_PLAN_OK');
   }
   await hit('#home-access-api-open');
   await until(()=>js('!document.querySelector("#home-access-control").disabled && document.querySelector("#home-access-control").getClientRects().length>0'),'control on fresh API panel');
   assert.equal(await js('document.querySelector("#home-access-session").checked'),false);
   await hit('#home-access-control');
   await until(()=>js('!document.querySelector("#home-access-session").disabled'),'session consent available');
   await hit('#home-access-session');
   await until(()=>js('document.querySelector("#home-access-session").checked && document.querySelector("#home-access-timed-choice").hidden'),'session mode');
   assert.equal(await js('document.querySelector("#home-access-control-note").hidden'),false);
   assert.equal(await js('document.querySelector("#home-access-minutes").disabled'),false);
   await js('(()=>{const k=document.querySelector("#home-access-api-key"); k.value="fixture-no-api-request"; k.dispatchEvent(new Event("input",{bubbles:true}));return true;})()');
   await hit('#home-access-api-connect');
   await until(async()=>{
    const state=await js('MouseNative.homeAccess("state",{})');
    return state.phase==='connected'&&state.api===true&&state.control===true&&state.mode==='session'&&state.expiresAt>Date.now()&&state.actions===0;
   },'installed session grant');
   assert.equal(await js('document.querySelector("#home-access-api-key").value'),'');
   if(['6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion())){
    const original=await js('MouseNative.homeAccess("state",{})');
    if(['6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion())){
     await until(()=>js('document.querySelector("#home-access-permissions")?.getClientRects().length>0 && document.querySelector("#home-access-permissions-rows")?.children.length>=4 && document.querySelector("#home-access-switch")?.checked'),'inspect live permissions in orchestration');
     await hit('#home-access-toggle');
     await until(()=>js('document.querySelector("#home-access-hub")?.hidden'),'collapse orchestration');
     await hit('#home-access-toggle');
     await until(()=>js('!document.querySelector("#home-access-hub")?.hidden && document.querySelector("#home-access-permissions")?.getClientRects().length>0'),'reopen live permissions in orchestration');
    }else{
    await hit('#home-access-toggle');
    await until(()=>js('document.querySelector("#home-access-permissions")?.getClientRects().length>0 && document.querySelector("#home-access-permissions-rows")?.children.length>=4 && document.querySelector("#home-access-switch")?.checked'),'inspect a live permission sheet');
    await hit('#home-access-toggle');
    await until(()=>js('document.querySelector("#home-access-options")?.hidden'),'collapse live permission sheet');
    }
    const after=await js('MouseNative.homeAccess("state",{})');
    assert.equal(after.phase,'connected');assert.equal(after.expiresAt,original.expiresAt);
    assert.equal(after.mode,original.mode);assert.equal(after.scope,original.scope);
    console.log(app.getVersion()==='6.0.94'?'MOUSE_694_PERMISSIONS_OK':app.getVersion()==='6.0.93'?'MOUSE_693_PERMISSIONS_OK':app.getVersion()==='6.0.92'?'MOUSE_692_PERMISSIONS_OK':app.getVersion()==='6.0.91'?'MOUSE_691_PERMISSIONS_OK':app.getVersion()==='6.0.90'?'MOUSE_690_PERMISSIONS_OK':app.getVersion()==='6.0.89'?'MOUSE_689_PERMISSIONS_OK':app.getVersion()==='6.0.88'?'MOUSE_688_PERMISSIONS_OK':app.getVersion()==='6.0.87'?'MOUSE_687_PERMISSIONS_OK':app.getVersion()==='6.0.86'?'MOUSE_686_PERMISSIONS_OK':app.getVersion()==='6.0.85'?'MOUSE_685_PERMISSIONS_OK':app.getVersion()==='6.0.84'?'MOUSE_684_PERMISSIONS_OK':app.getVersion()==='6.0.83'?'MOUSE_683_PERMISSIONS_OK':app.getVersion()==='6.0.82'?'MOUSE_682_PERMISSIONS_OK':app.getVersion()==='6.0.81'?'MOUSE_681_PERMISSIONS_OK':app.getVersion()==='6.0.80'?'MOUSE_680_PERMISSIONS_OK':app.getVersion()==='6.0.79'?'MOUSE_679_PERMISSIONS_OK':'MOUSE_678_PERMISSIONS_OK');
   }
   await hit('#home-access-stop');
   await until(async()=> (await js('MouseNative.homeAccess("state",{})')).phase==='off' &&
    await js('!document.querySelector("#home-access-session").checked && !document.querySelector("#home-access-control").checked'),'session cleared on Stop');
   console.log(app.getVersion()==='6.0.94'?'MOUSE_694_SESSION_CONSENT_OK':app.getVersion()==='6.0.93'?'MOUSE_693_SESSION_CONSENT_OK':app.getVersion()==='6.0.92'?'MOUSE_692_SESSION_CONSENT_OK':app.getVersion()==='6.0.91'?'MOUSE_691_SESSION_CONSENT_OK':app.getVersion()==='6.0.90'?'MOUSE_690_SESSION_CONSENT_OK':app.getVersion()==='6.0.89'?'MOUSE_689_SESSION_CONSENT_OK':app.getVersion()==='6.0.88'?'MOUSE_688_SESSION_CONSENT_OK':app.getVersion()==='6.0.87'?'MOUSE_687_SESSION_CONSENT_OK':app.getVersion()==='6.0.86'?'MOUSE_686_SESSION_CONSENT_OK':app.getVersion()==='6.0.85'?'MOUSE_685_SESSION_CONSENT_OK':app.getVersion()==='6.0.84'?'MOUSE_684_SESSION_CONSENT_OK':app.getVersion()==='6.0.83'?'MOUSE_683_SESSION_CONSENT_OK':app.getVersion()==='6.0.82'?'MOUSE_682_SESSION_CONSENT_OK':app.getVersion()==='6.0.81'?'MOUSE_681_SESSION_CONSENT_OK':app.getVersion()==='6.0.80'?'MOUSE_680_SESSION_CONSENT_OK':app.getVersion()==='6.0.79'?'MOUSE_679_SESSION_CONSENT_OK':app.getVersion()==='6.0.78'?'MOUSE_678_SESSION_CONSENT_OK':app.getVersion()==='6.0.77'?'MOUSE_677_SESSION_CONSENT_OK':'MOUSE_676_SESSION_CONSENT_OK');
  }
  if(!wasOpen)await js('Promise.resolve(MouseTest.action("ai")).then(()=>true)');
  await js('MouseFlush().then(()=>true)');
 }
 }
 if(['6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion())){
  // Verify the real non-interactive overlay on a clean test surface. No
  // production sites, external connection, injected controls or live access.
  const electron=require('electron'), abort=new AbortController();
  const subject={id:'test',visible:true,view:{webContents:shell},bounds:{x:10,y:10,width:330,height:230}};
  const cue=require('./mouse-home-indicator.cjs').createIndicator({electron,win,browser:{tabs:new Map([[subject.id,subject]])},signal:abort.signal});
  const others=new Set(win.getChildWindows());
  try{
   await stage('mascot-focus',signal=>focus(shell,signal));
   assert.equal(cue(subject.id,()=>true),true);
   const layer=await stage('mascot-visible',()=>until(()=>win.getChildWindows().find(w=>!others.has(w)&&w.isVisible()),'visible mascot panel'));
   assert.ok(win.isFocused());assert.equal(layer.isFocused(),false);
   await stage('mascot-painted',()=>until(async()=>!layer.isDestroyed()&&layer.webContents.executeJavaScript('(()=>{const c=document.querySelector("canvas");return !!c&&c.getContext("2d").getImageData(0,0,c.width,c.height).data.some(v=>v>0);})()'),'paint the first mascot frame'));
   assert.equal(cue(subject.id,()=>true),false);
   abort.abort();
   await stage('mascot-revoked',()=>until(()=>layer.isDestroyed(),'cancel mascot on revoke'));
   console.log(app.getVersion()==='6.0.94'?'MOUSE_694_MASCOT_OK':app.getVersion()==='6.0.93'?'MOUSE_693_MASCOT_OK':app.getVersion()==='6.0.92'?'MOUSE_692_MASCOT_OK':app.getVersion()==='6.0.91'?'MOUSE_691_MASCOT_OK':app.getVersion()==='6.0.90'?'MOUSE_690_MASCOT_OK':app.getVersion()==='6.0.89'?'MOUSE_689_MASCOT_OK':app.getVersion()==='6.0.88'?'MOUSE_688_MASCOT_OK':app.getVersion()==='6.0.87'?'MOUSE_687_MASCOT_OK':app.getVersion()==='6.0.86'?'MOUSE_686_MASCOT_OK':app.getVersion()==='6.0.85'?'MOUSE_685_MASCOT_OK':app.getVersion()==='6.0.84'?'MOUSE_684_MASCOT_OK':app.getVersion()==='6.0.83'?'MOUSE_683_MASCOT_OK':app.getVersion()==='6.0.82'?'MOUSE_682_MASCOT_OK':app.getVersion()==='6.0.81'?'MOUSE_681_MASCOT_OK':app.getVersion()==='6.0.80'?'MOUSE_680_MASCOT_OK':app.getVersion()==='6.0.79'?'MOUSE_679_MASCOT_OK':'MOUSE_678_MASCOT_OK');
  }finally{abort.abort();}
 }
 // Exercise two populated grids. Use the same local origin, positioned
 // hit regions, and native view measurements as the installed Mac65 proof.
 process.chdir(profile);
  const {createFixture,pageHTML,recordFixtureResponse}=require('./mouse-631-smoke-helpers.cjs');
 const fixture=await createFixture({app,win,browser,store},'668-gestures',125000);
  const loadRequests=new Map();
 const server=require('node:http').createServer((request,response)=>{
  const match=/^\/page\/(\d+)\/$/.exec(request.url||'');
  if(!match){response.writeHead(404);response.end();return;}
   const number=Number(match[1]);
   if(number>=1&&number<=8){let receipt=loadRequests.get(number);if(!receipt){receipt={};loadRequests.set(number,receipt);}recordFixtureResponse(receipt,response);}
  response.setHeader('Content-Type','text/html; charset=utf-8');
  response.setHeader('Cache-Control','no-store');
  response.end(pageHTML(Number(match[1])).replace('</body>',
   '<div id="gesture-pad" style="position:fixed;left:20px;top:94px;width:160px;height:70px;background:#d9e8df">Owned scroll target</div>'+
   '<script>window.mouse668Wheels=[];addEventListener("wheel",function(e){window.mouse668Wheels.push([e.isTrusted,e.deltaX,e.deltaY,e.target.id])},{capture:true,passive:true})</script></body>'));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const baseURL='http://127.0.0.1:'+server.address().port,rooms=[],pages=[];
 for(let index=0;index<2;index++){
  await js("MouseTest.switchDesktop('',true)");
  await until(()=>js('!MouseTest.model.switching'),'new room');
  rooms.push(bank.active);
  const group=[];
  for(let i=0;i<4;i++){
    const number=pages.length+1,record=await fixture.open(baseURL+'/page/'+number+'/',number,{diagnostics:{requests:()=>loadRequests.get(number)||{}}});
   pages.push(record);group.push(record);
  }
  await fixture.setLayout(group);
  await js('MouseNative.desktops("previews",{preferences:MouseTest.prefs()}).then(()=>true)');
 }
 const [origin,next]=rooms;
 assert.equal(bank.items.findIndex(item=>item.id===next)-bank.items.findIndex(item=>item.id===origin),1);
 await fixture.switchDesk(origin);await fixture.frame();
 await js('MouseTest.setTheme("light")');await js('MouseFlush().then(()=>true)');await fixture.frame();
 const opened=pages[0],tab=opened.page,wc=tab.view.webContents,url=wc.getURL();
 const live=async()=>until(()=>tab.visible&&tab.view.getVisible()&&wc.getURL()===url&&!wc.isLoadingMainFrame()&&wc.executeJavaScript('!!document.querySelector("#gesture-pad")'),'visible live page');
 await live();
 await js('window.mouse668Wheels=[];window.addEventListener("wheel",e=>window.mouse668Wheels.push([e.isTrusted,e.deltaX,e.deltaY,e.target.id]),{capture:true,passive:true});true');
 const sent=[],send=shell.send;
 shell.send=function(channel,...args){if(channel===EVENT)sent.push(args[0]);return send.call(this,channel,...args);};
 const native=require('./mouse-native-menu.node');
 const observe=async (contents,selector,axis,direction,expected,kind)=>{
  await focus(contents);
  const read=script=>contents.executeJavaScript(script);
  await read('window.mouse668Wheels.length=0');
  await until(()=>read('document.hasFocus()'),'focused '+kind);
  async function place(){
   const hit=await read('('+nativeHitTarget.toString()+')(document.querySelector('+JSON.stringify(selector)+'))');
   if(!hit.ready||!contents.isFocused()||!win.isFocused())return null;
   const base=win.getContentBounds(),zoom=contents.getZoomFactor(),page=contents===wc;
   if(page&&(!tab.visible||!tab.view.getVisible()||tab.clipView?.getVisible()===false||!win.contentView.children.includes(tab.clipView||tab.view)))return null;
   const rect=page?tab.view.getBounds():null,clip=page?tab.clipView?.getBounds():null;
   return {x:Math.round(base.x+(rect?.x||0)+(clip?.x||0)+hit.x*zoom),y:Math.round(base.y+(rect?.y||0)+(clip?.y||0)+hit.y*zoom)};
  }
  let last=null;
  const point=await until(async()=>{
   const previous=last;last=await place();
   return last&&previous&&last.x===previous.x&&last.y===previous.y&&last;
  },'stable hit '+kind);
  let route=0;
  async function post(value,phase,calibration=false){
   const before=native.wheelState();assert.ok(before.attached);
   const sendWheel=()=>native.testScroll(point.x,point.y,axis==='x'?value:0,axis==='y'?value:0,phase,'none',route);
   assert.equal(sendWheel(),true);
   // WindowServer may drop the first calibration tick on a fresh runner.
   // Never repeat an observed event or a real movement. Keep the same live
   // hit, focus and native phase checks and require a trusted renderer wheel.
   if(calibration)for(let attempt=1;attempt<=2;attempt++){
    for(let i=0;i<40&&native.wheelState().serial===before.serial;i++)await sleep(30);
    if(native.wheelState().serial!==before.serial)break;
    assert.equal(sent.length,count);
    assert.equal(await read('window.mouse668Wheels.length'),0);
    assert.equal(await js('window.mouse668Wheels.length'),0);
    assert.deepEqual(await place(),point);
    if(native.wheelState().serial!==before.serial)break;
    route=attempt;console.log('MAC88_REFOCUS_CALIBRATION',kind,attempt);
    await focus(contents);await sleep(200);
    assert.deepEqual(await place(),point);
    if(native.wheelState().serial!==before.serial)break;
    assert.equal(sendWheel(),true);
   }
   const ack=await until(()=>{const state=native.wheelState();return state.serial>before.serial&&state;},'AppKit '+kind+' '+phase);
   assert.equal(ack.phase,phase);
   console.log('MAC68_APPKIT',kind,phase,ack.serial,point.x,point.y);
  }
  await sleep(500);const count=sent.length;
  console.log('MAC68_BEFORE',kind,JSON.stringify({shellLast:win.contentView.children.at(-1)===win.mouseShellView,views:win.contentView.children.filter(c=>c.getVisible()).length,focused:contents.isFocused(),target:point,active:bank.active}));
  await post(2,axis==='x'?'began':'none',true);
  await sleep(100);
  console.log('MAC68_DELIVERY',kind,JSON.stringify({shell:await js('window.mouse668Wheels.slice(-3)'),target:await read('window.mouse668Wheels.slice(-3)'),events:sent.length}));
  const sample=await until(async()=>(await read('window.mouse668Wheels.slice()')).find(e=>e[0]&&e[axis==='x'?1:2]),'trusted calibration '+kind);
  const delta=sample[axis==='x'?1:2],sign=Math.sign(delta);assert.ok(sample[0]&&sign);
  if(axis==='x')await post(0,'ended');
  await sleep(500);assert.equal(sent.length,count);
  assert.equal(await js('document.querySelector("#desktop-gesture-peek")===null&&!document.body.dataset.desktopGestureHeld'),true);
  assert.deepEqual(await place(),point);
  const units=Math.ceil((axis==='x'?64:82)*2/Math.abs(delta));
  assert.ok(units>0&&units<=256);
  const step=units*sign*direction;
  await post(step,axis==='x'?'began':'none');
  if(axis==='x'){
   await until(()=>read('mouse668Wheels.some(e=>e[0]&&Math.abs(e[1])>3)'),'first real movement '+kind);
   assert.equal(sent.length,count);
   await post(step,'changed');
   await post(0,'ended');
  }
  await until(()=>sent.length>count,'request '+kind);
  const packet=sent[count];assert.equal(packet.to,expected);assert.equal(packet.direction,direction>0?'left':'right');
  const isReturn=kind==='single';
  assert.equal(!!packet.returnToGrid,isReturn);
  await until(async()=>bank.active===expected&&await js('(()=>{const d=MouseTest.desktopUI.gesture.diagnostics();return !d.running&&!MouseTest.model.switching&&MouseTest.model.desktopId==='+JSON.stringify(expected)+'&&d.lastResult?.id==='+JSON.stringify(packet.id)+'&&d.lastResult.'+(isReturn?'returnedToGrid':'completed')+'===true})()'),'committed '+kind);
  await sleep(350);assert.equal(sent.length,count+1);
  assert.ok(await read('mouse668Wheels.length>1&&mouse668Wheels.every(event=>event[0])'));
  console.log('MAC68_ROOM',kind,packet.source,packet.from,packet.to);
 };
 try{
  await observe(wc,'#gesture-pad','x',1,next,'page');
  await observe(shell,'#desktops-button','y',-1,origin,'button');
  await live();assert.equal(browser.tabs.get(opened.id).view.webContents,wc);
  await js('MouseTest.showClassic('+JSON.stringify(opened.id)+').then(()=>MouseTest.desktopUI.gesture.sync())');await fixture.frame();
  await until(()=>js('!!MouseTest.model.classicTabId'),'classic');
  await live();await observe(wc,'#gesture-pad','x',-1,origin,'single');
  assert.equal(await js('!!MouseTest.model.classicTabId'),false);
  await focus(shell);await js('MouseTest.desktopUI.open().then(()=>true)');
  await until(()=>js('MouseTest.desktopUI.isOpen&&MouseTest.desktopUI.motion.isSettled'),'open picker');
  await observe(shell,'#desktop-tray .desktop-list','y',1,next,'home');
  assert.equal(await js('MouseTest.desktopUI.isOpen'),true);
  assert.deepEqual(sent.map(row=>row.source),['trusted-wheel','trusted-wheel','trusted-wheel','nora-wheel']);
  assert.equal(wc.isDestroyed(),false);
  assert.equal(wc.getURL(),url);
  if(['6.0.70','6.0.71','6.0.72','6.0.73','6.0.74','6.0.75','6.0.76','6.0.77','6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion())){
   // Local pages in the isolated test profile. Use the same side panel,
   // navigation history and room switch as normal UI actions.
   await js('MouseTest.desktopUI.close({immediate:true}).then(()=>true)');
   await fixture.frame();
   await js('MouseFlush().then(()=>true)');
   const before=rooms.map(room=>({...bank.items.find(item=>item.id===room).layout.slots}));
   const sideURL=baseURL+'/page/9/',previewURL=baseURL+'/page/10/';
   const sideId=await js('MouseTest.openAI('+JSON.stringify(sideURL)+').then(()=>MouseTest.model.aiId)');
   const sideTab=browser.get(sideId),side=sideTab.view.webContents;
   await until(()=>sideTab.visible&&side.getURL()===sideURL&&!side.isLoadingMainFrame()&&side.executeJavaScript('!!document.querySelector("#field")'),'first panel page');
   const marker=await side.executeJavaScript(`(()=>{
    history.pushState({chat:70},'','#room-proof');
    document.querySelector('#field').value='draft-70';
    window.panelIdentity=crypto.randomUUID();
    return [window.panelIdentity,performance.timeOrigin,history.length];
   })()`);
   const {id:previewId}=await js('MouseNative.browser("open",'+JSON.stringify({url:previewURL,lane:'side',previewOf:sideId})+')');
   const preview=browser.get(previewId).view.webContents;
   await until(()=>preview.getURL()===previewURL&&!preview.isLoadingMainFrame(),'side preview page');
   await js('MouseTest.applySide();MouseTest.requestLayout();MouseFlush().then(()=>true)');
   for(const room of [origin,next]){
    await fixture.switchDesk(room);
    await fixture.frame();
    assert.equal(bank.members[sideId],room);
    assert.equal(bank.members[previewId],room);
    assert.equal(browser.get(sideId).view.webContents,side);
    assert.equal(browser.get(previewId).view.webContents,preview);
    assert.equal(side.getURL(),sideURL+'#room-proof');
    assert.equal(preview.getURL(),previewURL);
    assert.deepEqual(Array.from(await side.executeJavaScript('[window.panelIdentity,performance.timeOrigin,history.length,history.state.chat,document.querySelector("#field").value]')),[...marker,70,'draft-70']);
    await until(async()=>sideTab.visible&&sideTab.view.getVisible()&&await js('document.querySelector("#ai-address-input")?.value')===sideURL+'#room-proof','live panel address');
    assert.equal(await js('document.querySelector("#ai-address-input").getBoundingClientRect().width>35'),true);
    assert.deepEqual(Array.from(await js('[MouseTest.model.aiOpen,MouseTest.model.aiId,MouseTest.model.aiPreviewId]')),[true,sideId,previewId]);
    assert.deepEqual(rooms.map(id=>({...bank.items.find(item=>item.id===id).layout.slots})),before);
   }
   console.log(app.getVersion()==='6.0.94'?'MOUSE_694_PANEL_OK':app.getVersion()==='6.0.93'?'MOUSE_693_PANEL_OK':app.getVersion()==='6.0.92'?'MOUSE_692_PANEL_OK':app.getVersion()==='6.0.91'?'MOUSE_691_PANEL_OK':app.getVersion()==='6.0.90'?'MOUSE_690_PANEL_OK':app.getVersion()==='6.0.89'?'MOUSE_689_PANEL_OK':app.getVersion()==='6.0.88'?'MOUSE_688_PANEL_OK':app.getVersion()==='6.0.87'?'MOUSE_687_PANEL_OK':app.getVersion()==='6.0.86'?'MOUSE_686_PANEL_OK':app.getVersion()==='6.0.85'?'MOUSE_685_PANEL_OK':app.getVersion()==='6.0.84'?'MOUSE_684_PANEL_OK':app.getVersion()==='6.0.83'?'MOUSE_683_PANEL_OK':app.getVersion()==='6.0.82'?'MOUSE_682_PANEL_OK':app.getVersion()==='6.0.81'?'MOUSE_681_PANEL_OK':app.getVersion()==='6.0.80'?'MOUSE_680_PANEL_OK':app.getVersion()==='6.0.79'?'MOUSE_679_PANEL_OK':app.getVersion()==='6.0.78'?'MOUSE_678_PANEL_OK':app.getVersion()==='6.0.77'?'MOUSE_677_PANEL_OK':app.getVersion()==='6.0.76'?'MOUSE_676_PANEL_OK':app.getVersion()==='6.0.75'?'MOUSE_675_PANEL_OK':app.getVersion()==='6.0.74'?'MOUSE_674_PANEL_OK':app.getVersion()==='6.0.73'?'MOUSE_673_PANEL_OK':app.getVersion()==='6.0.72'?'MOUSE_672_PANEL_OK':app.getVersion()==='6.0.71'?'MOUSE_671_PANEL_OK':'MOUSE_670_PANEL_OK');
   if(['6.0.71','6.0.72','6.0.73','6.0.74','6.0.75','6.0.76','6.0.77','6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion())){
    // Inspect status only. The smoke test must never start recording or request access.
    assert.ok(['granted','denied','not-determined','restricted','unknown'].includes(browser.mouseMicrophone?.status?.()));
    // Only the local, disposable page from this fixture can receive the probe.
    // Exercise the installed isolated-world send and echo path without any provider.
    const peer={wc:side,url:sideURL+'#room-proof'};
    const valid=()=>!side.isDestroyed()&&side.getURL()===peer.url&&sideTab.visible;
    assert.ok(valid());
    side.focus();
    await side.executeJavaScript(`(()=>{
     const pane=document.createElement('section');
     pane.style.cssText='position:fixed;inset:0;background:white;color:black;z-index:10000';
     pane.innerHTML='<textarea id="prompt-textarea" style="width:60px;height:32px"></textarea><button type="button" data-testid="send-button">Send</button><p data-message-author-role="assistant">stale</p>';
     const input=pane.querySelector('textarea');
     pane.querySelector('button').addEventListener('click',()=>{
      const answer=input.value==='mouse-probe-71'?
       'mouse-reply-'+Array.from(crypto.getRandomValues(new Uint8Array(14)),x=>String.fromCharCode(97+x%26)).join(''):'received-'+input.value;
      for(const [role,text] of [['user',input.value],['assistant',answer]]){
       const p=document.createElement('p');p.dataset.messageAuthorRole=role;p.textContent=text;pane.append(p);
      }
      input.value='';
     });
     document.body.append(pane);return true;
    })()`);
    await until(()=>side.executeJavaScript('document.getElementById("prompt-textarea")?.getBoundingClientRect().height>0'),'local chat layout');
    const {exchange,execute}=require('./mouse-home-dialogue.cjs');
    const sessionId=require('node:crypto').randomUUID();
    const binding={sessionId,until:Infinity};
    assert.equal(await execute(peer,'ready',binding),true);
    let echoes=0;
    const result=await exchange({peer,sessionId,text:'mouse-probe-71',valid,until:Date.now()+15000,echo:()=>{echoes++;}});
    assert.match(result?.answer||'',/^mouse-reply-[a-z]{14}$/,typeof result==='string'?result:undefined);
    assert.equal(result.answer,await side.executeJavaScript('Array.from(document.querySelectorAll("[data-message-author-role=assistant]")).at(-1).textContent'));
    assert.equal(echoes,1);
    assert.equal(await side.executeJavaScript('document.querySelectorAll("[data-message-author-role=user]").length'),1);
    if(['6.0.73','6.0.74','6.0.75','6.0.76','6.0.77','6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion())){
     // The second probe depends on the previous observable answer. The
     // earlier DOM blocks must never acknowledge a new submission.
     assert.equal(await execute(peer,'check',binding),true);
     const second=await exchange({peer,sessionId,text:'follow-'+result.answer,valid,until:Date.now()+15000,echo:()=>{echoes++;}});
     assert.equal(second?.answer,'received-follow-'+result.answer,typeof second==='string'?second:undefined);
     assert.equal(echoes,2);
     assert.deepEqual(Array.from(await side.executeJavaScript('Array.from(document.querySelectorAll("[data-message-author-role=user]"),n=>n.textContent)')),['mouse-probe-71','follow-'+result.answer]);
     assert.equal(await execute(peer,'release',binding),true);
     assert.equal(await execute(peer,'check',binding),false);
     console.log(app.getVersion()==='6.0.94'?'MOUSE_694_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.93'?'MOUSE_693_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.92'?'MOUSE_692_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.91'?'MOUSE_691_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.90'?'MOUSE_690_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.89'?'MOUSE_689_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.88'?'MOUSE_688_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.87'?'MOUSE_687_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.86'?'MOUSE_686_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.85'?'MOUSE_685_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.84'?'MOUSE_684_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.83'?'MOUSE_683_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.82'?'MOUSE_682_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.81'?'MOUSE_681_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.80'?'MOUSE_680_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.79'?'MOUSE_679_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.78'?'MOUSE_678_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.77'?'MOUSE_677_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.76'?'MOUSE_676_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.75'?'MOUSE_675_LOCAL_DIALOGUE_OK':app.getVersion()==='6.0.74'?'MOUSE_674_LOCAL_DIALOGUE_OK':'MOUSE_673_LOCAL_DIALOGUE_OK');
    }else console.log(app.getVersion()==='6.0.72'?'MOUSE_672_LOCAL_DIALOGUE_OK':'MOUSE_671_LOCAL_DIALOGUE_OK');
   }
  }
  if(['6.0.74','6.0.75','6.0.76','6.0.77','6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion())){
   shell.send=send;
   const click=async selector=>{
    await focus(shell);
    const point=await target(selector);
    shell.sendInputEvent({type:'mouseMove',...point});
    for(const type of ['mouseDown','mouseUp'])shell.sendInputEvent({type,...point,button:'left',clickCount:1});
   };
   // Exercise both entry points and both exits on the actual four live pages.
   // Do not use the renderer's direct view-changing test hooks for these clicks.
   const group=pages.filter(record=>record.desk===bank.active);
   assert.equal(group.length,4);
   const identities=await Promise.all(group.map(record=>fixture.identity(record)));
   const layout=()=>js('({room:MouseTest.model.desktopId,tree:MouseTest.model.tree,slots:MouseTest.model.slots})');
   const grid=await layout(),paneFocus=privateMode.paneFocus;
   const label=await js('MouseTest.model.locale==="en"')?'Windows':'К окнам';
   const visible=record=>record.page.visible&&record.page.view.getVisible();
   const restored=()=>until(()=>!win.isFullScreen()&&!paneFocus.active&&!paneFocus.returnState&&group.every(visible)&&
    js('!MouseTest.model.classicTabId&&!MouseTest.model.focusPane&&document.querySelector("#return-to-grid").hidden&&document.querySelectorAll("#stage .pane").length===4'),'same four-pane grid');
   await restored();
   for(const [index,fromTab,byButton] of [[0,true,true],[1,false,true],[2,true,false],[3,false,false]]){
    const page=group[index],pane=Object.keys(grid.slots).find(id=>grid.slots[id]===page.id);
    assert.ok(pane);
    const enter=fromTab?'#tabstrip .tab-item[data-tab="'+page.id+'"] .tab-title':
     '#stage .pane[data-pane="'+pane+'"] [data-pane-action="fullscreen"]';
    let entered=false;
    const didEnter=()=>{entered=true;};
    win.on('enter-full-screen',didEnter);
    try{
     await click(enter);
     await until(()=>visible(page)&&group.filter(visible).length===1&&
      js('document.querySelectorAll("#stage .pane").length===1&&!document.querySelector("#return-to-grid").hidden'),'single page via '+enter);
     // If the presentation used AppKit fullscreen, wait for its animation.
     await fixture.frame();
     await until(()=>!paneFocus.active||entered,'single page native transition');
     assert.equal(await js('document.querySelector("#return-to-grid span").textContent.trim()'),label);
     assert.equal(await js('MouseTest.model.classicTabId'),page.id);
     assert.equal(await js(`document.querySelector('#stage .pane [data-pane-action="fullscreen"]').getAttribute("aria-pressed")`),'true');
     await target('#return-to-grid');
     await click(byButton?'#return-to-grid':'#stage .pane [data-pane-action="fullscreen"]');
     await restored();
    }finally{win.removeListener('enter-full-screen',didEnter);}
    await fixture.frame();
    assert.deepEqual(await layout(),grid);
    assert.equal(bank.active,grid.room);
    const after=await Promise.all(group.map(record=>fixture.identity(record)));
    after.forEach((now,i)=>fixture.assertIdentity(identities[i],now));
   }
   console.log(app.getVersion()==='6.0.94'?'MOUSE_694_GRID_OK':app.getVersion()==='6.0.93'?'MOUSE_693_GRID_OK':app.getVersion()==='6.0.92'?'MOUSE_692_GRID_OK':app.getVersion()==='6.0.91'?'MOUSE_691_GRID_OK':app.getVersion()==='6.0.90'?'MOUSE_690_GRID_OK':app.getVersion()==='6.0.89'?'MOUSE_689_GRID_OK':app.getVersion()==='6.0.88'?'MOUSE_688_GRID_OK':app.getVersion()==='6.0.87'?'MOUSE_687_GRID_OK':app.getVersion()==='6.0.86'?'MOUSE_686_GRID_OK':app.getVersion()==='6.0.85'?'MOUSE_685_GRID_OK':app.getVersion()==='6.0.84'?'MOUSE_684_GRID_OK':app.getVersion()==='6.0.83'?'MOUSE_683_GRID_OK':app.getVersion()==='6.0.82'?'MOUSE_682_GRID_OK':app.getVersion()==='6.0.81'?'MOUSE_681_GRID_OK':app.getVersion()==='6.0.80'?'MOUSE_680_GRID_OK':app.getVersion()==='6.0.79'?'MOUSE_679_GRID_OK':app.getVersion()==='6.0.78'?'MOUSE_678_GRID_OK':app.getVersion()==='6.0.77'?'MOUSE_677_GRID_OK':app.getVersion()==='6.0.76'?'MOUSE_676_GRID_OK':app.getVersion()==='6.0.75'?'MOUSE_675_GRID_OK':'MOUSE_674_GRID_OK');
   // Run last: entering and leaving private mode replace the shell document.
   const normalRoom=bank.active,normalTabs=Array.from(browser.tabs,([id,t])=>[id,t.view.webContents]);
   assert.ok(!privateMode.current&&!privateMode.busy);
   await privateMode.toggle();
   const session=privateMode.current;
   assert.ok(session&&!privateMode.busy);
   assert.equal(session.ses.isPersistent(),false);
   assert.equal(session.startService.tabs.size,1);
   const [startId]=session.startService.tabs.keys();
   assert.deepEqual(session.desktopService.preferences().slots,{p1:startId});
   assert.equal(await js('document.documentElement.dataset.private'),'true');
   if(['6.0.75','6.0.76','6.0.77','6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion())){
    assert.equal(await js('!!document.querySelector("#home-access-switch")?.getClientRects().length'),false);
    assert.equal(await js('MouseTest.model.homeAccessEnabled===true'),false);
   }
   assert.equal(await js('MouseTest.model.slots.p1'),startId);
   const measure=()=>{
    const root=document.querySelector('.pane .home-page');
    if(!root||document.fonts.status!=='loaded')return null;
    const find=selector=>root.querySelector(selector);
    const logo=find('.private-mascot'),title=find('.private-pixel-title img');
    if(![logo,title].every(img=>img?.complete&&img.naturalWidth))return null;
    const [description,note]=root.querySelectorAll('.private-welcome > p');
    const search=find('.home-search'),heading=find('.home-favorites-title'),add=find('.favorite-add .home-site-icon');
    const box=node=>node.getBoundingClientRect();
    if(![logo,title,description,note,search,heading,add].every(node=>node&&box(node).width&&box(node).height))return null;
    const mid=r=>(r.left+r.right)/2;
    const textCenter=node=>{
     const range=document.createRange();range.selectNodeContents(node);
     return mid(range.getBoundingClientRect());
    };
    const a=box(logo),b=box(title);
    return {search:mid(box(search)),brand:(Math.min(a.left,b.left)+Math.max(a.right,b.right))/2,
     description:textCenter(description),note:textCenter(note),heading:textCenter(heading),add:mid(box(add))};
   };
   const centers=await until(()=>js('('+measure.toString()+')()'),'private start layout');
   for(const [name,x] of Object.entries(centers))assert.ok(Math.abs(x-centers.search)<=2,name+' off center '+JSON.stringify(centers));
   await click('.pane [data-pane-action="remove"]');
   await until(()=>!privateMode.current&&!privateMode.busy,'exit private with last pane X');
   assert.equal(session.store.destroyed,true);
   assert.equal(session.browser.tabs.size,0);
   assert.equal(session.startService.tabs.size,0);
   assert.equal(await js('document.documentElement.dataset.private'),'false');
   assert.equal(bank.active,normalRoom);
   for(const [id,contents] of normalTabs){
    assert.equal(contents.isDestroyed(),false);
    assert.equal(browser.tabs.get(id)?.view.webContents,contents);
   }
   assert.equal(wc.getURL(),url);
   console.log(app.getVersion()==='6.0.94'?'MOUSE_694_PRIVATE_OK':app.getVersion()==='6.0.93'?'MOUSE_693_PRIVATE_OK':app.getVersion()==='6.0.92'?'MOUSE_692_PRIVATE_OK':app.getVersion()==='6.0.91'?'MOUSE_691_PRIVATE_OK':app.getVersion()==='6.0.90'?'MOUSE_690_PRIVATE_OK':app.getVersion()==='6.0.89'?'MOUSE_689_PRIVATE_OK':app.getVersion()==='6.0.88'?'MOUSE_688_PRIVATE_OK':app.getVersion()==='6.0.87'?'MOUSE_687_PRIVATE_OK':app.getVersion()==='6.0.86'?'MOUSE_686_PRIVATE_OK':app.getVersion()==='6.0.85'?'MOUSE_685_PRIVATE_OK':app.getVersion()==='6.0.84'?'MOUSE_684_PRIVATE_OK':app.getVersion()==='6.0.83'?'MOUSE_683_PRIVATE_OK':app.getVersion()==='6.0.82'?'MOUSE_682_PRIVATE_OK':app.getVersion()==='6.0.81'?'MOUSE_681_PRIVATE_OK':app.getVersion()==='6.0.80'?'MOUSE_680_PRIVATE_OK':app.getVersion()==='6.0.79'?'MOUSE_679_PRIVATE_OK':app.getVersion()==='6.0.78'?'MOUSE_678_PRIVATE_OK':app.getVersion()==='6.0.77'?'MOUSE_677_PRIVATE_OK':app.getVersion()==='6.0.76'?'MOUSE_676_PRIVATE_OK':app.getVersion()==='6.0.75'?'MOUSE_675_PRIVATE_OK':'MOUSE_674_PRIVATE_OK');
   if(['6.0.75','6.0.76','6.0.77','6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94'].includes(app.getVersion())){
    // The replacement renderer loaded while PrivateMode.busy was true.
    // It must get a fresh availability event, without a manual settings retry.
    await until(()=>js('MouseTest.model.homeAccessEnabled===true&&MouseTest.model.homeAPIAvailable==='+JSON.stringify(!['6.0.92','6.0.93','6.0.94'].includes(app.getVersion()))),'Home automatically restored after leaving incognito');
    if(['6.0.92','6.0.93','6.0.94'].includes(app.getVersion()))assert.equal(await js('MouseTest.model.homeSideWebAvailable'),false);
    assert.equal((await js('MouseNative.homeAccess("state",{})')).phase,'off');
    console.log(app.getVersion()==='6.0.94'?'MOUSE_694_HOME_SWITCH_OK':app.getVersion()==='6.0.93'?'MOUSE_693_HOME_SWITCH_OK':app.getVersion()==='6.0.92'?'MOUSE_692_HOME_SWITCH_OK':app.getVersion()==='6.0.91'?'MOUSE_691_HOME_SWITCH_OK':app.getVersion()==='6.0.90'?'MOUSE_690_HOME_SWITCH_OK':app.getVersion()==='6.0.89'?'MOUSE_689_HOME_SWITCH_OK':app.getVersion()==='6.0.88'?'MOUSE_688_HOME_SWITCH_OK':app.getVersion()==='6.0.87'?'MOUSE_687_HOME_SWITCH_OK':app.getVersion()==='6.0.86'?'MOUSE_686_HOME_SWITCH_OK':app.getVersion()==='6.0.85'?'MOUSE_685_HOME_SWITCH_OK':app.getVersion()==='6.0.84'?'MOUSE_684_HOME_SWITCH_OK':app.getVersion()==='6.0.83'?'MOUSE_683_HOME_SWITCH_OK':app.getVersion()==='6.0.82'?'MOUSE_682_HOME_SWITCH_OK':app.getVersion()==='6.0.81'?'MOUSE_681_HOME_SWITCH_OK':app.getVersion()==='6.0.80'?'MOUSE_680_HOME_SWITCH_OK':app.getVersion()==='6.0.79'?'MOUSE_679_HOME_SWITCH_OK':app.getVersion()==='6.0.78'?'MOUSE_678_HOME_SWITCH_OK':app.getVersion()==='6.0.77'?'MOUSE_677_HOME_SWITCH_OK':app.getVersion()==='6.0.76'?'MOUSE_676_HOME_SWITCH_OK':'MOUSE_675_HOME_SWITCH_OK');
   }
  }
  console.log('MOUSE_668_GESTURES_OK '+JSON.stringify({transitions:sent.length,physicalTrackpadVerified:false}));
 }finally{shell.send=send;server.close();server.closeAllConnections();}
 app.quit();
};
module.exports.withDeadline=withDeadline;
module.exports.waitFor=waitFor;
