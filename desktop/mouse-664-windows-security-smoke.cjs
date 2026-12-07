'use strict';
// Owned Windows account fixtures only. The retained account UI has separate
// actual save/autofill acceptance; no retired phone or APK service is loaded.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {createHash}=require('node:crypto'),execute=require('node:util').promisify(require('node:child_process').execFile);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
async function privateCheck(file,protect=false){const handle=await fs.open(file,'r');try{return await require('./mouse-windows-private.cjs').file(handle,file,{protect});}finally{await handle.close();}}
async function ownedWrite(file,bytes){await fs.mkdir(path.dirname(file),{recursive:true});const handle=await fs.open(file,'wx');try{await require('./mouse-windows-private.cjs').file(handle,file,{protect:true});await handle.writeFile(bytes);await handle.sync();}finally{await handle.close();}}
async function addWorldRead(file){
 const script="[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); $ErrorActionPreference='Stop'; $f=$env:MOUSE_664_ACL_FIXTURE; if(-not [IO.Path]::IsPathRooted($f)){throw 'Owned absolute fixture required'}; $acl=Get-Acl -LiteralPath $f; $sid=[Security.Principal.SecurityIdentifier]::new('S-1-1-0'); $rule=[Security.AccessControl.FileSystemAccessRule]::new($sid,[Security.AccessControl.FileSystemRights]::Read,[Security.AccessControl.AccessControlType]::Allow); $acl.AddAccessRule($rule); Set-Acl -LiteralPath $f -AclObject $acl; Write-Output 'MOUSE_664_OWNED_ACL_CHANGED'";
 const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>key.toLowerCase()!=='psmodulepath'));
 const result=await execute('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,timeout:15000,maxBuffer:16384,env:{...env,MOUSE_664_ACL_FIXTURE:file}});
 assert.ok(result.stdout.split(/\r?\n/).includes('MOUSE_664_OWNED_ACL_CHANGED'));
}
module.exports=async function security64({app,win,profileContext,config,mode}){
 assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(process.env.CI,'true');assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.64');assert.ok(process.argv.includes('--mouse-windows-smoke'));
 assert.ok(['write','read'].includes(mode));assert.match(config.fixtureId,/^[a-f0-9]{32}$/);assert.equal(profileContext.active,null);assert.equal(path.resolve(app.getPath('userData')),path.resolve(config.profile));
 const {safeStorage}=require('electron'),root=path.join(profileContext.base,'mouse-664-private-fixture'),cipherFile=path.join(root,'dpapi.enc'),vaultFile=path.join(root,'vault','mouse-credentials.enc');
 const canary='Mouse664 owned DPAPI fixture '+config.fixtureId,master='Mouse664 owned migration password '+config.fixtureId,secret='Mouse664 owned saved sign-in '+config.fixtureId;
 const facts={schema:1,version:app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,mode,fixtureOnly:true,actualInstalled:true,physicalUserDeviceVerified:false,source:config.source,execution:config.execution,package:config.package,fixtureId:config.fixtureId,passed:false};
 const save=()=>fs.writeFile(path.join(config.output,'windows-security-'+mode+'.json'),JSON.stringify(facts,null,2)+'\n');
 let vault;
 try{
  assert.equal(safeStorage.isEncryptionAvailable(),true);assert.notEqual(safeStorage.getSelectedStorageBackend?.(),'basic_text');
  const preferences=win.webContents.getLastWebPreferences();for(const [key,value]of [['sandbox',true],['contextIsolation',true],['nodeIntegration',false]])assert.equal(preferences[key],value);
  facts.shell={sandbox:preferences.sandbox,contextIsolation:preferences.contextIsolation,nodeIntegration:preferences.nodeIntegration};
  const previous=mode==='read'?JSON.parse(await fs.readFile(path.join(config.output,'windows-security-write.json'),'utf8')):null;
  if(previous){assert.equal(previous.passed,true);assert.equal(previous.fixtureId,config.fixtureId);assert.notEqual(previous.pid,process.pid);}
  if(mode==='write')await ownedWrite(cipherFile,safeStorage.encryptString(canary));
  const cipher=await fs.readFile(cipherFile);assert.equal(safeStorage.decryptString(cipher),canary);assert.equal(cipher.includes(Buffer.from(canary)),false);
  facts.dpapi={name:'windows-security-'+mode+'-dpapi.enc',size:cipher.length,sha256:sha(cipher),decryptionMatched:true,plaintextAbsent:true,acl:await privateCheck(cipherFile),previousPid:previous?.pid??null};
  await fs.writeFile(path.join(config.output,facts.dpapi.name),cipher,{flag:'wx'});
  if(previous)assert.equal(facts.dpapi.sha256,previous.dpapi.sha256);
  const {CredentialStore}=require('./mouse-credentials.cjs'),{PasswordVault}=require('./mouse-password-vault.cjs');
  if(mode==='write'){
   const old=new CredentialStore({file:vaultFile,safeStorage,platform:'win32'});await old.merge([{origin:'https://owned664.invalid',username:'owned664',password:secret,title:'Owned Windows migration fixture'}]);await old.flush?.();await privateCheck(vaultFile,true);
   const metadata=await old.list();assert.equal(metadata.items.length,1);const legacy=await fs.readFile(vaultFile);facts.migration={legacyId:metadata.items[0].id,legacyBytesSha256:sha(legacy),legacyBytes:legacy.length};await fs.writeFile(path.join(config.output,'windows-security-legacy.enc'),legacy,{flag:'wx'});
  }
  vault=new PasswordVault({file:vaultFile,namespace:path.dirname(vaultFile),accountId:2,safeStorage});await vault.init();assert.equal(vault.state().unlocked,false);
  if(mode==='write')await vault.configureAccount({accountId:2,password:master});else await vault.unlock({method:'master',password:master});
  const entries=await vault.list({});assert.equal(entries.total,1);const id=entries.items[0].id;assert.equal(id,(previous?.migration||facts.migration).legacyId);assert.equal(vault.state().accountBound,true);
  await assert.rejects(vault.authorize({id,purpose:'copy',method:'master',password:master+' wrong'}));await vault.authorize({id,purpose:'copy',method:'master',password:master});
  let matched=false;await vault.withPassword(id,value=>{matched=value===secret;});assert.equal(matched,true);await assert.rejects(vault.withPassword(id,()=>{throw Error('One-shot grant reused');}));
  const encrypted=await fs.readFile(vaultFile);assert.equal(encrypted.includes(Buffer.from(secret)),false);assert.equal(encrypted.includes(Buffer.from(master)),false);
  facts.migration={...(previous?.migration||facts.migration),name:'windows-security-'+mode+'-vault.enc',size:encrypted.length,sha256:sha(encrypted),sameId:true,accountBound:true,exactSecretRecovered:true,wrongPasswordRejected:true,oneShotRejected:true,plaintextAbsent:true,engineFixture:true,acl:await privateCheck(vaultFile)};
  await fs.writeFile(path.join(config.output,facts.migration.name),encrypted,{flag:'wx'});
  if(previous)assert.equal(facts.migration.sha256,previous.migration.sha256);
  if(mode==='write'){
   const checks=facts.denials={};await addWorldRead(cipherFile);await assert.rejects(privateCheck(cipherFile));checks.everyoneReadRejected=true;
   assert.equal(sha(await fs.readFile(cipherFile)),facts.dpapi.sha256);await privateCheck(cipherFile,true);checks.fixtureAclRestored=await privateCheck(cipherFile);
   const hard=path.join(root,'hardlink.enc');await fs.link(cipherFile,hard);try{await assert.rejects(privateCheck(cipherFile));assert.equal(sha(await fs.readFile(cipherFile)),facts.dpapi.sha256);checks.hardlinkRejected=true;checks.hardlinkBytesPreserved=true;}finally{await fs.unlink(hard);}
   const junction=path.join(root,'junction');await fs.symlink(path.dirname(vaultFile),junction,'junction');try{await assert.rejects(privateCheck(path.join(junction,path.basename(vaultFile))));checks.junctionAncestorRejected=true;}finally{await fs.unlink(junction);}
   const other=await fs.open(cipherFile,'r');try{assert.throws(()=>require('./mouse-platform.node').privateFile(other.fd,vaultFile,false));checks.fdPathMismatchRejected=true;}finally{await other.close();}
   assert.equal(sha(await fs.readFile(cipherFile)),facts.dpapi.sha256);assert.equal(sha(await fs.readFile(vaultFile)),facts.migration.sha256);checks.allProtectedBytesPreserved=true;
  }else facts.denialsReadback={cipherUnchanged:sha(await fs.readFile(cipherFile))===previous.dpapi.sha256,vaultUnchanged:sha(await fs.readFile(vaultFile))===previous.migration.sha256,acl:await privateCheck(cipherFile)};
  vault.lock('fixture-end');assert.equal(vault.state().unlocked,false);facts.vaultLockedAtEnd=true;facts.passed=true;await save();return facts;
 }catch(error){facts.failure={name:error.name,message:error.message,stack:error.stack};await save();throw error;}finally{vault?.dispose();}
};
