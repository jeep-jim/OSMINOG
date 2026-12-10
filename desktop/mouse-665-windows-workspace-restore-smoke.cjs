'use strict';
// Windows continuation of the real installed owner fixture. Its first three launches
// remain untouched. These additional launches use the same installed package,
// private profile, HTTP/SQLite identity service, Chromium cookies and OS vault.
const assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path');
const {createHash,randomBytes}=require('node:crypto');
const {readPrivateJSON,writePrivateJSON}=require('./mouse-profile-context.cjs');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const phases=['b','return-a','restored-a'];
const plainAccount=account=>{const state=account.state();return{phase:state.phase,accountId:state.accountId,recoveryPending:state.recoveryPending,busy:state.busy};};
function syncJSON(filename,value,{io=fs,platform=process.platform}={}){
 const parent=path.dirname(filename),before=io.lstatSync(parent);assert.ok(before.isDirectory()&&!before.isSymbolicLink());
 const temporary=filename+'.'+randomBytes(8).toString('hex')+'.tmp',fd=io.openSync(temporary,'wx',0o600);
 try{io.writeFileSync(fd,JSON.stringify(value));io.fsyncSync(fd);}finally{io.closeSync(fd);}
 io.renameSync(temporary,filename);
 // Node cannot open/fsync a Windows directory. The actual report file was
 // flushed before atomic rename; retain the same directory-reparse guard.
 const after=io.lstatSync(parent);assert.ok(after.isDirectory()&&!after.isSymbolicLink());
 if(platform!=='win32'){const directory=io.openSync(parent,'r');try{io.fsyncSync(directory);}finally{io.closeSync(directory);}}
}
function sameLive(before,after){assert.deepEqual(after,before,'The current native documents, drafts, rooms, cookies and paths remain unchanged');}
function fileFacts(directory,files){
 const names=[];const walk=current=>{for(const entry of fs.readdirSync(current,{withFileTypes:true})){const filename=path.join(current,entry.name);assert.equal(entry.isSymbolicLink(),false);if(entry.isDirectory())walk(filename);else{assert.equal(entry.isFile(),true);names.push(path.relative(directory,filename).split(path.sep).join('/'));assert.ok(names.length<=512);}}};walk(directory);assert.deepEqual(names.sort(),files.map(file=>file.relative));
 return files.map(old=>{const filename=path.join(directory,old.relative),stat=fs.lstatSync(filename,{bigint:true});assert.ok(stat.isFile()&&!stat.isSymbolicLink());const bytes=fs.readFileSync(filename);assert.equal(bytes.length,old.size);assert.equal(sha(bytes),old.sha256);assert.equal(String(stat.ino),old.inode);assert.equal(String(stat.mtimeNs),old.mtimeNs);return{relative:old.relative,size:bytes.length,sha256:sha(bytes),inode:String(stat.ino),mtimeNs:String(stat.mtimeNs)};});
}
module.exports=async function restoreSmoke(ctx){
 const {app,win,browser,desktopService,profileContext,accountService,accountSync,passwordVault,passwordManager,globalCapture}=ctx;
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(app.getVersion(),'6.0.65');assert.equal(app.isPackaged,true);assert.ok(process.argv.includes('--mouse-665-owner-read'));
 const config=await readPrivateJSON(process.env.MOUSE_665_OWNER_CONFIG),statePath=path.resolve(process.env.MOUSE_665_RESTORE_STATE);
 assert.equal(config.schema,1);assert.equal(config.fixtureOnly,true);assert.equal(profileContext.base,config.profile);assert.equal(statePath,path.join(path.dirname(process.env.MOUSE_665_OWNER_CONFIG),'workspace-restore-private.json'));assert.ok(!statePath.startsWith(config.output+path.sep));
 const privateStat=fs.lstatSync(statePath);assert.ok(privateStat.isFile()&&!privateStat.isSymbolicLink()&&privateStat.nlink===1);const privateFD=fs.openSync(statePath,'r');try{const checked=require('./mouse-platform.node').privateFile(privateFD,statePath,false);assert.equal(checked.private,true);assert.equal(checked.ownerTrusted,true);}finally{fs.closeSync(privateFD);}
 const state=await readPrivateJSON(statePath),phase=state.phase;assert.equal(state.schema,1);assert.equal(state.fixtureOnly,true);assert.ok(phases.includes(phase));
 const fixture=config.accountFixture,origin=fixture.pageOrigin||fixture.origin;assert.equal(new URL(origin).hostname,'127.0.0.1');
 const output=config.output,prefix='workspace65-'+phase,filename=path.join(output,prefix+'.json'),native=require('./mouse-665-windows-input.cjs').createWindowsInput65();
 const mainHwnd=win.getNativeWindowHandle().readBigUInt64LE().toString();assert.notEqual(mainHwnd,'0');let observedProcess=null;
 const dialogBridge=createNativeDialogBridge({output,pid:process.pid,mainHwnd,creation:()=>observedProcess?.creationTime100ns,executable:process.execPath});
 const helpers=require('./mouse-645-account-smoke.cjs'),js=source=>win.webContents.executeJavaScript(source);
 const base={schema:1,version:'6.0.65',phase,fixtureOnly:true,actualInstalled:true,physicalUserDeviceVerified:false,pid:process.pid,mainHwnd,platform:process.platform,arch:process.arch,executable:process.execPath,executableSha256:sha(await fsp.readFile(process.execPath)),source:config.source,execution:config.execution,package:config.package,installed:config.installed,startedAt:Date.now()};
 assert.equal(base.executableSha256,config.installed.executableSha256);
 const entry=path.join(output,prefix+'-entry.json');await fsp.writeFile(entry,JSON.stringify(base)+'\n',{flag:'wx',mode:0o600});const entrySha256=sha(await fsp.readFile(entry));
 const proof={...base,nativeInputs:[],fieldInputs:[],captures:[],dialogs:[],checks:{},passed:false};let completed=false,beforeQuit=null;
 const save=()=>writePrivateJSON(filename,proof);
 const until=async(check,label,ms=15000)=>{const end=Date.now()+ms;do{const value=await check();if(value)return value;await sleep(40);}while(Date.now()<end);throw Error('Workspace restore native timeout: '+label);};
 process.once('exit',code=>syncJSON(path.join(output,prefix+'-exit.json'),{...base,entrySha256,completed,code,endedAt:Date.now()}));
 const selector=()=>JSON.parse(fs.readFileSync(profileContext.marker,'utf8'));
 const selection=()=>({value:selector(),sha256:sha(fs.readFileSync(profileContext.marker))});
 const sealExit=check=>{
  beforeQuit=()=>{try{check();proof.passed=true;proof.completedAt=Date.now();syncJSON(filename,proof);completed=true;console.log('MOUSE_665_WORKSPACE_'+phase.toUpperCase().replaceAll('-','_')+'_PASS');}
   catch(error){proof.failure={name:error.name,message:error.message};proof.completedAt=Date.now();syncJSON(filename,proof);completed=false;}};
  app.prependOnceListener('before-quit',beforeQuit);
 };
 const awaitNativeExit=deadline=>new Promise((_,reject)=>setTimeout(()=>reject(Error('Workspace restore expected the actual native process to exit')),Math.max(0,deadline-Date.now())));
 const {fixtureControl,fixtureRequest}=require('./mouse-665-windows-account-smoke.cjs');
 const control=deny=>fixtureControl(fixture,deny);
 const focus=async()=>{app.focus({steal:true});win.show();win.focus();win.webContents.focus();await until(()=>win.isFocused()&&win.webContents.isFocused(),'owning shell focus');};
 const click=async(selector,options={})=>{await focus();await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"nearest",inline:"nearest"});new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');return helpers.postNativeClick({selector,win,nativeInput:native,js,until:options.until||until,beforePost:options.beforePost,ledger:proof.nativeInputs});};
 const type=(selector,value)=>helpers.replaceAccountControlText({selector,value,win,js,until,proof,click:options=>click(selector,options)});
 const openAccount=async()=>{if(!await js('document.querySelector("#settings-dialog").open'))await click('#settings-button');await until(()=>js('!document.querySelector("#settings-profile-open").disabled'),'account available');if(!await js('MouseTest.settingsUI.account?.isOpen()===true'))await click('#settings-profile-open');await until(()=>js('MouseTest.settingsUI.account?.isOpen()===true&&document.querySelector("#mouse-account-notice").hidden'),'account pane ready');};
 const closeAccount=async()=>{if(await js('document.querySelector("#settings-dialog").open'))await click('#settings-dialog [data-close-dialog]');await until(()=>js('!document.querySelector("#settings-dialog").open'),'account closes');};
 const capture=async(name,dialog)=>{
  const secretFree=async()=>assert.equal(await js('[...document.querySelectorAll("[data-account-secret]")].every(e=>!e.value)&&!document.querySelector("#mouse-recovery-key")?.textContent&&!document.querySelector(".password-revealed")'),true);
  const {captureOwnClient}=require('./mouse-665-windows-window-capture.cjs');
  let owned;
  if(name==='a-restored'){
   assert.equal(phase,'restored-a');assert.ok(!dialog);proof.restoreReadiness={};
   owned=await captureRestoredClient(win,globalCapture,{mainHwnd,proof:proof.restoreReadiness,secretFree});
  }else{
   await secretFree();
   owned=dialog?await captureModalClient(win,globalCapture,{observe:options=>dialogBridge.observe(options),expected:dialog,creation:observedProcess.creationTime100ns}):await captureOwnClient(win,globalCapture);
  }
  const png=owned.png,file='workspace65-'+name+'.png';await fsp.writeFile(path.join(output,file),png,{flag:'wx',mode:0o600});
  const row={file,bytes:png.length,shellWebContentsId:win.webContents.id,sha256:sha(png),width:owned.width,height:owned.height,pid:process.pid,source:owned.source,backend:'desktopCapturer',contentBounds:owned.window.contentBounds,window:owned.window,secretFree:true,capturedAt:Date.now()};
  if(dialog){const file='workspace65-'+name+'-display.png';await fsp.writeFile(path.join(output,file),owned.displayPng,{flag:'wx',mode:0o600});row.displayCapture={file,bytes:owned.displayPng.length,sha256:sha(owned.displayPng),...owned.window.sourcePixelSize};}
  proof.captures.push(row);return row;
 };
 const snapshot=async(ids,cookieName)=>{
  const pages=[];for(const id of ids){const tab=browser.get(id),wc=tab.view.webContents;assert.equal(wc.isDestroyed(),false);const value=await wc.executeJavaScript('('+require('./mouse-665-windows-account-smoke.cjs').pageSnapshot.toString()+')()');assert.equal(value.fixture,true);pages.push({tabId:id,webContentsId:wc.id,navigationEpoch:tab.navigationEpoch||0,...value});}
  const bank=desktopService.bank.snapshot();return structuredClone({pid:process.pid,directory:profileContext.directory,userData:app.getPath('userData'),sessionData:app.getPath('sessionData'),sessionStoragePath:browser.session.storagePath,pages,rooms:{active:bank.active,items:bank.items.map(({id,name,layout})=>({id,name,layout})),members:bank.members},cookies:(await browser.session.cookies.get({url:origin,name:cookieName})).map(({name,value,path,domain})=>({name,valueHash:sha(value),path,domain}))});
 };
 const seed=async(label,count,cookieName,cookieValue)=>{
  assert.equal((await browser.session.cookies.get({url:origin,name:'mouse665_session'})).length,0);assert.equal((await browser.session.cookies.get({url:origin,name:'mouse665_restore_b'})).length,0);
  await js('MouseTest.changeLayout('+count+');true');const panes=require('./mouse/layout.js').leaves(await js('MouseTest.model.tree')),ids=[];
  for(let i=0;i<count;i++){
   const value=await js('MouseTest.openPage('+JSON.stringify(origin+'/fixture/chat?i='+i)+','+JSON.stringify(panes[i])+')'),tab=browser.get(value.id),wc=tab.view.webContents;ids.push(value.id);
   await until(()=>wc.executeJavaScript('globalThis.mouse665ChatFixture===true').catch(()=>false),'actual current document');
   await wc.executeJavaScript('localStorage.setItem('+JSON.stringify('mouse665_chat_'+i)+','+JSON.stringify(label+'-local-'+i)+');document.cookie='+JSON.stringify(cookieName+'='+cookieValue+'; Path=/; Max-Age=86400; SameSite=Lax')+';globalThis.__mouse665DraftInput=[];document.querySelector("#mouse665-draft").addEventListener("input",e=>__mouse665DraftInput.push({type:e.type,trusted:e.isTrusted}));document.querySelector("#mouse665-draft").focus();true');
   wc.focus();await wc.insertText(label+' unsent draft '+i);assert.ok((await wc.executeJavaScript('__mouse665DraftInput')).some(event=>event.type==='input'&&event.trusted));
  }
  await js('MouseFlush()');await browser.save();await desktopService.flush();await browser.session.cookies.flushStore();browser.session.flushStorageData();return ids;
 };
 const preserved=(name,directory)=>{const manifest=JSON.parse(fs.readFileSync(path.join(output,'workspace65-'+name+'-closed-files.json'),'utf8'));assert.equal(manifest.directory,directory);return{manifest:'workspace65-'+name+'-closed-files.json',sha256:sha(fs.readFileSync(path.join(output,'workspace65-'+name+'-closed-files.json'))),files:fileFacts(directory,manifest.files)};};
 const openConfirmation=async()=>{
  await until(()=>js('document.querySelectorAll("#mouse-workspace-choices [data-workspace-choice]").length===1&&!document.querySelector("#mouse-workspace-restore").hidden'),'one previous A workspace');
  await click('#mouse-workspace-choices [data-workspace-choice]');
  const observation=await until(async()=>{const value=await dialogBridge.observe();return value.dialog?value:null;},'real owned Windows restore confirmation');
  assertDialogObservation(observation,{pid:process.pid,mainHwnd,creation:observedProcess.creationTime100ns,executable:process.execPath,modal:true});
  const buttons=observation.dialog.buttons,cancel=buttons.find(row=>row.title==='Отмена'),restore=buttons.find(row=>row.title==='Восстановить и перезапустить');
  assert.ok(cancel&&restore);assert.equal(cancel.defaultButton,true);assert.equal(restore.defaultButton,false);return{observation,buttons,cancel,restore};
 };
 const keepDialog=row=>{const prior=proof.dialogs.find(value=>value.nativeReceipt.file===row.nativeReceipt.file);if(prior){assert.deepEqual(prior,row);return prior;}proof.dialogs.push(row);return row;};
 const postDialog=async(dialog,chosen)=>keepDialog(await dialogBridge.click(dialog.observation,chosen));
 try{
  const observed=await until(async()=>readPrivateJSON(path.join(output,prefix+'-observed.json')),'independent installed process acknowledgement',18000);assert.equal(observed.pid,process.pid);assert.equal(observed.executable,process.execPath);assert.equal(observed.entrySha256,entrySha256);assert.match(observed.creationTime100ns,/^[1-9][0-9]{15,19}$/);observedProcess=observed;
  await js('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')()');
  const oldA=JSON.parse(fs.readFileSync(path.join(output,'account665-write.json'),'utf8'));assert.equal(oldA.completed,true);state.accountA=oldA.accountId;
  proof.previousA={accountId:oldA.accountId,directory:oldA.directory,sessionStoragePath:oldA.sealed.sessionStoragePath,receipt:'account665-write.json',sha256:sha(fs.readFileSync(path.join(output,'account665-write.json')))};
  if(phase==='b'){
   assert.deepEqual(plainAccount(accountService),{phase:'guest',accountId:null,recoveryPending:false,busy:false});assert.notEqual(profileContext.directory,oldA.directory);
   const ids=await seed('B',1,'mouse665_restore_b',state.cookieB);proof.before=await snapshot(ids,'mouse665_restore_b');
   await openAccount();await click('[data-account-mode="register"]');await type('#mouse-register-name','Mouse65 second owned account');await type('#mouse-register-password',state.passwordB);await type('#mouse-register-confirm',state.passwordB);proof.registerAt=Date.now();await click('#mouse-account-register button[type="submit"]');
   await until(()=>accountService.recoveryPending&&!accountService.busy,'B real service registration');state.accountB=accountService.state().accountId;assert.notEqual(state.accountB,oldA.accountId);await click('#mouse-recovery-ack');await until(()=>!accountService.recoveryPending&&!accountService.busy,'B registration acknowledged');await closeAccount();proof.afterSignup=await snapshot(ids,'mouse665_restore_b');sameLive(proof.before,proof.afterSignup);
   const history=await js('MouseNative.account("workspace-history")');assert.equal(history.accountId,state.accountB);assert.deepEqual(history.choices,[]);proof.history=history;
   await passwordVault.unlock({method:'password',password:state.passwordB});await passwordVault.upsert({origin,username:'mouse65-owned-B',password:state.siteSecretB,title:'Owned B preservation fixture'});const savedB=await passwordVault.list({query:'mouse65-owned-B'});assert.equal(savedB.items.length,1);assert.equal(savedB.items[0].origin,origin);assert.equal(savedB.items[0].username,'mouse65-owned-B');passwordVault.lock();await passwordManager.flush();
   assert.equal(passwordVault.state().accountId,state.accountB);assert.equal(passwordVault.state().configured,true);assert.equal(passwordVault.state().unlocked,false);state.directoryB=profileContext.directory;state.phase='return-a';await writePrivateJSON(statePath,state);
   proof.account=plainAccount(accountService);proof.directory=profileContext.directory;proof.sessionStoragePath=browser.session.storagePath;proof.vault={method:'real PasswordVault unlock/upsert and OS-protected device-save merge',configured:true,accountId:state.accountB,unlocked:false};proof.selector=selection();proof.logoutAt=Date.now();await capture('b-before-logout');
   sealExit(()=>{assert.equal(accountService.state().phase,'guest');assert.equal(selector().accountId,null);proof.afterLogout=plainAccount(accountService);proof.exitSelector=selection();});
   const exitDeadline=Date.now()+25000;await save();await accountService.operation('logout');await awaitNativeExit(exitDeadline);
  }else if(phase==='return-a'){
   assert.equal(accountService.state().phase,'guest');assert.equal(profileContext.active,null);assert.notEqual(profileContext.directory,state.directoryB);assert.notEqual(profileContext.directory,oldA.directory);proof.bPreservedAtStart=preserved('b',state.directoryB);
   const ids=await seed('Current A',2,'mouse665_restore_current',state.cookieCurrent);state.currentIds=ids;state.currentDirectory=profileContext.directory;proof.before=await snapshot(ids,'mouse665_restore_current');
   await openAccount();await click('[data-account-mode="login"]');await type('#mouse-login-id',String(oldA.accountId));await type('#mouse-login-password',fixture.password);proof.loginAt=Date.now();await click('#mouse-account-login button[type="submit"]');await until(()=>accountService.state().phase==='authenticated'&&accountService.state().accountId===oldA.accountId&&!accountService.busy,'A login in the current live guest');await closeAccount();proof.afterLogin=await snapshot(ids,'mouse665_restore_current');sameLive(proof.before,proof.afterLogin);proof.account=plainAccount(accountService);proof.selectionBefore=selection();
   const rows=profileContext.history(oldA.accountId);assert.equal(rows.length,1);assert.equal(rows[0].directory,undefined);assert.equal(rows[0].accountId,oldA.accountId);assert.equal(profileContext._storagePath(rows[0].storage),oldA.directory);proof.historyRows=rows.map(row=>({accountId:row.accountId,storage:row.storage,savedAt:row.savedAt}));
   let foreign;try{profileContext.history(state.accountB);}catch(error){foreign={rejected:true,code:error.code};}assert.deepEqual(foreign,{rejected:true,code:'ACCOUNT_PROFILE_CHANGED'});proof.foreignOwner=foreign;
   const rejectChoice=async choiceId=>{const value=await js('MouseNative.account("restore-workspace",'+JSON.stringify({choiceId,locale:'ru'})+').then(()=>({rejected:false}),error=>({rejected:true,message:String(error.message)}))');assert.equal(value.rejected,true);assert.match(value.message,/устарело/);return value;};
   proof.unknownChoice=await rejectChoice('0'.repeat(48));const oldChoice=await js('MouseNative.account("workspace-history")');assert.equal(oldChoice.choices.length,1);proof.reauthAt=Date.now();await js('MouseNative.account("login",'+JSON.stringify({accountId:oldA.accountId,password:fixture.password})+').then(()=>true)');proof.staleChoice=await rejectChoice(oldChoice.choices[0].id);proof.afterRefusal=await snapshot(ids,'mouse665_restore_current');sameLive(proof.before,proof.afterRefusal);
   proof.denial=await control(true);try{await assert.rejects(accountService.request('GET','/me'));proof.offlineHistory=await js('MouseNative.account("workspace-history")');assert.equal(proof.offlineHistory.accountId,oldA.accountId);assert.equal(proof.offlineHistory.choices.length,1);assert.equal(accountService.state().phase,'authenticated');}finally{proof.connectionRestored=await control(false);}
   await openAccount();await until(()=>js('!document.querySelector("#mouse-workspace-restore").hidden'),'previous workspace card');await capture('a-offer');await click('#mouse-workspace-later');assert.equal(await js('document.querySelector("#mouse-workspace-restore").hidden'),true);await closeAccount();proof.afterLater=await snapshot(ids,'mouse665_restore_current');sameLive(proof.before,proof.afterLater);proof.selectionAfterLater=selection();assert.deepEqual(proof.selectionAfterLater,proof.selectionBefore);
   await openAccount();const cancel=await openConfirmation();await capture('a-cancel-dialog',cancel.observation);const cancelInput=await postDialog(cancel,cancel.cancel);cancelInput.after=await until(async()=>{const value=await dialogBridge.observe();return value.dialog===null?value:null;},'actual User32 Cancel closes the owned confirmation');assertDialogObservation(cancelInput.after,{pid:process.pid,mainHwnd,creation:observedProcess.creationTime100ns,executable:process.execPath,modal:false});assert.ok(cancelInput.after.observedAt>=cancelInput.observedAt);await until(()=>js('!document.querySelector("#mouse-workspace-later").disabled'),'cancelled action settles');await closeAccount();proof.afterCancel=await snapshot(ids,'mouse665_restore_current');sameLive(proof.before,proof.afterCancel);proof.selectionAfterCancel=selection();assert.deepEqual(proof.selectionAfterCancel,proof.selectionBefore);proof.bPreservedBeforeRestore=preserved('b',state.directoryB);
   state.phase='restored-a';await writePrivateJSON(statePath,state);await openAccount();const confirm=await openConfirmation();await capture('a-restore-dialog',confirm.observation);proof.beforeExplicit=await snapshot(ids,'mouse665_restore_current');sameLive(proof.before,proof.beforeExplicit);proof.explicitAt=Date.now();
   let confirmInput;sealExit(()=>{const remaining=exitDeadline-Date.now();assert.ok(remaining>0,'Explicit restore exceeded its existing native exit deadline');if(!confirmInput)confirmInput=keepDialog(dialogBridge.readAtExit(confirm.observation,confirm.restore,{timeoutMs:Math.min(1000,remaining)}));assert.ok(confirmInput);const selected=selector();assert.equal(selected.v,5);assert.equal(selected.accountId,oldA.accountId);assert.equal(profileContext._storagePath(selected.selectedStorage),oldA.directory);assert.ok(selected.bindings.some(row=>row.accountId===oldA.accountId&&profileContext._storagePath(row.storage)===state.currentDirectory));assert.ok(selected.bindings.some(row=>row.accountId===state.accountB&&profileContext._storagePath(row.storage)===state.directoryB));proof.exitSelector=selection();proof.retainedCurrentDirectory=state.currentDirectory;});
   // The actual before-quit hook writes the complete final proof. An async
   // stdout callback after that hook must not start another file replacement.
   const exitDeadline=proof.explicitAt+25000;await save();confirmInput=await postDialog(confirm,confirm.restore);await awaitNativeExit(exitDeadline);
  }else{
   assert.equal(accountService.state().phase,'authenticated');assert.equal(accountService.state().accountId,oldA.accountId);assert.equal(profileContext.active,oldA.accountId);assert.equal(profileContext.directory,oldA.directory);assert.equal(browser.session.storagePath,oldA.sealed.sessionStoragePath);proof.account=plainAccount(accountService);proof.directory=profileContext.directory;proof.selector=selection();
   const ids=oldA.sealed.pages.map(page=>page.tabId);await until(()=>ids.every(id=>browser.get(id)),'original A tab identities restored');for(const id of ids)await until(()=>browser.get(id).view.webContents.executeJavaScript('globalThis.mouse665ChatFixture===true').catch(()=>false),'original A actual page');proof.restored=await snapshot(ids,'mouse665_session');assert.deepEqual(proof.restored.rooms,oldA.sealed.rooms);assert.deepEqual(proof.restored.cookies,oldA.sealed.cookies);for(let i=0;i<ids.length;i++){assert.equal(proof.restored.pages[i].tabId,oldA.sealed.pages[i].tabId);assert.equal(proof.restored.pages[i].url,oldA.sealed.pages[i].url);assert.equal(proof.restored.pages[i].local,oldA.sealed.pages[i].local);}
   proof.bPreserved=preserved('b',state.directoryB);proof.currentPreserved=preserved('return-a',state.currentDirectory);
   const file=path.join(profileContext.directory,'mouse-credentials.enc'),prior=JSON.parse(fs.readFileSync(path.join(output,'workspace65-a-vault-before.json'),'utf8'));assert.equal(sha(fs.readFileSync(file)),prior.sha256);assert.equal(passwordVault.state().accountId,oldA.accountId);assert.equal(passwordVault.state().unlocked,false);proof.primaryBeforeReveal={size:fs.statSync(file).size,sha256:sha(fs.readFileSync(file))};
   await passwordVault.unlock({method:'password',password:fixture.password});const listed=await passwordVault.list({query:'mouse65-owned-sign-in'}),originals=listed.items.filter(item=>item.username==='mouse65-owned-sign-in'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(item.origin));assert.equal(originals.length,1);const old=originals[0],grant=await passwordVault.authorize({id:old.id,purpose:'reveal'});assert.equal(grant.authorized,true);const secret=await passwordVault.reveal(old.id);assert.equal(secret,'Owned-website-fixture-65!');proof.vault={method:'explicit account-key PasswordVault unlock and authorized old-entry reveal',accountId:passwordVault.state().accountId,entryId:old.id,origin:old.origin,username:old.username,authorized:grant.authorized,exactOldSecret:true,secretLength:secret.length};passwordVault.lock();assert.equal(passwordVault.state().unlocked,false);proof.vault.unlockedAfter=false;
   proof.pointerParking=await parkOnChat({win,native,js,screen:require('electron').screen,views:ids.map(id=>browser.get(id).view)});
   await capture('a-restored');
   // Revoke only this disposable fixture session before the normal quit. This
   // is service cleanup, not a product Logout or a claimed fourth relaunch.
   await accountSync.stop();proof.fixtureSessionCleanup={startedAt:Date.now(),method:'POST',route:'/logout'};await fixtureRequest(fixture,()=>accountService.request('POST','/logout',{}));proof.fixtureSessionCleanup.completedAt=Date.now();
   const exitDeadline=Date.now()+25000;sealExit(()=>{assert.equal(selector().accountId,oldA.accountId);proof.exitSelector=selection();});await save();void js('MouseNative.window("quit")').catch(()=>{});await awaitNativeExit(exitDeadline);
  }
 }catch(error){completed=false;if(beforeQuit)app.removeListener('before-quit',beforeQuit);proof.failure={name:error.name,message:String(error.message).slice(0,1200)};proof.completedAt=Date.now();await save();await writePrivateJSON(path.join(output,prefix+'-failure.json'),{...base,error:proof.failure});throw error;}
};
module.exports.helpers={sameLive,fileFacts,syncJSON,assertDialogObservation,validateDialogClick,createNativeDialogBridge,readReceiptAtExit,captureModalClient,captureRestoredClient,parkOnChat};

