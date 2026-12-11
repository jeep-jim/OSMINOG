'use strict';
// Actual account-bound UI acceptance inside the installed 645 profile flow.
// This module neither creates a substitute vault password nor replaces native
// account authentication, the password preload, manager, or grant checks.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {randomUUID,createHash}=require('node:crypto');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const REPORT='mouse-645-account-01-vault.json',BOUNDARY='mouse-645-account-02-vault-boundary.json';
const {replaceAccountControlText}=require('./mouse-665-windows-retained-645-account-smoke.cjs');

function assertNativeInputs(proof){
 assert.ok(proof.nativeInputs.length>=2&&proof.nativeInputs.length<=80);
 for(const row of proof.nativeInputs){assert.equal(row.source,proof.platform==='win32'?'User32':'CGEvent');assert.equal(row.pid,proof.pid);assert.equal(row.posted,true);assert.ok(Number.isSafeInteger(row.webContentsId)&&row.webContentsId>0);assert.ok(row.events.some(event=>event.type==='click'&&event.trusted===true&&event.matches===true&&event.selector===row.selector));assert.ok(row.observedAt>=row.at);}
}
function rejectSecretFields(value){
 if(!value||typeof value!=='object')return;
 for(const [key,child]of Object.entries(value)){assert.ok(!['password','accountPassword','masterPassword','recoveryCode','credential','expected','value'].includes(key),'Secret-bearing field is not permitted in a vault receipt');rejectSecretFields(child);}
}
function assertCapture(capture,{read,decodePNG}={}){
 assert.ok(capture?.filename&&/^[a-f0-9]{64}$/.test(capture.sha256));assert.equal(capture.source,'globalCapture.acquire(display)');assert.equal(capture.kind,'screen');assert.equal(capture.match.accepted,true);
 if(!read)return;
 assert.equal(typeof decodePNG,'function','An independent PNG decoder is required');
 const bytes=read(capture.filename),reference=read(capture.reference.filename);
 assert.equal(sha(bytes),capture.sha256);assert.equal(sha(reference),capture.reference.sha256);
 const image=decodePNG(bytes),ref=decodePNG(reference),match=require('./mouse-smoke-frames.cjs').nativeStaticFrameMatch({reference:ref,candidate:image,viewport:capture.viewport,mapping:capture.mapping,regions:capture.regions,background:capture.background});
 assert.equal(match.accepted,true,'Independent native vault PNG pixels differ');
 const full=read(capture.displayFilename);assert.equal(sha(full),capture.displaySha256);
 const display=decodePNG(full),crop=capture.cropPixels;
 assert.deepEqual({width:display.width,height:display.height},capture.screenPixelSize);
 assert.ok(crop&&Object.values(crop).every(Number.isSafeInteger)&&crop.x>=0&&crop.y>=0&&crop.width===image.width&&crop.height===image.height&&crop.x+crop.width<=display.width&&crop.y+crop.height<=display.height);
 for(let y=0;y<image.height;y++)assert.deepEqual(image.data.subarray(y*image.width*4,(y+1)*image.width*4),display.data.subarray(((y+crop.y)*display.width+crop.x)*4,((y+crop.y)*display.width+crop.x+image.width)*4),'Native client pixels differ from the actual full-screen crop');
 const owner=capture.reference.window;
 assert.equal(capture.backend,'desktopCapturer');assert.ok(owner&&owner.pid===capture.pid&&/^[1-9][0-9]*$/.test(owner.hwnd));
 assert.ok(['User32.GetDC(hwnd)/GDI.BitBlt(SRCCOPY)','User32.PrintWindow(hwnd,PW_RENDERFULLCONTENT)/client crop'].includes(capture.reference.source));
 assert.equal(owner.source,capture.reference.source);assert.equal(owner.dpiAwareness,'PER_MONITOR_AWARE_V2');assert.equal(owner.ownershipChecks,2);
 assert.equal(ref.width,owner.expectedPhysicalBounds.width);assert.equal(ref.height,owner.expectedPhysicalBounds.height);
 for(const phase of ['before','after'])assert.deepEqual(owner[phase],{hwnd:owner.hwnd,pid:capture.pid,foreground:owner.hwnd,visible:true,minimized:false,clientBounds:owner.expectedPhysicalBounds});
 const regions=[...capture.regions,{label:'current theme',bounds:capture.background.bounds}];
 assert.equal(owner.regions.length,regions.length);
 for(let index=0;index<regions.length;index++){
  const original=regions[index],b=original.bounds,x=Math.ceil(b.x*owner.scaleX),y=Math.ceil(b.y*owner.scaleY),right=Math.floor((b.x+b.width)*owner.scaleX),bottom=Math.floor((b.y+b.height)*owner.scaleY);
  assert.deepEqual(owner.regions[index],{label:original.label,bounds:{x,y,width:right-x,height:bottom-y},checkedPixels:(right-x)*(bottom-y),foreignPixels:0});
 }
}

