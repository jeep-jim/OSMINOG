#!/usr/bin/env node
'use strict';
// Native Windows runner; the independent reader also runs on Linux. Every
// claimed result comes from two installed processes and their retained bytes.
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),{spawn,execFile}=require('node:child_process');
const {promisify}=require('node:util'),{randomBytes,createHash}=require('node:crypto');
const {parseWindowsProcess,terminateOwnedProcesses}=require('./mouse-645-account-verify.cjs');
const execute=promisify(execFile),sha=bytes=>createHash('sha256').update(bytes).digest('hex'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
function need(value,message){if(!value)throw Error(message);}
function identity({sha,runId,attempt}){need(/^[a-f0-9]{40}$/.test(sha)&&/^[1-9][0-9]*$/.test(String(runId))&&/^[1-9][0-9]*$/.test(String(attempt)),'Exact source/run/attempt required');return{sha,runId:String(runId),attempt:Number(attempt)};}
function verify(output){
 const directory=path.resolve(output),artifacts=[];
 function read(name){need(/^mouse-656-[a-z0-9.-]+$/.test(name)&&path.basename(name)===name,'Unsafe evidence filename');const file=path.join(directory,name),stat=fs.lstatSync(file);need(stat.isFile()&&!stat.isSymbolicLink()&&stat.size>0&&stat.size<=8*1024*1024,'Invalid evidence file');const bytes=fs.readFileSync(file);need(bytes.length===stat.size,'Evidence length changed');artifacts.push({file:name,bytes:bytes.length,sha256:sha(bytes)});return bytes;}
 const processReceipt=JSON.parse(read('mouse-656-parity-process.json'));need(processReceipt.schema===1&&processReceipt.version==='6.0.56'&&processReceipt.platform==='win32'&&processReceipt.arch==='x64'&&processReceipt.completed===true,'Installed Windows process chain missing');identity(processReceipt.source);identity(processReceipt.execution);
 need(/^[a-f0-9]{32}$/.test(processReceipt.runId)&&/^[a-f0-9]{64}$/.test(processReceipt.executableSha256)&&processReceipt.launches?.length===2,'Process identity binding missing');
 const phases=[];
 for(const phase of ['write','read']){
  const report=JSON.parse(read('mouse-656-parity-'+phase+'.json')),launch=processReceipt.launches.find(row=>row.phase===phase),log=read('mouse-656-parity-'+phase+'.log').toString('utf8');
  need(report.schema===1&&report.version==='6.0.56'&&report.platform==='win32'&&report.arch==='x64'&&report.packaged===true&&report.completed===true&&!report.error&&report.phase===phase&&report.runId===processReceipt.runId,'Native parity receipt incomplete');
  need(launch&&launch.pid===report.pid&&launch.code===0&&launch.signal===null&&launch.observed?.pid===report.pid&&launch.observed?.executable===processReceipt.executable&&report.executableSha256===processReceipt.executableSha256,'Actual installed process mismatch');
  need(launch.observed.source==='Win32_Process'&&typeof launch.observed.raw==='string'&&launch.observed.raw.length<=8192&&launch.observed.observedAt>=launch.startedAt&&launch.observed.observedAt<=launch.endedAt,'Raw Windows process observation missing');
  const observed=parseWindowsProcess(launch.observed.raw,report.pid,processReceipt.executable);need(observed.ppid===launch.observed.ppid,'Observed parent process differs');
  need(report.startedAt>=launch.startedAt&&report.completedAt>=report.startedAt&&report.completedAt<=launch.endedAt&&launch.endedAt-launch.startedAt<=120000,'Native process interval invalid');
  need(log.split(/\r?\n/).includes('MOUSE_656_PARITY_NATIVE_PASS '+phase)&&!log.includes('MOUSE_656_PARITY_NATIVE_FAIL'),'Native terminal marker missing');
  need(report.physicalUsbPhoneVerified===false&&report.physicalWirelessPhoneVerified===false&&report.actualPhoneInstallVerified===false,'Host fixture cannot claim physical Android acceptance');
  need(report.shell?.ownedView===true&&report.shell.sandbox===true&&report.shell.contextIsolation===true&&report.shell.nodeIntegration===false&&report.shell.portAvailable===true,'Real Windows shell/security unavailable');
  need(report.portUI?.open===true&&report.portUI.platform==='Windows'&&report.portUI.android===true&&report.portUI.iphoneHidden===true&&report.portUI.nativePlatform==='win32','Real Port UI not supported');
  need(report.nativeInputs?.length===2,'Actual Port open/close inputs missing');
  for(const [index,selector]of ['#port-button','#port-dialog .port-close'].entries()){
   const row=report.nativeInputs[index];need(row.selector===selector&&row.source==='User32'&&row.pid===report.pid&&row.posted===true&&Number.isSafeInteger(row.webContentsId)&&row.webContentsId>0,'Native input binding invalid');
   need(row.events?.some(event=>event.type==='click'&&event.trusted===true&&event.matches===true&&event.selector===selector)&&row.observedAt>=row.at,'Actual trusted click not observed');
  }
  const tools=report.tools;need(tools?.source===processReceipt.source.sha&&tools.sourceSHA256==='45f4d63113e895ebde0c90f194099a4676b6ac653bd28d54314a9e022bbc1a99'&&tools.nativeAdbExecuted===true&&tools.noticesPresent===true,'Pinned Windows tools not actually executed');
  need(/Android Debug Bridge version 1\.0\.41/.test(tools.adbVersion)&&/Version 37\.0\.1-/.test(tools.adbVersion),'Actual ADB release differs');
  need(JSON.stringify(tools.binaries?.map(row=>row.name))===JSON.stringify(['adb.exe','AdbWinApi.dll','AdbWinUsbApi.dll']),'Windows ADB requires both DLLs');
  for(const row of tools.binaries)need(Number.isSafeInteger(row.bytes)&&row.bytes>0&&/^[a-f0-9]{64}$/.test(row.sha256)&&row.peMachine===332,'Actual pinned PE proof invalid');
  need(tools.scrcpy?.bytes===733930&&tools.scrcpy.sha256==='764eb6f79811d5211fe9df341120882ba9994c7a61b897d7bf3fb662e53bc536','scrcpy server bytes changed');
  need(report.dpapi?.decryptionMatched===true&&report.dpapi.plaintextAbsent===true&&report.dpapi.cipherBytes>0&&/^[a-f0-9]{64}$/.test(report.dpapi.cipherSha256)&&report.dpapi.acl?.private===true&&report.dpapi.acl.protected===true&&report.dpapi.acl.links===1,'Actual DPAPI or file ACL proof missing');
  const migration=report.migration;need(migration?.sameId===true&&migration.accountBound===true&&migration.exactSecretRecovered===true&&migration.wrongPasswordRejected===true&&migration.oneShotRejected===true&&migration.plaintextAbsent===true&&migration.engineFixture===true&&migration.accountUiEvidence==='mouse-645-account-01-vault.json','Legacy credential migration proof incomplete');
  for(const name of ['legacyBytesSha256','vaultSha256'])need(/^[a-f0-9]{64}$/.test(migration[name]),'Migration bytes not bound');need(/^[a-f0-9-]{36}$/.test(migration.legacyId),'Original credential ID missing');
  const signer=report.signer;need(signer?.scheme==='v2'&&signer.signatureVerified===true&&signer.identityCreated===(phase==='write')&&signer.unsignedBytes>0&&signer.signedBytes>signer.unsignedBytes,'Actual APK signature missing');
  for(const name of ['unsignedSha256','signedSha256','certificateSha256','publicKeySha256','identitySha256'])need(/^[a-f0-9]{64}$/.test(signer[name]),'Signing proof not bound');
  need(report.vaultLockedAtEnd===true&&report.portStopped===true,'Native fixture left a grant/capture active');phases.push(report);
 }
 const [first,second]=phases;need(first.pid!==second.pid&&second.dpapi.previousPid===first.pid,'A different actual process must re-open protected bytes');
 for(const name of ['unsignedSha256','signedSha256','certificateSha256','publicKeySha256','identitySha256'])need(first.signer[name]===second.signer[name],'Companion identity changed after restart');
 need(first.dpapi.cipherSha256===second.dpapi.cipherSha256&&first.dpapi.cipherBytes===second.dpapi.cipherBytes&&first.migration.vaultSha256===second.migration.vaultSha256&&first.migration.legacyBytesSha256===second.migration.legacyBytesSha256&&first.migration.legacyId===second.migration.legacyId,'Protected data changed across process restart');
 need(JSON.stringify(first.tools.binaries)===JSON.stringify(second.tools.binaries),'Packaged Android tools changed across process restart');
 for(const name of ['everyoneReadRejected','signerRefusedBroadAcl','identityPreserved','fixtureAclRestored','hardlinkRejected','hardlinkBytesPreserved','junctionAncestorRejected','fdPathMismatchRejected','allProtectedBytesPreserved'])need(first.denials?.[name]===true,'Actual native negative check missing: '+name);
 for(const name of ['originalIdentityUnchanged','protectedBytesUnchanged','privateAcl'])need(second.denialsReadback?.[name]===true,'Native denial/restart preservation missing: '+name);
 const welcome=JSON.parse(read('mouse-656-welcome-receipt.json'));need(welcome.completed===true&&welcome.version==='6.0.56'&&welcome.platform==='win32'&&welcome.pid===first.pid&&welcome.executableSha256===processReceipt.executableSha256&&welcome.nonGateWebContents===0&&welcome.before?.languageChosen===false&&welcome.before.completed===false&&welcome.after?.languageChosen===true&&welcome.after.completed===true&&welcome.action==='dismiss','Real first-start language/welcome missing');
 need(JSON.stringify(welcome.selectorBefore)===JSON.stringify(welcome.selectorAfter),'Welcome changed the selected profile');
 need(JSON.stringify(welcome.nativeInputs.map(row=>row.selector))===JSON.stringify(['[data-language="ru"]','[data-ob="language-next"]','[data-ob="dismiss"]']),'Real welcome action sequence missing');
 for(const row of welcome.nativeInputs)need(row.source==='User32'&&row.posted===true&&row.pid===first.pid&&row.events?.some(event=>event.type==='click'&&event.trusted===true&&event.matches===true&&event.selector===row.selector),'Welcome was not completed by actual native input');
 return{schema:1,status:'PASS',version:'6.0.56',platform:'win32',arch:'x64',source:processReceipt.source,execution:processReceipt.execution,runId:processReceipt.runId,processes:phases.map(row=>({pid:row.pid,phase:row.phase,elapsedMs:row.completedAt-row.startedAt})),physicalUsbPhoneVerified:false,physicalWirelessPhoneVerified:false,actualPhoneInstallVerified:false,accountUiEvidenceRequired:'mouse-645-account-01-vault.json',artifacts};
}
async function run({executable,output,profile}){
 need(process.platform==='win32'&&process.arch==='x64','Run the installed parity fixture on Windows x64');executable=await fsp.realpath(path.resolve(executable));output=path.resolve(output);profile=path.resolve(profile);
 need((await fsp.stat(executable)).isFile(),'Installed executable missing');await fsp.mkdir(output,{recursive:true});need((await fsp.readdir(output)).length===0,'Fresh output required');await fsp.mkdir(path.dirname(profile),{recursive:true});await fsp.mkdir(profile,{recursive:false});
 const source=identity({sha:process.env.MOUSE_656_SOURCE_SHA||process.env.GITHUB_SHA||'',runId:process.env.MOUSE_656_SOURCE_RUN||process.env.GITHUB_RUN_ID||'',attempt:process.env.MOUSE_656_SOURCE_ATTEMPT||process.env.GITHUB_RUN_ATTEMPT||''}),execution=identity({sha:process.env.GITHUB_SHA||'',runId:process.env.GITHUB_RUN_ID||'',attempt:process.env.GITHUB_RUN_ATTEMPT||''});
 const receipt={schema:1,version:'6.0.56',platform:'win32',arch:'x64',source,execution,runId:randomBytes(16).toString('hex'),executable,executableSha256:sha(await fsp.readFile(executable)),launches:[],completed:false};
 const save=()=>fsp.writeFile(path.join(output,'mouse-656-parity-process.json'),JSON.stringify(receipt,null,2)+'\n');await save();
 for(const phase of ['write','read']){
  const log=fs.openSync(path.join(output,'mouse-656-parity-'+phase+'.log'),'wx'),launch={phase,startedAt:Date.now(),pid:null,code:null,signal:null};receipt.launches.push(launch);let child;
  try{
   child=spawn(executable,['--mouse-656-parity-'+(phase==='write'?'smoke':'read')],{cwd:output,env:{...process.env,CI:'true',MOUSE_TEST_PROFILE:profile,MOUSE_656_PARITY_OUTPUT:output,MOUSE_656_PARITY_RUN_ID:receipt.runId},stdio:['ignore',log,log],windowsHide:false});launch.pid=child.pid;need(Number.isSafeInteger(child.pid)&&child.pid>0,'Native process did not start');await save();
   const ended=new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>{launch.code=code;launch.signal=signal;launch.endedAt=Date.now();resolve();});});
   const command='[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); $p=Get-CimInstance Win32_Process -Filter "ProcessId = '+child.pid+'";if(-not $p){exit 2};$p|Select-Object ProcessId,ParentProcessId,ExecutablePath,CommandLine|ConvertTo-Json -Compress';
   const environment=Object.fromEntries(Object.entries(process.env).filter(([key])=>key.toLowerCase()!=='psmodulepath'));
   const observed=await execute('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(command,'utf16le').toString('base64')],{windowsHide:true,timeout:12000,maxBuffer:65536,env:environment});
   launch.observed={...parseWindowsProcess(observed.stdout,child.pid,executable),source:'Win32_Process',raw:observed.stdout,observedAt:Date.now()};await save();
   let timer;try{await Promise.race([ended,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Native parity process exceeded 120000ms')),120000);})]);}finally{clearTimeout(timer);}
   need(launch.code===0&&launch.signal===null,'Installed parity process failed');await save();
  }catch(error){if(child?.pid)await terminateOwnedProcesses(new Set([child.pid]),executable);launch.error={name:error.name,message:String(error.message).slice(0,500)};await save();throw error;}finally{fs.closeSync(log);}
  await sleep(200);
 }
 await fsp.copyFile(path.join(profile,'mouse-656-welcome-receipt.json'),path.join(output,'mouse-656-welcome-receipt.json'));receipt.completed=true;await save();
 const accepted=verify(output);await fsp.writeFile(path.join(output,'parity.json'),JSON.stringify(accepted,null,2)+'\n');console.log('MOUSE_656_PARITY_ACCEPTANCE_PASS');return accepted;
}
module.exports={verify,run};
if(require.main===module){(async()=>{const options={};for(let index=2;index<process.argv.length;index++){const value=process.argv[index];if(value==='--verify-only'){options.verifyOnly=true;continue;}need(['--executable','--output','--profile'].includes(value)&&process.argv[index+1],'Unknown/incomplete argument');options[value.slice(2)]=process.argv[++index];}need(options.output,'--output required');if(options.verifyOnly){console.log(JSON.stringify(verify(options.output)));console.log('MOUSE_656_PARITY_ACCEPTANCE_PASS');}else{need(options.executable&&options.profile,'--executable/--profile required');await run(options);}})().catch(error=>{console.error('MOUSE_656_PARITY_ACCEPTANCE_FAIL: '+error.message);process.exitCode=1;});}