// Restore leaves the cursor over the newly mounted grid. Preserve the
// original viewport. Move once to an owned chat body before screen observation
// so that native title tooltips are not requested by an idle pointer.
async function parkOnChat({win,native,screen,js,views}){
 const bounds=rectangle(win.getContentBounds(),true),before=screen.getCursorScreenPoint(),zoom=win.webContents.getZoomFactor();
 assert.ok(Number.isFinite(zoom)&&zoom>0&&win.isFocused());
 const previous=await js('(()=>{const e=document.elementFromPoint('+((before.x-bounds.x)/zoom)+','+((before.y-bounds.y)/zoom)+');return{titled:!!e?.closest("[title]")?.title,remove:!!e?.closest("[data-pane-action=remove]")};})()');
 const view=views.find(v=>{const b=v.getBounds();return v.getVisible()&&b.width>=100&&b.height>=100;});
 assert.ok(view,'One real visible restored chat required');
 const area=rectangle(view.getBounds(),true);
 assert.ok(area.x>=0&&area.y>=0&&area.x+area.width<=bounds.width&&area.y+area.height<=bounds.height);
 const target={x:bounds.x+area.x+Math.floor(area.width/2),y:bounds.y+area.y+Math.floor(area.height/2)};
 const safe='globalThis.mouse665ChatFixture===true&&!document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest("[title]")';
 assert.equal(await view.webContents.executeJavaScript(safe),true);
 assert.deepEqual(win.getContentBounds(),bounds);assert.deepEqual(view.getBounds(),area);assert.ok(win.isFocused()&&view.getVisible());
 const sent=native.testPointer(target.x,target.y);assert.equal(sent.warpResult,0);assert.equal(sent.postAccess,true);
 const actual=screen.getCursorScreenPoint();assert.deepEqual(actual,target);
 return{source:'User32',action:'move',bounds,before,previous,area,target,actual};
}


