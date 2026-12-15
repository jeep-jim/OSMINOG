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

function traceNativeClose({browser,win,page,ordinal,mark}){
 assert.ok(Number.isSafeInteger(ordinal)&&ordinal>0);
 const restorers=[],wc=page.view.webContents,root=page.clipView||page.view;
 const report=(phase,event)=>{try{mark({ordinal,phase,event});}catch{/* Observation must not replace the native outcome. */}};
 function restore(){
  let failed;
  while(restorers.length)try{restorers.pop()();}catch(error){failed??=error;}
  if(failed)throw failed;
 }
 function wrap(owner,name,phase,matches=()=>true){
  const descriptor=Object.getOwnPropertyDescriptor(owner,name),original=owner[name];
  assert.equal(typeof original,'function');
  owner[name]=function(...args){
   if(!matches(args))return Reflect.apply(original,this,args);
   report(phase,'enter');
   try{const result=Reflect.apply(original,this,args);report(phase,'exit');return result;}
   catch(error){report(phase,'throw');throw error;}
  };
  restorers.push(()=>{if(descriptor)Object.defineProperty(owner,name,descriptor);else delete owner[name];});
 }
 try{
  wrap(browser,'destroy','close-destroy',args=>args[0]===page);
  wrap(win.contentView,'removeChildView','close-detach-root',args=>args[0]===root);
  if(page.clipView)wrap(page.clipView,'removeChildView','close-detach-child',args=>args[0]===page.view);
  wrap(wc,'close','close-webcontents');
  const entering=()=>report('close-destroyed-event','enter'),leaving=()=>report('close-destroyed-event','exit');
  wc.prependListener('destroyed',entering);restorers.push(()=>wc.removeListener('destroyed',entering));
  wc.on('destroyed',leaving);restorers.push(()=>wc.removeListener('destroyed',leaving));
 }catch(error){try{restore();}catch{report('close-restore','throw');}throw error;}
 return restore;
}

