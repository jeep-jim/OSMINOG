'use strict';
// Installed Mac92/93/94 acceptance in its disposable CI profile. The real shell,
// IPC, WebContents and consent UI are exercised against owned HTTPS pages and
// an in-process connector fixture. No live chat, key, account or relay is used.
const assert=require('node:assert/strict');
const {setTimeout:sleep}=require('node:timers/promises');

// Read-only observation of the one native click. Synthetic DOM events and a
// click elsewhere never acknowledge delivery to the selected shell control.
function observeNativeClick(selector,token){
 const key='__mouse694NativeClick',node=document.querySelector(selector);
 globalThis[key]?.dispose();
 if(!node)throw Error('Missing native fixture target');
 const witness={token,clicks:0};
 const clicked=event=>{if(event.isTrusted&&node.contains(event.target))witness.clicks++;};
 witness.dispose=()=>document.removeEventListener('click',clicked,true);
 document.addEventListener('click',clicked,true);globalThis[key]=witness;
 return true;
}

module.exports=async function run({app,win,browser,store,privateMode,homeAccess,trusted,homeAvailable,js,until,focus,target}){
 const version=app.getVersion();assert.ok(['6.0.92','6.0.93','6.0.94'].includes(version));assert.equal(app.isPackaged,true);
 const proofCode=version==='6.0.94'?'694':version==='6.0.93'?'693':'692';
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
 console.log('MOUSE_'+proofCode+'_VOICE_OFF_OK');
 let hitSequence=0;
 const hit=async selector=>{
  await focus(shell);
  await js('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"center",behavior:"instant"})');
  await sleep(120);
  const point=await target(selector);
  const token=++hitSequence;
  await js('('+observeNativeClick.toString()+')('+JSON.stringify(selector)+','+token+')');
  try{
   shell.sendInputEvent({type:'mouseMove',...point});
   for(const type of ['mouseDown','mouseUp'])shell.sendInputEvent({type,...point,button:'left',clickCount:1});
   await until(()=>js('globalThis.__mouse694NativeClick?.token==='+token+'&&globalThis.__mouse694NativeClick.clicks===1'),'one trusted native click '+selector);
  }catch(error){
   try{console.error('MOUSE_'+proofCode+'_NATIVE_CLICK_DIAGNOSTIC '+JSON.stringify(await js('(()=>{const n=document.querySelector('+JSON.stringify(selector)+');return {targetId:n?.id||null,trustedClicks:globalThis.__mouse694NativeClick?.clicks??null,activeElementId:document.activeElement?.id||null,checked:n?.type==="checkbox"?n.checked:null,hidden:n?!n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}):null,disabled:n?.disabled??null,rendererPhase:document.querySelector("#home-access")?.dataset.phase||null};})()')));}catch{}
   throw error;
  }finally{
   await js('if(globalThis.__mouse694NativeClick?.token==='+token+'){globalThis.__mouse694NativeClick.dispose();delete globalThis.__mouse694NativeClick;}');
  }
 };
 const hitChecked=async(selector,checked)=>{
  await hit(selector);
  try{await until(()=>js('document.querySelector('+JSON.stringify(selector)+')?.checked==='+checked),'native checkbox '+selector+' = '+checked);}
  catch(error){
   try{console.error('MOUSE_'+proofCode+'_NATIVE_CHECKBOX_DIAGNOSTIC '+JSON.stringify({expectedChecked:checked,trustedClicks:1,...await js('(()=>{const n=document.querySelector('+JSON.stringify(selector)+');return {targetId:n?.id||null,checked:n?.checked??null,disabled:n?.disabled??null,activeElementId:document.activeElement?.id||null,rendererPhase:document.querySelector("#home-access")?.dataset.phase||null};})()')}));}catch{}
   throw error;
  }
 };
 const state=()=>js('MouseNative.homeAccess("state",{})');
 const enterPairCode=async(inputSelector,confirmSelector,value,label)=>{
  try{
   await hit(inputSelector);
   await until(()=>js('(()=>{const n=document.querySelector('+JSON.stringify(inputSelector)+');return !!n&&document.activeElement===n&&!n.disabled&&n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true});})()'),label+' native input focus');
   await shell.insertText(value);
   await until(()=>js('!document.querySelector('+JSON.stringify(confirmSelector)+').disabled'),label+' code entered');
  }catch(error){
   try{
    const detail=await js('(()=>{const input=document.querySelector('+JSON.stringify(inputSelector)+'),confirm=document.querySelector('+JSON.stringify(confirmSelector)+');return {activeElementId:document.activeElement?.id||null,inputLength:input?.value.length??null,inputHidden:input?!input.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}):null,inputDisabled:input?.disabled??null,confirmDisabled:confirm?.disabled??null,rendererPhase:document.querySelector("#home-access")?.dataset.phase||null};})()');
    const main=await state();
    console.error('MOUSE_'+proofCode+'_PAIR_INPUT_DIAGNOSTIC '+JSON.stringify({...detail,mainPhase:main.phase,mainContextPairPhase:main.contextPairPhase||''}));
   }catch{console.error('MOUSE_'+proofCode+'_PAIR_INPUT_DIAGNOSTIC unavailable');}
   throw error;
  }
 };
 const absent=()=>js('!["api-open","api-key","provider","plan-open","plan-switch","draft-prepare","hub-text","hub-send","hub-peer","hub-start"].some(id=>document.querySelector("#home-access-"+id))');
 const wasOpen=await js('MouseTest.model.aiOpen');
 await js('MouseTest.settingsUI.open().then(()=>true)');
 await until(()=>js('document.querySelector("#settings-home-switch")?.checked&&MouseTest.settingsUI.isOpen()'),'Home setting on Overview');
 await hitChecked('#settings-home-switch',false);
 await until(()=>js('MouseTest.model.homeAccessEnabled===false&&!document.querySelector("#settings-home-switch").disabled'),'Home off');
 assert.equal((await store.get('mouseHomeEnabled')).mouseHomeEnabled,false);
 await hitChecked('#settings-home-switch',true);
 await until(()=>js('MouseTest.model.homeAccessEnabled===true&&MouseTest.model.aiOpen&&!MouseTest.settingsUI.isOpen()&&document.querySelector("#home-access-toggle")?.getClientRects().length>0'),'Open ChatGPT Home setup on a fresh profile');
 assert.equal((await store.get('mouseHomeEnabled')).mouseHomeEnabled,true);
 assert.equal(await absent(),true);
 assert.equal(await js('document.querySelector("#home-access-switch").disabled && !document.querySelector("#home-access-switch").checked'),true);
 assert.equal(await js('document.querySelectorAll("#home-access").length===1 && document.querySelectorAll("#home-access-toggle").length===1 && document.querySelector("#home-access-toggle").getAttribute("aria-expanded")==="true" && !!document.querySelector("#home-access-head > #home-access-switch") && !!document.querySelector("#home-access-head > #home-access-toggle #home-access-label") && !document.querySelector("#home-access-heading") && !document.querySelector(".mouse-ai-strip")'),true);
 assert.equal((await state()).phase,'off');
 console.log('MOUSE_'+proofCode+'_WINDOW13_OK');

 const owned=new Set(),originalTabs=new Set(browser.tabs.keys()),bridges=[];
 const chat='https://chatgpt.com/c/mouse-native-'+proofCode,other='https://chat.deepseek.com/a/chat/s/mouse-native-'+proofCode;
 const ordinary='https://mouse-owned.example/native-'+proofCode;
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
   const control=request.url===ordinary?'<button type="button" id="owned-action">Owned native Home action</button><output id="owned-count">0</output>'+
    '<script nonce="mouse-native-owned">document.getElementById("owned-action").addEventListener("click",()=>{const count=document.getElementById("owned-count");count.textContent=String(Number(count.textContent)+1);});</script>':'';
   return new Response('<!doctype html><meta charset="utf-8"><title>'+label+'</title><link rel="icon" href="data:,"><main>'+label+control+'</main>',{
    headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-mouse-native-owned'"}});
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
  await hitChecked('#home-access-control',true);
  if(version==='6.0.94'){
   assert.equal(await js('!document.querySelector("#home-access-shell")&&!document.querySelector("#home-access-context-add")'),true);
   assert.equal(await js('document.querySelector("#home-access-control-label").textContent'),'Управление Mouse');
  }
  await until(()=>js('!document.querySelector("#home-access-session").disabled'),'session consent available');
  await hitChecked('#home-access-session',true);
  assert.equal(await js('document.querySelector("#home-access-session").checked && !document.querySelector("#home-access-control-note").hidden'),true);
  await hitChecked('#home-access-switch',true);
  await until(async()=>bridges.length===1&&(await state()).phase==='waiting','explicit grant waiting for pairing');
  const bridge=bridges[0],binding=Buffer.alloc(32,92).toString('base64'),secondBinding=Buffer.alloc(32,93).toString('base64');
  const before=await bridge.access.run({name:'list_windows',binding});
  assert.equal(before.failed,true);
  const pair=await bridge.access.run({name:'connect_mouse',binding});
  assert.equal(pair.failed,false);
  const code=pair.text.match(/\b\d{6}\b/)?.[0];assert.ok(code);
  await until(()=>js('document.querySelector("#home-access-code")?.getClientRects().length>0'),'local pairing input');
  await enterPairCode('#home-access-code','#home-access-confirm',code,'primary pairing');
  await hit('#home-access-confirm');
  await until(async()=>{const value=await state();return value.phase==='connected'&&value.aiId===id&&value.control===true&&value.mode==='session'&&value.expiresAt>Date.now();},'confirmed native session grant');
  const granted=await state();assert.equal(granted.actions,0);assert.equal(granted.api,undefined);
  const list=await bridge.access.run({name:'list_windows',binding});assert.equal(list.failed,false);
  assert.match(list.text,/Owned native Home target/);
  const foreign=await bridge.access.run({name:'list_windows',binding:secondBinding});assert.equal(foreign.failed,true);
  const targetRow=list.text.split('\n').find(line=>line.split(' · ')[2]==='Owned native Home target');
  assert.ok(targetRow);
  let windowId=targetRow.split(' · ')[0];
  const targetPage=browser.tabs.get(targetId).view.webContents;
  const count=()=>targetPage.executeJavaScript('document.getElementById("owned-count").textContent',false);
  const command=async()=>{
   const reply=await bridge.access.run({name:'window_controls',binding,args:{window:windowId}});
   assert.equal(reply.failed,false,reply.text);assert.equal(reply.sessionConsent,true);
   const controls=reply.text.split('\n').filter(line=>/ · click · Owned native Home action$/.test(line));
   assert.equal(controls.length,1,reply.text);
   return {window:windowId,action:'click',target:controls[0].split(' · ')[0]};
  };
  const action=await command();assert.equal(await count(),'0');
  assert.equal((await bridge.access.run({name:'act_on_window',binding:Buffer.alloc(32,93).toString('base64'),args:action})).failed,true);
  assert.equal(await count(),'0');
  const acted=await bridge.access.run({name:'act_on_window',binding,args:action});
  assert.equal(acted.failed,false,acted.text);assert.equal(await count(),'1');
  assert.equal((await bridge.access.run({name:'act_on_window',binding,args:action})).failed,true);
  assert.equal(await count(),'1');
  if(await js('document.querySelector("#home-access-toggle").getAttribute("aria-expanded")!=="true"'))await hit('#home-access-toggle');
  await until(()=>js('document.querySelector("#home-access-permissions")?.getClientRects().length>0 && document.querySelector("#home-access-permissions-rows")?.children.length>=4 && document.querySelector("#home-access-switch")?.checked'),'installed permission sheet');
  await hit('#home-access-toggle');
  await until(()=>js('document.querySelector("#home-access-hub").hidden'),'collapse native permissions');
  await hit('#home-access-toggle');
  await until(()=>js('!document.querySelector("#home-access-hub").hidden && document.querySelector("#home-access-permissions")?.getClientRects().length>0'),'reopen native permissions');
  const after=await state();
  assert.equal(after.phase,'connected');assert.equal(after.expiresAt,granted.expiresAt);
  assert.equal(after.mode,granted.mode);assert.equal(after.scope,granted.scope);
  console.log('MOUSE_'+proofCode+'_PERMISSIONS_OK');
  if(version==='6.0.94'){
   assert.equal(granted.shell,true);
   // The second binding is an owned connector context, not proof that the
   // external ChatGPT Voice service preserves a particular conversation ID.
   assert.equal((await bridge.access.run({name:'list_windows',binding:secondBinding})).failed,true);
   const contextPair=await bridge.access.run({name:'connect_mouse',binding:secondBinding});
   assert.equal(contextPair.failed,false,contextPair.text);
   const contextCode=contextPair.text.match(/\b\d{6}\b/)?.[0];assert.ok(contextCode);
   await until(async()=>{const v=await state();return v.phase==='connected'&&v.contextPairPhase==='confirm'&&v.contextCount===1;},'new code while primary context stays connected');
   assert.equal((await bridge.access.run({name:'list_windows',binding})).failed,false);
   assert.equal((await bridge.access.run({name:'list_windows',binding:secondBinding})).failed,true);
   await until(()=>js('document.querySelector("#home-access-code")?.getClientRects().length>0&&!document.querySelector("#home-access-code").disabled'),'additional local pairing input');
   await enterPairCode('#home-access-code','#home-access-confirm',contextCode,'additional pairing');
   await hit('#home-access-confirm');
   await until(async()=>{const v=await state();return v.phase==='connected'&&v.contextCount===2&&v.contextPairPhase==='';},'both confirmed contexts retained');
   for(const caller of [binding,secondBinding,binding,secondBinding])assert.equal((await bridge.access.run({name:'list_windows',binding:caller})).failed,false);
   assert.equal((await state()).expiresAt,granted.expiresAt);
   assert.equal((await bridge.access.run({name:'list_windows',binding:Buffer.alloc(32,94).toString('base64')})).failed,true);
   console.log('MOUSE_694_CONTEXT_CONTINUITY_OK');
   await hit('#home-access-rights');
   await until(()=>js('!document.querySelector("#home-access-control").disabled&&!document.querySelector("#home-access-permission-actions").hidden'),'permission draft opened');
   await hitChecked('#home-access-control',false);
   assert.equal(await js('document.querySelector("#home-access-control").checked'),false);
   assert.equal((await state()).control,true);
   assert.equal((await state()).shell,true);
   await hit('#home-access-permission-cancel');
   await until(()=>js('document.querySelector("#home-access-control").checked&&document.querySelector("#home-access-permission-actions").hidden'),'permission draft cancelled');
   assert.equal((await state()).expiresAt,granted.expiresAt);
   const shellCommand=async(label,kind='click',value)=>{
    const listing=await bridge.access.run({name:'window_controls',binding,args:{window:windowId}});
    assert.equal(listing.failed,false,listing.text);
    const rows=listing.text.split('\n').filter(line=>line.endsWith(' · '+kind+' · Mouse · '+label));
    assert.equal(rows.length,1,listing.text);
    const args={window:windowId,action:kind,target:rows[0].split(' · ')[0],...(value===undefined?{}:{value})};
    const reply=await bridge.access.run({name:'act_on_window',binding,args});
    assert.equal(reply.failed,false,reply.text);
    assert.match(reply.text,/Mouse подтвердил:/);
   };
   await shellCommand('Тема · Тёмная');
   assert.equal(await js('MouseAppearance.themeChoice(MouseTest.model.theme,MouseTest.model.appearance)'),'dark');
   assert.equal(browser.mouseDesktops.preferences().theme,'dark');
   await shellCommand('Тема · Светлая');
   assert.equal(await js('MouseAppearance.themeChoice(MouseTest.model.theme,MouseTest.model.appearance)'),'light');
   assert.equal(browser.mouseDesktops.preferences().theme,'light');
   await shellCommand('Настройки оформления');
   assert.equal(await js('MouseTest.settingsUI.isOpen()&&document.querySelector("#settings-dialog .settings-nav-item[aria-current=page]")?.dataset.settingsPage==="appearance"'),true);
   await shellCommand('Закрыть открытые панели Mouse');
   assert.equal(await js('MouseTest.settingsUI.isOpen()'),false);
   const existing=await js('MouseNative.notebook("state").then(value=>value.notes.map(note=>note.id))');
   const noteText='Mouse 6.0.94 native fixture '+process.pid+'\nПервый абзац.\nТочная строка 1';
   const appendText='Второй абзац.\nСтрока 2 без потери переноса.';
   await shellCommand('Новая заметка · текст','type',noteText);
   const noteId=await js('document.querySelector("#mouse-notebook").dataset.noteId');
   assert.ok(noteId&&!existing.includes(noteId));
   const note=()=>js('MouseNative.notebook("get",'+JSON.stringify({id:noteId})+')');
   const first=await note();assert.equal(first.text,noteText);
   assert.equal(await js('document.querySelector("#mouse-notebook .notebook-editor").value'),noteText);
   await shellCommand('Дополнить открытую заметку · текст','type',appendText);
   await shellCommand('Сохранить открытую заметку');
   const saved=await note(),expected=noteText+'\n'+appendText;
   assert.equal(saved.id,noteId);assert.equal(saved.text,expected);assert.ok(saved.revision>first.revision);
   assert.equal(await js('document.querySelector("#mouse-notebook .notebook-editor").value'),expected);
   await shellCommand('Закрыть открытые панели Mouse');
   assert.equal(await js('document.querySelector("#mouse-notebook").hidden'),true);
   assert.equal((await note()).text,expected);
   assert.equal(await count(),'1');
   assert.equal((await state()).phase,'connected');
   console.log('MOUSE_694_SHELL_FUNCTIONS_OK');
   if(await js('document.querySelector("#home-access-toggle").getAttribute("aria-expanded")!=="true"'))await hit('#home-access-toggle');
   const oldWindow=windowId;
   await hit('#home-access-rights');
   await until(()=>js('!document.querySelector("#home-access-control").disabled'),'native permission editor reopened');
   await hitChecked('#home-access-control',false);
   // The installed permission implementation and exact native dialog options
   // are real. These local dialog answers are explicitly fixture-supplied;
   // this marker does not claim a physical click in a macOS NSAlert.
   const originalDialog=electron.dialog.showMessageBox,answers=[0,1,1],confirmed=[];
   electron.dialog.showMessageBox=async(owner,options)=>{
    assert.equal(owner,win);assert.equal(options.message,'Применить эти разрешения?');
    assert.deepEqual(options.buttons,['Отмена','Применить']);assert.equal(options.defaultId,0);assert.equal(options.cancelId,0);
    if(confirmed.length<2){
     assert.match(options.detail,/Только чтение/);
     assert.match(options.detail,/До отключения, смены беседы или блокировки/);
    }else{
     assert.match(options.detail,/Чтение и управление/);
     assert.match(options.detail,/Без повторных подтверждений Mouse/);
     assert.match(options.detail,/мин после подтверждения/);
    }
    assert.equal(options.signal.aborted,false);assert.ok(answers.length);
    const response=answers.shift();confirmed.push({fixtureResponse:true,response});return {response};
   };
   try{
    await hit('#home-access-permission-apply');
    await until(()=>confirmed.length===1,'cancel-default dialog fixture response');
    await until(()=>js('!document.querySelector("#home-access-permission-apply").disabled'),'cancelled permission request complete');
    assert.equal((await state()).control,true);assert.equal((await state()).shell,true);assert.equal((await state()).expiresAt,granted.expiresAt);
    const still=await bridge.access.run({name:'window_controls',binding,args:{window:oldWindow}});assert.equal(still.failed,false,still.text);
    const oldHandle=await command();
    await hit('#home-access-permission-apply');
    await until(async()=>{const v=await state();return confirmed.length===2&&v.phase==='connected'&&v.control===false&&v.shell===false&&v.contextCount===2;},'confirmed installed read-only permission reduction');
    assert.equal((await state()).expiresAt,undefined);
    assert.equal((await bridge.access.run({name:'act_on_window',binding,args:oldHandle})).failed,true);
    assert.equal((await bridge.access.run({name:'window_controls',binding,args:{window:oldWindow}})).failed,true);
    for(const caller of [binding,secondBinding]){
     const fresh=await bridge.access.run({name:'list_windows',binding:caller});assert.equal(fresh.failed,false,fresh.text);
     const row=fresh.text.split('\n').find(line=>line.split(' · ')[2]==='Owned native Home target');assert.ok(row);
     windowId=row.split(' · ')[0];assert.notEqual(windowId,oldWindow);
     assert.equal((await bridge.access.run({name:'window_controls',binding:caller,args:{window:windowId}})).failed,true);
     assert.equal((await bridge.access.run({name:'act_on_window',binding:caller,args:oldHandle})).failed,true);
    }
    assert.equal(await count(),'1');
    // A new explicit local confirmation restores control before Stop, so the
    // final revocation is tested against a fresh, otherwise usable command.
    const readOnlyWindow=windowId;
    await hit('#home-access-rights');
    await until(()=>js('!document.querySelector("#home-access-control").disabled&&!document.querySelector("#home-access-control").checked'),'read-only permission editor reopened');
    await hitChecked('#home-access-control',true);
    await until(()=>js('!document.querySelector("#home-access-session").disabled&&!document.querySelector("#home-access-session").checked'),'new session consent available');
    await hitChecked('#home-access-session',true);
    assert.equal((await state()).control,false);assert.equal((await state()).shell,false);
    await hit('#home-access-permission-apply');
    await until(async()=>{const v=await state();return confirmed.length===3&&v.phase==='connected'&&v.control===true&&v.shell===true&&v.mode==='session'&&v.contextCount===2&&v.expiresAt>Date.now();},'new locally confirmed native session grant');
    assert.ok((await state()).expiresAt>granted.expiresAt);
    assert.equal((await bridge.access.run({name:'window_controls',binding,args:{window:readOnlyWindow}})).failed,true);
    assert.equal((await bridge.access.run({name:'act_on_window',binding,args:oldHandle})).failed,true);
    for(const caller of [binding,secondBinding]){
     const fresh=await bridge.access.run({name:'list_windows',binding:caller});assert.equal(fresh.failed,false,fresh.text);
     const row=fresh.text.split('\n').find(line=>line.split(' · ')[2]==='Owned native Home target');assert.ok(row);
     windowId=row.split(' · ')[0];assert.notEqual(windowId,readOnlyWindow);
     const restored=await bridge.access.run({name:'window_controls',binding:caller,args:{window:windowId}});
     assert.equal(restored.failed,false,restored.text);assert.equal(restored.sessionConsent,true);
     assert.match(restored.text,/ · click · Owned native Home action$/m);
     assert.match(restored.text,/Mouse · Тема ·/);assert.match(restored.text,/Mouse · Новая заметка/);
    }
    assert.deepEqual(confirmed,[{fixtureResponse:true,response:0},{fixtureResponse:true,response:1},{fixtureResponse:true,response:1}]);
    assert.equal(answers.length,0);assert.equal(await count(),'1');
    console.log('MOUSE_694_PERMISSION_EDIT_FIXTURE_OK');
   }finally{electron.dialog.showMessageBox=originalDialog;}
  }
  const afterStop=await command();
  await hit('#home-access-stop');
  await until(async()=>(await state()).phase==='off'&&bridge.signal.aborted&&await js('!document.querySelector("#home-access-session").checked && !document.querySelector("#home-access-control").checked'),'session cleared on Stop');
  assert.equal((await bridge.access.run({name:'list_windows',binding})).failed,true);
  if(version==='6.0.94')assert.equal((await bridge.access.run({name:'list_windows',binding:secondBinding})).failed,true);
  assert.equal((await bridge.access.run({name:'act_on_window',binding,args:afterStop})).failed,true);
  assert.equal(await count(),'1');
  console.log('MOUSE_'+proofCode+'_SESSION_CONSENT_OK');
  const otherId=await open(other);
  await until(()=>js('!document.querySelector("#home-access")?.getClientRects().length'),'other AI has no Home controller');
  for(const action of ['enable','enableWeb','askWeb','enableAPI','askAPI','draft-prepare','draft-insert','draft-act','plan-connect']){
   const value=await js('MouseNative.homeAccess('+JSON.stringify(action)+','+JSON.stringify({aiId:otherId,scope:'home',control:true,provider:'deepseek',key:'fixture-unused',text:'fixture-unused'})+')');
   assert.ok(['off','error'].includes(value.phase));
   assert.equal((await state()).phase,'off');
  }
  assert.equal(bridges.length,1);assert.equal((await state()).phase,'off');
  assert.equal(await absent(),true);
  console.log('MOUSE_'+proofCode+'_CHATGPT_ONLY_OK');
 }finally{
  if(replaced)await reinstall();
  for(const id of owned)if(browser.tabs.has(id))await browser.command('close',{id});
  if(customProtocol)await browser.session.protocol.unhandle('https');
  if(!wasOpen&&await js('MouseTest.model.aiOpen'))await js('Promise.resolve(MouseTest.action("ai")).then(()=>true)');
  await js('MouseFlush().then(()=>true)');
 }
};
module.exports.observeNativeClick=observeNativeClick;
