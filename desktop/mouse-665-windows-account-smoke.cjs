'use strict';

// Runs only inside the installed Windows65 owner fixture. The external runner owns
// the HTTP/SQLite service and observes each real process, including app.relaunch.
const assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path');
const {createHash,randomBytes}=require('node:crypto');
const {writePrivateJSON,readPrivateJSON}=require('./mouse-profile-context.cjs');
const sha=value=>createHash('sha256').update(value).digest('hex');
const COOKIE='mouse665_session',MARKER='mouse665-owned-marker.json';
const NAMES={write:'account665-write.json',read:'account665-read.json',logout:'account665-logout-request.json',guest:'account665-guest-read.json'};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check,label,ms=12000){const end=Date.now()+ms;do{const value=await check();if(value)return value;await sleep(40);}while(Date.now()<end);throw Error('Mouse65 account fixture timeout: '+label);}
function accountState(account){const value=account.state();return{phase:value.phase,accountId:value.accountId,name:value.name,recoveryPending:value.recoveryPending,networkAuthenticated:value.networkAuthenticated,sessionIssue:value.sessionIssue,connection:value.connection,busy:value.busy};}
function binding(config){return{source:config.source,execution:config.execution,package:config.package,installed:config.installed};}
function pageSnapshot(){return{fixture:globalThis.mouse665ChatFixture===true,url:location.href,timeOrigin:performance.timeOrigin,draft:document.querySelector('#mouse665-draft')?.value??null,local:localStorage.getItem('mouse665_chat_'+new URL(location.href).searchParams.get('i')),navigation:performance.getEntriesByType('navigation').map(value=>({type:value.type,startTime:value.startTime})),input:globalThis.__mouse665DraftInput||[]};}
function rooms(snapshot){return{active:snapshot.active,items:snapshot.items.map(({id,name,layout})=>({id,name,layout})),members:snapshot.members};}
function sameLive(before,after){
 assert.equal(after.pid,before.pid);assert.equal(after.directory,before.directory);assert.equal(after.sessionStoragePath,before.sessionStoragePath);
 assert.deepEqual(after.pages,before.pages,'The same four native WebContents retain their time origin, draft, local state and navigation');
 assert.deepEqual(after.rooms,before.rooms,'Authentication does not replace live rooms or their layout');assert.deepEqual(after.cookies,before.cookies);
}
async function snapshotLiveBaseline({js,browser,desktopService,snapshot,panes,ids}){
 assert.equal(panes.length,4);assert.equal(new Set(panes).size,4);assert.equal(ids.length,4);assert.equal(new Set(ids).size,4);
 // openPage saves renderer preferences through a 200ms debounce. Flushing
 // only the main-process queues can still read the earlier two-pane layout.
 assert.equal(await js('MouseFlush()'),true,'The renderer submits its current four-pane preferences');
 await browser.save();await desktopService.flush();await browser.session.cookies.flushStore();browser.session.flushStorageData();
 const before=await snapshot(),room=before.rooms.items.find(item=>item.id===before.rooms.active);
 assert.ok(room,'The active live room exists before authentication');
 assert.deepEqual(require('./mouse/layout.js').leaves(room.layout.tree),panes);
 assert.deepEqual(room.layout.slots,Object.fromEntries(panes.map((pane,index)=>[pane,ids[index]])),'All four actual pages occupy their intended panes before authentication');
 assert.equal(room.layout.active,panes[3]);assert.deepEqual(before.pages.map(page=>page.tabId),ids);
 for(const id of ids)assert.equal(before.rooms.members[id],before.rooms.active);
 return before;
}
function syncCache(data){
 const value=data[require('./mouse-config-sync.cjs').CACHE];assert.equal(value?.schema,1);
 return structuredClone({schema:value.schema,accountId:value.accountId,revision:value.revision,local:value.local,cloud:value.cloud});
}
// The Windows fixture process and Electron can read different milliseconds.
// Wait for the other process before sending the request and for this one after
// its response. Keep every observed timestamp, including the server ledger.
async function fixtureRequest(fixture,operation){
 assert.match(fixture.origin,/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/);
 assert.equal(fixture.controlURL,fixture.origin+'/__mouse665/control');
 const readClock=async()=>{
  const res=await fetch(fixture.controlURL,{method:'HEAD',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(2000),headers:{Authorization:'Bearer '+fixture.controlToken}});
  const at=Number(res.headers.get('x-mouse-fixture-at'));
  assert.ok(res.status===204&&Number.isSafeInteger(at)&&at>0,'Owned fixture clock unavailable');return at;
 };
 const start=Date.now();
 await until(async()=>await readClock()>=start,'fixture before request',1000);
 const result=await operation(),end=await readClock();
 await until(()=>Date.now()>=end,'fixture after response',1000);
 return result;
}
async function fixtureControl(fixture,deny){
 await fixtureRequest(fixture,async()=>{
  const response=await fetch(fixture.controlURL,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+fixture.controlToken,'Content-Type':'application/json'},body:JSON.stringify({deny})});
  assert.equal(response.ok,true,'Owned fixture control accepted');assert.deepEqual(await response.json(),{ok:true,deny});
 });
 return{deny,at:Date.now()};
}
async function stageRestartConflict({accountSync,accountService,store,snapshot,accountId,accountFixture}){
 // Exercise the production polling/cache path and the actual owned HTTP
 // service. Never manufacture a cache or apply a remote layout to live tabs.
 const {exportWorkspace}=require('./mouse-config-sync.cjs'),{validateSyncState}=require('./mouse-sync-schema.cjs'),L=require('./mouse/layout.js');
 assert.ok(accountSync&&typeof accountSync.tick==='function');
 const startedAt=Date.now();if(accountSync.work)await accountSync.work;
 const first=await accountSync.tick();assert.equal(first.phase,'synced');assert.equal(first.pendingRemote,false);
 const before=await snapshot(),data=await store.get(null),stagedLocal=exportWorkspace(data),cacheBefore=syncCache(data);
 const baselineRequest={method:'GET',route:'/sync',startedAt:Date.now()};
 const baseline=await fixtureRequest(accountFixture,()=>accountService.request('GET','/sync'));baselineRequest.completedAt=Date.now();
 assert.equal(cacheBefore.accountId,accountId);assert.equal(baseline.revision,cacheBefore.revision);
 assert.deepEqual(cacheBefore.local,stagedLocal);assert.deepEqual(cacheBefore.cloud,stagedLocal);assert.deepEqual(baseline.state,stagedLocal);
 const targetDesktopId=before.rooms.active,tabId=before.pages[0].tabId;
 assert.equal(stagedLocal.desktops.members[tabId],targetDesktopId);
 const stagedRemote=structuredClone(stagedLocal),target=stagedRemote.desktops.items.find(room=>room.id===targetDesktopId),original=stagedLocal.desktops.items.find(room=>room.id===targetDesktopId);
 assert.ok(target&&original);target.name=original.name==='Mouse65 staged remote room'?'Mouse65 other remote room':'Mouse65 staged remote room';
 target.layout.tree=L.preset(L.leaves(original.layout.tree).length===1?2:1);const panes=L.leaves(target.layout.tree);
 target.layout.slots=Object.fromEntries(panes.map((pane,index)=>[pane,index===0?tabId:'']));target.layout.active=panes[0];
 if(Object.keys(original.layout.pinnedPanes||{}).length)delete target.layout.pinnedPanes;else target.layout.pinnedPanes={[panes[0]]:tabId};
 const remote=validateSyncState(stagedRemote);assert.notDeepEqual(remote.desktops,stagedLocal.desktops);
 const put={method:'PUT',route:'/sync',startedAt:Date.now(),baseRevision:baseline.revision};
 const written=await fixtureRequest(accountFixture,()=>accountService.request('PUT','/sync',{revision:baseline.revision,state:remote}));put.completedAt=Date.now();put.revision=written.revision;
 assert.equal(written.revision,baseline.revision+1);assert.deepEqual(written.state,remote);
 if(accountSync.work)await accountSync.work;
 const poll={startedAt:Date.now()},syncState=await fixtureRequest(accountFixture,()=>accountSync.tick());poll.completedAt=Date.now();
 assert.equal(syncState.phase,'pending');assert.equal(syncState.pendingRemote,true);assert.equal(syncState.error,'');
 const cache=syncCache(await store.get(null));assert.equal(cache.accountId,accountId);assert.equal(cache.revision,written.revision);assert.deepEqual(cache.local,stagedLocal);assert.deepEqual(cache.cloud,remote);
 const after=await snapshot();sameLive(before,after);
 return{schema:1,accountId,targetDesktopId,startedAt,baselineRequest,put,poll,completedAt:Date.now(),stagedLocal,stagedRemote:remote,stagedRevision:written.revision,cache,syncState,before,after};
}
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
// Electron's exit callback precedes signalled kernel termination. Never open
// the Chromium profile or its cookie database while the parent is exiting.
function recordLogoutExit(output,receipt,code){
 try{syncJSON(path.join(output,NAMES.logout),{...receipt,parentExit:{code,pid:process.pid,at:Date.now()}});}
 catch(error){
  const reason=['EACCES','EBUSY','EEXIST','EIO','ENOENT','ENOSPC','EPERM','EROFS','ERR_ASSERTION'].includes(error?.code)?error.code:'OTHER';
  const message='MOUSE_665_WINDOWS_LOGOUT_EXIT_FAILURE syncJSON '+reason;
  process.exitCode=1;
  try{fs.writeSync(2,message+'\n');}catch{}
  // The existing Python coordinator refuses this marker even if Electron
  // already fixed the process return code before the exit callback.
  try{fs.writeFileSync(path.join(output,'owner-read-failure.json'),JSON.stringify({passed:false,pid:process.pid,error:{message}})+'\n',{flag:'wx',mode:0o600});}catch{}
 }
}
function trackedFiles(directory,sessionStoragePath){
 const candidates=[path.join(directory,'workspace.json'),path.join(directory,MARKER),...['Cookies','Network/Cookies'].map(file=>path.join(sessionStoragePath,...file.split('/')))];
 return candidates.filter(file=>fs.existsSync(file)).map(file=>{const relative=path.relative(directory,file);assert.ok(relative&&!relative.startsWith('..')&&!path.isAbsolute(relative));const stat=fs.lstatSync(file);assert.ok(stat.isFile()&&!stat.isSymbolicLink());const bytes=fs.readFileSync(file);return{relative,bytes:bytes.length,sha256:sha(bytes)};});
}

