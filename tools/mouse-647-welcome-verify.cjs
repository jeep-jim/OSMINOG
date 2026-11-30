#!/usr/bin/env node
'use strict';

// This coordinator starts only the installed Mac application. It never drives
// the DOM, supplies authentication to the app, or rewrites its profile selector.
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),assert=require('node:assert/strict');
const {spawn,execFile}=require('node:child_process'),{promisify}=require('node:util');
const {createHash,randomBytes}=require('node:crypto'),{pathToFileURL}=require('node:url');
const smoke=require('../desktop/mouse-647-welcome-smoke.cjs');
const {CASES,VERSION,FLAG,STAGE,COOKIE,PASSWORD,reportName:name}=smoke;
const {writePrivateJSON,readPrivateJSON}=require('../desktop/mouse-profile-context.cjs');
const {verifyAccountCertificate}=require('../desktop/mouse-account-proof.cjs');
const execute=promisify(execFile),sha=value=>createHash('sha256').update(value).digest('hex');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const PROCESS='mouse-647-welcome-processes.json',SERVER='mouse-647-welcome-server.json',ACCEPTANCE='mouse-647-welcome-acceptance.json';
const CHECKS=Object.freeze(['installed-native-welcome-before-persistent-pages','explicit-language-saved-across-profiles',
 'explicit-clean-guest-and-ordinary-dismiss','trusted-welcome-login-over-real-http-sqlite',
 'verified-account-continue-with-os-protected-session','missing-credentials-dismiss-preserves-account-cookie-and-files']);