function assertResultReadiness(proof){
 assert.ok(Number.isSafeInteger(proof.startedAt)&&Number.isSafeInteger(proof.completedAt));
 assert.deepEqual(proof.resultReadiness?.map(row=>row.action),[1,2,2]);
 for(const row of proof.resultReadiness){
  assert.ok(Number.isSafeInteger(row.startedAt)&&Number.isSafeInteger(row.completedAt));
  assert.ok(row.startedAt>=proof.startedAt&&row.completedAt>=row.startedAt&&row.completedAt<=proof.completedAt&&row.completedAt-row.startedAt<10000);assert.ok(row.samples.length>=1&&row.samples.length<=16);
  const last=row.samples.at(-1);assert.equal(last.ready,true);assert.equal(last.ariaBusy,'false');assert.equal(last.loadingVisible,false);assert.equal(last.authVisible,false);assert.equal(last.entryCount,1);
  for(const key of ['dialogOpen','listVisible','queryMatches','entryMatches','targetAttached','targetEnabled'])assert.equal(last[key],true);
  let previous=row.startedAt;
  for(const sample of row.samples){
   for(const key of ['requestedAt','receivedAt','rendererAt'])assert.ok(Number.isSafeInteger(sample[key]),'Readiness clock field '+key);
   assert.ok(sample.requestedAt>=previous&&sample.receivedAt>=sample.requestedAt&&sample.receivedAt<=row.completedAt);previous=sample.receivedAt;
  }
 }
}
function assertProof(proof,{read,decodePNG}={}){
 assert.equal(proof.schema,1);assert.equal(proof.version,'6.0.65');assert.equal(proof.completed,true);assert.equal(proof.accountId,2);assert.equal(proof.packaged,true);assert.equal(proof.physicalUserDeviceVerified,false);assert.equal(proof.platform,'win32');assert.equal(proof.arch,'x64');
 for(const [part,keys]of Object.entries({binding:['configured','accountBound','sameMouseIdCredential','noExtraMasterSetup','noRecoveryCode','managementInSettings','noFooterKey'],website:['trustedSubmit','explicitSave','encryptedAtRest','wrongPasswordRejected','filledExact','noAutomaticSubmit','savedWhileLocked','savePromptHasNoKeyField','primaryPreservedDuringSave','pendingOsEncrypted','revealedAfterSingleUnlock','repeatedItemAuthAbsent','revealCleared'],privateGuard:['enteredViaNative','blocked','iconHidden','lockedAfterReturn'],preservation:['workspaceRestored','sameAccount','ownedPagesClosed','realSyncRestored']}))for(const key of keys)assert.equal(proof[part]?.[key],true,part+'.'+key);
 assert.equal(proof.binding.systemAuthenticationExercised,false);assertNativeInputs(proof);assert.ok(proof.nativeInputs.length>=20);
 for(const selector of ['#settings-button','.settings-nav-item[data-settings-page="imports"]','#settings-password-manager','#owned656-submit','#password-save-now','[data-pw="lock"]','#password-unlock-form button[type="submit"]','#private-button'])assert.ok(proof.nativeInputs.some(row=>row.selector===selector),'Required native vault action '+selector);
 assert.ok(!proof.nativeInputs.some(row=>row.selector.startsWith('#password-auth-form')),'A current unlocked view must not request per-item authentication');
 assert.ok(proof.fieldInputs.length>=8);for(const row of proof.fieldInputs){assert.equal(row.completed,true);assert.equal(row.cleanupAcknowledged,true);assert.equal(row.budgetMs,12000);assert.ok(row.elapsedMs<12000&&row.observed.matchesExpected===true&&row.observed.focused===true&&row.observed.documentFocused===true);assert.ok(!row.error&&!row.cleanupError);}
 for(const [key,filename]of [['primaryBefore','mouse-645-account-01-vault-before.enc'],['pendingFile','mouse-645-account-01-vault-pending.enc'],['encryptedFile','mouse-645-account-01-vault-final.enc']]){
  const item=proof[key];assert.equal(item?.filename,filename);assert.ok(Number.isSafeInteger(item.bytes)&&item.bytes>64);assert.match(item.sha256,/^[a-f0-9]{64}$/);
  if(read){const raw=read(filename);assert.equal(raw.length,item.bytes);assert.equal(sha(raw),item.sha256);
   const magic=Buffer.from(key==='pendingFile'?'MOUSE-PASSWORD-SAVE-1\n':'MOUSE-PASSWORD-VAULT-1\n');assert.deepEqual(raw.subarray(0,magic.length),magic);
   if(key!=='pendingFile'){const envelope=JSON.parse(raw.subarray(magic.length));assert.equal(envelope.accountId,2);assert.ok(envelope.master&&envelope.payload);}
  }
 }
 assert.equal(proof.pendingFile.realSafeStorage,true);assert.equal(proof.pendingFile.accountId,2);assert.equal(proof.pendingFile.entryCount,1);
 assert.notEqual(proof.primaryBefore.sha256,proof.encryptedFile.sha256,'Explicit key unlock must merge the saved website entry into the original vault');
 assertResultReadiness(proof);
 assert.equal(proof.capture.pid,proof.pid);assertCapture(proof.capture,{read,decodePNG});
 rejectSecretFields(proof);return true;
}
function assertBoundary(proof,{read,decodePNG}={}){
 assert.equal(proof.schema,1);assert.equal(proof.version,'6.0.65');assert.equal(proof.completed,true);assert.equal(proof.accountId,null);assert.equal(proof.packaged,true);assert.equal(proof.physicalUserDeviceVerified,false);assert.equal(proof.platform,'win32');assert.equal(proof.arch,'x64');
 for(const key of ['actualRotatedGuest','priorAccountDirectoryExcluded','accountLoginRequired','oldVaultUnavailable','extraMasterSetupHidden','noFooterKey','guestOfferedFromTrustedSubmit','localOnlyExplained','sameMouseIdExplained','repeatSiteSignInExplained','noGuestCredentialRetained','noGuestVaultCreated','createIdOpened','registrationFieldsEmpty','noPendingTransfer','workspaceRestored'])assert.equal(proof[key],true,key);
 assert.equal(proof.visibleEntries,0);assertNativeInputs(proof);
 for(const selector of ['#settings-button','.settings-nav-item[data-settings-page="imports"]','#settings-password-manager','#owned656-submit','#password-save-register'])assert.ok(proof.nativeInputs.some(row=>row.selector===selector),'Required native guest action '+selector);
 assert.equal(proof.fieldInputs.length,2);for(const row of proof.fieldInputs){assert.equal(row.completed,true);assert.equal(row.cleanupAcknowledged,true);assert.equal(row.budgetMs,12000);assert.ok(row.elapsedMs<12000&&row.observed.matchesExpected===true&&row.observed.focused===true&&row.observed.documentFocused===true);assert.ok(!row.error&&!row.cleanupError);}
 assert.equal(proof.capture.pid,proof.pid);assertCapture(proof.capture,{read,decodePNG});rejectSecretFields(proof);return true;
}
function ui(){
 const d=document.querySelector('#mouse-password-dialog');
 return{open:d.open,modal:d.matches(':modal'),entries:d.querySelectorAll('.password-entry').length,setupHidden:document.querySelector('#password-setup').hidden,noExtraPasswordField:!d.querySelector('[name="confirm"],input[autocomplete="new-password"]'),noRecoveryCode:!document.querySelector('#password-recovery-code'),noFooterKey:!document.querySelector('#passwords-button,#statusbar [data-action="passwords"]'),settingsOpen:document.querySelector('#settings-dialog').open,unlockHidden:document.querySelector('#password-unlock').hidden,authHidden:document.querySelector('#password-auth').hidden,noticeError:document.querySelector('#password-notice').dataset.error==='true',reveals:d.querySelectorAll('.password-revealed').length,unlockLabel:document.querySelector('#password-unlock-form label span').textContent,authLabel:document.querySelector('#password-auth-form label span').textContent,secretFieldsEmpty:[...d.querySelectorAll('input[type="password"],.password-revealed')].every(input=>!input.value)};
}
// A readback of the real, user-visible search lifecycle. Keep field contents
// inside the renderer: only comparisons and control state enter evidence.
function vaultListReadiness(expectedUsername,index){
 const dialog=document.querySelector('#mouse-password-dialog'),box=document.querySelector('#password-entries'),search=document.querySelector('#password-search'),loading=document.querySelector('#password-search-status'),section=document.querySelector('#password-list-section'),auth=document.querySelector('#password-auth');
 const entries=box?.querySelectorAll('.password-entry')||[],entry=entries.length===1?entries[0]:null,target=entry?.querySelector('.password-actions button:nth-child('+index+')');
 const state={at:Date.now(),dialogOpen:dialog?.open===true,ariaBusy:box?.getAttribute('aria-busy')??null,loadingVisible:!!loading&&!loading.hidden,listVisible:!!section&&!section.hidden,
  queryMatches:search?.value===expectedUsername,entryCount:entries.length,entryMatches:entry?.querySelector('span')?.textContent===expectedUsername,
  targetAttached:target?.isConnected===true,targetEnabled:!!target&&!target.disabled,authVisible:!!auth&&!auth.hidden,documentFocused:document.hasFocus()};
 state.ready=state.dialogOpen&&state.listVisible&&state.ariaBusy==='false'&&!state.loadingVisible&&state.queryMatches&&state.entryCount===1&&state.entryMatches&&state.targetAttached&&state.targetEnabled&&!state.authVisible;
 return state;
}
// The backend can unlock before the renderer finishes its initial list.
// Read the visible lifecycle before choosing coordinates for the search field.
function vaultSearchReadiness(expectedUsername,index){
 const dialog=document.querySelector('#mouse-password-dialog'),box=document.querySelector('#password-entries'),search=document.querySelector('#password-search'),loading=document.querySelector('#password-search-status'),section=document.querySelector('#password-list-section'),auth=document.querySelector('#password-auth');
 const entries=box?.querySelectorAll('.password-entry')||[],entry=entries.length===1?entries[0]:null,target=entry?.querySelector('.password-actions button:nth-child('+index+')');
 const state={at:Date.now(),dialogOpen:dialog?.open===true,listVisible:!!section&&!section.hidden,ariaBusy:box?.getAttribute('aria-busy')??null,
  loadingPresent:!!loading,loadingVisible:!!loading&&!loading.hidden,authPresent:!!auth,authVisible:!!auth&&!auth.hidden,
  searchAttached:search?.isConnected===true,searchVisible:!!search&&!search.hidden,searchEnabled:!!search&&!search.disabled&&!search.readOnly,
  entryCount:entries.length,entryMatches:entry?.querySelector('span')?.textContent===expectedUsername,targetAttached:target?.isConnected===true,targetEnabled:!!target&&!target.disabled};
 state.ready=state.dialogOpen&&state.listVisible&&state.ariaBusy==='false'&&state.loadingPresent&&!state.loadingVisible&&state.authPresent&&!state.authVisible&&state.searchAttached&&state.searchVisible&&state.searchEnabled&&state.entryCount===1&&state.entryMatches&&state.targetAttached&&state.targetEnabled;
 return state;
}
async function waitForVaultSearch(read,until,expectedUsername,index,proof,now=Date.now){
 const observation={action:index,startedAt:now(),samples:[]};(proof.searchReadiness??=[]).push(observation);
 await until(async()=>{
  const requestedAt=now(),{at:rendererAt,...state}=await read('('+vaultSearchReadiness.toString()+')('+JSON.stringify(expectedUsername)+','+index+')'),receivedAt=now();
  const sample={...state,requestedAt,receivedAt,rendererAt};if(observation.samples.length===16)observation.samples.shift();observation.samples.push(sample);
  return sample.ready&&now()-observation.startedAt<10000;
 },'settled owned vault before search');
 observation.completedAt=now();assert.ok(observation.completedAt>=observation.startedAt&&observation.completedAt-observation.startedAt<10000);return observation;
}
async function waitForVaultList(read,until,expectedUsername,index,proof,now=Date.now){
 const observation={action:index,startedAt:now(),samples:[]};(proof.resultReadiness??=[]).push(observation);
 await until(async()=>{
  const requestedAt=now(),{at:rendererAt,...state}=await read('('+vaultListReadiness.toString()+')('+JSON.stringify(expectedUsername)+','+index+')'),receivedAt=now();
  // Only the main-process clock brackets the IPC request/reply. The renderer
  // timestamp is retained as diagnostic data, never compared across processes.
  const sample={...state,requestedAt,receivedAt,rendererAt};if(observation.samples.length===16)observation.samples.shift();observation.samples.push(sample);
  return sample.ready&&now()-observation.startedAt<10000;
 },'settled owned vault result');
 observation.completedAt=now();assert.ok(observation.completedAt>=observation.startedAt&&observation.completedAt-observation.startedAt<10000);return observation;
}
async function validateAndSaveVaultProof(proof,save){
 const object=!!proof&&typeof proof==='object'&&!Array.isArray(proof);
 let invalid=false,unsafe=!object,type='Error';
 try{rejectSecretFields(proof);assertProof(proof);}catch(error){invalid=true;type=error instanceof assert.AssertionError?'AssertionError':'Error';}
 if(invalid&&object){proof.completed=false;proof.failure={stage:'final-validation',type};}
 try{rejectSecretFields(proof);}catch{unsafe=true;}
 await save(unsafe?{schema:1,version:'6.0.65',completed:false,failure:{stage:'final-validation',type:'UnsafeReceipt'}}:proof);
 if(invalid||unsafe)throw Error('Installed account-bound vault receipt validation failed; sanitized raw receipt '+REPORT);
}
function formHTML(page){return page.replace('</body>',`<style>#owned656-login{position:fixed;left:20px;right:20px;top:180px;background:#f3f0e8;color:#17242d;padding:12px;display:grid;gap:12px;z-index:5}#owned656-login label{display:grid;gap:5px}#owned656-login input,#owned656-login button{box-sizing:border-box;width:100%;height:36px;font:14px system-ui}</style><form id="owned656-login" action="/owned656-login" method="post"><strong>Owned Mouse56 sign-in fixture</strong><label>Username<input id="owned656-user" name="username" autocomplete="username"></label><label>Password<input id="owned656-password" name="password" type="password" autocomplete="current-password"></label><button id="owned656-submit" type="submit">Sign in</button></form><script>globalThis.owned656Submits=[];document.querySelector('#owned656-login').addEventListener('submit',event=>{event.preventDefault();owned656Submits.push({trusted:event.isTrusted,at:Date.now()});});</script></body>`);}