// The restored launch has no intervening UI. Its kernel acknowledgement and
// the four live documents do not establish an unobstructed foreground client.
// Wait passively before the single acquisition, sharing its existing deadline.
async function captureRestoredClient(win,globalCapture,{mainHwnd,proof,secretFree,runtime=process,screen,nativeImage,execFile=require('node:child_process').execFile,now=()=>performance.now()}){
 assert.equal(runtime.platform,'win32');assert.equal(runtime.arch,'x64');assert.equal(runtime.env.CI,'true');assert.ok(runtime.argv.includes('--mouse-665-owner-read'));
 const python=runtime.env.MOUSE_WINDOWS_TEST_PYTHON,driver=runtime.env.MOUSE_WINDOWS_TEST_DRIVER;
 assert.ok([python,driver,runtime.env.MOUSE_TEST_PROFILE].every(name=>path.win32.isAbsolute(name||'')));
 const {validateObservation,captureOwnClient}=require('./mouse-665-windows-window-capture.cjs');
 screen||=require('electron').screen;
 const start=now(),deadline=start+3500,remaining=()=>{const budget=deadline-now();assert.ok(budget>0,'Restored client not clear within the original capture deadline');return budget;};
 function bounds(){
  assert.ok(!win.isDestroyed()&&!win.webContents.isDestroyed()&&win.isVisible()&&!win.isMinimized()&&win.isFocused());
  assert.equal(win.getNativeWindowHandle().readBigUInt64LE().toString(),mainHwnd);
  return rectangle(screen.dipToScreenRect(win,win.getContentBounds()),true);
 }
 const request={schema:1,pid:runtime.pid,hwnd:mainHwnd,clientBounds:bounds()};
 Object.assign(proof,{attempts:0,overlaps:0,budgetMs:3500});
 for(;;){
  const budget=remaining();proof.attempts++;
  const response=await new Promise((resolve,reject)=>execFile(python,[driver,'--input','window-observe',JSON.stringify(request)],
   {env:{...runtime.env,MOUSE_664_WINDOWS_CAPTURE:'1',MOUSE_665_RESTORED_OVERLAP:'1'},encoding:'utf8',windowsHide:true,timeout:Math.ceil(budget),maxBuffer:65536},(error,stdout,stderr)=>{
    if(!error)return resolve(String(stdout));
    // Only the exact passive Z-order condition can be pending. A failed
    // capture, lost owner, driver error or another refusal is never retried.
    if(error.code===1&&!error.killed&&!stdout&&String(stderr).trimEnd().split(/\r?\n/).at(-1)==='RuntimeError: Visible window above Mouse overlaps the owned capture client'){
     const marker=String(stderr).match(/^MOUSE_665_COVER ([a-z]{1,24}) ([01])\r?$/m);
     if(marker)proof.cover={kind:marker[1],sameProcess:marker[2]==='1'};
     return resolve(null);
    }
    reject(Error('Restored client observation failed: '+(stderr||error.message)));
   }));
  remaining();assert.deepEqual(bounds(),request.clientBounds);
  if(response===null){proof.overlaps++;continue;}
  const lines=String(response).trim().split(/\r?\n/),marker='MOUSE_664_WINDOWS_WINDOW_OBSERVATION ';
  assert.equal(lines.length,2);assert.equal(lines[1],'MOUSE_WINDOWS_INPUT_OK');assert.ok(lines[0].startsWith(marker));
  proof.clear=validateObservation(JSON.parse(lines[0].slice(marker.length)),{pid:request.pid,hwnd:mainHwnd,physicalBounds:request.clientBounds});
  proof.elapsedMs=now()-start;remaining();await secretFree();assert.deepEqual(bounds(),request.clientBounds);
  return captureOwnClient(win,globalCapture,{runtime,screen,nativeImage,execFile,now,timeoutMs:remaining()});
 }
}

