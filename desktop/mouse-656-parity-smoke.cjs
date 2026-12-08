'use strict';
// Installed Windows acceptance of native storage, retained encrypted bytes and
// bundled Android tools. Actual account-bound save/autofill UI is a separate
// retained645 fixture; this receipt never calls an engine fixture a UI proof.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {createHash}=require('node:crypto'),{execFile}=require('node:child_process'),{promisify}=require('node:util');
const execute=promisify(execFile),sha=value=>createHash('sha256').update(value).digest('hex');
const REPORT=phase=>'mouse-656-parity-'+phase+'.json';
async function addWorldRead(file){
 const script="[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); $ErrorActionPreference='Stop'; $f=$env:MOUSE_656_ACL_FIXTURE; if(-not [IO.Path]::IsPathRooted($f)){throw 'Owned absolute fixture required'}; $acl=Get-Acl -LiteralPath $f; $sid=[Security.Principal.SecurityIdentifier]::new('S-1-1-0'); $rule=[Security.AccessControl.FileSystemAccessRule]::new($sid,[Security.AccessControl.FileSystemRights]::Read,[Security.AccessControl.AccessControlType]::Allow); $acl.AddAccessRule($rule); Set-Acl -LiteralPath $f -AclObject $acl; Write-Output 'MOUSE_656_OWNED_ACL_CHANGED'";
 const environment=Object.fromEntries(Object.entries(process.env).filter(([key])=>key.toLowerCase()!=='psmodulepath'));
 const result=await execute('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,timeout:15000,maxBuffer:16384,env:{...environment,MOUSE_656_ACL_FIXTURE:file}});
 assert.match(result.stdout,/MOUSE_656_OWNED_ACL_CHANGED/);
}
async function privateCheck(file,protect=false){const handle=await fs.open(file,'r');try{return await require('./mouse-windows-private.cjs').file(handle,file,{protect});}finally{await handle.close();}}
async function ownedWrite(file,bytes){await fs.mkdir(path.dirname(file),{recursive:true});const handle=await fs.open(file,'wx');try{await require('./mouse-windows-private.cjs').file(handle,file,{protect:true});await handle.writeFile(bytes);await handle.sync();}finally{await handle.close();}}
function peMachine(bytes){assert.ok(bytes.length>=64&&bytes.subarray(0,2).toString()==='MZ');const offset=bytes.readUInt32LE(60);assert.ok(offset>=64&&offset+24<=bytes.length);assert.equal(bytes.subarray(offset,offset+4).toString('hex'),'50450000');return bytes.readUInt16LE(offset+4);}
module.exports=async function parity({app,win,browser,store,portService,profileContext}){
 const phase=process.argv.includes('--mouse-656-parity-read')?'read':'write',runId=process.env.MOUSE_656_PARITY_RUN_ID;
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.56');assert.match(runId||'',/^[a-f0-9]{32}$/);
 assert.ok(path.isAbsolute(process.env.MOUSE_TEST_PROFILE||''));assert.equal(path.resolve(app.getPath('userData')),path.resolve(process.env.MOUSE_TEST_PROFILE));assert.equal(profileContext.active,null);
 const e=require('electron'),root=path.join(profileContext.base,'mouse-656-private-fixture'),file=path.join(root,'dpapi.enc'),identityDirectory=path.join(root,'signing'),vaultFile=path.join(root,'vault','mouse-credentials.enc');
 const facts={schema:1,version:app.getVersion(),platform:process.platform,arch:process.arch,packaged:app.isPackaged,pid:process.pid,phase,runId,executableSha256:sha(await fs.readFile(process.execPath)),startedAt:Date.now(),completed:false,physicalUsbPhoneVerified:false,physicalWirelessPhoneVerified:false,actualPhoneInstallVerified:false,nativeInputs:[]};
 const output=path.resolve(process.env.MOUSE_656_PARITY_OUTPUT||'');assert.ok(path.isAbsolute(process.env.MOUSE_656_PARITY_OUTPUT||''));
 const write=()=>fs.writeFile(path.join(output,REPORT(phase)),JSON.stringify(facts,null,2)+'\n',{mode:0o600});
 let vault;
 try{
  assert.equal(e.safeStorage.isEncryptionAvailable(),true);assert.notEqual(e.safeStorage.getSelectedStorageBackend?.(),'basic_text');
  const preference=win.webContents.getLastWebPreferences();assert.equal(preference.sandbox,true);assert.equal(preference.contextIsolation,true);assert.equal(preference.nodeIntegration,false);
  assert.equal(win.mouseShellView.webContents,win.webContents);assert.ok(win.contentView.children.includes(win.mouseShellView));assert.equal(portService.platform,'win32');assert.equal(portService.snapshot().available,true);
  facts.shell={ownedView:true,sandbox:preference.sandbox,contextIsolation:preference.contextIsolation,nodeIntegration:preference.nodeIntegration,portAvailable:true};
  const js=source=>win.webContents.executeJavaScript(source),until=async(check,label)=>{const deadline=Date.now()+15000;do{const value=await check();if(value)return value;await new Promise(r=>setTimeout(r,50));}while(Date.now()<deadline);throw Error('Windows parity timeout: '+label);};
  await until(()=>js('!!globalThis.MouseTest&&document.documentElement.dataset.mouseReady==="true"'),'main shell');
  const workArea=e.screen.getDisplayMatching(win.getBounds()).workArea;
  win.setBounds(require('./mouse-631-smoke-helpers.cjs').fixtureWindowBounds(workArea,win.getMinimumSize()));
  await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  assert.equal(require('./mouse-631-smoke-helpers.cjs').containsRect(workArea,win.getContentBounds()),true);
  win.show();win.focus();win.webContents.focus();await until(()=>win.isFocused()&&win.webContents.isFocused(),'window focus');
  await js('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')()');
  const nativeInput=require('./mouse-windows-input.cjs').createWindowsInput();
  const click=selector=>require('./mouse-645-account-smoke.cjs').postNativeClick({selector,win,nativeInput,js,until,ledger:facts.nativeInputs});
  await click('#port-button');await until(()=>js('document.querySelector("#port-dialog")?.open===true'),'actual Port dialog');
  facts.portUI=await js('({open:document.querySelector("#port-dialog").open,platform:document.querySelector(".port-platform").textContent,android:!document.getElementById("port-method-android").hidden,iphoneHidden:document.getElementById("port-method-iphone").hidden,nativePlatform:MouseNative.platform})');
  assert.deepEqual(facts.portUI,{open:true,platform:'Windows',android:true,iphoneHidden:true,nativePlatform:'win32'});
  await click('#port-dialog .port-close');await until(()=>js('!document.querySelector("#port-dialog").open'),'Port close');
  const toolsRoot=path.join(process.resourcesPath,'port-tools'),pins=JSON.parse(await fs.readFile(path.join(toolsRoot,'toolchain.json'),'utf8')),build=JSON.parse(await fs.readFile(path.join(toolsRoot,'build-receipt.json'),'utf8'));
  assert.equal(pins.platform,'win32');assert.equal(pins.arch,'x64');assert.equal(build.platform,'win32');assert.equal(build.source,process.env.MOUSE_656_SOURCE_SHA||process.env.GITHUB_SHA);
  assert.equal(pins.adb.sha256,'45f4d63113e895ebde0c90f194099a4676b6ac653bd28d54314a9e022bbc1a99');assert.equal(build.adb.sourceSHA256,pins.adb.sha256);
  const binaries=[];for(const name of ['adb.exe','AdbWinApi.dll','AdbWinUsbApi.dll']){const bytes=await fs.readFile(path.join(toolsRoot,name)),pin=build.adb.binaries.find(value=>value.name===name);assert.ok(pin);assert.equal(bytes.length,pin.bytes);assert.equal(sha(bytes),pin.sha256);assert.equal(peMachine(bytes),332);binaries.push({name,bytes:bytes.length,sha256:sha(bytes),peMachine:332});}
  const {findTools,AdbRunner}=require('./mouse-port-android.cjs'),resolved=await findTools({resourcesPath:process.resourcesPath});assert.equal(resolved.adb,path.join(toolsRoot,'adb.exe'));assert.equal(resolved.server,path.join(toolsRoot,'scrcpy-server.jar'));
  const adb=await new AdbRunner().run(resolved.adb,['version'],{timeout:8000,maxBytes:8192});assert.match(adb.stdout,/Android Debug Bridge version 1\.0\.41/);assert.match(adb.stdout,/Version 37\.0\.1-/);
  const server=await fs.readFile(resolved.server);assert.equal(sha(server),pins.scrcpy.server.sha256);assert.equal(server.length,pins.scrcpy.server.bytes);
  for(const name of ['ADB-NOTICE.txt','ADB-source.properties','scrcpy-LICENSE.txt'])assert.ok((await fs.stat(path.join(toolsRoot,name))).size>0);
  facts.tools={source:build.source,sourceSHA256:pins.adb.sha256,binaries,adbVersion:adb.stdout.trim(),scrcpy:{bytes:server.length,sha256:sha(server)},nativeAdbExecuted:true,noticesPresent:true};
  const canary='Mouse656 owned DPAPI fixture '+runId,master='Mouse656 owned migration password '+runId,secret='Mouse656 owned saved sign-in '+runId;
  const previous=phase==='read'?JSON.parse(await fs.readFile(path.join(output,REPORT('write')),'utf8')):null;
  if(previous){assert.equal(previous.completed,true);assert.equal(previous.runId,runId);assert.notEqual(previous.pid,process.pid);}
  if(phase==='write')await ownedWrite(file,e.safeStorage.encryptString(canary));
  const cipher=await fs.readFile(file);assert.equal(e.safeStorage.decryptString(cipher)===canary,true);assert.equal(cipher.includes(Buffer.from(canary)),false);const protection=await privateCheck(file);assert.equal(protection.private,true);
  facts.dpapi={cipherSha256:sha(cipher),cipherBytes:cipher.length,plaintextAbsent:true,decryptionMatched:true,acl:protection,previousPid:previous?.pid??null};if(previous)assert.equal(facts.dpapi.cipherSha256,previous.dpapi.cipherSha256);
  const {CredentialStore}=require('./mouse-credentials.cjs'),{PasswordVault}=require('./mouse-password-vault.cjs');
  if(phase==='write'){const old=new CredentialStore({file:vaultFile,safeStorage:e.safeStorage,platform:'win32'});await old.merge([{origin:'https://owned656.invalid',username:'owned656',password:secret,title:'Owned Windows migration fixture'}]);await old.flush?.();await privateCheck(vaultFile,true);const metadata=await old.list();facts.migration={legacyId:metadata.items[0].id,legacyBytesSha256:sha(await fs.readFile(vaultFile))};}
  vault=new PasswordVault({file:vaultFile,namespace:path.dirname(vaultFile),accountId:2,safeStorage:e.safeStorage});await vault.init();assert.equal(vault.state().unlocked,false);
  if(phase==='write')await vault.configureAccount({accountId:2,password:master});else await vault.unlock({method:'master',password:master});
  const entries=await vault.list({}),id=entries.items[0].id;assert.equal(entries.total,1);assert.equal(id,(previous?.migration||facts.migration).legacyId);assert.equal(vault.state().accountBound,true);
  await assert.rejects(vault.authorize({id,purpose:'copy',method:'master',password:master+' wrong'}));await vault.authorize({id,purpose:'copy',method:'master',password:master});
  let copied=false;await vault.withPassword(id,value=>{copied=value===secret;});assert.equal(copied,true);await assert.rejects(vault.withPassword(id,()=>{throw Error('A one-shot grant was reused');}));
  const encrypted=await fs.readFile(vaultFile);assert.equal(encrypted.includes(Buffer.from(secret)),false);assert.equal(encrypted.includes(Buffer.from(master)),false);assert.equal((await privateCheck(vaultFile)).private,true);
  facts.migration={...(previous?.migration||facts.migration),vaultSha256:sha(encrypted),sameId:true,accountBound:true,exactSecretRecovered:true,wrongPasswordRejected:true,oneShotRejected:true,plaintextAbsent:true,engineFixture:true,accountUiEvidence:'mouse-645-account-01-vault.json'};if(previous)assert.equal(facts.migration.vaultSha256,previous.migration.vaultSha256);
  const signer=require('./mouse-port-apk-sign.cjs'),input=await require('./mouse-port-install.cjs').packageInfo(process.resourcesPath),outputApk=path.join(root,'companion-'+phase+'.apk');
  const sign=()=>signer.signApk({...input,outputApk,identityDirectory,safeStorage:e.safeStorage});const signed=await sign(),proof=await signer.verifySignedApk(await fs.readFile(outputApk)),key=path.join(identityDirectory,signer.IDENTITY_FILE),keyHash=sha(await fs.readFile(key));
  assert.equal(proof.certificateSha256,signed.certificateSha256);assert.equal(signed.identityCreated,phase==='write');assert.equal((await privateCheck(key)).private,true);
  facts.signer={scheme:signed.scheme,unsignedSha256:signed.unsignedSha256,unsignedBytes:signed.unsignedBytes,signedSha256:signed.sha256,signedBytes:signed.bytes,certificateSha256:signed.certificateSha256,publicKeySha256:signed.publicKeySha256,identitySha256:keyHash,identityCreated:signed.identityCreated,signatureVerified:true};
  if(previous)for(const name of ['unsignedSha256','signedSha256','certificateSha256','publicKeySha256','identitySha256'])assert.equal(facts.signer[name],previous.signer[name]);
  if(phase==='write'){
   const checks={};await addWorldRead(key);await assert.rejects(privateCheck(key));await assert.rejects(sign());assert.equal(sha(await fs.readFile(key)),keyHash);checks.everyoneReadRejected=true;checks.signerRefusedBroadAcl=true;checks.identityPreserved=true;
   await privateCheck(key,true);assert.equal(sha(await fs.readFile(key)),keyHash);checks.fixtureAclRestored=(await privateCheck(key)).private===true;
   const hard=path.join(root,'hardlink.enc');await fs.link(file,hard);await assert.rejects(privateCheck(file));assert.equal(sha(await fs.readFile(file)),facts.dpapi.cipherSha256);await fs.unlink(hard);checks.hardlinkRejected=true;checks.hardlinkBytesPreserved=true;
   const junction=path.join(root,'junction');await fs.symlink(path.dirname(vaultFile),junction,'junction');await assert.rejects(privateCheck(path.join(junction,path.basename(vaultFile))));await fs.unlink(junction);checks.junctionAncestorRejected=true;
   const other=await fs.open(file,'r');try{assert.throws(()=>require('./mouse-platform.node').privateFile(other.fd,key,false));checks.fdPathMismatchRejected=true;}finally{await other.close();}
   assert.equal(sha(await fs.readFile(key)),keyHash);assert.equal(sha(await fs.readFile(vaultFile)),facts.migration.vaultSha256);checks.allProtectedBytesPreserved=true;facts.denials=checks;
  }else{facts.denialsReadback={originalIdentityUnchanged:keyHash===previous.signer.identitySha256,protectedBytesUnchanged:sha(await fs.readFile(file))===previous.dpapi.cipherSha256,privateAcl:(await privateCheck(key)).private};}
  vault.lock('fixture-end');assert.equal(vault.state().unlocked,false);facts.vaultLockedAtEnd=true;facts.portStopped=portService.snapshot().sessions.length===0;assert.equal(facts.portStopped,true);
  await store.queue;facts.completed=true;facts.completedAt=Date.now();await write();console.log('MOUSE_656_PARITY_NATIVE_PASS '+phase);require('./mouse-smoke-exit.cjs')({app,win})(0);
 }catch(error){facts.error={name:error.name,message:String(error.message||error).slice(0,600)};facts.completedAt=Date.now();await write();console.error('MOUSE_656_PARITY_NATIVE_FAIL '+phase);require('./mouse-smoke-exit.cjs')({app,win})(1);}
 finally{vault?.dispose();}
};
module.exports.REPORT=REPORT;