async function controls(ctx,proof,budgetMs){
 const {app,win,nativeInput}=ctx,{bounded,sleep}=require('./mouse-631-smoke-helpers.cjs'),{nativeHitTarget}=require('./mouse-smoke-hit-target.cjs');
 const deadline=Date.now()+budgetMs,js=code=>bounded(win.webContents.executeJavaScript(code),10000,'656 vault shell');
 const until=async(check,label,ms=10000)=>{const end=Math.min(deadline,Date.now()+ms);do{const result=await check();if(result)return result;await sleep(25);}while(Date.now()<end);throw Error('Vault656 timeout: '+label);};
 async function click(selector,{record,until:wait=until,beforePost=()=>{}}={}){
  const wc=record?.view.webContents||win.webContents,read=code=>bounded(wc.executeJavaScript(code),10000,'656 vault input');app.focus({steal:true});win.show();win.focus();wc.focus();await wait(()=>win.isFocused()&&wc.isFocused(),'vault native focus');
  await read(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({block:'nearest',inline:'nearest'});new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);let hit;await wait(async()=>{hit=await read(`(${nativeHitTarget.toString()})(document.querySelector(${JSON.stringify(selector)}),{})`);return hit.ready;},'vault hit '+selector);
  const windowBounds=win.getContentBounds(),offset=record?.bounds||{x:0,y:0},zoom=wc.getZoomFactor(),contentBounds={x:windowBounds.x+offset.x,y:windowBounds.y+offset.y},point={x:Math.round(contentBounds.x+hit.x*zoom),y:Math.round(contentBounds.y+hit.y*zoom)},ticket=randomUUID();
  const row={selector,pid:process.pid,webContentsId:wc.id,source:process.platform==='win32'?'User32':'CGEvent',surface:record?'owned-site':'shell',action:'click',point,clientPoint:{x:hit.x,y:hit.y},contentBounds,zoom,at:Date.now(),events:[]};proof.nativeInputs.push(row);
  const observe=(event,...args)=>{const message=[event,...args].map(value=>typeof value==='string'?value:value?.message).find(value=>value?.startsWith('MOUSE_656_VAULT_INPUT '));if(message)try{const value=JSON.parse(message.slice('MOUSE_656_VAULT_INPUT '.length));if(value.ticket===ticket)row.events.push(value);}catch{}};wc.on('console-message',observe);
  try{await read(`(()=>{const selector=${JSON.stringify(selector)},target=document.querySelector(selector);document.addEventListener('click',event=>console.info('MOUSE_656_VAULT_INPUT '+JSON.stringify({ticket:${JSON.stringify(ticket)},selector,type:'click',trusted:event.isTrusted,matches:!!target&&(event.target===target||target.contains(event.target)),at:Date.now()})),{capture:true,once:true});})()`);beforePost();row.posted=await nativeInput.testClick(point.x,point.y);assert.equal(row.posted,true);await wait(()=>row.events.some(event=>event.trusted&&event.matches),'trusted vault click');row.observedAt=Date.now();return row;}finally{wc.removeListener('console-message',observe);}
 }
 async function text(selector,value,record){
  const wc=record?.view.webContents||win.webContents,read=record?code=>bounded(wc.executeJavaScript(code),10000,'656 vault owned page'):js;
  return replaceAccountControlText({selector,value,win:{webContents:wc},js:read,until,click:options=>click(selector,{...options,record}),proof,nativeSelectAll:record&&process.platform==='darwin'?()=>{assert.equal(win.isFocused()&&wc.isFocused(),true);return nativeInput.testKey('SELECT_ALL');}:undefined});
 }
 async function open(){
  if(!await js('document.querySelector("#mouse-password-dialog").open')){
   if(!await js('document.querySelector("#settings-dialog").open'))await click('#settings-button');
   await until(()=>js('document.querySelector("#settings-dialog").open'),'actual Settings open');
   await click('.settings-nav-item[data-settings-page="imports"]');await click('#settings-password-manager');
  }
  await until(()=>js('document.querySelector("#mouse-password-dialog").open'),'vault open through Settings');
 }
 async function close(){if(await js('document.querySelector("#mouse-password-dialog").open'))await click('#mouse-password-dialog .password-close');await until(()=>js('!document.querySelector("#mouse-password-dialog").open'),'vault closed');if(await js('document.querySelector("#settings-dialog").open'))await click('#settings-dialog [data-close-dialog]');await until(()=>js('!document.querySelector("#settings-dialog").open'),'Settings closed');}
 return{js,until,click,text,open,close,bounded,sleep};
}
async function captureSurface(ctx,c,{filename,selectors,backgroundSelector}){
 const {win,globalCapture,nativeInput,output}=ctx,{js,bounded,sleep}=c,{screen,nativeImage}=require('electron');
 const {screenCropGeometry,cornerBackground}=require('./mouse-628-ui-smoke.cjs'),{staticShellReadback,nativeStaticFrameMatch}=require('./mouse-smoke-frames.cjs');
  const viewport=await js('({width:innerWidth,height:innerHeight})'),regions=await js(JSON.stringify(selectors)+'.map(selector=>{const r=document.querySelector(selector).getBoundingClientRect();return{label:selector,bounds:{x:r.x,y:r.y,width:r.width,height:r.height}};})'),background=await js('(()=>{const e=document.querySelector('+JSON.stringify(backgroundSelector)+'),r=e.getBoundingClientRect();return{css:getComputedStyle(e).backgroundColor,bounds:{x:r.x+20,y:r.y+9,width:8,height:8}};})()');Object.assign(background,cornerBackground(background.css));
  const display=screen.getDisplayMatching(win.getBounds()),contentBounds=win.getContentBounds();await nativeInput.testPointer(contentBounds.x+3,contentBounds.y+contentBounds.height-3);let capture,reference;const attempts=[];
  for(let index=0;index<6;index++){reference=await bounded(staticShellReadback(win.webContents,{windowCapture:process.platform==='win32'?{win,regions:[...regions,{label:'current theme',bounds:background.bounds}]}:null}),4500,'656 vault static reference');const frame=await bounded(globalCapture.acquire(display),4500,'656 vault OS capture');assert.equal(frame.kind,'screen');const full=Buffer.from(frame.base.slice(frame.base.indexOf(',')+1),'base64'),screenSize={width:full.readUInt32BE(16),height:full.readUInt32BE(20)},geometry=screenCropGeometry(display.bounds,contentBounds,screenSize),image=nativeImage.createFromBuffer(full).crop(geometry.cropPixels),png=image.toPNG({scaleFactor:1}),pixelSize={width:png.readUInt32BE(16),height:png.readUInt32BE(20)},match=nativeStaticFrameMatch({reference,candidate:{...pixelSize,data:image.toBitmap({scaleFactor:1})},viewport,mapping:geometry.mapping,regions,background});attempts.push({index,accepted:match.accepted});capture={png,full,row:{filename,sha256:sha(png),pixelSize,pid:process.pid,source:'globalCapture.acquire(display)',kind:frame.kind,backend:frame.backend,displayFilename:filename.replace('.png','-display.png'),displaySha256:sha(full),screenPixelSize:screenSize,viewport,regions,background,...geometry,match,attempts}};if(match.accepted)break;await sleep(70);}
  await fs.writeFile(path.join(output,filename),capture.png,{mode:0o600});await fs.writeFile(path.join(output,capture.row.displayFilename),capture.full,{mode:0o600});const referenceFile=filename.replace('.png','-reference.png');await fs.writeFile(path.join(output,referenceFile),reference.png,{mode:0o600});capture.row.reference={filename:referenceFile,sha256:sha(reference.png),pixelSize:{width:reference.width,height:reference.height},source:reference.source,window:reference.window};assert.equal(capture.row.match.accepted,true,'Native vault surface must match actual OS pixels');return capture.row;
}
async function run(ctx){
 const {app,win,browser,store,accountService,accountSync,passwordVault,passwordManager,privateMode,globalCapture,nativeInput,accountPassword,output,runId,profileContext,profileBase,accountDirectory}=ctx;
 const {pageHTML,fixtureWindowBounds,closeFixtureServer}=require('./mouse-631-smoke-helpers.cjs'),{screen}=require('electron');
 assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.65');assert.equal(process.env.CI,'true');assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(accountService.snapshot()?.accountId,2);assert.equal(profileContext.active,2);assert.equal(path.resolve(accountDirectory),path.resolve(profileContext.directoryFor(2)));assert.equal(path.resolve(app.getPath('userData')),path.resolve(accountDirectory));assert.equal(path.resolve(process.env.MOUSE_TEST_PROFILE),path.resolve(profileBase));assert.ok(path.resolve(accountDirectory)===path.resolve(profileBase)||path.relative(profileBase,accountDirectory)&&!path.relative(profileBase,accountDirectory).startsWith('..'));assert.equal(typeof accountPassword,'string');
 const proof={schema:1,version:app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,runId,accountId:2,packaged:true,physicalUserDeviceVerified:false,startedAt:Date.now(),completed:false,binding:{},website:{},privateGuard:{},preservation:{},nativeInputs:[],fieldInputs:[]};
 const c=await controls(ctx,proof,150000),{js,until,click,text,open,close,bounded,sleep}=c;
 const save=(receipt=proof)=>{rejectSecretFields(receipt);return fs.writeFile(path.join(output,REPORT),JSON.stringify(receipt,null,2)+'\n',{mode:0o600});};
 const bank=browser.mouseDesktops.bank,savedBank=bank.snapshot(),preferences=await js('MouseTest.prefs()'),beforePages=new Map([...browser.tabs.values()].map(page=>[page.id,{page,wc:page.view.webContents,url:page.view.webContents.getURL(),epoch:page.navigationEpoch||0}])),bounds=win.getBounds(),owned=[];
 let server,error,syncSuspended=false,originalWorkspace;const username='owned56-'+randomUUID(),secret='Owned site 56 '+randomUUID();
 const status=()=>passwordVault.status(),pageJS=(page,code)=>bounded(page.view.webContents.executeJavaScript(code),10000,'656 owned login');
 async function choose(index){
  await open();await waitForVaultSearch(js,until,username,index,proof);await text('#password-search',username);
  await waitForVaultList(js,until,username,index,proof);
  assert.equal((await status()).unlocked,true);
  await click('#password-entries .password-entry .password-actions button:nth-child('+index+')');
  assert.equal(await js('document.querySelector("#password-auth").hidden'),true,'Unlocked view must authorize its selected item without another key form');
 }
 async function capture(){
  await open();await js('document.querySelector(".password-content").scrollTop=0;new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');assert.equal((await js('('+ui.toString()+')()')).secretFieldsEmpty,true);assert.equal((await js('('+ui.toString()+')()')).reveals,0);
  proof.capture=await captureSurface(ctx,c,{filename:'mouse-645-account-01-vault.png',selectors:['#mouse-password-dialog header','#password-unlock h3'],backgroundSelector:'#mouse-password-dialog'});await save();
 }

 try{
  proof.stage='account-bound-unlock';
  // The surrounding account gate proves real sync before and after this UI
  // fixture. Its temporary form tabs must not enter the 30-second auto-sync
  // window and contaminate the independent final-edit/logout assertion.
  assert.ok(accountSync.timer);await js('MouseFlush().then(()=>true)');syncSuspended=true;await bounded(accountSync.stop(),12000,'pause owned fixture auto-sync');
  originalWorkspace=require('./mouse-config-sync.cjs').exportWorkspace(await store.get(null));
  await js('MouseTest.desktopUI.close({immediate:true});MouseTest.restorePane();MouseNative.window("pane-restore")');win.setBounds(fixtureWindowBounds(screen.getDisplayMatching(win.getBounds()).workArea,win.getMinimumSize()));
  const initial=await status();assert.equal(initial.accountId,2);assert.equal(initial.configured,true,'Verified sign-in creates the account vault');assert.equal(initial.accountBound,true);assert.equal(initial.migrationRequired,false);
  assert.equal(initial.saveWithoutUnlock,true);passwordVault.lock('owned-save-locked');
  await open();const initialUI=await js('('+ui.toString()+')()');assert.equal(initialUI.setupHidden,true);assert.equal(initialUI.noExtraPasswordField,true);assert.equal(initialUI.noRecoveryCode,true);assert.equal(initialUI.noFooterKey,true);assert.equal(initialUI.settingsOpen,true);assert.equal(initialUI.unlockHidden,false);assert.equal((await status()).unlocked,false);
  Object.assign(proof.binding,{configured:true,accountBound:true,sameMouseIdCredential:true,noExtraMasterSetup:true,noRecoveryCode:true,managementInSettings:true,noFooterKey:true,systemAuthenticationExercised:false,systemAvailable:(await status()).systemAvailable});await close();
  const primaryBefore=await fs.readFile(path.join(accountDirectory,'mouse-credentials.enc'));
  proof.primaryBefore={filename:'mouse-645-account-01-vault-before.enc',sha256:sha(primaryBefore),bytes:primaryBefore.length};
  await fs.writeFile(path.join(output,proof.primaryBefore.filename),primaryBefore,{mode:0o600});
  proof.stage='owned-pages-load';
  server=http.createServer((request,response)=>{response.setHeader('content-type','text/html; charset=utf-8');response.end(request.url==='/page/0/'?formHTML(pageHTML(0)):pageHTML(1));});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
  for(let index=0;index<2;index++){const result=await browser.command('open',{url:origin+'/page/'+index+'/',lane:'main'}),page=browser.get(result.id);owned.push(page);await until(async()=>!page.loading&&!page.error&&await pageJS(page,'!!globalThis.mouse631'),'owned form load',15000);}
  proof.stage='owned-pages-layout';
  const tree=require('./mouse/layout.js').preset(2),leaves=require('./mouse/layout.js').leaves(tree),slots=Object.fromEntries(leaves.map((id,index)=>[id,owned[index].id]));await js(`Object.assign(MouseTest.model,{tree:${JSON.stringify(tree)},slots:${JSON.stringify(slots)},active:${JSON.stringify(leaves[0])},classicTabId:'',aiOpen:false,libraryOpen:false,focusPane:'',focusAI:false});MouseTest.renderTree();MouseTest.renderAISites();MouseTest.applySide();MouseTest.requestLayout();MouseTest.save()`);await until(()=>owned.every(page=>page.visible&&page.bounds.width>200&&page.bounds.height>450),'owned form visible');
  proof.stage='password-page-handshake';
  const page=owned[0];await until(()=>!!passwordManager.pages.get(page.view.webContents.id)?.nonce,'real password preload ready');
  proof.stage='trusted-site-submit';
  await text('#owned656-user',username,page);await text('#owned656-password',secret,page);await click('#owned656-submit',{record:page});await until(()=>js('document.querySelector("#password-save-prompt").open&&!document.querySelector("#password-save-now").hidden'),'real trusted sign-in offer');assert.equal(await pageJS(page,'owned656Submits.length===1&&owned656Submits[0].trusted'),true);proof.website.trustedSubmit=true;
  proof.stage='explicit-site-save';
  assert.equal((await status()).unlocked,false);assert.equal(await js('document.querySelector("#password-save-prompt").querySelectorAll("input").length'),0);assert.equal(await js('document.querySelector("#mouse-password-dialog").open'),false);
  await click('#password-save-now');await until(()=>js('!document.querySelector("#password-save-prompt").open'),'explicit site save');await passwordManager.flush();
  assert.equal((await status()).unlocked,false);assert.equal((await status()).count,0);assert.equal(await js('document.querySelector("#mouse-password-dialog").open'),false);
  assert.deepEqual(await fs.readFile(path.join(accountDirectory,'mouse-credentials.enc')),primaryBefore);
  const pending=await fs.readFile(path.join(accountDirectory,'mouse-credentials.enc.pending'));
  for(const text of [secret,accountPassword,username])assert.equal(pending.includes(Buffer.from(text)),false);
  assert.equal(require('electron').safeStorage.isEncryptionAvailable(),true);
  const magic=Buffer.from('MOUSE-PASSWORD-SAVE-1\n');assert.deepEqual(pending.subarray(0,magic.length),magic);
  const protectedSave=JSON.parse(require('electron').safeStorage.decryptString(pending.subarray(magic.length)));
  assert.equal(protectedSave.accountId,2);assert.equal(protectedSave.entries.length,1);assert.equal(protectedSave.entries[0].username,username);assert.equal(protectedSave.entries[0].password,secret);
  proof.pendingFile={filename:'mouse-645-account-01-vault-pending.enc',sha256:sha(pending),bytes:pending.length,realSafeStorage:true,accountId:2,entryCount:1};
  await fs.writeFile(path.join(output,proof.pendingFile.filename),pending,{mode:0o600});
  Object.assign(proof.website,{explicitSave:true,savedWhileLocked:true,savePromptHasNoKeyField:true,primaryPreservedDuringSave:true,pendingOsEncrypted:true,encryptedAtRest:true});
  await text('#owned656-user','',page);await text('#owned656-password','',page);
  proof.stage='explicit-view-unlock';await open();
  await text('#password-unlock-form [name="password"]','Owned wrong account credential '+randomUUID());await click('#password-unlock-form button[type="submit"]');await until(()=>js('document.querySelector("#password-notice").dataset.error==="true"'),'wrong Mouse ID credential refused');assert.equal((await status()).unlocked,false);proof.website.wrongPasswordRejected=true;
  assert.match((await js('('+ui.toString()+')()')).unlockLabel,/Mouse ID/);await text('#password-unlock-form [name="password"]',accountPassword);await click('#password-unlock-form button[type="submit"]');await until(async()=> (await status()).unlocked&&(await status()).count===1,'correct Mouse ID unlock drains the encrypted pending save');
  proof.stage='selected-form-fill';
  // The ordinary form was cleared before opening the manager; selection uses
  // only this explicitly unlocked view and must not synthesize a site submit.
  await choose(1);await until(()=>js('!document.querySelector("#mouse-password-dialog").open'),'selected form fill closes dialog');assert.equal(await pageJS(page,`document.querySelector('#owned656-user').value===${JSON.stringify(username)}&&document.querySelector('#owned656-password').value===${JSON.stringify(secret)}`),true);assert.equal(await pageJS(page,'owned656Submits.length===1'),true);proof.website.filledExact=true;proof.website.noAutomaticSubmit=true;
  proof.stage='same-view-repeat-reveal-and-capture';
  await open();assert.equal((await status()).unlocked,false);await text('#password-unlock-form [name="password"]',accountPassword);await click('#password-unlock-form button[type="submit"]');await until(async()=> (await status()).unlocked,'explicit second view unlock');
  await choose(2);await until(()=>js('!!document.querySelector(".password-revealed")'),'unlocked view reveals selected entry');assert.equal(await js('document.querySelector(".password-revealed").value==='+JSON.stringify(secret)),true);proof.website.revealedAfterSingleUnlock=true;
  const unlockInputs=proof.nativeInputs.filter(row=>row.selector==='#password-unlock-form button[type="submit"]').length;
  await choose(2);await until(()=>js('!!document.querySelector(".password-revealed")'),'same view repeats reveal');assert.equal(await js('document.querySelector(".password-revealed").value==='+JSON.stringify(secret)),true);assert.equal(proof.nativeInputs.filter(row=>row.selector==='#password-unlock-form button[type="submit"]').length,unlockInputs);assert.equal(await js('document.querySelector("#password-auth").hidden'),true);proof.website.repeatedItemAuthAbsent=true;
  await click('[data-pw="lock"]');await until(async()=>!(await status()).unlocked,'explicit native lock');await close();assert.equal((await js('('+ui.toString()+')()')).secretFieldsEmpty,true);proof.website.revealCleared=true;await capture();await close();
  const stored=await fs.readFile(path.join(accountDirectory,'mouse-credentials.enc'));for(const text of [secret,accountPassword,username])assert.equal(stored.includes(Buffer.from(text)),false);proof.encryptedFile={filename:'mouse-645-account-01-vault-final.enc',sha256:sha(stored),bytes:stored.length};await fs.writeFile(path.join(output,proof.encryptedFile.filename),stored,{mode:0o600});
  proof.stage='private-mode-boundary';
  await click('#private-button');await until(async()=>!!privateMode.current&&!privateMode.busy&&await js('MouseTest.model.privateMode===true'),'actual private mode',20000);const privateState=await js('MouseNative.passwords("state").then(s=>({blocked:s.available===false&&s.unlocked===false}),()=>({blocked:true}))');assert.equal(privateState.blocked,true);assert.equal(await js('!document.querySelector("#passwords-button")||document.querySelector("#passwords-button").hidden'),true);
  await click('#private-button');await until(async()=>!privateMode.current&&!privateMode.busy&&await js('MouseTest.model.privateMode===false'),'normal profile restored',20000);assert.equal((await status()).unlocked,false);Object.assign(proof.privateGuard,{enteredViaNative:true,blocked:true,iconHidden:true,lockedAfterReturn:true});
 }catch(caught){error=caught;proof.failure={stage:proof.stage,type:caught.name||'Error'};}
 finally{
  try{if(privateMode.current)await bounded(privateMode.toggle(),20000,'leave owned private fixture');await js('MouseTest.passwordsUI.close();MouseTest.settingsUI.close()');for(const page of owned)if(browser.tabs.has(page.id))await js(`MouseNative.desktops('close-tab',{id:${JSON.stringify(page.id)}})`);await js('MouseFlush().then(()=>true)');Object.assign(bank,new(require('./mouse-desktops.cjs').DesktopBank)(savedBank,preferences));browser.emit();await js(`(async()=>{const initial=await MouseNative.init();Object.assign(MouseTest.model,${JSON.stringify(preferences)});MouseTest.model.state=initial.state;MouseTest.renderTree();MouseTest.renderAISites();MouseTest.applySide();MouseTest.save();MouseTest.requestLayout();await MouseFlush();})()`);await browser.save();await store.queue;assert.deepEqual(bank.snapshot(),savedBank);assert.deepEqual([...browser.tabs.keys()].sort(),[...beforePages.keys()].sort());for(const [id,before]of beforePages){const after=browser.get(id);assert.equal(after,before.page);assert.equal(after.view.webContents,before.wc);assert.equal(after.view.webContents.getURL(),before.url);assert.equal(after.navigationEpoch||0,before.epoch);}assert.equal(accountService.snapshot()?.accountId,2);win.setBounds(bounds);Object.assign(proof.preservation,{workspaceRestored:true,sameAccount:true,ownedPagesClosed:true});
   if(syncSuspended){assert.deepEqual(require('./mouse-config-sync.cjs').exportWorkspace(await store.get(null)),originalWorkspace);accountSync.start();syncSuspended=false;await bounded(accountSync.tick(),12000,'restore real account sync');assert.equal(accountSync.state().phase,'synced');const remote=await bounded(accountService.request('GET','/sync'),12000,'restored remote workspace');assert.deepEqual(remote.state,originalWorkspace);proof.preservation.realSyncRestored=true;}
   if(server)await bounded(closeFixtureServer(server),3000,'vault fixture server');}
  catch(cleanup){error??=cleanup;proof.cleanupFailure={type:cleanup.name||'Error'};}
  finally{if(syncSuspended)accountSync.start();}
  proof.completedAt=Date.now();proof.elapsedMs=proof.completedAt-proof.startedAt;proof.completed=!error;if(!error)await validateAndSaveVaultProof(proof,save);else await save();
 }
 if(error)throw Error('Installed account-bound vault UI failed; sanitized raw receipt '+REPORT);return proof;
}
async function profileBoundary(ctx){
 const {app,win,browser,store,accountService,passwordVault,passwordManager,profileContext,accountDirectory,output,runId}=ctx;
 const {pageHTML,fixtureWindowBounds,closeFixtureServer}=require('./mouse-631-smoke-helpers.cjs'),{screen}=require('electron');
 assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.65');assert.equal(process.env.CI,'true');assert.equal(accountService.snapshot(),null);assert.equal(profileContext.active,null);assert.equal(profileContext.guestIsolated,true);assert.match(profileContext.guestGeneration,/^[a-f0-9]{32}$/);assert.equal(path.resolve(app.getPath('userData')),path.resolve(accountDirectory));assert.equal(path.resolve(accountDirectory),path.resolve(profileContext.directory));assert.notEqual(path.resolve(accountDirectory),path.resolve(profileContext.directoryFor(2)));
 const proof={schema:1,version:app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,runId,accountId:null,packaged:true,physicalUserDeviceVerified:false,startedAt:Date.now(),completed:false,nativeInputs:[],fieldInputs:[]},c=await controls(ctx,proof,60000),{js,until,click,text,bounded}=c;
 const bank=browser.mouseDesktops.bank,savedBank=bank.snapshot(),preferences=await js('MouseTest.prefs()'),beforePages=new Map([...browser.tabs.values()].map(page=>[page.id,{page,wc:page.view.webContents,url:page.view.webContents.getURL(),epoch:page.navigationEpoch||0}])),bounds=win.getBounds(),owned=[];
 const noVaultFile=async()=>{try{await fs.stat(path.join(accountDirectory,'mouse-credentials.enc'));return false;}catch(error){if(error.code==='ENOENT')return true;throw error;}};
 let server,error;
 try{
  await js('MouseTest.desktopUI.close({immediate:true});MouseTest.restorePane();MouseNative.window("pane-restore")');win.setBounds(fixtureWindowBounds(screen.getDisplayMatching(win.getBounds()).workArea,win.getMinimumSize()));
  await c.open();const state=await js('MouseNative.passwords("state")');assert.equal(state.accountLoginRequired,true);assert.equal(state.configured,false);assert.equal(state.unlocked,false);assert.equal(state.count,0);assert.equal((await passwordVault.status()).accountId,null);
  const observed=await js('('+ui.toString()+')()');assert.equal(observed.entries,0);assert.equal(observed.setupHidden,true);assert.equal(observed.noExtraPasswordField,true);assert.equal(observed.noFooterKey,true);assert.equal(await noVaultFile(),true);
  Object.assign(proof,{actualRotatedGuest:true,priorAccountDirectoryExcluded:true,accountLoginRequired:true,visibleEntries:0,oldVaultUnavailable:true,extraMasterSetupHidden:true,noFooterKey:true});await c.close();
  server=http.createServer((_request,response)=>{response.setHeader('content-type','text/html; charset=utf-8');response.end(formHTML(pageHTML(0)));});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const result=await browser.command('open',{url:'http://127.0.0.1:'+server.address().port+'/page/0/',lane:'main'}),page=browser.get(result.id);owned.push(page);
  const pageJS=code=>bounded(page.view.webContents.executeJavaScript(code),10000,'656 guest owned form');await until(async()=>!page.loading&&!page.error&&await pageJS('!!globalThis.mouse631'),'guest owned form load',15000);
  const tree=require('./mouse/layout.js').preset(1),leaf=require('./mouse/layout.js').leaves(tree)[0];await js(`Object.assign(MouseTest.model,{tree:${JSON.stringify(tree)},slots:${JSON.stringify({[leaf]:page.id})},active:${JSON.stringify(leaf)},classicTabId:'',aiOpen:false,libraryOpen:false,focusPane:'',focusAI:false});MouseTest.renderTree();MouseTest.renderAISites();MouseTest.applySide();MouseTest.requestLayout();MouseTest.save()`);await until(()=>page.visible&&page.bounds.width>200&&page.bounds.height>450,'guest owned form visible');
  await until(()=>!!passwordManager.pages.get(page.view.webContents.id)?.nonce,'guest real password preload ready');await text('#owned656-user','owned56-guest-'+randomUUID(),page);await text('#owned656-password','Owned guest site '+randomUUID(),page);await click('#owned656-submit',{record:page});
  await until(()=>js('document.querySelector("#password-save-prompt").open&&!document.querySelector("#password-save-register").hidden&&!document.querySelector("#password-save-login").hidden&&document.querySelector("#password-save-now").hidden'),'actual guest save offer');assert.equal(await pageJS('owned656Submits.length===1&&owned656Submits[0].trusted'),true);
  const explanation=await js('document.querySelector("#password-save-explanation").textContent');assert.match(explanation,/только на этом устройстве|stay on this device/);assert.match(explanation,/паролем Mouse ID|Mouse ID password/);assert.match(explanation,/повторите вход на сайте|sign in to this website again/);
  assert.equal(passwordManager.pending.size,0);assert.equal((await passwordVault.status()).configured,false);assert.equal(await noVaultFile(),true);assert.equal(await js('document.querySelector("#password-save-prompt").querySelectorAll("input").length'),0);
  Object.assign(proof,{guestOfferedFromTrustedSubmit:true,localOnlyExplained:true,sameMouseIdExplained:true,repeatSiteSignInExplained:true,noGuestCredentialRetained:true,noGuestVaultCreated:true});
  proof.capture=await captureSurface(ctx,c,{filename:'mouse-645-account-02-vault-guest.png',selectors:['#password-save-prompt header','#password-save-explanation'],backgroundSelector:'#password-save-prompt'});
  await click('#password-save-register');await until(()=>js('document.querySelector("#settings-dialog").open&&!document.querySelector("#mouse-account-register").hidden&&!document.querySelector("#password-save-prompt").open'),'Create Mouse ID opens real registration in Settings');
  assert.equal(await js('[...document.querySelectorAll("#mouse-account-register input")].every(input=>!input.value)'),true);assert.equal(accountService.snapshot(),null);assert.equal(passwordManager.pending.size,0);assert.equal(await noVaultFile(),true);Object.assign(proof,{createIdOpened:true,registrationFieldsEmpty:true,noPendingTransfer:true});
  await click('#settings-dialog [data-close-dialog]');await until(()=>js('!document.querySelector("#settings-dialog").open'),'guest Settings closed');
 }catch(caught){error=caught;proof.failure={type:caught.name||'Error'};}
 finally{
  try{
   // Preserve the parent same-process account fixture and its actual rotated
   // guest. This test opens registration; the parent still registers B itself.
   await js('MouseTest.passwordsUI.close();MouseTest.settingsUI.close();document.querySelector("#password-save-prompt")?.close()');for(const page of owned)if(browser.tabs.has(page.id))await js(`MouseNative.desktops('close-tab',{id:${JSON.stringify(page.id)}})`);await js('MouseFlush().then(()=>true)');Object.assign(bank,new(require('./mouse-desktops.cjs').DesktopBank)(savedBank,preferences));browser.emit();
   await js(`(async()=>{const initial=await MouseNative.init();Object.assign(MouseTest.model,${JSON.stringify(preferences)});MouseTest.model.state=initial.state;MouseTest.renderTree();MouseTest.renderAISites();MouseTest.applySide();MouseTest.save();MouseTest.requestLayout();await MouseFlush();})()`);await browser.save();await store.queue;assert.deepEqual(bank.snapshot(),savedBank);assert.deepEqual([...browser.tabs.keys()].sort(),[...beforePages.keys()].sort());
   for(const [id,before]of beforePages){const after=browser.get(id);assert.equal(after,before.page);assert.equal(after.view.webContents,before.wc);assert.equal(after.view.webContents.getURL(),before.url);assert.equal(after.navigationEpoch||0,before.epoch);}
   assert.equal(accountService.snapshot(),null);assert.equal(profileContext.active,null);assert.equal(path.resolve(app.getPath('userData')),path.resolve(accountDirectory));assert.equal(passwordManager.pending.size,0);assert.equal(await noVaultFile(),true);win.setBounds(bounds);proof.workspaceRestored=true;
   if(server)await bounded(closeFixtureServer(server),3000,'guest vault fixture server');
  }catch(cleanup){error??=cleanup;proof.cleanupFailure={type:cleanup.name||'Error'};}
  proof.completedAt=Date.now();proof.elapsedMs=proof.completedAt-proof.startedAt;proof.completed=!error;if(!error)assertBoundary(proof);await fs.writeFile(path.join(output,BOUNDARY),JSON.stringify(proof,null,2)+'\n',{mode:0o600});
 }
 if(error)throw Error('Installed guest profile vault boundary failed; sanitized raw receipt '+BOUNDARY);return proof;
}
module.exports=run;module.exports.profileBoundary=profileBoundary;module.exports.assertProof=assertProof;module.exports.assertBoundary=assertBoundary;module.exports.vaultListReadiness=vaultListReadiness;module.exports.assertResultReadiness=assertResultReadiness;module.exports.waitForVaultList=waitForVaultList;module.exports.vaultSearchReadiness=vaultSearchReadiness;module.exports.waitForVaultSearch=waitForVaultSearch;module.exports.validateAndSaveVaultProof=validateAndSaveVaultProof;module.exports.constants={REPORT,BOUNDARY};