async function editorTransferProof({app,win,browser,bridge,binding,secondBinding,shellCommand,js,until,state,sourceId,destinationId}){
 const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),electron=require('electron');
 const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
 const directory=path.join(app.getPath('userData'),'editor-transfer');fs.mkdirSync(directory,{mode:0o700});
 const facts={schema:1,version:'6.0.94',fixtureOnly:true,physicalUserDeviceVerified:false,passed:false,
  source:process.env.MOUSE_694_SOURCE||process.env.GITHUB_SHA||'',
  sourceRun:process.env.MOUSE_694_SOURCE_RUN||process.env.GITHUB_RUN_ID||'',
  sourceAttempt:process.env.MOUSE_694_SOURCE_ATTEMPT||process.env.GITHUB_RUN_ATTEMPT||'',
  execution:{source:process.env.GITHUB_SHA||'',run:process.env.GITHUB_RUN_ID||'',attempt:process.env.GITHUB_RUN_ATTEMPT||''},
  native:{pid:process.pid,packaged:app.isPackaged,executable:process.execPath,profileName:path.basename(app.getPath('userData')),
   electron:process.versions.electron,platform:process.platform,arch:process.arch},
  stage:'open',route:'mcp-shell-private-transfer',consent:{fixtureSupplied:true,physicalClickVerified:false,actions:[],responses:[]},
  editor:{},images:{},pixels:{},destination:null};
 const save=()=>fs.writeFileSync(path.join(directory,'editor-transfer-native.json'),JSON.stringify(facts,null,2)+'\n');
 const originalDialog=electron.dialog.showMessageBox;
 const readTarget=()=>js('MouseHomeCaptureTarget()');
 const settleRoom=async()=>{
  // The production close receipt awaits native layout. Observe its actual
  // pages before capture/paste; do not repair layout or replace the gate here.
  await until(()=>browser.mouseCanCaptureRoom()===true&&[sourceId,destinationId].every(id=>{
   const page=browser.tabs.get(id),view=page?.view,wc=view?.webContents,root=page?.clipView||view;
   return !!page&&page.visible&&!page.loading&&!page.error&&!page.siteColorPending&&
    !!wc&&!wc.isDestroyed()&&!wc.isLoadingMainFrame()&&page.siteColorDocument===wc.getURL()&&
    browser.layoutPages.has(page)&&browser.panels.some(panel=>panel.id===id)&&
    win.contentView.children.includes(root)&&view.getVisible()&&root.getVisible()&&
    (!page.clipView||page.clipView.children.includes(view));
  }),'visible native screenshot source and destination after panel close');
 };
 const sameSource=(a,b)=>a.session===b.session&&a.homeSource===b.homeSource;
 const bytesFrom=reply=>{
  assert.equal(reply.failed,false,reply.text);assert.equal(reply.preview?.mimeType,'image/png');
  assert.equal(typeof reply.preview.data,'string');
  const bytes=Buffer.from(reply.preview.data,'base64');assert.ok(bytes.length>44&&bytes.length<=262144);
  assert.equal(bytes.toString('base64'),reply.preview.data);
  assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[128,96]);return bytes;
 };
 const retain=(key,name,bytes)=>{
  fs.writeFileSync(path.join(directory,name),bytes,{flag:'wx'});
  facts.images[key]={file:name,size:bytes.length,sha256:sha(bytes),width:128,height:96};
 };
 const pixel=(bytes,x,y)=>{
  const image=electron.nativeImage.createFromBuffer(bytes);assert.equal(image.isEmpty(),false);
  assert.deepEqual(image.getSize(),{width:128,height:96});const bitmap=image.toBitmap(),at=(y*128+x)*4;
  return [bitmap[at+2],bitmap[at+1],bitmap[at],bitmap[at+3]];
 };
 // These are explicit fixture answers to the real permission dialogs, not a
 // claim of physical approval. All editor work uses the installed MCP route.
 electron.dialog.showMessageBox=async(owner,options)=>{
  assert.equal(owner,win);assert.deepEqual(options.buttons,['Отмена','Разрешить один раз']);
  assert.equal(options.defaultId,0);assert.equal(options.cancelId,0);assert.equal(options.signal.aborted,false);
  const action=options.message==='Разрешить действие ИИ? · Открыть штатный скриншотер'?'open_capture':
   options.message==='Разрешить действие ИИ? · Скопировать результат из Mouse в буфер обмена'?'native_clipboard':null;
  assert.ok(action,options.message);facts.consent.actions.push(action);facts.consent.responses.push(1);return {response:1};
 };
 save();
 try{
  await settleRoom();
  await shellCommand('Открыть штатный скриншотер · отдельное подтверждение');
  const opened=facts.editor.opened=await readTarget();
  assert.match(opened.homeSource,/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/);
  assert.ok(opened.width>=129&&opened.height>=97);
  // A quarter-pixel margin avoids a floating-point floor to 127 or 95.
  const region=facts.editor.region=[0,0,128.25/opened.width*100,96.25/opened.height*100];
  facts.stage='region';
  await shellCommand('Скриншотер · область исходного снимка [x,y,ширина,высота] в %','type',JSON.stringify(region));
  const cropped=facts.editor.cropped=await readTarget();
  assert.equal(sameSource(opened,cropped),true);assert.ok(cropped.revision>opened.revision);
  assert.deepEqual([cropped.width,cropped.height],[128,96]);
  facts.stage='copy-before';
  const before=bytesFrom(await shellCommand('Скриншотер · Скопировать PNG · отдельное подтверждение'));
  retain('before','editor-transfer-before.png',before);assert.deepEqual(await readTarget(),cropped);
  facts.stage='draw';
  const draw=facts.editor.draw={tool:'line',points:[[12.5,50],[87.5,50]],color:'#ee364b',width:8};
  await shellCommand('Скриншотер · JSON {tool,points:[[x,y],...],color:#RRGGBB,width:1..16,font:12..96,text} в %','type',JSON.stringify(draw));
  const drawn=facts.editor.drawn=await readTarget();
  assert.equal(sameSource(cropped,drawn),true);assert.ok(drawn.revision>cropped.revision);
  facts.stage='copy-after';
  const preview=bytesFrom(await shellCommand('Скриншотер · Скопировать PNG · отдельное подтверждение'));
  retain('preview','editor-transfer-preview.png',preview);facts.editor.copied=await readTarget();
  assert.deepEqual(facts.editor.copied,drawn);assert.notEqual(sha(before),sha(preview));
  facts.pixels={stroke:{x:64,y:48,before:pixel(before,64,48),after:pixel(preview,64,48)},
   unchanged:{x:16,y:16,before:pixel(before,16,16),after:pixel(preview,16,16)}};
  assert.deepEqual(facts.pixels.stroke.after,[238,54,75,255]);
  assert.notDeepEqual(facts.pixels.stroke.before,facts.pixels.stroke.after);
  assert.deepEqual(facts.pixels.unchanged.before,facts.pixels.unchanged.after);
  await shellCommand('Закрыть открытые панели Mouse');
  assert.equal(await readTarget(),null);
  await settleRoom();
  facts.stage='paste';
  const destination=browser.tabs.get(destinationId)?.view.webContents;assert.ok(destination);
  const counts=()=>destination.executeJavaScript('({pastes:window.editorPastes,sends:window.editorSends})');
  const beforePaste=await counts();assert.deepEqual(beforePaste,{pastes:0,sends:0});
  const listing=await bridge.access.run({name:'list_windows',binding:secondBinding});assert.equal(listing.failed,false,listing.text);
  const rows=listing.text.split('\n').filter(line=>line.split(' · ')[2]==='Native editor transfer destination');
  assert.equal(rows.length,1,listing.text);const windowId=rows[0].split(' · ')[0];
  const commands=await bridge.access.run({name:'window_controls',binding:secondBinding,args:{window:windowId}});
  assert.equal(commands.failed,false,commands.text);
  const paste=commands.text.split('\n').filter(line=>/Вставить PNG 128×96.*Message DeepSeek/.test(line));
  assert.equal(paste.length,1,commands.text);
  const pasted=await bridge.access.run({name:'act_on_window',binding:secondBinding,
   args:{window:windowId,action:'click',target:paste[0].split(' · ')[0]}});
  assert.equal(pasted.failed,false,pasted.text);assert.match(pasted.text,/PNG прикреплён/);
  const observed=await destination.executeJavaScript(`(async()=>{
   const file=window.editorFile,img=document.querySelector('#editor-preview img');await img.decode();
   const base64=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(file);});
   return {base64,fileName:file.name,mimeType:file.type,size:file.size,width:img.naturalWidth,height:img.naturalHeight,
    pngFiles:window.editorFileCount,caption:document.querySelector('textarea').value,pastes:window.editorPastes,sends:window.editorSends};
  })()`);
  const delivered=Buffer.from(observed.base64,'base64');assert.deepEqual(delivered,preview);
  retain('pasted','editor-transfer-pasted.png',delivered);
  assert.equal(observed.fileName,'Mouse.png');assert.equal(observed.mimeType,'image/png');assert.equal(observed.size,preview.length);
  assert.deepEqual([observed.width,observed.height,observed.pngFiles,observed.caption,observed.pastes,observed.sends],[128,96,1,'',1,0]);
  facts.stage='send';
  const sendControls=await bridge.access.run({name:'window_controls',binding:secondBinding,args:{window:windowId}});
  assert.equal(sendControls.failed,false,sendControls.text);
  const sendRows=sendControls.text.split('\n').filter(line=>/Mouse · Отправить проверенный черновик в этот чат$/.test(line));
  assert.equal(sendRows.length,1,sendControls.text);
  const sendArgs={window:windowId,action:'click',target:sendRows[0].split(' · ')[0]};
  const sent=await bridge.access.run({name:'act_on_window',binding:secondBinding,args:sendArgs});
  assert.equal(sent.failed,false,sent.text);assert.match(sent.text,/Новое сообщение появилось в истории этого чата/);
  assert.deepEqual(await counts(),{pastes:1,sends:1});
  const repeated=await bridge.access.run({name:'act_on_window',binding:secondBinding,args:sendArgs});
  assert.equal(repeated.failed,true);assert.deepEqual(await counts(),{pastes:1,sends:1});
  const outgoing=await destination.executeJavaScript(`(async()=>{
   const rows=document.querySelectorAll('#messages .ds-message'),images=document.querySelectorAll('#messages .ds-message img');
   const image=images[0];await image.decode();const blob=await(await fetch(image.src)).blob();
   const base64=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(blob);});
   return {messageCount:rows.length,imageCount:images.length,caption:rows[0].querySelector('[data-message-text]').textContent,size:blob.size,base64};
  })()`);
  const echoed=Buffer.from(outgoing.base64,'base64');assert.deepEqual(echoed,preview);
  assert.deepEqual([outgoing.messageCount,outgoing.imageCount,outgoing.caption,outgoing.size],[1,1,'',preview.length]);
  facts.destination={site:'DeepSeek',context:'confirmed-additional',contextCount:(await state()).contextCount,
   pastesBefore:beforePaste.pastes,pastesAfter:observed.pastes,sendsBefore:beforePaste.sends,sendsAfterPaste:observed.sends,
   sendsAfterSend:1,sendsAfterReplay:(await counts()).sends,repeatedSendDenied:repeated.failed,
   fileName:observed.fileName,mimeType:observed.mimeType,pngFiles:observed.pngFiles,caption:observed.caption,
   size:observed.size,sha256:sha(delivered),outgoing:{messageCount:outgoing.messageCount,imageCount:outgoing.imageCount,
    caption:outgoing.caption,size:outgoing.size,sha256:sha(echoed)}};
  assert.equal(facts.destination.contextCount,2);
  assert.deepEqual(facts.consent.actions,['open_capture','native_clipboard','native_clipboard']);
  assert.deepEqual(facts.consent.responses,[1,1,1]);
  facts.stage='complete';facts.passed=true;save();console.log('MOUSE_694_EDITOR_TRANSFER_OK');
 }catch(error){facts.error={name:error?.name||'Error',code:error?.code==='ERR_ASSERTION'?'ERR_ASSERTION':'native-editor-failed'};save();throw error;}
 finally{electron.dialog.showMessageBox=originalDialog;}
}