async function closedOwnerProof(output){
 const requestPath=path.join(output,NAMES.logout),terminationPath=path.join(output,'owner-read-termination.json');
 const request=await readPrivateJSON(requestPath),termination=await readPrivateJSON(terminationPath);
 assert.equal(request?.schema,1);assert.equal(request.logoutRequested,true);assert.ok(request.parentExit&&request.parentExit.code===0);
 const parentPid=request.process.pid;
 assert.ok(Number.isSafeInteger(parentPid)&&parentPid>0&&parentPid!==process.pid);
 assert.equal(request.parentExit.pid,parentPid);assert.ok(Number.isSafeInteger(request.parentExit.at)&&request.parentExit.at>0);
 assert.equal(termination?.mode,'read');assert.equal(termination.pid,parentPid);
 assert.equal(termination.terminated,true);assert.equal(termination.exitCode,0);
 const requestBytes=await fsp.readFile(requestPath),terminationBytes=await fsp.readFile(terminationPath);
 assert.deepEqual(JSON.parse(requestBytes),request);assert.deepEqual(JSON.parse(terminationBytes),termination);
 const {closedOwner}=termination;
 assert.equal(closedOwner?.requestSha256,sha(requestBytes));
 assert.ok(Number.isSafeInteger(closedOwner.observedAt)&&closedOwner.observedAt>=termination.observedAt);
 return{request,closedOwner,logoutRequest:{file:NAMES.logout,sha256:closedOwner.requestSha256,parentPid,terminationSha256:sha(terminationBytes)}};
}
module.exports=async function accountSmoke(ctx){
 const {app,win,browser,store,desktopService,accountService,accountSync,profileContext,accountFixture,globalCapture}=ctx,config=ctx.config,mode=ctx.mode||config?.mode,phase=ctx.phase||'start';
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.65');
 assert.equal(config?.schema,1);assert.equal(config.fixtureOnly,true);assert.ok(path.isAbsolute(config.output));assert.equal(path.resolve(config.profile),path.resolve(profileContext.base));assert.equal(path.resolve(process.env.MOUSE_TEST_PROFILE),path.resolve(profileContext.base));
 assert.ok(['write','read'].includes(mode));assert.ok(['start','finish','guest-read'].includes(phase));
 const output=config.output;await fsp.mkdir(output,{recursive:true,mode:0o700});
 const processFact={pid:process.pid,executable:process.execPath,version:app.getVersion(),platform:process.platform,arch:process.arch};
 const receipt={schema:1,fixtureOnly:true,mode,phase,...binding(config),process:processFact,startedAt:Date.now(),completed:false,physicalUserDeviceVerified:false,nativeInputs:[],fieldInputs:[],captures:[]};
 const finish=async(name)=>{receipt.completed=true;receipt.completedAt=Date.now();await writePrivateJSON(path.join(output,name),receipt);return{receipt,accountKey:accountFixture?.password};};
 const origin=new URL(accountFixture.pageOrigin||accountFixture.origin).origin;assert.equal(new URL(origin).hostname,'127.0.0.1');
 const cookieValue='mouse665-'+String(config.source.runId),js=source=>win.webContents.executeJavaScript(source);
 const control=deny=>fixtureControl(accountFixture,deny);
 const snapshot=async ids=>{
  const pages=[];for(const id of ids){const tab=browser.get(id),wc=tab.view.webContents;assert.equal(wc.isDestroyed(),false);const value=await wc.executeJavaScript('('+pageSnapshot.toString()+')()');assert.equal(value.fixture,true);pages.push({tabId:id,webContentsId:wc.id,...value});}
  const cookies=(await browser.session.cookies.get({url:origin,name:COOKIE})).map(({name,value,path:cookiePath,domain})=>({name,valueHash:sha(value),path:cookiePath,domain}));
  return{pid:process.pid,directory:profileContext.directory,sessionStoragePath:browser.session.storagePath,pages,rooms:rooms(desktopService.bank.snapshot()),cookies};
 };
 const capture=async(label)=>{
  assert.equal(accountService.recoveryPending,false);assert.equal(await js('[...document.querySelectorAll("[data-account-secret]")].every(input=>!input.value)&&!document.querySelector("#mouse-recovery-key")?.textContent'),true,'Fixture secrets are absent before screen capture');
  const contentBounds=win.getContentBounds();
  await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const owned=await require('./mouse-665-windows-window-capture.cjs').captureOwnClient(win,globalCapture),png=owned.png;assert.deepEqual(win.getContentBounds(),contentBounds);
  const file='account665-'+label+'.png';await fsp.writeFile(path.join(output,file),png,{mode:0o600});
  const record={file,bytes:png.length,sha256:sha(png),width:owned.width,height:owned.height,source:owned.source,backend:'desktopCapturer',pid:process.pid,shellWebContentsId:win.webContents.id,capturedAt:Date.now(),contentBounds,window:owned.window,secretFree:true};receipt.captures.push(record);return record;
 };
 if(phase==='guest-read'){
  const {request,closedOwner,logoutRequest}=await closedOwnerProof(output);
  assert.equal(profileContext.active,null);assert.equal(accountService.state().phase,'guest');assert.equal(accountService.state().accountId,null);assert.notEqual(profileContext.directory,request.owner.directory);assert.equal(app.getPath('userData'),profileContext.directory);
  const cookies=await browser.session.cookies.get({url:origin,name:COOKIE});assert.equal(cookies.length,0);
  const data=await store.get(null);assert.ok(!JSON.stringify(data).includes('/fixture/chat?i='),'The fresh guest never mounts the signed-out account tabs');
  // Derive the list independently. Never open a path supplied by the hash ledger.
  const files=trackedFiles(request.owner.directory,request.owner.sessionStoragePath);
  assert.deepEqual(files,closedOwner.files,'The guest sees the complete unchanged closed owner inventory');
  const retained=files.map(file=>({...file,matched:true}));
  assert.ok(retained.some(file=>file.relative==='workspace.json'));assert.ok(retained.some(file=>file.relative===MARKER));assert.ok(retained.some(file=>/Cookies$/.test(file.relative)));
  receipt.logoutRequest=logoutRequest;receipt.account=accountState(accountService);receipt.directory=profileContext.directory;receipt.previousOwner=request.owner;receipt.retainedFiles=retained;receipt.guestCookieCount=cookies.length;receipt.guestsOwnStorage=browser.session.storagePath.startsWith(profileContext.directory+path.sep);assert.equal(receipt.guestsOwnStorage,true);
  await capture('guest-read');return finish(NAMES.guest);
 }
 if(phase==='finish'){
  if(mode==='write'){
   const written=await readPrivateJSON(path.join(output,NAMES.write));assert.equal(written?.completed,true);assert.equal(written.process.pid,process.pid);
   const ids=written.before.pages.map(page=>page.tabId);await browser.save();await desktopService.flush();await browser.session.cookies.flushStore();browser.session.flushStorageData();
   written.stagedWorkspace=await stageRestartConflict({accountFixture,accountSync,accountService,store,snapshot:()=>snapshot(ids),accountId:written.accountId});
   written.sealed=await snapshot(ids);assert.deepEqual(written.sealed.pages,written.before.pages,'Other owner checks preserve all four live account documents');assert.deepEqual(written.sealed.cookies,written.before.cookies);assert.equal(written.sealed.directory,written.before.directory);assert.equal(written.sealed.sessionStoragePath,written.before.sessionStoragePath);
   sameLive(written.stagedWorkspace.after,written.sealed);
   written.sealedAt=Date.now();written.completedAt=written.sealedAt;await writePrivateJSON(path.join(output,NAMES.write),written);return{receipt:written};
  }
  assert.equal(mode,'read');const written=await readPrivateJSON(path.join(output,NAMES.write));assert.equal(profileContext.active,written.accountId);assert.equal(accountService.state().accountId,written.accountId);
  receipt.logoutRequested=true;receipt.owner={accountId:profileContext.active,directory:profileContext.directory,sessionStoragePath:browser.session.storagePath};receipt.before=accountState(accountService);
  await writePrivateJSON(path.join(output,NAMES.logout),receipt);
  process.once('exit',code=>recordLogoutExit(output,receipt,code));
  // Call the actual account operation and its untouched main logout callbacks.
  // The parent exits; the real app.relaunch child proves the new guest state.
  await accountService.operation('logout');return{receipt};
 }
 const nativeInput=require('./mouse-665-windows-input.cjs').createWindowsInput65(),helpers=require('./mouse-645-account-smoke.cjs');
 win.show();win.focus();win.webContents.focus();
 await js('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')()');
 const click=async(selector,options={})=>{await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"nearest",inline:"nearest"});new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');return helpers.postNativeClick({selector,win,nativeInput,js,until:options.until||until,beforePost:options.beforePost,ledger:receipt.nativeInputs});};
 const type=(selector,value)=>helpers.replaceAccountControlText({selector,value,win,js,until,proof:receipt,click:options=>click(selector,options)});
 const openAccount=async()=>{if(!await js('document.querySelector("#settings-dialog").open'))await click('#settings-button');await until(()=>js('!document.querySelector("#settings-profile-open").disabled'),'account control enabled');if(!await js('MouseTest.settingsUI.account?.isOpen()===true'))await click('#settings-profile-open');await until(()=>js('MouseTest.settingsUI.account?.isOpen()===true&&document.querySelector("#mouse-account-notice").hidden'),'account pane ready');};
 const closeAccount=async()=>{if(await js('document.querySelector("#settings-dialog").open'))await click('#settings-dialog [data-close-dialog]');await until(()=>js('!document.querySelector("#settings-dialog").open'),'account pane closed');};
 if(await js('document.querySelector("#mouse-avatar-picker")?.open===true')){await click('#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="cancel"]');await until(()=>js('!document.querySelector("#mouse-avatar-picker").open'),'optional avatar choice closed');}
 if(mode==='write'){
  assert.equal(profileContext.active,null);assert.equal(accountService.state().phase,'guest');assert.ok(typeof accountFixture.password==='string'&&accountFixture.password.length>=15);
  await js('MouseTest.changeLayout(4);true');const panes=require('./mouse/layout.js').leaves(await js('MouseTest.model.tree'));assert.equal(panes.length,4);
  const ids=[];for(let i=0;i<4;i++){const result=await js('MouseTest.openPage('+JSON.stringify(origin+'/fixture/chat?i='+i)+','+JSON.stringify(panes[i])+')');ids.push(result.id);const tab=browser.get(result.id);await until(async()=>await tab.view.webContents.executeJavaScript('globalThis.mouse665ChatFixture===true').catch(()=>false),'chat page '+i);}
  await until(()=>ids.every(id=>browser.get(id).view.getBounds().width>0&&desktopService.bank.members[id]===desktopService.bank.active),'four actual native views in the current room');
  await browser.session.cookies.set({url:origin,name:COOKIE,value:cookieValue,path:'/',expirationDate:Math.floor(Date.now()/1000)+86400,sameSite:'lax'});
  for(let i=0;i<ids.length;i++){
   const wc=browser.get(ids[i]).view.webContents,draft='Mouse65 unsent chat '+i;
   await wc.executeJavaScript('localStorage.setItem('+JSON.stringify('mouse665_chat_'+i)+','+JSON.stringify('persisted-'+i)+');globalThis.__mouse665DraftInput=[];document.querySelector("#mouse665-draft").addEventListener("input",event=>__mouse665DraftInput.push({trusted:event.isTrusted,type:event.type}));document.querySelector("#mouse665-draft").focus();true');
   wc.focus();await wc.insertText(draft);await until(async()=>await wc.executeJavaScript('document.querySelector("#mouse665-draft").value==='+JSON.stringify(draft)),'real text insertion '+i);
   const input=await wc.executeJavaScript('globalThis.__mouse665DraftInput');assert.ok(input.length&&input.every(event=>event.trusted));
  }
  win.webContents.focus();
  await writePrivateJSON(path.join(profileContext.directory,MARKER),{schema:1,fixtureOnly:true,runId:config.source.runId,ids});
  receipt.before=await snapshotLiveBaseline({js,browser,desktopService,snapshot:()=>snapshot(ids),panes,ids});assert.equal(receipt.before.cookies.length,1);assert.equal(receipt.before.cookies[0].valueHash,sha(cookieValue));
  await openAccount();await click('[data-account-mode="register"]');await type('#mouse-register-name',accountFixture.name);await type('#mouse-register-password',accountFixture.password);await type('#mouse-register-confirm',accountFixture.password);await click('#mouse-account-register button[type="submit"]');
  await until(()=>accountService.state().phase==='authenticated'&&accountService.recoveryPending&&!accountService.busy,'verified signup and live vault preparation');
  receipt.accountId=accountService.state().accountId;assert.ok(Number.isSafeInteger(receipt.accountId)&&receipt.accountId>0);await click('#mouse-recovery-ack');
  await until(()=>!accountService.recoveryPending&&!accountService.busy&&profileContext.active===receipt.accountId,'recovery acknowledged without relaunch');await closeAccount();
  receipt.afterSignup=await snapshot(ids);sameLive(receipt.before,receipt.afterSignup);receipt.signup=accountState(accountService);
  await accountService.operation('login',{accountId:receipt.accountId,password:accountFixture.password});receipt.afterLogin=await snapshot(ids);sameLive(receipt.before,receipt.afterLogin);receipt.sameAccountLogin={method:'native account service with real main activation callbacks',account:accountState(accountService)};
  receipt.denial=await control(true);try{await assert.rejects(accountService.request('GET','/me'));receipt.deniedAccount=accountState(accountService);assert.equal(receipt.deniedAccount.phase,'authenticated');assert.equal(receipt.deniedAccount.accountId,receipt.accountId);receipt.afterDenial=await snapshot(ids);sameLive(receipt.before,receipt.afterDenial);}finally{receipt.connectionRestored=await control(false);}
  await accountService.restore();await openAccount();receipt.noAutomaticPasswordForm=await js('document.querySelector("#mouse-account-unlock").hidden&&document.querySelector("#mouse-account-login").hidden');assert.equal(receipt.noAutomaticPasswordForm,true);await closeAccount();
  ctx.passwordVault.lock('owner-account-fixture');receipt.vaultReady={accountId:ctx.passwordVault.state().accountId,configured:ctx.passwordVault.state().configured,unlocked:ctx.passwordVault.state().unlocked,primaryExists:(await fsp.stat(path.join(profileContext.directory,'mouse-credentials.enc'))).size>0};assert.equal(receipt.vaultReady.accountId,receipt.accountId);assert.equal(receipt.vaultReady.configured,true);assert.equal(receipt.vaultReady.unlocked,false);assert.equal(receipt.vaultReady.primaryExists,true);
  await capture('write');await browser.save();await desktopService.flush();await browser.session.cookies.flushStore();browser.session.flushStorageData();receipt.account=accountState(accountService);receipt.directory=profileContext.directory;return finish(NAMES.write);
 }
 const written=await readPrivateJSON(path.join(output,NAMES.write));assert.equal(written?.completed,true);assert.notEqual(written.process.pid,process.pid);assert.deepEqual(written.source,config.source);
 const ids=written.before.pages.map(page=>page.tabId);await until(()=>ids.every(id=>browser.tabs.has(id)),'restored account tab ids');for(const id of ids)await until(async()=>await browser.get(id).view.webContents.executeJavaScript('globalThis.mouse665ChatFixture===true').catch(()=>false),'restored fixture page');
 assert.ok(written.sealed&&written.sealedAt>=written.startedAt);receipt.cold=await snapshot(ids);receipt.account=accountState(accountService);receipt.accountId=receipt.account.accountId;assert.equal(receipt.accountId,written.accountId);assert.equal(receipt.account.phase,'authenticated');assert.equal(profileContext.active,written.accountId);assert.equal(receipt.cold.directory,written.directory);assert.equal(app.getPath('userData'),written.directory);assert.deepEqual(receipt.cold.rooms,written.sealed.rooms);assert.deepEqual(receipt.cold.cookies,written.sealed.cookies);
 receipt.coldWorkspace=syncCache(await store.get(null));assert.deepEqual(receipt.coldWorkspace,written.stagedWorkspace.cache,'The cold process retains the staged remote conflict and its previous local baseline');
 for(let i=0;i<ids.length;i++){assert.equal(receipt.cold.pages[i].tabId,written.before.pages[i].tabId);assert.equal(receipt.cold.pages[i].url,written.before.pages[i].url);assert.equal(receipt.cold.pages[i].local,written.before.pages[i].local);}
 receipt.noStartupGate=require('electron').BrowserWindow.getAllWindows().every(window=>!window.webContents.getURL().endsWith('/mouse/welcome.html'));assert.equal(receipt.noStartupGate,true);
 receipt.startupAccess=await accountService.startupAccess(written.accountId);assert.equal(receipt.startupAccess.allowed,true);receipt.coldRecordedAt=Date.now();
 // The runner keeps denial active through startup. Only after retaining the
 // local facts may later explicit password-vault checks use the real service.
 receipt.connectionRestored=await control(false);await accountService.restore();await openAccount();receipt.noAutomaticPasswordForm=await js('document.querySelector("#mouse-account-unlock").hidden&&document.querySelector("#mouse-account-login").hidden');assert.equal(receipt.noAutomaticPasswordForm,true);await closeAccount();await capture('read');receipt.directory=profileContext.directory;return finish(NAMES.read);
};
module.exports.fixtureRequest=fixtureRequest;
module.exports.fixtureControl=fixtureControl;
module.exports.NAMES=NAMES;
module.exports.pageSnapshot=pageSnapshot;
module.exports.sameLive=sameLive;
module.exports.syncJSON=syncJSON;
module.exports.stageRestartConflict=stageRestartConflict;
module.exports.syncCache=syncCache;
module.exports.snapshotLiveBaseline=snapshotLiveBaseline;