function need(value,message){if(!value)throw Error('Mouse647 welcome: '+message);}
function inside(base,value){if(typeof base!=='string'||typeof value!=='string')return false;const r=path.posix.relative(base,value);return !!r&&r!=='..'&&!r.startsWith('../')&&!path.posix.isAbsolute(r);}
const isHash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const stamp=value=>Number.isSafeInteger(value)&&value>0;
function selection(value){need(value?.v===3&&[null,2].includes(value.accountId)&&typeof value.guestIsolated==='boolean'&&(value.guestGeneration===null||/^[a-f0-9]{32}$/.test(value.guestGeneration)),'invalid profile selector');return{v:3,accountId:value.accountId,guestIsolated:value.guestIsolated,guestGeneration:value.guestGeneration};}
function entries(value){need(Array.isArray(value)&&value.length>=3&&value.length<=8,'missing retained profile files');const seen=new Set();for(const row of value){need(typeof row.relative==='string'&&row.relative!==''&&!path.posix.isAbsolute(row.relative)&&!row.relative.includes('\\')&&inside('/owned',path.posix.join('/owned',row.relative))&&path.posix.normalize(row.relative)===row.relative&&!seen.has(row.relative)&&Number.isSafeInteger(row.bytes)&&row.bytes>0&&row.bytes<=32*1024*1024&&isHash(row.sha256),'invalid retained file descriptor');seen.add(row.relative);}return value;}
function equal(a,b,message){try{assert.deepEqual(a,b);}catch{throw Error('Mouse647 welcome: '+message);}}
function source(read,filename,files){need(/^[a-zA-Z0-9._-]+$/.test(filename),'unsafe evidence filename');const bytes=Buffer.from(read(filename));need(bytes.length>0&&bytes.length<=8*1024*1024,'missing or oversized evidence '+filename);files.set(filename,{file:filename,bytes:bytes.length,sha256:sha(bytes)});return bytes;}
function expectedSelectors(spec){return[...(spec.index<3?['[data-language="'+spec.locale+'"]','[data-ob="language-next"]']:[]),...(spec.mode==='login'?['[data-ob="show-login"]','#onboarding-id','#onboarding-password','[data-ob="login-form"] button[type="submit"]']:[spec.mode==='continue'?'[data-ob="continue"]':spec.mode==='guest'?'[data-ob="guest"]':'[data-ob="dismiss"]'])];}
function nativeInputs(row,spec){
 equal(row.nativeInputs?.map(value=>value.selector),expectedSelectors(spec),'native controls were skipped, repeated, or reordered');
 let previous=row.startedAt;
 for(const input of row.nativeInputs){need(input.source==='CGEvent'&&input.action==='click'&&input.posted===true&&input.pid===row.pid&&input.webContentsId===row.gateWebContentsId&&stamp(input.at)&&stamp(input.observedAt)&&input.at>=previous&&input.observedAt>=input.at&&input.observedAt<=row.completedAt&&Number.isFinite(input.zoom)&&input.zoom>0&&['x','y'].every(key=>Number.isFinite(input.point?.[key])&&Number.isFinite(input.clientPoint?.[key])&&Number.isFinite(input.contentBounds?.[key])&&input.point[key]===Math.round(input.contentBounds[key]+input.clientPoint[key]*input.zoom)),'missing actual installed-process CGEvent coordinates/timing');
  need(Array.isArray(input.events)&&input.events.some(event=>event.type==='click'&&event.trusted===true&&event.matches===true&&event.selector===input.selector&&event.at>=input.at&&event.at<=input.observedAt),'native click has no trusted target receipt');previous=input.observedAt;
 }
 const fields=row.fieldInputs;
 if(spec.mode!=='login'){equal(fields,[],'unexpected input in a non-login scenario');return;}
 equal(fields?.map(value=>value.selector),['#onboarding-id','#onboarding-password'],'login fields are not both observed');
 for(const [i,field]of fields.entries()){
  need(field.completed===true&&field.phase==='verified'&&field.budgetMs===12000&&field.deadlineAt===field.startedAt+12000&&field.startedAt>=row.startedAt&&field.elapsedMs>=0&&field.elapsedMs<12000&&field.startedAt+field.elapsedMs<=row.completedAt&&field.cleanupAttempted===true&&field.cleanupAcknowledged===true&&!field.error&&!field.cleanupError,'native field input did not complete inside its unchanged deadline');
  const v=field.observed;need(v?.present===true&&v.focused===true&&v.documentFocused===true&&v.disabled===false&&v.readOnly===false&&v.matchesExpected===true&&v.valueLength===(i===0?1:PASSWORD.length),'actual field focus/value was not acknowledged');
  need(Array.isArray(field.events)&&field.events.some(e=>e.type==='input'&&e.trusted===true&&e.inputType==='insertText'&&e.focused===true&&e.matchesExpected===true),'login insertion lacks a real trusted input event');
  if(field.initiallyEmpty!==true)need(field.snapshots?.some(s=>s.phase==='clear'&&s.empty&&s.focused)&&field.events.some(e=>e.type==='input'&&e.trusted&&e.empty&&e.focused),'nonempty login field was not cleared before insertion');
  need(!JSON.stringify(field).includes(PASSWORD),'fixture password leaked into evidence');
 }
}
function verify(read,expected={}){
 const files=new Map(),json=filename=>JSON.parse(source(read,filename,files).toString('utf8'));
 const p=json(PROCESS),server=json(SERVER);
 need(p.schema===1&&p.version===VERSION&&p.platform==='darwin'&&p.arch==='arm64'&&p.fixtureOnly===true&&p.physicalUserDeviceVerified===false&&p.completed===true&&!p.error&&/^[a-f0-9]{32}$/.test(p.runId)&&/^[a-f0-9]{40}$/.test(p.source)&&/^[a-f0-9]{40}$/.test(p.workflowSource)&&path.posix.isAbsolute(p.executable)&&isHash(p.executableSha256)&&stamp(p.startedAt)&&stamp(p.completedAt)&&p.startedAt<p.completedAt,'incomplete or foreign native coordinator');
 if(expected.source)need(expected.source===p.source,'source differs from the expected build');
 if(expected.executableSha256)need(expected.executableSha256===p.executableSha256,'installed executable differs from the expected build');
 need(p.executable.endsWith('.app/Contents/MacOS/Mouse Browser')&&Array.isArray(p.profiles)&&p.profiles.length===3&&new Set(p.profiles).size===3&&p.profiles.every(v=>path.posix.isAbsolute(v)&&path.posix.normalize(v)===v),'invalid installed executable/profile paths');
 need(server.schema===1&&server.version===VERSION&&server.runId===p.runId&&server.fixtureOnly===true&&server.productionAccountsUsed===false&&server.database==='sqlite'&&server.passwordHasher==='scrypt'&&server.ownerReserved===true&&server.identityOrigin===p.identityOrigin&&sha(server.serverPublicKey)===p.issuerSha256&&require('./mouse-645-account-verify.cjs').loopback(p.identityOrigin),'the actual loopback identity fixture is unbound');
 equal(server.accounts?.map(x=>({id:x.id,passwordProtected:x.passwordProtected,recoveryProtected:x.recoveryProtected})),[{id:2,passwordProtected:true,recoveryProtected:true}],'real fixture account differs');
 need(Array.isArray(server.requests)&&server.requests.every(r=>['GET','POST','PUT'].includes(r.method)&&typeof r.pathname==='string'&&Number.isInteger(r.status)&&stamp(r.at)),'invalid actual HTTP ledger');
 need(Array.isArray(p.launches)&&p.launches.length===CASES.length,'missing installed launch scenarios');
 const reports=[];
 function common(row,spec,profile){need(row.schema===1&&row.version===VERSION&&row.runId===p.runId&&row.index===spec.index&&row.name===spec.name&&row.platform==='darwin'&&row.arch==='arm64'&&row.packaged===true&&Number.isSafeInteger(row.pid)&&row.pid>0&&row.executable===p.executable&&row.executableSha256===p.executableSha256&&row.profileBase===profile&&stamp(row.startedAt),'foreign native receipt');}
 function observed(spec,suffix,row){const entryName=name(spec.index,suffix+'-entry.json'),entry=json(entryName),ack=json(name(spec.index,suffix+'-entry-observed.json'));common(entry,spec,row.profileBase);need(entry.completed===false&&!entry.error&&entry.pid===row.pid&&entry.startedAt===row.startedAt,'entry snapshot is not the same process/stage');
  need(ack.schema===1&&ack.runId===p.runId&&ack.index===spec.index&&ack.phase===suffix&&ack.pid===row.pid&&ack.executable===p.executable&&ack.entrySha256===files.get(entryName).sha256&&stamp(ack.observedAt)&&ack.observedAt>=row.startedAt&&ack.observedAt<=row.completedAt&&Array.isArray(ack.command)&&ack.command.join('\0')===['/bin/ps','-p',String(row.pid),'-o','pid=','-o','ppid=','-o','comm=','-ww'].join('\0'),'missing external OS PID acknowledgement');
  const parsed=require('./mouse-645-account-verify.cjs').parseProcess(ack.raw,row.pid,p.executable);need(parsed.ppid===ack.ppid,'OS process parent changed in the receipt');return{entry,ack};
 }
 for(const spec of CASES){
  const launch=p.launches[spec.index],profile=p.profiles[Math.min(spec.index,2)],gate=json(name(spec.index,'gate.json')),normal=json(name(spec.index,'normal.json'));
  common(gate,spec,profile);common(normal,spec,profile);
  need(launch.index===spec.index&&launch.name===spec.name&&launch.profileBase===profile&&launch.flag===FLAG&&launch.executable===p.executable&&launch.pid===gate.pid&&launch.gatePid===gate.pid&&launch.normalPid===normal.pid&&launch.exitCode===0&&stamp(launch.startedAt)&&stamp(launch.completedAt)&&p.startedAt<=launch.startedAt&&launch.startedAt<=gate.startedAt&&normal.completedAt<=launch.completedAt&&launch.completedAt<=p.completedAt&&launch.completedAt-launch.startedAt<=160000,'wrong actual launch, exit, or timing');
  need(gate.completed===true&&normal.completed===true&&!gate.error&&!normal.error&&stamp(gate.completedAt)&&stamp(normal.completedAt)&&gate.completedAt>=gate.startedAt&&normal.startedAt>=gate.completedAt&&normal.completedAt>=normal.startedAt&&normal.completedAt-gate.startedAt<=150000,'native welcome/normal sequence did not complete');
  need(spec.relaunch?normal.pid!==gate.pid:normal.pid===gate.pid,'actual relaunch/PID relationship differs');
  const logName=name(spec.index,'run.log'),log=source(read,logName,files).toString('utf8');need(launch.log===logName&&launch.logSha256===files.get(logName).sha256&&log.includes('MOUSE_647_WELCOME_GATE_PASS '+spec.index),'initial installed-process log does not match');
  const expectedEntry=pathToFileURL(path.posix.join(path.posix.dirname(path.posix.dirname(p.executable)),'Resources/app.asar/mouse/welcome.html')).href;
  need(gate.gateURL===expectedEntry&&gate.gateSessionPersistent===false&&gate.windowCount===1&&gate.otherWebContents===0&&gate.otherWebContentsAtTransition===0&&Number.isSafeInteger(gate.gateWebContentsId)&&gate.gateWebContentsId>0,'protected pages existed before the real welcome decision');
  const gs=selection(gate.selector),ns=selection(normal.selector);need(gs.accountId===(spec.index>=3?2:null)&&ns.accountId===spec.accountId,'profile selection changed without the expected real action');equal(gate.beforeTransitionSelector,gate.selector,'selector changed before the held trusted receipt');
  const state=gate.state;need(state.required===true&&state.blocked===(spec.index===4)&&state.languageChosen===(spec.index>=3)&&state.completed===(spec.index===4),'wrong first/returning/locked gate state');
  need(state.access?.allowed===(spec.index!==4),'protected profile has no real access boundary');
  if(spec.index===4)need(['missing','authentication','storage','expired','rejected'].includes(state.access.reason),'credential loss was not classified as a protected access failure');
  equal(gate.languageRecord,{v:1,locale:spec.locale,completed:spec.index===4},'language was not persisted before the final action');
  const ui=gate.initialUI;need(ui?.open&&ui.visible&&ui.focused&&ui.languagePage===(spec.index<3)&&ui.accountPage===(spec.index>=3)&&ui.dismissVisible===true&&ui.viewport?.width>=800&&ui.viewport?.height>=600,'actual welcome UI was not ready');
  if(spec.index===3)need(ui.continueVisible===true,'verified account cannot continue');
  if(spec.index===4)need(ui.continueVisible===false&&ui.guestVisible===true,'locked account was exposed instead of the explicit guest choice');
  need(gate.afterUI?.lang===spec.locale&&gate.afterUI.secrets?.length>=4&&gate.afterUI.secrets.every(v=>v.empty===true),'language or secret cleanup differs');
  equal(gate.transition,{callback:spec.mode==='login'?'onActivate':spec.newGuest?'onGuest':'onContinue',action:spec.mode==='login'?'login':spec.mode==='locked-dismiss'?'dismiss':spec.mode==='guest'?'continue':spec.mode,accountId:spec.mode==='login'?2:null,heldUntilTrustedReceipt:true},'production transition does not follow the observed native action');
  nativeInputs(gate,spec);observed(spec,'gate',gate);observed(spec,'normal',normal);
  need(normal.gateSha256===files.get(name(spec.index,'gate.json')).sha256,'normal process is not bound to its gate proof');
  const onboarding=normal.onboarding;need(onboarding.required===false&&onboarding.completed===true&&onboarding.languageChosen===true&&onboarding.locale===spec.locale,'language/completion was lost after normal startup');
  need(normal.normalUI?.ready==='true'&&normal.normalUI.lang===spec.locale&&normal.normalUI.url===expectedEntry.replace(/welcome\.html$/,'index.html'),'ordinary profile did not become ready in the saved language');
  if(spec.newGuest){need(ns.guestIsolated&&/^[a-f0-9]{32}$/.test(ns.guestGeneration)&&ns.guestGeneration!==gs.guestGeneration&&normal.userData===path.posix.join(profile,'mouse-guests',ns.guestGeneration),'explicit guest is not a fresh isolated profile');}
  else need(normal.userData===(spec.accountId===2?path.posix.join(profile,'mouse-accounts/2'):profile),'existing profile directory moved');
  need(normal.cookie?.name===COOKIE&&normal.cookie.count===(spec.accountId===2?1:0)&&normal.cookie.matchesRun===(spec.accountId===2),'account cookie did not persist/isolate correctly');
  if(spec.accountId===2){const a=normal.account;need(a?.accountId===2,'normal account lacks its authenticated snapshot');const verified=verifyAccountCertificate({certificate:a.certificate,serverPublicKey:server.serverPublicKey,deviceId:a.certificate?.claims?.deviceId,now:normal.startedAt});need(verified.ok&&verified.accountId===2&&a.name===verified.claims.name,'pinned device/account certificate failed');
   equal(normal.credentials,{present:true,storage:'os',permission:'0600',realSafeStorage:true,plaintextSecretsAbsent:true,protectedSessionMatches:true,accountId:2},'session was not restored from actual OS protection');
   need(normal.cookieStore&&inside('mouse-accounts/2',normal.cookieStore.relative)&&/\/(?:Network\/)?Cookies$/.test(normal.cookieStore.relative)&&isHash(normal.cookieStore.sha256)&&normal.cookieStore.bytes>0,'actual account cookie store was not observed');
  }else{need(normal.account===null,'guest received an account snapshot');equal(normal.credentials,{present:false},'guest retained authentication credentials');}
  entries(gate.retained);equal(gate.retained,normal.retained,'native transition changed saved profile bytes');equal(gate.retained,launch.retainedBefore,'native retained proof is not bound to coordinator pre-read');equal(launch.retainedAfter,launch.retainedBefore,'normal exit changed retained profile bytes');
  for(const phase of ['gate','normal']){const row=phase==='gate'?gate:normal,ended=json(name(spec.index,phase+'-exit.json'));need(ended.schema===1&&ended.runId===p.runId&&ended.index===spec.index&&ended.pid===row.pid&&ended.code===0&&ended.proofSha256===files.get(name(spec.index,phase+'.json')).sha256&&stamp(ended.endedAt)&&ended.endedAt>=row.completedAt&&ended.endedAt<=launch.completedAt,'actual process exit is not bound to its completed raw proof');equal(selection(ended.selector),ns,'exit selector differs from the final profile');equal(ended.onboarding,{v:1,locale:spec.locale,completed:true},'exit lost the installation-wide language/completion');}
  reports.push({gate,normal,launch});
 }
 const login=reports[2];need(login.gate.authenticatedBeforeActivation===true,'login activated an unverified account');
 need(server.requests.some(r=>r.method==='POST'&&r.pathname==='/v1/accounts/challenge'&&r.status===200&&r.at>=login.gate.startedAt&&r.at<=login.gate.completedAt)&&server.requests.some(r=>r.method==='POST'&&r.pathname==='/v1/accounts/login'&&r.status===200&&r.at>=login.gate.startedAt&&r.at<=login.gate.completedAt),'welcome login did not use the real HTTP challenge/password flow');
 need(server.devices?.some(v=>v.accountId===2&&v.count>=2),'fresh app device was not registered by login');
 const continued=reports[3];equal(continued.launch.setup,{kind:'repeat-owned-welcome',previousOnboarding:{v:1,locale:'en',completed:true},writtenOnboarding:{v:1,locale:'en',completed:false},selector:selection(login.normal.selector)},'verified profile fixture changed more than the welcome completion bit');
 equal(selection(continued.gate.selector),selection(login.normal.selector),'verified profile selector was changed before Continue');need(continued.normal.cookieStore.relative===login.normal.cookieStore.relative,'same account changed cookie partitions');
 const lost=reports[4],setup=lost.launch.setup;need(setup?.kind==='owned-credential-loss'&&setup.removedSession?.relative==='mouse-account/session.json'&&isHash(setup.removedSession.sha256)&&setup.removedSession.bytes>0&&setup.credentialsAbsent===true,'missing-credential setup did not remove only the owned session record');
 equal(setup.selector,selection(continued.normal.selector),'credential loss changed the selected profile');equal(setup.onboarding,{v:1,locale:'en',completed:true},'credential loss changed the saved language');
 const cookie=lost.launch.retainedBefore.find(v=>v.relative===continued.normal.cookieStore.relative);need(cookie&&isHash(cookie.sha256)&&cookie.bytes>0,'locked dismiss did not preserve the actual old account cookie file');
 need(!JSON.stringify([p,server,...reports]).includes(PASSWORD),'password leaked into raw acceptance evidence');
 return{schema:1,version:VERSION,source:p.source,runId:p.runId,platform:'darwin',arch:'arm64',executableSha256:p.executableSha256,fixtureOnly:true,productionAccountsUsed:false,physicalUserDeviceVerified:false,nativeWelcomeVerified:true,checks:CHECKS.map(check=>({check,passed:true})),files:[...files.values()].sort((a,b)=>a.file.localeCompare(b.file))};
}
function filesystemReader(output){return filename=>{const file=path.join(output,filename),st=fs.lstatSync(file);need(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1&&fs.realpathSync(file)===file,'unsafe raw evidence file');return fs.readFileSync(file);};}
async function finalize(output,expected={}){output=await fsp.realpath(output);const result=verify(filesystemReader(output),expected);await writePrivateJSON(path.join(output,ACCEPTANCE),result);for(const check of result.checks)console.log('MOUSE_647_WELCOME_READER_PASS '+check.check);console.log('MOUSE_647_WELCOME_PASS '+result.checks.length);return result;}
async function observeProcess(pid,executable){const command=['/bin/ps','-p',String(pid),'-o','pid=','-o','ppid=','-o','comm=','-ww'];const {stdout}=await execute(command[0],command.slice(1),{encoding:'utf8',timeout:5000,maxBuffer:16384});return{...require('./mouse-645-account-verify.cjs').parseProcess(stdout,pid,executable),command,raw:stdout,observedAt:Date.now()};}
async function actualSelector(profile){return selection(await readPrivateJSON(path.join(profile,'mouse-account/active-profile.json'),4096)||{v:3,accountId:null,guestIsolated:false,guestGeneration:null});}
async function freshDirectory(value){value=path.resolve(value);await fsp.mkdir(value,{recursive:true,mode:0o700});need(!(await fsp.lstat(value)).isSymbolicLink()&&(await fsp.readdir(value)).length===0,'fresh owned directory required: '+value);return fsp.realpath(value);}
async function run({executable,output,profile,env=process.env}){
 need(process.platform==='darwin'&&process.arch==='arm64','native welcome acceptance requires macOS arm64');need(env.CI==='true'&&/^[a-f0-9]{40}$/.test(env.GITHUB_SHA||''),'a source-bound CI run is required');
 // pull_request GITHUB_SHA names the merge ref, while this workflow explicitly
 // checks out the reviewed head. Keep both facts instead of conflating them.
 const checkedOut=(await execute('git',['rev-parse','HEAD'],{cwd:path.resolve(__dirname,'..'),encoding:'utf8',timeout:5000,maxBuffer:4096})).stdout.trim();need(/^[a-f0-9]{40}$/.test(checkedOut),'checked-out source commit is unavailable');
 executable=await fsp.realpath(path.resolve(executable));need((await fsp.lstat(executable)).isFile(),'installed executable missing');output=await freshDirectory(output);profile=await freshDirectory(profile);
 need(!inside(profile,output)&&!inside(output,profile)&&profile!==output,'profile and evidence roots must be separate');
 const profiles=[];for(const suffix of ['guest','dismiss','account'])profiles.push(await freshDirectory(path.join(profile,suffix)));
 const retainedByProfile=new Map();for(const current of profiles){const generation=randomBytes(16).toString('hex'),files=['mouse-647-retained.txt','mouse-accounts/2/mouse-647-retained.txt','mouse-guests/'+generation+'/mouse-647-retained.txt'];for(const relative of files){const file=path.join(current,relative);await fsp.mkdir(path.dirname(file),{recursive:true,mode:0o700});await fsp.writeFile(file,randomBytes(127),{flag:'wx',mode:0o600});}retainedByProfile.set(current,files);}
 const fixture=await require('./mouse-645-account-verify.cjs').serviceFixture(),runId=randomBytes(16).toString('hex'),tracked=new Set();
 const p={schema:1,version:VERSION,platform:'darwin',arch:'arm64',source:checkedOut,workflowSource:env.GITHUB_SHA,fixtureOnly:true,physicalUserDeviceVerified:false,runId,startedAt:Date.now(),completed:false,executable,executableSha256:sha(await fsp.readFile(executable)),profiles,identityOrigin:fixture.identityOrigin,issuerSha256:sha(fixture.service.serverPublicKey),launches:[]};
 const save=()=>writePrivateJSON(path.join(output,PROCESS),p);
 let previousNormal;
 try{
  const helper=require('../services/mouse-identity/test/helpers.cjs'),registered=await helper.register({service:fixture.service,context:()=>({ip:'198.51.100.1'})},helper.device('Owned welcome seed'),{password:PASSWORD});need(registered.account.id===2,'owned fixture did not create account 2');
  await save();
  for(const spec of CASES){
   const selected=profiles[Math.min(spec.index,2)],files=[...retainedByProfile.get(selected)];let setup=null;
   if(spec.index===3){const previousOnboarding=await readPrivateJSON(path.join(selected,'mouse-account/onboarding.json'));equal(previousOnboarding,{v:1,locale:'en',completed:true},'login did not persist language before the repeat scenario');const writtenOnboarding={v:1,locale:'en',completed:false};setup={kind:'repeat-owned-welcome',previousOnboarding,writtenOnboarding,selector:await actualSelector(selected)};await writePrivateJSON(path.join(selected,'mouse-account/onboarding.json'),writtenOnboarding);}
   if(spec.index===4){need(previousNormal?.cookieStore?.relative,'previous account did not report its actual cookie file');files.push(previousNormal.cookieStore.relative);const relative='mouse-account/session.json',file=path.join(selected,relative),raw=await fsp.readFile(file);setup={kind:'owned-credential-loss',removedSession:{relative,bytes:raw.length,sha256:sha(raw)},selector:await actualSelector(selected),onboarding:await readPrivateJSON(path.join(selected,'mouse-account/onboarding.json'))};await fsp.unlink(file);setup.credentialsAbsent=!fs.existsSync(file);}
   const launch={index:spec.index,name:spec.name,profileBase:selected,executable,flag:FLAG,setup,retainedBefore:smoke.retained(selected,files),startedAt:Date.now(),log:name(spec.index,'run.log')};
   await writePrivateJSON(path.join(selected,STAGE),{schema:1,fixtureOnly:true,runId,index:spec.index,name:spec.name,output,identityOrigin:fixture.identityOrigin,retained:files});
   const descriptor=fs.openSync(path.join(output,launch.log),'wx',0o600),environment={...env,CI:'true',MOUSE_TEST_PROFILE:selected,MOUSE_ACCOUNT_ORIGIN:fixture.identityOrigin,MOUSE_ACCOUNT_PUBLIC_KEY:fixture.service.serverPublicKey};delete environment.GH_TOKEN;delete environment.GITHUB_TOKEN;
   const child=spawn(executable,[FLAG],{cwd:output,env:environment,stdio:['ignore',descriptor,descriptor],detached:true});
   let exitCode=null,spawnError=null;child.once('exit',code=>{exitCode=code;});child.once('error',error=>{spawnError=error;});
   fs.closeSync(descriptor);launch.pid=child.pid;tracked.add(child.pid);p.launches.push(launch);await save();
   const deadline=launch.startedAt+150000;let finished=false;
   do{
    if(spawnError)throw spawnError;need(exitCode===null||exitCode===0,'initial installed process failed with code '+exitCode);
    for(const phase of ['gate','normal']){
     const entryFile=path.join(output,name(spec.index,phase+'-entry.json')),entry=await readPrivateJSON(entryFile,2*1024*1024);
     if(entry){need(entry.runId===runId&&entry.index===spec.index&&entry.executable===executable&&entry.executableSha256===p.executableSha256,'native PID entry belongs to another build/run');const ackFile=path.join(output,name(spec.index,phase+'-entry-observed.json'));
      if(!fs.existsSync(ackFile)){const observed=await observeProcess(entry.pid,executable);tracked.add(entry.pid);await writePrivateJSON(ackFile,{schema:1,...observed,runId,index:spec.index,phase,entrySha256:sha(await fsp.readFile(entryFile))});}
      launch[phase+'Pid']=entry.pid;
     }
     const row=await readPrivateJSON(path.join(output,name(spec.index,phase+'.json')),2*1024*1024);need(!row?.error,'native '+spec.name+'/'+phase+' failed: '+(row?.error?.message||''));
    }
    const normal=await readPrivateJSON(path.join(output,name(spec.index,'normal.json')),2*1024*1024),ended=await readPrivateJSON(path.join(output,name(spec.index,'normal-exit.json')),8192),gateEnded=await readPrivateJSON(path.join(output,name(spec.index,'gate-exit.json')),8192);
    if(normal&&ended&&gateEnded){need(normal.completed===true&&ended.code===0&&gateEnded.code===0,'native welcome transition did not exit normally');previousNormal=normal;finished=true;break;}
    await sleep(80);
   }while(Date.now()<deadline);
   need(finished,'native welcome stage timed out: '+spec.name);
   while(exitCode===null&&!spawnError&&Date.now()<deadline+10000)await sleep(40);need(exitCode===0&&!spawnError,'initial installed child did not exit normally');
   launch.exitCode=exitCode;launch.completedAt=Date.now();launch.retainedAfter=smoke.retained(selected,files);launch.logSha256=sha(await fsp.readFile(path.join(output,launch.log)));await save();
  }
  const service=fixture.service,server={schema:1,version:VERSION,runId,fixtureOnly:true,productionAccountsUsed:false,identityOrigin:fixture.identityOrigin,serverPublicKey:service.serverPublicKey,database:'sqlite',passwordHasher:'scrypt',ownerReserved:service.get('SELECT status FROM accounts WHERE id=1').status==='reserved',
   accounts:service.all("SELECT id,password_salt,password_hash,recovery_hash FROM accounts WHERE status='active' ORDER BY id").map(r=>({id:r.id,passwordProtected:r.password_salt?.length>0&&r.password_hash?.length>0,recoveryProtected:typeof r.recovery_hash==='string'&&r.recovery_hash.length>0})),devices:service.all('SELECT account_id AS accountId,count(*) AS count FROM devices WHERE revoked_at IS NULL GROUP BY account_id ORDER BY account_id'),requests:fixture.requests};
  await writePrivateJSON(path.join(output,SERVER),server);need(sha(await fsp.readFile(executable))===p.executableSha256,'installed executable changed during welcome acceptance');p.completed=true;p.completedAt=Date.now();await save();
 }catch(error){p.error={name:error.name,message:String(error.message).slice(0,2000)};p.completedAt=Date.now();await save();throw error;}
 finally{for(const pid of tracked){if(!Number.isSafeInteger(pid))continue;try{await observeProcess(pid,executable);process.kill(pid,'SIGTERM');}catch{}}await fixture.close();}
 return finalize(output,{source:p.source,executableSha256:p.executableSha256});
}
module.exports={run,verify,finalize,filesystemReader,nativeInputs,expectedSelectors,CHECKS,PROCESS,SERVER,ACCEPTANCE};
if(require.main===module){const args=process.argv.slice(2),options={};for(let i=0;i<args.length;i++){if(args[i]==='--verify-only')options.verifyOnly=true;else if(['--executable','--profile','--output'].includes(args[i])&&args[i+1])options[args[i].slice(2)]=args[++i];else throw Error('Unknown welcome verifier argument');}
 const task=options.verifyOnly?finalize(options.output):run(options);task.catch(error=>{console.error(error.stack||error);process.exitCode=1;});}