module.exports=async function run({app,win,browser,store,privateMode,homeAccess,trusted,homeAvailable,js,until,focus,target,stage}){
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
 const editorURL='https://chat.deepseek.com/a/chat/s/mouse-native-694-editor-transfer';
 if(version==='6.0.94')documents.set(editorURL,'Native editor transfer destination');
 let editorDestinationId='';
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
   const editor=request.url===editorURL?'<header data-account-id="native-editor-owned">DeepSeek owned editor fixture</header><main data-conversation-id="native-editor-owned"><div id="messages"></div>'+
    '<form data-composer><textarea aria-label="Message DeepSeek" placeholder="Message DeepSeek"></textarea><div id="editor-preview"></div><button type="button" aria-label="Send message">Send</button></form></main>'+
    '<script nonce="mouse-native-owned">window.editorPastes=0;window.editorSends=0;window.editorFileCount=0;window.editorFile=null;'+
    'document.querySelector("textarea").addEventListener("paste",event=>{event.preventDefault();window.editorPastes++;window.editorFileCount=event.clipboardData.files.length;'+
    'const file=event.clipboardData.files[0];if(window.editorFileCount!==1||file.type!=="image/png")return;window.editorFile=file;'+
    'const chip=document.createElement("div");chip.className="attachment-preview";chip.dataset.attachment="native-editor";const img=new Image();img.src=URL.createObjectURL(file);chip.append(img);'+
    'const remove=document.createElement("button");remove.type="button";remove.setAttribute("aria-label","Remove image");remove.textContent="Remove image";remove.onclick=()=>chip.remove();chip.append(remove);document.querySelector("#editor-preview").replaceChildren(chip);});'+
    'document.querySelector("form > button").addEventListener("click",()=>{const input=document.querySelector("textarea"),picture=document.querySelector("#editor-preview img");if(!picture&&!input.value)return;'+
    'const row=document.createElement("div");row.className="ds-message";row.dataset.role="user";row.dataset.messageAuthorRole="user";row.dataset.messageId="native-editor-"+(++window.editorSends);'+
    'const text=document.createElement("div");text.dataset.messageText="";text.textContent=input.value;row.append(text);if(picture)row.append(picture.cloneNode());document.querySelector("#messages").append(row);'+
    'input.value="";input.dispatchEvent(new Event("input",{bubbles:true}));document.querySelector("#editor-preview").replaceChildren();});</script>':null;
   return new Response('<!doctype html><meta charset="utf-8"><title>'+label+'</title><link rel="icon" href="data:,">'+
    '<style>body{margin:0;background:#17345a;color:white}textarea{display:block;width:220px;height:70px}.attachment-preview img{width:128px;height:96px}</style>'+
    (editor||'<main>'+label+control+'</main>'),{
    headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; connect-src blob:; img-src blob: data:; style-src 'unsafe-inline'; script-src 'nonce-mouse-native-owned'"}});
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
  if(version==='6.0.94'){
   await js('MouseTest.changeLayout(2);MouseFlush().then(()=>true)');
   editorDestinationId=await js('MouseTest.openPage('+JSON.stringify(editorURL)+',"p2").then(result=>MouseFlush().then(()=>result.id))');
   assert.ok(!originalTabs.has(editorDestinationId));owned.add(editorDestinationId);
   await until(()=>{const wc=browser.tabs.get(editorDestinationId)?.view.webContents;
    return wc&&!wc.isDestroyed()&&wc.getURL()===editorURL&&!wc.isLoadingMainFrame();},'owned native editor destination');
  }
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
    return reply;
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
   await editorTransferProof({app,win,browser,bridge,binding,secondBinding,shellCommand,js,until,state,sourceId:targetId,destinationId:editorDestinationId});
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
  if(replaced)await stage('home-cleanup-service',()=>reinstall());
  let index=0;
  for(const id of owned)if(browser.tabs.has(id)){
   const ordinal=++index,restore=traceNativeClose({browser,win,page:browser.tabs.get(id),ordinal,
    mark:value=>console.log('MOUSE_NATIVE_CLOSE '+JSON.stringify(value))});
   try{await stage('home-cleanup-owned-tab-'+ordinal,()=>browser.command('close',{id}));}
   finally{restore();}
  }
  if(customProtocol)await stage('home-cleanup-protocol',()=>browser.session.protocol.unhandle('https'));
  await stage('home-cleanup-ai-panel',async signal=>{if(!wasOpen&&await js('MouseTest.model.aiOpen')){signal.throwIfAborted();await js('Promise.resolve(MouseTest.action("ai")).then(()=>true)');}});
  await stage('home-cleanup-flush',()=>js('MouseFlush().then(()=>true)'));
 }
};
module.exports.observeNativeClick=observeNativeClick;
module.exports.traceNativeClose=traceNativeClose;
