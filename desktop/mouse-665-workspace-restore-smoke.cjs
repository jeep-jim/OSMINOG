'use strict';
// Continuation of the real installed owner fixture. Its first three launches
// remain untouched. These additional launches use the same installed package,
// private profile, HTTP/SQLite identity service, Chromium cookies and OS vault.
const assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path');
const {createHash,randomBytes}=require('node:crypto');
const {readPrivateJSON,writePrivateJSON}=require('./mouse-profile-context.cjs');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const phases=['b','return-a','restored-a'];
const cancelTitle='Отмена',restoreTitle='Восстановить и перезапустить';
function confirmationObservation(rows,presentation,at=Date.now()){
 // Allowlisted control metadata only: no arbitrary window titles, text-field
 // values, account names or recovery material enter a failed assertion.
 return{at,buttons:rows.filter(row=>[cancelTitle,restoreTitle].includes(row.title)).slice(0,8).map(row=>Object.fromEntries(['title','source','pid','enabled','windowNumber','defaultButton','keyEquivalent','bounds'].map(key=>[key,structuredClone(row[key])]))),
  window:Object.fromEntries(['pid','appActive','keyWindowNumber','attachedSheetWindowNumber','mainWindowNumber'].map(key=>[key,presentation[key]]))};
}
function confirmationReady(observation,pid){
 const rows=observation.buttons,cancel=rows.find(row=>row.title===cancelTitle),restore=rows.find(row=>row.title===restoreTitle),window=observation.window;
 return rows.length===2&&!!cancel&&!!restore&&rows.every(row=>row.source==='Cocoa'&&row.pid===pid&&row.enabled===true&&Number.isSafeInteger(row.windowNumber)&&row.windowNumber>0&&['x','y','width','height'].every(key=>Number.isFinite(row.bounds?.[key]))&&row.bounds.width>0&&row.bounds.height>0)&&
  cancel.windowNumber===restore.windowNumber&&window.pid===pid&&window.appActive===true&&window.keyWindowNumber===cancel.windowNumber&&window.attachedSheetWindowNumber===cancel.windowNumber;
}
function assertConfirmation(observation,pid){
 assert.ok(confirmationReady(observation,pid),'Both enabled Cocoa controls must belong to the current key restore sheet');
 const buttons=observation.buttons,cancel=buttons.find(row=>row.title===cancelTitle),restore=buttons.find(row=>row.title===restoreTitle);
 // Electron44.5.0 sets defaultId's Return first, then cancelId's Escape.
 // With both IDs 0, Cancel is highlighted but its key equivalent is Escape;
 // NSWindow.defaultButtonCell is not the Electron defaultId contract.
 assert.equal(typeof cancel.defaultButton,'boolean');assert.equal(cancel.keyEquivalent,27,'Cancel must retain its actual native Escape binding');
 assert.equal(restore.defaultButton,false,'Restore must never be the native Return default');assert.equal(restore.keyEquivalent,0,'Restore requires its separate explicit button');
 return{buttons,cancel,restore};
}
function assertDialogKey(row,pid){
 const trace=row.nativeKey,code=row.key==='ENTER'?36:row.key==='ESC'?53:null;
 assert.ok(code);assert.equal(row.source,'CGEvent');assert.equal(row.pid,pid);assert.equal(row.posted,true);
 assert.equal(trace?.source,'NSEvent local monitor');assert.equal(trace.pid,pid);assert.equal(trace.dialog,true);assert.equal(trace.stopped,true);assert.equal(trace.keyCode,code);
 assert.ok(Number.isSafeInteger(trace.windowNumber)&&trace.windowNumber>0&&trace.windowNumber===row.windowNumber);
 assert.ok(Number.isSafeInteger(trace.ownerWindowNumber)&&trace.ownerWindowNumber>0&&trace.ownerWindowNumber!==trace.windowNumber);
 assert.ok(Number.isSafeInteger(trace.token)&&trace.token>0);assert.ok(trace.startedAt<=row.at+1&&trace.observedAt>=row.at&&trace.observedAt<=row.observedAt+1&&trace.observedAt-trace.startedAt<=5000);
 assert.equal(trace.posts.length,2);assert.equal(trace.events.length,2);
 for(let i=0;i<2;i++){
  const post=trace.posts[i],event=trace.events[i],type=10+i;
  for(const value of [post,event]){assert.equal(value.type,type);assert.equal(value.keyCode,code);assert.equal(value.token,trace.token);assert.equal(value.flags,0);}
  assert.equal(event.quartzType,type);assert.equal(event.quartzAvailable,true);assert.equal(event.isRepeat,false);assert.equal(event.appActive,true);
  assert.ok(row.at<=post.at&&post.at<=event.at&&event.at<=trace.observedAt);
  if(i===0||row.key==='ENTER'){assert.equal(event.windowNumber,trace.windowNumber);assert.equal(event.matchesTargetWindow,true);assert.equal(event.matchesMouseWindow,false);assert.equal(event.keyWindow,true);}
  else{assert.ok([trace.windowNumber,trace.ownerWindowNumber].includes(event.windowNumber));assert.equal(event.matchesTargetWindow,event.windowNumber===trace.windowNumber);assert.equal(event.matchesMouseWindow,event.windowNumber===trace.ownerWindowNumber);}
  if(i===0)assert.equal(event.matchesFirstResponder,true);else assert.ok(event.at>=trace.events[0].at&&event.timestamp>=trace.events[0].timestamp);
 }
}
function failureDetails(error,stage){
 return{name:String(error.name),message:String(error.message).slice(0,1200),stage,
  stack:String(error.stack||'').split('\n').filter(line=>/^\s+at /.test(line)).slice(0,8).join('\n').slice(0,2400)};
}
async function observeConfirmation({native,pid,until,save,ledger}){
 const attempt={startedAt:Date.now(),polls:0,last:null};ledger.push(attempt);
 await until(()=>{attempt.polls++;attempt.last=confirmationObservation(native.testDialogButtons(),native.testWindowPresentation());return confirmationReady(attempt.last,pid);},'real native restore confirmation');
 // Persist the real button/window observation before any semantic assertion.
 await save();return assertConfirmation(attempt.last,pid);
}
async function observeDialogKey({native,pid,windowNumber,key,until,save,ledger}){
 const row={source:'CGEvent',pid,key,windowNumber,at:null,posted:false};ledger.push(row);let observing=false;
 try{native.testEscapeTrace('dialog',key,row.windowNumber);observing=true;row.at=Date.now();row.posted=native.testKey(key);assert.equal(row.posted,true);
  await until(()=>{row.nativeKey=native.testEscapeTrace('read');return row.nativeKey.events.length===2;},'actual restore '+key+' down/up delivery');
 }finally{if(observing)row.nativeKey=native.testEscapeTrace('end');row.observedAt=Date.now();await save();}
 assertDialogKey(row,pid);return row;
}
const plainAccount=account=>{const state=account.state();return{phase:state.phase,accountId:state.accountId,recoveryPending:state.recoveryPending,busy:state.busy};};
function syncJSON(filename,value){
 const temporary=filename+'.'+randomBytes(8).toString('hex')+'.tmp',fd=fs.openSync(temporary,'wx',0o600);
 try{fs.writeFileSync(fd,JSON.stringify(value)+'\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 fs.renameSync(temporary,filename);const directory=fs.openSync(path.dirname(filename),'r');try{fs.fsyncSync(directory);}finally{fs.closeSync(directory);}
}
function sameLive(before,after){assert.deepEqual(after,before,'The current native documents, drafts, rooms, cookies and paths remain unchanged');}
function fileFacts(directory,files){
 const names=[];const walk=current=>{for(const entry of fs.readdirSync(current,{withFileTypes:true})){const filename=path.join(current,entry.name);assert.equal(entry.isSymbolicLink(),false);if(entry.isDirectory())walk(filename);else{assert.equal(entry.isFile(),true);names.push(path.relative(directory,filename).split(path.sep).join('/'));assert.ok(names.length<=512);}}};walk(directory);assert.deepEqual(names.sort(),files.map(file=>file.relative));
 return files.map(old=>{const filename=path.join(directory,old.relative),stat=fs.lstatSync(filename,{bigint:true});assert.ok(stat.isFile()&&!stat.isSymbolicLink());const bytes=fs.readFileSync(filename);assert.equal(bytes.length,old.size);assert.equal(sha(bytes),old.sha256);assert.equal(String(stat.ino),old.inode);assert.equal(String(stat.mtimeNs),old.mtimeNs);return{relative:old.relative,size:bytes.length,sha256:sha(bytes),inode:String(stat.ino),mtimeNs:String(stat.mtimeNs)};});
}
module.exports=async function restoreSmoke(ctx){
 const {app,win,browser,desktopService,profileContext,accountService,accountSync,passwordVault,passwordManager,globalCapture}=ctx;
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');assert.equal(app.getVersion(),'6.0.65');assert.equal(app.isPackaged,true);assert.ok(process.argv.includes('--mouse-665-owner-read'));
 const config=await readPrivateJSON(process.env.MOUSE_665_OWNER_CONFIG),statePath=path.resolve(process.env.MOUSE_665_RESTORE_STATE);
 assert.equal(config.schema,1);assert.equal(config.fixtureOnly,true);assert.equal(profileContext.base,config.profile);assert.equal(statePath,path.join(path.dirname(process.env.MOUSE_665_OWNER_CONFIG),'workspace-restore-private.json'));assert.ok(!statePath.startsWith(config.output+path.sep));
 const privateStat=fs.lstatSync(statePath);assert.ok(privateStat.isFile()&&!privateStat.isSymbolicLink()&&(privateStat.mode&0o077)===0);
 const state=await readPrivateJSON(statePath),phase=state.phase;assert.equal(state.schema,1);assert.equal(state.fixtureOnly,true);assert.ok(phases.includes(phase));
 const fixture=config.accountFixture,origin=fixture.pageOrigin||fixture.origin;assert.equal(new URL(origin).hostname,'127.0.0.1');
 const output=config.output,prefix='workspace65-'+phase,filename=path.join(output,prefix+'.json'),native=require('./mouse-native-menu.node');
 const helpers=require('./mouse-645-account-smoke.cjs'),js=source=>win.webContents.executeJavaScript(source);
 const base={schema:1,version:'6.0.65',phase,fixtureOnly:true,actualInstalled:true,physicalUserDeviceVerified:false,pid:process.pid,platform:process.platform,arch:process.arch,executable:process.execPath,executableSha256:sha(await fsp.readFile(process.execPath)),source:config.source,execution:config.execution,package:config.package,installed:config.installed,startedAt:Date.now()};
 assert.equal(base.executableSha256,config.installed.executableSha256);
 const entry=path.join(output,prefix+'-entry.json');await fsp.writeFile(entry,JSON.stringify(base)+'\n',{flag:'wx',mode:0o600});const entrySha256=sha(await fsp.readFile(entry));
 const proof={...base,nativeInputs:[],fieldInputs:[],captures:[],dialogs:[],dialogKeys:[],confirmationObservations:[],checks:{},passed:false};let completed=false,beforeQuit=null,stage='initial';
 const save=()=>writePrivateJSON(filename,proof);
 const until=async(check,label,ms=15000)=>{const end=Date.now()+ms;do{const value=await check();if(value)return value;await sleep(40);}while(Date.now()<end);throw Error('Workspace restore native timeout: '+label);};
 process.once('exit',code=>syncJSON(path.join(output,prefix+'-exit.json'),{...base,entrySha256,completed,code,endedAt:Date.now()}));
 const selector=()=>JSON.parse(fs.readFileSync(profileContext.marker,'utf8'));
 const selection=()=>({value:selector(),sha256:sha(fs.readFileSync(profileContext.marker))});
 const sealExit=check=>{
  beforeQuit=()=>{try{check();proof.passed=true;proof.completedAt=Date.now();syncJSON(filename,proof);completed=true;console.log('MOUSE_665_WORKSPACE_'+phase.toUpperCase().replaceAll('-','_')+'_PASS');}
   catch(error){proof.failure=failureDetails(error,stage);proof.completedAt=Date.now();syncJSON(filename,proof);completed=false;}};
  app.prependOnceListener('before-quit',beforeQuit);
 };
 const awaitNativeExit=()=>new Promise((_,reject)=>setTimeout(()=>reject(Error('Workspace restore expected the actual native process to exit')),25000));
 const control=async deny=>{const response=await fetch(fixture.controlURL,{method:'POST',headers:{Authorization:'Bearer '+fixture.controlToken,'Content-Type':'application/json'},body:JSON.stringify({deny})});assert.equal(response.ok,true);return{deny,at:Date.now()};};
 const focus=async()=>{app.focus({steal:true});win.show();win.focus();win.webContents.focus();await until(()=>win.isFocused()&&win.webContents.isFocused(),'owning shell focus');};
 const click=async(selector,options={})=>{await focus();await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"nearest",inline:"nearest"});new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');return helpers.postNativeClick({selector,win,nativeInput:native,js,until:options.until||until,beforePost:options.beforePost,ledger:proof.nativeInputs});};
 const type=(selector,value)=>helpers.replaceAccountControlText({selector,value,win,js,until,proof,click:options=>click(selector,options)});
 const openAccount=async()=>{if(!await js('document.querySelector("#settings-dialog").open'))await click('#settings-button');await until(()=>js('!document.querySelector("#settings-profile-open").disabled'),'account available');if(!await js('MouseTest.settingsUI.account?.isOpen()===true'))await click('#settings-profile-open');await until(()=>js('MouseTest.settingsUI.account?.isOpen()===true&&document.querySelector("#mouse-account-notice").hidden'),'account pane ready');};
 const closeAccount=async()=>{if(await js('document.querySelector("#settings-dialog").open'))await click('#settings-dialog [data-close-dialog]');await until(()=>js('!document.querySelector("#settings-dialog").open'),'account closes');};
 const capture=async name=>{
  stage='secret-free capture '+name;proof.lastSecretCheck={name,at:Date.now(),...(await js('({empty:[...document.querySelectorAll("[data-account-secret]")].every(e=>!e.value),recoveryEmpty:!document.querySelector("#mouse-recovery-key")?.textContent,revealed:!!document.querySelector(".password-revealed")})'))};
  assert.equal(proof.lastSecretCheck.empty&&proof.lastSecretCheck.recoveryEmpty&&!proof.lastSecretCheck.revealed,true,'OS capture requires a fresh secret-free document');
  const {screen,nativeImage}=require('electron'),display=screen.getDisplayMatching(win.getBounds()),contentBounds=win.getContentBounds(),frame=await globalCapture.acquire(display);assert.equal(frame.kind,'screen');assert.ok(frame.backend);
  const full=Buffer.from(frame.base.slice(frame.base.indexOf(',')+1),'base64'),screenSize={width:full.readUInt32BE(16),height:full.readUInt32BE(20)},geometry=require('./mouse-628-ui-smoke.cjs').screenCropGeometry(display.bounds,contentBounds,screenSize),png=nativeImage.createFromBuffer(full).crop(geometry.cropPixels).toPNG({scaleFactor:1}),file='workspace65-'+name+'.png';
  await fsp.writeFile(path.join(output,file),png,{flag:'wx',mode:0o600});const row={file,bytes:png.length,shellWebContentsId:win.webContents.id,sha256:sha(png),width:png.readUInt32BE(16),height:png.readUInt32BE(20),pid:process.pid,source:'globalCapture.acquire(display)',backend:frame.backend,contentBounds,display:{id:display.id,bounds:display.bounds,scaleFactor:display.scaleFactor},...geometry,secretFree:true,capturedAt:Date.now()};proof.captures.push(row);return row;
 };
 const snapshot=async(ids,cookieName)=>{
  const pages=[];for(const id of ids){const tab=browser.get(id),wc=tab.view.webContents;assert.equal(wc.isDestroyed(),false);const value=await wc.executeJavaScript('('+require('./mouse-665-account-smoke.cjs').pageSnapshot.toString()+')()');assert.equal(value.fixture,true);pages.push({tabId:id,webContentsId:wc.id,navigationEpoch:tab.navigationEpoch||0,...value});}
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
 const dialogEvents=row=>{const events=native.testWindowPresentation().appKitMouseEvents.filter(event=>event.at>=row.at&&event.windowNumber===row.chosen.windowNumber&&[1,2].includes(event.type));assert.equal(events.length,2);assert.deepEqual(events.map(event=>event.type),[1,2]);for(const event of events){assert.equal(event.button,0);assert.equal(event.quartzAvailable,true);assert.ok(Math.abs(event.screenX-row.point.x)<=1&&Math.abs(event.screenY-row.point.y)<=1);}row.events=events;row.observedAt=Date.now();};
 const openConfirmation=async()=>{
  await until(()=>js('document.querySelectorAll("#mouse-workspace-choices [data-workspace-choice]").length===1&&!document.querySelector("#mouse-workspace-restore").hidden'),'one previous A workspace');
  await click('#mouse-workspace-choices [data-workspace-choice]');
  stage='native restore confirmation';return observeConfirmation({native,pid:process.pid,until,save,ledger:proof.confirmationObservations});
 };
 const pressDialog=async(dialog,key)=>{
  stage='native restore '+key;return observeDialogKey({native,pid:process.pid,windowNumber:dialog.cancel.windowNumber,key,until,save,ledger:proof.dialogKeys});
 };
 const postDialog=(dialog,chosen)=>{const point={x:chosen.bounds.x+chosen.bounds.width/2,y:chosen.bounds.y+chosen.bounds.height/2},row={source:'CGEvent',pid:process.pid,buttons:dialog.buttons,chosen,point,at:Date.now(),posted:native.testClick(point.x,point.y)};assert.equal(row.posted,true);proof.dialogs.push(row);return row;};
 try{
  const observed=await until(async()=>readPrivateJSON(path.join(output,prefix+'-observed.json')),'independent installed process acknowledgement',18000);assert.equal(observed.pid,process.pid);assert.equal(observed.executable,process.execPath);assert.equal(observed.entrySha256,entrySha256);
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
   await save();await accountService.operation('logout');await awaitNativeExit();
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
   await openAccount();const keyboard=await openConfirmation();await pressDialog(keyboard,'ENTER');proof.afterReturnDialog=confirmationObservation(native.testDialogButtons(),native.testWindowPresentation());assertConfirmation(proof.afterReturnDialog,process.pid);assert.equal(proof.afterReturnDialog.buttons[0].windowNumber,keyboard.cancel.windowNumber);proof.afterReturn=await snapshot(ids,'mouse665_restore_current');sameLive(proof.before,proof.afterReturn);proof.selectionAfterReturn=selection();assert.deepEqual(proof.selectionAfterReturn,proof.selectionBefore);
   await pressDialog(keyboard,'ESC');await until(()=>!native.testDialogButtons().some(button=>button.title===restoreTitle),'native Escape closes confirmation');proof.escapeDismissedAt=Date.now();await until(()=>js('!document.querySelector("#mouse-workspace-later").disabled'),'escaped action settles');await closeAccount();proof.afterEscape=await snapshot(ids,'mouse665_restore_current');sameLive(proof.before,proof.afterEscape);proof.selectionAfterEscape=selection();assert.deepEqual(proof.selectionAfterEscape,proof.selectionBefore);
   await openAccount();const cancel=await openConfirmation();await capture('a-cancel-dialog');const cancelInput=postDialog(cancel,cancel.cancel);await until(()=>!native.testDialogButtons().some(button=>button.title==='Восстановить и перезапустить'),'native Cancel closes confirmation');dialogEvents(cancelInput);await until(()=>js('!document.querySelector("#mouse-workspace-later").disabled'),'cancelled action settles');await closeAccount();proof.afterCancel=await snapshot(ids,'mouse665_restore_current');sameLive(proof.before,proof.afterCancel);proof.selectionAfterCancel=selection();assert.deepEqual(proof.selectionAfterCancel,proof.selectionBefore);proof.bPreservedBeforeRestore=preserved('b',state.directoryB);
   state.phase='restored-a';await writePrivateJSON(statePath,state);await openAccount();const confirm=await openConfirmation();await capture('a-restore-dialog');proof.beforeExplicit=await snapshot(ids,'mouse665_restore_current');sameLive(proof.before,proof.beforeExplicit);proof.explicitAt=Date.now();
   let confirmInput;sealExit(()=>{assert.ok(confirmInput);dialogEvents(confirmInput);const selected=selector();assert.equal(selected.v,5);assert.equal(selected.accountId,oldA.accountId);assert.equal(profileContext._storagePath(selected.selectedStorage),oldA.directory);assert.ok(selected.bindings.some(row=>row.accountId===oldA.accountId&&profileContext._storagePath(row.storage)===state.currentDirectory));assert.ok(selected.bindings.some(row=>row.accountId===state.accountB&&profileContext._storagePath(row.storage)===state.directoryB));proof.exitSelector=selection();proof.retainedCurrentDirectory=state.currentDirectory;});
   await save();confirmInput=postDialog(confirm,confirm.restore);await save();await awaitNativeExit();
  }else{
   assert.equal(accountService.state().phase,'authenticated');assert.equal(accountService.state().accountId,oldA.accountId);assert.equal(profileContext.active,oldA.accountId);assert.equal(profileContext.directory,oldA.directory);assert.equal(browser.session.storagePath,oldA.sealed.sessionStoragePath);proof.account=plainAccount(accountService);proof.directory=profileContext.directory;proof.selector=selection();
   const ids=oldA.sealed.pages.map(page=>page.tabId);await until(()=>ids.every(id=>browser.get(id)),'original A tab identities restored');for(const id of ids)await until(()=>browser.get(id).view.webContents.executeJavaScript('globalThis.mouse665ChatFixture===true').catch(()=>false),'original A actual page');proof.restored=await snapshot(ids,'mouse665_session');assert.deepEqual(proof.restored.rooms,oldA.sealed.rooms);assert.deepEqual(proof.restored.cookies,oldA.sealed.cookies);for(let i=0;i<ids.length;i++){assert.equal(proof.restored.pages[i].tabId,oldA.sealed.pages[i].tabId);assert.equal(proof.restored.pages[i].url,oldA.sealed.pages[i].url);assert.equal(proof.restored.pages[i].local,oldA.sealed.pages[i].local);}
   proof.bPreserved=preserved('b',state.directoryB);proof.currentPreserved=preserved('return-a',state.currentDirectory);
   const file=path.join(profileContext.directory,'mouse-credentials.enc'),prior=JSON.parse(fs.readFileSync(path.join(output,'workspace65-a-vault-before.json'),'utf8'));assert.equal(sha(fs.readFileSync(file)),prior.sha256);assert.equal(passwordVault.state().accountId,oldA.accountId);assert.equal(passwordVault.state().unlocked,false);proof.primaryBeforeReveal={size:fs.statSync(file).size,sha256:sha(fs.readFileSync(file))};
   await passwordVault.unlock({method:'password',password:fixture.password});const listed=await passwordVault.list({query:'mouse65-owned-sign-in'}),originals=listed.items.filter(item=>item.username==='mouse65-owned-sign-in'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(item.origin));assert.equal(originals.length,1);const old=originals[0],grant=await passwordVault.authorize({id:old.id,purpose:'reveal'});assert.equal(grant.authorized,true);const secret=await passwordVault.reveal(old.id);assert.equal(secret,'Owned-website-fixture-65!');proof.vault={method:'explicit account-key PasswordVault unlock and authorized old-entry reveal',accountId:passwordVault.state().accountId,entryId:old.id,origin:old.origin,username:old.username,authorized:grant.authorized,exactOldSecret:true,secretLength:secret.length};passwordVault.lock();assert.equal(passwordVault.state().unlocked,false);proof.vault.unlockedAfter=false;await capture('a-restored');
   // Revoke only this disposable fixture session before the normal quit. This
   // is service cleanup, not a product Logout or a claimed fourth relaunch.
   await accountSync.stop();proof.fixtureSessionCleanup={startedAt:Date.now(),method:'POST',route:'/logout'};await accountService.request('POST','/logout',{});proof.fixtureSessionCleanup.completedAt=Date.now();
   sealExit(()=>{assert.equal(selector().accountId,oldA.accountId);proof.exitSelector=selection();});await save();void js('MouseNative.window("quit")').catch(()=>{});await awaitNativeExit();
  }
 }catch(error){completed=false;if(beforeQuit)app.removeListener('before-quit',beforeQuit);proof.failure=failureDetails(error,stage);proof.completedAt=Date.now();await save();await writePrivateJSON(path.join(output,prefix+'-failure.json'),{...base,error:proof.failure});throw error;}
};
module.exports.helpers={sameLive,fileFacts,confirmationObservation,confirmationReady,assertConfirmation,assertDialogKey,failureDetails,observeConfirmation,observeDialogKey};