const DIALOG_SOURCE='User32 owned restore dialog',DIALOG_CLICK_SOURCE='User32 SendInput native dialog';
const MODAL_CAPTURE_SOURCE='Windows desktopCapturer owned modal screen crop';
const PROCESS_SOURCE='Win32 OpenProcess/QueryFullProcessImageNameW/GetProcessTimes/WaitForSingleObject/GetExitCodeProcess';
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const hwnd=value=>typeof value==='string'&&/^[1-9][0-9]{0,19}$/.test(value)&&BigInt(value)<2n**64n;
const windowsPath=value=>{assert.equal(typeof value,'string');return path.win32.normalize(value.startsWith('\\\\?\\')?value.slice(4):value).toLowerCase();};
function rectangle(value,physical=false){
 assert.deepEqual(Object.keys(value||{}).sort(),['height','width','x','y']);assert.ok(Object.values(value).every(physical?Number.isSafeInteger:finite));assert.ok(value.width>0&&value.height>0);
 if(physical)assert.ok(value.width*value.height<=16777216);return value;
}
function stableDialog(value){return Object.fromEntries(['schema','source','pid','mainHwnd','clientBounds','dialog'].map(key=>[key,value[key]]));}
function assertDialogObservation(value,{pid,mainHwnd,creation,executable,modal=true,physicalBounds}){
 assert.equal(value?.schema,1);assert.equal(value.source,DIALOG_SOURCE);assert.equal(value.pid,pid);assert.equal(value.mainHwnd,mainHwnd);assert.ok(hwnd(mainHwnd));
 assert.equal(value.dpiAwareness,'PER_MONITOR_AWARE_V2');rectangle(value.clientBounds,true);if(physicalBounds)assert.deepEqual(value.clientBounds,physicalBounds);
 assert.ok(finite(value.observedAt)&&value.observedAt>0);assert.match(creation,/^[1-9][0-9]{15,19}$/);
 const process=value.process;assert.equal(process?.source,PROCESS_SOURCE);assert.equal(process.pid,pid);assert.equal(process.creationTime100ns,creation);
 assert.equal(windowsPath(process.executable),windowsPath(executable));assert.equal(windowsPath(process.imagePath),windowsPath(executable));
 assert.equal(process.exitTime100ns,'0');assert.equal(process.waitResult,258);assert.equal(process.exitCode,259);assert.equal(process.terminated,false);assert.ok(finite(process.observedAt)&&process.observedAt<=value.observedAt);
 const order=value.zOrder;assert.equal(order?.limit,512);assert.equal(order.foreignOverlaps,0);assert.equal(order.reachedOwner,true);assert.ok(Number.isSafeInteger(order.above)&&order.above>=0&&order.above<=512);
 assert.equal(order.allowedDialogOverlaps,modal?1:0);
 if(!modal){assert.equal(value.dialog,null);return value;}
 const dialog=value.dialog;assert.ok(dialog&&hwnd(dialog.hwnd));assert.equal(dialog.ownerHwnd,mainHwnd);assert.equal(dialog.foreground,dialog.hwnd);assert.equal(dialog.className,'#32770');rectangle(dialog.bounds,true);
 assert.ok(Array.isArray(dialog.buttons)&&dialog.buttons.length>=2&&dialog.buttons.length<=8);assert.ok(Number.isSafeInteger(dialog.defaultResult)&&dialog.defaultResult>=0&&dialog.defaultResult<=0xffffffff);assert.equal(dialog.defaultResult>>>16,0x534b);
 const zeroIds=dialog.buttons.length===2&&dialog.buttons.every(button=>button.controlId===0);
 const handles=new Set(),controls=new Set();
 for(const button of dialog.buttons){
  assert.ok(hwnd(button.handle)&&!handles.has(button.handle));handles.add(button.handle);
  assert.equal(button.window,dialog.hwnd);assert.equal(button.pid,pid);assert.equal(button.enabled,true);
  assert.equal(typeof button.defaultButton,'boolean');rectangle(button.bounds,true);assert.equal(typeof button.title,'string');
  if(!zeroIds){assert.ok(Number.isSafeInteger(button.controlId)&&button.controlId>0&&!controls.has(button.controlId));controls.add(button.controlId);}
 }
 const cancel=dialog.buttons.filter(button=>button.title==='Отмена'),restore=dialog.buttons.filter(button=>button.title==='Восстановить и перезапустить');assert.equal(cancel.length,1);assert.equal(restore.length,1);
 assert.equal(cancel[0].defaultButton,true);assert.equal(restore[0].defaultButton,false);
 if(zeroIds){
  // A native TaskDialog can expose two zero child IDs. Require both independent button roles.
  assert.equal(dialog.defaultResult,0x534b0001);
  for(const [button,type,code] of [[cancel[0],1,0x2010],[restore[0],0,0x2020]]){
   assert.equal(button.controlError,0);assert.equal(button.windowId,0);
   assert.ok(Number.isSafeInteger(button.buttonStyle)&&button.buttonStyle>0&&button.buttonStyle<=0xffffffff);
   assert.equal(button.buttonStyle&0x58000000,0x50000000); // WS_VISIBLE | WS_CHILD, without WS_DISABLED
   assert.equal(button.buttonStyle&0xf,type);
   assert.ok(Number.isSafeInteger(button.dialogCode)&&button.dialogCode>=0&&button.dialogCode<=0xffff);
   assert.equal(button.dialogCode&0x2030,code); // DLGC_BUTTON with exactly one default/non-default role
  }
 }else assert.equal(dialog.defaultResult&0xffff,cancel[0].controlId);
 return value;
}
function validateDialogClick(value,expected,chosen,identity){
 assertDialogObservation(expected,{...identity,modal:true});assert.equal(value?.schema,1);assert.equal(value.source,DIALOG_CLICK_SOURCE);assert.equal(value.pid,identity.pid);assert.equal(value.mainHwnd,identity.mainHwnd);
 for(const observation of [value.before,value.beforePost]){assertDialogObservation(observation,{...identity,modal:true});assert.deepEqual(stableDialog(observation),stableDialog(expected));}
 assert.deepEqual(value.chosen,chosen);assert.ok(expected.dialog.buttons.some(button=>JSON.stringify(button)===JSON.stringify(chosen)));
 assert.ok(['Отмена','Восстановить и перезапустить'].includes(chosen.title));assert.equal(value.hitWindow,chosen.handle);
 const point={x:chosen.bounds.x+Math.floor(chosen.bounds.width/2),y:chosen.bounds.y+Math.floor(chosen.bounds.height/2)};assert.deepEqual(value.point,point);assert.deepEqual(value.cursor,point);
 assert.equal(value.sent,2);assert.equal(value.posted,true);assert.deepEqual(value.process,value.beforePost.process);
 assert.ok(finite(value.at)&&finite(value.observedAt)&&value.beforePost.observedAt<=value.at&&value.at<=value.observedAt);return value;
}
function readReceiptAtExit(filename,validate,{io=fs,now=()=>performance.now(),wait=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms),timeoutMs=1000}={}){
 assert.ok(finite(timeoutMs)&&timeoutMs>0&&timeoutMs<=1000);const deadline=now()+timeoutMs;let last;
 do{
  let descriptor;
  try{
   const before=io.lstatSync(filename,{bigint:true});assert.ok(before.isFile()&&!before.isSymbolicLink()&&before.nlink===1n&&before.size<=2n*1024n*1024n);
   descriptor=io.openSync(filename,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));const opened=io.fstatSync(descriptor,{bigint:true});
   assert.ok(opened.isFile()&&opened.nlink===1n&&opened.size<=2n*1024n*1024n);
   const bytes=io.readFileSync(descriptor),ended=io.fstatSync(descriptor,{bigint:true}),named=io.lstatSync(filename,{bigint:true});
   assert.ok(named.isFile()&&!named.isSymbolicLink()&&named.nlink===1n);
   // Atomic publication can replace the reserved empty inode between any two
   // reads. Only a single stable named descriptor can supply accepted bytes.
   if(![before,ended,named].every(stat=>stat.dev===opened.dev&&stat.ino===opened.ino&&stat.size===opened.size&&stat.mtimeNs===opened.mtimeNs)||BigInt(bytes.length)!==opened.size)throw Object.assign(Error('Native receipt publication changed'),{code:'MOUSE_NATIVE_RECEIPT_PENDING'});
   if(!bytes.length)throw new SyntaxError('Native receipt is not complete');
   const original=JSON.parse(bytes.toString('utf8'));validate(original);assert.ok(now()<=deadline,'Original native receipt read exceeded its unchanged exit budget');return{...original,nativeReceipt:{file:path.basename(filename),bytes:bytes.length,sha256:sha(bytes)}};
  }catch(error){if(error.code!=='ENOENT'&&error.code!=='MOUSE_NATIVE_RECEIPT_PENDING'&&!(error instanceof SyntaxError))throw error;last=error;}
  finally{if(descriptor!==undefined)io.closeSync(descriptor);}
  const remaining=deadline-now();if(remaining<=0)break;wait(Math.min(10,remaining));
 }while(now()<deadline);
 throw Object.assign(Error('Original native dialog receipt was not available before exit'),{cause:last});
}
function createNativeDialogBridge({output,pid,mainHwnd,creation,executable,runtime=process,execFile=require('node:child_process').execFile,io=fs,exitReadOptions={}}){
 assert.equal(runtime.platform,'win32');assert.equal(runtime.env.CI,'true');assert.equal(runtime.arch,'x64');assert.ok(hwnd(mainHwnd));assert.ok(Number.isSafeInteger(pid)&&pid>0);
 const python=runtime.env.MOUSE_WINDOWS_TEST_PYTHON,driver=path.win32.join(path.win32.dirname(runtime.env.MOUSE_WINDOWS_TEST_DRIVER||''),'mouse665-windows-workspace-dialog.py');
 assert.ok(path.win32.isAbsolute(python||'')&&path.win32.isAbsolute(driver)&&path.win32.isAbsolute(runtime.env.MOUSE_TEST_PROFILE||''));
 const identity=()=>({pid,mainHwnd,creation:creation(),executable});
 function invoke(action,request,{timeoutMs=5000}={}){
  assert.ok(['--observe','--click'].includes(action));assert.ok(finite(timeoutMs)&&timeoutMs>0&&timeoutMs<=5000);
  return new Promise((resolve,reject)=>execFile(python,[driver,action,JSON.stringify(request)],{env:runtime.env,encoding:'utf8',windowsHide:true,timeout:Math.ceil(timeoutMs),maxBuffer:2*1024*1024},(error,stdout,stderr)=>{
   try{if(error)throw Error('Owned Windows confirmation driver failed: '+String(stderr||error.message).slice(0,1600));
    const lines=String(stdout).trim().split(/\r?\n/);assert.equal(lines.length,2);assert.equal(lines[1],'MOUSE_WINDOWS_INPUT_OK');assert.ok(lines[0].startsWith('MOUSE_665_WORKSPACE_DIALOG '));resolve(JSON.parse(lines[0].slice('MOUSE_665_WORKSPACE_DIALOG '.length)));
   }catch(failure){reject(failure);}
  }));
 }
 const filename=chosen=>path.join(output,'workspace65-native-'+(chosen.title==='Отмена'?'cancel':'restore')+'-input.json');
 const read=(expected,chosen,options={})=>readReceiptAtExit(filename(chosen),value=>validateDialogClick(value,expected,chosen,identity()),{io,...exitReadOptions,...options});
 return{
  async observe(options){
   const value=await invoke('--observe',{schema:1,pid,mainHwnd},options);
   try{assertDialogObservation(value,{...identity(),modal:value.dialog!==null});}
   catch(error){
    try{
     const dialog=value?.dialog,integer=n=>Number.isSafeInteger(n)?n:null,flag=b=>typeof b==='boolean'?b:null;
     const buttons=(Array.isArray(dialog?.buttons)?dialog.buttons:[]).slice(0,8).map(button=>({
      controlId:integer(button?.controlId),title:button?.title==='Отмена'?'cancel':button?.title==='Восстановить и перезапустить'?'restore':'other',
      defaultButton:flag(button?.defaultButton),enabled:flag(button?.enabled),
      ...(button?.buttonStyle!==undefined?{buttonStyle:integer(button.buttonStyle)}:{}),
      ...(button?.dialogCode!==undefined?{dialogCode:integer(button.dialogCode)}:{})
     }));
     console.log('MOUSE_665_WORKSPACE_DIALOG_REFUSAL '+JSON.stringify({defaultResult:integer(dialog?.defaultResult),buttons}));
    }catch{}
    throw error;
   }
   return value;
  },
  async click(expected,chosen){
   validateDialogChoice(expected,chosen,identity());const value=await invoke('--click',{schema:1,pid,mainHwnd,expected,chosen:chosen.handle});validateDialogClick(value,expected,chosen,identity());
   const original=read(expected,chosen),{nativeReceipt,...actual}=original;assert.deepEqual(actual,value);return{...value,nativeReceipt};
  },
  readAtExit(expected,chosen,options){validateDialogChoice(expected,chosen,identity());return read(expected,chosen,options);}
 };
}
function validateDialogChoice(expected,chosen,identity){assertDialogObservation(expected,{...identity,modal:true});assert.ok(chosen&&['Отмена','Восстановить и перезапустить'].includes(chosen.title)&&expected.dialog.buttons.some(button=>JSON.stringify(button)===JSON.stringify(chosen)));}
async function captureModalClient(win,globalCapture,{observe,expected,creation,runtime=process,screen,nativeImage,now=()=>performance.now(),timeoutMs=3500}={}){
 assert.equal(runtime.platform,'win32');assert.equal(runtime.arch,'x64');assert.equal(runtime.env.CI,'true');assert.ok(runtime.argv.includes('--mouse-665-owner-read'));
 assert.ok(finite(timeoutMs)&&timeoutMs>0&&timeoutMs<=3500);assert.equal(globalCapture.platform,'win32');assert.equal(globalCapture.permission(),'not-required');
 if(!screen||!nativeImage){const electron=require('electron');screen||=electron.screen;nativeImage||=electron.nativeImage;}
 const started=now(),deadline=started+timeoutMs;const remaining=()=>{const value=deadline-now();assert.ok(value>0,'Owned modal capture exceeded its unchanged deadline');return value;};
 async function bounded(operation){let timer;try{return await Promise.race([operation(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Owned modal capture deadline')),remaining());})]);}finally{clearTimeout(timer);}}
 function state(){
  assert.equal(win.isDestroyed(),false);assert.equal(win.webContents.isDestroyed(),false);assert.equal(win.isVisible(),true);assert.equal(win.isMinimized(),false);
  const handle=win.getNativeWindowHandle();assert.equal(handle.length,8);const hwnd=handle.readBigUInt64LE().toString(),contentBounds=rectangle(win.getContentBounds()),physicalBounds=rectangle(screen.dipToScreenRect(win,contentBounds),true);
  const display=screen.getDisplayMatching(contentBounds),bounds=rectangle(display.bounds),physical=rectangle(screen.dipToScreenRect(win,bounds),true);
  assert.ok(Number.isSafeInteger(display.id)&&finite(display.scaleFactor)&&display.scaleFactor>=.5&&display.scaleFactor<=4);
  assert.ok(contentBounds.x>=bounds.x&&contentBounds.y>=bounds.y&&contentBounds.x+contentBounds.width<=bounds.x+bounds.width&&contentBounds.y+contentBounds.height<=bounds.y+bounds.height);
  return{hwnd,contentBounds,physicalBounds,display:{id:display.id,bounds,scaleFactor:display.scaleFactor,physicalBounds:physical}};
 }
 const initial=state(),identity={pid:runtime.pid,mainHwnd:initial.hwnd,creation,executable:runtime.execPath,modal:true,physicalBounds:initial.physicalBounds};
 assertDialogObservation(expected,identity);
 const dialog=expected.dialog.bounds,physical=initial.physicalBounds;assert.ok(dialog.x>=physical.x&&dialog.y>=physical.y&&dialog.x+dialog.width<=physical.x+physical.width&&dialog.y+dialog.height<=physical.y+physical.height,'The whole owned confirmation must fit the captured client');
 async function observeSame(){assert.deepEqual(state(),initial);const value=await bounded(()=>observe({timeoutMs:remaining()}));assertDialogObservation(value,identity);assert.deepEqual(stableDialog(value),stableDialog(expected));assert.deepEqual(state(),initial);remaining();return value;}
 const before=await observeSame(),display=screen.getDisplayMatching(initial.contentBounds),frame=await bounded(()=>globalCapture.acquire(display));remaining();
 assert.equal(frame.kind,'screen');assert.equal(frame.backend,'desktopCapturer');assert.equal(frame.width,display.bounds.width);assert.equal(frame.height,display.bounds.height);assert.match(frame.base,/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/);
 const full=Buffer.from(frame.base.slice(frame.base.indexOf(',')+1),'base64');assert.ok(full.length>=24&&full.length<=64*1024*1024);assert.equal(full.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(full.subarray(12,16).toString('ascii'),'IHDR');
 const sourcePixelSize={width:full.readUInt32BE(16),height:full.readUInt32BE(20)};assert.deepEqual(sourcePixelSize,{width:initial.display.physicalBounds.width,height:initial.display.physicalBounds.height});
 const cropPixels={x:physical.x-initial.display.physicalBounds.x,y:physical.y-initial.display.physicalBounds.y,width:physical.width,height:physical.height};assert.ok(cropPixels.x>=0&&cropPixels.y>=0&&cropPixels.x+cropPixels.width<=sourcePixelSize.width&&cropPixels.y+cropPixels.height<=sourcePixelSize.height);
 const source=nativeImage.createFromBuffer(full);assert.equal(source.isEmpty(),false);assert.deepEqual(source.getScaleFactors(),[1]);assert.deepEqual(source.getSize(1),sourcePixelSize);
 const image=source.crop(cropPixels);assert.equal(image.isEmpty(),false);assert.deepEqual(image.getScaleFactors(),[1]);assert.deepEqual(image.getSize(1),{width:physical.width,height:physical.height});
 const png=image.toPNG({scaleFactor:1}),data=image.toBitmap({scaleFactor:1});assert.ok(Buffer.isBuffer(png)&&png.length>=24&&png.length<=16*1024*1024);assert.equal(png.readUInt32BE(16),physical.width);assert.equal(png.readUInt32BE(20),physical.height);assert.equal(data.length,physical.width*physical.height*4);for(let i=3;i<data.length;i+=4)assert.equal(data[i],255);
 const after=await observeSame();remaining();return{width:physical.width,height:physical.height,png,displayPng:full,source:MODAL_CAPTURE_SOURCE,
  window:{schema:1,source:MODAL_CAPTURE_SOURCE,backend:'desktopCapturer',pid:runtime.pid,hwnd:initial.hwnd,format:'unscaled opaque screen crop',dpiAwareness:'PER_MONITOR_AWARE_V2',ownershipChecks:2,before,after,contentBounds:initial.contentBounds,expectedPhysicalBounds:physical,
   scaleX:physical.width/initial.contentBounds.width,scaleY:physical.height/initial.contentBounds.height,display:initial.display,sourcePixelSize,sourceSha256:sha(full),cropPixels,elapsedMs:now()-started}};
}
